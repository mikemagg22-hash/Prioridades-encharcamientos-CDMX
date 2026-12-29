# Prioridades de mantenimiento ante encharcamientos · CDMX
# Toma el índice de susceptibilidad del proyecto «¿Dónde se encharca la CDMX?» y le agrega:
#   - lo que queda expuesto en cada celda (población, viviendas, escuelas, hospitales, mercados,
#     estaciones de transporte, pasos a desnivel), y
#   - una colonia de referencia para que la lista se pueda usar en campo.
# Todo se calcula en EPSG:6369 (ITRF2008 / UTM 14N) y se exporta en WGS84.
# Uso: python procesamiento/01_prioridades.py   (desde la carpeta del proyecto)
import json, os, re, zipfile, numpy as np, pandas as pd, geopandas as gpd

F, OUT, DES = 'fuentes/', 'data/', 'data/descargas/'
os.makedirs(DES, exist_ok=True)
CRS = 'EPSG:6369'
NOM_CLASE = {1: 'Muy baja', 2: 'Baja', 3: 'Media', 4: 'Alta', 5: 'Muy alta'}

# Paso 1. Celdas con su índice (mismo orden que confianza.json)
cel = gpd.read_file(F + 'susceptibilidad.geojson').to_crs(CRS)
cel['id'] = np.arange(len(cel))
conf = json.load(open(F + 'confianza.json'))
de = np.array(conf['de']) / 10
cel['conf'] = np.where(de < conf['cortes_pp'][0], 'Alta', np.where(de < conf['cortes_pp'][1], 'Media', 'Baja'))
cel['area_cel'] = cel.area

# Paso 2. Exposición desde los indicadores por AGEB del Atlas de Riesgos (reparto proporcional al área)
ag = gpd.read_file(F + 'INDICADORES_AGEB.geojson').to_crs(CRS)
ag['area_ag'] = ag.area
CAMPOS = {'POB_TOT': 'pob', 'VIV_TOT': 'viv', 'ESCUELAS': 'esc', 'HOSPITALES': 'hos', 'MERCADOS': 'mer', 'POB_DIC': 'dis'}
inter = gpd.overlay(cel[['id', 'geometry']], ag[['CVEGEO', 'VUL_SOCIAL', 'area_ag'] + list(CAMPOS) + ['geometry']], how='intersection')
inter['w'] = inter.area / inter['area_ag']
for k, v in CAMPOS.items():
    inter[v] = inter[k].fillna(0) * inter['w']
suma = inter.groupby('id')[list(CAMPOS.values())].sum()
inter['a'] = inter.area
dom = inter.sort_values('a', ascending=False).drop_duplicates('id').set_index('id')[['CVEGEO', 'VUL_SOCIAL']]
cel = cel.join(suma, on='id').join(dom, on='id')
for v in CAMPOS.values():
    cel[v] = cel[v].fillna(0)
cel['VUL_SOCIAL'] = cel['VUL_SOCIAL'].fillna('N/D').replace({'Muy Alto': 'Muy alto', 'Muy Bajo': 'Muy bajo'})
cel['CVEGEO'] = cel['CVEGEO'].fillna('')

# Paso 3. Estaciones de transporte masivo (GTFS de la CDMX): Metro, Metrobús, Tren Ligero, Trolebús, Cablebús, Suburbano
SIST = {'METRO': 'Metro', 'MB': 'Metrobús', 'TL': 'Tren Ligero', 'TROLE': 'Trolebús', 'SEMOVI': 'Trolebús', 'CBB': 'Cablebús', 'SUB': 'Suburbano'}
rt = pd.read_csv(F + 'routes.txt'); tr = pd.read_csv(F + 'trips.txt'); st = pd.read_csv(F + 'stop_times.txt'); sp = pd.read_csv(F + 'stops.txt')
rt = rt[rt.agency_id.isin(SIST)]
m = st.merge(tr[['trip_id', 'route_id']], on='trip_id').merge(rt[['route_id', 'agency_id', 'route_short_name']], on='route_id')
m['sistema'] = m.agency_id.map(SIST)
g = m.groupby('stop_id').agg(sistema=('sistema', 'first'), linea=('route_short_name', lambda s: ', '.join(sorted(set(map(str, s)))))).reset_index()
est = sp.merge(g, on='stop_id')
est = gpd.GeoDataFrame(est, geometry=gpd.points_from_xy(est.stop_lon, est.stop_lat), crs='EPSG:4326').to_crs(CRS)
# una estación por nombre y sistema (los andenes de cada sentido vienen como paradas distintas)
est = est.dissolve(by=['stop_name', 'sistema'], aggfunc={'linea': 'first'}).reset_index()
est['geometry'] = est.geometry.centroid
j = gpd.sjoin(est, cel[['id', 'c', 'p', 'geometry']], predicate='within', how='left')
est['id_celda'] = j['id'].values; est['clase'] = j['c'].values; est['indice'] = j['p'].values
cel = cel.join(j.groupby('id').size().rename('est'), on='id'); cel['est'] = cel['est'].fillna(0).astype(int)
nombres = j.dropna(subset=['id']).groupby('id').apply(lambda d: '; '.join(d.stop_name + ' (' + d.sistema + ')'), include_groups=False)
cel = cel.join(nombres.rename('est_nom'), on='id'); cel['est_nom'] = cel['est_nom'].fillna('')

# Paso 4. Pasos a desnivel que cruzan cada celda
dn = gpd.read_file(F + 'desniveles.geojson').to_crs(CRS)
jd = gpd.sjoin(dn, cel[['id', 'geometry']], predicate='intersects')
cel = cel.join(jd.groupby('id').size().rename('des'), on='id'); cel['des'] = cel['des'].fillna(0).astype(int)

# Paso 5. Colonia de referencia: la del reporte histórico más cercano (máximo 800 m)
en = gpd.read_file(F + 'encharcamientos.geojson').to_crs(CRS)
en = en[en['col'].notna() & (en['col'].str.strip() != '')]
cen = cel[['id']].copy(); cen['geometry'] = cel.geometry.centroid; cen = gpd.GeoDataFrame(cen, crs=CRS)
jn = gpd.sjoin_nearest(cen, en[['col', 'geometry']], how='left', max_distance=800, distance_col='dist').drop_duplicates('id')
def bonito(t):
    t = re.sub(r"\s+", " ", str(t)).strip().title()
    t = re.sub(r"(\d)(Ra|Da|Ta|Va|Na|Er|Ro|Do|Mo|O)\b", lambda m: m.group(1) + m.group(2).lower(), t)
    for w in ['De', 'Del', 'La', 'Las', 'Los', 'El', 'Y', 'Sección', 'Seccion']:
        t = re.sub(r"(?<=\s)" + w + r"\b", w.lower(), t)
    return t.replace('Seccion', 'Sección').replace('seccion', 'sección')
cel = cel.join(jn.set_index('id')['col'].map(lambda t: bonito(t) if isinstance(t, str) else '').rename('col'), on='id'); cel['col'] = cel['col'].fillna('')

# Paso 6. Puntaje de impacto: índice × personas expuestas (escala 0–100 dentro de la ciudad)
imp = cel['p'] * np.log1p(cel['pob'])
cel['imp'] = (100 * imp / imp.max()).round(1)
ll = cel.geometry.centroid.to_crs('EPSG:4326')
cel['lat'] = ll.y.round(5); cel['lon'] = ll.x.round(5)
cel['clase'] = cel['c'].map(NOM_CLASE)

# Paso 7. Exportar
def redondear(geom, d=5):
    gj = json.loads(gpd.GeoSeries([geom], crs='EPSG:4326').to_json())['features'][0]['geometry']
    def r(c): return [round(c[0], d), round(c[1], d)] if isinstance(c[0], (int, float)) else [r(x) for x in c]
    gj['coordinates'] = r(gj['coordinates']); return gj

def geojson(gdf, props, nombre):
    g4 = gdf.to_crs('EPSG:4326')
    feats = [{'type': 'Feature', 'properties': {k: (None if pd.isna(r[k]) else r[k]) for k in props}, 'geometry': redondear(r.geometry)} for _, r in g4.iterrows()]
    s = json.dumps({'type': 'FeatureCollection', 'features': feats}, ensure_ascii=False, separators=(',', ':'), default=lambda o: o.item())
    open(OUT + nombre, 'w', encoding='utf-8').write(s); print(nombre, len(feats), round(len(s) / 1e6, 2), 'MB')

for v in ['pob', 'viv', 'dis']: cel[v] = cel[v].round(0).astype(int)
for v in ['esc', 'hos', 'mer']: cel[v] = cel[v].round(2)
PROPS = ['id', 'p', 'c', 'pr', 'pf', 'sub', 'hc', 'u10', 'u30', 'h40', 'a', 'col', 'CVEGEO', 'n', 'conf', 'pob', 'viv', 'dis', 'esc', 'hos', 'mer', 'est', 'est_nom', 'des', 'VUL_SOCIAL', 'imp', 'lat', 'lon']
web = cel[cel.c >= 3].copy()   # el sitio dibuja de clase Media hacia arriba (25 % del área)
geojson(web, PROPS, 'celdas_prioridad.geojson')
# celdas posiblemente subreportadas (modelo v2): muy susceptibles por su terreno, con índice principal bajo
geojson(cel[cel['sub'] == 1].copy(), PROPS, 'subreportadas.geojson')
geojson(est, ['stop_name', 'sistema', 'linea', 'clase', 'indice'], 'estaciones.geojson')
dn['geometry'] = dn.geometry.simplify(2); geojson(dn, ['h'], 'desniveles.geojson')

# Resumen por alcaldía (para tablero y fichas)
alc = gpd.read_file(F + 'alcaldias.geojson').to_crs(CRS)
def resumen(d):
    alta = d[d.c >= 4]
    return {'celdas': int(len(d)), 'celdas_alta': int(len(alta)), 'celdas_muy_alta': int((d.c == 5).sum()),
            'km2_alta': round(len(alta) * 0.04, 1), 'pob_alta': int(alta.pob.sum()), 'viv_alta': int(alta.viv.sum()),
            'dis_alta': int(alta.dis.sum()), 'esc_alta': round(float(alta.esc.sum()), 1), 'hos_alta': round(float(alta.hos.sum()), 1),
            'mer_alta': round(float(alta.mer.sum()), 1), 'est_alta': int(alta.est.sum()), 'des_alta': int(alta.des.sum()),
            'rep_alta': int(alta.n.sum()), 'rep_total': int(d.n.sum()), 'sub': int((d['sub'] == 1).sum()), 'pob_sub': int(d[d['sub'] == 1].pob.sum()),
            'vul_alta': int(alta.VUL_SOCIAL.isin(['Alto', 'Muy alto']).sum())}
res = {'ciudad': resumen(cel), 'alcaldias': {a: resumen(d) for a, d in cel.groupby('a')}}
json.dump(res, open(OUT + 'resumen.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
alc['geometry'] = alc.geometry.simplify(15)
geojson(alc, ['nombre'], 'alcaldias.geojson')
# centroides para consultar el pronóstico de lluvia por alcaldía
cc = alc.geometry.representative_point().to_crs('EPSG:4326')
json.dump([{'a': n, 'lat': round(p.y, 4), 'lon': round(p.x, 4)} for n, p in zip(alc.nombre, cc)], open(OUT + 'centros.json', 'w', encoding='utf-8'), ensure_ascii=False)

# Descargas para SIG: CSV, GeoPackage y Shapefile (campos de 10 caracteres)
COLS = {'id': 'id_celda', 'p': 'indice', 'clase': 'clase', 'pr': 'prob_temp', 'pf': 'indice_fis', 'sub': 'subreport', 'hc': 'hund_cm', 'u10': 'lluvia_10cm', 'u30': 'lluvia_30cm', 'h40': 'tirante_40mm', 'a': 'alcaldia', 'col': 'colonia_ref', 'CVEGEO': 'ageb', 'n': 'reportes',
        'conf': 'confianza', 'pob': 'pob_est', 'viv': 'viv_est', 'dis': 'pob_disc', 'esc': 'escuelas', 'hos': 'hospital', 'mer': 'mercados',
        'est': 'estaciones', 'est_nom': 'est_nombre', 'des': 'desniveles', 'VUL_SOCIAL': 'vul_social', 'imp': 'impacto', 'lat': 'lat', 'lon': 'lon'}
out = cel[list(COLS) + ['geometry']].rename(columns=COLS).sort_values('indice', ascending=False)
out.drop(columns='geometry').to_csv(DES + 'prioridades_celdas.csv', index=False, encoding='utf-8-sig')
out.to_file(DES + 'prioridades_encharcamientos_cdmx.gpkg', layer='celdas', driver='GPKG')
est.rename(columns={'stop_name': 'nombre'})[['nombre', 'sistema', 'linea', 'clase', 'indice', 'geometry']].to_file(DES + 'prioridades_encharcamientos_cdmx.gpkg', layer='estaciones', driver='GPKG')
shp = DES + 'shp/'; os.makedirs(shp, exist_ok=True)
out.to_file(shp + 'prioridades_celdas.shp', encoding='utf-8')
with zipfile.ZipFile(DES + 'prioridades_celdas_shp.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(os.listdir(shp)): z.write(shp + f, f)
for f in os.listdir(shp): os.remove(shp + f)
os.rmdir(shp)
print(json.dumps(res['ciudad'], ensure_ascii=False))
print(est.sistema.value_counts().to_dict())
