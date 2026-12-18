// Application state shared by the UI: the open document, selection, active tool, mate being edited,
// play state and view settings, plus the undo and redo stacks.
// mode is 'line' for the production line or 'design' while the Component Designer is open; dof holds
// each part's degrees of freedom in the designer. mode 'part' is the Part environment: part holds the
// part document and pe its editing state (see document/part.js).
import { KEYSET, store } from './storage.js';

export const S = {
  doc: null, sel: null, tool: 'select', mate: null, mres: {}, play: false, rate: 1, tab: 'prop', isDemo: false, mode: 'line', dof: {}, design: null, part: null, pe: null,
  set: { grid: 1, snap: 1, fov: 1, shadow: 1, axes: 1, hall: 1, ...(store.get(KEYSET) || {}) },
};
export const run = { snap0: null, follow: null }; // design before the simulation started, followers during it
export const undoS = [], redoS = [];
