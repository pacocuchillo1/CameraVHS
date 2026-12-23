import { PRESETS, PARAMS, KEYS } from './presets.js';
import { Renderer } from './gl.js';
import { drawOSD, dateText } from './osd.js';
import { Sound } from './audio.js';
import * as store from './store.js';
import demo from './demo.js';

const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wait = ms => new Promise(r => setTimeout(r, ms));
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const byId = id => PRESETS.find(p => p.id === id) || PRESETS[0];

// ---------- Ajustes guardados ----------
const DEF = { base: 'vhs', p: { ...PRESETS[0].p }, amount: 1, snd: { ...PRESETS[0].snd }, aspect: '4:3', turned: false, q: 720, mode: 'video', timer: 0,
  mirror: true, frame: true, shake: false, clicks: true, monitor: true, offset: 0, fmt: 'es', osd: true, showDate: true, status: 'play', batt: true, counter: true, title: '', titlePos: 'mid', mine: [] };
let S; try { S = { ...DEF, ...JSON.parse(localStorage.rebobina || '{}') }; } catch { S = { ...DEF }; }
S.title = ''; let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.rebobina = JSON.stringify(S); } catch {} }, 250); };

let toastT; function toast(m, ms = 2600) { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }

// ---------- Motor ----------
const out = $('out'), cam = $('cam'), osdCv = document.createElement('canvas'), snd = new Sound();
let R; try { R = new Renderer(out); } catch (e) { $('start').innerHTML = '<p>Este navegador no tiene WebGL 2. Hace falta iOS 15 o posterior.</p>'; throw e; }
R.onrestore = () => { osdCv._k = ''; stillDirty = true; double = null; };
snd.set = { ...S.snd }; snd.monitor = S.monitor;

let src = { type: 'demo' }, stillDirty = false, facing = 'environment', stream = null, camSeq = 0;
let zoom = 1, zoomV = 0, burst = 0, touch = [0, 0], touching = false, bypass = false, double = null, wantDouble = false;
let rec = null, busy = false, lastSrc = -1, last = 0, wake = null, freeze = false;
const now = () => new Date(Date.now() + S.offset);

function srcSize() {
  if (src.type === 'demo') return [960, 960];
  if (src.type === 'image') return [src.el.width, src.el.height];
  const v = src.el; return [v.videoWidth || 1, v.videoHeight || 1];
}
function aspect() {
  if (S.aspect === 'orig') { const [w, h] = srcSize(); if (src.type === 'image' || src.type === 'video') return clamp(w / h, .4, 2.5); }
  if (S.aspect === '1:1') return 1;
  const a = S.aspect === '16:9' ? 16 / 9 : 4 / 3; let tall;
  if (src.type === 'image' || src.type === 'video') { const [w, h] = srcSize(); tall = h > w; } else tall = innerHeight > innerWidth;
  return tall !== S.turned ? 1 / a : a;
}
const even = n => Math.round(n / 2) * 2;
const dims = short => { const a = aspect(); return a >= 1 ? [even(short * a), short] : [short, even(short / a)]; };
function crop() {
  const [sw, sh] = srcSize(), sa = sw / sh, oa = R.w / R.h; let x = 1, y = 1;
  if (sa > oa) x = oa / sa; else y = sa / oa;
  x /= zoom; y /= zoom; if (src.type === 'camera' && facing === 'user' && S.mirror) x = -x; return [x, y, 0, 0];
}
const zero = new Float32Array(KEYS.length), parr = new Float32Array(KEYS.length);
function params(still) {
  if (bypass) return zero;
  KEYS.forEach((k, i) => { const v = (S.p[k] || 0) * S.amount; parr[i] = clamp(v, PARAMS[i][3], 1); });
  if (still) parr[KEYS.indexOf('trail')] = 0; return parr;
}
function upload() {
  if (src.type === 'demo') R.upload('src', demo(performance.now() / 1000));
  else if (src.type === 'image') { if (stillDirty) { R.upload('src', src.el); stillDirty = false; } }
  else if (src.el.readyState >= 2) R.upload('src', src.el);
}
function osd(w, h) {
  const on = !bypass && (S.osd || S.title), P = byId(S.base), t = performance.now();
  if (!on) return false;
  const d = now(), secs = rec ? recSecs() : 0;
  if (drawOSD(osdCv, w, h, { style: S.osd ? P.osd : 'none', date: d, fmt: S.fmt, showDate: S.showDate, status: S.status, batt: S.batt, counter: S.counter, secs: secs | 0, blink: t % 1000 < 600, title: S.title, titlePos: S.titlePos })) R.upload('osd', osdCv);
  return true;
}
function draw(time, still) {
  const o = osd(R.w, R.h);
  R.draw({ crop: crop(), params: params(still), time, tone: byId(S.base).tone || [1, 1, 1], burst: bypass ? 0 : burst, touch: bypass ? [0, 0] : touch, osd: o, dbl: !!double });
}
function loop(t) {
  requestAnimationFrame(loop);
  if (freeze || document.hidden || R.lost) return;
  const dt = Math.min(.1, (t - last) / 1000); last = t;
  if (zoomV) { zoom = clamp(zoom * Math.exp(zoomV * dt * .9), 1, 8); showZoom(); }
  burst = Math.max(0, burst - dt * 1.7); if (!touching) touch[1] = Math.max(0, touch[1] - dt * 2.2);
  if (rec) $('clock').textContent = `${recSecs() / 60 | 0}:${String(recSecs() % 60 | 0).padStart(2, '0')}`;
  // Cada formato avanza a su propia cadencia
  const step = 1000 / (bypass ? 30 : byId(S.base).fps); if (t - lastSrc < step - 4) return; lastSrc = t - lastSrc > step * 2 ? t : lastSrc + step;
  if (!rec) R.size(...dims(S.q));
  upload(); draw(t / 1000);
}
const showZoom = () => $('zv').textContent = `${zoom < 9.95 ? zoom.toFixed(1).replace(/\.0$/, '').replace('.', ',') : 10}×`;

// ---------- Fuentes: cámara, archivos, muestra ----------
function stopCam() { camSeq++; stream?.getTracks().forEach(t => t.stop()); stream = null; cam.srcObject = null; }
function leaveSource() { snd.off(); if (src.type === 'video') { src.el.pause(); URL.revokeObjectURL(src.el.src); src.el.remove(); } zoom = 1; showZoom(); }
async function openCam() {
  if (!navigator.mediaDevices?.getUserMedia) { toast('Aquí no hay acceso a la cámara. Abre una foto o un video.', 4500); return false; }
  leaveSource(); stopCam(); const id = camSeq; src = { type: 'demo' };
  const video = { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: true };
  let s; try { s = await navigator.mediaDevices.getUserMedia({ video, audio }); }
  catch { try { s = await navigator.mediaDevices.getUserMedia({ video }); toast('Sin micrófono: se grabará sin tu voz.'); }
    catch (e) { toast(e.name === 'NotFoundError' ? 'No encuentro ninguna cámara.' : e.name === 'NotAllowedError' ? 'Falta el permiso de la cámara. Puedes abrir una foto o un video.' : 'La cámara no responde. Ciérrala en otras apps y prueba otra vez.', 5000); return false; } }
  if (id !== camSeq) { s.getTracks().forEach(t => t.stop()); return false; }
  stream = s; cam.srcObject = s; await cam.play().catch(() => {});
  for (let i = 0; i < 60 && !cam.videoWidth; i++) await wait(50);
  if (id !== camSeq) return false;
  s.getVideoTracks()[0].addEventListener('ended', () => { if (stream === s) { stopRec(); toast('La cámara se ha detenido. Toca Girar para volver a abrirla.', 4000); } });
  src = { type: 'camera', el: cam }; if (snd.ctx) snd.from(s); burst = .9; ui(); return true;
}
async function openFile(f) {
  if (!f) return; await snd.start(); const url = URL.createObjectURL(f);
  const isVideo = f.type.startsWith('video') || /\.(mov|mp4|m4v|webm)$/i.test(f.name);
  try {
    if (isVideo) {
      const v = el('video', { playsInline: true, loop: true, src: url, preload: 'auto' }); v.setAttribute('playsinline', ''); v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none;top:0;left:0';
      document.body.append(v); v.load();
      await Promise.race([new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; }), wait(15000).then(() => { throw 0; })]).catch(e => { v.remove(); throw e; });
      leaveSource(); stopCam(); src = { type: 'video', el: v }; snd.fromElement(v); await v.play().catch(() => {}); setMode('video');
    } else {
      const im = new Image(); im.src = url; await im.decode(); const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = el('canvas', { width: Math.round(im.naturalWidth * k), height: Math.round(im.naturalHeight * k) }); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      leaveSource(); stopCam(); src = { type: 'image', el: c }; stillDirty = true; URL.revokeObjectURL(url); setMode('foto');
    }
    S.aspect = 'orig'; burst = .8; $('start').hidden = true; ui(); toast(isVideo ? 'Elige una cinta y pulsa el botón rojo para copiar el video entero.' : 'Elige una cámara y dispara para revelar la foto.', 3800);
  } catch { URL.revokeObjectURL(url); toast('No puedo abrir ese archivo. Prueba con otro.', 4000); }
}

// ---------- Fotos ----------
function snap(short) {
  const w0 = R.w, h0 = R.h; let s = short;
  if (src.type === 'image') s = clamp(Math.min(...srcSize()), 720, 1800);
  R.size(...dims(s)); if (src.type === 'image') stillDirty = true; upload(); draw(performance.now() / 1000 + Math.random() * 50, true);
  const c = el('canvas', { width: R.w, height: R.h }); c.getContext('2d').drawImage(out, 0, 0); R.size(w0, h0); lastSrc = -1; return c;
}
function polaroid(c) {
  const k = Math.min(c.width, c.height), m = k * .07, b = k * .24, o = el('canvas', { width: Math.round(c.width + 2 * m), height: Math.round(c.height + m + b) }), g = o.getContext('2d');
  g.fillStyle = '#f5f2e8'; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, m, m); g.strokeStyle = '#0002'; g.lineWidth = k * .004; g.strokeRect(m, m, c.width, c.height);
  g.fillStyle = '#2b2d3a'; g.textAlign = 'center'; g.font = `${k * .075}px Marker, cursive`; g.fillText(S.title.replace(/\n/g, ' ') || (S.showDate ? dateText(now(), S.fmt).toLowerCase() : ''), o.width / 2, c.height + m + b * .62, c.width); return o;
}
const toBlob = (c, t = 'image/jpeg', q = .93) => new Promise(r => c.toBlob(r, t, q));
function thumb(c) { const n = 240, o = el('canvas', { width: n, height: n }), k = Math.min(c.width, c.height); o.getContext('2d').drawImage(c, (c.width - k) / 2, (c.height - k) / 2, k, k, 0, 0, n, n); return o.toDataURL('image/jpeg', .7); }
async function countdown(n) { for (; n > 0; n--) { $('count').textContent = n; if (S.clicks) snd.click('beep'); await wait(1000); } $('count').textContent = ''; }
function bang() { const f = $('flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); if (S.clicks) snd.click('shutter'); }
async function photo() {
  if (S.timer) await countdown(S.timer);
  if (wantDouble && !double) { // primera toma: se guarda sin efectos ni textos
    bypass = true; const c = snap(720); bypass = false; double = c; R.upload('dbl', c); bang(); toast('Primera exposición lista. Encuadra la segunda y dispara.', 3500); return; }
  const title = S.title, pol = S.frame && byId(S.base).frame === 'polaroid'; if (pol) S.title = '';
  let c = snap(1080); S.title = title; if (pol) c = polaroid(c); bang(); double = null;
  await keep(await toBlob(c), 'foto', thumb(c));
}
async function booth() {
  const shots = []; for (let i = 0; i < 4; i++) { await countdown(i ? 2 : 3); shots.push(snap(720)); bang(); await wait(450); }
  const w = shots[0].width, h = shots[0].height, m = Math.round(w * .06), o = el('canvas', { width: w + 2 * m, height: 4 * h + 5 * m + Math.round(w * .16) }), g = o.getContext('2d');
  g.fillStyle = '#f5f2e8'; g.fillRect(0, 0, o.width, o.height); shots.forEach((s, i) => g.drawImage(s, m, m + i * (h + m)));
  g.fillStyle = '#2b2d3a'; g.textAlign = 'center'; g.font = `${w * .085}px Marker, cursive`; g.fillText(S.title.replace(/\n/g, ' ') || dateText(now(), S.fmt).toLowerCase(), o.width / 2, o.height - w * .08, w);
  await keep(await toBlob(o), 'foto', thumb(o));
}

// ---------- Grabación ----------
const TYPES = ['video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
const recSecs = () => (rec.held + (rec.t0 ? performance.now() - rec.t0 : 0)) / 1000;
async function startRec() {
  if (typeof MediaRecorder === 'undefined' || !out.captureStream) return toast('Este navegador no puede grabar video. Actualiza iOS.', 4500);
  if (S.timer && src.type !== 'video') await countdown(S.timer);
  await snd.start(); R.size(...dims(S.q));
  const cs = out.captureStream(30), st = new MediaStream([...cs.getVideoTracks(), ...snd.dest.stream.getAudioTracks()]);
  const mimeType = TYPES.find(t => MediaRecorder.isTypeSupported(t)); let mr;
  try { mr = new MediaRecorder(st, { mimeType, videoBitsPerSecond: { 480: 6e6, 720: 12e6, 1080: 20e6 }[S.q], audioBitsPerSecond: 160000 }); } catch { mr = new MediaRecorder(st); }
  const r = rec = { mr, cs, chunks: [], held: 0, t0: performance.now(), thumb: '' };
  mr.ondataavailable = e => { if (e.data.size) r.chunks.push(e.data); };
  r.done = new Promise(ok => { mr.onstop = ok; mr.onerror = ok; }); r.done.then(() => finish(r));
  if (src.type === 'video') { const v = src.el; v.pause(); v.loop = false; v.currentTime = 0; await Promise.race([new Promise(ok => v.onseeked = ok), wait(1500)]); v.onended = () => stopRec(); upload(); draw(performance.now() / 1000); await v.play().catch(() => {}); r.t0 = performance.now(); }
  if (S.clicks && src.type !== 'video') snd.click('tape');
  try { mr.start(); } catch { rec = null; cs.getTracks().forEach(t => t.stop()); if (src.type === 'video') { src.el.loop = true; src.el.onended = null; } ui(); return toast('No se pudo empezar a grabar. Prueba con otra calidad.', 4000); }
  burst = 1; setTimeout(() => { if (rec === r) r.thumb = thumb(out); }, 900);
  try { wake = await navigator.wakeLock?.request('screen'); } catch {} ui();
}
function stopRec() {
  const r = rec; if (!r || r.stopping) return; r.stopping = true; r.secs = recSecs(); if (!r.thumb) r.thumb = thumb(out);
  try { if (r.mr.state === 'paused') r.mr.resume(); r.mr.stop(); } catch { finish(r); }
  // WebKit a veces no avisa de que terminó. Si aún no entregó datos (video largo), se le da más tiempo
  setTimeout(() => { if (r.chunks.length) finish(r); else setTimeout(() => finish(r), 40000); }, 6000); if (!r.finished) toast('Guardando…', 6000);
}
async function finish(r) {
  if (r.finished) return; r.finished = true; r.secs ??= recSecs(); rec = null; r.cs.getTracks().forEach(t => t.stop()); wake?.release?.().catch(() => {}); wake = null;
  if (src.type === 'video') { src.el.onended = null; src.el.loop = true; src.el.play().catch(() => {}); }
  if (S.clicks && src.type !== 'video') snd.click('tape'); ui();
  const b = new Blob(r.chunks, { type: (r.chunks[0]?.type || r.mr.mimeType || 'video/mp4').split(';')[0] });
  if (b.size < 2000) return toast('iOS no entregó el video. Cierra la app, ábrela otra vez y vuelve a grabar.', 5500);
  await keep(b, 'video', r.thumb, r.secs);
}
function pauseRec() {
  if (!rec) return; const m = rec.mr;
  if (m.state === 'recording') { m.pause(); rec.held += performance.now() - rec.t0; rec.t0 = 0; if (src.type === 'video') src.el.pause(); }
  else { m.resume(); rec.t0 = performance.now(); burst = 1; if (src.type === 'video') src.el.play(); }
  if (S.clicks) snd.click('tape'); ui();
}

// ---------- Videoteca ----------
let items = [], open = null;
async function keep(blob, type, th, secs) {
  if (!blob) return toast('No se pudo crear la foto. Inténtalo otra vez.');
  const ok = await store.add({ id: `${Date.now()}`, at: Date.now(), type, mime: blob.type, thumb: th, secs, look: byId(S.base).name }, blob);
  await refresh(); toast(ok ? 'En la videoteca. Tócala para pasarla a Fotos.' : 'Hay poco espacio: guárdala en Fotos antes de cerrar.', 3600);
}
async function refresh() {
  items = await store.list(); $('lib').firstElementChild.style.backgroundImage = items[0] ? `url(${items[0].thumb})` : '';
  const g = $('grid'); g.replaceChildren(...items.map(m => { const b = el('button', { className: 'item', type: 'button', onclick: () => view(m) }, el('span', { textContent: (m.secs ? `${m.secs / 60 | 0}:${String(m.secs % 60 | 0).padStart(2, '0')}` : 'Foto') + (m.saved ? ' · Guardada' : '') })); b.style.backgroundImage = `url(${m.thumb})`; b.setAttribute('aria-label', `${m.type}, ${m.look}`); return b; }));
  if (!items.length) g.append(el('p', { textContent: 'Aún no hay nada grabado. Lo que captures aparecerá aquí.' }));
}
let claudeDl = null; window.claude?.use?.('downloads').then(d => { claudeDl = d; }).catch(() => {});
const canShare = f => !window.claude && !!navigator.canShare?.({ files: [f] });
async function view(m) {
  const blob = await store.file(m.id); if (!blob) return toast('No encuentro ese archivo.');
  const d = new Date(m.at), p = n => String(n).padStart(2, '0'), ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('webm') ? 'webm' : 'jpg';
  // El archivo queda listo antes del toque: iOS exige compartir en el mismo gesto
  const f = new File([blob], `Rebobina ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.${ext}`, { type: blob.type });
  const url = URL.createObjectURL(blob); open = { m, f, url }; const sh = canShare(f);
  const n = m.type === 'video' ? el('video', { src: url, controls: true, playsInline: true, loop: true }) : el('img', { src: url, alt: `Foto ${m.look}` });
  $('stage').replaceChildren(n); $('saveItem').textContent = sh ? 'Guardar en Fotos' : 'Descargar'; $('saveHint').textContent = sh ? `En el menú, elige «Guardar ${m.type === 'video' ? 'video' : 'imagen'}».` : '';
  $('viewer').hidden = false; pauseLive(true); if (m.type === 'video') n.play().catch(() => {});
}
function closeView() { $('stage').replaceChildren(); if (open) URL.revokeObjectURL(open.url); open = null; $('viewer').hidden = true; if ($('library').hidden) pauseLive(false); }
function pauseLive(on) { freeze = on; if (src.type === 'video') on ? src.el.pause() : src.el.play().catch(() => {}); }
async function saveItem() {
  const { m, f, url } = open;
  try {
    if (canShare(f)) await navigator.share({ files: [f] });
    else if (window.claude) { if (!claudeDl) return toast('Aquí no se puede descargar.'); await claudeDl.save({ filename: f.name, data: f }); }
    else { const a = el('a', { href: url, download: f.name }); document.body.append(a); a.click(); a.remove(); }
    m.saved = true; await store.mark(m); refresh();
  } catch (e) { if (e?.name !== 'AbortError' && e?.code !== 'declined') toast('No se pudo guardar. Inténtalo otra vez.'); }
}

// ---------- Interfaz ----------
function setMode(m) { S.mode = m; ui(); save(); }
function ui() {
  const c = $('app').classList; c.toggle('rec', !!rec); c.toggle('m-photo', S.mode !== 'video');
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === S.mode));
  document.querySelectorAll('.tape').forEach(b => b.setAttribute('aria-selected', b.dataset.id === S.base));
  $('pause').hidden = !rec; $('pause').textContent = rec?.mr.state === 'paused' ? 'Seguir' : 'Pausa';
  $('shutter').setAttribute('aria-label', rec ? 'Parar' : S.mode === 'video' ? 'Grabar' : 'Hacer foto');
  $('flip').textContent = src.type === 'camera' ? 'Girar' : 'Usar cámara';
}
function choose(id, scroll) {
  const P = byId(id); S.base = P.id; S.p = { ...P.p }; S.snd = { ...P.snd }; S.amount = 1; snd.apply(S.snd); burst = Math.max(burst, .7); ui(); save();
  if (scroll) document.querySelector(`.tape[data-id="${P.id}"]`).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
}
PRESETS.forEach(p => { const b = el('button', { type: 'button', className: `tape k-${p.kind}`, onclick: () => choose(p.id) }, el('b', { textContent: p.name })); b.dataset.id = p.id; b.setAttribute('role', 'option'); ['a', 'b', 'c'].forEach((k, i) => b.style.setProperty(`--${k}`, p.c[i])); $('tapes').append(b); });

const h3 = t => el('h3', { textContent: t }), note = t => el('p', { className: 'note', textContent: t });
function slider(label, get, set, min = 0, max = 1) {
  const o = el('output'), i = el('input', { type: 'range', min: min * 100, max: max * 100, step: 1, ariaLabel: label }); i.value = get() * 100; const sh = () => o.textContent = Math.round(i.value); sh();
  i.oninput = () => { set(i.value / 100); sh(); save(); }; return el('label', { className: 'row' }, label, i, o);
}
function seg(label, opts, get, set) {
  const s = el('div', { className: 'seg' }), up = () => [...s.children].forEach((b, i) => b.setAttribute('aria-pressed', opts[i][0] === get()));
  opts.forEach(([v, t]) => s.append(el('button', { type: 'button', textContent: t, onclick: () => { set(v); up(); save(); } }))); up(); return el('div', { className: 'set' }, el('span', { textContent: label }), s);
}
function check(label, key, fn) { const i = el('input', { type: 'checkbox', checked: S[key] }); i.onchange = async () => { S[key] = i.checked; if (await fn?.(i.checked) === false) { S[key] = i.checked = false; } save(); }; return el('label', { className: 'set' }, label, i); }
const btn = (t, f) => el('button', { type: 'button', className: 'btn', textContent: t, onclick: f });
const panels = {
  fx: ['Efectos', () => {
    const name = el('input', { type: 'text', placeholder: 'Nombre de tu ajuste', maxLength: 24, ariaLabel: 'Nombre de tu ajuste' });
    const mine = el('div', { className: 'btns' }, ...S.mine.map(x => btn(x.name, () => { Object.assign(S, { base: x.base, p: { ...x.p }, snd: { ...x.snd }, amount: x.amount }); snd.apply(S.snd); ui(); save(); panel('fx'); })));
    const groups = [...new Set(PARAMS.map(p => p[2]))].flatMap(g => [h3(g), ...PARAMS.filter(p => p[2] === g).map(([k, l, , mn]) => slider(l, () => S.p[k] || 0, v => { S.p[k] = v; }, mn))]);
    return [slider('Intensidad total', () => S.amount, v => { S.amount = v; }, 0, 1.5), el('div', { className: 'btns' }, btn('Restaurar', () => { choose(S.base); panel('fx'); })), ...groups,
      h3('Mis ajustes'), S.mine.length ? mine : note('Guarda aquí tus mezclas para usarlas otra vez.'), name,
      el('div', { className: 'btns' }, btn('Guardar ajuste', () => { const n = name.value.trim() || `Mezcla ${S.mine.length + 1}`; S.mine = [...S.mine.filter(x => x.name !== n), { name: n, base: S.base, p: { ...S.p }, snd: { ...S.snd }, amount: S.amount }]; save(); panel('fx'); toast('Ajuste guardado.'); }),
        ...(S.mine.length ? [btn('Borrar el último', () => { S.mine = S.mine.slice(0, -1); save(); panel('fx'); })] : []))];
  }],
  text: ['Fecha y textos', () => {
    const d = el('input', { type: 'datetime-local', ariaLabel: 'Fecha y hora' }), show = () => { const n = now(); d.value = new Date(n - n.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }; show();
    d.onchange = () => { const t = new Date(d.value).getTime(); if (!isNaN(t)) { S.offset = t - Date.now(); save(); } };
    const yr = y => btn(y || 'Hoy', () => { if (!y) S.offset = 0; else { const t = new Date(); t.setFullYear(y); S.offset = t - Date.now(); } show(); save(); });
    const ti = el('textarea', { rows: 2, maxLength: 80, placeholder: 'Cumpleaños de Ana', value: S.title, ariaLabel: 'Título' }); ti.oninput = () => { S.title = ti.value; };
    return [d, el('div', { className: 'btns' }, ...[0, 1985, 1989, 1994, 1999, 2004].map(yr)), seg('Formato', [['es', 'DIC 24'], ['en', 'DEC 24'], ['num', '24.12']], () => S.fmt, v => { S.fmt = v; }),
      check('Mostrar textos de la cámara', 'osd'), check('Fecha', 'showDate'), seg('Estado', [['play', 'PLAY'], ['rec', 'REC'], ['none', 'Nada']], () => S.status, v => { S.status = v; }), check('Contador', 'counter'), check('Batería', 'batt'),
      h3('Título en pantalla'), ti, seg('Posición', [['top', 'Arriba'], ['mid', 'Centro'], ['bottom', 'Abajo']], () => S.titlePos, v => { S.titlePos = v; }), note('Cada cámara tiene su propio rótulo. Las de cine no llevan ninguno.')];
  }],
  sound: ['Sonido', () => { const k = (l, key) => slider(l, () => S.snd[key], v => { S.snd[key] = v; snd.apply(S.snd); });
    const m = el('input', { type: 'checkbox', checked: !!S.snd.mute }); m.onchange = () => { S.snd.mute = m.checked; snd.apply(S.snd); save(); };
    return [k('Envejecer', 'age'), k('Siseo de cinta', 'hiss'), k('Motor', 'motor'), el('label', { className: 'set' }, 'Silenciar voces', m), check('Oír el video abierto', 'monitor', v => { snd.speakers(v); }), check('Sonido de los botones', 'clicks'), note('El sonido se envejece al grabar. Lo oirás en la videoteca.')]; }],
  cam: ['Cámara', () => {
    const tr = stream?.getVideoTracks()[0], torch = tr?.getCapabilities?.().torch; const dbl = el('input', { type: 'checkbox', checked: wantDouble }); dbl.onchange = () => { wantDouble = dbl.checked; double = null; if (wantDouble) setMode('foto'); };
    const a = [seg('Formato', [['4:3', '4:3'], ['16:9', '16:9'], ['1:1', '1:1'], ['orig', 'Original']], () => S.aspect, v => { S.aspect = v; }), check('Girar el formato', 'turned'),
      seg('Calidad de video', [[480, '480'], [720, '720'], [1080, '1080']], () => S.q, v => { S.q = v; }), seg('Temporizador', [[0, 'No'], [3, '3 s'], [10, '10 s']], () => S.timer, v => { S.timer = v; })];
    if (torch) { let on = !!tr.getSettings?.().torch; a.push(seg('Linterna', [[false, 'No'], [true, 'Sí']], () => on, v => { on = v; tr.applyConstraints({ advanced: [{ torch: v }] }).catch(() => toast('La linterna no responde.')); })); }
    a.push(el('label', { className: 'set' }, 'Doble exposición (foto)', dbl), check('Marco de la instantánea', 'frame'), check('Espejo en la cámara frontal', 'mirror'), check('Agitar para distorsionar', 'shake', v => !v || askMotion()));
    const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), inst = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    if (ios && !inst && !window.claude) a.push(h3('Instalar en el iPhone'), note('En Safari, toca Compartir y luego «Agregar a inicio». Ábrela una vez con internet y después funcionará sin conexión.'));
    return a;
  }],
};
function panel(k) { const [t, f] = panels[k], y = $('panel').dataset.k === k ? $('pbody').scrollTop : 0; $('panel').dataset.k = k; $('panel').querySelector('h2').textContent = t; $('pbody').replaceChildren(...f()); $('controls').hidden = true; $('panel').hidden = false; $('pbody').scrollTop = y; }
$('closePanel').onclick = () => { document.activeElement?.blur(); $('panel').hidden = true; $('panel').dataset.k = ''; $('controls').hidden = false; };
$('tools').onclick = e => { const k = e.target.dataset?.panel; if (k) panel(k); };
$('dice').onclick = () => {
  const pool = PRESETS.filter(p => p.id !== 'limpia' && p.id !== S.base), a = pool[Math.random() * pool.length | 0], b = pool[Math.random() * pool.length | 0]; choose(a.id, true);
  for (const [k, , g, mn] of PARAMS) if (!['bri', 'con', 'mono', 'pixel', 'poster'].includes(k)) { if (Math.random() < .35 && b.p[k]) S.p[k] = b.p[k]; if (S.p[k]) S.p[k] = clamp(S.p[k] * (.6 + Math.random() * .9), mn, 1); } save(); };
$('import').onclick = $('goFile').onclick = () => { snd.start(); $('file').click(); };
$('file').onchange = e => { const f = e.target.files[0]; openFile(f).finally(() => { e.target.value = ''; }); };
$('goDemo').onclick = () => { snd.start(); $('start').hidden = true; };
async function power() { if (busy) return; busy = true; const p = snd.start(); try { if (S.aspect === 'orig') S.aspect = '4:3'; if (await openCam()) $('start').hidden = true; await p; if (stream && snd.ctx && !snd.node) snd.from(stream); } finally { busy = false; ui(); } }
$('goCam').onclick = power;
$('flip').onclick = () => { if (busy) return; if (src.type === 'camera' && stream?.active) facing = facing === 'user' ? 'environment' : 'user'; power(); };
$('modes').onclick = e => { const m = e.target.dataset.mode; if (m && !busy) setMode(m); };
$('shutter').onclick = async () => {
  if (rec) return stopRec(); if (busy) return; busy = true; snd.start(); $('start').hidden = true;
  try { await (S.mode === 'video' ? startRec() : S.mode === 'foto' ? photo() : booth()); } catch (e) { console.error(e); toast('Algo falló al capturar. Inténtalo otra vez.'); } finally { busy = false; $('count').textContent = ''; }
};
$('pause').onclick = pauseRec;
$('lib').onclick = async () => { await refresh(); $('library').hidden = false; pauseLive(true); };
$('closeLib').onclick = () => { $('library').hidden = true; pauseLive(false); };
$('closeView').onclick = closeView; $('saveItem').onclick = saveItem;
let sure = 0; $('delItem').onclick = async e => { const b = e.currentTarget; if (Date.now() - sure > 3000) { sure = Date.now(); b.textContent = '¿Seguro? Borrar'; setTimeout(() => { b.textContent = 'Borrar'; }, 3000); return; } sure = 0; b.textContent = 'Borrar'; const id = open.m.id; closeView(); await store.del(id); refresh(); };
const hold = (n, on, off) => { n.addEventListener('pointerdown', e => { n.setPointerCapture(e.pointerId); on(); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) n.addEventListener(t, off); };
hold($('before'), () => { bypass = true; }, () => { bypass = false; });
hold($('zt'), () => { zoomV = 1; }, () => { zoomV = 0; }); hold($('zw'), () => { zoomV = -1; }, () => { zoomV = 0; });

// Un dedo deforma la cinta, dos dedos hacen zoom
const pts = new Map(); let pd = 0, pz = 1; const gl = $('glass');
const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
gl.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { pd = dist(); pz = zoom; touching = false; } });
gl.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const mv = Math.hypot(e.clientX - p[0], e.clientY - p[1]);
  if (pts.size >= 2) { pts.set(e.pointerId, [e.clientX, e.clientY]); zoom = clamp(pz * dist() / pd, 1, 8); showZoom(); }
  else if (touching || mv > 8) { touching = true; const r = out.getBoundingClientRect(); touch = [clamp((e.clientY - r.top) / r.height, 0, 1), .9]; } });
for (const t of ['pointerup', 'pointercancel']) gl.addEventListener(t, e => { pts.delete(e.pointerId); if (!pts.size) touching = false; });
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());

let acc; function motion(e) { const a = e.accelerationIncludingGravity; if (!a) return; const n = [a.x || 0, a.y || 0, a.z || 0]; if (acc) { const d = Math.hypot(...n.map((v, i) => v - acc[i])); if (d > 7) { touch = [Math.random(), Math.min(1, d / 18)]; burst = Math.max(burst, Math.min(.8, d / 30)); } } acc = n; }
async function askMotion() { try { if (typeof DeviceMotionEvent === 'undefined') throw 0; if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') throw 0; removeEventListener('devicemotion', motion); addEventListener('devicemotion', motion); return true; } catch { toast('Falta el permiso de movimiento.'); return false; } }
S.shake = false; // iOS pide el permiso de movimiento en cada apertura

document.addEventListener('visibilitychange', () => { if (document.hidden) stopRec(); else { snd.ctx?.resume?.().catch(() => {}); if (src.type === 'camera') { if (!stream?.active || stream.getVideoTracks()[0].readyState === 'ended') openCam(); else cam.play().catch(() => {}); } } });

Promise.all(['VT323', 'Marker', 'DSEG7'].map(f => document.fonts.load(`20px ${f}`, 'A1'))).catch(() => {}).then(() => { osdCv._k = ''; });
showZoom(); ui(); refresh(); requestAnimationFrame(loop);
document.querySelector('.tape[aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
if (!window.claude && 'serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.storage?.persist?.().catch(() => {}); }
