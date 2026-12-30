// Round 10 fix 2 (agent B): the friction a first user met in the Program dock (C-bugs-r10.md R10-8..R10-11).
// - R10-8: a single solenoid cylinder / gripper has no RET / OPEN row anywhere (I/O Tags tab, sim.io.list, the CSV,
//   assign), and the PLC's "line needs" counts its valve coils as the tag table does (1 single, 2 double, 1 a cup);
// - R10-9: ✕ on a middle step joins the step before to the step after (one Undo step); the API keeps its plain
//   removeStep unless opts.join;
// - R10-10: a step with no transition out has a one-click "↺ S0" (close the cycle), and the TO list puts the start of
//   the cycle first;
// - R10-11: Command / Signal lists read "PU1.FIRE — full push cycle (pulse)" (the whole description is the tooltip);
//   a condition or a SET value typed in lower case is written as the table writes it (tags and keywords upper case,
//   variables as declared); the API keeps what a script gives.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, d, w } = P;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const click = el => { if (!el) throw new Error('no element to click'); el.click(); };
const change = (el, v) => { if (!el) throw new Error('no element to change'); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const row = sid => $(`#stepTbl tr[data-step="${sid}"]`), trow = tid => $(`#stepTbl tr[data-trans="${tid}"]`);
const chart = () => sim.seq.get(sim.seq.list()[0].id);
const chain = c => c.trans.map(t => `${t.from.join('+')}>${t.to.join('+')}:${t.cond}`).join(' ');

// ======== R10-8: single solenoid valves list no RET / OPEN coil; the line's I/O demand agrees with the tag table
{
  sim.app.new({ title: 'mono io' });
  sim.line.add({ preset: 'cylIso50' }); sim.line.add({ preset: 'grip16', pos: [1000, 0, 0] });
  const cy2 = sim.line.add({ preset: 'cylC32', pos: [0, 800, 0], params: { valve: 'bi' } });
  const plc = sim.line.add({ preset: 'plcC', pos: [0, 2000, 0] });
  const keys = sim.io.list({ dir: 'out' }).map(r => r.key), csv = sim.io.exportCsv();
  ok(J(keys) === J(['CYL1.EXT', 'GR1.CLOSE', 'CYL2.EXT', 'CYL2.RET']) && !/^CYL1,,RET,|^GR1,,OPEN,/m.test(csv) && /^CYL2,,RET,/m.test(csv), 'sim.io.list and the CSV: CYL1.EXT, GR1.CLOSE (single solenoid), CYL2.EXT, CYL2.RET (double) · ' + J(keys));
  const r = sim.io.assign({ all: true }), need = sim.line.get(plc.id).io.line;
  ok(r.dq === 4 && need.dq === 4, 'assign all: 4 DQ, and the PLC\'s "line needs" DQ is 4 too (1 per single solenoid valve, 2 per double) · ' + J([r.dq, need.dq]));
  sim.line.update(cy2.id, { params: { valve: 'mono' } });
  ok(sim.line.get(plc.id).io.line.dq === 3 && !sim.io.list({ dir: 'out' }).some(x => x.key === 'CYL2.RET'), 'CYL2 made single solenoid: no CYL2.RET row, line needs DQ 3');
  sim.seq.add({ name: 'commit', steps: [{ next: 'TRUE' }] });
  ok(!('CYL2.RET' in S.doc.prog.addr), 'the next program commit drops the address of the coil CYL2 no longer has · ' + J(S.doc.prog.addr));
  sim.line.add({ preset: 'cup30', pos: [2000, 0, 0] });
  ok(sim.line.get(plc.id).io.line.dq === 4, 'a vacuum cup: line needs DQ 4 (its vacuum valve)');
  click($('#bProg')); click($('#dock [data-dtab="io"]'));
  const shown = $$('#dock tr[data-key]').map(x => x.dataset.key);
  ok(!shown.includes('CYL1.RET') && !shown.includes('GR1.OPEN') && !shown.includes('CYL2.RET'), 'the I/O Tags tab shows no RET / OPEN row of a single solenoid valve · ' + J(shown.filter(k => /CYL|GR/.test(k))));
  click($('#dock [data-dtab="seq"]'));
}

// ======== a chain S0 → S1 → S2 → S3 → S0 made with + Step
sim.app.new({ title: 'chain' });
const cv = sim.line.add({ preset: 'conv', params: { L: 1500, v: 150, feed: 4, end: 'stop' } });
sim.line.add({ preset: 'eye', on: cv.id, pos: [550, 0, 0] });
sim.line.add({ preset: 'pusher', on: cv.id, pos: [550, -150, 0], params: { S: 400 } });
click($('#seqAdd'));
for (const sid of ['S0', 'S1', 'S2']) { click(row(sid)); click($('#stepAdd')); }

// ======== R10-10: closing the cycle is one click
{
  const st = row('S3').querySelector('[data-ta="close"]');
  ok(st && st.textContent.includes('S0') && /back to S0/.test(st.title) && !row('S1').querySelector('[data-ta="close"]') && !row('S0').querySelector('[data-ta="close"]'),
    'the last step (no transition out) has "↺ S0" (Close the cycle); steps that go on, and S0 itself, do not · ' + (st && st.textContent));
  click(st);
  const c = chart(), back = c.trans.filter(t => t.from[0] === 'S3');
  ok(back.length === 1 && J(back[0].to) === J(['S0']) && back[0].cond === 'TRUE' && !row('S3').querySelector('[data-ta="close"]') && d.activeElement === trow(back[0].id).querySelector('[data-tf="cond"]'),
    '↺ S0: one transition S3 → S0 WHEN TRUE, the button goes, the focus is on its condition · ' + chain(c));
  const to = trow(c.trans[0].id).querySelector('[data-tf="to"]'), first = to.options[0];
  ok(first.value === 'S0' && /↺ start/.test(first.textContent) && to.value === 'S1', 'the TO list puts S0 (the start of the cycle) first, marked "↺ start" · ' + first.textContent);
  change($('#dSeq [data-cf="cycle"]'), 'S1');
  const to2 = trow(chart().trans[0].id).querySelector('[data-tf="to"]');
  ok(to2.options[0].value === 'S1' && to2.value === 'S1', 'with Cycle S1 the start of the cycle is S1: first in the TO list');
  change($('#dSeq [data-cf="cycle"]'), 'S0');
}

// ======== R10-9: ✕ on a middle step keeps the chain whole
{
  const c0 = chart(), t0 = c0.trans.find(t => t.from[0] === 'S0');
  change(trow(t0.id).querySelector('[data-tf="cond"]'), 'PE1.ON');
  const before = chain(chart());
  click(row('S1').querySelector('[data-sa="del"]'));
  const c = chart(), probs = sim.seq.check().flatMap(x => x.problems);
  ok(c.steps.map(s => s.id).join() === 'S0,S2,S3' && J(c.trans.find(t => t.from[0] === 'S0').to) === J(['S2']) && c.trans.find(t => t.from[0] === 'S0').cond === 'PE1.ON' && c.trans.length === 3 && !probs.length,
    '✕ on S1: S0 goes on to S2 with its own condition (PE1.ON), S1\'s transition out goes with it, no problem · ' + chain(c) + ' · ' + J(probs.map(p => p.msg)));
  sim.app.undo();
  ok(chain(chart()) === before && chart().steps.length === 4, 'one Undo brings S1 and both transitions back · ' + chain(chart()));
  // the initial step deleted: the step after it becomes the initial step
  click(row('S0').querySelector('[data-sa="del"]'));
  const c2 = chart();
  ok(c2.steps[0].id === 'S1' && c2.steps[0].init && c2.cycle === 'S1' && J(c2.trans.find(t => t.from[0] === 'S3').to) === J(['S1']) && !sim.seq.check().flatMap(x => x.problems).length,
    '✕ on the initial step S0: S1 becomes the initial step and the Cycle step, S3 goes back to S1 · ' + chain(c2));
  sim.app.undo();
  // a step with two transitions out (a branch) is deleted as before: its transitions go
  const s2b = sim.seq.addTrans(chart().id, { from: 'S2', to: 'S0', cond: 'NOT PE1.ON' });
  click(row('S2').querySelector('[data-sa="del"]'));
  const c3 = chart();
  ok(!c3.trans.some(t => t.to.includes('S2') || t.from.includes('S2')) && !c3.trans.some(t => t.id === s2b.id) && c3.trans.length === 2, '✕ on a step with two transitions out (an alternative): nothing to join, its transitions go as before · ' + chain(c3));
  sim.app.undo(); sim.app.undo();
  // the API: plain by default (back-compat), opts.join as the dock
  const tag = chart().tag;
  const plain = sim.seq.removeStep(tag + '.S2');
  ok(J(plain.removed) === J(['S2', 'T1', 'T2']), 'sim.seq.removeStep without opts: the step and both its transitions (as before) · ' + J(plain));
  sim.app.undo();
  const jn = sim.seq.removeStep(tag + '.S2', { join: true });
  ok(J(jn.removed) === J(['S2', 'T2']) && J(chart().trans.find(t => t.id === 'T1').to) === J(['S3']), 'sim.seq.removeStep(ref, { join: true }): S1 → S3, T2 removed · ' + J(jn));
  sim.app.undo();
  let e = null; try { sim.seq.removeStep(tag + '.S2', { join: 1 }); } catch (x) { e = x; }
  ok(e && e.code === 'BAD_ARG' && chart().steps.length === 4, 'opts.join must be a boolean');
}

// ======== R10-11: short Command labels, typed text normalised
{
  click(row('S1').querySelector('.chip.add'));
  const ed = () => $('#stepTbl tr.aed');
  change(ed().querySelector('[data-af="q"]'), 'P'); change(ed().querySelector('[data-af="tag"]'), 'PU1');
  const o = [...ed().querySelector('[data-af="sig"]').options], fire = o.find(x => x.value === 'PU1.FIRE');
  ok(fire && fire.textContent === 'PU1.FIRE — full push cycle (pulse)' && /A full automatic cycle: extend, dwell, retract/.test(fire.title) && o.every(x => x.textContent.length <= 48),
    'the Command list: "PU1.FIRE — full push cycle (pulse)", the whole description as its tooltip · ' + J(o.map(x => x.textContent)));
  click(ed().querySelector('[data-ae="cancel"]'));
  const tid = chart().trans.find(t => t.from[0] === 'S1').id;
  click(trow(tid).querySelector('[data-ta="pick"]'));
  change($('#seqPop [data-pf="src"]'), 'PU1');
  const so = [...$('#seqPop [data-pf="sig"]').options].map(x => x.textContent);
  ok(so.includes('PU1.AT_EXT — paddle out') && so.includes('PU1.BUSY — out or moving'), 'the picker\'s Signal list reads the same way · ' + J(so));
  click($('#seqPop [data-pa="cancel"]'));
  sim.seq.addVar({ name: 'nParts', type: 'INT' });
  const inp = trow(tid).querySelector('[data-tf="cond"]');
  change(inp, '  pe1.on and not pu1.busy or nparts >= 10 and s1.t > 2s ');
  const cond = chart().trans.find(t => t.id === tid).cond;
  ok(cond === 'PE1.ON AND NOT PU1.BUSY OR nParts >= 10 AND S1.T > 2s' && trow(tid).querySelector('[data-tf="cond"]').value === cond,
    'a condition typed in lower case: tags, step flags and keywords upper case, the variable as declared (nParts), the rest as typed · ' + cond);
  change(trow(tid).querySelector('[data-tf="cond"]'), 'pe1.on and (seq1.s0.x || re(pu1.at_ret))');
  ok(chart().trans.find(t => t.id === tid).cond === 'PE1.ON AND (SEQ1.S0.X || RE(PU1.AT_RET))', 'parentheses and || stay as typed; SEQ1.S0.X, RE( … ) upper case · ' + chart().trans.find(t => t.id === tid).cond);
  // SET value through the editor
  click(row('S2').querySelector('.chip.add'));
  change(ed().querySelector('[data-af="q"]'), 'SET'); change(ed().querySelector('[data-af="tag"]'), '@vars'); change(ed().querySelector('[data-af="sig"]'), 'nParts');
  change(ed().querySelector('[data-af="expr"]'), 'nparts + 1');
  click(ed().querySelector('[data-ae="ok"]'));
  ok(J(chart().steps.find(s => s.id === 'S2').actions.slice(-1)) === J([{ q: 'SET', sig: 'nParts', expr: 'nParts + 1' }]), 'SET nParts := nparts + 1 typed: stored as nParts + 1');
  // the API keeps what a script gives (back-compat)
  sim.seq.updateTrans(chart().tag + '.' + tid, { cond: 'pe1.on' });
  ok(chart().trans.find(t => t.id === tid).cond === 'pe1.on', 'sim.seq.updateTrans keeps the condition as the script gives it');
}
P.end();
