// sim.line: the production line in Layout: presets, items, add, update (fixed, hidden too), move, rotate, remove, attach.
import { S, holdUndo, redoS, undoS } from '../core/state.js';
import { $ } from '../core/util.js';
import * as THREE from 'three';
import { attachTo, canHost, detach, setFixed } from '../document/assembly.js';
import { toggleSupItem } from '../document/subasm.js';
import { addPreset, del, dup, nudge, rotZ, toggleHidden } from '../document/edit.js';
import { T, item } from '../document/query.js';
import { changed } from '../document/lifecycle.js';
import { PRESETS, TYPES } from '../equipment/catalog.js';
import { isDrivePart, snapRole } from '../equipment/drive-geo.js';
import { applyField, defMap } from '../ui/properties.js';
import { world } from '../viewport/scene.js';
import { select } from '../viewport/selection.js';
import { def, fail, idle, listen, said, shown } from './core.js';
import { fieldsOf, itemJSON, need } from './items.js';

const L = (name, meta, fn) => def('line', name, { modes: ['line'], ...meta }, fn);
const noMate = full => { if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`); };
// Several field changes as one Undo step: the first snapshot stays, the ones after it go.
// When fn throws, the document goes back to where it was before (the call is all or nothing).
// The Undo cap is held meanwhile (holdUndo), so n0 stays the index of the call's first step with a full history.
export function oneStep(fn) {
  const end = holdUndo(), n0 = undoS.length, redo0 = redoS.slice();
  try { const r = fn(); if (undoS.length > n0 + 1) undoS.splice(n0 + 1); return r; }
  catch (e) { if (undoS.length > n0) { const snap = undoS[n0]; undoS.length = n0; S.doc = JSON.parse(snap); world.doc = S.doc; changed(); redoS.length = 0; redoS.push(...redo0); } throw e; }
  finally { end(); }
}
// A field change made the way the Properties panel makes it (the same checks, carry along of mated parts,
// undo and redraw): select the item, then hand the field to applyField.
// more: other dataset entries (rotGiven: the patch gives rot, so a kind change does not turn the item itself).
export function field(it, k, v, checked, more = null) {
  if (S.sel !== it.id) select(it.id);
  const el = { dataset: { k, api: '1', ...(more || {}) }, value: String(v), checked: !!checked, tagName: 'INPUT', type: 'text' };
  listen(() => applyField(el));
}
// old: the item's params before the patch (update). A value it already has is not checked against max / int again, so
// the get → update round trip of a hand-edited file passes (as checkTravel and checkVision); min is checked always (a
// file's value below it is raised to it on open, so it is never one the item has).
export function checkParams(full, type, params, old) {
  const fs = fieldsOf(type), out = {};
  for (const [k, v] of Object.entries(params || {})) {
    const f = fs.find(x => x.key === k);
    if (!f) fail('BAD_ARG', `${full}: ${TYPES[type] ? TYPES[type].label : type} has no parameter ${k}. Parameters: ${fs.map(x => x.key).join(', ') || 'none'} (sim.line.types() describes them)`);
    if (f.options) { if (!f.options.some(o => o.value === v)) fail('BAD_ARG', `${full}: ${k} must be one of ${f.options.map(o => JSON.stringify(o.value)).join(', ')}`); }
    else if (f.color) { if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) fail('BAD_ARG', `${full}: ${k} is a color like '#b98b5e'`); }
    else { if (typeof v !== 'number' || !Number.isFinite(v)) fail('BAD_ARG', `${full}: params.${k} (${f.label}${f.unit ? ', ' + f.unit : ''}) must be a finite number, got ${shown(v)}`); if (f.min != null && v < f.min) fail('BAD_ARG', `${full}: params.${k} (${f.label}) must be at least ${f.min}${f.unit ? ' ' + f.unit : ''}, got ${v}`);
      const kept = old && old[k] === v;
      if (f.max != null && v > f.max && !kept) fail('BAD_ARG', `${full}: params.${k} (${f.label}) must be at most ${f.max}${f.unit ? ' ' + f.unit : ''}${f.hint ? ` (${f.hint.replace(/^At most \d+: /, '')})` : ''}, got ${v}`);
      if (f.int && !Number.isInteger(v) && !kept) fail('BAD_ARG', `${full}: params.${k} (${f.label}) is a count: it must be a whole number${f.min != null ? ` (at least ${f.min})` : ''}, got ${v}`); }
    out[k] = v;
  }
  return out;
}
// A linear axis's positions A and B are on its travel: within ±(L − Lc)/2 of the body centre. The Properties panel
// clamps a value typed beyond it (the carriage stops at the end); the API refuses it, naming the range. p is the
// params after the whole patch, old the params before it (none for a new component: then every value is new). A patch
// is refused only for what it makes invalid: an A or B it changes to a value past the travel, or an A or B left as it
// was that a change of L or Lc moves past the travel (or further past it: give A / B on the new travel in the same
// patch). A value it does not make worse is not checked: a field given with the value it already has (a get → update
// round trip), another field, or B alone onto the travel of an old file whose A is already past it.
const TRAVEL = ['A', 'B', 'L', 'Lc'];
export function checkTravel(full, type, p, given, old) {
  if (type !== 'linear') return;
  const moved = k => k in given && (!old || given[k] !== old[k]);
  if (!TRAVEL.some(moved)) return;
  // the carriage is on the body: Lc ≤ L − 10 (types() gives it as maxOf: { key: 'L', offset: -10 }). Refused only
  // for what the patch makes invalid, as for A / B: an Lc it changes to a value past it, or an Lc left as it was that a
  // change of L puts past it (or further past it: an old file with a longer carriage keeps opening and its round
  // trips are taken). Never clamped by the API.
  const maxLc = q => q.L - 10, overLc = q => q.Lc - maxLc(q);
  if (overLc(p) > 1e-9 && (moved('Lc') || !old || overLc(p) > Math.max(0, overLc(old)) + 1e-9)) {
    const why = moved('Lc') ? '' : !old ? ` (the default Lc: give Lc in the same call)` : ` (it is ${p.Lc} now: L ${p.L} would leave it ${overLc(old) > 1e-9 ? 'further past' : 'past'} that; give Lc on the new length in the same patch)`;
    fail('BAD_ARG', `${full}: params.Lc (Carriage length) must be at most L − 10 (${+maxLc(p).toFixed(3)} mm with L ${p.L}), got ${p.Lc}${why}`);
  }
  const lim = Math.max(0, (p.L - p.Lc) / 2), lim0 = old ? Math.max(0, (old.L - old.Lc) / 2) : null;
  const over = (v, l) => Math.abs(v) - l;
  for (const k of ['A', 'B']) {
    if (!(over(p[k], lim) > 1e-9)) continue;
    // left as it was: refused only when the new travel makes it invalid or worse than it was
    if (!moved(k) && old && !(over(p[k], lim) > Math.max(0, over(old[k], lim0)) + 1e-9)) continue;
    const by = ['L', 'Lc'].filter(moved).map(x => `${x} ${p[x]}`).join(' and ');
    const past = old && over(old[k], lim0) > 1e-9 ? 'further past' : 'past';
    // a new component (add): the value it was not given is the preset's or the type's default
    const why = moved(k) || !by ? '' : !old ? ` (the default ${k}, from the preset or the type: give ${k} in the same call)` : ` (it is ${p[k]} now: ${by} would leave it ${past} the travel; give ${k} on the new travel in the same patch)`;
    fail('BAD_ARG', `${full}: params.${k} (Position ${k}) must be within ±${+lim.toFixed(3)} mm, the travel of this axis ((L − Lc)/2 with L ${p.L}, Lc ${p.Lc}), got ${p[k]}${why}`);
  }
}

// The camera, light and sensor kinds (sim.line.types() gives a field's kinds): refused only for what the patch makes invalid,
// never clamped, as checkTravel. A kind-specific parameter given with a value other than the one it has (base: the
// item's params, or for a new component the preset's) for an item whose kind (after the patch) it does not apply to is
// BAD_ARG naming the kinds, so a get → update round trip passes. A camera's Trigger 'pass' (each product that passes)
// is for line-scan cameras and 'every' (every period) is not: a patch that gives such a trig, or a kind that makes the
// trig it has invalid, is BAD_ARG (give trig in the same patch). A sensor's option for other kinds only (dir 'z',
// looking down, for the one-sided kinds; M8 for inductive sensors) in a field the kind uses, given with a new value or
// with kind in the same patch, is BAD_ARG naming its kinds.
// (A camera body's 90 mm limit is its field's max: checkParams.)
// the plural of a type's label in a message, where adding s is wrong
const PLURAL = { gearbox: 'gearboxes', ipc: 'industrial PCs' };
export function checkVision(full, type, p, given, old, base = old) {
  // every type with a kind (camera, light, sensor; motor, gearbox, PLC, IPC since round 9)
  if (!TYPES[type] || !('kind' in TYPES[type].p)) return;
  const moved = k => k in given && (!base || given[k] !== base[k]);
  for (const f of fieldsOf(type)) {
    if (!f.kinds || !moved(f.key) || f.kinds.includes(p.kind)) continue;
    fail('BAD_ARG', `${full}: params.${f.key} (${f.label}) applies to ${PLURAL[type] || TYPES[type].label.toLowerCase() + 's'} of kind ${f.kinds.map(k => `'${k}'`).join(', ')}, not to kind '${p.kind}'${'kind' in given ? '' : ' (give kind in the same patch)'}`);
  }
  // with kind in the patch, every option it gives for a field the new kind uses is judged against that kind, whatever
  // the item had: { kind: 'retro', dir: 'z' } is BAD_ARG on any sensor (a field the new kind does not use keeps its value)
  const judged = k => 'kind' in given ? k in given : moved(k);
  if (type === 'sensor') for (const f of fieldsOf(type)) {
    if (f.kinds && !f.kinds.includes(p.kind)) continue;
    const o = f.options && judged(f.key) && f.options.find(x => x.value === p[f.key]);
    if (!o || !o.kinds || o.kinds.includes(p.kind)) continue;
    fail('BAD_ARG', `${full}: params.${f.key} ${JSON.stringify(o.value)} (${o.label}) is for kinds ${o.kinds.map(k => `'${k}'`).join(', ')}, not for kind '${p.kind}'${'kind' in given ? '' : ' (give kind in the same patch)'}`);
  }
  if (type !== 'camera') return;
  const line = p.kind === 'line', bad = (p.trig === 'pass' && !line) || (p.trig === 'every' && line);
  if (bad && (moved('trig') || moved('kind') || !old)) {
    const why = p.trig === 'pass' ? `trig 'pass' (each product that passes) is for line-scan cameras (kind 'line'), this one is kind '${p.kind}'` : `trig 'every' (every period) is not for line-scan cameras: use 'pass' (each product that passes) or 'logic' (armed by Line Logic)`;
    fail('BAD_ARG', `${full}: ${why}${moved('trig') ? '' : ` (it is '${p.trig}' now: give trig in the same ${old ? 'patch' : 'call'})`}`);
  }
}

L('types', {
  summary: 'The equipment types of the line with their parameters (key, label, unit, minimum, options, default), as the Properties panel shows them. Use the keys in add({ params }) and update({ params }).',
  params: [], returns: '[{ type, label, category, summary, mount, mountLabel, params: [{ key, label, unit?, min?, max?, maxOf?, int?, options?, color?, hint?, kinds?, default }] }] (min / max: the smallest / largest value, as a camera body\'s bl ≤ 90 mm (a new value past either is BAD_ARG); int: true for a count that takes whole numbers only (a belt pulley\'s teeth, a camera\'s sensor pixels, a feeder\'s every N-th NG): a fraction is BAD_ARG; maxOf: { key, offset }: the value is at most params[key] + offset, as a linear axis\'s Lc ≤ L − 10: maxOf { key: \'L\', offset: -10 }; kinds: the kinds (params.kind) of a camera, light, sensor, motor, gearbox or industrial PC the parameter applies to (a motor\'s fp for kind \'step\', a gearbox\'s F for kind \'pl\'), e.g. kinds [\'line\'] for a camera\'s max line rate, [\'ind\', \'cap\', \'ultra\'] for a sensor\'s barrel size M: giving it a new value for another kind is BAD_ARG; an option may carry kinds too: a camera\'s trig \'pass\' is for kind \'line\', \'every\' for \'area\' and \'smart\'; a sensor\'s dir \'z\' (looking down) for the one-sided kinds \'diffuse\', \'color\', \'ind\', \'cap\', \'ultra\', \'laser\', its M 8 for \'ind\' and M 12 for \'ind\', \'cap\': giving such an option a new value for another kind is BAD_ARG, and a change of kind that leaves one in a field the new kind uses sets it to the option that does the same for the new kind, else the default (dir \'z\' → \'y\'; M 8 → 12 for \'cap\', else 18; M 12 → 18 for \'ultra\'); a field the new kind does not use keeps its value (an M8 inductive sensor made retro-reflective and back is M8 again), as sim.line.update says)',
  example: "sim.line.types().find(t => t.type === 'conveyor').params",
  modes: null,
}, () => Object.entries(TYPES).filter(([k]) => !['part', 'cad', 'custom'].includes(k)).map(([type, t]) => ({ type, label: t.label, category: t.cat, summary: t.sub, mount: t.mount, mountLabel: t.mountLabel || null, params: fieldsOf(type) })));

L('presets', {
  summary: 'The equipment presets of the Component Library (Conveyor, Indexing Rotary Table, Camera, Line-Scan Camera 4k, Dome Light, Profile 40 × 40, Linear Guide 20...): ids for sim.line.add({ preset }). group is the sub-heading the library shows it under (Cameras, Lighting; Frame and Profiles, Linear Motion, Motors and Gearboxes, Drives and Transmission, Pneumatics and Handling; Photoelectric, Proximity, Distance and Measuring, Position and Motion, Actuators; PLC, Industrial PCs), tags the extra words its search finds it by (English and Vietnamese).',
  params: [], returns: '[{ id, type, name, summary, group?, tags?, params }] (group, tags: presets that have them)',
  example: "sim.line.presets().map(p => p.id) // → ['conv', 'convFeed', ..., 'cam', 'camC', ..., 'lsc4k', ..., 'ring', 'dome', ..., 'box', 'can']",
  modes: null,
}, () => PRESETS.map(p => { const g = p.group || TYPES[p.type].grp; return { id: p.id, type: p.type, name: p.name, summary: p.sub, ...(g ? { group: g } : {}), ...(p.tags ? { tags: p.tags } : {}), params: { ...TYPES[p.type].p, ...(p.p || {}) } }; }));

const LIST_TYPES = [...Object.keys(TYPES).filter(k => !['part', 'cad', 'custom'].includes(k)), 'custom'];
L('list', {
  summary: 'Every component of the line (products a feeder made during a run included, marked spawned): id, name, type and its label (as the library names it), pose (pos/rot in the parent frame, world: in the line frame), parent, fixed and constraint state, hidden; a library component also has library ({ id, version }) and parts ([{ id, name }]). parent: { id, mount, mate? } | null = the component it moves with (Properties › Moves with), mate = id of the mate that made the attachment (deleting that mate frees the part; absent when set by on, attach, a drop or Moves with), null = it stands on the ground.',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.type', type: 'string', desc: `Only this type: a type from sim.line.types() (${Object.keys(TYPES).filter(k => !['part', 'cad', 'custom'].includes(k)).join(', ')}), or custom (a library component); any other value (a preset id such as 'eye', a typo) is BAD_ARG naming the types` }],
  returns: '[{ id, name, type, label, pos, rot, world: { pos, rot }, parent: { id, mount, mate? } | null, fixed, hidden, suppressed, spawned, state, dof, library?, parts? }] (library and parts: library components only)',
  example: "sim.line.list({ type: 'conveyor' })",
}, (o = {}) => {
  // an unknown type is BAD_ARG naming the types (C107), as sim.run.events refuses an unknown kind: [] would read as "there is none"
  if (o.type != null && !TYPES[o.type]) fail('BAD_ARG', `sim.line.list: opts.type must be one of ${LIST_TYPES.map(x => JSON.stringify(x)).join(', ')} (the types of sim.line.types(), or custom: a library component), not ${shown(o.type)}${PRESETS.some(p => p.id === o.type) ? ` ('${o.type}' is a preset id: its type is '${PRESETS.find(p => p.id === o.type).type}')` : ''}`);
  const D = defMap(); return S.doc.items.filter(i => !o.type || i.type === o.type).map(i => itemJSON(i, { D }));
});

L('get', {
  summary: 'One component with everything about it: parameters, color, brand, model, mounts (where others can be attached), pose and state; a camera also its lens and aim points (line frame), so a product can be placed in focus, and its optics (sensor size, mm per pixel, the focal length its field of view needs; a line-scan camera the line rate square pixels need); a sensor its sensing (what its kind and settings mean: sim.run.sensor(id) gives what it reads in a run); a conveyor, linear axis or rotary table whose Drive is \'motor\', a motor, a servo and a gearbox its drive (the drive chain: speeds, ratio, torque, warnings; none with Drive \'set\'); a PLC its io and an IPC its ports (checked against the line). parent: { id, mount, mate? } | null = the component it moves with (Properties › Moves with), mate = id of the mate that made the attachment (deleting that mate frees the part; absent when set by on, attach, a drop or Moves with), null = it stands on the ground.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Component id' }],
  returns: '{ id, name, type, label, pos, rot, world, parent: { id, mount, mate? } | null, fixed, hidden, suppressed, spawned, state, dof, library?, parts?, params, color, brand, model, mounts, lens?, aim?, optics?, sensing?, drive?, io?, ports? } (drive: equipment with Drive \'motor\' { status (\'ok\' | \'none\' | \'branch\' | \'two\' | \'order\'), message (why it stands still), motor (id), gearboxes (ids, motor to output), motorRpm, ratio (total i, the servo\'s built-in gearbox included), efficiency (η, 0–1), outRpm, motorTorque, outTorque (Nm), speed (its speed from the motor), unit (\'mm/s\' | \'°/s\'), drum | lead | itab, warnings: [text] }, numbers 0 when status is not ok; a motor or servo { kind (\'ac\' | \'step\' | \'servo\'), rpm, ratedRpm, ratedTorque, torque (Nm at rpm), power (kW, null for a stepper), frame?, syncRpm?, slip? (ac), stepsPerRev?, maxRpm? (step, servo), status (\'driving\' | \'idle\' | \'free\' | a chain status), message, drives (the equipment id it is mounted on to drive, or null), gearboxes, ratio, efficiency, outRpm, outTorque (null when its chain is not ok), warnings }; a gearbox { kind, ratio, stages, efficiency, typicalEfficiency, ratedTorque, selfLocking, inRange, status, message, drives, motor, inRpm, outRpm, outTorque (null with no motor in its chain), warnings }; numbers rounded to 0.001. lens, aim: cameras only, [x, y, z] in the line frame: lens = where the field of view starts, 100 mm under the camera origin; aim = the centre of the field of view at the working distance wd from the lens, where a product top is in focus. optics: cameras only, { sensor: [w, h] mm (resX·px × resY·px; a line-scan camera one pixel high), mmPerPx (fw / resX), mmPerPxY? (fh / resY, area and smart), focal (mm, ≈ wd × sensor width ÷ fw, thin lens; null for a telecentric lens), focalStd (the nearest standard FA lens: 4, 6, 8, 12, 16, 25, 35, 50 or 75 mm; null telecentric), magnification? (telecentric: sensor width ÷ fw), lineRateAt100? (line scan: lines/s for square pixels at a belt speed of 100 mm/s), lineRateMax? (line scan: lr in lines/s) }; sensing: sensors only, { kind, unit, beam? (mm: L, a fork\'s gap), Sn? (mm: diffuse / colour sensing distance; ind / cap the rated Sn by barrel size and mounting, IEC 60947-5-2), Sa? (assured distance 0.81·Sn), onAlu? (inductive: Sn on aluminium), factors? (ind / cap: the part of Sn each product material mat is seen at), barrel?, range? [near, far] (ultra, laser), resolution? (mm: ultra 1, laser 0.01 up to 1000 mm else 1, light curtain pitch + 4), beams? (curtain), mmPerPulse? (encoder), contact? (limit: 6 mm), host? (encoder, cylsw: the conveyor or cylinder it reads, null: none) })',
  example: "sim.line.get(id).params.v // belt speed",
}, id => itemJSON(need('sim.line.get', id), { full: true }));

L('add', {
  summary: 'Add equipment from the Component Library, as a click on a library entry does. Without opts.on it stands on the floor near the middle of the view (or at opts.pos). With opts.on it is mounted on that component (its mount: a conveyor\'s belt surface, a table top, a carriage, a top): opts.pos is then in the mount\'s frame, and it moves when that component moves (an axis carriage, a turning table), but it does not ride a conveyor\'s belt: a photo eye or pusher on a conveyor stays where it is put. Frames: a conveyor\'s origin is the centre of its belt (x from −L/2, the feeder end, to +L/2 along the belt, y across it from −W/2 to W/2) and its mount is the belt top (z 0 = belt top, H above the floor); products go along +X (dir 1). Defaults with on and no opts.pos: a product on a belt is centred across it (y 0); a camera hangs with its lens at the working distance wd above the mount surface (pos z = wd + 100: the lens is 100 mm under the camera origin and wd is measured from the lens, so raise it by a product\'s height (z = wd + 100 + H) to have that top in focus; sim.line.get(cam).aim is the point in focus); a light hangs with its face its own wd above the mount surface (pos z = wd + H, H its height), and a backlight stands on it, lit face up (z 0); a line-scan camera (kind \'line\') or a Line Light put on a conveyor without opts.rot is turned 90° about Z (rot [0, 0, 90]), so its line runs across the belt and products cross it; a Reject Pusher on a conveyor stands at the near belt edge (y −W/2) and pushes across the belt along its own +Y, the paddle starting at its origin and moving S mm (stroke): a product leaves the belt when its centre ends beyond W/2; a Parallel Gripper or Vacuum Cup hangs from its top face with its tip 10 mm above the mount surface (under a Bracket: from the bracket\'s underside; on the floor: origin 1000 mm up; on an Air Cylinder with no pos or rot: on its rod end, pos [0, 0, 0], rot [0, −90, 0], its axis along the rod). Mechanical parts are static (origin on the bottom face; a servo, motor or gearbox lies along X with its mounting or input face at x 0, and its shaft turns while it drives a conveyor, axis or table whose Drive is the motor); a program moves an air cylinder\'s rod and a gripper\'s jaws (sim.seq). A Motor or Gearbox (a Servo Motor too, on equipment whose Drive is \'motor\') given opts.on and neither opts.pos nor opts.rot snaps: on a motor, servo or gearbox shaft to shaft (a gearbox\'s input on its output, a motor behind a gearbox\'s input), on a conveyor, linear axis or rotary table at its drive point (the head drum\'s axis on the near side frame, the axis end block, the table\'s side input), and the chain hanging from that equipment is re-seated so that its output sits there (a gearbox added to a motor already on a conveyor pushes the motor back by the gearbox length); with opts.pos or opts.rot it is placed as given (on a drive part: in its body frame). One Undo step.',
  params: [{ name: 'opts', type: 'object', required: true },
    { name: 'opts.preset', type: 'string', desc: 'Preset id from sim.line.presets() (or give opts.type)' },
    { name: 'opts.type', type: 'string', desc: 'Equipment type from sim.line.types(), with its default parameters' },
    { name: 'opts.name', type: 'string', desc: 'Name (a number is added when the name is taken)' },
    { name: 'opts.on', type: 'string', desc: 'Id of the component to mount it on (it moves with that component; on a conveyor it stays put on the belt frame, it does not ride the belt). For a motor or gearbox it may be a motor, servo or gearbox (no mount: it snaps to the shaft)' },
    { name: 'opts.pos', type: 'number[3]', desc: 'Position in mm, in the frame of what it stands on (the floor, or the mount of opts.on: on a conveyor x along the belt from its centre, y across, z 0 = belt top)' },
    { name: 'opts.rot', type: 'number[3]', desc: 'Rotation in degrees about X, Y, Z (ZYX order)' },
    { name: 'opts.params', type: 'object', desc: 'Parameters to set, keys from sim.line.types()' },
    { name: 'opts.color', type: 'string', desc: "Color '#rrggbb'" }],
  returns: 'the new component, as sim.line.get(id)',
  example: "const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 200 } });\nconst cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200] });",
}, o => {
  const full = 'sim.line.add';
  idle(full); noMate(full);
  if (!o.preset === !o.type) fail('BAD_ARG', `${full}: give opts.preset (an id from sim.line.presets()) or opts.type (from sim.line.types()), one of the two`);
  if (o.name != null && !o.name.trim()) fail('BAD_ARG', `${full}: the name must not be empty`);
  let pr;
  if (o.preset) { pr = PRESETS.find(p => p.id === o.preset); if (!pr) fail('NOT_FOUND', `${full}: no preset ${o.preset}. Presets: ${PRESETS.map(p => p.id).join(', ')}`); }
  else { const t = TYPES[o.type]; if (!t || ['part', 'cad', 'custom'].includes(o.type)) fail('NOT_FOUND', `${full}: no equipment type ${o.type}. Types: ${Object.keys(TYPES).filter(k => !['part', 'cad', 'custom'].includes(k)).join(', ')}`); pr = { type: o.type, name: t.label }; }
  const params = checkParams(full, pr.type, o.params);
  checkTravel(full, pr.type, { ...TYPES[pr.type].p, ...(pr.p || {}), ...params }, params);
  checkVision(full, pr.type, { ...TYPES[pr.type].p, ...(pr.p || {}), ...params }, params, null, { ...TYPES[pr.type].p, ...(pr.p || {}) });
  if (o.color && !/^#[0-9a-f]{6}$/i.test(o.color)) fail('BAD_ARG', `${full}: opts.color is a color like '#56a7c8'`);
  let host = null;
  if (o.on) {
    host = need(full, o.on);
    // a motor or gearbox goes on a drive part too, which has no mount (it snaps to its shaft, or stands at opts.pos); a
    // pair that never snaps (a motor or servo on a motor) given no pos or rot is refused as on any part with no mount
    if (!T(host).mount && host.type !== 'custom' && !(isDrivePart({ type: pr.type }) && isDrivePart(host) && (o.pos || o.rot || snapRole({ type: pr.type, p: pr.p || {} }, host)))) fail('BAD_ARG', `${full}: ${host.name} (${T(host).label}) has no mount to put things on. Conveyors, rotary tables, linear axes, bases, posts and brackets have one, and of the mechanical parts ${Object.values(TYPES).filter(t => t.cat === 'Mechanical' && t.mount).map(t => `${t.label} (${t.mountLabel.toLowerCase()})`).join(', ')}.`);
    if (['conveyor', 'base'].includes(pr.type)) fail('BAD_ARG', `${full}: a ${TYPES[pr.type].label} stands on the floor; it can't be mounted on another component`);
  }
  return addVia(full, { ...pr, ...(o.name ? { name: o.name.trim() } : {}), ...(o.color ? { color: o.color } : {}), p: { ...(pr.p || {}), ...params } }, host, o);
});
// Add a library preset (line equipment or a library component) the way a click on the library does, then
// place it; one Undo step for all of it.
export function addVia(full, pr, host, o) {
  const n0 = S.doc.items.length;
  select(host ? host.id : null);
  return oneStep(() => {
    // a drive part given no pos or rot snaps to the drive part, conveyor, axis or table it goes on (edit.js addPreset)
    listen(() => addPreset({ ...pr, ...(o.rot ? { rotGiven: true } : {}), ...(o.pos || o.rot ? { noSnap: true } : {}) }));
    if (S.doc.items.length === n0) fail('REFUSED', `${full}: ${said() || 'the app did not add it'}`);
    const id = S.sel;
    if (o.pos || o.rot) updateItem(full, item(id), { ...(o.pos ? { pos: o.pos } : {}), ...(o.rot ? { rot: o.rot } : {}) }, { place: true });
    return itemJSON(item(id), { full: true });
  });
}

L('update', {
  summary: 'Change a component as its Properties panel does: name, color, brand, model, position, rotation, parameters (belt speed, index angle, strokes...), and its on/off states: fixed (Fix / Float) and hidden (the eye in the tree). Position and rotation are in the frame of what it is mounted on. Mated components move with it; a move the mates do not allow is refused. A fixed component keeps its place: give fixed: false in the same patch to move it. A camera or light on a conveyor given kind \'line\' (line-scan, Line light) while its rot is [0, 0, 0] is turned to [0, 0, 90], so its line runs across the belt, as sim.line.add turns it (a rot in the same patch is used instead; a component already turned is left as it is; a fixed one, or one its mates hold, is not turned: give fixed: false in the same patch, or a rot). A sensor given a kind its option is not for, in a field the new kind uses (dir \'z\', looking down, for a retro-reflective one; M 8 for a capacitive one), has that option set to the one that does the same for the new kind, else the default (dir \'y\'; M 12, else 18), as the Properties panel does, so no value that is not in effect stays; a field the new kind does not use (M for a retro-reflective one, dir for an encoder) keeps its value, so changing the kind back brings it back (a camera\'s trig is not set: give it in the same patch). The kind of a patch is applied first, and every option the same patch gives is judged against the new kind: { kind: \'retro\', dir: \'z\' } or { kind: \'cap\', M: 8 } is BAD_ARG naming the kinds the option is for, whatever the sensor had. A change of a drive part\'s size, kind or ratio, or of a conveyor\'s, axis\'s or table\'s size or drive point, keeps a snapped drive chain seated (its shafts joined, its output on the drive point; parts placed by hand or attached with snap: false keep their poses), in the same Undo step. One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Component id' }, { name: 'patch', type: 'object', required: true },
    { name: 'patch.name', type: 'string', desc: 'New name' }, { name: 'patch.color', type: 'string', desc: "'#rrggbb'" },
    { name: 'patch.brand', type: 'string', desc: 'Manufacturer' }, { name: 'patch.model', type: 'string', desc: 'Model / part number' },
    { name: 'patch.pos', type: 'number[3]', desc: 'Position in mm (parent frame)' }, { name: 'patch.rot', type: 'number[3]', desc: 'Rotation in degrees (ZYX)' },
    { name: 'patch.params', type: 'object', desc: 'Parameters, keys from sim.line.types()' },
    { name: 'patch.fixed', type: 'boolean', desc: 'Fix it in place (true) or float it (false). In the line a component standing on another is fixed on it and moves with it.' },
    { name: 'patch.hidden', type: 'boolean', desc: 'Hide (true) or show (false) it, as the eye in the Assembly Tree does. A hidden component still runs in the simulation.' }],
  returns: 'the component, as sim.line.get(id)',
  example: "sim.line.update(conv.id, { params: { v: 300, run: 1 }, pos: [0, 500, 0] }); sim.line.update(conv.id, { fixed: true })",
}, (id, p) => updateItem('sim.line.update', need('sim.line.update', id), p, { fixedHolds: true }));
// place: positioning a component just added (it may be the fixed first one); fixedHolds: a fixed component
// is not moved (as line.move refuses it), in the line.
export function updateItem(full, it, p, { place = false, fixedHolds = false } = {}) {
  idle(full); noMate(full);
  const params = checkParams(full, it.type, p.params, it.p);
  checkTravel(full, it.type, { ...it.p, ...params }, params, it.p);
  checkVision(full, it.type, { ...it.p, ...params }, params, it.p);
  if (p.name != null && !p.name.trim()) fail('BAD_ARG', `${full}: the name must not be empty`);
  if (p.color != null && !/^#[0-9a-f]{6}$/i.test(p.color)) fail('BAD_ARG', `${full}: color is like '#56a7c8'`);
  const I = () => item(it.id);
  if (fixedHolds && !place && it.fixed && p.fixed !== false && ['pos', 'rot'].some(a => p[a] && p[a].some((x, i) => Math.abs(it[a][i] - x) > 1e-9)))
    fail('REFUSED', `${full}: ${it.name} is fixed, so its position and rotation stay. Call ${full}('${it.id}', { fixed: false }) first, or give fixed: false in this patch.`);
  const sel0 = S.sel || null;
  try { oneStep(() => {
    if (p.fixed === false && I().fixed) listen(() => setFixed(I(), false));
    for (const k of ['name', 'brand', 'model', 'color']) if (p[k] != null && I()[k] !== p[k]) field(I(), k, p[k]);
    // kind first: a change of kind sets an option it leaves for other kinds only in a field the new kind uses (a
    // sensor's dir 'z' → 'y'; checkVision has already refused such an option given in the patch), and a key
    // the patch gives with the value the item already had (a get → update round trip) does not set it back
    const old = { ...I().p }, ks = Object.keys(params).sort((a, b) => (b === 'kind') - (a === 'kind'));
    for (const k of ks) { const v = params[k]; if (I().p[k] !== v && (k === 'kind' || old[k] !== v)) field(I(), 'p.' + k, v, false, p.rot ? { rotGiven: '1' } : null); }
    for (const a of ['pos', 'rot']) if (p[a]) for (let i = 0; i < 3; i++) if (Math.abs(I()[a][i] - p[a][i]) > 1e-9) {
      field(I(), `${a}.${i}`, p[a][i]);
      if (Math.abs(I()[a][i] - p[a][i]) > 1e-6) fail('REFUSED', `${full}: ${said() || `${it.name} can't move there`}`);
    }
    if (p.hidden != null && !!I().hidden !== p.hidden) listen(() => toggleHidden(it.id));
    if (p.suppressed != null && !!I().sup !== p.suppressed) { listen(() => toggleSupItem(it.id)); if (!!I().sup !== p.suppressed) fail('REFUSED', `${full}: ${said() || `${it.name} could not be ${p.suppressed ? 'suppressed' : 'unsuppressed'}`}`); }
    if (p.fixed === true && !I().fixed) { listen(() => setFixed(I(), true)); if (!I().fixed) fail('REFUSED', `${full}: ${said() || `${it.name} could not be fixed`}`); }
  }); } catch (e) { if ((S.sel || null) !== sel0) select(sel0 && item(sel0) ? sel0 : null); throw e; }
  return itemJSON(item(it.id), { full: true });
}

// The result of a move or a rotation, the same in the line and the assembly: where it is now (pos/rot in the
// parent frame, world in the line or assembly frame), whether a limit mate stopped it, and what the app said.
export function placed(id, limited = false, note = null) { const j = itemJSON(item(id)); return { id, pos: j.pos, rot: j.rot, world: j.world, limited, note: note || null }; }
const MOVED = '{ id, pos, rot, world: { pos, rot }, limited, note } (pos/rot in the parent frame, world in the line frame; limited: a limit mate stopped it; note: what the app said, or null)';
L('move', {
  summary: 'Move a component: by an offset along the line X, Y, Z (as the arrow keys nudge it) or to a position in its parent frame (as typing X, Y, Z does). Fixed components do not move (REFUSED); mated components come along. One Undo step.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.by', type: 'number[3]', desc: 'Offset in mm along the line X, Y, Z' }, { name: 'opts.to', type: 'number[3]', desc: 'Position in mm in the parent frame' }],
  returns: MOVED,
  example: "sim.line.move(id, { by: [100, 0, 0] })",
}, (id, o) => {
  const full = 'sim.line.move', it = need(full, id);
  idle(full); noMate(full);
  if (!o.by === !o.to) fail('BAD_ARG', `${full}: give opts.by or opts.to`);
  if (it.fixed) fail('REFUSED', `${full}: ${it.name} is fixed. Call sim.line.update('${id}', { fixed: false }) first.`);
  if (o.to) updateItem(full, it, { pos: o.to });
  else { select(id); const w0 = JSON.stringify(itemJSON(it).world); listen(() => nudge(...o.by)); if (JSON.stringify(itemJSON(item(id)).world) === w0 && o.by.some(x => x)) fail('REFUSED', `${full}: ${said() || `${it.name} can't move that way`}`); }
  return placed(id);
});

const D2R = Math.PI / 180;
L('rotate', {
  summary: 'Turn a component: by angles about the X, Y and Z axes of its parent frame through its origin (X first, then Y, then Z; [0, 0, 90] is Rotate 90° and the R key), or to rotation angles in its parent frame. Fixed components do not turn (REFUSED); mated components come along. One Undo step.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.by', type: 'number[3]', desc: 'Degrees about X, Y, Z (counterclockwise seen from the + side of each axis)' }, { name: 'opts.to', type: 'number[3]', desc: 'Rotation in degrees about X, Y, Z (ZYX order)' }],
  returns: MOVED,
  example: "sim.line.rotate(id, { by: [0, 0, 90] })",
}, (id, o) => {
  const full = 'sim.line.rotate', it = need(full, id);
  idle(full); noMate(full);
  if (!o.by === !o.to) fail('BAD_ARG', `${full}: give opts.by or opts.to`);
  if (it.fixed) fail('REFUSED', `${full}: ${it.name} is fixed. Call sim.line.update('${id}', { fixed: false }) first.`);
  if (o.to) updateItem(full, it, { rot: o.to });
  else if (!o.by[0] && !o.by[1]) { if (o.by[2]) { select(id); listen(() => rotZ(o.by[2])); } }
  else {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(it.rot[0] * D2R, it.rot[1] * D2R, it.rot[2] * D2R, 'ZYX'));
    const d = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.by[0] * D2R, o.by[1] * D2R, o.by[2] * D2R, 'ZYX'));
    const e = new THREE.Euler().setFromQuaternion(d.multiply(q), 'ZYX'), r3 = x => Math.round(x / D2R * 1e6) / 1e6;
    updateItem(full, it, { rot: [r3(e.x), r3(e.y), r3(e.z)] });
  }
  return placed(id);
});

L('remove', {
  summary: 'Delete a component, with the components mounted on it and its mates, as Delete does (Undo brings them back). Removing a link of a drive chain on a conveyor, linear axis or rotary table: the chain left on that equipment moves back onto its drive point (its snapped links joined again, its output on the drum, screw or table input, when its top sat there before, also for one branch of a branched chain), in the same Undo step.',
  params: [{ name: 'id', type: 'string', required: true }],
  returns: '{ removed: [ids] } (the component and the components mounted on it)',
  example: 'sim.line.remove(id).removed',
}, id => removeItem('sim.line.remove', id));
export function removeItem(full, id) {
  const it = need(full, id); idle(full); noMate(full);
  const before = new Set(S.doc.items.map(i => i.id));
  select(id); listen(() => del());
  if (item(id)) fail('REFUSED', `${full}: ${said() || 'not deleted'}`);
  return { removed: [...before].filter(x => !item(x)) };
}

L('duplicate', {
  summary: 'Copy a component with the components mounted on it (Copy, Ctrl+D). The copy stands beside it. A copy of a motor, servo or gearbox of a drive chain (on a drive part, or at the drive of a conveyor, axis or table) stands free in the line, not attached, so the chain is not branched: attach it to drive something.',
  params: [{ name: 'id', type: 'string', required: true }],
  returns: 'the copy, as sim.line.get(id)',
  example: 'const copy = sim.line.duplicate(id)',
}, id => {
  const full = 'sim.line.duplicate', it = need(full, id); idle(full); noMate(full);
  const n0 = S.doc.items.length; select(it.id); listen(() => dup());
  if (S.doc.items.length === n0) fail('REFUSED', `${full}: ${said() || 'not copied'}`);
  return itemJSON(item(S.sel), { full: true });
});

L('attach', {
  summary: 'Make a component move with another one (Moves with in Properties), keeping where it is now: on its belt, table top, carriage, top, or a part of a library component (mount names from sim.line.get(id).mounts, or "body"). Drive parts snap instead (opts.snap, true by default): a gearbox attached to a motor, servo or gearbox puts its input on that one\'s output (on a gearbox with no motor above it, walking up through gearboxes (it stands free, or hangs from a conveyor, axis, table or another component): its output on that gearbox\'s input, so the chain grows towards its motor; a chain of gearboxes put on a motor is turned to run from that motor); a motor or servo attached to a gearbox puts its output on the gearbox\'s input; a motor or gearbox attached to a conveyor, linear axis or rotary table (a servo too when that equipment\'s Drive is \'motor\') goes to its drive point; each on the host\'s body (mount "body", opts.mount is not used), and the chain hanging from that equipment is re-seated so that its output sits on the drive point. Every other pair keeps its pose as before. One Undo step.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.to', type: 'string', required: true, desc: 'Id of the component it moves with' }, { name: 'opts.mount', type: 'string', desc: "Mount name, default the host's main mount" },
    { name: 'opts.snap', type: 'boolean', desc: 'Snap a drive part shaft to shaft or to the drive point (default true); false keeps where it is now. Only drive-part pairs ever snap' }],
  returns: 'the component, as sim.line.get(id)',
  example: "sim.line.attach(product.id, { to: conv.id });\nconst motor = sim.line.add({ preset: 'acm075' }), gb = sim.line.add({ preset: 'gbPl10' });\nsim.line.attach(gb.id, { to: motor.id }) // the gearbox snaps to the motor shaft",
}, (id, o) => {
  const full = 'sim.line.attach', it = need(full, id), h = need(full, o.to); idle(full); noMate(full);
  if (!canHost(h.id, it)) fail('BAD_ARG', `${full}: ${it.name} can't move with ${h.name} (itself, or something mounted on it)`);
  const mounts = Object.keys(world.rt.get(h.id).mounts || {});
  const m = o.mount || T(h).mount || mounts[0] || 'body';
  if (m !== 'body' && !mounts.includes(m)) fail('BAD_ARG', `${full}: ${h.name} has no mount ${m}. Mounts: ${['body', ...mounts].join(', ')}`);
  listen(() => attachTo(it, h.id, m, o.snap !== false));
  return itemJSON(item(id), { full: true });
});
L('detach', {
  summary: 'Detach a component (U): it no longer moves with its host and its mates are removed. It stays where it is. Detaching a link of a drive chain on a conveyor, linear axis or rotary table: the chain left on that equipment moves back onto its drive point (its snapped links joined again, its output on the drum, screw or table input, when its top sat there before, also for one branch of a branched chain), in the same Undo step.',
  params: [{ name: 'id', type: 'string', required: true }],
  returns: 'the component, as sim.line.get(id)',
  example: 'sim.line.detach(id)',
}, id => {
  const full = 'sim.line.detach', it = need(full, id); idle(full); noMate(full);
  listen(() => detach(it));
  return itemJSON(item(id), { full: true });
});
L('loadSample', {
  summary: 'Load the sample line (Sample on the toolbar). Undo goes back to the line before.',
  params: [], returns: 'number of components',
  example: 'sim.line.loadSample()',
}, () => { idle('sim.line.loadSample'); noMate('sim.line.loadSample'); listen(() => $('#bDemo').click()); return S.doc.items.length; });
