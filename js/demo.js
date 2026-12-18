// Demostración con DATOS SIMULADOS (data/demo/, generados por procesamiento/03_datos_simulados.py)
{
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('es-MX');
const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('es-MX');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const J = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
const PRIO = ['#fecc5c', '#fd8d3c', '#e6461f', '#a50026'];
const nivel = lugar => lugar <= 12 ? 3 : lugar <= 35 ? 2 : lugar <= 70 ? 1 : 0;
const cifras = (id, arr) => $(id).innerHTML = arr.map(x => '<div class="cifra ' + x[0] + '"><b>' + x[1] + '</b><span>' + x[2] + '</span></div>').join('');

const map = L.map('mapa', { preferCanvas: true }).setView([19.39, -99.13], 11);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: 'Esri' }).addTo(map);
L.control.scale({ imperial: false }).addTo(map);
const C = {}; let R = null, VISTA = 'datos';

Promise.all([J('data/zonas_criticas.geojson'), J('data/alcaldias.geojson'), J('data/demo/resultados_SIMULADOS.json'),
  J('data/demo/reportes_tlaloque_SIMULADO.geojson'), J('data/demo/puntos_criticos_SGIRPC_SIMULADO.geojson'), J('data/demo/coladeras_SIMULADO.geojson'),
  J('data/demo/pluviometros_tormenta_SIMULADO.geojson'), J('data/demo/carcamos_SIMULADO.geojson')])
.then(([zon, alc, res, rep, pc, col, plu, car]) => {
  R = res;
  const porZona = {}; res.zonas.forEach(z => porZona[z.zona] = z);
  C.alc = L.geoJSON(alc, { style: { color: '#14202b', weight: 1, dashArray: '4 3', fill: false }, interactive: false }).addTo(map);
  C.zon = L.geoJSON(zon, { style: f => ({ color: PRIO[nivel(f.properties.id)], weight: 1, fillColor: PRIO[nivel(f.properties.id)], fillOpacity: 0.55 }),
    onEachFeature: (f, l) => l.bindPopup(() => { const z = porZona[f.properties.id] || {}; return '<b>Zona ' + f.properties.id + ' · ' + esc(f.properties.nombre) + '</b><br>Coladeras azolvadas o sin tapa: ' + fmt1(z.pct_azolvadas) + ' % <i>(simulado)</i><br>Lugar: ' + z.lugar_antes + ' → ' + z.lugar_despues + '<br>Lluvia de la tormenta: ' + fmt1(z.lluvia_mm) + ' mm <i>(simulado)</i>'; }) }).addTo(map);
  const AN = { 2019: '#c6dbef', 2020: '#9ecae1', 2021: '#6baed6', 2022: '#4292c6', 2023: '#2171b5', 2024: '#08519c', 2025: '#08306b', 2026: '#041b3d' };
  C.rep = L.geoJSON(rep, { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 3, weight: 0, fillColor: AN[f.properties.fecha.slice(0, 4)], fillOpacity: 0.85 }),
    onEachFeature: (f, l) => l.bindPopup(() => { const p = f.properties; return '<b>' + esc(p.folio) + '</b> <i>(simulado)</i><br>' + esc(p.fecha) + ' ' + esc(p.hora) + '<br>' + esc(p.colonia) + ', ' + esc(p.alcaldia) + '<br>Tirante ' + p.tirante_cm + ' cm · ' + p.duracion_h + ' h<br>Causa: ' + esc(p.causa) + '<br>Celda: ' + esc(p.clase_celda) + ' (' + p.indice_celda + ')'; }) });
  const rombo = L.divIcon({ className: '', html: '<div style="width:9px;height:9px;background:#111;transform:rotate(45deg);border:1px solid #fff"></div>', iconSize: [9, 9] });
  C.pc = L.geoJSON(pc, { pointToLayer: (f, ll) => L.marker(ll, { icon: rombo }), onEachFeature: (f, l) => l.bindPopup(() => '<b>' + esc(f.properties.id_punto) + '</b> <i>(simulado)</i><br>' + esc(f.properties.colonia) + ', ' + esc(f.properties.alcaldia) + '<br>Nivel ' + esc(f.properties.nivel)) });
  const EST = { 'Limpia': '#2f9e44', 'Azolvada': '#f08c00', 'Sin tapa': '#c92a2a' };
  C.col = L.geoJSON(col, { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 3, weight: 0, fillColor: EST[f.properties.estado], fillOpacity: 0.9 }),
    onEachFeature: (f, l) => l.bindPopup(() => '<b>' + esc(f.properties.id_coladera) + '</b> <i>(simulado)</i><br>' + esc(f.properties.tipo) + ' · ' + esc(f.properties.estado) + '<br>Último desazolve: ' + esc(f.properties.ultimo_desazolve)) });
  const azul = mm => mm >= 40 ? '#08306b' : mm >= 25 ? '#2171b5' : mm >= 10 ? '#6baed6' : '#c6dbef';
  C.plu = L.geoJSON(plu, { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 5 + f.properties.lluvia_mm / 5, color: '#fff', weight: 1, fillColor: azul(f.properties.lluvia_mm), fillOpacity: 0.85 }),
    onEachFeature: (f, l) => l.bindPopup(() => '<b>' + esc(f.properties.estacion) + '</b> <i>(simulado)</i><br>' + fmt1(f.properties.lluvia_mm) + ' mm · máx. ' + fmt1(f.properties.intensidad_max_mm_h) + ' mm/h') });
  const bomba = L.divIcon({ className: '', html: '<div style="width:14px;height:14px;border-radius:3px;background:#5f3dc4;border:1.5px solid #fff;color:#fff;font:700 9px Inter;display:grid;place-items:center">B</div>', iconSize: [14, 14] });
  C.car = L.geoJSON(car, { pointToLayer: (f, ll) => L.marker(ll, { icon: bomba }), onEachFeature: (f, l) => l.bindPopup(() => '<b>' + esc(f.properties.carcamo) + '</b> <i>(simulado)</i><br>' + f.properties.capacidad_l_s + ' l/s · ' + esc(f.properties.estado)) });
  C.ley = L.control({ position: 'bottomright' }); C.ley.onAdd = () => { const d = L.DomUtil.create('div', 'leyenda'); d.id = 'leyenda'; return d; }; C.ley.addTo(map);
  pintarValidacion(); pintarColaderas(); pintarTormenta(); mostrar(location.hash.slice(1) || 'datos');
}).catch(e => { $('v-datos').insertAdjacentHTML('afterbegin', '<div class="aviso">No se pudieron cargar los datos: ' + esc(e.message) + '</div>'); });

function pintarValidacion() {
  const v = R.validacion, max = 100;
  cifras('cifrasVal', [['fuerte', fmt(R.total_reportes), 'reportes 2019–2026 (simulados)'], ['fuerte', fmt1(R.pct_total) + ' %', 'cayeron en celdas Alta o Muy alta'], ['', '10 %', 'del área es Alta o Muy alta'],
    ['', fmt(R.pc_en_alta) + ' de ' + R.puntos_criticos, 'puntos críticos simulados en celdas Alta o Muy alta'], ['', fmt(R.pc_en_zona), 'puntos críticos simulados dentro de zonas críticas']]);
  $('barrasVal').innerHTML = v.map(a => '<div class="fila"><span>' + a.anio + '</span><span class="riel"><i style="width:' + (100 * a.pct / max) + '%"></i></span><span class="num">' + fmt1(a.pct) + ' % <span class="sub">' + a.en_alta + ' de ' + a.reportes + '</span></span></div>').join('') +
    '<div class="fila"><span class="sub">Azar</span><span class="riel"><i style="width:10%;background:#adb5bd"></i></span><span class="num sub">10 %</span></div>';
}
function pintarColaderas() {
  const z = R.zonas.slice().sort((a, b) => a.lugar_despues - b.lugar_despues).slice(0, 25);
  $('tablaCol').querySelector('tbody').innerHTML = z.map(p => { const d = p.lugar_antes - p.lugar_despues;
    return '<tr data-z="' + p.zona + '"><td data-l="Lugar" class="num"><b>' + p.lugar_despues + '</b></td><td data-l="Zona">' + esc(p.nombre) + '<span class="sub">zona ' + p.zona + ' · ' + esc(p.alcaldia) + '</span></td>' +
      '<td data-l="Azolvadas" class="num">' + fmt1(p.pct_azolvadas) + ' %<span class="sub">' + p.azolvadas + ' de ' + p.coladeras + '</span></td><td data-l="Antes" class="num">' + p.lugar_antes + '</td>' +
      '<td data-l="Cambio" class="flecha ' + (d > 0 ? 'sube">▲ ' + d : d < 0 ? 'baja">▼ ' + (-d) : '">=') + '</td></tr>'; }).join('');
}
function pintarTormenta() {
  const z = R.zonas.map(p => Object.assign({ at: p.lluvia_mm * p.puntaje_ajustado }, p)).sort((a, b) => b.at - a.at);
  const fuertes = z.filter(p => p.lluvia_mm >= 20);
  cifras('cifrasTor', [['fuerte', fmt(fuertes.length), 'zonas críticas con 20 mm o más'], ['', fmt1(Math.max(...R.zonas.map(p => p.lluvia_mm))) + ' mm', 'lluvia máxima en una zona'], ['', '78', 'pluviómetros (simulados)'], ['', '42', 'cárcamos (simulados)']]);
  $('tablaTor').querySelector('tbody').innerHTML = z.slice(0, 15).map((p, i) => '<tr data-z="' + p.zona + '"><td data-l="#" class="num">' + (i + 1) + '</td><td data-l="Zona">' + esc(p.nombre) + '<span class="sub">zona ' + p.zona + ' · ' + esc(p.alcaldia) + '</span></td>' +
    '<td data-l="Lluvia" class="num">' + fmt1(p.lluvia_mm) + ' mm</td><td data-l="Prioridad" class="num">' + fmt1(p.puntaje_ajustado) + '</td><td data-l="Cárcamo">' + esc(p.carcamo) + '<span class="sub">' + fmt(p.dist_m) + ' m · ' + p.capacidad_l_s + ' l/s · ' + esc(p.estado) + '</span></td></tr>').join('');
}
// clic en una fila: ir a la zona
const limites = {};
function irZona(id) {
  if (!Object.keys(limites).length) C.zon.eachLayer(l => limites[l.feature.properties.id] = l);
  const l = limites[id]; if (!l) return;
  map.flyToBounds(l.getBounds(), { padding: [40, 40], maxZoom: 16, duration: 0.8 });
  map.once('moveend', () => l.openPopup());
  if (window.innerWidth <= 900) $('mapa').scrollIntoView({ behavior: 'smooth' });
}
['tablaCol', 'tablaTor'].forEach(t => $(t).addEventListener('click', e => { const tr = e.target.closest('tr[data-z]'); if (tr) irZona(+tr.dataset.z); }));

function mostrar(v) {
  if (!['datos', 'validacion', 'coladeras', 'tormenta'].includes(v)) v = 'datos';
  VISTA = v; map.closePopup();
  document.querySelectorAll('#pestanas button').forEach(b => b.classList.toggle('activa', b.dataset.p === v));
  document.querySelectorAll('.vista').forEach(s => s.classList.toggle('activa', s.id === 'v-' + v));
  if (!C.zon) return;
  [C.rep, C.pc, C.col, C.plu, C.car].forEach(c => map.removeLayer(c));
  const ley = [];
  ley.push('<b>Zonas críticas (prioridad)</b><i style="background:#a50026"></i>Urgente<br><i style="background:#e6461f"></i>Alta<br><i style="background:#fd8d3c"></i>Media<br><i style="background:#fecc5c"></i>Baja');
  if (v === 'validacion') { C.rep.addTo(map); C.pc.addTo(map); ley.push('<b style="margin-top:6px">Simulado</b><i style="background:#2171b5;border-radius:50%"></i>Reporte 2019–2026<br><i style="background:#111;transform:rotate(45deg) scale(.8)"></i>Punto crítico SGIRPC'); }
  if (v === 'coladeras') { C.col.addTo(map); ley.push('<b style="margin-top:6px">Coladeras (simulado)</b><i style="background:#2f9e44;border-radius:50%"></i>Limpia<br><i style="background:#f08c00;border-radius:50%"></i>Azolvada<br><i style="background:#c92a2a;border-radius:50%"></i>Sin tapa'); }
  if (v === 'tormenta') { C.plu.addTo(map); C.car.addTo(map); ley.push('<b style="margin-top:6px">Tormenta (simulado)</b><i style="background:#08306b;border-radius:50%"></i>40 mm o más<br><i style="background:#2171b5;border-radius:50%"></i>25–40 mm<br><i style="background:#6baed6;border-radius:50%"></i>10–25 mm<br><i style="background:#c6dbef;border-radius:50%"></i>menos de 10 mm<br><i style="background:#5f3dc4"></i>Cárcamo'); }
  $('leyenda').innerHTML = ley.join('<br>');
  if (v === 'tormenta') map.flyTo([19.4, -99.07], 12, { duration: 0.8 });
  try { history.replaceState(null, '', v === 'datos' ? location.pathname : '#' + v); } catch (e) {}
}
$('pestanas').addEventListener('click', e => { const b = e.target.closest('button'); if (b) mostrar(b.dataset.p); });
}
