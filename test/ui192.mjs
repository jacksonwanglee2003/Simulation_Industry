// Agent C (tester), round 8: the Properties panel of each sensor kind and the library search of the sensor presets.
// - For each of the 14 kinds: the Sensor group shows exactly that kind's fields (spec §2.1, an independent table), the
//   Output group out / ton / toff / io (an encoder io only), the sensing rows of its kind, and the options of a select
//   only those for its kind (Barrel size, Beam direction).
// - The live line during a run: the photo eye as before (Beam ON (blocked) · Count n), an inductive sensor, a laser's
//   distance, a curtain's highest beam, an encoder's position and pulses, a reed switch at B, an NC photo eye.
// - Choosing Sensor type in Properties: the model is rebuilt, the other values kept, Undo / Redo bring each back.
// - Library: every sensor preset is found by an English and a Vietnamese tag (with and without accents), and the
//   typical searches of the spec's tags list find the right presets.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const J = x => JSON.stringify(x);
const choose = async (k, v) => { const s = $(`#pane select[data-k="${k}"]`); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20); };
const select = async id => { S.tab = 'prop'; sim.app.select(id); await P.sleep(20); };
const group = title => { const s = $$('#pane .sec').find(x => x.querySelector('h4') && x.querySelector('h4').textContent === title); return s ? [...s.querySelectorAll('[data-k^="p."]')].map(e => e.dataset.k.slice(2)) : null; };
const calc = title => { const s = $$('#pane .sec').find(x => x.querySelector('h4') && x.querySelector('h4').textContent === title); return s ? Object.fromEntries([...s.querySelectorAll('.calc > div')].map(r => [r.children[0].textContent, r.children[1].textContent])) : {}; };
const opts = k => { const s = $(`#pane select[data-k="p.${k}"]`); return s ? [...s.options].map(o => o.value) : null; };

const ALL = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'encoder', 'cylsw', 'limit'];
const ONE = ['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser', 'limit'], GEO = ALL.filter(k => !['encoder', 'cylsw'].includes(k));
const ORDER = ['kind', 'L', 'gap', 'off', 'dir', 'h', 'Sn', 'M', 'face', 'rMin', 'rMax', 'sp', 'Hc', 'pitch', 'ppr', 'wheel', 'outEvery', 'at', 'tol', 'tcol', 'ctol', 'show'];
const FOR = { kind: ALL, L: ['retro', 'thru', 'fiber', 'curtain'], gap: ['fork'], off: ONE, dir: GEO, h: GEO, Sn: ['diffuse', 'color'], M: ['ind', 'cap', 'ultra'], face: ['ind', 'cap'],
  rMin: ['ultra', 'laser'], rMax: ['ultra', 'laser'], sp: ['ultra', 'laser'], Hc: ['curtain'], pitch: ['curtain'], ppr: ['encoder'], wheel: ['encoder'], outEvery: ['encoder'],
  at: ['cylsw'], tol: ['cylsw'], tcol: ['color'], ctol: ['color'], show: GEO };
// the sensing rows each kind shows (labels)
const ROWS = { retro: ['Beam'], thru: ['Beam'], fiber: ['Beam'], fork: ['Slot'], diffuse: ['Sensing distance Sn'], color: ['Sensing distance Sn'],
  ind: ['Sensing distance Sn', 'Assured distance Sa', 'On aluminium'], cap: ['Sensing distance Sn', 'Assured distance Sa', 'Reach by material'],
  ultra: ['Measuring range', 'Resolution'], laser: ['Measuring range', 'Resolution'], curtain: ['Beam', 'Beams', 'Resolution'], encoder: ['Per pulse', 'Conveyor'], cylsw: ['Cylinder'], limit: ['Contact zone'] };

sim.app.new({ title: 'props' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });

// ======== per kind: fields, Output group, sensing rows, kind-only options
{
  const s = sim.line.add({ type: 'sensor', on: conv.id, pos: [-1000, 0, 0] });
  const bad = [], rowsBad = [], optBad = [];
  for (const k of ALL) {
    sim.line.update(s.id, { params: { kind: k } }); await select(s.id);
    const want = ORDER.filter(x => FOR[x].includes(k)), got = group('Sensor'), out = group('Output');
    const wantOut = k === 'encoder' ? ['io'] : ['out', 'ton', 'toff', 'io'];
    if (J(got) !== J(want)) bad.push(`${k} Sensor: ${J(got)} (want ${J(want)})`);
    if (J(out) !== J(wantOut)) bad.push(`${k} Output: ${J(out)}`);
    if ($$('#pane .sec h4').some(h => h.textContent === 'Inspection')) bad.push(`${k}: an Inspection group`);
    const rows = Object.keys(calc('Sensor'));
    if (J(rows) !== J(ROWS[k])) rowsBad.push(`${k}: ${J(rows)}`);
    if (['ind', 'cap', 'ultra'].includes(k)) { const m = opts('M'), wm = { ind: ['8', '12', '18', '30'], cap: ['12', '18', '30'], ultra: ['18', '30'] }[k]; if (J(m) !== J(wm)) optBad.push(`${k} M ${J(m)}`); }
    if (GEO.includes(k)) { const dd = opts('dir'), wd = ['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser'].includes(k) ? ['y', 'x', 'z'] : ['y', 'x']; if (J(dd) !== J(wd)) optBad.push(`${k} dir ${J(dd)}`); }
    if (opts('kind').length !== 14) optBad.push(`${k}: kind has ${opts('kind').length} options`);
  }
  ok(!bad.length, 'Properties: for each of the 14 kinds the Sensor group shows exactly its fields (spec order), the Output group out, On-delay, Off-delay, Output type (an encoder only Output type) · ' + bad.join(' | '));
  ok(!rowsBad.length, 'Properties: the sensing rows of each kind (Beam / Slot, Sn, Sa, on aluminium, reach by material, range, resolution, beams, per pulse, host, contact) · ' + rowsBad.join(' | '));
  ok(!optBad.length, 'Properties: Barrel size offers M8 only to inductive, M12 to inductive and capacitive; Beam direction Down only to the kinds that look down · ' + optBad.join(' | '));
  sim.line.remove(s.id);
}
// ======== the sensing rows' values for the presets
{
  const vals = {};
  for (const id of ['ind18', 'ind30', 'cap30', 'ultra30', 'laserTri', 'laserTof', 'curtainSafe', 'encoder', 'fork50']) {
    const it = sim.line.add({ preset: id, on: conv.id, pos: [600, 0, 0] }); await select(it.id); vals[id] = calc('Sensor'); sim.line.remove(it.id);
  }
  const v = vals;
  ok(v.ind18['Sensing distance Sn'] === '8 mm (steel)' && v.ind18['Assured distance Sa'] === '6.48 mm' && v.ind18['On aluminium'] === '3.2 mm' && v.ind30['Sensing distance Sn'] === '10 mm (steel)', `inductive rows: M18 non-flush Sn 8 (steel), Sa 6.48, aluminium 3.2; M30 flush 10 · ${J(v.ind18)}`);
  ok(/card 7\.5/.test(v.cap30['Reach by material']) && /glass 15/.test(v.cap30['Reach by material']) && /metal 25/.test(v.cap30['Reach by material']), 'capacitive M30 non-flush: card 7.5, glass 15, metal 25 mm · ' + v.cap30['Reach by material']);
  ok(v.ultra30['Measuring range'] === '65–350 mm' && v.ultra30.Resolution === '1 mm' && v.laserTri.Resolution === '0.01 mm' && v.laserTof.Resolution === '1 mm' && v.laserTof['Measuring range'] === '50–5,000 mm' || v.laserTof['Measuring range'] === '50–5000 mm', `distance rows: ranges and resolutions · ${J([v.ultra30, v.laserTri.Resolution, v.laserTof])}`);
  ok(v.curtainSafe.Beams === '61' && v.curtainSafe.Resolution === '14 mm' && v.encoder['Per pulse'] === '0.2 mm' && v.encoder.Conveyor === sim.line.get(conv.id).name && v.fork50.Slot === '50 mm', `curtain 61 beams, 14 mm; encoder 0.2 mm per pulse on ${v.encoder.Conveyor}; fork slot 50 mm`);
  const sw = sim.line.add({ preset: 'reed', pos: [0, 2000, 0] }); await select(sw.id);
  ok(/^none: mount it on a cylinder/.test(calc('Sensor').Cylinder), 'a reed switch on the floor: Cylinder "none: mount it on a cylinder (Moves with)"');
  sim.line.remove(sw.id);
}

// ======== the live line during a run
{
  sim.app.new({ title: 'live' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 1, v: 150, feed: 0 } });
  const box = sim.line.add({ preset: 'box', on: c.id, pos: [0, 0, 0], params: { mat: 'steel' } });
  const ids = {
    eye: sim.line.add({ preset: 'eye', on: c.id, pos: [30, 0, 0] }).id,
    nc: sim.line.add({ preset: 'eye', on: c.id, pos: [-30, 0, 0], params: { out: 'nc' } }).id,
    ind: sim.line.add({ preset: 'ind18', on: c.id, pos: [10, 0, 0] }).id,
    laser: sim.line.add({ preset: 'laserTri', on: c.id, pos: [0, 0, 0] }).id,
    curtain: sim.line.add({ preset: 'curtain', on: c.id, pos: [-20, 0, 0] }).id,
    encoder: sim.line.add({ preset: 'encoder', on: c.id }).id,
  };
  const cy = sim.line.add({ preset: 'cyl', pos: [0, 1500, 300] }); ids.reed = sim.line.add({ preset: 'reed', on: cy.id }).id;
  sim.run.step(1); // 0.1 s: the box (at 15 mm) is under all of them
  const live = async id => { await select(id); return $('#live').textContent.replace(/^World position:[^·]*·[^·]*·[^·]*· /, ''); };
  const L = {}; for (const [n, id] of Object.entries(ids)) L[n] = await live(id);
  ok(L.eye === 'Beam ON (blocked) · Count 1', 'live: the photo eye as before · ' + L.eye);
  ok(L.nc === 'Detecting · Output OFF · Count 1', 'live: an NC photo eye: Detecting · Output OFF · Count 1 · ' + L.nc);
  ok(L.ind === 'Detecting · Output ON · Count 1', 'live: the inductive sensor · ' + L.ind);
  ok(L.laser === 'Distance 220 mm · Output ON · Count 1', 'live: the laser\'s distance · ' + L.laser);
  ok(L.curtain === 'Blocked: highest beam 75 mm (8 beams) · Output ON · Count 1', 'live: the curtain\'s highest beam · ' + L.curtain);
  ok(/^Position 15(\.0)? mm · 75 pulses · Output OFF · Output pulses 0$/.test(L.encoder), 'live: the encoder\'s position and pulses · ' + L.encoder);
  ok(/^(Not at B|At B) · Output (ON|OFF) · Count \d+$/.test(L.reed), 'live: the reed switch · ' + L.reed);
  sim.run.step(299);
  ok(/^At B · Output ON · Count \d+$|^Not at B · Output OFF · Count \d+$/.test(await live(ids.reed)), 'live: the reed switch\'s output follows At B');
  ok(/^Position 4,500(\.0)? mm · 22500 pulses · Output (ON|OFF) · Output pulses 45$/.test(await live(ids.encoder)), 'live: after 30 s at 150 mm/s the encoder: 4500 mm, 22500 pulses, 45 output pulses · ' + await live(ids.encoder));
  sim.run.reset();
}

// ======== Sensor type chosen in Properties: rebuilt, values kept, Undo / Redo
{
  sim.app.new({ title: 'kind' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const e = sim.line.add({ preset: 'eye', on: c.id, pos: [0, 0, 0], params: { L: 520, h: 66, ton: 0.2, out: 'nc' } });
  await select(e.id);
  const r0 = A.world.rt.get(e.id);
  await choose('p.kind', 'laser');
  const g = sim.line.get(e.id).params, r1 = A.world.rt.get(e.id);
  ok(g.kind === 'laser' && g.L === 520 && g.h === 66 && g.ton === 0.2 && g.out === 'nc' && r1 !== r0 && r1.mov.spot && J(group('Sensor')) === J(['kind', 'off', 'dir', 'h', 'rMin', 'rMax', 'sp', 'show']), 'Properties Sensor type → Laser: a new model with its spot, L, h, On-delay and NC kept, the laser\'s fields shown');
  sim.app.undo(); await P.sleep(20);
  const r2 = A.world.rt.get(e.id);
  ok(sim.line.get(e.id).params.kind === 'retro' && !r2.mov.spot && r2.mov.beam && $(`#pane select[data-k="p.kind"]`) && $(`#pane select[data-k="p.kind"]`).value === 'retro' && J(group('Sensor')) === J(['kind', 'L', 'dir', 'h', 'show']), 'Undo: the photo eye, its model and its fields in Properties');
  sim.app.redo(); await P.sleep(20);
  ok(sim.line.get(e.id).params.kind === 'laser' && A.world.rt.get(e.id).mov.spot && $(`#pane select[data-k="p.kind"]`).value === 'laser', 'Redo: the laser again');
  await choose('p.kind', 'curtain');
  ok(sim.line.get(e.id).params.kind === 'curtain' && A.world.rt.get(e.id).mov.beam.isLineSegments && J(group('Sensor')) === J(['kind', 'L', 'dir', 'h', 'Hc', 'pitch', 'show']), 'Sensor type → Light curtain: beams in one LineSegments, its fields');
}

// ======== Library search: an English and a Vietnamese tag for each preset
{
  const search = async q => { $('#q').value = q; $('#q').dispatchEvent(new w.Event('input', { bubbles: true })); await P.sleep(20); return $$('#libList .ent[data-pre]').map(e => e.dataset.pre); };
  const strip = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const SENS = sim.line.presets().filter(p => p.type === 'sensor'), bad = [];
  for (const p of SENS) {
    const tags = String(p.tags || '').split(/,\s*/).filter(Boolean), en = tags.find(t => t === strip(t)), vi = tags.find(t => t !== strip(t));
    if (!en || !vi) { bad.push(`${p.id}: tags ${p.tags}`); continue; }
    for (const q of [en, vi, strip(vi), p.name]) if (!(await search(q)).includes(p.id)) bad.push(`${p.id} by "${q}"`);
  }
  ok(!bad.length, `every sensor preset is found by its name, an English tag and a Vietnamese tag, with and without accents · ${bad.join(' | ')}`);
  const cases = [['mắt thần', ['eye', 'eyeThru']], ['cảm biến tiệm cận', ['ind12', 'ind18', 'ind30']], ['tiem can dien dung', ['cap30']], ['siêu âm', ['ultra18', 'ultra30']], ['màn sáng', ['curtain', 'curtainSafe']],
    ['công tắc hành trình', ['limit']], ['bo ma hoa', ['encoder']], ['cảm biến từ', ['reed', 'reedMR']], ['sợi quang', ['fiber']], ['chữ U', ['fork50']], ['cảm biến màu', ['colorS']], ['đo chiều cao', ['ultra30', 'laserTri']],
    ['proximity', ['ind12', 'ind18', 'ind30', 'cap30']], ['light curtain', ['curtain', 'curtainSafe']], ['reed', ['reed']], ['time of flight', ['laserTof']]];
  const miss = [];
  for (const [q, want] of cases) { const got = await search(q); if (!want.every(x => got.includes(x))) miss.push(`"${q}" → ${got.join(',')}`); }
  ok(!miss.length, 'typical searches (mắt thần, tiệm cận, siêu âm, màn sáng, công tắc hành trình, bộ mã hóa, cảm biến từ, proximity, light curtain...) find the right presets · ' + miss.join(' | '));
  const got = await search('cảm biến');
  ok(SENS.filter(p => p.id !== 'eye').length <= got.filter(x => SENS.some(p => p.id === x)).length + 3, `"cảm biến" lists most sensor presets (${got.filter(x => SENS.some(p => p.id === x)).length} of ${SENS.length})`);
  await search('');
}
P.end();
