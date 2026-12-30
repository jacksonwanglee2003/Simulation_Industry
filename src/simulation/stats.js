// Production statistics of a run and its event log as CSV, from the World's counters and world.events.
// No DOM, so it runs in Node tests. Units: seconds, products, products per minute.
import { ruleText } from './logic.js';
import { seqState } from './seq.js';
import { lookup, progCtx } from './prog.js';
import { SENSOR_KINDS, sKind } from '../equipment/kinds.js';

const r3 = x => Math.round(x * 1000) / 1000;
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

// Everything the Statistics panel shows: run time, products fed (OK / NG), passed on, removed, unloaded, rejected,
// throughput (products per minute leaving the line at belt ends and table unload stations), sensor counts (each with
// its kind and current value) with the mean interval between detections (the cycle time there), camera inspections, pushers, rules.
export function lineStats(world) {
  const t = world.t, c = world.count || {}, items = world.doc.items, min = t / 60;
  const out = (c.remove || 0) + (c.unload || 0);
  const sensors = items.filter(i => i.type === 'sensor').map(s => {
    const st = world.sens.get(s.id) || { on: false, n: 0, rises: [] }, iv = st.rises.slice(1).map((x, k) => x - st.rises[k]);
    return { id: s.id, name: s.name, kind: sKind(s.p), on: !!st.on, count: st.n, cycle: iv.length ? r3(mean(iv)) : null, value: st.value ?? null };
  });
  const cameras = items.filter(i => i.type === 'camera').map(cm => {
    const st = world.cams.get(cm.id) || { n: 0, full: 0, partial: 0, missed: 0, ok: 0, ng: 0, result: 'none' };
    return { id: cm.id, name: cm.name, trigger: cm.p.trig || 'off', triggers: st.n, full: st.full, partial: st.partial, missed: st.missed, ok: st.ok, ng: st.ng, last: st.n ? st.result : null };
  });
  const rej = world.events.filter(e => e.kind === 'reject');
  const pushers = items.filter(i => i.type === 'pusher').map(p => ({ id: p.id, name: p.name, fired: world.pushN.get(p.id) || 0, rejected: rej.filter(e => e.id === p.id).length }));
  const rules = (world.doc.logic || []).map(r => ({ id: r.id, name: r.name, on: !!r.on, fired: (world.lg && world.lg.fired.get(r.id)) || 0, text: ruleText(r, items) }));
  return {
    time: r3(t), fed: world.spawnN, fedOK: world.spawnN - (world.fedNG || 0), fedNG: world.fedNG || 0,
    inLine: items.filter(i => i.type === 'product' && i.spawned).length,
    transferred: c.transfer || 0, removed: c.remove || 0, unloaded: c.unload || 0, rejected: c.reject || 0,
    rejectedNG: rej.filter(e => (world.qOf(e.product)) === 'NG').length,
    throughput: min > 0 ? r3(out / min) : 0, rejectRate: min > 0 ? r3((c.reject || 0) / min) : 0,
    inspections: cameras.reduce((s, x) => ({ triggers: s.triggers + x.triggers, full: s.full + x.full, partial: s.partial + x.partial, missed: s.missed + x.missed, ok: s.ok + x.ok, ng: s.ng + x.ng }), { triggers: 0, full: 0, partial: 0, missed: 0, ok: 0, ng: 0 }),
    sensors, cameras, pushers, rules, events: world.events.length,
    // the Program's sequences (round 10): only for a line that has one, so the statistics of other lines are as before
    ...(world.doc.prog && world.doc.prog.charts && world.doc.prog.charts.length ? { seq: seqStats(world) } : {}),
  };
}
// One row per sequence: its cycles (count, last / min / avg / max cycle time in s, null before the first) and the
// program's operator state.
export function seqStats(world) {
  const st = seqState(world);
  return st.charts.map(c => ({ id: c.id, name: c.name, tag: c.tag, cycles: c.cycles.n, last: c.cycles.last, min: c.cycles.min, avg: c.cycles.avg, max: c.cycles.max, state: c.skip ? (c.enabled ? 'error' : 'disabled') : c.alarm ? 'alarm' : st.state }));
}

// A sensor's value as text: '123.4 mm', '#aabbcc', '120 mm (8 beams)', '4096 pulses'; '' when it has none.
export function sensorValueText(kind, value, beams) {
  if (value == null || !SENSOR_KINDS[kind] || !SENSOR_KINDS[kind].unit) return '';
  if (kind === 'color') return String(value);
  if (kind === 'encoder') return `${value} pulses`;
  return `${+(+value).toFixed(2)} mm${kind === 'curtain' && beams != null ? ` (${beams} beam${beams === 1 ? '' : 's'})` : ''}`;
}
// One event as the row of the log: { t, kind, item, product, from, to, state, result, detail } with names.
export function eventRow(world, e) {
  const nm = id => id ? (world.names.get(id) || (world.item(id) || {}).name || id) : '';
  const rule = id => (world.doc.logic || []).find(r => r.id === id);
  const chart = id => ((world.doc.prog && world.doc.prog.charts) || []).find(c => c.id === id);
  const chartName = id => { const c = chart(id); return c ? c.name : id || ''; };
  const row = { t: r3(e.t), kind: e.kind, item: '', product: '', from: '', to: '', state: '', result: '', detail: '' };
  if (e.kind === 'transfer') Object.assign(row, { item: nm(e.from), product: nm(e.id), from: nm(e.from), to: nm(e.to) });
  else if (e.kind === 'remove') Object.assign(row, { item: nm(e.from), product: nm(e.id), from: nm(e.from), detail: 'left the line at the belt end' });
  else if (e.kind === 'unload') Object.assign(row, { item: nm(e.from), product: nm(e.id), from: nm(e.from), detail: 'unloaded from the table' });
  else if (e.kind === 'sensor') {
    // a photo eye with an NO output was blocked while it was ON; any other sensor's output was just ON
    const s = world.item(e.id), k = s ? sKind(s.p) : 'retro', blocked = SENSOR_KINDS[k].photo && !(s && s.p.out === 'nc');
    const detail = [e.on ? '' : `${blocked ? 'blocked' : 'ON'} ${r3(e.dur || 0)} s`, sensorValueText(k, e.value, e.beams)].filter(Boolean).join(' · ');
    Object.assign(row, { item: nm(e.id), product: nm(e.product), state: e.on ? 'ON' : 'OFF', detail });
  }
  else if (e.kind === 'inspect') Object.assign(row, { item: nm(e.id), product: e.products.filter(p => p.full && p.focus).map(p => p.name).join(' '), result: e.result,
    detail: e.scan ? e.products.map(p => `line scan: ${p.name} ${p.aspect == null ? 'not scanned whole (on the line at the start, removed or turned back)' : `${p.full ? 'whole' : 'partly'} in the line, ${p.focus ? 'in focus' : 'out of focus'}, ${p.result}, ${p.lines} lines, aspect ${p.aspect}`}`).join('; ')
      : e.products.length ? e.products.map(p => `${p.name} ${p.full ? 'whole' : 'partly'} in view, ${p.focus ? 'in focus' : 'out of focus'}, ${p.result}`).join('; ') : 'nothing in view' });
  else if (e.kind === 'reject') Object.assign(row, { item: nm(e.id), product: nm(e.product), from: nm(e.from), to: e.to ? nm(e.to) : '', detail: e.to ? 'pushed onto ' + nm(e.to) : 'pushed off the line' });
  else if (e.kind === 'rule') { const r = rule(e.id); Object.assign(row, { item: e.name || (r && r.name) || e.id, detail: r ? ruleText(r, world.doc.items) : '' }); }
  // the Program (round 10): sequence steps, cycles, alarms, log lines, operator states, forces, pick and place
  else if (e.kind === 'step') { const s = chart(e.id) && chart(e.id).steps.find(x => x.id === e.step); const n = e.name != null ? e.name : s ? s.name : ''; Object.assign(row, { item: chartName(e.id), detail: `${e.step}${n ? ' ' + n : ''}` }); }
  else if (e.kind === 'cycle') Object.assign(row, { item: chartName(e.id), detail: `cycle ${e.n} · ${(+e.dur).toFixed(3)} s` });
  else if (e.kind === 'alarm') Object.assign(row, { item: chartName(e.id), state: 'ALARM', detail: e.msg || '' });
  else if (e.kind === 'log') Object.assign(row, { item: chartName(e.id), detail: e.msg || '' });
  else if (e.kind === 'prog') Object.assign(row, { item: 'Program', state: String(e.state || '').toUpperCase() });
  else if (e.kind === 'force') Object.assign(row, { item: e.key, detail: e.value == null ? 'force removed' : `forced ${forceText(world, e)}` });
  else if (e.kind === 'pick') Object.assign(row, { item: nm(e.id), product: nm(e.product) });
  else if (e.kind === 'place') Object.assign(row, { item: nm(e.id), product: nm(e.product), to: e.to ? nm(e.to) : '', detail: e.to ? 'placed onto ' + nm(e.to) : 'left in place' });
  return row;
}
// a forced value in words: ON / OFF for a BOOL signal, else the number
function forceText(world, e) {
  const r = lookup(progCtx(world.doc.prog, world.doc.items), null, String(e.key || ''));
  return r && r.type === 'BOOL' ? (e.value ? 'ON' : 'OFF') : String(e.value);
}
export const CSV_HEAD = ['t', 'kind', 'item', 'product', 'from', 'to', 'state', 'result', 'detail'];
const cell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// The whole event log as CSV: a header, then one row per event (time in s).
export function eventsCsv(world) {
  return [CSV_HEAD.join(','), ...world.events.map(e => { const r = eventRow(world, e); return CSV_HEAD.map(k => cell(r[k])).join(','); })].join('\n') + '\n';
}
