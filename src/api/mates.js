// sim.mates: SolidWorks-style mates in Layout, Assembly and the Library environment: the types, the
// faces/axes/edges/vertices a component offers, add/update/remove (through the Mate PropertyManager, so
// preview, solve, undo and the tree work as in the UI), degrees of freedom and measuring.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { mateAttach } from '../document/assembly.js';
import { item } from '../document/query.js';
import { toggleSupMate } from '../document/subasm.js';
import { cadEdgeFeat } from '../equipment/builders/cad.js';
import { featWorld } from '../mates/features.js';
import { slotKeys } from '../mates/geometry.js';
import { distToFeature } from '../mates/measure.js';
import { MATE, SLOTCON, allowed, isAdv, slotsOf } from '../mates/types.js';
import { M_setType, delMate, featShort, mateCancel, mateClick, mateOK, matePreview, openMate } from '../ui/mate-manager.js';
import { defMap } from '../ui/properties.js';
import { world } from '../viewport/scene.js';
import { clone, def, fail, idle, listen, mode, num, oneOf, round, said, vec } from './core.js';
import { oneStep } from './line.js';
import { defOf, need } from './items.js';

const ALL = ['line', 'assembly', 'library'];
const M = (name, meta, fn) => def('mates', name, { modes: ALL, ...meta }, fn);
const GROUP = { std: 'standard', adv: 'advanced', mech: 'mechanical' };
const valueKeys = t => (MATE[t].f || []).map(f => f.k).concat(t === 'slot' ? ['sd', 'sp'] : []).filter((k, i, a) => a.indexOf(k) === i);

M('types', {
  summary: 'Every mate type: its key for add({ type }), name, group (standard, advanced, mechanical), what it does, the selections it takes (slots, in order) and its values (key, unit, limits).',
  modes: null,
  params: [], returns: '[{ type, label, group, desc, slots: [{ slot, label, kind }], values: [{ key, label, unit, min?, max? }], available }]',
  example: "sim.mates.types().filter(t => t.group === 'mechanical').map(t => t.type) // → ['hinge', 'slot', 'gear', 'rack', 'screw']",
}, () => Object.entries(MATE).map(([type, m]) => ({ type, label: m.l, group: GROUP[m.g], desc: m.d,
  slots: (isAdv(type) ? slotsOf(type) : slotsOf('coin')).map(([slot, label, kind]) => ({ slot, label, kind: kind || 'any' })),
  values: (m.f || []).map(f => ({ key: f.k, label: f.l, unit: f.u, ...(f.min != null ? { min: f.min } : {}), ...(f.max != null ? { max: f.max } : {}) })), available: !m.na })));

// ---- features a component offers
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function rawFeatures(id) {
  const rt = world.rt.get(id); if (!rt) return [];
  const out = [];
  rt.own.forEach((m, mi) => {
    const c = m.userData.cad;
    if (c) {
      (c.faces || []).forEach((f, fi) => { if (f.k === 'plane' || f.k === 'axis') out.push({ id, mi, k: f.k, p: f.p.slice(), n: f.n.slice(), fi, ...(f.k === 'axis' && f.r > 0 ? { r: f.r } : {}) }); });
      const pts = [];
      (c.edges || []).forEach((e, ei) => {
        const ef = cadEdgeFeat(m, ei); if (ef) out.push({ id, mi, ...ef });
        if (e.k === 'line') for (const q of [e.a, e.b]) if (!pts.some(x => Math.hypot(x[0] - q[0], x[1] - q[1], x[2] - q[2]) < 1e-6)) pts.push(q.slice());
      });
      for (const q of pts) out.push({ id, mi, k: 'point', p: q, n: [0, 0, 1] });
      return;
    }
    const t = m.geometry && m.geometry.type;
    if (t === 'TorusGeometry') { out.push({ id, mi, k: 'axis', n: [0, 0, 1] }); return; }
    if (m.userData.axisZ) { out.push({ id, mi, k: 'plane', n: [0, 0, 1] }, { id, mi, k: 'plane', n: [0, 0, -1] }, { id, mi, k: 'axis', n: [0, 0, 1] }); return; }
    if (t === 'CylinderGeometry') { out.push({ id, mi, k: 'plane', n: [0, 1, 0] }, { id, mi, k: 'plane', n: [0, -1, 0] }, { id, mi, k: 'axis', n: [0, 1, 0] }); return; }
    for (const n of DIRS) out.push({ id, mi, k: 'plane', n });
  });
  return out;
}
const entityOf = f => f.k === 'point' ? 'vertex' : f.ek ? 'edge' : f.k === 'plane' ? 'face' : 'cylinder';
function featJSON(f) {
  const W = featWorld(world, f); if (!W) return null;
  const mesh = W.mesh, grp = mesh && mesh.userData.grp;
  return { ref: clone(f), kind: f.k, entity: entityOf(f), label: featShort(f), point: vec(W.p), normal: vec(W.n.clone().normalize()), ...(W.r ? { radius: round(W.r) } : {}), ...(grp ? { group: grp } : {}) };
}
const distTo = (F, q) => {
  const p = new THREE.Vector3(...F.point), Q = new THREE.Vector3(...q);
  if (F.kind === 'axis') { const n = new THREE.Vector3(...F.normal); const d = Q.clone().sub(p); return d.sub(n.multiplyScalar(d.dot(n))).length(); }
  return p.distanceTo(Q);
};
M('features', {
  summary: "The faces, cylinder axes, edges and vertices of a component that mates can use, in world coordinates. Each has a ref to give to sim.mates.add({ refs }). Filter by kind ('plane', 'axis', 'point'), entity ('face', 'cylinder', 'edge', 'vertex'), world normal (faces facing that way; axes along it either way), radius, and sort by distance to a point (near: the true distance from the point to the face, edge or vertex itself, measured on its B-rep face or mesh triangles, as Measure does; not to the sample point, so a point anywhere on a large face finds that face first).",
  params: [{ name: 'id', type: 'string', required: true, desc: 'Component id' }, { name: 'opts', type: 'object' },
    { name: 'opts.kind', type: 'string', desc: "'plane', 'axis' or 'point'" }, { name: 'opts.entity', type: 'string', desc: "'face', 'cylinder', 'edge' or 'vertex'" },
    { name: 'opts.normal', type: 'number[3]', desc: 'World direction the face faces (or the axis runs along)' },
    { name: 'opts.radius', type: 'number', desc: 'Only cylinders and circular edges of this radius (mm, ±0.01)' },
    { name: 'opts.near', type: 'number[3]', desc: 'Sort by the distance from this world point (mm) to each face / edge / vertex (its surface, not its sample point; nearest first)' },
    { name: 'opts.limit', type: 'number', desc: 'At most this many (a whole number ≥ 1)' }],
  returns: '[{ ref, kind, entity, label, point, normal, radius?, group? }]',
  example: "const top = sim.mates.features(conv.id, { kind: 'plane', normal: [0, 0, 1], near: [0, 0, 800], limit: 1 })[0];",
}, (id, o = {}) => {
  const full = 'sim.mates.features'; need(full, id);
  if (o.kind) oneOf(full, 'opts.kind', o.kind, ['plane', 'axis', 'point']);
  if (o.entity) oneOf(full, 'opts.entity', o.entity, ['face', 'cylinder', 'edge', 'vertex']);
  if (o.limit != null) num(full, 'opts.limit', o.limit, { int: true, min: 1 });
  world.root.updateMatrixWorld(true);
  let list = rawFeatures(id).map(featJSON).filter(Boolean);
  if (o.kind) list = list.filter(f => f.kind === o.kind);
  if (o.entity) list = list.filter(f => f.entity === o.entity);
  if (o.normal) { const n = new THREE.Vector3(...o.normal).normalize(); list = list.filter(f => { const d = n.dot(new THREE.Vector3(...f.normal)); return f.kind === 'axis' ? Math.abs(d) > 0.99 : d > 0.99; }); }
  if (o.radius != null) list = list.filter(f => f.radius != null && Math.abs(f.radius - o.radius) <= 0.01);
  // near: by the true distance from the point to each face / edge / vertex (its B-rep face or mesh triangles, not its
  // sample point), so a point on a large face finds that face; equal distances (within 1e-6 mm) a vertex first, then an edge, then a face, then by the distance to the sample point
  // equal within 1e-6 mm: a vertex before an edge before a face, then the nearest sample point
  const RANK = { vertex: 0, edge: 1, cylinder: 2, face: 2 };
  if (o.near) list = list.map(f => { const s = distTo(f, o.near), d = distToFeature(world, f.ref, o.near); return [d == null ? s : d, s, f]; })
    .sort((a, b) => (Math.abs(a[0] - b[0]) > 1e-6 ? a[0] - b[0] : 0) || RANK[a[2].entity] - RANK[b[2].entity] || a[1] - b[1]).map(x => x[2]);
  return o.limit != null ? list.slice(0, o.limit) : list;
});

// A ref as given: one from features(), or { item, face: 'top' | 'bottom' } (the top or bottom face, as SmartMate takes it).
function toRef(full, r, i) {
  if (!r || typeof r !== 'object') fail('BAD_ARG', `${full}: refs[${i}] must be a ref from sim.mates.features() or { item, face: 'top' | 'bottom' }`);
  let f = r;
  if (r.item) { need(full, r.item); oneOf(full, `refs[${i}].face`, r.face, ['top', 'bottom']); f = { id: r.item, auto: r.face === 'top' ? 'up' : 'down' }; }
  else if (r.ref) f = r.ref;
  if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !f.id) fail('BAD_ARG', `${full}: refs[${i}] is not a feature. A feature: a ref from sim.mates.features() (or the whole entry) or { item, face: 'top' | 'bottom' }.`);
  if (!item(f.id)) fail('NOT_FOUND', `${full}: refs[${i}] is on component ${f.id}, which is not in the document`);
  if (!f.auto && (f.mi == null || !f.k || !Array.isArray(f.n))) fail('BAD_ARG', `${full}: refs[${i}] is incomplete (it has ${Object.keys(f).join(', ') || 'nothing'}): give the whole ref object that sim.mates.features() returns, or { item, face: 'top' | 'bottom' }`);
  if (!featWorld(world, f)) fail('BAD_ARG', `${full}: refs[${i}] is not on ${item(f.id).name} any more (its geometry changed). Get it again with sim.mates.features().`);
  return clone(f);
}
export function mateJSON(m) {
  const r = S.mres[m.id], T = MATE[m.t] || { l: m.t };
  const vals = {}; for (const f of T.f || []) if (m[f.m] != null) vals[f.k] = m[f.m];
  if (m.t === 'slot') { vals.con = m.con || 'free'; if (m.con === 'dist') vals.sd = m.v; if (m.con === 'pct') vals.sp = m.v; }
  return { id: m.id, type: m.t, label: T.l, group: GROUP[T.g] || 'standard',
    refs: slotKeys(m).map(k => ({ slot: k, item: m[k].id, name: item(m[k].id)?.name || null, label: featShort(m[k]), ref: clone(m[k]) })),
    values: vals, align: m.s === -1 ? 'anti-aligned' : 'aligned', flip: !!m.fl, ...(m.t === 'hinge' ? { limit: !!m.lim } : {}),
    ok: r ? !!r.ok : null, why: r && !r.ok ? r.why || 'unsolved' : null, over: !!(r && !r.ok && r.over), error: { mm: r ? round(r.mm || 0, 1e4) : 0, deg: r ? round(r.deg || 0, 1e4) : 0 }, suppressed: !!m.sup, attaches: !!mateAttach(m) };
}
const busyMate = full => { if (S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`); };
const needMate = (full, id) => { const m = S.doc.mates.find(x => x.id === id); if (!m) fail('NOT_FOUND', `${full}: no mate ${id}. sim.mates.list() lists them.`); return m; };

M('list', {
  summary: 'The mates of the open document, with their selections, values, alignment and whether the solver satisfies them (ok; why and error when not; over: it over-defines and is red in the tree).',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.item', type: 'string', desc: 'Only the mates of this component (an id that is no component is NOT_FOUND)' }],
  returns: '[{ id, type, label, group, refs: [{ slot, item, name, label, ref }], values, align, flip, limit?, ok, why, over, error: { mm, deg }, suppressed, attaches }] · why: the reason when not ok, else null; limit: Hinge only; attaches: true when this mate made its moving part move with the other part (Layout: the OK set Moves with); deleting the mate frees that part',
  example: 'sim.mates.list().filter(m => !m.ok)',
}, (o = {}) => { if (o.item != null) need('sim.mates.list', o.item); return S.doc.mates.filter(m => !o.item || slotKeys(m).some(k => m[k].id === o.item)).map(mateJSON); });
M('get', {
  summary: 'One mate, as sim.mates.list() gives it.', params: [{ name: 'id', type: 'string', required: true, desc: 'Mate id' }],
  returns: 'mate', example: 'sim.mates.get(id).ok',
}, id => mateJSON(needMate('sim.mates.get', id)));

// values, alignment and options into the open PropertyManager
function setOptions(full, t, o) {
  const P = S.mate, keys = valueKeys(t);
  const vals = { ...(o.values || {}) };
  if (o.value != null) { if (!keys.length) fail('BAD_ARG', `${full}: ${MATE[t].l} takes no value`); vals[keys[0] === 'sd' ? 'sd' : keys[0]] = o.value; }
  for (const [k, v] of Object.entries(vals)) {
    if (!keys.includes(k)) fail('BAD_ARG', `${full}: ${MATE[t].l} has no value ${k}. Values: ${keys.join(', ') || 'none'}`);
    const f = (MATE[t].f || []).find(x => x.k === k);
    num(full, `values.${k}`, v, { ...(f && f.min != null ? { min: f.min } : {}), ...(f && f.max != null ? { max: f.max } : {}) });
    P.v[k] = v;
  }
  if (o.align) { oneOf(full, 'opts.align', o.align, ['aligned', 'anti-aligned']); P.s = o.align === 'aligned' ? 1 : -1; }
  if (o.flip != null) { if (t !== 'dist') fail('BAD_ARG', `${full}: flip is for Distance mates`); P.fl = o.flip ? 1 : 0; }
  if (o.limit != null) { if (t !== 'hinge') fail('BAD_ARG', `${full}: limit is for Hinge mates`); P.lim = o.limit ? 1 : 0; }
  if (o.slot != null) { if (t !== 'slot') fail('BAD_ARG', `${full}: slot is for Slot mates`); oneOf(full, 'opts.slot', o.slot, SLOTCON.map(x => x[0])); P.con = o.slot; }
}
// OK in the PropertyManager, then close the next one it opens, as Esc does after OK.
function commit(full) {
  matePreview();
  const P = S.mate, res = P.res;
  listen(() => mateOK());
  if (S.mate === P) { mateCancel(); fail('REFUSED', `${full}: ${said() || 'the mate was not made'}`); }
  const note = said();
  mateCancel();
  return { res, note };
}
const OPTS = [
  { name: 'opts.value', type: 'number', desc: 'The first value of the type (distance mm, angle °, ratio...), same as values[first key]' },
  { name: 'opts.values', type: 'object', desc: 'Values by key, see sim.mates.types() (dist, angle, off, ratio, dmin, dmax, amin, amax, hmin, hmax, sd, sp, ga, gb, pd, pitch)' },
  { name: 'opts.align', type: 'string', desc: "'aligned' or 'anti-aligned' (default: the one that turns the parts least, as SolidWorks)" },
  { name: 'opts.flip', type: 'boolean', desc: 'Distance: Flip dimension (the other side of the face)' },
  { name: 'opts.limit', type: 'boolean', desc: 'Hinge: use the angle limits hmin..hmax' },
  { name: 'opts.slot', type: 'string', desc: "Slot: 'free', 'center', 'dist' (values.sd mm) or 'pct' (values.sp %)" },
];
M('add', {
  summary: 'Make a mate, as the Mate PropertyManager does: the refs fill its selection boxes in order (standard mates: two; advanced and mechanical: the slots of sim.mates.types()), then the type, values and alignment, then OK. The solver moves the parts (the first selection moves). In Layout a moving part that stands on the ground then moves with the other part (Properties › Moves with; sim.line.get(id).parent.mate is this mate, and sim.mates.remove frees it again). A mate the parts can not satisfy is still added and marked red (ok: false), as in SolidWorks; one that can not be made at all throws REFUSED with the reason. One Undo step.',
  params: [{ name: 'opts', type: 'object', required: true },
    { name: 'opts.type', type: 'string', required: true, desc: 'Mate type key: coin, para, perp, conc, dist, angle, lock, tan, profile, sym, width, coupler, limdist, limang, hinge, slot, gear, rack, screw' },
    { name: 'opts.refs', type: 'object[]', required: true, desc: "Selections: refs from sim.mates.features(), or { item, face: 'top' | 'bottom' }" }, ...OPTS],
  returns: '{ id, ok, ..., note } (the mate as sim.mates.get, and note: what the app said, or null)',
  example: "const a = sim.mates.features(box.id, { normal: [0, 0, -1], limit: 1 })[0].ref;\nconst b = sim.mates.features(conv.id, { normal: [0, 0, 1], near: [0, 0, 800], limit: 1 })[0].ref;\nsim.mates.add({ type: 'coin', refs: [a, b] });",
}, o => {
  const full = 'sim.mates.add'; idle(full); busyMate(full);
  const t = o.type; if (!MATE[t]) fail('BAD_ARG', `${full}: unknown mate type ${t}. Types: ${Object.keys(MATE).join(', ')}`);
  if (MATE[t].na) fail('REFUSED', `${full}: ${MATE[t].d}`);
  const slots = isAdv(t) ? slotsOf(t) : slotsOf('coin');
  if (o.refs.length !== slots.length) fail('BAD_ARG', `${full}: ${MATE[t].l} takes ${slots.length} selections (${slots.map(s => s[1]).join(', ')}), got ${o.refs.length}`);
  const refs = o.refs.map((r, i) => toRef(full, r, i));
  listen(() => openMate());
  if (!S.mate) fail('REFUSED', `${full}: ${said() || 'the Mate PropertyManager did not open'}`);
  try {
    if (isAdv(t)) M_setType(t);
    refs.forEach((f, i) => {
      const k = slots[i][0];
      listen(() => mateClick(f));
      if (!S.mate[k]) fail('REFUSED', `${full}: selection ${i + 1} (${slots[i][1]}) was not taken: ${said() || 'it does not fit'}`);
    });
    if (S.mate.t !== t) {
      listen(() => M_setType(t));
      if (S.mate.t !== t) fail('REFUSED', `${full}: ${said() || `${MATE[t].l} does not fit these selections`}`);
    }
    setOptions(full, t, o);
  } catch (e) { if (S.mate) mateCancel(); throw e; }
  const id = S.mate.id, { note } = commit(full);
  const m = S.doc.mates.find(x => x.id === id);
  return { ...mateJSON(m), note: note || null };
});

M('update', {
  summary: 'Change the values, alignment or options of a mate, as Edit Feature on the mate does (the selections stay; to change them remove the mate and add another), or suppress / unsuppress it (Assembly and Library: a suppressed mate stays in the list and does nothing). One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Mate id' }, { name: 'patch', type: 'object', required: true }, ...OPTS.map(p => ({ ...p, name: p.name.replace(/^opts\./, 'patch.') })),
    { name: 'patch.suppressed', type: 'boolean', desc: 'Assembly and Library: suppress (true) or unsuppress (false)' }],
  returns: 'the mate, as sim.mates.get, with note (what the app said, or null)',
  example: "sim.mates.update(id, { value: 25 });\nif (sim.app.getMode() !== 'line') sim.mates.update(id, { suppressed: true }); // suppressed: Assembly and Library only (WRONG_MODE in Layout)",
}, (id, o) => {
  const full = 'sim.mates.update';
  if (o.suppressed != null && mode() === 'line') fail('WRONG_MODE', `${full}: patch.suppressed works in 'assembly' or 'library' mode (the line has no suppressed mates). Call sim.app.setMode('assembly') first.`);
  idle(full); busyMate(full);
  const m = needMate(full, id);
  const vals = Object.keys(o).some(k => k !== 'suppressed');
  let note = null;
  oneStep(() => {
    if (vals) {
      listen(() => openMate(null, id));
      if (!S.mate) fail('REFUSED', `${full}: ${said() || 'the mate could not be opened'}`);
      try { setOptions(full, m.t, o); } catch (e) { mateCancel(); throw e; }
      note = commit(full).note || null;
    }
    if (o.suppressed != null && !!needMate(full, id).sup !== o.suppressed) listen(() => toggleSupMate(id));
  });
  return { ...mateJSON(needMate(full, id)), note };
});

M('remove', {
  summary: 'Delete a mate. The parts stay where they are. A part that moved with the other part only because of this mate stops moving with it (its parent becomes null; Undo gives the mate and the attachment back). One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Mate id' }],
  returns: '{ removed: [id] }', example: 'sim.mates.remove(id)',
}, id => { const full = 'sim.mates.remove'; idle(full); busyMate(full); needMate(full, id); listen(() => delMate(id)); if (S.doc.mates.some(m => m.id === id)) fail('REFUSED', `${full}: ${said()}`); return { removed: [id] }; });

M('cancel', {
  summary: 'Close a Mate PropertyManager the user left open, without making its mate (Cancel, Esc).',
  params: [], returns: 'boolean: whether one was open', example: 'sim.mates.cancel()',
}, () => { if (!S.mate) return false; mateCancel(); return true; });

M('dof', {
  summary: "The constraint state of each component as the Assembly Tree marks it: 'fixed', 'full' (fully defined), 'under' (dof free degrees of freedom), 'over' (a mate can't hold) or 'suppressed'. In the Library environment each part also lists its free motions (the ones sim.library.addMotion can drive).",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.item', type: 'string', desc: 'Only this component' }],
  returns: '[{ id, name, state, dof, free?: [{ index, kind: "linear"|"rotary", axis, point, label }] }]',
  example: "sim.mates.dof().filter(d => d.state === 'under')",
}, (o = {}) => {
  if (o.item != null) need('sim.mates.dof', o.item);
  const D = defMap();
  return S.doc.items.filter(i => !i.spawned && (o.item == null || i.id === o.item)).map(it => {
    const r = { id: it.id, name: it.name, ...defOf(D, it) };
    const F = S.mode === 'design' && S.dof[it.id];
    if (F && F.free) r.free = F.free.map((f, index) => ({ index, kind: f.k === 'lin' ? 'linear' : 'rotary', axis: f.axis.map(x => round(x, 1e6)), point: f.pt.map(x => round(x)), label: f.label || '' }));
    return r;
  });
});

M('allowed', {
  summary: 'The standard mate types two features can take (as the PropertyManager offers them).',
  params: [{ name: 'a', type: 'object', required: true, desc: 'A feature: a ref from sim.mates.features() (or the whole entry), or { item, face: \'top\' | \'bottom\' }' }, { name: 'b', type: 'object', required: true, desc: 'The other feature, as a' }],
  returns: 'string[]', example: "sim.mates.allowed(refA, refB) // → ['coin', 'para', 'perp', 'dist', 'angle', 'lock']",
}, (a, b) => { const full = 'sim.mates.allowed', A = toRef(full, a, 0), B = toRef(full, b, 1); const ka = featWorld(world, A).k, kb = featWorld(world, B).k; return allowed(ka, kb, !!(A.ek && B.ek)); });
