// GPU load: the viewport draws on demand (not every frame), the hidden factory hall frees its GPU memory,
// and shadows are off unless turned on, and never drawn outside Layout.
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
    w.__renders = 0;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { w.__renders++; }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const wait = ms => new Promise(r => setTimeout(r, ms));
await wait(300);
const A = w.__app, S = A.S, st = A.renderStats;
const cv = d.querySelector('#stage canvas');
ok(w.__renders > 0, 'the first frames are drawn when the app opens');

// ---- idle: frames keep running (cheap), draws stop
await wait(900);
let f0 = st.frames, r0 = w.__renders;
await wait(1000);
ok(st.frames - f0 > 20, 'the frame loop keeps running while idle (' + (st.frames - f0) + ' frames)');
ok(w.__renders - r0 <= 1, 'an idle app draws at most once a second, not every frame (' + (w.__renders - r0) + ' draws)');

// ---- each source of change wakes the drawing
async function wakes(what, act) {
  await wait(700); const r = w.__renders; act(); await wait(150);
  ok(w.__renders - r >= 3, what + ' draws again (' + (w.__renders - r) + ' draws)');
}
await wakes('turning the mouse wheel over the view', () => cv.dispatchEvent(new w.WheelEvent('wheel', { clientX: 500, clientY: 350, deltaY: -100, bubbles: true, cancelable: true })));
await wakes('a key press', () => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Shift', bubbles: true })));
await wakes('a change to the page', () => { const p = d.createElement('i'); d.body.appendChild(p); });
await wakes('a camera change made by code', () => A.view('top'));
await wakes('moving the mouse over the view', () => { const e = new w.MouseEvent('pointermove', { clientX: 400, clientY: 300, bubbles: true }); cv.dispatchEvent(e); });
const r1 = w.__renders; A.play(); await wait(1000);
ok(w.__renders - r1 > 20 && S.play, 'the simulation draws every frame while it plays (' + (w.__renders - r1) + ' draws)');
A.play(); await wait(900); const r2 = w.__renders; await wait(1000);
ok(!S.play && w.__renders - r2 <= 1, 'and stops drawing once it is paused');

// ---- shadows: off by default, never in Part / Assembly
const sun = A.scene.children.find(o => o.isDirectionalLight && o.shadow && o.shadow.mapSize.x > 0 && o.intensity > 1);
ok(S.set.shadow === 0 && !sun.castShadow, 'shadows are off by default');
ok(sun.shadow.mapSize.x <= 1024, 'the shadow map is 1024 px at most');
d.querySelector('[data-set="shadow"]').click(); await wait(30);
ok(S.set.shadow === 1 && sun.castShadow, 'the Shadows button turns them on in Layout');
A.openDesigner(); await wait(60);
ok(S.mode !== 'line' && !sun.castShadow, 'the designer draws no shadows');
A.closeDesigner(); await wait(60);
ok(S.mode === 'line' && sun.castShadow, 'Layout gets its shadows back');
d.querySelector('[data-set="shadow"]').click(); await wait(30);
ok(!sun.castShadow, 'and the button turns them off again');

// ---- the factory hall holds no GPU memory while hidden
const hall = A.factory.group;
const geoms = () => { let n = 0; hall.traverse(o => { if (o.geometry) n++; }); return n; };
ok(S.set.hall && hall.visible && geoms() > 5, 'the hall is built around the line (' + geoms() + ' meshes)');
let disposed = 0; hall.traverse(o => { if (o.geometry) o.geometry.addEventListener('dispose', () => disposed++); });
const n0 = geoms();
d.querySelector('[data-set="hall"]').click(); await wait(30);
ok(!hall.visible && geoms() === 0 && disposed === n0, 'hiding the hall frees its meshes (' + disposed + ' freed)');
d.querySelector('[data-set="hall"]').click(); await wait(30);
ok(hall.visible && geoms() === n0, 'showing it again builds it again');
A.openDesigner(); await wait(60);
ok(geoms() === 0, 'the designer frees the hall');
A.closeDesigner(); await wait(60);
ok(hall.visible && geoms() === n0, 'and Layout builds it again');

// ---- Part: the dimension labels it moves each draw do not count as changes
d.getElementById('bPart').click(); await wait(3200); // after the toast it shows has gone
const r3 = w.__renders; await wait(1000);
ok(S.mode === 'part' && w.__renders - r3 <= 1, 'Part draws nothing while idle (' + (w.__renders - r3) + ' draws)');
ok(geoms() === 0, 'the hall stays freed in Part');
d.getElementById('bPartClose').click(); await wait(60);
ok(S.mode === 'line' && geoms() === n0, 'closing Part builds the hall again');

ok(!errs.length, 'no errors: ' + errs.join(' | '));
process.exit();
