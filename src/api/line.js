// sim.line: the production line in Layout: presets, items, add, update, move, rotate, remove, attach and fix.
import { S, undoS } from '../core/state.js';
import { $ } from '../core/util.js';
import { attachTo, canHost, detach, setFixed } from '../document/assembly.js';
import { addPreset, del, dup, nudge, rotZ, toggleHidden } from '../document/edit.js';
import { T, item } from '../document/query.js';
import { changed } from '../document/lifecycle.js';
import { PRESETS, TYPES } from '../equipment/catalog.js';
import { applyField, defMap } from '../ui/properties.js';
import { world } from '../viewport/scene.js';
import { select } from '../viewport/selection.js';
import { def, fail, idle, listen, said } from './core.js';
import { fieldsOf, itemJSON, need } from './items.js';

const L = (name, meta, fn) => def('line', name, { modes: ['line'], ...meta }, fn);
const noMate = full => { if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`); };
// Several field changes as one Undo step: the first snapshot stays, the ones after it go.
// When fn throws, the document goes back to where it was before (the call is all or nothing).
export function oneStep(fn) {
  const n0 = undoS.length;
  try { const r = fn(); if (undoS.length > n0 + 1) undoS.splice(n0 + 1); return r; }
  catch (e) { if (undoS.length > n0) { const snap = undoS[n0]; undoS.length = n0; S.doc = JSON.parse(snap); world.doc = S.doc; changed(); } throw e; }
}
// A field change made the way the Properties panel makes it (the same checks, carry along of mated parts,
// undo and redraw): select the item, then hand the field to applyField.
export function field(it, k, v, checked) {
  if (S.sel !== it.id) select(it.id);
  const el = { dataset: { k }, value: String(v), checked: !!checked, tagName: 'INPUT', type: 'text' };
  listen(() => applyField(el));
}
export function checkParams(full, type, params) {
  const fs = fieldsOf(type), out = {};
  for (const [k, v] of Object.entries(params || {})) {
    const f = fs.find(x => x.key === k);
    if (!f) fail('BAD_ARG', `${full}: ${TYPES[type] ? TYPES[type].label : type} has no parameter ${k}. Parameters: ${fs.map(x => x.key).join(', ') || 'none'} (sim.line.types() describes them)`);
    if (f.options) { if (!f.options.some(o => o.value === v)) fail('BAD_ARG', `${full}: ${k} must be one of ${f.options.map(o => JSON.stringify(o.value)).join(', ')}`); }
    else if (f.color) { if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) fail('BAD_ARG', `${full}: ${k} is a color like '#b98b5e'`); }
    else { if (typeof v !== 'number' || !Number.isFinite(v)) fail('BAD_ARG', `${full}: ${k} must be a number${f.unit ? ` (${f.unit})` : ''}`); if (f.min != null && v < f.min) fail('BAD_ARG', `${full}: ${k} (${f.label}) must be at least ${f.min}${f.unit ? ' ' + f.unit : ''}`); }
    out[k] = v;
  }
  return out;
}

L('types', {
  summary: 'The equipment types of the line with their parameters (key, label, unit, minimum, options, default), as the Properties panel shows them. Use the keys in add({ params }) and update({ params }).',
  params: [], returns: '[{ type, label, category, summary, mount, mountLabel, params: [{ key, label, unit?, min?, options?, default }] }]',
  example: "sim.line.types().find(t => t.type === 'conveyor').params",
  modes: null,
}, () => Object.entries(TYPES).filter(([k]) => !['part', 'cad', 'custom'].includes(k)).map(([type, t]) => ({ type, label: t.label, category: t.cat, summary: t.sub, mount: t.mount, mountLabel: t.mountLabel || null, params: fieldsOf(type) })));

L('presets', {
  summary: 'The equipment presets of the Component Library (Conveyor, Indexing Rotary Table, Camera...): ids for sim.line.add({ preset }).',
  params: [], returns: '[{ id, type, name, summary, params }]',
  example: "sim.line.presets().map(p => p.id) // → ['conv', 'convFeed', ..., 'box', 'can']",
  modes: null,
}, () => PRESETS.map(p => ({ id: p.id, type: p.type, name: p.name, summary: p.sub, params: { ...TYPES[p.type].p, ...(p.p || {}) } })));

L('list', {
  summary: 'Every component of the line (products a feeder made during a run included, marked spawned): id, name, type and its label (as the library names it), pose (pos/rot in the parent frame, world: in the line frame), parent, fixed and constraint state, hidden; a library component also has library ({ id, version }) and parts ([{ id, name }]). parent: { id, mount, mate? } | null = the component it moves with (Properties › Moves with), mate = id of the mate that made the attachment (deleting that mate frees the part; absent when set by on, attach, a drop or Moves with), null = it stands on the ground.',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.type', type: 'string', desc: 'Only this type (conveyor, rotary, linear, base, post, arm, camera, light, product, custom)' }],
  returns: '[{ id, name, type, label, pos, rot, world: { pos, rot }, parent: { id, mount, mate? } | null, fixed, state, dof, hidden?, spawned?, library?, parts? }]',
  example: "sim.line.list({ type: 'conveyor' })",
}, (o = {}) => { const D = defMap(); return S.doc.items.filter(i => !o.type || i.type === o.type).map(i => ({ ...itemJSON(i, { D }), ...(i.spawned ? { spawned: true } : {}) })); });

L('get', {
  summary: 'One component with everything about it: parameters, color, brand, model, mounts (where others can be attached), pose and state. parent: { id, mount, mate? } | null = the component it moves with (Properties › Moves with), mate = id of the mate that made the attachment (deleting that mate frees the part; absent when set by on, attach, a drop or Moves with), null = it stands on the ground.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Component id' }],
  returns: '{ id, name, type, label, pos, rot, world, parent: { id, mount, mate? } | null, fixed, state, dof, hidden?, library?, parts?, params, color, brand, model, mounts, spawned? }',
  example: "sim.line.get(id).params.v // belt speed",
}, id => itemJSON(need('sim.line.get', id), { full: true }));

L('add', {
  summary: 'Add equipment from the Component Library, as a click on a library entry does. Without opts.on it stands on the floor near the middle of the view (or at opts.pos); with opts.on it is mounted on that component (its belt, table top, carriage or top) and moves with it. One Undo step.',
  params: [{ name: 'opts', type: 'object', required: true },
    { name: 'opts.preset', type: 'string', desc: 'Preset id from sim.line.presets() (or give opts.type)' },
    { name: 'opts.type', type: 'string', desc: 'Equipment type from sim.line.types(), with its default parameters' },
    { name: 'opts.name', type: 'string', desc: 'Name (a number is added when the name is taken)' },
    { name: 'opts.on', type: 'string', desc: 'Id of the component to mount it on' },
    { name: 'opts.pos', type: 'number[3]', desc: 'Position in mm, in the frame of what it stands on (the floor, or the mount of opts.on)' },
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
  if (o.color && !/^#[0-9a-f]{6}$/i.test(o.color)) fail('BAD_ARG', `${full}: opts.color is a color like '#56a7c8'`);
  let host = null;
  if (o.on) {
    host = need(full, o.on);
    if (!T(host).mount && host.type !== 'custom') fail('BAD_ARG', `${full}: ${host.name} (${T(host).label}) has no mount to put things on. Conveyors, rotary tables, linear axes, bases, posts and brackets have one.`);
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
    listen(() => addPreset(pr));
    if (S.doc.items.length === n0) fail('REFUSED', `${full}: ${said() || 'the app did not add it'}`);
    const id = S.sel;
    if (o.pos || o.rot) updateItem(full, item(id), { ...(o.pos ? { pos: o.pos } : {}), ...(o.rot ? { rot: o.rot } : {}) }, { place: true });
    return itemJSON(item(id), { full: true });
  });
}

L('update', {
  summary: 'Change a component as its Properties panel does: name, color, brand, model, position, rotation, parameters (belt speed, index angle, strokes...). Position and rotation are in the frame of what it is mounted on. Mated components move with it; a move the mates do not allow is refused. One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Component id' }, { name: 'patch', type: 'object', required: true },
    { name: 'patch.name', type: 'string', desc: 'New name' }, { name: 'patch.color', type: 'string', desc: "'#rrggbb'" },
    { name: 'patch.brand', type: 'string', desc: 'Manufacturer' }, { name: 'patch.model', type: 'string', desc: 'Model / part number' },
    { name: 'patch.pos', type: 'number[3]', desc: 'Position in mm (parent frame)' }, { name: 'patch.rot', type: 'number[3]', desc: 'Rotation in degrees (ZYX)' },
    { name: 'patch.params', type: 'object', desc: 'Parameters, keys from sim.line.types()' },
    { name: 'patch.hidden', type: 'boolean', desc: 'Hide (true) or show (false) it, as the eye in the Assembly Tree does. A hidden component still runs in the simulation.' }],
  returns: 'the component, as sim.line.get(id)',
  example: "sim.line.update(conv.id, { params: { v: 300, run: 1 }, pos: [0, 500, 0] })",
}, (id, p) => updateItem('sim.line.update', need('sim.line.update', id), p, { fixedHolds: true }));
// place: positioning a component just added (it may be the fixed first one); fixedHolds: a fixed component
// is not moved (as line.move refuses it), in the line.
export function updateItem(full, it, p, { place = false, fixedHolds = false } = {}) {
  idle(full); noMate(full);
  const params = checkParams(full, it.type, p.params);
  if (p.name != null && !p.name.trim()) fail('BAD_ARG', `${full}: the name must not be empty`);
  if (p.color != null && !/^#[0-9a-f]{6}$/i.test(p.color)) fail('BAD_ARG', `${full}: color is like '#56a7c8'`);
  const I = () => item(it.id);
  if (fixedHolds && !place && it.fixed && ['pos', 'rot'].some(a => p[a] && p[a].some((x, i) => Math.abs(it[a][i] - x) > 1e-9)))
    fail('REFUSED', `${full}: ${it.name} is fixed, so its position and rotation stay. Call sim.line.float('${it.id}') first.`);
  const sel0 = S.sel || null;
  try { oneStep(() => {
    for (const k of ['name', 'brand', 'model', 'color']) if (p[k] != null && I()[k] !== p[k]) field(I(), k, p[k]);
    for (const [k, v] of Object.entries(params)) if (I().p[k] !== v) field(I(), 'p.' + k, v);
    for (const a of ['pos', 'rot']) if (p[a]) for (let i = 0; i < 3; i++) if (Math.abs(I()[a][i] - p[a][i]) > 1e-9) {
      field(I(), `${a}.${i}`, p[a][i]);
      if (Math.abs(I()[a][i] - p[a][i]) > 1e-6) fail('REFUSED', `${full}: ${said() || `${it.name} can't move there`}`);
    }
    if (p.hidden != null && !!I().hidden !== p.hidden) listen(() => toggleHidden(it.id));
  }); } catch (e) { if ((S.sel || null) !== sel0) select(sel0 && item(sel0) ? sel0 : null); throw e; }
  return itemJSON(item(it.id), { full: true });
}

L('move', {
  summary: 'Move a component: by a world offset (as the arrow keys nudge it) or to a position in its parent frame (as typing X, Y, Z does). Fixed components do not move; mated components come along.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.by', type: 'number[3]', desc: 'Offset in mm along the world X, Y, Z' }, { name: 'opts.to', type: 'number[3]', desc: 'Position in mm in the parent frame' }],
  returns: '{ id, pos, world }',
  example: "sim.line.move(id, { by: [100, 0, 0] })",
}, (id, o) => {
  const full = 'sim.line.move', it = need(full, id);
  idle(full); noMate(full);
  if (!o.by === !o.to) fail('BAD_ARG', `${full}: give opts.by or opts.to`);
  if (it.fixed) fail('REFUSED', `${full}: ${it.name} is fixed. Call sim.line.float('${id}') first.`);
  if (o.to) updateItem(full, it, { pos: o.to });
  else { select(id); const w0 = JSON.stringify(itemJSON(it).world); listen(() => nudge(...o.by)); if (JSON.stringify(itemJSON(item(id)).world) === w0 && o.by.some(x => x)) fail('REFUSED', `${full}: ${said() || `${it.name} can't move that way`}`); }
  const j = itemJSON(item(id)); return { id, pos: j.pos, world: j.world };
});

L('rotate', {
  summary: 'Turn a component: by an angle about the vertical axis (as Rotate 90° and the R key do), or to rotation angles in its parent frame.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.by', type: 'number', desc: 'Degrees about Z (counterclockwise seen from above)' }, { name: 'opts.to', type: 'number[3]', desc: 'Rotation in degrees about X, Y, Z (ZYX order)' }],
  returns: '{ id, rot, world }',
  example: "sim.line.rotate(id, { by: 90 })",
}, (id, o) => {
  const full = 'sim.line.rotate', it = need(full, id);
  idle(full); noMate(full);
  if ((o.by == null) === !o.to) fail('BAD_ARG', `${full}: give opts.by or opts.to`);
  if (it.fixed) fail('REFUSED', `${full}: ${it.name} is fixed. Call sim.line.float('${id}') first.`);
  if (o.to) updateItem(full, it, { rot: o.to });
  else { select(id); listen(() => rotZ(o.by)); }
  const j = itemJSON(item(id)); return { id, rot: j.rot, world: j.world };
});

L('remove', {
  summary: 'Delete a component, with the components mounted on it and its mates, as Delete does (Undo brings them back).',
  params: [{ name: 'id', type: 'string', required: true }],
  returns: 'string[]: the ids deleted',
  example: 'sim.line.remove(id)',
}, id => removeItem('sim.line.remove', id));
export function removeItem(full, id) {
  const it = need(full, id); idle(full); noMate(full);
  const before = new Set(S.doc.items.map(i => i.id));
  select(id); listen(() => del());
  if (item(id)) fail('REFUSED', `${full}: ${said() || 'not deleted'}`);
  return [...before].filter(x => !item(x));
}

L('duplicate', {
  summary: 'Copy a component with the components mounted on it (Copy, Ctrl+D). The copy stands beside it.',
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
  summary: 'Make a component move with another one (Moves with in Properties), keeping where it is now: on its belt, table top, carriage, top, or a part of a library component (mount names from sim.line.get(id).mounts, or "body").',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.to', type: 'string', required: true, desc: 'Id of the component it moves with' }, { name: 'opts.mount', type: 'string', desc: "Mount name, default the host's main mount" }],
  returns: 'the component, as sim.line.get(id)',
  example: "sim.line.attach(product.id, { to: conv.id })",
}, (id, o) => {
  const full = 'sim.line.attach', it = need(full, id), h = need(full, o.to); idle(full); noMate(full);
  if (!canHost(h.id, it)) fail('BAD_ARG', `${full}: ${it.name} can't move with ${h.name} (itself, or something mounted on it)`);
  const mounts = Object.keys(world.rt.get(h.id).mounts || {});
  const m = o.mount || T(h).mount || mounts[0] || 'body';
  if (m !== 'body' && !mounts.includes(m)) fail('BAD_ARG', `${full}: ${h.name} has no mount ${m}. Mounts: ${['body', ...mounts].join(', ')}`);
  listen(() => attachTo(it, h.id, m));
  return itemJSON(item(id), { full: true });
});
L('detach', {
  summary: 'Detach a component (U): it no longer moves with its host and its mates are removed. It stays where it is.',
  params: [{ name: 'id', type: 'string', required: true }],
  returns: 'the component, as sim.line.get(id)',
  example: 'sim.line.detach(id)',
}, id => {
  const full = 'sim.line.detach', it = need(full, id); idle(full); noMate(full);
  listen(() => detach(it));
  return itemJSON(item(id), { full: true });
});
for (const [nm, v] of [['fix', true], ['float', false]]) L(nm, {
  summary: v ? 'Fix a component in place (in the line a component standing on another is fixed on it and moves with it).' : 'Float a fixed component so it can be moved again.',
  params: [{ name: 'id', type: 'string', required: true }],
  returns: 'the component, as sim.line.get(id)',
  example: `sim.line.${nm}(id)`,
}, id => { const full = 'sim.line.' + nm, it = need(full, id); idle(full); noMate(full); listen(() => setFixed(it, v)); return itemJSON(item(id), { full: true }); });

L('loadSample', {
  summary: 'Load the sample line (Sample on the toolbar). Undo goes back to the line before.',
  params: [], returns: 'number of components',
  example: 'sim.line.loadSample()',
}, () => { idle('sim.line.loadSample'); listen(() => $('#bDemo').click()); return S.doc.items.length; });
