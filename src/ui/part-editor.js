// Component Designer panels: a part's features and sketches, its degrees of freedom and the motions
// (drivers) on them, and the motion settings of a designed component placed in the line.
import { S } from '../core/state.js';
import { bodiesOf, errorOf } from '../cad/registry.js';
import { getSrc } from '../document/cad-src.js';
import { canEdit, legacyParts } from '../document/edit-part.js';
import { esc, nf, numStr } from '../core/util.js';
import { changed, pushUndo } from '../document/lifecycle.js';
import { item, locked } from '../document/query.js';
import { CUT_END, ENT, PLANES, entLoop, fixPart } from '../equipment/sketch.js';
import { dofLabel, motionFree } from '../mates/dof-free.js';
import { recipCycle } from '../simulation/kinematics.js';
import { DRV, newDriver } from '../simulation/mechanism.js';
import { toast } from './dialogs.js';
import { libGet, libList } from '../document/library.js';
import { featShort } from './mate-manager.js';

const sec = (t, h, extra = '') => `<div class="sec"${extra}><h4>${t}</h4>${h}</div>`;
const FEAT = { extrude: 'Extrude', cut: 'Cut-Extrude', revolve: 'Revolve' };
const DIRS = { fwd: 'One direction (along the normal)', rev: 'Reverse direction', mid: 'Mid-plane (both sides)' };
const CUTDIRS = { fwd: 'Into the material (against the normal)', rev: 'Along the normal', mid: 'Mid-plane (both sides)' };
const num = s => { const x = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const opt = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const nfield = (k, l, v, u, dis) => `<div class="r"><label>${esc(l)}</label><div class="u"><input type="text" inputmode="decimal" data-k="${k}" value="${esc(numStr(v))}"${dis}><span>${esc(u || '')}</span></div></div>`;
const sfield = (k, l, o, v, dis) => `<div class="r"><label>${esc(l)}</label><select data-k="${k}"${dis}>${opt(o, v)}</select></div>`;

// Small drawing of a sketch, with its plane's axes, so the numbers can be checked at a glance.
function sketchSVG(sk) {
  const loops = (sk.ents || []).map(entLoop).filter(l => l.pts.length > 1);
  let x0 = -10, x1 = 10, y0 = -10, y1 = 10;
  for (const l of loops) for (const p of l.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.08 + 2, w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad, sw = Math.max(w, h) / 160;
  const P = sk.pl === 'XZ' ? ['X', 'Z'] : sk.pl === 'YZ' ? ['Y', 'Z'] : ['X', 'Y'];
  const r2 = x => Math.round(x * 100) / 100, path = l => 'M' + l.pts.map(p => `${r2(p.x)} ${r2(-p.y)}`).join('L') + 'Z';
  return `<svg class="skv" viewBox="${x0 - pad} ${-y1 - pad} ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-label="Sketch preview">
    <line x1="${x0 - pad}" y1="0" x2="${x1 + pad}" y2="0" class="ax" stroke-width="${sw}"/><line x1="0" y1="${-y1 - pad}" x2="0" y2="${-y0 + pad}" class="ax" stroke-width="${sw}"/>
    <text x="${x1 + pad * 0.2}" y="${-pad * 0.15}" font-size="${sw * 11}" class="axl">${P[0]}</text><text x="${pad * 0.15}" y="${-y1 - pad * 0.2}" font-size="${sw * 11}" class="axl">${P[1]}</text>
    ${loops.map(l => `<path d="${path(l)}" stroke-width="${sw * 1.6}"/>`).join('')}</svg>`;
}

function entHTML(fi, j, e, dis) {
  const D = ENT[e.t], k = f => `e.${fi}.${j}.${f}`;
  const body = e.t === 'poly'
    ? `<div class="r"><label>Points (u, v) in mm, one per line</label><textarea data-k="${k('pts')}" rows="4"${dis}>${esc((e.pts || []).map(p => p.join(', ')).join('\n'))}</textarea><small class="h">The outline closes from the last point back to the first. Press Enter twice or leave the box to apply.</small></div>`
    : `<div class="r3 r3w">${D.f.map(([f, l]) => `<div><label>${esc(l)}</label><input type="text" inputmode="decimal" data-k="${k(f)}" value="${esc(numStr(e[f]))}"${dis}></div>`).join('')}</div>`;
  return `<div class="ent2"><div class="eh"><b>${esc(D.l)}</b><button class="lnk" data-pa="delent:${fi}:${j}"${dis} title="Remove this sketch entity">Remove</button></div>${body}</div>`;
}
function featHTML(it, f, i, dis) {
  const sk = f.sk, k = x => `f.${i}.${x}`, rows = [];
  rows.push(sfield(k('pl'), 'Sketch plane', Object.fromEntries(Object.entries(PLANES).map(([a, b]) => [a, b.l])), sk.pl, dis));
  rows.push(nfield(k('off'), 'Plane offset', sk.off, 'mm', dis));
  if (f.t === 'extrude') { rows.push(nfield(k('d'), 'Depth', f.d, 'mm', dis), sfield(k('dir'), 'Direction', DIRS, f.dir, dis)); }
  if (f.t === 'cut') {
    rows.push(sfield(k('end'), 'End condition', CUT_END, f.end, dis));
    if (f.end === 'blind') rows.push(nfield(k('d'), 'Depth', f.d, 'mm', dis));
    if (f.end !== 'thru2') rows.push(sfield(k('dir'), 'Direction', f.end === 'thru' ? { fwd: CUTDIRS.fwd, rev: CUTDIRS.rev } : CUTDIRS, f.dir, dis));
  }
  if (f.t === 'revolve') rows.push(nfield(k('ang'), 'Angle', f.ang, '°', dis), '<small class="h" style="padding:0 12px">Turns about the sketch\'s vertical axis (v). Keep the profile on the positive side.</small>');
  const adds = Object.entries(ENT).map(([t, d]) => `<button class="btn sm" data-pa="addent:${i}:${t}"${dis}>+ ${esc(d.l)}</button>`).join('');
  return `<details class="feat"${i === S.design?.openFeat || it.part.feats.length === 1 ? ' open' : ''} data-fi="${i}"><summary><b>${i + 1}. ${FEAT[f.t]}</b><small>${esc(PLANES[sk.pl].l)} · ${sk.ents.length} entit${sk.ents.length === 1 ? 'y' : 'ies'}</small>${i ? `<button class="lnk" data-pa="delfeat:${i}"${dis} title="Delete this feature">Delete</button>` : ''}</summary>
    ${sketchSVG(sk)}${rows.join('')}
    <div class="sub">Sketch</div>${sk.ents.map((e, j) => entHTML(i, j, e, dis)).join('') || '<div class="empty">No entities. Add one below.</div>'}
    <div class="adds">${adds}</div></details>`;
}
// Features of a part: each one a sketch on a plane and what is done with it.
export function partHTML(it) {
  const dis = locked() ? ' disabled' : '';
  return sec('Features', `<div class="hint">Like the SolidWorks FeatureManager: the first feature makes the body, later ones add to it or cut it. Sizes are in mm; sketch coordinates are measured from the part origin on the plane.</div>
    ${it.part.feats.map((f, i) => featHTML(it, f, i, dis)).join('')}
    <div class="adds"><button class="btn sm" data-pa="addfeat:extrude"${dis}>+ Extrude</button><button class="btn sm" data-pa="addfeat:cut"${dis}>+ Cut-Extrude</button><button class="btn sm" data-pa="addfeat:revolve"${dis}>+ Revolve</button></div>`);
}

function drvCalc(d) {
  if (d.mode === 'stop') return '';
  const u = d.k === 'lin' ? 'mm' : '°', rows = [];
  if (d.k === 'lin' || d.mode === 'osc' || d.mode === 'once') {
    const c = recipCycle(+d.A, +d.B, d.v, d.acc, d.dA, d.dB);
    rows.push(['Travel', `${nf(Math.abs(d.B - d.A), 1)} ${u}`], ['Time A → B', nf(c.move, 2) + ' s']);
    if (d.mode === 'recip' || d.mode === 'osc') rows.push(['Round-trip cycle', nf(c.cycle, 2) + ' s']);
  } else if (d.mode === 'cont') rows.push(['Time per revolution', d.v > 0 ? nf(360 / d.v, 2) + ' s' : '–']);
  return rows.length ? `<div class="calc">${rows.map(([a, b]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')}</div>` : '';
}
function drvHTML(d, key, dis, title) {
  const fs = DRV[d.k].filter(f => !f.show || f.show(d));
  return `<div class="drv"><div class="eh"><b>${esc(title)}</b>${key.startsWith('drv.') ? `<button class="lnk" data-pa="deldrv:${d.id}"${dis}>Remove</button>` : ''}</div>
    ${fs.map(f => f.opts ? `<div class="r"><label>${esc(f.l)}</label><select data-k="${key}.${f.k}"${dis}>${f.opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(d[f.k]) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`
    : nfield(`${key}.${f.k}`, f.l, d[f.k], f.u, dis)).join('')}${drvCalc(d)}</div>`;
}
// Motions whose part can no longer make them (a mate added since holds it): they are shown in red and skipped by Play.
export const blockedMotions = () => S.mode === 'design' ? (S.doc.drivers || []).filter(d => S.dof[d.part] && !motionFree(S.dof[d.part], d)) : [];
const sameMotion = (d, f) => d.k === f.k && Math.abs(Math.abs(d.ax[0] * f.axis[0] + d.ax[1] * f.axis[1] + d.ax[2] * f.axis[2]) - 1) < 1e-3;
export const dofText = (D) => !D ? '' : D.fixed ? 'Fixed' : D.n === 0 && D.moves ? 'Moves with the parts it is mated to' : D.n === 0 ? 'Fully defined' : `Under defined · ${D.n} DOF free`;
// Degrees of freedom of a part in the designer, and the motions (drivers) on them.
export function dofHTML(it) {
  const D = S.dof[it.id], dis = locked() ? ' disabled' : '';
  const mine = (S.doc.drivers || []).filter(d => d.part === it.id);
  let h;
  if (!D) h = '<div class="empty">Click Reset to see the degrees of freedom.</div>';
  else if (D.fixed) h = '<div class="dofst ok">Fixed: this part doesn\'t move. Other parts are mated to it.</div>';
  else if (D.n === 0 && D.moves) h = '<div class="dofst ok">Held by its mates to the parts it is mated to: it has no motion of its own, and moves when they move.</div>';
  else if (D.n === 0) h = '<div class="dofst ok">Fully defined: the mates constrain all 6 degrees of freedom, so this part can\'t move.</div>';
  else if (asmEnv()) h = `<div class="dofst">${D.n} of 6 degrees of freedom are still free. Add mates to fully define it, or leave them free and give them motion in the Library environment.</div>
    ${D.free.map(f => `<div class="dofr"><span>${esc(f.label || dofLabel(f))}</span></div>`).join('')}`;
  else h = `<div class="dofst">${D.n} of 6 degrees of freedom are still free. Mate them, or give a free motion a speed and limits with Add motion.</div>
    ${D.free.map((f, i) => { const has = mine.some(d => sameMotion(d, f)); return `<div class="dofr"><span>${esc(f.label || dofLabel(f))}</span>${has ? '<small>has a motion</small>' : `<button class="btn sm" data-pa="adddrv:${i}"${dis}>Add motion</button>`}</div>`; }).join('')}`;
  const blocked = new Set(blockedMotions().map(d => d.id));
  const drv = mine.map(d => (blocked.has(d.id) ? '<div class="dofst bad">This motion is no longer free: a mate holds the part in that direction, so Play leaves it out. Delete the mate, or Remove this motion.</div>' : '') + drvHTML(d, 'drv.' + d.id, dis, (d.k === 'lin' ? 'Linear motion · ' : 'Rotary motion · ') + dofLabel({ k: d.k, axis: d.ax, pt: d.pt }))).join('');
  return sec(`Degrees of Freedom${D && !D.fixed ? ` (${D.n})` : ''}`, h + drv);
}
// Overview of the component when nothing is selected in the designer.
const asmEnv = () => !!S.design && S.design.env === 'asm';
// What a part from the Part environment or a STEP file is: its file, its body and its volume.
export function cadHTML(it) {
  const s = getSrc(it.src), bs = bodiesOf(it.src), b = bs && bs[it.body || 0], err = errorOf(it.src);
  const rows = [['Made in', s ? (s.kind === 'step' ? 'STEP file' : 'Part environment') : 'Unknown'], ['File', s ? s.file || s.name : 'Not in this browser']];
  if (bs && bs.length > 1) rows.push(['Body', `${(it.body || 0) + 1} of ${bs.length}`]);
  if (b) rows.push(['Volume', nf(b.volume, 0) + ' mm³'], ['Size', b.bbox ? [0, 1, 2].map(i => nf(b.bbox[1][i] - b.bbox[0][i], 1)).join(' × ') + ' mm' : '–']);
  const ed = S.mode === 'design' && canEdit(it) ? `<div class="acts"><button class="btn" data-epart="${esc(it.id)}"${locked() ? ' disabled' : ''} title="Open this part in the Part environment; Back puts the changes in every copy">Edit Part</button></div>` : '';
  return sec('Part', `<div class="calc">${rows.map(([a, v]) => `<div><span>${esc(a)}</span><b>${esc(v)}</b></div>`).join('')}</div>${err ? `<div class="dofst bad">${esc(err)}</div>` : !b ? '<div class="empty">Building the part…</div>' : ''}${ed}`);
}
// A part modeled in the old Component Designer: what converting it gives.
const CONV = 'Convert it into a Part environment part: a real solid of the same shape, with faces to mate on, STEP export and the Part environment\'s features (Fillet, Chamfer, Hole, Pattern). Its mates and motions stay.';
export function legacyHTML(it) {
  return S.mode === 'design' ? sec('Old part', `<div class="dofst">Modeled in the old Component Designer. ${CONV}</div><div class="acts"><button class="btn" data-conv="${esc(it.id)}"${locked() ? ' disabled' : ''}>Convert</button></div>`) : '';
}
const legacyNote = () => { const n = legacyParts().length; return n ? sec('Old parts', `<div class="dofst">${n} part${n === 1 ? ' was' : 's were'} modeled in the old Component Designer. ${CONV}</div><div class="acts"><button class="btn" data-conv="all"${locked() ? ' disabled' : ''}>Convert all</button></div>`) : ''; };
// Overview of the assembly when nothing is selected in the Assembly environment.
function asmOverview() {
  const parts = S.doc.items, full = parts.filter(p => S.dof[p.id] && (S.dof[p.id].fixed || S.dof[p.id].n === 0)).length;
  return `<div class="hd"><h2>${esc(S.doc.title || 'Assembly1')}</h2><div>Assembly · ${parts.length} part${parts.length === 1 ? '' : 's'} · ${S.doc.mates.length} mate${S.doc.mates.length === 1 ? '' : 's'}${parts.length ? ` · ${full} of ${parts.length} fully defined` : ''}</div></div>
  ${parts.length ? sec('Parts', `<table><tbody>${parts.map(p => `<tr><td>${esc(p.name)}</td><td class="n">${esc(dofText(S.dof[p.id]))}</td></tr>`).join('')}</tbody></table>`) : ''}
  ${sec('How to build an assembly', `<ol class="steps"><li>Model a part in the <b>Part</b> environment and save it, or have a STEP file ready.</li><li>Click <b>Insert Components</b> and pick the part from the Part environment or a file. The first part is fixed, like the first part of a SolidWorks assembly. A STEP file with several bodies comes in as one part per body.</li><li>Click <b>Mate</b>, pick faces or round faces (their axes) on two parts and choose Coincident, Concentric, Distance and the other SolidWorks mates.</li><li>Each part shows how many degrees of freedom are still free. When the mates take all 6, it is fully defined.</li><li><b>Edit Part</b> on a part's panel opens it in the Part environment; Back puts the changes in every copy of it.</li><li><b>Save</b> writes an .asm.json file with the part files it uses; <b>Export STEP</b> writes the whole assembly as one STEP file.</li></ol>`)}`;
}
export function designerOverview() {
  if (asmEnv()) return asmOverview();
  const parts = S.doc.items, dv = S.doc.drivers || [];
  return `<div class="hd"><h2>${esc(S.doc.title || 'New component')}</h2><div>Library · ${parts.length} part${parts.length === 1 ? '' : 's'} · ${dv.length} motion${dv.length === 1 ? '' : 's'}</div></div>
  ${parts.length ? sec('Parts', `<table><tbody>${parts.map(p => `<tr><td>${esc(p.name)}</td><td class="n">${esc(dofText(S.dof[p.id]))}</td></tr>`).join('')}</tbody></table>`) : ''}
  ${legacyNote()}
  ${metaHTML()}
  ${sec('How to make a library component', `<ol class="steps"><li>Click <b>Open</b> for an assembly (.asm.json) or a STEP file. A STEP file with several bodies comes in as one part per body, where the file placed them, and the first one is fixed. <b>Insert Components</b> adds parts from the Part environment or files, and <b>Part Templates</b> on the left are simple parts modeled right here.</li><li>Click <b>Mate</b> (M) and pick faces or round faces (axes) on two parts, as in SolidWorks. <b>Edit Part</b> on a part's panel opens it in the Part environment.</li><li>Each part shows its degrees of freedom. With all 6 constrained it is <b>fully defined</b>. For a free one, click <b>Add motion</b> and set its limits, speed and acceleration.</li><li>Click <b>Play</b> to test the motion, then <b>Reset</b>.</li><li>Name the component in the box at the top and click <b>Save to Library</b>. It appears under My Components, with its part files, ready to drag into the line. Export Library writes the whole library as components.json.</li></ol>`)}`;
}
// What the component says about itself in the library, and the face it is mounted by.
function metaHTML() {
  const m = S.doc.meta || {}, dis = locked() ? ' disabled' : '';
  const cats = [...new Set(libList().map(c => c.meta && c.meta.cat).filter(Boolean))].sort();
  const row = (k, l, ph, extra = '') => `<div class="r"><label>${esc(l)}</label><input type="text" data-k="meta.${k}" value="${esc(m[k] || '')}" placeholder="${esc(ph)}"${dis}${extra}></div>`;
  const mp = S.doc.mount, mpart = mp && item(mp.part);
  const mount = mpart ? `<div class="dofst ok">Mounting face: ${esc(featShort(mp.f))} of ${esc(mpart.name)}. In the line the component stands on this face.</div><div class="acts"><button class="btn sm" data-pa="mountclear"${dis}>Clear</button></div>`
    : '<div class="dofst">No mounting face: the component stands on its lowest face. Right-click a flat face and choose Set as Mounting Face to choose the face it goes on by.</div>';
  return sec('Component Properties', `${row('cat', 'Category', 'e.g. Grippers', ' list="libcats"')}<datalist id="libcats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    ${row('maker', 'Manufacturer', 'e.g. SMC')}${row('pn', 'Part number', 'e.g. MXQ12-50')}${row('tags', 'Search tags', 'e.g. slide, pneumatic')}
    <div class="r meta"><label>Description</label><textarea data-k="meta.desc"${dis} placeholder="What it is and what it does">${esc(m.desc || '')}</textarea></div>${mount}`);
}
// A newer version of a placed component in the library: offer to bring this copy (or every copy) up to it.
function libUpdateHTML(it) {
  const e = it.lib && libGet(it.lib); if (!e || !e.v || (it.libv || 0) >= e.v) return '';
  const n = S.doc.items.filter(i => i.type === 'custom' && i.lib === it.lib && (i.libv || 0) < e.v).length;
  return sec('Library', `<div class="dofst">The library has a newer version of ${esc(e.name)} (version ${e.v}${it.libv ? `, this copy is version ${it.libv}` : ''}). Updating replaces its parts, mates and motions with the library's; its place in the line stays.</div>
    <div class="acts"><button class="btn" data-libupd="one"${locked() ? ' disabled' : ''}>Update this copy</button>${n > 1 ? `<button class="btn" data-libupd="all"${locked() ? ' disabled' : ''}>Update all ${n} copies</button>` : ''}</div>`);
}
// Motion settings of a designed component placed in the line (its own copy of the drivers).
export function customHTML(it) {
  const dis = locked() ? ' disabled' : '', dv = it.def.drivers;
  const pn = id => (it.def.items.find(p => p.id === id) || {}).name || 'part';
  return libUpdateHTML(it) + sec(`Motion (${dv.length})`, dv.length ? dv.map((d, i) => drvHTML(d, `cd.${i}`, dis, `${pn(d.part)} · ${dofLabel({ k: d.k, axis: d.ax, pt: d.pt })}`)).join('') + '<small class="h" style="display:block;padding:4px 12px">These settings belong to this copy. The library component stays as it is.</small>'
    : '<div class="empty">This component has no motion.</div>');
}

// A click on a part editor button. Returns true when it was one.
export function partAction(a) {
  if (a === 'mountclear') { if (locked()) return true; pushUndo(); delete S.doc.mount; changed(false); toast('Mounting face cleared'); return true; }
  const it = item(S.sel); if (!it || !a) return false;
  if (locked()) { toast('Simulation in progress. Click Reset (Home) to edit.'); return true; }
  const [cmd, x, y] = a.split(':');
  const feats = it.part && it.part.feats;
  if (cmd === 'adddrv') {
    const f = S.dof[it.id] && S.dof[it.id].free[+x]; if (!f) return true;
    pushUndo(); S.doc.drivers = S.doc.drivers || [];
    S.doc.drivers.push(newDriver(it.id, f.k, f.axis, f.pt));
    changed(false); toast(`Added a ${f.k === 'lin' ? 'linear' : 'rotary'} motion to ${it.name} · set its limits and speed, then Play`); return true;
  }
  if (cmd === 'deldrv') { pushUndo(); S.doc.drivers = (S.doc.drivers || []).filter(d => d.id !== x); changed(false); return true; }
  if (!feats) return false;
  pushUndo();
  if (cmd === 'addfeat') {
    const top = feats[0] && feats[0].t === 'extrude' ? (feats[0].dir === 'rev' ? 0 : feats[0].dir === 'mid' ? feats[0].d / 2 : feats[0].d) : 0;
    const sk = { pl: 'XY', off: x === 'revolve' ? 0 : top, ents: [x === 'revolve' ? { t: 'poly', pts: [[0, 0], [20, 0], [20, 60], [0, 60]] } : { t: 'circle', x: 0, y: 0, d: 20 }] };
    if (x === 'revolve') sk.pl = 'XZ';
    feats.push(x === 'extrude' ? { t: 'extrude', sk, d: 20, dir: 'fwd' } : x === 'cut' ? { t: 'cut', sk, end: 'blind', d: 10, dir: 'fwd' } : { t: 'revolve', sk, ang: 360 });
    S.design && (S.design.openFeat = feats.length - 1);
  } else if (cmd === 'delfeat') feats.splice(+x, 1);
  else if (cmd === 'addent') {
    const D = ENT[y], e = { t: y };
    if (y === 'poly') e.pts = [[0, 0], [40, 0], [40, 20], [0, 30]];
    else for (const [f] of D.f) e[f] = { w: 40, h: 30, d: 20, n: 6, l: 30, r: 0 }[f] ?? 0;
    if (y === 'slot') e.w = 12;
    feats[+x].sk.ents.push(e); S.design && (S.design.openFeat = +x);
  } else if (cmd === 'delent') { feats[+x].sk.ents.splice(+y, 1); S.design && (S.design.openFeat = +x); }
  else return false;
  it.part = fixPart(it.part); changed(); return true;
}

// A field of the part editor or a motion changed. Returns true when the key was one of ours.
export function applyPartField(it, el) {
  const k = el.dataset.k, v = el.value;
  let m;
  if ((m = /^f\.(\d+)\.(\w+)$/.exec(k)) && it.part) {
    const f = it.part.feats[+m[1]], key = m[2]; if (!f) return true;
    let val = v;
    if (['off', 'd', 'ang'].includes(key)) { val = num(v); if (val === null) { toast('Invalid value'); return true; } }
    const cur = key === 'pl' || key === 'off' ? f.sk[key] : f[key];
    if (cur === val) return true;
    pushUndo(); if (key === 'pl' || key === 'off') f.sk[key] = val; else f[key] = val;
    if (S.design) S.design.openFeat = +m[1];
    it.part = fixPart(it.part); changed(); return true;
  }
  if ((m = /^e\.(\d+)\.(\d+)\.(\w+)$/.exec(k)) && it.part) {
    const f = it.part.feats[+m[1]], e = f && f.sk.ents[+m[2]], key = m[3]; if (!e) return true;
    let val;
    if (key === 'pts') {
      val = v.split(/[\n;]+/).map(s => s.trim()).filter(Boolean).map(s => s.split(/[\s,]+/).map(num)).filter(p => p.length === 2 && p.every(x => x !== null));
      if (val.length < 3) { toast('A polyline needs at least 3 points, each as u, v'); return true; }
    } else { val = num(v); if (val === null) { toast('Invalid value'); return true; } }
    if (JSON.stringify(e[key]) === JSON.stringify(val)) return true;
    pushUndo(); e[key] = val; if (S.design) S.design.openFeat = +m[1];
    it.part = fixPart(it.part); changed(); return true;
  }
  if ((m = /^(drv|cd)\.([\w-]+)\.(\w+)$/.exec(k))) {
    const d = m[1] === 'drv' ? (S.doc.drivers || []).find(x => x.id === m[2]) : it.def && it.def.drivers[+m[2]];
    const f = d && DRV[d.k].find(x => x.k === m[3]); if (!f) return true;
    let val = v;
    if (f.opts) val = f.num ? +v : v;
    else { val = num(v); if (val === null) { toast('Invalid value'); return true; } if (f.min != null && val < f.min) { val = f.min; toast(`${f.l} minimum is ${f.min} ${f.u}`); } }
    if (d[f.k] === val) return true;
    pushUndo(); d[f.k] = val; changed(m[1] === 'cd'); return true;
  }
  return false;
}
