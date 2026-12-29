// From the 3D scene to the picture: HDR buffer with depth, haze and fog from the depth, reflections
// on ice and water, motion blur, bloom, one conversion to screen colours at the very end.

import * as T from '../lib/three.module.min.js';
import { U, pass, run, target } from './shared.js';
import { ATMOS, LIGHT, HASH } from './glsl.js';
import { PANO, FOG } from './sky.js';

const VIEW = `uniform mat4 uInv, uVP; uniform sampler2D uScene, uDepth;
vec3 worldAt(vec2 q, float z) { vec4 p = uInv * vec4(q * 2. - 1., z * 2. - 1., 1.); return p.xyz / p.w; }
`;

// Haze and fog between the camera and every pixel, at half size. x: light added, a: what still shines through
const VOL = ATMOS + LIGHT + VIEW + FOG.replace('uniform sampler3D uNoise3; ', '') + HASH + `out vec4 o; uniform float uHaze, uVolN; uniform vec2 uHalf; uniform float uBaseY; uniform vec3 uWindOff;
float hg(float m, float g) { return .0795775 * (1. - g * g) / pow(1. + g * g - 2. * g * m, 1.5); }
void main() {
  ivec2 px = min(ivec2(gl_FragCoord.xy) * 2, textureSize(uDepth, 0) - 1); float z = texelFetch(uDepth, px, 0).r; vec2 q = (vec2(px) + .5) / vec2(textureSize(uDepth, 0));
  vec3 P = worldAt(q, z), rd = P - uCam; float L = length(rd); rd /= L; bool sky = z >= 1.; if (sky) L = 9000.; float j = ign(gl_FragCoord.xy), m = dot(rd, uSun);
  vec3 I = vec3(0.), up = max(uSH[0] + uSH[1] * .8, 0.); float T = 1., N = uVolN, Lh = min(L, 2600.), t0 = 0.; vec3 sR = bR * phR(m), sM = vec3(bM * phM(m)), E = uSunCol * PI;
  float mist = uLv >= 5 ? 1. : 0.;
  for (float i = 0.; i < N; i++) { float a = (i + 1.) / N, t1 = Lh * a * a, dt = t1 - t0, t = t0 + dt * j; t0 = t1; vec3 p = uCam + rd * t; vec2 uv2 = landUV(p); vec2 g = texture(uMtnB, uv2).rg; float y = level(p), v = smoothstep(-3., 6., y - g.r) * cloudSun(p);
    vec3 S = (sR + sM) * uHaze * E * v + (bR + bM) * uHaze * up * .55; float sg = 0.;
    if (mist > 0.) { float h = y - g.g; if (h < 46. && t > 26.) { float n = textureLod(uNoise3, (vec3(p.x, p.y - SLOPE * p.z * 0., downhill(p)) + uWindOff) / vec3(260., 90., 260.), 0.).r; sg = sat((n - .50) * 3.2) * exp(-max(h, 0.) / 13.) * .0065 * smoothstep(26., 120., t); S += sg * (E * v * (hg(m, .62) * .8 + .03) + up * .8); } }
    I += T * S * dt; T *= exp(-(sg + dot(bR + bM, vec3(.33)) * uHaze) * dt); }
  if (L > 2600.) { float dt = min(L, 9000.) - 2600.; if (!sky) { vec3 e = (bR + bM) * uHaze; I += T * (sR + sM + e * .06) * uHaze * 0. * dt; } }
  float F = 1.;
  // the sea of fog: find its surface, then walk into it
  if (uLv >= 5) { float top = uBaseY - uFogTop + 150., bot = top - 420.; float a = rd.y < -1e-4 ? max(0., (top - uCam.y) / rd.y) : (uCam.y < top ? 0. : 1e9), b = rd.y < -1e-4 ? (bot - uCam.y) / rd.y : 1e9; b = min(min(b, L), 8200.);
    if (a < b) { float M = N + 4., ph = mix(hg(m, .55), .0795775, .6) * 12.566; float seg = b - a;
      for (float i = 0.; i < M; i++) { float s0 = (i + j) / M, s = s0 * s0 * .55 + s0 * .45, t = a + seg * s, dt = seg / M * (1.1 * s0 + .45); vec3 p = uCam + rd * t; vec3 c = vec3(p.x, p.y - (uBaseY - uFogTop), -downhill(p)); float d = fogD(c) * smoothstep(8200., 6500., t); if (d > .004) {
          float o1 = fogD(c + uSun * 60.), o2 = fogD(c + uSun * 190.), be = exp(-(o1 * 1.1 + o2 * 1.5)), v = smoothstep(-30., 30., level(p) - texture(uMtnB, landUV(p)).r); vec3 S = E * .0795775 * ph * (be * 1.25 + .10) * 1.55 * v + up * (.45 + .45 * be), hz = exp(-(bR + bM) * t * uHaze * .8);
          float tr = exp(-d * .016 * dt); I += F * T * (1. - tr) * mix(S, S * hz + skyAt(normalize(vec3(rd.x, .018, rd.z))) * (1. - hz) * .92, 1.); F *= tr; if (F < .01) break; } } } }
  o = vec4(I, F * (mist > 0. ? T / max(exp(-dot(bR + bM, vec3(.33)) * uHaze * Lh), 1e-3) : 1.)); }`;

const SOFT = VIEW + `out vec4 o; uniform sampler2D uVol; uniform float uNearZ, uFarZ; float linZ(float z) { return uNearZ * uFarZ / (uFarZ - z * (uFarZ - uNearZ)); }
void main() { ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uVol, 0) - 1, M = textureSize(uDepth, 0) - 1; float z = linZ(texelFetch(uDepth, min(p * 2, M), 0).r), w = 0.; vec4 s = vec4(0.);
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) { ivec2 q = clamp(p + ivec2(x, y), ivec2(0), m); float a = 1. / (.03 + abs(linZ(texelFetch(uDepth, min(q * 2, M), 0).r) - z) / z); s += texelFetch(uVol, q, 0) * a; w += a; } o = s / w; }`;

const COMP = ATMOS + LIGHT + VIEW + PANO.replace('uniform sampler2D uPano, uSky;', 'uniform sampler2D uPano;') + `layout(location = 0) out vec4 o; uniform sampler2D uVol, uAo, uTrkN, uTrkM, uSnowT; uniform float uHaze, uNearZ, uFarZ, uAoOn; uniform vec2 uVolSize, uSsr;
float linZ(float z) { return uNearZ * uFarZ / (uFarZ - z * (uFarZ - uNearZ)); }
vec4 pano(vec3 d) { vec2 p = panoUV(d); vec4 c = texture(uPano, p); vec3 s = skyAt(d); float k = smoothstep(.93, 1., p.y); return vec4(mix(c.rgb, s, k), mix(c.a > 4000. ? 1. : c.a > 1.5 ? 0. : c.a, 1., k)); }
vec3 skyColor(vec3 d) { if (uLv == 0) return mix(vec3(.62, .80, .93), vec3(.28, .52, .82), sat(d.y * 1.6)); vec4 c = pano(d); if (uLv >= 3) { float m = dot(d, uSun); c.rgb += uSunCol * (smoothstep(.99988, .99996, m) * 160. + pow(sat(m), 2600.) * 6.) * c.a; } return c.rgb; }
// half-size fog, joined to the edges of the full-size picture
vec4 upAt(sampler2D tex, vec2 q, float z) { vec2 p = q * uVolSize - .5, i = floor(p), f = p - i; vec4 s = vec4(0.); float w = 0., zl = linZ(z); ivec2 lim = textureSize(uDepth, 0) - 1, lv = ivec2(uVolSize) - 1;
  for (int k = 0; k < 4; k++) { ivec2 e = ivec2(k & 1, k >> 1), c = clamp(ivec2(i) + e, ivec2(0), lv); float b = (e.x == 1 ? f.x : 1. - f.x) * (e.y == 1 ? f.y : 1. - f.y), zz = linZ(texelFetch(uDepth, min(c * 2, lim), 0).r), a = (b + .001) / (.02 + abs(zz - zl) / zl); s += texelFetch(tex, c, 0) * a; w += a; } return s / w; }
vec3 air(vec3 c, float L, vec3 rd, vec4 v) { return c * exp(-(bR + bM) * uHaze * min(L, 2600.)) * v.a + v.rgb; }
void main() {
  vec4 s = texture(uScene, uv); float z = texture(uDepth, uv).r; vec3 P = worldAt(uv, z), rd = P - uCam; float L = length(rd); rd /= L; vec3 c = s.rgb; float mask = 1.; bool sky = z >= 1.;
  if (sky) c = skyColor(rd); else if (s.a > 1.5) mask = 0.;
  if (!sky && uAoOn > .5 && s.a > .5 && L < 240.) { float l = dot(c, vec3(.2126, .7152, .0722)); c *= mix(1., upAt(uAo, uv, z).r, mix(1., .45, smoothstep(.25, 1.1, l)) * smoothstep(240., 110., L)); }
  if (!sky && uLv >= 6 && s.a < .995) { // ice and water: follow the mirrored ray through the depth of the picture
    float wet = 1. - s.a, d = downhill(P), u = P.x - mid(d); vec2 sl = texture(uTrkN, vec2((u / .75 + 64.5) / 128., (d + .5) / 4096.)).rg, b = (texture(uSnowT, P.xz / 4. + vec2(uTime * .02, 0.)).rg - .5) * .05 / (1. + L * .03); vec3 N = normalize(vec3(-sl.x + b.x, 1., sl.y - SLOPE + b.y)), R = reflect(rd, N);
    float F = .02 + .98 * pow(1. - sat(dot(-rd, N)), 5.), j = ign(gl_FragCoord.xy), hit = 0.; vec3 rc = vec3(0.); float t = .35 + j * .5, st = uSsr.x > 30. ? .34 : .55;
    for (int i = 0; i < 48; i++) { if (float(i) >= uSsr.x) break; vec3 q = P + R * t; vec4 h = uVP * vec4(q, 1.); if (h.w < .1) break; vec2 g = h.xy / h.w * .5 + .5; if (any(lessThan(g, vec2(0.))) || any(greaterThan(g, vec2(1.)))) break; float zz = texture(uDepth, g).r, dz = h.w - linZ(zz);
      if (dz > 0. && dz < st * 2.2 + .4 && zz < 1.) { float a = t - st, e = t; for (int k = 0; k < 4; k++) { float mm = (a + e) * .5; vec4 hh = uVP * vec4(P + R * mm, 1.); vec2 gg = hh.xy / hh.w * .5 + .5; if (hh.w - linZ(texture(uDepth, gg).r) > 0.) { e = mm; g = gg; } else a = mm; } vec2 ed = smoothstep(vec2(0.), vec2(.09), g) * smoothstep(vec2(0.), vec2(.09), 1. - g); rc = texture(uScene, g).rgb; hit = ed.x * ed.y; break; } st *= uSsr.y; t += st; }
    vec3 far = R.y > 0. || uLv < 4 ? skyColor(normalize(vec3(R.x, max(R.y, .004), R.z))) : skyAt(normalize(vec3(R.x, .02, R.z))) * .8; far = min(far, vec3(24.)); rc = min(rc, vec3(30.)); c = mix(c, mix(far * .92, rc, hit), F * wet); }
  if (uLv >= 4) { vec4 v = upAt(uVol, uv, z); if (sky) { vec3 cs = c; c = cs * v.a + (uLv >= 5 ? v.rgb * (1. - v.a) / max(1. - v.a * .98, .02) * smoothstep(1., .8, v.a) : vec3(0.)); } else c = air(c, L, rd, v); }
  else if (!sky && uLv < 3) { float f = 1. - exp(-pow(L / (uLv == 0 ? 1500. : 3600.), 1.6)); c = mix(c, vec3(.62, .80, .93), f); }
  else if (!sky && uLv == 3) { float f = 1. - exp(-L / 5200.); c = mix(c, skyAt(normalize(vec3(rd.x, .02, rd.z))) * .85, f); }
  o = vec4(max(c, 0.), mask); }`;

// Contact shadows: how much of the space above every point is closed off by what stands next to it
const AO = VIEW + `out vec4 o; uniform float uProj;
void main() {
  ivec2 F = textureSize(uDepth, 0), p = min(ivec2(gl_FragCoord.xy) * 2, F - 1); float z = texelFetch(uDepth, p, 0).r; o = vec4(1.); if (z >= 1.) return;
  #define AT(e) worldAt((vec2(clamp(e, ivec2(0), F - 1)) + .5) / vec2(F), texelFetch(uDepth, clamp(e, ivec2(0), F - 1), 0).r)
  vec3 P = AT(p); float L = distance(P, uCam); if (L > 250.) return;
  vec3 a = AT(p + ivec2(2, 0)) - P, b = P - AT(p - ivec2(2, 0)), c = AT(p + ivec2(0, 2)) - P, d = P - AT(p - ivec2(0, 2)), N = normalize(cross(p.x < 2 || (p.x < F.x - 3 && dot(a, a) < dot(b, b)) ? a : b, p.y < 2 || (p.y < F.y - 3 && dot(c, c) < dot(d, d)) ? c : d)); if (dot(N, uCam - P) < 0.) N = -N;
  float R = mix(.55, 3.4, sat(L / 55.)), px = clamp(R * uProj / L, 5., 130.), j = ign(gl_FragCoord.xy), j2 = fract(j * 7.31 + .37), occ = 0.;
  for (int i = 0; i < 5; i++) { float g = (float(i) + j) * 1.2566371; vec2 dir = vec2(cos(g), sin(g)); for (int s = 0; s < 4; s++) { float r = (float(s) + .25 + .75 * j2) / 4.; vec3 Q = AT(p + ivec2(dir * px * r * r + sign(dir) * 1.5)) - P; float l = length(Q) + 1e-4; occ += max(0., dot(Q / l, N) - .09) * smoothstep(R * 1.25, R * .3, l); } }
  o = vec4(sat(1. - occ / 20. * 2.7)); }`;

// Shows a smaller picture on the full screen: bicubic, then sharpened only where there is no strong edge yet
const PRESENT = `out vec4 o; uniform sampler2D uT; uniform vec2 uPx; vec3 s(vec2 p) { return textureLod(uT, p, 0.).rgb; }
void main() { vec2 p = uv / uPx, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2, a = (c - 1.) * uPx, b = (c + w2 / w) * uPx, d = (c + 2.) * uPx;
  vec3 r = s(vec2(b.x, a.y)) * w.x * w0.y + s(vec2(a.x, b.y)) * w0.x * w.y + s(b) * w.x * w.y + s(vec2(d.x, b.y)) * w3.x * w.y + s(vec2(b.x, d.y)) * w.x * w3.y; r = max(r / (w.x * w0.y + w0.x * w.y + w.x * w.y + w3.x * w.y + w.x * w3.y), 0.);
  vec3 n = s(uv + vec2(0., uPx.y)), q = s(uv - vec2(0., uPx.y)), e = s(uv + vec2(uPx.x, 0.)), v = s(uv - vec2(uPx.x, 0.)), lo = min(r, min(min(n, q), min(e, v))), hi = max(r, max(max(n, q), max(e, v))), k = sqrt(clamp(min(lo, 1. - hi) / max(hi, vec3(1e-3)), 0., 1.)) * -.15;
  o = vec4(clamp((r + (n + q + e + v) * k) / (1. + 4. * k), 0., 1.), 1.); }`;

const DOWN = `out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d) { return min(texture(uT, uv + d * uPx).rgb, vec3(60.)); } vec3 k(vec3 c) { float b = max(c.r, max(c.g, c.b)); return uFirst > 0. ? c * smoothstep(uFirst, uFirst * 2.6, b) / (1. + b * .03) : c; }
void main() { vec3 a = k(s(vec2(-1., -1.))) + k(s(vec2(1., -1.))) + k(s(vec2(-1., 1.))) + k(s(vec2(1., 1.))); vec3 b = k(s(vec2(-2., 0.))) + k(s(vec2(2., 0.))) + k(s(vec2(0., -2.))) + k(s(vec2(0., 2.))); o = vec4(k(s(vec2(0.))) * .2 + a * .15 + b * .05, 1.); }`;
const UP = `out vec4 o; uniform sampler2D uT, uB; uniform vec2 uPx; uniform float uMix; void main() { vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture(uT, uv + vec2(x, y) * uPx).rgb * float((2 - abs(x)) * (2 - abs(y))); o = vec4(texture(uB, uv).rgb + c / 16. * uMix, 1.); }`;

const FINAL = HASH + VIEW + `out vec4 o; uniform sampler2D uHdr, uBloom; uniform mat4 uPrev; uniform float uExpo, uBlur, uAsp, uFrame, uFlash, uP3; uniform vec2 uSize; uniform vec3 uWhite;
vec3 aces(vec3 x) { x = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * x; vec3 a = x * (x + .0245786) - .000090537, b = x * (.983729 * x + .4329510) + .238081; return sat(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * (a / b)); }
vec3 hdr(vec2 q) { return texture(uHdr, q).rgb; }
void main() {
  vec2 c = uv - .5; vec4 h = texture(uHdr, uv); vec3 col = h.rgb;
  if (uLv >= 8 && uBlur > 0. && h.a > .5) { // every pixel is drawn out along the way it came
    float z = texture(uDepth, uv).r; vec4 p = uPrev * vec4(worldAt(uv, min(z, .99999)), 1.); vec2 v = (uv - (p.xy / p.w * .5 + .5)) * uBlur; float l = length(v); if (p.w > 0. && l > .0006) { v *= min(1., .03 / l); float j = ign(gl_FragCoord.xy + uFrame * 5.588) - .5, w = 1.; for (int i = 0; i < 16; i++) { vec2 q = uv + v * ((float(i) + .5 + j) / 16. - .5); vec4 s = texture(uHdr, q); if (s.a > .5) { col += min(s.rgb, vec3(40.)); w += 1.; } } col /= w; } }
  if (uLv >= 9) { float r = dot(c, c); vec2 f = c * r * .006; col.r = mix(col.r, hdr(uv + f).r, smoothstep(.12, .4, r)); col.b = mix(col.b, hdr(uv - f).b, smoothstep(.12, .4, r)); col += texture(uBloom, uv).rgb; }
  if (uLv < 3) { col = pow(sat(col), vec3(1. / 2.2)); }
  else {
    col = aces(col * uExpo);
    if (uLv >= 9) { // like film: teal in the shade, amber in the light, white stays white
      float l = dot(col, vec3(.2126, .7152, .0722)); vec3 g = pow(col, vec3(.4545)); float lg = dot(g, vec3(.2126, .7152, .0722)); g = mix(vec3(lg), g, .95); g += vec3(-.020, .006, .020) * (1. - smoothstep(.0, .46, lg)) * smoothstep(.0, .10, lg); g += vec3(.030, .008, -.034) * smoothstep(.38, .72, lg) * (1. - smoothstep(.84, 1., lg)); g = mix(g, g * g * (3. - 2. * g), .24);
      float v = 1. - smoothstep(.22, .92, length(c * vec2(mix(1., uAsp, .5), 1.) * 1.12)) * .34; g *= v; g += (h1(ih3(ivec3(ivec2(gl_FragCoord.xy), int(uFrame)))) - .5) * .022 * (1. - lg * .5); col = g; }
    else col = pow(col, vec3(1. / 2.2)); }
  if (uP3 > 0.) { vec3 q = pow(sat(col), vec3(2.2)); q = mix(mat3(.8225, .0332, .0171, .1774, .9669, .0724, 0., 0., .9108) * q, q, uP3); col = pow(sat(q), vec3(1. / 2.2)); } // Display P3: same white, richer colours
  col = mix(col, uWhite, uFlash);
  o = vec4(sat(col), dot(sat(col), vec3(.299, .587, .114))); }`;

const FXAA = `out vec4 o; uniform sampler2D uT; uniform vec2 uPx;
void main() { vec4 m = textureLod(uT, uv, 0.); float M = m.a, nw = textureLod(uT, uv + vec2(-.5, -.5) * uPx, 0.).a, ne = textureLod(uT, uv + vec2(.5, -.5) * uPx, 0.).a, sw = textureLod(uT, uv + vec2(-.5, .5) * uPx, 0.).a, se = textureLod(uT, uv + vec2(.5, .5) * uPx, 0.).a;
  float lo = min(M, min(min(nw, ne), min(sw, se))), hi = max(M, max(max(nw, ne), max(sw, se))); if (hi - lo < max(.035, hi * .10)) { o = vec4(m.rgb, 1.); return; }
  vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se)); float r = max((nw + ne + sw + se) * .03, .0078); d = clamp(d / (min(abs(d.x), abs(d.y)) + r), -8., 8.) * uPx;
  vec3 a = .5 * (textureLod(uT, uv + d * (1. / 3. - .5), 0.).rgb + textureLod(uT, uv + d * (2. / 3. - .5), 0.).rgb), b = a * .5 + .25 * (textureLod(uT, uv - d * .5, 0.).rgb + textureLod(uT, uv + d * .5, 0.).rgb); float l = dot(b, vec3(.299, .587, .114)); o = vec4(l < lo || l > hi ? a : b, 1.); }`;

const v2 = () => ({ value: new T.Vector2() }), m4 = () => ({ value: new T.Matrix4() }), tx = () => ({ value: null });

export class Pipeline {
  constructor(renderer, scene, q) {
    this.r = renderer; this.scene = scene; this.q = q;
    const S = (this.shared = { uInv: m4(), uVP: m4(), uPrev: m4(), uScene: tx(), uDepth: tx(), uHaze: { value: 4 }, uNearZ: { value: 0.1 }, uFarZ: { value: 9000 }, uFogTop: { value: 235 }, uBaseY: { value: 0 } });
    this.vol = pass(VOL, { uniforms: { ...S, uVolN: { value: q.vol }, uHalf: v2(), uWindOff: { value: new T.Vector3() } } });
    this.comp = pass(COMP, { uniforms: { ...S, uVol: tx(), uVolSize: v2(), uAo: tx(), uAoOn: { value: 0 }, uSsr: { value: new T.Vector2(...(q.ssr || [26, 1.2])) } } });
    this.aoM = pass(AO, { uniforms: { ...S, uProj: { value: 1 } } }); this.present = pass(PRESENT, { uniforms: { uT: tx(), uPx: v2() } });
    this.soft = pass(SOFT, { uniforms: { ...S, uVol: tx() } });
    this.down = pass(DOWN, { uniforms: { uT: tx(), uPx: v2(), uFirst: { value: 0 } } }); this.up = pass(UP, { uniforms: { uT: tx(), uB: tx(), uPx: v2(), uMix: { value: 1 } } });
    this.final = pass(FINAL, { uniforms: { ...S, uHdr: tx(), uBloom: tx(), uExpo: { value: 1 }, uBlur: { value: 1 }, uAsp: { value: 1 }, uFrame: { value: 0 }, uFlash: { value: 0 }, uP3: { value: 0 }, uWhite: { value: new T.Vector3(1, 0.97, 0.93) }, uSize: v2() } });
    this.fxaa = pass(FXAA, { uniforms: { uT: tx(), uPx: v2() } });
    const sr = (this.sr = q.shadow || 1024), tr = q.trail || 2048; U.uSmRes.value = sr;
    this.shadow = new T.WebGLRenderTarget(sr * 2, sr * 2, { format: T.RedFormat, type: T.UnsignedByteType, depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false });
    const d = (this.shadow.depthTexture = new T.DepthTexture(sr * 2, sr * 2, T.UnsignedIntType)); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; U.uSm.value = d;
    this.cams = [0, 1, 2, 3].map((i) => { const c = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); c.layers.set(i === 0 ? 1 : i === 1 ? 2 : i === 2 && q.fine ? 4 : 3); return c; });
    this.tick = 0; this.size(320, 480);
    this.trail = new T.WebGLRenderTarget(tr, tr, { format: T.RGFormat, type: T.UnsignedByteType, depthBuffer: false, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false }); U.uTrail.value = this.trail.texture;
  }
  // w, h: size of the picture that is worked out; W, H: size of the canvas
  size(w, h, W = w, H = h) {
    w = Math.max(16, Math.round(w / 2) * 2); h = Math.max(16, Math.round(h / 2) * 2); this.direct = w === W && h === H; if (w === this.w && h === this.h) { if (!this.direct && !this.aa) this.aa = target(w, h, { type: T.UnsignedByteType }); return; } this.w = w; this.h = h; this.aa?.dispose(); this.aa = this.direct ? null : target(w, h, { type: T.UnsignedByteType });
    for (const t of [this.main, this.half, this.half2, this.ao, this.ao2, this.hdr, this.ldr, ...(this.b || []), ...(this.c || [])]) t?.dispose();
    this.main = target(w, h, { depthBuffer: true, minFilter: T.LinearFilter }); const d = (this.main.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType)); d.minFilter = d.magFilter = T.NearestFilter;
    this.half = target(w / 2, h / 2, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.half2 = target(w / 2, h / 2, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }); { const g = { format: T.RedFormat, type: T.UnsignedByteType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }; this.ao = this.q.ao ? target(w / 2, h / 2, g) : null; this.ao2 = this.q.ao ? target(w / 2, h / 2, g) : null; } this.hdr = target(w, h); this.ldr = target(w, h, { type: T.UnsignedByteType });
    this.b = []; this.c = []; let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.b.push(target(a, b)); if (i < 5) this.c.push(target(a, b)); }
    const S = this.shared; S.uScene.value = this.main.texture; S.uDepth.value = d;
  }
  // light cameras: one for the rider, three for the world around her
  shadows(sun, hero, fwd, lv) {
    if (lv < 3) return; const r = this.r, off = [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]], R = [2.1, 16, 50, 165], ah = [0, 9, 34, 128], up = Math.abs(sun.y) > 0.95 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
    const c = new T.Vector3(), v = new T.Vector3(), bias = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); r.setRenderTarget(this.shadow); r.autoClear = false;
    for (let i = 0; i < 4; i++) {
      if (i === 3 && this.tick % 3 !== 0 && !this.force) continue; if (i === 2 && this.tick % 2 !== 0 && !this.force) continue;
      const cam = this.cams[i], w = R[i]; c.copy(hero).addScaledVector(fwd, ah[i]); if (i === 0) c.y += 0.75; const depth = i === 0 ? 6 : 60 + w * 1.6;
      cam.left = cam.bottom = -w; cam.right = cam.top = w; cam.near = 0; cam.far = depth * 2; cam.up.copy(up); cam.position.copy(c).addScaledVector(sun, depth); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      // keep the shadow edges still: move in whole texels
      const tx = (2 * w) / this.sr; v.copy(cam.position).applyQuaternion(cam.quaternion.clone().invert()); const dx = Math.round(v.x / tx) * tx - v.x, dy = Math.round(v.y / tx) * tx - v.y; if (i > 0) { v.set(dx, dy, 0).applyQuaternion(cam.quaternion); cam.position.add(v); cam.updateMatrixWorld(); }
      const n = this.sr, x = off[i][0] * 2 * n, y = off[i][1] * 2 * n; this.shadow.viewport.set(x, y, n, n); this.shadow.scissor.set(x, y, n, n); this.shadow.scissorTest = true; r.setRenderTarget(this.shadow); r.clear(false, true, false); r.render(this.scene, cam);
      U.uSmM.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).premultiply(bias);
    }
    r.setRenderTarget(null); r.autoClear = true;
  }
  render(cam, lv, o) {
    const r = this.r, S = this.shared; this.tick++;
    S.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); S.uInv.value.copy(S.uVP.value).invert(); S.uNearZ.value = cam.near; S.uFarZ.value = cam.far; S.uPrev.value.copy(o.prev);
    r.setRenderTarget(this.main); r.setClearColor(0, 1); r.clear(true, true, false); r.render(this.scene, cam);
    if (lv >= 4) { this.vol.uniforms.uWindOff.value.set(U.uTime.value * 1.4, 0, U.uTime.value * 0.6); run(r, this.vol, this.half); this.soft.uniforms.uVol.value = this.half.texture; run(r, this.soft, this.half2); this.comp.uniforms.uVol.value = this.half2.texture; this.comp.uniforms.uVolSize.value.set(this.half.width, this.half.height); }
    const ao = lv >= 3 && this.ao; this.comp.uniforms.uAoOn.value = ao ? 1 : 0; if (ao) { this.aoM.uniforms.uProj.value = (this.h / 2) * cam.projectionMatrix.elements[5]; run(r, this.aoM, this.ao); this.soft.uniforms.uVol.value = this.ao.texture; run(r, this.soft, this.ao2); this.comp.uniforms.uAo.value = this.ao2.texture; this.comp.uniforms.uVolSize.value.set(this.ao.width, this.ao.height); }
    run(r, this.comp, this.hdr);
    if (o.particles) o.particles(r, this.hdr, this.main.depthTexture);
    if (lv >= 9) {
      const D = this.down.uniforms, P = this.up.uniforms; let src = this.hdr; this.b.forEach((t, i) => { D.uT.value = src.texture; D.uPx.value.set(1 / src.width, 1 / src.height); D.uFirst.value = i ? 0 : o.bloomAt; run(r, this.down, t); src = t; });
      for (let i = 4; i >= 0; i--) { P.uT.value = src.texture; P.uB.value = this.b[i].texture; P.uPx.value.set(1 / src.width, 1 / src.height); P.uMix.value = i > 2 ? 1.0 : 0.85; run(r, this.up, this.c[i]); src = this.c[i]; }
      this.scale = this.scale || pass(`out vec4 o; uniform sampler2D uT; uniform float uK; void main() { o = vec4(texture(uT, uv).rgb * uK, 1.); }`, { uniforms: { uT: tx(), uK: { value: 0.1 } } }); this.scale.uniforms.uT.value = this.c[0].texture; this.scale.uniforms.uK.value = o.bloom; run(r, this.scale, this.b[0]); this.final.uniforms.uBloom.value = this.b[0].texture;
    }
    const F = this.final.uniforms; F.uHdr.value = this.hdr.texture; F.uExpo.value = o.expo; F.uBlur.value = o.blur; F.uAsp.value = this.w / this.h; F.uFrame.value = o.frame % 1024; F.uFlash.value = o.flash; F.uSize.value.set(this.w, this.h); run(r, this.final, this.ldr);
    this.fxaa.uniforms.uT.value = this.ldr.texture; this.fxaa.uniforms.uPx.value.set(1 / this.w, 1 / this.h); run(r, this.fxaa, this.direct ? null : this.aa);
    if (!this.direct) { this.present.uniforms.uT.value = this.aa.texture; this.present.uniforms.uPx.value.set(1 / this.w, 1 / this.h); run(r, this.present, null); }
  }
}

// The track in the snow: a small map of the ground around the rider that wraps every 64 m
export class Trail {
  constructor(rt) {
    this.rt = rt; const VS = `precision highp float; in vec3 position; uniform vec4 uA; uniform vec2 uW; out vec2 q; void main() { vec2 a = uA.xy, b = uA.zw, d = b - a; float l = max(length(d), .001); d /= l; vec2 n = vec2(-d.y, d.x), p = mix(a - d * uW.x, b + d * uW.x, position.y) + n * position.x * uW.x; q = vec2(position.x, position.y); gl_Position = vec4(p / 32. - 1., 0., 1.); }`;
    const FS = `precision highp float; in vec2 q; uniform float uK; out vec4 o; void main() { float a = abs(q.x), g = .5 + .5 * cos(min(a / .78, 1.) * 3.14159), rim = smoothstep(.40, .72, a) * smoothstep(1., .76, a); o = vec4(max(g * uK, .0), rim * uK, 0., 1.); }`;
    this.u = { uA: { value: new T.Vector4() }, uW: { value: new T.Vector2(0.14, 0) }, uK: { value: 1 } };
    this.m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: this.u, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, side: T.DoubleSide });
    this.w = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: `precision highp float; in vec3 position; uniform vec2 uZ; void main() { gl_Position = vec4(position.x, mix(uZ.x, uZ.y, position.y), 0., 1.); }`, fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(0.); }`, uniforms: { uZ: { value: new T.Vector2() } }, depthTest: false, depthWrite: false, side: T.DoubleSide });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.mesh = new T.Mesh(g, this.m); this.mesh.frustumCulled = false; this.sc = new T.Scene(); this.sc.add(this.mesh); this.cam = new T.OrthographicCamera(); this.list = []; this.clearAt = null;
  }
  add(x0, z0, x1, z1, w, k) { if (this.list.length < 64) this.list.push([x0, z0, x1, z1, w, k]); }
  reset(r) { r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(true, false, false); r.setRenderTarget(null); this.clearAt = null; this.list.length = 0; }
  flush(r, dAbs) {
    r.autoClear = false; r.setRenderTarget(this.rt); const m = (x) => ((x % 64) + 64) % 64;
    // wipe the strip that comes into view ahead (z runs against d)
    const z1 = -(dAbs + 28), z0 = this.clearAt ?? z1 + 24; if (z0 > z1) { this.mesh.material = this.w; let a = z1, rest = Math.min(63, z0 - z1); while (rest > 0) { const s = m(a), n = Math.min(rest, 64 - s); this.w.uniforms.uZ.value.set(s / 32 - 1, (s + n) / 32 - 1); r.render(this.sc, this.cam); a += n; rest -= n; } this.clearAt = z1; }
    this.mesh.material = this.m; for (const [x0, zz0, x1, zz1, w, k] of this.list) { const bx = Math.floor(x1 / 64) * 64, bz = Math.floor(zz1 / 64) * 64, wx = m(x1), wz = m(zz1); this.u.uW.value.set(w, 0); this.u.uK.value = k; for (const ox of wx < 2 ? [0, 64] : wx > 62 ? [0, -64] : [0]) for (const oz of wz < 2 ? [0, 64] : wz > 62 ? [0, -64] : [0]) { this.u.uA.value.set(x0 - bx + ox, zz0 - bz + oz, x1 - bx + ox, zz1 - bz + oz); r.render(this.sc, this.cam); } }
    this.list.length = 0; r.setRenderTarget(null); r.autoClear = true;
  }
}
