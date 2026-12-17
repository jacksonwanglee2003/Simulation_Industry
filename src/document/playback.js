// Play, pause, single-step and reset of the simulation, and the per-frame advance.
// Play snapshots the design so Reset can bring it back exactly as it was before the run.
import { S, run } from '../core/state.js';
import { solveNow } from './lifecycle.js';
import { item } from './query.js';
import { couplerStep, couplerSync } from '../mates/coupler.js';
import { toast } from '../ui/dialogs.js';
import { mateCancel, mateDoc, mateOK } from '../ui/mate-manager.js';
import { repane } from '../ui/properties.js';
import { ui } from '../ui/ribbon.js';
import { world } from '../viewport/scene.js';
import { refreshGizmo } from '../viewport/selection.js';

export function play() {
  if (S.play) { S.play = false; ui(); repane(); return; }
  if (!S.doc.items.length) return toast('Add components before running the simulation');
  if (S.mate) { if (mateDoc()) mateOK(); mateCancel(); }
  if (world.t === 0) { run.snap0 = JSON.stringify(S.doc); couplerSync(world, S.doc); }
  S.play = true; refreshGizmo(); ui(); repane();
}
export function stepOnce() {
  if (S.mate) { if (mateDoc()) mateOK(); mateCancel(); }
  if (world.t === 0) { run.snap0 = JSON.stringify(S.doc); couplerSync(world, S.doc); }
  S.play = false; advance(0.1); refreshGizmo(); ui(); repane();
}
export function resetSim() {
  S.play = false;
  if (run.snap0) { S.doc = JSON.parse(run.snap0); world.doc = S.doc; run.snap0 = null; }
  world.resetSim(); world.rebuild(); world.setFov(!!S.set.fov); solveNow();
  if (S.sel && !item(S.sel)) S.sel = null;
  refreshGizmo(); ui(); repane();
}
export function advance(d) { while (d > 1e-9) { const h = Math.min(d, 1 / 60); world.step(h); couplerStep(world, S.doc); d -= h; } if (S.sel && !item(S.sel)) { S.sel = null; repane(); } }
