// Shader building blocks shared by all materials.

import { SLOPE, C1, C2, C3 } from './land.js';

const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.'; };

export const HEAD = `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DShadow;
#define PI 3.14159265359
const float SLOPE = ${f(SLOPE)};
uniform int uLv; uniform float uTime, uOrg, uFr; uniform vec3 uCam, uSun;
float sat(float x) { return clamp(x, 0., 1.); }
vec3 sat(vec3 x) { return clamp(x, 0., 1.); }
// middle of the run at d metres (same formula as in land.js)
float mid(float d) { float k = d * 6.283185307 / 4096.;
  return ${f(C1[0])} * sin(${f(C1[1])} * k + ${f(C1[2])}) + ${f(C2[0])} * sin(${f(C2[1])} * k + ${f(C2[2])}) + ${f(C3[0])} * sin(${f(C3[1])} * k + ${f(C3[2])}); }
float downhill(vec3 P) { return uOrg - P.z; }
float level(vec3 P) { return P.y - SLOPE * P.z; }   // height with the fall of the run taken out
vec2 landUV(vec3 P) { return vec2((P.x + 2048.) / 4096. + .5 / 1024., (uOrg - P.z) / 4096. + .5 / 1024.); }
// pattern for soft cross-fades that moves with every picture, so the eye sees a smooth change
float fade(vec2 p) { p += 5.588238 * uFr; return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

export const HASH = `
uint ih(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
uint ih2(ivec2 p) { return ih(uint(p.x) * 0x9E3779B1u ^ ih(uint(p.y) + 0x85EBCA6Bu)); }
uint ih3(ivec3 p) { return ih(uint(p.z) * 0xC2B2AE35u ^ ih2(p.xy)); }
float h1(uint h) { return float(h & 0xFFFFFFu) / 16777215.; }
vec3 h3(uint h) { return vec3(float(h & 1023u), float((h >> 10) & 1023u), float((h >> 20) & 1023u)) / 1023.; }
float vnoise(vec2 p) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h1(ih2(i)), h1(ih2(i + ivec2(1, 0))), f.x), mix(h1(ih2(i + ivec2(0, 1))), h1(ih2(i + ivec2(1, 1))), f.x), f.y); }
`;

// Sky: single scattering with Rayleigh, Mie and ozone, real numbers per metre
export const ATMOS = `
const float RP = 6360e3, RA = 6440e3, HR = 8000., HM = 1200.;
const vec3 bR = vec3(5.8, 13.5, 33.1) * 1e-6, bO = vec3(.65, 1.88, .085) * 1e-6; const float bM = 4e-6;
uniform float uSunE;
vec2 rsi(vec3 o, vec3 d, float r) { float b = dot(o, d), c = dot(o, o) - r * r, q = b * b - c; if (q < 0.) return vec2(-1.); q = sqrt(q); return vec2(-b - q, -b + q); }
vec3 dens(float h) { h = max(h, 0.); return vec3(exp(-h / HR), exp(-h / HM), max(0., 1. - abs(h - 25e3) / 15e3)); }
vec3 ext(vec3 od) { return exp(-(bR * od.x + bM * 1.11 * od.y + bO * od.z)); }
vec3 toSun(vec3 p, vec3 s) { float t = rsi(p, s, RA).y, dt = t / 8.; vec3 od = vec3(0.); for (int i = 0; i < 8; i++) od += dens(length(p + s * (float(i) + .5) * dt) - RP) * dt; if (rsi(p, s, RP).x > 0.) return vec3(0.); return ext(od); }
float phR(float m) { return .0596831 * (1. + m * m); }
float phM(float m) { const float g = .78; return .1193662 * ((1. - g * g) * (1. + m * m)) / ((2. + g * g) * pow(1. + g * g - 2. * g * m, 1.5)); }
vec3 skyRad(vec3 rd, vec3 s) {
  vec3 o = vec3(0., RP + 1900., 0.); float tm = rsi(o, rd, RA).y; vec2 g = rsi(o, rd, RP); if (g.x > 0.) tm = min(tm, g.x);
  float m = dot(rd, s), t0 = 0.; vec3 od = vec3(0.), R = vec3(0.), M = vec3(0.), A = vec3(0.);
  for (int i = 0; i < 16; i++) { float a = float(i + 1) / 16., t1 = tm * a * a, dt = t1 - t0; vec3 p = o + rd * (t0 + dt * .5); t0 = t1;
    vec3 d = dens(length(p) - RP) * dt; od += d * .5; vec3 T = ext(od) * toSun(p, s); od += d * .5; R += T * d.x; M += T * d.y; A += ext(od) * (d.x * bR + d.y * bM); }
  return uSunE * (R * bR * phR(m) + M * bM * phM(m) + A * vec3(.0075, .0095, .013)); }
`;

// Light: one warm sun with shadow, sky light as spherical harmonics, GGX highlights
export const LIGHT = `
uniform vec3 uSunCol, uSH[9]; uniform float uSmRes; uniform sampler2DShadow uSm; uniform mat4 uSmM[4]; uniform sampler2D uMtnB, uSky;
vec3 skyIrr(vec3 n) { return max(vec3(0.), uSH[0] + uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x + uSH[4] * (n.x * n.y) + uSH[5] * (n.y * n.z) + uSH[6] * (3. * n.z * n.z - 1.) + uSH[7] * (n.x * n.z) + uSH[8] * (n.x * n.x - n.y * n.y)); }
vec2 skyUV(vec3 d) { float e = asin(clamp(d.y, -1., 1.)) / (PI * .5); return vec2(atan(d.x, -d.z) / (2. * PI) + .5, .5 + .5 * sign(e) * sqrt(abs(e))); }
vec3 skyAt(vec3 d) { return texture(uSky, skyUV(d)).rgb; }
float smp(vec2 uv, float z, vec2 off) { return texture(uSm, vec3(clamp(uv, 1.5 / uSmRes, 1. - 1.5 / uSmRes) * .5 + off, z)); }
float pcf(vec3 q, vec2 off) {
  vec2 uv = q.xy * uSmRes, b = floor(uv + .5), s = uv + .5 - b; b -= .5;
  vec2 w0 = 3. - 2. * s, w1 = 1. + 2. * s, u0 = (2. - s) / w0 - 1., u1 = s / w1 + 1.; float k = 1. / uSmRes;
  return (w0.x * w0.y * smp((b + vec2(u0.x, u0.y)) * k, q.z, off) + w1.x * w0.y * smp((b + vec2(u1.x, u0.y)) * k, q.z, off)
        + w0.x * w1.y * smp((b + vec2(u0.x, u1.y)) * k, q.z, off) + w1.x * w1.y * smp((b + vec2(u1.x, u1.y)) * k, q.z, off)) / 16.; }
bool inside(vec3 q, float m) { return all(greaterThan(q, vec3(m, m, 0.))) && all(lessThan(q, vec3(1. - m, 1. - m, 1.))); }
// far shadows of the mountains, worked out once from the height map
// shadows of the clouds, drifting slowly over the land
uniform sampler3D uNoise3;
float cloudSun(vec3 P) { if (uLv < 5) return 1.; vec2 p = vec2(P.x, downhill(P)); float n = textureLod(uNoise3, vec3((p + vec2(uTime * 5., uTime * 2.) + vec2(900., 500.)) / 4096., .42), 0.).a; return mix(.42, 1., smoothstep(.70, .59, n)); }
float farSun(vec3 P) { return smoothstep(-2.5, 4., level(P) - texture(uMtnB, landUV(P)).r) * cloudSun(P); }
// x: shadow, y: how much the shadow maps cover this point
vec2 nearSun(vec3 P, vec3 N) {
  float dist = distance(P, uCam); vec3 Q = P + N * (.018 + dist * .0016); float v = 1., c = 0.;
  vec3 q = (uSmM[1] * vec4(Q, 1.)).xyz;
  if (inside(q, .02)) { v = pcf(q, vec2(.5, 0.)); c = 1.; }
  else { q = (uSmM[2] * vec4(Q, 1.)).xyz; if (inside(q, .02)) { v = pcf(q, vec2(0., .5)); c = 1.; }
    else { q = (uSmM[3] * vec4(Q, 1.)).xyz; if (inside(q, .01)) { v = pcf(q, vec2(.5, .5)); vec2 e = min(q.xy, 1. - q.xy); c = smoothstep(.0, .12, min(e.x, e.y)); } } }
  q = (uSmM[0] * vec4(P + N * .006, 1.)).xyz; if (inside(q, .01)) v = min(v, pcf(q, vec2(0.)));
  return vec2(v, c); }
float sunAt(vec3 P, vec3 N) { if (uLv < 3) return 1.; vec2 s = nearSun(P, N); return mix(1., s.x, s.y) * farSun(P); }
vec3 ggx(vec3 N, vec3 V, vec3 L, float r, vec3 f0) {
  vec3 H = normalize(L + V); float nl = sat(dot(N, L)), nv = abs(dot(N, V)) + 1e-4, nh = sat(dot(N, H)), vh = sat(dot(V, H)), a = r * r, a2 = a * a;
  float d = nh * nh * (a2 - 1.) + 1., D = a2 / (PI * d * d), k = a * .5, G = .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k));
  return D * G * (f0 + (1. - f0) * pow(1. - vh, 5.)) * nl * PI; }
vec3 lit(vec3 P, vec3 N, vec3 V, vec3 alb, float rough, float metal, float ao, float wrap, float vis) {
  if (uLv < 3) return alb * (mix(vec3(.36, .42, .53), vec3(.50, .56, .66), N.y * .5 + .5) * mix(1., ao, .7) + vec3(.62, .57, .48) * max(0., dot(N, uSun)));
  float nl = dot(N, uSun), w = mix(max(nl, 0.), max(0., (nl + wrap) / ((1. + wrap) * (1. + wrap))), step(.001, wrap));
  vec3 f0 = mix(vec3(.04), alb, metal), dif = alb * (1. - metal);
  vec3 c = dif * (uSunCol * w * vis + skyIrr(N) * ao);
  c += ggx(N, V, uSun, max(rough, .06), f0) * uSunCol * vis;
  vec3 R = reflect(-V, N); float fr = pow(1. - sat(dot(N, V)), 5.);
  vec3 env = mix(skyAt(R), skyIrr(R), sat(rough * 1.6)) * mix(.35, 1., sat(R.y * 3. + .6));
  c += env * (f0 + (max(vec3(1. - rough), f0) - f0) * fr) * ao * (1. - .55 * rough);
  return c; }
`;

// Simplified fade for things right in front of the lens
export const NEARFADE = `
void nearFade(vec3 P, float r) { float k = (distance(P, uCam) - r) / r; if (k < 1. && fade(gl_FragCoord.xy) > k) discard; }
`;
