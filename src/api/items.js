// Plain JSON views of the document's items (line equipment, assembly components), shared by sim.line,
// sim.assembly and sim.run.
import { S } from '../core/state.js';
import { TYPES } from '../equipment/catalog.js';
import { mateAttach } from '../document/assembly.js';
import { item } from '../document/query.js';
import { defMap, defState } from '../ui/properties.js';
import { subById, subLabel } from '../mates/sub.js';
import { world } from '../viewport/scene.js';
import * as THREE from 'three';
import { opticsCalc } from '../simulation/vision.js';
import { sensing, sensorHost } from '../simulation/sensors.js';
import { DRIVEN, driveOf, isDrivePart, partReport } from '../simulation/drive.js';
import { controlJSON } from '../simulation/control.js';
import { clone, fail, round, vec, worldPose } from './core.js';

// Constraint state as the Assembly Tree marks it: fixed, full (fully defined), under, over, suppressed.
export function defOf(D, it) {
  if (it.sup) return { state: 'suppressed', dof: null };
  const st = defState(it, D[it.id]);
  return { state: st.k, dof: it.fixed ? 0 : D[it.id] && Number.isFinite(D[it.id].dof) ? D[it.id].dof : 6 };
}
// What a component moves with (Properties › Moves with), and the mate that made the attachment, if one did.
function parentJSON(it) {
  const m = S.doc.mates.find(x => x.att && mateAttach(x)?.mv === it);
  return { id: it.parent.id, mount: it.parent.mount, ...(m ? { mate: m.id } : {}) };
}
// A camera's optics in the line frame (mm): lens = where the field of view starts (LENS mm under the camera's origin,
// along its viewing direction, local −Z), aim = the centre of the field of view at the working distance wd from the
// lens (where a product's top is in focus). Follows the camera when it moves (mounted on an axis, a run).
export const LENS = 100;
export function optics(it) {
  const rt = world.rt.get(it.id); if (!rt) return { lens: null, aim: null };
  rt.g.updateWorldMatrix(true, false);
  const at = z => world.root.worldToLocal(new THREE.Vector3(0, 0, z).applyMatrix4(rt.g.matrixWorld));
  return { lens: vec(at(-LENS)), aim: vec(at(-LENS - (+it.p.wd || 0))) };
}
export function itemJSON(it, { D, full = false } = {}) {
  const T = TYPES[it.type], w = worldPose(it.id), dm = D || defMap();
  const o = {
    id: it.id, name: it.name, type: it.type, label: T ? T.label : null,
    pos: it.pos.map(x => round(x)), rot: it.rot.map(x => round(x, 1e3)),
    parent: it.parent ? parentJSON(it) : null,
    world: w, fixed: !!it.fixed, hidden: !!it.hidden, suppressed: !!it.sup, spawned: !!it.spawned, ...defOf(dm, it),
  };
  if (it.sub) { const s = subById(S.doc, it.sub); if (s) o.subassembly = { id: s.id, name: subLabel(S.doc, s), rigid: !s.flex }; }
  if (it.type === 'custom') { o.library = it.lib ? { id: it.lib, version: it.libv || 1 } : null; o.parts = (it.def.items || []).map(p => ({ id: p.id, name: p.name })); }
  if (it.type === 'cad') { o.source = it.src; o.body = it.body || 0; }
  if (full) {
    o.color = it.color; o.brand = it.brand; o.model = it.model; o.params = clone(it.p);
    const rt = world.rt.get(it.id); o.mounts = rt ? Object.keys(rt.mounts || {}) : [];
    if (it.type === 'camera') Object.assign(o, optics(it), { optics: opticsCalc(it.p) });
    if (it.type === 'sensor') o.sensing = sensing(it.p, sensorHost(S.doc.items, it));
    const d = driveJSON(S.doc.items, it); if (d) o.drive = d;
    const c = controlJSON(S.doc.items, it); if (c) Object.assign(o, c);
  }
  return o;
}
// The drive report of a conveyor, axis or table with Drive 'motor', a motor (or servo) or a gearbox (simulation/
// drive.js), numbers rounded to 0.001; null for anything else (equipment with Drive 'set': no drive key, as before).
export function driveJSON(items, it) {
  const d = DRIVEN.includes(it.type) ? driveOf(items, it) : isDrivePart(it) ? partReport(items, it) : null;
  if (!d) return null;
  for (const [k, v] of Object.entries(d)) if (typeof v === 'number' && Number.isFinite(v)) d[k] = round(v, 1000);
  return d;
}
export function need(full, id) {
  if (typeof id !== 'string' || !id) fail('BAD_ARG', `${full}: give a component id (string)`);
  const it = item(id); if (!it) fail('NOT_FOUND', `${full}: no component ${id} in the open document. List the ids with sim.line.list() or sim.assembly.list().`);
  return it;
}
// The parameter fields an item type takes, as the Properties panel shows them.
export function fieldsOf(type) {
  const T = TYPES[type]; if (!T) return [];
  return [...T.size, ...T.motion, ...(T.feed || []), ...(T.insp || [])].reduce((out, f) => {
    if (out.some(x => x.key === f.k)) return out;
    out.push({ key: f.k, label: f.l, ...(f.u ? { unit: f.u } : {}), ...(f.min != null ? { min: f.min } : {}), ...(f.max ? { maxOf: { key: f.max.k, offset: f.max.d } } : {}), ...(f.maxV != null ? { max: f.maxV } : {}), ...(f.int ? { int: true } : {}), ...(f.opts ? { options: f.opts.map(([v, l, ks]) => ({ value: v, label: l, ...(ks ? { kinds: ks.slice() } : {}) })) } : {}), ...(f.color ? { color: true } : {}), ...(f.hint ? { hint: f.hint } : {}), ...(f.kinds ? { kinds: f.kinds.slice() } : {}), default: T.p[f.k] });
    return out;
  }, []);
}
