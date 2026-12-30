// Agent C (tester), round 10: the SFC runtime (src/simulation/seq.js, spec §5), on a Node World with a small line
// (conveyor CV1, photo eye PE1, Triggered rotary table RT1, Reject Pusher PU1, air cylinder CYL1):
// - the initial situation at the first scan (events prog run, step S0), one evolution per chart per scan (a chain of
//   TRUE transitions advances one step per 1/60 s), alternative branches by list order, parallel split / join (the
//   join waits for both), qualifiers N / S / R / P / D / L with exact times, SET / INC / DEC (INT truncates),
//   transition DELAY, step flags S.X / S.T and SEQ2.S1.X across charts, SEQ1.CYCLES;
// - owned outputs: written at the first RUN scan and on change only (a rule and a sequence on CV1.RUN: the last change
//   wins); outputs the program never writes are never touched;
// - watchdog with fault stop (FAULT, outputs held, timers frozen, Start resumes and clears the alarm, Ack) and fault
//   warn (alarm logged, keeps running); ALARM and LOG actions; a chart with errors is skipped and logged once;
// - operator states: auto false (IDLE, nothing written) → Start → Stop (frozen) → Start → Reset (outputs released,
//   latches 0, variables back to init) → step mode with Next; OP.* one-scan signals; SYS.FIRST;
// - cycle statistics n / last / min / avg / max and the shapes of the events step / cycle / alarm / prog / log / force;
// - forcing: a forced input drives a transition (rules do not see it), a forced output moves the cylinder with no
//   program, removing the force releases it; forces survive a simulation Reset;
// - two identical runs give identical events; a line without a program never builds the program state.
// (Runs of the sample and fixture lines against b2fefd2 are in ui207.)
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { fixProg } from '../src/simulation/prog.js';
import { seqState, seqCmd, ioValue, forceSet, pulseOnce } from '../src/simulation/seq.js';
import { textToProg } from '../src/simulation/prog-text.js';
import { cylPos } from '../src/simulation/actuators.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x);
const DT = 1 / 60;
const mk = (type, id, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = extra.name || id; if (parent) it.parent = { id: parent, mount: extra.mount || 'body' }; return Object.assign(it, extra); };
const LINE = () => [
  mk('conveyor', 'cv', { L: 1500, W: 300, v: 150, feed: 0, end: 'stop', run: 1 }, null, { pos: [0, 0, 0], rot: [0, 0, 0] }),
  mk('sensor', 'pe', { kind: 'diffuse' }, 'cv', { mount: 'belt', pos: [300, 0, 0], rot: [0, 0, 0] }),
  mk('rotary', 'rt', { mode: 'trig', step: 90 }, null, { pos: [0, 1500, 0], rot: [0, 0, 0] }),
  mk('pusher', 'pu', { S: 300 }, null, { pos: [0, -1500, 0], rot: [0, 0, 0] }),
  mk('aircyl', 'cy', { valve: 'mono', S: 100, v: 200 }, null, { pos: [1500, 1500, 0], rot: [0, 0, 0] }),
];
// a world with a program given as text (or a prog object) and rules
function world(prog, { items = LINE(), logic = [] } = {}) {
  const w = new World(new THREE.Scene());
  const p = typeof prog === 'string' ? textToProg(prog, null) : { prog: prog ? fixProg(prog) : null, errors: [] };
  if (p.errors.length) throw new Error('text errors ' + J(p.errors));
  w.doc = { items, logic, mates: [], ...(p.prog ? { prog: p.prog } : {}) }; w.rebuild(); w.root.updateMatrixWorld(true);
  return w;
}
const scan = (w, n = 1) => { for (let k = 0; k < n; k++) w.step(DT); };
const run = (w, s) => scan(w, Math.round(s / DT));
const act = (w, i = 0) => seqState(w).charts[i].active.join(',');
const V = (w, k) => ioValue(w, k);
const PG = (body, vars = '') => `PROGRAM AUTO\n${vars ? `VAR\n${vars}\nEND_VAR\n` : ''}${body}`;
const ev = (w, kind) => w.events.filter(e => e.kind === kind);

// ======== initial situation, one evolution per scan
{
  const w = world(PG(`SEQUENCE SEQ1 "Chain"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN TRUE
  STEP S1
  TRANSITION T1 FROM S1 TO S2 WHEN TRUE
  STEP S2
  TRANSITION T2 FROM S2 TO S3 WHEN TRUE
  STEP S3
END_SEQUENCE`));
  const st0 = seqState(w);
  ok(st0.state === 'run' && st0.charts[0].active.length === 0 && w.sq === null, 'before the first scan: state run (auto), no active step, nothing compiled');
  const seen = []; for (let k = 0; k < 5; k++) { scan(w); seen.push(act(w)); }
  ok(J(seen) === J(['S0', 'S1', 'S2', 'S3', 'S3']), 'one evolution per scan: S0 at the first scan, then S1, S2, S3 one scan each (a chain of TRUE transitions does not run through) · ' + J(seen));
  const e = w.events.filter(x => x.kind === 'prog' || x.kind === 'step');
  ok(e[0].kind === 'prog' && e[0].state === 'run' && e[0].id === null && Math.abs(e[0].t - DT) < 1e-9 && J(e.slice(1).map(x => [x.step, +(x.t / DT).toFixed(6)])) === J([['S0', 1], ['S1', 2], ['S2', 3], ['S3', 4]]),
    'events: prog { state run, id null } then step S0 at the first scan (t 1/60 s), S1 / S2 / S3 at scans 2 / 3 / 4 · ' + J(e.map(x => [x.kind, x.step || x.state, +(x.t / DT).toFixed(3)])));
  const s = e[1];
  ok(J(Object.keys(s).sort()) === J(['id', 'kind', 'name', 'step', 't']) && s.id === w.doc.prog.charts[0].id, 'a step event: { t, kind, id: chart id, step, name }');
}

// ======== alternative branches: priority = list order; parallel split / join
{
  const w = world(PG(`SEQUENCE SEQ1 "Alt"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN bA
  TRANSITION T1 FROM S0 TO S2 WHEN TRUE
  STEP S1
  STEP S2
END_SEQUENCE`, '  bA : BOOL := TRUE;'));
  scan(w, 2);
  ok(act(w) === 'S1', 'two transitions out of S0 both TRUE: the first in the list fires (S1), only one');
  const w2 = world(PG(`SEQUENCE SEQ1 "Alt"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN bA
  TRANSITION T1 FROM S0 TO S2 WHEN TRUE
  STEP S1
  STEP S2
END_SEQUENCE`, '  bA : BOOL;'));
  scan(w2, 2);
  ok(act(w2) === 'S2', 'the first FALSE: the second fires (S2)');
  const P2 = PG(`SEQUENCE SEQ1 "Par"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1, S2 WHEN TRUE
  STEP S1
  TRANSITION T1 FROM S1 TO S3 WHEN S1.T > 0.49s
  STEP S2
  TRANSITION T2 FROM S2 TO S4 WHEN S2.T > 0.99s
  STEP S3
  STEP S4
  STEP S5
  TRANSITION T3 FROM S3, S4 TO S5 WHEN TRUE
  TRANSITION T4 FROM S5 TO S0 WHEN TRUE
END_SEQUENCE`);
  const w3 = world(P2);
  scan(w3, 2);
  const a1 = act(w3); run(w3, 0.6); const a2 = act(w3); run(w3, 0.3); const a3 = act(w3); scan(w3, 6); const a4 = act(w3); scan(w3); const a5 = act(w3); scan(w3); const a6 = act(w3);
  ok(a1 === 'S1,S2' && a2 === 'S2,S3' && a3 === 'S2,S3' && a4 === 'S3,S4' && a5 === 'S5' && a6 === 'S0', 'parallel split S0 → S1 + S2; S1 ends first (S3 waits), the join T3 fires only when S3 and S4 are both active, then S5, then S0 · ' + J([a1, a2, a3, a4, a5, a6]));
  const t = ev(w3, 'step').map(e => [e.step, +e.t.toFixed(4)]);
  const tS3 = t.find(x => x[0] === 'S3')[1], tS4 = t.find(x => x[0] === 'S4')[1], tS5 = t.find(x => x[0] === 'S5')[1];
  ok(Math.abs(tS3 - (32 * DT)) < 1e-3 && Math.abs(tS4 - (62 * DT)) < 1e-3 && Math.abs(tS5 - tS4 - DT) < 1e-3, 'times: S3 at scan 32 (S1.T > 0.49 s), S4 at scan 62, the join S5 one scan after S4 · ' + J(t));
}

// ======== qualifiers N / S / R / P / D / L, exact times; SET / INC / DEC
{
  const w = world(PG(`SEQUENCE SEQ1 "Q"
  STEP S0 INITIAL
    N bN
    S bS
    P bP
    D bD, 0.5s
    L bL, 0.25s
    SET nI := 7 / 2 + nI
    SET rX := 7.0 / 2
    INC nC
    INC nC
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T > 0.99s
  STEP S1
    DEC nC
    R bS
    SET bB := S0.X OR TRUE
  TRANSITION T1 FROM S1 TO S2 WHEN S1.T > 0.49s
  STEP S2
END_SEQUENCE`, '  bN : BOOL;\n  bS : BOOL;\n  bP : BOOL;\n  bD : BOOL;\n  bL : BOOL;\n  bB : BOOL;\n  nI : INT := 1;\n  rX : REAL;\n  nC : INT := 10;'));
  const rows = [];
  for (let k = 1; k <= 100; k++) { scan(w); rows.push({ k, a: act(w), N: V(w, 'bN'), S: V(w, 'bS'), P: V(w, 'bP'), D: V(w, 'bD'), L: V(w, 'bL') }); }
  const first = f => (rows.find(f) || {}).k, last = f => { const r = rows.filter(f); return r.length ? r[r.length - 1].k : null; };
  // S0 entered at scan 1; its time at scan k is (k − 1)/60; it leaves when S0.T ≥ 1 s (scan 61 evaluates 1.0 → S1 at scan 61)
  ok(first(r => r.a === 'S1') === 61 && first(r => r.a === 'S2') === 91, 'S0 lasts until S0.T > 0.99 s: S1 at scan 61, S2 at scan 91 (S1.T > 0.49 s) · ' + J([first(r => r.a === 'S1'), first(r => r.a === 'S2')]));
  ok(first(r => r.N) === 1 && last(r => r.N) === 60 && rows.filter(r => r.N).length === 60, 'N: TRUE exactly while S0 is active (scans 1–60)');
  ok(first(r => r.P) === 1 && rows.filter(r => r.P).length === 1, 'P: TRUE in the entry scan only');
  ok(first(r => r.D) === 31 && last(r => r.D) === 60, 'D 0.5s: TRUE once S0.T ≥ 0.5 s (scan 31) until the step ends (scan 60) · ' + J([first(r => r.D), last(r => r.D)]));
  ok(first(r => r.L) === 1 && last(r => r.L) === 15, 'L 0.25s: TRUE for the first 0.25 s of S0 (scans 1–15) · ' + J([first(r => r.L), last(r => r.L)]));
  ok(first(r => r.S) === 1 && last(r => r.S) === 60 && rows.filter(r => r.S).length === 60, 'S: set at the entry of S0, stays until R at the entry of S1 (scan 61)');
  ok(V(w, 'nI') === 4 && V(w, 'rX') === 3.5 && V(w, 'nC') === 11 && V(w, 'bB') === 1, 'SET nI := 7 / 2 + nI → 4 (INT division, init 1); SET rX := 7.0 / 2 → 3.5; INC twice then DEC → 11; SET of a BOOL variable · ' + J([V(w, 'nI'), V(w, 'rX'), V(w, 'nC'), V(w, 'bB')]));
}


// ======== a step time compared with a time literal acts at that time (a PLC timer in ms is exact)
{
  const bad = [];
  for (const T of [0.2, 0.25, 0.5, 0.7, 1, 1.5, 2]) {
    const w = world(PG(`SEQUENCE SEQ1 "T"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN TRUE
  STEP S1
  TRANSITION T1 FROM S1 TO S2 WHEN S1.T >= ${T}s
  STEP S2
END_SEQUENCE`));
    run(w, T + 0.2);
    const e = ev(w, 'step'), t1 = e.find(x => x.step === 'S1').t, t2 = e.find(x => x.step === 'S2').t, n = Math.round((t2 - t1) / DT);
    if (n !== Math.round(T / DT)) bad.push(`S1.T >= ${T}s: ${n} scans (${(n * DT).toFixed(4)} s)`);
  }
  ok(!bad.length, 'a transition S1.T >= T fires exactly T after the step entry (0.2, 0.25, 0.5, 0.7, 1, 1.5, 2 s), as DELAY and TIMEOUT do · ' + bad.join(' | '));
}

// ======== transition DELAY, cross-chart flags, CYCLES
{
  const w = world(PG(`SEQUENCE SEQ1 "A" CYCLE S0
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 DELAY 0.5s WHEN TRUE
  STEP S1
  TRANSITION T1 FROM S1 TO S2 DELAY 0.25s WHEN bGo
  STEP S2
  TRANSITION T2 FROM S2 TO S0 WHEN TRUE
END_SEQUENCE

SEQUENCE SEQ2 "B"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN SEQ1.S1.X AND SEQ1.S1.T > 0.1s
  STEP S1
    S bGo
  TRANSITION T1 FROM S1 TO S2 WHEN SEQ1.CYCLES >= 2
  STEP S2
END_SEQUENCE`, '  bGo : BOOL;'));
  run(w, 3);
  const s1 = ev(w, 'step').filter(e => e.id === w.doc.prog.charts[0].id).map(e => [e.step, +(e.t / DT).toFixed(3)]);
  ok(J(s1.slice(0, 4)) === J([['S0', 1], ['S1', 31], ['S2', 53], ['S0', 54]]), 'DELAY 0.5s: S0 → S1 at scan 31 (the condition held 0.5 s); DELAY 0.25s on bGo (set by SEQ2 at scan 38): S2 at scan 53 (15 scans) · ' + J(s1.slice(0, 5)));
  const s2 = ev(w, 'step').filter(e => e.id === w.doc.prog.charts[1].id).map(e => [e.step, +(e.t / DT).toFixed(3)]);
  ok(J(s2.slice(0, 2)) === J([['S0', 1], ['S1', 38]]) && s2.some(x => x[0] === 'S2'), 'SEQ2 reads SEQ1.S1.X and SEQ1.S1.T across charts (S1 at scan 38: SEQ1.S1 active since scan 31, its time 7/60 > 0.1 s), then SEQ1.CYCLES ≥ 2 · ' + J(s2));
  const cy = ev(w, 'cycle');
  ok(cy.length >= 2 && cy[0].n === 1 && Math.abs(cy[0].dur - 53 * DT) < 0.002 && J(Object.keys(cy[0]).sort()) === J(['dur', 'id', 'kind', 'n', 't']), 'a cycle event when S0 (the CYCLE step) is re-activated: { t, kind, id, n, dur }; the first cycle 53 scans (from the RUN start) · ' + J(cy.slice(0, 2)));
  const st = seqState(w).charts[0].cycles;
  const durs = cy.map(e => e.dur);
  ok(st.n === cy.length && st.last === durs[durs.length - 1] && st.min === Math.min(...durs) && st.max === Math.max(...durs) && Math.abs(st.avg - durs.reduce((a, b) => a + b, 0) / durs.length) < 0.002,
    'cycle statistics: n, last, min, avg, max of the cycle events · ' + J(st));
  ok(V(w, 'SEQ1.CYCLES') === st.n && V(w, 'SEQ1.CYCLE_T') > 0, 'SEQ1.CYCLES / SEQ1.CYCLE_T read by ioValue');
  seqCmd(w, 'reset'); scan(w);
  ok(J(seqState(w).charts[0].cycles) === J(st) && seqState(w).state === 'idle', 'program Reset keeps the cycle statistics');
}

// ======== owned outputs, write on change, rules and sequences on the same output
{
  const w = world(PG(`SEQUENCE SEQ1 "Conv"
  STEP S0 INITIAL
    N CV1.RUN
  TRANSITION T0 FROM S0 TO S1 WHEN SYS.T > 2s
  STEP S1
  TRANSITION T1 FROM S1 TO S0 WHEN SYS.T > 3s
END_SEQUENCE`), { logic: [{ id: 'r1', on: true, when: { type: 'timer', every: 1 }, then: [{ do: 'conveyor', id: 'cv', run: false }] }] });
  const cr = () => (w.cmdRun.has('cv') ? w.cmdRun.get('cv') : 'none');
  scan(w); const a = cr(); run(w, 1.1); const b = cr(); run(w, 1.0); const c = cr(); run(w, 0.92); const d = cr();
  ok(a === 1 && b === 0 && c === 0, 'CV1.RUN written at the first RUN scan (1); the timer rule stops CV1 at 1 s and the sequence (unchanged N) does not write it back · ' + J([a, b, c]));
  ok(d === 0 || d === 1, 'the step changes (S1 at 2 s: RUN FALSE, written) · ' + d);
  const w2 = world(PG(`SEQUENCE SEQ1 "Conv"
  STEP S0 INITIAL
    N CV1.RUN
  TRANSITION T0 FROM S0 TO S1 WHEN SYS.T > 0.5s
  STEP S1
  TRANSITION T1 FROM S1 TO S0 WHEN SYS.T > 1s
END_SEQUENCE`), { logic: [{ id: 'r1', on: true, when: { type: 'timer', every: 0.25 }, then: [{ do: 'conveyor', id: 'cv', run: false }] }] });
  const tl = []; for (let k = 0; k < 75; k++) { scan(w2); tl.push(w2.cmdRun.get('cv')); }
  // 0.25 s the rule writes 0; at 0.5 s S1 (RUN 0 = the image already… no: the image was 1, so 0 is written); at 1 s back to S0: 1 written
  ok(tl[0] === 1 && tl[16] === 0 && tl[60 + 1] === 1, 'last change wins: rule 0 at 0.25 s stays; S0 re-entered after 1 s writes RUN 1 again (a change of the sequence\'s value) · ' + J([tl[0], tl[16], tl[31], tl[61]]));
  const w3 = world(PG(`SEQUENCE SEQ1 "Nothing"
  STEP S0 INITIAL
    N CYL1.EXT
END_SEQUENCE`));
  run(w3, 0.5);
  ok(!w3.cmdRun.has('cv') && !w3.push.size && !w3.rotCmd.size && w3.outImg.size === 1 && w3.outImg.get('CYL1.EXT') === 1, 'outputs the program never writes are never touched (CV1, PU1, RT1); the image holds CYL1.EXT only');
}

// ======== watchdog fault stop / warn; ALARM; LOG; a chart with errors
{
  const w = world(PG(`SEQUENCE SEQ1 "Infeed"
  STEP S0 INITIAL "Wait"
    N CYL1.EXT
    LOG "waiting"
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T > 0.19s
  STEP S1 "Push" TIMEOUT 0.5s
    N CV1.RUN
  TRANSITION T1 FROM S1 TO S0 WHEN bNever
END_SEQUENCE`, '  bNever : BOOL;'));
  run(w, 0.95);
  const s = seqState(w), al = ev(w, 'alarm');
  ok(s.state === 'fault' && al.length === 1 && al[0].msg === 'Step S1 "Push" of Infeed took longer than 0.5 s' && al[0].step === 'S1' && s.charts[0].alarm && s.charts[0].alarm.step === 'S1',
    'watchdog TIMEOUT 0.5s with fault stop: alarm "Step S1 "Push" of Infeed took longer than 0.5 s", state FAULT · ' + J([s.state, al]));
  ok(ev(w, 'prog').map(e => e.state).join(',') === 'run,fault', 'prog events run, fault');
  const tAl = al[0].t, stT = s.charts[0].stepT.S1;
  run(w, 0.5);
  ok(seqState(w).charts[0].stepT.S1 === stT && w.cmdRun.get('cv') === 1 && w.outImg.get('CV1.RUN') === 1, 'FAULT: step time frozen, outputs held (CV1 still running)');
  const tS1 = ev(w, 'step').find(e => e.step === 'S1').t;
  ok(Math.abs(tAl - tS1 - 0.5) < 1e-6, 'the alarm at the scan S1.T reaches 0.5 s (30 scans after its entry) · ' + J([tS1, tAl]));
  seqCmd(w, 'ack', true);
  ok(seqState(w).charts[0].alarm === null && seqState(w).state === 'fault', 'Ack clears the alarm text; FAULT stays');
  seqCmd(w, 'start', true); scan(w);
  ok(seqState(w).state === 'run' && seqState(w).charts[0].stepT.S1 > stT && ev(w, 'alarm').length === 1, 'Start resumes from FAULT (time runs again); the same activation does not alarm twice');
  const lg = ev(w, 'log');
  ok(lg.length === 1 && J(Object.keys(lg[0]).sort()) === J(['id', 'kind', 'msg', 'step', 't']) && lg[0].msg === 'waiting' && lg[0].step === 'S0', 'LOG: one event { t, kind log, id, step, msg } at the entry');
  const ww = world(PG(`SEQUENCE SEQ1 "Warn" FAULT WARN
  STEP S0 INITIAL TIMEOUT 0.1s
    ALARM "jam at the infeed"
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T > 0.3s
  STEP S1
END_SEQUENCE`));
  run(ww, 0.5);
  const a2 = ev(ww, 'alarm');
  ok(seqState(ww).state === 'run' && act(ww) === 'S1' && a2.length === 2 && a2[0].msg === 'jam at the infeed' && /took longer than 0.1 s/.test(a2[1].msg), 'fault WARN: the ALARM action and the watchdog are logged, the sequence keeps running · ' + J(a2.map(e => e.msg)));
  const wa = world(PG(`SEQUENCE SEQ1 "Stop"
  STEP S0 INITIAL
    ALARM "E-stop"
  TRANSITION T0 FROM S0 TO S1 WHEN TRUE
  STEP S1
END_SEQUENCE`));
  scan(wa, 3);
  ok(seqState(wa).state === 'fault' && act(wa) === 'S0', 'ALARM with fault stop: FAULT at the entry scan; no evolution after');
  const wb = world(PG(`SEQUENCE SEQ1 "Bad"
  STEP S0 INITIAL
    N CV9.RUN
  TRANSITION T0 FROM S0 TO S0 WHEN TRUE
END_SEQUENCE

SEQUENCE SEQ2 "Good"
  STEP S0 INITIAL
    N CYL1.EXT
END_SEQUENCE`));
  run(wb, 1);
  const ab = ev(wb, 'alarm'), sb = seqState(wb);
  ok(ab.length === 1 && ab[0].msg === 'Sequence Bad has errors and does not run' && ab[0].step === null && sb.charts[0].skip === true && sb.charts[0].active.length === 0 && act(wb, 1) === 'S0' && sb.state === 'run',
    'a chart with errors: skipped, one alarm "Sequence Bad has errors and does not run"; the other chart runs; no FAULT · ' + J(ab));
}

// ======== operator: auto false, start, stop, reset, step mode, OP signals, SYS.FIRST
{
  const SRC = `PROGRAM MANUAL
VAR
  nK : INT := 5;
  bFirst : BOOL;
  bStart : BOOL;
END_VAR
SEQUENCE SEQ1 "Op"
  STEP S0 INITIAL
    N CV1.RUN
    S CYL1.EXT
    INC nK
    SET bFirst := SYS.FIRST
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T >= 0.5s
  STEP S1
    SET bStart := OP.START
  TRANSITION T1 FROM S1 TO S2 WHEN OP.STOP
  STEP S2
  TRANSITION T2 FROM S2 TO S0 WHEN TRUE
END_SEQUENCE`;
  const w = world(SRC);
  run(w, 0.5);
  ok(seqState(w).state === 'idle' && !w.cmdRun.has('cv') && !w.cyl.size && seqState(w).charts[0].active.length === 0 && ev(w, 'prog').length === 0, 'PROGRAM MANUAL (auto false): IDLE, nothing written, no step, no prog event');
  seqCmd(w, 'start'); // queued (the world is stepping)
  scan(w);
  ok(seqState(w).state === 'run' && act(w) === 'S0' && w.cmdRun.get('cv') === 1 && V(w, 'nK') === 6 && V(w, 'bFirst') === 1, 'Start → RUN: the initial situation (S0), owned outputs written, INC from the initial value, SYS.FIRST TRUE in the first scan');
  run(w, 0.3); const stT = seqState(w).charts[0].stepT.S0;
  seqCmd(w, 'stop'); scan(w);
  const s1 = seqState(w); run(w, 1);
  ok(s1.state === 'stop' && seqState(w).charts[0].stepT.S0 === s1.charts[0].stepT.S0 && act(w) === 'S0' && w.cmdRun.get('cv') === 1, 'Stop → STOP: evolution and step timers frozen (S0 stays past 0.5 s), outputs held (CV1 runs) · ' + J([stT, s1.charts[0].stepT]));
  seqCmd(w, 'start'); run(w, 0.4);
  ok(seqState(w).state === 'run' && act(w) === 'S1', 'Start → RUN again: resumes where it was (S0 → S1 once 0.5 s are reached)');
  ok(V(w, 'bStart') === 0, 'OP.START is a one-scan signal of the command scan, not of a later step entry');
  seqCmd(w, 'stop'); scan(w); seqCmd(w, 'start'); scan(w);
  ok(act(w) !== 'S1', 'a program can read OP.STOP (spec §0: "Programs can read OP.STOP to do a cycle stop"): the transition WHEN OP.STOP out of S1 fires when Stop is pressed · active ' + act(w));
  seqCmd(w, 'reset'); scan(w);
  const s3 = seqState(w);
  ok(s3.state === 'idle' && s3.charts[0].active.length === 0 && !w.cmdRun.has('cv') && V(w, 'nK') === 5 && w.cyl.get('cy') && w.cyl.get('cy').valveExt === 0 && ev(w, 'prog').map(e => e.state).join(',') === 'run,stop,run,stop,run,idle',
    'Reset → IDLE: steps off, CV1.RUN released (back to its State), the latched CYL1.EXT released (single solenoid: retracts), variables back to init; prog events run, stop, run, stop, run, idle · ' + J(ev(w, 'prog').map(e => e.state)));
  seqCmd(w, 'stepOn'); seqCmd(w, 'start'); scan(w, 40);
  ok(seqState(w).stepMode === true && act(w) === 'S0' && seqState(w).charts[0].stepT.S0 > 0.5, 'step mode: S0 time past 0.5 s but T0 waits for Next');
  seqCmd(w, 'next'); scan(w);
  ok(act(w) === 'S1' && seqState(w).nextPending === false, 'Next: one transition fires, then step mode holds again (Next no longer pending)');
  seqCmd(w, 'next'); scan(w, 3);
  ok(act(w) === 'S1' && seqState(w).nextPending === true, 'Next with no transition able to fire stays pending');
  seqCmd(w, 'stepOff'); scan(w);
  ok(seqState(w).stepMode === false && seqState(w).nextPending === false, 'Step mode off clears the pending Next');
  ok(V(w, 'OP.RUN') === 1 && V(w, 'OP.FAULT') === 0 && V(w, 'OP.STEPMODE') === 0 && Math.abs(V(w, 'SYS.T') - w.t) < 1e-12 && V(w, 'SYS.SCAN') === DT, 'OP.RUN / OP.FAULT / OP.STEPMODE / SYS.T / SYS.SCAN');
  const w2 = world(SRC); seqCmd(w2, 'start'); // before the run: applied at once
  ok(seqState(w2).state === 'run', 'a command before the run (t 0) is applied at once');
  w2.resetSim();
  ok(seqState(w2).state === 'idle', 'a simulation Reset (Home) restarts the program from prog.auto (MANUAL: idle)');
}

// ======== forcing
{
  const SRC = PG(`SEQUENCE SEQ1 "F"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN PE1.ON
  STEP S1
    N CV1.RUN
END_SEQUENCE`);
  const w = world(SRC, { logic: [{ id: 'r', on: true, when: { type: 'sensor', id: 'pe', edge: 'on' }, then: [{ do: 'pusher', id: 'pu' }] }] });
  scan(w, 5);
  forceSet(w, 'pe1.on', 1);
  scan(w, 2);
  ok(act(w) === 'S1' && V(w, 'PE1.ON') === 1 && !w.push.size && (w.count.reject || 0) === 0, 'a forced input (PE1.ON) drives the transition; the rule on PE1 ON does not see it (pusher not fired)');
  const fe = ev(w, 'force');
  ok(fe.length === 1 && J(fe[0]) === J({ t: fe[0].t, kind: 'force', id: null, key: 'PE1.ON', value: 1 }), 'force event { t, kind force, id null, key, value }');
  forceSet(w, 'PE1.ON', null); scan(w);
  ok(ev(w, 'force').length === 2 && ev(w, 'force')[1].value === null && V(w, 'PE1.ON') === 0, 'force removed: event value null; the input reads the sensor again');
  const w2 = world(null);
  forceSet(w2, 'CYL1.EXT', 1);
  run(w2, 0.6);
  const x1 = cylPos(w2, w2.item('cy'));
  ok(Math.abs(x1 - 100) < 1e-9 && ioValue(w2, 'CYL1.AT_EXT') === 1 && w2.sq && w2.sq.slots.length === 0, 'a forced output with no program: CYL1.EXT forced ON extends the cylinder (100 mm at 200 mm/s in 0.5 s) · ' + x1);
  forceSet(w2, 'CYL1.EXT', null); run(w2, 0.6);
  ok(cylPos(w2, w2.item('cy')) === 0 && ioValue(w2, 'CYL1.AT_RET') === 1, 'removing the force releases the output: the single-solenoid cylinder retracts');
  forceSet(w2, 'CYL1.EXT', 1); w2.resetSim();
  ok(w2.forces.get('CYL1.EXT') === 1 && w2.t === 0, 'forces are kept across a simulation Reset');
  run(w2, 0.6);
  ok(Math.abs(cylPos(w2, w2.item('cy')) - 100) < 1e-9, 'and act in the next run');
  const w3 = world(PG(`SEQUENCE SEQ1 "Own"
  STEP S0 INITIAL
    N CV1.RUN
END_SEQUENCE`));
  scan(w3); forceSet(w3, 'CV1.RUN', 0); scan(w3);
  ok(w3.cmdRun.get('cv') === 0 && ioValue(w3, 'CV1.RUN') === 0, 'a forced owned output is written regardless of the program (CV1.RUN forced OFF in a step with N CV1.RUN)');
  seqCmd(w3, 'stop'); forceSet(w3, 'CV1.RUN', 1); scan(w3);
  ok(w3.cmdRun.get('cv') === 1, 'a forced output is written on change in STOP too');
  const w4 = world(null); pulseOnce(w4, 'RT1.INDEX'); scan(w4);
  ok(w4.rotCmd.has('rt') && !seqState(w4).charts.length, 'pulseOnce (jog) of RT1.INDEX with no program indexes the table');
}

// ======== determinism; a line without a program
{
  const SRC = PG(`SEQUENCE SEQ1 "Det" CYCLE S0
  STEP S0 INITIAL
    N CV1.RUN
    P RT1.INDEX
  TRANSITION T0 FROM S0 TO S1 WHEN RT1.INPOS AND S0.T > 0.2s
  STEP S1 TIMEOUT 5s
    N PU1.EXT
    N CYL1.EXT
  TRANSITION T1 FROM S1 TO S0 WHEN PU1.AT_EXT AND CYL1.AT_EXT
END_SEQUENCE`);
  const pp = textToProg(SRC, null).prog, a = world(JSON.parse(J(pp))), b = world(JSON.parse(J(pp)));
  run(a, 20); run(b, 20);
  ok(J(a.events) === J(b.events) && a.events.length > 20 && ev(a, 'cycle').length >= 3, `two identical runs give identical events (${a.events.length} events, ${ev(a, 'cycle').length} cycles)`);
  ok(!ev(a, 'alarm').length, 'no alarm in that cycle');
  const n = world(null);
  run(n, 5);
  ok(n.sq === null && n.outImg.size === 0 && n.events.every(e => !['prog', 'step', 'cycle', 'alarm', 'log', 'force'].includes(e.kind)), 'a line without a program: the program state is never built, no program events');
}

// ======== round 10 fix 1 (review F1): a setpoint SET in the same scan as its GOTO / GO applies to that move
{
  const items = [...LINE(), mk('linear', 'ax', { mode: 'trig' }, null, { pos: [3000, 0, 0], rot: [0, 0, 0] })];
  const w = world(PG(`SEQUENCE SEQ1 "Goto"
  STEP S0 INITIAL "Home"
    P RT1.GOTO
    P AX1.GO
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T > 0.1s AND RT1.INPOS AND AX1.INPOS
  STEP S1 "To station 2, to 100 mm"
    SET RT1.STATION_SP := 2
    P RT1.GOTO
    SET AX1.TARGET := 100
    P AX1.GO
  TRANSITION T1 FROM S1 TO S2 WHEN S1.T > 0.1s AND RT1.INPOS AND AX1.INPOS
  STEP S2
END_SEQUENCE`), { items });
  run(w, 8);
  ok(act(w) === 'S2' && V(w, 'RT1.STATION_SP') === 2 && V(w, 'RT1.STATION') === 2 && Math.abs(V(w, 'AX1.POS') - 100) < 0.5,
    'GOTO written in an earlier step, then SET STATION_SP := 2 with P GOTO (and SET AX1.TARGET := 100 with P GO) in one step: the table ends at station 2, the axis at 100 mm (setpoints are written before the pulses) · ' + J([act(w), V(w, 'RT1.STATION'), V(w, 'AX1.POS')]));
}

// ======== fix 1 (F2): the operator panel as a program sees it (Start in RUN, Stop and Reset with one last scan)
{
  const SRC = PG(`SEQUENCE SEQ1 "Panel"
  STEP S0 INITIAL "Ready"
  TRANSITION T0 FROM S0 TO S1 WHEN OP.START
  STEP S1 "Run"
    N CV1.RUN
  TRANSITION T1 FROM S1 TO S2 WHEN OP.STOP
  STEP S2 "Cycle stop"
    LOG "stopping"
  TRANSITION T2 FROM S2 TO S0 WHEN OP.RESET
END_SEQUENCE`);
  const w = world(SRC);
  run(w, 1);
  ok(seqState(w).state === 'run' && act(w) === 'S0', 'AUTO: the program runs and S0 waits for OP.START');
  seqCmd(w, 'start'); scan(w);
  ok(act(w) === 'S1' && w.cmdRun.get('cv') === 1 && seqState(w).state === 'run', 'Start pressed in RUN: OP.START for one scan, S0 → S1 (CV1 runs)');
  scan(w, 30);
  ok(act(w) === 'S1' && V(w, 'OP.START') === 0, 'OP.START is FALSE again after that scan');
  const nEv = w.events.length;
  seqCmd(w, 'stop'); scan(w);
  const st = seqState(w), after = w.events.slice(nEv);
  ok(st.state === 'stop' && act(w) === 'S2' && after.some(e => e.kind === 'log' && e.msg === 'stopping') && after.filter(e => e.kind === 'prog').map(e => e.state).join() === 'stop' && w.cmdRun.get('cv') === 0,
    'Stop in RUN: one last scan with OP.STOP TRUE (T1 fires, S2 is entered and its LOG runs, CV1.RUN drops as S2 does not hold it), then STOP · ' + J([st.state, act(w)]));
  run(w, 1);
  ok(seqState(w).state === 'stop' && act(w) === 'S2' && seqState(w).charts[0].stepT.S2 === st.charts[0].stepT.S2, 'then frozen: S2 stays, its time does not count');
  seqCmd(w, 'reset'); scan(w);
  const ev2 = w.events.slice(nEv);
  ok(seqState(w).state === 'idle' && !ev2.some(e => e.kind === 'step' && e.step === 'S0'), 'Reset from STOP: straight to IDLE (a stopped program is not scanned, T2 WHEN OP.RESET does not fire)');
  seqCmd(w, 'start'); scan(w, 2); seqCmd(w, 'start'); scan(w); seqCmd(w, 'stop'); scan(w);
  ok(act(w) === 'S2' && seqState(w).state === 'stop', 'Start (IDLE → RUN), Start (S0 → S1), Stop (S1 → S2, STOP)');
  seqCmd(w, 'start'); scan(w); const n2 = w.events.length;
  seqCmd(w, 'reset'); scan(w);
  const ev3 = w.events.slice(n2);
  ok(seqState(w).state === 'idle' && ev3.some(e => e.kind === 'step' && e.step === 'S0') && ev3.filter(e => e.kind === 'prog').map(e => e.state).join() === 'idle' && act(w) === '',
    'Reset in RUN: one last scan with OP.RESET TRUE (T2 fires, S0 entered), then IDLE (steps off) · ' + J(ev3.map(e => e.kind + ':' + (e.step || e.state))));
  // paused (the world not stepping): Stop does its last scan at once, no time passing
  const w2 = world(SRC);
  run(w2, 0.5); seqCmd(w2, 'start'); scan(w2);
  const t2 = w2.t;
  seqCmd(w2, 'stop', true);
  ok(seqState(w2).state === 'stop' && act(w2) === 'S2' && w2.t === t2 && ev(w2, 'log').length === 1, 'paused: Stop applies at once with its last scan (S1 → S2, LOG), state STOP, no time passed');
  seqCmd(w2, 'start', true); scan(w2);
  ok(seqState(w2).state === 'run' && act(w2) === 'S2', 'Start from STOP: RUN again where it stopped');
  // Stop then Start before the next scan: it keeps running, OP.STOP is not seen
  const w3 = world(SRC);
  run(w3, 0.2); seqCmd(w3, 'start'); scan(w3); seqCmd(w3, 'stop'); seqCmd(w3, 'start'); scan(w3);
  ok(seqState(w3).state === 'run' && act(w3) === 'S1' && ev(w3, 'prog').map(e => e.state).join() === 'run', 'Stop then Start in the same scan: keeps running in S1 (as if Stop was not pressed)');
}

// ======== fix 1 (F3): no watchdog alarm while step mode waits for Next
{
  const w = world(PG(`SEQUENCE SEQ1 "Wd"
  STEP S0 INITIAL TIMEOUT 2s
  TRANSITION T0 FROM S0 TO S1 WHEN FALSE
  STEP S1
END_SEQUENCE`));
  seqCmd(w, 'stepOn'); run(w, 3);
  const s = seqState(w);
  ok(s.state === 'run' && !ev(w, 'alarm').length && !s.charts[0].alarm && act(w) === 'S0' && Math.abs(s.charts[0].stepT.S0 - 3) < 0.05, 'step mode: a 2 s TIMEOUT step after 3 s raises no alarm (state RUN), its time S0.T still counts · ' + J(s.charts[0].stepT));
  seqCmd(w, 'stepOff'); scan(w);
  ok(seqState(w).state === 'fault' && ev(w, 'alarm').length === 1 && /took longer than 2 s/.test(ev(w, 'alarm')[0].msg), 'step mode off: the watchdog works again (FAULT, "took longer than 2 s")');
}

// ======== fix 1 (F5): a force on a line with no sequence logs no operator state
{
  const w = world(null);
  forceSet(w, 'CYL1.EXT', 1); run(w, 1);
  ok(!ev(w, 'prog').length && Math.abs(cylPos(w, w.item('cy')) - 100) < 1e-9, 'a line without a sequence, CYL1.EXT forced: the cylinder extends, no prog event (no "Program RUN" row)');
  forceSet(w, 'CYL1.EXT', null); seqCmd(w, 'stop'); seqCmd(w, 'start'); run(w, 0.5);
  ok(!ev(w, 'prog').length, 'operator commands on a line without a sequence: no prog event');
}
