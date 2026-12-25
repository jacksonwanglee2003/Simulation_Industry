// Measure, as SolidWorks' Measure tool, in Layout, Assembly and the Library environment: click faces,
// edges, vertices (or add a component's origin) and the PropertyManager shows what they are (length,
// area, radius and diameter, normal, position) and, for two, the minimum distance with the points it is
// measured between, the centre distance, dX/dY/dZ, the normal distance and the angle. The 3D view draws the
// selections, the measured line and a label. Nothing in the document changes and nothing goes on the Undo
// stack; Esc closes it. The geometry is in src/mates/measure-core.js, the entities in src/mates/measure.js.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $, esc } from '../core/util.js';
import { invalidate } from '../core/redraw.js';
import { item } from '../document/query.js';
import { onLoad } from '../document/lifecycle.js';
import { measureFeats } from '../mates/measure.js';
import { camera, scene, stage, world } from '../viewport/scene.js';
import { refreshGizmo, tc } from '../viewport/selection.js';
import { helpOpen, openHelp } from '../help/panel.js';
import { toast } from './dialogs.js';
import { featName } from './mate-manager.js';
import { closeInterf } from './interfere-pm.js';
import { closePattern } from './pattern-pm.js';
import { closeMovePM } from './move-pm.js';
import { closeTool } from './asm-tools.js';
import { repane, sec } from './properties.js';
import { ui } from './ribbon.js';

// ---- state: S.meas = { sel: [feature, feature?], hov, res, sig, xyz, dec }
const otherPM = () => !!(S.mate || S.mc || S.idf || S.pat || S.atool);
// Whether clicks in the 3D view pick for Measure now.
export const measWants = () => !!S.meas && S.mode !== 'part' && !otherPM();
const same = (x, y) => !!x && !!y && JSON.stringify(x) === JSON.stringify(y);

export function openMeasure() {
  if (S.mode === 'part') { toast('Measure is in Layout, Assembly and the Library environment'); return false; }
  if (S.mate) { toast('A mate is being created. Click OK or Cancel first.'); return false; }
  if (S.meas) return true;
  closeInterf(); closePattern(); closeMovePM(); closeTool();
  S.meas = { sel: [], hov: null, res: null, sig: '', xyz: false, dec: 3, t: 0 };
  S.tab = 'prop'; tc.detach();
  $('#bMeasure') && $('#bMeasure').classList.add('on');
  ui(); repane(); draw();
  return true;
}
export function closeMeasure() {
  if (!S.meas) return false;
  S.meas = null; clearOvl();
  $('#bMeasure') && $('#bMeasure').classList.remove('on');
  refreshGizmo(); ui(); repane();
  return true;
}
// Click on a feature: add it; on one already picked: drop it; a third starts a new measurement.
export function measPick(f) {
  const M = S.meas; if (!M || !f) return false;
  const i = M.sel.findIndex(x => same(x, f));
  if (i >= 0) M.sel.splice(i, 1);
  else {
    if (!measureFeats(world, [f])) { toast('This entity can not be measured'); return false; }
    if (M.sel.length >= 2) M.sel = [];
    M.sel.push(f);
  }
  M.sig = ''; recalc(true);
  return true;
}
export function measClear() { const M = S.meas; if (!M) return; M.sel = []; M.sig = ''; recalc(true); }
export function measRemove(i) { const M = S.meas; if (!M || !M.sel[i]) return; M.sel.splice(i, 1); M.sig = ''; recalc(true); }
export function measHover(f) { const M = S.meas; if (!M || same(f, M.hov) || (!f && !M.hov)) return; M.hov = f || null; draw(); }

// ---- results: recomputed when a selection changes or a part it is on moves (a run, Undo, a rebuild)
function sigOf(M) {
  const parts = [world.buildN];
  for (const f of M.sel) {
    const r = f.id != null && world.rt.get(f.id); if (!r) { parts.push('x'); continue; }
    const o = f.origin ? r.g : (r.own[f.mi] || r.g); o.updateWorldMatrix(true, false);
    parts.push(o.matrixWorld.elements.map(v => Math.round(v * 1e4)).join(','));
  }
  return parts.join('|');
}
function recalc(force = false) {
  const M = S.meas; if (!M) return null;
  const s = sigOf(M);
  if (!force && s === M.sig) return M.res;
  M.sig = s;
  // a selection whose part is gone (deleted, or Undo took it away) drops out
  M.sel = M.sel.filter(f => measureFeats(world, [f]));
  M.res = M.sel.length ? measureFeats(world, M.sel) : null;
  draw(); repane();
  return M.res;
}
// What Measure shows now: { selections: [label], entities, between? } (plain JSON, as the API gives it).
export function measResult() {
  const M = S.meas; if (!M) return null;
  const r = recalc();
  return { selections: M.sel.map(labelOf), entities: r ? r.entities : [], ...(r && r.between ? { between: r.between } : {}) };
}

// ---- the PropertyManager
const labelOf = f => f.origin ? `Origin · ${item(f.id)?.name || '?'}` : f.pt ? `Point (${f.pt.map(x => fmt(x, 1)).join(', ')})` : featName(f);
const fmt = (x, d) => (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d);
const KIND = { vertex: 'Vertex', point: 'Point', origin: 'Origin', line: 'Edge', circle: 'Circular edge', plane: 'Planar face', cylinder: 'Cylindrical face' };
function rowsOne(e, d) {
  const mm = x => `${fmt(x, d)} mm`, xyz = a => a.map(x => fmt(x, d)).join(', '), R = [];
  if (e.point) R.push(['X, Y, Z', xyz(e.point) + ' mm', 'point']);
  if (e.kind === 'origin' && e.rot) R.push(['Rotation X, Y, Z', e.rot.map(x => fmt(x, 2)).join(', ') + '°', 'rot']);
  if (e.kind === 'line') R.push(['Length', mm(e.length), 'length'], ['Start', xyz(e.start), 'start'], ['End', xyz(e.end), 'end']);
  if (e.kind === 'circle') R.push(['Radius', mm(e.radius), 'radius'], ['Diameter', mm(e.diameter), 'diameter'], ['Center', xyz(e.center), 'center'], [e.full ? 'Circumference' : 'Arc length', mm(e.length), 'length']);
  if (e.kind === 'plane') { if (e.area != null) R.push(['Area', `${fmt(e.area, d)} mm²`, 'area']); R.push(['Normal', e.normal.map(x => fmt(x, 4)).join(', '), 'normal'], ['Center', xyz(e.center), 'center']); }
  if (e.kind === 'cylinder') {
    R.push(['Radius', mm(e.radius), 'radius']); if (e.diameter != null) R.push(['Diameter', mm(e.diameter), 'diameter']);
    R.push(['Axis', e.axis.map(x => fmt(x, 4)).join(', '), 'axis']); if (e.length != null) R.push(['Length', mm(e.length), 'length']); if (e.area != null) R.push(['Area', `${fmt(e.area, d)} mm²`, 'area']);
  }
  return R;
}
const table = (R, pre) => `<table class="mres"><tbody>${R.map(([l, v, k]) => `<tr><td>${esc(l)}</td><td class="n" data-mv="${pre}${k}">${esc(v)}</td></tr>`).join('')}</tbody></table>`;
export function measHTML() {
  const M = S.meas, r = M.res, d = M.dec;
  const sel = M.sel.length ? M.sel.map((f, i) => `<div class="tm msel" data-msel="${i}"><b class="msw msw${i}"></b><b>${esc(labelOf(f))}</b><button class="btn" data-mdel="${i}" title="Remove this selection">×</button></div>`).join('')
    : '<div class="empty">Click a face, edge or vertex in the 3D view. Click a second one to measure between them.</div>';
  const comps = S.doc.items.filter(i => !i.spawned);
  const org = comps.length ? `<div class="r"><label>Origin of</label><select id="msOrg">${comps.map(i => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('')}</select></div><div class="acts"><button class="btn" id="msOrgAdd">Add Origin</button><button class="btn" id="msClear"${M.sel.length ? '' : ' disabled'}>Clear Selections</button></div>` : '';
  let res = '<div class="empty">No selection</div>';
  if (r && r.between) {
    const b = r.between, R = [['Distance', `${fmt(b.distance, d)} mm`, 'distance'], ['Center Distance', `${fmt(b.center, d)} mm`, 'center']];
    if (b.normal != null) R.push(['Normal Distance', `${fmt(b.normal, d)} mm`, 'normal']);
    if (b.angle != null) R.push(['Angle', `${fmt(b.angle, 2)}°`, 'angle']);
    R.push(['dX', `${fmt(b.delta[0], d)} mm`, 'dx'], ['dY', `${fmt(b.delta[1], d)} mm`, 'dy'], ['dZ', `${fmt(b.delta[2], d)} mm`, 'dz']);
    res = table(R, '') + `<div class="mst">Distance is the minimum distance, drawn in orange; Center Distance is between the centers (circles and cylinders: their axes), dashed. dX, dY, dZ go from the center of the first selection to the second.</div>`
      + r.entities.map((e, i) => `<div class="msub"><b class="msw msw${i}"></b>${esc(KIND[e.kind] || e.kind)}</div>` + table(rowsOne(e, d), `e${i}.`)).join('');
  } else if (r && r.entities.length === 1) res = `<div class="msub"><b class="msw msw0"></b>${esc(KIND[r.entities[0].kind] || '')}</div>` + table(rowsOne(r.entities[0], d), 'e0.');
  return `<div class="hd"><h2>Measure <a href="#help-measure" class="mhelp" data-mhelp="1" title="Help on Measure (F1)">?</a></h2><div>Measures distances, angles, radii and lengths · the document does not change · Esc closes it</div></div>
  <div class="mok"><button class="btn pri" id="msOK">✓ Close</button></div>
  ${sec('Selections', sel + org)}
  ${sec('Results', res)}
  ${sec('Options', `<label class="ck"><input type="checkbox" data-mso="xyz"${M.xyz ? ' checked' : ''}> Show XYZ (dX, dY, dZ drawn in red, green and blue)</label><div class="r"><label>Decimal places</label><select data-mso="dec">${[0, 1, 2, 3, 4, 5, 6].map(k => `<option value="${k}"${k === d ? ' selected' : ''}>${k}</option>`).join('')}</select></div>`)}`;
}
// The prompt line at the bottom of the 3D view while Measure is open.
export const measPrompt = () => measWants() ? 'Measure · click faces, edges or vertices · click one again to remove it · Esc to close' : '';

// ---- the 3D view: the selections, the measured line and a label (drawn when something changes, no extra pass)
const ovl = new THREE.Group(); ovl.name = 'measure'; ovl.renderOrder = 13;
const COL = [0x1c7ed6, 0xd6336c], HOV = 0xf08c00;
function clearOvl() {
  ovl.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); ovl.clear();
  const l = $('#measLbl'); if (l) l.hidden = true;
  invalidate();
}
function addEntity(E, color, op) {
  const top = { transparent: true, depthTest: false, depthWrite: false };
  const tris = E.tris || [], segs = E.segs || [], pts = E.pts || [];
  if (tris.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, opacity: op, side: THREE.DoubleSide, ...top })); m.raycast = () => {}; ovl.add(m);
  }
  if (segs.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(segs.flat(2), 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, opacity: 1, ...top })); l.raycast = () => {}; ovl.add(l); }
  if (pts.length || E.kind === 'circle' || E.kind === 'cylinder') {
    const ps = pts.length ? pts : [E.center];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps.flat(), 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size: 9, sizeAttenuation: false, opacity: 1, ...top })); p.raycast = () => {}; ovl.add(p);
  }
}
function line(a, b, color, dashed = false) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b], 3));
  const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 6, gapSize: 4, transparent: true, depthTest: false, depthWrite: false }) : new THREE.LineBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false });
  const l = new THREE.Line(g, mat); if (dashed) l.computeLineDistances(); l.raycast = () => {}; ovl.add(l);
}
let anchor = null;
function draw() {
  clearOvl(); anchor = null;
  const M = S.meas; if (!M || S.mode === 'part') return;
  const r = M.res;
  if (r) r.E.forEach((E, i) => addEntity(E, COL[i], 0.4));
  if (M.hov && measWants() && !M.sel.some(f => same(f, M.hov))) { const h = measureFeats(world, [M.hov]); if (h) addEntity(h.E[0], HOV, 0.3); }
  if (r && r.between) {
    const b = r.between, [a, c] = b.points, A = r.E[0].center, B = r.E[1].center;
    if (b.distance > 1e-9) line(a, c, 0xe8590c);
    if (Math.hypot(A[0] - a[0], A[1] - a[1], A[2] - a[2]) + Math.hypot(B[0] - c[0], B[1] - c[1], B[2] - c[2]) > 1e-6 && b.center > 1e-9) line(A, B, 0x1c7ed6, true);
    if (M.xyz) { const p1 = [B[0], A[1], A[2]], p2 = [B[0], B[1], A[2]]; line(A, p1, 0xe03131); line(p1, p2, 0x2f9e44); line(p2, B, 0x1971c2); }
    anchor = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
  } else if (r && r.E.length === 1) anchor = r.E[0].center;
  if (!ovl.parent) scene.add(ovl);
  world.root.updateMatrixWorld(true); ovl.matrixAutoUpdate = false; ovl.matrix.copy(world.root.matrixWorld); ovl.matrixWorldNeedsUpdate = true;
  const l = label(); if (l) { l.textContent = labelText(); l.hidden = !anchor; }
  place(); invalidate();
}
function labelText() {
  const r = S.meas && S.meas.res, d = S.meas ? S.meas.dec : 3; if (!r) return '';
  if (r.between) { const b = r.between; return `Dist ${fmt(b.distance, d)} mm${b.angle != null && b.angle > 1e-6 ? ` · ${fmt(b.angle, 2)}°` : ''}`; }
  const e = r.entities[0];
  if (e.kind === 'circle' || e.kind === 'cylinder') return e.diameter != null ? `Ø ${fmt(e.diameter, d)} mm` : `R ${fmt(e.radius, d)} mm`;
  if (e.kind === 'line') return `L ${fmt(e.length, d)} mm`;
  if (e.kind === 'plane') return e.area != null ? `${fmt(e.area, d > 2 ? 2 : d)} mm²` : 'Face';
  return e.point ? e.point.map(x => fmt(x, d > 1 ? 1 : d)).join(', ') : '';
}
function label() {
  let l = $('#measLbl');
  if (!l && stage) { l = document.createElement('div'); l.id = 'measLbl'; l.className = 'measLbl'; l.hidden = true; stage.appendChild(l); }
  return l;
}
// Put the label over the measured line (called on each frame drawn).
function place() {
  const l = $('#measLbl'); if (!l || !anchor) return;
  const v = new THREE.Vector3(...anchor).applyMatrix4(world.root.matrixWorld).project(camera), w = stage.clientWidth || 800, h = stage.clientHeight || 600;
  l.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px) translate(-50%,-130%)`;
  l.style.display = v.z > 1 ? 'none' : '';
}
// Each frame drawn: follow parts that moved (at most 10 times a second while a run plays), place the label.
export function syncMeasure() {
  if (!S.meas) return;
  if (S.mode === 'part') { closeMeasure(); return; }
  if (otherPM()) { closeMeasure(); return; } // another command opened: Measure closes, as SolidWorks closes one PropertyManager for the next
  const now = performance.now();
  if (!S.play || now - S.meas.t > 100) { S.meas.t = now; recalc(); }
  place();
}

export function init() {
  onLoad.push(() => { if (S.meas) { S.meas = null; clearOvl(); const b = $('#bMeasure'); if (b) b.classList.remove('on'); } });
  const b = $('#bMeasure'); if (b) b.onclick = () => S.meas ? closeMeasure() : openMeasure();
  const pane = $('#pane');
  pane.addEventListener('click', e => {
    if (!S.meas) return;
    const t = e.target.closest('#msOK,#msClear,#msOrgAdd,[data-mdel],[data-mhelp]'); if (!t) return;
    e.stopPropagation(); e.preventDefault();
    if (t.id === 'msOK') return closeMeasure();
    if (t.id === 'msClear') return measClear();
    if (t.id === 'msOrgAdd') { const s = $('#msOrg'); if (s && s.value) measPick({ id: s.value, origin: true }); return; }
    if (t.dataset.mhelp) return openHelp('measure');
    measRemove(+t.dataset.mdel);
  });
  pane.addEventListener('change', e => {
    const el = e.target; if (!S.meas || !el.dataset || !el.dataset.mso) return;
    if (el.dataset.mso === 'xyz') { S.meas.xyz = !!el.checked; draw(); }
    if (el.dataset.mso === 'dec') { S.meas.dec = Math.max(0, Math.min(6, +el.value || 0)); draw(); repane(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !S.meas || helpOpen()) return;
    const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if ($('#modal') && $('#modal').classList.contains('open')) return;
    if ($('#cmenu') && $('#cmenu').classList.contains('open')) return;
    closeMeasure();
  });
}
