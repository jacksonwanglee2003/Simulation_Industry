// A sequence from a template (Program › Sequences › From template…, sim.seq.fromTemplate): the components picked for the
// template's roles (by id or tag), its parameters, then one Undo step that adds the chart (and the variables it uses
// that the program does not have yet). The chart is checked first: a template that would give a chart with an error
// (a role left on a deleted component…) adds nothing.
import { S } from '../core/state.js';
import { prog, setProg } from './prog-doc.js';
import { locked } from './query.js';
import { chartId, chartProbs, fixProg, progProblems, tagOf } from '../simulation/prog.js';
import { buildTemplate, roleFits, templateById } from '../simulation/prog-templates.js';

const typeWords = { sensor: 'sensor', conveyor: 'conveyor', pusher: 'reject pusher', rotary: 'rotary table', camera: 'camera', linear: 'linear axis', aircyl: 'air cylinder', gripper: 'gripper', cup: 'vacuum cup' };
const words = types => types.map(t => typeWords[t] || t).join(' or ');
// The component a role names: an item id, or a tag (any case)
export function roleItem(ref) {
  if (typeof ref !== 'string' || !ref) return null;
  const items = S.doc.items, p = prog();
  return items.find(i => i.id === ref && !i.spawned) || items.find(i => !i.spawned && (tagOf(p, items, i) || '').toUpperCase() === ref.toUpperCase()) || null;
}
// → { ok: true, id, problems } or { ok: false, code, msg, problems? }
export function applyTemplate(id, roles = {}, params = {}) {
  const t = templateById(id);
  if (!t) return { ok: false, code: 'NOT_FOUND', msg: `no template ${id}` };
  if (locked()) return { ok: false, code: 'RUNNING', msg: 'the simulation is running' };
  const p0 = prog(), items = S.doc.items, R = {};
  for (const k of Object.keys(roles || {})) if (!t.roles.some(r => r.key === k)) return { ok: false, code: 'BAD_ARG', msg: `unknown role ${k}. Roles of ${t.id}: ${t.roles.map(r => r.key).join(', ')}` };
  for (const r of t.roles) {
    const ref = roles && roles[r.key];
    if (ref == null || ref === '') return { ok: false, code: 'BAD_ARG', msg: `role ${r.key} (${r.label}) is required: the id or tag of a ${words(r.types)}` };
    const it = roleItem(ref);
    if (!it) return { ok: false, code: 'NOT_FOUND', msg: `role ${r.key}: no component or tag ${ref}` };
    if (!roleFits(r, it)) return { ok: false, code: 'BAD_ARG', msg: `role ${r.key}: ${it.name} is a ${typeWords[it.type] || it.type}, not a ${words(r.types)}` };
    const tag = tagOf(p0, items, it);
    if (!tag) return { ok: false, code: 'BAD_ARG', msg: `role ${r.key}: ${it.name} has no signals` };
    R[r.key] = { tag, it };
  }
  const P = {};
  for (const [k, v] of Object.entries(params || {})) {
    const d = t.params.find(x => x.name === k);
    if (!d) return { ok: false, code: 'BAD_ARG', msg: `unknown parameter ${k}. Parameters of ${t.id}: ${t.params.map(x => x.name).join(', ') || 'none'}` };
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return { ok: false, code: 'BAD_ARG', msg: `parameter ${k} must be a number of seconds, at least 0` };
    P[k] = v;
  }
  const { chart, vars } = buildTemplate(t, R, P);
  chart.id = chartId();
  const have = new Set(p0.vars.map(v => v.name.toUpperCase()));
  const next = { ...JSON.parse(JSON.stringify(p0)), vars: [...p0.vars.map(v => ({ ...v })), ...vars.filter(v => !have.has(v.name.toUpperCase()))], charts: [...JSON.parse(JSON.stringify(p0.charts)), chart] };
  const fixed = fixProg(JSON.parse(JSON.stringify(next))), nc = fixed.charts.find(c => c.id === chart.id) || fixed.charts[fixed.charts.length - 1];
  const problems = nc ? chartProbs(progProblems(fixed, items, S.doc.logic), nc.id) : [];
  const err = problems.find(x => x.level === 'error');
  if (err) return { ok: false, code: 'BAD_ARG', msg: err.msg, problems };
  if (!nc || !setProg(next)) return { ok: false, code: 'BAD_ARG', msg: 'the program is full (32 sequences at most)' };
  return { ok: true, id: nc.id, problems };
}
