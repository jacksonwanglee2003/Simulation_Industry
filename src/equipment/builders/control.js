// 3D models of the Control Systems library (round 9): PLCs (compact or modular, with I/O modules on a DIN rail) and
// industrial PCs (box, panel PC / HMI, 19-inch rack, DIN rail). Library models with real sizes: nothing moves and
// they do not change the simulation (src/simulation/control.js reports their I/O and GigE ports against the line).
//
// Origin at the bottom centre, front (displays, LEDs, ports) towards −Y; a DIN rail runs along X behind the modules.
// Low GPU: shared M() materials, boxes and 8-segment dots, details as deco() and instanced meshes (LEDs, covers, fins,
// ports: one draw call each, coloured per instance), ≤ 10 meshes a PLC, ≤ 12 an IPC. The pickable meshes come first
// in a fixed order for each kind; the PLC's I/O modules (present only when it has some) are one mesh and come last.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C, M, box, dbox, deco, geo } from '../parts.js';

// a parameter as a number, its default when missing or not a number (an item of an older file, a kind switched)
const num = (v, d) => { const x = typeof v === 'string' && v.trim() === '' ? NaN : +v; return Number.isFinite(x) ? x : d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// a count field drawn: a whole number from 0 to max
const cnt = (v, max) => clamp(Math.round(num(v, 0)), 0, max);
const own = m => { m.userData.own = 1; return m; };
// LED and screen tile colours (per instance of one white instanced mesh)
const LED = { green: '#35d05a', amber: '#ffb020', red: '#ff4a3d', off: '#3a3f45' };
const WHITE = () => M('#ffffff', { roughness: 0.45, metalness: 0 });

// Several boxes of one material as one instanced deco mesh: each [sx, sy, sz, x, y, z] with an optional colour per
// box (cols, multiplied with the material's colour: use WHITE() for flat colours).
function boxes(g, list, mat, cols) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo('box1', () => new THREE.BoxGeometry(1, 1, 1)), mat, list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  list.forEach((b, i) => { s.set(Math.max(b[0], 0.1), Math.max(b[1], 0.1), Math.max(b[2], 0.1)); p.set(b[3], b[4], b[5]); im.setMatrixAt(i, m4.compose(p, q, s)); if (cols) im.setColorAt(i, c.set(cols[i])); });
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  deco(im); g.add(im); return im;
}
// Small round dots facing −Y (LEDs) as one instanced deco mesh: each [x, y, z], radius r, a colour each.
function dots(g, pts, r, cols) {
  if (!pts.length) return null;
  const im = new THREE.InstancedMesh(geo('dotY8', () => { const d = new THREE.CircleGeometry(1, 8); d.rotateX(Math.PI / 2); return d; }), M('#ffffff', { roughness: 0.3, metalness: 0, emissive: '#202020' }), pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(r, 1, r), p = new THREE.Vector3(), c = new THREE.Color();
  pts.forEach((a, i) => { p.set(a[0], a[1], a[2]); im.setMatrixAt(i, m4.compose(p, q, s)); im.setColorAt(i, c.set(cols[i])); });
  im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  deco(im); g.add(im); return im;
}
// A DIN rail (TS 35 × 7.5) along X behind a station of length len, its back face at y = back: zinc-plated steel.
function rail(g, len, back, za) {
  return own(box(g, len + 40, 7.5, 35, 0, back + 3.75, za, M(C.zinc, 'galv')));
}

// ---------------------------------------------------------------- PLC
// The station (mm): what is drawn along the rail, left to right: power supply (psu: 1.5 × module width), CPU, then
// the DI, DQ, AI, AQ, high-speed counter and communication modules (module width each, at most 40 drawn).
export const PLC_MAX_MODULES = 40;
export function plcStation(p) {
  const cw = Math.max(20, num(p.cw, 110)), H = Math.max(40, num(p.H, 100)), Dp = Math.max(30, num(p.Dp, 75)), mw = Math.max(10, num(p.mw, 45));
  const kinds = [['DI', cnt(p.nDI, 16)], ['DQ', cnt(p.nDQ, 16)], ['AI', cnt(p.nAI, 16)], ['AQ', cnt(p.nAQ, 16)], ['HS', cnt(p.nHS, 8)], ['CM', cnt(p.nCM, 8)]];
  const mods = [];
  for (const [k, n] of kinds) for (let i = 0; i < n && mods.length < PLC_MAX_MODULES; i++) mods.push(k);
  const psu = +p.psu === 1 ? 1.5 * mw : 0, Ls = psu + cw + mods.length * mw;
  return { cw, H, Dp, mw, psu, mods, Ls, x0: -Ls / 2 };
}
export function buildPlc(it) {
  const p = it.p, g = new THREE.Group(), s = plcStation(p), { cw, H, Dp, mw, psu, mods, Ls, x0 } = s;
  const modular = p.kind === 'modular', body = M(it.color, { roughness: 0.55, metalness: 0.1 });
  const dark = M(C.black, 'black'), label = M(C.label, 'paint'), fy = -Dp / 2; // the front face
  const cx = x0 + psu + cw / 2; // the CPU's centre
  // 1 the DIN rail, 2 the CPU (a hair narrower than its slot, so neighbours read as separate housings)
  rail(g, Ls, Dp / 2, H / 2);
  own(box(g, cw - 0.8, Dp, H, cx, 0, H / 2, body));
  const leds = [], cols = [];
  if (!modular) {
    // compact CPU (S7-1200 / FX5U look): terminal strips along the top and bottom of the front, a status LED column,
    // an I/O LED row per strip (one LED per built-in input / output, up to 24 each), the label, the Ethernet port
    boxes(g, [[cw * 0.9, 4, H * 0.16, cx, fy - 2, H * 0.86], [cw * 0.9, 4, H * 0.16, cx, fy - 2, H * 0.14]], dark);
    dbox(g, cw * 0.42, 0.8, H * 0.2, cx + cw * 0.12, fy - 0.4, H * 0.5, label);
    dbox(g, Math.min(16, cw * 0.15), 3, 13, cx - cw * 0.3, fy - 1.5, H * 0.32, M('#14171a', 'black'));
    for (const [z, c] of [[0.62, LED.green], [0.55, LED.amber], [0.48, LED.off]]) { leds.push([cx - cw * 0.42, fy - 0.15, H * z]); cols.push(c); }
    const row = (n, z, c) => { n = Math.min(24, cnt(n, 256)); for (let i = 0; i < n; i++) { leds.push([cx - cw * 0.4 + (i + 0.5) * cw * 0.8 / Math.max(n, 12), fy - 0.15, z]); cols.push(c); } };
    row(num(p.di, 0) + num(p.ai, 0), H * 0.72, LED.green); row(num(p.dq, 0) + num(p.aq, 0), H * 0.28, LED.amber);
  } else {
    // modular CPU (S7-1500 look): a small display and a front door, the status LEDs over the display
    dbox(g, cw * 0.8, 2, H * 0.18, cx, fy - 1, H * 0.78, M('#0d1117', { roughness: 0.15, metalness: 0.1 }));
    dbox(g, cw * 0.92, 3, H * 0.55, cx, fy - 1.5, H * 0.36, M('#22262b', 'black'));
    [LED.green, LED.amber, LED.off].forEach((c, i) => { leds.push([cx + (i - 1) * cw * 0.22, fy - 0.15, H * 0.93]); cols.push(c); });
  }
  // the modules (and the power supply): their front covers, an LED each (communication modules amber)
  const slots = [];
  if (psu) slots.push([x0, psu, 'PS']);
  mods.forEach((k, i) => slots.push([x0 + psu + cw + i * mw, mw, k]));
  boxes(g, slots.map(([x, w]) => [w * 0.84, 3, H * 0.62, x + w / 2, fy - 1.5, H * 0.45]), M('#4a5057', { roughness: 0.6, metalness: 0.05 }));
  for (const [x, w, k] of slots) { leds.push([x + w / 2, fy - 0.15, H * 0.86]); cols.push(k === 'CM' ? LED.amber : LED.green); }
  dots(g, leds, Math.max(0.8, Math.min(1.6, cw * 0.012, H * 0.012)), cols);
  // last (only with modules or a power supply): the module housings as one mesh, their sizes in the geometry
  if (slots.length) {
    const gm = geo(`plcM:${slots.map(([x, w]) => `${+x.toFixed(3)}/${+w.toFixed(3)}`).join(',')}:${Dp}:${H}`, () => mergeGeometries(slots.map(([x, w]) => new THREE.BoxGeometry(Math.max(0.1, w - 0.8), Dp, H).translate(x + w / 2, 0, H / 2))));
    const m = new THREE.Mesh(gm, body); m.castShadow = m.receiveShadow = true; g.add(own(m));
  }
  return { g, mounts: {}, mov: {} };
}

// ---------------------------------------------------------------- Industrial PC
// Sizes (mm, X × Y × Z): box classes; panel PCs by screen size (bezel W × D × H); 19-inch rack (430 wide, 482.6
// over the ears, 44.45 per height unit); DIN-rail PC.
export const IPC_BOX = { S: [140, 110, 50], M: [210, 150, 70], L: [240, 260, 120] };
export const PANEL = { 7: [212, 50, 156], 10.1: [272, 55, 192], 12.1: [316, 60, 245], 15.6: [410, 60, 275], 18.5: [482, 65, 305], 21.5: [540, 65, 345] };
const SCR = [7, 10.1, 12.1, 15.6, 18.5, 21.5];
export const IPC_DIN = [142, 92, 100];
const nearOf = (list, v) => { v = num(v, list[0]); return list.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a); };
// The size an IPC is drawn at (X × Y × Z, mm), and its kind as drawn (an unknown kind is a box IPC).
export function ipcSize(p) {
  const kind = ['box', 'panel', 'rack', 'din'].includes(p.kind) ? p.kind : 'box';
  if (kind === 'panel') return { kind, size: PANEL[nearOf(SCR, p.scr)] };
  if (kind === 'rack') return { kind, size: [482.6, 450, 44.45 * nearOf([1, 2, 4], p.U)] };
  if (kind === 'din') return { kind, size: IPC_DIN };
  return { kind, size: IPC_BOX[IPC_BOX[p.cls] ? p.cls : 'M'] };
}
// GigE / LAN ports on a face: n RJ45 sockets (15.5 × 13 mm, 19 mm apart, closer when the row would pass avail) in
// a row centred at (x, z), standing out of the face at y towards −Y
function ports(n, x, y, z, avail) {
  const pitch = Math.min(19, avail / Math.max(n, 1)), w = Math.min(15.5, pitch * 0.82);
  return Array.from({ length: n }, (_, i) => [w, 3, Math.min(13, w * 0.85), x + (i - (n - 1) / 2) * pitch, y - 1.5, z]);
}
export function buildIpc(it) {
  const p = it.p, g = new THREE.Group(), { kind, size: [X, Y, Z] } = ipcSize(p), lan = cnt(p.lan, 16);
  const body = M(it.color, { roughness: 0.5, metalness: 0.35 }), dark = M('#14171a', 'black'), fy = -Y / 2;
  if (kind === 'box') {
    // fanless box: body, cooling fins on top (across Y), the LAN ports and a power LED on the front; an expansion box
    // (class L) has a second row of slot covers for its GPU
    const zb = Z * 0.82, nf = Math.max(3, Math.round(X / 9));
    own(box(g, X, Y, zb, 0, 0, zb / 2, body));
    boxes(g, Array.from({ length: nf }, (_, i) => [Math.min(3, X / nf * 0.45), Y * 0.94, Z - zb, -X / 2 + (i + 0.5) * X / nf, 0, zb + (Z - zb) / 2]), body);
    boxes(g, ports(lan, -X * 0.08, fy, zb * 0.45, X * 0.75), dark);
    if (p.cls === 'L') dbox(g, X * 0.8, 2, zb * 0.22, 0, Y / 2 + 1, zb * 0.7, dark);
    dots(g, [[X * 0.42, fy - 0.1, zb * 0.75]], 2, [LED.green]);
  } else if (kind === 'panel') {
    // panel PC / HMI: the bezel standing on its bottom edge, the screen on the front (16:9; 12.1": 4:3), six flat UI
    // tiles on it, the VESA mount and the ports at the back
    const scr = nearOf(SCR, p.scr), d = scr * 25.4, w = d * (scr === 12.1 ? 0.8 : 0.8716), h = d * (scr === 12.1 ? 0.6 : 0.4903);
    own(box(g, X, Y, Z, 0, 0, Z / 2, body));
    own(box(g, w, 1, h, 0, fy - 0.5, Z / 2, M('#0d1117', { roughness: 0.12, metalness: 0.2 })));
    const tw = w * 0.27, th = h * 0.34, tiles = [];
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) tiles.push([tw, 0.6, th, (c - 1) * w * 0.31, fy - 1.3, Z / 2 + (0.5 - r) * h * 0.42]);
    boxes(g, tiles, WHITE(), ['#2f80ed', '#35b05a', '#e8a33a', '#5a6573', '#d0473d', '#3aa3b8']);
    dbox(g, Math.min(100, X * 0.4), 12, Math.min(100, Z * 0.5), 0, Y / 2 + 6, Z / 2, M(C.dark, 'black'));
    boxes(g, ports(lan, 0, Y / 2 + 3, Z * 0.12, X * 0.8), dark);
  } else if (kind === 'rack') {
    // 19-inch rack PC: the 430 mm body and the two mounting ears (482.6 mm over them), handles, front vents, ports
    const bw = 430, ew = (X - bw) / 2;
    own(box(g, bw, Y, Z, 0, 0, Z / 2, body));
    for (const sx of [-1, 1]) own(box(g, ew, 3, Z, sx * (bw / 2 + ew / 2), fy + 1.5, Z / 2, body));
    boxes(g, [-1, 1].map(sx => [10, 14, Z * 0.7, sx * (bw / 2 - 14), fy - 7, Z / 2]), M(C.steel, 'steel'));
    const nv = Math.round(Z / 11);
    boxes(g, Array.from({ length: Math.max(1, nv) }, (_, i) => [bw * 0.45, 1, Math.min(5, Z * 0.12), -bw * 0.12, fy - 0.5, (i + 0.5) * Z / Math.max(1, nv)]), dark);
    boxes(g, ports(lan, bw * 0.3, fy, Math.min(Z * 0.5, 22), bw * 0.35), M('#2a2e33', 'black'));
    dots(g, [[bw * 0.43, fy - 0.1, Z * 0.7]], 2, [LED.green]);
  } else {
    // DIN-rail PC: on a rail like the PLC's, cooling fins on top, the label, ports and LEDs on the front
    rail(g, X, Y / 2, Z / 2);
    own(box(g, X - 0.8, Y, Z, 0, 0, Z / 2, body));
    boxes(g, Array.from({ length: 8 }, (_, i) => [X * 0.9, 2, 4, 0, -Y * 0.4 + i * Y * 0.8 / 7, Z + 2]), body);
    dbox(g, X * 0.5, 0.8, Z * 0.18, X * 0.18, fy - 0.4, Z * 0.82, M(C.label, 'paint'));
    boxes(g, ports(lan, -X * 0.12, fy, Z * 0.3, X * 0.7), dark);
    dots(g, [0, 1, 2, 3].map(i => [-X * 0.38 + i * 7, fy - 0.1, Z * 0.82]), 1.4, [LED.green, LED.green, LED.amber, LED.off]);
  }
  return { g, mounts: {}, mov: {} };
}
