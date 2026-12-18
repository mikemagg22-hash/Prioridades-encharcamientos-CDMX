# DATOS SIMULADOS para la página de demostración (demo.html)
# Ninguno de estos registros es real. Imitan el FORMATO de los datos que se pedirían a
# SEGIAGUA y a la SGIRPC, para mostrar qué haría la herramienta con los datos oficiales.
# Semilla fija: siempre genera los mismos datos.
import json, os, numpy as np, pandas as pd, geopandas as gpd
from shapely.geometry import Point

rng = np.random.default_rng(2026)
OUT = 'data/demo/'
os.makedirs(OUT, exist_ok=True)
CRS = 'EPSG:6369'

cel = gpd.read_file('data/descargas/prioridades_encharcamientos_cdmx.gpkg', layer='celdas')
cel = cel[cel.indice.notna()].reset_index(drop=True)
zon = gpd.read_file('data/zonas_criticas.geojson').to_crs(CRS)

def punto_en(geom_series, n, pesos=None):
    """n puntos al azar dentro de las celdas, eligiendo celdas con los pesos dados"""
    idx = rng.choice(len(geom_series), size=n, p=pesos)
    b = geom_series.iloc[idx].bounds.values
    x = rng.uniform(b[:, 0], b[:, 2]); y = rng.uniform(b[:, 1], b[:, 3])
    return idx, x, y

def a_wgs(x, y):
    g = gpd.GeoSeries(gpd.points_from_xy(x, y), crs=CRS).to_crs('EPSG:4326')
    return g.y.round(5).values, g.x.round(5).values

def guardar(df, nombre, cols):
    df[cols].to_csv(OUT + nombre + '.csv', index=False, encoding='utf-8-sig')
    feats = [{'type': 'Feature', 'properties': {k: (None if pd.isna(r[k]) else (r[k].item() if hasattr(r[k], 'item') else r[k])) for k in cols if k not in ('lat', 'lon')},
              'geometry': {'type': 'Point', 'coordinates': [r.lon, r.lat]}} for _, r in df.iterrows()]
    json.dump({'type': 'FeatureCollection', 'features': feats}, open(OUT + nombre + '.geojson', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(nombre, len(df))

# 1. SEGIAGUA · Reportes de encharcamiento del Operativo Tlaloque 2019–2026 (simulados)
#    Mezcla: 65 % siguen la susceptibilidad del modelo, 35 % caen al azar en la zona urbana.
N = 2400
w = (cel.indice.values / 100) ** 3; w = w / w.sum()
n1 = int(N * 0.65)
i1, x1, y1 = punto_en(cel.geometry, n1, w)
i2, x2, y2 = punto_en(cel.geometry, N - n1)
idx = np.r_[i1, i2]; x = np.r_[x1, x2]; y = np.r_[y1, y2]
lat, lon = a_wgs(x, y)
anio = rng.choice(np.arange(2019, 2027), size=N, p=np.array([8, 9, 10, 11, 12, 14, 18, 18]) / 100)
mes = rng.choice(np.arange(5, 11), size=N, p=[.06, .20, .27, .25, .17, .05])
dia = rng.integers(1, 29, size=N); hora = rng.choice(np.arange(24), size=N, p=np.r_[np.full(14, .5), np.full(10, 9.3)] / np.r_[np.full(14, .5), np.full(10, 9.3)].sum())
causas = ['Basura en coladeras', 'Capacidad del drenaje rebasada', 'Hundimiento del terreno', 'Falla en cárcamo de bombeo', 'Escurrimiento de zona alta']
rep = pd.DataFrame({'folio': [f'TLQ-{a}-{i:05d}' for i, a in enumerate(anio, 1)],
                    'fecha': [f'{a}-{m:02d}-{d:02d}' for a, m, d in zip(anio, mes, dia)], 'hora': [f'{h:02d}:{rng.integers(0, 60):02d}' for h in hora],
                    'alcaldia': cel.alcaldia.values[idx], 'colonia': cel.colonia_ref.fillna('').values[idx],
                    'tirante_cm': np.clip(rng.gamma(2.2, 11, N), 5, 120).round(0).astype(int), 'duracion_h': np.clip(rng.gamma(1.8, 1.4, N), .3, 18).round(1),
                    'causa': rng.choice(causas, size=N, p=[.42, .30, .12, .08, .08]), 'lat': lat, 'lon': lon})
rep['indice_celda'] = cel.indice.values[idx].round(1); rep['clase_celda'] = cel.clase.values[idx]
rep = rep.sort_values('fecha').reset_index(drop=True)
guardar(rep, 'reportes_tlaloque_SIMULADO', ['folio', 'fecha', 'hora', 'alcaldia', 'colonia', 'tirante_cm', 'duracion_h', 'causa', 'indice_celda', 'clase_celda', 'lat', 'lon'])

# 2. SEGIAGUA · Inventario de coladeras dentro de las zonas críticas (simulado)
#    Cada zona recibe una proporción distinta de coladeras azolvadas para mostrar cómo cambia la prioridad.
filas = []
for _, z in zon.iterrows():
    n = int(z.km2 * rng.integers(70, 110))
    p_az = rng.beta(2, 4)                       # proporción azolvada propia de la zona
    minx, miny, maxx, maxy = z.geometry.bounds
    pts = []
    while len(pts) < n:
        px, py = rng.uniform(minx, maxx, n), rng.uniform(miny, maxy, n)
        pts += [(a, b) for a, b in zip(px, py) if z.geometry.contains(Point(a, b))]
    pts = np.array(pts[:n]); la, lo = a_wgs(pts[:, 0], pts[:, 1])
    est = rng.choice(['Limpia', 'Azolvada', 'Sin tapa'], size=n, p=[1 - p_az - .03, p_az, .03])
    dias = rng.integers(10, 900, n)
    for k in range(n):
        filas.append({'id_coladera': f'COL-{int(z.id):03d}-{k:04d}', 'zona': int(z.id), 'estado': est[k], 'tipo': rng.choice(['Rejilla pluvial', 'Coladera de banqueta', 'Boca de tormenta'], p=[.45, .4, .15]),
                      'ultimo_desazolve': str((pd.Timestamp('2026-12-01') - pd.Timedelta(days=int(dias[k]))).date()), 'lat': la[k], 'lon': lo[k]})
col = pd.DataFrame(filas)
guardar(col, 'coladeras_SIMULADO', ['id_coladera', 'zona', 'estado', 'tipo', 'ultimo_desazolve', 'lat', 'lon'])

# 3. SEGIAGUA · Pluviómetros con la lluvia de una tormenta simulada (núcleo al oriente)
ciudad = gpd.read_file('data/alcaldias.geojson').to_crs(CRS).union_all()
minx, miny, maxx, maxy = ciudad.bounds
est_p = []
while len(est_p) < 78:
    px, py = rng.uniform(minx, maxx), rng.uniform(miny, maxy)
    if ciudad.contains(Point(px, py)): est_p.append((px, py))
est_p = np.array(est_p)
cx, cy = 494000, 2147000          # centro de la tormenta (oriente, cerca de Iztacalco–Iztapalapa)
d = np.hypot(est_p[:, 0] - cx, est_p[:, 1] - cy) / 1000
mm = np.clip(62 * np.exp(-(d / 7.5) ** 2) + rng.normal(4, 3, len(d)), 0, None).round(1)
la, lo = a_wgs(est_p[:, 0], est_p[:, 1])
plu = pd.DataFrame({'estacion': [f'PLV-{i:03d}' for i in range(1, len(d) + 1)], 'lluvia_mm': mm, 'intensidad_max_mm_h': (mm * rng.uniform(.35, .6, len(d))).round(1), 'lat': la, 'lon': lo})
guardar(plu, 'pluviometros_tormenta_SIMULADO', ['estacion', 'lluvia_mm', 'intensidad_max_mm_h', 'lat', 'lon'])

# 4. SEGIAGUA · Cárcamos de bombeo (simulados)
i, x, y = punto_en(cel.geometry, 42, w)
la, lo = a_wgs(x, y)
car = pd.DataFrame({'carcamo': [f'Cárcamo {k}' for k in range(1, 43)], 'capacidad_l_s': rng.choice([300, 500, 800, 1200, 2000, 3500], 42), 'estado': rng.choice(['Operando', 'Operando', 'Operando', 'Mantenimiento'], 42), 'lat': la, 'lon': lo})
guardar(car, 'carcamos_SIMULADO', ['carcamo', 'capacidad_l_s', 'estado', 'lat', 'lon'])

# 5. SGIRPC · Puntos críticos de encharcamiento (363, con mayoría en Iztapalapa, como se ha informado públicamente)
izt = cel.alcaldia.values == 'Iztapalapa'
w_iz = np.where(izt, w * (0.6 / w[izt].sum()), w * (0.4 / w[~izt].sum()))
i, x, y = punto_en(cel.geometry, 363, w_iz / w_iz.sum())
la, lo = a_wgs(x, y)
pc = pd.DataFrame({'id_punto': [f'PC-{k:03d}' for k in range(1, 364)], 'alcaldia': cel.alcaldia.values[i], 'colonia': cel.colonia_ref.fillna('').values[i],
                   'nivel': rng.choice(['Alto', 'Medio', 'Bajo'], 363, p=[.35, .45, .2]), 'lat': la, 'lon': lo})
guardar(pc, 'puntos_criticos_SGIRPC_SIMULADO', ['id_punto', 'alcaldia', 'colonia', 'nivel', 'lat', 'lon'])

# 6. Resultados de ejemplo que calcula la demostración
#    a) "Validación": qué parte de los reportes simulados cae en celdas Alta o Muy alta, por año
rep['alta'] = rep.clase_celda.isin(['Alta', 'Muy alta'])
val = rep.groupby(rep.fecha.str[:4]).agg(reportes=('folio', 'size'), en_alta=('alta', 'sum')).reset_index().rename(columns={'fecha': 'anio'})
val['pct'] = (100 * val.en_alta / val.reportes).round(1)
#    b) Prioridad ajustada por coladeras azolvadas
cz = col.groupby('zona').agg(coladeras=('estado', 'size'), azolvadas=('estado', lambda s: int((s != 'Limpia').sum()))).reset_index()
cz['pct_azolvadas'] = (100 * cz.azolvadas / cz.coladeras).round(1)
zp = pd.DataFrame({'zona': zon.id.astype(int), 'nombre': zon.nombre, 'alcaldia': zon.alcaldia, 'puntaje': zon.puntaje}).merge(cz, on='zona')
zp['puntaje_ajustado'] = zp.puntaje * (0.5 + zp.pct_azolvadas / 100 * 1.5)
zp['puntaje_ajustado'] = (100 * zp.puntaje_ajustado / zp.puntaje_ajustado.max()).round(1)
zp['lugar_antes'] = zp.puntaje.rank(ascending=False, method='first').astype(int)
zp['lugar_despues'] = zp.puntaje_ajustado.rank(ascending=False, method='first').astype(int)
#    c) Tormenta: lluvia interpolada (IDW) en cada zona y zonas en alerta
zc = zon.geometry.representative_point()
D = np.hypot(zc.x.values[:, None] - est_p[None, :, 0], zc.y.values[:, None] - est_p[None, :, 1]) + 1
W = 1 / D ** 2
zp['lluvia_mm'] = ((W * mm[None, :]).sum(1) / W.sum(1)).round(1)
#    d) Puntos críticos simulados que caen en celdas Alta/Muy alta y en zonas críticas
pc_g = gpd.GeoDataFrame(pc, geometry=gpd.points_from_xy(pc.lon, pc.lat), crs='EPSG:4326').to_crs(CRS)
pc_alta = int(gpd.sjoin(pc_g, cel[cel.clase.isin(['Alta', 'Muy alta'])][['geometry']], predicate='within').index.nunique())
pc_zona = int(gpd.sjoin(pc_g, zon[['geometry']], predicate='within').index.nunique())
#    e) Cárcamo más cercano a cada zona
car_g = gpd.GeoDataFrame(car, geometry=gpd.points_from_xy(car.lon, car.lat), crs='EPSG:4326').to_crs(CRS)
cerca = gpd.sjoin_nearest(gpd.GeoDataFrame({'zona': zon.id.astype(int)}, geometry=zc, crs=CRS), car_g[['carcamo', 'capacidad_l_s', 'estado', 'geometry']], distance_col='dist_m').drop_duplicates('zona')
zp = zp.merge(cerca[['zona', 'carcamo', 'capacidad_l_s', 'estado', 'dist_m']], on='zona', how='left')
zp['dist_m'] = zp.dist_m.round(0)
tot = {'puntos_criticos': 363, 'pc_en_alta': pc_alta, 'pc_en_zona': pc_zona, 'validacion': val.to_dict('records'), 'total_reportes': int(len(rep)), 'pct_total': round(100 * rep.alta.mean(), 1),
       'zonas': zp.sort_values('lugar_despues').to_dict('records')}
json.dump(tot, open(OUT + 'resultados_SIMULADOS.json', 'w', encoding='utf-8'), ensure_ascii=False)
print(val.to_string()); print('pct total', tot['pct_total'])
print(zp.sort_values('lugar_despues').head(8)[['zona', 'nombre', 'pct_azolvadas', 'lugar_antes', 'lugar_despues', 'lluvia_mm']].to_string())

# 7. Estaciones de transporte (reales, del GTFS) que quedan dentro de cada zona crítica,
#    para que la simulación en vivo avise qué estaciones se afectan cuando una zona entra en alerta
est = gpd.read_file('data/estaciones.geojson')
j = gpd.sjoin(est, gpd.read_file('data/zonas_criticas.geojson')[['id', 'geometry']], predicate='within')
json.dump([{'nombre': r.stop_name, 'sistema': r.sistema, 'linea': r.linea, 'zona': int(r.id), 'lat': round(r.geometry.y, 5), 'lon': round(r.geometry.x, 5)} for _, r in j.iterrows()],
          open(OUT + 'estaciones_en_zonas.json', 'w', encoding='utf-8'), ensure_ascii=False)
