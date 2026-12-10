'use strict';

/* ---------- Estado ---------- */
const STORE_KEY = 'viajeEdimburgo.state';
const TAB_KEY = 'viajeEdimburgo.tab';

/* Datos privados (se rellenan al importar el JSON privado; viven solo en el dispositivo). */
let PRIVATE = null;          // JSON privado sin los archivos
const FILE_URLS = {};        // ruta (PDF o QR) → blob: URL
const PUBLIC_STAYS = JSON.parse(JSON.stringify(STAYS));
const PUBLIC_TRIPS = JSON.parse(JSON.stringify(TRIPS));
const PUBLIC_RESERVAS = JSON.parse(JSON.stringify(RESERVAS));

const TYPES = {
  flight: 'Vuelo', train: 'Tren', bus: 'Bus', local: 'Bus / tranvía', checkin: 'Check-in', checkout: 'Check-out',
  visit: 'Visita', tour: 'Reserva', meal: 'Comida', note: 'Nota',
};

function seedState() {
  const s = {
    seed: SEED_VERSION,
    events: SEED_EVENTS.map(e => ({ ...e, done: false })),
    tasks: SEED_TASKS.map(t => ({ ...t, done: false })),
    updated: new Date().toISOString(),
  };
  if (PRIVATE) mergePrivateIntoState(s, PRIVATE);
  return s;
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.events) && Array.isArray(s.tasks)) {
        if (s.seed === SEED_VERSION) return s;
        // Itinerario nuevo: se rehace desde la semilla, conservando lo marcado como hecho
        // y los eventos que añadiste tú.
        const fresh = seedState();
        const done = new Set(s.events.filter(e => e.done).map(e => e.id));
        fresh.events.forEach(e => { if (done.has(e.id)) e.done = true; });
        s.events.filter(e => /^u/.test(e.id) && e.day >= TRIP.start && e.day <= TRIP.end).forEach(e => fresh.events.push(e));
        fresh.doneTasks = s.tasks.filter(t => t.done).map(t => t.id);
        fresh.migrated = true;
        return fresh;
      }
    }
  } catch (e) { /* almacenamiento no disponible */ }
  return seedState();
}
let state = loadState();
if (state.migrated) {
  delete state.migrated;
  setTimeout(() => { save(); toast('Itinerario actualizado con los últimos cambios del viaje.'); }, 0);
}
function save() {
  state.updated = new Date().toISOString();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast('No se ha podido guardar en este navegador.'); }
}

/* Reloj. Todo va en hora de Escocia, que en diciembre coincide con UTC.
   ?now=2026-12-13T12:00Z simula otra fecha para probar. */
const clockOffset = (() => {
  const p = new URLSearchParams(location.search).get('now');
  if (!p) return 0;
  const d = new Date(p);
  return isNaN(d) ? 0 : d - new Date();
})();
const now = () => new Date(Date.now() + clockOffset);
const isoDay = d => d.toISOString().slice(0, 10);
const hhmm = d => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
const evDate = (e, which = 'start') => {
  const t = which === 'end' && e.end ? e.end : e.start;
  const d = new Date(`${e.day}T${t}:00Z`);
  if (which === 'end' && e.end && toMin(e.end) < toMin(e.start)) d.setUTCDate(d.getUTCDate() + 1);
  // Horas de España (+1) en los vuelos: salida del de ida y llegada del de vuelta.
  const tz = e.trip && TRIPS[e.trip] ? (which === 'end' && e.end ? TRIPS[e.trip].arrTz : TRIPS[e.trip].depTz) : 0;
  if (tz) d.setTime(d.getTime() - tz * 3600e3);
  return d;
};

/* ---------- Utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sorted = list => [...list].sort((a, b) => a.day.localeCompare(b.day) || toMin(a.start) - toMin(b.start));
const eventsOf = day => sorted(state.events.filter(e => e.day === day));
const mapsUrl = (q, lat, lng) => lat != null
  ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
const pin = '<svg class="pin" viewBox="0 0 24 24"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>';

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
}

/* ---------- Datos privados: solo en este dispositivo (IndexedDB) ----------
   Los PDF y los QR se guardan como bytes (ArrayBuffer), no como Blob: Safari en iOS
   pierde a veces los Blob guardados en IndexedDB. El Blob se crea al cargar. */

function idb() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('viaje-edimburgo-privado', 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (db.objectStoreNames.contains('pdfs')) db.deleteObjectStore('pdfs');
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function idbTx(store, mode, fn) {
  const db = await idb();
  return new Promise((ok, ko) => {
    const tx = db.transaction(store, mode);
    const res = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(res && 'result' in res ? res.result : res);
    tx.onerror = () => ko(tx.error);
    tx.onabort = () => ko(tx.error || new Error('abort'));
  });
}
function applyPrivate(p) {
  // Vuelve a la base pública y mezcla encima los datos privados.
  Object.keys(STAYS).forEach(k => { STAYS[k] = { ...PUBLIC_STAYS[k], ...((p && p.alojamientos && p.alojamientos[k]) || {}) }; });
  Object.keys(TRIPS).forEach(k => { TRIPS[k] = { ...PUBLIC_TRIPS[k], ...((p && p.billetes && p.billetes[k]) || {}) }; });
  Object.keys(RESERVAS).forEach(k => { RESERVAS[k] = { ...PUBLIC_RESERVAS[k], ...((p && p.reservas && p.reservas[k]) || {}) }; });
  PRIVATE = p;
}
function mergePrivateIntoState(st, p) {
  st.privMerged = true;
  const ids = new Set(st.events.map(e => e.id));
  (p.eventos || []).forEach(e => { if (!ids.has(e.id)) st.events.push({ ...e, done: false }); });
  const tids = new Set(st.tasks.map(t => t.id));
  (p.tareas || []).forEach(t => { if (!tids.has(t.id)) st.tasks.push({ ...t, done: false }); });
  // Títulos con nombre del alojamiento, solo si sigues con el título genérico.
  const gen = p.titulos_genericos || {};
  st.events.forEach(e => { if (p.titulos && p.titulos[e.id] && (!gen[e.id] || e.title === gen[e.id])) e.title = p.titulos[e.id]; });
}
function clearFileUrls() {
  Object.values(FILE_URLS).forEach(u => URL.revokeObjectURL(u));
  Object.keys(FILE_URLS).forEach(k => delete FILE_URLS[k]);
}
async function loadPrivate() {
  try {
    const p = await idbTx('kv', 'readonly', s => s.get('bundle'));
    if (!p) return false;
    const keys = await idbTx('files', 'readonly', s => s.getAllKeys());
    const vals = await idbTx('files', 'readonly', s => s.getAll());
    clearFileUrls();
    keys.forEach((k, i) => {
      const v = vals[i];
      if (v && v.bytes) FILE_URLS[k] = URL.createObjectURL(new Blob([v.bytes], { type: v.type }));
    });
    applyPrivate(p);
    return true;
  } catch (e) { return false; }
}
function b64ToBytes(b64) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
function stripPrivate(st, priv) {
  if (!priv) return;
  const ev = new Set((priv.eventos || []).map(e => e.id)), tk = new Set((priv.tareas || []).map(t => t.id));
  st.events = st.events.filter(e => !ev.has(e.id));
  st.tasks = st.tasks.filter(t => !tk.has(t.id));
  const gen = priv.titulos_genericos || {};
  st.events.forEach(e => { if (gen[e.id] && priv.titulos && e.title === priv.titulos[e.id]) e.title = gen[e.id]; });
  st.privMerged = false;
}
const typeOf = path => /\.png$/i.test(path) ? 'image/png' : /\.jpe?g$/i.test(path) ? 'image/jpeg' : /\.pkpass$/i.test(path) ? 'application/vnd.apple.pkpass' : 'application/pdf';
async function importPrivate(p) {
  // Formato nuevo: files {ruta: {type, b64}}. El antiguo traía pdfs {ruta: b64}.
  const files = {};
  Object.entries(p.pdfs || {}).forEach(([k, b64]) => { files[k] = { type: typeOf(k), b64 }; });
  Object.assign(files, p.files || {});
  const bundle = { ...p }; delete bundle.pdfs; delete bundle.files;
  const entries = Object.entries(files).map(([k, f]) => [k, { type: f.type || typeOf(k), bytes: b64ToBytes(f.b64) }]);
  await idbTx('files', 'readwrite', s => { s.clear(); entries.forEach(([k, v]) => s.put(v, k)); });
  await idbTx('kv', 'readwrite', s => s.put(bundle, 'bundle'));
  // Sustituye los datos privados anteriores por los nuevos, conservando lo marcado como hecho.
  const doneEv = new Set(state.events.filter(e => e.done).map(e => e.id));
  const doneTk = new Set(state.tasks.filter(t => t.done).map(t => t.id).concat(state.doneTasks || []));
  stripPrivate(state, PRIVATE);
  if (!(await loadPrivate())) throw new Error('lectura');
  mergePrivateIntoState(state, PRIVATE);
  state.events.forEach(e => { if (doneEv.has(e.id)) e.done = true; });
  state.tasks.forEach(t => { if (doneTk.has(t.id)) t.done = true; });
  delete state.doneTasks;
  save(); reanalyze(); render();
  const pdfOk = Object.keys(FILE_URLS).filter(k => typeOf(k) === 'application/pdf').length;
  const pdfAll = entries.filter(([, v]) => v.type === 'application/pdf').length;
  const other = Object.keys(FILE_URLS).length - pdfOk;
  toast(`Datos privados guardados en este dispositivo: ${pdfOk} de ${pdfAll} PDF${other ? ` y ${other} archivo(s) más` : ''}.`);
}
async function forgetPrivate() {
  await idbTx('files', 'readwrite', s => s.clear());
  await idbTx('kv', 'readwrite', s => s.clear());
  clearFileUrls();
  stripPrivate(state, PRIVATE);
  applyPrivate(null);
  save(); reanalyze(); render(); toast('Datos privados borrados de este dispositivo.');
}

/* Visor de PDF dentro de la app. En la app instalada del iPhone un enlace blob: en otra
   pestaña no abre nada, así que el PDF se pinta aquí con pdf.js (incluido en vendor/). */
function pdfLink(path, label, cls = 'btn btn--gray', title = label) {
  const ok = path && FILE_URLS[path];
  return ok ? `<button class="${cls}" data-pdf="${esc(path)}" data-title="${esc(title)}">${label}</button>`
    : `<button class="${cls}" disabled>${label} (${path ? 'no importado' : 'pendiente'})</button>`;
}
let pdfjsReady = null;
function loadPdfjs() {
  if (!pdfjsReady) pdfjsReady = new Promise((ok, ko) => {
    const sc = document.createElement('script');
    sc.src = 'vendor/pdfjs/pdf.min.js';
    sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; ok(window.pdfjsLib); };
    sc.onerror = () => { pdfjsReady = null; ko(new Error('pdfjs')); };
    document.head.appendChild(sc);
  });
  return pdfjsReady;
}
let viewerToken = 0;
async function openPdf(path, title) {
  const url = FILE_URLS[path];
  if (!url) return;
  const v = $('#viewer');
  const token = ++viewerToken;
  v.innerHTML = `<header class="viewer-bar glass">
      <button class="btn btn--plain" data-viewer="close">Cerrar</button>
      <span class="viewer-title">${esc(title || 'PDF')}</span>
      <button class="btn btn--plain" data-viewer="share">Compartir</button>
    </header>
    <div class="viewer-pages" id="viewerPages"><p class="empty">Abriendo…</p></div>`;
  v.dataset.path = path; v.dataset.title = title || 'documento';
  v.hidden = false; document.body.classList.add('no-scroll');
  try {
    const lib = await loadPdfjs();
    const bytes = await (await fetch(url)).arrayBuffer();
    const doc = await lib.getDocument({ data: bytes }).promise;
    const box = $('#viewerPages');
    if (token !== viewerToken) return;
    box.innerHTML = '';
    const width = box.clientWidth;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      if (token !== viewerToken) return;
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (width / base.width) * dpr });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      c.className = 'viewer-page';
      box.appendChild(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
  } catch (e) {
    if (token !== viewerToken) return;
    // Sin pdf.js (p. ej. sin conexión la primera vez): el visor del sistema dentro de la app.
    $('#viewerPages').innerHTML = `<iframe class="viewer-frame" src="${url}" title="${esc(title || 'PDF')}"></iframe>`;
  }
}
function closePdf() {
  viewerToken++;
  const v = $('#viewer'); v.hidden = true; v.innerHTML = '';
  document.body.classList.remove('no-scroll');
}
async function sharePdf() {
  const v = $('#viewer'); const url = FILE_URLS[v.dataset.path];
  if (!url) return;
  const blob = await (await fetch(url)).blob();
  const name = v.dataset.title.replace(/[^\p{L}\p{N}\- ]+/gu, '').trim().replace(/\s+/g, '-') + '.pdf';
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { /* cancelado */ }
  } else {
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
}
const privateCTA = () => PRIVATE ? '' : `<div class="card"><p style="margin:0 0 10px">Los localizadores, los PDF de las reservas y los alojamientos no están en la web. Importa tu archivo <b>viaje-privado.json</b>: se guarda solo en este dispositivo.</p>
  <button class="btn btn--block" data-act="import">Importar datos privados</button></div>`;

function countdownParts(ms) {
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
}
function countdownHTML(ms) {
  const p = countdownParts(ms);
  const pad = n => String(n).padStart(2, '0');
  if (p.d > 0) return `${p.d}<small>d</small>${pad(p.h)}<small>h</small>${pad(p.m)}<small>m</small>`;
  return `${pad(p.h)}<small>h</small>${pad(p.m)}<small>m</small>${pad(p.s)}<small>s</small>`;
}
function relText(ms) {
  const p = countdownParts(Math.abs(ms));
  const txt = p.d ? `${p.d} d ${p.h} h` : p.h ? `${p.h} h ${p.m} min` : `${p.m} min`;
  return ms >= 0 ? `en ${txt}` : `hace ${txt}`;
}

function dayRoute(day) {
  const tr = eventsOf(day).filter(isTransport).map(tripOf);
  if (tr.length) {
    const short = s => s.replace(/ \(.*\)$/, '').replace(/^Aeropuerto de /, '').replace(/ Queen Street| Waverley|Queen Street Station/, m => m === 'Queen Street Station' ? 'Glasgow' : '').replace('Edinburgh', 'Edimburgo');
    const names = [short(tr[0].from), ...tr.map(t => short(t.to))].filter((x, i, a) => x && x !== a[i - 1]);
    return names.join(' → ');
  }
  const st = Object.values(STAYS).find(s => s.checkinDay < day && s.checkoutDay > day);
  if (eventsOf(day).some(e => e.res === 'rabbies')) return 'Edimburgo → Highlands → Edimburgo';
  return st ? CITIES[st.city].name : '';
}
function cityOfDay(day) {
  // Día de viaje: hasta que sale el primer transporte sigues en la ciudad de la noche anterior.
  const n = now();
  const firstLeg = eventsOf(day).find(isTransport);
  const leaving = Object.values(STAYS).find(s => s.checkoutDay === day);
  if (day === isoDay(n) && firstLeg && leaving && evDate(firstLeg) > n) return leaving.city;
  // Transbordo: si ya has llegado a una ciudad de paso (p. ej. Castelló), es esa.
  if (day === isoDay(n)) {
    const arrived = eventsOf(day).filter(e => isTransport(e) && evDate(e, 'end') <= n).pop();
    const to = arrived && tripOf(arrived).toCity;
    if (to && CITIES[to]) return to;
  }
  const st = Object.values(STAYS).find(s => s.checkinDay <= day && s.checkoutDay > day);
  if (st) return st.city;
  const last = Object.values(STAYS).find(s => s.checkoutDay === day);
  return last ? last.city : 'glasgow';
}
function windowText(s) { return !s.checkinFrom ? 'horario pendiente' : s.checkinNote ? s.checkinNote.replace(/^Check-in de /, '').replace(/\.$/, '').replace(' a ', '–') : s.checkinTo === '23:59' ? `desde ${s.checkinFrom}` : `${s.checkinFrom}–${s.checkinTo}`; }
function checkinWindow(s) { return s.checkinFrom ? `Check-in ${windowText(s)}` : 'Horario de entrada pendiente de confirmar'; }
const marginVal = v => v == null ? '—' : fmtDur(v);
function evSub(e) {
  const parts = [];
  if (isTransport(e)) {
    const t = tripOf(e);
    parts.push(`${t.from} → ${t.to}`);
    if (e.end) parts.push(`llega ${e.end}`);
  } else if (e.res && RESERVAS[e.res]) {
    const rv = RESERVAS[e.res];
    parts.push(rv.meet ? `Estar a las ${rv.meet}` : 'Reservado');
    if (e.end) parts.push(`hasta ${e.end}`);
    if (e.note) parts.push(e.note.replace(/^Estar a las [\d:]+\.? ?/, ''));
    return parts.filter(Boolean).join(' · ');
  } else if (e.stay && STAYS[e.stay]) {
    const s = STAYS[e.stay];
    parts.push(e.type === 'checkin' ? checkinWindow(s) : `Límite ${s.checkoutBy}`);
  } else if (e.end) {
    parts.push(`hasta ${e.end}`);
  }
  if (e.note) parts.push(e.note);
  return parts.join(' · ');
}

/* ---------- Análisis compartido ---------- */
let analysis = {};
function reanalyze() { analysis = analyzeAll(state.events, STAYS); }
function flagged(id) {
  for (const day in analysis) {
    for (const i of analysis[day].issues) if (i.ids.includes(id)) return i.sev;
  }
  return null;
}
function allIssues() { return Object.values(analysis).flatMap(a => a.issues); }

/* ---------- Componentes ---------- */
function eventRow(e, { showCheck = true } = {}) {
  const n = now();
  const past = evDate(e, 'end') < n;
  const f = flagged(e.id);
  const minor = e.type === 'note';
  const cls = ['ev', 'k-' + e.type, e.done && 'done', past && 'past', f === 'bad' && 'flag', f === 'warn' && 'flag-warn', minor && 'minor'].filter(Boolean).join(' ');
  return `<li class="${cls}" data-ev="${e.id}">
    <div class="ev-time">${esc(e.start)}${e.end ? `<small>${esc(e.end)}</small>` : ''}</div>
    <div class="ev-rail"><i></i></div>
    <div class="ev-body">
      <div class="ev-type">${TYPES[e.type] || e.type}</div>
      <div class="ev-title">${esc(e.title)}</div>
      ${evSub(e) ? `<div class="ev-sub">${esc(evSub(e))}</div>` : ''}
    </div>
    ${showCheck ? `<button class="check" data-done="${e.id}" aria-pressed="${!!e.done}" aria-label="Marcar como hecho"><span></span></button>` : '<span></span>'}
  </li>`;
}
function timelineHTML(day, withNow) {
  const evs = eventsOf(day);
  if (!evs.length) return '<p class="empty">Sin eventos.</p>';
  const n = now();
  let html = '<ul class="timeline">';
  let nowPlaced = !withNow;
  evs.forEach(e => {
    if (!nowPlaced && evDate(e) > n) {
      html += `<li class="now-line">ahora ${hhmm(n)}</li>`;
      nowPlaced = true;
    }
    html += eventRow(e);
  });
  return html + '</ul>';
}
function marginsHTML(day) {
  const a = analysis[day];
  if (!a || !a.margins.length) return '';
  return `<div class="margins">${a.margins.map(m => `
    <div class="margin sev-${m.sev}"><b>${esc(m.label)}</b><span class="val">${marginVal(m.value)}</span><span class="det">${esc(m.detail)}</span></div>`).join('')}</div>`;
}
function issuesHTML(issues, withDay) {
  return issues.map(i => `<div class="issue sev-${i.sev}" ${withDay ? `data-goday="${i.day}"` : ''}>
    <span class="dot"></span><div><p>${esc(i.text)}</p>${withDay ? `<small>${fmtDay(i.day)}</small>` : ''}</div></div>`).join('');
}

/* ---------- Pantalla: Hoy ---------- */
function renderHoy() {
  const n = now();
  const today = isoDay(n);
  const inTrip = today >= TRIP.start && today <= TRIP.end;
  const day = inTrip ? today : (today < TRIP.start ? TRIP.start : TRIP.end);
  const all = sorted(state.events);
  const current = all.find(e => !e.done && e.end && evDate(e) <= n && evDate(e, 'end') > n && isTransport(e));
  const next = all.find(e => !e.done && evDate(e) > n && e.type !== 'note');

  let html = '';
  if (current) {
    const total = evDate(current, 'end') - evDate(current);
    const pct = Math.min(100, Math.max(0, (n - evDate(current)) / total * 100));
    html += `<div class="hero k-${current.type}" data-ev="${current.id}">
      <div class="hero-label">En curso · ${TYPES[current.type]}</div>
      <div class="hero-title">${esc(current.title)}</div>
      <div class="hero-meta">${esc(evSub(current))}</div>
      <div class="countdown" data-cd="${evDate(current, 'end').getTime()}">${countdownHTML(evDate(current, 'end') - n)}</div>
      <div class="hero-meta">para llegar</div>
      <div class="progress"><i style="width:${pct.toFixed(1)}%"></i></div>
      ${passBtn(current)}
    </div>`;
  }
  if (next) {
    const leave = leaveInfo(next);
    html += `<div class="hero" data-ev="${next.id}">
      <div class="hero-label">${current ? 'Después' : 'Siguiente'} · ${TYPES[next.type]} · ${fmtDay(next.day)}</div>
      <div class="hero-title">${esc(next.title)}</div>
      <div class="hero-meta">${esc(next.start)}${evSub(next) ? ' · ' + esc(evSub(next)) : ''}</div>
      <div class="countdown" data-cd="${evDate(next).getTime()}">${countdownHTML(evDate(next) - n)}</div>
      ${leave ? `<div class="hero-leave">${leave}</div>` : ''}
      ${passBtn(next)}
    </div>`;
  } else if (!current) {
    html += `<div class="hero"><div class="hero-label">Viaje terminado</div><div class="hero-title">No quedan eventos pendientes.</div></div>`;
  }

  if (!PRIVATE) html += privateCTA();
  else if (today <= TRIP.end) {
    const pend = state.tasks.filter(t => !t.done).length;
    html += `<div class="card row" data-go="pendientes"><span class="dot sev-warn"></span><div class="spacer">${pend} pendientes antes del viaje</div><span class="muted small">Ver ›</span></div>`;
  }

  const a = analysis[day];
  html += `<h2>${inTrip ? 'Hoy' : today < TRIP.start ? 'Primer día' : 'Último día'} · ${fmtDayLong(day)}</h2>`;
  html += `<div class="muted small" style="margin:-4px 0 8px">${esc(dayRoute(day))}</div>`;
  if (a && a.issues.length) html += issuesHTML(a.issues);
  html += marginsHTML(day);
  html += `<div style="margin-top:10px">${timelineHTML(day, inTrip)}</div>`;
  return html;
}
const passBtn = e => isTransport(e) && e.trip && e.type !== 'local' ? `<button class="btn btn--glass hero-pass" data-pass="${e.id}">${ICON.ticket}Billete</button>`
  : e.res ? `<button class="btn btn--glass hero-pass" data-res="${e.res}">${ICON.ticket}Reserva</button>` : '';
function leaveInfo(e) {
  if (!isTransport(e)) return '';
  const co = state.events.find(x => x.day === e.day && x.type === 'checkout' && toMin(x.start) <= toMin(e.start) &&
    // Solo si sales del alojamiento hacia este trayecto, no si antes hay otro (p. ej. Valencia → Castelló → Salou).
    !state.events.some(y => y.day === e.day && y !== e && isTransport(y) && toMin(y.start) >= toMin(x.start) && toMin(y.start) < toMin(e.start)));
  const t = tripOf(e);
  const access = co && STAYS[co.stay] ? STAYS[co.stay].access : null;
  if (t.depTz) return `Salida en hora de España${t.gate ? ` · la puerta cierra a las <b>${esc(t.gate)}</b>` : ''}` + (t.ref ? `<div class="muted small" style="margin-top:4px">${esc(t.ref)} · ${esc(t.seatNo || '')}</div>` : '');
  const be = BOARD_BUFFER[e.type];
  const parts = [`Estar en ${esc(t.from)} a las <b>${fromMin(toMin(e.start) - be)}</b>`];
  if (access) parts.push(`salir del alojamiento a las <b>${fromMin(toMin(e.start) - be - access)}</b>`);
  return parts.join(' · ') + (t.ref ? `<div class="muted small" style="margin-top:4px">${esc(t.ref)}${t.seatNo ? ' · asiento ' + esc(t.seatNo) : ''}</div>` : '');
}

/* ---------- Pantalla: Plan (itinerario editable) ---------- */
let openDays = null;
function renderPlan() {
  const today = isoDay(now());
  if (!openDays) openDays = new Set([today >= TRIP.start && today <= TRIP.end ? today : TRIP.start]);
  let html = `<div class="toolbar">
    <button class="btn btn--gray btn--sm" data-act="export">Exportar</button>
    <button class="btn btn--gray btn--sm" data-act="import">Importar</button>
    <button class="btn btn--gray btn--sm" data-act="reset">Restaurar</button>
  </div>`;
  tripDays().forEach(day => {
    const a = analysis[day];
    const sev = a.worst;
    const nIss = a.issues.length;
    html += `<details class="day" data-day="${day}" ${openDays.has(day) ? 'open' : ''}>
      <summary>
        <div class="spacer"><div class="day-name">${fmtDayLong(day)}${day === today ? ' · hoy' : ''}</div><div class="day-route">${esc(dayRoute(day))}</div></div>
        ${nIss ? `<span class="chip sev-${sev}"><span class="dot"></span>${nIss}</span>` : `<span class="dot sev-ok"></span>`}
        <svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>
      </summary>
      <div class="day-inner">
        ${issuesHTML(a.issues)}
        ${marginsHTML(day)}
        <div style="margin-top:8px">${timelineHTML(day, day === today)}</div>
        <button class="btn btn--gray btn--block" data-add="${day}" style="margin-top:8px">+ Añadir evento</button>
      </div>
    </details>`;
  });
  html += `<p class="note">Los cambios se guardan en este móvil. Exporta el JSON de vez en cuando como copia de seguridad.</p>`;
  return html;
}

/* ---------- Pantalla: Ciudad ---------- */
let currentCity = null;
function renderCiudad() {
  if (!currentCity) {
    const d = isoDay(now()) < TRIP.start ? TRIP.start : isoDay(now());
    currentCity = eventsOf(d).some(e => e.res === 'rabbies') ? 'highlands' : cityOfDay(d);
  }
  const c = CITIES[currentCity];
  const stayIds = [].concat(c.stay || []);
  const chips = Object.entries(CITIES).map(([k, v]) =>
    `<button data-city="${k}" aria-pressed="${k === currentCity}">${esc(v.name)}</button>`).join('');
  const linkList = (items, city) => `<ul class="plain-list link-list">${items.map(it =>
    `<li>${pin}<a href="${mapsUrl(it.replace(/\(.*?\)/g, '') + ', ' + city + ', Scotland')}" target="_blank" rel="noopener">${esc(it)}</a></li>`).join('')}</ul>`;
  return `<div class="chips">${chips}</div>
    <div class="city-name">${esc(c.name)}</div>
    <div class="muted small">${esc(c.days)}</div>
    ${stayIds.length ? `<h2>Alojamiento</h2>` : ''}
    ${stayIds.map(id => STAYS[id]).filter(Boolean).map(stayCard).join('')}
    <h2>Qué ver</h2>
    <div class="card">${linkList(c.see, c.name)}</div>
    <h2>Comer</h2>
    <div class="card"><ul class="plain-list prose">${c.eat.map(h => `<li>${esc(h)}</li>`).join('')}</ul></div>
    <h2>Historia</h2>
    <div class="card"><ul class="plain-list prose">${c.history.map(h => `<li>${esc(h)}</li>`).join('')}</ul></div>
    <h2>Curiosidades</h2>
    <div class="card"><ul class="plain-list prose">${c.facts.map(h => `<li>${esc(h)}</li>`).join('')}</ul></div>`;
}
function stayCard(st) {
  return `<div class="card k-checkin">
      <div class="ev-type">${fmtDay(st.checkinDay)} → ${fmtDay(st.checkoutDay)}</div>
      <div style="font-weight:600;margin-top:2px">${esc(stayName(st))}</div>
      ${st.address ? `<div class="muted small">${esc(st.address)}</div>` : ''}
      ${st.conf ? `<div class="row" style="margin-top:8px"><span class="ref" style="font-size:17px">${esc(st.conf)}</span><span class="spacer"></span><button class="btn btn--gray btn--sm" data-copy="${esc(st.conf)}">Copiar</button></div>` : ''}
      <div class="ticket-grid">
        <span>Check-in</span><span>${fmtDay(st.checkinDay)}, ${windowText(st)}</span>
        <span>Check-out</span><span>${fmtDay(st.checkoutDay)}, antes de las ${st.checkoutBy}</span>
        ${st.room ? `<span>Habitación</span><span>${esc(st.room)}</span>` : ''}
        ${st.breakfast ? `<span>Desayuno</span><span>${esc(st.breakfast)}</span>` : ''}
      </div>
      ${st.notes ? `<p class="small muted" style="margin:8px 0 0">${esc(st.notes)}</p>` : ''}
      ${st.address ? `<div class="btn-row">
        <a class="btn" href="${mapsUrl(st.name + ', ' + st.address, st.lat, st.lng)}" target="_blank" rel="noopener">Maps</a>
        ${st.phone ? `<a class="btn btn--gray" href="tel:${st.phone.replace(/\s/g, '')}">Llamar</a>` : ''}
        ${st.pdf ? pdfLink(st.pdf, 'PDF', 'btn btn--gray', stayName(st)) : ''}
      </div>` : `<p class="small muted" style="margin:8px 0 0">Importa tus datos privados para ver el nombre, la dirección, el teléfono y la confirmación.</p>`}
    </div>`;
}

/* ---------- Pantalla: Mapa (recorrido por días) ---------- */
let mapDay = null;
let leafletMap = null;
function placeOf(id) {
  const p = PLACES[id];
  if (!p) return null;
  const st = p.stay && STAYS[p.stay];
  if (st && st.lat != null) return { ...p, name: stayName(st), lat: st.lat, lng: st.lng, q: st.name + ', ' + st.address };
  if (st && st.name) return { ...p, name: stayName(st), q: st.name + ', ' + st.address };
  return p;
}
function dayStops(day) {
  const out = [];
  const seen = new Set();
  eventsOf(day).forEach(e => {
    [e.place, ...(e.extra || [])].filter(Boolean).forEach((pid, i) => {
      const key = pid + (i ? '' : ':' + e.id);
      if (seen.has(pid) && i) return;
      seen.add(pid);
      const p = placeOf(pid);
      if (p) out.push({ pid, p, e, main: i === 0, key });
    });
  });
  return out;
}
function dirUrl(p) {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.q ? encodeURIComponent(p.q) : `${p.lat},${p.lng}`}&travelmode=walking`;
}
function renderMapa() {
  const today = isoDay(now());
  if (!mapDay) mapDay = today >= TRIP.start && today <= TRIP.end ? today : TRIP.start;
  const chips = tripDays().map(d => `<button data-mapday="${d}" aria-pressed="${d === mapDay}">${esc(fmtDay(d))}</button>`).join('')
    + `<button data-mapday="all" aria-pressed="${mapDay === 'all'}">Todo</button>`;
  let html = `<div class="chips">${chips}</div><div id="map" class="map" role="img" aria-label="Mapa del recorrido"></div>`;
  if (mapDay === 'all') {
    html += `<p class="note">Todo el viaje: Glasgow, Edimburgo y la excursión a las Highlands. Elige un día para ver el recorrido en orden.</p>`;
    return html;
  }
  const stops = dayStops(mapDay);
  html += `<h2>${esc(fmtDayLong(mapDay))}</h2><div class="muted small" style="margin:-4px 0 8px">${esc(dayRoute(mapDay))}</div>`;
  html += `<div class="card"><ol class="stops">${stops.map((s, i) => `
    <li>
      <span class="stop-n">${i + 1}</span>
      <div class="spacer">
        <div class="stop-name">${esc(s.p.name)}</div>
        <div class="muted small">${s.main ? `${esc(s.e.start)} · ${esc(s.e.title)}` : `dentro de «${esc(s.e.title)}»`}</div>
      </div>
      <a class="btn btn--gray btn--sm" href="${dirUrl(s.p)}" target="_blank" rel="noopener">Ir</a>
    </li>`).join('')}</ol></div>`;
  const legs = eventsOf(mapDay).filter(isTransport);
  if (legs.length) html += '<h2>Trayectos</h2>' + legs.map(legCard).join('');
  return html;
}
function legCard(e) {
  const n = now();
  const t = tripOf(e);
  const dep = evDate(e);
  const dur = Math.round((evDate(e, 'end') - dep) / 60000);
  const hls = (t.highlights || []).filter(h => h.at <= dur).map(h => {
    const when = new Date(dep.getTime() + h.at * 60000);
    return `<li class="${when < n ? 'passed' : ''}"><time>${hhmm(when)}</time><span>${esc(h.text)}</span></li>`;
  }).join('');
  return `<div class="card k-${e.type}" id="leg-${e.id}">
      <div class="row"><span class="ev-type">${TYPES[e.type]} · ${fmtDay(e.day)}</span><span class="spacer"></span>${e.done ? '<span class="chip sev-ok">hecho</span>' : ''}</div>
      <div class="leg-head" style="margin-top:6px"><span class="leg-times">${esc(e.start)} – ${esc(e.end)}</span><span class="leg-dur">${fmtDur(dur)}</span></div>
      <div class="leg-route">${esc(t.from)} → ${esc(t.to)}</div>
      <div class="muted small">${esc(t.service || '')}</div>
      ${t.cancel ? `<p class="small" style="margin:10px 0 0">${esc(t.cancel)}</p>` : ''}
      ${t.route ? `<p class="small muted" style="margin:6px 0 0">${esc(t.route)}</p>` : ''}
      ${hls ? `<ul class="hl">${hls}</ul>` : ''}
    </div>`;
}
function initMap() {
  if (leafletMap) { leafletMap.remove(); leafletMap = null; }
  const el = document.getElementById('map');
  if (!el) return;
  if (!window.L) { el.innerHTML = '<p class="empty">El mapa necesita conexión la primera vez.</p>'; return; }
  const map = L.map(el, { zoomControl: false, attributionControl: true, tap: true });
  leafletMap = map;
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    maxZoom: 19, subdomains: 'abcd',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>',
  }).addTo(map);
  let pts;
  if (mapDay === 'all') {
    const seen = new Set();
    pts = tripDays().flatMap(d => dayStops(d)).filter(s => !seen.has(s.pid) && seen.add(s.pid));
  } else pts = dayStops(mapDay);
  const ll = pts.map(s => [s.p.lat, s.p.lng]);
  if (mapDay !== 'all' && ll.length > 1) L.polyline(ll, { color: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#8fb4ff', weight: 3, opacity: .75, dashArray: '6 8' }).addTo(map);
  pts.forEach((s, i) => {
    const icon = L.divIcon({ className: 'mk', html: `<span>${mapDay === 'all' ? '' : i + 1}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
    L.marker([s.p.lat, s.p.lng], { icon }).addTo(map)
      .bindPopup(`<b>${esc(s.p.name)}</b><br>${s.main ? esc(s.e.start) + ' · ' : ''}${esc(s.e.title)}<br><a href="${dirUrl(s.p)}" target="_blank" rel="noopener">Cómo llegar</a>`);
  });
  if (ll.length === 1) map.setView(ll[0], 15);
  else if (ll.length) map.fitBounds(ll, { padding: [28, 28] });
  else map.setView([55.95, -3.19], 13);
  // Ubicación actual, si la das.
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition(pos => {
    if (leafletMap !== map) return;
    L.circleMarker([pos.coords.latitude, pos.coords.longitude], { radius: 7, color: '#fff', weight: 2, fillColor: '#2f80ff', fillOpacity: 1 }).addTo(map).bindPopup('Estás aquí');
  }, () => {}, { maximumAge: 60000, timeout: 8000 });
}

/* ---------- Tarjeta de billete (tipo Wallet) ---------- */
const BRANDS = { easyjet: 'easyJet', ryanair: 'Ryanair', scotrail: 'ScotRail', first: 'First Bus', trams: 'Edinburgh Trams' };
const ICON = {
  ticket: '<svg viewBox="0 0 24 24"><path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/><path d="M14 7v10" stroke-dasharray="2 2"/></svg>',
  ref: '<svg viewBox="0 0 24 24"><rect x="3.5" y="6" width="17" height="12" rx="2.5"/><rect x="8.5" y="9" width="7" height="6" rx="1.2"/><path d="M10.5 15v1.5M13.5 15v1.5"/></svg>',
  seat: '<svg viewBox="0 0 24 24"><path d="M7 3.5c1.5 0 2 1 2.3 2.5l1.2 6.5h6a2 2 0 0 1 0 4H9.8a2 2 0 0 1-2-1.7L6.2 6.5"/><path d="M9 20.5h8"/></svg>',
  coach: '<svg viewBox="0 0 24 24"><path d="M3.5 16.5V9.5a2 2 0 0 1 2-2h8.5a6.5 6.5 0 0 1 6.5 6.5v2.5z"/><path d="M14 7.5l3.5 5h3"/></svg>',
  flight: '<svg viewBox="0 0 24 24"><path d="M10.5 13.5 4 12l-1 1.5 6 2.5 2.5 5h1.5l-.5-5.5 5.5-4.5c1.5-1.2 2-3 1-4s-2.8-.5-4 1L10.5 13.5"/></svg>',
};
const ARROW = '<svg class="tk-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17M14 5.5l6.5 6.5-6.5 6.5"/></svg>';
function tkEnd(side, stop, time, tz) {
  return `<div class="tk-end tk-end--${side}">
      <div class="tk-place">${esc(stop.city)}<br>${esc(stop.station)}</div>
      <div class="tk-code">${esc(stop.code)}</div>
      <div class="tk-time">${esc(time)}${tz ? '<small class="tk-tz">h. España</small>' : ''}</div>
    </div>`;
}
function tkStops(e) {
  const t = tripOf(e);
  return { t, dep: t.dep || { code: '', city: t.from, station: '' }, arr: t.arr || { code: '', city: t.to, station: '' } };
}
function ticketCard(e) {
  const { t, dep, arr } = tkStops(e);
  const pdfBtn = PRIVATE && t.pdf ? pdfLink(t.pdf, 'Abrir PDF', 'btn tk-paper-btn', `${dep.city} → ${arr.city}`) : '';
  return `<article class="tk">
      <button class="tk-route" data-pass="${e.id}" aria-label="Ver tarjeta ${esc(dep.city)} → ${esc(arr.city)}">
        ${tkEnd('from', dep, e.start, t.depTz)}${ARROW}${tkEnd('to', arr, e.end, t.arrTz)}
      </button>
      <div class="tk-actions">
        <button class="btn" data-pass="${e.id}">Tarjeta</button>
        ${pdfBtn || `<span class="tk-when">${fmtDay(e.day)} · ${esc(BRANDS[t.operator] || '')}</span>`}
      </div>
    </article>`;
}
function passCard(e) {
  const { t, dep, arr } = tkStops(e);
  const day = new Date(e.day + 'T12:00:00Z');
  const date = `${day.getUTCDate()} ${MON[day.getUTCMonth()].toUpperCase()}`;
  const qr = PRIVATE && t.qr && FILE_URLS[t.qr];
  const third = t.mode === 'flight'
    ? { icon: ICON.flight, label: 'Vuelo', value: (t.service || '').replace(/^\S+\s*/, '') }
    : { icon: ICON.coach, label: t.mode === 'train' ? 'Servicio' : 'Línea', value: t.mode === 'train' ? 'Y49483' : (t.line || '—') };
  const info = PRIVATE && t.mode !== 'local' ? `<div class="tk-info">
      <button class="tk-cell" data-copy="${esc(t.ref || '')}" aria-label="Copiar referencia">${ICON.ref}<b>${esc(t.refLabel || 'Reserva')}</b><span>${esc(t.ref || '—')}</span></button>
      <div class="tk-cell">${ICON.seat}<b>Asiento</b><span>${esc(t.seatNo || '—')}</span></div>
      <div class="tk-cell">${third.icon}<b>${third.label}</b><span>${esc(third.value)}</span></div>
    </div>` : '';
  return `<article class="tk tk--pass">
      <div class="tk-head"><span class="tk-brand">${esc(BRANDS[t.operator] || t.service || '')}</span><span class="tk-date">${date}</span></div>
      <div class="tk-route tk-route--static">${tkEnd('from', dep, e.start, t.depTz)}${ARROW}${tkEnd('to', arr, e.end, t.arrTz)}</div>
      ${qr ? `<div class="tk-qr"><img src="${qr}" alt="Código del billete"></div>` : ''}
      ${info}
      ${PRIVATE && t.extra ? `<p class="tk-cond">${esc(t.extra)}</p>` : ''}
      ${!PRIVATE && t.mode !== 'local' ? `<p class="tk-noqr">Importa tus datos privados para ver la referencia y el asiento.</p>` : ''}
      <p class="tk-cond">${esc(t.service || '')}. ${esc(t.cancel || '')}</p>
    </article>`;
}
function openPass(id) {
  const e = state.events.find(x => x.id === id);
  if (!e) return;
  const { dep, arr } = tkStops(e);
  showPass(`${dep.city} → ${arr.city}`, passCard(e));
}
function showPass(title, body) {
  const p = $('#pass');
  p.innerHTML = `<div class="pass-sheet" role="document">
      <header class="pass-bar">
        <span class="pass-title">${esc(title)}</span>
        <button class="pass-close" data-pass-close aria-label="Cerrar"><span><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg></span></button>
      </header>
      ${body}
    </div>`;
  p.hidden = false; document.body.classList.add('no-scroll');
  p.querySelector('.pass-close').focus({ preventScroll: true });
}
function closePass() {
  const p = $('#pass'); p.hidden = true; p.innerHTML = '';
  document.body.classList.remove('no-scroll');
}

/* ---------- Reservas de actividades ---------- */
function walletBtn(path) {
  if (!path) return '';
  return FILE_URLS[path] ? `<button class="btn btn--gray" data-wallet="${esc(path)}">Wallet</button>` : '';
}
function resCard(id, full) {
  const r = RESERVAS[id];
  const p = placeOf(r.place);
  const ev = state.events.find(e => e.res === id);
  return `<div class="card k-tour res" ${full ? '' : `data-resopen="${id}"`}>
      <div class="ev-type">${fmtDay(r.day)} · ${esc(r.time)}${r.meet ? ` · estar a las ${esc(r.meet)}` : ''}</div>
      <div class="res-title">${esc(r.title)}</div>
      <div class="muted small">${esc(r.who)}${r.dur ? ' · ' + esc(r.dur) : ''}</div>
      ${r.ref ? `<div class="row" style="margin-top:8px"><span class="ref" style="font-size:17px">${esc(r.ref)}</span><span class="spacer"></span><button class="btn btn--gray btn--sm" data-copy="${esc(r.ref)}">Copiar</button></div>` : ''}
      ${full && PRIVATE && r.qr && FILE_URLS[r.qr] ? `<div class="tk-qr" style="margin-top:12px"><img src="${FILE_URLS[r.qr]}" alt="Código QR de la entrada"></div>` : ''}
      ${full ? `<p class="small" style="margin:10px 0 0">${esc(r.where)}</p><p class="small muted" style="margin:6px 0 0">${esc(r.price)}</p>` : `<p class="small muted" style="margin:8px 0 0">${esc(r.price)}</p>`}
      <div class="btn-row">
        ${PRIVATE && r.pdf ? pdfLink(r.pdf, 'Voucher PDF', 'btn', r.title) : ''}
        ${PRIVATE ? walletBtn(r.pkpass) : ''}
        ${p ? `<a class="btn btn--gray" href="${dirUrl(p)}" target="_blank" rel="noopener">Cómo llegar</a>` : ''}
        ${!full ? `<button class="btn btn--gray" data-resopen="${id}">Detalles</button>` : ''}
      </div>
      ${ev && ev.done ? '<p class="small muted" style="margin:8px 0 0">Hecho ✓</p>' : ''}
    </div>`;
}
function openRes(id) {
  if (!RESERVAS[id]) return;
  showPass(RESERVAS[id].title, `<div class="res-pass">${resCard(id, true)}</div>`);
}
async function openWallet(path) {
  const url = FILE_URLS[path];
  if (!url) return;
  // Safari abre los .pkpass con «Añadir a Wallet». Si ya lo tienes, Wallet te lo dirá.
  const a = document.createElement('a');
  a.href = url; a.download = path.split('/').pop();
  document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- Pantalla: Billetes y reservas ---------- */
function renderBilletes() {
  const legs = sorted(state.events.filter(e => isTransport(e) && e.type !== 'local'));
  let html = privateCTA();
  if (PRIVATE && PRIVATE.viajero) html += `<div class="card"><div class="muted small">Viajero</div><div style="font-weight:600">${esc(PRIVATE.viajero)}</div></div>`;
  html += '<h2>Billetes</h2>';
  html += legs.map(ticketCard).join('');
  html += '<h2>Reservas</h2>';
  html += Object.keys(RESERVAS).map(id => resCard(id, false)).join('');
  html += `<p class="note">Sin reserva: Mackintosh House (£12 en la puerta), museo de brujería, mercados, National Museum y Greyfriars.</p>`;
  html += '<h2>Alojamientos</h2>';
  html += Object.values(STAYS).map(stayCard).join('');
  if (PRIVATE) html += `<button class="btn btn--gray btn--danger btn--block" data-act="forget" style="margin-top:14px">Borrar datos privados de este dispositivo</button>`;
  return html;
}

/* ---------- Pantalla: Pendientes ---------- */
function renderPendientes() {
  const n = now();
  const dl = deadlineAlerts({}, state.tasks, n);
  const whenTxt = a => a.when ? `Antes del ${fmtDate(a.when)} ${hhmm(a.when)} · ${relText(a.when - n)}` : '';
  const task = id => SEED_TASKS.find(t => t.id === id) || state.tasks.find(t => t.id === id) || {};
  const extra = a => {
    const t = task(a.id);
    const btns = [];
    if (t.link) btns.push(`<a class="btn btn--gray btn--sm" href="${esc(t.link)}" target="_blank" rel="noopener">${esc(t.linkText || 'Abrir')}</a>`);
    if (t.private === 'tel' && STAYS.glasgow.phone) btns.push(`<a class="btn btn--gray btn--sm" href="tel:${STAYS.glasgow.phone.replace(/\s/g, '')}">Llamar</a>`);
    return btns.length ? `<div class="btn-row btn-row--sm">${btns.join('')}</div>` : '';
  };
  const open = dl.filter(a => !a.done), done = dl.filter(a => a.done);
  let html = '';
  html += `<h2>Por hacer</h2><div class="card">${open.length ? open.map(a => `
    <div class="alert sev-${a.sev}">
      <span class="dot"></span>
      <div><p>${esc(a.text)}</p><div class="when">${whenTxt(a)}</div>${extra(a)}</div>
      <button class="check" data-task="${a.id}" aria-pressed="false" aria-label="Hecho"><span></span></button>
    </div>`).join('') : '<p class="empty">Todo hecho.</p>'}</div>`;
  if (done.length) html += `<h2>Hecho</h2><div class="card">${done.map(a => `
    <div class="alert done sev-done">
      <span class="dot"></span><div><p>${esc(a.text)}</p></div>
      <button class="check" data-task="${a.id}" aria-pressed="true" aria-label="Hecho"><span></span></button>
    </div>`).join('')}</div>`;
  html += `<button class="btn btn--gray btn--block" data-act="add-task" style="margin-top:10px">+ Añadir pendiente</button>`;
  html += `<h2>Bueno saber</h2><div class="card"><ul class="plain-list prose small">${TIPS.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
  return html;
}


/* ---------- Hoja de edición ---------- */
let editing = null;
function openSheet(ev, isNew) {
  editing = { ...ev, _new: !!isNew };
  const opts = Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === ev.type ? 'selected' : ''}>${v}</option>`).join('');
  const dayOpts = tripDays().map(d => `<option value="${d}" ${d === ev.day ? 'selected' : ''}>${fmtDayLong(d)}</option>`).join('');
  const linked = ev.trip ? `<p class="small muted" style="margin:-4px 0 12px">${esc(tripOf(ev).from)} → ${esc(tripOf(ev).to)} · ${esc(tripOf(ev).ref)}</p>` : '';
  $('#sheet').innerHTML = `    <h3>${isNew ? 'Nuevo evento' : 'Editar evento'}</h3>
    ${linked}
    <label class="field"><span>Título</span><input id="f-title" value="${esc(ev.title)}" autocomplete="off"></label>
    <div class="field-row">
      <label class="field"><span>Inicio</span><input id="f-start" type="time" value="${esc(ev.start)}"></label>
      <label class="field"><span>Fin</span><input id="f-end" type="time" value="${esc(ev.end || '')}"></label>
    </div>
    <div class="nudge">
      <button class="btn btn--gray btn--sm" data-nudge="-15">−15</button><button class="btn btn--gray btn--sm" data-nudge="-5">−5</button>
      <button class="btn btn--gray btn--sm" data-nudge="5">+5</button><button class="btn btn--gray btn--sm" data-nudge="15">+15</button>
    </div>
    <div class="field-row">
      <label class="field"><span>Tipo</span><select id="f-type" ${ev.trip || ev.stay ? 'disabled' : ''}>${opts}</select></label>
      <label class="field"><span>Día</span><select id="f-day">${dayOpts}</select></label>
    </div>
    <label class="field"><span>Nota</span><textarea id="f-note" placeholder="Opcional">${esc(ev.note || '')}</textarea></label>
    <div id="sheet-preview" class="sheet-preview"></div>
    <div class="btn-row" style="margin-bottom:8px">
      ${isNew ? '' : `<button class="btn btn--gray btn--danger" data-act="delete">Borrar</button>
      <button class="btn btn--gray" data-act="toggle-done">${ev.done ? 'Desmarcar' : 'Hecho'}</button>`}
    </div>
    <div class="btn-row sheet-actions">
      <button class="btn btn--gray" data-act="close">Cancelar</button>
      <button class="btn" data-act="save">Guardar</button>
    </div>`;
  $('#sheet').hidden = false; $('#backdrop').hidden = false;
  ['f-start', 'f-end', 'f-day'].forEach(id => $('#' + id).addEventListener('input', onStartChange));
  previewEdit();
}
let lastStart = null;
function onStartChange(ev) {
  // Al mover el inicio, el fin se desplaza igual para mantener la duración.
  if (ev && ev.target.id === 'f-start' && lastStart && $('#f-end').value) {
    const delta = toMin($('#f-start').value) - toMin(lastStart);
    if (!isNaN(delta)) $('#f-end').value = fromMin(toMin($('#f-end').value) + delta);
  }
  lastStart = $('#f-start').value;
  previewEdit();
}
function readForm() {
  return {
    ...editing,
    title: $('#f-title').value.trim() || 'Sin título',
    start: $('#f-start').value || '12:00',
    end: $('#f-end').value || '',
    type: $('#f-type').value,
    day: $('#f-day').value,
    note: $('#f-note').value.trim(),
  };
}
/* Vista previa en vivo: recalcula el día con el cambio antes de guardar. */
function previewEdit() {
  if (!editing) return;
  lastStart = $('#f-start').value;
  const draft = readForm();
  const others = state.events.filter(e => e.id !== draft.id);
  const res = analyzeDay(draft.day, [...others, draft], STAYS);
  const mine = res.issues.filter(i => i.ids.includes(draft.id));
  const rel = res.margins.filter(m => m.sev !== 'ok' || isTransport(draft)).slice(0, 4);
  $('#sheet-preview').innerHTML =
    (mine.length ? issuesHTML(mine) : `<div class="issue sev-ok"><span class="dot"></span><p>Sin conflictos con este horario.</p></div>`) +
    (rel.length ? `<div class="margins">${rel.map(m => `<div class="margin sev-${m.sev}"><b>${esc(m.label)}</b><span class="val">${marginVal(m.value)}</span><span class="det">${esc(m.detail)}</span></div>`).join('')}</div>` : '');
}
function closeSheet() { $('#sheet').hidden = true; $('#backdrop').hidden = true; editing = null; lastStart = null; }
function saveSheet() {
  const draft = readForm();
  delete draft._new;
  if (draft.end && toMin(draft.end) < toMin(draft.start) && !isTransport(draft)) {
    toast('La hora de fin es anterior a la de inicio.'); return;
  }
  const before = (analysis[draft.day]?.issues || []).length;
  const i = state.events.findIndex(e => e.id === draft.id);
  if (i >= 0) state.events[i] = draft; else state.events.push(draft);
  save(); reanalyze(); closeSheet(); render();
  const after = analysis[draft.day].issues;
  const bad = after.filter(x => x.sev === 'bad').length;
  toast(after.length > before ? `Atención: ${after.length} aviso(s) en el ${fmtDay(draft.day)}${bad ? `, ${bad} conflicto(s)` : ''}.` :
    after.length ? `Guardado. Siguen ${after.length} aviso(s) en el ${fmtDay(draft.day)}.` : 'Guardado. Día sin conflictos.');
}

/* ---------- Exportar / importar ---------- */
function exportJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `viaje-edimburgo-${isoDay(new Date())}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function importJSON(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const s = JSON.parse(r.result);
      if (s.tipo === 'viaje-edimburgo-privado') {
        importPrivate(s).catch(() => toast('No se han podido guardar los datos en este dispositivo.'));
        return;
      }
      if (!Array.isArray(s.events) || !s.events.every(e => e.id && e.day && e.start && e.type)) throw new Error('formato');
      if (!Array.isArray(s.tasks)) s.tasks = seedState().tasks;
      if (!confirm(`¿Sustituir el itinerario actual por el importado (${s.events.length} eventos)?`)) return;
      state = s; save(); reanalyze(); render(); toast('Itinerario importado.');
    } catch (e) { toast('El archivo no es un itinerario válido.'); }
  };
  r.readAsText(file);
}

/* ---------- Navegación y eventos ---------- */
const SCREENS = { hoy: renderHoy, plan: renderPlan, mapa: renderMapa, billetes: renderBilletes, pendientes: renderPendientes, ciudad: renderCiudad };
const TITLES = { hoy: 'Hoy', plan: 'Planning', mapa: 'Recorrido', billetes: 'Billetes y reservas', pendientes: 'Pendientes', ciudad: 'Ciudad' };
let tab = (() => { try { return localStorage.getItem(TAB_KEY) || 'hoy'; } catch (e) { return 'hoy'; } })();
if (!SCREENS[tab]) tab = 'hoy';

function render() {
  // Recordar qué días del plan están abiertos
  if (openDays) document.querySelectorAll('details.day').forEach(d => d.open ? openDays.add(d.dataset.day) : openDays.delete(d.dataset.day));
  $('#view').innerHTML = SCREENS[tab]();
  $('#topTitle').textContent = TITLES[tab];
  const n = now();
  $('#topSub').textContent = `${fmtDate(n)} · ${hhmm(n)} en Escocia${clockOffset ? ' (simulado)' : ''}`;
  document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  if (tab === 'mapa') initMap(); else if (leafletMap) { leafletMap.remove(); leafletMap = null; }
}
function go(t, opts = {}) {
  tab = t;
  try { localStorage.setItem(TAB_KEY, t); } catch (e) { /* nada */ }
  if (opts.day) { openDays = openDays || new Set(); openDays.add(opts.day); }
  render();
  window.scrollTo(0, 0);
  if (opts.day) {
    const el = document.querySelector(`details[data-day="${opts.day}"]`);
    if (el) el.scrollIntoView({ block: 'start' });
  }
}

document.querySelector('.tabbar').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (b) go(b.dataset.tab);
});
$('#view').addEventListener('click', e => {
  const t = e.target;
  const done = t.closest('[data-done]');
  if (done) {
    const ev = state.events.find(x => x.id === done.dataset.done);
    ev.done = !ev.done; save(); reanalyze(); render(); return;
  }
  const task = t.closest('[data-task]');
  if (task) {
    const tk = state.tasks.find(x => x.id === task.dataset.task);
    tk.done = !tk.done; save(); reanalyze(); render(); return;
  }
  const pdf = t.closest('[data-pdf]');
  if (pdf) { openPdf(pdf.dataset.pdf, pdf.dataset.title); return; }
  const pass = t.closest('[data-pass]');
  if (pass) { openPass(pass.dataset.pass); return; }
  const copy = t.closest('[data-copy]');
  if (copy) {
    const v = copy.dataset.copy;
    (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast(`Copiado: ${v}`), () => toast(v));
    return;
  }
  const md = t.closest('[data-mapday]');
  if (md) { mapDay = md.dataset.mapday; render(); return; }
  const rs = t.closest('[data-res]') || t.closest('[data-resopen]');
  if (rs && !t.closest('a') && !t.closest('[data-pdf]') && !t.closest('[data-copy]') && !t.closest('[data-wallet]')) { openRes(rs.dataset.res || rs.dataset.resopen); return; }
  const wl = t.closest('[data-wallet]');
  if (wl) { openWallet(wl.dataset.wallet); return; }
  const city = t.closest('[data-city]');
  if (city) { currentCity = city.dataset.city; render(); return; }
  const add = t.closest('[data-add]');
  if (add) {
    openSheet({ id: 'u' + Date.now().toString(36), day: add.dataset.add, start: '12:00', end: '13:00', type: 'visit', title: '' }, true);
    return;
  }
  const act = t.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'export') exportJSON();
    if (a === 'import') $('#importFile').click();
    if (a === 'forget' && confirm('¿Borrar los localizadores, los PDF y los datos de alojamiento de este dispositivo?')) forgetPrivate();
    if (a === 'add-task') {
      const text = prompt('¿Qué tienes pendiente?');
      if (text && text.trim()) { state.tasks.push({ id: 'u' + Date.now().toString(36), text: text.trim(), done: false }); save(); render(); }
    }
    if (a === 'reset' && confirm('¿Volver al plan original? Se perderán tus cambios (exporta antes si quieres guardarlos).')) {
      state = seedState(); save(); reanalyze(); render(); toast('Itinerario restaurado.');
    }
    return;
  }
  const goday = t.closest('[data-goday]');
  if (goday) { go('plan', { day: goday.dataset.goday }); return; }
  const gotab = t.closest('[data-go]');
  if (gotab) { go(gotab.dataset.go); return; }
  const evEl = t.closest('[data-ev]');
  if (evEl) {
    const ev = state.events.find(x => x.id === evEl.dataset.ev);
    if (ev) openSheet(ev, false);
  }
});
$('#sheet').addEventListener('click', e => {
  const n = e.target.closest('[data-nudge]');
  if (n) {
    const d = Number(n.dataset.nudge);
    $('#f-start').value = fromMin(toMin($('#f-start').value || '12:00') + d);
    if ($('#f-end').value) $('#f-end').value = fromMin(toMin($('#f-end').value) + d);
    previewEdit(); return;
  }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'close') closeSheet();
  if (a.dataset.act === 'save') saveSheet();
  if (a.dataset.act === 'toggle-done') {
    const ev = state.events.find(x => x.id === editing.id);
    ev.done = !ev.done; save(); reanalyze(); closeSheet(); render();
  }
  if (a.dataset.act === 'delete') {
    if (!confirm(`¿Borrar «${editing.title}»?`)) return;
    const ev = state.events.find(x => x.id === editing.id);
    state.events = state.events.filter(x => x.id !== editing.id);
    save(); reanalyze(); closeSheet(); render();
  }
});
$('#sheet').addEventListener('input', e => { if (['f-title', 'f-type', 'f-note'].includes(e.target.id)) previewEdit(); });
$('#backdrop').addEventListener('click', closeSheet);
$('#pass').addEventListener('click', e => {
  if (e.target.closest('[data-pass-close]') || e.target === $('#pass')) { closePass(); return; }
  const c = e.target.closest('[data-copy]');
  if (c && c.dataset.copy) { const v = c.dataset.copy; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast(`Copiado: ${v}`), () => toast(v)); return; }
  const pdf = e.target.closest('[data-pdf]');
  if (pdf) { openPdf(pdf.dataset.pdf, pdf.dataset.title); return; }
  const wl = e.target.closest('[data-wallet]');
  if (wl) openWallet(wl.dataset.wallet);
});
$('#viewer').addEventListener('click', e => {
  const a = e.target.closest('[data-viewer]');
  if (a && a.dataset.viewer === 'close') closePdf();
  if (a && a.dataset.viewer === 'share') sharePdf();
});
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!$('#viewer').hidden) closePdf(); else if (!$('#pass').hidden) closePass(); else if (editing) closeSheet(); });
$('#importFile').addEventListener('change', e => { if (e.target.files[0]) importJSON(e.target.files[0]); e.target.value = ''; });

/* Cuentas atrás: cada segundo; repinta la pantalla entera cada minuto. */
let lastMinute = -1;
setInterval(() => {
  const n = now();
  document.querySelectorAll('[data-cd]').forEach(el => { el.innerHTML = countdownHTML(Number(el.dataset.cd) - n); });
  if (n.getMinutes() !== lastMinute) {
    if (lastMinute !== -1 && !editing && (tab === 'hoy' || tab === 'pendientes')) { reanalyze(); render(); }
    lastMinute = n.getMinutes();
  }
}, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !editing) { reanalyze(); render(); } });

reanalyze();
render();
loadPrivate().then(ok => {
  if (!ok) return;
  if (!state.privMerged) { mergePrivateIntoState(state, PRIVATE); save(); }
  reanalyze(); render();
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
