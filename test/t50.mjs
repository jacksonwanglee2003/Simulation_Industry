// Agent C (tester), round 8: the sensor kinds on Node, the edges t49 does not reach.
// - Inductive: the IEC Sn of every barrel (M8 / M12 / M18 / M30) and mounting (flush / non-flush) on steel and on
//   aluminium (0.4), just inside and just outside; the four face rays at ±0.35·M; every non-metal never.
// - Capacitive: every barrel, mounting and material factor, just inside and just outside; M8 read as M12.
// - Diffuse BGS along X and the background behind Sn; a colour sensor looking down; two products in front of a
//   colour sensor (the near one decides what it sees).
// - Ultrasonic / laser: resolution (laser 0.01 mm up to 1000 mm, else 1 mm; ultrasonic 1 mm), the switch point
//   boundary, looking along X, the cone at 240 mm (inside / outside), a target in the blind zone.
// - Light curtain: along X, a product beside the bars, one beam (Hc < pitch), the 400-beam cap with a tall product.
// - Encoder: outEvery under 5 is 5, outEvery 0 counts only, a reverse belt still counts, 1024 ppr on a 500 mm wheel,
//   the pulses crossed in the first step, at most 20 pulses a step.
// - Cylinder switch: through a bracket on the cylinder, B past the travel (clamped), an axis that stays at A.
// - Output stage: NC with on-delay and off-delay (spec 3.5: ton delays every ON edge, toff every OFF edge), the
//   off-delay bridging two products (one detection), the limit switch on glass.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem, PRESETS } from '../src/equipment/catalog.js';
import { SN_IND, SN_CAP, MAT_IND, MAT_CAP } from '../src/simulation/sensors.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const DT = 1 / 60, near = (a, b, e) => Math.abs(a - b) <= e, J = x => JSON.stringify(x);
const run = (w, sec) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) w.step(DT); };
function line(items, cp = {}) {
  const w = new World(new THREE.Scene()), c = newItem('conveyor', { p: { run: 0, L: 1500, W: 300, ...cp } }); c.id = 'conv';
  for (const i of items) if (!i.parent && i.type !== 'conveyor') { i.parent = { id: c.id, mount: 'belt' }; i.pos = i.pos || [0, 0, 0]; }
  w.doc = { items: [c, ...items], logic: [] }; w.rebuild(); return { w, c };
}
const sensor = (id, p, pos = [0, 0, 0]) => { const s = newItem('sensor', { p }); s.id = id; s.pos = pos; return s; };
const product = (id, p = {}, pos = [0, 0, 0], color) => { const it = newItem('product', { p, color }); it.id = id; it.pos = pos; return it; };
const st = (w, id) => w.sens.get(id) || {};
const det1 = (p, prods, steps = 1) => { const s = sensor('s', p), { w } = line([s, ...prods]); for (let i = 0; i < steps; i++) w.step(DT); return st(w, 's'); };
// a 100 mm wide box centred on the belt has its side at y −50: a lens at off = 50 + gap is gap mm from it
const boxAt = (gap, mat) => [product('b', { mat })];

// ======== inductive: Sn per barrel and mounting, steel and aluminium, just inside / outside
{
  const bad = [];
  for (const M of [8, 12, 18, 30]) for (const [fi, face] of [[0, 'flush'], [1, 'nonflush']]) {
    const Sn = SN_IND[M][fi];
    for (const mat of ['steel', 'alu']) {
      const reach = Sn * MAT_IND[mat];
      const inn = det1({ kind: 'ind', M, face, off: 50 + reach - 0.1 }, boxAt(0, mat)).on, out = det1({ kind: 'ind', M, face, off: 50 + reach + 0.1 }, boxAt(0, mat)).on;
      if (!inn || out) bad.push(`M${M} ${face} ${mat}: reach ${reach} → in ${inn}, out ${out}`);
    }
    for (const mat of ['card', 'plastic', 'wood', 'glass']) if (det1({ kind: 'ind', M, face, off: 50.2 }, boxAt(0, mat)).on) bad.push(`M${M} ${face} sees ${mat}`);
  }
  ok(!bad.length, 'inductive: every barrel and mounting sees steel within Sn (IEC 1.5/2.5, 2/4, 5/8, 10/15 mm) and aluminium within 0.4·Sn, not 0.1 mm further; never cardboard, plastic, wood or glass · ' + bad.join(' | '));
  // the face is 0.35·M wide on each side: a thin steel strip 10 mm beside the axis of an M30 (rays at ±10.5) is seen, 20 mm not
  const side = x => det1({ kind: 'ind', M: 30, face: 'flush', off: 56 }, [product('a', { L: 8, mat: 'steel' }, [x, 0, 0])]).on;
  ok(side(10) && side(-10) && !side(20) && !side(-20), 'inductive M30: a steel strip 10 mm beside the axis is seen by the face rays (±10.5 mm), one 20 mm beside it not');
}

// ======== capacitive: every barrel, mounting and material
{
  const bad = [];
  for (const M of [12, 18, 30]) for (const [fi, face] of [[0, 'flush'], [1, 'nonflush']]) for (const mat of Object.keys(MAT_CAP)) {
    const reach = SN_CAP[M][fi] * MAT_CAP[mat];
    const inn = det1({ kind: 'cap', M, face, off: 50 + reach - 0.1 }, boxAt(0, mat)).on, out = det1({ kind: 'cap', M, face, off: 50 + reach + 0.1 }, boxAt(0, mat)).on;
    if (!inn || out) bad.push(`M${M} ${face} ${mat}: reach ${reach.toFixed(2)} → in ${inn}, out ${out}`);
  }
  ok(!bad.length, 'capacitive: every barrel (M12 4/8, M18 8/12, M30 15/25 mm) and every material factor (card 0.3, plastic / wood 0.5, glass 0.6, metal 1) just inside and just outside · ' + bad.join(' | '));
  ok(det1({ kind: 'cap', M: 8, face: 'nonflush', off: 50 + 8 * 0.3 - 0.1 }, boxAt(0, 'card')).on && !det1({ kind: 'cap', M: 8, face: 'nonflush', off: 50 + 8 * 0.3 + 0.1 }, boxAt(0, 'card')).on, 'capacitive with an M8 barrel (not made) works as M12');
}

// ======== diffuse, colour
{
  // along X: a 120 mm long box has its end at x −60; lens at −off
  ok(det1({ kind: 'diffuse', dir: 'x', Sn: 100, off: 150 }, [product('b')]).on && !det1({ kind: 'diffuse', dir: 'x', Sn: 80, off: 150 }, [product('b')]).on, 'diffuse along X: the box end 90 mm away seen with Sn 100, not with Sn 80');
  // background suppression: a box 160 mm away is background for Sn 150
  ok(!det1({ kind: 'diffuse', Sn: 150, off: 170 }, [product('b', {}, [0, 40, 0])]).on, 'diffuse BGS: a box 160 mm away (beyond Sn 150) is background, not seen');
  // colour looking down at a box top: h 100, Sn 30 sees the top at 20 mm, h 120 not (40 mm)
  const Cd = { kind: 'color', dir: 'z', Sn: 30, tcol: '#b98b5e', ctol: 15 };
  ok(det1({ ...Cd, h: 100 }, [product('b', {}, [0, 0, 0], '#b98b5e')]).on && !det1({ ...Cd, h: 120 }, [product('b', {}, [0, 0, 0], '#b98b5e')]).on && !det1({ ...Cd, h: 30 }, []).on, 'colour sensor looking down: sees a box top 20 mm under it, not 40 mm; the belt (no colour) never');
  // two products in front of a colour sensor: a blue one near the lens, a matching brown one behind it
  const C2 = { kind: 'color', Sn: 300, off: 200, tcol: '#b98b5e', ctol: 15 };
  const blue = () => product('a', { L: 40, W: 40 }, [0, -100, 0], '#2050ff'), brown = () => product('b', { L: 40, W: 40 }, [0, 40, 0], '#b98b5e');
  const s1 = det1(C2, [blue(), brown()]), s2 = det1(C2, [brown(), blue()]);
  ok(s1.value === s2.value && s1.on === s2.on, `a colour sensor's reading does not depend on the order of the products in the document (blue first: ${s1.on} ${s1.value}; brown first: ${s2.on} ${s2.value})`);
  ok(!s1.det || s1.value === '#b98b5e', `when it detects the brown product behind the blue one, its value is that product's colour (value ${s1.value}, detects ${s1.cur})`);
}

// ======== ultrasonic and laser
{
  const L = { kind: 'laser', rMin: 30, rMax: 300, off: 170.437 }, Ltof = { ...L, rMax: 3000 }, U = { kind: 'ultra', M: 18, rMin: 30, rMax: 300, off: 170.437 };
  const a = det1(L, [product('b')]), b = det1(Ltof, [product('b')]), c = det1(U, [product('b')]);
  ok(a.value === 120.44 && b.value === 120 && c.value === 120, `resolution: a triangulation laser (≤ 1000 mm) 0.01 mm (${a.value}), a time-of-flight laser 1 mm (${b.value}), ultrasonic 1 mm (${c.value})`);
  const sp = v => det1({ kind: 'laser', rMin: 160, rMax: 450, dir: 'z', h: 300, sp: v }, [product('b')]).on;
  ok(sp(220) && !sp(219.99), 'switch point: ON at value = sp (220), OFF at sp 219.99');
  ok(det1({ kind: 'ultra', M: 18, rMin: 30, rMax: 300, off: 170, dir: 'x' }, [product('b')]).value === 110, 'ultrasonic along X: the box end at 110 mm');
  // the cone at 240 mm: a thin product 26 mm off the axis (tan 6° · 240 = 25.2) is seen by the ultrasonic sensor, at 32 mm not
  const thin = x => [product('t', { L: 4, W: 20, H: 80 }, [x, 80, 0])];
  const u26 = det1({ ...U, off: 170 }, thin(26)), u32 = det1({ ...U, off: 170 }, thin(32)), l26 = det1({ ...L, off: 170 }, thin(26));
  ok(u26.value != null && near(u26.value, 240 / Math.cos(6 * Math.PI / 180), 1) && u32.value === null && l26.value === null, `ultrasonic cone ±6°: 26 mm off at 240 mm seen (${u26.value}), 32 mm not (${u32.value}); the laser sees neither (${l26.value})`);
  // a target nearer than the blind zone (rMin) is not measured as if it stood at rMin
  const blind = det1({ ...U, off: 170, rMin: 130 }, [product('b')]);
  ok(blind.value !== 130, `a box 120 mm from an ultrasonic sensor with a 130 mm blind zone is not read as 130 mm (value ${blind.value})`);
}

// ======== light curtain
{
  const C = { kind: 'curtain', L: 400, h: 5, Hc: 300, pitch: 10 };
  const x = det1({ ...C, dir: 'x' }, [product('b')]), beside = det1(C, [product('b', {}, [0, 300, 0])]);
  ok(x.beams === 8 && x.value === 75 && !beside.on && beside.beams === 0, `along X: 8 beams, 75 mm; a box beside the bars (y 300, bars at ±215) blocks none (${beside.beams})`);
  const oneBeam = det1({ ...C, Hc: 5, h: 40 }, [product('b')]);
  ok(oneBeam.on && oneBeam.beams === 1 && oneBeam.value === 40, 'a curtain lower than its pitch has one beam (at h)');
  const tall = det1({ kind: 'curtain', L: 400, h: 0, Hc: 5000, pitch: 5 }, [product('t', { H: 1000 })]);
  ok(tall.beams === 201 && tall.value === 1000, `the 400-beam cap (Hc 5000, pitch 5): a 1000 mm product blocks beams 0…1000 (${tall.beams}, ${tall.value})`);
  const cyl = det1({ ...C, dir: 'x' }, [product('c', { shape: 'cyl', L: 80, H: 120 }, [0, 0, 0])]);
  ok(cyl.beams === 12 && cyl.value === 115, `a can between the bars of a curtain along X blocks 12 beams (${cyl.beams})`);
}

// ======== encoder
{
  const enc = (p, cp, sec) => { const e = sensor('e', { kind: 'encoder', ...p }), { w } = line([e], { run: 1, ...cp }); run(w, sec); return { w, s: st(w, 'e'), ev: w.events.filter(x => x.kind === 'sensor') }; };
  const a = enc({ outEvery: 3 }, { v: 150 }, 2), b = enc({ outEvery: 0 }, { v: 150 }, 2);
  ok(a.s.n === 60, `outEvery 3 mm works as 5 mm: 300 mm → 60 pulses (${a.s.n})`);
  ok(b.s.n === 0 && !b.ev.length && b.s.pulses === 1500, 'outEvery 0: counts pulses (1500), no output pulses, no events');
  const r = enc({ ppr: 1024, wheel: 500, outEvery: 100 }, { v: 150, dir: -1 }, 10);
  ok(r.s.pulses === 3072 && r.s.n === 15 && near(r.s.position, 1500, 0.1), `1024 ppr on a 500 mm wheel, belt reversed: 1500 mm → 3072 pulses, 15 output pulses (${r.s.pulses}, ${r.s.n})`);
  // 3000 mm/s, a pulse every 5 mm: 10 crossings a step, 600 in 3000 mm (none lost in the first step)
  const f = enc({ outEvery: 5 }, { v: 3000 }, 1);
  ok(f.s.n === 600, `3000 mm/s with a pulse every 5 mm: 3000 mm of belt give 600 output pulses (${f.s.n}; the first step's crossings count too)`);
  // 10 000 mm/s with a pulse every 5 mm: 33 crossings a step, at most 20 pulses a step
  const g = enc({ outEvery: 5 }, { v: 10000 }, 0.5), perStep = new Map();
  for (const e of g.ev.filter(x => x.on)) perStep.set(e.t.toFixed(6), (perStep.get(e.t.toFixed(6)) || 0) + 1);
  ok(Math.max(...perStep.values()) === 20 && g.s.n <= 20 * 30, `at most 20 output pulses in one step (max ${Math.max(...perStep.values())}, ${g.s.n} in 30 steps)`);
  ok(g.ev.filter(x => !x.on).every(x => x.dur === 0 || near(x.dur, DT, 1e-9)), 'pulses within one step are ON / OFF pairs with dur 0; the last one stays ON for one step');
}

// ======== cylinder switch
{
  const cylP = PRESETS.find(p => p.id === 'cyl').p;
  const lin = newItem('linear', { p: cylP }); lin.id = 'lin';
  const prof = newItem('profile'); prof.id = 'pr'; prof.parent = { id: 'lin', mount: 'body' };
  const sw = sensor('b', { kind: 'cylsw', at: 'B', tol: 3 }); sw.parent = { id: 'pr', mount: 'body' };
  const w = new World(new THREE.Scene()); w.doc = { items: [lin, prof, sw], logic: [] }; w.rebuild(); run(w, 10);
  ok(w.sensorHost(sw) && w.sensorHost(sw).id === 'lin' && st(w, 'b').n >= 3, `a reed switch on a bracket on the cylinder reads the cylinder (${st(w, 'b').n} arrivals at B)`);
  const lin2 = newItem('linear', { p: { L: 300, Lc: 100, A: -50, B: 150, mode: 'recip', v: 200, acc: 1000, dA: 0.5, dB: 0.5 } }); lin2.id = 'l2';
  const s2 = sensor('s2', { kind: 'cylsw', at: 'B', tol: 1 }); s2.parent = { id: 'l2', mount: 'car' };
  const w2 = new World(new THREE.Scene()); w2.doc = { items: [lin2, s2], logic: [] }; w2.rebuild(); run(w2, 10);
  ok(st(w2, 's2').n >= 2, `B past the travel (150 on ±100): the switch is ON at the end the carriage stops at (${st(w2, 's2').n})`);
  const lin3 = newItem('linear', { p: { mode: 'stop', A: -50, B: 50 } }); lin3.id = 'l3';
  const sA = sensor('A', { kind: 'cylsw', at: 'A', tol: 1 }), sB = sensor('B', { kind: 'cylsw', at: 'B', tol: 1 }); sA.parent = sB.parent = { id: 'l3', mount: 'body' };
  const w3 = new World(new THREE.Scene()); w3.doc = { items: [lin3, sA, sB], logic: [] }; w3.rebuild(); run(w3, 1);
  ok(st(w3, 'A').on && !st(w3, 'B').on && st(w3, 'A').n === 1, 'an axis that stays at A: the A switch ON from the first step, B OFF');
}

// ======== output stage edges
{
  // a 30 mm box at 150 mm/s: 0.2 s in front of the eye
  const pass = (p, prods = [product('b', { L: 30 }, [-300, 0, 0])], sec = 5) => { const s = sensor('s', p), { w } = line([s, ...prods], { run: 1, v: 150 }); run(w, sec); return { ev: w.events.filter(e => e.kind === 'sensor'), s: st(w, 's') }; };
  const base = pass({}).ev, tOn = base[0].t, tOff = base[1].t;
  const nOff = pass({ out: 'nc', toff: 0.1 }).ev;
  ok(nOff.length === 2 && !nOff[0].on && near(nOff[0].t - tOn, 0.1, DT + 1e-9) && nOff[1].on && near(nOff[1].t, tOff, DT + 1e-9), `NC with off-delay 0.1 s: OFF 0.1 s after the product arrives, ON again when it leaves (${nOff.map(e => e.t.toFixed(3)).join(', ')})`);
  const nOn = pass({ out: 'nc', ton: 0.5 }).ev;
  ok(nOn.length === 2 && near(nOn[0].t, tOn, 1e-9) && near(nOn[1].t - tOff, 0.5, DT + 1e-9), 'NC with on-delay 0.5 s: OFF at once, back ON 0.5 s after the product left');
  const nF = pass({ out: 'nc', toff: 0.3 });
  ok(!nF.ev.length && nF.s.n === 0 && nF.s.on, 'NC with off-delay 0.3 s filters a 0.2 s pass (stays ON, count 0)');
  // two products 60 mm apart (0.2 s gap) with an off-delay of 0.5 s: one ON period
  const two = pass({ toff: 0.5 }, [product('b', { L: 30 }, [-300, 0, 0]), product('c', { L: 30 }, [-360, 0, 0])]);
  ok(two.ev.length === 2 && two.s.n === 1 && two.ev[0].product === 'b', 'an off-delay longer than the gap between two products bridges it: one ON period, one detection');
  // a limit switch is touched by any material
  ok(det1({ kind: 'limit', off: 52 }, [product('g', { mat: 'glass' })]).on && det1({ kind: 'limit', off: 52, dir: 'x' }, [product('g', { L: 100 })]).on, 'a limit switch is pressed by glass too, and works along X');
  // a hidden sensor still detects (as a hidden photo eye did); a suppressed one has no state
  const hs = sensor('h', { kind: 'ind', M: 18, face: 'nonflush', off: 55 }); hs.hidden = true;
  const ss = sensor('x', { kind: 'ind', M: 18, face: 'nonflush', off: 55 }); ss.sup = true;
  const { w } = line([hs, ss, product('b', { mat: 'steel' })]); w.step(DT);
  ok(st(w, 'h').on && !w.sens.has('x'), 'a hidden sensor still detects; a suppressed one is left out');
}

// ======== fix round 2 (agent B): NC added mid-run, nearest product decides, blind zone, no rebuilt segments
{
  // an NC eye added at t 0.5 (no state until then): its first OFF edge counts dur from 0.5, not from 0
  const box = product('b', { L: 30 }, [-285, 0, 0]), { w } = line([box], { run: 1, v: 150 });
  run(w, 0.5); const nc = sensor('n', { out: 'nc' }); nc.parent = { id: 'conv', mount: 'belt' }; w.doc.items.push(nc); w.rebuild(); run(w, 2.5);
  const off = w.events.find(e => e.kind === 'sensor' && e.id === 'n' && !e.on);
  ok(off && near(off.dur, off.t - 0.5, DT + 1e-9), `an NC sensor added at 0.5 s: its first OFF edge has dur from 0.5 s (${off && off.t.toFixed(3)}, dur ${off && off.dur.toFixed(3)})`);
  // a diffuse / inductive sensor names the nearest product, whatever the document order
  const a = () => product('a', { L: 40, W: 40, mat: 'steel' }, [0, -30, 0]), b = () => product('b', { L: 40, W: 40, mat: 'steel' }, [0, 30, 0]);
  const d1 = det1({ kind: 'diffuse', Sn: 300, off: 200 }, [b(), a()]), d2 = det1({ kind: 'diffuse', Sn: 300, off: 200 }, [a(), b()]);
  ok(d1.cur === 'a' && d2.cur === 'a', `diffuse: the nearer of two products is the one it detects, in either document order (${d1.cur}, ${d2.cur})`);
  // a target in the blind zone hides one farther away: nothing is measured
  const lz = det1({ kind: 'laser', rMin: 130, rMax: 300, off: 170 }, [product('n', { L: 40, W: 40 }, [0, -60, 0]), product('f', { L: 40, W: 40 }, [0, 60, 0])]);
  ok(lz.value === null && !lz.on && !lz.cur, `a laser with a product in its blind zone and another in range measures nothing (value ${lz.value})`);
  // a light curtain's beams are made once, not every step
  const c = sensor('c', { kind: 'curtain', L: 400, Hc: 1000, pitch: 5 }), lc = line([c]); lc.w.step(DT); const s0 = st(lc.w, 'c').segs; run(lc.w, 0.5);
  ok(s0 && s0.length === 201 && st(lc.w, 'c').segs === s0, 'a light curtain keeps its 201 beams between steps (made again only when a parameter changes)');
}
