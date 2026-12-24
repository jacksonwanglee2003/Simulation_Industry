// Test agent, round 1 — robustness on the real OpenCascade kernel: broken, empty and wrong files given to
// Open and Insert Components (clear message, nothing lost, no page error, no NaN pose), and random
// workflows with advanced and mechanical mates, Move/Rotate Component typed moves, part deletes and
// Insert again, checked for page errors, NaN poses, mates broken by a later step, undo + redo, save + open.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, K, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns'), fo = d.getElementById('fAsm');
const pick = async (el, name, text, btn) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); if (btn) H.btn(btn).click(); el.dispatchEvent(new w.Event('change')); await sleep(300); await until(() => H.built(), 5000); };
const nan = () => S.doc.items.some(i => ![...i.pos, ...i.rot].every(Number.isFinite));

// ---- bad files
await H.ins(H.part('P', H.rect(0, 0, 40, 40), 10));
const n0 = H.saved.length; H.btn('#bSave').click(); const good = JSON.parse(await (await H.file(n0 + 1)).text());
const cases = [
  ['empty.step', '', /Could not read empty\.step/],
  ['binary.step', '\u0000\u0001PK\u0003\u0004 garbage', /Could not read binary\.step/],
  ['nosolid.step', 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=FOO();\nENDSEC;\nEND-ISO-10303-21;\n', /Could not read nosolid\.step/],
  ['bad.part.json', JSON.stringify({ app: 'vsim3d', kind: 'part', v: 1, name: 'bad', feats: [{ id: 'F1', t: 'sketch', plane: 'XY', sk: { ents: 'x' } }, { id: 'F2', t: 'extrude', sketch: 'F1', d: 10 }] }), /Could not read bad\.part\.json/],
  ['badpose.asm.json', JSON.stringify({ ...good, items: good.items.map(i => ({ ...i, pos: ['a', null, 1e400], rot: [NaN, 'x'] })) }), /./],
  ['dangling.asm.json', JSON.stringify({ ...good, mates: [{ id: 'm1', t: 'coin', s: 1, a: { id: 'nope', mi: 0, k: 'plane', p: [0, 0, 0], n: [0, 0, 1] }, b: { id: good.items[0].id, mi: 0, k: 'plane', p: [0, 0, 0], n: [0, 0, 1] } }] }), /./],
];
for (const [name, text, re] of cases) {
  for (const how of ['Open', 'Insert']) {
    H.btn('#bNew').click(); await H.ins(H.part('Keep', H.rect(0, 0, 40, 40), 10));
    await pick(how === 'Open' ? fo : fi, name, text, how === 'Open' ? '#bOpen' : null);
    ok(re.test(H.toastT()) && !nan() && !H.errs.length && S.doc.mates.every(m => S.doc.items.some(i => i.id === m.a.id) && S.doc.items.some(i => i.id === m.b.id)), `${how} ${name}: ${H.toastT().slice(0, 90)}`);
  }
}
for (const [name, text] of [['empty.asm.json', ''], ['garbage.asm.json', '{{{']]) {
  H.btn('#bNew').click(); await H.ins(H.part('Keep', H.rect(0, 0, 40, 40), 10));
  await pick(fo, name, text, '#bOpen');
  ok(S.doc.items.length === 1 && new RegExp('Could not (read|open) ' + name.replace('.', '\\.')).test(H.toastT()), `Open of a broken ${name} says it could not be read (not that Insert Components wants another file kind), the assembly stays · ${H.toastT()}`);
}

// ---- random workflows with every kind of mate
const ring = (ro, ri) => { const s = K.newSketch(); K.addCircle(s, [0, 0], ro); K.addCircle(s, [0, 0], ri); return s; };
const SL = { hinge: ['axis', 'axis', 'plane', 'plane'], slot: ['axis', 'axis'], gear: ['axis', 'axis'], rack: ['axis', 'axis'], screw: ['axis', 'axis'], sym: [null, null, 'plane'], width: ['plane', 'plane', 'plane', 'plane'], profile: ['plane', 'plane'], limdist: ['plane', 'plane'], limang: [null, null], coupler: [null, null] };
const fuzz = async (seed, steps) => {
  let sd = seed; const rnd = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; }, pickR = a => a[Math.floor(rnd() * a.length)];
  H.btn('#bNew').click();
  for (const [n, sk, h] of [['Plate', H.plateSk(), 20], ['B1', H.rect(0, 0, 40, 30), 20], ['G1', ring(30, 5), 10], ['G2', ring(50, 5), 10], ['Pin', H.circ(10), 60], ['SlotP', (() => { const s = H.rect(0, 0, 200, 60); K.addSlot(s, [50, 30], [150, 30], [50, 38]); return s; })(), 10]]) await H.ins(H.part(n, sk, h));
  const ids = () => S.doc.items.map(i => i.id), bad = [];
  const feat = (id, kind) => { const c = H.meshOf(id)?.userData.cad; if (!c) return null; const fs = []; for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if ((f.k === 'plane' || f.k === 'axis') && (!kind || f.k === kind)) fs.push(f); } if (!fs.length) return null; const f = pickR(fs); return H.pickOn(id, x => x === f); };
  const held = () => Object.fromEntries(Object.entries(S.mres).map(([kk, v]) => [kk, v.ok]));
  const kept = (before, what) => { for (const [kk, v] of Object.entries(before)) if (v && S.mres[kk] && !S.mres[kk].ok) bad.push(`${what} broke a mate that held`); };
  for (let step = 0; step < steps; step++) {
    const op = pickR(['mate', 'amate', 'amate', 'move', 'rotate', 'fix', 'delmate', 'undo', 'redo', 'edit', 'del', 'again', 'turn']), before = held();
    try {
      if (op === 'mate') {
        const a = pickR(ids()), b = pickR(ids().filter(x => x !== a)); if (!b) continue; const fa = feat(a), fb = feat(b); if (!fa || !fb) continue;
        A.openMate(); A.mateClick(fa); A.mateClick(fb); if (!S.mate.b) { A.mateCancel(); continue; }
        const t = pickR([...d.querySelectorAll('#pane [data-mt]:not([disabled])')].map(e => e.dataset.mt)); if (t) A.M_setType(t);
        if (S.mate.t === 'dist') S.mate.v.dist = Math.round(rnd() * 50); if (S.mate.t === 'angle') S.mate.v.angle = Math.round(rnd() * 90);
        if (rnd() < 0.3) S.mate.s = -S.mate.s;
        A.matePreview(); A.mateOK(); A.mateCancel(); kept(before, 'a new ' + (S.doc.mates.at(-1) || {}).t);
      } else if (op === 'amate') {
        const t = pickR(Object.keys(SL)), kinds = SL[t];
        A.openMate(); A.M_setType(t);
        const pa = pickR(ids()), pb = pickR(ids().filter(x => x !== pa)); if (!pb) { A.mateCancel(); continue; }
        const owners = t === 'hinge' ? [pa, pb, pa, pb] : t === 'width' ? [pa, pa, pb, pb] : t === 'sym' ? [pa, pb, pickR(ids())] : [pa, pb];
        for (let i = 0; i < kinds.length; i++) { const f = feat(owners[i], kinds[i]); if (f) A.mateClick(f); }
        A.matePreview(); A.mateOK(); A.mateCancel(); kept(before, 'a new ' + t);
      } else if (op === 'move' || op === 'rotate') {
        A.select(pickR(ids())); A.movePm.openMovePM(op); S.mc.mode = 'delta';
        if (op === 'move') S.mc.d = [0, 1, 2].map(() => Math.round((rnd() - 0.5) * 100)); else S.mc.a = [0, 0, Math.round((rnd() - 0.5) * 400)];
        A.movePm.mcApply(); A.movePm.closeMovePM(); kept(before, op + ' PM');
      } else if (op === 'turn') { const g = S.doc.items.find(i => /^G/.test(i.name)); if (g) { A.select(g.id); H.field('rot.2', String(g.rot[2] + Math.round(rnd() * 200))); kept(before, 'typing a gear angle'); } }
      else if (op === 'fix') { const it = pickR(S.doc.items); A.setFixed(it, !it.fixed); }
      else if (op === 'delmate') { if (S.doc.mates.length) A.delMate(pickR(S.doc.mates).id); }
      else if (op === 'undo') { const j0 = JSON.stringify(S.doc); A.undo(); A.redo(); if (JSON.stringify(S.doc) !== j0) bad.push('undo + redo changed the design'); A.undo(); }
      else if (op === 'redo') A.redo();
      else if (op === 'edit') { if (S.doc.mates.length) { A.openMate(null, pickR(S.doc.mates).id); A.matePreview(); A.mateOK(); A.mateCancel(); } }
      else if (op === 'del') { if (S.doc.items.length > 3) { A.select(pickR(ids())); A.del(); if (S.doc.mates.some(m => ['a', 'b', 'c', 'd'].some(kk => m[kk] && !S.doc.items.some(i => i.id === m[kk].id)))) bad.push('delete left a mate on a missing part'); } }
      else if (op === 'again') { await A.asm.insertAgain(pickR(S.doc.items).src); }
    } catch (e) { bad.push('exception in ' + op + ': ' + e.message); }
    await until(() => H.built(), 5000);
    if (nan()) bad.push('a pose is not a number after ' + op);
    if (H.errs.length) { bad.push('page error after ' + op + ': ' + H.errs.join(' | ').slice(0, 200)); H.errs.length = 0; }
  }
  const poses = S.doc.items.map(i => H.wpos(i.id)), st = held();
  await H.saveOpen();
  if (S.doc.items.some((it, i) => H.wpos(it.id).some((v, kk) => Math.abs(v - poses[i][kk]) > 0.05))) bad.push('save and open moved a part');
  if (Object.entries(st).some(([kk, v]) => S.mres[kk] && S.mres[kk].ok !== v)) bad.push('save and open changed a mate');
  return bad;
};
for (const seed of [3, 7, 202, 1102, 1203]) { const bad = await fuzz(seed, 50); ok(!bad.length, `random workflow ${seed} with advanced and mechanical mates: 50 steps, no error, no NaN, nothing broken${bad.length ? ': ' + [...new Set(bad)].join('; ') : ''}`); }
// ---- saving while the Mate PropertyManager shows a preview
H.btn('#bNew').click();
const pb = await H.ins(H.part('Base', H.rect(0, 0, 100, 100), 20)), pk = await H.ins(H.part('Blk', H.rect(0, 0, 40, 30), 20));
const pos0 = JSON.stringify(H.it('Blk').pos);
A.openMate(); A.mateClick(H.PL(pk.id, 0, 0, -1)); A.mateClick(H.PL(pb.id, 0, 0, 1)); A.matePreview();
let ns = H.saved.length; H.btn('#bSave').click(); const pf = JSON.parse(await (await H.file(ns + 1)).text());
H.btn('#bAsmSaveLib').click(); const nmEl = d.getElementById('mLibName'); if (nmEl) { nmEl.value = 'Preview test'; [...d.querySelectorAll('#mbox .mf button')].find(b => /^Save$/.test(b.textContent))?.click(); }
const pe = A.libList().find(c => c.name === 'Preview test');
A.mateCancel();
ok(S.doc.mates.length === 0 && JSON.stringify(H.it('Blk').pos) === pos0, 'Cancel takes the previewed mate away');
ok(pf.mates.length === 0 && JSON.stringify(pf.items.find(i => i.name === 'Blk').pos) === pos0, 'Save while a mate is only previewed does not write that mate or the moved part (Cancel leaves the file and the assembly different) · file has ' + pf.mates.length + ' mate(s)');
ok(!pe || pe.def.mates.length === 0, 'Save to Library while a mate is only previewed does not keep that mate · entry has ' + (pe ? pe.def.mates.length : '-') + ' mate(s)');
H.end();
