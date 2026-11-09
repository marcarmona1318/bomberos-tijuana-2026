(async function () {
'use strict';
const $ = (id) => document.getElementById(id);
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const MES3 = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const DIAS_C = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
const ORD_D = [1,2,3,4,5,6,0];
const BLOQUES = [{k:'B1',l:'09–15 h'},{k:'B2',l:'15–21 h'},{k:'B3',l:'21–03 h'},{k:'B4',l:'03–09 h'}];
const FUEGO = ['#f2a900','#e8590c','#c8102e','#7a1224'];
const CATCOL = ['#c8102e','#e8590c','#f2a900','#2f6f9f','#5b8c5a','#8a5a9e','#8c6d4f','#d96c8a','#6f7a86'];
const fmt = d3.format(','), fmt1 = d3.format(',.1f'), pct = d3.format('.1%');
const mayus = (s) => s.replace(/^./, (c) => c.toUpperCase());
const capsClase = (s) => mayus(s.toLowerCase());
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const dia = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return d.getUTCDate() + ' ' + MES3[d.getUTCMonth()]; };
const diaLargo = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return DIAS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MES3[d.getUTCMonth()]; };
const nomEst = (s) => !s ? 'Todas las estaciones' : s === 'CENTRAL' ? 'Central' : 'Estación ' + s.replace(/\D/g, '');
const numEst = (s) => s === 'CENTRAL' ? 0 : Number(s.replace(/\D/g, '')) || 99;
const ramp = (t) => d3.interpolateRgb('#ffffff', d3.interpolateYlOrRd(0.2 + 0.8 * t))(Math.min(1, 0.12 + 0.88 * t));
const top = (rows, f) => d3.rollups(rows, (v) => v.length, f).sort((a, b) => b[1] - a[1]);
const esFin = (r) => r.dow === 0 || r.dow === 6;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

// ---------- estado (se guarda en la URL para compartir una vista)
const KEYS = ['turno','bloque','categoria','clase','estacion','mes','vista','escala','medida','q'];
const S = { turno:'', bloque:'', categoria:'', clase:'', estacion:'', mes:'', vista:'panorama', escala:'guardia', medida:'total', q:'', ntxt:15, vis:false, bounds:null, base:'claro',
  capas:{ calor:true, puntos:false, coropleta:false, est:true, zonas:false, col:false, prin:false, av:false }, heatR:16, heatI:6 };
{ const h = new URLSearchParams(location.hash.slice(1)); for (const k of KEYS) if (h.has(k)) S[k] = h.get(k); }
const guardarHash = () => { const p = new URLSearchParams(); for (const k of KEYS) if (S[k] && !(k === 'vista' && S[k] === 'panorama') && !(k === 'escala' && S[k] === 'guardia') && !(k === 'medida' && S[k] === 'total')) p.set(k, S[k]); history.replaceState(null, '', '#' + p.toString()); };

// ---------- datos
$('v-panorama').insertAdjacentHTML('afterbegin', '');
const cargando = el('div', 'cargando', 'Cargando datos…'); document.querySelector('.wrap').insertBefore(cargando, document.querySelector('.tabs'));
const [sv, un, cg, es, colonias, calles] = await Promise.all([d3.csv('data/servicios.csv'), d3.csv('data/unidades.csv'), d3.csv('data/catalogo.csv'), d3.csv('data/estaciones.csv'), d3.json('data/colonias.json'), d3.json('data/calles.json')]);
let tx = []; try { tx = await d3.csv('data/textos.csv'); } catch (e) { tx = []; }
cargando.remove();

const catDe = new Map(cg.map((c) => [c.clase, c.categoria]));
const CATS = [...new Set(cg.map((c) => c.categoria))];
const bloqueDe = (h) => h >= 9 && h < 15 ? 'B1' : h >= 15 && h < 21 ? 'B2' : (h >= 21 || h < 3) ? 'B3' : 'B4';
const guardiaDe = (fecha, h) => { const d = new Date(fecha + 'T00:00:00Z'); if (h < 9) d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const R = sv.map((r) => {
  const f = r.fecha.slice(0, 10), h = Number(r.hora.slice(0, 2)), g = guardiaDe(f, h);
  return { guardia:g, mes:g.slice(0, 7), bloque:bloqueDe(h), turno:r.turno, estacion:r.estacion, clase:r.clase, categoria:catDe.get(r.clase) || 'Sin categoría',
    fecha:f, hora:r.hora.slice(0, 5), dow:new Date(f + 'T00:00:00Z').getUTCDay(), colonia:r.colonia || 'Sin colonia',
    lat:r.lat === '' ? null : +r.lat, lon:r.lon === '' ? null : +r.lon, lesionados:+r.lesionados || 0, defunciones:+r.defunciones || 0, dist_km:r.dist_km === '' ? null : +r.dist_km, ci:-1, zn:-1 };
});
const turnoDe = new Map();
{ const c = new Map(); for (const r of R) { const m = c.get(r.guardia) || new Map(); m.set(r.turno, (m.get(r.turno) || 0) + 1); c.set(r.guardia, m); }
  for (const [g, m] of c) turnoDe.set(g, [...m].sort((a, b) => b[1] - a[1])[0][0]); }
const U = un.map((u) => {
  const s = new Date(u.salida + ':00Z'), a = new Date(u.arribo + ':00Z'), h = s.getUTCHours();
  const d = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())); if (h < 9) d.setUTCDate(d.getUTCDate() - 1);
  const g = d.toISOString().slice(0, 10), min = (a - s) / 60000;
  return { guardia:g, mes:g.slice(0, 7), bloque:bloqueDe(h), turno:turnoDe.get(g) || '', estacion:u.estacion, clase:u.clase, categoria:catDe.get(u.clase) || 'Sin categoría', llegada_min:min >= 0 && min <= 90 ? min : null };
});
const T = tx.map((r) => { const f = r.fecha.slice(0, 10), h = Number(r.hora.slice(0, 2)), g = guardiaDe(f, h);
  return { guardia:g, mes:g.slice(0, 7), bloque:bloqueDe(h), turno:r.turno, estacion:r.estacion, clase:r.clase, categoria:catDe.get(r.clase) || 'Sin categoría', fecha:f, hora:r.hora.slice(0, 5), colonia:r.colonia, texto:r.texto }; });
$('e-textos-card').hidden = !T.length;

const EST = es.filter((r) => r.estacion !== 'ESTACION 1').map((r) => ({ ...r, lat:+r.lat, lon:+r.lon }));
const ESTNOM = [...new Set(R.map((r) => r.estacion))].sort((a, b) => numEst(a) - numEst(b));
const feats = colonias.features;
feats.forEach((f) => { if (d3.geoArea(f) > 2 * Math.PI) f.geometry.coordinates.forEach((poly) => poly.forEach((r) => r.reverse())); f._b = d3.geoBounds(f); });
// estación más cercana a cada punto
for (const r of R) { if (r.lat == null) continue; let best = 1e9, bi = -1; const c = Math.cos(r.lat * Math.PI / 180);
  for (let i = 0; i < EST.length; i++) { const dx = (r.lon - EST[i].lon) * c, dy = r.lat - EST[i].lat, d = dx * dx + dy * dy; if (d < best) { best = d; bi = i; } } r.zn = bi; }
setTimeout(() => { // colonia de cada punto (una sola vez)
  for (const r of R) { if (r.lat == null) continue;
    for (let i = 0; i < feats.length; i++) { const b = feats[i]._b;
      if (r.lon >= b[0][0] && r.lon <= b[1][0] && r.lat >= b[0][1] && r.lat <= b[1][1] && d3.geoContains(feats[i], [r.lon, r.lat])) { r.ci = i; break; } } }
  asignado = true; programarMapa();
}, 50);
let asignado = false;

// ---------- filtros
function filtrar(skip = [], src = R) {
  const on = (k) => !skip.includes(k) && S[k];
  const b = S.vis && S.bounds && !skip.includes('vis') ? S.bounds : null;
  return src.filter((r) => (!on('turno') || r.turno === S.turno) && (!on('bloque') || r.bloque === S.bloque) && (!on('categoria') || r.categoria === S.categoria) &&
    (!on('clase') || r.clase === S.clase) && (!on('estacion') || r.estacion === S.estacion) && (!on('mes') || r.mes === S.mes) &&
    (!b || !('lat' in r) || (r.lat != null && r.lat >= b.s && r.lat <= b.n && r.lon >= b.w && r.lon <= b.e)));
}
function guardias() { const s = new Set(); for (const r of R) if ((!S.turno || r.turno === S.turno) && (!S.mes || r.mes === S.mes)) s.add(r.guardia); return s; }
let finCache = null;
const finEsperado = () => { if (finCache == null) { const a = d3.min(R, (r) => r.fecha), b = d3.max(R, (r) => r.fecha); let t = 0, w = 0;
  for (const d of d3.utcDays(new Date(a + 'T00:00:00Z'), d3.utcDay.offset(new Date(b + 'T00:00:00Z'), 1))) { t++; if (d.getUTCDay() === 0 || d.getUTCDay() === 6) w++; } finCache = t ? w / t : 2 / 7; } return finCache; };

function set(o) {
  Object.assign(S, o);
  if ('categoria' in o && !('clase' in o)) { const c = S.clase; if (c && S.categoria && catDe.get(c) !== S.categoria) S.clase = ''; }
  guardarHash(); render();
}

// ---------- tooltip
const tipEl = el('div', 'tip'); tipEl.hidden = true; tipEl.style.position = 'fixed'; document.body.appendChild(tipEl);
function showTip(ev, head, lines) {
  tipEl.replaceChildren(); const h = el('div', 'h', head); tipEl.appendChild(h); for (const l of lines) tipEl.appendChild(el('div', null, l));
  tipEl.hidden = false; const w = tipEl.offsetWidth, hh = tipEl.offsetHeight;
  tipEl.style.left = Math.max(4, Math.min(innerWidth - w - 4, ev.clientX + 12)) + 'px'; tipEl.style.top = (ev.clientY - hh - 12 < 4 ? ev.clientY + 16 : ev.clientY - hh - 12) + 'px';
}
const hideTip = () => { tipEl.hidden = true; };

// ---------- controles
const llenarSel = (sel, ops, val) => { sel.replaceChildren(...ops.map(([v, l]) => new Option(l, v))); sel.value = val || ''; };
['turno','bloque'].forEach((k) => $('f-' + k).addEventListener('change', (e) => set({ [k]: e.target.value })));
$('f-categoria').addEventListener('change', (e) => set({ categoria: e.target.value, clase: '' }));
$('f-clase').addEventListener('change', (e) => set({ clase: e.target.value }));
$('f-estacion').addEventListener('change', (e) => set({ estacion: e.target.value }));
$('f-mes').addEventListener('change', (e) => set({ mes: e.target.value }));
$('f-reset').addEventListener('click', () => set({ turno:'', bloque:'', categoria:'', clase:'', estacion:'', mes:'', q:'', ntxt:15 }));
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => set({ vista: b.dataset.vista })));
document.querySelectorAll('[data-escala]').forEach((b) => b.addEventListener('click', () => set({ escala: b.dataset.escala })));
document.querySelectorAll('[data-medida]').forEach((b) => b.addEventListener('click', () => set({ medida: b.dataset.medida })));
let qT; $('f-q').addEventListener('input', (e) => { clearTimeout(qT); qT = setTimeout(() => set({ q: e.target.value.trim(), ntxt: 15 }), 300); });
llenarSel($('f-categoria'), [['', 'Todas'], ...CATS.map((k) => [k, k])], S.categoria);
llenarSel($('f-estacion'), [['', 'Todas'], ...ESTNOM.map((k) => [k, nomEst(k)])], S.estacion);
llenarSel($('f-mes'), [['', 'Todo el año'], ...[...new Set(R.map((r) => r.mes))].sort().map((k) => [k, mayus(MESES[Number(k.slice(5)) - 1]) + ' ' + k.slice(0, 4)])], S.mes);

function syncControles() {
  for (const k of ['turno','bloque','categoria','estacion','mes']) $('f-' + k).value = S[k] || '';
  const base = filtrar(['clase', 'categoria', 'vis']).filter((r) => !S.categoria || r.categoria === S.categoria);
  const c = top(base, (r) => r.clase);
  llenarSel($('f-clase'), [['', S.categoria ? 'Todas las de la categoría' : 'Todos los tipos'], ...c.map(([k, n]) => [k, k + ' (' + fmt(n) + ')'])], S.clase);
  document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vista === S.vista)));
  document.querySelectorAll('[data-escala]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.escala === S.escala)));
  document.querySelectorAll('[data-medida]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.medida === S.medida)));
  if (document.activeElement !== $('f-q')) $('f-q').value = S.q || '';
  $('v-panorama').hidden = S.vista !== 'panorama'; $('v-estacion').hidden = S.vista !== 'estacion';
}

// ---------- encabezado y KPIs
function renderKpis(rows) {
  const gs = guardias(), ds = [...gs].sort();
  const bl = BLOQUES.map((b) => ({ ...b, n: rows.filter((r) => r.bloque === b.k).length })), pico = d3.greatest(bl, (b) => b.n);
  $('k-total').textContent = fmt(rows.length);
  $('k-desde').textContent = ds.length ? dia(ds[0]) : '—'; $('k-hasta').textContent = ds.length ? dia(ds[ds.length - 1]) : '—';
  $('k-pico').textContent = rows.length ? pico.l : '—'; $('k-picopct').textContent = rows.length ? pct(pico.n / rows.length) : '—';
  $('kp-total').textContent = fmt(rows.length); $('kp-prom').textContent = gs.size ? fmt1(rows.length / gs.size) : '—';
  $('kp-les').textContent = fmt(d3.sum(rows, (r) => r.lesionados)); $('kp-lesserv').textContent = fmt(rows.filter((r) => r.lesionados > 0).length);
  $('kp-def').textContent = fmt(d3.sum(rows, (r) => r.defunciones)); $('kp-defserv').textContent = fmt(rows.filter((r) => r.defunciones > 0).length);
  const d = rows.map((r) => r.dist_km).filter((v) => v != null);
  $('kp-dist').textContent = d.length ? d3.format('.1f')(d3.median(d)) + ' km' : '—'; $('kp-dist5').textContent = d.length ? pct(d.filter((x) => x > 5).length / d.length) : '—';
  const l = filtrar([], U).map((r) => r.llegada_min).filter((v) => v != null);
  $('kp-llegada').textContent = l.length ? d3.format('.0f')(d3.median(l)) + ' min' : '—'; $('kp-llegada10').textContent = l.length ? pct(l.filter((x) => x <= 10).length / l.length) : '—';
  const last = d3.max(R, (r) => r.fecha + ' ' + r.hora); $('k-ultimo').textContent = dia(last.slice(0, 10)) + ' a las ' + last.slice(11);
}

// ---------- filas de ranking
function fila(cont, o) {
  const b = el('button', 'row' + (o.on ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(!!o.on));
  const nm = el('span', 'nm'); const tx2 = el('span', o.cat ? 'cat' : '', o.name); tx2.title = o.name;
  const bar = el('span', 'bar'), f = el('i'); f.style.width = (o.frac * 100).toFixed(1) + '%'; f.style.background = o.color; bar.appendChild(f); nm.append(tx2, bar);
  b.append(nm, el('span', 'n', o.n), el('span', 's', o.sub)); b.addEventListener('click', o.onClick); cont.appendChild(b);
}

// ---------- evolución
const lunes = (iso) => d3.utcMonday.floor(new Date(iso + 'T00:00:00Z')).toISOString().slice(0, 10);
const periodo = { semana: lunes, mes: (i) => i.slice(0, 7), trimestre: (i) => i.slice(0, 4) + '-T' + (Math.floor((Number(i.slice(5, 7)) - 1) / 3) + 1) };
const etq = { semana: (k) => dia(k), mes: (k) => MES3[Number(k.slice(5)) - 1], trimestre: (k) => k.slice(5) + ' ' + k.slice(0, 4) };
const etqL = { semana: (k) => 'Semana del ' + dia(k), mes: (k) => MESES[Number(k.slice(5)) - 1] + ' ' + k.slice(0, 4), trimestre: (k) => 'Trimestre ' + k.slice(6) + ' de ' + k.slice(0, 4) };
function renderEvo(rows) {
  const box = $('c-evo'); box.replaceChildren();
  const gs = guardias(), dias = [...gs].sort(); if (!dias.length) return;
  const w = Math.max(280, box.clientWidth), svg = d3.select(box).append('svg').attr('width', '100%');
  $('lg-evo').replaceChildren(...BLOQUES.map((b, i) => { const s = el('span'); const ic = el('i'); ic.style.background = FUEGO[i]; s.append(ic, b.l); return s; }), el('span', 'note', S.escala === 'guardia' ? 'Cada celda es un bloque de 6 horas; el color indica cuántos servicios hubo.' : 'Barras apiladas por bloque de la guardia.'));
  if (S.escala === 'guardia') {
    const todos = d3.utcDays(new Date(dias[0] + 'T00:00:00Z'), d3.utcDay.offset(new Date(dias[dias.length - 1] + 'T00:00:00Z'), 1)).map((d) => d.toISOString().slice(0, 10));
    const c = d3.rollup(rows, (v) => v.length, (r) => r.guardia, (r) => r.bloque);
    const m = { l: 56, r: 8, t: 6, b: 24 }, cell = 30, h = m.t + cell * 4 + m.b;
    svg.attr('viewBox', `0 0 ${w} ${h}`).attr('height', h);
    const x = d3.scaleBand(todos, [m.l, w - m.r]).paddingInner(todos.length > 120 ? 0 : 0.08), y = d3.scaleBand(BLOQUES.map((b) => b.k), [m.t, m.t + cell * 4]).paddingInner(0.12);
    const max = d3.max(todos, (d) => d3.max(BLOQUES, (b) => (c.get(d) || new Map()).get(b.k) || 0)) || 1, cells = [];
    for (const d of todos) for (const b of BLOQUES) cells.push({ d, b, n: (c.get(d) || new Map()).get(b.k) || 0, on: gs.has(d) });
    svg.append('g').selectAll('rect').data(cells).join('rect').attr('x', (q) => x(q.d)).attr('y', (q) => y(q.b.k)).attr('width', Math.max(0.6, x.bandwidth())).attr('height', y.bandwidth())
      .attr('fill', (q) => q.on ? ramp(q.n / max) : '#f4ece5')
      .on('mousemove', (ev, q) => showTip(ev, 'Guardia del ' + diaLargo(q.d) + ' · ' + q.b.l, [q.on ? fmt(q.n) + ' servicios' : 'Sin guardia de este turno'])).on('mouseleave', hideTip);
    svg.append('g').selectAll('text').data(BLOQUES).join('text').attr('x', m.l - 8).attr('y', (b) => y(b.k) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((b) => b.l);
    let last = -1e9; const ticks = todos.filter((d, i) => (i === 0 || d.slice(8) === '01') && (x(d) - last >= 34 ? (last = x(d), true) : false));
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', (d) => x(d)).attr('y', h - 6).text((d) => MES3[Number(d.slice(5, 7)) - 1]);
    return;
  }
  const f = periodo[S.escala], keys = [...new Set(dias.map(f))].sort(), gper = d3.rollup(dias, (v) => v.length, f);
  const c = d3.rollup(rows, (v) => v.length, (r) => f(r.guardia), (r) => r.bloque), prom = S.medida === 'promedio';
  const data = keys.map((k) => { const o = { k, g: gper.get(k) || 0 }; for (const b of BLOQUES) { const n = (c.get(k) || new Map()).get(b.k) || 0; o[b.k] = prom ? (o.g ? n / o.g : 0) : n; } o.total = d3.sum(BLOQUES, (b) => o[b.k]); return o; });
  const series = d3.stack().keys(BLOQUES.map((b) => b.k))(data), h = 260, m = { l: 44, r: 8, t: 10, b: 26 };
  svg.attr('viewBox', `0 0 ${w} ${h}`).attr('height', h);
  const x = d3.scaleBand(keys, [m.l, w - m.r]).padding(keys.length > 30 ? 0.15 : 0.3), y = d3.scaleLinear([0, d3.max(data, (d) => d.total) || 1], [h - m.b, m.t]).nice(), fy = prom ? fmt1 : fmt;
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(w - m.l - m.r)).tickFormat(prom ? d3.format(',.0f') : d3.format('~s'))).call((g) => g.select('.domain').remove()).call((g) => g.selectAll('.tick line').attr('stroke', '#eee3da')).call((g) => g.selectAll('text').attr('fill', '#6f5f5a'));
  const bw = Math.min(32, x.bandwidth()), off = (x.bandwidth() - bw) / 2;
  svg.append('g').selectAll('g').data(series).join('g').attr('fill', (s, i) => FUEGO[i]).selectAll('rect').data((s) => s.map((d) => ({ d, key: s.key }))).join('rect')
    .attr('x', (q) => x(q.d.data.k) + off).attr('width', bw).attr('y', (q) => y(q.d[1])).attr('height', (q) => Math.max(0, y(q.d[0]) - y(q.d[1])));
  svg.append('g').selectAll('rect').data(data).join('rect').attr('x', (d) => x(d.k)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', h - m.b - m.t).attr('fill', 'transparent')
    .on('mousemove', (ev, d) => showTip(ev, etqL[S.escala](d.k) + ' · ' + fmt(d.g) + ' guardias', [...BLOQUES.slice().reverse().map((b) => b.l + ': ' + fy(d[b.k])), 'Total: ' + fy(d.total)])).on('mouseleave', hideTip);
  const lab = svg.append('g'); let lastX = -1e9;
  for (const k of keys) { const cx = x(k) + x.bandwidth() / 2, t = lab.append('text').attr('x', cx).attr('y', h - 8).attr('text-anchor', 'middle').text(etq[S.escala](k)), half = t.node().getComputedTextLength() / 2; if (cx - half < lastX + 6 || cx + half > w) t.remove(); else lastX = cx + half; }
}

// ---------- patrón semanal
function renderPatron(rows) {
  const box = $('c-patron'); box.replaceChildren(); const gs = guardias();
  const wd = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay(), ng = d3.rollup([...gs], (v) => v.length, wd), c = d3.rollup(rows, (v) => v.length, (r) => wd(r.guardia), (r) => r.bloque), cells = [];
  for (const d of ORD_D) for (const b of BLOQUES) { const n = (c.get(d) || new Map()).get(b.k) || 0, g = ng.get(d) || 0; cells.push({ d, b, n, g, v: g ? n / g : 0 }); }
  const w = Math.max(280, box.clientWidth), m = { l: 76, r: 4, t: 22, b: 4 }, rh = 32, h = m.t + rh * 7 + m.b;
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${w} ${h}`).attr('height', h);
  const x = d3.scaleBand(BLOQUES.map((b) => b.k), [m.l, w - m.r]).paddingInner(0.06), y = d3.scaleBand(ORD_D, [m.t, m.t + rh * 7]).paddingInner(0.08), max = d3.max(cells, (q) => q.v) || 1;
  const g = svg.append('g').selectAll('g').data(cells).join('g').on('mousemove', (ev, q) => showTip(ev, 'Guardias que empiezan en ' + DIAS[q.d] + ' · ' + q.b.l, [fmt1(q.v) + ' servicios por guardia', fmt(q.n) + ' servicios en ' + fmt(q.g) + ' guardias'])).on('mouseleave', hideTip);
  g.append('rect').attr('x', (q) => x(q.b.k)).attr('y', (q) => y(q.d)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 3).attr('fill', (q) => ramp(q.v / max));
  g.append('text').attr('x', (q) => x(q.b.k) + x.bandwidth() / 2).attr('y', (q) => y(q.d) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'middle').style('fill', (q) => q.v / max > 0.6 ? '#3a0d00' : '#2a1a17').text((q) => fmt1(q.v));
  svg.append('g').selectAll('text').data(ORD_D).join('text').attr('x', m.l - 8).attr('y', (d) => y(d) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => mayus(DIAS[d]));
  svg.append('g').selectAll('text').data(BLOQUES).join('text').attr('x', (b) => x(b.k) + x.bandwidth() / 2).attr('y', 14).attr('text-anchor', 'middle').text((b) => b.l);
}

// ---------- rankings
function renderTipos() {
  const box = $('r-tipos'); box.replaceChildren(); const rows = filtrar(S.categoria ? ['clase'] : ['clase', 'categoria']);
  if (!S.categoria) {
    const c = d3.rollup(rows, (v) => v.length, (r) => r.categoria), lista = CATS.map((k, i) => [k, c.get(k) || 0, i]).sort((a, b) => b[1] - a[1]), max = d3.max(lista, (d) => d[1]) || 1;
    for (const [k, n, i] of lista) fila(box, { name: k, n: fmt(n), sub: rows.length ? pct(n / rows.length) : '—', frac: n / max, color: CATCOL[i % CATCOL.length], cat: true, onClick: () => set({ categoria: k, clase: '' }) });
    return;
  }
  const back = el('button', 'row back', '← Todas las categorías · ' + S.categoria); back.type = 'button'; back.addEventListener('click', () => set({ categoria: '', clase: '' })); box.appendChild(back);
  const c = top(rows, (r) => r.clase), max = c.length ? c[0][1] : 1;
  for (const [k, n] of c) fila(box, { name: k, n: fmt(n), sub: pct(n / rows.length), frac: n / max, on: S.clase === k, color: S.clase === k ? '#c8102e' : '#b9a79e', onClick: () => set({ clase: S.clase === k ? '' : k }) });
}
function renderEstRank() {
  const box = $('r-est'); box.replaceChildren(); const rows = filtrar(['estacion']), gs = guardias(), c = top(rows, (r) => r.estacion), max = c.length ? c[0][1] : 1;
  for (const [k, n] of c) fila(box, { name: nomEst(k), n: fmt(n), sub: gs.size ? fmt1(n / gs.size) : '—', frac: n / max, on: S.estacion === k, color: S.estacion === k ? '#c8102e' : '#b9a79e', onClick: () => set({ estacion: S.estacion === k ? '' : k }) });
}

// ---------- vista por estación
function renderEstacion(rows) {
  const chips = $('e-chips'); chips.replaceChildren();
  for (const [v, l] of [['', 'Todas'], ...ESTNOM.map((k) => [k, nomEst(k)])]) { const b = el('button', 'chip', l); b.type = 'button'; b.setAttribute('aria-pressed', String(S.estacion === v)); b.addEventListener('click', () => set({ estacion: v })); chips.appendChild(b); }
  // ficha
  const fi = $('e-ficha'); fi.replaceChildren(); fi.appendChild(el('h2', null, nomEst(S.estacion)));
  const info = S.estacion ? es.find((r) => r.estacion === S.estacion) : null;
  fi.appendChild(el('p', 'note', !S.estacion ? 'Suma de las 19 estaciones con los filtros elegidos.' : [info ? info.colonia : '', S.estacion === 'ESTACION 1' ? 'opera desde la Central' : '', ['ESTACION 9', 'ESTACION 16'].includes(S.estacion) ? 'ubicación aproximada' : ''].filter(Boolean).join(' · ')));
  const todo = filtrar(['estacion']), gs = guardias(), desc = el('p', 'desc');
  if (!rows.length) desc.textContent = 'No hay servicios con los filtros elegidos.';
  else {
    const cat = top(rows, (r) => r.categoria)[0], cla = top(rows, (r) => r.clase)[0], col = top(rows.filter((r) => r.colonia !== 'Sin colonia'), (r) => r.colonia)[0], dd = top(rows, (r) => r.dow)[0], bq = top(rows, (r) => r.bloque)[0];
    const fin = rows.filter(esFin).length / rows.length, esp = finEsperado(), bl = BLOQUES.find((b) => b.k === bq[0]).l;
    const add = (t, bold) => { if (bold) desc.appendChild(el('b', null, t)); else desc.appendChild(document.createTextNode(t)); };
    add(nomEst(S.estacion) + ' atendió '); add(fmt(rows.length), 1); add(' servicios (' + pct(rows.length / (todo.length || 1)) + ' del total con estos filtros). Lo más frecuente es '); add(cat[0].toLowerCase(), 1);
    add(' (' + pct(cat[1] / rows.length) + ') y la clase más común, '); add(capsClase(cla[0]), 1); add(' (' + fmt(cla[1]) + '). ');
    if (col) { add('La colonia con más servicios es '); add(col[0], 1); add(' (' + fmt(col[1]) + '). '); }
    add('Su día más activo es el '); add(DIAS[dd[0]], 1); add(' y el bloque de '); add(bl, 1); add(' concentra más servicios. El '); add(pct(fin), 1);
    add(' ocurre en fin de semana' + (Math.abs(fin - esp) >= 0.02 ? (fin > esp ? ', más de lo que le tocaría' : ', menos de lo que le tocaría') + ' (' + pct(esp) + ' de los días del año)' : ', lo mismo que su peso en el calendario (' + pct(esp) + ')') + '.');
  }
  fi.appendChild(desc);
  const k = el('div', 'kpis'), ll = filtrar([], U).map((r) => r.llegada_min).filter((v) => v != null), ds = rows.map((r) => r.dist_km).filter((v) => v != null);
  for (const [l, v] of [['Servicios', fmt(rows.length)], ['Por guardia', gs.size ? fmt1(rows.length / gs.size) : '—'], ['Personas lesionadas', fmt(d3.sum(rows, (r) => r.lesionados))], ['Defunciones', fmt(d3.sum(rows, (r) => r.defunciones))],
    ['Llegada de la unidad (mediana)', ll.length ? d3.format('.0f')(d3.median(ll)) + ' min' : '—'], ['Distancia al incidente (mediana)', ds.length ? d3.format('.1f')(d3.median(ds)) + ' km' : '—']]) { const d = el('div', 'k'); d.append(el('span', null, l), el('strong', null, v)); k.appendChild(d); }
  fi.appendChild(k);
  // tipos
  const bt = $('e-tipos'); bt.replaceChildren(); const rt = filtrar(['clase']), ct = top(rt, (r) => r.clase).slice(0, 12), mx = ct.length ? ct[0][1] : 1;
  for (const [kk, n] of ct) fila(bt, { name: capsClase(kk), n: fmt(n), sub: pct(n / rt.length), frac: n / mx, on: S.clase === kk, color: CATCOL[Math.max(0, CATS.indexOf(catDe.get(kk))) % CATCOL.length], onClick: () => set({ clase: S.clase === kk ? '' : kk }) });
  // colonias
  const bc = $('e-colonias'); bc.replaceChildren(); const lista = [...d3.group(rows, (r) => r.colonia)].sort((a, b) => b[1].length - a[1].length).slice(0, 12), mc = lista.length ? lista[0][1].length : 1;
  for (const [kk, v] of lista) { const d = el('div', 'col'), l1 = el('div', 'l1'); l1.append(el('span', null, kk), el('span', null, fmt(v.length)));
    const l2 = el('div', 'l2', top(v, (r) => r.clase).slice(0, 2).map(([c, n]) => capsClase(c) + ' (' + fmt(n) + ')').join(' · ')), bar = el('div', 'bar'), i = el('i'); i.style.width = (v.length / mc * 100) + '%'; i.style.background = '#c8102e'; bar.appendChild(i); d.append(l1, l2, bar); bc.appendChild(d); }
  if (!lista.length) bc.textContent = 'Sin servicios con estos filtros.';
  renderDias(rows); renderCatDia(); renderTextos();
}
function renderDias(rows) {
  const box = $('e-dias'); box.replaceChildren(); const c = d3.rollup(rows, (v) => v.length, (r) => r.dow), w = Math.max(280, box.clientWidth), h = 190, m = { l: 8, r: 8, t: 20, b: 24 };
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${w} ${h}`).attr('height', h), x = d3.scaleBand(ORD_D, [m.l, w - m.r]).padding(0.25), max = d3.max(ORD_D, (d) => c.get(d) || 0) || 1, y = d3.scaleLinear([0, max], [h - m.b, m.t]);
  const bars = ORD_D.map((d) => ({ d, n: c.get(d) || 0 }));
  svg.append('g').selectAll('rect').data(bars).join('rect').attr('x', (q) => x(q.d)).attr('width', x.bandwidth()).attr('y', (q) => y(q.n)).attr('height', (q) => y(0) - y(q.n)).attr('rx', 2).attr('fill', (q) => q.d === 0 || q.d === 6 ? '#c8102e' : '#f2a900')
    .on('mousemove', (ev, q) => showTip(ev, mayus(DIAS[q.d]), [fmt(q.n) + ' servicios' + (rows.length ? ' (' + pct(q.n / rows.length) + ')' : '')])).on('mouseleave', hideTip);
  svg.append('g').selectAll('text').data(bars).join('text').attr('x', (q) => x(q.d) + x.bandwidth() / 2).attr('y', (q) => y(q.n) - 5).attr('text-anchor', 'middle').text((q) => fmt(q.n));
  svg.append('g').selectAll('text').data(bars).join('text').attr('x', (q) => x(q.d) + x.bandwidth() / 2).attr('y', h - 8).attr('text-anchor', 'middle').text((q) => DIAS_C[q.d]);
  if (rows.length) { const fin = rows.filter(esFin), sem = rows.filter((r) => !esFin(r)), tf = top(fin, (r) => r.clase)[0], ts = top(sem, (r) => r.clase)[0];
    box.appendChild(el('p', 'note', 'Fin de semana: ' + pct(fin.length / rows.length) + ' de los servicios (' + pct(finEsperado()) + ' si se repartieran parejo por día). ' + (ts ? 'Entre semana predomina ' + capsClase(ts[0]) + '. ' : '') + (tf ? 'En fin de semana, ' + capsClase(tf[0]) + '.' : ''))); }
  const lg = el('div', 'legend'); lg.innerHTML = '<span><i style="background:#f2a900"></i>Entre semana</span><span><i style="background:#c8102e"></i>Fin de semana</span>'; box.appendChild(lg);
}
function renderCatDia() {
  const box = $('e-catdia'); box.replaceChildren(); const rows = filtrar(['categoria', 'clase']), c = d3.rollup(rows, (v) => v.length, (r) => r.categoria, (r) => r.dow), cells = [];
  for (const k of CATS) for (const d of ORD_D) cells.push({ k, d, n: (c.get(k) || new Map()).get(d) || 0 });
  const w = Math.max(280, box.clientWidth), m = { l: Math.min(200, w * 0.42), r: 4, t: 20, b: 2 }, rh = 26, h = m.t + rh * CATS.length + m.b;
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${w} ${h}`).attr('height', h), x = d3.scaleBand(ORD_D, [m.l, w - m.r]).paddingInner(0.06), y = d3.scaleBand(CATS, [m.t, m.t + rh * CATS.length]).paddingInner(0.08), max = d3.max(cells, (q) => q.n) || 1;
  const g = svg.append('g').selectAll('g').data(cells).join('g').on('mousemove', (ev, q) => showTip(ev, q.k + ' · ' + mayus(DIAS[q.d]), [fmt(q.n) + ' servicios'])).on('mouseleave', hideTip);
  g.append('rect').attr('x', (q) => x(q.d)).attr('y', (q) => y(q.k)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 3).attr('fill', (q) => ramp(q.n / max));
  g.append('text').attr('x', (q) => x(q.d) + x.bandwidth() / 2).attr('y', (q) => y(q.k) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'middle').style('fill', (q) => q.n / max > 0.6 ? '#3a0d00' : '#2a1a17').text((q) => q.n ? fmt(q.n) : '');
  svg.append('g').selectAll('text').data(CATS).join('text').attr('x', m.l - 8).attr('y', (k) => y(k) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((k) => k.length > 30 ? k.slice(0, 29) + '…' : k);
  svg.append('g').selectAll('text').data(ORD_D).join('text').attr('x', (d) => x(d) + x.bandwidth() / 2).attr('y', 14).attr('text-anchor', 'middle').text((d) => DIAS_C[d]);
}
function renderTextos() {
  const box = $('e-textos'); box.replaceChildren(); if (!T.length) return;
  const rows = filtrar([], T), q = norm(S.q || ''), fil = (q ? rows.filter((r) => norm(r.texto + ' ' + r.clase + ' ' + r.colonia).includes(q)) : rows.slice()).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)), n = Math.max(15, Number(S.ntxt) || 15);
  const cab = el('p', 'note', fmt(fil.length) + ' reportes con texto' + (q ? ' que mencionan «' + S.q + '»' : '') + (fil.length > n ? ' · se muestran los ' + n + ' más recientes' : '')); cab.style.marginBottom = '6px'; box.appendChild(cab);
  for (const r of fil.slice(0, n)) { const d = el('details', 'txt'), s = el('summary'), meta = el('span', 'meta'); meta.append(diaLargo(r.fecha) + ' ' + r.hora + ' · ' + nomEst(r.estacion) + ' · ' + r.colonia + ' · ', el('b', null, capsClase(r.clase)));
    s.append(meta, el('span', 'snip', r.texto)); d.append(s, el('p', null, r.texto)); box.appendChild(d); }
  if (fil.length > n) { const b = el('button', 'btn', 'Ver 20 más'); b.type = 'button'; b.style.marginTop = '8px'; b.addEventListener('click', () => set({ ntxt: n + 20 })); box.appendChild(b); }
}

// ---------- mapa
const bounds0 = L.geoJSON(colonias).getBounds();
const map = L.map('map', { preferCanvas: true, minZoom: 9, maxZoom: 18, zoomSnap: 0.5 }).fitBounds(bounds0);
for (const [n, z] of [['pcol', 392], ['pzonas', 394], ['pcalles', 396], ['ppuntos', 450]]) map.createPane(n).style.zIndex = z;
map.getPane('pcol').style.zIndex = 392; map.getPane('pzonas').style.zIndex = 394;
const BASES = {
  claro: L.layerGroup([L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { attribution: 'Mapa base © Esri, HERE, Garmin, OpenStreetMap', maxZoom: 16 }),
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 })]),
  calles: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }),
  satelite: L.layerGroup([L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Imágenes © Esri', maxZoom: 19 }),
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 })]),
  topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap · © OpenTopoMap (CC-BY-SA)', subdomains: 'abc', maxZoom: 17 }),
  nada: L.layerGroup(),
};
let baseAct = null;
function ponerBase(k) { if (baseAct) map.removeLayer(baseAct); baseAct = BASES[k]; baseAct.addTo(map); if (baseAct.bringToBack) baseAct.bringToBack(); S.base = k; $('map').style.background = k === 'nada' ? '#fbf7f2' : '#e9e4de'; }
L.control.scale({ metric: true, imperial: false }).addTo(map);
const capasMapa = {}; // calor, puntos, col, zonas, calles, est
let heat = null, colLayer = null, zonaLayers = null, ptsLayer = null, estMarkers = null;
const capaOn = (k) => !!S.capas[k];

function crearEstaciones() {
  estMarkers = L.layerGroup();
  EST.forEach((e) => { const nombre = e.estacion === 'CENTRAL' ? 'C' : e.estacion.replace(/\D/g, '');
    const m = L.marker([e.lat, e.lon], { icon: L.divIcon({ className: '', html: '<div class="est-pin">' + nombre + '</div>', iconSize: [26, 26], iconAnchor: [13, 13] }), keyboard: true, title: nomEst(e.estacion) });
    m._e = e; m.bindTooltip(nomEst(e.estacion) + ' · ' + e.colonia, { direction: 'top', offset: [0, -12] });
    m.on('click', () => { const rows = filtrar(['estacion']).filter((r) => r.estacion === e.estacion), box = el('div'); box.append(el('b', null, nomEst(e.estacion)), el('br'), document.createTextNode(e.colonia), el('br'), document.createTextNode(fmt(rows.length) + ' servicios con los filtros elegidos'));
      const b1 = el('button', 'btn', 'Ver detalle de la estación'); b1.type = 'button'; b1.addEventListener('click', () => { map.closePopup(); set({ estacion: e.estacion, vista: 'estacion' }); scrollTo({ top: 0, behavior: 'smooth' }); });
      const b2 = el('button', 'btn', S.estacion === e.estacion ? 'Quitar filtro' : 'Filtrar por esta estación'); b2.type = 'button'; b2.style.marginLeft = '6px'; b2.addEventListener('click', () => { map.closePopup(); set({ estacion: S.estacion === e.estacion ? '' : e.estacion }); });
      box.append(el('br'), b1, b2); m.bindPopup(box).openPopup(); });
    estMarkers.addLayer(m); });
}
function crearColonias() {
  colLayer = L.geoJSON(colonias, { pane: 'pcol', renderer: L.canvas({ pane: 'pcol' }), style: () => ({ weight: 0.5, color: '#8a6f66', fillOpacity: 0 }),
    onEachFeature: (f, l) => { const i = feats.indexOf(f);
      l.on('mouseover', () => { l.setStyle({ weight: 2, color: '#c8102e' }); l.bringToFront && 0; }); l.on('mouseout', () => estilarColonias());
      l.on('click', (e) => { const rows = filtrar().filter((r) => r.ci === i); const box = el('div'); box.append(el('b', null, f.properties.n), el('br'), document.createTextNode(asignado ? fmt(rows.length) + ' servicios con los filtros elegidos' : 'Calculando…'));
        if (rows.length) { box.append(el('br')); top(rows, (r) => r.clase).slice(0, 3).forEach(([c, n]) => box.append(document.createTextNode(capsClase(c) + ' (' + n + ')'), el('br'))); const es2 = top(rows, (r) => r.estacion)[0]; box.append(document.createTextNode('Atiende más: ' + nomEst(es2[0]))); }
        L.popup().setLatLng(e.latlng).setContent(box).openOn(map); });
      l.bindTooltip(f.properties.n, { sticky: true }); } });
}
let cntCol = [];
function estilarColonias() {
  if (!colLayer) return; const rows = filtrar(); cntCol = new Array(feats.length).fill(0); for (const r of rows) if (r.ci >= 0) cntCol[r.ci]++; const mx = d3.max(cntCol) || 1, coro = capaOn('coropleta'), borde = capaOn('col');
  colLayer.eachLayer((l) => { const i = feats.indexOf(l.feature), n = cntCol[i], t = Math.sqrt(n / mx);
    l.setStyle({ weight: borde ? 0.9 : 0.3, color: borde ? '#7a5c52' : '#b9a79e', opacity: borde || coro ? 0.8 : 0, fillColor: coro && n ? d3.interpolateYlOrRd(0.12 + 0.88 * t) : '#fff', fillOpacity: coro && n ? 0.3 + 0.5 * t : 0 }); });
}
function crearZonas() {
  const b = bounds0.pad(0.15), del = d3.Delaunay.from(EST, (d) => d.lon, (d) => d.lat), vor = del.voronoi([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
  zonaLayers = L.layerGroup(); EST.forEach((e, i) => { const poly = vor.cellPolygon(i); if (!poly) return;
    const l = L.polygon(poly.map((p) => [p[1], p[0]]), { pane: 'pzonas', color: '#7a1224', weight: 1.2, dashArray: '5 4', fillColor: '#c8102e', fillOpacity: 0.03 }); l._i = i; l._e = e; l.bindTooltip('', { sticky: true }); zonaLayers.addLayer(l); });
}
function actualizarMapa() {
  const rows = filtrar(), conXY = rows.filter((r) => r.lat != null);
  // calor
  if (capaOn('calor')) {
    if (!heat) heat = L.heatLayer([], { radius: S.heatR, blur: S.heatR * 0.8, minOpacity: 0.22, gradient: { 0.2: '#ffffb2', 0.4: '#fecc5c', 0.6: '#fd8d3c', 0.8: '#f03b20', 1: '#bd0026' } });
    if (!map.hasLayer(heat)) heat.addTo(map);
    const z = map.getZoom(), cell = S.heatR * 1.2, cnt = new Map();
    const pts = conXY.map((r) => { const p = map.project([r.lat, r.lon], z), k = Math.floor(p.x / cell) + ',' + Math.floor(p.y / cell); cnt.set(k, (cnt.get(k) || 0) + 1); return [r.lat, r.lon, 1]; });
    const v = [...cnt.values()].sort((a, b) => a - b), c98 = v.length ? v[Math.min(v.length - 1, Math.floor(v.length * 0.98))] : 1;
    heat.setOptions({ radius: S.heatR, blur: S.heatR * 0.8, maxZoom: z, max: Math.max(2, c98 * 1.4 * (6 / S.heatI)) }); heat.setLatLngs(pts);
  } else if (heat && map.hasLayer(heat)) map.removeLayer(heat);
  // puntos
  if (capaOn('puntos')) {
    if (ptsLayer) map.removeLayer(ptsLayer);
    ptsLayer = L.featureGroup(conXY.map((r) => { const m = L.circleMarker([r.lat, r.lon], { pane: 'ppuntos', radius: 3.2, weight: 0.6, color: '#fff', fillColor: FUEGO[Math.max(0, BLOQUES.findIndex((b) => b.k === r.bloque))], fillOpacity: 0.85 }); m._r = r; return m; }));
    ptsLayer.on('click', (e) => { const r = e.layer._r; L.popup().setLatLng(e.latlng).setContent('<b>' + capsClase(r.clase) + '</b><br>' + diaLargo(r.fecha) + ' ' + r.hora + '<br>' + nomEst(r.estacion) + ' · turno ' + r.turno.toLowerCase() + '<br>' + r.categoria).openOn(map); });
    ptsLayer.addTo(map);
  } else if (ptsLayer && map.hasLayer(ptsLayer)) map.removeLayer(ptsLayer);
  // colonias
  if (capaOn('col') || capaOn('coropleta')) { if (!colLayer) crearColonias(); if (!map.hasLayer(colLayer)) colLayer.addTo(map); estilarColonias(); } else if (colLayer && map.hasLayer(colLayer)) map.removeLayer(colLayer);
  // zonas
  if (capaOn('zonas')) { if (!zonaLayers) crearZonas(); if (!map.hasLayer(zonaLayers)) zonaLayers.addTo(map);
    const cnt = new Array(EST.length).fill(0); for (const r of conXY) if (r.zn >= 0) cnt[r.zn]++;
    zonaLayers.eachLayer((l) => { l.setStyle({ fillOpacity: S.estacion && l._e.estacion === S.estacion ? 0.18 : 0.03 }); l.setTooltipContent('Zona más cercana a ' + nomEst(l._e.estacion) + '<br>' + fmt(cnt[l._i]) + ' servicios con los filtros elegidos<br>sin importar qué estación los atendió'); }); } else if (zonaLayers && map.hasLayer(zonaLayers)) map.removeLayer(zonaLayers);
  // estaciones
  if (capaOn('est')) { if (!estMarkers) crearEstaciones(); if (!map.hasLayer(estMarkers)) estMarkers.addTo(map); estMarkers.eachLayer((m) => { const e = m.getElement && m.getElement(); if (e) e.firstChild.classList.toggle('sel', S.estacion === m._e.estacion); }); } else if (estMarkers && map.hasLayer(estMarkers)) map.removeLayer(estMarkers);
  // calles
  for (const k of ['prin', 'av']) {
    if (capaOn(k)) { if (!capasMapa[k]) { const arr = k === 'prin' ? calles.principal : calles.avenida, col = k === 'prin' ? '#7a1224' : '#b45309';
        capasMapa[k] = L.layerGroup(arr.map((d) => L.polyline(d.l.map((ln) => ln.map((p) => [p[1], p[0]])), { pane: 'pcalles', renderer: L.canvas({ pane: 'pcalles' }), color: col, weight: k === 'prin' ? 3 : 1.4, opacity: 0.75 }).bindTooltip(d.n, { sticky: true }))); }
      if (!map.hasLayer(capasMapa[k])) capasMapa[k].addTo(map); } else if (capasMapa[k] && map.hasLayer(capasMapa[k])) map.removeLayer(capasMapa[k]);
  }
}
let mapaT = 0; function programarMapa() { cancelAnimationFrame(mapaT); mapaT = requestAnimationFrame(() => { if (S.vista === 'panorama') actualizarMapa(); }); }
ponerBase(S.base);
// panel
document.querySelectorAll('input[name=base]').forEach((r) => r.addEventListener('change', () => { ponerBase(r.value); actualizarMapa(); }));
document.querySelectorAll('[data-capa]').forEach((c) => { c.checked = capaOn(c.dataset.capa); c.addEventListener('change', () => { S.capas[c.dataset.capa] = c.checked; programarMapa(); }); });
$('calor-radio').addEventListener('input', (e) => { S.heatR = +e.target.value; programarMapa(); });
$('calor-int').addEventListener('input', (e) => { S.heatI = +e.target.value; programarMapa(); });
$('m-todo').addEventListener('click', () => map.fitBounds(bounds0));
$('m-panel').addEventListener('click', () => $('panel').classList.toggle('cerrado'));
if (innerWidth <= 760) $('panel').classList.add('cerrado');
let visT; const guardaBounds = () => { const b = map.getBounds(); S.bounds = { s: b.getSouth(), n: b.getNorth(), w: b.getWest(), e: b.getEast() }; };
guardaBounds();
map.on('moveend', () => { guardaBounds(); if (S.vis) { clearTimeout(visT); visT = setTimeout(() => render(true), 250); } });
map.on('zoomend', () => { if (capaOn('calor')) programarMapa(); });
$('m-vis').addEventListener('change', (e) => { S.vis = e.target.checked; guardaBounds(); render(); });

// ---------- render general
function render(soloDatos) {
  syncControles();
  const rows = filtrar(); renderKpis(rows);
  if (S.vista === 'panorama') { renderEvo(rows); renderPatron(rows); renderTipos(); renderEstRank(); setTimeout(() => map.invalidateSize(), 0); programarMapa(); }
  else { if (heat && map.hasLayer(heat)) map.removeLayer(heat); renderEstacion(rows); }
}
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => render(), 200); });
addEventListener('hashchange', () => { const h = new URLSearchParams(location.hash.slice(1)); for (const k of KEYS) S[k] = h.get(k) || (k === 'vista' ? 'panorama' : k === 'escala' ? 'guardia' : k === 'medida' ? 'total' : ''); render(); });
render();
})();
