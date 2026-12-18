// The Part environment's solid body: drawn from the kernel's mesh with its B-rep faces and edges, the
// faces and edges under the mouse or picked for a feature lit up, and picking of a face or an edge.
// While a feature's PropertyManager is open and a selection box is active, the body as it was before
// that feature is drawn for picking and the feature's result shows over it as a yellow ghost.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { S } from '../core/state.js';
import { same } from '../cad/part-build.js';
import { cadRoot, pxAt } from './cad-view.js';
import { ray, setRay } from './pointer.js';
import { camera, canvas, stage } from './scene.js';

const bodyG = new THREE.Group(); bodyG.name = 'part-body'; cadRoot.add(bodyG);
// Selected faces and edges are blue and the one under the mouse is amber, as in SolidWorks. While a sketch is edited
// the body is a darker gray, still solid, so the sketch's blue and black stand out and nothing behind it shows.
const COLS = { body: new THREE.Color('#b9c2cc'), dim: new THREE.Color('#8e979f'), hov: new THREE.Color('#fab005'), sel: new THREE.Color('#78b4ff'), ghost: '#f5c400' };
export const EDGE_SEL = '#1f7cff', EDGE_HOV = '#fab005';

// The body to pick on and to draw, and the ghost of a feature's preview over it.
export function shown() {
  const P = S.pe; if (!P) return { main: null, ghost: null };
  if (P.dlg && P.dlg.pick) return { main: P.base, ghost: P.prev };
  if (P.dlg) return { main: P.prev || P.base, ghost: null };
  return { main: P.full, ghost: null };
}

let built = { data: null, mesh: null, edges: null, ghostData: null, ghost: null };
const lineMats = new Map();
function lmat(color, w, opacity = 1) {
  const k = color + w + '/' + opacity;
  if (!lineMats.has(k)) lineMats.set(k, new LineMaterial({ color, linewidth: w, worldUnits: false, transparent: opacity < 1, opacity }));
  const m = lineMats.get(k); m.resolution.set(stage.clientWidth || 800, stage.clientHeight || 600); return m;
}
export function bodyResize() { for (const m of lineMats.values()) m.resolution.set(stage.clientWidth || 800, stage.clientHeight || 600); }
function free(o) { if (!o) return; bodyG.remove(o); o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material && !x.material.isLineMaterial) x.material.dispose(); }); }

function meshObj(d, ghost) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  if (!ghost) {
    const c = new Float32Array(d.pos.length);
    for (let i = 0; i < c.length; i += 3) { c[i] = COLS.body.r; c[i + 1] = COLS.body.g; c[i + 2] = COLS.body.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  g.computeBoundingSphere();
  const m = ghost
    ? new THREE.MeshBasicMaterial({ color: COLS.ghost, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: THREE.DoubleSide, transparent: true, opacity: 1 });
  const o = new THREE.Mesh(g, m); o.renderOrder = ghost ? 6 : 3; o.userData.body = 1;
  return o;
}
// Each edge's polyline as line segments, in one object.
function edgeObj(d, color, w, opacity) {
  const pos = [], L = d.lines, G = d.lineGroups;
  for (let g = 0; g < G.length; g += 3) {
    const s = G[g], n = G[g + 1];
    for (let j = s; j + 5 < s + n; j += 3) pos.push(L[j], L[j + 1], L[j + 2], L[j + 3], L[j + 4], L[j + 5]);
  }
  if (!pos.length) return null;
  const geo = new LineSegmentsGeometry(); geo.setPositions(pos);
  const o = new LineSegments2(geo, lmat(color, w, opacity)); o.renderOrder = 4;
  return o;
}
// Polylines of some edges (by edge index), for the highlight.
function edgePolys(d, ids) {
  const want = new Set(ids), out = [], L = d.lines, G = d.lineGroups;
  for (let g = 0; g < G.length; g += 3) if (want.has(G[g + 2])) {
    const s = G[g], n = G[g + 1];
    for (let j = s; j + 5 < s + n; j += 3) out.push(L[j], L[j + 1], L[j + 2], L[j + 3], L[j + 4], L[j + 5]);
  }
  return out;
}

// Which faces and edges of the drawn body are picked for the open feature (or selected), by index.
function picked(d) {
  const P = S.pe, faces = new Set(), edges = new Set();
  const tol = 1e-4 * (d.bbox ? Math.hypot(...[0, 1, 2].map(j => d.bbox[1][j] - d.bbox[0][j])) : 100) + 1e-6;
  const mark = s => {
    if (!s) return;
    const face = s.face || s.k === 'plane' || s.k === 'axis';
    const T = face ? d.faces : d.edges;
    let best = -1, sc = Infinity;
    T.forEach((x, i) => { const v = same(s, x, tol); if (v !== null && v < sc) { sc = v; best = i; } });
    if (best >= 0) (face ? faces : edges).add(best);
  };
  if (P.dlg) for (const s of dlgSigs(P.dlg.f)) mark(s);
  else for (const b of P.bsel || []) (b.kind === 'face' ? faces : edges).add(b.i);
  return { faces, edges };
}
// The faces and edges a feature refers to.
export function dlgSigs(f) {
  const out = [];
  if (f.refs) out.push(...f.refs);
  for (const k of ['face', 'dir', 'dir2', 'axis', 'plane']) if (f[k] && typeof f[k] === 'object' && f[k].k) out.push(f[k]);
  return out;
}

function recolor(d, mesh, sel, base) {
  const c = mesh.geometry.getAttribute('color'), a = c.array, P = S.pe, hov = P.bhov;
  for (let i = 0; i < a.length; i += 3) { a[i] = base.r; a[i + 1] = base.g; a[i + 2] = base.b; }
  const paint = (fi, col) => {
    const G = d.groups, idx = d.idx;
    for (let g = 0; g < G.length; g += 3) if (G[g + 2] === fi) for (let j = G[g]; j < G[g] + G[g + 1]; j++) { const v = idx[j] * 3; a[v] = col.r; a[v + 1] = col.g; a[v + 2] = col.b; }
  };
  for (const fi of sel.faces) paint(fi, COLS.sel);
  if (hov && hov.kind === 'face' && !sel.faces.has(hov.i)) paint(hov.i, COLS.hov);
  c.needsUpdate = true;
}

const hiG = new THREE.Group(); bodyG.add(hiG);
// Frees the body's GPU buffers when Part closes; drawBody builds them again from the part's data.
export function releaseBody() {
  free(built.mesh); free(built.edges); free(built.ghost);
  for (const o of [...hiG.children]) { hiG.remove(o); o.geometry.dispose(); }
  built = { data: null, mesh: null, edges: null, ghostData: null, ghost: null };
}
export function drawBody() {
  const P = S.pe, { main, ghost } = shown();
  if (built.data !== main) {
    free(built.mesh); free(built.edges); built.mesh = built.edges = null; built.data = main;
    if (main && main.mesh) { built.mesh = meshObj(main.mesh, false); built.edges = edgeObj(main.mesh, '#1d2228', 1.2, 0.9); bodyG.add(built.mesh); if (built.edges) bodyG.add(built.edges); }
  }
  if (built.ghostData !== ghost) {
    free(built.ghost); built.ghost = null; built.ghostData = ghost;
    if (ghost && ghost.mesh) { built.ghost = meshObj(ghost.mesh, true); bodyG.add(built.ghost); }
  }
  for (const o of [...hiG.children]) { hiG.remove(o); o.geometry.dispose(); }
  if (!built.mesh) return;
  // While a sketch is edited the body stays solid but turns a darker gray, as in SolidWorks: the sketch's own blue
  // (under defined) and black (fully defined) geometry is drawn on top, and edges behind the body stay hidden, so a
  // sketch on a face looks like a view of that face.
  const see = P && P.fi >= 0;
  built.mesh.material.opacity = 1; built.mesh.material.depthWrite = true;
  if (built.edges) built.edges.material = see ? lmat('#2b3138', 1, 0.75) : lmat('#1d2228', 1.2, 0.9);
  const sel = picked(main.mesh);
  recolor(main.mesh, built.mesh, sel, see ? COLS.dim : COLS.body);
  const hovE = P.bhov && P.bhov.kind === 'edge' ? [P.bhov.i] : [];
  const add = (ids, col, w) => { const pos = edgePolys(main.mesh, ids); if (!pos.length) return; const geo = new LineSegmentsGeometry(); geo.setPositions(pos); const o = new LineSegments2(geo, lmat(col, w)); o.renderOrder = 7; o.material.depthTest = false; hiG.add(o); };
  add([...sel.edges], EDGE_SEL, 3.5);
  add(hovE.filter(i => !sel.edges.has(i)), EDGE_HOV, 3.5);
}
export const bodyMesh = () => built.mesh;

// What is under the mouse on the drawn body: an edge within a few pixels (in front of the faces), else
// a face. want: {face, edge} limits what may be picked. Returns {kind, i, info, point} or null.
export function pickBody(e, want = { face: true, edge: true }) {
  const { main } = shown(); if (!main || !main.mesh || !built.mesh) return null;
  const d = main.mesh;
  setRay(e);
  const h = ray.intersectObject(built.mesh, false)[0];
  let face = null;
  if (h) {
    const tri = h.faceIndex * 3, G = d.groups;
    for (let g = 0; g < G.length; g += 3) if (tri >= G[g] && tri < G[g] + G[g + 1]) { face = { kind: 'face', i: G[g + 2], info: d.faces[G[g + 2]], point: h.point.toArray() }; break; }
  }
  if (want.edge) {
    const r = canvas.getBoundingClientRect(), W = r.width || 800, H = r.height || 600;
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const toScreen = p => { const q = p.clone().project(camera); return { x: (q.x + 1) / 2 * W, y: (1 - q.y) / 2 * H, z: q.z }; };
    const L = d.lines, G = d.lineGroups, camPos = camera.position, limit = h ? h.distance : Infinity;
    let best = null;
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let g = 0; g < G.length; g += 3) {
      const s = G[g], n = G[g + 1];
      for (let j = s; j + 5 < s + n; j += 3) {
        v.set(L[j], L[j + 1], L[j + 2]); w.set(L[j + 3], L[j + 4], L[j + 5]);
        const a = toScreen(v), b = toScreen(w); if (a.z > 1 || b.z > 1) continue;
        const ux = b.x - a.x, uy = b.y - a.y, l2 = ux * ux + uy * uy || 1e-9;
        const t = Math.max(0, Math.min(1, ((mx - a.x) * ux + (my - a.y) * uy) / l2));
        const dd = Math.hypot(a.x + ux * t - mx, a.y + uy * t - my);
        if (dd > 7 || (best && dd >= best.dd)) continue;
        // the edge's own point nearest the mouse ray (screen and model distances differ in perspective)
        const p = new THREE.Vector3(); ray.ray.distanceSqToSegment(v, w, null, p);
        const dist = p.distanceTo(camPos);
        if (dist > limit + pxAt(p) * 4 + 1e-3) continue; // behind a face
        best = { dd, i: G[g + 2], point: p.toArray() };
      }
    }
    if (best) return { kind: 'edge', i: best.i, info: d.edges[best.i], point: best.point };
  }
  return want.face ? face : null;
}
