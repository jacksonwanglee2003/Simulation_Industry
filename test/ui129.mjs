// Agent C round 11 — C91: API calls made in the sketch while the user's Modify box is open on one of its dimensions
// (round 11 fix: the API call closes the box first; the C91 checks below were rewritten to that rule by B). Cancel in the box must put back only the box's own dimension,
// not what the API changed meanwhile (the calls reported success), and a later try in the box (Rebuild, arrows, OK)
// must not fold the API's change into the box's one Undo step. S1 (docs) and S3 (trim) checked as well.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S, A = w.__app;
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const box = () => d.querySelector('.dimdlg');
const press = a => box().querySelector(`button[data-a="${a}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const v = id => { const r = sim.part.sketch().relations.find(x => x.id === id); return r ? r.value : null; };

let n = 0;
async function setup() {
  if (S.mode !== 'part') { await sim.part.open(); await settle(); }
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
  sim.part.new({ name: 'C129_' + (++n) }); await tick();
  const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }, { type: 'line', a: [0, 5], b: [8, 5] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }, { type: 'distance', refs: ['L2'], value: 8 }] });
  await settle();
  return sk.relations.filter(r => r.type === 'distance').map(r => r.id);
}

// ---- control: Cancel with nothing else changed puts the value back and leaves no step (still right)
{
  const [d1] = await setup();
  const u0 = S.pe.undo.length;
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  press('cancel'); await tick(); await settle();
  ok(v(d1) === 10 && S.pe.undo.length === u0, `control: Cancel puts the box's value back (${v(d1)}) and leaves no step (${S.pe.undo.length - u0})`);
}
// ---- C91 (rewritten round 11 to the lead's rule: an API call that changes the part closes the Modify box first;
// a value typed but not applied is dropped, a value applied with Rebuild stays as its own Undo step)
// C91a: the API sets another dimension while the box is open
{
  const [d1, d2] = await setup();
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  const r = sim.part.setDimension(d2, 9); await settle();
  const gone = !box(), now = `${v(d1)},${v(d2)}`;
  sim.app.undo(); await settle(); const u1 = `${v(d1)},${v(d2)}`;
  sim.app.undo(); await settle(); const u2 = `${v(d1)},${v(d2)}`;
  ok(r.value === 9 && gone && now === '12,9' && u1 === '12,8' && u2 === '10,8', `C91: sim.part.setDimension closes the box first: the box's applied 12 stays as its own step, the API's 9 is a step of its own (box gone ${gone}; ${now}; one undo ${u1}; two ${u2})`);
}
// C91b: the API adds an entity while the box is open; nothing the box can do afterwards takes it back
{
  const [d1] = await setup();
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  const [c] = sim.part.sketchAdd([{ type: 'circle', c: [30, 30], r: 3 }]); await settle();
  const has = sim.part.sketch().entities.some(e => e.id === c.id);
  ok(!box() && has && v(d1) === 12, `C91: sim.part.sketchAdd closes the box first and keeps the circle (${c.id} there: ${has}); the value applied with Rebuild stays (D1 ${v(d1)})`);
}
// C91c: a value typed in the box but not applied is dropped when an API call closes it
{
  const [d1, d2] = await setup();
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '13'; press('rebuild'); await tick(); await settle();
  box().querySelector('.dimed').value = '14'; // typed, not applied
  sim.part.setDimension(d2, 7); await settle();
  const after = `${v(d1)},${v(d2)}`;
  sim.app.undo(); await settle();
  const one = `${v(d1)},${v(d2)}`;
  ok(!box() && after === '13,7' && one === '13,8', `C91: the typed 14 is dropped, the applied 13 and the API's 7 are separate steps: ${after}, one undo gives ${one}`);
}

// ---- S1: the batch description and CONVENTIONS carry the nested-batch rule and the .catch note
{
  const b = sim.describe('app.batch');
  const txt = JSON.stringify(b);
  const conv = JSON.stringify(sim.describe());
  ok(/nested batch waits/i.test(txt) && /end such a chain with \.catch/i.test(txt), 'S1: describe(app.batch) says a nested batch waits with the same rule and to end a .then/.finally chain with .catch');
  ok(/nested/i.test(conv) && /\.catch/.test(conv), 'S1: the conventions (describe()) mention nested batches and the .catch note');
  // the .catch note is right: a .then(f) chain left rejected is fn's own; with .catch at its end the batch resolves
  if (S.mode === 'part') { sim.part.close(); await tick(); }
  sim.app.new(); await tick();
  const x = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'box', name: 'K' }); sim.library.insert(5).then(() => { }).catch(() => { }); }));
  await tick();
  ok(!x.code && sim.line.list().some(i => i.name === 'K'), `S1: a .then chain ended with .catch handles the call: the batch resolves and keeps its add (${x.code || 'resolved'})`);
}
// ---- S3: trimmed after environment switches inside a batch, in each environment and repeated
{
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' });
  for (let i = 0; i < 125; i++) sim.line.update(c.id, { params: { v: 100 + (i % 50) } });
  const res = [];
  for (const m of ['assembly', 'library', 'part']) {
    const x = await err(() => sim.app.batch(() => { sim.line.update(c.id, { params: { v: 333 } }); sim.app.setMode(m); sim.app.setMode('line'); }));
    await tick(); await settle();
    res.push(`${m}:${x.code || 'resolved'}:${sim.app.state().undo}`);
  }
  ok(res.every(r => +r.split(':')[2] <= 120), `S3: after batches that switch to Assembly, Library and Part and back the Layout history stays at most 120 (${res.join(' ')})`);
  for (let i = 0; i < 5; i++) sim.line.update(c.id, { params: { v: 200 + i } });
  ok(sim.app.state().undo === 120, `S3: the next updates keep it at 120 (${sim.app.state().undo})`);
}

H.end();
