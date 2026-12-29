// One set of uniforms for every material, and a short way to make materials.

import * as T from '../lib/three.module.min.js';
import { HEAD } from './glsl.js';

const V3 = () => new T.Vector3();
export const U = {
  uLv: { value: 9 }, uTime: { value: 0 }, uOrg: { value: 0 }, uCam: { value: V3() }, uSun: { value: V3() },
  uSunCol: { value: V3() }, uSunE: { value: 20 }, uSH: { value: Array.from({ length: 9 }, V3) },
  uSm: { value: null }, uSmRes: { value: 1024 }, uSmM: { value: Array.from({ length: 4 }, () => new T.Matrix4()) },
  uH: { value: null }, uTrk: { value: null }, uMtnA: { value: null }, uMtnB: { value: null },
  uTrkN: { value: null }, uTrkM: { value: null }, uForest: { value: null },
  uSnowT: { value: null }, uRockA: { value: null }, uRockN: { value: null }, uNoise: { value: null },
  uBranch: { value: null }, uBranchN: { value: null }, uImpA: { value: null }, uImpN: { value: null },
  uSky: { value: null }, uPano: { value: null }, uNoise3: { value: null }, uTrail: { value: null },
  uHero: { value: V3() }, uFr: { value: 0 }, uWind: { value: 0 },
};

export function material(vs, fs, o = {}) {
  const { uniforms, defines, raw, ...rest } = o;
  return new T.RawShaderMaterial({
    glslVersion: T.GLSL3, vertexShader: (raw ? '' : HEAD) + vs, fragmentShader: (raw ? '' : HEAD) + fs,
    uniforms: { ...U, ...(uniforms || {}) }, defines: defines || {}, ...rest,
  });
}

// Full screen passes use one big triangle
const tri = new T.BufferGeometry();
tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const fsCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new T.Scene(), fsMesh = new T.Mesh(tri);
fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export const FSVS = `in vec3 position; out vec2 uv; void main() { uv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
export const pass = (fs, o = {}) => material(FSVS, 'in vec2 uv;\n' + fs, { depthTest: false, depthWrite: false, ...o });
export function run(renderer, mat, target, layer) { fsMesh.material = mat; renderer.setRenderTarget(target, layer); renderer.render(fsScene, fsCam); }

export function target(w, h, o = {}) {
  return new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...o });
}
