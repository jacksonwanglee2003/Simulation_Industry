// Read-only lookups on the open document: find an item, the selected item, whether it is locked.
import { S } from '../core/state.js';
import { TYPES } from '../equipment/catalog.js';
import { world } from '../viewport/scene.js';

export const item = id => S.doc.items.find(i => i.id === id);
export const cur = () => S.sel ? item(S.sel) : null;
export const locked = () => S.play || world.t > 0;
export const T = it => TYPES[it.type];
export function hostName(it) { if (!it.parent) return 'Ground'; const h = item(it.parent.id); if (!h) return 'Ground'; const l = it.parent.mount !== 'body' && T(h).mountLabel ? T(h).mountLabel : 'Body'; return `${l} of ${h.name}`; }
