// Agent B round 16 — fixes of C105, C106, C107 and the docs, with variations:
// C105: one path for the run's events: every event run.events() lists reaches 'event' listeners, whoever made it
//     (sim.run.trigger's inspect right when the call ends, a direct call into the World at the end of the next API call,
//     a fire's reject, the station example's steps), each once and in order, also with several listeners, a re-entrant
//     handler that triggers from an 'event', after a Reset (a new run starts a new stream), and a listener added later
//     gets nothing from before it listened;
// C106: updateFeature with a patch.type other than the feature's is BAD_ARG for each kind, nothing changes (features,
//     rev, Undo depth, no PropertyManager left open); its own type and type: null are accepted;
// C107: list filters with an unknown value are BAD_ARG naming the allowed values (line.list type, a preset id hinted;
//     part.faces / edges type, before any wait); valid values work; mates.list({ item }) with no such component is
//     NOT_FOUND (as mates.dof);
// docs: describe('app.on') says when 'event' is delivered; describe's namespace null documented; CONVENTIONS list
//     filters; docs/API.md.
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const tick = (ms = 20) => H.sleep(ms);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x && x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const strip = e => JSON.stringify(e);
const { STATION_EXAMPLE } = await import('../src/help/content.js');

// ======================================================================= C105
{
  const setup = STATION_EXAMPLE.replace(/sim\.run\.advance\(30\);[\s\S]*$/, '');
  new w.Function('sim', setup)(sim); await tick();
  const cam = sim.line.list({ type: 'camera' })[0], pusher = sim.line.list({ type: 'pusher' })[0];
  sim.run.advance(2); await tick();
  const L = [[], [], []], offs = L.map(a => sim.app.on('event', e => a.push(e)));
  const n0 = sim.run.events().length;
  // the inspect of sim.run.trigger reaches every listener right when the call ends (no advance needed)
  const r = sim.run.trigger(cam.id);
  const ins = sim.run.events({ kind: 'inspect' }).pop();
  ok(L.every(a => a.length === 1 && a[0].kind === 'inspect' && a[0].id === cam.id && a[0].result === r.result && strip(a[0]) === strip(ins)), `C105 sim.run.trigger: its inspect reaches every listener when the call ends, as run.events() lists it · ${L.map(a => a.map(e => e.kind).join(',')).join(' / ')}`);
  // a fire: its reject comes in a later step and reaches the listeners then
  const fired = sim.run.fire(pusher.id); sim.run.advance(3); await tick();
  // a direct call into the World (not through the API): the next API call sends it
  const camIt = S.doc.items.find(i => i.id === cam.id);
  w.__app.world.triggerCamera(camIt); const before = L[0].length;
  sim.app.state();
  ok(L[0].length === before + 1 && L[0][L[0].length - 1].kind === 'inspect', `C105 an event made by a direct call into the World reaches the listeners at the end of the next API call · ${before} → ${L[0].length}`);
  sim.run.advance(5); await tick();
  const evs = sim.run.events().slice(n0).map(strip);
  ok(typeof fired === 'boolean' && L.every(a => a.map(strip).join('\n') === evs.join('\n')), `C105 every listener got exactly the events of run.events() made since it listened, each once, in order · ${L.map(a => a.length).join('/')} vs ${evs.length}`);
  ok(new Set(L[0].map(strip)).size === L[0].length, 'C105 no event is sent twice');
  offs.forEach(f => f());
  // a listener added later gets nothing from before it listened, even events nobody has sent yet
  w.__app.world.triggerCamera(camIt); const preI = w.__app.world.events.length - 1, pre = w.__app.world.events[preI], preT = Math.round(pre.t * 1000) / 1000;
  const late = []; const offLate = sim.app.on('event', e => late.push(e));
  sim.run.advance(0.5); await tick();
  ok(pre.kind === 'inspect' && !late.some(e => e.kind === 'inspect' && e.t === preT) && late.map(strip).join('\n') === sim.run.events().slice(preI + 1).map(strip).join('\n'), `C105 a listener added later does not get the events made before it listened (one nobody was sent yet included) · ${late.map(e => e.kind).join(',')}`);
  offLate();
  // a re-entrant handler: an 'event' handler that triggers the camera on each eye ON; two listeners see the same, once
  const A = [], B = []; let k = 0;
  const offA = sim.app.on('event', e => { A.push(strip(e)); if (e.kind === 'sensor' && e.on && k < 3) { k++; sim.run.trigger(cam.id); } });
  const offB = sim.app.on('event', e => B.push(strip(e)));
  const m0 = sim.run.events().length;
  sim.run.advance(20); await tick();
  offA(); offB();
  const all = sim.run.events().slice(m0).map(strip);
  ok(k === 3 && A.join('\n') === B.join('\n') && A.length === all.length && [...A].sort().join('\n') === [...all].sort().join('\n'), `C105 an 'event' handler that calls sim.run.trigger: every listener gets each event of run.events() once, in the same order · ${k} triggers, ${A.length}/${B.length} vs ${all.length}`);
  // after a Reset the next run's events are a new stream: the listener gets them all, from the start
  sim.run.reset(); await tick();
  const R2 = []; const offR = sim.app.on('event', e => R2.push(strip(e)));
  sim.run.advance(1); sim.run.trigger(cam.id); sim.run.advance(6); await tick(); offR();
  const all2 = sim.run.events().map(strip);
  ok(R2.length === all2.length && R2.join('\n') === all2.join('\n') && all2.length > 0, `C105 after a Reset the new run's events all reach the listener, from its first one · ${R2.length} vs ${all2.length}`);
  // the play loop (frames): events made while the run plays reach the listener too
  sim.run.reset(); await tick();
  const P = []; const offP = sim.app.on('event', e => P.push(strip(e)));
  sim.run.advance(0.2); sim.run.trigger(cam.id); sim.run.advance(4); await tick(); offP();
  ok(P.join('\n') === sim.run.events().map(strip).join('\n'), `C105 advance, trigger, advance: the listener's stream is run.events() · ${P.length}`);
  sim.run.reset(); await tick();
}

// ======================================================================= C107
{
  const t1 = await err(() => sim.line.list({ type: 'eye' })), t2 = await err(() => sim.line.list({ type: 'conveyer' })), t3 = await err(() => sim.line.list({ type: '' }));
  ok(code(t1) === 'BAD_ARG' && /sensor/.test(t1.message) && /pusher/.test(t1.message) && /custom/.test(t1.message) && /preset id: its type is 'sensor'/.test(t1.message), `C107 line.list({ type: 'eye' }): BAD_ARG naming the types and that 'eye' is a preset id of a sensor · ${t1.message}`);
  ok(code(t2) === 'BAD_ARG' && /conveyor/.test(t2.message) && !/preset id/.test(t2.message) && code(t3) === 'BAD_ARG', `C107 a typo and '' are BAD_ARG · ${t2.message}`);
  const types = sim.line.types().map(t => t.type).concat('custom'), bad = [];
  for (const t of types) { const x = await err(() => sim.line.list({ type: t })); if (!x.ok || x.ok.some(i => i.type !== t)) bad.push(`${t}: ${code(x)}`); }
  ok(!bad.length && sim.line.list({ type: null }).length === sim.line.list().length, `C107 every type of types() and custom still lists; type null = left out · ${bad.join(' | ')}`);
  const conv = sim.line.list({ type: 'conveyor' })[0];
  const m1 = await err(() => sim.mates.list({ item: 'nope' })), m2 = await err(() => sim.mates.list({ item: conv.id }));
  ok(code(m1) === 'NOT_FOUND' && Array.isArray(m2.ok), `C107 mates.list({ item }) with no such component is NOT_FOUND (as mates.dof), a real one lists · ${code(m1)} ${m1.message}`);
  const rk = await err(() => sim.run.events({ kind: 'robot' }));
  ok(code(rk) === 'BAD_ARG', 'C107 run.events with an unknown kind stays BAD_ARG');
}
{
  await sim.part.open(); await tick(); await sim.part.new({ name: 'C107' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 20] }, { type: 'circle', c: [20, 10], r: 4 }] });
  await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
  const f1 = await err(() => sim.part.faces({ type: 'planar' })), e1 = await err(() => sim.part.edges({ type: 'lines' }));
  ok(code(f1) === 'BAD_ARG' && /"plane", "cylinder", "cone", "other"/.test(f1.message), `C107 part.faces({ type: 'planar' }) is BAD_ARG naming plane, cylinder, cone, other · ${f1.message}`);
  ok(code(e1) === 'BAD_ARG' && /"line", "circle", "curve"/.test(e1.message), `C107 part.edges({ type: 'lines' }) is BAD_ARG naming line, circle, curve · ${e1.message}`);
  const fp = await sim.part.faces({ type: 'plane' }), fc = await sim.part.faces({ type: 'cylinder' }), el = await sim.part.edges({ type: 'line' }), ec = await sim.part.edges({ type: 'circle' });
  ok(fp.length === 6 && fp.every(f => f.type === 'plane') && fc.length === 1 && el.length >= 12 && el.every(e => e.type === 'line') && ec.length >= 2 && ec.every(e => e.type === 'circle'), `C107 the valid types still filter · planes ${fp.length}, cylinders ${fc.length}, lines ${el.length}, circles ${ec.length}`);
  const fn = await sim.part.faces({ type: null }), fa = await sim.part.faces();
  ok(fn.length === fa.length, 'C107 faces({ type: null }) = left out');

  // ===================================================================== C106
  const ex = sim.part.get().features.find(f => f.type === 'extrude');
  const top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];
  const hole = await sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[8, 8, 10]], dia: 4, end: 'through' });
  const fil = await sim.part.addFeature({ type: 'fillet', refs: [el.find(e => e.a[2] === 10 && e.b[2] === 10).ref], r: 1 });
  const json = () => JSON.stringify(S.part.feats), rev = () => sim.app.state().rev;
  const j0 = json(), r0 = rev();
  const bad = [];
  for (const [f, t] of [[ex, 'cut'], [ex, 'revolve'], [hole, 'fillet'], [fil, 'chamfer'], [fil, 'extrude'], [ex, 'Extrude'], [ex, 'sketch']]) {
    const x = await err(() => sim.part.updateFeature(f.id, { type: t, ...(t === 'fillet' ? { dia: 5 } : {}) }));
    if (code(x) !== 'BAD_ARG' || !/patch\.type can not change a feature's type/.test(x.message) || !x.message.includes(f.name)) bad.push(`${f.name} → ${t}: ${code(x)} ${x.message || ''}`);
  }
  ok(!bad.length, `C106 a patch.type other than the feature's is BAD_ARG for each kind tried (extrude → cut / revolve, hole → fillet, fillet → chamfer / extrude, 'Extrude', 'sketch') · ${bad.join(' | ')}`);
  ok(json() === j0 && rev() === r0 && !S.pe.dlg, `C106 nothing changed: the same features, rev, no PropertyManager open · ${rev()} vs ${r0}`);
  const x1 = await err(() => sim.part.updateFeature(ex.id, { type: 'cut' }));
  ok(/Boss-Extrude1 is an extrude, not "cut"/.test(x1.message) && /removeFeature/.test(x1.message) && /addFeature/.test(x1.message), `C106 the message names the feature's type and what to do · ${x1.message}`);
  const y1 = await err(() => sim.part.updateFeature(ex.id, { type: 'extrude', d: 12 })), y2 = await err(() => sim.part.updateFeature(hole.id, { type: null, dia: 5 })), y3 = await err(() => sim.part.updateFeature(fil.id, { type: 'fillet', r: 1.5 }));
  ok(code(y1) === 'resolved' && code(y2) === 'resolved' && code(y3) === 'resolved' && S.part.feats.find(f => f.id === ex.id).d === 12 && S.part.feats.find(f => f.id === hole.id).dia === 5 && S.part.feats.find(f => f.id === fil.id).r === 1.5, `C106 its own type and type: null are accepted and the change made · ${code(y1)} ${code(y2)} ${code(y3)}`);
  const ys = sim.part.get().features.find(f => f.id === y1.ok.id);
  ok(ys && ys.type === 'extrude', 'C106 the feature keeps its type');
  await sim.part.close(); await tick();
}

// ======================================================================= docs
{
  const on = sim.describe('app.on')[0].summary;
  ok(/'event' \(an event of the run, as sim\.run\.events\(\) lists them/.test(on) && /delivered when the call that made it ends/.test(on) && /sim\.run\.trigger \(its inspect\)/.test(on) && !/right after the simulation step that made it/.test(on), "describe('app.on'): 'event' delivered when the call that made it ends (advance / step, trigger, each frame)");
  const all = sim.describe(), top = all.filter(e => e.namespace == null);
  ok(top.length === 1 && top[0].name === 'sim.describe' && top[0].namespace === null && /null for the one top-level function, sim\.describe itself/.test(top[0].returns), `describe: the one entry with namespace null is sim.describe, and its returns says so · ${top.map(e => e.name).join(',')}`);
  ok(/opts\.type must be one of/.test(sim.describe('line.list')[0].params.find(p => p.name === 'opts.type').desc) === false && /BAD_ARG naming the types/.test(sim.describe('line.list')[0].params.find(p => p.name === 'opts.type').desc) && /another value is BAD_ARG/.test(sim.describe('part.faces')[0].params.find(p => p.name === 'opts.type').desc) && /another value is BAD_ARG/.test(sim.describe('part.edges')[0].params.find(p => p.name === 'opts.type').desc) && /NOT_FOUND/.test(sim.describe('mates.list')[0].params.find(p => p.name === 'opts.item').desc), 'describe: the list filters say what another value gives');
  ok(/a feature\\?'s type can not change, BAD_ARG/.test(sim.describe('part.updateFeature')[0].summary), 'describe(part.updateFeature): the type can not change');
  const md = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8');
  ok(/\*\*List filters\*\* take only the values their description names/.test(md) && /delivered when the call that made it ends/.test(md) && /it is `null` for `sim\.describe` itself/.test(md), 'docs/API.md: list filters, when events are delivered, describe namespace null');
  const rd = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  ok(/cả lần inspect của `sim\.run\.trigger`/.test(rd) && /không đổi được loại feature/.test(rd), 'README: events of trigger, list filters, feature type');
}
ok(!unhandled.length, `no unhandled rejection · ${unhandled.join(' | ')}`);
H.end();
