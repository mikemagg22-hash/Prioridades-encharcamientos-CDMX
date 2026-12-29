# Modelo físico lluvia – escurrimiento – drenaje – encharcamiento (celdas de 200 m)
#
# Complementa al modelo estadístico (00_modelo_v2.py). Aquel dice DÓNDE se reporta más;
# éste dice CUÁNTA LLUVIA EN UNA HORA hace falta para que cada celda se encharque, y qué tirante
# (profundidad de agua) dejaría una tormenta dada. Procedimiento:
#
#  Paso 1. Escurrimiento directo con el Número de Curva del SCS (NRCS, TR-55):
#          S = 25400/CN − 254 ;  Ia = 0.2·S ;  Q = (P − Ia)² / (P − Ia + S)   [mm]
#          CN de cada celda = f·98 + (1 − f)·CN_permeable, con f = fracción impermeable (estimada) y
#          CN_permeable según la zona geotécnica (I lomas → suelo B, II transición → C, III lago → D).
#  Paso 2. Capacidad del drenaje (red combinada: aguas negras + lluvia en el mismo tubo):
#          q = q0·(1 − β·hund/25.5) − q_negras   [mm/h], el hundimiento resta pendiente a los tubos.
#          Exceso que no entra al drenaje en una tormenta de t = 1 h:  E = max(0, Q − q·t)
#  Paso 3. Llenado de la depresión (paraboloide de profundidad d y huella de 4 ha, r = 112.8 m):
#          V = E·A_aport/1000 ;  V(h) = π r² h² / (2d)  →  h = sqrt(2 d V / (π r²)),  h ≤ d (luego se desborda)
#  Paso 4. q0 sale de la capacidad de una atarjea de 30 cm (Manning), el diámetro del 76.8 % de la red
#          secundaria según la capa pública de SACMEX (ver 07_validacion_sacmex.py); β y A_cap se calibran con los
#          reportes 2016–2018 (validación espacial de 5 grupos).
#  Paso 5. Lluvia umbral (h = 10 y 30 cm) despejando P de la ecuación del Paso 1 (fórmula cerrada) y
#          tirante para tormentas de 20, 40 y 60 mm en una hora.
#
# Corre desde la carpeta del proyecto, después de 00_modelo_v2.py y antes de 01_prioridades.py. Salidas:
# data/modelo_fisico.json (parámetros, validación, sensibilidad) y los campos u10, u30 (lluvia en 1 h, mm, que
# deja 10 y 30 cm) y h40 (tirante en cm con 40 mm en 1 h) en fuentes/susceptibilidad.geojson.
# 01_prioridades.py los pasa a las celdas del sitio y 02_zonas_y_avenidas.py a las zonas críticas.
import json, numpy as np, pandas as pd, geopandas as gpd
from sklearn.metrics import roc_auc_score, average_precision_score

F, D = 'fuentes/', 'data/'
m = gpd.read_file(F + 'malla.gpkg')                     # 15,918 celdas (EPSG:6369)
c = m.centroid
A_CELDA = 200 * 200                                     # m²

# hundimiento continuo (cm/año) que calculó 00_modelo_v2.py, leído de vuelta en la malla
s1 = gpd.read_file(F + 'susceptibilidad.geojson')
cen = gpd.GeoDataFrame(geometry=s1.to_crs(m.crs).centroid, crs=m.crs)
j = gpd.sjoin(cen, m[['geometry']].assign(k=np.arange(len(m))), predicate='within')
j = j[~j.index.duplicated()]
hund = np.zeros(len(m)); hund[j['k'].values] = s1['hc'].fillna(0).values[j.index.values]
k_s1 = j['k'].reindex(range(len(s1))).values           # celda de la malla de cada celda del sitio

# ---------- Paso 1. Número de Curva ----------
# Fracción impermeable estimada (SUPUESTO, no hay mapa de uso de suelo a 200 m en este proyecto):
# crece con la densidad de población y de calles; 0.10 en zonas sin población ni calles, hasta 0.95.
f_imp = np.clip(0.10 + 0.70 * np.minimum(m.dens_pob / 250, 1) + 0.15 * np.minimum(m.dens_vial / 15, 1), 0.10, 0.95).values
CN_PERM = {1: 61.0, 2: 74.0, 3: 80.0}                   # TR-55, espacios abiertos en buen estado, suelos B, C, D
cn_p = m.zona_geo.map(CN_PERM).fillna(74).values
CN = f_imp * 98 + (1 - f_imp) * cn_p
S = 25400 / CN - 254
Ia = 0.2 * S

def Q_scs(P):
    x = np.maximum(P - Ia, 0)
    return x * x / (x + S + 1e-9)

def P_de_Q(Q):            # inversa exacta: (P−Ia)² = Q(P−Ia+S) → x = [Q + √(Q² + 4QS)]/2
    return Ia + (Q + np.sqrt(Q * Q + 4 * Q * S)) / 2

# ---------- Paso 2. Drenaje ----------
DOT, RET, PICO = 200.0, 0.75, 2.0                       # L/hab/día, coef. de retorno, factor de pico (supuestos usuales)
q_negras = m.dens_pob.values * DOT * RET * PICO / 86400 * 0.36   # L/s/ha → mm/h (1 L/s/ha = 0.36 mm/h)
T = 1.0                                                  # duración de la tormenta (h)

# ---------- Paso 3. Geometría de la depresión ----------
GUARN = 0.15                                             # altura de guarnición: la calle guarda 15 cm antes de subir a la banqueta
d = m.depresion.values + GUARN                           # profundidad útil (m)
R0 = np.sqrt(A_CELDA / np.pi)                            # radio de la huella del charco = el de un círculo de 4 ha (112.8 m)
r = np.full(len(m), R0)
a_up = 10 ** m.logacc.values                             # área de aportación (m²) del MDE

def capacidad(q0, beta):
    return np.maximum(q0 * (1 - beta * hund / 25.5) - q_negras, 0.5)

def tirante(P, q0, beta, acap):
    E = np.maximum(Q_scs(P) - capacidad(q0, beta) * T, 0)
    V = E / 1000 * np.minimum(a_up, acap)
    h = np.sqrt(2 * d * V / (np.pi * r * r))
    return np.minimum(h, d)

def umbral(hobj, q0, beta, acap):
    """Lluvia en 1 h (mm) que produce un tirante hobj; inf si la depresión se desborda antes."""
    V = np.pi * r * r * hobj * hobj / (2 * d)
    E = 1000 * V / np.minimum(a_up, acap)
    P = P_de_Q(E + capacidad(q0, beta) * T)
    return np.where(d >= hobj, P, np.inf)

# ---------- Paso 4. Calibración ----------
# 4a) q0 NO se puede calibrar con la ubicación de los reportes: subir o bajar q0 mueve la lluvia umbral de todas
#     las celdas casi por igual y no cambia su orden (se comprobó: el AUC queda en 0.605–0.607 de q0 = 10 a 80 mm/h).
#     Para fijar su NIVEL hace falta saber cuánto llovió en cada reporte (hora y pluviógrafo). Mientras tanto se toma
#     de la hidráulica: una atarjea de 30 cm a tubo lleno, Manning n = 0.013, S = 0.002, sirviendo 2.5 ha
#     (SUPUESTO de área servida por tramo). El diámetro de 30 cm se tomó de la red secundaria publicada por SACMEX
#     (capa drainage_secondary_network, 299,534 tramos): por longitud, 76.8 % es de 30 cm, 14.0 % de 38 cm y
#     7.7 % de 45 cm. La versión anterior suponía 45 cm (q0 = 18.4 mm/h).
n_m, D_AT, S0, A_SERV = 0.013, 0.30, 0.002, 2.5e4
Qt = (1 / n_m) * (np.pi * D_AT ** 2 / 4) * (D_AT / 4) ** (2 / 3) * S0 ** 0.5    # m³/s
q0 = round(Qt * 3600 / A_SERV * 1000, 1)                                       # mm/h
ref = {'diametro_m': D_AT, 'Q_atarjea_m3s': round(Qt, 4), 'area_servida_ha': A_SERV / 1e4, 'q0_mm_h': q0}
print('referencia atarjea 30 cm:', ref)

# 4b) beta (efecto del hundimiento) y A_cap (área máxima que aporta a un charco) sí cambian el orden: se calibran
#     con los reportes 2016–2018 y se validan en bloques espaciales de 3 km (mismos 5 grupos que el modelo v2).
y = m['y'].values
bloque = ((c.x // 3000).astype(int).astype(str) + '_' + (c.y // 3000).astype(int).astype(str))
rng = np.random.RandomState(42); ub = bloque.unique(); grupo = bloque.map(dict(zip(ub, rng.randint(0, 5, len(ub))))).values

def puntaje(P10):                                        # menos lluvia necesaria = más susceptible
    return -np.minimum(P10, 500)

REJ = [(b, ac) for b in (0, .2, .4, .6, .8) for ac in (2e4, 4e4, 1e5, 2.5e5, 5e5, 1e6, 1e7)]
U = {p: umbral(0.10, q0, *p) for p in REJ}
auc = lambda yy, sc: roc_auc_score(yy, sc)
oof = np.zeros(len(y)); elegidos = []
for g in range(5):
    tr_, te = grupo != g, grupo == g
    mejor = max(REJ, key=lambda p: auc(y[tr_], puntaje(U[p][tr_])))
    elegidos.append([float(v) for v in mejor])
    oof[te] = puntaje(U[mejor][te])
beta, acap = max(REJ, key=lambda p: auc(y, puntaje(U[p])))
val = {'auc_oof': round(auc(y, oof), 3), 'pr_auc_oof': round(average_precision_score(y, oof), 3),
       'recall_25_oof': round(float(y[oof >= np.quantile(oof, .75)].sum() / y.sum()), 3),
       'parametros_por_grupo': elegidos}
print('calibrado: q0 =', q0, 'mm/h (fijo) · beta =', beta, '· A_cap =', acap / 1e4, 'ha')
print('validación fuera de muestra:', val)

# sensibilidad: cuánto cambia la lluvia umbral mediana si q0 fuera otro (para leer los umbrales con cautela)
sens = []
for q in (q0, 10.0, 15.0, 18.4, 25.0):
    u = umbral(0.10, q, beta, acap)
    sens.append({'q0': float(q), 'u10_mediana': round(float(np.median(u[np.isfinite(u)])), 1), 'auc': round(auc(y, puntaje(u)), 3)})
print('sensibilidad a q0:', sens)

# ---------- Paso 5. Resultados ----------
u10 = umbral(0.10, q0, beta, acap); u30 = umbral(0.30, q0, beta, acap)
h20, h40, h60 = (tirante(P, q0, beta, acap) for P in (20.0, 40.0, 60.0))
# frecuencia con que se reportó encharcamiento según la lluvia umbral (comprueba que el modelo ordena bien)
clases = [(0, 20), (20, 30), (30, 40), (40, 60), (60, 1e9)]
tabla = []
for a, b in clases:
    k = (u10 >= a) & (u10 < b)
    tabla.append({'rango': f'{a}–{b if b < 1e9 else "más"} mm', 'celdas': int(k.sum()),
                  'con_reporte_pct': round(100 * y[k].mean(), 1) if k.sum() else None})
print(pd.DataFrame(tabla).to_string(index=False))

res = dict(parametros={'q0_mm_h': float(q0), 'beta': float(beta), 'A_cap_ha': float(acap / 1e4), 'T_h': T,
                       'guarnicion_m': GUARN, 'dotacion_L_hab_d': DOT},
           validacion=val, sensibilidad_q0=sens, por_umbral=tabla, referencia_atarjea=ref,
           resumen={'u10_mediana': round(float(np.median(u10[np.isfinite(u10)])), 1),
                    'celdas_u10_menor_30': int((u10 < 30).sum()), 'celdas_h40_10cm': int((h40 >= .10).sum()),
                    'cn_mediana': round(float(np.median(CN)), 1),
                    'capacidad_mediana_mm_h': round(float(np.median(capacidad(q0, beta))), 1)})

# a las celdas del sitio
ok = ~np.isnan(k_s1); kk = np.nan_to_num(k_s1).astype(int)
fin = lambda v: np.where(np.isfinite(v), np.round(np.minimum(v, 200), 0), 200)
s1['u10'] = np.where(ok, fin(u10)[kk], 200)               # 200 = "no se encharca 10 cm con lluvias realistas"
s1['u30'] = np.where(ok, fin(u30)[kk], 200)
s1['h40'] = np.where(ok, np.round(100 * h40[kk], 0), 0)   # cm con 40 mm en 1 h
s1.to_file(F + 'susceptibilidad.geojson', driver='GeoJSON')

json.dump(res, open(D + 'modelo_fisico.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(res['resumen']))
