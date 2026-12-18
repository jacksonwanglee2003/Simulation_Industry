// Parts in the designer's two environments (Assembly and Library):
// - Edit Part opens a part from the Part environment (or a one-body STEP file, as an imported body) in
//   the Part environment, and puts the edited part back in every copy that uses it when Back is clicked,
//   the way SolidWorks edits a part from its assembly. Mates on the part move to the same faces of the
//   new shape: the face with the same direction nearest to where the mate was.
// - Convert turns parts modeled in the old Component Designer into Part environment parts: real B-rep
//   solids of the same shape and place, so their mates and motions still fit.
import { errorOf, bodiesOf } from '../cad/registry.js';
import { legacyFeats } from '../cad/legacy.js';
import { S } from '../core/state.js';
import { slotKeys } from '../mates/geometry.js';
import { toast } from '../ui/dialogs.js';
import { addSrc, getSrc, loadSrc, saveSrcs } from './cad-src.js';
import { changed, lockMsg, pushUndo } from './lifecycle.js';
import { editPart } from './part.js';
import { item, locked } from './query.js';

const envName = () => S.design && S.design.env === 'asm' ? 'assembly' : 'component';
// A part that can be edited: one from the Part environment, or a STEP file with a single body.
export function canEdit(it) {
  const s = it && it.type === 'cad' && getSrc(it.src);
  if (!s) return false;
  if (s.kind === 'part') return true;
  const b = bodiesOf(it.src);
  return !!b && b.length === 1;
}
const nextN = feats => feats.reduce((n, f) => Math.max(n, parseInt(String(f.id).slice(1), 10) || 0), 0);

export function editCadPart(id) {
  if (S.mode !== 'design') return false;
  if (locked()) { lockMsg(); return false; }
  const it = item(id); if (!canEdit(it)) return false;
  const old = it.src, s = getSrc(old), env = S.design.env;
  const feats = s.kind === 'part' ? JSON.parse(JSON.stringify(s.feats)) : [{ id: 'F1', t: 'import', name: 'Imported1', file: s.file || s.name, step: s.text }];
  const ok = editPart({ app: 'vsim3d', kind: 'part', v: 1, name: s.name, n: nextN(feats), feats }, part => putBack(old, s, part, env));
  if (ok) toast(`Editing ${s.name} · click Back to put the changes in the ${envName()}`);
  return ok;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossLen = (a, b) => Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
// The face of a new body that a mate made on face f moves to: same kind and direction, nearest to it.
export function refind(body, f) {
  let best = null, bd = Infinity;
  (body && body.mesh && body.mesh.faces || []).forEach((x, i) => {
    if (x.k !== f.k) return;
    const c = dot(x.n, f.n);
    if (f.k === 'plane' ? c < 1 - 1e-6 : Math.abs(c) < 1 - 1e-6) return;
    const d = f.k === 'plane' ? Math.abs(dot(sub(x.p, f.p), f.n)) + 1e-3 * Math.hypot(...sub(x.p, f.p)) : crossLen(sub(x.p, f.p), f.n);
    if (d < bd) { bd = d; best = { p: x.p.slice(), n: f.k === 'axis' && c < 0 ? x.n.map(v => -v) : x.n.slice(), fi: i }; }
  });
  return best;
}

async function putBack(old, s, part, env) {
  const name = String(part && part.name || s.name);
  if (!part || !part.feats.some(f => f.t !== 'sketch')) { toast(`${name} has no solid any more, so the ${envName()} keeps it as it was`); return false; }
  if (s.kind === 'part' && name === s.name && JSON.stringify(part.feats) === JSON.stringify(s.feats)) return false;
  const key = addSrc({ kind: 'part', name, file: s.kind === 'part' ? s.file : undefined, feats: part.feats }), bodies = await loadSrc(key);
  if (!bodies || !bodies.length) { toast(`${name} could not be built, so the ${envName()} keeps it as it was: ${errorOf(key) || 'no solid body'}`); return false; }
  if (S.mode !== 'design' || S.design.env !== env) return false;
  pushUndo();
  const ids = new Set();
  for (const i of S.doc.items) if (i.type === 'cad' && i.src === old) { i.src = key; i.body = Math.min(i.body || 0, bodies.length - 1); if (i.name === s.name) i.name = name; ids.add(i.id); }
  let moved = 0;
  for (const m of S.doc.mates) for (const k of slotKeys(m)) {
    const f = m[k]; if (!f || !ids.has(f.id) || !f.p || !f.n) continue;
    const nf = refind(bodies[item(f.id).body || 0], f);
    if (nf && (Math.hypot(...sub(nf.p, f.p)) > 1e-9 || dot(nf.n, f.n) < 1 - 1e-9)) moved++;
    if (nf) Object.assign(f, nf);
  }
  saveSrcs(); changed();
  toast(`Updated ${ids.size} cop${ids.size === 1 ? 'y' : 'ies'} of ${name}${moved ? ` · ${moved} mate face${moved === 1 ? '' : 's'} moved with the new shape` : ''}`);
  return true;
}

// Parts modeled in the old Component Designer.
export const legacyParts = () => S.mode === 'design' ? S.doc.items.filter(i => i.type === 'part') : [];
// Convert them (all, or the ones whose ids are given) into Part environment parts.
export function convertParts(ids) {
  if (S.mode !== 'design') return 0;
  if (locked()) { lockMsg(); return 0; }
  const its = legacyParts().filter(i => !ids || ids.includes(i.id));
  if (!its.length) return 0;
  pushUndo();
  for (const it of its) {
    it.src = addSrc({ kind: 'part', name: it.name, feats: legacyFeats(it.part) });
    it.type = 'cad'; it.body = 0; delete it.part;
  }
  // a part's mates were made on its meshes; it now has one
  const set = new Set(its.map(i => i.id));
  for (const m of S.doc.mates) for (const k of slotKeys(m)) if (m[k] && set.has(m[k].id)) m[k].mi = 0;
  saveSrcs(); changed();
  toast(`Converted ${its.length} part${its.length === 1 ? '' : 's'} into Part environment parts · Edit Part opens them there`);
  return its.length;
}
