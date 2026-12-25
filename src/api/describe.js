// The API's description of itself, from the registry: one entry per function, as sim.describe() returns
// them and docs/API.md and the Help panel show them.
import { REG } from './core.js';

export const entryName = e => e.ns ? `sim.${e.ns}.${e.name}` : `sim.${e.name}`;
export function entryJSON(e) {
  const m = e.meta;
  return {
    name: entryName(e), namespace: e.ns || null, summary: m.summary, modes: m.modes ? m.modes.slice() : null,
    params: (m.params || []).map(p => ({ name: p.name, type: p.type, required: !!p.required, default: p.default === undefined ? null : p.default, desc: p.desc || '' })),
    returns: m.returns || 'nothing', async: /^Promise/.test(m.returns || ''), example: m.example || '',
  };
}
export const describeAll = () => REG.map(entryJSON);
