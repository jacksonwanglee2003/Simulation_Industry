// The Library environment on the real OpenCascade kernel: degrees of freedom counted on the whole assembly
// (a carriage with a bracket mated rigidly on it can still take a motion, and the bracket rides along), a
// motion that a mate added later holds is flagged and left out of Play, a four-bar linkage driven by its
// crank keeps every mate while it runs, and the component placed in the line moves the same way.
import { asmHarness } from './lib/asm-harness.mjs';
const H = await asmHarness();
const { A, S, d, w, ok, ins, part, rect, circ, PL, AX, mate, wpos, allOk, toastT, near, K } = H;
const setF = (k, v) => { const el = d.querySelector(`[data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); return true; };
const W = A.world;

// ---- rail, carriage, a pin turning in the carriage, a tab mated rigidly on it
await ins(part('Rail', rect(0, 0, 200, 40), 20));
const carSk = H.rect(0, 0, 40, 40); K.addCircle(carSk, [20, 20], 6);
await ins(part('Carriage', carSk, 20)); await ins(part('Pin', circ(6), 40)); await ins(part('Tab', rect(0, 0, 10, 40), 30));
const id = n => H.it(n).id;
mate([PL(id('Carriage'), 0, 0, -1), PL(id('Rail'), 0, 0, 1)]); mate([PL(id('Carriage'), 0, -1, 0), PL(id('Rail'), 0, -1, 0)]);
mate([AX(id('Pin')), AX(id('Carriage'))], 'conc'); mate([PL(id('Pin'), 0, 0, -1), PL(id('Carriage'), 0, 0, -1)]);
mate([PL(id('Tab'), -1, 0, 0), PL(id('Carriage'), 1, 0, 0)]); mate([PL(id('Tab'), 0, -1, 0), PL(id('Carriage'), 0, -1, 0)]); mate([PL(id('Tab'), 0, 0, -1), PL(id('Carriage'), 0, 0, -1)]);
ok(allOk(), 'the slide is assembled');
ok(S.dof[id('Carriage')].n === 1 && S.dof[id('Carriage')].free[0].k === 'lin', 'the carriage can still slide along the rail, though a tab is mated rigidly on it');
ok(S.dof[id('Tab')].n === 0 && S.dof[id('Tab')].moves === 1, 'the tab has no motion of its own, and moves with the carriage');
ok(H.markOf('Tab') === 'under' && H.markOf('Carriage') === 'under', 'the tree marks both (-), as SolidWorks does: the assembly can still move');
H.btn('#bAsmLib').click(); await H.until(() => H.built() && S.dof[id('Carriage')]);
A.select(id('Tab')); ok(/moves when they move/.test(d.getElementById('pane').textContent) && !d.querySelector('#pane [data-pa^="adddrv"]'), 'the tab\'s panel says it moves with the parts it is mated to, with no Add motion');
A.select(id('Carriage')); A.partAction('adddrv:0'); const dc = S.doc.drivers[0]; setF(`drv.${dc.id}.B`, '120'); setF(`drv.${dc.id}.v`, '200');
A.select(id('Pin')); A.partAction('adddrv:' + S.dof[id('Pin')].free.findIndex(f => f.k === 'rot')); const dp = S.doc.drivers[1]; setF(`drv.${dp.id}.mode`, 'cont'); setF(`drv.${dp.id}.v`, '90');
ok(S.doc.drivers.length === 2 && dc.k === 'lin' && dp.k === 'rot', 'a slide on the carriage and a turn on the pin');
const c0 = wpos(id('Carriage')), p0 = wpos(id('Pin')), t0 = wpos(id('Tab'));
A.play(); A.advance(0.5);
const dx = n => wpos(id(n))[0] - { Carriage: c0, Pin: p0, Tab: t0 }[n][0];
ok(dx('Carriage') > 30 && near(dx('Pin'), dx('Carriage'), 1e-3) && near(dx('Tab'), dx('Carriage'), 1e-3), `Play slides the carriage ${dx('Carriage').toFixed(1)} mm and the pin and tab ride along`);
ok(Math.abs(H.dir(id('Pin'), [1, 0, 0]).x - Math.cos(Math.PI / 4)) < 0.02, 'the pin turns 45° in 0.5 s at 90°/s');
ok(W.mech && Object.values(W.mech.res).every(r => r.ok), 'every mate holds while it runs');
A.play(); A.resetSim(); await H.sleep(30);
ok(wpos(id('Carriage')).every((v, i) => near(v, c0[i])), 'Reset puts it back');

// ---- a mate that takes the carriage's slide away: the motion is flagged and left out
mate([PL(id('Carriage'), -1, 0, 0), PL(id('Rail'), -1, 0, 0)]);
A.select(id('Carriage'));
ok(S.dof[id('Carriage')].n === 0 && /no longer free/.test(d.getElementById('pane').textContent), 'once a mate holds the carriage, its motion is marked as no longer free');
const cHeld = wpos(id('Carriage'));
A.play(); ok(/left out of the run/.test(toastT()), 'Play says the motion is left out: ' + toastT());
A.advance(0.5); ok(wpos(id('Carriage')).every((v, i) => near(v, cHeld[i])) && Object.values(W.mech.res).every(r => r.ok), 'and the carriage stays on its mates');
A.play(); A.resetSim(); A.undo();
ok(S.dof[id('Carriage')].n === 1, 'Undo frees the slide again');

// ---- save to the library and run it in the line
S.doc.title = 'Slide with tab';
H.btn('#bDsgSave').click(); await H.sleep(50);
const ent = A.libList().find(c => c.name === 'Slide with tab');
ok(S.mode === 'line' && ent && ent.def.drivers.length === 2, 'saved to the library with both motions');
const sub = () => { const c = S.doc.items.at(-1); return c && c.type === 'custom' && W.rt.get(c.id).mov.sub; };
const subBuilt = () => { const s = sub(); return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };
const en = d.querySelector(`[data-lib="${ent.id}"]`), pe = t => { const e = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); await H.until(subBuilt);
const sb = sub(), sp = n => { const g = sb.rt.get(sb.doc.items.find(i => i.name === n).id).g; g.updateMatrixWorld(true); return g.getWorldPosition(new H.V()); };
const L0 = ['Carriage', 'Tab'].map(sp); A.play(); A.advance(0.5); const L1 = ['Carriage', 'Tab'].map(sp); A.play(); A.resetSim();
ok(L1[0].x - L0[0].x > 30 && near(L1[1].x - L0[1].x, L1[0].x - L0[0].x, 1e-3), 'in the line the carriage slides and the tab rides along');

// ---- a four-bar linkage: crank, coupler, rocker on a ground link
H.btn('#bAsm').click(); H.btn('#bNew').click();
const bar = (len, w0 = 20) => { const s = H.rect(0, 0, len + 20, w0); K.addCircle(s, [10, w0 / 2], 5); K.addCircle(s, [len + 10, w0 / 2], 5); return s; };
await ins(part('Ground', bar(160, 40), 20)); await ins(part('Crank', bar(40), 10)); await ins(part('Coupler', bar(160), 10)); await ins(part('Rocker', bar(60), 10));
const hole = (n, x) => H.AX(id(n), f => Math.abs(f.p[0] - x) < 1e-6);
mate([hole('Crank', 10), hole('Ground', 10)], 'conc'); mate([PL(id('Crank'), 0, 0, -1), PL(id('Ground'), 0, 0, 1)]);
mate([hole('Rocker', 10), hole('Ground', 170)], 'conc'); mate([PL(id('Rocker'), 0, 0, -1), PL(id('Ground'), 0, 0, 1)]);
mate([hole('Coupler', 10), hole('Crank', 50)], 'conc'); mate([PL(id('Coupler'), 0, 0, -1), PL(id('Crank'), 0, 0, 1)]);
const close = mate([hole('Coupler', 170), hole('Rocker', 70)], 'conc');
ok(close && close.ok && allOk(), 'the loop closes: coupler pinned to the rocker');
ok(S.dof[id('Crank')].n === 1 && S.dof[id('Coupler')].n === 0 && S.dof[id('Rocker')].n === 1 && S.dof[id('Coupler')].moves === 1, 'crank and rocker each turn (one motion for the whole linkage), the coupler goes with them');
H.btn('#bAsmLib').click(); await H.until(() => H.built() && S.dof[id('Crank')]);
A.select(id('Crank')); A.partAction('adddrv:0'); const dk = S.doc.drivers[0]; setF(`drv.${dk.id}.mode`, 'cont'); setF(`drv.${dk.id}.v`, '60');
const ang = () => { const v = H.dir(id('Rocker'), [1, 0, 0]); return Math.atan2(v.y, v.x); };
let worst = 0, a = 0, amin = 0, amax = 0, last = ang(); A.play();
for (let k = 0; k < 120; k++) { A.advance(0.05); for (const r of Object.values(W.mech.res)) worst = Math.max(worst, r.mm); const now = ang(); let da = now - last; da -= 2 * Math.PI * Math.round(da / (2 * Math.PI)); a += da; last = now; amin = Math.min(amin, a); amax = Math.max(amax, a); }
A.play(); A.resetSim();
ok(worst < 0.05, `a full turn of the crank keeps every mate within ${worst.toFixed(3)} mm`);
ok((amax - amin) * 180 / Math.PI > 30 && (amax - amin) * 180 / Math.PI < 120, `the rocker swings back and forth through ${((amax - amin) * 180 / Math.PI).toFixed(0)}°`);
H.end();
