// Add Relations, checked against SolidWorks: for every kind of selection (points, the origin, lines, a
// center line, circles, arcs, and mixes of 1 to 4 items), the list offered must be the one SolidWorks
// offers, and every relation on it must really apply: the solver takes it, the sketch does not become
// over defined, and the geometry ends up as the relation says. Then repeats, conflicts and a fully
// defined sketch.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as K from '../src/cad/sketch.js';
import { gcsInit, solve } from '../src/cad/gcs.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await gcsInit(fs.readFileSync(path.join(root, 'node_modules/@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm')));

// free geometry, placed so that no relation holds by chance
function base() {
  const sk = K.newSketch();
  K.addLine(sk, [10, 5], [40, 12]);            // L1
  K.addLine(sk, [15, 30], [33, 47]);           // L2
  K.addLine(sk, [-20, -10], [-6, 25]);         // L3
  K.addLine(sk, [2, -40], [5, 60], 1);         // L4 center line (construction)
  K.addCircle(sk, [60, 20], 8);                // C5
  K.addCircle(sk, [-45, 35], 6);               // C6
  K.addArc(sk, [20, -30], 10, 0.3, 2.0);       // A7
  K.addArc(sk, [-30, -32], 7, 1.0, 3.5);       // A8
  K.addPoint(sk, [50, 52]);                    // P9
  K.addPoint(sk, [-12, 61]);                   // P10
  return sk;
}
const NAME = { 'P9.p': 'point', 'P10.p': 'point', 'C5.c': 'circle center', 'A7.s': 'arc end', 'L3.a': 'line end', O: 'origin',
  L1: 'line', L2: 'line', L3: 'line', L4: 'center line', C5: 'circle', C6: 'circle', A7: 'arc', A8: 'arc' };
const POOL = ['P9.p', 'P10.p', 'C5.c', 'A7.s', 'O', 'L1', 'L2', 'L4', 'C6', 'A8'];

// What SolidWorks' Add Relations offers for a selection (relations only; dimensions are a separate list).
function expected(sk, r) {
  const k = r.map(x => K.kind(sk, x)), n = r.length, c = t => k.filter(x => x === t).length;
  const curves = c('circle') + c('arc'), pts = c('pt'), lines = c('line'), out = [];
  const real = r.some(x => !K.isRef(x));
  if (n === 1) { if (lines) out.push('horizontal', 'vertical'); }
  else if (pts === n) { out.push('horizontal', 'vertical'); if (n === 2) out.push('coincident'); if (n === 3) out.push('symmetric'); }
  else if (lines === n) {
    out.push('horizontal', 'vertical', 'collinear', 'parallel', 'equal'); if (n === 2) out.push('perpendicular');
    if (n === 3 && r.filter(x => K.ent(sk, x).cons).length === 1) out.push('symmetric');
  } else if (curves === n) { out.push('concentric', 'coradial', 'equal'); if (n === 2) out.push('tangent'); }
  else if (n === 2 && pts === 1 && lines === 1) out.push('coincident', 'midpoint');
  else if (n === 2 && pts === 1 && curves === 1) out.push('coincident', 'concentric');
  else if (n === 2 && lines === 1 && curves === 1) out.push('tangent');
  else if (n === 3 && lines === 1 && (pts === 2 || c('circle') === 2)) out.push('symmetric');
  if (real) out.push('fix');
  return out.sort();
}

// Does the solved geometry satisfy relation t on refs r?
const E = 1e-5;
function holds(sk, t, r, before) {
  const P = x => K.pt(sk, x), e = x => K.ent(sk, x), kd = x => K.kind(sk, x);
  const dir = x => { const l = e(x); return K.sub(l.b, l.a); };
  const ctr = x => kd(x) === 'pt' ? P(x) : e(x).c;
  const onLine = (p, x) => { const l = e(x), u = K.sub(l.b, l.a); return Math.abs(K.cross(u, K.sub(p, l.a))) / K.len(u) < E; };
  const pairs = f => r.slice(1).every(x => f(r[0], x));
  switch (t) {
    case 'horizontal': case 'vertical': {
      const i = t === 'horizontal' ? 1 : 0;
      if (r.every(x => kd(x) === 'line')) return r.every(x => Math.abs(e(x).a[i] - e(x).b[i]) < E);
      return pairs((a, b) => Math.abs(P(a)[i] - P(b)[i]) < E);
    }
    case 'coincident': {
      const [p, q] = kd(r[0]) === 'pt' ? r : [r[1], r[0]];
      if (kd(q) === 'pt') return K.dist(P(p), P(q)) < E;
      if (kd(q) === 'line') return onLine(P(p), q);
      return Math.abs(K.dist(P(p), e(q).c) - e(q).r) < E;
    }
    case 'midpoint': { const [p, l] = kd(r[0]) === 'pt' ? r : [r[1], r[0]]; return K.dist(P(p), K.mul(K.add(e(l).a, e(l).b), 0.5)) < E; }
    case 'parallel': return pairs((a, b) => Math.abs(K.cross(dir(a), dir(b))) / K.len(dir(a)) / K.len(dir(b)) < E);
    case 'perpendicular': return Math.abs(K.dot(dir(r[0]), dir(r[1]))) / K.len(dir(r[0])) / K.len(dir(r[1])) < E;
    case 'collinear': return pairs((a, b) => onLine(e(b).a, a) && onLine(e(b).b, a));
    case 'equal': return pairs((a, b) => kd(a) === 'line' ? Math.abs(K.len(dir(a)) - K.len(dir(b))) < E : Math.abs(e(a).r - e(b).r) < E);
    case 'concentric': return pairs((a, b) => K.dist(ctr(a), ctr(b)) < E);
    case 'coradial': return pairs((a, b) => K.dist(ctr(a), ctr(b)) < E && Math.abs(e(a).r - e(b).r) < E);
    case 'tangent': {
      const [a, b] = kd(r[0]) === 'line' ? r : kd(r[1]) === 'line' ? [r[1], r[0]] : r;
      if (kd(a) === 'line') { const l = e(a), u = dir(a); return Math.abs(Math.abs(K.cross(u, K.sub(e(b).c, l.a))) / K.len(u) - e(b).r) < E; }
      const d = K.dist(e(a).c, e(b).c); return Math.abs(d - e(a).r - e(b).r) < E || Math.abs(d - Math.abs(e(a).r - e(b).r)) < E;
    }
    case 'symmetric': {
      // three points: one of them (the one in the middle, whatever the picking order) halves the other two,
      // which do not end up on top of each other
      if (r.every(x => kd(x) === 'pt')) return r.some((m, i) => { const o = r.filter((_, j) => j !== i); return K.dist(K.mul(K.add(P(o[0]), P(o[1])), 0.5), P(m)) < E && K.dist(P(o[0]), P(o[1])) > 1e-3; });
      const m = r.find(x => kd(x) === 'line' && (r.filter(y => kd(y) === 'line').length < 3 || e(x).cons)) || r[2];
      const o = r.filter(x => x !== m);
      if (kd(m) === 'pt') return K.dist(K.mul(K.add(P(o[0]), P(o[1])), 0.5), P(m)) < E;
      const l = e(m), u = dir(m);
      const refl = p => { const q = K.sub(p, l.a), f = K.add(l.a, K.mul(u, K.dot(q, u) / K.dot(u, u))); return K.sub(K.mul(f, 2), p); };
      const mir = (p, q) => K.dist(refl(p), q) < E;
      if (kd(o[0]) === 'pt') return mir(P(o[0]), P(o[1]));
      if (kd(o[0]) === 'circle') return mir(e(o[0]).c, e(o[1]).c) && Math.abs(e(o[0]).r - e(o[1]).r) < E;
      const [a1, b1] = [e(o[0]).a, e(o[0]).b], [a2, b2] = [e(o[1]).a, e(o[1]).b];
      return (mir(a1, a2) && mir(b1, b2)) || (mir(a1, b2) && mir(b1, a2));
    }
    case 'fix': { // nothing moved
      const a = JSON.parse(before), num = o => JSON.stringify(o).match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number);
      const x = num(a), y = num(sk.ents); return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < E);
    }
  }
  return false;
}

// every selection of 1 to 3 items from the pool (items of one entity are not picked together), and some of 4
const combos = [];
const pick = (from, k, acc) => { if (!k) { combos.push(acc); return; } for (let i = from; i < POOL.length; i++) pick(i + 1, k - 1, [...acc, POOL[i]]); };
for (const k of [1, 2, 3]) pick(0, k, []);
combos.push(['P9.p', 'P10.p', 'C5.c', 'O'], ['L1', 'L2', 'L4', 'L3'], ['C5', 'C6', 'A7', 'A8'], ['P9.p', 'L1', 'C6', 'O']);
const sel = combos.filter(c => new Set(c.map(K.owner)).size === c.length);

let listBad = [], applyBad = [], tried = 0;
for (const r of sel) {
  const sk = base(), got = K.applicable(sk, r).filter(t => !K.DIMS.has(t)).sort(), want = expected(sk, r);
  const label = r.map(x => NAME[x] || x).join(' + ');
  if (got.join() !== want.join()) listBad.push(`${label}: offers [${got}] but SolidWorks offers [${want}]`);
  for (const t of got) {
    const s2 = base(), before = JSON.stringify(s2.ents);
    const k = K.constrain(s2, t, r); tried++;
    const res = solve(s2);
    if (!k || !res.ok || res.state === 'over' || !holds(s2, t, r, before)) applyBad.push(`${t} on ${label}: ${!k ? 'nothing added' : !res.ok ? 'the solver failed' : res.state === 'over' ? 'over defined' : 'the geometry does not follow'}`);
  }
}
ok(sel.length > 150, `${sel.length} different selections checked`);
ok(!listBad.length, 'every selection offers exactly the relations SolidWorks offers' + (listBad.length ? '\n  ' + listBad.slice(0, 25).join('\n  ') + (listBad.length > 25 ? `\n  ... ${listBad.length - 25} more` : '') : ''));
ok(!applyBad.length && tried > 300, `all ${tried} offered relations apply: solved, not over defined, geometry follows` + (applyBad.length ? '\n  ' + applyBad.slice(0, 25).join('\n  ') : ''));

// the case from the screenshot: two circle centers and the origin, Horizontal
{
  const sk = base(), r = ['C5.c', 'C6.c', 'O'];
  ok(K.applicable(sk, r).includes('horizontal') && K.applicable(sk, r).includes('vertical'), 'two circle centers and the origin offer Horizontal and Vertical');
  K.constrain(sk, 'horizontal', r); const s = solve(sk);
  ok(s.ok && s.state !== 'over' && Math.abs(K.ent(sk, 'C5').c[1]) < E && Math.abs(K.ent(sk, 'C6').c[1]) < E, 'Horizontal puts both centers level with the origin');
  ok(sk.cons.filter(k => k.t === 'horizontal').every(k => k.r[0] === 'O'), 'each Horizontal is from the origin to one center');
  ok(K.constrain(sk, 'horizontal', r) === null && sk.cons.filter(k => k.t === 'horizontal').length === 2, 'asking again adds nothing: the relations are already there');
  // one of the pairs is already there: only the other is added
  const s2 = base(); K.constrain(s2, 'horizontal', ['C5.c', 'O']);
  K.constrain(s2, 'horizontal', ['C5.c', 'C6.c', 'O']);
  ok(s2.cons.filter(k => k.t === 'horizontal').length === 2 && solve(s2).state !== 'over', 'with Center–Origin already horizontal, the three together add just the missing one');
}

// a sketch point picked as an entity counts as its point
{
  const sk = base();
  ok(K.applicable(sk, ['P9', 'P10']).includes('horizontal') && K.applicable(sk, ['P9', 'L1']).includes('midpoint'), 'a sketch point picked as an item offers the point relations');
  K.constrain(sk, 'vertical', ['P9', 'P10']); solve(sk);
  ok(Math.abs(K.ent(sk, 'P9').p[0] - K.ent(sk, 'P10').p[0]) < E, 'and Vertical lines the two points up');
}

// Fix with the origin in the selection holds only the other items
{
  const sk = base(), n0 = sk.cons.length;
  K.constrain(sk, 'fix', ['P9.p', 'O']);
  ok(sk.cons.length === n0 + 1 && sk.cons[n0].r.join() === 'P9.p', 'Fix on a point and the origin fixes only the point');
  ok(!K.applicable(sk, ['O']).length && K.constrain(sk, 'fix', ['O']) === null, 'the origin alone offers nothing to add');
}

// a relation that fights the sketch is reported (the panel then takes it back)
{
  const sk = base(); K.constrain(sk, 'vertical', ['L1']); solve(sk);
  const k = K.constrain(sk, 'horizontal', ['L1']); const s = solve(sk);
  ok(k && s.state === 'over' && s.collapsed.includes('L1'), 'Horizontal on a line that is Vertical over-defines the sketch (the line would shrink to a point)');
}
// in a fully defined sketch, a relation that is already true is redundant
{
  const sk = K.newSketch(), C1 = K.addCircle(sk, [0, 0], 10), C2 = K.addCircle(sk, [50, 0], 10);
  K.constrain(sk, 'coincident', [C1.id + '.c', 'O']); K.constrain(sk, 'diameter', [C1.id], 20); K.constrain(sk, 'equal', [C1.id, C2.id]);
  K.constrain(sk, 'horizontal', [C2.id + '.c', 'O']); K.constrain(sk, 'dx', [C1.id + '.c', C2.id + '.c'], 50);
  let s = solve(sk); ok(s.state === 'full', 'two equal circles, level, 50 apart, are fully defined');
  const k = K.constrain(sk, 'horizontal', [C1.id + '.c', C2.id + '.c']); s = solve(sk);
  ok(s.state === 'over' && s.redundant.concat(s.conflict).includes(k.id), 'Horizontal between the two centers is then redundant (over defined), as in SolidWorks');
}

// The same on a drawn part: a rectangle (its corners joined, sides Horizontal and Vertical), a circle,
// an arc and a point. Each offered relation must either work, or be refused as over defining with the
// reason known; it may never seem to go in and leave the geometry as it was.
{
  const mk = () => { const sk = K.newSketch(); K.addRect(sk, [5, 5], [45, 30]); K.addCircle(sk, [70, 15], 6); K.addArc(sk, [-20, 20], 8, 0.2, 2.2); K.addPoint(sk, [20, 60]); return sk; };
  const s0 = mk(); solve(s0);
  const id = t => s0.ents.find(e => e.t === t).id, C = id('circle'), A = id('arc'), Pt = id('point');
  const pool = ['L1', 'L2', 'L1.a', 'L2.b', 'L3.b', C, C + '.c', A, A + '.e', Pt + '.p', 'O'];
  const sets = []; for (let i = 0; i < pool.length; i++) { sets.push([pool[i]]); for (let j = i + 1; j < pool.length; j++) { sets.push([pool[i], pool[j]]); for (let k = j + 1; k < pool.length; k++) sets.push([pool[i], pool[j], pool[k]]); } }
  let silent = [], works = 0, refused = 0;
  for (const r of sets) for (const t of K.applicable(s0, r).filter(t => !K.DIMS.has(t))) {
    const sk = mk(); solve(sk); const before = JSON.stringify(sk.ents), k = K.constrain(sk, t, r), s = solve(sk);
    if (!k) continue; // already there (the panel says so)
    if (s.state === 'over') { refused++; continue; }
    if (holds(sk, t, r, before)) works++; else silent.push(`${t} on ${r.join(', ')}`);
  }
  ok(!silent.length && works > 200, `on a rectangle, circle and arc: ${works} relations work, ${refused} are refused as over defining, none does nothing` + (silent.length ? '\n  ' + silent.slice(0, 20).join('\n  ') : ''));
}

// ---- Symmetric that is partly given by other relations already (the screenshot): two equal circles level
// with the origin, one 22 from it. Symmetric on the two centers and the origin must still go in (its
// left-right half is new), whatever order the three were picked in, with the origin as the middle point.
for (const order of [[0, 1, 2], [2, 0, 1], [1, 2, 0]]) {
  const sk = K.newSketch();
  const c1 = K.addCircle(sk, [25, 3], 10), c2 = K.addCircle(sk, [-20, -2], 10);
  K.constrain(sk, 'equal', [c2.id, c1.id]); K.constrain(sk, 'diameter', [c2.id], 20);
  K.constrain(sk, 'horizontal', ['O', c2.id + '.c']); K.constrain(sk, 'horizontal', ['O', c1.id + '.c']);
  K.constrain(sk, 'dx', [c2.id + '.c', 'O'], 22);
  const s0 = solve(sk);
  const three = [c2.id + '.c', c1.id + '.c', 'O'], k = K.constrain(sk, 'symmetric', order.map(i => three[i])), s = solve(sk);
  ok(s0.dof === 1 && k && k.r[2] === 'O' && s.state === 'full' && Math.abs(K.ent(sk, c1.id).c[0] - 22) < 1e-6 && Math.abs(K.ent(sk, c1.id).c[1]) < 1e-6,
    `Symmetric on two centers already level with the origin, picked in order ${order.join('')}: the origin is the middle, the sketch becomes fully defined`);
}
{ // two points already level, Symmetric about a vertical center line: the up-down half is a repeat, the rest goes in
  const sk = K.newSketch(); const L = K.addLine(sk, [0, -10], [1, 30], 1), p = K.addPoint(sk, [-15, 7]), q = K.addPoint(sk, [12, 9]);
  K.constrain(sk, 'vertical', [L.id]); K.constrain(sk, 'horizontal', [p.id + '.p', q.id + '.p']); solve(sk);
  K.constrain(sk, 'symmetric', [p.id + '.p', q.id + '.p', L.id]); const s = solve(sk);
  const a = K.ent(sk, p.id).p, b = K.ent(sk, q.id).p, x = K.ent(sk, L.id).a[0];
  ok(s.state !== 'over' && Math.abs((a[0] + b[0]) / 2 - x) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-9, 'two level points made Symmetric about a vertical center line: taken, and they mirror across it');
}
{ // a Symmetric that could only hold with its two points on top of each other is refused
  const sk = K.newSketch(); const L = K.addLine(sk, [0, 0], [40, 0]), p = K.addPoint(sk, [10, 10]);
  K.constrain(sk, 'horizontal', [L.id]); K.constrain(sk, 'fix', [L.id]); solve(sk);
  K.constrain(sk, 'symmetric', [L.id + '.b', p.id + '.p', L.id]); const s = solve(sk);
  ok(s.state === 'over', 'Symmetric of a line end and a point about that same line (the point would have to land on the end) is refused');
}
