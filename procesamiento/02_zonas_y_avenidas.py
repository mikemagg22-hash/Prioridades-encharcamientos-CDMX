# Zonas críticas y avenidas a vigilar
# Corre después de 01_prioridades.py.
#   - Zonas críticas: une las celdas Alta y Muy alta que se tocan (también en diagonal)
#     y deja como zona cada grupo de 3 celdas o más.
#   - Avenidas: corta las vialidades primarias de la Red Nacional de Caminos 2025 (INEGI)
#     con esas celdas y suma los kilómetros por avenida.
# Cálculo en EPSG:6369; exportación en WGS84.
import json, re, numpy as np, pandas as pd, geopandas as gpd
from collections import Counter
from shapely import wkb
from shapely.ops import unary_union

F, OUT = 'fuentes/', 'data/'
CRS = 'EPSG:6369'

# Paso 1. Celdas con su exposición (salida de 01_prioridades.py)
cel = gpd.read_file('data/descargas/prioridades_encharcamientos_cdmx.gpkg', layer='celdas')
alta = cel[cel.indice.notna() & cel.clase.isin(['Alta', 'Muy alta'])].copy()

# Paso 2. Grupos de celdas que se tocan: un búfer de 10 m une también las que sólo comparten una esquina
grupos = gpd.GeoDataFrame(geometry=list(unary_union(alta.geometry.buffer(10)).geoms), crs=CRS)
grupos['g'] = range(len(grupos))
alta['g'] = gpd.sjoin(alta[['geometry']].set_geometry(alta.geometry.centroid), grupos, predicate='within')['g'].values
# Los grupos muy grandes (celdas encadenadas a lo largo de avenidas y del antiguo lago) se parten
# en zonas de ~1 km² (25 celdas) con k-medias sobre los centros, para que cada zona sea atendible por una cuadrilla
from sklearn.cluster import KMeans
TAM = 25
cx, cy = alta.geometry.centroid.x.values, alta.geometry.centroid.y.values
alta['g'] = alta['g'].astype(str)
for g, idx in alta.groupby('g').groups.items():
    n = len(idx)
    if n > 1.6 * TAM:
        pos = alta.index.get_indexer(idx)
        k = int(np.ceil(n / TAM))
        lab = KMeans(n_clusters=k, n_init=10, random_state=0).fit_predict(np.c_[cx[pos], cy[pos]])
        alta.loc[idx, 'g'] = [g + '_' + str(l) for l in lab]
tam = alta.groupby('g').size()
zon = alta[alta.g.isin(tam[tam >= 3].index)].copy()

def limpio(c):
    c = re.sub(r'^Uh\.?\s+', 'U. H. ', c)
    return re.sub(r'\bCtm\b', 'CTM', c)

def nombre_zona(d):
    cols = [limpio(c) for c in d.colonia_ref if isinstance(c, str) and c]
    if not cols:
        return 'Zona sin reporte cercano'
    top = [c for c, _ in Counter(cols).most_common(2)]
    return ' – '.join(top)

filas = []
for g, d in zon.groupby('g'):
    geom = unary_union(d.geometry).simplify(1)
    alcs = d.alcaldia.value_counts()
    est = sorted({e for s in d.est_nombre if isinstance(s, str) and s for e in s.split('; ')})
    filas.append({'g': g, 'nombre': nombre_zona(d), 'alcaldia': alcs.index[0], 'alcaldias': ', '.join(alcs.index),
                  'celdas': len(d), 'muy_alta': int((d.clase == 'Muy alta').sum()), 'km2': round(len(d) * 0.04, 2),
                  'pob': int(d.pob_est.sum()), 'viv': int(d.viv_est.sum()), 'esc': round(float(d.escuelas.sum()), 1),
                  'hos': round(float(d.hospital.sum()), 1), 'mer': round(float(d.mercados.sum()), 1), 'dis': int(d.pob_disc.sum()),
                  'est': len(est), 'est_nom': '; '.join(est), 'des': int(d.desniveles.sum()), 'rep': int(d.reportes.sum()),
                  'idx_max': round(float(d.indice.max()), 1), 'idx_med': round(float(d.indice.mean()), 1),
                  'vul': int(d.vul_social.isin(['Alto', 'Muy alto']).sum()),
                  'prob': round(100 * (1 - float(np.prod(1 - d.prob_temp.fillna(0).values / 100))), 1), 'suma_imp': float(d.impacto.sum()),
                  # modelo físico: lluvia en 1 h que encharca 10 / 30 cm en el 10 % más bajo de la zona, y tirante máx. con 40 mm
                  'u10': round(float(np.percentile(d.lluvia_10cm, 10)), 0), 'u30': round(float(np.percentile(d.lluvia_30cm, 10)), 0),
                  'h40': round(float(d.tirante_40mm.max()), 0), 'geometry': geom})
Z = gpd.GeoDataFrame(filas, crs=CRS)
# Puntaje 0–100: suma del impacto (índice × personas) de sus celdas, relativo a la zona más alta
Z['puntaje'] = (100 * Z.suma_imp / Z.suma_imp.max()).round(1)
Z = Z.sort_values('puntaje', ascending=False).reset_index(drop=True)
Z['id'] = np.arange(1, len(Z) + 1)
c4 = Z.geometry.representative_point().to_crs('EPSG:4326')
Z['lat'] = c4.y.round(5); Z['lon'] = c4.x.round(5)
cel_zona = zon[['g']].merge(Z[['g', 'id']], on='g')
print('zonas:', len(Z), '· celdas en zonas:', int(Z.celdas.sum()), 'de', len(alta), '· personas:', int(Z.pob.sum()))

# Paso 3. Vialidades primarias de la RNC 2025
v = pd.read_csv(F + 'vias_rnc_cdmx.csv')
v = v[v.nombre.notna() & ~v.nombre.isin(['N/A', 'Ninguno', 'Sin Nombre', 'S/N'])]
def gpkg_geom(h):
    b = bytes.fromhex(h); env = (b[3] >> 1) & 7
    return wkb.loads(b[8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[env]:])
v['geometry'] = v.geom.map(gpkg_geom)
def nombre_via(r):
    t, n = r.tipo, r.nombre.strip()
    n = re.sub(r'\b(General|Presidente|Licenciado|Ingeniero|Doctor)\s+', '', n)
    n = re.sub(r'(?<=\s)(De|Del|La|Las|Los|El|Y)\b', lambda m: m.group(1).lower(), n)
    if t == 'Eje vial': return 'Eje ' + n
    if t in ('Carretera', 'Prolongación') or n.lower().startswith(t.lower()): return n if t == 'Carretera' else t + ' ' + n
    return t + ' ' + n
v['via'] = v.apply(nombre_via, axis=1).map(lambda t: re.sub(r'(?<=\s)(De|Del|La|Las|Los|El|Y)\b', lambda m: m.group(1).lower(), t))
V = gpd.GeoDataFrame(v[['via', 'tipo', 'nivel', 'carriles', 'geometry']], crs='EPSG:6365').to_crs(CRS)
V = V[V.tipo.isin(['Avenida', 'Eje vial', 'Calzada', 'Circuito', 'Periférico', 'Viaducto', 'Boulevard', 'Prolongación'])]

# Paso 4. Tramos dentro de celdas Alta o Muy alta
alta['zona'] = alta.g.map(dict(zip(cel_zona.g, cel_zona.id)))
cortes = gpd.overlay(V, alta[['clase', 'alcaldia', 'zona', 'geometry']], how='intersection', keep_geom_type=True)
cortes['m'] = cortes.length
cortes = cortes[cortes.m > 1]
des = gpd.read_file('data/desniveles.geojson').to_crs(CRS)
res = []
for via, d in cortes.groupby('via'):
    km = d.m.sum() / 1000
    if km < 0.3:
        continue
    zonas = sorted({int(z) for z in d.zona.dropna()})
    geom = unary_union(d.geometry)
    n_des = int(des.intersects(geom.buffer(25)).sum())
    res.append({'via': via, 'km': round(km, 2), 'km_muy_alta': round(d[d.clase == 'Muy alta'].m.sum() / 1000, 2),
                'km_deprimido': round(d[d.nivel < 0].m.sum() / 1000, 2), 'desniveles': n_des,
                'zonas': zonas, 'alcaldias': ', '.join(d.groupby('alcaldia').m.sum().sort_values(ascending=False).index)})
A = pd.DataFrame(res).sort_values(['km_muy_alta', 'km'], ascending=False).reset_index(drop=True)
A['id'] = np.arange(1, len(A) + 1)
print('avenidas:', len(A), '· km totales:', round(A.km.sum(), 1))
print(A.head(12).to_string())

# Paso 5. Exportar
def gj(gdf, props, nombre, d=5):
    g4 = gdf.to_crs('EPSG:4326')
    def r(c): return [round(c[0], d), round(c[1], d)] if isinstance(c[0], (int, float)) else [r(x) for x in c]
    feats = []
    for _, row in g4.iterrows():
        geo = json.loads(gpd.GeoSeries([row.geometry]).to_json())['features'][0]['geometry']
        geo['coordinates'] = r(geo['coordinates'])
        feats.append({'type': 'Feature', 'properties': {k: (row[k].item() if hasattr(row[k], 'item') else row[k]) for k in props}, 'geometry': geo})
    open(OUT + nombre, 'w', encoding='utf-8').write(json.dumps({'type': 'FeatureCollection', 'features': feats}, ensure_ascii=False, separators=(',', ':')))
    print(nombre, len(feats))

PZ = ['id', 'nombre', 'alcaldia', 'alcaldias', 'prob', 'celdas', 'muy_alta', 'km2', 'pob', 'viv', 'esc', 'hos', 'mer', 'dis', 'est', 'est_nom', 'des', 'rep', 'idx_max', 'idx_med', 'vul', 'puntaje', 'u10', 'u30', 'h40', 'lat', 'lon']
gj(Z, PZ, 'zonas_criticas.geojson')
# tramos por avenida (unidos por avenida y clase para que pesen poco)
cortes['id_via'] = cortes.via.map(dict(zip(A.via, A.id)))
tr = cortes.dropna(subset=['id_via']).dissolve(by=['id_via', 'clase'], as_index=False)[['id_via', 'clase', 'geometry']]
tr['via'] = tr.id_via.map(dict(zip(A.id, A.via)))
tr['geometry'] = tr.geometry.simplify(2)
tr['id_via'] = tr.id_via.astype(int)
gj(tr, ['id_via', 'via', 'clase'], 'avenidas_criticas.geojson')
json.dump(A.to_dict('records'), open(OUT + 'avenidas.json', 'w', encoding='utf-8'), ensure_ascii=False)

# Descargas
Z.drop(columns=['g', 'suma_imp']).to_file('data/descargas/prioridades_encharcamientos_cdmx.gpkg', layer='zonas_criticas', driver='GPKG')
tr.to_file('data/descargas/prioridades_encharcamientos_cdmx.gpkg', layer='avenidas_criticas', driver='GPKG')
Z.drop(columns=['g', 'suma_imp', 'geometry']).to_csv('data/descargas/zonas_criticas.csv', index=False, encoding='utf-8-sig')
A.assign(zonas=A.zonas.map(lambda z: ', '.join(map(str, z)))).to_csv('data/descargas/avenidas_a_vigilar.csv', index=False, encoding='utf-8-sig')

# Resumen por alcaldía (se agrega a resumen.json)
R = json.load(open(OUT + 'resumen.json', encoding='utf-8'))
R['ciudad'].update({'zonas': len(Z), 'avenidas': len(A), 'km_avenidas': round(float(A.km.sum()), 1)})
for a in R['alcaldias']:
    za = Z[Z.alcaldia == a]
    R['alcaldias'][a].update({'zonas': len(za), 'avenidas': int(A.alcaldias.str.contains(a, regex=False).sum())})
json.dump(R, open(OUT + 'resumen.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(Z.head(15)[['id', 'nombre', 'alcaldia', 'celdas', 'pob', 'est', 'des', 'rep', 'puntaje']].to_string())
