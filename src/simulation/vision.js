// Camera inspection, geometric (no rendering): which products are whole inside a camera's field of view and in
// focus when it fires. No DOM, so it runs in Node tests.
//
// The camera model (builders/vision.js) looks along its local -Z; the lens is at z = -100 and the field of view is a
// pyramid from the lens to the fw × fh rectangle at the working distance wd. A product point at depth d below the
// lens is inside when its projection onto the wd plane (x·wd/d, y·wd/d) falls inside the rectangle. A product is
// 'full' when all its outline points are inside, 'partial' when some are (a missed image), and 'focus' when its top
// (the point nearest the lens) is within wd ± dof/2. A telecentric lens (lens 'tele' on an area camera: isTele) sees without perspective: the
// projection is (x, y) itself.
//
// A line-scan camera (kind 'line') sees one line: along its local X, fw wide at wd, and builds its image while a
// product moves across that line (along its local Y). scanLine() says which products are on the line now; the World
// (updateLineScans) follows each one from the moment it reaches the line until it has crossed it, and only then is
// its image complete.
import * as THREE from 'three';
import { LENS } from '../equipment/builders/vision.js';
import { isTele } from '../equipment/kinds.js';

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
  if (cam.p.kind === 'line') { out.products = scanLine(world, cam).map(e => ({ id: e.id, name: e.name, full: false, across: e.across, focus: e.focus, result: e.result })); return out; }
  const inv = r.g.matrixWorld.clone().invert(), p = cam.p, wd = +p.wd, hw = +p.fw / 2, hh = +p.fh / 2, dof = Math.max(0, +p.dof || 0);
  const tele = isTele(p); // a lens 'tele' left on a smart camera is not used (kinds.js)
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
      const u = tele ? c.x : c.x * wd / d, v = tele ? c.y : c.y * wd / d;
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

// Where each product is in a line-scan camera's frame now: [{ it, y0, y1 (its outline's extent along the scan
// direction, mm), y (its centre), across (every outline point in front of the lens projects inside the line's fw),
// focus, near (in front of the lens and not far beyond the working distance, and not wholly beside the line) }].
export function scanFrame(world, cam) {
  const r = world.rt.get(cam.id), out = [];
  if (!r) return out;
  r.g.updateWorldMatrix(true, false);
  const inv = r.g.matrixWorld.clone().invert(), p = cam.p, wd = +p.wd, hw = +p.fw / 2, dof = Math.max(0, +p.dof || 0);
  const M = new THREE.Matrix4();
  for (const it of world.doc.items) {
    if (it.type !== 'product' || it.sup) continue;
    const q = world.rt.get(it.id); if (!q) continue;
    q.g.updateWorldMatrix(true, false);
    M.multiplyMatrices(inv, q.g.matrixWorld);
    let y0 = Infinity, y1 = -Infinity, sy = 0, n = 0, nIn = 0, dTop = Infinity, dMax = -Infinity, u0 = Infinity, u1 = -Infinity, behind = false;
    for (const c of outline(it.p)) {
      c.applyMatrix4(M); n++; sy += c.y;
      y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
      const d = -LENS - c.z;
      dTop = Math.min(dTop, d); dMax = Math.max(dMax, d);
      if (d <= 1) { behind = true; continue; }
      const u = c.x * wd / d; u0 = Math.min(u0, u); u1 = Math.max(u1, u);
      if (Math.abs(u) <= hw + 1e-6) nIn++;
    }
    const near = !(dMax <= 1 || dTop > wd + Math.max(300, dof)) && !(u1 < -hw || u0 > hw);
    out.push({ it, y0, y1, y: sy / n, near, across: nIn === n && !behind, focus: Math.abs(dTop - wd) <= dof / 2 + 1e-6 });
  }
  return out;
}
// The products on a line-scan camera's line now (their outline straddles the plane y = 0 of the camera frame):
// [{ id, name, across, focus, result (the product's quality) }].
export function scanLine(world, cam) {
  return scanFrame(world, cam).filter(e => e.near && e.y0 <= 1e-9 && e.y1 >= -1e-9)
    .map(e => ({ id: e.it.id, name: e.it.name, across: e.across, focus: e.focus, result: e.it.p.q === 'NG' ? 'NG' : 'OK' }));
}
// How a line-scan camera samples a product that moved `length` mm along the scan direction in `dt` s: mm per line
// along the scan (encoder: the belt's own step, never finer than a pixel across; free-run: at the max line rate),
// the number of lines and the aspect of a pixel (along ÷ across: 1 = square, > 1 squeezed, < 1 stretched).
export function scanSampling(p, length, dt) {
  const across = (+p.fw || 1) / Math.max(1, +p.resX || 1), rate = Math.max(0.1, +p.lr || 20) * 1000, v = dt > 0 ? length / dt : 0;
  const along = Math.max(1e-9, p.sync === 'free' ? v / rate : Math.max(across, v / rate));
  return { lines: Math.round(length / along), aspect: Math.round(along / across * 1000) / 1000 };
}

// What a camera's optics come to (no rendering; the Properties panel and sim.line.get show it): the sensor size (mm),
// mm per pixel across (and down, area cameras), the focal length an FA lens needs for the field of view at the working
// distance (thin-lens estimate) and the nearest standard one; a telecentric lens its magnification instead; a line-scan
// camera the line rate square pixels need at 100 mm/s and its max line rate (lines/s).
const FOCALS = [4, 6, 8, 12, 16, 25, 35, 50, 75];
export function opticsCalc(p) {
  const r4 = x => Math.round(x * 1e4) / 1e4, line = p.kind === 'line', px = Math.max(1, +p.px || 3.45) / 1000;
  const resX = Math.max(1, +p.resX || 1920), resY = line ? 1 : Math.max(1, +p.resY || 1200), fw = Math.max(1e-6, +p.fw || 1), wd = +p.wd || 0;
  const r6 = x => Math.round(x * 1e6) / 1e6, sw = resX * px, o = { sensor: [r6(sw), r6(resY * px)], mmPerPx: r4(fw / resX) };
  if (!line) o.mmPerPxY = r4((+p.fh || 1) / resY);
  if (isTele(p)) { o.focal = null; o.focalStd = null; o.magnification = r4(sw / fw); }
  else { o.focal = r4(wd * sw / fw); o.focalStd = FOCALS.reduce((a, b) => Math.abs(b - o.focal) < Math.abs(a - o.focal) ? b : a); }
  if (line) { o.lineRateAt100 = Math.round(100 / (fw / resX)); o.lineRateMax = Math.round(Math.max(0.1, +p.lr || 20) * 1000); }
  return o;
}
