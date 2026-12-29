// Features (faces, edges, axes, points) picked on a part, in local and world coordinates.
import { V3 } from './geometry.js';
import { partFeat } from '../equipment/sketch.js';
import { cadEdgeFeat, cadFeat } from '../equipment/builders/cad.js';

const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function bbox(m) { const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox; }
// Local planar face directions a mesh offers.
function planeDirs(m) {
  const t = m.geometry.type;
  if (t === 'CylinderGeometry') return [[0, 1, 0], [0, -1, 0]];
  if (t === 'TorusGeometry') return [];
  if (m.userData.axisZ) return [[0, 0, 1], [0, 0, -1]]; // a round body turned about its local Z (a light's lathe)
  return DIRS;
}

// Feature from a raycast hit, or null.
export function featFromHit(world, h) {
  const m = h.object, id = m.userData.id, r = world.rt.get(id);
  if (!r || !h.face) return null;
  const mi = r.own.indexOf(m); if (mi < 0) return null;
  const n = h.face.normal, t = m.geometry.type;
  // Modeled parts: the feature carries its own local point, read from the hit.
  // Parts from the CAD kernel: the B-rep face under the mouse, a plane or the axis of a round face.
  if (m.userData.cad) { const cf = cadFeat(m, h); return cf ? { id, mi, ...cf } : null; }
  if (m.userData.pf) { const pf = partFeat(m.userData.pf, m.worldToLocal(h.point.clone()), n.clone()); return pf ? { id, mi, ...pf } : null; }
  if (t === 'TorusGeometry') return { id, mi, k: 'axis', n: [0, 0, 1] };
  if (m.userData.axisZ) return Math.abs(n.z) > 0.7 ? { id, mi, k: 'plane', n: [0, 0, Math.sign(n.z)] } : { id, mi, k: 'axis', n: [0, 0, 1] };
  if (t === 'CylinderGeometry') return Math.abs(n.y) > 0.7 ? { id, mi, k: 'plane', n: [0, Math.sign(n.y), 0] } : { id, mi, k: 'axis', n: [0, 1, 0] };
  const a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], i = a.indexOf(Math.max(...a));
  const v = [0, 0, 0]; v[i] = Math.sign([n.x, n.y, n.z][i]) || 1;
  return { id, mi, k: 'plane', n: v };
}

// Feature for edge ei of a CAD part's mesh m (see cadEdgeFeat), or null.
export function featFromEdge(world, m, ei) {
  const id = m.userData.id, r = world.rt.get(id); if (!r) return null;
  const mi = r.own.indexOf(m); if (mi < 0) return null;
  const ef = cadEdgeFeat(m, ei); return ef ? { id, mi, ...ef } : null;
}

// Resolve a feature to its mesh and local definition: { mesh, k, c (centre), s (size), n (local unit) }.
export function featLocal(world, f) {
  const r = f && world.rt.get(f.id); if (!r) return null;
  if (f.auto) {
    const want = new V3(0, 0, f.auto === 'up' ? 1 : -1), dw = new V3(), p = new V3();
    let best = null, bs = -Infinity;
    for (const m of r.own) {
      if (f.grp && m.userData.grp !== f.grp) continue;
      m.updateWorldMatrix(true, false);
      const b = bbox(m), c = b.getCenter(new V3()), s = b.getSize(new V3());
      for (const d of planeDirs(m)) {
        dw.set(...d).transformDirection(m.matrixWorld);
        if (dw.dot(want) < 0.95) continue;
        p.set(...d).multiply(s).multiplyScalar(0.5).add(c).applyMatrix4(m.matrixWorld);
        const sc = p.dot(want);
        if (sc > bs + 1e-6) { bs = sc; best = { mesh: m, k: 'plane', c, s, n: new V3(...d) }; }
      }
    }
    return best;
  }
  const m = r.own[f.mi]; if (!m) return null;
  if (f.p) return { mesh: m, k: f.k, c: new V3(...f.p), s: new V3(), n: new V3(...f.n).normalize(), ...(f.r > 0 ? { r: +f.r } : {}), ...(f.q ? { q: new V3(...f.q) } : {}) };
  const t = m.geometry.type;
  if (f.k === 'axis' && t !== 'CylinderGeometry' && t !== 'TorusGeometry' && !m.userData.axisZ) return null;
  const b = bbox(m);
  return { mesh: m, k: f.k, c: b.getCenter(new V3()), s: b.getSize(new V3()), n: new V3(...f.n) };
}
// World point and direction of a feature.
export function featWorld(world, f) {
  const L = featLocal(world, f); if (!L) return null;
  L.mesh.updateWorldMatrix(true, false);
  const mw = L.mesh.matrixWorld, p = L.c.clone();
  if (L.k === 'plane') p.add(L.n.clone().multiply(L.s).multiplyScalar(0.5));
  return { k: L.k, p: p.applyMatrix4(mw), n: L.n.clone().transformDirection(mw), mesh: L.mesh, ek: f.ek, ...(L.r ? { r: L.r } : {}), ...(L.q ? { q: L.q.clone().applyMatrix4(mw) } : {}) };
}
export function featKind(world, f) { const L = featLocal(world, f); return L ? L.k : null; }
