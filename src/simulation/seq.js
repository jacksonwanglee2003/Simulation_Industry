// The run of a line's Program (round 10, §5 of the spec): its Sequences scanned once per simulation step, after the
// Line Logic rules, like a PLC scan. Pure (no THREE, no DOM): equipment is read and written through mech-io.js.
//
// World hooks (world.js): seqReset(w) in resetSim, seqLive(w) in the step's live condition, seqStep(w, dt) right
// after logicStep. Runtime state: w.sq (null until the first scan or an operator command), w.outImg (key → the last
// value written to each output), w.forces (key → value, kept across Reset, never saved).
//
// One scan (seqStep): 1 operator commands; 2 for each running chart: step timers, transitions (list order is the
// priority; one evolution per chart per scan), watchdogs; 3 the actions of the active steps; 4 outputs (owned ones
// written on the first RUN scan and on every change; forced ones on change in every mode); 5 edge memory for RE / FE,
// one-scan pulses cleared; 6 a Stop / Reset pressed in RUN takes effect (halt), after this last scan in which the
// program saw OP.STOP / OP.RESET. Evaluation allocates nothing: closures and typed arrays are built once per run.
import { readSig, sigDef, writeSig } from './mech-io.js';
import { EMPTY, lookup, progCtx, progProblems, tagTable } from './prog.js';
import { compile, parse, typeOf } from './prog-expr.js';

// live: a program with sequences, a force, a jog to do, or a force just removed (its output is released at the next scan)
export const seqLive = w => !!(w.doc.prog && w.doc.prog.charts && w.doc.prog.charts.length) || (!!w.forces && w.forces.size > 0) || !!(w.sq && (w.sq.jog.length || (w.sq.forceLast && w.sq.forceLast.size)));
const hasCharts = w => !!(w.doc && w.doc.prog && w.doc.prog.charts && w.doc.prog.charts.length);
export function seqReset(w) { w.sq = null; w.outImg = new Map(); if (!w.forces) w.forces = new Map(); }
const r3 = x => Math.round(x * 1000) / 1000;
const up = s => String(s).toUpperCase();

// The operator part of the state: exists before the program is compiled (a command given before the run).
function blank(w) {
  const p = (w.doc && w.doc.prog) || EMPTY;
  return { c: false, mode: p.auto === false ? 'idle' : 'run', init: false, stepMode: false, next: false, halt: null, cmd: [], jog: [],
    opStart: 0, opStop: 0, opReset: 0, opNext: 0, first: 0, dt: 1 / 60, t0: 0, charts: [], slots: [], edges: [], logged: false };
}
const sqOf = w => w.sq || (w.sq = blank(w));

// ---- compile (the first scan of a run; edits are locked during a run, so it stays valid)
function build(w) {
  const sq = sqOf(w), prog = w.doc.prog || EMPTY, items = w.doc.items, ctx = progCtx(prog, items);
  const probs = progProblems(prog, items, w.doc.logic);
  sq.ctx = ctx; sq.c = true;
  const slotOf = new Map(), slots = [];
  const slot = (key, o) => { if (slotOf.has(key)) return slotOf.get(key); const i = slots.length; slots.push({ key, ...o }); slotOf.set(key, i); return i; };
  // every variable is a slot (its value), in the order of the program
  for (const v of prog.vars) slot(up(v.name), { kind: 'var', dtype: v.type, init: v.type === 'BOOL' ? (v.init ? 1 : 0) : +v.init || 0 });
  const charts = prog.charts.map(c => ({ doc: c, id: c.id, skip: !c.on || probs.some(p => p.chart === c.id && p.level === 'error'), bad: probs.some(p => p.chart === c.id && p.level === 'error') }));
  // the owned outputs: written by an action of a chart that runs. Setpoints get their slots first, so step 4 writes
  // them before the level and pulse outputs of the same scan: SET RT1.STATION_SP := 2 with P RT1.GOTO (AX1.TARGET with
  // GO, CV1.SPEED with RUN) moves to the new setpoint, whatever order the actions were written in.
  for (const sp of [true, false]) for (const C of charts) if (!C.skip) for (const s of C.doc.steps) for (const a of s.actions) {
    if (!a.sig) continue;
    const r = lookup(ctx, C.doc, a.sig);
    if (r.cls === 'sig' && r.def.dir === 'out' && (r.def.mode === 'setpoint') === sp) slot(r.key, { kind: 'out', it: r.it, sig: r.def.sig, dtype: r.def.type, mode: r.def.mode });
  }
  const n = slots.length;
  sq.slots = slots; sq.slotOf = slotOf;
  sq.latch = new Uint8Array(n); sq.coil = new Uint16Array(n); sq.pulse = new Uint8Array(n); sq.val = new Float64Array(n); sq.last = new Float64Array(n).fill(NaN);
  slots.forEach((s, i) => { if (s.kind === 'var') { sq.val[i] = s.init; if (s.dtype === 'BOOL') sq.latch[i] = s.init; } else if (s.mode === 'setpoint') sq.val[i] = NaN; });
  sq.isOut = Uint8Array.from(slots, s => s.kind === 'out' ? 1 : 0);
  sq.isBool = Uint8Array.from(slots, s => s.dtype === 'BOOL' ? 1 : 0);
  sq.isPulse = Uint8Array.from(slots, s => s.mode === 'pulse' ? 1 : 0);
  sq.isInt = Uint8Array.from(slots, s => s.dtype === 'INT' ? 1 : 0);
  sq.keys = slots.map(s => s.key);
  sq.forceRes = new Map(); sq.forceLast = new Map();
  // readers of names: forces first (inputs and outputs), then the program's own image, then the equipment
  const F = w.forces, img = sq.last, val = sq.val;
  const reader = (r, C) => {
    if (r.cls === 'var') { const i = slotOf.get(r.key); return () => val[i]; }
    if (r.cls === 'sys') {
      switch (r.key) {
        case 'OP.START': return () => sq.opStart; case 'OP.STOP': return () => sq.opStop; case 'OP.RESET': return () => sq.opReset; case 'OP.NEXT': return () => sq.opNext;
        case 'OP.RUN': return () => (sq.mode === 'run' ? 1 : 0); case 'OP.FAULT': return () => (sq.mode === 'fault' ? 1 : 0); case 'OP.STEPMODE': return () => (sq.stepMode ? 1 : 0);
        case 'SYS.FIRST': return () => sq.first; case 'SYS.T': return ww => ww.t; case 'SYS.SCAN': return () => sq.dt;
        case 'SYS.CLK1': return ww => (ww.t - Math.floor(ww.t) < 0.5 ? 1 : 0);
        default: return () => 0;
      }
    }
    if (r.cls === 'step') {
      const T = charts.find(x => x.doc === r.chart) || C, si = T.doc.steps.findIndex(s => s.id === r.step);
      return r.field === 'X' ? () => (T.act ? T.act[si] : 0) : () => (T.stT ? T.stT[si] : 0);
    }
    if (r.cls === 'chart') { const T = charts.find(x => x.doc === r.chart); return r.field === 'CYCLES' ? () => T.cyc.n : () => T.cyc.last; }
    const key = r.key, it = r.it, sig = r.def.sig;
    if (r.def.dir === 'out' && slotOf.has(key)) { const i = slotOf.get(key); return ww => (F.size && F.has(key) ? F.get(key) : img[i] === img[i] ? img[i] : readSig(ww, it, sig)); }
    return ww => (F.size && F.has(key) ? F.get(key) : readSig(ww, it, sig));
  };
  const edges = new Map();
  for (const C of charts) {
    const c = C.doc, ns = c.steps.length, nt = c.trans.length, idx = new Map(c.steps.map((s, i) => [s.id, i]));
    C.act = new Uint8Array(ns); C.ent = new Uint8Array(ns); C.stT = new Float64Array(ns); C.stS = new Float64Array(ns); C.stC = new Float64Array(ns); C.alarmed = new Uint8Array(ns); C.claim = new Uint8Array(ns);
    C.tAcc = new Float64Array(nt); C.tv = new Uint8Array(nt); C.fire = new Uint8Array(nt);
    C.cyc = { n: 0, last: 0, min: Infinity, max: 0, sum: 0, start: 0 }; C.alarm = null;
    C.cycleIdx = c.cycle && idx.has(c.cycle) ? idx.get(c.cycle) : -1;
    if (C.skip) continue;
    const res = name => { const r = lookup(ctx, c, name); return r.error ? r : { type: r.type, read: reader(r, C) }; };
    const expr = src => { const a = parse(src); typeOf(a, res); return compile(a, res, edges); };
    C.from = c.trans.map(t => Int32Array.from(t.from.map(s => idx.get(s))));
    C.to = c.trans.map(t => Int32Array.from(t.to.map(s => idx.get(s))));
    C.toCycle = Uint8Array.from(c.trans, t => (C.cycleIdx >= 0 && t.to.includes(c.cycle) ? 1 : 0));
    C.delay = Float64Array.from(c.trans, t => t.delay);
    C.cond = c.trans.map(t => expr(t.cond));
    C.timeout = Float64Array.from(c.steps, s => s.timeout);
    C.init = Uint8Array.from(c.steps, s => (s.init ? 1 : 0));
    // compiled actions per step: { q, i (slot), t, fn, text, setInt }
    C.acts = c.steps.map(s => s.actions.map(a => {
      if (a.q === 'LOG' || a.q === 'ALARM') return { q: a.q, i: -1, t: 0, fn: null, text: a.text };
      const r = lookup(ctx, c, a.sig), i = slotOf.has(r.key) ? slotOf.get(r.key) : -1;
      return { q: a.q, i, t: +a.t || 0, fn: a.q === 'SET' ? expr(a.expr) : null, text: '' };
    }));
  }
  sq.edges = [...edges.values()];
  sq.charts = charts;
}

// ---- operator commands
// id null: every event has an id (sim.run.events). A line with no sequence (only forces or a jog) logs no operator state.
function emitProg(w, state) { if (hasCharts(w)) w.emit({ t: w.t, kind: 'prog', id: null, state }); }
function release(w, sq) {
  for (let i = 0; i < sq.slots.length; i++) {
    const s = sq.slots[i];
    if (s.kind === 'out') { if (sq.last[i] === sq.last[i] && !(w.forces.size && w.forces.has(s.key))) writeSig(w, s.it, s.sig, null); sq.last[i] = NaN; w.outImg.delete(s.key); }
  }
}
function toIdle(w, sq) {
  for (const C of sq.charts) if (C.act) { C.act.fill(0); C.ent.fill(0); C.stT.fill(0); C.stS.fill(0); C.stC.fill(0); C.alarmed.fill(0); C.tAcc.fill(0); C.alarm = null; }
  if (sq.c) {
    sq.latch.fill(0); sq.coil.fill(0); sq.pulse.fill(0);
    sq.slots.forEach((s, i) => { sq.val[i] = s.kind === 'var' ? s.init : s.mode === 'setpoint' ? NaN : 0; if (s.kind === 'var' && s.dtype === 'BOOL') sq.latch[i] = s.init; });
    release(w, sq);
  }
  sq.mode = 'idle'; sq.init = false; sq.next = false;
}
// What Stop and Reset do, once the program has had its last scan with OP.STOP / OP.RESET TRUE (or at once when it
// was never scanned). Kept in this one place: another Stop (conveyors off, or every output off) is one branch here.
function halt(w, sq, how) {
  sq.halt = null;
  if (how === 'stop') { if (sq.mode === 'run') { sq.mode = 'stop'; emitProg(w, 'stop'); } } // freeze: steps and timers stop, every output holds (a FAULT raised in the last scan stays)
  else { const was = sq.mode; toIdle(w, sq); if (was !== 'idle') emitProg(w, 'idle'); }
}
function apply(w, sq, cmd) {
  const was = sq.mode;
  switch (cmd) {
    case 'start':
      sq.opStart = 1; // in RUN too (a panel pushbutton): a step can wait for OP.START
      if (sq.halt === 'stop') { sq.halt = null; sq.opStop = 0; } // Stop then Start before the next scan: it keeps running, as if Stop was not pressed
      else if (sq.halt) halt(w, sq, sq.halt); // Reset then Start: from IDLE
      if (sq.mode === 'run') break;
      if (sq.mode === 'fault') for (const C of sq.charts) C.alarm = null;
      sq.mode = 'run';
      if (sq.init) emitProg(w, 'run'); // resume; from IDLE the initial situation says it at its scan
      break;
    // Stop / Reset in RUN: the next scan is the last, with OP.STOP / OP.RESET TRUE (a cycle-stop branch can react), then halt()
    case 'stop': sq.opStop = 1; if (was === 'run' && sq.halt !== 'reset') { if (sq.init) sq.halt = 'stop'; else halt(w, sq, 'stop'); } break;
    case 'reset': sq.opReset = 1; if (was === 'run' && sq.init) sq.halt = 'reset'; else halt(w, sq, 'reset'); break;
    case 'next': sq.opNext = 1; if (sq.stepMode) sq.next = true; break;
    case 'ack': for (const C of sq.charts) C.alarm = null; break;
    case 'stepOn': sq.stepMode = true; break;
    case 'stepOff': sq.stepMode = false; sq.next = false; break;
    default: break;
  }
}
export const SEQ_CMDS = ['start', 'stop', 'reset', 'next', 'ack', 'stepOn', 'stepOff'];
// An operator command. now: apply it at once (the world is not stepping: before the run, or paused); else it is
// queued for the next scan. Its OP.* signal is TRUE for the next scan either way. A Stop / Reset of a paused run does
// its last scan at once, with no time passing (dt 0), so the state reads STOP / IDLE straight away.
export function seqCmd(w, cmd, now = w.t === 0) {
  if (!SEQ_CMDS.includes(cmd)) return false;
  const sq = sqOf(w);
  if (!now) { sq.cmd.push(cmd); return true; }
  if (sq.cmd.length) { for (let k = 0; k < sq.cmd.length; k++) apply(w, sq, sq.cmd[k]); sq.cmd.length = 0; } // older ones first
  apply(w, sq, cmd);
  if (sq.halt) { if (sq.c && seqLive(w)) seqStep(w, 0); else halt(w, sq, sq.halt); }
  return true;
}

// ---- alarms and cycles
function alarm(w, sq, C, si, msg) {
  const step = si >= 0 ? C.doc.steps[si].id : null;
  C.alarm = { step, msg, t: r3(w.t) };
  w.emit({ t: w.t, kind: 'alarm', id: C.id, step, msg });
  if (C.doc.fault === 'stop' && sq.mode === 'run') { sq.mode = 'fault'; emitProg(w, 'fault'); }
}
function enter(w, C, si) {
  C.act[si] = 1; C.ent[si] = 1; C.stT[si] = 0; C.stS[si] = 0; C.stC[si] = 0; C.alarmed[si] = 0;
  const s = C.doc.steps[si];
  w.emit({ t: w.t, kind: 'step', id: C.id, step: s.id, name: s.name });
}

// ---- one scan
export function seqStep(w, dt) {
  if (!seqLive(w)) return; // no program, no force, no jog: nothing to scan (a line without a program runs as before)
  const sq = sqOf(w);
  if (!sq.c) build(w);
  if (dt > 0) sq.dt = dt; // dt 0: the last scan of a Stop / Reset given while paused
  // 1. operator commands queued since the last scan
  if (sq.cmd.length) { for (let k = 0; k < sq.cmd.length; k++) apply(w, sq, sq.cmd[k]); sq.cmd.length = 0; }
  if (!sq.logged) {
    sq.logged = true;
    for (const C of sq.charts) if (C.bad && C.doc.on) w.emit({ t: w.t, kind: 'alarm', id: C.id, step: null, msg: `Sequence ${C.doc.name} has errors and does not run` });
  }
  const running = sq.mode === 'run', charts = sq.charts;
  let firstScan = false;
  // 2. evolution
  if (running && !sq.init && charts.length) {
    // the initial situation (§5.4)
    sq.init = true; firstScan = true; sq.first = 1; sq.t0 = w.t;
    sq.latch.fill(0); sq.pulse.fill(0);
    for (let i = 0; i < sq.slots.length; i++) { const s = sq.slots[i]; if (s.kind === 'var') { sq.val[i] = s.init; if (s.dtype === 'BOOL') sq.latch[i] = s.init; } }
    emitProg(w, 'run');
    for (let ci = 0; ci < charts.length; ci++) {
      const C = charts[ci]; if (C.skip) continue;
      C.act.fill(0); C.alarmed.fill(0); C.tAcc.fill(0); C.alarm = null; C.cyc.start = w.t;
      for (let si = 0; si < C.init.length; si++) if (C.init[si]) enter(w, C, si);
    }
  } else if (running) {
    let fired = false;
    const hold = sq.stepMode && !sq.next;
    for (let ci = 0; ci < charts.length; ci++) {
      const C = charts[ci]; if (C.skip) continue;
      const act = C.act, ent = C.ent, stT = C.stT, stS = C.stS, stC = C.stC, ns = act.length, nt = C.cond.length;
      // step time: a compensated (Kahan) sum of the scan times, read to the nanosecond, so S1.T >= 0.5s fires after
      // exactly 30 scans of 1/60 s (a plain sum gives 0.49999…, one scan late), as DELAY and TIMEOUT do
      for (let si = 0; si < ns; si++) if (act[si] && !ent[si]) { const y = dt - stC[si], t = stS[si] + y; stC[si] = (t - stS[si]) - y; stS[si] = t; stT[si] = Math.round(t * 1e9) / 1e9; }
      C.claim.fill(0); C.fire.fill(0);
      let any = false;
      for (let ti = 0; ti < nt; ti++) {
        const fr = C.from[ti]; let en = fr.length > 0;
        for (let k = 0; k < fr.length && en; k++) if (!act[fr[k]] || C.claim[fr[k]]) en = false;
        if (!en) { C.tAcc[ti] = 0; continue; }
        const c = C.cond[ti](w) ? 1 : 0; C.tv[ti] = c;
        let f;
        if (C.delay[ti] > 0) { C.tAcc[ti] = c ? C.tAcc[ti] + dt : 0; f = C.tAcc[ti] >= C.delay[ti] - 1e-9; }
        else f = c === 1;
        if (f && !hold) { C.fire[ti] = 1; any = true; for (let k = 0; k < fr.length; k++) C.claim[fr[k]] = 1; }
      }
      if (any) {
        fired = true;
        for (let ti = 0; ti < nt; ti++) if (C.fire[ti]) { const fr = C.from[ti]; for (let k = 0; k < fr.length; k++) act[fr[k]] = 0; C.tAcc[ti] = 0; }
        for (let ti = 0; ti < nt; ti++) if (C.fire[ti]) {
          const to = C.to[ti]; for (let k = 0; k < to.length; k++) enter(w, C, to[k]);
          if (C.toCycle[ti]) {
            const y = C.cyc, dur = w.t - y.start; y.n++; y.last = dur; y.sum += dur; if (dur < y.min) y.min = dur; if (dur > y.max) y.max = dur; y.start = w.t;
            w.emit({ t: w.t, kind: 'cycle', id: C.id, n: y.n, dur: r3(dur) });
          }
        }
      }
      // watchdogs; none in step mode (the operator commissions the cycle, it waits for Next; S.T still counts)
      if (!sq.stepMode) for (let si = 0; si < ns; si++) if (act[si] && C.timeout[si] > 0 && stT[si] >= C.timeout[si] - 1e-9 && !C.alarmed[si]) {
        C.alarmed[si] = 1; const s = C.doc.steps[si];
        alarm(w, sq, C, si, `Step ${s.id}${s.name ? ` "${s.name}"` : ''} of ${C.doc.name} took longer than ${+C.timeout[si].toFixed(3)} s`);
      }
    }
    if (fired && sq.stepMode) sq.next = false;
  }
  // 3. actions
  const n = sq.slots.length, latch = sq.latch, coil = sq.coil, pulse = sq.pulse, val = sq.val;
  coil.fill(0);
  if (running) for (let ci = 0; ci < charts.length; ci++) {
    const C = charts[ci]; if (C.skip) continue;
    const act = C.act, ent = C.ent, stT = C.stT;
    for (let si = 0; si < act.length; si++) {
      if (!act[si]) continue;
      const L = C.acts[si];
      for (let k = 0; k < L.length; k++) {
        const a = L[k], i = a.i;
        switch (a.q) {
          case 'N': coil[i]++; break;
          case 'D': if (stT[si] >= a.t - 1e-9) coil[i]++; break;
          case 'L': if (stT[si] < a.t - 1e-9) coil[i]++; break;
          default:
            if (!ent[si]) break;
            switch (a.q) {
              case 'S': latch[i] = 1; break;
              case 'R': latch[i] = 0; pulse[i] = 0; break;
              case 'P': pulse[i] = 1; break;
              case 'SET': { const v = a.fn(w); if (sq.isOut[i] || !sq.isBool[i]) val[i] = sq.isInt[i] ? Math.trunc(v) : v; else latch[i] = v ? 1 : 0; break; }
              case 'INC': val[i]++; break;
              case 'DEC': val[i]--; break;
              case 'LOG': w.emit({ t: w.t, kind: 'log', id: C.id, step: C.doc.steps[si].id, msg: a.text }); break;
              case 'ALARM': alarm(w, sq, C, si, a.text); break;
              default: break;
            }
        }
      }
    }
  }
  // 4. outputs
  const F = w.forces, last = sq.last, img = w.outImg;
  for (let i = 0; i < n; i++) {
    const bool = sq.isBool[i];
    if (!sq.isOut[i]) { if (bool && running) val[i] = latch[i] || coil[i] || pulse[i] ? 1 : 0; continue; } // a variable keeps its value outside RUN
    const key = sq.keys[i], forced = F.size > 0 && F.has(key);
    if (!running && !forced) continue;
    let v = forced ? F.get(key) : bool ? (latch[i] || coil[i] || pulse[i] ? 1 : 0) : val[i];
    if (v !== v) continue; // a setpoint never SET
    if (firstScan || v !== last[i]) {
      const s = sq.slots[i];
      if (sq.isPulse[i]) { if (v && !(last[i] > 0)) writeSig(w, s.it, s.sig, 1); }
      else writeSig(w, s.it, s.sig, v);
      last[i] = v; img.set(key, v);
    }
  }
  // forced outputs the program does not own: written on change in every mode; a removed force releases it
  if (F.size || sq.forceLast.size) forcedOut(w, sq);
  if (sq.jog.length) { for (let k = 0; k < sq.jog.length; k++) { const r = resolveKey(w, sq.jog[k]); if (r && r.def.mode === 'pulse') writeSig(w, r.it, r.def.sig, 1); } sq.jog.length = 0; }
  // 5. edge memory, one-scan signals
  const E = sq.edges; for (let k = 0; k < E.length; k++) E[k].prev = E[k].read(w) ? 1 : 0;
  for (let ci = 0; ci < charts.length; ci++) { const C = charts[ci]; if (!C.skip) C.ent.fill(0); }
  pulse.fill(0);
  sq.opStart = 0; sq.opStop = 0; sq.opReset = 0; sq.opNext = 0; sq.first = 0;
  // 6. a Stop / Reset pressed in RUN: this was the program's last scan
  if (sq.halt) halt(w, sq, sq.halt);
}
// a signal key → { it, def } of a component (outputs and inputs), cached per run
function resolveKey(w, key) {
  const sq = sqOf(w);
  if (!sq.forceRes) sq.forceRes = new Map();
  if (sq.forceRes.has(key)) return sq.forceRes.get(key);
  const ctx = sq.ctx || progCtx(w.doc.prog || EMPTY, w.doc.items), r = lookup(ctx, null, key);
  const out = r && r.cls === 'sig' ? { it: r.it, def: r.def, key: r.key } : null;
  sq.forceRes.set(key, out); return out;
}
let fw = null, fsq = null;
const eachForce = (v, key) => {
  if (fsq.slotOf && fsq.slotOf.has(key)) return;
  const r = resolveKey(fw, key); if (!r || r.def.dir !== 'out') return;
  const was = fsq.forceLast.has(key) ? fsq.forceLast.get(key) : NaN;
  if (v === was) return;
  if (r.def.mode === 'pulse') { if (v && !(was > 0)) writeSig(fw, r.it, r.def.sig, 1); }
  else writeSig(fw, r.it, r.def.sig, v);
  fsq.forceLast.set(key, v); fw.outImg.set(key, v);
};
const dropForce = (v, key) => {
  if (fw.forces.has(key)) return;
  fsq.forceLast.delete(key); fw.outImg.delete(key);
  const r = resolveKey(fw, key); if (r && r.def.mode === 'level') writeSig(fw, r.it, r.def.sig, null);
};
function forcedOut(w, sq) {
  fw = w; fsq = sq;
  w.forces.forEach(eachForce);
  if (sq.forceLast.size) sq.forceLast.forEach(dropForce);
  fw = null; fsq = null;
}

// ---- reading values and forces (§5.7)
const SYSV = (w, sq, k) => {
  switch (k) {
    case 'OP.START': return sq ? sq.opStart : 0; case 'OP.STOP': return sq ? sq.opStop : 0; case 'OP.RESET': return sq ? sq.opReset : 0; case 'OP.NEXT': return sq ? sq.opNext : 0;
    case 'OP.RUN': return modeOf(w) === 'run' ? 1 : 0; case 'OP.FAULT': return modeOf(w) === 'fault' ? 1 : 0; case 'OP.STEPMODE': return sq && sq.stepMode ? 1 : 0;
    case 'SYS.FIRST': return sq ? sq.first : 0; case 'SYS.T': return w.t; case 'SYS.SCAN': return sq ? sq.dt : 1 / 60;
    case 'SYS.CLK1': return w.t - Math.floor(w.t) < 0.5 ? 1 : 0;
    default: return NaN;
  }
};
const modeOf = w => (w.sq ? w.sq.mode : ((w.doc.prog || EMPTY).auto === false ? 'idle' : 'run'));
// The value of a key now (number, BOOL 0 / 1, NaN when not available): a force first; an output: the image of what
// was written, else the equipment; an input: the equipment; a system signal; a variable (its value in the run, else
// its initial value). Unknown: NaN.
export function ioValue(w, key, ctx) {
  const k = up(key), F = w.forces;
  if (F && F.has(k)) return F.get(k);
  if (k.startsWith('OP.') || k.startsWith('SYS.')) return SYSV(w, w.sq, k);
  const sq = w.sq;
  if (sq && sq.c && sq.slotOf.has(k) && sq.slots[sq.slotOf.get(k)].kind === 'var') return sq.val[sq.slotOf.get(k)];
  const c = ctx || (sq && sq.ctx) || progCtx(w.doc.prog || EMPTY, w.doc.items), r = lookup(c, null, key);
  if (r.error) return NaN;
  if (r.cls === 'var') return r.type === 'BOOL' ? (r.v.init ? 1 : 0) : +r.v.init || 0;
  if (r.cls === 'sig') {
    if (r.def.dir === 'out' && w.outImg && w.outImg.has(r.key)) return w.outImg.get(r.key);
    return readSig(w, r.it, r.def.sig);
  }
  if (r.cls === 'chart') { // before the first run: 0 cycles, as seqState says
    if (!(sq && sq.c)) return 0;
    const C = sq.charts.find(x => x.doc === r.chart); return C ? (r.field === 'CYCLES' ? C.cyc.n : C.cyc.last) : NaN;
  }
  return NaN;
}
// The tag table with each signal's value now and whether it is forced (the I/O Tags tab, sim.io.list).
export function ioRows(w, items, prog) {
  const p = prog || w.doc.prog || EMPTY, ctx = progCtx(p, items);
  return tagTable(items, p).map(r => ({ ...r, value: ioValue(w, r.key, ctx), forced: !!(w.forces && w.forces.has(r.key)) }));
}
// Force a signal (value: a number, BOOL 0 / 1) or remove its force (null). Kept across Reset, never saved.
export function forceSet(w, key, value) {
  if (!w.forces) w.forces = new Map();
  const k = up(key);
  if (value == null) { if (!w.forces.delete(k)) return false; }
  else { if (w.forces.get(k) === +value) return true; w.forces.set(k, +value); }
  if (w.t > 0) w.emit({ t: w.t, kind: 'force', id: null, key: k, value: value == null ? null : +value });
  return true;
}
export const forceList = w => [...(w.forces || new Map())].map(([key, value]) => ({ key, value }));
// A one-scan pulse on a pulse output (jog), at the next scan.
export function pulseOnce(w, key) { sqOf(w).jog.push(up(key)); return true; }

// ---- state for the UI and the API (§5.9)
export function seqState(w) {
  const p = (w.doc && w.doc.prog) || EMPTY, sq = w.sq;
  const charts = p.charts.map(c => {
    const C = sq && sq.c ? sq.charts.find(x => x.doc === c || x.id === c.id) : null;
    const active = [], stepT = {}, trans = {};
    if (C && C.act) {
      c.steps.forEach((s, i) => { if (C.act[i]) { active.push(s.id); stepT[s.id] = r3(C.stT[i]); } });
      c.trans.forEach((t, i) => { trans[t.id] = !!C.tv[i]; });
    } else c.trans.forEach(t => { trans[t.id] = false; });
    const y = C ? C.cyc : null;
    return { id: c.id, tag: c.tag, name: c.name, enabled: c.on !== false, skip: C ? C.skip : c.on === false, active, stepT, trans,
      cycles: y && y.n ? { n: y.n, last: r3(y.last), min: r3(y.min), avg: r3(y.sum / y.n), max: r3(y.max) } : { n: 0, last: null, min: null, avg: null, max: null },
      alarm: C && C.alarm ? { ...C.alarm } : null };
  });
  return { state: modeOf(w), stepMode: !!(sq && sq.stepMode), nextPending: !!(sq && sq.next), auto: p.auto !== false, t: r3(w.t), charts, forces: w.forces ? w.forces.size : 0 };
}
export { sigDef };
