// sim.io: the I/O tags of the line (round 10): every signal a program reads or writes, by tag (PE1.ON, CV1.RUN,
// CYL1.EXT, OP.START), with its PLC address, its value now and forcing (commissioning). Tags and addresses are saved
// in the line file (one Undo step each, refused in a run); forces are runtime only (kept across Reset, never saved).
import { S } from '../core/state.js';
import { addrRefusal, assignAddrs, prog, renameTag, setAddr, setAddrStyle } from '../document/prog-doc.js';
import { STYLES, autoTags, ioCsv, lookup, progCtx, progRefs } from '../simulation/prog.js';
import { forceList, forceSet, ioRows, ioValue, pulseOnce } from '../simulation/seq.js';
import { world } from '../viewport/scene.js';
import { def, fail, idle, num, oneOf, shown } from './core.js';
import { need } from './items.js';

const G = (name, meta, fn) => def('io', name, { modes: ['line'], ...meta }, fn);
const up = s => String(s).toUpperCase();
const valueOf = (dtype, x) => x == null || x !== x ? null : dtype === 'BOOL' ? !!x : x;
const rowJSON = r => ({ key: r.key, tag: r.tag, sig: r.sig, item: r.id, name: r.name, type: r.type, kind: r.kind, dir: r.dir, dtype: r.dtype, mode: r.mode, unit: r.unit, desc: r.desc, addr: r.addr, value: valueOf(r.dtype, r.value), forced: r.forced });
const rows = () => ioRows(world, S.doc.items, prog());
function needRow(full, key) {
  if (typeof key !== 'string' || !key.trim()) fail('BAD_ARG', `${full}: give a signal key (string, 'PE1.ON')`);
  const k = up(key.trim()), r = rows().find(x => x.key === k);
  if (!r) {
    const t = k.split('.')[0], all = rows(), same = all.filter(x => up(x.tag) === t);
    fail('NOT_FOUND', same.length ? `${full}: ${t} has no signal ${k.split('.').slice(1).join('.')} (signals: ${same.map(x => x.sig).join(', ')})` : `${full}: no signal ${key}: unknown tag ${t}. sim.io.list() lists the signals of the line.`);
  }
  return r;
}

G('list', {
  summary: "Every signal of the line: of each component with signals (its tag: PE1, CV1, RT1, CYL1...; outputs a program writes, inputs it reads) in the order of the line, then the system signals (OP.*, SYS.*). value: now (BOOL as true / false, numbers, null when not available), with forces; forced: true while forced; addr: its PLC address (null: none).",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.item', type: 'string', desc: 'Only the signals of this component (its id)' }, { name: 'opts.dir', type: 'string', desc: "'in' | 'out'" },
    { name: 'opts.used', type: 'boolean', desc: 'true: only the signals the program names; false: only those it does not' }, { name: 'opts.q', type: 'string', desc: 'Text filter (key, name or description, any case)' }],
  returns: '[{ key, tag, sig, item, name, type, kind, dir, dtype, mode, unit, desc, addr, value, forced }]', example: "sim.io.list({ dir: 'out', used: true }).map(r => r.key)",
}, (o = {}) => {
  const full = 'sim.io.list';
  if (o.item != null) need(full, o.item);
  if (o.dir != null) oneOf(full, 'opts.dir', o.dir, ['in', 'out']);
  const used = o.used == null ? null : progRefs(prog()).keys, q = o.q != null ? String(o.q).toLowerCase() : null;
  return rows().filter(r => (o.item == null || r.id === o.item) && (o.dir == null || r.dir === o.dir) && (used == null || used.has(r.key) === o.used)
    && (q == null || `${r.key} ${r.name} ${r.desc}`.toLowerCase().includes(q))).map(rowJSON);
});
G('get', {
  summary: "One signal by its key (any case: 'pe1.on'), as sim.io.list() gives it.",
  params: [{ name: 'key', type: 'string', required: true, key: true, desc: "Signal key ('PE1.ON', 'OP.START')" }],
  returns: '{ key, tag, sig, item, name, type, kind, dir, dtype, mode, unit, desc, addr, value, forced }', example: "sim.io.get('cv1.run').value",
}, key => rowJSON(needRow('sim.io.get', key)));
G('read', {
  summary: "The value of a name now, as a sequence reads it (forces included): a signal (PE1.ON), a system signal (SYS.T), a variable (nParts), a sequence's step flag or cycle count (SEQ1.S2.X, SEQ1.CYCLES). BOOL as true / false; null when not available.",
  params: [{ name: 'key', type: 'string', required: true, key: true, desc: "A name ('PE1.ON', 'nParts', 'SEQ1.S2.X')" }],
  returns: 'boolean | number | null', example: "sim.run.advance(1); sim.io.read('CV1.RUNNING')",
}, key => {
  const full = 'sim.io.read';
  if (!key.trim()) fail('BAD_ARG', `${full}: give a name ('PE1.ON')`);
  const r = lookup(progCtx(prog(), S.doc.items), null, key.trim());
  if (r.error) fail('NOT_FOUND', `${full}: ${r.error}`);
  if (r.cls === 'step') {
    const st = world.sq && world.sq.c ? world.sq.charts.find(c => c.doc.id === r.chart.id) : null, i = r.chart.steps.findIndex(s => s.id === r.step);
    return r.field === 'X' ? !!(st && st.act[i]) : st ? Math.round(st.stT[i] * 1000) / 1000 : 0;
  }
  return valueOf(r.type, ioValue(world, r.key));
});
G('rename', {
  summary: "Give a component a new tag (PE1 → PE_IN): every reference in the program is rewritten (conditions token by token, so PE10 stays; action signals; addresses), forces follow. Tags are case-insensitive and unique among components, sequences and variables. One Undo step.",
  params: [{ name: 'id', type: 'string', required: true, desc: 'Component id' }, { name: 'tag', type: 'string', required: true, desc: 'New tag (a letter, then letters, digits or _ ; 16 at most)' }],
  returns: '{ tag, renamed }', example: "const cv = sim.line.list({ type: 'conveyor' }).pop(); sim.io.rename(cv.id, 'CV_OUT')",
}, (id, tag) => {
  const full = 'sim.io.rename'; idle(full); const it = need(full, id);
  if (!autoTags(prog(), S.doc.items).has(it.id)) fail('BAD_ARG', `${full}: ${it.name} has no signals, so it has no tag`);
  const r = renameTag(it.id, tag.trim());
  if (!r.ok) fail('BAD_ARG', `${full}: ${r.msg}`);
  return { tag: autoTags(prog(), S.doc.items).get(it.id), renamed: r.renamed };
});
G('setAddr', {
  summary: "The PLC address of a signal, in the address style of the line (sim.io.setStyle): Siemens I0.0 (inputs), Q0.0 (outputs), IW64 / QW64 (analog); Mitsubishi X0 / Y0 (octal), D100 / D200. null clears it. An address already used, of the wrong style or of the wrong direction is BAD_ARG. Addresses are labels: they never change the simulation. One Undo step.",
  params: [{ name: 'key', type: 'string', required: true, key: true, desc: "Signal key ('PE1.ON')" }, { name: 'addr', type: 'string', desc: "The address ('I0.0'), or null to clear it" }],
  returns: 'the signal, as sim.io.get(key)', example: "sim.io.setAddr('CV1.RUN', 'Q0.0')",
}, (key, addr) => {
  const full = 'sim.io.setAddr'; idle(full); const r0 = needRow(full, key);
  if (addr != null) { const why = addrRefusal(prog(), r0.key, addr); if (why) fail('BAD_ARG', `${full}: ${why}`); }
  const r = setAddr(r0.key, addr == null ? null : addr);
  if (!r.ok) fail('BAD_ARG', `${full}: ${r.msg || 'not changed'}`);
  return rowJSON(needRow(full, r0.key));
});
G('setStyle', {
  summary: "The PLC address style: 'siemens' (I0.0, Q0.0, IW64, QW64) or 'mitsubishi' (X0, Y0, D100, D200). Addresses that do not fit the new style are cleared. One Undo step.",
  params: [{ name: 'style', type: 'string', required: true, desc: "'siemens' | 'mitsubishi'" }], returns: '{ style, cleared }', example: "sim.io.setStyle('mitsubishi')",
}, style => {
  const full = 'sim.io.setStyle'; idle(full); oneOf(full, 'style', style, STYLES);
  const r = setAddrStyle(style); if (!r) fail('REFUSED', `${full}: not changed`);
  return { style: prog().addrStyle, cleared: r.cleared };
});
G('assign', {
  summary: "Number the PLC addresses: every signal a PLC would wire (photo eye ON, conveyor RUN, cylinder EXT / AT_EXT...) of the components with a tag, in line order, from 0 per class (digital in / out, analog in / out). opts.all false (default): only the signals the program names. The report counts them against the digital and analog I/O of the line's PLCs (short: the classes that do not fit). One Undo step.",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.style', type: 'string', desc: "'siemens' | 'mitsubishi' (default: the line's)" }, { name: 'opts.all', type: 'boolean', default: false, desc: 'Every wired signal, not only those the program names' }],
  returns: '{ style, di, dq, ai, aq, capacity: { di, dq, ai, aq }, short: [class] }', example: 'sim.io.assign({ all: true })',
}, (o = {}) => {
  const full = 'sim.io.assign'; idle(full); if (o.style != null) oneOf(full, 'opts.style', o.style, STYLES);
  const r = assignAddrs(o.style || null, !!o.all); if (!r) fail('REFUSED', `${full}: not changed`);
  return r;
});
G('force', {
  summary: "Force a signal of a component (commissioning): an input is seen by the sequences with this value (Line Logic rules still react to the sensor itself); an output is written to the equipment with it, whatever the program says, also with no program, while the simulation steps (Play, Step, advance). BOOL: true / false; INT / REAL: a number. Works before, during and after a run; forces stay across Reset and are never saved. System signals can not be forced.",
  params: [{ name: 'key', type: 'string', required: true, key: true, desc: "Signal key ('PE1.ON', 'CYL1.EXT')" }, { name: 'value', type: 'number|boolean', required: true, desc: 'The forced value' }],
  returns: '{ key, value }', example: "sim.io.force('CV1.RUN', false); sim.run.advance(1) // a cylinder: sim.io.force('CYL1.EXT', true)",
}, (key, value) => {
  const full = 'sim.io.force', r = needRow(full, key);
  if (!r.id) fail('BAD_ARG', `${full}: ${r.key} is a system signal: it can not be forced (press the operator buttons: sim.seq.start(), stop(), reset(), next())`);
  if (r.dtype === 'BOOL') { if (typeof value !== 'boolean') fail('BAD_ARG', `${full}: ${r.key} is BOOL: value must be true or false, got ${shown(value)}`); }
  else num(full, `value (${r.key} is ${r.dtype})`, value, { int: r.dtype === 'INT' });
  forceSet(world, r.key, typeof value === 'boolean' ? (value ? 1 : 0) : value);
  return { key: r.key, value };
});
G('unforce', {
  summary: 'Remove the force of a signal: an input reads its sensor again; an output goes back to what the program writes (a level output no program writes is released).',
  params: [{ name: 'key', type: 'string', required: true, key: true, desc: 'Signal key' }], returns: '{ key }', example: "sim.io.unforce('CV1.RUN')",
}, key => { const r = needRow('sim.io.unforce', key); forceSet(world, r.key, null); return { key: r.key }; });
G('unforceAll', {
  summary: 'Remove every force (Clear forces in the I/O Tags tab).', params: [], returns: '{ removed: n }', example: 'sim.io.unforceAll()',
}, () => { const l = forceList(world); for (const f of l) forceSet(world, f.key, null); return { removed: l.length }; });
G('forces', {
  summary: 'The forced signals: key and value (BOOL as true / false).', params: [], returns: '[{ key, value }]', example: 'sim.io.forces()',
}, () => {
  const types = new Map(rows().map(r => [r.key, r.dtype]));
  return forceList(world).map(f => ({ key: f.key, value: valueOf(types.get(f.key) || 'REAL', f.value) }));
});
G('pulse', {
  summary: "Jog a pulse command once (RT1.INDEX, AX1.GO_A, PU1.FIRE, CAM1.TRIG): a rising edge at the next step of the simulation, as a program's P action. Inputs and level outputs are BAD_ARG: use sim.io.force.",
  params: [{ name: 'key', type: 'string', required: true, key: true, desc: "A pulse output ('RT1.INDEX')" }], returns: '{ key }', example: "sim.io.pulse('RT1.INDEX'); sim.run.advance(2)",
}, key => {
  const full = 'sim.io.pulse', r = needRow(full, key);
  if (r.dir !== 'out' || r.mode !== 'pulse') fail('BAD_ARG', `${full}: ${r.key} is ${r.dir === 'in' ? 'an input' : r.mode === 'level' ? 'a level output' : 'a setpoint'}: use sim.io.force`);
  pulseOnce(world, r.key); return { key: r.key };
});
G('exportCsv', {
  summary: 'The tag table as CSV (a PLC symbol table): tag,address,signal,equipment,dir,type,unit,description, one row per signal.',
  params: [], returns: 'string', example: "sim.io.exportCsv().split('\\n')[0] // → 'tag,address,signal,...'",
}, () => ioCsv(S.doc.items, prog()));
