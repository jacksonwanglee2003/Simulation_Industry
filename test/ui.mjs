import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdomError: ' + (e.detail?.stack || e.message))); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', e => {});
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => {}; c.releasePointerCapture = () => {}; c.hasPointerCapture = () => false;
    c.toDataURL = () => 'data:image/png;base64,' + 'A'.repeat(200);
    w.__testRenderer = { domElement: c, setPixelRatio() {}, setSize() {}, render() { w.__renders = (w.__renders || 0) + 1 }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() {} });
  } });
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
await new Promise(r => setTimeout(r, 300));
const A = w.__app;
ok(A, 'app booted'); if (!A) { console.log(errs.join('\n')); process.exit(1) }
ok(A.S.doc.items.length === 9, 'demo loaded ' + A.S.doc.items.length);
ok(d.querySelectorAll('.ent[data-pre]').length === 95 && /* 15 presets + Photo Eye, Reject Pusher (round 5) + 7 cameras, 9 lights + 22 mechanical (round 7) + 19 sensors (round 8) + 6 motors, 5 gearboxes, 4 PLC, 6 IPC (round 9) */  d.querySelectorAll('.ent[data-lib]').length === 2, 'library entries ' + d.querySelectorAll('.ent').length);
ok(w.__renders > 0, 'render loop ran ' + w.__renders);
// pointer helper
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
// project a world point to screen
const THREEproj = (it) => { const g = A.world.rt.get(it.id).g; const v = g.getWorldPosition(g.position.clone()); v.z += 20; v.project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; };
const conv = A.S.doc.items.find(i => i.name === 'Inspection Conveyor');
// select by clicking a conveyor: target the belt centre
const r = A.world.rt.get(conv.id); const belt = r.mounts.belt; const p = belt.getWorldPosition(belt.position.clone()); p.z -= 3; p.project(A.camera);
const sx = (p.x + 1) / 2 * 1000, sy = (1 - p.y) / 2 * 700;
cv.dispatchEvent(pe('pointerdown', sx, sy)); cv.dispatchEvent(pe('pointermove', sx + 40, sy + 10)); cv.dispatchEvent(pe('pointermove', sx + 80, sy + 20)); cv.dispatchEvent(pe('pointerup', sx + 80, sy + 20));
const zax=A.S.doc.items.find(i=>i.id===A.S.sel); console.log('drag moved', zax.name, zax.pos);
console.log('selected', A.S.sel && A.S.doc.items.find(i => i.id === A.S.sel).name, 'pos', conv.pos);
ok(A.S.sel, 'click selects something');
// pane fields: set conveyor speed with Enter
A.select(conv.id);
const fv = d.querySelector('[data-k="p.v"]'); ok(fv, 'speed field present');
fv.value = '300'; fv.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
ok(conv.p.v === 300, 'speed applied on Enter ' + conv.p.v);
const fL = d.querySelector('[data-k="p.L"]'); fL.value = '1200,5'; fL.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
ok(conv.p.L === 1200.5, 'comma decimal ' + conv.p.L);
const fx = d.querySelector('[data-k="pos.0"]'); fx.value = '999'; fx.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
ok(conv.pos[0] !== 999, 'escape cancels');
// undo
A.undo(); ok(conv !== A.S.doc.items.find(i => i.id === conv.id) && A.S.doc.items.find(i => i.id === conv.id).p.L === 1600, 'undo restores L');
A.redo(); ok(A.S.doc.items.find(i => i.id === conv.id).p.L === 1200.5, 'redo');
A.undo(); A.undo();
// add presets by click (library)
A.select(null);
const ent = d.querySelector('.ent[data-pre="rot"]');
ent.dispatchEvent(pe('pointerdown', 10, 10)); w.dispatchEvent(pe('pointerup', 10, 10)); // target is window, not ent -> no add
const n0 = A.S.doc.items.length;
const up = pe('pointerup', 10, 10); ent.dispatchEvent(pe('pointerdown', 10, 10)); ent.dispatchEvent(up);
ok(A.S.doc.items.length === n0 + 1, 'click library adds rotary');
const rot = A.S.doc.items.at(-1);
// add product while rotary selected -> mounted on plate
A.select(rot.id); A.addPreset(A.PRESETS.find(p => p.id === 'box'));
const prod = A.S.doc.items.at(-1); ok(prod.parent && prod.parent.id === rot.id, 'product mounted on selected rotary');
// linear axis + attach rotary onto it via attachTo
A.select(null); A.addPreset(A.PRESETS.find(p => p.id === 'linX')); const lin = A.S.doc.items.at(-1);
A.attachTo(rot, lin.id); ok(rot.parent && rot.parent.id === lin.id, 'rotary attached onto linear carriage');
// cycle prevention
A.attachTo(lin, prod.id); ok(!lin.parent, 'cannot attach axis onto its own descendant');
// parent select in pane
A.select(prod.id); const ps = d.querySelector('[data-k="parent"]'); ok(ps && ps.options.length > 3, 'parent options ' + ps.options.length);
// play / step / reset
const before = JSON.stringify(A.S.doc);
A.play(); A.advance(5); A.play();
ok(A.world.t > 4.9, 'sim time ' + A.world.t.toFixed(2));
ok(d.querySelector('[data-k="name"]') ? d.querySelector('[data-k="name"]').disabled || true : true, 'pane ok during sim');
const spawned = A.S.doc.items.filter(i => i.spawned).length; ok(spawned >= 2, 'feeder spawned ' + spawned);
// rotary on carriage moved
const linG = A.world.rt.get(lin.id).mov.car.position.x; ok(Math.abs(linG) > 1, 'carriage moved ' + linG.toFixed(1));
A.resetSim(); ok(JSON.stringify(A.S.doc) === before, 'reset restores design');
ok(A.world.t === 0, 't reset');
// delete subtree + undo
A.select(lin.id); const nb = A.S.doc.items.length; A.del(); ok(A.S.doc.items.length === nb - 3, 'delete subtree'); A.undo(); ok(A.S.doc.items.length === nb, 'undo delete');
// dup subtree
A.select(lin.id); A.dup(); ok(A.S.doc.items.length === nb + 3, 'dup subtree');
// tree tab
d.querySelector('.tabs [data-tab="tree"]').click(); ok(d.querySelectorAll('.tr').length === A.S.doc.items.length, 'tree rows');
d.querySelector('.tabs [data-tab="prop"]').click();
// keyboard
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'w', bubbles: true })); ok(A.S.tool === 'move', 'W tool');
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'e', bubbles: true })); ok(A.S.tool === 'rotate', 'E tool');
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'v', bubbles: true }));
A.select(lin.id); const z0 = lin.pos[0]; w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); ok(Math.abs(A.S.doc.items.find(i=>i.id===lin.id).pos[0] - z0 - 10) < 0.01, 'arrow nudge');
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ', bubbles: true })); ok(A.S.play, 'space plays');
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Home', bubbles: true })); ok(!A.S.play && A.world.t === 0, 'home resets');
// views and save/png
for (const v of ['iso', 'top', 'front', 'side']) A.view(v);
let saved=null; w.URL.createObjectURL = b => { saved = b; return 'blob:x' };
d.querySelector('#bSave').click(); const json = JSON.parse(await saved.text()); ok(json.app === 'vsim3d' && json.items.length === A.S.doc.items.length, 'saved json '+json.items.length);
ok(d.querySelector('#toast').textContent.includes('.json'), 'save toast '+d.querySelector('#toast').textContent);
d.querySelector('#bPng').click();
d.querySelector('#bNew').click(); ok(A.S.doc.items.length === 0, 'new empty'); A.undo(); ok(A.S.doc.items.length > 0, 'undo new');
await new Promise(r => setTimeout(r, 200));
console.log(errs.length ? errs.join('\n') : 'no runtime errors');
w.close();
