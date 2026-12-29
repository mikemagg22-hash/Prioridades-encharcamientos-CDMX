# Datos para las gráficas del sitio (data/graficos.json). Corre después de 01 y 02.
import json, pandas as pd

c = pd.read_csv('data/descargas/prioridades_celdas.csv')
c = c[c.indice.notna()]
ORDEN = ['Muy alta', 'Alta', 'Media', 'Baja', 'Muy baja']

# 1. Curva de eficacia: % de reportes capturados al revisar el X % del área más susceptible
s = c.sort_values('indice', ascending=False).reset_index(drop=True)
area = (s.index + 1) / len(s) * 100
rep = s.reportes.cumsum() / s.reportes.sum() * 100
curva = [{'area': round(a, 1), 'rep': round(float(r), 1)} for a, r in zip(area[::50], rep[::50])] + [{'area': 100.0, 'rep': 100.0}]
hitos = {f'{p}': round(float(rep[int(len(s) * p / 100) - 1]), 1) for p in (5, 10, 25, 50)}

# 2. Por clase: % del área, % de reportes y % de personas
tot = {'area': len(c), 'rep': c.reportes.sum(), 'pob': c.pob_est.sum()}
clases = [{'clase': k, 'area': round(100 * (c.clase == k).sum() / tot['area'], 1),
           'rep': round(100 * c[c.clase == k].reportes.sum() / tot['rep'], 1),
           'pob': round(100 * c[c.clase == k].pob_est.sum() / tot['pob'], 1),
           'prob': round(float(c[c.clase == k].prob_temp.mean()), 1)} for k in ORDEN]

# 3. Celdas por clase en cada alcaldía (km²)
alc = (c[c.clase.isin(['Muy alta', 'Alta', 'Media'])].groupby(['alcaldia', 'clase']).size() * 0.04).unstack(fill_value=0)
alc = alc.reindex(columns=['Muy alta', 'Alta', 'Media'], fill_value=0)
alc['tot'] = alc['Muy alta'] + alc['Alta']
alc = alc.sort_values('tot', ascending=False)
por_alc = [{'alcaldia': a, 'muy_alta': round(r['Muy alta'], 2), 'alta': round(r['Alta'], 2), 'media': round(r['Media'], 2)} for a, r in alc.iterrows()]

# 4. Reportes por mes (temporada de lluvias)
e = json.load(open('fuentes/encharcamientos.geojson', encoding='utf-8'))['features']
meses = pd.to_datetime(pd.Series([f['properties'].get('f') for f in e]), format='%d/%m/%Y', errors='coerce').dt.month.value_counts().reindex(range(1, 13), fill_value=0)
mensual = [int(v) for v in meses.values]

# 5. Vulnerabilidad social de las personas en celdas Alta o Muy alta
a = c[c.clase.isin(['Alta', 'Muy alta'])]
vul = a.groupby('vul_social').pob_est.sum().reindex(['Muy alto', 'Alto', 'Medio', 'Bajo', 'Muy bajo'], fill_value=0)
vul = [{'nivel': k, 'pob': int(v)} for k, v in vul.items()]

json.dump({'curva': curva, 'hitos': hitos, 'clases': clases, 'por_alcaldia': por_alc, 'mensual': mensual, 'vulnerabilidad': vul},
          open('data/graficos.json', 'w', encoding='utf-8'), ensure_ascii=False)
print(hitos); print(clases); print(mensual); print(vul)
