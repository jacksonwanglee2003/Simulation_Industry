// sim.assembly: the Assembly environment (and, for the component functions, the Library environment):
// open, insert parts and STEP files, components, Move/Rotate Component, sub-assemblies, Exploded View,
// BOM, Positions, Interference Detection, Component Pattern / Mirror, Export STEP, Save to Library, Add Motion.
import { S, run } from '../core/state.js';
import { exportAsmStep, inAsm, insertAgain, insertCurrentPart, insertFile, newAssembly, openAssembly, openAsmFile } from '../document/asm.js';
import { closeDesigner } from '../document/designer.js';
import { persist } from '../document/lifecycle.js';
import { asmToLibrary } from '../document/lib-env.js';
import { saveAsmToLibrary } from '../document/lib-asm.js';
import { closePart } from '../document/part.js';
import { item } from '../document/query.js';
import { dissolveSub, fixAll, fixSub, formSub, setFlexible, toggleSupSub } from '../document/subasm.js';
import { subById, subItems, subLabel, subsOf } from '../mates/sub.js';
import { addStep, applyPos, bom, closeTool, delPos, delStep, openTool, savePos, toggleExplode } from '../ui/asm-tools.js';
import { bomCSV } from '../document/asm-extra.js';
import { calcInterf, closeInterf, openInterf } from '../ui/interfere-pm.js';
import { mcApply, closeMovePM, openMovePM } from '../ui/move-pm.js';
import { closePattern, openPattern, patOK } from '../ui/pattern-pm.js';
import { defMap } from '../ui/properties.js';
import { featWorld } from '../mates/features.js';
import { world } from '../viewport/scene.js';
import { select } from '../viewport/selection.js';
import { clone, def, fail, idle, leaving, listen, listenAsync, mode, num, oneOf, partFree, round, said, worldPose } from './core.js';
import { itemJSON, need } from './items.js';
import { oneStep, placed, removeItem, updateItem } from './line.js';
import { libFull } from './library.js';
import { libGet } from '../document/library.js';
import { stateOf } from './app.js';

const ASM = ['assembly'], DES = ['assembly', 'library'];
const A = (name, meta, fn) => def('assembly', name, { modes: ASM, ...meta }, fn);
const busy = full => { idle(full); if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`); };

A('open', {
  summary: 'Open the Assembly environment (Assembly on the toolbar): the assembly last worked on, or the given .asm.json document (as Open does with the file). From Part it goes back first.',
  modes: null,
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.doc', type: 'object', doc: true, desc: 'An .asm.json document (from sim.app.getDocument() in Assembly, or a file)' }],
  returns: 'Promise<sim.app.state()>', example: 'await sim.assembly.open()',
}, async (o = {}) => {
  const full = 'sim.assembly.open'; leaving(full);
  if (S.mode === 'part') closePart();
  if (o.doc) { if (o.doc.kind !== 'assembly') fail('BAD_ARG', `${full}: opts.doc must be an assembly document (kind 'assembly')`); const ok = await listenAsync(() => openAsmFile((o.doc.title || 'Assembly') + '.asm.json', JSON.stringify(o.doc))); if (!ok) fail('REFUSED', `${full}: ${said() || 'could not read the assembly'}`); }
  else if (!inAsm()) openAssembly();
  return stateOf();
});
A('close', {
  summary: 'Back to Line: close the Assembly environment (the assembly is kept as a draft in the browser).',
  modes: DES, params: [], returns: "'line'", example: 'sim.assembly.close()',
}, () => { idle('sim.assembly.close'); if (S.mate) fail('REFUSED', 'sim.assembly.close: a Mate PropertyManager is open. Call sim.mates.cancel() first.'); closeDesigner(); return mode(); });
A('new', {
  summary: 'Start a new empty assembly (New in Assembly).',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.title', type: 'string', desc: 'Assembly name' }],
  returns: 'sim.app.state()', example: "sim.assembly.new({ title: 'Gripper' })",
}, (o = {}) => {
  if (o.title != null && !o.title.trim()) fail('BAD_ARG', 'sim.assembly.new: opts.title must not be empty');
  busy('sim.assembly.new'); newAssembly();
  if (o.title) { S.doc.title = o.title.trim(); document.getElementById('title').value = S.doc.title; persist(); }
  return stateOf();
});

A('insert', {
  summary: "Insert Components: a STEP file (its assembly structure kept: each part placed, named and colored as in the file), a part (.part.json object), an assembly (.asm.json object, comes in as a rigid sub-assembly when the assembly has components), the part open in the Part environment (current: true) or another copy of a part already in the assembly (source key). The first component of an empty assembly is fixed; later ones go beside the assembly (or around opts.at). Library components: sim.library.insert. One Undo step.",
  modes: DES,
  params: [{ name: 'opts', type: 'object', required: true },
    { name: 'opts.step', type: 'string', desc: 'STEP file text' }, { name: 'opts.part', type: 'object', doc: true, desc: 'A .part.json document (kind "part")' },
    { name: 'opts.assembly', type: 'object', doc: true, desc: 'An .asm.json document (kind "assembly")' }, { name: 'opts.current', type: 'boolean', desc: 'The part open in the Part environment' },
    { name: 'opts.source', type: 'string', desc: 'Source key of a part already inserted (component.source)' },
    { name: 'opts.name', type: 'string', desc: 'Name of what comes in: the component (one part), or the rigid sub-assembly that several come in as (a STEP assembly or an .asm.json inserted into an assembly that has components). A file extension (.step, .stp, .part.json, .asm.json) is dropped ("plate.step" names it plate). Left out: the name the file or part gives' }, { name: 'opts.at', type: 'number[3]', desc: 'Where to put it (mm), as a file dropped on the view' }],
  returns: 'Promise<component[]> (the new components, as sim.assembly.list gives them)',
  example: "const [plate] = await sim.assembly.insert({ step: stepText, name: 'plate.step' });",
}, async o => {
  const full = 'sim.assembly.insert'; busy(full);
  const given = ['step', 'part', 'assembly', 'current', 'source'].filter(k => o[k] != null && o[k] !== false);
  if (given.length !== 1) fail('BAD_ARG', `${full}: give exactly one of opts.step, opts.part, opts.assembly, opts.current, opts.source`);
  const at = o.at ? { x: o.at[0], y: o.at[1], z: o.at[2] } : null, cn = o.name ? o.name.replace(/\.(step|stp|part\.json|asm\.json)$/i, '').trim() : '';
  const opt = { ...(at ? { at } : {}), ...(cn ? { name: cn } : {}) };
  const before = new Set(S.doc.items.map(i => i.id)), m0 = mode(), gen0 = run.gen;
  let made;
  if (o.step != null) { if (!/ISO-10303-21/.test(o.step.slice(0, 2000))) fail('BAD_ARG', `${full}: opts.step is not STEP text (it should start with ISO-10303-21)`); const nm = /\.(step|stp)$/i.test(o.name || '') ? o.name : (o.name || 'Part') + '.step'; made = await listenAsync(() => insertFile(nm, o.step, opt)); }
  else if (o.part) { if (o.part.kind !== 'part') fail('BAD_ARG', `${full}: opts.part must be a part document (kind 'part')`); made = await listenAsync(() => insertFile((o.name || o.part.name || 'Part').replace(/\.part\.json$/i, '') + '.part.json', JSON.stringify(o.part), opt)); }
  else if (o.assembly) { if (o.assembly.kind !== 'assembly') fail('BAD_ARG', `${full}: opts.assembly must be an assembly document (kind 'assembly')`); made = await listenAsync(() => insertFile((o.name || o.assembly.title || 'Assembly').replace(/\.asm\.json$/i, '') + '.asm.json', JSON.stringify(o.assembly), opt)); }
  else if (o.current) made = await listenAsync(() => insertCurrentPart(opt));
  else made = await listenAsync(() => insertAgain(o.source, opt));
  const msg = said();
  // the user (or another call) left the environment while the files were read: say so, never an empty success
  if (mode() !== m0 || run.gen !== gen0)
    fail('REFUSED', `${full}: the app left the ${m0 === 'library' ? 'Library environment' : 'Assembly environment'} (or opened another document) before the insert finished, so nothing was inserted. Call sim.${m0 === 'library' ? 'library.edit' : 'assembly.open'}() and insert again.`);
  made = (made || []).filter(i => item(i.id));
  if (!made.length && S.doc.items.every(i => before.has(i.id))) fail('REFUSED', `${full}: ${msg || 'nothing was inserted'}`);
  await built(made.map(i => i.id));
  const D = defMap(); return made.map(i => itemJSON(item(i.id), { D }));
});
// wait until the kernel has built the parts' meshes (their faces can be mated then)
async function built(ids) {
  const t0 = Date.now();
  while (ids.some(id => { const r = world.rt.get(id); return item(id) && !(r && r.own.some(m => m.userData.cad)); })) { if (Date.now() - t0 > 120000) break; await new Promise(r => setTimeout(r, 30)); }
}

A('list', {
  summary: 'The components of the assembly (or the parts in the Library environment): id, name, pose, fixed, hidden, suppressed, constraint state and degrees of freedom, sub-assembly, part source.',
  modes: DES, params: [], returns: '[{ id, name, type, label, pos, rot, world, parent, fixed, hidden, suppressed, spawned, state, dof, subassembly?, source?, body?, library?, parts? }] (label: the kind of component as the app names it, or null; subassembly: a component in one; source and body: parts; library and parts: library components)',
  example: 'sim.assembly.list()',
}, () => { const D = defMap(); return S.doc.items.map(i => itemJSON(i, { D })); });
A('get', {
  summary: 'One component, with its color and parameters.', modes: DES,
  params: [{ name: 'id', type: 'string', required: true }], returns: 'component, as sim.assembly.list gives it, with color, brand, model, params, mounts', example: 'sim.assembly.get(id)',
}, id => itemJSON(need('sim.assembly.get', id), { full: true }));
A('update', {
  summary: 'Change a component as Properties and its tree row do: rename it, change its color, type its position and rotation (mates hold; a move they do not allow is refused), Fix / Float it (fixed), hide or show it (hidden), suppress or unsuppress it (suppressed: left out of the assembly, not shown, mated, exported or counted, but kept in the file). One Undo step.',
  modes: DES,
  params: [{ name: 'id', type: 'string', required: true }, { name: 'patch', type: 'object', required: true }, { name: 'patch.name', type: 'string', desc: 'New name' }, { name: 'patch.color', type: 'string', desc: "'#rrggbb'" },
    { name: 'patch.pos', type: 'number[3]', desc: 'Origin position (mm)' }, { name: 'patch.rot', type: 'number[3]', desc: 'Rotation (degrees, ZYX)' },
    { name: 'patch.fixed', type: 'boolean', desc: 'Fix it where it is (true) or float it (false), as the lock on its tree row' },
    { name: 'patch.hidden', type: 'boolean', desc: 'Hide (true) or show (false), as the eye on its tree row; its mates stay' },
    { name: 'patch.suppressed', type: 'boolean', desc: 'Suppress (true) or unsuppress (false)' }],
  returns: 'component, as sim.assembly.get', example: "sim.assembly.update(id, { name: 'Base plate', color: '#9aa1a9' }); sim.assembly.update(id, { fixed: false, hidden: true })",
}, (id, p) => { const full = 'sim.assembly.update'; busy(full); return updateItem(full, need(full, id), p); });

// Move/Rotate Component typed in the PropertyManager: open it, type, Apply, close.
function moveVia(full, id, kind, set) {
  const it = need(full, id); busy(full);
  if (it.fixed) fail('REFUSED', `${full}: ${it.name} is fixed. Call sim.assembly.update('${id}', { fixed: false }) first.`);
  select(id); listen(() => openMovePM(kind));
  if (!S.mc) fail('REFUSED', `${full}: ${said()}`);
  let r;
  try { set(S.mc); r = listen(() => mcApply()); } finally { closeMovePM(); }
  if (!r) fail('REFUSED', `${full}: ${said() || `${it.name} can't move that way: its mates hold it there`}`);
  return placed(id, r === 'limit', said() || null);
}
A('move', {
  summary: 'Move Component, typed: by a delta (By Delta XYZ) or to a position of the component origin (To XYZ Position), or along a feature direction (Along Entity, opts.along = a ref from sim.mates.features with opts.distance). Mated parts come along; a move stops at a limit mate (limited: true) and a move the mates do not allow at all throws REFUSED. One Undo step.',
  modes: DES,
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.by', type: 'number[3]', desc: 'Offset (mm)' }, { name: 'opts.to', type: 'number[3]', desc: 'Origin position (mm)' },
    { name: 'opts.along', type: 'object', desc: 'Direction: an edge, axis or face ref' }, { name: 'opts.distance', type: 'number', desc: 'mm along opts.along' }],
  returns: '{ id, pos, rot, world: { pos, rot }, limited, note } (as sim.line.move; limited: a limit mate stopped it, note: what the app said, or null)', example: "sim.assembly.move(slider.id, { by: [50, 0, 0] })",
}, (id, o) => {
  const full = 'sim.assembly.move';
  const k = ['by', 'to', 'along'].filter(x => o[x] != null);
  if (k.length !== 1) fail('BAD_ARG', `${full}: give one of opts.by, opts.to, opts.along (with opts.distance)`);
  if (o.along && typeof o.distance !== 'number') fail('BAD_ARG', `${full}: opts.along needs opts.distance (mm)`);
  if (o.along && !featWorld(world, o.along.ref || o.along)) fail('BAD_ARG', `${full}: opts.along is not a feature of the assembly (use a ref from sim.mates.features())`);
  return moveVia(full, id, 'move', M => {
    if (o.by) { M.mode = 'delta'; M.d = o.by.slice(); } else if (o.to) { M.mode = 'xyz'; M.p = o.to.slice(); }
    else { M.mode = 'entity'; M.ent = clone(o.along.ref || o.along); M.d = [o.distance, 0, 0]; }
  });
});
A('rotate', {
  summary: 'Rotate Component, typed: by angles about the assembly X, Y and Z through the component centre (By Delta XYZ, X first, as sim.line.rotate), to rotation angles (opts.to, as typed in Properties), or about a feature axis (About Entity: opts.about = a ref with opts.angle). Large turns go in 45° steps so gears and screws follow. A turn the mates do not allow throws REFUSED. One Undo step.',
  modes: DES,
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object', required: true },
    { name: 'opts.by', type: 'number[3]', desc: 'Degrees about X, Y, Z' }, { name: 'opts.to', type: 'number[3]', desc: 'Rotation in degrees about X, Y, Z (ZYX order)' },
    { name: 'opts.about', type: 'object', desc: 'Axis: an edge, axis or face ref' }, { name: 'opts.angle', type: 'number', desc: 'Degrees about opts.about' }],
  returns: '{ id, pos, rot, world: { pos, rot }, limited, note } (as sim.line.rotate)', example: "sim.assembly.rotate(gear.id, { about: axisRef, angle: 90 })",
}, (id, o) => {
  const full = 'sim.assembly.rotate';
  if (['by', 'to', 'about'].filter(x => o[x] != null).length !== 1) fail('BAD_ARG', `${full}: give one of opts.by, opts.to, opts.about (with opts.angle)`);
  if (o.to) { const it = need(full, id); busy(full); if (it.fixed) fail('REFUSED', `${full}: ${it.name} is fixed. Call sim.assembly.update('${id}', { fixed: false }) first.`); updateItem(full, it, { rot: o.to }); return placed(id); }
  if (o.about && typeof o.angle !== 'number') fail('BAD_ARG', `${full}: opts.about needs opts.angle (degrees)`);
  if (o.about && !featWorld(world, o.about.ref || o.about)) fail('BAD_ARG', `${full}: opts.about is not a feature of the assembly`);
  return moveVia(full, id, 'rotate', M => { if (o.by) { M.mode = 'delta'; M.a = o.by.slice(); } else { M.mode = 'entity'; M.ent = clone(o.about.ref || o.about); M.ang = o.angle; } });
});
A('remove', {
  summary: 'Delete a component and its mates (Delete). When it was the only fixed one, the first component left becomes fixed. One Undo step.',
  modes: DES, params: [{ name: 'id', type: 'string', required: true }], returns: '{ removed: [ids] }', example: 'sim.assembly.remove(id).removed',
}, id => removeItem('sim.assembly.remove', id));
A('fixAll', {
  summary: 'Fix All Components (true) or Float All Components (false: every one floats but the first, which stays fixed).',
  params: [{ name: 'fixed', type: 'boolean', default: true, desc: 'true: Fix all the components; false: Float all but the first' }], returns: 'number of components fixed', example: 'sim.assembly.fixAll(false)',
}, (v = true) => { busy('sim.assembly.fixAll'); listen(() => fixAll(v)); return S.doc.items.filter(i => i.fixed).length; });
// ---- sub-assemblies
const subJSON = s => { const its = subItems(S.doc, s.id); return { id: s.id, name: s.name, label: subLabel(S.doc, s), rigid: !s.flex, components: its.map(i => i.id), fixed: its.length > 0 && its.every(i => i.fixed), suppressed: its.length > 0 && its.every(i => i.sup), file: s.file || null, library: s.lib ? clone(s.lib) : null }; };
const needSub = (full, sid) => { const s = subById(S.doc, sid); if (!s) fail('NOT_FOUND', `${full}: no sub-assembly ${sid}. sim.assembly.subassemblies() lists them.`); return s; };
A('subassemblies', {
  summary: 'The sub-assemblies: id, name, label (name<n>), rigid or flexible, components.',
  params: [], returns: '[{ id, name, label, rigid, components, fixed, suppressed, file, library }] (file: the file it came from, library: { id, version } of the library component it is, else null)', example: 'sim.assembly.subassemblies()',
}, () => subsOf(S.doc).filter(s => subItems(S.doc, s.id).length).map(subJSON));
A('formSubassembly', {
  summary: 'Form New Sub-assembly from components that are in none yet (rigid: they move as one body).',
  params: [{ name: 'ids', type: 'string[]', required: true, desc: 'Component ids' }, { name: 'name', type: 'string', desc: 'Sub-assembly name' }],
  returns: 'sub-assembly', example: "sim.assembly.formSubassembly([a.id, b.id], 'Gripper')",
}, (ids, name) => { const full = 'sim.assembly.formSubassembly'; busy(full); for (const id of ids) need(full, id); const s = listen(() => formSub(ids, name)); if (!s) fail('REFUSED', `${full}: ${said()}`); return subJSON(s); });
A('updateSubassembly', {
  summary: 'Change a sub-assembly as its tree row does: Make Sub-assembly Rigid (rigid true: it moves as one body, its mates held as they are) or Flexible (false: its parts move as its own mates allow), Fix / Float it (fixed), Suppress / Unsuppress it (suppressed: all its components). One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Sub-assembly id' }, { name: 'patch', type: 'object', required: true },
    { name: 'patch.rigid', type: 'boolean', desc: 'Rigid (true: moves as one) or flexible (false: its parts move by their own mates)' }, { name: 'patch.fixed', type: 'boolean', desc: 'Fix (true) or float (false) the sub-assembly' }, { name: 'patch.suppressed', type: 'boolean', desc: 'Suppress (true) or unsuppress (false) it with its components' }],
  returns: 'sub-assembly, as sim.assembly.subassemblies gives it', example: 'sim.assembly.updateSubassembly(sid, { rigid: false })',
}, (sid, p) => {
  const full = 'sim.assembly.updateSubassembly'; busy(full); needSub(full, sid);
  const cur = () => subJSON(subById(S.doc, sid));
  oneStep(() => {
    if (p.suppressed === false && cur().suppressed) listen(() => toggleSupSub(sid));
    if (p.rigid != null && cur().rigid !== p.rigid) listen(() => setFlexible(sid, !p.rigid));
    if (p.fixed != null && cur().fixed !== p.fixed && !listen(() => fixSub(sid, p.fixed))) fail('REFUSED', `${full}: ${said() || 'not changed'}`);
    if (p.suppressed === true && !cur().suppressed) listen(() => toggleSupSub(sid));
  });
  return cur();
});
A('dissolve', {
  summary: 'Dissolve Sub-assembly: its components and mates stay, as components of the assembly.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Sub-assembly id' }], returns: '{ removed: [the sub-assembly id], components: [ids it held] }', example: 'sim.assembly.dissolve(sid).components',
}, sid => { const full = 'sim.assembly.dissolve'; busy(full); const ids = subItems(S.doc, needSub(full, sid).id).map(i => i.id); listen(() => dissolveSub(sid)); return { removed: [sid], components: ids }; });

// ---- Exploded View
const stepJSON = s => ({ id: s.id, name: s.name, components: s.ids.slice(), direction: s.dir.slice(), distance: s.dist });
A('explodeSteps', {
  summary: 'The Explode Steps of the exploded view, in order.', params: [], returns: '[{ id, name, components, direction, distance }]', example: 'sim.assembly.explodeSteps()',
}, () => ((S.doc.explode && S.doc.explode.steps) || []).map(stepJSON));
A('addExplodeStep', {
  summary: 'Add an Explode Step (Exploded View PropertyManager): the components move along an assembly axis by a distance in the exploded drawing (a component of a rigid sub-assembly takes the whole sub-assembly). Only the drawing moves: mates, Save and Export STEP keep the assembled positions. The view is left exploded.',
  params: [{ name: 'opts', type: 'object', required: true }, { name: 'opts.ids', type: 'string[]', required: true, desc: 'Components the step moves' },
    { name: 'opts.axis', type: 'string', default: "'z'", desc: "'x', 'y' or 'z'" }, { name: 'opts.reverse', type: 'boolean', desc: 'Along −axis' }, { name: 'opts.distance', type: 'number', required: true, desc: 'mm' }],
  returns: 'the step', example: "sim.assembly.addExplodeStep({ ids: [lid.id], axis: 'z', distance: 120 })",
}, o => {
  const full = 'sim.assembly.addExplodeStep'; busy(full);
  for (const id of o.ids) need(full, id);
  if (!o.ids.length) fail('BAD_ARG', `${full}: opts.ids must name at least one component`);
  const ax = oneOf(full, 'opts.axis', o.axis || 'z', ['x', 'y', 'z']);
  if (!o.distance) fail('BAD_ARG', `${full}: opts.distance must not be 0`);
  listen(() => openTool('exp')); if (!S.atool) fail('REFUSED', `${full}: ${said()}`);
  Object.assign(S.atool, { sel: o.ids.slice(), axis: ax, flip: o.reverse ? 1 : 0, dist: o.distance });
  let s; try { s = listen(() => addStep()); } finally { closeTool(); }
  if (!s) { toggleExplode(false); fail('REFUSED', `${full}: ${said()}`); }
  toggleExplode(true);
  return stepJSON(s);
});
A('removeExplodeStep', {
  summary: 'Delete an Explode Step.', params: [{ name: 'id', type: 'string', required: true, desc: 'Step id' }], returns: '{ removed: [id] }', example: 'sim.assembly.removeExplodeStep(stepId)',
}, id => { const full = 'sim.assembly.removeExplodeStep'; busy(full); if (!((S.doc.explode && S.doc.explode.steps) || []).some(s => s.id === id)) fail('NOT_FOUND', `${full}: no step ${id}`); delStep(id); return { removed: [id] }; });
A('explode', {
  summary: 'Explode (true) or Collapse (false) the exploded view in the 3D view.',
  params: [{ name: 'exploded', type: 'boolean', default: true, desc: 'true: show the exploded view; false: collapse it' }], returns: 'boolean: exploded', example: 'sim.assembly.explode(true)',
}, (on = true) => { if (on && !((S.doc.explode && S.doc.explode.steps) || []).length) fail('REFUSED', 'sim.assembly.explode: the assembly has no exploded view yet. Add steps with sim.assembly.addExplodeStep().'); return toggleExplode(on); });

// ---- BOM, Positions, Interference, Pattern
A('bom', {
  summary: "Bill of Materials: 'parts' (Parts only), 'top' (Top-level only: each sub-assembly one row) or 'indented'. Suppressed components are left out. With opts.csv the CSV text Export CSV writes.",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.mode', type: 'string', default: "'parts'", desc: "'parts', 'top' or 'indented'" }, { name: 'opts.csv', type: 'boolean', desc: 'Return CSV text' }],
  returns: '[{ no, name, qty, file, ids, level, sub? }] or string (CSV)', example: "sim.assembly.bom({ mode: 'indented' })",
}, (o = {}) => { const m = oneOf('sim.assembly.bom', 'opts.mode', o.mode || 'parts', ['parts', 'top', 'indented']); const rows = bom(m); return o.csv ? bomCSV(rows) : clone(rows); });
const posJSON = p => ({ id: p.id, name: p.name, components: Object.keys(p.poses || {}).length });
A('positions', {
  summary: 'The saved Positions (Mate Controller).', params: [], returns: '[{ id, name, components }]', example: 'sim.assembly.positions()',
}, () => (S.doc.positions || []).map(posJSON));
A('savePosition', {
  summary: 'Save where the mechanism stands now under a name (Positions).', params: [{ name: 'name', type: 'string', desc: 'Position name' }],
  returns: 'the position', example: "sim.assembly.savePosition('Open')",
}, name => { busy('sim.assembly.savePosition'); const p = listen(() => savePos(name || '')); if (!p) fail('REFUSED', `sim.assembly.savePosition: ${said() || 'not saved'}`); return posJSON(p); });
A('goToPosition', {
  summary: 'Move the mechanism to a saved Position (Go). One Undo step.', params: [{ name: 'id', type: 'string', required: true, desc: 'Position id' }],
  returns: 'true', example: 'sim.assembly.goToPosition(posId)',
}, id => { const full = 'sim.assembly.goToPosition'; busy(full); if (!(S.doc.positions || []).some(p => p.id === id)) fail('NOT_FOUND', `${full}: no position ${id}`); if (!listen(() => applyPos(id))) fail('REFUSED', `${full}: ${said()}`); return true; });
A('removePosition', {
  summary: 'Delete a saved Position.', params: [{ name: 'id', type: 'string', required: true, desc: 'Position id (sim.assembly.positions())' }], returns: '{ removed: [id] }', example: 'sim.assembly.removePosition(posId)',
}, id => { const full = 'sim.assembly.removePosition'; busy(full); if (!(S.doc.positions || []).some(p => p.id === id)) fail('NOT_FOUND', `${full}: no position ${id}`); delPos(id); return { removed: [id] }; });
A('interference', {
  summary: 'Interference Detection: every pair of components whose solids overlap, with the shared volume (mm³), computed on the CAD kernel. Touching faces do not count; hidden and suppressed components are left out. Changes nothing.',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.withinSubassemblies', type: 'boolean', default: true, desc: 'false: leave out pairs inside one sub-assembly' }],
  returns: 'Promise<[{ a, b, volume }]>', example: 'await sim.assembly.interference()',
}, async (o = {}) => {
  const full = 'sim.assembly.interference'; busy(full);
  listen(() => openInterf()); if (!S.idf) fail('REFUSED', `${full}: ${said()}`);
  try {
    let r = await calcInterf();
    if (o.withinSubassemblies === false && r) r = r.filter(p => !(item(p.a).sub && item(p.a).sub === item(p.b).sub));
    if (!r) fail('INTERNAL', `${full}: ${said() || 'Interference Detection failed'}`);
    return r.map(p => ({ a: p.a, b: p.b, volume: round(p.vol, 1000) }));
  } finally { closeInterf(); }
});
A('pattern', {
  summary: 'Linear or Circular Component Pattern, or Mirror Components: copies of the seed components along a direction (spacing, count), about an axis (count, angle or equal spacing over 360°) or across a planar face. keepWithSeed holds each copy to its seed with a Lock mate; oppositeHand (mirror) makes a mirrored part for seeds that are not symmetric. One Undo step.',
  params: [{ name: 'opts', type: 'object', required: true }, { name: 'opts.type', type: 'string', required: true, desc: "'linear', 'circular' or 'mirror'" },
    { name: 'opts.ids', type: 'string[]', required: true, desc: 'Seed components' }, { name: 'opts.ref', type: 'object', required: true, desc: 'Direction (edge, axis, face), axis or mirror plane: a ref from sim.mates.features()' },
    { name: 'opts.count', type: 'number', desc: 'Instances, seed included: a whole number from 2 to 100 (linear, circular; default 3 / 4)' }, { name: 'opts.spacing', type: 'number', desc: 'Linear: mm between instances, above 0 (default 100; reverse for the other way)' },
    { name: 'opts.angle', type: 'number', desc: 'Circular: degrees between instances (when equal is false), above 0 and at most 360' }, { name: 'opts.equal', type: 'boolean', desc: 'Circular: spread equally over 360° (default true)' },
    { name: 'opts.reverse', type: 'boolean', desc: 'Reverse the direction' }, { name: 'opts.keepWithSeed', type: 'boolean', default: true, desc: 'Hold each copy to its seed with a Lock mate' }, { name: 'opts.oppositeHand', type: 'boolean', desc: 'Mirror: create opposite-hand versions' }],
  returns: 'Promise<component[]> (the copies)', example: "await sim.assembly.pattern({ type: 'linear', ids: [pin.id], ref: edgeRef, count: 4, spacing: 50 })",
}, async o => {
  const full = 'sim.assembly.pattern'; busy(full);
  const t = oneOf(full, 'opts.type', o.type, ['linear', 'circular', 'mirror']);
  for (const id of o.ids) { const it = need(full, id); if (it.type !== 'cad') fail('BAD_ARG', `${full}: ${it.name} is not a part`); }
  const f = clone(o.ref.ref || o.ref); if (!featWorld(world, f)) fail('BAD_ARG', `${full}: opts.ref is not a feature of the assembly (use a ref from sim.mates.features())`);
  if (o.count != null && !(Number.isInteger(o.count) && o.count >= 2 && o.count <= 100)) fail('BAD_ARG', `${full}: opts.count must be a whole number from 2 to 100`);
  // a spacing of 0 or an angle of 0 puts every copy on its seed: out of range, as the Part's patterns refuse d 0
  if (o.spacing != null) num(full, 'opts.spacing (mm; opts.reverse for the other way)', o.spacing, { gt: 0 });
  if (o.angle != null) num(full, 'opts.angle (°)', o.angle, { gt: 0, max: 360 });
  select(null); listen(() => openPattern(t)); if (!S.pat) fail('REFUSED', `${full}: ${said()}`);
  try {
    const P = S.pat;
    P.ent = f; P.want = 'seed'; P.seeds = o.ids.slice();
    if (o.count != null) P.n = o.count; if (o.spacing != null) P.gap = o.spacing; if (o.angle != null) P.ang = o.angle;
    if (o.equal != null) P.eq = o.equal ? 1 : 0; if (o.reverse != null) P.flip = o.reverse ? 1 : 0;
    if (o.keepWithSeed != null) P.keep = o.keepWithSeed ? 1 : 0; if (o.oppositeHand != null) P.opp = o.oppositeHand ? 1 : 0;
    const W = featWorld(world, f);
    if (t === 'mirror' && W.k !== 'plane') fail('BAD_ARG', `${full}: Mirror needs a planar face for opts.ref`);
    if (t === 'circular' && W.k !== 'axis') fail('BAD_ARG', `${full}: Circular Pattern needs an axis, circular edge or cylindrical face for opts.ref`);
    const made = await listenAsync(() => patOK());
    if (!made || !made.length) fail('REFUSED', `${full}: ${said() || 'no copies were made'}`);
    await built(made.map(i => i.id));
    return made.map(i => itemJSON(item(i.id)));
  } finally { closePattern(); }
});

A('exportStep', {
  summary: 'Export STEP: the whole assembly as one STEP file text (an assembly with each part named, colored and placed; sub-assemblies nested). Suppressed components are left out. Returns the text instead of saving a file.',
  params: [], returns: 'Promise<{ text, count }>', example: 'const { text } = await sim.assembly.exportStep();',
}, async () => {
  const full = 'sim.assembly.exportStep'; busy(full);
  const r = await listenAsync(() => exportAsmStep({ save: false }));
  if (!r || typeof r !== 'object') fail('REFUSED', `${full}: ${said() || 'could not export'}`);
  return { text: r.text, count: r.count };
});
A('saveToLibrary', {
  summary: 'Save to Library: keep the assembly (parts, mates, sub-assemblies, exploded view, positions) as a component in My Components. update: true makes a new version of the library component it was opened from (sim.library.openInAssembly), keeping its motions. The assembly stays open and linked to the entry.',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.name', type: 'string', desc: 'Component name (default: with update, the name the entry has; else the assembly title; a number is added when taken)' },
    { name: 'opts.category', type: 'string', desc: 'Category' }, { name: 'opts.update', type: 'boolean', desc: 'Update the entry it came from' }],
  returns: 'the library component, as sim.library.get', example: "const c = sim.assembly.saveToLibrary({ name: 'Slide unit', category: 'Linear' });",
}, (o = {}) => {
  const full = 'sim.assembly.saveToLibrary'; busy(full);
  if (o.update && !S.doc.fromLib) fail('BAD_ARG', `${full}: this assembly was not opened from a library component, so there is nothing to update (leave out update to save a new one)`);
  const e = listen(() => saveAsmToLibrary({ name: o.name, cat: o.category, update: !!o.update }));
  if (!e) fail('REFUSED', `${full}: ${said() || 'not saved'}`);
  return libFull(libGet(e.id) || e);
});
A('addMotion', {
  summary: 'Add Motion: open the assembly in the Library environment to give its free degrees of freedom motion (sim.library.addMotion), test it with sim.run and save it with sim.library.save.',
  params: [], returns: "'library'", example: 'sim.assembly.addMotion()',
}, () => { const full = 'sim.assembly.addMotion'; busy(full); if (!listen(() => asmToLibrary())) fail('REFUSED', `${full}: ${said()}`); return mode(); });
