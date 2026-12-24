// Library round 2 — library components with mechanical mates in the Layout, on the real OpenCascade kernel:
// - Library environment Open of a STEP assembly keeps the file's placements, names and colours (xcaf);
// - a gearbox (gear pair + rack and pinion, a motor on the pinion) saved with a mounting face that turns it
//   (it stands on its front face) still runs right in the Layout: the Gear mate's reference turns with the
//   parts, so pinion 90°, wheel 54° and rack π × 60 / 4 in one second, and nothing jumps at the first frame;
// - the same component inserted into an assembly keeps its mates holding exactly, also beside a part there.
import { asmHarness } from './lib/asm-harness.mjs';
import { gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k);
const H = await asmHarness({ env: null }), { ok, S, A, d, w, until, sleep } = H;
const I = n => H.it(n), ax = (n, r) => H.AX(I(n).id, f => Math.abs(f.r - r) < 1e-3);
const wrapD = a => ((a % 360) + 540) % 360 - 180;
const pick = (el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new w.Event('change')); };
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); const p = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; }; en.dispatchEvent(p('pointerdown')); en.dispatchEvent(p('pointerup')); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return s && s.doc.items.every(i => s.rt.get(i.id)?.own.some(m => m.userData.cad)); };

// ---- the Library environment opens gearbox.step with its assembly structure
H.btn('#bComp').click(); await sleep(20);
H.btn('#bOpen').click(); pick(d.getElementById('fComp'), 'gearbox.step', GB);
await until(() => S.doc.items.length >= 7 && H.built()); await sleep(50);
const names = S.doc.items.map(i => i.name).sort().join();
ok(S.design.env === 'comp' && names === 'Base,Pin,Pinion,Rack,Shaft A,Shaft B,Wheel', 'Open of a STEP assembly in the Library environment: one part per placed instance, with the file\'s names · ' + names);
ok(I('Base').fixed && !I('Pinion').fixed && I('Shaft A').src === I('Shaft B').src && I('Shaft A').body === I('Shaft B').body && I('Shaft B').pos[0] === 130 && Math.abs(I('Wheel').rot[2] - 30) < 1e-6 && I('Pinion').pos[2] === 40, 'the same shaft twice (one body, two placements), the wheel turned 30°, the gears 40 mm up, the first part fixed');
ok(/^#[0-9a-f]{6}$/.test(I('Base').color) && I('Base').color !== I('Pinion').color, 'with the file\'s colours · ' + I('Base').color + ' ' + I('Pinion').color);

// ---- mate it into a mechanism, a motor on the pinion
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock'); H.mate([ax('Shaft B', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc'); H.mate([H.PL(I('Pinion').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
H.mate([ax('Wheel', 50), ax('Shaft B', 5)], 'conc'); H.mate([H.PL(I('Wheel').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
A.openMate(); A.M_setType('gear'); A.mateClick(ax('Pinion', 30)); A.mateClick(ax('Wheel', 50)); A.matePreview(); A.mateOK(); A.mateCancel();
H.mate([H.PL(I('Rack').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, -1)], 'coin');
H.mate([H.PL(I('Rack').id, 0, 1, 0), H.PL(I('Base').id, 0, -1, 0)], 'dist', { v: { dist: 40 } });
A.openMate(); A.M_setType('rack');
A.mateClick(H.EDGE(I('Rack').id, e => e.k === 'line' && Math.abs(e.a[1] - e.b[1]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 100));
A.mateClick(ax('Pinion', 30)); A.matePreview(); A.mateOK(); A.mateCancel();
H.mate([ax('Pin', 4), H.PL(I('Base').id, 0, 0, 1)], 'lock');
await until(() => S.dof[I('Pinion').id]);
ok(H.allOk() && S.doc.mates.some(m => m.t === 'gear') && S.doc.mates.some(m => m.t === 'rack') && S.dof[I('Pinion').id].n === 1, 'gear pair and rack and pinion mated, one motion left · ' + H.dofs());
A.select(I('Pinion').id); A.partAction('adddrv:' + S.dof[I('Pinion').id].free.findIndex(f => f.k === 'rot')); Object.assign(S.doc.drivers[0], { mode: 'cont', v: 90 });
// it stands on its front face in the line
S.doc.mount = { part: I('Base').id, f: H.PL(I('Base').id, 0, -1, 0) };
S.doc.title = 'Gear rack box'; H.btn('#bDsgSave').click(); await sleep(50);
const ge = A.libList().find(c => c.name === 'Gear rack box');
const base0 = ge && ge.def.items.find(i => i.name === 'Base');
ok(ge && S.mode === 'line' && ge.def.drivers.length === 1 && base0 && Math.abs(Math.abs(base0.rot[0]) - 90) < 1e-6, 'saved standing on its front face (the base turned 90° about X) · base r' + (base0 && base0.rot));

// ---- in the Layout: Play 1 s
placeLib(ge.id); const cu = S.doc.items.at(-1); await until(() => subBuilt(cu.id), 30000);
const run = async () => {
  const s = subOf(cu.id), gid = n => s.doc.items.find(i => i.name === n).id;
  const g = n => { const o = s.rt.get(gid(n)).g; o.updateWorldMatrix(true, false); return o; };
  const inBase = (n, v, dir) => { const inv = g('Base').matrixWorld.clone().invert(); const x = new H.V(...v); return dir ? x.transformDirection(g(n).matrixWorld).transformDirection(inv) : x.applyMatrix4(g(n).matrixWorld).applyMatrix4(inv); };
  const ang = n => { const v = inBase(n, [1, 0, 0], true); return Math.atan2(v.y, v.x) * 180 / Math.PI; };
  const rx0 = inBase('Rack', [0, 0, 0]).x;
  let ta = 0, tb = 0, pa = ang('Pinion'), pb = ang('Wheel'), first = null;
  A.play(); for (let i = 0; i < 20; i++) { A.advance(0.05); const a = ang('Pinion'), b = ang('Wheel'); ta += wrapD(a - pa); tb += wrapD(b - pb); pa = a; pb = b; if (!i) first = tb; }
  const dr = inBase('Rack', [0, 0, 0]).x - rx0;
  A.play(); A.resetSim(); await sleep(30);
  return { ta, tb, first, dr };
};
const rr = await run();
ok(Math.abs(Math.abs(rr.ta) - 90) < 0.5 && Math.abs(Math.abs(rr.tb) - 54) < 0.5, 'placed in the line standing on its front face, Play 1 s: pinion 90°, wheel 54° · ' + rr.ta.toFixed(2) + ' / ' + rr.tb.toFixed(2));
ok(Math.abs(rr.first) < 5, 'the wheel does not jump at the first frame · ' + rr.first.toFixed(2) + '°');
ok(Math.abs(Math.abs(rr.dr) - Math.PI * 60 / 4) < 0.5, 'the rack travels π × 60 / 4 = 47.1 mm · ' + rr.dr.toFixed(2) + ' mm');

// ---- inserted into an assembly beside a part: its mates hold exactly
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm'); H.btn('#bNew').click();
await H.ins(H.part('Table', H.rect(0, 0, 300, 200), 30));
const items = await A.libAsm.insertLibComponent(ge.id); await until(() => H.built()); await sleep(50);
const worst = Math.max(...Object.values(S.mres).map(m => m.mm));
ok(items.length === 7 && S.doc.mates.length === ge.def.mates.length && H.allOk() && worst < 1e-3, 'inserted into an assembly beside a table: 7 parts, its mates holding exactly · worst ' + worst.toFixed(5) + ' mm');
H.end();
