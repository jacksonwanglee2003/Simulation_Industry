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
