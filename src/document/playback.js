// Play, pause, single-step and reset of the simulation, and the per-frame advance.
// Play snapshots the design so Reset can bring it back exactly as it was before the run.
import { S, run } from '../core/state.js';
import { solveNow } from './lifecycle.js';
import { item } from './query.js';
import { couplerStep, couplerSync } from '../mates/coupler.js';
import { applyFollow, captureFollow } from '../mates/dof.js';
import { toast } from '../ui/dialogs.js';
import { mateCancel, mateDoc, mateOK } from '../ui/mate-manager.js';
import { blockedMotions } from '../ui/part-editor.js';
import { repane } from '../ui/properties.js';
import { ui } from '../ui/ribbon.js';
import { world } from '../viewport/scene.js';
import { refreshGizmo } from '../viewport/selection.js';

export function play() {
  if (S.play) { S.play = false; ui(); repane(); return; }
  if (!S.doc.items.length) return toast('Add components before running the simulation');
  if (S.mate) { if (mateDoc()) mateOK(); mateCancel(); }
  if (world.t === 0) startRun();
  S.play = true; refreshGizmo(); ui(); repane();
}
export function stepOnce() {
  if (S.mate) { if (mateDoc()) mateOK(); mateCancel(); }
  if (world.t === 0) startRun();
  S.play = false; advance(0.1); refreshGizmo(); ui(); repane();
}
// Snapshot the design, and note which fully defined components ride on parts that move in the run.
function startRun() {
  run.snap0 = JSON.stringify(S.doc); couplerSync(world, S.doc); run.follow = captureFollow(world, S.doc, null, S.mres);
  // a motion a mate now holds would pull the part off its mates: leave it out of the run, and say so
  const bl = blockedMotions(); world.skipDrivers = new Set(bl.map(d => d.id)); world.mech = null;
  if (bl.length) toast(`${bl.length === 1 ? 'A motion is' : bl.length + ' motions are'} left out of the run: a mate holds ${[...new Set(bl.map(d => item(d.part)?.name).filter(Boolean))].join(', ')} in that direction`);
}
export function resetSim() {
  S.play = false; run.follow = null;
  if (run.snap0) { S.doc = JSON.parse(run.snap0); world.doc = S.doc; run.snap0 = null; }
  world.resetSim(); world.rebuild(); world.setFov(!!S.set.fov); solveNow();
  if (S.sel && !item(S.sel)) S.sel = null;
  refreshGizmo(); ui(); repane();
}
// Listeners of the run's events (world.events), told with the new ones. One path for every event (C105):
// flushRunEvents sends the events made since it last ran, whoever made them (a step of advance, sim.run.trigger's
// inspect, any other direct call into the World). advance calls it at its end, the API wrapper after every call.
// The cursor follows the events array (a Reset starts a new one), and moves before the listeners are told, so a
// listener that advances the run again (re-entrant) never gets an event twice.
export const onRunEvents = [];
let sentArr = null, sent = 0;
export function flushRunEvents() {
  const ev = world.events; if (!ev) return;
  if (ev !== sentArr) { sentArr = ev; sent = 0; }
  if (sent > ev.length) sent = ev.length;
  if (ev.length === sent) return;
  const evs = ev.slice(sent); sent = ev.length;
  for (const f of onRunEvents) { try { f(evs); } catch (_) { } }
}
export function advance(d) { while (d > 1e-9) { const h = Math.min(d, 1 / 60); world.step(h); couplerStep(world, S.doc); if (run.follow && run.follow.length) { world.root.updateMatrixWorld(true); applyFollow(world, run.follow); } d -= h; } if (S.sel && !item(S.sel)) { S.sel = null; repane(); } flushRunEvents(); }
