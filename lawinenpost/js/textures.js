// All textures are made in code. Colour, normal, roughness and occlusion come from the same height.

import * as T from '../lib/three.module.min.js';
import { U, pass, run } from './shared.js';
import { HASH } from './glsl.js';
import { mulberry } from './util.js';

const TILE = HASH + `
uint wrapCell(ivec2 i, int p, uint s) { i = ((i % p) + p) % p; return ih2(i) ^ (s * 0x9E3779B1u); }
float pn(vec2 x, int per, uint s) { ivec2 i = ivec2(floor(x)); vec2 f = fract(x), u = f * f * f * (f * (f * 6. - 15.) + 10.); float v[4];
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); float a = h1(ih(wrapCell(i + o, per, s))) * 6.2831853; v[k] = dot(vec2(cos(a), sin(a)), f - vec2(o)); }
  return mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y) * 1.45; }
float fbm(vec2 x, int per, uint s, int n) { float a = .5, r = 0.; for (int i = 0; i < n; i++) { r += a * pn(x, per, s + uint(i)); x *= 2.; per *= 2; a *= .5; } return r; }
// F1, F2 and the id of the nearest cell
vec3 wor(vec2 x, int per, uint s, out vec2 rel) { ivec2 i = ivec2(floor(x)); vec2 f = fract(x); float a = 9., b = 9.; uint id = 0u; rel = vec2(0.);
  for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { ivec2 o = ivec2(z, y); uint h = ih(wrapCell(i + o, per, s)); vec2 c = vec2(o) + .12 + .76 * h3(h).xy - f; float q = dot(c, c); if (q < a) { b = a; a = q; id = h; rel = -c; } else if (q < b) b = q; }
  return vec3(sqrt(a), sqrt(b), h1(ih(id))); }
`;

const NOISE = TILE + `out vec4 o; void main() { vec2 r; vec3 w = wor(uv * 8. + .35 * vec2(fbm(uv * 8., 8, 3u, 3), fbm(uv * 8., 8, 5u, 3)), 8, 9u, r);
  o = vec4(.5 + .62 * fbm(uv * 4., 4, 11u, 6), .5 + .62 * fbm(uv * 4., 4, 31u, 6), sat((w.y - w.x) * 1.4), h1(ih2(ivec2(gl_FragCoord.xy)))); }`;

const SNOW = TILE + `out vec4 o;
float H(vec2 p) { p = fract(p); vec2 w = vec2(fbm(p * 4., 4, 1u, 3), fbm(p * 4., 4, 2u, 3));
  float r = 1. - abs(pn(vec2(p.x * 5., p.y * 13.) + w * 1.1, 65, 7u)) * 1.7; r = r * r;
  float s = 1. - abs(pn(vec2(p.x * 13., p.y * 26.) + w * 2., 52, 8u)) * 1.6;
  return .55 * r + .22 * s * s + .9 * fbm(p * 6., 6, 21u, 5) + .10 * pn(p * 128., 128, 5u) + .07 * pn(p * 256., 256, 6u); }
void main() { float e = 1. / 1024., h = H(uv); vec2 g = vec2(H(uv + vec2(e, 0.)) - H(uv - vec2(e, 0.)), H(uv + vec2(0., e)) - H(uv - vec2(0., e))) / (2. * e);
  o = vec4(.5 + clamp(g * .035, -.5, .5), sat(.35 + .5 * h), h1(ih2(ivec2(gl_FragCoord.xy)))); }`;

const ROCK = TILE + `layout(location = 0) out vec4 o; uniform int uPart;
// flat broken faces: every cell is a tilted plane, the borders are sharp steps and straight cracks
float face(vec2 p, int per, uint s, float tilt, out float edge, out float id) { vec2 r; vec3 w = wor(p, per, s, r); vec3 q = h3(ih(uint(w.z * 16777215.))) * 2. - 1.; edge = w.y - w.x; id = w.z; return q.z * .5 + dot(r, q.xy) * tilt; }
float H(vec2 p, out float ed, out float id) { p = fract(p); vec2 w = vec2(fbm(p * 3., 3, 41u, 4), fbm(p * 3., 3, 42u, 4)) * .16; float e1, e2, e3, i1, i2, i3;
  float a = face(p * vec2(3., 5.) + w, 15, 1u, .95, e1, i1), b = face(p * vec2(8., 13.) + w * 2., 104, 2u, .9, e2, i2), c = face(p * vec2(25., 31.) + w * 3., 775, 3u, .9, e3, i3);
  float strata = pn(vec2(p.x * 2., p.y * 34.) + w * 3., 34, 13u); id = i1 * .5 + i2 * .35 + i3 * .15;
  ed = min(min(smoothstep(0., .10, e1), .35 + smoothstep(0., .12, e2)), .62 + smoothstep(0., .2, e3)); ed = sat(ed);
  return .46 * a + .25 * b + .09 * c + .07 * strata + .10 * fbm(p * 16., 16, 51u, 5) - .20 * (1. - ed); }
void main() { float e = 1. / 1024., ed, id, x, y; float h = H(uv, ed, id);
  if (uPart == 0) { float st = fbm(uv * vec2(14., 2.), 14, 61u, 4), li = smoothstep(.16, .30, fbm(uv * 9., 9, 71u, 5)), v = fbm(uv * 5., 5, 81u, 5);
    vec3 c = mix(vec3(.175, .165, .158), vec3(.275, .255, .235), sat(.5 + v + (id - .5) * .9)); c *= mix(.72, 1.1, sat(.55 + st)); c = mix(c, vec3(.30, .27, .15), li * .28); c *= mix(.30, 1., ed);
    o = vec4(sqrt(c), sat(.5 + h * .62)); }
  else { vec2 g = vec2(H(uv + vec2(e, 0.), x, y) - H(uv - vec2(e, 0.), x, y), H(uv + vec2(0., e), x, y) - H(uv - vec2(0., e), x, y)) / (2. * e);
    o = vec4(.5 + clamp(g * .030, -.5, .5), .72 + .22 * fbm(uv * 12., 12, 91u, 4), mix(.35, 1., ed) * sat(.72 + h * .6)); } }`;

const NOISE3 = HASH + `out vec4 o; uniform float uZ, uSize;
ivec3 wr(ivec3 i, int p) { return ((i % p) + p) % p; }
float pn3(vec3 x, int per, uint s) { ivec3 i = ivec3(floor(x)); vec3 f = fract(x), u = f * f * f * (f * (f * 6. - 15.) + 10.); float v[8];
  for (int k = 0; k < 8; k++) { ivec3 q = ivec3(k & 1, (k >> 1) & 1, k >> 2); v[k] = dot(normalize(h3(ih(ih3(wr(i + q, per)) ^ s)) * 2. - 1. + 1e-4), f - vec3(q)); }
  return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y), mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z) * 1.3; }
float wn3(vec3 x, int per, uint s) { ivec3 i = ivec3(floor(x)); vec3 f = fract(x); float a = 9.;
  for (int k = 0; k < 27; k++) { ivec3 q = ivec3(k % 3, (k / 3) % 3, k / 9) - 1; vec3 c = vec3(q) + h3(ih(ih3(wr(i + q, per)) ^ s)) - f; a = min(a, dot(c, c)); } return 1. - sqrt(a); }
float wf(vec3 p, int per, uint s) { return wn3(p * float(per), per, s) * .625 + wn3(p * float(per * 2), per * 2, s + 1u) * .25 + wn3(p * float(per * 4), per * 4, s + 2u) * .125; }
void main() { vec3 p = vec3(uv, uZ); float a = 0., k = .5; for (int i = 0; i < 5; i++) { int per = 4 << i; a += k * pn3(p * float(per), per, uint(i + 3)); k *= .5; } a = sat(.5 + a * .75);
  float w = wf(p, 4, 17u); float pw = sat((a - (w - 1.)) / (1. - (w - 1.)) ); pw = sat(mix(a, 1., w * .62) * 1.0);
  o = vec4(pw, wf(p, 6, 27u), wf(p, 12, 37u), a); }`;

export function makeTextures(renderer, q) {
  const rt = (n, srgb) => { const t = new T.WebGLRenderTarget(n, n, { type: T.UnsignedByteType, format: T.RGBAFormat, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: q.aniso }); return t; };
  const bake = (fs, n, uniforms) => { const t = rt(n), m = pass(fs, { uniforms }); run(renderer, m, t); m.dispose(); renderer.setRenderTarget(null); return t.texture; };
  const n = q.tex || 1024; U.uNoise.value = bake(NOISE, n);
  U.uSnowT.value = bake(SNOW, n);
  U.uRockA.value = bake(ROCK, n, { uPart: { value: 0 } });
  U.uRockN.value = bake(ROCK, n, { uPart: { value: 1 } });
}

export function makeNoise3(renderer, size) {
  const t = new T.WebGL3DRenderTarget(size, size, size, { type: T.UnsignedByteType, format: T.RGBAFormat, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false });
  t.texture.wrapR = T.RepeatWrapping;
  const m = pass(NOISE3, { uniforms: { uZ: { value: 0 }, uSize: { value: size } } });
  for (let z = 0; z < size; z++) { m.uniforms.uZ.value = (z + 0.5) / size; run(renderer, m, t, z); }
  renderer.setRenderTarget(null); m.dispose(); U.uNoise3.value = t.texture;
}

// A spruce branch seen from above: needles, side twigs and the snow lying on them.
export function makeBranch(k = 1) {
  const W = 512 * k, H = 256 * k, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const a = mk(), g = a.getContext('2d', { willReadFrequently: true }), r = mulberry(5);
  const snow = mk(), s = snow.getContext('2d', { willReadFrequently: true });
  g.lineCap = s.lineCap = 'round'; g.scale(k, k); s.scale(k, k);
  const cy = 128, twig = (x, y, ang, len, w, lv) => {
    const n = Math.max(3, Math.round(len / 3.1)); let px = x, py = y, an = ang;
    for (let i = 0; i < n; i++) {
      const t = i / n, st = len / n, nx = px + Math.cos(an) * st, ny = py + Math.sin(an) * st;
      an += (r() - 0.5) * 0.10 + (lv ? (ang > 0 ? -0.012 : 0.012) : 0);
      g.strokeStyle = `rgb(${70 + r() * 30},90,0)`; g.lineWidth = w * (1 - t * 0.7); g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      const nl = (lv ? 11 : 13) * (1 - t * 0.35);
      for (let k = 0; k < 7; k++) { const sd = k & 1 ? 1 : -1, q = an + sd * (0.55 + r() * 0.75), b = 95 + r() * 150; g.strokeStyle = `rgb(${b},${120 + r() * 100},0)`; g.lineWidth = 1.5 + r() * 0.9; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(q) * nl, py + Math.sin(q) * nl); g.stroke(); }
      if (r() < (lv ? 0.62 : 0.8)) { const rad = (lv ? 6.5 : 9) * (1 - t * 0.45) * (0.6 + r() * 0.7); s.fillStyle = `rgba(255,255,255,${0.55 + r() * 0.45})`; s.beginPath(); s.ellipse(px + (r() - 0.5) * 5, py + (r() - 0.5) * 5, rad * 1.35, rad, an, 0, 7); s.fill(); }
      px = nx; py = ny;
    }
  };
  for (const side of [-1, 1]) for (let i = 0; i < 17; i++) {
    const t = (i + 0.3 + r() * 0.4) / 17, x = 14 + t * 440, len = (112 * Math.pow(1 - t, 0.72) + 14) * (0.82 + r() * 0.3) * Math.min(1, 0.45 + t * 4);
    twig(x, cy + (r() - 0.5) * 3, side * (0.82 - t * 0.28 + (r() - 0.5) * 0.2), len, 2.6, 1);
  }
  twig(2, cy, 0, 486, 5, 0);
  const A = g.getImageData(0, 0, W, H).data, S = s.getImageData(0, 0, W, H).data, col = new Uint8Array(W * H * 4), nor = new Uint8Array(W * H * 4), h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) { const sn = S[i * 4 + 3] / 255, al = Math.max(A[i * 4 + 3] / 255, sn > 0.35 ? sn : 0); col[i * 4] = A[i * 4]; col[i * 4 + 1] = sn * 255; col[i * 4 + 2] = A[i * 4 + 1]; col[i * 4 + 3] = al * 255; h[i] = sn * 1.5 + (A[i * 4 + 3] / 255) * (A[i * 4] / 255) * 0.8; }
  // spread colour under the transparent parts so that small mip levels do not turn dark
  for (let i = 0; i < W * H; i++) if (col[i * 4 + 3] < 30) { col[i * 4] = 150; col[i * 4 + 2] = 160; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, e = 2 * k, dx = h[y * W + Math.min(W - 1, x + e)] - h[y * W + Math.max(0, x - e)], dy = h[Math.min(H - 1, y + e) * W + x] - h[Math.max(0, y - e) * W + x]; nor[i * 4] = 128 - dx * 70; nor[i * 4 + 1] = 128 - dy * 70; nor[i * 4 + 2] = 255; nor[i * 4 + 3] = 255; }
  const tex = (d) => { const t = new T.DataTexture(d, W, H, T.RGBAFormat, T.UnsignedByteType); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; };
  U.uBranch.value = tex(col); U.uBranchN.value = tex(nor);
}
