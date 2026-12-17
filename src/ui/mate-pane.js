// Mate list in the side panel and the prompt line shown while picking features.
import { S } from '../core/state.js';
import { esc, nf, numStr } from '../core/util.js';
import { item, locked } from '../document/query.js';
import { MATE, allowed, usesSign } from '../mates/types.js';
import { grid } from '../viewport/scene.js';
import { featName, mateKinds, slotHint, slotList } from './mate-manager.js';
import { sec } from './properties.js';

const MICON = {
  coin: '<path d="M4 15h16"/><path d="M6 15V9h12v6" opacity=".55"/><path d="M6 15v4h12v-4"/>',
  para: '<path d="M4 8h16M4 16h16"/>',
  perp: '<path d="M6 19h14M12 19V5"/><path d="M12 15h4v4"/>',
  conc: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v20" stroke-dasharray="2 2"/>',
  dist: '<path d="M4 6h16M4 18h16M12 7v10M12 7l-2 3M12 7l2 3M12 17l-2-3M12 17l2-3"/>',
  angle: '<path d="M4 19h16M4 19L17 6"/><path d="M12 19a8 8 0 00-2.4-5.7"/>',
  lock: '<rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  profile: '<rect x="3" y="14" width="18" height="6"/><rect x="7" y="5" width="10" height="9"/><path d="M12 2v20" stroke-dasharray="2 2"/>',
  sym: '<path d="M12 2v20" stroke-dasharray="2 2"/><rect x="3" y="8" width="6" height="8"/><rect x="15" y="8" width="6" height="8"/>',
  width: '<path d="M3 20V6M21 20V6"/><rect x="8" y="9" width="8" height="11"/><path d="M4 4h16M4 4l2-1.5M4 4l2 1.5M20 4l-2-1.5M20 4l-2 1.5"/>',
  path: '<path d="M3 18c4-10 8 2 12-6s5-6 6-6"/><circle cx="9" cy="13" r="2"/>',
  coupler: '<path d="M3 8h9M3 8l3-2M3 8l3 2M12 16h9M21 16l-3-2M21 16l-3 2"/><path d="M14 5l-4 14" stroke-dasharray="2 2"/>',
  limdist: '<path d="M4 4h16M4 20h16M9 7v10M15 9v6M9 7l-2 2M9 7l2 2M9 17l-2-2M9 17l2-2"/>',
  limang: '<path d="M4 19h16M4 19L18 9M4 19L13 5"/><path d="M14 19a10 10 0 00-1.6-6M12 19a8 8 0 00-.6-3" stroke-dasharray="2 1.5"/>',
};
const micon = t => `<svg class="i" viewBox="0 0 24 24">${MICON[t]}</svg>`;
function mateVal(m) {
  const n = x => esc(numStr(x));
  switch (m.t) {
    case 'dist': return ` ${n(m.v)} mm`;
    case 'angle': return ` ${n(m.v)}°`;
    case 'profile': return +m.v ? ` ${n(m.v)} mm` : '';
    case 'coupler': return ` ${n(m.v)} : 1${m.s < 0 ? ' reversed' : ''}`;
    case 'limdist': return ` ${n(m.v)} to ${n(m.v2)} mm`;
    case 'limang': return ` ${n(m.v)} to ${n(m.v2)}°`;
  }
  return '';
}
function mateWho(m) {
  const n = k => esc(item(m[k].id)?.name || '?');
  if (m.t === 'width') return `${n('c')} centered in ${n('a')}`;
  if (m.t === 'sym') return `${n('a')} ↔ ${n('b')} about ${n('c')}`;
  if (m.t === 'coupler') return `${n('a')} follows ${n('b')}`;
  return `${n('a')} ↔ ${n('b')}`;
}
export function mateLine(m, withDel) {
  const r = S.mres[m.id], bad = r && !r.ok && !locked();
  return `<div class="tm${bad ? ' err' : ''}" data-mate="${m.id}" title="${esc(MATE[m.t].d)}${bad ? ' · not satisfied' : ''}">${micon(m.t)}<b>${esc(MATE[m.t].l)}${mateVal(m)}</b><small>${mateWho(m)}</small>${bad ? '<em>!</em>' : ''}${withDel ? `<button class="x" data-dm="${m.id}" title="Delete mate"${locked() ? ' disabled' : ''}>×</button>` : ''}</div>`;
}
export function mateHTML() {
  const M = S.mate, adv = M.tab === 'adv', [ka, kb] = mateKinds(), both = M.a && M.b;
  const t = adv ? M.t : (both ? M.t : null);
  const slots = slotList(M), tt = adv && M.t ? M.t : 'coin';
  let lastLab = '';
  const boxes = slots.map(([k, lab]) => {
    const f = M[k], head = lab !== lastLab && slots.some(x => x[1] !== lab) ? `<div class="sl">${esc(lab)}</div>` : ''; lastLab = lab;
    return head + `<div class="fsel ${k}${f ? '' : ' ph'}"><i></i><span>${f ? esc(featName(f)) : esc(slotHint(tt, k))}</span>${f ? `<button class="x" data-mx="${k}" title="Clear selection">×</button>` : ''}</div>`;
  }).join('');
  const next = slots.find(x => !M[x[0]]);
  let st;
  if (adv && !M.t) st = 'Choose an advanced mate type below, then click the faces it asks for.';
  else if (next) st = `Click in the viewport: ${esc(slotHint(tt, next[0]).toLowerCase())}.` + (next[0] === 'a' && !adv ? ' The part that holds it moves to the second selection.' : '');
  else if (!M.res) st = '';
  else if (M.res.ok) st = '<b class="okc">Mate satisfied.</b> Click OK (Enter) to keep it, or change the type below.';
  else if (M.res.why === 'fixed') st = '<b class="bad">Nothing can move:</b> the parts are fixed, or one is mounted on the other. Float one of them first.';
  else st = `<b class="bad">Not satisfied:</b> off by ${nf(M.res.mm, 1)} mm and ${nf(M.res.deg, 1)}°. It may conflict with another mate.`;
  const al = both && !adv ? allowed(ka, kb) : [];
  const types = Object.keys(MATE).filter(x => MATE[x].g === (adv ? 'adv' : 'std'));
  const grid = `<div class="mts">${types.map(x => `<button data-mt="${x}" class="${M.t === x ? 'on' : ''}" title="${esc(MATE[x].d)}"${(adv ? !MATE[x].na : al.includes(x)) ? '' : ' disabled'}>${micon(x)}<span>${esc(MATE[x].l)}</span></button>`).join('')}</div>`;
  const vals = t ? (MATE[t].f || []).map(f => `<div class="r"><label>${esc(f.l)}</label><div class="u"><input type="text" inputmode="decimal" data-mk="${f.k}" value="${esc(numStr(M.v[f.k]))}"><span>${esc(f.u)}</span></div></div>`).join('') : '';
  const signOK = t && (t === 'coupler' || (both && usesSign(t, ka, kb)));
  const sign = !signOK ? '' : t === 'coupler'
    ? `<div class="r"><label>Direction</label><div class="seg"><button data-ms="1" class="${M.s > 0 ? 'on' : ''}">Same</button><button data-ms="-1" class="${M.s < 0 ? 'on' : ''}">Reverse</button></div></div>`
    : `<div class="r"><label>Mate alignment</label><div class="seg"><button data-ms="1" class="${M.s > 0 ? 'on' : ''}">Aligned</button><button data-ms="-1" class="${M.s < 0 ? 'on' : ''}">Anti-Aligned</button></div></div>`;
  const note = adv && t === 'width' ? '<div class="mst">Constraint: Centered. The tab can still slide along the slot.</div>'
    : adv && t === 'coupler' ? '<div class="mst">When the simulation runs, the part that follows moves by the ratio of how far the other part travels along its direction.</div>'
    : adv && (t === 'limdist' || t === 'limang') ? '<div class="mst">The part stays free inside the range and is pulled back only when it goes past a limit.</div>' : '';
  return `<div class="hd"><h2>${M.editId ? 'Edit Mate' : 'Mate'}</h2><div>Select entities, choose a mate type, click OK</div></div>
  <div class="mok"><button class="btn pri" id="mOK">✓ OK</button><button class="btn" id="mCancel">✕ Cancel</button></div>
  ${sec('Mate Selections', boxes)}
  <div class="mst">${st}</div>
  <div class="mtab" role="tablist"><button data-mtab="std" class="${adv ? '' : 'on'}" role="tab">Standard Mates</button><button data-mtab="adv" class="${adv ? 'on' : ''}" role="tab">Advanced Mates</button></div>
  <div class="sec">${grid}${vals}${sign}${note}</div>
  ${sec('Mates', S.doc.mates.length ? S.doc.mates.map(m => mateLine(m)).join('') : '<div class="empty">None yet</div>')}`;
}
export function matePrompt(M) {
  const adv = M.tab === 'adv', tt = adv && M.t ? M.t : 'coin', next = slotList(M).find(x => !M[x[0]]);
  if (adv && !M.t) return 'Mate: choose an advanced mate type in the panel on the right · Esc to cancel';
  if (next) return `Mate: select the ${slotHint(tt, next[0]).toLowerCase()} · Esc to cancel`;
  return M.t ? 'Mate: Enter for OK · Esc to cancel' : 'Mate: choose a mate type in the panel on the right · Esc to cancel';
}
