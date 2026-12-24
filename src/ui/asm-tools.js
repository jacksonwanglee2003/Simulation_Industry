// Exploded View, Bill of Materials and Positions (Mate Controller) PropertyManagers of the Assembly.
// - Exploded View: Explode Steps (components, a direction X/Y/Z, a distance set with a slider or typed);
//   Explode / Collapse. Only the drawing moves (each component's meshes are shifted in its own group), so
//   mates, poses, Save and Export STEP stay as they are; anything that solves the mates collapses the view
//   first. Drawn once per change, nothing animates, so it costs the GPU nothing while idle.
// - Bill of Materials: Parts only, Top-level only or Indented; Export CSV.
// - Positions: save where the mechanism stands under a name, go back to it in one step (with Undo).
import * as THREE from 'three';
import { S } from '../core/state.js';
import { invalidate } from '../core/redraw.js';
import { esc, numStr } from '../core/util.js';
import { bodiesOf } from '../cad/registry.js';
import { getSrc } from '../document/cad-src.js';
import { addExplodeStep, applyPosition, bomCSV, bomRows, delExplodeStep, delPosition, explodeIds, explodeOffsets, savePosition } from '../document/asm-extra.js';
import { beforeSolve, changed, lockMsg, onLoad, persist, pushUndo } from '../document/lifecycle.js';
import { item, locked } from '../document/query.js';
import { mechRef } from '../mates/mech.js';
import { world } from '../viewport/scene.js';
import { download, toast } from './dialogs.js';
import { repane, sec } from './properties.js';
import { ui } from './ribbon.js';

const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const inAsmEnv = () => S.mode === 'design' && S.design && S.design.env === 'asm';
const fileOf = n => (String(n || 'Assembly').trim().replace(/[\\/:*?"<>|]+/g, '-') || 'Assembly');

// ---- the exploded drawing
let shown = new Set(); // components drawn moved
export const exploded = () => shown.size > 0 || !!(S.atool && S.atool.k === 'exp' && S.atool.on);
function draw(off) {
  for (const id of shown) if (!off.has(id)) shift(id, null);
  for (const [id, d] of off) shift(id, d);
  shown = new Set([...off.keys()].filter(id => off.get(id).some(v => v !== 0)));
  invalidate();
}
// shift one component's own meshes by d (assembly coordinates), or back (null)
function shift(id, d) {
  const r = world.rt.get(id); if (!r) return;
  const q = r.g.quaternion.clone().invert(), L = d ? new THREE.Vector3(...d).applyQuaternion(q) : new THREE.Vector3();
  for (const o of r.g.children) if (o !== r.csys) { o.position.copy(L); o.updateMatrixWorld(true); }
}
export function collapseView() { if (!shown.size) { if (S.atool && S.atool.k === 'exp') S.atool.on = 0; return; } for (const id of shown) shift(id, null); shown.clear(); if (S.atool && S.atool.k === 'exp') S.atool.on = 0; invalidate(); }
// the exploded view as the PropertyManager shows it: the steps so far and the one being made
function redrawExp() {
  const T = S.atool; if (!T || T.k !== 'exp') return;
  if (!T.on) { collapseView(); return; }
  const off = explodeOffsets(S.doc);
  if (T.sel.length && T.dist) { const d = dirOf(T); for (const id of explodeIds(S.doc, T.sel)) { const o = off.get(id) || [0, 0, 0]; off.set(id, o.map((v, k) => v + d[k] * T.dist)); } }
  draw(off);
}
const dirOf = T => AX[T.axis].map(v => v * (T.flip ? -1 : 1));
// Explode / Collapse the saved exploded view (without the PropertyManager). Returns the new state.
export function toggleExplode(on) {
  if (!inAsmEnv()) return false;
  const want = on == null ? !shown.size : !!on;
  if (!want) { collapseView(); return false; }
  if (!(S.doc.explode && S.doc.explode.steps.length)) { toast('The assembly has no exploded view yet. Make one with Exploded View.'); return false; }
  draw(explodeOffsets(S.doc));
  return true;
}

// ---- opening and closing
export function openTool(k) {
  if (!inAsmEnv()) return toast('This is in the Assembly environment');
  if (locked()) return lockMsg();
  if (S.mate) return toast('A mate is being created. Click OK or Cancel first.');
  S.mc = null; S.pat = null; S.idf = null;
  if (S.atool && S.atool.k === 'exp' && k !== 'exp') collapseView();
  S.atool = k === 'exp' ? { k, sel: S.sel && item(S.sel) ? [S.sel] : [], axis: 'z', flip: 0, dist: 100, on: 1 } : k === 'bom' ? { k, mode: 'parts' } : { k, name: '' };
  S.tab = 'prop'; ui(); repane();
  if (k === 'exp') redrawExp();
  if (k === 'exp') toast('Exploded View: click components, choose a direction and drag the distance, then Add Step');
}
export function closeTool() { if (!S.atool) return; const ex = S.atool.k === 'exp'; S.atool = null; if (ex) collapseView(); repane(); }
export const atWants = () => !!S.atool && S.atool.k === 'exp' && S.mode === 'design';
// a click on a component while Exploded View is open: add it to the step or take it out
export function atPick(id) {
  const T = S.atool; if (!T || T.k !== 'exp' || !item(id)) return false;
  T.sel = T.sel.includes(id) ? T.sel.filter(x => x !== id) : [...T.sel, id];
  redrawExp(); repane(); return true;
}

// ---- Exploded View steps
export function addStep() {
  const T = S.atool; if (!T || T.k !== 'exp') return null;
  if (!T.sel.length) { toast('Click the components this step moves'); return null; }
  if (!T.dist) { toast('Set the distance of the step'); return null; }
  pushUndo();
  const s = addExplodeStep(S.doc, { ids: T.sel, dir: dirOf(T), dist: T.dist });
  persist(); T.sel = []; T.on = 1;
  redrawExp(); repane();
  toast(`${s.name}: ${s.ids.length} component${s.ids.length === 1 ? '' : 's'} ${numStr(s.dist)} mm along ${T.flip ? '−' : '+'}${T.axis.toUpperCase()}`);
  return s;
}
export function delStep(id) { pushUndo(); delExplodeStep(S.doc, id); persist(); redrawExp(); repane(); }
export function setStepDist(id, v) { const s = ((S.doc.explode && S.doc.explode.steps) || []).find(x => x.id === id); if (!s || !Number.isFinite(v)) return; pushUndo(); s.dist = v; persist(); redrawExp(); }

// ---- Positions
export function savePos(name) {
  if (!inAsmEnv()) return null;
  pushUndo(); const p = savePosition(S.doc, name); persist(); repane();
  if (p) toast(`Saved the position ${p.name}`);
  return p;
}
export function applyPos(id) {
  if (locked()) { lockMsg(); return false; }
  const p = (S.doc.positions || []).find(x => x.id === id); if (!p) return false;
  pushUndo();
  // a coupling mate the position kept no reference for is referenced where the position puts the components
  // (a Gear mate couples turns, not where the teeth stand, as in SolidWorks)
  const reRef = m => { for (const it of S.doc.items) if (world.rt.get(it.id)) world.place(it); world.root.updateMatrixWorld(true); const r = mechRef(world, m); if (r) { m.ref = r; if (m.t === 'gear') m.rf = 2; } };
  applyPosition(S.doc, id, reRef); changed();
  toast(`Moved to the position ${p.name}`);
  return true;
}
export function delPos(id) { pushUndo(); delPosition(S.doc, id); persist(); repane(); }

// ---- BOM
const partInfo = it => { const b = (bodiesOf(it.src) || [])[it.body || 0], s = getSrc(it.src); return { name: b && b.name ? b.name : '', file: s ? s.file || s.name || '' : '' }; };
export const bom = (mode = 'parts') => bomRows(S.doc, mode, partInfo);
export function exportBom(mode) {
  const rows = bom(mode || (S.atool && S.atool.mode) || 'parts');
  if (!rows.length) { toast('The assembly has no parts yet'); return ''; }
  const csv = bomCSV(rows);
  download(fileOf(S.doc.title) + ' BOM.csv', csv, 'text/csv');
  return csv;
}

// ---- the PropertyManagers
const BOMM = [['parts', 'Parts only'], ['top', 'Top-level only'], ['indented', 'Indented']];
export function atoolHTML() {
  const T = S.atool;
  const head = (h, t) => `<div class="hd"><h2>${h}</h2><div>${t}</div></div><div class="mok"><button class="btn pri" id="atClose">✓ Close</button></div>`;
  if (T.k === 'bom') {
    const rows = bom(T.mode);
    return head('Bill of Materials', 'The parts of the assembly with their quantities; suppressed components are left out')
      + `<div class="mtab" role="tablist">${BOMM.map(([k, l]) => `<button data-bm="${k}" class="${T.mode === k ? 'on' : ''}" role="tab">${esc(l)}</button>`).join('')}</div>`
      + sec('BOM', rows.length ? `<table class="bom"><thead><tr><th>Item</th><th>Part</th><th class="n">Qty</th><th>File</th></tr></thead><tbody>${rows.map(r => `<tr${r.sub ? ' class="sub"' : ''}><td>${esc(r.no)}</td><td${r.level ? ' style="padding-left:14px"' : ''}>${r.sub ? '<b>' + esc(r.name) + '</b>' : esc(r.name)}</td><td class="n">${r.qty}</td><td>${esc(r.file)}</td></tr>`).join('')}</tbody></table>` : '<div class="mst">No parts yet</div>')
      + `<div class="r"><button class="btn" id="atCsv">Export CSV</button></div>`;
  }
  if (T.k === 'pos') {
    const list = S.doc.positions || [];
    return head('Positions', 'Save where the mechanism stands and go back to it, as SolidWorks\' Mate Controller does')
      + sec('New Position', `<div class="r"><label>Name</label><input type="text" id="atPosName" value="${esc(T.name || `Position${list.length + 1}`)}"></div><div class="r"><button class="btn" id="atPosSave">Save Current Position</button></div>`)
      + sec('Positions', list.length ? list.map(p => `<div class="r"><label>${esc(p.name)}</label><span><button class="btn" data-posgo="${p.id}">Go</button> <button class="btn" data-posdel="${p.id}" title="Delete">✕</button></span></div>`).join('') : '<div class="mst">No positions saved yet</div>');
  }
  const steps = (S.doc.explode && S.doc.explode.steps) || [];
  const sel = T.sel.length ? T.sel.map(id => esc(item(id)?.name || '?')).join(', ') : 'Click the components this step moves';
  return head('Exploded View', 'Explode Steps move components apart to show how the assembly goes together; mates and positions do not change')
    + `<div class="r"><button class="btn${T.on ? ' on' : ''}" id="atExp">${T.on ? 'Collapse' : 'Explode'}</button></div>`
    + sec('Add Step', `<div class="fsel a${T.sel.length ? '' : ' ph'} act"><i></i><span>${sel}</span></div>`
      + `<div class="mtab" role="tablist">${['x', 'y', 'z'].map(a => `<button data-xa="${a}" class="${T.axis === a ? 'on' : ''}" role="tab">${a.toUpperCase()}</button>`).join('')}</div>`
      + `<label class="ck"><input type="checkbox" data-xf="1"${T.flip ? ' checked' : ''}> Reverse direction</label>`
      + `<div class="r"><label>Distance</label><div class="u"><input type="text" inputmode="decimal" id="atDist" value="${esc(numStr(T.dist))}"><span>mm</span></div></div>`
      + `<input type="range" id="atDrag" min="-1000" max="1000" step="5" value="${Math.max(-1000, Math.min(1000, T.dist))}" style="width:100%">`
      + `<div class="r"><button class="btn pri" id="atAdd">Add Step</button></div>`)
    + sec('Explode Steps', steps.length ? steps.map(s => `<div class="r"><label title="${esc(s.ids.map(id => item(id)?.name || '?').join(', '))}">${esc(s.name)} · ${s.ids.length}</label><span><input type="text" inputmode="decimal" data-xd="${s.id}" value="${esc(numStr(s.dist))}" style="width:64px"> <button class="btn" data-xdel="${s.id}" title="Delete step">✕</button></span></div>`).join('') : '<div class="mst">No steps yet</div>');
}
const numIn = v => parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
export function init() {
  beforeSolve.push(() => { if (shown.size || (S.atool && S.atool.k === 'exp')) collapseView(); });
  onLoad.push(() => { shown.clear(); S.atool = null; });
  const pane = document.getElementById('pane');
  pane.addEventListener('click', e => {
    const T = S.atool; if (!T) return;
    const t = e.target.closest('#atClose,#atCsv,#atPosSave,#atExp,#atAdd,[data-bm],[data-posgo],[data-posdel],[data-xa],[data-xdel]'); if (!t) return;
    e.stopPropagation();
    if (t.id === 'atClose') return closeTool();
    if (t.id === 'atCsv') return exportBom();
    if (t.id === 'atPosSave') { const n = document.getElementById('atPosName'); T.name = ''; return savePos(n ? n.value : ''); }
    if (t.id === 'atExp') { T.on = T.on ? 0 : 1; redrawExp(); return repane(); }
    if (t.id === 'atAdd') return addStep();
    if (t.dataset.bm) { T.mode = t.dataset.bm; return repane(); }
    if (t.dataset.posgo) return applyPos(t.dataset.posgo);
    if (t.dataset.posdel) return delPos(t.dataset.posdel);
    if (t.dataset.xa) { T.axis = t.dataset.xa; T.on = 1; redrawExp(); return repane(); }
    if (t.dataset.xdel) return delStep(t.dataset.xdel);
  });
  pane.addEventListener('change', e => {
    const T = S.atool, el = e.target; if (!T || T.k !== 'exp') return;
    if (el.dataset && el.dataset.xf) { T.flip = el.checked ? 1 : 0; T.on = 1; redrawExp(); }
    if (el.dataset && el.dataset.xd) setStepDist(el.dataset.xd, numIn(el.value));
  });
  pane.addEventListener('input', e => {
    const T = S.atool, el = e.target; if (!T || T.k !== 'exp') return;
    if (el.id === 'atDrag' || el.id === 'atDist') {
      const v = numIn(el.value); if (!Number.isFinite(v)) return;
      T.dist = v; T.on = 1; redrawExp();
      const o = document.getElementById(el.id === 'atDrag' ? 'atDist' : 'atDrag'); if (o) o.value = el.id === 'atDrag' ? numStr(v) : String(v);
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.atool && !(e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) closeTool(); });
}
