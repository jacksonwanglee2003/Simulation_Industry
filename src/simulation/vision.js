// Camera inspection, geometric (no rendering): which products are whole inside a camera's field of view and in
// focus when it fires. No DOM, so it runs in Node tests.
//
// The camera model (builders/vision.js) looks along its local -Z; the lens is at z = -100 and the field of view is a
// pyramid from the lens to the fw × fh rectangle at the working distance wd. A product point at depth d below the
// lens is inside when its projection onto the wd plane (x·wd/d, y·wd/d) falls inside the rectangle. A product is
// 'full' when all its outline points are inside, 'partial' when some are (a missed image), and 'focus' when its top
// (the point nearest the lens) is within wd ± dof/2.
import * as THREE from 'three';

const LENS = 100; // mm from the camera origin to the lens

// Outline points of a product in its own frame (origin at the middle of its bottom): the box corners, or two rings
// of a cylinder.
function outline(p) {
  const H = +p.H, pts = [];
  if (p.shape === 'cyl') { const r = +p.L / 2; for (const z of [0, H]) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; pts.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z)); } }
  else for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [0, H]) pts.push(new THREE.Vector3(x * p.L / 2, y * p.W / 2, z));
  return pts;
}

// What camera cam sees now: { result: 'OK' | 'NG' | 'none', products: [{ id, name, full, focus, result }] }.
// result: 'NG' when a product seen whole and in focus is NG, 'OK' when products are seen whole and in focus and all
// are OK, 'none' when no product is (nothing in view, or only partly / out of focus: a missed image).
export function inspect(world, cam) {
  const r = world.rt.get(cam.id), out = { result: 'none', products: [] };
  if (!r) return out;
  r.g.updateWorldMatrix(true, false);
  const inv = r.g.matrixWorld.clone().invert(), p = cam.p, wd = +p.wd, hw = +p.fw / 2, hh = +p.fh / 2, dof = Math.max(0, +p.dof || 0);
  const M = new THREE.Matrix4();
  for (const it of world.doc.items) {
    if (it.type !== 'product' || it.sup) continue;
    const q = world.rt.get(it.id); if (!q) continue;
    q.g.updateWorldMatrix(true, false);
    M.multiplyMatrices(inv, q.g.matrixWorld);
    let nIn = 0, n = 0, dTop = Infinity, dMax = -Infinity, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, behind = false;
    for (const c of outline(it.p)) {
      c.applyMatrix4(M); n++;
      const d = -LENS - c.z;
      dTop = Math.min(dTop, d); dMax = Math.max(dMax, d);
      if (d <= 1) { behind = true; continue; }
      const u = c.x * wd / d, v = c.y * wd / d;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      if (Math.abs(u) <= hw + 1e-6 && Math.abs(v) <= hh + 1e-6) nIn++;
    }
    if (dMax <= 1 || dTop > wd + Math.max(300, dof)) continue; // behind the lens, or far beyond the working distance
    if (!nIn && (u1 < -hw || u0 > hw || v1 < -hh || v0 > hh)) continue; // not in the picture at all
    const full = nIn === n && !behind, focus = Math.abs(dTop - wd) <= dof / 2 + 1e-6;
    out.products.push({ id: it.id, name: it.name, full, focus, result: it.p.q === 'NG' ? 'NG' : 'OK' });
  }
  const seen = out.products.filter(e => e.full && e.focus);
  out.result = seen.some(e => e.result === 'NG') ? 'NG' : seen.length ? 'OK' : 'none';
  return out;
}
