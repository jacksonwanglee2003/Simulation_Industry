// Agent C (tester), round 9 verify pass (fix 1, 1826d0b), engine level:
// - every AC motor (all 33 power × pole rows, B3 / B5 / B14, 50 and 60 Hz, with and without an inverter) rests on the
//   floor: the lowest point of its model is z 0 (±0.05 mm), its axis height B3 H, B5 max(P5/2, 0.47·AC), B14 0.47·AC
//   (lead decision SPEC-1 / R9-3); every stepper too; nothing NaN.
// - drive-geo chainPoses / topOf / samePose / kids (fix 1): a 3-gearbox chain from a motor (downstream) and the same
//   chain grown from the equipment (upstream, motor at the leaf) at an arbitrary pose: chainPoses are snapPose of each
//   link and, put in place, every in / out pair coincides in world (1e-3 mm, axis dot > 0.999999); a branch gives [];
//   samePose's tolerances; topOf stops at non-drive parents.
// - F2: snapRole of a gearbox on a free gearbox is 'behind', on a gearbox under a motor 'gear', in a chain hanging from
//   equipment with no motor 'behind'.
// - World drive cache (F5): during a run the chain and effective params of a motor-driven conveyor are the same objects
//   step after step (nothing allocated per step); Reset (rebuild) clears it; drvNow 0 at t 0 for conveyors, axes and
//   tables (R9-2 / SPEC-3) and non-zero while they move.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import * as G from '../src/equipment/drive-geo.js';
import { AC_P, AC_TABLE } from '../src/equipment/drives.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x), D2R = Math.PI / 180;
const mk = (type, id, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = id; if (parent) it.parent = { id: parent, mount: 'body' }; return Object.assign(it, extra); };
const world = items => { const w = new World(new THREE.Scene()); w.doc = { items, logic: [], mates: [] }; w.rebuild(); w.root.updateMatrixWorld(true); return w; };
const portW = (w, id, q) => {
  const g = w.rt.get(id).g; g.updateMatrixWorld(true);
  return g.matrixWorld.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...q.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...q.rot.map(a => a * D2R), 'ZYX')), new THREE.Vector3(1, 1, 1)));
};
const posOf = m => new THREE.Vector3().setFromMatrixPosition(m), xOf = m => new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
const same = (a, b) => posOf(a).distanceTo(posOf(b)) <= 1e-3 && xOf(a).dot(xOf(b)) > 0.999999;
const gap = (a, b) => posOf(a).distanceTo(posOf(b)).toFixed(3);
const bad = x => JSON.stringify(x, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? '§BAD§' : v).includes('§BAD§');
// the lowest point of a model, from every mesh's geometry (instanced meshes per instance)
function minZ(g) {
  g.updateMatrixWorld(true);
  let z = Infinity; const v = new THREE.Vector3(), m = new THREE.Matrix4();
  g.traverse(o => {
    if (!o.geometry || !o.geometry.attributes.position) return;
    const a = o.geometry.attributes.position, n = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < n; k++) {
      if (o.isInstancedMesh) { o.getMatrixAt(k, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m); if (v.z < z) z = v.z; }
    }
  });
  return z;
}

// ======== every AC motor rests on the floor
{
  const off = [], axis = [], nan = []; let n = 0;
  for (const poles of [2, 4, 6]) for (const P of AC_P) for (const mnt of ['B3', 'B5', 'B14']) for (const [hz, vfd] of [[50, 0], [60, 0], [50, 1]]) {
    const it = mk('motor', 'm', { kind: 'ac', P, poles, mnt, hz, vfd, fo: 80 }), w = world([it]);
    const z = minZ(w.rt.get('m').g), f = G.AC_FRAME[AC_TABLE[poles][P][0]], za = G.ports(it).out.pos[2];
    const want = mnt === 'B3' ? f.H : mnt === 'B5' ? Math.max(f.P5 / 2, 0.47 * f.AC) : 0.47 * f.AC;
    n++;
    if (!(Math.abs(z) <= 0.05)) off.push(`${P} kW ${poles}p ${mnt} ${hz} Hz vfd ${vfd}: min z ${z.toFixed(3)}`);
    if (Math.abs(za - want) > 1e-6) axis.push(`${P} kW ${poles}p ${mnt}: axis ${za} want ${want}`);
    if (bad(G.ports(it)) || !Number.isFinite(z)) nan.push(`${P} ${poles} ${mnt}`);
  }
  ok(n === 297 && !off.length, `all ${n} AC motors (33 power × pole rows × B3 / B5 / B14 × 50 Hz / 60 Hz / inverter) rest on the floor: lowest point z 0 ± 0.05 mm · ` + off.slice(0, 6).join(' | '));
  ok(!axis.length, 'AC axis heights: B3 H, B5 max(P5/2, 0.47·AC), B14 0.47·AC · ' + axis.slice(0, 4).join(' | '));
  ok(!nan.length, 'no NaN in any AC motor\'s ports or model · ' + nan.slice(0, 4).join(' | '));
  const st = [];
  for (const s of ['17S', '17M', '17L', '23S', '23L', '34S', '34L']) { const w = world([mk('motor', 'm', { kind: 'step', st: s })]), z = minZ(w.rt.get('m').g); if (Math.abs(z) > 0.05) st.push(`${s} ${z.toFixed(3)}`); }
  ok(!st.length, 'every stepper rests on the floor · ' + st.join(' | '));
  // a motor moved by a later kind / mounting change still rests on the floor (the builder reads the params afresh)
  const it = mk('motor', 'm', { kind: 'step', st: '34L' }), w = world([it]);
  it.p.kind = 'ac'; it.p.mnt = 'B14'; it.p.P = 5.5; it.p.poles = 6; w.rebuild();
  ok(Math.abs(minZ(w.rt.get('m').g)) <= 0.05 && G.ports(it).out.pos[2] === Math.round(0.47 * 265 * 1e6) / 1e6, 'a stepper changed to a 5.5 kW 6-pole B14 AC motor (frame 132M): on the floor, axis 0.47·265');
}

// ======== chainPoses, both directions, 3 gearboxes, at an arbitrary pose
{
  const R = [12, -20, 33];
  // downstream: motor → planetary → worm → bevel
  const dn = [mk('motor', 'm', { kind: 'ac', P: 1.1, poles: 4, mnt: 'B5' }, null, { pos: [500, -300, 200], rot: R }), mk('gearbox', 'g1', { kind: 'pl', F: 90, ratio: 120 }, 'm'), mk('gearbox', 'g2', { kind: 'worm', a: 63, ratio: 40 }, 'g1'), mk('gearbox', 'g3', { kind: 'bevel', sz: 3, ratio: 20 }, 'g2')];
  const cp = G.chainPoses(dn, dn[0]);
  ok(J(cp.map(q => q.id)) === J(['g1', 'g2', 'g3']) && cp.every((q, k) => { const s = G.snapPose(dn[k + 1], dn[k], dn); return G.samePose(q, s); }), 'chainPoses from a motor: one pose per gearbox, each the snapPose of a gearbox on its parent (input on output)');
  for (const q of cp) Object.assign(dn.find(i => i.id === q.id), { pos: q.pos, rot: q.rot });
  let w = world(dn);
  const pr = [['g1', 'm'], ['g2', 'g1'], ['g3', 'g2']].filter(([c, p]) => !same(portW(w, c, G.ports(dn.find(i => i.id === c)).in), portW(w, p, G.ports(dn.find(i => i.id === p)).out)));
  ok(!pr.length, 'put in place (World matrices), every gearbox input sits on its parent\'s output (1e-3 mm, dot > 0.999999) · ' + pr.join(' '));
  // upstream: the same parts grown from a gearbox at the top, the motor at the leaf
  const up = [mk('gearbox', 'g3', { kind: 'bevel', sz: 3, ratio: 20 }, null, { pos: [-800, 400, 50], rot: R }), mk('gearbox', 'g2', { kind: 'worm', a: 63, ratio: 40 }, 'g3'), mk('gearbox', 'g1', { kind: 'pl', F: 90, ratio: 120 }, 'g2'), mk('motor', 'm', { kind: 'step', st: '34L' }, 'g1')];
  const cu = G.chainPoses(up, up[0]);
  ok(J(cu.map(q => q.id)) === J(['g2', 'g1', 'm']) && cu.every((q, k) => G.samePose(q, G.snapPose(up[k + 1], up[k], up))), 'chainPoses from a gearbox at the top: output on the parent\'s input for each gearbox, the motor behind the last (snapPose \'behind\' / \'motor\')');
  for (const q of cu) Object.assign(up.find(i => i.id === q.id), { pos: q.pos, rot: q.rot });
  w = world(up);
  const by = id => up.find(i => i.id === id);
  const pu = [['g2', 'g3'], ['g1', 'g2'], ['m', 'g1']].filter(([c, p]) => !same(portW(w, c, G.ports(by(c)).out), portW(w, p, G.ports(by(p)).in)));
  ok(!pu.length, 'put in place, every output sits on its parent\'s input (motor → g1 → g2 → g3) · ' + pu.map(([c, p]) => c + ' ' + gap(portW(w, c, G.ports(by(c)).out), portW(w, p, G.ports(by(p)).in))).join(' '));
  // a branch: no poses; topOf
  const br = [...up, mk('gearbox', 'gx', { kind: 'pl' }, 'g2')];
  ok(J(G.chainPoses(br, br[0])) === '[]' && J(G.chainPoses(up, null)) === '[]', 'chainPoses of a branching chain (two gearboxes under one) or of no root: []');
  const C = mk('conveyor', 'C', { drive: 'motor' }), t1 = [C, mk('motor', 'm', {}, 'C'), mk('gearbox', 'g', {}, 'm'), mk('camera', 'cam', {}, 'g')];
  ok(G.topOf(t1, t1[2]).id === 'm' && G.topOf(t1, t1[1]).id === 'm' && G.topOf(up, up[3]).id === 'g3' && G.topOf(t1, C).id === 'C' && J(G.kids(t1, 'g').map(i => i.id)) === '[]', 'topOf walks up through drive parts only (stops under the conveyor); kids lists drive parts only (not a camera)');
  // samePose tolerances
  ok(G.samePose({ pos: [1, 2, 3], rot: [0, 0, 90] }, { pos: [1.0009, 2, 3], rot: [0, 0, 90.00005] }) && !G.samePose({ pos: [1, 2, 3], rot: [0, 0, 90] }, { pos: [1.0012, 2, 3], rot: [0, 0, 90] }) && !G.samePose({ pos: [0, 0, 0], rot: [0, 0, 0] }, { pos: [0, 0, 0], rot: [0, 0, 0.001] }) && G.samePose({ pos: [0, 0, 0], rot: [180, 0, 0] }, { pos: [0, 0, 0], rot: [-180, 0, 0] }), 'samePose: ≤ 1e-3 mm and rotation matrices within 1e-6 (180° = −180°); 0.0012 mm or 0.001° is not the same');
}

// ======== F2: snap roles in the three situations
{
  const g1 = mk('gearbox', 'g1'), g2 = mk('gearbox', 'g2'), m = mk('motor', 'm'), C = mk('conveyor', 'C', { drive: 'motor' });
  ok(G.snapRole(g2, g1, [g1, g2]) === 'behind', 'a gearbox on a free gearbox: behind (the motor will be the leaf)');
  const a = [m, { ...g1, parent: { id: 'm', mount: 'body' } }, g2];
  ok(G.snapRole(g2, a[1], a) === 'gear', 'a gearbox on a gearbox under a motor: gear (downstream)');
  const b = [C, { ...g1, parent: { id: 'C', mount: 'body' } }, g2];
  ok(G.snapRole(g2, b[1], b) === 'behind' && G.snapRole(m, b[1], b) === 'motor' && G.snapRole(g1, C, b) === 'host', 'a gearbox on a gearbox hanging from a conveyor: behind; a motor on it: motor; a gearbox on the conveyor: host');
  ok(G.snapRole(m, m) === null && G.snapRole(mk('motor', 'm2'), m) === null && G.snapRole(mk('servo', 's'), mk('conveyor', 'C2', { drive: 'set' })) === null, 'no snap: a part on itself, a motor on a motor, a servo on a Drive set conveyor');
}

// ======== World drive cache (F5) and drvNow at time 0 (R9-2)
{
  const C = mk('conveyor', 'C', { drive: 'motor', run: 1 }), m = mk('motor', 'm', {}, 'C'), g = mk('gearbox', 'g', { ratio: 20, F: 90 }, 'm');
  const L = mk('linear', 'L', { drive: 'motor', lead: 10 }, null, { pos: [0, 2000, 0] }), ms = mk('motor', 'ms', { kind: 'step' }, 'L');
  const T = mk('rotary', 'T', { drive: 'motor', itab: 10 }, null, { pos: [0, 4000, 0] }), sv = mk('servo', 'sv', { gb: 'pl', ratio: 10 }, 'T');
  const w = world([C, m, g, L, ms, T, sv]);
  const z0 = ['C', 'L', 'T'].map(id => w.drvNow(w.doc.items.find(i => i.id === id)));
  ok(z0.every(r => r && r.motorRpm === 0 && r.outRpm === 0), 'drvNow at t 0: motor and output 0 rpm for the conveyor, the stepper axis and the servo table · ' + J(z0));
  w.step(0.02);
  const d1 = w.drv(C), e1 = w.ep(C);
  for (let k = 0; k < 50; k++) w.step(0.02);
  ok(w.drv(C) === d1 && w.ep(C) === e1 && w.drv(L) === w.drv(L) && w.dc.size === 3, 'in a run the drive chain and effective params are the same objects step after step (cached for the run: 3 driven items)');
  const r1 = w.drvNow(C);
  ok(Math.abs(r1.motorRpm - 1440) < 1e-9 && Math.abs(r1.outRpm - 72) < 1e-9 && Math.abs(e1.v - 376.99111843) < 1e-6, 'running: the conveyor motor 1440 rpm, output 72, belt 376.991 mm/s');
  ok([L, T].every(E => { const r = w.drvNow(E); return r && Number.isFinite(r.motorRpm) && r.motorRpm >= 0; }), 'axis and table drvNow finite while running');
  // Reset (resetSim, time 0) then an edit (a param changed, the scene rebuilt as changed() does): the new ratio is seen
  w.resetSim();
  ok(w.dc.size === 0 && w.drvNow(C).motorRpm === 0 && w.dc.size === 0, 'Reset clears the drive cache; at t 0 nothing is cached (drvNow 0)');
  g.p.ratio = 40; w.rebuild(); w.step(0.02);
  ok(Math.abs(w.ep(C).v - 376.99111843 / 2) < 1e-6 && w.drvNow(C).outRpm === 36, 'after Reset an edited ratio 40 is used in the next run: 188.5 mm/s, 36 rpm out');
  ok(!bad([w.drvNow(C), w.drvNow(L), w.drvNow(T), w.ep(C)]), 'no NaN in drvNow / ep');
}
