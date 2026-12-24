// Sub-assemblies, suppression and View Mates in the Assembly environment (see mates/sub.js for the model).
// SolidWorks: a STEP assembly or an assembly file inserted into an assembly is one sub-assembly node, Rigid
// by default (it moves as one body), or Flexible (its parts move as its own mates allow). Dissolve
// Subassembly puts its components back in the assembly. Suppress takes a component or a mate out of the
// assembly without deleting it.
import { S } from '../core/state.js';
import { uid } from '../equipment/catalog.js';
import { MATE } from '../mates/types.js';
import { nextInst, subById, subItems, subLabel, subsOf, takeLocks } from '../mates/sub.js';
import { slotKeys } from '../mates/geometry.js';
import { toast } from '../ui/dialogs.js';
import { changed, lockMsg, pushUndo } from './lifecycle.js';
import { item, locked } from './query.js';

// A new sub-assembly record for items (not yet in the document or already there): sets item.sub and,
// when rigid, holds each component to the first where they stand. Pushes it on doc.subs. Returns it.
export function makeSub(doc, items, { name = 'Sub-assembly', flex = 0, file } = {}) {
  const nm = String(name || 'Sub-assembly');
  const sub = { id: 's' + uid().slice(1), name: nm, inst: nextInst(doc, nm), flex: flex ? 1 : 0, ...(file ? { file: String(file) } : {}), locks: {} };
  for (const it of items) it.sub = sub.id;
  if (!Array.isArray(doc.subs)) doc.subs = [];
  doc.subs.push(sub);
  if (!sub.flex) takeLocksOf(doc, sub, items);
  return sub;
}
// locks from items that may not be in doc.items yet
function takeLocksOf(doc, sub, items) {
  const d = { items: items.concat((doc.items || []).filter(i => i.sub === sub.id && !items.includes(i))) };
  return takeLocks(d, sub);
}
const nameOf = sid => subLabel(S.doc, subById(S.doc, sid));
const guard = () => { if (locked()) { lockMsg(); return false; } return true; };

// Rigid ↔ Flexible. Going rigid holds the components where they stand now (their mates solved).
export function setFlexible(sid, flex) {
  const s = subById(S.doc, sid); if (!s || !guard()) return false;
  if (!!s.flex === !!flex) return true;
  pushUndo(); s.flex = flex ? 1 : 0;
  if (!s.flex) takeLocks(S.doc, s); else s.locks = {};
  changed(false);
  toast(flex ? `${subLabel(S.doc, s)} is flexible: its components move as its own mates allow` : `${subLabel(S.doc, s)} is rigid: it moves as one body, its own mates are held as they are`);
  return true;
}
// Dissolve Subassembly: its components and mates stay, as components of the assembly.
export function dissolveSub(sid) {
  const s = subById(S.doc, sid); if (!s || !guard()) return false;
  pushUndo();
  const its = subItems(S.doc, sid); for (const it of its) delete it.sub;
  S.doc.subs = subsOf(S.doc).filter(x => x.id !== sid); if (!S.doc.subs.length) delete S.doc.subs;
  changed(false);
  toast(`Dissolved ${subLabel(S.doc, s)}: its ${its.length} component${its.length === 1 ? ' is' : 's are'} now in the assembly, with their mates`);
  return true;
}
// Fix or float a whole sub-assembly: every component of a rigid one, the first of a flexible one.
export function fixSub(sid, on) {
  const s = subById(S.doc, sid); if (!s || !guard()) return false;
  const its = subItems(S.doc, sid).filter(i => !i.sup); if (!its.length) return false;
  pushUndo();
  for (const it of (s.flex ? its.slice(0, 1) : its)) { if (on) it.fixed = 1; else delete it.fixed; }
  if (!on) for (const it of its) delete it.fixed;
  changed(false);
  toast(on ? `${subLabel(S.doc, s)} is fixed` : `${subLabel(S.doc, s)} floats: it moves as its mates allow`);
  return true;
}
// Fix All / Float All Components (SolidWorks fixes every component of an imported STEP assembly; Float All
// frees them for mating, the first one stays fixed so the assembly keeps its place).
export function fixAll(on) {
  if (!guard()) return false;
  const its = S.doc.items.filter(i => !i.sup); if (!its.length) return false;
  pushUndo();
  its.forEach((it, i) => { if (on || i === 0) it.fixed = 1; else delete it.fixed; });
  changed(false);
  toast(on ? `Fixed all ${its.length} components` : `Floated all components but ${its[0].name}, which stays fixed`);
  return true;
}
// Group components into a new sub-assembly (Form New Subassembly). ids: components of the assembly.
export function formSub(ids, name) {
  if (!guard()) return null;
  const its = ids.map(item).filter(i => i && !i.sub);
  if (!its.length) { toast('Select components that are not in a sub-assembly yet'); return null; }
  pushUndo();
  const s = makeSub(S.doc, its, { name: name || `Sub-assembly${subsOf(S.doc).length + 1}` });
  changed(false);
  toast(`Formed ${subLabel(S.doc, s)} from ${its.length} component${its.length === 1 ? '' : 's'} (rigid)`);
  return s;
}
// A rigid sub-assembly whose component set changed (one suppressed or shown again) holds the others to its new anchor.
function relock(sid) { const s = subById(S.doc, sid); if (s && !s.flex) takeLocks(S.doc, s); }

// Suppress / Unsuppress a component: it leaves the assembly (not shown, not mated, not exported) but
// stays in the file with its mates.
export function toggleSupItem(id) {
  const it = item(id); if (!it || !guard()) return false;
  pushUndo();
  if (it.sup) delete it.sup; else { it.sup = 1; if (S.sel === id) S.sel = null; }
  if (it.sub) relock(it.sub);
  changed();
  toast(it.sup ? `${it.name} is suppressed: it and its mates are left out until you unsuppress it` : `${it.name} is unsuppressed`);
  return true;
}
// Suppress / Unsuppress a sub-assembly: all its components.
export function toggleSupSub(sid) {
  const s = subById(S.doc, sid); if (!s || !guard()) return false;
  const its = subItems(S.doc, sid), on = !its.every(i => i.sup);
  pushUndo();
  for (const it of its) { if (on) it.sup = 1; else delete it.sup; }
  if (on && its.some(i => i.id === S.sel)) S.sel = null;
  if (!on) relock(sid);
  changed();
  toast(on ? `${subLabel(S.doc, s)} is suppressed` : `${subLabel(S.doc, s)} is unsuppressed`);
  return true;
}
// Suppress / Unsuppress a mate: it stays in the list (greyed) and does nothing until unsuppressed.
export function toggleSupMate(mid) {
  const m = S.doc.mates.find(x => x.id === mid); if (!m || !guard()) return false;
  pushUndo();
  if (m.sup) delete m.sup; else m.sup = 1;
  changed(false);
  toast(`${m.sup ? 'Suppressed' : 'Unsuppressed'} ${MATE[m.t].l} mate`);
  return true;
}
// View Mates: the mates of a component (and of the components of its sub-assembly when asked for one).
export function matesOfItem(id) { return S.doc.mates.filter(m => slotKeys(m).some(k => m[k] && m[k].id === id)); }

export { nameOf as subName };
