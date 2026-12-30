// Agent C (tester), round 10 verify: fix 1 (837f44a) checked on its own and around it, on a Node World.
// - F1 setpoint before pulse: SET after P in the same step, across a parallel split and across two charts, with
//   STATION_SP / TARGET; CV1.SPEED with RUN;
// - F2 / R10-1 operator panel: Stop / Reset / Start in every state (RUN, STOP, FAULT, IDLE, before the run, paused),
//   two commands in one scan (Start + Stop, Stop + Reset, Reset + Start), Stop in the scan the watchdog fires, Reset
//   from FAULT, outputs held on Stop and released on Reset, Stop in step mode;
// - F3 watchdog in step mode (Next stepping through a timeout step);
// - R10-3 step time S.T exact at odd scan times (1/50, 1/30, 1/144, 0.013, 0.1 s) and after re-entry, against DELAY;
// - R10-5 CYCLES / CYCLE_T before the run.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { fixProg } from '../src/simulation/prog.js';
import { seqState, seqCmd, ioValue } from '../src/simulation/seq.js';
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
  mk('linear', 'ax', { mode: 'trig' }, null, { pos: [3000, 0, 0], rot: [0, 0, 0] }),
];
function world(prog, { items = LINE(), logic = [] } = {}) {
  const w = new World(new THREE.Scene());
  const p = typeof prog === 'string' ? textToProg(prog, null) : { prog: prog ? fixProg(prog) : null, errors: [] };
  if (p.errors.length) throw new Error('text errors ' + J(p.errors));
  w.doc = { items, logic, mates: [], ...(p.prog ? { prog: p.prog } : {}) }; w.rebuild(); w.root.updateMatrixWorld(true);
  return w;
}
const scan = (w, n = 1, dt = DT) => { for (let k = 0; k < n; k++) w.step(dt); };
const run = (w, s) => scan(w, Math.round(s / DT));
const act = (w, i = 0) => seqState(w).charts[i].active.join(',');
const V = (w, k) => ioValue(w, k);
const PG = (body, vars = '') => `PROGRAM AUTO\n${vars ? `VAR\n${vars}\nEND_VAR\n` : ''}${body}`;
const ev = (w, kind) => w.events.filter(e => e.kind === kind);
const progEv = (w, from = 0) => w.events.slice(from).filter(e => e.kind === 'prog').map(e => e.state).join();

// ======== F1: setpoints before pulses, whatever the order or place of the actions
{
  // SET after P in the same step, and the very first use of GOTO / GO is that step (slot order = text order before fix 1)
  const w = world(PG(`SEQUENCE SEQ1 "Order"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T > 0.1s
  STEP S1
    P RT1.GOTO
    SET RT1.STATION_SP := 3
    P AX1.GO
    SET AX1.TARGET := -120
  TRANSITION T1 FROM S1 TO S2 WHEN S1.T > 0.1s AND RT1.INPOS AND AX1.INPOS
  STEP S2
END_SEQUENCE`));
  run(w, 10);
  ok(act(w) === 'S2' && V(w, 'RT1.STATION') === 3 && Math.abs(V(w, 'AX1.POS') + 120) < 0.5, 'P RT1.GOTO written before SET RT1.STATION_SP := 3 in one step (P AX1.GO before SET AX1.TARGET := -120): station 3, axis at -120 mm · ' + J([act(w), V(w, 'RT1.STATION'), V(w, 'AX1.POS')]));
}
{
  // a parallel split: one branch sets the setpoints, the other pulses, both entered in the same scan
  const w = world(PG(`SEQUENCE SEQ1 "Par"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1, S2 WHEN S0.T > 0.1s
  STEP S1 "pulse"
    P RT1.GOTO
    P AX1.GO
  STEP S2 "setpoints"
    SET RT1.STATION_SP := 2
    SET AX1.TARGET := 80
  TRANSITION T1 FROM S1, S2 TO S3 WHEN S1.T > 0.1s AND RT1.INPOS AND AX1.INPOS
  STEP S3
END_SEQUENCE`));
  run(w, 10);
  ok(act(w) === 'S3' && V(w, 'RT1.STATION') === 2 && Math.abs(V(w, 'AX1.POS') - 80) < 0.5, 'parallel branches entered together, the pulses in S1 and the setpoints in S2: station 2, axis at 80 mm · ' + J([act(w), V(w, 'RT1.STATION'), V(w, 'AX1.POS')]));
}
{
  // two charts: SEQ1 pulses, SEQ2 (later in the list) sets the setpoint, both on the same scan
  const w = world(PG(`SEQUENCE SEQ1 "Pulse"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T >= 0.5s
  STEP S1
    P RT1.GOTO
  TRANSITION T1 FROM S1 TO S2 WHEN S1.T > 0.1s AND RT1.INPOS
  STEP S2
END_SEQUENCE
SEQUENCE SEQ2 "Setpoint"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T >= 0.5s
  STEP S1
    SET RT1.STATION_SP := 1
END_SEQUENCE`));
  run(w, 6);
  ok(act(w) === 'S2' && V(w, 'RT1.STATION') === 1, 'two charts entering their steps in the same scan, SEQ1 P RT1.GOTO, SEQ2 SET RT1.STATION_SP := 1: station 1 · ' + J([act(w), V(w, 'RT1.STATION')]));
}
{
  // CV1.SPEED written with RUN in the same step: the belt starts at the new speed
  const w = world(PG(`SEQUENCE SEQ1 "Speed"
  STEP S0 INITIAL
    R CV1.RUN
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T >= 0.5s
  STEP S1
    S CV1.RUN
    SET CV1.SPEED := 400
END_SEQUENCE`));
  run(w, 0.5 + 2 * DT); const b0 = w.belt.get('cv') || 0; run(w, 1); const b1 = w.belt.get('cv') || 0;
  ok(Math.abs((b1 - b0) - 400) < 1e-6 && V(w, 'CV1.SPEED') === 400, 'S CV1.RUN with SET CV1.SPEED := 400 in one step: the belt travels 400 mm in 1 s · ' + (b1 - b0));
}

// ======== F2: the operator panel around Stop / Reset / Start
const PANEL = PG(`SEQUENCE SEQ1 "Panel"
  STEP S0 INITIAL "Ready"
  TRANSITION T0 FROM S0 TO S1 WHEN OP.START
  STEP S1 "Run" TIMEOUT 1s
    N CYL1.EXT
    S bRan
  TRANSITION T1 FROM S1 TO S2 WHEN OP.STOP
  TRANSITION T9 FROM S1 TO S2 WHEN bGo
  STEP S2 "Stopping"
    LOG "seen stop"
  TRANSITION T2 FROM S2 TO S0 WHEN OP.RESET
END_SEQUENCE`, `bRan : BOOL := FALSE;\nbGo : BOOL := FALSE;`);
{
  // Stop while paused in STOP (a second Stop): nothing more happens
  const w = world(PANEL);
  run(w, 0.2); seqCmd(w, 'start'); scan(w); run(w, 0.3);
  ok(act(w) === 'S1' && cylPos(w, w.item('cy')) > 0, 'S1: CYL1 extending');
  seqCmd(w, 'stop', true);
  const n = w.events.length, pos = cylPos(w, w.item('cy'));
  seqCmd(w, 'stop', true);
  ok(seqState(w).state === 'stop' && w.events.length === n, 'paused: a second Stop in STOP does nothing (no event, no scan)');
  ok(V(w, 'CYL1.EXT') === 0 && pos > 0, 'Stop (paused): the last scan left S1 for S2, so N CYL1.EXT dropped in it (that write goes out), then the outputs hold');
  scan(w, 30);
  ok(seqState(w).state === 'stop' && act(w) === 'S2' && cylPos(w, w.item('cy')) < pos, 'then frozen in S2: the single solenoid cylinder retracts by its spring (EXT FALSE held) · ' + cylPos(w, w.item('cy')).toFixed(1));
}
{
  // outputs held on Stop: Stop in a step that holds N CYL1.EXT (no OP.STOP transition in that step)
  const w = world(PG(`SEQUENCE SEQ1 "Hold"
  STEP S0 INITIAL
    N CYL1.EXT
    N CV1.RUN
END_SEQUENCE`));
  run(w, 1);
  seqCmd(w, 'stop'); run(w, 2);
  ok(seqState(w).state === 'stop' && w.cmdRun.get('cv') === 1 && V(w, 'CYL1.AT_EXT') === 1, 'Stop freezes and holds every output: CV1 still runs, CYL1 stays extended 2 s later');
  seqCmd(w, 'reset'); run(w, 1);
  ok(seqState(w).state === 'idle' && !w.cmdRun.has('cv') && V(w, 'CYL1.AT_RET') === 1, 'Reset from STOP: outputs released (CV1 back to its own State, CYL1 single solenoid retracts by its spring)');
}
{
  // Reset from FAULT (watchdog fault stop), while playing and while paused
  for (const paused of [false, true]) {
    const w = world(PANEL);
    run(w, 0.2); seqCmd(w, 'start'); scan(w); run(w, 1.2);
    ok(seqState(w).state === 'fault' && seqState(w).charts[0].alarm, (paused ? 'paused: ' : '') + 'S1 TIMEOUT 1 s → FAULT');
    const n = w.events.length;
    seqCmd(w, 'reset', paused); if (!paused) scan(w);
    const st = seqState(w);
    ok(st.state === 'idle' && !st.charts[0].alarm && act(w) === '' && progEv(w, n) === 'idle' && !w.events.slice(n).some(e => e.kind === 'step'), (paused ? 'paused: ' : '') + 'Reset from FAULT: IDLE at once (no last scan: a faulted program is not scanned), alarm cleared, steps off · ' + J([st.state, progEv(w, n)]));
    ok(V(w, 'CYL1.EXT') === 0 || cylPos(w, w.item('cy')) < 100, 'the CYL1 coil is released');
    seqCmd(w, 'start', paused); scan(w, 2);
    ok(seqState(w).state === 'run' && act(w) === 'S0', (paused ? 'paused: ' : '') + 'Start after Reset from FAULT: RUN from the initial step S0');
  }
}
{
  // Stop pressed in the scan where the watchdog fires: the FAULT stays (not turned into STOP)
  const w = world(PANEL);
  run(w, 0.2); seqCmd(w, 'start'); scan(w);
  scan(w, 59); // S1 entered, 59 scans: 0.983 s
  ok(seqState(w).state === 'run', 'S1 just under its 1 s timeout');
  seqCmd(w, 'stop'); scan(w);
  const st = seqState(w);
  ok((st.state === 'fault' && !!st.charts[0].alarm) || (st.state === 'stop' && act(w) === 'S2'), 'Stop in the scan where the watchdog fires: either FAULT with its alarm or a clean cycle stop to S2, never a lost alarm · ' + J([st.state, act(w), !!st.charts[0].alarm]));
}
{
  // two commands in one scan
  const mkRun = () => { const w = world(PANEL); run(w, 0.2); seqCmd(w, 'start'); scan(w); scan(w, 5); return w; };
  let w = mkRun(); let n = w.events.length;
  seqCmd(w, 'start'); seqCmd(w, 'stop'); scan(w);
  ok(seqState(w).state === 'stop' && act(w) === 'S2' && progEv(w, n) === 'stop', 'Start then Stop queued for one scan: the last scan sees OP.STOP (S1 → S2), then STOP');
  w = mkRun(); n = w.events.length;
  seqCmd(w, 'stop'); seqCmd(w, 'reset'); scan(w);
  ok(seqState(w).state === 'idle' && act(w) === '' && progEv(w, n) === 'idle' && w.events.slice(n).some(e => e.kind === 'step' && e.step === 'S2'), 'Stop then Reset queued for one scan: one last scan (OP.STOP: S1 → S2), then IDLE (one prog event idle) · ' + progEv(w, n));
  w = mkRun(); n = w.events.length;
  seqCmd(w, 'reset'); seqCmd(w, 'start'); scan(w);
  ok(seqState(w).state === 'run' && act(w) === 'S0' && progEv(w, n) === 'idle,run', 'Reset then Start queued for one scan: IDLE then RUN from the initial step S0 (events idle, run) · ' + J([act(w), progEv(w, n)]));
  w = mkRun(); n = w.events.length;
  seqCmd(w, 'reset'); seqCmd(w, 'stop'); scan(w);
  ok(seqState(w).state === 'idle' && progEv(w, n) === 'idle', 'Reset then Stop queued for one scan: Reset wins (IDLE) · ' + J([seqState(w).state, progEv(w, n)]));
  w = mkRun(); n = w.events.length;
  seqCmd(w, 'stop'); seqCmd(w, 'stop'); scan(w); scan(w, 5);
  ok(seqState(w).state === 'stop' && progEv(w, n) === 'stop', 'Stop pressed twice before a scan: one STOP');
}
{
  // a cycle stop with a variable: an action latches the request, the chart finishes its cycle, then the program idles
  const w = world(PANEL);
  run(w, 0.2); seqCmd(w, 'start'); scan(w); scan(w, 5);
  seqCmd(w, 'stop'); scan(w);
  ok(ev(w, 'log').length === 1 && ev(w, 'log')[0].msg === 'seen stop', 'the LOG of the step entered in the last scan runs once');
  seqCmd(w, 'start'); scan(w); run(w, 0.5);
  ok(seqState(w).state === 'run' && act(w) === 'S2' && ev(w, 'log').length === 1, 'Start from STOP resumes in S2 without re-entering it (LOG once)');
}
{
  // Stop in step mode: the last scan holds the transitions as step mode does (no Next), then STOP
  const w = world(PANEL);
  run(w, 0.2); seqCmd(w, 'start'); scan(w); scan(w, 5);
  seqCmd(w, 'stepOn'); scan(w);
  seqCmd(w, 'stop'); scan(w);
  ok(seqState(w).state === 'stop' && act(w) === 'S1', 'step mode: Stop does its last scan with the transitions held (S1 stays, as in step mode), then STOP · ' + act(w));
}
{
  // before the run (t 0): Stop, Reset, Start applied at once
  const w = world(PANEL);
  seqCmd(w, 'stop');
  ok(seqState(w).state === 'stop' && w.sq && !w.sq.c, 'before the run (auto): Stop sets STOP with nothing compiled');
  seqCmd(w, 'start'); scan(w);
  ok(seqState(w).state === 'run' && act(w) === 'S0' && progEv(w) === 'stop,run', 'then Start: RUN, the initial situation at the first scan (events: stop at t 0, then run, as before fix 1) · ' + progEv(w));
  // paused in RUN: Reset does its last scan at once (OP.RESET TRUE: no transition here waits for it in S1), then IDLE
  const w3 = world(PANEL);
  run(w3, 0.2); seqCmd(w3, 'start'); scan(w3); scan(w3, 5);
  const t3 = w3.t, n3 = w3.events.length;
  seqCmd(w3, 'reset', true);
  ok(seqState(w3).state === 'idle' && act(w3) === '' && w3.t === t3 && progEv(w3, n3) === 'idle' && V(w3, 'bRan') === 0, 'paused in RUN: Reset → IDLE at once, no time passed, variables back to init (bRan FALSE)');
  seqCmd(w3, 'start', true); scan(w3);
  ok(seqState(w3).state === 'run' && act(w3) === 'S0', 'then Start: from the initial step S0');
  const w2 = world(PANEL);
  seqCmd(w2, 'reset'); scan(w2, 3);
  ok(seqState(w2).state === 'idle' && act(w2) === '' && !ev(w2, 'step').length, 'before the run: Reset → IDLE, nothing scanned');
}

// ======== F3: step mode with Next through a timeout step, then a timeout after step mode is off
{
  const w = world(PG(`SEQUENCE SEQ1 "Steps"
  STEP S0 INITIAL TIMEOUT 0.5s
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T >= 1s
  STEP S1 TIMEOUT 0.5s
  TRANSITION T1 FROM S1 TO S2 WHEN TRUE
  STEP S2 TIMEOUT 0.5s
  TRANSITION T2 FROM S2 TO S3 WHEN FALSE
  STEP S3
END_SEQUENCE`));
  seqCmd(w, 'stepOn'); run(w, 2);
  ok(act(w) === 'S0' && seqState(w).state === 'run', 'step mode: S0.T >= 1s is TRUE but held for Next, no alarm (2 s in a 0.5 s timeout step)');
  seqCmd(w, 'next'); scan(w);
  ok(act(w) === 'S1', 'Next: S0 → S1');
  run(w, 1); seqCmd(w, 'next'); scan(w); run(w, 1);
  ok(act(w) === 'S2' && seqState(w).state === 'run' && !ev(w, 'alarm').length, 'Next: S1 → S2; 1 s in S2 (timeout 0.5 s): still RUN, no alarm');
  seqCmd(w, 'stepOff'); scan(w);
  ok(seqState(w).state === 'fault' && ev(w, 'alarm').length === 1 && /S2/.test(ev(w, 'alarm')[0].msg), 'step mode off in an overdue step: the watchdog faults at once (S2)');
  seqCmd(w, 'stepOn'); seqCmd(w, 'start'); run(w, 2);
  ok(seqState(w).state === 'run' && ev(w, 'alarm').length === 1, 'Start from FAULT in step mode: RUN, the overdue step raises no second alarm');
}

// ======== R10-3: step time exact at odd scan times, and against DELAY
{
  const bad = [];
  for (const dt of [1 / 50, 1 / 30, 1 / 144, 0.013, 0.1, 1 / 60]) for (const T of [0.2, 0.25, 0.3, 0.5, 0.7, 1, 1.3, 1.5, 2, 3.9]) {
    const w = world(PG(`SEQUENCE SEQ1 "T"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN TRUE
  STEP S1
  TRANSITION T1 FROM S1 TO S2 WHEN S1.T >= ${T}s
  STEP S2
END_SEQUENCE
SEQUENCE SEQ2 "D"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN TRUE
  STEP S1
  TRANSITION T1 FROM S1 TO S2 DELAY ${T}s WHEN TRUE
  STEP S2
END_SEQUENCE`));
    const want = Math.ceil(T / dt - 1e-9);
    let k1 = -1, k2 = -1; scan(w, 2, dt); // S0 at scan 1, S1 at scan 2
    for (let k = 1; k < want + 5; k++) { scan(w, 1, dt); if (k1 < 0 && act(w, 0) === 'S2') k1 = k; if (k2 < 0 && act(w, 1) === 'S2') k2 = k; }
    if (k1 !== want || k2 !== want) bad.push(`dt ${+dt.toFixed(5)} T ${T}: S.T ${k1}, DELAY ${k2}, want ${want}`);
  }
  ok(!bad.length, 'S1.T >= T and DELAY T fire after exactly ceil(T / dt) scans for dt 1/50, 1/30, 1/144, 0.013, 0.1, 1/60 and ten times · ' + bad.slice(0, 8).join(' | '));
}
{
  // re-entry: S.T starts from 0 again each cycle, and the cycle time is exact
  const w = world(PG(`SEQUENCE SEQ1 "Loop" CYCLE S0
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN S0.T >= 0.5s
  STEP S1
  TRANSITION T1 FROM S1 TO S0 WHEN S1.T >= 0.5s
END_SEQUENCE`));
  run(w, 10.05);
  const c = seqState(w).charts[0].cycles;
  ok(c.n >= 9 && Math.abs(c.min - 1) < 1e-6 && Math.abs(c.max - 1) < 1e-6, 'a loop S0 (0.5 s) → S1 (0.5 s) → S0: every cycle exactly 1 s · ' + J(c));
}

// ======== R10-5: chart signals before the run
{
  const w = world(PANEL);
  ok(V(w, 'SEQ1.CYCLES') === 0 && V(w, 'SEQ1.CYCLE_T') === 0, 'before the run: SEQ1.CYCLES 0, SEQ1.CYCLE_T 0');
  ok(Number.isNaN(V(w, 'SEQ9.CYCLES')), 'an unknown chart: NaN (not 0) · ' + V(w, 'SEQ9.CYCLES'));
}
