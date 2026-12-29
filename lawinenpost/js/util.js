// Small shared helpers: seeded randomness, noise, easing.
// Everything random in the game goes through mulberry() with a fixed seed.

export function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mod = (x, m) => ((x % m) + m) % m;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

// Gradient noise on a lattice that wraps, so that the mountain tile repeats without a seam.
export class Noise {
  constructor(seed) {
    const r = mulberry(seed), p = new Uint8Array(512);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 256; i++) p[i + 256] = p[i];
    this.p = p;
    this.gx = new Float32Array(256); this.gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; this.gx[i] = Math.cos(a); this.gy[i] = Math.sin(a); }
  }
  // px, py: wrap period in lattice cells (at most 256)
  get(x, y, px = 256, py = 256) {
    const p = this.p, xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const x0 = (((xi % px) + px) % px) & 255, x1 = ((x0 + 1) % px) & 255;
    const y0 = (((yi % py) + py) % py) & 255, y1 = ((y0 + 1) % py) & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = p[p[x0] + y0], b = p[p[x1] + y0], c = p[p[x0] + y1], d = p[p[x1] + y1];
    const gx = this.gx, gy = this.gy;
    const n00 = gx[a] * xf + gy[a] * yf, n10 = gx[b] * (xf - 1) + gy[b] * yf;
    const n01 = gx[c] * xf + gy[c] * (yf - 1), n11 = gx[d] * (xf - 1) + gy[d] * (yf - 1);
    const m0 = n00 + (n10 - n00) * u, m1 = n01 + (n11 - n01) * u;
    return (m0 + (m1 - m0) * v) * 1.5;
  }
}
