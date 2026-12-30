// Agent C (tester), round 8 verify: the fixes of de8de39 on Node and what they could break.
// - Nearest product (R8-2 / F2): diffuse, colour, inductive, capacitive and limit sensors with two and three products
//   (boxes and cylinders) in every document order, along Y, along X and looking down; a beam sensor (retro) keeps
//   naming the first product in the document; the swept test still catches a fast product.
// - Blind zone (R8-5): ultrasonic and laser, across and looking down: a body that reaches into the blind zone, a body
//   wholly inside it (on the axis, on an ultrasonic cone ray only, near a long-range laser's lens), a face exactly at
//   rMin, a target behind a body in the blind zone, a surface nearer than rMin looking down.
// - Encoder (R8-4): exact output pulses at several speeds, stop / start, Reset. (outEvery or the host changed in a
//   run is not tested: the app refuses edits in a run, ui193.)
// - Cached segments (F3): a parameter changed in a run (the engine only; the app refuses it) (L, h, dir, pitch, Hc, kind, rMin / rMax, off, Sn, M, face)
//   reads exactly as a fresh world with the new values.
// - F1: NC sensors added in a run with on / off delays: dur of each OFF edge.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const DT = 1 / 60, near = (a, b, e) => Math.abs(a - b) <= e, J = x => JSON.stringify(x);
const run = (w, sec) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) w.step(DT); };
function line(items, cp = {}) {
  const w = new World(new THREE.Scene()), c = newItem('conveyor', { p: { run: 0, L: 1500, W: 300, feed: 0, ...cp } }); c.id = 'conv';
  for (const i of items) if (!i.parent && i.type !== 'conveyor') { i.parent = { id: c.id, mount: 'belt' }; i.pos = i.pos || [0, 0, 0]; }
  w.doc = { items: [c, ...items], logic: [] }; w.rebuild(); return { w, c };
}
const sensor = (id, p, pos = [0, 0, 0]) => { const s = newItem('sensor', { p }); s.id = id; s.pos = pos; return s; };
const product = (id, p = {}, pos = [0, 0, 0], color) => { const it = newItem('product', { p, color }); it.id = id; it.pos = pos; return it; };
const st = (w, id) => w.sens.get(id) || {};
const det1 = (p, prods, steps = 1) => { const s = sensor('s', p), { w } = line([s, ...prods]); for (let i = 0; i < steps; i++) w.step(DT); return st(w, 's'); };
const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]));

// ======== nearest product, every order, boxes and cylinders
{
  const bad = [];
  // along Y: lens at y −200; products at y −100 (near), 0, +100 (far); a cylinder in the middle
  const mk = (mat, col) => [
    () => product('n', { L: 40, W: 40, mat }, [0, -100, 0], col[0]),
    () => product('m', { shape: 'cyl', L: 50, H: 80, mat }, [0, 0, 0], col[1]),
    () => product('f', { L: 40, W: 40, mat }, [0, 100, 0], col[2])];
  const cases = [
    ['diffuse', { kind: 'diffuse', Sn: 400, off: 200 }, 'steel'],
    ['ind', { kind: 'ind', M: 30, face: 'nonflush', off: 200 }, 'steel'],
    ['cap', { kind: 'cap', M: 30, face: 'nonflush', off: 200 }, 'steel'],
    ['color', { kind: 'color', Sn: 400, off: 200, tcol: '#b98b5e', ctol: 15 }, 'card'],
  ];
  for (const [name, p, mat] of cases) {
    // ind / cap reach only 15 / 25 mm: move the lens next to the near product (its face at y −120)
    const pp = name === 'ind' || name === 'cap' ? { ...p, off: 130 } : p;
    for (const ord of perms(mk(mat, ['#b98b5e', '#b98b5e', '#b98b5e']))) {
      const s = det1(pp, ord.map(f => f()));
      if (s.cur !== 'n' || !s.on) bad.push(`${name} [${ord.map(f => f().id)}]: cur ${s.cur} on ${s.on}`);
    }
    // without the near box: the cylinder (at 0, face y −25) is the nearest for diffuse and colour
    if (name === 'diffuse' || name === 'color') for (const ord of perms(mk(mat, ['#b98b5e', '#b98b5e', '#b98b5e']).slice(1))) {
      const s = det1(pp, ord.map(f => f()));
      if (s.cur !== 'm') bad.push(`${name} cyl+far [${ord.map(f => f().id)}]: cur ${s.cur}`);
    }
  }
  ok(!bad.length, 'diffuse, inductive, capacitive and colour sensors name the nearest of three products (box, can, box) in all 6 document orders; without the near box the can · ' + bad.join(' | '));
  // colour: a non-matching near can hides a matching box behind it, in either order; value = the can's colour
  const C = { kind: 'color', Sn: 400, off: 200, tcol: '#b98b5e', ctol: 15 };
  const can = () => product('c', { shape: 'cyl', L: 50, H: 80 }, [0, -50, 0], '#2050ff'), box = () => product('b', { L: 40, W: 40 }, [0, 80, 0], '#b98b5e');
  const c1 = det1(C, [can(), box()]), c2 = det1(C, [box(), can()]);
  ok(!c1.on && !c2.on && c1.value === '#2050ff' && c2.value === '#2050ff' && c1.cur === null, `colour: a blue can in front of a taught brown box: OFF, value the can's colour, in either order (${c1.on} ${c1.value} / ${c2.on} ${c2.value})`);
  // a matching can in front of a blue box: ON, value its colour
  const can2 = () => product('c', { shape: 'cyl', L: 50, H: 80 }, [0, -50, 0], '#b98b5e'), box2 = () => product('b', { L: 40, W: 40 }, [0, 80, 0], '#2050ff');
  const c3 = det1(C, [box2(), can2()]);
  ok(c3.on && c3.cur === 'c' && c3.value === '#b98b5e', `colour: a matching can in front of a blue box is detected with its colour (${c3.on} ${c3.cur} ${c3.value})`);
  // along X: lens at x −300, products at x −150 / +100
  const dx = (o) => det1({ kind: 'diffuse', dir: 'x', Sn: 500, off: 300 }, o);
  const ax = () => product('a', { L: 40, W: 40 }, [-150, 0, 0]), bx = () => product('b', { shape: 'cyl', L: 60, H: 80 }, [100, 0, 0]);
  ok(dx([bx(), ax()]).cur === 'a' && dx([ax(), bx()]).cur === 'a', 'diffuse along X: the nearer product decides in either order');
  // looking down: a tall box and a low can under the same colour sensor: the tall one (nearer) decides
  const Cz = { kind: 'color', dir: 'z', h: 200, Sn: 190, tcol: '#b98b5e', ctol: 15 };
  const tall = () => product('t', { L: 40, W: 40, H: 150 }, [0, 0, 0], '#2050ff'), low = () => product('l', { shape: 'cyl', L: 200, H: 40 }, [0, 0, 0], '#b98b5e');
  const z1 = det1(Cz, [low(), tall()]), z2 = det1(Cz, [tall(), low()]);
  ok(!z1.on && !z2.on && z1.value === '#2050ff' && z2.value === '#2050ff', `colour looking down: a tall blue box standing in a wide brown can's footprint is what it sees, in either order (${z1.value}, ${z2.value})`);
  // inductive: a cardboard box nearer than a steel one is invisible to it; capacitive sees the cardboard if in reach
  const ib = () => product('k', { L: 40, W: 40, mat: 'card' }, [0, -118, 0]), sb = () => product('st', { L: 40, W: 40, mat: 'steel' }, [0, -75, 0]);
  const i1 = det1({ kind: 'ind', M: 30, face: 'nonflush', off: 140 }, [ib(), sb()]);
  ok(!i1.on, `inductive M30 (15 mm): cardboard at 2 mm, steel at 45 mm: OFF (${i1.on} ${i1.cur})`);
  const i2 = det1({ kind: 'cap', M: 30, face: 'nonflush', off: 140 }, [sb(), ib()]);
  ok(i2.on && i2.cur === 'k', `capacitive M30: the cardboard at 2 mm (reach 7.5 mm) is what it detects (${i2.cur})`);
  // limit switch: two products touching the roller zone, the nearer one named
  // lens at y −28, contact zone −28…−22: a 52 mm wide box (face −26) and a 46 mm wide one (face −23) both touch it
  const l1 = det1({ kind: 'limit', off: 28 }, [product('b', { L: 40, W: 46 }, [0, 0, 0]), product('a', { L: 40, W: 52 }, [0, 0, 0])]);
  const l2 = det1({ kind: 'limit', off: 28 }, [product('a', { L: 40, W: 52 }, [0, 0, 0]), product('b', { L: 40, W: 46 }, [0, 0, 0])]);
  ok(l1.on && l1.cur === 'a' && l2.cur === 'a', `limit switch: of two products in its contact zone the nearer (wider) one is named, in either order (${l1.cur}, ${l2.cur})`);
  // retro beam: still the first product in the document order (as the photo eye always named it)
  const r1 = det1({ kind: 'retro', L: 400 }, [product('f', { L: 40, W: 40 }, [0, 100, 0]), product('n', { L: 40, W: 40 }, [0, -100, 0])]);
  const r2 = det1({ kind: 'retro', L: 400 }, [product('n', { L: 40, W: 40 }, [0, -100, 0]), product('f', { L: 40, W: 40 }, [0, 100, 0])]);
  ok(r1.cur === 'f' && r2.cur === 'n', `retro beam: the product named is the first in the document, as before round 8 (${r1.cur}, ${r2.cur})`);
}

// ======== swept: a fast product still counted, one-sided kinds
{
  const bad = [];
  for (const p of [{ kind: 'diffuse', Sn: 200, off: 150 }, { kind: 'color', Sn: 200, off: 150, tcol: '#b98b5e', ctol: 15 }, { kind: 'ind', M: 30, face: 'nonflush', off: 60 }, { kind: 'limit', off: 54 }]) {
    // a 10 mm product at 3000 mm/s: 50 mm a step, in front of the lens for less than one step
    const s = sensor('s', p), pr = product('b', { L: 10, mat: 'steel' }, [-400, 0, 0], '#b98b5e'), { w } = line([s, pr], { run: 1, v: 3000 });
    run(w, 0.3);
    const ev = w.events.filter(e => e.kind === 'sensor');
    if (st(w, 's').n !== 1 || ev.length !== 2 || ev[0].product !== 'b') bad.push(`${p.kind}: n ${st(w, 's').n}, events ${ev.length}`);
  }
  ok(!bad.length, 'a 10 mm product at 3000 mm/s (50 mm a step) is still counted once by diffuse, colour, inductive and limit sensors (swept test) · ' + bad.join(' | '));
}

// ======== blind zone
{
  // across: lens at y −170; rMin 130 → the range starts at y −40
  const A = k => ({ kind: k, M: 18, rMin: 130, rMax: 300, off: 170 });
  const bad = [];
  for (const k of ['ultra', 'laser']) {
    const into = det1(A(k), [product('b', { L: 40, W: 40 }, [0, -40, 0])]); // face at 110 mm, body through rMin
    if (into.value !== null || into.on) bad.push(`${k} body into the blind zone: ${into.value}`);
    const at = det1(A(k), [product('b', { L: 40, W: 40 }, [0, -20, 0])]); // face exactly at 130 mm
    if (at.value !== 130) bad.push(`${k} face at rMin: ${at.value}`);
    const out = det1(A(k), [product('b', { L: 40, W: 40 }, [0, 20, 0])]); // face at 170 mm
    if (out.value !== 170) bad.push(`${k} face at 170: ${out.value}`);
  }
  ok(!bad.length, 'ultrasonic and laser across: a body reaching into the 130 mm blind zone gives null; a face at exactly 130 mm reads 130; at 170 mm reads 170 · ' + bad.join(' | '));
  // a thin body wholly inside the blind zone (60…80 mm from the lens), a target behind it in range
  const bad2 = [];
  for (const k of ['ultra', 'laser']) {
    const s = det1(A(k), [product('t', { L: 40, W: 20 }, [0, -100, 0]), product('f', { L: 40, W: 40 }, [0, 60, 0])]);
    if (s.value !== null || s.on) bad2.push(`${k}: value ${s.value}, cur ${s.cur}`);
  }
  ok(!bad2.length, 'ultrasonic and laser across: a body wholly inside the blind zone hides the target behind it (no reading, as a body reaching into it does) · ' + bad2.join(' | '));
  // (fix 3) a thin body wholly inside the blind zone 8 mm off the axis: only an ultrasonic cone ray reaches it (laser:
  // the axis misses it, the far target reads 280); a small body 45 mm from a long-range laser's lens (rMax 2000) hides
  // the target behind it; looking down over a surface nearer than rMin: nothing is measured, a product on it neither
  const bad4 = [];
  {
    const C = k => ({ kind: k, M: 18, rMin: 130, rMax: 300, off: 170 });
    const far = () => product('f', { L: 40, W: 40 }, [0, 60, 0]);
    const u = det1(C('ultra'), [product('t', { L: 10, W: 20 }, [8, -100, 0]), far()]);
    if (u.value !== null || u.on) bad4.push(`ultra cone ray: value ${u.value}, cur ${u.cur}`);
    const l = det1(C('laser'), [product('t', { L: 10, W: 20 }, [8, -100, 0]), far()]);
    if (l.value !== 210) bad4.push(`laser off-axis body: value ${l.value}`);
    const P = { kind: 'laser', rMin: 100, rMax: 2000, off: 100, h: 20 };
    const lr = det1(P, [product('t', { L: 10, W: 10, H: 30 }, [0, -50, 0]), product('f', { L: 40, W: 40 }, [0, 200, 0])]);
    if (lr.value !== null || lr.on) bad4.push(`long-range laser, small body 45 mm away: value ${lr.value}, cur ${lr.cur}`);
    const lr2 = det1(P, [product('f', { L: 40, W: 40 }, [0, 200, 0])]);
    if (lr2.value !== 280) bad4.push(`long-range laser, target alone: value ${lr2.value}`);
    for (const k of ['ultra', 'laser']) {
      const Dn = { kind: k, M: 18, dir: 'z', h: 80, rMin: 100, rMax: 400 };
      const e = det1(Dn, []), b = det1(Dn, [product('b', { H: 50 })]);
      if (e.value !== null || e.on || b.value !== null || b.on) bad4.push(`${k} down over a surface at 80 mm (rMin 100): ${e.value} / ${b.value}`);
    }
  }
  ok(!bad4.length, 'blind zone: a body 8 mm off the axis hides the target for an ultrasonic cone ray (a laser reads past it); a small body 45 mm from a long-range laser hides the target; a surface nearer than rMin gives null · ' + bad4.join(' | '));
  // looking down: lens at h 300, range 100…400: a 250 mm box (top 50 mm from the lens) is in the blind zone; 150 mm box reads 150
  const D = k => ({ kind: k, M: 18, dir: 'z', h: 300, rMin: 100, rMax: 400 });
  const bad3 = [];
  for (const k of ['ultra', 'laser']) {
    const hi = det1(D(k), [product('b', { H: 250 })]), mid = det1(D(k), [product('b', { H: 150 })]), none = det1(D(k), []);
    if (hi.value !== null || hi.on) bad3.push(`${k} H250: ${hi.value}`);
    if (mid.value !== 150 || !mid.on) bad3.push(`${k} H150: ${mid.value}`);
    if (none.value !== 300) bad3.push(`${k} belt: ${none.value}`);
    // a 210 mm box with a 150 mm box beside it under the cone (ultrasonic sees both): the blind one wins
    const two = det1(D(k), [product('b', { H: 150, L: 40, W: 40 }, [0, 0, 0]), product('h', { H: 250, L: 20, W: 20 }, [0, 0, 0])]);
    if (two.value !== null) bad3.push(`${k} H250 in front of H150: ${two.value}`);
  }
  ok(!bad3.length, 'ultrasonic and laser looking down (h 300, range 100…400): a 250 mm box (50 mm away) gives null, a 150 mm box reads 150, the belt 300 · ' + bad3.join(' | '));
  // the event of a blind target: OFF with value null; a product entering the blind zone during a run turns it OFF
  const s = sensor('u', { kind: 'laser', dir: 'z', h: 300, rMin: 100, rMax: 400, sp: 200 }), tall = product('t', { H: 250, L: 60 }, [-300, 0, 0]);
  const { w } = line([s, tall], { run: 1, v: 300 }); run(w, 2);
  const ev = w.events.filter(e => e.kind === 'sensor');
  ok(st(w, 'u').n === 0 && !ev.length, `a 250 mm box passing under a laser (h 300, rMin 100, sp 200) is never detected (blind zone): count ${st(w, 'u').n}`);
}

// ======== encoder
{
  const bad = [];
  for (const v of [50, 150, 333, 1000, 3000]) for (const E of [5, 7, 100]) {
    const per = v * DT / E; if (per > 20) continue;
    const e = sensor('e', { kind: 'encoder', outEvery: E }), { w } = line([e], { run: 1, v });
    run(w, 3);
    const tr = w.belt.get('conv'), want = Math.floor(tr / E + 1e-6);
    if (st(w, 'e').n !== want) bad.push(`v ${v} E ${E}: ${st(w, 'e').n} (want ${want})`);
  }
  ok(!bad.length, 'encoder: output pulses = floor(travel / outEvery) at 50…3000 mm/s with outEvery 5, 7, 100 · ' + bad.join(' | '));
  // stop / start (cmdRun) and Reset
  const e = sensor('e', { kind: 'encoder', outEvery: 10 }), { w } = line([e], { run: 1, v: 600 });
  run(w, 1); const n1 = st(w, 'e').n;
  w.cmdRun.set('conv', 0); run(w, 1); const n2 = st(w, 'e').n;
  w.cmdRun.set('conv', 1); run(w, 1); const n3 = st(w, 'e').n;
  ok(n1 === 60 && n2 === 60 && n3 === 120, `encoder: 60 pulses in 600 mm, none while the belt is stopped, 60 more after the start (${n1}, ${n2}, ${n3})`);
  w.resetSim(); run(w, 1);
  ok(st(w, 'e').n === 60 && st(w, 'e').position === 600, `after Reset: 60 pulses in the first 600 mm again (${st(w, 'e').n}, ${st(w, 'e').position})`);
}

// ======== cached segments: a parameter changed in a run reads as a fresh world
{
  const prods = () => [product('a', { L: 60, W: 60, H: 80, mat: 'steel' }, [0, -60, 0]), product('b', { shape: 'cyl', L: 60, H: 160, mat: 'steel' }, [0, 60, 0])];
  const read = (s, k) => J([s.det, s.value, s.cur, k === 'curtain' ? s.beams : null]);
  const CH = [
    ['retro L', { kind: 'retro', L: 400 }, { L: 50 }],
    ['retro h', { kind: 'retro', L: 400, h: 40 }, { h: 120 }],
    ['retro dir', { kind: 'retro', L: 400, h: 120 }, { dir: 'x' }],
    ['fork gap', { kind: 'fork', gap: 30, h: 40 }, { gap: 300 }],
    ['curtain pitch', { kind: 'curtain', L: 400, Hc: 300, pitch: 10 }, { pitch: 30 }],
    ['curtain Hc', { kind: 'curtain', L: 400, Hc: 300, pitch: 10 }, { Hc: 40 }],
    ['curtain h', { kind: 'curtain', L: 400, Hc: 300, pitch: 10 }, { h: 100 }],
    ['kind retro→curtain', { kind: 'retro', L: 400, h: 200 }, { kind: 'curtain', Hc: 300, pitch: 10 }],
    ['kind curtain→laser', { kind: 'curtain', L: 400, Hc: 300, pitch: 10 }, { kind: 'laser', rMin: 30, rMax: 300, off: 170 }],
    ['laser rMin', { kind: 'laser', rMin: 30, rMax: 300, off: 170 }, { rMin: 120 }],
    ['laser rMax', { kind: 'laser', rMin: 30, rMax: 300, off: 170 }, { rMax: 60 }],
    ['laser off', { kind: 'laser', rMin: 30, rMax: 300, off: 170 }, { off: 400 }],
    ['ultra dir z', { kind: 'ultra', M: 18, rMin: 30, rMax: 300, off: 170 }, { dir: 'z', h: 200 }],
    ['diffuse Sn', { kind: 'diffuse', Sn: 200, off: 200 }, { Sn: 50 }],
    ['ind M', { kind: 'ind', M: 30, face: 'nonflush', off: 102 }, { M: 12 }],
    ['ind face', { kind: 'ind', M: 30, face: 'nonflush', off: 102 }, { face: 'flush' }],
    ['cap kind→ind', { kind: 'cap', M: 30, face: 'nonflush', off: 106 }, { kind: 'ind' }],
  ];
  const bad = [];
  for (const [name, p0, ch] of CH) {
    const s = sensor('s', { ...p0 }), A = line([s, ...prods()]);
    run(A.w, 0.2); const before = read(st(A.w, 's'), p0.kind);
    Object.assign(s.p, ch); A.w.step(DT); const k1 = ch.kind || p0.kind, got = read(st(A.w, 's'), k1);
    const B = line([sensor('s', { ...p0, ...ch }), ...prods()]); B.w.step(DT); const want = read(st(B.w, 's'), k1);
    if (got !== want) bad.push(`${name}: ${got} (fresh ${want}; before ${before})`);
    if (got === before) bad.push(`${name}: the change did not change the reading (${got}) — pick another case`);
  }
  ok(!bad.length, `a sensor parameter changed in a run (${CH.length} cases: L, h, dir, gap, pitch, Hc, kind, rMin, rMax, off, Sn, M, face) reads at the next step exactly as a fresh world with the new values · ` + bad.join(' | '));
  // a curtain whose pitch changes in a run: its cached beams have the new count
  const c = sensor('c', { kind: 'curtain', L: 400, Hc: 300, pitch: 10 }), L2 = line([c, product('t', { H: 200 })]); L2.w.step(DT);
  const s0 = st(L2.w, 'c').segs.length; c.p.pitch = 50; L2.w.step(DT);
  ok(s0 === 31 && st(L2.w, 'c').segs.length === 7 && st(L2.w, 'c').beams === 4 && st(L2.w, 'c').value === 190, `a curtain's pitch 10 → 50 in a run: 31 beams → 7, 4 blocked by a 200 mm box (40, 90, 140, 190 mm) (${st(L2.w, 'c').beams})`);
  // a sensor moved in a run (its pose, not a parameter): reads where it is now
  const s = sensor('s', { kind: 'diffuse', Sn: 100, off: 200 }), L3 = line([s, product('b', { L: 40, W: 40 }, [0, 0, 0])]);
  L3.w.step(DT); const o1 = st(L3.w, 's').det; s.pos = [0, 120, 0]; L3.w.place(s); L3.w.step(DT); const o2 = st(L3.w, 's').det;
  ok(!o1 && o2, `a diffuse sensor moved 120 mm closer in a run detects at the next step (${o1} → ${o2})`);
}

// ======== NC added in a run, with delays (F1)
{
  // a 30 mm box at 150 mm/s from x −285 reaches the beam at ~1.7 s, leaves at ~1.9 s
  const bad = [];
  for (const [ton, toff] of [[0, 0], [0.3, 0], [0, 0.05], [0.2, 0.1]]) {
    const box = product('b', { L: 30 }, [-285, 0, 0]), { w } = line([box], { run: 1, v: 150 });
    run(w, 0.5); const nc = sensor('n', { out: 'nc', ton, toff }); nc.parent = { id: 'conv', mount: 'belt' }; w.doc.items.push(nc); w.rebuild(); run(w, 3);
    const ev = w.events.filter(e => e.kind === 'sensor' && e.id === 'n');
    // OFF (detects, after toff), ON again (after ton): the first OFF's dur from 0.5 s, the event count 2
    if (ev.length !== 2 || ev[0].on || !near(ev[0].dur, ev[0].t - 0.5, DT + 1e-9) || !ev[1].on) bad.push(`ton ${ton} toff ${toff}: ${J(ev.map(e => [e.on, +e.t.toFixed(3), e.dur && +e.dur.toFixed(3)]))}`);
  }
  ok(!bad.length, 'an NC eye added at 0.5 s with on / off delays: OFF then ON, the OFF edge\'s dur from 0.5 s · ' + bad.join(' | '));
}
