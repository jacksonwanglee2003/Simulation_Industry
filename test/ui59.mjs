// Test agent, round 2 — random workflows mixing every round-2 Assembly tool with the Library, on the real
// OpenCascade kernel: STEP assemblies inserted as rigid sub-assemblies, Form New Sub-assembly, Rigid ↔
// Flexible, Dissolve, Fix/Float Sub-assembly, Suppress (components, mates, sub-assemblies), Linear/Circular
// patterns and Mirror, Fix All / Float All, library components inserted, mates of all kinds, Move/Rotate,
// delete, Undo/Redo. After each step: no exception or page error, no NaN pose, no component pointing at a
// sub-assembly the document does not have, no mate on a missing component, every rigid sub-assembly in one piece; Undo + Redo gives the same
// document; at the end Save + Open keeps poses, mates and sub-assemblies, and Save to Library keeps them too.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, K, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const insFile = async (name, text) => { const n = S.doc.items.length; Object.defineProperty(fi, 'files', { configurable: true, value: [{ name, text: async () => text }] }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length > n && H.built(), 20000); await sleep(30); };
const nan = () => S.doc.items.some(i => ![...i.pos, ...i.rot].every(Number.isFinite));
const dangling = () => S.doc.items.some(i => i.sub && !(S.doc.subs || []).some(s => s.id === i.sub)) || (S.doc.subs || []).some(s => !S.doc.items.some(i => i.sub === s.id));
const badMate = () => S.doc.mates.some(m => ['a', 'b', 'c', 'd'].some(kk => m[kk] && !S.doc.items.some(i => i.id === m[kk].id)));

// a small library component to insert
await H.ins(H.part('LRail', H.rect(0, 0, 120, 30), 10)); await H.ins(H.part('LCar', H.rect(0, 0, 30, 30), 15));
H.mate([H.PL(H.it('LCar').id, 0, 0, -1), H.PL(H.it('LRail').id, 0, 0, 1)], 'coin'); H.mate([H.PL(H.it('LCar').id, 0, -1, 0), H.PL(H.it('LRail').id, 0, -1, 0)], 'coin');
H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = 'Fuzz slide'; modalBtn(/^(Save|Save as New)$/).click();
const LIB = A.libList().find(c => c.name === 'Fuzz slide').id;

const fuzz = async (seed, steps) => {
  let sd = seed; const rnd = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; }, pickR = a => a[Math.floor(rnd() * a.length)];
  H.btn('#bNew').click(); A.cadReg.MESH.clear();
  await H.ins(H.part('Plate', H.plateSk(), 20)); await H.ins(H.part('B1', H.rect(0, 0, 40, 30), 20));
  const ids = () => S.doc.items.filter(i => !i.sup).map(i => i.id), bad = [];
  const feat = id => { const c = H.meshOf(id)?.userData.cad; if (!c) return null; const fs = []; for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (f.k === 'plane' || f.k === 'axis') fs.push(f); } if (!fs.length) return null; const f = pickR(fs); return H.pickOn(id, x => x === f); };
  const plane = id => { const c = H.meshOf(id)?.userData.cad; if (!c) return null; for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (f.k === 'plane') return H.pickOn(id, x => x === f); } return null; };
  const sid = () => (S.doc.subs || []).length ? pickR(S.doc.subs).id : null;
  for (let step = 0; step < steps; step++) {
    const op = pickR(['step', 'lib', 'form', 'flex', 'dissolve', 'fixsub', 'supitem', 'supmate', 'supsub', 'linear', 'circular', 'mirror', 'fixall', 'mate', 'mate', 'move', 'rotate', 'del', 'undo', 'redo']);
    try {
      if (op === 'step') { if (S.doc.items.length < 30) await insFile(rnd() < 0.5 ? 'gearbox.step' : 'block.step', rnd() < 0.5 ? GB : BLK); }
      else if (op === 'lib') { if (S.doc.items.length < 30) { await A.libAsm.insertLibComponent(LIB); await until(() => H.built(), 10000); } }
      else if (op === 'form') { const a = ids().filter(id => !H.W.item(id).sub); if (a.length > 2) A.subasm.formSub([pickR(a), pickR(a)].filter((x, i, s) => s.indexOf(x) === i)); }
      else if (op === 'flex') { const s = sid(); if (s) A.subasm.setFlexible(s, !(S.doc.subs.find(x => x.id === s).flex)); }
      else if (op === 'dissolve') { const s = sid(); if (s) A.subasm.dissolveSub(s); }
      else if (op === 'fixsub') { const s = sid(); if (s) A.subasm.fixSub(s, rnd() < 0.5); }
      else if (op === 'supitem') A.subasm.toggleSupItem(pickR(S.doc.items).id);
      else if (op === 'supmate') { if (S.doc.mates.length) A.subasm.toggleSupMate(pickR(S.doc.mates).id); }
      else if (op === 'supsub') { const s = sid(); if (s) A.subasm.toggleSupSub(s); }
      else if (op === 'linear' || op === 'circular' || op === 'mirror') {
        if (S.doc.items.length > 26) continue;
        const seedId = pickR(ids()), other = pickR(ids().filter(x => x !== seedId)); if (!other) continue;
        A.select(seedId); A.pattern.openPattern(op);
        const ent = op === 'mirror' ? plane(other) : op === 'circular' ? H.AX(other) || null : feat(other);
        if (!ent) { A.pattern.closePattern ? A.pattern.closePattern() : null; S.pat = null; continue; }
        A.pattern.patPick(ent); if (op !== 'mirror') { S.pat.n = 2 + Math.floor(rnd() * 2); S.pat.gap = 30 + Math.round(rnd() * 50); }
        A.pattern.patOK(); S.pat = null;
      }
      else if (op === 'fixall') A.subasm.fixAll(rnd() < 0.4);
      else if (op === 'mate') {
        const a = pickR(ids()), b = pickR(ids().filter(x => x !== a)); if (!b) continue; const fa = feat(a), fb = feat(b); if (!fa || !fb) continue;
        A.openMate(); A.mateClick(fa); A.mateClick(fb); if (!S.mate || !S.mate.b) { A.mateCancel(); continue; }
        const t = pickR([...d.querySelectorAll('#pane [data-mt]:not([disabled])')].map(e => e.dataset.mt)); if (t) A.M_setType(t);
        if (S.mate.t === 'dist') S.mate.v.dist = Math.round(rnd() * 50);
        A.matePreview(); if (rnd() < 0.3 && d.querySelector('#pane [data-mflip]')) d.querySelector('#pane [data-mflip]').click();
        A.mateOK(); A.mateCancel();
      } else if (op === 'move' || op === 'rotate') {
        A.select(pickR(ids())); A.movePm.openMovePM(op); S.mc.mode = 'delta';
        if (op === 'move') S.mc.d = [0, 1, 2].map(() => Math.round((rnd() - 0.5) * 100)); else S.mc.a = [Math.round((rnd() - 0.5) * 200), 0, Math.round((rnd() - 0.5) * 400)];
        A.movePm.mcApply(); A.movePm.closeMovePM();
      } else if (op === 'del') { if (S.doc.items.length > 3) { A.select(pickR(ids())); A.del(); } }
      else if (op === 'undo') { const j0 = JSON.stringify(S.doc); A.undo(); A.redo(); if (JSON.stringify(S.doc) !== j0) bad.push('undo + redo changed the design'); A.undo(); }
      else if (op === 'redo') A.redo();
    } catch (e) { bad.push('exception in ' + op + ': ' + e.message); }
    await until(() => H.built(), 8000);
    // a rigid sub-assembly stays one body: each component where its lock holds it relative to the anchor
    for (const s of (S.doc.subs || []).filter(s => !s.flex)) {
      const its = S.doc.items.filter(i => i.sub === s.id && !i.sup), a = its[0]; if (its.length < 2 || !s.locks || s.anchor !== a.id) continue;
      const ga = H.W.rt.get(a.id).g; ga.updateMatrixWorld(true); const inv = ga.matrixWorld.clone().invert();
      if (its.slice(1).some(it => { const L = s.locks[it.id], g = H.W.rt.get(it.id).g; if (!L) return false; g.updateMatrixWorld(true); return inv.clone().multiply(g.matrixWorld).elements.some((v, j) => Math.abs(v - L[j]) > 1e-3); })) bad.push('a rigid sub-assembly came apart after ' + op);
    }
    if (nan()) bad.push('a pose is not a number after ' + op);
    if (dangling()) bad.push('a component points at a missing sub-assembly (or an empty one is kept) after ' + op);
    if (badMate()) bad.push('a mate on a missing component after ' + op);
    if (H.errs.length) { bad.push('page error after ' + op + ': ' + H.errs.join(' | ').slice(0, 200)); H.errs.length = 0; }
  }
  const poses = S.doc.items.map(i => [i.id, H.wpos(i.id)]), st = Object.fromEntries(Object.entries(S.mres).map(([kk, v]) => [kk, v.ok])), subs = JSON.stringify((S.doc.subs || []).map(s => [s.id, s.flex, S.doc.items.filter(i => i.sub === s.id).length]));
  await H.saveOpen();
  if (poses.some(([id, p]) => { const it = S.doc.items.find(i => i.id === id); return !it || H.wpos(id).some((v, kk) => Math.abs(v - p[kk]) > 0.05); })) bad.push('save and open moved a part');
  if (Object.entries(st).some(([kk, v]) => S.mres[kk] && S.mres[kk].ok !== v)) bad.push('save and open changed a mate');
  if (JSON.stringify((S.doc.subs || []).map(s => [s.id, s.flex, S.doc.items.filter(i => i.sub === s.id).length])) !== subs) bad.push('save and open changed the sub-assemblies');
  // Save to Library keeps the sub-assemblies (the sub-assembly bug of ui56 shows here too)
  H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = 'Fuzz ' + seed; modalBtn(/^(Save|Save as New)$/).click();
  const e = A.libList().find(c => c.name === 'Fuzz ' + seed);
  if (!e) bad.push('Save to Library failed');
  else if ((e.def.subs || []).length !== (S.doc.subs || []).length) bad.push(`Save to Library kept ${(e.def.subs || []).length} of ${(S.doc.subs || []).length} sub-assemblies`);
  return bad;
};
for (const seed of [11, 4242, 90001]) { const bad = await fuzz(seed, 40); ok(!bad.length, `random workflow ${seed}: sub-assemblies, suppress, patterns, mirror, library, mates, 40 steps${bad.length ? ': ' + [...new Set(bad)].join('; ') : ', nothing broken'}`); }
H.end();
