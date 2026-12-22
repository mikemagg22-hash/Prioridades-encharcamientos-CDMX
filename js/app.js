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

let CEL = [], ZON = [], AV = [], RES = null, ALC = '', CAPA = {}, LLUVIA = null, DIA = 0, VISTA = 'resumen';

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
  if (map.hasLayer(CAPA.est)) h += '<br><b style="margin-top:6px">Estaciones</b>' + Object.keys(SIS_COL).map(k => '<i style="background:' + SIS_COL[k] + ';border-radius:50%"></i>' + k).join('<br>');
  d.innerHTML = h;
}

// ---------- Datos ----------
Promise.all([getJSON('data/celdas_prioridad.geojson'), getJSON('data/resumen.json'), getJSON('data/alcaldias.geojson'),
  getJSON('data/estaciones.geojson'), getJSON('data/desniveles.geojson'), getJSON('data/centros.json'),
  getJSON('data/zonas_criticas.geojson'), getJSON('data/avenidas.json'), getJSON('data/avenidas_criticas.geojson'), getJSON('data/subreportadas.geojson')])
.then(([cel, res, alc, est, des, centros, zon, av, avg, sub]) => {
  CEL = cel.features; RES = res; ZON = zon.features; AV = av;
  CAPA.cel = L.geoJSON(cel, { style: estiloCelda, onEachFeature: (f, l) => l.bindPopup(() => popupCelda(f.properties), { maxWidth: 320 }) }).addTo(map);
  CAPA.alc = L.geoJSON(alc, { style: f => ({ color: '#14202b', weight: ALC === f.properties.nombre ? 3 : 1, opacity: ALC && ALC !== f.properties.nombre ? 0.35 : 0.8, fill: false, dashArray: ALC === f.properties.nombre ? null : '4 3' }), interactive: false }).addTo(map);
  CAPA.sub = L.geoJSON(sub, { style: { color: '#7b2cbf', weight: 1.2, fillColor: '#c77dff', fillOpacity: 0.55, dashArray: '3 2' }, onEachFeature: (f, l) => l.bindPopup(() => popupCelda(f.properties), { maxWidth: 320 }) });
  CAPA.des = L.geoJSON(des, { style: { color: '#c2410c', weight: 4, opacity: 0.9 } });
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
  L.control.layers(bases, { 'Celdas de susceptibilidad': CAPA.cel, 'Zonas críticas': CAPA.zon, 'Número de zona': CAPA.zonEtq, 'Avenidas a vigilar': CAPA.av, 'Posiblemente subreportadas': CAPA.sub, 'Límites de alcaldía': CAPA.alc, 'Estaciones de transporte': CAPA.est, 'Pasos a desnivel': CAPA.des }, { collapsed: true }).addTo(map);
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
}).catch(e => { $('cifras').innerHTML = '<div class="aviso">No se pudieron cargar los datos: ' + esc(e.message) + '</div>'; });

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
function pintarResumen() {
  const r = ALC ? RES.alcaldias[ALC] : RES.ciudad;
  $('tituloResumen').textContent = ALC ? ALC + ': dónde se concentra el riesgo' : 'Dónde se concentra el riesgo';
  const pctRep = r.rep_total ? Math.round(100 * r.rep_alta / r.rep_total) : 0;
  const c = [
    ['fuerte', fmt1(r.km2_alta) + ' km²', fmt(r.celdas_alta) + ' celdas Alta o Muy alta (' + fmt(r.celdas_muy_alta) + ' Muy alta)'],
    ['fuerte', fmt(r.pob_alta), 'personas viven en ellas (est.)'],
    ['', pctRep + ' %', 'de los reportes de 2016–2018 cayeron en ellas (' + fmt(r.rep_alta) + ' de ' + fmt(r.rep_total) + ')'],
    ['', fmt(r.viv_alta), 'viviendas (est.)'],
    ['', fmt(r.esc_alta), 'escuelas (est.)'],
    ['', fmt(r.hos_alta), 'hospitales (est.)'],
    ['', fmt(r.mer_alta), 'mercados públicos (est.)'],
    ['', fmt(r.est_alta), 'estaciones de Metro, Metrobús y otros'],
    ['', fmt(r.des_alta), 'pasos a desnivel'],
    ['', fmt(r.dis_alta), 'personas con discapacidad (est.)'],
    ['', fmt(ALC ? r.zonas : RES.ciudad.zonas), 'zonas críticas'],
    ['', fmt(ALC ? r.avenidas : RES.ciudad.avenidas), 'avenidas y ejes con tramos expuestos'],
    ['', fmt(r.sub), 'celdas posiblemente subreportadas (' + fmt(r.pob_sub) + ' personas)']
  ];
  $('cifras').innerHTML = c.map(x => '<div class="cifra ' + x[0] + '"><b>' + x[1] + '</b><span>' + esc(x[2]) + '</span></div>').join('');
  const arr = Object.entries(RES.alcaldias).sort((a, b) => b[1].km2_alta - a[1].km2_alta);
  const max = arr[0][1].km2_alta || 1;
  $('barrasAlc').innerHTML = arr.map(([a, v]) => '<div class="fila" data-a="' + esc(a) + '"' + (a === ALC ? ' style="font-weight:600"' : '') + '><span class="nom">' + esc(a) + '</span><span class="riel"><i style="width:' + (100 * v.km2_alta / max) + '%"></i></span><span class="val">' + fmt1(v.km2_alta) + ' km²</span></div>').join('');
}
$('barrasAlc').addEventListener('click', e => { const f = e.target.closest('.fila'); if (f) cambiarAmbito(f.dataset.a); });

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
    '<tr><td>Reportes 2016–18</td><td>' + p.rep + '</td></tr>' +
    '<tr><td>Índice</td><td>máx. ' + p.idx_max + ' · medio ' + p.idx_med + '</td></tr>' +
    '<tr><td>Expuesto</td><td>' + textoExpuesto(p) + '</td></tr>' +
    (p.est_nom ? '<tr><td>Estaciones</td><td>' + esc(p.est_nom) + '</td></tr>' : '') +
    (avs.length ? '<tr><td>Vialidades</td><td>' + avs.join('<br>') + '</td></tr>' : '') +
    '<tr><td>Ubicación</td><td><a href="https://www.google.com/maps?q=' + p.lat + ',' + p.lon + '" target="_blank" rel="noopener">Abrir en Google Maps</a></td></tr>' +
    '<tr><td>Campo</td><td><a href="campo.html?zona=' + p.id + '">Reportar revisión o encharcamiento</a></td></tr></table></div>';
}
let LZ = [];
function pintarZonas() {
  const orden = $('selOrdenZ').value;
  LZ = ZON.map(f => f.properties).filter(p => !ALC || p.alcaldias.split(', ').includes(ALC)).sort((a, b) => b[orden] - a[orden] || b.puntaje - a.puntaje);
  const t = LZ.reduce((a, p) => { a.pob += p.pob; a.km += p.km2; a.est += p.est; a.rep += p.rep; return a; }, { pob: 0, km: 0, est: 0, rep: 0 });
  $('cifrasZonas').innerHTML = [['fuerte', fmt(LZ.length), 'zonas críticas'], ['', fmt1(t.km) + ' km²', 'de superficie'], ['', fmt(t.pob), 'personas (est.)'], ['', fmt(t.rep), 'reportes 2016–18']]
    .map(x => '<div class="cifra ' + x[0] + '"><b>' + x[1] + '</b><span>' + x[2] + '</span></div>').join('');
  $('tablaZ').querySelector('tbody').innerHTML = LZ.map((p, i) => '<tr data-i="' + i + '"><td data-l="#"><span class="zona-num">' + p.id + '</span></td><td data-l="Zona">' + esc(p.nombre) + '<span class="sub">' + esc(p.alcaldias) + '</span></td>' +
    '<td data-l="Área" class="num">' + fmt1(p.km2) + ' km²<span class="sub">' + p.celdas + ' celdas</span></td><td data-l="Personas" class="num">' + fmt(p.pob) + '</td><td data-l="Expuesto">' + textoExpuesto(p) + '</td>' +
    '<td data-l="Reportes" class="num">' + p.rep + '<span class="sub">' + fmt(p.prob) + ' %/temp.</span></td><td data-l="Prioridad" class="num"><b>' + p.puntaje + '</b><span class="sub">' + PRIO[nivelZ(p.id)][0] + '</span></td></tr>').join('') || '<tr><td colspan="7">No hay zonas críticas en este ámbito.</td></tr>';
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
  ['zona', 'nombre', 'alcaldias', 'prioridad', 'celdas', 'km2', 'muy_alta', 'personas_est', 'viviendas_est', 'escuelas_est', 'hospitales_est', 'estaciones', 'desniveles', 'reportes', 'indice_max', 'lat', 'lon'],
  LZ.map(p => [p.id, p.nombre, p.alcaldias, p.puntaje, p.celdas, p.km2, p.muy_alta, p.pob, p.viv, p.esc, p.hos, p.est_nom || p.est, p.des, p.rep, p.idx_max, p.lat, p.lon])));
$('btnCsvA').addEventListener('click', () => descargarCSV('avenidas_a_vigilar_' + sufijo() + '.csv',
  ['vialidad', 'km_muy_alta', 'km_alta_o_mas', 'km_deprimido', 'desniveles', 'zonas', 'alcaldias'],
  LA.map(a => [a.via, a.km_muy_alta, a.km, a.km_deprimido, a.desniveles, a.zonas.join(' '), a.alcaldias])));

// ---------- Campos de las descargas ----------
function pintarCampos() {
  const C = [['id_celda', 'Número de celda de 200 m'], ['indice', 'Índice de susceptibilidad 0–100 (para ordenar, no es probabilidad)'], ['clase', 'Muy baja · Baja · Media · Alta · Muy alta (percentiles 50, 75, 90 y 97 del área)'], ['prob_temp', 'Probabilidad (%) de al menos un reporte en una temporada de lluvias (calibrada)'], ['indice_fis', 'Índice sólo por terreno (población y calles fijadas en la mediana)'], ['subreport', '1 = posiblemente subreportada'], ['hund_cm', 'Hundimiento del terreno, cm/año (Atlas de Riesgos, suavizado)'],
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
}
