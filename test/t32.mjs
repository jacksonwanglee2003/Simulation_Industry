// Assembly round 3 core on Node: sub-assembly instance numbers (gearbox<1>, gearbox<2>), the helpers the
// Library uses (remapSubs for copied components with their own sub-assemblies, activeItems and dofSum that
// leave suppressed components out), files whose rigid locks would not hold, rigid placements; the CAD
// operations: a STEP's top-level sub-assemblies as groups, Export STEP grouping by sub-assembly id and
// round-tripping, the opposite-hand body of Mirror Components.
import * as THREE from 'three';
import { kernel } from './lib/kernel.mjs';
import { gearbox } from './lib/step-fixtures.mjs';
import { makeOps } from '../src/cad/ops.js';
import { activeItems, activeMates, dofSum, fixSubs, isRigidM, locksHold, nextInst, poseM, remapSubs, subInst, subLabel, takeLocks } from '../src/mates/sub.js';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const k = await kernel(), O = makeOps(k), GB = await gearbox(k);
const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const it = (id, x, sub, o = {}) => ({ id, type: 'cad', name: id, pos: [x, 0, 0], rot: [0, 0, 30], src: 'k', body: 0, ...(sub ? { sub } : {}), ...o });

// ---- instance numbers
let doc = { items: [it('a', 0, 's1'), it('b', 10, 's2'), it('c', 20, 's3')], subs: [{ id: 's1', name: 'gearbox', inst: 2 }, { id: 's2', name: 'gearbox' }, { id: 's3', name: 'motor' }] };
ok(subLabel(doc, doc.subs[0]) === 'gearbox<2>' && subLabel(doc, doc.subs[1]) === 'gearbox<1>' && subLabel(doc, doc.subs[2]) === 'motor<1>', 'labels: a kept instance number stays, one without takes the first free number · ' + doc.subs.map(s => subLabel(doc, s)).join(', '));
ok(nextInst(doc, 'gearbox') === 3 && nextInst(doc, 'motor') === 2 && nextInst(doc, 'new') === 1, 'the next copy of gearbox is <3>, of motor <2>, a new name <1>');
ok(subInst(doc, null) === 1 && subLabel(doc, null) === 'Sub-assembly', 'no sub-assembly: a plain label');

// ---- rigid placements and locks that hold
const I16 = new THREE.Matrix4().toArray(), R16 = new THREE.Matrix4().makeRotationZ(0.7).setPosition(5, 6, 7).toArray();
ok(isRigidM(I16) && isRigidM(R16), 'a turn with a move is a rigid placement');
ok(!isRigidM(new THREE.Matrix4().makeScale(2, 1, 1).toArray()) && !isRigidM(new THREE.Matrix4().makeScale(-1, 1, 1).toArray()) && !isRigidM([1, 2, 3]) && !isRigidM(new Array(16).fill(NaN)) && !isRigidM(null), 'a scale, a mirror, too short, NaN, nothing: not rigid');
const items = [it('p', 0), it('q', 50, 'g'), it('r', 80, 'g'), it('t', 120, 'g')];
const g = takeLocks({ items }, { id: 'g', name: 'G', flex: 0 });
ok(locksHold({ items }, g) && Object.keys(g.locks).length === 2 && g.anchor === 'q', 'takeLocks: the anchor q and a lock for r and t');
const bad = JSON.parse(JSON.stringify(g)); bad.locks.r = new Array(16).fill(NaN); delete bad.locks.t;
ok(!locksHold({ items }, bad), 'a NaN lock and a missing one do not hold');
const fixed = fixSubs([bad], items.map(i => ({ ...i })));
ok(fixed.length === 1 && locksHold({ items }, fixed[0]) && Object.keys(fixed[0].locks).sort().join() === 'r,t', 'fixSubs retakes the locks of a rigid sub-assembly that would not hold');
const flexBad = fixSubs([{ ...bad, flex: 1 }], items.map(i => ({ ...i })));
ok(flexBad[0].flex === 1, 'a flexible one is left as it is (it has no locks to hold)');
const keep = fixSubs([g], items.map(i => ({ ...i })));
ok(JSON.stringify(keep[0].locks) === JSON.stringify(g.locks), 'locks that hold are kept as they are');
const supA = items.map(i => i.id === 'q' ? { ...i, sup: 1 } : { ...i });
ok(locksHold({ items: supA }, g) && activeMates({ items: supA, mates: [], subs: [g] }).length === 1, 'its anchor suppressed: r and t still hold to each other through their locks');
ok(fixSubs([{ id: 'x', name: 'X', flex: 0, inst: 1 }, { id: 'y', name: 'X', flex: 0, inst: 1 }], [it('u', 0, 'x'), it('v', 0, 'y')]).map(s => s.inst).join() === '1,', 'two records that both claim instance 1: the second loses its number (it takes the next free one)');

// ---- remapSubs: copies of components with their own sub-assemblies (a library entry put in twice)
const src = { items: [it('A', 0), it('B', 10, 'S'), it('C', 30, 'S'), it('D', 40, 'Z')], subs: [takeLocks({ items: [it('B', 10, 'S'), it('C', 30, 'S')] }, { id: 'S', name: 'gearbox', flex: 0, inst: 1 }), { id: 'F', name: 'gone', flex: 1, locks: {} }] };
doc = { items: [it('x', 0, 'old')], subs: [{ id: 'old', name: 'gearbox', inst: 1, flex: 0, locks: {} }], mates: [] };
const copy = () => { const ids = new Map(src.items.map(i => [i.id, i.id + '_' + Math.random().toString(36).slice(2, 6)])); return { ids, items: src.items.map(i => ({ ...i, id: ids.get(i.id) })) }; };
const c1 = copy(), s1 = remapSubs(doc, src.subs, c1.ids, c1.items);
doc.items.push(...c1.items); doc.subs.push(...s1);
const c2 = copy(), s2 = remapSubs(doc, src.subs, c2.ids, c2.items);
doc.items.push(...c2.items); doc.subs.push(...s2);
ok(s1.length === 1 && s2.length === 1 && s1[0].id !== 'S' && s2[0].id !== s1[0].id, 'each copy gets a sub-assembly record of its own (the entry\'s empty one is left out)');
ok(subLabel(doc, s1[0]) === 'gearbox<2>' && subLabel(doc, s2[0]) === 'gearbox<3>', 'with the next instance numbers · ' + subLabel(doc, s1[0]) + ', ' + subLabel(doc, s2[0]));
ok(c1.items.filter(i => i.sub).map(i => i.name).join() === 'B,C' && c1.items.every(i => !i.sub || i.sub === s1[0].id) && !c1.items.find(i => i.name === 'D').sub, 'the copies point at their own record; one pointing at a record that is not there loses it');
ok(Object.keys(s1[0].locks).join() === c1.ids.get('C') && s1[0].anchor === c1.ids.get('B') && locksHold(doc, s1[0]) && locksHold(doc, s2[0]), 'locks and anchor keyed by the copies\' ids, and they hold');
const am = activeMates(doc).filter(m => m.virt);
ok(am.length === 2 && am.every(m => m.b.id === c1.ids.get('B') || m.b.id === c2.ids.get('B')), 'each copy is held as one body by its own Lock');
const nl = src.items.map(i => ({ ...i, id: c1.ids.get(i.id) })), noLock = remapSubs(doc, [{ id: 'S', name: 'gearbox', flex: 0, locks: {} }], c1.ids, nl);
ok(locksHold({ items: nl }, noLock[0]) && Object.keys(noLock[0].locks).length === 1 && nl.filter(i => i.sub === noLock[0].id).length === 2, 'a rigid record with no locks: they are taken where the copies stand');

// ---- activeItems, dofSum
const d2 = { items: [it('a', 0), it('b', 0, '', { sup: 1 }), it('c', 0)] }, dof = { a: { n: 0 }, b: { n: 6 }, c: { n: 3 } };
ok(activeItems(d2).map(i => i.id).join() === 'a,c' && dofSum(d2, dof) === 3, 'activeItems leaves the suppressed component out; dofSum: 3');

// ---- CAD: a STEP's top-level sub-assemblies, Export STEP by sub-assembly id
const gs = { kind: 'step', xcaf: 1, name: 'gearbox', text: GB }, B = O.srcBodies({ src: gs });
ok(B.inst.filter(i => i.grp != null).map(i => i.name + ':' + i.gname).sort().join() === 'Pinion:Gears,Wheel:Gears' && B.inst.filter(i => i.grp == null).length === 5, 'gearbox.step: Pinion and Wheel in the group Gears, five parts at the top');
const two = B.inst.map(i => ({ src: 'g', body: i.body, m: i.m, name: i.name, ...(i.grp != null ? { grp: 'sA', gname: 'Gears', ginst: 'Gears<1>' } : {}) }))
  .concat(B.inst.filter(i => i.grp != null).map(i => ({ src: 'g', body: i.body, m: i.m.map((v, j) => j === 3 ? v + 300 : v), name: i.name + ' 2', grp: 'sB', gname: 'Gears', ginst: 'Gears<2>' })));
const out = O.asmStep({ title: 'Two', parts: two, srcs: { g: gs } }), B2 = O.srcBodies({ src: { kind: 'step', xcaf: 1, name: 'two', text: out.text } });
const grp = new Map(); for (const i of B2.inst) if (i.grp != null) grp.set(i.grp, (grp.get(i.grp) || []).concat(i.name));
ok(out.count === 9 && grp.size === 2 && [...grp.values()].map(v => v.sort().join()).sort().join(' | ') === 'Pinion 2,Wheel 2 | Pinion,Wheel' && B2.inst.filter(i => i.grp != null).every(i => i.gname === 'Gears'), 'two sub-assemblies named Gears are written as two nested assemblies and read back as two groups named Gears · ' + [...grp.values()].map(v => v.join('+')).join(' | '));
const pos = b => b.inst.map(i => i.name + ':' + [3, 7, 11].map(j => Math.round(i.m[j] * 1000) / 1000).join()).sort().join(' ');
ok(pos(B2) === pos({ inst: two }), 'every part read back where it was written');
// a file whose root only wraps one assembly is looked through
const wrap = (() => { const X = k.createXCAFDocument(); try { X.setLengthUnit('mm'); const inner = X.addShape(k.makeCompound([k.makeBox(10, 10, 10), k.located(k.makeBox(5, 5, 5), T(20, 0, 0))]), { assembly: true, name: 'Inner' }); const root = X.addShape(k.makeCompound([]), { assembly: true, name: 'Wrapper' }); X.addReference(root, inner, { matrix: T(0, 0, 0) }); return X.exportSTEP(); } finally { X.close(); k.releaseAll(); } })();
const BW = O.srcBodies({ src: { kind: 'step', xcaf: 1, name: 'w', text: wrap } });
ok(BW.inst.length === 2 && BW.inst.every(i => i.grp == null), 'a root that only wraps one assembly: its parts are at the top, no group');

// ---- the opposite-hand body
const L = (() => { const a = k.makeBox(40, 20, 10), b = k.translate(k.makeBox(10, 10, 10), 0, 0, 10), t = k.exportStep(k.fuse(a, b)); k.releaseAll(); return t; })();
const mb = O.mirrorBody({ src: { kind: 'step', name: 'L', text: L }, body: 0, p: [20, 10, 10], n: [0, 1, 0] });
const MB = O.srcBodies({ src: { kind: 'step', name: 'L mirrored', text: mb.text } });
ok(Math.abs(mb.volume - (40 * 20 * 10 + 1000)) < 1e-3 && MB.bodies.length === 1 && MB.bodies[0].bbox[0].map(Math.round).join() === '0,0,0' && MB.bodies[0].bbox[1].map(Math.round).join() === '40,20,20', 'mirrorBody: the L-block mirrored about its centre plane y = 10 keeps its volume and box');
ok(MB.bodies[0].mesh.faces.some(f => f.k === 'plane' && f.n[2] > 0.99 && Math.abs(f.p[2] - 20) < 1e-6 && Math.abs(f.p[1] - 15) < 1e-6), 'and its boss is now at y 10…20 (it was at y 0…10)');
let threw = ''; try { O.mirrorBody({ src: { kind: 'step', name: 'L', text: L }, body: 3 }); } catch (e) { threw = e.message; }
ok(/body/.test(threw), 'a body the source does not have: an error · ' + threw);
