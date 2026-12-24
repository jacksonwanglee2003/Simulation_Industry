// Library round 2 — the library manager in the Layout's panel:
// - the list view stays the default; Grid shows My Components as a grid of bigger pictures, List goes back;
// - favourites: the star on a row, "★ Favourites" in the category list shows only them, kept in this browser;
// - Select: a check box on each row (clicking a row selects it instead of placing it), All, Export (one
//   library file with exactly those components), Delete (asks, then deletes them all), ★ for all of them;
// - Properties… edits name, category, tags, maker, part number and description, same version, and a
//   search finds the component by a tag.
import { asmHarness } from './lib/asm-harness.mjs';

let H = await asmHarness({ env: null });
let { A, S, d, w, ok } = H;
const L = A.library;
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const mbtn = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
const row = id => d.querySelector(`#libList [data-lib="${id}"]`);
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const clickRow = id => { const en = row(id); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); en.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const box = (x, y, z) => ({ type: 'part', name: 'Box', pos: [0, 0, 0], rot: [0, 0, 0], part: { w: x, d: y, h: z } });
const mk = (name, cat) => L.libSave({ name, def: { items: [box(40, 30, 20)], mates: [], drivers: [] }, meta: cat ? { cat } : {} });
await L.libReady();
const a = mk('Alpha', 'Grippers'), b = mk('Bravo', 'Grippers'), c = mk('Charlie', 'Bases');
A.renderLib ? A.renderLib() : d.getElementById('q').dispatchEvent(new w.Event('input'));
const mine = () => [...d.querySelectorAll('#libList details.cat.mine')];

// ---- list (default) and grid
ok(mine().length >= 2 && mine().every(x => !x.classList.contains('grid')) && d.getElementById('lView').textContent === 'Grid', 'My Components is a list by default, with a Grid button');
d.getElementById('lView').click();
ok(mine().every(x => x.classList.contains('grid')) && d.getElementById('lView').textContent === 'List', 'Grid shows My Components as a grid of bigger pictures');
ok(!!row(a.id) && !!row(c.id), 'with the same rows (drag, click, buttons)');
d.getElementById('lView').click();
ok(mine().every(x => !x.classList.contains('grid')), 'List goes back');

// ---- favourites
row(b.id).querySelector('[data-lfav]').click();
ok(L.libFav(b.id) && /★ Bravo/.test(row(b.id).textContent) && JSON.parse(w.localStorage.getItem('vsim3d-libfav')).includes(b.id), 'the star makes Bravo a favourite, kept in this browser');
const cat = d.getElementById('lCat'); cat.value = '★ Favourites'; cat.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(!!row(b.id) && !row(a.id) && !row(c.id), '★ Favourites in the category list shows only the favourites');
row(b.id).querySelector('[data-lfav]').click();
ok(!L.libFav(b.id) && /No favourites yet/.test(d.getElementById('libList').textContent), 'unstarred, the list says there are none');
d.getElementById('lCat').value = ''; d.getElementById('lCat').dispatchEvent(new w.Event('change', { bubbles: true }));

// ---- select several
d.getElementById('lPick').click();
ok(d.querySelectorAll('#libList [data-lsel]').length >= 3 && d.getElementById('lSelBar') && d.getElementById('lSelExp').disabled, 'Select puts a check box on each row; Export and Delete wait for a selection');
const n0 = S.doc.items.length;
clickRow(a.id);
ok(S.doc.items.length === n0 && d.querySelector(`#libList [data-lsel="${a.id}"]`).checked && /1 selected/.test(d.getElementById('lSelBar').textContent), 'in Select, clicking a row selects it instead of placing it');
const cb = d.querySelector(`#libList [data-lsel="${c.id}"]`); cb.checked = true; cb.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(/2 selected/.test(d.getElementById('lSelBar').textContent), 'the check box selects too');
let n = H.saved.length; d.getElementById('lSelExp').click();
const f = JSON.parse(await (await H.file(n + 1)).text());
ok(f.kind === 'library' && f.components.map(x => x.name).sort().join() === 'Alpha,Charlie', 'Export writes one library file with exactly the selected components');
d.getElementById('lSelFav').click();
ok(L.libFav(a.id) && L.libFav(c.id) && !L.libFav(b.id), '★ makes the selected ones favourites');
d.getElementById('lSelDel').click();
ok(modalOpen() && /these 2 components/.test(d.getElementById('mbox').textContent), 'Delete asks first, naming how many');
modalBtn(/^Delete 2$/).click();
ok(!A.libList().some(x => x.id === a.id || x.id === c.id) && A.libList().some(x => x.id === b.id) && !L.libFav(a.id), 'and deletes both (and their stars), Bravo stays');
d.getElementById('lSelAll').click();
ok([...d.querySelectorAll('#libList [data-lsel]')].every(x => x.checked), 'All selects every listed component');
d.getElementById('lPick').click();
ok(!d.querySelector('#libList [data-lsel]') && !d.getElementById('lSelBar'), 'Select again leaves the select mode');
clickRow(b.id); await H.sleep(30);
ok(S.doc.items.length === n0 + 1 && S.doc.items.at(-1).lib === b.id, 'and a click places a component again');

// ---- Properties…
row(b.id).querySelector('[data-lmore]').click(); mbtn(/^Properties/).click();
ok(modalOpen() && d.getElementById('mLibName').value === 'Bravo' && d.getElementById('mLib_cat').value === 'Grippers', 'Properties… shows the name and category');
d.getElementById('mLibName').value = 'Bravo jaw'; d.getElementById('mLib_tags').value = 'pneumatic, two-jaw'; d.getElementById('mLib_desc').value = 'A small parallel gripper.'; d.getElementById('mLib_maker').value = 'ACME'; d.getElementById('mLib_pn').value = 'PJ-20';
modalBtn(/^Save$/).click();
const bb = A.libList().find(x => x.id === b.id);
ok(bb.name === 'Bravo jaw' && bb.meta.tags === 'pneumatic, two-jaw' && bb.meta.desc === 'A small parallel gripper.' && bb.meta.maker === 'ACME' && bb.meta.pn === 'PJ-20' && bb.v === b.v, 'Save keeps name, tags, description, maker and part number, same version');
d.getElementById('q').value = 'two-jaw'; d.getElementById('q').dispatchEvent(new w.Event('input'));
ok(!!row(b.id) && /ACME PJ-20/.test(row(b.id).textContent), 'a search finds it by a tag; the row shows maker and part number');
d.getElementById('q').value = ''; d.getElementById('q').dispatchEvent(new w.Event('input'));
H.end();
