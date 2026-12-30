// Agent C (tester), round 8 final verify: fix 3 (b9874db) through the engine, window.sim and the Properties panel,
// and what it could break.
// - R8-7 blind zone (engine): a thin wide box swept from behind the lens to past rMax (ultra / laser, across, along X,
//   looking down): null while any of it is between the lens and rMin, else the face distance; a small body centred on
//   one ultrasonic cone ray 10 mm either side of the blind edge (the slab entry distance along that ray decides);
//   a blind body hides a target in either document order; a body near the lens of a short-range sensor (prefilter);
//   rMin 0 still reads 5 mm; looking down with the beam height h = rMin − 1 / rMin / rMin + 1.
// - R8-7 through the API: run.sensor / equipment / CSV / live line for a cone-ray blind body.
// - R8-8: Properties toasts name shown fields only; hidden leftover values (M of a kind without Barrel size, dir of an
//   encoder / cylinder switch) never change the model, icon, sensing, Properties fields, live line or detection
//   (each kind, against a fresh sensor without the leftover); save / open (also a hand-made file) repairs nothing;
//   Undo / Redo of a chain of kind changes; get → update round trips.
// - R8-9: a matrix of { kind, dir, M } patches on sensors with different old values: BAD_ARG exactly when a given
//   option is not for the new kind in a field it uses (whatever the old value), or a field the new kind does not use
//   is given a new value; an accepted patch has every given key as given (nothing dropped), a refused one changes
//   nothing (no Undo step).
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return 'none'; } catch (e) { return `${e.code} ${e.message}`; } };
const toasts = []; new w.MutationObserver(() => { const t = d.getElementById('toast'); if (t && t.textContent) toasts.push(t.textContent); }).observe(d.getElementById('toast'), { childList: true, characterData: true, subtree: true });
const ALL = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'encoder', 'cylsw', 'limit'];
const S_GEO = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'limit'];
const S_DOWN = ['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser'], S_M = ['ind', 'cap', 'ultra'];
const okM = (k, m) => m === 8 ? k === 'ind' : m === 12 ? k === 'ind' || k === 'cap' : true;
const params = id => sim.line.get(id).params;

// ================================================================ engine: the blind zone
const DT = 1 / 60;
function eng(items) {
  const wd = new World(new THREE.Scene()), c = newItem('conveyor', { p: { run: 0, L: 3000, W: 600, feed: 0 } }); c.id = 'conv';
  for (const i of items) { i.parent = { id: c.id, mount: 'belt' }; i.pos = i.pos || [0, 0, 0]; }
  wd.doc = { items: [c, ...items], logic: [] }; wd.rebuild(); return wd;
}
const sen = (p, pos = [0, 0, 0]) => { const s = newItem('sensor', { p }); s.id = 's'; s.pos = pos; return s; };
const box = (id, p, pos) => { const it = newItem('product', { p }); it.id = id; it.pos = pos; return it; };
const read = (p, prods) => { const wd = eng([sen(p), ...prods]); wd.step(DT); return wd.sens.get('s') || {}; };
const rnd = (k, x) => k === 'laser' ? Math.round(x * 100) / 100 : Math.round(x);
{
  // a box 10 mm deep (along the beam), 200 mm wide, 100 mm high, swept along the axis; face distance f from the lens
  const bad = [];
  let n = 0;
  for (const k of ['ultra', 'laser']) for (const dir of ['y', 'x']) {
    const p = { kind: k, M: 18, dir, rMin: 130, rMax: 300, off: 170, h: 40 };
    for (let f = -30; f <= 320; f += 5) {
      // centre of the box along the beam: lens at −170, the box from f to f + 10
      const c = -170 + f + 5, pos = dir === 'y' ? [0, c, 0] : [c, 0, 0];
      const b = box('b', dir === 'y' ? { L: 200, W: 10, H: 100 } : { L: 10, W: 200, H: 100 }, pos);
      const s = read(p, [b]); n++;
      // the body is on the lens → rMin stretch when f < 130 and f + 10 > 0
      const want = f + 10 <= 0 ? null : f < 130 - 1e-9 ? null : f <= 300 ? rnd(k, f) : null;
      if (s.value !== want || !!s.det !== (want != null)) bad.push(`${k} ${dir} f ${f}: ${s.value} (want ${want})`);
    }
  }
  ok(!bad.length, `blind zone sweep: a 10 mm deep wide box from behind the lens to past rMax (${n} positions, ultrasonic and laser, across and along X, rMin 130, rMax 300): null wherever any of it is nearer than rMin, the face distance from rMin on, nothing behind the lens · ` + bad.slice(0, 6).join(' | '));
}
{
  // a 5 × 5 mm body centred on the ultrasonic +X cone ray (6°) at ray distances t around rMin: the slab entry decides
  const bad = [], r0 = 130, s6 = Math.sin(6 * Math.PI / 180), c6 = Math.cos(6 * Math.PI / 180);
  const P0 = { kind: 'ultra', M: 18, rMin: r0, rMax: 300, off: 170, h: 40 };
  for (let t = r0 - 12; t <= r0 + 12; t += 1) {
    const xc = t * s6, yc = t * c6; // body centre on the ray (lens frame: x lateral, y along the axis)
    // slab entry along the ray (x = u s6, y = u c6) into [xc ± 2.5] × [yc ± 2.5]
    const u = Math.max((xc - 2.5) / s6, (yc - 2.5) / c6);
    const want = u < r0 - 1e-6 ? null : Math.round(u);
    // a wide target behind it, its face 250 mm from the lens (read when nothing nearer is seen)
    const s = read(P0, [box('f', { L: 300, W: 20, H: 100 }, [0, -170 + 260, 0]), box('b', { L: 5, W: 5, H: 100 }, [xc, -170 + yc, 0])]);
    if (s.value !== want) bad.push(`t ${t}: entry ${u.toFixed(2)} → ${s.value} (want ${want})`);
    // the laser (axis only) never sees it: its centre is 12…15 mm off the axis
    const l = read({ ...P0, kind: 'laser' }, [box('f', { L: 300, W: 20, H: 100 }, [0, -170 + 260, 0]), box('b', { L: 5, W: 5, H: 100 }, [xc, -170 + yc, 0])]);
    if (l.value !== 250 || l.cur !== 'f') bad.push(`laser t ${t}: ${l.value} ${l.cur}`);
  }
  ok(!bad.length, 'ultrasonic cone ray near the blind edge: a 5 mm body on the +6° ray from 12 mm inside to 12 mm past rMin 130: null while the ray enters it nearer than rMin, else that entry distance (a target behind at 250 mm is hidden only then); a laser (axis only) reads the target past it · ' + bad.slice(0, 6).join(' | '));
}
{
  const bad = [];
  for (const k of ['ultra', 'laser']) {
    const p = { kind: k, M: 18, rMin: 130, rMax: 300, off: 170 };
    // a blind body and a target in range, both document orders, and with a third product beside the beam
    const t = () => box('t', { L: 40, W: 20 }, [0, -100, 0]), f = () => box('f', { L: 40, W: 40 }, [0, 60, 0]), x = () => box('x', { L: 40, W: 40 }, [300, 0, 0]);
    for (const ord of [[t(), f()], [f(), t()], [x(), f(), t()], [f(), x(), t()]]) { const s = read(p, ord); if (s.value !== null || s.det || s.cur) bad.push(`${k} [${ord.map(o => o.id)}]: ${s.value} ${s.cur}`); }
    // the target alone reads 210; a box beside the beam changes nothing
    const a = read(p, [x(), f()]); if (a.value !== 210) bad.push(`${k} target alone: ${a.value}`);
    // short range far from the lens (rMin 200, rMax 260): a 10 mm body 50 mm from the lens is far from the range
    // segment (the old prefilter) but in the blind zone
    const q = { kind: k, M: 18, rMin: 200, rMax: 260, off: 250 };
    const sb = read(q, [box('n', { L: 10, W: 10 }, [0, -200, 0]), box('f', { L: 40, W: 40 }, [0, 0, 0])]);
    if (sb.value !== null) bad.push(`${k} short range, body 45 mm from the lens: ${sb.value}`);
    const sf = read(q, [box('f', { L: 40, W: 40 }, [0, 0, 0])]); if (sf.value !== 230) bad.push(`${k} short range target alone: ${sf.value}`);
    // rMin 0: a face 5 mm from the lens reads 5
    const z = read({ kind: k, M: 18, rMin: 0, rMax: 300, off: 170 }, [box('b', { L: 40, W: 40 }, [0, -145, 0])]);
    if (z.value !== 5) bad.push(`${k} rMin 0, face at 5: ${z.value}`);
    // a product that contains the lens (rMin > 0): nothing is measured
    const env = read(p, [box('e', { L: 100, W: 100 }, [0, -170, 0])]); if (env.value !== null) bad.push(`${k} lens inside a product: ${env.value}`);
    // looking down: h = rMin − 1 → null, rMin → rMin, rMin + 1 → rMin + 1; a 20 mm box under h = rMin + 10: null
    for (const [h, want] of [[99, null], [100, 100], [101, 101]]) { const s = read({ kind: k, M: 18, dir: 'z', h, rMin: 100, rMax: 400 }, []); if (s.value !== want) bad.push(`${k} down h ${h}: ${s.value} (want ${want})`); }
    const lo = read({ kind: k, M: 18, dir: 'z', h: 110, rMin: 100, rMax: 400 }, [box('b', { H: 20 }, [0, 0, 0])]); if (lo.value !== null) bad.push(`${k} down h 110, 20 mm box: ${lo.value}`);
    const lo2 = read({ kind: k, M: 18, dir: 'z', h: 130, rMin: 100, rMax: 400 }, [box('b', { H: 20 }, [0, 0, 0])]); if (lo2.value !== 110) bad.push(`${k} down h 130, 20 mm box: ${lo2.value}`);
  }
  ok(!bad.length, 'blind zone: a blind body hides the target in every document order (also with a product beside the beam); a body near the lens of a short-range sensor is blind (prefilter covers the lens); rMin 0 reads 5 mm; a product around the lens gives null; looking down h = rMin − 1 / rMin / rMin + 1 gives null / rMin / rMin + 1 · ' + bad.join(' | '));
}
{
  // NC output with a blind body: not detected → output ON, no detection counted while it stays blind
  const wd = eng([sen({ kind: 'ultra', M: 18, rMin: 130, rMax: 300, off: 170, out: 'nc' }), box('t', { L: 40, W: 20 }, [0, -100, 0]), box('f', { L: 40, W: 40 }, [0, 60, 0])]);
  for (let i = 0; i < 30; i++) wd.step(DT);
  const s = wd.sens.get('s');
  ok(s.on && !s.det && s.n === 0, `NC ultrasonic with a target behind a blind body: output ON, not detecting, count 0 (on ${s.on}, det ${s.det}, n ${s.n})`);
}

// ================================================================ blind zone through the API
sim.app.new({ title: 'blind api' });
{
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const u = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], params: { kind: 'ultra', M: 18, rMin: 130, rMax: 300, off: 170 } });
  const r0 = 130, s6 = Math.sin(6 * Math.PI / 180), c6 = Math.cos(6 * Math.PI / 180), t = r0 - 5;
  const near = sim.line.add({ type: 'product', on: c.id, pos: [t * s6, -170 + t * c6, 0], params: { L: 5, W: 5, H: 100 } });
  const far = sim.line.add({ type: 'product', on: c.id, pos: [0, 60, 0], params: { L: 40, W: 40 } });
  sim.run.step(2);
  const r = sim.run.sensor(u.id), e = sim.run.equipment().sensors.find(x => x.id === u.id);
  S.tab = 'prop'; sim.app.select(u.id); await P.sleep(20);
  const live = (d.getElementById('live') || {}).textContent || '';
  const csv = sim.run.exportCsv().text;
  ok(r.value === null && !r.detected && !r.on && r.product === null && e.value === null && !/null|NaN|undefined/.test(live) && !/null|NaN/.test(csv),
    `API: a 5 mm body 5 mm inside the blind zone on an ultrasonic cone ray, a target behind it: run.sensor value null, OFF, no product; equipment null; live line and CSV show no null (${J([r.value, r.detected, r.product, e.value])} · ${live.slice(-60)})`);
  sim.run.reset(); sim.line.remove(near.id); sim.run.step(2);
  ok(sim.run.sensor(u.id).value === 210 && sim.run.sensor(u.id).on, `API: without the blind body the target reads 210 (${sim.run.sensor(u.id).value})`);
  sim.run.reset(); sim.line.remove(far.id); sim.line.remove(u.id); sim.line.remove(c.id);
}

// ================================================================ R8-8: Properties toasts name shown fields only
sim.app.new({ title: 'toasts' });
const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
const choose = async v => { const s = d.querySelector('#pane select[data-k="p.kind"]'); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20); };
const shown = () => [...d.querySelectorAll('#pane [data-k]')].map(e => e.dataset.k);
{
  const cases = [
    // [from params, to kind, labels that must be in the toast, labels that must not, want M, want dir]
    [{ kind: 'ind', M: 8, dir: 'z', h: 100 }, 'retro', ['Beam direction'], ['Barrel size'], 8, 'y'],
    [{ kind: 'ind', M: 8, dir: 'z', h: 100 }, 'encoder', [], ['Beam direction', 'Barrel size'], 8, 'z'],
    [{ kind: 'ind', M: 8, dir: 'z', h: 100 }, 'cylsw', [], ['Beam direction', 'Barrel size'], 8, 'z'],
    [{ kind: 'ind', M: 8, dir: 'z', h: 100 }, 'cap', ['Barrel size'], ['Beam direction'], 12, 'z'],
    [{ kind: 'ind', M: 8, dir: 'z', h: 100 }, 'limit', ['Beam direction'], ['Barrel size'], 8, 'y'],
    [{ kind: 'cap', M: 12, dir: 'x' }, 'ultra', ['Barrel size'], ['Beam direction'], 18, 'x'],
    [{ kind: 'ultra', M: 30, dir: 'z', h: 300 }, 'laser', [], ['Beam direction', 'Barrel size'], 30, 'z'],
    [{ kind: 'ind', M: 12, dir: 'x' }, 'curtain', [], ['Beam direction', 'Barrel size'], 12, 'x'],
  ];
  const bad = [];
  for (const [p0, k, must, mustNot, wm, wd] of cases) {
    const s = sim.line.add({ type: 'sensor', on: cv.id, pos: [0, 0, 0], params: p0 });
    S.tab = 'prop'; sim.app.select(s.id); await P.sleep(20);
    const t0 = toasts.length; await choose(k);
    const said = toasts.slice(t0).join(' '), g = params(s.id);
    if (must.some(l => !said.includes(l)) || mustNot.some(l => said.includes(l)) || (!must.length && /^Set /.test(said))) bad.push(`${J(p0)} → ${k}: "${said.slice(0, 140)}"`);
    if (g.M !== wm || g.dir !== wd) bad.push(`${J(p0)} → ${k}: M ${g.M} dir ${g.dir} (want ${wm} ${wd})`);
    sim.app.select(s.id); await P.sleep(20);
    const f = shown(); const useM = S_M.includes(k), useD = S_GEO.includes(k);
    if (f.includes('p.M') !== useM || f.includes('p.dir') !== useD) bad.push(`${k}: panel fields M ${f.includes('p.M')} dir ${f.includes('p.dir')}`);
    sim.line.remove(s.id);
  }
  ok(!bad.length, 'Properties Sensor type: the toast names only fields the new kind shows (ind M8 Down → retro: Beam direction only; → encoder / cylinder switch / light curtain / laser: no toast), hidden values are kept, the panel shows Barrel size / Beam direction exactly for the kinds that use them · ' + bad.slice(0, 5).join(' | '));
}

// ================================================================ R8-8: hidden leftovers change nothing in effect
const SRC = [{ kind: 'ind', M: 8, dir: 'z', h: 100 }, { kind: 'ind', M: 12, dir: 'x' }, { kind: 'cap', M: 12, dir: 'z', h: 100 }, { kind: 'ultra', M: 30, dir: 'z', h: 300 }];
const sig = id => {
  const r = A.world.rt.get(id); if (!r) return 'none';
  const g = r.g; g.updateWorldMatrix(true, true); const inv = g.matrixWorld.clone().invert(), out = [];
  g.traverse(o => {
    if (!(o.isMesh || o.isLine || o.isPoints)) return;
    const m = o.matrixWorld.clone().premultiply(inv);
    const gp = o.geometry ? (o.geometry.parameters ? J(o.geometry.parameters) : 'n' + (o.geometry.attributes.position || {}).count) : '';
    out.push(`${o.type}:${o.geometry && o.geometry.type}:${gp}:${m.elements.map(x => Math.round(x * 100) / 100).join(',')}:${o.visible}`);
  });
  return out.sort().join('|');
};
const leftovers = p => { const o = []; if (!S_M.includes(p.kind) && p.M !== 18) o.push('M'); if (!S_GEO.includes(p.kind) && p.dir !== 'y') o.push('dir'); return o; };
{
  sim.app.new({ title: 'leftovers' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 4000, run: 0, feed: 0, v: 150 } });
  const pairs = [], twinBad = [];
  for (const p0 of SRC) for (const k of ALL) {
    if (k === p0.kind) continue;
    const x = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], name: 'S', params: p0 });
    sim.line.update(x.id, { params: { kind: k } });
    const px = params(x.id), lo = leftovers(px);
    if (!lo.length) { sim.line.remove(x.id); continue; }
    // the same sensor without the leftover: hidden fields at their defaults (M 18, dir 'y')
    // (made the same way from the source with M 18 / dir 'y', since add refuses a new value in a field the kind does not use)
    const q0 = { ...p0 }; if (lo.includes('M')) q0.M = 18; if (lo.includes('dir')) q0.dir = 'y';
    const y = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], name: 'S', params: q0 });
    sim.line.update(y.id, { params: { kind: k } });
    const py = params(y.id), diff = Object.keys(px).filter(f => px[f] !== py[f]);
    if (J(diff.sort()) !== J([...lo].sort())) twinBad.push(`${J(p0)} → ${k}: twin differs in ${diff} (want ${lo})`);
    pairs.push([J(p0), k, x.id, y.id, lo]);
  }
  const bad = [...twinBad];
  for (const [from, k, x, y, lo] of pairs) {
    const gx = sim.line.get(x), gy = sim.line.get(y);
    if (J(gx.sensing) !== J(gy.sensing)) bad.push(`${from} → ${k} (${lo}): sensing ${J(gx.sensing)} vs ${J(gy.sensing)}`);
    if (sig(x) !== sig(y)) bad.push(`${from} → ${k} (${lo}): model differs`);
    S.tab = 'tree'; sim.app.select(x); await P.sleep(15);
    const ix = d.querySelector(`.tr[data-id="${x}"] .tic`), iy = d.querySelector(`.tr[data-id="${y}"] .tic`);
    if (!ix || !iy || ix.innerHTML !== iy.innerHTML) bad.push(`${from} → ${k}: tree icon ${!!ix} ${!!iy}`);
    S.tab = 'prop'; sim.app.select(x); await P.sleep(15);
    const fx = J([...d.querySelectorAll('#pane [data-k]')].filter(e => e.dataset.k !== 'name').map(e => e.dataset.k + '=' + e.value)), cx = [...d.querySelectorAll('#pane .calc')].map(e => e.textContent).join('|');
    sim.app.select(y); await P.sleep(15);
    const fy = J([...d.querySelectorAll('#pane [data-k]')].filter(e => e.dataset.k !== 'name').map(e => e.dataset.k + '=' + e.value)), cy = [...d.querySelectorAll('#pane .calc')].map(e => e.textContent).join('|');
    if (fx !== fy) bad.push(`${from} → ${k}: Properties fields ${fx.slice(0, 80)} vs ${fy.slice(0, 80)}`);
    if (cx !== cy) bad.push(`${from} → ${k}: Properties text ${cx.slice(0, 80)} vs ${cy.slice(0, 80)}`);
  }
  ok(pairs.length >= 30 && !bad.length, `hidden leftovers (${pairs.length} sensors made from ind M8 Down / ind M12 Along / cap M12 Down / ultra M30 Down, each with M or dir the kind does not use): sensing, 3D model, tree icon, Properties fields and text equal a fresh sensor without them · ` + bad.slice(0, 5).join(' | '));
  // detection: a steel box and a cardboard can pass all of them; every step x reads as y (run.sensor, equipment)
  sim.line.add({ type: 'product', on: c.id, pos: [-700, 0, 0], params: { L: 40, W: 40, H: 60, mat: 'steel' } });
  sim.line.add({ type: 'product', on: c.id, pos: [-1000, 30, 0], params: { shape: 'cyl', L: 50, H: 80, mat: 'card' } });
  sim.line.update(c.id, { params: { run: 1 } });
  const db = []; let any = 0;
  for (let i = 0; i < 120; i++) {
    sim.run.step(1);
    const eq = new Map(sim.run.equipment().sensors.map(s => [s.id, s]));
    for (const [from, k, x, y] of pairs) {
      const a = sim.run.sensor(x), b = sim.run.sensor(y);
      if (a.detected) any++;
      const strip = o => J({ ...o, id: 0, name: 0, product: o.product });
      if (strip(a) !== strip(b) || strip(eq.get(x)) !== strip(eq.get(y))) { if (db.length < 5) db.push(`${from} → ${k} @${i}: ${J(a)} vs ${J(b)}`); }
    }
  }
  ok(!db.length && any > 0, `hidden leftovers never change detection: 12 s with a steel box and a cardboard can passing, every sensor reads as its twin without them at each 0.1 s step (run.sensor, equipment; ${any} detecting readings) · ` + db.join(' | '));
  // the live line of the first few during the run
  const lb = [];
  for (const [from, k, x, y] of pairs.slice(0, 12)) {
    S.tab = 'prop'; sim.app.select(x); await P.sleep(15); const lx = (d.getElementById('live') || {}).textContent.replace(/^World position:[^·]*·[^·]*·[^·]*· ?/, '');
    sim.app.select(y); await P.sleep(15); const ly = (d.getElementById('live') || {}).textContent.replace(/^World position:[^·]*·[^·]*·[^·]*· ?/, '');
    if (lx !== ly) lb.push(`${from} → ${k}: ${lx} vs ${ly}`);
  }
  ok(!lb.length, 'hidden leftovers: the Properties live line in a run equals the twin\'s · ' + lb.join(' | '));
  sim.run.reset();
  // save / open: nothing repaired, every parameter (leftovers included) as saved
  const ids = pairs.flatMap(p => [p[2], p[3]]), snap = J(ids.map(params));
  const r = await sim.app.loadDocument(JSON.parse(J(sim.app.getDocument())));
  ok(!r.defaulted.length && J(ids.map(params)) === snap, `a document with ${ids.length} sensors, ${pairs.length} with hidden leftovers, opens with defaulted [] and every parameter as saved · ` + J(r.defaulted.slice(0, 4)));
  // get → update round trip of each: accepted, nothing changes, no Undo step taken by a no-op
  const rb = [];
  for (const [from, k, x] of pairs) { const g = params(x), e = await E(() => sim.line.update(x, { params: g })); if (e !== 'none' || J(params(x)) !== J(g)) rb.push(`${from} → ${k}: ${e.slice(0, 80)}`); }
  ok(!rb.length, 'get → update of the params of each sensor with leftovers (kind and hidden values included) is accepted and changes nothing · ' + rb.slice(0, 4).join(' | '));
}

// ================================================================ hand-made file with hidden values / stray options
{
  const it = (id, p, x) => ({ id, type: 'sensor', name: id, pos: [x, 0, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p });
  const doc = { app: 'vsim3d', v: 2, title: 'hand', mates: [], logic: [], items: [
    { id: 'c', type: 'conveyor', name: 'Conv', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 3000, W: 300, v: 150, feed: 0, run: 0 } },
    it('a', { kind: 'retro', M: 8, dir: 'x' }, -1200), it('b', { kind: 'encoder', dir: 'z', M: 12 }, -1000), it('c2', { kind: 'cylsw', dir: 'z', M: 8 }, -800),
    it('d', { kind: 'limit', M: 8 }, -600), it('e', { kind: 'laser', M: 12, dir: 'z', h: 300 }, -400), it('f', { kind: 'curtain', M: 8 }, -200),
    // stray options in fields the kind uses: repaired
    it('g', { kind: 'cap', M: 8 }, 0), it('h', { kind: 'limit', dir: 'z' }, 200), it('i', { kind: 'ultra', M: 12 }, 400), it('j', { kind: 'retro', dir: 'z' }, 600)] };
  const r = await sim.app.loadDocument(doc);
  const g = id => params(id), names = r.defaulted.map(x => typeof x === 'string' ? x : J(x)).join(' ; ');
  const kept = g('a').M === 8 && g('a').dir === 'x' && g('b').dir === 'z' && g('b').M === 12 && g('c2').dir === 'z' && g('c2').M === 8 && g('d').M === 8 && g('e').M === 12 && g('e').dir === 'z' && g('f').M === 8;
  const fixed = g('g').M === 12 && g('h').dir === 'y' && g('i').M === 18 && g('j').dir === 'y';
  const named = ['g', 'h', 'i', 'j'].every(id => names.includes(id) || names.includes(`${id}`)) || r.defaulted.length === 4;
  ok(kept && fixed && r.defaulted.length === 4 && named, `a hand-made file: hidden values (retro M8 Along, encoder Down M12, cylinder switch Down M8, limit M8, laser M12 Down, curtain M8) open as they are, unrepaired; stray options in fields the kind uses (cap M8, limit Down, ultra M12, retro Down) are repaired, 4 reported · kept ${kept} fixed ${fixed} · ${names.slice(0, 300)}`);
}

// ================================================================ Undo / Redo of a chain of kind changes
{
  sim.app.new({ title: 'chain' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const s = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], params: { kind: 'ind', M: 8, dir: 'z', h: 100 } });
  const chain = ['encoder', 'retro', 'cylsw', 'cap', 'ultra', 'laser', 'ind'], snaps = [J(params(s.id))];
  for (const k of chain) { sim.line.update(s.id, { params: { kind: k } }); snaps.push(J(params(s.id))); }
  const want = [['encoder', 8, 'z'], ['retro', 8, 'y'], ['cylsw', 8, 'y'], ['cap', 12, 'y'], ['ultra', 18, 'y'], ['laser', 18, 'y'], ['ind', 18, 'y']];
  const got = snaps.slice(1).map(x => { const p = JSON.parse(x); return [p.kind, p.M, p.dir]; });
  ok(J(got) === J(want), 'a chain ind M8 Down → encoder → retro → cylinder switch → cap → ultra → laser → ind through sim.line.update: M8 kept while hidden, Down lost at retro, M8 → M12 at cap → M18 at ultra · ' + J(got));
  const ub = [];
  for (let i = chain.length; i > 0; i--) { sim.app.undo(); if (J(params(s.id)) !== snaps[i - 1]) ub.push(`undo to ${i - 1}: ${J(params(s.id))}`); }
  for (let i = 1; i <= chain.length; i++) { sim.app.redo(); if (J(params(s.id)) !== snaps[i]) ub.push(`redo to ${i}: ${J(params(s.id))}`); }
  ok(!ub.length, 'Undo walks the chain back one kind change at a time to the exact params (hidden values included), Redo forward again · ' + ub.slice(0, 3).join(' | '));
  // the same in Properties
  S.tab = 'prop'; sim.app.select(s.id); await P.sleep(20);
  sim.line.update(s.id, { params: { kind: 'ind', M: 8, dir: 'z' } });
  sim.app.select(s.id); await P.sleep(20);
  const ps = [J(params(s.id))];
  for (const k of ['encoder', 'laser', 'retro', 'ind']) { await choose(k); ps.push(J(params(s.id))); }
  const pg = ps.map(x => { const p = JSON.parse(x); return [p.kind, p.M, p.dir]; });
  const pb = [];
  for (let i = 4; i > 0; i--) { sim.app.undo(); if (J(params(s.id)) !== ps[i - 1]) pb.push(`undo ${i - 1}`); }
  for (let i = 1; i <= 4; i++) { sim.app.redo(); if (J(params(s.id)) !== ps[i]) pb.push(`redo ${i}`); }
  ok(J(pg) === J([['ind', 8, 'z'], ['encoder', 8, 'z'], ['laser', 8, 'z'], ['retro', 8, 'y'], ['ind', 8, 'y']]) && !pb.length, 'Properties: ind M8 Down → encoder → laser (Down again, M8 hidden) → retro → ind (M8 back, Across); Undo / Redo exact · ' + J(pg) + ' ' + pb.join(','));
}

// ================================================================ R8-9: a patch matrix
{
  sim.app.new({ title: 'matrix' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  // [made with, then kind]: an encoder looking down with M12 and a retro with M8 hidden come from a kind change
  const mk = [[{ kind: 'diffuse', dir: 'z', h: 200 }], [{ kind: 'diffuse', dir: 'y' }], [{ kind: 'ind', M: 8, dir: 'x' }], [{ kind: 'ind', M: 30, dir: 'z', h: 100 }],
    [{ kind: 'ind', M: 12, dir: 'z', h: 100 }, 'encoder'], [{ kind: 'ind', M: 8 }, 'retro'], [{ kind: 'cap', M: 12, dir: 'y' }]];
  const bad = [], same = new Map();
  let n = 0;
  const sens = mk.map(([p0, k]) => { const s = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], params: p0 }); if (k) sim.line.update(s.id, { params: { kind: k } }); return s; });
  const olds = sens.map(s => params(s.id));
  ok(olds[4].kind === 'encoder' && olds[4].dir === 'z' && olds[4].M === 12 && olds[5].kind === 'retro' && olds[5].M === 8, 'matrix sensors: an encoder with hidden Down / M12, a retro with hidden M8');
  for (const k of ALL) for (const dir of ['y', 'x', 'z']) for (const M of [8, 12, 18, 30]) {
    const patch = { kind: k, dir, M };
    for (let i = 0; i < olds.length; i++) {
      const id = sens[i].id, before = J(params(id)), o = JSON.parse(before);
      const e = await E(() => sim.line.update(id, { params: patch })); n++;
      const usesD = S_GEO.includes(k), usesM = S_M.includes(k);
      const want = (usesD && dir === 'z' && !S_DOWN.includes(k)) || (usesM && !okM(k, M)) || (!usesD && dir !== o.dir) || (!usesM && M !== o.M);
      const got = e !== 'none';
      if (got !== want) bad.push(`${J(o).slice(0, 50)} + ${J(patch)}: ${got ? e.slice(0, 90) : 'accepted'} (want ${want ? 'BAD_ARG' : 'accepted'})`);
      if (got && !/^BAD_ARG/.test(e)) bad.push(`${J(patch)}: ${e.slice(0, 60)}`);
      if (got && J(params(id)) !== before) bad.push(`${J(patch)} refused but changed params`);
      if (!got) {
        const a = params(id);
        if (a.kind !== k || a.dir !== dir || a.M !== M) bad.push(`${J(o).slice(0, 50)} + ${J(patch)} accepted as kind ${a.kind} dir ${a.dir} M ${a.M} (a given value dropped)`);
        // (a patch that changes nothing takes no Undo step)
        if (J(a) !== before) { sim.app.undo(); if (J(params(id)) !== before) bad.push(`${J(patch)}: Undo gives ${J(params(id))}`); }
      }
      // independence: in the fields the new kind uses, the verdict does not depend on the old value
      if (usesD && usesM) { const key = J(patch); if (same.has(key) && same.get(key) !== got) bad.push(`${key}: answers differ between sensors`); same.set(key, got); }
    }
  }
  ok(!bad.length, `R8-9 patch matrix: ${n} patches { kind, dir, M } (14 kinds × 3 directions × 4 barrels) on 7 sensors with different old values: BAD_ARG exactly when an option is not for the new kind in a field it uses (whatever the old value) or a field it does not use gets a new value; accepted ones keep every given value, refused ones change nothing, Undo restores · ` + bad.slice(0, 6).join(' | '));
  // without kind in the patch the old rule stands: { dir: 'z' } on a retro is BAD_ARG, { M: 8 } on a cap is BAD_ARG,
  // { M: 8 } on a retro whose hidden M is 8 changes nothing, { M: 30 } on it is BAD_ARG (field not used)
  const rt = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], params: { kind: 'ind', M: 8 } }); sim.line.update(rt.id, { params: { kind: 'retro' } });
  const cp = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], params: { kind: 'cap', M: 12 } });
  const r = [await E(() => sim.line.update(rt.id, { params: { dir: 'z' } })), await E(() => sim.line.update(cp.id, { params: { M: 8 } })), await E(() => sim.line.update(rt.id, { params: { M: 8 } })), await E(() => sim.line.update(rt.id, { params: { M: 30 } }))];
  ok(/^BAD_ARG/.test(r[0]) && /^BAD_ARG/.test(r[1]) && r[2] === 'none' && /^BAD_ARG/.test(r[3]) && params(rt.id).M === 8, 'without kind in the patch: retro { dir: z } and cap { M: 8 } BAD_ARG; retro with hidden M8 { M: 8 } accepted unchanged, { M: 30 } BAD_ARG (Barrel size is not a retro field) · ' + r.map(x => x.slice(0, 20)).join(' / '));
  // the error text names the kinds the option is for
  const t = await E(() => sim.line.update(sens[1].id, { params: { kind: 'retro', dir: 'z' } }));
  ok(/'diffuse'/.test(t) && /'laser'/.test(t) && /kind 'retro'/.test(t), 'the BAD_ARG of { kind: retro, dir: z } names the kinds Down is for and the new kind · ' + t.slice(0, 160));
}

// ================================================================ docs
{
  const md = (await import('fs')).readFileSync('docs/API.md', 'utf8');
  ok(/keeps its value/.test(md) && /judged against the new kind/.test(md) && /hides whatever is farther/.test(md), 'docs/API.md: update says a field the new kind does not use keeps its value and the patch options are judged against the new kind; run.sensor says a blind target hides whatever is farther');
}

P.end();
