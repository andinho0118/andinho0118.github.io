// Sky, distant summits, sea of fog and clouds. The sun does not move during a run, so the far
// scenery is worked out once in full quality and kept as a panorama.

import * as T from '../lib/three.module.min.js';
import { U, pass, run, material, target } from './shared.js';
import { ATMOS, HASH } from './glsl.js';

export const E0 = -14, E1 = 46; // panorama, degrees above the horizon
export const PANO = `
uniform sampler2D uPano, uSky;
const float E0 = ${(E0 * Math.PI / 180).toFixed(6)}, E1 = ${(E1 * Math.PI / 180).toFixed(6)};
vec2 lutUV(vec3 d) { float e = asin(clamp(d.y, -1., 1.)) / (PI * .5); return vec2(atan(d.x, -d.z) / (2. * PI) + .5, .5 + .5 * sign(e) * sqrt(abs(e))); }
vec2 panoUV(vec3 d) { return vec2(atan(d.x, -d.z) / (2. * PI) + .5, (asin(clamp(d.y, -1., 1.)) - E0) / (E1 - E0)); }
vec3 panoDir(vec2 uv) { float a = (uv.x - .5) * 2. * PI, e = mix(E0, E1, uv.y); return vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e)); }
`;

const LUT = ATMOS + `out vec4 o; uniform int uMode;
void main() { float a = (uv.x - .5) * 2. * PI, y = uv.y * 2. - 1., e = sign(y) * y * y * PI * .5; vec3 d = vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e));
  if (uMode == 0) { o = vec4(mix(vec3(.62, .80, .93), vec3(.28, .52, .82), sat(d.y * 1.6)), 1.); return; }
  if (uMode == 1) { float s = sat(dot(normalize(d.xz + 1e-5), normalize(uSun.xz)) * .5 + .5), h = sat(d.y); vec3 c = mix(mix(vec3(.66, .70, .80), vec3(1.70, 1.02, .52), s * s * s), vec3(.17, .33, .66), pow(h, .36)); c += vec3(2.2, 1.2, .5) * pow(sat(dot(d, uSun)), 60.); o = vec4(d.y < 0. ? mix(c, vec3(.42, .42, .48), sat(-d.y * 4.)) : c, 1.); return; }
  if (d.y < -.01) { vec3 h = skyRad(normalize(vec3(d.x, .006, d.z)), uSun); o = vec4(mix(h, h * vec3(.74, .80, .92), sat(-d.y * 5.)), 1.); } else o = vec4(skyRad(d, uSun), 1.); }`;

const FARH = HASH + `
float gn(vec2 x) { ivec2 i = ivec2(floor(x)); vec2 f = fract(x), u = f * f * f * (f * (f * 6. - 15.) + 10.); float v[4]; for (int k = 0; k < 4; k++) { ivec2 q = ivec2(k & 1, k >> 1); float a = h1(ih2(i + q)) * 6.2831853; v[k] = dot(vec2(cos(a), sin(a)), f - vec2(q)); } return mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y) * 1.45; }
float farH(vec2 p, int n) { vec2 q = p / 7600. + 31.7; q += .22 * vec2(gn(q * .9 + 5.), gn(q * .9 + 9.)); float a = 1., s = 0., w = 1.;
  for (int i = 0; i < n; i++) { float r = 1. - abs(gn(q)) * 1.45; r = max(r, 0.); r *= r * w; w = sat(r * 1.7); s += r * a; a *= .48; q = q * 2.03 + 7.1; }
  float r = length(p), m = smoothstep(4200., 12500., r) * (.62 + .55 * gn(p / 21000. + 3.3)) ; return -980. + pow(max(s * .60, 0.), 1.25) * 3500. * m - r * r / 12.72e6; }
`;
const FVS = FARH + PANO + `in vec3 position; out vec3 vW; void main() { float a = (position.x - .5) * 2. * PI, r = 3600. * pow(17., position.y); vec2 p = vec2(sin(a), -cos(a)) * r; float y = farH(p, 9); vW = vec3(p.x, y, p.y);
  gl_Position = vec4(a / PI, (atan(y, r) - E0) / (E1 - E0) * 2. - 1., r / 62000. * 2. - 1., 1.); }`;
const FFS = FARH + ATMOS + PANO + `in vec3 vW; out vec4 o; uniform int uMode; uniform vec3 uSunCol, uSH[9];
vec3 irr(vec3 n) { return max(vec3(0.), uSH[0] + uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x + uSH[4] * (n.x * n.y) + uSH[5] * (n.y * n.z) + uSH[6] * (3. * n.z * n.z - 1.) + uSH[7] * (n.x * n.z) + uSH[8] * (n.x * n.x - n.y * n.y)); }
void main() { vec2 p = vW.xz; float r = length(p), e = r * .0016 + 4.; float h = farH(p, 9); vec3 N = normalize(vec3(farH(p - vec2(e, 0.), 9) - farH(p + vec2(e, 0.), 9), 2. * e, farH(p - vec2(0., e), 9) - farH(p + vec2(0., e), 9)));
  float sn = smoothstep(.50, .66, N.y + .22 * gn(p / 420.) + .12 * gn(p / 130.)); vec3 alb = mix(vec3(.16, .15, .145), vec3(.80, .83, .87), sn);
  vec3 dir = normalize(vec3(p.x, vW.y, p.y)), c;
  if (uMode < 1) { c = alb * (vec3(.42, .48, .58) + vec3(.62, .57, .48) * max(0., dot(N, uSun))); o = vec4(mix(c, texture(uSky, lutUV(vec3(dir.x, .02, dir.z))).rgb, .35), r * .001); return; }
  float v = 1., t = 60.; for (int i = 0; i < 22; i++) { vec3 q = vec3(p.x, h + 12., p.y) + uSun * t; float d = q.y - farH(q.xz, 6); v = min(v, sat(.5 + d / (t * .03 + 8.))); t *= 1.24; }
  c = alb * (uSunCol * max(0., dot(N, uSun)) * v + irr(N) * mix(.6, 1., N.y));
  vec3 T = uMode == 1 ? vec3(exp(-r / 30000.)) : exp(-(bR + bM) * r * 1.35); c = c * T + texture(uSky, lutUV(normalize(vec3(dir.x, .018, dir.z)))).rgb * (1. - T) * (uMode == 1 ? .85 : .92);
  o = vec4(c, r * .001); }`;

// Fog that fills the valleys. Used for the panorama and, near by, in every frame
export const FOG = `
uniform sampler3D uNoise3; uniform float uFogTop;
float fogTop(vec2 p) { float a = textureLod(uNoise3, vec3(p / 7200., .13), 0.).a, b = textureLod(uNoise3, vec3(p / 1900., .57), 0.).r; return (a - .5) * 190. + (b - .55) * 95.; }
float fogD(vec3 p) { // p.xz fixed to the world, p.y height above the mean fog surface
  float t = fogTop(p.xz); if (p.y > t + 45.) return 0.; float n = textureLod(uNoise3, p / vec3(620., 420., 620.), 0.).g; return sat((t - p.y + (n - .62) * 105.) / 46.); }
`;

const CLOUDS = ATMOS + PANO + FOG + HASH + `out vec4 o; uniform sampler2D uBase; uniform vec3 uSunCol, uSH[9]; uniform float uSteps;
float hg(float m, float g) { return .0795775 * (1. - g * g) / pow(1. + g * g - 2. * g * m, 1.5); }
const float B = 700., H = 1600.;
float cd(vec3 p, bool fine) { float h = (p.y - B) / (H - B); if (h < 0. || h > 1.) return 0.; vec3 q = p + vec3(p.y * .5, 0., 0.);
  float cov = smoothstep(.36, .70, textureLod(uNoise3, vec3(p.xz / 23000. + .21, .31), 0.).a) * .72, b = textureLod(uNoise3, q / vec3(6100., 5200., 6100.), 0.).r, g = smoothstep(0., .06, h) * (1. - smoothstep(.22, 1., h) * .85);
  float d = sat((b * g - (1. - cov)) / max(cov, .05)); if (d <= 0.) return 0.; d = sat(d * 1.6);
  if (fine) { float n1 = textureLod(uNoise3, q / 1650., 0.).g, n2 = textureLod(uNoise3, q / 760., 0.).b; d = sat(d - (1. - d) * (n1 * .62 + n2 * .34) * .85); }
  return d; }
void main() {
  vec3 rd = panoDir(uv); vec4 base = texture(uBase, uv); float L = base.a > 4000. ? 1e9 : base.a * 1000.; vec3 I = vec3(0.); float T = 1.; float j = ign(gl_FragCoord.xy), m = dot(rd, uSun);
  vec3 up = max(uSH[0] + uSH[1] + uSH[8] * -1., 0.), dn = max(uSH[0] - uSH[1] * .5, 0.); float N = uSteps;
  if (rd.y > .012) { // clouds
    float a = B / rd.y, b = min(min(H / rd.y, a + 9000.), L); if (a < 52000. && b > a) { float ph = mix(hg(m, .72), hg(m, -.18), .42) * 12.566; float t0 = 0.;
      for (float i = 0.; i < N; i++) { float s = (i + j) / N, t = a + (b - a) * s, dt = (b - a) / N; vec3 p = rd * t; float d = cd(p, true); if (d > .005) { float od = 0., st = 22.; vec3 q = p; for (int k = 0; k < 6; k++) { q += uSun * st; od += cd(q, k < 3) * st; st *= 1.75; }
          float sg = d * .030, be = exp(-od * .030 * .55) * .72 + exp(-od * .030 * .10) * .28, pw = 1. - exp(-d * 5.) * .55, hh = sat((p.y - B) / (H - B)); vec3 S = uSunCol * PI * .0795775 * ph * be * pw * 1.9 + mix(dn * .55, up, .25 + .75 * hh) * .80;
          float tr = exp(-sg * dt); vec3 hz = exp(-(bR + bM) * t * 1.1); I += T * (1. - tr) * (S * hz + texture(uSky, lutUV(normalize(vec3(rd.x, max(rd.y, .03), rd.z)))).rgb * (1. - hz)); T *= tr; if (T < .01) break; } } } }
  if (rd.y < .004) { // sea of fog out to the horizon
    float dy = max(-rd.y, .0012), a = max(0., (uFogTop - 150.) / dy), b = min(min((uFogTop + 260.) / dy, 62000.), L); a = min(a, 60000.); if (b > a) { float ph = mix(hg(m, .55), .0795775, .6) * 12.566;
      for (float i = 0.; i < N; i++) { float s = (i + j) / N, dt = (b - a) / N, t = a + (b - a) * s; vec3 p = rd * t; float cy = p.y + uFogTop + t * t / 12.72e6 * 0.; float d = fogD(vec3(p.x, cy, p.z)); if (d > .01) { float o1 = fogD(vec3(p.x, cy, p.z) + uSun * 60.), o2 = fogD(vec3(p.x, cy, p.z) + uSun * 190.); float be = exp(-(o1 * 1.1 + o2 * 1.5)); vec3 S = uSunCol * PI * .0795775 * ph * (be * 1.25 + .10) * 1.55 + up * (.45 + .45 * be); float tr = exp(-d * .016 * dt); vec3 hz = exp(-(bR + bM) * t * 1.25);
          I += T * (1. - tr) * (S * hz + texture(uSky, lutUV(normalize(vec3(rd.x, .018, rd.z)))).rgb * (1. - hz) * .92); T *= tr; if (T < .01) break; } } } }
  o = vec4(I, T); }`;
const JOIN = `out vec4 o; uniform sampler2D uBase, uC; void main() { vec2 e = 1. / vec2(textureSize(uC, 0)); vec4 s = vec4(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(uC, uv + vec2(x, y) * e * 1.2) * float((2 - abs(x)) * (2 - abs(y))); s /= 16.; vec4 b = texture(uBase, uv); o = vec4(b.rgb * s.a + s.rgb, b.a > 4000. ? s.a : 0.); }`;

// ---- the same sky on the CPU, for the colour of the sun and the light in the shade ----
const RP = 6360e3, RA = 6440e3, bR = [5.8e-6, 13.5e-6, 33.1e-6], bO = [0.65e-6, 1.88e-6, 0.085e-6], bM = 4e-6;
const rsi = (o, d, r) => { const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r, q = b * b - c; if (q < 0) return [1e9, -1e9]; const s = Math.sqrt(q); return [-b - s, -b + s]; };
const dens = (h) => { h = Math.max(0, h); return [Math.exp(-h / 8000), Math.exp(-h / 1200), Math.max(0, 1 - Math.abs(h - 25e3) / 15e3)]; };
const ext = (od) => [0, 1, 2].map((i) => Math.exp(-(bR[i] * od[0] + bM * 1.11 * od[1] + bO[i] * od[2])));
const along = (p, d, t) => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const toSun = (p, s) => { const t = rsi(p, s, RA)[1], dt = t / 8, od = [0, 0, 0]; for (let i = 0; i < 8; i++) { const q = along(p, s, (i + 0.5) * dt), d = dens(Math.hypot(...q) - RP); for (let k = 0; k < 3; k++) od[k] += d[k] * dt; } return ext(od); };
export function skyRad(rd, s, E) {
  const o = [0, RP + 1900, 0]; let tm = rsi(o, rd, RA)[1]; const g = rsi(o, rd, RP); if (g[0] > 0) tm = Math.min(tm, g[0]);
  const m = rd[0] * s[0] + rd[1] * s[1] + rd[2] * s[2], pr = 0.0596831 * (1 + m * m), G = 0.78, pm = (0.1193662 * ((1 - G * G) * (1 + m * m))) / ((2 + G * G) * Math.pow(1 + G * G - 2 * G * m, 1.5));
  let t0 = 0; const od = [0, 0, 0], out = [0, 0, 0];
  for (let i = 0; i < 16; i++) { const a = (i + 1) / 16, t1 = tm * a * a, dt = t1 - t0, p = along(o, rd, t0 + dt / 2); t0 = t1; const d = dens(Math.hypot(...p) - RP).map((x) => x * dt); for (let k = 0; k < 3; k++) od[k] += d[k] / 2; const A = ext(od), S = toSun(p, s); for (let k = 0; k < 3; k++) { od[k] += d[k] / 2; out[k] += E * (A[k] * S[k] * (d[0] * bR[k] * pr + d[1] * bM * pm) + A[k] * (d[0] * bR[k] + d[1] * bM) * [0.0075, 0.0095, 0.013][k]); } }
  return out;
}

export class Sky {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; const o = { wrapS: T.RepeatWrapping };
    this.lut = target(256, 128, o); this.a = target(q.pano, Math.round(q.pano / 6), { ...o, depthBuffer: true }); this.b = target(q.pano, Math.round(q.pano / 6), o);
    this.lutM = pass(LUT, { uniforms: { uMode: { value: 2 } } });
    this.bg = pass(PANO + `out vec4 o; void main() { o = vec4(texture(uSky, lutUV(panoDir(uv))).rgb, 5000.); }`);
    const X = 1024, Y = 150, v = [], ix = []; for (let j = 0; j <= Y; j++) for (let i = 0; i <= X; i++) v.push(i / X, j / Y, 0); for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const a = j * (X + 1) + i; ix.push(a, a + 1, a + X + 2, a, a + X + 2, a + X + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix);
    this.farM = material(FVS, FFS, { uniforms: { uMode: this.lutM.uniforms.uMode }, side: T.DoubleSide }); this.far = new T.Mesh(g, this.farM); this.far.frustumCulled = false; this.sc = new T.Scene(); this.sc.add(this.far); this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fog = { value: 235 }; this.cl = pass(CLOUDS, { uniforms: { uBase: { value: this.a.texture }, uFogTop: this.fog, uSteps: { value: q.cloudSteps } } });
    this.mode = -1; this.done = false; U.uSky.value = this.lut.texture;
  }
  // mode 0: LEVEL 0-2, 1: LEVEL 3, 2: from LEVEL 4
  light(mode, sun) {
    const E = U.uSunE.value, s = [sun.x, sun.y, sun.z], f = (d) => { if (mode === 2) return d[1] > -0.01 ? skyRad(d, s, E) : null; const l = Math.hypot(d[0], d[2]) || 1, L = Math.hypot(s[0], s[2]), q = Math.min(1, Math.max(0, ((d[0] * s[0] + d[2] * s[2]) / (l * L)) * 0.5 + 0.5)) ** 3, h = Math.pow(Math.max(0, d[1]), 0.36), a = [0.66, 0.70, 0.80], b = [1.70, 1.02, 0.52], z = [0.17, 0.33, 0.66]; return d[1] < 0 ? null : a.map((x, i) => ((x + (b[i] - x) * q) * (1 - h) + z[i] * h) * 0.62); };
    const Ts = toSun([0, RP + 1900, 0], s), sc = mode === 2 ? Ts.map((x, i) => ((x * E) / Math.PI) * [1.12, 0.97, 0.76][i]) : [4.4, 2.75, 1.45]; // a little warmer than measured
    U.uSunCol.value.set(...sc);
    const n = 24, c = Array.from({ length: 9 }, () => [0, 0, 0]), W = (4 * Math.PI) / (n * n * 2), up = [0, 0, 0]; const S = []; 
    for (let j = 0; j < n; j++) for (let i = 0; i < n * 2; i++) { const y = 1 - (2 * (j + 0.5)) / n, r = Math.sqrt(1 - y * y), a = ((i + 0.5) / (n * 2)) * 2 * Math.PI, d = [r * Math.sin(a), y, -r * Math.cos(a)], L = f(d); S.push([d, L]); if (L && y > 0) for (let k = 0; k < 3; k++) up[k] += (L[k] * y * W) / Math.PI; }
    // light thrown back by the snow: sunny towards the light, blue elsewhere
    const alb = [0.80, 0.825, 0.865], g = [0, 1, 2].map((k) => alb[k] * (up[k] + sc[k] * Math.max(0, s[1]) * 0.42));
    for (const [d, L0] of S) { const L = L0 || g, Y = [0.282095, 0.488603 * d[1], 0.488603 * d[2], 0.488603 * d[0], 1.092548 * d[0] * d[1], 1.092548 * d[1] * d[2], 0.315392 * (3 * d[2] * d[2] - 1), 1.092548 * d[0] * d[2], 0.546274 * (d[0] * d[0] - d[1] * d[1])]; for (let m = 0; m < 9; m++) for (let k = 0; k < 3; k++) c[m][k] += L[k] * Y[m] * W; }
    const F = [0.282095, 0.325735, 0.325735, 0.325735, 0.273137, 0.273137, 0.078848, 0.273137, 0.136569]; for (let m = 0; m < 9; m++) U.uSH.value[m].set(c[m][0] * F[m], c[m][1] * F[m], c[m][2] * F[m]).multiplyScalar(mode === 2 ? 1.35 : 1);
    this.info = { sun: sc, up };
  }
  setLevel(lv) {
    const mode = lv < 3 ? 0 : lv < 4 ? 1 : 2; if (mode !== this.mode) {
      this.mode = mode; this.lutM.uniforms.uMode.value = mode; this.light(mode, U.uSun.value); run(this.r, this.lutM, this.lut); run(this.r, this.bg, this.a); this.r.setRenderTarget(this.a); this.r.autoClear = false; this.r.clear(false, true, false); this.r.render(this.sc, this.cam); this.r.autoClear = true; this.r.setRenderTarget(null); }
    U.uPano.value = lv >= 5 && this.done ? this.b.texture : this.a.texture; }
  // clouds and fog for the panorama, strip by strip
  *clouds() {
    this.mode = -1; const keep = U.uPano.value; this.setLevel(4); U.uPano.value = null; const n = this.q.strips, w = this.b.width, h = this.b.height, c = target(w, h, { wrapS: T.RepeatWrapping });
    for (let i = 0; i < n; i++) { const x = Math.floor((i * w) / n), x1 = Math.floor(((i + 1) * w) / n); c.scissor.set(x, 0, x1 - x, h); c.scissorTest = true; run(this.r, this.cl, c); this.r.setRenderTarget(null); yield (i + 1) / n; }
    c.scissorTest = false; const j = pass(JOIN, { uniforms: { uBase: { value: this.a.texture }, uC: { value: c.texture } } }); run(this.r, j, this.b); this.r.setRenderTarget(null); c.dispose(); j.dispose(); this.done = true; U.uPano.value = keep;
  }
}
