// Library agent, round 4 — the Library and the Assembly, on the real OpenCascade kernel:
// - Save to Library after the library changed the entry meanwhile (opened from version 3, the library at
//   version 4 by a Revert): it warns, offers Update anyway / Save as New / Cancel, and says the version opened;
// - a component whose parts only float together (a copy held to its seed by a Lock mate, nothing fixed) goes
//   into an assembly rigid; one whose parts move relative to one another (a floating slide) flexible;
// - Update from Library on a library component in an assembly: the marker on its tree row, the parts kept in
//   place (same ids), a part added, mates from the assembly kept, one Undo step; a newer version whose part
//   lost the face a mate used: that mate is listed and deleted, the others kept; Replace with Library Component;
// - an assembly's exploded view and Positions go into the library and come back with Open in Assembly, and
//   survive Edit in Library, Update and Revert.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const fresh = async () => { H.btn('#bNew').click(); await sleep(20); };
const subs = () => S.doc.subs || [];
const ent = id => A.library.libGet(id);
const strip = ({ src, ...c }) => c;
const near3 = (a, b, e = 1e-3) => a.every((v, k) => Math.abs(v - b[k]) < e);

// ---- B8: opened from version 3, the library at version 4 meanwhile
await fresh(); await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20));
const eV = saveLib('Versioned'); await H.ins(H.part('Stop', H.rect(0, 0, 10, 40), 10));
H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click(); // version 2
A.library.libRevert(eV.id, 1); // version 3
A.libAsm.openEntryInAssembly(eV.id); await until(() => H.built());
A.library.libRevert(eV.id, 2); // version 4, made in the library while the assembly is open
H.btn('#bAsmSaveLib').click();
let txt = d.getElementById('mbox').textContent.replace(/\s+/g, ' ');
const btns = [...d.querySelectorAll('#mbox .mf button')].map(b => b.textContent + (b.classList.contains('pri') ? '*' : ''));
ok(S.doc.fromLib.v === 3 && d.getElementById('mLibNewer') && /opened from Versioned \(version 3\)/.test(txt) && /library has version 4/.test(txt) && btns.join() === 'Cancel,Save as New*,Update anyway', 'Save to Library after a Revert in the library: warns that the library has version 4 since the assembly was opened from version 3; Cancel, Save as New (the main button), Update anyway · ' + btns.join());
modalBtn(/^Update anyway/).click();
ok(ent(eV.id).v === 5 && S.doc.fromLib.v === 5 && ent(eV.id).def.items.length === 1, 'Update anyway: this assembly (one part, as version 3 had) is version 5, version 4 in the history · v' + ent(eV.id).v);
H.btn('#bAsmSaveLib').click(); txt = d.getElementById('mbox').textContent.replace(/\s+/g, ' ');
ok(!d.getElementById('mLibNewer') && /version 5\)/.test(txt) && modalBtn(/^Update Versioned/), 'saved again: no warning, "Update Versioned" as before');
modalBtn(/^Cancel/).click();

// ---- rigid or flexible: relative motion between the parts, not parts that float together
await fresh(); await H.ins(H.part('Base', H.rect(0, 0, 50, 50), 10));
const seed = await H.ins(H.part('Seed', H.rect(0, 0, 30, 30), 30)), copy = await H.ins(H.part('Copy', H.rect(0, 0, 30, 30), 30));
A.select(seed.id); H.field('pos.0', '100'); A.select(copy.id); H.field('pos.0', '160');
H.mate([H.PL(copy.id, 0, 0, -1), H.PL(seed.id, 0, 0, -1)], 'lock');
const eL = saveLib('Locked pair');
ok(eL && eL.mdof === 0 && A.libAsm.mechDof({ items: eL.def.items, mates: eL.def.mates }, 6) === 0 && !A.libAsm.libMoves(eL), 'a copy held to its floating seed by a Lock mate: 0 degrees of freedom between its parts (the pair only floats), so it does not move · ' + eL.dof + ' DOF, ' + eL.mdof + ' between its parts');
const { mdof, ...old } = eL;
ok(!A.libAsm.libMoves({ ...old, dof: 6 }) && !A.libAsm.libMoves({ ...old, dof: 0 }), 'an entry saved without that count (an earlier version): the same, whether its DOF total has the floating pair (6) or not (0)');
await fresh(); await H.ins(H.part('Base', H.rect(0, 0, 50, 50), 10));
const rail2 = await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)), car2 = await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(car2.id, 0, 0, -1), H.PL(rail2.id, 0, 0, 1)], 'coin'); H.mate([H.PL(car2.id, 0, -1, 0), H.PL(rail2.id, 0, -1, 0)], 'coin');
const eF = saveLib('Floating slide');
{ const { mdof: _, ...o } = eF; ok(eF && eF.mdof === 1 && A.libAsm.libMoves(eF) && A.libAsm.libMoves({ ...o, dof: 7 }) && A.libAsm.libMoves({ ...o, dof: 1 }), 'a slide that floats (its rail not fixed): its carriage still slides on the rail, 1 degree of freedom between its parts, so it moves · ' + eF.dof + ' DOF, ' + eF.mdof + ' between its parts'); }
await fresh(); await H.ins(H.part('Floor', H.rect(0, 0, 600, 600), 10));
await A.libAsm.insertLibComponent(eL.id); await until(() => H.built());
await A.libAsm.insertLibComponent(eF.id); await until(() => H.built());
const sL = subs().find(s => s.name === 'Locked pair'), sF = subs().find(s => s.name === 'Floating slide');
ok(sL && !sL.flex && sF && sF.flex, 'inserted: Locked pair goes in rigid (as SolidWorks inserts it), Floating slide flexible');
A.openDesigner({ lib: eL.id }); await until(() => H.built()); A.saveToLibrary(); await sleep(20);
ok(ent(eL.id).v === 2 && ent(eL.id).mdof === 0 && !A.libAsm.libMoves(ent(eL.id)), 'Edit in Library and Save: the Library environment counts it the same (0 between its parts)');
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm');

// ---- Update from Library
await fresh(); const rail = await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); const car = await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(car.id, 0, 0, -1), H.PL(rail.id, 0, 0, 1)], 'coin'); H.mate([H.PL(car.id, 0, -1, 0), H.PL(rail.id, 0, -1, 0)], 'coin');
const eU = saveLib('Slide U');
// a taller rail (its top face higher, its bottom face where it was) for a later version
const tall = await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 30)); const tallSrc = tall.src; A.select(tall.id); A.del();
await fresh(); const table = await H.ins(H.part('Table', H.rect(0, 0, 500, 300), 20)); const cover = await H.ins(H.part('Cover', H.rect(0, 0, 60, 60), 5));
const ins = await A.libAsm.insertLibComponent(eU.id); await until(() => H.built());
const sU = subs().find(s => s.name === 'Slide U'), uRail = ins.find(i => i.name === 'Rail'), uCar = ins.find(i => i.name === 'Carriage');
H.mate([H.PL(uRail.id, 0, 0, -1), H.PL(table.id, 0, 0, 1)], 'coin'); const m1 = S.doc.mates.at(-1).id;
H.mate([H.PL(cover.id, 0, 0, -1), H.PL(uRail.id, 0, 0, 1)], 'coin'); const m2 = S.doc.mates.at(-1).id;
ok(H.allOk() && uRail.lref && uRail.lref.s === sU.id, 'Slide U inserted (flexible), its rail on the table and a cover on its rail; each part knows its copy and its part in the entry');
const railAt = H.wpos(uRail.id), carAt = H.wpos(uCar.id);
const treeBtn = () => { S.tab = 'tree'; A.select(null); return d.querySelector(`#pane [data-sublib="${sU.id}"]`); };
ok(!treeBtn(), 'no update marker while the copy is the newest version');
// version 2 in the library: a Stop at the far end of the rail
let e = ent(eU.id), def = JSON.parse(JSON.stringify(e.def)), r0 = def.items.find(i => i.name === 'Rail');
def.items.push({ ...r0, id: 'stopX', name: 'Stop', pos: [r0.pos[0] + 250, r0.pos[1], r0.pos[2]] }); delete def.items.at(-1).fixed;
A.library.libSave({ ...strip(e), def });
const mk = treeBtn();
ok(mk && /version 2/.test(mk.title), 'version 2 in the library: the sub-assembly\'s tree row shows Update from Library · ' + (mk && mk.title));
const u0 = A.S.doc.items.length, undo0 = A.undoS ? A.undoS.length : null;
mk.click(); await until(() => S.doc.items.length === u0 + 1 && H.built()); await sleep(50);
const stop = H.it('Stop'), sub2 = () => subs().find(s => s.id === sU.id);
ok(H.it('Rail') && H.it('Rail').id === uRail.id && H.it('Carriage').id === uCar.id && stop && stop.sub === sU.id && sub2().lib.v === 2, 'Update from Library: Rail and Carriage keep their ids, the Stop is added to the sub-assembly, the copy is version 2');
ok(near3(H.wpos(uRail.id), railAt) && near3(H.wpos(uCar.id), carAt) && near3(H.wpos(stop.id), [railAt[0] + 250, railAt[1], railAt[2]]), 'the sub-assembly stays where it was: the rail and carriage in place, the Stop 250 mm along the rail as in the entry · ' + JSON.stringify(H.wpos(stop.id)));
ok(S.doc.mates.some(m => m.id === m1) && S.doc.mates.some(m => m.id === m2) && H.allOk() && !treeBtn(), 'the rail-on-table and cover-on-rail mates are kept and solved, the marker is gone');
A.undo(); await until(() => H.built());
ok(S.doc.items.length === u0 && !H.it('Stop') && subs().find(s => s.id === sU.id).lib.v === 1 && treeBtn(), 'one Undo: back to version 1, the marker back');
// version 3: the taller rail and no Stop. The cover's face on the rail top is gone; the table's on its bottom is not.
e = ent(eU.id); def = JSON.parse(JSON.stringify(e.def)); def.items = def.items.filter(i => i.name !== 'Stop'); def.items.find(i => i.name === 'Rail').src = tallSrc;
A.library.libSave({ ...strip(e), def });
S.tab = 'tree'; A.select(null); A.menuAt(10, 10, uRail.id);
const item = [...d.querySelectorAll('#cmenu button')].find(b => /Update from Library/.test(b.textContent));
ok(item && !item.disabled && /version 1 → 3/.test(item.textContent), 'right-click: Update from Library · ' + (item && item.textContent));
item.click(); await until(() => d.getElementById('modal').classList.contains('open') && /could not be kept/.test(d.getElementById('mbox').textContent));
txt = d.getElementById('mbox').textContent.replace(/\s+/g, ' ');
ok(/One mate/.test(txt) && /Coincident \(Cover – Rail\)/.test(txt) && !S.doc.mates.some(m => m.id === m2) && S.doc.mates.some(m => m.id === m1) && H.it('Rail').src === tallSrc, 'version 3 (a taller rail): the cover\'s mate on the old rail top is listed and deleted, the rail-on-table mate kept · ' + (txt.match(/deleted:.*?Undo/) || [''])[0]);
modalBtn(/Close/).click();
// Replace with Library Component: another entry, no part of the same name, so no mate to it stays
A.menuAt(10, 10, uRail.id); [...d.querySelectorAll('#cmenu button')].find(b => /Replace with Library Component/.test(b.textContent)).click();
d.getElementById('mLibRep').value = eL.id; modalBtn(/^Replace/).click();
await until(() => H.it('Seed') && H.built()); await sleep(50);
const sR = subs().find(s => s.id === sU.id);
ok(sR && sR.name === 'Locked pair' && sR.lib.id === eL.id && !H.it('Rail') && H.it('Seed').sub === sU.id && H.it('Copy').sub === sU.id && !S.doc.mates.some(m => m.id === m1), 'Replace with Library Component: Locked pair in its place, named after it, the rail\'s mate gone with the rail');
A.undo(); await until(() => H.built());
ok(H.it('Rail') && subs().find(s => s.id === sU.id).name === 'Slide U', 'Undo: Slide U is back');

// ---- exploded view and Positions through the library
await fresh(); const er = await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); const ec = await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(ec.id, 0, 0, -1), H.PL(er.id, 0, 0, 1)], 'coin');
S.doc.explode = { steps: [{ id: 'x1', name: 'Lift', ids: [ec.id], dir: [0, 0, 1], dist: 50 }] };
S.doc.positions = [{ id: 'p1', name: 'Start', poses: { [ec.id]: [...ec.pos, ...ec.rot], [er.id]: [...er.pos, ...er.rot] } }];
const eX = saveLib('Exploded slide');
ok(eX.def.explode && eX.def.explode.steps[0].ids[0] === ec.id && eX.def.explode.steps[0].dist === 50 && eX.def.positions && eX.def.positions[0].name === 'Start', 'Save to Library keeps the exploded view (1 step) and the Positions (Start) with the component');
await fresh(); A.libAsm.openEntryInAssembly(eX.id); await until(() => H.built());
ok(S.doc.explode && S.doc.explode.steps.length === 1 && S.doc.explode.steps[0].ids[0] === H.it('Carriage').id && S.doc.positions && S.doc.positions[0].poses[H.it('Rail').id], 'Open in Assembly: the exploded view and the Start position are there, on its parts');
A.openDesigner({ lib: eX.id }); await until(() => H.built()); A.saveToLibrary(); await sleep(20);
ok(ent(eX.id).def.explode && ent(eX.id).def.positions && ent(eX.id).v === 2, 'Edit in Library and Save: the exploded view and positions stay with the entry (version 2)');
A.libAsm.openEntryInAssembly(eX.id); await until(() => S.design && S.design.env === 'asm' && H.built());
delete S.doc.positions; H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click();
ok(ent(eX.id).v === 3 && ent(eX.id).def.explode && !ent(eX.id).def.positions, 'Update from the Assembly without positions: version 3 has the exploded view and no positions');
A.library.libRevert(eX.id, 2);
ok(ent(eX.id).v === 4 && ent(eX.id).def.positions && ent(eX.id).def.positions[0].name === 'Start', 'Revert to version 2: the positions are back (version 4)');
const f = A.library.libFile([eX.id]); A.library.libDelete(eX.id); A.library.libImport(f);
ok(ent(eX.id) && ent(eX.id).def.explode && ent(eX.id).def.positions, 'Export and Import: the exploded view and positions come along');
H.end();
