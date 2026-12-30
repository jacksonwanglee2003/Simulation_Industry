// Agent C round 16 — A's fixes F1-F4 and B's C104 / S9 / S10, checked with variations:
// F1: every event about a product has product, on the live 'event' stream too (three listeners), in the station
//     example, the sample line (conveyor → table transfers, unloads) and a line of two conveyors (transfer, eye,
//     remove); e.product === pid follows a product from its first transfer to its end; the CSV and the event log
//     panel are as before (item = the conveyor / table, product = the product's name);
// F2: params run / show: true and 'true' are BAD_ARG on add and update, 1 / 0 work; every param of types() whose
//     options are 1 / 0 is a yes / no param the docs cover;
// F3: line.list({ type }) for every type of types() and custom; an unknown type is BAD_ARG naming types();
// F4: the Help panel shows the three labels in the Parameters table of the line topic; search finds them;
// C104: several listeners with re-entrant handlers (a change made from a 'change' handler, a handler added and one
//     removed while an event is delivered, one that throws, two 'end' handlers that both start a batch, a 'start'
//     handler that changes the document, an 'event' handler that advances the run): every listener sees the same
//     events in the same order; sim.run.trigger's inspect reaches 'event' listeners (C105);
// S9: null in updateFeature's patch, for every field of every feature kind (extrude, cut, revolve, rcut, fillet,
//     chamfer, hole, lpattern, cpattern, mirror); addFeature with null fields = left out; patch.type (C106);
// S10: the stop-window message for sync and async calls, reads, a call of the stopped batch's own fn, Part, TIMEOUT.
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const tick = (ms = 20) => H.sleep(ms);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x && x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const forever = () => new Promise(() => { });
const { STATION_EXAMPLE } = await import('../src/help/content.js');
const PRODUCT_KINDS = ['sensor', 'reject', 'transfer', 'remove', 'unload'];
const strip = e => JSON.stringify(e);

// ======================================================================= F1
{
  // the station example, 45 s, with three 'event' listeners: the stream is run.events(), product on every one
  const setup = STATION_EXAMPLE.replace(/sim\.run\.advance\(30\);[\s\S]*$/, '');
  new w.Function('sim', setup)(sim); await tick();
  const L = [[], [], []], offs = L.map(a => sim.app.on('event', e => a.push(e)));
  sim.run.advance(45); await tick();
  offs.forEach(f => f());
  const evs = sim.run.events();
  ok(L[0].length === evs.length && L.every(a => a.map(strip).join('\n') === evs.map(strip).join('\n')), `F1 three 'event' listeners each get exactly run.events(), in its order · ${L.map(a => a.length).join('/')} vs ${evs.length}`);
  const about = L[0].filter(e => PRODUCT_KINDS.includes(e.kind));
  const kinds = [...new Set(about.map(e => e.kind))].sort().join(',');
  ok(kinds === 'reject,remove,sensor' && about.every(e => typeof e.product === 'string' && e.product), `F1 the live stream: every sensor / reject / remove event has product · ${kinds} ${about.length}`);
  // a rejected product: its life ends in the reject (to: null), and it never reaches the belt end
  const rej = evs.find(e => e.kind === 'reject'), life = evs.filter(e => e.product === rej.product).map(e => e.kind + (e.kind === 'sensor' ? (e.on ? '+' : '-') : ''));
  ok(rej && rej.to === null && life[life.length - 1] === 'reject' && !life.includes('remove') && life.includes('sensor+'), `F1 a rejected product followed by product: eye, then the reject, no remove · ${life.join(' ')}`);
  // no other event names a product in id (a product's id is only in id on transfer / remove / unload)
  const prodIds = new Set(about.map(e => e.product));
  ok(evs.filter(e => prodIds.has(e.id)).every(e => ['transfer', 'remove', 'unload'].includes(e.kind)), 'F1 a product id is in id only on transfer, remove and unload');
  // the inspect event keeps products: [{ id, ... }] (no product field: it can see several)
  const ins = evs.filter(e => e.kind === 'inspect');
  ok(ins.length > 0 && ins.every(e => Array.isArray(e.products) && !('product' in e)), `F1 inspect keeps products [] and has no product field · ${ins.length}`);
  // the event log panel rows: item = the conveyor, product = the product (as before)
  const named = sim.run.events({ kind: 'remove', names: true });
  const conv = sim.line.list({ type: 'conveyor' })[0];
  ok(named.length > 0 && named.every(e => e.row.item === conv.name && e.row.from === conv.name && /^Product \d+$/.test(e.row.product)), `F1 remove rows: item and from = the conveyor's name, product = the product's name · ${JSON.stringify(named[0] && named[0].row)}`);
  sim.run.reset(); await tick();
}
{
  // the sample line, 90 s: transfers between conveyors and onto the table, unloads from the table
  sim.line.loadSample(); await tick();
  const live = []; const off = sim.app.on('event', e => live.push(e));
  sim.run.advance(90); await tick(); off();
  const evs = sim.run.events(), types = new Map(sim.line.list().map(i => [i.id, i.type]));
  const tr = evs.filter(e => e.kind === 'transfer'), un = evs.filter(e => e.kind === 'unload');
  const toTable = tr.filter(e => types.get(e.to) === 'rotary'), convConv = tr.filter(e => types.get(e.from) === 'conveyor' && types.get(e.to) === 'conveyor');
  ok(toTable.length > 0 && un.length > 0 && un.every(e => types.get(e.from) === 'rotary'), `F1 the sample line has transfers onto a table and unloads from it · to a table ${toTable.length}, conveyor to conveyor ${convConv.length}, unload ${un.length}`);
  ok(live.filter(e => ['transfer', 'unload'].includes(e.kind)).every(e => e.product === e.id) && live.length === evs.length, `F1 the live stream: transfer and unload carry product === id · ${live.length}`);
  // follow one unloaded product: its transfers, ending in the unload; the times go forward
  const pid = un[0].product, life = evs.filter(e => e.product === pid), old = evs.filter(e => e.id === pid);
  ok(life.length >= 2 && life[life.length - 1].kind === 'unload' && life.slice(0, -1).every(e => e.kind === 'transfer') && life.every((e, i) => !i || e.t >= life[i - 1].t) && strip(life) === strip(old), `F1 e.product === pid gives the same events as e.id === pid for a table product, transfers then the unload · ${life.map(e => e.kind + '@' + e.t).join(' ')}`);
  // its hops chain: each transfer starts where the one before went
  ok(life.slice(1).every((e, i) => e.from === life[i].to), `F1 the hops chain (from = the previous to) · ${life.map(e => `${e.from}>${e.to || ''}`).join(' ')}`);
  // stats count the same as the events
  const st = sim.run.stats();
  ok(st.transferred === tr.length && st.unloaded === un.length, `F1 stats.transferred / unloaded = the events · ${st.transferred}/${tr.length} ${st.unloaded}/${un.length}`);
  // the CSV rows of these kinds: item = from's name, product = the product's name
  const csv = sim.run.exportCsv().text.trim().split('\n'), nm = new Map(sim.line.list().map(i => [i.id, i.name]));
  const rows = csv.slice(1).filter(l => /^[^,]*,(transfer|unload),/.test(l));
  const want = evs.filter(e => ['transfer', 'unload'].includes(e.kind)).map(e => [e.kind, nm.get(e.from), e.kind === 'transfer' ? nm.get(e.to) : ''].join('|'));
  const got = rows.map(l => { const c = l.split(','); return [c[1], c[2], c[5]].join('|'); });
  ok(csv[0] === 't,kind,item,product,from,to,state,result,detail' && rows.length === want.length && got.join() === want.join() && rows.every(l => l.split(',').length === 9 && /^Product \d+$/.test(l.split(',')[3])), `F1 the CSV transfer / unload rows: item = from, to = the next carrier, product = the product's name, 9 columns · ${rows[0]}`);
  sim.run.reset(); await tick();
}
{
  // a line of two conveyors: transfer, then the eye on the second, then the belt end; the panel log rows
  sim.app.new(); await tick();
  const a = sim.line.add({ preset: 'conv', name: 'Belt A', pos: [0, 0, 0], params: { L: 1000, v: 200, feed: 3, end: 'stop' } });
  const b = sim.line.add({ preset: 'conv', name: 'Belt B', pos: [1000, 0, 0], params: { L: 1000, v: 200, feed: 0, end: 'remove' } });
  const eye = sim.line.add({ preset: 'eye', name: 'Eye B', on: b.id, pos: [0, 0, 0] });
  sim.run.advance(25); await tick();
  const evs = sim.run.events(), tr = evs.filter(e => e.kind === 'transfer');
  const pid = tr.length ? tr[0].product : null, life = evs.filter(e => e.product === pid).map(e => e.kind + (e.kind === 'sensor' ? (e.on ? '+' : '-') : ''));
  ok(tr.length > 0 && tr.every(e => e.from === a.id && e.to === b.id && e.product === e.id), `F1 two conveyors: transfers A → B with product === id · ${tr.length}`);
  ok(life.join(' ') === 'transfer sensor+ sensor- remove', `F1 e.product === pid follows a product: transfer, eye ON, eye OFF, remove · ${life.join(' ')}`);
  const rem = evs.filter(e => e.kind === 'remove');
  ok(rem.length > 0 && rem.every(e => e.from === b.id && e.product === e.id) && evs.filter(e => e.kind === 'sensor').every(e => e.id === eye.id && e.product), `F1 remove from Belt B, sensor events name the eye in id and the product in product · ${rem.length}`);
  // the Statistics panel's event log: a transfer row shows Belt A as item and the product's name
  const n = sim.run.events({ kind: 'transfer', names: true })[0];
  ok(n.row.item === 'Belt A' && n.row.from === 'Belt A' && n.row.to === 'Belt B' && /^Product \d+$/.test(n.row.product) && n.product === n.id, `F1 the transfer's log row: item Belt A, to Belt B, product the product's name · ${JSON.stringify(n.row)}`);
  sim.run.reset(); await tick();
}

// ======================================================================= F2
{
  sim.app.new(); await tick();
  const types = sim.line.types();
  // every param whose options are just 1 and 0: the yes / no params the exception covers
  const yn = types.flatMap(t => (t.params || []).filter(p => Array.isArray(p.options) && p.options.length === 2 && p.options.map(o => String(Array.isArray(o) ? o[0] : o.value)).sort().join() === '0,1').map(p => `${t.type}.${p.key}`));
  ok(yn.includes('conveyor.run') && yn.includes('camera.show') && yn.includes('sensor.show'), `F2 types(): run (conveyor) and show (camera, photo eye) are 1 / 0 options · ${yn.join(', ')}`);
  const preset = { conveyor: 'conv', camera: 'cam', sensor: 'eye', light: 'ring', aircyl: 'cylIso50', gripper: 'grip16', motor: 'acm075', plc: 'plcC', ipc: 'ipcBox' }; // r7: light.on + the mechanical 1 / 0 params; r9: motor.vfd, plc.psu, ipc.gpu
  const c = sim.line.add({ preset: 'conv' }), bad = [];
  for (const k of yn) {
    const [type, key] = k.split('.'); if (!preset[type]) { bad.push(`${k}: no preset to try`); continue; }
    const extra = type === 'sensor' ? { on: c.id } : type === 'camera' ? { pos: [0, 0, 1200] } : { pos: [0, 2000, 0] };
    for (const v of [true, false, 'true', '1', 2]) {
      const n0 = sim.line.list().length, x = await err(() => sim.line.add({ preset: preset[type], ...extra, params: { [key]: v } }));
      if (code(x) !== 'BAD_ARG' || !new RegExp(`${key} must be one of (1, 0|0, 1)`).test(x.message) || sim.line.list().length !== n0) bad.push(`add ${k}=${JSON.stringify(v)}: ${code(x)} ${x.message || ''}`);
    }
    const it = sim.line.add({ preset: preset[type], ...extra, params: { [key]: 0 } });
    if (sim.line.get(it.id).params[key] !== 0) bad.push(`add ${k}=0 not kept`);
    const y = await err(() => sim.line.update(it.id, { params: { [key]: true } }));
    if (code(y) !== 'BAD_ARG' || sim.line.get(it.id).params[key] !== 0) bad.push(`update ${k}=true: ${code(y)}`);
    if (sim.line.update(it.id, { params: { [key]: 1 } }).params[key] !== 1) bad.push(`update ${k}=1 not kept`);
  }
  ok(!bad.length, `F2 run / show refuse true, false, 'true', '1', 2 on add and update (BAD_ARG "must be one of 1, 0", nothing added) and take 1 / 0 · ${bad.slice(0, 4).join(' | ')}`);
  // the sentence names every such param (or says "the values sim.line.types() lists")
  const { CONVENTIONS } = await import('../src/api/conventions.js');
  const ynText = CONVENTIONS.find(([t]) => t === 'Yes / no values')[1];
  ok(yn.every(k => ynText.includes('`params.' + k.split('.')[1] + '`')) && /sim\.line\.types\(\)/.test(ynText), `F2 the exception names every 1 / 0 param (${yn.length}) and points to sim.line.types()`);
}

// ======================================================================= F3
{
  sim.line.loadSample(); await tick();
  const types = sim.line.types().map(t => t.type), all = sim.line.list(), bad = [];
  for (const t of [...types, 'custom']) {
    const x = await err(() => sim.line.list({ type: t }));
    if (code(x) !== 'resolved' || !x.ok.every(i => i.type === t) || x.ok.length !== all.filter(i => i.type === t).length) bad.push(`${t}: ${code(x)} ${x.message || ''}`);
  }
  ok(!bad.length, `F3 line.list({ type }) works for every type of types() and custom, and lists only that type · ${types.length + 1} types ${bad.join(' | ')}`);
  // C107: a type that is not one (a typo, or a preset name such as 'eye' / 'cam') gives [] instead of BAD_ARG, while
  // sim.run.events({ kind }) refuses an unknown kind; the sample line has a photo eye and a camera
  const y = await err(() => sim.line.list({ type: 'eye' })), y2 = await err(() => sim.line.list({ type: 'conveyer' }));
  const k = await err(() => sim.run.events({ kind: 'robot' }));
  ok(code(k) === 'BAD_ARG' && code(y) === 'BAD_ARG' && /sensor/.test(y.message) && /pusher/.test(y.message) && code(y2) === 'BAD_ARG', `C107 line.list with a type that is not one ('eye', 'conveyer') is BAD_ARG naming the types, as run.events refuses an unknown kind · run.events ${code(k)}; list 'eye' ${code(y)} ${JSON.stringify(y.ok)}, 'conveyer' ${code(y2)} ${JSON.stringify(y2.ok)}`);
}

// ======================================================================= F4
{
  const labels = ['Triggered (index on Line Logic)', 'Triggered (Go to A / B on Line Logic)', 'Every N-th product is NG'];
  sim.help.open('line'); await tick();
  const box = d.querySelector('#help'), txt = box ? box.textContent : '';
  const rows = [...(box ? box.querySelectorAll('tr') : [])].map(r => r.textContent);
  const rowOf = n => rows.find(r => r.startsWith(n)) || '';
  ok(box && !box.hidden && rowOf('Rotary Table').includes(labels[0]) && rowOf('Linear Axis').includes(labels[1]) && rowOf('Conveyor').includes(labels[2]), `F4 the Help panel's line topic shows the three labels in their rows · ${labels.map(l => txt.includes(l)).join(',')}`);
  sim.help.close(); await tick();
  const hits = ['Triggered', 'Every N-th'].map(q => sim.help.search(q).map(h => h.id || h.topic));
  ok(hits.every(h => h.includes('line')), `F4 help.search finds the line topic for Triggered and Every N-th · ${JSON.stringify(hits)}`);
}

// ======================================================================= C104
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
sim.app.new(); await tick(); add('Mine'); await tick();
{
  // 'change': handler 1 makes a change the first time (re-entrant) and adds handler 5; handler 2 throws; handler 3
  // removes handler 4 on the second change. Every handler sees the revs in order, the same ones.
  const seen = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  let did = false, rm = null;
  const h5 = e => seen[5].push(e.rev);
  const h1 = e => { seen[1].push(e.rev); if (!did) { did = true; sim.app.on('change', h5); add('Reentrant'); } };
  const h2 = e => { seen[2].push(e.rev); throw new Error('h2'); };
  const h3 = e => { seen[3].push(e.rev); if (seen[3].length === 2) rm(); };
  const h4 = e => seen[4].push(e.rev);
  const offs = [h1, h2, h3, h4].map(h => sim.app.on('change', h)); rm = offs[3];
  add('X1'); await tick(); add('X2'); await tick(); add('X3'); await tick();
  offs.forEach(f => f()); sim.app.off('change', h5);
  const inc = a => a.every((r, i) => !i || r > a[i - 1]);
  ok(seen[1].length === 4 && [1, 2, 3].every(k => seen[k].join() === seen[1].join()) && inc(seen[1]), `C104 a change made from a 'change' handler: every handler sees the same revs, in order · ${seen[1].join(',')} | ${seen[2].join(',')} | ${seen[3].join(',')}`);
  ok(seen[4].join() === seen[1].slice(0, 1).join() && seen[5].join() === seen[1].join(), `C104 a handler removed while an event is delivered gets nothing after; one added gets that event and the rest · 4: ${seen[4].join(',')} 5: ${seen[5].join(',')}`);
  ok(names() === 'Mine,Reentrant,X1,X2,X3' || names() === 'Mine,X1,Reentrant,X2,X3', `the re-entrant add happened once · ${names()}`);
  sim.app.new(); await tick(); add('Mine'); await tick();
}
{
  // two 'end' handlers both start a batch from the first end: the second joins the first (one more start / end only)
  const L = [[], [], []], ps = [];
  let fired = 0;
  const starter = tag => e => { if (e.state === 'end' && e.seq === s0 + 2 && fired < 2) { fired++; const p = sim.app.batch(async () => { add(tag); await tick(100); }); p.catch(() => { }); ps.push(p); } };
  const s0 = await new Promise(r => { const off = sim.app.on('batch', e => { off(); r(e.seq - 1); }); sim.app.batch(() => { }); });
  await tick();
  const fA = starter('A'), fB = starter('B'), offs = [...L.map(a => sim.app.on('batch', e => a.push(`${e.state}#${e.seq - s0}`))), sim.app.on('batch', fA), sim.app.on('batch', fB)];
  await sim.app.batch(async () => { add('Z'); await tick(30); });
  await Promise.allSettled(ps); await tick(50);
  offs.forEach(f => f());
  ok(fired === 2 && L.every(a => a.join(' ') === L[0].join(' ')) && L[0].join(' ') === 'start#2 end#2 start#3 end#3', `C104 two 'end' handlers start a batch each: the second joins the first, every listener sees start end start end · ${L.map(a => a.join(' ')).join(' | ')}`);
  ok(names() === 'Mine,Z,A,B', `both handlers' changes are in the document · ${names()}`);
  sim.app.undo(); await tick();
  ok(names() === 'Mine,Z', `one undo takes back the batch the handlers made (A and B together) · ${names()}`);
  sim.app.undo(); await tick();
}
{
  // a 'start' handler that changes the document: delivered while the batch works, its change joins the batch (taken
  // back when it fails), also for a batch with an async fn started from an 'end' handler (its start comes queued, the
  // batch still working); a batch with a sync fn started from an 'end' handler has ended before its start is delivered
  // (one event at a time): its start and end then both come after, in order
  const base = names(), seen = [];
  const hs = e => { seen.push(`${e.state}:${sim.app.state().batch}`); if (e.state === 'start') add('FromStart' + e.seq); };
  const off = sim.app.on('batch', hs);
  const x = await err(() => sim.app.batch(() => { add('Bad1'); throw new Error('b1'); }));
  await tick(30);
  const after1 = names();
  let p2 = null; const he = e => { if (e.state === 'end' && !p2) { p2 = sim.app.batch(async () => { add('Bad2'); await tick(20); throw new Error('b2'); }); p2.catch(() => { }); } };
  const off2 = sim.app.on('batch', he);
  await sim.app.batch(() => { add('Good'); });
  const y = await err(() => p2); await tick(30);
  off2();
  ok(code(x) === 'Error:b1' && after1 === base && code(y) === 'Error:b2' && new RegExp(`^${base},FromStart\\d+,Good$`).test(names()), `C104 a 'start' handler's change joins the batch: taken back when it fails (a direct batch, an async batch started from an 'end' handler), kept with Good · ${after1} → ${names()}`);
  sim.app.undo(); await tick();
  // sync fn from an 'end' handler: start and end both delivered after it ended, in order, to every listener
  const L = [[], []], offs = L.map(a => sim.app.on('batch', e => a.push(`${e.state}#${e.seq}:${sim.app.state().batch}`)));
  let p3 = null; const hf = e => { if (e.state === 'end' && !p3) { p3 = sim.app.batch(() => { add('Sync'); }); } };
  const off3 = sim.app.on('batch', hf);
  await sim.app.batch(() => { add('First'); }); await p3; await tick(30);
  off3(); offs.forEach(f => f()); off();
  const st = L[0].map(s => s.split('#')[0]);
  ok(L[0].join() === L[1].join() && st.join(' ') === 'start end start end' && /^end#\d+:false$/.test(L[0][3]), `C104 a sync batch started from an 'end' handler: its start and end come after, in order, the same for every listener · ${L[0].join(' ')}`);
  sim.app.undo(); await tick(); sim.app.undo(); await tick();
  ok(names() === base, `back to the start · ${names()}`);
}
{
  // 'event': an 'event' handler advances the run once (re-entrant); three listeners see the same stream
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv', params: { L: 1000, v: 200, feed: 1, end: 'remove' } });
  sim.line.add({ preset: 'eye', on: c.id });
  const L = [[], [], []]; let nested = 0;
  const offs = [sim.app.on('event', e => { L[0].push(strip(e)); if (e.kind === 'sensor' && !nested) { nested = 1; sim.run.advance(0.5); } }), ...L.slice(1).map(a => sim.app.on('event', e => a.push(strip(e))))];
  sim.run.advance(10); await tick();
  offs.forEach(f => f());
  const all = sim.run.events().map(strip);
  ok(nested === 1 && L.every(a => a.join('\n') === L[0].join('\n')) && L[0].length === all.length && [...L[0]].sort().join('\n') === [...all].sort().join('\n'), `C104 an 'event' handler that advances the run: every listener gets the same events in the same order, each event of run.events() once · ${L.map(a => a.length).join('/')} vs ${all.length}`);
  // C105: an inspect made by sim.run.trigger is in run.events() but never reaches an 'event' listener
  sim.run.reset(); await tick();
  const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200], params: { trig: 'logic' } });
  sim.run.advance(1); await tick();
  const got = []; const off = sim.app.on('event', e => got.push(e));
  sim.run.trigger(cam.id); await tick(); sim.run.advance(0.1); await tick(50); off();
  const ins = sim.run.events({ kind: 'inspect' });
  ok(ins.length === 1 && got.filter(e => e.kind === 'inspect').length === 1, `C105 the inspect made by sim.run.trigger reaches 'event' listeners, as run.events() lists it · run.events ${ins.length}, listener ${got.filter(e => e.kind === 'inspect').length}`);
  sim.run.reset(); await tick();
}

// ======================================================================= S10
const stopBtn = () => d.querySelector('#agentStop');
const STOP_RE = full => new RegExp(`^${full.replace(/\./g, '\\.')}: refused, nothing changed: a batch is being stopped and taken back \\(the person at the app pressed Stop\\)\\. From that batch's fn: stop working \\(its signal is aborted\\) and do not retry as it is\\. From any other client: try again when sim\\.app\\.state\\(\\)\\.batch is false`);
{
  sim.app.new(); await tick(); add('Mine'); await tick();
  const c = sim.line.add({ preset: 'conv', name: 'C' }); await tick();
  let own = null, x = null;
  const p = sim.app.batch(async ({ signal }) => {
    add('W0'); await sim.app.batch(async () => { await forever(); }).catch(() => { });
    // never reached: the nested batch waits for good
    void signal;
  });
  p.catch(e => { x = e; });
  // fn's own later call, made after the stop (a timer the fn set up)
  await tick(400); const t0 = Date.now(); click(stopBtn()); await tick(80);
  own = await err(() => add('OwnLate'));
  const errs = []; const offE = sim.app.on('error', e => errs.push(e));
  const calls = {
    'sim.line.update': () => sim.line.update(c.id, { name: 'C2' }), 'sim.line.remove': () => sim.line.remove(c.id),
    'sim.logic.add': () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: c.id, run: true }] }),
    'sim.run.advance': () => sim.run.advance(1), 'sim.app.select': () => sim.app.select(c.id), 'sim.line.list': () => sim.line.list(),
    'sim.help.topic': () => sim.help.topic('line'), 'sim.app.batch': () => sim.app.batch(() => add('B')),
  };
  const res = {}, sync = {};
  for (const [k, f] of Object.entries(calls)) { let threw = false, r; try { r = f(); } catch (e) { threw = true; r = e; } sync[k] = threw ? 'threw' : (r && typeof r.then === 'function' ? 'promise' : 'value'); res[k] = threw ? r : await err(() => r); }
  // reads keep working in the window
  const reads = { state: sim.app.state().batch, version: typeof sim.app.version(), describe: sim.describe('line.add').length };
  const offR = sim.app.on('change', () => { }); offR();
  const inWindow = !x && sim.app.state().batch === true;
  await H.until(() => x, 15000); const took = (Date.now() - t0) / 1000; await tick(50); offE();
  const bad = Object.entries(res).filter(([k, r]) => code(r) !== 'ABORTED' || !r.details || r.details.stopping !== true || r.details.retry !== false || !STOP_RE(k).test(r.message)).map(([k, r]) => `${k}: ${code(r)} ${r.message}`);
  ok(inWindow && !bad.length, `S10 in the stop window every non-read call (update, remove, logic.add, run.advance, select, line.list, help.topic, batch) is ABORTED, stopping, retry false, with the message for any caller · ${bad.slice(0, 3).join(' | ')}`);
  ok(sync['sim.app.batch'] === 'promise' && Object.entries(sync).filter(([k]) => k !== 'sim.app.batch').every(([, v]) => v === 'threw'), `S10 a sync call throws, an async one (batch) rejects its Promise · ${JSON.stringify(sync)}`);
  ok(code(own) === 'ABORTED' && own.details.stopping === true && STOP_RE('sim.line.add').test(own.message), `S10 the stopped batch's own fn calling in the window gets the same message (its part: stop working) · ${own.message}`);
  ok(reads.state === true && ['object', 'string'].includes(reads.version) && reads.describe === 1, `S10 reads work in the window (state, version, describe, on / off) · ${JSON.stringify(reads)}`);
  ok(errs.length >= Object.keys(calls).length && errs.every(e => e.code === 'ABORTED' && e.source === 'api'), `S10 each refused call fires 'error' with code ABORTED · ${errs.length}`);
  ok(code(x) === 'ABORTED' && !x.details.stopping && took < 11.5 && names() === 'Mine,C' && sim.line.get(c.id).name === 'C' && !sim.logic.list().length, `S10 the window lasts at most about 10 s (${took.toFixed(1)} s), and nothing of the refused calls stayed · ${names()}`);
  const again = await err(() => sim.line.update(c.id, { name: 'C2' }));
  ok(code(again) === 'resolved' && sim.line.get(c.id).name === 'C2', `S10 once state().batch is false the same call works · ${code(again)}`);
}
{
  // TIMEOUT window in the Part environment: a Part call (async) from another client
  await sim.part.open(); await tick(); await sim.part.new({ name: 'S10' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [20, 10] }] });
  const p = sim.app.batch(async () => { await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 5 }); await sim.app.batch(async () => { await forever(); }).catch(() => { }); }, { timeout: 1.5 });
  let x = null; p.catch(e => { x = e; });
  await H.until(() => sim.part.get().features.length === 2, 10000); await H.until(() => !sim.app.state().batch || x || false, 2500);
  const y = sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'circle', c: [5, 5], r: 2 }] });
  const isP = y && typeof y.then === 'function', yy = await err(() => y);
  const z = await err(() => sim.part.get());
  await H.until(() => x, 15000); await tick(50);
  const msg = yy.message || '';
  ok(isP && code(yy) === 'TIMEOUT' && yy.details.stopping === true && /^sim\.part\.addSketch: refused, nothing changed: a batch is being stopped and taken back \(it took longer than its time limit\)/.test(msg), `S10 a Part call in a TIMEOUT window: a rejected Promise, TIMEOUT, stopping, "it took longer than its time limit" · ${isP} ${code(yy)} ${msg}`);
  ok(code(z) === 'TIMEOUT' && z.details.stopping === true, `S10 sim.part.get in the window is refused too (only state, version, describe, on, off are reads) · ${code(z)}`);
  ok(code(x) === 'TIMEOUT' && sim.part.get().features.length === 1, `S10 the batch's extrude is taken back · ${sim.part.get().features.map(f => f.name).join(',')}`);
}

// ======================================================================= S9
{
  await sim.part.new({ name: 'S9' }); await tick();
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
  const fil = await sim.part.addFeature({ type: 'fillet', refs: [(await sim.part.edges({ type: 'line' })).find(e => e.a[0] === 0 && e.a[1] === 0 && e.b[2] === 10).ref], r: 1 });
  const ch = await sim.part.addFeature({ type: 'chamfer', refs: [(await sim.part.edges({ type: 'line' })).find(e => e.a[0] === 0 && Math.abs(e.a[1] - 40) < 1e-6 && e.b[2] === 10).ref], d: 1 });
  const skr = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'rect', p1: [70, 0], p2: [80, 10] }, { type: 'line', a: [100, -10], b: [100, 30], construction: true }] });
  const rv = await sim.part.addFeature({ type: 'revolve', sketch: skr.id, axis: sim.part.sketch(skr.id).entities.find(e => e.construction).id, ang: 90 });
  const sk2 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [10, 10], r: 3 }] });
  const cut = await sim.part.addFeature({ type: 'cut', sketch: sk2.id, end: 'through', both: true });
  const skc = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'rect', p1: [40, 6], p2: [44, 10] }, { type: 'line', a: [30, -10], b: [30, 30], construction: true }] });
  const rc = await sim.part.addFeature({ type: 'rcut', sketch: skc.id, axis: sim.part.sketch(skc.id).entities.find(e => e.construction).id, ang: 360 });
  const top = (await sim.part.faces({ normal: [0, 0, 1] })).find(f => Math.abs(f.ref.p[2] - 10) < 1e-6);
  const hole = await sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[30, 30, 10]], dia: 4, end: 'through' });
  const lp = await sim.part.addFeature({ type: 'lpattern', feats: [cut.id], dir: 'X', n: 2, d: 8, dir2: 'Y', n2: 2, d2: 6 });
  const cp = await sim.part.addFeature({ type: 'cpattern', feats: [hole.id], axis: 'Z', n: 2, ang: 360, equal: true });
  const mi = await sim.part.addFeature({ type: 'mirror', feats: [cut.id], plane: 'YZ' });
  const sk3 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [50, 30], r: 3 }] });
  const top2 = (await sim.part.faces({ normal: [0, 0, 1] })).find(f => Math.abs(f.ref.p[2] - 10) < 1e-6);
  const up = await sim.part.addFeature({ type: 'cut', sketch: sk3.id, end: 'upto', face: top2.ref, flip: true });
  const feats = { extrude: ex, cut, revolve: rv, rcut: rc, fillet: fil, chamfer: ch, hole, lpattern: lp, cpattern: cp, mirror: mi };
  ok(Object.values(feats).every(f => f && f.ok) && up.ok, `S9 a part with every feature kind · ${Object.entries(feats).map(([k, f]) => k + ':' + (f && f.ok)).join(' ')}`);
  const FIELDS = {
    extrude: ['sketch', 'end', 'd', 'flip', 'both', 'face'], cut: ['sketch', 'end', 'd', 'flip', 'both', 'face'],
    revolve: ['sketch', 'axis', 'ang', 'flip', 'mid'], rcut: ['sketch', 'axis', 'ang', 'flip', 'mid'],
    fillet: ['refs', 'r'], chamfer: ['refs', 'd', 'd2'],
    hole: ['face', 'pts', 'holeType', 'dia', 'end', 'depth', 'tip', 'cbDia', 'cbDepth', 'csDia', 'csAng'],
    lpattern: ['feats', 'dir', 'flip', 'n', 'd', 'dir2', 'flip2', 'n2', 'd2'], cpattern: ['feats', 'axis', 'n', 'ang', 'equal'], mirror: ['feats', 'plane'],
  };
  const BOOLS = ['flip', 'both', 'mid', 'flip2', 'equal'], CLEARED = ['face@extrude', 'face@cut', 'dir2@lpattern'], LISTS = ['refs', 'feats', 'pts'];
  const json = () => JSON.stringify(S.part.feats);
  const bad = [], seen = { must: 0, keep: 0, list: 0 };
  for (const [kind, fields] of Object.entries(FIELDS)) for (const k of fields) {
    if (CLEARED.includes(`${k}@${kind}`)) continue;
    const id = feats[kind].id, j0 = json(), r0 = sim.app.state().rev, u0 = S.pe.undo.length;
    const r = await err(() => sim.part.updateFeature(id, { [k]: null })); await tick();
    if (BOOLS.includes(k)) { seen.keep++; if (code(r) !== 'resolved' || json() !== j0) bad.push(`${kind}.${k}: ${code(r)} ${r.message || ''}${json() !== j0 ? ' [changed]' : ''}`); continue; }
    const same = json() === j0 && sim.app.state().rev === r0 && S.pe.undo.length === u0 && !S.pe.dlg;
    if (LISTS.includes(k)) { seen.list++; if (code(r) !== 'BAD_ARG' || !same) bad.push(`${kind}.${k}: ${code(r)} ${r.message || ''}`); continue; }
    seen.must++;
    if (code(r) !== 'BAD_ARG' || !same || !r.message.startsWith(`sim.part.updateFeature: patch.${k} can not be null: a `) || !/always has one\. Give .*, or leave \w+ out to keep what it has\./.test(r.message)) bad.push(`${kind}.${k}: ${code(r)} ${r.message || ''}${same ? '' : ' [changed]'}`);
  }
  ok(!bad.length && seen.must === 34 && seen.keep === 11 && seen.list === 6, `S9 null for every field of every feature kind: the ones it always has BAD_ARG "can not be null" (${seen.must}), yes / no left as they are (${seen.keep}), refs / feats / pts BAD_ARG (${seen.list}); nothing changed, no Undo step, no PropertyManager left open · ${bad.slice(0, 5).join(' | ')}`);
  // face: null on an up-to cut: the PropertyManager asks for a face (REFUSED, nothing changed); with end through it clears
  const j0 = json(), a = await err(() => sim.part.updateFeature(up.id, { face: null }));
  const j1 = json(), b = await err(() => sim.part.updateFeature(up.id, { face: null, end: 'through' }));
  const uf = S.part.feats.find(f => f.id === up.id);
  ok(code(a) === 'REFUSED' && /face/i.test(a.message) && j1 === j0 && !S.pe.dlg && code(b) === 'resolved' && uf.end === 'through' && !uf.face, `S9 face: null on an up-to cut is REFUSED (it needs one) and changes nothing; with end 'through' it clears the face · ${code(a)} ${a.message} / ${code(b)}`);
  // dir2: null then dir2 back: Direction 2 off then on again with its count and spacing
  const c1 = await err(() => sim.part.updateFeature(lp.id, { dir2: null })), l1 = { ...S.part.feats.find(f => f.id === lp.id) };
  const c2 = await err(() => sim.part.updateFeature(lp.id, { dir2: 'Y' })), l2 = S.part.feats.find(f => f.id === lp.id);
  ok(code(c1) === 'resolved' && !l1.dir2 && code(c2) === 'resolved' && l2.dir2 === 'Y' && l2.n2 === 2 && l2.d2 === 6 && l2.ok !== false, `S9 dir2: null turns Direction 2 off, dir2: 'Y' turns it on again · ${JSON.stringify([l1.dir2, l2.dir2, l2.n2, l2.d2])}`);
  // an extrude's face: null on a blind extrude changes nothing that shows
  const e1 = await err(() => sim.part.updateFeature(ex.id, { face: null }));
  ok(code(e1) === 'resolved' && S.part.feats.find(f => f.id === ex.id).d === 10, `S9 face: null on a blind extrude is accepted (nothing to clear) · ${code(e1)}`);
  // addFeature with null for every optional field gives the same feature as with them left out
  const sk4 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [50, 10], r: 2 }] });
  const strip2 = f => JSON.stringify({ ...f, id: 0, name: 0 });
  const bases = {
    cut: { sketch: sk4.id, end: 'through' }, hole: { face: top2.ref, pts: [[45, 25, 10]], dia: 3, end: 'through' },
    lpattern: { feats: [cut.id], dir: 'Y', n: 2, d: 5 }, cpattern: { feats: [hole.id], axis: 'Z', n: 3 },
  };
  const diff = [];
  for (const [kind, base] of Object.entries(bases)) {
    const nulls = Object.fromEntries(FIELDS[kind].filter(k => !(k in base)).map(k => [k, null]));
    const a1 = await err(() => sim.part.addFeature({ type: kind, ...base, ...nulls }));
    const fa = a1.ok ? strip2(S.part.feats.find(f => f.id === a1.ok.id)) : code(a1) + a1.message;
    if (a1.ok) await sim.part.removeFeature(a1.ok.id);
    const a2 = await err(() => sim.part.addFeature({ type: kind, ...base }));
    const fb = a2.ok ? strip2(S.part.feats.find(f => f.id === a2.ok.id)) : code(a2) + a2.message;
    if (a2.ok) await sim.part.removeFeature(a2.ok.id);
    if (fa !== fb) diff.push(`${kind}: ${fa} ≠ ${fb}`);
  }
  ok(!diff.length, `S9 addFeature with null for every optional field = the fields left out (cut, hole, lpattern, cpattern) · ${diff.join(' | ')}`);
  // C106: patch.type is not the feature's type: updateFeature changes nothing and still resolves
  const j2 = json(), t1 = await err(() => sim.part.updateFeature(ex.id, { type: 'cut' })), t2 = await err(() => sim.part.updateFeature(hole.id, { type: 'fillet', dia: 5 }));
  const hf = S.part.feats.find(f => f.id === hole.id);
  ok(code(t1) === 'BAD_ARG' && code(t2) === 'BAD_ARG' && hf.dia === 4, `C106 updateFeature with a patch.type that is not the feature's (extrude → cut, hole → fillet) is BAD_ARG, not a silent success that ignores it · ${code(t1)} ${t1.message || JSON.stringify(t1.ok)} / ${code(t2)} dia ${hf.dia} ${j2 === json() ? '(nothing changed)' : ''}`);
  const t3 = await err(() => sim.part.updateFeature(ex.id, { type: 'extrude', d: 11 }));
  ok(code(t3) === 'resolved' && S.part.feats.find(f => f.id === ex.id).d === 11, `C106 its own type in the patch is fine · ${code(t3)}`);
  await sim.part.close(); await tick();
}

// ======================================================================= docs
{
  const md = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8');
  ok(/so e\.product === pid follows one product/.test(md) && /patch\.sketch can not be null|\{ sketch: null \}/.test(md), 'docs/API.md: product on every event about a product; null in a patch');
  ok(/'event' \(an event of the run, as sim\.run\.events\(\) lists them/.test(sim.describe('app.on')[0].summary), "describe('app.on'): 'event' is an event of the run as run.events() lists them (what C105 checks)");
}
ok(unhandled.length === 0, `no unhandled rejections · ${unhandled.join(' | ')}`);
H.end();
