// Keeps Linear/Linear Coupler mates in step while the simulation runs.
import { couplerShift, couplerState } from './advanced.js';
import { groups, isAncestorOrSelf, translate } from './geometry.js';
import { activeMates } from './sub.js';

// During a simulation: Linear/Linear Couplers make the follower move with whichever side the machine moved.
const LAST = new Map();
export function couplerSync(world, doc) {
  LAST.clear();
  for (const m of activeMates(doc)) if (m.t === 'coupler') { const c = couplerState(world, m); if (c) LAST.set(m.id, { da: c.da, db: c.db }); }
}
export function couplerStep(world, doc) {
  let n = 0;
  for (const m of activeMates(doc)) {
    if (m.t !== 'coupler') continue;
    world.root.updateMatrixWorld(true);
    const c = couplerState(world, m); if (!c) continue;
    const L = LAST.get(m.id) || { da: c.da, db: c.db };
    const G = groups(m), ia = world.item(m.a.id), ib = world.item(m.b.id);
    const free = (x, o) => x && !x.fixed && !isAncestorOrSelf(world, x.id, o.id);
    let side = null;
    if (Math.abs(c.db - L.db) > 1e-6 && free(ia, ib)) side = 'a';
    else if (Math.abs(c.da - L.da) > 1e-6 && Math.abs(c.k) > 1e-9 && free(ib, ia)) side = 'b';
    if (side) {
      const sh = couplerShift(world, m, side), it = world.item(G[side][0].id);
      if (sh && sh.length() > 1e-6) { translate(world.rt.get(it.id).g, sh); world.readBack(it, true); n++; }
    }
    const c2 = couplerState(world, m); if (c2) LAST.set(m.id, { da: c2.da, db: c2.db });
  }
  return n;
}
