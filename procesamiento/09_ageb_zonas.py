# AGEB que abarca cada zona crítica
#
# Las AGEB (Áreas Geoestadísticas Básicas del INEGI) son la unidad con la que el gobierno cruza información del
# censo, de programas sociales y del Atlas de Riesgos. Este paso cruza el polígono de cada zona crítica con las AGEB
# del Atlas de Riesgos (fuentes/INDICADORES_AGEB.geojson) y guarda, para cada zona:
#   - la clave CVEGEO de cada AGEB que toca la zona en al menos 2,500 m² (1/16 de una celda de 200 m);
#   - qué parte de la AGEB queda dentro de la zona (%);
#   - las personas estimadas de esa AGEB dentro de la zona (población × parte del área, el mismo reparto de 01);
#   - su vulnerabilidad social según el Atlas.
#
# Salidas: campo «ageb» en data/zonas_criticas.geojson (lista [clave, personas, %]) y
# data/descargas/ageb_por_zona.csv (una fila por zona y AGEB).
# Corre desde la carpeta del proyecto DESPUÉS de 02_zonas_y_avenidas.py.
import json, numpy as np, pandas as pd, geopandas as gpd

F, D = 'fuentes/', 'data/'
CRS = 'EPSG:6369'
MIN_M2 = 2500

zj = json.load(open(D + 'zonas_criticas.geojson', encoding='utf-8'))
zon = gpd.GeoDataFrame.from_features(zj['features'], crs=4326).to_crs(CRS)
ag = gpd.read_file(F + 'INDICADORES_AGEB.geojson').to_crs(CRS)
ag['area_ag'] = ag.area
ag['VUL_SOCIAL'] = ag['VUL_SOCIAL'].fillna('N/D').replace({'Muy Alto': 'Muy alto', 'Muy Bajo': 'Muy bajo'})

it = gpd.overlay(zon[['id', 'nombre', 'alcaldia', 'geometry']],
                 ag[['CVEGEO', 'ALCALDIA', 'POB_TOT', 'VIV_TOT', 'VUL_SOCIAL', 'area_ag', 'geometry']], how='intersection')
it['m2'] = it.area
it = it[it.m2 >= MIN_M2].copy()
it['parte'] = it.m2 / it.area_ag
it['pct_ageb_en_zona'] = (100 * it.parte).clip(upper=100).round(0).astype(int)
it['pob_est'] = (it.POB_TOT.fillna(0) * it.parte).round(0).astype(int)
it['viv_est'] = (it.VIV_TOT.fillna(0) * it.parte).round(0).astype(int)
it = it.sort_values(['id', 'pob_est'], ascending=[True, False])

por = {z: [[r.CVEGEO, int(r.pob_est), int(r.pct_ageb_en_zona)] for r in d.itertuples()] for z, d in it.groupby('id')}
for f in zj['features']:
    f['properties']['ageb'] = por.get(f['properties']['id'], [])
json.dump(zj, open(D + 'zonas_criticas.geojson', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

out = it.rename(columns={'id': 'zona', 'CVEGEO': 'ageb', 'VUL_SOCIAL': 'vul_social', 'ALCALDIA': 'alcaldia_ageb'})
out[['zona', 'nombre', 'alcaldia', 'ageb', 'alcaldia_ageb', 'pct_ageb_en_zona', 'pob_est', 'viv_est', 'vul_social']].to_csv(
    D + 'descargas/ageb_por_zona.csv', index=False, encoding='utf-8-sig')

n = it.groupby('id').size()
print('filas zona–AGEB:', len(it), '| AGEB distintas:', it.CVEGEO.nunique(), '| zonas:', n.size)
print('AGEB por zona: mediana', int(n.median()), '· mín', int(n.min()), '· máx', int(n.max()))
