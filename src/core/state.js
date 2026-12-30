// Application state shared by the UI: the open document, selection, active tool, mate being edited,
// play state and view settings, plus the undo and redo stacks.
// mode is 'line' for the production line or 'design' while the Component Designer is open; dof holds
// each part's degrees of freedom in the designer. mode 'part' is the Part environment: part holds the
// part document and pe its editing state (see document/part.js).
import { KEYSET, store } from './storage.js';

// Shadows are off unless turned on: they draw the scene a second time each frame. Settings saved before
// this change start once with them off.
const savedSet = store.get(KEYSET) || {};
if (!savedSet.gpu) { savedSet.shadow = 0; savedSet.gpu = 1; }

export const S = {
  rev: 0, doc: null, sel: null, pm: null, thru: null, tool: 'select', mate: null, mc: null, mres: {}, play: false, rate: 1, tab: 'prop', isDemo: false, mode: 'line', dof: {}, design: null, part: null, pe: null,
  set: { grid: 1, snap: 1, fov: 1, shadow: 0, axes: 1, hall: 1, dockH: 300, ...savedSet },
  // the Program dock (ui/prog-dock.js): its tab ('seq' | 'io' | 'vars' | 'text'), the sequence shown, the selected step, the I/O filter
  dock: { tab: 'seq', chart: null, step: null, io: { q: '', show: 'all', all: false } },
};
// An agent's batch and the person (ui/agent-hold.js): batch counts the API batches open now (sim.app.batch, the
// outermost and the ones that joined it), api the API calls running synchronously right now (the JS call stack). While
// a batch works, the person's own editing commands are held off: a UI event that comes when api is 0 is the person's.
// onBatch: called with true when the outermost batch starts, false when it has ended.
// stop: while the outermost batch works, the function that stops it (the person's Stop on the "Agent working…" bar):
// the batch rejects with ABORTED and everything it changed is taken back. null when no batch works.
// held: counts the events the guard held (so the app's own download link knows its click did not go through).
export const agent = { batch: 0, api: 0, onBatch: [], stop: null, held: 0 };
export const run = { snap0: null, follow: null, gen: 0 }; // design before the simulation started, followers during it; gen counts documents opened (loadDoc)
export const undoS = [], redoS = [];
// The Undo history keeps the last UNDO_MAX steps (Layout, Assembly, Library and Part alike: every push goes through
// capUndo). While something groups its steps by their place in the stack (an API call, sim.app.batch, oneStep,
// partStep, the Modify box of a dimension) it holds the cap: the oldest steps are not dropped, so a step's index stays
// where it was when the call started, however long the history is. The stacks are trimmed back to UNDO_MAX when the
// last hold ends. holdUndo() returns the function that ends the hold (calling it again does nothing).
// A hold kept open by something on screen (the Modify box) names its owner: holdUndo(alive, stale). Such a hold must
// never outlive its owner: reapHolds() asks each owner alive() and, where it is gone (its sketch, part or mode left),
// calls stale(), which closes it and ends the hold. reapHolds runs where the owner may go (leaving a sketch, closing or
// replacing the part, a mode switch, opening a document), at every push (capUndo) and at the start of every API call.
// hist.back counts the undo and redo steps taken (lifecycle undo / redo, partUndo), so a batch can tell that fn
// stepped back even when the stacks read the same as before (a snapshot equal to the one undone).
export const UNDO_MAX = 120;
export const hist = { back: 0 };
const held = { n: 0, stacks: new Set(), owners: new Set() };
export function capUndo(st) {
  reapHolds();
  if (st.length <= UNDO_MAX) return;
  if (held.n) held.stacks.add(st); else st.splice(0, st.length - UNDO_MAX);
}
export function holdUndo(alive, stale) {
  held.n++; let on = true, rec = null;
  const end = () => {
    if (!on) return; on = false;
    if (rec) held.owners.delete(rec);
    if (--held.n) return;
    const L = [...held.stacks]; held.stacks.clear(); for (const st of L) capUndo(st);
  };
  if (typeof alive === 'function') { rec = { alive, stale: typeof stale === 'function' ? stale : end, end }; held.owners.add(rec); }
  return end;
}
// Ends every owned hold whose owner is gone (see above). stale() is expected to end its hold; the hold is ended
// here anyway, also when stale() throws.
let reaping = false;
export function reapHolds() {
  if (reaping || !held.owners.size) return;
  reaping = true;
  try {
    for (const r of [...held.owners]) {
      let ok; try { ok = r.alive(); } catch (_) { ok = false; }
      if (ok) continue;
      held.owners.delete(r);
      try { r.stale(); } catch (_) { } finally { r.end(); }
    }
  } finally { reaping = false; }
}
// fn with the cap held (sync)
export function holding(fn) { const end = holdUndo(); try { return fn(); } finally { end(); } }

// Something changed: rev counts changes to the open document (bump), poke says that the interface was drawn
// again (mode, selection or run state may differ). Listeners (the public API's events) hear about it once per
// turn of the event loop.
const watchers = [];
let due = false;
const flush = () => { due = false; for (const f of watchers) { try { f(); } catch (_) { } } };
export function poke() { if (due || !watchers.length) return; due = true; (typeof queueMicrotask === 'function' ? queueMicrotask : f => Promise.resolve().then(f))(flush); }
export function bump() { S.rev++; reapHolds(); poke(); }
export const onPoke = fn => { watchers.push(fn); };
