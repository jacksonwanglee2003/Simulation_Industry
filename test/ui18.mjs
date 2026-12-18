// Mouse in the graphics area, as in SolidWorks: one wheel notch zooms about 15 % at the depth of the model under
// the cursor (else the middle of the model, never the floor right in front of the camera), pan follows the
// cursor at that depth, and a button let go outside the page no longer leaves the view turning or panning
// by itself. Near and far clipping follow the zoom.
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
    Object.defineProperty(c, 'clientHeight', { value: 700 }); Object.defineProperty(c, 'clientWidth', { value: 1000 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const wait = ms => new Promise(r => setTimeout(r, ms));
await wait(300);
const A = w.__app, S = A.S, cam = A.camera, ctl = A.controls;
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
const wheel = (x, y, dy, mode = 0) => cv.dispatchEvent(new w.WheelEvent('wheel', { clientX: x, clientY: y, deltaY: dy, deltaMode: mode, bubbles: true, cancelable: true }));
const near = (a, b, t) => Math.abs(a - b) <= t;
const snap = () => ({ p: cam.position.clone(), q: cam.quaternion.clone(), t: ctl.target.clone() });
const same = (a, b) => a.p.distanceTo(b.p) < 1e-6 && Math.abs(a.q.dot(b.q)) > 1 - 1e-9;
const fwdDepth = p => p.clone().sub(cam.position).dot(cam.getWorldDirection(p.clone()));

// a small layout: one conveyor in the middle of the floor
if (!S.doc.items.length) A.addPreset(A.PRESETS.conveyor);
A.view('iso'); await wait(50);
A.world.root.updateWorldMatrix(true, true);

// ---- one notch zooms about 15 %
// OrbitControls zooms inside the wheel event: the camera moves along the cursor ray by (1 - scale) of the
// depth our handler set, and the target ends up at the new depth.
function notch(x, y, dy, mode) {
  const p0 = cam.position.clone();
  wheel(x, y, dy, mode);
  const moved = cam.position.distanceTo(p0), d1 = cam.position.distanceTo(ctl.target);
  return d1 / (dy < 0 ? d1 + moved : d1 - moved);
}
const IN = Math.pow(0.95, 3);
let f = notch(500, 350, -100);
ok(near(f, IN, 0.01), `one wheel notch zooms in about 15 % (to ${(f * 100).toFixed(1)} %)`);
f = notch(500, 350, -3, 1);
ok(near(f, Math.pow(0.95, 3 * 0.99), 0.01), `a wheel that counts lines (Firefox) zooms the same (to ${(f * 100).toFixed(1)} %)`);
f = notch(500, 350, 100);
ok(near(f, 1 / IN, 0.01), `a notch the other way zooms out as much (to ${(f * 100).toFixed(1)} %)`);
f = notch(500, 350, 5000);
ok(f < 1.6, 'one huge wheel event is capped and does not jump');

{ // the wheel over the view toolbar zooms the view as well
  const hb = d.querySelector('#hud .hb'), p0 = cam.position.clone();
  hb.dispatchEvent(new w.WheelEvent('wheel', { clientX: 500, clientY: 30, deltaY: -100, bubbles: true, cancelable: true }));
  ok(cam.position.distanceTo(p0) > 1, 'the wheel over the view toolbar zooms the view');
}

// ---- zoom works at the depth of the model, not at the floor in front of the camera
A.view('iso'); await wait(50);
const center = cam.position.clone();
new (await import('three')).Box3().setFromObject(A.world.root).getCenter(center);
const dCenter = fwdDepth(center);
wheel(500, 695, 100); // bottom edge of the view: only the floor is there, close to the camera
const dTarget = fwdDepth(ctl.target);
ok(dTarget > dCenter * 0.6, `zoom over empty floor near the camera works at the model's depth (${dTarget.toFixed(0)} vs model ${dCenter.toFixed(0)} mm)`);
ctl.update();

// ---- pan at the model's depth: the model follows the cursor
A.view('iso'); await wait(50);
const scr = p => { cam.updateMatrixWorld(); const v = p.clone().project(cam); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; };
const [cx0, cy0] = scr(center);
cv.dispatchEvent(pe('pointerdown', 500, 695, { button: 2, buttons: 2 }));
cv.dispatchEvent(pe('pointermove', 600, 645, { button: -1, buttons: 2 }));
const [cx1, cy1] = scr(center);
ok(near(cx1 - cx0, 100, 25) && near(cy1 - cy0, -50, 25), `a right-drag of 100 px from empty floor moves the model about 100 px (moved ${(cx1 - cx0).toFixed(0)}, ${(cy1 - cy0).toFixed(0)})`);
cv.dispatchEvent(pe('pointerup', 600, 645, { button: 2, buttons: 0 }));
ok(!A.panState(), 'letting go of the right button ends the pan');

// ---- a pan whose release was lost ends on the next move with no button held
cv.dispatchEvent(pe('pointerdown', 400, 300, { button: 2, buttons: 2 }));
ok(!!A.panState(), 'right-drag starts a pan');
let s0 = snap();
cv.dispatchEvent(pe('pointermove', 700, 500, { button: -1, buttons: 0 }));
ok(!A.panState() && same(s0, snap()), 'a move with no button held after a lost release ends the pan and leaves the view alone');

// ---- the same for an orbit: OrbitControls no longer turns the view by itself
cv.dispatchEvent(pe('pointerdown', 980, 20, { button: 0, buttons: 1 }));
ok(ctl.state === 0 && ctl._pointers.length === 1, 'left-drag on empty space starts an orbit');
cv.dispatchEvent(pe('pointermove', 960, 30, { button: -1, buttons: 1 })); ctl.update();
s0 = snap();
// the release happens outside the page and is never heard; the mouse comes back with no button held
cv.dispatchEvent(pe('pointermove', 200, 600, { button: -1, buttons: 0 })); ctl.update();
ok(same(s0, snap()), 'after a lost release the view does not turn when the mouse comes back');
ok(ctl.state === -1 && ctl._pointers.length === 0, 'the orbit has ended');
ok(near(notch(500, 350, -100), IN, 0.01), 'the wheel zooms again afterwards');

// leaving the page ends an orbit too
cv.dispatchEvent(pe('pointerdown', 980, 20, { button: 0, buttons: 1 }));
w.dispatchEvent(new w.Event('blur'));
ok(ctl.state === -1 && ctl._pointers.length === 0, 'the page losing focus ends an orbit in progress');
d.dispatchEvent(pe('pointerup', 980, 20, { button: 0, buttons: 0 }));

// ---- clipping follows the zoom
A.view('iso'); await wait(50);
const dir = cam.position.clone().sub(ctl.target).normalize();
cam.position.copy(ctl.target).addScaledVector(dir, 3); ctl.update(); await wait(50);
ok(cam.near < 0.5, `zoomed right in, the near plane comes closer (${cam.near.toFixed(3)} mm)`);
cam.position.copy(ctl.target).addScaledVector(dir, 2e5); ctl.update(); await wait(50);
ok(cam.far >= 2e5 * 50, 'zoomed far out, the far plane goes further');
A.view('iso'); await wait(50);

ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit();
