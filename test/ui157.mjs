// Agent C, UI round 2 (swarm/ui1, verification of B's T2 fix in src/ui/dialogs.js and context-menu.js): wherever a
// dialog is opened from (a library entry's right-click menu, a FeatureManager row's right-click menu, the 3D view's
// right-click menu by mouse and by the ContextMenu key, a ribbon button in Assembly and in Part) and however it is
// closed (Esc, Cancel, its main button, Enter in its field), the focus ends on a control that shows: the control the
// menu or the dialog was opened from when it still shows, the element made again in its place (a library entry
// re-drawn after Rename), else the 3D view; never the body, the closed menu, the closed dialog or a removed node.
// Also when the control is removed while the dialog is open (the component deleted, then Undo), and with a second
// dialog opened over the first (it gives the focus back to the first one's opener).
// The FeatureManager rows and the 3D view's item menu have no command that opens a dialog in Layout; there the test
// hands a real menu row the library's Rename… command (taken from the library's own menu), so the menu, the dialog
// and the focus code are the app's own. jsdom has no layout: getClientRects says an element shows unless it, or a
// parent, is hidden or display:none (as in ui152).
import { simPage } from './lib/sim-page.mjs';

const PART = JSON.stringify({ kind: 'part', name: 'Bracket', feats: [{ t: 'sketch', id: 's1', name: 'Sketch1', plane: 'XY' }, { t: 'extrude', id: 'e1', name: 'Boss-Extrude1', sk: 's1', d: 10 }] });
const P = await simPage({
  storage: { 'vsim3d-part': PART },
  setup(w) {
    w.__dlMode = 'ok'; w.__dlSaved = [];
    w.claude = { use: k => k === 'downloads' ? Promise.resolve({ save: f => { w.__dlSaved.push(f.filename); const m = w.__dlMode; return m === 'ok' ? Promise.resolve() : Promise.reject({ code: m }); } }) : null };
    const shows = el => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { if (n.hidden) return false; const cs = w.getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
    w.HTMLElement.prototype.getClientRects = function () { return shows(this) ? [{ width: 10, height: 10 }] : []; };
  },
});
const { ok, sim, d, w, S, A, key } = P;
const $ = s => d.querySelector(s);
const ae = () => d.activeElement;
const isOpen = () => $('#modal').classList.contains('open');
const menuOpen = () => $('#cmenu').classList.contains('open');
const desc = el => !el ? 'null' : el === d.body ? 'body' : `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''}${el.dataset && el.dataset.lib ? '[data-lib=' + el.dataset.lib + ']' : ''}${el.isConnected ? '' : ' (removed)'} "${(el.textContent || el.value || '').trim().slice(0, 18)}"`;
const good = a => !!a && a !== d.body && a.isConnected && !a.closest('#cmenu') && !a.closest('#modal') && a.getClientRects().length > 0;
const canvas = $('#stage > canvas');
const keyOn = (el, k, o = {}) => { const e = new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }); el.dispatchEvent(e); return e; };
const ctx = (el, x = 900, y = 200) => el.dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
const menuBtn = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
const dlgBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
for (let i = 0; i < 50 && !w.claude; i++) await P.sleep(20);
await P.sleep(60);

// The library's Rename… command (its menu row's own function), to hand to other menus
const libEnt = () => $('#libList .ent[data-lib]');
const LIB = libEnt().dataset.lib, LIB2 = [...d.querySelectorAll('#libList .ent[data-lib]')].find(e => e.dataset.lib !== LIB).dataset.lib; // LIB is deleted below
let renameFn;
{
  ctx(d.querySelector(`#libList .ent[data-lib="${LIB2}"]`)); await P.sleep(20);
  renameFn = $('#cmenu')._rows.find(r => r && /^Rename/.test(r.l || '')).fn;
  key('Escape'); keyOn($('#cmenu'), 'Escape'); await P.sleep(20);
  ok(typeof renameFn === 'function' && !menuOpen(), 'the library menu has Rename… (its command is used below to open a dialog from other menus)');
}
// open the menu row matching re (focus on it, then click, as a keyboard user does with Enter), with fn handed to it
async function choose(re, fn) {
  const b = menuBtn(re); if (!b) return false;
  if (fn) $('#cmenu')._rows[+b.dataset.i].fn = fn;
  b.focus(); b.click(); await P.sleep(30);
  return true;
}
const closeBy = async how => {
  if (how === 'Esc') key('Escape');
  else if (how === 'Enter') keyOn($('#mbox .mb input') || ae(), 'Enter');
  else dlgBtn(how === 'OK' ? /^(Rename|Delete|OK|Insert)/ : new RegExp('^' + how)).click();
  await P.sleep(40);
};

// ================= a library entry's right-click menu: Rename… and Delete…, every way of closing
for (const how of ['Esc', 'Cancel', 'OK', 'Enter']) {
  const en = d.querySelector(`#libList .ent[data-lib="${LIB}"]`); en.focus();
  ctx(en); await P.sleep(20);
  const inMenu = menuOpen() && $('#cmenu').contains(ae());
  await choose(/^Rename/);
  const opened = isOpen() && ae() === $('#mLibName') && !menuOpen();
  if (how === 'OK' || how === 'Enter') $('#mLibName').value = `Renamed ${how}`;
  await closeBy(how);
  const a = ae(), want = how === 'OK' || how === 'Enter' ? 'the entry drawn again in its place' : 'the entry';
  const right = how === 'OK' || how === 'Enter' ? a?.dataset?.lib === LIB && a !== en && a.isConnected : a === en;
  ok(inMenu && opened && !isOpen() && good(a) && right, `library menu › Rename… › ${how}: the focus goes to ${want} (${desc(a)})${how === 'OK' || how === 'Enter' ? `, renamed "${libEnt() && d.querySelector(`#libList .ent[data-lib="${LIB}"]`)?.textContent.trim().slice(0, 20)}"` : ''}`);
}
{
  const en = d.querySelector(`#libList .ent[data-lib="${LIB}"]`); en.focus();
  ctx(en); await P.sleep(20); await choose(/^Properties/);
  const opened = isOpen() && /Component properties/.test($('#mTitle').textContent) && $('#mbox').contains(ae());
  key('Escape'); await P.sleep(30);
  ok(opened && !isOpen() && ae() === en, `library menu › Properties… › Esc: back on the entry (${desc(ae())})`);
  ctx(en); await P.sleep(20); await choose(/^Delete/);
  const opened2 = isOpen() && /Delete component/.test($('#mTitle').textContent);
  await closeBy('Cancel');
  ok(opened2 && !isOpen() && ae() === en && d.querySelector(`#libList .ent[data-lib="${LIB}"]`), `library menu › Delete… › Cancel: the entry stays and has the focus (${desc(ae())})`);
  ctx(en); await P.sleep(20); await choose(/^Delete/);
  await closeBy('OK'); await P.sleep(30);
  const a = ae();
  ok(!isOpen() && !d.querySelector(`#libList .ent[data-lib="${LIB}"]`) && good(a), `library menu › Delete… › Delete: the entry is gone, the focus on a control that shows (${desc(a)})`);
}

// ================= a FeatureManager row's right-click menu (Layout, tree tab)
sim.app.new({ title: 'Focus' }); await P.sleep(30);
const conv = sim.line.add({ preset: 'conv', params: { feed: 0 } }), eye = sim.line.add({ preset: 'eye', on: conv.id });
await P.sleep(30);
const treeTab = () => { $('.tabs button[data-tab="tree"]').click(); };
const rowOf = id => $(`#pane .tr[data-id="${id}"]`);
const rowBtn = id => rowOf(id)?.querySelector('button');
{
  A.select(conv.id); treeTab(); await P.sleep(30);
  const b = rowBtn(conv.id);
  ok(!!b, `a FeatureManager row has a button to focus (${desc(b)})`);
  for (const how of ['Esc', 'Cancel', 'OK']) {
    const bb = rowBtn(conv.id); bb.focus();
    ctx(bb); await P.sleep(20);
    const inMenu = menuOpen() && $('#cmenu').contains(ae()) && /Conveyor/.test($('#cmenu .mh')?.textContent || '');
    await choose(/^Properties/, renameFn);
    const opened = isOpen() && ae() === $('#mLibName');
    await closeBy(how);
    const a = ae();
    ok(inMenu && opened && !isOpen() && good(a) && a === bb, `tree row menu › a dialog › ${how}: back on the row's button (${desc(a)})`);
  }
  // right-click on the row itself (not a button): the focus was in the 3D view
  canvas.focus(); ctx(rowOf(conv.id).querySelector('b')); await P.sleep(20);
  await choose(/^Properties/, renameFn);
  key('Escape'); await P.sleep(30);
  ok(!isOpen() && ae() === canvas, `tree row menu opened by the mouse with the focus in the 3D view › a dialog › Esc: back to the 3D view (${desc(ae())})`);
  // the row (and its button) removed while the dialog is open: Delete, then Undo
  const bb = rowBtn(conv.id); bb.focus(); ctx(bb); await P.sleep(20);
  await choose(/^Properties/, renameFn);
  A.select(eye.id); A.del(); await P.sleep(30);
  const gone = !bb.isConnected && !rowOf(eye.id);
  key('Escape'); await P.sleep(30);
  ok(gone && !isOpen() && good(ae()), `tree row menu › a dialog, a component deleted meanwhile (the tree drawn again, the row's button removed) › Esc: the focus on a control that shows (${desc(ae())})`);
  A.undo(); await P.sleep(30);
  const b2 = rowBtn(conv.id); b2.focus(); ctx(b2); await P.sleep(20);
  await choose(/^Properties/, renameFn);
  A.select(eye.id); A.del(); await P.sleep(20); A.undo(); await P.sleep(30);
  const back = !!rowOf(eye.id) && !b2.isConnected;
  await closeBy('Cancel');
  const a = ae();
  ok(back && !isOpen() && good(a), `… deleted and Undone while the dialog is open (the row is back, a new button) › Cancel: the focus on a control that shows (${desc(a)})`);
  if (a === canvas) console.log('· note: after the tree was drawn again the focus goes to the 3D view, not to the row\'s new button (dialogs.js sameAs matches an id or a library entry only)');
}

// ================= the 3D view's right-click menu
{
  A.select(conv.id); await P.sleep(20);
  canvas.focus(); keyOn(canvas, 'ContextMenu'); await P.sleep(30);
  const inMenu = menuOpen() && $('#cmenu').contains(ae());
  for (const how of ['Esc', 'OK']) {
    if (!menuOpen()) { canvas.focus(); keyOn(canvas, 'ContextMenu'); await P.sleep(30); }
    await choose(/^Zoom to Selection/, renameFn);
    const opened = isOpen() && ae() === $('#mLibName');
    await closeBy(how);
    ok(inMenu && opened && !isOpen() && ae() === canvas, `3D view menu (ContextMenu key) › a dialog › ${how}: back to the 3D view (${desc(ae())})`);
  }
  // by the mouse, on an empty spot: the right button down and up on the canvas
  A.select(null); await P.sleep(20); canvas.focus();
  const pe = (type, x, y) => { const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 2, buttons: type === 'pointerdown' ? 2 : 0, clientX: x, clientY: y }); Object.defineProperty(e, 'pointerId', { value: 7 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); canvas.dispatchEvent(e); };
  pe('pointerdown', 980, 690); pe('pointerup', 980, 690); await P.sleep(30);
  const opened = menuOpen() && !!menuBtn(/^Zoom to Fit/);
  if (opened) { await choose(/^Zoom to Fit/, renameFn); await closeBy('Cancel'); }
  ok(opened && !isOpen() && ae() === canvas, `3D view menu (right mouse button on an empty spot) › a dialog › Cancel: back to the 3D view (${desc(ae())}, menu ${opened})`);
  // the menu closed by Esc without a dialog: the 3D view
  canvas.focus(); A.select(conv.id); keyOn(canvas, 'ContextMenu'); await P.sleep(20); keyOn(ae(), 'Escape'); await P.sleep(20);
  ok(!menuOpen() && ae() === canvas, `the 3D view menu closed by Esc: the focus in the 3D view (${desc(ae())})`);
}

// ================= a second dialog over the first
{
  const op = $('#lStorage'); op.focus(); op.click();
  for (let i = 0; i < 40 && !isOpen(); i++) await P.sleep(20);
  const first = $('#mTitle')?.textContent;
  w.__dlMode = 'other'; $('#bSave').click(); // the save fails another way: its fallback dialog takes the place of the first
  for (let i = 0; i < 40 && !$('#mbox textarea'); i++) await P.sleep(20);
  const second = $('#mTitle')?.textContent, inside = $('#mbox').contains(ae());
  key('Escape'); await P.sleep(30);
  ok(first === 'Browser storage' && /\.json$/.test(second || '') && inside && !isOpen() && ae() === op, `a dialog (${first}) and a second one opened over it (${second}): Esc closes it and gives the focus to the first one's opener (${desc(ae())})`);
  w.__dlMode = 'ok';
}

// ================= ribbon: Assembly › Insert Components
{
  sim.app.setMode('assembly'); await P.sleep(80);
  const b = $('#bAsmIns');
  ok(sim.app.getMode() === 'assembly' && good(b), `Assembly: Insert Components shows on the ribbon (${desc(b)})`);
  for (const how of ['Esc', 'Cancel', 'From a file']) {
    b.focus(); b.click(); await P.sleep(30);
    const opened = isOpen() && $('#mTitle').textContent === 'Insert Components' && ae() === $('#mbox .mf .btn.pri') && /Bracket/.test(ae().textContent);
    let picked = 0; const fi = $('#fAsmIns'), clk = fi.click; fi.click = () => { picked++; };
    await closeBy(how); fi.click = clk;
    ok(opened && !isOpen() && ae() === b && (how !== 'From a file' || picked === 1), `Insert Components (focus on "${opened ? 'Insert Bracket' : '?'}") › ${how}: back on the ribbon button (${desc(ae())})${how === 'From a file' ? `, the file picker opened (${picked})` : ''}`);
  }
  sim.app.setMode('line'); await P.sleep(60);
}

// ================= Part ribbon: Sketch with no plane picked › "Sketch on which plane?"
{
  sim.app.setMode('part'); await P.sleep(150);
  $('#ptSketch').click(); await P.sleep(30); // the Sketch tab of the Part CommandManager
  const b = $('#pSketch');
  ok(good(b), `Part: the Sketch button shows on the Sketch tab (${desc(b)})`);
  for (const how of ['Esc', 'Cancel']) {
    b.focus(); b.click(); await P.sleep(30);
    const opened = isOpen() && /Sketch on which plane/.test($('#mTitle').textContent) && $('#mbox').contains(ae());
    await closeBy(how);
    ok(opened && !isOpen() && ae() === b, `Part › Sketch › "Sketch on which plane?" › ${how}: back on the Sketch button (${desc(ae())})`);
  }
  b.focus(); b.click(); await P.sleep(30);
  const pl = $('#mbox [data-pp="XY"]'); pl.focus(); pl.click(); await P.sleep(60);
  const a = ae();
  ok(!isOpen() && good(a), `Part › Sketch › "Sketch on which plane?" › a plane (by keyboard): the dialog closes, the focus on a control that shows (${desc(a)})`);
  // the next dialog still gives the focus back to its own opener
  key('Escape'); await P.sleep(30);
  sim.app.setMode('line'); await P.sleep(60);
  const op = $('#lStorage'); op.focus(); op.click();
  for (let i = 0; i < 40 && !isOpen(); i++) await P.sleep(20);
  key('Escape'); await P.sleep(30);
  ok(!isOpen() && ae() === op, `a dialog opened after that gives the focus back to its own opener (${desc(ae())})`);
}
P.end();
