// Triangle mesh of an OpenCascade shape for three.js, with what each B-rep face and edge is: a plane
// (point and normal), a cylinder or cone (axis point, direction, radius), a line or a circle. Mates,
// sketches on a face, Fillet and Chamfer pick real faces and edges from these tables.
// Takes the OcctKernel instance, so it runs in the CAD worker and in Node tests alike.
const v3 = p => [+p.x, +p.y, +p.z];
const r6 = x => Math.round(x * 1e6) / 1e6;
const R = a => a.map(r6);

// What a face is, in the shape's coordinates.
export function faceInfo(k, f) {
  let s = null, c = [0, 0, 0], area = 0;
  try { c = v3(k.getSurfaceCenterOfMass(f)); area = k.getSurfaceArea(f); } catch { /* keep the defaults */ }
  try { s = k.surfaceData(f); } catch { s = null; }
  const rev = k.shapeOrientation(f) === 'reversed';
  if (s && s.kind === 'plane') {
    let n = v3(s.normal); if (rev) n = n.map(x => -x);
    return { k: 'plane', p: R(c), n: R(n), a: r6(area) };
  }
  if (s && (s.kind === 'cylinder' || s.kind === 'cone')) {
    const o = v3(s.location), n = v3(s.axis), d = [c[0] - o[0], c[1] - o[1], c[2] - o[2]];
    const t = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
    return { k: 'axis', s: s.kind, p: R([o[0] + n[0] * t, o[1] + n[1] * t, o[2] + n[2] * t]), n: R(n), r: r6(s.kind === 'cylinder' ? s.radius : s.refRadius), a: r6(area), in: rev };
  }
  return { k: 'other', s: s ? s.kind : '', p: R(c), a: r6(area) };
}

// What an edge is: a line (its two ends) or a circle (centre, axis, radius), with its midpoint.
export function edgeInfo(k, e) {
  let d = null; try { d = k.curveData(e); } catch { d = null; }
  let m = [0, 0, 0]; try { m = v3(k.curvePointAtParam(e, d ? (d.first + d.last) / 2 : 0)); } catch { /* none */ }
  const vs = k.getSubShapes(e, 'vertex').map(x => v3(k.vertexPosition(x)));
  const len = (() => { try { return k.getLength(e); } catch { return 0; } })();
  if (d && d.kind === 'line') return { k: 'line', m: R(m), a: R(vs[0] || m), b: R(vs[vs.length - 1] || m), l: r6(len) };
  if (d && d.kind === 'circle') return { k: 'circle', m: R(m), c: R(v3(d.center)), n: R(v3(d.axis)), r: r6(d.radius), l: r6(len), full: vs.length < 2 || Math.abs(d.last - d.first - Math.PI * 2) < 1e-6 };
  return { k: 'curve', m: R(m), l: r6(len) };
}

// Mesh of a shape: positions, normals and indices, the index range of each face (first index, index
// count, face index), the face and edge tables, and each edge as a polyline for the outline.
export function meshOf(k, shape, { defl = 0.15, ang = 0.3 } = {}) {
  const m = k.meshShape(shape, { linearDeflection: defl, angularDeflection: ang });
  const faces = k.getSubShapes(shape, 'face'), edges = k.getSubShapes(shape, 'edge');
  const groups = new Int32Array((m.faceCount || 0) * 3);
  for (let g = 0; g < (m.faceCount || 0); g++) {
    groups[g * 3] = m.faceGroups[g * 3]; groups[g * 3 + 1] = m.faceGroups[g * 3 + 1];
    groups[g * 3 + 2] = m.faceGroupsIndexed ? m.faceGroupsIndexed[g] : g;
  }
  const w = k.wireframe(shape, { source: 'triangulation' });
  const eg = new Int32Array(w.edgeCount * 3);
  for (let g = 0; g < w.edgeCount; g++) { eg[g * 3] = w.edgeGroups[g * 3]; eg[g * 3 + 1] = w.edgeGroups[g * 3 + 1]; eg[g * 3 + 2] = w.edgeGroupsIndexed ? w.edgeGroupsIndexed[g] : g; }
  const out = {
    pos: new Float32Array(m.positions), nor: new Float32Array(m.normals), idx: new Uint32Array(m.indices), groups,
    faces: faces.map(f => faceInfo(k, f)), edges: edges.map(e => edgeInfo(k, e)),
    lines: new Float32Array(w.points), lineGroups: eg,
  };
  for (const h of [...faces, ...edges]) k.release(h);
  return out;
}
// Typed arrays of a mesh, for postMessage's transfer list.
export const meshTransfer = m => [m.pos.buffer, m.nor.buffer, m.idx.buffer, m.groups.buffer, m.lines.buffer, m.lineGroups.buffer];
