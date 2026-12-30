// The Program dock (Motion Study › Program): a panel under the 3D view with the machine program of the line —
// Sequences (SFC charts as a step table and a mini diagram), I/O Tags (signals, PLC addresses, live values, forcing),
// Variables and the program Text — and the operator panel (Start / Stop / Reset / Step mode / Next / Ack). This file is
// the shell: open / close, the splitter, the tabs, the operator panel, and the live refresh (refreshProg, at most 4 times
// a second from the render loop: it only toggles classes and texts of elements it keeps, the HTML is made again only
// when what it shows changes: the document, the tab, the chart, a filter). The tabs are ui/prog-seq.js and ui/prog-io.js.
// Every edit goes through document/prog-doc.js (one Undo step each, refused while the simulation runs).
import { S } from '../core/state.js';
import { KEYSET, store } from '../core/storage.js';
import { $, $$, nf } from '../core/util.js';
import { locked } from '../document/query.js';
import { play } from '../document/playback.js';
import { prog } from '../document/prog-doc.js';
import { seqCmd, seqState } from '../simulation/seq.js';
import { world } from '../viewport/scene.js';
import * as SEQ from './prog-seq.js';
import * as IO from './prog-io.js';

export const DOCK_MIN = 160, DOCK_DEF = 300;
const TABS = { seq: SEQ.seqTab, io: IO.ioTab, vars: IO.varsTab, text: IO.textTab };
const PANE = { seq: '#dSeq', io: '#dIo', vars: '#dVars', text: '#dText' };
let hooks = { ui: () => { } };
let built = { seq: null, io: null, vars: null, text: null }; // the key each pane was last made with
let lastLive = 0;

export const dockOpen = () => document.body.classList.contains('dockOpen');
const dk = () => S.dock || (S.dock = { tab: 'seq', chart: null });
// The program's runtime state for the UI, safe before a run and with the stub of seq.js
export function progState() {
  let st = null; try { st = seqState(world); } catch (_) { st = null; }
  st = st || {}; const p = prog();
  return { state: st.state || 'idle', stepMode: !!st.stepMode, nextPending: !!st.nextPending, auto: st.auto != null ? !!st.auto : p.auto !== false, t: st.t || world.t, charts: st.charts || [], forces: st.forces != null ? st.forces : forceCount() };
}
export const forceCount = () => (world.forces && world.forces.size) || 0;
export const lockedNow = () => locked();
export const LOCK_LINE = 'Editing is locked while the simulation runs. Click Reset (Home) to edit.';

// ---- open / close / size
function maxH() { const m = $('#mid'); return Math.max(DOCK_MIN, Math.round((m && m.clientHeight ? m.clientHeight : 900) * 0.7)); }
const clampH = h => Math.min(maxH(), Math.max(DOCK_MIN, Math.round(+h || DOCK_DEF)));
function applyH() { const d = $('#dock'); if (d) d.style.height = clampH(S.set.dockH || DOCK_DEF) + 'px'; }
export function openDock(tab) {
  if (S.mode !== 'line') return;
  if (tab && TABS[tab]) dk().tab = tab;
  document.body.classList.add('dockOpen'); applyH();
  built = { seq: null, io: null, vars: null, text: null };
  renderDock(true); hooks.ui();
}
export function closeDock() {
  if (!dockOpen()) return;
  const had = $('#dock').contains(document.activeElement);
  document.body.classList.remove('dockOpen'); SEQ.closePops(); hooks.ui();
  if (had) try { $('#bProg').focus({ preventScroll: true }); } catch (_) { }
}
export const toggleDock = () => dockOpen() ? closeDock() : openDock();
export function setTab(t) {
  if (!TABS[t]) return;
  dk().tab = t; SEQ.closePops(); renderDock(true);
}

// ---- rendering
// what the header shows (tabs, operator panel buttons that depend on the program, the lock line)
function header(st) {
  const tab = dk().tab, p = prog();
  for (const b of $$('#dock [data-dtab]')) { const on = b.dataset.dtab === tab; b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }
  for (const [k, sel] of Object.entries(PANE)) { const el = $(sel); if (el) el.hidden = k !== tab; }
  const au = $('#opAuto'); if (au) { au.checked = p.auto !== false; au.disabled = locked(); }
  opLive(st);
}
// Make the shown pane again when its key changed (force: always)
export function renderDock(force = false) {
  if (!dockOpen()) return;
  const st = progState(), tab = dk().tab, T = TABS[tab], el = $(PANE[tab]);
  header(st);
  if (!T || !el) return;
  const key = T.key(st);
  if (force || built[tab] !== key) {
    const fk = focusKey(document.activeElement);
    T.render(el, st); built[tab] = key;
    if (fk) restoreFocus(fk);
  }
  T.live(el, st);
}
// Called from ribbon.ui() on every change: keep the button and the dock in step with the document
export function dockUi() {
  const b = $('#bProg'); if (b) { const on = dockOpen() && S.mode === 'line'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  forceBadge();
  if (S.mode !== 'line' && dockOpen()) { SEQ.closePops(); return; }
  renderDock();
}
// The live refresh (render loop, ≤ 4 Hz while the dock is open; after an operator command)
export function refreshProg() {
  forceBadge();
  if (!dockOpen() || S.mode !== 'line') return;
  const st = progState(), tab = dk().tab, T = TABS[tab], el = $(PANE[tab]);
  opLive(st);
  if (T && el) {
    const key = T.key(st);
    if (built[tab] !== key) renderDock(); else T.live(el, st);
  }
  lastLive = performance.now();
}
export const liveAge = () => performance.now() - lastLive;

// ---- operator panel
const STATE_TEXT = { idle: 'IDLE', run: 'RUN', stop: 'STOP', fault: 'FAULT' };
const setT = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
const setDis = (el, d) => { if (el && el.disabled !== d) el.disabled = d; };
function opLive(st) {
  const p = prog(), has = p.charts.length > 0, before = world.t === 0 && !S.play, s = before ? 'idle' : st.state;
  const lamp = $('#opLamp');
  if (lamp && lamp.className !== s) lamp.className = s;
  setT($('#opState'), before ? 'READY' : STATE_TEXT[s] || String(s).toUpperCase());
  const alarm = st.charts.some(c => c && c.alarm);
  setDis($('#opStart'), !has); // in RUN, like a panel pushbutton: OP.START for one scan (a step can wait for it)
  setDis($('#opStop'), !has || s !== 'run');
  setDis($('#opReset'), !has || (s === 'idle' && !alarm));
  const sm = $('#opStepMode'); if (sm) { setDis(sm, !has); const v = st.stepMode ? 'true' : 'false'; if (sm.getAttribute('aria-pressed') !== v) sm.setAttribute('aria-pressed', v); }
  setDis($('#opNext'), !has || !st.stepMode || s !== 'run');
  setDis($('#opAck'), !alarm);
  const cur = st.charts.find(c => c && c.id === dk().chart) || st.charts[0], cy = cur && cur.cycles;
  setT($('#opCycle'), cy && cy.n ? `${cur.tag || ''} Cycles ${cy.n} · ${nf(cy.last, 2)} s` : has ? 'Cycles 0' : 'No sequences');
}
// Operator commands: applied at once when the simulation is not playing (before the run or paused), else queued for
// the next scan
export function opCmd(cmd) {
  if (cmd === 'start' && !S.play) { if (!prog().charts.length) return; play(); }
  try { seqCmd(world, cmd, !S.play); } catch (_) { } // paused or before the run: at once; while playing: at the next scan
  refreshProg(); hooks.ui();
}

// ---- forced signals in the status bar
function forceBadge() {
  const b = $('#sbForce'); if (!b) return;
  const n = forceCount(), t = n ? `FORCED ${n}` : 'FORCED';
  if (b.hidden !== !n) b.hidden = !n;
  setT(b, t);
}

// ---- keeping the focus where it was when a pane is made again (keyboard use)
const ATTRS = ['data-sf', 'data-tf', 'data-cf', 'data-af', 'data-io', 'data-vf', 'data-sa', 'data-ta', 'data-act', 'data-ae', 'data-va'];
function focusKey(el) {
  if (!el || !$('#dock') || !$('#dock').contains(el) || el === document.body) return null;
  if (el.id) return '#' + el.id;
  const a = ATTRS.find(x => el.hasAttribute(x)); if (!a) return null;
  const row = el.closest('[data-step],[data-trans],[data-key],[data-var],[data-chart]');
  const rs = row ? ['data-step', 'data-trans', 'data-key', 'data-var', 'data-chart'].find(x => row.hasAttribute(x)) : null;
  return `${rs ? `[${rs}="${cssq(row.getAttribute(rs))}"] ` : ''}[${a}="${cssq(el.getAttribute(a))}"]`;
}
const cssq = s => String(s).replace(/["\\]/g, '\\$&');
function restoreFocus(k) { try { const el = $('#dock').querySelector(k); if (el && !el.disabled) el.focus({ preventScroll: true }); } catch (_) { } }

// ---- the splitter
function grip() {
  const g = $('#dockGrip'); if (!g) return;
  let y0 = 0, h0 = 0, on = false;
  g.addEventListener('pointerdown', e => { on = true; y0 = e.clientY; h0 = $('#dock').getBoundingClientRect().height || S.set.dockH || DOCK_DEF; g.classList.add('drag'); try { g.setPointerCapture(e.pointerId); } catch (_) { } e.preventDefault(); });
  g.addEventListener('pointermove', e => { if (!on) return; S.set.dockH = clampH(h0 + (y0 - e.clientY)); applyH(); });
  const end = () => { if (!on) return; on = false; g.classList.remove('drag'); store.set(KEYSET, S.set); };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  // keyboard: arrows resize by 20 px
  g.tabIndex = 0;
  g.addEventListener('keydown', e => { const d = e.key === 'ArrowUp' ? 20 : e.key === 'ArrowDown' ? -20 : 0; if (!d) return; e.preventDefault(); S.set.dockH = clampH((S.set.dockH || DOCK_DEF) + d); applyH(); store.set(KEYSET, S.set); });
}
// Set the dock height (px, clamped to 160 … 70 % of the middle column) and keep it with the settings
export function setDockH(h) { S.set.dockH = clampH(h); applyH(); store.set(KEYSET, S.set); return S.set.dockH; }

// Event wiring: main.js calls init() once.
export function init(h) {
  hooks = { ...hooks, ...h };
  dk();
  if (!S.set.dockH) S.set.dockH = DOCK_DEF;
  $('#bProg').onclick = toggleDock;
  $('#dockClose').onclick = closeDock;
  for (const b of $$('#dock [data-dtab]')) b.onclick = () => setTab(b.dataset.dtab);
  // tabs: arrow keys move between them
  $('#dock .dtabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const ks = Object.keys(TABS), i = ks.indexOf(dk().tab), j = (i + (e.key === 'ArrowRight' ? 1 : ks.length - 1)) % ks.length;
    e.preventDefault(); setTab(ks[j]); const b = $(`#dock [data-dtab="${ks[j]}"]`); if (b) b.focus();
  });
  const ops = { opStart: 'start', opStop: 'stop', opReset: 'reset', opNext: 'next', opAck: 'ack' };
  for (const [id, c] of Object.entries(ops)) $('#' + id).onclick = () => opCmd(c);
  $('#opStepMode').onclick = () => opCmd(progState().stepMode ? 'stepOff' : 'stepOn');
  $('#opAuto').onchange = e => { SEQ.setAutoStart(e.target.checked); };
  $('#sbForce').onclick = () => { openDock('io'); IO.showForced(); };
  // Esc with the focus in the dock: close an open editor / picker first, else the dock
  $('#dock').addEventListener('keydown', e => {
    if ($('#modal').classList.contains('open')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!SEQ.escape()) closeDock(); return; }
    // the Layout's one-key shortcuts (Space plays, Delete deletes the selected component, arrows nudge it…) are not for
    // the dock: a key pressed in it stays in it. Ctrl / Cmd combinations (Undo, Redo, Save) and F1 go on as everywhere.
    if (!e.ctrlKey && !e.metaKey && !/^F\d+$/.test(e.key)) e.stopPropagation();
  });
  SEQ.init({ render: renderDock, ui: () => hooks.ui(), setTab });
  IO.init({ render: renderDock, ui: () => hooks.ui(), setTab });
  grip(); applyH();
  window.addEventListener('resize', () => { if (dockOpen()) applyH(); });
}
