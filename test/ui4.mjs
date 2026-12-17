// Advanced Mates panel and English UI, driven through the DOM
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
const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const item = id => S.doc.items.find(i => i.id === id);
const wpos = id => { const v = A.world.root.position.clone(); A.world.rt.get(id).g.getWorldPosition(v); return v; };
const VI = /[ĂăĐđƠơƯưẠ-ỹàáâãèéêìíòóôõùúýÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝ]/;
const enter = el => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));


const settle = () => new Promise(r => setTimeout(r, 80));
function screenOf(v3) { A.camera.updateMatrixWorld(); const p = v3.clone().project(A.camera); return [(p.x + 1) / 2 * 1000, (1 - p.y) / 2 * 700]; }
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
function dragBy(id, dxp, dyp) {
  const c = wpos(id); c.z += 40; const [sx, sy] = screenOf(c);
  cv.dispatchEvent(pe('pointerdown', sx, sy)); cv.dispatchEvent(pe('pointermove', sx + dxp / 2, sy + dyp / 2)); cv.dispatchEvent(pe('pointermove', sx + dxp, sy + dyp)); cv.dispatchEvent(pe('pointerup', sx + dxp, sy + dyp));
}
d.querySelector('#bNew').click();
A.addPreset(A.PRESETS.find(p => p.id === 'base')); const base = S.doc.items.at(-1); base.pos = [-800, 0, 0]; A.world.place(base);
A.select(null); A.addPreset(A.PRESETS.find(p => p.id === 'box')); const bx = S.doc.items.at(-1);
bx.pos = [0, 0, 0]; bx.rot = [0, 0, 0]; bx.parent = null; A.world.rebuild(); A.select(bx.id);
const plane = v => { A.view(v); return A.dragPlane().l; };
ok(plane('top') === 'XY', 'top view drags on X and Y');
ok(plane('front') === 'XZ', 'front view drags on X and Z');
ok(plane('side') === 'YZ', 'side view drags on Y and Z');
ok(plane('iso') === 'XY', 'default iso view still slides on the floor');
// front view: drag up and right -> Z and X change, Y stays
A.view('front'); await settle(); let p0 = wpos(bx.id);
dragBy(bx.id, 80, -60); let p1 = wpos(bx.id);
ok(p1.z - p0.z > 20 && p1.x - p0.x > 20 && Math.abs(p1.y - p0.y) < 0.01, `front view: dx=${(p1.x - p0.x).toFixed(0)} dz=${(p1.z - p0.z).toFixed(0)} dy=${(p1.y - p0.y).toFixed(2)}`);
ok(/Drag plane XZ/.test(d.querySelector('#co').textContent), 'status bar names the drag plane: ' + d.querySelector('#co').textContent);
ok(Math.abs(item(bx.id).pos[2] - Math.round(item(bx.id).pos[2] / 10) * 10) < 0.01, 'snaps to 10 mm on Z');
A.undo(); ok(Math.abs(wpos(bx.id).z - p0.z) < 0.01, 'Ctrl+Z puts it back');
// side view: Y and Z change, X stays
A.view('side'); await settle(); p0 = wpos(bx.id);
dragBy(bx.id, 70, -50); p1 = wpos(bx.id);
ok(Math.abs(p1.y - p0.y) > 20 && p1.z - p0.z > 20 && Math.abs(p1.x - p0.x) < 0.01, `side view: dy=${(p1.y - p0.y).toFixed(0)} dz=${(p1.z - p0.z).toFixed(0)} dx=${(p1.x - p0.x).toFixed(2)}`);
// top view: Z stays
A.view('top'); await settle(); p0 = wpos(bx.id);
dragBy(bx.id, 60, 40); p1 = wpos(bx.id);
ok(Math.abs(p1.z - p0.z) < 0.01 && Math.hypot(p1.x - p0.x, p1.y - p0.y) > 20, 'top view keeps the height');
// a mate still wins: product coincident on the base top can't be lifted
A.select(bx.id); key('m');
A.mateClick({ id: bx.id, mi: 0, k: 'plane', n: [0, 0, -1] }); A.mateClick({ id: base.id, auto: 'up', grp: 'top' });
d.querySelector('#mOK').click(); key('Escape');
A.view('front'); await settle(); const zc = wpos(bx.id).z;
dragBy(bx.id, 60, -80);
ok(Math.abs(wpos(bx.id).z - zc) < 0.3, 'a Coincident mate keeps it on the base while dragging in front view');
// fixed part does not move
A.setFixed(item(bx.id), true); p0 = wpos(bx.id); dragBy(bx.id, 60, -60); ok(wpos(bx.id).distanceTo(p0) < 0.01, 'fixed part stays put');
ok(!errs.length, 'no runtime errors ' + errs.join('\n'));
w.close(); process.exit(process.exitCode || 0);
