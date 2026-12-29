// The rules. Runs in fixed steps of 1/60 s with fixed seeds, knows nothing about graphics.

import { mulberry, clamp, lerp, smooth, mod, damp } from './util.js';
import { FEATURES, SECTION, SECTIONS, SLOPE, brookLine, middle, middleSlope, L } from './land.js';

export const STEP = 1 / 60, START = 26, G = 19, CHUNK = 64, HALFWAY = 13;
const PR = 0.42; // half width of the rider

// kind: radius or half extents, height, and what happens on contact
export const KINDS = {
  tree: { hard: true }, rock: { hard: true }, post: { hard: true }, wall: { hard: true },
  log: { h: 0.62, hu: 3.1, hd: 0.3 }, fence: { h: 0.98, hu: 2.05, hd: 0.16, breaks: true },
};

export class Course {
  constructor(land, seed) { this.land = land; this.seed = seed; this.items = []; this.letters = []; this.decor = []; this.next = 0; const r = mulberry(seed); this.ph = [r() * 6.28, r() * 6.28, r() * 6.28]; this.jumps = []; this.version = 0; this.last = -1e9; }
  // a line that can always be ridden
  line(d) { return clamp(5.6 * Math.sin(d / 46 + this.ph[0]) + 2.6 * Math.sin(d / 21 + this.ph[1]) + 1.4 * Math.sin(d / 97 + this.ph[2]), -9, 9); }
  ground(u, d) { return this.land.run(u, d); }
  extend(to) { while (this.next * CHUNK < to) this.make(this.next++); }
  drop(before) { const f = (a) => a.filter((e) => e.d > before); const n = this.items.length + this.decor.length; this.items = f(this.items); this.letters = f(this.letters); this.decor = this.decor.filter((e) => e.d > before - 40); if (n !== this.items.length + this.decor.length) this.version++; }
  busy(d, u, w) { // keep kickers, landings, brooks, relay stations and jump rows clear
    const t = mod(d, L);
    for (const k of FEATURES.kick) if (t > k.d - 9 && t < k.d + k.len + 25 && Math.abs(u - k.u) < k.w / 2 + 2 + w) return true;
    for (const k of FEATURES.brook) if (Math.abs(t - k.d) < 15) return true;
    const s = mod(d + 24, SECTION); if (s < 20 || s > SECTION - 20) return true;
    if (Math.abs(t - 2860) < 18 && Math.abs(u) < 7) return true;
    for (const j of this.jumps) if (Math.abs(d - j) < 19) return true;
    return false;
  }
  add(kind, d, u, o) { const it = { kind, d, u, y: this.ground(u, d), rot: 0, size: 1, r: 0.5, h: 2, id: this.count = (this.count || 0) + 1, ...o }; this.items.push(it); return it; }
  make(k) {
    const r = mulberry((this.seed * 7919 + k * 104729) | 0), d0 = k * CHUNK, sec = Math.floor(mod(d0, L) / SECTION), dist = d0 - START, p = clamp(dist / 5200, 0, 1.25);
    this.version++;
    const arc = (d, u, h, v, vy, n, t0) => { for (let i = 0; i < n; i++) { const t = t0 + (i / (n - 1)) * 0.66, dd = d + v * t; this.letters.push({ d: dd, u: u + (this.line(dd) - this.line(d)) * 0.0, y: h + vy * t - 0.5 * G * t * t + 0.75, k: i }); } };
    const vNow = lerp(15.5, 33, 1 - Math.exp(-Math.max(0, dist) / 3300));
    // kickers get an arc of letters
    for (const f of FEATURES.kick) { const d = d0 - mod(d0, L) + f.d; if (d >= d0 && d < d0 + CHUNK && r() < 0.8) { const lip = this.ground(f.u, f.d + f.len - 0.5); arc(d + f.len, f.u, lip, vNow, 5.2, 6, 0.06); } }
    for (const f of FEATURES.brook) { const d = d0 - mod(d0, L) + f.d; if (d >= d0 && d < d0 + CHUNK) { const a = brookLine(f, f.u) - 3.2; arc(d0 - mod(d0, L) + a, f.u, this.ground(f.u, a), vNow, 4.6, 6, 0.04); } }
    // a relay station near the end of every section
    { const base = Math.floor(d0 / SECTION) * SECTION + 488; if (base >= d0 && base < d0 + CHUNK && base > 100) { const y = this.ground(0, base); this.decor.push({ kind: 'station', d: base, u: 0, y, rot: 0, size: 1 }); for (const s of [-1, 1]) this.add('post', base, s * 7.35, { r: 0.42, h: 6 }); this.stations = (this.stations || []); this.stations.push({ d: base, done: false, name: SECTIONS[Math.floor(mod(base, L) / SECTION)] });
        const s = r() < 0.5 ? -1 : 1; this.decor.push({ kind: 'hut', d: base + 9, u: s * 23.5, y: this.low(s * 23.5, base + 9, 3.4), rot: s > 0 ? -1.75 : 1.75, size: 1 }); if (r() < 0.6) this.decor.push({ kind: 'hut', d: base - 14, u: -s * 26, y: this.low(-s * 26, base - 14, 3.4), rot: -s > 0 ? -1.4 : 1.4, size: 0.82 }); } }
    if (sec === 5) { const b = d0 - mod(d0, L) + 2860; if (b >= d0 && b < d0 + CHUNK) { const y = this.ground(0, b) - 0.05; this.decor.push({ kind: 'barn', d: b, u: 0, y, rot: 0, size: 1 }); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) this.add('wall', b - 4.2 + i * 1.7, s * 4.3, { r: 0.55, h: 5, y }); for (let i = 0; i < 5; i++) this.letters.push({ d: b - 5 + i * 2.6, u: 0, y: y + 0.95, k: i }); } }
    // huts, signposts and cairns beside the run
    if ((sec === 0 || sec === 5) && r() < 0.55) { const s = r() < 0.5 ? -1 : 1, d = d0 + 10 + r() * 40, u = s * (21 + r() * 9); if (mod(d + 24, SECTION) > 70 && mod(d + 24, SECTION) < SECTION - 70 && dist > -20) this.decor.push({ kind: 'hut', d, u, y: this.low(u, d, 3.4), rot: r() * 6.28, size: 0.8 + r() * 0.25 }); }
    if (r() < 0.6) { const s = r() < 0.5 ? -1 : 1, d = d0 + r() * CHUNK, u = s * (13.6 + r() * 1.6); this.decor.push({ kind: r() < 0.5 ? 'cairn' : 'signpost', d, u, y: this.ground(u, d), rot: r() * 6.28, size: 1 }); }
    const nb = sec === 4 ? 9 : 4; for (let i = 0; i < nb; i++) { const s = r() < 0.5 ? -1 : 1, d = d0 + r() * CHUNK, u = s * (15.5 + r() * 22), z = 0.6 + r() * r() * 2.6; this.decor.push({ kind: 'rock' + ((r() * 4) | 0), d, u, y: this.ground(u, d) - z * 0.15, rot: r() * 6.28, size: z, rock: true, tilt: (r() - 0.5) * 0.5 }); }
    if (dist < 44) return;

    // rows that have to be jumped
    const jump = dist > 260 && d0 - this.last > lerp(300, 150, p) && [0, 3, 5, 7, 1].includes(sec) && r() < 0.62;
    if (jump) {
      const d = d0 + 34 + r() * 8; if (!this.busy(d, 0, 6) && mod(d + 24, SECTION) > 46 && mod(d + 24, SECTION) < SECTION - 46) {
        this.last = d; const kind = sec === 0 || sec === 5 ? 'fence' : 'log', w = kind === 'fence' ? 4.25 : 6.3, n = kind === 'fence' ? 6 : 4, off = (r() - 0.5) * 2;
        for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * w + off, dd = d + (r() - 0.5) * 0.8, y = this.ground(u, dd); const e = 0.8, sl = (this.ground(u + e, dd) - this.ground(u - e, dd)) / (2 * e); this.add(kind, dd, u, { y: y + (kind === 'log' ? 0.16 : 0), hu: w / 2, hd: kind === 'log' ? 0.34 : 0.18, h: kind === 'log' ? 0.62 : 0.98, rot: 0, slope: sl, size: 1 }); }
        this.jumps.push(d); const u = this.line(d); arc(d - vNow * 0.36, u, this.ground(u, d), vNow, 7.2, 6, 0.08); } }

    // single obstacles
    const gap = lerp(15.5, 8.6, Math.min(1, p)) * [1.25, 1.0, 1.5, 1.35, 0.95, 1.3, 1.5, 0.92][sec], free = lerp(3.5, 2.7, Math.min(1, p));
    for (let d = d0 + r() * gap; d < d0 + CHUNK; d += gap * (0.75 + r() * 0.5)) {
      const ls = this.line(d), n = 1 + (r() < 0.35 + 0.45 * p ? 1 : 0) + (r() < 0.45 * p ? 1 : 0) + ([1, 4, 7].includes(sec) ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const u = (r() * 2 - 1) * (HALFWAY - 0.5); const q = r();
        let kind = [q < 0.5 ? 'tree' : 'rock', 'tree', q < 0.65 ? 'rock' : 'tree', q < 0.55 ? 'rock' : 'tree', 'rock', q < 0.4 ? 'fence' : q < 0.7 ? 'tree' : 'rock', q < 0.75 ? 'rock' : 'tree', q < 0.85 ? 'tree' : 'rock'][sec];
        const w = kind === 'fence' ? 2.1 : 1; if (Math.abs(u - ls) < free + w || this.busy(d, u, w)) continue;
        if (this.items.some((e) => Math.abs(e.d - d) < 3 && Math.abs(e.u - u) < 2.6)) continue;
        if (this.land.mask(u, d, 1) > 0.3 && kind === 'tree') kind = 'rock';
        if (kind === 'tree') { const s = 5.5 + r() * 6; this.add('tree', d, u, { size: s, r: 0.36 + s * 0.030, h: s, rot: r() * 6.28, tint: r() }); }
        else if (kind === 'rock') { const s = 0.62 + r() * 0.85; this.add('rock', d, u, { size: s, r: s * 0.86, h: s * 0.92, rot: r() * 6.28, v: (r() * 3) | 0, tilt: (r() - 0.5) * 0.4 }); }
        else { const e = 0.8; this.add('fence', d, u, { hu: 2.05, hd: 0.18, h: 0.98, slope: (this.ground(u + e, d) - this.ground(u - e, d)) / (2 * e) }); }
      }
    }
    // letters along the line
    if (r() < 0.72) { const n = 4 + ((r() * 4) | 0), s = 3.3, a = d0 + r() * (CHUNK - n * s), side = r() < 0.25 ? (r() < 0.5 ? -1 : 1) * 1.2 : 0; for (let i = 0; i < n; i++) { const d = a + i * s, u = this.line(d) + side * Math.sin((i / n) * 3.14); const t = mod(d + 24, SECTION); if (this.busy(d, u, 0) && !(t < 20 || t > SECTION - 20)) continue; this.letters.push({ d, u, y: this.ground(u, d) + 0.95, k: i }); } }
  }
  low(u, d, r) { let m = 1e9; for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; m = Math.min(m, this.ground(u + Math.cos(a) * r, d + Math.sin(a) * r)); } return Math.max(m, this.ground(u, d) - 1.1) + 0.05; }
}

export class Game {
  constructor(land) { this.land = land; this.best = 0; this.reset(1); }
  reset(seed) {
    this.seed = seed; this.course = new Course(this.land, seed); this.course.extend(START + 460);
    const u = 0, d = START, y = this.land.run(u, d); Object.assign(this, { t: 0, d, u, y, v: 0, vy: 0, gv: 0, psi: 0, st: 0, air: false, airT: 0, coyote: 0, buffer: 0, gap: 78, state: 'ready', over: 0, why: '', letters: 0, delivered: 0, stations: 0, bonus: 0, near: 0, stun: 0, ice: 0, deep: 0, roll: 0, pitch: 0, crouch: 0, land_: 0, vT: 15.5, events: [], streak: 0, streakT: 0, maxAir: 0, tumble: 0, spin: [0, 0, 0], bikeV: null });
    this.prev = this.snap();
  }
  snap() { return { d: this.d, u: this.u, y: this.y, psi: this.psi, roll: this.roll, pitch: this.pitch, crouch: this.crouch, st: this.st, v: this.v, gap: this.gap, tumble: this.tumble, airT: this.airT }; }
  start() { this.state = 'run'; this.v = 7; }
  get dist() { return Math.max(0, this.d - START); }
  get score() { return Math.floor(this.dist) + this.delivered * 25 + this.bonus; }
  ev(n, o) { this.events.push({ n, ...o }); }

  // input: {steer: -1..1, jump: true in the step it was pressed}
  step(input) {
    this.prev = this.snap(); const dt = STEP, C = this.course; this.t += dt; if (this.state === 'ready') return;
    if (this.state === 'crash') { this.fall(dt); return; }
    const steer = clamp(input.steer || 0, -1, 1); if (input.jump) this.buffer = 0.13; else this.buffer = Math.max(0, this.buffer - dt);
    this.st = damp(this.st, steer, 10, dt); this.stun = Math.max(0, this.stun - dt);
    // surface
    const onIce = !this.air && C.land.mask(this.u, this.d, 1) > 0.4; this.ice = damp(this.ice, onIce ? 1 : 0, 9, dt); const au = Math.abs(this.u); this.deep = this.air ? 0 : smooth(HALFWAY - 0.6, HALFWAY + 2.4, au);
    // speed
    this.vT = lerp(15.5, 33, 1 - Math.exp(-this.dist / 3300)); const want = this.vT * (1 + 0.10 * this.ice) * (1 - 0.34 * this.deep);
    this.v += (want - this.v) * (this.v < want ? 0.62 : 1.5) * dt * (this.air ? 0.2 : 1); this.v -= Math.abs(this.psi) * Math.abs(this.st) * 2.2 * dt * (1 - this.ice); this.v = Math.max(3, this.v);
    // direction
    const grip = this.air ? 1.1 : lerp(7.2, 1.75, this.ice), aim = this.st * 0.54 * (this.stun > 0 ? 0.5 : 1); this.psi = damp(this.psi, aim, grip, dt);
    let du = this.v * Math.sin(this.psi), dd = this.v * Math.cos(this.psi);
    if (au > 15.2) { du -= Math.sign(this.u) * (au - 15.2) * 7; }
    this.u += du * dt; this.d += dd * dt; if (Math.abs(this.u) > 18) { this.u = Math.sign(this.u) * 18; }
    // height
    const g = C.ground(this.u, this.d);
    if (this.air) {
      this.vy -= G * dt; this.y += this.vy * dt; this.airT += dt;
      if (this.y <= g) { const hit = Math.max(0, this.gvAt(g) - this.vy); this.y = g; this.air = false; this.crouch = Math.min(1.2, this.crouch + hit * 0.10); this.gv = 0; this.maxAir = Math.max(this.maxAir, this.airT); if (this.airT > 0.62) { const b = Math.round((this.airT * 30) / 5) * 5; this.bonus += b; this.ev('air', { t: this.airT, b }); } this.ev('land', { hit }); this.airT = 0; this.gLast = g; }
    } else {
      const gv = (g - (this.gLast ?? g)) / dt, free = this.y + (this.gv - G * dt) * dt; this.coyote = 0.09;
      if (free > g + 0.012 && this.gv > 1.6) { this.air = true; this.vy = Math.min(this.gv * 1.06, 8.5) - G * dt; this.y = free; this.airT = 0; this.ev('lift'); } else { this.y = g; this.gv = lerp(this.gv, gv, 0.34); }
    }
    this.gLast = g; this.coyote = Math.max(0, this.coyote - dt);
    if (this.buffer > 0 && (!this.air || (this.coyote > 0 && this.vy < 1)) && this.stun < 0.3) { this.vy = Math.max(0, Math.min(this.gv, 4)) * 0.7 + 7.3; this.air = true; this.airT = 0; this.buffer = 0; this.coyote = 0; this.y += this.vy * dt; this.ev('jump'); }
    if (input.jump === undefined) this.buffer = 0;
    // posture
    const rollT = clamp(-this.st * 0.42 * clamp(this.v / 18, 0.4, 1.15), -0.6, 0.6) * (this.air ? 0.35 : 1); this.roll = damp(this.roll, rollT, 8, dt); this.crouch = damp(this.crouch, this.air ? 0.1 : 0.22 + 0.25 * clamp(this.v / 33, 0, 1) + this.stun * 0.3, 5.5, dt);
    const e = 0.8, hs = this.air ? clamp(this.vy / this.v, -0.45, 0.30) * 0.7 : (C.ground(this.u, this.d + e) - C.ground(this.u, this.d - e)) / (2 * e); this.pitch = damp(this.pitch, clamp(hs, -0.6, 0.5), this.air ? 3.2 : 14, dt);

    // avalanche: a little slower than a clean ride, but it never stops
    this.gap = Math.min(82, this.gap + (dd - this.vT * 0.945) * dt); if (this.gap <= 1.5) { this.end('lawine'); return; }
    this.touch(); if (this.state !== 'run') return;
    // brook: whoever rides in gets wet and slow
    if (!this.air && C.land.mask(this.u, this.d, 2) > 0.5 && this.stun <= 0) { this.ev('splash', { d: this.d, u: this.u }); this.trip(0.5); this.vy = 4.2; this.air = true; this.airT = 0; }
    C.extend(this.d + 460); if ((this.k = (this.k || 0) + 1) % 30 === 0) C.drop(this.d - 45);
    this.streakT -= dt; if (this.streakT <= 0) this.streak = 0;
  }
  gvAt(g) { return clamp((g - (this.gLast ?? g)) / STEP, -9, 9); }
  touch() {
    const C = this.course;
    for (const it of C.items) {
      const dd = it.d - this.d; if (dd > 6 || dd < -4 || it.gone) continue; const du = it.u - this.u, clear = this.y - it.y;
      if (it.hu) { // logs and fences lie across the run
        if (Math.abs(dd) < it.hd + 0.45 && Math.abs(du) < it.hu + 0.15 && !it.hit) { if (clear > it.h * 0.86) { it.over = true; continue; } it.hit = true; if (KINDS[it.kind].breaks) it.gone = true; this.ev('knock', { kind: it.kind, d: it.d, u: this.u, y: it.y }); C.version++; this.trip(it.kind === 'log' ? 0.42 : 0.55); if (it.kind === 'log' && !this.air) { this.vy = 4.8; this.air = true; this.airT = 0; } if (this.state !== 'run') return; }
        else if (it.over && dd < -1 && !it.paid) { it.paid = true; }
        continue; }
      const R = it.r + PR, q = Math.hypot(du, dd * 0.92);
      if (q < R && clear < it.h * 0.9) {
        if (it.hit) continue; const off = Math.abs(du) / R;
        if (off > 0.62 && it.kind !== 'wall') { it.hit = true; this.u -= Math.sign(du) * (R - Math.abs(du) + 0.25); this.psi = -Math.sign(du) * 0.30; this.ev('scrape', { kind: it.kind, d: it.d, u: it.u - Math.sign(du) * it.r, y: it.y }); this.trip(0.6); return; }
        if (it.kind === 'wall') { if (Math.abs(du) > 0.55) { this.u -= Math.sign(du) * (R - Math.abs(du) + 0.05); this.psi *= -0.4; if (!it.hit) { it.hit = true; this.ev('scrape', { kind: 'wall', d: it.d, u: it.u, y: it.y }); this.trip(0.75); } return; } }
        it.hit = true; this.ev('hit', { kind: it.kind, d: it.d, u: it.u, y: it.y }); this.end(it.kind); return; }
      if (!it.near && dd < -0.2 && Math.abs(du) < R + 0.62 && clear < it.h && it.kind !== 'wall' && !it.hit) { it.near = true; this.near++; this.bonus += 10; this.ev('near', { side: Math.sign(du) }); }
    }
    for (const l of C.letters) { if (l.got || Math.abs(l.d - this.d) > 1.1) continue; if (Math.abs(l.u - this.u) < 1.15 && l.y - this.y < 1.95 && l.y - this.y > -0.75) { l.got = true; this.letters++; this.streak++; this.streakT = 1.1; this.ev('letter', { d: l.d, u: l.u, y: l.y, c: this.streak }); } }
    for (const s of C.stations || []) if (!s.done && this.d > s.d) { s.done = true; if (Math.abs(this.u) < 7) { const n = this.letters; this.delivered += n; this.letters = 0; this.stations++; this.gap = Math.min(82, this.gap + 16); this.ev('station', { name: s.name, letters: n, d: s.d }); } else this.ev('missed', { name: s.name }); }
  }
  trip(keep) { this.v *= keep; this.stun = 0.55; this.crouch = 1; this.ev('trip'); if (this.gap < 6) this.end('lawine'); }
  end(why) { this.state = 'crash'; this.why = why; this.over = 0; this.vCrash = this.v; this.tumble = 0; if (!this.air) this.vy = why === 'lawine' ? 1 : 5.2; this.air = true; this.v *= why === 'lawine' ? 0.9 : 0.42; this.ev('crash', { why }); }
  fall(dt) { // she rolls on through the snow while the avalanche catches up
    this.over += dt; this.v = damp(this.v, 0, 1.5, dt); this.d += this.v * Math.cos(this.psi) * dt; this.u += this.v * Math.sin(this.psi) * dt; const g = this.course.ground(this.u, this.d); this.vy -= G * dt; this.y += this.vy * dt; if (this.y < g) { this.y = g; if (this.vy < -2.5) { this.ev('thud', { hit: -this.vy }); this.vy *= -0.32; } else this.vy = 0; }
    this.tumble += dt * (1.2 + this.v * 0.75); this.gap = Math.max(-30, this.gap - (this.vT * 0.945 + 9) * dt); this.course.extend(this.d + 300);
  }
}

// Rides by itself. Used for the test run of the screenshot script.
export function autopilot(g) {
  const C = g.course, look = g.d + g.v * 0.62; let u = C.line(look), jump = false;
  for (const it of C.items) if (it.hu && !it.gone && Math.abs(it.u - g.u) < it.hu + 0.5) { const t = (it.d - g.d) / Math.max(4, g.v); if (t > 0.10 && t < 0.24 && !g.air) jump = true; }
  const st = mod(look + 24, SECTION); if (st > SECTION - 75 || st < 8) u = clamp(u, -4, 4); const tb = mod(look, L); if (Math.abs(tb - 2860) < 34) u = 0;
  return { steer: clamp((u - g.u) * 0.30 - g.psi * 0.55, -1, 1), jump };
}
