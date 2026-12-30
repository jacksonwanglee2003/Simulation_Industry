// Agent C (tester), round 10: the signals of each mechanism and the actuators (src/simulation/mech-io.js,
// actuators.js, world.js; spec §3.2, §6), on a Node World:
// - the signal table of every type and sensor kind (names, dir, type, mode, PLC class) as §3.2 lists them;
// - air cylinder, single solenoid (EXT level, the spring returns it, release retracts) and double solenoid (EXT / RET
//   rising edges, both on holds, release holds), stroke time S / v (±1 scan), AT_EXT / AT_RET / POS / BUSY, a reed
//   switch (cylsw) on a moved cylinder reads as AT_*;
// - gripper: jaw time tj, the gap window (a part too wide: no pick; too narrow: the jaws close fully, HOLD FALSE),
//   the finger zone height, CLOSED / OPENED / HOLD, opening releases, a double solenoid gripper (CLOSE / OPEN edges);
// - vacuum cup: picks a part its lip touches within 3 mm (a bellows cup more) after 0.1 s, not at 4 mm, not tilted
//   more than 25°; VAC off releases (place event, onto a conveyor under it or left in place);
// - pick and place through the attach tree: a gripper on the rod end of an air cylinder turned rod-down on a
//   Triggered axis carriage picks a box from a stopped conveyor and places it on a second conveyor (event place to
//   conveyor 2); the box follows the rod and the carriage (world positions);
// - rotary INDEX / GOTO / HOME / STATION / INPOS / BUSY (N for 90° = 4, 45° = 8, 100° → 4), linear GO / TARGET (clamped)
//   / GO_A / GO_B / AT_A / AT_B / POS / INPOS, conveyor SPEED (belt travel) and its release, RUNNING, pusher EXT hold
//   and retract, camera TRIG / DONE / OK / NG / COUNT, motor RPM;
// - the models at rest are those of b2fefd2 (mesh count, world bounding box: test/fixtures/r10-base-b2fefd2.json).
import fs from 'fs';
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { SIG_TYPES, signalsOf, readSig, writeSig, tagPrefix, rotStations, sigProblems } from '../src/simulation/mech-io.js';
import { cylPos, gripGap } from '../src/simulation/actuators.js';
import { gripDims, cupDims } from '../src/equipment/builders/mech.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x);
const DT = 1 / 60;
const mk = (type, id, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = id; it.pos = extra.pos || [0, 0, 0]; it.rot = extra.rot || [0, 0, 0]; if (parent) it.parent = { id: parent, mount: extra.mount || 'body' }; return it; };
const world = items => { const w = new World(new THREE.Scene()); w.doc = { items, logic: [], mates: [] }; w.rebuild(); w.root.updateMatrixWorld(true); return w; };
const scan = (w, n = 1) => { for (let k = 0; k < n; k++) w.step(DT); };
const run = (w, s) => scan(w, Math.round(s / DT));
const R = (w, id, s) => readSig(w, w.item(id), s);
const W = (w, id, s, v) => writeSig(w, w.item(id), s, v);
const wpos = (w, id) => { const g = w.rt.get(id).g; g.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(g.matrixWorld); };
const ev = (w, kind) => w.events.filter(e => e.kind === kind);
// scans until f() is true (max n), the count
const until = (w, f, n = 2000) => { for (let k = 1; k <= n; k++) { scan(w); if (f()) return k; } return -1; };

// ======== the signal tables (§3.2)
{
  const T = t => SIG_TYPES[t].map(d => `${d.sig}:${d.dir}:${d.type}:${d.mode || ''}:${d.phys || ''}`).join(' ');
  const want = {
    conveyor: 'RUN:out:BOOL:level:dq SPEED:out:REAL:setpoint:aq RUNNING:in:BOOL::',
    rotary: 'INDEX:out:BOOL:pulse:dq GOTO:out:BOOL:pulse: STATION_SP:out:INT:setpoint: HOME:out:BOOL:pulse: INPOS:in:BOOL::di BUSY:in:BOOL:: STATION:in:INT::',
    linear: 'GO_A:out:BOOL:pulse:dq GO_B:out:BOOL:pulse:dq TARGET:out:REAL:setpoint: GO:out:BOOL:pulse: AT_A:in:BOOL::di AT_B:in:BOOL::di INPOS:in:BOOL:: BUSY:in:BOOL:: POS:in:REAL::',
    aircyl: 'EXT:out:BOOL:level:dq RET:out:BOOL:level:dq AT_EXT:in:BOOL::di AT_RET:in:BOOL::di POS:in:REAL:: BUSY:in:BOOL::',
    pusher: 'FIRE:out:BOOL:pulse: EXT:out:BOOL:level:dq AT_EXT:in:BOOL:: AT_RET:in:BOOL:: BUSY:in:BOOL::',
    gripper: 'CLOSE:out:BOOL:level:dq OPEN:out:BOOL:level:dq CLOSED:in:BOOL::di OPENED:in:BOOL::di HOLD:in:BOOL::',
    cup: 'VAC:out:BOOL:level:dq HOLD:in:BOOL::di',
    camera: 'TRIG:out:BOOL:pulse:dq DONE:in:BOOL::di OK:in:BOOL::di NG:in:BOOL::di COUNT:in:INT::',
    motor: 'RPM:in:REAL::', servo: 'RPM:in:REAL::',
  };
  const bad = Object.entries(want).filter(([t, s]) => T(t) !== s).map(([t]) => `${t}: ${T(t)}`);
  ok(!bad.length, 'signal tables of conveyor, rotary, linear, aircyl, pusher, gripper, cup, camera, motor, servo as §3.2 (sig, dir, type, mode, PLC class) · ' + bad.join(' | '));
  const S = k => signalsOf({ type: 'sensor', p: { kind: k } }).map(d => `${d.sig}:${d.type}:${d.phys || ''}`).join(' ');
  const ws = {
    diffuse: 'ON:BOOL:di NG:BOOL: OK:BOOL: COUNT:INT:', ultra: 'ON:BOOL:di VALUE:REAL:ai NG:BOOL: OK:BOOL: COUNT:INT:', laser: 'ON:BOOL:di VALUE:REAL:ai NG:BOOL: OK:BOOL: COUNT:INT:',
    curtain: 'ON:BOOL:di VALUE:REAL: NG:BOOL: OK:BOOL: COUNT:INT:', encoder: 'ON:BOOL: VALUE:INT: COUNT:INT:', cylsw: 'ON:BOOL:di COUNT:INT:', limit: 'ON:BOOL:di NG:BOOL: OK:BOOL: COUNT:INT:',
  };
  const bs = Object.entries(ws).filter(([k, s]) => S(k) !== s).map(([k]) => `${k}: ${S(k)}`);
  ok(!bs.length, 'sensor signals per kind: ON (di, encoder none), VALUE (ultra / laser ai REAL, curtain REAL, encoder INT), NG / OK (not encoder, cylsw), COUNT · ' + bs.join(' | '));
  ok(['base', 'post', 'gearbox', 'light', 'product', 'plc', 'ipc', 'cad', 'custom', 'part'].every(t => signalsOf({ type: t, p: {} }).length === 0 && tagPrefix({ type: t, p: {} }) === null), 'no signals and no tag for base, post, gearbox, light, product, plc, ipc, cad, custom, part');
  ok(rotStations({ step: 90 }) === 4 && rotStations({ step: 45 }) === 8 && rotStations({ step: 100 }) === 4 && rotStations({ step: 360 }) === 1 && rotStations({ step: 0 }) >= 1, 'rotary stations N = round(360 / step): 90° 4, 45° 8, 100° 4, 360° 1');
  ok(sigProblems(mk('linear', 'a', { mode: 'recip' }), 'GO_A', 'AX1')[0].msg === 'AX1 is not in Triggered mode (Motion type), so it does not move' && !sigProblems(mk('linear', 'a', { mode: 'trig' }), 'GO_A', 'AX1').length && !sigProblems(mk('linear', 'a', { mode: 'recip' }), 'POS', 'AX1').length,
    'sigProblems: an output of a non-Triggered axis warns; inputs never');
}

// ======== air cylinder: single and double solenoid
{
  const w = world([mk('aircyl', 'm', { valve: 'mono', S: 100, v: 250 }), mk('aircyl', 'b', { valve: 'bi', S: 160, v: 400, ext: 1 }), mk('sensor', 'rs', { kind: 'cylsw', at: 'B', tol: 3 }, 'm'), mk('sensor', 'ra', { kind: 'cylsw', at: 'A', tol: 3 }, 'm')]);
  scan(w);
  ok(R(w, 'm', 'AT_RET') === 1 && R(w, 'm', 'AT_EXT') === 0 && R(w, 'm', 'POS') === 0 && R(w, 'b', 'AT_EXT') === 1 && R(w, 'b', 'POS') === 160 && R(w, 'm', 'BUSY') === 0 && !w.cyl.size,
    'at rest: the rod as built (Retracted 0, Extended S), nothing in w.cyl');
  W(w, 'm', 'EXT', 1);
  scan(w, 12); const busy = R(w, 'm', 'BUSY'), mid = R(w, 'm', 'POS');
  const n = 12 + until(w, () => R(w, 'm', 'AT_EXT') === 1);
  ok(Math.abs(n * DT - (100 - 1) / 250) <= DT + 1e-9 && busy === 1 && Math.abs(mid - 50) < 1e-6, `single solenoid EXT: BUSY and 50 mm after 0.2 s, AT_EXT after ${n} scans (stroke 100 mm − 1 mm window at 250 mm/s = 0.396 s ± 1 scan)`);
  run(w, 0.1);
  ok(R(w, 'm', 'POS') === 100 && R(w, 'm', 'BUSY') === 0 && w.sens.get('rs').on && !w.sens.get('ra').on, 'full stroke: POS 100, BUSY FALSE; the reed switch at B is ON, the one at A OFF');
  W(w, 'm', 'EXT', 0); scan(w, 6);
  const p1 = R(w, 'm', 'POS');
  ok(Math.abs(p1 - (100 - 250 * 6 * DT)) < 1e-6 && R(w, 'm', 'AT_EXT') === 0 && !w.sens.get('rs').on, 'EXT FALSE: the spring returns it at the rod speed (75 mm after 0.1 s), the reed switch at B OFF · ' + p1);
  W(w, 'm', 'EXT', 1); scan(w, 3);
  ok(R(w, 'm', 'POS') > p1, 'EXT again mid-stroke: it extends from where it is');
  W(w, 'm', 'EXT', null); run(w, 0.6);
  ok(R(w, 'm', 'POS') === 0 && R(w, 'm', 'AT_RET') === 1 && w.sens.get('ra').on && R(w, 'm', 'EXT') === 0, 'release (program Reset): a single solenoid cylinder retracts; the reed switch at A ON');
  // double solenoid
  W(w, 'b', 'RET', 1); scan(w);
  W(w, 'b', 'RET', 0);
  const nb = until(w, () => R(w, 'b', 'AT_RET') === 1);
  ok(Math.abs((nb + 1) * DT - (160 - 1) / 400) <= DT + 1e-9, `double solenoid: a rising edge on RET retracts it and it keeps going with RET off (AT_RET after ${nb + 1} scans ≈ 159 / 400 s)`);
  W(w, 'b', 'EXT', 1); scan(w, 6); W(w, 'b', 'RET', 1); const hold = R(w, 'b', 'POS'); scan(w, 6);
  ok(Math.abs(R(w, 'b', 'POS') - hold - 400 * 6 * DT) < 1e-6, 'both coils on: the valve stays where it was (still extending)');
  W(w, 'b', 'EXT', 0); scan(w, 3); const rp = R(w, 'b', 'POS'); scan(w, 3);
  ok(R(w, 'b', 'POS') < rp, 'EXT off with RET on: coil 12 alone, it retracts');
  W(w, 'b', 'RET', 0); W(w, 'b', 'EXT', 1); scan(w, 3); W(w, 'b', 'EXT', null); const x0 = R(w, 'b', 'POS'); scan(w, 6);
  ok(R(w, 'b', 'POS') > x0 && R(w, 'b', 'EXT') === 0, 'release on a double solenoid: both coils off, it holds its direction (keeps extending)');
  const w2 = world([mk('aircyl', 'c', { S: 200, ext: 1 }), mk('sensor', 'rb', { kind: 'cylsw', at: 'B', tol: 3 }, 'c')]);
  run(w2, 2);
  ok(cylPos(w2, w2.item('c')) === 200 && w2.sens.get('rb').on && !w2.cyl.size, 'a cylinder no program writes stays still in a run (Extended: reed switch at B ON)');
}

// ======== gripper
{
  const gp = { bore: 16, Lf: 30, open: 1, tj: 0.3 }, g = gripDims(gp), s = g.s, Z0 = s.h + g.Lf + 5;
  const box = (id, L, z = 0) => mk('product', id, { L, W: 20, H: 30 }, null, { pos: [0, 0, z] });
  const mid = (g.gO + g.gC) / 2;
  const w = world([mk('gripper', 'g', gp, null, { pos: [0, 0, Z0] }), box('p', mid)]);
  ok(R(w, 'g', 'OPENED') === 1 && R(w, 'g', 'CLOSED') === 0 && R(w, 'g', 'HOLD') === 0 && gripGap(w, w.item('g')) === g.gO, `at rest: OPENED (gap gO ${g.gO} mm, closed gap ${g.gC} mm)`);
  W(w, 'g', 'CLOSE', 1);
  const n = until(w, () => R(w, 'g', 'HOLD') === 1, 200);
  const tWant = (g.gO - mid) / (s.s / 0.3);
  ok(n > 0 && Math.abs(n * DT - tWant) <= DT + 1e-9 && R(w, 'g', 'CLOSED') === 1 && w.item('p').parent && w.item('p').parent.id === 'g' && w.item('p').held === 'g',
    `CLOSE on a part ${mid} mm wide: the jaws stop on it after ${(n * DT).toFixed(3)} s (gap change / (stroke / tj) = ${tWant.toFixed(3)} s), HOLD and CLOSED, the part is the gripper's child`);
  const pk = ev(w, 'pick');
  ok(pk.length === 1 && J(Object.keys(pk[0]).sort()) === J(['id', 'kind', 'product', 't']) && pk[0].id === 'g' && pk[0].product === 'p', 'a pick event { t, kind, id: tool, product }');
  const before = wpos(w, 'p');
  W(w, 'g', 'CLOSE', 0); scan(w);
  const pl = ev(w, 'place');
  ok(R(w, 'g', 'HOLD') === 0 && pl.length === 1 && pl[0].to === null && !w.item('p').parent && wpos(w, 'p').distanceTo(before) < 1e-6 && !('held' in w.item('p')), 'CLOSE off (single solenoid): the jaws open and release it at once; no carrier under it: left in place (place to null, same world position)');
  const t0 = until(w, () => R(w, 'g', 'OPENED') === 1, 200);
  ok(Math.abs(t0 * DT - (g.gO - mid) / (s.s / 0.3)) <= 2 * DT, 'OPENED when the jaws are fully open again');
  // too wide, too narrow, finger zone
  const w2 = world([mk('gripper', 'g', gp, null, { pos: [0, 0, Z0] }), box('p', g.gO + 2)]);
  W(w2, 'g', 'CLOSE', 1); const n2 = until(w2, () => R(w2, 'g', 'CLOSED') === 1, 200);
  ok(R(w2, 'g', 'HOLD') === 0 && !w2.item('p').parent && Math.abs(n2 * DT - 0.3) <= DT + 1e-9 && gripGap(w2, w2.item('g')) === g.gC, 'a part wider than the open gap: no pick, the jaws close fully in tj (0.3 s), HOLD FALSE');
  const w3 = world([mk('gripper', 'g', gp, null, { pos: [0, 0, Z0] }), box('p', Math.max(1, g.gC - 1))]);
  W(w3, 'g', 'CLOSE', 1); run(w3, 0.5);
  ok(R(w3, 'g', 'HOLD') === 0 && R(w3, 'g', 'CLOSED') === 1 && !w3.item('p').parent, 'a part narrower than the closed gap: no pick, CLOSED, HOLD FALSE');
  const w4 = world([mk('gripper', 'g', gp, null, { pos: [0, 0, Z0 + g.Lf + 30] }), box('p', mid)]);
  W(w4, 'g', 'CLOSE', 1); run(w4, 0.5);
  ok(R(w4, 'g', 'HOLD') === 0 && !w4.item('p').parent, 'a part below the fingers (out of the finger zone): no pick');
  const w5 = world([mk('gripper', 'g', gp, null, { pos: [0, 0, 27.5 + s.h + g.Lf] }), box('p', mid)]);
  W(w5, 'g', 'CLOSE', 1); run(w5, 0.5);
  ok(R(w5, 'g', 'HOLD') === 0, 'fingers overlapping the part by 2.5 mm only (< min(5, Lf/2)): no pick');
  const w6 = world([mk('gripper', 'g', gp, null, { pos: [0, 0, 24 + s.h + g.Lf] }), box('p', mid)]);
  W(w6, 'g', 'CLOSE', 1); run(w6, 0.5);
  ok(R(w6, 'g', 'HOLD') === 1, 'overlapping by 6 mm: picked');
  // custom finger opening fo
  const gf = gripDims({ ...gp, fo: 80 });
  ok(gf.gO === 80 && Math.abs(gf.gC - (80 - s.s)) < 1e-9, `Finger opening 80: open gap 80, closed gap 80 − jaw stroke (${gf.gC})`);
  const w7 = world([mk('gripper', 'g', { ...gp, fo: 80 }, null, { pos: [0, 0, Z0] }), box('p', 78)]);
  W(w7, 'g', 'CLOSE', 1); run(w7, 0.5);
  const w8 = world([mk('gripper', 'g', { ...gp, fo: 80 }, null, { pos: [0, 0, Z0] }), box('p', mid)]);
  W(w8, 'g', 'CLOSE', 1); run(w8, 0.5);
  ok(R(w7, 'g', 'HOLD') === 1 && R(w8, 'g', 'HOLD') === 0, 'with fo 80 a 78 mm part is picked and the standard-size part is not (closes fully)');
  // double solenoid gripper
  const w9 = world([mk('gripper', 'g', { ...gp, valve: 'bi' }, null, { pos: [0, 0, Z0] }), box('p', mid)]);
  W(w9, 'g', 'CLOSE', 1); scan(w9); W(w9, 'g', 'CLOSE', 0); run(w9, 0.5);
  ok(R(w9, 'g', 'HOLD') === 1, 'double solenoid gripper: a CLOSE edge closes and it stays closed with CLOSE off');
  W(w9, 'g', 'OPEN', 1); scan(w9);
  ok(R(w9, 'g', 'HOLD') === 0 && ev(w9, 'place').length === 1, 'an OPEN edge opens and releases');
  const wr = world([mk('gripper', 'g', { ...gp, open: 0 })]);
  run(wr, 1);
  ok(R(wr, 'g', 'CLOSED') === 1 && R(wr, 'g', 'OPENED') === 0 && !wr.grip.size, 'a gripper built Closed and never written reads CLOSED and stays still');
}

// ======== vacuum cup
{
  const cp = { D: 30, style: 'flat', hl: 40 }, c = cupDims(cp), lip = c.m * 1.2 + c.hl + c.hc;
  const mkw = (gap, o = {}) => world([mk('cup', 'v', o.p || cp, null, { pos: [0, 0, 30 + lip + gap], rot: o.rot || [0, 0, 0] }), mk('product', 'p', { L: 60, W: 60, H: 30 }, null, { pos: [o.dx || 0, 0, 0] })]);
  const w = mkw(2);
  W(w, 'v', 'VAC', 1);
  const n = until(w, () => R(w, 'v', 'HOLD') === 1, 60);
  ok(Math.abs(n * DT - 0.1) <= DT + 1e-9 && w.item('p').parent.id === 'v' && ev(w, 'pick').length === 1, `VAC on, lip 2 mm above the top face: HOLD after ${(n * DT).toFixed(3)} s (0.1 s seal), picked`);
  W(w, 'v', 'VAC', 0); scan(w);
  ok(R(w, 'v', 'HOLD') === 0 && !w.item('p').parent && ev(w, 'place')[0].to === null, 'VAC off: released, left in place');
  const w2 = mkw(4); W(w2, 'v', 'VAC', 1); run(w2, 0.5);
  ok(R(w2, 'v', 'HOLD') === 0, 'lip 4 mm above (beyond 3 mm): no pick');
  const w3 = mkw(-2.5); W(w3, 'v', 'VAC', 1); run(w3, 0.5);
  ok(R(w3, 'v', 'HOLD') === 1, 'lip 2.5 mm pressed into the part: picked');
  const bp = { D: 30, style: 'bellows', hl: 40 }, b = cupDims(bp), blip = b.m * 1.2 + b.hl + b.hc;
  const w4 = world([mk('cup', 'v', bp, null, { pos: [0, 0, 30 + blip + 3 + 0.25 * b.hc] }), mk('product', 'p', { L: 60, W: 60, H: 30 })]);
  W(w4, 'v', 'VAC', 1); run(w4, 0.3);
  ok(R(w4, 'v', 'HOLD') === 1, `a bellows cup seals 3 + 0.3·hc mm (${(3 + 0.3 * b.hc).toFixed(1)}): picked at ${(3 + 0.25 * b.hc).toFixed(1)} mm`);
  const w5 = mkw(1, { dx: 40 }); W(w5, 'v', 'VAC', 1); run(w5, 0.3);
  ok(R(w5, 'v', 'HOLD') === 0, 'lip centre outside the top face (40 mm off a 60 mm part): no pick');
  const w6 = mkw(1, { rot: [0, 30, 0] }); W(w6, 'v', 'VAC', 1); run(w6, 0.3);
  ok(R(w6, 'v', 'HOLD') === 0, 'cup tilted 30° (more than 25°): no pick');
  const w7 = mkw(1); W(w7, 'v', 'VAC', 1); scan(w7, 3); W(w7, 'v', 'VAC', 0); scan(w7); W(w7, 'v', 'VAC', 1); scan(w7, 4);
  ok(R(w7, 'v', 'HOLD') === 0, 'the 0.1 s seal restarts when VAC goes off before it');
  const w8 = mkw(1); W(w8, 'v', 'VAC', 1); run(w8, 0.2); W(w8, 'v', 'VAC', null); scan(w8);
  ok(R(w8, 'v', 'HOLD') === 0 && R(w8, 'v', 'VAC') === 0, 'release (program Reset): vacuum off, the part dropped');
}

// ======== pick and place through the attach tree: axis → air cylinder (rod down) → gripper
{
  const gp = { bore: 20, Lf: 40, open: 1, tj: 0.2 }, g = gripDims(gp), S = 150;
  const boxW = (g.gO + g.gC) / 2;
  const build = (zAx, conv) => world([
    mk('linear', 'ax', { mode: 'trig', L: 1600, A: -500, B: 500, v: 500, acc: 2000 }, null, { pos: [0, 0, zAx] }),
    mk('aircyl', 'cy', { style: 'iso', bore: 32, S, ext: 0, v: 300 }, 'ax', { mount: 'car', rot: [0, 90, 0] }),
    mk('gripper', 'gr', gp, 'cy', { mount: 'top', rot: [0, -90, 0] }),
    mk('conveyor', 'c1', { L: 600, W: 300, H: 750, v: 200, run: 0, feed: 0, end: 'stop' }, null, { pos: conv[0] }),
    mk('conveyor', 'c2', { L: 600, W: 300, H: 750, v: 200, run: 0, feed: 0, end: 'stop' }, null, { pos: conv[1] }),
    mk('product', 'bx', { L: boxW, W: 30, H: 40 }, 'c1', { mount: 'belt' }),
  ]);
  let w = build(2000, [[0, 0, 0], [3000, 0, 0]]);
  const G = wpos(w, 'gr'), gz = new THREE.Vector3().setFromMatrixColumn(w.rt.get('gr').g.matrixWorld, 2).normalize(), Pb = wpos(w, 'bx');
  ok(gz.z > 0.9999, 'the gripper on the rod end of a cylinder turned rod-down points down (its +Z up)');
  const zAx = 2000 + (Pb.z + 5) - (G.z - S - g.s.h - g.Lf);
  w = build(zAx, [[G.x, G.y, 0], [G.x + 1000, G.y, 0]]);
  const P0 = wpos(w, 'bx');
  W(w, 'cy', 'EXT', 1); run(w, S / 300 + 0.1);
  ok(R(w, 'cy', 'AT_EXT') === 1 && Math.abs(wpos(w, 'gr').z - (wpos(w, 'bx').z + 5 + g.s.h + g.Lf)) < 0.01, 'rod extended: the fingers reach 5 mm above the box bottom');
  W(w, 'gr', 'CLOSE', 1); run(w, 0.3);
  ok(R(w, 'gr', 'HOLD') === 1 && w.item('bx').parent.id === 'gr', 'the gripper closes on the box on the stopped conveyor 1 and holds it');
  W(w, 'cy', 'EXT', 0); run(w, S / 300 + 0.1);
  const P1 = wpos(w, 'bx');
  ok(Math.abs(P1.z - P0.z - S) < 0.01 && Math.abs(P1.x - P0.x) < 0.01, 'rod retracted: the box rose by the stroke (150 mm) with the rod');
  W(w, 'ax', 'GO_B', 1); scan(w); W(w, 'ax', 'GO_B', 0);
  const nB = until(w, () => R(w, 'ax', 'AT_B') === 1 && R(w, 'ax', 'INPOS') === 1, 600);
  const P2 = wpos(w, 'bx');
  ok(nB > 0 && Math.abs(P2.x - P1.x - 1000) < 0.01 && Math.abs(P2.z - P1.z) < 0.01, 'GO_B: the carriage moves 1000 mm and the box with it (carriage → cylinder → gripper → box)');
  W(w, 'cy', 'EXT', 1); run(w, S / 300 + 0.1); W(w, 'gr', 'CLOSE', 0); scan(w);
  const pl = ev(w, 'place');
  ok(pl.length === 1 && pl[0].to === 'c2' && w.item('bx').parent && w.item('bx').parent.id === 'c2' && w.item('bx').parent.mount === 'belt' && Math.abs(w.item('bx').pos[2]) < 1e-9 && Math.abs(wpos(w, 'bx').z - P0.z) < 0.6,
    'lowered over conveyor 2 and opened: placed onto conveyor 2 (place event to c2), on its belt at z 0 · ' + J(pl));
  W(w, 'cy', 'EXT', 0); run(w, 1);
  ok(Math.abs(wpos(w, 'bx').x - P2.x) < 0.01 && w.item('bx').parent.id === 'c2', 'the gripper goes up empty; the box stays on conveyor 2');
  W(w, 'c2', 'RUN', 1); run(w, 0.5);
  ok(Math.abs(wpos(w, 'bx').x - P2.x - 100) < 1, 'conveyor 2 runs (RUN written): the placed box travels with its belt (100 mm in 0.5 s)');
}

// ======== rotary, linear, conveyor, pusher, camera, motor
{
  const w = world([mk('rotary', 'rt', { mode: 'trig', step: 90, w: 180, acc: 0 }), mk('rotary', 'r8', { mode: 'trig', step: 45 }), mk('rotary', 'ri', { mode: 'index', step: 60 })]);
  scan(w);
  ok(R(w, 'rt', 'INPOS') === 1 && R(w, 'rt', 'BUSY') === 0 && R(w, 'rt', 'STATION') === 0, 'rotary at rest: INPOS, station 0');
  W(w, 'rt', 'INDEX', 1); scan(w);
  ok(R(w, 'rt', 'INPOS') === 0 && R(w, 'rt', 'BUSY') === 1, 'INDEX: BUSY at once');
  until(w, () => R(w, 'rt', 'INPOS') === 1, 300);
  ok(R(w, 'rt', 'STATION') === 1 && Math.abs(w.rotAngle(w.item('rt')) - 90) < 1e-6, 'one index: station 1, 90°');
  W(w, 'rt', 'STATION_SP', 3); W(w, 'rt', 'GOTO', 1); scan(w);
  until(w, () => R(w, 'rt', 'INPOS') === 1, 600);
  ok(R(w, 'rt', 'STATION') === 3 && Math.abs(w.rotAngle(w.item('rt')) - 270) < 1e-6 && R(w, 'rt', 'STATION_SP') === 3, 'STATION_SP 3 + GOTO: two more indexes forward, station 3 (270°)');
  W(w, 'rt', 'HOME', 1); scan(w); until(w, () => R(w, 'rt', 'INPOS') === 1, 600);
  ok(R(w, 'rt', 'STATION') === 0 && Math.abs(w.rotAngle(w.item('rt')) - 360) < 1e-6, 'HOME: forward to station 0 (one index, 360°)');
  W(w, 'rt', 'STATION_SP', 9);
  ok(R(w, 'rt', 'STATION_SP') === 3, 'STATION_SP is clamped to 0 … N − 1 (9 → 3)');
  W(w, 'r8', 'INDEX', 1); W(w, 'r8', 'INDEX', 1); W(w, 'r8', 'INDEX', 1); scan(w);
  ok(R(w, 'r8', 'BUSY') === 1, 'indexes queued while turning: BUSY');
  until(w, () => R(w, 'r8', 'INPOS') === 1, 900);
  ok(R(w, 'r8', 'STATION') === 3 && Math.abs(w.rotAngle(w.item('r8')) - 135) < 1e-6, 'three INDEX on a 45° table (N 8): queued, station 3 (135°)');
  W(w, 'ri', 'INDEX', 1); scan(w);
  ok(!w.rotCmd.has('ri') && Number.isInteger(R(w, 'ri', 'STATION')), 'INDEX on a table not in Triggered mode does nothing; its STATION follows its own motion');
  // linear
  const l = world([mk('linear', 'ax', { mode: 'trig', L: 1000, Lc: 200, A: -200, B: 300, v: 400, acc: 0 })]);
  scan(l);
  ok(R(l, 'ax', 'AT_A') === 1 && R(l, 'ax', 'INPOS') === 1 && R(l, 'ax', 'POS') === -200 && R(l, 'ax', 'TARGET') === -200, 'axis at rest: at A, INPOS, POS = A, TARGET defaults to A');
  W(l, 'ax', 'GO_B', 1); scan(l);
  ok(R(l, 'ax', 'BUSY') === 1 && R(l, 'ax', 'AT_A') === 0, 'GO_B: BUSY');
  until(l, () => R(l, 'ax', 'INPOS') === 1, 600);
  ok(R(l, 'ax', 'AT_B') === 1 && Math.abs(R(l, 'ax', 'POS') - 300) < 0.5, 'reaches B: AT_B, POS 300');
  W(l, 'ax', 'TARGET', 9999);
  ok(R(l, 'ax', 'TARGET') === 400, 'TARGET is clamped to ±(L − Lc)/2 = ±400');
  W(l, 'ax', 'TARGET', 50); W(l, 'ax', 'GO', 1); scan(l); until(l, () => R(l, 'ax', 'INPOS') === 1, 600);
  ok(Math.abs(R(l, 'ax', 'POS') - 50) < 1e-6 && R(l, 'ax', 'AT_A') === 0 && R(l, 'ax', 'AT_B') === 0, 'TARGET 50 + GO: POS 50, neither AT_A nor AT_B');
  W(l, 'ax', 'GO_A', 1); scan(l); until(l, () => R(l, 'ax', 'INPOS') === 1, 600);
  ok(R(l, 'ax', 'AT_A') === 1, 'GO_A: back at A');
  // conveyor SPEED and release
  const c = world([mk('conveyor', 'cv', { L: 3000, W: 300, v: 150, run: 1, feed: 0 })]);
  run(c, 1); const b1 = c.belt.get('cv');
  W(c, 'cv', 'SPEED', 400); run(c, 2); const b2 = c.belt.get('cv');
  ok(Math.abs(b1 - 150) < 1e-6 && Math.abs(b2 - b1 - 800) < 1e-6 && R(c, 'cv', 'SPEED') === 400 && R(c, 'cv', 'RUNNING') === 1, 'SPEED 400: the belt travels 800 mm in 2 s (150 mm/s before)');
  W(c, 'cv', 'SPEED', null); run(c, 1);
  ok(Math.abs(c.belt.get('cv') - b2 - 150) < 1e-6 && R(c, 'cv', 'SPEED') === 150, 'SPEED released: back to its own 150 mm/s');
  W(c, 'cv', 'RUN', 0); run(c, 1); const b3 = c.belt.get('cv');
  ok(R(c, 'cv', 'RUNNING') === 0 && R(c, 'cv', 'RUN') === 0 && b3 === c.belt.get('cv'), 'RUN FALSE: stopped, RUNNING FALSE');
  W(c, 'cv', 'RUN', null); run(c, 1);
  ok(R(c, 'cv', 'RUNNING') === 1 && !c.cmdRun.has('cv'), 'RUN released: back to its State (running)');
  // pusher EXT
  const pu = world([mk('pusher', 'pu', { S: 200 })]);
  W(pu, 'pu', 'EXT', 1);
  const ne = until(pu, () => R(pu, 'pu', 'AT_EXT') === 1, 300);
  run(pu, 2);
  ok(ne > 0 && R(pu, 'pu', 'AT_EXT') === 1 && R(pu, 'pu', 'BUSY') === 1 && R(pu, 'pu', 'EXT') === 1, `pusher EXT: at full stroke after ${(ne * DT).toFixed(2)} s and it holds there (2 s later still AT_EXT)`);
  W(pu, 'pu', 'EXT', 0);
  const nr = until(pu, () => R(pu, 'pu', 'AT_RET') === 1, 300); scan(pu);
  ok(nr > 0 && R(pu, 'pu', 'BUSY') === 0 && !pu.push.size, `EXT off: retracts (AT_RET after ${(nr * DT).toFixed(2)} s), not BUSY`);
  W(pu, 'pu', 'FIRE', 1); scan(pu);
  ok(R(pu, 'pu', 'BUSY') === 1 && R(pu, 'pu', 'EXT') === 0, 'FIRE: an automatic cycle (BUSY), EXT reads FALSE');
  run(pu, 5);
  ok(R(pu, 'pu', 'AT_RET') === 1 && !pu.push.size && pu.pushN.get('pu') === 2, 'the FIRE cycle ends retracted by itself');
  // camera
  const cm = world([mk('camera', 'cam', { trig: 'logic' }, null, { pos: [0, 0, 600] }), mk('product', 'p', { L: 60, W: 60, H: 30, q: 'NG' }, null, { pos: [0, 0, 0] })]);
  scan(cm);
  ok(R(cm, 'cam', 'DONE') === 0 && R(cm, 'cam', 'COUNT') === 0, 'camera before any trigger: DONE FALSE, COUNT 0');
  W(cm, 'cam', 'TRIG', 1); scan(cm);
  const r1 = cm.cams.get('cam');
  ok(R(cm, 'cam', 'COUNT') === 1 && R(cm, 'cam', 'DONE') === 1 && R(cm, 'cam', 'OK') === (r1.result === 'OK' ? 1 : 0) && R(cm, 'cam', 'NG') === (r1.result === 'NG' ? 1 : 0) && ev(cm, 'inspect').length === 1,
    `TRIG: one inspection (COUNT 1, DONE, ${r1.result})`);
  const off = world([mk('camera', 'cam', { trig: 'off' })]);
  ok(sigProblems(off.item('cam'), 'TRIG', 'CAM1').some(p => /Trigger of CAM1 is Off/.test(p.msg)), 'TRIG on a camera with Trigger Off warns');
  // motor RPM
  const m = world([mk('conveyor', 'cv', { drive: 'motor', L: 2000, run: 1 }), mk('motor', 'mo', { kind: 'ac', P: 0.37, poles: 4 }, 'cv'), mk('motor', 'free', { kind: 'ac' })]);
  ok(R(m, 'mo', 'RPM') === 0, 'motor RPM 0 at t 0');
  run(m, 0.5);
  ok(R(m, 'mo', 'RPM') > 1000 && R(m, 'free', 'RPM') === 0, `motor RPM of the motor driving a running conveyor: ${R(m, 'mo', 'RPM').toFixed(0)} rpm; a free motor 0`);
}

// ======== the models at rest are those of b2fefd2
{
  const G = JSON.parse(fs.readFileSync('test/fixtures/r10-base-b2fefd2.json', 'utf8'));
  const bad = [];
  for (const m of G.models) {
    const w = world([mk(m.type, 'x', m.params, null, { pos: [120, -340, 25], rot: [0, 0, 33] })]);
    const g = w.rt.get('x').g; g.updateMatrixWorld(true);
    let n = 0; g.traverse(o => { if (o.isMesh) n++; });
    const b = new THREE.Box3().setFromObject(g), box = [...b.min.toArray(), ...b.max.toArray()].map(x => Math.round(x * 1000) / 1000);
    if (n !== m.meshes || box.some((v, i) => Math.abs(v - m.box[i]) > 0.002)) bad.push(`${m.type} ${J(m.params)}: ${n} meshes ${J(box)} vs ${m.meshes} ${J(m.box)}`);
  }
  ok(G.models.length === 26 && !bad.length, `the models of ${G.models.length} air cylinders (Extended / Retracted), grippers (Open / Closed) and cups at rest: same mesh count and world bounding box as b2fefd2 · ` + bad.slice(0, 3).join(' | '));
}
