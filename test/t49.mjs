// Sensors of round 8 on Node (src/simulation/sensors.js, world.js updateSensors): the 14 kinds of one type `sensor`.
// Old photo eyes are the default kind 'retro' and open unchanged; the pure helpers (Sn by barrel and mounting, material
// factors, colour distance, segments, segEnter, sensing); each kind on a conveyor with products placed where the spec's
// acceptance checks put them: inductive (metal only, aluminium at 0.4·Sn), capacitive (cardboard at 0.3·Sn), diffuse
// with background suppression (and looking down at the belt), ultrasonic and laser distance (down: belt 300, box top
// 220; the ±6° sound cone), the light curtain (beams blocked, height), the encoder (pulses, position, output every
// 100 mm, stop, Reset, a camera fired every 100 mm), the cylinder switch on a Pneumatic Cylinder, a Reject Pusher, an
// Air Cylinder and with no host, the limit switch, the colour sensor; the output stage (NC, on-delay, off-delay); Line
// Logic on every kind and the warning on encoder / cylsw; statistics and the event log; materials of products and
// feeders.
import * as THREE from 'three';
import fs from 'fs';
import { World, segEnter, segHitsProduct } from '../src/simulation/world.js';
import { MATS, PRESETS, TYPES, fixItem, fixedNumbers, newItem } from '../src/equipment/catalog.js';
import { beamEnds } from '../src/equipment/builders/sensor.js';
import { SENSOR_KINDS, sKind } from '../src/equipment/kinds.js';
import { MAT_CAP, MAT_IND, SN_CAP, SN_IND, colorDist, curtainN, sensing, sensorHost, sensorSegs, snFor, snRated } from '../src/simulation/sensors.js';
import { ruleProblems, TRIGGERS } from '../src/simulation/logic.js';
import { eventRow, eventsCsv, lineStats } from '../src/simulation/stats.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DT = 1 / 60, near = (a, b, e) => Math.abs(a - b) <= e;
const run = (w, sec) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) w.step(DT); };

// ---- catalog: one type, 14 kinds, the old photo eye is the default
const T = TYPES.sensor, keys = T.size.map(f => f.k);
ok(T.label === 'Sensor' && T.p.kind === 'retro' && T.p.L === 400 && T.p.dir === 'y' && T.p.h === 40 && T.p.show === 1, 'type sensor: label Sensor, default kind retro with the photo eye\'s L 400, dir y, h 40, show 1');
ok(T.size[0].k === 'kind' && T.size[0].opts.length === 14 && T.size[0].opts.every(o => SENSOR_KINDS[o[0]]) && Object.keys(SENSOR_KINDS).length === 14, 'Sensor type has the 14 kinds of SENSOR_KINDS');
ok(JSON.stringify(keys) === JSON.stringify(['kind', 'L', 'gap', 'off', 'dir', 'h', 'Sn', 'M', 'face', 'rMin', 'rMax', 'sp', 'Hc', 'pitch', 'ppr', 'wheel', 'outEvery', 'at', 'tol', 'tcol', 'ctol', 'show']) && JSON.stringify(T.insp.map(f => f.k)) === JSON.stringify(['out', 'ton', 'toff', 'io']), 'Sensor fields in the spec\'s order, the Output group out, ton, toff, io');
const all = [...T.size, ...T.insp];
ok(new Set(all.map(f => f.k)).size === all.length && all.every(f => !f.opts || !(f.opts.length === 2 && f.opts.some(o => o[0] === 1) && f.opts.some(o => o[0] === 0)) || f.k === 'show'), 'each key once; no new option is a 1 / 0 pair (face is flush / nonflush)');
const fld = k => all.find(f => f.k === k);
ok(fld('M').show({ kind: 'ind' }) && !fld('M').show({ kind: 'retro' }) && fld('L').show({ kind: 'curtain' }) && !fld('L').show({ kind: 'fork' }) && !fld('dir').show({ kind: 'encoder' }) && fld('io').show == null && !fld('out').show({ kind: 'encoder' }) && fld('out').show({ kind: 'cylsw' }), 'each field shows for its kinds only (M ind/cap/ultra, L beams + curtain, dir not encoder, out all but encoder, io all)');
ok(JSON.stringify(TYPES.product.p.mat) === '"card"' && TYPES.product.size.map(f => f.k).join() === 'shape,L,W,H,mat,q' && MATS.length === 6 && TYPES.conveyor.p.fMat === 'card' && TYPES.conveyor.feed.some(f => f.k === 'fMat' && f.show({ feed: 1 }) && !f.show({ feed: 0 })), 'product Material (after Height, before Quality, default card), conveyor Product material (feeder on)');

// ---- old files open as the retro photo eye, nothing repaired
fixedNumbers();
const old = fixItem({ id: 'o', type: 'sensor', name: 'E', p: { L: 650, h: 55, dir: 'y' } });
ok(old.p.kind === 'retro' && old.p.L === 650 && old.p.h === 55 && old.p.dir === 'y' && old.p.out === 'no' && old.p.ton === 0 && !fixedNumbers().length, 'a hand-made old sensor { L 650, h 55, dir y } opens as retro, defaulted []');
for (const f of fs.readdirSync('test/fixtures').filter(f => /^line-.*\.json$/.test(f))) {
  const doc = JSON.parse(fs.readFileSync('test/fixtures/' + f, 'utf8')); fixedNumbers();
  const its = doc.items.map(fixItem), ss = its.filter(i => i.type === 'sensor'), fx = fixedNumbers();
  ok(ss.length && ss.every(s => s.p.kind === 'retro') && !fx.length && its.filter(i => i.type === 'product').every(p => p.p.mat === 'card'), `${f}: its photo eyes open as retro, products as card, defaulted []`);
}
const fz = fixItem({ id: 'z', type: 'sensor', p: { kind: 'retro', dir: 'z', M: 8 } });
// (round 8 fix 3, R8-8: a field the kind does not use keeps its value, as kindOpts does on a kind change, so the app's
// own file of an M8 inductive sensor made retro opens unrepaired; a cap sensor uses M, so M8 there becomes 12)
const fc = fixItem({ id: 'c', type: 'sensor', p: { kind: 'cap', M: 8 } });
ok(fz.p.dir === 'y' && fz.p.M === 8 && fc.p.M === 12, 'a file with dir z (Down) on a retro sensor opens with y (alt); M8 stays on retro (Barrel size is not used by it), on a capacitive sensor becomes M12 (alt)');
ok(fixItem({ id: 'c', type: 'sensor', p: { kind: 'cap', M: 8 } }).p.M === 12 && fixItem({ id: 'u', type: 'sensor', p: { kind: 'ultra', M: 12 } }).p.M === 18 && fixItem({ id: 'd', type: 'sensor', p: { kind: 'diffuse', dir: 'z' } }).p.dir === 'z', 'cap M8 opens as M12, ultra M12 as M18 (alt), diffuse keeps dir z');
fixedNumbers();
ok(sKind({}) === 'retro' && sKind({ kind: 'xyz' }) === 'retro' && fixItem({ id: 'x', type: 'sensor', p: { kind: 'xyz' } }).p.kind === 'retro' && fixedNumbers().length === 1, 'an unknown kind is retro (repaired on open)');

// ---- pure helpers
ok(snRated({ kind: 'ind', M: 18, face: 'nonflush' }) === 8 && snRated({ kind: 'ind', M: 30, face: 'flush' }) === 10 && snRated({ kind: 'ind', M: 8, face: 'flush' }) === 1.5 && snRated({ kind: 'cap', M: 30, face: 'nonflush' }) === 25 && snRated({ kind: 'cap', M: 8, face: 'flush' }) === 4 && snRated({ kind: 'retro' }) === null, 'Sn by barrel and mounting (IEC table; cap M8 is M12)');
ok(near(snFor({ kind: 'ind', M: 18, face: 'nonflush' }, 'alu'), 3.2, 1e-9) && snFor({ kind: 'ind', M: 18, face: 'nonflush' }, 'card') === 0 && near(snFor({ kind: 'cap', M: 30, face: 'nonflush' }, 'card'), 7.5, 1e-9) && snFor({ kind: 'cap', M: 30, face: 'nonflush' }, 'nope') === 7.5, 'material factors: ind alu 0.4, card 0; cap card 0.3 (unknown material: card)');
ok(MAT_IND.steel === 1 && MAT_CAP.glass === 0.6 && SN_IND[12][1] === 4 && SN_CAP[18][0] === 8, 'tables MAT_IND, MAT_CAP, SN_IND, SN_CAP');
ok(colorDist('#000000', '#ffffff') === 100 && colorDist('#b98b5e', '#B98B5E') === 0 && colorDist('#b98b5e', 'red') === Infinity && near(colorDist('#b98b5e', '#c0c6cc'), 28.3, 0.1), 'colour distance in % (black-white 100, invalid: no match)');
ok(JSON.stringify(sensorSegs({ L: 400, h: 40, dir: 'y' })) === JSON.stringify([beamEnds({ L: 400, h: 40, dir: 'y' })]) && JSON.stringify(sensorSegs({ kind: 'thru', L: 300, h: 10, dir: 'x' })[0]) === JSON.stringify([[-150, 0, 10], [150, 0, 10]]), 'segments of the two-ended beams are the beam ends');
ok(JSON.stringify(sensorSegs({ kind: 'fork', gap: 50, h: 30, dir: 'y' })) === '[[[0,-25,30],[0,25,30]]]' && JSON.stringify(sensorSegs({ kind: 'diffuse', off: 170, Sn: 150, h: 40, dir: 'y' })) === '[[[0,-170,40],[0,-20,40]]]' && JSON.stringify(sensorSegs({ kind: 'laser', h: 300, rMin: 160, rMax: 450, dir: 'z' })) === '[[[0,0,140],[0,0,-150]]]', 'fork slot, diffuse lens to Sn, laser down from rMin to rMax');
ok(sensorSegs({ kind: 'ind', M: 18, face: 'flush', off: 55, h: 40, dir: 'y' }).length === 5 && sensorSegs({ kind: 'ultra', M: 18, rMin: 30, rMax: 300, off: 170, h: 40, dir: 'y' }).length === 5 && sensorSegs({ kind: 'encoder' }).length === 0 && sensorSegs({ kind: 'curtain', L: 400, h: 5, Hc: 300, pitch: 10, dir: 'y' }).length === 31 && curtainN({ Hc: 5000, pitch: 5 }) === 400, 'ind / ultra five rays, encoder none, curtain one beam every pitch (at most 400)');
const box = { shape: 'box', L: 120, W: 100, H: 80 }, can = { shape: 'cyl', L: 80, H: 120 };
ok(near(segEnter(V(0, -200, 40), V(0, 200, 40), box), 150 / 400, 1e-12) && segEnter(V(0, -200, 90), V(0, 200, 90), box) === -1 && segEnter(V(0, 0, 40), V(0, 200, 40), box) === 0, 'segEnter on a box: the slab entry, −1 when it misses, 0 from inside');
ok(near(segEnter(V(0, -200, 60), V(0, 200, 60), can), 160 / 400, 1e-9) && near(segEnter(V(30, -200, 60), V(30, 200, 60), can), (200 - Math.sqrt(1600 - 900)) / 400, 1e-9) && segEnter(V(41, -200, 60), V(41, 200, 60), can) === -1 && near(segEnter(V(0, 0, 300), V(0, 0, 0), can), 180 / 300, 1e-9), 'segEnter on a cylinder: the round side, off axis, a miss, from above (the top)');
ok(['ind', 'cap'].every(k => sensing({ ...T.p, kind: k }).Sa === Math.round(0.81 * snRated({ ...T.p, kind: k }) * 100) / 100) && sensing({ ...T.p, kind: 'ind', M: 18, face: 'nonflush' }).onAlu === 3.2 && sensing({ ...T.p, kind: 'laser', rMax: 450 }).resolution === 0.01 && sensing({ ...T.p, kind: 'laser', rMax: 5000 }).resolution === 1 && sensing({ ...T.p, kind: 'curtain' }).beams === 31 && sensing({ ...T.p, kind: 'curtain', pitch: 10 }).resolution === 14 && sensing({ ...T.p, kind: 'encoder' }).mmPerPulse === 0.2 && sensing({ ...T.p, kind: 'cylsw' }).host === null && sensing(T.p).beam === 400, 'sensing: Sn, Sa = 0.81·Sn, Sn on aluminium, laser resolution, curtain beams and resolution, mm per pulse, host');

// ---- a conveyor with sensors and products placed on its belt (stopped unless said)
function line(items, cp = {}) {
  const w = new World(new THREE.Scene()), c = newItem('conveyor', { p: { run: 0, L: 1500, W: 300, ...cp } }); c.id = 'conv';
  for (const i of items) if (!i.parent && i.type !== 'conveyor') { i.parent = { id: c.id, mount: 'belt' }; i.pos = i.pos || [0, 0, 0]; }
  w.doc = { items: [c, ...items], logic: [] }; w.rebuild(); return { w, c };
}
const sensor = (id, p, pos = [0, 0, 0]) => { const s = newItem('sensor', { p }); s.id = id; s.pos = pos; return s; };
const product = (id, p = {}, pos = [0, 0, 0], color) => { const it = newItem('product', { p, color }); it.id = id; it.pos = pos; return it; };
const st = (w, id) => w.sens.get(id) || {};
const det1 = (p, prods) => { const s = sensor('s', p), { w } = line([s, ...prods]); w.step(DT); return st(w, 's'); };

// inductive M18 non-flush at off 55: a 100 mm wide box at y 0 is 5 mm from its face
const IND18 = { kind: 'ind', M: 18, face: 'nonflush', off: 55 };
ok(det1(IND18, [product('b', { mat: 'steel' })]).on === true, 'ind18: a steel box 5 mm away is detected (Sn 8)');
ok(det1(IND18, [product('b', { mat: 'card' })]).on === false && det1(IND18, [product('b', { mat: 'alu' })]).on === false, 'ind18: cardboard never, aluminium not at 5 mm (3.2 mm reach)');
ok(det1({ kind: 'ind', M: 12, face: 'nonflush', off: 51.5 }, [product('b', { mat: 'alu' })]).on === true && det1({ kind: 'ind', M: 12, face: 'nonflush', off: 52 }, [product('b', { mat: 'alu' })]).on === false, 'ind12: aluminium at 1.5 mm detected (4 × 0.4 = 1.6), at 2 mm not');
// a feeder of steel boxes: ind counts them; one of cardboard boxes: never
{
  for (const [mat, want] of [['steel', true], ['card', false], ['alu', false]]) {
    const s = sensor('s', IND18, [300, 0, 0]), { w } = line([s], { run: 1, v: 150, feed: 3, fMat: mat });
    run(w, 12);
    const n = st(w, 's').n, prods = w.doc.items.filter(i => i.type === 'product');
    ok(prods.length && prods.every(p => p.p.mat === mat) && (want ? n === 2 : n === 0), `a feeder with Product material ${mat}: products are ${mat}, ind18 counts ${n}`);
  }
}
// capacitive M30 non-flush: cardboard at 0.3 × 25 = 7.5 mm
const CAP30 = { kind: 'cap', M: 30, face: 'nonflush' };
ok(det1({ ...CAP30, off: 55 }, [product('b')]).on && !det1({ ...CAP30, off: 59 }, [product('b')]).on && det1({ ...CAP30, off: 70 }, [product('b', { mat: 'steel' })]).on, 'cap30: cardboard at 5 mm yes, at 9 mm no; steel at 20 mm yes');
// diffuse with background suppression
ok(det1({ kind: 'diffuse', Sn: 150, off: 170 }, [product('b')]).on && !det1({ kind: 'diffuse', Sn: 100, off: 170 }, [product('b')]).on, 'diffuse: a box 120 mm away seen with Sn 150, not with Sn 100');
ok(det1({ kind: 'diffuse', Sn: 300, h: 300, dir: 'z' }, []).on && !det1({ kind: 'diffuse', Sn: 299, h: 300, dir: 'z' }, []).on && det1({ kind: 'diffuse', Sn: 250, h: 300, dir: 'z' }, [product('b')]).on, 'diffuse looking down: Sn ≥ h sees the belt (always ON); Sn 250 sees the 80 mm box top at 220');
// ultrasonic and laser looking down from 300 mm
{
  const U = { kind: 'ultra', M: 30, rMin: 65, rMax: 350, dir: 'z', h: 300, off: 200, sp: 250 }, Lz = { kind: 'laser', rMin: 160, rMax: 450, dir: 'z', h: 300, off: 200, sp: 260 };
  const u0 = det1(U, []), u1 = det1(U, [product('b')]), l0 = det1(Lz, []), l1 = det1(Lz, [product('b')]);
  ok(u0.value === 300 && !u0.on && u1.value === 220 && u1.on, `ultrasonic down: belt 300 (OFF, past sp 250), box → 220 (ON) · ${u0.value}, ${u1.value}`);
  ok(l0.value === 300 && !l0.on && near(l1.value, 220, 0.01) && l1.on, `laser down: belt 300 (OFF), box → 220 ±0.01 (ON) · ${l0.value}, ${l1.value}`);
  ok(det1({ ...U, rMax: 250 }, []).value === null && det1({ ...U, rMin: 310 }, []).value === null, 'the belt outside the measuring range is not measured (value null)');
  ok(det1({ ...U, sp: 0 }, []).on, 'switch point 0: ON whenever something is in range');
}
// ultrasonic cone ±6°: a product 20 mm off the axis at 200 mm
{
  const P = { rMin: 30, rMax: 300, off: 170 }, offAxis = () => [product('b', { L: 10, W: 20, H: 80 }, [25, 40, 0])]; // x 20..30, y 30..50
  const u = det1({ kind: 'ultra', M: 18, ...P }, offAxis()), l = det1({ kind: 'laser', ...P }, offAxis());
  ok(u.value != null && near(u.value, 200 / Math.cos(6 * Math.PI / 180), 1) && u.on && l.value === null && !l.on, `the sound cone sees a product 20 mm off the axis at 200 mm (${u.value} mm), the laser does not`);
}
// light curtain, pitch 10 from 5 mm
{
  const C = { kind: 'curtain', L: 400, h: 5, Hc: 300, pitch: 10 };
  const b = det1(C, [product('b')]), k = det1(C, [product('k', { shape: 'cyl', L: 80, H: 120 })]), e = det1(C, []);
  ok(b.on && b.beams === 8 && b.value === 75, `an 80 mm box blocks 8 beams, height 75 mm (${b.beams}, ${b.value})`);
  ok(k.beams === 12 && k.value === 115 && !e.on && e.value === null && e.beams === 0, `a 120 mm can blocks 12 beams (${k.beams}), an empty curtain none`);
}
// limit switch: roller front at y −off
ok(det1({ kind: 'limit', off: 52 }, [product('b')]).on && !det1({ kind: 'limit', off: 58 }, [product('b')]).on, 'limit switch: a box 2 mm from the roller presses it (6 mm contact zone), 8 mm away not');
// colour sensor taught #b98b5e ±15 %
{
  const Cs = { kind: 'color', Sn: 20, off: 60, tcol: '#b98b5e', ctol: 15 };
  const a = det1(Cs, [product('b', {}, [0, 0, 0], '#b98b5e')]), c = det1(Cs, [product('k', { shape: 'cyl', L: 80, H: 120 }, [0, -5, 0], '#c0c6cc')]);
  ok(a.on && a.value === '#b98b5e' && !c.on && c.value === '#c0c6cc', `colour sensor: the default box ON (value ${a.value}), a #c0c6cc can OFF (value ${c.value})`);
}
// fork and fibre: the slot / heads beam
ok(det1({ kind: 'fork', gap: 50, h: 30 }, [product('b', { L: 20, W: 20, H: 40 })]).on && !det1({ kind: 'fork', gap: 50, h: 30 }, [product('b', { L: 20, W: 20, H: 40 }, [0, 40, 0])]).on, 'fork: a small part in the slot is seen, one beside the slot not');
ok(det1({ kind: 'fiber', L: 100, h: 30 }, [product('b', { L: 20, W: 20, H: 40 })]).on && det1({ kind: 'thru' }, [product('b')]).on, 'fibre heads 100 mm apart and a through-beam see a product between them');

// ---- the output stage
{
  // a 30 mm box at 150 mm/s: 0.2 s in the beam
  const pass = (p, sec = 4) => { const s = sensor('s', p, [0, 0, 0]), { w } = line([s, product('b', { L: 30 }, [-300, 0, 0])], { run: 1, v: 150 }); run(w, sec); return { w, ev: w.events.filter(e => e.kind === 'sensor'), s: st(w, 's') }; };
  const no = pass({}), on0 = no.ev.find(e => e.on), off0 = no.ev.find(e => !e.on);
  ok(no.ev.length === 2 && near(off0.dur, 0.2, DT + 1e-9) && no.s.n === 1, `NO: ON 0.2 s (${off0.dur.toFixed(3)})`);
  const nc = sensor('n', { out: 'nc' }), { w: wn } = line([nc]); wn.step(DT);
  ok(st(wn, 'n').on && !wn.events.length, 'NC: ON at the start with nothing to detect, no event');
  const ncp = pass({ out: 'nc' });
  ok(ncp.ev.length === 2 && ncp.ev[0].on === false && ncp.ev[1].on === true && ncp.s.n === 1 && ncp.ev[0].product === 'b' && near(ncp.ev[0].t, on0.t, 1e-9) && near(ncp.ev[1].t, off0.t, 1e-9), 'NC: the product turns it OFF (count 1), clear turns it ON again, at the same times as NO');
  const d3 = pass({ ton: 0.3 });
  ok(!d3.ev.length && d3.s.n === 0, 'On-delay 0.3 s filters a 0.2 s pass');
  const d1 = pass({ ton: 0.1 }), a1 = d1.ev.find(e => e.on), b1 = d1.ev.find(e => !e.on);
  ok(d1.ev.length === 2 && near(a1.t - on0.t, 0.1, DT + 1e-9) && near(b1.t, off0.t, DT + 1e-9), `On-delay 0.1 s: ON 0.1 s later, OFF when the product leaves (${(a1.t - on0.t).toFixed(3)} s)`);
  const d5 = pass({ toff: 0.5 }), b5 = d5.ev.find(e => !e.on);
  ok(d5.ev.length === 2 && near(b5.dur, 0.7, DT + 1e-9) && near(b5.t - off0.t, 0.5, DT + 1e-9), `Off-delay 0.5 s stretches the pulse to 0.7 s (${b5.dur.toFixed(3)})`);
  // a product through the beam within one step (swept) with off-delay: ON now, OFF toff later
  const fast = (p) => { const s = sensor('s', p, [0, 0, 0]), { w } = line([s, product('b', { L: 10, W: 10 }, [-213, 0, 0])], { run: 1, v: 3000 }); run(w, 1); return w.events.filter(e => e.kind === 'sensor'); };
  const f0 = fast({}), f1 = fast({ toff: 0.3 });
  ok(f0.length === 2 && f0[0].t === f0[1].t && f0[1].dur === 0 && f1.length === 2 && near(f1[1].t - f1[0].t, 0.3, DT + 1e-9), 'a product through the beam within one step: ON and OFF at once (dur 0); with off-delay 0.3 s the OFF comes 0.3 s later');
}

// ---- encoder on a conveyor at 150 mm/s
{
  const enc = sensor('e', { kind: 'encoder', ppr: 1000, wheel: 200, outEvery: 100 }), { w, c } = line([enc], { run: 1, v: 150 });
  run(w, 10);
  const e = st(w, 'e'), on = w.events.filter(x => x.kind === 'sensor' && x.on);
  ok(near(e.position, 1500, 0.1) && Math.abs(e.pulses - 7500) <= 25 && e.value === e.pulses, `after 10 s: position ${e.position} mm, pulses ${e.pulses} (1500 × 1000 / 200 = 7500)`);
  ok(e.n === 15 && on.length === 15 && on.every(x => x.value > 0 && x.product === null), `15 output pulses with outEvery 100 (${e.n}), each event with its pulses as value`);
  const offs = w.events.filter(x => x.kind === 'sensor' && !x.on);
  ok(offs.every(x => near(x.dur, DT, 1e-9)) && on.every((x, k) => !offs[k] || near(offs[k].t - x.t, DT, 1e-9)), 'each output pulse is ON for one step');
  w.cmdRun.set(c.id, 0); const p0 = e.pulses; run(w, 2);
  ok(st(w, 'e').pulses === p0 && st(w, 'e').n === 15, 'a stopped conveyor stops the counting');
  w.resetSim(); w.rebuild(); w.step(DT);
  ok(st(w, 'e').pulses === 12 && st(w, 'e').n === 0 && !w.events.length, 'Reset clears the count and the pulses (one step after: 2.5 mm, 12 pulses)');
  const lone = sensor('x', { kind: 'encoder', outEvery: 100 }), { w: w2 } = line([lone], { run: 1 }); lone.parent = null; w2.rebuild(); run(w2, 3);
  ok(st(w2, 'x').pulses === 0 && st(w2, 'x').n === 0 && sensorHost(w2.doc.items, lone) === null, 'an encoder on no conveyor never counts');
  // encoder pulse → camera trigger: a camera fired every 100 mm of belt
  const cam = newItem('camera', { p: { trig: 'logic' } }); cam.id = 'cam'; cam.pos = [0, 0, 1500];
  const enc2 = sensor('e', { kind: 'encoder', outEvery: 100 }), { w: w3 } = line([enc2, cam], { run: 1, v: 150 });
  w3.doc.logic = [{ id: 'r1', name: 'Cam', on: true, when: { type: 'sensor', id: 'e', edge: 'on' }, delay: 0, then: [{ do: 'camera', id: 'cam' }] }];
  run(w3, 10);
  ok(w3.cams.get('cam') && w3.cams.get('cam').n === 15 && w3.lg.fired.get('r1') === 15, `When encoder ON → Trigger camera: 15 shots in 1500 mm of belt (${w3.cams.get('cam') && w3.cams.get('cam').n})`);
}

// ---- cylinder switch
{
  // on a Pneumatic Cylinder (preset cyl: recip A −50 ↔ B 50, dwell 1 s)
  const cylP = PRESETS.find(p => p.id === 'cyl').p, lin = newItem('linear', { p: cylP }); lin.id = 'lin';
  const swB = sensor('b', { kind: 'cylsw', at: 'B', tol: 3 }), swA = sensor('a', { kind: 'cylsw', at: 'A', tol: 1 });
  for (const s of [swB, swA]) s.parent = { id: 'lin', mount: 'car' };
  const w = new World(new THREE.Scene()); w.doc = { items: [lin, swB, swA], logic: [] }; w.rebuild();
  let arrB = 0, arrA = 0, wasB = false, wasA = false, okOn = true, movingOff = true;
  for (let k = 0; k < 600; k++) {
    w.step(DT); const x = w.linPos(lin), atB = Math.abs(x - 50) <= 3 + 1e-9, atA = Math.abs(x + 50) <= 1 + 1e-9;
    if (atB && !wasB) arrB++; if (atA && !wasA) arrA++; wasB = atB; wasA = atA;
    if (st(w, 'b').on !== atB || st(w, 'a').on !== atA) okOn = false;
    if (Math.abs(x) < 40 && (st(w, 'b').on || st(w, 'a').on)) movingOff = false;
  }
  ok(okOn && movingOff && arrB >= 3 && st(w, 'b').n === arrB && st(w, 'a').n === arrA, `reed switches on a Pneumatic Cylinder: ON at B (±3) and at A (±1), OFF while moving, counts = arrivals (B ${st(w, 'b').n} = ${arrB}, A ${st(w, 'a').n} = ${arrA})`);
  ok(w.events.filter(e => e.kind === 'sensor').every(e => e.product === null && !('value' in e)), 'cylinder switch events name no product and carry no value');
  // on a reject pusher: at B after a fire, during its dwell
  const pu = newItem('pusher'); pu.id = 'pu'; const sp = sensor('p', { kind: 'cylsw', at: 'B', tol: 3 }); sp.parent = { id: 'pu', mount: 'body' };
  const w2 = new World(new THREE.Scene()); w2.doc = { items: [pu, sp], logic: [] }; w2.rebuild();
  w2.step(DT); const before = st(w2, 'p').on; w2.firePusher(pu); run(w2, 0.55);
  const full = st(w2, 'p').on; run(w2, 1.5);
  ok(!before && full && !st(w2, 'p').on && st(w2, 'p').n === 1, 'on a Reject Pusher: OFF retracted, ON at full stroke after a fire, OFF when back (count 1)');
  // on a static air cylinder
  const ac = ext => { const c = newItem('aircyl', { p: { ext } }); c.id = 'ac'; const a = sensor('B', { kind: 'cylsw', at: 'B' }), b = sensor('A', { kind: 'cylsw', at: 'A' }); a.parent = b.parent = { id: 'ac', mount: 'body' }; const w = new World(new THREE.Scene()); w.doc = { items: [c, a, b], logic: [] }; w.rebuild(); w.step(DT); return [st(w, 'B').on, st(w, 'A').on]; };
  ok(JSON.stringify(ac(1)) === '[true,false]' && JSON.stringify(ac(0)) === '[false,true]', 'on an Air Cylinder: B ON iff the rod is extended, A iff retracted');
  const lone = sensor('l', { kind: 'cylsw' }), { w: w4 } = line([lone]); run(w4, 1);
  ok(!st(w4, 'l').on && !st(w4, 'l').n, 'a cylinder switch with no cylinder is never ON');
}

// ---- Line Logic on every kind, the warning
{
  const kinds = { retro: {}, thru: {}, diffuse: { Sn: 150, off: 170 }, fiber: { L: 400 }, fork: { gap: 200, h: 30 }, color: { Sn: 20, off: 60 }, ind: { ...IND18 }, cap: { ...CAP30, off: 55 },
    ultra: { M: 30, rMin: 65, rMax: 350, dir: 'z', h: 300, sp: 250 }, laser: { rMin: 160, rMax: 450, dir: 'z', h: 300, sp: 260 }, curtain: { L: 400, h: 5, Hc: 300 }, limit: { off: 52 } };
  const res = [];
  for (const [k, p] of Object.entries(kinds)) {
    const s = sensor('s', { kind: k, ...p }, [300, 0, 0]), { w, c } = line([s], { run: 1, v: 150, feed: 3, fMat: 'steel' });
    w.doc.logic = [{ id: 'r', name: 'Stop', on: true, when: { type: 'sensor', id: 's', edge: 'on' }, delay: 0, then: [{ do: 'conveyor', id: c.id, run: false }] }];
    run(w, 12); res.push([k, w.lg.fired.get('r') || 0, w.cmdRun.get(c.id)]);
  }
  ok(res.every(([, n, r]) => n === 1 && r === 0), `When Sensor ON → Stop conveyor fires for every kind seeing a product: ${res.map(([k, n]) => `${k} ${n}`).join(', ')}`);
  const its = [sensor('e', { kind: 'encoder' }), sensor('w', { kind: 'cylsw' }), sensor('r', {})]; its[0].name = 'Enc';
  const prob = id => ruleProblems({ when: { type: 'sensor', id, edge: 'on', result: 'NG' }, then: [{ do: 'wait', s: 1 }] }, its);
  ok(prob('e').some(p => p.level === 'warn' && p.msg === 'When: Enc sees no product, so "product inspected NG" never matches') && prob('w').some(p => p.level === 'warn') && !prob('r').length, 'a product-result rule on an encoder or cylinder switch is warned about; on a photo eye not');
  ok(TRIGGERS.sensor.label === 'Sensor' && /encoder pulse/.test(TRIGGERS.sensor.summary) && ruleProblems({ when: { type: 'sensor', id: '', edge: 'on' }, then: [{ do: 'wait', s: 1 }] }, its).some(p => p.msg === 'When: no sensor chosen'), 'trigger label Sensor; "When: no sensor chosen"');
}

// ---- statistics and the event log
{
  const L = sensor('L', { kind: 'laser', rMin: 160, rMax: 450, dir: 'z', h: 300, sp: 260 }, [0, 0, 0]), E = sensor('E', {}, [200, 0, 0]), C = sensor('C', { kind: 'curtain', L: 400, h: 5, Hc: 300 }, [-200, 0, 0]);
  L.name = 'Laser'; E.name = 'Eye'; C.name = 'Curtain';
  const { w } = line([L, E, C], { run: 1, v: 150, feed: 3 }); run(w, 12);
  const s = lineStats(w), rl = s.sensors.find(x => x.id === 'L'), re = s.sensors.find(x => x.id === 'E');
  ok(rl.kind === 'laser' && re.kind === 'retro' && 'value' in rl && re.value === null && rl.count >= 1 && s.sensors.find(x => x.id === 'C').count >= 1, 'stats sensors: kind and current value per sensor');
  const lev = w.events.find(e => e.id === 'L' && e.on), lrow = eventRow(w, lev), loff = eventRow(w, w.events.find(e => e.id === 'L' && !e.on)), eoff = eventRow(w, w.events.find(e => e.id === 'E' && !e.on));
  const coff = eventRow(w, w.events.find(e => e.id === 'C' && e.on));
  ok(near(lev.value, 220, 0.01) && lrow.detail === '220 mm' && /^ON [\d.]+ s · 300 mm$/.test(loff.detail) && /^blocked [\d.]+ s$/.test(eoff.detail) && coff.detail === '75 mm (8 beams)', `event rows: laser ON "${lrow.detail}", OFF "${loff.detail}", photo eye "${eoff.detail}", curtain "${coff.detail}"`);
  ok(eventsCsv(w).split('\n').some(l => /,Laser,.*,ON,,220 mm$/.test(l)), 'the CSV rows carry the value text');
  ok(!('value' in w.events.find(e => e.id === 'E')), 'a photo eye\'s events carry no value (as before)');
}
// ---- the beam handle and a hidden sensor (the model's own handles: mov.beam always; the rest where the model has them)
{
  const s = sensor('s', { kind: 'ind', M: 18, face: 'nonflush', off: 55, show: 0 }), { w } = line([s, product('b', { mat: 'steel' })]); w.step(DT);
  const r = w.rt.get('s');
  ok(r.mov.beam && !r.mov.beam.visible && st(w, 's').det, 'Show beam No hides the zone; the sensor still detects');
}
