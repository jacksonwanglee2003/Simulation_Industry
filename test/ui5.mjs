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

const wheel = (x, y, dy) => cv.dispatchEvent(new w.WheelEvent('wheel', { clientX: x, clientY: y, deltaY: dy, deltaMode: 0, bubbles: true, cancelable: true }));
const frames = n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : w.requestAnimationFrame(f)); w.requestAnimationFrame(f); });
// demo scene, iso view; zoom in hard on a far part (this is what made pan crawl before)
A.view('iso'); await settle(); await frames(5);
const rt = S.doc.items.find(i => i.type === 'rotary');
const far = wpos(rt.id); far.z += 100;
let [fx, fy] = screenOf(far);
for (let k = 0; k < 25; k++) { wheel(fx, fy, -100); await frames(2); }
await frames(30);
const tdist = A.camera.position.distanceTo(A.controls.target);
const fwd = A.camera.getWorldDirection(far.clone());
const objDepth = wpos(rt.id).sub(A.camera.position).dot(fwd);
ok(tdist > objDepth * 0.3, `after zooming in the orbit target stays near the parts: target ${tdist.toFixed(0)} mm, part ${objDepth.toFixed(0)} mm`);
// right-drag 120 px: the part under the cursor follows the cursor
[fx, fy] = screenOf(far);
const tgt0 = A.controls.target.clone();
cv.dispatchEvent(pe('pointerdown', fx, fy, { button: 2, buttons: 2 }));
ok(A.panState() && A.panState().btn === 2, 'right button starts pan'); const grab = A.panState().p0.clone(); [fx, fy] = screenOf(grab);
for (let k = 1; k <= 6; k++) cv.dispatchEvent(pe('pointermove', fx + 20 * k, fy + 10 * k, { button: 2, buttons: 2 }));
cv.dispatchEvent(pe('pointerup', fx + 120, fy + 60, { button: 2, buttons: 0 }));
await frames(10);
let [gx, gy] = screenOf(grab);
ok(Math.hypot(gx - fx - 120, gy - fy - 60) < 1.5, `part stays under the cursor: moved ${(gx - fx).toFixed(1)}, ${(gy - fy).toFixed(1)} px for 120, 60`);
ok(!d.querySelector('#cmenu').classList.contains('open'), 'a right-drag does not open the menu');
ok(A.controls.target.distanceTo(tgt0) > 10, 'orbit target moved with the pan');
// right-click without moving still opens the menu
[fx, fy] = screenOf(wpos(rt.id));
cv.dispatchEvent(pe('pointerdown', fx, fy, { button: 2, buttons: 2 })); cv.dispatchEvent(pe('pointerup', fx, fy, { button: 2, buttons: 0 }));
ok(d.querySelector('#cmenu').classList.contains('open'), 'right-click still opens the menu');
key('Escape');
// middle drag pans the same way
[fx, fy] = screenOf(far);
cv.dispatchEvent(pe('pointerdown', fx, fy, { button: 1, buttons: 4 })); const grab2 = A.panState().p0.clone(); [fx, fy] = screenOf(grab2);
cv.dispatchEvent(pe('pointermove', fx - 50, fy + 30, { button: 1, buttons: 4 }));
cv.dispatchEvent(pe('pointerup', fx - 50, fy + 30, { button: 1, buttons: 0 }));
await frames(10); [gx, gy] = screenOf(grab2);
ok(Math.hypot(gx - fx + 50, gy - fy - 30) < 1.5, `middle drag pans too: ${(gx - fx).toFixed(1)}, ${(gy - fy).toFixed(1)}`);
ok(!A.panState(), 'pan ends on release');
// pan over empty floor far away still moves at the floor's speed
A.view('top'); await settle(); await frames(5);
ok(!errs.length, 'no runtime errors ' + errs.join('\n'));
w.close(); process.exit(process.exitCode || 0);
