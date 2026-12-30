// STUB: replaced by B1
// The program runtime (round 10, spec §5): the World's hooks. This stub runs nothing: a line keeps its program in
// doc.prog, the World calls these each step and Reset, and the real engine (B1) replaces this file.
export const seqLive = w => !!(w.doc.prog && w.doc.prog.charts && w.doc.prog.charts.length) || w.forces.size > 0;
export function seqReset(w) { w.sq = null; w.outImg = new Map(); }
export function seqStep(w, dt) { void w; void dt; }
export function seqState(w) { void w; return { state: 'idle', charts: [] }; }
