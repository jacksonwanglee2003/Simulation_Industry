// What a camera's or light's kind and an air cylinder's style mean, in one place for every module that needs it (the
// 3D models, the inspection and optics, the icons of the library and the Layout tree). No THREE, no DOM.

// A camera has a telecentric lens only as an area-scan camera: lens is a field of kind 'area', so a lens 'tele' left on
// a camera switched to kind smart or line (the field is hidden and keeps its value, as every kind-only field does) is
// ignored everywhere: the model, the inspection, the optics and the icon are those of its kind.
export const isTele = p => !!p && p.lens === 'tele' && (p.kind || 'area') === 'area';

// Air cylinder bores; an ISO 15552 cylinder exists from bore 32, so a smaller bore with style 'iso' is drawn compact.
export const BORES = [12, 16, 20, 25, 32, 40, 50, 63];
// the nearest catalogue bore; no number at all: 50, the type's default (catalog.js aircyl)
export const nearBore = v => { const x = v !== null && v !== '' && Number.isFinite(+v) ? +v : 50; return BORES.reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a); };
export const cylIso = p => !!p && p.style !== 'compact' && nearBore(p.bore) >= 32;

// The equipment icon key (src/ui/icons.js EQ) of a camera or light from its kind: the kinds' own names collide (a
// camera's 'line' is a line-scan camera, a light's 'line' a line light), so the keys are mapped here. Other types: null.
const VICON = { camera: { area: 'camArea', smart: 'camSmart', line: 'camLine' }, light: { ring: 'ring', lowangle: 'lowangle', dome: 'dome', flatdome: 'flatdome', coaxial: 'coaxial', back: 'backlight', bar: 'bar', spot: 'spot', line: 'linelight' } };
export function visionIcon(type, p = {}) {
  if (type === 'camera' && isTele(p)) return 'camTele';
  return VICON[type] ? VICON[type][p.kind] || (type === 'camera' ? 'camArea' : 'ring') : null;
}

// A sensor's kind (catalog.js sensor, round 8): one type with 14 kinds. An item with no kind, or an unknown one, is the
// retro-reflective photo eye it always was. photo: photoelectric (listed as photoEyes too); one: one-sided (a lens
// looking one way); down: may look down (dir 'z'); unit: what its value is (none: ON / OFF only).
export const SENSOR_KINDS = {
  retro: { icon: 'sensor', photo: 1 }, thru: { icon: 'sThru', photo: 1 }, diffuse: { icon: 'sDiffuse', photo: 1, one: 1, down: 1 },
  fiber: { icon: 'sFiber', photo: 1 }, fork: { icon: 'sFork', photo: 1 }, color: { icon: 'sColor', one: 1, down: 1, unit: 'colour' },
  ind: { icon: 'sInd', one: 1, down: 1 }, cap: { icon: 'sCap', one: 1, down: 1 }, ultra: { icon: 'sUltra', one: 1, down: 1, unit: 'mm' },
  laser: { icon: 'sLaser', one: 1, down: 1, unit: 'mm' }, curtain: { icon: 'sCurtain', unit: 'mm' }, encoder: { icon: 'sEncoder', unit: 'pulses' },
  cylsw: { icon: 'sReed' }, limit: { icon: 'sLimit', one: 1 },
};
export const sKind = p => p && SENSOR_KINDS[p.kind] ? p.kind : 'retro';
export const sDir = p => p.dir === 'x' ? 'x' : p.dir === 'z' && SENSOR_KINDS[sKind(p)].down ? 'z' : 'y';
export const sBarrel = p => { const k = sKind(p), m = +p.M; return k === 'ultra' ? (m >= 30 ? 30 : 18) : k === 'cap' && m < 12 ? 12 : [8, 12, 18, 30].includes(m) ? m : 18; };
export const sensorIcon = p => SENSOR_KINDS[sKind(p)].icon;

// The equipment icon key of a motor, gearbox, PLC or IPC from its kind (round 9; src/ui/icons.js EQ): a stepper or an
// AC motor; a planetary, worm, helical or bevel-helical gearbox; a compact or modular PLC; a box, panel, rack or
// DIN-rail IPC (no kind, or an unknown one: the type's default kind). Other types: null.
const KICON = { gearbox: { pl: 'gbPl', worm: 'gbWorm', helical: 'gbHel', bevel: 'gbBev' }, ipc: { box: 'ipcBox', panel: 'ipcPanel', rack: 'ipcRack', din: 'ipcDin' } };
export function kindIcon(type, p = {}) {
  p = p || {};
  if (type === 'motor') return p.kind === 'step' ? 'motorStep' : 'motorAc';
  if (type === 'gearbox') return KICON.gearbox[p.kind] || 'gbPl';
  if (type === 'plc') return p.kind === 'modular' ? 'plcMod' : 'plc';
  if (type === 'ipc') return KICON.ipc[p.kind] || 'ipcBox';
  return null;
}
