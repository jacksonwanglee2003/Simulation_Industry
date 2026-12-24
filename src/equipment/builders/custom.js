// 3D model of a component saved from the Component Designer: its parts are built in a small World of
// their own, and that World's Mechanism moves them by the component's drivers while the simulation runs.
// Each part is also a mount, so other equipment can ride on a moving part.
import * as THREE from 'three';
import { World } from '../../simulation/world.js';

export function buildCustom(it) {
  const g = new THREE.Group(), def = JSON.parse(JSON.stringify(it.def || { items: [], mates: [], drivers: [] }));
  const sub = new World();
  // its sub-assemblies come along: a rigid one stays one body while the component's motions run
  sub.doc = { items: def.items || [], mates: def.mates || [], drivers: def.drivers || [], ...(Array.isArray(def.subs) && def.subs.length ? { subs: def.subs } : {}) };
  sub.rebuild();
  g.add(sub.root);
  const mounts = {};
  for (const p of sub.doc.items) {
    const r = sub.rt.get(p.id); if (!r) continue;
    mounts['p:' + p.id] = r.g;
    r.g.traverse(o => { if (o.isMesh) o.userData.cgrp = 'p:' + p.id; });
  }
  return { g, mounts, mov: { sub } };
}
