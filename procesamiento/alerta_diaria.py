# Aviso diario de lluvia y zonas a vigilar
# Lo corre GitHub Actions dos veces al día (.github/workflows/alerta_diaria.yml); también se puede correr a mano.
#  1. Consulta el pronóstico de Open-Meteo para hoy y mañana en el centro de cada alcaldía.
#  2. Asigna un nivel a cada alcaldía: menos de 5 mm sin lluvia relevante; 5–20 moderada; 20–40 fuerte; 40+ muy fuerte.
#  3. Elige las zonas críticas a vigilar (las de mayor prioridad en las alcaldías con lluvia) y las avenidas expuestas.
#  4. Escribe data/alerta_hoy.json (lo lee el sitio) y data/alertas.xml (RSS, para suscribirse).
#  5. Si existen los secretos TELEGRAM_TOKEN y TELEGRAM_CHAT_ID, manda el aviso por Telegram cuando hay lluvia relevante.
# Es una ayuda para planear; no es una alerta oficial (las emite la SGIRPC; el pronóstico oficial es del SMN).
import json, os, urllib.request, urllib.parse, datetime as dt
from email.utils import format_datetime
from zoneinfo import ZoneInfo

TZ = ZoneInfo('America/Mexico_City')
SITIO = 'https://mikemagg22-hash.github.io/Prioridades-encharcamientos-CDMX/'
NIVELES = ['Sin lluvia relevante', 'Moderada', 'Fuerte', 'Muy fuerte']
def nivel(mm): return 3 if mm >= 40 else 2 if mm >= 20 else 1 if mm >= 5 else 0

def tirante(z, P):
    """Tirante (cm) estimado en la parte baja de una zona con P mm en 1 h, interpolando entre sus umbrales de 10 y 30 cm."""
    u10, u30 = z.get('u10'), z.get('u30')
    if u10 is None or P < u10: return 0
    if u30 is None or u30 >= 200 or u30 <= u10: return 10
    return round(min(10 + 20 * (P - u10) / (u30 - u10), 60))

centros = json.load(open('data/centros.json', encoding='utf-8'))
zonas = [f['properties'] for f in json.load(open('data/zonas_criticas.geojson', encoding='utf-8'))['features']]
avenidas = json.load(open('data/avenidas.json', encoding='utf-8'))

q = urllib.parse.urlencode({'latitude': ','.join(str(c['lat']) for c in centros), 'longitude': ','.join(str(c['lon']) for c in centros),
                            'daily': 'precipitation_sum,precipitation_probability_max', 'hourly': 'precipitation',
                            'timezone': 'America/Mexico_City', 'forecast_days': 2})
with urllib.request.urlopen('https://api.open-meteo.com/v1/forecast?' + q, timeout=60) as r:
    datos = json.load(r)
if isinstance(datos, dict): datos = [datos]

ahora = dt.datetime.now(TZ)
dias = []
for d in range(2):
    por_alc = []
    for c, x in zip(centros, datos):
        mm = x['daily']['precipitation_sum'][d] or 0
        horas = (x['hourly']['precipitation'] or [])[d * 24:(d + 1) * 24]
        hp = max(range(len(horas)), key=lambda i: horas[i] or 0) if horas and max(h or 0 for h in horas) > 0 else None
        pico = max((h or 0) for h in horas) if horas else 0
        por_alc.append({'alcaldia': c['a'], 'mm': round(mm, 1), 'mm_hora_max': round(pico, 1), 'prob': x['daily']['precipitation_probability_max'][d],
                        'nivel': nivel(mm), 'hora_pico': f'{hp:02d}:00' if hp is not None else None})
    por_alc.sort(key=lambda a: -a['mm'])
    lluvia = {a['alcaldia']: a for a in por_alc}
    # zonas a vigilar: en alcaldías con lluvia moderada sólo las de prioridad Urgente y Alta (lugar 1–35);
    # con lluvia fuerte o muy fuerte, todas las zonas de esa alcaldía
    vig = []
    for z in zonas:
        a = lluvia.get(z['alcaldia']);
        if not a or a['nivel'] == 0: continue
        if a['nivel'] == 1 and z['id'] > 35: continue
        vig.append({'id': z['id'], 'nombre': z['nombre'], 'alcaldia': z['alcaldia'], 'mm': a['mm'], 'nivel': a['nivel'],
                    'puntaje': z['puntaje'], 'pob': z['pob'], 'hora_pico': a['hora_pico'], 'lat': z['lat'], 'lon': z['lon'],
                    'tirante_cm': tirante(z, a['mm_hora_max'])})
    vig.sort(key=lambda z: (-z['tirante_cm'], -z['nivel'], -z['puntaje'] * z['mm']))
    # modelo físico (06_modelo_fisico.py): zonas cuya lluvia umbral de 10 cm cabe en la hora más lluviosa pronosticada
    encharca = [z for z in vig if z['tirante_cm'] >= 10]
    ids = {z['id'] for z in vig}
    avs = [{'via': a['via'], 'km_muy_alta': a['km_muy_alta'], 'zonas': [z for z in a['zonas'] if z in ids][:6]}
           for a in avenidas if any(z in ids for z in a['zonas']) and max(lluvia.get(x, {'nivel': 0})['nivel'] for x in a['alcaldias'].split(', ')) >= 2][:10]
    fecha = (ahora + dt.timedelta(days=d)).date().isoformat()
    dias.append({'fecha': fecha, 'nivel_max': max(a['nivel'] for a in por_alc), 'por_alcaldia': por_alc,
                 'zonas': vig[:20], 'zonas_total': len(vig), 'zonas_10cm': len(encharca), 'personas': sum(z['pob'] for z in vig), 'avenidas': avs})

def texto(d, cuando):
    if d['nivel_max'] == 0:
        return f"{cuando}: sin lluvia relevante en la CDMX (menos de 5 mm en todas las alcaldías)."
    alc = [a for a in d['por_alcaldia'] if a['nivel'] > 0]
    t = [f"{cuando}: lluvia {NIVELES[d['nivel_max']].lower()} en {len(alc)} alcaldías."]
    t += [f"• {a['alcaldia']}: {a['mm']} mm" + (f", pico {a['hora_pico']}" if a['hora_pico'] else '') for a in alc[:6]]
    if d['zonas']:
        t.append(f"Zonas críticas a vigilar: {d['zonas_total']} (≈{d['personas']:,} personas).")
        if d['zonas_10cm']:
            t.append(f"Según el modelo físico, {d['zonas_10cm']} podrían juntar 10 cm o más con la hora más lluviosa.")
        t += [f"  Zona {z['id']} · {z['nombre']} ({z['alcaldia']})" + (f" · ≈{z['tirante_cm']} cm" if z['tirante_cm'] else '') for z in d['zonas'][:6]]
    if d['avenidas']:
        t.append('Avenidas: ' + ', '.join(a['via'] for a in d['avenidas'][:4]) + '.')
    return '\n'.join(t)

res = {'generado': ahora.isoformat(timespec='minutes'), 'fuente': 'Open-Meteo (pronóstico)', 'sitio': SITIO,
       'hoy': dias[0], 'manana': dias[1], 'texto_hoy': texto(dias[0], 'Hoy'), 'texto_manana': texto(dias[1], 'Mañana'),
       'aviso': 'Ayuda para planear; no es una alerta oficial. Avisos oficiales: SGIRPC. Pronóstico oficial: SMN.'}
json.dump(res, open('data/alerta_hoy.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(res['texto_hoy']); print(res['texto_manana'])

# RSS: guarda los últimos 30 avisos con lluvia relevante (o el último aviso aunque no llueva)
def esc(s): return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
hist_p = 'data/alertas_historial.json'
hist = json.load(open(hist_p, encoding='utf-8')) if os.path.exists(hist_p) else []
hist = [h for h in hist if h['fecha'] != dias[0]['fecha']]
hist.insert(0, {'fecha': dias[0]['fecha'], 'nivel': dias[0]['nivel_max'], 'texto': res['texto_hoy'] + '\n' + res['texto_manana'], 'pub': format_datetime(ahora)})
hist = hist[:30]
json.dump(hist, open(hist_p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
items = ''.join(f"<item><title>{h['fecha']} · {NIVELES[h['nivel']]}</title><link>{SITIO}#lluvia</link><guid isPermaLink=\"false\">{h['fecha']}</guid><pubDate>{h['pub']}</pubDate><description>{esc(h['texto'])}</description></item>" for h in hist)
open('data/alertas.xml', 'w', encoding='utf-8').write(f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Lluvia y zonas a vigilar · CDMX</title><link>{SITIO}</link><description>Aviso diario de apoyo (no oficial) a partir del pronóstico de lluvia y las zonas críticas de encharcamiento.</description><language>es-mx</language>{items}</channel></rss>')

# Telegram (opcional)
tok, chat = os.environ.get('TELEGRAM_TOKEN'), os.environ.get('TELEGRAM_CHAT_ID')
if tok and chat and (dias[0]['nivel_max'] > 0 or dias[1]['nivel_max'] > 0 or os.environ.get('ENVIAR_SIEMPRE') == '1'):
    msg = '🌧 Aviso de apoyo · encharcamientos CDMX\n\n' + res['texto_hoy'] + '\n\n' + res['texto_manana'] + f"\n\nMapa: {SITIO}#lluvia\n{res['aviso']}"
    body = urllib.parse.urlencode({'chat_id': chat, 'text': msg, 'disable_web_page_preview': 'true'}).encode()
    with urllib.request.urlopen(f'https://api.telegram.org/bot{tok}/sendMessage', data=body, timeout=30) as r:
        print('Telegram:', r.status)
