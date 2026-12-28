// The Part environment's interface: its ribbon, the FeatureManager tree on the left, the
// PropertyManager (sharing the left pane with the tree) (Add Relations, dimensions, status of the sketch), the views and the keys.
import * as THREE from 'three';
import { S, poke } from '../core/state.js';
import { invalidate } from '../core/redraw.js';
import { $, $$, V3, esc, nf } from '../core/util.js';
import * as K from '../cad/sketch.js';
import { addRelation, childFeatures, closePart, deleteFeature, deleteSel, editSketch, editing, exitSketch, newPart, openPart, partUndo, persistPart, pushPartUndo, setDim, skEdit, startSketch } from '../document/part.js';
import { partHooks } from '../document/part-hooks.js';
import { KINDS, cancelFeature, editFeature, exportStep, kindOf, newFeature, okFeature, openPartFile, savePartFile, selectOnBody, sketchOnFace } from '../document/part-features.js';
import { faceFrame } from '../cad/part-build.js';
import { bodyResize, drawBody, releaseBody } from '../viewport/body-view.js';
import { renderFeatureSide, sigName } from './part-pm.js';
import { D2R } from '../equipment/catalog.js';
import { cadResize, drawPart, dimText } from '../viewport/cad-view.js';
import { controls } from '../viewport/camera-controls.js';
import { CAM_FOV, axes, backdrop, camera, canvas, factory, grid, selHelper, world } from '../viewport/scene.js';
import { cancelPend, convertPicks, editDim, setTool } from '../viewport/sketch-input.js';
import { closeModal, modal, toast } from './dialogs.js';
import { setCorner, ui } from './ribbon.js';
import { ic } from './icons.js';
import { showMenu } from './context-menu.js';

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
  convert: 'Convert Entities: click a model edge, or a face for all its edges, to project it into the sketch (fixed to the model)',
  dim: 'Smart Dimension: click one item (or two), then click where the dimension goes and type its value',
};
const STATE_TXT = { under: 'Under Defined', full: 'Fully Defined', over: 'Over Defined' };

// ---------- ribbon and status bar ----------
// The CommandManager tab (Features or Sketch) and the left pane (FeatureManager or PropertyManager)
// follow what is going on, as in SolidWorks; a click on a tab overrides that until the state changes.
let tabPin = null, tabAuto = null, pmPin = null, pmAuto = null, pendTool = null, pendConvert = null;
// the selected tab of a tab row, for screen readers (written only when it changes: a page change redraws the 3D view)
const ariaSel = (id, on) => { const e = $(id); if (e && e.getAttribute('aria-selected') !== String(on)) e.setAttribute('aria-selected', String(on)); };
export function partUi() {
  poke();
  const P = S.pe; if (!P) return;
  const f = editing();
  document.body.classList.toggle('sketch', !!f);
  if (!!f !== tabAuto) { tabAuto = !!f; tabPin = null; }
  const skTab = tabPin != null ? tabPin : tabAuto;
  document.body.classList.toggle('sktab', skTab);
  ariaSel('#ptFeat', !skTab); ariaSel('#ptSketch', skTab);
  const pa = !!P.dlg || !!(f && P.sel.length);
  if (pa !== pmAuto) { pmAuto = pa; pmPin = null; }
  const pmTab = pmPin != null ? pmPin : pmAuto;
  document.body.classList.toggle('pmv', pmTab);
  ariaSel('#mtTree', !pmTab); ariaSel('#mtPm', pmTab);
  setCorner(P.dlg ? okFeature : f ? () => { if (!P.pend) exitSketch(); } : null, P.dlg ? cancelFeature : null,
    P.dlg ? 'OK (Enter)' : 'Exit Sketch (Enter)');
  $$('[data-sk]').forEach(b => b.classList.toggle('on', !!f && b.dataset.sk === P.tool));
  $('#pSketch').disabled = !!f;
  $('#pSketch').classList.toggle('on', !f && !!P.plane);
  $('#pExit').hidden = !f;
  $('#pCons').classList.toggle('on', !!P.cons);
  $('#pUndo').disabled = !P.undo.length; $('#pRedo').disabled = !P.redo.length;
  $('#pDel').disabled = f ? !P.sel.length : P.tsel == null;
  $('#pNormal').disabled = !f && !P.plane;
  { const allHid = ['XY', 'XZ', 'YZ'].every(plHidden), b = $('#pPlanes'); b.classList.toggle('on', !allHid); b.title = (allHid ? 'Show' : 'Hide') + ' the Top, Front and Right planes'; }
  $$('[data-feat]').forEach(b => b.classList.toggle('on', !!P.dlg && P.dlg.kind === b.dataset.feat));
  $$('[data-set]').forEach(b => b.classList.toggle('on', !!S.set[b.dataset.set]));
  const st = P.st;
  const vol = P.full && P.full.mesh ? ` · ${nf(P.full.volume, 0)} mm³` : '';
  $('#cnt').textContent = f ? (st ? STATE_TXT[st.state] : '') : P.busy ? 'Rebuilding…' : `${S.part.feats.length} feature${S.part.feats.length === 1 ? '' : 's'}${vol}`;
  $('#cnt').style.color = f && st ? (st.state === 'over' ? '#e5484d' : st.state === 'under' ? '#2f7cf6' : '') : '';
  $('#prompt').textContent = f ? TOOL_HINT[P.tool] || ''
    : P.dlg ? (P.dlg.pick ? 'Pick in the graphics area for the box highlighted in orange' : `${KINDS[P.dlg.kind].title}: set the options, then OK`)
    : P.plane ? `${planeName(P.plane)} selected · click Sketch to sketch on it`
    : (P.bsel || []).length ? `${P.bsel.length} item${P.bsel.length === 1 ? '' : 's'} selected (${P.bsel.map(b => sigName(b.info)).join(', ')})`
    : 'Select a plane or a flat face, then click Sketch';
  $('#prompt').title = $('#prompt').textContent;
  $('#prompt').style.display = $('#prompt').textContent ? '' : 'none';
}

// ---------- FeatureManager tree ----------
const IC = Object.fromEntries(['plane', 'origin', 'extrude', 'cut', 'rcut', 'revolve', 'fillet', 'chamfer', 'hole', 'lpattern', 'cpattern', 'mirror', 'import'].map(k => [k, ic(k)]));
IC.sketch = ic('skItem');
IC.eye = ic('eye'); IC.eyeOff = ic('eyeOff');
// Show or hide the origin planes (Top, Front, Right), as SolidWorks' Hide/Show. Saved with the part.
const plHidden = k => ((S.part && S.part.hidePl) || []).includes(k);
export function setPlanesHidden(keys, hide) {
  const h = new Set(S.part.hidePl || []);
  for (const k of keys) if (hide) h.add(k); else h.delete(k);
  S.part.hidePl = ['XY', 'XZ', 'YZ'].filter(k => h.has(k));
  if (hide && keys.includes(S.pe.plane) && !editing()) { S.pe.plane = null; S.pe.planeFace = null; }
  if (S.pe.hoverPlane && h.has(S.pe.hoverPlane)) S.pe.hoverPlane = null;
  persistPart(); redraw();
}
// Hide/Show Planes on the heads-up toolbar: hides all three when any shows, else shows them all.
export function togglePlanes() { const anyOn = ['XY', 'XZ', 'YZ'].some(k => !plHidden(k)); setPlanesHidden(['XY', 'XZ', 'YZ'], anyOn); }
export function renderTree() {
  const el = $('#ptree'); if (!el || !S.part) return;
  const P = S.pe, f0 = editing();
  const stat = (P.full && P.full.status) || {}, dlg = P.dlg;
  const rows = S.part.feats.map((f, i) => {
    const pre = f.t === 'sketch' && f.state && f.state !== 'full' ? (f.state === 'over' ? '(+) ' : '(-) ') : '';
    const on = P.fi === i || P.tsel === i || (dlg && dlg.fi === i);
    const st = stat[f.id], cls = (st && !st.ok ? ' bad' : st && st.warn ? ' warn' : '') + (dlg && dlg.fi >= 0 && i > dlg.fi ? ' roll' : '') + (f.off ? ' roll' : '');
    const tip = st && !st.ok ? st.err : st && st.warn ? st.warn : f.t === 'sketch' ? 'Double-click to edit the sketch' : 'Double-click to edit the feature';
    return `<div class="fi${on ? ' on' : ''}${cls}" data-fi="${i}" title="${esc(tip)}">${IC[kindOf(f)] || IC.sketch}<span>${esc(pre + f.name)}</span><em>${esc(f.t === 'sketch' ? planeName(f.plane).split(' ')[0] : '')}</em>`
      + `<span class="fa"><button data-ed="${i}" title="Edit">Edit</button><button data-dl="${i}" title="Delete this feature">Delete</button></span></div>`;
  }).join('');
  el.innerHTML = `<div class="ph">FeatureManager</div>
  <div class="ptn"><input id="pName" value="${esc(S.part.name)}" aria-label="Part name" title="Part name"></div>
  <div class="ftree">
   <div class="fi">${IC.origin}<span>Origin</span></div>
   ${['XY', 'XZ', 'YZ'].map(p => { const h = plHidden(p); return `<div class="fi sub${P.plane === p && !f0 ? ' on' : ''}${h ? ' hid' : ''}" data-pl="${p}" title="Click to pick, double-click to sketch on it, right-click for Sketch, Normal To and ${h ? 'Show' : 'Hide'}">${IC.plane}<span>${PL_NAME[p]}</span><button class="eye" data-eye="${p}" title="${h ? 'Show' : 'Hide'} ${esc(PL_NAME[p])}" aria-label="${h ? 'Show' : 'Hide'} ${esc(PL_NAME[p])}" aria-pressed="${h}">${h ? IC.eyeOff : IC.eye}</button></div>`; }).join('')}
   ${rows}
  </div>
  <div class="empty">${S.part.feats.length ? 'Double-click a sketch or feature to edit it. Features in red failed: hover for the reason.' : 'Pick a plane, then click Sketch on the ribbon. Draw the profile, add relations and dimensions until it turns black (fully defined), then click Extruded Boss or Revolved Boss.'}</div>`;
  $('#pName').onchange = e => { const v = e.target.value.trim(); if (!v) { e.target.value = S.part.name; return; } pushPartUndo(); S.part.name = v; persistPart(); };
  el.querySelectorAll('[data-pl]').forEach(r => {
    r.oncontextmenu = e => {
      e.preventDefault(); showMenu(e.clientX, e.clientY, planeMenu(r.dataset.pl));
    };
    r.onclick = e => { if (e.target.closest('.eye')) { e.stopPropagation(); setPlanesHidden([r.dataset.pl], !plHidden(r.dataset.pl)); return; } if (editing() || P.dlg) return; P.plane = P.plane === r.dataset.pl ? null : r.dataset.pl; P.planeFace = null; P.bsel = []; P.tsel = null; redraw(); };
    r.ondblclick = e => { if (e.target.closest('.eye')) return; if (!editing() && !P.dlg) startSketch(r.dataset.pl); };
  });
  el.querySelectorAll('[data-fi]').forEach(r => {
    const i = +r.dataset.fi;
    r.onclick = e => { if (e.target.closest('button')) return; if (editing() || P.dlg) return; P.tsel = P.tsel === i ? null : i; P.plane = null; P.planeFace = null; P.bsel = []; redraw(); };
    r.ondblclick = e => { if (e.target.closest('button')) return; editAt(i); };
  });
  el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => editAt(+b.dataset.ed));
  el.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { const i = +b.dataset.dl; if (P.dlg) cancelFeature(); P.tsel = null; askDelete(i); });
}

// Right-click menu of an origin plane, in the tree or the graphics area: the context toolbar on top
// (Sketch, Normal To, Show/Hide), as in SolidWorks, then the same commands as words.
function planeMenu(k) {
  const P = S.pe, h = plHidden(k), anyOn = ['XY', 'XZ', 'YZ'].some(x => !plHidden(x)), busy = !!(editing() || P.dlg);
  const sk = () => { if (!editing() && !S.pe.dlg) startSketch(k); };
  return [{ bar: [{ ic: ic('sketch'), t: 'Sketch', fn: sk, dis: busy, id: 'cbSketch' }, { ic: ic('normal'), t: 'Normal To', fn: () => normalTo(k), id: 'cbNormal' }, { ic: ic(h ? 'eye' : 'eyeOff'), t: h ? 'Show' : 'Hide', fn: () => setPlanesHidden([k], !h), id: 'cbHide' }] },
    { h: PL_NAME[k] }, { l: 'Sketch', sub: 'Start a sketch on this plane', fn: sk, dis: busy }, { l: 'Normal To', sub: 'Look straight at this plane', fn: () => normalTo(k) },
    { l: h ? 'Show' : 'Hide', fn: () => setPlanesHidden([k], !h) }, '-', { l: anyOn ? 'Hide All Planes' : 'Show All Planes', fn: togglePlanes }];
}
// Right-click in the graphics area (outside a sketch) on an origin plane or a face of the body: select it, then
// show its context toolbar. Only a flat face can carry a sketch.
function viewMenu(x, y, t) {
  const P = S.pe; if (!P || editing() || P.dlg) return;
  if (t.plane) {
    if (P.plane !== t.plane) { P.plane = t.plane; P.planeFace = null; P.bsel = []; P.tsel = null; redraw(); }
    showMenu(x, y, planeMenu(t.plane)); return;
  }
  const b = t.face, flat = b.kind === 'face' && b.info && b.info.k === 'plane';
  if (!(P.bsel || []).some(s => s.kind === b.kind && s.i === b.i)) selectOnBody(b);
  const sk = () => { if (!editing() && !S.pe.dlg) sketchOnFace(b); }, nt = () => normalTo(faceFrame(b.info));
  showMenu(x, y, [{ bar: [{ ic: ic('sketch'), t: flat ? 'Sketch' : 'Sketch (needs a flat face)', fn: sk, dis: !flat, id: 'cbSketch' }, { ic: ic('normal'), t: 'Normal To', fn: nt, dis: !flat, id: 'cbNormal' }] },
    { h: flat ? 'Face (flat)' : 'Face' }, { l: 'Sketch', sub: flat ? 'Start a sketch on this face' : 'Only a flat face can carry a sketch', fn: sk, dis: !flat },
    { l: 'Normal To', sub: 'Look straight at this face', fn: nt, dis: !flat }, '-', { l: 'Clear Selection', k: 'Esc', fn: () => selectOnBody(null) }]);
}

// Edit a sketch or a feature from the tree.
function editAt(i) {
  const P = S.pe, f = S.part.feats[i]; if (!f) return;
  if (f.t === 'sketch') { if (P.fi === i) return; if (P.dlg) cancelFeature(); if (editing()) exitSketch(); editSketch(i); }
  else if (!P.dlg || P.dlg.fi !== i) editFeature(i);
}

// ---------- PropertyManager ----------
const refName = (sk, r) => {
  if (r === 'O') return 'Origin'; if (r === 'H') return 'Horizontal axis'; if (r === 'V') return 'Vertical axis';
  const [id, p] = r.split('.'), e = K.ent(sk, id), n = e ? { line: 'Line', circle: 'Circle', arc: 'Arc', point: 'Point' }[e.t] : 'Item';
  const pn = { a: 'start', b: 'end', c: 'center', s: 'start', e: 'end', p: '' }[p];
  return p ? `${pn ? pn + ' of ' : ''}${n}${id.slice(1)}`.replace(/^./, c => c.toUpperCase()) : `${n}${id.slice(1)}${e && e.cons ? ' (construction)' : ''}`;
};
const GL = { coincident: '◎', horizontal: '—', vertical: '|', parallel: '∥', perpendicular: '⊥', tangent: '◠', equal: '=', symmetric: '⇹', midpoint: '◇', fix: '⚓', concentric: '◎', coradial: '◉', collinear: '⋯' };
// Small pictures of the relations, for the Add Relations and Existing Relations lists (16 × 16, sketch blue
// for the geometry, dark for the mark the relation adds).
const RS = (d) => `<svg class="ri" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const B = 'stroke="#1a5fd0"', DKS = 'stroke="#2b3138"';
const REL_IC = {
  coincident: RS(`<path ${B} d="M2 13L8 7l6 3"/><circle cx="8" cy="7" r="2" fill="#2b3138" stroke="none"/>`),
  horizontal: RS(`<path ${B} d="M2 8h12" stroke-width="2"/><path ${DKS} d="M3 12h2M7 12h2M11 12h2"/>`),
  vertical: RS(`<path ${B} d="M8 2v12" stroke-width="2"/><path ${DKS} d="M12 3v2M12 7v2M12 11v2"/>`),
  parallel: RS(`<path ${B} d="M3 12L10 3M7 14l7-9"/>`),
  perpendicular: RS(`<path ${B} d="M2.5 13.5h11M6 13.5V2.5"/><path ${DKS} d="M6 10.5h3v3"/>`),
  tangent: RS(`<circle ${B} cx="8" cy="10" r="4"/><path ${B} d="M1.5 6h13"/>`),
  equal: RS(`<path ${B} d="M2 4h5M9 12h5"/><path ${DKS} d="M6 7h4M6 9h4"/>`),
  symmetric: RS(`<path ${DKS} d="M8 1.5v13" stroke-dasharray="2 1.6"/><circle cx="4" cy="8" r="1.6" fill="#1a5fd0" stroke="none"/><circle cx="12" cy="8" r="1.6" fill="#1a5fd0" stroke="none"/>`),
  midpoint: RS(`<path ${B} d="M1.5 12.5L14.5 3.5"/><path d="M8 5l3 3-3 3-3-3z" fill="#2b3138" stroke="none"/>`),
  fix: RS(`<path ${DKS} d="M8 2.5v8M5 5.5h6M3.5 9.5c0 3 9 3 9 0"/><circle ${DKS} cx="8" cy="2.5" r="1"/>`),
  concentric: RS(`<circle ${B} cx="8" cy="8" r="6"/><circle ${B} cx="8" cy="8" r="3"/><circle cx="8" cy="8" r="1" fill="#2b3138" stroke="none"/>`),
  coradial: RS(`<circle ${B} cx="8" cy="8" r="5.5"/><path ${DKS} d="M8 8l4-4" /><circle cx="8" cy="8" r="1" fill="#2b3138" stroke="none"/>`),
  collinear: RS(`<path ${B} d="M1.5 12.5l4.5-3M10 6.5l4.5-3"/><path ${DKS} d="M6.5 9.2l3-2" stroke-dasharray="1.2 1.4"/>`),
};
const relIc = t => REL_IC[t] || `<b>${GL[t] || ''}</b>`;
// SolidWorks names the item kinds in its lists Line1, Arc2, Point3; an end of a line is Point1 of Line1.
const ENT_IC = { line: RS(`<path ${B} d="M2.5 13.5L13.5 2.5"/>`), circle: RS(`<circle ${B} cx="8" cy="8" r="5.5"/>`), arc: RS(`<path ${B} d="M2.5 12A6 6 0 0 1 13.5 12"/>`), point: RS(`<circle cx="8" cy="8" r="2" fill="#1a5fd0" stroke="none"/>`), pt: RS(`<circle cx="8" cy="8" r="2" fill="#1a5fd0" stroke="none"/>`) };

export function renderSide() {
  const el = $('#pside'); if (!el || !S.part) return;
  const f = editing(), P = S.pe;
  if (!f && P.dlg) { renderFeatureSide(el); return; }
  if (!f) {
    const t = P.tsel != null ? S.part.feats[P.tsel] : null;
    if (t && t.t !== 'sketch') {
      const st = P.full && P.full.status[t.id];
      el.innerHTML = `<div class="ph">PropertyManager</div><div class="skst ${st && !st.ok ? 'over' : 'full'}">${esc(t.name)}<small>${esc(KINDS[kindOf(t)].title)}${st && !st.ok ? ' · ' + esc(st.err) : st && st.warn ? ' · ' + esc(st.warn) : ''}</small></div><div class="r3" style="grid-template-columns:1fr 1fr"><button class="btn" id="psEdit">Edit Feature</button><button class="btn" id="psDel">Delete</button></div>`;
      $('#psEdit').onclick = () => editFeature(P.tsel); $('#psDel').onclick = () => { const i = P.tsel; P.tsel = null; askDelete(i); };
      return;
    }
    el.innerHTML = `<div class="ph">PropertyManager</div>` + (t
      ? `<div class="skst ${t.state || 'under'}">${esc(t.name)}<small>${planeName(t.plane)} · ${STATE_TXT[t.state] || 'Not solved yet'} · ${t.sk.ents.length} item${t.sk.ents.length === 1 ? '' : 's'}, ${t.sk.cons.length} relation${t.sk.cons.length === 1 ? '' : 's'}</small></div><div class="r3" style="grid-template-columns:1fr 1fr"><button class="btn" id="psEdit">Edit Sketch</button><button class="btn" id="psDel">Delete</button></div>`
      : `<div class="empty">Select a plane, a face or a feature.</div>`);
    if (t) { $('#psEdit').onclick = () => editSketch(P.tsel); $('#psDel').onclick = () => { const i = P.tsel; P.tsel = null; askDelete(i); }; }
    return;
  }
  const sk = f.sk, st = P.st || { state: 'under', dof: 0, conflict: [], redundant: [] };
  const bad = new Set([...(st.conflict || []), ...(st.redundant || [])]);
  const selCons = P.sel.filter(r => /^K\d+$/.test(r)), selGeo = P.sel.filter(r => !/^K\d+$/.test(r));
  let h = `<div class="ph">${esc(f.name)} · ${planeName(f.plane)}</div>`;
  h += `<div class="skst ${st.state}">${STATE_TXT[st.state]}<small>${st.state === 'under' ? `${st.dof} degree${st.dof === 1 ? '' : 's'} of freedom left · blue items can still move` : st.state === 'over' ? 'Some relations or dimensions fight each other (red). Delete one of them.' : 'Every item is fixed in size and place'}</small></div>`;
  // Ctrl-select (or one item): the Properties of the selection, as SolidWorks shows them: the items, the
  // relations and dimensions already on them, whether they are defined, every relation that can be added,
  // and For construction.
  let near = [];
  if (selGeo.length) {
    const own = new Set(selGeo.map(K.owner));
    near = sk.cons.filter(k => k.r.some(r => own.has(K.owner(r))));
  }
  // a row lit in the lists stays lit only while it is still listed
  if (P.focus && !selGeo.includes(P.focus) && !near.some(k => k.id === P.focus)) P.focus = null;
  if (selGeo.length) {
    const own = new Set(selGeo.map(K.owner));
    const ents = selGeo.filter(r => !r.includes('.') && K.ent(sk, r));
    const es = selGeo.map(r => r === 'O' || r === 'H' || r === 'V' || /^[HV]\./.test(r) ? 'full' : P.es[K.owner(r)] || 'full');
    const sst = near.some(k => bad.has(k.id)) ? 'over' : es.includes('under') ? 'under' : 'full';
    const kindOfRef = r => { const k = K.kind(sk, r); return k === 'pt' ? 'pt' : k; };
    h += `<div class="ph">Properties</div><div class="ph sm">Selected Entities</div><div class="lbox" id="psSelList">${selGeo.map(r => `<div class="lrow${P.focus === r ? ' on' : ''}" data-sr="${esc(r)}" title="Click to light it up in the sketch">${ENT_IC[kindOfRef(r)] || ''}<span>${esc(refName(sk, r))}</span><button class="lnk" data-unsel="${esc(r)}" title="Remove from the selection">×</button></div>`).join('')}</div>`;
    h += `<div class="ph sm">Existing Relations</div><div class="lbox" id="psNear">${near.map(k => `<div class="lrow${bad.has(k.id) ? ' bad' : ''}${P.focus === k.id ? ' on' : ''}" data-k="${k.id}" title="Click to light up what it ties together">${relIc(k.t)}<span>${K.CON_NAMES[k.t]}${K.DIMS.has(k.t) ? ' ' + esc(dimText(k)) : ''}${k.r.length > 1 || !own.has(K.owner(k.r[0])) ? `<small>${esc(k.r.map(r => refName(sk, r)).join(', '))}</small>` : ''}</span><button class="lnk" data-del="${k.id}" title="Delete">×</button></div>`).join('') || '<div class="empty">None</div>'}</div>`;
    h += `<div class="selst ${sst}" id="psSelSt">${sst === 'over' ? 'Over Defined' : sst === 'under' ? 'Under Defined' : 'Fully Defined'}</div>`;
    const ap = K.applicable(sk, selGeo), rel = ap.filter(t => !K.DIMS.has(t)), dims = ap.filter(t => K.DIMS.has(t));
    h += `<div class="ph sm">Add Relations</div>` + (rel.length ? `<div class="rels rl">${rel.map(t => `<button data-rel="${t}" title="${K.CON_NAMES[t]}">${relIc(t)}${K.CON_NAMES[t]}</button>`).join('')}</div>` : `<div class="empty">No relation fits this selection.</div>`);
    if (dims.length) h += `<div class="ph sm">Add Dimension</div><div class="rels">${dims.map(t => `<button data-rel="${t}" title="${K.CON_NAMES[t]} from the current size">${K.CON_NAMES[t]}</button>`).join('')}</div>`;
    if (ents.length) h += `<div class="ph sm">Options</div><label class="crow"><input type="checkbox" id="psCons" style="width:auto;height:auto"${ents.every(r => K.ent(sk, r).cons) ? ' checked' : ''}><span>For construction</span></label>`;
  }
  for (const id of selCons) {
    const k = sk.cons.find(x => x.id === id); if (!k || !K.DIMS.has(k.t)) continue;
    h += `<div class="ph">${K.CON_NAMES[k.t]}</div><div class="crow"><span>Value (${k.t === 'angle' ? '°' : 'mm'})</span><input type="number" step="any" data-dv="${k.id}" value="${+(k.t === 'angle' ? K.angleShown(k) : +k.v).toFixed(4)}"></div>`;
  }
  const rels = sk.cons.filter(k => !K.DIMS.has(k.t)), dims = sk.cons.filter(k => K.DIMS.has(k.t));
  const row = k => `<div class="crow${bad.has(k.id) ? ' bad' : ''}${P.sel.includes(k.id) ? ' on' : ''}" data-k="${k.id}"><span class="rn">${relIc(k.t)}${K.CON_NAMES[k.t]}${K.DIMS.has(k.t) ? ' ' + esc(dimText(k)) : ''}</span><small>${esc(k.r.map(r => refName(sk, r)).join(', '))}</small><button class="lnk" data-del="${k.id}" title="Delete">×</button></div>`;
  if (!selGeo.length) {
    h += `<div class="ph">Existing Relations (${rels.length})</div>${rels.map(row).join('') || '<div class="empty">None yet. Select items and pick a relation above.</div>'}`;
    h += `<div class="ph">Dimensions (${dims.length})</div>${dims.map(row).join('') || '<div class="empty">None yet. Use Smart Dimension (D).</div>'}`;
  }
  h += `<div class="r3" style="grid-template-columns:1fr;padding:10px 12px"><button class="btn pri" id="psExit">Exit Sketch</button></div>`;
  // the panel is rebuilt on every change; its lists keep their scroll position, so they do not jump back up
  const scrolls = [el, ...el.querySelectorAll('.lbox[id]')].map(x => [x.id, x.scrollTop]);
  el.innerHTML = h;
  for (const [id, top] of scrolls) { const x = id === el.id ? el : el.querySelector('#' + id); if (x && top) x.scrollTop = top; }
  el.querySelectorAll('[data-rel]').forEach(b => b.onclick = () => {
    // A relation that over-defines the sketch is taken back, as one that is already there is not added twice.
    // Only the new relations count, so a sketch that was over defined before can still take a good one.
    const t = b.dataset.rel, was = S.pe.st ? S.pe.st.state : 'under', dof0 = S.pe.st ? S.pe.st.dof : Infinity, had = new Set(sk.cons.map(x => x.id)), snap = K.clone(sk);
    const k = addRelation(t, selGeo), fresh = sk.cons.filter(x => !had.has(x.id)).map(x => x.id);
    if (!k && !fresh.length) { S.pe.undo.pop(); toast(`${K.CON_NAMES[t]} is already there on this selection`); redraw(); return; }
    const st = S.pe.st;
    // A relation that holds nothing new (the degrees of freedom stay the same) only repeats the others: the
    // solver can take it by leaving out a part of an older Symmetric or Fix, but SolidWorks calls the new one
    // redundant, and so does this. One that is partly a repeat and partly new goes in.
    const repeat = st && st.state !== 'over' && was !== 'over' && !(st.dof < dof0);
    if (st && (repeat || (st.state === 'over' && (was !== 'over' || fresh.some(id => st.conflict.includes(id) || st.redundant.includes(id)))))) {
      const why = !repeat && fresh.some(id => st.conflict.includes(id)) ? 'conflicts with the relations or dimensions already in the sketch'
        : !repeat && st.collapsed && st.collapsed.length && !st.conflict.length && !st.redundant.length ? 'can only be met by shrinking geometry to nothing or putting two points on top of each other'
          : 'is already set by the other relations and dimensions';
      toast(`${K.CON_NAMES[t]} ${why} (it would over-define the sketch), so it was not added`);
      // back to the sketch as it was, with the selection kept, as SolidWorks leaves it
      S.pe.undo.pop(); skEdit(s => { s.ents = snap.ents; s.cons = snap.cons; s.n = snap.n; }, { undo: false }); return;
    }
    if (K.DIMS.has(t) && k) { S.pe.sel = [k.id]; redraw(); }
  });
  const cb = $('#psCons'); if (cb) cb.onchange = () => skEdit(sk => { for (const r of selGeo) { const e = K.ent(sk, r); if (!e) continue; if (cb.checked) e.cons = 1; else delete e.cons; } });
  el.querySelectorAll('[data-dv]').forEach(i => i.onchange = () => { const k = sk.cons.find(x => x.id === i.dataset.dv); let v = parseFloat(i.value); if (!k) return; if (k.t === 'angle') { if (!(v > 0 && v < 180)) { toast('Type an angle between 0 and 180'); return redraw(); } v = K.angleFromShown(k, v); } if (!setDim(i.dataset.dv, v)) redraw(); });
  el.querySelectorAll('[data-unsel]').forEach(b => b.onclick = e => { e.stopPropagation(); const r = b.dataset.unsel; P.sel = P.sel.filter(x => x !== r); redraw(); });
  // an item picked in Selected Entities is lit in the sketch (click again to put the light out)
  el.querySelectorAll('.lrow[data-sr]').forEach(r => r.onclick = e => { if (e.target.closest('[data-unsel]')) return; const id = r.dataset.sr; P.focus = P.focus === id ? null : id; redraw(); });
  el.querySelectorAll('.crow[data-k], .lrow[data-k]').forEach(r => r.onclick = e => {
    if (e.target.closest('[data-del]')) return;
    const id = r.dataset.k, add = e.ctrlKey || e.metaKey || e.shiftKey;
    // a relation picked in the selection's own list is lit in the sketch with what it ties together, as in
    // SolidWorks; the selection stays as it is (click again to put the light out)
    if (r.classList.contains('lrow')) { P.focus = P.focus === id ? null : id; redraw(); return; }
    P.sel = add ? (P.sel.includes(id) ? P.sel.filter(x => x !== id) : [...P.sel, id]) : [id]; redraw();
  });
  el.querySelectorAll('.crow[data-k], .lrow[data-k]').forEach(r => r.ondblclick = () => { const k = sk.cons.find(x => x.id === r.dataset.k); if (k && K.DIMS.has(k.t)) editDim(k.id); });
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const id = b.dataset.del; skEdit(sk => K.remove(sk, [id])); P.sel = P.sel.filter(x => x !== id); redraw(); });
  $('#psExit').onclick = () => exitSketch();
}

// ---------- views ----------
function partBox() {
  const b = new THREE.Box3();
  for (const f of S.part.feats) if (f.t === 'sketch' && !f.hide) for (const e of f.sk.ents) for (const p of K.ptsOf(e).map(r => K.pt(f.sk, r)).concat(e.r ? [K.add(e.c, [e.r, e.r]), K.sub(e.c, [e.r, e.r])] : [])) b.expandByPoint(new V3(...K.to3(f.plane, p)));
  const bb = S.pe && S.pe.full && S.pe.full.bbox; if (bb) { b.expandByPoint(new V3(...bb[0])); b.expandByPoint(new V3(...bb[1])); }
  b.expandByPoint(new V3(0, 0, 0));
  return b;
}
function look(dir, box, keepTarget) {
  const b = box || partBox(), c = b.getCenter(new V3()), size = Math.max(b.getSize(new V3()).length() * 1.3, 240);
  if (camera.fov !== CAM_FOV) camera.fov = CAM_FOV; // after View Through Camera in the line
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
function redraw(light) { invalidate(); drawPart(); drawBody(); if (!light) { renderTree(); renderSide(); } partUi(); }
function enter() {
  saved = { root: world.root.visible, grid: grid.visible, axes: axes.visible, hall: factory.visible };
  world.root.visible = false; grid.visible = false; axes.visible = false; selHelper.visible = false;
  if (typeof factory.setVisible === 'function') factory.setVisible(false);
  backdrop();
  cadResize(); bodyResize(); isoView();
}
function leave() {
  canvas.classList.remove('cross');
  document.body.classList.remove('sketch');
  if (saved) { world.root.visible = saved.root; axes.visible = !!S.set.axes; }
  backdrop();
  saved = null;
  drawPart(); releaseBody();
  ui();
  if (typeof factory.setVisible === 'function' && S.set.hall && S.mode === 'line') factory.setVisible(true);
}
function enterSketch(f) {
  if (pendTool) { S.pe.tool = pendTool; pendTool = null; }
  normalTo(f.plane); setTool(S.pe.tool); redraw();
  // Convert Entities pressed with edges or a face picked: the sketch starts with them converted
  if (pendConvert) { const p = pendConvert; pendConvert = null; convertPicks(p); }
}
function exitSk() { canvas.classList.remove('cross'); isoView(); redraw(); }
function sketchOn(plane) { if (!editing()) startSketch(plane); }
// Delete a feature. As SolidWorks does, when other features use it (an extrude of a sketch, a pattern of
// an extrude) ask whether they go too.
export function askDelete(i) {
  const f = S.part.feats[i]; if (!f) return;
  const kids = childFeatures(i);
  if (!kids.length) return deleteFeature(i);
  const names = kids.map(k => `<li>${esc(S.part.feats[k].name)}</li>`).join('');
  modal('Confirm Delete', `<p><b>${esc(f.name)}</b> is used by:</p><ul>${names}</ul><p>Delete them too? If you keep them, they will show an error until you give them another ${f.t === 'sketch' ? 'sketch' : 'feature'}.</p>`,
    [{ t: 'Cancel' }, { t: `Delete only ${f.name}`, fn: () => deleteFeature(i) }, { t: 'Delete all', pri: 1, fn: () => deleteFeature(i, { children: true }) }]);
}
Object.assign(partHooks, { enter, leave, redraw, enterSketch, exitSketch: exitSk, sketchOn, viewMenu, fit: () => setTimeout(fitView, 0) });

// Pick a plane when Sketch is pressed with none picked.
function askPlane(tool) {
  modal('Sketch on which plane?', `<p>Pick the plane for the new sketch. You can also double-click a plane in the graphics area.</p><div class="r3" style="padding:0">${['XY', 'XZ', 'YZ'].map(p => `<button class="btn" data-pp="${p}">${PL_NAME[p]}</button>`).join('')}</div>`, [{ t: 'Cancel' }]);
  // the dialog closes after the sketch opens, so the focus goes back to a control that still shows in the sketch
  $$('#mbox [data-pp]').forEach(b => b.onclick = () => { pendTool = tool || null; startSketch(b.dataset.pp); closeModal(); });
}
// Sketch, or a sketch tool clicked with no sketch open, starts a sketch as in SolidWorks.
function beginSketch(tool) {
  if (editing()) return;
  if (S.pe.dlg) cancelFeature();
  pendConvert = tool === 'convert' && S.pe.bsel && S.pe.bsel.length ? S.pe.bsel.map(b => ({ kind: b.kind, i: b.i })) : null;
  if (S.pe.plane) { pendTool = tool || null; startSketch(S.pe.plane, S.pe.planeFace || undefined); } else askPlane(tool);
}

export function partKey(e) {
  const k = e.key, ctrl = e.ctrlKey || e.metaKey, P = S.pe, f = editing();
  if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); partUndo(e.shiftKey); return; }
  if (ctrl && (k === 'y' || k === 'Y')) { e.preventDefault(); partUndo(true); return; }
  // Ctrl+S saves in every environment: here Save Part (.part.json), as in SolidWorks
  if (ctrl && (k === 's' || k === 'S')) { e.preventDefault(); savePartFile(); return; }
  if (ctrl || e.altKey) return;
  switch (k) {
    case 'Escape':
      if (P.dlg) { if (P.dlg.pick) { P.dlg.pick = null; redraw(); } else cancelFeature(); break; }
      if (cancelPend()) break;
      if (f && P.tool !== 'select') { setTool('select'); break; }
      if (P.sel.length || P.tsel != null || P.plane) { P.sel = []; P.tsel = null; P.plane = null; redraw(); break; }
      break;
    case 'Delete': case 'Backspace':
      e.preventDefault();
      if (P.dlg) break;
      // a relation lit in Existing Relations is the one Delete removes, as in SolidWorks
      if (f && P.focus && f.sk.cons.some(k => k.id === P.focus)) { const id = P.focus; P.focus = null; skEdit(sk => K.remove(sk, [id])); P.sel = P.sel.filter(x => x !== id); redraw(); break; }
      if (f) deleteSel(); else if (P.tsel != null) { const i = P.tsel; P.tsel = null; askDelete(i); }
      break;
    case 'Enter': if (P.dlg) { if (!e.target.closest || !e.target.closest('input,select')) okFeature(); break; } if (f && !P.pend) exitSketch(); break;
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
  $('#pSketch').onclick = () => beginSketch();
  $$('[data-feat]').forEach(b => b.onclick = () => newFeature(b.dataset.feat));
  $('#pOpen').onclick = () => $('#fPart').click();
  $('#fPart').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    if (openPartFile(file.name, await file.text())) toast('Opened ' + file.name);
  };
  $('#pSave').onclick = () => savePartFile();
  $('#pStep').onclick = () => exportStep();
  $('#pExit').onclick = () => exitSketch();
  // CommandManager tabs only switch the commands shown; the FeatureManager and PropertyManager tabs switch the left pane.
  $('#ptSketch').onclick = () => { tabPin = true; partUi(); };
  $('#ptFeat').onclick = () => { tabPin = false; partUi(); };
  $('#mtTree').onclick = () => { pmPin = false; partUi(); };
  $('#mtPm').onclick = () => { pmPin = true; partUi(); };
  $$('[data-sk]').forEach(b => b.onclick = () => { if (editing()) setTool(b.dataset.sk); else if (b.dataset.sk !== 'select') beginSketch(b.dataset.sk); });
  $('#pCons').onclick = () => {
    const f = editing(); if (!f) return;
    const ents = S.pe.sel.filter(r => !r.includes('.') && K.ent(f.sk, r));
    if (ents.length) { const on = !ents.every(r => K.ent(f.sk, r).cons); skEdit(sk => { for (const r of ents) { const e = K.ent(sk, r); if (on) e.cons = 1; else delete e.cons; } }); }
    else { S.pe.cons = !S.pe.cons; toast(S.pe.cons ? 'New geometry is drawn as construction' : 'New geometry is drawn as normal geometry'); redraw(true); }
  };
  $('#pUndo').onclick = () => partUndo(false);
  $('#pRedo').onclick = () => partUndo(true);
  $('#pDel').onclick = () => { if (editing()) deleteSel(); else if (S.pe.tsel != null) { const i = S.pe.tsel; S.pe.tsel = null; askDelete(i); } };
  $('#pNormal').onclick = () => { const f = editing(); normalTo(f ? f.plane : S.pe.plane); };
  $('#pIso').onclick = () => isoView();
  $('#pPlanes').onclick = togglePlanes;
  $('#pFit').onclick = () => fitView();
}
