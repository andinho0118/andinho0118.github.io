// The mail carrier on her wooden snow bike. The body is one smooth surface grown from
// signed distances and moved by 16 bones, the bike is bent ash wood built from parts.

import * as T from '../lib/three.module.min.js';
import { U } from './shared.js';
import { Kit, MAT, seg, ell, smin, sdfMesh } from './kit.js';
import { C, propMaterial, propDepth, PAL } from './props.js';
import { clamp, smooth, lerp, damp, mulberry } from './util.js';

const J = {
  pelvis: [0, 0.62, 0.20], waist: [0, 0.76, 0.16], chest: [0, 1.0, 0.07], neck: [0, 1.20, 0.0], head: [0, 1.36, -0.045],
  sh: [0.170, 1.11, 0.03], el: [0.300, 0.915, -0.115], ha: [0.285, 0.90, -0.385],
  hip: [0.095, 0.60, 0.17], kn: [0.195, 0.515, -0.225], an: [0.245, 0.13, -0.10],
};
const mixp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const FA = mixp(J.el, J.ha, 0.84), SK = [0.165, 0.555, -0.07], S1 = mixp(J.kn, J.an, 0.62), S2 = mixp(J.kn, J.an, 0.86), BT = [0.242, 0.215, -0.073];
const pal = (i, b = 1) => [i + 1.6, b, 0];
const PARTS = [
  { color: pal(0), mat: MAT.wool }, { color: pal(3), mat: MAT.wool }, { color: C.boot, mat: MAT.leather }, { color: pal(1), mat: MAT.knit }, { color: C.skin, mat: MAT.skin },
  { color: C.hair, mat: MAT.wool }, { color: pal(1), mat: MAT.knit }, { color: [0.86, 0.80, 0.68], mat: MAT.knit }, { color: C.boot, mat: MAT.leather }, { color: [0.10, 0.07, 0.03], mat: MAT.metal }, { color: [0.80, 0.74, 0.62], mat: MAT.knit }, { color: [0.05, 0.035, 0.025], mat: MAT.leather },
];
let gid = 0;
function body(x, y, z) {
  const a = Math.abs(x); let d, id = 0;
  // coat
  let t = smin(ell(a, y, z, [0, 0.735, 0.165], [0.178, 0.19, 0.150]), ell(a, y, z, [0, 0.995, 0.065], [0.196, 0.205, 0.150]), 0.10);
  t = smin(t, seg(a, y, z, [0, 1.125, 0.03], [0.15, 1.10, 0.03], 0.088, 0.080), 0.07);
  t = smin(t, ell(a, y, z, [0, 0.60, 0.20], [0.208, 0.125, 0.178]), 0.06);
  t = smin(t, seg(a, y, z, [0.10, 0.60, 0.13], SK, 0.115, 0.100), 0.06);
  let ar = smin(seg(a, y, z, J.sh, J.el, 0.076, 0.060), seg(a, y, z, J.el, FA, 0.061, 0.050), 0.035);
  ar = Math.min(ar, seg(a, y, z, mixp(J.el, J.ha, 0.70), FA, 0.057, 0.058));
  const fold = Math.sin(y * 78 + a * 34 + z * 22) * 0.0042 * smooth(0.18, 0.02, Math.abs(y - 0.80)) + Math.sin((a - y + z) * 95) * 0.0036 * smooth(0.12, 0.02, Math.hypot(a - J.el[0], y - J.el[1], z - J.el[2]));
  d = smin(t, ar, 0.05) + fold;
  if (z > 0.10) { d -= 0.007 * smooth(0.034, 0.024, Math.abs(y - 0.80 + z * 0.05)); d += 0.004 * Math.exp(-(a * a) / 0.00006) * smooth(0.78, 0.70, y); }
  d = Math.min(d, Math.hypot(Math.hypot(a, z + 0.002) - 0.078, y - 1.195) - 0.026);
  const put = (v, i) => { if (v < d) { d = v; id = i; } };
  // trousers, socks, boots
  put(smin(seg(a, y, z, J.hip, J.kn, 0.092, 0.070), seg(a, y, z, J.kn, S1, 0.070, 0.060), 0.04) + 0.0035 * Math.sin(y * 85 + z * 40) * smooth(0.12, 0.03, Math.hypot(a - J.kn[0], y - J.kn[1])), 1);
  put(seg(a, y, z, S1, S2, 0.062, 0.058) + 0.0025 * Math.sin(y * 260), 10);
  let bt = smin(seg(a, y, z, BT, [0.245, 0.10, -0.095], 0.060, 0.055), seg(a, y, z, [0.243, 0.058, -0.045], [0.262, 0.050, -0.235], 0.050, 0.044), 0.045);
  bt = Math.max(bt, 0.012 - y); put(bt, 2);
  put(Math.max(seg(a, y, z, [0.243, 0.030, -0.040], [0.263, 0.030, -0.242], 0.058, 0.051), Math.abs(y - 0.016) - 0.016), 11);
  // mittens
  let mi = ell(a, y, z, [0.283, 0.905, -0.395], [0.044, 0.044, 0.058]); mi = smin(mi, seg(a, y, z, [0.25, 0.915, -0.37], [0.238, 0.912, -0.405], 0.018, 0.016), 0.02); put(mi, 3);
  put(seg(a, y, z, mixp(J.el, J.ha, 0.80), mixp(J.el, J.ha, 0.90), 0.052, 0.050) + 0.0022 * Math.sin((y * 2 + z) * 240), 3);
  // head
  if (y > 1.0) {
    let f = smin(ell(a, y, z, [0, 1.352, -0.050], [0.084, 0.105, 0.094]), ell(a, y, z, [0, 1.292, -0.078], [0.056, 0.048, 0.058]), 0.05); f = smin(f, seg(a, y, z, [0, 1.352, -0.140], [0, 1.330, -0.160], 0.012, 0.016), 0.016); f = smin(f, ell(a, y, z, [0.038, 1.318, -0.118], [0.026, 0.022, 0.022]), 0.02); put(f, 4);
    put(smin(ell(a, y, z, [0, 1.345, -0.010], [0.093, 0.092, 0.084]), seg(a, y, z, [0.078, 1.275, 0.0], [0.135, 1.075, 0.052], 0.026, 0.017) + 0.006 * Math.sin(y * 150 + (x > 0 ? 1 : 0)), 0.02), 5);
    put(seg(a, y, z, [0.134, 1.082, 0.051], [0.136, 1.066, 0.053], 0.021, 0.021), 3);
    let cp = Math.max(ell(a, y, z, [0, 1.392, -0.030], [0.104, 0.112, 0.112]), 1.372 - y + z * 0.10); cp += 0.0018 * Math.sin(Math.atan2(x, z + 0.03) * 30); put(cp, 6);
    put(Math.hypot(Math.hypot(a, (z + 0.030) / 1.07) - 0.099, (y - 1.384 - z * 0.10) * 0.72) - 0.020 + 0.0018 * Math.sin(Math.atan2(x, z + 0.03) * 34), 7);
    put(Math.hypot(a, y - 1.522, z + 0.010) - 0.040 + 0.006 * Math.sin(x * 210) * Math.sin(y * 190) * Math.sin(z * 200), 7);
    let go = ell(a, y, z, [0.036, 1.362, -0.128], [0.041, 0.034, 0.024]); go = smin(go, seg(a, y, z, [0, 1.36, -0.14], [0.03, 1.36, -0.138], 0.012, 0.014), 0.01); put(go, 8); put(ell(a, y, z, [0.037, 1.362, -0.142], [0.032, 0.025, 0.018]), 9);
    // scarf around the neck
    const w = Math.atan2(x, z); put(Math.hypot(Math.hypot(a, z + 0.004) - 0.088, (y - 1.222 - 0.012 * Math.sin(w * 2 + 0.7)) * 0.86) - 0.038 + 0.003 * Math.sin(w * 9), 3);
  }
  gid = id; return d;
}
const near = (x, y, z, a, b) => seg(x, y, z, a, b, 0, 0);
function paint(x, y, z) {
  body(x, y, z); const id = gid, p = PARTS[id], a = Math.abs(x), R = x > 0, UA = R ? 7 : 5, LA = R ? 8 : 6, TH = R ? 12 : 9, SH = R ? 13 : 10, BO = R ? 14 : 11;
  let A = 3, B = 3, w = 1;
  if (id === 0) {
    const du = near(a, y, z, J.sh, J.el), df = near(a, y, z, J.el, J.ha), dt = Math.max(0, near(a, y, z, J.pelvis, J.chest) - 0.10), arm = Math.min(du, df);
    if (arm < dt + 0.012 && a > 0.15) { const e = smooth(-0.035, 0.035, du - df); if (e > 0.01) { A = LA; B = UA; w = e; } else { A = UA; B = 3; w = smooth(-0.05, 0.03, dt - du); } }
    else { const dl = near(a, y, z, J.hip, J.kn); if (y < 0.66 && z < 0.12) { A = TH; B = 2; w = smooth(0.12, -0.04, z) * smooth(0.16, 0.08, dl); } else { A = 3; B = 2; w = smooth(0.68, 0.96, y); } }
  } else if (id === 1) { const du = near(a, y, z, J.hip, J.kn), dd = near(a, y, z, J.kn, J.an); A = SH; B = TH; w = smooth(-0.04, 0.04, du - dd); }
  else if (id === 10) A = B = SH; else if (id === 2 || id === 11) { A = BO; B = SH; w = smooth(0.24, 0.12, y); }
  else if (id === 3) { if (y > 1.17) A = B = 3; else if (y > 1.02 && z > 0) A = B = 4; else A = B = LA; }
  else if (id === 0) A = B = 3; else A = B = 4;
  let c = p.color; if (id === 3 && y > 1.03 && z > 0 && y < 1.17) c = pal(1);
  if (id === 6 && Math.abs(y - 1.435) < 0.010) c = [0.86, 0.80, 0.68];
  if (id === 10 && y > S2[1] + 0.055) c = pal(1);
  return { color: c, mat: p.mat, a: A, b: B, w };
}

function bike(k) {
  const W = MAT.wood, X = [1, 0, 0];
  k.bone = 0; k.use(C.ash, W);
  k.beam([[0, 0.062, 1.00], [0, 0.034, 0.80], [0, 0.026, 0.45], [0, 0.026, 0.12], [0, 0.050, -0.08], [0, 0.120, -0.19]], 0.078, 0.034, { side: X });
  k.use(C.iron, MAT.metal).beam([[0, 0.036, 0.94], [0, 0.007, 0.45], [0, 0.007, 0.12], [0, 0.028, -0.07]], 0.050, 0.008, { side: X, r: 0.003 });
  k.use(C.ash, W).beam([[0, 0.350, 0.80], [0, 0.375, 0.58], [0, 0.42, 0.28], [0, 0.525, -0.05], [0, 0.665, -0.36], [0, 0.70, -0.455]], 0.060, 0.074, { side: X, r: 0.018 });
  for (const s of [-1, 1]) { k.beam([[s * 0.028, 0.04, 0.76], [s * 0.034, 0.20, 0.68], [s * 0.034, 0.385, 0.56]], 0.030, 0.052, { side: X, seg: 4 }); k.beam([[s * 0.028, 0.04, 0.06], [s * 0.034, 0.22, 0.13], [s * 0.034, 0.44, 0.22]], 0.030, 0.052, { side: X, seg: 4 }); }
  k.beam([[0, 0.20, 0.14], [0, 0.33, -0.05], [0, 0.565, -0.36]], 0.034, 0.044, { side: X, seg: 5 });
  k.use(C.brass, MAT.metal); for (const [y, z] of [[0.385, 0.56], [0.44, 0.22], [0.20, 0.68], [0.22, 0.13]]) k.push().move(0, y, z).turn(0, 0, Math.PI / 2).move(0, -0.054, 0).cyl(0.010, 0.010, 0.108, 8, 0.003).pop();
  k.use(C.ash, W).push().move(0, 0.475, 0.27).box(0.05, 0.10, 0.07, 0.01, 1).pop();
  k.use(C.leather, MAT.leather).push().move(0, 0.535, 0.275).turn(-0.05, 0, 0).ball(0.115, 0.038, 0.195, 16, 8).pop();
  // parcel on the rack
  k.use(C.ash, W); for (const s of [-1, 1]) k.beam([[s * 0.10, 0.375, 0.56], [s * 0.115, 0.372, 0.93]], 0.024, 0.020, { side: X, seg: 1 }); for (const z of [0.62, 0.76, 0.90]) k.push().move(0, 0.378, z).box(0.25, 0.014, 0.05, 0.004, 0).pop();
  k.push().move(0, 0.468, 0.765).turn(0, 0.05, 0).use([0.36, 0.22, 0.115], MAT.paint).box(0.255, 0.165, 0.27, 0.008).use([0.62, 0.52, 0.36], MAT.wool).box(0.262, 0.171, 0.012, 0.004).box(0.012, 0.171, 0.277, 0.004); k.push().move(0, 0.086, 0).use(C.wax, MAT.leather).ball(0.026, 0.007, 0.026, 12, 6).pop(); for (const s of [-1, 1]) k.use([0.62, 0.52, 0.36], MAT.wool).tube([[0, 0.086, 0], [s * 0.035, 0.112, 0.015], [s * 0.052, 0.094, 0.03], [0, 0.086, 0.004]], 0.0045, { round: 5 }); k.pop();
  // steering
  k.bone = 1; k.use(C.ash, W);
  k.beam([[0, 0.070, -0.24], [0, 0.030, -0.38], [0, 0.026, -0.66], [0, 0.062, -0.88], [0, 0.165, -1.01], [0, 0.270, -1.02], [0, 0.305, -0.965]], 0.078, 0.032, { side: X });
  k.use(C.iron, MAT.metal).beam([[0, 0.045, -0.26], [0, 0.009, -0.40], [0, 0.007, -0.66], [0, 0.040, -0.87]], 0.050, 0.008, { side: X, r: 0.003 });
  k.use(C.ash, W).beam([[0, 0.04, -0.625], [0, 0.36, -0.555], [0, 0.70, -0.478], [0, 0.89, -0.436]], 0.050, 0.050, { side: X, r: 0.018 });
  for (const s of [-1, 1]) k.beam([[s * 0.026, 0.050, -0.84], [s * 0.030, 0.20, -0.70], [s * 0.030, 0.37, -0.560]], 0.022, 0.034, { side: X, seg: 4 });
  k.use(C.brass, MAT.metal).push().move(0, 0.66, -0.487).turn(-0.22, 0, 0).lathe([[0.034, 0, 1], [0.036, 0.008, 1], [0.036, 0.072, 1], [0.034, 0.08, 1]], 14).pop();
  k.use(C.ash, W).tube([[-0.345, 0.900, -0.330], [-0.285, 0.905, -0.392], [-0.13, 0.900, -0.432], [0, 0.888, -0.440], [0.13, 0.900, -0.432], [0.285, 0.905, -0.392], [0.345, 0.900, -0.330]], 0.0175, { side: [0, 1, 0], round: 9, seg: 5 });
  k.use(C.brass, MAT.metal).push().move(0.115, 0.918, -0.430).lathe([[0.012, 0], [0.012, 0.012, 1], [0.033, 0.014], [0.030, 0.030], [0.016, 0.042], [0, 0.045]], 14).pop();
  // lantern in front
  k.push().move(0, 0.56, -0.645).scale(0.62); k.use(C.iron, MAT.metal).lathe([[0, -0.02], [0.105, -0.02, 1], [0.105, 0.02, 1], [0.07, 0.03]], 6).push().move(0, 0.32, 0).lathe([[0.13, 0, 1], [0.03, 0.12, 1], [0.03, 0.16, 1], [0, 0.17]], 6).pop(); k.use(C.lamp, MAT.glow).push().move(0, 0.03, 0).lathe([[0.075, 0], [0.085, 0.15], [0.07, 0.29]], 6).pop(); k.use(C.iron, MAT.metal); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; k.push().move(Math.cos(a) * 0.095, 0.17, Math.sin(a) * 0.095).box(0.014, 0.32, 0.014, 0).pop(); } k.pop();
  k.tube([[0, 0.665, -0.645], [0, 0.70, -0.60], [0, 0.71, -0.50]], 0.007, { round: 6 });
}
function trims(k) { // brass buttons, belt, pocket flaps, a badge on the cap
  k.bone = 3; k.use(C.brass, MAT.metal);
  for (const [y, z] of [[1.11, -0.076], [1.03, -0.086], [0.95, -0.078], [0.87, -0.048]]) for (const s of [-1, 1]) k.push().move(s * 0.047, y, z).turn(-Math.PI / 2 + (y - 1.0) * 1.2, 0, 0).lathe([[0, 0], [0.012, 0], [0.013, 0.004], [0.008, 0.008], [0, 0.009]], 10).pop();
  k.bone = 2; const band = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2; band.push([Math.sin(a) * 0.182, 0.760 - Math.cos(a) * 0.012, 0.165 - Math.cos(a) * 0.156]); } k.use(C.boot, MAT.leather).beam(band, 0.012, 0.036, { side: [0.02, 0, 1], seg: 1, r: 0.004 });
  k.use(C.brass, MAT.metal); for (const q of [-1, 1]) { k.push().move(q * 0.026, 0.748, 0.006).box(0.008, 0.050, 0.010, 0.003).pop(); k.push().move(0, 0.748 + q * 0.022, 0.006).box(0.060, 0.008, 0.010, 0.003).pop(); }
  for (const s of [-1, 1]) k.use(pal(0, 0.72), MAT.wool).push().move(s * 0.176, 0.655, 0.115).turn(0, s * -1.05, s * 0.10).box(0.120, 0.050, 0.016, 0.007).pop();
  k.bone = 4; k.use(C.brass, MAT.metal).push().move(0, 1.398, -0.158).turn(-Math.PI / 2 - 0.1, 0, 0).lathe([[0, 0], [0.020, 0], [0.022, 0.003], [0.016, 0.006], [0, 0.007]], 14).pop();
}
function bag(k) { // satchel on her back with letters looking out
  k.bone = 15; k.push().move(-0.01, 0.905, 0.300).turn(-0.33, 0, 0.05);
  const L = pal(2), D = pal(2, 0.62);
  k.use(L, MAT.leather).push().move(0, -0.01, 0.055).box(0.355, 0.265, 0.110, 0.026).pop();
  k.use(L, MAT.leather).push().move(0, 0.045, 0.118).box(0.368, 0.175, 0.016, 0.007).pop(); k.push().move(0, 0.135, 0.066).turn(1.35, 0, 0).box(0.368, 0.115, 0.014, 0.006).pop();
  for (const s of [-1, 1]) { k.use(D, MAT.leather).push().move(s * 0.105, 0.0, 0.128).box(0.030, 0.215, 0.007, 0.003).pop(); k.use(C.brass, MAT.metal).push().move(s * 0.105, -0.070, 0.133); for (const q of [-1, 1]) { k.push().move(q * 0.021, 0, 0).box(0.007, 0.040, 0.007, 0.002).pop(); k.push().move(0, q * 0.019, 0).box(0.049, 0.007, 0.007, 0.002).pop(); } k.pop(); }
  k.use(C.brass, MAT.metal).push().move(0, 0.052, 0.128).turn(Math.PI / 2, 0, 0).lathe([[0, 0], [0.030, 0], [0.034, 0.003], [0.030, 0.007], [0, 0.009]], 18).pop();
  for (const [x, y, r, t] of [[-0.085, 0.165, 0.16, 0.02], [0.02, 0.185, -0.10, 0.0], [0.105, 0.158, 0.22, -0.018]]) k.push().move(x, y, 0.052 + t).turn(-0.10, 0, r).use(C.paper, MAT.paint).box(0.150, 0.105, 0.004, 0.0015).use(C.wax, MAT.paint).push().move(0.055, 0.032, 0.003).box(0.022, 0.026, 0.002, 0).pop().pop();
  k.pop(); k.use(D, MAT.leather);
  k.bone = 3; k.beam([[0.150, 0.995, 0.300], [0.140, 1.12, 0.185], [0.115, 1.205, 0.055], [0.075, 1.155, -0.070], [0.0, 1.03, -0.100], [-0.105, 0.90, -0.045], [-0.190, 0.80, 0.085], [-0.196, 0.785, 0.200], [-0.165, 0.80, 0.300]], 0.034, 0.007, { side: [0.8, 0.5, 0.35], seg: 5, r: 0.002 });
  for (const s of [-1, 1]) k.use(C.brass, MAT.metal).push().move(s * 0.055, 0.795, 0.327).turn(Math.PI / 2 - 0.2, 0, 0).lathe([[0, 0], [0.011, 0], [0.012, 0.003], [0, 0.007]], 10).pop();
}
function plainHero(k) {
  const b = (n, c, x, y, z, w, h, d) => { k.bone = n; k.use(c, 0).push().move(x, y, z).box(w, h, d, 0).pop(); };
  b(0, [0.70, 0.45, 0.22], 0, 0.06, 0.4, 0.12, 0.1, 1.1); b(0, [0.70, 0.45, 0.22], 0, 0.38, 0.1, 0.1, 0.12, 1.0); b(1, [0.70, 0.45, 0.22], 0, 0.06, -0.62, 0.12, 0.1, 0.8); b(1, [0.70, 0.45, 0.22], 0, 0.5, -0.5, 0.08, 0.8, 0.08); b(1, [0.70, 0.45, 0.22], 0, 0.9, -0.42, 0.7, 0.06, 0.06);
  b(3, pal(0), 0, 0.88, 0.12, 0.4, 0.58, 0.28); b(15, pal(2), 0, 0.92, 0.32, 0.36, 0.28, 0.12); b(4, [0.89, 0.66, 0.52], 0, 1.33, -0.03, 0.2, 0.2, 0.2); b(4, pal(1), 0, 1.45, -0.03, 0.24, 0.12, 0.24); b(3, pal(1), 0, 1.2, 0, 0.26, 0.08, 0.26);
  for (const s of [-1, 1]) { b(s < 0 ? 5 : 7, pal(0), s * 0.26, 1.02, -0.05, 0.13, 0.3, 0.2); b(s < 0 ? 6 : 8, pal(0), s * 0.31, 0.91, -0.27, 0.11, 0.11, 0.3); b(s < 0 ? 9 : 12, pal(3), s * 0.15, 0.55, 0, 0.16, 0.16, 0.42); b(s < 0 ? 10 : 13, pal(3), s * 0.22, 0.3, -0.16, 0.13, 0.4, 0.13); b(s < 0 ? 11 : 14, [0.28, 0.18, 0.12], s * 0.25, 0.06, -0.14, 0.12, 0.12, 0.3); }
}

export const COLOURS = [ // coat, scarf, bag, trousers (linear)
  { name: 'Petrol', need: 0, c: [[0.022, 0.110, 0.135], [0.60, 0.075, 0.050], [0.40, 0.175, 0.040], [0.070, 0.062, 0.048]] },
  { name: 'Arve', need: 40, c: [[0.070, 0.115, 0.048], [0.66, 0.34, 0.035], [0.26, 0.10, 0.035], [0.055, 0.050, 0.042]] },
  { name: 'Hagebutte', need: 120, c: [[0.36, 0.035, 0.045], [0.74, 0.62, 0.42], [0.30, 0.13, 0.035], [0.045, 0.048, 0.060]] },
  { name: 'Enzian', need: 250, c: [[0.030, 0.060, 0.300], [0.78, 0.74, 0.66], [0.42, 0.18, 0.05], [0.060, 0.052, 0.046]] },
  { name: 'Raureif', need: 500, c: [[0.56, 0.60, 0.62], [0.045, 0.200, 0.230], [0.090, 0.060, 0.045], [0.050, 0.055, 0.065]] },
];

const _a = new T.Vector3(), _b = new T.Vector3(), _c = new T.Vector3(), _d = new T.Vector3(), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _m = new T.Matrix4(), _m2 = new T.Matrix4(), _e = new T.Euler(), ONE = new T.Vector3(1, 1, 1);
const vec = (a, s = 1) => new T.Vector3(a[0] * s, a[1], a[2]);

export class Rider {
  *build(scene, cell = 0.0140) {
    const k = new Kit(); yield* sdfMesh(k, body, paint, [-0.47, -0.02, -0.52], [0.47, 1.60, 0.46], cell);
    bike(k); trims(k); bag(k); yield 0; const g = k.geometry(true), kp = new Kit(); plainHero(kp); const gp = kp.geometry(true); this.tris = k.tris;
    this.bones = { value: Array.from({ length: 18 }, () => new T.Matrix4()) }; this.mask = { value: 1 };
    const mat = propMaterial({ SKIN: 1, DOUBLE: 1 }, { uBones: this.bones, uHeroMask: this.mask }), dep = propDepth({ SKIN: 1 }, { uBones: this.bones });
    this.mesh = new T.Mesh(g, mat); this.plain = new T.Mesh(gp, mat); this.shadow = new T.Mesh(g, dep); this.shadow.layers.set(1);
    for (const m of [this.mesh, this.plain, this.shadow]) { m.frustumCulled = false; scene.add(m); }
    this.scarf = new Scarf(scene, this.mask); this.pose = { steer: 0, lean: 0, crouch: 0, air: 0, look: 0, kick: 0, wob: 0, sit: 0 };
    this.root = new T.Matrix4(); this.bikeRoot = new T.Matrix4(); this.flail = 0;
    const L = (a, b) => vec(a).distanceTo(vec(b)); this.la = [L(J.sh, J.el), L(J.el, J.ha)]; this.ll = [L(J.hip, J.kn), L(J.kn, J.an)];
    this.colour(0);
  }
  colour(i) { COLOURS[i].c.forEach((c, k) => PAL.value[k].set(...c)); }
  level(lv) { this.mesh.visible = lv > 0; this.plain.visible = lv === 0; }

  // bone that carries the rest direction a0-b0 to a1-b1
  bone(i, a0, b0, a1, b1, root) {
    _c.copy(b0).sub(a0).normalize(); _d.copy(b1).sub(a1).normalize(); _q.setFromUnitVectors(_c, _d);
    const M = this.bones.value[i]; M.compose(a1, _q, ONE); M.multiply(_m.makeTranslation(-a0.x, -a0.y, -a0.z)); M.premultiply(root);
  }
  static mid(a, t, l1, l2, pole, out) {
    _a.copy(t).sub(a); let D = _a.length(); const mx = (l1 + l2) * 0.999; if (D > mx) { _a.multiplyScalar(mx / D); D = mx; t.copy(a).add(_a); }
    _a.divideScalar(D); const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    _b.copy(pole).addScaledVector(_a, -pole.dot(_a)).normalize(); return out.copy(a).addScaledVector(_a, x).addScaledVector(_b, y);
  }
  rot(p, x, y, z, m) { _q2.setFromEuler(_e.set(x, y, z, 'YXZ')); return m.compose(_d.set(p[0], p[1], p[2]), _q2, ONE).multiply(_m2.makeTranslation(-p[0], -p[1], -p[2])); }

  // sets all bones from the pose. t: seconds, for breathing and flailing
  solve(t) {
    const p = this.pose, B = this.bones.value, root = this.root, f = this.flail;
    // steering turns around the leaning head tube
    const st = -p.steer * 0.42, ax = _a.set(0, 0.70, 0.16).normalize().clone(), S = new T.Matrix4().compose(new T.Vector3(0, 0.70, -0.478), new T.Quaternion().setFromAxisAngle(ax, st), ONE).multiply(_m.makeTranslation(0, -0.70, 0.478));
    B[0].copy(this.bikeRoot); B[1].multiplyMatrices(this.bikeRoot, S);
    const breath = Math.sin(t * 2.1) * 0.006, dy = -p.crouch * 0.085 + p.air * 0.075 + p.sit;
    const P = this.rot(J.pelvis, -p.crouch * 0.10 + p.air * 0.10, 0, p.lean * 0.10, new T.Matrix4()); P.premultiply(_m.makeTranslation(-p.lean * 0.035, dy, p.crouch * 0.03));
    const Ch = this.rot(J.waist, -p.crouch * 0.34 + p.air * 0.20 + breath + 0.02, -p.steer * 0.12, p.lean * 0.22 + Math.sin(t * 9) * 0.25 * f, new T.Matrix4()); Ch.premultiply(P);
    const Hd = this.rot(J.neck, p.crouch * 0.30 - p.air * 0.16 - breath, -p.look * 0.42, p.lean * 0.10 + Math.sin(t * 7) * 0.4 * f, new T.Matrix4()); Hd.premultiply(Ch);
    B[2].multiplyMatrices(root, P); B[3].multiplyMatrices(root, Ch); B[4].multiplyMatrices(root, Hd);
    const Bg = this.rot([0, 1.05, 0.26], clamp(p.air * 0.25 - p.crouch * 0.12 + p.wob * 0.5, -0.25, 0.4), 0, p.lean * 0.20 + p.wob, new T.Matrix4()); Bg.premultiply(Ch); B[15].multiplyMatrices(root, Bg);
    for (const s of [-1, 1]) {
      const R = s > 0, sh = vec(J.sh, s).applyMatrix4(Ch), ha0 = vec(J.ha, s), ha = ha0.clone().applyMatrix4(S);
      if (f > 0) { ha.x += s * 0.25 * f; ha.y += (0.35 + 0.3 * Math.sin(t * 13 + s)) * f; ha.z += 0.3 * f * Math.cos(t * 11 + s * 2); }
      const el = Rider.mid(sh, ha, this.la[0], this.la[1], new T.Vector3(s * 0.8, -0.45, 0.25), new T.Vector3());
      this.bone(R ? 7 : 5, vec(J.sh, s), vec(J.el, s), sh, el, root); this.bone(R ? 8 : 6, vec(J.el, s), ha0, el, ha, root);
      // feet: the inner one kicks out in a turn, both tuck up in the air
      const inner = Math.max(0, p.kick * s), outer = Math.max(0, -p.kick * s), hip = vec(J.hip, s).applyMatrix4(P), an = vec(J.an, s);
      an.x += s * (0.13 * inner - 0.05 * outer - 0.05 * p.air); an.y += 0.012 * inner + 0.05 * outer + 0.17 * p.air + 0.01 * Math.sin(t * 31 + s) * (1 - p.air); an.z += -0.17 * inner + 0.06 * outer + 0.06 * p.air;
      if (f > 0) { an.y += 0.25 * f * (1 + Math.sin(t * 12 + s * 2)); an.z += 0.25 * f * Math.sin(t * 10 + s); }
      const kn = Rider.mid(hip, an, this.ll[0], this.ll[1], new T.Vector3(s * 0.55, 0.6, -0.6), new T.Vector3());
      this.bone(R ? 12 : 9, vec(J.hip, s), vec(J.kn, s), hip, kn, root); this.bone(R ? 13 : 10, vec(J.kn, s), vec(J.an, s), kn, an, root);
      const bo = B[R ? 14 : 11]; bo.compose(an, _q2.setFromEuler(_e.set(0.30 * inner + 0.42 * p.air - 0.1 * outer, -s * (0.30 * inner + 0.08), s * (-0.16 * inner), 'YXZ')), ONE).multiply(_m.makeTranslation(-s * J.an[0], -J.an[1], -J.an[2])).premultiply(root);
    }
  }
  anchor(out) { return out.set(0.02, 1.225, 0.105).applyMatrix4(this.bones.value[3]); }
}

// Two loose ends of the scarf as chains of points in the wind
class Scarf {
  constructor(scene, mask) {
    this.N = 11; this.step = 0.088; this.ends = [0, 1].map(() => Array.from({ length: this.N }, () => ({ p: new T.Vector3(), o: new T.Vector3() })));
    const V = this.N * 4, g = (this.g = new T.BufferGeometry()), col = [], loc = [], bon = [], idx = [];
    for (let e = 0; e < 2; e++) for (let i = 0; i < this.N; i++) for (let s = 0; s < 2; s++) { const band = i === this.N - 2 || i === this.N - 4; col.push(...(band ? [0.86, 0.80, 0.68] : pal(1)), MAT.knit); loc.push(s * 0.13, i * this.step, e * 0.5, 0.92); }
    for (let e = 0; e < 2; e++) for (let i = 0; i < this.N - 1; i++) { const a = (e * this.N + i) * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    this.pos = new T.Float32BufferAttribute(new Float32Array(V * 3), 3); this.nor = new T.Float32BufferAttribute(new Float32Array(V * 3), 3); this.pos.setUsage(T.DynamicDrawUsage); this.nor.setUsage(T.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('aCol', new T.Float32BufferAttribute(col, 4)); g.setAttribute('aLoc', new T.Float32BufferAttribute(loc, 4)); g.setIndex(idx);
    this.mesh = new T.Mesh(g, propMaterial({ DOUBLE: 1 }, { uHeroMask: mask })); this.sh = new T.Mesh(g, propDepth()); this.sh.layers.set(1); for (const m of [this.mesh, this.sh]) { m.frustumCulled = false; scene.add(m); }
  }
  reset(a) { this.ends.forEach((E, e) => E.forEach((n, i) => { n.p.set(a.x + (e - 0.5) * 0.05, a.y - i * 0.03, a.z + i * this.step * 0.9); n.o.copy(n.p); })); }
  shift(dy, dz) { for (const E of this.ends) for (const n of E) { n.p.y += dy; n.p.z += dz; n.o.y += dy; n.o.z += dz; } }
  // a: anchor, vel: speed of the rider, back: point inside her back to stay away from
  tick(a, vel, t, dt, back, floor) {
    const w = _d; this.ends.forEach((E, e) => {
      E[0].p.set(a.x + (e - 0.5) * 0.045, a.y, a.z); E[0].o.copy(E[0].p);
      const sp = vel.length();
      for (let i = 1; i < this.N; i++) {
        const n = E[i], f = i / this.N, ph = t * (7 + sp * 0.35) - i * 0.85 + e * 2.2;
        w.set(-vel.x + Math.sin(ph) * (1 + sp * 0.32) * f + Math.sin(t * 1.7 + e) * 0.8, -vel.y + Math.cos(ph * 1.13 + 1) * (0.8 + sp * 0.26) * f + 0.4 + sp * 0.06, -vel.z + 0.8);
        const vx = (n.p.x - n.o.x) / dt, vy = (n.p.y - n.o.y) / dt, vz = (n.p.z - n.o.z) / dt, k = 5.5;
        n.o.copy(n.p); const q = Math.exp(-k * dt), W = 1 - q;
        n.p.x += (vx * q + w.x * W) * dt; n.p.y += (vy * q + w.y * W) * dt - 9.8 * dt * dt * 0.8; n.p.z += (vz * q + w.z * W) * dt;
      }
      for (let it = 0; it < 6; it++) for (let i = 1; i < this.N; i++) {
        const A = E[i - 1].p, Bp = E[i].p; _b.copy(Bp).sub(A); const l = _b.length() || 1e-5, c = (l - this.step) / l; if (i === 1) Bp.addScaledVector(_b, -c); else { A.addScaledVector(_b, c * 0.5); Bp.addScaledVector(_b, -c * 0.5); }
        _b.copy(Bp).sub(back); const q = _b.length(); if (q < 0.25) Bp.addScaledVector(_b, (0.25 - q) / q); if (Bp.y < floor + 0.05) Bp.y = floor + 0.05;
      }
    });
  }
  draw(k) { // k: 0..1 between the last two steps
    const P = this.pos.array, N = this.nor.array, A = _a, Q = _b, S = _c, tn = _d; const at = (n, o) => o.copy(n.o).lerp(n.p, k);
    this.ends.forEach((E, e) => { for (let i = 0; i < this.N; i++) {
      const a = at(E[Math.max(0, i - 1)], A), b = at(E[Math.min(this.N - 1, i + 1)], Q); tn.copy(b).sub(a).normalize(); const tw = 0.65 + 0.5 * Math.sin(i * 0.5 + e * 1.7); S.set(Math.cos(tw), Math.sin(tw), 0).addScaledVector(tn, -(Math.cos(tw) * tn.x + Math.sin(tw) * tn.y)).normalize();
      const c = at(E[i], A), wd = 0.062 * (i === 0 ? 0.6 : 1), nn = Q.crossVectors(S, tn), o = (e * this.N + i) * 6; P[o] = c.x - S.x * wd; P[o + 1] = c.y - S.y * wd; P[o + 2] = c.z - S.z * wd; P[o + 3] = c.x + S.x * wd; P[o + 4] = c.y + S.y * wd; P[o + 5] = c.z + S.z * wd; for (let s = 0; s < 2; s++) { N[o + s * 3] = nn.x; N[o + s * 3 + 1] = nn.y; N[o + s * 3 + 2] = nn.z; } } });
    this.pos.needsUpdate = true; this.nor.needsUpdate = true;
  }
}
