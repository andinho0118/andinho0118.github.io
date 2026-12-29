// Spruces with snow on every branch. Near ones are real geometry, far ones are pictures of the
// near one taken once at the start, with colour and normals, so the light still falls on them.

import * as T from '../lib/three.module.min.js';
import { U, material, target } from './shared.js';
import { HASH, LIGHT, NEARFADE } from './glsl.js';
import { mulberry, lerp, clamp } from './util.js';
import { L, SLOPE } from './land.js';

const HEADV = `uniform mat4 projectionMatrix, viewMatrix, modelMatrix;`;
// aK: kind (0 trunk, 1 needles, 2 snow), sway, occlusion
const VS = HEADV + `
in vec3 position, normal, aK; in vec2 aUV;
#ifdef INST
in vec4 iPos, iRot; // x y z size, rotation tint lean fade
#endif
out vec3 vP, vN, vT; out vec2 vUV; out vec3 vK; out float vTint, vFade, vTop;
void main() {
  vec3 p = position, n = normal; float size = 1.; vTint = .5; vFade = 0.; vTop = p.y;
#ifdef INST
  size = iPos.w; float c = cos(iRot.x), s = sin(iRot.x); mat3 R = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
  float w = uTime * 1.1 + iPos.x * .13 + iPos.z * .11; p.xz += aK.y * .012 * vec2(sin(w + p.y * 5.), cos(w * .83 + p.y * 4.)) * step(3., float(uLv));
  p = R * p; n = R * n; p.x += p.y * p.y * iRot.z; vec3 P = iPos.xyz + p * size; vTint = iRot.y; vFade = iRot.w; vT = R * vec3(1., 0., 0.);
#else
  vec3 P = (modelMatrix * vec4(p, 1.)).xyz; vT = vec3(1., 0., 0.);
#endif
  vP = P; vN = n; vUV = aUV; vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.);
}`;
// small pictures of thin things fade away, so the cut-off follows the size on the screen
const CUT = `float grow(vec2 uv, vec2 size) { vec2 a = dFdx(uv) * size, b = dFdy(uv) * size; return 1. + .30 * max(0., .5 * log2(max(dot(a, a), dot(b, b)) + 1e-6)); }
`;
const ALPHA = CUT + `uniform sampler2D uBranch, uBranchN; in vec2 vUV; in vec3 vK;`;
const FS = `
#ifndef BAKE
` + HASH + LIGHT + NEARFADE + `
#endif
` + ALPHA + `
in vec3 vP, vN, vT; in float vTint, vFade, vTop; layout(location = 0) out vec4 o; uniform sampler2D uNoise, uForest; uniform int uBake;
void main() {
  vec4 t = vec4(.6, 0., .6, 1.); vec3 N = normalize(vN); int kind = int(vK.x + .5); float ao = vK.z, rough = .8, snow = 0.;
  if (kind == 1) { t = texture(uBranch, vUV); if (t.a * grow(vUV, vec2(textureSize(uBranch, 0))) < .42) discard; if (!gl_FrontFacing && uBake == 0) N = -N; }
#ifndef BAKE
  nearFade(vP, 2.2); if (vFade > 0. && fade(gl_FragCoord.xy) < vFade) discard;
#endif
  vec3 V = normalize(uCam - vP), alb;
  vec3 green = mix(vec3(.036, .066, .040), vec3(.070, .100, .046), vTint);
  if (kind == 0) { float b = texture(uNoise, vUV * vec2(3., .6)).r; alb = vec3(.105, .078, .058) * mix(.5, 1.5, b); snow = smoothstep(.62, .70, texture(uNoise, vUV * vec2(1., .35)).g + dot(vN, vec3(-.12, 0., .12))); }
  else if (kind == 1) { alb = green * mix(.45, 1.7, t.r); snow = sat(t.g * 1.25) * smoothstep(-.45, .25, vN.y) * (gl_FrontFacing || uBake > 0 ? 1. : .55); vec2 q = texture(uBranchN, vUV).rg - .5; N = normalize(N + vT * q.x * 1.2 + vec3(0., 0., q.y * 1.2)); ao *= mix(.55, 1., t.b); }
  else if (kind == 3) { float b = texture(uNoise, vUV).r; alb = green * mix(.25, .8, b); }
  else { alb = vec3(.8); snow = 1.; vec2 q = texture(uNoise, vUV * 2.).rg - .5; N = normalize(N + vec3(q.x, 0., q.y) * .8); }
#ifdef BAKE
  alb = mix(alb, vec3(.80, .83, .87), snow * .96); o = uBake == 1 ? vec4(sqrt(alb), 1.) : vec4(N * .5 + .5, ao);
#else
  if (uLv == 1) { alb = kind == 0 ? vec3(.24, .17, .12) : kind == 3 ? vec3(.06, .14, .08) : mix(vec3(.10, .22, .13), vec3(.90, .93, .97), step(.5, kind == 2 ? 1. : 0.)); o = vec4(lit(vP, N, V, alb, 1., 0., ao, 0., 1.), 1.); return; }
  alb = mix(alb, vec3(.80, .83, .87), snow * .96);
  vec2 uvF = landUV(vP); float shade = texture(uForest, uvF).g, vis = 1.;
  if (uLv >= 3) { vec2 s = nearSun(vP, N * .4); vis = mix(mix(1., smoothstep(.0, .8, vTop), shade), s.x, s.y) * farSun(vP); }
  ao *= mix(1., mix(.45, 1., smoothstep(0., .8, vTop)), shade);
  vec3 c = lit(vP, N, V, alb, mix(.75, .55, snow), 0., ao, mix(.35, .2, snow), vis);
  if (uLv >= 3 && kind != 0 && kind != 3) c += alb * uSunCol * pow(sat(dot(-V, uSun)), 3.) * vis * mix(vec3(1.1, 1.15, .55), vec3(.5, .36, .28), snow) * .30; // sun through the needles
  o = vec4(c, 1.);
#endif
}`;
const DFS = ALPHA + `out vec4 o; in vec3 vP; in float vFade; void main() { if (int(vK.x + .5) == 1 && texture(uBranch, vUV).a * grow(vUV, vec2(textureSize(uBranch, 0))) < .42) discard; o = vec4(1.); }`;

// Pictures of trees for the distance
const IVS = HEADV + `
in vec3 position; in vec4 iPos, iRot; uniform float uOff; uniform vec2 uNear; out vec3 vP, vAx; out vec2 vUV; out float vTop, vTint, vFade; flat out vec3 vBase;
void main() {
  vec3 b = vec3(iPos.x, iPos.z - SLOPE * (iPos.y + uOff), -(iPos.y + uOff)); float dist = distance(b.xz, uCam.xz), size = iPos.w;
  vFade = 1. - smoothstep(uNear.x, uNear.y, dist); if (vFade >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 f = normalize(vec3(uCam.x - b.x, 0., uCam.z - b.z)), r = vec3(f.z, 0., -f.x);
  vP = b + r * position.x * size * .36 + vec3(0., position.y * size * 1.02, 0.); vAx = r; vTop = position.y; vTint = iRot.y; vBase = b;
  float k = floor(fract(iRot.x * 3.7) * 4.); vUV = vec2((k + .5 + position.x * .96 * (fract(iRot.x * 9.1) > .5 ? 1. : -1.)) / 4., position.y);
  vP += f * size * .1; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;
const IFS = HASH + LIGHT + CUT + `
in vec3 vP, vAx; in vec2 vUV; in float vTop, vTint, vFade; flat in vec3 vBase; layout(location = 0) out vec4 o; uniform sampler2D uImpA, uImpN, uForest;
void main() {
  vec4 a = texture(uImpA, vUV); if (a.a * grow(vUV, vec2(textureSize(uImpA, 0))) < .40) discard; if (vFade > 0. && fade(gl_FragCoord.xy) < vFade) discard;
  vec4 q = texture(uImpN, vUV); vec3 n = q.xyz * 2. - 1., f = vec3(-vAx.z, 0., vAx.x), N = normalize(vAx * n.x + vec3(0., 1., 0.) * n.y + f * n.z), V = normalize(uCam - vP), alb = a.rgb * a.rgb;
  alb *= mix(vec3(.82, .90, .84), vec3(1.14, 1.06, 1.0), vTint);
  if (uLv == 1) { o = vec4(lit(vP, N, V, alb.g > .4 ? vec3(.90, .93, .97) : vec3(.10, .22, .13), 1., 0., q.a, 0., 1.), 1.); return; }
  float shade = texture(uForest, landUV(vBase)).g, vis = uLv < 3 ? 1. : mix(1., smoothstep(.05, .75, vTop), shade * .95) * mix(1., .36, shade) * farSun(vP) * mix(.16, 1., smoothstep(-.75, .55, dot(f, normalize(vec3(uSun.x, 0., uSun.z))) + .55 * dot(N, uSun)));
  float ao = q.a * mix(1., mix(.4, 1., smoothstep(0., .8, vTop)), shade);
  vec3 c = lit(vP, N, V, alb, .7, 0., ao, .16, vis); if (uLv >= 3) c += alb * uSunCol * pow(sat(dot(-V, uSun)), 3.) * vis * .14 * smoothstep(-.9, .2, dot(N, uSun));
  o = vec4(c, 1.);
}`;

function spruce(seed, whorls, arms, detail) {
  const r = mulberry(seed), P = [], N = [], K = [], UV = [], I = [];
  const v = (p, n, k, uv) => { P.push(...p); N.push(...n); K.push(...k); UV.push(...uv); return P.length / 3 - 1; };
  const crown = (t) => 0.146 * Math.pow(1 - t, 0.70) + 0.012;
  // trunk
  const seg = detail ? 7 : 4, rows = detail ? 4 : 1; let prev = null;
  for (let j = 0; j <= rows; j++) { const t = j / rows, y = t * 0.985 - 0.02, rad = 0.0130 * Math.pow(1 - t * 0.97, 1.25) + (j === 0 ? 0.004 : 0), ring = []; for (let i = 0; i <= seg; i++) { const a = (i / seg) * 6.2832; ring.push(v([Math.cos(a) * rad, y, Math.sin(a) * rad], [Math.cos(a), 0, Math.sin(a)], [0, 0, 0.30 + 0.3 * t], [i / seg, y * 6])); } if (prev) for (let i = 0; i < seg; i++) I.push(prev[i], ring[i], ring[i + 1], prev[i], ring[i + 1], prev[i + 1]); prev = ring; }
  // dark inside of the crown, so that no sky shows between the branches
  { const S = detail ? 9 : 6, R = detail ? 9 : 4; let pr = null; for (let j = 0; j <= R; j++) { const t = j / R, y = lerp(0.085, 0.93, t), ring = []; for (let i = 0; i <= S; i++) { const a = (i / S) * 6.2832, q = crown(t) * lerp(0.34, 0.20, t) * (1 + 0.4 * Math.sin((i % S) * 2.4 + j * 1.9)) * (j === 0 ? 0.6 : 1); ring.push(v([Math.cos(a) * q, y - q * 0.35, Math.sin(a) * q], [Math.cos(a) * 0.9, 0.3, Math.sin(a) * 0.9], [3, 0.3, 0.20 + 0.25 * t], [i * 0.37, y * 5])); } if (pr) for (let i = 0; i < S; i++) I.push(pr[i], ring[i], ring[i + 1], pr[i], ring[i + 1], pr[i + 1]); pr = ring; } }
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1), y0 = lerp(0.075, 0.972, Math.pow(t, 0.94)), n = Math.max(3, Math.round(arms * (1 - t * 0.42))), off = r() * 6.28;
    for (let b = 0; b < n; b++) {
      const a = off + ((b + (r() - 0.5) * 0.6) / n) * 6.2832, len = crown(t) * (0.78 + r() * 0.42), y = y0 + (r() - 0.5) * 0.026, wd = len * (0.56 + 0.10 * r()) + 0.006;
      const dr = lerp(0.46, -0.25, Math.pow(t, 1.7)) + (r() - 0.5) * 0.14, ca = Math.cos(a), sa = Math.sin(a), S = detail > 1 ? 3 : detail ? 2 : 1;
      const at = (q, side, lift) => { const rr = q * len, sag = -dr * rr - 0.30 * q * q * len + 0.17 * q * q * q * len, wq = side * wd * (0.42 + 0.58 * Math.sin(Math.min(1, q * 1.1 + 0.16) * Math.PI * 0.90)), drop = -Math.abs(side) * wd * 0.70; return [ca * rr - sa * wq, y + sag + drop + lift, sa * rr + ca * wq]; };
      const ao = (q) => lerp(0.34, 1, Math.pow(q, 0.8)) * lerp(0.66, 1, t);
      const strip = (f, nrm, vv) => { let pi = null; for (let s = 0; s <= S; s++) { const q = s / S, A = v(f(q, 0), nrm(q, 0), [1, q, ao(q)], [q * 0.98 + 0.01, vv[0]]), B = v(f(q, 1), nrm(q, 1), [1, q * 1.3, ao(q) * 0.80], [q * 0.98 + 0.01, vv[1]]); if (pi) I.push(pi[0], pi[1], B, pi[0], B, A); pi = [A, B]; } };
      for (const sd of [-1, 1]) strip((q, e) => at(q, sd * e, 0), (q, e) => { const nx = ca * 0.35 * q - sa * sd * 0.6 * e, nz = sa * 0.35 * q + ca * sd * 0.6 * e, l = Math.hypot(nx, 0.8, nz); return [nx / l, 0.8 / l, nz / l]; }, [0.5, sd > 0 ? 0.99 : 0.01]);
      // twigs that hang down below the branch
      if (t < 0.93) { const h = wd * (0.62 + 0.3 * r()), sl = (r() - 0.5) * 0.5; strip((q, e) => { const p = at(q, 0, -h * e * (0.35 + 0.75 * q)); return [p[0] - sa * sl * h * e, p[1], p[2] + ca * sl * h * e]; }, () => { const o = Math.hypot(ca * 0.55, 0.45, sa * 0.55); return [(ca * 0.55) / o, 0.45 / o, (sa * 0.55) / o]; }, [0.52, 0.97]); }
      // snow lying on the branch as a soft cushion
      if (detail && r() < 0.95) { const th = len * (0.090 + 0.06 * r()) + 0.0018, S2 = detail > 1 ? 5 : 3; let pi = null;
        for (let s = 0; s <= S2; s++) { const q = 0.14 + (s / S2) * 0.82, f = Math.sin(clamp((s / S2) * 0.86 + 0.10, 0, 1) * Math.PI), ws = 0.62 * f + 0.05, c = at(q, 0, th * f + 0.001), l = at(q, -ws, th * 0.10 * f), rr = at(q, ws, th * 0.10 * f), nl = [sa * 0.75, 0.66, -ca * 0.75], nr = [-sa * 0.75, 0.66, ca * 0.75];
          const e = [v(l, nl, [2, q, ao(q)], [q * len * 9 + b, 0]), v(c, [0, 1, 0], [2, q, Math.min(1, ao(q) + 0.15)], [q * len * 9 + b, 0.4]), v(rr, nr, [2, q, ao(q)], [q * len * 9 + b, 0.8])];
          if (pi) for (let k = 0; k < 2; k++) I.push(pi[k], pi[k + 1], e[k + 1], pi[k], e[k + 1], e[k]); pi = e; } }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('aK', new T.Float32BufferAttribute(K, 3)); g.setAttribute('aUV', new T.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  g.tris = I.length / 3; return g;
}

// a few jagged tiers: enough for a shadow on snow
function caster() {
  const P = [], K = [], UV = [], N = [], I = [], S = 10, crown = (t) => 0.150 * Math.pow(1 - t, 0.80) + 0.010; const v = (x, y, z) => { P.push(x, y, z); N.push(0, 1, 0); K.push(0, 0.6, 1); UV.push(0, 0); return P.length / 3 - 1; };
  for (let k = 0; k < 8; k++) { const t = k / 8, y = lerp(0.055, 0.93, Math.pow(t, 0.94)), a0 = k * 1.7, top = v(0, Math.min(1, y + 0.20), 0), ring = []; for (let i = 0; i < S; i++) { const a = a0 + (i / S) * 6.2832, r = crown(t) * (i & 1 ? 0.62 : 1.08); ring.push(v(Math.cos(a) * r, y, Math.sin(a) * r)); } for (let i = 0; i < S; i++) I.push(top, ring[i], ring[(i + 1) % S]); }
  const a = v(-0.014, -0.02, 0), b = v(0.014, -0.02, 0), c = v(0, 0.3, 0), d = v(0, -0.02, -0.014), e = v(0, -0.02, 0.014); I.push(a, b, c, d, e, c);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('aK', new T.Float32BufferAttribute(K, 3)); g.setAttribute('aUV', new T.Float32BufferAttribute(UV, 2)); g.setIndex(I); return g;
}
const share = (g, from) => { const q = new T.InstancedBufferGeometry(); q.index = g.index; for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setAttribute('iPos', from.attributes.iPos); q.setAttribute('iRot', from.attributes.iRot); q.instanceCount = 0; return q; };

export function instanced(g, max) {
  const q = new T.InstancedBufferGeometry(); q.index = g.index; for (const k in g.attributes) q.setAttribute(k, g.attributes[k]);
  const a = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4), b = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(T.DynamicDrawUsage); b.setUsage(T.DynamicDrawUsage);
  q.setAttribute('iPos', a); q.setAttribute('iRot', b); q.instanceCount = 0; q.max = max; return q;
}

export class Forest {
  constructor(renderer, land, q) {
    this.land = land; this.q = q; this.group = new T.Group(); this.far = new T.Group(); this.group.add(this.far);
    const near = (this.nearGeo = q.fine ? spruce(3, 28, 9, 2) : spruce(3, 25, 8, 1)), mid = (this.midGeo = q.fine ? spruce(4, 18, 7, 0) : spruce(4, 14, 6, 0));
    this.bake(renderer, near);
    const uni = { uBake: { value: 0 } };
    this.mat = material(VS, FS, { defines: { INST: 1 }, uniforms: uni, side: T.DoubleSide });
    this.depth = material(VS, DFS, { defines: { INST: 1 }, side: T.DoubleSide });
    const plain = material(VS, 'out vec4 o; void main() { o = vec4(1.); }', { defines: { INST: 1 }, side: T.DoubleSide }), cone = caster(); this.casters = [];
    this.lods = [near, mid].map((g, i) => {
      const geo = instanced(g, i ? (q.fine ? 2200 : 1100) : (q.fine ? 420 : 260)), m = new T.Mesh(geo, this.mat); m.frustumCulled = false; this.group.add(m);
      const add = (gg, mt, layer) => { const q = share(gg, geo), s = new T.Mesh(q, mt); s.frustumCulled = false; s.layers.set(layer); this.group.add(s); this.casters.push({ q, i }); };
      if (!i) add(mid, this.depth, 2); if (q.fine) add(mid, this.depth, 4); add(cone, plain, 3); return { geo, m }; });
    this.cells();
    this.last = null; this.extra = [];
  }
  // four portraits of the tree, side by side
  bake(renderer, geo) {
    const W = 512 * (this.q.fine ? 2 : 1), H = W / 2, cam = new T.OrthographicCamera(-0.18, 0.18, 1.02, 0, -2, 2), sc = new T.Scene(), out = [];
    for (const k of [1, 2]) {
      const t = new T.WebGLRenderTarget(W, H, { type: T.UnsignedByteType, format: T.RGBAFormat, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: true });
      const m = material(VS, FS, { defines: { BAKE: 1 }, uniforms: { uBake: { value: k } }, side: T.DoubleSide }), me = new T.Mesh(geo, m); me.frustumCulled = false; sc.add(me);
      const lv = U.uLv.value; U.uLv.value = 2; renderer.setRenderTarget(t); renderer.setClearColor(k === 1 ? 0x4a5a4c : 0x80ff80, 0); renderer.clear(true, true, true);
      for (let v = 0; v < 4; v++) { me.rotation.y = v * 1.57 + 0.4; me.updateMatrixWorld(); t.viewport.set((v * W) / 4, 0, W / 4, H); t.scissor.set((v * W) / 4, 0, W / 4, H); t.scissorTest = true; renderer.setRenderTarget(t); renderer.render(sc, cam); }
      U.uLv.value = lv; sc.remove(me); m.dispose(); t.scissorTest = false; t.viewport.set(0, 0, W, H); out.push(t.texture);
    }
    renderer.setRenderTarget(null); renderer.setClearColor(0, 0); U.uImpA.value = out[0]; U.uImpN.value = out[1];
  }
  cells() {
    const t = this.land.trees, S = 256, map = new Map(); this.near = new Map(); const C = 32;
    for (let k = 0; k < t.length; k += 6) {
      const key = Math.floor((t[k] + 2048) / S) + 16 * Math.floor(t[k + 1] / S); let a = map.get(key); if (!a) map.set(key, (a = [])); a.push(k);
      const kn = Math.floor((t[k] + 2048) / C) + 128 * Math.floor(t[k + 1] / C); let b = this.near.get(kn); if (!b) this.near.set(kn, (b = [])); b.push(k);
    }
    const quad = new T.BufferGeometry(); quad.setAttribute('position', new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.tiles = [];
    for (const [key, a] of map) {
      const g = instanced(quad, a.length), p = g.attributes.iPos.array, q = g.attributes.iRot.array; let lo = 1e9, hi = -1e9;
      a.forEach((k, i) => { p[i * 4] = t[k]; p[i * 4 + 1] = t[k + 1]; p[i * 4 + 2] = t[k + 2]; p[i * 4 + 3] = t[k + 3]; q[i * 4] = t[k + 4]; q[i * 4 + 1] = t[k + 5]; lo = Math.min(lo, t[k + 2]); hi = Math.max(hi, t[k + 2] + 26); });
      g.instanceCount = a.length; g.attributes.iPos.setUsage(T.StaticDrawUsage); g.attributes.iRot.setUsage(T.StaticDrawUsage);
      this.tiles.push({ g, x: (key % 16) * S - 2048, d: Math.floor(key / 16) * S, lo, hi, n: a.length });
    }
    this.uNear = { value: new T.Vector2(150, 175) }; this.pool = [];
  }
  // extra: trees standing on the run, given by the game [{x,d,y,size,rot,tint}]
  update(cam, org, frustum, hero, lv, extra, dirty) {
    const q = this.q, on = lv > 0; this.group.visible = on; if (!on) return;
    const px = cam.x, pd = -cam.z + org;
    if (dirty || !this.last || Math.abs(pd - this.last.d) > 6 || Math.abs(px - this.last.x) > 6 || this.last.org !== org) {
      this.last = { d: pd, x: px, org }; const A = this.lods[0].geo, B = this.lods[1].geo, r1 = q.treeNear, r2 = q.treeMid; let a = 0, b = 0; const t = this.land.trees, base = Math.floor(pd / L) * L;
      this.uNear.value.set(r2 - 9, r2 - 3);
      const put = (x, d, y, s, rot, tint, lean) => {
        const dd = d - pd, dx = x - px, dist = Math.hypot(dx, dd), rd = d - org; if (dist > r2 || (dd < -26 && dist > 40)) return;
        const near = dist < r1, g = near ? A : B, i = near ? a : b; if (i >= g.max) return; if (near) a++; else b++;
        const p = g.attributes.iPos.array, o = g.attributes.iRot.array; p[i * 4] = x; p[i * 4 + 1] = y - SLOPE * rd; p[i * 4 + 2] = -rd; p[i * 4 + 3] = s; o[i * 4] = rot; o[i * 4 + 1] = tint; o[i * 4 + 2] = lean; o[i * 4 + 3] = 0; };
      const C = 32, c0 = Math.floor((px - r2 + 2048) / C), c1 = Math.floor((px + r2 + 2048) / C), e0 = Math.floor((pd - 60) / C), e1 = Math.floor((pd + r2) / C);
      for (const e of extra) put(e.x, e.d, e.y, e.size, e.rot, e.tint, 0);
      for (let e = e0; e <= e1; e++) { const w = Math.floor((e * C) / L) * L, ei = e - w / C; for (let c = c0; c <= c1; c++) { const l = this.near.get(c + 128 * ei); if (l) for (const k of l) put(t[k], t[k + 1] + w, t[k + 2], t[k + 3], t[k + 4], t[k + 5], Math.sin(t[k + 4] * 7) * 0.03); } }
      for (const c of this.casters) c.q.instanceCount = c.i ? b : a;
      for (const [g, n] of [[A, a], [B, b]]) { g.instanceCount = n; for (const k of ['iPos', 'iRot']) { const at = g.attributes[k]; at.clearUpdateRanges(); at.addUpdateRange(0, Math.max(4, n * 4)); at.needsUpdate = true; } }
    }
    // far pictures, one mesh per visible square
    let used = 0; const box = this.box || (this.box = new T.Box3()), S = 256;
    for (const w of [Math.floor(pd / L) * L, Math.floor(pd / L) * L + L]) for (const c of this.tiles) {
      const d = c.d + w - org; if (d + S < pd - org - 120 || d > pd - org + q.treeFar) continue;
      box.min.set(c.x - 5, c.lo - SLOPE * (d + S), -(d + S)); box.max.set(c.x + S + 5, c.hi - SLOPE * d, -d);
      if (!frustum.intersectsBox(box)) continue;
      let m = this.pool[used]; if (!m) { const mt = material(IVS, IFS, { uniforms: { uOff: { value: 0 }, uNear: this.uNear }, side: T.DoubleSide }); m = new T.Mesh(c.g, mt); m.frustumCulled = false; this.pool.push(m); this.far.add(m); }
      m.geometry = c.g; m.material.uniforms.uOff.value = w - org; m.visible = true; used++;
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
