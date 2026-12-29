// The ground: one 16 x 16 grid drawn many times, fine near the camera and coarser far away.
// Neighbouring sizes blend into each other, so there are no gaps and no popping.

import * as T from '../lib/three.module.min.js';
import { U, material } from './shared.js';
import { HASH, LIGHT } from './glsl.js';
import { N, L, SLOPE, TU, TD } from './land.js';
import { mod } from './util.js';

const RANGE = [64, 140, 300, 640, 1400, 3000, 1e6, 1e6], TOP = 6, MAX = 900;

const VS = `
in vec3 position; in vec4 iNode;
uniform sampler2D uH, uTrk; uniform float uR[8];
out vec3 vP;
float mtn(vec2 p) {
  vec2 q = vec2(clamp((p.x + 2048.) / 4., 0., 1022.99), p.y / 4.), f = floor(q), a = q - f; ivec2 i = ivec2(f); int j0 = i.y & 1023, j1 = (i.y + 1) & 1023;
  return mix(mix(texelFetch(uH, ivec2(i.x, j0), 0).r, texelFetch(uH, ivec2(i.x + 1, j0), 0).r, a.x), mix(texelFetch(uH, ivec2(i.x, j1), 0).r, texelFetch(uH, ivec2(i.x + 1, j1), 0).r, a.x), a.y); }
// LEVEL 0: large flat facets
float blocky(vec2 p) {
  vec2 q = vec2(clamp((p.x + 2048.) / 128., 0., 30.99), p.y / 128.), f = floor(q), a = q - f; ivec2 i = ivec2(f) * 32; int j0 = i.y & 1023, j1 = (i.y + 32) & 1023;
  float h00 = texelFetch(uH, ivec2(i.x, j0), 0).r, h10 = texelFetch(uH, ivec2(i.x + 32, j0), 0).r, h01 = texelFetch(uH, ivec2(i.x, j1), 0).r, h11 = texelFetch(uH, ivec2(i.x + 32, j1), 0).r;
  return a.x + a.y < 1. ? h00 + a.x * (h10 - h00) + a.y * (h01 - h00) : h11 + (1. - a.x) * (h01 - h11) + (1. - a.y) * (h10 - h11); }
float trk(float u, float d) {
  vec2 q = vec2(clamp(u / .75 + 64., 0., 126.99), d), f = floor(q), a = q - f; ivec2 i = ivec2(f); int j0 = i.y & 4095, j1 = (i.y + 1) & 4095;
  return mix(mix(texelFetch(uTrk, ivec2(i.x, j0), 0).r, texelFetch(uTrk, ivec2(i.x + 1, j0), 0).r, a.x), mix(texelFetch(uTrk, ivec2(i.x, j1), 0).r, texelFetch(uTrk, ivec2(i.x + 1, j1), 0).r, a.x), a.y); }
void main() {
  int l = int(iNode.w + .5); float cell = iNode.z / 16.; vec2 g = position.xy, p = iNode.xy + g * cell, c = vec2(uCam.x, -uCam.z);
  float R = uR[l], k = l >= ${TOP} ? 0. : clamp((distance(p, c) - R * .78) / (R * .2), 0., 1.);
  p -= fract(g * .5) * 2. * cell * k;
  float d = p.y + uOrg, u = p.x - mid(d), au = abs(u), far = distance(p, c), y;
  if (uLv == 0) { y = blocky(vec2(p.x, d)); if (au < 70.) { float t = au < 46. ? mix(trk(u, d), mtn(vec2(p.x, d)), smoothstep(40., 46., au)) : mtn(vec2(p.x, d)); y = mix(t, y, smoothstep(24., 70., au)); } }
  else { y = mtn(vec2(p.x, d)); float w = (1. - smoothstep(40., 46., au)) * (1. - smoothstep(170., 250., far)); if (w > 0.) y = mix(y, trk(u, d), w); }
  vP = vec3(p.x, y - SLOPE * p.y, -p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;

const FS = HASH + LIGHT + `
in vec3 vP; layout(location = 0) out vec4 o;
uniform sampler2D uMtnA, uTrkN, uTrkM, uForest, uSnowT, uRockA, uRockN, uNoise, uTrail; uniform vec3 uHero;
// single ice crystals that flash when they happen to mirror the sun
float glint(vec3 P, vec3 N, vec3 V, float dist) {
  vec3 H = normalize(uSun + V); float lod = max(0., log2(dist * .30)), l0 = floor(lod), f = lod - l0, g = 0.;
  for (int k = 0; k < 2; k++) { float cs = .013 * exp2(l0 + float(k)); vec2 q = P.xz / cs, c = floor(q), r2 = q - c - .5; vec3 r = h3(ih3(ivec3(ivec2(c), int(l0) + k))) * 2. - 1.;
    vec3 n = normalize(N + r * .50); g += smoothstep(.9950, .9998, dot(n, H)) * smoothstep(.42, .12, length(r2 - r.xy * .2)) * (k == 0 ? 1. - f : f); }
  return g; }
void main() {
  vec3 P = vP; float d = downhill(P), dist = distance(P, uCam); vec3 V = (uCam - P) / dist; vec2 tuv = landUV(P);
  float u = P.x - mid(d), au = abs(u);
  vec4 A = texture(uMtnA, tuv), M = vec4(0.); float sx = A.r, sd = A.g, ao = A.b, hollow = A.a;
  float run = 1. - smoothstep(38., 46., au);
  if (run > 0.) { vec2 r = vec2((u / .75 + 64.5) / 128., (d + .5) / 4096.), n = texture(uTrkN, r).rg; M = texture(uTrkM, r) * run; sx = mix(sx, n.x, run); sd = mix(sd, n.y, run); }
  vec3 N0 = normalize(vec3(-sx, 1., sd - SLOPE));
  if (uLv == 0) {
    vec3 n = normalize(cross(dFdx(P), dFdy(P))); if (n.y < 0.) n = -n;
    vec3 c = au < 13. ? vec3(.92, .95, 1.) : n.y > .8 ? vec3(.80, .87, .95) : vec3(.52, .56, .62);
    c = mix(c, vec3(.62, .83, .95), M.g); c = mix(c, vec3(.20, .50, .72), M.b);
    o = vec4(lit(P, au < 30. ? N0 : n, V, c, 1., 0., 1., 0., 1.), 1.); return; }
  float flat1 = smoothstep(.64, .74, N0.y);
  if (uLv == 1) {
    vec3 c = mix(vec3(.40, .38, .37), vec3(.90, .93, .97), max(flat1, run)); c = mix(c, vec3(.60, .80, .90), M.g); c = mix(c, vec3(.12, .36, .46), M.b);
    o = vec4(lit(P, N0, V, c, 1., 0., ao, 0., 1.), 1.); return; }

  // ---- surfaces, each with colour, normal, roughness and occlusion ----
  vec4 F = texture(uForest, tuv); F.rg *= 1. - run * .0;
  float k1 = 1. / (1. + dist * dist / 900.), k2 = 1. / (1. + dist * dist / 40000.), k3 = 1. / (1. + dist * dist / 1.4e6);
  vec4 s1 = texture(uSnowT, P.xz / 4.), s2 = texture(uSnowT, vec2(P.x + P.z * .25, P.z) / 16. + .37), s3 = texture(uSnowT, vec2(P.x, P.z) / 64. + .11), nz = texture(uNoise, P.xz / 128.);
  float pack = M.r, ice = M.g, water = smoothstep(.35, .6, M.b);
  float rough = mix(.62, .42, pack), soft = 1. - .72 * pack;
  vec2 bump = ((s1.rg - .5) * .25 * k1 + (s2.rg - .5) * .27 * k2) * soft + (s3.rg - .5) * .34 * k3 * (1. - .6 * run);
  vec3 alb = mix(vec3(.80, .825, .865), vec3(.735, .765, .815), pack) * mix(.94, 1.04, s2.b);
  // old sled lines
  if (dist < 170. && pack > .05) { float k = pack * smoothstep(170., 60., dist); for (int i = 0; i < 4; i++) { float fi = float(i), c = -3.1 + 2.1 * fi + 1.5 * sin(d * 6.2831853 / 256. * (2. + fi) + fi * 2.1) , e = u - c, g = exp(-e * e * 190.); bump.x += e * 9. * g * k; alb *= 1. - .10 * g * k; } }
  // fresh track of the rider
  vec2 hd = P.xz - uHero.xz; float tr = 0.;
  if (dot(hd, hd) < 784.) { vec2 q = P.xz / 64.; float e = 1.25 / 2048., m = smoothstep(28., 22., length(hd)); vec2 t0 = texture(uTrail, q).rg; float tx = texture(uTrail, q + vec2(e, 0.)).r - texture(uTrail, q - vec2(e, 0.)).r, tz = texture(uTrail, q + vec2(0., e)).r - texture(uTrail, q - vec2(0., e)).r;
    tr = t0.r * m; bump += vec2(-tx, tz) * .95 * m; alb *= 1. - .16 * tr; ao *= 1. - .3 * tr; rough = mix(rough, .36, tr); }
  // needles and earth under dense trees
  float litter = smoothstep(.62, .95, F.g + (nz.r - .5) * .5) * (1. - run) * .55; alb = mix(alb, vec3(.12, .095, .07), litter);
  // rock where it is steep, projected from three sides
  float bare = 0.;
  if (run < 1. && N0.y < .86) {
    vec3 w = pow(abs(N0), vec3(5.)); w /= w.x + w.y + w.z; vec3 q = vec3(P.x / 8., P.y / 7.5, P.z / 8.), r = vec3(P.x / 64., P.y / 56.25, P.z / 64.);
    vec4 ra = texture(uRockA, q.zy) * w.x + texture(uRockA, q.xz) * w.y + texture(uRockA, q.xy) * w.z, rb = texture(uRockA, r.zy + .3) * w.x + texture(uRockA, r.xz + .3) * w.y + texture(uRockA, r.xy + .3) * w.z;
    vec4 na = texture(uRockN, q.zy) * w.x + texture(uRockN, q.xz) * w.y + texture(uRockN, q.xy) * w.z, nb = texture(uRockN, r.zy + .3) * w.x + texture(uRockN, r.xz + .3) * w.y + texture(uRockN, r.xy + .3) * w.z;
    float t = N0.y - .70 + (nz.g - .5) * .20 + (.5 - rb.a) * .30 + (.5 - ra.a) * .16 * k2 + clamp(hollow * .012, -.08, .12);
    bare = (1. - smoothstep(-.02, .05, t)) * (1. - run);
    vec3 rc = ra.rgb * mix(.55, 1.5, rb.a) * mix(vec3(1.), vec3(1.10, .98, .84), nz.b);
    alb = mix(alb, rc, bare); rough = mix(rough, mix(.88, na.b, k2), bare); ao *= mix(1., mix(1., na.a, k2) * mix(.75, 1., nb.a), bare);
    vec2 rn = (na.rg - .5) * 1.5 * k2 + (nb.rg - .5) * 1.7 * k3; vec3 tN = normalize(cross(N0, vec3(0., 1., .001))), bN = cross(tN, N0);
    N0 = normalize(N0 - (tN * rn.x + bN * rn.y) * bare); bump *= 1. - bare; }
  vec3 N = normalize(N0 + vec3(-bump.x, 0., bump.y));
  float a = 1., wet = 0.;
  if (ice > .01) {
    vec2 q = vec2(P.x, P.z); float c1 = texture(uNoise, q / 8.).b, c2 = texture(uNoise, q / 32. + .4).b, cr = max(smoothstep(.10, .0, c1) * .55, smoothstep(.045, .0, c2)), dust = smoothstep(.50, .74, texture(uNoise, q / 32.).r + (s1.b - .5) * .35), I = smoothstep(.15, .6, ice);
    vec3 ic = mix(vec3(.035, .115, .135), vec3(.10, .24, .27), texture(uNoise, q / 64. + .2).r); ic = mix(ic, vec3(.55, .66, .70), cr * .75 * k2); ic = mix(ic, vec3(.74, .78, .82), dust * .85);
    if (uLv < 6) { ic = mix(ic, vec3(.45, .62, .70), .6); }
    alb = mix(alb, ic, I); rough = mix(rough, uLv < 6 ? .42 : mix(.09, .5, max(dust, cr * .6)), I); vec3 nI = normalize(vec3(-sx, 1., sd - SLOPE) + vec3((nz.r - .5) * .03, 0., (nz.g - .5) * .03) + vec3(s1.r - .5, 0., s1.g - .5) * .03 * k1); N = normalize(mix(N, nI, I)); wet = I * (1. - dust * .92) * (1. - cr * .4); }
  if (M.b > .02) {
    vec2 q = P.xz; vec2 w1 = texture(uSnowT, q / 4. + vec2(uTime * .16, uTime * .05)).rg - .5, w2 = texture(uSnowT, q / 2. + vec2(uTime * .31, -uTime * .07)).rg - .5; vec3 nW = normalize(vec3((w1.x + w2.x) * .22, 1., (w1.y + w2.y) * .22));
    float foam = smoothstep(.0, .28, M.b) * (1. - smoothstep(.42, .72, M.b)) * smoothstep(.40, .62, texture(uNoise, q / 2. + vec2(uTime * .1, 0.)).r + .1);
    vec3 wc = mix(vec3(.012, .055, .062), vec3(.75, .80, .82), foam); alb = mix(alb, wc, water); N = normalize(mix(N, nW, water)); rough = mix(rough, mix(.06, .6, foam), water); wet = max(wet, water * (1. - foam)); }
  if (uLv >= 6) a = 1. - .98 * wet;
  float vis = 1.; if (uLv >= 3) { vec2 s = nearSun(P, N0); vis = mix(1. - .88 * F.r, s.x, s.y) * farSun(P); }
  float cover = (1. - bare) * (1. - water) * (1. - ice); ao *= 1. - .42 * F.g * (1. - run);
  vec3 c = lit(P, N, V, alb, rough, 0., ao, .16 * cover, vis);
  if (uLv >= 3) {
    // light that travels through the snow: warm rim at the edge of the shade, glow against the sun
    float through = pow(sat(dot(-V, uSun)), 4.) * sat(1. - abs(dot(N, uSun)) * 2.); c += alb * uSunCol * vec3(.9, .55, .42) * through * .10 * cover * vis;
    if (cover > .1) c += uSunCol * glint(P, N, V, dist) * 9. * cover * vis * (1. - .5 * pack) * smoothstep(260., 40., dist); }
  o = vec4(c, a);
}`;

export class Ground {
  constructor(land) {
    this.land = land;
    const half = (a) => { const h = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) h[i] = T.DataUtils.toHalfFloat(a[i]); return h; };
    const tex = (d, w, h, f, t, o = {}) => { const x = new T.DataTexture(d, w, h, f, t); x.wrapT = T.RepeatWrapping; x.wrapS = T.ClampToEdgeWrapping; x.minFilter = x.magFilter = o.near ? T.NearestFilter : T.LinearFilter; if (o.mip) { x.generateMipmaps = true; x.minFilter = T.LinearMipmapLinearFilter; x.anisotropy = 4; } x.needsUpdate = true; return x; };
    U.uH.value = tex(land.h, N, N, T.RedFormat, T.FloatType, { near: 1 });
    U.uTrk.value = tex(land.track, TU, TD, T.RedFormat, T.FloatType, { near: 1 });
    U.uMtnA.value = tex(half(land.slope), N, N, T.RGBAFormat, T.HalfFloatType);
    U.uTrkN.value = tex(half(land.trackN), TU, TD, T.RGFormat, T.HalfFloatType);
    U.uTrkM.value = tex(land.trackM, TU, TD, T.RGBAFormat, T.UnsignedByteType, { mip: 1 });
    this.shade(half, tex);

    const g = new T.InstancedBufferGeometry(), v = [], ix = [];
    for (let j = 0; j <= 16; j++) for (let i = 0; i <= 16; i++) v.push(i, j, 0);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const a = j * 17 + i; if ((i + j) & 1) ix.push(a, a + 1, a + 17, a + 1, a + 18, a + 17); else ix.push(a, a + 1, a + 18, a, a + 18, a + 17); }
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix);
    this.nodes = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.nodes.setUsage(T.DynamicDrawUsage);
    g.setAttribute('iNode', this.nodes); g.instanceCount = 0;
    this.material = material('uniform mat4 projectionMatrix, viewMatrix;' + VS, FS, { uniforms: { uR: { value: RANGE } }, side: T.DoubleSide });
    this.mesh = new T.Mesh(g, this.material); this.mesh.frustumCulled = false;
    this.box = new T.Box3(); this.count = 0;
  }
  shade(half, tex) {
    const { land } = this, b = new Float32Array(N * N * 2);
    for (let i = 0; i < N * N; i++) { b[i * 2] = Math.max(-2000, land.shadow[i]); b[i * 2 + 1] = land.h[i]; }
    U.uMtnB.value = tex(half(b), N, N, T.RGFormat, T.HalfFloatType);
    U.uForest.value = tex(land.forest, land.forestSize, land.forestSize, T.RGFormat, T.UnsignedByteType, { mip: 1 });
  }
  select(cam, org, frustum, lv) {
    this.cx = cam.x; this.cd = -cam.z; this.org = org; this.fr = frustum; this.pad = lv === 0 ? 120 : 0; this.count = 0;
    const a = Math.floor((this.cd - 500 + org) / 1024) * 1024 - org, far = lv === 0 ? 2600 : 5400;
    for (let d = a; d < this.cd + far; d += 1024) for (let x = -2048; x < 2048; x += 1024) this.visit(x, d, TOP);
    this.nodes.clearUpdateRanges(); this.nodes.addUpdateRange(0, this.count * 4); this.nodes.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.count;
  }
  visit(x, d, l) {
    const s = 16 << l, p = this.land.pyr[Math.max(0, l - 1)], q = 4096 / p.n;
    const i = Math.min(p.n - 1, Math.floor((x + 2048) / q)), j = Math.floor(mod(d + this.org, L) / q) % p.n, k = (j * p.n + i) * 2;
    this.box.min.set(x, p.a[k] - this.pad - SLOPE * (d + s), -(d + s)); this.box.max.set(x + s, p.a[k + 1] + this.pad - SLOPE * d, -d);
    if (!this.fr.intersectsBox(this.box)) return;
    const dx = Math.max(x - this.cx, 0, this.cx - x - s), dd = Math.max(d - this.cd, 0, this.cd - d - s);
    if (l > 0 && Math.hypot(dx, dd) < RANGE[l - 1]) { const h = s / 2; this.visit(x, d, l - 1); this.visit(x + h, d, l - 1); this.visit(x, d + h, l - 1); this.visit(x + h, d + h, l - 1); return; }
    if (this.count >= MAX) return;
    const n = this.nodes.array, o = this.count++ * 4; n[o] = x; n[o + 1] = d; n[o + 2] = s; n[o + 3] = l;
  }
}
