// Line Logic in the app: the Line Logic button opens the PropertyManager; + Add Rule, the When and Then fields,
// + Add Action, Delete Rule, each one Undo step; a rule naming a deleted photo eye shows red and Play does not throw;
// fields locked during a run with the times each rule fired; rules survive Save → Open, Undo/Redo, Reset and a
// reload of the page (browser storage); Esc and Close close it, F1 opens the Help topic; and sim.logic: schema,
// add, list, get, update, enable, remove, check, with coded errors and one Undo step per call.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A, key } = P;
const pane = () => d.getElementById('pane'), btn = d.getElementById('bLogic');
const conv = S.doc.items.find(i => i.name === 'Infeed Conveyor');
sim.line.update(conv.id, { params: { v: 150, feed: 3 } });
const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [500, 0, 0] });

// ---- the button and the PropertyManager
ok(btn && btn.closest('#mm') && btn.classList.contains('line-only') && btn.querySelector('svg[data-ic=logic]') && btn.querySelector('svg').innerHTML.length > 50, 'Line Logic is a button of the Motion Study bar with its own icon');
btn.click();
ok(S.pm === 'logic' && btn.classList.contains('on') && btn.getAttribute('aria-pressed') === 'true' && /Line Logic/.test(pane().querySelector('h2').textContent), 'it opens the Line Logic PropertyManager in the Properties panel');
ok(/No rules yet/.test(pane().textContent) && d.getElementById('lAdd'), 'no rules yet, and a + Add Rule button');
key('F1'); ok(sim.help.state().topic === 'automation', 'F1 with Line Logic open opens the Help topic Cảm biến, logic và kiểm tra'); key('Escape');

const u0 = sim.app.state().undo;
d.getElementById('lAdd').click();
let r = S.doc.logic && S.doc.logic[0];
ok(r && r.when.type === 'sensor' && r.when.id === eye.id && r.when.edge === 'on' && r.then.length === 1 && r.then[0].do === 'conveyor' && r.then[0].run === false && sim.app.state().undo === u0 + 1, '+ Add Rule: "When the photo eye turns ON, Then Stop a conveyor", one Undo step');
const box = () => pane().querySelector(`[data-rule="${r.id}"]`);
ok(box() && box().querySelector('[data-lw=type]').value === 'sensor' && box().querySelector('[data-lw=id]').value === eye.id && box().querySelector('[data-la=do]').value === 'conveyor', 'the rule shows its When and Then');
const set = (sel, v) => { const el = box().querySelector(sel); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); r = S.doc.logic[0]; };
set('[data-la=id][data-ai="0"]', conv.id);
ok(r.then[0].id === conv.id && /Photo Eye ON → Stop Infeed Conveyor/.test(box().querySelector('.ltext').textContent), 'choosing the conveyor: the rule reads "Photo Eye ON → Stop Infeed Conveyor"');
box().querySelector('[data-laadd]').click(); r = S.doc.logic[0];
ok(r.then.length === 2 && r.then[1].do === 'wait' && r.then[1].s === 1, '+ Add Action adds a Wait 1 s');
set('[data-la=s][data-ai="1"]', '2');
box().querySelector('[data-laadd]').click(); r = S.doc.logic[0];
set('[data-la=do][data-ai="2"]', 'conveyor'); set('[data-la=run][data-ai="2"]', '1');
ok(JSON.stringify(r.then) === JSON.stringify([{ do: 'conveyor', id: conv.id, run: false }, { do: 'wait', s: 2 }, { do: 'conveyor', id: conv.id, run: true }]), 'Then: Stop, Wait 2 s, Run, edited in the fields');
const nm = box().querySelector('[data-lr=name]'); nm.value = 'Stop at the eye'; nm.dispatchEvent(new w.Event('change', { bubbles: true })); r = S.doc.logic[0];
ok(r.name === 'Stop at the eye', 'the name is edited in place');
const steps = sim.app.state().undo - u0;
ok(steps === 7, `each change was one Undo step (${steps})`);
sim.app.undo(); ok(S.doc.logic[0].name !== 'Stop at the eye', 'Undo takes the last change back'); sim.app.redo(); ok(S.doc.logic[0].name === 'Stop at the eye', 'Redo brings it back');

// ---- run: the conveyor stops at the eye for 2 s, fields locked, fired counts
sim.run.advance(7.95);
const belt0 = A.world.belt.get(conv.id);
sim.run.advance(1.5);
ok(Math.abs(A.world.belt.get(conv.id) - belt0) < 1e-9 && sim.run.equipment().conveyors.find(c => c.id === conv.id).running === false, 'Play: the box reached the eye and the conveyor stands (sim.run.sensors says not running)');
ok(box().querySelector('[data-lw=type]').disabled && !d.getElementById('lAdd') === false && d.getElementById('lAdd').disabled && /locked/.test(pane().textContent), 'during the run the rules are locked');
ok(box().querySelector('.lfired') && box().querySelector('.lfired').textContent === '1×', 'and the rule shows it fired once');
sim.run.advance(1);
ok(A.world.belt.get(conv.id) > belt0 + 50, 'after 2 s the conveyor runs again');
ok(sim.run.events({ kind: 'rule' }).length === 1 && sim.run.events({ kind: 'rule' })[0].id === r.id, 'a rule event');
sim.run.reset();
ok(S.doc.logic.length === 1 && S.doc.logic[0].name === 'Stop at the eye' && !box().querySelector('.lfired'), 'Reset keeps the rule (the state is cleared)');

// ---- Save → Open, browser storage
const file = sim.app.getDocument();
ok(Array.isArray(file.logic) && file.logic.length === 1 && file.logic[0].then.length === 3, 'Save writes the rules in the line file (logic)');
sim.app.new({ title: 'x' }); ok(!S.doc.logic, 'New: no rules');
await sim.app.loadDocument(file); ok(S.doc.logic && S.doc.logic[0].name === 'Stop at the eye' && S.doc.logic[0].when.id === eye.id, 'Open brings them back');
await P.sleep(400);
const stored = JSON.parse(w.localStorage.getItem('vsim3d-doc') || '{}');
ok(Array.isArray(stored.logic) && stored.logic.length === 1, 'the line kept in the browser has the rules');
const P2 = await simPage({ storage: Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)])) });
ok(P2.S.doc.logic && P2.S.doc.logic[0].name === 'Stop at the eye', 'a reload of the page opens the line with its rules');
P2.w.close();

// ---- a deleted photo eye: red, skipped, Play does not throw
sim.line.remove(eye.id);
ok(box().classList.contains('bad') && /deleted/.test(box().querySelector('.lprob.error').textContent) && /skipped in the run/.test(box().textContent), 'deleting the photo eye shows the rule red (deleted, skipped in the run)');
ok(sim.logic.check().length === 1 && sim.logic.check()[0].problems[0].level === 'error', 'sim.logic.check() reports it');
let threw = null; try { sim.run.advance(10); } catch (e) { threw = e; }
ok(!threw && !sim.run.events({ kind: 'rule' }).length, 'Play does not throw; the rule does not fire');
sim.run.reset(); sim.app.undo(); ok(S.doc.items.some(i => i.id === eye.id) && !box().classList.contains('bad'), 'Undo of the delete: the rule works again');

// ---- Delete Rule, Close, Esc
box().querySelector('[data-ldel]').click(); ok(!S.doc.logic, 'Delete Rule removes it (no rules: the line has no logic, saved as before)'); sim.app.undo();
d.getElementById('lClose').click(); ok(!S.pm && !btn.classList.contains('on') && !pane().querySelector('[data-rule]'), 'Close closes Line Logic');
btn.click(); key('Escape'); ok(!S.pm, 'Esc closes it too'); btn.click(); btn.click(); ok(!S.pm, 'and the button toggles it');

// ---- sim.logic
const sc = sim.logic.schema();
ok(sc.triggers.map(t => t.type).join() === 'sensor,camera,timer,start' && sc.actions.map(a => a.do).join() === 'conveyor,axis,rotary,camera,pusher,wait' && sc.actions.find(a => a.do === 'axis').item === 'linear', 'sim.logic.schema(): the triggers and actions with what they name');
const ax = S.doc.items.find(i => i.name === 'X Scan Axis');
const u1 = sim.app.state().undo;
const r2 = sim.logic.add({ name: 'Scan', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'axis', id: ax.id, to: 'B' }] });
ok(r2.id && r2.name === 'Scan' && sim.app.state().undo === u1 + 1 && r2.text === 'Photo Eye ON → X Scan Axis Go to B', 'sim.logic.add: one Undo step, the rule in words');
ok(r2.problems.length === 1 && r2.problems[0].level === 'warn' && /Triggered/.test(r2.problems[0].msg), 'it warns: the axis is not in Triggered mode');
sim.line.update(ax.id, { params: { mode: 'trig' } });
ok(!sim.logic.get(r2.id).problems.length, 'with Motion type Triggered the warning goes');
sim.run.advance(12);
ok(sim.run.equipment().axes.find(a => a.id === ax.id).position === 350, 'the run moved the axis to B (350) at the eye');
ok(sim.logic.get(r2.id).fired === 1 && sim.logic.list().length === 2, 'sim.logic.get during a run: fired 1');
ok((await err(() => sim.logic.add({ when: { type: 'start' }, then: [] }))).code === 'RUNNING', 'adding a rule during a run: RUNNING (was BUSY)');
sim.run.reset();
const r3 = sim.logic.update(r2.id, { delay: 0.5, then: [{ do: 'axis', id: ax.id, to: 'A' }] });
ok(r3.delay === 0.5 && r3.then[0].to === 'A' && r3.name === 'Scan', 'sim.logic.update replaces the fields given');
ok(sim.logic.update(r2.id, { enabled: false }).enabled === false && !S.doc.logic.find(x => x.id === r2.id).on, 'sim.logic.update(id, { enabled: false })');
ok(sim.logic.remove(r2.id).removed[0] === r2.id && sim.logic.list().length === 1, 'sim.logic.remove');
const cases = [
  [() => sim.logic.add({ when: { type: 'bogus' }, then: [] }), 'BAD_ARG', /when\.type must be one of/],
  [() => sim.logic.add({ when: { type: 'sensor', id: 'nope' }, then: [] }), 'NOT_FOUND', /no component nope/],
  [() => sim.logic.add({ when: { type: 'sensor', id: conv.id }, then: [] }), 'BAD_ARG', /is a conveyor, not a photo eye/],
  [() => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: conv.id }] }), 'BAD_ARG', /run must be true \(Run\) or false \(Stop\)/],
  [() => sim.logic.add({ when: { type: 'timer' }, then: [] }), 'BAD_ARG', /every/],
  [() => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'fly' }] }), 'BAD_ARG', /then\[0\]\.do must be one of/],
  [() => sim.logic.add({ when: { type: 'start' }, then: [], color: 'red' }), 'BAD_ARG', /unknown option rule\.color/],
  [() => sim.logic.get('r-nope'), 'NOT_FOUND', /sim\.logic\.list\(\)/],
];
for (const [fn, code, re] of cases) { const e = await err(fn); ok(e && e.code === code && re.test(e.message), `sim.logic error ${code}: ${e && e.message}`); }
ok(sim.logic.list().length === 1, 'failed calls changed nothing');
sim.app.setMode('assembly'); ok((await err(() => sim.logic.list())).code === 'WRONG_MODE', 'sim.logic in Assembly: WRONG_MODE'); sim.app.setMode('line');
ok(sim.describe('logic').length === 7 && sim.describe('logic').every(e => e.example.includes('sim.logic.')), 'describe(logic): 7 functions with examples (logic.enable is now update { enabled })');
P.end();
