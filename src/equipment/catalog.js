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

// F: a number field. o.min / o.maxV: the smallest / largest value (o.max: { k, d }, at most another field + d);
// o.int: whole numbers only (a count: teeth, pixels); o.kinds: the kinds (p.kind) it is for.
const F = (k, l, u, o = {}) => ({ k, l, u, ...o });
const SEL = (k, l, opts, o = {}) => ({ k, l, opts, ...o });

// The sensor kinds each sensor field is for (kinds.js SENSOR_KINDS): two-ended beams, one-sided lenses, those that may
// look down, every kind with a geometry (not the encoder and the cylinder switch), every kind with an output stage.
const S_BEAM2 = ['retro', 'thru', 'fiber'], S_ONE = ['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser', 'limit'], S_DOWN = ['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser'];
const S_GEO = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'limit'];
const S_OUT = [...S_GEO, 'cylsw'];
// Product materials (product mat, a feeder's fMat): what an inductive or capacitive sensor sees (sensors.js MAT_IND, MAT_CAP).
export const MATS = [['card', 'Cardboard / paper'], ['plastic', 'Plastic'], ['wood', 'Wood'], ['glass', 'Glass'], ['steel', 'Steel (ferrous metal)'], ['alu', 'Aluminium (non-ferrous metal)']];

// Drive (round 9) of a conveyor, linear axis or rotary table: its own speed field ('set', as before), or the motor and
// gearboxes attached to it (simulation/drive.js: speed from the motor speed, the gear ratios and its transmission field).
const DRIVE = () => SEL('drive', 'Drive', [['set', 'Speed set here'], ['motor', 'By the attached motor']]);

export const TYPES = {
  conveyor: {
    label: 'Conveyor', cat: 'Motion', color: '#56a7c8', mount: 'belt', mountLabel: 'Belt surface',
    sub: 'Carries products, with a built-in feeder',
    p: { L: 1500, W: 300, H: 750, style: 'belt', run: 1, v: 150, dir: 1, end: 'stop', feed: 0, fShape: 'box', fL: 120, fW: 100, fH: 80, fColor: '#b98b5e', fMat: 'card', ngEvery: 0, drive: 'set', drum: 100 },
    size: [SEL('style', 'Style', [['belt', 'Belt conveyor'], ['roller', 'Roller conveyor']]), F('L', 'Length', 'mm', { min: 200 }), F('W', 'Belt width', 'mm', { min: 50 }), F('H', 'Belt height', 'mm', { min: 50 })],
    motion: [
      DRIVE(),
      F('drum', 'Drive drum diameter', 'mm', { min: 10, show: p => p.drive === 'motor', hint: 'Belt speed = drum turns per second × π × this (for a roller conveyor: the driven roller diameter)' }),
      SEL('run', 'State', [[1, 'Running'], [0, 'Stopped']], { num: 1 }),
      F('v', 'Belt speed', 'mm/s', { min: 0, show: p => p.drive !== 'motor' }),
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
      SEL('fMat', 'Product material', MATS, { show: p => p.feed > 0 }),
      F('ngEvery', 'Every N-th product is NG', '', { min: 0, int: 1, hint: '0 = all good; 3 = every 3rd product fed is defective (NG)', show: p => p.feed > 0 }),
    ],
  },
  rotary: {
    label: 'Rotary Table', cat: 'Motion', color: '#bfc5cb', mount: 'plate', mountLabel: 'Table top',
    sub: 'Continuous, indexing or oscillating',
    p: { D: 500, H: 180, mode: 'index', w: 90, acc: 360, step: 90, dwell: 1, dir: 1, A: 0, B: 180, delay: 0, out: 0, drive: 'set', itab: 1 },
    size: [F('D', 'Table diameter', 'mm', { min: 50 }), F('H', 'Height', 'mm', { min: 40 })],
    motion: [
      DRIVE(),
      F('itab', 'Table reduction ratio', '', { min: 1, show: p => p.drive === 'motor' && p.mode !== 'stop', hint: 'The table\'s own gearing from its input shaft to the plate: 1 = direct drive; cam indexers and worm tables 10 to 90' }),
      SEL('mode', 'Motion type', [['index', 'Indexing'], ['cont', 'Continuous'], ['osc', 'Oscillate between 2 angles'], ['trig', 'Triggered (index on Line Logic)'], ['stop', 'Stationary']]),
      F('A', 'Start angle', '°', { show: p => p.mode !== 'osc' }),
      F('A', 'Angle A', '°', { show: p => p.mode === 'osc' }),
      F('B', 'Angle B', '°', { show: p => p.mode === 'osc' }),
      F('step', 'Index angle', '°', { min: 1, show: p => p.mode === 'index' || p.mode === 'trig' }),
      F('w', 'Rotation speed', '°/s', { min: 0, show: p => p.mode !== 'stop' && p.drive !== 'motor' }),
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
    p: { orient: 'h', L: 800, Lc: 160, W: 100, Hb: 70, mode: 'recip', A: -250, B: 250, v: 250, acc: 1000, dA: 0.5, dB: 0.5, delay: 0, drive: 'set', lead: 10 },
    size: [
      SEL('orient', 'Orientation', [['h', 'Horizontal (travels along X)'], ['v', 'Vertical (travels along Z)']]),
      F('L', 'Body length', 'mm', { min: 150 }), F('Lc', 'Carriage length', 'mm', { min: 30, max: { k: 'L', d: -10 }, hint: 'At most L − 10 (the carriage stays on the body)' }),
      F('W', 'Body width', 'mm', { min: 20 }), F('Hb', 'Body height', 'mm', { min: 20 }),
    ],
    motion: [
      DRIVE(),
      F('lead', 'Travel per revolution', 'mm', { min: 0.1, show: p => p.drive === 'motor' && p.mode !== 'stop', hint: 'Ball screw lead (5, 10, 20 mm), or for a belt axis the drive pulley circumference (π × pitch diameter)' }),
      SEL('mode', 'Motion type', [['recip', 'Back and forth A ↔ B'], ['once', 'Once from A → B'], ['trig', 'Triggered (Go to A / B on Line Logic)'], ['stop', 'Stay at A']]),
      F('A', 'Position A', 'mm', { hint: 'From the body centre, within ±(L − Lc)/2: past that the carriage stops at the end of its travel' }),
      F('B', 'Position B', 'mm', { hint: 'From the body centre, within ±(L − Lc)/2', show: p => p.mode !== 'stop' }),
      F('v', 'Speed', 'mm/s', { min: 0, show: p => p.mode !== 'stop' && p.drive !== 'motor' }),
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
  // ---- Mechanical library: static parametric models of catalogue parts (to move one, mount it on a Linear Axis, a
  // Pneumatic Cylinder or a Rotary Table; the air cylinder, the gripper and the vacuum cup act when a program switches
  // their valve, round 10). grp: the library sub-group. Origin on the bottom face, except
  // the gripper and the vacuum cup, which hang from their top face (body along −Z). Sizes as the catalogues give them.
  profile: {
    label: 'Aluminium Profile', cat: 'Mechanical', grp: 'Frame and Profiles', color: '#c3c9cf', mount: 'top', mountLabel: 'Top',
    sub: 'T-slot extrusion, 20 to 45 series',
    p: { ser: '4040', L: 1000, orient: 'z' },
    size: [SEL('ser', 'Series', [['2020', '20 × 20, slot 6'], ['3030', '30 × 30, slot 8'], ['4040', '40 × 40, slot 8'], ['4545', '45 × 45, slot 10'], ['4080', '40 × 80, slot 8']]),
      F('L', 'Length', 'mm', { min: 20 }),
      SEL('orient', 'Orientation', [['z', 'Vertical (along Z)'], ['x', 'Lying along X'], ['y', 'Lying along Y']])],
    motion: [],
  },
  angle: {
    label: 'Corner Bracket', cat: 'Mechanical', grp: 'Frame and Profiles', color: '#c3c9cf', mount: null,
    sub: 'Die-cast L bracket for profiles',
    p: { S: 40 },
    size: [SEL('S', 'Size (profile series)', [[20, '20 × 20 × 20 mm'], [30, '30 × 30 × 30 mm'], [40, '40 × 40 × 40 mm'], [45, '45 × 45 × 45 mm']], { num: 1 })],
    motion: [],
  },
  foot: {
    label: 'Levelling Foot', cat: 'Mechanical', grp: 'Frame and Profiles', color: '#2b2e33', mount: 'top', mountLabel: 'Stud top',
    sub: 'Swivel base with a threaded stud',
    p: { M: 16 },
    size: [SEL('M', 'Thread', [[12, 'M12 · base Ø50, stud 60 mm'], [16, 'M16 · base Ø80, stud 80 mm'], [20, 'M20 · base Ø100, stud 100 mm']], { num: 1 })],
    motion: [],
  },
  caster: {
    label: 'Caster', cat: 'Mechanical', grp: 'Frame and Profiles', color: '#2b2e33', mount: 'top', mountLabel: 'Top plate',
    sub: 'Swivel caster with a top plate',
    p: { D: 100 },
    size: [SEL('D', 'Wheel diameter', [[75, 'Ø75 · 100 mm high'], [100, 'Ø100 · 128 mm high'], [125, 'Ø125 · 155 mm high']], { num: 1 })],
    motion: [],
  },
  fence: {
    label: 'Safety Fence Panel', cat: 'Mechanical', grp: 'Frame and Profiles', color: '#e8b000', mount: null,
    sub: 'Machine guard: two posts and a wire mesh',
    p: { W: 1000, H: 2000, clear: 100 },
    size: [F('W', 'Width (post to post)', 'mm', { min: 200 }), F('H', 'Height', 'mm', { min: 300 }), F('clear', 'Gap under the mesh', 'mm', { min: 0 })],
    motion: [],
  },
  guide: {
    label: 'Linear Guide', cat: 'Mechanical', grp: 'Linear Motion', color: '#bcc1c7', mount: 'top', mountLabel: 'Block top',
    sub: 'Profile rail with one or two blocks',
    p: { size: 20, L: 600, x: 0, blocks: 1 },
    size: [SEL('size', 'Size', [[15, '15 · rail 15 × 15, block 34 × 61.4'], [20, '20 · rail 20 × 17.5, block 44 × 77.5'], [25, '25 · rail 23 × 22, block 48 × 84'], [30, '30 · rail 28 × 26, block 60 × 97.4']], { num: 1 }),
      F('L', 'Rail length', 'mm', { min: 100 }),
      F('x', 'Block position', 'mm', { hint: 'From the rail centre along X; the blocks stay on the rail' }),
      SEL('blocks', 'Blocks', [[1, '1 block'], [2, '2 blocks']], { num: 1 })],
    motion: [],
  },
  screw: {
    label: 'Ball Screw', cat: 'Mechanical', grp: 'Linear Motion', color: '#3a3f45', mount: 'top', mountLabel: 'Nut top',
    sub: 'Screw with a flanged nut and end supports',
    p: { d: 16, lead: 5, L: 500, x: 0 },
    size: [SEL('d', 'Screw diameter', [[12, 'Ø12'], [16, 'Ø16'], [20, 'Ø20'], [25, 'Ø25']], { num: 1 }),
      SEL('lead', 'Lead', [[5, '5 mm per turn'], [10, '10 mm per turn']], { num: 1 }),
      F('L', 'Screw length', 'mm', { min: 100 }),
      F('x', 'Nut position', 'mm', { hint: 'From the screw centre along X; the nut stays between the supports' })],
    motion: [],
  },
  servo: {
    label: 'Servo Motor', cat: 'Mechanical', grp: 'Motors and Gearboxes', color: '#2b2e33', mount: 'top', mountLabel: 'Body top',
    sub: 'AC servo, 100 W to 1.5 kW, gearbox option; drives a conveyor, axis or table',
    p: { F: 60, gb: 'none', ratio: 10, rpm: 3000 },
    size: [SEL('F', 'Flange size', [[40, '40 mm · 100 W, Ø8 shaft'], [60, '60 mm · 400 W, Ø14 shaft'], [80, '80 mm · 750 W, Ø19 shaft'], [130, '130 mm · 1.5 kW, Ø22 shaft']], { num: 1 }),
      SEL('gb', 'Gearbox', [['none', 'None'], ['pl', 'Planetary gearbox']]),
      SEL('ratio', 'Gear ratio', [[3, '3:1'], [5, '5:1'], [10, '10:1'], [20, '20:1 (2-stage)'], [50, '50:1 (2-stage)']], { num: 1, show: p => p.gb === 'pl' })],
    motion: [F('rpm', 'Motor speed', 'rpm', { min: 0, maxV: 6000, hint: 'The speed it runs at while it drives (rated 3000 rpm; frame 130: 2000 rpm, max 3000)' })],
  },
  // Motors and gearboxes (round 9; equipment/drives.js has their data, simulation/drive.js the chains): a motor and its
  // gearboxes mounted on one another (Moves with) drive the conveyor, axis or table they hang from when its Drive is
  // 'By the attached motor'. They lie along X: mounting / input face at x 0, shaft towards +X.
  motor: {
    label: 'Motor', cat: 'Mechanical', grp: 'Motors and Gearboxes', color: '#4f6d8a', mount: null,
    sub: 'AC induction motor (IEC) or stepper motor (NEMA)',
    p: { kind: 'ac', P: 0.75, poles: 4, mnt: 'B3', hz: 50, vfd: 0, fo: 50, st: '23L', step: 1.8, ms: 8, fp: 8 },
    size: [SEL('kind', 'Motor type', [['ac', 'AC induction motor (IEC, 3-phase)'], ['step', 'Stepper motor (NEMA, microstep driver)']]),
      SEL('P', 'Rated power', [0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5].map(v => [v, v + ' kW']), { num: 1, u: 'kW', kinds: ['ac'] }),
      SEL('poles', 'Poles', [[2, '2-pole (≈ 3000 rpm at 50 Hz)'], [4, '4-pole (≈ 1500 rpm)'], [6, '6-pole (≈ 1000 rpm)']], { num: 1, kinds: ['ac'] }),
      SEL('mnt', 'Mounting', [['B3', 'B3 foot'], ['B5', 'B5 flange (FF)'], ['B14', 'B14 face (FT)']], { kinds: ['ac'] }),
      SEL('st', 'Size', [['17S', 'NEMA 17 · 42 × 34 mm, 0.26 Nm'], ['17M', 'NEMA 17 · 42 × 40 mm, 0.42 Nm'], ['17L', 'NEMA 17 · 42 × 48 mm, 0.55 Nm'], ['23S', 'NEMA 23 · 57 × 56 mm, 1.26 Nm'],
        ['23L', 'NEMA 23 · 57 × 76 mm, 1.89 Nm'], ['34S', 'NEMA 34 · 86 × 80 mm, 4.5 Nm'], ['34L', 'NEMA 34 · 86 × 118 mm, 8.5 Nm']], { kinds: ['step'] }),
      SEL('step', 'Step angle', [[1.8, '1.8° (200 steps/rev)'], [0.9, '0.9° (400 steps/rev)']], { num: 1, kinds: ['step'] })],
    motion: [
      SEL('hz', 'Mains frequency', [[50, '50 Hz'], [60, '60 Hz']], { num: 1, kinds: ['ac'] }),
      SEL('vfd', 'Speed control', [[0, 'Direct on line (mains)'], [1, 'Inverter (VFD)']], { num: 1, kinds: ['ac'] }),
      F('fo', 'Inverter output frequency', 'Hz', { min: 1, maxV: 120, show: p => +p.vfd === 1, kinds: ['ac'] }),
      SEL('ms', 'Microstepping', [1, 2, 4, 8, 16, 32, 64, 128, 256].map(n => [n, n === 1 ? '1 (full step)' : '1/' + n]), { num: 1, kinds: ['step'] }),
      F('fp', 'Pulse frequency', 'kHz', { min: 0, maxV: 500, kinds: ['step'], hint: 'Speed = 60 × pulses per second ÷ (steps per revolution × microsteps)' }),
    ],
  },
  gearbox: {
    label: 'Gearbox', cat: 'Mechanical', grp: 'Motors and Gearboxes', color: '#3a4048', mount: null,
    sub: 'Planetary, worm, helical or bevel-helical reducer',
    p: { kind: 'pl', ratio: 10, eff: 0, F: 60, a: 50, sz: 2 },
    size: [SEL('kind', 'Gearbox type', [['pl', 'Planetary (inline)'], ['worm', 'Worm (right angle)'], ['helical', 'Helical (inline)'], ['bevel', 'Bevel-helical (right angle)']]),
      F('ratio', 'Gear ratio', '', { min: 1, maxV: 1000, hint: 'Input turns per output turn (i): 10 for 10:1; any value, as the catalogue gives it' }),
      F('eff', 'Efficiency', '%', { min: 0, maxV: 100, hint: '0 = typical for the type and ratio' }),
      SEL('F', 'Size (flange)', [[42, '42 · 15 Nm, Ø10 shaft'], [60, '60 · 40 Nm, Ø14 shaft'], [90, '90 · 120 Nm, Ø22 shaft'], [115, '115 · 280 Nm, Ø32 shaft'], [142, '142 · 550 Nm, Ø40 shaft']], { num: 1, kinds: ['pl'] }),
      SEL('a', 'Size (centre distance)', [[30, '030 · 20 Nm'], [40, '040 · 45 Nm'], [50, '050 · 85 Nm'], [63, '063 · 150 Nm'], [75, '075 · 250 Nm'], [90, '090 · 400 Nm'], [110, '110 · 700 Nm']], { num: 1, kinds: ['worm'] }),
      SEL('sz', 'Size', [[1, '1 · 85 Nm, Ø20 shaft'], [2, '2 · 200 Nm, Ø25'], [3, '3 · 400 Nm, Ø35'], [4, '4 · 820 Nm, Ø40'], [5, '5 · 1550 Nm, Ø50']], { num: 1, kinds: ['helical', 'bevel'] })],
    motion: [],
  },
  coupling: {
    label: 'Flexible Coupling', cat: 'Mechanical', grp: 'Drives and Transmission', color: '#c3c9cf', mount: null,
    sub: 'Jaw coupling with an elastomer spider',
    p: { D: 25 },
    size: [SEL('D', 'Outer diameter', [[20, 'Ø20 × 30 mm'], [25, 'Ø25 × 34 mm'], [32, 'Ø32 × 40 mm'], [40, 'Ø40 × 50 mm']], { num: 1 })],
    motion: [],
  },
  bearing: {
    label: 'Pillow Block Bearing', cat: 'Mechanical', grp: 'Drives and Transmission', color: '#7d858d', mount: null,
    sub: 'Cast housing with a ball bearing insert (UCP)',
    p: { d: 25 },
    size: [SEL('d', 'Shaft diameter', [[20, 'Ø20 · UCP204'], [25, 'Ø25 · UCP205'], [30, 'Ø30 · UCP206'], [35, 'Ø35 · UCP207']], { num: 1 })],
    motion: [],
  },
  belt: {
    label: 'Timing Belt Drive', cat: 'Mechanical', grp: 'Drives and Transmission', color: '#c3c9cf', mount: null,
    sub: 'Two HTD 5M pulleys and the belt',
    p: { z1: 20, z2: 40, C: 300, bw: 15 },
    size: [F('z1', 'Teeth, first pulley', '', { min: 10, int: 1, hint: 'Pitch diameter = teeth × 5 / π (HTD 5M)' }), F('z2', 'Teeth, second pulley', '', { min: 10, int: 1 }),
      F('C', 'Centre distance', 'mm', { min: 50 }), F('bw', 'Belt width', 'mm', { min: 5 })],
    motion: [],
  },
  aircyl: {
    label: 'Air Cylinder', cat: 'Mechanical', grp: 'Pneumatics and Handling', color: '#c3c9cf', mount: 'top', mountLabel: 'Rod end',
    sub: 'Compact or ISO 15552 cylinder, moved by a program',
    p: { style: 'iso', bore: 50, S: 200, ext: 0, valve: 'mono', v: 300 },
    size: [SEL('style', 'Style', [['compact', 'Compact (short body)'], ['iso', 'ISO 15552 (bore 32 to 63)']]),
      SEL('bore', 'Bore', [[12, 'Ø12'], [16, 'Ø16'], [20, 'Ø20'], [25, 'Ø25'], [32, 'Ø32'], [40, 'Ø40'], [50, 'Ø50'], [63, 'Ø63']], { num: 1 }),
      F('S', 'Stroke', 'mm', { min: 5 }),
      SEL('ext', 'Rod', [[1, 'Extended'], [0, 'Retracted']], { num: 1, hint: 'The rod at the start of a run; a program moves it (Program › Sequences: CYL.EXT)' })],
    // round 10: the rod moves when a program switches its valve (simulation/actuators.js)
    motion: [SEL('valve', 'Valve', [['mono', 'Single solenoid, spring return (5/2 monostable)'], ['bi', 'Double solenoid (5/2 bistable)']], { hint: 'Single: the rod extends while EXT is on and the spring returns it; double: EXT extends, RET retracts, each stays' }),
      F('v', 'Rod speed', 'mm/s', { min: 1, maxV: 3000, hint: 'Typical 50 to 500 mm/s' })],
  },
  gripper: {
    label: 'Parallel Gripper', cat: 'Mechanical', grp: 'Pneumatics and Handling', color: '#9aa1a9', mount: null,
    sub: 'Pneumatic 2-jaw gripper, hangs from its top face',
    p: { bore: 16, Lf: 30, open: 1, valve: 'mono', tj: 0.2, fo: 0 },
    size: [SEL('bore', 'Size (bore)', [[10, 'Ø10 · jaw stroke 4 mm'], [16, 'Ø16 · jaw stroke 6 mm'], [20, 'Ø20 · jaw stroke 10 mm'], [25, 'Ø25 · jaw stroke 14 mm']], { num: 1 }),
      F('Lf', 'Finger length', 'mm', { min: 5 }),
      SEL('open', 'Jaws', [[1, 'Open'], [0, 'Closed']], { num: 1, hint: 'The jaws at the start of a run; a program moves them (Program › Sequences: GR.CLOSE)' })],
    // round 10: the jaws move when a program switches their valve; closing on a product picks it (simulation/actuators.js)
    motion: [SEL('valve', 'Valve', [['mono', 'Single solenoid, spring return (5/2 monostable)'], ['bi', 'Double solenoid (5/2 bistable)']], { hint: 'Single: the jaws close while CLOSE is on and open when it is off; double: CLOSE closes, OPEN opens, each stays' }),
      F('tj', 'Jaw time', 's', { min: 0.01, maxV: 5, hint: 'Open to closed' }),
      F('fo', 'Finger opening', 'mm', { min: 0, maxV: 300, hint: '0 = the standard fingers; else custom fingers this far apart when open (a little wider than the part); they close by the jaw stroke' })],
  },
  cup: {
    label: 'Vacuum Cup', cat: 'Mechanical', grp: 'Pneumatics and Handling', color: '#2f3337', mount: null,
    sub: 'Suction cup on a threaded holder, hangs from its top',
    p: { D: 30, style: 'flat', hl: 40 },
    size: [SEL('D', 'Cup diameter', [[10, 'Ø10'], [20, 'Ø20'], [30, 'Ø30'], [40, 'Ø40'], [50, 'Ø50']], { num: 1 }),
      SEL('style', 'Cup style', [['flat', 'Flat'], ['bellows', 'Bellows (1.5 folds)']]),
      F('hl', 'Holder length', 'mm', { min: 5 })],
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
      F('resX', 'Sensor pixels across', 'px', { min: 64, int: 1 }), F('resY', 'Sensor pixels down', 'px', { min: 1, int: 1, kinds: ['area', 'smart'] }),
      F('px', 'Pixel size', 'µm', { min: 1 }), F('lr', 'Max line rate', 'kHz', { min: 0.1, kinds: ['line'] }),
      SEL('sync', 'Line trigger', [['enc', 'Encoder (square pixels at any belt speed)'], ['free', 'Free-run at the max line rate']], { kinds: ['line'] }),
      SEL('lens', 'Lens', [['fa', 'Standard FA (C-mount)'], ['tele', 'Telecentric']], { kinds: ['area'] }),
      F('bw', 'Body width', 'mm', { min: 10 }), F('bh', 'Body height', 'mm', { min: 10 }), F('bl', 'Body length', 'mm', { min: 10, maxV: 90, hint: 'At most 90: the lens front stays 100 mm under the origin' })],
    motion: [],
    // Inspection during a run: which products are whole inside the field of view and in focus when it fires; a
    // line-scan camera images each product once it has crossed the whole scan line
    insp: [
      // an option's third element lists the kinds it is for (the Properties panel offers it to those only); alt: the
      // option that does the same for the other kinds (a file that gives a line-scan camera 'every' opens with 'pass')
      SEL('trig', 'Trigger', [['off', 'Off (no inspection)'], ['every', 'Every period', ['area', 'smart']], ['logic', 'By Line Logic'], ['pass', 'Each product that passes (line scan)', ['line']]], { alt: { every: 'pass', pass: 'every' } }),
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
  // Sensor (round 8): one type with 14 real kinds (src/equipment/kinds.js SENSOR_KINDS), as cameras and lights have
  // kinds. The default kind 'retro' is the photo eye of earlier versions (a light beam to a reflector, ON while a
  // product breaks it): an old item with no kind opens as it, with its L, dir, h and show. The other kinds: through-beam,
  // diffuse (background suppression), fibre-optic, fork, colour, inductive and capacitive proximity, ultrasonic and
  // laser distance, light curtain, rotary encoder, cylinder switch and limit switch (src/simulation/sensors.js,
  // world.js updateSensors). `insp` holds the output stage (NO / NC, delays, PNP / NPN), shown as Properties › Output.
  sensor: {
    label: 'Sensor', cat: 'Sensors and Actuators', color: '#e0a526', mount: null,
    sub: 'Photoelectric, proximity, distance, light curtain, encoder, cylinder and limit switches',
    p: { L: 400, dir: 'y', h: 40, show: 1, kind: 'retro', gap: 50, off: 55, Sn: 150, M: 18, face: 'flush', rMin: 30, rMax: 300, sp: 0, Hc: 300, pitch: 10,
      ppr: 1000, wheel: 200, outEvery: 0, at: 'B', tol: 3, tcol: '#b98b5e', ctol: 15, out: 'no', ton: 0, toff: 0, io: 'pnp' },
    size: [SEL('kind', 'Sensor type', [['retro', 'Photoelectric, retro-reflective (reflector)'], ['thru', 'Photoelectric, through-beam (emitter + receiver)'],
      ['diffuse', 'Photoelectric, diffuse with background suppression'], ['fiber', 'Fibre-optic (amplifier + fibre heads)'], ['fork', 'Fork / slot sensor (U-shaped)'],
      ['color', 'Colour sensor'], ['ind', 'Inductive proximity (metal only)'], ['cap', 'Capacitive proximity (any material)'], ['ultra', 'Ultrasonic distance'],
      ['laser', 'Laser distance / displacement'], ['curtain', 'Light curtain'], ['encoder', 'Rotary encoder with measuring wheel'],
      ['cylsw', 'Cylinder position switch (reed / magnetic)'], ['limit', 'Limit switch (roller lever)']]),
      F('L', 'Beam length', 'mm', { min: 10, kinds: [...S_BEAM2, 'curtain'], hint: 'Retro-reflective, through-beam, fibre: the beam runs from −L/2 to +L/2; light curtain: the distance between its two bars' }),
      F('gap', 'Slot width', 'mm', { min: 2, maxV: 300, kinds: ['fork'] }),
      F('off', 'Lens offset', 'mm', { min: 0, kinds: S_ONE, hint: 'The lens sits off before the origin (at −off along the beam direction) and looks past it; looking down, its post stands off beside it' }),
      SEL('dir', 'Beam direction', [['y', 'Across (local Y)'], ['x', 'Along (local X)'], ['z', 'Down (local −Z)', S_DOWN]], { alt: { z: 'y' }, kinds: S_GEO }),
      F('h', 'Beam height', 'mm', { min: 0, kinds: S_GEO, hint: 'Above the sensor origin (the surface it is mounted on): the beam, the sensing axis or the lens; light curtain: its lowest beam' }),
      F('Sn', 'Sensing distance', 'mm', { min: 1, kinds: ['diffuse', 'color'], hint: 'Diffuse: background suppression, nothing farther is seen' }),
      SEL('M', 'Barrel size', [[8, 'M8', ['ind']], [12, 'M12', ['ind', 'cap']], [18, 'M18'], [30, 'M30']], { num: 1, alt: { 8: 12, 12: 18 }, kinds: ['ind', 'cap', 'ultra'] }),
      SEL('face', 'Mounting', [['flush', 'Flush (shielded)'], ['nonflush', 'Non-flush (unshielded)']], { kinds: ['ind', 'cap'], hint: 'Non-flush reaches farther; flush can be embedded in metal' }),
      F('rMin', 'Measuring range, near', 'mm', { min: 0, kinds: ['ultra', 'laser'], hint: 'Blind zone: nothing nearer is measured' }),
      F('rMax', 'Measuring range, far', 'mm', { min: 1, kinds: ['ultra', 'laser'] }),
      F('sp', 'Switch point', 'mm', { min: 0, kinds: ['ultra', 'laser'], hint: 'The output is ON while the measured distance is at most this; 0 = ON whenever something is in range' }),
      F('Hc', 'Curtain height', 'mm', { min: 10, maxV: 2000, kinds: ['curtain'], hint: 'From the lowest to the highest beam' }),
      SEL('pitch', 'Beam pitch', [[5, '5 mm'], [10, '10 mm (finger protection, 14 mm)'], [20, '20 mm (hand protection, 24 mm)'], [25, '25 mm'], [40, '40 mm']], { num: 1, kinds: ['curtain'] }),
      SEL('ppr', 'Pulses per revolution', [100, 360, 500, 1000, 1024, 2048, 2500, 5000].map(n => [n, String(n)]), { num: 1, kinds: ['encoder'] }),
      SEL('wheel', 'Measuring wheel', [[200, '200 mm circumference (Ø63.7)'], [500, '500 mm circumference (Ø159.2)']], { num: 1, kinds: ['encoder'] }),
      F('outEvery', 'Output a pulse every', 'mm', { min: 0, kinds: ['encoder'], hint: 'Belt travel between two ON pulses of the output (for Line Logic: trigger a camera every N mm); 0 = count only' }),
      SEL('at', 'Switches at', [['A', 'Position A (retracted)'], ['B', 'Position B (extended)']], { kinds: ['cylsw'] }),
      F('tol', 'Switching window', 'mm', { min: 0.1, kinds: ['cylsw'], hint: 'ON while the piston is within ± this of the position (reed about ±3 mm, magnetoresistive about ±1 mm)' }),
      { k: 'tcol', l: 'Taught colour', color: 1, kinds: ['color'] },
      F('ctol', 'Colour tolerance', '%', { min: 1, maxV: 100, kinds: ['color'], hint: 'How far a product colour may be from the taught one (RGB distance, 100 % = black to white)' }),
      SEL('show', 'Show beam', [[1, 'Yes'], [0, 'No']], { num: 1, kinds: S_GEO })],
    motion: [],
    // the output stage (Properties › Output): applies to what the kind detects, the same for every kind
    insp: [
      SEL('out', 'Output', [['no', 'NO: ON while it detects'], ['nc', 'NC: ON while it detects nothing']], { kinds: S_OUT }),
      F('ton', 'On-delay', 's', { min: 0, kinds: S_OUT, hint: 'The output turns ON only after its condition has held this long' }),
      F('toff', 'Off-delay', 's', { min: 0, kinds: S_OUT, hint: 'The output stays ON this long after its condition ends (stretches short pulses)' }),
      SEL('io', 'Output type', [['pnp', 'PNP (sourcing)'], ['npn', 'NPN (sinking)']], { hint: 'A label for the wiring list; it does not change the simulation' }),
    ],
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
  // ---- Control systems (round 9): library models with real sizes. They do not change the simulation; Properties and
  // sim.line.get report the line's I/O against a PLC's inputs and outputs, and the line's cameras against an IPC's
  // GigE ports (src/simulation/control.js). Origin on the bottom face, front −Y, no mount.
  // PLC: modules stand on a DIN rail along +X: power supply (psu), CPU (cw wide), then the I/O modules (mw wide each).
  // Both kinds take built-in I/O and modules (as compact S7-1500 / NX1P CPUs do); the kind sets the look.
  plc: {
    label: 'PLC', cat: 'Control Systems', grp: 'PLC', color: '#3a4148', mount: null,
    sub: 'Compact or modular PLC on a DIN rail, with I/O modules',
    p: { kind: 'compact', cw: 110, H: 100, Dp: 75, mw: 45, di: 14, dq: 10, ai: 2, aq: 0, hs: 6,
      nDI: 0, cDI: 16, nDQ: 0, cDQ: 16, nAI: 0, cAI: 4, nAQ: 0, cAQ: 2, nHS: 0, nCM: 0, psu: 0 },
    size: [SEL('kind', 'PLC type', [['compact', 'Compact PLC (CPU with built-in I/O)'], ['modular', 'Modular PLC (CPU and I/O modules on a rail)']]),
      F('cw', 'CPU width', 'mm', { min: 20 }), F('H', 'Height', 'mm', { min: 40 }), F('Dp', 'Depth', 'mm', { min: 30 }), F('mw', 'Module width', 'mm', { min: 10 }),
      F('di', 'Built-in digital inputs', '', { min: 0, maxV: 256, int: 1 }), F('dq', 'Built-in digital outputs', '', { min: 0, maxV: 256, int: 1 }),
      F('ai', 'Built-in analog inputs', '', { min: 0, maxV: 256, int: 1 }), F('aq', 'Built-in analog outputs', '', { min: 0, maxV: 256, int: 1 }),
      F('hs', 'Built-in high-speed counters / pulse outputs', '', { min: 0, maxV: 16, int: 1 }),
      F('nDI', 'DI modules', '', { min: 0, maxV: 16, int: 1 }), SEL('cDI', 'Inputs per DI module', [8, 16, 32].map(n => [n, String(n)]), { num: 1, show: p => +p.nDI > 0 }),
      F('nDQ', 'DQ modules', '', { min: 0, maxV: 16, int: 1 }), SEL('cDQ', 'Outputs per DQ module', [8, 16, 32].map(n => [n, String(n)]), { num: 1, show: p => +p.nDQ > 0 }),
      F('nAI', 'AI modules', '', { min: 0, maxV: 16, int: 1 }), SEL('cAI', 'Inputs per AI module', [2, 4, 8].map(n => [n, String(n)]), { num: 1, show: p => +p.nAI > 0 }),
      F('nAQ', 'AQ modules', '', { min: 0, maxV: 16, int: 1 }), SEL('cAQ', 'Outputs per AQ module', [2, 4].map(n => [n, String(n)]), { num: 1, show: p => +p.nAQ > 0 }),
      F('nHS', 'High-speed counter modules', '', { min: 0, maxV: 8, int: 1, hint: '2 channels each' }),
      F('nCM', 'Communication modules', '', { min: 0, maxV: 8, int: 1, hint: 'PROFINET, EtherNet/IP, RS-485...: drawn and counted, no I/O' }),
      SEL('psu', 'Power supply module', [[0, 'No (external 24 V)'], [1, 'Yes, on the rail']], { num: 1 })],
    motion: [],
  },
  // Industrial PC: box (size class), panel PC / HMI (screen size), 19-inch rack (height units) or DIN-rail PC.
  ipc: {
    label: 'Industrial PC', cat: 'Control Systems', grp: 'Industrial PCs', color: '#5a6068', mount: null,
    sub: 'Box, panel (HMI), rack or DIN-rail industrial PC',
    p: { kind: 'box', cls: 'M', scr: 15.6, U: 4, cpu: 'i5', lan: 4, gpu: 0 },
    size: [SEL('kind', 'IPC type', [['box', 'Box IPC'], ['panel', 'Panel PC / HMI (touch screen)'], ['rack', 'Rack IPC (19-inch)'], ['din', 'DIN-rail IPC']]),
      SEL('cls', 'Size class', [['S', 'Mini fanless · 140 × 110 × 50 mm'], ['M', 'Fanless box · 210 × 150 × 70 mm'], ['L', 'Expansion box (GPU) · 240 × 260 × 120 mm']], { kinds: ['box'] }),
      SEL('scr', 'Screen size', [[7, '7"'], [10.1, '10.1"'], [12.1, '12.1" (4:3)'], [15.6, '15.6"'], [18.5, '18.5"'], [21.5, '21.5"']], { num: 1, kinds: ['panel'] }),
      SEL('U', 'Height (rack units)', [[1, '1U · 44 mm'], [2, '2U · 89 mm'], [4, '4U · 177 mm']], { num: 1, kinds: ['rack'] }),
      SEL('cpu', 'Processor', [['atom', 'Intel Atom / Celeron'], ['i3', 'Core i3'], ['i5', 'Core i5'], ['i7', 'Core i7'], ['i9', 'Core i9 / Xeon']], { hint: 'A label' }),
      F('lan', 'LAN ports (GigE)', '', { min: 0, maxV: 16, int: 1, hint: 'For GigE cameras: one port per camera' }),
      SEL('gpu', 'GPU', [[0, 'None'], [1, 'Yes (deep learning)']], { num: 1, hint: 'A label' })],
    motion: [],
  },
  product: {
    label: 'Product', cat: 'Products', color: '#b98b5e', mount: null,
    sub: 'Box or cylinder, carried by conveyors',
    p: { shape: 'box', L: 120, W: 100, H: 80, mat: 'card', q: 'OK' },
    size: [SEL('shape', 'Shape', [['box', 'Box'], ['cyl', 'Cylinder']]), F('L', 'Length (or diameter)', 'mm', { min: 1 }),
      F('W', 'Width', 'mm', { min: 1, show: p => p.shape !== 'cyl' }), F('H', 'Height', 'mm', { min: 1 }),
      SEL('mat', 'Material', MATS),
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

// The icon key of a camera or light kind: one mapping, in kinds.js (the library, the Layout tree and the tests use it).
export { visionIcon } from './kinds.js';

// Library presets (type + overrides)
export const PRESETS = [
  { id: 'conv', type: 'conveyor', name: 'Conveyor', sub: '1500 × 300 mm, 150 mm/s', tags: 'belt conveyor, băng tải, băng chuyền, băng tải PU' },
  { id: 'convFeed', type: 'conveyor', name: 'Conveyor with Feeder', sub: 'Feeds one product every 3 s', p: { feed: 3 }, tags: 'belt conveyor, feeder, băng tải, băng chuyền, cấp phôi, cấp sản phẩm' },
  { id: 'convRoll', type: 'conveyor', name: 'Roller Conveyor', sub: '1500 × 400 mm, rollers every 75 mm', p: { style: 'roller', W: 400, drum: 48 }, tags: 'roller conveyor, băng tải, băng tải con lăn, con lăn' },
  { id: 'rot', type: 'rotary', name: 'Indexing Rotary Table', sub: 'Ø500, 90° index', tags: 'rotary table, indexing table, index, bàn xoay, bàn xoay chia độ, mâm xoay, bàn index' },
  { id: 'rotC', type: 'rotary', name: 'Continuous Rotary Table', sub: 'Ø400, 30°/s', p: { D: 400, mode: 'cont', w: 30 }, tags: 'rotary table, turntable, bàn xoay, bàn xoay liên tục, mâm xoay' },
  { id: 'linX', type: 'linear', name: 'Horizontal Linear Axis', sub: '500 mm stroke (A ↔ B), 640 mm max', tags: 'linear axis, linear actuator, linear module, trục tuyến tính, module tuyến tính, trục X, bàn trượt' },
  { id: 'linZ', type: 'linear', name: 'Vertical Z Axis', sub: '200 mm stroke (A ↔ B), 240 mm max', p: { orient: 'v', L: 400, Lc: 160, W: 80, Hb: 60, A: 100, B: -100, v: 150, acc: 800 }, tags: 'linear axis, linear actuator, Z axis, vertical, trục tuyến tính, trục Z, trục đứng, module tuyến tính' },
  { id: 'cyl', type: 'linear', name: 'Pneumatic Cylinder', sub: '100 mm stroke (A ↔ B), 200 mm max, fast', p: { L: 260, Lc: 60, W: 40, Hb: 40, A: -50, B: 50, v: 400, acc: 8000, dA: 1, dB: 1 }, color: '#9aa1a9', tags: 'pneumatic cylinder, air cylinder, moving, xi lanh khí nén, xy lanh, ben hơi, xi lanh chuyển động' },
  { id: 'base', type: 'base', name: 'Base', sub: '600 × 400 × 700 mm', tags: 'machine base, table frame, stand, chân đế, khung máy, bàn máy, đế máy' },
  { id: 'post', type: 'post', name: 'Post', sub: '60 × 60 × 1000 mm', tags: 'post, column, pillar, cột, trụ, trụ đỡ, cột gá' },
  { id: 'arm', type: 'arm', name: 'Bracket', sub: '60 × 300 × 20 mm', tags: 'bracket, mounting plate, camera mount, gá, gá camera, tấm gá, giá đỡ, pát' },
  // Mechanical (group: the library sub-heading; tags: search words, English and Vietnamese; hint: the tooltip's use line)
  { id: 'prof40', type: 'profile', name: 'Profile 40 × 40', sub: '40 × 40 × 1000 mm, slot 8, vertical', tags: 'aluminium profile, aluminum extrusion, T-slot, 8 series, nhôm định hình, thanh nhôm, khung', hint: 'Frames, guards and machine bases; join them with corner brackets' },
  { id: 'prof45', type: 'profile', name: 'Profile 45 × 45', sub: '45 × 45 × 1000 mm, slot 10', p: { ser: '4545' }, tags: 'aluminium profile, aluminum extrusion, T-slot, 10 series, nhôm định hình, thanh nhôm, khung', hint: 'Heavier frames (10 series slots)' },
  { id: 'prof4080', type: 'profile', name: 'Profile 40 × 80', sub: '40 × 80 × 1200 mm along X', p: { ser: '4080', orient: 'x', L: 1200 }, tags: 'aluminium profile, aluminum extrusion, T-slot, beam, nhôm định hình, thanh nhôm, dầm, khung', hint: 'Beams and long spans: stiff on its 80 mm side' },
  { id: 'prof20', type: 'profile', name: 'Profile 20 × 20', sub: '20 × 20 × 500 mm', p: { ser: '2020', L: 500 }, tags: 'aluminium profile, aluminum extrusion, T-slot, 6 series, nhôm định hình, thanh nhôm, khung nhỏ', hint: 'Light frames, sensor and cable holders' },
  { id: 'angle40', type: 'angle', name: 'Corner Bracket 40', sub: '40 × 40 × 40 mm', tags: 'angle bracket, corner, L bracket, ke góc, bát góc, nhôm định hình', hint: 'Joins two 40 profiles at a right angle' },
  { id: 'foot16', type: 'foot', name: 'Levelling Foot M16', sub: 'Ø80 base, M16 × 80', tags: 'leveling foot, levelling pad, adjustable foot, chân tăng chỉnh, chân đế, chân máy', hint: 'Under a frame or base: levels the machine on an uneven floor' },
  { id: 'caster100', type: 'caster', name: 'Caster Ø100', sub: 'Swivel, 128 mm high', tags: 'castor, wheel, swivel, bánh xe, bánh xe xoay, xe đẩy', hint: 'Makes a frame or cart mobile' },
  { id: 'fence', type: 'fence', name: 'Safety Fence Panel', sub: '1000 × 2000 mm, posts 60 × 40', tags: 'machine guard, guarding, mesh panel, safety, hàng rào an toàn, lưới bảo vệ, che chắn', hint: 'Guards a robot or machine cell; line several panels up' },
  { id: 'guide20', type: 'guide', name: 'Linear Guide 20', sub: 'Rail 20 × 600 mm, block 44 × 77.5', tags: 'linear rail, LM guide, profile rail, ray dẫn hướng, thanh trượt, con trượt, bạc trượt', hint: 'Guides a carriage in a straight line; mount a plate on its block' },
  { id: 'guide25', type: 'guide', name: 'Linear Guide 25', sub: 'Rail 23 × 800 mm, 2 blocks', p: { size: 25, L: 800, blocks: 2 }, tags: 'linear rail, LM guide, profile rail, ray dẫn hướng, thanh trượt, con trượt, bạc trượt', hint: 'Two blocks for a longer, stiffer carriage' },
  { id: 'screw16', type: 'screw', name: 'Ball Screw Ø16', sub: 'Ø16 × 500 mm, lead 5', tags: 'ballscrew, lead screw, SFU1605, BK BF support, vít me bi, vít me, trục vít', hint: 'Turns a motor\'s rotation into precise linear motion (5 mm per turn)' },
  { id: 'servo400', type: 'servo', name: 'Servo Motor 400 W', sub: 'Frame 60, Ø14 shaft', tags: 'AC servo, servomotor, động cơ servo, động cơ, motor', hint: 'Drives a ball screw, belt or rotary axis' },
  { id: 'servo750', type: 'servo', name: 'Servo Motor 750 W', sub: 'Frame 80, Ø19 shaft', p: { F: 80 }, tags: 'AC servo, servomotor, động cơ servo, động cơ, motor', hint: 'Bigger axes and conveyors' },
  { id: 'servoGb', type: 'servo', name: 'Servo with Gearbox', sub: 'Frame 60 + planetary 10:1', p: { gb: 'pl' }, icon: 'servoGb', tags: 'AC servo, gear motor, planetary gearbox, reducer, động cơ servo, hộp số, hộp giảm tốc', hint: 'More torque at a lower speed: rotary tables, heavy axes' },
  // Motors and gearboxes (round 9; group from the type: Motors and Gearboxes; the icon comes from the kind)
  { id: 'acm075', type: 'motor', name: 'AC Motor 0.75 kW', sub: 'IEC 80, 4-pole, B3 foot, 1440 rpm at 50 Hz', color: '#4f6d8a', tags: 'AC motor, induction motor, three-phase, IEC, động cơ, động cơ điện, động cơ AC, động cơ 3 pha, động cơ không đồng bộ, mô tơ', hint: 'Attach a gearbox to it, then put it on a conveyor, axis or table and set its Drive to the motor' },
  { id: 'acm037f', type: 'motor', name: 'AC Motor 0.37 kW Flange', sub: 'IEC 71, 4-pole, B5 flange, 1390 rpm', p: { P: 0.37, mnt: 'B5' }, color: '#4f6d8a', tags: 'AC motor, induction motor, three-phase, IEC, động cơ, động cơ điện, động cơ AC, động cơ 3 pha, động cơ không đồng bộ, mô tơ', hint: 'Attach a gearbox to it, then put it on a conveyor, axis or table and set its Drive to the motor' },
  { id: 'acm22vfd', type: 'motor', name: 'AC Motor 2.2 kW with Inverter', sub: 'IEC 100L, 4-pole, VFD set to 35 Hz (1000 rpm)', p: { P: 2.2, vfd: 1, fo: 35 }, color: '#4f6d8a', tags: 'AC motor, induction motor, three-phase, IEC, động cơ, động cơ điện, động cơ AC, động cơ 3 pha, động cơ không đồng bộ, mô tơ, biến tần, inverter, VFD', hint: 'Attach a gearbox to it, then put it on a conveyor, axis or table and set its Drive to the motor' },
  { id: 'step17', type: 'motor', name: 'Stepper Motor NEMA 17', sub: '42 × 40 mm, 0.42 Nm, 1/16 step, 300 rpm', p: { kind: 'step', st: '17M', ms: 16, fp: 16 }, color: '#2b2e33', tags: 'stepper motor, step motor, NEMA, microstep, driver, động cơ bước, step, driver, vi bước', hint: 'Attach a gearbox to it, then put it on a conveyor, axis or table and set its Drive to the motor' },
  { id: 'step23', type: 'motor', name: 'Stepper Motor NEMA 23', sub: '57 × 76 mm, 1.89 Nm, 1/8 step, 300 rpm', p: { kind: 'step', st: '23L', ms: 8, fp: 8 }, color: '#2b2e33', tags: 'stepper motor, step motor, NEMA, microstep, driver, động cơ bước, step, driver, vi bước', hint: 'Attach a gearbox to it, then put it on a conveyor, axis or table and set its Drive to the motor' },
  { id: 'step34', type: 'motor', name: 'Stepper Motor NEMA 34', sub: '86 × 80 mm, 4.5 Nm, 1/8 step, 150 rpm', p: { kind: 'step', st: '34S', ms: 8, fp: 4 }, color: '#2b2e33', tags: 'stepper motor, step motor, NEMA, microstep, driver, động cơ bước, step, driver, vi bước', hint: 'Attach a gearbox to it, then put it on a conveyor, axis or table and set its Drive to the motor' },
  { id: 'gbPl10', type: 'gearbox', name: 'Planetary Gearbox 10:1', sub: 'Size 60, 1 stage, η 97 %', p: { kind: 'pl', F: 60, ratio: 10 }, color: '#3a4048', tags: 'gearbox, gear reducer, speed reducer, hộp số, hộp giảm tốc, giảm tốc, hộp số hành tinh', hint: 'Snaps onto a motor\'s shaft: select the motor and click, or Moves with the motor' },
  { id: 'gbPl50', type: 'gearbox', name: 'Planetary Gearbox 50:1', sub: 'Size 90, 2 stages, η 94 %', p: { kind: 'pl', F: 90, ratio: 50 }, color: '#3a4048', tags: 'gearbox, gear reducer, speed reducer, hộp số, hộp giảm tốc, giảm tốc, hộp số hành tinh', hint: 'Snaps onto a motor\'s shaft: select the motor and click, or Moves with the motor' },
  { id: 'gbWorm30', type: 'gearbox', name: 'Worm Gearbox 30:1', sub: 'Size 050, right angle, η ≈ 71 %', p: { kind: 'worm', a: 50, ratio: 30 }, color: '#6f8fa8', tags: 'gearbox, gear reducer, speed reducer, hộp số, hộp giảm tốc, giảm tốc, trục vít bánh vít, hộp số vuông góc, NMRV', hint: 'Snaps onto a motor\'s shaft: select the motor and click, or Moves with the motor' },
  { id: 'gbHel20', type: 'gearbox', name: 'Helical Gearbox 20:1', sub: 'Inline, size 2, 2 stages', p: { kind: 'helical', sz: 2, ratio: 20 }, color: '#4f6d8a', tags: 'gearbox, gear reducer, speed reducer, hộp số, hộp giảm tốc, giảm tốc, bánh răng nghiêng, hộp số đồng trục', hint: 'Snaps onto a motor\'s shaft: select the motor and click, or Moves with the motor' },
  { id: 'gbBev20', type: 'gearbox', name: 'Bevel-Helical Gearbox 20:1', sub: 'Right angle, size 2, 2 stages', p: { kind: 'bevel', sz: 2, ratio: 20 }, color: '#4f6d8a', tags: 'gearbox, gear reducer, speed reducer, hộp số, hộp giảm tốc, giảm tốc, bánh răng côn, hộp số vuông góc', hint: 'Snaps onto a motor\'s shaft: select the motor and click, or Moves with the motor' },
  { id: 'coupling25', type: 'coupling', name: 'Flexible Coupling', sub: 'Ø25 × 34 mm', tags: 'jaw coupling, shaft coupling, spider, khớp nối, khớp nối mềm, nối trục', hint: 'Joins a motor shaft to a ball screw or a drive shaft' },
  { id: 'ucp205', type: 'bearing', name: 'Pillow Block UCP205', sub: 'Shaft Ø25, centre height 36.5 mm', tags: 'pillow block, plummer block, bearing, UCP, gối đỡ, gối đỡ vòng bi, ổ bi, bạc đạn', hint: 'Holds a turning shaft (rollers, drive shafts)' },
  { id: 'belt', type: 'belt', name: 'Timing Belt Drive', sub: 'HTD 5M, 20/40 teeth, C 300 mm', tags: 'timing belt, synchronous belt, pulley, HTD, dây đai, đai răng, puly, bánh đai', hint: 'Transmits rotation between parallel shafts (here 2:1)' },
  { id: 'cylC32', type: 'aircyl', name: 'Compact Cylinder Ø32', sub: 'Bore 32, stroke 50 mm', p: { style: 'compact', bore: 32, S: 50 }, icon: 'cylCompact', tags: 'pneumatic cylinder, air cylinder, compact, SMC, Festo, xi lanh khí nén, xy lanh, ben hơi', hint: 'Moves when a program switches its valve (Program › Sequences: CYL.EXT)' },
  { id: 'cylIso50', type: 'aircyl', name: 'ISO Cylinder Ø50', sub: 'ISO 15552, bore 50, stroke 200 mm', icon: 'cylIso', tags: 'pneumatic cylinder, air cylinder, ISO 15552, SMC, Festo, xi lanh khí nén, xy lanh, ben hơi', hint: 'Moves when a program switches its valve (Program › Sequences: CYL.EXT)' },
  { id: 'grip16', type: 'gripper', name: 'Parallel Gripper 16', sub: '2 jaws, stroke 6 mm', tags: 'pneumatic gripper, 2-jaw, end effector, pick and place, tay kẹp, kẹp khí nén, đầu gắp', hint: 'Hangs under a Z axis or bracket to pick parts' },
  { id: 'cup30', type: 'cup', name: 'Vacuum Cup Ø30', sub: 'Flat, M5 holder', tags: 'suction cup, vacuum pad, pick and place, giác hút, giác hút chân không, núm hút', hint: 'Hangs under a Z axis to pick flat parts and cartons' },
  { id: 'cup40b', type: 'cup', name: 'Bellows Cup Ø40', sub: 'Ø40, 1.5 bellows, M8 holder', p: { D: 40, style: 'bellows' }, tags: 'suction cup, vacuum pad, bellows, giác hút, giác hút chân không, giác xếp ly', hint: 'Bellows follow uneven or curved surfaces' },
  { id: 'cam', type: 'camera', name: 'Camera', sub: '200 × 150 mm · 2.3 MP 1920 × 1200, GigE', brand: 'Basler', model: 'a2A1920-51gm', icon: 'camArea', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, GigE, 2.3 MP, IMX392', p: { bw: 29, bh: 29, bl: 55.5 }, hint: 'General inspection, reading codes, locating parts' },
  { id: 'camC', type: 'camera', name: 'Compact Area Camera 5 MP', sub: '120 × 100 mm · 5 MP 2448 × 2048', icon: 'camArea', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, compact, 5 MP, 2/3 inch, nhỏ gọn', p: { resX: 2448, resY: 2048, bw: 29, bh: 29, bl: 42, wd: 250, fw: 120, fh: 100 }, hint: 'Small parts at a short working distance' },
  { id: 'camHi', type: 'camera', name: 'High-Resolution Camera 20 MP', sub: '300 × 200 mm · 20 MP 5472 × 3648', icon: 'camArea', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, high resolution, 20 MP, 1 inch, độ phân giải cao', p: { resX: 5472, resY: 3648, px: 2.4, bw: 40, bh: 40, bl: 55, wd: 500, fw: 300, fh: 200 }, hint: 'Large fields or fine defects (20 MP)' },
  { id: 'camSmart', type: 'camera', name: 'Smart Camera with Light', sub: '100 × 75 mm · 2 MP 1600 × 1200, built-in light', icon: 'camSmart', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, smart camera, vision sensor, built-in light, camera thông minh, đèn tích hợp', p: { kind: 'smart', resX: 1600, resY: 1200, bw: 75, bh: 55, bl: 45, wd: 150, fw: 100, fh: 75, ilc: 'white' }, hint: 'Simple stations: camera, processing and light in one' },
  { id: 'camTele', type: 'camera', name: 'Telecentric Camera 0.5×', sub: '17 × 14 mm · 5 MP, telecentric', icon: 'camTele', group: 'Cameras', tags: 'camera, area scan, machine vision, camera công nghiệp, máy ảnh, kiểm tra ngoại quan, telecentric, measurement, gauging, ống kính telecentric, đo kích thước', p: { lens: 'tele', resX: 2448, resY: 2048, bw: 29, bh: 29, bl: 42, wd: 110, fw: 17, fh: 14, dof: 3 }, hint: 'Measuring: no perspective, a size does not change with height' },
  { id: 'lsc2k', type: 'camera', name: 'Line-Scan Camera 2k', sub: '150 mm line · 2048 px, 26 kHz', icon: 'camLine', group: 'Cameras', tags: 'linescan, line scan, line-scan camera, encoder, quét dòng, camera quét dòng, 2k', p: { kind: 'line', resX: 2048, px: 7.04, lr: 26, bw: 62, bh: 62, bl: 46.6, wd: 300, fw: 150, trig: 'pass' }, hint: 'Fast or continuous products; use with a Line Light and an encoder' },
  { id: 'lsc4k', type: 'camera', name: 'Line-Scan Camera 4k', sub: '300 mm line · 4096 px, 26 kHz', brand: 'Teledyne DALSA', model: 'LA-GM-04K08A', icon: 'camLine', group: 'Cameras', tags: 'linescan, line scan, line-scan camera, encoder, quét dòng, camera quét dòng, 4k, Linea', p: { kind: 'line', resX: 4096, px: 7.04, lr: 26, bw: 62, bh: 62, bl: 46.6, wd: 400, fw: 300, trig: 'pass' }, hint: 'Fast or continuous products; use with a Line Light and an encoder' },
  { id: 'lsc8k', type: 'camera', name: 'Line-Scan Camera 8k', sub: '600 mm line · 8192 px, 40 kHz', icon: 'camLine', group: 'Cameras', tags: 'linescan, line scan, line-scan camera, encoder, quét dòng, camera quét dòng, 8k, web inspection', p: { kind: 'line', resX: 8192, px: 5, lr: 40, bw: 76, bh: 76, bl: 50, wd: 700, fw: 600, trig: 'pass' }, hint: 'Wide webs and long products (film, paper, sheet); use with a Line Light' },
  { id: 'ring', type: 'light', name: 'Ring Light', sub: 'Ø120 mm', icon: 'ring', group: 'Lighting', tags: 'ring light, light, LED, illumination, đèn, chiếu sáng, đèn vòng, bề mặt mờ, nhãn', hint: 'Even light for matte surfaces, labels and print' },
  { id: 'ringS', type: 'light', name: 'Small Ring Light', sub: 'Ø70 mm · white', icon: 'ring', group: 'Lighting', tags: 'ring light, small, light, LED, illumination, đèn, chiếu sáng, đèn vòng nhỏ', p: { D: 70, Di: 32, H: 20, wd: 100 }, hint: 'Small fields at a short working distance' },
  { id: 'lowAng', type: 'light', name: 'Low-Angle Ring Light', sub: 'Ø130 × 18 mm · red 625 nm, dark field', icon: 'lowangle', group: 'Lighting', tags: 'dark field, low angle, light, LED, illumination, đèn, chiếu sáng, red, chiếu góc thấp, trường tối, khắc, dập nổi, trầy xước, cạnh', p: { kind: 'lowangle', D: 130, Di: 90, H: 18, wd: 20, col: 'red' }, hint: 'Dark field: lights only edges, engraving and scratches' },
  { id: 'dome', type: 'light', name: 'Dome Light', sub: 'Ø150 × 90 mm · white, diffuse', icon: 'dome', group: 'Lighting', tags: 'dome, diffuse, cloudy day, light, LED, illumination, đèn, chiếu sáng, đèn vòm, khuếch tán, bề mặt cong, bóng, lá nhôm', p: { kind: 'dome', D: 150, Di: 25, H: 90, wd: 30 }, hint: 'Shiny, curved or crinkled surfaces (foil, blisters, cans)' },
  { id: 'fdome', type: 'light', name: 'Flat Dome Light', sub: '100 × 100 × 30 mm · white', icon: 'flatdome', group: 'Lighting', tags: 'flat dome, diffuse, light, LED, illumination, đèn, chiếu sáng, đèn vòm phẳng, bề mặt phẳng bóng', p: { kind: 'flatdome', L: 100, W: 100, H: 30, Di: 25, wd: 80 }, hint: 'Flat shiny parts; the camera looks through its centre hole' },
  { id: 'coax', type: 'light', name: 'Coaxial Light', sub: '60 × 60 mm · white', icon: 'coaxial', group: 'Lighting', tags: 'coaxial, on-axis, light, LED, illumination, đèn, chiếu sáng, đèn đồng trục, khắc laser, kim loại bóng', p: { kind: 'coaxial', L: 60, wd: 60 }, hint: 'Flat mirror-like surfaces, laser marks on metal' },
  { id: 'back', type: 'light', name: 'Backlight', sub: '200 × 150 × 20 mm · white', color: '#3a3f45', icon: 'backlight', group: 'Lighting', tags: 'backlight, silhouette, light, LED, illumination, đèn, chiếu sáng, đèn nền, chiếu ngược, đo biên dạng, lỗ, đo kích thước', p: { kind: 'back', L: 200, W: 150, H: 20 }, hint: 'Silhouettes, holes and gauging; stands under the product' },
  { id: 'bar', type: 'light', name: 'Bar Light', sub: '200 × 30 mm · white, tilt 30°', icon: 'bar', group: 'Lighting', tags: 'bar light, angled, light, LED, illumination, đèn, chiếu sáng, đèn thanh, chiếu xiên', p: { kind: 'bar', L: 200, W: 30, H: 25, tilt: 30, wd: 150 }, hint: 'Angled light from one side; combine 2 to 4 for an area' },
  { id: 'spot', type: 'light', name: 'Spot Light', sub: 'Ø30 mm · blue 470 nm', icon: 'spot', group: 'Lighting', tags: 'spot, light, LED, illumination, đèn, chiếu sáng, blue, đèn chiếu điểm, vùng nhỏ', p: { kind: 'spot', D: 30, H: 60, wd: 100, col: 'blue' }, hint: 'A small, intense spot of light' },
  { id: 'lineL', type: 'light', name: 'Line Light', sub: '300 × 40 mm · white, for line scan', icon: 'linelight', group: 'Lighting', tags: 'line light, line scan, linescan, light, LED, illumination, đèn, chiếu sáng, đèn dải, đèn quét dòng', p: { kind: 'line', L: 300, W: 40, H: 55, wd: 100 }, hint: 'A narrow bright line along a line-scan camera\'s scan line' },
  // Sensors (round 8: one type, p.kind; the icon comes from the kind) and the pusher (group: the library sub-heading)
  { id: 'eye', type: 'sensor', name: 'Photo Eye', sub: 'Beam 400 mm across the belt', group: 'Photoelectric', tags: 'photo eye, photoelectric sensor, retro-reflective, reflector, cảm biến quang, cảm biến, mắt thần, phản xạ gương, gương phản xạ', hint: 'Counts products passing; the reflector stands on the far side of the belt' },
  { id: 'eyeThru', type: 'sensor', name: 'Through-Beam Photo Eye', sub: 'Emitter + receiver, 400 mm', group: 'Photoelectric', p: { kind: 'thru' }, tags: 'through-beam, photoelectric, emitter receiver, cảm biến quang, thu phát, cảm biến thu phát, mắt thần', hint: 'The most reliable presence detection, long range; emitter and receiver on both sides' },
  { id: 'eyeDiff', type: 'sensor', name: 'Diffuse Sensor (BGS)', sub: 'Background suppression, 150 mm', group: 'Photoelectric', p: { kind: 'diffuse', Sn: 150, off: 170 }, tags: 'diffuse, background suppression, BGS, E3Z, cảm biến quang, phản xạ khuếch tán, triệt nền', hint: 'One-sided: sees a product within 150 mm and ignores the background' },
  { id: 'fiber', type: 'sensor', name: 'Fibre-Optic Sensor', sub: 'Amplifier + 2 fibre heads, 100 mm', group: 'Photoelectric', p: { kind: 'fiber', L: 100, h: 30 }, color: '#2b2e33', tags: 'fiber optic, fibre, amplifier, FS-N, E3X, cảm biến sợi quang, sợi quang, bộ khuếch đại, cáp quang', hint: 'Small parts and tight spaces: tiny fibre heads, the amplifier on a DIN rail' },
  { id: 'fork50', type: 'sensor', name: 'Fork Sensor 50 mm', sub: 'U-shaped, slot 50 mm', group: 'Photoelectric', p: { kind: 'fork', gap: 50, h: 30 }, tags: 'fork sensor, slot sensor, U-shape, label sensor, cảm biến chữ U, cảm biến khe, cảm biến nhãn', hint: 'Labels, edges and small parts that pass through its slot' },
  { id: 'colorS', type: 'sensor', name: 'Colour Sensor', sub: 'Taught colour ±15 %, 20 mm', group: 'Photoelectric', p: { kind: 'color', Sn: 20, off: 60 }, tags: 'color sensor, colour, contrast, true color, cảm biến màu, nhận màu, cảm biến tương phản', hint: 'Sorts products by colour (the taught colour ± a tolerance)' },
  { id: 'ind12', type: 'sensor', name: 'Inductive Sensor M12', sub: 'Metal only, Sn 4 mm non-flush', group: 'Proximity', p: { kind: 'ind', M: 12, face: 'nonflush', off: 52 }, tags: 'inductive proximity, proximity switch, metal, E2E, cảm biến tiệm cận, tiệm cận điện cảm, cảm biến kim loại', hint: 'Metal parts only (steel; aluminium at about 0.4 × Sn), very close range' },
  { id: 'ind18', type: 'sensor', name: 'Inductive Sensor M18', sub: 'Metal only, Sn 8 mm non-flush', group: 'Proximity', p: { kind: 'ind', M: 18, face: 'nonflush', off: 55 }, tags: 'inductive proximity, proximity switch, metal, E2E, cảm biến tiệm cận, tiệm cận điện cảm, cảm biến kim loại', hint: 'Metal parts only (steel; aluminium at about 0.4 × Sn), very close range' },
  { id: 'ind30', type: 'sensor', name: 'Inductive Sensor M30', sub: 'Metal only, Sn 10 mm flush', group: 'Proximity', p: { kind: 'ind', M: 30, face: 'flush', off: 56 }, tags: 'inductive proximity, proximity switch, metal, E2E, cảm biến tiệm cận, tiệm cận điện cảm, cảm biến kim loại', hint: 'Metal parts only (steel; aluminium at about 0.4 × Sn), very close range' },
  { id: 'cap30', type: 'sensor', name: 'Capacitive Sensor M30', sub: 'Any material, Sn 25 mm non-flush', group: 'Proximity', p: { kind: 'cap', M: 30, face: 'nonflush', off: 55 }, tags: 'capacitive proximity, level sensor, any material, cảm biến điện dung, tiệm cận điện dung, cảm biến mức', hint: 'Any material (cartons, plastic, glass), also levels through a plastic wall' },
  { id: 'ultra18', type: 'sensor', name: 'Ultrasonic Sensor M18', sub: 'Distance 30–300 mm, across', group: 'Distance and Measuring', p: { kind: 'ultra', M: 18, rMin: 30, rMax: 300, off: 170 }, tags: 'ultrasonic, sonar, distance sensor, cảm biến siêu âm, siêu âm, đo khoảng cách', hint: 'Distance to anything, also clear or shiny objects; a sound cone ±6°' },
  { id: 'ultra30', type: 'sensor', name: 'Ultrasonic Sensor M30', sub: '65–350 mm, looking down: height check', group: 'Distance and Measuring', p: { kind: 'ultra', M: 30, rMin: 65, rMax: 350, dir: 'z', h: 300, off: 200, sp: 250 }, tags: 'ultrasonic, level, height, UM30, cảm biến siêu âm, đo mức, đo chiều cao', hint: 'Height or level check from above, any material' },
  { id: 'laserTri', type: 'sensor', name: 'Laser Displacement Sensor', sub: 'Triangulation 160–450 mm, looking down', group: 'Distance and Measuring', p: { kind: 'laser', rMin: 160, rMax: 450, dir: 'z', h: 300, off: 200, sp: 260 }, tags: 'laser displacement, triangulation, height measurement, cảm biến laser, đo dịch chuyển, đo chiều cao, cảm biến khoảng cách', hint: 'Precise height measurement from above (0.01 mm)' },
  { id: 'laserTof', type: 'sensor', name: 'Laser Distance Sensor', sub: 'Time of flight 50–5000 mm', group: 'Distance and Measuring', p: { kind: 'laser', rMin: 50, rMax: 5000, off: 170 }, tags: 'laser distance, time of flight, ToF, long range, cảm biến laser, đo khoảng cách xa', hint: 'Long-range distance: position, or presence across a wide conveyor' },
  { id: 'curtain', type: 'sensor', name: 'Measuring Light Curtain', sub: 'Pitch 10 mm, 300 mm high', group: 'Distance and Measuring', p: { kind: 'curtain', L: 400, h: 5, Hc: 300, pitch: 10 }, color: '#2b2e33', tags: 'light curtain, light grid, measuring, area sensor, màn sáng, màn quang, cảm biến vùng, đo chiều cao', hint: 'Measures a product\'s height by the beams it blocks' },
  { id: 'curtainSafe', type: 'sensor', name: 'Safety Light Curtain', sub: 'Type 4, 14 mm resolution, 600 mm', group: 'Distance and Measuring', p: { kind: 'curtain', L: 800, h: 100, Hc: 600, pitch: 10 }, color: '#e8b000', tags: 'safety light curtain, type 4, finger protection, màn chắn an toàn, màn sáng an toàn, rèm an toàn', hint: 'Guards an opening: stop the line by Line Logic when a beam is broken' },
  { id: 'encoder', type: 'sensor', name: 'Rotary Encoder with Wheel', sub: '1000 ppr, 200 mm wheel, pulse every 100 mm', group: 'Position and Motion', p: { kind: 'encoder', ppr: 1000, wheel: 200, outEvery: 100 }, color: '#2b2e33', tags: 'encoder, measuring wheel, incremental, pulses, belt position, bộ mã hóa, encoder bánh xe, đo chiều dài, xung', hint: 'Belt travel and speed; a pulse every 100 mm can trigger a camera' },
  { id: 'reed', type: 'sensor', name: 'Cylinder Reed Switch', sub: 'ON at position B (extended), ±3 mm', group: 'Position and Motion', p: { kind: 'cylsw', at: 'B', tol: 3 }, color: '#2b2e33', tags: 'reed switch, cylinder switch, magnetic sensor, piston position, cảm biến từ, cảm biến xi lanh, công tắc từ', hint: 'The end position of a pneumatic axis; put it on the cylinder' },
  { id: 'reedMR', type: 'sensor', name: 'Magnetic Cylinder Switch', sub: 'Magnetoresistive, ON at A (retracted), ±1 mm', group: 'Position and Motion', p: { kind: 'cylsw', at: 'A', tol: 1 }, color: '#2b2e33', tags: 'magnetoresistive, cylinder switch, magnetic sensor, cảm biến từ, cảm biến xi lanh', hint: 'A precise end position of a pneumatic axis; put it on the cylinder' },
  { id: 'limit', type: 'sensor', name: 'Limit Switch (Roller Lever)', sub: 'Mechanical contact', group: 'Position and Motion', p: { kind: 'limit', off: 52 }, color: '#c9ccd0', tags: 'limit switch, roller lever, end switch, mechanical, công tắc hành trình, công tắc giới hạn', hint: 'Mechanical contact: an end stop or a product touching the roller' },
  { id: 'pusher', type: 'pusher', name: 'Reject Pusher', sub: '300 mm stroke, 600 mm/s', group: 'Actuators', tags: 'reject pusher, kicker, ejector, đẩy loại, xi lanh đẩy, loại sản phẩm lỗi, gạt NG', hint: 'Pushes NG products off the belt when Line Logic fires it' },
  // Control systems (round 9; the group is the type's: PLC, Industrial PCs; the icon comes from the kind)
  { id: 'plcC', type: 'plc', name: 'Compact PLC 14 DI / 10 DQ', sub: 'Built-in 14 DI, 10 DQ, 2 AI, 6 high-speed counters', brand: 'Siemens', model: 'S7-1200 CPU 1214C DC/DC/DC', color: '#2f3a40', tags: 'PLC, programmable logic controller, CPU, I/O, DIN rail, bộ điều khiển, bộ điều khiển lập trình, bộ lập trình PLC, tủ điện, mô đun vào ra, S7-1200', hint: 'Counts the line\'s I/O against its inputs and outputs (Properties)' },
  { id: 'plcC32', type: 'plc', name: 'Compact PLC 32 I/O', sub: '16 DI, 16 DQ, 2 AI, 1 AQ, 8 high-speed counters', brand: 'Mitsubishi', model: 'FX5U-32MT/ES', color: '#d9dcd6', p: { cw: 150, H: 90, Dp: 83, mw: 40, di: 16, dq: 16, ai: 2, aq: 1, hs: 8 }, tags: 'PLC, programmable logic controller, CPU, I/O, DIN rail, bộ điều khiển, bộ điều khiển lập trình, bộ lập trình PLC, tủ điện, mô đun vào ra, FX5U, iQ-F', hint: 'Counts the line\'s I/O against its inputs and outputs (Properties)' },
  { id: 'plcCx', type: 'plc', name: 'Compact PLC + I/O Modules', sub: '1214C + 2 × DI16, DQ16, AI4', brand: 'Siemens', model: 'S7-1200', color: '#2f3a40', p: { nDI: 2, nDQ: 1, nAI: 1 }, tags: 'PLC, programmable logic controller, CPU, I/O, DIN rail, bộ điều khiển, bộ điều khiển lập trình, bộ lập trình PLC, tủ điện, mô đun vào ra, S7-1200, SM 1221, SM 1222, SM 1231, mở rộng', hint: 'Counts the line\'s I/O against its inputs and outputs (Properties)' },
  { id: 'plcM', type: 'plc', name: 'Modular PLC Station', sub: 'CPU + power supply + 2 × DI32, DQ32, AI8, AQ4', brand: 'Siemens', model: 'S7-1500 CPU 1511-1 PN', color: '#2f3a40', p: { kind: 'modular', cw: 35, H: 147, Dp: 129, mw: 35, di: 0, dq: 0, ai: 0, hs: 0, nDI: 2, cDI: 32, nDQ: 1, cDQ: 32, nAI: 1, cAI: 8, nAQ: 1, cAQ: 4, psu: 1 }, tags: 'PLC, programmable logic controller, CPU, I/O, DIN rail, bộ điều khiển, bộ điều khiển lập trình, bộ lập trình PLC, tủ điện, mô đun vào ra, S7-1500, modular, nguồn', hint: 'Counts the line\'s I/O against its inputs and outputs (Properties)' },
  { id: 'ipcBox', type: 'ipc', name: 'Fanless Box IPC', sub: 'Core i5, 4 × GigE', color: '#5a6068', tags: 'industrial PC, IPC, computer, máy tính công nghiệp, máy tính, PC công nghiệp, box PC, fanless, không quạt', hint: 'Counts the cameras of the line against its GigE ports' },
  { id: 'ipcVis', type: 'ipc', name: 'Vision IPC with GPU', sub: 'Core i7, GPU, 8 × GigE', color: '#3a3f45', p: { cls: 'L', cpu: 'i7', gpu: 1, lan: 8 }, tags: 'industrial PC, IPC, computer, máy tính công nghiệp, máy tính, PC công nghiệp, vision PC, GPU, deep learning, xử lý ảnh, PoE', hint: 'Counts the cameras of the line against its GigE ports' },
  { id: 'ipcPanel', type: 'ipc', name: 'Panel PC 15.6"', sub: 'Touch screen, Core i5, 2 × GigE', color: '#2b2e33', p: { kind: 'panel', scr: 15.6, lan: 2 }, tags: 'industrial PC, IPC, computer, máy tính công nghiệp, máy tính, PC công nghiệp, panel PC, HMI, touch screen, màn hình cảm ứng, màn hình HMI', hint: 'Counts the cameras of the line against its GigE ports' },
  { id: 'hmi7', type: 'ipc', name: 'HMI Touch Panel 7"', sub: 'Operator panel, 1 × Ethernet', color: '#2b2e33', p: { kind: 'panel', scr: 7, cpu: 'atom', lan: 1 }, tags: 'industrial PC, IPC, computer, máy tính công nghiệp, máy tính, PC công nghiệp, panel PC, HMI, touch screen, màn hình cảm ứng, màn hình HMI, operator panel', hint: 'Counts the cameras of the line against its GigE ports' },
  { id: 'ipcRack', type: 'ipc', name: 'Rack IPC 4U', sub: '19-inch, Core i7, 4 × GigE', color: '#c9ccd0', p: { kind: 'rack', U: 4, cpu: 'i7', lan: 4 }, tags: 'industrial PC, IPC, computer, máy tính công nghiệp, máy tính, PC công nghiệp, rack, 19 inch, tủ rack', hint: 'Counts the cameras of the line against its GigE ports' },
  { id: 'ipcDin', type: 'ipc', name: 'DIN-Rail IPC', sub: 'Embedded PC on a rail, 2 × Ethernet', color: '#9aa1a9', p: { kind: 'din', cpu: 'atom', lan: 2 }, tags: 'industrial PC, IPC, computer, máy tính công nghiệp, máy tính, PC công nghiệp, embedded PC, DIN rail, thanh ray', hint: 'Counts the cameras of the line against its GigE ports' },
  { id: 'box', type: 'product', name: 'Box Product', sub: '120 × 100 × 80 mm', tags: 'product, box, carton, sản phẩm, hộp, thùng carton, phôi' },
  { id: 'can', type: 'product', name: 'Cylinder Product', sub: 'Ø80 × 120 mm', p: { shape: 'cyl', L: 80, H: 120, mat: 'steel' }, color: '#c0c6cc', tags: 'product, cylinder, can, bottle, sản phẩm, lon, chai, hình trụ, phôi' },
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
// A value a hand-edited (or older) file gives out of a field's range is repaired the way the Properties panel repairs a
// typed value, so it keeps what the file meant: a fraction for a count (teeth, pixels) is rounded, a value below the
// field's smallest is raised to it, one past its largest (a camera body over 90 mm) lowered to it. A value with no valid
// reading falls back to the type's default, so the component draws (no NaN geometry) and get → update works: a number
// parameter whose value is not a number at all ('abc', '', null, an object, a string like '12px' or '1e999'), a choice
// that is not one of its options. A maximum that follows another field (a linear axis's Lc ≤ L − 10) is not applied: an
// old file with a longer carriage opens as it is. The names of the parameters so repaired are kept in FIXED
// ({ id, name, param }, each once) for the Open message and loadDocument's result (fixedNumbers() takes them).
const FIXED = [];
export function fixedNumbers() { const a = FIXED.slice(); FIXED.length = 0; return a; }
function fixParams(T, p, name, id) {
  const o = { ...T.p, ...(p && typeof p === 'object' && !Array.isArray(p) ? p : {}) };
  const fs = [...T.size, ...T.motion, ...(T.feed || []), ...(T.insp || [])];
  const opts = Object.fromEntries(fs.filter(f => f.opts).map(f => [f.k, f.opts.map(x => x[0])]));
  // the first field of a key is the one the panel and sim.line.types() show
  const lim = {}; for (const f of fs) if (!(f.k in lim)) lim[f.k] = f;
  const done = new Set(), fix = (k, v) => { if (!done.has(k)) { done.add(k); FIXED.push({ id, name, param: k }); } o[k] = v; };
  for (const [k, d] of Object.entries(T.p)) {
    // a choice saved with a value that is not one of its options (a hand-edited kind: 'xyz') falls back to the default
    if (typeof d === 'string' && opts[k]) { if (!opts[k].includes(o[k])) fix(k, d); continue; }
    if (typeof d !== 'number') continue;
    if (typeof o[k] === 'boolean' && opts[k] && opts[k].includes(0) && opts[k].includes(1)) { o[k] = o[k] ? 1 : 0; continue; }
    if (typeof o[k] === 'string' && NUMSTR.test(o[k]) && Number.isFinite(+o[k])) o[k] = +o[k];
    if (typeof o[k] !== 'number' || !Number.isFinite(o[k])) { fix(k, d); continue; }
    // a number choice (a guide size, a servo frame, on 1 / 0) that is not one of its options falls back to the default
    if (opts[k]) { if (!opts[k].includes(o[k])) fix(k, d); continue; }
    // a count rounded, then clamped to the field's smallest and largest, as the Properties panel does
    const f = lim[k]; if (!f) continue;
    let x = o[k];
    if (f.int && !Number.isInteger(x)) x = Math.round(x);
    if (f.min != null && x < f.min) x = f.min;
    if (f.maxV != null && x > f.maxV) x = f.maxV;
    if (x !== o[k]) fix(k, x);
  }
  // an option for other kinds only (a line-scan camera with Trigger 'every'): the option that does the same for this
  // kind (alt: 'pass'), else the default
  for (const [k, v] of kindOpts(T, o)) fix(k, v);
  return o;
}
// The options of p that are for other kinds only than p.kind (a line-scan camera's Trigger 'every', a retro-reflective
// sensor's Beam direction 'z', a capacitive sensor's M8), in the fields p.kind uses (a field with kinds that do not
// include p.kind is left as it is), each with the option that does the same for p.kind (alt),
// else the type's default: [[key, value], ...]. An open repairs them (fixParams), and a change of kind (the Properties
// panel, sim.line.update) maps them the same way, so the app's own file never opens with a repair.
export function kindOpts(T, p) {
  const out = [];
  if (!T || !('kind' in T.p)) return out;
  for (const f of [...T.size, ...T.motion, ...(T.feed || []), ...(T.insp || [])]) {
    // a field the kind does not use (its own kinds) keeps its value: nothing of it is in effect, as for every
    // kind-only field (an M8 inductive sensor made retro-reflective and back is M8 again)
    if (f.kinds && !f.kinds.includes(p.kind)) continue;
    const op = f.opts && f.opts.find(x => x[0] === p[f.k]);
    if (!op || !op[2] || op[2].includes(p.kind) || out.some(x => x[0] === f.k)) continue;
    const alt = f.alt && f.alt[p[f.k]], ao = alt != null && f.opts.find(x => x[0] === alt);
    out.push([f.k, ao && (!ao[2] || ao[2].includes(p.kind)) ? alt : T.p[f.k]]);
  }
  return out;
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
