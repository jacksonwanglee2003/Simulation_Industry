// sim.app: the app as a whole: version, mode, state, undo and redo, new, the open document as JSON, selection, events.
import pkg from '../../package.json';
import { S, onPoke, redoS, undoS } from '../core/state.js';
import { asmFile, inAsm, openAsmFile } from '../document/asm.js';
import { closeDesigner, openDesigner } from '../document/designer.js';
import { openLibFile } from '../document/lib-env.js';
import { redo, undo } from '../document/lifecycle.js';
import { closePart, editing, openPart, partUndo } from '../document/part.js';
import { openPartFile } from '../document/part-features.js';
import { openAssembly } from '../document/asm.js';
import { item, locked } from '../document/query.js';
import { onToast } from '../ui/dialogs.js';
import { docFile, openLineFile } from '../ui/ribbon.js';
import { world } from '../viewport/scene.js';
import { onRunEvents } from '../document/playback.js';
import { select } from '../viewport/selection.js';
import { $ } from '../core/util.js';
import { oneStep } from './line.js';
import { MODES, clone, def, fail, idle, listen, listenAsync, mode, oneOf, round, said } from './core.js';

export const API_VERSION = '1.0';
const A = (name, meta, fn) => def('app', name, meta, fn);

A('version', {
  summary: 'The app and API versions.',
  params: [], returns: '{ app: string, version: string, api: string }',
  example: 'sim.app.version() // → { app: "simulation-industry", version: "0.5.0", api: "1.0" }',
}, () => ({ app: pkg.name, version: pkg.version, api: API_VERSION }));

A('getMode', {
  summary: "The environment the app is in: 'line' (Layout), 'assembly', 'library' (Library environment) or 'part'.",
  params: [], returns: "'line' | 'assembly' | 'library' | 'part'",
  example: "sim.app.getMode() // → 'line'",
}, () => mode());

// Leave Part (back to where it was opened from), then the Library or Assembly environment, as Back and Back to Line do.
function leavePart() { if (S.mode === 'part') { closePart(); } }
A('setMode', {
  summary: "Switch environment, as the toolbar buttons Part, Assembly, Library and Back to Line do. The line, assembly, component and part each keep their state (the assembly and the Library component are kept as drafts in the browser). Going to 'part' from Assembly or Library goes back to the line first, as the Part button is on the Layout toolbar.",
  params: [{ name: 'mode', type: 'string', required: true, desc: "'line', 'assembly', 'library' or 'part'" }],
  returns: 'the new mode',
  example: "sim.app.setMode('assembly')",
}, m => {
  oneOf('sim.app.setMode', 'mode', m, MODES);
  if (mode() === m) return m;
  if (m === 'line') { leavePart(); if (S.mode === 'design') closeDesigner(); }
  else if (m === 'assembly') { leavePart(); openAssembly(); }
  else if (m === 'library') { leavePart(); openDesigner(); }
  else if (m === 'part') { if (S.mode === 'design') closeDesigner(); openPart(); }
  if (mode() !== m) fail('REFUSED', `Could not switch to '${m}' mode${said() ? ': ' + said() : ''}`);
  return mode();
});

export function stateOf() {
  const m = mode();
  if (m === 'part') {
    const f = editing();
    return { mode: m, title: S.part.name, sketch: f ? f.id : null, features: S.part.feats.length, busy: !!S.pe.busy, undo: S.pe.undo.length, redo: S.pe.redo.length, rev: S.rev };
  }
  return { mode: m, title: S.doc.title || '', items: S.doc.items.filter(i => !i.spawned).length, mates: S.doc.mates.length, selected: S.sel || null,
    run: S.play ? 'running' : world.t > 0 ? 'paused' : 'ready', time: round(world.t, 1000), mateOpen: !!S.mate, undo: undoS.length, redo: redoS.length, rev: S.rev,
    ...(m === 'assembly' && S.doc.fromLib ? { fromLibrary: S.doc.fromLib.id } : {}), ...(m === 'line' ? { sample: !!S.isDemo } : {}) };
}
A('state', {
  summary: 'A summary of the app: mode, document title, counts, selection, run state and time, undo/redo depth. rev goes up on every change to the document.',
  params: [], returns: '{ mode, title, items, mates, selected, run: "ready"|"running"|"paused", time, undo, redo, rev } (in part mode: { mode, title, sketch, features, busy, undo, redo, rev })',
  example: 'sim.app.state()',
}, stateOf);

const undoMeta = (redoIt) => ({
  summary: `${redoIt ? 'Redo' : 'Undo'} the last change, as Ctrl+${redoIt ? 'Y' : 'Z'} does (in the Part environment, the part's own ${redoIt ? 'redo' : 'undo'}).`,
  params: [], returns: 'boolean: whether there was something to ' + (redoIt ? 'redo' : 'undo'),
  example: `sim.app.${redoIt ? 'redo' : 'undo'}()`,
});
for (const r of [false, true]) A(r ? 'redo' : 'undo', undoMeta(r), () => {
  const nm = r ? 'sim.app.redo' : 'sim.app.undo';
  if (S.mode === 'part') { const st = r ? S.pe.redo : S.pe.undo; if (!st.length) return false; partUndo(r); return true; }
  idle(nm);
  if (S.mate) fail('BUSY', `${nm}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`);
  const st = r ? redoS : undoS; if (!st.length) return false;
  if (r) redo(); else undo(); return true;
});

A('new', {
  summary: 'Start a new empty document in the current mode, as New does: an empty line in Layout (undoable), a new assembly, a new Library component, or New Part in the Part environment.',
  params: [{ name: 'opts', type: 'object', desc: 'Options' }, { name: 'opts.title', type: 'string', desc: 'Title (name) of the new document' }],
  returns: 'sim.app.state()',
  example: "sim.app.new({ title: 'Inspection line' })",
}, (o = {}) => {
  idle('sim.app.new');
  if (S.mode === 'part') { listen(() => $('#bPartNew').click()); if (o.title) setTitle(o.title); return stateOf(); }
  if (S.mate) fail('BUSY', 'sim.app.new: a Mate PropertyManager is open. Call sim.mates.cancel() first.');
  oneStep(() => { listen(() => $('#bNew').click()); if (o.title) setTitle(o.title); });
  return stateOf();
});

// The name box on the toolbar (in Part, the part name in the FeatureManager), as typing a name does.
function setTitle(t) {
  if (S.mode === 'part') { const el = document.getElementById('pName'); if (el) { el.value = t; el.dispatchEvent(new Event('change')); } else S.part.name = t; return S.part.name; }
  const el = $('#title'); el.value = t; el.dispatchEvent(new Event('change', { bubbles: true }));
  return S.doc.title;
}
A('setTitle', {
  summary: 'Rename the open document (the name box on the toolbar; in Part, the part name in the FeatureManager).',
  params: [{ name: 'title', type: 'string', required: true, desc: 'New name' }],
  returns: 'the title',
  example: "sim.app.setTitle('Line 2')",
}, t => {
  if (!t.trim()) fail('BAD_ARG', 'sim.app.setTitle: the title must not be empty');
  idle('sim.app.setTitle');
  return setTitle(t.trim());
});

A('getDocument', {
  summary: 'The open document as the JSON object Save writes: a line (.json), an assembly (.asm.json, with its part files), a Library component (.component.json) or a part (.part.json). It is the design as it was before a run started.',
  params: [], returns: 'object (the file content)',
  example: 'const doc = sim.app.getDocument(); // keep it, later sim.app.loadDocument(doc)',
}, () => {
  if (S.mode === 'part') return clone(S.part);
  if (inAsm()) return clone(asmFile());
  return clone(docFile().data);
});

A('loadDocument', {
  summary: "Open a document object, as Open does with a file: a line or Pack and Go file in Layout, an .asm.json in Assembly, a .component.json, .asm.json or STEP text in the Library environment, a .part.json in Part. The kind of the object decides the mode it opens in: kind 'assembly' opens in Assembly, 'component' in Library, 'part' in Part, a line (no kind) in Layout. STEP text: give opts.step and the current mode decides (Part: as a part, Library: as a component, Assembly: inserted).",
  params: [{ name: 'doc', type: 'object|string', required: true, desc: 'The file content (object), or STEP text with opts.step' },
    { name: 'opts', type: 'object', desc: 'Options' }, { name: 'opts.name', type: 'string', desc: 'File name, used as the title when the document has none' }, { name: 'opts.step', type: 'boolean', desc: 'doc is the text of a STEP file' },
    { name: 'opts.onConflict', type: 'string', default: "'keep'", desc: "Pack and Go: a library component here in another version is kept ('keep'), replaced ('replace') or both kept ('both')" }],
  returns: 'Promise<sim.app.state()>',
  example: 'await sim.app.loadDocument(doc)',
}, async (doc, o = {}) => {
  idle('sim.app.loadDocument');
  const nm = o.name || '';
  if (typeof doc === 'string') {
    if (!o.step) fail('BAD_ARG', 'sim.app.loadDocument: a string is taken as STEP text only with { step: true }; give the document as an object otherwise');
    const m = mode(), file = (nm || 'Part') .replace(/\.(step|stp)$/i, '') + '.step';
    if (m === 'part') { if (!listen(() => openPartFile(file, doc))) fail('REFUSED', said() || 'Could not open the STEP file'); }
    else if (m === 'library') { const ok = await openLibFile(file, doc); if (!ok) fail('REFUSED', said() || 'Could not open the STEP file'); }
    else if (m === 'assembly') { const ok = await openAsmFile(file, doc); if (!ok) fail('REFUSED', said() || 'Could not read the STEP file'); }
    else fail('WRONG_MODE', "sim.app.loadDocument: STEP text opens in 'part', 'assembly' or 'library' mode. Call sim.app.setMode('assembly') first.");
    return stateOf();
  }
  const kind = doc.kind || (Array.isArray(doc.items) ? 'line' : '');
  const text = JSON.stringify(doc);
  if (kind === 'part') {
    if (mode() !== 'part') { if (S.mode === 'design') closeDesigner(); openPart(); }
    if (!listen(() => openPartFile((nm || doc.name || 'Part') + '.part.json', text))) fail('REFUSED', said() || 'Not a part file');
    return stateOf();
  }
  if (kind === 'assembly') {
    if (S.mode === 'part') closePart();
    const r = await listenAsync(() => openAsmFile((nm || doc.title || 'Assembly') + '.asm.json', text));
    if (!r) fail('REFUSED', said() || 'Could not read the assembly');
    return stateOf();
  }
  if (kind === 'component') {
    if (S.mode === 'part') closePart();
    const ok = await openLibFile((nm || doc.title || 'Component') + '.component.json', text);
    if (!ok) fail('REFUSED', said() || 'Could not read the component');
    return stateOf();
  }
  if (kind === 'line' || kind === 'pack') {
    if (S.mode === 'part') closePart();
    if (S.mode === 'design') closeDesigner();
    if (o.onConflict) oneOf('sim.app.loadDocument', 'opts.onConflict', o.onConflict, ['keep', 'replace', 'both']);
    if (!listen(() => openLineFile((nm || doc.title || 'line') + '.json', text, { onConflict: kind === 'pack' ? o.onConflict || 'keep' : null }))) fail('REFUSED', said() || 'Not a file of this app');
    return stateOf();
  }
  fail('BAD_ARG', "sim.app.loadDocument: unknown document. Give a line ({ items, mates }), an assembly (kind 'assembly'), a component (kind 'component'), a part (kind 'part') or a Pack and Go file (kind 'pack').");
});

A('select', {
  summary: 'Select a component (or clear the selection with null), as a click in the viewport or the tree does. Not in Part.',
  modes: ['line', 'assembly', 'library'],
  params: [{ name: 'id', type: 'string', desc: 'Component id, or null to clear' }],
  returns: 'the selected id or null',
  example: "sim.app.select('c1abc')",
}, id => {
  if (id != null && !item(id)) fail('NOT_FOUND', `sim.app.select: no component ${id}. sim.line.list() or sim.assembly.components() lists the ids.`);
  select(id || null); return S.sel || null;
});

// ---- events
const EVENTS = ['change', 'mode', 'select', 'run', 'toast', 'event'];
const subs = new Map(EVENTS.map(e => [e, new Set()]));
let seen = null;
const emit = (e, data) => { for (const f of subs.get(e)) { try { f(data); } catch (_) { } } };
onPoke(() => {
  const now = { mode: mode(), rev: S.rev, sel: S.mode === 'part' ? null : S.sel || null, run: S.mode === 'part' || !S.doc ? 'ready' : S.play ? 'running' : world.t > 0 ? 'paused' : 'ready' };
  const was = seen; seen = now; if (!was) return;
  if (was.mode !== now.mode) emit('mode', { from: was.mode, to: now.mode });
  if (was.rev !== now.rev) emit('change', { mode: now.mode, rev: now.rev });
  if (was.sel !== now.sel) emit('select', { id: now.sel });
  if (was.run !== now.run) emit('run', { state: now.run, time: round(world.t, 1000) });
});
onToast(t => emit('toast', { text: t }));
// the run's events (photo eyes, inspections, rejects, rules, transfers), as they happen
onRunEvents.push(evs => { if (subs.get('event').size) for (const e of evs) emit('event', { ...clone(e), t: round(e.t, 1000) }); });
A('on', {
  summary: "Listen to an event: 'change' (the document changed: { mode, rev }), 'mode' ({ from, to }), 'select' ({ id }), 'run' ({ state: 'ready'|'running'|'paused', time }), 'toast' (a message the app shows the user: { text }), 'event' (an event of the run, as sim.run.events() lists them: a photo eye ON/OFF, an inspection, a reject, a rule fired, a transfer). Handlers run after the change, once per turn of the event loop ('event': once per event, right after the simulation step that made it).",
  params: [{ name: 'event', type: 'string', required: true, desc: EVENTS.join(', ') }, { name: 'handler', type: 'function', required: true, desc: 'Called with one plain object' }],
  returns: 'a function that removes the handler',
  example: "const off = sim.app.on('change', e => console.log('rev', e.rev)); // later: off()",
}, (e, fn) => {
  oneOf('sim.app.on', 'event', e, EVENTS);
  if (!seen) seen = { mode: mode(), rev: S.rev, sel: S.sel || null, run: locked() ? (S.play ? 'running' : 'paused') : 'ready' };
  subs.get(e).add(fn); return () => subs.get(e).delete(fn);
});
A('off', {
  summary: 'Stop listening: remove a handler given to sim.app.on.',
  params: [{ name: 'event', type: 'string', required: true, desc: EVENTS.join(', ') }, { name: 'handler', type: 'function', required: true, desc: 'The handler given to on()' }],
  returns: 'boolean: whether it was listening',
  example: "sim.app.off('change', handler)",
}, (e, fn) => { oneOf('sim.app.off', 'event', e, EVENTS); return subs.get(e).delete(fn); });
