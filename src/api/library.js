// sim.library: the component library (My Components and the bundled components): list, get, search,
// insert into the line or the assembly, properties, versions, delete, export and import; and the Library
// environment, where a component's free degrees of freedom get motion: edit, motions, save.
import { S, run } from '../core/state.js';
import { srcReady } from '../document/cad-src.js';
import { libUpdate } from '../ui/properties.js';
import { slug } from '../ui/dialogs.js';
import { closeDesigner, openDesigner, saveToLibrary } from '../document/designer.js';
import { inAsm } from '../document/asm.js';
import { insertLibComponent, openEntryInAssembly } from '../document/lib-asm.js';
import { libDelete, libDuplicate, libEditProps, libFav, libFile, libGet, libImportApply, libImportPlan, libList, libMissing, libRevert, libText, libToggleFav, libUseSrcs, libVersions, linePack } from '../document/library.js';
import { closePart } from '../document/part.js';
import { item } from '../document/query.js';
import { DRV } from '../simulation/mechanism.js';
import { renderLib } from '../ui/library.js';
import { applyPartField, partAction } from '../ui/part-editor.js';
import { world } from '../viewport/scene.js';
import { select } from '../viewport/selection.js';
import { clone, def, fail, idle, leaving, listen, listenAsync, mode, oneOf, partFree, round, said } from './core.js';
import { itemJSON, need } from './items.js';
import { addVia, oneStep } from './line.js';

const L = (name, meta, fn) => def('library', name, meta, fn);
export function libJSON(c) {
  const m = c.meta || {};
  return { id: c.id, name: c.name, category: m.cat || '', summary: c.sub || '', version: c.v || 1, parts: c.def.items.length, mates: c.def.mates.length, motions: (c.def.drivers || []).length,
    ...(Number.isInteger(c.mdof) ? { dof: c.mdof } : Number.isInteger(c.dof) ? { dof: c.dof } : {}),
    ...(m.maker ? { maker: m.maker } : {}), ...(m.pn ? { partNumber: m.pn } : {}), ...(m.tags ? { tags: m.tags } : {}), ...(m.desc ? { description: m.desc } : {}),
    favourite: libFav(c.id), builtIn: c.src === 'file', assemblyReady: c.def.items.every(i => i.type === 'cad'), ...(libMissing(c).length ? { missingPartFiles: libMissing(c).length } : {}) };
}
const needLib = (full, id) => { const c = libGet(id); if (!c) fail('NOT_FOUND', `${full}: no library component ${id}. sim.library.list() lists them.`); return c; };

L('list', {
  summary: 'The library components (bundled ones and My Components): id, name, category, version, parts, mates, motions, degrees of freedom of the mechanism, maker, part number, tags, description, favourite. Filter by category, search text (name, category, maker, part number, tags, description) or favourites.',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.category', type: 'string', desc: 'Only this category (as list() gives it)' }, { name: 'opts.search', type: 'string', desc: 'Words that must all appear (any case)' }, { name: 'opts.favourite', type: 'boolean', desc: 'true: only the Favourites' }],
  returns: '[{ id, name, category, summary, version, parts, mates, motions, dof?, maker?, partNumber?, tags?, description?, favourite, builtIn, assemblyReady }]',
  example: "sim.library.list({ search: 'slide' })",
}, (o = {}) => {
  const words = String(o.search || '').toLowerCase().split(/\s+/).filter(Boolean);
  return libList().filter(c => (!o.category || ((c.meta && c.meta.cat) || '') === o.category) && (!o.favourite || libFav(c.id)) && words.every(w => libText(c).toLowerCase().includes(w))).map(libJSON);
});
L('get', {
  summary: 'One library component with its parts, mates and motions, and the earlier versions kept.',
  params: [{ name: 'id', type: 'string', required: true }],
  returns: '{ ...list entry, partList: [{ id, name }], mateList: [{ id, type }], motionList: [{ id, part, kind, mode }], versions: [{ v, at, parts, motions }] }',
  example: 'sim.library.get(id)',
}, id => {
  return libFull(needLib('sim.library.get', id));
});
// One library component as sim.library.get gives it (also the result of sim.assembly.saveToLibrary).
export function libFull(c) {
  return { ...libJSON(c), partList: c.def.items.map(i => ({ id: i.id, name: i.name })), mateList: c.def.mates.map(m => ({ id: m.id, type: m.t })),
    motionList: (c.def.drivers || []).map(d => ({ id: d.id, part: d.part, kind: d.k === 'lin' ? 'linear' : 'rotary', mode: d.mode })), versions: libVersions(c.id) };
}

L('insert', {
  summary: 'Insert a library component: in Layout it is placed in the line like a click on it in the Component Library (on the floor, or mounted on opts.on), and its motions run with the line; in Assembly it comes in as a sub-assembly named after it (rigid, or flexible when it moves), beside the assembly or at opts.at. One Undo step.',
  modes: ['line', 'assembly'],
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object' }, { name: 'opts.on', type: 'string', desc: 'Layout: id of the component to mount it on' },
    { name: 'opts.pos', type: 'number[3]', desc: 'Layout: position (mm, parent frame)' }, { name: 'opts.rot', type: 'number[3]', desc: 'Layout: rotation (degrees)' },
    { name: 'opts.at', type: 'number[3]', desc: 'Assembly: where to put it (mm)' }],
  returns: 'Promise<component[]> (Layout: [the new line component, as sim.line.get]; Assembly: the new components, as sim.assembly.list gives them)',
  example: "const [slide] = await sim.library.insert(sliderId, { on: base.id })",
}, async (id, o = {}) => {
  const full = 'sim.library.insert', c = needLib(full, id); idle(full);
  if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`);
  if (inAsm()) {
    if (o.on || o.pos || o.rot) fail('BAD_ARG', `${full}: in Assembly give opts.at (on, pos and rot are for Layout)`);
    const m0 = mode(), gen0 = run.gen;
    const made = await listenAsync(() => insertLibComponent(id, o.at ? { ground: { x: o.at[0], y: o.at[1], z: o.at[2] } } : undefined));
    if (mode() !== m0 || run.gen !== gen0) fail('REFUSED', `${full}: the app left the Assembly environment (or opened another document) before the insert finished, so nothing was inserted. Call sim.assembly.open() and insert again.`);
    if (!made || !made.length) fail('REFUSED', `${full}: ${said() || 'not inserted'}`);
    const t0 = Date.now(); while (made.some(i => { const r = world.rt.get(i.id); return item(i.id) && !(r && r.own.some(m => m.userData.cad)); }) && Date.now() - t0 < 120000) await new Promise(r => setTimeout(r, 30));
    return made.filter(i => item(i.id)).map(i => itemJSON(item(i.id)));
  }
  if (o.at) fail('BAD_ARG', `${full}: in Layout give opts.pos (opts.at is for Assembly)`);
  const host = o.on ? need(full, o.on) : null;
  libUseSrcs(c);
  return [addVia(full, { type: 'custom', name: c.name, def: c.def, lib: c.id, libv: c.v, brand: c.meta && c.meta.maker, model: c.meta && c.meta.pn }, host, o)];
});
L('update', {
  summary: 'Change a library component\'s name and properties (Properties…: category, description, tags, maker, part number) and whether it is in Favourites (favourite). Same version: its parts do not change.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'patch', type: 'object', required: true }, { name: 'patch.name', type: 'string', desc: 'New name (not empty)' }, { name: 'patch.category', type: 'string', desc: 'Category' },
    { name: 'patch.description', type: 'string', desc: 'Description' }, { name: 'patch.tags', type: 'string', desc: 'Tags, separated by spaces' }, { name: 'patch.maker', type: 'string', desc: 'Maker (brand)' }, { name: 'patch.partNumber', type: 'string', desc: 'Maker\'s part number' },
    { name: 'patch.favourite', type: 'boolean', desc: 'Add to Favourites (true) or remove from them (false)' }],
  returns: 'the component, as sim.library.list', example: "sim.library.update(id, { category: 'Grippers', tags: 'pneumatic 2-jaw' })",
}, (id, p) => {
  const full = 'sim.library.update'; needLib(full, id);
  if (p.name != null && !p.name.trim()) fail('BAD_ARG', `${full}: the name must not be empty`);
  if (['name', 'category', 'description', 'tags', 'maker', 'partNumber'].some(k => p[k] != null)) {
    const e = libEditProps(id, { name: p.name, cat: p.category, desc: p.description, tags: p.tags, maker: p.maker, pn: p.partNumber });
    if (!e) fail('REFUSED', `${full}: not saved (the browser storage may be full)`);
  }
  if (p.favourite != null) libToggleFav(id, p.favourite);
  renderLib(); return libJSON(libGet(id));
});
L('duplicate', {
  summary: 'Duplicate a library component (a new one, version 1).', params: [{ name: 'id', type: 'string', required: true }, { name: 'name', type: 'string', desc: 'Name of the copy' }],
  returns: 'the copy, as sim.library.list', example: 'sim.library.duplicate(id)',
}, (id, name) => { needLib('sim.library.duplicate', id); const e = libDuplicate(id, name); if (!e) fail('REFUSED', 'sim.library.duplicate: not saved'); renderLib(); return libJSON(libGet(e.id)); });
L('remove', {
  summary: 'Delete a library component (Delete… after the question). Copies already in a line stay. A bundled component is hidden in this browser.',
  params: [{ name: 'id', type: 'string', required: true }], returns: '{ removed: [id] }', example: 'sim.library.remove(id)',
}, id => { const c = needLib('sim.library.remove', id); libDelete(id); renderLib(); listen(() => { }); if (libGet(id)) fail('REFUSED', `sim.library.remove: ${c.name} could not be deleted`); return { removed: [id] }; });
L('versions', {
  summary: 'The earlier versions of a component kept in Version History (newest first; at most 5).', params: [{ name: 'id', type: 'string', required: true }],
  returns: '[{ v, at, parts, motions, dof? }]', example: 'sim.library.versions(id)',
}, id => { needLib('sim.library.versions', id); return libVersions(id); });
L('revert', {
  summary: 'Revert to version v: its parts, mates and motions become the newest version (Version History). Copies placed in a line see a newer version.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'version', type: 'number', required: true, desc: 'A version kept (sim.library.versions(id))' }],
  returns: 'the component, as sim.library.get (version: the new newest version)', example: 'sim.library.revert(id, 2)',
}, (id, v) => { const full = 'sim.library.revert'; needLib(full, id); if (!libVersions(id).some(x => x.v === v)) fail('NOT_FOUND', `${full}: version ${v} is not kept. Versions: ${libVersions(id).map(x => x.v).join(', ') || 'none'}`); const e = libRevert(id, v); if (!e) fail('REFUSED', `${full}: not saved`); renderLib(); return libFull(libGet(id)); });
L('export', {
  summary: 'The library (or some components) as the library file Export Library writes (components.json format, with the part files they use).',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.ids', type: 'string[]', desc: 'Only these components' }],
  returns: '{ app, kind: "library", v, components: [...] }', example: 'const file = sim.library.export({ ids: [id] })',
}, (o = {}) => { if (o.ids) for (const id of o.ids) needLib('sim.library.export', id); return clone(libFile(o.ids)); });
L('import', {
  summary: "Import the components of a library file, a .component.json or a Pack and Go file: new ones are added, newer versions update, identical ones are skipped. A component here in another version is kept ('keep'), replaced ('replace') or both kept, the file's as \"… (imported)\" ('both').",
  params: [{ name: 'file', type: 'object', required: true, desc: 'The file content: from sim.library.export(), a .component.json or a Pack and Go file (sim.library.packAndGo())' }, { name: 'opts', type: 'object' }, { name: 'opts.onConflict', type: 'string', default: "'keep'", desc: "'keep', 'replace' or 'both'" }],
  returns: '{ added: [ids], updated: [ids], copies: [ids], skipped, kept, failed }', example: "sim.library.import(file, { onConflict: 'replace' })",
}, (f, o = {}) => {
  const full = 'sim.library.import', ch = oneOf(full, 'opts.onConflict', o.onConflict || 'keep', ['keep', 'replace', 'both']);
  const plan = libImportPlan(f); if (!plan) fail('BAD_ARG', `${full}: the object is not a library, component or Pack and Go file`);
  const r = libImportApply(plan, ch); renderLib();
  return { added: r.added.map(e => e.id), updated: r.updated.map(e => e.id), copies: r.copies.map(e => e.id), skipped: r.skipped, kept: r.kept, failed: r.failed };
});
L('packAndGo', {
  summary: 'Pack and Go: the line as one self-contained file (what Pack and Go under the Component Library saves, as .pack.json): the line, the library components placed in it and every part file they use. It is the design as before a run. sim.app.loadDocument(file) or sim.library.import(file) reads it back, in this browser or another. No file is downloaded.',
  modes: ['line'], params: [],
  returns: 'Promise<{ name, file: { app, kind: "pack", v, title, line, components, parts? }, components, parts }> (name: the file name Pack and Go would use; components and parts: how many it holds)',
  example: 'const { name, file } = await sim.library.packAndGo(); // later, elsewhere: await sim.app.loadDocument(file)',
}, async () => {
  const full = 'sim.library.packAndGo';
  await srcReady();
  if (mode() !== 'line') fail('WRONG_MODE', `${full}: the app left Layout before the part files were read. Call sim.app.setMode('line') first.`);
  const d = run.snap0 ? JSON.parse(run.snap0) : S.doc, f = clone(linePack(d));
  if (!f.line.items.length) fail('REFUSED', `${full}: the line is empty: nothing to pack`);
  return { name: slug() + '.pack.json', file: f, components: f.components.length, parts: Object.keys(f.parts || {}).length };
});
L('updateCopies', {
  summary: 'Update this copy / Update all copies: bring a library component placed in the line up to the newest version in the library (its parts, mates and motions are replaced by the library\'s; its place in the line stays). opts.all also updates every other older copy of the same component. One Undo step. Nothing to update (already the newest version): an empty list and no Undo step.',
  modes: ['line'],
  params: [{ name: 'id', type: 'string', required: true, desc: 'Id of the library component in the line (type custom)' }, { name: 'opts', type: 'object' }, { name: 'opts.all', type: 'boolean', default: false, desc: 'Update all copies of it in the line' }],
  returns: '{ updated: [ids], version }', example: 'sim.library.updateCopies(copy.id, { all: true })',
}, (id, o = {}) => {
  const full = 'sim.library.updateCopies', it = need(full, id); idle(full);
  if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`);
  if (it.type !== 'custom' || !it.lib) fail('BAD_ARG', `${full}: ${it.name} is not a library component (type custom placed from the library)`);
  const e = libGet(it.lib); if (!e) fail('NOT_FOUND', `${full}: the library has no component ${it.lib} any more (deleted), so ${it.name} can't be updated`);
  const older = S.doc.items.filter(i => i.type === 'custom' && i.lib === it.lib && (i.libv || 0) < e.v && (o.all || i.id === id));
  if (!older.length) return { updated: [], version: e.v };
  const list = oneStep(() => listen(() => libUpdate(it, !!o.all)));
  return { updated: (list || []).map(i => i.id), version: e.v };
});
L('openInAssembly', {
  summary: 'Open in Assembly: the component\'s parts and mates open in the Assembly environment, linked to it (sim.assembly.saveToLibrary({ update: true }) makes a new version).',
  params: [{ name: 'id', type: 'string', required: true }], returns: "'assembly'", example: 'sim.library.openInAssembly(id)',
}, id => { const full = 'sim.library.openInAssembly'; needLib(full, id); leaving(full); if (S.mode === 'part') closePart(); if (!listen(() => openEntryInAssembly(id))) fail('REFUSED', `${full}: ${said()}`); return mode(); });

// ---- the Library environment
L('edit', {
  summary: 'Edit in Library: open a component in the Library environment (mates, motions, properties). Without an id, the Library environment opens on the last draft (the Library button).',
  params: [{ name: 'id', type: 'string', desc: 'Library component id' }], returns: "'library'", example: 'sim.library.edit(id)',
}, id => { const full = 'sim.library.edit'; if (id) needLib(full, id); leaving(full); if (S.mode === 'part') closePart(); listen(() => openDesigner(id ? { lib: id } : {})); if (mode() !== 'library') fail('REFUSED', `${full}: ${said()}`); return mode(); });
const DM = ['library'];
const drvJSON = d => { const fields = {}; for (const f of DRV[d.k]) fields[f.k] = d[f.k]; return { id: d.id, part: d.part, name: item(d.part)?.name || null, kind: d.k === 'lin' ? 'linear' : 'rotary', axis: d.ax.map(x => round(x, 1e6)), point: d.pt.map(x => round(x)), ...fields }; };
L('motions', {
  summary: 'The motions of the component open in the Library environment: the part, linear or rotary, axis and point, and the settings (mode, A, B, v, acc, dA, dB, delay; rotary also step and dir).',
  modes: DM, params: [], returns: '[{ id, part, name, kind, axis, point, mode, A, B, v, acc, ... }]', example: 'sim.library.motions()',
}, () => (S.doc.drivers || []).map(drvJSON));
L('motionFields', {
  summary: 'The settings a linear or rotary motion takes (key, label, unit, minimum, options), as the motion panel shows them.',
  params: [{ name: 'kind', type: 'string', required: true, desc: "'linear' or 'rotary'" }],
  returns: '[{ key, label, unit?, min?, options? }]', example: "sim.library.motionFields('rotary')",
}, k => { oneOf('sim.library.motionFields', 'kind', k, ['linear', 'rotary']); return DRV[k === 'linear' ? 'lin' : 'rot'].map(f => ({ key: f.k, label: f.l, ...(f.u ? { unit: f.u } : {}), ...(f.min != null ? { min: f.min } : {}), ...(f.opts ? { options: f.opts.map(([value, label]) => ({ value, label })) } : {}) })); });
function setDrv(full, d, fields) {
  const defs = DRV[d.k];
  for (const [k, v] of Object.entries(fields || {})) {
    const f = defs.find(x => x.k === k); if (!f) fail('BAD_ARG', `${full}: a ${d.k === 'lin' ? 'linear' : 'rotary'} motion has no setting ${k}. Settings: ${defs.map(x => x.k).filter((x, i, a) => a.indexOf(x) === i).join(', ')}`);
    if (f.opts) { if (!f.opts.some(o => o[0] === v)) fail('BAD_ARG', `${full}: ${k} must be one of ${f.opts.map(o => JSON.stringify(o[0])).join(', ')}`); }
    else if (typeof v !== 'number' || !Number.isFinite(v)) fail('BAD_ARG', `${full}: ${k} must be a number (${f.u})`);
    else if (f.min != null && v < f.min) fail('BAD_ARG', `${full}: ${k} must be at least ${f.min}`);
  }
  const it = item(d.part); select(d.part);
  for (const [k, v] of Object.entries(fields || {})) { const el = { dataset: { k: `drv.${d.id}.${k}` }, value: String(v) }; listen(() => applyPartField(it, el)); }
}
L('addMotion', {
  summary: 'Add motion on a free degree of freedom of a part (Add motion in its Degrees of Freedom panel): index is from sim.mates.dof({ item }).free. Then the settings (mode, limits A and B, speed v, acceleration acc, dwell dA/dB, delay; rotary: step, dir). One Undo step.',
  modes: DM,
  params: [{ name: 'id', type: 'string', required: true, desc: 'Part id' }, { name: 'opts', type: 'object' }, { name: 'opts.index', type: 'number', default: 0, desc: 'Which free degree of freedom' },
    { name: 'opts.settings', type: 'object', desc: 'Motion settings, keys from sim.library.motionFields(kind)' }],
  returns: 'the motion', example: "sim.library.addMotion(slider.id, { index: 0, settings: { mode: 'recip', A: 0, B: 120, v: 80 } })",
}, (pid, o = {}) => {
  const full = 'sim.library.addMotion', it = need(full, pid); idle(full);
  const D = S.dof[pid];
  if (!D || !D.free || !D.free.length) fail('REFUSED', `${full}: ${it.name} has no free degree of freedom (${D && D.fixed ? 'it is fixed' : 'its mates hold it'})`);
  const i = o.index || 0; if (!Number.isInteger(i) || i < 0 || i >= D.free.length) fail('BAD_ARG', `${full}: opts.index must be 0 to ${D.free.length - 1} (sim.mates.dof({ item }) lists the free motions)`);
  const n0 = (S.doc.drivers || []).length;
  return oneStep(() => {
    select(pid); listen(() => partAction(`adddrv:${i}`));
    if ((S.doc.drivers || []).length === n0) fail('REFUSED', `${full}: ${said() || 'no motion was added'}`);
    const d = S.doc.drivers[S.doc.drivers.length - 1];
    if (o.settings) setDrv(full, d, o.settings);
    return drvJSON(S.doc.drivers.find(x => x.id === d.id));
  });
});
L('updateMotion', {
  summary: 'Change the settings of a motion (mode, limits, speed...). One Undo step.', modes: DM,
  params: [{ name: 'id', type: 'string', required: true, desc: 'Motion id' }, { name: 'patch', type: 'object', required: true, desc: 'Settings, keys from sim.library.motionFields(kind)' }],
  returns: 'the motion', example: "sim.library.updateMotion(mid, { v: 150 })",
}, (id, st) => {
  const full = 'sim.library.updateMotion'; idle(full);
  const d = (S.doc.drivers || []).find(x => x.id === id); if (!d) fail('NOT_FOUND', `${full}: no motion ${id}. sim.library.motions() lists them.`);
  oneStep(() => setDrv(full, d, st));
  return drvJSON(S.doc.drivers.find(x => x.id === id));
});
L('removeMotion', {
  summary: 'Remove a motion (Remove in the motion panel).', modes: DM, params: [{ name: 'id', type: 'string', required: true, desc: 'Motion id (sim.library.motions())' }], returns: '{ removed: [id] }', example: 'sim.library.removeMotion(mid)',
}, id => {
  const full = 'sim.library.removeMotion'; idle(full);
  const d = (S.doc.drivers || []).find(x => x.id === id); if (!d) fail('NOT_FOUND', `${full}: no motion ${id}`);
  select(d.part); listen(() => partAction(`deldrv:${id}`)); return { removed: [id] };
});
L('save', {
  summary: 'Save to Library from the Library environment: the component goes into My Components (a new version when it was opened from the library) and the app goes back to the line.',
  modes: DM,
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.name', type: 'string', desc: 'Component name (the title box); a number is added when taken' }],
  returns: 'the component, as sim.library.list', example: "sim.library.save({ name: 'Pick and place' })",
}, (o = {}) => {
  const full = 'sim.library.save'; idle(full);
  if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`);
  if (o.name) { if (!o.name.trim()) fail('BAD_ARG', `${full}: the name must not be empty`); S.doc.title = o.name.trim(); document.getElementById('title').value = S.doc.title; }
  const e = listen(() => saveToLibrary());
  if (!e) fail('REFUSED', `${full}: ${said() || 'not saved'}`);
  renderLib(); return libJSON(libGet(e.id));
});
L('close', {
  summary: 'Back to Line from the Library environment (the component stays as a draft unless it is a library component being edited).',
  modes: DM, params: [], returns: "'line'", example: 'sim.library.close()',
}, () => { leaving('sim.library.close'); closeDesigner(); return mode(); });
