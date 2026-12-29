// Prioridades ante encharcamientos · CDMX
// Lee los archivos de data/ (preparados en procesamiento/01_prioridades.py) y arma el tablero.
{
const CL = { 3: ['Media', '#41b6c4'], 4: ['Alta', '#2c7fb8'], 5: ['Muy alta', '#253494'] };
const SIS_COL = { 'Metro': '#e2571e', 'Metrobús': '#b0001e', 'Tren Ligero': '#0a7a3e', 'Trolebús': '#1d4f9c', 'Cablebús': '#6b3fa0', 'Suburbano': '#555' };
const NIVEL = [['Sin lluvia relevante', '#e5e9ec', 99], ['Moderada', '#f6c343', 5], ['Fuerte', '#f08a24', 4], ['Muy fuerte', '#d7301f', 3]];
// Prioridad de zona por lugar en la ciudad (el id de zona ya es su lugar): 1–12 Urgente, 13–35 Alta, 36–70 Media, 71+ Baja
const PRIO = [['Baja', '#fecc5c', '#5a3d00'], ['Media', '#fd8d3c', '#fff'], ['Alta', '#e6461f', '#fff'], ['Urgente', '#a50026', '#fff']];
const nivelZ = id => id <= 12 ? 3 : id <= 35 ? 2 : id <= 70 ? 1 : 0;
const numZ = id => { const n = PRIO[nivelZ(id)]; return '<span class="zona-num" style="background:' + n[1] + ';color:' + n[2] + '">' + id + '</span>'; };
const COL_AV = c => c === 'Muy alta' ? '#2d1e5e' : '#7b6fb0';
const fmt = n => Math.round(n).toLocaleString('es-MX');
const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('es-MX');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
const getJSON = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });

let GRAF = null, CEL = [], ZON = [], AV = [], RES = null, ALC = '', CAPA = {}, LLUVIA = null, DIA = 0, VISTA = 'resumen';

// ---------- Aviso del día (lo genera GitHub Actions: procesamiento/alerta_diaria.py) ----------
const NIV_AV = ['Sin lluvia relevante', 'Moderada', 'Fuerte', 'Muy fuerte'], COL_AV2 = ['#e5e9ec', '#f6c343', '#f08a24', '#d7301f'];
fetch('data/alerta_hoy.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(a => {
  if (!a) return;
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Mexico_City' });
  const d = a.hoy.fecha === hoy ? a.hoy : a.manana.fecha === hoy ? a.manana : null;
  if (!d) return;
  const n = d.nivel_max, alc = d.por_alcaldia.filter(x => x.nivel > 0);
  const t = n === 0 ? 'Hoy no se espera lluvia relevante en la CDMX.' : 'Hoy: lluvia ' + NIV_AV[n].toLowerCase() + ' en ' + alc.length + (alc.length === 1 ? ' alcaldía' : ' alcaldías') + ' (máx. ' + alc[0].alcaldia + ', ' + alc[0].mm + ' mm' + (alc[0].hora_pico ? ' hacia las ' + alc[0].hora_pico : '') + '). ' + d.zonas_total + ' zonas críticas a vigilar.';
  const b = document.createElement('div'); b.id = 'avisoDia';
  b.innerHTML = '<i style="background:' + COL_AV2[n] + '"></i><span>' + esc(t) + ' <small>Aviso automático de apoyo, ' + esc(a.generado.slice(11, 16)) + ' h · no oficial.</small></span>' + (n ? '<a href="#lluvia">Ver</a>' : '');
  document.getElementById('pestanas').after(b);
  const l = b.querySelector('a'); if (l) l.onclick = e => { e.preventDefault(); mostrarVista('lluvia'); escribirHash(); };
}).catch(() => {});

// ---------- Mapa ----------
const map = L.map('mapa', { preferCanvas: true, zoomControl: true }).setView([19.39, -99.13], 11);
const bases = {
  'Gris claro (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, attribution: 'Esri' }),
  'OpenStreetMap': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
  'Satélite (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri' })
};
bases['Gris claro (Esri)'].addTo(map);
L.control.scale({ imperial: false }).addTo(map);

// modelo físico: lluvia en 1 h que deja 10 / 30 cm (200 = no llega con lluvias realistas)
function txtU(mm) { return mm >= 200 ? 'más de 150 mm' : mm + ' mm'; }
function filaUmbral(p) {
  if (p.u10 == null) return '';
  return '<tr><td>Lluvia que la encharca</td><td>10 cm con <b>' + txtU(p.u10) + '</b> en 1 h · 30 cm con ' + txtU(p.u30) +
    '<span class="sub">modelo físico, drenaje limpio; con coladeras tapadas basta menos</span></td></tr>';
}
// tirante estimado de una zona para una lluvia P (mm en 1 h), interpolando entre sus umbrales de 10 y 30 cm
function tiranteZona(p, P) {
  if (p.u10 == null || P < p.u10) return 0;
  if (p.u30 >= 200 || p.u30 <= p.u10) return 10;
  return Math.min(10 + 20 * (P - p.u10) / (p.u30 - p.u10), 60);
}
function popupCelda(p) {
  const exp = [];
  if (p.est) exp.push(p.est + (p.est === 1 ? ' estación' : ' estaciones') + ': ' + esc(p.est_nom));
  if (p.des) exp.push(p.des + (p.des === 1 ? ' paso a desnivel' : ' pasos a desnivel'));
  return '<div class="ficha-pop"><h3>' + (p.col ? esc(p.col) : 'Celda ' + p.id) + '</h3>' +
    '<span class="chip c' + p.c + '">' + CL[p.c][0] + '</span> &nbsp;Índice <b>' + p.p + '</b> / 100 · confianza ' + esc(p.conf).toLowerCase() +
    '<table>' +
    '<tr><td>Alcaldía</td><td>' + esc(p.a) + '</td></tr>' +
    '<tr><td>AGEB</td><td>' + esc(p.CVEGEO || '—') + '</td></tr>' +
    (p.pr != null ? '<tr><td>Probabilidad</td><td><b>' + fmt1(p.pr) + ' %</b> de al menos un reporte en una temporada de lluvias</td></tr>' : '') +
    filaUmbral(p) +
    '<tr><td>Reportes 2016–18</td><td>' + p.n + '</td></tr>' +
    (p.hc ? '<tr><td>Hundimiento</td><td>≈ ' + fmt1(p.hc) + ' cm/año (Atlas de Riesgos)</td></tr>' : '') +
    (p.sub ? '<tr><td>Ojo</td><td>Posiblemente subreportada: muy susceptible por su terreno (' + p.pf + '/100)</td></tr>' : '') +
    '<tr><td>Personas (est.)</td><td>' + fmt(p.pob) + ' · ' + fmt(p.viv) + ' viviendas</td></tr>' +
    '<tr><td>Escuelas (est.)</td><td>' + fmt1(p.esc) + '</td></tr>' +
    '<tr><td>Vulnerabilidad social</td><td>' + esc(p.VUL_SOCIAL) + '</td></tr>' +
    (exp.length ? '<tr><td>Expuesto</td><td>' + exp.join('<br>') + '</td></tr>' : '') +
    '<tr><td>Ubicación</td><td>' + p.lat + ', ' + p.lon + '<br><a href="https://www.google.com/maps?q=' + p.lat + ',' + p.lon + '" target="_blank" rel="noopener">Abrir en Google Maps</a></td></tr>' +
    '</table></div>';
}

function estiloCelda(f) {
  const p = f.properties, fuera = ALC && p.a !== ALC;
  const fondo = VISTA !== 'lista';
  return { stroke: false, fillColor: CL[p.c][1], fillOpacity: VISTA === 'lluvia' ? 0.12 : fuera ? 0.12 : fondo ? (p.c === 3 ? 0.18 : 0.32) : (p.c === 3 ? 0.45 : 0.8) };
}

function leyenda() {
  const c = L.control({ position: 'bottomright' });
  c.onAdd = () => { const d = L.DomUtil.create('div', 'leyenda'); d.id = 'leyenda'; return d; };
  c.addTo(map); pintarLeyenda();
}
function pintarLeyenda() {
  const d = $('leyenda'); if (!d) return;
  let h = '';
  if (map.hasLayer(CAPA.zon) && VISTA !== 'lista' && VISTA !== 'lluvia') h += '<b>Prioridad de zona</b>' + PRIO.slice().reverse().map(n => '<i style="background:' + n[1] + '"></i>' + n[0]).join('<br>') + '<br><b style="margin-top:6px">Susceptibilidad (fondo)</b>';
  else h += '<b>Susceptibilidad</b>';
  h += [5, 4, 3].map(k => '<i style="background:' + CL[k][1] + '"></i>' + CL[k][0]).join('<br>');
  if (map.hasLayer(CAPA.sub)) h += '<br><i style="background:#c77dff;border:1px dashed #7b2cbf"></i>Posiblemente subreportada';
  if (map.hasLayer(CAPA.av)) h += '<br><i style="background:#2d1e5e;height:4px"></i>Avenida en Muy alta<br><i style="background:#7b6fb0;height:4px"></i>Avenida en Alta';
  if (VISTA === 'lluvia') h += '<br><b style="margin-top:6px">Vigilancia</b>' + NIVEL.slice(1).map(n => '<i style="background:' + n[1] + '"></i>' + n[0]).join('<br>');
  if (map.hasLayer(CAPA.cst)) h += '<br><i style="background:#111;border:1px solid #fff;border-radius:50%"></i>Coladera sin tapa (2022–24)';
  if (map.hasLayer(CAPA.est)) h += '<br><b style="margin-top:6px">Estaciones</b>' + Object.keys(SIS_COL).map(k => '<i style="background:' + SIS_COL[k] + ';border-radius:50%"></i>' + k).join('<br>');
  d.innerHTML = h;
}

// ---------- Datos ----------
Promise.all([getJSON('data/celdas_prioridad.geojson'), getJSON('data/resumen.json'), getJSON('data/alcaldias.geojson'),
  getJSON('data/estaciones.geojson'), getJSON('data/desniveles.geojson'), getJSON('data/centros.json'),
  getJSON('data/zonas_criticas.geojson'), getJSON('data/avenidas.json'), getJSON('data/avenidas_criticas.geojson'), getJSON('data/subreportadas.geojson'), getJSON('data/graficos.json'),
  getJSON('data/coladeras_sin_tapa.geojson').catch(() => ({ type: 'FeatureCollection', features: [] }))])
.then(([cel, res, alc, est, des, centros, zon, av, avg, sub, graf, cst]) => {
  GRAF = graf;
  CEL = cel.features; RES = res; ZON = zon.features; AV = av;
  CAPA.cel = L.geoJSON(cel, { style: estiloCelda, onEachFeature: (f, l) => l.bindPopup(() => popupCelda(f.properties), { maxWidth: 320 }) }).addTo(map);
  CAPA.alc = L.geoJSON(alc, { style: f => ({ color: '#14202b', weight: ALC === f.properties.nombre ? 3 : 1, opacity: ALC && ALC !== f.properties.nombre ? 0.35 : 0.8, fill: false, dashArray: ALC === f.properties.nombre ? null : '4 3' }), interactive: false }).addTo(map);
  CAPA.sub = L.geoJSON(sub, { style: { color: '#7b2cbf', weight: 1.2, fillColor: '#c77dff', fillOpacity: 0.55, dashArray: '3 2' }, onEachFeature: (f, l) => l.bindPopup(() => popupCelda(f.properties), { maxWidth: 320 }) });
  CAPA.des = L.geoJSON(des, { style: { color: '#c2410c', weight: 4, opacity: 0.9 } });
  CAPA.cst = L.geoJSON(cst, { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 3.5, color: '#fff', weight: 1, fillColor: '#111', fillOpacity: 0.95 }),
    onEachFeature: (f, l) => l.bindPopup(() => '<div class="ficha-pop"><h3>Coladera sin tapa</h3>' + esc(f.properties.col) + (f.properties.alc ? ', ' + esc(f.properties.alc) : '') + '<br>' + (f.properties.f ? 'Reportada el ' + esc(f.properties.f) + ' · ' : '') + esc(f.properties.o) + '<br><span class="sub">Con la calle inundada no se ve: revisar antes de la temporada de lluvias. Fuente: SACMEX.</span></div>', { maxWidth: 280 }) });
  CAPA.est = L.geoJSON(est, { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 4, color: '#fff', weight: 1, fillColor: SIS_COL[f.properties.sistema] || '#333', fillOpacity: 1 }),
    onEachFeature: (f, l) => l.bindPopup('<b>' + esc(f.properties.stop_name) + '</b><br>' + esc(f.properties.sistema) + ' · línea ' + esc(f.properties.linea) + '<br>' + (f.properties.clase ? 'Celda de susceptibilidad ' + ['', 'Muy baja', 'Baja', 'Media', 'Alta', 'Muy alta'][f.properties.clase] + ' (' + f.properties.indice + ')' : 'Fuera de la zona urbana analizada')) });
  CAPA.zon = L.geoJSON(zon, { style: estiloZona, onEachFeature: (f, l) => l.bindPopup(() => popupZona(f.properties), { maxWidth: 330 }) }).addTo(map);
  CAPA.zonEtq = L.layerGroup(zon.features.map(f => L.marker([f.properties.lat, f.properties.lon], { icon: L.divIcon({ className: 'etq-zona', html: '<span style="background:' + PRIO[nivelZ(f.properties.id)][1] + ';color:' + PRIO[nivelZ(f.properties.id)][2] + '">' + f.properties.id + '</span>', iconSize: [22, 22] }), keyboard: false })
    .on('click', () => irAZona(f.properties)))).addTo(map);
  CAPA.av = L.geoJSON(avg, { style: f => ({ color: COL_AV(f.properties.clase), weight: 5, opacity: 0.9, lineCap: 'round' }),
    onEachFeature: (f, l) => l.bindPopup(() => popupAv(AV.find(a => a.id === f.properties.id_via))) });
  CAPA.zonBounds = {}; CAPA.zon.eachLayer(l => CAPA.zonBounds[l.feature.properties.id] = l.getBounds());
  CAPA.avCapas = {}; CAPA.av.eachLayer(l => (CAPA.avCapas[l.feature.properties.id_via] = CAPA.avCapas[l.feature.properties.id_via] || []).push(l));
  CAPA.vig = L.geoJSON(null, { style: f => ({ stroke: true, color: f.properties._col, weight: 1, fillColor: f.properties._col, fillOpacity: 0.75 }), onEachFeature: (f, l) => l.bindPopup(() => popupCelda(f.properties), { maxWidth: 320 }) });
  L.control.layers(bases, { 'Celdas de susceptibilidad': CAPA.cel, 'Zonas críticas': CAPA.zon, 'Número de zona': CAPA.zonEtq, 'Avenidas a vigilar': CAPA.av, 'Posiblemente subreportadas': CAPA.sub, 'Límites de alcaldía': CAPA.alc, 'Estaciones de transporte': CAPA.est, 'Pasos a desnivel': CAPA.des, 'Coladeras sin tapa (SACMEX)': CAPA.cst }, { collapsed: true }).addTo(map);
  map.on('overlayadd overlayremove', pintarLeyenda);
  leyenda();
  CAPA.alcBounds = {}; CAPA.alc.eachLayer(l => CAPA.alcBounds[l.feature.properties.nombre] = l.getBounds());
  const sel = $('selAlc');
  Object.keys(res.alcaldias).sort((a, b) => a.localeCompare(b, 'es')).forEach(a => { const o = document.createElement('option'); o.value = a; o.textContent = a; sel.appendChild(o); });
  window.CENTROS = centros;
  if (window.innerWidth <= 900) $('selN').value = '25';
  pintarCampos();
  desdeHash();
  pintarTodo();
}).catch(e => { $('kpis').innerHTML = '<div class="aviso">No se pudieron cargar los datos: ' + esc(e.message) + '</div>'; });

function enAmbito(p) { return !ALC || p.a === ALC; }

function pintarTodo() {
  if (!RES) return;
  CAPA.cel.setStyle(estiloCelda); CAPA.alc.setStyle(CAPA.alc.options.style);
  pintarResumen(); pintarLista(); pintarZonas(); pintarAvenidas();
  CAPA.zon.setStyle(estiloZona);
  CAPA.zonEtq.eachLayer(m => { const z = ZON.find(f => f.properties.lat === m.getLatLng().lat && f.properties.lon === m.getLatLng().lng); m.setOpacity(!ALC || (z && z.properties.alcaldia === ALC) ? 1 : 0.25); });
  if (VISTA === 'lluvia') pintarLluvia();
  const lf = $('lnkFicha'); lf.href = 'ficha.html' + (ALC ? '?a=' + encodeURIComponent(ALC) : ''); lf.textContent = 'Abrir ficha de ' + (ALC || 'Toda la ciudad');
}

// ---------- Resumen ----------
// ---------- Íconos y gráficas (SVG sin bibliotecas) ----------
const IC = {
  area: '<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z M9 4v14 M15 6v14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  gente: '<circle cx="9" cy="8" r="3" fill="currentColor"/><circle cx="16.5" cy="9" r="2.4" fill="currentColor"/><path d="M3 19c0-3.5 2.7-6 6-6s6 2.5 6 6zM14 19c.2-2.4 1.2-4.3 3-5 2.5.3 4 2.3 4 5z" fill="currentColor"/>',
  zona: '<path d="M12 2c-3.9 0-7 3-7 6.9C5 14 12 22 12 22s7-8 7-13.1C19 5 15.9 2 12 2z" fill="currentColor"/><circle cx="12" cy="9" r="2.6" fill="#fff"/>',
  ojo: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  casa: '<path d="M3 11l9-7 9 7v9H5v-9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  escuela: '<path d="M2 9l10-5 10 5-10 5z" fill="currentColor"/><path d="M6 11.5V16c3 2.5 9 2.5 12 0v-4.5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  hospital: '<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="2.4"/>',
  mercado: '<path d="M3 9l2-5h14l2 5M4 9v11h16V9M3 9h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 20v-6h6v6" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  metro: '<rect x="5" y="3" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 11h14M8 21l2-4M16 21l-2-4" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="14" r="1" fill="currentColor"/><circle cx="15" cy="14" r="1" fill="currentColor"/>',
  puente: '<path d="M2 9h20M2 9c4 0 6 4 10 4s6-4 10-4M5 9v10M19 9v10M2 19h20" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  silla: '<circle cx="11" cy="4.5" r="2" fill="currentColor"/><path d="M10 8v6h6l3 5M10 11h5M14.5 14a5 5 0 1 1-8-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
};
const svgI = (k, extra) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (extra || '') + '>' + IC[k] + '</svg>';

const ANCHO = () => Math.max(320, Math.min(600, (document.getElementById('panel').clientWidth || 600) - 34));
function barrasH(filas, opt) {   // filas: [{et, partes:[[valor,color]], txt, dato}]
  const W = ANCHO(), alto = opt.alto || 24, et = Math.min(opt.et || 150, W * 0.38), H = filas.length * alto + 8;
  const max = Math.max(...filas.map(f => f.partes.reduce((a, p) => a + p[0], 0))) || 1, ancho = W - et - 70;
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opt.titulo || '') + '">' + filas.map((f, i) => {
    let x = et, y = i * alto + 4, out = '<g class="' + (f.dato ? 'barra-click' : '') + '"' + (f.dato ? ' data-v="' + esc(f.dato) + '"' : '') + '><text x="' + (et - 8) + '" y="' + (y + alto * 0.62) + '" font-size="12.5" text-anchor="end" fill="#14202b"' + (f.neg ? ' font-weight="700"' : '') + '>' + esc(f.et) + '</text>';
    f.partes.forEach(p => { const w = ancho * p[0] / max; if (w > 0) out += '<rect x="' + x.toFixed(1) + '" y="' + (y + 3) + '" width="' + w.toFixed(1) + '" height="' + (alto - 8) + '" rx="2" fill="' + p[1] + '"/>'; x += w; });
    return out + '<text x="' + (x + 6).toFixed(1) + '" y="' + (y + alto * 0.62) + '" font-size="12" fill="#56636f">' + esc(f.txt) + '</text></g>';
  }).join('') + '</svg>';
}

function pintarGraficas() {
  if (!GRAF) return;
  // 1. Validación (honesta): % de reportes en el 25 % del área
  const v2 = (RES.modelo_v2 || {}).recall || 56.1;
  $('gValida').innerHTML = barrasH([
    { et: 'Al azar', partes: [[25, '#c9d1d7']], txt: '25 %' },
    { et: 'Con este mapa', partes: [[v2, '#a50026']], txt: fmt1(v2) + ' %', neg: true }], { titulo: 'Reportes encontrados al revisar el 25 % del área', alto: 34, et: 120 }) +
    '<p class="pie" style="margin-top:2px">% de los reportes encontrados al revisar una cuarta parte del área</p>';
  // 2. Temporada
  const m = GRAF.mensual, MES = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'], tot = m.reduce((a, b) => a + b, 0), lluv = m[5] + m[6] + m[7] + m[8];
  const W = ANCHO(), H = 170, mx = Math.max(...m), bw = W / 12;
  $('gMeses').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Reportes por mes">' + m.map((v, i) => { const h = (H - 62) * v / mx, t = i >= 5 && i <= 8;
    return '<rect x="' + (i * bw + 6) + '" y="' + (H - 22 - h) + '" width="' + (bw - 12) + '" height="' + h + '" rx="3" fill="' + (t ? '#2c7fb8' : '#c6dbef') + '"/>' +
      '<text x="' + (i * bw + bw / 2) + '" y="' + (H - 6) + '" font-size="12" text-anchor="middle" fill="#56636f">' + MES[i] + '</text>' +
      (v ? '<text x="' + (i * bw + bw / 2) + '" y="' + (H - 27 - h) + '" font-size="11" text-anchor="middle" fill="#56636f">' + v + '</text>' : ''); }).join('') +
    '<text x="8" y="16" font-size="15" font-weight="700" fill="#2c7fb8">' + Math.round(100 * lluv / tot) + ' % de junio a septiembre</text></svg>';
  // 3. Alcaldías (clic para elegir)
  $('gAlc').innerHTML = barrasH(GRAF.por_alcaldia.map(a => ({ et: a.alcaldia, dato: a.alcaldia, neg: a.alcaldia === ALC,
    partes: [[a.muy_alta, '#253494'], [a.alta, '#2c7fb8']], txt: fmt1(a.muy_alta + a.alta) + ' km²' })), { titulo: 'km² por alcaldía' }) +
    '<p class="pie"><i style="display:inline-block;width:10px;height:10px;background:#253494"></i> Muy alta &nbsp; <i style="display:inline-block;width:10px;height:10px;background:#2c7fb8"></i> Alta · toca una alcaldía para verla</p>';
  // 4. Vulnerabilidad social (barra apilada 100 %)
  const V = GRAF.vulnerabilidad, VC = ['#7f0000', '#d7301f', '#fc8d59', '#fdcc8a', '#fef0d9'], tv = V.reduce((a, b) => a + b.pob, 0);
  const WV = ANCHO(); let x = 0; const seg = V.map((v, i) => { const w = WV * v.pob / tv, r = '<rect x="' + x.toFixed(1) + '" y="10" width="' + w.toFixed(1) + '" height="34" fill="' + VC[i] + '"/>' +
      (w > 50 ? '<text x="' + (x + w / 2).toFixed(1) + '" y="32" font-size="12" font-weight="700" text-anchor="middle" fill="' + (i < 2 ? '#fff' : '#14202b') + '">' + Math.round(100 * v.pob / tv) + '%</text>' : ''); x += w; return r; }).join('');
  $('gVul').innerHTML = '<svg viewBox="0 0 ' + WV + ' 50" role="img" aria-label="Vulnerabilidad social de la población expuesta">' + seg + '</svg>' +
    '<p class="pie">' + V.map((v, i) => '<i style="display:inline-block;width:10px;height:10px;background:' + VC[i] + '"></i> ' + v.nivel + ' (' + fmt(v.pob) + ')').join(' &nbsp; ') + '</p>' +
    '<p class="pie"><b>' + fmt(V[0].pob + V[1].pob) + ' personas</b> viven en zonas de alta susceptibilidad <b>y</b> vulnerabilidad social alta o muy alta.</p>';
}

function pintarUmbrales() {
  const box = $('gUmbral'); if (!box || !ZON.length) return;
  const R = [[0, 30, '< 30', '#a50026'], [30, 40, '30–40', '#f46d43'], [40, 50, '40–50', '#fdae61'], [50, 70, '50–70', '#fee08b'], [70, 1e9, '70 o más', '#d9ef8b']];
  const zs = ZON.map(f => f.properties).filter(p => !ALC || p.alcaldias.split(', ').includes(ALC));
  box.innerHTML = barrasH(R.map(r => { const n = zs.filter(p => p.u10 >= r[0] && p.u10 < r[1]).length; return { et: r[2] + ' mm', partes: [[n, r[3]]], txt: n + ' zonas' }; }),
    { titulo: 'Zonas críticas según la lluvia en 1 h que las encharca 10 cm' });
}

function pintarResumen() {
  const r = ALC ? RES.alcaldias[ALC] : RES.ciudad;
  $('tituloResumen').textContent = ALC ? ALC + ': dónde se concentra el riesgo' : 'Dónde se concentra el riesgo';
  $('kpis').innerHTML = [['k1', 'area', fmt1(r.km2_alta) + ' km²', 'de susceptibilidad Alta o Muy alta'], ['k2', 'gente', fmt(r.pob_alta), 'personas viven ahí (est.)'],
    ['k3', 'zona', fmt(ALC ? r.zonas : RES.ciudad.zonas), 'zonas críticas para atender'], ['k4', 'ojo', fmt(r.sub), 'celdas posiblemente subreportadas']]
    .map(k => '<div class="kpi ' + k[0] + '">' + svgI(k[1]) + '<div><b>' + k[2] + '</b><span>' + k[3] + '</span></div></div>').join('');
  $('iconos').innerHTML = [['casa', r.viv_alta, 'viviendas'], ['escuela', r.esc_alta, 'escuelas'], ['hospital', r.hos_alta, 'hospitales'], ['mercado', r.mer_alta, 'mercados'],
    ['metro', r.est_alta, 'estaciones'], ['puente', r.des_alta, 'pasos a desnivel'], ['silla', r.dis_alta, 'personas con discapacidad']]
    .map(c => '<div class="ico">' + svgI(c[0]) + '<b>' + fmt(c[1]) + '</b><span>' + c[2] + '</span></div>').join('');
  pintarGraficas(); pintarUmbrales();
}
$('gAlc').addEventListener('click', e => { const g = e.target.closest('.barra-click'); if (g) cambiarAmbito(g.dataset.v === ALC ? '' : g.dataset.v); });

function cambiarAmbito(a) {
  ALC = a; $('selAlc').value = a;
  if (a && CAPA.alcBounds[a]) map.flyToBounds(CAPA.alcBounds[a], { duration: 0.8, padding: [10, 10] }); else map.flyTo([19.39, -99.13], 11, { duration: 0.8 });
  escribirHash(); pintarTodo();
}
$('selAlc').addEventListener('change', e => cambiarAmbito(e.target.value));

// ---------- Lista de prioridades ----------
let LISTA = [];
function pintarLista() {
  const orden = $('selOrden').value, cmin = +$('selClase').value, n = +$('selN').value;
  LISTA = CEL.map(f => f.properties).filter(p => enAmbito(p) && p.c >= cmin).sort((a, b) => b[orden] - a[orden] || b.p - a.p).slice(0, n);
  $('tabla').querySelector('tbody').innerHTML = LISTA.map((p, i) => {
    const exp = [p.est ? p.est + ' est.' : '', p.des ? p.des + ' desn.' : '', p.esc >= 0.5 ? fmt1(p.esc) + ' esc.' : ''].filter(Boolean).join(' · ') || '—';
    return '<tr data-i="' + i + '"><td data-l="#" class="num">' + (i + 1) + '</td><td data-l="Colonia">' + (p.col ? esc(p.col) : '<span class="sub">sin reporte cercano</span>') + '<span class="sub">AGEB ' + esc(p.CVEGEO || '—') + '</span></td>' +
      '<td data-l="Alcaldía">' + esc(p.a) + '</td><td data-l="Índice" class="num"><span class="chip c' + p.c + '">' + p.p + '</span></td>' +
      '<td data-l="Personas" class="num">' + fmt(p.pob) + '</td><td data-l="Exposición">' + exp + '</td><td data-l="Reportes" class="num">' + p.n + '</td><td data-l="Confianza">' + esc(p.conf) + '</td></tr>';
  }).join('') || '<tr><td colspan="8">No hay celdas con ese filtro.</td></tr>';
}
['selOrden', 'selClase', 'selN'].forEach(id => $(id).addEventListener('change', pintarLista));
$('tabla').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-i]'); if (!tr) return;
  document.querySelectorAll('#tabla tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel');
  irACelda(LISTA[+tr.dataset.i]);
});
function irACelda(p) {
  const ll = [p.lat, p.lon];
  map.flyTo(ll, 16, { duration: 0.8 });
  map.once('moveend', () => L.popup({ maxWidth: 320 }).setLatLng(ll).setContent(popupCelda(p)).openOn(map));
  if (window.innerWidth <= 900) $('mapa').scrollIntoView({ behavior: 'smooth' });
}
$('btnCsv').addEventListener('click', () => {
  const cab = ['prioridad', 'colonia_ref', 'alcaldia', 'ageb', 'indice', 'clase', 'impacto', 'reportes', 'confianza', 'pob_est', 'viv_est', 'escuelas_est', 'estaciones', 'desniveles', 'vul_social', 'lat', 'lon'];
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const filas = LISTA.map((p, i) => [i + 1, p.col, p.a, p.CVEGEO, p.p, CL[p.c][0], p.imp, p.n, p.conf, p.pob, p.viv, p.esc, p.est_nom || p.est, p.des, p.VUL_SOCIAL, p.lat, p.lon].map(q).join(','));
  const blob = new Blob(['﻿' + cab.join(',') + '\n' + filas.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'prioridades_' + (ALC || 'CDMX').replace(/[^\wáéíóúñÁÉÍÓÚÑ]+/g, '_') + '.csv'; document.body.appendChild(a); a.click(); a.remove();
});

// ---------- Lluvia de hoy ----------
function nivelDe(mm) { return mm >= 40 ? 3 : mm >= 20 ? 2 : mm >= 5 ? 1 : 0; }
function cargarLluvia() {
  if (LLUVIA) return Promise.resolve(LLUVIA);
  const c = window.CENTROS;
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + c.map(x => x.lat).join(',') + '&longitude=' + c.map(x => x.lon).join(',') +
    '&daily=precipitation_sum,precipitation_probability_max&hourly=precipitation&timezone=America%2FMexico_City&forecast_days=3';
  return getJSON(u).then(j => {
    const arr = Array.isArray(j) ? j : [j];
    LLUVIA = { fechas: arr[0].daily.time, alc: {} };
    c.forEach((x, i) => LLUVIA.alc[x.a] = { mm: arr[i].daily.precipitation_sum, prob: arr[i].daily.precipitation_probability_max, h: (arr[i].hourly && arr[i].hourly.precipitation) || [] });
    return LLUVIA;
  });
}
function pintarLluvia() {
  const sim = $('chkSim').checked, mmSim = +$('mmSim').value;
  $('rangoSim').hidden = !sim; $('mmSimTxt').textContent = mmSim + ' mm';
  const seguir = () => {
    const mmDe = a => sim ? mmSim : (LLUVIA && LLUVIA.alc[a] ? (LLUVIA.alc[a].mm[DIA] || 0) : 0);
    const est = $('estadoLluvia');
    if (sim) { est.className = 'aviso sim'; est.textContent = 'Simulación: ' + mmSim + ' mm en 24 h en toda la ciudad. No es un pronóstico.'; }
    else if (LLUVIA) {
      const f = new Date(LLUVIA.fechas[DIA] + 'T12:00:00');
      est.className = 'aviso'; est.textContent = 'Pronóstico para el ' + f.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }) + '. Consultado a las ' + new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) + '.';
    }
    const vig = CEL.filter(f => { const p = f.properties, nv = nivelDe(mmDe(p.a)); return enAmbito(p) && nv > 0 && p.c >= NIVEL[nv][2]; });
    vig.forEach(f => f.properties._col = NIVEL[nivelDe(mmDe(f.properties.a))][1]);
    CAPA.vig.clearLayers(); CAPA.vig.addData({ type: 'FeatureCollection', features: vig });
    const s = vig.reduce((a, f) => { const p = f.properties; a.pob += p.pob; a.est += p.est; a.des += p.des; a.esc += p.esc; return a; }, { pob: 0, est: 0, des: 0, esc: 0 });
    $('cifrasLluvia').innerHTML = [['fuerte', fmt(vig.length), 'celdas a vigilar'], ['', fmt(s.pob), 'personas en ellas (est.)'], ['', fmt(s.est), 'estaciones de transporte'], ['', fmt(s.des), 'pasos a desnivel'], ['', fmt(s.esc), 'escuelas (est.)']]
      .map(x => '<div class="cifra ' + x[0] + '"><b>' + x[1] + '</b><span>' + x[2] + '</span></div>').join('');
    const lista = Object.keys(RES.alcaldias).filter(a => !ALC || a === ALC).map(a => [a, mmDe(a), sim ? null : (LLUVIA && LLUVIA.alc[a] ? LLUVIA.alc[a].prob[DIA] : null)]).sort((a, b) => b[1] - a[1]);
    const max = Math.max(40, ...lista.map(x => x[1]));
    $('tablaLluvia').innerHTML = lista.map(([a, mm, pr]) => { const nv = nivelDe(mm);
      return '<div class="fila" data-a="' + esc(a) + '"><span class="nom">' + esc(a) + '</span><span class="riel"><i style="width:' + (100 * mm / max) + '%;background:' + (nv ? NIVEL[nv][1] : '#c9d1d7') + '"></i></span><span class="val">' + fmt1(mm) + ' mm' + (pr != null ? '<span class="sub">' + pr + ' % prob.</span>' : '') + '</span></div>'; }).join('');
    pintarHoras(lista.map(x => x[0]), sim);
    pintarZonasHoy(sim, mmSim);
  };
  if (sim) { seguir(); return; }
  if (!window.CENTROS) return;
  cargarLluvia().then(seguir).catch(() => {
    $('estadoLluvia').className = 'aviso sim';
    $('estadoLluvia').textContent = 'No se pudo consultar el pronóstico en este momento. Activa la simulación para ver cómo funciona.';
    LLUVIA = null; seguir();
  });
}
$('segDia').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; DIA = +b.dataset.d; document.querySelectorAll('#segDia button').forEach(x => x.classList.toggle('on', x === b)); pintarLluvia(); });
$('chkSim').addEventListener('change', pintarLluvia);
$('mmSim').addEventListener('input', pintarLluvia);
$('tablaLluvia').addEventListener('click', e => { const f = e.target.closest('.fila'); if (f) cambiarAmbito(f.dataset.a); });

function pintarHoras(alcs, sim) {
  const box = $('horas');
  if (sim || !LLUVIA) { box.innerHTML = '<p class="nota">' + (sim ? 'En simulación no hay pronóstico por hora.' : 'Sin pronóstico disponible.') + '</p>'; return; }
  const col = mm => mm <= 0 ? '#eef1f3' : mm < 1 ? '#cfe3f3' : mm < 3 ? '#8fbfe6' : mm < 6 ? '#f6c343' : mm < 10 ? '#f08a24' : '#d7301f';
  let h = '<table class="horas"><thead><tr><th></th>' + Array.from({ length: 24 }, (_, i) => '<th>' + (i % 3 === 0 ? i : '') + '</th>').join('') + '<th>Pico</th></tr></thead><tbody>';
  alcs.forEach(a => {
    const v = (LLUVIA.alc[a].h || []).slice(DIA * 24, DIA * 24 + 24);
    const max = Math.max(0, ...v), ip = v.indexOf(max);
    h += '<tr><td class="a">' + esc(a) + '</td>' + v.map((x, i) => '<td class="h" title="' + i + ':00 · ' + fmt1(x) + ' mm" style="background:' + col(x) + (i === ip && max > 0 ? ';outline:2px solid #14202b' : '') + '"></td>').join('') +
      '<td class="a" style="padding-left:6px">' + (max > 0 ? ip + ':00 · ' + fmt1(max) + ' mm' : '—') + '</td></tr>';
  });
  box.innerHTML = h + '</tbody></table>';
}

function picoHora(a) { const v = LLUVIA && LLUVIA.alc[a] ? (LLUVIA.alc[a].h || []).slice(DIA * 24, DIA * 24 + 24) : []; return Math.max(0, ...v); }
function pintarZonasHoy(sim, mmSim) {
  const box = $('zonasHoy'); if (!box) return;
  if (!sim && !LLUVIA) { box.innerHTML = '<p class="nota">Sin pronóstico disponible.</p>'; return; }
  const filas = ZON.map(f => f.properties).filter(p => !ALC || p.alcaldias.split(', ').includes(ALC))
    .map(p => { const P = sim ? mmSim : picoHora(p.alcaldia); return { p, P, h: tiranteZona(p, P) }; })
    .filter(x => x.h > 0).sort((a, b) => b.h - a.h || a.p.u10 - b.p.u10);
  const cab = sim ? 'Si cayeran <b>' + mmSim + ' mm en una hora</b>' : 'Con la hora más lluviosa pronosticada en cada alcaldía';
  if (!filas.length) { box.innerHTML = '<p class="nota">' + cab + ', ninguna zona crítica llegaría a 10 cm según el modelo físico (con el drenaje funcionando bien).</p>'; return; }
  box.innerHTML = '<p class="nota" style="margin-top:0">' + cab + ', <b>' + filas.length + (filas.length === 1 ? ' zona crítica llegaría' : ' zonas críticas llegarían') + '</b> a 10 cm o más en su parte más baja:</p>' +
    '<table class="tabla-hoy"><thead><tr><th>Zona</th><th class="num">Agua (est.)</th><th class="num">Lluvia / umbral</th></tr></thead><tbody>' +
    filas.slice(0, 15).map(x => '<tr data-z="' + x.p.id + '"><td><span class="zona-num">' + x.p.id + '</span> ' + esc(x.p.nombre) + '<span class="sub">' + esc(x.p.alcaldia) + '</span></td>' +
      '<td class="num"><b style="color:' + (x.h >= 30 ? '#a50026' : x.h >= 20 ? '#d7301f' : '#e08214') + '">≈ ' + Math.round(x.h) + ' cm</b></td><td class="num">' + fmt1(x.P) + ' / ' + txtU(x.p.u10) + '</td></tr>').join('') + '</tbody></table>' +
    (filas.length > 15 ? '<p class="pie">y ' + (filas.length - 15) + ' más.</p>' : '') +
    '<p class="pie">Agua estimada en la parte más baja de la zona con la lluvia de la hora más fuerte. Umbral = lluvia en 1 h que deja 10 cm (modelo físico, drenaje limpio).</p>';
}
document.addEventListener('click', e => { const f = e.target.closest('#zonasHoy tr[data-z]'); if (f) { const z = ZON.find(q => q.properties.id === +f.dataset.z); if (z) irAZona(z.properties); } });

// ---------- Zonas críticas ----------
function estiloZona(f) { const fuera = ALC && !f.properties.alcaldias.split(', ').includes(ALC), n = PRIO[nivelZ(f.properties.id)]; const ver = VISTA !== 'lista' && VISTA !== 'lluvia'; return { color: n[1], weight: fuera ? 1 : 1.5, opacity: fuera ? 0.4 : 1, fill: true, fillColor: n[1], fillOpacity: !ver ? 0 : fuera ? 0.15 : 0.7 }; }
function textoExpuesto(p) {
  return [p.est ? p.est + ' estaciones' : '', p.des ? p.des + ' desniveles' : '', p.esc >= 1 ? fmt(p.esc) + ' escuelas' : '', p.hos >= 0.5 ? fmt1(p.hos) + ' hospitales' : ''].filter(Boolean).join(' · ') || '—';
}
function popupZona(p) {
  const avs = AV.filter(a => a.zonas.includes(p.id)).slice(0, 5).map(a => esc(a.via));
  return '<div class="ficha-pop"><h3><span class="zona-num">' + p.id + '</span> ' + esc(p.nombre) + '</h3>' +
    'Prioridad <b>' + PRIO[nivelZ(p.id)][0].toLowerCase() + '</b> (' + p.puntaje + ' / 100) · ' + p.celdas + ' celdas (' + fmt1(p.km2) + ' km²), ' + p.muy_alta + ' Muy alta' +
    '<table>' + (p.prob != null ? '<tr><td>Probabilidad</td><td><b>' + fmt1(p.prob) + ' %</b> de al menos un reporte en la zona por temporada</td></tr>' : '') + '<tr><td>Alcaldía</td><td>' + esc(p.alcaldias) + '</td></tr>' +
    '<tr><td>Personas (est.)</td><td>' + fmt(p.pob) + ' · ' + fmt(p.viv) + ' viviendas</td></tr>' +
    filaUmbral(p) + (p.h40 ? '<tr><td>Con 40 mm en 1 h</td><td>hasta ≈ ' + p.h40 + ' cm en su parte más baja</td></tr>' : '') +
    '<tr><td>Reportes 2016–18</td><td>' + p.rep + '</td></tr>' +
    (p.cst != null ? '<tr><td>Coladeras sin tapa</td><td><b>' + p.cst + '</b> reportadas 2022–24 (SACMEX); con la calle inundada no se ven</td></tr>' : '') +
    '<tr><td>Índice</td><td>máx. ' + p.idx_max + ' · medio ' + p.idx_med + '</td></tr>' +
    '<tr><td>Expuesto</td><td>' + textoExpuesto(p) + '</td></tr>' +
    (p.ageb && p.ageb.length ? '<tr><td>AGEB (' + p.ageb.length + ')</td><td style="font-size:11px">' + p.ageb.slice(0, 6).map(x => x[0]).join(', ') + (p.ageb.length > 6 ? ' y ' + (p.ageb.length - 6) + ' más (ver ficha)' : '') + '</td></tr>' : '') +
    (p.est_nom ? '<tr><td>Estaciones</td><td>' + esc(p.est_nom) + '</td></tr>' : '') +
    (avs.length ? '<tr><td>Vialidades</td><td>' + avs.join('<br>') + '</td></tr>' : '') +
    '<tr><td>Ubicación</td><td><a href="https://www.google.com/maps?q=' + p.lat + ',' + p.lon + '" target="_blank" rel="noopener">Abrir en Google Maps</a></td></tr>' +
    '<tr><td>Campo</td><td><a href="zona.html?z=' + p.id + '" target="_blank" rel="noopener">Ficha para imprimir (con QR)</a><br><a href="campo.html?zona=' + p.id + '">Reportar revisión o encharcamiento</a></td></tr></table></div>';
}
let LZ = [];
function pintarZonas() {
  const orden = $('selOrdenZ').value;
  LZ = ZON.map(f => f.properties).filter(p => !ALC || p.alcaldias.split(', ').includes(ALC)).sort((a, b) => b[orden] - a[orden] || b.puntaje - a.puntaje);
  const t = LZ.reduce((a, p) => { a.pob += p.pob; a.km += p.km2; a.est += p.est; a.rep += p.rep; return a; }, { pob: 0, km: 0, est: 0, rep: 0 });
  $('cifrasZonas').innerHTML = [['fuerte', fmt(LZ.length), 'zonas críticas'], ['', fmt1(t.km) + ' km²', 'de superficie'], ['', fmt(t.pob), 'personas (est.)'], ['', fmt(t.rep), 'reportes 2016–18']]
    .map(x => '<div class="cifra ' + x[0] + '"><b>' + x[1] + '</b><span>' + x[2] + '</span></div>').join('');
  $('gBurbujas').innerHTML = burbujas(LZ);
  $('tablaZ').querySelector('tbody').innerHTML = LZ.map((p, i) => '<tr data-i="' + i + '"><td data-l="#"><span class="zona-num">' + p.id + '</span></td><td data-l="Zona">' + esc(p.nombre) + '<span class="sub">' + esc(p.alcaldias) + '</span></td>' +
    '<td data-l="Área" class="num">' + fmt1(p.km2) + ' km²<span class="sub">' + p.celdas + ' celdas</span></td><td data-l="Personas" class="num">' + fmt(p.pob) + '</td><td data-l="Expuesto">' + textoExpuesto(p) + '</td>' +
    '<td data-l="Reportes" class="num">' + p.rep + '<span class="sub">' + fmt(p.prob) + ' %/temp.</span></td><td data-l="Prioridad" class="num"><b>' + p.puntaje + '</b><span class="sub">' + PRIO[nivelZ(p.id)][0] + '</span></td></tr>').join('') || '<tr><td colspan="7">No hay zonas críticas en este ámbito.</td></tr>';
}
function burbujas(L) {
  const W = ANCHO(), H = W < 450 ? 260 : 300, m = { l: 48, r: 12, t: 12, b: 34 }, xs = L.map(p => p.idx_med), ys = L.map(p => p.pob);
  if (!L.length) return '';
  const x0 = Math.floor(Math.min(...xs) / 10) * 10, x1 = 100, y1 = Math.max(...ys) * 1.08;
  const X = v => m.l + (W - m.l - m.r) * (v - x0) / (x1 - x0), Y = v => H - m.b - (H - m.t - m.b) * v / y1;
  let g = '<line x1="' + m.l + '" y1="' + (H - m.b) + '" x2="' + (W - m.r) + '" y2="' + (H - m.b) + '" stroke="#ccd3d9"/><line x1="' + m.l + '" y1="' + m.t + '" x2="' + m.l + '" y2="' + (H - m.b) + '" stroke="#ccd3d9"/>';
  for (let v = x0; v <= 100; v += 10) g += '<text x="' + X(v) + '" y="' + (H - m.b + 16) + '" font-size="11" text-anchor="middle" fill="#56636f">' + v + '</text>';
  [0, .5, 1].forEach(f => g += '<text x="' + (m.l - 6) + '" y="' + (Y(y1 * f / 1.08) + 4) + '" font-size="11" text-anchor="end" fill="#56636f">' + fmt(y1 * f / 1.08 / 1000) + ' mil</text>');
  g += '<text x="' + (W - m.r) + '" y="' + (H - 2) + '" font-size="11.5" text-anchor="end" fill="#56636f">índice medio de susceptibilidad →</text><text x="' + (m.l + 4) + '" y="' + (m.t + 10) + '" font-size="11.5" fill="#56636f">↑ personas</text>';
  g += '<g class="burb">' + L.slice().sort((a, b) => b.km2 - a.km2).map(p => '<circle data-z="' + p.id + '" cx="' + X(p.idx_med).toFixed(1) + '" cy="' + Y(p.pob).toFixed(1) + '" r="' + (3 + 7 * Math.sqrt(p.km2)).toFixed(1) + '" fill="' + PRIO[nivelZ(p.id)][1] + '" fill-opacity=".85"><title>Zona ' + p.id + ' · ' + esc(p.nombre) + ' — ' + fmt(p.pob) + ' personas, índice ' + p.idx_med + '</title></circle>').join('') + '</g>';
  L.filter(p => p.id <= 5).forEach(p => g += '<text x="' + (X(p.idx_med) + 10).toFixed(1) + '" y="' + (Y(p.pob) + 4).toFixed(1) + '" font-size="11" font-weight="700" fill="#14202b">' + p.id + '</text>');
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Zonas críticas por susceptibilidad y personas">' + g + '</svg>';
}
function irAZona(p) {
  const b = CAPA.zonBounds[p.id]; if (!b) return;
  map.flyToBounds(b, { padding: [30, 30], maxZoom: 16, duration: 0.8 });
  map.once('moveend', () => L.popup({ maxWidth: 330 }).setLatLng([p.lat, p.lon]).setContent(popupZona(p)).openOn(map));
  if (window.innerWidth <= 900) $('mapa').scrollIntoView({ behavior: 'smooth' });
}
$('selOrdenZ').addEventListener('change', pintarZonas);
$('tablaZ').addEventListener('click', e => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; document.querySelectorAll('#tablaZ tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); irAZona(LZ[+tr.dataset.i]); });

// ---------- Avenidas a vigilar ----------
function popupAv(a) {
  if (!a) return '';
  return '<div class="ficha-pop"><h3>' + esc(a.via) + '</h3><table>' +
    '<tr><td>Km en Muy alta</td><td>' + fmt1(a.km_muy_alta) + '</td></tr><tr><td>Km en Alta o más</td><td>' + fmt1(a.km) + '</td></tr>' +
    '<tr><td>Km deprimidos</td><td>' + fmt1(a.km_deprimido) + '</td></tr><tr><td>Pasos a desnivel</td><td>' + a.desniveles + '</td></tr>' +
    '<tr><td>Alcaldías</td><td>' + esc(a.alcaldias) + '</td></tr>' +
    (a.zonas.length ? '<tr><td>Zonas críticas</td><td>' + a.zonas.map(z => numZ(z)).join(' ') + '</td></tr>' : '') + '</table></div>';
}
let LA = [];
function pintarAvenidas() {
  const orden = $('selOrdenA').value, q = norm($('buscaAv').value);
  LA = AV.filter(a => (!ALC || a.alcaldias.split(', ').includes(ALC)) && (!q || norm(a.via).includes(q))).sort((a, b) => b[orden] - a[orden] || b.km - a.km);
  const t = LA.reduce((s, a) => { s.km += a.km; s.mu += a.km_muy_alta; s.d += a.desniveles; return s; }, { km: 0, mu: 0, d: 0 });
  $('cifrasAv').innerHTML = [['fuerte', fmt(LA.length), 'vialidades'], ['', fmt(t.mu) + ' km', 'en Muy alta'], ['', fmt(t.km) + ' km', 'en Alta o Muy alta'], ['', fmt(t.d), 'pasos a desnivel en esos tramos']]
    .map(x => '<div class="cifra ' + x[0] + '"><b>' + x[1] + '</b><span>' + x[2] + '</span></div>').join('');
  $('gAv').innerHTML = barrasH(LA.slice(0, 12).map((a, i) => ({ et: a.via.length > (ANCHO() < 450 ? 20 : 30) ? a.via.slice(0, ANCHO() < 450 ? 19 : 29) + '…' : a.via, dato: String(i),
    partes: [[a.km_muy_alta, '#2d1e5e'], [Math.max(0, a.km - a.km_muy_alta), '#b3aad6']], txt: fmt1(a.km) + ' km' })), { titulo: 'Km expuestos por vialidad', et: 210 }) +
    '<p class="pie"><i style="display:inline-block;width:10px;height:10px;background:#2d1e5e"></i> km en Muy alta &nbsp; <i style="display:inline-block;width:10px;height:10px;background:#b3aad6"></i> km en Alta · toca una barra para verla en el mapa</p>';
  $('tablaA').querySelector('tbody').innerHTML = LA.slice(0, 150).map((a, i) => '<tr data-i="' + i + '"><td data-l="#" class="num">' + (i + 1) + '</td><td data-l="Vialidad">' + esc(a.via) + '<span class="sub">' + esc(a.alcaldias) + '</span></td>' +
    '<td data-l="Km Muy alta" class="num"><b>' + fmt1(a.km_muy_alta) + '</b></td><td data-l="Km Alta o más" class="num">' + fmt1(a.km) + '</td><td data-l="Desniveles" class="num">' + a.desniveles + '</td>' +
    '<td data-l="Zonas">' + (a.zonas.slice(0, 6).map(z => numZ(z)).join(' ') + (a.zonas.length > 6 ? ' …' : '') || '—') + '</td></tr>').join('') || '<tr><td colspan="6">Sin resultados.</td></tr>';
}
function norm(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }
function irAAvenida(a) {
  const ls = CAPA.avCapas[a.id]; if (!ls) return;
  CAPA.av.addTo(map); pintarLeyenda();
  CAPA.av.setStyle(f => ({ color: COL_AV(f.properties.clase), weight: f.properties.id_via === a.id ? 8 : 3, opacity: f.properties.id_via === a.id ? 1 : 0.35, lineCap: 'round' }));
  const b = L.featureGroup(ls).getBounds();
  map.flyToBounds(b, { padding: [30, 30], maxZoom: 16, duration: 0.8 });
  map.once('moveend', () => L.popup().setLatLng(b.getCenter()).setContent(popupAv(a)).openOn(map));
  if (window.innerWidth <= 900) $('mapa').scrollIntoView({ behavior: 'smooth' });
}
['selOrdenA', 'buscaAv'].forEach(id => $(id).addEventListener('input', pintarAvenidas));
$('tablaA').addEventListener('click', e => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; document.querySelectorAll('#tablaA tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); irAAvenida(LA[+tr.dataset.i]); });

function descargarCSV(nombre, cab, filas) {
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const blob = new Blob(['﻿' + cab.join(',') + '\n' + filas.map(f => f.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
}
const sufijo = () => (ALC || 'CDMX').replace(/[^\wáéíóúñÁÉÍÓÚÑ]+/g, '_');
$('btnCsvZ').addEventListener('click', () => descargarCSV('zonas_criticas_' + sufijo() + '.csv',
  ['zona', 'nombre', 'alcaldias', 'prioridad', 'celdas', 'km2', 'muy_alta', 'personas_est', 'viviendas_est', 'escuelas_est', 'hospitales_est', 'estaciones', 'desniveles', 'reportes', 'coladeras_sin_tapa', 'agebs', 'indice_max', 'lat', 'lon'],
  LZ.map(p => [p.id, p.nombre, p.alcaldias, p.puntaje, p.celdas, p.km2, p.muy_alta, p.pob, p.viv, p.esc, p.hos, p.est_nom || p.est, p.des, p.rep, p.cst, (p.ageb || []).map(x => x[0]).join(' '), p.idx_max, p.lat, p.lon])));
$('btnCsvA').addEventListener('click', () => descargarCSV('avenidas_a_vigilar_' + sufijo() + '.csv',
  ['vialidad', 'km_muy_alta', 'km_alta_o_mas', 'km_deprimido', 'desniveles', 'zonas', 'alcaldias'],
  LA.map(a => [a.via, a.km_muy_alta, a.km, a.km_deprimido, a.desniveles, a.zonas.join(' '), a.alcaldias])));

// ---------- Campos de las descargas ----------
function pintarCampos() {
  const C = [['id_celda', 'Número de celda de 200 m'], ['indice', 'Índice de susceptibilidad 0–100 (para ordenar, no es probabilidad)'], ['clase', 'Muy baja · Baja · Media · Alta · Muy alta (percentiles 50, 75, 90 y 97 del área)'], ['prob_temp', 'Probabilidad (%) de al menos un reporte en una temporada de lluvias (calibrada)'], ['indice_fis', 'Índice sólo por terreno (población y calles fijadas en la mediana)'], ['subreport', '1 = posiblemente subreportada'], ['hund_cm', 'Hundimiento del terreno, cm/año (Atlas de Riesgos, suavizado)'], ['lluvia_10cm', 'Lluvia en 1 h (mm) que deja 10 cm de agua (modelo físico; 200 = no llega)'], ['lluvia_30cm', 'Lluvia en 1 h (mm) que deja 30 cm de agua'], ['tirante_40mm', 'Agua (cm) que dejaría una lluvia de 40 mm en 1 h'],
    ['alcaldia', 'Alcaldía'], ['colonia_ref', 'Colonia del reporte histórico más cercano (máx. 800 m)'], ['ageb', 'Clave del AGEB con más área en la celda'], ['reportes', 'Encharcamientos reportados 2016–2018'],
    ['confianza', 'Acuerdo entre los 1000 árboles del modelo: Alta · Media · Baja'], ['pob_est / viv_est', 'Población y viviendas estimadas (reparto por área del AGEB)'], ['pob_disc', 'Población con discapacidad estimada'],
    ['escuelas / hospital / mercados', 'Equipamiento estimado por reparto de área'], ['estaciones / est_nombre', 'Estaciones de transporte masivo dentro de la celda'], ['desniveles', 'Pasos a desnivel que cruzan la celda'],
    ['vul_social', 'Vulnerabilidad social del AGEB (Atlas de Riesgos)'], ['impacto', 'Índice × log(población), escala 0–100'], ['lat / lon', 'Centro de la celda (WGS84)']];
  $('tablaCampos').innerHTML = C.map(c => '<tr><td>' + c[0] + '</td><td>' + c[1] + '</td></tr>').join('');
}

// ---------- Pestañas (con #nombre en la dirección) ----------
function mostrarVista(v) {
  VISTA = v; map.closePopup();
  document.querySelectorAll('#pestanas button').forEach(b => b.classList.toggle('activa', b.dataset.p === v));
  document.querySelectorAll('.vista').forEach(s => s.classList.toggle('activa', s.id === 'v-' + v));
  if (!CAPA.vig) return;
  if (v === 'lluvia') { CAPA.vig.addTo(map); pintarLluvia(); } else map.removeLayer(CAPA.vig);
  if (v === 'avenidas') CAPA.av.addTo(map);
  else CAPA.av.setStyle(f => ({ color: COL_AV(f.properties.clase), weight: 5, opacity: 0.9, lineCap: 'round' }));
  CAPA.cel.setStyle(estiloCelda); CAPA.zon.setStyle(estiloZona);
  pintarLeyenda();
}
document.getElementById('pestanas').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; mostrarVista(b.dataset.p); escribirHash(); });
function escribirHash() { const h = VISTA === 'resumen' ? '' : VISTA; try { history.replaceState(null, '', h ? '#' + h : location.pathname + location.search); } catch (e) {} }
function desdeHash() { const h = location.hash.slice(1); if (['zonas', 'avenidas', 'lista', 'lluvia', 'descargas'].includes(h)) mostrarVista(h); }
window.addEventListener('hashchange', desdeHash);
document.getElementById('gBurbujas').addEventListener('click', e => { const c = e.target.closest('circle[data-z]'); if (c) { const p = ZON.find(f => f.properties.id === +c.dataset.z); if (p) irAZona(p.properties); } });
document.getElementById('gAv').addEventListener('click', e => { const g = e.target.closest('.barra-click'); if (g && LA[+g.dataset.v]) irAAvenida(LA[+g.dataset.v]); });
let tRes; window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(() => { if (RES) { pintarGraficas(); pintarUmbrales(); pintarZonas(); pintarAvenidas(); } }, 250); });
}
