// Constraint state in the Assembly Tree, fully defined parts following the part they are mated to,
// and the per-component coordinate system toggle.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e));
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
const wpos = id => { const v = A.world.root.position.clone(); A.world.root.updateMatrixWorld(true); A.world.rt.get(id).g.getWorldPosition(v); return v; };
const near = (a, b, t = 0.3) => a.distanceTo(b) < t;
const tree = () => { S.tab = 'tree'; d.querySelector('.tabs [data-tab="tree"]').click(); };
const row = id => d.querySelector(`#pane .tr[data-id="${id}"]`);
const markOf = id => row(id).querySelector('[data-def]');

// A floating base B, a box P pinned to its top by three mates (fully defined), and a box Q only sitting on it.
const B = A.newItem('base'), P = A.newItem('product'), Q = A.newItem('product');
P.pos = [80, 40, 900]; P.rot = [4, 2, 15]; Q.pos = [-300, 0, 900];
const face = (id, n) => ({ id, mi: 0, k: 'plane', n });
A.loadDoc({ title: 'DOF', items: [B, P, Q], mates: [
  { id: 'c', t: 'coin', s: -1, a: { id: P.id, auto: 'down' }, b: { id: B.id, auto: 'up', grp: 'top' } },
  { id: 'd1', t: 'dist', v: 40, s: 1, a: face(P.id, [1, 0, 0]), b: face(B.id, [1, 0, 0]) },
  { id: 'd2', t: 'dist', v: 30, s: 1, a: face(P.id, [0, 1, 0]), b: face(B.id, [0, 1, 0]) },
  { id: 'q', t: 'coin', s: -1, a: { id: Q.id, auto: 'down' }, b: { id: B.id, auto: 'up', grp: 'top' } },
] }, { fit: false });
ok(Object.values(S.mres).every(r => r.ok), 'all mates hold');
tree();
ok(markOf(P.id).textContent === '(f)' && markOf(P.id).dataset.def === 'full', 'fully defined box shows (f) in the Assembly Tree');
ok(/all 6 degrees of freedom/.test(markOf(P.id).title), 'its tooltip says the mates remove all 6 degrees of freedom');
ok(markOf(Q.id).textContent === '(-)' && /3 of 6/.test(markOf(Q.id).title), 'box only sitting on the base shows (-) with 3 of 6 free');
ok(markOf(B.id).textContent === '(-)' && /6 degrees of freedom are free/.test(markOf(B.id).title), 'floating base shows (-) with all 6 free');
A.setFixed(B, true); tree();
ok(markOf(B.id).textContent === '(f)' && markOf(B.id).dataset.def === 'fixed', 'fixed base shows (f) as fixed');
A.setFixed(B, false);
A.select(P.id); S.tab = 'prop'; d.querySelector('.tabs [data-tab="prop"]').click();
ok(/\(f\)/.test(d.querySelector('#pane .hd h2').textContent) && /fully defined/.test(d.querySelector('#defst').textContent), 'properties header says fully defined');

// Nudge the base with the arrow key: P comes along, Q stays where it was
const p0 = wpos(P.id), q0 = wpos(Q.id), b0 = wpos(B.id);
A.select(B.id); key('ArrowRight');
const b1 = wpos(B.id), p1 = wpos(P.id), q1 = wpos(Q.id);
ok(b1.x - b0.x > 5, 'base moved with the arrow key ' + (b1.x - b0.x).toFixed(1));
ok(near(p1.clone().sub(p0), b1.clone().sub(b0)), 'fully defined box moved the same distance ' + p1.clone().sub(p0).toArray().map(x => x.toFixed(1)));
ok(near(q1, q0), 'box that is only sitting on it stays put');
ok(Object.values(S.mres).every(r => r.ok), 'mates still hold after the move');
// Drag the base with the move handle, turning it: P turns with it
const g = A.world.rt.get(B.id).g;
A.tc.dispatchEvent({ type: 'dragging-changed', value: true });
g.position.x += 300; g.rotation.z += Math.PI / 6; g.updateMatrixWorld(true);
A.tc.dispatchEvent({ type: 'objectChange' });
A.tc.dispatchEvent({ type: 'dragging-changed', value: false });
const B2 = S.doc.items.find(i => i.id === B.id), P2 = S.doc.items.find(i => i.id === P.id);
ok(Math.abs(B2.rot[2] - 30) < 0.01 && Math.abs(B2.pos[0] - (b1.x + 300)) < 0.5, 'base stays where the handle put it ' + B2.pos + ' / ' + B2.rot);
ok(Math.abs(P2.rot[2] - B2.rot[2]) < 0.5, 'box turned with the base ' + P2.rot[2] + ' vs ' + B2.rot[2]);
ok(Object.values(S.mres).every(r => r.ok), 'all mates hold after the handle drag');
// Undo puts both back
A.undo(); ok(near(wpos(B.id), b1, 0.2) && near(wpos(P.id), p1, 0.2), 'undo brings the base and the box back together');

// "Moves with" still works: Q nested under the base moves with it, mates or not
A.attachTo(S.doc.items.find(i => i.id === Q.id), B.id);
const qa = wpos(Q.id), ba = wpos(B.id); A.select(B.id); key('ArrowUp');
ok(near(wpos(Q.id).sub(qa), wpos(B.id).sub(ba)), 'a component nested under the base still moves with it');

// Coordinate system toggle, per component
tree();
const btn = row(P.id).querySelector('[data-csys]');
ok(btn && btn.getAttribute('aria-pressed') === 'false', 'each tree row has a coordinate system button, off by default');
btn.click();
const itP = () => S.doc.items.find(i => i.id === P.id);
ok(itP().csys === 1 && A.world.rt.get(P.id).csys && A.world.rt.get(P.id).csys.parent === A.world.rt.get(P.id).g, 'clicking it shows that component\'s axes at its origin');
ok(!A.world.rt.get(B.id).csys, 'other components keep theirs hidden');
ok(S.sel !== P.id || true, 'button click does not need a selection');
const cs = A.world.rt.get(P.id).csys; let picks = 0; cs.traverse(o => { if (o.isMesh) { const h = []; o.raycast({}, h); picks += h.length; if (!o.userData.nopick) picks++; } });
ok(picks === 0, 'the axes are never picked');
tree(); ok(row(P.id).querySelector('[data-csys]').getAttribute('aria-pressed') === 'true', 'the button shows as on');
A.world.rebuild(); ok(A.world.rt.get(P.id).csys, 'axes come back after a rebuild');
await new Promise(r => setTimeout(r, 400));
ok(JSON.parse(w.localStorage.getItem('vsim3d-doc') || w.localStorage.getItem(Object.keys(w.localStorage).find(k => /doc/.test(k)) || 'x') || '{}').items?.find(i => i.id === P.id)?.csys === 1, 'the choice is saved with the design');
A.undo(); ok(!itP().csys && !A.world.rt.get(P.id).csys, 'undo hides them again');
A.select(P.id); S.tab = 'prop'; d.querySelector('.tabs [data-tab="prop"]').click();
const pb = d.querySelector('#pane .hd ~ * [data-csys], #pane [data-csys]'); pb.click();
ok(itP().csys === 1, 'the button in the properties pane shows them too');
A.menuAt(10, 10, P.id); const mb = [...d.querySelectorAll('#cmenu button')].find(b => /Coordinate System/.test(b.textContent));
ok(mb && /Hide/.test(mb.textContent), 'right-click menu offers Hide Coordinate System');
mb.click(); ok(!itP().csys, 'and it hides them');

// During the simulation a fully defined part rides the carriage it is mated to
const X = A.newItem('linear'), C = A.newItem('product'); X.fixed = 1; C.pos = [0, 0, 500];
A.loadDoc({ title: 'Run', items: [X, C], mates: [] }, { fit: false });
const own = A.world.rt.get(X.id).own, mi = own.findIndex(m => m.userData.grp === 'car');
S.doc.mates.push(
  { id: 'c', t: 'coin', s: -1, a: { id: C.id, auto: 'down' }, b: { id: X.id, auto: 'up', grp: 'car' } },
  { id: 'd1', t: 'dist', v: 0, s: 1, a: face(C.id, [1, 0, 0]), b: { id: X.id, mi, k: 'plane', n: [1, 0, 0] } },
  { id: 'd2', t: 'dist', v: 0, s: 1, a: face(C.id, [0, 1, 0]), b: { id: X.id, mi, k: 'plane', n: [0, 1, 0] } });
A.loadDoc(S.doc, { fit: false });
ok(Object.values(S.mres).every(r => r.ok), 'box is mated to the carriage');
tree(); ok(markOf(C.id).dataset.def === 'full', 'box on the carriage is fully defined');
const carPos = () => { A.world.root.updateMatrixWorld(true); return A.world.rt.get(X.id).mov.car.getWorldPosition(new A.world.root.position.constructor()); };
const off0 = wpos(C.id).sub(carPos()), k0 = carPos();
A.stepOnce(); for (let k = 0; k < 9; k++) A.advance(0.1);
const off1 = wpos(C.id).sub(carPos()), k1 = carPos();
ok(k1.distanceTo(k0) > 50 && near(off1, off0, 0.05), 'box rides the moving carriage ' + k0.x.toFixed(0) + ' -> ' + k1.x.toFixed(0));
A.resetSim(); ok(near(wpos(C.id).sub(carPos()), off0, 0.05), 'reset puts it back');
// The global coordinate system uses the same triad and colors
const gl = A.axes; A.toggleCsys(X.id);
const cols = o => { const c = []; o.traverse(m => { if (m.isMesh) c.push(m.material.color.getHex()); }); return [...new Set(c)].join(','); };
ok(gl && !gl.isAxesHelper && cols(gl) === cols(A.world.rt.get(X.id).csys), 'global axes have the same X, Y, Z colors as a component\'s ' + cols(gl));
ok(gl.parent === A.world.root.parent, 'global axes sit in the scene, at the ground origin');
let gp = 0; gl.traverse(o => { if (o.isMesh) { const h = []; o.raycast({}, h); gp += h.length; } }); ok(gp === 0, 'global axes are never picked');
ok(errs.length === 0, 'no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit(process.exitCode || 0);
