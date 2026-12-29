// Builds geometry from small parts. Every vertex carries colour, material number, a local
// coordinate for the grain, baked occlusion and up to two bones.

import * as T from '../lib/three.module.min.js';
import { clamp, lerp } from './util.js';

export const MAT = { paint: 0, wood: 1, bark: 2, stone: 3, snow: 4, metal: 5, wool: 6, knit: 7, leather: 8, paper: 9, glow: 10, ice: 11, skin: 12, hay: 13, shingle: 14 };

const _v = new T.Vector3(), _n = new T.Vector3(), _q = new T.Quaternion(), _s = new T.Vector3(), _p = new T.Vector3();

export class Kit {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.loc = []; this.bon = []; this.idx = [];
    this.m = new T.Matrix4(); this.nm = new T.Matrix3(); this.stack = [];
    this.color = [1, 1, 1]; this.mat = 0; this.ao = 1; this.bone = 0; this.flip = false;
  }
  use(color, mat = 0, ao = 1) { this.color = color; this.mat = mat; this.ao = ao; return this; }
  push() { this.stack.push(this.m.clone()); return this; }
  pop() { this.m.copy(this.stack.pop()); return this; }
  move(x, y, z) { this.m.multiply(new T.Matrix4().makeTranslation(x, y, z)); return this; }
  turn(x, y, z) { this.m.multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(x, y, z, 'YXZ'))); return this; }
  scale(x, y, z) { this.m.multiply(new T.Matrix4().makeScale(x, y ?? x, z ?? x)); return this; }

  vert(x, y, z, nx, ny, nz, l0, l1, l2, ao) {
    _v.set(x, y, z).applyMatrix4(this.m); _n.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z);
    this.col.push(this.color[0], this.color[1], this.color[2], this.mat);
    this.loc.push(l0, l1, l2, (ao ?? 1) * this.ao); this.bon.push(this.bone, this.bone, 1);
    return this.pos.length / 3 - 1;
  }
  begin() { this.nm.getNormalMatrix(this.m); this.flip = this.m.determinant() < 0; }
  tri(a, b, c) { if (this.flip) this.idx.push(a, c, b); else this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  // Box with rounded edges, centred on the origin
  box(w, h, d, r = 0.01, grain = 0) {
    this.begin();
    const H = [w / 2, h / 2, d / 2]; r = Math.min(r, H[0], H[1], H[2]);
    const face = (ax, s) => {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, g = [];
      const cu = r > 0 ? [-H[u], -H[u] + r, H[u] - r, H[u]] : [-H[u], H[u]], cv = r > 0 ? [-H[v], -H[v] + r, H[v] - r, H[v]] : [-H[v], H[v]];
      for (const b of cv) for (const a of cu) {
        const p = [0, 0, 0]; p[ax] = s * H[ax]; p[u] = a; p[v] = b;
        const q = p.map((e, i) => clamp(e, -H[i] + r, H[i] - r)), n = p.map((e, i) => e - q[i]);
        const len = Math.hypot(...n); let nn;
        if (r > 0 && len > 1e-6) { nn = n.map((e) => e / len); for (let i = 0; i < 3; i++) p[i] = q[i] + nn[i] * r; } else { nn = [0, 0, 0]; nn[ax] = s; }
        const l = [p[grain], p[(grain + 1) % 3], p[(grain + 2) % 3]];
        g.push(this.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], l[0], l[1], l[2]));
      }
      const k = cu.length;
      for (let j = 0; j < k - 1; j++) for (let i = 0; i < k - 1; i++) {
        const a = g[j * k + i], b = g[j * k + i + 1], c = g[(j + 1) * k + i + 1], e = g[(j + 1) * k + i];
        if (s > 0) this.quad(a, b, c, e); else this.quad(a, e, c, b);
      }
    };
    for (let a = 0; a < 3; a++) { face(a, 1); face(a, -1); }
    return this;
  }

  // Turned shape around the y axis. profile: [radius, y, hard?]
  lathe(profile, seg = 12, wob = 0) {
    this.begin();
    const rows = [];
    for (let i = 0; i < profile.length; i++) {
      const a = profile[i], b = profile[i + 1], z = profile[i - 1];
      const nrm = (p, q) => { const dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
      if (a[2] && b && z) { rows.push([a, nrm(z, a)], [a, nrm(a, b), true]); continue; }
      let n; if (b && z) { const p = nrm(z, a), q = nrm(a, b); n = [p[0] + q[0], p[1] + q[1]]; const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l]; } else n = b ? nrm(a, b) : nrm(z, a);
      rows.push([a, n]);
    }
    let prev = null, along = 0, last = null;
    for (const [p, n, brk] of rows) {
      if (last) along += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p;
      const ring = [];
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2, w = 1 + wob * Math.sin(a * 3 + p[1] * 5), c = Math.cos(a), q = Math.sin(a);
        ring.push(this.vert(p[0] * w * c, p[1], p[0] * w * q, n[0] * c, n[1], n[0] * q, along, (s / seg) * 6.283 * Math.max(p[0], 0.02), 0));
      }
      if (prev && !brk) for (let s = 0; s < seg; s++) this.quad(prev[s], ring[s], ring[s + 1], prev[s + 1]);
      prev = ring;
    }
    return this;
  }
  cyl(r0, r1, h, seg = 10, bevel = 0) {
    const b = Math.min(bevel, r0, r1 || r0);
    if (b > 0) return this.lathe([[0, 0], [r0 - b, 0, 1], [r0, b, 1], [r1, h - b, 1], [Math.max(0, r1 - b), h, 1], [0, h]], seg);
    return this.lathe([[0, 0], [r0, 0, 1], [r1, h, 1], [0, h]], seg);
  }
  ball(rx, ry, rz, seg = 12, rows = 8, wob = 0) {
    this.begin(); let prev = null;
    for (let j = 0; j <= rows; j++) {
      const t = (j / rows) * Math.PI, ring = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, x = Math.sin(t) * Math.cos(a), y = -Math.cos(t), z = Math.sin(t) * Math.sin(a);
        const w = 1 + wob * (Math.sin(x * 9 + z * 7) * Math.sin(y * 11 + x * 5));
        ring.push(this.vert(x * rx * w, y * ry * w, z * rz * w, x / rx, y / ry, z / rz, y * ry, a * rx, 0));
      }
      if (prev) for (let i = 0; i < seg; i++) this.quad(prev[i], ring[i], ring[i + 1], prev[i + 1]);
      prev = ring;
    }
    return this;
  }

  // Bent wood: a rounded rectangle swept along a smooth curve. pts: [x,y,z,(w),(h)]
  beam(pts, w, h, o = {}) {
    this.begin();
    const r = o.r ?? Math.min(w, h) * 0.28, seg = o.seg ?? 6, side = o.side || [1, 0, 0], closed = false;
    const P = curve(pts, seg, w, h);
    const cs = []; // cross-section with normals
    const cr = o.round ? null : r;
    const N = o.round ? o.round : 12;
    for (let i = 0; i < N; i++) {
      if (o.round) { const a = (i / N) * Math.PI * 2; cs.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5, Math.cos(a), Math.sin(a), 0]); continue; }
      const c = Math.floor(i / 3), k = i % 3, a = (c + k / 2) * (Math.PI / 2), sx = c === 0 || c === 3 ? 1 : -1, sy = c < 2 ? 1 : -1;
      cs.push([sx, sy, Math.cos(a), Math.sin(a), 1]);
    }
    let prev = null, along = 0;
    const S = new T.Vector3(...side), tan = new T.Vector3(), up = new T.Vector3(), rt = new T.Vector3();
    P.forEach((p, k) => {
      const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)];
      tan.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      rt.copy(S).addScaledVector(tan, -S.dot(tan)).normalize(); up.crossVectors(tan, rt).normalize();
      if (k) along += Math.hypot(p[0] - P[k - 1][0], p[1] - P[k - 1][1], p[2] - P[k - 1][2]);
      const W = p[3], Hh = p[4], ring = [];
      const R = o.round ? 0 : Math.min(r, W / 2, Hh / 2);
      for (let i = 0; i <= N; i++) {
        const c = cs[i % N]; let x, y;
        if (c[4]) { x = c[0] * (W / 2 - R) + c[2] * R; y = c[1] * (Hh / 2 - R) + c[3] * R; } else { x = c[0] * W; y = c[1] * Hh; }
        const nx = rt.x * c[2] + up.x * c[3], ny = rt.y * c[2] + up.y * c[3], nz = rt.z * c[2] + up.z * c[3];
        ring.push(this.vert(p[0] + rt.x * x + up.x * y, p[1] + rt.y * x + up.y * y, p[2] + rt.z * x + up.z * y, nx, ny, nz, along, x, y));
      }
      if (prev) for (let i = 0; i < N; i++) this.quad(prev[i], prev[i + 1], ring[i + 1], ring[i]);
      const cap = (s) => { const c0 = this.vert(p[0], p[1], p[2], tan.x * s, tan.y * s, tan.z * s, 0, 0, 0), rr = [];
        for (let i = 0; i < N; i++) { const o3 = ring[i] * 3; const inv = _p.fromArray(this.pos, o3); this.pos.push(inv.x, inv.y, inv.z); _n.set(tan.x * s, tan.y * s, tan.z * s).applyMatrix3(this.nm).normalize(); this.nor.push(_n.x, _n.y, _n.z); this.col.push(...this.color, this.mat); this.loc.push(0, cs[i][0] * W * 0.5, cs[i][1] * Hh * 0.5, this.ao); this.bon.push(this.bone, this.bone, 1); rr.push(this.pos.length / 3 - 1); }
        for (let i = 0; i < N; i++) if (s > 0) this.tri(c0, rr[i], rr[(i + 1) % N]); else this.tri(c0, rr[(i + 1) % N], rr[i]); };
      if (k === 0) cap(-1); if (k === P.length - 1) cap(1);
      prev = ring;
    });
    return this;
  }
  tube(pts, r, o = {}) { return this.beam(pts.map((p) => (p.length > 3 ? [p[0], p[1], p[2], p[3] * 2, p[3] * 2] : p)), r * 2, r * 2, { round: o.round ?? 8, seg: o.seg ?? 4, side: o.side }); }

  geometry(skin = false) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aCol', new T.Float32BufferAttribute(this.col, 4));
    g.setAttribute('aLoc', new T.Float32BufferAttribute(this.loc, 4));
    if (skin) g.setAttribute('aBone', new T.Float32BufferAttribute(this.bon, 3));
    // every triangle faces the way its normals point
    const I = this.idx, P = this.pos, M = this.nor;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * (M[a] + M[b] + M[c]) + ny * (M[a + 1] + M[b + 1] + M[c + 1]) + nz * (M[a + 2] + M[b + 2] + M[c + 2]) < 0) { const q = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = q; }
    }
    g.setIndex(this.pos.length / 3 > 65535 ? new T.Uint32BufferAttribute(this.idx, 1) : new T.Uint16BufferAttribute(this.idx, 1));
    return g;
  }
  get tris() { return this.idx.length / 3; }
}

// Catmull-Rom through the points, width and height travel along
export function curve(pts, seg, w, h) {
  const P = pts.map((p) => [p[0], p[1], p[2], p[3] ?? w, p[4] ?? h]), out = [];
  if (P.length === 2) return seg > 1 ? Array.from({ length: seg + 1 }, (_, i) => P[0].map((a, k) => lerp(a, P[1][k], i / seg))) : P;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    for (let s = 0; s < seg; s++) {
      const t = s / seg, t2 = t * t, t3 = t2 * t;
      out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)));
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

// ---- signed distances -> mesh (surface nets) ----
export const seg = (x, y, z, a, b, ra, rb) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
};
export const ell = (x, y, z, c, r) => {
  const px = x - c[0], py = y - c[1], pz = z - c[2], ax = px / r[0], ay = py / r[1], az = pz / r[2];
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az), bx = ax / r[0], by = ay / r[1], bz = az / r[2], k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// f(x,y,z) -> distance; paint(x,y,z) -> {color, mat, bones:[a,b,w]}
export function* sdfMesh(kit, f, paint, lo, hi, cell) {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const F = new Float32Array(nx * ny * nz).fill(9), B = 4, diag = B * cell * 0.9 + cell;
  // look at blocks first, fill in only those near the surface
  for (let z = 0; z < nz; z += B) {
    for (let y = 0; y < ny; y += B) for (let x = 0; x < nx; x += B) {
      const c = f(lo[0] + (x + B / 2) * cell, lo[1] + (y + B / 2) * cell, lo[2] + (z + B / 2) * cell), near = Math.abs(c) < diag * 1.35;
      for (let k = z; k < Math.min(nz, z + B); k++) for (let j = y; j < Math.min(ny, y + B); j++) for (let i = x; i < Math.min(nx, x + B); i++)
        F[(k * ny + j) * nx + i] = near ? f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell) : c;
    }
    if (z % 16 === 0) yield 0;
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), base = kit.pos.length / 3, V = [];
  const O = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const o = (z * ny + y) * nx + x; let m = 0;
    for (let c = 0; c < 8; c++) if (F[o + O[c]] < 0) m |= 1 << c;
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if (((m >> a) & 1) === ((m >> b) & 1)) continue;
      const fa = F[o + O[a]], fb = F[o + O[b]], t = fa / (fa - fb);
      sx += lerp(a & 1, b & 1, t); sy += lerp((a >> 1) & 1, (b >> 1) & 1, t); sz += lerp((a >> 2) & 1, (b >> 2) & 1, t); n++;
    }
    id[o] = V.length / 3; V.push(lo[0] + (x + sx / n) * cell, lo[1] + (y + sy / n) * cell, lo[2] + (z + sz / n) * cell);
  }
  yield 0;
  const e = cell * 0.7;
  kit.nm.identity();
  for (let k = 0; k < V.length; k += 3) {
    let x = V[k], y = V[k + 1], z = V[k + 2];
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    const d = f(x, y, z); x -= gx * d * 0.8; y -= gy * d * 0.8; z -= gz * d * 0.8;
    const p = paint(x, y, z, gx, gy, gz);
    let ao = 0; for (const s of [0.03, 0.08, 0.17]) ao += clamp(f(x + gx * s, y + gy * s, z + gz * s) / s, 0, 1); ao = 0.25 + 0.75 * (ao / 3);
    kit.pos.push(x, y, z); kit.nor.push(gx, gy, gz); kit.col.push(p.color[0], p.color[1], p.color[2], p.mat); kit.loc.push(x, y, z, ao); kit.bon.push(p.a, p.b, p.w);
    if (k % 9000 === 0) yield 0;
  }
  const q = (a, b, c, d) => { a += base; b += base; c += base; d += base; kit.idx.push(a, b, c, a, c, d); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = (z * ny + y) * nx + x, s = F[o] < 0;
    if (s !== F[o + 1] < 0) q(id[o], id[o - nx], id[o - nx - nx * ny], id[o - nx * ny]);
    if (s !== F[o + nx] < 0) q(id[o], id[o - nx * ny], id[o - 1 - nx * ny], id[o - 1]);
    if (s !== F[o + nx * ny] < 0) q(id[o], id[o - 1], id[o - 1 - nx], id[o - nx]);
  }
}
