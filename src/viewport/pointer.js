// Pointer input on the canvas: picking parts and features, dragging parts, long-press and right-click.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $, V3, nf, r1 } from '../core/util.js';
import { changed, followEnd, followStart, pushUndo, solveMoved } from '../document/lifecycle.js';
import { item, locked } from '../document/query.js';
import { featFromEdge, featFromHit } from '../mates/features.js';
import { closeMenu, menuAt } from '../ui/context-menu.js';
import { partHooks } from '../document/part-hooks.js';
import { toast } from '../ui/dialogs.js';
import { agentWorking, held } from '../ui/agent-hold.js';
import { featName, mateClick, setOverlays } from '../ui/mate-manager.js';
import { mcDragMove, mcDragStart, mcEntity, mcFreeStep, mcWantsEntity } from '../ui/move-pm.js';
import { patPick, patWants } from '../ui/pattern-pm.js';
import { atPick, atWants } from '../ui/asm-tools.js';
import { measHover, measPick, measWants } from '../ui/measure-pm.js';
import { livePos } from '../ui/properties.js';
import { controls, pan, panEnd, panMove, panStart } from './camera-controls.js';
import { camera, canvas, stage, world } from './scene.js';
import { select, tc } from './selection.js';

export const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
export function setRay(e) { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
export function pick(e) {
  setRay(e);
  for (const h of ray.intersectObject(world.root, true)) if (h.object.isMesh && !h.object.userData.nopick && h.object.userData.id && h.object.visible) return h;
  return null;
}
const PLN = [{ n: new V3(1, 0, 0), l: 'YZ', ax: [1, 2] }, { n: new V3(0, 1, 0), l: 'XZ', ax: [0, 2] }, { n: new V3(0, 0, 1), l: 'XY', ax: [0, 1] }];
// The world plane most square to the camera; a little bias keeps the floor plane when the view is close to 45 degrees.
export function dragPlane() {
  const d = camera.getWorldDirection(new V3());
  const s = [Math.abs(d.x), Math.abs(d.y), Math.abs(d.z) * 1.25];
  return PLN[s.indexOf(Math.max(...s))];
}
function planeAt(e, P, p0) { setRay(e); const p = new V3(); return ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(P.n, p0), p) ? p : null; }
export function groundAt(e, z = 0) { setRay(e); const p = new V3(); return ray.ray.intersectPlane(new THREE.Plane(new V3(0, 0, 1), -z), p) ? p : null; }
export const overCanvas = e => { const r = canvas.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };

export let rdown = null; // right button down, to tell a click (menu) from a pan
let down = null, drag = null, lpT = 0;
export function pickFeat(e) {
  setRay(e);
  let hit = null;
  for (const h of ray.intersectObject(world.root, true)) {
    const o = h.object;
    if (!o.isMesh || o.userData.nopick || !o.userData.id || !o.visible) continue;
    if (o.userData.deco) continue;
    hit = h; break;
  }
  // while a mate is made or Measure is open, a vertex (the end of a straight edge) within a few pixels wins over its edges
  if (S.mate || measWants()) { const vx = vertexAt(e, hit); if (vx) return { h: { object: vx.m, point: vx.p, distance: vx.dist }, f: vx.f }; }
  // a straight or circular edge of a CAD part within a few pixels wins over the face under it, as in SolidWorks
  const eg = edgeAt(e, hit);
  if (eg) { const f = featFromEdge(world, eg.m, eg.ei); if (f) return { h: { object: eg.m, point: eg.p, distance: eg.dist }, f }; }
  return hit ? { h: hit, f: featFromHit(world, hit) } : null;
}
// The B-rep edge (line or circle) of a visible CAD part within 7 px of the mouse and not behind the
// face under it: {m, ei, p, dist}, or null. Looks at the part under the mouse, or at every CAD part
// when the mouse is off them (an edge on the outline).
const EDGE_PX = 7, VTX_PX = 8;
// The vertex (end of a straight B-rep edge) of a visible CAD part within 8 px of the mouse and not behind
// the face under it, as a mate feature: { m, f, p, dist }, or null.
function vertexAt(e, hit) {
  const meshes = [];
  if (hit) { if (hit.object.userData.cad) meshes.push(hit.object); }
  else world.root.traverseVisible(o => { if (o.isMesh && o.userData.cad && o.userData.cad.edges && o.userData.id) meshes.push(o); });
  if (!meshes.length) return null;
  const r = canvas.getBoundingClientRect(), W = r.width || 800, H = r.height || 600, mx = e.clientX - r.left, my = e.clientY - r.top;
  const limit = hit ? hit.distance : Infinity, v = new V3(), a = new V3();
  let best = null;
  for (const m of meshes) {
    const c = m.userData.cad, own = world.rt.get(m.userData.id); if (!c.edges || !own) continue;
    m.updateWorldMatrix(true, false);
    for (const ed of c.edges) {
      if (!ed || ed.k !== 'line') continue;
      for (const q of [ed.a, ed.b]) {
        v.set(...q).applyMatrix4(m.matrixWorld); a.copy(v).project(camera); if (a.z > 1) continue;
        const dd = Math.hypot((a.x + 1) / 2 * W - mx, (1 - a.y) / 2 * H - my);
        if (dd > VTX_PX || (best && dd >= best.dd)) continue;
        const dist = v.distanceTo(camera.position);
        if (dist > limit * 1.002 + 0.5) continue;
        best = { dd, m, p: v.clone(), dist, f: { id: m.userData.id, mi: own.own.indexOf(m), k: 'point', p: q.slice(), n: [0, 0, 1] } };
      }
    }
  }
  return best && best.f.mi >= 0 ? best : null;
}
function edgeAt(e, hit) {
  const meshes = [];
  if (hit) { if (hit.object.userData.cad) meshes.push(hit.object); }
  else world.root.traverseVisible(o => { if (o.isMesh && o.userData.cad && o.userData.cad.lines && o.userData.id) meshes.push(o); });
  if (!meshes.length) return null;
  const r = canvas.getBoundingClientRect(), W = r.width || 800, H = r.height || 600, mx = e.clientX - r.left, my = e.clientY - r.top;
  const limit = hit ? hit.distance : Infinity, v = new V3(), w = new V3(), a = new V3(), b = new V3();
  let best = null;
  for (const m of meshes) {
    const c = m.userData.cad; if (!c.lines || !c.edges) continue;
    m.updateWorldMatrix(true, false);
    const L = c.lines, G = c.lineGroups, mw = m.matrixWorld;
    for (let g = 0; g < G.length; g += 3) {
      const ei = G[g + 2], k = c.edges[ei] && c.edges[ei].k; if (k !== 'line' && k !== 'circle') continue;
      for (let j = G[g]; j + 5 < G[g] + G[g + 1]; j += 3) {
        v.set(L[j], L[j + 1], L[j + 2]).applyMatrix4(mw); w.set(L[j + 3], L[j + 4], L[j + 5]).applyMatrix4(mw);
        a.copy(v).project(camera); b.copy(w).project(camera); if (a.z > 1 || b.z > 1) continue;
        const ax = (a.x + 1) / 2 * W, ay = (1 - a.y) / 2 * H, ux = (b.x + 1) / 2 * W - ax, uy = (1 - b.y) / 2 * H - ay, l2 = ux * ux + uy * uy || 1e-9;
        const t = Math.max(0, Math.min(1, ((mx - ax) * ux + (my - ay) * uy) / l2)), dd = Math.hypot(ax + ux * t - mx, ay + uy * t - my);
        if (dd > EDGE_PX || (best && dd >= best.dd)) continue;
        const p = new V3(); ray.ray.distanceSqToSegment(v, w, null, p);
        const dist = p.distanceTo(camera.position);
        if (dist > limit * 1.002 + 0.5) continue; // behind the face under the mouse
        best = { dd, m, ei, p, dist };
      }
    }
  }
  return best;
}
function endDrag(e) {
  clearTimeout(lpT);
  if (pan && (e.button === pan.btn || e.type === 'pointercancel')) { try { canvas.releasePointerCapture(e.pointerId) } catch (_) { } panEnd(); }
  if (e.button === 2 && rdown && e.type === 'pointerup') {
    const r = rdown; rdown = null;
    if (Math.hypot(e.clientX - r.x, e.clientY - r.y) < 5) { if (S.mode === 'part') partHooks.rightClick(e); else menuAt(e.clientX, e.clientY); }
    return;
  }
  if (drag) {
    const moved = drag.moved; drag = null; followEnd();
    try { canvas.releasePointerCapture(e.pointerId) } catch (_) { }
    if (moved) changed(false);
  } else if (down && !down.hit && e.type === 'pointerup' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) select(null);
  down = null;
  controls.enabled = !tc.dragging;
}

let hovT = 0, hovX = -1e9, hovY = -1e9;
function hover(e) {
  // at most every 40 ms, and only after the mouse has gone 3 px: the pick below casts a ray through the scene
  const now = performance.now(); if (now - hovT < 40 || Math.hypot(e.clientX - hovX, e.clientY - hovY) < 3) return;
  hovT = now; hovX = e.clientX; hovY = e.clientY;
  const p = groundAt(e, 0); showCo(p);
  if (S.mate) {
    const pf = pickFeat(e);
    const f = pf && pf.f;
    if (JSON.stringify(f) !== JSON.stringify(S.mate.hov)) { S.mate.hov = f; setOverlays(); }
    stage.classList.toggle('pk', !!f);
    if (f) $('#co').textContent += ' · ' + featName(f);
    return;
  }
  if (measWants()) { // Measure: light the entity under the cursor
    const pf = pickFeat(e), f = pf && pf.f;
    measHover(f); stage.classList.toggle('pk', !!f);
    if (f) $('#co').textContent += ' · ' + featName(f);
    return;
  }
  stage.classList.remove('pk');
  const h = S.tool === 'select' ? pick(e) : null;
  const it = h && item(h.object.userData.id);
  stage.classList.toggle('hov', !!h && !locked() && !(it && it.fixed));
  if (it) $('#co').textContent += ' · ' + it.name + (it.fixed ? ' (fixed)' : '');
}
function showCo(p) { $('#co').textContent = p ? `X ${nf(p.x)}  Y ${nf(p.y)} mm` : 'X –  Y –'; }

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  // OrbitControls hears this press too (it was made first); a drag on a part turns it off for the drag
  canvas.addEventListener('pointerdown', e => {
    canvas.focus({ preventScroll: true });
    closeMenu();
    if (e.button === 2 || e.button === 1) {
      if (e.button === 2) rdown = { x: e.clientX, y: e.clientY };
      panStart(e); return;
    }
    if (S.mode === 'part') return; // the Part environment has its own mouse handling (sketch-input.js)
    if (e.button !== 0) return;
    if (e.pointerType === 'touch') { clearTimeout(lpT); const x = e.clientX, y = e.clientY; lpT = setTimeout(() => { if (down && Math.hypot(down.lx - x, down.ly - y) < 10 && !(drag && drag.moved)) { drag = null; down = null; controls.enabled = true; menuAt(x, y); } }, 600); }
    if (tc.dragging || tc.axis) { controls.enabled = false; return; }
    if (S.mate) {
      const pf = pickFeat(e);
      if (!pf) return; // empty space: let the view rotate
      e.stopImmediatePropagation();
      if (held()) return; // an agent's batch works: the person's edits wait (ui/agent-hold.js)
      mateClick(pf.f, pf.h);
      return;
    }
    if (measWants()) { // Measure: the face, edge or vertex under the mouse; empty space lets the view rotate
      const pf = pickFeat(e);
      if (!pf) return;
      e.stopImmediatePropagation();
      if (pf.f) measPick(pf.f);
      return;
    }
    if (patWants()) { // Component Pattern / Mirror: the direction, axis or plane, and the components to copy
      const pf = pickFeat(e);
      if (pf && pf.f && (held() || patPick(pf.f))) { e.stopImmediatePropagation(); return; }
    }
    if (atWants()) { const h = pick(e); if (h && (held() || atPick(h.object.userData.id))) { e.stopImmediatePropagation(); return; } } // Exploded View: the components of the step
    if (mcWantsEntity() && !S.mc.ent) { // Move/Rotate Component: the edge, axis or face to move along or turn about
      const pf = pickFeat(e);
      if (pf && pf.f) { e.stopImmediatePropagation(); if (!held()) mcEntity(pf.f); return; }
    }
    const h = pick(e);
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, hit: !!h };
    if (!h) return;
    const id = h.object.userData.id;
    if (id !== S.sel) select(id);
    if (S.tool === 'select' && !locked()) {
      controls.enabled = false;
      // an agent's batch works: the press selects, a drag does nothing but say why (ui/agent-hold.js)
      if (agentWorking()) { drag = { id, noop: true, held: true, moved: false }; try { canvas.setPointerCapture(e.pointerId) } catch (_) { } return; }
      const g = world.rt.get(id).g;
      drag = (S.mc && mcDragStart(id, e, h.point)) || { id, P: dragPlane(), p0: h.point.clone(), w0: g.getWorldPosition(new V3()), moved: false, fixed: !!item(id).fixed };
      try { canvas.setPointerCapture(e.pointerId) } catch (_) { }
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (pan) { panMove(e); return; }
    if (down) { down.lx = e.clientX; down.ly = e.clientY; }
    if (drag && e.pointerType === 'mouse' && !(e.buttons & 1)) { endDrag({ type: 'pointerup', button: 0, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY }); return; }
    if (drag && drag.mc) { setRay(e); mcDragMove(drag, e, ray.ray); livePos(); return; }
    if (drag && drag.noop) { if (drag.held && !drag.told && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 4) { drag.told = 1; held(); } return; }
    if (drag) {
      const p = planeAt(e, drag.P, drag.p0); if (!p) return;
      if (!drag.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
      if (drag.fixed) { if (!drag.told) { drag.told = 1; toast(`${item(drag.id).name} is fixed. Right-click and choose Float to move it.`); } return; }
      const dv = p.clone().sub(drag.p0).toArray();
      for (let k = 0; k < 3; k++) { if (!drag.P.ax.includes(k)) dv[k] = 0; else if (S.set.snap && !e.shiftKey) dv[k] = Math.round(dv[k] / 10) * 10; }
      if (!drag.moved) { pushUndo(); drag.moved = true; followStart(drag.id); }
      const it = item(drag.id), g = world.rt.get(drag.id).g;
      const w = drag.w0.clone().add(new V3(...dv)); g.parent.worldToLocal(w);
      const from = g.position.clone(), put = f => { g.position.copy(from).lerp(w, f); it.pos = [r1(g.position.x), r1(g.position.y), r1(g.position.z)]; g.updateMatrixWorld(true); };
      if (S.mc) mcFreeStep(drag, put, from.distanceTo(w)); else { put(1); solveMoved(); }
      const wp = g.getWorldPosition(new V3());
      $('#co').textContent = `Drag plane ${drag.P.l} · X ${nf(wp.x)}  Y ${nf(wp.y)}  Z ${nf(wp.z)} mm`; livePos();
      return;
    }
    if (e.buttons || S.mode === 'part') return; // a button is held for orbit: skip the hover pick while the view moves
    hover(e);
  });
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { stage.classList.remove('hov'); });
}
