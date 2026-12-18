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
const C = {}; let R = null, VISTA = 'datos', EZ = [];

Promise.all([J('data/zonas_criticas.geojson'), J('data/alcaldias.geojson'), J('data/demo/resultados_SIMULADOS.json'),
  J('data/demo/reportes_tlaloque_SIMULADO.geojson'), J('data/demo/puntos_criticos_SGIRPC_SIMULADO.geojson'), J('data/demo/coladeras_SIMULADO.geojson'),
  J('data/demo/pluviometros_tormenta_SIMULADO.geojson'), J('data/demo/carcamos_SIMULADO.geojson'), J('data/demo/estaciones_en_zonas.json')])
.then(([zon, alc, res, rep, pc, col, plu, car, estz]) => {
  EZ = estz;
  R = res;
  const porZona = {}; res.zonas.forEach(z => porZona[z.zona] = z);
  C.alc = L.geoJSON(alc, { style: { color: '#14202b', weight: 1, dashArray: '4 3', fill: false }, interactive: false }).addTo(map);
  C.zon = L.geoJSON(zon, { renderer: L.svg(), style: f => ({ color: PRIO[nivel(f.properties.id)], weight: 1, fillColor: PRIO[nivel(f.properties.id)], fillOpacity: 0.55 }),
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
  pintarValidacion(); pintarColaderas(); prepararVivo(plu, zon, car); mostrar(location.hash.slice(1) || 'datos');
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
// ================= Tormenta en vivo (todo simulado) =================
const NIV = [['Sin alerta', '#9aa5ae'], ['Amarilla', '#f6c343'], ['Naranja', '#f08a24'], ['Roja', '#d7301f']];
const nivI = mmh => mmh >= 40 ? 3 : mmh >= 20 ? 2 : mmh >= 10 ? 1 : 0;      // intensidad en un pluviómetro
const nivA = mm => mm >= 40 ? 3 : mm >= 20 ? 2 : mm >= 10 ? 1 : 0;          // acumulado en una zona
const PASOS = 42, MIN = 5;                                                    // 42 lecturas de 5 min = 3.5 h
// Dos celdas de tormenta que cruzan la ciudad (posición inicial y final, pico de intensidad y su momento)
const CELDAS = [{ a: [19.345, -99.24], b: [19.425, -98.97], pico: 62, t: 19, s: 4.0 },
                { a: [19.53, -99.16], b: [19.30, -99.04], pico: 40, t: 27, s: 3.0 }];
let S = null, timer = null;
const kmEntre = (la1, lo1, la2, lo2) => Math.hypot((la1 - la2) * 111.2, (lo1 - lo2) * 111.2 * Math.cos(19.4 * Math.PI / 180));
function semilla(n) { let x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); }
function intensidad(la, lo, t, k) {
  let v = 0;
  CELDAS.forEach(c => { const f = t / PASOS, cl = c.a[0] + (c.b[0] - c.a[0]) * f, co = c.a[1] + (c.b[1] - c.a[1]) * f;
    const amp = c.pico * Math.exp(-(((t - c.t) / 9) ** 2)), d = kmEntre(la, lo, cl, co); v += amp * Math.exp(-(d * d) / (2 * c.s * c.s)); });
  return Math.max(0, v * (0.85 + 0.3 * semilla(k * 97 + t)));
}
function prepararVivo(plu, zon, car) {
  const est = plu.features.map((f, k) => ({ id: f.properties.estacion, la: f.geometry.coordinates[1], lo: f.geometry.coordinates[0], k }));
  const zs = zon.features.map(f => f.properties);
  // pesos de interpolación (IDW) de cada zona a cada pluviómetro, calculados una sola vez
  const W = zs.map(z => { const w = est.map(e => 1 / (kmEntre(z.lat, z.lon, e.la, e.lo) + 0.3) ** 2), t = w.reduce((a, b) => a + b, 0); return w.map(x => x / t); });
  C.vivo = L.layerGroup(est.map(e => { e.m = L.marker([e.la, e.lo], { icon: L.divIcon({ className: 'est-p', html: '<b></b>', iconSize: [12, 12] }) })
    .bindTooltip(() => e.id + ' · ' + (S ? (Math.round(S.int[e.k] * 10) / 10) + ' mm/h · ' + Math.round(S.acu[e.k] * 10) / 10 + ' mm acumulados' : '') + ' (simulado)'); return e.m; }));
  C.radar = L.layerGroup();
  C.tag = L.DomUtil.create('div', 'vivo-tag'); $('mapa').appendChild(C.tag); C.tag.style.display = 'none';
  S0 = { est, zs, W, car };
}
let S0 = null;
function reiniciar() {
  detener();
  S = { t: 0, int: S0.est.map(() => 0), acu: S0.est.map(() => 0), nivE: S0.est.map(() => 0), zAcu: S0.zs.map(() => 0), nivZ: S0.zs.map(() => 0), media: [], alertas: 0 };
  $('feed').innerHTML = '<li class="vacio">Sin alertas todavía. Pulsa Iniciar.</li>';
  $('btnPlay').textContent = '▶ Iniciar'; $('relojSub').textContent = 'Listo para iniciar';
  pintarVivo();
}
function hora(t) { const m = 16 * 60 + t * MIN; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
function alerta(color, texto, ll, zona) {
  const f = $('feed'); if (f.querySelector('.vacio')) f.innerHTML = '';
  const li = document.createElement('li'); li.innerHTML = '<time>' + hora(S.t) + '</time><i style="background:' + color + '"></i><span>' + texto + '</span>';
  li.onclick = () => zona ? irZona(zona) : map.flyTo(ll, 14, { duration: 0.7 });
  f.prepend(li); S.alertas++;
}
function paso() {
  if (S.t >= PASOS) { detener(); $('relojSub').textContent = 'Tormenta terminada'; $('btnPlay').textContent = '▶ Repetir'; return; }
  S.t++;
  S0.est.forEach(e => { const v = intensidad(e.la, e.lo, S.t, e.k); S.int[e.k] = v; S.acu[e.k] += v * MIN / 60;
    const n = nivI(v); if (n > S.nivE[e.k] && n >= 2) alerta(NIV[n][1], '<b>' + e.id + '</b>: ' + Math.round(v) + ' mm/h · alerta ' + NIV[n][0].toLowerCase() + ' de intensidad', [e.la, e.lo]);
    S.nivE[e.k] = n; });
  S.media.push(S.int.reduce((a, b) => a + b, 0) / S.int.length);
  S0.zs.forEach((z, i) => { S.zAcu[i] = S0.W[i].reduce((a, w, k) => a + w * S.acu[k], 0); const n = nivA(S.zAcu[i]);
    if (n > S.nivZ[i] && n >= 2) {
      const ests = EZ.filter(x => x.zona === z.id), txt = ests.length ? ' · afecta ' + ests.slice(0, 3).map(x => esc(x.nombre) + ' (' + esc(x.sistema) + ')').join(', ') + (ests.length > 3 ? ' y ' + (ests.length - 3) + ' más' : '') : '';
      alerta(NIV[n][1], '<b>Zona ' + z.id + ' · ' + esc(z.nombre) + '</b> en alerta ' + NIV[n][0].toLowerCase() + ': ' + Math.round(S.zAcu[i]) + ' mm' + txt, null, z.id);
    }
    S.nivZ[i] = n; });
  pintarVivo();
}
function pintarVivo() {
  if (!S) return;
  $('reloj').textContent = hora(S.t); $('barraT').style.width = (100 * S.t / PASOS) + '%';
  // pluviómetros
  S0.est.forEach(e => { const el = e.m.getElement(); if (!el) return; const n = nivI(S.int[e.k]), b = el.querySelector('b');
    [0, 1, 2, 3].forEach(q => el.classList.toggle('a' + q, q === n));
    b.style.background = n ? NIV[n][1] : (S.int[e.k] > 2 ? '#74a9cf' : '#c9d1d7'); b.style.color = NIV[n][1]; b.style.transform = 'scale(' + (1 + Math.min(S.int[e.k], 70) / 45) + ')'; });
  // radar: núcleos de las celdas de tormenta
  C.radar.clearLayers();
  CELDAS.forEach(c => { const f = S.t / PASOS, amp = c.pico * Math.exp(-(((S.t - c.t) / 9) ** 2)); if (amp < 3 || S.t === 0) return;
    const ll = [c.a[0] + (c.b[0] - c.a[0]) * f, c.a[1] + (c.b[1] - c.a[1]) * f];
    [[2.6, '#4dabf7', .10], [1.7, '#1c7ed6', .14], [1, '#5f3dc4', .18], [.5, '#c2255c', .22]].forEach(([m, col, op]) => {
      if (amp > 12 / m) C.radar.addLayer(L.circle(ll, { radius: c.s * 1000 * m, stroke: false, fillColor: col, fillOpacity: op * Math.min(1, amp / 40), interactive: false }));
    }); });
  // zonas por nivel de alerta
  const porId = {}; S0.zs.forEach((z, i) => porId[z.id] = i);
  C.zon.eachLayer(l => { const i = porId[l.feature.properties.id], n = S.nivZ[i];
    l.setStyle(n ? { color: NIV[n][1], weight: 2, fillColor: NIV[n][1], fillOpacity: 0.75 } : { color: '#8a96a0', weight: 1, fillColor: '#8a96a0', fillOpacity: 0.25 });
    const el = l.getElement(); if (el) el.classList.toggle('zona-roja', n === 3); });
  // cifras
  const zR = S.nivZ.filter(n => n === 3).length, zN = S.nivZ.filter(n => n >= 2).length, eA = S.nivE.filter(n => n >= 2).length;
  const zonasAlerta = S0.zs.filter((z, i) => S.nivZ[i] >= 2), pers = zonasAlerta.reduce((a, z) => a + z.pob, 0), estT = EZ.filter(x => zonasAlerta.some(z => z.id === x.zona)).length;
  cifras('cifrasVivo', [['fuerte', eA + ' / 78', 'pluviómetros en alerta naranja o roja'], ['fuerte', zN, 'zonas críticas en alerta (' + zR + ' roja)'], ['', fmt(pers), 'personas en esas zonas (est.)'], ['', estT, 'estaciones de transporte afectadas'],
    ['', fmt1(Math.max(0, ...S.acu)) + ' mm', 'máximo acumulado en un pluviómetro'], ['', S.alertas, 'alertas emitidas']]);
  C.tag.innerHTML = '<span>' + hora(S.t) + '</span>' + eA + ' pluviómetros y ' + zN + ' zonas en alerta';
  // hietograma
  const hs = S.media, W = 600, H = 110, max = 30, bw = W / PASOS;
  $('hieto').innerHTML = '<line x1="0" y1="' + (H - 0.5) + '" x2="' + W + '" y2="' + (H - 0.5) + '" stroke="#ccd3d9"/>' + hs.map((v, i) => { const h = Math.min(H - 14, (H - 14) * v / max);
    return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (H - h).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + (v >= 10 ? '#f08a24' : '#74a9cf') + '"/>'; }).join('') +
    '<text x="4" y="12" font-size="11" fill="#56636f">' + (hs.length ? fmt1(hs[hs.length - 1]) + ' mm/h ahora' : '16:00 – 19:30') + '</text>';
  // ranking de zonas
  const rk = S0.zs.map((z, i) => ({ z, acu: S.zAcu[i], n: S.nivZ[i], car: (R.zonas.find(x => x.zona === z.id) || {}) })).filter(x => x.acu > 0.5).sort((a, b) => b.n - a.n || b.acu * b.z.puntaje - a.acu * a.z.puntaje).slice(0, 12);
  $('tablaTor').querySelector('tbody').innerHTML = rk.map((x, i) => '<tr data-z="' + x.z.id + '"><td data-l="#" class="num">' + (i + 1) + '</td><td data-l="Zona">' + esc(x.z.nombre) + '<span class="sub">zona ' + x.z.id + ' · ' + esc(x.z.alcaldia) + '</span></td>' +
    '<td data-l="Acumulado" class="num">' + fmt1(x.acu) + ' mm</td><td data-l="Nivel"><span class="chip" style="background:' + NIV[x.n][1] + '">' + NIV[x.n][0] + '</span></td>' +
    '<td data-l="Cárcamo">' + esc(x.car.carcamo || '—') + '<span class="sub">' + (x.car.dist_m != null ? fmt(x.car.dist_m) + ' m · ' + x.car.capacidad_l_s + ' l/s' : '') + '</span></td></tr>').join('') || '<tr><td colspan="5" class="sub">Aún no llueve sobre las zonas críticas.</td></tr>';
}
function iniciar() { if (!S || S.t >= PASOS) reiniciar(); $('btnPlay').textContent = '❚❚ Pausa'; $('relojSub').textContent = 'Lecturas cada 5 min'; timer = setInterval(paso, +$('selVel').value); }
function detener() { clearInterval(timer); timer = null; if ($('btnPlay')) $('btnPlay').textContent = '▶ Continuar'; }
$('btnPlay').addEventListener('click', () => timer ? (detener(), $('relojSub').textContent = 'En pausa') : iniciar());
$('btnReset').addEventListener('click', reiniciar);
$('selVel').addEventListener('change', () => { if (timer) { clearInterval(timer); timer = setInterval(paso, +$('selVel').value); } });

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
  [C.rep, C.pc, C.col, C.plu, C.car, C.vivo, C.radar].forEach(c => c && map.removeLayer(c));
  if (v !== 'tormenta') { detener(); C.tag.style.display = 'none'; C.zon.setStyle(f => ({ color: PRIO[nivel(f.properties.id)], weight: 1, fillColor: PRIO[nivel(f.properties.id)], fillOpacity: 0.55 })); C.zon.eachLayer(l => l.getElement() && l.getElement().classList.remove('zona-roja')); }
  const ley = [];
  ley.push('<b>Zonas críticas (prioridad)</b><i style="background:#a50026"></i>Urgente<br><i style="background:#e6461f"></i>Alta<br><i style="background:#fd8d3c"></i>Media<br><i style="background:#fecc5c"></i>Baja');
  if (v === 'validacion') { C.rep.addTo(map); C.pc.addTo(map); ley.push('<b style="margin-top:6px">Simulado</b><i style="background:#2171b5;border-radius:50%"></i>Reporte 2019–2026<br><i style="background:#111;transform:rotate(45deg) scale(.8)"></i>Punto crítico SGIRPC'); }
  if (v === 'coladeras') { C.col.addTo(map); ley.push('<b style="margin-top:6px">Coladeras (simulado)</b><i style="background:#2f9e44;border-radius:50%"></i>Limpia<br><i style="background:#f08c00;border-radius:50%"></i>Azolvada<br><i style="background:#c92a2a;border-radius:50%"></i>Sin tapa'); }
  if (v === 'tormenta') { C.radar.addTo(map); C.vivo.addTo(map); C.car.addTo(map); C.tag.style.display = 'block'; if (!S) reiniciar(); else pintarVivo();
    ley.length = 0; ley.push('<b>Alerta (ejemplo)</b><i style="background:#d7301f"></i>Roja<br><i style="background:#f08a24"></i>Naranja<br><i style="background:#f6c343"></i>Amarilla<br><i style="background:#8a96a0"></i>Zona crítica sin alerta<br><b style="margin-top:6px">Simulado</b><i style="background:#74a9cf;border-radius:50%"></i>Pluviómetro<br><i style="background:#5f3dc4;opacity:.5;border-radius:50%"></i>Núcleo de tormenta<br><i style="background:#5f3dc4"></i>Cárcamo'); }
  $('leyenda').innerHTML = ley.join('<br>');
  if (v === 'tormenta') map.flyTo([19.39, -99.11], window.innerWidth > 900 ? 12 : 11, { duration: 0.8 });
  try { history.replaceState(null, '', v === 'datos' ? location.pathname : '#' + v); } catch (e) {}
}
$('pestanas').addEventListener('click', e => { const b = e.target.closest('button'); if (b) mostrar(b.dataset.p); });
}
