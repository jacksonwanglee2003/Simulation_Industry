// Move Component and Rotate Component, as SolidWorks' PropertyManager: pick how a component moves,
// then drag it in the viewport or type values and click Apply.
//   Move:   Free Drag · Along Assembly XYZ · Along Entity · By Delta XYZ · To XYZ Position
//   Rotate: Free Drag · About Entity · By Delta XYZ
// Mates are respected: the moved component is held where the hand puts it and the parts mated to it
// follow; a move its mates don't allow is refused; fixed components don't move. Options: Collision
// Detection with Stop at collision, which stops a drag before the component cuts into another one.
import * as THREE from 'three';
import { S, undoS } from '../core/state.js';
import { invalidate } from '../core/redraw.js';
import { $, esc, nf, numStr } from '../core/util.js';
import { carry, changed, followStart, lockMsg, pushUndo, solveMoved } from '../document/lifecycle.js';
import { cur, item, locked } from '../document/query.js';
import { featWorld } from '../mates/features.js';
import { setWorld } from '../mates/geometry.js';
import { collisionOf } from '../simulation/collide.js';
import { camera, world } from '../viewport/scene.js';
import { refreshGizmo } from '../viewport/selection.js';
import { ui } from './ribbon.js';
import { toast } from './dialogs.js';
import { featName } from './mate-manager.js';
import { repane, sec } from './properties.js';

const V = THREE.Vector3, D2R = Math.PI / 180;
export const MOVE_MODES = [['free', 'Free Drag'], ['axis', 'Along Assembly XYZ'], ['entity', 'Along Entity'], ['delta', 'By Delta XYZ'], ['xyz', 'To XYZ Position']];
export const ROT_MODES = [['free', 'Free Drag'], ['entity', 'About Entity'], ['delta', 'By Delta XYZ']];

// Open the PropertyManager: kind 'move' or 'rotate'.
export function openMovePM(kind = 'move') {
  if (locked()) return lockMsg();
  if (S.mate) return toast('A mate is being created. Click OK or Cancel first.');
  const o = S.mc || {};
  S.pat = null;
  S.mc = { kind, mode: o.kind === kind ? o.mode : 'free', ax: o.ax || 'x', ent: null, d: o.d || [0, 0, 0], p: [0, 0, 0], a: o.a || [0, 0, 0], ang: o.ang ?? 90, coll: !!o.coll, hit: '' };
  S.tool = 'select'; S.tab = 'prop'; refreshGizmo(); ui();
  syncXYZ(); repane(); invalidate();
  toast(kind === 'move' ? 'Move Component: select a component and drag it, or choose a way to move it on the left' : 'Rotate Component: select a component and drag to turn it, or choose a way to rotate it on the left');
}
export function closeMovePM() { if (!S.mc) return; S.mc = null; repane(); invalidate(); }
export const mcOpen = () => !!S.mc;
// The entity a mode needs is picked in the viewport.
export const mcWantsEntity = () => !!S.mc && S.mode === 'design' && S.mc.mode === 'entity';
export function mcEntity(f) {
  const M = S.mc; if (!M || !f) return false;
  const W = featWorld(world, f); if (!W) return false;
  M.ent = f; repane(); toast(`${M.kind === 'move' ? 'Moves along' : 'Turns about'} ${featName(f)}`);
  return true;
}
// The component origin's world position, shown in To XYZ Position.
function syncXYZ() {
  const M = S.mc, it = cur(); if (!M || !it) return;
  const r = world.rt.get(it.id); if (!r) return;
  const p = r.g.getWorldPosition(new V()); M.p = [p.x, p.y, p.z].map(v => Math.round(v * 1000) / 1000);
}
const AXV = { x: new V(1, 0, 0), y: new V(0, 1, 0), z: new V(0, 0, 1) };
// direction (world) a drag or a move along a line takes, or null
function lineDir() {
  const M = S.mc; if (!M) return null;
  if (M.mode === 'axis') return AXV[M.ax].clone();
  if (M.mode === 'entity' && M.ent) { const W = featWorld(world, M.ent); return W ? W.n.clone().normalize() : null; }
  return null;
}
function center(id) { const r = world.rt.get(id), b = new THREE.Box3(); for (const o of r.own) b.expandByObject(o); return b.isEmpty() ? r.g.getWorldPosition(new V()) : b.getCenter(new V()); }

// ---- typed moves (Apply)
function movable() {
  const it = cur();
  if (!it) { toast('Select a component in the viewport or in the tree first'); return null; }
  if (it.fixed) { toast(`${it.name} is fixed. Right-click and choose Float to move it.`); return null; }
  if (locked()) { lockMsg(); return null; }
  return it;
}
// A rigid motion of the component, solved with its mates, in steps (big turns go in steps so couplings follow
// the whole way). steps: list of f => Matrix4, the world motion of that step taken f (0..1) of the way.
// As in SolidWorks, a move stops where a limit (Limit Distance, Limit Angle, a hinge's angle limits) stops
// it; a typed move the mates don't allow at all is not made. Returns true, false, or 'limit' when it stopped short.
function posesNow() { return new Map(S.doc.items.map(i => [i.id, world.rt.get(i.id)?.g.matrix.clone()]).filter(x => x[1])); }
function posesPut(P) { for (const i of S.doc.items) { const m = P.get(i.id), r = world.rt.get(i.id); if (m && r) { m.decompose(r.g.position, r.g.quaternion, r.g.scale); r.g.updateMatrix(); world.readBack(i, true); } } world.root.updateMatrixWorld(true); }
function moveWorld(it, steps) {
  const g = world.rt.get(it.id).g, before = JSON.stringify(S.doc), mres0 = S.mres;
  pushUndo();
  // one try of f of a step: true when the component ends where it was asked to go
  // strict: every mate that held still holds exactly (not only within the display tolerance), so the
  // search for a limit doesn't creep past a mate by the tolerance
  const tryStep = (Tf, f, strict) => {
    let want = null; const R0 = S.mres;
    const ok = carry(it.id, () => { g.updateMatrixWorld(true); setWorld(g, Tf(f).multiply(g.matrixWorld)); want = g.matrixWorld.clone(); world.readBack(it, true); }, true);
    g.updateMatrixWorld(true);
    return ok && want && want.elements.every((v, i) => Math.abs(v - g.matrixWorld.elements[i]) < 1e-4)
      && (!strict || Object.entries(S.mres || {}).every(([id, r]) => !(R0 && R0[id] && R0[id].ok) || (r.mm < 2e-3 && r.deg < 2e-3)));
  };
  let res = true;
  for (const Tf of steps) {
    const P = posesNow(), R = S.mres;
    if (tryStep(Tf, 1)) continue;
    // stopped: the farthest part of this step the mates allow (a limit), found by halving
    posesPut(P); S.mres = R;
    let lo = 0, hi = 1;
    for (let k = 0; k < 14; k++) { const f = (lo + hi) / 2; const Q = posesNow(); if (tryStep(Tf, f, true)) lo = f; else hi = f; posesPut(Q); S.mres = R; }
    if (lo > 1e-3) { tryStep(Tf, lo); res = 'limit'; } else res = res === true && steps.indexOf(Tf) > 0 ? 'limit' : false;
    break;
  }
  if (!res) { undoS.pop(); S.doc = JSON.parse(before); world.doc = S.doc; S.mres = mres0; changed(); toast(`${it.name} can't move that way: its mates hold it there`); }
  else { changed(false); if (res === 'limit') toast(`${it.name} stopped where its mates allow (a limit or another mate holds it)`); }
  syncXYZ(); repane();
  return res;
}
export function mcApply() {
  const M = S.mc; if (!M) return false;
  const it = movable(); if (!it) return false;
  const g = world.rt.get(it.id).g; g.updateMatrixWorld(true);
  if (M.kind === 'move') {
    let d;
    if (M.mode === 'xyz') d = new V(...M.p).sub(g.getWorldPosition(new V()));
    else if (M.mode === 'delta') d = new V(...M.d);
    else if (M.mode === 'axis' || M.mode === 'entity') { const u = lineDir(); if (!u) { toast('Select an edge, axis or face in the viewport for the direction'); return false; } d = u.multiplyScalar(+M.d[0] || 0); }
    else { toast('Drag the component in the viewport, or choose By Delta XYZ or To XYZ Position to type a move'); return false; }
    if (d.length() < 1e-9) return false;
    const ok = moveWorld(it, [f => new THREE.Matrix4().makeTranslation(d.x * f, d.y * f, d.z * f)]);
    if (ok === true) toast(`Moved ${it.name} by ${[d.x, d.y, d.z].map(v => nf(v, 2)).join(', ')} mm`);
    return !!ok;
  }
  // rotate: turns about axes through a pivot, each in steps of at most 45° so gears, racks and screws mated
  // to it follow the whole way (a full 360° turn too: it drives its couplings round once)
  const turns = []; let piv;
  if (M.mode === 'entity') {
    if (!M.ent) { toast('Select an edge, axis or face in the viewport to rotate about'); return false; }
    const W = featWorld(world, M.ent); piv = W.p.clone(); turns.push([W.n.clone().normalize(), (+M.ang || 0) * D2R]);
  } else if (M.mode === 'delta') {
    // ΔX, ΔY, ΔZ about the assembly axes, X first, then Y, then Z (the Euler order the angle fields use)
    piv = center(it.id);
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((a, i) => { const x = (+M.a[i] || 0) * D2R; if (Math.abs(x) > 1e-9) turns.push([new V(...a), x]); });
  } else { toast('Drag in the viewport to turn the component, or choose About Entity or By Delta XYZ to type an angle'); return false; }
  const tot = turns.reduce((s, t) => s + Math.abs(t[1]), 0);
  if (tot < 1e-9) return false;
  const steps = [];
  for (const [axis, ang] of turns) {
    const n = Math.max(1, Math.ceil(Math.abs(ang) / (45 * D2R)));
    for (let k = 0; k < n; k++) steps.push(f => new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, ang / n * f)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z)));
  }
  const ok = moveWorld(it, steps);
  if (ok === true) toast(`Rotated ${it.name} by ${turns.map(t => nf(t[1] / D2R, 2) + '°').join(', ')}`);
  return !!ok;
}

// ---- dragging in the viewport (pointer.js calls these while the PropertyManager is open)
// Returns the drag state, or null to leave the drag to pointer.js (Free Drag of Move).
export function mcDragStart(id, e, hitPoint) {
  const M = S.mc; if (!M || S.mode !== 'design') return null;
  if (M.kind === 'move' && M.mode !== 'axis' && M.mode !== 'entity') return null;
  if (M.kind === 'move' && !lineDir()) { toast('Select an edge, axis or face in the viewport for the direction first'); return { id, noop: true }; }
  const g = world.rt.get(id).g; g.updateMatrixWorld(true);
  return { id, x: e.clientX, y: e.clientY, M0: g.matrixWorld.clone(), p0: hitPoint.clone(), c: center(id), moved: false, mc: true };
}
// one step of a drag: the component's new world pose from the mouse
export function mcDragMove(drag, e, ray) {
  const M = S.mc, it = item(drag.id); if (!M || !it || drag.noop) return;
  if (it.fixed) { if (!drag.told) { drag.told = 1; toast(`${it.name} is fixed. Right-click and choose Float to move it.`); } return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  // the drag as numbers (mm along the line, or the turn), and the motion they give from where the drag started
  let v, Tof;
  if (M.kind === 'move') {
    const u = lineDir(), on = new V();
    ray.distanceSqToSegment(drag.p0.clone().addScaledVector(u, -1e6), drag.p0.clone().addScaledVector(u, 1e6), null, on);
    const t = on.sub(drag.p0).dot(u); v = [S.set.snap && !e.shiftKey ? Math.round(t / 10) * 10 : t];
    Tof = ([s]) => new THREE.Matrix4().makeTranslation(u.x * s, u.y * s, u.z * s);
  } else if (M.mode === 'entity') {
    if (!M.ent) { if (!drag.told) { drag.told = 1; toast('Select an edge, axis or face in the viewport to rotate about'); } return; }
    const W = featWorld(world, M.ent), axis = W.n.clone().normalize(), piv = W.p.clone();
    let a = (dx - dy) * 0.5 * D2R; if (S.set.snap && !e.shiftKey) a = Math.round(a / (15 * D2R)) * 15 * D2R;
    v = [a]; Tof = ([x]) => new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, x)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
  } else { // free: turn about the component's centre, left-right about the view's up, up-down about its right
    const up = new V(0, 1, 0).applyQuaternion(camera.quaternion), right = new V(1, 0, 0).applyQuaternion(camera.quaternion), c = drag.c;
    v = [dx * 0.5 * D2R, dy * 0.5 * D2R];
    Tof = ([x, y]) => { const q = new THREE.Quaternion().setFromAxisAngle(up, x).multiply(new THREE.Quaternion().setFromAxisAngle(right, y)); return new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); };
  }
  if (!drag.moved) { pushUndo(); drag.moved = true; followStart(drag.id); drag.v = v.map(() => 0); }
  const from = drag.v, size = M.kind === 'move' ? Math.abs(v[0] - from[0]) / stepMM(drag.id) : Math.max(...v.map((x, i) => Math.abs(x - from[i]))) / (10 * D2R);
  mcStep(drag, f => { const x = from.map((a, i) => a + (v[i] - a) * f); const g = world.rt.get(drag.id).g; setWorld(g, Tof(x).multiply(drag.M0)); world.readBack(it, true); return x; }, Math.ceil(size));
}
// Sub-step of a drag checked for collisions: a quarter of the part's smallest size, 1 to 10 mm, so a fast drag can't jump through a part.
function stepMM(id) { const r = world.rt.get(id), b = new THREE.Box3(); for (const o of r.own) b.expandByObject(o); const s = b.getSize(new V()); return Math.max(1, Math.min(10, Math.min(s.x, s.y, s.z) / 4 || 10)); }
// Apply a drag step, solve the mates, and with Stop at collision stop where the component would cut into another.
// fn(f) puts the component f of the way (0..1) from where the last step left it to where the mouse asks, and
// returns what the drag state becomes there; with collision detection the step is taken in n parts and the
// drag stops at the last part that is clear.
export function mcStep(drag, fn, n = 1) {
  const M = S.mc, coll = M && M.coll;
  if (!coll) { const x = fn(1); world.root.updateMatrixWorld(true); solveMoved(); if (x) drag.v = x; syncXYZ(); invalidate(); return; }
  const others = S.doc.items.filter(i => !i.hidden && !i.sup).map(i => i.id), ign = drag.ign || (drag.ign = new Set());
  n = Math.max(1, Math.min(200, n | 0));
  let hit = null, who = drag.id;
  const restore = poses => { for (const i of S.doc.items) { const m = poses.get(i.id), r = world.rt.get(i.id); if (m && r) { m.decompose(r.g.position, r.g.quaternion, r.g.scale); r.g.updateMatrix(); world.readBack(i, true); } } world.root.updateMatrixWorld(true); };
  for (let k = 1, tries = 0; k <= n; k++) {
    const poses = new Map(S.doc.items.map(i => [i.id, world.rt.get(i.id)?.g.matrix.clone()]).filter(x => x[1]));
    const x = fn(k / n); world.root.updateMatrixWorld(true); solveMoved();
    // every part that moved in this step (the dragged one and the parts its mates carried along) is checked
    // against every part that stayed, as SolidWorks checks the whole moving set
    const moved = [...poses.keys()].filter(id => { const r = world.rt.get(id); return r && !r.g.matrix.elements.every((v, j) => Math.abs(v - poses.get(id).elements[j]) < 1e-9); });
    if (!moved.includes(drag.id)) moved.unshift(drag.id);
    const still = others.filter(o => !moved.includes(o));
    hit = null;
    for (const mv of moved) { const h = collisionOf(world, mv, still.filter(o => !ign.has(mv + '|' + o))); if (h) { hit = h; who = mv; break; } }
    if (hit) {
      restore(poses);
      // a pair that already cut into each other before this step is let go, so a part can be dragged clear
      if (tries < 8 && collisionOf(world, who, [hit])) { ign.add(who + '|' + hit); tries++; k--; hit = null; continue; }
      break;
    }
    if (x) drag.v = x;
  }
  if (hit) { const msg = `Collision: ${item(who).name} would cut into ${item(hit).name}`; if (M.hit !== msg) { M.hit = msg; toast(msg); repane(); } drag.hit = hit; }
  else if (M.hit) { M.hit = ''; repane(); }
  syncXYZ(); invalidate();
}
// Free Drag of Move goes through pointer.js: put(f) moves the component f of the way to where the mouse asks.
export function mcFreeStep(drag, put, dist = 0) {
  if (!S.mc || !S.mc.coll || S.mode !== 'design') { put(1); solveMoved(); return; }
  mcStep(drag, f => { put(f); return null; }, Math.ceil(dist / stepMM(drag.id)));
}
export function mcDragEnd(drag) { if (drag && drag.moved) { changed(false); syncXYZ(); repane(); } }

// ---- the PropertyManager
const seg = (attr, list, on) => `<div class="seg mcseg">${list.map(([k, l]) => `<button ${attr}="${k}" class="${k === on ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
const num = (k, i, v, u, lab) => `<div class="r"><label>${esc(lab)}</label><div class="u"><input type="text" inputmode="decimal" data-mcv="${k}.${i}" value="${esc(numStr(v))}"><span>${esc(u)}</span></div></div>`;
export function movePmHTML() {
  const M = S.mc, it = cur(), mv = M.kind === 'move', modes = mv ? MOVE_MODES : ROT_MODES;
  const comp = it ? `<div class="fsel a"><i></i><span>${esc(it.name)}${it.fixed ? ' (fixed)' : ''}</span></div>` : '<div class="fsel a ph"><i></i><span>Select a component in the viewport</span></div>';
  const ent = M.mode === 'entity' ? `<div class="fsel b${M.ent ? '' : ' ph'}"><i></i><span>${M.ent ? esc(featName(M.ent)) : `Click an edge, axis or face ${mv ? 'to move along' : 'to rotate about'}`}</span>${M.ent ? '<button class="x" data-mcx="1" title="Clear selection">×</button>' : ''}</div>` : '';
  let f = '';
  if (mv && M.mode === 'axis') f = `<div class="r"><label>Axis</label>${seg('data-mcax', [['x', 'X'], ['y', 'Y'], ['z', 'Z']], M.ax)}</div>` + num('d', 0, M.d[0], 'mm', 'Distance');
  else if (mv && M.mode === 'entity') f = num('d', 0, M.d[0], 'mm', 'Distance');
  else if (mv && M.mode === 'delta') f = ['ΔX', 'ΔY', 'ΔZ'].map((l, i) => num('d', i, M.d[i], 'mm', l)).join('');
  else if (mv && M.mode === 'xyz') f = ['X', 'Y', 'Z'].map((l, i) => num('p', i, M.p[i], 'mm', l)).join('');
  else if (!mv && M.mode === 'entity') f = num('ang', 0, M.ang, '°', 'Angle');
  else if (!mv && M.mode === 'delta') f = ['ΔX', 'ΔY', 'ΔZ'].map((l, i) => num('a', i, M.a[i], '°', l)).join('');
  const typed = f && !(M.mode === 'free');
  const help = M.mode === 'free' ? (mv ? 'Drag the component in the viewport. It moves in the plane facing you; parts mated to it follow.' : 'Drag the component in the viewport to turn it about its centre: left-right about the view\'s vertical, up-down about its horizontal.')
    : M.mode === 'axis' ? 'Drag the component: it moves along the chosen assembly axis only. Or type a distance and click Apply.'
    : M.mode === 'entity' ? (mv ? 'Drag the component: it moves along the selected edge, axis or face normal. Or type a distance and click Apply.' : 'Drag the component to turn it about the selected edge, axis or face normal, or type an angle and click Apply.')
    : M.mode === 'xyz' ? 'Type where the component\'s origin goes, in assembly coordinates, and click Apply.'
    : mv ? 'Type how far to move along X, Y and Z and click Apply.' : 'Type the turns about the assembly X, Y and Z axes and click Apply. The component turns about its centre.';
  return `<div class="hd"><h2>${mv ? 'Move Component' : 'Rotate Component'}</h2><div>${esc(help)}</div></div>
  <div class="mok"><button class="btn pri" id="mcOK">✓ OK</button></div>
  <div class="mtab" role="tablist"><button data-mck="move" class="${mv ? 'on' : ''}" role="tab">Move</button><button data-mck="rotate" class="${mv ? '' : 'on'}" role="tab">Rotate</button></div>
  ${sec(mv ? 'Move' : 'Rotate', `${seg('data-mcm', modes, M.mode)}${comp}${ent}${f}${typed ? '<div class="mok"><button class="btn" id="mcApply">Apply</button></div>' : ''}`)}
  ${sec('Options', `<label class="ck"><input type="checkbox" data-mcc="coll"${M.coll ? ' checked' : ''}> Collision Detection: Stop at collision</label>${M.hit ? `<div class="mst"><b class="bad">${esc(M.hit)}</b></div>` : ''}<div class="mst">Mates hold while you move: parts mated to the component follow, a move the mates don't allow is refused, and fixed components stay put.</div>`)}`;
}

export function init() {
  const pane = $('#pane');
  pane.addEventListener('click', e => {
    const M = S.mc; if (!M) return;
    const t = e.target.closest('#mcOK,#mcApply,[data-mcm],[data-mck],[data-mcax],[data-mcx]'); if (!t) return;
    e.stopPropagation();
    if (t.id === 'mcOK') return closeMovePM();
    if (t.id === 'mcApply') return mcApply();
    if (t.dataset.mck) { if (t.dataset.mck !== M.kind) { M.kind = t.dataset.mck; M.mode = 'free'; M.ent = null; } return repane(); }
    if (t.dataset.mcm) { M.mode = t.dataset.mcm; if (M.mode !== 'entity') M.ent = null; syncXYZ(); return repane(); }
    if (t.dataset.mcax) { M.ax = t.dataset.mcax; return repane(); }
    if (t.dataset.mcx) { M.ent = null; return repane(); }
  });
  pane.addEventListener('change', e => { const el = e.target; if (S.mc && el.dataset && el.dataset.mcc) { S.mc[el.dataset.mcc] = el.checked; S.mc.hit = ''; repane(); } });
  // typed values are kept as they are typed, Enter applies
  pane.addEventListener('input', e => { const el = e.target, M = S.mc; if (!M || !el.dataset || !el.dataset.mcv) return; setVal(el.dataset.mcv, el.value); });
  pane.addEventListener('keydown', e => {
    const el = e.target, M = S.mc; if (!M || !el.dataset || !el.dataset.mcv) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setVal(el.dataset.mcv, el.value); mcApply(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); el.blur(); }
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.mc && !(e.target && e.target.dataset && e.target.dataset.mcv)) closeMovePM(); });
}
function setVal(k, v) {
  const M = S.mc, x = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(x)) return;
  const [a, i] = k.split('.');
  if (a === 'ang') M.ang = x; else if (Array.isArray(M[a])) M[a][+i] = x;
}
