// Parts modeled in the old Component Designer (rectangle, circle, polygon, slot and polyline sketches
// with Extrude, Revolve and Cut-Extrude) as a Part environment feature list, so the CAD kernel builds
// them as real B-rep solids that mate on their faces and export to STEP. The shape and the part's
// coordinates stay the same, so mates and motions made on the old part still fit. No DOM.
import { addArc, addCircle, addLine, newSketch } from './sketch.js';

const num = (x, d = 0) => Number.isFinite(+x) ? +x : d;
const D2R = Math.PI / 180;
// The old sketch planes: u, v and the normal u × v (Front looks from −Y), moved along the normal by off.
const OLD = { XY: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], XZ: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], YZ: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] };
function plane(pl, off) {
  const [x, y, n] = OLD[pl] || OLD.XY, o = num(off);
  return Math.abs(o) < 1e-9 ? (OLD[pl] ? pl : 'XY') : { o: n.map(c => c * o), x, y, n };
}
// A closed polygon through points.
function loop(sk, pts) { for (let i = 0; i < pts.length; i++) addLine(sk, pts[i], pts[(i + 1) % pts.length]); }
// One old sketch entity as lines, arcs and circles.
function entity(sk, e) {
  const x = num(e.x), y = num(e.y);
  if (e.t === 'circle') { addCircle(sk, [x, y], Math.max(num(e.d, 1), 0.1) / 2); return; }
  if (e.t === 'rect') {
    const w = Math.max(num(e.w, 1), 0.1) / 2, h = Math.max(num(e.h, 1), 0.1) / 2, r = Math.max(0, Math.min(num(e.r), w - 0.01, h - 0.01));
    if (r < 0.01) { loop(sk, [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]]); return; }
    // straight sides between the four corner arcs, counter-clockwise from the bottom
    addLine(sk, [x - w + r, y - h], [x + w - r, y - h]); addArc(sk, [x + w - r, y - h + r], r, -Math.PI / 2, 0);
    addLine(sk, [x + w, y - h + r], [x + w, y + h - r]); addArc(sk, [x + w - r, y + h - r], r, 0, Math.PI / 2);
    addLine(sk, [x + w - r, y + h], [x - w + r, y + h]); addArc(sk, [x - w + r, y + h - r], r, Math.PI / 2, Math.PI);
    addLine(sk, [x - w, y + h - r], [x - w, y - h + r]); addArc(sk, [x - w + r, y - h + r], r, Math.PI, 1.5 * Math.PI);
    return;
  }
  if (e.t === 'ngon') {
    const n = Math.max(3, Math.min(64, Math.round(num(e.n, 6)))), r = Math.max(num(e.d, 1), 0.1) / 2, a0 = num(e.a) * D2R;
    loop(sk, Array.from({ length: n }, (_, k) => [x + r * Math.cos(a0 + k / n * 2 * Math.PI), y + r * Math.sin(a0 + k / n * 2 * Math.PI)]));
    return;
  }
  if (e.t === 'slot') {
    const l = Math.max(num(e.l), 0) / 2, r = Math.max(num(e.w, 1), 0.1) / 2, a = num(e.a) * D2R, c = Math.cos(a), s = Math.sin(a);
    if (l < 1e-6) { addCircle(sk, [x, y], r); return; }
    const P = (px, py) => [x + px * c - py * s, y + px * s + py * c];
    addLine(sk, P(-l, -r), P(l, -r)); addArc(sk, P(l, 0), r, a - Math.PI / 2, a + Math.PI / 2);
    addLine(sk, P(l, r), P(-l, r)); addArc(sk, P(-l, 0), r, a + Math.PI / 2, a + 1.5 * Math.PI);
    return;
  }
  if (e.t === 'poly') {
    const pts = (e.pts || []).filter(p => Array.isArray(p) && p.length === 2).map(p => [num(p[0]), num(p[1])]);
    if (pts.length >= 3) loop(sk, pts);
  }
}

// An old part ({ feats: [{ t, sk: { pl, off, ents }, d, dir, end, ang }] }) as Part environment features.
export function legacyFeats(part) {
  const out = []; let n = 0;
  for (const f of part && Array.isArray(part.feats) ? part.feats : []) {
    if (!f || !f.sk || !['extrude', 'revolve', 'cut'].includes(f.t)) continue;
    const sk = newSketch();
    for (const e of f.sk.ents || []) entity(sk, e);
    if (!sk.ents.length) continue;
    const sid = 'F' + ++n, d = Math.max(num(f.d, 10), 0.1), dir = f.dir || 'fwd';
    out.push({ id: sid, t: 'sketch', name: 'Sketch' + n, plane: plane(f.sk.pl, f.sk.off), sk });
    const id = 'F' + ++n;
    if (f.t === 'revolve') out.push({ id, t: 'revolve', name: 'Revolve' + n, sketch: sid, axis: 'V', ang: Math.max(1, Math.min(360, num(f.ang, 360))) });
    else if (f.t === 'extrude') out.push({ id, t: 'extrude', name: 'Boss-Extrude' + n, sketch: sid, end: dir === 'mid' ? 'mid' : 'blind', d, ...(dir === 'rev' ? { flip: true } : {}) });
    else {
      // an old cut goes against the normal (into the material) unless it was reversed
      const thru = f.end === 'thru' || f.end === 'thru2';
      out.push({ id, t: 'extrude', name: 'Cut-Extrude' + n, sketch: sid, cut: true, end: thru ? 'through' : dir === 'mid' ? 'mid' : 'blind', d,
        ...(dir === 'rev' && f.end !== 'thru2' ? { flip: true } : {}), ...(f.end === 'thru2' ? { both: true } : {}) });
    }
  }
  return out;
}
