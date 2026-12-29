// One pool of 9,000 particles, one draw call. The code writes a particle once when it is born,
// the vertex shader moves it by its age.

import * as T from '../lib/three.module.min.js';
import { U, material } from './shared.js';
import { HASH, LIGHT } from './glsl.js';
import { mulberry } from './util.js';

export const P = { PUFF: 0, CHIP: 1, WOOD: 2, SMOKE: 3, PAPER: 4, CLOUD: 5, DROP: 6 };
const MAX = 9000;

const VS = HASH + LIGHT + `
uniform mat4 projectionMatrix, viewMatrix; in vec3 position; in vec4 aA, aB, aC;
out vec2 q, vR; out vec4 vCol; out float vZ, vSeed; flat out int vK; flat out vec3 vLight, vAmb, vS;
void main() {
  float t = uTime - aA.w, life = aB.w; int k = int(aC.z + .5); vK = k; vSeed = aC.w; q = position.xy;
  if (t < 0. || t >= life) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float a = t / life, drag = k == 1 || k == 6 ? .5 : k == 2 ? .8 : k == 4 ? 1.6 : k == 3 ? .9 : k == 5 ? 1.1 : 2.6, e = (1. - exp(-drag * t)) / drag; vec3 P = aA.xyz + aB.xyz * e;
  float fall = k == 1 || k == 6 ? 9.8 : k == 2 ? 8.5 : k == 4 ? 1.7 : k == 3 ? -.35 : k == 5 ? .25 : 1.5; P.y -= fall * (k == 0 || k == 4 ? (t - e) / drag * 2.6 * .5 + .0 * t : .5 * t * t);
  P += vec3(.55, .05, .25) * (k == 0 || k == 3 || k == 5 ? t * t * .5 : 0.) + (k == 4 ? .35 * vec3(sin(t * 5. + aC.w * 40.), 0., cos(t * 4. + aC.w * 23.)) * a : vec3(0.));
  float size = mix(aC.x, aC.y, 1. - exp(-3.2 * a)); vec3 F = P - uCam; float dist = length(F); vec3 z = F / dist, x = normalize(cross(z, vec3(0., 1., 0.))), y = cross(x, z); vec2 c = position.xy;
  if (k == 1 || k == 6) { vec3 v = aB.xyz * exp(-drag * t) - vec3(0., fall * t, 0.); vec2 d = vec2(dot(v, x), dot(v, y)); float l = length(d) + .001; d /= l; float s = clamp(l * .028, .6, 5.); c = d * c.y * s + vec2(-d.y, d.x) * c.x * .5; }
  else { float r = aC.w * 6.283 + (k == 2 || k == 4 ? t * (aC.w - .5) * 16. : t * (aC.w - .5) * .9), cs = cos(r), sn = sin(r); if (k == 2) c.x *= .28; if (k == 4) c *= vec2(1., .68 * abs(cos(t * 6. + aC.w * 9.)) + .05); c = mat2(cs, sn, -sn, cs) * c; }
  vR = c * 2.; vS = vec3(dot(uSun, x), dot(uSun, y), -dot(uSun, z));
  vec3 W = P + (x * c.x + y * c.y) * size; float vis = uLv >= 3 ? farSun(P) : 1.; { vec2 s = nearSun(P, vec3(0.)); vis *= mix(1., s.x, s.y); }
  float m = dot(z, uSun), ph = .55 + 1.9 * pow(sat(m * .5 + .5), 5.) + 2.6 * pow(sat(m), 14.); vec3 amb = (skyIrr(vec3(0., 1., 0.)) + skyIrr(vec3(0., -.4, 0.))) * .5;
  vLight = uSunCol * vis * ph * .62; vAmb = amb; float al = k == 0 ? .62 * smoothstep(0., .04, a) * pow(1. - a, 1.5) : k == 5 ? .60 * smoothstep(0., .12, a) * pow(1. - a, 1.1) : k == 3 ? .15 * smoothstep(0., .1, a) * (1. - a) : k == 1 ? .85 * (1. - a * a) : k == 6 ? .8 * (1. - a) : 1. - smoothstep(.8, 1., a);
  al *= smoothstep(k == 5 ? .8 : .7, k == 5 ? 5. : 2.4, dist); vec3 alb = k == 2 ? vec3(.34, .22, .12) : k == 4 ? vec3(.86, .82, .72) : k == 3 ? vec3(.58, .59, .62) : vec3(.84, .865, .90);
  if (k == 2 || k == 4) vLight = uSunCol * vis * .8; vCol = vec4(alb, al); vec4 V = viewMatrix * vec4(W, 1.); vZ = -V.z; gl_Position = projectionMatrix * V;
}`;
const FS = HASH + `
in vec2 q, vR; in vec4 vCol; in float vZ, vSeed; flat in int vK; flat in vec3 vLight, vAmb, vS; layout(location = 0) out vec4 o; uniform sampler2D uDepth, uNoise; uniform float uNearZ, uFarZ; uniform vec2 uPx;
void main() {
  float r = length(q) * 2.; float a = vCol.a; if (vK == 0 || vK == 3 || vK == 5) { if (r > 1.) discard; float n = texture(uNoise, q * (vK == 5 ? .42 : .30) + vSeed * 7.).r, n2 = texture(uNoise, q * 1.1 + vSeed * 3.).g; a *= smoothstep(1., .15, r + (n - .5) * 1.1 + (n2 - .5) * .5) * smoothstep(1., .62, r); } else if (vK == 1 || vK == 6) a *= smoothstep(1., .3, r);
  float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r, zz = uNearZ * uFarZ / (uFarZ - z * (uFarZ - uNearZ)); float d = zz - vZ; if (d < 0.) discard; a *= vK == 2 || vK == 4 || vK == 1 ? 1. : smoothstep(0., vK == 5 ? 2.2 : .45, d);
  if (a < .004) discard; // a puff is a small cloud: bright where it faces the sun, blue-grey on its far side
  float k = 1.; if (vK == 0 || vK == 5 || vK == 3) { vec3 n = normalize(vec3(vR, sqrt(max(.02, 1. - dot(vR, vR))) * .9)); k = mix(.22, 1.35, smoothstep(-.75, .85, dot(n, vS))); }
  vec3 c = vCol.rgb * (vLight * k + vAmb); if (vK == 1) c *= 1. + 5. * step(.93, h1(ih(uint(vSeed * 65535.) + uint(uSeedT))));
  o = vec4(c * a, a); }`.replace('uniform vec2 uPx;', 'uniform vec2 uPx; uniform float uSeedT;');

// Fine ice crystals that hang in cold air and flash in the sun
const DVS = HASH + `uniform vec3 uVel; uniform mat4 projectionMatrix, viewMatrix; in vec3 position; in vec4 aS; out vec2 q; out float vA; const vec3 B = vec3(32., 15., 32.);
void main() { vec3 w = vec3(.9, -.35, .5) * uTime + .5 * vec3(sin(uTime * .7 + aS.w * 40.), sin(uTime * .9 + aS.w * 21.), cos(uTime * .6 + aS.w * 33.)); vec3 p = (fract(aS.xyz + (w - uCam) / B) - .5) * B + uCam; vec3 F = p - uCam; float d = length(F); vec3 z = F / d, x = normalize(cross(z, vec3(0., 1., 0.))), y = cross(x, z);
  float tw = pow(.5 + .5 * sin(uTime * (4. + aS.w * 9.) + aS.w * 90.), 14.), m = sat(dot(z, uSun)); vA = (.05 + tw * (.5 + 6. * pow(m, 5.))) * smoothstep(1.2, 4., d) * smoothstep(16., 9., d); q = position.xy; float sp = length(uVel), w0 = .016 + .0016 * d; vec3 o = (x * q.x + y * q.y) * w0; if (sp > 1.) { vec3 vd = uVel / sp, s = normalize(cross(z, vd) + 1e-4); o = s * q.x * w0 * .8 - uVel * q.y * .022; vA *= mix(1., .28, sat(sp / 25.)); vA += .030 * sat((sp - 12.) / 18.) * smoothstep(1.5, 4., d) * smoothstep(16., 9., d); } gl_Position = projectionMatrix * viewMatrix * vec4(p + o, 1.); }`;
const DFS = `in vec2 q; in float vA; layout(location = 0) out vec4 o; uniform vec3 uSunCol; uniform sampler2D uDepth; void main() { if (gl_FragCoord.z > texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r) discard; float a = smoothstep(.5, .1, abs(q.x)) * smoothstep(.5, .2, abs(q.y)) * vA; o = vec4(uSunCol * a, 0.); }`;

export class Particles {
  constructor(shared) {
    const g = (this.g = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = ['aA', 'aB', 'aC'].map((n) => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); return a; }); this.at[0].array.fill(-1e6); g.instanceCount = MAX;
    const blend = { transparent: true, depthTest: false, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, side: T.DoubleSide };
    this.uni = { uDepth: shared.uDepth, uNearZ: shared.uNearZ, uFarZ: shared.uFarZ, uPx: { value: new T.Vector2() }, uSeedT: { value: 0 } };
    this.m = new T.Mesh(g, material(VS, FS, { uniforms: this.uni, ...blend })); this.m.frustumCulled = false; this.scene = new T.Scene(); this.scene.add(this.m);
    const n = 520, r = mulberry(12), d = new T.InstancedBufferGeometry(); d.setAttribute('position', g.attributes.position); d.setIndex([0, 1, 2, 0, 2, 3]); d.setAttribute('aS', new T.InstancedBufferAttribute(new Float32Array(Array.from({ length: n * 4 }, r)), 4)); d.instanceCount = n;
    this.dust = new T.Mesh(d, material(DVS, DFS, { uniforms: { uDepth: shared.uDepth, uVel: (this.vel = { value: new T.Vector3() }) }, ...blend })); this.dust.frustumCulled = false; this.scene.add(this.dust);
    this.i = 0; this.lo = MAX; this.hi = 0; this.wrap = false; this.rnd = mulberry(99);
  }
  reset() { this.at[0].array.fill(-1e6); this.at[0].clearUpdateRanges(); this.at[0].needsUpdate = true; this.i = 0; this.lo = MAX; this.hi = 0; this.rnd = mulberry(99); }
  put(t, x, y, z, vx, vy, vz, life, s0, s1, k) {
    const o = this.i * 4, [a, b, c] = this.at; a.array[o] = x; a.array[o + 1] = y; a.array[o + 2] = z; a.array[o + 3] = t; b.array[o] = vx; b.array[o + 1] = vy; b.array[o + 2] = vz; b.array[o + 3] = life; c.array[o] = s0; c.array[o + 1] = s1; c.array[o + 2] = k; c.array[o + 3] = this.rnd();
    this.lo = Math.min(this.lo, this.i); this.hi = Math.max(this.hi, this.i + 1); this.i = (this.i + 1) % MAX;
  }
  shift(dy, dz) { const a = this.at[0]; for (let i = 0; i < MAX; i++) { a.array[i * 4 + 1] += dy; a.array[i * 4 + 2] += dz; } this.lo = 0; this.hi = MAX; }
  draw(r, cam, rt, frame, vel) {
    this.vel.value.copy(vel);
    if (this.hi > this.lo) { for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo) * 4); a.needsUpdate = true; } this.lo = MAX; this.hi = 0; }
    this.uni.uSeedT.value = frame % 997; r.autoClear = false; r.setRenderTarget(rt); r.render(this.scene, cam); r.autoClear = true;
  }
}
