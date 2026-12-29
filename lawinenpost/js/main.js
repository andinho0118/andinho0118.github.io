// Puts everything together: loading, the loop, camera, effects, and the switch from LEVEL 0 to 9.

import * as T from '../lib/three.module.min.js';
import { U } from './shared.js';
import { Land, SLOPE, middle, middleSlope, SECTIONS, SECTION, L } from './land.js';
import { Ground } from './ground.js';
import { makeTextures, makeNoise3, makeBranch } from './textures.js';
import { Forest } from './trees.js';
import { buildParts, Batch, propMaterial, propDepth, GLOW } from './props.js';
import { Rider, COLOURS } from './rider.js';
import { Sky } from './sky.js';
import { Pipeline, Trail } from './pipeline.js';
import { Particles, P } from './particles.js';
import { Game, STEP, START, autopilot } from './game.js';
import { Sound } from './audio.js';
import { UI, LEVELS } from './ui.js';
import { clamp, lerp, smooth, damp, mod, mulberry } from './util.js';

const TEST = window.__TEST || null; // set by the screenshot script
const phone = TEST?.phone ?? (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 620);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// iPhone Pro class: 402 x 874 points (6.3 inch, 1206 x 2622 pixels) or 440 x 956 (6.9 inch, 1320 x 2868), three pixels per point.
// Safari does not tell the model, so the size of the screen picks the fine models and textures and a
// measurement while loading decides how many pixels are worked out (see measure below).
const pro = TEST?.pro ?? (phone && /iPhone/.test(navigator.userAgent) && devicePixelRatio >= 3 && [402, 420, 440].includes(Math.min(screen.width, screen.height)));
const FINE = { pano: 5120, cloudSteps: 80, strips: 64, noise3: 128, vol: 16, treeNear: 72, treeMid: 215, treeFar: 2700, aniso: 16, tex: 2048, shadow: 2048, trail: 4096, cell: 0.0115, fine: true, ao: true, ssr: [44, 1.125], native: true, pixels: 3.8e6 };
const Q = { pano: phone ? 2816 : 3072, cloudSteps: 64, strips: phone ? 40 : 24, noise3: phone ? 64 : 96, vol: phone ? 9 : 14, treeNear: phone ? 40 : 58, treeMid: phone ? 132 : 175, treeFar: phone ? 1900 : 2500, aniso: phone ? 4 : 8, pixels: phone ? 0.78e6 : 1.55e6, tex: 1024, shadow: 1024, trail: 2048, cell: phone ? 0.0165 : 0.0140, ao: !phone, ...(pro ? FINE : {}), ...(TEST?.q || {}) };

// The sun: chosen from 16 small test pictures (8 directions at 14 and 22 degrees), see tools/shots.mjs
export const SUN = { az: TEST?.az ?? -54, el: TEST?.el ?? 12.5 };
const sunDir = (az, el) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return { x: Math.sin(a) * Math.cos(e), d: Math.cos(a) * Math.cos(e), y: Math.sin(e) }; };

const canvas = document.getElementById('view'), ui = new UI(), sound = new Sound();
const mark = (n) => { if (TEST?.log) console.warn((performance.now() / 1000).toFixed(1) + ' s ' + n); };
let renderer;
try { renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!TEST }); } catch { ui.fail(); throw new Error('WebGL 2 fehlt'); }
renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.toneMapping = T.NoToneMapping; renderer.setPixelRatio(1); renderer.info.autoReset = false; renderer.shadowMap.enabled = false;
const wide = matchMedia('(color-gamut: p3)').matches && 'drawingBufferColorSpace' in renderer.getContext(); if (wide) renderer.getContext().drawingBufferColorSpace = 'display-p3';
renderer.getContext().getExtension('EXT_color_buffer_half_float'); renderer.getContext().getExtension('EXT_color_buffer_float');

const scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, 0.12, 9000), frustum = new T.Frustum(), m4 = new T.Matrix4(), v3 = new T.Vector3(), ONE = new T.Vector3(1, 1, 1);
scene.matrixWorldAutoUpdate = true;
let land, ground, forest, parts, rider, sky, pipe, trail, fx, game, B = {}, PB = {}, LV = clamp(TEST?.level ?? 9, 0, 9), frameNo = 0, simT = 0;
const W = { org: 0, state: 'load', acc: 0, last: 0, alpha: 1, flash: 0, shake: 0, blend: 0, steer: 0, jump: false, auto: false };
const camS = { p: new T.Vector3(), l: new T.Vector3(), roll: 0, fov: 60, head: 0, op: new T.Vector3(), ol: new T.Vector3(), oroll: 0, ofov: 60 }, prevVP = new T.Matrix4();

// ---- loading ----
async function slices(gen, from, to, label) { let t = performance.now(), r; ui.load(from, label); while (!(r = gen.next()).done) { if (performance.now() - t > 24) { ui.load(lerp(from, to, r.value || 0), label); await new Promise((q) => setTimeout(q)); t = performance.now(); } } ui.load(to, label); await new Promise((q) => setTimeout(q)); }
const breathe = () => new Promise((q) => requestAnimationFrame(() => setTimeout(q)));

async function boot() {
  const s = sunDir(SUN.az, SUN.el); U.uSun.value.set(s.x, s.y, -s.d);
  land = new Land(); await slices(land.build(s, { drops: TEST?.drops }), 0.02, 0.50, 0); mark('land');
  ui.load(0.52, 1); await breathe(); ground = new Ground(land); scene.add(ground.mesh); mark('ground'); makeTextures(renderer, Q); renderer.getContext().finish(); mark('textures'); makeBranch(Q.fine ? 2 : 1); mark('branch'); await breathe();
  ui.load(0.58, 1); forest = new Forest(renderer, land, Q); scene.add(forest.group); renderer.getContext().finish(); mark('forest'); await breathe();
  ui.load(0.62, 2); parts = buildParts(Q.fine); const mat = propMaterial({ INST: 1 }), dep = propDepth({ INST: 1 }), max = { rock0: 40, rock1: 40, rock2: 40, rock3: 40, rockL0: 90, rockL1: 90, rockL2: 90, rockL3: 90, fence: 60, log: 40, hut: 14, barn: 3, station: 4, letter: 160, signpost: 30, cairn: 30 };
  for (const n in max) B[n] = new Batch(scene, parts[n], mat, dep, max[n], n === 'letter' ? [2] : n.startsWith('rockL') ? [3] : [2, 3]);
  for (const n of ['rock', 'fence', 'log', 'hut', 'barn', 'station', 'letter', 'signpost', 'cairn', 'tree']) PB[n] = new Batch(scene, parts['p_' + n], mat, null, n === 'tree' ? 1400 : n === 'rock' ? 300 : 160);
  await breathe(); rider = new Rider(); await slices((function* () { yield* rider.build(scene, Q.cell); })(), 0.64, 0.74, 2);
  mark('rider'); pipe = new Pipeline(renderer, scene, Q); pipe.final.uniforms.uP3.value = wide ? 0.42 : 0; trail = new Trail(pipe.trail); fx = new Particles(pipe.shared);
  ui.load(0.76, 3); await breathe(); makeNoise3(renderer, Q.noise3); renderer.getContext().finish(); mark('noise3'); sky = new Sky(renderer, Q);
  if (!TEST?.noClouds) await slicesGpu(sky.clouds(), 0.78, 0.96); setLevel(LV); renderer.getContext().finish(); mark('sky');
  game = new Game(land); prepare(TEST?.seed ?? 7); resize(); rider.colour(ui.saved.coat); 
  // compile every material behind the loading picture
  ui.load(0.98, 3); await breathe(); mark('first'); draw(1); renderer.getContext().finish(); mark('drawn'); await breathe(); if (LV < 6 || !TEST) { const k = LV; for (const l of [9, 0]) { setLevel(l); draw(1); await breathe(); } setLevel(k); }
  await measure();
  W.state = 'menu'; ui.show('menu'); W.last = performance.now(); if (!TEST || TEST.loop) requestAnimationFrame(loop);
}
async function slicesGpu(gen, a, b) { let r; while (!(r = gen.next()).done) { ui.load(lerp(a, b, r.value), 3); renderer.getContext().flush(); await breathe(); } }

export function setLevel(l) { LV = clamp(l, 0, 9); U.uLv.value = LV; sky.setLevel(LV); rider.level(LV); W.dirty = true; pipe.force = true; ui.level(LV); }

function prepare(seed) {
  game.reset(seed); W.org = 0; U.uOrg.value = 0; simT = 0; fx.reset(); trail.reset(renderer); W.flash = 0; W.shake = 0; W.dirty = true; W.spin = 0; W.look = 0; W.bikeOff = null; pipe.force = true; rnd = mulberry(seed * 31 + 5);
  heroMatrix(game, 1); rider.solve(0); rider.scarf.reset(rider.anchor(v3)); chase(true); for (let i = 0; i < 90; i++) { rider.scarf.tick(rider.anchor(v3), new T.Vector3(-2.5, 0, -1.5), i * STEP, STEP, back(), heroPos.y); } simT = 1.5; U.uTime.value = simT;
}
let rnd = mulberry(1);
const heroPos = new T.Vector3(), fwd = new T.Vector3(), q1 = new T.Quaternion(), e1 = new T.Euler(), bp = new T.Vector3();
const back = () => bp.set(0, 0.95, 0.02).applyMatrix4(rider.root);
const place = (x, y, d, o = new T.Vector3()) => o.set(x, y - SLOPE * (d - W.org), -(d - W.org));

// where she is, a fraction k between the last two steps
function heroMatrix(g, k) {
  const a = g.prev, d = lerp(a.d, g.d, k), u = lerp(a.u, g.u, k), y = lerp(a.y, g.y, k), psi = lerp(a.psi, g.psi, k), roll = lerp(a.roll, g.roll, k), pitch = lerp(a.pitch, g.pitch, k), st = lerp(a.st, g.st, k), cr = lerp(a.crouch, g.crouch, k), air = clamp(lerp(a.airT, g.airT, k) * 5, 0, 1);
  const h = Math.atan(middleSlope(d)) + psi; place(middle(d) + u, y, d, heroPos); fwd.set(Math.sin(h), 0, -Math.cos(h)); W.head = Math.atan(middleSlope(d)); W.psi = psi;
  e1.set(Math.atan(pitch - SLOPE), -h, roll, 'YXZ'); rider.root.compose(heroPos, q1.setFromEuler(e1), ONE); rider.bikeRoot.copy(rider.root);
  const p = rider.pose; p.steer = st; p.lean = -roll; p.crouch = cr; p.air = air; p.look = st * 0.7 + W.look; p.kick = clamp(st * 1.25, -1, 1) * (1 - air); p.wob = Math.sin(simT * 8.5) * 0.02 * clamp(g.v / 12, 0, 1); p.sit = 0; rider.flail = 0;
  if (g.state === 'crash') { // rider and bike part ways
    const f = smooth(0, 0.18, g.over), tb = lerp(a.tumble, g.tumble, k), side = Math.sin(g.seed * 3.7) > 0 ? 1 : -1, lift = Math.max(0, 0.35 * f); rider.flail = f * (1 - smooth(1.2, 2.2, g.over));
    e1.set(-tb * 1.25, -h, side * tb * 0.35, 'YXZ'); q1.setFromEuler(e1); const c = new T.Vector3(0, 0.85, 0).applyQuaternion(q1); m4.compose(v3.copy(heroPos).add(new T.Vector3(fwd.x * tb * 0.35, lift + 0.55 * f + 0.85 * (1 - f), fwd.z * tb * 0.35)).sub(c.multiplyScalar(1)), q1, ONE); rider.root.copy(m4);
    e1.set(tb * 0.55 * side, -h + tb * 0.8 * side, side * Math.min(1.45, tb * 0.9), 'YXZ'); q1.setFromEuler(e1); rider.bikeRoot.compose(v3.copy(heroPos).add(new T.Vector3(side * tb * 0.32 * Math.cos(h), 0.12 * f, side * tb * 0.32 * Math.sin(h))), q1, ONE); }
}

// ---- camera ----
function framing() { const a = cam.aspect, v = a >= 1.25 ? 56 : clamp((2 * Math.atan(Math.tan((25 * Math.PI) / 180) / a) * 180) / Math.PI, 56, 84); return { fov: v, tall: smooth(1.2, 0.55, a) }; }
function chase(snap) {
  const g = game, soft = LV >= 8 && !snap && !calm, dt = STEP, { fov, tall } = framing(); camS.op.copy(camS.p); camS.ol.copy(camS.l); camS.oroll = camS.roll; camS.ofov = camS.fov;
  heroMatrix(g, 1); const k = g.state === 'crash' ? 0 : 1, sp = clamp((g.v - 10) / 23, 0, 1); const hd = W.head + W.psi * 0.38; camS.head = soft ? damp(camS.head, hd, 5.2, dt) : hd;
  const D = lerp(5.5, 5.9, tall) + (soft ? sp * 0.5 : 0), H = lerp(2.35, 2.95, tall), f = new T.Vector3(Math.sin(camS.head), 0, -Math.cos(camS.head)), sl = -SLOPE + 0.0;
  // the camera follows the ground, not every hop
  const gy = g.course.ground(g.u, g.d), yb = lerp(gy, g.y, 0.45), base = place(middle(g.d) + g.u, yb, g.d, new T.Vector3()); const want = base.clone().addScaledVector(f, -D); want.y += -sl * D * 0.92 + H; const look = base.clone().addScaledVector(f, 8.5); look.y += sl * 8.5 + lerp(1.05, 0.35, tall);
  if (snap || !W.camOn) { camS.p.copy(want); camS.l.copy(look); W.camOn = true; } else if (k) { const a = soft ? 9.5 : 26; const mv = v3.copy(heroPos).sub(W.lastHero || heroPos); camS.p.add(mv); camS.l.add(mv); camS.p.lerp(want, 1 - Math.exp(-a * dt)); camS.l.lerp(look, 1 - Math.exp(-(soft ? 12 : 30) * dt)); } else { camS.l.lerp(v3.copy(heroPos).add(new T.Vector3(0, 0.7, 0)), 1 - Math.exp(-4 * dt)); camS.p.addScaledVector(f, g.v * dt * 0.55); camS.p.y += -SLOPE * g.v * dt * 0.55; }
  W.lastHero = heroPos.clone(); camS.roll = soft ? damp(camS.roll, g.roll * 0.5 * 0.55, 6, dt) : 0; camS.fov = soft ? damp(camS.fov, fov + 7 * sp, 2.5, dt) : fov;
  if (snap) { camS.op.copy(camS.p); camS.ol.copy(camS.l); camS.oroll = camS.roll = 0; camS.ofov = camS.fov = fov; camS.head = hd; }
  W.shake = Math.max(0, W.shake - dt * 1.9);
}
const menuP = new T.Vector3(), menuL = new T.Vector3();
function menuCam(t) { const { tall } = framing(), a = W.head + lerp(2.55, 2.62, tall) + Math.sin(t * 0.10) * 0.16, D = lerp(3.6, 4.7, tall); menuP.set(heroPos.x + Math.sin(a) * D, heroPos.y + lerp(1.0, 1.15, tall), heroPos.z - Math.cos(a) * D); const g = place(0, 0, 0, v3); menuL.set(heroPos.x + lerp(-0.9, 0.0, tall) * Math.cos(a), heroPos.y + lerp(0.95, 0.42, tall), heroPos.z + lerp(-0.9, 0.0, tall) * Math.sin(a)); }

// ---- effects ----
const tmp = new T.Vector3();
function spray() {
  const g = game, dt = STEP; if (g.state === 'ready') return; const h = W.head + g.psi, fx0 = Math.sin(h), fz = -Math.cos(h), side = Math.sign(g.st) || 1, edge = Math.abs(g.st), rate = g.air || g.state !== 'run' ? 0 : clamp(g.v / 20, 0, 1.6) * (0.6 + edge * 12 + g.deep * 6) * (1 - 0.55 * g.ice);
  if (LV >= 7) {
    // snow thrown up by the runners: a thin plume straight ahead, a high fan to the outside of a turn
    const Rx = -fz, Rz = fx0, r = rnd; W.em = (W.em || 0) + rate;
    while (W.em > 1) { W.em--; const b = -0.8 + r() * 1.4, q = r(), out = -side * (0.5 + edge * (1.5 + 5.5 * q)), up = 0.5 + edge * (1.0 + 4.6 * r()) + g.deep * 1.6, k = 0.40 + r() * 0.32, x = heroPos.x + fx0 * b - side * Rx * 0.08, y = heroPos.y + SLOPE * -b + 0.04, z = heroPos.z + fz * b - side * Rz * 0.08;
      const vx = fx0 * g.v * k + Rx * out, vz = fz * g.v * k + Rz * out, vy = up - SLOPE * g.v * k; if (r() < 0.66 * (1 - g.ice * 0.93)) fx.put(simT, x, y, z, vx, vy, vz, 0.6 + r() * 0.8 + edge * 0.3, 0.14, 0.6 + edge * 1.5 * r() + g.deep * 0.6, P.PUFF); else fx.put(simT, x, y, z, vx * 1.15, vy + up * 0.5, vz * 1.15, 0.4 + r() * 0.5, 0.024 + r() * 0.034, 0.02, P.CHIP); }
    // powder of the avalanche rolls in from both sides
    const near = g.state === 'crash' ? smooth(0.5, 1.4, g.over) * 3.4 : smooth(38, 6, g.gap) * 1.7; W.ea = (W.ea || 0) + near * 1.15; while (W.ea > 1) { W.ea--; const r = rnd, s = r() < 0.5 ? -1 : 1, c = g.state === 'crash', b = -9 - r() * 7 + (c ? 3 : 0), o = s * (c ? r() * 9 : 4.5 + r() * 9); const x = camS.p.x + W.f(h).x * 0 + fx0 * (b + 5.5) - fz * o, z = camS.p.z + fz * (b + 5.5) + fx0 * o; const v = g.vT * (0.95 + r() * 0.4) + (c ? 9 : 2); fx.put(simT, x, camS.p.y - 2.2 + r() * 2.4, z, fx0 * v * 1.9, (0.4 + r() * 1.8 - SLOPE * v * 0.9) * 1.5, fz * v * 1.9, 1.5 + r() * 1.3, 1.6 + r() * 1.4, 5.5 + r() * 4, P.CLOUD); }
    if (frameNo % 1 === 0 && (W.sm = (W.sm || 0) + 1) % 9 === 0) for (const e of game.course.decor) if (e.kind === 'hut' && e.d - g.d < 150 && e.d - g.d > -20) { const s = e.size, c = Math.cos(e.rq || 0), n = Math.sin(e.rq || 0), lx = -1.2 * s, lz = -1.2 * s; place(middle(e.d) + e.u + c * lx + n * lz, e.y + 5.45 * s, e.d, tmp); fx.put(simT, tmp.x, tmp.y, tmp.z - n * lx + c * lz - 0, 0.2, 0.9, 0.1, 5 + rnd() * 2, 0.35, 2.6, P.SMOKE); } }
  if (!g.air && g.state === 'run') { const d0 = g.prev.d, d1 = g.d, x0 = middle(d0) + g.prev.u, x1 = middle(d1) + g.u; trail.add(x0, -d0, x1, -d1, 0.155 + edge * 0.10, 0.9); if (edge > 0.35) { const s = side * 0.42; trail.add(x0 - fz * s * -1 * -1, -d0 + fx0 * s, x1 - fz * s * -1 * -1, -d1 + fx0 * s, 0.15, 0.6 * edge); } } else if (g.state === 'crash' && g.y - g.course.ground(g.u, g.d) < 0.25) trail.add(middle(g.prev.d) + g.prev.u, -g.prev.d, middle(g.d) + g.u, -g.d, 0.5, 0.8);
}
W.f = (h) => ({ x: Math.sin(h) });
function burst(x, y, z, o) { const r = rnd; for (const [n, k, v, up, l0, l1, s0, s1] of o) for (let i = 0; i < n; i++) { const a = r() * 6.283, q = v * (0.25 + r() * 0.75); fx.put(simT, x + (r() - 0.5) * 0.5, y + r() * 0.4, z + (r() - 0.5) * 0.5, Math.cos(a) * q + W.vx * 0.55, up * (0.3 + r()), Math.sin(a) * q + W.vz * 0.55, l0 + r() * (l1 - l0), s0 * (0.6 + r() * 0.8), s1 * (0.6 + r() * 0.8), k); } }
function effects() {
  const g = game; W.vx = Math.sin(W.head + g.psi) * g.v; W.vz = -Math.cos(W.head + g.psi) * g.v;
  for (const e of g.events) {
    sound.event(e); const at = e.d !== undefined ? place(middle(e.d) + e.u, e.y ?? g.y, e.d, tmp) : tmp.copy(heroPos), f = LV >= 7;
    if (e.n === 'letter') { if (f) burst(at.x, at.y, at.z, [[7, P.CHIP, 2.5, 2, 0.3, 0.6, 0.03, 0.02]]); W.dirtyL = true; }
    else if (e.n === 'land') { W.shake = Math.min(0.9, W.shake + e.hit * 0.045); if (f) burst(at.x, at.y, at.z, [[Math.round(6 + e.hit * 2.4), P.PUFF, 2.6, 1.4, 0.5, 1.1, 0.16, 1.1], [Math.round(e.hit * 2.2), P.CHIP, 3.5, 3, 0.3, 0.7, 0.04, 0.02]]); }
    else if (e.n === 'jump') { if (f) burst(at.x, at.y, at.z, [[9, P.PUFF, 1.6, 1.0, 0.4, 0.8, 0.12, 0.8]]); }
    else if (e.n === 'scrape' || e.n === 'knock') { const wood = e.kind !== 'rock'; W.shake = 0.8; if (f) burst(at.x, at.y + 0.6, at.z, [[wood ? 34 : 6, P.WOOD, 4.5, 4.5, 0.7, 1.4, 0.10, 0.10], [18, P.PUFF, 3, 2, 0.6, 1.2, 0.2, 1.3], [20, P.CHIP, 5, 4, 0.4, 0.9, 0.05, 0.03]]); }
    else if (e.n === 'splash') { if (f) burst(at.x, at.y + 0.2, at.z, [[70, P.DROP, 3.2, 6, 0.5, 1.1, 0.05, 0.04], [8, P.PUFF, 2, 2, 0.4, 0.8, 0.2, 0.9]]); }
    else if (e.n === 'station') { if (f && e.letters) for (let i = 0; i < Math.min(40, 8 + e.letters * 2); i++) { const s = rnd() < 0.5 ? -1 : 1; fx.put(simT, at.x + (rnd() - 0.5) * 9, at.y + 3.4 + rnd(), at.z + W.vz * 0.35, W.vx * 0.9 + s * rnd() * 3, 1.5 + rnd() * 2, W.vz * 0.95, 1.4 + rnd(), 0.16, 0.16, P.PAPER); } ui.toast(e.letters ? `${e.name}: ${e.letters} ${e.letters === 1 ? 'Brief' : 'Briefe'} zugestellt` : `Poststation ${e.name}`, e.letters ? `+${e.letters * 25}` : ''); }
    else if (e.n === 'missed') ui.toast(`Station ${e.name} verpasst`, ''); else if (e.n === 'near') ui.toast('Knapp vorbei', '+10', 1); else if (e.n === 'air') ui.toast(`${e.t.toFixed(1).replace('.', ',')} s in der Luft`, `+${e.b}`, 1);
    else if (e.n === 'crash') { W.shake = 1.4; if (f) { burst(at.x, at.y + 0.5, at.z, [[30, P.PUFF, 5, 3.2, 0.9, 2.2, 0.4, 2.6], [90, P.CHIP, 7, 5.5, 0.5, 1.3, 0.06, 0.03], [e.why === 'lawine' ? 0 : 40, P.WOOD, 5.5, 5.5, 0.8, 1.6, 0.11, 0.11], [10 + Math.min(24, g.letters), P.PAPER, 4.5, 4.2, 1.8, 3.4, 0.20, 0.20]]); } ui.hurt(); }
    else if (e.n === 'thud') { W.shake = Math.min(1, W.shake + 0.35); if (f) burst(at.x, at.y, at.z, [[16, P.PUFF, 3.2, 1.8, 0.6, 1.4, 0.3, 1.9], [14, P.CHIP, 4, 3, 0.4, 0.9, 0.05, 0.03]]); }
  }
  g.events.length = 0;
}

// ---- one step of the world ----
function tick(input) {
  simT += STEP; game.step(input); const org = Math.floor(game.d / 1024) * 1024;
  if (org !== W.org) { const n = org - W.org, dy = SLOPE * n; W.org = org; U.uOrg.value = mod(org, L); fx.shift(dy, n); rider.scarf.shift(dy, n); for (const c of [camS.p, camS.l, camS.op, camS.ol]) { c.y += dy; c.z += n; } if (W.lastHero) { W.lastHero.y += dy; W.lastHero.z += n; } prevVP.multiply(m4.makeTranslation(0, -dy, -n)); W.dirty = true; pipe.force = true; }
  chase(false); rider.solve(simT); const vel = tmp.set(Math.sin(W.head + game.psi) * game.v, game.vy * (game.air ? 1 : 0) - SLOPE * game.v, -Math.cos(W.head + game.psi) * game.v).clone(); if (game.state === 'ready') vel.set(-2.4 - Math.sin(simT * 0.9) * 0.8, 0, -1.2);
  rider.scarf.tick(rider.anchor(v3), vel, simT, STEP, back(), heroPos.y); effects(); spray(); trail.flush(renderer, game.d);
  if (game.state === 'crash') { W.flash = smooth(0.9, 1.9, game.over) * 0.86; if (game.over > 1.7 && W.state === 'run') { W.state = 'over'; finish(); } }
}

// ---- lists of things to draw ----
const qA = new T.Quaternion(), qB = new T.Quaternion(), qC = new T.Quaternion(), AX = new T.Vector3(1, 0, 0), AY = new T.Vector3(0, 1, 0), AZ = new T.Vector3(0, 0, 1);
function lists(t) {
  const C = game.course, hd = game.d, dirty = W.dirty || W.ver !== C.version || Math.abs(hd - (W.ld ?? -99)) > 12; const set = LV === 0 ? PB : B, off = LV === 0 ? B : PB;
  if (dirty) {
    W.ver = C.version; W.ld = hd; for (const k in off) off[k].show(false); for (const k in set) set[k].reset(); W.extra = [];
    const put = (n, e, q, s, tint, a) => { const p = place(middle(e.d) + e.u, e.y, e.d, tmp); set[n].put(p.x, p.y, p.z, s, q, tint, a); };
    for (const e of C.items) { if (e.gone || e.d < hd - 24 || e.d > hd + 430) continue; const trk = -Math.atan(middleSlope(e.d));
      if (e.kind === 'tree') { W.extra.push({ x: middle(e.d) + e.u, d: e.d, y: e.y - 0.12, size: e.size, rot: e.rot, tint: e.tint }); if (LV === 0) put('tree', e, qA.setFromAxisAngle(AY, e.rot), e.size, 1, 0); }
      else if (e.kind === 'rock') { qA.setFromAxisAngle(AY, e.rot).multiply(qB.setFromAxisAngle(AX, e.tilt)); if (LV === 0) put('rock', e, qA, e.size, 1, 0); else put((e.d - hd > 62 ? 'rockL' : 'rock') + e.v, { ...e, y: e.y + e.size * 0.22 }, qA, e.size * 1.06, 1, 0.56 + (e.id % 9) * 0.012); }
      else if (e.kind === 'fence' || e.kind === 'log') { qA.setFromAxisAngle(AY, trk).multiply(qB.setFromAxisAngle(AZ, Math.atan(e.slope || 0))).multiply(qC.setFromAxisAngle(AX, -Math.atan(SLOPE) * (e.kind === 'log' ? 1 : 0.35))); put(e.kind, e, qA, 1, 1, 0.75); } }
    for (const e of C.decor) { if (e.d < hd - 60 || e.d > hd + 460) continue; const trk = -Math.atan(middleSlope(e.d)); if (e.kind === 'hut') { e.rq = trk + e.rot; put('hut', e, qA.setFromAxisAngle(AY, e.rq), e.size, 1, 0.55); } else if (e.kind === 'station' || e.kind === 'barn') put(e.kind, e, qA.setFromAxisAngle(AY, trk), 1, 1, 0.55); else if (e.rock) { qA.setFromAxisAngle(AY, e.rot).multiply(qB.setFromAxisAngle(AX, e.tilt)); put(LV === 0 ? 'rock' : e.d - hd > 62 ? 'rockL' + e.kind.slice(4) : e.kind, e, qA, e.size, 1, 0.66); } else put(e.kind, e, qA.setFromAxisAngle(AY, trk + e.rot), 1, 1, 0.8); }
    if (LV === 0) { const T0 = land.trees, wd = Math.floor(hd / L) * L; for (let k = 0; k < T0.length; k += 6) for (const w of [wd, wd + L]) { const d = T0[k + 1] + w; if (d > hd - 20 && d < hd + 330 && Math.abs(T0[k] - middle(d)) < 95) { const p = place(T0[k], T0[k + 2], d, tmp); set.tree.put(p.x, p.y, p.z, T0[k + 3], qA.setFromAxisAngle(AY, T0[k + 4]), 1, 0); } } }
    for (const k in set) if (k !== 'letter') set[k].done();
  }
  const LB = set.letter; LB.reset(); off.letter.show(false); for (const e of C.letters) { if (e.got || e.d < hd - 8 || e.d > hd + 260) continue; const p = place(middle(e.d) + e.u, e.y + Math.sin(t * 2.6 + e.k * 0.6) * 0.07, e.d, tmp); qA.setFromAxisAngle(AY, -Math.atan(middleSlope(e.d)) + Math.sin(t * 1.9 + e.k * 0.7) * 0.75).multiply(qB.setFromAxisAngle(AX, 0.12 + Math.sin(t * 2.3 + e.k) * 0.08)); LB.put(p.x, p.y, p.z, 1.3, qA, 1, 0); } LB.done();
  return dirty;
}

// ---- the picture ----
function draw(k) {
  frameNo++; U.uFr.value = frameNo % 64; const t = simT - STEP * (1 - k); U.uTime.value = t; heroMatrix(game, k); rider.solve(t); rider.scarf.draw(k); U.uHero.value.copy(heroPos);
  const c = camS, p = v3.copy(c.op).lerp(c.p, k).clone(), l = new T.Vector3().copy(c.ol).lerp(c.l, k); let roll = lerp(c.oroll, c.roll, k), fov = lerp(c.ofov, c.fov, k);
  menuCam(W.menuT ?? t); const mb = W.blend; if (mb > 0) { const e = mb * mb * (3 - 2 * mb); p.lerp(menuP, e); l.lerp(menuL, e); fov = lerp(fov, lerp(42, 50, framing().tall), e); roll *= 1 - e; }
  if (LV >= 8 && !calm && mb < 0.5) { const s = W.shake * W.shake, v = clamp((game.v - 14) / 20, 0, 1) * 0.0035 + smooth(40, 8, game.gap) * 0.010 * (game.state === 'run' ? 1 : 0); const n = (a, f) => Math.sin(t * f + a) * 0.6 + Math.sin(t * f * 1.73 + a * 2.1) * 0.4; p.x += n(1, 31) * (s * 0.09 + v); p.y += n(4, 37) * (s * 0.11 + v); l.y += n(7, 29) * (s * 0.10 + v * 2); roll += n(9, 23) * s * 0.02; }
  // never below the snow
  const cd = -p.z + W.org, gy = land.height(p.x, cd) - SLOPE * (cd - W.org) + 0.55; if (p.y < gy) p.y = gy;
  cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(l); cam.rotateZ(roll); if (Math.abs(cam.fov - fov) > 1e-3 || W.aspect !== cam.aspect) { cam.fov = fov; W.aspect = cam.aspect; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); U.uCam.value.copy(p);
  m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(m4);
  const dirty = lists(t); ground.select(p, W.org, frustum, LV); forest.update(p, W.org, frustum, heroPos, LV, W.extra, dirty); W.dirty = false;
  pipe.shared.uBaseY.value = heroPos.y + SLOPE * 0 ; const ah = new T.Vector3(Math.sin(W.head), -SLOPE, -Math.cos(W.head)); if (mb > 0.5) ah.set(0, 0, 0);
  renderer.info.reset(); pipe.shadows(U.uSun.value, heroPos, ah, LV); pipe.force = false;
  if (!W.hasPrev) { prevVP.copy(m4); W.hasPrev = true; }
  pipe.render(cam, LV, { prev: prevVP, frame: frameNo, expo: EXPO[LV], bloom: 0.060, bloomAt: 3.4, blur: (calm ? 0 : 1) * (W.blurK ?? 1), flash: W.flash, particles: LV >= 7 ? (r, rt) => fx.draw(r, cam, rt, frameNo, LV >= 8 && !calm && W.state !== 'menu' ? tmp.set(Math.sin(W.head) * game.v, -SLOPE * game.v, -Math.cos(W.head) * game.v) : tmp.set(0, 0, 0)) : null });
  prevVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
}
const EXPO = [1, 1, 1, 0.66, 0.78, 0.78, 0.78, 0.78, 0.78, 0.78];

// ---- size and speed ----
const perf = { sum: 0, n: 0, bad: 0, good: 0, scale: 1, fps: 60, goal: 1 / 60, fast: 0, seen: 0, cap30: false, wait: 30, since: 99 };
function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, px = Math.min(TEST?.dpr ?? devicePixelRatio, 3), even = (x) => Math.round(x / 2) * 2;
  let s = Math.min(px, Math.sqrt(Q.pixels / (w * h)) * perf.scale); if (TEST && !TEST.auto) s = TEST.inner ?? px; const iw = even(w * s), ih = even(h * s), W2 = Q.native ? even(w * px) : iw, H2 = Q.native ? even(h * px) : ih;
  const full = Q.native && s > px * 0.985; renderer.setSize(W2, H2, false); pipe.size(full ? W2 : iw, full ? H2 : ih, W2, H2); perf.px = [full ? W2 : iw, full ? H2 : ih]; cam.aspect = w / h; cam.updateProjectionMatrix(); W.hasPrev = false; }

// Behind the loading picture the game draws a dense piece of forest a few times, waits until the graphics
// chip is done, and from two sizes works out how many pixels fit into one picture of the display.
async function measure() {
  if (!Q.native || (TEST && !TEST.auto)) return; ui.load(0.99, 4); await breathe(); const gl = renderer.getContext(), one = new Uint8Array(4), w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, px = Math.min(TEST?.dpr ?? devicePixelRatio, 3), all = w * h * px * px;
  const done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one), time = async (n) => { resize(); draw(1); draw(1); done(); await breathe(); const t = performance.now(); for (let i = 0; i < n; i++) { simT += STEP; draw(1); } done(); return (performance.now() - t) / n; };
  game.d = 640; game.y = land.run(0, 640); game.course.next = 9; game.course.extend(1100); game.prev = game.snap(); W.dirty = true; chase(true);
  const budget = perf.goal * 1000 * 0.72, fit = async () => { Q.pixels = all * 0.40; const a = await time(4); Q.pixels = all; const b = await time(4); if (b <= budget) return [all, a, b]; const k = Math.max(1e-9, (b - a) / (all * 0.60)); return [(budget - (a - k * all * 0.40)) / k, a, b]; };
  let [p, a, b] = await fit(); if (p < all * 0.42) { // not a chip of this class: fewer trees and fog steps, then measure again
    Object.assign(Q, { treeNear: 42, treeMid: 140, treeFar: 1900 }); pipe.vol.uniforms.uVolN.value = 9; pipe.comp.uniforms.uSsr.value.set(26, 1.2); [p, a, b] = await fit(); }
  Q.pixels = clamp(p, 0.75e6, all); perf.told = [a, b]; perf.scale = 1; resize(); prepare(TEST?.seed ?? 7); draw(1); mark(`measured ${a.toFixed(1)} / ${b.toFixed(1)} ms, ${Math.round(Q.pixels / 1000)} k pixels`); }

let lastW = 0, lastH = 0;
// Holds the picture rate: first the number of pixels, then fog steps and trees. After a warm phase it goes back up.
export function pace(avg) {
  const slow = avg > perf.goal * 1.15; perf.since++; if (!slow) { perf.bad = Math.max(0, perf.bad - 0.34); if (perf.scale < 1 && ++perf.good >= perf.wait) { perf.good = 0; perf.since = 0; perf.scale = Math.min(1, perf.scale / 0.92); return 'up'; } return ''; }
  perf.good = 0; if (++perf.bad < 2) return ''; perf.bad = 0; const low = Q.native ? 0.70 : 0.62;
  if (perf.since < 8) perf.wait = Math.min(300, perf.wait * 3); // the last step up was one too many: wait longer before the next
  if (perf.scale > low) { perf.scale = Math.max(low, perf.scale * 0.90); return 'down'; }
  if (perf.goal < 1 / 90) { perf.goal = 1 / 60; perf.scale = 1; return 'sixty'; }                                        // 120 is too much here: 60 in full sharpness
  if (!perf.cap30 && Math.abs(avg - 1 / 30) < 0.0012) { perf.cap30 = true; perf.goal = 1 / 30; perf.scale = 1; return 'thirty'; } // energy saving mode of the phone
  if (pipe.vol.uniforms.uVolN.value > 6) { pipe.vol.uniforms.uVolN.value -= 3; return 'fog'; } if (Q.treeFar > 900) { Q.treeFar *= 0.75; Q.treeNear *= 0.85; Q.treeMid *= 0.85; W.dirty = true; return 'trees'; } return ''; }
function watch(dt) {
  if (canvas.clientWidth !== lastW || canvas.clientHeight !== lastH) { lastW = canvas.clientWidth; lastH = canvas.clientHeight; resize(); if (game.state === 'ready') chase(true); }
  if (dt > 0.25) return; if (perf.seen < 90) { perf.seen++; if (dt < 0.0105) perf.fast++; if (perf.seen === 90 && perf.fast > 45) perf.goal = 1 / 120; } // display runs at 120
  perf.sum += dt; if (++perf.n < 40) return; const avg = perf.sum / perf.n; perf.sum = perf.n = 0; perf.fps = 1 / avg; ui.fps(perf.fps, perf.px);
  if (W.bench) return; const r = pace(avg); if (['up', 'down', 'sixty', 'thirty'].includes(r)) resize(); }

// ---- loop ----
function loop(now) {
  requestAnimationFrame(loop); let dt = (now - W.last) / 1000; W.last = now; watch(dt); if (W.state === 'pause') { return; } dt = Math.min(dt, 0.1); if (Math.abs(dt - STEP) < 0.0032) dt = STEP;
  if (W.blend !== undefined) W.blend = W.state === 'menu' ? Math.min(1, W.blend + dt * 3) : Math.max(0, W.blend - dt * 0.95);
  W.acc += dt; let n = 0; while (W.acc >= STEP - 1e-6 && n++ < 5) { W.acc -= STEP; tick(W.state === 'run' ? input() : { steer: 0 }); } if (n >= 5) W.acc = 0; W.menuT = W.state === 'menu' ? simT : (W.menuT ?? simT);
  W.blurK = clamp(STEP / Math.max(dt, 0.004), 0.5, 2); draw(clamp(W.acc / STEP, 0, 1)); ui.hud(game, W.state); sound.frame(game, W.state === 'run' && game.state === 'run');
}

// ---- input: drag to steer, tap or flick up to jump; arrow keys and space ----
const keys = {}, touch = { id: null, x0: 0, y0: 0, x: 0, t0: 0, s: 0, up: false };
function input() { const k = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0); const s = k !== 0 ? k : touch.s, j = W.jump; W.jump = false; if (W.auto) return autopilot(game); return { steer: s, jump: j }; }
const stage = document.getElementById('stage');
stage.addEventListener('pointerdown', (e) => { if (W.state !== 'run') return; if (touch.id === null) { Object.assign(touch, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, t0: e.timeStamp, moved: 0, up: false }); } else W.jump = true; try { stage.setPointerCapture(e.pointerId); } catch {} });
stage.addEventListener('pointermove', (e) => { if (e.pointerId !== touch.id) return; const R = clamp(innerWidth * 0.16, 44, 90); touch.moved = Math.max(touch.moved, Math.hypot(e.clientX - touch.x0, e.clientY - touch.y0)); let dx = e.clientX - touch.x0; if (dx > R) { touch.x0 = e.clientX - R; dx = R; } else if (dx < -R) { touch.x0 = e.clientX + R; dx = -R; } touch.s = Math.sign(dx) * Math.pow(Math.min(1, Math.abs(dx) / R), 1.15); if (!touch.up && touch.y0 - e.clientY > 42 && Math.abs(e.clientY - touch.y0) > Math.abs(dx) * 1.1) { touch.up = true; W.jump = true; touch.y0 = e.clientY; } else if (e.clientY > touch.y0) { touch.y0 = e.clientY; touch.up = false; } });
stage.addEventListener('touchstart', (e) => { if (W.state === 'run' && e.cancelable) e.preventDefault(); }, { passive: false }); // keeps Safari's back swipe and magnifier out of the ride
const lift = (e) => { if (e.pointerId !== touch.id) return; if (e.type === 'pointerup' && e.timeStamp - touch.t0 < 300 && touch.moved < 14) W.jump = true; touch.id = null; touch.s = 0; };
stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);
addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (e.repeat) return; keys[e.code] = true; if (/^Digit\d$|^Numpad\d$/.test(e.code)) { act.level(+e.code.slice(-1)); return; }
  if (W.state === 'run') { if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') W.jump = true; if (e.code === 'KeyP' || e.code === 'Escape') act.pause(); } else if ((e.code === 'Space' || e.code === 'Enter') && document.activeElement?.tagName !== 'BUTTON') { if (W.state === 'menu') act.start(); else if (W.state === 'over') act.again(); else if (W.state === 'pause') act.resume(); } else if (W.state === 'pause' && (e.code === 'KeyP' || e.code === 'Escape')) act.resume(); if (e.code === 'KeyM') act.mute(); });
addEventListener('keyup', (e) => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (W.state === 'run') act.pause(); sound.pause(true); } else sound.pause(false); });

let runs = 0;
const act = {
  start() { sound.start(); W.state = 'run'; game.start(); ui.show('run'); ui.hint(); },
  again() { sound.start(); prepare(100 + ((Date.now() / 1000) | 0) % 9000 + runs++); W.blend = 0; W.menuT = 0; W.state = 'run'; game.start(); ui.show('run'); },
  home() { prepare(7); W.state = 'menu'; ui.show('menu'); }, pause() { if (W.state !== 'run') return; W.state = 'pause'; ui.show('pause'); sound.frame({ v: 0, st: 0, ice: 0, deep: 0, gap: 82, air: true, state: '' }, false); }, resume() { sound.start(); W.state = 'run'; W.acc = 0; W.last = performance.now(); ui.show('run'); },
  level(l) { if (!sky) return; setLevel(l); W.hasPrev = false; ui.toast(`Level ${l}: ${LEVELS[l]}`, '', 2); if (W.state === 'pause') draw(1); }, mute() { ui.saved.mute = !ui.saved.mute; sound.mute(ui.saved.mute); ui.sound(ui.saved.mute); ui.save(); }, coat(i) { if (ui.saved.total < COLOURS[i].need) return; ui.saved.coat = i; rider.colour(i); ui.save(); ui.coats(COLOURS); },
  async bench() { // picture rate at every LEVEL, measured on this device
    const keep = LV, st = W.state, out = []; W.bench = true; for (let l = 0; l <= 9; l++) { setLevel(l); ui.benchRow(l, null); for (let i = 0; i < 6; i++) { draw(1); await new Promise(requestAnimationFrame); } let t = performance.now(), n = 0; while (performance.now() - t < 900) { simT += STEP; draw(1); renderer.getContext().finish(); n++; await new Promise(requestAnimationFrame); } const f = (n * 1000) / (performance.now() - t); out.push(f); ui.benchRow(l, f); } setLevel(keep); draw(1); W.bench = false; W.last = performance.now(); return out; },
};
function finish() { const s = game.score, best = s > ui.saved.best; if (best) ui.saved.best = s; ui.saved.far = Math.max(ui.saved.far, Math.floor(game.dist)); ui.saved.total += game.delivered; ui.save(); ui.result(game, best, COLOURS); }
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); W.state = 'pause'; ui.show('load'); ui.fail(1); });
ui.bind(act, COLOURS); sound.mute(ui.saved.mute);

// ---- for the screenshot script ----
if (TEST) window.__lp = {
  T, U, W, Q, get game() { return game; }, scene, cam, camS, get land() { return land; }, setLevel, draw, tick, prepare, resize, get fx() { return fx; }, get rider() { return rider; }, get forest() { return forest; }, get ground() { return ground; }, get pipe() { return pipe; }, get sky() { return sky; }, renderer, sunDir, get parts() { return parts; }, perf, pace, measure, pro, wide,
  // tries another sun: used to choose the direction from small test pictures
  sun(az, el) { const q = sunDir(az, el); U.uSun.value.set(q.x, q.y, -q.d); land.castShadow(q); land.forestShade(q); const half = (a) => { const h = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) h[i] = T.DataUtils.toHalfFloat(a[i]); return h; }; const oldB = U.uMtnB.value, oldF = U.uForest.value; ground.shade(half, (d, w, h, f, t, o = {}) => { const x = new T.DataTexture(d, w, h, f, t); x.wrapT = T.RepeatWrapping; x.minFilter = x.magFilter = T.LinearFilter; if (o.mip) { x.generateMipmaps = true; x.minFilter = T.LinearMipmapLinearFilter; } x.needsUpdate = true; return x; }); oldB.dispose(); oldF.dispose(); sky.mode = -1; sky.done = false; setLevel(LV); pipe.force = true; }, ui, autopilot, finish, menuCam,
  // plays the recorded run up to t seconds: her own line, one hard turn, jumps, and at the end one hit
  play(t, o = {}) { prepare(o.seed ?? 7); W.blend = 0; W.menuT = 0; W.state = 'run'; game.start(); if (o.at) { game.d = o.at; game.y = land.run(0, o.at); game.u = 0; game.course.next = Math.max(0, Math.floor(o.at / 64) - 1); game.course.items = []; game.course.letters = []; game.course.decor = []; game.course.extend(o.at + 460); game.v = o.v ?? 24; game.gLast = undefined; chase(true); } const n = Math.round(t / STEP); for (let i = 0; i < n; i++) { let c = autopilot(game); const s = i * STEP; if (o.turn && s > o.turn[0] && s < o.turn[1]) c = { steer: o.turn[2], jump: false }; if (o.jump && Math.abs(s - o.jump) < STEP / 2) c.jump = true; if (o.hit && s > o.hit) { const e = game.course.items.filter((q) => (q.kind === 'rock' || q.kind === 'tree') && q.d > game.d + 2).sort((a, b) => a.d - b.d)[0]; if (e) c = { steer: clamp((e.u - game.u) * 0.9 - game.psi * 0.8, -1, 1), jump: false }; } tick(c); if (i > n - 4) { W.last = 0; } } draw(1); draw(1); return { d: game.d, u: game.u, v: game.v, state: game.state }; },
};
boot().then(() => { window.__ready = true; }).catch((e) => { console.error(e); window.__error = String(e && e.stack || e); ui.fail(e); });
