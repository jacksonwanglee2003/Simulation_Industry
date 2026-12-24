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
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const item = id => S.doc.items.find(i => i.id === id);
const byName = n => S.doc.items.find(i => i.name === n);
const V = () => A.world.root.position.clone();
function screenOf(v3) { A.camera.updateMatrixWorld(); const p = v3.clone().project(A.camera); return [(p.x + 1) / 2 * 1000, (1 - p.y) / 2 * 700]; }
function wpos(id) { const v = V(); A.world.rt.get(id).g.getWorldPosition(v); return v; }
function rclick(x, y) { cv.dispatchEvent(pe('pointerdown', x, y, { button: 2, buttons: 2 })); cv.dispatchEvent(pe('pointerup', x, y, { button: 2, buttons: 0 })); }
const menuBtn = txt => [...d.querySelectorAll('#cmenu button')].find(b => b.textContent.includes(txt));

// ---- demo state
ok(S.doc.mates.length === 2, 'demo has 2 mates');
ok(S.doc.items.filter(i => i.fixed).length === 4, 'demo has 4 fixed parts');
ok(Object.values(S.mres).every(r => r.ok), 'demo mates satisfied');
d.querySelector('.tabs [data-tab="tree"]').click();
ok(d.querySelectorAll('.tr .fx').length === S.doc.items.length && [...d.querySelectorAll('.tr .fx')].filter(x => x.textContent === '(f)').length === 4, 'tree shows (f) and (-)');
ok(d.querySelectorAll('.tm').length === 2, 'tree mates folder lists 2');
d.querySelector('.tabs [data-tab="prop"]').click();

// ---- right-click a fixed conveyor: Float, then Fix again
A.view('top');
const conv = byName('Inspection Conveyor');
const bp = A.world.rt.get(conv.id).mounts.belt.getWorldPosition(V()); bp.z -= 3; bp.x += 300;
let [sx, sy] = screenOf(bp);
rclick(sx, sy);
ok(d.querySelector('#cmenu').classList.contains('open'), 'right-click opens menu');
ok(d.querySelector('#cmenu .mh').textContent.includes('Inspection Conveyor'), 'menu is for the conveyor: ' + d.querySelector('#cmenu .mh').textContent);
ok(menuBtn('Float'), 'fixed part offers Float');
menuBtn('Float').click();
ok(!conv.fixed && !d.querySelector('#cmenu').classList.contains('open'), 'float applied, menu closed');
rclick(sx, sy); menuBtn('Fix').click(); ok(conv.fixed === 1, 'fix applied from menu');
// right-drag (pan) must not open the menu
cv.dispatchEvent(pe('pointerdown', sx, sy, { button: 2, buttons: 2 })); cv.dispatchEvent(pe('pointerup', sx + 40, sy, { button: 2 }));
ok(!d.querySelector('#cmenu').classList.contains('open'), 'right-drag does not open menu');
// left-drag of a fixed part does nothing
const p0 = conv.pos.slice();
cv.dispatchEvent(pe('pointerdown', sx, sy)); cv.dispatchEvent(pe('pointermove', sx + 60, sy)); cv.dispatchEvent(pe('pointermove', sx + 120, sy)); cv.dispatchEvent(pe('pointerup', sx + 120, sy));
ok(JSON.stringify(conv.pos) === JSON.stringify(p0), 'fixed conveyor not dragged');
ok(d.querySelector('#toast').textContent.includes('is fixed'), 'toast explains fixed: ' + d.querySelector('#toast').textContent);
key('ArrowRight'); ok(JSON.stringify(conv.pos) === JSON.stringify(p0), 'fixed conveyor not nudged');
// Escape closes menu
rclick(sx, sy); key('Escape'); ok(!d.querySelector('#cmenu').classList.contains('open'), 'Esc closes menu');

// ---- drop a product on the belt: SmartMate + carried; then Fix it so it holds
A.select(null);
A.world.root.updateMatrixWorld(true);
const ray = new (A.camera.constructor.prototype.constructor === undefined ? Object : Object)();
const hitAt = (x, y) => A.pickFeat({ clientX: x, clientY: y });
const hb = hitAt(sx, sy); ok(hb && hb.h.object.userData.id === conv.id, 'raycast hits conveyor belt');
const nM = S.doc.mates.length;
A.addPreset(A.PRESETS.find(p => p.id === 'box'), { hit: hb.h });
const prod = S.doc.items.at(-1);
ok(prod.parent && prod.parent.id === conv.id && prod.parent.mount === 'belt', 'product on belt mount');
ok(S.doc.mates.length === nM + 1 && S.doc.mates.at(-1).t === 'coin', 'SmartMate coincident added');
ok(Math.abs(wpos(prod.id).z - conv.p.H) < 0.2 && S.mres[S.doc.mates.at(-1).id].ok, 'product sits on belt, z=' + wpos(prod.id).z.toFixed(2));
// fix via context menu on the product
const pp = wpos(prod.id); pp.z += prod.p.H / 2; [sx, sy] = screenOf(pp);
rclick(sx, sy); ok(d.querySelector('#cmenu .mh').textContent.includes(prod.name), 'menu on product');
ok(menuBtn('Fix') && menuBtn('Fix').textContent.includes('Hold it'), 'product Fix explains hold');
menuBtn('Fix').click(); ok(prod.fixed === 1 && prod.parent.id === conv.id, 'product fixed on the conveyor');
const x0 = prod.pos[0];
A.play(); A.advance(4); A.play();
ok(item(prod.id).pos[0] === x0, 'fixed product stays put while belt runs');
const others = S.doc.items.filter(i => i.spawned && i.parent && i.parent.id === conv.id);
console.log('  products behind it:', others.map(o => o.pos[0].toFixed(0)).join(', ') || 'none yet');
A.resetSim();
// float it: now it gets carried
A.setFixed(item(prod.id), false); A.play(); A.advance(1); A.play();
ok(item(prod.id).pos[0] > x0 + 100, 'floating product is carried ' + item(prod.id).pos[0].toFixed(0));
A.resetSim();

// ---- mate PropertyManager: product on a fixed base, distance 25 mm
d.querySelector('#bNew').click();
A.addPreset(A.PRESETS.find(p => p.id === 'base')); const base = S.doc.items.at(-1);
A.setFixed(base, true);
A.select(null); A.addPreset(A.PRESETS.find(p => p.id === 'box')); const bx = S.doc.items.at(-1);
bx.pos = [150, 900, 300]; bx.rot = [0, 0, 20]; A.world.place(bx); A.select(bx.id);
A.view('iso');
key('m'); ok(S.mate && d.querySelector('#mOK'), 'M opens mate panel');
ok(d.querySelectorAll('.mts button[disabled]').length === 8, 'types disabled until 2 picks (8 standard mates with Tangent)');
// pick a face by clicking the product in the viewport
const bc = wpos(bx.id); bc.z += 40; [sx, sy] = screenOf(bc);
cv.dispatchEvent(pe('pointerdown', sx, sy)); cv.dispatchEvent(pe('pointerup', sx, sy));
ok(S.mate.a && S.mate.a.id === bx.id, 'viewport click picks a face on the product: ' + d.querySelector('.fsel.a span').textContent);
// replace with the bottom face (as the user would after rotating the view)
A.mateClick(null); // nothing -> toast only
S.mate.a = null; A.mateClick({ id: bx.id, mi: 0, k: 'plane', n: [0, 0, -1] });
A.mateClick({ id: bx.id, mi: 0, k: 'plane', n: [0, 0, 1] }); ok(!S.mate.b, 'second pick on same part refused');
A.mateClick({ id: base.id, auto: 'up', grp: 'top' });
ok(S.mate.t === 'coin', 'default type coincident');
ok(d.querySelectorAll('.mts button:not([disabled])').length === 6, 'plane-plane allows 6 types');
ok(Math.abs(wpos(bx.id).z - base.p.H) < 0.2, 'preview moves product onto base z=' + wpos(bx.id).z.toFixed(2));
ok(d.querySelector('.mst').textContent.includes('Mate satisfied'), 'status satisfied');
d.querySelector('[data-mt="dist"]').click();
const dv = d.querySelector('[data-mk="dist"]'); ok(dv, 'distance value field'); dv.value = '25'; dv.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
ok(Math.abs(wpos(bx.id).z - base.p.H - 25) < 0.2, 'distance 25 previewed z=' + wpos(bx.id).z.toFixed(2));
key('Enter');
ok(S.doc.mates.length === 1 && S.doc.mates[0].t === 'dist' && S.doc.mates[0].v === 25, 'Enter commits mate');
ok(S.mate && !S.mate.a, 'panel stays open for next mate');
ok(item(bx.id).parent && item(bx.id).parent.id === base.id, 'moving part now follows the base');
key('Escape'); ok(!S.mate, 'Esc closes panel');
ok(Math.abs(wpos(bx.id).z - base.p.H - 25) < 0.2, 'result kept after closing');
// dragging the product keeps it at 25 mm (only slides on the plane)
A.select(bx.id);
const g0 = wpos(bx.id); const c0 = g0.clone(); c0.z += 20; [sx, sy] = screenOf(c0);
cv.dispatchEvent(pe('pointerdown', sx, sy)); cv.dispatchEvent(pe('pointermove', sx + 30, sy + 5)); cv.dispatchEvent(pe('pointermove', sx + 60, sy + 10)); cv.dispatchEvent(pe('pointerup', sx + 60, sy + 10));
const g1 = wpos(bx.id);
ok(Math.hypot(g1.x - g0.x, g1.y - g0.y) > 5 && Math.abs(g1.z - base.p.H - 25) < 0.2, 'drag slides on plane, gap stays 25');
// moving the base drags the product with it
A.setFixed(item(base.id), false); A.select(base.id); const bz = wpos(bx.id).x; key('ArrowRight'); ok(Math.abs(wpos(bx.id).x - bz - 10) < 0.2, 'product follows base');
// undo / redo of mate
const nU = S.doc.mates.length; A.undo(); A.undo(); A.undo(); A.undo();
ok(S.doc.mates.length === nU - 1, 'undo removes mate'); A.redo(); A.redo(); A.redo(); A.redo(); ok(S.doc.mates.length === nU, 'redo restores mate');
// edit from tree: change to coincident
d.querySelector('.tabs [data-tab="tree"]').click();
d.querySelector('.tm').click(); ok(S.mate && S.mate.editId, 'tree row opens mate for editing');
d.querySelector('[data-mt="coin"]').click(); d.querySelector('#mOK').click();
ok(S.doc.mates.length === 1 && S.doc.mates[0].t === 'coin', 'edited to coincident, no duplicate');
ok(Math.abs(wpos(bx.id).z - base.p.H) < 0.2, 'now sits on base');
d.querySelector('#mCancel').click(); ok(!S.mate, 'cancel closes');
// cancel restores
key('m'); A.mateClick({ id: bx.id, mi: 0, k: 'plane', n: [1, 0, 0] }); A.mateClick({ id: base.id, mi: 0, k: 'plane', n: [0, 1, 0] });
d.querySelector('[data-mt="para"]').click();
key('Escape'); ok(S.doc.mates.length === 1, 'Esc cancels pending mate');
// both fixed -> cannot solve message
A.setFixed(item(base.id), true); A.setFixed(item(bx.id), true);
key('m'); A.mateClick({ id: bx.id, mi: 0, k: 'plane', n: [1, 0, 0] }); A.mateClick({ id: base.id, mi: 0, k: 'plane', n: [1, 0, 0] });
d.querySelector('[data-mt="perp"]').click();
ok(d.querySelector('.mst').textContent.includes('Nothing can move'), 'both fixed explained');
d.querySelector('#mCancel').click(); A.setFixed(item(bx.id), false);
// delete mate from tree
d.querySelector('.tabs [data-tab="tree"]').click();
d.querySelector('.tm .x').click(); ok(S.doc.mates.length === 0, 'delete mate from tree');
A.undo(); ok(S.doc.mates.length === 1, 'undo delete mate');

// ---- rotary mated onto a linear carriage moves with it in the simulation
d.querySelector('#bNew').click();
A.addPreset(A.PRESETS.find(p => p.id === 'linX')); const lin = S.doc.items.at(-1); A.setFixed(lin, true);
A.select(null); A.addPreset(A.PRESETS.find(p => p.id === 'rotC')); const rt = S.doc.items.at(-1);
rt.pos = [0, 700, 0]; A.world.place(rt);
key('m'); A.mateClick({ id: rt.id, auto: 'down' }); A.mateClick({ id: lin.id, auto: 'up', grp: 'car' });
// add concentric so it is centred: plate axis to ... use coincident only, then OK
key('Enter'); key('Escape');
ok(item(rt.id).parent && item(rt.id).parent.id === lin.id && item(rt.id).parent.mount === 'car', 'rotary now rides the carriage');
const r0 = wpos(rt.id).x; A.play(); A.advance(2); A.play(); const r1 = wpos(rt.id).x;
ok(Math.abs(r1 - r0) > 50, 'rotary moves with carriage ' + (r1 - r0).toFixed(0) + ' mm');
A.resetSim(); ok(Math.abs(wpos(rt.id).x - r0) < 0.01, 'reset puts it back');
// dup copies the internal mate
A.select(lin.id); A.dup(); ok(S.doc.mates.length === 2, 'dup copies internal mate');
// delete removes mates
A.select(lin.id); A.del(); ok(S.doc.mates.length === 1, 'delete removes its mates');
// detach removes its mates and parent
const lin2 = S.doc.items.find(i => i.type === 'linear'), rt2 = S.doc.items.find(i => i.type === 'rotary');
A.select(rt2.id); key('u'); ok(!item(rt2.id).parent && S.doc.mates.length === 0, 'U detaches and drops its mates');
// play while panel open commits or cancels it
key('m'); A.mateClick({ id: rt2.id, auto: 'down' }); A.play(); ok(!S.mate && S.play, 'play closes incomplete mate panel'); A.play(); A.resetSim();
// save includes mates and fixed
let saved = null; w.URL.createObjectURL = b => { saved = b; return 'blob:x' };
A.select(rt2.id); A.setFixed(item(rt2.id), true);
d.querySelector('#bSave').click(); const json = JSON.parse(await saved.text());
ok(json.v === 2 && Array.isArray(json.mates) && json.items.some(i => i.fixed), 'saved json has mates array and fixed flag');
// fixed checkbox in pane
A.select(rt2.id); const ck = d.querySelector('[data-k="fixed"]'); ok(ck && ck.checked, 'pane shows fixed checkbox');
ck.checked = false; ck.dispatchEvent(new w.Event('change', { bubbles: true })); ok(!item(rt2.id).fixed, 'checkbox floats it');
// ribbon fix button
d.querySelector('#bFix').click(); ok(item(rt2.id).fixed === 1 && d.querySelector('#bFix span').textContent === 'Float', 'ribbon Fix toggles');
// empty-space menu
A.view('top'); rclick(5, 5); ok(menuBtn('New Mate'), 'empty space menu offers new mate'); key('Escape');
// demo again
d.querySelector('#bDemo').click(); ok(S.doc.mates.length === 2 && Object.values(S.mres).every(r => r.ok), 'demo reload ok');
A.play(); A.advance(20); A.play(); ok(S.doc.items.filter(i => i.spawned).length > 2, 'demo runs with mates'); A.resetSim();
await new Promise(r => setTimeout(r, 200));
console.log(errs.length ? errs.join('\n') : 'no runtime errors');
if (errs.length) process.exitCode = 1;
w.close();
