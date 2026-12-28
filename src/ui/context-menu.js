// Right-click menu: Fix, Float, Mate, Copy, Delete, Properties.
import { S } from '../core/state.js';
import { $, V3, esc } from '../core/util.js';
import { detach, mateCount, setFixed } from '../document/assembly.js';
import { del, dup, rotZ, setMount, toggleCsys, toggleHidden } from '../document/edit.js';
import { item, locked } from '../document/query.js';
import { D2R } from '../equipment/catalog.js';
import { controls } from '../viewport/camera-controls.js';
import { pick, pickFeat } from '../viewport/pointer.js';
import { camera, canvas, selBox } from '../viewport/scene.js';
import { ownBox, select } from '../viewport/selection.js';
import { throughCamera, view } from '../viewport/views.js';
import { SLOTK, featShort, mateCancel, mateOK, matePreview, openMate } from './mate-manager.js';
import { subById, subItems, subLabel } from '../mates/sub.js';
import { dissolveSub, fixAll, fixSub, formSub, setFlexible, toggleSupItem, toggleSupSub } from '../document/subasm.js';
import { repane } from './properties.js';
import { libSubRows } from './library.js';

export function closeMenu() { const m = $('#cmenu'); if (m) m.classList.remove('open'); }
export function menuAt(x, y, idOverride) {
  let id = idOverride, f = null;
  if (!id) { const e = { clientX: x, clientY: y }; const pf = pickFeat(e); if (pf) { id = pf.h.object.userData.id; f = pf.f; } else { const h = pick(e); if (h) id = h.object.userData.id; } }
  const it = id && item(id), lk = locked(), rows = [];
  if (S.mate) {
    rows.push({ h: 'Mate' }, { l: 'OK', k: 'Enter', fn: mateOK }, { l: 'Cancel', k: 'Esc', fn: mateCancel });
    if (SLOTK.some(k => S.mate[k])) rows.push({ l: 'Clear Selections', fn: () => { for (const k of SLOTK) S.mate[k] = null; if (S.mate.tab === 'std') S.mate.t = null; matePreview(); } });
  } else if (it) {
    if (id !== S.sel) select(id);
    rows.push({ h: it.name + (it.fixed ? ' (fixed)' : '') });
    if (lk) rows.push({ note: 'Simulation in progress. Click Reset (Home) to edit.' });
    const dsg = S.mode === 'design';
    rows.push(it.fixed ? { l: 'Float', sub: dsg ? 'Free to move as its mates allow' : 'Free to drag, and conveyors can carry it', fn: () => setFixed(it, false), dis: lk }
      : { l: 'Fix', sub: it.type === 'product' ? 'Hold it where it sits' : 'Hold it in place', fn: () => setFixed(it, true), dis: lk });
    rows.push({ l: 'Mate…', k: 'M', sub: f ? 'Start from this ' + featShort(f).toLowerCase() : '', fn: () => openMate(f || null), dis: lk });
    if (it.parent || mateCount(it.id)) rows.push({ l: 'Detach from Assembly', k: 'U', fn: () => detach(it), dis: lk });
    // the face a library component goes on by in the line (its mate reference)
    if (dsg && S.design && S.design.env !== 'asm' && f && f.k === 'plane' && !f.auto) rows.push({ l: 'Set as Mounting Face', sub: 'The component stands on this face in the line', fn: () => setMount(it, f), dis: lk });
    rows.push({ l: it.hidden ? 'Show Component' : 'Hide Component', sub: it.hidden ? '' : 'Mates still hold while it is hidden', fn: () => toggleHidden(it.id), dis: lk });
    if (dsg) rows.push({ l: it.sup ? 'Unsuppress' : 'Suppress', sub: it.sup ? 'Back in the assembly with its mates' : 'Leave it and its mates out without deleting them', fn: () => toggleSupItem(it.id), dis: lk });
    // its sub-assembly (right-clicked on the sub-assembly's row, or on one of its components)
    const sb = dsg && it.sub && subById(S.doc, it.sub);
    if (sb) {
      const allFix = subItems(S.doc, sb.id).filter(i => !i.sup).every(i => i.fixed);
      rows.push('-', { h: 'Sub-assembly ' + subLabel(S.doc, sb) + (sb.flex ? ' (flexible)' : ' (rigid)') },
        { l: sb.flex ? 'Make Sub-assembly Rigid' : 'Make Sub-assembly Flexible', sub: sb.flex ? 'Moves as one body, its mates held as they are' : 'Its components move as its own mates allow', fn: () => setFlexible(sb.id, !sb.flex), dis: lk },
        { l: allFix ? 'Float Sub-assembly' : 'Fix Sub-assembly', fn: () => fixSub(sb.id, !allFix), dis: lk },
        { l: subItems(S.doc, sb.id).every(i => i.sup) ? 'Unsuppress Sub-assembly' : 'Suppress Sub-assembly', fn: () => toggleSupSub(sb.id), dis: lk },
        { l: 'Dissolve Sub-assembly', sub: 'Its components and mates stay, in the assembly', fn: () => dissolveSub(sb.id), dis: lk }, ...libSubRows(sb, lk));
    } else if (dsg && S.design && S.design.env === 'asm' && !it.sub) rows.push({ l: 'Form New Sub-assembly', sub: 'Make this component a rigid sub-assembly', fn: () => formSub([it.id], it.name + ' sub-assembly'), dis: lk });
    rows.push('-', { l: 'Copy', k: 'Ctrl+D', fn: dup, dis: lk }, { l: 'Rotate 90°', fn: () => rotZ(90), dis: lk || !!it.fixed }, { l: it.csys ? 'Hide Coordinate System' : 'Show Coordinate System', sub: 'X, Y and Z axes at its origin', fn: () => toggleCsys(it.id) }, { l: 'Zoom to Selection', fn: () => zoomTo(it.id) }, ...(it.type === 'camera' ? [{ l: 'View Through Camera', sub: 'Look out of it: F or 1–4 go back', fn: () => throughCamera(it.id) }] : []), { l: 'Properties', fn: () => { S.tab = 'prop'; repane(); document.body.classList.add('sideOpen'); } }, '-', { l: 'Delete', k: 'Del', fn: del, dis: lk, dan: 1 });
  } else {
    rows.push({ l: 'New Mate', k: 'M', fn: () => openMate(), dis: lk }, { l: 'Zoom to Fit', k: 'F', fn: () => view('iso') }, { l: 'Top View', k: '2', fn: () => view('top') });
    if (S.mode === 'design' && S.design && S.design.env === 'asm' && S.doc.items.length) rows.push('-', { l: 'Fix All Components', sub: 'As SolidWorks opens an imported STEP assembly', fn: () => fixAll(true), dis: lk }, { l: 'Float All Components', sub: 'Free to mate; the first one stays fixed', fn: () => fixAll(false), dis: lk });
    if (S.sel) rows.push({ l: 'Clear Selection', k: 'Esc', fn: () => select(null) });
  }
  showMenu(x, y, rows);
}
// Shows the right-click menu at x, y with rows: {h} heading, {note}, '-' divider, {bar: [{ic, t, fn, dis}]} a row of
// icon buttons (the context toolbar SolidWorks shows over the menu), or {l, sub, k, fn, dis, dan}.
export function showMenu(x, y, rows) {
  const m = $('#cmenu'), ae = document.activeElement;
  if (!m.contains(ae)) m._from = ae; // what had the focus: a dialog opened from a row of the menu gives it back there
  m.innerHTML = rows.map((r, i) => r === '-' ? '<hr>' : r.h ? `<div class="mh">${esc(r.h)}</div>` : r.note ? `<div class="mn">${esc(r.note)}</div>` :
    r.bar ? `<div class="mbar" role="toolbar">${r.bar.map((b, j) => `<button data-i="${i}" data-j="${j}" title="${esc(b.t)}" aria-label="${esc(b.t)}"${b.dis ? ' disabled' : ''}${b.id ? ` id="${b.id}"` : ''}>${b.ic}</button>`).join('')}</div>` :
    `<button data-i="${i}"${r.dis ? ' disabled' : ''}${r.dan ? ' class="dan"' : ''}><span>${esc(r.l)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${r.k ? `<kbd>${esc(r.k)}</kbd>` : ''}</button>`).join('');
  m._rows = rows;
  m.classList.add('open');
  const W = window.innerWidth || 1000, H = window.innerHeight || 700, bw = m.offsetWidth || 230, bh = m.offsetHeight || 300;
  m.style.left = Math.max(4, Math.min(x, W - bw - 4)) + 'px'; m.style.top = Math.max(4, Math.min(y, H - bh - 4)) + 'px';
  const fb = m.querySelector('button:not([disabled])'); if (fb) fb.focus({ preventScroll: true });
}
function zoomTo(id) {
  if (!ownBox(id)) return;
  const c = selBox.getCenter(new V3()), size = Math.max(selBox.getSize(new V3()).length(), 200);
  const d = camera.position.clone().sub(controls.target).normalize();
  const dist = size / 2 / Math.tan(camera.fov * D2R / 2) * 1.6;
  controls.target.copy(c); camera.position.copy(c).addScaledVector(d, dist); controls.update();
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  // The app opens its own menu when the right button comes up. On Windows the browser sends its contextmenu
  // event after that, aimed at whatever is under the pointer by then (often the app's menu itself), so the
  // browser's menu (Back, Reload, Inspect ...) opened on top. Keep the browser's menu out of the whole app,
  // except in text boxes, where it still gives Copy and Paste.
  document.addEventListener('contextmenu', e => {
    const t = e.target, ed = t && t.closest && t.closest('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]), textarea, [contenteditable=""], [contenteditable=true]');
    if (!ed) e.preventDefault();
  }, true);
  document.addEventListener('pointerdown', e => { const m = $('#cmenu'); if (m && m.classList.contains('open') && !m.contains(e.target)) closeMenu(); }, true);
  $('#cmenu').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; let r = $('#cmenu')._rows[+b.dataset.i]; if (b.dataset.j != null) r = r.bar[+b.dataset.j]; closeMenu(); r.fn(); });
  $('#cmenu').addEventListener('keydown', e => {
    const bs = [...$('#cmenu').querySelectorAll('button:not([disabled])')], i = bs.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); canvas.focus(); }
    else if (e.key === 'ArrowRight' && document.activeElement.closest('.mbar')) { e.preventDefault(); e.stopPropagation(); (bs[i + 1] || bs[0])?.focus(); }
    else if (e.key === 'ArrowLeft' && document.activeElement.closest('.mbar')) { e.preventDefault(); e.stopPropagation(); (bs[i - 1] || bs.at(-1))?.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); (bs[i + 1] || bs[0])?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); (bs[i - 1] || bs.at(-1))?.focus(); }
    else e.stopPropagation();
  });
}
