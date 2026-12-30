// Agent C (tester), round 9: drive math (src/equipment/drives.js, src/simulation/drive.js) against the spec
// (A-spec-r9.md sections 2.1–2.6) and against real-world physics:
// - AC induction motor: the IEC table (frame, rated speed) for every power × poles, rated torque 9550·P / n, 60 Hz mains,
//   inverter 25 / 50 / 100 Hz (constant slip in rpm, torque halves at 2 × base), 1 Hz → 0 rpm, values off the table.
// - Stepper: rpm = 60 · f / (steps per rev · microsteps) for every microstep, 0.9°, 0 Hz; pull-out torque at nc, 2·nc.
// - Servo: rated torque by frame, constant power above rated speed; built-in gearbox stages / η.
// - Gearboxes: worm η table and interpolation, stages / typical η per kind at the boundaries, eff override.
// - Chains: statuses none / two / branch / order / ok, both tree directions, suppressed parts, servo built-in gearbox
//   first, gearboxes in series multiply ratios and efficiencies, output torque = T · i · η, per-gearbox speeds,
//   the worked check (376.99111843 mm/s, 93.5104 Nm), linear / rotary speeds, effP, part status / reports, warnings.
// - The duplicated tables of drive-geo.js agree with drives.js.
import { AC_FRAME, AC_TABLE, STEPPER, acData, stepData, servoData, servoGear, motorData, gearData, wormEta } from '../src/equipment/drives.js';
import * as G from '../src/equipment/drive-geo.js';
import { chainAt, chainOf, driveOf, effP, hostOf, partStatus, partReport, speedOf, chainWarnings } from '../src/simulation/drive.js';
import { newItem } from '../src/equipment/catalog.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= e, J = x => JSON.stringify(x);
const mk = (type, id, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = extra.name || id; if (parent) it.parent = { id: parent, mount: 'body' }; return Object.assign(it, extra); };
const finiteDeep = (o, path = '') => { const bad = []; const walk = (v, p) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(p); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p + '.' + k); }; walk(o, path); return bad; };

// ================================================================ AC induction motor
// The spec's table (2.1): [frame, rated rpm at 50 Hz] per power, for 2, 4 and 6 poles
const PW = [0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5];
const SPEC = {
  2: [['63', 2720], ['63', 2740], ['71', 2780], ['71', 2800], ['80', 2830], ['80', 2840], ['90S', 2860], ['90L', 2870], ['100L', 2880], ['112M', 2900], ['132S', 2910]],
  4: [['63', 1370], ['71', 1380], ['71', 1390], ['80', 1410], ['80', 1440], ['90S', 1445], ['90L', 1445], ['100L', 1450], ['100L', 1450], ['112M', 1460], ['132S', 1465]],
  6: [['71', 880], ['71', 900], ['80', 910], ['80', 920], ['90S', 930], ['90L', 940], ['100L', 945], ['112M', 950], ['132S', 960], ['132M', 960], ['132M', 965]],
};
{
  const bad = [];
  for (const poles of [2, 4, 6]) PW.forEach((P, k) => {
    const [fr, nr] = SPEC[poles][k], d = acData({ P, poles, hz: 50, vfd: 0, fo: 50 });
    const want = 9550 * P / nr;
    if (String(d.frame) !== fr || d.rpm !== nr || d.ratedRpm !== nr || !near(d.ratedTorque, want, 1e-12) || !near(d.torque, want, 1e-12) || d.syncRpm !== 6000 / poles || d.slip !== 6000 / poles - nr || d.power !== P)
      bad.push(`${P} kW ${poles}p: frame ${d.frame} rpm ${d.rpm} T ${d.ratedTorque}`);
    // drive-geo draws the same frame
    if (G.acFrame({ P, poles }) !== fr) bad.push(`drive-geo frame ${P} kW ${poles}p ${G.acFrame({ P, poles })} (want ${fr})`);
    // real-world sanity: rated slip of a small IE3 induction motor is 1 % to 10 % of synchronous speed
    const s = (6000 / poles - nr) / (6000 / poles); if (s < 0.01 || s > 0.15) bad.push(`${P} kW ${poles}p slip ${s}`);
  });
  ok(!bad.length, 'AC motor: every power × poles gives the spec\'s IEC frame and rated speed at 50 Hz DOL; rated torque = 9550·P / n; sync 6000 / poles; drive-geo draws the same frame; slips 1–15 % (small 6-pole motors slip most) · ' + bad.slice(0, 5).join(' | '));
  ok(J(Object.keys(AC_FRAME)) === J(Object.keys(G.AC_FRAME)) && Object.keys(AC_FRAME).every(k => J(AC_FRAME[k]) === J(G.AC_FRAME[k])), 'AC_FRAME of drives.js and drive-geo.js are the same table');
  ok(Object.keys(STEPPER).every(k => J(STEPPER[k]) === J(G.STEPPER[k])) && Object.keys(G.STEPPER).length === 7, 'STEPPER of drives.js and drive-geo.js are the same table');
  // AC_FRAME rows of the spec
  ok(J(AC_FRAME[80]) === J({ H: 80, D: 19, E: 40, AC: 160, L: 275, P5: 200, P14: 120, A: 125, B: 100 }) && J(AC_FRAME['132M']) === J({ H: 132, D: 38, E: 80, AC: 265, L: 495, P5: 300, P14: 200, A: 216, B: 178 }), 'AC_FRAME rows 80 and 132M as the spec (IEC 60072)');
}
{
  const base = { P: 0.75, poles: 4, hz: 50, vfd: 0, fo: 50 }, T50 = 9550 * 0.75 / 1440;
  const d50 = acData(base), d60 = acData({ ...base, hz: 60 });
  ok(d50.rpm === 1440 && near(d50.ratedTorque, 4.973958333, 1e-8), `0.75 kW 4-pole 50 Hz DOL: 1440 rpm, rated torque 4.974 Nm (${d50.rpm}, ${d50.ratedTorque})`);
  ok(d60.rpm === 1740 && d60.ratedRpm === 1740 && near(d60.ratedTorque, 9550 * 0.75 / 1740) && near(d60.torque, d60.ratedTorque), `60 Hz mains DOL: 1800 − 60 slip = 1740 rpm, rated torque 9550·P/1740 (${d60.rpm}, ${d60.ratedTorque})`);
  const v = f => acData({ ...base, vfd: 1, fo: f });
  ok(v(25).rpm === 690 && near(v(25).torque, T50), `VFD 25 Hz: 750 − 60 = 690 rpm, full rated torque below base (${v(25).rpm}, ${v(25).torque})`);
  ok(v(50).rpm === 1440 && near(v(50).torque, T50), 'VFD 50 Hz = DOL');
  ok(v(100).rpm === 2940 && near(v(100).torque, T50 / 2, 1e-12) && near(v(100).torque, 2.486979, 1e-6), `VFD 100 Hz: 2940 rpm, torque halves (field weakening) 2.487 Nm (${v(100).rpm}, ${v(100).torque})`);
  ok(v(1).rpm === 0 && Number.isFinite(v(1).torque), `VFD 1 Hz: sync 30 rpm < slip 60: 0 rpm, finite torque (${v(1).rpm})`);
  ok(v(120).rpm === 3540 && near(v(120).torque, T50 * 50 / 120), 'VFD 120 Hz (max): 3600 − 60 = 3540 rpm, torque × 50/120');
  // physics: mechanical power above base frequency stays ≈ rated (constant power region): T·ω at 100 Hz ≈ rated P
  const Pm = v(100).torque * v(100).rpm * 2 * Math.PI / 60 / 1000;
  ok(Pm > 0.75 && Pm < 0.75 * 2940 / 1440 / 2 * 1.0001 + 0.0001, `field weakening: power at 100 Hz = T·ω = ${Pm.toFixed(3)} kW ≈ rated 0.75 kW × (2940 / 2880)`);
  // VFD on a 60 Hz motor: base = 60
  const v60 = acData({ ...base, hz: 60, vfd: 1, fo: 120 });
  ok(v60.rpm === 3540 && near(v60.torque, 9550 * 0.75 / 1740 / 2), `60 Hz motor on an inverter at 120 Hz: 3540 rpm, half its 60 Hz rated torque (${v60.rpm}, ${v60.torque})`);
  ok(acData({ ...base, vfd: 1, fo: 35, P: 2.2 }).rpm === 1000, 'acm22vfd: 2.2 kW 4-pole VFD 35 Hz → 1050 − 50 = 1000 rpm');
  // values off the table fall back to the defaults (0.75 kW, 4 poles)
  const off = acData({ P: 0.2, poles: 8, hz: 55, vfd: 0 });
  ok(off.power === 0.75 && off.rpm === 1440 && String(off.frame) === '80', `off-table P 0.2 / 8 poles / 55 Hz fall back to 0.75 kW 4-pole 50 Hz (${off.power} ${off.rpm} ${off.frame})`);
  const strs = acData({ P: '1.5', poles: '2', hz: '60', vfd: '1', fo: '30' });
  ok(strs.power === 1.5 && strs.rpm === 1800 - 140 && finiteDeep(strs).length === 0, `params as strings (a hand-edited file): 1.5 kW 2-pole 60 Hz base, VFD 30 Hz → 1660 rpm (${strs.rpm})`);
}

// ================================================================ stepper
{
  const bad = [];
  for (const st of Object.keys(STEPPER)) for (const step of [1.8, 0.9]) for (const ms of [1, 2, 4, 8, 16, 32, 64, 128, 256]) for (const fp of [0, 0.5, 8, 100, 500]) {
    const d = stepData({ st, step, ms, fp }), spr = step === 1.8 ? 200 : 400, want = 60 * fp * 1000 / (spr * ms);
    if (!near(d.rpm, want, 1e-9 * Math.max(1, want)) || d.stepsPerRev !== spr || d.ratedTorque !== STEPPER[st].Th || d.maxRpm !== 4.5 * STEPPER[st].nc || !Number.isFinite(d.torque)) bad.push(`${st} ${step} ms${ms} fp${fp}: ${d.rpm} (want ${want})`);
    if (fp === 0 && (d.rpm !== 0 || d.torque !== STEPPER[st].Th)) bad.push(`${st} fp 0: rpm ${d.rpm} torque ${d.torque} (holding)`);
  }
  ok(!bad.length, 'stepper: rpm = 60 · pulses/s ÷ (steps/rev · microsteps) for 7 sizes × 1.8° / 0.9° × microsteps 1…256 × 0…500 kHz; 0 Hz stands with holding torque · ' + bad.slice(0, 5).join(' | '));
  const s23 = stepData({ st: '23L', step: 1.8, ms: 8, fp: 8 });
  ok(s23.rpm === 300 && near(s23.torque, 0.9 * 1.89 * 250 / 300, 1e-12) && near(s23.torque, 1.4175, 1e-12), `23L 1/8 step 8 kHz: 300 rpm, pull-out 1.4175 Nm (${s23.rpm}, ${s23.torque})`);
  ok(stepData({ st: '17M', step: 1.8, ms: 16, fp: 16 }).rpm === 300 && stepData({ st: '34S', step: 1.8, ms: 8, fp: 4 }).rpm === 150, 'step17 preset 300 rpm, step34 preset 150 rpm');
  // corner speed: 17S nc 300 rpm: full step 1 kHz = 300 rpm exactly → 0.9·Th; 2 kHz = 600 rpm (2·nc) → 0.45·Th
  const a = stepData({ st: '17S', step: 1.8, ms: 1, fp: 1 }), b = stepData({ st: '17S', step: 1.8, ms: 1, fp: 2 });
  ok(a.rpm === 300 && near(a.torque, 0.9 * 0.26) && b.rpm === 600 && near(b.torque, 0.45 * 0.26), `pull-out torque: at nc 0.9·Th (${a.torque}), at 2·nc half that (${b.torque})`);
  // 0.9° motor runs half as fast at the same pulse rate
  ok(stepData({ st: '23L', step: 0.9, ms: 8, fp: 8 }).rpm === 150, '0.9° (400 steps/rev) at 8 kHz, 1/8: 150 rpm');
  // physics: past maxRpm (4.5·nc) the torque is under 20 % of holding
  const fast = stepData({ st: '23L', step: 1.8, ms: 1, fp: 3.75 * 1.0001 + 0 });
  ok(fast.rpm > fast.maxRpm && fast.torque < 0.2 * 1.89, `past 4.5·nc (${fast.maxRpm} rpm) the pull-out torque is under 20 % of holding (${fast.torque.toFixed(4)} at ${fast.rpm.toFixed(1)} rpm)`);
  ok(finiteDeep(stepData({ st: 'xx', step: 2, ms: 0, fp: -5 })).length === 0 && stepData({ st: 'xx', step: 2, ms: 0, fp: -5 }).rpm === 0, 'stepper: unknown size / step / ms 0 / negative fp: finite, 0 rpm');
}

// ================================================================ servo
{
  const d = servoData({ F: 60, rpm: 3000 }), d2 = servoData({ F: 60, rpm: 4500 });
  ok(near(d.ratedTorque, 9550 * 0.4 / 3000) && near(d.ratedTorque, 1.27333, 1e-5) && near(d.torque, d.ratedTorque) && d.maxRpm === 6000, `servo 400 W: rated 1.273 Nm at 3000 rpm (${d.ratedTorque})`);
  ok(near(d2.torque, d.ratedTorque * 3000 / 4500), 'servo above rated speed: constant power (T × 3000 / 4500)');
  ok(servoData({ F: 130, rpm: 2000 }).ratedTorque === 9550 * 1.5 / 2000 && servoData({ F: 130, rpm: 2000 }).maxRpm === 3000 && servoData({ F: 100, rpm: 1 }).frame === 80 && servoData({ F: 45, rpm: 1 }).frame === 40, 'servo frames: 130 = 1.5 kW 2000 / 3000 rpm; F 100 → 80, F 45 → 40 (nearest)');
  ok(servoData({ F: 60, rpm: 0 }).rpm === 0 && near(servoData({ F: 60, rpm: 0 }).torque, d.ratedTorque), 'servo at 0 rpm: rated torque');
  ok(servoGear({ gb: 'none', ratio: 10 }) === null, 'servo without gearbox: no built-in stage');
  const g = r => servoGear({ gb: 'pl', ratio: r, F: 60 });
  ok(g(10).stages === 1 && g(10).efficiency === 0.97 && g(20).stages === 2 && g(20).efficiency === 0.94 && g(3).ratedTorque === 40 && servoGear({ gb: 'pl', ratio: 5, F: 130 }).ratedTorque === 550, 'servo built-in gearbox: ≤ 10 one stage 97 %, 20 / 50 two stages 94 %; rated 40 Nm (60), 550 Nm (130)');
  ok(motorData(mk('servo', 's', { F: 80, rpm: 1500 })).kind === 'servo' && motorData(mk('motor', 'm', { kind: 'step' })).kind === 'step' && motorData(mk('motor', 'm', {})).kind === 'ac' && motorData(mk('conveyor', 'c')) === null && motorData(null) === null, 'motorData by type and kind; null for others');
}

// ================================================================ gearboxes
{
  const W = [[5, .87], [30, .71], [35, .69], [100, .48], [150, .48], [1, .87], [3, .87], [7.5, .85], [12.5, .82], [90, .505]];
  const bad = W.filter(([i, e]) => !near(wormEta(i), e, 1e-12)).map(([i, e]) => `${i}: ${wormEta(i)} (want ${e})`);
  ok(!bad.length, 'worm η: 5 → .87, 30 → .71, 35 → .69 (between 30 and 40), 100 → .48, 150 → .48 (clamped), 1 / 3 → .87, 12.5 → .82, 90 → .505 · ' + bad.join(' | '));
  const gd = (kind, ratio, p = {}) => gearData(mk('gearbox', 'g', { kind, ratio, ...p }));
  const C = [
    ['pl', 3, 1, .97], ['pl', 10, 1, .97], ['pl', 11, 2, .94], ['pl', 100, 2, .94], ['pl', 101, 3, .91], ['pl', 1000, 3, .91],
    ['helical', 2, 1, .98], ['helical', 8, 1, .98], ['helical', 9, 2, .96], ['helical', 60, 2, .96], ['helical', 61, 3, .94],
    ['bevel', 5, 2, .96], ['bevel', 20, 2, .96], ['bevel', 21, 3, .94], ['bevel', 200, 3, .94],
    ['worm', 5, 1, .87], ['worm', 30, 1, .71], ['worm', 60, 1, .59], ['worm', 100, 1, .48],
  ];
  const b2 = C.map(([k, i, s, e]) => [k, i, s, e, gd(k, i)]).filter(([, , s, e, d]) => d.stages !== s || !near(d.efficiency, e, 1e-12) || !near(d.typicalEfficiency, e, 1e-12)).map(([k, i, s, e, d]) => `${k} ${i}: ${d.stages} st η ${d.efficiency} (want ${s}, ${e})`);
  ok(!b2.length, 'gearbox stages and typical η at the boundaries: pl 10 / 11 / 100 / 101, helical 8 / 9 / 60 / 61, bevel 20 / 21, worm by ratio · ' + b2.join(' | '));
  const ov = gd('pl', 10, { eff: 90 }), ov2 = gd('worm', 30, { eff: 100 }), ov3 = gd('pl', 10, { eff: 150 });
  ok(ov.efficiency === 0.9 && ov.typicalEfficiency === 0.97 && ov2.efficiency === 1 && ov3.efficiency <= 1, `eff override: 90 % → 0.9 (typical kept 0.97); 100 % → 1; 150 → clamped ≤ 1 (${ov3.efficiency})`);
  const tn = [['pl', 'F', [[42, 15], [60, 40], [90, 120], [115, 280], [142, 550]]], ['worm', 'a', [[30, 20], [40, 45], [50, 85], [63, 150], [75, 250], [90, 400], [110, 700]]],
    ['helical', 'sz', [[1, 85], [2, 200], [3, 400], [4, 820], [5, 1550]]], ['bevel', 'sz', [[1, 85], [2, 200], [3, 400], [4, 820], [5, 1550]]]];
  const b3 = []; for (const [k, key, rows] of tn) for (const [s, t] of rows) if (gd(k, 10, { [key]: s }).ratedTorque !== t) b3.push(`${k} ${key} ${s}: ${gd(k, 10, { [key]: s }).ratedTorque}`);
  ok(!b3.length, 'rated output torque by size for every kind (pl F, worm a, helical / bevel sz) · ' + b3.join(' | '));
  ok(gd('worm', 59.9).selfLocking === false && gd('worm', 60).selfLocking === true && gd('pl', 100).selfLocking === false, 'self-locking: worm from 60:1 only');
  ok(gd('worm', 4).inRange === false && gd('worm', 5).inRange && gd('worm', 101).inRange === false && gd('pl', 2.9).inRange === false && gd('helical', 2).inRange && gd('bevel', 4.9).inRange === false && gd('bevel', 200).inRange, 'usual ranges: worm 5–100, pl 3–1000, helical 2–300, bevel 5–200');
  const z = gd('xx', 0, { F: 61, eff: 'a' });
  ok(z.kind === 'pl' && z.ratio === 1 && finiteDeep(z).length === 0, `unknown kind, ratio 0, odd size / eff: a 1:1 planetary, all finite (${J(z)})`);
  ok(gd('pl', 17.33).ratio === 17.33 && gd('pl', 17.33).stages === 2, 'a catalogue ratio 17.33 is kept as typed (2 stages)');
}

// ================================================================ chains
const conv = (id = 'E', p = {}) => mk('conveyor', id, { drive: 'motor', drum: 100, ...p });
{
  // none / two / branch / order / ok
  const E = conv();
  const none = [E, mk('gearbox', 'g1', {}, 'E')];
  ok(chainOf(none, E).status === 'none' && chainOf(none, E).message === 'No motor in the chain' && effP(none, E).v === 0, 'gearbox only: none, "No motor in the chain", stands still');
  ok(chainOf([E], E).status === 'none' && /No motor drives it/.test(chainOf([E], E).message), 'nothing attached: none, "No motor drives it…"');
  const two = [E, mk('motor', 'm1', {}, 'E'), mk('motor', 'm2', {}, 'm1')];
  ok(chainOf(two, E).status === 'two' && chainOf(two, E).message === 'More than one motor in the chain' && driveOf(two, E).speed === 0, 'motor on a motor: two');
  const br1 = [E, mk('motor', 'm1', {}, 'E'), mk('gearbox', 'g1', {}, 'm1'), mk('gearbox', 'g2', {}, 'm1')];
  ok(chainOf(br1, E).status === 'branch' && chainOf(br1, E).message === 'Its drive parts do not form one chain', 'two gearboxes on one motor: branch');
  const br2 = [E, mk('motor', 'm1', {}, 'E'), mk('motor', 'm2', {}, 'E')];
  ok(chainOf(br2, E).status === 'branch' && /^2 drive parts are attached directly to it/.test(chainOf(br2, E).message), 'two motors directly on E: branch "2 drive parts are attached directly…"');
  const ord = [E, mk('gearbox', 'g1', {}, 'E'), mk('motor', 'm1', {}, 'g1'), mk('gearbox', 'g2', {}, 'm1')];
  ok(chainOf(ord, E).status === 'order' && chainOf(ord, E).message === 'The motor must be at one end of the chain' && driveOf(ord, E).outTorque === 0, 'gearbox → motor → gearbox: order, numbers 0');
  // ok, E → motor → g1 → g2 and E → g2 → g1 → motor give the same downstream order motor, g1, g2
  const A1 = [E, mk('motor', 'm', {}, 'E'), mk('gearbox', 'g1', { kind: 'pl', ratio: 5 }, 'm'), mk('gearbox', 'g2', { kind: 'helical', ratio: 4 }, 'g1')];
  const A2 = [E, mk('gearbox', 'g2', { kind: 'helical', ratio: 4 }, 'E'), mk('gearbox', 'g1', { kind: 'pl', ratio: 5 }, 'g2'), mk('motor', 'm', {}, 'g1')];
  const c1 = chainOf(A1, E), c2 = chainOf(A2, E);
  ok(c1.status === 'ok' && c2.status === 'ok' && J(c1.gears.map(g => g.id)) === '["g1","g2"]' && J(c2.gears.map(g => g.id)) === '["g1","g2"]', `both tree directions: downstream order motor → g1 → g2 (${c1.gears.map(g => g.id)} / ${c2.gears.map(g => g.id)})`);
  ok(c1.i === 20 && near(c1.eta, 0.97 * 0.98, 1e-15) && near(c1.eta, 0.9506, 1e-12) && c2.i === 20 && c2.eta === c1.eta, `pl 5 × helical 4 = 20, η .97 · .98 = .9506 (${c1.i}, ${c1.eta})`);
  ok(near(c1.outTorque, c1.motorTorque * 20 * 0.9506, 1e-9) && near(c1.outRpm, 1440 / 20) && J(c1) !== '' && J(c1.perGear.map(g => [g.id, g.inRpm, g.outRpm])) === J([['g1', 1440, 288], ['g2', 288, 72]]) && near(c1.perGear[0].outTorque, c1.motorTorque * 5 * 0.97) && near(c1.perGear[1].outTorque, c1.outTorque), 'per gearbox: g1 1440 → 288 rpm, T·5·.97; g2 288 → 72 rpm, T·20·.9506 = chain output');
  ok(J(c2.perGear) === J(c1.perGear) && c2.outTorque === c1.outTorque, 'E → g2 → g1 → motor: the same per-gearbox numbers as E → motor → g1 → g2');
}
{
  // the worked check of 2.5: 0.75 kW 4-pole 50 Hz DOL + planetary 20:1 (F 90) on a conveyor with drum 100
  const E = conv(), its = [E, mk('motor', 'm', {}, 'E'), mk('gearbox', 'g', { kind: 'pl', F: 90, ratio: 20 }, 'm')];
  const d = driveOf(its, E);
  ok(d.status === 'ok' && d.outRpm === 72 && near(d.speed, 376.99111843, 1e-8) && near(d.speed, 72 * Math.PI * 100 / 60, 1e-12), `worked check: 1440 rpm / 20 = 72 rpm, belt 72·π·100/60 = 376.99111843 mm/s (${d.speed})`);
  ok(near(d.outTorque, 93.5104, 1e-4) && near(d.outTorque, 9550 * 0.75 / 1440 * 20 * 0.94, 1e-12) && d.efficiency === 0.94 && d.ratio === 20, `worked check: output torque 93.5104 Nm (${d.outTorque})`);
  ok(d.motor === 'm' && J(d.gearboxes) === '["g"]' && d.unit === 'mm/s' && d.drum === 100 && J(d.warnings) === '[]', 'driveOf: motor, gearboxes, unit mm/s, drum, no warnings (120 Nm size 90)');
  // physics: power balance P_out = P_in · η (T·ω)
  const Pin = d.motorTorque * d.motorRpm, Pout = d.outTorque * d.outRpm;
  ok(near(Pout / Pin, 0.94, 1e-12), 'power balance: T_out·n_out = η · T_in·n_in');
  // the belt speed equals the drum surface speed (π·D·n)
  ok(near(effP(its, E).v, d.speed) && effP(its, E) !== E.p && effP(its, E).drum === 100, 'effP: a copy with v from the chain');
  // drive 'set': E.p itself, no driveOf
  const Es = conv('E', { drive: 'set', v: 150 }), its2 = [Es, ...its.slice(1)];
  ok(effP(its2, Es) === Es.p && driveOf(its2, Es) === null, 'Drive \'set\': effP returns E.p itself, driveOf null');
  // roller conveyor drum 48 (convRoll)
  ok(near(driveOf([conv('E', { drum: 48 }), ...its.slice(1)], conv('E', { drum: 48 })).speed, 72 * Math.PI * 48 / 60), 'drum 48: 72·π·48/60 mm/s');
  // a ratio change changes the speed as on a real machine (1 / i)
  const sp = r => driveOf([E, its[1], mk('gearbox', 'g', { kind: 'pl', F: 90, ratio: r }, 'm')], E).speed;
  ok(near(sp(10) / sp(40), 4, 1e-12) && near(sp(17.33), 1440 / 17.33 * Math.PI * 100 / 60, 1e-9), 'ratio 10 vs 40: 4× the speed; 17.33: 1440/17.33 rpm on the drum');
}
{
  // linear and rotary speeds
  const L = mk('linear', 'L', { drive: 'motor', lead: 10, mode: 'recip' }), its = [L, mk('motor', 'st', { kind: 'step', st: '23L', ms: 8, fp: 8 }, 'L')];
  const dl = driveOf(its, L);
  ok(dl.speed === 50 && dl.unit === 'mm/s' && dl.lead === 10 && effP(its, L).v === 50, `linear: stepper 300 rpm × lead 10 / 60 = 50 mm/s (${dl.speed})`);
  const R = mk('rotary', 'R', { drive: 'motor', itab: 10 }), itr = [R, mk('servo', 'sv', { F: 60, rpm: 3000, gb: 'none' }, 'R'), mk('gearbox', 'g', { kind: 'pl', F: 90, ratio: 50 }, 'sv')];
  const dr = driveOf(itr, R);
  ok(dr.speed === 36 && dr.unit === '°/s' && dr.itab === 10 && effP(itr, R).w === 36, `rotary: servo 3000 / 50 = 60 rpm → 6·60/10 = 36 °/s (${dr.speed})`);
  ok(speedOf(R, { status: 'ok', outRpm: 1 }) === 0.6, 'rotary: 1 rpm on a direct table = 6 °/s ÷ itab... itab 10 → 0.6 °/s');
}
{
  // servo built-in gearbox first, then an external one
  const E = conv(), sv = mk('servo', 'sv', { F: 60, gb: 'pl', ratio: 5, rpm: 3000 }, 'E'), g = mk('gearbox', 'g', { kind: 'helical', ratio: 4 }, 'sv');
  const c = chainOf([E, sv, g], E);
  ok(c.status === 'ok' && c.i === 20 && near(c.eta, 0.97 * 0.98) && J(c.perGear.map(p => [p.id, !!p.builtin, p.inRpm, p.outRpm])) === J([['sv', true, 3000, 600], ['g', false, 600, 150]]), `servo built-in 5:1 first, then helical 4:1: i 20, η .97·.98, 3000 → 600 → 150 rpm (${J(c.perGear.map(p => [p.id, p.inRpm, p.outRpm]))})`);
  const rep = partReport([E, sv, g], sv), rg = partReport([E, sv, g], g);
  ok(rep.ratio === 20 && rep.outRpm === 150 && J(rep.gearboxes) === '["g"]' && rg.inRpm === 600 && rg.outRpm === 150, 'servo report: ratio 20 (its gearbox included), out 150 rpm; gearbox report in 600 out 150');
  // servo with built-in gearbox mounted on the gearbox (E → g → servo): built-in still first
  const sv2 = mk('servo', 'sv', { F: 60, gb: 'pl', ratio: 5, rpm: 3000 }, 'g'), g2 = mk('gearbox', 'g', { kind: 'helical', ratio: 4 }, 'E');
  const c2 = chainOf([E, g2, sv2], E);
  ok(c2.status === 'ok' && J(c2.perGear.map(p => p.id)) === '["sv","g"]' && c2.outRpm === 150, 'E → gearbox → servo: the servo\'s built-in gearbox is still first');
}
{
  // suppressed and hidden parts
  const E = conv();
  const s1 = [E, mk('motor', 'm', {}, 'E', { sup: true }), mk('gearbox', 'g', {}, 'm')];
  ok(chainOf(s1, E).status === 'none' && hostOf(s1, s1[1]) === null && partStatus(s1, s1[2]) === 'free', 'a suppressed motor is in no chain: E has none; its gearbox is free (no host through a suppressed part)');
  const s2 = [E, mk('motor', 'm', {}, 'E'), mk('gearbox', 'g', { ratio: 10 }, 'm', { sup: true })];
  ok(chainOf(s2, E).status === 'ok' && chainOf(s2, E).i === 1 && chainOf(s2, E).outRpm === 1440, 'a suppressed gearbox drops out: motor alone, i 1');
  const s3 = [E, mk('motor', 'm', {}, 'E', { hidden: true }), mk('gearbox', 'g', { ratio: 10 }, 'm', { hidden: true })];
  ok(chainOf(s3, E).status === 'ok' && chainOf(s3, E).i === 10, 'hidden parts stay in the chain');
  const s4 = [E, mk('motor', 'm1', {}, 'E', { sup: true }), mk('motor', 'm2', {}, 'E')];
  ok(chainOf(s4, E).status === 'ok' && chainOf(s4, E).motor.id === 'm2', 'two motors on E, one suppressed: the other drives');
}
{
  // part status and reports
  const E = conv(), Es = conv('Es', { drive: 'set' }), base = mk('base', 'B');
  const its = [E, Es, base, mk('motor', 'm', {}, 'E'), mk('gearbox', 'g', { ratio: 10 }, 'm'),
    mk('motor', 'ms', {}, 'Es'), mk('motor', 'mf', {}, null), mk('gearbox', 'gf', { ratio: 4 }, 'mf'), mk('motor', 'mb', {}, 'B'), mk('gearbox', 'go', {}, null)];
  const by = id => its.find(i => i.id === id);
  ok(partStatus(its, by('m')) === 'driving' && partStatus(its, by('g')) === 'driving' && partStatus(its, by('ms')) === 'idle' && partStatus(its, by('mf')) === 'free' && partStatus(its, by('mb')) === 'free', 'part status: driving (on a motor-driven conveyor), idle (Drive set), free (on nothing; on a base)');
  const rf = partReport(its, by('mf')), rgf = partReport(its, by('gf'));
  ok(rf.status === 'free' && rf.drives === null && rf.outRpm === 360 && rgf.inRpm === 1440 && rgf.outRpm === 360 && rgf.motor === 'mf', 'a free gear motor still reports its output speed (1440 / 4 = 360 rpm)');
  const ro = partReport(its, by('go'));
  ok(ro.inRpm === null && ro.outRpm === null && ro.outTorque === null && ro.motor === null && ro.status === 'free', 'a lone gearbox: inRpm / outRpm / outTorque / motor null');
  const ri = partReport(its, by('ms'));
  ok(ri.status === 'idle' && ri.drives === 'Es' && ri.outRpm === 1440, 'motor on a Drive-set conveyor: idle, drives Es, chain numbers still computed');
  // a gearbox attached BEFORE the motor (E → g → m): report from the gearbox's point of view
  const its2 = [E, mk('gearbox', 'g', { ratio: 8, kind: 'helical' }, 'E'), mk('motor', 'm', {}, 'g')];
  const r2 = partReport(its2, its2[1]);
  ok(r2.status === 'driving' && r2.motor === 'm' && r2.inRpm === 1440 && r2.outRpm === 180 && r2.drives === 'E', 'gearbox attached before the motor (E → gearbox → motor): driving, in 1440 out 180');
  // chain error seen from a part
  const its3 = [E, mk('motor', 'm1', {}, 'E'), mk('motor', 'm2', {}, 'm1')];
  const r3 = partReport(its3, its3[2]);
  ok(partStatus(its3, its3[2]) === 'two' && r3.message === 'More than one motor in the chain' && r3.outRpm === null, 'a motor in a two-motor chain: status two, message, outRpm null');
  // no NaN in any report
  const all = [...its, ...its2, ...its3].filter(i => ['motor', 'gearbox'].includes(i.type));
  const nan = all.flatMap(p => finiteDeep(partReport(p.parent && p.parent.id === 'g' ? its2 : its, p), p.id));
  ok(!nan.length, 'no NaN / Infinity in any part report · ' + nan.join(','));
}
{
  // warnings (report only)
  const E = conv(), m = mk('motor', 'Motor', {}, 'E', { name: 'Motor' });
  const pl60 = [E, m, mk('gearbox', 'PL', { kind: 'pl', F: 60, ratio: 20 }, 'Motor', { name: 'PL' })];
  const w1 = driveOf(pl60, E).warnings;
  ok(w1.length === 1 && w1[0] === 'PL: up to 93.5 Nm at its output, above its rated 40 Nm (a bigger size or a smaller motor)', 'warning: PL60 at 93.5 Nm above its rated 40 Nm · ' + J(w1));
  const L = mk('linear', 'L', { drive: 'motor', lead: 10 }), st = mk('motor', 'Step', { kind: 'step', st: '34S', step: 1.8, ms: 1, fp: 1000 * 200 / 60000 }, 'L', { name: 'Step' });
  const w2 = driveOf([L, st], L).warnings;
  ok(w2.length === 1 && w2[0] === 'Step runs at 1000 rpm, past about 675 rpm its torque is under 20 % of holding: it may stall', 'warning: stepper 34S at 1000 rpm (max 675) · ' + J(w2));
  const wm = [E, mk('motor', 'Motor', {}, 'E', { name: 'Motor' }), mk('gearbox', 'Worm', { kind: 'worm', a: 110, ratio: 150 }, 'Motor', { name: 'Worm' })];
  const w3 = driveOf(wm, E).warnings;
  ok(w3.includes('Worm: ratio 150 is outside the usual range of a worm gearbox (5 to 100)'), 'warning: worm ratio 150 outside 5 to 100 · ' + J(w3));
  const sv = [E, mk('servo', 'Servo', { F: 60, rpm: 7000 }, 'E', { name: 'Servo' })];
  ok(driveOf(sv, E).warnings.includes('Servo runs at 7000 rpm, above its maximum 6000 rpm'), 'warning: servo at 7000 rpm (engine; the API refuses it)');
  // the warnings show in the parts' reports too
  ok(partReport(pl60, pl60[2]).warnings.length === 1 && partReport(pl60, pl60[1]).warnings.length === 1, 'the gearbox and motor reports carry the chain\'s warnings');
  // servo built-in gearbox over its rating: 1.5 kW frame 130 × 50:1 × .94 = 336.7 Nm < 550; frame 40 (0.1 kW) × 50 = 14.96 < 15; frame 60 × 50 → 59.8 > 40
  const sg = [E, mk('servo', 'Sv', { F: 60, gb: 'pl', ratio: 50, rpm: 3000 }, 'E', { name: 'Sv' })];
  ok(driveOf(sg, E).warnings.some(w => /^Sv gearbox: up to 59\.8 Nm at its output, above its rated 40 Nm/.test(w)), 'warning: a servo\'s built-in gearbox over its rated torque is named "<servo> gearbox" · ' + J(driveOf(sg, E).warnings));
  // no warnings for a sound chain
  ok(J(driveOf([E, m, mk('gearbox', 'g', { kind: 'pl', F: 90, ratio: 20 }, 'Motor')], E).warnings) === '[]', 'a sound chain has no warnings');
}
{
  // an empty / odd drive chain never gives NaN
  const E = conv('E', { drum: 'x' }), its = [E, mk('motor', 'm', { kind: 'ac', P: 'x', poles: 'y', hz: 'z', vfd: 1, fo: 'q' }, 'E'), mk('gearbox', 'g', { kind: 'zz', ratio: -3, eff: -1 }, 'm')];
  const d = driveOf(its, E);
  ok(finiteDeep({ ...d, drum: 0 }).length === 0 && finiteDeep(partReport(its, its[1])).length === 0 && finiteDeep(partReport(its, its[2])).length === 0 && Number.isFinite(effP(its, E).v), 'odd params (strings, negative ratio, eff -1, vfd with fo "q"): every computed number finite (the drum key echoes the param as given) · ' + J(d));
  const L = mk('linear', 'L', { drive: 'motor', lead: 0 }), d2 = driveOf([L, mk('motor', 'm', {}, 'L')], L);
  ok(Number.isFinite(d2.speed), `lead 0 (a hand-edited file): speed finite (${d2.speed})`);
}
{
  // chainAt from a free root and both directions; a cycle in a hand-made file terminates
  const a = mk('motor', 'a', {}, 'b'), b = mk('gearbox', 'b', { ratio: 3 }, 'a');
  const c = chainAt([a, b], a);
  ok(c && ['ok', 'none', 'two', 'order', 'branch'].includes(c.status), `a parent cycle (motor ↔ gearbox) terminates (${c.status})`);
  ok(hostOf([a, b], a) === null, 'hostOf a parent cycle terminates (null)');
  ok(J(chainWarnings({ status: 'none', path: [], stages: [], perGear: [] })) === '[]', 'no warnings for an empty chain');
}
