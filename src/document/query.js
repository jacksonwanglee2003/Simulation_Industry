// Read-only lookups on the open document: find an item, the selected item, whether it is locked.
import { S } from '../core/state.js';
import { TYPES } from '../equipment/catalog.js';
import { world } from '../viewport/scene.js';

export const item = id => S.doc.items.find(i => i.id === id);
export const cur = () => S.sel ? item(S.sel) : null;
export const locked = () => S.play || world.t > 0;
export const T = it => TYPES[it.type];
// Name of a designed component's part, for its 'p:<part id>' mount.
export const partName = (h, mount) => { const p = h && h.def && String(mount).startsWith('p:') && h.def.items.find(x => x.id === String(mount).slice(2)); return p ? p.name : null; };
export function hostName(it) {
  if (!it.parent) return 'Ground'; const h = item(it.parent.id); if (!h) return 'Ground';
  const pn = h.type === 'custom' && partName(h, it.parent.mount); if (pn) return `Part ${pn} of ${h.name}`;
  const l = it.parent.mount !== 'body' && T(h).mountLabel ? T(h).mountLabel : 'Body'; return `${l} of ${h.name}`;
}
