// Assembly round 2: Linear and Circular Component Pattern and Mirror Components on the real kernel: picks in
// the viewport, copies placed and named, held to the seed by Lock mates (the pattern follows the seed), undo.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, K, d, w } = H;
const pane = () => d.getElementById('pane');
const typeIn = (k, v) => { const el = pane().querySelector(`[data-pv="${k}"]`); el.value = String(v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const near = (a, b, e = 2e-3) => a.every((x, i) => Math.abs(x - b[i]) < e);
const base = await H.ins(H.part('Base', H.rect(0, 0, 400, 200), 10));
const pin = await H.ins(H.part('Pin', H.circ(8), 30));
H.mate([H.PL(pin.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'coin');
A.select(pin.id); H.field('pos.0', '50'); H.field('pos.1', '50');
// ---- Linear: along the base's front edge, 4 instances 60 apart
A.select(pin.id); H.btn('#bPattern').click();
ok(S.pat && S.pat.mode === 'linear' && S.pat.seeds[0] === pin.id && /Linear Component Pattern/.test(pane().textContent), 'Component Pattern opens on the selected component (Linear)');
const edge = H.EDGE(base.id, e => e.k === 'line' && Math.abs(e.a[1]) < 1e-6 && Math.abs(e.b[1]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 100);
A.pattern.patPick(edge);
const dx = Math.sign(H.dir(base.id, [1, 0, 0]).x * (edge.n[0]));
typeIn('gap', 60); typeIn('n', 4); pane().querySelector('#patOK').click();
const pins = () => S.doc.items.filter(i => /^Pin/.test(i.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
ok(pins().length === 4 && pins().map(i => i.name).join() === 'Pin,Pin 2,Pin 3,Pin 4' && pins().every((p, k) => near(H.wpos(p.id), [50 + dx * 60 * k, 50, 10])) && H.allOk(), 'OK: 3 copies 60 mm apart along the edge · ' + pins().map(p => H.wpos(p.id).join('/')).join(' '));
ok(S.doc.mates.filter(m => m.t === 'lock').length === 3 && pins().slice(1).every(p => S.dof[p.id].moves === S.dof[pin.id].moves), 'each copy held to the seed by a Lock mate: they move as the seed does');
A.select(pin.id); H.field('pos.1', '80');
ok(pins().every(p => Math.abs(H.wpos(p.id)[1] - 80) < 1e-3) && H.allOk(), 'moving the seed moves the pattern');
H.btn('#bUndo').click(); H.btn('#bUndo').click();
ok(pins().length === 1 && !S.doc.mates.some(m => m.t === 'lock'), 'Undo takes the whole pattern away in one step');
// ---- Circular: about a hole, 6 equal
const hub = await H.ins(H.part('Hub', (() => { const s = H.rect(-20, -20, 20, 20); K.addCircle(s, [0, 0], 6); return s; })(), 10));
A.select(hub.id); H.field('pos.0', '200'); H.field('pos.1', '100');
A.select(pin.id); A.pattern.openPattern('circular'); A.pattern.patPick(H.AX(hub.id, f => Math.abs(f.r - 6) < 1e-3));
typeIn('n', 6); A.pattern.patOK();
const cp = pins(), ctr = [200, 100], rr = p => Math.hypot(H.wpos(p.id)[0] - ctr[0], H.wpos(p.id)[1] - ctr[1]);
ok(cp.length === 6 && cp.every(p => Math.abs(rr(p) - rr(cp[0])) < 2e-3) && new Set(cp.map(p => Math.round(Math.atan2(H.wpos(p.id)[1] - 100, H.wpos(p.id)[0] - 200) * 180 / Math.PI))).size === 6, 'Circular: 6 instances 60° apart round the hub\'s hole · ' + cp.map(p => H.wpos(p.id).slice(0, 2).join('/')).join(' '));
H.btn('#bUndo').click();
// ---- Mirror about the base's right face... a plane at x = 400: use the right face
A.select(pin.id); A.pattern.openPattern('mirror');
A.pattern.patPick(H.PL(base.id, 1, 0, 0));
pane().querySelector('[data-pc="keep"]').checked = false; pane().querySelector('[data-pc="keep"]').dispatchEvent(new w.Event('change', { bubbles: true }));
const mm = A.pattern.patOK();
ok(mm.length === 1 && near(H.wpos(mm[0].id), [750, 50, 10]) && !S.doc.mates.some(m => m.t === 'lock'), 'Mirror Components about the right face (x 400): a copy at x 750 · ' + (mm[0] && H.wpos(mm[0].id).join(',')));
ok(Math.abs(H.dir(mm[0].id, [0, 0, 1]).z - 1) < 1e-6 || Math.abs(H.dir(mm[0].id, [0, 0, 1]).z + 1) < 1e-6, 'the copy stands as the seed does (axis vertical)');
// Fix All / Float All Components from the right-click menu on empty space
A.menuAt(5, 5, null); const fa = [...d.querySelectorAll('#cmenu button')].find(b => /Fix All Components/.test(b.textContent));
fa.click();
ok(S.doc.items.every(i => i.fixed) && Object.values(S.dof).every(x => x.moves === 0), 'Fix All Components: every component fixed');
A.menuAt(5, 5, null); [...d.querySelectorAll('#cmenu button')].find(b => /Float All Components/.test(b.textContent)).click();
ok(S.doc.items[0].fixed && S.doc.items.slice(1).every(i => !i.fixed), 'Float All Components: free to mate, the first stays fixed');
H.end();
