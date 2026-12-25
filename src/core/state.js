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
  set: { grid: 1, snap: 1, fov: 1, shadow: 0, axes: 1, hall: 1, ...savedSet },
};
export const run = { snap0: null, follow: null, gen: 0 }; // design before the simulation started, followers during it; gen counts documents opened (loadDoc)
export const undoS = [], redoS = [];

// Something changed: rev counts changes to the open document (bump), poke says that the interface was drawn
// again (mode, selection or run state may differ). Listeners (the public API's events) hear about it once per
// turn of the event loop.
const watchers = [];
let due = false;
const flush = () => { due = false; for (const f of watchers) { try { f(); } catch (_) { } } };
export function poke() { if (due || !watchers.length) return; due = true; (typeof queueMicrotask === 'function' ? queueMicrotask : f => Promise.resolve().then(f))(flush); }
export function bump() { S.rev++; poke(); }
export const onPoke = fn => { watchers.push(fn); };
