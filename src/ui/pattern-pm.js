// Linear Component Pattern, Circular Component Pattern and Mirror Components, as SolidWorks'
// PropertyManagers: pick the components to copy and a direction (an edge, an axis or a face's normal), an
// axis or a mirror plane in the viewport, set the spacing and the count, click OK. The copies are new
// components of the same parts; with "Keep with the seed" each one is held to its seed by a Lock mate, so
// the pattern moves when the seed moves (SolidWorks drives pattern instances from their seed).
// Mirror Components places a copy on the other side of the plane: the exact mirror image of a symmetric
// part (the same part, turned), or with Create opposite-hand version a mirrored part made by the kernel.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { invalidate } from '../core/redraw.js';
import { esc, numStr } from '../core/util.js';
import { changed, lockMsg, pushUndo } from '../document/lifecycle.js';
import { item, locked } from '../document/query.js';
import { uid } from '../equipment/catalog.js';
import { featWorld } from '../mates/features.js';
import { bodiesOf } from '../cad/registry.js';
import { cad } from '../cad/client.js';
import { addSrc, getSrc, loadSrc, saveSrcs } from '../document/cad-src.js';
import { lockRel } from '../mates/solver.js';
import { world } from '../viewport/scene.js';
import { toast } from './dialogs.js';
import { featName } from './mate-manager.js';
import { repane, sec } from './properties.js';
import { ui } from './ribbon.js';

const V = THREE.Vector3, D2R = Math.PI / 180;
export const PAT_MODES = [['linear', 'Linear Pattern'], ['circular', 'Circular Pattern'], ['mirror', 'Mirror Components']];
export function openPattern(mode = 'linear') {
  if (locked()) return lockMsg();
  if (S.mode !== 'design' || !S.design || S.design.env !== 'asm') return toast('Component patterns are in the Assembly environment');
  if (S.mate) return toast('A mate is being created. Click OK or Cancel first.');
  S.mc = null; S.idf = null;
  S.pat = { mode, seeds: S.sel && item(S.sel) && item(S.sel).type === 'cad' ? [S.sel] : [], ent: null, want: S.sel ? 'ent' : 'seed', n: mode === 'circular' ? 4 : 3, gap: 100, ang: 90, eq: 1, flip: 0, keep: 1, opp: 0 };
  S.tab = 'prop'; ui(); repane(); invalidate();
  toast(mode === 'mirror' ? 'Mirror Components: click a planar face for the mirror plane' : mode === 'circular' ? 'Circular Component Pattern: click an axis, a circular edge or a cylindrical face to pattern about' : 'Linear Component Pattern: click an edge, an axis or a face for the direction');
}
export function closePattern() { if (!S.pat) return; S.pat = null; repane(); invalidate(); }
// Picks in the viewport while it is open: the components to copy, or the direction / axis / plane.
export const patWants = () => !!S.pat && S.mode === 'design';
export function patPick(f) {
  const P = S.pat; if (!P || !f) return false;
  if (P.want === 'ent') {
    const W = featWorld(world, f); if (!W) return false;
    if (P.mode === 'mirror' && W.k !== 'plane') { toast('Select a planar face for the mirror plane'); return true; }
    if (P.mode === 'circular' && W.k !== 'axis') { toast('Select an axis, a circular edge or a cylindrical face to pattern about'); return true; }
    P.ent = f; P.want = 'seed'; repane(); return true;
  }
  const it = item(f.id); if (!it || it.type !== 'cad') return false;
  P.seeds = P.seeds.includes(it.id) ? P.seeds.filter(x => x !== it.id) : [...P.seeds, it.id];
  repane(); return true;
}
const unique = (base, names) => { let n = 2, s = `${base} ${n}`; while (names.has(s)) s = `${base} ${++n}`; names.add(s); return s; };
function poseFrom(M) {
  const p = new V(), q = new THREE.Quaternion(); M.decompose(p, q, new V());
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'), r = (x, k) => { const v = Math.round(x * k) / k; return Math.abs(v) < 1e-9 ? 0 : v; };
  return { pos: [p.x, p.y, p.z].map(x => r(x, 1e4)), rot: [e.x, e.y, e.z].map(a => r(a / D2R, 1e6)) };
}
// Mirror Components. The mirror image of a body is the plane's reflection H of it: H · M (M its placement)
// turns it inside out, so a same-hand copy is placed at H · M · F, F a flip of one of the body's own axes
// about the centre of its box. When the body is symmetric about that centre plane (F changes nothing) the
// copy is exactly its mirror image, wherever the part's origin is, as SolidWorks makes it of a symmetric
// part. The axis flipped is one the body is symmetric along, one that lies flat (the copy keeps standing as
// the seed stands) and then the one most square to the plane. A body symmetric along no axis needs an
// opposite-hand part for its mirror image: its body mirrored about that same centre plane (F), placed at
// the same H · M · F.
const reflect = n => new THREE.Matrix4().set(1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, 0, -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, 0, -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, 0, 0, 0, 0, 1);
// Is a body's face table unchanged by a flip of its axis j about c (every face lands on a face of the same
// kind, area and place)? Exact B-rep faces, so it does not depend on how the mesh is cut.
export function symAlong(body, j, c) {
  const F = body && body.mesh && body.mesh.faces; if (!F || !F.length) return false;
  const bb = body.bbox, diag = bb ? Math.hypot(bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2] - bb[0][2]) : 100, tol = Math.max(1e-4, diag * 1e-5);
  const near = (a, b, t = tol) => Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t && Math.abs(a[2] - b[2]) <= t;
  const fl = (p, pt) => p.map((x, i) => i === j ? (pt ? 2 * c[j] - x : -x) : x);
  return F.every(f => {
    const p = fl(f.p, 1), n = f.n && fl(f.n, 0);
    return F.some(g => g.k === f.k && Math.abs((g.a || 0) - (f.a || 0)) <= Math.max(1e-6, (f.a || 0) * 1e-5) && near(g.p, p) &&
      (f.k === 'plane' ? near(g.n, n, 1e-5) : f.k === 'axis' ? Math.abs((g.r || 0) - (f.r || 0)) <= tol && Math.abs(Math.abs(g.n[0] * n[0] + g.n[1] * n[1] + g.n[2] * n[2]) - 1) <= 1e-5 : true));
  });
}
// Where the mirrored copy of component it (world placement M) goes about plane W: { C (its placement), j (the
// body axis flipped), c (centre of the body box), sym (the body is symmetric along j: C shows its exact mirror) }.
export function mirrorOf(W, M, it) {
  const n = W.n.clone().normalize(), pt = W.p, H = new THREE.Matrix4().makeTranslation(pt.x, pt.y, pt.z).multiply(reflect(n)).multiply(new THREE.Matrix4().makeTranslation(-pt.x, -pt.y, -pt.z));
  const body = it && (bodiesOf(it.src) || [])[it.body || 0], bb = body && body.bbox;
  const c = bb ? [0, 1, 2].map(i => (bb[0][i] + bb[1][i]) / 2) : [0, 0, 0];
  const R = new THREE.Matrix4().extractRotation(M), col = j => new V().setFromMatrixColumn(R, j);
  const sym = [0, 1, 2].map(j => !!body && symAlong(body, j, c));
  const up = j => Math.abs(col(j).z), sq = j => Math.abs(col(j).dot(n));
  const order = [0, 1, 2].sort((a, b) => (sym[b] - sym[a]) || (sym[a] ? (up(a) > 0.7) - (up(b) > 0.7) : 0) || (sq(b) - sq(a)));
  const j = order[0];
  const F = new THREE.Matrix4().makeTranslation(...c).multiply(new THREE.Matrix4().makeScale(j === 0 ? -1 : 1, j === 1 ? -1 : 1, j === 2 ? -1 : 1)).multiply(new THREE.Matrix4().makeTranslation(...c.map(x => -x)));
  return { C: H.multiply(M).multiply(F), j, c, sym: sym[j] };
}
// The world placements of the copies of one seed s (placement M): a list of Matrix4.
function copiesOf(P, M, s) {
  const W = featWorld(world, P.ent), out = [];
  if (P.mode === 'linear') {
    const d = W.n.clone().normalize().multiplyScalar(P.flip ? -1 : 1);
    for (let k = 1; k < P.n; k++) out.push(new THREE.Matrix4().makeTranslation(d.x * P.gap * k, d.y * P.gap * k, d.z * P.gap * k).multiply(M));
  } else if (P.mode === 'circular') {
    const a = (P.eq ? 360 / P.n : P.ang) * D2R * (P.flip ? -1 : 1), n = W.n.clone().normalize(), c = W.p;
    for (let k = 1; k < P.n; k++) out.push(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(n, a * k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).multiply(M));
  } else out.push(mirrorOf(W, M, s).C);
  return out;
}
// OK: makes the copies. Returns the new components; with Create opposite-hand version, a Promise of them
// (the mirrored parts are made by the CAD kernel first).
export function patOK() {
  const P = S.pat; if (!P || P.busy) return [];
  if (!P.ent) { toast(P.mode === 'mirror' ? 'Select a mirror plane first' : P.mode === 'circular' ? 'Select an axis first' : 'Select a direction first'); return []; }
  const seeds = P.seeds.map(item).filter(Boolean);
  if (!seeds.length) { toast('Select the components to copy'); return []; }
  if (P.mode !== 'mirror' && !(P.n >= 2)) { toast('The pattern needs at least 2 instances'); return []; }
  if (P.mode === 'mirror' && P.opp) return oppHand(P, seeds);
  return makeCopies(P, seeds, new Map());
}
// The opposite-hand parts of the seeds that are not symmetric: each body mirrored by the kernel, kept as a
// part source of its own (a one-solid STEP), then the copies are made with them.
async function oppHand(P, seeds) {
  world.root.updateMatrixWorld(true);
  const W = featWorld(world, P.ent), alt = new Map();
  if (!W) return [];
  P.busy = 1; repane();
  try {
    for (const s of seeds) {
      const r = mirrorOf(W, world.rt.get(s.id).g.matrixWorld.clone(), s), src = getSrc(s.src);
      if (r.sym || !src) continue;
      const n = [0, 0, 0]; n[r.j] = 1;
      const res = await cad('mirrorBody', { src, body: s.body || 0, p: r.c, n });
      const nm = `${String(src.name || s.name).replace(/ \(opposite hand\)$/, '')} (opposite hand)`;
      const key = addSrc({ kind: 'step', name: nm, file: `${nm}.step`, text: res.text });
      await loadSrc(key);
      alt.set(s.id, { src: key, body: 0 });
    }
  } catch (e) { if (S.pat === P) { P.busy = 0; repane(); } toast('Could not make the opposite-hand part: ' + (e && e.message || e)); return []; }
  if (S.pat !== P) return []; // cancelled meanwhile
  P.busy = 0; saveSrcs();
  return makeCopies(P, seeds.filter(s => item(s.id)), alt);
}
function makeCopies(P, seeds, alt) {
  world.root.updateMatrixWorld(true);
  const names = new Set(S.doc.items.map(i => i.name)), made = [];
  let asym = 0;
  pushUndo();
  for (const s of seeds) {
    const M = world.rt.get(s.id).g.matrixWorld.clone();
    if (P.mode === 'mirror' && !alt.has(s.id) && !mirrorOf(featWorld(world, P.ent), M, s).sym) asym++;
    for (const C of copiesOf(P, M, s)) {
      const c = JSON.parse(JSON.stringify(s)); c.id = uid(); delete c.fixed; delete c.sub; delete c.sup; c.parent = null;
      c.name = unique(s.name.replace(/ \d+$/, ''), names);
      if (alt.has(s.id)) Object.assign(c, alt.get(s.id));
      Object.assign(c, poseFrom(C)); c.seed = s.id;
      made.push(c);
    }
  }
  S.doc.items.push(...made); changed();
  if (P.keep) {
    const O = id => ({ id, mi: 0, k: 'plane', p: [0, 0, 0], n: [0, 0, 1] });
    for (const c of made) { const m = { id: 'm' + uid().slice(1), t: 'lock', s: 1, a: O(c.id), b: O(c.seed) }; const rel = lockRel(world, m); if (rel) { m.rel = rel; S.doc.mates.push(m); } }
  }
  for (const c of made) delete c.seed;
  changed(false);
  const what = P.mode === 'mirror' ? 'Mirrored' : P.mode === 'circular' ? 'Circular pattern:' : 'Linear pattern:';
  toast(`${what} ${made.length} new component${made.length === 1 ? '' : 's'}${alt.size ? ` (${alt.size} opposite-hand part${alt.size > 1 ? 's' : ''})` : ''}${P.keep ? ', each held to its seed by a Lock mate' : ''}${asym ? `. ${asym} of them ${asym > 1 ? 'are' : 'is'} not symmetric: the copy is the same part turned, not its mirror image. Check Create opposite-hand version for that.` : ''}`);
  S.pat = null; repane();
  return made;
}
const num = (k, v, u, lab) => `<div class="r"><label>${esc(lab)}</label><div class="u"><input type="text" inputmode="decimal" data-pv="${k}" value="${esc(numStr(v))}"><span>${esc(u)}</span></div></div>`;
export function patHTML() {
  const P = S.pat, mir = P.mode === 'mirror', cir = P.mode === 'circular';
  const entLab = mir ? 'Mirror plane: click a planar face' : cir ? 'Axis: click an axis, a circular edge or a cylindrical face' : 'Direction: click an edge, an axis or a face';
  const box = (k, txt, filled) => `<div class="fsel ${k === 'ent' ? 'b' : 'a'}${filled ? '' : ' ph'}${P.want === k ? ' act' : ''}" data-pw="${k}"><i></i><span>${txt}</span></div>`;
  const seeds = P.seeds.length ? P.seeds.map(id => esc(item(id)?.name || '?')).join(', ') : 'Components to copy: click them in the viewport';
  const f = mir ? '' : cir ? `${num('n', P.n, '', 'Instances')}<label class="ck"><input type="checkbox" data-pc="eq"${P.eq ? ' checked' : ''}> Equal spacing (360°)</label>${P.eq ? '' : num('ang', P.ang, '°', 'Angle')}` : `${num('gap', P.gap, 'mm', 'Spacing')}${num('n', P.n, '', 'Instances')}`;
  return `<div class="hd"><h2>${mir ? 'Mirror Components' : cir ? 'Circular Component Pattern' : 'Linear Component Pattern'}</h2><div>Copies of components placed ${mir ? 'on the other side of a plane' : cir ? 'round an axis' : 'along a direction'}</div></div>
  <div class="mok"><button class="btn pri" id="patOK">✓ OK</button><button class="btn" id="patCancel">✕ Cancel</button></div>
  <div class="mtab" role="tablist">${PAT_MODES.map(([k, l]) => `<button data-pm="${k}" class="${P.mode === k ? 'on' : ''}" role="tab">${esc(l)}</button>`).join('')}</div>
  ${sec(mir ? 'Mirror Plane' : cir ? 'Axis' : 'Direction', box('ent', P.ent ? esc(featName(P.ent)) : entLab, !!P.ent) + (mir ? '' : `<label class="ck"><input type="checkbox" data-pc="flip"${P.flip ? ' checked' : ''}> Reverse direction</label>`) + f)}
  ${sec('Components to Pattern', box('seed', seeds, P.seeds.length))}
  ${sec('Options', `<label class="ck"><input type="checkbox" data-pc="keep"${P.keep ? ' checked' : ''}> Keep with the seed (a Lock mate holds each copy to it)</label>${mir ? `<label class="ck"><input type="checkbox" data-pc="opp"${P.opp ? ' checked' : ''}> Create opposite-hand version (a mirrored part for a component that is not symmetric)</label>` : ''}${P.busy ? '<div class="mst">Making the opposite-hand parts…</div>' : ''}`)}`;
}
export function init() {
  const pane = document.getElementById('pane');
  pane.addEventListener('click', e => {
    const P = S.pat; if (!P) return;
    const t = e.target.closest('#patOK,#patCancel,[data-pm],[data-pw]'); if (!t) return;
    e.stopPropagation();
    if (t.id === 'patOK') return patOK();
    if (t.id === 'patCancel') return closePattern();
    if (t.dataset.pm) { if (t.dataset.pm !== P.mode) { P.mode = t.dataset.pm; P.ent = null; P.want = 'ent'; if (P.mode === 'circular' && P.n < 2) P.n = 4; } return repane(); }
    if (t.dataset.pw) { P.want = t.dataset.pw; return repane(); }
  });
  pane.addEventListener('change', e => { const el = e.target, P = S.pat; if (!P || !el.dataset) return; if (el.dataset.pc) { P[el.dataset.pc] = el.checked ? 1 : 0; repane(); } });
  pane.addEventListener('input', e => {
    const el = e.target, P = S.pat; if (!P || !el.dataset || !el.dataset.pv) return;
    const x = parseFloat(String(el.value).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(x)) return;
    P[el.dataset.pv] = el.dataset.pv === 'n' ? Math.max(1, Math.min(200, Math.round(x))) : x;
  });
  pane.addEventListener('keydown', e => { const el = e.target; if (S.pat && el.dataset && el.dataset.pv && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); patOK(); } }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.pat && !(e.target && e.target.dataset && e.target.dataset.pv)) closePattern(); });
}
