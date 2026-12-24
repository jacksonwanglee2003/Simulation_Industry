// Test agent, round 3 — random workflows mixing the round-3 tools with everything before, on the real
// OpenCascade kernel: STEP files (gearbox.step as a rigid sub-assembly, a block, an L-block), library
// components inserted as sub-assemblies (a flexible slide, a rigid gearbox), Form / Rigid ↔ Flexible /
// Dissolve, Suppress, Mirror (same hand and opposite hand), Linear Pattern, mates of every kind, Move /
// Rotate, delete, Undo / Redo, Exploded View steps and Explode / Collapse, Positions saved and gone to, the
// BOM, Save and Open mid-way. After every step: no exception or page error, no NaN pose, no component
// pointing at a missing sub-assembly and no empty sub-assembly kept, no mate on a missing component, every
// rigid sub-assembly in one piece (to 0.01 mm), no part drawn away from its pose while the view is
// collapsed, the BOM adding up (parts, top-level loose parts, sub-assembly instances). At the end Save and
// Open keeps poses, mates, sub-assemblies and the BOM, the exploded view still explodes, and Save to Library
// works. Seeds 99 and 111 hit bugs ui64 shows on their own: a red mate left red after Dissolve (99); the part
// a rigid sub-assembly is held to deleted, and its other parts jump on Open (111; run alone, 111 instead
// keeps an empty sub-assembly after its components are deleted).
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const LSTEP = (() => { const a = k.makeBox(40, 20, 10), b = k.translate(k.makeBox(10, 10, 10), 0, 0, 10), f = k.fuse(a, b), t = k.exportStep(f); k.releaseAll(); return t; })();
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const T = A.asmTools;
const fi = d.getElementById('fAsmIns');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const insFile = async (name, text) => { const n = S.doc.items.length; Object.defineProperty(fi, 'files', { configurable: true, value: [{ name, text: async () => text }] }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length > n && H.built(), 20000); await sleep(30); };
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const nan = () => S.doc.items.some(i => ![...i.pos, ...i.rot].every(Number.isFinite)) || (S.doc.positions || []).some(p => Object.values(p.poses).some(v => !v.every(Number.isFinite)));
const dangling = () => S.doc.items.some(i => i.sub && !(S.doc.subs || []).some(s => s.id === i.sub)) || (S.doc.subs || []).some(s => !S.doc.items.some(i => i.sub === s.id));
const badMate = () => S.doc.mates.some(m => ['a', 'b', 'c', 'd'].some(kk => m[kk] && !S.doc.items.some(i => i.id === m[kk].id)));
const drawnOff = () => S.doc.items.some(i => { const r = H.W.rt.get(i.id); return r && r.g.children.some(o => o !== r.csys && o.position.lengthSq() > 1e-12); });
const apart = () => (S.doc.subs || []).filter(s => !s.flex).some(s => {
  const its = S.doc.items.filter(i => i.sub === s.id && !i.sup), a = its[0]; if (its.length < 2 || !s.locks || s.anchor !== a.id) return false;
  const ga = H.W.rt.get(a.id).g; ga.updateMatrixWorld(true); const inv = ga.matrixWorld.clone().invert();
  return its.slice(1).some(it => { const L = s.locks[it.id], g = H.W.rt.get(it.id).g; if (!L) return false; g.updateMatrixWorld(true); return inv.clone().multiply(g.matrixWorld).elements.some((v, j) => Math.abs(v - L[j]) > ([12, 13, 14].includes(j) ? 0.01 : 1e-4)); });
});

// two library components: a slide (it moves: flexible) and gearbox.step (rigid)
await H.ins(H.part('LRail', H.rect(0, 0, 120, 30), 10)); await H.ins(H.part('LCar', H.rect(0, 0, 30, 30), 15));
H.mate([H.PL(H.it('LCar').id, 0, 0, -1), H.PL(H.it('LRail').id, 0, 0, 1)], 'coin'); H.mate([H.PL(H.it('LCar').id, 0, -1, 0), H.PL(H.it('LRail').id, 0, -1, 0)], 'coin');
const LIBS = [saveLib('Fz slide').id];
H.btn('#bNew').click(); await insFile('gearbox.step', GB); LIBS.push(saveLib('Fz gb').id);

const fuzz = async (seed, steps) => {
  let sd = seed; const rnd = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; }, pickR = a => a[Math.floor(rnd() * a.length)];
  H.btn('#bNew').click(); A.cadReg.MESH.clear();
  await H.ins(H.part('Plate', H.plateSk(), 20)); await H.ins(H.part('B1', H.rect(0, 0, 40, 30), 20));
  const ids = () => S.doc.items.filter(i => !i.sup).map(i => i.id), bad = [];
  const feat = id => { const c = H.meshOf(id)?.userData.cad; if (!c) return null; const fs = []; for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (f.k === 'plane' || f.k === 'axis') fs.push(f); } if (!fs.length) return null; const f = pickR(fs); return H.pickOn(id, x => x === f); };
  const plane = id => { const c = H.meshOf(id)?.userData.cad; if (!c) return null; for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (f.k === 'plane') return H.pickOn(id, x => x === f); } return null; };
  const sid = () => (S.doc.subs || []).length ? pickR(S.doc.subs).id : null;
  for (let step = 0; step < steps; step++) {
    const op = pickR(['step', 'lib', 'lib', 'flex', 'dissolve', 'form', 'supitem', 'supsub', 'mirror', 'opp', 'linear', 'mate', 'mate', 'move', 'rotate', 'del', 'undo', 'redo', 'explode', 'explode', 'toggle', 'possave', 'posgo', 'bom', 'saveopen']);
    try {
      if (op === 'step') { if (S.doc.items.length < 28) await insFile(...pickR([['gearbox.step', GB], ['block.step', BLK], ['lblock.step', LSTEP]])); }
      else if (op === 'lib') { if (S.doc.items.length < 28) { await A.libAsm.insertLibComponent(pickR(LIBS)); await until(() => H.built(), 10000); } }
      else if (op === 'form') { const a = ids().filter(id => !H.W.item(id).sub); if (a.length > 2) A.subasm.formSub([pickR(a), pickR(a)].filter((x, i, s) => s.indexOf(x) === i)); }
      else if (op === 'flex') { const s = sid(); if (s) A.subasm.setFlexible(s, !(S.doc.subs.find(x => x.id === s).flex)); }
      else if (op === 'dissolve') { const s = sid(); if (s) A.subasm.dissolveSub(s); }
      else if (op === 'supitem') A.subasm.toggleSupItem(pickR(S.doc.items).id);
      else if (op === 'supsub') { const s = sid(); if (s) A.subasm.toggleSupSub(s); }
      else if (op === 'mirror' || op === 'opp' || op === 'linear') {
        if (S.doc.items.length > 26) continue;
        const seedId = pickR(ids().filter(id => H.W.item(id).type === 'cad')), other = pickR(ids().filter(x => x !== seedId)); if (!seedId || !other) continue;
        A.select(seedId); A.pattern.openPattern(op === 'linear' ? 'linear' : 'mirror');
        const ent = op === 'linear' ? feat(other) : plane(other);
        if (!ent) { A.pattern.closePattern(); continue; }
        A.pattern.patPick(ent); if (op === 'linear') { S.pat.n = 2; S.pat.gap = 40; } if (op === 'opp') S.pat.opp = 1; S.pat.keep = rnd() < 0.5 ? 1 : 0;
        const r = A.pattern.patOK(); if (r && r.then) await r; S.pat = null; await until(() => H.built(), 10000);
      }
      else if (op === 'mate') {
        const a = pickR(ids()), b = pickR(ids().filter(x => x !== a)); if (!b) continue; const fa = feat(a), fb = feat(b); if (!fa || !fb) continue;
        A.openMate(); A.mateClick(fa); A.mateClick(fb); if (!S.mate || !S.mate.b) { A.mateCancel(); continue; }
        const t = pickR([...d.querySelectorAll('#pane [data-mt]:not([disabled])')].map(e => e.dataset.mt)); if (t) A.M_setType(t);
        if (S.mate.t === 'dist') S.mate.v.dist = Math.round(rnd() * 50);
        A.matePreview(); A.mateOK(); A.mateCancel();
      } else if (op === 'move' || op === 'rotate') {
        A.select(pickR(ids())); A.movePm.openMovePM(op); S.mc.mode = 'delta';
        if (op === 'move') S.mc.d = [0, 1, 2].map(() => Math.round((rnd() - 0.5) * 100)); else S.mc.a = [Math.round((rnd() - 0.5) * 200), 0, Math.round((rnd() - 0.5) * 400)];
        A.movePm.mcApply(); A.movePm.closeMovePM();
      } else if (op === 'del') { if (S.doc.items.length > 3) { A.select(pickR(ids())); A.del(); } }
      else if (op === 'undo') {
        const j0 = JSON.stringify(S.doc); A.undo();
        if (JSON.stringify(S.doc) !== j0) { A.redo(); if (JSON.stringify(S.doc) !== j0) bad.push('undo + redo changed the design'); A.undo(); }
        await until(() => H.built(), 8000);
      }
      else if (op === 'redo') A.redo();
      else if (op === 'explode') { H.btn('#bExplode').click(); if (S.atool) { S.atool.sel = []; T.atPick(pickR(ids())); S.atool.axis = pickR(['x', 'y', 'z']); S.atool.dist = Math.round((rnd() - 0.3) * 200) || 10; T.addStep(); T.closeTool(); } }
      else if (op === 'toggle') T.toggleExplode(rnd() < 0.7);
      else if (op === 'possave') { H.btn('#bPositions').click(); if (S.atool) { d.querySelector('#atPosName').value = 'P' + step; d.querySelector('#atPosSave').click(); T.closeTool(); } }
      else if (op === 'posgo') { if ((S.doc.positions || []).length) T.applyPos(pickR(S.doc.positions).id); }
      else if (op === 'bom') {
        const act = S.doc.items.filter(i => !i.sup && i.type === 'cad'), parts = T.bom('parts'), top = T.bom('top');
        const sum = rs => rs.reduce((s, r) => s + r.qty, 0);
        if (sum(parts) !== act.length) bad.push(`BOM: ${sum(parts)} parts listed, the assembly has ${act.length}`);
        if (sum(top.filter(r => !r.sub)) !== act.filter(i => !(i.sub && (S.doc.subs || []).some(s => s.id === i.sub))).length) bad.push('BOM: top-level loose parts miscounted');
        if (sum(top.filter(r => r.sub)) !== new Set(act.filter(i => i.sub).map(i => i.sub)).size) bad.push('BOM: sub-assembly instances miscounted');
      }
      else if (op === 'saveopen') { if (!S.mate) { const n = S.doc.items.length; await H.saveOpen(); if (S.doc.items.length !== n) bad.push('save and open lost components'); } }
    } catch (e) { bad.push('exception in ' + op + ': ' + e.message); }
    await until(() => H.built(), 8000);
    if (apart()) bad.push('a rigid sub-assembly came apart after ' + op);
    if (nan()) bad.push('a pose is not a number after ' + op);
    if (dangling()) bad.push('a component points at a missing sub-assembly, or an empty one is kept, after ' + op);
    if (badMate()) bad.push('a mate on a missing component after ' + op);
    if (!T.exploded() && drawnOff()) bad.push('a part is drawn away from its pose with the view collapsed after ' + op);
    if (H.errs.length) { bad.push('page error after ' + op + ': ' + H.errs.join(' | ').slice(0, 200)); H.errs.length = 0; }
  }
  T.toggleExplode(false);
  const poses = S.doc.items.map(i => [i.id, H.wpos(i.id)]), st = Object.fromEntries(Object.entries(S.mres).map(([kk, v]) => [kk, v.ok]));
  const subsOf = () => JSON.stringify((S.doc.subs || []).map(s => [s.id, s.flex, S.doc.items.filter(i => i.sub === s.id).length])), subs = subsOf();
  const bom = () => T.bom('indented').map(r => r.no + r.name + r.qty).join(), b0 = bom();
  await H.saveOpen();
  if (poses.some(([id, p]) => { const it = S.doc.items.find(i => i.id === id); return !it || H.wpos(id).some((v, kk) => Math.abs(v - p[kk]) > 0.05); })) bad.push('save and open moved a part');
  if (Object.entries(st).some(([kk, v]) => S.mres[kk] && S.mres[kk].ok !== v)) bad.push('save and open changed a mate');
  if (subsOf() !== subs) bad.push('save and open changed the sub-assemblies');
  if (bom() !== b0) bad.push('save and open changed the BOM');
  if ((S.doc.explode?.steps || []).some(s => s.ids.some(id => !S.doc.items.some(i => i.id === id)))) bad.push('an explode step names a missing component after open');
  if ((S.doc.explode?.steps || []).length && !T.toggleExplode(true)) bad.push('the saved exploded view does not explode');
  T.toggleExplode(false);
  if (!saveLib('Fuzz ' + seed)) bad.push('Save to Library failed');
  return bad;
};
for (const seed of [7, 42, 2024, 31337, 99, 111]) { const bad = await fuzz(seed, 40); ok(!bad.length, `random workflow ${seed}, 40 steps${bad.length ? ': ' + [...new Set(bad)].join('; ') : ', nothing broken'}`); }
H.end();
