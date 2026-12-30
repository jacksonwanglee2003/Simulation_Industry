// A user and an agent at once: while an agent's batch works (sim.app.batch, from any client), the person's own
// editing commands are held off. They do nothing but show a short toast, so the agent's batch stays one transaction
// that only the agent changes (all or nothing), and nothing the person does is taken back with it. Viewing stays
// allowed: the camera, selection, Help, Measure, Statistics, Bill of Materials, Interference Detection, the theme,
// saving and exporting files, and Cancel or Close of what is open.
//
// One guard, in capture on window: every keydown, click, double-click, change, drop and the presses that start a drag
// pass it before any handler of the app. An event that comes while no API call is running (agent.api 0, core/state.js)
// is the person's: the API dispatches its own clicks (sim.app.new clicks New) only inside a call. The few edits that no
// event names on its own (dragging a component or sketch geometry in the 3D view, opening the Modify box) ask held().
//
// While edits are held, a small bar says "Agent working…" with a Stop button (C97): Stop fails the agent's batch with
// ABORTED and takes back everything it changed (src/api/app.js), so the person always gets the app back. A field the
// person typed in while held shows the document's value again (C98).
import { S, agent } from '../core/state.js';
import { $ } from '../core/util.js';
import { editing } from '../document/part.js';
import { toast } from './dialogs.js';

export const HOLD_MSG = 'An agent is making changes. Try again in a moment.';
// whether the person's edits are held off now
export const agentWorking = () => agent.batch > 0 && agent.api === 0;
// held(): true (and the toast) when the person's edit has to wait for the agent's batch; the caller then does nothing
export function held() {
  if (!agentWorking()) return false;
  toast(HOLD_MSG);
  return true;
}

// Controls that only view or export: they work while an agent's batch works. Also: the bar's Stop, a link that
// downloads a file (Save, exports: download() in dialogs.js clicks one), a dialog button that only copies (data-safe),
// opening Line Logic (its rules stay held), the Program dock's tabs, sequence list and I/O filter (its edits stay held), and the library's Favourites (kept in the library, not the document).
const VIEW = ['#agentBar', 'a[download]', '[data-safe]', '#bLogic', '[data-lfav]', '#lSelFav', '#bHelp', '#bSide', '#bLib', '#bTheme', '#bPng', '#bSave', '#pSave', '#pStep', '#bAsmStep', '#bFit', '#pNormal', '#pIso', '#pPlanes', '#pFit',
  '#bMeasure', '#bStats', '#bInterf', '#bBom', '#bRec', '#recBadge', '#rate', '#lExport', '#lPack', '#lStorage', '#lView', '#lPick', '#lSelAll', '#lSelExp', '#lCat', '#lSort',
  '#q', '#mtTree', '#mtPm', '#ptFeat', '#ptSketch', '#ribTabs', '#pribTabs', '#help', '#toast', '[data-view]', '[data-tool]', '[data-set]', '[data-vm]', '[data-lsel]',
  '[data-mhelp]', '[data-help]', '[data-csys]', '[data-unsel]', '.eye', '.tabs', 'summary',
  '#bProg', '#dockClose', '#dockGrip', '[data-dtab]', '#sbForce', '#seqList', '#ioFilter', '#ioShow', '#ioCsv'].join(',');
// The right-click menu's rows that only view.
const VIEW_ROWS = /^(Normal To|Zoom to Fit|Zoom to Selection|Top View|View Through Camera|Show Coordinate System|Hide Coordinate System|Clear Selection|Cancel|Show|Hide|Hide All Planes|Show All Planes|Properties|Export Component…|Version History…)$/;
// Cancel and Close: they never change the document.
const CANCEL = '#ccCancel,#atClose,#sClose,#helpClose,[data-a="cancel"]';
const cancelText = el => /^(Cancel|Close|×)$/.test((el.textContent || '').trim()) || /^(Cancel|Close)( \(Esc\))?$/.test(el.title || '');
// A PropertyManager that only shows (Measure, Statistics, Interference Detection, Bill of Materials): all of it works.
const viewPM = () => !!(S.meas || S.pm === 'stats' || S.idf || (S.atool && S.atool.k === 'bom'));
const inPM = el => !!el.closest('#pane,#pside,#cc');
// What a click acts on: a button, a check box, a link, a mate row (opens it for editing), a library entry (inserts it).
const ACT = 'button,input[type=checkbox],input[type=radio],input[type=file],a[href],[data-mate],.ent';
function viewing(el) {
  if (el.closest(VIEW)) return true;
  if (el.closest(CANCEL)) return true;
  const b = el.closest('button'); if (b && cancelText(b)) return true;
  if (viewPM() && inPM(el)) return true;
  if (S.mode === 'part' && el.closest('[data-sk]') && editing()) return true; // a sketch tool, in the open sketch: the tool only
  return false;
}
// A library entry in "Select several" mode (its check box shows): a press picks it, nothing is inserted.
const pickEnt = t => { const en = t.closest('#libList .ent'); return !!(en && S.mode !== 'design' && en.querySelector('.lpick')); };
const elOf = t => t && t.nodeType === 1 ? t : t && t.parentElement ? t.parentElement : null;

// An editing key in the environment in use (keyboard.js, part-ui.js partKey): Ctrl+Z / Ctrl+Y / Ctrl+D, Delete, the
// run keys (Space, Home, .), R (rotate), U (detach), M / G (Mate), the arrows and PageUp / PageDown (nudge), and in
// Part Enter (OK of a feature, Exit Sketch). F1, Escape, Ctrl+S, the view and tool keys stay.
function editKey(e) {
  const k = e.key, ctrl = e.ctrlKey || e.metaKey, t = elOf(e.target);
  if (k === 'F1' || k === 'Escape' || k === 'Tab') return false;
  const typing = t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
  if (typing) return k === 'Enter' && !viewing(t) && !t.closest('#mbox') && t.type !== 'search'; // Enter applies a field (a dialog's Enter clicks its button)
  if (t && t.closest('.dimdlg')) return k === 'Enter';
  if ($('#modal').classList.contains('open') || $('#cmenu').classList.contains('open')) return false; // their buttons are clicks
  if (ctrl) return /^[zZyYdD]$/.test(k);
  if (e.altKey) return false;
  if (S.mode === 'part') {
    const P = S.pe, f = editing(); if (!P) return false;
    if (k === 'Delete' || k === 'Backspace') return !P.dlg && !!(f ? P.sel.length || P.focus : P.tsel != null);
    if (k === 'Enter') return !!(P.dlg || (f && !P.pend));
    return false;
  }
  if (S.mate) return k === 'Enter';
  if (k === ' ' || k === 'Home' || k === '.') return true;
  if (/^(Delete|Backspace|ArrowLeft|ArrowRight|ArrowUp|ArrowDown|PageUp|PageDown|r|R|u|U)$/.test(k)) return !!S.sel;
  if (/^[mMgG]$/.test(k)) return true;
  return false;
}
// A click, change or drop that edits: on a control that is not a viewing one.
function editClick(e) {
  const t = elOf(e.target); if (!t || !t.closest) return false;
  if (t.closest('#cmenu')) { // the right-click menu: every row but the ones that only view
    const b = t.closest('button'), m = $('#cmenu'); if (!b || !m._rows) return false;
    let r = m._rows[+b.dataset.i]; if (r && b.dataset.j != null && r.bar) r = r.bar[+b.dataset.j];
    return !!r && !VIEW_ROWS.test(r.l || r.t || '');
  }
  if (e.type === 'change') return !viewing(t) && !t.closest('#mbox');
  if (e.type === 'drop') return !t.closest('input,textarea,#help');
  if (pickEnt(t)) return false;
  const a = t.closest(ACT); if (!a) return false;
  if (a.closest('#mbox') && !a.closest('.mf')) return false; // a dialog's own fields; its buttons below
  return !viewing(a);
}
// A double-click that edits: a feature, plane, relation or dimension (opens it for editing, starts a sketch), or the
// Part view (a plane or face to sketch on, a dimension).
function editDbl(e) {
  const t = elOf(e.target); if (!t || !t.closest) return false;
  if (t.closest('[data-fi],[data-pl],.crow[data-k],.lrow[data-k],.dim')) return true;
  return S.mode === 'part' && !!t.closest('#stage') && !t.closest('#hud,#cc');
}
// A press that starts an edit: a library entry dragged into the view, the move / rotate gizmo in the 3D view.
function editPress(e, tc) {
  const t = elOf(e.target); if (!t || !t.closest) return false;
  if (t.closest('#libList .ent') && !t.closest('button,input')) return !pickEnt(t);
  return !!(tc && tc.object && tc.axis && t.tagName === 'CANVAS');
}

// A field whose change (or Enter) was held shows the document's value again (C98): the name boxes their document's
// name, a field the person focused the value it had then, any other its value as drawn (defaultValue; a select: the
// option drawn selected, else its first).
const was = new WeakMap();
function restore(t) {
  if (!t || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || /^(checkbox|radio|file|button|submit)$/.test(t.type)) return;
  if (t.id === 'title') { t.value = (S.doc && S.doc.title) || ''; return; }
  if (t.id === 'pName') { if (S.part) t.value = S.part.name; return; }
  if (was.has(t)) { t.value = was.get(t); return; }
  // a select drawn with no option marked selected shows its first option, as the browser does (C103)
  if (t.tagName === 'SELECT') { const o = [...t.options].find(x => x.defaultSelected) || t.options[0]; if (o) t.value = o.value; return; }
  t.value = t.defaultValue;
}
// The "Agent working…" bar: shown while the person's edits are held (after a moment, so a short batch shows nothing).
let barT = null;
function bar(on) {
  const b = $('#agentBar'); if (!b) return;
  clearTimeout(barT);
  if (!on) { b.hidden = true; b.classList.remove('stopping'); return; }
  barT = setTimeout(() => { if (agent.batch > 0) b.hidden = false; }, 250);
}

export function init(tc) {
  const stop = e => { agent.held++; e.stopImmediatePropagation(); e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
  const guard = (type, test) => window.addEventListener(type, e => { if (agentWorking() && test(e) && held()) { if (type === 'change' || type === 'keydown') restore(elOf(e.target)); stop(e); } }, true);
  window.addEventListener('focusin', e => { const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) was.set(t, t.value); }, true);
  window.addEventListener('focusout', e => { if (e.target) was.delete(e.target); }, true);
  agent.onBatch.push(bar);
  const sb = $('#agentStop');
  if (sb) sb.addEventListener('click', () => { if (!agent.stop) return; $('#agentBar').classList.add('stopping'); agent.stop(); });
  guard('keydown', editKey);
  guard('click', editClick);
  guard('change', editClick);
  guard('drop', editClick);
  guard('dblclick', editDbl);
  guard('pointerdown', e => editPress(e, tc));
}
