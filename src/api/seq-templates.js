// sim.seq.templates / sim.seq.fromTemplate: ready machine cycles (src/simulation/prog-templates.js) built from the
// components picked for their roles, one Undo step (document/prog-tpl.js). The Program dock's From template… does the same.
import { REG, def, fail, idle } from './core.js';
import { applyTemplate } from '../document/prog-tpl.js';
import { TEMPLATES, templateInfo } from '../simulation/prog-templates.js';

const G = (name, meta, fn) => def('seq', name, { modes: ['line'], ...meta }, fn);
// the chart as sim.seq.get gives it (sim.seq.get is B1's; looked up when called, so the order of the imports does not matter)
const getChart = id => { const e = REG.find(x => x.ns === 'seq' && x.name === 'get'); return e ? e.fn(id) : { id }; };

G('templates', {
  summary: 'The sequence templates (Program › Sequences › From template…): ready machine cycles for usual stations. Each has roles (the components it needs: give an item id or a tag for each in sim.seq.fromTemplate) and parameters (seconds) with defaults, and the variables it adds when the program has none of that name.',
  modes: null, params: [], returns: '[{ id, label, summary, roles: [{ key, label, types, kinds? }], params: [{ name, default, unit, desc }], vars: [{ name, type, init, desc }] }]',
  example: "sim.seq.templates().map(t => t.id) // → ['conveyor-stop', 'index-push', 'inspect-reject', 'pick-place', 'cylinder-cycle', 'table-index']",
}, () => TEMPLATES.map(templateInfo));
G('fromTemplate', {
  summary: "Add a sequence made from a template (sim.seq.templates()): roles name the components (item id or tag, checked against the role's types), params override the defaults. The chart's tag is the first free SEQ<n>. A chart that would have an error problem is refused (BAD_ARG with details.problems); warnings (an axis not Triggered...) are returned in problems. One Undo step.",
  params: [
    { name: 'id', type: 'string', required: true, key: true, desc: "Template id: 'conveyor-stop', 'index-push', 'inspect-reject', 'pick-place', 'cylinder-cycle', 'table-index'" },
    { name: 'roles', type: 'object', required: true, desc: "{ <role key>: item id or tag }, e.g. { sensor: 'PE1', conveyor: 'CV1' }" },
    { name: 'params', type: 'object', desc: '{ <param name>: seconds }, e.g. { wait: 3 }' },
  ],
  returns: '{ id, name, tag, enabled, fault, cycle, steps, trans, problems, text, runtime } (as sim.seq.get)',
  example: "const table = sim.line.list({ type: 'rotary' })[0];\nconst seq = sim.seq.fromTemplate('table-index', { table: table.id }, { dwell: 0.5 });   // roles by id or tag: { sensor: 'PE1', conveyor: 'CV1', pusher: 'PU1', table: 'RT1' } for 'index-push'\nseq.problems   // a warning when the table is not in Motion type Triggered",
}, (id, roles, params) => {
  idle('sim.seq.fromTemplate');
  if (!TEMPLATES.some(t => t.id === id)) fail('NOT_FOUND', `sim.seq.fromTemplate: no template ${id}. Templates: ${TEMPLATES.map(t => t.id).join(', ')} (sim.seq.templates())`);
  const r = applyTemplate(id, roles, params || {});
  if (!r.ok) fail(r.code || 'BAD_ARG', `sim.seq.fromTemplate: ${r.msg}`, r.problems ? { problems: r.problems } : undefined);
  return getChart(r.id);
});
