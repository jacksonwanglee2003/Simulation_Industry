// Agent C (tester), round 10: performance of the program scan (spec §5, §14 t61), Node World:
// - a line of 4 conveyors with 8 photo eyes, 4 air cylinders, 4 Triggered tables and 4 pushers; a program of 4 charts
//   × 30 steps reading 40 signals (transitions on sensors, rod positions, table states, step times) and writing
//   variables: 600 s simulated cost at most 15 % more than the same line without the program (the two lines run side
//   by side in alternating 5 s chunks, so machine load hits both alike; the median of 3 such rounds);
// - the same program writing the equipment (N / P on cylinders, conveyors, tables, pushers) runs 600 s with its
//   cycles counted and no alarm (time reported);
// - no heap growth over 500 s of program run beyond the events array (events cleared as they come; gc before / after);
// - mech-budget: the air cylinder, gripper and cup rows are all within the GPU budget (no OVER, no NaN).
import * as THREE from 'three';
import v8 from 'v8';
import vm from 'vm';
import { execFileSync } from 'child_process';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { textToProg } from '../src/simulation/prog-text.js';
import { seqState } from '../src/simulation/seq.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
v8.setFlagsFromString('--expose-gc'); const gc = vm.runInNewContext('gc');
const DT = 1 / 60;
const mk = (type, id, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = id; it.pos = extra.pos || [0, 0, 0]; it.rot = [0, 0, 0]; if (parent) it.parent = { id: parent, mount: extra.mount || 'body' }; return it; };
const LINE = () => {
  const out = [];
  for (let k = 0; k < 4; k++) {
    out.push(mk('conveyor', 'cv' + k, { L: 2000, W: 300, v: 250, feed: 2, end: 'remove' }, null, { pos: [0, k * 1200, 0] }));
    out.push(mk('sensor', 'pa' + k, { kind: 'diffuse' }, 'cv' + k, { mount: 'belt', pos: [-300, 0, 0] }), mk('sensor', 'pb' + k, { kind: 'diffuse' }, 'cv' + k, { mount: 'belt', pos: [500, 0, 0] }));
    out.push(mk('aircyl', 'cy' + k, { S: 100, v: 400 }, null, { pos: [2000, k * 1200, 0] }));
    out.push(mk('rotary', 'rt' + k, { mode: 'trig', step: 90 }, null, { pos: [3500, k * 1200, 0] }));
    out.push(mk('pusher', 'pu' + k, { S: 200 }, null, { pos: [-2000, k * 1200, 0] }));
  }
  return out;
};
// 4 charts × 30 steps; write: 'var' (variables only) or 'eq' (the equipment)
function program(write) {
  const L = ['PROGRAM AUTO', 'VAR'];
  for (let k = 0; k < 4; k++) L.push(`  b${k} : BOOL;`, `  n${k} : INT;`);
  L.push('END_VAR');
  for (let k = 0; k < 4; k++) {
    const k1 = k + 1, k2 = ((k + 1) % 4) + 1;
    L.push(`SEQUENCE SEQ${k1} "Station ${k1}" CYCLE S0`);
    for (let i = 0; i < 30; i++) {
      L.push(`  STEP S${i}${i === 0 ? ' INITIAL' : ''}${i % 10 === 5 ? ' TIMEOUT 30s' : ''}`);
      if (write === 'var') L.push(`    N b${k}`, ...(i % 5 === 0 ? [`    INC n${k}`] : []));
      else {
        const o = [`CV${k1}.RUN`, `CYL${k1}.EXT`, `PU${k1}.EXT`][i % 3];
        L.push(`    N ${o}`);
        if (i % 6 === 0) L.push(`    P RT${k1}.INDEX`);
        if (i % 5 === 0) L.push(`    INC n${k}`);
      }
      const cond = [`S${i}.T >= 0.2s OR PE${2 * k + 1}.ON AND CYL${k1}.AT_EXT`, `S${i}.T > 0.15s AND (RT${k1}.INPOS OR NOT PE${2 * k + 2}.ON) OR CYL${k2}.POS > 50 AND S${i}.T > 0.3s`,
        `RE(PE${2 * k + 1}.ON) OR S${i}.T > 0.25s AND NOT OP.STOP AND SEQ${k2}.S3.T >= 0.0s`, `(PU${k1}.AT_RET OR PU${k1}.AT_EXT) AND S${i}.T > 0.1s OR SYS.T < 0.0s OR CV${k1}.SPEED > 1000.0`][i % 4];
      L.push(`  TRANSITION T${i} FROM S${i} TO S${(i + 1) % 30} WHEN ${cond}`);
    }
    L.push('END_SEQUENCE', '');
  }
  const r = textToProg(L.join('\n'), null);
  if (r.errors.length) throw new Error(JSON.stringify(r.errors.slice(0, 3)));
  return r.prog;
}
const world = prog => { const w = new World(new THREE.Scene()); w.doc = { items: LINE(), logic: [], mates: [], ...(prog ? { prog } : {}) }; w.rebuild(); return w; };
function timed(prog, sec) {
  const w = world(prog ? JSON.parse(JSON.stringify(prog)) : null), n = Math.round(sec / DT), t0 = process.hrtime.bigint();
  for (let k = 0; k < n; k++) { w.step(DT); if (w.events.length > 5000) w.events.length = 0; }
  return { ms: Number(process.hrtime.bigint() - t0) / 1e6, w };
}

// ======== cost of the scan
{
  const pv = program('var');
  timed(null, 30); timed(pv, 30); // warm up
  // both lines live side by side and run in alternating 5 s chunks (the order flips each chunk), 600 s each: a slow
  // spell of the machine hits both alike; three such rounds, the median ratio is the cost
  const ratios = [], tb = [], tp = [];
  const chunk = (w, n) => { const t0 = process.hrtime.bigint(); for (let k = 0; k < n; k++) { w.step(DT); if (w.events.length > 5000) w.events.length = 0; } return Number(process.hrtime.bigint() - t0) / 1e6; };
  for (let r = 0; r < 3; r++) {
    const wb = world(null), wp = world(JSON.parse(JSON.stringify(pv))), n = Math.round(5 / DT);
    let sb = 0, sp = 0;
    for (let c = 0; c < 120; c++) { if (c % 2) { sp += chunk(wp, n); sb += chunk(wb, n); } else { sb += chunk(wb, n); sp += chunk(wp, n); } }
    tb.push(sb); tp.push(sp); ratios.push(sp / sb);
  }
  const k = [0, 1, 2].sort((x, y) => ratios[x] - ratios[y])[1], ratio = ratios[k], b = tb[k], p = tp[k];
  ok(ratio <= 1.15, `600 s of a line with 20 components: ${b.toFixed(0)} ms without a program, ${p.toFixed(0)} ms with 4 charts × 30 steps reading 40 signals (+${((ratio - 1) * 100).toFixed(1)} %, budget 15 %; median of 3 rounds, run side by side in alternating 5 s chunks: ${ratios.map(x => '+' + ((x - 1) * 100).toFixed(1) + ' %').join(', ')})`);
  const pe = program('eq'), r = timed(pe, 600), st = seqState(r.w);
  const cyc = st.charts.map(c => c.cycles.n);
  ok(st.state === 'run' && cyc.every(n => n > 10) && st.charts.every(c => !c.alarm), `the same program writing the equipment: 600 s in ${r.ms.toFixed(0)} ms (${(600000 / r.ms).toFixed(0)}× real time), cycles ${cyc.join(' / ')}, no alarm`);
}

// ======== no heap growth
{
  const w = world(program('eq'));
  const n = Math.round(100 / DT);
  for (let k = 0; k < n; k++) { w.step(DT); w.events.length = 0; }
  gc(); gc(); const h0 = process.memoryUsage().heapUsed;
  for (let k = 0; k < 5 * n; k++) { w.step(DT); w.events.length = 0; }
  gc(); gc(); const h1 = process.memoryUsage().heapUsed;
  ok(h1 - h0 < 1.5e6, `heap after 100 s and after 600 s of the run (events cleared as they come): +${((h1 - h0) / 1024).toFixed(0)} KB (under 1.5 MB)`);
}

// ======== mech budget of the actuators
{
  const out = execFileSync(process.execPath, ['scripts/mech-budget.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const rows = out.split('\n').filter(l => /\s(aircyl|gripper|cup)\s/.test(l));
  ok(rows.length > 30 && rows.every(l => l.startsWith('ok ')), `mech-budget: ${rows.length} rows of air cylinder, gripper and cup models, all within the budget, no NaN · ` + rows.filter(l => !l.startsWith('ok ')).slice(0, 3).join(' | '));
}
