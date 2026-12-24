// Assembly → Library, end to end as a user does it, on the real OpenCascade kernel: an assembly made of a
// multi-body STEP file and a .part.json part is mated in the Assembly environment, Add Motion sends it to
// the Library environment, a motion goes on its free DOF, Play, Save to Library. The entry is listed with
// its thumbnail and properties, the assembly in the Assembly environment is left as it was, the entry
// survives a reload (STEP text included), runs in a Layout line, re-opens for Edit, and Export / Import
// carries it into a fresh browser with nothing cached.
import { asmHarness } from './lib/asm-harness.mjs';

// a 2D canvas that gives a picture, so Save to Library can take a thumbnail as a real browser does
const JPEG = 'data:image/jpeg;base64,' + 'A'.repeat(400);
const canvas2d = w => {
  w.HTMLCanvasElement.prototype.getContext = function (k) { return k === '2d' ? { fillRect() { }, drawImage() { }, set fillStyle(_) { } } : null; };
  w.HTMLCanvasElement.prototype.toDataURL = () => JPEG;
};
let H = await asmHarness({ setup: canvas2d });
let { A, S, d, w, ok, part, rect, PL, mate, near } = H;
const pick = (el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new w.Event('change')); };
const field = (k, v) => { const el = d.querySelector(`#pane [data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); return true; };
const partFile = (name, sk, h) => JSON.stringify({ app: 'vsim3d', kind: 'part', v: 1, ...part(name, sk, h) });

// ---- a multi-body STEP file: rail and carriage exported from an assembly
pick(H.btn('#fAsmIns'), 'rail.part.json', partFile('Rail', rect(0, 0, 200, 40), 20)); await H.until(() => S.doc.items.length === 1 && H.built());
pick(H.btn('#fAsmIns'), 'carriage.part.json', partFile('Carriage', rect(0, 0, 40, 40), 20)); await H.until(() => S.doc.items.length === 2 && H.built());
mate([PL(H.it('Carriage').id, 0, 0, -1), PL(H.it('Rail').id, 0, 0, 1)]);
let n0 = H.saved.length; H.btn('#bAsmStep').click();
const stepText = await (await H.file(n0 + 1)).text();
ok(/ISO-10303-21/.test(stepText), 'a two-body STEP file is exported');

// ---- a new assembly: the STEP file (two bodies) and a .part.json tab
H.btn('#bNew').click(); A.cadReg.MESH.clear();
pick(H.btn('#fAsmIns'), 'slide.step', stepText); await H.until(() => S.doc.items.length === 2 && H.built());
pick(H.btn('#fAsmIns'), 'tab.part.json', partFile('Tab', rect(0, 0, 10, 40), 30)); await H.until(() => S.doc.items.length === 3 && H.built());
const [rail, car, tab] = S.doc.items;
ok(rail.src === car.src && rail.body !== car.body && A.cadSrc.getSrc(rail.src).kind === 'step' && A.cadSrc.getSrc(tab.src).kind === 'part', 'the assembly has the two STEP bodies and the part');
mate([PL(car.id, 0, 0, -1), PL(rail.id, 0, 0, 1)]); mate([PL(car.id, 0, -1, 0), PL(rail.id, 0, -1, 0)]);
mate([PL(tab.id, -1, 0, 0), PL(car.id, 1, 0, 0)]); mate([PL(tab.id, 0, -1, 0), PL(car.id, 0, -1, 0)]); mate([PL(tab.id, 0, 0, -1), PL(car.id, 0, 0, -1)]);
ok(H.allOk() && S.dof[car.id].n === 1, 'mated: the carriage slides on the rail, the tab rides on it ' + H.dofs());
S.doc.title = 'STEP slide';
// what the assembly is: its parts where they are, its mates (the face index a pick notes is not kept)
const asmSig = () => JSON.stringify({ t: S.doc.title, i: S.doc.items.map(i => [i.id, i.name, i.src, i.body, i.pos, i.rot, !!i.fixed]), m: S.doc.mates.map(m => [m.id, m.t, m.s, m.a.id, m.a.p, m.a.n, m.b.id, m.b.p, m.b.n]) });
const asmBefore = asmSig();

// ---- Add Motion: to the Library environment
H.btn('#bAsmLib').click(); await H.until(() => S.design.env === 'comp' && H.built() && S.dof[car.id]);
ok(S.design.env === 'comp' && S.doc.items.length === 3 && S.doc.mates.length === 5 && S.doc.title === 'STEP slide', 'Add Motion opens it in the Library environment with its parts and mates');
ok(JSON.parse(w.localStorage.getItem('vsim3d-asm') || 'null')?.items?.length === 3, 'the assembly is kept as the Assembly environment\'s draft');
A.select(car.id); ok(A.partAction('adddrv:0') && S.doc.drivers.length === 1, 'a motion on the carriage\'s free DOF');
const dv = S.doc.drivers[0]; field(`drv.${dv.id}.B`, '120'); field(`drv.${dv.id}.v`, '200');
const x0 = H.wpos(car.id)[0];
A.play(); A.advance(0.4); const moved = H.wpos(car.id)[0] - x0, tabMoved = H.wpos(tab.id)[0];
A.play(); A.resetSim(); await H.sleep(30);
ok(moved > 30, `Play slides the carriage ${moved.toFixed(1)} mm`);
ok(near(H.wpos(car.id)[0], x0), 'Reset puts it back');
A.select(null); field('meta.cat', 'Linear Axes'); field('meta.maker', 'ACME'); field('meta.pn', 'SS-120');

// ---- Save to Library
H.btn('#bDsgSave').click(); await H.sleep(50);
const ent = () => A.libList().find(c => c.name === 'STEP slide');
ok(S.mode === 'line' && ent(), 'Save to Library goes back to the line with the entry saved');
const e = ent();
ok(e && e.thumb === JPEG, 'the entry has its thumbnail');
ok(e && e.meta.cat === 'Linear Axes' && e.meta.pn === 'SS-120' && e.def.drivers.length === 1 && e.def.items.length === 3, 'with its properties, parts and motion');
ok(e && e.srcs && /ISO-10303-21/.test(e.srcs[rail.src]?.text || '') && e.srcs[tab.src]?.feats?.length === 2, 'and both part sources: the full STEP text and the part\'s features');
const row = d.querySelector(`#libList [data-lib="${e.id}"]`);
ok(row && row.querySelector('img') && /SS-120/.test(row.textContent), 'My Components lists it with the thumbnail and part number');

// ---- the assembly in the Assembly environment is untouched
H.btn('#bAsm').click(); await H.until(() => S.design && S.design.env === 'asm' && H.built());
ok(asmSig() === asmBefore && !S.doc.drivers.length, 'the assembly opens again as it was, without the motion');
ok(S.doc.fromLib && S.doc.fromLib.id === e.id, 'and it is linked to the new library component (Save to Library there updates it)');
H.btn('#bDsgClose').click(); await H.sleep(20);
ok(S.mode === 'line', 'back to the line');

// ---- in a Layout line
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); const p = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; }; en.dispatchEvent(p('pointerdown')); en.dispatchEvent(p('pointerup')); };
const sub = () => { const c = S.doc.items.at(-1); return c && c.type === 'custom' && A.world.rt.get(c.id).mov.sub; };
const subBuilt = () => { const s = sub(); return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };
const subRuns = async () => {
  const sb = sub(), cid = sb.doc.items.find(i => i.name === 'Carriage' || i.body === car.body && i.src === car.src).id, p0 = sb.rt.get(cid).g.position.clone();
  A.play(); A.advance(0.5); const p1 = sb.rt.get(cid).g.position.clone(); A.play(); A.resetSim(); await H.sleep(30);
  return p1.distanceTo(p0);
};
placeLib(e.id); await H.until(subBuilt);
ok(subBuilt(), 'placed in the line, it is built from the STEP and part sources');
let run = await subRuns(); ok(run > 30, `its carriage slides in the line: ${run.toFixed(1)} mm`);

// ---- Export Library
n0 = H.saved.length; H.btn('#lExport').click();
const libText = await (await H.file(n0 + 1)).text();
ok(/ISO-10303-21/.test(libText), 'Export Library carries the STEP text');
await H.sleep(400); // the line is kept in this browser
const store = H.storage();
H.close();

// ---- a reload: the same browser storage, nothing built yet
H = await asmHarness({ env: null, storage: store, setup: canvas2d }); ({ A, S, d, w, ok } = H);
await H.sleep(200);
const e2 = A.libList().find(c => c.name === 'STEP slide');
ok(e2 && e2.thumb === JPEG && e2.meta.pn === 'SS-120' && /ISO-10303-21/.test(e2.srcs?.[rail.src]?.text || ''), 'after a reload the entry is there with its thumbnail, properties and STEP text');
ok(S.doc.items.some(i => i.type === 'custom' && i.lib === e2.id), 'the line still has the placed copy');
await H.until(() => S.doc.items.filter(i => i.type === 'custom').every(i => { const s = A.world.rt.get(i.id).mov.sub; return s && s.doc.items.every(j => s.rt.get(j.id).own.some(m => m.userData.cad)); }));
placeLib(e2.id); await H.until(subBuilt);
run = await subRuns(); ok(run > 30, `placed again after the reload, it runs: ${run.toFixed(1)} mm`);
d.querySelector(`[data-ledit="${e2.id}"]`).click(); await H.until(() => S.mode === 'design' && H.built());
ok(S.design.env === 'comp' && S.doc.lib === e2.id && S.doc.items.length === 3 && S.doc.mates.length === 5 && S.doc.drivers.length === 1 && H.built(), 'Edit re-opens the right assembly, with its motion, built');
H.btn('#bAsm') && S.mode === 'design' && H.btn('#bDsgClose').click(); await H.sleep(20);
H.close();

// ---- a fresh browser: nothing cached, Import Library
H = await asmHarness({ env: null }); ({ A, S, d, w, ok } = H);
await H.sleep(200);
ok(!A.libList().some(c => c.name === 'STEP slide'), 'a fresh browser has no such entry');
const fl = d.getElementById('fLib'); Object.defineProperty(fl, 'files', { configurable: true, value: [{ name: 'components.json', text: async () => libText }] }); fl.dispatchEvent(new w.Event('change')); await H.sleep(100);
const e3 = A.libList().find(c => c.name === 'STEP slide');
ok(e3 && e3.v === e.v, 'Import Library adds it, same version');
placeLib(e3.id); await H.until(subBuilt);
ok(subBuilt(), 'placed, it is built from the imported sources alone');
run = await subRuns(); ok(run > 30, `and its motion runs: ${run.toFixed(1)} mm`);
H.end();
