// Agent C (tester), round 10 verify: a new user builds the owner's machine cycle in the Program dock through the UI
// only (no sim.seq / sim.io call to make the program): sensor → stop the conveyor → push → index the table → wait for
// INPOS → run again, with the step table, the action editor (Mechanism → Command) and the condition picker; then runs
// it with the operator panel and checks the counts. Also: the editor lists for single and double solenoid valves
// (R10-4), Start in RUN (F2) from the panel, and the friction a first user meets (reported as LOW in C-bugs-r10.md).
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, A, d, w } = P;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const click = el => { if (!el) throw new Error('no element to click'); el.click(); };
const change = (el, v) => { if (!el) throw new Error('no element to change'); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const opts = sel => [...sel.options].filter(o => !o.disabled).map(o => o.value);
const live = () => A.progDock.refreshProg();
const row = sid => $(`#stepTbl tr[data-step="${sid}"]`), trow = tid => $(`#stepTbl tr[data-trans="${tid}"]`);
const transFrom = (c, sid) => c.trans.filter(t => t.from[0] === sid);
const chart = () => sim.seq.list()[0];
const full = () => sim.seq.get(chart().id);

sim.app.new({ title: 'owner cycle by UI' });
const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1500, W: 300, H: 750, v: 150, feed: 4, end: 'stop' } });
sim.line.add({ preset: 'eye', on: cv.id, pos: [550, 0, 0] });
sim.line.add({ preset: 'pusher', on: cv.id, pos: [550, -150, 0], params: { S: 400 } });
sim.line.add({ preset: 'rot', pos: [550, 450, 0], params: { D: 500, H: 750, mode: 'trig', step: 90, out: 180 } });

// an action through the editor: + Action on a step, qualifier, mechanism, command, OK
function addAction(sid, q, tag, sig) {
  click(row(sid).querySelector('.chip.add'));
  const ed = () => $('#stepTbl tr.aed');
  if (!ed()) throw new Error('no action editor');
  if (ed().querySelector('[data-af="q"]').value !== q) change(ed().querySelector('[data-af="q"]'), q);
  const t = ed().querySelector('[data-af="tag"]'); if (t.value !== tag) change(t, tag);
  const s = ed().querySelector('[data-af="sig"]'), have = opts(s);
  if (!have.includes(sig)) throw new Error(`${tag} ${q}: no ${sig} in ${J(have)}`);
  change(s, sig);
  click(ed().querySelector('[data-ae="ok"]'));
  return have;
}
// a condition through the picker: … on a transition, mechanism, signal, Is TRUE / FALSE, Replace / AND, Insert
function pick(tid, src, sig, op = '=TRUE', join = 'replace') {
  click(trow(tid).querySelector('[data-ta="pick"]'));
  const pf = f => $(`#seqPop [data-pf="${f}"]`);
  if (pf('src').value !== src) change(pf('src'), src);
  if (pf('sig').value !== sig) change(pf('sig'), sig);
  if (pf('op').value !== op) change(pf('op'), op);
  if (pf('join').value !== join) change(pf('join'), join);
  const prev = $('#pickPrev').textContent;
  click($('#pickOk'));
  return prev;
}

// ======== build the cycle
{
  click($('#bProg'));
  click($('#seqAdd'));
  ok(sim.seq.list().length === 1 && row('S0'), '+ New: SEQ1 with S0');
  change($('#dSeq [data-cf="name"]'), 'Infeed to table');
  change(row('S0').querySelector('[data-sf="name"]'), 'Conveyor runs, wait for a part');
  // S0: N CV1.RUN (the editor's default)
  click(row('S0').querySelector('.chip.add'));
  const ed = $('#stepTbl tr.aed');
  const def = [ed.querySelector('[data-af="q"]').value, ed.querySelector('[data-af="tag"]').value, ed.querySelector('[data-af="sig"]').value];
  ok(J(def) === J(['N', 'CV1', 'CV1.RUN']), '+ Action opens the editor on N CV1.RUN (the first command of the first mechanism) · ' + J(def));
  click(ed.querySelector('[data-ae="ok"]'));
  ok(J(full().steps[0].actions) === J([{ q: 'N', sig: 'CV1.RUN' }]), 'OK: S0 holds N CV1.RUN');
  // S1 push: + Step after S0
  click(row('S0')); click($('#stepAdd'));
  let c = full();
  ok(c.steps.map(s => s.id).join() === 'S0,S1' && transFrom(c, 'S0').length === 1 && transFrom(c, 'S0')[0].to[0] === 'S1' && transFrom(c, 'S0')[0].cond === 'TRUE', '+ Step: S1 after S0, with T0 S0 → S1 WHEN TRUE');
  const t0 = transFrom(c, 'S0')[0].id;
  const pv0 = pick(t0, 'PE1', 'PE1.ON');
  ok(full().trans.find(t => t.id === t0).cond === 'PE1.ON', 'picker: PE1 → ON → = TRUE → Replace gives T0 WHEN PE1.ON · ' + pv0);
  change(row('S1').querySelector('[data-sf="name"]'), 'Push the part onto the table');
  const puCmds = addAction('S1', 'N', 'PU1', 'PU1.EXT');
  ok(J(puCmds) === J(['PU1.FIRE', 'PU1.EXT']), 'the commands of PU1 for N: FIRE, EXT · ' + J(puCmds));
  change(row('S1').querySelector('[data-sf="timeout"]'), '3');
  // S2 retract
  click(row('S1')); click($('#stepAdd'));
  c = full();
  const t1 = transFrom(c, 'S1')[0].id;
  pick(t1, 'PU1', 'PU1.AT_EXT');
  change(row('S2').querySelector('[data-sf="name"]'), 'Retract');
  change(row('S2').querySelector('[data-sf="timeout"]'), '3');
  // S3 index
  click(row('S2')); click($('#stepAdd'));
  c = full();
  const t2 = transFrom(c, 'S2')[0].id;
  pick(t2, 'PU1', 'PU1.AT_RET');
  change(row('S3').querySelector('[data-sf="name"]'), 'Index the table');
  const rtCmds = addAction('S3', 'P', 'RT1', 'RT1.INDEX');
  ok(J(rtCmds) === J(['RT1.INDEX', 'RT1.GOTO', 'RT1.HOME']), 'the commands of RT1 for P: INDEX, GOTO, HOME · ' + J(rtCmds));
  change(row('S3').querySelector('[data-sf="timeout"]'), '5');
  // back to S0 when the table is in position: + Branch on the last step goes to S0
  click(row('S3').querySelector('[data-ta="add"]'));
  c = full();
  const back = transFrom(c, 'S3');
  ok(back.length === 1 && back[0].to[0] === 'S0', '+ Branch on the last step: a transition S3 → S0 (wraps to the first step) · ' + J(back.map(t => t.to)));
  pick(back[0].id, 'RT1', 'RT1.INPOS');
  change($('#dSeq [data-cf="cycle"]'), 'S0');
  c = full();
  ok(c.cycle === 'S0' && J(c.trans.map(t => [t.from[0], t.to[0], t.cond])) === J([['S0', 'S1', 'PE1.ON'], ['S1', 'S2', 'PU1.AT_EXT'], ['S2', 'S3', 'PU1.AT_RET'], ['S3', 'S0', 'RT1.INPOS']]),
    'the owner cycle built through the UI only: S0 N CV1.RUN → PE1.ON → S1 N PU1.EXT → AT_EXT → S2 → AT_RET → S3 P RT1.INDEX → INPOS → S0; Cycle S0 · ' + J(c.trans.map(t => [t.from[0], t.to[0], t.cond])));
  ok(!$$('#seqProbs .lprob').length, 'no problem shown under the table · ' + $$('#seqProbs .lprob').map(x => x.textContent).join(' | '));
}

// ======== run it from the operator panel
{
  click($('#opStart'));
  ok(S.play === true, 'Start presses Play');
  sim.run.pause();
  sim.run.advance(60); live();
  const st = sim.seq.state(), cy = st.charts[0].cycles, unl = sim.run.events().filter(e => e.kind === 'unload').length;
  ok(st.state === 'run' && !sim.run.events().filter(e => e.kind === 'alarm').length && cy.n >= 9 && unl >= 7, `60 s: ${cy.n} cycles (avg ${cy.avg} s), ${unl} parts unloaded by the table, no alarm`);
  ok(/Cycles \d+/.test($('#opCycle').textContent) && $('#opState').textContent === 'RUN' && $$('#stepTbl tr.act').length === 1, 'the panel shows RUN and the cycle count; one active row in the table · ' + $('#opCycle').textContent);
  click($('#opStop'));
  ok(sim.seq.state().state === 'stop' && $('#opState').textContent === 'STOP' && !$('#opStart').disabled && $('#opStop').disabled, 'Stop (paused): STOP; Start enabled, Stop disabled');
  click($('#opStart')); sim.run.pause(); sim.run.advance(1); live();
  ok(sim.seq.state().state === 'run', 'Start from STOP: RUN again');
  sim.run.reset();
}

// ======== R10-4: the action editor's commands per valve (cylinder, gripper single / double, cup), for N S R P
{
  sim.app.new({ title: 'valves' });
  const c1 = sim.line.add({ preset: 'cylIso50', pos: [0, 0, 0] });
  sim.line.add({ preset: 'cylC32', pos: [0, 600, 0], params: { valve: 'bi' } });
  sim.line.add({ preset: 'grip16', pos: [1000, 0, 0] });
  sim.line.add({ preset: 'grip16', pos: [1000, 600, 0], params: { valve: 'bi' } });
  sim.line.add({ preset: 'cup30', pos: [2000, 0, 0] });
  A.progDock.renderDock(true);
  click($('#seqAdd'));
  const lists = q => {
    click(row('S0').querySelector('.chip.add'));
    change($('#stepTbl tr.aed [data-af="q"]'), q);
    const out = {};
    for (const tag of opts($('#stepTbl tr.aed [data-af="tag"]')).filter(t => !t.startsWith('@'))) { change($('#stepTbl tr.aed [data-af="tag"]'), tag); out[tag] = opts($('#stepTbl tr.aed [data-af="sig"]')).join('/'); }
    click($('#stepTbl tr.aed [data-ae="cancel"]'));
    return J(out);
  };
  const want = J({ CYL1: 'CYL1.EXT', CYL2: 'CYL2.EXT/CYL2.RET', GR1: 'GR1.CLOSE', GR2: 'GR2.CLOSE/GR2.OPEN', VC1: 'VC1.VAC' });
  const got = ['N', 'S', 'R', 'P'].map(lists);
  ok(got.every(g => g === want), 'N, S, R and P list exactly: CYL1 (single) EXT; CYL2 (double) EXT, RET; GR1 (single) CLOSE; GR2 (double) CLOSE, OPEN; VC1 VAC · ' + got[0]);
  sim.line.update(c1.id, { params: { valve: 'bi' } });
  ok(lists('N').includes('"CYL1":"CYL1.EXT/CYL1.RET"'), 'CYL1 changed to a double solenoid valve: the list offers RET at once');
  // a RET written while it was a double solenoid, then the valve made single: shown as not a command, the chip red
  sim.seq.updateStep(chart().tag + '.S0', { actions: [{ q: 'N', sig: 'CYL1.RET' }] });
  sim.line.update(c1.id, { params: { valve: 'mono' } });
  A.progDock.renderDock(true);
  click(row('S0').querySelector('.chip[data-act="0"]'));
  const sel = $('#stepTbl tr.aed [data-af="sig"]'), cur = [...sel.options].find(o => o.selected);
  ok(row('S0').querySelector('.chip[data-act="0"]') && cur && cur.value === 'CYL1.RET' && /not a command/.test(cur.textContent) && $$('#seqProbs .lprob.error').some(x => /single solenoid valve: no RET coil/.test(x.textContent)),
    'an existing RET on a cylinder made single solenoid: the editor shows "CYL1.RET (not a command of CYL1 for N)", the problem is red · ' + J([cur && cur.textContent, cur && cur.disabled, $$('#seqProbs .lprob').map(x => x.className + ' ' + x.textContent)]));
  click($('#stepTbl tr.aed [data-ae="cancel"]'));
  // F4: P on a double solenoid coil is fine, on a single solenoid coil it warns
  sim.seq.updateStep(chart().tag + '.S0', { actions: [{ q: 'P', sig: 'CYL2.EXT' }, { q: 'P', sig: 'CYL2.RET' }, { q: 'P', sig: 'GR2.CLOSE' }, { q: 'P', sig: 'GR2.OPEN' }, { q: 'P', sig: 'CYL1.EXT' }] });
  const pw = sim.seq.check().flatMap(c => c.problems).filter(p => /acts for one scan/.test(p.msg)).map(p => p.msg);
  ok(pw.length === 1 && /CYL1\.EXT/.test(pw[0]), 'F4: P on CYL2.EXT / RET and GR2.CLOSE / OPEN (double solenoid) gives no warning; P on CYL1.EXT (single) does · ' + J(pw));
}

// ======== R10-2 around: addresses stay on their component through deletes, Undo / Redo
{
  sim.app.new({ title: 'addr pins' });
  const c = sim.line.add({ preset: 'conv' });
  const e = [-300, 0, 300].map(x => sim.line.add({ preset: 'eye', on: c.id, pos: [x, 0, 0] }));
  sim.io.setAddr('PE3.ON', 'I0.3'); sim.io.setAddr('PE2.ON', 'I0.2');
  const e4 = sim.line.add({ preset: 'eye', on: c.id, pos: [450, 0, 0] });
  const view = () => S.doc.items.filter(i => i.type === 'sensor').map(i => { const r = sim.io.list({ item: i.id })[0]; return `${r.key}@${r.addr || '-'}`; }).join(' ');
  const v0 = view();
  sim.line.remove(e[0].id); const v1 = view();
  sim.app.undo(); const v2 = view(); sim.app.redo(); const v3 = view();
  ok(v0 === 'PE1.ON@- PE2.ON@I0.2 PE3.ON@I0.3 PE4.ON@-' && v1 === 'PE2.ON@I0.2 PE3.ON@I0.3 PE4.ON@-' && v2 === v0 && v3 === v1,
    'three eyes with I0.2 on PE2 and I0.3 on PE3, a fourth added after: deleting PE1 keeps every tag and address (PE4 added later included), Undo / Redo exact · ' + [v0, v1, v2, v3].join(' | '));
  // R10-7: the address of a deleted component stays in the program, out of sight, and blocks its address
  sim.line.remove(e[2].id);
  const e5 = sim.line.add({ preset: 'eye', on: c.id, pos: [600, 0, 0] }), k5 = sim.io.list({ item: e5.id })[0].key;
  let err = null; try { sim.io.setAddr(k5, 'I0.3'); } catch (x) { err = x; }
  ok(!err && sim.io.list({ item: e5.id })[0].addr === 'I0.3', `R10-7: PE3 (I0.3) deleted, a new eye ${k5} can take I0.3 (the deleted component's address is not kept out of sight; Undo of the delete still brings it back) · ` + (err && err.message) + ' · addr ' + J(S.doc.prog.addr));
  sim.app.undo(); sim.app.undo(); sim.app.undo(); // the address of PE5, the add of PE5, the delete of PE3
  ok(view().includes('PE3.ON@I0.3'), 'Undo of the delete brings PE3 back with I0.3 · ' + view());
}

// ======== F7: inspect-reject with a camera that sees no whole product (result none): every part pushed out, no alarm
{
  sim.app.new({ title: 'inspect no read' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2500, W: 300, H: 750, v: 150, feed: 3, end: 'remove', ngEvery: 2 } });
  sim.line.add({ preset: 'eye', on: c.id, pos: [0, 0, 0] });
  const cam = sim.line.add({ preset: 'cam', pos: [-60, 3000, 1230], params: { trig: 'logic' } });
  const pu = sim.line.add({ preset: 'pusher', on: c.id, pos: [0, -150, 0], params: { S: 400 } });
  const ch = sim.seq.fromTemplate('inspect-reject', { sensor: 'PE1', camera: cam.id, pusher: pu.id });
  sim.run.advance(40);
  const ev = k => sim.run.events().filter(e => e.kind === k), ins = ev('inspect'), cy = sim.seq.state().charts[0].cycles;
  ok(ch.trans[1].cond === 'CAM1.DONE AND NOT CAM1.OK' && ins.length >= 10 && ins.every(e => e.result === 'none') && ev('reject').length === ins.length && !ev('remove').length && !ev('alarm').length && cy.n >= ins.length - 1,
    `inspect-reject, camera looking away: ${ins.length} inspections all "none", ${ev('reject').length} pushed out, none passed on, ${cy.n} cycles, no alarm (before fix 1: a watchdog FAULT at the first part)`);
  sim.run.reset();
}

// ======== F6 / R10-6: Help links
{
  // sim.help.topic().text shows a [[link]] as the linked topic's title
  const tx = id => sim.help.topic(id).text, title = sim.help.topics().find(z => z.id === 'program').title;
  const linked = id => tx(id).includes(title) || tx(id).includes('[[program]]');
  ok(linked('mech') && linked('line') && /tĩnh/.test(tx('line')) && /xi lanh khí nén, tay kẹp, giác hút chuyển động khi chương trình đóng van của chúng \(xem /.test(tx('line')), `Help: mech and line link the program topic (${title}); the line row names the moving actuators and keeps "tĩnh"`);
}

// ======== R10-8: a single solenoid cylinder or gripper has no RET / OPEN coil in the I/O list or in assign
{
  sim.app.new({ title: 'mono io' });
  sim.line.add({ preset: 'cylIso50' }); sim.line.add({ preset: 'grip16', pos: [1000, 0, 0] }); sim.line.add({ preset: 'cylC32', pos: [0, 800, 0], params: { valve: 'bi' } });
  sim.line.add({ preset: 'plcC', pos: [0, 2000, 0] });
  const r = sim.io.assign({ all: true }), outs = sim.io.list({ dir: 'out' }).map(x => `${x.key}@${x.addr || '-'}`).join(' ');
  ok(r.dq === 4 && !/CYL1\.RET|GR1\.OPEN/.test(outs), 'R10-8: assign all gives Q addresses to CYL1.EXT, GR1.CLOSE, CYL2.EXT, CYL2.RET (4 DQ); the single solenoid valves list no RET / OPEN coil (no wire to a coil that does not exist) · dq ' + r.dq + ' · ' + outs);
}
P.end();
