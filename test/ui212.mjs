// Round 10 fix 3 (agent B): ✕ on the last step of a parallel branch keeps the join (R10-15), ✕ on the initial step
// before a parallel split through the API, the Cycle step passes on (N2), the ✕ tooltip says what it does, the
// PLC's "line needs" equals Assign all for DI / DQ / AI / AQ on a mixed line (N1) and the Help rows say so, a RET
// address is dropped at once when the valve is made single solenoid (and not revived by switching back),
// sim.seq.removeStep(ref, null) as removeStep(ref).
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, A, d } = P;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s);
const E = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const click = el => { if (!el) throw new Error('no element to click'); el.click(); };
const row = sid => $(`#stepTbl tr[data-step="${sid}"]`);
const chain = c => c.trans.map(t => `${t.from.join('+')}>${t.to.join('+')}:${t.cond}`).join(' ');
const inits = c => c.steps.filter(s => s.init).map(s => s.id).join(',');
const probs = () => sim.seq.check().flatMap(x => x.problems).map(p => `${p.level}:${p.msg}`);
const PAR = [
  { from: ['S0'], to: ['S1', 'S2'], cond: 'TRUE' }, { from: ['S1'], to: ['S3'], cond: 'S1.T > 1s' }, { from: ['S2'], to: ['S4'], cond: 'S2.T > 2s' },
  { from: ['S3', 'S4'], to: ['S5'], cond: 'TRUE' }, { from: ['S5'], to: ['S0'], cond: 'S5.T > 1s' }];

sim.app.new({ title: 'fix3' });
const cv = sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'eye', on: cv.id });
click($('#bProg'));
{
  // R10-15: ✕ on S3, the last step of a parallel branch: the join waits on S1 instead, T1 goes
  const p = sim.seq.add({ name: 'par', steps: [{}, {}, {}, {}, {}, {}], trans: PAR });
  A.progDock.refreshProg();
  const g = () => sim.seq.get(p.id), before = chain(g());
  const del = row('S3').querySelector('[data-sa="del"]');
  ok(/join waits on S1/.test(del.title), '✕ on S3 says the join waits on S1 · ' + del.title);
  const t0 = row('S0').querySelector('[data-sa="del"]').title, t1 = row('S1').querySelector('[data-sa="del"]').title;
  ok(/goes on to S1 \+ S2 \(parallel\)/.test(t0) && /goes on to S3 /.test(t1), '✕ tooltips: S0 goes on to S1 + S2 (parallel), S1 goes on to S3 · ' + t0 + ' | ' + t1);
  click(del);
  ok(chain(g()) === 'S0>S1+S2:TRUE S2>S4:S2.T > 2s S1+S4>S5:TRUE S5>S0:S5.T > 1s' && !probs().length, 'R10-15: ✕ on S3: S1 + S4 → S5, T1 deleted, no problem · ' + chain(g()) + ' ' + J(probs()));
  await sim.run.advance(12); const st = sim.seq.state().charts[0]; sim.run.reset();
  ok(st.cycles.n >= 3, 'the chart still runs its cycles (≥ 3 in 12 s) · ' + st.cycles.n);
  sim.app.undo();
  ok(chain(g()) === before, 'one Undo: the chart as built · ' + chain(g()));
  // ✕ on S4 (the other branch end): the join waits on S2
  click(row('S4').querySelector('[data-sa="del"]'));
  ok(chain(g()) === 'S0>S1+S2:TRUE S1>S3:S1.T > 1s S3+S2>S5:TRUE S5>S0:S5.T > 1s' && !probs().length, '✕ on S4: S3 + S2 → S5 · ' + chain(g()));
  sim.app.undo();
  // a branch step (two transitions out) is deleted plainly; its tooltip says the chain is not joined
  sim.seq.addTrans(p.id, { from: 'S5', to: 'S1', cond: 'FALSE' }); A.progDock.refreshProg();
  ok(/not joined/.test(row('S5').querySelector('[data-sa="del"]').title), 'a step with a branch out: ✕ says the steps around it are not joined · ' + row('S5').querySelector('[data-sa="del"]').title);
  sim.seq.remove(p.id);
}
{
  // R10-13 through the API: removeStep(ref, { join: true }) on the initial step S0 before a parallel split
  const p = sim.seq.add({ name: 'api', steps: [{}, {}, {}, {}, {}, {}], trans: PAR });
  const r = sim.seq.removeStep(p.tag + '.S0', { join: true }), c = sim.seq.get(p.id);
  ok(J(r.removed) === J(['S0', 'T0']) && inits(c) === 'S1,S2' && chain(c) === 'S1>S3:S1.T > 1s S2>S4:S2.T > 2s S3+S4>S5:TRUE S5>S1+S2:S5.T > 1s' && c.cycle === 'S1' && !probs().length,
    'API ✕ on S0 before a parallel split: S1 and S2 Initial, S5 → S1 + S2, Cycle S1, no problem · ' + J(r) + ' ' + inits(c) + ' ' + chain(c) + ' cycle ' + c.cycle);
  await sim.run.advance(12); const st = sim.seq.state().charts[0]; sim.run.reset();
  ok(st.cycles.n >= 3, 'and it runs (≥ 3 cycles in 12 s) · ' + st.cycles.n + ' ' + J(st.active));
  // removeStep(ref, null) is accepted as removeStep(ref) (a plain delete)
  const e = await E(() => sim.seq.removeStep(p.tag + '.S5', null));
  ok(!e && !sim.seq.get(p.id).steps.some(s => s.id === 'S5'), 'removeStep(ref, null): accepted, a plain delete · ' + (e && e.message));
  sim.seq.remove(p.id);
}
{
  // N2: ✕ on the Cycle step: the step after it becomes the Cycle step
  const k = sim.seq.add({ name: 'cyc', steps: [{ next: 'TRUE' }, { next: 'TRUE' }, { next: 'TRUE' }, { next: 'TRUE' }] });
  sim.seq.update(k.id, { cycle: 'S2' }); A.progDock.refreshProg();
  click(row('S2').querySelector('[data-sa="del"]'));
  ok(sim.seq.get(k.id).cycle === 'S3' && !probs().length, '✕ on the Cycle step S2: S3 (the step after it) is the Cycle step · ' + sim.seq.get(k.id).cycle);
  sim.seq.remove(k.id);
}
// ======== N1: line needs = Assign all, DI / DQ / AI / AQ
{
  sim.app.new({ title: 'needs' });
  const plc = sim.line.add({ preset: 'plcM', pos: [0, 4000, 0] });
  const c = sim.line.add({ preset: 'conv', params: { drive: 'motor' } });
  sim.line.add({ preset: 'acm22vfd', on: c.id }); // the belt on an inverter: its SPEED is an AQ (round 10 fix 4, R10-16)
  sim.line.add({ preset: 'eye', on: c.id, pos: [-400, 0, 0] }); sim.line.add({ preset: 'ultra18', on: c.id, pos: [-200, 0, 0] });
  sim.line.add({ preset: 'pusher', on: c.id, pos: [0, -150, 0] }); sim.line.add({ preset: 'cam', pos: [0, 0, 1200] });
  sim.line.add({ preset: 'rot', pos: [0, 1500, 0] }); sim.line.add({ preset: 'linX', pos: [0, 3000, 0] });
  sim.line.add({ preset: 'cylIso50', pos: [2000, 0, 0] }); sim.line.add({ preset: 'cylC32', pos: [2000, 600, 0], params: { valve: 'bi' } });
  sim.line.add({ preset: 'grip16', pos: [2000, 1200, 0] }); sim.line.add({ preset: 'cup30', pos: [2000, 2000, 0] });
  const need = sim.line.get(plc.id).io.line, r = sim.io.assign({ all: true });
  const rows = sim.io.list();
  ok(['di', 'dq', 'ai', 'aq'].every(k => need[k] === r[k]), 'line needs = Assign all on a mixed line (DI, DQ, AI, AQ) · need ' + J(need) + ' assign ' + J(r));
  // the counts by hand: DI eye 1 + ultra 1 + camera 3 + table 1 + axis 2 + 2 cylinders × 2 + gripper 2 + cup 1 = 15
  ok(need.di === 15 && need.dq === 1 + 1 + 1 + 1 + 2 + 1 + 2 + 1 + 1 && need.ai === 1 && need.aq === 1, 'DI 15 (cylinder reed switches, gripper and cup switches, INPOS, AT_A / AT_B, camera results), DQ 11, AI 1 (distance), AQ 1 (the inverter conveyor\'s SPEED) · ' + J(need));
  const addressed = rows.filter(x => x.addr), byLetter = k => addressed.filter(x => ({ di: /^I\d/, dq: /^Q\d/, ai: /^IW/, aq: /^QW/ })[k].test(x.addr)).length;
  ok(['di', 'dq', 'ai', 'aq'].every(k => byLetter(k) === need[k]), 'the tag table holds exactly that many I / Q / IW / QW addresses · ' + ['di', 'dq', 'ai', 'aq'].map(byLetter));
  const t = sim.help.topic('control').text;
  ok(/AT_EXT và AT_RET/.test(t) && /SPEED: đặt tốc độ/.test(t) && /Assign all/.test(t), 'Help control: the DI row names the reed switches, the AQ row the conveyor SPEED, and says line needs = Assign all');
  const p = sim.help.topic('program').text;
  ok(/chỉ có một transition ra/.test(p) && /join chờ step trước nó/.test(p) && /mọi step của nhánh đều thành Initial/.test(p), 'Help program: ✕ joins only with one transition out, a parallel branch end, an initial step before a split');
}
// ======== a valve made single solenoid: its RET address goes at once (no program commit), switching back does not revive it
{
  sim.app.new({ title: 'valve' });
  const cy = sim.line.add({ preset: 'cylC32', params: { valve: 'bi' } });
  sim.io.setAddr('CYL1.EXT', 'Q0.0'); sim.io.setAddr('CYL1.RET', 'Q0.1');
  sim.line.update(cy.id, { params: { valve: 'mono' } });
  ok(J(S.doc.prog.addr) === J({ 'CYL1.EXT': 'Q0.0' }), 'made single solenoid: CYL1.RET\'s Q0.1 is gone from the program at once · ' + J(S.doc.prog.addr));
  sim.line.update(cy.id, { params: { valve: 'bi' } });
  ok(sim.io.get('CYL1.RET').addr === null, 'made double solenoid again: CYL1.RET has no address (not revived) · ' + J(S.doc.prog.addr));
  sim.app.undo(); sim.app.undo();
  ok(sim.io.get('CYL1.RET').addr === 'Q0.1', 'Undo × 2 (both valve changes): CYL1.RET has Q0.1 back · ' + J(S.doc.prog.addr));
}
ok(!P.errs.length, 'no page errors ' + P.errs.slice(0, 2).join(' | '));
P.end();
