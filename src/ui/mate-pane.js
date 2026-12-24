// Mate list in the side panel and the prompt line shown while picking features.
import { S } from '../core/state.js';
import { esc, nf, numStr } from '../core/util.js';
import { item, locked } from '../document/query.js';
import { MATE, SLOTCON, allowed, usesSign } from '../mates/types.js';
import { grid } from '../viewport/scene.js';
import { featName, mateKinds, slotHint, slotList } from './mate-manager.js';
import { sec } from './properties.js';
import { ic } from './icons.js';

const micon = t => ic('m_' + t);
function mateVal(m) {
  const n = x => esc(numStr(x));
  switch (m.t) {
    case 'dist': return ` ${n(m.v)} mm`;
    case 'angle': return ` ${n(m.v)}°`;
    case 'profile': return +m.v ? ` ${n(m.v)} mm` : '';
    case 'coupler': return ` ${n(m.v)} : 1${m.s < 0 ? ' reversed' : ''}`;
    case 'limdist': return ` ${n(m.v)} to ${n(m.v2)} mm`;
    case 'limang': return ` ${n(m.v)} to ${n(m.v2)}°`;
    case 'hinge': return m.lim ? ` ${n(Math.min(m.v, m.v2))} to ${n(Math.max(m.v, m.v2))}°` : '';
    case 'slot': return m.con === 'center' ? ' centered' : m.con === 'dist' ? ` ${n(m.v)} mm` : m.con === 'pct' ? ` ${n(m.v)}%` : '';
    case 'gear': return ` ${n(m.v)} : ${n(m.v2)}${m.s < 0 ? ' reversed' : ''}`;
    case 'rack': return ` Ø${n(m.v)} mm${m.s < 0 ? ' reversed' : ''}`;
    case 'screw': return ` ${n(m.v)} mm/rev${m.s < 0 ? ' reversed' : ''}`;
  }
  return '';
}
function mateWho(m) {
  const n = k => esc(item(m[k].id)?.name || '?');
  if (m.t === 'width') return `${n('c')} centered in ${n('a')}`;
  if (m.t === 'sym') return `${n('a')} ↔ ${n('b')} about ${n('c')}`;
  if (m.t === 'coupler') return `${n('a')} follows ${n('b')}`;
  if (m.t === 'rack') return `${n('a')} (rack) ↔ ${n('b')} (pinion)`;
  if (m.t === 'slot') return `${n('a')} in the slot of ${n('b')}`;
  return `${n('a')} ↔ ${n('b')}`;
}
export function mateLine(m, withDel) {
  const r = S.mres[m.id], bad = r && !r.ok && !locked(), sup = !!(m.sup || (r && r.sup)), rig = !!(r && r.rigid);
  const st = sup ? ' · suppressed' : rig ? ' · inside a rigid sub-assembly (held as it is)' : bad ? ' · not satisfied' : '';
  return `<div class="tm${bad ? ' err' : ''}${sup || rig ? ' sup' : ''}" data-mate="${m.id}" title="${esc(MATE[m.t].d)}${st}">${micon(m.t)}<b>${esc(MATE[m.t].l)}${mateVal(m)}</b><small>${mateWho(m)}${sup ? ' · suppressed' : rig ? ' · rigid' : ''}</small>${bad ? '<em>!</em>' : ''}${withDel ? `<button class="sb" data-supm="${m.id}" title="${m.sup ? 'Unsuppress' : 'Suppress'} mate"${locked() ? ' disabled' : ''}>${m.sup ? '◌' : '●'}</button><button class="x" data-dm="${m.id}" title="Delete mate"${locked() ? ' disabled' : ''}>×</button>` : ''}</div>`;
}
export function mateHTML() {
  const M = S.mate, adv = M.tab !== 'std', [ka, kb] = mateKinds(), both = M.a && M.b;
  const t = adv ? M.t : (both ? M.t : null);
  const slots = slotList(M), tt = adv && M.t ? M.t : 'coin';
  let lastLab = '';
  const boxes = slots.map(([k, lab]) => {
    const f = M[k], head = lab !== lastLab && slots.some(x => x[1] !== lab) ? `<div class="sl">${esc(lab)}</div>` : ''; lastLab = lab;
    return head + `<div class="fsel ${k}${f ? '' : ' ph'}"><i></i><span>${f ? esc(featName(f)) : esc(slotHint(tt, k))}</span>${f ? `<button class="x" data-mx="${k}" title="Clear selection">×</button>` : ''}</div>`;
  }).join('');
  const next = slots.find(x => !M[x[0]]);
  let st;
  if (adv && !M.t) st = `Choose ${M.tab === 'mech' ? 'a mechanical' : 'an advanced'} mate type below, then click the faces it asks for.`;
  else if (next) st = `Click in the viewport: ${esc(slotHint(tt, next[0]).toLowerCase())}.` + (next[0] === 'a' && !adv ? ' The part that holds it moves to the second selection.' : '');
  else if (!M.res) st = '';
  else if (M.res.ok) st = '<b class="okc">Mate satisfied.</b> Click OK (Enter) to keep it, or change the type below.';
  else if (M.res.why === 'fixed') st = '<b class="bad">Nothing can move:</b> the parts are fixed, or one is mounted on the other. Float one of them first.';
  else if (M.res.over) st = `<b class="bad">Over defining:</b> this mate can't hold together with the mates already there (off by ${nf(M.res.mm, 1)} mm and ${nf(M.res.deg, 1)}°), so they are kept and this one would be marked red. Change the type, the value or the flip, or Cancel.`;
  else st = `<b class="bad">Not satisfied:</b> off by ${nf(M.res.mm, 1)} mm and ${nf(M.res.deg, 1)}°. It may conflict with another mate.`;
  const al = both && !adv ? allowed(ka, kb, !!(M.a && M.b && M.a.ek && M.b.ek)) : [];
  const types = Object.keys(MATE).filter(x => MATE[x].g === M.tab);
  const grid = `<div class="mts">${types.map(x => `<button data-mt="${x}" class="${M.t === x ? 'on' : ''}" title="${esc(MATE[x].d)}"${(adv ? !MATE[x].na : al.includes(x)) ? '' : ' disabled'}>${micon(x)}<span>${esc(MATE[x].l)}</span></button>`).join('')}</div>`;
  const vals = t ? (MATE[t].f || []).filter(f => !f.show || f.show(M)).map(f => `<div class="r"><label>${esc(f.l)}</label><div class="u"><input type="text" inputmode="decimal" data-mk="${f.k}" value="${esc(numStr(M.v[f.k]))}"><span>${esc(f.u)}</span></div></div>`).join('') : '';
  const signOK = t && (['coupler', 'gear', 'rack', 'screw'].includes(t) || (both && usesSign(t, ka, kb)));
  const sign = !signOK ? '' : ['coupler', 'gear', 'rack', 'screw'].includes(t)
    ? `<div class="r"><label>Direction</label><div class="seg"><button data-ms="1" class="${M.s > 0 ? 'on' : ''}">Same</button><button data-ms="-1" class="${M.s < 0 ? 'on' : ''}">Reverse</button></div></div>`
    : `<div class="r"><label>Mate alignment</label><div class="seg"><button data-ms="1" class="${M.s > 0 ? 'on' : ''}">Aligned</button><button data-ms="-1" class="${M.s < 0 ? 'on' : ''}">Anti-Aligned</button></div></div>`;
  const flip = t === 'dist' && (ka === 'plane' || kb === 'plane') && ka !== kb || t === 'dist' && ka === 'plane' && kb === 'plane' ? `<label class="ck"><input type="checkbox" data-mflip="1"${M.fl ? ' checked' : ''}> Flip dimension</label><div class="mst">The part keeps the distance on the side of the face it is on; Flip dimension puts it on the other side.</div>` : '';
  const note = adv && t === 'width' ? '<div class="mst">Constraint: Centered. The tab can still slide along the slot.</div>'
    : adv && t === 'coupler' ? '<div class="mst">When the simulation runs, the part that follows moves by the ratio of how far the other part travels along its direction.</div>'
    : adv && (t === 'limdist' || t === 'limang') ? '<div class="mst">The part stays free inside the range and is pulled back only when it goes past a limit.</div>'
    : t === 'hinge' ? `<div class="r"><label>Angle limits</label><div class="seg"><button data-mlim="0" class="${M.lim ? '' : 'on'}">Off</button><button data-mlim="1" class="${M.lim ? 'on' : ''}">Specify</button></div></div><div class="mst">The part turns about the axis and sits on the face.${M.lim ? ' The angles are measured from where the part is when the mate is made (0°).' : ''}</div>`
    : t === 'slot' ? `<div class="r"><label>Constraint</label><div class="seg mcseg">${SLOTCON.map(([k, l]) => `<button data-mcon="${k}" class="${(M.con || 'free') === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div></div><div class="mst">The pin's axis stays on the slot's centre line${(M.con || 'free') === 'free' ? ', free to slide between the slot ends' : ''} and turns freely.</div>`
    : t === 'gear' ? '<div class="mst">The ratio is the two pitch diameters (or tooth counts). Turning one part turns the other the opposite way, as gears in mesh do; Reverse turns them the same way (an internal gear or a belt).</div>'
    : t === 'rack' ? `<div class="mst">Rack travel per revolution: ${nf(Math.PI * (+M.v.pd || 0), 2)} mm. Moving the rack turns the pinion, turning the pinion moves the rack.</div>`
    : t === 'screw' ? '<div class="mst">The axes become concentric; each turn of one part moves the other along the axis by the distance per revolution.</div>'
    : t === 'tan' ? '<div class="mst">Aligned puts the cylinder outside (on the side the face points to, or outside the other cylinder); Anti-Aligned puts it on the other side or inside.</div>' : '';
  return `<div class="hd"><h2>${M.editId ? 'Edit Mate' : 'Mate'}</h2><div>Select entities, choose a mate type, click OK</div></div>
  <div class="mok"><button class="btn pri" id="mOK">✓ OK</button><button class="btn" id="mCancel">✕ Cancel</button></div>
  ${sec('Mate Selections', boxes)}
  <div class="mst">${st}</div>
  <div class="mtab" role="tablist"><button data-mtab="std" class="${adv ? '' : 'on'}" role="tab">Standard Mates</button><button data-mtab="adv" class="${M.tab === 'adv' ? 'on' : ''}" role="tab">Advanced Mates</button><button data-mtab="mech" class="${M.tab === 'mech' ? 'on' : ''}" role="tab">Mechanical Mates</button></div>
  <div class="sec">${grid}${vals}${flip}${sign}${note}</div>
  ${sec('Mates', S.doc.mates.length ? S.doc.mates.map(m => mateLine(m)).join('') : '<div class="empty">None yet</div>')}`;
}
export function matePrompt(M) {
  const adv = M.tab !== 'std', tt = adv && M.t ? M.t : 'coin', next = slotList(M).find(x => !M[x[0]]);
  if (adv && !M.t) return `Mate: choose ${M.tab === 'mech' ? 'a mechanical' : 'an advanced'} mate type on the left`;
  if (next) return `Mate: select the ${slotHint(tt, next[0]).toLowerCase()} · Esc to cancel`;
  return M.t ? 'Mate: Enter or ✓ for OK, Esc to cancel' : 'Mate: choose a mate type on the left';
}
