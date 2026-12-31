// Agent C (tester), round 10 fix 3 verify (1748d8e), UI + API around each claim:
// - R10-13 ✕ on the only initial step before a parallel split: Undo / Redo exact, kept through save and open, runs;
//   with a second initial step the split steps are not made Initial and the check warns (not silent);
// - R10-15 ✕ on a branch end of a three-branch parallel split: the join waits on the step before, runs, Undo / Redo;
//   a one-step branch (its step is in the split and the join) is a plain delete and its tooltip says so;
// - N2 the Cycle step deleted at a branch end passes Cycle to the step before it, Undo gives it back;
// - R10-12 the address goes with the delete in the same Undo step; rename onto the deleted tag, Undo / Redo of the
//   whole history exact; a valve made single solenoid: Undo / Redo exact; a live rename keeps its own address;
// - R10-14 save → open → save byte-identical with addresses; a chart-only line keeps PE3 / PE4 across a reopen;
// - nits: removeStep(ref, undefined / null / {}) accepted, a number refused.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, A, d } = P;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s);
const E = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const row = sid => $(`#stepTbl tr[data-step="${sid}"]`), del = sid => row(sid).querySelector('[data-sa="del"]');
const chain = c => c.trans.map(t => `${t.from.join('+')}>${t.to.join('+')}:${t.cond}`).join(' ');
const inits = c => c.steps.filter(s => s.init).map(s => s.id).join(',');
const shape = c => `${chain(c)}|${inits(c)}|${c.cycle}`;
const probs = () => sim.seq.check().flatMap(x => x.problems).map(p => `${p.level}:${p.msg}`);
const run = async (s = 12) => { await sim.run.advance(s); const st = sim.seq.state().charts.map(c => ({ n: c.cycles.n, a: c.active })); sim.run.reset(); return st; };
const eyes = () => S.doc.items.filter(i => i.type === 'sensor').map(i => { const r = sim.io.list({ item: i.id })[0]; return `${r.key}@${r.addr || '-'}`; }).join(' ');
const nEyes = (t, n) => { sim.app.new({ title: t }); const c = sim.line.add({ preset: 'conv' }); const e = []; for (let i = 0; i < n; i++) e.push(sim.line.add({ preset: 'eye', on: c.id, pos: [-300 + 200 * i, 0, 0] })); return { c, e }; };
const PAR = [
  { from: ['S0'], to: ['S1', 'S2'], cond: 'TRUE' }, { from: ['S1'], to: ['S3'], cond: 'S1.T > 1s' }, { from: ['S2'], to: ['S4'], cond: 'S2.T > 2s' },
  { from: ['S3', 'S4'], to: ['S5'], cond: 'TRUE' }, { from: ['S5'], to: ['S0'], cond: 'S5.T > 1s' }];

sim.app.new({ title: 'fix3 verify' });
const cv = sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'eye', on: cv.id });
$('#bProg').click();
// ======== R10-13
{
  const p = sim.seq.add({ name: 'par', steps: [{}, {}, {}, {}, {}, {}], trans: PAR }); A.progDock.refreshProg();
  const g = () => S.doc.prog.charts.find(c => c.tag === p.tag), b = shape(g());
  del('S0').click(); const a = shape(g());
  ok(a === 'S1>S3:S1.T > 1s S2>S4:S2.T > 2s S3+S4>S5:TRUE S5>S1+S2:S5.T > 1s|S1,S2|S1' && !probs().length, 'R10-13 (dock): ✕ on S0: S1 and S2 Initial, S5 → S1 + S2, Cycle S1 · ' + a);
  sim.app.undo(); const u = shape(g()); sim.app.redo(); const r = shape(g());
  ok(u === b && r === a, 'R10-13: Undo gives the chart back exactly, Redo the ✕ again · ' + u + ' / ' + r);
  sim.app.loadDocument(sim.app.getDocument());
  ok(shape(g()) === a, 'R10-13: saved and opened, both Initial steps kept · ' + shape(g()));
  const st = await run();
  ok(st[0].n >= 3, 'R10-13: after the reopen the chart runs its cycles (≥ 3 in 12 s) · ' + J(st));
  sim.seq.remove(g().id);
  // a second initial step in the chart: Initial is not passed on, and the check says the branch steps are unreachable
  const q = sim.seq.add({ name: 'two', steps: [{ init: true }, {}, {}, {}, {}, {}, { init: true }], trans: [...PAR, { from: ['S6'], to: ['S6'], cond: 'S6.T > 1s' }] });
  sim.seq.removeStep(q.tag + '.S0', { join: true });
  ok(inits(sim.seq.get(q.id)) === 'S6' && probs().filter(x => /cannot be reached/.test(x)).length === 5, 'R10-13 with another initial step S6: Initial not passed on, the 5 steps it cuts off are warned "cannot be reached" · ' + J(probs()));
  sim.seq.remove(q.id);
}
// ======== R10-15 three branches, one-step branch
{
  const T3 = [{ from: ['S0'], to: ['S1', 'S2', 'S3'], cond: 'TRUE' }, { from: ['S1'], to: ['S4'], cond: 'S1.T > 1s' }, { from: ['S2'], to: ['S5'], cond: 'S2.T > 1s' }, { from: ['S3'], to: ['S6'], cond: 'S3.T > 1s' },
    { from: ['S4', 'S5', 'S6'], to: ['S7'], cond: 'TRUE' }, { from: ['S7'], to: ['S0'], cond: 'S7.T > 1s' }];
  const p = sim.seq.add({ name: 'b3', steps: [{}, {}, {}, {}, {}, {}, {}, {}], trans: T3 }); A.progDock.refreshProg();
  const g = () => sim.seq.get(p.id), b = chain(g());
  ok(/join waits on S2/.test(del('S5').title), 'R10-15: ✕ on S5 (middle branch end) says the join waits on S2 · ' + del('S5').title);
  del('S5').click(); const a = chain(g());
  ok(a === 'S0>S1+S2+S3:TRUE S1>S4:S1.T > 1s S3>S6:S3.T > 1s S4+S2+S6>S7:TRUE S7>S0:S7.T > 1s' && !probs().length, 'R10-15: three branches, ✕ on S5: S4 + S2 + S6 → S7 · ' + a);
  const st = await run();
  ok(st[0].n >= 4, 'R10-15: it runs (≥ 4 cycles in 12 s) · ' + J(st));
  sim.app.undo(); const u = chain(g()); sim.app.redo();
  ok(u === b && chain(g()) === a, 'R10-15: Undo / Redo exact');
  sim.seq.remove(p.id);
  const o = sim.seq.add({ name: 'one', steps: [{}, {}, {}, {}], trans: [{ from: ['S0'], to: ['S1', 'S2'], cond: 'TRUE' }, { from: ['S1', 'S2'], to: ['S3'], cond: 'TRUE' }, { from: ['S3'], to: ['S0'], cond: 'S3.T > 1s' }] });
  A.progDock.refreshProg();
  ok(/not joined/.test(del('S1').title), 'a one-step branch (S1 in the split and the join): ✕ says not joined · ' + del('S1').title);
  del('S1').click();
  ok(chain(sim.seq.get(o.id)) === 'S0>S2:TRUE S2>S3:TRUE S3>S0:S3.T > 1s' && !probs().length, 'a one-step branch deleted: S0 → S2 → S3, no problem · ' + chain(sim.seq.get(o.id)));
  sim.seq.remove(o.id);
}
// ======== N2 at a branch end
{
  const p = sim.seq.add({ name: 'cy', steps: [{}, {}, {}, {}, {}, {}], trans: PAR }); sim.seq.update(p.id, { cycle: 'S3' }); A.progDock.refreshProg();
  del('S3').click(); const c1 = sim.seq.get(p.id).cycle; sim.app.undo();
  ok(c1 === 'S1' && sim.seq.get(p.id).cycle === 'S3', 'N2: ✕ on the Cycle step S3 (a branch end): Cycle S1 (the step before it); Undo: S3 · ' + c1);
  sim.seq.remove(p.id);
}
// ======== R10-12
{
  const { e } = nEyes('r12', 2);
  sim.io.setAddr('PE1.ON', 'I0.4'); const h0 = eyes();
  sim.line.remove(e[0].id);
  ok(J(S.doc.prog.addr) === '{}', 'R10-12: the delete drops PE1.ON\'s I0.4 at once · ' + J(S.doc.prog.addr));
  sim.app.undo();
  ok(eyes() === h0, 'R10-12: one Undo brings back the eye and its I0.4 · ' + eyes());
  sim.app.redo(); sim.io.rename(e[1].id, 'PE1'); const h2 = eyes();
  sim.app.undo(); sim.app.undo(); const back = eyes(); sim.app.redo(); sim.app.redo();
  ok(h2 === 'PE1.ON@-' && back === h0 && eyes() === h2, 'R10-12: rename onto the deleted tag: no address; Undo × 2 / Redo × 2 exact · ' + h2 + ' / ' + back + ' / ' + eyes());
  const { e: f } = nEyes('live', 2);
  sim.io.setAddr('PE1.ON', 'I0.1'); sim.io.setAddr('PE2.ON', 'I0.2'); sim.io.rename(f[0].id, 'START_PB');
  ok(eyes() === 'START_PB.ON@I0.1 PE2.ON@I0.2', 'a live rename keeps its own address · ' + eyes());
  sim.app.new({ title: 'valve' });
  const cy = sim.line.add({ preset: 'cylC32', params: { valve: 'bi' } });
  sim.io.setAddr('CYL1.EXT', 'Q0.0'); sim.io.setAddr('CYL1.RET', 'Q0.1');
  sim.line.update(cy.id, { params: { valve: 'mono' } }); const m = J(S.doc.prog.addr);
  sim.app.undo(); const u = J(S.doc.prog.addr); sim.app.redo();
  ok(m === J({ 'CYL1.EXT': 'Q0.0' }) && u === J({ 'CYL1.EXT': 'Q0.0', 'CYL1.RET': 'Q0.1' }) && J(S.doc.prog.addr) === m, 'valve made single solenoid: one Undo brings RET\'s Q0.1 and the double valve back, Redo drops it again · ' + m + ' / ' + u);
}
// ======== R10-14
{
  const { c, e } = nEyes('r14', 3);
  sim.io.setAddr('PE2.ON', 'I0.2'); sim.line.remove(e[0].id); sim.line.add({ preset: 'eye', on: c.id, pos: [400, 0, 0] });
  const b = eyes(), d1 = J(sim.app.getDocument()); sim.app.loadDocument(JSON.parse(d1)); const d2 = J(sim.app.getDocument());
  ok(b === 'PE2.ON@I0.2 PE3.ON@- PE4.ON@-' && eyes() === b && d1 === d2, 'R10-14: with an address, PE3 / PE4 stay across save and open; save → open → save identical · ' + b + ' → ' + eyes());
  const k = nEyes('chart', 3);
  sim.seq.add({ name: 'q', steps: [{ next: 'PE3.ON' }, { next: 'TRUE' }] });
  sim.line.remove(k.e[0].id); sim.line.add({ preset: 'eye', on: k.c.id, pos: [400, 0, 0] }); const b2 = eyes();
  sim.app.loadDocument(sim.app.getDocument());
  ok(b2 === 'PE2.ON@- PE3.ON@- PE4.ON@-' && eyes() === b2 && !probs().length, 'R10-14: a chart-only line keeps PE2 / PE3 / PE4 across a reopen (PE3.ON still the same eye) · ' + b2 + ' → ' + eyes());
}
// ======== nits
{
  sim.app.new({ title: 'nits' });
  const p = sim.seq.add({ name: 'n', steps: [{ next: 'TRUE' }, { next: 'TRUE' }, {}] });
  const res = [];
  for (const o of [undefined, null, {}]) { const e = await E(() => sim.seq.removeStep(p.tag + '.S2', o)); res.push(!e && !sim.seq.get(p.id).steps.some(s => s.id === 'S2')); sim.app.undo(); }
  const e = await E(() => sim.seq.removeStep(p.tag + '.S2', 0));
  ok(res.every(Boolean) && e && e.code === 'BAD_ARG', 'removeStep(ref, undefined / null / {}) delete plainly; opts 0 is BAD_ARG · ' + J(res) + ' ' + (e && e.code));
}
ok(!P.errs.length, 'no page errors ' + P.errs.slice(0, 2).join(' | '));
P.end();
