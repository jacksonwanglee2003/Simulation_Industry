// Agent C (tester), round 9: Line Logic, Help, docs/API.md and README (spec sections 7, 8, 11 ui199).
// - Rule check: a conveyor / axis / table action on equipment with Drive 'motor' whose chain is not ok warns
//   "<name> is set to be driven by a motor, but it stands still: <message>" (none, two motors, branch, order); no
//   warning with a sound chain or Drive 'set'.
// - Run / Stop of a motor-driven conveyor by Line Logic (a timer): belt, products and motor rpm stop and start.
// - Help: topics drives and control (titles, summaries), every new field label of sections 1.1–1.5 in Help, the
//   formulas and the worked example, searches; mech and line topics; links resolve.
// - docs/API.md: the 4 new types, opts.snap, drive, motors / gearboxes, io / ports; README section and file map.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const J = x => JSON.stringify(x);
const near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const probs = id => sim.logic.get(id).problems.map(p => p.msg);

// ======== rule check
{
  sim.app.new({ title: 'r9 logic' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor', L: 3000 } });
  const L = sim.line.add({ type: 'linear', pos: [0, 2000, 0], params: { drive: 'motor', mode: 'trig' } });
  const R = sim.line.add({ type: 'rotary', pos: [2000, 2000, 0], params: { drive: 'motor', mode: 'trig' } });
  const r1 = sim.logic.add({ name: 'c', when: { type: 'start' }, then: [{ do: 'conveyor', id: C.id, run: true }] });
  const r2 = sim.logic.add({ name: 'a', when: { type: 'start' }, then: [{ do: 'axis', id: L.id, to: 'B' }] });
  const r3 = sim.logic.add({ name: 't', when: { type: 'start' }, then: [{ do: 'rotary', id: R.id }] });
  const p1 = probs(r1.id), p2 = probs(r2.id), p3 = probs(r3.id);
  ok(p1.some(m => m === `Action 1: ${C.name} is set to be driven by a motor, but it stands still: No motor drives it: attach a motor (and its gearboxes) to it`), 'conveyor action, Drive motor, nothing attached: "… is set to be driven by a motor, but it stands still: No motor drives it: attach a motor (and its gearboxes) to it" (round 9 fix 1, F8) · ' + J(p1));
  ok(p2.some(m => /is set to be driven by a motor, but it stands still: No motor drives it/.test(m)) && p3.some(m => /is set to be driven by a motor, but it stands still: No motor drives it/.test(m)), 'axis and table actions warn too · ' + J(p2) + J(p3));
  ok(sim.logic.get(r1.id).problems.find(p => /driven by a motor/.test(p.msg)).level === 'warn', 'level warn (the rule still runs)');
  const g = sim.line.add({ preset: 'gbPl10', on: C.id });
  ok(probs(r1.id).some(m => /driven by a motor, but it stands still: No motor in the chain$/.test(m)), 'a gearbox only: "…, but it stands still: No motor in the chain"');
  const m = sim.line.add({ preset: 'acm075', on: g.id });
  ok(!probs(r1.id).some(m => /driven by a motor/.test(m)), 'motor attached: no warning');
  const m2 = sim.line.add({ type: 'motor', pos: [0, -3000, 0] }); sim.line.attach(m2.id, { to: m.id, snap: false });
  ok(probs(r1.id).some(x => /, but it stands still: More than one motor in the chain$/.test(x)), 'two motors: "…, but it stands still: More than one motor in the chain"');
  sim.line.remove(m2.id);
  const g2 = sim.line.add({ type: 'gearbox', pos: [0, -3000, 0] }); sim.line.attach(g2.id, { to: m.id, snap: false });
  ok(probs(r1.id).some(x => /, but it stands still: The motor must be at one end of the chain$/.test(x)), 'E → gearbox → motor → gearbox: "…, but it stands still: The motor must be at one end of the chain"');
  sim.line.remove(g2.id);
  sim.line.update(C.id, { params: { drive: 'set' } });
  const Cb = sim.line.add({ preset: 'conv', pos: [0, 5000, 0] }), rb = sim.logic.add({ name: 'b', when: { type: 'start' }, then: [{ do: 'conveyor', id: Cb.id, run: true }] });
  ok(!probs(r1.id).some(x => /driven by a motor/.test(x)) && !probs(rb.id).some(x => /driven by a motor/.test(x)), 'Drive set: no warning');
  // the text of the warning reads as one sentence: no colon before "it stands still" (round 9 fix 1, F8: the chain's
  // message, with its capital, comes last after "it stands still:")
  sim.line.update(C.id, { params: { drive: 'motor' } }); sim.line.remove(m.id);
  const t = probs(r1.id).find(x => /driven by a motor/.test(x)) || '';
  ok(/is set to be driven by a motor, but it stands still: [A-Z]/.test(t) && !/: it stands still/.test(t), 'the message: "…, but it stands still: <the chain\'s message>" · ' + t);
}

// ======== Run / Stop of a motor-driven conveyor by Line Logic
{
  sim.app.new({ title: 'r9 run stop' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor', L: 6000, feed: 0 } });
  const m = sim.line.add({ preset: 'acm075', on: C.id }), g = sim.line.add({ preset: 'gbPl50', on: m.id, params: { ratio: 20 } });
  const pr = sim.line.add({ type: 'product', on: C.id, pos: [-2500, 0, 0] });
  const V = 72 * Math.PI * 100 / 60;
  sim.logic.add({ name: 'stop', when: { type: 'start' }, then: [{ do: 'wait', s: 1 }, { do: 'conveyor', id: C.id, run: false }, { do: 'wait', s: 1 }, { do: 'conveyor', id: C.id, run: true }] });
  sim.run.advance(0.9);
  const x1 = sim.run.poses().find(p => p.id === pr.id).pos[0], e1 = sim.run.equipment().motors.find(x => x.id === m.id);
  sim.run.advance(0.5); // 1.4 s: stopped at 1 s
  const x2 = sim.run.poses().find(p => p.id === pr.id).pos[0], e2 = sim.run.equipment().motors.find(x => x.id === m.id), th2 = A.world.rt.get(m.id).mov.shaft.rotation.x;
  sim.run.advance(0.4); // 1.8 s: still stopped
  const x3 = sim.run.poses().find(p => p.id === pr.id).pos[0], th3 = A.world.rt.get(m.id).mov.shaft.rotation.x;
  sim.run.advance(1.2); // 3 s: running again since 2 s
  const x4 = sim.run.poses().find(p => p.id === pr.id).pos[0], e4 = sim.run.equipment().motors.find(x => x.id === m.id), gb4 = sim.run.equipment().gearboxes.find(x => x.id === g.id);
  ok(e1.running && e1.rpm === 1440 && near(x1 + 2500, V * 0.9, 1.5), `running: motor 1440 rpm, the product moves at 377 mm/s (${(x1 + 2500).toFixed(1)} mm in 0.9 s)`);
  ok(!e2.running && e2.rpm === 0 && near(x2, x3, 1e-9) && th2 === th3, 'Line Logic Stop: the motor stops (rpm 0), the product and the shaft stand');
  ok(e4.running && e4.rpm === 1440 && gb4.outRpm === 72 && near(x4 - x3, V * 1, V / 60 + 0.5), `Run again: 1440 rpm, 72 rpm out, the product moved ${(x4 - x3).toFixed(1)} mm in 1 s`);
  const conv = sim.run.equipment().conveyors.find(c => c.id === C.id);
  ok(conv.running && conv.speed === 376.991, 'conveyor row: running, speed 376.991');
  sim.run.reset();
}

// ======== Help
{
  const T = sim.help.topics(), byId = Object.fromEntries(T.map(t => [t.id, t]));
  ok(byId.drives && byId.drives.title === 'Động cơ và hộp số' && byId.control && byId.control.title === 'PLC và máy tính công nghiệp', 'Help topics drives (Động cơ và hộp số) and control (PLC và máy tính công nghiệp)');
  ok(T.findIndex(t => t.id === 'control') === T.findIndex(t => t.id === 'sensors') + 1, 'control comes right after sensors');
  const dr = sim.help.topic('drives').text, ct = sim.help.topic('control').text;
  const labels = (type, keys) => sim.line.types().find(t => t.type === type).params.filter(p => !keys || keys.includes(p.key)).map(p => p.label);
  const need = [...labels('motor'), ...labels('gearbox'), ...labels('servo', ['rpm']), ...labels('conveyor', ['drive', 'drum']), ...labels('linear', ['lead']), ...labels('rotary', ['itab'])];
  const missD = [...new Set(need)].filter(l => !dr.includes(l));
  ok(!missD.length, `the drives topic names every motor / gearbox / Drive field label (${new Set(need).size}) · missing: ${missD.join(', ')}`);
  const missC = [...new Set([...labels('plc'), ...labels('ipc')])].filter(l => !ct.includes(l));
  ok(!missC.length, `the control topic names every PLC / IPC field label · missing: ${missC.join(', ')}`);
  ok(/By the attached motor/.test(dr) && /1440/.test(dr) && /72/.test(dr) && /377/.test(dr) && /trượt/.test(dr) && /vi bước/.test(dr), 'drives topic: Drive "By the attached motor", the worked example 1440 → 72 rpm → 377 mm/s, the formulas (trượt, vi bước)');
  ok(/sim\.line\.get\(.*\)\.drive/.test(dr) && /sim\.run\.equipment\(\)\.motors/.test(dr) && /snap/.test(dr), 'drives topic: API lines (get(id).drive, run.equipment().motors, attach snap)');
  ok(/tự hãm|self-locking|Self-locking/i.test(dr) && /hiệu suất/i.test(dr), 'drives topic: self-locking worm, efficiency');
  ok(/encoder/i.test(ct) && /GigE/.test(ct) && /HMI/.test(ct), 'control topic: the I/O demand table (encoder), GigE, HMI');
  const has = (q, id) => sim.help.search(q).some(h => h.id === id);
  const sd = ['động cơ', 'động cơ bước', 'hộp số', 'hộp giảm tốc', 'biến tần', 'tỷ số truyền', 'mô-men xoắn', 'dong co buoc', 'hop giam toc'].filter(q => !has(q, 'drives'));
  ok(!sd.length, 'Help search finds the drives topic by động cơ, động cơ bước, hộp số, hộp giảm tốc, biến tần, tỷ số truyền, mô-men xoắn (and without accents) · missing: ' + sd.join(', '));
  const sc = ['PLC', 'bộ điều khiển', 'mô đun vào ra', 'máy tính công nghiệp', 'HMI', 'màn hình cảm ứng', 'may tinh cong nghiep'].filter(q => !has(q, 'control'));
  ok(!sc.length, 'Help search finds the control topic by PLC, bộ điều khiển, mô đun vào ra, máy tính công nghiệp, HMI, màn hình cảm ứng · missing: ' + sc.join(', '));
  const mech = sim.help.topic('mech').text, line = sim.help.topic('line').text;
  ok(/Motors and Gearboxes/.test(mech) && mech.indexOf('Motors and Gearboxes') < mech.indexOf('Drives and Transmission') && /tĩnh/.test(mech) && /trừ động cơ và hộp số/.test(mech), 'mech topic: the Motors and Gearboxes row before Drives and Transmission; "tĩnh" kept with the exception for motors and gearboxes');
  sim.help.open('line');
  const ln = d.querySelector('#helpDoc a[data-topic="drives"]');
  ok(!!ln && /Drive/.test(line), 'line topic: a bullet on Drive with a link to drives');
  const ids = T.map(t => t.id), broken = [];
  for (const id of ['drives', 'control', 'mech', 'line']) { sim.help.open(id); for (const a of d.querySelectorAll('#helpDoc a[data-topic]')) if (!ids.includes(a.dataset.topic)) broken.push(`${id} → ${a.dataset.topic}`); if (/\[\[[a-z]/.test(d.querySelector('#helpDoc').textContent)) broken.push(id + ' raw [[link]]'); }
  ok(!broken.length, 'every link of drives, control, mech and line resolves · ' + broken.join(', '));
  sim.help.close();
}

// ======== docs/API.md and README
{
  const api = fs.readFileSync('docs/API.md', 'utf8'), rd = fs.readFileSync('README.md', 'utf8');
  ok(['motor', 'gearbox', 'plc', 'ipc'].every(t => new RegExp('\\| *`?' + t + '`? *\\|').test(api)), 'docs/API.md Types table has motor, gearbox, plc, ipc');
  ok(/opts\.snap/.test(api) && /drive: equipment with Drive/.test(api) && /motors: \[\{ id, name, type, kind, drives, running, rpm, outRpm \}\]/.test(api) && /gearboxes: \[\{ id, name, drives, inRpm, outRpm \}\]/.test(api) && /io\?, ports\?/.test(api), 'docs/API.md: opts.snap, drive, motors, gearboxes, io / ports');
  ok(['acm075', 'gbWorm30', 'plcM', 'hmi7'].every(id => api.includes(id)), 'docs/API.md Presets table lists the new presets');
  ok(/^## Động cơ, hộp số, PLC và IPC/m.test(rd) && /drive-geo\.js/.test(rd) && /simulation\/drive\.js|^\s+drive\.js /m.test(rd) && /builders\/control\.js|^\s+control\.js /m.test(rd), 'README: section "## Động cơ, hộp số, PLC và IPC" and the file map lines');
  // conventions: the Mechanical parts row and the Control systems row
  const conv = sim.api && sim.api.conventions ? J(sim.api.conventions()) : api;
  ok(/Control systems/.test(conv) && /static/.test(conv), 'API placement conventions: a Control systems row; Mechanical parts still static');
}
P.end();
