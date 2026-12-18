// Component Designer, component library (bundled JSON + browser changes) and the factory hall, driven through the DOM
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    c.toDataURL = () => 'data:image/png;base64,' + 'A'.repeat(200);
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
await new Promise(r => setTimeout(r, 300));
const A = w.__app, S = A.S;
const settle = () => new Promise(r => setTimeout(r, 60));
const item = id => S.doc.items.find(i => i.id === id);
const pe = (type, x, y) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
const clickEnt = sel => { const en = d.querySelector(sel); en.dispatchEvent(pe('pointerdown', 5, 5)); en.dispatchEvent(pe('pointerup', 5, 5)); };
const libIds = () => [...d.querySelectorAll('#libList [data-lib]')].map(e => e.dataset.lib);
const setF = (k, v) => { const el = d.querySelector(`[data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); return true; };
const wx = id => { const v = A.world.root.position.clone(); A.world.rt.get(id).g.getWorldPosition(v); return v; };

// the library file bundled into the app loads by default
ok(libIds().includes('slide-unit') && libIds().includes('rotary-table'), 'components.json loads by default: ' + libIds());
ok(A.libList().every(c => c.src === 'file'), 'bundled entries come from the file');
// the factory hall around the line, toggled from the status bar
ok(A.factory.group.visible && A.factory.group.children.length > 0, 'factory hall is shown around the line');
d.querySelector('[data-set="hall"]').click(); ok(!A.factory.group.visible && !S.set.hall, 'hall can be hidden');
d.querySelector('[data-set="hall"]').click(); ok(A.factory.group.visible, 'and shown again');

// open the Component Designer: the line is put aside
const lineN = S.doc.items.length, lineTitle = S.doc.title;
d.querySelector('#bComp').click(); await settle();
ok(S.mode === 'design' && d.body.classList.contains('design') && !S.doc.items.length, 'New Component opens an empty designer');
ok(!A.factory.group.visible, 'hall hidden while designing');
ok(d.querySelector('#libList [data-part="pRail"]') && !d.querySelector('#libList [data-lib]'), 'library shows part templates in the designer');
clickEnt('[data-part="pRail"]'); await settle();
const rail = { id: S.doc.items[0].id, ...S.doc.items[0] };
ok(rail && rail.type === 'part' && rail.fixed && rail.pos.every(x => x === 0), 'first part is fixed at the origin');
clickEnt('[data-part="pBox"]'); await settle();
const car = { id: S.doc.items[1].id, ...S.doc.items[1] };
ok(car && !car.fixed && S.dof[car.id] && S.dof[car.id].n === 6, 'second part is free with 6 DOF');
A.select(car.id); await settle();
ok(d.body.textContent.includes('Under defined · 6 DOF free'), 'properties show the DOF');
// mate the block onto the rail top and one side
A.openMate();
A.mateClick({ id: car.id, mi: 0, k: 'plane', n: [0, 0, -1], p: [0, 0, 0] });
A.mateClick({ id: rail.id, mi: 0, k: 'plane', n: [0, 0, 1], p: [0, 0, 30] });
A.mateOK(); await settle();
ok(S.dof[car.id].n === 3, 'on the rail top: 3 DOF left: ' + S.dof[car.id].free.map(f => f.label));
A.openMate();
A.mateClick({ id: car.id, mi: 0, k: 'plane', n: [0, -1, 0], p: [0, -50, 25] });
A.mateClick({ id: rail.id, mi: 0, k: 'plane', n: [0, -1, 0], p: [0, -20, 15] });
A.mateOK(); await settle();
const D = S.dof[car.id];
ok(D.n === 1 && D.free[0].k === 'lin' && Math.abs(Math.abs(D.free[0].axis[0]) - 1) < 1e-6, 'with a side mate only X is left: ' + D.free.map(f => f.label));
A.mateCancel(); A.select(car.id); await settle();
ok(d.body.textContent.includes('Under defined · 1 DOF free'), 'properties show 1 DOF');
// add a motion on the free DOF and set its limits and speed
ok(A.partAction('adddrv:0') && S.doc.drivers.length === 1, 'motion added on the free DOF');
const dv = S.doc.drivers[0];
ok(setF(`drv.${dv.id}.A`, '-100') && setF(`drv.${dv.id}.B`, '120') && setF(`drv.${dv.id}.v`, '200'), 'motion fields shown');
ok(S.doc.drivers[0].A === -100 && S.doc.drivers[0].B === 120 && S.doc.drivers[0].v === 200, 'limits and speed set');
// simulate before saving
const x0 = wx(car.id).x;
A.play(); A.advance(1.5);
const x1 = wx(car.id).x;
ok(Math.abs(x1 - x0) > 50, `simulation moves the block: ${(x1 - x0).toFixed(1)} mm`);
let mn = 1e9, mx = -1e9; for (let k = 0; k < 200; k++) { A.advance(0.05); const x = wx(car.id).x - x0; mn = Math.min(mn, x); mx = Math.max(mx, x); }
ok(mn > -100 - 220 - 1 && mx - mn <= 220 + 0.5, `travel stays within the limits: ${mn.toFixed(1)} … ${mx.toFixed(1)}`);
A.play(); A.resetSim(); await settle();
ok(Math.abs(wx(car.id).x - x0) < 0.01, 'reset puts the block back');
// save to the library: back to the line
S.doc.title = 'Test Slide';
d.querySelector('#bDsgSave').click(); await settle();
ok(S.mode === 'line' && S.doc.items.length === lineN && S.doc.title === lineTitle, 'Save to Library brings the line back');
const saved = A.libList().find(c => c.name === 'Test Slide');
ok(saved && saved.src === 'local' && saved.def.items.length === 2 && saved.def.drivers.length === 1 && saved.def.mates.length === 2, 'component saved with parts, mates and motion');
ok(libIds().includes(saved.id), 'it is listed in My Components');
ok(JSON.parse(w.localStorage.getItem('vsim3d-lib')).components.length === 1, 'kept in the browser');
// add it to the line: it is built and moves with the line
clickEnt(`[data-lib="${saved.id}"]`); await settle();
const comp = S.doc.items[S.doc.items.length - 1];
ok(comp.type === 'custom' && comp.lib === saved.id && A.world.rt.get(comp.id).own.length >= 2, 'component placed in the line');
const sub = A.world.rt.get(comp.id).mov.sub, cid = sub.doc.items.find(i => !i.fixed).id;
const p0 = sub.rt.get(cid).g.position.x;
A.play(); A.advance(1); const p1 = sub.rt.get(cid).g.position.x; A.play(); A.resetSim(); await settle();
ok(Math.abs(p1 - p0) > 30, 'its motion runs in the line simulation');
// edit a bundled component, then close without saving
d.querySelector('[data-ledit="slide-unit"]').click(); await settle();
ok(S.mode === 'design' && S.doc.items.length === 2 && S.doc.drivers.length === 1, 'Edit opens a library component in the designer');
const sc = S.doc.items.find(i => !i.fixed);
ok(S.dof[sc.id].n === 1, 'its carriage keeps one DOF');
d.querySelector('#bDsgClose').click(); await settle();
ok(S.mode === 'line' && S.doc.items.length === lineN + 1, 'Close returns to the line unchanged');
// delete from the library, after confirming
d.querySelector('[data-ldel="rotary-table"]').click();
ok(d.querySelector('#modal').classList.contains('open'), 'delete asks first');
[...d.querySelectorAll('#mbox .mf button')].find(b => b.textContent === 'Delete').click(); await settle();
ok(!libIds().includes('rotary-table') && JSON.parse(w.localStorage.getItem('vsim3d-lib')).deleted.includes('rotary-table'), 'deleted from the library');
d.querySelector(`[data-ldel="${saved.id}"]`).click();
[...d.querySelectorAll('#mbox .mf button')].find(b => b.textContent === 'Delete').click(); await settle();
ok(!A.libList().some(c => c.id === saved.id), 'own component deleted');
ok(S.doc.items.some(i => i.id === comp.id), 'copies already in the line stay');
// a draft is kept until it is saved
d.querySelector('#bComp').click(); await settle(); clickEnt('[data-part="pCyl"]'); await settle();
d.querySelector('#bDsgClose').click(); await settle();
d.querySelector('#bComp').click(); await settle();
ok(S.mode === 'design' && S.doc.items.length === 1 && S.doc.items[0].fixed, 'unsaved new component comes back as a draft');
d.querySelector('#bNew').click(); await settle();
ok(S.mode === 'design' && !S.doc.items.length, 'New in the designer starts an empty component');
d.querySelector('#bDsgClose').click(); await settle();
ok(S.mode === 'line' && S.doc.items.length === lineN + 1, 'line intact after all of that');
ok(!errs.length, 'no runtime errors ' + errs.join('\n'));
w.close(); process.exit(process.exitCode || 0);
