// Production statistics and the event log as CSV (simulation/stats.js) on Node: after A's photo eye run the
// statistics' products fed equal the products spawned, the photo eye count equals its count, the cycle time is the
// feed period, throughput = products leaving the line / run minutes; inspections and rejects are counted; the CSV
// has the header t,kind,item,product,... and one row per event, with names (also of products that left), quoted
// where needed; Reset clears it all.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { demoDoc } from '../src/equipment/sample-line.js';
import { newItem } from '../src/equipment/catalog.js';
import { fixLogic } from '../src/simulation/logic.js';
import { CSV_HEAD, eventRow, eventsCsv, lineStats } from '../src/simulation/stats.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const DT = 1 / 60;
const run = (w, sec) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) w.step(DT); };

const w = new World(new THREE.Scene()), doc = demoDoc(); w.doc = doc;
const c1 = doc.items.find(i => i.name === 'Infeed Conveyor'), c2 = doc.items.find(i => i.name === 'Inspection Conveyor');
Object.assign(c1.p, { v: 150, feed: 3, ngEvery: 4 }); c2.p.end = 'remove';
// no rotary table at the end of the Inspection Conveyor: products leave the line there (remove)
doc.items = doc.items.filter(i => i.type !== 'rotary' && i.name !== 'Rotary Table Base');
const eye = newItem('sensor', { name: 'Photo Eye 1' }); eye.parent = { id: c1.id, mount: 'belt' }; eye.pos = [500, 0, 0];
const cam = newItem('camera', { name: 'Cam, top', p: { trig: 'logic' } }); cam.pos = [c1.pos[0] + 440, 0, 1280];
doc.items.push(eye, cam);
doc.logic = fixLogic([{ id: 'r1', name: 'Inspect "at" eye', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] }]);
w.rebuild(); run(w, 60);

const s = lineStats(w);
ok(s.fed === w.spawnN && s.fed === 20, `products fed = products spawned (${s.fed})`);
ok(s.fedNG === 5 && s.fedOK === 15, 'fed OK / NG: every 4th is NG (15 OK, 5 NG)');
ok(s.sensors.length === 1 && s.sensors[0].count === w.sens.get(eye.id).n && s.sensors[0].count === w.events.filter(e => e.kind === 'sensor' && e.on).length, `the photo eye count equals its count (${s.sensors[0].count})`);
ok(Math.abs(s.sensors[0].cycle - 3) < 0.02, `cycle time at the eye = the mean interval between products = the feed period (${s.sensors[0].cycle} s)`);
ok(s.removed === w.events.filter(e => e.kind === 'remove').length && s.removed > 0 && Math.abs(s.throughput - (s.removed + s.unloaded) / (w.t / 60)) < 1e-3, `throughput = products leaving the line / run minutes (${s.removed} in ${w.t.toFixed(1)} s → ${s.throughput} /min)`);
ok(s.transferred === w.events.filter(e => e.kind === 'transfer').length && s.inLine === w.doc.items.filter(i => i.spawned).length, 'passed on and in the line now');
ok(s.fed === s.inLine + s.removed + s.unloaded + s.rejected, 'every product fed is in the line or has left it');
ok(s.inspections.triggers === s.sensors[0].count && s.inspections.full + s.inspections.missed >= s.inspections.triggers - 1 && s.cameras.find(c => c.name === 'Cam, top').ng >= 1, `inspections counted (${JSON.stringify(s.inspections)})`);
ok(s.rules.length === 1 && s.rules[0].fired === s.sensors[0].count && /Photo Eye 1 ON → Trigger Cam, top/.test(s.rules[0].text), 'rules: times fired and the rule in words');
ok(s.time === Math.round(w.t * 1000) / 1000 && s.events === w.events.length, 'run time and the number of events');

// ---- CSV
const csv = eventsCsv(w), lines = csv.trim().split('\n');
ok(lines[0] === 't,kind,item,product,from,to,state,result,detail' && CSV_HEAD.length === 9, 'CSV header t,kind,item,product,from,to,state,result,detail');
ok(lines.length === w.events.length + 1, `one row per event (${lines.length - 1})`);
const parse = line => { const out = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
ok(lines.every(l => parse(l).length === 9), 'every row has 9 cells (commas and quotes in names are quoted)');
const sens = lines.slice(1).map(parse).filter(c => c[1] === 'sensor');
ok(sens.length && sens.every(c => c[2] === 'Photo Eye 1' && /^Product \d+$/.test(c[3]) && (c[6] === 'ON' || c[6] === 'OFF')), 'sensor rows: item, product, state ON/OFF');
const ins = lines.slice(1).map(parse).filter(c => c[1] === 'inspect');
ok(ins.length && ins.every(c => c[2] === 'Cam, top' && ['OK', 'NG', 'none'].includes(c[7])), 'inspect rows: the camera (a name with a comma), result OK / NG / none');
const rem = lines.slice(1).map(parse).filter(c => c[1] === 'remove');
ok(rem.length && rem.every(c => /^Product \d+$/.test(c[3]) && c[2] === 'Inspection Conveyor'), 'remove rows name the product (gone from the line) and the conveyor');
const rul = lines.slice(1).map(parse).filter(c => c[1] === 'rule');
ok(rul.length && rul.every(c => c[2] === 'Inspect "at" eye'), 'rule rows: the rule name (with quotes, escaped)');
ok(lines.slice(1).map(l => +parse(l)[0]).every((t, i, a) => !i || t >= a[i - 1]), 'rows in time order');
const tr = eventRow(w, w.events.find(e => e.kind === 'transfer'));
ok(tr.from === 'Infeed Conveyor' && tr.to === 'Inspection Conveyor' && /^Product/.test(tr.product), 'a transfer row: from, to, product');

// ---- Reset
w.resetSim(); w.doc.items = w.doc.items.filter(i => !i.spawned); w.rebuild();
const s0 = lineStats(w);
ok(s0.fed === 0 && s0.removed === 0 && s0.sensors[0].count === 0 && s0.inspections.triggers === 0 && s0.rules[0].fired === 0 && eventsCsv(w).trim().split('\n').length === 1, 'Reset clears the statistics and the log (the header stays)');
// a line without sensors or rules still has its numbers
const w2 = new World(new THREE.Scene()); w2.doc = demoDoc(); w2.rebuild(); run(w2, 30);
const s2 = lineStats(w2);
ok(s2.fed === w2.spawnN && s2.unloaded === w2.events.filter(e => e.kind === 'unload').length && !s2.sensors.length && !s2.rules.length && s2.cameras[0].trigger === 'off', 'the sample line (no sensors, no rules): fed, passed on, unloaded');
