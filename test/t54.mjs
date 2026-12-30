// Agent C (tester), round 9: snapping geometry (spec sections 4.1 and 5; src/equipment/drive-geo.js) checked with
// the World's own THREE matrices:
// - ports of every kind / size finite; each model's output shaft group (mov.shaft / gbShaft) sits on its out port
//   with its local X along the port's +X (the shaft the simulation turns is the one the next part snaps to).
// - snapPose: a gearbox on a motor / servo / gearbox (input on output), a motor behind a gearbox (output on input),
//   1e-3 mm and axis dot > 0.999999 in world, at an arbitrary parent pose; the worm and bevel outputs point +Y.
// - seatPose / reseat: a motor on a conveyor → its out port on drivePoint; a gearbox then snapped to that motor and
//   the chain re-seated → the gearbox output on drivePoint, the motor pushed back by Lg along the drive axis; a
//   vertical linear axis points down; a rotary table; a chain motor → planetary → helical → bevel still ends on the
//   point; a chain grown from the equipment (E → gearbox → motor); 'behind' gearboxes; dir −1 conveyors.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import * as G from '../src/equipment/drive-geo.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x), D2R = Math.PI / 180;
const mk = (type, id, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = id; if (parent) it.parent = { id: parent, mount: 'body' }; return Object.assign(it, extra); };
const world = items => { const w = new World(new THREE.Scene()); w.doc = { items, logic: [], mates: [] }; w.rebuild(); w.root.updateMatrixWorld(true); return w; };
// the world matrix of a port of item id (THREE, from the World's groups)
const portW = (w, id, q) => {
  const g = w.rt.get(id).g; g.updateMatrixWorld(true);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...q.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...q.rot.map(a => a * D2R), 'ZYX')), new THREE.Vector3(1, 1, 1));
  return g.matrixWorld.clone().multiply(m);
};
const posOf = m => new THREE.Vector3().setFromMatrixPosition(m), xOf = m => new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
const same = (a, b, tol = 1e-3) => posOf(a).distanceTo(posOf(b)) <= tol && xOf(a).dot(xOf(b)) > 0.999999;
const desc = (a, b) => `${posOf(a).toArray().map(v => v.toFixed(3))} x${xOf(a).toArray().map(v => v.toFixed(3))} vs ${posOf(b).toArray().map(v => v.toFixed(3))} x${xOf(b).toArray().map(v => v.toFixed(3))}`;
const finite = x => J(x) && !/null/.test(J(x)) && JSON.stringify(x, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? 'BAD' : v).indexOf('BAD') < 0;

// every drive part variant
const VARIANTS = [];
for (const P of [0.18, 0.37, 0.75, 1.5, 2.2, 5.5]) for (const poles of [2, 4, 6]) for (const mnt of ['B3', 'B5', 'B14']) VARIANTS.push(['motor', { kind: 'ac', P, poles, mnt }]);
for (const st of ['17S', '17M', '17L', '23S', '23L', '34S', '34L']) VARIANTS.push(['motor', { kind: 'step', st }]);
for (const F of [40, 60, 80, 130]) for (const gb of ['none', 'pl']) for (const ratio of [3, 5, 10, 20, 50]) VARIANTS.push(['servo', { F, gb, ratio }]);
for (const F of [42, 60, 90, 115, 142]) for (const ratio of [3, 10, 11, 100, 101]) VARIANTS.push(['gearbox', { kind: 'pl', F, ratio }]);
for (const a of [30, 40, 50, 63, 75, 90, 110]) VARIANTS.push(['gearbox', { kind: 'worm', a, ratio: 30 }]);
for (const kind of ['helical', 'bevel']) for (const sz of [1, 2, 3, 4, 5]) VARIANTS.push(['gearbox', { kind, sz, ratio: 20 }]);
const vname = ([t, p]) => t + ' ' + Object.values(p).join('/');

{
  const bad = [];
  for (const v of VARIANTS) { const it = mk(v[0], 'x', v[1]), pt = G.ports(it); if (!pt || !pt.out || !finite(pt) || (v[0] === 'gearbox') !== !!pt.in) bad.push(vname(v) + ' ' + J(pt)); }
  ok(!bad.length && VARIANTS.length > 90, `ports of ${VARIANTS.length} motor / servo / gearbox variants: finite, gearboxes have an input · ` + bad.slice(0, 4).join(' | '));
  ok(G.ports(mk('conveyor', 'c')) === null && G.ports(mk('motor', 'm', { kind: 'zz', P: 'x', mnt: 'Q' })).out && finite(G.ports(mk('gearbox', 'g', { kind: 'zz', F: 'a', ratio: -1 }))), 'ports: null for a conveyor; odd params stay finite');
}
{
  // each model's output shaft group sits on its out port, its local X along the port's X
  const bad = [];
  for (const v of VARIANTS) {
    const it = mk(v[0], 'x', v[1], null, { pos: [120, -40, 15], rot: [0, 0, 37] }), w = world([it]), r = w.rt.get('x');
    const h = v[0] === 'servo' && v[1].gb === 'pl' ? r.mov.gbShaft : r.mov.shaft;
    if (!h) { bad.push(vname(v) + ': no shaft group'); continue; }
    h.updateMatrixWorld(true);
    const pw = portW(w, 'x', G.ports(it).out);
    if (!same(h.matrixWorld, pw)) bad.push(vname(v) + ': ' + desc(h.matrixWorld, pw));
  }
  ok(!bad.length, 'every model\'s output shaft group (the one that turns) sits on its out port with its X along the port (1e-3 mm, dot > 0.999999) · ' + bad.slice(0, 6).join(' | '));
}
{
  // the right-angle outputs point +Y in the part frame; inline ones +X
  const ax = q => { const m = G.portMat(q); return [m.R[0][0], m.R[1][0], m.R[2][0]].map(v => Math.round(v * 1e9) / 1e9); };
  const w = G.ports(mk('gearbox', 'g', { kind: 'worm', a: 50 })), b = G.ports(mk('gearbox', 'g', { kind: 'bevel', sz: 2 })), p = G.ports(mk('gearbox', 'g', { kind: 'pl' })), h = G.ports(mk('gearbox', 'g', { kind: 'helical' }));
  ok(J(ax(w.out)) === J([0, 1, 0]) && J(ax(b.out)) === J([0, 1, 0]) && J(ax(p.out)) === J([1, 0, 0]) && J(ax(h.out)) === J([1, 0, 0]) && J(ax(w.in)) === J([1, 0, 0]), 'worm and bevel outputs along +Y, planetary and helical along +X, inputs along +X');
  // spec numbers: worm a 50: K 120, in z = K/2 + a = 110, out at [tf + K/2, 0.375K, K/2] = [75, 45, 60]
  ok(J(w.in.pos) === J([0, 0, 110]) && J(w.out.pos) === J([75, 45, 60]), `worm 050 ports as the spec: in [0, 0, 110], out [75, 45, 60] (${J(w.in.pos)} ${J(w.out.pos)})`);
  // planetary F 60 ratio 10: Lg = round(1.25·60) = 75; ratio 50 (2 stages): round(1.25·60·1.4) = 105; 3 stages 1.8
  const pl = (F, r) => G.ports(mk('gearbox', 'g', { kind: 'pl', F, ratio: r })).out.pos[0];
  ok(pl(60, 10) === 75 && pl(60, 50) === 105 && pl(90, 200) === Math.round(1.25 * 90 * 1.8) && J(G.ports(mk('gearbox', 'g', { kind: 'pl', F: 60 })).out.pos) === J([75, 0, 30]), 'planetary length Lg = round(1.25·F·[1, 1.4, 1.8][stages−1]), axis at F/2');
  // bevel sz 2: Hc 100, tf 0.12·190 = 22.8, out [22.8 + 0.6·190, 135/2, 100]
  ok(J(b.out.pos.map(v => Math.round(v * 1000) / 1000)) === J([136.8, 67.5, 100]) && J(b.in.pos) === J([0, 0, 100]), `bevel size 2 ports (${J(b.out.pos)})`);
  // AC motor axis heights: B3 = H; B5 = max(P5/2, 0.47·AC); B14 = 0.47·AC, the fan cover's radius, so the model rests on
  // the floor (round 9 fix 1, SPEC-1) (frame 80: 80, 100, 75.2)
  const az = mnt => G.ports(mk('motor', 'm', { kind: 'ac', P: 0.75, poles: 4, mnt })).out.pos[2];
  ok(az('B3') === 80 && az('B5') === 100 && az('B14') === 75.2 && G.ports(mk('motor', 'm', { kind: 'step', st: '23L' })).out.pos[2] === 28.2, 'motor axis heights: B3 H 80, B5 max(P5/2, 0.47·AC) = 100, B14 0.47·AC = 75.2 (on its fan cover); stepper S/2');
  // the model stands on z 0 (origin on the bottom face) for B3 / B5 / B14 and every gearbox
  const bad = [];
  for (const v of VARIANTS.filter(v => v[0] !== 'servo')) { const it = mk(v[0], 'x', v[1]), w = world([it]); const bx = new THREE.Box3().setFromObject(w.rt.get('x').g); if (Math.abs(bx.min.z) > 1.5) bad.push(`${vname(v)} min z ${bx.min.z.toFixed(2)}`); }
  ok(!bad.length, 'every motor and gearbox model stands on z 0 (its bottom face, ±1.5 mm) · ' + bad.slice(0, 6).join(' | '));
}
{
  // snapPose: gearbox on a motor (each kind / size), motor behind a gearbox, gearbox on a gearbox, on a servo
  const parentPose = { pos: [300, -120, 40], rot: [10, -20, 33] };
  const bad = [];
  const motors = VARIANTS.filter(v => v[0] !== 'gearbox'), gears = VARIANTS.filter(v => v[0] === 'gearbox');
  for (const mv of motors.filter((_, k) => k % 3 === 0)) for (const gv of gears.filter((_, k) => k % 4 === 0)) {
    const m = mk(mv[0], 'm', mv[1], null, parentPose), g = mk('gearbox', 'g', gv[1], 'm');
    const s = G.snapPose(g, m, [m, g]); if (!s) { bad.push(`${vname(mv)} ← ${vname(gv)}: no pose`); continue; }
    Object.assign(g, s); const w = world([m, g]);
    const a = portW(w, 'g', G.ports(g).in), b = portW(w, 'm', G.ports(m).out);
    if (!same(a, b)) bad.push(`${vname(mv)} ← ${vname(gv)}: ${desc(a, b)}`);
  }
  ok(!bad.length, 'a gearbox snapped on a motor or servo: its input port = the motor\'s output port in world (any parent pose) · ' + bad.slice(0, 4).join(' | '));
  const b2 = [];
  for (const gv of gears) for (const mv of motors.filter((_, k) => k % 5 === 0)) {
    const g = mk('gearbox', 'g', gv[1], null, parentPose), m = mk(mv[0], 'm', mv[1], 'g');
    const s = G.snapPose(m, g, [g, m]); if (!s) { b2.push(`${vname(gv)} ← ${vname(mv)}: no pose`); continue; }
    Object.assign(m, s); const w = world([g, m]);
    const a = portW(w, 'm', G.ports(m).out), b = portW(w, 'g', G.ports(g).in);
    if (!same(a, b)) b2.push(`${vname(gv)} ← ${vname(mv)}: ${desc(a, b)}`);
  }
  ok(!b2.length, 'a motor or servo snapped on a gearbox: its output port = the gearbox\'s input port · ' + b2.slice(0, 4).join(' | '));
  const b3 = [];
  for (const g1v of gears.filter((_, k) => k % 3 === 0)) for (const g2v of gears.filter((_, k) => k % 4 === 1)) {
    const g1 = mk('gearbox', 'g1', g1v[1], null, parentPose), g2 = mk('gearbox', 'g2', g2v[1], 'g1');
    Object.assign(g2, G.snapPose(g2, g1, [g1, g2])); const w = world([g1, g2]);
    const a = portW(w, 'g2', G.ports(g2).out), b = portW(w, 'g1', G.ports(g1).in);
    if (!same(a, b)) b3.push(`${vname(g1v)} ← ${vname(g2v)}: ${desc(a, b)}`);
  }
  // round 9 fix 1 (review F2): a chain with no motor yet has its motor at the leaf (the chain math reads it so), so a
  // gearbox put on a free gearbox goes behind it, its output on the parent's input (worm / bevel outputs turn it 90°)
  ok(!b3.length, 'a gearbox snapped on a free gearbox (no motor in its chain yet): its output on the parent\'s input · ' + b3.slice(0, 4).join(' | '));
  // and on a gearbox of a chain whose top is a motor: input on its output (downstream)
  const b4 = [];
  for (const g1v of gears.filter((_, k) => k % 3 === 0)) for (const g2v of gears.filter((_, k) => k % 4 === 1)) {
    const m = mk('motor', 'm', { kind: 'ac' }, null, parentPose), g1 = mk('gearbox', 'g1', g1v[1], 'm'), g2 = mk('gearbox', 'g2', g2v[1], 'g1');
    Object.assign(g1, G.snapPose(g1, m, [m, g1, g2])); Object.assign(g2, G.snapPose(g2, g1, [m, g1, g2])); const w = world([m, g1, g2]);
    const a = portW(w, 'g2', G.ports(g2).in), b = portW(w, 'g1', G.ports(g1).out);
    if (!same(a, b)) b4.push(`${vname(g1v)} ← ${vname(g2v)}: ${desc(a, b)}`);
  }
  ok(!b4.length, 'a gearbox snapped on a gearbox of a motor\'s chain: input on its output (worm / bevel outputs turn the next one 90°) · ' + b4.slice(0, 4).join(' | '));
  // roles
  const m = mk('motor', 'm'), s = mk('servo', 's'), g = mk('gearbox', 'g'), c = mk('conveyor', 'c'), cm = mk('conveyor', 'cm', { drive: 'motor' }), L = mk('linear', 'L'), R = mk('rotary', 'R'), sen = mk('sensor', 'se'), b = mk('base', 'b');
  const roles = [[g, m], [g, s], [mk('gearbox', 'gg'), g], [m, g], [s, g], [m, c], [g, c], [s, c], [s, cm], [m, L], [g, R], [m, m], [s, m], [sen, c], [m, b], [g, b], [m, sen], [mk('gearbox', 'g2'), g]].map(([a, h]) => G.snapRole(a, h));
  ok(J(roles) === J(['gear', 'gear', 'gear', 'motor', 'motor', 'host', 'host', null, 'host', 'host', 'host', null, null, null, null, null, null, 'gear']), 'snapRole: gearbox on motor / servo / gearbox: gear; motor / servo on gearbox: motor; motor / gearbox on driven equipment: host; servo only on Drive motor; motor on motor, sensor on a conveyor, anything on a base: none · ' + J(roles));
  ok(G.snapRole(g, g) === null, 'a part never snaps to itself');
}
// ---------------------------------------------------------------- seating on equipment
// Emulates the app's snap (assembly.js snapOnto) from the pure helpers, as the spec's section 5 writes it.
function snapIn(items, it, h) {
  const role = G.snapRole(it, h, items); it.parent = { id: h.id, mount: 'body' };
  const s = role === 'host' ? G.seatPose(items, it, h) : G.snapPose(it, h, items); if (s) Object.assign(it, s);
  const E = role === 'host' ? h : G.driveHost(items, it), rs = E && G.reseat(items, E);
  if (rs) Object.assign(items.find(i => i.id === rs.id), { pos: rs.pos, rot: rs.rot });
  return role;
}
const dpW = (w, E) => portW(w, E.id, G.drivePoint(E));
const outW = (w, it) => portW(w, it.id, G.ports(it).out);
{
  const E = mk('conveyor', 'E', { L: 2000, W: 400, H: 800, drive: 'motor', drum: 100 }, null, { pos: [500, 300, 0], rot: [0, 0, 20] });
  const m = mk('motor', 'm'), items = [E, m];
  ok(snapIn(items, m, E) === 'host', 'a motor on a conveyor: role host');
  let w = world(items);
  ok(same(outW(w, m), dpW(w, E)), 'motor on a conveyor: its out port = drivePoint (head drum axis, +X of the port into the side frame) · ' + desc(outW(w, m), dpW(w, E)));
  // the drive point is where the spec says: [L/2 − r, −(W/2 + 30), H − 6 − r], r = clamp(drum/2, 15, 0.4H)
  ok(J(G.drivePoint(E).pos) === J([1000 - 50, -230, 800 - 6 - 50]) && J(G.drivePoint(E).rot) === J([0, 0, 90]), `conveyor drive point [L/2 − r, −(W/2 + 30), H − 6 − r] rot z 90 (${J(G.drivePoint(E))})`);
  const m0 = new THREE.Vector3(...m.pos);
  const g = mk('gearbox', 'g', { kind: 'pl', F: 60, ratio: 10 }); items.push(g);
  ok(snapIn(items, g, m) === 'gear', 'then a planetary on that motor: role gear');
  w = world(items);
  const Lg = 75;
  ok(same(outW(w, g), dpW(w, E)) && same(portW(w, 'g', G.ports(g).in), outW(w, m)), 're-seat: the gearbox output now sits on the drive point, its input on the motor shaft · ' + desc(outW(w, g), dpW(w, E)));
  // the motor moved back by Lg along the drive axis (the conveyor's −Y in its frame)
  const d = new THREE.Vector3(...m.pos).sub(m0);
  ok(Math.abs(d.x) < 1e-3 && Math.abs(d.y + Lg) < 1e-3 && Math.abs(d.z) < 1e-3, `the motor was pushed back by Lg = ${Lg} mm along the drive axis (moved ${d.toArray().map(v => v.toFixed(3))})`);
  // a second gearbox (worm) on the first: still ends on the point, then a bevel
  const g2 = mk('gearbox', 'g2', { kind: 'helical', sz: 1, ratio: 5 }); items.push(g2); snapIn(items, g2, g);
  const g3 = mk('gearbox', 'g3', { kind: 'bevel', sz: 3, ratio: 20 }); items.push(g3); snapIn(items, g3, g2);
  w = world(items);
  ok(same(outW(w, g3), dpW(w, E)) && same(portW(w, 'g2', G.ports(g2).in), outW(w, g)) && same(portW(w, 'g3', G.ports(g3).in), outW(w, g2)), 'motor → planetary → helical → bevel: every input on the previous output, the bevel\'s output on the drive point · ' + desc(outW(w, g3), dpW(w, E)));
  // the bevel turned the chain 90°: the motor axis now runs along the conveyor (±X of E), level
  const mx = xOf(outW(w, m)), ex = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), 20 * D2R);
  ok(Math.abs(Math.abs(mx.dot(ex)) - 1) < 1e-6, 'after the bevel the motor lies along the conveyor (axis ∥ the belt direction)');
}
{
  // dir −1: the drive point is at the other end
  const E = mk('conveyor', 'E', { L: 1500, W: 300, H: 750, dir: -1, drive: 'motor', drum: 100 }), m = mk('motor', 'm', { kind: 'step', st: '34L' }), items = [E, m];
  snapIn(items, m, E); const w = world(items);
  ok(G.drivePoint(E).pos[0] === -(750 - 50) && same(outW(w, m), dpW(w, E)), 'dir −1: drive point at the −X end, the motor seats there');
  // drum clamp: drum 20 → r 15; drum 2000 → 0.4·H
  ok(G.drumR({ drum: 20, H: 750 }) === 15 && G.drumR({ drum: 2000, H: 750 }) === 300, 'drum radius clamped to [15, 0.4·H]');
}
{
  // vertical linear axis: the output points down (−Z)
  const L = mk('linear', 'L', { orient: 'v', L: 600, drive: 'motor', lead: 10 }, null, { pos: [0, 0, 100] }), m = mk('motor', 'm', { kind: 'step', st: '23L' }), items = [L, m];
  snapIn(items, m, L); let w = world(items);
  const x = xOf(outW(w, m));
  ok(same(outW(w, m), dpW(w, L)) && x.z < -0.999999, `vertical axis: the motor output on [0, 0, 15 + L + 12], pointing down (${x.toArray().map(v => v.toFixed(3))})`);
  const g = mk('gearbox', 'g', { kind: 'pl', F: 60, ratio: 5 }); items.push(g); snapIn(items, g, m); w = world(items);
  ok(same(outW(w, g), dpW(w, L)) && new THREE.Vector3(...m.pos).z > 600, 'vertical axis + planetary: gearbox output on the point, the motor above it');
  // horizontal axis
  const Lh = mk('linear', 'Lh', { L: 800, W: 100, Hb: 70, drive: 'motor' }), mh = mk('motor', 'mh', { kind: 'ac', mnt: 'B14', P: 0.18 }), ih = [Lh, mh];
  snapIn(ih, mh, Lh); const wh = world(ih);
  ok(J(G.drivePoint(Lh).pos) === J([-414, 0, 45]) && same(outW(wh, mh), dpW(wh, Lh)), 'horizontal axis: drive point [−(L/2 + 14), 0, max(mot, Hb)/2] = [−414, 0, 45]');
}
{
  // rotary table: side input
  const R = mk('rotary', 'R', { D: 500, H: 180, drive: 'motor', itab: 10 }), sv = mk('servo', 'sv', { F: 60, gb: 'pl', ratio: 10 }), items = [R, sv];
  ok(G.snapRole(sv, R) === 'host', 'a servo on a motor-driven table: host');
  snapIn(items, sv, R); let w = world(items);
  ok(same(outW(w, sv), dpW(w, R)) && J(G.drivePoint(R).pos) === J([-210, 0, 0.45 * (180 - 40)]), 'servo with its gearbox on a rotary table: its gearbox output on the side input [−0.42·D, 0, 0.45·(H − min(40, 0.3H))]');
  const g = mk('gearbox', 'g', { kind: 'worm', a: 63, ratio: 40 }); items.push(g); snapIn(items, g, sv); w = world(items);
  ok(same(outW(w, g), dpW(w, R)), 'then a worm on the servo: the worm output on the table input');
}
{
  // a chain grown from the equipment: E → gearbox → motor (gearbox root); and a gearbox added behind a gearbox
  const E = mk('conveyor', 'E', { drive: 'motor' }), g = mk('gearbox', 'g', { kind: 'helical', sz: 2, ratio: 10 }), items = [E, g];
  snapIn(items, g, E); let w = world(items);
  ok(same(outW(w, g), dpW(w, E)), 'a gearbox first on a conveyor: its output on the drive point');
  const g2 = mk('gearbox', 'g2', { kind: 'pl', F: 90, ratio: 5 }); items.push(g2);
  ok(G.snapRole(g2, g, items) === 'behind', 'a gearbox on a gearbox that hangs from the conveyor with no motor above: role behind');
  snapIn(items, g2, g); w = world(items);
  ok(same(outW(w, g2), portW(w, 'g', G.ports(g).in)) && same(outW(w, g), dpW(w, E)), 'behind: its output on the first gearbox\'s input; the first still on the point');
  const m = mk('motor', 'm', { P: 1.5 }); items.push(m); snapIn(items, m, g2); w = world(items);
  ok(same(outW(w, m), portW(w, 'g2', G.ports(g2).in)) && same(outW(w, g), dpW(w, E)), 'then a motor behind them: E → helical → planetary → motor, the helical output still on the point');
  // the reverse: the same chain built motor first gives the same world poses of every part
  const E2 = mk('conveyor', 'E', { drive: 'motor' }), m2 = mk('motor', 'm', { P: 1.5 }), it2 = [E2, m2]; snapIn(it2, m2, E2);
  const a2 = mk('gearbox', 'g2', { kind: 'pl', F: 90, ratio: 5 }); it2.push(a2); snapIn(it2, a2, m2);
  const a1 = mk('gearbox', 'g', { kind: 'helical', sz: 2, ratio: 10 }); it2.push(a1); snapIn(it2, a1, a2);
  const w2 = world(it2), bad = ['m', 'g2', 'g'].filter(id => { const A = w.rt.get(id).g.matrixWorld, B = w2.rt.get(id).g.matrixWorld; return A.elements.some((v, k) => Math.abs(v - B.elements[k]) > 1e-3); });
  ok(!bad.length, 'built from either end, the chain ends in the same world poses · ' + bad.join(','));
}
{
  // seatPose handles a branch / no drive point; reseat with 2 tops does nothing
  const E = mk('conveyor', 'E', { drive: 'motor' }), m = mk('motor', 'm', {}, 'E'), g1 = mk('gearbox', 'g1', {}, 'm'), g2 = mk('gearbox', 'g2', {}, 'm');
  ok(G.seatPose([E, m, g1, g2], m, E) === null && G.reseat([E, m, g1, g2], E) === null, 'a branching chain is not re-seated');
  ok(G.reseat([E, m, mk('motor', 'm2', {}, 'E')], E) === null, 'two drive parts on E: not re-seated');
  ok(G.drivePoint(mk('base', 'b')) === null && G.seatPose([mk('base', 'b'), m], m, mk('base', 'b')) === null, 'a base has no drive point');
  // matPose ∘ poseMat round trip (the ZYX convention the World uses)
  const bad = [];
  for (const rot of [[0, 0, 0], [10, 20, 30], [-170, 45, 90], [0, 90, 0], [0, -90, 30], [33, 89.9, -12]]) {
    const P = G.matPose(G.poseMat([1, 2, 3], rot)), A = G.poseMat(P.pos, P.rot), B = G.poseMat([1, 2, 3], rot);
    if (A.R.flat().some((v, k) => Math.abs(v - B.R.flat()[k]) > 1e-6)) bad.push(J(rot) + ' → ' + J(P.rot));
    const t = new THREE.Object3D(); t.rotation.set(...rot.map(a => a * D2R), 'ZYX'); t.updateMatrix(); const e = t.matrix.elements;
    if ([0, 1, 2].some(i => [0, 1, 2].some(j => Math.abs(B.R[i][j] - e[j * 4 + i]) > 1e-9))) bad.push(J(rot) + ' vs THREE');
  }
  ok(!bad.length, 'poseMat is THREE\'s ZYX rotation; matPose(poseMat(r)) gives the same rotation, also at ±90° pitch · ' + bad.join(' | '));
}
