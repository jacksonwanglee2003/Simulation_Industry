// Test agent, round 3 — library components inserted into an assembly as sub-assemblies, and sub-assemblies as
// the solver sees them, on the real OpenCascade kernel:
// - a static gearbox component (rigid) and a slide (flexible) on a table: mates to their parts, a part of the
//   slide moves alone, Make Rigid moves the slide as one body, Make Flexible again; Save / Open keeps the
//   library link (entry and version); Export STEP has one nested assembly per copy; Dissolve and Undo keep
//   the link; an assembly holding both, saved to the library and inserted again: the gearbox still one body;
// - a mate that over defined the assembly (red) only because a rigid sub-assembly held its part: once the
//   sub-assembly is dissolved, made flexible or the part holding it suppressed, the mate is solved (as
//   deleting the mate that caused it already does), not left red until the file is opened again;
// - the part a rigid sub-assembly is held to (gearbox.step's Base) deleted or suppressed: the rest still one
//   body, and Save and Open leaves every part where it was;
// - deleting every component of a sub-assembly leaves no empty sub-assembly behind (in the document and in
//   the saved file);
// - an assembly opened from version 3 of an entry that is at version 4 meanwhile (Revert in the library):
//   Save to Library says which version it was opened from.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const subs = () => S.doc.subs || [];
const named = n => subs().find(s => s.name === n);
const mv = id => S.dof[id] ? S.dof[id].moves : '?';

// ---- two library components
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(H.it('Carriage').id, 0, 0, -1), H.PL(H.it('Rail').id, 0, 0, 1)], 'coin'); H.mate([H.PL(H.it('Carriage').id, 0, -1, 0), H.PL(H.it('Rail').id, 0, -1, 0)], 'coin');
const eSl = saveLib('Slide');
H.btn('#bNew').click(); await sleep(20);
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8);
const eS = saveLib('Static GB');
H.btn('#bNew').click(); await sleep(20);
const table = await H.ins(H.part('Table', H.rect(0, 0, 400, 300), 20));
const s1 = await A.libAsm.insertLibComponent(eS.id); await until(() => H.built());
const s2 = await A.libAsm.insertLibComponent(eSl.id); await until(() => H.built());
ok(named('Static GB') && !named('Static GB').flex && named('Slide') && named('Slide').flex && named('Static GB').lib.id === eS.id && named('Slide').lib.id === eSl.id, 'Static GB goes in rigid, Slide flexible, each linked to its entry');
const blk = s1.find(i => i.name === 'block'), rail = s2.find(i => i.name === 'Rail'), car = s2.find(i => i.name === 'Carriage');
H.mate([H.PL(blk.id, 0, 0, -1), H.PL(table.id, 0, 0, 1)], 'coin'); H.mate([H.PL(rail.id, 0, 0, -1), H.PL(table.id, 0, 0, 1)], 'coin');
ok(H.allOk() && Math.abs(H.wpos(blk.id)[2] - 20) < 1e-6 && Math.abs(H.wpos(rail.id)[2] - 20) < 1e-6, 'mated onto the table: the gearbox component\'s block and the slide\'s rail stand on it');
let rx = H.wpos(rail.id)[0]; A.select(car.id); H.field('pos.0', String(H.it(car.name).pos[0] + 30));
ok(Math.abs(H.wpos(rail.id)[0] - rx) < 1e-6 && H.allOk(), 'flexible: the carriage slides alone, the rail stays');
A.subasm.setFlexible(named('Slide').id, false);
const cx = H.wpos(car.id)[0]; rx = H.wpos(rail.id)[0]; A.select(car.id); H.field('pos.0', String(H.it(car.name).pos[0] + 20));
ok(Math.abs(H.wpos(car.id)[0] - cx - 20) < 1e-6 && Math.abs(H.wpos(rail.id)[0] - rx - 20) < 1e-6 && H.allOk(), 'Make Rigid: moving the carriage moves the rail with it (one body), still on the table');
A.subasm.setFlexible(named('Slide').id, true);
await H.saveOpen();
ok(named('Static GB').lib && named('Static GB').lib.id === eS.id && named('Static GB').lib.v === eS.v && named('Slide').lib.id === eSl.id && named('Slide').flex && H.allOk(), 'Save and Open keep each sub-assembly\'s library entry and version');
let n0 = H.saved.length; H.btn('#bAsmStep').click(); const stp = await (await H.file(n0 + 1)).text();
const X = k.importXCAFFromSTEP(stp), seen = [];
try { const root = X.getRoots()[0]; for (const c of X.getChildren(root)) { const ci = X.getLabelInfo(c), r = X.getReferredLabel(c), ri = r != null ? X.getLabelInfo(r) : null; if (ri && ri.isAssembly) seen.push(ci.name + '/' + ri.name + '/' + X.getChildren(r).length); } } finally { X.close(); }
ok(seen.sort().join() === 'Slide<1>/Slide/2,Static GB<1>/Static GB/8', 'Export STEP: Static GB<1> (8 parts) and Slide<1> (2 parts) as nested assemblies · ' + seen.join(', '));
A.subasm.dissolveSub(named('Static GB').id);
ok(!named('Static GB') && mv(H.it('Pinion').id) === 6, 'Dissolve: its 8 parts are loose');
A.undo(); await until(() => H.built());
ok(named('Static GB') && named('Static GB').lib.id === eS.id && !named('Static GB').flex && H.allOk(), 'Undo: the rigid sub-assembly is back with its library link');
const eBig = saveLib('Big');
H.btn('#bNew').click(); await sleep(20);
await H.ins(H.part('Floor', H.rect(0, 0, 900, 900), 10));
await A.libAsm.insertLibComponent(eBig.id); await until(() => H.built());
const bb = H.it('Base'), bx = H.wpos(bb.id)[0], pin = H.it('Pinion'); A.select(pin.id); H.field('pos.0', String(pin.pos[0] + 25));
ok(named('Big / Static GB') && !named('Big / Static GB').flex && Math.abs(H.wpos(bb.id)[0] - bx - 25) < 1e-6 && H.allOk(), 'an assembly holding both, saved to the library and inserted: its gearbox is still one rigid body · ' + subs().map(s => s.name + (s.flex ? '(flex)' : '')).join(', '));

// ---- a mate that a rigid sub-assembly made over defining is solved once that is undone another way
const cases = [['Dissolve', sb => A.subasm.dissolveSub(sb.id)], ['Make Flexible', sb => A.subasm.setFlexible(sb.id, true)], ['Suppress the part that held it', () => A.subasm.toggleSupItem(H.it('Base').id)], ['delete the mate that held it', (sb, cause) => A.delMate(cause.id)]];
for (const [what, act] of cases) {
  H.btn('#bNew').click(); A.cadReg.MESH.clear();
  const plate = await H.ins(H.part('Plate', H.rect(0, 0, 100, 100), 10));
  await pickFiles([['gearbox.step', GB]], 8);
  const sb = subs()[0], shaft = H.it('Shaft B');
  H.mate([H.PL(H.it('Base').id, 0, 0, 1), H.PL(plate.id, 0, 0, 1)], 'lock'); const cause = S.doc.mates.at(-1);
  H.mate([H.PL(shaft.id, 0, 0, -1), H.PL(plate.id, 0, 0, -1)], 'dist', { v: { dist: 20 } }); const m = S.doc.mates.at(-1);
  const red = !S.mres[m.id].ok;
  act(sb, cause);
  ok(red && mv(shaft.id) > 0 && S.mres[m.id] && S.mres[m.id].ok && H.allOk(), `the gearbox locked to the plate makes a Distance 20 on its Shaft B over defining (red); ${what}: the shaft is free and the Distance is solved · ${JSON.stringify(S.mres[m.id] && { ok: S.mres[m.id].ok, why: S.mres[m.id].why })}, shaft z ${H.wpos(shaft.id)[2]}`);
}

// ---- deleting every component of a sub-assembly
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const p = await H.ins(H.part('P', H.rect(0, 0, 40, 40), 10)), q = await H.ins(H.part('Q', H.rect(0, 0, 20, 20), 10)), r = await H.ins(H.part('R', H.rect(0, 0, 20, 20), 10));
const g = A.subasm.formSub([q.id, r.id], 'G');
A.select(q.id); A.del(); A.select(r.id); A.del();
n0 = H.saved.length; H.btn('#bSave').click(); const file = JSON.parse(await (await H.file(n0 + 1)).text());
ok(!subs().length && !(file.subs || []).length, 'Q and R, the two components of sub-assembly G, deleted: no empty G is left in the assembly or in its saved file · ' + JSON.stringify(subs().map(s => s.name)) + ' / file ' + JSON.stringify((file.subs || []).map(s => s.name)));
A.undo(); A.undo(); await until(() => H.built());
ok(subs().length === 1 && S.doc.items.filter(i => i.sub === g.id).length === 2, 'Undo twice: G is back with Q and R');

// ---- the first component of a rigid sub-assembly (the one it is held to) deleted or suppressed, then Save and Open
for (const [what, act] of [['deleted', id => { A.select(id); A.del(); }], ['suppressed', id => A.subasm.toggleSupItem(id)]]) {
  H.btn('#bNew').click(); A.cadReg.MESH.clear();
  await H.ins(H.part('Table', H.rect(0, 0, 100, 100), 10));
  await pickFiles([['gearbox.step', GB]], 8);
  const anchor = S.doc.items.find(i => i.id === subs()[0].anchor);
  act(anchor.id);
  const pn = H.it('Pinion'), p0 = new Map(S.doc.items.map(i => [i.name, H.wpos(i.id)]));
  A.select(pn.id); H.field('pos.0', String(pn.pos[0] + 30));
  const one = S.doc.items.filter(i => i.sub && !i.sup).every(i => Math.abs(H.wpos(i.id)[0] - p0.get(i.name)[0] - 30) < 1e-6);
  const p1 = new Map(S.doc.items.map(i => [i.name, H.wpos(i.id)]));
  await H.saveOpen();
  const moved = S.doc.items.filter(i => !i.sup && p1.get(i.name).some((v, j) => Math.abs(v - H.wpos(i.id)[j]) > 1e-3)).map(i => i.name + ' ' + JSON.stringify(p1.get(i.name)) + '→' + JSON.stringify(H.wpos(i.id)));
  ok(one && !moved.length, `gearbox.step's ${anchor.name} (the part its rigid sub-assembly is held to) ${what}: the other six still move as one body, and Save and Open leaves every part where it was ${moved.join(' | ')}`);
}

// ---- opened from version 3, the entry at version 4 meanwhile
H.btn('#bNew').click(); await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20));
const eV = saveLib('Versioned'); await H.ins(H.part('Stop', H.rect(0, 0, 10, 40), 10));
H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click();
A.library.libRevert(eV.id, 1); // version 3
A.libAsm.openEntryInAssembly(eV.id); await until(() => H.built());
const opened = S.doc.fromLib.v;
A.library.libRevert(eV.id, 2); // version 4, made in the library while the assembly is open
H.btn('#bAsmSaveLib').click(); const txt = d.getElementById('mbox').textContent.replace(/\s+/g, ' ');
ok(opened === 3 && /version 3/.test(txt) && !/opened from Versioned \(version 4\)/.test(txt), 'Save to Library says the assembly was opened from version 3 (the library has version 4 since), not "opened from version 4" · ' + (txt.match(/This assembly[^.]*\./) || [''])[0]);
modalBtn(/^Cancel|Close/) && modalBtn(/^Cancel|Close/).click();
H.end();
