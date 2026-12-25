// Agent C round 10 — the suggestions B took in round 9, checked with variations: measure refuses face / point it
// would ignore (on a and b, in between and entity) and a raw { id } with no feature; the line.add travel message for
// a default A / B; loadDocument's defaulted for line and Pack and Go files (what is listed and what is not), and that
// it does not carry over from one load to the next.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const tick = () => H.sleep(20);
const J = x => JSON.stringify(x);
const code = fn => { try { fn(); return 'ok'; } catch (x) { return `${x.code}: ${x.message}`; } };

// ======== measure
{
  sim.app.new({ title: 'C125' }); await tick();
  const a = sim.line.add({ preset: 'conv' }), b = sim.line.add({ preset: 'conv', pos: [0, 1500, 0] });
  const e = sim.mates.features(a.id, { kind: 'plane', limit: 1 })[0];
  const B = { item: b.id, origin: true };
  const bt = (x, y = B) => code(() => sim.measure.between({ a: x, b: y }));
  const r = {
    bFace: bt({ item: a.id, origin: true }, { ref: e.ref, face: 'top' }),
    bPoint: bt({ item: a.id, origin: true }, { item: b.id, point: [1, 2, 3] }),
    itemFacePoint: bt({ item: a.id, face: 'top', point: [0, 0, 0] }),
    rawFace: bt({ ...e.ref, face: 'top' }),
    rawPoint: bt({ ...e.ref, point: [0, 0, 0] }),
    entryFace: bt({ ...e, face: 'bottom' }),
    entityFace: code(() => sim.measure.entity({ ref: e.ref, face: 'top' })),
    entityRawId: code(() => sim.measure.entity({ id: a.id })),
    rawIdOriginFalse: bt({ id: a.id, origin: false }),
    rawIdUnknown: bt({ id: 'nope' }),
    // still fine
    itemFace: bt({ item: a.id, face: 'top' }),
    pointAlone: bt({ point: [0, 0, 0] }),
    originWins: bt({ item: a.id, origin: true, face: 'top', point: [1, 1, 1] }),
    entryPoint: bt(e),
    rawRef: bt(e.ref),
    refOnly: bt({ ref: e.ref }),
  };
  H.log(J(r));
  const bad = (x, re) => /^BAD_ARG: /.test(x) && re.test(x);
  ok(bad(r.bFace, /opts\.b\.face goes with item/) && bad(r.bPoint, /opts\.b\.point stands alone/) && bad(r.itemFacePoint, /opts\.a\.point stands alone.*next to opts\.a\.item/), `measure on b and with item + face + point: the field that would be ignored is BAD_ARG, named · ${J([r.bFace, r.bPoint, r.itemFacePoint])}`);
  ok(bad(r.rawFace, /face goes with item/) && bad(r.rawPoint, /point stands alone/) && bad(r.entryFace, /face goes with item/) && bad(r.entityFace, /^BAD_ARG: sim\.measure\.entity: ref\.face goes with item/), `a raw ref, a whole entry or measure.entity with face / point next to it: BAD_ARG · ${J([r.rawFace, r.rawPoint, r.entryFace, r.entityFace])}`);
  ok(bad(r.entityRawId, /names component .* but no feature on it/) && bad(r.rawIdOriginFalse, /names component .* but no feature on it/) && /^NOT_FOUND: /.test(r.rawIdUnknown), `a raw { id } (also with origin false, also in entity) says it names no feature; an unknown id is NOT_FOUND first · ${J([r.entityRawId, r.rawIdOriginFalse, r.rawIdUnknown])}`);
  ok([r.itemFace, r.pointAlone, r.originWins, r.entryPoint, r.rawRef, r.refOnly].every(x => x === 'ok'), `still measured: { item, face }, { point }, origin true with face and point (origin wins), a whole entry, a raw ref, { ref } · ${J([r.itemFace, r.pointAlone, r.originWins, r.entryPoint, r.rawRef, r.refOnly])}`);
}

// ======== line.add / update travel messages
{
  sim.app.new(); await tick();
  const m = async fn => { const x = await err(fn); return x.code ? `${x.code}: ${x.message}` : 'ok'; };
  const r = {
    presetA: await m(() => sim.line.add({ preset: 'cyl', params: { L: 150 } })),
    presetB: await m(() => sim.line.add({ preset: 'cyl', params: { L: 150, A: 0 } })),
    givenA: await m(() => sim.line.add({ preset: 'cyl', params: { A: 500 } })),
    typeA: await m(() => sim.line.add({ type: 'linear', params: { L: 300 } })),
    fixedIt: await m(() => sim.line.add({ preset: 'cyl', params: { L: 150, A: -20, B: 20 } })),
  };
  const cy = sim.line.add({ preset: 'cyl' });
  r.update = await m(() => sim.line.update(cy.id, { params: { L: 150 } }));
  H.log(J(r));
  ok(/params\.A .*\(the default A, from the preset or the type: give A in the same call\)$/.test(r.presetA) && /params\.B .*\(the default B, from the preset or the type: give B in the same call\)$/.test(r.presetB), `line.add: a short L with the preset's A (then B) names the default and the fix · ${J([r.presetA, r.presetB])}`);
  ok(/^BAD_ARG: .*params\.A .*got 500$/.test(r.givenA) && /\(the default A, from the preset or the type/.test(r.typeA) && r.fixedIt === 'ok', `an A given out of the travel reads plainly (no default note); the type's default A is named too; giving A and B on the new travel works · ${J([r.givenA, r.typeA, r.fixedIt])}`);
  ok(/\(it is -50 now: L 150 would leave it past the travel; give A on the new travel in the same patch\)$/.test(r.update), `line.update keeps the "it is … now" message for a component that has the value · ${r.update}`);
}

// ======== loadDocument defaulted
{
  sim.app.new(); await tick();
  const a = sim.line.add({ preset: 'conv', name: 'Belt' }), x = sim.line.add({ preset: 'cyl', name: 'Cyl' });
  const doc = sim.app.getDocument();
  const ca = doc.items.find(i => i.id === a.id), cx = doc.items.find(i => i.id === x.id);
  ca.p = { ...ca.p, v: ' 500 ', W: '1e3', H: '12px', feed: { n: 1 } };
  delete ca.p.L; // missing: the default, not listed
  cx.p = { ...cx.p, A: true, B: [], v: '' };
  const ld = await sim.app.loadDocument(doc);
  const got = ld.defaulted.map(d => `${d.name}.${d.param}`).sort();
  const ga = sim.line.get(a.id).params, gx = sim.line.get(x.id).params;
  H.log(J(ld.defaulted));
  ok(J(got) === J(['Belt.H', 'Belt.feed', 'Cyl.A', 'Cyl.B', 'Cyl.v']) && ga.v === 500 && ga.W === 1000 && typeof ga.H === 'number' && typeof gx.A === 'number', `defaulted lists '12px', an object, true (A is no yes / no option), [] and '' — not ' 500 ' / '1e3' (read as numbers) nor a missing parameter · ${J(got)}`);
  // the next load does not carry it over, whatever its kind
  const clean = await sim.app.loadDocument(sim.app.getDocument());
  ok(J(clean.defaulted) === '[]', `a clean load after it: defaulted [] (${J(clean.defaulted)})`);
  // a refused load leaves nothing behind either
  const bad = await err(() => sim.app.loadDocument({ kind: 'pack' }));
  const again = await sim.app.loadDocument(sim.app.getDocument());
  ok(bad.code === 'BAD_ARG' && J(again.defaulted) === '[]', `a refused load (Pack and Go with no line) then a clean one: [] · ${bad.code}`);
  // Pack and Go
  const pk = await sim.library.packAndGo();
  const file = JSON.parse(J(pk.file));
  const li = file.line.items.find(i => i.name === 'Belt');
  li.p = { ...li.p, v: 'fast', W: null };
  const lp = await sim.app.loadDocument(file);
  const gp = lp.defaulted.map(d => `${d.name}.${d.param}`).sort();
  ok(J(gp) === J(['Belt.W', 'Belt.v']) && lp.defaulted.every(d => typeof d.id === 'string' && sim.line.list().some(i => i.id === d.id)), `a Pack and Go file: defaulted names the line's values (ids of the opened line) · ${J(lp.defaulted)}`);
}

H.end();
