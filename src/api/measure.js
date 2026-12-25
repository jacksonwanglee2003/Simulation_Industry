// sim.measure: the Measure tool (Layout, Assembly, Library). between() and entity() measure features
// directly and change nothing; open/pick/clear/state/close drive the Measure PropertyManager the user sees
// (with its overlay in the 3D view). Features are the refs sim.mates.features() gives, a component's top
// or bottom face, a component's origin or a point.
import { S } from '../core/state.js';
import { item } from '../document/query.js';
import { entityOf } from '../mates/measure.js';
import { between, info } from '../mates/measure-core.js';
import { closeMeasure, measClear, measPick, measRemove, measResult, openMeasure } from '../ui/measure-pm.js';
import { world } from '../viewport/scene.js';
import { bool, clone, def, fail, oneOf } from './core.js';
import { need } from './items.js';

const MODES = ['line', 'assembly', 'library'];
const F = (name, meta, fn) => def('measure', name, { modes: MODES, ...meta }, fn);
const REF = "A feature: a ref from sim.mates.features() (or the whole entry), { item, face: 'top' | 'bottom' }, { item, origin: true } (the component's origin) or { point: [x, y, z] } (mm). origin, wherever it is given, must be true or false; origin: true always measures the component's origin (it wins over face, the entry's own feature or ref) and needs a component, so { point, origin: true } is BAD_ARG";

// A ref as the API takes it, as the feature Measure works on (checked: it must be on the document now).
// origin: wherever it is given (next to item, next to a whole features() entry or a raw ref, next to a point, inside
// { ref }) it must be true or false. origin: true always means the component's origin and wins over face, the entry's
// own feature or ref; it needs a component (item, id or ref.id), so { point, origin: true } is BAD_ARG.
function toFeat(full, r, name) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) fail('BAD_ARG', `${full}: ${name} must be an object. ${REF}.`);
  const hasRef = r.ref != null && typeof r.ref === 'object' && !Array.isArray(r.ref);
  if (r.ref != null && !hasRef) fail('BAD_ARG', `${full}: ${name}.ref is not a feature. ${REF}.`);
  if (hasRef && typeof r.ref.id !== 'string') fail('BAD_ARG', `${full}: ${name}.ref is not a feature. ${REF}.`);
  // the component it names, checked before anything else (an unknown one is NOT_FOUND whatever else is wrong)
  const comp = hasRef ? r.ref.id : r.item != null ? r.item : r.id;
  if (r.item != null) need(full, r.item);
  else if (comp != null) {
    if (typeof comp !== 'string') fail('BAD_ARG', `${full}: ${name} is not a feature. ${REF}.`);
    if (!item(comp)) fail('NOT_FOUND', `${full}: ${name} is on component ${comp}, which is not in the open document`);
  }
  if (r.origin != null) bool(full, `${name}.origin`, r.origin);
  if (hasRef && r.ref.origin != null) bool(full, `${name}.ref.origin`, r.ref.origin);
  const origin = r.origin === true || (hasRef && r.ref.origin === true);
  // a field that would be ignored is refused, so a typo is not measured as something else: face goes with item only,
  // point stands alone (a whole features() entry carries its own point, which is fine: its ref is what is measured)
  if (!origin) {
    const entry = hasRef && r.kind != null && r.entity != null;
    if (r.face != null && r.item == null) fail('BAD_ARG', `${full}: ${name}.face goes with item ({ item, face: 'top' | 'bottom' }); next to ${hasRef ? `${name}.ref` : r.point != null ? `${name}.point` : 'a ref'} it would be ignored. Give one of them.`);
    if (r.point != null && (hasRef || r.id != null || r.item != null) && !entry) fail('BAD_ARG', `${full}: ${name}.point stands alone ({ point: [x, y, z] }); next to ${hasRef ? `${name}.ref` : r.item != null ? `${name}.item` : 'a ref'} it would be ignored. Give one of them.`);
  }
  let f;
  if (origin) {
    if (comp == null) fail('BAD_ARG', `${full}: ${name}.origin true needs a component: give { item, origin: true } (a point is not on a component; leave origin out to measure the point)`);
    f = { id: comp, origin: true };
  } else if (hasRef) f = clone(r.ref);
  else if (r.point != null && r.id == null && r.item == null) {
    if (!Array.isArray(r.point) || r.point.length !== 3 || !r.point.every(x => typeof x === 'number' && Number.isFinite(x))) fail('BAD_ARG', `${full}: ${name}.point must be [x, y, z] in mm`);
    f = { pt: r.point.slice() };
  } else if (r.item != null) {
    if (r.face != null) { oneOf(full, `${name}.face`, r.face, ['top', 'bottom']); f = { id: r.item, auto: r.face === 'top' ? 'up' : 'down' }; }
    else fail('BAD_ARG', `${full}: ${name} names a component; add face: 'top' | 'bottom' or origin: true, or give a ref from sim.mates.features()`);
  } else {
    if (typeof r.id !== 'string') fail('BAD_ARG', `${full}: ${name} is not a feature. ${REF}.`);
    f = clone(r);
    delete f.origin;
    if (!Object.keys(f).some(k => k !== 'id')) fail('BAD_ARG', `${full}: ${name} names component ${r.id} but no feature on it: give a ref from sim.mates.features(), { item, face: 'top' | 'bottom' } or { item, origin: true }`);
  }
  if (!entityOf(world, f)) fail('BAD_ARG', `${full}: ${name} can not be measured (it is not on ${f.id ? item(f.id).name : 'the document'} any more, or the part is still being built). Get it again with sim.mates.features().`);
  return f;
}
const ENTITY = '{ kind: "vertex"|"point"|"origin"|"line"|"circle"|"plane"|"cylinder", point?, length?, start?, end?, dir?, radius?, diameter?, center?, axis?, normal?, area?, surface?, full?, rot? }';

F('between', {
  summary: 'Measure between two features, as the Measure tool does: the minimum distance (distance) with the two points it is measured between (points), the centre distance (center: between centres; circles and cylinders use their axis centre), delta = [dX, dY, dZ] from the centre of a to the centre of b, the normal (perpendicular) distance where the two are parallel or one is a point (normal: parallel faces; a face and a point; a face and an axis parallel to it; two parallel axes; an axis and a point), and the angle between faces, edges and axes (0–90°). Each feature is described too (a, b). Changes nothing.',
  params: [{ name: 'opts', type: 'object', required: true },
    { name: 'opts.a', type: 'object', required: true, desc: REF }, { name: 'opts.b', type: 'object', required: true, desc: 'The second feature (same forms as a)' }],
  returns: '{ distance, points: [[x,y,z], [x,y,z]], center, delta: [dX, dY, dZ], normal?, angle?, a, b } (a and b as sim.measure.entity; mm, degrees)',
  example: "const [top, bot] = [sim.mates.features(p1.id, { normal: [0, 0, 1], limit: 1 })[0], sim.mates.features(p2.id, { normal: [0, 0, -1], limit: 1 })[0]];\nsim.measure.between({ a: top, b: bot }) // → { distance: 40, normal: 40, angle: 0, ... }",
}, o => {
  const full = 'sim.measure.between', A = toFeat(full, o.a, 'opts.a'), B = toFeat(full, o.b, 'opts.b');
  const EA = entityOf(world, A), EB = entityOf(world, B);
  return { ...between(EA, EB), a: info(EA), b: info(EB) };
});

F('entity', {
  summary: 'What one feature is, as the Measure tool shows it for one selection: a vertex, point or origin its position; an edge its length, ends and direction; a circular edge its radius, diameter, centre, axis and length; a planar face its area, normal and centre; a cylindrical face its radius, diameter, axis, length and area. Changes nothing.',
  params: [{ name: 'ref', type: 'object', required: true, desc: REF }],
  returns: ENTITY,
  example: "sim.measure.entity(sim.mates.features(plate.id, { entity: 'cylinder', limit: 1 })[0]).diameter // → 20",
}, r => info(entityOf(world, toFeat('sim.measure.entity', r, 'ref'))));

const stateJSON = () => { const r = measResult(); return r ? { open: true, ...r } : { open: false, selections: [], entities: [] }; };
F('open', {
  summary: 'Open the Measure PropertyManager (Measure on the ribbon). Another PropertyManager (Interference Detection, Component Pattern, Move Component, Exploded View...) closes; a Mate PropertyManager must be closed first (REFUSED).',
  params: [], returns: '{ open, selections, entities, between? } (as sim.measure.state)', example: 'sim.measure.open()',
}, () => { if (!openMeasure()) fail('REFUSED', 'sim.measure.open: a Mate PropertyManager is open. Call sim.mates.cancel() first.'); return stateJSON(); });

F('pick', {
  summary: 'Pick a feature in the open Measure PropertyManager, as a click in the 3D view does: the first and second picks are measured; picking one already picked removes it; a third pick starts a new measurement. The 3D view shows the selections, the measured line and its label.',
  params: [{ name: 'ref', type: 'object', required: true, desc: REF }],
  returns: '{ open, selections, entities, between? }',
  example: "sim.measure.open(); sim.measure.pick(faceA); sim.measure.pick(faceB).between.distance",
}, r => {
  const full = 'sim.measure.pick';
  if (!S.meas) fail('REFUSED', `${full}: Measure is not open. Call sim.measure.open() first.`);
  measPick(toFeat(full, r, 'ref'));
  return stateJSON();
});

F('unpick', {
  summary: 'Take one selection (by its index in selections, 0 or 1) out of the open Measure PropertyManager, as a click on a picked feature does. The document never changes.',
  params: [{ name: 'index', type: 'number', required: true, desc: '0 or 1' }],
  returns: '{ open, selections, entities, between? }', example: 'sim.measure.pick(faceA); sim.measure.pick(faceB); sim.measure.unpick(1) // faceA stays selected',
}, i => {
  const full = 'sim.measure.unpick';
  if (!S.meas) fail('REFUSED', `${full}: Measure is not open. Call sim.measure.open() first.`);
  if (!Number.isInteger(i) || i < 0 || i >= S.meas.sel.length) fail('BAD_ARG', `${full}: index must be 0${S.meas.sel.length > 1 ? ' or 1' : ''} (there ${S.meas.sel.length === 1 ? 'is 1 selection' : `are ${S.meas.sel.length} selections`})`);
  measRemove(i); return stateJSON();
});

F('clear', {
  summary: 'Clear Selections in the open Measure PropertyManager.',
  params: [], returns: '{ open, selections, entities }', example: 'sim.measure.open(); sim.measure.pick(faceA); sim.measure.clear().selections // → [] (Measure must be open: clear() is REFUSED when it is closed)',
}, () => { if (!S.meas) fail('REFUSED', 'sim.measure.clear: Measure is not open. Call sim.measure.open() first.'); measClear(); return stateJSON(); });

F('state', {
  summary: 'What the Measure PropertyManager shows now: whether it is open, the selections (their labels), each one described (entities, as sim.measure.entity) and, for two, what lies between them (between, as sim.measure.between). Follows parts that moved (a run, Undo).',
  modes: null,
  params: [], returns: '{ open, selections: string[], entities: [entity], between? }', example: 'sim.measure.state().between',
}, () => stateJSON());

F('close', {
  summary: 'Close the Measure PropertyManager (✓ Close, or Esc). The document never changed.',
  modes: null,
  params: [], returns: 'boolean: whether it was open', example: 'sim.measure.close()',
}, () => closeMeasure());

