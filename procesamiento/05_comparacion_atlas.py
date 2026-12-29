# Comparación con el Atlas de Riesgos (peligro por inundación por AGEB) → data/comparacion_atlas.json
import json, geopandas as gpd
a = gpd.read_file('data/atlas_inundacion_ageb.geojson').to_crs(6369)
c = gpd.read_file('fuentes/susceptibilidad.geojson').to_crs(6369)
cc = gpd.GeoDataFrame(c[['p', 'c', 'n']], geometry=c.centroid, crs=6369)
j = gpd.sjoin(cc, a[['INUNDACION', 'geometry']], predicate='within', how='left')
j = j[~j.index.duplicated()]
j['INUNDACION'] = j.INUNDACION.fillna('Sin dato')
alto = j.INUNDACION.isin(['Alto', 'Muy Alto']); ours = j.c >= 4
orden = ['Muy Alto', 'Alto', 'Medio', 'Bajo', 'Muy Bajo', 'Sin dato']
m1 = json.load(open('data/modelo_v2.json'))['metricas_cv_espacial']['v2_sin_corregir']
out = {'celdas': int(len(j)),
       'atlas_pct': {k: round(100 * float((j.INUNDACION == k).mean()), 1) for k in orden},
       'atlas_alto_pct': round(100 * float(alto.mean()), 1), 'atlas_alto_km2': round(float(alto.sum()) * 0.04, 1),
       'nuestro_alto_pct': round(100 * float(ours.mean()), 1), 'nuestro_alto_km2': round(float(ours.sum()) * 0.04, 1),
       'coinciden_pct_de_nuestras': round(100 * float((ours & alto).sum() / ours.sum()), 1),
       'nuestras_dentro_atlas_alto_pct': round(100 * float((ours & alto).sum() / alto.sum()), 1),
       'nuevas_celdas': int((ours & j.INUNDACION.isin(['Bajo', 'Muy Bajo'])).sum()),
       'auc': {'atlas': 0.582, 'modelo': m1['auc']}, 'pr_auc': {'atlas': 0.059, 'modelo': m1['pr_auc'], 'azar': 0.049}}
json.dump(out, open('data/comparacion_atlas.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(out)
