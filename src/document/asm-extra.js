// Exploded views, the Bill of Materials and saved mechanism positions of an assembly, as SolidWorks has
// them. No DOM, so it runs in Node tests.
//   doc.explode = { steps: [{ id, name, ids: [component ids], dir: [x, y, z] (unit), dist (mm) }] }
//     Explode Steps move components along a direction by a distance, one after another; the exploded view
//     is only a way of showing the assembly (the components' poses and mates don't change).
//   doc.positions = [{ id, name, poses: { componentId: [x, y, z, rx, ry, rz] }, refs?: { mateId: { ref, rf? } } }]
//     Named positions of a mechanism (SolidWorks' Mate Controller): where every component stood when the
//     position was saved, solved, so going back to it is one step. refs: the reference poses the Gear, Rack
//     and Pinion and Screw mates had then (they measure turns from it), put back with the poses so a gear
//     turned on by more than a turn since goes back where the position has it.
// The BOM lists the parts of the assembly (suppressed components left out) with their quantity and the
// file each came from: Parts only, Top-level only (each sub-assembly one line) or Indented.
import { rebaseLocks, subById, subItems, subsOf } from '../mates/sub.js';

const num = x => Number.isFinite(+x) ? +x : 0;
const nid = p => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
// Explode steps cleaned for files: only components the assembly has, a direction that is not zero.
export function fixExplode(x, items) {
  const ids = new Set((items || []).map(i => i.id)), steps = [];
  for (const s of (x && Array.isArray(x.steps) ? x.steps : [])) {
    if (!s || typeof s !== 'object') continue;
    const sel = [...new Set((Array.isArray(s.ids) ? s.ids : []).map(String))].filter(id => ids.has(id));
    const d = (Array.isArray(s.dir) && s.dir.length === 3 ? s.dir : [0, 0, 1]).map(num), l = Math.hypot(...d);
    if (!sel.length || !(l > 1e-9)) continue;
    steps.push({ id: String(s.id || nid('x')), name: String(s.name || `Explode Step${steps.length + 1}`).slice(0, 60), ids: sel, dir: d.map(v => v / l), dist: num(s.dist) });
  }
  return steps.length ? { steps } : null;
}
// Saved positions cleaned for files: poses of components the assembly has, six finite numbers each.
export function fixPositions(list, items) {
  const ids = new Set((items || []).map(i => i.id)), out = [];
  for (const p of Array.isArray(list) ? list : []) {
    if (!p || typeof p !== 'object' || !p.poses || typeof p.poses !== 'object') continue;
    const poses = {};
    for (const [k, v] of Object.entries(p.poses)) if (ids.has(k) && Array.isArray(v) && v.length === 6 && v.every(x => Number.isFinite(+x))) poses[k] = v.map(Number);
    if (!Object.keys(poses).length) continue;
    const refs = fixRefs(p.refs);
    out.push({ id: String(p.id || nid('p')), name: String(p.name || `Position${out.length + 1}`).slice(0, 60), poses, ...(refs ? { refs } : {}) });
  }
  return out;
}
// the coupling mates whose reference a position keeps (as mates/mech.js measures them)
export const COUPLING = new Set(['gear', 'rack', 'screw']);
function fixRefs(r) {
  if (!r || typeof r !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(r)) {
    if (!v || !Array.isArray(v.ref) || ![5, 8].includes(v.ref.length) || !v.ref.every(x => Number.isFinite(+x))) continue;
    out[String(k)] = { ref: v.ref.map(Number), ...(v.rf === 2 ? { rf: 2 } : {}) };
  }
  return Object.keys(out).length ? out : null;
}
// The components an Explode Step moves when ids are picked: a component of a rigid sub-assembly brings
// the whole sub-assembly (it moves as one body, as SolidWorks explodes a rigid sub-assembly).
export function explodeIds(doc, ids) {
  const out = new Set();
  for (const id of ids) {
    const it = (doc.items || []).find(i => i.id === id); if (!it) continue;
    const s = it.sub && subById(doc, it.sub);
    if (s && !s.flex) for (const x of doc.items) { if (x.sub === s.id) out.add(x.id); } else out.add(id);
  }
  return [...out];
}
// How far each component is moved in the exploded view: Map id → [dx, dy, dz] (assembly coordinates).
// upTo: only the first upTo steps (the exploded view as it stands after that step).
export function explodeOffsets(doc, upTo = Infinity) {
  const out = new Map(), sup = new Set((doc.items || []).filter(i => i.sup).map(i => i.id));
  const steps = (doc.explode && doc.explode.steps) || [];
  steps.slice(0, upTo).forEach(s => {
    for (const id of s.ids) {
      if (sup.has(id)) continue;
      const o = out.get(id) || [0, 0, 0];
      out.set(id, o.map((v, k) => v + s.dir[k] * s.dist));
    }
  });
  return out;
}
export function addExplodeStep(doc, { ids, dir, dist, name }) {
  const sel = explodeIds(doc, ids || []);
  const d = (dir || [0, 0, 1]).map(num), l = Math.hypot(...d);
  if (!sel.length || !(l > 1e-9)) return null;
  const steps = (doc.explode && doc.explode.steps) || [];
  const s = { id: nid('x'), name: String(name || `Explode Step${steps.length + 1}`), ids: sel, dir: d.map(v => v / l), dist: num(dist) };
  doc.explode = { steps: steps.concat(s) };
  return s;
}
export function delExplodeStep(doc, id) {
  const steps = ((doc.explode && doc.explode.steps) || []).filter(s => s.id !== id);
  if (steps.length) doc.explode = { steps }; else delete doc.explode;
}

// What refers to deleted components goes with them: a sub-assembly left with no component, the locks of a
// rigid one (re-based on another component when its anchor went, so the others stay where they are, as
// Suppress does), and the components in Explode Steps and saved Positions.
export function pruneGone(doc, gone, all) {
  for (const sid of new Set(all.map(i => i.sub).filter(Boolean))) {
    const s = subById(doc, sid); if (!s) continue;
    if (!subItems(doc, sid).length) { doc.subs = subsOf(doc).filter(x => x.id !== sid); continue; }
    if (s.locks) for (const id of gone) delete s.locks[id];
    if (s.flex && gone.has(s.anchor)) delete s.anchor;
    rebaseLocks(doc, s);
  }
  if (Array.isArray(doc.subs) && !doc.subs.length) delete doc.subs;
  if (doc.explode && Array.isArray(doc.explode.steps)) {
    const steps = doc.explode.steps.map(x => ({ ...x, ids: (x.ids || []).filter(id => !gone.has(id)) })).filter(x => x.ids.length);
    if (steps.length) doc.explode = { ...doc.explode, steps }; else delete doc.explode;
  }
  if (Array.isArray(doc.positions)) {
    doc.positions = doc.positions.map(p => ({ ...p, poses: Object.fromEntries(Object.entries(p.poses || {}).filter(([k]) => !gone.has(k))) })).filter(p => Object.keys(p.poses).length);
    if (!doc.positions.length) delete doc.positions;
  }
}

// ---- positions
export function savePosition(doc, name) {
  const poses = {};
  for (const it of doc.items || []) if (!it.sup) poses[it.id] = [...it.pos, ...it.rot];
  if (!Object.keys(poses).length) return null;
  const list = Array.isArray(doc.positions) ? doc.positions : [];
  const refs = fixRefs(Object.fromEntries((doc.mates || []).filter(m => COUPLING.has(m.t) && Array.isArray(m.ref)).map(m => [m.id, { ref: m.ref, rf: m.rf }])));
  const p = { id: nid('p'), name: String(name || '').trim().slice(0, 60) || `Position${list.length + 1}`, poses, ...(refs ? { refs } : {}) };
  doc.positions = list.concat(p);
  return p;
}
// Put the components where a saved position has them, and the coupling mates' references it kept. Returns
// how many moved. reRef(m), when given, takes the reference of a coupling mate the position kept none for
// (made since, or a file from before refs were kept) where the components now stand; the caller places them first.
export function applyPosition(doc, id, reRef) {
  const p = (doc.positions || []).find(x => x.id === id); if (!p) return -1;
  let n = 0;
  for (const m of doc.mates || []) {
    if (!COUPLING.has(m.t)) continue;
    const r = p.refs && p.refs[m.id];
    if (r) { m.ref = r.ref.slice(); if (r.rf === 2) m.rf = 2; else delete m.rf; }
  }
  for (const it of doc.items || []) {
    const v = p.poses[it.id]; if (!v) continue;
    const pos = v.slice(0, 3), rot = v.slice(3);
    if (pos.some((x, k) => x !== it.pos[k]) || rot.some((x, k) => x !== it.rot[k])) n++;
    it.pos = pos; it.rot = rot;
  }
  if (reRef) for (const m of doc.mates || []) if (COUPLING.has(m.t) && !(p.refs && p.refs[m.id])) reRef(m);
  return n;
}
export function delPosition(doc, id) {
  doc.positions = (doc.positions || []).filter(p => p.id !== id);
  if (!doc.positions.length) delete doc.positions;
}

// ---- Bill of Materials
// partInfo(it) → { name, file } for a component (the part's name and the file it came from).
const base = n => String(n || 'Part').replace(/ \d+$/, '');
export function bomRows(doc, mode = 'parts', partInfo = it => ({ name: base(it.name), file: '' })) {
  const act = (doc.items || []).filter(i => !i.sup && (i.type === 'cad' || i.type === 'part'));
  const keyOf = it => it.type === 'cad' ? `${it.src}:${it.body || 0}` : 'n:' + base(it.name);
  const count = list => {
    const rows = new Map();
    for (const it of list) {
      const k = keyOf(it), r = rows.get(k);
      if (r) { r.qty++; r.ids.push(it.id); continue; }
      const info = partInfo(it);
      rows.set(k, { name: info.name || base(it.name), file: info.file || '', qty: 1, ids: [it.id], level: 0 });
    }
    return [...rows.values()];
  };
  if (mode === 'parts') return number(count(act));
  // top level: loose parts, and each sub-assembly (by name) with the number of its instances; indented adds
  // the parts of one instance under it (their quantity is per sub-assembly)
  const top = [], subs = new Map(), looseRows = count(act.filter(i => !(i.sub && subById(doc, i.sub)))), rowOf = new Map(), seen = new Set();
  for (const r of looseRows) for (const id of r.ids) rowOf.set(id, r);
  for (const it of act) {
    const s = it.sub && subById(doc, it.sub);
    if (!s) { const r = rowOf.get(it.id); if (!seen.has(r)) { seen.add(r); top.push(r); } continue; }
    let e = subs.get(s.name);
    if (!e) { e = { first: s.id, inst: new Set(), row: { name: s.name, file: s.file || '', qty: 0, ids: [], level: 0, sub: 1 } }; subs.set(s.name, e); top.push(e.row); }
    if (!e.inst.has(s.id)) { e.inst.add(s.id); e.row.qty++; }
    e.row.ids.push(it.id);
  }
  if (mode !== 'indented') return number(top);
  const out = [];
  for (const r of top) {
    out.push(r);
    if (r.sub) { const e = subs.get(r.name); for (const c of count(act.filter(i => i.sub === e.first))) out.push({ ...c, level: 1 }); }
  }
  return number(out);
}
// item numbers: 1, 2, … and 1.1, 1.2 under a sub-assembly
function number(rows) {
  let top = 0, sub = 0;
  for (const r of rows) { if (!r.level) { top++; sub = 0; r.no = String(top); } else r.no = `${top}.${++sub}`; }
  return rows;
}
const csvCell = v => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function bomCSV(rows) {
  return ['Item No.,Part Number,Quantity,Source File,Type'].concat(rows.map(r => [r.no, (r.level ? '  ' : '') + r.name, r.qty, r.file, r.sub ? 'Sub-assembly' : 'Part'].map(csvCell).join(','))).join('\r\n') + '\r\n';
}
