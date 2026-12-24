// 3D model of a part made in the Part environment or read from a STEP file: the kernel's mesh of one
// of its source's bodies, with the B-rep face and edge tables kept on the mesh (userData.cad), so mates
// pick real planar faces, the axes of round faces, and straight or circular edges. Until the CAD worker has built the source, a grey
// placeholder box stands in for it.
import * as THREE from 'three';
import { bodyOf, errorOf } from '../../cad/registry.js';
import { M } from '../parts.js';

const edgeMat = new THREE.LineBasicMaterial({ color: 0x1d232a, transparent: true, opacity: 0.55 });
export function buildCad(it) {
  const g = new THREE.Group(), b = bodyOf(it.src, it.body);
  if (!b) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40).translate(0, 0, 20), new THREE.MeshStandardMaterial({ color: errorOf(it.src) ? 0xe03131 : 0x9aa3ad, transparent: true, opacity: 0.35 }));
    m.userData.pending = 1; g.add(m);
    return { g, mounts: {}, mov: {} };
  }
  const d = b.mesh, geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
  geo.setIndex(new THREE.BufferAttribute(d.idx, 1));
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, M(it.color, it.p && it.p.fin === 'paint' ? 'paint' : 'alu'));
  m.castShadow = m.receiveShadow = true;
  m.material = m.material.clone(); m.material.polygonOffset = true; m.material.polygonOffsetFactor = 1; m.material.polygonOffsetUnits = 1;
  m.userData.cad = { groups: d.groups, faces: d.faces, edges: d.edges, lines: d.lines, lineGroups: d.lineGroups };
  g.add(m);
  const pos = [], L = d.lines, G = d.lineGroups;
  for (let k = 0; k < G.length; k += 3) for (let j = G[k]; j + 5 < G[k] + G[k + 1]; j += 3) pos.push(L[j], L[j + 1], L[j + 2], L[j + 3], L[j + 4], L[j + 5]);
  if (pos.length) {
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const ln = new THREE.LineSegments(lg, edgeMat); ln.userData.nopick = 1; ln.raycast = () => {}; g.add(ln);
  }
  return { g, mounts: {}, mov: {} };
}
// The B-rep face under a raycast hit on a CAD mesh, as a mate feature in the part's coordinates:
// a planar face (point and normal) or the axis of a cylindrical or conical face. Null for other faces.
export function cadFeat(m, h) {
  const c = m.userData.cad; if (!c || h.faceIndex == null) return null;
  const t = h.faceIndex * 3, G = c.groups;
  for (let g = 0; g < G.length; g += 3) {
    if (t < G[g] || t >= G[g] + G[g + 1]) continue;
    const f = c.faces[G[g + 2]]; if (!f || (f.k !== 'plane' && f.k !== 'axis')) return null;
    return { k: f.k, p: f.p.slice(), n: f.n.slice(), fi: G[g + 2], ...(f.k === 'axis' && f.r > 0 ? { r: f.r } : {}) };
  }
  return null;
}
// A B-rep edge as a mate feature in the part's coordinates: a straight edge is the axis along it, a
// circular edge the axis through its center. Null for other edges.
export function cadEdgeFeat(m, ei) {
  const c = m.userData.cad, e = c && c.edges && c.edges[ei]; if (!e) return null;
  if (e.k === 'line') {
    const d = [e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]], l = Math.hypot(...d); if (l < 1e-9) return null;
    return { k: 'axis', p: e.a.slice(), n: d.map(x => x / l), edge: ei, ek: 'line' };
  }
  if (e.k === 'circle') return { k: 'axis', p: e.c.slice(), n: e.n.slice(), edge: ei, ek: 'circle', ...(e.r > 0 ? { r: e.r } : {}) };
  return null;
}
