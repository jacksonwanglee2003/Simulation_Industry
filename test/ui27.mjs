// Library components as catalogue entries, on the real OpenCascade kernel: category, manufacturer, part
// number, tags and description kept with the component and searched in the library panel; a mounting
// face (the component's mate reference) that decides how it stands in the line; a version number on every
// save, and placed copies that offer to update to the newest version.
import { asmHarness } from './lib/asm-harness.mjs';
const H = await asmHarness({ env: 'bComp' });
const { A, S, d, w, ok, ins, part, rect, PL, mate, wpos, allOk, toastT, near, K } = H;
const W = A.world, field = (k, v) => { const el = d.querySelector(`#pane [data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); return true; };
const id = n => H.it(n).id;

// ---- a slide built lying on its side: the rail's front face is the one it should stand on
await ins(part('Rail', rect(0, 0, 200, 40), 20)); await ins(part('Carriage', rect(0, 0, 40, 40), 20));
mate([PL(id('Carriage'), 0, 0, -1), PL(id('Rail'), 0, 0, 1)]); mate([PL(id('Carriage'), 0, -1, 0), PL(id('Rail'), 0, -1, 0)]);
ok(allOk() && S.dof[id('Carriage')].n === 1, 'a rail and a carriage that slides on it');
A.select(id('Carriage')); A.partAction('adddrv:0');

// ---- its properties
A.select(null); S.tab = 'prop'; A.select(null);
ok(d.querySelector('#pane [data-k="meta.cat"]') && d.querySelector('#pane textarea[data-k="meta.desc"]'), 'the Library overview has Component Properties: category, manufacturer, part number, tags, description');
ok(field('meta.cat', 'Linear Axes') && field('meta.maker', 'ACME') && field('meta.pn', 'LS-200') && field('meta.tags', 'slide, rail, stroke 200') && field('meta.desc', 'Slide unit, 200 mm rail'), 'they are typed in');
ok(S.doc.meta.cat === 'Linear Axes' && S.doc.meta.pn === 'LS-200' && S.doc.meta.desc === 'Slide unit, 200 mm rail', 'and kept with the component');
A.undo(); ok(!S.doc.meta.desc, 'Undo takes the last one back'); A.redo();

// ---- the mounting face: right-click the rail's front face
A.view('front'); A.select(null);
const [mx, my] = H.scr3(H.pt(id('Rail'), [100, 0, 10]).toArray());
A.menuAt(mx, my);
const row = [...d.querySelectorAll('#cmenu button')].find(b => /Set as Mounting Face/.test(b.textContent));
ok(!!row, 'right-clicking a flat face of a part offers Set as Mounting Face');
row.click();
ok(S.doc.mount && S.doc.mount.part === id('Rail') && Math.abs(S.doc.mount.f.n[1] + 1) < 1e-6, 'the rail\'s front face is the mounting face');
A.select(null); ok(/Mounting face: Front face of Rail/.test(d.getElementById('pane').textContent), 'the overview names it');

// ---- save: a new library entry, version 1, standing on that face
S.doc.title = 'Side slide';
H.btn('#bDsgSave').click(); await H.sleep(50);
const ent = () => A.libList().find(c => c.name === 'Side slide');
ok(S.mode === 'line' && ent() && ent().v === 1 && ent().meta.maker === 'ACME' && ent().meta.cat === 'Linear Axes', 'saved as version 1 with its properties');
const sum = [...d.querySelectorAll('#libList details.cat summary span')].map(e => e.textContent);
ok(sum.includes('My Components · Linear Axes'), 'My Components groups it under its category: ' + sum.join(' / '));
const search = q => { const el = d.getElementById('q'); el.value = q; el.dispatchEvent(new w.Event('input')); return !!d.querySelector(`#libList [data-lib="${ent().id}"]`); };
ok(search('ls-200') && search('stroke') && search('acme') && !search('gripper'), 'the library search finds it by part number, tag and manufacturer');
search('');

// ---- in the line it stands on the mounting face
const sub = () => { const c = S.doc.items.at(-1); return c && c.type === 'custom' && W.rt.get(c.id).mov.sub; };
const subBuilt = () => { const s = sub(); return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };
const pe = t => { const e = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
const place = () => { const en = d.querySelector(`[data-lib="${ent().id}"]`); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
place(); await H.until(subBuilt);
const c1 = S.doc.items.at(-1);
ok(c1.libv === 1 && c1.brand === 'ACME' && c1.model === 'LS-200', 'the placed copy is version 1, with the maker and part number');
const sb = sub(), railSub = sb.doc.items.find(i => i.name === 'Rail');
const meshR = sb.rt.get(railSub.id).own.find(m => m.userData.cad); meshR.updateWorldMatrix(true, false);
const face = new H.V(0, -1, 0).transformDirection(meshR.matrixWorld);
ok(Math.abs(face.z + 1) < 1e-6, 'the rail\'s front face looks down in the line: the slide stands on it');
let zmin = Infinity; sb.root.updateMatrixWorld(true); sb.root.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) { const p = o.geometry.attributes.position, v = new H.V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); zmin = Math.min(zmin, v.z); } } });
ok(Math.abs(zmin) < 0.01, `and it stands on the floor (lowest point z ${zmin.toFixed(3)})`);

// ---- on a conveyor it goes on by that face too (SmartMate on the mounting face)
A.addPreset(A.PRESETS.find(p => p.id === 'conv'));
const conv = S.doc.items.at(-1); A.view('top'); A.select(null);
const cr = W.rt.get(conv.id); cr.g.updateMatrixWorld(true); const cc = new H.V(); cr.g.getWorldPosition(cc);
const [cx, cy] = H.scr3([cc.x, cc.y, 2000]);
const hit = A.pickFeat({ clientX: cx, clientY: cy }).h;
A.addPreset({ type: 'custom', name: ent().name, def: ent().def, lib: ent().id, libv: ent().v }, { hit });
await H.until(subBuilt);
const sm = S.doc.mates.at(-1);
ok(sm && sm.a.id === S.doc.items.at(-1).id && sm.a.grp === 'p:' + railSub.id && S.mres[sm.id] && S.mres[sm.id].ok, 'dropped on the conveyor, it is mated by the rail\'s mounting face, and the mate holds');

// ---- a newer version: edit, save, update the copies
d.querySelector(`[data-ledit="${ent().id}"]`).click(); await H.until(() => S.mode === 'design' && H.built());
ok(S.doc.meta && S.doc.meta.pn === 'LS-200' && S.doc.mount, 'Edit opens it with its properties and mounting face');
A.select(null); field('meta.desc', 'Slide unit, 200 mm rail, with a stop');
H.btn('#bDsgSave').click(); await H.sleep(50);
ok(ent().v === 2 && /with a stop/.test(ent().meta.desc), 'saving again makes version 2');
A.select(c1.id); S.tab = 'prop'; A.select(c1.id);
ok(/newer version/.test(d.getElementById('pane').textContent) && d.querySelector('#pane [data-libupd="all"]'), 'a placed copy says the library has a newer version, and offers to update every copy');
d.querySelector('#pane [data-libupd="all"]').click(); await H.until(subBuilt);
ok(S.doc.items.filter(i => i.type === 'custom').every(i => i.libv === 2), 'Update all brings both copies to version 2');
A.select(c1.id); ok(!/newer version/.test(d.getElementById('pane').textContent), 'and the notice goes');
A.undo(); ok(S.doc.items.filter(i => i.type === 'custom').every(i => i.libv === 1), 'Undo puts them back to version 1');

// ---- Export Library keeps all of it; Import keeps the version
const n0 = H.saved.length; d.getElementById('lExport').click();
const lib = JSON.parse(await (await H.file(n0 + 1)).text()), ex = lib.components.find(c => c.name === 'Side slide');
ok(ex && ex.v === 2 && ex.meta.cat === 'Linear Axes' && ex.def.mount && ex.def.mount.part, 'Export Library writes the version, the properties and the mounting face');
A.libDelete(ent().id);
const fl = d.getElementById('fLib'); Object.defineProperty(fl, 'files', { configurable: true, value: [{ name: 'components.json', text: async () => JSON.stringify(lib) }] }); fl.dispatchEvent(new w.Event('change')); await H.sleep(100);
ok(ent() && ent().v === 2 && ent().meta.pn === 'LS-200', 'Import brings it back as version 2 with its properties');
H.end();
