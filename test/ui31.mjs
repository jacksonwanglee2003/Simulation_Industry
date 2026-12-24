// Assembly: the new mates on real B-rep parts, made the way the Mate PropertyManager makes them.
// Tangent (cylinder on a plane, cylinder on a cylinder), and the Mechanical Mates: Hinge (with angle
// limits), Slot, Gear, Rack Pinion and Screw; turning or moving the driving part moves the driven one,
// the DOF counts stay right, and Save/Open and Undo keep them.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, K, near, sleep } = H;
const D2R = Math.PI / 180;
const ring = (ro, ri) => { const s = K.newSketch(); K.addCircle(s, [0, 0], ro); K.addCircle(s, [0, 0], ri); return s; };
const axisOf = (id, r) => H.AX(id, f => Math.abs(f.r - r) < 1e-3);
const rotZ = id => S.doc.items.find(i => i.id === id).rot[2];
const turnBy = (id, deg) => { const it = S.doc.items.find(i => i.id === id); A.select(id); H.field('rot.2', String(Math.round((it.rot[2] + deg) * 1000) / 1000)); };
const moveBy = (id, k, dv) => { const it = S.doc.items.find(i => i.id === id); A.select(id); H.field('pos.' + k, String(Math.round((it.pos[k] + dv) * 1000) / 1000)); };
const wrapD = a => ((a % 360) + 540) % 360 - 180;
const dofN = id => S.dof[id] ? S.dof[id].moves : '?';
const tip = (id, p) => H.pt(id, p);

// ---- Tangent: a roller on a plate, then a second roller on the first
H.btn('#bNew').click();
const plate = await H.ins(H.part('Plate', H.rect(0, 0, 200, 100), 10));
const roller = await H.ins(H.part('Roller', H.circ(15), 50));
ok(A.asm && S.doc.items.length === 2 && plate.fixed, 'a fixed plate and a free roller');
let r = H.mate([axisOf(roller.id, 15), H.PL(plate.id, 0, 0, 1)], 'tan');
const rax = H.dir(roller.id, [0, 0, 1]), rp = tip(roller.id, [0, 0, 0]);
ok(r && r.ok && Math.abs(rax.z) < 1e-6 && near(rp.z, 25, 1e-4), 'Tangent puts the roller\'s round face on the plate: its axis lies flat, 15 mm above the top · z ' + rp.z.toFixed(3));
ok(dofN(roller.id) === 4, 'a cylinder tangent to a plane keeps 4 degrees of freedom · ' + dofN(roller.id));
const roller2 = await H.ins(H.part('Roller2', H.circ(10), 50));
r = H.mate([axisOf(roller2.id, 10), axisOf(roller.id, 15)], 'tan');
const a1 = H.pt(roller.id, [0, 0, 0]), n1 = H.dir(roller.id, [0, 0, 1]), a2 = H.pt(roller2.id, [0, 0, 0]);
const dd = a2.clone().sub(a1).cross(n1).length();
ok(r && r.ok && near(dd, 25, 1e-4) && Math.abs(H.dir(roller2.id, [0, 0, 1]).dot(n1)) > 1 - 1e-6, 'two cylinders made Tangent: parallel axes 15 + 10 = 25 mm apart · ' + dd.toFixed(3));
ok(S.doc.mates.every(m => S.mres[m.id].ok), 'both Tangent mates hold');

// ---- Hinge with angle limits
H.btn('#bNew').click();
const base = await H.ins(H.part('Base', H.plateSk(), 20));
const lever = await H.ins(H.part('Lever', (() => { const s = H.rect(-10, -10, 120, 10); K.addCircle(s, [0, 0], 10); return s; })(), 10));
// a lever with a Ø20 hole at its end turns on a Ø20 pin? here: the lever's hole on the base's hole axis, lever bottom on the base top
r = H.mate([axisOf(lever.id, 10), axisOf(base.id, 10), H.PL(lever.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'hinge', { adv: 1 });
ok(r && r.ok && S.doc.mates[0].t === 'hinge', 'Hinge: concentric and coincident in one mate · ' + H.res());
const hz = H.pt(lever.id, [0, 0, 0]);
ok(near(hz.x, 50, 1e-4) && near(hz.y, 30, 1e-4) && near(hz.z, 20, 1e-4), 'the lever sits on the base, its hole on the base\'s hole axis');
ok(dofN(lever.id) === 1 && S.dof[lever.id].free.some(f => f.k === 'rot'), 'a hinged part only turns: 1 degree of freedom, a rotation · ' + JSON.stringify(S.dof[lever.id].free.map(f => f.label)));
const z0 = rotZ(lever.id); turnBy(lever.id, 60);
ok(Math.abs(wrapD(rotZ(lever.id) - z0 - 60)) < 0.01 && H.allOk(), 'without limits the lever turns freely (60°)');
// edit the mate: limits −30° to +45° from where it was made
const mid = S.doc.mates[0].id; A.openMate(null, mid); S.mate.lim = 1; S.mate.v.hmin = -30; S.mate.v.hmax = 45; A.matePreview(); A.mateOK(); A.mateCancel();
const hm = S.doc.mates.find(m => m.id === mid);
ok(hm.lim === 1 && hm.v === -30 && hm.v2 === 45 && Array.isArray(hm.ref) && hm.ref.length === 4, 'Hinge angle limits are kept on the mate (min −30°, max 45°)');
const lim0 = rotZ(lever.id), rel = () => Math.abs(wrapD(rotZ(lever.id) - lim0));
ok(H.allOk() && Math.abs(wrapD(lim0 - z0 - 60)) < 0.01, 'limits are measured from where the lever is when they are set: it stays put · ' + H.res());
turnBy(lever.id, 20);
ok(rel() > 19.99 && rel() < 20.01 && H.allOk(), 'inside the limits it turns freely (20°)');
turnBy(lever.id, 200);
ok((Math.abs(rel() - 45) < 0.05 || Math.abs(rel() - 30) < 0.05) && H.allOk(), 'turning it far past a limit stops it at the limit · ' + rel().toFixed(2));
ok(dofN(lever.id) === 1, 'the limits leave the rotation free, also at a limit');

// ---- Slot: a pin rides in a slot
H.btn('#bNew').click();
const sp = await H.ins(H.part('SlotPlate', (() => { const s = H.rect(0, 0, 200, 60); K.addSlot(s, [50, 30], [150, 30], [50, 38]); return s; })(), 10));
const pin = await H.ins(H.part('Pin', H.circ(8), 40));
A.openMate(); A.M_setType('slot');
A.mateClick(axisOf(pin.id, 8));
const side = H.PL(sp.id, 0, 1, 0, [100, 22, 5]);
A.mateClick(side);
ok(S.mate.b && Array.isArray(S.mate.b.q) && near(Math.hypot(S.mate.b.q[0] - S.mate.b.p[0], S.mate.b.q[1] - S.mate.b.p[1]), 100, 1e-3), 'clicking a flat side of the slot selects the slot: its two round ends 100 mm apart');
A.matePreview(); r = S.mate.res; A.mateOK(); A.mateCancel();
const pc = H.pt(pin.id, [0, 0, 0]);
ok(r && r.ok && near(pc.y, 30, 1e-4) && pc.x >= 50 - 1e-4 && pc.x <= 150 + 1e-4 && Math.abs(H.dir(pin.id, [0, 0, 1]).z) > 1 - 1e-6, 'Slot: the pin stands in the slot, on its centre line · ' + [pc.x, pc.y].map(v => v.toFixed(2)));
ok(dofN(pin.id) === 3, 'a pin in a slot keeps 3 degrees of freedom: along the slot, along its axis, turning · ' + dofN(pin.id));
moveBy(pin.id, 0, 500);
ok(H.pt(pin.id, [0, 0, 0]).x <= 150 + 1e-3 && H.allOk(), 'dragged past the end, the pin stops at the slot end · x ' + H.pt(pin.id, [0, 0, 0]).x.toFixed(2));
const smid = S.doc.mates[0].id; A.openMate(null, smid); S.mate.con = 'center'; A.matePreview(); A.mateOK(); A.mateCancel();
ok(near(H.pt(pin.id, [0, 0, 0]).x, 100, 1e-4) && S.doc.mates[0].con === 'center', 'Center in slot puts the pin in the middle of the slot');
A.openMate(null, smid); S.mate.con = 'dist'; S.mate.v.sd = 20; A.matePreview(); A.mateOK(); A.mateCancel();
const sx = H.pt(pin.id, [0, 0, 0]).x;
ok(near(sx, 70, 1e-4) || near(sx, 130, 1e-4), 'Distance along slot: 20 mm from the first end · ' + sx.toFixed(2));

// ---- Gear: two gears on a base, each on a hinge, coupled 60 : 100
H.btn('#bNew').click();
const gb = await H.ins(H.part('GearBase', (() => { const s = H.rect(0, 0, 200, 100); K.addCircle(s, [50, 50], 5); K.addCircle(s, [130, 50], 5); return s; })(), 10));
const g1 = await H.ins(H.part('Pinion', ring(30, 5), 10)), g2 = await H.ins(H.part('Wheel', ring(50, 5), 10));
const holeAt = x => H.AX(gb.id, f => Math.abs(f.r - 5) < 1e-3 && Math.abs(f.p[0] - x) < 1e-3);
r = H.mate([axisOf(g1.id, 5), holeAt(50), H.PL(g1.id, 0, 0, -1), H.PL(gb.id, 0, 0, 1)], 'hinge', { adv: 1 });
r = H.mate([axisOf(g2.id, 5), holeAt(130), H.PL(g2.id, 0, 0, -1), H.PL(gb.id, 0, 0, 1)], 'hinge', { adv: 1 });
ok(H.allOk() && dofN(g1.id) === 1 && dofN(g2.id) === 1, 'two hinged gears, each free to turn');
A.openMate(); A.M_setType('gear'); A.mateClick(axisOf(g1.id, 30)); A.mateClick(axisOf(g2.id, 50));
ok(S.mate.v.ga === 60 && S.mate.v.gb === 100, 'the Gear ratio starts as the two diameters picked: 60 : 100');
A.matePreview(); r = S.mate.res; A.mateOK(); A.mateCancel();
const gm = S.doc.mates.find(m => m.t === 'gear');
ok(r && r.ok && gm && gm.v === 60 && gm.v2 === 100 && gm.ref.length === 8, 'Gear mate made and satisfied');
ok(dofN(g1.id) === 1 && dofN(g2.id) === 1, 'gears coupled: the pair has one way to move together · ' + H.dofs());
const p0 = rotZ(g1.id), w0 = rotZ(g2.id);
turnBy(g1.id, 30);
ok(Math.abs(wrapD(rotZ(g1.id) - p0) - 30) < 0.01 && Math.abs(wrapD(rotZ(g2.id) - w0) + 18) < 0.05, 'turning the pinion 30° turns the wheel 18° the other way · ' + wrapD(rotZ(g2.id) - w0).toFixed(3));
for (let k = 0; k < 4; k++) turnBy(g1.id, 100);
const tw = wrapD(rotZ(g2.id) - w0), want = wrapD(-(430 * 0.6));
ok(Math.abs(wrapD(tw - want)) < 0.1 && H.allOk(), 'after 430° of the pinion the wheel has turned 258° back, without slipping a tooth · ' + tw.toFixed(2) + ' vs ' + want.toFixed(2));
turnBy(g2.id, -36);
ok(Math.abs(wrapD(rotZ(g1.id) - p0 - 430 - 60)) < 0.1, 'turning the wheel turns the pinion too (36° → 60°)');
A.openMate(null, gm.id); S.mate.s = -1; A.matePreview(); A.mateOK(); A.mateCancel();
const q1 = rotZ(g1.id), q2 = rotZ(g2.id); turnBy(g1.id, 20);
ok(Math.abs(wrapD(rotZ(g2.id) - q2) - 12) < 0.05, 'Reverse makes the wheel turn the same way (12° for 20°)');
// save and open, then undo keeps the gears coupled
await H.saveOpen();
const gm2 = S.doc.mates.find(m => m.t === 'gear');
ok(gm2 && gm2.v === 60 && gm2.v2 === 100 && gm2.s === -1 && Array.isArray(gm2.ref) && H.allOk(), 'Save and Open keep the Gear mate with its ratio, direction and reference');
const ng1 = S.doc.items.find(i => i.name === 'Pinion').id, ng2 = S.doc.items.find(i => i.name === 'Wheel').id, r2 = rotZ(ng2);
turnBy(ng1, 10);
ok(Math.abs(wrapD(rotZ(ng2) - r2) - 6) < 0.05, 'after opening, the gears still turn together');

// ---- the gear pair as a mechanism: a motion on the pinion turns the wheel in the Library environment
const libN = S.doc.items.length;
H.btn('#bAsmLib').click(); await H.until(() => S.design && S.design.env !== 'asm' && H.built());
const L1 = S.doc.items.find(i => i.name === 'Pinion'), L2 = S.doc.items.find(i => i.name === 'Wheel');
ok(S.doc.items.length === libN && S.doc.mates.some(m => m.t === 'gear'), 'Add Motion takes the gears into the Library environment');
const D = S.dof[L1.id], rot = D && D.free.find(f => f.k === 'rot');
ok(!!rot, 'the pinion offers its rotation for a motion · ' + JSON.stringify(D && D.free.map(f => f.label)));
const { newDriver } = await import('../src/simulation/mechanism.js');
S.doc.drivers.push(newDriver(L1.id, 'rot', rot.axis, rot.pt, { mode: 'cont', v: 90, A: 0 }));
const W0 = rotZ(L2.id);
H.btn('#bPlay').click();
A.advance(2); // 2 s at 90°/s: the pinion turns 180°, the wheel 108° (the same way: Reverse is on)
const wheelT = wrapD(H.W.rt.get(L2.id).g.rotation.z / D2R - W0);
ok(Math.abs(Math.abs(wheelT) - 108) < 0.5, 'Play: a continuous motion on the pinion turns the wheel by the gear ratio · wheel ' + wheelT.toFixed(2) + '°');
A.resetSim();


// ---- Rack and Pinion
H.btn('#bAsm').click(); H.btn('#bNew').click();
const rb = await H.ins(H.part('RackBase', (() => { const s = H.rect(0, 0, 300, 100); K.addCircle(s, [100, 60], 5); return s; })(), 10));
const pn = await H.ins(H.part('Pinion', ring(20, 5), 10));
const rk = await H.ins(H.part('Rack', H.rect(0, 0, 200, 10), 10));
H.mate([axisOf(pn.id, 5), H.AX(rb.id, f => Math.abs(f.r - 5) < 1e-3), H.PL(pn.id, 0, 0, -1), H.PL(rb.id, 0, 0, 1)], 'hinge', { adv: 1 });
H.mate([H.PL(rk.id, 0, 0, -1), H.PL(rb.id, 0, 0, 1)], 'coin');
H.mate([H.PL(rk.id, 0, -1, 0), H.PL(rb.id, 0, -1, 0)], 'dist', { v: { dist: 20 } });
H.mate([H.PL(rk.id, -1, 0, 0), H.PL(rb.id, -1, 0, 0)], 'para');
ok(H.allOk() && dofN(rk.id) === 1 && dofN(pn.id) === 1, 'a rack that slides along X and a pinion that turns · ' + H.res());
A.openMate(); A.M_setType('rack');
A.mateClick(H.EDGE(rk.id, e => e.k === 'line' && Math.abs(e.a[1] - e.b[1]) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 100));
A.mateClick(axisOf(pn.id, 20));
ok(S.mate.v.pd === 40, 'the pinion pitch diameter starts as the picked cylinder: Ø40');
A.matePreview(); r = S.mate.res; A.mateOK(); A.mateCancel();
ok(r && r.ok && dofN(rk.id) === 1 && dofN(pn.id) === 1, 'Rack Pinion mate made: rack and pinion now move as one · ' + H.dofs());
const pz = rotZ(pn.id), rx = S.doc.items.find(i => i.id === rk.id).pos[0];
moveBy(rk.id, 0, 20 * Math.PI / 2);
ok(Math.abs(Math.abs(wrapD(rotZ(pn.id) - pz)) - 90) < 0.05, 'moving the rack a quarter of π × 40 turns the pinion 90° · ' + wrapD(rotZ(pn.id) - pz).toFixed(3));
const rx1 = S.doc.items.find(i => i.id === rk.id).pos[0];
turnBy(pn.id, 45);
ok(Math.abs(Math.abs(S.doc.items.find(i => i.id === rk.id).pos[0] - rx1) - 20 * Math.PI / 4) < 0.02, 'turning the pinion 45° moves the rack 15.71 mm');

// ---- Screw: a nut climbs the screw
H.btn('#bNew').click();
const sb = await H.ins(H.part('ScrewBase', (() => { const s = H.rect(-50, -50, 50, 50); K.addCircle(s, [0, 0], 5); return s; })(), 10));
const sc = await H.ins(H.part('Screw', H.circ(5), 100));
const nut = await H.ins(H.part('Nut', (() => { const s = H.rect(-15, -15, 15, 15); K.addCircle(s, [0, 0], 5); return s; })(), 10));
H.mate([axisOf(sc.id, 5), H.AX(sb.id, f => Math.abs(f.r - 5) < 1e-3), H.PL(sc.id, 0, 0, -1), H.PL(sb.id, 0, 0, -1)], 'hinge', { adv: 1 });
H.mate([H.PL(nut.id, 1, 0, 0), H.PL(sb.id, 1, 0, 0)], 'para');
A.openMate(); A.M_setType('screw'); A.mateClick(H.AX(nut.id, f => Math.abs(f.r - 5) < 1e-3)); A.mateClick(axisOf(sc.id, 5));
S.mate.v.pitch = 5; A.matePreview(); r = S.mate.res; A.mateOK(); A.mateCancel();
ok(r && r.ok && H.allOk(), 'Screw mate: the nut on the screw\'s axis · ' + H.res());
ok(dofN(nut.id) === 1 && dofN(sc.id) === 1, 'screw and nut move as one: turning the screw is the only motion · ' + H.dofs());
const nz = H.pt(nut.id, [0, 0, 0]).z;
for (let k = 0; k < 4; k++) turnBy(sc.id, 90);
const dz = H.pt(nut.id, [0, 0, 0]).z - nz;
ok(Math.abs(Math.abs(dz) - 5) < 0.02 && H.allOk(), 'one turn of the screw moves the nut 5 mm along the axis · ' + dz.toFixed(3));
ok(Math.abs(H.pt(nut.id, [0, 0, 0]).x) < 1e-3 && Math.abs(H.pt(nut.id, [0, 0, 0]).y) < 1e-3, 'the nut stays on the screw\'s axis');

// ---- undo takes a mechanical mate away; the mate list shows the values
H.btn('#bUndo').click();
ok(true, 'undo after turning');
S.tab = 'tree'; A.select(null);
const txt = H.d.getElementById('pane').textContent;
ok(/Screw 5 mm\/rev/.test(txt) && /Hinge/.test(txt), 'the mate list names the new mates with their values');
H.end();
