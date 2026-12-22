# Modelo v2: corrige el sesgo de reporte, agrega el hundimiento continuo y calibra la probabilidad
#
# 1) Hundimiento continuo. El modelo v1 usaba el hundimiento como sí/no (dentro o fuera del área del Atlas).
#    Aquí cada polígono del Atlas de Riesgos toma el valor medio de su clase (2–10 → 6, 11–20 → 15.5,
#    21–30 → 25.5 cm/año), se suaviza para evitar saltos en los bordes y se lee en cada celda.
# 2) Sesgo de reporte. Los encharcamientos sólo existen en los datos si alguien los reportó, y se reporta
#    más donde hay más gente y más calles. Se entrena con esas "variables de esfuerzo" (densidad de
#    población, densidad de calles y distancia a vialidad) y al predecir se fijan en su mediana: el índice
#    resultante responde "qué tan susceptible sería cada celda si en todas se reportara igual"
#    (corrección por covariables de sesgo, Warton et al. 2013, Methods in Ecology and Evolution).
#    Resultado: ese índice "físico" acierta mucho menos con los reportes (AUC 0.63 contra 0.74), lo esperable
#    porque los reportes mismos están sesgados. Por eso el índice principal sigue siendo el que predice
#    reportes (útil para operar donde hay gente afectada) y el físico se usa para señalar celdas
#    POSIBLEMENTE SUBREPORTADAS: muy susceptibles por su terreno pero con índice principal bajo.
# 3) Calibración. Con las predicciones fuera de muestra de la validación espacial se ajusta una regresión
#    isotónica que convierte el índice en probabilidad de que la celda tenga al menos un reporte en una
#    temporada de lluvias.
# Corre desde la carpeta del proyecto. Salidas: fuentes/susceptibilidad.geojson y fuentes/confianza.json (v2),
# data/modelo_v2.json. Después correr 01_prioridades.py, 02_zonas_y_avenidas.py y 03_datos_simulados.py.
import json, numpy as np, pandas as pd, geopandas as gpd
from scipy.ndimage import gaussian_filter
from rasterio import features as rfeat
from rasterio.transform import from_origin
from sklearn.ensemble import RandomForestClassifier
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import roc_auc_score, average_precision_score, brier_score_loss
from scipy.stats import spearmanr

F = 'fuentes/'
malla = gpd.read_file(F + 'malla.gpkg')            # 15,918 celdas de 200 m con sus variables (EPSG:6369)
c = malla.centroid

# Paso 1. Hundimiento continuo (cm/año)
h = gpd.read_file(F + 'SPC_Hundimientos_ITRF.geojson').to_crs(malla.crs)
h['v'] = h.MAGNI_NUM.map({'02-10': 6.0, '11-20': 15.5, '21-30': 25.5})
x0, y0, x1, y1 = malla.total_bounds; R = 100
W, H = int((x1 - x0) / R) + 1, int((y1 - y0) / R) + 1
tr = from_origin(x0, y1, R, R)
ras = np.zeros((H, W), 'float32')
for v in sorted(h.v.unique()):   # de menor a mayor, para que la clase alta quede encima donde se traslapan
    m = rfeat.rasterize([(g, 1) for g in h[h.v == v].geometry], out_shape=(H, W), transform=tr, fill=0).astype(bool)
    ras[m] = v
ras = gaussian_filter(ras, sigma=8)                 # ~800 m de transición en los bordes de clase
col = ((c.x - x0) / R).astype(int).clip(0, W - 1); fil = ((y1 - c.y) / R).astype(int).clip(0, H - 1)
malla['hund_cm'] = ras[fil, col].round(2)
print('hundimiento continuo: min', malla.hund_cm.min(), 'max', malla.hund_cm.max(), '· celdas > 10 cm/año:', int((malla.hund_cm > 10).sum()))

# Paso 2. Variables: el modelo v1 cambia 'hundimiento' (sí/no) por 'hund_cm'
FIS = ['elev', 'pend', 'tpi', 'logacc', 'twi', 'hand', 'depresion', 'dist_rio', 'dist_agua', 'zona_geo', 'lluvia_temp', 'hund_cm', 'dist_desnivel']
SESGO = ['dens_pob', 'dens_vial', 'dist_via']       # variables de esfuerzo de reporte
VARS = FIS + SESGO
X = malla[VARS].astype(float).fillna(malla[VARS].median()); y = malla['y'].values
med = X[SESGO].median()
def corregir(Xd):
    Xc = Xd.copy()
    for v in SESGO: Xc[v] = med[v]
    return Xc

# mismos bloques espaciales de 3 km y 5 grupos que el modelo v1
bloque = ((c.x // 3000).astype(int).astype(str) + '_' + (c.y // 3000).astype(int).astype(str))
rng = np.random.RandomState(42); ub = bloque.unique(); grupo = bloque.map(dict(zip(ub, rng.randint(0, 5, len(ub))))).values
P = dict(n_estimators=1000, min_samples_leaf=25, max_features=0.3, class_weight='balanced_subsample', n_jobs=-1, random_state=42)

oof_crudo, oof_corr = np.zeros(len(y)), np.zeros(len(y))
for g in range(5):
    tr_, te = grupo != g, grupo == g
    rf = RandomForestClassifier(**P).fit(X[tr_], y[tr_])
    oof_crudo[te] = rf.predict_proba(X[te])[:, 1]
    oof_corr[te] = rf.predict_proba(corregir(X[te]))[:, 1]
    print('grupo', g, 'listo')

def met(p):
    return {'auc': round(roc_auc_score(y, p), 3), 'pr_auc': round(average_precision_score(y, p), 3),
            'recall_25': round(float(y[p >= np.quantile(p, .75)].sum() / y.sum()), 3)}
oof_v1 = np.load('/tmp/oof_v1.npy') if __import__('os').path.exists('/tmp/oof_v1.npy') else None
M = {'v1': met(oof_v1) if oof_v1 is not None else None, 'v2_sin_corregir': met(oof_crudo), 'v2_corregido': met(oof_corr)}
print(json.dumps(M, indent=1))

# Paso 3. Calibración isotónica sobre el índice corregido (fuera de muestra)
iso = IsotonicRegression(out_of_bounds='clip', y_min=0, y_max=1).fit(oof_crudo, y)
p3 = iso.predict(oof_crudo)                           # prob. de ≥1 reporte en las 3 temporadas 2016–2018
brier = {'sin_calibrar': round(brier_score_loss(y, oof_crudo), 4), 'calibrado': round(brier_score_loss(y, p3), 4), 'prevalencia_en_todas': round(brier_score_loss(y, np.full(len(y), y.mean())), 4)}
print('Brier', brier)

# Paso 4. Modelo final con todas las celdas
rf = RandomForestClassifier(**P).fit(X, y)
Xc = corregir(X)
pred = rf.predict_proba(X)[:, 1]          # índice principal (con variables de esfuerzo reales)
pred_fis = rf.predict_proba(Xc)[:, 1]     # índice físico (esfuerzo fijado en la mediana)
arboles = np.stack([t.predict_proba(X.values)[:, 1] for t in rf.estimators_])   # para la confianza
de = arboles.std(0)
# La probabilidad de cada celda sale de su predicción FUERA DE MUESTRA calibrada (p3): el modelo que la estimó no vio
# el bloque de 3 km de esa celda, así que no está inflada por sobreajuste.
prob3 = p3
prob1 = 1 - (1 - prob3) ** (1 / 3)                   # una temporada (supone temporadas independientes)
imp = dict(sorted(zip(VARS, rf.feature_importances_.round(4)), key=lambda t: -t[1]))

# Paso 5. Escribir las celdas del sitio con los valores v2 (mismas celdas y mismo orden que v1)
s1 = gpd.read_file(F + 'susceptibilidad.geojson')    # v1, 15,471 celdas visibles (WGS84)
cen = gpd.GeoDataFrame(geometry=s1.to_crs(malla.crs).centroid, crs=malla.crs)
j = gpd.sjoin(cen, malla[['geometry']].assign(k=np.arange(len(malla))), predicate='within')
j = j[~j.index.duplicated()]
k = j['k'].reindex(range(len(s1))).values
ok = ~np.isnan(k); k = np.nan_to_num(k).astype(int)
idx = 100 * pred / pred.max()
s1['p_v1'] = s1['p']
s1['p'] = np.where(ok, idx[k], s1['p']).round(1)
cort = np.percentile(s1.p, [50, 75, 90, 97])
s1['c'] = 1 + np.searchsorted(cort, s1.p.values, side='right')
s1['pr'] = np.where(ok, prob1[k] * 100, np.nan).round(1)     # % de probabilidad de reporte en una temporada
s1['hc'] = np.where(ok, malla.hund_cm.values[k], np.nan).round(1)
pf = np.where(ok, 100 * pred_fis[k] / pred_fis.max(), 0)
s1['pf'] = pf.round(1)
# posiblemente subreportada: entre el 10 % más susceptible por terreno, pero fuera del 25 % superior del índice principal
s1['sub'] = ((pf >= np.percentile(pf, 90)) & (s1.p < np.percentile(s1.p, 75))).astype(int)
print('celdas posiblemente subreportadas:', int(s1['sub'].sum()))
cambio = spearmanr(s1.p_v1, s1.p).correlation
print('Spearman v1 vs v2:', round(cambio, 3), '· cortes', cort.round(1))
s1.drop(columns=['p_v1']).to_file(F + 'susceptibilidad.geojson', driver='GeoJSON')
conf_v1 = json.load(open(F + 'confianza.json'))
de10 = np.where(ok, de[k] * 100 * 10 / pred.max(), np.nan)  # en las mismas unidades (décimas de punto) que v1
cortes_pp = np.nanpercentile(de10 / 10, [33.3, 66.7]).round(1).tolist()
json.dump({**conf_v1, 'de': np.nan_to_num(de10).round(0).astype(int).tolist(), 'cortes_pp': cortes_pp}, open(F + 'confianza.json', 'w'))

# Frecuencia observada y probabilidad media por clase (para la leyenda)
# frecuencia observada por clase, con clases asignadas a la predicción fuera de muestra (honesta)
s1['y'] = np.where(ok, y[k], 0)
oo = np.where(ok, oof_crudo[k], 0); co = np.percentile(oo, [50, 75, 90, 97])
s1['c_oof'] = 1 + np.searchsorted(co, oo, side='right')
por_clase = s1.groupby('c_oof').agg(frec_obs=('y', 'mean'), prob_temporada=('pr', 'mean'), celdas=('y', 'size'))
por_clase.index.name = 'c'
por_clase['frec_obs'] = (100 * por_clase.frec_obs).round(1); por_clase['prob_temporada'] = por_clase.prob_temporada.round(1)
json.dump({'celdas_subreportadas': int(s1['sub'].sum()), 'metricas_cv_espacial': M, 'brier': brier, 'spearman_v1_v2': round(float(cambio), 3), 'cortes_indice': cort.round(2).tolist(),
           'variables_fisicas': FIS, 'variables_sesgo': SESGO, 'mediana_sesgo': med.round(3).to_dict(), 'importancia': imp,
           'por_clase': por_clase.reset_index().to_dict('records'), 'hiperparametros': {k_: v for k_, v in P.items() if k_ != 'n_jobs'}},
          open('data/modelo_v2.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(por_clase)
