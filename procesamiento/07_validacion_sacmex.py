# Validación con datos abiertos de SACMEX / SEGIAGUA (servidor de mapas público «sacmex-open»)
#
# Qué hace:
#  1. Descarga del servidor WFS de SACMEX (sin contraseña) los reportes de encharcamiento 2024, 2025 y 2026,
#     la red secundaria de drenaje con diámetros y las zonas de encharcamiento que publica SACMEX
#     (zonas potenciales y zonas detectadas por satélite en junio de 2025 y 2026).
#  2. Prueba el índice con reportes que NO se usaron para hacerlo (2024–2026; casi todos de Iztapalapa).
#  3. Resume los diámetros de la red (de aquí sale la atarjea de 30 cm de 06_modelo_fisico.py) y prueba si
#     el diámetro de cada celda ayuda a predecir dónde se reporta.
#  4. Compara qué tan bien predicen los reportes 2022–2023 nuestro índice y las capas de zonas de SACMEX.
#
# Corre desde la carpeta del proyecto después de 06_modelo_fisico.py. Lee fuentes/susceptibilidad.geojson y
# fuentes/reportes_sacmex_2022_2023.csv (Datos Abiertos CDMX). Guarda las capas descargadas en fuentes/sacmex/
# (no se suben a GitHub por su tamaño) y el resultado en data/validacion_sacmex.json.
#
# AUC: área bajo la curva ROC. 0.5 = azar, 1 = acierto perfecto.
import json, os, re, numpy as np, pandas as pd, geopandas as gpd, requests
from sklearn.metrics import roc_auc_score as AUC

F, D = 'fuentes/', 'data/'
S = F + 'sacmex/'
os.makedirs(S, exist_ok=True)
WFS = 'https://charcos.sacmex.cdmx.gob.mx/geoserver/sacmex-open/wfs'


def baja(capa, pagina=50000):
    """Descarga una capa completa del WFS en páginas y la guarda como GeoJSON."""
    out = S + capa + '.geojson'
    if os.path.exists(out):
        return out
    feats, ini = [], 0
    while True:
        p = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES='sacmex-open:' + capa,
                 COUNT=pagina, STARTINDEX=ini, OUTPUTFORMAT='application/json', SRSNAME='EPSG:4326')
        r = requests.get(WFS, params=p, timeout=600)
        r.raise_for_status()
        f = r.json()['features']
        feats += f
        ini += len(f)
        if len(f) < pagina:
            break
    json.dump({'type': 'FeatureCollection', 'features': feats}, open(out, 'w'))
    return out


CAPAS = {'zp': 'encharcamientos', 's25': 'zonas_inundacion_cdmx_junio_2025',
         's26': 'zonas_inundacion_cdmx_junio_2026', 'sen': 'encharcamientos_sentinel_junio_2025'}
for c in ['encharcamientos_2024', 'encharcamientos_2025', 'encharcamientos_2026', 'drainage_secondary_network',
          *CAPAS.values()]:
    baja(c)

cel = gpd.read_file(F + 'susceptibilidad.geojson').to_crs(4326)
cel['id'] = np.arange(len(cel))
cel.index = cel['id'].values


def cuenta(df, lon, lat):
    g = gpd.GeoDataFrame(df.copy(), geometry=gpd.points_from_xy(df[lon], df[lat]), crs=4326)
    j = gpd.sjoin(g, cel[['id', 'geometry']].reset_index(drop=True), predicate='within')
    return j, j['id'].value_counts().reindex(cel.index).fillna(0)


r22 = pd.read_csv(F + 'reportes_sacmex_2022_2023.csv')
_, cel['r22'] = cuenta(r22, 'longitud', 'latitud')
nv = []
for a in (2024, 2025, 2026):
    for f in json.load(open(S + f'encharcamientos_{a}.geojson'))['features']:
        x, y = f['geometry']['coordinates'][:2]
        nv.append((a, x, y))
nv = pd.DataFrame(nv, columns=['anio', 'lon', 'lat'])
jnv, cel['r24'] = cuenta(nv, 'lon', 'lat')

res = {'fuente': WFS, 'reportes_2022_2023_en_malla': int(cel.r22.sum()),
       'reportes_2024_2026_total': len(nv), 'reportes_2024_2026_en_malla': int(cel.r24.sum()),
       'auc_ciudad_2022_2023': {k: round(AUC(cel.r22 > 0, s * cel[k]), 3)
                                for k, s in [('p', 1), ('pr', 1), ('pf', 1), ('u10', -1)]}}

# ---- 2. Reportes 2024–2026 (Iztapalapa) ----
iz = cel[cel.a == 'Iztapalapa']
top = iz.p >= iz.p.quantile(0.75)
nuevas = iz[(iz.n == 0) & (iz.r22 == 0)]
res['iztapalapa_2024_2026'] = {
    'celdas': len(iz), 'celdas_con_reporte': int((iz.r24 > 0).sum()), 'reportes': int(iz.r24.sum()),
    'auc': {k: round(AUC(iz.r24 > 0, s * iz[k]), 3) for k, s in [('p', 1), ('pr', 1), ('pf', 1), ('u10', -1)]},
    'auc_p_por_anio': {int(a): round(AUC(iz.index.isin(jnv[jnv.anio == a]['id']), iz.p), 3) for a in (2024, 2025, 2026)},
    'pct_reportes_en_25pct_mas_riesgoso': round(float(iz.loc[top, 'r24'].sum() / iz.r24.sum() * 100), 1),
    'auc_p_celdas_sin_reporte_previo': round(AUC(nuevas.r24 > 0, nuevas.p), 3),
    'celdas_sin_reporte_previo': len(nuevas), 'de_ellas_con_reporte_2024_2026': int((nuevas.r24 > 0).sum())}

# ---- 3. Red secundaria de drenaje ----
COMERCIALES = {15, 20, 25, 30, 38, 45, 61, 76, 91, 107, 122, 152, 183, 213, 244, 305}


def diametro(s):
    """El campo DIAMETRO viene como 'longitud - dato - diámetro' o solo 'diámetro' (cm)."""
    if s is None or (isinstance(s, float) and np.isnan(s)):
        return np.nan
    t = [x for x in re.split(r'\s*-\s*', str(s).strip()) if x]
    try:
        d = float(t[-1])
    except (ValueError, IndexError):
        return np.nan
    return d if round(d) in COMERCIALES else np.nan


filas = []
for f in json.load(open(S + 'drainage_secondary_network.geojson'))['features']:
    g = f['geometry']['coordinates']
    pts = [p for linea in g for p in linea] if f['geometry']['type'] == 'MultiLineString' else g
    x, y = pts[len(pts) // 2][:2]
    filas.append((diametro(f['properties'].get('DIAMETRO')), f['properties'].get('length') or 0, x, y))
red = pd.DataFrame(filas, columns=['D', 'long', 'lon', 'lat'])
con = red[red.D.notna()]
reparto = (con.groupby(con.D.round())['long'].sum() / con['long'].sum() * 100).round(1).sort_values(ascending=False)
jr, _ = cuenta(red, 'lon', 'lat')
dc = jr.groupby('id').D.max().reindex(cel.index)
m = dc.notna()
res['red_secundaria'] = {
    'tramos': len(red), 'pct_tramos_con_diametro': round(float(red.D.notna().mean() * 100), 1),
    'pct_longitud_sin_diametro': round(float(red.loc[red.D.isna(), 'long'].sum() / red['long'].sum() * 100), 1),
    'reparto_longitud_pct': {f'{int(k)} cm': float(v) for k, v in reparto.head(6).items()},
    'celdas_con_diametro': int(m.sum()),
    'auc_diametro_max_menor_mas_riesgo': round(AUC(cel.loc[m, 'r22'] > 0, -dc[m]), 3)}

# ---- 4. Capas de zonas de SACMEX contra reportes 2022–2023 ----
cm = cel[['id', 'geometry']].reset_index(drop=True).to_crs(32614)
area = cm.set_index('id').area
res['capas_sacmex'] = {}
for k, capa in CAPAS.items():
    z = gpd.read_file(S + capa + '.geojson').to_crs(32614)
    z = z[z.geometry.notna() & z.is_valid]
    it = gpd.overlay(cm, z[['geometry']], how='intersection', keep_geom_type=True)
    cub = (it.area.groupby(it['id']).sum() / area).reindex(cel.index).fillna(0)
    res['capas_sacmex'][capa] = {'poligonos': len(z), 'area_km2': round(float(z.area.sum() / 1e6), 2),
                                 'celdas_tocadas': int((cub > 0).sum()),
                                 'auc_para_reportes_2022_2023': round(AUC(cel.r22 > 0, cub), 3)}

json.dump(res, open(D + 'validacion_sacmex.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False, indent=1))
