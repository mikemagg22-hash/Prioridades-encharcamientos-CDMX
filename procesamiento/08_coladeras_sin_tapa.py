# Coladeras sin tapa reportadas a SACMEX (servidor de mapas público «sacmex-open»)
#
# Una coladera sin tapa no se ve cuando la calle está inundada: es un peligro para quien camina y una tarea
# concreta para las cuadrillas antes de la temporada de lluvias. No mejora la predicción del índice (con ella el
# AUC pasa de 0.711 a 0.713), por eso no entra al modelo: se muestra como dato de campo.
#
# Qué hace:
#  1. Descarga las capas strainers_territorial (incidentes «Coladera sin tapa» atendidos, 2022–2024) y
#     strainers_suac (reportes ciudadanos de coladeras en el Sistema Unificado de Atención Ciudadana).
#  2. Guarda los puntos en data/coladeras_sin_tapa.geojson para el mapa del sitio.
#  3. Cuenta cuántos caen en cada zona crítica y lo agrega como campo «cst» a data/zonas_criticas.geojson
#     y como columna «coladeras_sin_tapa» a data/descargas/zonas_criticas.csv.
#
# Corre desde la carpeta del proyecto DESPUÉS de 02_zonas_y_avenidas.py (que vuelve a escribir las zonas).
import json, os, numpy as np, pandas as pd, geopandas as gpd, requests

S, D = 'fuentes/sacmex/', 'data/'
os.makedirs(S, exist_ok=True)
WFS = 'https://charcos.sacmex.cdmx.gob.mx/geoserver/sacmex-open/wfs'


def baja(capa):
    out = S + capa + '.geojson'
    if not os.path.exists(out):
        p = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES='sacmex-open:' + capa,
                 OUTPUTFORMAT='application/json', SRSNAME='EPSG:4326')
        r = requests.get(WFS, params=p, timeout=300)
        r.raise_for_status()
        open(out, 'wb').write(r.content)
    return gpd.read_file(out)


t = baja('strainers_territorial')
t = t[t['codificati'].str.contains('sin tapa', case=False, na=False)]
fecha = pd.to_datetime(t['incident_c'], format='%d/%m/%Y %I:%M:%S %p', errors='coerce')
a = gpd.GeoDataFrame({'f': fecha.dt.strftime('%Y-%m-%d'), 'col': t['settlement'].fillna(''), 'alc': t['municipali'].fillna('').str.title(),
                      'o': 'SACMEX (atendido)'}, geometry=t.geometry, crs=4326)
s = baja('strainers_suac')
b = gpd.GeoDataFrame({'f': '', 'col': s['colonia'].fillna(''), 'alc': s['alcaldia'].fillna('').str.title(), 'o': 'Reporte ciudadano (SUAC)'},
                     geometry=s.geometry, crs=4326)
pts = pd.concat([a, b], ignore_index=True)
pts = pts[pts.geometry.notna() & ~pts.geometry.is_empty]

# puntos para el mapa (coordenadas a 5 decimales, ≈ 1 m)
feats = [{'type': 'Feature', 'properties': {k: r[k] for k in ('f', 'col', 'alc', 'o')},
          'geometry': {'type': 'Point', 'coordinates': [round(r.geometry.x, 5), round(r.geometry.y, 5)]}} for _, r in pts.iterrows()]
json.dump({'type': 'FeatureCollection', 'features': feats}, open(D + 'coladeras_sin_tapa.geojson', 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))

# conteo por zona crítica
zj = json.load(open(D + 'zonas_criticas.geojson', encoding='utf-8'))
zon = gpd.GeoDataFrame.from_features(zj['features'], crs=4326)
j = gpd.sjoin(pts, zon[['id', 'geometry']], predicate='within')
cnt = j['id'].value_counts()
for f in zj['features']:
    f['properties']['cst'] = int(cnt.get(f['properties']['id'], 0))
json.dump(zj, open(D + 'zonas_criticas.geojson', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
csv = D + 'descargas/zonas_criticas.csv'
if os.path.exists(csv):
    z = pd.read_csv(csv, encoding='utf-8-sig')
    col = 'id' if 'id' in z.columns else 'zona'
    z['coladeras_sin_tapa'] = z[col].map(cnt).fillna(0).astype(int)
    z.to_csv(csv, index=False, encoding='utf-8-sig')

print('puntos:', len(pts), '| atendidos:', len(a), '| ciudadanos:', len(b))
print('en zonas críticas:', int(cnt.sum()), '| zonas con al menos una:', int((cnt > 0).sum()))
print('zonas con más:', cnt.head(8).to_dict())
