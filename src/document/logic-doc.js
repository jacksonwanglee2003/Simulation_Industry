// Line Logic in the open line document (S.doc.logic): add, change and remove rules, one Undo step each, refused
// while the simulation runs (as every edit is). The Logic PropertyManager and sim.logic both go through here.
import { S } from '../core/state.js';
import { fixLogic, fixRule, ruleId } from '../simulation/logic.js';
import { changed, lockMsg, pushUndo } from './lifecycle.js';
import { locked } from './query.js';

export const rules = () => (S.doc && S.doc.logic) || [];
export const ruleById = id => rules().find(r => r.id === id) || null;
function commit(list) {
  const l = fixLogic(list);
  if (l.length) S.doc.logic = l; else delete S.doc.logic; // a line without rules is saved as before
  changed(false);
}
// Add a rule (a partial rule is completed with defaults). Returns its id, or null when refused.
export function addRule(r = {}) {
  if (locked()) { lockMsg(); return null; }
  const list = rules(), f = fixRule({ ...r, id: r.id && !ruleById(r.id) ? r.id : ruleId() }, list.length);
  if (!f) return null;
  pushUndo(); commit([...list, f]); return f.id;
}
// Change a rule: patch fields replace the rule's (when and then are replaced whole). Returns false when refused.
export function updateRule(id, patch) {
  if (locked()) { lockMsg(); return false; }
  const list = rules(), k = list.findIndex(r => r.id === id); if (k < 0) return false;
  const next = fixRule({ ...list[k], ...patch, id }, k); if (!next) return false;
  if (JSON.stringify(next) === JSON.stringify(list[k])) return true;
  pushUndo(); commit(list.map((r, i) => i === k ? next : r)); return true;
}
export function removeRule(id) {
  if (locked()) { lockMsg(); return false; }
  const list = rules(); if (!list.some(r => r.id === id)) return false;
  pushUndo(); commit(list.filter(r => r.id !== id)); return true;
}
// Move a rule up (-1) or down (+1) in the list (rules that fire together run in this order).
export function moveRule(id, d) {
  if (locked()) { lockMsg(); return false; }
  const list = rules().slice(), k = list.findIndex(r => r.id === id), j = k + d;
  if (k < 0 || j < 0 || j >= list.length) return false;
  [list[k], list[j]] = [list[j], list[k]]; pushUndo(); commit(list); return true;
}
