// Agent C (tester), round 10 final verify of fix 2 (cdcdef1): each claim checked on its own, then probed around.
// - F8 / R10-7 orphan addresses through delete / Undo / Redo, save and open, Pack and Go, autosave reload, rename,
//   a valve made single solenoid, Assign; the tags of the line stay put across a reopen;
// - R10-8 the PLC's "line needs" DQ of cylinders, grippers and cups agrees with the tag table (Assign all), and its
//   Help row;
// - R10-9 ✕ on a step (join) on an initial step, branch steps and parallel steps, Undo / Redo;
// - R10-10 "↺" closes the cycle to the Cycle step (not only S0), locked in a run;
// - R10-11 short Command labels for every mechanism, normCase in the dock (variables, keywords, time literals,
//   mixed case and renamed tags, texts not touched, invalid text kept).
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, A, d, w } = P;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const E = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const click = el => { if (!el) throw new Error('no element to click'); el.click(); };
const change = (el, v) => { if (!el) throw new Error('no element to change'); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const row = sid => $(`#stepTbl tr[data-step="${sid}"]`), trow = tid => $(`#stepTbl tr[data-trans="${tid}"]`);
const chain = c => c.trans.map(t => `${t.from.join('+')}>${t.to.join('+')}:${t.cond}`).join(' ');
const inits = c => c.steps.filter(s => s.init).map(s => s.id).join(',');
const probs = () => sim.seq.check().flatMap(x => x.problems).map(p => `${p.level}:${p.msg}`);
const eyes = () => S.doc.items.filter(i => i.type === 'sensor').map(i => { const r = sim.io.list({ item: i.id })[0]; return `${r.key}@${r.addr || '-'}`; }).join(' ');
const twoEyes = (title) => {
  sim.app.new({ title });
  const c = sim.line.add({ preset: 'conv' });
  const e1 = sim.line.add({ preset: 'eye', on: c.id, pos: [-300, 0, 0] }), e2 = sim.line.add({ preset: 'eye', on: c.id, pos: [300, 0, 0] });
  return { c, e1, e2 };
};

// ======== F8 / R10-7: orphan addresses
{
  // delete, Undo, Redo, then the address is free; Undo / Redo of the whole history exact
  const { e1 } = twoEyes('undo redo');
  sim.io.setAddr('PE1.ON', 'I0.4');
  sim.line.remove(e1.id); sim.app.undo();
  ok(eyes() === 'PE1.ON@I0.4 PE2.ON@-', 'Undo of the delete: PE1 back with I0.4 · ' + eyes());
  sim.app.redo();
  ok(eyes() === 'PE2.ON@-' && !sim.io.exportCsv().includes('I0.4') && !sim.io.list().some(r => r.addr === 'I0.4'), 'Redo of the delete: no row, no CSV line holds I0.4 · ' + eyes());
  const e = await E(() => sim.io.setAddr('PE2.ON', 'I0.4'));
  ok(!e && eyes() === 'PE2.ON@I0.4' && J(S.doc.prog.addr) === J({ 'PE2.ON': 'I0.4' }), 'after Redo PE2 takes I0.4, the orphan goes in the same commit · ' + (e && e.message) + ' · ' + J(S.doc.prog.addr));
  sim.app.undo(); sim.app.undo();
  ok(eyes() === 'PE1.ON@I0.4 PE2.ON@-', 'Undo × 2 (the address, the delete): back to PE1 I0.4 · ' + eyes());
  sim.app.redo(); sim.app.redo();
  ok(eyes() === 'PE2.ON@I0.4', 'Redo × 2: PE2 I0.4 · ' + eyes());
}
{
  // Assign with an orphan in place (no commit since the delete): not kept, I0.0.. given to live rows only
  const { e1 } = twoEyes('assign');
  sim.io.setAddr('PE1.ON', 'I0.0'); sim.io.setAddr('PE2.ON', 'I0.1');
  sim.line.remove(e1.id);
  const r = sim.io.assign({ all: true });
  ok(!('PE1.ON' in S.doc.prog.addr) && r.di === 1 && sim.io.get('PE2.ON').addr === 'I0.0', 'Assign all after the delete: only PE2.ON gets an input (I0.0), the deleted eye\'s address is gone · ' + J(S.doc.prog.addr) + ' ' + J(r));
}
let orphanDoc;
{
  // save (getDocument) with an orphan, open: gone; a Pack and Go file too
  const { c, e1 } = twoEyes('save open');
  sim.io.setAddr('PE1.ON', 'I0.4'); sim.io.setAddr('PE2.ON', 'I0.5');
  sim.line.remove(e1.id);
  orphanDoc = JSON.parse(J(S.doc));
  const doc = sim.app.getDocument();
  await sim.app.loadDocument(JSON.parse(J(doc)));
  ok(J(S.doc.prog.addr) === J({ 'PE2.ON': 'I0.5' }) && eyes() === 'PE2.ON@I0.5', 'a saved line with an orphan address opens without it · ' + J(S.doc.prog.addr));
  sim.line.add({ preset: 'eye', on: sim.line.list({ type: 'conveyor' })[0].id, pos: [600, 0, 0] });
  ok(eyes() === 'PE2.ON@I0.5 PE1.ON@-', 'a new eye added after the reopen has no address · ' + eyes());
  sim.app.new({ title: 'pack' });
  const c2 = sim.line.add({ preset: 'conv' });
  const f1 = sim.line.add({ preset: 'eye', on: c2.id, pos: [-300, 0, 0] }); sim.line.add({ preset: 'eye', on: c2.id, pos: [300, 0, 0] });
  sim.io.setAddr('PE1.ON', 'I0.6');
  sim.line.remove(f1.id);
  const { file } = await sim.library.packAndGo();
  await sim.app.loadDocument(file);
  ok(!('PE1.ON' in (S.doc.prog || { addr: {} }).addr) && !sim.io.exportCsv().includes('I0.6') && !(await E(() => sim.io.setAddr('PE2.ON', 'I0.6'))), 'Pack and Go of a line with an orphan address: opened without it, I0.6 is free · ' + J(S.doc.prog));
}
{
  // R10-12: a rename onto the deleted component's tag (before any other program commit) must not revive its address
  const { e1, e2 } = twoEyes('rename');
  sim.io.setAddr('PE1.ON', 'I0.4');
  sim.line.remove(e1.id);
  const er = await E(() => sim.io.rename(e2.id, 'PE1'));
  ok(!er && sim.io.list({ item: e2.id })[0].key === 'PE1.ON' && sim.io.list({ item: e2.id })[0].addr === null && !sim.io.exportCsv().includes('I0.4'),
    'R10-12: I0.4 on PE1, PE1 deleted, PE2 renamed PE1: the renamed eye does not inherit the deleted eye\'s I0.4 (as with a program commit in between) · ' + (er && er.message) + ' · ' + eyes());
  sim.app.undo(); sim.app.undo();
  ok(eyes() === 'PE1.ON@I0.4 PE2.ON@-', 'Undo × 2 (rename, delete): PE1 back with I0.4 · ' + eyes());
}
{
  // a valve made single solenoid: the RET address is not shown and its output is free at once
  sim.app.new({ title: 'valve' });
  const cy = sim.line.add({ preset: 'cylC32', params: { valve: 'bi' } });
  sim.io.setAddr('CYL1.EXT', 'Q0.0'); sim.io.setAddr('CYL1.RET', 'Q0.1');
  sim.line.update(cy.id, { params: { valve: 'mono' } });
  const e = await E(() => sim.io.setAddr('CYL1.EXT', 'Q0.1'));
  ok(!e && J(S.doc.prog.addr) === J({ 'CYL1.EXT': 'Q0.1' }) && !sim.io.list({ item: cy.id }).some(r => r.sig === 'RET'), 'CYL1 made single solenoid: no RET row, Q0.1 free for CYL1.EXT, the RET address dropped · ' + (e && e.message) + ' ' + J(S.doc.prog.addr));
}
{
  // R10-14: the tag of a component stays put across save and open (spec §2.2: names never shift)
  const { c, e1 } = twoEyes('reopen tags');
  sim.io.setAddr('PE2.ON', 'I0.5');
  sim.line.remove(e1.id);
  const e3 = sim.line.add({ preset: 'eye', on: c.id, pos: [600, 0, 0] });
  const before = eyes();
  await sim.app.loadDocument(JSON.parse(J(sim.app.getDocument())));
  ok(before === 'PE2.ON@I0.5 PE3.ON@-' && eyes() === before,
    'R10-14: PE1 deleted (line with a PLC address), a new eye gets PE3; saved and opened, it is still PE3 (Save / progOf with the items drops the deleted eye\'s pin before the new eye is pinned, so the new eye becomes PE1; already so on 7ba733d) · ' + before + ' → ' + eyes());
}

// ======== R10-8: line needs DQ = Assign all DQ per actuator; Help row
{
  const dq = [];
  for (const [preset, params] of [['cylIso50', {}], ['cylC32', { valve: 'bi' }], ['grip16', {}], ['grip16', { valve: 'bi' }], ['cup30', {}], ['cup40b', {}]]) {
    sim.app.new({ title: 'dq ' + preset }); const plc = sim.line.add({ preset: 'plcC', pos: [0, 3000, 0] });
    sim.line.add({ preset, params });
    const need = sim.line.get(plc.id).io.line.dq, r = sim.io.assign({ all: true });
    dq.push([preset + (params.valve ? '/' + params.valve : ''), need, r.dq]);
  }
  ok(dq.every(([, a, b]) => a === b) && J(dq.map(x => x[1])) === J([1, 2, 1, 2, 1, 1]), 'the PLC\'s "line needs" DQ equals Assign all DQ for each actuator: single 1, double 2, cup 1 · ' + J(dq));
  const t = sim.help.topic('control').text;
  ok(/van đơn \(cuộn 14\), 2 nếu van kép/.test(t) && /giác hút \(van chân không\)/.test(t), 'Help control: the DQ row counts the cylinder / gripper coils and the vacuum cup');
}

// ======== R10-9: ✕ (join) on initial, branch and parallel steps
sim.app.new({ title: 'join' });
const cv = sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'eye', on: cv.id });
click($('#bProg'));
{
  // alternative branches S0 → S1 | S2, both merge in S3 → S0
  const a = sim.seq.add({ name: 'alt', steps: [{}, {}, {}, {}], trans: [
    { from: ['S0'], to: ['S1'], cond: 'PE1.ON' }, { from: ['S0'], to: ['S2'], cond: 'NOT PE1.ON' }, { from: ['S1'], to: ['S3'], cond: 'S1.T > 1s' },
    { from: ['S2'], to: ['S3'], cond: 'S2.T > 1s' }, { from: ['S3'], to: ['S0'], cond: 'TRUE' }] });
  A.progDock.refreshProg();
  const g = () => sim.seq.get(a.id), before = chain(g());
  click(row('S3').querySelector('[data-sa="del"]'));
  ok(chain(g()) === 'S0>S1:PE1.ON S0>S2:NOT PE1.ON S1>S0:S1.T > 1s S2>S0:S2.T > 1s' && !probs().length, '✕ on the merge step S3: both branches go on to S0 with their own conditions · ' + chain(g()));
  sim.app.undo();
  click(row('S1').querySelector('[data-sa="del"]'));
  ok(chain(g()) === 'S0>S3:PE1.ON S0>S2:NOT PE1.ON S2>S3:S2.T > 1s S3>S0:TRUE' && !probs().length, '✕ on a branch step S1: its branch goes S0 → S3 · ' + chain(g()));
  sim.app.undo(); sim.app.redo(); sim.app.undo();
  ok(chain(g()) === before, 'Undo / Redo / Undo: the chart as built · ' + chain(g()));
  sim.seq.remove(a.id);
}
{
  // a parallel split S0 → S1 + S2, joined S3 + S4 → S5 → S0
  const p = sim.seq.add({ name: 'par', steps: [{}, {}, {}, {}, {}, {}], trans: [
    { from: ['S0'], to: ['S1', 'S2'], cond: 'TRUE' }, { from: ['S1'], to: ['S3'], cond: 'S1.T > 1s' }, { from: ['S2'], to: ['S4'], cond: 'S2.T > 2s' },
    { from: ['S3', 'S4'], to: ['S5'], cond: 'TRUE' }, { from: ['S5'], to: ['S0'], cond: 'S5.T > 1s' }] });
  A.progDock.refreshProg();
  const g = () => sim.seq.get(p.id);
  click(row('S1').querySelector('[data-sa="del"]'));
  ok(chain(g()) === 'S0>S3+S2:TRUE S2>S4:S2.T > 2s S3+S4>S5:TRUE S5>S0:S5.T > 1s' && !probs().length, '✕ on S1 inside a parallel branch: the split goes to S3 + S2 · ' + chain(g()));
  sim.app.undo();
  click(row('S5').querySelector('[data-sa="del"]'));
  ok(chain(g()) === 'S0>S1+S2:TRUE S1>S3:S1.T > 1s S2>S4:S2.T > 2s S3+S4>S0:TRUE' && !probs().length, '✕ on S5 after the join: the join goes on to S0 · ' + chain(g()));
  sim.app.undo();
  await sim.run.advance(12); const n0 = sim.seq.state().charts[0].cycles.n; sim.run.reset();
  click(row('S0').querySelector('[data-sa="del"]'));
  const c = g();
  await sim.run.advance(12); const st = sim.seq.state().charts[0]; sim.run.reset();
  ok(n0 === 3 && st.cycles.n >= 3 && c.steps.filter(s => s.init).length === 2,
    'R10-13: ✕ on the initial step S0 whose transition is a parallel split S1 + S2: both S1 and S2 start the sequence (Initial), it still runs its cycles (intact 3 in 12 s) · init ' + inits(c) + ', ' + chain(c) + ', after 12 s active ' + J(st.active) + ' cycles ' + st.cycles.n + ', problems ' + J(probs()));
  sim.app.undo();
  sim.seq.remove(p.id);
}
{
  // the Cycle step deleted: the step after it becomes the Cycle step? (at least: a valid chart, no problem)
  const k = sim.seq.add({ name: 'cyc', steps: [{ next: 'TRUE' }, { next: 'TRUE' }, { next: 'TRUE' }, { next: 'TRUE' }] });
  sim.seq.update(k.id, { cycle: 'S2' }); A.progDock.refreshProg();
  click(row('S2').querySelector('[data-sa="del"]'));
  const c = sim.seq.get(k.id);
  ok(chain(c) === 'S0>S1:TRUE S1>S3:TRUE S3>S0:TRUE' && ['S0', 'S3'].includes(c.cycle) && !probs().length, '✕ on the Cycle step S2: S1 → S3, the cycle falls back to a valid step · cycle ' + c.cycle);
  sim.seq.remove(k.id);
}

// ======== R10-10: ↺ to the Cycle step; locked in a run
{
  const k = sim.seq.add({ name: 'close', steps: [{ next: 'TRUE' }, { next: 'TRUE' }, {}] });
  sim.seq.update(k.id, { cycle: 'S1' }); A.progDock.refreshProg();
  const b = row('S2').querySelector('[data-ta="close"]');
  ok(b && b.textContent.trim() === '↺ S1' && /back to S1/.test(b.title), 'Cycle S1: the last step offers "↺ S1" · ' + (b && b.textContent));
  click(b);
  ok(chain(sim.seq.get(k.id)) === 'S0>S1:TRUE S1>S2:TRUE S2>S1:TRUE', '↺ S1: S2 → S1 WHEN TRUE · ' + chain(sim.seq.get(k.id)));
  sim.app.undo(); A.progDock.refreshProg();
  ok(row('S2').querySelector('[data-ta="close"]') && sim.seq.get(k.id).trans.length === 2, 'one Undo takes the closing transition back, the button is back');
  await sim.run.advance(0.3); A.progDock.refreshProg();
  const lb = row('S2').querySelector('[data-ta="close"]'), del = row('S1').querySelector('[data-sa="del"]');
  ok(lb && lb.disabled && del && del.disabled, 'in a run ↺ and ✕ are disabled (edits wait for Reset)');
  sim.run.reset(); sim.seq.remove(k.id);
}

// ======== R10-11: Command labels for every mechanism; normCase in the dock
{
  sim.app.new({ title: 'labels' });
  const c = sim.line.add({ preset: 'conv' });
  sim.line.add({ preset: 'eye', on: c.id, pos: [-400, 0, 0] }); sim.line.add({ preset: 'ultra18', on: c.id, pos: [-200, 0, 0] });
  sim.line.add({ preset: 'pusher', on: c.id, pos: [0, -150, 0] }); sim.line.add({ preset: 'cam', pos: [0, 0, 1200] });
  sim.line.add({ preset: 'rot', pos: [0, 1500, 0], params: { mode: 'trig' } }); sim.line.add({ preset: 'linX', pos: [0, 3000, 0] });
  sim.line.add({ preset: 'cylC32', pos: [2000, 0, 0], params: { valve: 'bi' } }); sim.line.add({ preset: 'grip16', pos: [2000, 1000, 0] }); sim.line.add({ preset: 'cup30', pos: [2000, 2000, 0] });
  sim.seq.add({ name: 'L', steps: [{ next: 'TRUE' }, {}] });
  A.progDock.refreshProg(); if (!row('S0')) click($('#bProg'));
  const bad = [], seen = [];
  for (const q of ['N', 'P', 'SET']) {
    click(row('S0').querySelector('.chip.add'));
    const ed = () => $('#stepTbl tr.aed');
    change(ed().querySelector('[data-af="q"]'), q);
    for (const tag of [...ed().querySelector('[data-af="tag"]').options].map(o => o.value).filter(v => !v.startsWith('@'))) {
      change(ed().querySelector('[data-af="tag"]'), tag);
      for (const o of ed().querySelector('[data-af="sig"]').options) {
        seen.push(o.value);
        if (o.textContent.length > 48 || !/^\S+ — .+/.test(o.textContent) || !o.title || o.title === o.textContent) bad.push(`${q} ${o.textContent} [${o.title}]`);
      }
    }
    click(ed().querySelector('[data-ae="cancel"]'));
  }
  ok(seen.length >= 20 && !bad.length, `every Command option of every mechanism (N, P, SET: ${seen.length}) reads "KEY — a few words", ≤ 48 characters, with the full description as its tooltip · ` + J(bad.slice(0, 4)));
}
{
  sim.app.new({ title: 'case' });
  const c = sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'eye', on: c.id }); sim.line.add({ preset: 'pusher', on: c.id, pos: [0, -150, 0] });
  sim.seq.add({ name: 'K', steps: [{ next: 'TRUE' }, { next: 'TRUE' }] });
  sim.seq.addVar({ name: 'nParts', type: 'INT' }); sim.seq.addVar({ name: 'MaxCount', type: 'INT', init: 5 });
  sim.io.rename(c.id, 'Cv_in');
  A.progDock.refreshProg(); if (!row('S0')) click($('#bProg'));
  const tid = sim.seq.list()[0].id, T0 = () => sim.seq.get(tid).trans[0], inp = () => trow(T0().id).querySelector('[data-tf="cond"]');
  const cases = [
    ['nparts >= maxcount and pe1.on', 'nParts >= MaxCount AND PE1.ON'],
    ['s0.t > 2s and s0.t < 500ms or t#1s <= s0.t', 'S0.T > 2s AND S0.T < 500ms OR t#1s <= S0.T'],
    ['Pe1.On XoR re(pu1.at_ret)', 'PE1.ON XOR RE(PU1.AT_RET)'],
    ['cv_in.running and not op.stop and sys.t > 1.5', 'CV_IN.RUNNING AND NOT OP.STOP AND SYS.T > 1.5'],
    ['abs(nparts - 3) < min(maxcount, 2)', 'ABS(nParts - 3) < MIN(MaxCount, 2)'],
    ['seq1.s0.x or true', 'SEQ1.S0.X OR TRUE'],
  ];
  const got = [];
  for (const [typed, want] of cases) { change(inp(), typed); got.push([typed, T0().cond, inp().value, want]); }
  ok(got.every(([, c1, v, want]) => c1 === want && v === want) && !probs().length, 'conditions typed in any case: keywords, tags (a renamed Cv_in too), step and chart flags upper case; variables as declared; numbers and time literals as typed; no problem · ' + J(got.filter(([, c1, , want]) => c1 !== want)) + ' ' + J(probs()));
  change(inp(), 'pe1.on and');
  ok(T0().cond === 'PE1.ON AND' && probs().some(p => p.startsWith('error')), 'an expression that tokenizes but does not parse is kept (written upper case), with a red problem · ' + T0().cond);
  change(inp(), 'pe1.on or # x');
  ok(T0().cond === 'pe1.on or # x' && probs().some(p => p.startsWith('error')), 'text that does not even tokenize is kept as typed, with a red problem · ' + T0().cond);
  change(inp(), 'pe1.on');
  // LOG / ALARM texts are not touched
  click(row('S1').querySelector('.chip.add'));
  const ed = () => $('#stepTbl tr.aed');
  change(ed().querySelector('[data-af="q"]'), 'LOG');
  const tx = ed().querySelector('[data-af="text"]'); tx.value = 'part pushed: pe1.on and ok'; tx.dispatchEvent(new w.Event('input', { bubbles: true })); tx.dispatchEvent(new w.Event('change', { bubbles: true }));
  click(ed().querySelector('[data-ae="ok"]'));
  const acts = sim.seq.get(tid).steps[1].actions;
  ok(acts.length && acts[acts.length - 1].q === 'LOG' && acts[acts.length - 1].text === 'part pushed: pe1.on and ok', 'a LOG text keeps the case it was typed in · ' + J(acts));
  // a variable declared after a condition named it in lower case: it resolves (names are case-insensitive)
  change(inp(), 'count2 > 3');
  sim.seq.addVar({ name: 'count2', type: 'INT' });
  ok(!probs().length, 'a condition that named a variable before it was declared resolves once it is declared · ' + T0().cond + ' ' + J(probs()));
}

// ======== autosave reload of a line with an orphan address (a second page)
{
  const Q = await simPage({ storage: { 'vsim3d-doc': J(orphanDoc) } });
  const pa = Q.S.doc.prog ? Q.S.doc.prog.addr : {};
  ok(J(pa) === J({ 'PE2.ON': 'I0.5' }) && !Q.sim.io.exportCsv().includes('I0.4'), 'the autosaved line with an orphan address reloads without it · ' + J(pa));
  ok(!Q.errs.length, 'second page: no errors ' + Q.errs.slice(0, 2).join(' | '));
  Q.w.close();
}
P.end();
