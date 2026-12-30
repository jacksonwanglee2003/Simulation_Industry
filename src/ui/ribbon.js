// Toolbar: new, open, save, undo, the edit and mate tools, play controls and view settings.
import { S, poke, redoS, run, undoS } from '../core/state.js';
import { KEYSET, store } from '../core/storage.js';
import { $, $$ } from '../core/util.js';
import { detach, mateCount, setFixed } from '../document/assembly.js';
import { del, dup, rotZ } from '../document/edit.js';
import { loadDoc, persist, pushUndo, redo, undo } from '../document/lifecycle.js';
import { cur, locked } from '../document/query.js';
import { fixItem, fixedNumbers } from '../equipment/catalog.js';
import { closeDesigner, newComponent, openDesigner, saveToLibrary } from '../document/designer.js';
import { demoDoc } from '../equipment/sample-line.js';
import { dofOverlay } from '../viewport/dof-overlay.js';
import { inAsm, newAssembly, openAsmFile, saveAssembly } from '../document/asm.js';
import { addSrcs, srcsOf } from '../document/cad-src.js';
import { slotKeys } from '../mates/geometry.js';
import { fixMates } from '../mates/solver.js';
import { play, resetSim, stepOnce } from '../document/playback.js';
import { axes, backdrop, camera, canvas, factory, grid, renderer, scene, selHelper, sun, world } from '../viewport/scene.js';
import { refreshGizmo, tc } from '../viewport/selection.js';
import { view } from '../viewport/views.js';
import { download, slug, toast } from './dialogs.js';
import { mateCancel, mateOK, openMate } from './mate-manager.js';
import { matePrompt } from './mate-pane.js';
import { partHooks } from '../document/part-hooks.js';
import { openPack, renderLib } from './library.js';
import { ICONS } from './icons.js';
import { logicOf } from '../simulation/logic.js';
import { closeLogic, openLogic } from './logic-pm.js';
import { closeStats, openStats } from './stats.js';
import { dockUi } from './prog-dock.js';
import { measPrompt } from './measure-pm.js';

// Confirmation corner: OK and Cancel at the top right of the graphics area while a command is open.
let ccOk = null, ccCancel = null;
export function setCorner(ok, cancel, tip) {
  ccOk = ok || null; ccCancel = cancel || null;
  const el = $('#cc'); if (!el) return;
  el.hidden = !ccOk && !ccCancel;
  $('#ccOk').hidden = !ccOk; $('#ccCancel').hidden = !ccCancel;
  $('#ccOk').title = tip || 'OK (Enter)';
}

let asmLibKey = null;
export function ui() {
  poke();
  if (S.mode === 'part') { partHooks.redraw(true); return; }
  setCorner(S.mate ? mateOK : null, S.mate ? mateCancel : null);
  // the Assembly's library panel (on the right) lists the parts in it: draw it again when they change
  if (inAsm()) { const k = S.doc.items.map(i => i.src).join(); if (k !== asmLibKey) { asmLibKey = k; renderLib(); } } else asmLibKey = null;
  $$('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === S.tool && !S.mate));
  $('#bMate').classList.toggle('on', !!S.mate);
  const it = cur(), lk = locked();
  for (const id of ['#bDup', '#bRot', '#bDel', '#bFix']) $(id).disabled = !it || lk || !!S.mate;
  $('#bRot').disabled = $('#bRot').disabled || !!(it && it.fixed);
  $('#bMate').disabled = lk;
  $('#bFix').classList.toggle('on', !!(it && it.fixed));
  $('#bFix').querySelector('span').textContent = it && it.fixed ? 'Float' : 'Fix';
  $('#bDetach').disabled = !it || !(it.parent || mateCount(it.id)) || lk || !!S.mate;
  $('#bUndo').disabled = !undoS.length || lk; $('#bRedo').disabled = !redoS.length || lk;
  for (const [id, k] of [['#bLogic', 'logic'], ['#bStats', 'stats']]) { const b = $(id); b.classList.toggle('on', S.pm === k); b.setAttribute('aria-pressed', S.pm === k ? 'true' : 'false'); }
  dockUi(); // the Program dock: its button, and the dock made again when the program or the run state changed
  const pb = $('#bPlay'); pb.classList.toggle('on', S.play);
  pb.querySelector('span').textContent = S.play ? 'Pause' : (world.t > 0 ? 'Resume' : 'Play');
  pb.querySelector('svg').innerHTML = S.play ? ICONS.pause : ICONS.play;
  $('#bReset').disabled = !lk && world.t === 0;
  const sS = $('#simS'), runSt = S.play ? 'run' : world.t > 0 ? 'pause' : 'ready';
  sS.textContent = S.play ? 'Running' : world.t > 0 ? 'Paused' : 'Ready';
  if (sS.dataset.state !== runSt) sS.dataset.state = runSt; // the run-state chip (CSS)
  $$('[data-set]').forEach(b => { const on = !!S.set[b.dataset.set]; b.classList.toggle('on', on); if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on)); });
  $('#sample').hidden = !S.isDemo || S.mode === 'design';
  showHall();
  dofOverlay();
  $('#stage').classList.toggle('att', !!S.mate);
  const n = S.doc.items.filter(i => !i.spawned).length;
  $('#cnt').textContent = S.mode === 'design' ? `${n} part${n === 1 ? '' : 's'}` : `${n} component${n === 1 ? '' : 's'}`;
  const M = S.mate;
  $('#prompt').textContent = M ? matePrompt(M) : measPrompt() ? measPrompt()
    : S.play ? 'Simulating · Space to pause · Home to reset · you can still orbit the view'
    : world.t > 0 ? 'Paused · Space to resume · Home to reset and edit'
    : inAsm() && !S.doc.items.length ? 'Assembly · click Insert Components to add a part'
    : S.mode === 'design' && !S.doc.items.length ? 'Library environment · add a part from Part Templates in the Component Library on the right'
    : S.tool === 'select' ? 'Drag a component to move it · right-click for Fix or Mate'
    : it && it.fixed ? `${it.name} is fixed · right-click and choose Float to move it`
    : it ? (S.tool === 'move' ? 'Drag an arrow or plane handle to move along it' : 'Drag a colored ring to rotate about that axis') : 'Select a component to show the handles';
  $('#prompt').title = $('#prompt').textContent;
  $('#prompt').style.display = $('#prompt').textContent ? '' : 'none';
}

// The 3D view as a picture (a data: URL), drawn just before it is read without the selection box and the
// move/rotate handles. '' when the browser can't read the canvas. type: 'image/png' or 'image/jpeg'.
export function viewImage(type = 'image/png') {
  const keep = [selHelper.visible, tc.getHelper().visible]; selHelper.visible = false; tc.getHelper().visible = false;
  renderer.render(scene, camera);
  let url = ''; try { url = canvas.toDataURL(type); } catch (_) { }
  selHelper.visible = keep[0]; tc.getHelper().visible = keep[1];
  return url && url.length >= 100 && url.startsWith('data:image') ? url : '';
}

// What Save writes in Layout (a line .json) and in the Library environment (a .component.json): the
// design as it was before a run, with the part files its parts refer to. { name, data }.
export function docFile() {
  // part files that parts from the Part environment or STEP files refer to travel with the file
  const withParts = (o, items) => { const p = srcsOf(items); return Object.keys(p).length ? { ...o, parts: p } : o; };
  const d = run.snap0 ? JSON.parse(run.snap0) : S.doc;
  if (S.mode === 'design') return { name: slug() + '.component.json', data: withParts({ app: 'vsim3d', kind: 'component', v: 1, title: d.title, items: d.items, mates: d.mates, drivers: d.drivers || [] }, d.items) };
  const items = d.items.filter(i => !i.spawned), ids = new Set(items.map(i => i.id));
  return { name: slug() + '.json', data: withParts({ app: 'vsim3d', v: 2, title: d.title, items, mates: (d.mates || []).filter(m => slotKeys(m).every(k => ids.has(m[k].id))), ...logicOf(d) }, items) };
}
// Open a file in Layout (Open on the toolbar): a line (.json), a component file (opens in the Library
// environment), an assembly (opens in Assembly) or a Pack and Go file. Answers whether it was read.
// onConflict answers a Pack and Go file's library conflicts without asking ('keep', 'replace', 'both').
// opened.defaulted: the parameters the last line file opened gave an invalid value, repaired ([{ id, name, param }], each
// once; sim.app.loadDocument gives them in its result): a value below a field's smallest or past its largest clamped to
// it, a fraction for a count rounded, an option for another kind set to the one for this kind, and a value that is no
// number at all or a choice that is not one of its options set to the type's default.
export const opened = { defaulted: [] };
export function openLineFile(name, text, { onConflict = null } = {}) {
  const f = { name };
  opened.defaulted = [];
  try {
    const o = JSON.parse(text);
    if (o && o.kind === 'pack') { fixedNumbers(); const r = openPack(o, onConflict) !== false; opened.defaulted = fixedNumbers(); return r; } // Pack and Go: its library components, then its line
    if (!o || !Array.isArray(o.items)) throw new Error('bad');
    if (o.kind === 'assembly') { openAsmFile(f.name, JSON.stringify(o)); return true; }
    addSrcs(o.parts);
    // a component file opens in the designer
    if (o.kind === 'component' || S.mode === 'design') { if (o.kind !== 'component' && !o.items.every(i => i && (i.type === 'part' || i.type === 'cad'))) { toast('The designer opens component files (.component.json)'); return false; } openDesigner({ comp: { ...o, title: String(o.title || f.name.replace(/(\.component)?\.json$/i, '')), lib: undefined } }); return true; }
    if (locked()) resetSim();
    fixedNumbers(); const items = o.items.map(fixItem).filter(Boolean), mates = fixMates(o.mates, new Set(items.map(i => i.id))), junk = fixedNumbers();
    if (S.mate) mateCancel();
    pushUndo(); S.sel = null; S.isDemo = false; opened.defaulted = junk;
    const lg = logicOf({ ...o, items }); // the items as opened: their program's orphan tags and addresses go
    loadDoc({ app: 'vsim3d', v: 2, title: String(o.title || f.name.replace(/\.json$/i, '')), items, mates, ...lg }); persist();
    toast(`Opened ${items.length} component${items.length === 1 ? '' : 's'}${mates.length ? `, ${mates.length} mate${mates.length === 1 ? '' : 's'}` : ''}${lg.logic ? `, ${lg.logic.length} logic rule${lg.logic.length === 1 ? '' : 's'}` : ''}${lg.prog && lg.prog.charts && lg.prog.charts.length ? `, ${lg.prog.charts.length} sequence${lg.prog.charts.length === 1 ? '' : 's'}` : ''}${junk.length ? `. ${junk.length} value${junk.length === 1 ? ' was' : 's were'} invalid and ${junk.length === 1 ? 'was' : 'were'} repaired (clamped to the range, rounded or set to the default): ${junk.slice(0, 4).map(x => `${x.name} ${x.param}`).join(', ')}${junk.length > 4 ? ', …' : ''}` : ''}`);
    return true;
  } catch (_) { toast('This file is not in this app\'s format'); return false; }
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  $('#ccOk').onclick = () => { if (ccOk) ccOk(); };
  $('#ccCancel').onclick = () => { if (ccCancel) ccCancel(); };
  $$('[data-tool]').forEach(b => b.onclick = () => { if (S.mate) mateCancel(); S.tool = b.dataset.tool; refreshGizmo(); ui(); });
  $$('[data-view]').forEach(b => b.onclick = () => view(b.dataset.view));
  $$('[data-set]').forEach(b => b.onclick = () => {
    const k = b.dataset.set; S.set[k] = S.set[k] ? 0 : 1; store.set(KEYSET, S.set);
    if (k === 'grid') backdrop();
    if (k === 'fov') world.setFov(!!S.set.fov);
    if (k === 'axes') axes.visible = !!S.set.axes;
    if (k === 'shadow') { sun.castShadow = !!S.set.shadow && S.mode === 'line'; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
    if (k === 'snap') refreshGizmo();
    ui();
  });
  $('#bMate').onclick = () => S.mate ? mateCancel() : openMate();
  $('#bFix').onclick = () => { const it = cur(); if (it) setFixed(it, !it.fixed); };
  $('#bDetach').onclick = () => detach(cur());
  $('#bUndo').onclick = undo; $('#bRedo').onclick = redo; $('#bDup').onclick = dup; $('#bDel').onclick = del; $('#bRot').onclick = () => rotZ(90);
  $('#bPlay').onclick = play; $('#bReset').onclick = resetSim; $('#bStep').onclick = stepOnce;
  $('#bLogic').onclick = () => S.pm === 'logic' ? closeLogic() : openLogic();
  $('#bStats').onclick = () => S.pm === 'stats' ? closeStats() : openStats();
  $('#rate').onchange = e => { S.rate = +e.target.value || 1; };
  $('#bFit').onclick = () => view('iso');
  $('#bLib').onclick = () => { document.body.classList.toggle('libOpen'); document.body.classList.remove('sideOpen'); };
  $('#bSide').onclick = () => { document.body.classList.toggle('sideOpen'); document.body.classList.remove('libOpen'); };
  $('#bComp').onclick = () => openDesigner();
  $('#bDsgClose').onclick = closeDesigner;
  $('#bDsgSave').onclick = saveToLibrary;
  $('#bNew').onclick = () => { if (inAsm()) return newAssembly(); if (S.mode === 'design') { if (locked()) resetSim(); if (S.mate) mateCancel(); newComponent(); toast('Started a new component'); return; } if (locked()) resetSim(); if (S.mate) mateCancel(); pushUndo(); S.isDemo = false; S.sel = null; loadDoc({ app: 'vsim3d', v: 2, title: 'New system', items: [], mates: [] }, { fit: false }); persist(); view('iso'); toast('Started an empty system · Ctrl+Z to undo'); };
  $('#bDemo').onclick = () => { if (locked()) resetSim(); if (S.mate) mateCancel(); pushUndo(); S.sel = null; S.isDemo = true; loadDoc(demoDoc()); persist(); toast('Loaded the sample line · click Play to run it'); };
  $('#bSave').onclick = () => {
    if (inAsm()) return saveAssembly();
    const f = docFile(); download(f.name, JSON.stringify(f.data, null, 1), 'application/json');
  };
  $('#bOpen').onclick = () => $(inAsm() ? '#fAsm' : S.mode === 'design' ? '#fComp' : '#fOpen').click();
  $('#fOpen').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    openLineFile(f.name, await f.text());
  };
  // dark or light theme, kept in this browser (the page reads it before it draws, see index.html)
  $('#bTheme').onclick = () => {
    const d = document.documentElement, t = d.dataset.theme === 'dark' ? 'light' : 'dark';
    d.dataset.theme = t; try { localStorage.setItem('sim3d.theme', t); } catch (_) { }
    toast(t === 'dark' ? 'Dark theme' : 'Light theme');
  };
  $('#bPng').onclick = () => {
    const url = viewImage();
    if (!url) return toast('This browser could not export the image');
    download(slug() + '.png', url, 'image/png');
  };
}

// The factory building shows around the production line only; the designer works in an open studio.
let hallOn = null;
// Shadows fall on the shop floor, which shows in Layout only; elsewhere the sun casts none, which saves a pass.
function showHall() { backdrop(); sun.castShadow = !!S.set.shadow && S.mode === 'line'; const v = !!S.set.hall && S.mode === 'line'; if (v !== hallOn) { hallOn = v; factory.setVisible(v); } }
