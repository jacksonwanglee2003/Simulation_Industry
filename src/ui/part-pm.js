// The PropertyManager of a feature (Extrude, Cut, Revolve, Fillet, Chamfer, Hole Wizard, patterns and
// Mirror), laid out the way SolidWorks does it: OK and Cancel at the top, then the groups of options.
// Every change previews at once; selection boxes (highlighted in orange when active) take faces and
// edges clicked in the viewport.
import { S } from '../core/state.js';
import { $, esc, nf } from '../core/util.js';
import { COPYABLE, KINDS, cancelFeature, okFeature, setDraft, setPick } from '../document/part-features.js';

const ENDS = [['blind', 'Blind'], ['through', 'Through All'], ['upto', 'Up To Face'], ['mid', 'Mid Plane']];
const HOLE_T = [['simple', 'Hole'], ['cbore', 'Counterbore'], ['csink', 'Countersink']];

// What a picked face or edge is, in a few words.
export function sigName(s) {
  if (!s) return '';
  if (typeof s === 'string') return s;
  if (s.k === 'plane') return 'Flat face';
  if (s.k === 'axis') return `${s.s === 'cone' ? 'Cone' : 'Round'} face Ø${nf(s.r * 2, 2)}`;
  if (s.k === 'line') return `Edge ${nf(s.l, 2)} mm`;
  if (s.k === 'circle') return `${s.full ? 'Circular' : 'Arc'} edge Ø${nf(s.r * 2, 2)}`;
  return s.face ? 'Face' : 'Edge';
}

const num = (label, key, v, unit = 'mm', extra = '') => `<div class="crow"><span>${label}${unit ? ` (${unit})` : ''}</span><input type="number" step="any" data-f="${key}" value="${v ?? ''}"${extra}></div>`;
const chk = (label, key, v) => `<label class="crow"><input type="checkbox" data-c="${key}"${v ? ' checked' : ''} style="width:auto;height:auto"><span>${label}</span></label>`;
const sel = (label, key, v, opts) => `<div class="crow"><span>${label}</span><select data-s="${key}">${opts.map(([o, t]) => `<option value="${esc(o)}"${String(v) === String(o) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
function box(field, title, items, hint) {
  const on = S.pe.dlg.pick === field;
  return `<div class="pbox${on ? ' on' : ''}" data-pick="${field}" title="Click here, then pick in the viewport"><b>${title}</b>${items.length ? items.map((t, i) => `<span class="chip">${esc(t)}<button data-rm="${field}:${i}" title="Remove">×</button></span>`).join('') : `<span style="color:var(--muted)">${esc(on ? hint : 'Click here to pick')}</span>`}</div>`;
}
// Features before the one being edited, for patterns and mirror to copy.
function copyList(f, fi) {
  const before = (fi >= 0 ? S.part.feats.slice(0, fi) : S.part.feats).filter(x => COPYABLE.has(x.t));
  const on = new Set(f.feats || []);
  return `<div class="ph">Features to ${f.t === 'mirror' ? 'Mirror' : 'Pattern'}</div>`
    + (before.length ? before.map(x => `<label class="crow"><input type="checkbox" data-feat-pick="${x.id}"${on.has(x.id) ? ' checked' : ''} style="width:auto;height:auto"><span>${esc(x.name)}</span></label>`).join('') : '')
    + `<div class="empty">${on.size ? '' : 'Nothing checked: the whole body is copied.'}</div>`;
}
const dirOpts = [['X', 'X axis'], ['Y', 'Y axis'], ['Z', 'Z axis'], ['pick', 'Edge or face…']];
function dirPick(label, key, v, hint) {
  const picked = v && typeof v === 'object';
  return sel(label, key + ':mode', picked ? 'pick' : v || 'X', dirOpts) + (picked || S.pe.dlg.pick === key ? box(key, 'Direction reference', picked ? [sigName(v)] : [], hint) : '');
}

export function renderFeatureSide(el) {
  const P = S.pe, d = P.dlg, f = d.f, T = KINDS[d.kind].title;
  const sketches = (d.fi >= 0 ? S.part.feats.slice(0, d.fi) : S.part.feats).filter(x => x.t === 'sketch');
  let h = `<div class="pmh"><span>${esc(d.fi >= 0 ? S.part.feats[d.fi].name : T)}</span><button id="pmOk" title="OK (Enter)">✓</button><button id="pmCancel" title="Cancel (Esc)">✕</button></div>`;
  if (d.err) h += `<div class="perr">${esc(d.err)}</div>`;
  else if (d.warn) h += `<div class="pwarn">${esc(d.warn)}</div>`;
  switch (f.t) {
    case 'extrude': {
      h += `<div class="ph">From</div>` + sel('Sketch', 'sketch', f.sketch, sketches.map(s => [s.id, s.name]));
      h += `<div class="ph">Direction 1</div>` + sel('End Condition', 'end', f.end, ENDS);
      if (f.end === 'blind' || f.end === 'mid') h += num('Depth', 'd', f.d);
      if (f.end === 'through') h += chk('Both directions', 'both', f.both);
      if (f.end === 'upto') h += box('face', 'Face to reach', f.face ? [sigName(f.face)] : [], 'Click a flat face in the viewport');
      if (f.end !== 'mid') h += chk('Reverse Direction', 'flip', f.flip);
      break;
    }
    case 'revolve': {
      const sk = S.part.feats.find(x => x.id === f.sketch);
      const lines = sk ? sk.sk.ents.filter(e => e.t === 'line').map(e => [e.id, `Line${e.id.slice(1)}${e.cons ? ' (construction)' : ''}`]) : [];
      h += `<div class="ph">From</div>` + sel('Sketch', 'sketch', f.sketch, sketches.map(s => [s.id, s.name]));
      h += `<div class="ph">Axis of Revolution</div>` + sel('Axis', 'axis', f.axis, [['V', 'Vertical axis of the sketch'], ['H', 'Horizontal axis of the sketch'], ...lines]);
      h += `<div class="ph">Direction 1</div>` + num('Angle', 'ang', f.ang, '°') + chk('Reverse Direction', 'flip', f.flip) + chk('Mid Plane', 'mid', f.mid);
      break;
    }
    case 'fillet': case 'chamfer': {
      h += `<div class="ph">${f.t === 'fillet' ? 'Fillet' : 'Chamfer'} Parameters</div>`;
      h += f.t === 'fillet' ? num('Radius', 'r', f.r) : num('Distance', 'd', f.d) + num('Second distance (0 = equal)', 'd2', f.d2 || 0);
      h += box('refs', 'Items to ' + (f.t === 'fillet' ? 'Fillet' : 'Chamfer'), f.refs.map(sigName), 'Click edges or faces in the viewport; click one again to drop it');
      break;
    }
    case 'hole': {
      h += `<div class="ph">Hole Type</div>` + sel('Type', 'type', f.type, HOLE_T) + num('Diameter', 'dia', f.dia);
      if (f.type === 'cbore') h += num('Counterbore diameter', 'cbDia', f.cbDia) + num('Counterbore depth', 'cbDepth', f.cbDepth);
      if (f.type === 'csink') h += num('Countersink diameter', 'csDia', f.csDia) + num('Countersink angle', 'csAng', f.csAng, '°');
      h += `<div class="ph">End Condition</div>` + sel('End', 'end', f.end, [['blind', 'Blind (custom depth)'], ['through', 'Through All']]);
      if (f.end === 'blind') h += num('Depth', 'depth', f.depth) + num('Drill tip angle (0 = flat)', 'tip', f.tip, '°');
      h += `<div class="ph">Positions</div>` + box('pts', f.face ? `${(f.pts || []).length} hole${(f.pts || []).length === 1 ? '' : 's'} on a flat face` : 'Face for the holes', [], 'Click a flat face to place a hole; click again to add more');
      (f.pts || []).forEach((q, i) => { h += `<div class="crow pt"><span>#${i + 1}</span>${q.map((v, j) => `<input type="number" step="any" data-pt="${i}:${j}" value="${v}" title="${'XYZ'[j]} (mm)">`).join('')}<button class="lnk" data-rmpt="${i}" title="Remove">×</button></div>`; });
      break;
    }
    case 'lpattern': {
      h += `<div class="ph">Direction 1</div>` + dirPick('Direction', 'dir', f.dir, 'Click a straight edge or a face') + num('Spacing', 'd', f.d) + num('Instances', 'n', f.n, '') + chk('Reverse Direction', 'flip', f.flip);
      h += chk('Direction 2', 'two', !!f.dir2);
      if (f.dir2) h += dirPick('Direction', 'dir2', f.dir2, 'Click a straight edge or a face') + num('Spacing', 'd2', f.d2) + num('Instances', 'n2', f.n2, '') + chk('Reverse Direction', 'flip2', f.flip2);
      h += copyList(f, d.fi);
      break;
    }
    case 'cpattern': {
      h += `<div class="ph">Parameters</div>` + sel('Axis', 'axis:mode', f.axis && typeof f.axis === 'object' ? 'pick' : f.axis || 'Z', [['X', 'X axis'], ['Y', 'Y axis'], ['Z', 'Z axis'], ['pick', 'Round face or edge…']]);
      if (typeof f.axis === 'object' || d.pick === 'axis') h += box('axis', 'Axis reference', typeof f.axis === 'object' ? [sigName(f.axis)] : [], 'Click a round face, a circular edge or a straight edge');
      h += num('Total angle', 'ang', f.ang, '°') + num('Instances', 'n', f.n, '') + chk('Equal spacing', 'equal', f.equal !== false) + chk('Reverse Direction', 'flip', f.flip);
      h += copyList(f, d.fi);
      break;
    }
    case 'import':
      h += `<div class="empty">Body imported from ${esc(f.file || 'a STEP file')}. Its shape can't be edited here; add sketches and features on top of it.</div>`;
      break;
    case 'mirror': {
      const picked = f.plane && typeof f.plane === 'object';
      h += `<div class="ph">Mirror Face/Plane</div>` + sel('Plane', 'plane:mode', picked ? 'pick' : f.plane, [['XY', 'Top Plane (XY)'], ['XZ', 'Front Plane (XZ)'], ['YZ', 'Right Plane (YZ)'], ['pick', 'Flat face…']]);
      if (picked || d.pick === 'plane') h += box('plane', 'Face to mirror about', picked ? [sigName(f.plane)] : [], 'Click a flat face');
      h += copyList(f, d.fi);
      break;
    }
  }
  el.innerHTML = h;
  $('#pmOk').onclick = () => okFeature();
  $('#pmCancel').onclick = () => cancelFeature();
  el.querySelectorAll('[data-f]').forEach(i => i.onchange = () => { const v = parseFloat(i.value); if (Number.isFinite(v)) setDraft({ [i.dataset.f]: v }); });
  el.querySelectorAll('[data-c]').forEach(i => i.onchange = () => {
    const k = i.dataset.c;
    if (k === 'two') setDraft(i.checked ? { dir2: 'Y', n2: 2, d2: 20 } : { dir2: null });
    else setDraft({ [k]: i.checked });
  });
  el.querySelectorAll('[data-s]').forEach(i => i.onchange = () => {
    const [k, mode] = i.dataset.s.split(':');
    if (mode) { if (i.value === 'pick') { if (P.dlg.pick !== k) setPick(k); } else { if (P.dlg.pick === k) P.dlg.pick = null; setDraft({ [k]: i.value }); } return; }
    const patch = { [k]: i.value };
    if (k === 'sketch' && f.t === 'revolve') patch.axis = 'V';
    if (k === 'end' && i.value !== 'upto' && P.dlg.pick === 'face') P.dlg.pick = null;
    setDraft(patch);
  });
  el.querySelectorAll('[data-pick]').forEach(b => b.onclick = e => { if (e.target.closest('[data-rm]')) return; setPick(b.dataset.pick); });
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
    const [k, i] = b.dataset.rm.split(':');
    if (k === 'refs') setDraft({ refs: f.refs.filter((_, j) => j !== +i) });
    else setDraft({ [k]: k === 'plane' ? 'YZ' : k === 'axis' ? 'Z' : k === 'face' ? null : 'X' });
  });
  el.querySelectorAll('[data-pt]').forEach(i => i.onchange = () => { const [a, b] = i.dataset.pt.split(':').map(Number), v = parseFloat(i.value); if (!Number.isFinite(v)) return; const pts = f.pts.map(q => [...q]); pts[a][b] = v; setDraft({ pts }); });
  el.querySelectorAll('[data-rmpt]').forEach(b => b.onclick = () => setDraft({ pts: f.pts.filter((_, j) => j !== +b.dataset.rmpt) }));
  el.querySelectorAll('[data-feat-pick]').forEach(i => i.onchange = () => {
    const id = i.dataset.featPick, cur = new Set(f.feats || []);
    if (i.checked) cur.add(id); else cur.delete(id);
    setDraft({ feats: (d.fi >= 0 ? S.part.feats.slice(0, d.fi) : S.part.feats).map(x => x.id).filter(x => cur.has(x)) });
  });
}
