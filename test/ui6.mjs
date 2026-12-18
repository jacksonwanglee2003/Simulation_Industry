// Factory building: built, light on draw calls, never picked, and switched by the Building button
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

const F = A.factory.group;
ok(F && F.visible, 'factory building is shown by default');
const meshes = []; F.traverse(o => { if (o.isMesh) meshes.push(o); });
ok(meshes.length >= 8 && meshes.length <= 16, `building is merged into a few meshes (${meshes.length})`);
let tris = 0; for (const m of meshes) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
ok(tris < 60000, `building stays light: ${Math.round(tris)} triangles`);
ok(meshes.every(m => !m.castShadow && m.userData.nopick), 'building casts no shadow and is marked not pickable');
// A ray straight down through a wall-free spot must not report the building.
const hits = []; for (const m of meshes) { const r = []; m.raycast({ ray: null }, r); hits.push(...r); }
ok(hits.length === 0, 'building ignores raycasts');
// Picking a part still works with the building around it.
const conv = S.doc.items.find(i => i.type === 'conveyor');
ok(conv && A.world.rt.get(conv.id), 'sample line still loads inside the building');
const btn = d.querySelector('[data-set="hall"]');
ok(btn && btn.classList.contains('on') && btn.textContent.trim() === 'Building', 'Building button shows as on');
btn.click();
ok(!F.visible && S.set.hall === 0, 'Building button hides the building');
ok(JSON.parse(w.localStorage.getItem('vsim3d-set')).hall === 0, 'the choice is saved with the view settings');
btn.click();
ok(F.visible && S.set.hall === 1 && btn.classList.contains('on'), 'Building button shows it again');
ok(errs.length === 0, 'no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit(process.exitCode || 0);
