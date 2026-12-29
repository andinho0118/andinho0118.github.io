// One material for everything that is built from parts: wood, stone, wool, leather, metal, paper ...
// plus the parts themselves: boulders, fences, logs, huts, barns, relay stations and letters.

import * as T from '../lib/three.module.min.js';
import { U, material } from './shared.js';
import { HASH, LIGHT, NEARFADE } from './glsl.js';
import { Kit, MAT, seg, ell, smin } from './kit.js';
import { mulberry, lerp, clamp } from './util.js';

const VS = `
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
in vec3 position, normal; in vec4 aCol, aLoc;
#ifdef INST
in vec4 iPos, iRot, iTint;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
#endif
#ifdef SKIN
in vec3 aBone; uniform mat4 uBones[18];
#endif
uniform vec3 uPal[4];
out vec3 vP, vN, vL, vLN; out vec4 vC, vTi; out float vAo; flat out int vM;
void main() {
  vec3 p = position, n = normal; vTi = vec4(1., 1., 1., 0.); vL = aLoc.xyz; vLN = n;
#ifdef SKIN
  mat4 B = uBones[int(aBone.x + .5)] * aBone.z + uBones[int(aBone.y + .5)] * (1. - aBone.z); p = (B * vec4(p, 1.)).xyz; n = mat3(B) * n;
#endif
#ifdef INST
  p = turn(iRot, p * iPos.w) + iPos.xyz; n = turn(iRot, n); vTi = iTint; vL *= iPos.w;
#endif
  vec4 P = modelMatrix * vec4(p, 1.); vP = P.xyz; vN = mat3(modelMatrix) * n; vC = aCol; if (aCol.r > 1.5) vC.rgb = uPal[int(aCol.r - 1.5)] * aCol.g; vAo = aLoc.w; vM = int(aCol.a + .5);
  gl_Position = projectionMatrix * viewMatrix * P;
}`;

const FS = HASH + LIGHT + NEARFADE + `
in vec3 vP, vN, vL, vLN; in vec4 vC, vTi; in float vAo; flat in int vM; layout(location = 0) out vec4 o;
uniform sampler2D uNoise, uRockA, uRockN, uSnowT; uniform float uHeroMask, uGlow; uniform vec3 uPal[4];
vec3 bump(vec3 P, vec3 N, float h, float k) { vec3 dx = dFdx(P), dy = dFdy(P), a = cross(dy, N), b = cross(N, dx); float d = dot(dx, a); vec3 g = sign(d) * (dFdx(h) * a + dFdy(h) * b); return normalize(abs(d) * N - k * g); }
void main() {
  vec3 P = vP, N = normalize(vN), G = N, V = normalize(uCam - P), l = vL; float dist = distance(P, uCam);
#ifdef INST
  nearFade(P, 1.6);
#endif
  if (!gl_FrontFacing) { N = -N; G = -G; }
  vec3 alb = vC.rgb * vTi.rgb;
  float rough = .75, metal = 0., ao = vAo, wrap = 0., h = 0., k = 0., fd = 1. / (1. + dist * dist / 60.), a = uHeroMask > 0. ? 2. : 1.; vec3 add = vec3(0.);
  if (uLv < 2) { if (vM == 10) add = alb * .8; o = vec4(lit(P, N, V, alb, 1., 0., ao, 0., 1.) + add, a); return; }
  if (vM == 1) { vec2 q = vec2(l.x * .9, l.y * 5. + l.z * 7.3); float g = texture(uNoise, q * vec2(.35, 1.)).r, f = texture(uNoise, q * vec2(1.2, 5.) + .3).g; h = f * .5 + g; k = .0022 * fd; alb *= mix(.50, 1.35, sat(g * 1.3 - .15)) * mix(.8, 1.12, f); rough = mix(.52, .74, f); }
  else if (vM == 2) { float g = texture(uNoise, vec2(l.x * .55, l.y * 3.2)).r, f = texture(uNoise, vec2(l.x * 1.4, l.y * 5.)).b; h = g + f * .7; k = .02 * fd; alb *= mix(.35, 1.5, g) * mix(.5, 1.1, sat(f * 3.)); rough = .9; }
  else if (vM == 3) { vec3 w = pow(abs(vLN), vec3(4.)); w /= w.x + w.y + w.z; vec3 q = l / 2.6 + vTi.a * 3.1, r = l / 9. + vTi.a;
    vec4 c = texture(uRockA, q.zy) * w.x + texture(uRockA, q.xz) * w.y + texture(uRockA, q.xy) * w.z, b = texture(uRockA, r.zy) * w.x + texture(uRockA, r.xz) * w.y + texture(uRockA, r.xy) * w.z, n = texture(uRockN, q.zy) * w.x + texture(uRockN, q.xz) * w.y + texture(uRockN, q.xy) * w.z;
    alb *= c.rgb * mix(.7, 1.5, b.a) * 2.7 * vec3(1.07, .98, .89); rough = n.b; ao *= n.a; h = c.a + b.a; k = .10 * fd + .02; }
  else if (vM == 4) { vec4 s = texture(uSnowT, P.xz / 4.); alb = vec3(.80, .825, .865) * vC.rgb; h = s.b; k = .05 * fd; rough = .6; wrap = .18; }
  else if (vM == 5) { float g = texture(uNoise, l.xy * 6. + l.z).g; metal = 1.; rough = mix(.28, .5, g) + .1 * (1. - vC.a * 0.); alb *= mix(.6, 1.1, g); }
  else if (vM == 6 || vM == 7) { // cloth and knitting
    if (vM == 7) { vec2 q = vec2(l.x + l.z * .6, l.y) * vec2(46., 58.); q.y += abs(fract(q.x) - .5) * 1.1; float r = 1. - abs(fract(q.y) - .5) * 2., s = abs(fract(q.x) - .5) * 2.; h = r * .6 + s * .4; k = .0032 * fd; alb *= mix(.55, 1.12, h); }
    else { float w = texture(uNoise, (l.xy + l.z * .7) * 9.).r, f = h1(ih3(ivec3(floor(l * 420.)))); h = f * .3 * step(dist, 4.) + w; k = .0022 * fd; alb *= mix(.72, 1.18, w) * mix(.86, 1.1, mix(.5, f, sat(2. - dist * .5))); }
    rough = .92; wrap = .15; float fr = pow(1. - sat(dot(N, V)), 3.); alb = mix(alb, min(alb * 1.8 + .04, vec3(1.)), fr * .55); }
  else if (vM == 8) { float p = texture(uNoise, (l.xy + l.zz * .8) * 7.).b, w = texture(uNoise, l.xy * 1.7 + l.z).r; h = sat(p * 2.5) * .4 + w; k = .003 * fd; alb *= mix(.55, 1.35, w) * mix(.75, 1., sat(p * 4.)); rough = mix(.38, .62, w); }
  else if (vM == 9) { // an envelope: flap, folded edges, coloured border
    vec2 q = l.xy; float e = max(abs(q.x) / .31, abs(q.y) / .21), s = fract((q.x + q.y) * 7.); if (vC.a > 0. && abs(vLN.z) > .5) { float f = q.y + .02 - abs(q.x) * .62 ; float line = smoothstep(.007, .0, abs(f + .0)) * step(q.y, .2) + smoothstep(.006, .0, abs(q.y + .205 - abs(abs(q.x) - .31) * .55)) * .4 * step(q.y, -.02); alb *= 1. - .35 * line; if (e > .905) alb = s < .28 ? vec3(.60, .075, .050) : s > .5 && s < .78 ? vec3(.022, .110, .135) : vec3(.92, .90, .84); }
    alb *= mix(.93, 1.04, texture(uNoise, q * 1.3).r); rough = .8; wrap = .25; add = alb * uSunCol * .16; }
  else if (vM == 10) { add = alb * uGlow; alb *= .3; }
  else if (vM == 11) { rough = .12; alb = vec3(.55, .68, .74); }
  else if (vM == 12) { rough = .5; wrap = .3; alb *= mix(.92, 1.06, texture(uNoise, l.xy * 3.).r); }
  else if (vM == 13) { float g = texture(uNoise, vec2(l.x * 2., (l.y + l.z) * 9.)).r; h = g; k = .03 * fd; alb *= mix(.30, 1.45, g) * mix(.7, 1.15, texture(uNoise, vec2(l.y * 1.3, l.z * 5.)).g); rough = .95; }
  else if (vM == 14) { vec2 q = vec2(l.x * 6. + floor(l.y * 4.) * .37, l.y * 4.), i = floor(q), f = fract(q); float r = h1(ih2(ivec2(i))); h = f.y * .7 + r * .3; k = .02 * fd; alb *= mix(.45, 1.3, r) * smoothstep(.0, .08, f.x) * smoothstep(.0, .12, f.y); rough = .85; }
  else { h = texture(uNoise, l.xy * 2. + l.z).r; k = .001; alb *= mix(.9, 1.06, h); rough = .6; }
  if (k > 0. && uLv >= 2) N = bump(P, N, h, k);
#ifdef INST
  // snow on top of things that stand outside
  if (vTi.a > 0. && vM != 4 && vM != 9 && vM != 10 && vM != 11 && vM != 13) { float s = smoothstep(.50, .66, G.y - max(0., .8 - vTi.a) * .8 + (texture(uNoise, P.xz / 4.).r - .5) * .55 + (h - .5) * .08) * min(1., vTi.a * 1.6); alb = mix(alb, vec3(.80, .825, .865), s); rough = mix(rough, .6, s); metal *= 1. - s; N = normalize(mix(N, G, s * .7)); wrap = mix(wrap, .18, s); }
#endif
  float vis = sunAt(P, G);
  vec3 c = lit(P, N, V, alb, rough, metal, ao, wrap, vis);
  if (uLv >= 3 && (vM == 6 || vM == 7 || vM == 9)) c += alb * uSunCol * pow(sat(dot(-V, uSun)), 4.) * pow(1. - sat(dot(N, V)), 2.) * vis * 1.6; // fuzz lit from behind
  if (uLv < 3) add *= .12;
  o = vec4(c + add, a);
}`;
const DFS = `out vec4 o; void main() { o = vec4(1.); }`;

export const PAL = { value: [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()] };
export const GLOW = { value: 9 };
export const propMaterial = (d = {}, u = {}) => material(VS, FS, { defines: d, uniforms: { uHeroMask: { value: 0 }, uGlow: GLOW, uPal: PAL, ...u }, side: d.DOUBLE ? T.DoubleSide : T.FrontSide });
export const propDepth = (d = {}, u = {}) => material(VS, DFS, { defines: d, uniforms: { uPal: PAL, ...u }, side: T.DoubleSide });

const lin = (r, g, b) => [r, g, b].map((x) => Math.pow(x / 255, 2.2));
export const C = {
  ash: lin(196, 152, 98), pine: lin(150, 110, 72), old: lin(122, 98, 78), dark: lin(84, 62, 46), snow: [1, 1, 1], stone: [1, 1, 1], brass: [0.75, 0.52, 0.22], iron: [0.30, 0.29, 0.28],
  leather: lin(150, 92, 44), boot: lin(86, 54, 34), loden: lin(72, 70, 60), paper: [0.86, 0.82, 0.72], wax: lin(168, 32, 30), skin: lin(226, 168, 138), hair: lin(134, 78, 40), hay: lin(158, 132, 88), lamp: [1.0, 0.56, 0.20], bark: lin(110, 88, 70), cut: lin(214, 176, 122),
};

// ---- parts ----
// Boulders: a ball cut by planes, so the faces are flat and the edges sharp
function boulder(k, seed, flatness, N = 8) {
  const r = mulberry(seed), planes = [];
  for (let i = 0; i < 15; i++) { const a = r() * 6.283, y = r() * 1.7 - 0.75, s = Math.sqrt(Math.max(0, 1 - y * y * 0.9)); const n = [Math.cos(a) * s, y, Math.sin(a) * s], l = Math.hypot(...n); planes.push([n[0] / l, n[1] / l, n[2] / l, 0.52 + r() * 0.40]); }
  const faces = [], pt = (d) => { let t = 1.25; for (const p of planes) { const c = d[0] * p[0] + d[1] * p[1] + d[2] * p[2]; if (c > 0.05) t = Math.min(t, p[3] / c); } const b = 1 + 0.035 * Math.sin(d[0] * 9 + seed) * Math.sin(d[1] * 11) * Math.sin(d[2] * 8); return [d[0] * t * b, d[1] * t * b * flatness, d[2] * t * b]; };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const g = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const d = [0, 0, 0]; d[ax] = s; d[(ax + 1) % 3] = Math.tan(((i / N) * 2 - 1) * 0.7854); d[(ax + 2) % 3] = Math.tan(((j / N) * 2 - 1) * 0.7854); const l = Math.hypot(...d); g.push(pt(d.map((e) => e / l))); }
    faces.push(g);
  }
  k.begin();
  for (const g of faces) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = g[j * (N + 1) + i], b = g[j * (N + 1) + i + 1], c = g[(j + 1) * (N + 1) + i + 1], d = g[(j + 1) * (N + 1) + i];
    for (const [p, q, s] of [[a, b, c], [a, c, d]]) {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = s[0] - p[0], vy = s[1] - p[1], vz = s[2] - p[2]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((e) => e / l); if (n[0] * p[0] + n[1] * p[1] + n[2] * p[2] < 0) n = n.map((e) => -e);
      const ids = [p, q, s].map((e) => k.vert(e[0], e[1], e[2], n[0], n[1], n[2], e[0], e[1], e[2], lerp(0.45, 1, clamp(e[1] * 0.8 + 0.7, 0, 1)))); k.tri(...ids);
    }
  }
}
// a soft cushion of snow
const cushion = (k, w, h, d) => { k.use(C.snow, MAT.snow); k.ball(w / 2, h, d / 2, 14, 8, 0.05); };

function fence(k) { // 4 m of split rails
  const r = mulberry(9);
  for (const x of [-1.9, 0, 1.9]) { k.push().move(x, -0.4, 0).turn(0, r() * 3, (r() - 0.5) * 0.1).use(C.old, MAT.bark).lathe([[0.07, 0], [0.065, 1.42, 1], [0, 1.45]], 7, 0.08).pop(); k.push().move(x, 1.05, 0); cushion(k, 0.24, 0.09, 0.24); k.pop(); }
  for (const [y, z] of [[0.42, 0.09], [0.82, -0.09]]) { k.use(C.old, MAT.wood).beam([[-2.15, y + 0.03, z], [-0.7, y - 0.03, z + 0.02], [0.8, y + 0.03, z - 0.02], [2.15, y - 0.02, z]], 0.06, 0.13, { side: [0, 0, 1], seg: 3 }); k.use(C.snow, MAT.snow).beam([[-2.1, y + 0.115, z, 0.05, 0.03], [-0.9, y + 0.075, z, 0.10, 0.08], [0.6, y + 0.10, z, 0.11, 0.09], [2.1, y + 0.065, z, 0.05, 0.03]], 0.1, 0.07, { side: [0, 0, 1], seg: 4, round: 6 }); }
}
function log(k) { // fallen trunk, 6 m, lying across
  const r = mulberry(21);
  k.push().turn(0, 0, -Math.PI / 2).move(0, -3.1, 0).use(C.bark, MAT.bark).lathe([[0.29, 0, 1], [0.27, 2], [0.25, 4.2], [0.22, 6.2, 1]], 14, 0.05).pop();
  for (const [x, rad, s] of [[-3.1, 0.285, -1], [3.1, 0.215, 1]]) { k.push().move(x, 0, 0).turn(0, 0, (-Math.PI / 2) * s).use(C.cut, MAT.wood).lathe([[rad, -0.02], [rad * 0.98, 0.015, 1], [0, 0.02]], 14).pop(); }
  for (let i = 0; i < 9; i++) { const x = lerp(-2.6, 2.7, r()), a = r() * 5 - 1; k.push().move(x, 0, 0).turn(a, 0, 0.4 * (r() - 0.3)).move(0, 0.2, 0).use(C.bark, MAT.bark).lathe([[0.045, 0], [0.028, 0.35 + r() * 0.4, 1], [0, 0.45 + r() * 0.4]], 5).pop(); }
  k.use(C.snow, MAT.snow).beam([[-3.0, 0.27, 0, 0.12, 0.03], [-1.8, 0.31, 0.01, 0.36, 0.14], [-0.2, 0.30, -0.02, 0.40, 0.17], [1.3, 0.28, 0.02, 0.33, 0.13], [2.9, 0.22, 0, 0.10, 0.03]], 0.3, 0.1, { side: [0, 0, 1], seg: 6, round: 9 });
}
function gable(k, w, d, h, over, mat) { // two roof planes with a thick load of snow
  const a = Math.atan2(h, w / 2), len = Math.hypot(w / 2, h) + over;
  for (const s of [-1, 1]) {
    k.push().move(0, h, 0).turn(0, 0, -a * s).move((s * len) / 2, 0.03, 0).use(C.dark, mat).box(len, 0.07, d + over * 1.6, 0.02, 2);
    k.move(0, 0.05, 0).use(C.snow, MAT.snow).push().move(-s * 0.1, 0.13, 0).box(len + 0.05, 0.36, d + over * 1.6 + 0.16, 0.16, 2).pop();
    k.use(C.snow, MAT.ice); const r = mulberry(31 + s); for (let i = 0; i < 16; i++) { const z = lerp(-0.5, 0.5, (i + r() * 0.8) / 16) * (d + over * 1.4), q = 0.12 + r() * 0.42; k.push().move((s * len) / 2 + s * 0.03, -0.05, z).turn(0, 0, a * s).turn(Math.PI, 0, 0).lathe([[0.028, 0], [0.016, q * 0.5], [0.001, q]], 5).pop(); }
    k.pop();
  }
}
function hut(k) { // log hut with stone base, lit windows, stacked firewood
  const W = 5.2, D = 6.4, H = 2.3;
  k.push().move(0, -0.6, 0).use(C.stone, MAT.stone, 0.8).box(W + 0.3, 1.5, D + 0.3, 0.06).pop();
  for (let i = 0; i < 9; i++) { const y = 1.05 + i * 0.255; for (const s of [-1, 1]) { k.use(C.pine, MAT.wood, 0.92).beam([[-W / 2 - 0.28, y, (s * D) / 2], [W / 2 + 0.28, y, (s * D) / 2]], 0.24, 0.27, { side: [0, 0, 1], seg: 1, round: 8 }).beam([[(s * W) / 2, y + 0.12, -D / 2 - 0.28], [(s * W) / 2, y + 0.12, D / 2 + 0.28]], 0.24, 0.27, { side: [1, 0, 0], seg: 1, round: 8 }); } }
  for (const s of [-1, 1]) { k.begin(); k.use(C.old, MAT.wood, 0.9); const z = (s * D) / 2, n = [0, 0, s], a = k.vert(-W / 2, 1 + H, z, ...n, 0, -W / 2, 0), b = k.vert(W / 2, 1 + H, z, ...n, 0, W / 2, 0), c = k.vert(0, 1 + H + 1.75, z, ...n, 1.75, 0, 0); k.tri(a, b, c); }
  k.push().move(0, 1 + H - 0.12, 0); gable(k, W, D, 1.9, 0.75, MAT.shingle); k.pop();
  const win = (x, y, z, ry) => { k.push().move(x, y, z).turn(0, ry, 0).use(C.lamp, MAT.glow).box(0.62, 0.66, 0.05, 0.005).use(C.ash, MAT.wood); for (const s of [-1, 1]) { k.push().move(s * 0.35, 0, 0.04).box(0.09, 0.86, 0.12, 0.015, 1).pop(); k.push().move(0, s * 0.38, 0.04).box(0.80, 0.09, 0.13, 0.015, 0).pop(); k.push().move(s * 0.62, 0, 0.03).use(lin(142, 48, 38), MAT.wood).box(0.42, 0.80, 0.045, 0.01, 1).use(C.ash, MAT.wood).pop(); } k.box(0.045, 0.68, 0.075, 0.008, 1).box(0.66, 0.045, 0.075, 0.008, 0); k.push().move(0, -0.42, 0.13); cushion(k, 0.92, 0.09, 0.24); k.pop().pop(); };
  for (const s of [-1, 1]) { win(s * 1.35, 2.15, D / 2 + 0.1, 0); win(s * 1.35, 2.15, -D / 2 - 0.1, Math.PI); win(s * (W / 2 + 0.12), 2.2, -1.3, (s * Math.PI) / 2); win(s * (W / 2 + 0.12), 2.2, 1.5, (s * Math.PI) / 2); }
  k.push().move(0, 1.75, D / 2 + 0.12).use(lin(96, 60, 40), MAT.wood).box(0.95, 1.75, 0.09, 0.02, 1).pop();
  k.push().move(-1.2, 1 + H + 0.9, -1.2).use(C.stone, MAT.stone).box(0.62, 2.3, 0.62, 0.05).move(0, 1.2, 0); cushion(k, 0.72, 0.18, 0.72); k.pop();
  const r = mulberry(4); for (let i = 0; i < 40; i++) { const y = 0.35 + Math.floor(i / 10) * 0.2, z = -2.6 + (i % 10) * 0.21 + (Math.floor(i / 10) % 2) * 0.1; k.push().move(W / 2 + 0.55, y, z).turn(r(), 0, -Math.PI / 2).move(0, -0.25, 0).use(i % 3 ? C.bark : C.old, MAT.bark).lathe([[0, 0], [0.095, 0, 1], [0.09, 0.5, 1], [0, 0.5]], 7, 0.05).pop(); }
  k.push().move(W / 2 + 0.55, 1.2, -1.65); cushion(k, 0.75, 0.2, 2.3); k.pop();
}
function barn(k) { // open hay barn, the run leads straight through it
  const W = 8.4, D = 9, H = 3.7;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) { const z = lerp(-D / 2 + 0.2, D / 2 - 0.2, i / 3); k.use(C.old, MAT.wood).push().move((s * W) / 2, H / 2 - 0.4, z).box(0.26, H + 0.9, 0.26, 0.03, 1).pop(); k.beam([[(s * W) / 2, H - 1.1, z], [s * (W / 2 - 1.15), H + 0.05, z]], 0.13, 0.15, { side: [0, 0, 1], seg: 1 }); }
    for (let i = 0; i < 13; i++) { const y = 0.2 + i * 0.275; k.use(i % 4 === 1 ? C.pine : C.old, MAT.wood, 0.95).push().move(s * (W / 2 + 0.14), y, (i % 3) * 0.03).box(0.06, 0.24, D + 0.3, 0.012, 2).pop(); }
    k.push().move(s * (W / 2 - 1.0), 0.5, -1.2 * s).use(C.hay, MAT.hay).ball(1.05, 1.25, 2.6, 14, 9, 0.12).pop();
  }
  for (let i = 0; i < 4; i++) { const z = lerp(-D / 2 + 0.2, D / 2 - 0.2, i / 3); k.use(C.old, MAT.wood).push().move(0, H + 0.12, z).box(W + 0.6, 0.26, 0.24, 0.03, 0).pop(); }
  for (const s of [-1, 1]) for (let i = 0; i < 15; i++) { const x = lerp(-W / 2, W / 2, (i + 0.5) / 15), h = 2.45 * (1 - Math.abs(x) / (W / 2)); if (h > 0.2) k.use(i % 3 ? C.old : C.pine, MAT.wood).push().move(x, H + 0.25 + h / 2, s * (D / 2 - 0.1)).box(W / 15 - 0.03, h, 0.05, 0.01, 1).pop(); }
  k.push().move(0, H + 0.2, 0); gable(k, W, D, 2.55, 0.85, MAT.shingle); k.pop();
}
function lantern(k) { k.use(C.iron, MAT.metal).lathe([[0, -0.02], [0.105, -0.02, 1], [0.105, 0.02, 1], [0.07, 0.03]], 6).push().move(0, 0.32, 0).lathe([[0.13, 0, 1], [0.03, 0.12, 1], [0.03, 0.16, 1], [0, 0.17]], 6).pop(); k.use(C.lamp, MAT.glow).push().move(0, 0.03, 0).lathe([[0.075, 0], [0.085, 0.15], [0.07, 0.29]], 6).pop(); k.use(C.iron, MAT.metal); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; k.push().move(Math.cos(a) * 0.095, 0.17, Math.sin(a) * 0.095).box(0.014, 0.32, 0.014, 0).pop(); } }
function station(k) { // relay station: a timber arch over the run with lanterns, a bell and a letter box
  const X = 7.2, H = 4.7;
  for (const s of [-1, 1]) {
    k.use(C.pine, MAT.wood).beam([[s * (X + 0.45), -0.8, 0], [s * X, H * 0.55, 0], [s * (X - 0.35), H, 0]], 0.36, 0.36, { side: [0, 0, 1], seg: 5, r: 0.08 });
    k.beam([[s * (X + 0.1), H * 0.52, 0], [s * (X - 1.6), H + 0.02, 0]], 0.2, 0.2, { side: [0, 0, 1], seg: 1 });
    k.push().move(s * (X + 0.3), -0.15, 0).use(C.stone, MAT.stone); boulder(k.push().scale(0.75, 0.62, 0.75), 60 + s, 0.8, 6); k.pop().pop();
    k.push().move(s * (X - 0.75), 2.55, 0.32); lantern(k.push().scale(1.55)); k.pop(); k.use(C.iron, MAT.metal).tube([[s * 0.45, 0.62, -0.3], [0, 0.66, 0], [0, 0.5, 0]], 0.018).pop();
  }
  k.use(C.pine, MAT.wood).beam([[-X - 0.7, H - 0.12, 0], [-X * 0.4, H + 0.14, 0], [X * 0.4, H + 0.14, 0], [X + 0.7, H - 0.12, 0]], 0.38, 0.4, { side: [0, 0, 1], seg: 5, r: 0.09 });
  k.use(C.snow, MAT.snow).beam([[-X - 0.6, H + 0.10, 0, 0.1, 0.03], [-X * 0.5, H + 0.40, 0, 0.46, 0.26], [0, H + 0.46, 0, 0.52, 0.32], [X * 0.5, H + 0.40, 0, 0.44, 0.24], [X + 0.6, H + 0.10, 0, 0.1, 0.03]], 0.4, 0.2, { side: [0, 0, 1], seg: 7, round: 9 });
  k.push().move(0, H - 0.72, 0).use(C.ash, MAT.wood).box(2.7, 0.78, 0.1, 0.03, 0).use([0.86, 0.82, 0.72], MAT.paint); // sign with an envelope and a summit
  for (const z of [0.062, -0.062]) { k.push().move(0, 0, z); k.push().box(0.86, 0.52, 0.02, 0.008).pop(); k.use(C.wax, MAT.paint); k.beam([[-0.38, 0.2, z > 0 ? 0.014 : -0.014], [0, -0.06, z > 0 ? 0.014 : -0.014], [0.38, 0.2, z > 0 ? 0.014 : -0.014]], 0.012, 0.045, { side: [0, 0, 1], seg: 1 }); k.use([0.86, 0.82, 0.72], MAT.paint).pop(); }
  for (const s of [-1, 1]) k.use(C.iron, MAT.metal).push().move(s * 1.1, 0.5, 0).box(0.03, 0.36, 0.03, 0).pop(); k.pop();
  k.push().move(3.0, H - 0.05, 0).use(C.iron, MAT.metal).box(0.05, 0.3, 0.05, 0.01).move(0, -0.62, 0).use(C.brass, MAT.metal).lathe([[0.02, 0.5], [0.13, 0.46], [0.17, 0.25], [0.21, 0.08], [0.27, 0, 1], [0.24, 0.01]], 18).use(C.iron, MAT.metal).push().move(0, -0.02, 0).ball(0.05, 0.06, 0.05, 8, 6).pop().pop();
  // pennants along the beam
  const r = mulberry(8); for (let i = 0; i < 22; i++) { const t = (i + 0.5) / 22, x = lerp(-X + 1.2, X - 1.2, t); if (Math.abs(x) < 1.6 || Math.abs(x - 3) < 0.5) continue; const y = H - 0.14 - 0.12 * Math.sin(t * Math.PI * 6) ** 2; k.begin(); k.use(i % 2 ? C.wax : [0.86, 0.84, 0.78], MAT.wool); for (const z of [1, -1]) { const a = k.vert(x - 0.14, y, 0.2, 0, 0, z, x, y, 0), b = k.vert(x + 0.14, y, 0.2, 0, 0, z, x + 0.28, y, 0), c = k.vert(x + (r() - 0.5) * 0.06, y - 0.46, 0.24, 0, 0, z, x + 0.14, y - 0.46, 0); k.idx.push(a, b, c); } }
  k.push().move(-X + 0.25, 1.25, 0.34).use(C.wax, MAT.paint).box(0.44, 0.56, 0.3, 0.05).use([0.86, 0.82, 0.72], MAT.paint).push().move(0, 0.05, 0.155).box(0.26, 0.16, 0.01, 0.004).pop().use(C.iron, MAT.metal).push().move(0, 0.19, 0.155).box(0.3, 0.035, 0.012, 0.004).pop().push().move(0, 0.3, 0); cushion(k, 0.5, 0.12, 0.36); k.pop().pop();
}
function letter(k) {
  k.use(C.paper, MAT.paper).box(0.62, 0.42, 0.035, 0.012);
  for (const z of [0.018, -0.018]) { k.push().move(0, -0.015, z).turn(Math.PI / 2, 0, 0).use(C.wax, MAT.leather).lathe([[0, -0.012], [0.058, -0.012], [0.066, 0], [0.058, 0.012], [0, 0.014]], 12, 0.05).pop(); }
}
function signpost(k) { k.push().move(0, -0.4, 0).use(C.old, MAT.wood).cyl(0.06, 0.055, 2.6, 7, 0.01).pop(); for (const [y, a, s] of [[1.85, 0.5, 1], [1.55, -0.6, -1]]) { k.push().move(0, y, 0).turn(0, a, 0).use(lin(236, 184, 20), MAT.paint); k.push().move(s * 0.38, 0, 0.07).box(0.72, 0.2, 0.03, 0.008).move(s * 0.36, 0, 0).turn(0, 0, 0.785).box(0.142, 0.142, 0.03, 0.006).pop().pop(); } k.push().move(0, 2.2, 0); cushion(k, 0.2, 0.1, 0.2); k.pop(); }
// a mark painted on stone: white, red, white
function cairn(k) { boulder(k.use(C.stone, MAT.stone).push().scale(0.5, 0.42, 0.5), 91, 0.8, 5); k.pop(); k.push().move(0.05, 0.42, 0); boulder(k.use(C.stone, MAT.stone).push().scale(0.32, 0.28, 0.32), 92, 0.8, 5); k.pop().move(-0.03, 0.27, 0); boulder(k.push().scale(0.2, 0.18, 0.2), 93, 0.8, 5); k.pop().pop(); }

export function buildParts(fine = false) {
  const out = {}, make = (n, f) => { const k = new Kit(); f(k); out[n] = k.geometry(); out[n].tris = k.tris; };
  for (let i = 0; i < 4; i++) { make('rock' + i, (k) => { k.use(C.stone, MAT.stone); boulder(k, 40 + i * 7, i === 3 ? 0.55 : 0.82, fine ? 14 : 9); }); make('rockL' + i, (k) => { k.use(C.stone, MAT.stone); boulder(k, 40 + i * 7, i === 3 ? 0.55 : 0.82, fine ? 7 : 4); }); }
  make('fence', fence); make('log', log); make('hut', hut); make('barn', barn); make('station', station); make('letter', letter); make('signpost', signpost); make('cairn', cairn);
  // LEVEL 0: plain shapes
  const plain = (n, f) => make('p_' + n, f), b = (k, c, x, y, z, w, h, d) => k.use(c, 0).push().move(x, y, z).box(w, h, d, 0).pop();
  plain('tree', (k) => { b(k, [0.38, 0.24, 0.13], 0, 0.08, 0, 0.05, 0.2, 0.05); k.use([0.12, 0.42, 0.22], 0); k.push().move(0, 0.13, 0).lathe([[0.19, 0, 1], [0, 0.45]], 7).pop(); k.push().move(0, 0.42, 0).use([0.16, 0.50, 0.27], 0).lathe([[0.14, 0, 1], [0, 0.56]], 7).pop(); });
  plain('rock', (k) => b(k, [0.46, 0.48, 0.52], 0, 0.1, 0, 1.5, 1.4, 1.5)); plain('fence', (k) => { b(k, [0.50, 0.32, 0.18], 0, 0.45, 0, 4.2, 0.9, 0.16); }); plain('log', (k) => b(k, [0.42, 0.27, 0.15], 0, 0, 0, 6.2, 0.55, 0.55));
  plain('letter', (k) => { b(k, [0.98, 0.95, 0.85], 0, 0, 0, 0.62, 0.42, 0.06); b(k, [0.85, 0.2, 0.2], 0, 0, 0, 0.12, 0.12, 0.08); });
  plain('hut', (k) => { b(k, [0.55, 0.36, 0.20], 0, 1.6, 0, 5.2, 3.4, 6.4); b(k, [0.95, 0.96, 1], 0, 3.7, 0, 6.4, 0.8, 7.4); });
  plain('barn', (k) => { for (const s of [-1, 1]) b(k, [0.50, 0.32, 0.18], s * 4.3, 1.9, 0, 0.3, 4, 9); b(k, [0.95, 0.96, 1], 0, 4.4, 0, 9.6, 0.8, 9.8); });
  plain('station', (k) => { for (const s of [-1, 1]) b(k, [0.50, 0.32, 0.18], s * 7.2, 2, 0, 0.4, 5.4, 0.4); b(k, [0.85, 0.2, 0.2], 0, 4.7, 0, 15, 0.5, 0.4); });
  plain('signpost', (k) => b(k, [0.95, 0.75, 0.1], 0, 1, 0, 0.8, 0.25, 0.1)); plain('cairn', (k) => b(k, [0.46, 0.48, 0.52], 0, 0.2, 0, 0.7, 0.7, 0.7));
  return out;
}

// Instanced drawing of one part. put() each frame the list changes.
export class Batch {
  constructor(parent, geo, mat, depth, max, layers) {
    const g = (this.g = new T.InstancedBufferGeometry()); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    this.max = max; this.a = ['iPos', 'iRot', 'iTint'].map((n) => { const b = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); b.setUsage(T.DynamicDrawUsage); g.setAttribute(n, b); return b; }); g.instanceCount = 0;
    this.m = new T.Mesh(g, mat); this.m.frustumCulled = false; parent.add(this.m); this.n = 0;
    if (depth) { this.s = new T.Mesh(g, depth); this.s.frustumCulled = false; this.s.layers.set(layers[0]); layers.slice(1).forEach((l) => this.s.layers.enable(l)); if (layers.includes(3)) this.s.layers.enable(4); parent.add(this.s); }
  }
  reset() { this.n = 0; }
  put(x, y, z, s, q, tint, a) { if (this.n >= this.max) return; const i = this.n++ * 4, [p, r, t] = this.a; p.array[i] = x; p.array[i + 1] = y; p.array[i + 2] = z; p.array[i + 3] = s; r.array[i] = q.x; r.array[i + 1] = q.y; r.array[i + 2] = q.z; r.array[i + 3] = q.w; t.array[i] = tint; t.array[i + 1] = tint; t.array[i + 2] = tint; t.array[i + 3] = a; }
  done() { this.g.instanceCount = this.n; for (const b of this.a) { b.clearUpdateRanges(); b.addUpdateRange(0, Math.max(4, this.n * 4)); b.needsUpdate = true; } this.m.visible = this.n > 0; if (this.s) this.s.visible = this.n > 0; }
  show(v) { this.m.visible = v && this.n > 0; if (this.s) this.s.visible = v && this.n > 0; }
}
