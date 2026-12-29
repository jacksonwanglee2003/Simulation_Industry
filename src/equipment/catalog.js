// Equipment catalog: the item types with their parameter fields, the library presets, and
// newItem/fixItem, which create items and upgrade items saved by older versions.
import * as THREE from 'three';
import { fixMates } from '../mates/solver.js';
import { fixSubs } from '../mates/sub.js';
import { fixExplode, fixPositions } from '../document/asm-extra.js';
import { fixDrivers } from '../simulation/mechanism.js';
import { defaultPart, fixPart } from './sketch.js';

export const D2R = Math.PI / 180;
export const V3 = THREE.Vector3;

const F = (k, l, u, o = {}) => ({ k, l, u, ...o });
const SEL = (k, l, opts, o = {}) => ({ k, l, opts, ...o });

export const TYPES = {
  conveyor: {
    label: 'Conveyor', cat: 'Motion', color: '#56a7c8', mount: 'belt', mountLabel: 'Belt surface',
    sub: 'Carries products, with a built-in feeder',
    p: { L: 1500, W: 300, H: 750, style: 'belt', run: 1, v: 150, dir: 1, end: 'stop', feed: 0, fShape: 'box', fL: 120, fW: 100, fH: 80, fColor: '#b98b5e', ngEvery: 0 },
    size: [SEL('style', 'Style', [['belt', 'Belt conveyor'], ['roller', 'Roller conveyor']]), F('L', 'Length', 'mm', { min: 200 }), F('W', 'Belt width', 'mm', { min: 50 }), F('H', 'Belt height', 'mm', { min: 50 })],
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
      F('fH', 'Height', 'mm', { min: 5, show: p => p.feed > 0 }),
      { k: 'fColor', l: 'Product color', color: 1, show: p => p.feed > 0 },
      F('ngEvery', 'Every N-th product is NG', '', { min: 0, hint: '0 = all good; 3 = every 3rd product fed is defective (NG)', show: p => p.feed > 0 }),
    ],
  },
  rotary: {
    label: 'Rotary Table', cat: 'Motion', color: '#bfc5cb', mount: 'plate', mountLabel: 'Table top',
    sub: 'Continuous, indexing or oscillating',
    p: { D: 500, H: 180, mode: 'index', w: 90, acc: 360, step: 90, dwell: 1, dir: 1, A: 0, B: 180, delay: 0, out: 0 },
    size: [F('D', 'Table diameter', 'mm', { min: 50 }), F('H', 'Height', 'mm', { min: 40 })],
    motion: [
      SEL('mode', 'Motion type', [['index', 'Indexing'], ['cont', 'Continuous'], ['osc', 'Oscillate between 2 angles'], ['trig', 'Triggered (index on Line Logic)'], ['stop', 'Stationary']]),
      F('A', 'Start angle', '°', { show: p => p.mode !== 'osc' }),
      F('A', 'Angle A', '°', { show: p => p.mode === 'osc' }),
      F('B', 'Angle B', '°', { show: p => p.mode === 'osc' }),
      F('step', 'Index angle', '°', { min: 1, show: p => p.mode === 'index' || p.mode === 'trig' }),
      F('w', 'Rotation speed', '°/s', { min: 0, show: p => p.mode !== 'stop' }),
      F('acc', 'Acceleration', '°/s²', { min: 0, show: p => p.mode === 'index' || p.mode === 'osc' || p.mode === 'trig' }),
      F('dwell', 'Dwell time', 's', { min: 0, show: p => p.mode === 'index' || p.mode === 'osc' }),
      SEL('dir', 'Direction', [[1, 'Counterclockwise'], [-1, 'Clockwise']], { num: 1, show: p => p.mode === 'index' || p.mode === 'cont' || p.mode === 'trig' }),
      F('delay', 'Start delay', 's', { min: 0, show: p => p.mode !== 'stop' && p.mode !== 'trig' }),
      F('out', 'Unload products after turning', '°', { min: 0, hint: '0 = keep on the table', show: p => p.mode !== 'stop' }),
    ],
  },
  linear: {
    label: 'Linear Axis', cat: 'Motion', color: '#cfd4d9', mount: 'car', mountLabel: 'Carriage',
    sub: 'Ball screw or belt, horizontal or vertical',
    p: { orient: 'h', L: 800, Lc: 160, W: 100, Hb: 70, mode: 'recip', A: -250, B: 250, v: 250, acc: 1000, dA: 0.5, dB: 0.5, delay: 0 },
    size: [
      SEL('orient', 'Orientation', [['h', 'Horizontal (travels along X)'], ['v', 'Vertical (travels along Z)']]),
      F('L', 'Body length', 'mm', { min: 150 }), F('Lc', 'Carriage length', 'mm', { min: 30, max: { k: 'L', d: -10 }, hint: 'At most L − 10 (the carriage stays on the body)' }),
      F('W', 'Body width', 'mm', { min: 20 }), F('Hb', 'Body height', 'mm', { min: 20 }),
    ],
    motion: [
      SEL('mode', 'Motion type', [['recip', 'Back and forth A ↔ B'], ['once', 'Once from A → B'], ['trig', 'Triggered (Go to A / B on Line Logic)'], ['stop', 'Stay at A']]),
      F('A', 'Position A', 'mm', { hint: 'From the body centre, within ±(L − Lc)/2: past that the carriage stops at the end of its travel' }),
      F('B', 'Position B', 'mm', { hint: 'From the body centre, within ±(L − Lc)/2', show: p => p.mode !== 'stop' }),
      F('v', 'Speed', 'mm/s', { min: 0, show: p => p.mode !== 'stop' }),
      F('acc', 'Acceleration', 'mm/s²', { min: 0, show: p => p.mode !== 'stop' }),
      F('dA', 'Dwell at A', 's', { min: 0, show: p => p.mode === 'recip' }),
      F('dB', 'Dwell at B', 's', { min: 0, show: p => p.mode === 'recip' }),
      F('delay', 'Start delay', 's', { min: 0, show: p => p.mode !== 'stop' && p.mode !== 'trig' }),
    ],
  },
  base: {
    label: 'Base', cat: 'Structure', color: '#b9c0c7', mount: 'top', mountLabel: 'Top',
    sub: 'Table frame for axes and rotary tables',
    p: { L: 600, W: 400, H: 700 },
    size: [F('L', 'Length (X)', 'mm', { min: 20 }), F('W', 'Width (Y)', 'mm', { min: 20 }), F('H', 'Height', 'mm', { min: 20 })],
    motion: [],
  },
  post: {
    label: 'Post', cat: 'Structure', color: '#b9c0c7', mount: 'top', mountLabel: 'Post top',
    sub: 'Aluminum extrusion column',
    p: { S: 60, H: 1000 },
    size: [F('S', 'Square section', 'mm', { min: 10 }), F('H', 'Height', 'mm', { min: 20 })],
    motion: [],
  },
  arm: {
    label: 'Bracket', cat: 'Structure', color: '#b9c0c7', mount: 'top', mountLabel: 'Top',
    sub: 'Mounting plate or arm for a camera or light',
    p: { L: 60, W: 300, H: 20 },
    size: [F('L', 'Length (X)', 'mm', { min: 1 }), F('W', 'Width (Y)', 'mm', { min: 1 }), F('H', 'Thickness', 'mm', { min: 1 })],
    motion: [],
  },
  // One camera type with a kind (area-scan, smart camera with its own light, line-scan); `kinds` on a field lists the
  // kinds it applies to (the Properties panel shows it only for those; sim.line.types() gives it). The defaults of the
  // new fields reproduce the cameras of earlier versions (an area camera with a 50 × 50 × 55 mm body).
  camera: {
    label: 'Camera', cat: 'Machine Vision', color: '#2b2e33', mount: null,
    sub: 'Area-scan, smart or line-scan: field of view, optics, inspection',
    p: { wd: 300, fw: 200, fh: 150, show: 1, dof: 40, trig: 'off', period: 1, kind: 'area', resX: 1920, resY: 1200, px: 3.45, lr: 20, sync: 'enc', ilc: 'white', bw: 50, bh: 50, bl: 55, lens: 'fa' },
    size: [SEL('kind', 'Camera type', [['area', 'Area-scan camera'], ['smart', 'Smart camera (integrated light)'], ['line', 'Line-scan camera']]),
      F('wd', 'Working distance', 'mm', { min: 10 }), F('fw', 'Field of view width', 'mm', { min: 1, hint: 'Line scan: the length of the scan line' }), F('fh', 'Field of view height', 'mm', { min: 1, kinds: ['area', 'smart'] }),
      SEL('show', 'Show field of view', [[1, 'Yes'], [0, 'No']], { num: 1 }),
      F('resX', 'Sensor pixels across', 'px', { min: 64 }), F('resY', 'Sensor pixels down', 'px', { min: 1, kinds: ['area', 'smart'] }),
      F('px', 'Pixel size', 'µm', { min: 1 }), F('lr', 'Max line rate', 'kHz', { min: 0.1, kinds: ['line'] }),
      SEL('sync', 'Line trigger', [['enc', 'Encoder (square pixels at any belt speed)'], ['free', 'Free-run at the max line rate']], { kinds: ['line'] }),
      SEL('lens', 'Lens', [['fa', 'Standard FA (C-mount)'], ['tele', 'Telecentric']], { kinds: ['area'] }),
      F('bw', 'Body width', 'mm', { min: 10 }), F('bh', 'Body height', 'mm', { min: 10 }), F('bl', 'Body length', 'mm', { min: 10, hint: 'At most 90: the lens front stays 100 mm under the origin' })],
    motion: [],
    // Inspection during a run: which products are whole inside the field of view and in focus when it fires; a
    // line-scan camera images each product once it has crossed the whole scan line
    insp: [
      // an option's third element lists the kinds it is for (the Properties panel offers it to those only)
      SEL('trig', 'Trigger', [['off', 'Off (no inspection)'], ['every', 'Every period', ['area', 'smart']], ['logic', 'By Line Logic'], ['pass', 'Each product that passes (line scan)', ['line']]]),
      F('period', 'Trigger every', 's', { min: 0.05, show: p => p.trig === 'every' }),
      F('dof', 'Depth of field', 'mm', { min: 0, hint: 'In focus: product top within working distance ± half of this' }),
      SEL('ilc', 'Integrated light', [['off', 'Off'], ['white', 'White'], ['red', 'Red 625 nm'], ['green', 'Green 525 nm'], ['blue', 'Blue 470 nm'], ['ir', 'Infrared 850 nm'], ['uv', 'UV 365 nm']], { kinds: ['smart'] }),
    ],
  },
  // One light type with a kind. Origin on the top (mounting) face, light along local −Z, except the backlight: it
  // stands with its origin on its bottom face and its lit face up. 0 in Di or H means the kind's own proportion.
  light: {
    label: 'Light', cat: 'Machine Vision', color: '#2b2e33', mount: null,
    sub: 'Ring, low-angle, dome, coaxial, backlight, bar, spot or line light',
    p: { D: 120, kind: 'ring', Di: 0, L: 200, W: 150, H: 0, tilt: 0, wd: 200, col: 'white', on: 1 },
    size: [SEL('kind', 'Light type', [['ring', 'Ring light'], ['lowangle', 'Low-angle ring (dark field)'], ['dome', 'Dome light'], ['flatdome', 'Flat dome light'], ['coaxial', 'Coaxial light'], ['back', 'Backlight'], ['bar', 'Bar light'], ['spot', 'Spot light'], ['line', 'Line light (for line scan)']]),
      F('D', 'Outer diameter', 'mm', { min: 20, kinds: ['ring', 'lowangle', 'dome', 'spot'] }),
      F('Di', 'Inner / aperture diameter', 'mm', { min: 0, hint: '0 = the usual proportion of the outer size', kinds: ['ring', 'lowangle', 'dome', 'flatdome'] }),
      F('L', 'Length', 'mm', { min: 10, kinds: ['bar', 'line', 'back', 'flatdome', 'coaxial'] }),
      F('W', 'Width', 'mm', { min: 5, kinds: ['bar', 'line', 'back', 'flatdome'] }),
      F('H', 'Height / thickness', 'mm', { min: 0, hint: '0 = the usual height of this kind' }),
      F('tilt', 'Tilt about its length', '°', { kinds: ['bar', 'line'] }),
      F('wd', 'Working distance', 'mm', { min: 0, hint: 'From the light face to the lit surface (where it hangs on a mount)', kinds: ['ring', 'lowangle', 'dome', 'flatdome', 'coaxial', 'bar', 'spot', 'line'] }),
      SEL('col', 'Colour / wavelength', [['white', 'White'], ['red', 'Red 625 nm'], ['green', 'Green 525 nm'], ['blue', 'Blue 470 nm'], ['ir', 'Infrared 850 nm'], ['uv', 'UV 365 nm']]),
      SEL('on', 'State', [[1, 'On'], [0, 'Off']], { num: 1 })],
    motion: [],
  },
  // Photo eye: a light beam across (or along) what it is mounted on; ON while a product breaks the beam.
  sensor: {
    label: 'Photo Eye', cat: 'Sensors and Actuators', color: '#e0a526', mount: null,
    sub: 'Light beam that sees products pass, with a count',
    p: { L: 400, dir: 'y', h: 40, show: 1 },
    size: [F('L', 'Beam length', 'mm', { min: 10 }), SEL('dir', 'Beam direction', [['y', 'Across (local Y)'], ['x', 'Along (local X)']]),
      F('h', 'Beam height', 'mm', { min: 0, hint: 'Above the sensor origin (the surface it is mounted on)' }), SEL('show', 'Show beam', [[1, 'Yes'], [0, 'No']], { num: 1 })],
    motion: [],
  },
  // Reject pusher: a pneumatic cylinder with a paddle that pushes a product sideways (local +Y) off the belt when fired.
  pusher: {
    label: 'Reject Pusher', cat: 'Sensors and Actuators', color: '#9aa1a9', mount: null,
    sub: 'Pushes a product off the belt when fired (Line Logic)',
    p: { S: 300, v: 600, dwell: 0.2, Wp: 160, Hp: 60, H: 0 },
    size: [F('Wp', 'Paddle width', 'mm', { min: 10 }), F('Hp', 'Paddle height', 'mm', { min: 5 }),
      F('H', 'Paddle above origin', 'mm', { min: 0, hint: '0 on a belt; the belt height when it stands on the floor' })],
    motion: [F('S', 'Stroke', 'mm', { min: 10 }), F('v', 'Speed', 'mm/s', { min: 1 }), F('dwell', 'Dwell at full stroke', 's', { min: 0 })],
  },
  product: {
    label: 'Product', cat: 'Products', color: '#b98b5e', mount: null,
    sub: 'Box or cylinder, carried by conveyors',
    p: { shape: 'box', L: 120, W: 100, H: 80, q: 'OK' },
    size: [SEL('shape', 'Shape', [['box', 'Box'], ['cyl', 'Cylinder']]), F('L', 'Length (or diameter)', 'mm', { min: 1 }),
      F('W', 'Width', 'mm', { min: 1, show: p => p.shape !== 'cyl' }), F('H', 'Height', 'mm', { min: 1 }),
      SEL('q', 'Quality', [['OK', 'Good (OK)'], ['NG', 'Defective (NG)']])],
    motion: [],
  },
  // A part modeled in the Component Designer (sketches extruded, revolved and cut). Its shape is in it.part.
  part: {
    label: 'Part', cat: 'Parts', color: '#c3c9cf', mount: null,
    sub: 'Modeled from sketches',
    p: { fin: 'alu' },
    size: [SEL('fin', 'Finish', [['alu', 'Machined metal'], ['paint', 'Painted']])],
    motion: [],
  },
  // A component saved from the Component Designer: parts, mates and drivers, kept in it.def.
  cad: {
    label: 'Part', cat: 'Parts', color: '#c3c9cf', mount: null,
    sub: 'From the Part environment or a STEP file',
    p: { fin: 'alu' },
    size: [SEL('fin', 'Finish', [['alu', 'Machined metal'], ['paint', 'Painted']])],
    motion: [],
  },
  custom: {
    label: 'Custom Component', cat: 'My Components', color: '#c3c9cf', mount: null,
    sub: 'Assembled in the Component Designer',
    p: {}, size: [], motion: [],
  },
};

// A field with kinds: [...] shows only for those kinds of its type (p.kind), AND-ed with its own show if it has one.
for (const T of Object.values(TYPES)) for (const f of [...T.size, ...T.motion, ...(T.feed || []), ...(T.insp || [])]) {
  if (!f.kinds || f.kshow) continue;
  const own = f.show; f.kshow = 1;
  f.show = own ? p => f.kinds.includes(p.kind) && own(p) : p => f.kinds.includes(p.kind);
}

// The equipment icon key (src/ui/icons.js EQ) of a camera or light from its kind: the kinds' own names collide (a
// camera's 'line' is a line-scan camera, a light's 'line' a line light), so the keys are mapped here. Other types: null.
const VICON = { camera: { area: 'camArea', smart: 'camSmart', line: 'camLine' }, light: { ring: 'ring', lowangle: 'lowangle', dome: 'dome', flatdome: 'flatdome', coaxial: 'coaxial', back: 'backlight', bar: 'bar', spot: 'spot', line: 'linelight' } };
export function visionIcon(type, p = {}) {
  if (type === 'camera' && p.lens === 'tele' && (p.kind || 'area') === 'area') return 'camTele';
  return VICON[type] ? VICON[type][p.kind] || (type === 'camera' ? 'camArea' : 'ring') : null;
}

// Library presets (type + overrides)
export const PRESETS = [
  { id: 'conv', type: 'conveyor', name: 'Conveyor', sub: '1500 × 300 mm, 150 mm/s' },
  { id: 'convFeed', type: 'conveyor', name: 'Conveyor with Feeder', sub: 'Feeds one product every 3 s', p: { feed: 3 } },
  { id: 'convRoll', type: 'conveyor', name: 'Roller Conveyor', sub: '1500 × 400 mm, rollers every 75 mm', p: { style: 'roller', W: 400 } },
  { id: 'rot', type: 'rotary', name: 'Indexing Rotary Table', sub: 'Ø500, 90° index' },
  { id: 'rotC', type: 'rotary', name: 'Continuous Rotary Table', sub: 'Ø400, 30°/s', p: { D: 400, mode: 'cont', w: 30 } },
  { id: 'linX', type: 'linear', name: 'Horizontal Linear Axis', sub: '500 mm stroke (A ↔ B), 640 mm max' },
  { id: 'linZ', type: 'linear', name: 'Vertical Z Axis', sub: '200 mm stroke (A ↔ B), 240 mm max', p: { orient: 'v', L: 400, Lc: 160, W: 80, Hb: 60, A: 100, B: -100, v: 150, acc: 800 } },
  { id: 'cyl', type: 'linear', name: 'Pneumatic Cylinder', sub: '100 mm stroke (A ↔ B), 200 mm max, fast', p: { L: 260, Lc: 60, W: 40, Hb: 40, A: -50, B: 50, v: 400, acc: 8000, dA: 1, dB: 1 }, color: '#9aa1a9' },
  { id: 'base', type: 'base', name: 'Base', sub: '600 × 400 × 700 mm' },
  { id: 'post', type: 'post', name: 'Post', sub: '60 × 60 × 1000 mm' },
  { id: 'arm', type: 'arm', name: 'Bracket', sub: '60 × 300 × 20 mm' },
  { id: 'cam', type: 'camera', name: 'Camera', sub: '200 × 150 mm · 2.3 MP 1920 × 1200, GigE', brand: 'Basler', model: 'a2A1920-51gm', icon: 'camArea', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, GigE, 2.3 MP, IMX392', p: { bw: 29, bh: 29, bl: 55.5 } },
  { id: 'camC', type: 'camera', name: 'Compact Area Camera 5 MP', sub: '120 × 100 mm · 5 MP 2448 × 2048', icon: 'camArea', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, compact, 5 MP, 2/3 inch, nhỏ gọn', p: { resX: 2448, resY: 2048, bw: 29, bh: 29, bl: 42, wd: 250, fw: 120, fh: 100 } },
  { id: 'camHi', type: 'camera', name: 'High-Resolution Camera 20 MP', sub: '300 × 200 mm · 20 MP 5472 × 3648', icon: 'camArea', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, high resolution, 20 MP, 1 inch, độ phân giải cao', p: { resX: 5472, resY: 3648, px: 2.4, bw: 40, bh: 40, bl: 55, wd: 500, fw: 300, fh: 200 } },
  { id: 'camSmart', type: 'camera', name: 'Smart Camera with Light', sub: '100 × 75 mm · 2 MP 1600 × 1200, built-in light', icon: 'camSmart', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, smart camera, vision sensor, built-in light, camera thông minh, đèn tích hợp', p: { kind: 'smart', resX: 1600, resY: 1200, bw: 75, bh: 55, bl: 45, wd: 150, fw: 100, fh: 75, ilc: 'white' } },
  { id: 'camTele', type: 'camera', name: 'Telecentric Camera 0.5×', sub: '17 × 14 mm · 5 MP, telecentric', icon: 'camTele', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, telecentric, measurement, gauging, ống kính telecentric, đo kích thước', p: { lens: 'tele', resX: 2448, resY: 2048, bw: 29, bh: 29, bl: 42, wd: 110, fw: 17, fh: 14, dof: 3 } },
  { id: 'lsc2k', type: 'camera', name: 'Line-Scan Camera 2k', sub: '150 mm line · 2048 px, 26 kHz', icon: 'camLine', group: 'Cameras', tags: 'linescan, line scan, line-scan camera, encoder, quét dòng, camera quét dòng, 2k', p: { kind: 'line', resX: 2048, px: 7.04, lr: 26, bw: 62, bh: 62, bl: 46.6, wd: 300, fw: 150, trig: 'pass' } },
  { id: 'lsc4k', type: 'camera', name: 'Line-Scan Camera 4k', sub: '300 mm line · 4096 px, 26 kHz', brand: 'Teledyne DALSA', model: 'LA-GM-04K08A', icon: 'camLine', group: 'Cameras', tags: 'linescan, line scan, line-scan camera, encoder, quét dòng, camera quét dòng, 4k, Linea', p: { kind: 'line', resX: 4096, px: 7.04, lr: 26, bw: 62, bh: 62, bl: 46.6, wd: 400, fw: 300, trig: 'pass' } },
  { id: 'lsc8k', type: 'camera', name: 'Line-Scan Camera 8k', sub: '600 mm line · 8192 px, 40 kHz', icon: 'camLine', group: 'Cameras', tags: 'linescan, line scan, line-scan camera, encoder, quét dòng, camera quét dòng, 8k, web inspection', p: { kind: 'line', resX: 8192, px: 5, lr: 40, bw: 76, bh: 76, bl: 50, wd: 700, fw: 600, trig: 'pass' } },
  { id: 'ring', type: 'light', name: 'Ring Light', sub: 'Ø120 mm', icon: 'ring', group: 'Lighting', tags: 'ring light, light, LED, illumination, đèn, chiếu sáng, đèn vòng, bề mặt mờ, nhãn' },
  { id: 'ringS', type: 'light', name: 'Small Ring Light', sub: 'Ø70 mm · white', icon: 'ring', group: 'Lighting', tags: 'ring light, small, light, LED, illumination, đèn, chiếu sáng, đèn vòng nhỏ', p: { D: 70, Di: 32, H: 20, wd: 100 } },
  { id: 'lowAng', type: 'light', name: 'Low-Angle Ring Light', sub: 'Ø130 × 18 mm · red 625 nm, dark field', icon: 'lowangle', group: 'Lighting', tags: 'dark field, low angle, light, LED, illumination, đèn, chiếu sáng, red, chiếu góc thấp, trường tối, khắc, dập nổi, trầy xước, cạnh', p: { kind: 'lowangle', D: 130, Di: 90, H: 18, wd: 20, col: 'red' } },
  { id: 'dome', type: 'light', name: 'Dome Light', sub: 'Ø150 × 90 mm · white, diffuse', icon: 'dome', group: 'Lighting', tags: 'dome, diffuse, cloudy day, light, LED, illumination, đèn, chiếu sáng, đèn vòm, khuếch tán, bề mặt cong, bóng, lá nhôm', p: { kind: 'dome', D: 150, Di: 25, H: 90, wd: 30 } },
  { id: 'fdome', type: 'light', name: 'Flat Dome Light', sub: '100 × 100 × 30 mm · white', icon: 'flatdome', group: 'Lighting', tags: 'flat dome, diffuse, light, LED, illumination, đèn, chiếu sáng, đèn vòm phẳng, bề mặt phẳng bóng', p: { kind: 'flatdome', L: 100, W: 100, H: 30, Di: 25, wd: 80 } },
  { id: 'coax', type: 'light', name: 'Coaxial Light', sub: '60 × 60 mm · white', icon: 'coaxial', group: 'Lighting', tags: 'coaxial, on-axis, light, LED, illumination, đèn, chiếu sáng, đèn đồng trục, khắc laser, kim loại bóng', p: { kind: 'coaxial', L: 60, wd: 60 } },
  { id: 'back', type: 'light', name: 'Backlight', sub: '200 × 150 × 20 mm · white', color: '#3a3f45', icon: 'backlight', group: 'Lighting', tags: 'backlight, silhouette, light, LED, illumination, đèn, chiếu sáng, đèn nền, chiếu ngược, đo biên dạng, lỗ, đo kích thước', p: { kind: 'back', L: 200, W: 150, H: 20 } },
  { id: 'bar', type: 'light', name: 'Bar Light', sub: '200 × 30 mm · white, tilt 30°', icon: 'bar', group: 'Lighting', tags: 'bar light, angled, light, LED, illumination, đèn, chiếu sáng, đèn thanh, chiếu xiên', p: { kind: 'bar', L: 200, W: 30, H: 25, tilt: 30, wd: 150 } },
  { id: 'spot', type: 'light', name: 'Spot Light', sub: 'Ø30 mm · blue 470 nm', icon: 'spot', group: 'Lighting', tags: 'spot, light, LED, illumination, đèn, chiếu sáng, blue, đèn chiếu điểm, vùng nhỏ', p: { kind: 'spot', D: 30, H: 60, wd: 100, col: 'blue' } },
  { id: 'lineL', type: 'light', name: 'Line Light', sub: '300 × 40 mm · white, for line scan', icon: 'linelight', group: 'Lighting', tags: 'line light, line scan, linescan, light, LED, illumination, đèn, chiếu sáng, đèn dải, đèn quét dòng', p: { kind: 'line', L: 300, W: 40, H: 55, wd: 100 } },
  { id: 'eye', type: 'sensor', name: 'Photo Eye', sub: 'Beam 400 mm across the belt' },
  { id: 'pusher', type: 'pusher', name: 'Reject Pusher', sub: '300 mm stroke, 600 mm/s' },
  { id: 'box', type: 'product', name: 'Box Product', sub: '120 × 100 × 80 mm' },
  { id: 'can', type: 'product', name: 'Cylinder Product', sub: 'Ø80 × 120 mm', p: { shape: 'cyl', L: 80, H: 120 }, color: '#c0c6cc' },
];

export const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function newItem(type, over = {}) {
  const T = TYPES[type];
  return { id: uid(), type, name: over.name || T.label, brand: over.brand || '', model: over.model || '', color: over.color || T.color,
    pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { ...T.p, ...(over.p || {}) },
    ...(type === 'part' ? { part: over.part ? fixPart(over.part) : defaultPart() } : {}),
    ...(type === 'custom' ? { def: fixDef(over.def) } : {}),
    ...(type === 'cad' ? { src: String(over.src || ''), body: Math.max(0, Math.round(+over.body || 0)) } : {}) };
}

// A designed component's definition: { items: parts, mates, drivers }, cleaned for files and the library.
export function fixDef(def) {
  const d = def && typeof def === 'object' ? def : {};
  const items = (Array.isArray(d.items) ? d.items : []).filter(i => i && (i.type === 'part' || i.type === 'cad')).map(fixItem).filter(Boolean).map(i => ({ ...i, parent: null }));
  const ids = new Set(items.map(i => i.id));
  const mount = d.mount && ids.has(String(d.mount.part)) && d.mount.f && typeof d.mount.f === 'object' && String(d.mount.f.id) === String(d.mount.part) ? { mount: { part: String(d.mount.part), f: d.mount.f } } : {};
  const subs = fixSubs(d.subs, items);
  // an assembly kept as a library component keeps its exploded view and saved positions
  const ex = fixExplode(d.explode, items), pos = fixPositions(d.positions, items);
  return { items, mates: fixMates(d.mates, ids), drivers: fixDrivers(d.drivers, ids), ...mount, ...(subs.length ? { subs } : {}), ...(ex ? { explode: ex } : {}), ...(pos.length ? { positions: pos } : {}) };
}
// What a library component says about itself (as a catalogue entry does): category, description,
// manufacturer, part number and search tags. Short plain strings.
export function fixMeta(m) {
  const o = {}, s = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  if (!m || typeof m !== 'object') return o;
  for (const [k, n] of [['cat', 40], ['maker', 60], ['pn', 60], ['tags', 160]]) { const v = s(m[k], n); if (v) o[k] = v; }
  const d = String(m.desc ?? '').trim().slice(0, 600); if (d) o.desc = d;
  return o;
}

// Default colours of earlier versions, mapped to the current defaults so old files get the new look.
const OLDCOL = {
  conveyor: { '#9aa4ae': '#56a7c8', '#b9c0c7': '#56a7c8' }, rotary: { '#a9b8c9': '#bfc5cb' }, linear: { '#2f6fd1': '#cfd4d9', '#7b8794': '#9aa1a9' },
  base: { '#8d969f': '#b9c0c7' }, post: { '#8d969f': '#b9c0c7' }, arm: { '#b7bfc8': '#b9c0c7' }, camera: { '#30363d': '#2b2e33' },
  light: { '#d9dde2': '#2b2e33' }, product: { '#e8833a': '#b98b5e', '#3aa36b': '#c0c6cc' },
};
// A parameter whose default is a number, saved as a numeric string by an old or hand-edited file ("300"), is read
// as that number, so the document (and sim.line.get) gives numbers, as the Properties panel and the API write them.
const NUMSTR = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;
// A yes / no option (values 0 and 1, as run or show) saved as true / false by a hand-edited file is read as 1 / 0.
// A number parameter whose value is not a number at all ('abc', '', null, an object, a string like '12px' or '1e999')
// falls back to the type's default, so the component draws (no NaN geometry) and get → update works; the names of
// the parameters so set are kept in FIXED ({ id, name, param }) for the Open message and loadDocument's result
// (fixedNumbers() takes them).
const FIXED = [];
export function fixedNumbers() { const a = FIXED.slice(); FIXED.length = 0; return a; }
function fixParams(T, p, name, id) {
  const o = { ...T.p, ...(p && typeof p === 'object' && !Array.isArray(p) ? p : {}) };
  const opts = Object.fromEntries([...T.size, ...T.motion, ...(T.feed || []), ...(T.insp || [])].filter(f => f.opts).map(f => [f.k, f.opts.map(x => x[0])]));
  for (const [k, d] of Object.entries(T.p)) {
    // a choice saved with a value that is not one of its options (a hand-edited kind: 'xyz') falls back to the default
    if (typeof d === 'string' && opts[k]) { if (!opts[k].includes(o[k])) { FIXED.push({ id, name, param: k }); o[k] = d; } continue; }
    if (typeof d !== 'number') continue;
    if (typeof o[k] === 'boolean' && opts[k] && opts[k].includes(0) && opts[k].includes(1)) { o[k] = o[k] ? 1 : 0; continue; }
    if (typeof o[k] === 'string' && NUMSTR.test(o[k]) && Number.isFinite(+o[k])) o[k] = +o[k];
    if (typeof o[k] !== 'number' || !Number.isFinite(o[k])) { FIXED.push({ id, name, param: k }); o[k] = d; }
  }
  return o;
}
export function fixItem(i) {
  const T = TYPES[i && i.type];
  if (!T) return null;
  const oc = c => (typeof c === 'string' && OLDCOL[i.type] && OLDCOL[i.type][c.toLowerCase()]) || c;
  if (i.color) i = { ...i, color: oc(i.color) };
  if (i.type === 'conveyor' && i.p && String(i.p.fColor).toLowerCase() === '#e8833a') i = { ...i, p: { ...i.p, fColor: '#b98b5e' } };
  const num3 = a => Array.isArray(a) && a.length === 3 ? a.map(x => +x || 0) : [0, 0, 0];
  const id = String(i.id || uid());
  return { id, type: i.type, name: String(i.name ?? T.label), brand: String(i.brand ?? ''), model: String(i.model ?? ''),
    color: /^#[0-9a-f]{6}$/i.test(i.color) ? i.color : T.color, pos: num3(i.pos), rot: num3(i.rot),
    parent: i.parent && i.parent.id ? { id: String(i.parent.id), mount: T && i.parent.mount ? String(i.parent.mount) : '' } : null,
    p: fixParams(T, i.p, String(i.name ?? T.label), id), ...(i.spawned ? { spawned: 1 } : {}), ...(i.fixed ? { fixed: 1 } : {}), ...(i.csys ? { csys: 1 } : {}), ...(i.hidden ? { hidden: 1 } : {}), ...(i.sup ? { sup: 1 } : {}), ...(i.sub ? { sub: String(i.sub) } : {}), ...(Number.isFinite(i.arr) ? { arr: +i.arr } : {}),
    ...(i.type === 'part' ? { part: fixPart(i.part) } : {}), ...(i.type === 'custom' ? { def: fixDef(i.def) } : {}),
    ...(i.type === 'custom' && i.lib ? { lib: String(i.lib), ...(Number.isFinite(+i.libv) && +i.libv > 0 ? { libv: +i.libv } : {}) } : {}),
    ...(i.type === 'cad' ? { src: String(i.src || ''), body: Math.max(0, Math.round(+i.body || 0)) } : {}),
    // a part of a library component inserted into an assembly: the copy (sub-assembly id) and its part in the entry
    ...(i.type === 'cad' && i.lref && i.lref.i ? { lref: { s: String(i.lref.s || ''), i: String(i.lref.i) } } : {}) };
}
