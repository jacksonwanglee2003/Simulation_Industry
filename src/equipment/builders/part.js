// 3D model of a part modeled in the Component Designer: one mesh per body its features make.
// Each mesh keeps its feature info (userData.pf) so mates can pick round faces as axes.
import * as THREE from 'three';
import { partMeshes } from '../sketch.js';
import { M } from '../parts.js';

export function buildPart(it) {
  const g = new THREE.Group(), mat = M(it.color, it.p && it.p.fin === 'paint' ? 'paint' : 'alu');
  for (const pm of partMeshes(it.part)) {
    const m = new THREE.Mesh(pm.geometry, mat);
    m.castShadow = m.receiveShadow = true; m.userData.pf = pm.pf; m.userData.fi = pm.fi;
    g.add(m);
  }
  return { g, mounts: {}, mov: {} };
}
