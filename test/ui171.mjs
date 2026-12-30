// Agent C (tester), round 7: Save → Open (the document JSON) of a line with every preset and the new mounts (a camera
// on a guide block, a gripper under a bracket on a Z axis carriage, a light on a profile, a backlight on a conveyor):
// the same items, params, poses, parents, names, models and tree icons after the round trip; Undo / Redo of an add
// and of a param change on every new type (the model rebuilt each way); an old file (camera { wd, fw, fh, show,
// dof, trig, period }, light { D }) opens with its poses unchanged and the old look.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, S, A } = P;
const world = A.world;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s);

// what the 3D model of a component is (count of meshes / lines, vertices, a coordinate checksum in its own frame)
function sig(id) {
  const r = world.rt.get(id); if (!r) return null;
  let m = 0, v = 0, s = 0, nan = false;
  r.g.updateMatrixWorld(true);
  r.g.traverse(o => {
    if (!(o.isMesh || o.isLineSegments || o.isLine)) return;
    if (o.userData.root && o !== r.g) return;
    m++; const a = o.geometry.attributes.position; v += a.count;
    for (let i = 0; i < a.array.length; i += 7) { const x = a.array[i]; if (!Number.isFinite(x)) nan = true; else s += x; }
  });
  return `${m}/${v}/${Math.round(s)}${nan ? '/NaN' : ''}`;
}
// only the meshes of this component (not of components mounted on it)
function ownSig(id) {
  const r = world.rt.get(id); if (!r) return null;
  let m = 0, v = 0, s = 0;
  const walk = o => { for (const c of o.children) { if (c.userData && c.userData.root && c.userData.root !== id) continue; if (c.isMesh || c.isLineSegments || c.isLine) { m++; const a = c.geometry.attributes.position; v += a.count; for (let i = 0; i < a.array.length; i += 7) s += a.array[i]; s += Math.abs(c.position.x) * 3 + Math.abs(c.position.y) * 5 + Math.abs(c.position.z) * 7 + Math.abs(c.rotation.x) * 11 + Math.abs(c.rotation.y) * 13 + Math.abs(c.rotation.z) * 17; }
    // a moving group of the model (round 10: a gripper's jaws, an air cylinder's rod) counts by its offset too
    else if (c.isGroup) s += Math.abs(c.position.x) * 19 + Math.abs(c.position.y) * 23 + Math.abs(c.position.z) * 29;
    walk(c); } };
  walk(r.g);
  return `${m}/${v}/${Math.round(s)}`;
}
const glyph = id => { const g = $(`#pane .tr[data-id="${id}"] > span.tic > svg`); return g ? g.outerHTML.length + ':' + g.outerHTML.slice(40, 120) : null; };
const pick = i => ({ id: i.id, name: i.name, type: i.type, params: i.params, color: i.color, brand: i.brand, model: i.model, pos: i.pos, rot: i.rot, parent: i.parent, world: i.world.pos.map(x => Math.round(x * 1000) / 1000) });

// ======== a line with every preset and the new mounts
sim.app.new({ title: 'all presets' });
const PR = sim.line.presets();
let x = -4000;
for (const p of PR) { sim.line.add({ preset: p.id, pos: [x, 2500, p.type === 'camera' || p.type === 'light' ? 1300 : 0] }); x += 150; }
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
const back = sim.line.add({ preset: 'back', on: conv.id, pos: [200, 0, 0] });
const guide = sim.line.add({ preset: 'guide25', pos: [0, -1000, 0] });
const camG = sim.line.add({ preset: 'lsc2k', on: guide.id, rot: [0, 0, 90] });
const linZ = sim.line.add({ preset: 'linZ', pos: [1000, -1000, 0] });
const arm = sim.line.add({ preset: 'arm', on: linZ.id });
const grip = sim.line.add({ preset: 'grip16', on: arm.id });
const cupB = sim.line.add({ preset: 'cup40b', on: arm.id, pos: [0, 100, 0] });
const prof = sim.line.add({ preset: 'prof4080', pos: [2000, -1000, 0] });
const ringP = sim.line.add({ preset: 'dome', on: prof.id });
const servo = sim.line.add({ preset: 'servoGb', on: prof.id, pos: [300, 0, 0] });
const tele = sim.line.add({ preset: 'camTele', on: arm.id, params: { fw: 100, fh: 80 } });
const ids0 = sim.line.list().map(i => i.id);
const before = sim.line.list().map(i => pick(sim.line.get(i.id)));
const sig0 = Object.fromEntries(ids0.map(id => [id, sig(id)]));
S.tab = 'tree'; A.select(null);
const gl0 = Object.fromEntries(ids0.map(id => [id, glyph(id)]));
ok(ids0.length === PR.length + 12 && Object.values(sig0).every(s => s && !s.includes('NaN')), `a line with every preset (${PR.length}) and 12 mounted / mounting parts builds, no NaN`);
ok(sim.line.get(grip.id).parent.id === arm.id && sim.line.get(arm.id).parent.id === linZ.id && sim.line.get(camG.id).parent.id === guide.id && sim.line.get(ringP.id).parent.id === prof.id && sim.line.get(back.id).parent.id === conv.id, 'the mounts: gripper → bracket → Z axis carriage, camera → guide block, dome → profile, backlight → conveyor');
ok(sim.line.get(back.id).pos[2] === 0 && sim.line.get(ringP.id).pos[2] > 0 && sim.line.get(grip.id).pos[2] < 0, `the backlight stands on the belt (z 0), the dome hangs above the profile top (z ${sim.line.get(ringP.id).pos[2]}), the gripper under the bracket (z ${sim.line.get(grip.id).pos[2]})`);
const tz = sim.line.get(tele.id), az = sim.line.get(arm.id);
ok(tz.pos[2] < -az.params.H, `a long telecentric camera under the bracket hangs lower than the bracket's underside by the lens that reaches above its origin (z ${tz.pos[2]})`);

// ======== Save → Open
{
  const doc = sim.app.getDocument();
  const text = JSON.stringify(doc);
  sim.app.new({ title: 'empty' });
  const r = await sim.app.loadDocument(JSON.parse(text), { name: 'all presets' });
  const after = sim.line.list().map(i => pick(sim.line.get(i.id)));
  ok(r.defaulted.length === 0, 'the file opens with nothing defaulted · ' + J(r.defaulted));
  const diff = before.filter((b, i) => J(b) !== J(after[i])).map(b => `${b.name}: ${J(b).slice(0, 120)} ≠ ${J(after.find(a => a.id === b.id)).slice(0, 120)}`);
  ok(after.length === before.length && !diff.length, `every component comes back with the same params, color, brand, model, pose, parent and world position (${after.length}) · ${diff.slice(0, 3).join(' | ')}`);
  const sd = ids0.filter(id => sig(id) !== sig0[id]).map(id => `${sim.line.get(id).name}: ${sig0[id]} → ${sig(id)}`);
  ok(!sd.length, 'every model is built the same after the round trip · ' + sd.slice(0, 4).join(' | '));
  S.tab = 'tree'; A.select(null);
  const gd = ids0.filter(id => glyph(id) !== gl0[id]).map(id => sim.line.get(id).name);
  ok(!gd.length, 'every Layout tree row has the same icon after the round trip · ' + gd.join(', '));
  ok(J(sim.app.getDocument()) === text, 'getDocument after the round trip gives the same file');
  // run, then Save: the design as before the run (static mechanical parts, gripper carried by the Z axis)
  sim.run.advance(2);
  const gw = sim.line.get(grip.id).world.pos[2], gw0 = before.find(b => b.id === grip.id).world[2];
  ok(Math.abs(gw - gw0) > 1, `during a run the gripper moves with the Z axis carriage (world z ${gw0} → ${gw.toFixed(1)})`);
  ok(J(sim.app.getDocument()) === text, 'getDocument during a run is the design as it was before the run');
  sim.run.reset();
  ok(Math.abs(sim.line.get(grip.id).world.pos[2] - gw0) < 1e-6, 'Reset puts it back');
}

// ======== Undo / Redo of an add and of a param change, for every new type
{
  sim.app.new({ title: 'undo' });
  const CH = { profile: { ser: '4080' }, angle: { S: 20 }, foot: { M: 20 }, caster: { D: 125 }, fence: { W: 1500 }, guide: { blocks: 2 }, screw: { d: 25 }, servo: { gb: 'pl' },
    coupling: { D: 40 }, bearing: { d: 35 }, belt: { z2: 60 }, aircyl: { style: 'compact' }, gripper: { open: 0 }, cup: { style: 'bellows' }, camera: { kind: 'smart' }, light: { kind: 'dome' } };
  const bad = [];
  for (const [t, ch] of Object.entries(CH)) {
    const n0 = S.doc.items.length;
    const it = sim.line.add({ type: t, pos: [0, 0, t === 'camera' || t === 'light' ? 1200 : 0] });
    const s1 = ownSig(it.id), p1 = J(sim.line.get(it.id).params);
    sim.app.undo();
    if (S.doc.items.length !== n0 || world.rt.get(it.id)) bad.push(`${t}: undo of add`);
    sim.app.redo();
    if (!world.rt.get(it.id) || ownSig(it.id) !== s1 || J(sim.line.get(it.id).params) !== p1) bad.push(`${t}: redo of add`);
    sim.line.update(it.id, { params: ch });
    const s2 = ownSig(it.id), p2 = J(sim.line.get(it.id).params);
    if (s2 === s1) bad.push(`${t}: ${J(ch)} does not change the model`);
    sim.app.undo();
    if (ownSig(it.id) !== s1 || J(sim.line.get(it.id).params) !== p1) bad.push(`${t}: undo of ${J(ch)} (${ownSig(it.id)} vs ${s1})`);
    sim.app.redo();
    if (ownSig(it.id) !== s2 || J(sim.line.get(it.id).params) !== p2) bad.push(`${t}: redo of ${J(ch)}`);
    sim.line.remove(it.id);
  }
  ok(!bad.length, `Undo / Redo of an add and of a param change, ${Object.keys(CH).length} new types: the item and its model come and go and come back · ${bad.join(' | ')}`);
  // light on / off and colour: the glow material swaps and swaps back
  const lt = sim.line.add({ preset: 'ring', pos: [0, 0, 1000] });
  const glow = () => { let m = null; world.rt.get(lt.id).g.traverse(o => { if (o.isMesh && o.material && o.material.emissive && !m && o.material.emissive.getHex() !== 0) m = o.material; }); return m ? o2(m) : 'off'; };
  const o2 = m => '#' + m.emissive.getHexString();
  const g0 = glow();
  sim.line.update(lt.id, { params: { on: 0 } }); const g1 = glow();
  sim.line.update(lt.id, { params: { on: 1, col: 'red' } }); const g2 = glow();
  sim.app.undo(); const g3 = glow(); sim.app.undo(); const g4 = glow();
  ok(g1 === 'off' && g2 !== g0 && g3 === 'off' && g4 === g0, `light on/off and colour: Off, red, Undo → Off, Undo → white (${[g0, g1, g2, g3, g4].join(' → ')})`);
}

// ======== an old file: poses unchanged, the old look
{
  const doc = { app: 'vsim3d', v: 2, title: 'r6 line', items: [
    { id: 'p1', type: 'post', name: 'Post', color: '#8d969f', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { W: 60, H: 1000 } },
    { id: 'a1', type: 'arm', name: 'Bracket', color: '#b7bfc8', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'p1', mount: 'top' }, p: {} },
    { id: 'c1', type: 'camera', name: 'Camera', color: '#30363d', pos: [0, 150, -20], rot: [0, 0, 0], parent: { id: 'a1', mount: 'top' }, p: { wd: 300, fw: 200, fh: 150, show: 1, dof: 40, trig: 'logic', period: 1 } },
    { id: 'l1', type: 'light', name: 'Ring Light', color: '#d9dde2', pos: [0, 250, -20], rot: [0, 0, 0], parent: { id: 'a1', mount: 'top' }, p: { D: 120 } },
    { id: 'l2', type: 'light', name: 'Ring Light 2', color: '#d9dde2', pos: [500, 0, 200], rot: [0, 0, 0], parent: null, p: { D: 90 } },
  ], mates: [] };
  const r = await sim.app.loadDocument(JSON.parse(J(doc)));
  const g = id => sim.line.get(id);
  ok(!r.defaulted.length && ['c1', 'l1', 'l2'].every(id => J(g(id).pos) === J(doc.items.find(i => i.id === id).pos)) && g('c1').parent.id === 'a1' && g('l1').parent.id === 'a1', 'an old file opens with the camera and lights where they were (no new hang height applied on open), nothing defaulted');
  const c = g('c1').params, l = g('l1').params;
  ok(c.kind === 'area' && c.trig === 'logic' && c.lens === 'fa' && c.bw === 50 && c.bh === 50 && c.bl === 55 && l.kind === 'ring' && l.D === 120 && l.Di === 0 && l.H === 0 && l.wd === 200 && l.col === 'white' && l.on === 1, 'params: the camera an area camera with the old body and its Trigger, the lights rings with auto Di / H, white, on · ' + J({ c, l }));
  // the old look: the same model as a light / camera made now with those params
  const fresh = sim.line.add({ type: 'light', pos: [900, 0, 1000], params: { D: 120 } });
  const freshC = sim.line.add({ type: 'camera', pos: [1200, 0, 1200], params: { wd: 300, fw: 200, fh: 150, trig: 'logic' } });
  ok(ownSig('l1') === ownSig(fresh.id) && ownSig('c1') === ownSig(freshC.id), `the old light and camera draw as the type's defaults do now (same models) · ${ownSig('l1')} vs ${ownSig(fresh.id)}; ${ownSig('c1')} vs ${ownSig(freshC.id)}`);
  ok(g('l1').name === 'Ring Light' && g('l1').label === 'Light' && g('c1').color === '#2b2e33' && g('l1').color === '#2b2e33', 'names kept, label Light, the old default colours mapped to the new ones');
  // a Save of the opened old file writes the new params (kind etc.) and reopens the same
  const d2 = sim.app.getDocument();
  ok(d2.items.find(i => i.id === 'c1').p.kind === 'area' && d2.items.find(i => i.id === 'l1').p.kind === 'ring', 'Save writes the kinds');
  const r2 = await sim.app.loadDocument(d2);
  ok(!r2.defaulted.length && J(sim.app.getDocument()) === J(d2), 'and it reopens the same');
}
P.end();
