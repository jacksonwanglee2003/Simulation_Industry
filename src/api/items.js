// Plain JSON views of the document's items (line equipment, assembly components), shared by sim.line,
// sim.assembly and sim.run.
import { S } from '../core/state.js';
import { TYPES } from '../equipment/catalog.js';
import { mateAttach } from '../document/assembly.js';
import { item } from '../document/query.js';
import { defMap, defState } from '../ui/properties.js';
import { subById, subLabel } from '../mates/sub.js';
import { world } from '../viewport/scene.js';
import { clone, fail, round, worldPose } from './core.js';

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
export function itemJSON(it, { D, full = false } = {}) {
  const T = TYPES[it.type], w = worldPose(it.id), dm = D || defMap();
  const o = {
    id: it.id, name: it.name, type: it.type, ...(T ? { label: T.label } : {}),
    pos: it.pos.map(x => round(x)), rot: it.rot.map(x => round(x, 1e3)),
    parent: it.parent ? parentJSON(it) : null,
    world: w, fixed: !!it.fixed, ...defOf(dm, it),
  };
  if (it.hidden) o.hidden = true;
  if (it.sup) o.suppressed = true;
  if (it.sub) { const s = subById(S.doc, it.sub); if (s) o.subassembly = { id: s.id, name: subLabel(S.doc, s), rigid: !s.flex }; }
  if (it.type === 'custom') { o.library = it.lib ? { id: it.lib, version: it.libv || 1 } : null; o.parts = (it.def.items || []).map(p => ({ id: p.id, name: p.name })); }
  if (it.type === 'cad') { o.source = it.src; o.body = it.body || 0; }
  if (full) {
    o.color = it.color; o.brand = it.brand; o.model = it.model; o.params = clone(it.p);
    const rt = world.rt.get(it.id); o.mounts = rt ? Object.keys(rt.mounts || {}) : [];
    if (it.spawned) o.spawned = true;
  }
  return o;
}
export function need(full, id) {
  if (typeof id !== 'string' || !id) fail('BAD_ARG', `${full}: give a component id (string)`);
  const it = item(id); if (!it) fail('NOT_FOUND', `${full}: no component ${id} in the open document. List the ids with sim.line.list() or sim.assembly.components().`);
  return it;
}
// The parameter fields an item type takes, as the Properties panel shows them.
export function fieldsOf(type) {
  const T = TYPES[type]; if (!T) return [];
  return [...T.size, ...T.motion, ...(T.feed || []), ...(T.insp || [])].reduce((out, f) => {
    if (out.some(x => x.key === f.k)) return out;
    out.push({ key: f.k, label: f.l, ...(f.u ? { unit: f.u } : {}), ...(f.min != null ? { min: f.min } : {}), ...(f.opts ? { options: f.opts.map(([v, l]) => ({ value: v, label: l })) } : {}), ...(f.color ? { color: true } : {}), default: T.p[f.k] });
    return out;
  }, []);
}
