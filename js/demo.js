// Escena de prueba dibujada: atardecer de verano con un coche que pasa
const cv = document.createElement('canvas'); cv.width = 960; cv.height = 960; const g = cv.getContext('2d');
export default function demo(t) {
  const W = 960, R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, C = (c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const s = g.createLinearGradient(0, 0, 0, 600); s.addColorStop(0, '#2d6fb0'); s.addColorStop(.55, '#f0a873'); s.addColorStop(1, '#ffd98a'); g.fillStyle = s; g.fillRect(0, 0, W, W);
  C('#fff3c4', 690, 430, 62);
  g.fillStyle = '#7b6a94'; g.beginPath(); g.moveTo(0, 560); for (let x = 0; x <= W; x += 40) g.lineTo(x, 500 + Math.sin(x * .011) * 38 + Math.sin(x * .031) * 14); g.lineTo(W, 640); g.lineTo(0, 640); g.fill();
  R('#4f8a4a', 0, 590, W, 150); R('#5a5a62', 0, 730, W, 150); R('#6fa35a', 0, 880, W, 80); for (let i = 0; i < 9; i++) R('#e9dfb8', i * 120 + 10, 800, 60, 9);
  R('#f1e4cb', 120, 440, 330, 230); g.fillStyle = '#b8402f'; g.beginPath(); g.moveTo(85, 446); g.lineTo(285, 312); g.lineTo(485, 446); g.fill();
  R('#7a3a22', 256, 550, 66, 120); R('#ffe08a', 156, 500, 70, 62); R('#ffe08a', 352, 500, 70, 62); R('#fff', 188, 500, 5, 62); R('#fff', 384, 500, 5, 62);
  R('#5c3b25', 806, 470, 26, 220); const w = Math.sin(t * 1.3) * 7; for (const [x, y, r] of [[760, 420, 70], [870, 410, 78], [815, 350, 82]]) C('#2f6b3b', x + w, y, r); C('#3f8347', 800 + w, 380, 58);
  for (let i = 0; i < 3; i++) { const x = 560 + i * 42, y = 350 + Math.sin(t * 1.1 + i) * 14 - i * 26; g.strokeStyle = '#eee'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(600, 600); g.stroke(); C(['#e0342b', '#2c7be0', '#f5c51d'][i], x, y, 30); }
  const x = (t * 150) % 1400 - 300; g.fillStyle = '#d3322c'; g.beginPath(); g.roundRect(x, 742, 260, 62, 16); g.fill(); g.beginPath(); g.moveTo(x + 50, 745); g.lineTo(x + 85, 694); g.lineTo(x + 178, 694); g.lineTo(x + 214, 745); g.fill();
  R('#bfe3ee', x + 88, 703, 40, 38); R('#bfe3ee', x + 136, 703, 38, 38); R('#fff6c0', x + 246, 758, 14, 16);
  for (const k of [58, 202]) { C('#1c1c20', x + k, 806, 28); C('#b9b9b9', x + k, 806, 12); }
  return cv;
}
