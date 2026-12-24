// The Library environment in the built page, on the real OpenCascade kernel: a rail and a carriage from
// .part.json files are mated in the Assembly (one linear DOF left), Add Motion takes the assembly to the
// Library environment, the free DOF gets limits and speed, Play tests it, Save to Library keeps it with
// its part files, it runs in the line, survives Export and Import with nothing cached, and the Library
// environment opens .asm.json and multi-body STEP files.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import { cadWorkerFactory } from './lib/cad-worker.mjs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
let cw; const saved = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
    w.__cadWorker = cw = cadWorkerFactory(html, w);
    // downloads: keep what the page saves
    w.URL.createObjectURL = b => { saved.push(b); return 'blob:test/' + saved.length; };
    w.URL.revokeObjectURL = () => { };
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(30); } return false; };
await sleep(300);
const A = w.__app, S = A.S, K = A.sketch, P = A.part, W = A.world;
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
function scr3(p) { A.camera.updateMatrixWorld(); const v = A.camera.position.clone().set(...p).project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; }
function click3(p) { const [x, y] = scr3(p); cv.dispatchEvent(pe('pointermove', x, y, { buttons: 0 })); cv.dispatchEvent(pe('pointerdown', x, y)); cv.dispatchEvent(pe('pointerup', x, y, { buttons: 0 })); }
const btn = sel => d.querySelector(sel);
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const vis = el => !!el && w.getComputedStyle(el).display !== 'none';
const meshOf = id => { const r = W.rt.get(id); return r && r.own.find(m => m.userData.cad); };
const built = () => S.doc.items.every(i => meshOf(i.id));
const wpos = id => { const r = W.rt.get(id); r.g.updateMatrixWorld(true); const e = r.g.matrixWorld.elements; return [e[12], e[13], e[14]]; };
// a hit on B-rep face fi of a part's mesh, as the raycaster gives it
function faceHit(id, test) {
  const m = meshOf(id), c = m.userData.cad;
  for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (test(f)) return { object: m, faceIndex: c.groups[g] / 3, face: { normal: new A.camera.position.constructor(0, 0, 1) }, point: m.localToWorld(new A.camera.position.constructor(...f.p)) }; }
  return null;
}
const pickOn = (id, test) => A.featFromHit(W, faceHit(id, test));
async function file(n) { await until(() => saved.length >= n); return saved[n - 1]; }
const pe2 = (type, x, y) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
const clickEnt = sel => { const en = d.querySelector(sel); en.dispatchEvent(pe2('pointerdown', 5, 5)); en.dispatchEvent(pe2('pointerup', 5, 5)); };
const setF = (k, v) => { const el = d.querySelector(`[data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); return true; };
const wx = id => { const v = W.root.position.clone(); W.rt.get(id).g.getWorldPosition(v); return v; };
const pick = (fileEl, name, text) => { Object.defineProperty(fileEl, 'files', { configurable: true, value: [{ name, text: async () => text }] }); fileEl.dispatchEvent(new w.Event('change')); };
const toastT = () => d.getElementById('toast').textContent;
const box = (name, wdt, dep, h) => { const s = K.newSketch(); K.addRect(s, [0, 0], [wdt, dep]); return JSON.stringify({ app: 'vsim3d', kind: 'part', v: 1, name, n: 2, feats: [{ id: 'F1', t: 'sketch', name: 'Sketch1', plane: 'XY', sk: s }, { id: 'F2', t: 'extrude', name: 'Boss-Extrude1', sketch: 'F1', end: 'blind', d: h }] }); };

ok(/Library/.test(btn('#bComp').textContent), 'the line has a Library button for the Library environment');

// ---- the rail and the carriage, mated in the Assembly: one linear DOF left
btn('#bAsm').click();
const fi = btn('#fAsmIns');
pick(fi, 'rail.part.json', box('Rail', 200, 40, 20));
await until(() => S.doc.items.length === 1 && built());
pick(fi, 'carriage.part.json', box('Carriage', 40, 40, 20));
await until(() => S.doc.items.length === 2 && built());
const [rail, car] = S.doc.items;
ok(rail.fixed && !car.fixed && S.dof[car.id].n === 6, 'the rail is fixed and the carriage has 6 free DOF');
const mate = (a, b) => { A.openMate(); A.mateClick(a); A.mateClick(b); A.mateOK(); A.mateCancel(); };
mate(pickOn(car.id, f => f.k === 'plane' && f.n[2] < -0.9), pickOn(rail.id, f => f.k === 'plane' && f.n[2] > 0.9));
mate(pickOn(car.id, f => f.k === 'plane' && f.n[1] < -0.9), pickOn(rail.id, f => f.k === 'plane' && f.n[1] < -0.9));
await until(() => S.dof[car.id] && S.dof[car.id].n === 1);
ok(S.dof[car.id].n === 1 && S.dof[car.id].free[0].k === 'lin' && near(Math.abs(S.dof[car.id].free[0].axis[0]), 1), 'on the rail top and side, only sliding along X is free');
ok(vis(btn('#bAsmLib')), 'the Assembly shows Add Motion');
S.doc.title = 'Rail slide';
const n0 = saved.length;
btn('#bSave').click();
const asmText = await (await file(n0 + 1)).text();
btn('#bAsmStep').click();
const stepText = await (await file(n0 + 2)).text();
ok(JSON.parse(asmText).kind === 'assembly' && /ISO-10303-21/.test(stepText), 'the assembly is saved as .asm.json and exported as STEP');

// ---- Add Motion: the assembly goes to the Library environment
btn('#bAsmLib').click();
await until(() => S.doc.items.length === 2 && built());
ok(S.design.env === 'comp' && !d.body.classList.contains('asm') && vis(btn('.dsgtag.comp-only')) && /Library/.test(btn('.dsgtag.comp-only').textContent), 'Add Motion opens the Library environment');
ok(S.doc.title === 'Rail slide' && S.doc.items.length === 2 && S.doc.mates.length === 2 && !S.doc.drivers.length, 'with the assembly\'s parts and mates, and no motion yet');
const car2 = S.doc.items.find(i => !i.fixed);
await until(() => S.dof[car2.id] && S.dof[car2.id].n === 1);
ok(vis(btn('#bAsmIns')) && vis(btn('#bDsgSave')) && vis(btn('#mm')), 'it has Insert Part, Save to Library and the Simulation group');
ok(d.querySelector('#libList [data-aopen]') && d.querySelector('#libList [data-afile]') && d.querySelector('#libList [data-part]'), 'the left panel offers Open an assembly, a part file and the Part Templates');
A.select(car2.id);
ok(d.querySelector('#pane [data-pa="adddrv:0"]') && /1 of 6 degrees of freedom/.test(d.getElementById('pane').textContent), 'the carriage lists its free DOF with Add motion');
ok(A.partAction('adddrv:0') && S.doc.drivers.length === 1 && S.doc.drivers[0].k === 'lin', 'a linear motion is added on the free DOF');
const dv = S.doc.drivers[0];
ok(setF(`drv.${dv.id}.A`, '0') && setF(`drv.${dv.id}.B`, '150') && setF(`drv.${dv.id}.v`, '200'), 'its limits and speed are set in the panel');
ok(S.doc.drivers[0].A === 0 && S.doc.drivers[0].B === 150 && S.doc.drivers[0].v === 200, 'the motion keeps 0 … 150 mm at 200 mm/s');

// ---- preview: Play moves the carriage within its limits, Reset puts it back
const x0 = wx(car2.id).x;
A.play(); A.advance(0.4);
ok(wx(car2.id).x - x0 > 30, `Play slides the carriage: ${(wx(car2.id).x - x0).toFixed(1)} mm`);
let mn = 1e9, mx = -1e9; for (let k = 0; k < 120; k++) { A.advance(0.05); const x = wx(car2.id).x - x0; mn = Math.min(mn, x); mx = Math.max(mx, x); }
ok(mn > -0.5 && mx < 150.5 && mx > 140, `the travel stays within 0 … 150 mm: ${mn.toFixed(1)} … ${mx.toFixed(1)}`);
A.play(); A.resetSim(); await sleep(50);
ok(Math.abs(wx(car2.id).x - x0) < 0.01, 'Reset puts the carriage back');

// ---- save the component file and save to the library
const n1 = saved.length;
btn('#bSave').click();
const compO = JSON.parse(await (await file(n1 + 1)).text());
ok(compO.kind === 'component' && compO.drivers.length === 1 && Object.keys(compO.parts || {}).length === 2, 'Save writes a .component.json with its motion and both part files');
const lineN = (S.design.line.items || []).length;
btn('#bDsgSave').click(); await sleep(50);
ok(S.mode === 'line' && S.doc.items.length === lineN, 'Save to Library goes back to the line');
const ent = A.libList().find(c => c.name === 'Rail slide');
ok(ent && ent.src === 'local' && ent.def.items.every(i => i.type === 'cad') && ent.def.drivers.length === 1 && Object.keys(ent.srcs || {}).length === 2, 'the library entry has the parts, the motion and both part files');
await A.cadSrc.srcsSaved();
ok(JSON.parse(w.localStorage.getItem('vsim3d-lib')).components.some(c => c.name === 'Rail slide') && Object.keys(ent.srcs).every(k => JSON.parse(w.localStorage.getItem('vsim3d-srcs'))[k]), 'it is kept in this browser, its part files once, with the part sources');
ok(d.querySelector(`#libList [data-lib="${ent.id}"]`), 'it is listed in My Components');

// ---- in the line: built from the kernel and moving with the line
const sub = () => { const c = S.doc.items[S.doc.items.length - 1]; return c && c.type === 'custom' && W.rt.get(c.id).mov.sub; };
const subBuilt = () => { const s = sub(); return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };
clickEnt(`[data-lib="${ent.id}"]`);
await until(subBuilt);
ok(subBuilt(), 'placed in the line, its rail and carriage are built from their part files');
const sb = sub(), scid = sb.doc.items.find(i => !i.fixed).id, p0 = sb.rt.get(scid).g.position.x;
A.play(); A.advance(0.5); const p1 = sb.rt.get(scid).g.position.x; A.play(); A.resetSim(); await sleep(50);
ok(p1 - p0 > 30, `its carriage slides in the line simulation: ${(p1 - p0).toFixed(1)} mm`);
const n2 = saved.length;
btn('#bSave').click();
const lineO = JSON.parse(await (await file(n2 + 1)).text());
ok(Object.keys(lineO.parts || {}).length === 2, 'the line file carries the part files of the component placed in it');

// ---- Export Library, then Import it in a browser that has none of it
const n3 = saved.length;
btn('#lExport').click();
const libText = await (await file(n3 + 1)).text(), libO = JSON.parse(libText);
const ex = libO.components.find(c => c.name === 'Rail slide');
ok(ex && Object.keys(ex.srcs || {}).length === 2, 'Export Library writes components.json with the part files of each component');
d.querySelector(`[data-ldel="${ent.id}"]`).click();
[...d.querySelectorAll('#mbox .mf button')].find(b => b.textContent === 'Delete').click(); await sleep(50);
ok(!A.libList().some(c => c.id === ent.id), 'Delete removes the component from the library');
A.cadSrc.SRC.clear(); A.cadReg.MESH.clear();
pick(btn('#fLib'), 'components.json', libText); await sleep(100);
const back = A.libList().find(c => c.name === 'Rail slide');
ok(back && Object.keys(back.srcs).every(k => A.cadSrc.getSrc(k)), 'Import brings it back with its part files');
clickEnt(`[data-lib="${back.id}"]`);
await until(subBuilt);
ok(subBuilt(), 'and it is built again with nothing cached');

// ---- the Library environment opens an .asm.json and a multi-body STEP file
btn('#bComp').click();
ok(S.mode === 'design' && S.design.env === 'comp', 'Library opens the Library environment');
A.cadSrc.SRC.clear(); A.cadReg.MESH.clear();
btn('#bOpen').click();
pick(btn('#fComp'), 'rail-slide.asm.json', asmText);
await until(() => S.doc.items.length === 2 && built() && S.dof[S.doc.items[1].id] && S.dof[S.doc.items[1].id].n === 1);
ok(S.doc.title === 'Rail slide' && S.doc.mates.length === 2 && !S.doc.drivers.length && S.dof[S.doc.items[1].id].n === 1, 'Open takes an .asm.json: its parts, mates and the free DOF, ready for motion');
pick(btn('#fComp'), 'rail-slide.step', stepText);
await until(() => S.doc.title === 'rail-slide' && S.doc.items.length === 2 && built());
const [s0, s1] = S.doc.items;
ok(s0.fixed && !s1.fixed, 'a STEP file with two bodies opens as two parts, the first fixed · ' + S.doc.items.map(i => i.name + " " + i.pos + " r" + i.rot).join(" | "));
const bb = i => A.cadReg.bodiesOf(i.src)[i.body].bbox;
ok(near(bb(s0)[1][0] - bb(s0)[0][0], 200) && near(s0.pos[2] + bb(s0)[1][2], 20) && near(s1.pos[2] + bb(s1)[0][2], 20) && near(s1.pos[0], 240), 'read with its assembly structure: the rail is 200 mm long and the carriage sits on top of it, where the assembly placed it');
ok(S.dof[s1.id] && S.dof[s1.id].n === 6, 'the carriage is free until it is mated');
pick(btn('#fComp'), 'rail.part.json', box('Rail', 200, 40, 20)); await sleep(50);
ok(/part file/.test(toastT()) && S.doc.items.length === 2, 'a part file is not opened as a component: Insert Part takes it');
pick(btn('#fComp'), 'notes.json', '{"hello":1}'); await sleep(50);
ok(/opens .asm.json, STEP and .component.json/.test(toastT()), 'a JSON that is not an assembly or a component is refused');
pick(fi, 'pin.part.json', box('Block', 20, 20, 20));
await until(() => S.doc.items.length === 3 && built());
ok(S.doc.items[2].type === 'cad' && S.doc.items[2].name === 'Block' && S.dof[S.doc.items[2].id].n === 6, 'Insert Part adds a part file in the Library environment too');
btn('#bDsgClose').click();
ok(S.mode === 'line', 'Back to Line');

ok(!errs.length, 'no errors in the page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
cw.stop();
w.close(); process.exit(process.exitCode || 0);
