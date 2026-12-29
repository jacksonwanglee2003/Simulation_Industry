// sim.app: the app as a whole: version, mode, state, undo and redo, new, the open document as JSON, selection, events.
import pkg from '../../package.json';
import { S, agent, capUndo, hist, holdUndo, onPoke, poke, redoS, run as runS, undoS } from '../core/state.js';
import { changed } from '../document/lifecycle.js';
import { asmFile, inAsm, openAsmFile } from '../document/asm.js';
import { closeDesigner, openDesigner } from '../document/designer.js';
import { openLibFile } from '../document/lib-env.js';
import { redo, undo } from '../document/lifecycle.js';
import { closePart, editSketch, editing, exitSketch, openPart, partUndo, persistPart, sketchSolver } from '../document/part.js';
import { cancelFeature, openPartFile, rebuild } from '../document/part-features.js';
import { partHooks } from '../document/part-hooks.js';
import { openAssembly } from '../document/asm.js';
import { item, locked } from '../document/query.js';
import { onToast, toast } from '../ui/dialogs.js';
import { docFile, openLineFile, opened } from '../ui/ribbon.js';
import { world } from '../viewport/scene.js';
import { flushRunEvents, onRunEvents } from '../document/playback.js';
import { select } from '../viewport/selection.js';
import { $ } from '../core/util.js';
import { oneStep } from './line.js';
import { MODES, SimError, batchQ, clone, def, fail, idle, leaving, listen, listenAsync, mode, noSwitch, oneOf, partFree, passOn, publicRev, round, said, until } from './core.js';
import { resetSim } from '../document/playback.js';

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
  summary: "Switch environment, as the toolbar buttons Part, Assembly, Library and Back to Line do. The line, assembly, component and part each keep their state (the assembly and the Library component are kept as drafts in the browser). Going to 'part' from Assembly or Library goes back to the line first, as the Part button is on the Layout toolbar. During a run (running or paused mid-run) it is RUNNING (call sim.run.reset() first: it never ends a run silently), with a Mate PropertyManager open REFUSED (sim.mates.cancel()); the same mode again does nothing.",
  params: [{ name: 'mode', type: 'string', required: true, desc: "'line', 'assembly', 'library' or 'part'" }],
  returns: 'the new mode',
  example: "sim.app.setMode('assembly')",
}, m => {
  oneOf('sim.app.setMode', 'mode', m, MODES);
  if (mode() === m) return m;
  leaving('sim.app.setMode');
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
    return { mode: m, title: S.part.name, sketch: f ? f.id : null, features: S.part.feats.length, busy: !!S.pe.busy, batch: batchQ.n > 0, undo: S.pe.undo.length, redo: S.pe.redo.length, rev: publicRev() };
  }
  return { mode: m, title: S.doc.title || '', items: S.doc.items.filter(i => !i.spawned).length, mates: S.doc.mates.length, selected: S.sel || null,
    run: S.play ? 'running' : world.t > 0 ? 'paused' : 'ready', time: round(world.t, 1000), mateOpen: !!S.mate, batch: batchQ.n > 0, undo: undoS.length, redo: redoS.length, rev: publicRev(),
    ...(m === 'assembly' && S.doc.fromLib ? { fromLibrary: S.doc.fromLib.id } : {}), ...(m === 'line' ? { sample: !!S.isDemo } : {}) };
}
A('state', {
  summary: 'A summary of the app: mode, document title, counts, selection, run state and time, whether a batch is working, undo/redo depth. rev goes up on every change to the document.',
  params: [], returns: '{ mode, title, items, mates, selected, run: "ready"|"running"|"paused", time, mateOpen, batch, undo, redo, rev, sample?, fromLibrary? } (mateOpen: a Mate PropertyManager is open; batch: a sim.app.batch is working (another client\'s too): wait until it is false before you start your own batch, and the person\'s own edits in the app are held off while it is true; sample: in Layout, whether the line is the untouched sample; fromLibrary: in Assembly, the id of the library component the assembly was opened from. In part mode: { mode, title, sketch, features, busy, batch, undo, redo, rev })',
  example: 'sim.app.state()',
}, stateOf);

const undoMeta = (redoIt) => ({
  summary: `${redoIt ? 'Redo' : 'Undo'} the last change, as Ctrl+${redoIt ? 'Y' : 'Z'} does (in the Part environment, the part's own ${redoIt ? 'redo' : 'undo'}).`,
  params: [], returns: 'boolean: whether there was something to ' + (redoIt ? 'redo' : 'undo'),
  example: `sim.app.${redoIt ? 'redo' : 'undo'}()`,
});
for (const r of [false, true]) A(r ? 'redo' : 'undo', undoMeta(r), () => {
  const nm = r ? 'sim.app.redo' : 'sim.app.undo';
  partFree(nm);
  if (S.mode === 'part') { const st = r ? S.pe.redo : S.pe.undo; if (!st.length) return false; partUndo(r); return true; }
  idle(nm);
  if (S.mate) fail('REFUSED', `${nm}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`);
  const st = r ? redoS : undoS; if (!st.length) return false;
  if (r) redo(); else undo(); return true;
});

A('new', {
  summary: 'Start a new empty document in the current mode, as New does: an empty line in Layout (undoable), a new assembly, a new Library component, or New Part in the Part environment.',
  params: [{ name: 'opts', type: 'object', desc: 'Options' }, { name: 'opts.title', type: 'string', desc: 'Title (name) of the new document' }],
  returns: 'sim.app.state()',
  example: "sim.app.new({ title: 'Inspection line' })",
}, (o = {}) => {
  partFree('sim.app.new');
  if (o.title != null && !o.title.trim()) fail('BAD_ARG', 'sim.app.new: opts.title must not be empty');
  idle('sim.app.new');
  if (S.mode === 'part') { partStep(() => { listen(() => $('#bPartNew').click()); if (o.title) setTitle(o.title.trim()); }); return stateOf(); }
  if (S.mate) fail('REFUSED', 'sim.app.new: a Mate PropertyManager is open. Call sim.mates.cancel() first.');
  oneStep(() => { listen(() => $('#bNew').click()); if (o.title) setTitle(o.title.trim()); });
  return stateOf();
});

// Several changes of the part as one Undo step of the Part environment: the first snapshot stays.
export function partStep(fn) {
  const end = holdUndo(), u0 = S.pe.undo.length, fold = () => { if (S.pe && S.pe.undo.length > u0 + 1) S.pe.undo.splice(u0 + 1); };
  try { const r = fn(); fold(); return r; } catch (e) { fold(); throw e; } finally { end(); }
}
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
  partFree('sim.app.setTitle'); idle('sim.app.setTitle');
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

const LD = 'sim.app.loadDocument';
// a part opened from a document: wait for the sketch solver and the rebuild on the kernel
async function partBuilt() { await sketchSolver(); await new Promise(r => setTimeout(r, 0)); await until(() => !S.pe || !S.pe.busy, 120000, 'the part to rebuild'); }
A('loadDocument', {
  summary: "Open a document object, as Open does with a file: a line or Pack and Go file in Layout, an .asm.json in Assembly, a .component.json, .asm.json or STEP text in the Library environment, a .part.json in Part. The kind of the object decides the mode it opens in: kind 'assembly' opens in Assembly, 'component' in Library, 'part' in Part, a line (no kind) in Layout. STEP text: give opts.step and the current mode decides (Part: as a part, Library: as a component, Assembly: inserted).",
  params: [{ name: 'doc', type: 'object|string', required: true, doc: true, desc: 'The file content (object), or STEP text with opts.step' },
    { name: 'opts', type: 'object', desc: 'Options' }, { name: 'opts.name', type: 'string', desc: 'File name, used as the title when the document has none' }, { name: 'opts.step', type: 'boolean', desc: 'doc is the text of a STEP file' },
    { name: 'opts.onConflict', type: 'string', default: "'keep'", desc: "Pack and Go: a library component here in another version is kept ('keep'), replaced ('replace') or both kept ('both')" }],
  returns: 'Promise<sim.app.state() & { defaulted }> (resolved once the document is open: a part rebuilt, an assembly\'s parts read). defaulted: [{ id, name, param }] the parameters a line or Pack and Go file gave an invalid value, each once, repaired as the Properties panel repairs a typed value so the file keeps what it meant (the Open message says so too): a number below its smallest (min in sim.line.types(): a working distance −5 opens as 10) or past its largest (max: a camera body bl 120 opens as 90) is clamped to it, a fraction for a count (int: teeth, sensor pixels, every N-th NG) is rounded (resX 4096.5 opens as 4097), then clamped; an option for another kind is set to the one that does the same for this kind (a line-scan camera\'s trig \'every\' opens as \'pass\', an area camera\'s \'pass\' as \'every\'); a number parameter given no number at all (\'abc\', \'\', null) or a choice given a value that is not one of its options (a camera kind \'xyz\', a guide size 17, a light on 2) gets the type\'s default. A maximum that follows another field (maxOf: a linear axis\'s Lc ≤ L − 10) is not applied on open: an old file with a longer carriage opens as it is. [] for every other document',
  example: 'await sim.app.loadDocument(doc)',
}, async (doc, o = {}) => {
  partFree('sim.app.loadDocument'); idle('sim.app.loadDocument');
  if (S.mate) fail('REFUSED', `${LD}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`);
  const nm = o.name || '';
  if (typeof doc === 'string') {
    if (!o.step) fail('BAD_ARG', 'sim.app.loadDocument: a string is taken as STEP text only with { step: true }; give the document as an object otherwise');
    const m = mode(), file = (nm || 'Part') .replace(/\.(step|stp)$/i, '') + '.step';
    if (m === 'part') { if (!listen(() => openPartFile(file, doc))) fail('REFUSED', `${LD}: ${said() || 'could not open the STEP file'}`); await partBuilt(); }
    else if (m === 'library') { const ok = await listenAsync(() => openLibFile(file, doc)); if (!ok) fail('REFUSED', `${LD}: ${said() || 'could not open the STEP file'}`); }
    else if (m === 'assembly') { const ok = await listenAsync(() => openAsmFile(file, doc)); if (!ok) fail('REFUSED', `${LD}: ${said() || 'could not read the STEP file'}`); }
    else fail('WRONG_MODE', "sim.app.loadDocument: STEP text opens in 'part', 'assembly' or 'library' mode. Call sim.app.setMode('assembly') first.");
    return { ...stateOf(), defaulted: [] };
  }
  const kind = doc.kind || (Array.isArray(doc.items) ? 'line' : '');
  // the shape a kind needs, checked before anything is opened (a malformed document opens nothing)
  const list = (v, what) => { if (v != null && !(Array.isArray(v) && v.every(x => x && typeof x === 'object' && !Array.isArray(x)))) fail('BAD_ARG', `${LD}: ${what} must be a list of objects`); };
  if (kind === 'part' && !Array.isArray(doc.feats)) fail('BAD_ARG', `${LD}: a part document (kind 'part') has feats: [...] (sim.app.getDocument() in Part gives one)`);
  if (kind === 'assembly' || kind === 'component' || kind === 'line') {
    if (!Array.isArray(doc.items)) fail('BAD_ARG', `${LD}: ${kind === 'line' ? 'a line' : `a document of kind '${kind}'`} has items: [...] (sim.app.getDocument() gives one)`);
    list(doc.items, 'doc.items'); list(doc.mates, 'doc.mates');
  }
  if (kind === 'pack' && !(doc.line && typeof doc.line === 'object' && Array.isArray(doc.line.items))) fail('BAD_ARG', `${LD}: a Pack and Go file (kind 'pack') has line: { items: [...] } (sim.library.packAndGo() gives one)`);
  const to = { part: 'part', assembly: 'assembly', component: 'library', line: 'line', pack: 'line' }[kind];
  if (to && to !== mode()) noSwitch(LD);
  const text = JSON.stringify(doc);
  if (kind === 'part') {
    if (mode() !== 'part') { if (S.mode === 'design') closeDesigner(); openPart(); }
    if (!listen(() => openPartFile((nm || doc.name || 'Part') + '.part.json', text))) fail('REFUSED', `${LD}: ${said() || 'not a part file'}`);
    await partBuilt();
    return { ...stateOf(), defaulted: [] };
  }
  if (kind === 'assembly') {
    if (S.mode === 'part') closePart();
    const r = await listenAsync(() => openAsmFile((nm || doc.title || 'Assembly') + '.asm.json', text));
    if (!r) fail('REFUSED', `${LD}: ${said() || 'could not read the assembly'}`);
    return { ...stateOf(), defaulted: [] };
  }
  if (kind === 'component') {
    if (S.mode === 'part') closePart();
    const ok = await listenAsync(() => openLibFile((nm || doc.title || 'Component') + '.component.json', text));
    if (!ok) fail('REFUSED', `${LD}: ${said() || 'could not read the component'}`);
    return { ...stateOf(), defaulted: [] };
  }
  if (kind === 'line' || kind === 'pack') {
    if (S.mode === 'part') closePart();
    if (S.mode === 'design') closeDesigner();
    if (o.onConflict) oneOf('sim.app.loadDocument', 'opts.onConflict', o.onConflict, ['keep', 'replace', 'both']);
    if (!listen(() => openLineFile((nm || doc.title || 'line') + '.json', text, { onConflict: kind === 'pack' ? o.onConflict || 'keep' : null }))) fail('REFUSED', `${LD}: ${said() || 'not a file of this app'}`);
    return { ...stateOf(), defaulted: opened.defaulted.map(x => ({ ...x })) };
  }
  fail('BAD_ARG', "sim.app.loadDocument: unknown document. Give a line ({ items, mates }), an assembly (kind 'assembly'), a component (kind 'component'), a part (kind 'part') or a Pack and Go file (kind 'pack').");
});

A('select', {
  summary: 'Select a component (or clear the selection with null), as a click in the viewport or the tree does. Not in Part.',
  modes: ['line', 'assembly', 'library'],
  params: [{ name: 'id', type: 'string', desc: 'Component id, or null to clear' }],
  returns: 'the selected id or null',
  example: 'sim.app.select(sim.line.list()[0].id)',
}, id => {
  if (id != null && !item(id)) fail('NOT_FOUND', `sim.app.select: no component ${id}. sim.line.list() or sim.assembly.list() lists the ids.`);
  select(id || null); return S.sel || null;
});

// ---- events
const EVENTS = ['change', 'mode', 'select', 'run', 'toast', 'event', 'error', 'batch'];
const subs = new Map(EVENTS.map(e => [e, new Map()])); // handler -> the queue number it started listening at
let seen = null;
// One event at a time (C104): an event is delivered to every listener before the next one is. An event emitted while
// another is being delivered (a handler started a batch, made a change, ...) waits in the queue and comes next, so
// every listener sees the events in the same order (a batch's 'end' before the 'start' of a batch begun from it).
// Each queued event has a number; a handler added while events wait gets only those queued after it (C109). Several
// 'change', 'batch' ... handler added while one is delivered also gets that one; an 'event' handler starts after the
// run events already made, as sim.app.on says. Several events made together (a step's run events) are queued together before any is delivered, so an event a handler
// causes comes after all of them (C108).
const queue = []; let delivering = false, qn = 0, cur = 0;
const emitAll = items => {
  for (const [e, data] of items) queue.push([e, data, qn++]);
  if (delivering) return;
  delivering = true;
  try { while (queue.length) { const [ev, d, n] = queue.shift(); cur = n; for (const [f, from] of subs.get(ev)) { if (n < from) continue; try { f(d); } catch (_) { } } } }
  finally { delivering = false; queue.length = 0; }
};
const emit = (e, data) => emitAll([[e, data]]);
onPoke(() => {
  const now = { mode: mode(), rev: publicRev(), sel: S.mode === 'part' ? null : S.sel || null, run: S.mode === 'part' || !S.doc ? 'ready' : S.play ? 'running' : world.t > 0 ? 'paused' : 'ready' };
  const was = seen; seen = now; if (!was) return;
  if (was.mode !== now.mode) emit('mode', { from: was.mode, to: now.mode });
  if (was.rev !== now.rev) emit('change', { mode: now.mode, rev: now.rev });
  if (was.sel !== now.sel) emit('select', { id: now.sel });
  if (was.run !== now.run) emit('run', { state: now.run, time: round(world.t, 1000) });
});
onToast(t => emit('toast', { text: t }));
// 'error': a call of the API failed, a mate stopped being satisfied, a feature of the part failed to build
export const emitError = e => { if (subs.get('error').size) emit('error', e); };
let badMates = new Set(), badFeats = new Set();
onPoke(() => {
  if (!subs.get('error').size) return;
  if (S.mode === 'part') {
    const st = S.pe && S.pe.full && S.pe.full.status; if (!st) return;
    const bad = new Set(Object.entries(st).filter(([, r]) => r && !r.ok).map(([id]) => id)), fresh = [...bad].filter(id => !badFeats.has(id)); badFeats = bad;
    for (const id of fresh) { const f = S.part.feats.find(x => x.id === id); emit('error', { source: 'part', feature: id, name: f ? f.name : id, code: 'BUILD_FAILED', message: `${f ? f.name : id} failed to build: ${st[id].err || 'error'}` }); }
    return;
  }
  if (!S.doc || !S.mres) return;
  const bad = new Set(S.doc.mates.filter(m => S.mres[m.id] && !S.mres[m.id].ok && !m.sup).map(m => m.id)), fresh = [...bad].filter(id => !badMates.has(id)); badMates = bad;
  for (const id of fresh) { const r = S.mres[id]; emit('error', { source: 'mates', mate: id, code: 'UNSATISFIED', message: `Mate ${id} is not satisfied${r.why ? ': ' + r.why : ''}${r.over ? ' (it over-defines the assembly)' : ''}` }); }
});
// the run's events (photo eyes, inspections, rejects, rules, transfers), as they happen
onRunEvents.push(evs => { if (subs.get('event').size) emitAll(evs.map(e => ['event', { ...clone(e), t: round(e.t, 1000), ...(e.dur != null ? { dur: round(e.dur, 1e6) } : {}) }])); });
A('on', {
  summary: "Listen to an event: 'change' (the document changed: { mode, rev }), 'mode' ({ from, to }), 'select' ({ id }), 'run' ({ state: 'ready'|'running'|'paused', time }), 'toast' (a message the app shows the user: { text }), 'batch' (a sim.app.batch started: { state: 'start', seq }, or ended: { state: 'end', ok, seq } (ok: false when it failed and was taken back; a batch that was stopped also gives code: 'ABORTED' (the person pressed Stop) or 'TIMEOUT' (its time limit)); seq: the batch's number, one more for each batch, the same in its start and its end, so a client can pair and order them; from any client's batch: a client that wants to work waits for state 'end' (or sim.app.state().batch false)), 'event' (an event of the run, as sim.run.events() lists them: a photo eye ON/OFF, an inspection, a reject, a rule fired, a transfer), 'error' (something went wrong: { source: 'api', fn, code, message } when a call of the API threw (code: the SimError's code), { source: 'mates', mate, code: 'UNSATISFIED', message } when a mate stops being satisfied, { source: 'part', feature, name, code: 'BUILD_FAILED', message } when a feature of the part fails to build). Handlers run after the change, once per turn of the event loop ('event': once per event, in the order sim.run.events() lists them, each one once, delivered when the call that made it ends: at the end of each sim.run.advance / sim.run.step call (all the events of that call), at the end of sim.run.trigger (its inspect), and after each frame while the run plays; whoever made an event, it reaches the listeners). One event at a time: an event is delivered to every handler before the next one is; an event a handler causes (a change it makes, a batch it starts) waits and is delivered right after, so every handler sees the events in the same order (a batch started from a 'batch' end handler: every handler sees that end, then the new start). A handler added from inside a handler: an 'event' handler gets only the run events made after it was added; any other handler also gets the event being delivered when it was added, and the ones after.",
  params: [{ name: 'event', type: 'string', required: true, desc: EVENTS.join(', ') }, { name: 'handler', type: 'function', required: true, desc: 'Called with one plain object' }],
  returns: 'a function that removes the handler',
  example: "const off = sim.app.on('change', e => console.log('rev', e.rev)); // later: off()",
}, (e, fn) => {
  oneOf('sim.app.on', 'event', e, EVENTS);
  if (!seen) seen = { mode: mode(), rev: publicRev(), sel: S.mode === 'part' ? null : S.sel || null, run: S.mode !== 'part' && S.doc && locked() ? (S.play ? 'running' : 'paused') : 'ready' };
  if (e === 'error' && !subs.get('error').size) { // start from what is wrong now: only new failures are reported
    badMates = new Set(S.mode !== 'part' && S.doc && S.mres ? S.doc.mates.filter(m => S.mres[m.id] && !S.mres[m.id].ok && !m.sup).map(m => m.id) : []);
    const st = S.mode === 'part' && S.pe && S.pe.full && S.pe.full.status; badFeats = new Set(st ? Object.entries(st).filter(([, r]) => r && !r.ok).map(([id]) => id) : []);
  }
  if (e === 'event') flushRunEvents(); // a new 'event' listener starts from now: what was made before is not sent to it
  subs.get(e).set(fn, e === 'event' || !delivering ? qn : cur); return () => subs.get(e).delete(fn);
});
A('off', {
  summary: 'Stop listening: remove a handler given to sim.app.on.',
  params: [{ name: 'event', type: 'string', required: true, desc: EVENTS.join(', ') }, { name: 'handler', type: 'function', required: true, desc: 'The handler given to on()' }],
  returns: 'boolean: whether it was listening',
  example: "sim.app.off('change', handler)",
}, (e, fn) => { oneOf('sim.app.off', 'event', e, EVENTS); return subs.get(e).delete(fn); });

// ---- batch: several calls as one Undo step
// batching: batches open now (the outermost and the ones that joined it). Only the outermost batch is a transaction
// (core.js batchQ): a batch started while it is open joins it, whenever and wherever it starts. The count belongs to
// the outermost batch (C100): when it ends, for any reason (it worked, it failed, Stop, TIMEOUT), the count is 0 again
// and its epoch (batchQ.epoch) is over, so a nested batch of it that is still working (its fn waits for good) changes
// nothing in the count when it ends later, and the next batch is a full outermost batch.
let batching = 0, batchSeq = 0;
export const inBatch = () => batching > 0;
A('batch', {
  summary: "Run several calls as one Undo step, all or nothing: fn is called (it may be async), and every change made while the batch works becomes one step, so one sim.app.undo() takes all of it back. When the batch fails, everything it changed is taken back (a run it started is reset first), the Undo and Redo stacks are as they were, and the error comes out unchanged (fn's own error as it threw it). It fails when fn throws (or its Promise rejects), or when a call fn made without awaiting fails, unless a rejection handler was attached to that call's Promise. Await every call that returns a Promise (Part calls, assembly.insert, library.insert) or return its Promise; the batch waits for every such call made while it works, awaited or not, before it resolves. A handler is await, .catch(f), .then(f, g), Promise.all and the like, also on a Promise made from the call: then the failure is fn's to handle (a failed call changes nothing; an await fn does not catch makes fn throw). A Promise fn makes from a call with .then(f) or .finally(g) alone and leaves rejected is fn's own: the host reports it as an unhandled rejection, so end such a chain with .catch. Nested batches: only the outermost batch is a transaction. A batch started while another one works (a nested batch: from fn, before or after an await, or from elsewhere) joins it: its changes are part of the outer batch's one step and it never takes anything back by itself. A nested batch waits for the calls its fn makes before its first await, with the same handler rule, and its Promise resolves with fn's value or rejects with fn's error or with the first unhandled failure of those calls. An un-awaited call made after an await (also in a nested fn, or in a timer) is the outermost batch's: so in a nested fn, await or .catch every call after the first await. Leave a nested batch's rejection unhandled and the outer batch fails, all taken back; handle it (try / catch around await, .catch) and the outer batch goes on and keeps every change, the nested fn's too. An undo or redo fn makes is part of the batch: taken back when it fails; when it succeeds, one undo goes back to where the batch started. With a full Undo history (120 steps) all of this holds the same. A batch stays in one mode: setMode, open and close calls (and a loadDocument that would switch the mode) are REFUSED while a batch works; if fn left the mode anyway and then fails, nothing can be taken back: the batch rejects with REFUSED that says so (details.cause: the failure). While a batch works, sim.app.state().batch is true and the person's own editing commands in the app are held off (a toast says an agent is making changes); 'batch' events tell when a batch starts and ends, so another client waits for its end before starting one. A batch that fails after the person could see its changes says so in a toast. While fn works, the rev of sim.app.state() stays where it was; one 'change' comes when the batch ends, none when it failed and was taken back. So never await, inside fn, something that only comes after the batch ends (a 'change' or 'batch' event, sim.app.state().batch false, the person): fn would wait for good. Time limit and Stop: while the batch holds the person's edits the app shows a small \"Agent working…\" bar with a Stop button; when the person presses Stop the batch rejects with ABORTED, and when it works longer than opts.timeout (120 s by default) it rejects with TIMEOUT; either way everything it changed is taken back, as when it fails, and the person's edits are free again (details.retry false). fn is called with { signal }, an AbortSignal that aborts at that moment: JavaScript can not stop fn itself, so check signal.aborted after each await and return. A call fn made that settles after the stop rejects with the same code and changes nothing, and so does every call (but sim.app.state, sim.app.version, sim.describe, on and off) made while the batch is being taken back, whoever made it (details.stopping true): from the stopped batch's fn, stop; from another client, try again when sim.app.state().batch is false. After Stop or TIMEOUT the batch's rejection can take up to 10 s: it gives the calls still working (a Part command, an insert reading its files) that long to settle before it takes everything back; a nested batch whose fn still waits when the outermost batch ends rejects with the same code then. Once the outermost batch has ended, the next batch is a full one (transaction, time limit, Stop, events), even when a fn of the stopped one still waits: what that fn calls later is an ordinary call. Pass a function of your own, not an API function (fn gets { signal }: sim.app.batch(sim.app.undo) is BAD_ARG; write () => sim.app.undo()). The 'batch' event that ends a stopped batch is { state: 'end', ok: false, code }. Only the outermost batch's opts.timeout counts.",
  params: [{ name: 'fn', type: 'function', required: true, desc: 'A function of your own that calls the API (not an API function itself); it may return a Promise. It is called with { signal }: an AbortSignal that aborts when the batch is stopped (Stop, opts.timeout)' },
    { name: 'opts', type: 'object' }, { name: 'opts.timeout', type: 'number', default: 120, desc: 'Seconds the batch may work (above 0, at most 3600): longer and it is stopped (TIMEOUT) and taken back. Only the outermost batch\'s counts' }],
  returns: 'Promise<the value fn returns>',
  example: "await sim.app.batch(() => { const c = sim.line.add({ preset: 'conv' }); sim.line.update(c.id, { params: { v: 300 } }); sim.line.add({ preset: 'box', on: c.id }); }); sim.app.undo(); // all three gone",
}, async (fn, o = {}) => {
  const full = 'sim.app.batch';
  if (o.timeout != null && !(o.timeout > 0 && o.timeout <= 3600)) fail('BAD_ARG', `${full}: opts.timeout must be above 0 and at most 3600 (seconds), not ${o.timeout}`);
  if (batching > 0) {
    if (batchQ.closing) fail('BUSY', `${full}: the batch that is working is ending. Retry once its Promise has settled.`);
    return nestedBatch(fn);
  }
  const m0 = mode(), part = S.mode === 'part';
  partFree(full);
  if (!part) { idle(full); if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`); }
  // The Undo cap is held while the batch works (its wrap in index.js holds it until the batch's Promise settles), so n0
  // stays the index of its first step however long the history is. A batch that fails is taken back from what it saw
  // at its start: the document (doc0) and both stacks as they were (an undo or redo fn made is taken back too).
  const stack = part ? S.pe.undo : undoS, n0 = stack.length, undo0 = stack.slice(), back0 = hist.back;
  // fn stepped back (an undo or redo inside) or the stacks are not what they were
  const moved = () => hist.back !== back0 || !undo0.every((x, i) => stack[i] === x);
  const redoStack = part ? S.pe.redo : redoS, redo0 = redoStack.slice();
  const left = () => mode() !== m0 || (part && (!S.pe || S.pe.undo !== stack));
  // the published rev is held while fn works (as for pending Part calls): one 'change' when the batch ends; a batch
  // that fails and is taken back to where it started keeps rev as it was and fires none (a call that fails changes nothing)
  const docNow = () => part ? (S.part ? JSON.stringify(S.part) : null) : (S.doc ? JSON.stringify(S.doc) : null);
  const rev0 = S.rev, doc0 = docNow();
  // the sketch open at the start (Part): a batch that fails opens it again, as a failed call does (C74), and closes
  // one fn opened when none was open (C99); a feature PropertyManager it left open is cancelled
  const sk0 = part && editing() ? editing().id : null, dlg0 = part && !!S.pe.dlg;
  batchQ.rev = publicRev(); batchQ.n = 1; batchQ.calls = []; batchQ.subs = []; batchQ.closing = false; batchQ.epoch++;
  const calls = batchQ.calls;
  batching = 1;
  // Stop (the person, on the "Agent working…" bar) and the time limit (C97): the batch stops waiting for fn and its
  // calls, and is taken back as a failed one. calls.dead (the stop's error) makes every call of this batch that settles
  // later reject with it, and every call made while it is taken back refused (index.js wrap); Part calls still queued
  // or working check it before they change the part (part.js live), and an insert still reading its files lands
  // nowhere (run.gen). fn itself can not be stopped: its signal aborts, so a careful fn returns.
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  let stopErr = null, stopRes = null, endRes = null;
  const stopped = new Promise(res => { stopRes = res; });
  // halt: resolves when this batch ends (with the stop's error): a nested batch of it still waiting then (its fn waits
  // for good) stops waiting and rejects with it (C100)
  batchQ.halt = new Promise(res => { endRes = res; });
  const secs = o.timeout != null ? o.timeout : 120;
  const stop = code => {
    if (stopErr || batchQ.closing) return false;
    stopErr = code === 'TIMEOUT'
      ? new SimError('TIMEOUT', `${full}: the batch worked longer than its time limit (${secs} s) and was stopped: everything it changed was taken back. Never await inside fn something that only comes after the batch ends (a 'change' or 'batch' event, the person); for long kernel work give a longer opts.timeout.`, { retry: false })
      : new SimError('ABORTED', `${full}: the person at the app pressed Stop: the batch was stopped and everything it changed was taken back. Do not retry as it is: look at the document and ask or wait before working again.`, { retry: false });
    calls.dead = stopErr; clearTimeout(timer);
    try { if (ctl) ctl.abort(stopErr); } catch (_) { }
    stopRes(); return true;
  };
  const timer = setTimeout(() => stop('TIMEOUT'), secs * 1000);
  batchQ.signal = ctl ? ctl.signal : null;
  // waits for q, or for the stop, whichever comes first
  const orStop = q => Promise.race([q, stopped]);
  // While it works the person's own edits in the app are held off (ui/agent-hold.js); 'batch' tells every client.
  // seen: the batch outlived a turn of the event loop, so the person may have seen its changes on screen.
  let ended = false, seen = false; setTimeout(() => { seen = true; }, 0);
  agent.batch++; agent.stop = () => stop('ABORTED');
  for (const f of agent.onBatch) { try { f(true); } catch (_) { } }
  const seq = ++batchSeq; // the batch's number: its 'start' and 'end' carry it (C104)
  emit('batch', { state: 'start', seq });
  try {
    let r, failed = false, err = null;
    try {
      let p; batchQ.subs.push(null); try { p = fn({ signal: batchQ.signal }); } finally { batchQ.subs.pop(); }
      if (p && typeof p.then === 'function') pthenQuiet(p);
      r = await orStop(p);
    }
    catch (e) { failed = true; err = e; }
    // It waits for every call made while it works (the list grows while it waits: a call or a batch started meanwhile
    // joins). The first of its own calls (owner null, core.js curSub) that fails with no rejection handler attached
    // fails it (core.js trackCall); a nested batch's calls are carried by that batch's Promise, itself a call here.
    for (let i = 0; i < calls.length && !stopErr; i++) {
      const c = calls[i], x = await orStop(c.settled);
      if (stopErr) break;
      if (x && !c.handled && !failed && c.owner === null) { failed = true; err = x.e; }
    }
    if (stopErr) {
      // the calls still working when it stopped: give them a moment to settle (they change nothing after it, and what
      // they changed before is taken back with the rest), so the document is quiet when it is taken back
      failed = true; err = stopErr;
      const t1 = Date.now(), GRACE = 10000;
      for (let i = 0; i < calls.length; i++) {
        const rest = GRACE - (Date.now() - t1); if (rest <= 0) break;
        let to; await Promise.race([calls[i].settled, new Promise(res => { to = setTimeout(res, rest); })]); clearTimeout(to);
      }
    }
    clearTimeout(timer);
    batchQ.closing = true;
    if (failed) {
      // fn left the mode (the environment or the part changed under it): nothing can be taken back, so say so (C95)
      if (left()) fail('REFUSED', `${full}: fn left '${m0}' mode (now '${mode()}') and then failed, so its changes stay as separate Undo steps: nothing was taken back. Look at the document before you retry. Keep a batch in one mode. The failure: ${err && err.message ? err.message : String(err)}`, { cause: err && err.code ? { code: err.code, message: err.message } : { message: err && err.message ? err.message : String(err) } });
      {
        if (stopErr) { runS.gen++; if (part && S.pe && S.pe.dlg && !dlg0) cancelFeature(); }
        const changedNow = docNow() !== doc0;
        if (!part && locked()) resetSim(); // a run started inside: back to the design first (Reset), then take the changes back
        if (stack.length !== n0 || moved()) { // fn made, undid or redid a step: the stacks and the document as they were
          stack.length = 0; stack.push(...undo0);
          if (docNow() !== doc0) {
            if (part) { if (editing()) exitSketch(); S.part = JSON.parse(doc0); S.pe.tsel = null; persistPart(); await rebuild(); partHooks.redraw(); await until(() => !S.pe || !S.pe.busy, 120000, 'the part to rebuild'); }
            else { S.doc = JSON.parse(doc0); world.doc = S.doc; changed(); }
          }
        }
        // the sketch that was open at the start is open again (C93), as everything is back where it started; none was
        // open: a sketch fn opened is closed (C99)
        if (part && sk0 && S.pe && S.part && !(editing() && editing().id === sk0)) { const i = S.part.feats.findIndex(x => x.id === sk0); if (i >= 0) { if (editing()) exitSketch(); editSketch(i); } }
        if (part && !sk0 && S.pe && editing()) { exitSketch(); await until(() => !S.pe || !S.pe.busy, 120000, 'the part to rebuild'); }
        const rd = part ? S.pe && S.pe.redo : redoS; if (rd) { rd.length = 0; rd.push(...redo0); }
        if (S.rev !== rev0 && docNow() === doc0) S.rev = rev0;
        // the person may have seen the changes appear: tell them where they went
        if (stopErr && stopErr.code === 'ABORTED') toast('Stopped the agent\'s batch: its changes were taken back.');
        else if (stopErr) toast(`An agent's batch took longer than ${secs} s: it was stopped and its changes were taken back.`);
        else if (changedNow && seen) toast('An agent\'s changes were taken back: its batch failed.');
      }
      throw passOn(err);
    }
    if (mode() !== m0) fail('REFUSED', `${full}: fn left '${m0}' mode, so its changes stay as separate Undo steps. Keep a batch in one mode.`);
    // one step: the first snapshot fn pushed stays, the ones after it go. When fn stepped back past where the batch
    // started (sim.app.undo inside), the step is the document as it was at the start, so one undo still goes back there.
    if (!moved()) { if (stack.length > n0 + 1) stack.splice(n0 + 1); }
    else {
      stack.length = 0; stack.push(...undo0); redoStack.length = 0;
      if (docNow() !== doc0) { stack.push(doc0); capUndo(stack); } else redoStack.push(...redo0);
    }
    ended = true;
    return r;
  } finally {
    clearTimeout(timer);
    // the outermost batch owns the count: whatever is still working of it (a nested fn that waits for good) is stale
    batching = 0; batchQ.n = 0; batchQ.calls = null; batchQ.subs = []; batchQ.closing = false; batchQ.signal = null; batchQ.halt = null; batchQ.epoch++; endRes(stopErr); poke();
    agent.batch--; agent.stop = null;
    for (const f of agent.onBatch) { try { f(false); } catch (_) { } }
    emit('batch', stopErr ? { state: 'end', ok: false, code: stopErr.code, seq } : { state: 'end', ok: ended, seq });
  }
});
// fn's Promise, left behind when the batch stops: a rejection it gets later is fn's, not the host's unhandled one
function pthenQuiet(p) { try { Promise.prototype.then.call(p, null, () => { }); } catch (_) { } }
// A batch started while another one works joins it (core.js batchQ): no snapshot, no roll-back, no step of its own.
// It resolves with fn's value, or rejects with fn's error or with the first unhandled failure of a call its fn made
// synchronously (its owner: sub). Its own Promise is a call of the batch it was started from, so the outer batch
// fails with it unless a handler is attached to it. The count of open batches is the outermost batch's (its epoch,
// C100): a nested batch still waiting when the outermost ends (stopped by Stop or TIMEOUT while its fn waits for good)
// stops waiting then and rejects with the stop's code, and changes nothing in the count; its fn goes on by itself, as
// a stopped batch's fn does, and what it calls later is an ordinary call.
async function nestedBatch(fn) {
  const calls = batchQ.calls, sub = { batch: true }, ep = batchQ.epoch, halt = batchQ.halt;
  // waits for q, or rejects once the outermost batch has ended
  const orHalt = q => halt ? Promise.race([q, halt.then(e => { throw e || calls.dead || new SimError('ABORTED', 'sim.app.batch: the batch it joined has ended.', { retry: false }); })]) : q;
  batching++;
  try {
    let r, failed = false, err = null;
    try {
      let p; batchQ.subs.push(sub); try { p = fn({ signal: batchQ.signal }); } finally { const i = batchQ.subs.lastIndexOf(sub); if (i >= 0) batchQ.subs.splice(i, 1); }
      if (p && typeof p.then === 'function') pthenQuiet(p);
      r = await orHalt(p);
    }
    catch (e) { failed = true; err = e; }
    for (let i = 0; calls && i < calls.length && !calls.dead; i++) {
      const c = calls[i]; if (c.owner !== sub) continue;
      const x = await orHalt(c.settled).catch(e => ({ e }));
      if (x && !c.handled && !failed) { failed = true; err = x.e; }
    }
    if (calls && calls.dead) throw calls.dead;
    if (failed) throw passOn(err);
    return r;
  } finally { if (batchQ.epoch === ep && batching > 1) batching--; }
}
