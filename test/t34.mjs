// Assembly round 4 core on Node: a rigid sub-assembly whose anchor is deleted keeps its components where
// they are (rebaseLocks, fixSubs, remapSubs), deleting components prunes empty sub-assemblies, Explode Steps
// and Positions (pruneGone), positions keep the coupling mates' references, and the mechanism's DOF.
import { applyPosition, fixPositions, pruneGone, savePosition } from '../src/document/asm-extra.js';
import { activeMates, dofSum, fixSubs, poseM, rebaseLocks, remapSubs, takeLocks } from '../src/mates/sub.js';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const it = (id, pos, rot, o = {}) => ({ id, type: 'cad', name: id, src: 'k', body: 0, pos, rot, ...o });
const near = (a, b, e = 1e-9) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < e);
const mk = () => {
  const items = [it('A', [10, 0, 0], [0, 0, 30], { sub: 'S' }), it('B', [40, 5, 0], [0, 0, 75], { sub: 'S' }), it('C', [20, 30, 7], [10, 0, -20], { sub: 'S' }), it('P', [0, 0, 0], [0, 0, 0])];
  const s = { id: 'S', name: 'gearbox', flex: 0, locks: {} };
  takeLocks({ items }, s);
  return { items, s };
};
// the pose of C relative to B, as the locks must keep it
const relBC = items => poseM(items.find(i => i.id === 'B')).invert().multiply(poseM(items.find(i => i.id === 'C'))).toArray();

// ---- the anchor deleted
{
  const { items, s } = mk(), want = relBC(items);
  ok(s.anchor === 'A' && Object.keys(s.locks).sort().join() === 'B,C', 'the rigid sub-assembly is held to its first component, A');
  const left = items.filter(i => i.id !== 'A'); delete s.locks.A;
  rebaseLocks({ items: left }, s);
  ok(s.anchor === 'B' && !s.locks.B && near(s.locks.C, want, 1e-9), 'A deleted: B is the anchor and C is held to B where the old locks had it');
  const L = activeMates({ items: left, mates: [], subs: [s] }).filter(m => m.virt);
  ok(L.length === 1 && L[0].a.id === 'C' && L[0].b.id === 'B' && near(L[0].rel, want, 1e-9), 'the solver gets one lock: C on B');
}
// ---- a file whose anchor is missing (written before the fix)
{
  const { items, s } = mk(), want = relBC(items);
  const left = items.filter(i => i.id !== 'A').map(i => ({ ...i }));
  const out = fixSubs([JSON.parse(JSON.stringify(s))], left);
  ok(out.length === 1 && out[0].anchor === 'B' && near(out[0].locks.C, want, 1e-9), 'fixSubs: the locks of a file whose anchor is gone are re-based on B, not read as relative to B');
  // C moved away in the file (the poses written after the jump): the locks still win, nothing is retaken from poses
  left.find(i => i.id === 'C').pos = [500, 0, 0];
  const out2 = fixSubs([JSON.parse(JSON.stringify(s))], left);
  ok(near(out2[0].locks.C, want, 1e-9), 'the re-based locks come from the locks, not from where the file has the parts');
  const fl = fixSubs([{ ...JSON.parse(JSON.stringify(s)), flex: 1 }], left.map(i => ({ ...i })));
  ok(fl.length === 1 && !fl[0].anchor, 'a flexible one only loses the missing anchor');
  const kept = fixSubs([JSON.parse(JSON.stringify(s))], items.map(i => ({ ...i })));
  ok(kept[0].anchor === 'A' && near(kept[0].locks.B, s.locks.B), 'with its anchor there, a sub-assembly is read as it is');
}
// ---- copies without the anchor (a library entry or a file put into an assembly)
{
  const { items, s } = mk(), want = relBC(items);
  const ids = new Map([['B', 'b2'], ['C', 'c2']]), copies = items.filter(i => ids.has(i.id)).map(i => ({ ...i, id: ids.get(i.id) }));
  const out = remapSubs({ subs: [] }, [s], ids, copies);
  ok(out.length === 1 && out[0].anchor === 'b2' && near(out[0].locks.c2, want, 1e-9) && copies.every(c => c.sub === out[0].id), 'remapSubs: copies of B and C only are held to the copy of B as before');
}
// ---- deleting components prunes what refers to them
{
  const { items, s } = mk();
  const doc = { items, subs: [s, { id: 'T', name: 'G', flex: 0, locks: {} }], mates: [], explode: { steps: [{ id: 'x1', ids: ['A', 'P'], dir: [0, 0, 1], dist: 10 }, { id: 'x2', ids: ['A'], dir: [1, 0, 0], dist: 5 }] }, positions: [{ id: 'p1', name: 'Home', poses: { A: [0, 0, 0, 0, 0, 0], P: [0, 0, 0, 0, 0, 0] } }, { id: 'p2', name: 'Only A', poses: { A: [1, 0, 0, 0, 0, 0] } }] };
  doc.items.push(it('Q', [0, 0, 0], [0, 0, 0], { sub: 'T' }));
  const want = relBC(items);
  let gone = doc.items.filter(i => i.id === 'A' || i.id === 'Q'); const g = new Set(gone.map(i => i.id));
  doc.items = doc.items.filter(i => !g.has(i.id));
  pruneGone(doc, g, gone);
  ok(doc.subs.length === 1 && doc.subs[0].id === 'S' && doc.subs[0].anchor === 'B' && near(doc.subs[0].locks.C, want, 1e-9), 'A and Q deleted: the empty sub-assembly T goes, S is held to B');
  ok(doc.explode.steps.length === 1 && doc.explode.steps[0].ids.join() === 'P', 'Explode Steps: A is no longer listed, a step that only moved A goes');
  ok(doc.positions.length === 1 && Object.keys(doc.positions[0].poses).join() === 'P', 'Positions: A is no longer listed, a position of A only goes');
  gone = doc.items.filter(i => i.sub === 'S'); doc.items = doc.items.filter(i => i.sub !== 'S');
  pruneGone(doc, new Set(gone.map(i => i.id)), gone);
  ok(!doc.subs, 'the last components of S deleted: no sub-assembly left');
}
// ---- positions keep the references of Gear, Rack and Screw mates
{
  const doc = { items: [it('G1', [0, 0, 0], [0, 0, 0]), it('G2', [80, 0, 0], [0, 0, 0])], mates: [{ id: 'mg', t: 'gear', ref: [0, 0, 0, 1, 0, 0, 0, 1], rf: 2 }, { id: 'mh', t: 'hinge', lim: 1, ref: [0, 0, 0, 1] }] };
  const p = savePosition(doc, 'Zero');
  ok(p.refs && p.refs.mg && p.refs.mg.ref.join() === '0,0,0,1,0,0,0,1' && !p.refs.mh, 'a position keeps the Gear mate\'s reference (not the hinge\'s, whose limits are measured from it)');
  doc.mates[0].ref = [0, 0, 0.5, 0.866, 0, 0, -0.3, 0.95]; doc.items[0].rot = [0, 0, 600];
  const seen = [];
  applyPosition(doc, p.id, m => seen.push(m.id));
  ok(doc.mates[0].ref.join() === '0,0,0,1,0,0,0,1' && doc.items[0].rot[2] === 0 && !seen.length, 'going back to it puts the reference back with the poses');
  doc.mates.push({ id: 'mr', t: 'rack', ref: [3, 0, 0, 0, 1] });
  applyPosition(doc, p.id, m => seen.push(m.id));
  ok(seen.join() === 'mr', 'a coupling mate made since is referenced where the position puts the parts');
  const fp = fixPositions([{ ...p, refs: { ...p.refs, bad: { ref: [1, 'x'] }, odd: 3 } }], doc.items);
  ok(fp[0].refs && Object.keys(fp[0].refs).join() === 'mg', 'fixPositions keeps whole references only');
}
// ---- the mechanism's DOF
{
  const doc = { items: [it('a', [0, 0, 0], [0, 0, 0]), it('b', [0, 0, 0], [0, 0, 0], { sup: 1 })] };
  const dof = { a: { n: 1 }, b: { n: 6 } };
  ok(dofSum(doc, dof) === 1, 'without the mechanism count: the sum over the active components');
  Object.defineProperty(dof, 'mech', { value: 1, enumerable: false });
  dof.c = { n: 1 }; doc.items.push(it('c', [0, 0, 0], [0, 0, 0]));
  ok(dofSum(doc, dof) === 1, 'with it (dofAll gives it): the mechanism\'s DOF, not one per part');
}
