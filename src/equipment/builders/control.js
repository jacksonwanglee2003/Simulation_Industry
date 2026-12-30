// STUB (agent B2, round 9): a placeholder so builders/index.js can register the PLC and IPC types. Agent B3 replaces
// this whole file with the real models (buildPlc: modules on a DIN rail; buildIpc: box, panel, rack or DIN-rail PC).
import * as THREE from 'three';
import { M, box } from '../parts.js';

function stub(it, sx, sy, sz) {
  const g = new THREE.Group();
  box(g, sx, sy, sz, 0, 0, sz / 2, M(it.color, 'paint')).userData.own = 1;
  return { g, mounts: {}, mov: {} };
}
export const buildPlc = it => stub(it, 110, 75, 100);
export const buildIpc = it => stub(it, 210, 150, 70);
