// Sequence templates (Program › Sequences › From template…, sim.seq.templates / fromTemplate): ready machine cycles
// for the usual stations, built from the tags of the components picked for their roles. Pure: no DOM, no THREE.
// A template: { id, label, summary, roles: [{ key, label, types, kinds? }], params: [{ name, default, desc, unit }],
//   vars?: [{ name, type, init, desc }] (variables it uses, added when the program has none of that name),
//   build(R, P) → chart JSON in the doc.prog format (§2.1 of the round 10 spec, without id / tag: the program gives them) }
// R: { <role key>: { tag, it } } (it: the component, for its valve type), P: { <param name>: number }.

const N = sig => ({ q: 'N', sig }), Pq = sig => ({ q: 'P', sig }), Sq = sig => ({ q: 'S', sig }), Rq = sig => ({ q: 'R', sig });
const step = (id, name, actions = [], o = {}) => ({ id, name, init: id === 'S0', timeout: o.timeout || 0, actions });
const tr = (id, from, to, cond, delay = 0) => ({ id, from: [from], to: [to], cond, delay });
// a cylinder or gripper with a double solenoid valve (5/2 bistable) keeps its position: each coil acts on its rising edge,
// so the step that moves it holds that coil (N) and the other coil moves it back
const bi = it => !!(it && it.p && it.p.valve === 'bi');

export const TEMPLATES = [
  {
    id: 'conveyor-stop', label: 'Stop a conveyor at a sensor',
    summary: 'The conveyor runs until the sensor sees a part, stops for the wait time, then runs again until the part has left the sensor.',
    roles: [{ key: 'sensor', label: 'Sensor', types: ['sensor'] }, { key: 'conveyor', label: 'Conveyor', types: ['conveyor'] }],
    params: [{ name: 'wait', default: 2, unit: 's', desc: 'How long the conveyor stays stopped' }],
    build: ({ sensor: s, conveyor: c }, { wait }) => ({
      name: `Stop ${c.tag} at ${s.tag}`, cycle: 'S0',
      steps: [step('S0', 'Conveyor runs, wait for a part', [N(`${c.tag}.RUN`)]), step('S1', `Conveyor stopped for ${wait} s`), step('S2', 'Conveyor runs until the part has left the sensor', [N(`${c.tag}.RUN`)])],
      trans: [tr('T0', 'S0', 'S1', `${s.tag}.ON`), tr('T1', 'S1', 'S2', 'TRUE', wait), tr('T2', 'S2', 'S0', `NOT ${s.tag}.ON`)],
    }),
  },
  {
    id: 'index-push', label: 'Push onto a rotary table and index',
    summary: 'The conveyor runs until the sensor sees a part, stops; the pusher pushes the part onto the table and retracts; the table indexes one station; then the conveyor runs again. The table needs Motion type Triggered.',
    roles: [{ key: 'sensor', label: 'Sensor', types: ['sensor'] }, { key: 'conveyor', label: 'Conveyor', types: ['conveyor'] }, { key: 'pusher', label: 'Pusher', types: ['pusher'] }, { key: 'table', label: 'Rotary table', types: ['rotary'] }],
    params: [{ name: 'timeout', default: 3, unit: 's', desc: 'Watchdog of the push and retract steps' }],
    vars: [{ name: 'nParts', type: 'INT', init: 0, desc: 'parts moved onto the table' }],
    build: ({ sensor: s, conveyor: c, pusher: p, table: t }, { timeout }) => ({
      name: 'Infeed to table', cycle: 'S0',
      steps: [
        step('S0', 'Conveyor runs, wait for a part', [N(`${c.tag}.RUN`)]),
        step('S1', 'Push the part onto the table', [N(`${p.tag}.EXT`), { q: 'INC', sig: 'nParts' }], { timeout }),
        step('S2', 'Retract', [], { timeout }),
        step('S3', 'Index the table', [Pq(`${t.tag}.INDEX`)], { timeout: Math.max(5, timeout) }),
      ],
      trans: [tr('T0', 'S0', 'S1', `${s.tag}.ON`), tr('T1', 'S1', 'S2', `${p.tag}.AT_EXT`), tr('T2', 'S2', 'S3', `${p.tag}.AT_RET`), tr('T3', 'S3', 'S0', `${t.tag}.INPOS`, 0.1)],
    }),
  },
  {
    id: 'inspect-reject', label: 'Inspect and reject NG',
    summary: 'When the sensor sees a part the camera inspects it; an NG part (or no result: the camera saw no whole product) is pushed out (pusher out, then back), an OK part goes on (alternative branch). Then it waits until the part has left the sensor. The camera Trigger must not be Off.',
    roles: [{ key: 'sensor', label: 'Sensor', types: ['sensor'] }, { key: 'camera', label: 'Camera', types: ['camera'] }, { key: 'pusher', label: 'Pusher', types: ['pusher'] }],
    params: [{ name: 'timeout', default: 3, unit: 's', desc: 'Watchdog of the inspect, push and retract steps' }],
    build: ({ sensor: s, camera: c, pusher: p }, { timeout }) => ({
      name: `Inspect at ${c.tag}, reject NG`, cycle: 'S0',
      steps: [
        step('S0', 'Wait for a part'),
        step('S1', 'Inspect', [Pq(`${c.tag}.TRIG`)], { timeout }),
        step('S2', 'Push the NG part out', [N(`${p.tag}.EXT`)], { timeout }),
        step('S3', 'Retract', [], { timeout }),
        step('S4', 'Wait until the part has left the sensor'),
      ],
      trans: [
        tr('T0', 'S0', 'S1', `${s.tag}.ON`),
        tr('T1', 'S1', 'S2', `${c.tag}.DONE AND NOT ${c.tag}.OK`), // NG, or no result (no whole product in view): reject, as a real station does
        tr('T2', 'S1', 'S4', `${c.tag}.DONE AND ${c.tag}.OK`),
        tr('T3', 'S2', 'S3', `${p.tag}.AT_EXT`),
        tr('T4', 'S3', 'S4', `${p.tag}.AT_RET`),
        tr('T5', 'S4', 'S0', `NOT ${s.tag}.ON`),
      ],
    }),
  },
  {
    id: 'pick-place', label: 'Pick and place',
    summary: 'A part at the sensor: the cylinder goes down, the gripper closes (or the cup sucks), waits until it holds the part, goes up, the axis moves to B, down, releases, up, and the axis goes back to A. The axis needs Motion type Triggered; mount the cylinder on its carriage and the gripper or cup on the cylinder rod.',
    roles: [{ key: 'sensor', label: 'Part present sensor', types: ['sensor'] }, { key: 'axis', label: 'Linear axis', types: ['linear'] }, { key: 'cylinder', label: 'Air cylinder (up / down)', types: ['aircyl'] }, { key: 'tool', label: 'Gripper or vacuum cup', types: ['gripper', 'cup'] }],
    params: [{ name: 'timeout', default: 3, unit: 's', desc: 'Watchdog of each step' }],
    build: ({ sensor: s, axis: a, cylinder: c, tool: g }, { timeout }) => {
      const cb = bi(c.it), cup = g.it && g.it.type === 'cup', gb = !cup && bi(g.it);
      const down = [N(`${c.tag}.EXT`)], stay = cb ? [] : [N(`${c.tag}.EXT`)], up = cb ? [N(`${c.tag}.RET`)] : [];
      const grip = cup ? [Sq(`${g.tag}.VAC`)] : gb ? [N(`${g.tag}.CLOSE`)] : [Sq(`${g.tag}.CLOSE`)];
      const rel = cup ? [Rq(`${g.tag}.VAC`)] : gb ? [N(`${g.tag}.OPEN`)] : [Rq(`${g.tag}.CLOSE`)];
      return {
        name: `Pick and place ${a.tag}`, cycle: 'S0',
        steps: [
          step('S0', 'Wait for a part'),
          step('S1', 'Down to the part', down, { timeout }),
          step('S2', cup ? 'Vacuum on' : 'Close the gripper', [...grip, ...stay], { timeout }),
          step('S3', 'Up with the part', up, { timeout }),
          step('S4', 'Move to B', [Pq(`${a.tag}.GO_B`)], { timeout: Math.max(5, timeout) }),
          step('S5', 'Down to place', down, { timeout }),
          step('S6', cup ? 'Vacuum off' : 'Open the gripper', [...rel, ...stay], { timeout }),
          step('S7', 'Up', up, { timeout }),
          step('S8', 'Back to A', [Pq(`${a.tag}.GO_A`)], { timeout: Math.max(5, timeout) }),
        ],
        trans: [
          tr('T0', 'S0', 'S1', `${s.tag}.ON AND ${a.tag}.AT_A`),
          tr('T1', 'S1', 'S2', `${c.tag}.AT_EXT`),
          tr('T2', 'S2', 'S3', `${g.tag}.HOLD`),
          tr('T3', 'S3', 'S4', `${c.tag}.AT_RET`),
          tr('T4', 'S4', 'S5', `${a.tag}.AT_B`, 0.05),
          tr('T5', 'S5', 'S6', `${c.tag}.AT_EXT`),
          tr('T6', 'S6', 'S7', cup ? `NOT ${g.tag}.HOLD` : `${g.tag}.OPENED`),
          tr('T7', 'S7', 'S8', `${c.tag}.AT_RET`),
          tr('T8', 'S8', 'S0', `${a.tag}.AT_A`, 0.05),
        ],
      };
    },
  },
  {
    id: 'cylinder-cycle', label: 'Cylinder in and out',
    summary: 'Extend, wait until the rod is out, dwell; retract, wait until it is in, dwell; again.',
    roles: [{ key: 'cylinder', label: 'Air cylinder', types: ['aircyl'] }],
    params: [{ name: 'dwell', default: 0.5, unit: 's', desc: 'Dwell at each end' }],
    build: ({ cylinder: c }, { dwell }) => {
      const b = bi(c.it);
      return {
        name: `${c.tag} in and out`, cycle: 'S0',
        steps: [
          step('S0', 'Extend', [N(`${c.tag}.EXT`)], { timeout: 5 }),
          step('S1', 'Dwell extended', b ? [] : [N(`${c.tag}.EXT`)]),
          step('S2', 'Retract', b ? [N(`${c.tag}.RET`)] : [], { timeout: 5 }),
          step('S3', 'Dwell retracted'),
        ],
        trans: [tr('T0', 'S0', 'S1', `${c.tag}.AT_EXT`), tr('T1', 'S1', 'S2', 'TRUE', dwell), tr('T2', 'S2', 'S3', `${c.tag}.AT_RET`), tr('T3', 'S3', 'S0', 'TRUE', dwell)],
      };
    },
  },
  {
    id: 'table-index', label: 'Index a rotary table',
    summary: 'Index one station, wait until the table is in position, dwell, again. The table needs Motion type Triggered.',
    roles: [{ key: 'table', label: 'Rotary table', types: ['rotary'] }],
    params: [{ name: 'dwell', default: 1, unit: 's', desc: 'Dwell at each station' }],
    build: ({ table: t }, { dwell }) => ({
      name: `Index ${t.tag}`, cycle: 'S0',
      steps: [step('S0', 'Index', [Pq(`${t.tag}.INDEX`)], { timeout: 5 }), step('S1', 'Dwell at the station')],
      trans: [tr('T0', 'S0', 'S1', `${t.tag}.INPOS`, 0.1), tr('T1', 'S1', 'S0', 'TRUE', dwell)],
    }),
  },
];
export const templateById = id => TEMPLATES.find(t => t.id === id) || null;
// The components that fit a role: not spawned products, of one of its types (and kinds, for sensors)
export const roleFits = (role, it) => !!it && !it.spawned && role.types.includes(it.type) && (!role.kinds || role.kinds.includes(it.p && it.p.kind));
export const roleCandidates = (role, items) => items.filter(it => roleFits(role, it));
// The template as plain JSON (sim.seq.templates): no build function
export const templateInfo = t => ({ id: t.id, label: t.label, summary: t.summary, roles: t.roles.map(r => ({ key: r.key, label: r.label, types: [...r.types], ...(r.kinds ? { kinds: [...r.kinds] } : {}) })), params: t.params.map(p => ({ name: p.name, default: p.default, unit: p.unit, desc: p.desc })), vars: (t.vars || []).map(v => ({ ...v })) });
// The chart (and the variables to add) of a template: R as built from roles, P completed with the defaults.
export function buildTemplate(t, R, P = {}) {
  const prm = {}; for (const p of t.params) prm[p.name] = P[p.name] != null ? +P[p.name] : p.default;
  return { chart: { on: true, fault: 'stop', ...t.build(R, prm) }, vars: (t.vars || []).map(v => ({ ...v })) };
}
