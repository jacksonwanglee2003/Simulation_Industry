// Agent B round 16 — A's fixes F1-F4:
// F1: transfer, remove and unload events carry product (= their id, id kept); every event about a product has product;
//     describe('run.events') says so;
// F2: CONVENTIONS "Yes / no values" names the exception: equipment params run (conveyor) and show (camera, photo eye)
//     take 1 / 0; in describe's conventions, docs/API.md and the Help api topic;
// F3: describe('line.list') opts.type names sensor and pusher (built from the catalog) and points to sim.line.types();
// F4: Help line topic: Triggered for Rotary Table and Linear Axis, Every N-th product is NG for Conveyor (app labels).
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim;
const tick = (ms = 20) => H.sleep(ms);
const { STATION_EXAMPLE, TOPICS } = await import('../src/help/content.js');
const { CONVENTIONS } = await import('../src/api/conventions.js');
const PRODUCT_KINDS = ['sensor', 'reject', 'transfer', 'remove', 'unload'];

// ======================================================================= F1
{
  // the Help station example, run 30 s (its last line, the reset, left out)
  const code = STATION_EXAMPLE.replace(/sim\.run\.reset\(\);\s*$/, '').replace(/console\.log\([^;]*\);/g, '');
  new w.Function('sim', code)(sim); await tick();
  const evs = sim.run.events(), about = evs.filter(e => PRODUCT_KINDS.includes(e.kind));
  const kinds = [...new Set(about.map(e => e.kind))].sort().join(',');
  ok(kinds === 'reject,remove,sensor', `F1 the station example has sensor, reject and remove events · ${kinds} (${about.length})`);
  const bad = about.filter(e => typeof e.product !== 'string' || !e.product);
  ok(!bad.length, `F1 every event about a product has product · ${bad.length} without · ${JSON.stringify(bad[0] || null)}`);
  const rem = about.filter(e => e.kind === 'remove');
  ok(rem.length > 0 && rem.every(e => e.product === e.id && typeof e.from === 'string'), `F1 remove: product === id, id and from kept · ${JSON.stringify(rem[0])}`);
  // following one product by product sees its whole life: the eye, then the belt end or the pusher
  const pid = rem[0].product, life = evs.filter(e => e.product === pid).map(e => e.kind);
  ok(life.includes('sensor') && life[life.length - 1] === 'remove', `F1 e.product === pid follows one product to the end · ${life.join(' ')}`);
  const csv = sim.run.exportCsv().text.split('\n'), row = csv.find(l => l.split(',')[1] === 'remove');
  const [, , item, product] = row.split(',');
  ok(csv[0] === 't,kind,item,product,from,to,state,result,detail' && item && product && item !== product, `F1 the CSV is as it was (item = conveyor, product = product) · ${row}`);
  const named = sim.run.events({ kind: 'remove', names: true })[0];
  ok(named.product === named.id && named.row && named.row.product === product, `F1 opts.names row unchanged · ${JSON.stringify(named.row)}`);
  sim.run.reset(); await tick();
}
{
  // the sample line: transfers between conveyors and tables, unloads from the table
  sim.line.loadSample(); await tick();
  sim.run.advance(60); await tick();
  const evs = sim.run.events(), tr = evs.filter(e => e.kind === 'transfer'), un = evs.filter(e => e.kind === 'unload');
  ok(tr.length > 0 && tr.every(e => e.product === e.id && e.from && e.to), `F1 transfer: product === id, from and to kept · ${tr.length} · ${JSON.stringify(tr[0] || null)}`);
  ok(un.length > 0 && un.every(e => e.product === e.id && e.from), `F1 unload: product === id, from kept · ${un.length} · ${JSON.stringify(un[0] || null)}`);
  ok(evs.filter(e => PRODUCT_KINDS.includes(e.kind)).every(e => typeof e.product === 'string'), 'F1 every event about a product in the sample line has product');
  ok(sim.run.events({ kind: 'transfer' }).every(e => Object.keys(e).join(',') === 't,kind,id,product,from,to'), `F1 a transfer's fields · ${Object.keys(tr[0] || {}).join(',')}`);
  sim.run.reset(); await tick();
}
{
  const dsc = sim.describe('run.events')[0], txt = JSON.stringify(dsc);
  ok(/product: the product id, on every event about a product/.test(txt) && /transfer, remove, unload, sensor, reject/.test(txt), 'F1 describe(\'run.events\') says product is on every event about a product');
  ok(/product: transfer, remove, unload, sensor, reject/.test(dsc.returns), `F1 run.events returns names product for those kinds · ${dsc.returns}`);
}

// ======================================================================= F2
{
  const SENT = 'Equipment `params` are the exception: they take the values `sim.line.types()` lists, so `params.run` (conveyor) and `params.show` (camera, photo eye) are `1` / `0`';
  const yn = CONVENTIONS.find(([t]) => t === 'Yes / no values');
  ok(yn && yn[1].includes(SENT), 'F2 CONVENTIONS "Yes / no values" names the equipment params exception');
  const md = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8');
  ok(md.includes(SENT), 'F2 docs/API.md has the sentence');
  const api = sim.help.topic('api'), apiTxt = JSON.stringify(api);
  ok(apiTxt.includes('Equipment `params` are the exception') || apiTxt.includes('Equipment params are the exception'), 'F2 the Help api topic has the sentence');
  // and it is true: 1 / 0 works, true is BAD_ARG; the logic action run stays true / false
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' }), cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200] }), eye = sim.line.add({ preset: 'eye', on: c.id });
  let e1 = null; try { sim.line.update(c.id, { params: { run: true } }); } catch (e) { e1 = e; }
  ok(e1 && e1.code === 'BAD_ARG' && /run must be one of 1, 0/.test(e1.message), `F2 params.run: true is BAD_ARG · ${e1 && e1.message}`);
  ok(sim.line.update(c.id, { params: { run: 0 } }).params.run === 0 && sim.line.update(cam.id, { params: { show: 0 } }).params.show === 0 && sim.line.update(eye.id, { params: { show: 0 } }).params.show === 0, 'F2 run / show take 0 / 1');
  const r = sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: c.id, run: true }] });
  ok(r && r.then[0].run === true, 'F2 the Line Logic action run stays true / false');
  let e2 = null; try { sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: c.id, run: 1 }] }); } catch (e) { e2 = e; }
  ok(e2 && e2.code === 'BAD_ARG', `F2 the Line Logic action run: 1 is BAD_ARG · ${e2 && e2.message}`);
}

// ======================================================================= F3
{
  const p = sim.describe('line.list')[0].params.find(x => x.name === 'opts.type');
  const types = sim.line.types().map(t => t.type);
  ok(p && /sim\.line\.types\(\)/.test(p.desc) && types.every(t => p.desc.includes(t)) && /\bsensor\b/.test(p.desc) && /\bpusher\b/.test(p.desc) && /custom/.test(p.desc), `F3 line.list opts.type names every type of types() and custom · ${p && p.desc}`);
  ok(sim.line.list({ type: 'sensor' }).length === 1 && sim.line.list({ type: 'sensor' })[0].type === 'sensor', 'F3 list({ type: \'sensor\' }) works');
}

// ======================================================================= F4
{
  const line = TOPICS.find(t => t.id === 'line');
  const table = line.blocks.find(b => b.table && b.table.some(r => r[0] === 'Rotary Table')).table;
  const row = n => table.find(r => r[0] === n)[1];
  const lab = sim.line.types();
  const opt = (type, key, v) => lab.find(t => t.type === type).params.find(x => x.key === key && (!v || (x.options || []).some(o => o[0] === v || o.value === v)));
  const label = (type, key, v) => { const f = opt(type, key, v); if (!v) return f.label; const o = f.options.find(o => o[0] === v || o.value === v); return Array.isArray(o) ? o[1] : o.label; };
  const rl = label('rotary', 'mode', 'trig'), ll = label('linear', 'mode', 'trig'), cl = label('conveyor', 'ngEvery');
  ok(rl === 'Triggered (index on Line Logic)' && row('Rotary Table').includes(rl), `F4 Rotary Table row has ${rl}`);
  ok(ll === 'Triggered (Go to A / B on Line Logic)' && row('Linear Axis').includes(ll), `F4 Linear Axis row has ${ll}`);
  ok(cl === 'Every N-th product is NG' && row('Conveyor').includes(cl), `F4 Conveyor row has ${cl}`);
  const shown = JSON.stringify(sim.help.topic('line'));
  ok([rl, ll, cl].every(x => shown.includes(x)), 'F4 sim.help.topic(\'line\') shows the three labels');
}

H.end();
