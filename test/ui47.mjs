// Library round 3 — a library component goes into an assembly as SolidWorks inserts one, on the real
// OpenCascade kernel:
// - a component without motion: one rigid sub-assembly named after the entry, holding all its parts (its own
//   sub-assembly flattened into it), linked to the entry; into an empty assembly its fixed part stays fixed;
//   Undo takes the whole sub-assembly away, Redo brings it back;
// - a component that moves (a motion, or mates that leave its parts free: a slide) goes in flexible, so its
//   mechanism keeps working;
// - a component with a motion: one flexible sub-assembly named after it (its parts can still be dragged), its
//   rigid gearbox a rigid sub-assembly of its own beside it; each copy its own sub-assemblies;
// - a one-part component is one component, no sub-assembly;
// - Add Motion and Save in the Library environment keep the sub-assemblies; Save and Open keeps every copy's.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const fi = () => d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi(), 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi().dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const subs = () => S.doc.subs || [];
const subNamed = n => subs().find(s => s.name === n);
const members = s => S.doc.items.filter(i => i.sub === s.id);

// ---- a block and gearbox.step (one rigid sub-assembly), saved to the library
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8);
const eS = saveLib('Static GB');
ok(eS && (eS.def.subs || []).length === 1 && !eS.def.drivers.length, 'saved with its sub-assembly, no motion');

// ---- into an empty assembly: one rigid sub-assembly named after it, the block fixed
H.btn('#bNew').click(); await sleep(20);
const a1 = await A.libAsm.insertLibComponent(eS.id); await until(() => H.built());
const s1 = subNamed('Static GB');
ok(a1.length === 8 && subs().length === 1 && s1 && !s1.flex && members(s1).length === 8, 'into an empty assembly: one rigid sub-assembly "Static GB" with all 8 parts (the gearbox flattened into it) · ' + subs().map(s => s.name + ':' + members(s).length).join(', '));
ok(s1 && s1.lib && s1.lib.id === eS.id && s1.lib.v === eS.v, 'it remembers the library entry and version it came from');
ok(S.doc.items.find(i => i.name === 'block').fixed && Object.values(S.dof).every(x => !x || x.n === 0), 'its fixed part stays fixed, so the whole copy is fixed · ' + H.dofs());
ok(/as the rigid sub-assembly Static GB/.test(H.toastT()), 'the message says so · ' + H.toastT());
A.undo(); await sleep(20);
ok(!S.doc.items.length && !subs().length, 'Undo takes the copy and its sub-assembly away');
A.redo(); await until(() => H.built());
ok(S.doc.items.length === 8 && subs().length === 1, 'Redo brings them back');

// ---- beside a part: floating as one body
H.btn('#bNew').click(); await sleep(20);
await H.ins(H.part('Table', H.rect(0, 0, 300, 200), 30));
const b1 = await A.libAsm.insertLibComponent(eS.id); await until(() => H.built());
ok(subs().length === 1 && members(subs()[0]).length === 8 && b1.every(i => !i.fixed) && b1.every(i => S.dof[i.id] && S.dof[i.id].moves === 6), 'beside a part: one floating rigid body · ' + H.dofs());
const pin = b1.find(i => i.name === 'Pinion'), base = b1.find(i => i.name === 'Base'), [bx, by] = base.pos;
A.select(pin.id); H.field('pos.1', String(pin.pos[1] + 30));
const nb = S.doc.items.find(i => i.id === base.id).pos;
ok(Math.abs(nb[1] - by - 30) < 1e-6 && Math.abs(nb[0] - bx) < 1e-6, 'moving one of its parts moves them all (the pinion 30 mm, the base with it) · ' + (nb[1] - by).toFixed(3));

// ---- a component with a motion: Add Motion from an assembly with a block, a plate and the gearbox
H.btn('#bNew').click(); await sleep(20);
await pickFiles([['block.step', BLK]], 1); await H.ins(H.part('Plate', H.rect(0, 0, 80, 60), 10));
await pickFiles([['gearbox.step', GB]], 9);
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built()); await sleep(50);
ok(subs().length === 1 && !subs()[0].flex, 'Add Motion: the gearbox is still one rigid sub-assembly in the Library environment');
const plate = H.it('Plate'), fr = S.dof[plate.id].free.findIndex(f => f.k === 'lin');
A.select(plate.id); A.partAction('adddrv:' + fr);
S.doc.title = 'Moving GB'; H.btn('#bDsgSave').click(); await sleep(50);
const eM = A.libList().find(c => c.name === 'Moving GB');
ok(eM && eM.def.drivers.length === 1 && (eM.def.subs || []).length === 1, 'saved from the Library environment with its motion and its sub-assembly');

H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm'); H.btn('#bNew').click(); await sleep(20);
await H.ins(H.part('Table', H.rect(0, 0, 300, 200), 30));
const m1 = await A.libAsm.insertLibComponent(eM.id); await until(() => H.built());
const m2 = await A.libAsm.insertLibComponent(eM.id); await until(() => H.built());
const fl = subs().filter(s => s.name === 'Moving GB'), rg = subs().filter(s => s.name === 'Moving GB / gearbox');
ok(fl.length === 2 && fl.every(s => s.flex && members(s).length === 2) && rg.length === 2 && rg.every(s => !s.flex && members(s).length === 7), 'with a motion: each copy is a flexible sub-assembly (block and plate) and its gearbox a rigid one beside it · ' + subs().map(s => `${s.name}${s.flex ? '(flex)' : ''}:${members(s).length}`).join(', '));
const own = arr => new Set(arr.filter(i => i.sub).map(i => i.sub));
ok([...own(m1)].every(id => !own(m2).has(id)) && m1.concat(m2).every(i => subs().some(s => s.id === i.sub)), 'each copy has sub-assemblies of its own');
ok(/flexible sub-assembly Moving GB/.test(H.toastT()) && /motions stay in the library component/.test(H.toastT()), 'the message says it is flexible and that the motion stays in the library · ' + H.toastT());
const p1 = m1.find(i => i.name === 'Pinion'), w1 = m1.find(i => i.name === 'Wheel'), wx = w1.pos[0];
A.select(p1.id); H.field('pos.0', String(p1.pos[0] + 25));
ok(Math.abs(S.doc.items.find(i => i.id === w1.id).pos[0] - wx - 25) < 1e-6, 'its gearbox still moves as one body');
const pl1 = m1.find(i => i.name === 'Plate'), bl1 = m1.find(i => i.name === 'block'), blx = S.doc.items.find(i => i.id === bl1.id).pos[0];
A.select(pl1.id); H.field('pos.1', String(pl1.pos[1] + 15));
ok(Math.abs(S.doc.items.find(i => i.id === bl1.id).pos[0] - blx) < 1e-9, 'but its plate moves on its own (flexible)');
await H.saveOpen();
ok(subs().length === 4 && subs().filter(s => s.flex).length === 2, 'Save and Open keeps the four sub-assemblies');

// ---- a mechanism without a motion (a slide: its carriage still slides on its rail) goes in flexible
H.btn('#bNew').click(); await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(H.it('Carriage').id, 0, 0, -1), H.PL(H.it('Rail').id, 0, 0, 1)], 'coin'); H.mate([H.PL(H.it('Carriage').id, 0, -1, 0), H.PL(H.it('Rail').id, 0, -1, 0)], 'coin');
const eSl = saveLib('Slide');
ok(eSl && eSl.dof === 1 && !eSl.def.drivers.length, 'a slide saved without a motion: 1 DOF');
H.btn('#bNew').click(); await H.ins(H.part('Table', H.rect(0, 0, 300, 200), 30));
const sl = await A.libAsm.insertLibComponent(eSl.id); await until(() => H.built());
const ss = subNamed('Slide');
ok(ss && ss.flex && members(ss).length === 2 && H.allOk() && S.dof[sl.find(i => i.name === 'Carriage').id].n === 1 && S.dof[sl.find(i => i.name === 'Rail').id].n === 6, 'it goes in as the flexible sub-assembly Slide, its mates working: the rail floats, the carriage slides on it · ' + H.dofs());

// ---- a one-part component is one component
H.btn('#bNew').click(); await H.ins(H.part('Pad', H.rect(0, 0, 20, 20), 5));
const eP = saveLib('Pad');
H.btn('#bNew').click(); await H.ins(H.part('Table', H.rect(0, 0, 300, 200), 30));
const q1 = await A.libAsm.insertLibComponent(eP.id); await until(() => H.built());
ok(q1.length === 1 && !q1[0].sub && !subs().length, 'a one-part component goes in as one component, no sub-assembly');
H.end();
