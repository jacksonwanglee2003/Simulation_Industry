// Agent B3, round 7 — the Mechanical library (spec A §3): every mechanical preset adds from the library (a click)
// and through sim.line.add({ preset }), builds without NaN and within the GPU budget, stands with its origin on its
// bottom face; the mounts take other parts (opts.on); the gripper and the vacuum cup hang like a camera (under a
// Bracket from its underside, on a mount with the tip 10 mm above it, on the floor at 1000 mm); sim.line.types()
// lists the 14 new types with their params; sim.line.presets() gives group and tags.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const world = A.world;
const $ = s => d.querySelector(s);
const ptr = (el, type) => { const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: 900, clientY: 300 }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); el.dispatchEvent(e); };
const pclick = el => { ptr(el, 'pointerdown'); ptr(el, 'pointerup'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;

// round 9: + motor, gearbox (Motors and Gearboxes, after the servo), and their 11 presets after the servos
const MECH = ['profile', 'angle', 'foot', 'caster', 'fence', 'guide', 'screw', 'servo', 'motor', 'gearbox', 'coupling', 'bearing', 'belt', 'aircyl', 'gripper', 'cup'];
const IDS = ['prof40', 'prof45', 'prof4080', 'prof20', 'angle40', 'foot16', 'caster100', 'fence', 'guide20', 'guide25', 'screw16', 'servo400', 'servo750', 'servoGb', 'acm075', 'acm037f', 'acm22vfd', 'step17', 'step23', 'step34', 'gbPl10', 'gbPl50', 'gbWorm30', 'gbHel20', 'gbBev20', 'coupling25', 'ucp205', 'belt', 'cylC32', 'cylIso50', 'grip16', 'cup30', 'cup40b'];
const HANG = new Set(['gripper', 'cup']);

// the model of a component: meshes, triangles, NaN anywhere, its box (in its own frame)
function model(id) {
  const r = world.rt.get(id);
  let meshes = 0, tris = 0, nan = false;
  r.g.updateMatrixWorld(true);
  r.g.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const pos = o.geometry.attributes.position, n = o.isInstancedMesh ? o.count : 1;
    tris += n * (o.geometry.index ? o.geometry.index.count : pos.count) / 3;
    for (const v of pos.array) if (!Number.isFinite(v)) { nan = true; break; }
    if (!o.matrixWorld.elements.every(Number.isFinite)) nan = true;
  });
  // box in the component's frame: min z is its bottom (0 for standing parts, below 0 for hanging ones)
  let minZ = Infinity, maxZ = -Infinity;
  const inv = r.g.matrixWorld.clone().invert();
  r.g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const pos = o.geometry.attributes.position, m = inv.clone().multiply(o.matrixWorld), v = pos.array;
    for (let i = 0; i < pos.count; i++) {
      const x = v[3 * i], y = v[3 * i + 1], z = v[3 * i + 2], e = m.elements;
      const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
    }
  });
  return { meshes, tris: Math.round(tris), nan, minZ, maxZ, own: r.own.length };
}

// ---- the types
{
  const types = sim.line.types(), mech = types.filter(t => t.category === 'Mechanical');
  ok(MECH.every(t => mech.some(x => x.type === t)) && mech.length === MECH.length, `sim.line.types() lists the 16 mechanical types in category Mechanical (${mech.map(t => t.type).join(', ')})`);
  const keys = Object.fromEntries(mech.map(t => [t.type, t.params.map(p => p.key).join(',')]));
  const want = { profile: 'ser,L,orient', angle: 'S', foot: 'M', caster: 'D', fence: 'W,H,clear', guide: 'size,L,x,blocks', screw: 'd,lead,L,x', servo: 'F,gb,ratio,rpm', motor: 'kind,P,poles,mnt,st,step,hz,vfd,fo,ms,fp', gearbox: 'kind,ratio,eff,F,a,sz', coupling: 'D', bearing: 'd', belt: 'z1,z2,C,bw', aircyl: 'style,bore,S,ext,valve,v', gripper: 'bore,Lf,open,valve,tj,fo', cup: 'D,style,hl' };
  const bad = Object.entries(want).filter(([t, k]) => keys[t] !== k);
  ok(!bad.length, `each type has its params ${bad.map(([t]) => `${t}: ${keys[t]} (want ${want[t]})`).join(' | ')}`);
  const guide = mech.find(t => t.type === 'guide');
  ok(guide.mount === 'top' && guide.mountLabel === 'Block top' && guide.params.find(p => p.key === 'size').options.map(o => o.value).join() === '15,20,25,30' && guide.params.find(p => p.key === 'L').min === 100,
    'a type gives its mount and its options as numbers (guide size 15/20/25/30, rail length ≥ 100)');
  ok(mech.filter(t => t.mount).map(t => t.type).join() === 'profile,foot,caster,guide,screw,servo,aircyl', `the types with a mount: ${mech.filter(t => t.mount).map(t => t.type).join(', ')}`);
  // types come in the library order: right after the Bracket, before the camera
  const order = types.map(t => t.type);
  ok(order.indexOf('arm') + 1 === order.indexOf('profile') && order.indexOf('cup') < order.indexOf('camera'), 'the mechanical types follow the Structure types (after arm) and come before Machine Vision');
}

// ---- the presets: group, tags
{
  const pr = sim.line.presets(), m = pr.filter(p => MECH.includes(p.type));
  ok(m.map(p => p.id).join() === IDS.join(), `sim.line.presets() has the 33 mechanical presets in order (${m.length})`);
  const groups = [...new Set(m.map(p => p.group))];
  ok(groups.join('|') === 'Frame and Profiles|Linear Motion|Motors and Gearboxes|Drives and Transmission|Pneumatics and Handling', // round 9: servos in Motors and Gearboxes
    `with their groups: ${groups.join(' | ')}`);
  ok(m.every(p => typeof p.tags === 'string' && p.tags.length > 10 && /[à-ỹđ]/i.test(p.tags)), 'every mechanical preset has tags with Vietnamese words');
  const conv = pr.find(p => p.id === 'conv');
  ok(conv && !('group' in conv) && /băng tải/.test(conv.tags), 'a preset without a group has no group key (additive); the core presets have Vietnamese tags too (round 7 R7-7: conv → băng tải)');
  const g4080 = pr.find(p => p.id === 'prof4080');
  ok(g4080.params.ser === '4080' && g4080.params.orient === 'x' && g4080.params.L === 1200 && g4080.summary === '40 × 80 × 1200 mm along X', 'prof4080: params and summary');
}

// ---- each preset by sim.line.add and by a click in the library
sim.app.new({ title: 'Mech' }); await P.sleep(40);
const res = [], budget = [];
for (const id of IDS) {
  const pr = sim.line.presets().find(p => p.id === id);
  const c = sim.line.add({ preset: id, pos: [0, 0, 0] });
  const mo = model(c.id);
  if (mo.nan) res.push(`${id} NaN`);
  if (mo.meshes > 16 || mo.tris > 2200) budget.push(`${id} ${mo.meshes} meshes ${mo.tris} tris`);
  if (!HANG.has(pr.type) && !near(mo.minZ, 0, 0.6)) res.push(`${id} bottom at z ${mo.minZ.toFixed(2)}`);
  if (HANG.has(pr.type) && !(near(mo.maxZ, 0, 0.6) && mo.minZ < -20)) res.push(`${id} hangs from z ${mo.maxZ.toFixed(2)} to ${mo.minZ.toFixed(2)}`);
  if (c.type !== pr.type || c.name !== pr.name) res.push(`${id} is ${c.type} ${c.name}`);
  if (!mo.own) res.push(`${id} has no pickable mesh`);
}
ok(!res.length, `every mechanical preset adds by sim.line.add, builds without NaN, stands on its bottom face (gripper and cup hang from their top face) · ${res.join(' | ')}`);
ok(!budget.length, `every mechanical preset is within the budget (≤ 16 meshes, ≤ 2.2k triangles) · ${budget.join(' | ')}`);
{
  sim.app.new({ title: 'Mech clicks' }); await P.sleep(40);
  const miss = [];
  for (const id of IDS) {
    const el = $(`#libList .ent[data-pre="${id}"]`), n0 = S.doc.items.length;
    if (!el) { miss.push(`${id}: no entry`); continue; }
    sim.app.select(null);
    pclick(el); await P.sleep(10);
    const it = S.doc.items.at(-1);
    if (S.doc.items.length !== n0 + 1 || it.type !== sim.line.presets().find(p => p.id === id).type) miss.push(`${id}: not added`);
    else if (HANG.has(it.type) ? !it.parent && it.pos[2] !== 1000 : false) miss.push(`${id}: on the floor at z ${it.pos[2]}`);
  }
  ok(!miss.length, `a click on each mechanical library entry adds it · ${miss.join(' | ')}`);
}

// ---- mounts and hanging
sim.app.new({ title: 'Mounts' }); await P.sleep(40);
{
  const prof = sim.line.add({ preset: 'prof40', pos: [0, 0, 0] });
  const g = sim.line.get(prof.id);
  ok(Array.isArray(g.mounts) && g.mounts.includes('top'), `a profile has the mount top (${g.mounts})`);
  const foot = sim.line.add({ preset: 'foot16', pos: [500, 0, 0] });
  const guide = sim.line.add({ preset: 'guide20', on: prof.id });
  ok(guide.parent && guide.parent.id === prof.id && guide.parent.mount === 'top' && near(guide.world.pos[2], 1000), `a guide added on a profile stands on its top end (world z ${guide.world.pos[2]})`);
  // the guide block top: 30 mm above the rail bottom, at x (clamped on the rail)
  const plate = sim.line.add({ preset: 'arm', on: guide.id });
  ok(near(plate.world.pos[2], 1030), `a plate added on the guide sits on the block top (z ${plate.world.pos[2]})`);
  sim.line.update(guide.id, { params: { x: 5000 } });
  const px = sim.line.get(plate.id).world.pos[0];
  ok(near(px, (600 - 77.5) / 2, 0.01), `the block position is kept on the rail (x 5000 → block at ${px.toFixed(2)})`);
  // hanging: under a Bracket from its underside, on another mount with the tip 10 mm above it, on the floor at 1000
  const gr = sim.line.add({ preset: 'grip16', on: plate.id });
  ok(gr.parent.id === plate.id && near(gr.pos[2], -20), `a gripper added on a Bracket hangs from its underside (pos z ${gr.pos[2]} = −H)`);
  const cup = sim.line.add({ preset: 'cup30', on: foot.id });
  const cupGet = sim.line.get(cup.id), m = model(cup.id), footTop = 4 + Math.round(0.14 * 80) + 80;
  ok(near(cup.pos[2] + m.minZ, 10, 0.2), `a vacuum cup added on another mount hangs with its lip 10 mm above it (pos z ${cup.pos[2]}, reach ${(-m.minZ).toFixed(1)})`);
  ok(near(cupGet.world.pos[2], footTop + cup.pos[2]), `… in the mount frame of the foot's stud top (world z ${cupGet.world.pos[2]})`);
  const g2 = sim.line.add({ preset: 'grip16' });
  ok(!g2.parent && g2.pos[2] === 1000, `a gripper added on its own hangs at 1000 mm (z ${g2.pos[2]})`);
  const cyl = sim.line.add({ preset: 'cylIso50', pos: [0, 800, 0] });
  const rodEnd = sim.line.add({ preset: 'grip16', on: cyl.id });
  ok(rodEnd.parent.mount === 'top' && near(sim.line.get(rodEnd.id).world.pos[0], 106 + 200 + 42, 0.01), `the ISO cylinder's mount is the rod end (x ${sim.line.get(rodEnd.id).world.pos[0]})`);
  // a static part does not move during a run
  const w0 = JSON.stringify(sim.line.list().map(i => i.world));
  sim.run.advance(2);
  ok(JSON.stringify(sim.line.list().map(i => i.world)) === w0, 'mechanical parts stay where they are during a run (static)');
  sim.run.reset();
  // a type without a mount takes nothing
  const ang = sim.line.add({ preset: 'angle40', pos: [0, -500, 0] });
  const e = await P.err(() => sim.line.add({ preset: 'prof20', on: ang.id }));
  ok(e && e.code === 'BAD_ARG' && /Corner Bracket/.test(e.message) && /Linear Guide \(block top\)/.test(e.message), `a corner bracket has no mount: BAD_ARG names the parts that have one · ${e && e.message.slice(0, 140)}`);
}
P.end();
