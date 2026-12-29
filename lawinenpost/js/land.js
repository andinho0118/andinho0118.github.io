// The mountain: ridged noise, 100,000 raindrops of erosion, rock ledges, the run carved into it,
// the forest, and everything the shaders need from the same height data (slope, occlusion, far shadow).
// Works on the CPU in small slices so that the loading bar keeps moving.
//
// Coordinates: d = metres downhill along the run, x = metres to the right, u = x minus the middle of the run.
// Heights are stored without the constant fall of the slope; the drawn height is h - SLOPE * d.

import { Noise, mulberry, clamp, lerp, smooth, mod } from './util.js';

export const L = 4096;               // the mountain repeats after this many metres
export const SLOPE = 900 / 4096;     // average fall of the run
export const N = 1024, CELL = 4, HALF = 2048;
export const TU = 128, TUC = 0.75, TD = 4096;   // map of the run: 0.75 m across, 1 m along
export const SECTION = 512;
export const SECTIONS = ['Oberalm', 'Zirbenwald', 'Eishang', 'Wildbach', 'Blockfeld', 'Heustadel', 'Gratweg', 'Schattwald'];

const K = (Math.PI * 2) / L;
export const C1 = [38, 4, 0.6], C2 = [13, 7, 2.1], C3 = [4.5, 11, 4.0];
export const middle = (d) => C1[0] * Math.sin(C1[1] * K * d + C1[2]) + C2[0] * Math.sin(C2[1] * K * d + C2[2]) + C3[0] * Math.sin(C3[1] * K * d + C3[2]);
export const middleSlope = (d) => K * (C1[0] * C1[1] * Math.cos(C1[1] * K * d + C1[2]) + C2[0] * C2[1] * Math.cos(C2[1] * K * d + C2[2]) + C3[0] * C3[1] * Math.cos(C3[1] * K * d + C3[2]));
const base = (d) => 6 * Math.sin(3 * K * d + 1) + 3.2 * Math.sin(8 * K * d + 0.3) + 1.1 * Math.sin(21 * K * d + 2);

// Fixed features of the run. d is measured from the start of the tile.
export const FEATURES = {
  kick: [
    { d: 214, u: 2, w: 9, h: 0.95, len: 9 }, { d: 356, u: -4, w: 9, h: 1.05, len: 9 },
    { d: 812, u: 3, w: 9, h: 1.1, len: 9 },
    { d: 2170, u: -3, w: 10, h: 1.2, len: 10 }, { d: 2378, u: 4, w: 9, h: 1.15, len: 9 },
    { d: 2650, u: 0, w: 11, h: 1.0, len: 9 }, { d: 2958, u: -4, w: 9, h: 1.15, len: 9 },
    { d: 3208, u: 3, w: 10, h: 1.3, len: 10 }, { d: 3334, u: -3, w: 11, h: 1.5, len: 11 }, { d: 3482, u: 2, w: 10, h: 1.2, len: 10 },
    { d: 3700, u: 0, w: 9, h: 1.0, len: 9 },
  ],
  brook: [{ d: 1652, p: 0.4, u: 0 }, { d: 1776, p: 2.0, u: -3 }, { d: 1902, p: 4.1, u: 3 }, { d: 3792, p: 1.2, u: 0 }],
  ice: [
    { a: 1082, b: 1176, u: 1, w: 13 }, { a: 1240, b: 1324, u: -3, w: 11 }, { a: 1386, b: 1458, u: 2, w: 14 },
    { a: 2806, b: 2850, u: 3, w: 8 }, { a: 3906, b: 3968, u: -1, w: 11 },
  ],
};
export const brookLine = (b, u) => b.d + 0.22 * u + 1.6 * Math.sin(u * 0.21 + b.p);

export class Land {
  constructor() {
    this.h = new Float32Array(N * N);          // mountain height, x by d
    this.track = new Float32Array(TU * TD);    // height of the run
    this.trackM = new Uint8Array(TU * TD * 4); // packed snow, ice, water, spare
    this.slope = null; this.shadow = null; this.trackN = null; this.forest = null; this.trees = null;
  }

  // ---- lookups used by the game ----
  mountain(x, d) {
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fd = mod(d, L) / CELL;
    const i = Math.floor(fx), j = Math.floor(fd), a = fx - i, b = fd - j, j1 = (j + 1) % N, h = this.h;
    const p = h[j * N + i], q = h[j * N + i + 1], r = h[j1 * N + i], s = h[j1 * N + i + 1];
    return (p + (q - p) * a) * (1 - b) + (r + (s - r) * a) * b;
  }
  run(u, d) {
    const fu = clamp(u / TUC + TU / 2, 0, TU - 1.001), fd = mod(d, TD);
    const i = Math.floor(fu), j = Math.floor(fd), a = fu - i, b = fd - j, j1 = (j + 1) % TD, h = this.track;
    const p = h[j * TU + i], q = h[j * TU + i + 1], r = h[j1 * TU + i], s = h[j1 * TU + i + 1];
    return (p + (q - p) * a) * (1 - b) + (r + (s - r) * a) * b;
  }
  height(x, d) {
    const u = x - middle(d), au = Math.abs(u);
    if (au < 46) return this.run(u, d);
    return this.mountain(x, d);
  }
  mask(u, d, c) {
    const i = Math.round(clamp(u / TUC + TU / 2, 0, TU - 1)), j = Math.floor(mod(d, TD));
    return this.trackM[(j * TU + i) * 4 + c] / 255;
  }

  // ---- building ----
  *build(sun, opt = {}) {
    const drops = opt.drops ?? 100000;
    const n1 = new Noise(11), n2 = new Noise(23), n3 = new Noise(37);
    this.n1 = n1; this.n2 = n2;
    const h = this.h;

    // 1. Ridged noise, seven octaves, shaped so that the right side climbs to the summits
    //    and the left side falls away towards the sea of fog.
    for (let j = 0; j < N; j++) {
      const d = j * CELL, mid = middle(d), bd = base(d);
      for (let i = 0; i < N; i++) {
        const x = i * CELL - HALF, u = x - mid;
        const wx = x + 70 * n1.get(x / 512 + 9.3, d / 512, 256, 8), wd = d + 70 * n1.get(x / 512 + 3.1, d / 512 + 4.7, 256, 8);
        let amp = 1, f = 1 / 1024, sum = 0, w = 1;
        let per = 4;
        for (let o = 0; o < 7; o++) {
          let r = 1 - Math.abs(n2.get(wx * f + o * 17.3, wd * f, 256, per)) * 1.55;
          if (r < 0) r = 0;
          r *= r * w; w = clamp(r * 1.9, 0, 1); sum += r * amp; amp *= 0.5; f *= 2; per *= 2;
        }
        const ridge = sum * 0.62;                                     // 0 .. about 1
        let m;
        if (u >= 0) {
          const v = Math.max(0, u - 26), s = smooth(0, 1150, v);
          const crest = 1 - 0.55 * smooth(1300, 2000, v);
          m = (Math.pow(s, 1.2) * 780 + v * 0.045) * crest + (ridge - 0.42) * (9 + 560 * smooth(20, 900, v)) * smooth(0, 70, v) * crest;
          m += Math.max(0, n1.get(d / 512 + 0.5, 7.7, 8, 256) + 0.15) * 95 * smooth(50, 170, v) * (1 - smooth(260, 620, v)); // cliffs close to the run
        } else {
          const v = Math.max(0, -u - 24), s = smooth(0, 860, v);
          m = -Math.pow(s, 1.12) * 640 - v * 0.05;
          const spur = Math.pow(clamp(n1.get(d / 585.14 + 2.2, x / 900 + 5.5, 7, 256) * 1.6 + 0.12, 0, 1), 1.4);
          m += spur * 190 * smooth(40, 210, v) * (1 - smooth(420, 900, v));
          m += (ridge - 0.42) * (7 + 210 * smooth(20, 420, v)) * smooth(0, 60, v);
        }
        h[j * N + i] = bd + m;
      }
      if ((j & 31) === 31) yield 0.02 + 0.3 * (j / N);
    }

    // 2. Rain. Two thirds before the ledges are cut, the rest after, so that gullies run through them.
    yield* this.rain(Math.round(drops * 0.66), 101, 0.32, 0.5);
    this.ledges();
    yield 0.52;
    yield* this.rain(Math.round(drops * 0.34), 202, 0.53, 0.62);

    // 3. The run.
    yield* this.carve(n1, n3);
    this.writeBack();
    yield 0.72;

    // 4. Slope, occlusion and long shadows from the finished heights.
    this.makeSlope();
    yield 0.78;
    this.occlusion();
    yield 0.84;
    this.castShadow(sun);
    yield 0.88;
    this.plant(n1, n2);
    yield 0.95;
    this.forestShade(sun);
    this.pyramid();
    yield 1;
  }

  // Droplet erosion: every drop runs downhill, picks up rock where it is fast and drops it where it slows down.
  *rain(count, seed, p0, p1) {
    const h = this.h, r = mulberry(seed), W = N;
    const R = 2, bx = [], by = [], bw = []; let ws = 0;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const q = Math.hypot(x, y); if (q <= R) { bx.push(x); by.push(y); const w = R + 0.4 - q; bw.push(w); ws += w; } }
    for (let i = 0; i < bw.length; i++) bw[i] /= ws;
    const fall = SLOPE * CELL;
    for (let k = 0; k < count; k++) {
      let px = 80 + r() * (W - 170), py = r() * N, dx = 0, dy = 0, sp = 1, water = 1, sed = 0;
      for (let life = 0; life < 44; life++) {
        const ix = px | 0, iy = py | 0, a = px - ix, b = py - iy;
        const y0 = iy * W, y1 = ((iy + 1) % N) * W;
        const hNW = h[y0 + ix], hNE = h[y0 + ix + 1], hSW = h[y1 + ix], hSE = h[y1 + ix + 1];
        const gx = (hNE - hNW) * (1 - b) + (hSE - hSW) * b;
        const gy = (hSW - hNW) * (1 - a) + (hSE - hNE) * a - fall;
        const h0 = hNW * (1 - a) * (1 - b) + hNE * a * (1 - b) + hSW * (1 - a) * b + hSE * a * b;
        dx = dx * 0.12 - gx * 0.88; dy = dy * 0.12 - gy * 0.88;
        const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        const nx = px + dx; let ny = py + dy;
        if (nx < 4 || nx > W - 6) break;
        const jx = nx | 0, wy = ((ny % N) + N) % N, jy = wy | 0, a2 = nx - jx, b2 = wy - jy, z0 = jy * W, z1 = ((jy + 1) % N) * W;
        const h1 = (h[z0 + jx] * (1 - a2) + h[z0 + jx + 1] * a2) * (1 - b2) + (h[z1 + jx] * (1 - a2) + h[z1 + jx + 1] * a2) * b2;
        const dh = h1 - h0 - fall * dy;
        const cap = Math.max(-dh * sp * water * 0.9, 0.02);
        if (sed > cap || dh > 0) {
          const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.22;
          sed -= dep;
          h[y0 + ix] += dep * (1 - a) * (1 - b); h[y0 + ix + 1] += dep * a * (1 - b);
          h[y1 + ix] += dep * (1 - a) * b; h[y1 + ix + 1] += dep * a * b;
        } else {
          const ero = Math.min((cap - sed) * 0.32, -dh);
          for (let q = 0; q < bw.length; q++) { const cy = (iy + by[q] + N) % N; h[cy * W + ix + bx[q]] -= ero * bw[q]; }
          sed += ero;
        }
        sp = Math.sqrt(Math.max(0, sp * sp - dh * 0.55)); if (sp > 6) sp = 6;
        water *= 0.975; px = nx; py = wy;
      }
      if ((k & 4095) === 4095) yield p0 + (p1 - p0) * (k / count);
    }
  }

  // Steep walls break into level ledges. The strata are level in the real world, so the fall of the run is taken out.
  ledges() {
    const h = this.h, T = 18, src = h.slice(), n = this.n1;
    for (let j = 0; j < N; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, up = ((j + N - 1) % N) * N + i, dn = ((j + 1) % N) * N + i;
      const sx = (src[k + 1] - src[k - 1]) / (2 * CELL), sd = (src[dn] - src[up]) / (2 * CELL) - SLOPE;
      const steep = smooth(0.75, 1.35, Math.hypot(sx, sd));
      if (steep <= 0) continue;
      const d = j * CELL, x = i * CELL - HALF;
      const warp = 5 * n.get(x / 128, d / 128, 256, 32);
      const y = src[k] - SLOPE * d + warp, q = y / T, f = q - Math.floor(q);
      const t = f < 0.42 ? f * 0.28 : lerp(0.1176, 1, Math.pow((f - 0.42) / 0.58, 0.85));
      h[k] = src[k] + (t - f) * T * steep * 0.85;
    }
  }

  *carve(n1, n3) {
    const T = this.track, M = this.trackM;
    for (let j = 0; j < TD; j++) {
      const d = j, mid = middle(d), bd = base(d), sec = Math.floor(d / SECTION);
      const kicks = FEATURES.kick.filter((k) => d > k.d - 2 && d < k.d + k.len + 5);
      const brooks = FEATURES.brook.filter((k) => Math.abs(d - k.d) < 34);
      const ices = FEATURES.ice.filter((k) => d > k.a - 8 && d < k.b + 8);
      const calm = smooth(0, 60, d) * (1 - smooth(4070, 4096, d)) + 0.0;
      for (let i = 0; i < TU; i++) {
        const u = (i - TU / 2) * TUC, au = Math.abs(u), k = j * TU + i;
        let ice = 0, water = 0;
        for (const c of ices) {
          const wob = 2.6 * n3.get(d / 16, u / 14 + 8, 256, 256) + 1.1 * n3.get(d / 4, u / 5 + 3, 1024 & 255 || 256, 256);
          const e = Math.min(d - c.a, c.b - d) * 0.45, s = c.w - Math.abs(u - c.u);
          ice = Math.max(ice, smooth(0, 0.7, Math.min(e, s) + wob));
        }
        let y = bd;
        y += 0.62 * n1.get(d / 24.38, u / 21 + 40, 168, 256) * (0.35 + 0.65 * calm);
        y += 0.17 * n3.get(d / 5.69, u / 5.2 + 20, 720 & 255, 256) * (1 - ice);
        y -= 0.12 * ice;
        y -= 0.35 * (1 - smooth(0, 10, au));                    // the run lies in a shallow trough
        y += 2.3 * smooth(11.5, 18.5, au) + 0.03 * Math.max(0, au - 18); // banks
        for (const c of kicks) {
          const t = (d - c.d) / c.len, side = 1 - smooth(c.w * 0.5 - 1.2, c.w * 0.5 + 1.0, Math.abs(u - c.u));
          if (t > 0) y += c.h * side * (t < 1 ? t * t * (1.6 - 0.6 * t) : 1 - smooth(0, 2.4, d - c.d - c.len));
        }
        for (const c of brooks) {
          const t = d - brookLine(c, u), a = Math.abs(t);
          const cut = 1 - smooth(1.5, 2.9, a);
          if (t < 0) { const q = clamp((t + 12) / 9.2, 0, 1); y += 0.85 * q * q * (1 - smooth(5.5, 8.5, Math.abs(u - c.u))) * (1 - cut); }
          if (cut > 0) { const bed = y - 1.5 * cut; const lvl = bd - 0.95; if (bed < lvl && a < 2.6) { y = lvl; water = 1; } else y = bed; }
        }
        const m = 1 - smooth(19, 44, au);
        const mt = m < 1 ? this.mountain(mid + u, d) : 0;
        T[k] = m < 1 ? lerp(mt, y, m) : y;
        const pack = clamp(1 - smooth(4.5, 8.5, Math.abs(u + 2.2 * n1.get(d / 64, 3.3, 64, 256))) + 0.25 * n3.get(d / 4, u / 3, 256, 256), 0, 1);
        M[k * 4] = pack * 255; M[k * 4 + 1] = ice * 255 * (water ? 0 : 1); M[k * 4 + 2] = water * 255;
        M[k * 4 + 3] = 255 * smooth(13, 24, au);
      }
      if ((j & 255) === 255) yield 0.62 + 0.09 * (j / TD);
    }
  }

  // The coarse mountain map takes over the heights of the run so that both agree where they meet.
  writeBack() {
    const h = this.h;
    for (let j = 0; j < N; j++) {
      const d = j * CELL, mid = middle(d);
      const i0 = Math.ceil((mid - 47 + HALF) / CELL), i1 = Math.floor((mid + 47 + HALF) / CELL);
      for (let i = i0; i <= i1; i++) h[j * N + i] = this.run(i * CELL - HALF - mid, d);
    }
  }

  makeSlope() {
    const h = this.h, s = (this.slope = new Float32Array(N * N * 4));
    for (let j = 0; j < N; j++) {
      const up = ((j + N - 1) % N) * N, dn = ((j + 1) % N) * N, r = j * N;
      for (let i = 0; i < N; i++) {
        const l = Math.max(0, i - 1), q = Math.min(N - 1, i + 1), k = (r + i) * 4;
        s[k] = (h[r + q] - h[r + l]) / ((q - l) * CELL);
        s[k + 1] = (h[dn + i] - h[up + i]) / (2 * CELL);
        s[k + 2] = 1; s[k + 3] = 0;
      }
    }
    const t = this.track, n = (this.trackN = new Float32Array(TU * TD * 2));
    for (let j = 0; j < TD; j++) {
      const up = ((j + TD - 1) % TD) * TU, dn = ((j + 1) % TD) * TU, r = j * TU, ms = middleSlope(j);
      for (let i = 0; i < TU; i++) {
        const l = Math.max(0, i - 1), q = Math.min(TU - 1, i + 1), k = (r + i) * 2;
        const su = (t[r + q] - t[r + l]) / ((q - l) * TUC);
        n[k] = su; n[k + 1] = (t[dn + i] - t[up + i]) / 2 - su * ms;  // slope along d at fixed x
      }
    }
  }

  occlusion() {
    const h = this.h, s = this.slope, M = N / 2, ao = new Float32Array(M * M), cu = new Float32Array(M * M);
    const steps = [2, 5, 12, 28, 60], dirs = [];
    for (let a = 0; a < 8; a++) dirs.push([Math.cos((a * Math.PI) / 4), Math.sin((a * Math.PI) / 4)]);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const X = i * 2, Y = j * 2, h0 = h[Y * N + X]; let sum = 0;
      for (const [cx, cy] of dirs) {
        let m = 0;
        for (const st of steps) {
          const x = clamp(Math.round(X + cx * st), 0, N - 1), yy = Math.round(Y + cy * st), y = ((yy % N) + N) % N;
          const e = (h[y * N + x] - h0 - SLOPE * cy * st * CELL) / (st * CELL);
          if (e > m) m = e;
        }
        sum += m / Math.sqrt(1 + m * m);
      }
      ao[j * M + i] = 1 - sum / 8;
      const l = clamp(X - 5, 0, N - 1), r = clamp(X + 5, 0, N - 1), u = ((Y - 5 + N) % N) * N, b = ((Y + 5) % N) * N;
      cu[j * M + i] = (h[Y * N + l] + h[Y * N + r] + h[u + X] + h[b + X]) * 0.25 - h0; // > 0 in hollows, where snow gathers
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const fx = Math.min(i / 2, M - 1.001), fy = j / 2, a = fx | 0, b = fy | 0, u = fx - a, v = fy - b, b1 = ((b + 1) % M) * M, b0 = (b % M) * M, k = (j * N + i) * 4;
      s[k + 2] = (ao[b0 + a] * (1 - u) + ao[b0 + a + 1] * u) * (1 - v) + (ao[b1 + a] * (1 - u) + ao[b1 + a + 1] * u) * v;
      s[k + 3] = (cu[b0 + a] * (1 - u) + cu[b0 + a + 1] * u) * (1 - v) + (cu[b1 + a] * (1 - u) + cu[b1 + a + 1] * u) * v;
    }
  }

  // Far shadows: walk from every point towards the light and remember how high the shadow reaches there.
  // sun: {x, d, y} unit vector towards the light, d pointing downhill.
  castShadow(sun) {
    const h = this.h, S = (this.shadow = new Float32Array(N * N)); S.fill(-1e4);
    const flat = Math.hypot(sun.x, sun.d), sx = sun.x / flat, sd = sun.d / flat, rise = sun.y / flat + SLOPE * sd;
    if (Math.abs(sd) >= Math.abs(sx)) {
      const st = Math.sign(sd), step = CELL / Math.abs(sd), ox = (sx / Math.abs(sd)), drop = step * rise;
      for (let pass = 0; pass < 2; pass++) for (let q = 0; q < N; q++) {
        const j = st > 0 ? N - 1 - q : q, jn = (j + st + N) % N;
        for (let i = 0; i < N; i++) {
          const fx = clamp(i + ox, 0, N - 1.001), a = fx | 0, t = fx - a, r = jn * N + a;
          const hh = h[r] * (1 - t) + h[r + 1] * t, ss = S[r] * (1 - t) + S[r + 1] * t;
          S[j * N + i] = Math.max(hh, ss) - drop;
        }
      }
    } else {
      const st = Math.sign(sx), step = CELL / Math.abs(sx), oy = sd / Math.abs(sx), drop = step * rise;
      for (let q = 1; q < N; q++) {
        const i = st > 0 ? N - 1 - q : q, inn = i + st;
        for (let j = 0; j < N; j++) {
          const fy = j + oy, b = Math.floor(fy), t = fy - b, r0 = ((b % N + N) % N) * N + inn, r1 = (((b + 1) % N + N) % N) * N + inn;
          const hh = h[r0] * (1 - t) + h[r1] * t, ss = S[r0] * (1 - t) + S[r1] * t;
          S[j * N + i] = Math.max(hh, ss) - drop;
        }
      }
    }
  }

  // A tree about every 8 m, 15 to 25 m tall, none on rock, on the run, above the tree line or in the fog.
  plant(n1, n2) {
    const r = mulberry(77), G = 8, list = [], s = this.slope;
    const nd = L / G;
    for (let j = 0; j < nd; j++) {
      for (let i = -112; i < 170; i++) {
        const d = (j + 0.15 + 0.7 * r()) * G, x = (i + 0.15 + 0.7 * r()) * G, a = r(), b = r(), c = r();
        const mid = middle(d), u = x - mid, au = Math.abs(u);
        const sec = Math.floor(d / SECTION);
        const edge = 17 + 3.2 * n1.get(d / 32, u > 0 ? 1.5 : 9.5, 128, 256);
        if (au < edge) continue;
        const k = (Math.floor(d / CELL) % N) * N + clamp(Math.floor((x + HALF) / CELL), 0, N - 1);
        const sl = Math.hypot(s[k * 4], s[k * 4 + 1] - SLOPE);
        if (sl > 0.92) continue;
        const h = this.height(x, d) - base(d);
        const line = 285 + 90 * n1.get(x / 256, d / 256, 256, 16);
        if (h > line || h < -330) continue;
        let dens = 0.62 + 0.95 * n2.get(x / 170.67 + 5, d / 170.67, 256, 24);
        dens *= 1 - 0.75 * smooth(line - 130, line, h);
        const near = 1 - smooth(20, 95, au);
        if (sec === 0) dens -= 0.5 * near; else if (sec === 1) dens += 0.55 * near; else if (sec === 2) dens -= 0.25 * near;
        else if (sec === 4) dens -= 0.42 * near; else if (sec === 5) dens -= 0.38 * near; else if (sec === 6) dens -= u < 0 ? 0.95 * near : 0.35 * near;
        else if (sec === 7) dens += 0.6 * near;
        dens -= 0.5 * smooth(0.6, 0.92, sl);
        // clearings around the relay stations
        const st = Math.abs(((d + 24) % SECTION) - 0) < 34 || ((d + 24) % SECTION) > SECTION - 34;
        if (st && au < 42) continue;
        if (a > dens) continue;
        const tall = lerp(15, 25, Math.pow(b, 0.8)) * lerp(1, 0.5, smooth(line - 150, line, h)) * (au < 26 ? 0.72 : 1);
        list.push(x, d, this.height(x, d) - 0.25, tall, c * Math.PI * 2, r());
      }
    }
    this.trees = new Float32Array(list); // x, d, height of the ground, size, rotation, tint
    this.treeCount = list.length / 6;
  }

  // Tree shadows and shade for everything beyond the reach of the shadow maps, 2 m per pixel.
  forestShade(sun) {
    const F = 2048, C = 2, map = new Uint8Array(F * F * 2), t = this.trees;
    const flat = Math.hypot(sun.x, sun.d), sx = -sun.x / flat, sd = -sun.d / flat, rise = sun.y / flat;
    for (let k = 0; k < t.length; k += 6) {
      const x = t[k], d = t[k + 1], tall = t[k + 3], w = tall * 0.17;
      const len = tall / Math.max(0.12, rise - SLOPE * sd * 0 + 0.0), steps = Math.ceil(len / (C * 0.8));
      for (let q = 0; q < steps; q++) {
        const f = q / steps, px = x + sx * f * len, pd = d + sd * f * len, half = Math.max(0.6, w * (1 - f * 0.92));
        const v = 210 * (1 - 0.35 * f);
        const i0 = Math.floor((px - half + HALF) / C), i1 = Math.floor((px + half + HALF) / C), j = ((Math.floor(pd / C) % F) + F) % F;
        for (let i = i0; i <= i1; i++) if (i >= 0 && i < F) { const o = (j * F + i) * 2; if (map[o] < v) map[o] = v; }
      }
      const R = Math.max(1, Math.round((tall * 0.24) / C)), ci = Math.round((x + HALF) / C), cj = Math.round(d / C);
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        const e = 1 - Math.hypot(a, b) / (R + 0.6); if (e <= 0) continue;
        const i = ci + a, j = (((cj + b) % F) + F) % F; if (i < 0 || i >= F) continue;
        const o = (j * F + i) * 2 + 1; map[o] = Math.min(255, map[o] + e * 170);
      }
    }
    this.forest = map; this.forestSize = F;
  }

  // Lowest and highest point of every square, for choosing and culling the ground meshes.
  pyramid() {
    const lv = []; let n = N / 8, a = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let lo = 1e9, hi = -1e9;
      for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) { const v = this.h[((j * 8 + y) % N) * N + Math.min(N - 1, i * 8 + x)]; if (v < lo) lo = v; if (v > hi) hi = v; }
      a[(j * n + i) * 2] = lo - 1.5; a[(j * n + i) * 2 + 1] = hi + 1.5;
    }
    lv.push({ n, a });
    while (n > 4) {
      const m = n / 2, b = new Float32Array(m * m * 2);
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        let lo = 1e9, hi = -1e9;
        for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const k = ((j * 2 + y) * n + i * 2 + x) * 2; lo = Math.min(lo, a[k]); hi = Math.max(hi, a[k + 1]); }
        b[(j * m + i) * 2] = lo; b[(j * m + i) * 2 + 1] = hi;
      }
      lv.push({ n: m, a: b }); a = b; n = m;
    }
    this.pyr = lv; // lv[0] = 32 m squares
  }
}
