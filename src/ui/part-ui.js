// The Part environment's interface: its ribbon, the FeatureManager tree on the left, the
// PropertyManager on the right (Add Relations, dimensions, status of the sketch), the views and the keys.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $, $$, V3, esc } from '../core/util.js';
import * as K from '../cad/sketch.js';
import { addRelation, closePart, deleteFeature, deleteSel, editSketch, editing, exitSketch, newPart, openPart, partUndo, persistPart, pushPartUndo, setDim, skEdit, startSketch } from '../document/part.js';
import { partHooks } from '../document/part-hooks.js';
import { D2R } from '../equipment/catalog.js';
import { cadResize, drawPart, dimText } from '../viewport/cad-view.js';
import { controls } from '../viewport/camera-controls.js';
import { axes, camera, canvas, factory, grid, selHelper, world } from '../viewport/scene.js';
import { cancelPend, editDim, setTool } from '../viewport/sketch-input.js';
import { modal, toast } from './dialogs.js';
import { ui } from './ribbon.js';

const PL_NAME = { XY: 'Top Plane (XY)', XZ: 'Front Plane (XZ)', YZ: 'Right Plane (YZ)' };
const planeName = p => typeof p === 'string' ? PL_NAME[p] || p : 'Face';
const TOOL_HINT = {
  select: 'Select: click geometry, Ctrl+click to add more, drag a point or curve to move it as far as its relations allow',
  line: 'Line: click the start, then each next point · Esc, a double-click or a click on an existing point ends the chain',
  rect: 'Rectangle: click two opposite corners',
  circle: 'Circle: click the center, then a point on the rim',
  arc: '3 Point Arc: click both ends, then a point on the arc',
  slot: 'Straight Slot: click both arc centers, then a point on the side for the width',
  point: 'Point: click to place a point',
  trim: 'Trim: click the piece of a line, circle or arc to remove, up to the nearest crossings',
  dim: 'Smart Dimension: click one item (or two), then click where the dimension goes and type its value',
};
const STATE_TXT = { under: 'Under Defined', full: 'Fully Defined', over: 'Over Defined' };

// ---------- ribbon and status bar ----------
export function partUi() {
  const P = S.pe; if (!P) return;
  const f = editing();
  document.body.classList.toggle('sketch', !!f);
  $$('[data-sk]').forEach(b => b.classList.toggle('on', !!f && b.dataset.sk === P.tool));
  $('#pSketch').disabled = !!f;
  $('#pSketch').classList.toggle('on', !f && !!P.plane);
  $('#pExit').hidden = !f;
  $('#pCons').classList.toggle('on', !!P.cons);
  $('#pUndo').disabled = !P.undo.length; $('#pRedo').disabled = !P.redo.length;
  $('#pDel').disabled = f ? !P.sel.length : P.tsel == null;
  $('#pNormal').disabled = !f && !P.plane;
  $$('[data-set]').forEach(b => b.classList.toggle('on', !!S.set[b.dataset.set]));
  const st = P.st;
  $('#cnt').textContent = f ? (st ? STATE_TXT[st.state] : '') : `${S.part.feats.length} feature${S.part.feats.length === 1 ? '' : 's'}`;
  $('#cnt').style.color = f && st ? (st.state === 'over' ? '#e5484d' : st.state === 'under' ? '#2f7cf6' : '') : '';
  $('#prompt').textContent = f ? TOOL_HINT[P.tool] || ''
    : P.plane ? `${planeName(P.plane)} picked · click Sketch, or double-click the plane, to sketch on it`
    : 'Part · pick a plane (Top, Front or Right) in the tree or the viewport, then click Sketch';
  $('#prompt').style.display = $('#prompt').textContent ? '' : 'none';
}

// ---------- FeatureManager tree ----------
const IC = {
  plane: '<svg class="i" viewBox="0 0 24 24"><path d="M3 8l8-4 10 4-8 4z"/><path d="M3 8v8l10 4 8-4V8"/></svg>',
  origin: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4v16M4 12h16"/><circle cx="12" cy="12" r="2"/></svg>',
  sketch: '<svg class="i" viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16z"/><rect x="3" y="3" width="8" height="6" stroke-dasharray="2 2"/></svg>',
};
export function renderTree() {
  const el = $('#ptree'); if (!el || !S.part) return;
  const P = S.pe, f0 = editing();
  const rows = S.part.feats.map((f, i) => {
    const pre = f.t === 'sketch' && f.state && f.state !== 'full' ? (f.state === 'over' ? '(+) ' : '(-) ') : '';
    const on = P.fi === i || P.tsel === i;
    return `<div class="fi${on ? ' on' : ''}" data-fi="${i}" title="${f.t === 'sketch' ? 'Double-click to edit the sketch' : ''}">${IC[f.t] || IC.sketch}<span>${esc(pre + f.name)}</span><em>${esc(f.t === 'sketch' ? planeName(f.plane).split(' ')[0] : '')}</em>`
      + `<span class="fa"><button data-ed="${i}" title="Edit">Edit</button><button data-dl="${i}" title="Delete this feature">Delete</button></span></div>`;
  }).join('');
  el.innerHTML = `<div class="ph">FeatureManager</div>
  <div class="ptn"><input id="pName" value="${esc(S.part.name)}" aria-label="Part name" title="Part name"></div>
  <div class="ftree">
   <div class="fi">${IC.origin}<span>Origin</span></div>
   ${['XY', 'XZ', 'YZ'].map(p => `<div class="fi sub${P.plane === p && !f0 ? ' on' : ''}" data-pl="${p}" title="Click to pick, double-click to sketch on it">${IC.plane}<span>${PL_NAME[p]}</span></div>`).join('')}
   ${rows}
  </div>
  <div class="empty">${S.part.feats.length ? 'Double-click a sketch to edit it.' : 'Pick a plane, then click Sketch on the ribbon. Draw the profile, add relations and dimensions until it turns black (fully defined).'}</div>`;
  $('#pName').onchange = e => { const v = e.target.value.trim(); if (!v) { e.target.value = S.part.name; return; } pushPartUndo(); S.part.name = v; persistPart(); };
  el.querySelectorAll('[data-pl]').forEach(r => {
    r.onclick = () => { if (editing()) return; P.plane = P.plane === r.dataset.pl ? null : r.dataset.pl; P.tsel = null; redraw(); };
    r.ondblclick = () => { if (!editing()) startSketch(r.dataset.pl); };
  });
  el.querySelectorAll('[data-fi]').forEach(r => {
    const i = +r.dataset.fi;
    r.onclick = e => { if (e.target.closest('button')) return; if (editing()) return; P.tsel = P.tsel === i ? null : i; P.plane = null; redraw(); };
    r.ondblclick = e => { if (e.target.closest('button')) return; if (P.fi !== i) { if (editing()) exitSketch(); editSketch(i); } };
  });
  el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { const i = +b.dataset.ed; if (P.fi === i) return; if (editing()) exitSketch(); editSketch(i); });
  el.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { const i = +b.dataset.dl; P.tsel = null; deleteFeature(i); });
}

// ---------- PropertyManager ----------
const refName = (sk, r) => {
  if (r === 'O') return 'Origin'; if (r === 'H') return 'Horizontal axis'; if (r === 'V') return 'Vertical axis';
  const [id, p] = r.split('.'), e = K.ent(sk, id), n = e ? { line: 'Line', circle: 'Circle', arc: 'Arc', point: 'Point' }[e.t] : 'Item';
  const pn = { a: 'start', b: 'end', c: 'center', s: 'start', e: 'end', p: '' }[p];
  return p ? `${pn ? pn + ' of ' : ''}${n}${id.slice(1)}`.replace(/^./, c => c.toUpperCase()) : `${n}${id.slice(1)}${e && e.cons ? ' (construction)' : ''}`;
};
const GL = { coincident: '◎', horizontal: '—', vertical: '|', parallel: '∥', perpendicular: '⊥', tangent: '◠', equal: '=', symmetric: '⇹', fix: '⚓' };

export function renderSide() {
  const el = $('#pside'); if (!el || !S.part) return;
  const f = editing(), P = S.pe;
  if (!f) {
    const t = P.tsel != null ? S.part.feats[P.tsel] : null;
    el.innerHTML = `<div class="ph">PropertyManager</div>` + (t
      ? `<div class="skst ${t.state || 'under'}">${esc(t.name)}<small>${planeName(t.plane)} · ${STATE_TXT[t.state] || 'Not solved yet'} · ${t.sk.ents.length} item${t.sk.ents.length === 1 ? '' : 's'}, ${t.sk.cons.length} relation${t.sk.cons.length === 1 ? '' : 's'}</small></div><div class="r3" style="grid-template-columns:1fr 1fr"><button class="btn" id="psEdit">Edit Sketch</button><button class="btn" id="psDel">Delete</button></div>`
      : `<div class="empty">Nothing selected. Pick a plane to sketch on, or a feature in the tree.</div>`)
      + `<div class="ph">Keys</div><div class="keys"><b>L R C A</b><span>Line, Rectangle, Circle, Arc</span><b>D</b><span>Smart Dimension</span><b>T</b><span>Trim</span><b>Esc</b><span>End the tool, then select</span><b>N</b><span>Normal To</span><b>1 · F</b><span>Isometric · Zoom to Fit</span><b>Ctrl+Z</b><span>Undo</span></div>`;
    if (t) { $('#psEdit').onclick = () => editSketch(P.tsel); $('#psDel').onclick = () => { const i = P.tsel; P.tsel = null; deleteFeature(i); }; }
    return;
  }
  const sk = f.sk, st = P.st || { state: 'under', dof: 0, conflict: [], redundant: [] };
  const bad = new Set([...(st.conflict || []), ...(st.redundant || [])]);
  const selCons = P.sel.filter(r => /^K\d+$/.test(r)), selGeo = P.sel.filter(r => !/^K\d+$/.test(r));
  let h = `<div class="ph">${esc(f.name)} · ${planeName(f.plane)}</div>`;
  h += `<div class="skst ${st.state}">${STATE_TXT[st.state]}<small>${st.state === 'under' ? `${st.dof} degree${st.dof === 1 ? '' : 's'} of freedom left · blue items can still move` : st.state === 'over' ? 'Some relations or dimensions fight each other (red). Delete one of them.' : 'Every item is fixed in size and place'}</small></div>`;
  if (selGeo.length) {
    h += `<div class="ph">Selected Entities</div><div class="chips">${selGeo.map(r => `<span class="chip">${esc(refName(sk, r))}</span>`).join('')}</div>`;
    const ap = K.applicable(sk, selGeo), rel = ap.filter(t => !K.DIMS.has(t)), dims = ap.filter(t => K.DIMS.has(t));
    if (rel.length) h += `<div class="ph">Add Relations</div><div class="rels">${rel.map(t => `<button data-rel="${t}" title="${K.CON_NAMES[t]}"><b>${GL[t] || ''}</b>${K.CON_NAMES[t]}</button>`).join('')}</div>`;
    if (dims.length) h += `<div class="ph">Add Dimension</div><div class="rels">${dims.map(t => `<button data-rel="${t}" title="${K.CON_NAMES[t]} from the current size">${K.CON_NAMES[t]}</button>`).join('')}</div>`;
    const ents = selGeo.filter(r => !r.includes('.') && K.ent(sk, r));
    if (ents.length) h += `<label class="crow"><input type="checkbox" id="psCons" style="width:auto;height:auto"${ents.every(r => K.ent(sk, r).cons) ? ' checked' : ''}><span>For construction</span></label>`;
  }
  for (const id of selCons) {
    const k = sk.cons.find(x => x.id === id); if (!k || !K.DIMS.has(k.t)) continue;
    h += `<div class="ph">${K.CON_NAMES[k.t]}</div><div class="crow"><span>Value (${k.t === 'angle' ? '°' : 'mm'})</span><input type="number" step="any" data-dv="${k.id}" value="${+(+k.v).toFixed(4)}"></div>`;
  }
  const rels = sk.cons.filter(k => !K.DIMS.has(k.t)), dims = sk.cons.filter(k => K.DIMS.has(k.t));
  const row = k => `<div class="crow${bad.has(k.id) ? ' bad' : ''}${P.sel.includes(k.id) ? ' on' : ''}" data-k="${k.id}"><span>${GL[k.t] ? GL[k.t] + ' ' : ''}${K.CON_NAMES[k.t]}${K.DIMS.has(k.t) ? ' ' + esc(dimText(k)) : ''}</span><small>${esc(k.r.map(r => refName(sk, r)).join(', '))}</small><button class="lnk" data-del="${k.id}" title="Delete">×</button></div>`;
  h += `<div class="ph">Existing Relations (${rels.length})</div>${rels.map(row).join('') || '<div class="empty">None yet. Select items and pick a relation above.</div>'}`;
  h += `<div class="ph">Dimensions (${dims.length})</div>${dims.map(row).join('') || '<div class="empty">None yet. Use Smart Dimension (D).</div>'}`;
  h += `<div class="r3" style="grid-template-columns:1fr;padding:10px 12px"><button class="btn pri" id="psExit">Exit Sketch</button></div>`;
  el.innerHTML = h;
  el.querySelectorAll('[data-rel]').forEach(b => b.onclick = () => {
    const t = b.dataset.rel, k = addRelation(t, selGeo);
    if (S.pe.st && S.pe.st.state === 'over' && k) { toast(`${K.CON_NAMES[t]} over-defines the sketch, so it was not added`); partUndo(); return; }
    if (K.DIMS.has(t) && k) { S.pe.sel = [k.id]; redraw(); }
  });
  const cb = $('#psCons'); if (cb) cb.onchange = () => skEdit(sk => { for (const r of selGeo) { const e = K.ent(sk, r); if (!e) continue; if (cb.checked) e.cons = 1; else delete e.cons; } });
  el.querySelectorAll('[data-dv]').forEach(i => i.onchange = () => { const k = sk.cons.find(x => x.id === i.dataset.dv); let v = parseFloat(i.value); if (!k) return; if (!setDim(i.dataset.dv, v)) redraw(); });
  el.querySelectorAll('.crow[data-k]').forEach(r => r.onclick = e => {
    if (e.target.closest('[data-del]')) return;
    const id = r.dataset.k, add = e.ctrlKey || e.metaKey || e.shiftKey;
    P.sel = add ? (P.sel.includes(id) ? P.sel.filter(x => x !== id) : [...P.sel, id]) : [id]; redraw();
  });
  el.querySelectorAll('.crow[data-k]').forEach(r => r.ondblclick = () => { const k = sk.cons.find(x => x.id === r.dataset.k); if (k && K.DIMS.has(k.t)) editDim(k.id); });
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const id = b.dataset.del; skEdit(sk => K.remove(sk, [id])); P.sel = P.sel.filter(x => x !== id); redraw(); });
  $('#psExit').onclick = () => exitSketch();
}

// ---------- views ----------
function partBox() {
  const b = new THREE.Box3();
  for (const f of S.part.feats) if (f.t === 'sketch' && !f.hide) for (const e of f.sk.ents) for (const p of K.ptsOf(e).map(r => K.pt(f.sk, r)).concat(e.r ? [K.add(e.c, [e.r, e.r]), K.sub(e.c, [e.r, e.r])] : [])) b.expandByPoint(new V3(...K.to3(f.plane, p)));
  b.expandByPoint(new V3(0, 0, 0));
  return b;
}
function look(dir, box, keepTarget) {
  const b = box || partBox(), c = b.getCenter(new V3()), size = Math.max(b.getSize(new V3()).length() * 1.3, 240);
  const d = new V3(...dir).normalize(), asp = Math.max(camera.aspect, 0.4);
  const dist = size / 2 / Math.tan(camera.fov * D2R / 2) / Math.min(asp, 1);
  camera.position.copy(c).addScaledVector(d, dist); controls.target.copy(c);
  camera.near = Math.max(dist / 500, 0.05); camera.far = dist * 50; camera.updateProjectionMatrix(); controls.update();
}
const ISO = [-0.75, -1, 0.85];
export function isoView() { look(ISO); }
// Looks straight at a plane. The orbit's up stays Z, so looking down Z is tilted by a hair.
export function normalTo(plane) {
  if (!plane) return;
  const f = K.frameOf(plane), n = [...f.n];
  if (Math.abs(n[2]) > 0.999) n[1] -= 0.0001 * Math.sign(n[2] || 1);
  look(n);
}
export function fitView() {
  const d = camera.position.clone().sub(controls.target).normalize();
  look(d.toArray());
}

// ---------- hooks ----------
let saved = null;
function redraw(light) { drawPart(); if (!light) { renderTree(); renderSide(); } partUi(); }
function enter() {
  saved = { root: world.root.visible, grid: grid.visible, axes: axes.visible, hall: factory.visible };
  world.root.visible = false; grid.visible = false; axes.visible = false; selHelper.visible = false;
  if (typeof factory.setVisible === 'function') factory.setVisible(false);
  cadResize(); isoView();
}
function leave() {
  canvas.classList.remove('cross');
  document.body.classList.remove('sketch');
  if (saved) { world.root.visible = saved.root; grid.visible = !!S.set.grid; axes.visible = !!S.set.axes; }
  saved = null;
  drawPart();
  ui();
  if (typeof factory.setVisible === 'function' && S.set.hall) factory.setVisible(true);
}
function enterSketch(f) { normalTo(f.plane); setTool(S.pe.tool); redraw(); }
function exitSk() { canvas.classList.remove('cross'); isoView(); redraw(); }
function sketchOn(plane) { if (!editing()) startSketch(plane); }
Object.assign(partHooks, { enter, leave, redraw, enterSketch, exitSketch: exitSk, sketchOn });

// Pick a plane when Sketch is pressed with none picked.
function askPlane() {
  modal('Sketch on which plane?', `<p>Pick the plane for the new sketch. You can also double-click a plane in the viewport.</p><div class="r3" style="padding:0">${['XY', 'XZ', 'YZ'].map(p => `<button class="btn" data-pp="${p}">${PL_NAME[p]}</button>`).join('')}</div>`, [{ t: 'Cancel' }]);
  $$('#mbox [data-pp]').forEach(b => b.onclick = () => { $('#modal').classList.remove('open'); startSketch(b.dataset.pp); });
}

export function partKey(e) {
  const k = e.key, ctrl = e.ctrlKey || e.metaKey, P = S.pe, f = editing();
  if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); partUndo(e.shiftKey); return; }
  if (ctrl && (k === 'y' || k === 'Y')) { e.preventDefault(); partUndo(true); return; }
  if (ctrl || e.altKey) return;
  switch (k) {
    case 'Escape':
      if (cancelPend()) break;
      if (f && P.tool !== 'select') { setTool('select'); break; }
      if (P.sel.length || P.tsel != null || P.plane) { P.sel = []; P.tsel = null; P.plane = null; redraw(); break; }
      break;
    case 'Delete': case 'Backspace':
      e.preventDefault();
      if (f) deleteSel(); else if (P.tsel != null) { const i = P.tsel; P.tsel = null; deleteFeature(i); }
      break;
    case 'Enter': if (f && !P.pend) exitSketch(); break;
    case 'l': case 'L': if (f) setTool('line'); break;
    case 'r': case 'R': if (f) setTool('rect'); break;
    case 'c': case 'C': if (f) setTool('circle'); break;
    case 'a': case 'A': if (f) setTool('arc'); break;
    case 'd': case 'D': if (f) setTool('dim'); break;
    case 't': case 'T': if (f) setTool('trim'); break;
    case 's': case 'S': if (f) setTool('select'); break;
    case 'n': case 'N': normalTo(f ? f.plane : P.plane); break;
    case '1': isoView(); break;
    case 'f': case 'F': fitView(); break;
  }
}

export function init() {
  $('#bPart').onclick = () => openPart();
  $('#bPartClose').onclick = () => closePart();
  $('#bPartNew').onclick = () => { if (editing()) exitSketch(); newPart(); isoView(); };
  $('#pSketch').onclick = () => { if (editing()) return; if (S.pe.plane) startSketch(S.pe.plane); else askPlane(); };
  $('#pExit').onclick = () => exitSketch();
  $$('[data-sk]').forEach(b => b.onclick = () => setTool(b.dataset.sk));
  $('#pCons').onclick = () => {
    const f = editing(); if (!f) return;
    const ents = S.pe.sel.filter(r => !r.includes('.') && K.ent(f.sk, r));
    if (ents.length) { const on = !ents.every(r => K.ent(f.sk, r).cons); skEdit(sk => { for (const r of ents) { const e = K.ent(sk, r); if (on) e.cons = 1; else delete e.cons; } }); }
    else { S.pe.cons = !S.pe.cons; toast(S.pe.cons ? 'New geometry is drawn as construction' : 'New geometry is drawn as normal geometry'); redraw(true); }
  };
  $('#pUndo').onclick = () => partUndo(false);
  $('#pRedo').onclick = () => partUndo(true);
  $('#pDel').onclick = () => { if (editing()) deleteSel(); else if (S.pe.tsel != null) { const i = S.pe.tsel; S.pe.tsel = null; deleteFeature(i); } };
  $('#pNormal').onclick = () => { const f = editing(); normalTo(f ? f.plane : S.pe.plane); };
  $('#pIso').onclick = () => isoView();
  $('#pFit').onclick = () => fitView();
}
