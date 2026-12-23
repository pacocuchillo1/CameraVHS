// Micrófono o video → filtro de época + ruidos mecánicos → pista para la grabación
export class Sound {
  constructor() { this.set = { age: .7, hiss: .3, motor: 0, mute: false }; this.monitor = true; this.elems = new WeakMap(); }
  async start() {
    if (!this.ctx) this.build();
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 800))]).catch(() => {});
  }
  build() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const G = v => { const g = c.createGain(); g.gain.value = v; return g; };
    this.input = G(1); this.dry = G(0); this.wet = G(1); this.out = G(1); this.dest = c.createMediaStreamDestination();
    const hp = this.hp = c.createBiquadFilter(); hp.type = 'highpass';
    const lp = this.lp = c.createBiquadFilter(); lp.type = 'lowpass';
    const sh = this.sh = c.createWaveShaper(); const cur = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cur[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); } sh.curve = cur;
    const dl = c.createDelay(.1); dl.delayTime.value = .02;
    this.wow = G(0); this.flut = G(0);
    for (const [f, g] of [[.7, this.wow], [6.3, this.flut]]) { const o = c.createOscillator(); o.frequency.value = f; o.connect(g).connect(dl.delayTime); o.start(); }
    this.input.connect(this.dry).connect(this.out); this.input.connect(hp).connect(lp).connect(sh).connect(dl).connect(this.wet).connect(this.out);
    const R = c.sampleRate, loop = (sec, fn) => { const b = c.createBuffer(1, R * sec, R); fn(b.getChannelData(0)); const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.start(); const g = G(0); s.connect(g).connect(this.out); return g; };
    this.hiss = loop(3, d => { let p = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; d[i] = (w - p * .6) * .5; p = w; if (Math.random() < .00002) for (let j = 0; j < 60 && i + j < d.length; j++) d[i + j] += .8 * Math.exp(-j / 12); } });
    this.motor = loop(2, d => { for (let i = 0; i < d.length; i++) { const t = i / R, k = (t * 18) % 1; d[i] = (Math.random() * 2 - 1) * (Math.exp(-k * 26) * .9 + Math.exp(-Math.abs(k - .45) * 40) * .35 + .06) + Math.sin(t * 2 * Math.PI * 90) * .1; } });
    this.out.connect(this.dest); this.apply();
  }
  apply(s) {
    if (s) this.set = { ...s }; if (!this.ctx) return; const a = this.set.age, t = this.ctx.currentTime, k = (p, v) => p.setTargetAtTime(v, t, .05);
    k(this.dry.gain, a < .02 ? 1 : 0); k(this.wet.gain, a < .02 ? 0 : 1 - a * .15);
    k(this.hp.frequency, 30 + a * 270); k(this.lp.frequency, 16000 * Math.pow(.2, a));
    k(this.wow.gain, a * .0016); k(this.flut.gain, a * .00011);
    k(this.hiss.gain, this.set.hiss * .07); k(this.motor.gain, this.set.motor * .16); k(this.input.gain, this.set.mute ? 0 : 1);
  }
  from(stream) { this.off(); if (stream?.getAudioTracks().length) { this.node = this.ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())); this.node.connect(this.input); } }
  fromElement(el) {
    this.off(); let n = this.elems.get(el); if (!n) { n = this.ctx.createMediaElementSource(el); this.elems.set(el, n); }
    this.node = n; n.connect(this.input); this.speakers(this.monitor);
  }
  speakers(on) { this.monitor = on; if (!this.ctx) return; try { this.out.disconnect(this.ctx.destination); } catch {} if (on && this.isElement()) this.out.connect(this.ctx.destination); }
  isElement() { return typeof MediaElementAudioSourceNode !== 'undefined' && this.node instanceof MediaElementAudioSourceNode; }
  off() { this.node?.disconnect(); this.node = null; if (this.ctx) try { this.out.disconnect(this.ctx.destination); } catch {} }
  // Sonidos de los botones (solo altavoz, no entran en la pista)
  click(kind) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const n = (t, len, f, v) => { const b = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
      const s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; q.type = 'bandpass'; q.frequency.value = f; g.gain.value = v; s.connect(q).connect(g).connect(c.destination); s.start(c.currentTime + t); };
    if (kind === 'shutter') { n(0, .05, 2600, .9); n(.07, .07, 1500, .8); for (let i = 0; i < 9; i++) n(.2 + i * .035, .025, 900 + i * 40, .35); }
    else if (kind === 'tape') { n(0, .06, 700, 1.4); n(.09, .1, 380, 1.6); }
    else if (kind === 'beep') { const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = 1900; g.gain.value = .05; o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + .07); }
  }
}
