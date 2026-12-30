// STUB (agent B1, round 9): placeholder with the exact signatures of spec section 6 so that api/items.js and
// ui/properties.js can call it. Agent B3 replaces this whole file with the real PLC I/O and IPC port report.
// Pure (no THREE, no DOM).

// The I/O a PLC has: built-in plus modules. Stub: all 0.
export function ioCapacity(p) { return { di: 0, dq: 0, ai: 0, aq: 0, hs: 0 }; }
// The I/O the line needs. Stub: all 0.
export function ioDemand(items) { return { di: 0, dq: 0, ai: 0, aq: 0, hs: 0 }; }
// The keys sim.line.get(id) adds for a control item: { io } for a PLC, { ports } for an IPC, null for anything else. Stub: null.
export function controlJSON(items, it) { return null; }
// The Properties calc rows of a control item: [[label, value], ...] (a value may start with ⚠). Stub: none.
export function controlRows(items, it) { return []; }
