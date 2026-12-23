// Textos sobre la imagen. Van dentro de la señal, así que se deforman con la cinta.
const EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const ES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const z = (n, l = 2) => String(Math.floor(n)).padStart(l, '0');
export function dateText(d, f) {
  const D = d.getDate(), M = d.getMonth(), Y = d.getFullYear();
  return f === 'num' ? `${z(D)}.${z(M + 1)}.${Y}` : `${(f === 'en' ? EN : ES)[M]} ${z(D)} ${Y}`;
}
const ampm = d => `${d.getHours() < 12 ? 'AM' : 'PM'} ${String(d.getHours() % 12 || 12).padStart(2, ' ')}:${z(d.getMinutes())}`;
const hms = d => `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
export const counter = s => `${z(s / 3600)}:${z(s / 60 % 60)}:${z(s % 60)}`;

// Devuelve true si se redibujó. o: {style,date,fmt,showDate,status,batt,counter,secs,blink,title,titlePos}
export function drawOSD(cv, w, h, o) {
  const key = JSON.stringify([w, h, o, o.date.getTime() / 1000 | 0]);
  if (cv._k === key) return false; cv._k = key;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d'); g.clearRect(0, 0, w, h);
  const u = Math.min(w, h) / 100, m = 6 * u, vt = n => { g.font = `${n * u}px VT323, monospace`; };
  g.textBaseline = 'alphabetic'; g.fillStyle = '#f4f4ee'; g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowOffsetX = g.shadowOffsetY = .55 * u;
  const put = (s, x, y, al = 'left') => { g.textAlign = al; g.fillText(s, x, y); };
  const tri = (x, y, s) => { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * .9, y - s / 2); g.lineTo(x, y); g.fill(); };
  const dot = (x, y, r) => { g.save(); g.fillStyle = '#e8291e'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore(); };
  const st = o.style, d = o.date;
  const status = (x, y, s) => { vt(s);
    if (o.status === 'play') { put('PLAY', x, y); tri(x + g.measureText('PLAY ').width, y, s * .58 * u); }
    if (o.status === 'rec') { put('REC', x, y); if (o.blink) dot(x + g.measureText('REC ').width + 2 * u, y - s * .29 * u, 2.1 * u); } };
  const batt = (x, y) => { if (!o.batt) return; g.fillRect(x, y, 10 * u, 5 * u); g.fillRect(x - 1.2 * u, y + 1.4 * u, 1.2 * u, 2.2 * u);
    g.clearRect(x + .8 * u, y + .8 * u, 8.4 * u, 3.4 * u); for (let i = 1; i < 3; i++) g.fillRect(x + (1.4 + i * 2.6) * u, y + 1.3 * u, 2 * u, 2.4 * u); };
  if (st === 'vhs') {
    status(m, m + 7 * u, 11); vt(9); if (o.counter) put('SP  ' + counter(o.secs), w - m, m + 7 * u, 'right');
    batt(w - m - 10 * u, m + 11 * u);
    if (o.showDate) { vt(11); put(ampm(d), m, h - m - 9 * u); put(dateText(d, o.fmt), m, h - m); }
  } else if (st === 'hi8') {
    batt(m + 1.2 * u, m + 2 * u); status(w - m - 24 * u, m + 7 * u, 9); vt(8);
    if (o.counter) put(counter(o.secs), w - m, m + 15 * u, 'right');
    if (o.showDate) { vt(9); put(dateText(d, o.fmt), w - m, h - m - 8 * u, 'right'); put(hms(d), w - m, h - m, 'right'); }
  } else if (st === 'dv') {
    batt(m + 1.2 * u, m + 2 * u); status(m, m + 15 * u, 8); vt(7.5);
    if (o.counter) { put(counter(o.secs) + ':' + z(o.blink ? 12 : 24), w - m, m + 6 * u, 'right'); put('60min', w - m, m + 13 * u, 'right'); }
    if (o.showDate) put(dateText(d, o.fmt) + '  ' + hms(d), m, h - m);
  } else if (st === 'tv') {
    g.fillStyle = '#7df25e'; vt(14); put('CH 03', w - m * 1.6, m * 1.3 + 9 * u, 'right'); status(m * 1.6, m * 1.3 + 9 * u, 12);
    if (o.showDate) { vt(10); put(dateText(d, o.fmt), m * 1.6, h - m * 1.4); }
  } else if (st === 'cctv') {
    vt(8); put('CAM 04', m, m + 5 * u); if (o.status !== 'none' && o.blink) dot(m + 23 * u, m + 2.7 * u, 1.6 * u);
    if (o.showDate) { put(dateText(d, o.fmt), w - m, m + 5 * u, 'right'); put(hms(d), w - m, m + 12 * u, 'right'); }
    if (o.counter) put('ENTRADA PRINCIPAL', m, h - m);
  } else if (st === 'stamp') {
    if (o.showDate) { g.shadowColor = '#ff3c00'; g.shadowOffsetX = g.shadowOffsetY = 0; g.shadowBlur = 2.4 * u; g.fillStyle = '#ffb45e';
      g.font = `${5 * u}px DSEG7, monospace`; const Y = z(d.getFullYear() % 100), s = o.fmt === 'num' ? `${z(d.getDate())} ${z(d.getMonth() + 1)} '${Y}` : `'${Y} ${z(d.getMonth() + 1)} ${z(d.getDate())}`;
      put(s, w - m * 1.2, h - m * 1.2, 'right'); g.shadowBlur = 0; }
  } else if (st === 'y2k') {
    vt(7.5); if (o.counter) { put('2.0M  FINE', m, m + 5 * u); put('[ 24 ]', w - m, m + 5 * u, 'right'); } batt(w - m - 10 * u, m + 8 * u);
    if (o.showDate) { g.fillStyle = '#ffd23d'; put(`${d.getFullYear()}/${z(d.getMonth() + 1)}/${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`, w - m, h - m, 'right'); }
  }
  if (o.title) {
    g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowOffsetX = g.shadowOffsetY = .7 * u;
    let s = 14; vt(s); const lines = o.title.split('\n'); const wide = Math.max(...lines.map(l => g.measureText(l).width));
    if (wide > w - 2 * m) { s *= (w - 2 * m) / wide; vt(s); }
    const H = lines.length * s * .85 * u, y = o.titlePos === 'top' ? h * .24 : o.titlePos === 'bottom' ? h * .76 - H + s * u * .6 : h / 2 - H / 2 + s * .6 * u;
    lines.forEach((l, i) => put(l, w / 2, y + i * s * .85 * u, 'center'));
  }
  return true;
}
