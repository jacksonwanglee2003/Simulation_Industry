// Property panel: shows and edits the selected item, the assembly tree and the shortcuts list.
import { S, undoS } from '../core/state.js';
import { $, $$, V3, esc, nf, numStr } from '../core/util.js';
import { attachTo, canHost, detach, dropAtt, grpLabel, inMate, reseatAfter, seatState, setFixed } from '../document/assembly.js';
import { del, dup, toggleCsys, toggleHidden, turnOnBelt } from '../document/edit.js';
import { carry, changed, lockMsg, persist, pushUndo } from '../document/lifecycle.js';
import { T, cur, hostName, item, locked } from '../document/query.js';
import { D2R, TYPES, fixMeta, kindOpts } from '../equipment/catalog.js';
import { libGet, libUseSrcs } from '../document/library.js';
import { dofMap } from '../mates/dof.js';
import { MATE } from '../mates/types.js';
import { indexCycle, recipCycle } from '../simulation/kinematics.js';
import { opticsCalc } from '../simulation/vision.js';
import { sensing, sensorHost } from '../simulation/sensors.js';
import { sensorValueText } from '../simulation/stats.js';
import { sKind } from '../equipment/kinds.js';
import { DRIVEN, driveOf, effP, isDrivePart, isMotor, partReport } from '../simulation/drive.js';
import { controlRows } from '../simulation/control.js';
import { world } from '../viewport/scene.js';
import { select } from '../viewport/selection.js';
import { menuAt } from './context-menu.js';
import { subById, subItems, subLabel } from '../mates/sub.js';
import { matesOfItem, setFlexible, toggleSupMate } from '../document/subasm.js';
import { toast } from './dialogs.js';
import { eqIcon, eqKey } from './icons.js';
import { subLibBtn } from './library.js';
import { updateSubFromLib } from '../document/lib-asm.js';
import { M_setType, clearSlot, delMate, mateCancel, mateOK, matePreview, openMate, setMateTab } from './mate-manager.js';
import { mateHTML, mateLine } from './mate-pane.js';
import { movePmHTML } from './move-pm.js';
import { interfHTML } from './interfere-pm.js';
import { patHTML } from './pattern-pm.js';
import { atoolHTML } from './asm-tools.js';
import { init as initLogic, logicHTML } from './logic-pm.js';
import { init as initStats, refreshStats, statsHTML } from './stats.js';
import { throughCamera } from '../viewport/views.js';
import { ui as uiRibbon } from './ribbon.js';
import { measHTML } from './measure-pm.js';
import { applyPartField, cadHTML, customHTML, designerOverview, dofHTML, dofText, legacyHTML, partAction, partHTML } from './part-editor.js';

export const sec = (t, h) => `<div class="sec"><h4>${esc(t)}</h4>${h}</div>`;
function fieldHTML(it, f) {
  const k = 'p.' + f.k, v = it.p[f.k], dis = locked() ? ' disabled' : '', al = ` aria-label="${esc(f.l + (f.u ? ` (${f.u})` : ''))}"`;
  if (f.color) return `<div class="r"><label>${esc(f.l)}</label><input type="color" data-k="${k}" value="${esc(v)}"${al}${dis}></div>`;
  // an option for some kinds only (a camera's Trigger Every period, Each product that passes) shows for those, or when chosen
  if (f.opts) return `<div class="r"><label>${esc(f.l)}</label><select data-k="${k}"${al}${dis}>${f.opts.filter(o => !o[2] || o[2].includes(it.p.kind) || String(o[0]) === String(v)).map(([ov, ol]) => `<option value="${esc(ov)}"${String(ov) === String(v) ? ' selected' : ''}>${esc(ol)}</option>`).join('')}</select></div>`;
  return `<div class="r"><label>${esc(f.l)}</label><div class="u"><input type="text" inputmode="decimal" data-k="${k}" value="${esc(numStr(v))}"${al}${dis}><span>${esc(f.u || '')}</span></div>${f.hint ? `<small class="h">${esc(f.hint)}</small>` : ''}</div>`;
}
function calcHTML(it) {
  // the speeds of a conveyor, axis or table with Drive 'motor' come from its motor (the rows below use them)
  const p = DRIVEN.includes(it.type) ? effP(S.doc.items, it) : it.p, rows = [];
  if (DRIVEN.includes(it.type)) rows.push(...driveRows(it));
  if (isDrivePart(it)) rows.push(...partRows(it));
  if (it.type === 'linear') {
    const lim = Math.max(0, (p.L - p.Lc) / 2);
    rows.push(['Maximum stroke', `${nf(2 * lim)} mm (±${nf(lim)})`]);
    if (Math.abs(p.A) > lim || Math.abs(p.B) > lim) rows.push(['Note', 'A or B is past the travel limit and was clamped']);
    if (p.mode !== 'stop') { const c = recipCycle(Math.max(-lim, Math.min(lim, p.A)), Math.max(-lim, Math.min(lim, p.B)), p.v, p.acc, p.dA, p.dB); rows.push(['Time A → B', nf(c.move, 2) + ' s']); if (p.mode === 'recip') rows.push(['Round-trip cycle', nf(c.cycle, 2) + ' s']); }
  } else if (it.type === 'rotary') {
    if (p.mode === 'index') { const c = indexCycle(p); rows.push(['Index move time', nf(c.move, 2) + ' s'], ['Index cycle', nf(c.cycle, 2) + ' s'], ['Indexes per minute', nf(60 / c.cycle, 1)]); }
    else if (p.mode === 'cont') rows.push(['Time per revolution', p.w > 0 ? nf(360 / p.w, 2) + ' s' : '–']);
    else if (p.mode === 'osc') { const c = recipCycle(p.A, p.B, p.w, p.acc, p.dwell, p.dwell); rows.push(['Time A → B', nf(c.move, 2) + ' s'], ['Round-trip cycle', nf(c.cycle, 2) + ' s']); }
  } else if (it.type === 'conveyor') {
    rows.push(['Time to travel the belt', p.v > 0 ? nf(p.L / p.v, 2) + ' s' : '–']);
    if (p.feed > 0) rows.push(['Feed rate', nf(60 / p.feed, 1) + ' products/min'], ['Product spacing', nf(p.v * p.feed) + ' mm']);
  }
  if (it.type === 'camera') {
    const o = opticsCalc(p), mm = x => nf(x, x < 0.01 ? 4 : x < 1 ? 3 : 2);
    rows.push(['Sensor', p.kind === 'line' ? `${nf(o.sensor[0], 1)} mm line (${nf(p.resX)} px)` : `${nf(o.sensor[0], 1)} × ${nf(o.sensor[1], 1)} mm`]);
    rows.push(['Resolution', p.kind === 'line' ? `${mm(o.mmPerPx)} mm/px across` : `${mm(o.mmPerPx)} × ${mm(o.mmPerPxY)} mm/px`]);
    rows.push(o.focal == null ? ['Lens', `telecentric, magnification ${nf(o.magnification, 3)}×`] : ['Lens', `≈ ${nf(o.focal, 1)} mm focal length (use ${o.focalStd} mm)`]);
    if (p.kind === 'line') rows.push(['Square pixels at 100 mm/s', `${nf(o.lineRateAt100)} lines/s (max ${nf(o.lineRateMax)})`]);
  }
  if (it.type === 'sensor') rows.push(...sensingRows(it));
  rows.push(...controlRows(S.doc.items, it)); // a PLC's I/O and an IPC's ports against the line (simulation/control.js)
  if (!rows.length) return '';
  return `<div class="calc">${rows.map(([a, b]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')}</div>`;
}
// Drive rows (round 9, simulation/drive.js): a conveyor, axis or table with Drive 'motor': what drives it (or why
// nothing does: ⚠), the total ratio and efficiency, the motor and output speeds, its own speed and the output torque.
const rpm = x => x == null ? '–' : `${nf(x, x < 10 ? 2 : 1)} rpm`, nm = x => x == null ? '–' : `${nf(x, x < 10 ? 3 : 1)} Nm`;
const warnRows = ws => ws.map(w => ['Warning', '⚠ ' + w]);
function driveRows(it) {
  const d = driveOf(S.doc.items, it); if (!d) return [];
  if (d.status !== 'ok') return [['Driven by', '⚠ ' + d.message]];
  return [['Driven by', (S.doc.items.find(i => i.id === d.motor) || {}).name || '–'], ['Total ratio', `i = ${nf(d.ratio, 3)} (η ${nf(d.efficiency * 100, 1)} %)`],
    ['Motor speed', rpm(d.motorRpm)], ['Output speed', rpm(d.outRpm)],
    [it.type === 'conveyor' ? 'Belt speed' : it.type === 'linear' ? 'Speed' : 'Rotation speed', `${nf(d.speed, 2)} ${d.unit}`], ['Output torque', nm(d.outTorque)], ...warnRows(d.warnings)];
}
// A motor's or gearbox's rows: its data (frame, speeds, torques, steps, stages, efficiency), what it drives and the
// output speed and torque of its chain (– when the chain is not ok: the message says why).
function partRows(it) {
  const d = partReport(S.doc.items, it), rows = [], E = d.drives && S.doc.items.find(i => i.id === d.drives);
  if (isMotor(it)) {
    if (d.kind === 'ac') rows.push(['Frame', `IEC ${d.frame}`], ['Synchronous speed', rpm(d.syncRpm)], ['Rated speed', `${rpm(d.ratedRpm)} at ${nf(+it.p.hz)} Hz`], ['Slip', `${rpm(d.slip)} (${nf(100 * d.slip / (6000 / +it.p.poles), 1)} % at 50 Hz)`], ['Rated torque', nm(d.ratedTorque)], ['Speed', rpm(d.rpm)]);
    else if (d.kind === 'step') rows.push(['Steps per revolution', `${d.stepsPerRev} × ${nf(+it.p.ms)} microsteps = ${nf(d.stepsPerRev * +it.p.ms)}`], ['Speed', rpm(d.rpm)], ['Holding torque', nm(d.ratedTorque)], ['Torque at this speed', nm(d.torque)]);
    else rows.push(['Rated torque', `${nm(d.ratedTorque)} at ${rpm(d.ratedRpm)}`], ['Speed', rpm(d.rpm)]);
  } else {
    rows.push(['Stages', String(d.stages)], ['Efficiency', `${nf(d.efficiency * 100, 1)} %${+it.p.eff > 0 ? ` (typical ${nf(d.typicalEfficiency * 100, 1)} %)` : ''}`], ['Rated output torque', nm(d.ratedTorque)]);
    if (d.kind === 'worm') rows.push(['Self-locking', d.selfLocking ? 'Yes (statically, from 60:1)' : 'No']);
    rows.push(['Input speed', rpm(d.inRpm)]);
  }
  const st = { driving: '', idle: ' (its Drive is set here: it does not drive)', free: '' }[d.status];
  rows.push(['Drives', E ? E.name + (st ?? '') : '–']);
  if (d.message) rows.push(['Chain', '⚠ ' + d.message]);
  rows.push(['Output speed', rpm(d.outRpm)], ['Output torque', nm(d.outTorque)], ...warnRows(d.warnings));
  return rows;
}
// What a sensor's settings mean (sensors.js sensing): rated and assured distance, the reach on aluminium, the measuring
// range and resolution, the beams of a light curtain, mm per pulse, the conveyor or cylinder it reads.
function sensingRows(it) {
  const host = sensorHost(S.doc.items, it), o = sensing(it.p, host), rows = [], k = o.kind;
  if (o.beam != null) rows.push([k === 'fork' ? 'Slot' : 'Beam', `${nf(o.beam)} mm`]);
  if (o.Sn != null) rows.push(['Sensing distance Sn', `${nf(o.Sn, 1)} mm${k === 'ind' ? ' (steel)' : ''}`]);
  if (o.Sa != null) rows.push(['Assured distance Sa', `${nf(o.Sa, 2)} mm`]);
  if (o.onAlu != null) rows.push(['On aluminium', `${nf(o.onAlu, 2)} mm`]);
  if (k === 'cap' && o.factors) rows.push(['Reach by material', `card ${nf(o.Sn * o.factors.card, 1)} · plastic ${nf(o.Sn * o.factors.plastic, 1)} · glass ${nf(o.Sn * o.factors.glass, 1)} · metal ${nf(o.Sn, 1)} mm`]);
  if (o.range) rows.push(['Measuring range', `${nf(o.range[0])}–${nf(o.range[1])} mm`]);
  if (o.beams != null) rows.push(['Beams', `${o.beams}`]);
  if (o.resolution != null) rows.push(['Resolution', `${nf(o.resolution, 2)} mm`]);
  if (o.mmPerPulse != null) rows.push(['Per pulse', `${nf(o.mmPerPulse, 4)} mm`]);
  if (o.contact != null) rows.push(['Contact zone', `${nf(o.contact)} mm in front of the roller`]);
  if (k === 'encoder' || k === 'cylsw') rows.push([k === 'encoder' ? 'Conveyor' : 'Cylinder', host ? host.name : k === 'encoder' ? 'none: mount it on a conveyor (Moves with)' : 'none: mount it on a cylinder (Moves with)']);
  return rows;
}
// The live state of a sensor: a photo eye (NO, no delays: its output is its beam) as before, Beam ON (blocked) / OFF (clear); every other one what it
// detects or measures, its output and its count.
function sensorLive(it) {
  const st = world.sens.get(it.id), k = sKind(it.p), n = st ? st.n : 0, on = !!(st && st.on), det = !!(st && st.det);
  if (['retro', 'thru', 'fiber', 'fork'].includes(k) && it.p.out !== 'nc' && !(+it.p.ton > 0) && !(+it.p.toff > 0)) return ` · Beam ${on ? 'ON (blocked)' : 'OFF (clear)'} · Count ${n}`;
  const out = ` · Output ${on ? 'ON' : 'OFF'}`;
  if (k === 'encoder') return ` · Position ${nf(st && st.position || 0, 1)} mm · ${st && st.pulses || 0} pulses${out} · Output pulses ${n}`;
  const v = st && st.value != null ? sensorValueText(k, st.value, st.beams) : '';
  const what = k === 'cylsw' ? (det ? `At ${it.p.at === 'A' ? 'A' : 'B'}` : `Not at ${it.p.at === 'A' ? 'A' : 'B'}`)
    : k === 'ultra' || k === 'laser' ? `Distance ${v || '– (nothing in range)'}`
    : k === 'color' ? `${det ? 'Detecting' : 'Clear'}${v ? ` · Colour ${v}` : ''}`
    : k === 'curtain' ? (v ? `Blocked: highest beam ${v}` : 'Clear')
    : det ? 'Detecting' : 'Clear';
  return ` · ${what}${out} · Count ${n}`;
}
function liveText(it) {
  const r = world.rt.get(it.id); if (!r) return '';
  const g = r.g.getWorldPosition(new V3());
  let s = `World position: X ${nf(g.x)} · Y ${nf(g.y)} · Z ${nf(g.z)} mm`;
  if (it.type === 'linear') s += ` · Carriage ${nf(r.mov.axis === 'z' ? r.mov.car.position.z - r.mov.z0 : r.mov.car.position.x, 1)} mm`;
  if (it.type === 'rotary') s += ` · Angle ${nf(((r.mov.rot.rotation.z / D2R) % 360 + 360) % 360, 1)}°`;
  if (it.type === 'conveyor') s += ` · Carrying ${world.children(it.id).filter(c => c.type === 'product').length} products`;
  if (it.type === 'sensor') s += sensorLive(it);
  if (it.type === 'camera' && (it.p.trig !== 'off' || world.cams.has(it.id))) { const st = world.cams.get(it.id); s += ` · Inspections ${st ? st.n : 0}${st && st.n ? ` (whole ${st.full}, partly ${st.partial}, missed ${st.missed}; last ${st.result === 'none' ? 'no product' : st.result})` : ''}`; }
  if (it.type === 'pusher') s += ` · Fired ${world.pushN.get(it.id) || 0}× · Paddle ${nf(world.pushY(it), 0)} mm`;
  return s;
}
export function livePos() { const el = $('#live'), it = cur(); if (el && it) el.textContent = liveText(it); const pf = $$('#pane [data-k^="pos."]'); if (it && pf.length && !pf.some(f => f === document.activeElement)) pf.forEach(f => f.value = numStr(it.pos[+f.dataset.k.slice(4)])); }
function propHTML() {
  if (S.mate) return mateHTML();
  if (S.pm === 'logic' && S.mode === 'line') return logicHTML();
  if (S.pm === 'stats' && S.mode === 'line') return statsHTML();
  if (S.mc && S.mode === 'design') return movePmHTML();
  if (S.idf && S.mode === 'design') return interfHTML();
  if (S.pat && S.mode === 'design') return patHTML();
  if (S.atool && S.mode === 'design') return atoolHTML();
  if (S.meas) return measHTML();
  const it = cur(), lockNote = locked() ? `<div class="lock">Fields are locked while the simulation runs. Click <b>Reset</b> (Home) to edit. The system goes back to where it was before the run.</div>` : '';
  if (!it && S.mode === 'design') return designerOverview() + lockNote;
  if (!it) {
    const cnt = {}; for (const i of S.doc.items) if (!i.spawned) cnt[i.type] = (cnt[i.type] || 0) + 1;
    const prods = S.doc.items.filter(i => i.spawned).length;
    const bad = S.doc.mates.filter(m => S.mres[m.id] && !S.mres[m.id].ok).length;
    return `<div class="hd"><h2>${esc(S.doc.title || 'Untitled system')}</h2><div>${S.doc.items.length ? 'Click a component to see and edit its properties' : 'No components yet'}</div></div>${lockNote}
    ${S.doc.items.length ? sec('Components', `<table><tbody>${Object.entries(cnt).map(([t, n]) => `<tr><td>${esc(TYPES[t].label)}</td><td class="n">${n}</td></tr>`).join('')}<tr><td>Mates</td><td class="n">${S.doc.mates.length}${bad && !locked() ? ` <b class="bad">(${bad} not satisfied)</b>` : ''}</td></tr><tr><td>Fixed</td><td class="n">${S.doc.items.filter(i => i.fixed).length}</td></tr>${locked() ? `<tr><td>Products fed</td><td class="n" data-ov="fed">${world.spawnN}</td></tr><tr><td>Products in the system</td><td class="n" data-ov="prods">${prods}</td></tr>` : ''}</tbody></table>`) : ''}
    ${sec('Getting Started', `<ol class="steps"><li>Drag components from the library into the viewport. Drop one on the top of a conveyor, rotary table, carriage or base and it is mounted there with a Coincident mate (SmartMate).</li><li>Drag a component to move it. Like SolidWorks, it moves in the plane that faces you: from above it slides on X and Y, from the front it moves on X and Z, from the side on Y and Z. Turn the view to reach the axis you need, or use the Move tool (W) for one axis at a time.</li><li>Right-click a component to <b>Fix</b> or <b>Float</b> it. A fixed product on a conveyor stays put and stops the products behind it.</li><li>Click <b>Mate</b> (M) and select faces or axes on two components. Under <b>Standard Mates</b> choose Coincident, Parallel, Perpendicular, Concentric, Distance, Angle or Lock. Under <b>Advanced Mates</b> choose Profile Center, Symmetric, Width, Linear/Linear Coupler, Limit Distance or Limit Angle, and under <b>Mechanical Mates</b> Hinge, Slot, Gear, Rack Pinion or Screw. Click OK. The first selection moves to the second and moves with it in the simulation.</li><li>Set speeds, strokes and index angles in the Properties panel and press Enter after each value.</li><li>Click <b>Play</b> (Space) to simulate and <b>Reset</b> (Home) to go back.</li></ol>`)}
    ${sec('Shortcuts', `<div class="keys"><span><kbd>V</kbd> <kbd>W</kbd> <kbd>E</kbd></span><span>Select · Move · Rotate</span><span>Right-click</span><span>Menu: Fix, Float, Mate, Delete</span><span><kbd>M</kbd> <kbd>U</kbd></span><span>Mate · Detach from assembly</span><span><kbd>Enter</kbd> <kbd>Esc</kbd></span><span>OK · Cancel while creating a mate</span><span><kbd>Space</kbd> <kbd>Home</kbd></span><span>Play or pause · Reset</span><span><kbd>R</kbd></span><span>Rotate 15° about the vertical axis (Shift+R the other way)</span><span><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd></span><span>Move 10 mm (Shift: 1 mm)</span><span><kbd>PgUp</kbd> <kbd>PgDn</kbd></span><span>Raise or lower 10 mm</span><span><kbd>Ctrl</kbd>+<kbd>Z</kbd></span><span>Undo (Ctrl+Y to redo)</span><span><kbd>Ctrl</kbd>+<kbd>D</kbd> <kbd>Del</kbd></span><span>Copy · Delete the selected component (with what is mounted on it)</span><span><kbd>F</kbd> <kbd>1</kbd>–<kbd>4</kbd></span><span>Zoom to Fit · standard views</span><span>Mouse</span><span>Drag empty space to orbit. Right-drag or middle-drag to pan: the point you grab stays under the cursor. Scroll to zoom toward the cursor</span></div>`)}`;
  }
  const Ty = T(it), dis = locked() ? ' disabled' : '';
  const hosts = S.doc.items.filter(h => canHost(h.id, it) && !h.spawned);
  const txt = (k, l, v, extra = '') => `<div class="r"><label>${esc(l)}</label><input type="text" data-k="${k}" value="${esc(v)}" aria-label="${esc(l)}"${dis}${extra}></div>`;
  // X, Y and Z fields with a colored axis tag in front (red, green, blue), under a small caption
  const n3 = (a, cap, u) => `<div class="r3h">${cap} (${u})</div><div class="r3 xyz">${[0, 1, 2].map(i => `<div><label class="xt" title="${cap} ${'XYZ'[i]} (${u})">${'XYZ'[i]}</label><input type="text" inputmode="decimal" data-k="${a}.${i}" value="${numStr(it[a][i])}" aria-label="${cap} ${'XYZ'[i]} (${u})"${dis}></div>`).join('')}</div>`;
  const grp = (title, fs) => { const v = fs.filter(f => !f.show || f.show(it.p)); return v.length ? sec(title, v.map(f => fieldHTML(it, f)).join('')) : ''; };
  const myMates = S.doc.mates.filter(m => inMate(m, it.id));
  const pl = h => `${esc(h.name)} · ${esc(grpLabel(h, it.parent && it.parent.id === h.id ? it.parent.mount : T(h).mount || 'body'))}`;
  const dt = S.mode === 'design' && !S.doc.mates.some(m => inMate(m, it.id) && S.mres[m.id] && S.mres[m.id].why === 'conflict') && dofText(S.dof[it.id]);
  const st = defState(it, defMap()[it.id]);
  return `<div class="hd"><h2>${mark(st)} ${esc(it.name)}</h2><div>${dt ? esc(dt) + ' · ' : ''}${esc(Ty.label)}${it.brand || it.model ? ' · ' + esc([it.brand, it.model].filter(Boolean).join(' ')) : ''} · moves with ${esc(hostName(it))} · <span id="defst">${esc(st.text)}</span></div></div>${lockNote}
  ${sec('Information', txt('name', 'Name', it.name) + txt('brand', 'Manufacturer', it.brand, ' list="brands"') + txt('model', 'Model', it.model) + `<div class="r"><label>Color</label><input type="color" data-k="color" value="${esc(it.color)}" aria-label="Color"${dis}></div>`)}
  ${sec('Position and Assembly', `${S.mode === 'design' ? '' : `<div class="r"><label>Moves with</label><select data-k="parent" aria-label="Moves with"${dis}><option value="">Ground (stationary)</option>${hosts.map(h => h.type === 'custom' ? h.def.items.map(p => `<option value="${h.id}|p:${p.id}"${it.parent && it.parent.id === h.id && it.parent.mount === 'p:' + p.id ? ' selected' : ''}>${esc(h.name)} · part ${esc(p.name)}</option>`).join('') : `<option value="${h.id}"${it.parent && it.parent.id === h.id ? ' selected' : ''}>${pl(h)}</option>`).join('')}</select></div>`}
    <div class="r"><label>Fixed</label><label class="ck"><input type="checkbox" data-k="fixed"${it.fixed ? ' checked' : ''}${dis}> ${it.type === 'product' ? 'Held in place, conveyors don\'t carry it' : 'Can\'t be dragged'}</label></div>
    <div class="r"><label>Coordinate system</label>${csysBtn(it, 'Show')}</div>
    <div style="padding:2px 12px 2px;font-size:var(--fs-sm);color:var(--muted)">${it.parent ? 'Coordinates relative to the ' + esc(hostName(it).toLowerCase()) : 'Coordinates relative to the ground origin'}</div>${n3('pos', 'Position', 'mm')}${n3('rot', 'Rotation', '°')}
    <div class="calc"><p id="live" style="margin:0">${esc(liveText(it))}</p></div>`)}
  ${sec(`Mates (${myMates.length})`, (myMates.length ? myMates.map(m => mateLine(m, true)).join('') : '<div class="empty">None yet. Click Mate… to assemble it with another component.</div>'))}
  ${(it.type === 'part' || it.type === 'cad') && S.mode === 'design' ? dofHTML(it) : ''}
  ${it.type === 'part' ? partHTML(it) + legacyHTML(it) : ''}
  ${it.type === 'cad' ? cadHTML(it) : ''}
  ${it.type === 'custom' ? customHTML(it) : ''}
  ${it.type === 'camera' ? grp('Camera and Optics', Ty.size).replace(/<\/div>$/, calcHTML(it) + '</div>') : it.type === 'sensor' ? grp('Sensor', Ty.size).replace(/<\/div>$/, calcHTML(it) + '</div>') : Ty.motion.length ? grp(it.type === 'part' || it.type === 'cad' ? 'Appearance' : 'Dimensions', Ty.size) : grp(it.type === 'part' || it.type === 'cad' ? 'Appearance' : 'Dimensions', Ty.size).replace(/<\/div>$/, calcHTML(it) + '</div>') /* a type with no Motion fields (gearbox, PLC, IPC) shows its calc rows here */}
  ${Ty.motion.length ? grp('Motion', Ty.motion).replace(/<\/div>$/, calcHTML(it) + '</div>') : ''}
  ${Ty.feed ? grp('Product Feeder', Ty.feed) : ''}
  ${Ty.insp ? grp(it.type === 'sensor' ? 'Output' : 'Inspection', Ty.insp) : ''}
  ${it.type === 'camera' ? `<div class="acts"><button class="btn" id="pThru" title="Look out of this camera: its pose, along its axis, its field of view (a standard view, F or 1-4, leaves it)">View Through Camera</button></div>` : ''}
  <div class="acts"><button class="btn" id="pMate"${dis}>Mate…</button><button class="btn" id="pFix"${dis}>${it.fixed ? 'Float' : 'Fix'}</button>${it.parent || myMates.length ? `<button class="btn" id="pDetach"${dis}>Detach</button>` : ''}<button class="btn" id="pDup"${dis}>Copy</button><button class="btn dan" id="pDel"${dis}>Delete</button></div>`;
}
// Constraint state per component. In the part designer the count comes from S.dof, which counts every
// mate of the part with the other parts held (so a part counts as defined whichever side of a mate it was picked on).
export function defMap() {
  const D = dofMap(world, S.doc, S.mres);
  if (S.mode !== 'design') return D;
  for (const it of S.doc.items) {
    const d = D[it.id] || (D[it.id] = {}), f = S.dof && S.dof[it.id];
    if (f && Number.isFinite(f.moves ?? f.n)) d.dof = f.moves ?? f.n; // the tree marks count how the part can move in the assembly
    d.over = S.doc.mates.some(m => inMate(m, it.id) && S.mres[m.id] && !S.mres[m.id].ok && S.mres[m.id].why === 'conflict');
  }
  return D;
}
// SolidWorks-style constraint state of a component from its degrees of freedom (see mates/dof.js).
export function defState(it, d) {
  if (it.fixed) return { m: 'f', k: 'fixed', text: 'fixed', tip: 'Fixed in place' };
  if (d && d.over) return { m: '+', k: 'over', text: 'over defined', tip: 'Over defined: one of its mates can\'t be satisfied' };
  if (d && d.dof === 0) return { m: 'f', k: 'full', text: 'fully defined', tip: 'Fully defined: its mates remove all 6 degrees of freedom' };
  const n = d ? d.dof : 6;
  return { m: '-', k: 'under', text: n === 6 ? 'floating, 6 degrees of freedom free' : `under defined, ${n} of 6 degrees of freedom free`, tip: n === 6 ? 'Floating: no mates hold it, all 6 degrees of freedom are free' : `Under defined: ${n} of 6 degrees of freedom are still free` };
}
const mark = st => `<span class="fx ${st.k}" data-def="${st.k}" title="${esc(st.tip)}">(${st.m})</span>`;
const AXES_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 13V3M3 13h10M3 13l6-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const csysBtn = (it, label) => `<button class="axb${it.csys ? ' on' : ''}" data-csys="${it.id}" aria-pressed="${it.csys ? 'true' : 'false'}" title="${it.csys ? 'Hide' : 'Show'} the coordinate system of ${esc(it.name)} (X red, Y green, Z blue)">${AXES_ICON}${label ? `<span>${it.csys ? 'Shown' : 'Hidden'}</span>` : ''}</button>`;
// Eye (Hide/Show) and lock (Fix/Float) buttons at the end of a tree row, as in the scene trees of industrial simulators.
const EYE = '<svg class="i" viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg class="i" viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" opacity=".45"/><path d="M4 20L20 4"/></svg>';
const LOCK = '<svg class="i" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/></svg>';
const UNLOCK = '<svg class="i" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 017.6-1.7"/></svg>';
const rowBtns = it => `<button class="rv eyeb${it.hidden ? ' on' : ''}" data-hide="${it.id}" aria-pressed="${it.hidden ? 'true' : 'false'}" title="${it.hidden ? 'Show' : 'Hide'} ${esc(it.name)}">${it.hidden ? EYE_OFF : EYE}</button><button class="rv lockb${it.fixed ? ' on' : ''}" data-lock="${it.id}" aria-pressed="${it.fixed ? 'true' : 'false'}" title="${it.fixed ? 'Fixed. Click to float' : 'Floating. Click to fix'} ${esc(it.name)}">${it.fixed ? LOCK : UNLOCK}</button>`;
// View Mates: the components whose mates folder is open in the tree
const viewMates = new Set();
const SUPST = { m: 's', k: 'sup', tip: 'Suppressed: left out of the assembly (not shown, not mated, not exported). Right-click and choose Unsuppress.' };
function treeHTML() {
  if (!S.doc.items.length) return '<div class="empty">No components yet</div>';
  const rows = [], D = defMap(), dsg = S.mode === 'design';
  const walk = (it, d) => {
    const kids = world.children(it.id), mm = dsg ? matesOfItem(it.id) : [], vm = viewMates.has(it.id);
    rows.push(`<div class="tr${it.id === S.sel ? ' on' : ''}${it.hidden || it.sup ? ' hid' : ''}" data-id="${it.id}" style="padding-left:${12 + d * 16}px"${it.sup ? ' title="Suppressed. Right-click and choose Unsuppress."' : it.hidden ? ' title="Hidden. Click the eye or right-click and choose Show Component."' : ''}><span class="tw">${kids.length ? '▾' : ''}</span>${mark(it.sup ? SUPST : defState(it, D[it.id]))}<span class="tic">${eqIcon(eqKey(it))}</span><b>${esc(it.name)}</b><i>${esc(T(it).label)}${it.sup ? ' · suppressed' : ''}</i>${it.parent ? `<small>${esc(grpLabel(item(it.parent.id), it.parent.mount))}</small>` : ''}${mm.length ? `<button class="rv vmb${vm ? ' on' : ''}" data-vm="${it.id}" title="View Mates: ${vm ? 'hide' : 'show'} the ${mm.length} mate${mm.length > 1 ? 's' : ''} of ${esc(it.name)}">${mm.length}</button>` : ''}${csysBtn(it)}${rowBtns(it)}</div>`);
    if (vm) rows.push(`<div class="vmates" style="padding-left:${28 + d * 16}px">${mm.map(m => mateLine(m, true)).join('')}</div>`);
    for (const k of kids) walk(k, d + 1);
  };
  // a sub-assembly is one node, its components under it (SolidWorks' FeatureManager tree)
  const subRow = s => {
    const its = subItems(S.doc, s.id), a = its.find(i => !i.sup) || its[0], allSup = its.every(i => i.sup);
    rows.push(`<div class="tr sub${its.some(i => i.id === S.sel) ? ' on' : ''}${allSup ? ' hid' : ''}" data-id="${a.id}" data-sub="${s.id}" style="padding-left:12px" title="Sub-assembly ${esc(subLabel(S.doc, s))}: ${s.flex ? 'Flexible, its components move as its own mates allow' : 'Rigid, it moves as one body'}. Right-click for Rigid/Flexible, Dissolve, Suppress."><span class="tw">▾</span>${mark(allSup ? SUPST : defState(a, D[a.id]))}<span class="tic">${eqIcon('custom')}</span><b>${esc(subLabel(S.doc, s))}</b><i>Sub-assembly · ${s.flex ? 'Flexible' : 'Rigid'} · ${its.length}</i>${subLibBtn(s)}<button class="rv flexb${s.flex ? ' on' : ''}" data-subflex="${s.id}" title="${s.flex ? 'Flexible. Click to make it Rigid' : 'Rigid. Click to make it Flexible'}">${s.flex ? '⇄' : '▣'}</button></div>`);
    for (const it of its) walk(it, 1);
  };
  const done = new Set();
  for (const it of S.doc.items.filter(i => !i.parent)) {
    const s = it.sub && subById(S.doc, it.sub);
    if (s) { if (!done.has(s.id)) { done.add(s.id); subRow(s); } continue; }
    walk(it, 0);
  }
  const asm = !!S.design && S.design.env === 'asm', ms = S.doc.mates, dv = S.mode === 'design' && !asm ? S.doc.drivers || [] : [];
  const motions = S.mode === 'design' && !asm ? `<div class="tf">Motions (${dv.length})</div>${dv.length ? dv.map(d => `<div class="tr" data-id="${d.part}" style="padding-left:12px"><span class="tw"></span><b>${esc((item(d.part) || {}).name || '')}</b><i>${d.k === 'lin' ? 'Linear' : 'Rotary'} · ${esc(d.mode)}</i></div>`).join('') : '<div class="empty">No motions yet. Select a part with free degrees of freedom and click Add motion.</div>'}` : '';
  return `<div style="padding:8px 12px;color:var(--muted);font-size:var(--fs-sm)">(f) fixed, or fully defined: its mates remove all 6 degrees of freedom. (-) under defined, hover to see how many are free. (+) over defined: one of its mates can't be satisfied. A fully defined component moves with the part it is mated to, and a component nested under another moves with it. The axes button shows or hides a component's coordinate system. Right-click a row for the menu.</div>${rows.join('')}
  <div class="tf">Mates (${ms.length})</div>${ms.length ? ms.map(m => mateLine(m, true)).join('') : '<div class="empty">No mates yet. Click Mate (M) on the toolbar.</div>'}${motions}`;
}
// While the simulation plays with nothing selected, the overview's product counts change: write them in place rather
// than making the whole panel again (that would cost layout work several times a second and lose hover and focus).
// Another table in the panel (an overview without these counts) is made again at most once a second.
let ovT = 0;
export function refreshOverview() {
  const cells = $$('#pane [data-ov]');
  if (cells.length) { for (const c of cells) { const v = String(c.dataset.ov === 'fed' ? world.spawnN : S.doc.items.filter(i => i.spawned).length); if (c.textContent !== v) c.textContent = v; } return; }
  const now = performance.now(); if (now - ovT < 1000) return; ovT = now;
  if ($('#pane table')) repane();
}
// The tab buttons show which tab is on (class and aria-selected).
const markTabs = () => $$('.tabs button').forEach(b => { const on = b.dataset.tab === S.tab; b.classList.toggle('on', on); if (b.getAttribute('aria-selected') !== String(on)) b.setAttribute('aria-selected', String(on)); });
export function repane() {
  // Statistics already showing (Play, Pause, Step, a new selection): refresh it in place so the event log keeps its
  // place; refreshStats makes the body again by itself when its layout changes (a Reset, a photo eye added…)
  if (S.tab !== 'tree' && !S.mate && S.pm === 'stats' && S.mode === 'line' && $('#pane > .pmhd + #statsBody')) { refreshStats(); markTabs(); return; }
  const pane = $('#pane'), ae = document.activeElement, k = ae && pane.contains(ae) && ae.dataset ? (ae.dataset.k || ae.dataset.mk) : null;
  pane.innerHTML = S.tab === 'tree' ? treeHTML() : propHTML();
  markTabs();
  if (k) { const f = pane.querySelector(`[data-k="${CSS.escape(k)}"],[data-mk="${CSS.escape(k)}"]`); if (f && !f.disabled) { f.focus(); f.select && f.select(); } }
  const b = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  b('#pMate', () => openMate()); b('#pFix', () => setFixed(cur(), !cur().fixed)); b('#pDetach', () => detach(cur())); b('#pDup', dup); b('#pDel', del);
  b('#mOK', mateOK); b('#mCancel', mateCancel);
  b('#pThru', () => { const it = cur(); if (it) throughCamera(it.id); });
}
const isText = el => el && el.tagName === 'INPUT' && el.type === 'text';
function fieldDef(it, key) { const Ty = T(it); return [...Ty.size, ...Ty.motion, ...(Ty.feed || []), ...(Ty.insp || [])].find(f => f.k === key); }
export function applyField(el) {
  const it = cur(), k = el.dataset.k; if (!k || locked()) return;
  if (k.startsWith('meta.') && S.mode === 'design') { // the component's own properties (Library environment overview)
    const key = k.slice(5), m = S.doc.meta || {}, v = String(el.value || '').trim();
    if ((m[key] || '') === v) return;
    pushUndo(); S.doc.meta = fixMeta({ ...m, [key]: v }); persist(); return;
  }
  let v = el.value;
  if (!it) return;
  if (k === 'parent') { if (v) { const [hid, g] = v.split('|'); attachTo(it, hid, g); } else if (it.parent) { pushUndo(); dropAtt(it.id); world.reparent(it, null); changed(false); toast(`${it.name} now stands on the ground and stays where it is`); } return; }
  if (k === 'fixed') { setFixed(it, el.checked); return; }
  const num = s => { const x = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
  if (k === 'name' || k === 'brand' || k === 'model') {
    v = v.trim(); if (k === 'name' && !v) { el.value = it.name; return; }
    if (it[k] === v) return; pushUndo(); it[k] = v; changed(false); return;
  }
  if (k === 'color') { pushUndo(); it.color = v; changed(); return; }
  if (/^(pos|rot)\.\d$/.test(k)) {
    const [a, i] = k.split('.'), x = num(v);
    if (x === null) { el.value = numStr(it[a][+i]); toast('Invalid value'); return; }
    if (it[a][+i] === x) return;
    pushUndo(); if (!carry(it.id, () => { it[a][+i] = x; world.place(it); })) undoS.pop(); changed(false); return;
  }
  if (applyPartField(it, el)) return;
  if (k.startsWith('p.')) {
    const key = k.slice(2), f = fieldDef(it, key); if (!f) return;
    if (f.opts) v = f.num ? +v : v;
    else if (!f.color) {
      let x = num(v); if (x === null) { el.value = numStr(it.p[key]); toast('Invalid value'); return; }
      if (f.min != null && x < f.min) { x = f.min; toast(`${f.l} minimum is ${nf(f.min)} ${f.u || ''}`); }
      // a largest value (a camera body ≤ 90 mm) is clamped, a count (teeth, pixels) rounded, as min is clamped
      if (f.maxV != null && x > f.maxV) { x = f.maxV; toast(`${f.l} maximum is ${nf(f.maxV)} ${f.u || ''}${f.hint ? ` (${f.hint.replace(/^At most \d+: /, '')})` : ''}`); }
      if (f.int && !Number.isInteger(x)) { x = Math.max(f.min ?? -Infinity, Math.round(x)); toast(`${f.l} is a whole number: ${nf(x)}`); }
      v = x;
    }
    if (it.p[key] === v) { if (isText(el)) el.value = numStr(v); return; }
    // a snapped drive chain this part is in (or that hangs from this conveyor, axis or table) stays seated through an
    // edit that changes a size or the drive point (assembly.js seatState): seated again below, in this Undo step
    const seat = (isDrivePart(it) || DRIVEN.includes(it.type)) && seatState(it);
    pushUndo(); it.p[key] = v;
    // a camera's Trigger follows its kind: Every period is not for a line-scan camera, Each product that passes only for one
    if (it.type === 'camera' && key === 'kind' && !el.dataset.api) {
      const to = v === 'line' && it.p.trig === 'every' ? 'pass' : v !== 'line' && it.p.trig === 'pass' ? 'every' : null;
      if (to) { it.p.trig = to; toast(`Trigger set to ${to === 'pass' ? 'Each product that passes' : 'Every period'} for ${v === 'line' ? 'a line-scan' : v === 'smart' ? 'a smart' : 'an area'} camera`); }
    }
    // any other option for other kinds only (a sensor's Beam direction Down for a retro-reflective one, M8 for a
    // capacitive one) is set to the option that does the same for the new kind, else the default, in this Undo step, as
    // an open repairs it (catalog.js kindOpts): no value that is not in effect stays, and the saved file opens unrepaired
    if (key === 'kind') {
      const fs = [...T(it).size, ...T(it).motion, ...(T(it).feed || []), ...(T(it).insp || [])], lab = (f, x) => { const o = f.opts.find(y => y[0] === x); return o ? o[1] : String(x); };
      const kf = fs.find(f => f.k === 'kind'), kl = kf && kf.opts ? lab(kf, v) : v;
      const set = kindOpts(T(it), it.p).map(([k2, to]) => { const f = fs.find(g => g.k === k2), was = it.p[k2]; it.p[k2] = to; return `${f.l} ${lab(f, to)} (${lab(f, was)} is not for ${kl})`; });
      if (set.length) toast(`Set ${set.join('; ')}`);
    }
    // a camera or light made line-scan / Line light on a conveyor with its line still along the belt (rot 0) is turned
    // 90° about Z in this Undo step, as when it is put there (an item turned another way is left as it is); the
    // API (sim.line.update) too, unless the patch gives rot (el.dataset.rotGiven): that rot is used instead
    if ((it.type === 'camera' || it.type === 'light') && key === 'kind' && v === 'line' && !el.dataset.rotGiven) {
      const t = turnOnBelt(it), what = it.type === 'camera' ? 'line-scan camera' : 'Line light', on = t && item(it.parent.id);
      const trig = it.type === 'camera' && !el.dataset.api && it.p.trig === 'pass' ? '. Trigger: Each product that passes' : '';
      if (t === 'turned') toast(`${it.name} is now a ${what} on ${on.name}: turned 90° so its line runs across the belt${trig}`);
      if (t === 'held') toast(`${it.name} is now a ${what} on ${on.name}, with its line along the belt: turn it 90° about Z (Rotation Z 90) so products cross its line${it.fixed ? ' (it is fixed: Float it first)' : ' (its mates hold it)'}${trig}`);
    }
    // a field whose maximum follows another one (a linear axis's Lc ≤ L − 10): a value typed here is clamped; the API
    // (el.dataset.api) refuses such a value before it gets here and never clamps (an old file's value stays as it is)
    if (!el.dataset.api) for (const g of [...T(it).size, ...T(it).motion]) if (g.max && (key === g.k || key === g.max.k) && it.p[g.k] > it.p[g.max.k] + g.max.d) it.p[g.k] = Math.max(g.min || 0, it.p[g.max.k] + g.max.d);
    if (seat) reseatAfter(seat);
    changed();
  }
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  initLogic({ repane, ui: uiRibbon }); initStats({ repane, ui: uiRibbon });
  $('#pane').addEventListener('click', e => {
    const pa = e.target.closest('[data-pa]'); if (pa) { e.preventDefault(); e.stopPropagation(); partAction(pa.dataset.pa); return; }
    const fs = e.target.closest('details.feat > summary'); if (fs && S.design) { const fi = +fs.parentElement.dataset.fi; S.design.openFeat = fs.parentElement.open ? -1 : fi; }
  });
  $('#pane').addEventListener('click', e => {
    const t = e.target.closest('[data-mt],[data-ms],[data-mx],[data-dm],[data-mate],[data-mtab],[data-mlim],[data-mcon],[data-mflip],[data-supm]'); if (!t) return;
    const M = S.mate;
    if (t.dataset.supm) { e.stopPropagation(); if (M) return toast('A mate is being created. Click OK or Cancel first.'); return toggleSupMate(t.dataset.supm); }
    if (t.dataset.dm) { e.stopPropagation(); if (M) return toast('A mate is being created. Click OK or Cancel first.'); return delMate(t.dataset.dm); }
    if (t.dataset.mt && M) { M_setType(t.dataset.mt); return matePreview(); }
    if (t.dataset.ms && M) { M.s = +t.dataset.ms; return matePreview(); }
    if (t.dataset.mlim && M) { M.lim = +t.dataset.mlim; return matePreview(); }
    if (t.dataset.mcon && M) { M.con = t.dataset.mcon; return matePreview(); }
    if (t.dataset.mflip && M) { M.fl = M.fl ? 0 : 1; return matePreview(); }
    if (t.dataset.mtab && M) { setMateTab(t.dataset.mtab); return matePreview(); }
    if (t.dataset.mx && M) { clearSlot(t.dataset.mx); return matePreview(); }
    if (t.dataset.mate && !M) { if (locked()) return lockMsg(); return openMate(null, t.dataset.mate); }
  });
  $('#pane').addEventListener('keydown', e => {
    const el = e.target; if (!el.dataset || !el.dataset.mk || !S.mate) return;
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { el.value = numStr(S.mate.v[el.dataset.mk]); el.blur(); return; }
      const x = parseFloat(el.value.replace(/\s/g, '').replace(',', '.'));
      if (!Number.isFinite(x)) { el.value = numStr(S.mate.v[el.dataset.mk]); return toast('Invalid value'); }
      const fd = Object.values(MATE).flatMap(T => T.f || []).find(f => f.k === el.dataset.mk);
      S.mate.v[el.dataset.mk] = fd && fd.max !== undefined ? Math.max(fd.min, Math.min(fd.max, x)) : x;
      matePreview();
    }
  }, true);
  $('#pane').addEventListener('contextmenu', e => { const r = e.target.closest('.tr'); if (!r) return; e.preventDefault(); menuAt(e.clientX, e.clientY, r.dataset.id); });
  $('.tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.tab = b.dataset.tab; repane(); });
  $('#pane').addEventListener('click', e => { const u = e.target.closest('[data-libupd]'); if (u) { e.stopPropagation(); return libUpdate(cur(), u.dataset.libupd === 'all'); } });
  $('#pane').addEventListener('click', e => { const ax = e.target.closest('[data-csys]'); if (ax) { e.stopPropagation(); return toggleCsys(ax.dataset.csys); }
    const hb = e.target.closest('[data-hide]'); if (hb) { e.stopPropagation(); return toggleHidden(hb.dataset.hide); }
    const vb = e.target.closest('[data-vm]'); if (vb) { e.stopPropagation(); const id = vb.dataset.vm; if (viewMates.has(id)) viewMates.delete(id); else viewMates.add(id); return repane(); }
    const ub = e.target.closest('[data-sublib]'); if (ub) { e.stopPropagation(); return updateSubFromLib(ub.dataset.sublib); }
    const fb = e.target.closest('[data-subflex]'); if (fb) { e.stopPropagation(); const s = subById(S.doc, fb.dataset.subflex); return s && setFlexible(s.id, !s.flex); }
    const lb = e.target.closest('[data-lock]'); if (lb) { e.stopPropagation(); const it = item(lb.dataset.lock); return setFixed(it, !it.fixed); } const r = e.target.closest('.tr'); if (r) { select(r.dataset.id); S.tab = 'tree'; repane(); } });
  $('#pane').addEventListener('change', e => { const el = e.target; if (el.dataset.mk) { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return; } if (isText(el) && el.dataset.done === el.value) return; applyField(el); });
  $('#pane').addEventListener('keydown', e => {
    const el = e.target; if (!isText(el)) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); applyField(el); el.dataset.done = el.value; const k = el.dataset.k; repane(); const f = $('#pane').querySelector(`[data-k="${CSS.escape(k)}"]`); if (f) { f.focus(); f.select && f.select(); } return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); el.value = el.defaultValue; el.dataset.done = el.value; el.blur(); }
  });
  $('#title').addEventListener('change', e => { if (S.doc.title === e.target.value) return; pushUndo(); S.doc.title = e.target.value.trim(); if (!cur()) repane(); persist(); });
  $('#title').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = S.doc.title || ''; e.target.blur(); } });
}

// Bring a placed library component (or every copy of it) up to the library's newest version. Answers the
// copies updated (none when it is not a library component or the run is on).
export function libUpdate(it, all) {
  const e = it && it.lib && libGet(it.lib); if (!e || locked()) return [];
  libUseSrcs(e);
  const list = all ? S.doc.items.filter(i => i.type === 'custom' && i.lib === it.lib && (i.libv || 0) < e.v) : [it];
  pushUndo();
  for (const i of list) { i.def = JSON.parse(JSON.stringify(e.def)); i.libv = e.v; }
  changed();
  toast(`Updated ${list.length === 1 ? it.name : list.length + ' copies'} to version ${e.v} of ${e.name} · Ctrl+Z to undo`);
  return list;
}
