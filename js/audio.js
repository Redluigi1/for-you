/* All sound is generated: rain is filtered noise, the leaves are small plucked notes. */
const PENTA = [0, 2, 4, 7, 9];

export class Sound {
  constructor() { this.ctx = null; this.on = false; this.lastPluck = 0; this.rainLevel = 1; }

  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // soft reverb from a generated impulse
    const len = ctx.sampleRate * 2.6;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    this.verb = ctx.createConvolver();
    this.verb.buffer = ir;
    this.verbGain = ctx.createGain();
    this.verbGain.gain.value = 0.55;
    this.verb.connect(this.verbGain).connect(this.master);

    // rain: two noise layers
    const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < nd.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
      nd[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
    const mk = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    const src1 = ctx.createBufferSource(); src1.buffer = nb; src1.loop = true;
    const src2 = ctx.createBufferSource(); src2.buffer = nb; src2.loop = true; src2.playbackRate.value = 0.7;
    const hiss = mk('bandpass', 2600, 0.5), body = mk('lowpass', 500, 0.7);
    const g1 = ctx.createGain(); g1.gain.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.9;
    src1.connect(hiss).connect(g1).connect(this.rainGain);
    src2.connect(body).connect(g2).connect(this.rainGain);
    this.rainGain.connect(this.master);
    src1.start(); src2.start(ctx.currentTime + 0.37);
    this.setRain(this.rainLevel);
  }

  setOn(v) {
    this.on = v;
    if (v) this.start();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.master.gain.setTargetAtTime(v ? 0.9 : 0, this.ctx.currentTime, 0.4);
  }

  setRain(v) {
    this.rainLevel = v;
    if (!this.ctx) return;
    this.rainGain.gain.setTargetAtTime(v * 0.32, this.ctx.currentTime, 0.5);
  }

  note(freq, when = 0, vol = 0.05, decay = 1.8) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq * 2.003;
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    o1.connect(g); o2.connect(g2).connect(g);
    g.connect(this.master); g.connect(this.verb);
    o1.start(t); o2.start(t); o1.stop(t + decay + 0.1); o2.stop(t + decay + 0.1);
  }

  pluck(i) {
    if (!this.ctx || !this.on) return;
    const now = performance.now();
    if (now - this.lastPluck < 85) return;
    this.lastPluck = now;
    const step = PENTA[i % 5] + 12 * (Math.floor(i / 5) % 3);
    this.note(293.66 * Math.pow(2, step / 12), 0, 0.035, 1.6);
  }

  chime() { [0, 7, 12, 16].forEach((s, k) => this.note(293.66 * Math.pow(2, s / 12), k * 0.11, 0.05, 2.6)); }

  dawn() {
    // a slow open chord, D major add9, rolled
    [-12, 0, 4, 7, 14, 19].forEach((s, k) => this.note(293.66 * Math.pow(2, s / 12), k * 0.28, 0.045, 5));
  }
}
