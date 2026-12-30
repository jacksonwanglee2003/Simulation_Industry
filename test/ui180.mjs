// Round 8 (agent B2): the models, presets, icons and Help of the sensor kinds (spec r8 §5, §6, §8; acceptance §10
// items 2, 3, 19 and 20's model part).
// - every sensor preset (the Photo Eye and 19 more) added on a conveyor builds a model with finite geometry, at most
//   15 meshes plus its beam, the picked "own" box's bottom on the surface it stands on, and the handles the simulation
//   uses for its kind (mov.beam, led, wheel, spot, lever); Show beam No hides the beam / zone;
// - the library row and the Layout tree row show the kind's icon (kinds.js sensorIcon), every kind its own drawing;
//   the library shows Sensors and Actuators under five sub-headings, the presets under their group, no preset icon;
// - changing Sensor type rebuilds the model and keeps the other values; Undo brings the kind and its model back;
// - building every model again makes no new shared material (the M() cache), and a run adds none;
// - a steel or aluminium box product is bare metal (no tape, no label); the can preset is steel;
// - Help: every field label of sensor and product, the topic sensors, found by 'tiệm cận', 'encoder', 'siêu âm'.
import { simPage } from './lib/sim-page.mjs';
import { EQ, eqIcon } from '../src/ui/icons.js';
import { SENSOR_KINDS, sensorIcon } from '../src/equipment/kinds.js';
import { TOPICS, topicText } from '../src/help/content.js';
import { PRESETS, TYPES } from '../src/equipment/catalog.js';
import { buildSensor } from '../src/equipment/builders/sensor.js';
import { buildProduct } from '../src/equipment/builders/product.js';
import { matCount } from '../src/equipment/parts.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const J = x => JSON.stringify(x);
const norm = s => { const t = d.createElement('div'); t.innerHTML = s; return t.innerHTML; };
const keyOfSvg = el => { if (!el) return null; const h = el.outerHTML; return Object.keys(EQ).filter(k => !['camera', 'light', 'cad', 'aircyl'].includes(k)).find(k => norm(eqIcon(k)) === h) || '?'; };

const PR = sim.line.presets(), SENS = PR.filter(p => p.type === 'sensor');
const KINDS = Object.keys(SENSOR_KINDS);

// ======== presets: one per real product, every kind, groups, no own icon
{
  ok(SENS.length === 20 && SENS[0].id === 'eye' && KINDS.every(k => SENS.some(p => (p.params.kind || 'retro') === k)), `20 sensor presets, every one of the ${KINDS.length} kinds among them · ${SENS.map(p => p.id).join(', ')}`);
  ok(SENS.every(p => ['Photoelectric', 'Proximity', 'Distance and Measuring', 'Position and Motion'].includes(p.group)) && PR.find(p => p.id === 'pusher').group === 'Actuators', 'each sensor preset has its group; the pusher is under Actuators');
  ok(PRESETS.filter(p => p.type === 'sensor').every(p => !p.icon), 'no sensor preset sets its own icon (the kind gives it)');
  ok(PR.find(p => p.id === 'can').params.mat === 'steel' && PR.find(p => p.id === 'box').params.mat !== 'steel', 'the Cylinder Product (a tin can) is steel, the Box Product is not');
  const bad = SENS.filter(p => /xi lanh khí nén|Festo|linescan|line scan|hàng rào an toàn|Linear Motion|Pneumatics and Handling|nhôm/.test(p.tags || '')).map(p => p.id);
  ok(!bad.length, 'no sensor tag uses a phrase other searches are tested with ' + bad.join(', '));
  const cat = $$('#libList details.cat').find(x => x.querySelector('summary span').textContent === 'Sensors and Actuators');
  const heads = cat ? [...cat.querySelectorAll('.lsub')].map(h => h.textContent) : [];
  ok(heads.join('|') === 'Photoelectric|Proximity|Distance and Measuring|Position and Motion|Actuators', 'Sensors and Actuators has five sub-headings · ' + heads.join(' | '));
  const kids = cat ? [...cat.children].filter(x => x.tagName !== 'SUMMARY') : [], seq = [];
  let gr = null; for (const k of kids) { if (k.classList.contains('lsub')) gr = k.textContent; else seq.push(`${gr}:${k.dataset.pre}`); }
  ok(seq.join() === [...SENS, PR.find(p => p.id === 'pusher')].map(p => `${p.group}:${p.id}`).join(), 'every sensor preset under its sub-heading, in the catalog order');
  ok(cat && cat.querySelector('summary em').textContent === '21', `its count is 21 (${cat && cat.querySelector('summary em').textContent})`);
  // icons: 13 new drawings, all distinct, eqKey from the kind
  const keys = KINDS.map(k => SENSOR_KINDS[k].icon);
  ok(keys.every(k => EQ[k] && EQ[k].length > 200 && !/NaN|undefined/.test(EQ[k])) && new Set(keys.map(k => EQ[k])).size === keys.length, `every kind has its own drawing (${keys.join(', ')})`);
  const lib = SENS.filter(p => keyOfSvg($(`#libList .ent[data-pre="${p.id}"] .ic svg.eq`)) !== sensorIcon(p.params)).map(p => p.id);
  ok(!lib.length, 'every sensor preset row shows the icon of its kind ' + lib.join(', '));
}

// ======== models: every preset on a conveyor
const meshInfo = (r) => {
  let meshes = 0, bad = 0;
  r.g.updateMatrixWorld(true);
  r.g.traverse(o => {
    if (o.isMesh && o !== r.mov.beam) meshes++;
    for (const v of [o.position, o.scale, o.rotation]) if (![v.x, v.y, v.z].every(Number.isFinite)) bad++;
    if (o.geometry && o.geometry.attributes.position && !o.geometry.attributes.position.array.every(Number.isFinite)) bad++;
  });
  return { meshes, bad };
};
// the lowest point of the picked "own" mesh, in the item's own frame
const ownBottom = r => {
  const m = r.own[0]; if (!m) return null;
  m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox, inv = r.g.matrixWorld.clone().invert();
  let z = Infinity;
  for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const zz of [bb.min.z, bb.max.z]) z = Math.min(z, bb.min.clone().set(x, y, zz).applyMatrix4(m.matrixWorld).applyMatrix4(inv).z);
  return z;
};
sim.app.new({ title: 'sensors' }); await P.sleep(20);
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0 } });
const added = {};
{
  const bad = [], tree = [];
  for (const p of SENS) {
    const it = sim.line.add({ preset: p.id, on: conv.id });
    added[p.id] = it.id;
    const r = A.world.rt.get(it.id), k = p.params.kind || 'retro', mi = meshInfo(r), m = r.mov;
    if (mi.bad) bad.push(`${p.id}: ${mi.bad} not finite`);
    if (mi.meshes > 15) bad.push(`${p.id}: ${mi.meshes} meshes`);
    const z = ownBottom(r);
    if (z == null || Math.abs(z) > 0.01) bad.push(`${p.id}: own bottom at ${z}`);
    const want = { beam: !['encoder', 'cylsw'].includes(k), led: !['retro', 'encoder'].includes(k), wheel: k === 'encoder', spot: k === 'laser', lever: k === 'limit' };
    for (const [h, v] of Object.entries(want)) if (!!m[h] !== v) bad.push(`${p.id}: mov.${h} ${m[h] ? 'present' : 'missing'}`);
    if (m.beam && !m.beam.visible) bad.push(`${p.id}: beam hidden with Show beam Yes`);
    if (m.beam && (!m.beam.material || !m.beam.material.color || !m.beam.userData.nopick)) bad.push(`${p.id}: beam without a colour or pickable`);
    if (k === 'curtain' && !m.beam.isLineSegments) bad.push(`${p.id}: the curtain's beams are not one LineSegments`);
    if (k === 'encoder' && !(m.wheel.userData.R > 0)) bad.push(`${p.id}: wheel radius`);
    if (k === 'limit' && !Number.isFinite(m.lever.userData.turn)) bad.push(`${p.id}: lever turn`);
  }
  S.tab = 'tree'; A.select(null); await P.sleep(10);
  for (const p of SENS) { const tk = keyOfSvg($(`#pane .tr[data-id="${added[p.id]}"] > span.tic > svg.eq`)); if (tk !== sensorIcon(p.params)) tree.push(`${p.id}: ${tk}`); }
  ok(!bad.length, `every sensor preset builds on a conveyor: finite, ≤ 15 meshes plus the beam, own box on the surface, its kind's handles · ${bad.join(' | ')}`);
  ok(!tree.length, 'the Layout tree row of each shows its kind\'s icon ' + tree.join(', '));
  const curt = A.world.rt.get(added.curtain).mov.beam;
  ok(curt.geometry.attributes.position.count === 2 * 31, `the measuring curtain (300 mm, pitch 10) has 31 beams (${curt.geometry.attributes.position.count / 2})`);
  const cs = A.world.rt.get(added.curtainSafe).mov.beam;
  ok(cs.geometry.attributes.position.count === 2 * 61, `the safety curtain (600 mm, pitch 10) has 61 beams (${cs.geometry.attributes.position.count / 2})`);
  const enc = A.world.rt.get(added.encoder).mov.wheel;
  ok(Math.abs(enc.userData.R - 200 / (2 * Math.PI)) < 0.01 && Math.abs(enc.position.z - enc.userData.R) < 0.01, `the encoder wheel (200 mm circumference): r ${enc.userData.R.toFixed(2)}, touching the belt`);
  const lz = A.world.rt.get(added.laserTri).mov;
  ok(lz.spot.visible && Math.abs(lz.spot.position.y - 300) < 1, 'the laser looking down at 300 mm shows its spot on the belt');
}
{
  // Show beam No hides only the beam / zone
  const hid = [];
  for (const id of ['eyeThru', 'ind18', 'ultra30', 'laserTof', 'curtain', 'limit']) {
    sim.line.update(added[id], { params: { show: 0 } });
    const r = A.world.rt.get(added[id]);
    if (r.mov.beam.visible || !r.own[0].visible) hid.push(id);
  }
  ok(!hid.length, 'Show beam No hides the beam or zone, the body stays ' + hid.join(', '));
}

// ======== where the library puts an encoder on a conveyor and a cylinder switch on a linear axis
{
  const enc = S.doc.items.find(i => i.id === added.encoder);
  ok(enc.pos[1] === -150 + 30, `the encoder added on the conveyor (W 300) runs near the belt edge (y ${enc.pos[1]})`);
  const cyl = sim.line.add({ preset: 'cyl', pos: [0, 1500, 0] }), reed = sim.line.add({ preset: 'reed', on: cyl.id }), it = S.doc.items.find(i => i.id === reed.id);
  ok(it.parent && it.parent.id === cyl.id && it.parent.mount === 'body' && J(it.pos) === '[50,23,28]', `a reed switch added on the Pneumatic Cylinder sits on its body at B (x 50), in the side slot · ${J(it.parent)} ${J(it.pos)}`);
  const mr = sim.line.add({ preset: 'reedMR', on: cyl.id }), it2 = S.doc.items.find(i => i.id === mr.id);
  ok(it2.parent.mount === 'body' && it2.pos[0] === -50, `the magnetic switch for A at x −50 (${J(it2.pos)})`);
  sim.line.remove(mr.id); sim.line.remove(reed.id); sim.line.remove(cyl.id);
}

// ======== changing Sensor type rebuilds the model; Undo restores it
{
  const id = added.eye, before = A.world.rt.get(id);
  let e = null; try { sim.line.update(id, { params: { kind: 'ind', M: 18 } }); } catch (x) { e = x; }
  const r = A.world.rt.get(id), it = S.doc.items.find(i => i.id === id);
  ok(!e && r !== before && r.mov.led && !r.mov.lever && it.p.kind === 'ind' && it.p.L === 400 && it.p.h === 40, `Sensor type retro → inductive: a new model with its LED, L and h kept (${e ? e.code + ' ' + e.message : J({ kind: it.p.kind, L: it.p.L })})`);
  const glyph = async () => { S.tab = 'tree'; A.select(null); await P.sleep(10); return keyOfSvg($(`#pane .tr[data-id="${id}"] > span.tic > svg.eq`)); };
  ok(await glyph() === 'sInd', 'the tree icon follows the kind');
  if (!e) sim.app.undo();
  const r2 = A.world.rt.get(id), it2 = S.doc.items.find(i => i.id === id);
  ok((it2.p.kind || 'retro') === 'retro' && !r2.mov.led && r2.mov.beam && await glyph() === 'sensor', 'Undo: the retro-reflective Photo Eye and its icon again');
  const r3 = A.world.rt.get(added.ind18); e = null;
  try { sim.line.update(added.ind18, { params: { dir: 'z', h: 200, off: 120 } }); } catch (x) { e = x; }
  const r4 = A.world.rt.get(added.ind18), info = meshInfo(r4);
  ok(!e && r4 !== r3 && !info.bad && Math.abs(ownBottom(r4)) < 0.01, 'an inductive sensor turned to look down: rebuilt, finite, its post on the surface');
}

// ======== no new shared material: building again, and a run
{
  const build = () => { for (const p of PRESETS.filter(x => x.type === 'sensor')) for (const dir of ['y', 'x', 'z']) buildSensor({ color: p.color || TYPES.sensor.color, p: { ...TYPES.sensor.p, ...(p.p || {}), dir } }); };
  build(); const n1 = matCount(); build(); const n2 = matCount();
  ok(n1 === n2, `building every sensor model again makes no new shared material (M() cache ${n1} → ${n2})`);
  const mats = () => { const s = new Set(); for (const id of Object.values(added)) { const r = A.world.rt.get(id); r.g.traverse(o => { if (o.material) s.add(o.material); }); } return s.size; };
  sim.line.update(conv.id, { params: { feed: 1.5 } });
  const m0 = mats(); sim.run.advance(4); const m1 = mats(); sim.run.advance(4); const m2 = mats();
  ok(m1 <= m0 + 1 && m2 === m1, `a run adds no material to the sensors (${m0} → ${m1} → ${m2}; at most the shared LED-on one)`);
  sim.run.reset();
}

// ======== metal box products
{
  const boxP = { shape: 'box', L: 120, W: 100, H: 80, q: 'OK' };
  const n = p => { let k = 0; buildProduct({ color: '#c0c6cc', p }).g.traverse(o => { if (o.isMesh) k++; }); return k; };
  const st = buildProduct({ color: '#c0c6cc', p: { ...boxP, mat: 'steel' } }).g.children[0].material;
  ok(n({ ...boxP, mat: 'steel' }) === 1 && n({ ...boxP, mat: 'alu' }) === 1 && n({ ...boxP, mat: 'card' }) > 3 && n(boxP) > 3 && st.metalness > 0.5, 'a steel or aluminium box is bare metal (one mesh, metal finish); a carton keeps its tape and label');
  ok(n({ ...boxP, mat: 'steel', q: 'NG' }) === 3, 'a metal NG box still carries its red labels');
}

// ======== Help
{
  const all = TOPICS.map(t => topicText(t)).join('\n');
  const want = ['Sensor type', 'Beam length', 'Slot width', 'Lens offset', 'Beam direction', 'Beam height', 'Sensing distance', 'Barrel size', 'Mounting', 'Measuring range, near', 'Measuring range, far', 'Switch point',
    'Curtain height', 'Beam pitch', 'Pulses per revolution', 'Measuring wheel', 'Output a pulse every', 'Switches at', 'Switching window', 'Taught colour', 'Colour tolerance', 'Show beam',
    'Output', 'On-delay', 'Off-delay', 'Output type', 'Material', 'Product material', 'Photo Eye'];
  const fromTypes = sim.line.types().filter(t => t.type === 'sensor' || t.type === 'product').flatMap(t => t.params.map(p => p.label));
  const miss = [...new Set([...want, ...fromTypes])].filter(l => !all.includes(l));
  ok(!miss.length, 'every field label of sensor and product is in Help ' + miss.join(', '));
  const t = TOPICS.find(x => x.id === 'sensors'), i = TOPICS.findIndex(x => x.id === 'sensors');
  ok(t && TOPICS[i - 1].id === 'automation' && t.title === 'Các loại cảm biến' && J(t.modes) === '[]', 'the topic Các loại cảm biến comes after automation');
  const tbl = t && t.blocks.find(b => b.table);
  ok(tbl && J(tbl.head) === J(['Loại', 'Phát hiện gì', 'Tham số chính']) && tbl.table.length === 14, 'its table has one row per kind (14)');
  for (const q of ['tiệm cận', 'encoder', 'siêu âm', 'Light curtain', 'Lens offset']) ok(sim.help.search(q).some(r => r.id === 'sensors'), `Help search "${q}" finds the sensors topic`);
  const L = sim.help.topic('line').text, Au = sim.help.topic('automation').text;
  ok(/\nSensor · Sensor type/.test(L) && L.includes('Photo Eye') && Au.includes('Photo Eye') && /Cảm biến \(Sensor\)/.test(Au), 'the line table has the Sensor row; Photo Eye stays named in line and automation');
  ok(/Product material/.test(L) && /Material \(Cardboard \/ paper/.test(L), 'the line table: Product material on the conveyor, Material on the product');
  ok(/tiệm cận, siêu âm, laser, encoder/.test(sim.help.topic('motion').text), 'the motion topic points to the sensor kinds');
}
P.end();
