// Test agent, round 1 — a slider-crank from .part.json parts on the real OpenCascade kernel, as a
// SolidWorks user builds one: crank and connecting rod on Hinge mates, a slider centred on the base with a
// Width mate and Concentric to the rod's end. DOF at each step, the tree marks, exact kinematics for typed
// crank angles, then Add Motion and Play for 10 crank turns (no branch flip, joints closed, slider on its line).
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, K, until, sleep } = H;
const bar = L => { const s = H.rect(-10, -10, L + 10, 10); K.addCircle(s, [0, 0], 5); K.addCircle(s, [L, 0], 5); return s; };
const base = await H.ins(H.part('Base', (() => { const s = H.rect(0, 0, 300, 100); K.addCircle(s, [50, 50], 5); return s; })(), 10));
const crank = await H.ins(H.part('Crank', bar(40), 10));
const rod = await H.ins(H.part('Rod', bar(120), 10));
const slider = await H.ins(H.part('Slider', (() => { const s = H.rect(-20, -10, 20, 10); K.addCircle(s, [0, 0], 5); return s; })(), 10));
const hole = (id, x) => H.AX(id, f => Math.abs(f.r - 5) < 1e-3 && Math.abs(f.p[0] - x) < 1e-3);
const mv = id => S.dof[id] ? S.dof[id].moves : '?';
let r = H.mate([hole(crank.id, 0), hole(base.id, 50), H.PL(crank.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'hinge', { adv: 1 });
ok(r && r.ok && mv(crank.id) === 1, 'Hinge: the crank turns on the base\'s pin hole · ' + H.dofs());
r = H.mate([hole(rod.id, 0), hole(crank.id, 40), H.PL(rod.id, 0, 0, -1), H.PL(crank.id, 0, 0, 1)], 'hinge', { adv: 1 });
ok(r && r.ok && mv(rod.id) === 2, 'Hinge: the rod turns on the crank pin (it moves with the crank too: 2 ways) · ' + mv(rod.id));
r = H.mate([H.PL(slider.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'coin');
ok(r && r.ok && mv(slider.id) === 3, 'the slider sits on the base: 3 DOF · ' + mv(slider.id));
r = H.mate([H.PL(base.id, 0, -1, 0), H.PL(base.id, 0, 1, 0), H.PL(slider.id, 0, -1, 0), H.PL(slider.id, 0, 1, 0)], 'width');
ok(r && r.ok && Math.abs(H.pt(slider.id, [0, 0, 0]).y - 50) < 1e-6 && mv(slider.id) === 1, 'Width: the slider is centred across the base and only slides along X · y ' + H.pt(slider.id, [0, 0, 0]).y.toFixed(3));
A.select(crank.id); H.field('rot.2', '60');
r = H.mate([hole(slider.id, 0), hole(rod.id, 120)], 'conc');
ok(r && r.ok && H.allOk() && mv(crank.id) === 1 && mv(rod.id) === 1 && mv(slider.id) === 1, 'Concentric closes the loop: crank, rod and slider share one motion · ' + S.doc.items.map(i => i.name + '=' + mv(i.id)).join(' '));

// exact kinematics: x = r cos θ + √(L² − (r sin θ)²) from the crank pivot
const slx = () => { const p = H.pt(slider.id, [0, 0, 0]), c = H.pt(crank.id, [0, 0, 0]), ex = H.dir(crank.id, [1, 0, 0]), t = Math.atan2(ex.y, ex.x); return { x: p.x - c.x, want: 40 * Math.cos(t) + Math.sqrt(120 ** 2 - (40 * Math.sin(t)) ** 2), y: p.y }; };
let worst = 0;
for (const deg of [10, 55, 100, 145, 190, 235, 280, 325]) { A.select(crank.id); H.field('rot.2', String(deg)); const s = slx(); worst = Math.max(worst, Math.abs(s.x - s.want) + Math.abs(s.y - 50)); }
ok(worst < 1e-3 && H.allOk(), 'typed crank angles all round: the slider is exactly where the slider-crank equation puts it · worst ' + worst.toExponential(2));
A.select(crank.id); H.field('rot.2', '45');
ok(H.markOf('Slider') === 'under' && H.markOf('Rod') === 'under' && H.markOf('Crank') === 'under', 'the tree marks crank, rod and slider under defined (−) · ' + ['Crank', 'Rod', 'Slider'].map(n => n + ' ' + H.markOf(n)).join(', '));
A.select(crank.id); H.field('rot.2', '0');
ok(H.markOf('Slider') === 'under' && mv(slider.id) === 1, 'at the dead centre (crank and rod in line) the slider still moves with the crank, so it is not fully defined · Slider ' + H.markOf('Slider') + ', moves ' + mv(slider.id));
A.select(crank.id); H.field('rot.2', '30');

// ---- Add Motion and Play: 10 turns
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built() && S.dof[H.it('Crank').id]);
const C = H.it('Crank'), SL = H.it('Slider'), RD = H.it('Rod');
const fi = S.dof[C.id].free.findIndex(f => f.k === 'rot');
A.select(C.id); ok(fi >= 0 && A.partAction('adddrv:' + fi), 'Add Motion: a motor on the crank');
Object.assign(S.doc.drivers[0], { mode: 'cont', v: 180 });
const ang = () => { const ex = H.dir(C.id, [1, 0, 0]); return Math.atan2(ex.y, ex.x); };
let tot = 0, prev = ang(), err = 0, gap = 0, off = 0; const y0 = H.pt(SL.id, [0, 0, 0]).y, z0 = H.pt(SL.id, [0, 0, 0]).z;
A.play();
for (let i = 0; i < 400; i++) {
  A.advance(0.05);
  const t = ang(); let dt = t - prev; if (dt > Math.PI) dt -= 2 * Math.PI; if (dt < -Math.PI) dt += 2 * Math.PI; tot += dt; prev = t;
  const pv = H.pt(C.id, [0, 0, 0]), sp = H.pt(SL.id, [0, 0, 0]);
  err = Math.max(err, Math.abs(sp.x - pv.x - (40 * Math.cos(t) + Math.sqrt(120 ** 2 - (40 * Math.sin(t)) ** 2))));
  const a = H.pt(C.id, [40, 0, 0]), b = H.pt(RD.id, [0, 0, 0]), c = H.pt(RD.id, [120, 0, 0]);
  gap = Math.max(gap, Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(c.x - sp.x, c.y - sp.y));
  off = Math.max(off, Math.abs(sp.y - y0), Math.abs(sp.z - z0));
}
A.play(); A.resetSim(); await sleep(30);
ok(Math.abs(Math.abs(tot * 180 / Math.PI) - 3600) < 1, 'Play 20 s at 180°/s: the crank makes 10 turns · ' + (tot * 180 / Math.PI).toFixed(1) + '°');
ok(err < 0.01 && gap < 0.01 && off < 0.01, `the slider follows the slider-crank equation the whole run (no flip to the other branch), joints closed, slider on its line · ${err.toFixed(4)} / ${gap.toFixed(4)} / ${off.toFixed(4)} mm`);
H.end();
