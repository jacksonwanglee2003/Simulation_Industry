// Assembly, second round, on the real OpenCascade kernel: circular and straight edges mated Coincident, a
// move the mates don't allow is refused and said, Hide/Show Component, a red mate that doesn't slow down or
// shift a drag, a Concentric that two flat faces can't take, and random workflows (mates of every kind,
// drags, nudges, rotations, Fix/Float, edits, deletes, undo and redo, save and open) that must never
// break a mate that held, change the design on undo + redo, or give a pose that isn't a number.
import { asmHarness } from './lib/asm-harness.mjs';
const H = await asmHarness();
const { A, S, d, ok, ins, part, rect, circ, plateSk, PL, AX, EDGE, mate, wpos, allOk, toastT, near } = H;

// ---- circular edges: Coincident seats the pin in the hole, rim on rim
const plate = await ins(part('Plate', plateSk(), 20));
const pin = await ins(part('Pin', circ(10), 60));
const eP = EDGE(pin.id, e => e.k === 'circle' && Math.abs(e.c[2]) < 1e-6), eH = EDGE(plate.id, e => e.k === 'circle' && Math.abs(e.c[2] - 20) < 1e-6);
A.openMate(); A.mateClick(eP); A.mateClick(eH);
const offered = [...d.querySelectorAll('#pane [data-mt]:not([disabled])')].map(e => e.dataset.mt);
ok(offered.includes('coin') && offered.includes('conc') && S.mate.t === 'conc', 'two circular edges offer Coincident beside Concentric, Concentric first');
A.M_setType('coin'); A.matePreview();
ok(S.mate.res && S.mate.res.ok && near(wpos(pin.id)[2], 20) && near(wpos(pin.id)[0], 50) && near(wpos(pin.id)[1], 30), 'Coincident puts the pin\'s bottom rim on the hole\'s top rim ' + wpos(pin.id));
A.mateOK(); A.mateCancel();
ok(S.dof[pin.id].n === 1 && S.dof[pin.id].free[0].k === 'rot', 'the pin is left free to turn about its axis only');

// ---- a move the mates don't allow: refused, said, and not put in Undo
A.select(pin.id); const nU = S.doc.mates.length, z0 = wpos(pin.id)[2];
H.field('pos.2', '80');
ok(near(wpos(pin.id)[2], z0) && /can't move that way/.test(toastT()), 'typing Z 80 for the seated pin leaves it where its mates hold it, and says so');
A.undo(); ok(S.doc.mates.length === nU - 1, 'Undo then takes back the last real change (the mate), not the refused move');
A.redo();

// ---- straight edges default to Coincident (on one line)
const blk = await ins(part('Block', rect(0, 0, 40, 30), 20));
const lineAt = (id, y, z) => EDGE(id, e => e.k === 'line' && [e.a, e.b].every(p => Math.abs(p[1] - y) < 1e-6 && Math.abs(p[2] - z) < 1e-6));
A.openMate(); A.mateClick(lineAt(blk.id, 0, 0)); A.mateClick(lineAt(plate.id, 0, 20));
ok(S.mate.t === 'coin', 'two straight edges start as Coincident, as in SolidWorks');
A.matePreview(); ok(S.mate.res && S.mate.res.ok, 'and put the edges on one line'); A.mateOK(); A.mateCancel();
ok(S.dof[blk.id].n === 2, 'the block can still slide along the edge and turn about it');

// ---- a standard mate the selections can't take is refused
A.openMate(); A.mateClick(PL(blk.id, 0, 0, 1)); A.mateClick(PL(plate.id, 0, 0, 1));
A.M_setType('conc'); ok(S.mate.t !== 'conc' && /doesn't fit/.test(toastT()), 'Concentric between two flat faces is refused');
A.mateCancel();

// ---- Hide / Show Component
const menuRow = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
A.menuAt(10, 10, blk.id); menuRow(/Hide Component/).click();
ok(S.doc.items.find(i => i.id === blk.id).hidden && !H.meshOf(blk.id).visible, 'Hide Component hides the block');
A.view('top'); const [hx, hy] = H.scr3(H.pt(blk.id, [20, 15, 20]).toArray()); const pk = A.pickFeat({ clientX: hx, clientY: hy });
ok(!pk || pk.h.object.userData.id !== blk.id, 'a hidden component can\'t be picked');
ok(allOk(), 'its mates still hold');
const hrow = [...d.querySelectorAll('#pane .tr.hid')]; S.tab = 'tree'; A.select(null);
ok(d.querySelector('#pane .tr.hid b')?.textContent === 'Block', 'the tree shows it greyed');
A.undo(); ok(!S.doc.items.find(i => i.id === blk.id).hidden && H.meshOf(blk.id).visible, 'Undo shows it again');
A.redo();
await H.saveOpen();
ok(S.doc.items.find(i => i.name === 'Block').hidden && !H.meshOf(H.it('Block').id).visible, 'a hidden component stays hidden after save and open');
A.menuAt(10, 10, H.it('Block').id); menuRow(/Show Component/).click();
ok(H.meshOf(H.it('Block').id).visible, 'Show Component brings it back');

// ---- a red mate doesn't slow a move down or shift other parts
const base = H.it('Block');
let prev = base;
for (let k = 0; k < 6; k++) { const b = await ins(part('S' + k, rect(0, 0, 40, 30), 20)); mate([PL(b.id, 0, 0, -1), PL(prev.id, 0, 0, 1)]); mate([PL(b.id, -1, 0, 0), PL(prev.id, -1, 0, 0)]); prev = b; }
const red = mate([PL(base.id, 0, 0, -1), PL(H.it('Plate').id, 0, 0, 1)], 'dist', { v: { dist: 12 } });
ok(red && !red.ok && red.over, 'a Distance that over defines the stack is red');
const b0 = wpos(base.id), y0 = wpos(prev.id)[1], t0 = Date.now(); A.select(prev.id); H.key('ArrowUp'); const dt = Date.now() - t0;
ok(dt < 800 && wpos(base.id).every((v, i) => near(v, b0[i])), `moving the top block takes ${dt} ms and leaves the bottom one where it was`);
ok(near(wpos(prev.id)[1] - y0, 10, 1e-3), 'the top block slides 10 mm along its free direction');

// ---- random workflows
const fuzz = async (seed, steps) => {
  let sd = seed; const rnd = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; }, pickR = a => a[Math.floor(rnd() * a.length)];
  H.btn('#bNew').click();
  for (const [n, sk, h] of [['Plate', plateSk(), 20], ['B1', rect(0, 0, 40, 30), 20], ['B2', rect(0, 0, 40, 30), 20], ['Pin', circ(10), 60], ['B3', rect(0, 0, 60, 20), 10]]) await ins(part(n, sk, h));
  const ids = () => S.doc.items.map(i => i.id), bad = [];
  const feat = id => { const c = H.meshOf(id).userData.cad, fs = []; for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (f.k === 'plane' || f.k === 'axis') fs.push(f); } const f = pickR(fs); return H.pickOn(id, x => x === f); };
  const held = () => Object.fromEntries(Object.entries(S.mres).map(([k, v]) => [k, v.ok]));
  const kept = (before, what) => { for (const [k, v] of Object.entries(before)) if (v && S.mres[k] && !S.mres[k].ok) bad.push(`${what} broke a mate that held`); };
  for (let step = 0; step < steps; step++) {
    const op = pickR(['mate', 'mate', 'mate', 'nudge', 'rot', 'fix', 'delmate', 'undo', 'redo', 'drag', 'edit']), before = held();
    if (op === 'mate') {
      const a = pickR(ids()), b = pickR(ids().filter(x => x !== a)), fa = feat(a), fb = feat(b); if (!fa || !fb) continue;
      A.openMate(); A.mateClick(fa); A.mateClick(fb); if (!S.mate.b) { A.mateCancel(); continue; }
      const t = pickR([...d.querySelectorAll('#pane [data-mt]:not([disabled])')].map(e => e.dataset.mt)); if (t) A.M_setType(t);
      if (S.mate.t === 'dist') S.mate.v.dist = Math.round(rnd() * 50); if (S.mate.t === 'angle') S.mate.v.angle = Math.round(rnd() * 90);
      if (rnd() < 0.3) S.mate.s = -S.mate.s;
      A.matePreview(); A.mateOK(); A.mateCancel(); kept(before, 'a new ' + S.doc.mates.at(-1).t);
    } else if (op === 'nudge') { A.select(pickR(ids())); H.key(pickR(['ArrowLeft', 'ArrowUp', 'PageUp'])); kept(before, 'a nudge'); }
    else if (op === 'rot') { A.select(pickR(ids())); H.key('r'); kept(before, 'a rotation'); }
    else if (op === 'fix') { const it = pickR(S.doc.items); A.setFixed(it, !it.fixed); }
    else if (op === 'delmate') { if (S.doc.mates.length) A.delMate(pickR(S.doc.mates).id); }
    else if (op === 'undo') { const j0 = JSON.stringify(S.doc); A.undo(); A.redo(); if (JSON.stringify(S.doc) !== j0) bad.push('undo + redo changed the design'); A.undo(); }
    else if (op === 'redo') A.redo();
    else if (op === 'drag') { A.view(pickR(['top', 'front', 'iso'])); A.select(null); const id = pickR(ids()); await H.drag(H.pt(id, [5, 5, 5]).toArray(), 40 * (rnd() - 0.5), 40 * (rnd() - 0.5)); kept(before, 'a drag'); }
    else if (op === 'edit') { if (S.doc.mates.length) { A.openMate(null, pickR(S.doc.mates).id); A.matePreview(); A.mateOK(); A.mateCancel(); } }
    for (const it of S.doc.items) if (!it.pos.every(Number.isFinite) || !it.rot.every(Number.isFinite)) bad.push('a pose is not a number');
  }
  const poses = S.doc.items.map(i => wpos(i.id)), st = held();
  await H.saveOpen();
  if (S.doc.items.some((it, i) => wpos(it.id).some((v, k) => Math.abs(v - poses[i][k]) > 0.05))) bad.push('save and open moved a part');
  if (Object.entries(st).some(([k, v]) => S.mres[k] && S.mres[k].ok !== v)) bad.push('save and open changed a mate');
  return bad;
};
for (const seed of [1, 12, 35, 47]) { const bad = await fuzz(seed, 50); ok(!bad.length, `random workflow ${seed}: 50 steps, no mate that held was broken, undo + redo and save + open changed nothing${bad.length ? ': ' + [...new Set(bad)].join('; ') : ''}`); }
H.end();
