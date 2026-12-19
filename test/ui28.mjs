// The refreshed look (after Open Industry Project): dark theme by default with a top-bar button back to light,
// kept in the browser; X/Y/Z fields with axis tags; eye and lock buttons on the tree rows; the roller conveyor
// (rollers that turn as the line runs, products carried on their top); the blue powder-coated frame as the new
// default colour, with old default colours upgraded.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
const mk = (pre) => new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    if (pre) pre(w);
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
  }
});
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let dom = mk();
let w = dom.window, d = w.document;
await sleep(300);
let A = w.__app, S = A.S;

// ---- theme
ok(d.documentElement.dataset.theme === 'dark', 'the app opens in the dark theme');
const bg0 = A.scene.background && A.scene.background.isTexture;
d.getElementById('bTheme').click();
ok(d.documentElement.dataset.theme === 'light' && w.localStorage.getItem('sim3d.theme') === 'light', 'the theme button switches to light and keeps the choice');
await sleep(20);
ok(bg0 && A.scene.background && A.scene.background.isTexture, 'the graphics area keeps its sky background in both themes');
d.getElementById('bTheme').click();
ok(d.documentElement.dataset.theme === 'dark' && w.localStorage.getItem('sim3d.theme') === 'dark', 'and back to dark');
d.getElementById('bTheme').click(); // leave it on light for the reload below
dom.window.close();
dom = mk(w2 => { w2.localStorage.setItem('sim3d.theme', 'light'); w2.localStorage.setItem('vsim3d-doc', JSON.stringify({ title: 'Old', items: [{ id: 'c1', type: 'conveyor', name: 'Old conveyor', color: '#b9c0c7', pos: [0, 0, 0], rot: [0, 0, 0], p: { L: 1000, W: 300, H: 750 } }], mates: [] })); });
w = dom.window; d = w.document; await sleep(300); A = w.__app; S = A.S;
ok(d.documentElement.dataset.theme === 'light', 'a page opened later starts in the theme chosen before');
ok(S.doc.items[0].color === '#56a7c8' && S.doc.items[0].p.style === 'belt', 'a conveyor saved with the old default grey opens blue, as a belt conveyor');

// ---- roller conveyor
A.loadDoc({ app: 'vsim3d', v: 2, title: 'Rollers', items: [], mates: [] });
const pr = A.PRESETS.find(p => p.id === 'convRoll');
ok(!!pr, 'the library has a Roller Conveyor');
A.addPreset(pr, [0, 0, 0]);
let conv = S.doc.items.find(i => i.type === 'conveyor');
const cv = () => S.doc.items.find(i => i.id === conv.id);
ok(conv && conv.p.style === 'roller' && conv.color === '#56a7c8', 'it is a roller conveyor with a blue powder-coated frame');
let r = A.world.rt.get(conv.id);
ok(r.mov.rollers && r.mov.rollers.isInstancedMesh && r.mov.rollers.count === Math.floor((1500 - 30) / 75) + 1, `${r.mov.rollers && r.mov.rollers.count} rollers at a 75 mm pitch`);
const belt = r.own.find(m => m.userData.belt);
ok(belt && belt.visible && belt.material.colorWrite === false, 'the conveying surface is still there to pick and mate to, but draws nothing over the rollers');
// a product on the rollers
const box = A.newItem('product', { name: 'Box' }); box.pos = [-500, 0, 0]; box.parent = { id: conv.id, mount: 'belt' }; S.doc.items.push(box);
A.loadDoc(S.doc); r = A.world.rt.get(conv.id);
const r0 = r.mov.rollers;
const ang = () => { const m = new (A.camera.matrix.constructor)(); r0.getMatrixAt(0, m); return Math.atan2(m.elements[8], m.elements[0]); };
const a0 = ang();
const x0 = A.world.rt.get(box.id).g.getWorldPosition(A.camera.position.clone()).x;
A.play(); A.advance(0.5);
ok(Math.abs(ang() - a0) > 2, 'the rollers turn while the line runs');
A.advance(0.5);
const x1 = A.world.rt.get(box.id).g.getWorldPosition(A.camera.position.clone()).x;
ok(x1 - x0 > 100, `the rollers carry the box ${(x1 - x0).toFixed(0)} mm in 1 s at 150 mm/s`);
A.play(); A.resetSim();
// switch the style back to a belt
S.tab = 'prop'; A.select(conv.id);
const sel = d.querySelector('#pane [data-k="p.style"]');
ok(!!sel, 'the Properties panel has a Style field');
sel.value = 'belt'; sel.dispatchEvent(new w.Event('change', { bubbles: true }));
r = A.world.rt.get(conv.id);
ok(cv().p.style === 'belt' && r.mov.tex && !r.mov.rollers, 'Style: Belt conveyor builds the belt again');
const own = r.own.length; sel.value = 'roller';
const sel2 = d.querySelector('#pane [data-k="p.style"]'); sel2.value = 'roller'; sel2.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(A.world.rt.get(conv.id).own.length === own, 'both styles have the same pickable faces, so mates keep their references');

// ---- XYZ fields with axis tags
S.tab = 'prop'; A.select(null); A.select(conv.id);
const tags = [...d.querySelectorAll('#pane .r3.xyz label.xt')].map(l => l.textContent);
ok(tags.join('') === 'XYZXYZ', 'Position and Rotation show X, Y and Z tags in front of their boxes');
ok(!!d.querySelector('#pane [data-k="pos.0"]') && !!d.querySelector('#pane [data-k="rot.2"]'), 'the boxes still edit pos and rot');

// ---- eye and lock on the tree rows
S.tab = 'tree'; A.select(null);
const eye = () => d.querySelector(`#pane [data-hide="${conv.id}"]`), lock = () => d.querySelector(`#pane [data-lock="${conv.id}"]`);
ok(eye() && lock(), 'each tree row has an eye and a lock');
eye().click();
ok(cv().hidden === 1 && !A.world.rt.get(conv.id).g.visible || A.world.rt.get(conv.id).own.every(m => !m.visible), 'the eye hides the conveyor');
ok(d.querySelector(`#pane .tr.hid[data-id="${conv.id}"]`) && eye().getAttribute('aria-pressed') === 'true', 'its row is greyed out and the eye shows it is hidden');
eye().click();
ok(!cv().hidden, 'clicking the eye again shows it');
lock().click();
ok(cv().fixed === 1 && lock().classList.contains('on'), 'the lock fixes it');
lock().click();
ok(!cv().fixed, 'and floats it again');
A.undo(); ok(cv().fixed === 1, 'Undo brings the fix back');

ok(errs.length === 0, 'no errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
process.exit();
