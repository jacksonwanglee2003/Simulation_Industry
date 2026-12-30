// Agent C (tester), round 10: the Program dock in the built page (spec §10, B3 notes), driven through its DOM:
// - #bProg toggles the dock (body.dockOpen, aria-pressed); the tabs; Esc closes; the splitter height (keyboard,
//   setDockH) clamped and kept in the settings;
// - Sequences: + New, Duplicate, Delete, ↑ ↓ of the chart list; chart fields (name, tag rename, Enabled, Fault, Cycle);
//   the step table (+ Step inserts after the selected step in the chain, Init toggle, Timeout, ⧉ ↑ ↓ ✕); the action
//   editor (choosing a mechanism lists exactly its commands for the qualifier; OK commits one Undo step); the
//   condition picker (mechanism → signal → = FALSE / > value → AND / OR / Replace → Insert gives the text); transitions
//   TO and the Parallel / join dialog; + Branch; problems red / amber and click-to-focus; the mini SFC (steps,
//   double border of the initial step, jumps, parallel lines) and a click on it selects the row;
// - Text tab (Apply / Revert / errors line:col), Variables tab (+ Variable, type, delete);
// - in a run: edit controls disabled with the lock line, forcing, operator buttons and the chart list still work; live
//   classes (tr.act, g.act, lamps, .tv) change during the run without making the HTML again; operator buttons drive
//   sim.seq.state(); Start presses Play when the simulation is not playing; FORCED n in the status bar;
// - fonts of the dock come from the tokens (computed style of the dock root).
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, A, d, w, key } = P;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const click = el => { if (!el) throw new Error('no element to click'); if (el.click) el.click(); else el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const change = (el, v) => { if (!el) throw new Error('no element to change'); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const opts = sel => [...sel.options].map(o => o.value);
const live = () => A.progDock.refreshProg();

sim.app.new({ title: 'r10 dock' });
const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1500, W: 300, H: 750, v: 150, feed: 4, end: 'stop' } });
const pe = sim.line.add({ preset: 'eye', on: cv.id, pos: [550, 0, 0] });
const pu = sim.line.add({ preset: 'pusher', on: cv.id, pos: [550, -150, 0], params: { S: 400 } });
const rt = sim.line.add({ preset: 'rot', pos: [550, 450, 0], params: { D: 500, H: 750, mode: 'trig', step: 90, out: 180 } });
const cy = sim.line.add({ preset: 'cylIso50', pos: [2000, 0, 0] });
const cy2 = sim.line.add({ preset: 'cylC32', pos: [2000, 600, 0], params: { valve: 'bi' } });

// ======== open / close / tabs / size
{
  ok(!d.body.classList.contains('dockOpen') && $('#bProg') && $('#bProg').getAttribute('aria-pressed') !== 'true', 'the dock starts closed; #bProg is in the ribbon');
  ok(/Program/.test($('#bProg').title) && $('#bProg').classList.contains('line-only'), '#bProg: title "Program — …", line-only');
  click($('#bProg'));
  ok(d.body.classList.contains('dockOpen') && $('#bProg').getAttribute('aria-pressed') === 'true' && !$('#dSeq').hidden, 'click #bProg: body.dockOpen, aria-pressed true, the Sequences pane shown');
  const tabs = $$('#dock [data-dtab]').map(b => b.dataset.dtab);
  ok(J(tabs) === J(['seq', 'io', 'vars', 'text']), 'tabs seq / io / vars / text');
  for (const t of ['io', 'vars', 'text', 'seq']) click($(`#dock [data-dtab="${t}"]`));
  ok(!$('#dSeq').hidden && $('#dIo').hidden && $('#dVars').hidden && $('#dText').hidden && $('#dock [data-dtab="seq"]').getAttribute('aria-selected') === 'true' && $$('#dock [aria-selected="true"][data-dtab]').length === 1, 'switching tabs: one pane shown, one tab selected');
  const h0 = S.set.dockH;
  $('#dockGrip').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  const h1 = S.set.dockH;
  A.progDock.setDockH(5); const h2 = S.set.dockH; A.progDock.setDockH(100000); const h3 = S.set.dockH; A.progDock.setDockH(320);
  const stored = JSON.parse(w.localStorage.getItem(Object.keys(w.localStorage).find(k => (w.localStorage.getItem(k) || '').includes('"dockH"')) || 'x') || '{}');
  ok(h0 === 300 && h1 === 320 && h2 === 160 && h3 >= 160 && h3 <= 100000 && stored.dockH === 320 && $('#dock').style.height === '320px', `splitter: ArrowUp +20 px (300 → ${h1}), clamped to 160 (${h2}) and 70 % of #mid (${h3}); kept in the settings (${stored.dockH}); the dock's height style`);
  key('Escape', { target: $('#dock [data-dtab="seq"]') });
  ok(!d.body.classList.contains('dockOpen'), 'Esc with the focus in the dock closes it');
  click($('#bProg'));
}

// ======== sequences: list and chart fields
let cid;
{
  ok($('#dSeq .empty') && $('#seqAdd') && !$('#seqAdd').disabled && $('#seqDup').disabled, 'no sequence: the empty text; + New enabled, Duplicate disabled');
  click($('#seqAdd'));
  const c = sim.seq.list()[0]; cid = c.id;
  const made = sim.seq.list().length === 1 && $$('#seqList [data-chart]').length === 1 && !!$('#stepTbl tr[data-step="S0"]');
  sim.app.undo(); const undone = sim.seq.list().length === 0 && !S.doc.prog; sim.app.redo();
  ok(made && undone && sim.seq.list().length === 1 && $('#stepTbl tr[data-step="S0"]'), '+ New: a sequence with S0, one row in the list; one Undo step removes it, Redo brings it back');
  change($('#dSeq [data-cf="name"]'), 'Infeed');
  change($('#dSeq [data-cf="tag"]'), 'INF');
  change($('#dSeq [data-cf="fault"]'), 'warn');
  ok(sim.seq.get(cid).name === 'Infeed' && sim.seq.get(cid).tag === 'INF' && sim.seq.get(cid).fault === 'warn', 'chart fields: name, tag (rename), fault');
  change($('#dSeq [data-cf="tag"]'), 'PE1');
  ok(sim.seq.get(cid).tag === 'INF' && $('#dSeq [data-cf="tag"]').value === 'INF', 'a tag used by a component is refused (field reset to INF)');
  click($('#seqDup'));
  ok(sim.seq.list().length === 2 && $$('#seqList [data-chart]').length === 2 && sim.seq.list()[1].tag !== 'INF', 'Duplicate: a second sequence with its own tag');
  click($('#seqUp'));
  ok(sim.seq.list()[0].id !== cid, '↑ moves the selected (the copy) first');
  click($('#seqDel'));
  ok(sim.seq.list().length === 1 && sim.seq.list()[0].id === cid, 'Delete removes the selected sequence');
  click($(`#seqList [data-chart="${cid}"]`));
}

// ======== steps
{
  click($('#stepAdd'));
  click($('#stepAdd'));
  let c = sim.seq.get(cid);
  ok(J(c.steps.map(s => s.id)) === J(['S0', 'S1', 'S2']) && J(c.trans.map(t => [t.from[0], t.to[0], t.cond])) === J([['S0', 'S1', 'TRUE'], ['S1', 'S2', 'TRUE']]), '+ Step twice: S1 after S0 and S2 after S1, each with a TRUE transition from the step before · ' + J(c.trans));
  click($('#stepTbl tr[data-step="S0"] td.nm')); // select S0
  click($('#stepAdd'));
  c = sim.seq.get(cid);
  ok(J(c.steps.map(s => s.id)) === J(['S0', 'S3', 'S1', 'S2']) && c.trans.some(t => t.from[0] === 'S0' && t.to[0] === 'S3') && c.trans.some(t => t.from[0] === 'S3' && t.to[0] === 'S1'), '+ Step with S0 selected: S3 inserted in the chain S0 → S3 → S1 (the old outgoing transition re-pointed) · ' + J(c.trans.map(t => [t.from, t.to])));
  change($('#stepTbl tr[data-step="S3"] [data-sf="name"]'), 'Push');
  change($('#stepTbl tr[data-step="S3"] [data-sf="timeout"]'), '2.5');
  change($('#stepTbl tr[data-step="S3"] [data-sf="init"]'), true);
  c = sim.seq.get(cid);
  ok(c.steps[1].name === 'Push' && c.steps[1].timeout === 2.5 && c.steps[1].init === true, 'step name, timeout 2.5, Init');
  change($('#stepTbl tr[data-step="S3"] [data-sf="init"]'), false);
  change($('#stepTbl tr[data-step="S3"] [data-sf="timeout"]'), 'abc');
  ok(sim.seq.get(cid).steps[1].timeout === 2.5 && $('#stepTbl tr[data-step="S3"] [data-sf="timeout"]').value === '2.5', 'a bad timeout is refused, the field shows the value again');
  click($('#stepTbl tr[data-step="S3"] [data-sa="dup"]'));
  c = sim.seq.get(cid);
  ok(c.steps.length === 5 && c.steps.filter(s => s.name === 'Push').length === 2, '⧉ duplicates the step');
  const dupId = c.steps.find((s, i) => s.name === 'Push' && i > 1).id;
  click($(`#stepTbl tr[data-step="${dupId}"] [data-sa="up"]`));
  ok(sim.seq.get(cid).steps.findIndex(s => s.id === dupId) === 1, '↑ moves it up');
  click($(`#stepTbl tr[data-step="${dupId}"] [data-sa="del"]`));
  ok(sim.seq.get(cid).steps.length === 4 && !sim.seq.get(cid).steps.some(s => s.id === dupId), '✕ deletes it');
  click($('#seqRenumber'));
  ok(J(sim.seq.get(cid).steps.map(s => s.id)) === J(['S0', 'S1', 'S2', 'S3']), 'Renumber: S0 … S3 in list order');
}

// ======== action editor: mechanism → its commands
{
  const addBtn = () => $('#stepTbl tr[data-step="S1"] [data-aa]') || $('#stepTbl tr[data-step="S1"] .chip.add');
  click(addBtn());
  ok($('#stepTbl tr.aed') && $('#stepTbl tr.aed [data-af="q"]'), 'the + chip opens the inline action editor');
  change($('#stepTbl tr.aed [data-af="q"]'), 'N');
  const tagSel = $('#stepTbl tr.aed [data-af="tag"]');
  const tags = opts(tagSel).filter(v => v && !v.startsWith('@'));
  ok(['CV1', 'PU1', 'RT1', 'CYL1', 'CYL2'].every(t => tags.includes(t)) && !tags.includes('PE1'), 'N: the mechanisms with BOOL commands (CV1, PU1, RT1, CYL1, CYL2), not the sensor · ' + J(tags));
  change(tagSel, 'CYL1');
  const sigs1 = opts($('#stepTbl tr.aed [data-af="sig"]'));
  change($('#stepTbl tr.aed [data-af="tag"]'), 'CYL2');
  const sigs2 = opts($('#stepTbl tr.aed [data-af="sig"]'));
  change($('#stepTbl tr.aed [data-af="tag"]'), 'RT1');
  const sigs3 = opts($('#stepTbl tr.aed [data-af="sig"]'));
  ok(J(sigs1) === J(['CYL1.EXT']) && J(sigs2) === J(['CYL2.EXT', 'CYL2.RET']) && J(sigs3) === J(['RT1.INDEX', 'RT1.GOTO', 'RT1.HOME']), 'the commands of the chosen mechanism exactly: CYL1 (single solenoid) EXT; CYL2 (double) EXT, RET; RT1 INDEX, GOTO, HOME · ' + J([sigs1, sigs2, sigs3]));
  change($('#stepTbl tr.aed [data-af="q"]'), 'SET');
  const tagsSet = opts($('#stepTbl tr.aed [data-af="tag"]'));
  change($('#stepTbl tr.aed [data-af="tag"]'), 'RT1');
  ok(J(opts($('#stepTbl tr.aed [data-af="sig"]'))) === J(['RT1.STATION_SP']) && tagsSet.includes('CV1') && !tagsSet.includes('CYL1'), 'SET: the setpoints (RT1 → STATION_SP; CV1 for SPEED; no cylinder)');
  change($('#stepTbl tr.aed [data-af="q"]'), 'N');
  change($('#stepTbl tr.aed [data-af="tag"]'), 'PU1');
  change($('#stepTbl tr.aed [data-af="sig"]'), 'PU1.EXT');
  click($('#stepTbl tr.aed [data-ae="ok"]'));
  const stored = J(sim.seq.get(cid).steps[1].actions) === J([{ q: 'N', sig: 'PU1.EXT' }]) && !$('#stepTbl tr.aed') && $('#stepTbl tr[data-step="S1"] [data-act="0"]').textContent.includes('N PU1.EXT');
  sim.app.undo(); const un = sim.seq.get(cid).steps[1].actions.length === 0; sim.app.redo();
  ok(stored && un && sim.seq.get(cid).steps[1].actions.length === 1, 'OK: the action N PU1.EXT is stored and shown as a chip; one Undo step takes it back, Redo again');
  click($('#stepTbl tr[data-step="S1"] [data-act="0"]'));
  click($('#stepTbl tr.aed [data-ae="del"]'));
  ok(sim.seq.get(cid).steps[1].actions.length === 0, 'Remove in the editor deletes the action');
  sim.seq.updateStep('INF.S1', { actions: [{ q: 'N', sig: 'PU1.EXT' }] });
}

// ======== transitions: condition text, picker, TO, parallel, + Branch
{
  const condOf = tid => $(`#stepTbl tr[data-trans="${tid}"] [data-tf="cond"]`);
  const c0 = sim.seq.get(cid), t0 = c0.trans.find(t => t.from[0] === 'S0').id;
  change(condOf(t0), 'pe1.on and not pu1.busy');
  ok(sim.seq.get(cid).trans.find(t => t.id === t0).cond === 'PE1.ON AND NOT PU1.BUSY' && condOf(t0).value === 'PE1.ON AND NOT PU1.BUSY', 'typing a condition stores it, written as the table writes it (R10-11: pe1.on and not pu1.busy → PE1.ON AND NOT PU1.BUSY)');
  ok($('#progSigs') && [...$('#progSigs').options].some(o => o.value === 'PE1.ON') && [...$('#progSigs').options].some(o => o.value === 'S1.X'), 'the condition field has a datalist of every signal key and step flag');
  click($(`#stepTbl tr[data-trans="${t0}"] [data-ta="pick"]`));
  ok(!$('#seqPop').hidden && $('#seqPop [data-pf="src"]'), 'the picker opens');
  change($('#seqPop [data-pf="src"]'), 'CYL1');
  change($('#seqPop [data-pf="sig"]'), 'CYL1.AT_RET');
  change($('#seqPop [data-pf="op"]'), '=FALSE');
  change($('#seqPop [data-pf="join"]'), 'OR');
  const prev = $('#pickPrev').textContent;
  click($('#pickOk'));
  const cnd = sim.seq.get(cid).trans.find(t => t.id === t0).cond;
  ok(prev === 'PE1.ON AND NOT PU1.BUSY OR NOT CYL1.AT_RET' && cnd === prev && $('#seqPop').hidden, 'picker: CYL1 → AT_RET → = FALSE → OR → Insert gives "… OR NOT CYL1.AT_RET" · ' + cnd);
  click($(`#stepTbl tr[data-trans="${t0}"] [data-ta="pick"]`));
  change($('#seqPop [data-pf="src"]'), 'CYL1'); change($('#seqPop [data-pf="sig"]'), 'CYL1.POS'); change($('#seqPop [data-pf="op"]'), '>=');
  const vi = $('#seqPop [data-pf="val"]'); vi.value = '150'; vi.dispatchEvent(new w.Event('input', { bubbles: true }));
  change($('#seqPop [data-pf="join"]'), 'AND');
  click($('#pickOk'));
  const c2 = sim.seq.get(cid).trans.find(t => t.id === t0).cond;
  ok(c2 === '(PE1.ON AND NOT PU1.BUSY OR NOT CYL1.AT_RET) AND CYL1.POS >= 150', 'picker on a number: >= 150, joined by AND, the OR condition put in parentheses · ' + c2);
  click($(`#stepTbl tr[data-trans="${t0}"] [data-ta="pick"]`)); change($('#seqPop [data-pf="join"]'), 'replace');
  change($('#seqPop [data-pf="src"]'), 'PE1'); change($('#seqPop [data-pf="sig"]'), 'PE1.ON'); change($('#seqPop [data-pf="op"]'), 'RE');
  click($('#pickOk'));
  ok(sim.seq.get(cid).trans.find(t => t.id === t0).cond === 'RE(PE1.ON)', 'Replace with a rising edge: RE(PE1.ON)');
  click($(`#stepTbl tr[data-trans="${t0}"] [data-ta="pick"]`));
  key('Escape', { target: $('#seqPop [data-pf="src"]') });
  ok($('#seqPop').hidden && d.body.classList.contains('dockOpen'), 'Esc closes the picker first, not the dock');
  // TO select and + Branch
  ok(!sim.seq.get(cid).trans.some(t => t.from[0] === 'S3'), 'S3 (the last step) has no transition out yet');
  click($('#stepTbl tr[data-step="S3"] [data-ta="add"]'));
  const t3 = sim.seq.get(cid).trans.find(t => t.from[0] === 'S3');
  ok(t3 && J(t3.to) === J(['S0']) && t3.cond === 'TRUE' && J(opts($(`#stepTbl tr[data-trans="${t3.id}"] [data-tf="to"]`))) === J(['S0', 'S1', 'S2', 'S3', '__par']), '+ Branch on the last step: a TRUE transition back to S0; the TO select lists the steps and Parallel / join…');
  change($(`#stepTbl tr[data-trans="${t3.id}"] [data-tf="to"]`), 'S1');
  ok(J(sim.seq.get(cid).trans.find(t => t.id === t3.id).to) === J(['S1']), 'TO S1: a jump');
  change($(`#stepTbl tr[data-trans="${t3.id}"] [data-tf="to"]`), 'S0');
  click($('#stepTbl tr[data-step="S1"] [data-ta="add"]'));
  const br = sim.seq.get(cid).trans.filter(t => t.from[0] === 'S1');
  ok(br.length === 2 && br[1].cond === 'TRUE', '+ Branch adds a second transition out of S1 (an alternative)');
  change($(`#stepTbl tr[data-trans="${br[1].id}"] [data-tf="to"]`), '__par');
  ok($('#modal').classList.contains('open') && $$('#mbox input[type=checkbox]').length >= 8, 'Parallel / join… opens the dialog with FROM and TO check boxes');
  const boxes = $$('#mbox fieldset')[1].querySelectorAll('input[type=checkbox]');
  for (const b of boxes) if (['S2', 'S3'].includes(b.value || b.dataset.s || b.getAttribute('data-step'))) { b.checked = true; } else b.checked = false;
  const okB = $$('#mbox button, #modal button').find(b => /^(OK|Apply)$/i.test(b.textContent.trim()));
  if (okB) click(okB);
  const par = sim.seq.get(cid).trans.find(t => t.id === br[1].id);
  ok(par && J(par.to) === J(['S2', 'S3']), 'the dialog makes a parallel split S1 → S2 + S3 · ' + J(par && par.to));
  click($(`#stepTbl tr[data-trans="${br[1].id}"] [data-ta="del"]`));
  ok(!sim.seq.get(cid).trans.some(t => t.id === br[1].id), '✕ on a transition deletes it');
}

// ======== problems and the SFC
{
  sim.seq.updateStep('INF.S2', { actions: [{ q: 'N', sig: 'CYL1.EXT' }, { q: 'P', sig: 'CV1.RUN' }] });
  const t2 = sim.seq.get(cid).trans.find(t => t.from[0] === 'S2');
  sim.seq.updateTrans(`INF.${t2.id}`, { cond: 'CYL1.AT_EXT' });
  const tb = sim.seq.addTrans('INF', { from: 'S2', to: 'S3', cond: 'S2.T > 5s' });
  A.world.doc.prog.charts[0].trans.find(t => t.id === tb.id).cond = 'PE1.ON AND'; // a broken condition, as an old file could hold
  A.progDock.renderDock(true);
  const errs = $$('#seqProbs .lprob.error'), warns = $$('#seqProbs .lprob.warn');
  ok(errs.length >= 1 && warns.length >= 1 && errs.some(e => /expected a value after AND/.test(e.textContent)) && warns.some(e => /acts for one scan/.test(e.textContent)), `problems: ${errs.length} red (.lprob.error: the broken condition), ${warns.length} amber (.lprob.warn: P on a level output)`);
  click(errs.find(e => /expected a value/.test(e.textContent)));
  ok(d.activeElement && d.activeElement.dataset.tf === 'cond' && d.activeElement.closest('tr').dataset.trans === tb.id, 'a click on the problem focuses the condition of that transition');
  ok($('#seqList [data-chart].bad'), 'the chart with an error is marked bad in the list');
  A.world.doc.prog.charts[0].trans = A.world.doc.prog.charts[0].trans.filter(t => t.id !== tb.id); A.progDock.renderDock(true);
  sim.seq.updateStep('INF.S2', { actions: [{ q: 'N', sig: 'CYL1.EXT' }] });
  const svg = $('#sfc svg');
  ok(svg && $$('#sfc g[data-step]').length === 4 && /→ S0/.test(svg.textContent), 'the mini SFC: one group per step, the jump back drawn as → S0');
  const h = A.sfcSVG({ id: 'x', tag: 'X', steps: [{ id: 'S0', init: true, name: '', actions: [] }, { id: 'S1', init: false, name: '', actions: [] }, { id: 'S2', init: false, name: '', actions: [] }], trans: [{ id: 'T0', from: ['S0'], to: ['S1', 'S2'], cond: 'TRUE' }, { id: 'T1', from: ['S1', 'S2'], to: ['S0'], cond: 'A' }] }, { active: ['S1'] });
  ok(/data-step="S0"/.test(h) && /<g[^>]*data-step="S1"[^>]*class="[^"]*act/.test(h) || /<g[^>]*class="[^"]*act[^"]*"[^>]*data-step="S1"/.test(h), 'sfcSVG marks the active step act');
  click($('#sfc g[data-step="S2"] rect') || $('#sfc g[data-step="S2"]'));
  ok($('#stepTbl tr[data-step="S2"]').classList.contains('sel'), 'a click on a step of the SFC selects its row');
}

// ======== variables and text tabs
{
  click($('#dock [data-dtab="vars"]'));
  click($('#varAdd'));
  const v = sim.seq.vars();
  ok(v.length === 1 && $$('#varTbl tr[data-var]').length === 1, '+ Variable adds a BOOL variable');
  change($(`#varTbl tr[data-var="${v[0].name}"] [data-vf="type"]`), 'INT');
  change($(`#varTbl tr[data-var="${v[0].name}"] [data-vf="name"]`), 'nCount');
  ok(sim.seq.vars()[0].type === 'INT' && sim.seq.vars()[0].name === 'nCount', 'type and name edited in the table');
  click($('#dock [data-dtab="text"]'));
  const type = v => { const t = $('#progText'); t.value = v; t.dispatchEvent(new w.Event('input', { bubbles: true })); };
  ok($('#progText') && $('#progText').value === sim.seq.text(), 'the Text tab shows the program text');
  type($('#progText').value.replace(/STEP S0 INITIAL "[^"]*"/, 'STEP S0 INITIAL "Wait"'));
  click($('#textApply'));
  ok(sim.seq.get(cid).steps[0].name === 'Wait' && !$('#textErr').textContent.trim(), 'Apply replaces the program from the text');
  type($('#progText').value + '\nSEQUENCE X9 "bad"\n  STEP S0 INITIAL\n  TRANSITION T0 FROM S0 TO S0 WHEN PE1.ON AND\nEND_SEQUENCE\n');
  const before = J(S.doc.prog);
  click($('#textApply'));
  ok(/\d+:\d+/.test($('#textErr').textContent) && /expected a value after AND/.test($('#textErr').textContent) && J(S.doc.prog) === before, 'Apply with an error: "line:col msg" lines in #textErr, nothing changed · ' + $('#textErr').textContent.trim().slice(0, 80));
  click($('#textRevert'));
  ok($('#progText').value === sim.seq.text(), 'Revert shows the program again');
  click($('#dock [data-dtab="seq"]'));
}

// ======== a run: locked edits, live classes, operator panel, forcing
{
  sim.seq.setText(`PROGRAM AUTO
SEQUENCE SEQ1 "Cyl"
  STEP S0 INITIAL "Out"
    N CYL1.EXT
  TRANSITION T0 FROM S0 TO S1 WHEN CYL1.AT_EXT
  STEP S1 "In" TIMEOUT 5s
  TRANSITION T1 FROM S1 TO S0 WHEN CYL1.AT_RET
END_SEQUENCE
`);
  A.progDock.renderDock(true);
  ok($('#opState').textContent === 'READY' && $('#opLamp').className === 'idle' && !$('#opStart').disabled && $('#opStop').disabled, 'before the run: READY, lamp idle, Start enabled, Stop disabled');
  sim.run.advance(0.2); live();
  const tbl = $('#stepTbl');
  ok($('#stepTbl tr[data-step="S0"]').classList.contains('act') && !$('#stepTbl tr[data-step="S1"]').classList.contains('act') && $('#sfc g[data-step="S0"]').classList.contains('act') && $('#stepTbl tr[data-step="S0"] .lamp.on'),
    'in the run: the active step row (tr.act), its lamp and its SFC box (g.act)');
  ok($('#stepTbl') === tbl, 'the step table was not made again by the live refresh');
  ok($('#dSeq [data-cf="name"]').disabled && $('#stepAdd').disabled && $('#stepTbl [data-sf="name"]').disabled && /Editing is locked while the simulation runs/.test($('#dSeq').textContent), 'locked: edit controls disabled, the lock line shown');
  ok(!$('#opStop').disabled && $('#opState').textContent === 'RUN' && $('#opLamp').className === 'run', 'operator panel live: RUN, Stop enabled');
  sim.run.advance(1); live();
  ok($('#stepTbl tr[data-step="S1"]').classList.contains('act') || $('#stepTbl tr[data-step="S0"]').classList.contains('act'), 'the active row follows the run');
  const tv = $(`#stepTbl tr[data-trans="T1"] .tv`);
  ok(tv && (tv.classList.contains('t') || tv.classList.contains('f')), 'the live cell .tv of a transition shows t / f');
  click($('#opStop'));
  ok(sim.seq.state().state === 'stop' && $('#opState').textContent === 'STOP', 'Stop button → sim.seq.state() stop, STOP shown');
  click($('#opStepMode'));
  ok(sim.seq.state().stepMode === true && $('#opStepMode').getAttribute('aria-pressed') === 'true', 'Step mode button → stepMode, aria-pressed');
  click($('#opStart'));
  const played = S.play; sim.run.pause(); sim.run.advance(0.05); live();
  click($('#opNext'));
  ok(played && sim.seq.state().state === 'run' && sim.seq.state().nextPending === true, 'Start (it presses Play: paused run) then Next: RUN, Next pending');
  click($('#opStepMode')); click($('#opReset'));
  ok(sim.seq.state().state === 'idle' && $('#opState').textContent === 'IDLE', 'Reset button → idle');
  // forcing from the I/O tab
  click($('#dock [data-dtab="io"]'));
  const fsel = $('#ioTbl tr[data-key="PE1.ON"] [data-io="force"]');
  ok(fsel && !fsel.disabled && $('#ioTbl [data-io="addr"]').disabled, 'in a run the force select works, the address fields are locked');
  change(fsel, '1');
  ok(sim.io.forces().length === 1 && sim.io.forces()[0].key === 'PE1.ON' && $('#ioTbl tr[data-key="PE1.ON"]').classList.contains('forced') && !$('#sbForce').hidden && $('#sbForce').textContent === 'FORCED 1', 'forcing PE1.ON ON: forced row, FORCED 1 in the status bar');
  click($('#ioClear'));
  ok(sim.io.forces().length === 0 && $('#sbForce').hidden, 'Clear forces removes them; the badge hides');
  sim.run.reset(); click($('#dock [data-dtab="seq"]'));
  ok(!$('#dSeq [data-cf="name"]').disabled, 'after Reset the edit controls are enabled again');
  ok(!S.play, 'not playing');
  click($('#opStart'));
  ok(S.play === true, 'Start when the simulation is not playing presses Play');
  sim.run.pause(); sim.run.reset();
}

// ======== round 10 fix 1 (F2): Start stays pressable in RUN and gives OP.START for one scan; Stop's last scan
{
  sim.seq.setText(`PROGRAM AUTO
SEQUENCE SEQ1 "Panel"
  STEP S0 INITIAL "Ready"
  TRANSITION T0 FROM S0 TO S1 WHEN OP.START
  STEP S1 "Run"
    N CV1.RUN
  TRANSITION T1 FROM S1 TO S2 WHEN OP.STOP
  STEP S2 "Cycle stop"
END_SEQUENCE
`);
  A.progDock.renderDock(true);
  sim.run.advance(0.5); live();
  ok(sim.seq.state().state === 'run' && sim.seq.state().charts[0].active.join() === 'S0' && !$('#opStart').disabled && /OP\.START/.test($('#opStart').title), 'in RUN the Start button is enabled (its tooltip names OP.START); S0 waits for OP.START');
  click($('#opStart')); // paused: applied at once, OP.START TRUE for the next scan
  sim.run.advance(0.1); live();
  ok(sim.seq.state().charts[0].active.join() === 'S1' && sim.seq.state().state === 'run', 'Start in RUN: S0 → S1 (a step waiting for the Start button)');
  click($('#opStop'));
  ok(sim.seq.state().state === 'stop' && sim.seq.state().charts[0].active.join() === 'S2' && $('#opState').textContent === 'STOP', 'Stop (paused): its last scan with OP.STOP TRUE moves S1 → S2 (cycle stop), then STOP');
  sim.run.reset();
}

// ======== fonts: the dock uses the tokens
{
  const cs = w.getComputedStyle($('#dock'));
  const root = w.getComputedStyle(d.documentElement);
  const ui = root.getPropertyValue('--font-ui').trim(), sm = root.getPropertyValue('--fs-sm').trim();
  ok(/Segoe UI/.test(ui) && sm === '12px', `the tokens --font-ui (${ui.slice(0, 30)}…) and --fs-sm 12px are defined`);
  ok(/var\(--fs-sm\)|12px/.test(cs.font || cs.fontSize) || cs.fontSize === '12px' || /var\(--fs-sm\)/.test($('#dock').style.font || ''), `the dock font size is --fs-sm (${cs.fontSize || cs.font})`);
}
P.end();
