// Linear Component Pattern, Circular Component Pattern and Mirror Components, as SolidWorks'
// PropertyManagers: pick the components to copy and a direction (an edge, an axis or a face's normal), an
// axis or a mirror plane in the viewport, set the spacing and the count, click OK. The copies are new
// components of the same parts; with "Keep with the seed" each one is held to its seed by a Lock mate, so
// the pattern moves when the seed moves (SolidWorks drives pattern instances from their seed).
// Mirror Components places a copy on the other side of the plane, turned to face the plane the way the
// seed faces it (SolidWorks' mirrored copy of a symmetric part; no opposite-hand part is made).
import * as THREE from 'three';
import { S } from '../core/state.js';
import { invalidate } from '../core/redraw.js';
import { esc, numStr } from '../core/util.js';
import { changed, lockMsg, pushUndo } from '../document/lifecycle.js';
import { item, locked } from '../document/query.js';
import { uid } from '../equipment/catalog.js';
import { featWorld } from '../mates/features.js';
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
  S.pat = { mode, seeds: S.sel && item(S.sel) && item(S.sel).type === 'cad' ? [S.sel] : [], ent: null, want: S.sel ? 'ent' : 'seed', n: mode === 'circular' ? 4 : 3, gap: 100, ang: 90, eq: 1, flip: 0, keep: 1 };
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
// The world placements of the copies of one seed (placement M): a list of Matrix4.
function copiesOf(P, M) {
  const W = featWorld(world, P.ent), out = [];
  if (P.mode === 'linear') {
    const d = W.n.clone().normalize().multiplyScalar(P.flip ? -1 : 1);
    for (let k = 1; k < P.n; k++) out.push(new THREE.Matrix4().makeTranslation(d.x * P.gap * k, d.y * P.gap * k, d.z * P.gap * k).multiply(M));
  } else if (P.mode === 'circular') {
    const a = (P.eq ? 360 / P.n : P.ang) * D2R * (P.flip ? -1 : 1), n = W.n.clone().normalize(), c = W.p;
    for (let k = 1; k < P.n; k++) out.push(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(n, a * k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).multiply(M));
  } else {
    // reflect about the plane, then flip the part's own axis most square to the plane, so it stays a proper turn
    const n = W.n.clone().normalize(), c = W.p, Hm = new THREE.Matrix4().set(1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, 0, -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, 0, -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, 0, 0, 0, 0, 1);
    const R = new THREE.Matrix4().extractRotation(M), ax = [0, 1, 2].map(j => Math.abs(new V().setFromMatrixColumn(R, j).dot(n))), j = ax.indexOf(Math.max(...ax));
    const F = new THREE.Matrix4().makeScale(j === 0 ? -1 : 1, j === 1 ? -1 : 1, j === 2 ? -1 : 1);
    const T = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(Hm).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    out.push(T.multiply(M).multiply(F));
  }
  return out;
}
// OK: makes the copies. Returns the new components.
export function patOK() {
  const P = S.pat; if (!P) return [];
  if (!P.ent) { toast(P.mode === 'mirror' ? 'Select a mirror plane first' : P.mode === 'circular' ? 'Select an axis first' : 'Select a direction first'); return []; }
  const seeds = P.seeds.map(item).filter(Boolean);
  if (!seeds.length) { toast('Select the components to copy'); return []; }
  if (P.mode !== 'mirror' && !(P.n >= 2)) { toast('The pattern needs at least 2 instances'); return []; }
  world.root.updateMatrixWorld(true);
  const names = new Set(S.doc.items.map(i => i.name)), made = [];
  pushUndo();
  for (const s of seeds) {
    const M = world.rt.get(s.id).g.matrixWorld.clone();
    for (const C of copiesOf(P, M)) {
      const c = JSON.parse(JSON.stringify(s)); c.id = uid(); delete c.fixed; delete c.sub; delete c.sup; c.parent = null;
      c.name = unique(s.name.replace(/ \d+$/, ''), names);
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
  toast(`${what} ${made.length} new component${made.length === 1 ? '' : 's'}${P.keep ? ', each held to its seed by a Lock mate' : ''}`);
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
  ${sec('Options', `<label class="ck"><input type="checkbox" data-pc="keep"${P.keep ? ' checked' : ''}> Keep with the seed (a Lock mate holds each copy to it)</label>`)}`;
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
