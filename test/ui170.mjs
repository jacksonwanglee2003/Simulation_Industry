// Agent C (tester), round 7: the equipment icons where the three branches meet: every library preset row and every
// Layout tree row shows a real equipment icon (never the 'part' fallback) that matches what the model draws (camera
// and light kinds, servo gearbox, air cylinder style, telecentric lens); the tree glyph follows kind changes and Undo;
// the drag ghost; the library search across categories (camera, đèn / den, linescan, nhôm, xi lanh) with the
// sub-headings in the right category.
import { simPage } from './lib/sim-page.mjs';
import { EQ, eqIcon } from '../src/ui/icons.js';
import { sensorIcon } from '../src/equipment/kinds.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const norm = s => { const t = d.createElement('div'); t.innerHTML = s; return t.innerHTML; };
const keyOfSvg = el => { if (!el) return null; const h = el.outerHTML; return Object.keys(EQ).filter(k => !['camera', 'light', 'cad', 'aircyl'].includes(k)).find(k => norm(eqIcon(k)) === h) || '?'; };
const J = x => JSON.stringify(x);
const search = async q => { $('#q').value = q; $('#q').dispatchEvent(new w.Event('input', { bubbles: true })); await P.sleep(20); };
const cat = name => $$('#libList details.cat').find(x => x.querySelector('summary span').textContent === name);

// What the model of a preset or item is: the key its icon should have.
const CAMK = { area: 'camArea', smart: 'camSmart', line: 'camLine' };
const LK = { ring: 'ring', lowangle: 'lowangle', dome: 'dome', flatdome: 'flatdome', coaxial: 'coaxial', back: 'backlight', bar: 'bar', spot: 'spot', line: 'linelight' };
function want(type, p, id) {
  if (type === 'camera') return (p.kind || 'area') === 'area' && p.lens === 'tele' ? 'camTele' : CAMK[p.kind || 'area'];
  if (type === 'light') return LK[p.kind || 'ring'];
  if (type === 'aircyl') return p.style === 'compact' || p.bore < 32 ? 'cylCompact' : 'cylIso'; // ISO below bore 32 is drawn compact (spec 3.2)
  if (type === 'servo') return p.gb === 'pl' ? 'servoGb' : 'servo';
  if (type === 'conveyor') return p.style === 'roller' ? 'convRoller' : 'conveyor';
  if (type === 'product') return p.shape === 'cyl' ? 'can' : 'product';
  if (type === 'sensor') return sensorIcon(p); // round 8: the sensor's kind
  // round 9 (spec 4.9): the motor, gearbox, PLC and IPC icon by kind
  if (type === 'motor') return p.kind === 'step' ? 'motorStep' : 'motorAc';
  if (type === 'gearbox') return { pl: 'gbPl', worm: 'gbWorm', helical: 'gbHel', bevel: 'gbBev' }[p.kind] || 'gbPl';
  if (type === 'plc') return p.kind === 'modular' ? 'plcMod' : 'plc';
  if (type === 'ipc') return { box: 'ipcBox', panel: 'ipcPanel', rack: 'ipcRack', din: 'ipcDin' }[p.kind] || 'ipcBox';
  // the Pneumatic Cylinder preset is a Linear Axis (its model is the linear axis's): the linear icon in the library and
  // the tree alike (review F8: one icon for the same thing)
  return type;
}

sim.app.new({ title: 'icons' }); await P.sleep(30);
const PR = sim.line.presets();

// ======== library rows: every preset's icon is a real one, the one its model is
{
  const bad = [];
  for (const p of PR) {
    const el = $(`#libList .ent[data-pre="${p.id}"] .ic svg.eq`), k = keyOfSvg(el), wk = want(p.type, p.params, p.id);
    if (k !== wk) bad.push(`${p.id}: ${k} (want ${wk})`);
  }
  ok(!bad.length, `every library row (${PR.length}) shows the equipment icon of what its model draws · ${bad.join(' | ')}`);
  const part = norm(eqIcon('part'));
  const fb = PR.filter(p => p.type !== 'part' && $(`#libList .ent[data-pre="${p.id}"] .ic svg`).outerHTML === part).map(p => p.id);
  ok(!fb.length, 'no library row falls back to the part icon · ' + fb.join(', '));
}

// ======== tree rows of every preset added through the API
{
  let x = -3000; const bad = [];
  const ids = [];
  for (const p of PR) {
    const it = sim.line.add({ preset: p.id, pos: [x, 2000, p.type === 'camera' || p.type === 'light' ? 1200 : 0] }); x += 150; ids.push([p, it.id]);
  }
  S.tab = 'tree'; A.select(null); await P.sleep(10);
  for (const [p, id] of ids) {
    const k = keyOfSvg($(`#pane .tr[data-id="${id}"] > span.tic > svg.eq`)), wk = want(p.type, p.params, p.id);
    if (k !== wk) bad.push(`${p.id}: ${k} (want ${wk})`);
  }
  ok(!bad.length, `the Layout tree row of each added preset (${ids.length}) shows the icon of its model · ${bad.join(' | ')}`);
}

// ======== the tree glyph follows the kind (and Undo takes it back)
{
  sim.app.new({ title: 'kinds' }); S.tab = 'tree';
  const glyph = id => { A.select(null); return keyOfSvg($(`#pane .tr[data-id="${id}"] > span.tic > svg.eq`)); };
  const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200] });
  const seq = [glyph(cam.id)];
  sim.line.update(cam.id, { params: { kind: 'smart' } }); seq.push(glyph(cam.id));
  sim.line.update(cam.id, { params: { kind: 'line', trig: 'off' } }); seq.push(glyph(cam.id));
  sim.app.undo(); seq.push(glyph(cam.id));
  sim.app.redo(); seq.push(glyph(cam.id));
  ok(seq.join() === 'camArea,camSmart,camLine,camSmart,camLine', 'a camera row: area → smart → line, Undo, Redo · ' + seq.join(' → '));
  const lt = sim.line.add({ preset: 'ring', pos: [500, 0, 1000] });
  const ls = [glyph(lt.id)];
  for (const kind of ['lowangle', 'dome', 'flatdome', 'coaxial', 'back', 'bar', 'spot', 'line']) { sim.line.update(lt.id, { params: { kind } }); ls.push(glyph(lt.id)); }
  ok(ls.join() === 'ring,lowangle,dome,flatdome,coaxial,backlight,bar,spot,linelight', 'a light row follows every kind · ' + ls.join(' → '));
  const sv = sim.line.add({ preset: 'servo400', pos: [900, 0, 0] });
  const s1 = glyph(sv.id); sim.line.update(sv.id, { params: { gb: 'pl' } }); const s2 = glyph(sv.id);
  const cy = sim.line.add({ preset: 'cylIso50', pos: [1200, 0, 0] });
  const c1 = glyph(cy.id); sim.line.update(cy.id, { params: { style: 'compact' } }); const c2 = glyph(cy.id);
  ok(`${s1},${s2},${c1},${c2}` === 'servo,servoGb,cylIso,cylCompact', `servo gearbox and air cylinder style change the row's icon · ${s1} → ${s2}, ${c1} → ${c2}`);
  // telecentric: the area camera with a telecentric lens; a smart or line-scan camera has no lens choice (lens: area only)
  const tc = sim.line.add({ preset: 'camTele', pos: [1500, 0, 1200] });
  const t1 = glyph(tc.id);
  sim.line.update(tc.id, { params: { kind: 'smart' } });
  const t2 = glyph(tc.id);
  ok(t1 === 'camTele' && t2 === 'camSmart', `a telecentric camera switched to kind smart (its lens 'tele' kept but not for smart; the model draws the smart camera) shows the smart-camera icon · ${t1} → ${t2}`);
  sim.line.update(tc.id, { params: { kind: 'line', trig: 'off' } });
  ok(glyph(tc.id) === 'camLine', 'and switched to kind line, the line-scan icon · ' + glyph(tc.id));
  // an ISO cylinder with a bore under 32 is drawn compact (no ISO 15552 size): its icon should say so
  const ci = sim.line.add({ type: 'aircyl', pos: [1800, 0, 0], params: { style: 'iso', bore: 16 } });
  const lay = (await import('../src/equipment/builders/mech.js')).aircylLayout(sim.line.get(ci.id).params);
  ok(!lay.iso && glyph(ci.id) === 'cylCompact', `an ISO-style air cylinder of bore 16 (drawn compact: iso ${lay.iso}) shows the compact-cylinder icon · ${glyph(ci.id)}`);
}

// ======== drag ghost of several presets
{
  sim.app.new({ title: 'ghost' }); await search(''); await P.sleep(10);
  const pe = (type, x, y) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
  const bad = [];
  for (const id of ['lsc4k', 'camSmart', 'camTele', 'back', 'lineL', 'servoGb', 'cylC32', 'cyl', 'prof4080', 'fence', 'convRoll', 'can']) {
    const r = $(`#libList .ent[data-pre="${id}"]`); if (!r) { bad.push(id + ' no row'); continue; }
    r.dispatchEvent(pe('pointerdown', 5, 5)); w.dispatchEvent(pe('pointermove', 80, 60));
    const g = $('#ghost'), p = PR.find(x => x.id === id);
    const k = keyOfSvg(g.querySelector('svg.eq'));
    if (g.style.display !== 'block' || k !== want(p.type, p.params, id)) bad.push(`${id}: ${k} (want ${want(p.type, p.params, id)})`);
    w.dispatchEvent(new w.Event('blur'));
  }
  ok(!bad.length, 'the drag ghost shows the icon of the preset being dragged · ' + bad.join(' | '));
}

// ======== search across categories, with the sub-headings in the right category
{
  const res = async q => { await search(q); return { ids: $$('#libList .ent[data-pre]').map(e => e.dataset.pre), cats: $$('#libList details.cat:not(.mine)').filter(c => c.querySelector('.ent[data-pre]')).map(c => c.querySelector('summary span').textContent), heads: $$('#libList details.cat').flatMap(c => [...c.querySelectorAll('.lsub')].map(h => `${c.querySelector('summary span').textContent}/${h.textContent}`)) }; };
  const cams = PR.filter(p => p.type === 'camera').map(p => p.id), lights = PR.filter(p => p.type === 'light').map(p => p.id);
  let r = await res('camera');
  ok(cams.every(id => r.ids.includes(id)) && r.heads.includes('Machine Vision/Cameras'), `'camera' finds every camera preset (${r.ids.join(', ')}) under Machine Vision / Cameras`);
  const den = await res('đèn'), den2 = await res('den'), DEN = await res('ĐÈN');
  ok(lights.every(id => den.ids.includes(id)) && den.ids.join() === den2.ids.join() && den.ids.join() === DEN.ids.join(), `'đèn', 'den' and 'ĐÈN' find the same presets, every light among them · ${den.ids.join(', ')}`);
  const camDen = den.ids.filter(id => cams.includes(id));
  ok(den.heads.includes('Machine Vision/Lighting') && (den.heads.includes('Machine Vision/Cameras') === camDen.length > 0) && camDen.every(id => /đèn/.test(PR.find(p => p.id === id).tags)), `the lights show under Machine Vision / Lighting; a Cameras heading only for a camera whose tags say đèn (${camDen.join(', ') || 'none'}) · ` + den.heads.join(' | '));
  r = await res('linescan');
  ok(['lsc2k', 'lsc4k', 'lsc8k', 'lineL'].every(id => r.ids.includes(id)) && r.ids.length === 4, `'linescan' finds the three line-scan cameras and the Line Light · ${r.ids.join(', ')}`);
  r = await res('line scan');
  ok(['lsc2k', 'lsc4k', 'lsc8k', 'lineL'].every(id => r.ids.includes(id)), `'line scan' too · ${r.ids.join(', ')}`);
  r = await res('nhôm');
  const r2 = await res('nhom');
  ok(r.ids.join() === r2.ids.join() && ['prof40', 'prof45', 'prof4080', 'prof20'].every(id => r.ids.includes(id)) && r.heads[0] === 'Mechanical/Frame and Profiles' && r.ids.filter(id => !/^prof|^angle/.test(id)).every(id => /nhôm/.test(PR.find(p => p.id === id).tags)), `'nhôm' = 'nhom': the profiles, under Mechanical / Frame and Profiles · ${r.ids.join(', ')} · ${r.heads.join(' | ')}`);
  r = await res('xi lanh');
  ok(r.ids.includes('cylC32') && r.ids.includes('cylIso50'), `'xi lanh' finds the air cylinders · ${r.ids.join(', ')}`);
  ok(r.ids.includes('cyl'), `'xi lanh' also finds the moving Pneumatic Cylinder (Motion) that the static ones' hint points to · ${r.ids.join(', ')}`);
  r = await res('băng tải');
  ok(r.ids.includes('conv'), `'băng tải' (conveyor in Vietnamese) finds the conveyors, as the new presets are found by their Vietnamese words · ${r.ids.join(', ') || 'none'}`);
  r = await res('Cameras');
  ok(cams.every(id => r.ids.includes(id)) && !r.ids.some(id => lights.includes(id)), `the group name 'Cameras' finds the cameras, no light · ${r.ids.join(', ')}`);
  r = await res('Lighting');
  ok(lights.every(id => r.ids.includes(id)) && r.heads.join() === 'Machine Vision/Lighting', `the group name 'Lighting' finds the lights · ${r.heads.join(' | ')}`);
  // every heading of the full list is in the category of its presets
  r = await res('');
  const wrong = [];
  for (const c of $$('#libList details.cat:not(.mine)')) {
    const cn = c.querySelector('summary span').textContent;
    for (const e of c.querySelectorAll('.ent[data-pre]')) { const p = PR.find(x => x.id === e.dataset.pre), t = sim.line.types().find(x => x.type === p.type); if (t.category !== cn) wrong.push(`${p.id} in ${cn}`); }
  }
  ok(!wrong.length && r.heads.join('|') === 'Mechanical/Frame and Profiles|Mechanical/Linear Motion|Mechanical/Motors and Gearboxes|Mechanical/Drives and Transmission|Mechanical/Pneumatics and Handling|Machine Vision/Cameras|Machine Vision/Lighting|Sensors and Actuators/Photoelectric|Sensors and Actuators/Proximity|Sensors and Actuators/Distance and Measuring|Sensors and Actuators/Position and Motion|Sensors and Actuators/Actuators|Control Systems/PLC|Control Systems/Industrial PCs', 'every preset is in its type\'s category, every heading in the right one · ' + r.heads.join(' | ') + ' ' + wrong.join(', '));
  await search('');
}
// ======== tooltips: name (maker model), sub text, a one-line use hint, how to add (spec §4: every new preset)
{
  await search('');
  const noHint = PR.filter(p => p.group).filter(p => { const t = $(`#libList .ent[data-pre="${p.id}"]`).title.split('\n'); return t.length < 4; }).map(p => p.id);
  ok(!noHint.length, `every camera, light and mechanical preset's tooltip has a use hint line (e.g. "Dark-field: lights only edges and scratches") · without: ${noHint.join(', ')}`);
}
P.end();
