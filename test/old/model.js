// Component types, 3D building and the motion simulation. Units: mm, s, deg. Z is up.
import * as THREE from 'three';
import { linearPos, rotaryAngle } from './kin.js';

export const D2R = Math.PI / 180;
const V3 = THREE.Vector3;

// ---------- type definitions ----------
const F = (k, l, u, o = {}) => ({ k, l, u, ...o });
const SEL = (k, l, opts, o = {}) => ({ k, l, opts, ...o });

export const TYPES = {
  conveyor: {
    label: 'Conveyor', cat: 'Motion', color: '#9aa4ae', mount: 'belt', mountLabel: 'Belt surface',
    sub: 'Carries products, with a built-in feeder',
    p: { L: 1500, W: 300, H: 750, run: 1, v: 150, dir: 1, end: 'stop', feed: 0, fShape: 'box', fL: 120, fW: 100, fH: 80, fColor: '#e8833a' },
    size: [F('L', 'Length', 'mm', { min: 200 }), F('W', 'Belt width', 'mm', { min: 50 }), F('H', 'Belt height', 'mm', { min: 50 })],
    motion: [
      SEL('run', 'State', [[1, 'Running'], [0, 'Stopped']], { num: 1 }),
      F('v', 'Belt speed', 'mm/s', { min: 0 }),
      SEL('dir', 'Direction', [[1, 'Forward (+X)'], [-1, 'Reverse (−X)']], { num: 1 }),
      SEL('end', 'At the end of the belt', [['stop', 'Stop and accumulate'], ['loop', 'Return to the start'], ['remove', 'Remove from the system']]),
    ],
    feed: [
      F('feed', 'Feed one product every', 's', { min: 0, hint: '0 = off' }),
      SEL('fShape', 'Product shape', [['box', 'Box'], ['cyl', 'Cylinder']], { show: p => p.feed > 0 }),
      F('fL', 'Length (or diameter)', 'mm', { min: 5, show: p => p.feed > 0 }),
      F('fW', 'Width', 'mm', { min: 5, show: p => p.feed > 0 && p.fShape !== 'cyl' }),
      F('fH', 'Cao', 'mm', { min: 5, show: p => p.feed > 0 }),
      { k: 'fColor', l: 'Product color', color: 1, show: p => p.feed > 0 },
    ],
  },
  rotary: {
    label: 'Rotary Table', cat: 'Motion', color: '#a9b8c9', mount: 'plate', mountLabel: 'Table top',
    sub: 'Continuous, indexing or oscillating',
    p: { D: 500, H: 180, mode: 'index', w: 90, acc: 360, step: 90, dwell: 1, dir: 1, A: 0, B: 180, delay: 0, out: 0 },
    size: [F('D', 'Table diameter', 'mm', { min: 50 }), F('H', 'Height', 'mm', { min: 40 })],
    motion: [
      SEL('mode', 'Motion type', [['index', 'Indexing'], ['cont', 'Continuous'], ['osc', 'Oscillate between 2 angles'], ['stop', 'Stationary']]),
      F('A', 'Start angle', '°', { show: p => p.mode !== 'osc' }),
      F('A', 'Angle A', '°', { show: p => p.mode === 'osc' }),
      F('B', 'Angle B', '°', { show: p => p.mode === 'osc' }),
      F('step', 'Index angle', '°', { min: 1, show: p => p.mode === 'index' }),
      F('w', 'Rotation speed', '°/s', { min: 0, show: p => p.mode !== 'stop' }),
      F('acc', 'Acceleration', '°/s²', { min: 0, show: p => p.mode === 'index' || p.mode === 'osc' }),
      F('dwell', 'Dwell time', 's', { min: 0, show: p => p.mode === 'index' || p.mode === 'osc' }),
      SEL('dir', 'Direction', [[1, 'Counterclockwise'], [-1, 'Clockwise']], { num: 1, show: p => p.mode === 'index' || p.mode === 'cont' }),
      F('delay', 'Start delay', 's', { min: 0, show: p => p.mode !== 'stop' }),
      F('out', 'Unload products after turning', '°', { min: 0, hint: '0 = keep on the table', show: p => p.mode !== 'stop' }),
    ],
  },
  linear: {
    label: 'Linear Axis', cat: 'Motion', color: '#2f6fd1', mount: 'car', mountLabel: 'Carriage',
    sub: 'Ball screw or belt, horizontal or vertical',
    p: { orient: 'h', L: 800, Lc: 160, W: 100, Hb: 70, mode: 'recip', A: -250, B: 250, v: 250, acc: 1000, dA: 0.5, dB: 0.5, delay: 0 },
    size: [
      SEL('orient', 'Orientation', [['h', 'Horizontal (travels along X)'], ['v', 'Vertical (travels along Z)']]),
      F('L', 'Body length', 'mm', { min: 150 }), F('Lc', 'Carriage length', 'mm', { min: 30 }),
      F('W', 'Body width', 'mm', { min: 20 }), F('Hb', 'Body height', 'mm', { min: 20 }),
    ],
    motion: [
      SEL('mode', 'Motion type', [['recip', 'Back and forth A ↔ B'], ['once', 'Once from A → B'], ['stop', 'Stay at A']]),
      F('A', 'Position A', 'mm'), F('B', 'Position B', 'mm', { show: p => p.mode !== 'stop' }),
      F('v', 'Speed', 'mm/s', { min: 0, show: p => p.mode !== 'stop' }),
      F('acc', 'Acceleration', 'mm/s²', { min: 0, show: p => p.mode !== 'stop' }),
      F('dA', 'Dwell at A', 's', { min: 0, show: p => p.mode === 'recip' }),
      F('dB', 'Dwell at B', 's', { min: 0, show: p => p.mode === 'recip' }),
      F('delay', 'Start delay', 's', { min: 0, show: p => p.mode !== 'stop' }),
    ],
  },
  base: {
    label: 'Base', cat: 'Structure', color: '#8d969f', mount: 'top', mountLabel: 'Top',
    sub: 'Table frame for axes and rotary tables',
    p: { L: 600, W: 400, H: 700 },
    size: [F('L', 'Length (X)', 'mm', { min: 20 }), F('W', 'Width (Y)', 'mm', { min: 20 }), F('H', 'Height', 'mm', { min: 20 })],
    motion: [],
  },
  post: {
    label: 'Post', cat: 'Structure', color: '#8d969f', mount: 'top', mountLabel: 'Post top',
    sub: 'Aluminum extrusion column',
    p: { S: 60, H: 1000 },
    size: [F('S', 'Square section', 'mm', { min: 10 }), F('H', 'Height', 'mm', { min: 20 })],
    motion: [],
  },
  arm: {
    label: 'Bracket', cat: 'Structure', color: '#b7bfc8', mount: 'top', mountLabel: 'Top',
    sub: 'Mounting plate or arm for a camera or light',
    p: { L: 60, W: 300, H: 20 },
    size: [F('L', 'Length (X)', 'mm', { min: 1 }), F('W', 'Width (Y)', 'mm', { min: 1 }), F('H', 'Thickness', 'mm', { min: 1 })],
    motion: [],
  },
  camera: {
    label: 'Camera', cat: 'Machine Vision', color: '#30363d', mount: null,
    sub: 'Shows its field of view at the working distance',
    p: { wd: 300, fw: 200, fh: 150, show: 1 },
    size: [F('wd', 'Working distance', 'mm', { min: 10 }), F('fw', 'Field of view width', 'mm', { min: 1 }), F('fh', 'Field of view height', 'mm', { min: 1 }),
      SEL('show', 'Show field of view', [[1, 'Yes'], [0, 'No']], { num: 1 })],
    motion: [],
  },
  light: {
    label: 'Ring Light', cat: 'Machine Vision', color: '#d9dde2', mount: null,
    sub: 'Ring-shaped illumination',
    p: { D: 120 },
    size: [F('D', 'Outer diameter', 'mm', { min: 20 })],
    motion: [],
  },
  product: {
    label: 'Product', cat: 'Products', color: '#e8833a', mount: null,
    sub: 'Box or cylinder, carried by conveyors',
    p: { shape: 'box', L: 120, W: 100, H: 80 },
    size: [SEL('shape', 'Shape', [['box', 'Box'], ['cyl', 'Cylinder']]), F('L', 'Length (or diameter)', 'mm', { min: 1 }),
      F('W', 'Width', 'mm', { min: 1, show: p => p.shape !== 'cyl' }), F('H', 'Height', 'mm', { min: 1 })],
    motion: [],
  },
};

// Library presets (type + overrides)
export const PRESETS = [
  { id: 'conv', type: 'conveyor', name: 'Conveyor', sub: '1500 × 300 mm, 150 mm/s' },
  { id: 'convFeed', type: 'conveyor', name: 'Conveyor with Feeder', sub: 'Feeds one product every 3 s', p: { feed: 3 } },
  { id: 'rot', type: 'rotary', name: 'Indexing Rotary Table', sub: 'Ø500, 90° index' },
  { id: 'rotC', type: 'rotary', name: 'Continuous Rotary Table', sub: 'Ø400, 30°/s', p: { D: 400, mode: 'cont', w: 30 } },
  { id: 'linX', type: 'linear', name: 'Horizontal Linear Axis', sub: '640 mm stroke' },
  { id: 'linZ', type: 'linear', name: 'Vertical Z Axis', sub: '240 mm stroke', p: { orient: 'v', L: 400, Lc: 160, W: 80, Hb: 60, A: 100, B: -100, v: 150, acc: 800 } },
  { id: 'cyl', type: 'linear', name: 'Pneumatic Cylinder', sub: '100 mm stroke, fast', p: { L: 260, Lc: 60, W: 40, Hb: 40, A: -50, B: 50, v: 400, acc: 8000, dA: 1, dB: 1 }, color: '#7b8794' },
  { id: 'base', type: 'base', name: 'Base', sub: '600 × 400 × 700 mm' },
  { id: 'post', type: 'post', name: 'Post', sub: '60 × 60 × 1000 mm' },
  { id: 'arm', type: 'arm', name: 'Bracket', sub: '60 × 300 × 20 mm' },
  { id: 'cam', type: 'camera', name: 'Camera', sub: '200 × 150 mm field of view', brand: 'Basler', model: 'a2A1920-51gm' },
  { id: 'ring', type: 'light', name: 'Ring Light', sub: 'Ø120 mm' },
  { id: 'box', type: 'product', name: 'Box Product', sub: '120 × 100 × 80 mm' },
  { id: 'can', type: 'product', name: 'Cylinder Product', sub: 'Ø80 × 120 mm', p: { shape: 'cyl', L: 80, H: 120 }, color: '#3aa36b' },
];

export const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function newItem(type, over = {}) {
  const T = TYPES[type];
  return { id: uid(), type, name: over.name || T.label, brand: over.brand || '', model: over.model || '', color: over.color || T.color,
    pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { ...T.p, ...(over.p || {}) } };
}

export function fixItem(i) {
  const T = TYPES[i && i.type];
  if (!T) return null;
  const num3 = a => Array.isArray(a) && a.length === 3 ? a.map(x => +x || 0) : [0, 0, 0];
  return { id: String(i.id || uid()), type: i.type, name: String(i.name ?? T.label), brand: String(i.brand ?? ''), model: String(i.model ?? ''),
    color: /^#[0-9a-f]{6}$/i.test(i.color) ? i.color : T.color, pos: num3(i.pos), rot: num3(i.rot),
    parent: i.parent && i.parent.id ? { id: String(i.parent.id), mount: T && i.parent.mount ? String(i.parent.mount) : '' } : null,
    p: { ...T.p, ...(i.p && typeof i.p === 'object' ? i.p : {}) }, ...(i.spawned ? { spawned: 1 } : {}), ...(i.fixed ? { fixed: 1 } : {}), ...(Number.isFinite(i.arr) ? { arr: +i.arr } : {}) };
}

// ---------- geometry helpers ----------
const matCache = new Map();
function M(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...o }));
  return matCache.get(key);
}
function box(g, x, y, z, cx, cy, cz, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(x, 0.1), Math.max(y, 0.1), Math.max(z, 0.1)), mat);
  m.position.set(cx, cy, cz); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
// cylinder along Z
function cylZ(g, r, h, cx, cy, cz, mat, seg = 40) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(h, 0.1), seg), mat);
  m.rotation.x = Math.PI / 2; m.position.set(cx, cy, cz); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
function cylY(g, r, h, cx, cy, cz, mat, seg = 32) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(h, 0.1), seg), mat);
  m.position.set(cx, cy, cz); m.castShadow = true; g.add(m); return m;
}
function cylX(g, r, h, cx, cy, cz, mat, seg = 32) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(h, 0.1), seg), mat);
  m.rotation.z = Math.PI / 2; m.position.set(cx, cy, cz); m.castShadow = true; g.add(m); return m;
}

function beltTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext && c.getContext('2d'); if (!x) return null;
  x.fillStyle = '#2d3238'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#4a525b'; x.lineWidth = 10; x.lineJoin = 'miter';
  x.beginPath(); x.moveTo(40, 14); x.lineTo(88, 64); x.lineTo(40, 114); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const DARK = '#3a4048', ALU = '#c8ced5', STEEL = '#9aa2ab';

// Each builder returns { g (root group), mounts:{name:Group}, mov:{...} }. Origin = bottom centre.
const BUILD = {
  conveyor(it) {
    const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, H = +p.H;
    const frame = M(it.color), dark = M(DARK);
    const tex = beltTexture();
    if (tex) { tex.repeat.set((p.dir < 0 ? -1 : 1) * L / 100, 1); }
    const beltMat = tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }) : M('#2d3238');
    const belt = box(g, L, W, 12, 0, 0, H - 6, beltMat); belt.userData.own = 1; belt.userData.belt = 1;
    // side rails
    for (const s of [-1, 1]) box(g, L, 30, 70, 0, s * (W / 2 + 15), H - 20, frame);
    // end rollers
    for (const s of [-1, 1]) cylY(g, 24, W, s * (L / 2 - 4), 0, H - 30, M(STEEL));
    // legs
    const lx = L > 500 ? L / 2 - 90 : L / 4;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) box(g, 40, 40, H - 55, sx * lx, sy * (W / 2 + 15), (H - 55) / 2, frame);
      box(g, 40, W + 30, 30, sx * lx, 0, 160, frame);
      for (const sy of [-1, 1]) box(g, 70, 70, 10, sx * lx, sy * (W / 2 + 15), 5, dark);
    }
    if (L > 500) for (const sy of [-1, 1]) box(g, 2 * lx, 30, 30, 0, sy * (W / 2 + 15), 160, frame);
    // drive motor at the discharge end
    const ex = (p.dir < 0 ? -1 : 1) * (L / 2 - 70);
    cylY(g, 42, 130, ex, -(W / 2 + 30 + 65), H - 70, M('#4b6a8f'));
    box(g, 90, 60, 90, ex, -(W / 2 + 30 + 160), H - 70, M('#4b6a8f'));
    const belt0 = new THREE.Group(); belt0.position.set(0, 0, H); g.add(belt0);
    return { g, mounts: { belt: belt0 }, mov: { tex } };
  },
  rotary(it) {
    const p = it.p, g = new THREE.Group(), D = +p.D, H = +p.H, tp = Math.min(40, H * 0.3);
    const dark = M(DARK);
    cylZ(g, D * 0.42, H - tp, 0, 0, (H - tp) / 2, dark, 48);
    cylZ(g, D * 0.47, 12, 0, 0, 6, dark, 48);
    // fixed index pointer
    box(g, 18, 14, 14, D * 0.42 + 6, 0, H - tp - 10, M('#e5484d'));
    const rot = new THREE.Group(); g.add(rot);
    const plate = cylZ(rot, D / 2, tp, 0, 0, H - tp / 2, M(it.color), 64);
    plate.userData.own = 1;
    // radial marks and locating holes so rotation is visible
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const m = box(rot, D * 0.36, 8, 1.5, Math.cos(a) * D * 0.25, Math.sin(a) * D * 0.25, H + 0.6, M(k ? '#5d6670' : '#e5484d'));
      m.rotation.z = a; m.castShadow = false; m.userData.deco = 1;
      const hl = cylZ(rot, D * 0.03, 2, Math.cos(a + Math.PI / 4) * D * 0.38, Math.sin(a + Math.PI / 4) * D * 0.38, H + 0.8, M('#2b2f33'), 20); hl.castShadow = false; hl.userData.deco = 1;
    }
    const cap = cylZ(rot, D * 0.08, 3, 0, 0, H + 1.4, M(STEEL), 32); cap.castShadow = false; cap.userData.deco = 1;
    const plate0 = new THREE.Group(); plate0.position.set(0, 0, H); rot.add(plate0);
    return { g, mounts: { plate: plate0 }, mov: { rot } };
  },
  linear(it) {
    const p = it.p, g = new THREE.Group(), L = +p.L, Lc = Math.min(+p.Lc, L), W = +p.W, Hb = +p.Hb;
    const alu = M(ALU), dark = M(DARK), car = new THREE.Group(), cm = M(it.color);
    const m0 = new THREE.Group();
    if (p.orient === 'v') {
      box(g, W + 80, Hb + 80, 15, 0, 0, 7.5, dark);
      box(g, W, Hb, L, 0, 0, 15 + L / 2, alu).userData.own = 1;
      for (const s of [-1, 1]) box(g, 10, 6, L - 20, s * W / 4, -Hb / 2 - 3, 15 + L / 2, M(STEEL));
      box(g, W + 10, Hb + 10, 12, 0, 0, 15 + L + 6, dark);
      box(g, 80, 80, 100, 0, 0, 15 + L + 12 + 50, M('#4b6a8f'));
      car.position.z = 15 + L / 2; g.add(car);
      box(car, W + 16, 30, Lc, 0, -Hb / 2 - 6 - 15, 0, cm);
      m0.position.set(0, -Hb / 2 - 36, 0); car.add(m0);
      return { g, mounts: { car: m0 }, mov: { car, axis: 'z', z0: 15 + L / 2 } };
    }
    box(g, L, W, Hb, 0, 0, Hb / 2, alu).userData.own = 1;
    for (const s of [-1, 1]) box(g, L - 20, 10, 6, 0, s * W / 4, Hb + 3, M(STEEL));
    for (const s of [-1, 1]) box(g, 14, W + 10, Hb + 10, s * (L / 2 + 7), 0, (Hb + 10) / 2, dark);
    const mot = Math.min(90, Math.max(W, Hb));
    box(g, mot + 20, mot, mot, -(L / 2 + 14 + (mot + 20) / 2), 0, Math.max(mot, Hb) / 2, M('#4b6a8f'));
    g.add(car);
    box(car, Lc, W + 16, 28, 0, 0, Hb + 6 + 14, cm);
    m0.position.set(0, 0, Hb + 34); car.add(m0);
    return { g, mounts: { car: m0 }, mov: { car, axis: 'x', z0: 0 } };
  },
  base(it) {
    const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, H = +p.H, f = M(it.color), t = Math.min(30, H / 3);
    box(g, L, W, t, 0, 0, H - t / 2, M(ALU)).userData.own = 1;
    const s = Math.min(40, L / 4, W / 4);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      box(g, s, s, H - t, sx * (L / 2 - s / 2), sy * (W / 2 - s / 2), (H - t) / 2, f);
      box(g, s + 30, s + 30, 8, sx * (L / 2 - s / 2), sy * (W / 2 - s / 2), 4, M(DARK));
    }
    if (H > 200) {
      for (const sy of [-1, 1]) box(g, L - 2 * s, s, s, 0, sy * (W / 2 - s / 2), 150, f);
      for (const sx of [-1, 1]) box(g, s, W - 2 * s, s, sx * (L / 2 - s / 2), 0, 150, f);
    }
    const top = new THREE.Group(); top.position.z = H; g.add(top);
    return { g, mounts: { top }, mov: {} };
  },
  post(it) {
    const p = it.p, g = new THREE.Group(), S = +p.S, H = +p.H;
    box(g, S * 2.5, S * 2.5, 12, 0, 0, 6, M(DARK));
    box(g, S, S, H - 12, 0, 0, 12 + (H - 12) / 2, M(it.color)).userData.own = 1;
    const top = new THREE.Group(); top.position.z = H; g.add(top);
    return { g, mounts: { top }, mov: {} };
  },
  arm(it) {
    const p = it.p, g = new THREE.Group();
    box(g, +p.L, +p.W, +p.H, 0, 0, p.H / 2, M(it.color)).userData.own = 1;
    const top = new THREE.Group(); top.position.z = +p.H; g.add(top);
    return { g, mounts: { top }, mov: {} };
  },
  camera(it) {
    const p = it.p, g = new THREE.Group();
    box(g, 50, 50, 55, 0, 0, -27.5, M(it.color)).userData.own = 1;
    box(g, 40, 6, 20, 0, -28, -27.5, M('#1a6ee6', { roughness: 0.4 }));
    cylZ(g, 17, 45, 0, 0, -55 - 22.5, M('#1b1e22'), 32);
    cylZ(g, 13, 2, 0, 0, -101, M('#4a90d9', { metalness: 0.6, roughness: 0.2 }), 32);
    const fov = new THREE.Group(); fov.userData.fov = 1; g.add(fov);
    const z0 = -100, z1 = -100 - (+p.wd), hw = +p.fw / 2, hh = +p.fh / 2;
    const pts = [];
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) pts.push(0, 0, z0, x, y, z1);
    pts.push(-hw, -hh, z1, hw, -hh, z1, hw, -hh, z1, hw, hh, z1, hw, hh, z1, -hw, hh, z1, -hw, hh, z1, -hw, -hh, z1);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    fov.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x1a6ee6 })));
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hh * 2), new THREE.MeshBasicMaterial({ color: 0x1a6ee6, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
    pl.position.z = z1; fov.add(pl);
    fov.traverse(o => { o.userData.nopick = 1; });
    fov.visible = !!+p.show;
    return { g, mounts: {}, mov: { fov } };
  },
  light(it) {
    const p = it.p, g = new THREE.Group(), D = +p.D;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(D * 0.38, D * 0.12, 16, 48), M(it.color, { emissive: '#ffffff', emissiveIntensity: 0.25 }));
    ring.position.z = -D * 0.12; ring.castShadow = true; ring.userData.own = 1; g.add(ring);
    return { g, mounts: {}, mov: {} };
  },
  product(it) {
    const p = it.p, g = new THREE.Group();
    if (p.shape === 'cyl') cylZ(g, p.L / 2, +p.H, 0, 0, p.H / 2, M(it.color), 36).userData.own = 1;
    else box(g, +p.L, +p.W, +p.H, 0, 0, p.H / 2, M(it.color)).userData.own = 1;
    return { g, mounts: {}, mov: {} };
  },
};

// Half extents of a product in its parent frame (x, y), given its yaw.
function halfXY(it) {
  const p = it.p;
  if (p.shape === 'cyl') return [p.L / 2, p.L / 2];
  const a = it.rot[2] * D2R, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return [c * p.L / 2 + s * p.W / 2, s * p.L / 2 + c * p.W / 2];
}

const r1 = x => Math.round(x * 10) / 10;

// ---------- world ----------
export class World {
  constructor(scene) {
    this.root = new THREE.Group(); this.root.name = 'world';
    if (scene) scene.add(this.root);
    this.rt = new Map(); this.doc = { items: [] }; this.showFov = true;
    this.resetSim();
  }
  resetSim() { this.t = 0; this.belt = new Map(); this.feedNext = new Map(); this.spawnN = 0; this.events = []; }
  item(id) { return this.doc.items.find(i => i.id === id); }

  disposeAll() {
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } });
    this.root.clear(); this.rt.clear();
  }
  build(it) {
    const r = BUILD[it.type](it);
    r.g.userData.root = it.id;
    r.g.traverse(o => { o.userData.id = it.id; });
    r.g.rotation.order = 'ZYX';
    // pickable meshes of this component and the group each one moves with
    const under = (o, grp) => { for (let x = o; x; x = x.parent) if (x === grp) return true; return false; };
    const statTop = it.type === 'base' || it.type === 'post' || it.type === 'arm';
    r.own = [];
    r.g.traverse(o => {
      if (!o.isMesh || o.userData.nopick) return;
      o.userData.grp = r.mov.car && under(o, r.mov.car) ? 'car' : r.mov.rot && under(o, r.mov.rot) ? 'plate' : o.userData.belt ? 'belt' : statTop ? 'top' : 'body';
      if (!o.userData.deco) r.own.push(o);
    });
    r.it = it;
    this.rt.set(it.id, r);
    return r;
  }
  parentGroup(it) {
    if (!it.parent) return this.root;
    const pr = this.rt.get(it.parent.id);
    if (!pr) return this.root;
    return it.parent.mount === 'body' ? pr.g : pr.mounts[it.parent.mount] || this.root;
  }
  place(it) {
    const r = this.rt.get(it.id);
    r.g.position.set(...it.pos);
    r.g.rotation.set(it.rot[0] * D2R, it.rot[1] * D2R, it.rot[2] * D2R, 'ZYX');
  }
  rebuild() {
    this.disposeAll();
    const ids = new Set(this.doc.items.map(i => i.id));
    for (const it of this.doc.items) {
      if (it.parent && (!ids.has(it.parent.id) || it.parent.id === it.id)) it.parent = null;
      if (it.parent && it.parent.mount !== 'body') { const T = TYPES[this.item(it.parent.id).type]; it.parent.mount = T.mount || 'body'; }
    }
    // break cycles
    for (const it of this.doc.items) {
      const seen = new Set([it.id]); let c = it;
      while (c.parent) { if (seen.has(c.parent.id)) { it.parent = null; break; } seen.add(c.parent.id); c = this.item(c.parent.id); }
    }
    for (const it of this.doc.items) this.build(it);
    for (const it of this.doc.items) { this.parentGroup(it).add(this.rt.get(it.id).g); this.place(it); }
    this.pose();
    this.root.updateMatrixWorld(true);
    this.buildN = (this.buildN || 0) + 1;
  }
  setFov(v) { this.showFov = v; for (const r of this.rt.values()) if (r.mov.fov) r.mov.fov.visible = v && !!+r.it.p.show; }

  // Apply time-based poses (linear axes, rotary tables, belt textures).
  pose() {
    const t = this.t;
    for (const r of this.rt.values()) {
      const it = r.it, p = it.p;
      if (it.type === 'linear') { const x = linearPos(p, t); if (r.mov.axis === 'z') r.mov.car.position.z = r.mov.z0 + x; else r.mov.car.position.x = x; }
      else if (it.type === 'rotary') r.mov.rot.rotation.z = rotaryAngle(p, t) * D2R;
      else if (it.type === 'conveyor' && r.mov.tex) r.mov.tex.offset.x = -(this.belt.get(it.id) || 0) / 100;
      else if (it.type === 'camera' && r.mov.fov) r.mov.fov.visible = this.showFov && !!+p.show;
    }
  }

  children(id) { return this.doc.items.filter(i => i.parent && i.parent.id === id); }
  descendants(id) { const out = []; const walk = x => { for (const c of this.children(x)) { out.push(c); walk(c.id); } }; walk(id); return out; }

  // Read a group's transform back into its item.
  readBack(it, fine) {
    const g = this.rt.get(it.id).g, q = fine ? 1000 : 10, rp = x => { const v = Math.round(x * q) / q; return Math.abs(v) < 1e-9 ? 0 : v; };
    it.pos = [rp(g.position.x), rp(g.position.y), rp(g.position.z)];
    const e = new THREE.Euler().setFromQuaternion(g.quaternion, 'ZYX');
    it.rot = [e.x, e.y, e.z].map(a => rp(a / D2R));
  }
  // Move item to new parent (null = ground), keeping its world transform.
  // grp: a mount name or 'body' (the component's own frame); default is the parent's mount.
  reparent(it, parentId, grp) {
    const r = this.rt.get(it.id);
    let mount = null;
    if (parentId) { const T = TYPES[this.item(parentId).type]; mount = grp === 'body' || !T.mount ? 'body' : T.mount; }
    const pr = parentId && this.rt.get(parentId);
    const target = parentId ? (mount === 'body' ? pr.g : pr.mounts[mount]) : this.root;
    this.root.updateMatrixWorld(true);
    target.attach(r.g);
    it.parent = parentId ? { id: parentId, mount } : null;
    this.readBack(it, true);
  }
  mountOf(id) { const it = this.item(id); const T = it && TYPES[it.type]; return T && T.mount ? this.rt.get(id).mounts[T.mount] : null; }

  // Find a carrier surface (another conveyor or a rotary table) under a world point near height wz.
  findCarrier(wp, excludeId) {
    const v = new V3();
    for (const it of this.doc.items) {
      if (it.id === excludeId || (it.type !== 'conveyor' && it.type !== 'rotary')) continue;
      const m = this.mountOf(it.id); m.updateWorldMatrix(true, false);
      v.copy(wp); m.worldToLocal(v);
      if (v.z < -5 || v.z > 150) continue;
      if (it.type === 'conveyor' && Math.abs(v.x) <= it.p.L / 2 && Math.abs(v.y) <= it.p.W / 2) return it;
      if (it.type === 'rotary' && Math.hypot(v.x, v.y) <= it.p.D / 2) return it;
    }
    return null;
  }

  removeItem(it) {
    const r = this.rt.get(it.id);
    for (const c of this.descendants(it.id)) this.rt.delete(c.id);
    r.g.removeFromParent();
    r.g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.rt.delete(it.id);
    const gone = new Set([it.id, ...this.descendants(it.id).map(c => c.id)]);
    this.doc.items = this.doc.items.filter(i => !gone.has(i.id));
  }

  spawn(conv) {
    const p = conv.p, sgn = p.dir < 0 ? -1 : 1;
    const it = newItem('product', { color: p.fColor, p: { shape: p.fShape, L: +p.fL, W: p.fShape === 'cyl' ? +p.fL : +p.fW, H: +p.fH } });
    it.spawned = 1; it.name = 'Product ' + (++this.spawnN);
    const hx = halfXY(it)[0];
    it.pos = [r1(-sgn * (p.L / 2 - hx)), 0, 0];
    it.parent = { id: conv.id, mount: 'belt' };
    this.doc.items.push(it);
    this.build(it); this.mountOf(conv.id).add(this.rt.get(it.id).g); this.place(it);
    return it;
  }

  // Advance simulation by dt seconds.
  step(dt) {
    this.t += dt;
    const wp = new V3();
    for (const conv of this.doc.items.filter(i => i.type === 'conveyor')) {
      const p = conv.p, sgn = p.dir < 0 ? -1 : 1, L = +p.L;
      const on = +p.run && +p.v > 0;
      if (on) this.belt.set(conv.id, (this.belt.get(conv.id) || 0) + p.v * dt);
      const mount = this.mountOf(conv.id);
      // feeder
      if (+p.feed > 0 && on) {
        const nx = this.feedNext.has(conv.id) ? this.feedNext.get(conv.id) : 0;
        if (this.t >= nx) {
          const need = +p.fL + 10;
          const busy = this.children(conv.id).some(c => c.type === 'product' && sgn * c.pos[0] - halfXY(c)[0] < -L / 2 + need);
          if (!busy) { this.spawn(conv); this.feedNext.set(conv.id, Math.max(nx + +p.feed, this.t)); }
        }
      }
      if (!on) continue;
      const prods = this.children(conv.id).filter(c => c.type === 'product' && c.parent.mount === 'belt').sort((a, b) => sgn * b.pos[0] - sgn * a.pos[0]);
      let ahead = null; // [frontCoordOfBackEdge]
      mount.updateWorldMatrix(true, false);
      for (const it of prods) {
        const hx = halfXY(it)[0]; let looped = false;
        if (it.fixed) { ahead = sgn * it.pos[0] - hx; continue; } // held in place: acts as a stop
        let x = sgn * it.pos[0] + p.v * dt; // coordinate along travel
        if (ahead !== null) x = Math.min(x, ahead - hx - 2);
        let gone = false;
        if (x + hx > L / 2) {
          const wasOn = sgn * it.pos[0] + hx <= L / 2 + 1e-6;
          wp.set(sgn * (L / 2 + hx + 1), it.pos[1], 0); mount.localToWorld(wp);
          const tgt = this.findCarrier(wp, conv.id);
          if (tgt && wasOn && !this.canAccept(tgt, wp, it)) x = L / 2 - hx; // wait at the end
          else if (tgt) {
            if (x >= L / 2 + hx) {
              it.pos[0] = sgn * x; this.rt.get(it.id).g.position.x = it.pos[0];
              this.reparent(it, tgt.id);
              it.pos[2] = 0;
              if (tgt.type === 'conveyor') { const hy2 = halfXY(it)[1]; const lim = Math.max(0, tgt.p.W / 2 - hy2); it.pos[1] = Math.max(-lim, Math.min(lim, it.pos[1])); }
              if (tgt.type === 'rotary') it.arr = rotaryAngle(tgt.p, this.t);
              this.place(it);
              this.events.push({ t: this.t, kind: 'transfer', id: it.id, from: conv.id, to: tgt.id });
              gone = true;
            }
          } else if (p.end === 'remove') { if (x >= L / 2 + hx) { this.removeItem(it); this.events.push({ t: this.t, kind: 'remove', id: it.id }); gone = true; } }
          else if (p.end === 'loop') { x = -L / 2 + hx; looped = true; }
          else x = L / 2 - hx;
        }
        if (gone) continue;
        it.pos[0] = sgn * x;
        this.rt.get(it.id).g.position.x = sgn * x;
        if (!looped) ahead = x - hx;
      }
    }
    // unload stations on rotary tables
    for (const rt of this.doc.items.filter(i => i.type === 'rotary' && +i.p.out > 0)) {
      if (!this.rotaryIdle(rt)) continue;
      const a = rotaryAngle(rt.p, this.t);
      for (const c of this.children(rt.id)) if (c.type === 'product' && !c.fixed && c.arr !== undefined && Math.abs(a - c.arr) >= +rt.p.out - 0.01) {
        this.removeItem(c); this.events.push({ t: this.t, kind: 'unload', id: c.id, from: rt.id });
      }
    }
    this.pose();
  }
  rotaryIdle(it) { return Math.abs(rotaryAngle(it.p, this.t) - rotaryAngle(it.p, this.t - 0.03)) < 1e-4; }
  canAccept(tgt, wp, it) {
    if (tgt.type === 'rotary' && !this.rotaryIdle(tgt)) return false;
    const rad = c => c.p.shape === 'cyl' ? c.p.L / 2 : Math.hypot(c.p.L, c.p.W) / 2 * 0.85;
    const v = new V3();
    for (const c of this.children(tgt.id)) {
      if (c.type !== 'product') continue;
      this.rt.get(c.id).g.getWorldPosition(v);
      if (Math.hypot(v.x - wp.x, v.y - wp.y) < rad(c) + rad(it) + 2) return false;
    }
    return true;
  }
}

// ---------- sample system ----------
export function demoDoc() {
  const items = [];
  const add = (type, o, pos, rot, parent) => {
    const it = newItem(type, o); it.pos = pos; it.rot = rot || [0, 0, 0];
    if (parent) it.parent = { id: parent.id, mount: TYPES[parent.type].mount };
    items.push(it); return it;
  };
  const c1 = add('conveyor', { name: 'Infeed Conveyor', brand: 'Bosch Rexroth', model: 'VarioFlow', p: { L: 1600, W: 300, H: 800, v: 200, feed: 2.5 } }, [-1100, 0, 0]);
  const c2 = add('conveyor', { name: 'Inspection Conveyor', p: { L: 1600, W: 300, H: 800, v: 150 } }, [500, 0, 0]);
  const tbl = add('base', { name: 'Rotary Table Base', p: { L: 600, W: 600, H: 600 } }, [1580, 0, 0]);
  const rt = add('rotary', { name: 'Indexing Rotary Table', brand: 'Tünkers', model: 'RT-500', p: { D: 500, H: 180, mode: 'index', w: 120, acc: 480, step: 90, dwell: 1.5, out: 270 } }, [0, 0, 0], null, tbl);
  const post = add('post', { name: 'Camera Post', p: { S: 80, H: 980 } }, [500, -330, 0]);
  const ax = add('linear', { name: 'X Scan Axis', brand: 'HIWIN', model: 'KK8610', p: { L: 1000, Lc: 160, W: 100, Hb: 70, A: -350, B: 350, v: 300, acc: 1500, dA: 0.3, dB: 0.3 } }, [0, 0, 0], null, post);
  const az = add('linear', { name: 'Z Focus Axis', brand: 'HIWIN', model: 'KK6005', p: { orient: 'v', L: 400, Lc: 160, W: 80, Hb: 60, A: 0, B: 60, v: 80, acc: 400, dA: 1, dB: 1 } }, [0, 0, 0], [0, 0, 180], ax);
  const arm = add('arm', { name: 'Camera Bracket', p: { L: 60, W: 300, H: 20 } }, [0, -150, -20], null, az);
  add('camera', { name: 'Inspection Camera', brand: 'Basler', model: 'a2A1920-51gm', p: { wd: 300, fw: 200, fh: 150, show: 1 } }, [0, -120, -20], null, arm);
  for (const x of [c1, c2, tbl, post]) x.fixed = 1;
  const mates = [
    { id: 'm1', t: 'coin', s: -1, a: { id: rt.id, auto: 'down' }, b: { id: tbl.id, auto: 'up', grp: 'top' } },
    { id: 'm2', t: 'coin', s: -1, a: { id: ax.id, auto: 'down' }, b: { id: post.id, auto: 'up', grp: 'top' } },
  ];
  return { app: 'vsim3d', v: 2, title: 'Sample line: infeed, inspection, rotary table', items, mates };
}
