// Sound made in code: wind, runners on snow and ice, the avalanche, and a small tune for zither.

import { clamp, mulberry } from './util.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
// Original melody in D, six eighths to the bar. [step in eighths, note, length]
const CHORDS = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 59, 62], [45, 52, 57, 61], [50, 57, 62, 66], [52, 59, 64, 67], [43, 50, 59, 62], [45, 52, 57, 64]];
const TUNE = [[0, 74, 2], [2, 73, 1], [3, 69, 3], [6, 71, 1], [7, 74, 1], [8, 78, 1], [9, 76, 3], [12, 74, 2], [14, 71, 1], [15, 67, 3], [18, 69, 2], [20, 73, 1], [21, 76, 3], [24, 78, 1], [25, 81, 2], [27, 78, 1], [28, 74, 2], [30, 79, 2], [32, 78, 1], [33, 76, 3], [36, 74, 1], [37, 71, 1], [38, 67, 1], [39, 71, 3], [42, 73, 1], [43, 76, 1], [44, 73, 1], [45, 74, 3]];

export class Sound {
  constructor() { this.on = true; this.ready = false; }
  start() {
    if (this.ready) { this.ctx.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; let c; try { c = this.ctx = new A(); } catch { return; }
    this.out = c.createGain(); this.out.gain.value = this.on ? 1.4 : 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; this.out.connect(lim).connect(c.destination);
    const n = c.sampleRate * 2, b = (this.noise = c.createBuffer(1, n, c.sampleRate)), d = b.getChannelData(0), r = mulberry(3); for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(0, r()); return { f: fl, g }; };
    this.wind = loop('bandpass', 500, 0.6); this.snow = loop('bandpass', 2400, 0.5); this.icy = loop('bandpass', 5200, 3); this.rumble = loop('lowpass', 90, 0.8);
    this.music = c.createGain(); this.music.gain.value = 0.34; this.music.connect(this.out);
    // a short room for the zither
    const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (r() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); } const rv = c.createConvolver(); rv.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.28; this.music.connect(rv).connect(rg).connect(this.out);
    this.strings = {}; this.next = c.currentTime + 0.2; this.pos = 0; this.ready = true; c.resume?.();
  }
  mute(m) { this.on = !m; if (this.ready) this.out.gain.setTargetAtTime(m ? 0 : 1.4, this.ctx.currentTime, 0.05); }
  pause(p) { if (this.ready) p ? this.ctx.suspend?.() : this.ctx.resume?.(); }
  // plucked string, worked out once per note
  string(m) {
    if (this.strings[m]) return this.strings[m]; const c = this.ctx, sr = c.sampleRate, f = mtof(m), N = Math.round(sr / f), len = Math.round(sr * 1.7), b = c.createBuffer(1, len, sr), o = b.getChannelData(0), r = mulberry(m), l = new Float32Array(N); let p = 0; for (let i = 0; i < N; i++) { p = p * 0.45 + (r() * 2 - 1) * 0.55; l[i] = p; }
    for (let i = 0, k = 0; i < len; i++) { const a = l[k], q = l[(k + 1) % N]; o[i] = a; l[k] = (a * 0.52 + q * 0.48) * 0.9962; k = (k + 1) % N; } for (let i = 0; i < 400; i++) o[len - 1 - i] *= i / 400; return (this.strings[m] = b);
  }
  pluck(m, t, v, to = this.music, rate = 1) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.string(m); s.playbackRate.value = rate; const g = c.createGain(); g.gain.setValueAtTime(v, t); s.connect(g).connect(to); s.start(t); }
  tone(f, t, len, v, type = 'sine', f2) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02); }
  burst(f, q, len, v, type = 'bandpass', f2) { const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + len); fl.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(fl).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len); }
  event(e) {
    if (!this.ready || !this.on) return; const t = this.ctx.currentTime;
    if (e.n === 'letter') { const S = [74, 76, 78, 81, 83, 86, 88, 90]; this.pluck(S[Math.min(e.c - 1, 7)], t, 0.55, this.out); this.tone(mtof(S[Math.min(e.c - 1, 7)] + 12), t, 0.16, 0.05); }
    else if (e.n === 'jump') this.burst(900, 0.8, 0.22, 0.22, 'bandpass', 2600); else if (e.n === 'land') { this.burst(180, 0.7, 0.20, clamp(e.hit * 0.06, 0.05, 0.5), 'lowpass'); this.burst(3200, 0.5, 0.18, clamp(e.hit * 0.03, 0.02, 0.22)); }
    else if (e.n === 'near') this.burst(1300, 2.5, 0.28, 0.20, 'bandpass', 500); else if (e.n === 'scrape' || e.n === 'knock') { this.burst(700, 1.5, 0.16, 0.5); this.tone(170, t, 0.12, 0.25, 'triangle', 90); } else if (e.n === 'splash') this.burst(1500, 0.6, 0.5, 0.45, 'bandpass', 500);
    else if (e.n === 'station') { for (let i = 0; i < 3; i++) for (const [k, v] of [[1, 0.15], [2.4, 0.07], [3.9, 0.04]]) this.tone(620 * k, t + i * 0.24, 1.3, v); [62, 66, 69, 74].forEach((m, i) => this.pluck(m, t + 0.05 + i * 0.07, 0.4, this.out)); }
    else if (e.n === 'crash') { this.burst(260, 0.6, 0.5, 0.9, 'lowpass', 70); this.burst(2400, 0.5, 0.45, 0.35, 'bandpass', 700); this.tone(120, t, 0.3, 0.4, 'triangle', 45); } else if (e.n === 'thud') this.burst(200, 0.7, 0.18, 0.4, 'lowpass');
  }
  frame(g, playing) {
    if (!this.ready) return; const c = this.ctx, t = c.currentTime, k = 0.08, v = playing ? g.v : 4, ground = playing && !g.air ? 1 : 0, edge = Math.min(1, Math.abs(g.st));
    this.wind.g.gain.setTargetAtTime(0.03 + v * 0.0060 + (g.air ? 0.05 : 0), t, k); this.wind.f.frequency.setTargetAtTime(320 + v * 26, t, k);
    this.snow.g.gain.setTargetAtTime(ground * (1 - g.ice) * (0.03 + v * 0.0032 + edge * v * 0.0050 + g.deep * 0.08), t, 0.04); this.snow.f.frequency.setTargetAtTime(1500 + v * 45 - edge * 500, t, k);
    this.icy.g.gain.setTargetAtTime(ground * g.ice * (0.05 + v * 0.0040), t, 0.04); const near = clamp(1 - g.gap / 70, 0, 1); this.rumble.g.gain.setTargetAtTime(playing || g.state === 'crash' ? 0.04 + near * near * 1.3 : 0.02, t, 0.12); this.rumble.f.frequency.setTargetAtTime(70 + near * 130, t, 0.1);
    // music: arpeggio always, melody once she is moving
    const eighth = playing ? 60 / clamp(104 + v * 1.1, 104, 140) / 1.5 : 0.36; let guard = 0;
    while (this.next < t + 0.18 && guard++ < 8) { if (this.next < t - 0.3) this.next = t + 0.05; const p = this.pos % 96, bar = Math.floor((p % 48) / 6), s = p % 6, C = CHORDS[bar]; this.pluck(C[[0, 2, 3, 1, 3, 2][s]], this.next, s === 0 ? 0.5 : 0.26); if (playing || this.pos % 192 > 95) for (const [q, m, l] of TUNE) if (q === p % 48 && (p < 48 || (q * 7) % 5 !== 1)) { this.pluck(m, this.next, 0.44); if (p >= 48 && l > 2) this.pluck(m - 12, this.next, 0.22); } this.pos++; this.next += eighth; }
  }
}
