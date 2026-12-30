// Agent C (tester), round 9: the library and presets (spec sections 1.6, 4.9, 11 ui195).
// - 95 presets; the 21 new ones in their places (after servoGb, after the pusher), with the spec's name, sub, params,
//   colour, group, tags and hint; types() order (motor, gearbox after servo; plc, ipc after pusher, before product).
// - Library: categories and sub-headings in order (Mechanical › … Linear Motion, Motors and Gearboxes, Drives and
//   Transmission …; Control Systems › PLC, Industrial PCs); servo presets moved to Motors and Gearboxes.
// - Every new preset adds via sim.line.add({ preset }) without NaN (get, poses, drive / io / ports reports); its
//   library row and tree row show the kind icon (kindIcon), and the tree icon follows a kind change.
// - Search: 'động cơ', 'dong co buoc', 'hộp giảm tốc', 'biến tần', 'PLC', 'bộ điều khiển', 'máy tính công nghiệp',
//   'HMI', 'NEMA', 'trục vít'.
// - GPU budget (≤ 16 meshes, ≤ 2200 triangles, no NaN) for every new preset and every kind × size × option.
import * as THREE from 'three';
import { simPage } from './lib/sim-page.mjs';
import { EQ, eqIcon } from '../src/ui/icons.js';
import { kindIcon } from '../src/equipment/kinds.js';
import { BUILD } from '../src/equipment/builders/index.js';
import { newItem } from '../src/equipment/catalog.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const J = x => JSON.stringify(x);
const norm = s => { const t = d.createElement('div'); t.innerHTML = s; return t.innerHTML; };
const keyOfSvg = el => { if (!el) return null; const h = el.outerHTML; return Object.keys(EQ).filter(k => !['camera', 'light', 'cad', 'aircyl'].includes(k)).find(k => norm(eqIcon(k)) === h) || '?'; };
const search = async q => { $('#q').value = q; $('#q').dispatchEvent(new w.Event('input', { bubbles: true })); await P.sleep(20); };
const finite = x => JSON.stringify(x, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? '__BAD__' : v).indexOf('__BAD__') < 0 && !/"[a-zA-Z]+":null/.test(J(x).replace(/"(inRpm|outRpm|outTorque|motor|drives|ratio|efficiency|frame|syncRpm|slip|stepsPerRev|maxRpm|power|parent|mate)":null/g, ''));

sim.app.new({ title: 'r9 library' }); await P.sleep(20);
const PR = sim.line.presets(), ids = PR.map(p => p.id);
const MOT = ['acm075', 'acm037f', 'acm22vfd', 'step17', 'step23', 'step34', 'gbPl10', 'gbPl50', 'gbWorm30', 'gbHel20', 'gbBev20'];
const CTL = ['plcC', 'plcC32', 'plcCx', 'plcM', 'ipcBox', 'ipcVis', 'ipcPanel', 'hmi7', 'ipcRack', 'ipcDin'];
const NEW = [...MOT, ...CTL];

// ======== presets and types
{
  ok(PR.length === 95, `95 presets (74 + 11 motors and gearboxes + 10 PLC / IPC) · ${PR.length}`);
  const i = ids.indexOf('servoGb'), j = ids.indexOf(PR.filter(p => p.type === 'pusher').pop().id);
  ok(J(ids.slice(i + 1, i + 12)) === J(MOT), 'the motor and gearbox presets come right after servoGb, in the spec\'s order · ' + ids.slice(i + 1, i + 12).join(','));
  ok(J(ids.slice(j + 1, j + 11)) === J(CTL), 'the PLC and IPC presets come right after the pusher preset · ' + ids.slice(j + 1, j + 11).join(','));
  const types = sim.line.types().map(t => t.type);
  ok(types.indexOf('motor') === types.indexOf('servo') + 1 && types.indexOf('gearbox') === types.indexOf('servo') + 2 && types.indexOf('plc') === types.indexOf('pusher') + 1 && types.indexOf('ipc') === types.indexOf('pusher') + 2 && types.indexOf('product') === types.indexOf('ipc') + 1, 'types(): motor, gearbox right after servo; plc, ipc right after pusher, before product · ' + types.join(','));
  const T = Object.fromEntries(sim.line.types().map(t => [t.type, t]));
  ok(T.motor.category === 'Mechanical' && T.gearbox.category === 'Mechanical' && T.plc.category === 'Control Systems' && T.ipc.category === 'Control Systems' && T.motor.mount === null && T.gearbox.mount === null && T.plc.mount === null && T.ipc.mount === null, 'categories Mechanical / Control Systems, no mount');
  // the spec's table of params, names, subs, colours
  const SP = {
    acm075: ['motor', 'AC Motor 0.75 kW', 'IEC 80, 4-pole, B3 foot, 1440 rpm at 50 Hz', {}, '#4f6d8a'],
    acm037f: ['motor', 'AC Motor 0.37 kW Flange', 'IEC 71, 4-pole, B5 flange, 1390 rpm', { P: 0.37, mnt: 'B5' }, '#4f6d8a'],
    acm22vfd: ['motor', 'AC Motor 2.2 kW with Inverter', 'IEC 100L, 4-pole, VFD set to 35 Hz (1000 rpm)', { P: 2.2, vfd: 1, fo: 35 }, '#4f6d8a'],
    step17: ['motor', 'Stepper Motor NEMA 17', '42 × 40 mm, 0.42 Nm, 1/16 step, 300 rpm', { kind: 'step', st: '17M', ms: 16, fp: 16 }, '#2b2e33'],
    step23: ['motor', 'Stepper Motor NEMA 23', '57 × 76 mm, 1.89 Nm, 1/8 step, 300 rpm', { kind: 'step', st: '23L', ms: 8, fp: 8 }, '#2b2e33'],
    step34: ['motor', 'Stepper Motor NEMA 34', '86 × 80 mm, 4.5 Nm, 1/8 step, 150 rpm', { kind: 'step', st: '34S', ms: 8, fp: 4 }, '#2b2e33'],
    gbPl10: ['gearbox', 'Planetary Gearbox 10:1', 'Size 60, 1 stage, η 97 %', { kind: 'pl', F: 60, ratio: 10 }, '#3a4048'],
    gbPl50: ['gearbox', 'Planetary Gearbox 50:1', 'Size 90, 2 stages, η 94 %', { kind: 'pl', F: 90, ratio: 50 }, '#3a4048'],
    gbWorm30: ['gearbox', 'Worm Gearbox 30:1', 'Size 050, right angle, η ≈ 71 %', { kind: 'worm', a: 50, ratio: 30 }, '#6f8fa8'],
    gbHel20: ['gearbox', 'Helical Gearbox 20:1', 'Inline, size 2, 2 stages', { kind: 'helical', sz: 2, ratio: 20 }, '#4f6d8a'],
    gbBev20: ['gearbox', 'Bevel-Helical Gearbox 20:1', 'Right angle, size 2, 2 stages', { kind: 'bevel', sz: 2, ratio: 20 }, '#4f6d8a'],
    plcC: ['plc', 'Compact PLC 14 DI / 10 DQ', 'Built-in 14 DI, 10 DQ, 2 AI, 6 high-speed counters', {}, '#2f3a40'],
    plcC32: ['plc', 'Compact PLC 32 I/O', '16 DI, 16 DQ, 2 AI, 1 AQ, 8 high-speed counters', { cw: 150, H: 90, Dp: 83, mw: 40, di: 16, dq: 16, ai: 2, aq: 1, hs: 8 }, '#d9dcd6'],
    plcCx: ['plc', 'Compact PLC + I/O Modules', '1214C + 2 × DI16, DQ16, AI4', { nDI: 2, nDQ: 1, nAI: 1 }, '#2f3a40'],
    plcM: ['plc', 'Modular PLC Station', 'CPU + power supply + 2 × DI32, DQ32, AI8, AQ4', { kind: 'modular', cw: 35, H: 147, Dp: 129, mw: 35, di: 0, dq: 0, ai: 0, hs: 0, nDI: 2, cDI: 32, nDQ: 1, cDQ: 32, nAI: 1, cAI: 8, nAQ: 1, cAQ: 4, psu: 1 }, '#2f3a40'],
    ipcBox: ['ipc', 'Fanless Box IPC', 'Core i5, 4 × GigE', {}, '#5a6068'],
    ipcVis: ['ipc', 'Vision IPC with GPU', 'Core i7, GPU, 8 × GigE', { cls: 'L', cpu: 'i7', gpu: 1, lan: 8 }, '#3a3f45'],
    ipcPanel: ['ipc', 'Panel PC 15.6"', 'Touch screen, Core i5, 2 × GigE', { kind: 'panel', scr: 15.6, lan: 2 }, '#2b2e33'],
    hmi7: ['ipc', 'HMI Touch Panel 7"', 'Operator panel, 1 × Ethernet', { kind: 'panel', scr: 7, cpu: 'atom', lan: 1 }, '#2b2e33'],
    ipcRack: ['ipc', 'Rack IPC 4U', '19-inch, Core i7, 4 × GigE', { kind: 'rack', U: 4, cpu: 'i7', lan: 4 }, '#c9ccd0'],
    ipcDin: ['ipc', 'DIN-Rail IPC', 'Embedded PC on a rail, 2 × Ethernet', { kind: 'din', cpu: 'atom', lan: 2 }, '#9aa1a9'],
  };
  const bad = [];
  for (const [id, [type, name, sub, p, color]] of Object.entries(SP)) {
    const pr = PR.find(x => x.id === id), def = T[type].params;
    if (!pr) { bad.push(id + ' missing'); continue; }
    if (pr.type !== type || pr.name !== name || pr.summary !== sub) bad.push(`${id}: ${pr.type} "${pr.name}" "${pr.summary}"`);
    for (const f of def) { const want = f.key in p ? p[f.key] : f.default; if (pr.params[f.key] !== want) bad.push(`${id}.${f.key} ${pr.params[f.key]} (want ${want})`); }
    const added = sim.line.add({ preset: id, pos: [0, -5000, 0] });
    if (added.color !== color) bad.push(`${id} colour ${added.color} (want ${color})`);
    sim.line.remove(added.id);
  }
  ok(!bad.length, 'each new preset as the spec\'s table: type, name, sub, params (defaults otherwise), colour · ' + bad.slice(0, 6).join(' | '));
  const grp = id => PR.find(p => p.id === id).group;
  ok(MOT.every(id => grp(id) === 'Motors and Gearboxes') && ['servo400', 'servo750', 'servoGb'].every(id => grp(id) === 'Motors and Gearboxes') && ['plcC', 'plcC32', 'plcCx', 'plcM'].every(id => grp(id) === 'PLC') && CTL.slice(4).every(id => grp(id) === 'Industrial PCs'), 'groups: motors, gearboxes and the three servos under Motors and Gearboxes; PLC; Industrial PCs');
  const tags = id => PR.find(p => p.id === id).tags || '';
  const tagBad = [];
  for (const id of ['acm075', 'acm037f', 'acm22vfd']) if (!/động cơ không đồng bộ/.test(tags(id)) || !/mô tơ/.test(tags(id))) tagBad.push(id);
  if (!/biến tần/.test(tags('acm22vfd')) || /biến tần/.test(tags('acm075'))) tagBad.push('vfd words');
  for (const id of ['step17', 'step23', 'step34']) if (!/động cơ bước/.test(tags(id)) || !/vi bước/.test(tags(id))) tagBad.push(id);
  for (const id of MOT.slice(6)) if (!/hộp giảm tốc/.test(tags(id)) || !/hộp số/.test(tags(id))) tagBad.push(id);
  if (!/NMRV/.test(tags('gbWorm30')) || !/hành tinh/.test(tags('gbPl10')) || !/bánh răng nghiêng/.test(tags('gbHel20')) || !/bánh răng côn/.test(tags('gbBev20'))) tagBad.push('gear kinds');
  for (const id of CTL.slice(0, 4)) if (!/bộ điều khiển/.test(tags(id)) || !/mô đun vào ra/.test(tags(id))) tagBad.push(id);
  for (const id of CTL.slice(4)) if (!/máy tính công nghiệp/.test(tags(id))) tagBad.push(id);
  if (!/S7-1200/.test(tags('plcC')) || !/FX5U/.test(tags('plcC32')) || !/S7-1500/.test(tags('plcM')) || !/màn hình cảm ứng/.test(tags('hmi7'))) tagBad.push('series / HMI words');
  ok(!tagBad.length, 'tags in English and Vietnamese as the spec (AC / stepper / gearbox kinds / PLC series / IPC kinds) · ' + tagBad.join(', '));
  ok(['servo400', 'servo750', 'servoGb'].every(id => PR.find(p => p.id === id).params.rpm === 3000), 'the servo presets gain rpm 3000 (type default)');
  ok(PR.find(p => p.id === 'convRoll').params.drum === 48 && PR.filter(p => p.type === 'conveyor' && p.id !== 'convRoll').every(p => p.params.drum === 100 && p.params.drive === 'set'), 'convRoll drum 48 (its Ø48 rollers); every conveyor preset Drive set');
}

// ======== library categories, headings and rows
{
  await search('');
  const heads = $$('#libList details.cat:not(.mine)').flatMap(c => [...c.querySelectorAll('.lsub')].map(h => `${c.querySelector('summary span').textContent}/${h.textContent}`));
  const mech = heads.filter(h => h.startsWith('Mechanical/')), ctl = heads.filter(h => h.startsWith('Control Systems/'));
  ok(J(mech) === J(['Mechanical/Frame and Profiles', 'Mechanical/Linear Motion', 'Mechanical/Motors and Gearboxes', 'Mechanical/Drives and Transmission', 'Mechanical/Pneumatics and Handling']), 'Mechanical headings: Frame and Profiles, Linear Motion, Motors and Gearboxes, Drives and Transmission, Pneumatics and Handling · ' + mech.join(' | '));
  ok(J(ctl) === J(['Control Systems/PLC', 'Control Systems/Industrial PCs']), 'Control Systems headings: PLC, Industrial PCs · ' + ctl.join(' | '));
  const cats = $$('#libList details.cat:not(.mine) summary span').map(s => s.textContent);
  ok(cats.indexOf('Control Systems') === cats.indexOf('Sensors and Actuators') + 1, 'Control Systems comes right after Sensors and Actuators · ' + cats.join(', '));
  const inMot = [...$$('#libList details.cat:not(.mine)').find(c => c.querySelector('summary span').textContent === 'Mechanical').querySelectorAll('.lsub, .ent[data-pre]')];
  const k = inMot.findIndex(e => e.textContent === 'Motors and Gearboxes'), rows = [];
  for (let n = k + 1; n < inMot.length && inMot[n].classList.contains('ent'); n++) rows.push(inMot[n].dataset.pre);
  ok(J(rows) === J(['servo400', 'servo750', 'servoGb', ...MOT]), 'under Motors and Gearboxes: the three servos, then the 6 motors and 5 gearboxes · ' + rows.join(','));
  const bad = [];
  for (const id of NEW) {
    const p = PR.find(x => x.id === id), el = $(`#libList .ent[data-pre="${id}"] .ic svg.eq`), want = kindIcon(p.type, p.params);
    if (keyOfSvg(el) !== want) bad.push(`${id}: ${keyOfSvg(el)} (want ${want})`);
    const tip = $(`#libList .ent[data-pre="${id}"]`).title.split('\n');
    if (tip.length < 4) bad.push(`${id}: tooltip has no hint line`);
  }
  ok(!bad.length, 'each new library row shows its kind icon (motorAc / motorStep / gbPl / gbWorm / gbHel / gbBev / plc / plcMod / ipcBox / ipcPanel / ipcRack / ipcDin) and a tooltip with a hint · ' + bad.join(' | '));
  const allKeys = new Set(NEW.map(id => { const p = PR.find(x => x.id === id); return kindIcon(p.type, p.params); }));
  ok(allKeys.size === 12 && [...allKeys].every(k => EQ[k]), 'the 12 new icon keys exist in EQ and are all used · ' + [...allKeys].join(','));
}

// ======== every new preset adds without NaN; tree icon = kind icon
{
  sim.app.new({ title: 'add all' }); S.tab = 'tree';
  const bad = [], added = [];
  let x = -3000;
  for (const id of NEW) {
    const it = sim.line.add({ preset: id, pos: [x, 0, 0] }); x += 600; added.push([id, it.id]);
    const g = sim.line.get(it.id);
    if (!finite(g)) bad.push(`${id}: ${J(g).slice(0, 200)}`);
    if (g.type === 'motor' || g.type === 'gearbox') { if (!g.drive || g.drive.status !== 'free') bad.push(`${id}: drive ${J(g.drive)}`); }
    if (g.type === 'plc' && !g.io) bad.push(`${id}: no io`);
    if (g.type === 'ipc' && !g.ports) bad.push(`${id}: no ports`);
  }
  const poses = sim.run.poses();
  const nanPose = poses.filter(p => ![...p.pos, ...p.rot].every(Number.isFinite)).map(p => p.id);
  ok(!bad.length && !nanPose.length, `each of the ${NEW.length} new presets adds without NaN (get, drive / io / ports, poses) · ` + bad.slice(0, 4).join(' | ') + nanPose.join(','));
  A.select(null); await P.sleep(10);
  const ib = added.filter(([id, iid]) => { const p = PR.find(q => q.id === id); return keyOfSvg($(`#pane .tr[data-id="${iid}"] > span.tic > svg.eq`)) !== kindIcon(p.type, p.params); }).map(([id]) => id);
  ok(!ib.length, 'each tree row shows the kind icon · ' + ib.join(','));
  // tree icon follows kind changes and Undo
  const m = added.find(a => a[0] === 'acm075')[1], g = added.find(a => a[0] === 'gbPl10')[1], pl = added.find(a => a[0] === 'plcC')[1], ipc = added.find(a => a[0] === 'ipcBox')[1];
  const glyph = id => { A.select(null); return keyOfSvg($(`#pane .tr[data-id="${id}"] > span.tic > svg.eq`)); };
  const seq = [glyph(m)];
  sim.line.update(m, { params: { kind: 'step' } }); seq.push(glyph(m));
  sim.line.update(g, { params: { kind: 'worm' } }); seq.push(glyph(g));
  sim.line.update(g, { params: { kind: 'bevel' } }); seq.push(glyph(g));
  sim.line.update(pl, { params: { kind: 'modular' } }); seq.push(glyph(pl));
  sim.line.update(ipc, { params: { kind: 'rack' } }); seq.push(glyph(ipc));
  sim.app.undo(); seq.push(glyph(ipc)); sim.app.undo(); seq.push(glyph(pl)); sim.app.undo(); seq.push(glyph(g)); sim.app.undo(); seq.push(glyph(g)); sim.app.undo(); seq.push(glyph(m));
  ok(seq.join() === 'motorAc,motorStep,gbWorm,gbBev,plcMod,ipcRack,ipcBox,plc,gbWorm,gbPl,motorAc', 'tree icon follows kind changes (ac → step, pl → worm → bevel, compact → modular, box → rack) and Undo · ' + seq.join(' → '));
}

// ======== search
{
  const res = async q => { await search(q); return $$('#libList .ent[data-pre]').map(e => e.dataset.pre); };
  const has = (r, list) => list.every(id => r.includes(id));
  let r = await res('động cơ');
  ok(has(r, MOT.slice(0, 6)) && !r.some(id => MOT.slice(6).includes(id) || CTL.includes(id)), `'động cơ' finds the 6 motors, no gearbox / PLC / IPC · ${r.join(',')}`);
  r = await res('dong co buoc');
  ok(J(r) === J(['step17', 'step23', 'step34']), `'dong co buoc' (no accents) finds the 3 steppers only · ${r.join(',')}`);
  r = await res('hộp giảm tốc');
  ok(has(r, MOT.slice(6)) && !r.some(id => MOT.slice(0, 6).includes(id)), `'hộp giảm tốc' finds the 5 gearboxes · ${r.join(',')}`);
  r = await res('biến tần');
  ok(r.includes('acm22vfd') && !r.includes('acm075') && !r.includes('acm037f'), `'biến tần' finds the inverter motor, not the DOL ones · ${r.join(',')}`);
  r = await res('PLC');
  ok(has(r, CTL.slice(0, 4)) && !r.some(id => CTL.slice(4).includes(id) && !/plc/i.test(PR.find(p => p.id === id).tags)), `'PLC' finds the 4 PLCs · ${r.join(',')}`);
  r = await res('bộ điều khiển');
  ok(J(r) === J(CTL.slice(0, 4)), `'bộ điều khiển' finds the 4 PLCs · ${r.join(',')}`);
  const r2 = await res('bo dieu khien');
  ok(J(r2) === J(r), `'bo dieu khien' = 'bộ điều khiển'`);
  r = await res('máy tính công nghiệp');
  ok(J(r) === J(CTL.slice(4)), `'máy tính công nghiệp' finds the 6 IPCs · ${r.join(',')}`);
  r = await res('HMI');
  ok(has(r, ['hmi7', 'ipcPanel']) && !r.some(id => ['ipcBox', 'ipcRack', 'ipcDin', 'ipcVis'].includes(id)), `'HMI' finds the panel PCs · ${r.join(',')}`);
  r = await res('NEMA');
  ok(J(r) === J(['step17', 'step23', 'step34']), `'NEMA' finds the steppers · ${r.join(',')}`);
  r = await res('trục vít');
  ok(r.includes('gbWorm30') && !r.includes('gbPl10'), `'trục vít' finds the worm gearbox · ${r.join(',')}`);
  r = await res('Motors and Gearboxes');
  ok(J(r) === J(['servo400', 'servo750', 'servoGb', ...MOT]), `the group name finds its 14 presets · ${r.join(',')}`);
  r = await res('Industrial PCs');
  ok(J(r) === J(CTL.slice(4)), `'Industrial PCs' finds the 6 IPCs`);
  await search('');
}

// ======== GPU budget (as scripts/mech-budget.mjs) for every new preset and kind × size × option
{
  const stats = it => {
    const r = BUILD[it.type](it); let meshes = 0, tris = 0, nan = false;
    r.g.updateMatrixWorld(true);
    r.g.traverse(o => {
      if (!o.isMesh && !o.isLineSegments) return;
      const gm = o.geometry, pos = gm.attributes.position, n = o.isInstancedMesh ? o.count : 1;
      for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) { nan = true; break; }
      if (o.isInstancedMesh) for (const v of o.instanceMatrix.array) if (!Number.isFinite(v)) nan = true;
      if (!o.isMesh) return;
      meshes++; tris += n * (gm.index ? gm.index.count : pos.count) / 3;
    });
    const b = new THREE.Box3().setFromObject(r.g);
    if (![b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].every(Number.isFinite)) nan = true;
    return { meshes, tris: Math.round(tris), nan };
  };
  const V = [];
  for (const id of NEW) { const p = PR.find(x => x.id === id); V.push([id, p.type, p.params]); }
  for (const P of [0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5]) for (const poles of [2, 4, 6]) for (const mnt of ['B3', 'B5', 'B14']) V.push([`ac ${P}/${poles}/${mnt}`, 'motor', { kind: 'ac', P, poles, mnt }]);
  for (const st of ['17S', '17M', '17L', '23S', '23L', '34S', '34L']) for (const step of [1.8, 0.9]) V.push([`step ${st}/${step}`, 'motor', { kind: 'step', st, step }]);
  for (const F of [42, 60, 90, 115, 142]) for (const ratio of [3, 10, 50, 200]) V.push([`pl ${F}/${ratio}`, 'gearbox', { kind: 'pl', F, ratio }]);
  for (const a of [30, 40, 50, 63, 75, 90, 110]) V.push([`worm ${a}`, 'gearbox', { kind: 'worm', a }]);
  for (const kind of ['helical', 'bevel']) for (const sz of [1, 2, 3, 4, 5]) for (const ratio of [5, 20, 100]) V.push([`${kind} ${sz}/${ratio}`, 'gearbox', { kind, sz, ratio }]);
  for (const nDI of [0, 16]) for (const psu of [0, 1]) for (const kind of ['compact', 'modular']) V.push([`plc ${kind} ${nDI}/${psu}`, 'plc', { kind, nDI, nDQ: nDI, nAI: nDI, nAQ: nDI, nHS: 8, nCM: 8, psu }]);
  for (const cls of ['S', 'M', 'L']) for (const lan of [0, 1, 16]) V.push([`ipc box ${cls}/${lan}`, 'ipc', { kind: 'box', cls, lan, gpu: 1 }]);
  for (const scr of [7, 10.1, 12.1, 15.6, 18.5, 21.5]) V.push([`ipc panel ${scr}`, 'ipc', { kind: 'panel', scr }]);
  for (const U of [1, 2, 4]) V.push([`ipc rack ${U}`, 'ipc', { kind: 'rack', U, lan: 16 }]);
  V.push(['ipc din', 'ipc', { kind: 'din', lan: 16 }]);
  for (const F of [40, 60, 80, 130]) for (const gb of ['none', 'pl']) V.push([`servo ${F}/${gb}`, 'servo', { F, gb }]);
  const over = [];
  for (const [name, type, p] of V) { const s = stats(newItem(type, { p })); if (s.nan || s.meshes > 16 || s.tris > 2200) over.push(`${name}: ${s.meshes} meshes ${s.tris} tris${s.nan ? ' NaN' : ''}`); }
  ok(!over.length, `GPU budget: ${V.length} new presets and kind × size × option variants (motors, gearboxes, PLC up to 16 modules each, IPCs, servos) ≤ 16 meshes, ≤ 2200 triangles, no NaN · ` + over.slice(0, 6).join(' | '));
  // the PLC draws at most 40 modules: 4 × 16 + 8 + 8 modules still within budget, and the station is as long as the spec says
  const big = newItem('plc', { p: { nDI: 16, nDQ: 16, nAI: 16, nAQ: 16, nHS: 8, nCM: 8, psu: 1 } }), r = BUILD.plc(big); const bx = new THREE.Box3().setFromObject(r.g);
  ok(Number.isFinite(bx.max.x) && bx.max.x - bx.min.x <= (1.5 * 45 + 110 + 40 * 45 + 40) + 1, `a PLC with 80 modules draws at most 40 (${(bx.max.x - bx.min.x).toFixed(0)} mm long with its rail)`);
  const one = newItem('plc', { p: { kind: 'modular', cw: 35, mw: 35, nDI: 2, nDQ: 1, nAI: 1, nAQ: 1, psu: 1 } }), r1 = BUILD.plc(one), b1 = new THREE.Box3().setFromObject(r1.g);
  const Ls = 1.5 * 35 + 35 + 5 * 35;
  ok(Math.abs((b1.max.x - b1.min.x) - (Ls + 40)) < 1 && Math.abs(b1.min.z) < 1e-6, `plcM-like station: rail Ls + 40 = ${Ls + 40} mm long (${(b1.max.x - b1.min.x).toFixed(1)}), standing on z 0`);
}
P.end();
