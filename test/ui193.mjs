// Agent C (tester), round 8 verify: the fixes of de8de39 through window.sim and the Properties panel, and what they
// could break.
// - R8-1: a change of Sensor type through sim.line.update and through Properties, from every sensor setting that is for
//   some kinds only (Down, M8, M12) to each of the 14 kinds: no option left for another kind, the toast, one Undo step
//   back to the exact params, Redo, and a save / open round trip with defaulted []; browsing kinds and coming back.
// - Edits are refused in a run (sim.line.update, attach, Undo; Properties fields disabled), so a sensor is never moved,
//   re-parented or re-set while it runs: its cached segments are only made again after Reset.
// - R8-2: a colour sensor's reading and output in either document order through sim.run.sensor / equipment.
// - R8-3: equipment().sensors[].product of NC sensors with delays, at every step of a pass, equals sim.run.sensor's;
//   photoEyes keeps the old field.
// - R8-4: encoder output pulses through sim.run.advance at several speeds, with a Line Logic stop / start, and Reset.
// - R8-5: a laser and an ultrasonic sensor looking down at a product in the blind zone: value null in run.sensor,
//   equipment, the events and the CSV; the Properties live line shows no 'null'.
// - A dense old photo-eye line (along X, turned 45°, a can and a turned box in the beam at once, NG) runs exactly as
//   the build of 4727937 (measured with that build).
// - R8-6 / F4 / F6: line.types, line.get, run.sensor, run.equipment text; Help's light curtain bullet.
import { simPage } from './lib/sim-page.mjs';
import crypto from 'crypto';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return 'none'; } catch (e) { return `${e.code} ${e.message}`; } };
const toasts = []; new w.MutationObserver(() => { const t = d.getElementById('toast'); if (t && t.textContent) toasts.push(t.textContent); }).observe(d.getElementById('toast'), { childList: true, characterData: true, subtree: true });
const ALL = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'encoder', 'cylsw', 'limit'];
const TS = sim.line.types().find(t => t.type === 'sensor');
// the options of params that are for other kinds than params.kind (from types(), not from the catalog)
// (R8-8: only the fields the kind uses; a field it does not use keeps its value, not in effect)
const uses = (key, k) => { const f = TS.params.find(x => x.key === key); return !f.kinds || f.kinds.includes(k); };
const stray = p => TS.params.filter(f => f.options && (!f.kinds || f.kinds.includes(p.kind))).flatMap(f => { const o = f.options.find(x => x.value === p[f.key]); return o && o.kinds && !o.kinds.includes(p.kind) ? [`${f.key} ${p[f.key]}`] : []; });
const params = id => sim.line.get(id).params;
const reopen = async () => { const doc = JSON.parse(J(sim.app.getDocument())); const r = await sim.app.loadDocument(doc); return r; };

// ======== a dense old photo-eye line runs as before round 8
{
  const doc = { app: 'vsim3d', v: 2, title: 'old dense', mates: [], logic: [{ id: 'r1', name: 'stop', on: true, when: { type: 'sensor', id: 'e2', edge: 'on' }, delay: 0, then: [{ do: 'wait', s: 0.2 }] }],
    items: [
      { id: 'c', type: 'conveyor', name: 'Conv', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 2400, W: 300, v: 400, feed: 0.45, ngEvery: 4, end: 'remove' } },
      { id: 'e1', type: 'sensor', name: 'E1', pos: [-200, 0, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: { L: 400, dir: 'x', h: 40 } },
      { id: 'e2', type: 'sensor', name: 'E2', pos: [300, 30, 0], rot: [0, 0, 45], parent: { id: 'c', mount: 'belt' }, p: { L: 500, h: 20, dir: 'y' } },
      { id: 'e3', type: 'sensor', name: 'E3', pos: [800, 0, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: { L: 60, h: 90, dir: 'y' } },
      { id: 'p1', type: 'product', name: 'P1', pos: [-300, -70, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: { shape: 'cyl', L: 90, H: 100 } },
      { id: 'p2', type: 'product', name: 'P2', pos: [-320, 70, 0], rot: [0, 0, 20], parent: { id: 'c', mount: 'belt' }, p: { L: 60, W: 60, H: 50 } }] };
  const r = await sim.app.loadDocument(doc);
  sim.run.advance(40);
  const csv = sim.run.exportCsv().text, st = sim.run.stats();
  const got = { def: r.defaulted.length, rows: csv.split('\n').length, sha: crypto.createHash('sha1').update(csv).digest('hex').slice(0, 12), fed: st.fed, eyes: st.photoEyes.map(e => `${e.id}:${e.count}:${e.cycle}`).join(' '), eq: J(sim.run.equipment().photoEyes) };
  // measured with the build of 4727937
  const BASE = { def: 0, rows: 88, sha: '1bb5381eba8b', fed: 89, eyes: 'e1:1:null e2:2:1.933 e3:1:null', eq: '[{"id":"e1","name":"E1","on":true,"count":1,"product":"c-p1"},{"id":"e2","name":"E2","on":true,"count":2,"product":"c-p1"},{"id":"e3","name":"E3","on":false,"count":1,"product":null}]' };
  ok(J(got) === J(BASE), 'a dense old photo-eye line (along X, turned 45°, a can and a turned box in the beam together, NG) runs 40 s with the same CSV, counts and equipment rows as the build of 4727937 · ' + J(got));
  sim.run.reset();
}

sim.app.new({ title: 'kinds' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });

// ======== edits are refused in a run: no sensor is changed, moved or re-parented while it runs
{
  const s = sim.line.add({ type: 'sensor', on: conv.id, pos: [-300, 0, 0] });
  sim.run.advance(0.5);
  const r = [await E(() => sim.line.update(s.id, { params: { h: 100 } })), await E(() => sim.line.update(s.id, { pos: [0, 0, 0] })), await E(() => sim.line.attach(s.id, { to: conv.id })), await E(() => sim.line.detach(s.id)), await E(() => sim.app.undo())];
  S.tab = 'prop'; sim.app.select(s.id); await P.sleep(20);
  const sel = d.querySelector('#pane select[data-k="p.kind"]');
  ok(r.every(x => /^RUNNING/.test(x)) && sel && sel.disabled, 'in a run (paused at 0.5 s) sim.line.update (params, pos), attach, detach and Undo are RUNNING, and Properties\' Sensor type is disabled · ' + r.map(x => x.slice(0, 7)).join(','));
  sim.run.reset(); sim.line.remove(s.id);
}

// ======== R8-1 through sim.line.update: every setting for some kinds only → each kind
const FROM = [
  ['diffuse Down', { kind: 'diffuse', dir: 'z', h: 200 }],
  ['ind M8 Down', { kind: 'ind', M: 8, dir: 'z', h: 100 }],
  ['ind M12', { kind: 'ind', M: 12 }],
  ['cap M12 Down', { kind: 'cap', M: 12, dir: 'z', h: 100 }],
  ['ultra M30 Down', { kind: 'ultra', M: 30, dir: 'z', h: 300 }],
  ['laser Down', { kind: 'laser', dir: 'z', h: 300 }],
  ['color Down', { kind: 'color', dir: 'z', h: 100 }],
];
{
  const bad = [], undoBad = [], openBad = [];
  for (const [name, p0] of FROM) for (const k of ALL) {
    if (k === p0.kind) continue;
    const s = sim.line.add({ type: 'sensor', on: conv.id, pos: [-1000, 0, 0], params: p0 });
    const before = J(params(s.id));
    const e = await E(() => sim.line.update(s.id, { params: { kind: k } }));
    const after = params(s.id);
    if (e !== 'none' || after.kind !== k || stray(after).length) bad.push(`${name} → ${k}: ${e} ${stray(after)}`);
    // the mapping: Down → Across, M8 → M12 (ind / cap) → M18, in the fields the new kind uses; a field it does not use
    // (dir for an encoder or a cylinder switch, M for all but ind / cap / ultra) keeps its value (R8-8)
    const wantDir = !uses('dir', k) ? p0.dir || 'y' : p0.dir === 'z' && !['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser'].includes(k) ? 'y' : p0.dir || 'y';
    const wantM = !uses('M', k) ? p0.M || 18 : p0.M === 8 ? (k === 'ind' ? 8 : k === 'cap' ? 12 : 18) : p0.M === 12 ? (['ind', 'cap'].includes(k) ? 12 : 18) : p0.M || 18;
    if (after.dir !== wantDir || after.M !== wantM) bad.push(`${name} → ${k}: dir ${after.dir} (want ${wantDir}), M ${after.M} (want ${wantM})`);
    sim.app.undo(); if (J(params(s.id)) !== before) undoBad.push(`${name} → ${k}: Undo gives ${J(params(s.id))}`);
    sim.app.redo(); if (J(params(s.id)) !== J(after)) undoBad.push(`${name} → ${k}: Redo gives ${J(params(s.id))}`);
    sim.line.remove(s.id);
  }
  ok(!bad.length, `sim.line.update kind: from ${FROM.length} settings that are for some kinds only to every other kind, no option for another kind is left in a field it uses, Down becomes Across, M8 → M12 → M18 (a field it does not use keeps its value) · ` + bad.slice(0, 6).join(' | '));
  ok(!undoBad.length, 'a kind change through sim.line.update is one Undo step that brings back every parameter exactly; Redo the changed ones · ' + undoBad.slice(0, 6).join(' | '));
  // all of them in one document: it opens with nothing repaired and every parameter the same
  sim.app.new({ title: 'kinds 2' }); const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 6000, run: 0, feed: 0 } });
  const ids = [];
  let i = 0;
  for (const [, p0] of FROM) for (const k of ALL) { const s = sim.line.add({ type: 'sensor', on: cv.id, pos: [-2900 + (i++ % 60) * 95, (i % 3) * 80 - 80, 0], params: p0 }); sim.line.update(s.id, { params: { kind: k } }); ids.push(s.id); }
  const snap = J(ids.map(id => params(id))), r = await reopen();
  if (r.defaulted.length || J(ids.map(id => params(id))) !== snap) openBad.push(`defaulted ${J(r.defaulted.slice(0, 4))}`);
  ok(!openBad.length, `a document with ${ids.length} sensors whose kind was changed through sim.line.update opens with defaulted [] and every parameter as saved · ` + openBad.join(' | '));
}

// ======== R8-1 through Properties
sim.app.new({ title: 'props' });
const cv2 = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
const choose = async v => { const s = d.querySelector('#pane select[data-k="p.kind"]'); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20); };
{
  const bad = [], tb = [], ub = [];
  for (const [name, p0] of FROM) for (const k of ['retro', 'cap', 'ultra', 'curtain', 'encoder', 'limit', 'ind']) {
    if (k === p0.kind) continue;
    const s = sim.line.add({ type: 'sensor', on: cv2.id, pos: [-1000, 0, 0], params: p0 });
    S.tab = 'prop'; sim.app.select(s.id); await P.sleep(20);
    const before = J(params(s.id)), t0 = toasts.length;
    await choose(k);
    const after = params(s.id), changed = Object.keys(after).filter(x => x !== 'kind' && after[x] !== JSON.parse(before)[x]);
    if (after.kind !== k || stray(after).length) bad.push(`${name} → ${k}: ${after.kind} ${stray(after)}`);
    // the toast names each field it set (Beam direction, Barrel size)
    const said = toasts.slice(t0).join(' ');
    const lab = { dir: 'Beam direction', M: 'Barrel size' };
    if (changed.some(x => !said.includes(lab[x] || x)) || (!changed.length && /^Set /.test(said))) tb.push(`${name} → ${k}: changed ${changed}, toast "${said.slice(0, 120)}"`);
    sim.app.undo(); if (J(params(s.id)) !== before) ub.push(`${name} → ${k}: Undo ${J(params(s.id))}`);
    sim.app.redo(); if (J(params(s.id)) !== J(after)) ub.push(`${name} → ${k}: Redo`);
    // the panel after the change shows the value in effect
    sim.app.select(s.id); await P.sleep(20);
    const dsel = d.querySelector('#pane select[data-k="p.dir"]'), msel = d.querySelector('#pane select[data-k="p.M"]');
    if ((dsel && dsel.value !== String(after.dir)) || (msel && msel.value !== String(after.M))) bad.push(`${name} → ${k}: panel shows dir ${dsel && dsel.value}, M ${msel && msel.value}`);
    sim.line.remove(s.id);
  }
  ok(!bad.length, 'Properties Sensor type: from each setting for some kinds only, the new kind has no option for another kind in a field it uses, and the panel shows the values in effect · ' + bad.slice(0, 6).join(' | '));
  ok(!tb.length, 'Properties Sensor type: the toast names every field it set, and there is none when nothing was set · ' + tb.slice(0, 4).join(' | '));
  ok(!ub.length, 'Properties Sensor type: one Undo step back to the exact parameters, Redo again · ' + ub.slice(0, 4).join(' | '));
  // every kind made through Properties from a Down M8 inductive sensor, saved and opened
  const ids = [];
  for (const k of ALL) { const s = sim.line.add({ type: 'sensor', on: cv2.id, pos: [-1400 + ids.length * 200, 0, 0], params: { kind: 'ind', M: 8, dir: 'z', h: 100 } }); S.tab = 'prop'; sim.app.select(s.id); await P.sleep(20); if (k !== 'ind') await choose(k); ids.push(s.id); }
  const snap = J(ids.map(id => params(id))), r = await reopen();
  ok(!r.defaulted.length && J(ids.map(id => params(id))) === snap, 'the 14 kinds made in Properties from a Down M8 inductive sensor: the saved file opens with defaulted [] and every parameter as saved · ' + J(r.defaulted.slice(0, 4)));
}

// ======== browsing kinds and coming back keeps the settings of the first kind
{
  sim.app.new({ title: 'browse' }); const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const s = sim.line.add({ type: 'sensor', on: c.id, pos: [-300, 0, 0], params: { kind: 'ind', M: 8, dir: 'z', h: 100 } });
  S.tab = 'prop'; sim.app.select(s.id); await P.sleep(20);
  for (const k of ['encoder', 'cylsw', 'ind']) await choose(k);
  const g = params(s.id);
  ok(g.M === 8 && g.dir === 'z', `an M8 inductive sensor looking down, browsed in Properties through encoder and cylinder switch (which show neither Barrel size nor Beam direction) and back, is still M8 looking down (M ${g.M}, dir ${g.dir})`);
  for (const k of ['retro', 'ind']) await choose(k);
  const g2 = params(s.id);
  ok(g2.M === 8 && g2.dir === 'y', `the same sensor through retro-reflective (Beam direction Across: Down is not for it; no Barrel size) and back: M8 kept, Across (M ${g2.M}, dir ${g2.dir})`);
  const s2 = sim.line.add({ type: 'sensor', on: c.id, pos: [300, 0, 0], params: { kind: 'diffuse', dir: 'z', h: 200 } });
  sim.line.update(s2.id, { params: { kind: 'encoder' } }); sim.line.update(s2.id, { params: { kind: 'diffuse' } });
  ok(params(s2.id).dir === 'z', `a diffuse sensor looking down made an encoder (no Beam direction) and back through sim.line.update looks down again (dir ${params(s2.id).dir})`);
}

// ======== the same patch, two answers
{
  sim.app.new({ title: 'patch' }); const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const a = sim.line.add({ type: 'sensor', on: c.id, pos: [-300, 0, 0], params: { kind: 'diffuse', dir: 'z', h: 200 } });
  const b = sim.line.add({ type: 'sensor', on: c.id, pos: [300, 0, 0], params: { kind: 'diffuse', dir: 'y' } });
  const ea = await E(() => sim.line.update(a.id, { params: { kind: 'retro', dir: 'z' } })), eb = await E(() => sim.line.update(b.id, { params: { kind: 'retro', dir: 'z' } }));
  ok(ea.split(' ')[0] === eb.split(' ')[0], `sim.line.update({ kind: 'retro', dir: 'z' }) answers the same for a diffuse sensor looking down and one looking across (${ea.slice(0, 40)} / ${eb.slice(0, 40)}): a value the patch asks for explicitly is not dropped silently`);
  const m = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], params: { kind: 'ind', M: 8 } }), m2 = sim.line.add({ type: 'sensor', on: c.id, pos: [600, 0, 0], params: { kind: 'ind', M: 30 } });
  const em = await E(() => sim.line.update(m.id, { params: { kind: 'cap', M: 8 } })), em2 = await E(() => sim.line.update(m2.id, { params: { kind: 'cap', M: 8 } }));
  ok(em.split(' ')[0] === em2.split(' ')[0], `sim.line.update({ kind: 'cap', M: 8 }) answers the same for an M8 and an M30 inductive sensor (${em.slice(0, 40)} / ${em2.slice(0, 40)}; M8 is not made capacitive)`);
  // the round trip that ordering is for: get → update with the kind unchanged keeps everything
  const g = sim.line.get(a.id).params; ok(await E(() => sim.line.update(a.id, { params: g })) === 'none' && J(params(a.id)) === J(g), 'get → update of a sensor\'s params (kind unchanged) is accepted and changes nothing');
}

// ======== R8-2 colour sensor, R8-3 NC products, R8-5 blind zone, R8-4 encoder: through the API
sim.app.new({ title: 'run' });
const c3 = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0, v: 150 } });
{
  // colour: a blue product near the lens, a taught brown one behind it, in both document orders
  const read = [];
  for (const order of [['blue', 'brown'], ['brown', 'blue']]) {
    sim.run.reset();
    const ids = order.map(n => sim.line.add({ type: 'product', on: c3.id, pos: [0, n === 'blue' ? -100 : 40, 0], params: { L: 40, W: 40 }, color: n === 'blue' ? '#2050ff' : '#b98b5e' }).id);
    const s = sim.line.add({ type: 'sensor', on: c3.id, pos: [0, 0, 0], params: { kind: 'color', Sn: 300, off: 200, tcol: '#b98b5e', ctol: 15 } });
    sim.run.advance(0.2);
    const r = sim.run.sensor(s.id), e = sim.run.equipment().sensors.find(x => x.id === s.id);
    read.push(J([r.on, r.value, r.product === null, e.value, e.product]));
    sim.run.reset(); for (const id of [...ids, s.id]) sim.line.remove(id);
  }
  ok(read[0] === read[1] && read[0] === J([false, '#2050ff', true, '#2050ff', null]), 'a colour sensor with a blue product in front of a taught brown one: OFF, value #2050ff, no product, in either document order (run.sensor and equipment) · ' + read.join(' / '));
}
{
  // NC sensors with delays: equipment().sensors[].product = run.sensor().product at every 0.1 s step of a pass;
  // photoEyes keeps its old field (the product while the output is ON)
  const pr = sim.line.add({ type: 'product', on: c3.id, pos: [-600, 0, 0], params: { L: 30 } });
  sim.line.update(c3.id, { params: { run: 1 } });
  const ss = [[{ out: 'nc' }, 'eye'], [{ out: 'nc', ton: 0.3, toff: 0.1 }, 'eye d'], [{ kind: 'diffuse', out: 'nc', toff: 0.05, Sn: 200, off: 150 }, 'diffuse'], [{ kind: 'ind', M: 30, face: 'nonflush', off: 60, out: 'nc', ton: 0.2 }, 'ind']]
    .map(([p], i) => sim.line.add({ type: 'sensor', on: c3.id, pos: [-300, 0, 0], params: p, name: 'S' + i }));
  sim.line.update(pr.id, { params: { mat: 'steel' } });
  const bad = [], pe = []; let seen = 0;
  for (let k = 0; k < 40; k++) {
    sim.run.step(1);
    const eq = sim.run.equipment();
    for (const s of ss) {
      const r = sim.run.sensor(s.id), e = eq.sensors.find(x => x.id === s.id);
      if (e.product !== r.product || e.on !== r.on) bad.push(`${k} ${s.name}: ${e.product}/${r.product}`);
      if (r.product) seen++;
      const st = A.world.sens.get(s.id), ph = eq.photoEyes.find(x => x.id === s.id);
      if (ph && ph.product !== (st && st.on ? st.product : null)) pe.push(`${k} ${s.name}`);
    }
  }
  ok(!bad.length && seen > 4, `NC sensors (eye, eye with on / off delays, diffuse, inductive): equipment().sensors[].product and on equal sim.run.sensor's at each of 40 steps of a pass (${seen} readings with a product) · ` + bad.slice(0, 4).join(' | '));
  ok(!pe.length, 'equipment().photoEyes[].product is still the product while the output is ON (the old field) · ' + pe.slice(0, 4).join(' | '));
  sim.run.reset(); for (const s of ss) sim.line.remove(s.id); sim.line.remove(pr.id); sim.line.update(c3.id, { params: { run: 0 } });
}
{
  // blind zone looking down: a 250 mm box passes under a laser and an ultrasonic sensor at h 300 with rMin 100
  const pr = sim.line.add({ type: 'product', on: c3.id, pos: [-600, 0, 0], params: { H: 250, L: 60 } });
  const lz = sim.line.add({ type: 'sensor', on: c3.id, pos: [-300, 0, 0], params: { kind: 'laser', dir: 'z', h: 300, rMin: 100, rMax: 400 }, name: 'Laser' });
  const uz = sim.line.add({ type: 'sensor', on: c3.id, pos: [-300, 0, 0], params: { kind: 'ultra', M: 30, dir: 'z', h: 300, rMin: 100, rMax: 400 }, name: 'Ultra' });
  sim.line.update(c3.id, { params: { run: 1 } });
  sim.run.advance(0.1); const empty = [sim.run.sensor(lz.id).value, sim.run.sensor(uz.id).value];
  let under = null;
  for (let k = 0; k < 40 && !under; k++) { sim.run.step(1); if (sim.run.sensor(lz.id).value == null) under = [sim.run.sensor(lz.id), sim.run.sensor(uz.id), sim.run.equipment().sensors.filter(s => s.id === lz.id || s.id === uz.id)]; }
  ok(J(empty) === '[300,300]' && under && under[0].value === null && under[1].value === null && !under[0].on && !under[1].on && under[2].every(s => s.value === null && !s.on), `looking down at h 300 (blind zone 100 mm): the belt reads 300; under the 250 mm box run.sensor and equipment give value null, OFF (${J(empty)}, ${under && J([under[0].value, under[1].value])})`);
  S.tab = 'prop'; sim.app.select(lz.id); await P.sleep(20);
  const live = (d.getElementById('live') || {}).textContent || '';
  ok(under && !/null|NaN|undefined/.test(live), `the Properties live line of the laser with a target in its blind zone shows no null (${live})`);
  sim.run.advance(5);
  const ev = sim.run.events ? sim.run.events().filter(e => e.id === lz.id || e.id === uz.id) : [];
  const csv = sim.run.exportCsv().text;
  ok(!/null|NaN|undefined/.test(csv.split('\n').filter(l => /Laser|Ultra/.test(l)).join('\n')), 'the CSV rows of both sensors carry no null / NaN after the box passed · ' + csv.split('\n').filter(l => /Laser|Ultra/.test(l)).slice(0, 3).join(' ¦ '));
  ok(ev.every(e => e.value === null || typeof e.value === 'number'), 'their events carry a number or null as value · ' + J(ev.slice(0, 3)));
  sim.run.reset(); for (const id of [pr.id, lz.id, uz.id]) sim.line.remove(id); sim.line.update(c3.id, { params: { run: 0 } });
}
{
  // encoder through the API: output pulses = floor(travel / outEvery) at several speeds; with a Line Logic stop / start;
  // after Reset the same again
  const bad = [];
  const e = sim.line.add({ type: 'sensor', on: c3.id, pos: [0, 0, 0], params: { kind: 'encoder', outEvery: 5 } });
  for (const v of [100, 750, 3000]) {
    sim.run.reset(); sim.line.update(c3.id, { params: { run: 1, v } });
    sim.run.advance(2); const r = sim.run.sensor(e.id), want = Math.floor(r.position / 5 + 1e-6);
    sim.run.reset(); sim.run.advance(2); const r2 = sim.run.sensor(e.id);
    if (r.count !== want || r2.count !== r.count || r.position !== v * 2) bad.push(`v ${v}: ${r.count} (want ${want}, position ${r.position}), after Reset ${r2.count}`);
  }
  ok(!bad.length, 'encoder (outEvery 5 mm): output pulses = floor(belt travel / 5) at 100, 750 and 3000 mm/s (none lost in the first step), the same after Reset · ' + bad.join(' | '));
  sim.run.reset(); sim.line.update(c3.id, { params: { v: 300 } }); sim.line.update(e.id, { params: { outEvery: 100 } });
  // stop the belt for 1 s at each output pulse
  const doc = sim.app.getDocument();
  doc.logic = [{ id: 'r1', name: 'pause', on: true, when: { type: 'sensor', id: e.id, edge: 'on' }, delay: 0, then: [{ do: 'conveyor', id: c3.id, run: false }, { do: 'wait', s: 1 }, { do: 'conveyor', id: c3.id, run: true }] }];
  await sim.app.loadDocument(doc);
  sim.run.advance(10);
  const r = sim.run.sensor(e.id);
  ok(r.count === Math.floor(r.position / 100 + 1e-6) && r.position < 3000 && r.count >= 5, `encoder with a rule that stops the belt for 1 s at each pulse: pulses = floor(travel / 100) (${r.count} at ${r.position} mm), the stops count nothing`);
}

// ======== docs and Help
{
  const one = n => sim.describe(n)[0];
  ok(/sensor/.test(one('line.types').returns) && /dir 'z'/.test(one('line.types').returns) && /M 8/.test(one('line.types').returns), 'R8-6: line.types explains kinds and kind-only options for sensors (dir \'z\', M 8)');
  const g = one('line.get').summary;
  ok(/its optics \(sensor size/.test(g) && /a sensor its sensing \(what its kind/.test(g) && g.indexOf('optics (') < g.indexOf('a sensor its sensing'), 'F4: line.get says "its optics (sensor size, ...); a sensor its sensing (...)" in that order');
  ok(/blind zone/.test(one('run.sensor').summary) && /NO or NC/.test(one('run.equipment').returns) && /kind change|change of kind|given a kind/.test(one('line.update').summary), 'run.sensor documents the blind zone (null), equipment the product of NO / NC sensors, line.update the kind change');
  const help = sim.help.topic('sensors') ? sim.help.topic('sensors').text : '';
  ok(/OSSD/.test(help) && /relay hoặc PLC an toàn/.test(help) && /không phải một chức năng an toàn/.test(help), 'F6: Help says a real light curtain\'s OSSD goes through a safety relay or PLC and Line Logic is not a safety function');
}

P.end();
