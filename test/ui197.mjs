// Agent C (tester), round 9: the Properties panel, Moves with, library clicks, Undo / Redo and save / open of drive
// chains (spec sections 1, 5, 8).
// - Kind switches in Properties (motor ac ↔ step, gearbox pl → worm → bevel → helical, PLC, IPC) show the kind's fields
//   only and keep the others' values; Drive 'motor' hides v / w and shows drum / lead / itab.
// - Calc rows of section 8 (equipment, motor AC / stepper / servo, gearbox, PLC, IPC) with ⚠ warnings and chain
//   messages; the existing rows use the effective speed.
// - Moves with a motor snaps (one Undo step restores both poses), toasts; a library click with a motor selected snaps.
// - Removing a motor mid-chain, a gearbox before the motor, servo built-in + external gearbox, ratio edits then run.
// - Save / open of a chain keeps tree, poses and speeds; Undo / Redo.
// - Re-seat after edits that change a part's size (ratio → stages, motor power → frame, kind) or the drive point.
import * as THREE from 'three';
import { simPage } from './lib/sim-page.mjs';
import * as G from '../src/equipment/drive-geo.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const J = x => JSON.stringify(x), D2R = Math.PI / 180;
const near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const toasts = []; new w.MutationObserver(() => { const t = d.getElementById('toast'); if (t && t.textContent) toasts.push(t.textContent); }).observe(d.getElementById('toast'), { childList: true, characterData: true, subtree: true });
const select = async id => { S.tab = 'prop'; sim.app.select(id); await P.sleep(20); };
const fields = () => $$('#pane [data-k^="p."]').map(e => e.dataset.k.slice(2));
const setF = async (k, v) => { const el = $(`#pane [data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20); return true; };
const rows = () => $$('#pane .calc > div').filter(r => r.children.length >= 2).map(r => [r.children[0].textContent, r.children[1].textContent]);
const row = (label, rs = rows()) => (rs.find(r => r[0] === label) || [])[1];
const item = id => S.doc.items.find(i => i.id === id);
const portW = (id, q) => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return g.matrixWorld.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...q.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...q.rot.map(a => a * D2R), 'ZYX')), new THREE.Vector3(1, 1, 1))); };
const pos = m => new THREE.Vector3().setFromMatrixPosition(m), xax = m => new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
const same = (a, b) => pos(a).distanceTo(pos(b)) < 1e-3 && xax(a).dot(xax(b)) > 0.999999;
const gap = (a, b) => pos(a).distanceTo(pos(b)).toFixed(3);
const atDrive = (part, E) => same(portW(part, G.ports(item(part)).out), portW(E, G.drivePoint(item(E))));
const inOnOut = (child, parent) => same(portW(child, G.ports(item(child)).in), portW(parent, G.ports(item(parent)).out));
const worldOf = id => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return g.matrixWorld.elements.map(v => Math.round(v * 1000) / 1000); };

// ======== kind switches and Drive in Properties
{
  sim.app.new({ title: 'r9 props' });
  const m = sim.line.add({ preset: 'acm075', pos: [0, 0, 0] });
  await select(m.id);
  const fAc = fields();
  ok(J(fAc) === J(['kind', 'P', 'poles', 'mnt', 'hz', 'vfd']), 'AC motor: Motor type, Rated power, Poles, Mounting, Mains frequency, Speed control (fo hidden without VFD) · ' + fAc.join(','));
  await setF('p.vfd', '1');
  ok(fields().includes('fo') && item(m.id).p.vfd === 1, 'Speed control Inverter shows Inverter output frequency');
  await setF('p.fo', '25');
  ok(row('Speed') === '690 rpm' && item(m.id).p.fo === 25, `VFD 25 Hz: Speed 690 rpm · ${row('Speed')}`);
  await setF('p.kind', 'step');
  const fSt = fields();
  ok(J(fSt) === J(['kind', 'st', 'step', 'ms', 'fp']) && item(m.id).p.P === 0.75 && item(m.id).p.vfd === 1 && item(m.id).p.fo === 25, 'switched to a stepper: Size, Step angle, Microstepping, Pulse frequency only; the AC values kept · ' + fSt.join(','));
  ok(row('Steps per revolution') === '200 × 8 microsteps = 1,600' && row('Speed') === '300 rpm' && row('Holding torque') === '1.89 Nm' && /^1\.41[78] Nm$/.test(row('Torque at this speed')), 'stepper rows: 200 × 8 = 1,600 steps, 300 rpm, holding 1.89 Nm, 1.4175 Nm at this speed · ' + J(rows()));
  await setF('p.kind', 'ac');
  ok(J(fields()) === J(['kind', 'P', 'poles', 'mnt', 'hz', 'vfd', 'fo']) && row('Speed') === '690 rpm', 'back to AC: its fields and its 690 rpm again');
  const rs = rows();
  ok(row('Frame', rs) === 'IEC 80' && row('Synchronous speed', rs) === '750 rpm' && /^1,440 rpm at 50 Hz/.test(row('Rated speed', rs)) && /^60 rpm \(4 % at 50 Hz\)/.test(row('Slip', rs)) && row('Rated torque', rs) === '4.974 Nm' && row('Drives', rs) === '–', 'AC rows: Frame IEC 80, Synchronous speed, Rated speed, Slip, Rated torque, Speed, Drives – · ' + J(rs));
  const g = sim.line.add({ preset: 'gbPl10', pos: [0, 1000, 0] });
  await select(g.id);
  ok(J(fields()) === J(['kind', 'ratio', 'eff', 'F']), 'planetary: Gearbox type, Gear ratio, Efficiency, Size (flange) · ' + fields());
  await setF('p.kind', 'worm');
  ok(J(fields()) === J(['kind', 'ratio', 'eff', 'a']) && item(g.id).p.F === 60, 'worm: Size (centre distance); F kept');
  ok(row('Self-locking') === 'No' && row('Stages') === '1' && row('Efficiency') === '84 %', `worm 10:1 rows: 1 stage, 84 %, Self-locking No · ${J(rows())}`);
  await setF('p.ratio', '60');
  ok(/^Yes/.test(row('Self-locking')) && row('Efficiency') === '59 %', 'worm 60:1: Self-locking Yes, 59 %');
  await setF('p.kind', 'bevel');
  ok(J(fields()) === J(['kind', 'ratio', 'eff', 'sz']) && !rows().some(r => r[0] === 'Self-locking') && row('Stages') === '3', 'bevel: Size; no Self-locking row; 60:1 → 3 stages');
  await setF('p.kind', 'helical');
  ok(J(fields()) === J(['kind', 'ratio', 'eff', 'sz']) && row('Stages') === '2', 'helical 60:1: 2 stages');
  await setF('p.eff', '90');
  ok(/^90 % \(typical 96 %\)/.test(row('Efficiency')), 'eff 90: "90 % (typical 96 %)" · ' + row('Efficiency'));
  // Drive on a conveyor, linear axis, rotary table
  const C = sim.line.add({ preset: 'conv', pos: [0, 3000, 0] }), L = sim.line.add({ type: 'linear', pos: [0, 5000, 0] }), R = sim.line.add({ type: 'rotary', pos: [3000, 5000, 0] });
  await select(C.id);
  const fc = fields();
  ok(fc.includes('v') && !fc.includes('drum') && fc.includes('drive'), 'conveyor Drive set: Belt speed shown, no drum');
  await setF('p.drive', 'motor');
  const fc2 = fields();
  ok(!fc2.includes('v') && fc2.includes('drum') && fc2.indexOf('drum') === fc2.indexOf('drive') + 1 && row('Driven by') && row('Driven by').startsWith('⚠ No motor drives it'), 'Drive motor: Belt speed hidden, Drive drum diameter right after Drive; "Driven by ⚠ No motor drives it…" · ' + J(rows()));
  await select(L.id); await setF('p.drive', 'motor');
  ok(!fields().includes('v') && fields().includes('lead'), 'linear axis Drive motor: Speed hidden, Travel per revolution shown');
  await setF('p.mode', 'stop');
  ok(!fields().includes('lead') && !fields().includes('v'), 'linear axis mode stop: no lead');
  await select(R.id); await setF('p.drive', 'motor');
  ok(!fields().includes('w') && fields().includes('itab'), 'rotary table Drive motor: Rotation speed hidden, Table reduction ratio shown');
  await setF('p.drive', 'set');
  ok(fields().includes('w') && !fields().includes('itab') && item(R.id).p.itab === 1, 'back to set: Rotation speed again');
}

// ======== calc rows of a driven conveyor; Moves with snaps; toasts; Undo
{
  sim.app.new({ title: 'r9 rows' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, drive: 'motor' } });
  const m = sim.line.add({ preset: 'acm075', pos: [0, -2000, 0] }), g = sim.line.add({ preset: 'gbPl50', pos: [800, -2000, 0], params: { ratio: 20 } });
  // Moves with in Properties: the motor onto the conveyor
  await select(m.id); toasts.length = 0;
  await setF('parent', C.id);
  ok(item(m.id).parent && item(m.id).parent.id === C.id && item(m.id).parent.mount === 'body' && atDrive(m.id, C.id), 'Moves with the conveyor (Properties): the motor goes to the drive point (mount body)');
  ok(toasts.some(t => t === `Put ${m.name} at the drive of ${C.name}`), 'toast "Put AC Motor 0.75 kW at the drive of Conveyor" (Drive is motor: no tail) · ' + toasts.join(' | '));
  const mPose = J([item(m.id).pos, item(m.id).rot]), gPose = J([item(g.id).pos, item(g.id).rot]);
  await select(g.id); toasts.length = 0;
  await setF('parent', m.id);
  ok(inOnOut(g.id, m.id) && atDrive(g.id, C.id), 'Moves with the motor: the gearbox snaps to its shaft and the chain is re-seated (gearbox output on the drum axis)');
  ok(toasts.some(t => t === `Snapped ${g.name} to the shaft of ${m.name}`), 'toast "Snapped Planetary Gearbox 50:1 to the shaft of AC Motor 0.75 kW" · ' + toasts.join(' | '));
  ok(J([item(m.id).pos, item(m.id).rot]) !== mPose, 'the motor moved back (re-seat)');
  sim.app.undo(); await P.sleep(10);
  ok(J([item(m.id).pos, item(m.id).rot]) === mPose && J([item(g.id).pos, item(g.id).rot]) === gPose && !item(g.id).parent, 'one Undo restores both poses (gearbox on the ground, motor back on the drum)');
  sim.app.redo(); await P.sleep(10);
  ok(inOnOut(g.id, m.id) && atDrive(g.id, C.id), 'Redo: snapped and re-seated again');
  await select(C.id);
  const rs = rows();
  ok(row('Driven by', rs) === m.name && row('Total ratio', rs) === 'i = 20 (η 94 %)' && row('Motor speed', rs) === '1,440 rpm' && row('Output speed', rs) === '72 rpm' && row('Belt speed', rs) === '376.99 mm/s' && row('Output torque', rs) === '93.5 Nm', 'conveyor rows: Driven by, Total ratio i = 20 (η 94 %), Motor speed 1440, Output speed 72, Belt speed 376.99 mm/s, Output torque 93.5 Nm · ' + J(rs));
  ok(!rs.some(r => /NaN|undefined|Infinity/.test(r.join(' '))), 'no NaN / undefined in the rows');
  // gearbox and motor rows
  await select(g.id);
  const gr = rows();
  ok(row('Stages', gr) === '2' && row('Efficiency', gr) === '94 %' && row('Rated output torque', gr) === '120 Nm' && row('Input speed', gr) === '1,440 rpm' && row('Output speed', gr) === '72 rpm' && row('Output torque', gr) === '93.5 Nm' && row('Drives', gr) === C.name && !gr.some(r => r[0] === 'Self-locking'), 'gearbox rows: Stages 2, Efficiency 94 %, Rated output torque 120 Nm, Input 1440, Output 72, 93.5 Nm, Drives Conveyor · ' + J(gr));
  // a ratio edit in Properties, then run: the belt follows the new ratio
  await setF('p.ratio', '40');
  await select(C.id);
  ok(row('Belt speed') === '188.5 mm/s' && row('Total ratio') === 'i = 40 (η 94 %)', `ratio 40: Belt speed 188.5 mm/s · ${row('Belt speed')}`);
  sim.run.advance(2);
  ok(near(A.world.belt.get(C.id), 2 * 376.99111843 / 2, 0.01), 'run 2 s after the ratio edit: 377 mm of belt (188.5 mm/s)');
  sim.run.reset();
  // warnings with ⚠ (planetary F 60 at 20:1 → 93.5 Nm > 40 Nm)
  sim.line.update(g.id, { params: { ratio: 20, F: 60 } });
  await select(C.id);
  const wr = rows().filter(r => r[0] === 'Warning');
  ok(wr.length === 1 && wr[0][1].startsWith('⚠ ') && /above its rated 40 Nm/.test(wr[0][1]), 'an overloaded planetary: a Warning row with ⚠ on the conveyor · ' + J(wr));
  await select(m.id);
  ok(rows().some(r => r[0] === 'Warning' && /above its rated 40 Nm/.test(r[1])) && row('Drives') === C.name && row('Output speed') === '72 rpm', 'and on the motor (Drives, Output speed, Warning)');
  // the existing rows of the conveyor use the effective speed (time to travel the belt)
  await select(C.id);
  const tr = rows().filter(r => /[0-9.]+ s\b/.test(r[1]) && !/rpm|Nm/.test(r[1]));
  ok(tr.length === 0 || tr.every(r => !/^20(\.0+)? s/.test(r[1])), 'the conveyor\'s time rows do not use its own v 150 (3000 / 150 = 20 s) · ' + J(tr));
}

// ======== chain errors in Properties; removing a motor mid-chain; gearbox before the motor; servo + gearbox
{
  sim.app.new({ title: 'r9 chain' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor' } });
  const g1 = sim.line.add({ preset: 'gbHel20', on: C.id });
  ok(atDrive(g1.id, C.id), 'a gearbox first on a Drive motor conveyor: at the drive point');
  await select(C.id);
  ok(row('Driven by') === '⚠ No motor in the chain', 'Driven by ⚠ No motor in the chain · ' + row('Driven by'));
  await select(g1.id);
  ok(row('Input speed') === '–' && row('Output speed') === '–' && row('Chain') === '⚠ No motor in the chain', 'gearbox with no motor: speeds –, Chain ⚠ · ' + J(rows()));
  const mo = sim.line.add({ preset: 'acm037f', on: g1.id });
  ok(same(portW(mo.id, G.ports(item(mo.id)).out), portW(g1.id, G.ports(item(g1.id)).in)) && atDrive(g1.id, C.id), 'a motor added on that gearbox: behind its input; the gearbox still on the drum (E → gearbox → motor)');
  await select(C.id);
  ok(row('Driven by') === item(mo.id).name && row('Motor speed') === '1,390 rpm' && row('Output speed') === '69.5 rpm', 'gearbox attached before the motor: driven, 1390 → 69.5 rpm');
  // a second motor on the first: two motors
  const m2 = sim.line.add({ type: 'motor', pos: [0, -3000, 0] });
  sim.line.attach(m2.id, { to: mo.id, snap: false });
  await select(C.id);
  ok(row('Driven by') === '⚠ More than one motor in the chain', 'a motor attached to the motor: ⚠ More than one motor in the chain');
  sim.line.remove(m2.id);
  // remove the motor: the chain has no motor, Line Logic warns, the belt stands
  sim.line.remove(mo.id);
  await select(C.id);
  ok(row('Driven by') === '⚠ No motor in the chain' && S.doc.items.some(i => i.id === g1.id), 'the motor removed: ⚠ No motor in the chain; the gearbox stays');
  sim.run.advance(1);
  ok(!A.world.belt.get(C.id) && sim.run.equipment().conveyors.find(c => c.id === C.id).speed === 0, 'it stands still (speed 0)');
  sim.run.reset();
  // remove a motor in the middle: E → motor → gearbox: the gearbox goes with it (mounted on it)
  const C2 = sim.line.add({ preset: 'conv', pos: [0, 3000, 0], params: { drive: 'motor' } }), m3 = sim.line.add({ preset: 'step23', on: C2.id }), g3 = sim.line.add({ preset: 'gbPl10', on: m3.id });
  sim.line.remove(m3.id);
  ok(!S.doc.items.some(i => i.id === g3.id || i.id === m3.id) && sim.line.get(C2.id).drive.status === 'none', 'removing the motor of E → motor → gearbox removes the gearbox mounted on it; E: none');
  sim.app.undo();
  ok(S.doc.items.some(i => i.id === g3.id) && sim.line.get(C2.id).drive.status === 'ok' && atDrive(g3.id, C2.id), 'Undo brings both back, chain ok, on the drive point');
  // servo built-in gearbox + an external gearbox on a rotary table
  const R = sim.line.add({ type: 'rotary', pos: [3000, 0, 0], params: { drive: 'motor', itab: 10 } }), sv = sim.line.add({ preset: 'servoGb', on: R.id });
  const svp = item(sv.id).p;
  const gR = sim.line.add({ preset: 'gbPl10', on: sv.id });
  await select(R.id);
  const want = 3000 / (svp.ratio * 10);
  const num = s => parseFloat(String(s).replace(/,/g, ''));
  ok(row('Total ratio') === `i = ${svp.ratio * 10} (η ${svp.ratio <= 10 ? '94.1' : '91.2'} %)` && near(num(row('Output speed')), want, 0.01) && near(num(row('Rotation speed')), 6 * want / 10, 0.01) && /°\/s$/.test(row('Rotation speed')), `servo built-in ${svp.ratio}:1 + planetary 10:1 on a table (itab 10): ${J(rows())}`);
  ok(atDrive(gR.id, R.id) && inOnOut(gR.id, sv.id), 'the planetary sits on the servo\'s gearbox output and its output on the table input');
  await select(sv.id);
  ok(row('Drives') === R.name && /rpm/.test(row('Output speed')) && row('Rated torque') === '1.273 Nm at 3,000 rpm', 'servo rows: Rated torque 1.273 Nm at 3000 rpm, Drives the table · ' + J(rows()));
  // drive 'motor' with no motor through the API / Properties: speed 0, Line Logic warning
  const C3 = sim.line.add({ preset: 'conv', pos: [0, 6000, 0], params: { drive: 'motor' } });
  sim.logic.add({ name: 'stop it', when: { type: 'start' }, then: [{ do: 'conveyor', id: C3.id, run: false }] });
  const probs = (sim.logic.list ? sim.logic.list() : []).flatMap(r => r.problems || []);
  ok(probs.some(p => /is set to be driven by a motor, but it stands still: No motor drives it/.test(p.msg || p)), 'Line Logic: "<conveyor> is set to be driven by a motor, but it stands still: No motor drives it…" · ' + J(probs).slice(0, 300));
}

// ======== library click with a motor selected; Duplicate; save / open
{
  sim.app.new({ title: 'r9 save' });
  const ptr = (el, type) => { const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: 900, clientY: 300 }); Object.defineProperty(e, 'pointerId', { value: 1 }); el.dispatchEvent(e); };
  const click = id => { const el = $(`#libList .ent[data-pre="${id}"]`); ptr(el, 'pointerdown'); ptr(el, 'pointerup'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor', L: 3000 } });
  sim.app.select(C.id); toasts.length = 0;
  click('acm075');
  const m = S.doc.items[S.doc.items.length - 1];
  ok(m.type === 'motor' && m.parent && m.parent.id === C.id && atDrive(m.id, C.id), 'library click with the conveyor selected: the motor goes to its drive point');
  sim.app.select(m.id); const mp0 = J([m.pos, m.rot]);
  click('gbWorm30'); await P.sleep(20);
  let g = S.doc.items[S.doc.items.length - 1];
  const gid = g.id;
  ok(g.type === 'gearbox' && g.parent.id === m.id && inOnOut(g.id, m.id) && atDrive(g.id, C.id), 'library click with the motor selected: the worm snaps to its shaft, re-seated');
  sim.app.undo();
  ok(!S.doc.items.some(i => i.id === gid) && J([item(m.id).pos, item(m.id).rot]) === mp0, 'one Undo removes the worm and puts the motor back on the drum');
  sim.app.redo(); g = item(gid);
  ok(toasts.some(t => t.startsWith(`Snapped ${g.name} to the shaft of ${m.name}`)), 'toast "Snapped Worm Gearbox 30:1 to the shaft of …" · ' + toasts.slice(-2).join(' | '));
  // a library click with a Drive 'set' conveyor selected: the tail of the toast
  const Cs = sim.line.add({ preset: 'conv', pos: [0, 3000, 0] }); sim.app.select(Cs.id); toasts.length = 0;
  click('acm037f'); await P.sleep(20);
  ok(toasts.some(t => /: set its Drive to "By the attached motor" to drive it$/.test(t)), 'on a Drive set conveyor: the toast says to set its Drive · ' + toasts.join(' | '));
  const v0 = sim.line.get(C.id).drive.speed;
  // save / open
  const doc = sim.app.getDocument();
  const snapshot = S.doc.items.map(i => J([i.id, i.parent, i.pos, i.rot])).join('\n');
  const wm0 = worldOf(m.id), wg0 = worldOf(g.id);
  sim.app.new({ title: 'blank' });
  const r = sim.app.loadDocument(doc);
  ok(!r || !r.defaulted || r.defaulted.length === 0, 'the saved chain opens with nothing defaulted · ' + J(r && r.defaulted));
  ok(S.doc.items.map(i => J([i.id, i.parent, i.pos, i.rot])).join('\n') === snapshot, 'save / open keeps the tree (parents, mount body) and every pose');
  ok(sim.line.get(C.id).drive.speed === v0 && sim.line.get(C.id).drive.status === 'ok' && J(worldOf(m.id)) === J(wm0) && J(worldOf(g.id)) === J(wg0), `and the speed (${v0} mm/s) and world poses`);
  sim.run.advance(1);
  ok(near(A.world.belt.get(C.id), v0, 0.02) && A.world.rt.get(g.id).mov.shaft.rotation.x !== 0, 'the reopened line runs at that speed and its shafts turn');
  sim.run.reset();
  // Duplicate (Ctrl+D) of a motor: copies the gearbox on it, no snap
  sim.app.select(m.id); const n0 = S.doc.items.length;
  A.dup();
  const copies = S.doc.items.slice(n0);
  ok(copies.length === 2 && copies.some(c => c.type === 'gearbox' && c.parent && c.parent.id === copies.find(x => x.type === 'motor').id), 'Duplicate of a motor copies its gearbox with it');
  const cm = copies.find(c => c.type === 'motor');
  ok(!cm.parent || cm.parent.id === C.id, 'the copy keeps its parent');
  ok(sim.line.get(C.id).drive.status === 'branch' || sim.line.get(C.id).drive.status === 'ok', `two chains on one conveyor after Duplicate: ${sim.line.get(C.id).drive.status} · ${sim.line.get(C.id).drive.message}`);
  sim.app.undo();
}

// ======== re-seat after edits that change a part's size or the drive point
{
  sim.app.new({ title: 'r9 reseat' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor' } }), m = sim.line.add({ preset: 'acm075', on: C.id }), g = sim.line.add({ preset: 'gbPl10', on: m.id });
  ok(atDrive(g.id, C.id), 'motor + planetary 10:1 on a conveyor: output on the drum axis');
  const bad = [];
  sim.line.update(g.id, { params: { ratio: 50 } }); // 1 → 2 stages: Lg 75 → 105
  if (!atDrive(g.id, C.id) || !inOnOut(g.id, m.id)) bad.push(`ratio 10 → 50 (planetary 1 → 2 stages): output ${gap(portW(g.id, G.ports(item(g.id)).out), portW(C.id, G.drivePoint(item(C.id))))} mm off the drum axis, input ${gap(portW(g.id, G.ports(item(g.id)).in), portW(m.id, G.ports(item(m.id)).out))} mm off the motor shaft`);
  sim.app.undo();
  sim.line.update(m.id, { params: { P: 2.2 } }); // frame 80 → 100L: axis 80 → 100
  if (!inOnOut(g.id, m.id)) bad.push(`motor 0.75 → 2.2 kW (frame 80 → 100L): its shaft ${gap(portW(g.id, G.ports(item(g.id)).in), portW(m.id, G.ports(item(m.id)).out))} mm off the gearbox input`);
  sim.app.undo();
  sim.line.update(m.id, { params: { kind: 'step' } });
  if (!inOnOut(g.id, m.id)) bad.push(`motor AC → stepper: its shaft ${gap(portW(g.id, G.ports(item(g.id)).in), portW(m.id, G.ports(item(m.id)).out))} mm off the gearbox input`);
  sim.app.undo();
  sim.line.update(C.id, { params: { drum: 200 } });
  if (!atDrive(g.id, C.id)) bad.push(`drum 100 → 200: the output ${gap(portW(g.id, G.ports(item(g.id)).out), portW(C.id, G.drivePoint(item(C.id))))} mm off the new drum axis`);
  sim.app.undo();
  sim.line.update(C.id, { params: { dir: -1 } });
  if (!atDrive(g.id, C.id)) bad.push(`dir 1 → −1: the drive point moved to the other end, the chain ${gap(portW(g.id, G.ports(item(g.id)).out), portW(C.id, G.drivePoint(item(C.id))))} mm away`);
  sim.app.undo();
  ok(!bad.length, 'edits that change a part\'s size or the drive point keep the chain seated (shafts meet, output on the drum axis) · ' + bad.join(' | '));
}

// ======== round 9 fix 1 (review F1, F2, F3, F6, F7): re-seat through Properties and Undo / Redo, hand placements
// kept, a chain built from a gearbox, Ctrl+D of a chain part, pairs that never snap, plurals
{
  sim.app.new({ title: 'r9 fix1' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor' } }), m = sim.line.add({ preset: 'acm075', on: C.id }), g = sim.line.add({ preset: 'gbPl50', on: m.id, params: { ratio: 20 } });
  await select(g.id);
  await setF('p.ratio', '120'); // planetary 2 → 3 stages, by Properties
  ok(item(g.id).p.ratio === 120 && atDrive(g.id, C.id) && inOnOut(g.id, m.id), 'Properties ratio 20 → 120 (2 → 3 stages): the output stays on the drum axis, the input on the motor shaft');
  sim.app.undo();
  ok(item(g.id).p.ratio === 20 && atDrive(g.id, C.id) && inOnOut(g.id, m.id), 'one Undo puts ratio and poses back (seated)');
  sim.app.redo();
  ok(item(g.id).p.ratio === 120 && atDrive(g.id, C.id) && inOnOut(g.id, m.id), 'Redo: ratio 120, seated');
  await select(m.id); await setF('p.mnt', 'B14');
  ok(atDrive(g.id, C.id) && inOnOut(g.id, m.id), 'motor Mounting B3 → B14 (axis height changes): seated');
  await select(C.id); await setF('p.H', '900'); await setF('p.W', '500');
  ok(atDrive(g.id, C.id) && inOnOut(g.id, m.id), 'conveyor H 900, W 500: the chain follows the drive point');
  // a gearbox attached by hand (snap: false) keeps its pose through an edit
  const m3 = sim.line.add({ preset: 'acm075', pos: [0, 3000, 0] }), h = sim.line.add({ type: 'gearbox', pos: [0, 4000, 0] }); sim.line.attach(h.id, { to: m3.id, snap: false });
  const p0 = J([item(h.id).pos, item(h.id).rot]);
  sim.line.update(h.id, { params: { ratio: 200 } }); sim.line.update(m3.id, { params: { P: 2.2 } });
  ok(J([item(h.id).pos, item(h.id).rot]) === p0, 'a gearbox attached with snap: false keeps its pose through edits of itself and of its motor');
  sim.line.update(m.id, { params: { P: 2.2 } });
  ok(atDrive(g.id, C.id) && inOnOut(g.id, m.id), 'the snapped chain on the conveyor stays seated (its motor 2.2 kW)');
}
{
  // F2: a gearbox on a free gearbox goes behind it; the motor added last sits behind that, the math's order
  sim.app.new({ title: 'r9 fix1 f2' });
  const g1 = sim.line.add({ preset: 'gbPl10', pos: [0, 0, 0] }), g2 = sim.line.add({ preset: 'gbHel20', on: g1.id }), m = sim.line.add({ preset: 'acm075', on: g2.id });
  const onIn = (c, p) => same(portW(c, G.ports(item(c)).out), portW(p, G.ports(item(p)).in));
  ok(onIn(g2.id, g1.id) && onIn(m.id, g2.id), 'gearbox on a free gearbox: its output on the parent\'s input; a motor on it: behind its input (motor → g2 → g1)');
  // a pair of gearboxes put on a motor: the chain now runs from the motor, downstream
  const m2 = sim.line.add({ preset: 'acm075', pos: [3000, 0, 0] }), h1 = sim.line.add({ preset: 'gbPl10', pos: [0, 3000, 0] }), h2 = sim.line.add({ preset: 'gbPl10', on: h1.id });
  sim.line.attach(h1.id, { to: m2.id });
  ok(inOnOut(h1.id, m2.id) && inOnOut(h2.id, h1.id), 'two gearboxes attached to a motor: both downstream of it (input on the output before)');
}
{
  // F3: Ctrl+D of a chain part: the copy stands free and the equipment keeps running
  sim.app.new({ title: 'r9 fix1 f3' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor' } }), m = sim.line.add({ preset: 'acm075', on: C.id }), g = sim.line.add({ preset: 'gbPl10', on: m.id });
  const n0 = S.doc.items.length; toasts.length = 0;
  sim.app.select(m.id); d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true })); await P.sleep(30);
  const cp = S.doc.items.find(i => i.name === item(m.id).name + ' (copy)'), cg = cp && S.doc.items.find(i => i.parent && i.parent.id === cp.id);
  ok(S.doc.items.length === n0 + 2 && cp && !cp.parent && cg && sim.line.get(C.id).drive.status === 'ok' && toasts.some(t => /standing free: attach it to drive something/.test(t)), 'Ctrl+D of the motor: it and its gearbox are copied, the copy stands free (no parent), the conveyor\'s chain stays ok, the toast says so · ' + toasts.join(' | '));
  ok(near(sim.line.get(cp.id).world.pos[1] - sim.line.get(m.id).world.pos[1], 200, 0.01) || near(Math.hypot(sim.line.get(cp.id).world.pos[0] - sim.line.get(m.id).world.pos[0], sim.line.get(cp.id).world.pos[1] - sim.line.get(m.id).world.pos[1]), 200, 0.01), 'the copy is 200 mm from the original');
  // F7: a motor on a motor without pos is refused (no mount), with pos placed as given
  const e7 = (() => { try { sim.line.add({ preset: 'acm075', on: m.id }); return null; } catch (e) { return e; } })();
  ok(e7 && e7.code === 'BAD_ARG' && /has no mount/.test(e7.message), 'sim.line.add a motor on a motor (no pos): BAD_ARG, no mount · ' + (e7 && e7.message.slice(0, 60)));
  const ok7 = sim.line.add({ preset: 'step23', on: m.id, pos: [0, 300, 0] });
  ok(ok7.parent && ok7.parent.id === m.id && J(item(ok7.id).pos) === J([0, 300, 0]), 'with pos it is placed as given on the motor');
  // F6: plurals in the kind message
  const e6 = (() => { try { sim.line.add({ type: 'ipc', params: { kind: 'box', U: 2 } }); return null; } catch (e) { return e; } })();
  ok(e6 && /applies to industrial PCs of kind 'rack'/.test(e6.message), 'BAD_ARG names "industrial PCs" · ' + (e6 && e6.message));
}

// ======== PLC and IPC rows
{
  sim.app.new({ title: 'r9 control' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
  for (let k = 0; k < 3; k++) sim.line.add({ preset: 'cam', pos: [k * 500, 2000, 1200] });
  const pl = sim.line.add({ preset: 'plcC', pos: [0, -2000, 0] }), pc = sim.line.add({ preset: 'hmi7', pos: [1000, -2000, 0] });
  await select(pl.id);
  const pr = rows();
  // round 10 fix 3 (N1): the line needs what Assign all of the I/O Tags tab addresses: the conveyor RUN and 3 camera
  // TRIGs (DQ 4), its SPEED (AQ 1: the compact PLC has none, so the I/O check is short of analog outputs)
  ok(row('Digital inputs', pr) && /^14 built in · line needs \d+$/.test(row('Digital inputs', pr)) && /^10 built in · line needs 4$/.test(row('Digital outputs', pr)) && row('Analog outputs', pr) === '⚠ 0 built in · line needs 1' && row('I/O check', pr) === '⚠ Short of analog outputs: add modules or a PLC', 'PLC rows: "14 built in · line needs N", Digital outputs "10 built in · line needs 4" (the conveyor, 3 camera triggers), Analog outputs ⚠ 1 (the conveyor speed), I/O check short of analog outputs · ' + J(pr));
  ok(fields().includes('nDI') && !fields().includes('cDI'), 'PLC: Inputs per DI module hidden while DI modules is 0');
  await setF('p.nDI', '2');
  ok(fields().includes('cDI') && row('Digital inputs') === '14 built in + 32 = 46 · line needs ' + sim.line.get(pl.id).io.line.di, 'DI modules 2: Inputs per DI module shown; "14 built in + 32 = 46 · line needs …" · ' + row('Digital inputs'));
  await select(pc.id);
  ok(row('GigE ports') === '⚠ 1 · cameras in the line 3', 'HMI 7" with 3 cameras: "⚠ 1 · cameras in the line 3" · ' + row('GigE ports'));
  ok(J(fields()) === J(['kind', 'scr', 'cpu', 'lan', 'gpu']), 'panel IPC fields: IPC type, Screen size, Processor, LAN ports, GPU · ' + fields());
  await setF('p.kind', 'rack');
  ok(J(fields()) === J(['kind', 'U', 'cpu', 'lan', 'gpu']) && item(pc.id).p.scr === 7, 'rack: Height (rack units) instead of Screen size; scr kept');
  await setF('p.lan', '4');
  ok(row('GigE ports') === '4 · cameras in the line 3', 'LAN 4: the ⚠ goes');
  await select(pl.id); await setF('p.kind', 'modular');
  ok(J(fields()).length > 10 && item(pl.id).p.kind === 'modular' && item(pl.id).p.nDI === 2, 'PLC compact → modular keeps its modules');
}
P.end();
