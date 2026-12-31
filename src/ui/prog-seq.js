// Program dock › Sequences: the list of sequences (charts), the step table of the chosen one (steps with their actions,
// transitions under their first FROM step), the condition picker, the action editor, the template wizard and the mini
// SFC diagram (sfcSVG, a pure string builder). Edits go through document/prog-doc.js, one Undo step each.
import { S } from '../core/state.js';
import { $, $$, esc, numStr } from '../core/util.js';
import { locked } from '../document/query.js';
import { addChart, addTrans, dupChart, dupStep, insertStepAfter, joinPlan, moveChart, moveStep, normExpr, prog, removeChart, removeStep, removeTrans, renameChartTag, renumber, setAuto, updateChart, updateStep, updateTrans } from '../document/prog-doc.js';
import { applyTemplate } from '../document/prog-tpl.js';
import { ACTION_INFO, QUALS, chartProbs, progProblems, tagTable } from '../simulation/prog.js';
import { actionText } from '../simulation/prog-text.js';
import { hasSig, sigDef } from '../simulation/mech-io.js';
import { TEMPLATES, roleCandidates, templateById } from '../simulation/prog-templates.js';
import { closeModal, modal, toast } from './dialogs.js';

let hooks = { render: () => { }, ui: () => { } };
const dk = () => S.dock || (S.dock = { tab: 'seq', chart: null });
const ui = { aed: null, pick: null }; // the open action editor { cid, sid, k, a } and condition picker { cid, tid, … }
let cache = null; // elements the live refresh touches, found once per build

// ---- what the program offers: mechanisms with their signals, variables, steps (memo per document revision)
let memo = { rev: -1 };
export function catalog() {
  if (memo.rev === S.rev && memo.doc === S.doc) return memo;
  const p = prog(), rows = tagTable(S.doc.items, p), mechs = [], by = new Map(), sys = [], its = new Map(S.doc.items.map(i => [i.id, i])), shorts = new Map();
  for (const r of rows) {
    if (!r.id) { sys.push(r); continue; }
    const sd = sigDef(its.get(r.id), r.sig); shorts.set(r.key, (sd && sd.short) || r.desc);
    let m = by.get(r.tag); if (!m) { m = { tag: r.tag, id: r.id, name: r.name, type: r.type, rows: [], cmds: [] }; by.set(r.tag, m); mechs.push(m); }
    m.rows.push(r);
    // the commands it offers: not a coil it does not have (RET / OPEN on a single solenoid valve is an error)
    const it = its.get(r.id), d = r.dir === 'out' ? sd : null;
    if (d && hasSig(it, d)) m.cmds.push(r);
  }
  let probs = []; try { probs = progProblems(p, S.doc.items, S.doc.logic); } catch (_) { probs = []; }
  memo = { rev: S.rev, doc: S.doc, rows, mechs, sys, keys: new Map(rows.map(r => [r.key, r])), shorts, probs };
  return memo;
}
export function curChart() {
  const p = prog(); let c = p.charts.find(x => x.id === dk().chart);
  if (!c) { c = p.charts[0] || null; dk().chart = c ? c.id : null; }
  return c;
}
const isBoolOut = r => r.dir === 'out' && r.dtype === 'BOOL' && r.mode !== 'setpoint';
const SIG_Q = ['N', 'S', 'R', 'P', 'D', 'L'];
// The outputs an action of qualifier q may name, of one mechanism
const outsFor = (q, m) => m.cmds.filter(r => SIG_Q.includes(q) ? isBoolOut(r) : q === 'SET' ? r.dir === 'out' && r.mode === 'setpoint' : false);
const varsFor = q => prog().vars.filter(v => SIG_Q.includes(q) ? v.type === 'BOOL' : q === 'SET' ? true : (q === 'INC' || q === 'DEC') ? v.type === 'INT' : false);
const VARG = { flags: 'Flags (BOOL variables)', vars: 'Variables', count: 'Counters (INT variables)' };
const varGroup = q => SIG_Q.includes(q) ? 'flags' : q === 'SET' ? 'vars' : 'count';
const needsSig = q => q !== 'LOG' && q !== 'ALARM';

// ---- formatting
const opt = (v, l, sel, dis, tip) => `<option value="${esc(v)}"${sel ? ' selected' : ''}${dis ? ' disabled' : ''}${tip ? ` title="${esc(tip)}"` : ''}>${esc(l)}</option>`;
// a signal in a Command or Signal list: PU1.FIRE — full push cycle (pulse); the whole description is its tooltip
const sigLabel = (r, mode) => `${r.key} — ${catalog().shorts.get(r.key) || r.desc}${mode && r.mode ? ` (${r.mode})` : ''}`;
const parseNum = v => { const x = parseFloat(String(v).replace(/\s/g, '').replace(',', '.').replace(/s$/i, '')); return Number.isFinite(x) && x >= 0 ? x : null; };
const dis = () => locked() ? ' disabled' : '';
const tagOfKey = key => String(key || '').split('.')[0];

// ---- the tab: key (what decides the HTML), render, live
export const seqTab = {
  // S.rev counts the document's edits; products fed during a run are no edit (they do not make the HTML again)
  key: () => JSON.stringify([S.rev, dk().chart, locked(), ui.aed && [ui.aed.cid, ui.aed.sid, ui.aed.k]]),
  render(el) { el.innerHTML = seqHTML(); findCache(el); if (ui.pick) pickRender(); },
  live: (el, st) => seqLive(st),
};

function listHTML(p, cat) {
  if (!p.charts.length) return '<div class="empty">No sequences yet.</div>';
  return p.charts.map(c => {
    const bad = chartProbs(cat.probs, c.id).some(x => x.level === 'error'), cur = c.id === dk().chart;
    return `<div data-chart="${esc(c.id)}" class="${c.on !== false ? 'on' : ''}${bad ? ' bad' : ''}${cur ? ' cur' : ''}" role="option" aria-selected="${cur}" tabindex="${cur ? 0 : -1}" title="${esc(c.name)}${bad ? ' · has errors, does not run' : ''}"><span class="lamp"></span><span class="tg">${esc(c.tag)}</span><span class="nm">${esc(c.name)}</span><span class="st"></span></div>`;
  }).join('');
}
function seqHTML() {
  const p = prog(), cat = catalog(), c = curChart(), D = dis(), n = p.charts.length, k = c ? p.charts.indexOf(c) : -1;
  const side = `<div id="seqSide" class="dcol"><div class="dh"><span class="cap">Sequences (${n})</span></div><div id="seqList" role="listbox" aria-label="Sequences">${listHTML(p, cat)}</div>
    <div class="sbtn"><button class="ob" id="seqAdd" title="Add an empty sequence"${D}>+ New</button><button class="ob" id="seqTpl" title="Add a sequence made from a template (a ready machine cycle)"${D}>From template…</button>
    <button class="ob" id="seqDup" title="Copy this sequence"${D || (c ? '' : ' disabled')}>Duplicate</button><button class="ob dan" id="seqDel" title="Delete this sequence (Ctrl+Z to undo)"${D || (c ? '' : ' disabled')}>Delete</button>
    <button class="ob" id="seqUp" title="Move the sequence up (sequences are scanned in this order)" aria-label="Move the sequence up"${D || (k > 0 ? '' : ' disabled')}>↑</button><button class="ob" id="seqDown" title="Move the sequence down" aria-label="Move the sequence down"${D || (c && k < n - 1 ? '' : ' disabled')}>↓</button></div></div>`;
  const lock = locked() ? `<div class="dlock">Editing is locked while the simulation runs. Click Reset (Home) to edit.</div>` : '';
  if (!c) return side + `<div id="seqMain" class="dcol">${lock}<div class="empty">No sequences yet. A sequence is a machine cycle: steps (what the machine does) joined by transitions (what it waits for). <b>+ New</b> adds an empty one; <b>From template…</b> builds a ready cycle (stop a conveyor at a sensor, push onto a rotary table and index, inspect and reject, pick and place…) from your equipment. F1: Help.</div></div><div id="sfc"></div>`;
  const stepOpts = (v, withEmpty) => (withEmpty ? opt('', '—', !v) : '') + c.steps.map(s => opt(s.id, `${s.id}${s.name ? ' ' + s.name : ''}`, s.id === v)).join('');
  const head = `<div class="dh"><span class="cap">Sequence</span><input type="text" data-cf="name" value="${esc(c.name)}" aria-label="Sequence name"${D}>
    <label for="seqTagIn">Tag</label><input type="text" id="seqTagIn" data-cf="tag" class="mono" value="${esc(c.tag)}" title="The sequence's tag: other sequences read SEQ1.S2.X, SEQ1.CYCLES"${D}>
    <label class="ck"><input type="checkbox" data-cf="on"${c.on !== false ? ' checked' : ''}${D}> Enabled</label>
    <label>Fault</label><select data-cf="fault" title="On a watchdog timeout or an ALARM action: Stop puts the machine in FAULT, Warn only logs it"${D}>${opt('stop', 'Stop', c.fault !== 'warn')}${opt('warn', 'Warn', c.fault === 'warn')}</select>
    <label>Cycle</label><select data-cf="cycle" title="A transition back into this step ends a machine cycle (counted, timed)"${D}>${stepOpts(c.cycle, true)}</select>
    <button class="ob" id="stepAdd" title="Insert a step after the selected step (with a transition TRUE from it)"${D}>+ Step</button>
    <button class="ob" id="seqRenumber" title="Number the steps S0, S1… and the transitions T0, T1… in list order (every reference follows)"${D}>Renumber</button></div>`;
  const probs = chartProbs(cat.probs, c.id), prog0 = chartProbs(cat.probs, null);
  const body = `<div class="scroll"><table id="stepTbl" class="dt"><thead><tr><th></th><th>Step</th><th>Name</th><th>Actions</th><th>Timeout</th><th></th></tr></thead><tbody>${stepRows(c, cat, probs)}</tbody></table></div>`;
  const plist = [...probs, ...prog0].map((x, i) => `<div class="lprob ${x.level}" data-pi="${i}" tabindex="0" title="Click to go there">${x.level === 'error' ? '⛔' : '⚠'} ${esc(x.msg)}${x.level === 'error' && x.chart ? ' · the sequence does not run' : ''}</div>`).join('');
  probList = [...probs, ...prog0];
  return side + `<div id="seqMain" class="dcol">${lock}${head}${body}<div id="seqProbs" role="list" aria-label="Problems">${plist}</div></div>
    <div id="sfc" title="SFC diagram (read only): click a step to select it">${sfcSVG(c, null)}</div><div id="seqPop" class="pop" hidden></div>${datalist(c, cat)}`;
}
let probList = [];
function datalist(c, cat) {
  const p = prog(), keys = [...cat.rows.map(r => r.key), ...p.vars.map(v => v.name), ...c.steps.flatMap(s => [`${s.id}.X`, `${s.id}.T`]), ...p.charts.filter(x => x !== c).flatMap(x => [`${x.tag}.CYCLES`, `${x.tag}.CYCLE_T`, ...x.steps.map(s => `${x.tag}.${s.id}.X`)])];
  return `<datalist id="progSigs">${keys.map(k => `<option value="${esc(k)}">`).join('')}</datalist>`;
}
// The step a machine cycle goes back to: the Cycle step, else the first initial step, else the first step
const startStep = c => c.steps.find(s => s.id === c.cycle) || c.steps.find(s => s.init) || c.steps[0] || null;
// ✕ says what it does (prog-doc removeStep with join)
function delTip(c, sid) {
  const j = joinPlan(c, sid);
  if (!j) return 'Delete the step and its transitions; the steps around it are not joined (it branches, or no step follows it). Ctrl+Z to undo';
  if (j.kind === 'join') return `Delete the step: the join waits on ${esc(j.prev)} instead (Ctrl+Z to undo)`;
  return `Delete the step: the step before goes on to ${esc(j.next.join(' + '))}${j.next.length > 1 ? ' (parallel)' : ''} (Ctrl+Z to undo)`;
}
function stepRows(c, cat, probs) {
  const D = dis(), sel = dk().step, out = [], ids = new Set(c.steps.map(s => s.id)), n = c.steps.length, st = startStep(c);
  const under = new Map(), rest = [];
  for (const t of c.trans) { const f = t.from[0]; if (f && ids.has(f)) { if (!under.has(f)) under.set(f, []); under.get(f).push(t); } else rest.push(t); }
  c.steps.forEach((s, i) => {
    const sp = probs.filter(x => x.step === s.id && x.trans == null), bad = sp.some(x => x.level === 'error');
    const chips = s.actions.map((a, k) => {
      const ap = sp.filter(x => x.action === k), ae = ap.some(x => x.level === 'error');
      return `<button type="button" class="chip${ae ? ' bad' : ''}" data-act="${k}" title="${esc((ACTION_INFO[a.q] || {}).summary || a.q)}${ap.length ? ' · ' + ap.map(x => x.msg).join(' · ') : ''} · click to change"${D}>${esc(actionText(a))}</button>`;
    }).join('');
    const b = (attr, v, t, l, off) => `<button type="button" class="ib" ${attr}="${v}" title="${t}" aria-label="${t}"${D || (off ? ' disabled' : '')}>${l}</button>`;
    out.push(`<tr data-step="${esc(s.id)}" class="${s.init ? 'init' : ''}${s.id === sel ? ' sel' : ''}${bad ? ' bad' : ''}">
      <td class="lp"><span class="lamp"></span></td>
      <td class="id"><span>${esc(s.id)}</span><label title="Initial step: active when the sequence starts"><input type="checkbox" data-sf="init"${s.init ? ' checked' : ''}${D}>Init</label></td>
      <td class="nm"><input type="text" data-sf="name" value="${esc(s.name)}" aria-label="Name of step ${esc(s.id)}" placeholder="What the machine does"${D}></td>
      <td><div class="acts">${chips}<button type="button" class="chip add" data-aa="1" title="Add an action (N, S, R, P, D, L, SET, INC, DEC, LOG, ALARM)"${D || (s.actions.length >= 20 ? ' disabled' : '')}>+ Action</button></div></td>
      <td class="to"><input type="text" class="num" data-sf="timeout" value="${esc(numStr(s.timeout || 0))}" title="Watchdog: an alarm when the step stays active longer (0 = off)" aria-label="Timeout of step ${esc(s.id)} (s)"${D}> <span class="u">s</span></td>
      <td class="bt">${st && st.id !== s.id && !c.trans.some(t => t.from.includes(s.id)) ? `<button type="button" class="ob sm" data-ta="close" title="Close the cycle: a transition from ${esc(s.id)} back to ${esc(st.id)} (the start of the cycle), then the machine repeats it"${D}>↺ ${esc(st.id)}</button> ` : ''}<button type="button" class="ob sm" data-ta="add" title="+ Branch: another transition out of this step (an alternative); on the last step it goes back to the first step"${D}>+ Branch</button> ${b('data-sa', 'dup', 'Duplicate the step', '⧉')}${b('data-sa', 'up', 'Move the step up', '↑', !i)}${b('data-sa', 'down', 'Move the step down', '↓', i === n - 1)}${b('data-sa', 'del', delTip(c, s.id), '✕')}</td></tr>`);
    if (ui.aed && ui.aed.cid === c.id && ui.aed.sid === s.id) out.push(`<tr class="aed" data-aed="${esc(s.id)}"><td></td><td colspan="5">${aedHTML()}</td></tr>`);
    for (const t of under.get(s.id) || []) out.push(transRow(c, t, probs));
  });
  if (rest.length) out.push(`<tr class="grp"><td colspan="6">Transitions from no step of this sequence</td></tr>`, ...rest.map(t => transRow(c, t, probs)));
  return out.join('');
}
function transRow(c, t, probs) {
  const D = dis(), tp = probs.filter(x => x.trans === t.id), bad = tp.some(x => x.level === 'error');
  // the start of the cycle first (going back to it closes the machine cycle), then the steps in list order
  const st = startStep(c), order = st ? [st, ...c.steps.filter(s => s !== st)] : c.steps;
  const stepO = (v, multi) => (multi ? opt('__multi', multi, true) : '') + order.map(s => opt(s.id, `${s.id}${s.name ? ' ' + s.name : ''}${s === st ? ' ↺ start' : ''}`, !multi && s.id === v)).join('') + opt('__par', 'Parallel / join…');
  const to = t.to.length > 1 ? stepO(null, t.to.join(' + ')) : stepO(t.to[0]);
  const from = t.from.length > 1 ? `<span class="kw">FROM</span><select data-tf="from" title="All these steps must be active (a join)"${D}>${opt('__multi', t.from.join(' + '), true)}${opt('__par', 'Parallel / join…')}</select>` : '';
  return `<tr data-trans="${esc(t.id)}" class="${bad ? 'bad' : ''}" title="${esc(tp.map(x => x.msg).join(' · '))}">
    <td class="lp"><span class="tv" title="The condition now"></span></td><td class="id">${esc(t.id)}</td>
    <td colspan="3"><div class="tr">${from}<span class="kw">TO</span><select data-tf="to" aria-label="${esc(t.id)} goes to" title="The step it goes to; ↺ start: back to the start of the machine cycle"${D}>${to}</select>
      <span class="kw">WHEN</span><input type="text" data-tf="cond" list="progSigs" value="${esc(t.cond)}" spellcheck="false" autocomplete="off" aria-label="Condition of ${esc(t.id)}" title="A condition: PE1.ON, NOT CYL1.BUSY, DS1.VALUE > 120, S2.T > 1.5s … (Enter to apply)"${D}>
      <button type="button" class="ib" data-ta="pick" title="Condition picker: mechanism → signal → value" aria-label="Condition picker"${D}>…</button>
      <span class="kw">DELAY</span><input type="text" class="num" data-tf="delay" value="${esc(numStr(t.delay || 0))}" title="The condition must hold this long (s)" aria-label="Delay of ${esc(t.id)} (s)"${D}><span class="u">s</span></div></td>
    <td class="bt"><button type="button" class="ib" data-ta="del" title="Delete the transition" aria-label="Delete the transition"${D}>✕</button></td></tr>`;
}

// ---- the action editor
function mechOpts(q, tag) {
  const cat = catalog(), ms = cat.mechs.filter(m => outsFor(q, m).length);
  let h = ms.length ? `<optgroup label="Mechanisms">${ms.map(m => opt(m.tag, `${m.tag} · ${m.name}`, m.tag.toUpperCase() === String(tag).toUpperCase())).join('')}</optgroup>` : '';
  const g = varGroup(q);
  h += `<optgroup label="Program">${opt('@' + g, VARG[g], tag === '@' + g)}</optgroup>`;
  if (tag && !tag.startsWith('@') && !ms.some(m => m.tag.toUpperCase() === tag.toUpperCase())) h = opt(tag, `${tag} (not a mechanism with such commands)`, true) + h;
  return h;
}
function sigOpts(q, tag, sig) {
  if (!tag) return opt('', '—', true);
  if (tag.startsWith('@')) {
    const vs = varsFor(q); let h = vs.map(v => opt(v.name, `${v.name} : ${v.type}${v.desc ? ' — ' + v.desc : ''}`, v.name.toUpperCase() === String(sig).toUpperCase())).join('');
    if (sig && !vs.some(v => v.name.toUpperCase() === String(sig).toUpperCase())) h = opt(sig, `${sig} (no such variable)`, true) + h;
    return h || opt('', 'No variable of that type: add one in the Variables tab', true, true);
  }
  const m = catalog().mechs.find(x => x.tag.toUpperCase() === tag.toUpperCase()), rs = m ? outsFor(q, m) : [];
  let h = rs.map(r => opt(r.key, sigLabel(r, true), r.key === String(sig).toUpperCase(), false, r.desc)).join('');
  if (sig && !rs.some(r => r.key === String(sig).toUpperCase())) h = opt(sig, `${sig} (not a command of ${tag} for ${q})`, true) + h;
  return h || opt('', '—', true);
}
// the mechanism an action's sig belongs to, '@…' for a variable
function tagOfAction(a) {
  if (!a.sig) return '';
  if (a.sig.includes('.')) return tagOfKey(a.sig);
  return '@' + varGroup(a.q);
}
function aedHTML() {
  const a = ui.aed.a, q = a.q, D = dis();
  let h = `<div class="aedf"><label>Action</label><select data-af="q" title="${esc((ACTION_INFO[q] || {}).summary || '')}"${D}>${QUALS.map(x => opt(x, (ACTION_INFO[x] || { label: x }).label, x === q)).join('')}</select>`;
  if (needsSig(q)) {
    const tag = ui.aed.tag != null ? ui.aed.tag : tagOfAction(a);
    h += `<label>${q === 'INC' || q === 'DEC' ? 'Counter' : 'Mechanism'}</label><select data-af="tag" class="mono"${D}>${mechOpts(q, tag)}</select>`;
    h += `<label>${tag.startsWith('@') ? 'Variable' : 'Command'}</label><select data-af="sig" class="mono"${D}>${sigOpts(q, tag, a.sig)}</select>`;
  }
  if (q === 'D' || q === 'L') h += `<label>Time</label><input type="text" data-af="t" value="${esc(numStr(a.t || 1))}"${D}><span class="u">s</span>`;
  if (q === 'SET') h += `<label>:=</label><input type="text" data-af="expr" list="progSigs" value="${esc(a.expr == null ? '0' : a.expr)}" spellcheck="false" placeholder="a value or expression"${D}>`;
  if (q === 'LOG' || q === 'ALARM') h += `<label>Text</label><input type="text" data-af="text" maxlength="120" value="${esc(a.text || '')}"${D}>`;
  h += `<button type="button" class="ob pri" data-ae="ok" title="Apply (Enter)"${D}>OK</button><button type="button" class="ob" data-ae="cancel" title="Cancel (Esc)">Cancel</button>`;
  if (ui.aed.k >= 0) h += `<button type="button" class="ob" data-ae="left" title="Move the action left"${D || (ui.aed.k ? '' : ' disabled')}>←</button><button type="button" class="ob dan" data-ae="del" title="Remove this action"${D}>Remove</button>`;
  return h + `<span class="u">${esc((ACTION_INFO[q] || {}).summary || '')}</span></div>`;
}
// a new action: N on the first command of the first mechanism that has one
function newAction() {
  const m = catalog().mechs.find(x => outsFor('N', x).length);
  return m ? { q: 'N', sig: outsFor('N', m)[0].key } : { q: 'LOG', text: '' };
}
function openAed(sid, k) {
  const c = curChart(), s = c && c.steps.find(x => x.id === sid); if (!s) return;
  const a = k >= 0 && s.actions[k] ? { ...s.actions[k] } : newAction();
  ui.aed = { cid: c.id, sid, k: k >= 0 && s.actions[k] ? k : -1, a, tag: null };
  ui.aed.tag = tagOfAction(a);
  hooks.render();
  const f = $('#stepTbl tr.aed [data-af="tag"]') || $('#stepTbl tr.aed [data-af="q"]'); if (f) f.focus();
}
function aedRefresh() { const r = $('#stepTbl tr.aed td:last-child'); if (r) r.innerHTML = aedHTML(); }
function aedField(el) {
  const A = ui.aed, a = A.a, f = el.dataset.af, v = el.value;
  if (f === 'q') {
    const q = v, keep = needsSig(q) && needsSig(a.q);
    const n = { q };
    if (keep) {
      // keep the mechanism; pick a command of it that fits q (or a variable)
      const tag = A.tag || '';
      if (tag.startsWith('@')) { const vs = varsFor(q); A.tag = '@' + varGroup(q); n.sig = vs[0] ? vs[0].name : ''; }
      else { const m = catalog().mechs.find(x => x.tag.toUpperCase() === tag.toUpperCase()), rs = m ? outsFor(q, m) : []; const same = rs.find(r => r.key === String(a.sig).toUpperCase()); n.sig = same ? same.key : rs[0] ? rs[0].key : ''; if (!rs.length) { const m2 = catalog().mechs.find(x => outsFor(q, x).length); if (m2) { A.tag = m2.tag; n.sig = outsFor(q, m2)[0].key; } else { A.tag = '@' + varGroup(q); const vs = varsFor(q); n.sig = vs[0] ? vs[0].name : ''; } } }
    } else if (needsSig(q)) { const m2 = catalog().mechs.find(x => outsFor(q, x).length); if (m2 && q !== 'INC' && q !== 'DEC') { A.tag = m2.tag; n.sig = outsFor(q, m2)[0].key; } else { A.tag = '@' + varGroup(q); const vs = varsFor(q); n.sig = vs[0] ? vs[0].name : ''; } }
    if (q === 'D' || q === 'L') n.t = a.t > 0 ? a.t : 1;
    if (q === 'SET') n.expr = a.expr != null ? a.expr : '0';
    if (q === 'LOG' || q === 'ALARM') n.text = a.text || '';
    A.a = n; aedRefresh(); return;
  }
  if (f === 'tag') {
    A.tag = v;
    if (v.startsWith('@')) { const vs = varsFor(a.q); a.sig = vs[0] ? vs[0].name : ''; }
    else { const m = catalog().mechs.find(x => x.tag === v), rs = m ? outsFor(a.q, m) : []; a.sig = rs[0] ? rs[0].key : ''; }
    aedRefresh(); const s = $('#stepTbl tr.aed [data-af="sig"]'); if (s) s.focus(); return;
  }
  if (f === 'sig') { a.sig = v; return; }
  if (f === 't') { const x = parseNum(v); if (x != null) a.t = x; return; }
  if (f === 'expr') { a.expr = v; return; }
  if (f === 'text') { a.text = v.slice(0, 120); return; }
}
function aedCommit() {
  const A = ui.aed; if (!A) return;
  const fields = $$('#stepTbl tr.aed [data-af]'); for (const el of fields) if (el.dataset.af !== 'q' && el.dataset.af !== 'tag') aedField(el);
  const c = curChart(), s = c && c.steps.find(x => x.id === A.sid); if (!s) { ui.aed = null; hooks.render(); return; }
  const a = { ...A.a }; if (needsSig(a.q) && !a.sig) { toast('Choose a command or a variable first'); return; }
  if (a.q === 'SET') a.expr = normExpr(a.expr == null ? '0' : a.expr) || '0';
  if ((a.q === 'D' || a.q === 'L') && !(a.t > 0)) { toast('D and L need a time above 0 s'); return; }
  const acts = s.actions.slice(); if (A.k >= 0) acts[A.k] = a; else acts.push(a);
  ui.aed = null;
  if (!updateStep(c.id, s.id, { actions: acts })) hooks.render(true);
}
function aedRemove() {
  const A = ui.aed; if (!A) return; const c = curChart(), s = c && c.steps.find(x => x.id === A.sid); ui.aed = null;
  if (s && A.k >= 0) updateStep(c.id, s.id, { actions: s.actions.filter((_, i) => i !== A.k) }); else hooks.render();
}
function aedLeft() {
  const A = ui.aed; if (!A || A.k <= 0) return; const c = curChart(), s = c && c.steps.find(x => x.id === A.sid); if (!s) return;
  const acts = s.actions.slice(); [acts[A.k - 1], acts[A.k]] = [acts[A.k], acts[A.k - 1]]; A.k--; updateStep(c.id, s.id, { actions: acts });
}

// ---- the condition picker: Mechanism → Signal → value → joiner → Insert
const CMP = [['=TRUE', '= TRUE'], ['=FALSE', '= FALSE'], ['RE', 'rising edge (RE)'], ['FE', 'falling edge (FE)']];
const NCMP = ['>', '>=', '<', '<=', '=', '<>'];
function pickSources() {
  const c = curChart(), cat = catalog(), p = prog(), src = cat.mechs.map(m => ({ k: m.tag, l: `${m.tag} · ${m.name}`, rows: m.rows.map(r => ({ key: r.key, l: sigLabel(r), tip: r.desc, t: r.dtype })) }));
  src.push({ k: '@vars', l: 'Variables', rows: p.vars.map(v => ({ key: v.name, l: `${v.name} : ${v.type}${v.desc ? ' — ' + v.desc : ''}`, t: v.type })) });
  if (c) src.push({ k: '@steps', l: `Steps of ${c.tag}`, rows: c.steps.flatMap(s => [{ key: `${s.id}.X`, l: `${s.id}.X — ${s.name || s.id} is active`, t: 'BOOL' }, { key: `${s.id}.T`, l: `${s.id}.T — seconds ${s.name || s.id} has been active`, t: 'REAL' }]) });
  for (const x of p.charts) if (x !== c) src.push({ k: '@' + x.tag, l: `Sequence ${x.tag} · ${x.name}`, rows: [{ key: `${x.tag}.CYCLES`, l: 'CYCLES — cycles done', t: 'INT' }, { key: `${x.tag}.CYCLE_T`, l: 'CYCLE_T — the last cycle time (s)', t: 'REAL' }, ...x.steps.map(s => ({ key: `${x.tag}.${s.id}.X`, l: `${s.id}.X — ${s.name || s.id} is active`, t: 'BOOL' }))] });
  src.push({ k: '@sys', l: 'Operator panel and system', rows: cat.sys.map(r => ({ key: r.key, l: `${r.key} — ${r.desc}`, t: r.dtype })) });
  return src;
}
export function pickTerm(sig, t, op, val) {
  if (!sig) return '';
  if (t === 'BOOL') return op === '=FALSE' ? `NOT ${sig}` : op === 'RE' ? `RE(${sig})` : op === 'FE' ? `FE(${sig})` : sig;
  const v = String(val == null ? '' : val).trim() || '0';
  return `${sig} ${NCMP.includes(op) ? op : '>'} ${v}`;
}
function pickResult() {
  const P = ui.pick, term = pickTerm(P.sig, P.t, P.op, P.val);
  const cur = String(P.cond || '').trim();
  if (!term) return cur;
  return P.join === 'replace' || !cur || /^TRUE$/i.test(cur) ? term : `${/\bOR\b|\bXOR\b/i.test(cur) && P.join === 'AND' ? `(${cur})` : cur} ${P.join} ${term}`;
}
function pickRender() {
  const P = ui.pick, el = $('#seqPop'); if (!P || !el) return;
  const src = pickSources(), s = src.find(x => x.k === P.src) || src[0];
  if (s && P.src !== s.k) P.src = s.k;
  const row = s && (s.rows.find(r => r.key === P.sig) || s.rows[0]);
  P.sig = row ? row.key : ''; P.t = row ? row.t : 'BOOL';
  if (P.t === 'BOOL' && !CMP.some(([k]) => k === P.op)) P.op = '=TRUE';
  if (P.t !== 'BOOL' && !NCMP.includes(P.op)) P.op = '>';
  el.innerHTML = `<div class="r2"><label>Mechanism</label><select data-pf="src">${src.map(x => opt(x.k, x.l, x.k === P.src)).join('')}</select>
    <label>Signal</label><select data-pf="sig" class="mono">${s ? s.rows.map(r => opt(r.key, r.l, r.key === P.sig, false, r.tip)).join('') : ''}</select>
    <label>${P.t === 'BOOL' ? 'Is' : 'Compare'}</label><div>${P.t === 'BOOL' ? `<select data-pf="op">${CMP.map(([k, l]) => opt(k, l, k === P.op)).join('')}</select>` : `<select data-pf="op">${NCMP.map(k => opt(k, k, k === P.op)).join('')}</select> <input type="text" data-pf="val" class="num" value="${esc(P.val == null ? '0' : P.val)}" aria-label="Value">`}</div>
    <label>Join with</label><select data-pf="join">${opt('AND', 'AND (both)', P.join === 'AND')}${opt('OR', 'OR (either)', P.join === 'OR')}${opt('replace', 'Replace the condition', P.join === 'replace')}</select></div>
    <div class="pv" id="pickPrev" title="The condition after Insert">${esc(pickResult())}</div>
    <div class="pb"><button type="button" class="ob" data-pa="cancel">Cancel</button><button type="button" class="ob pri" data-pa="ok" id="pickOk">Insert</button></div>`;
  el.hidden = false;
  const tr = $(`#stepTbl tr[data-trans="${P.tid}"]`), dock = $('#dock');
  if (tr && dock) { const a = tr.getBoundingClientRect(), b = dock.getBoundingClientRect(); el.style.left = Math.max(8, Math.min(a.left - b.left + 140, b.width - 340)) + 'px'; el.style.top = Math.max(36, Math.min(a.bottom - b.top, b.height - 220)) + 'px'; }
}
function openPick(tid) {
  const c = curChart(), t = c && c.trans.find(x => x.id === tid); if (!t || locked()) return;
  const inp = $(`#stepTbl tr[data-trans="${tid}"] [data-tf="cond"]`);
  const cond = inp ? inp.value : t.cond, first = catalog().mechs.find(m => m.rows.some(r => r.dir === 'in'));
  ui.pick = { cid: c.id, tid, cond, src: first ? first.tag : '@vars', sig: first ? first.rows.find(r => r.dir === 'in').key : '', op: '=TRUE', val: '0', join: /^\s*(TRUE)?\s*$/i.test(cond) ? 'replace' : 'AND' };
  pickRender();
  const f = $('#seqPop [data-pf="src"]'); if (f) f.focus();
}
function pickClose() { ui.pick = null; const el = $('#seqPop'); if (el) { el.hidden = true; el.innerHTML = ''; } }
function pickOk() {
  const P = ui.pick; if (!P) return;
  const v = $('#seqPop [data-pf="val"]'); if (v) P.val = v.value;
  const cond = normExpr(pickResult()); pickClose();
  const c = curChart(); if (!c || c.id !== P.cid) return;
  if (!updateTrans(c.id, P.tid, { cond })) hooks.render(true);
  const inp = $(`#stepTbl tr[data-trans="${P.tid}"] [data-tf="cond"]`); if (inp) inp.focus();
}
export function closePops() { pickClose(); }
// Esc in the dock: closes the picker or the action editor (true), else nothing (false: the dock closes)
export function escape() {
  if (ui.pick) { const tid = ui.pick.tid; pickClose(); const b = $(`#stepTbl tr[data-trans="${tid}"] [data-ta="pick"]`); if (b) b.focus(); return true; }
  if (ui.aed) { const sid = ui.aed.sid; ui.aed = null; hooks.render(); const r = $(`#stepTbl tr[data-step="${sid}"] .chip.add`); if (r) r.focus(); return true; }
  return false;
}

// ---- parallel split / join: a dialog with the FROM and TO steps
function openParallel(tid) {
  const c = curChart(), t = c && c.trans.find(x => x.id === tid); if (!t) return hooks.render(true);
  const box = (name, list) => c.steps.map(s => `<label><input type="checkbox" data-mp="${name}" value="${esc(s.id)}"${list.includes(s.id) ? ' checked' : ''}> ${esc(s.id)} ${esc(s.name || '')}</label>`).join('');
  modal(`${c.tag} · ${t.id}: parallel / join`, `<p>Several <b>TO</b> steps start together (a parallel split); several <b>FROM</b> steps must all be active before ${esc(t.id)} fires (a join).</p>
    <div class="mpick"><fieldset><legend>From (all active)</legend>${box('from', t.from)}</fieldset><fieldset><legend>To (start together)</legend>${box('to', t.to)}</fieldset></div><p class="hint" id="mpMsg"></p>`,
  [{ t: 'Cancel', fn: () => hooks.render(true) }, { t: 'OK', pri: 1, keep: 1, fn: () => {
    const get = k => $$(`#mbox [data-mp="${k}"]`).filter(x => x.checked).map(x => x.value), from = get('from'), to = get('to');
    if (!from.length || !to.length) { $('#mpMsg').textContent = 'Tick at least one FROM step and one TO step.'; return; }
    closeModal();
    if (!updateTrans(c.id, tid, { from, to })) hooks.render(true);
  } }]);
}

// ---- the template wizard
function wizard(id) {
  const t = templateById(id) || TEMPLATES[0], items = S.doc.items.filter(i => !i.spawned), cat = catalog();
  const tagOfItem = it => { const m = cat.mechs.find(x => x.id === it.id); return m ? m.tag : ''; };
  const roles = t.roles.map(r => {
    const cs = roleCandidates(r, items);
    return `<label for="tplR_${r.key}">${esc(r.label)}</label><select id="tplR_${r.key}" data-role="${esc(r.key)}">${cs.length ? cs.map(it => opt(it.id, `${tagOfItem(it)} · ${it.name}`)).join('') : opt('', `No ${r.types.join(' / ')} in the line`, true, true)}</select>`;
  }).join('');
  const params = t.params.map(p => `<label for="tplP_${p.name}">${esc(p.desc)}</label><span><input type="text" id="tplP_${p.name}" data-tp="${esc(p.name)}" value="${esc(numStr(p.default))}" style="width:80px"> ${esc(p.unit || '')}</span>`).join('');
  const missing = t.roles.filter(r => !roleCandidates(r, items).length);
  modal('New sequence from a template', `<div class="tplw"><div class="r2"><label for="tplSel">Template</label><select id="tplSel">${TEMPLATES.map(x => opt(x.id, x.label, x.id === t.id)).join('')}</select></div>
    <p class="tdesc">${esc(t.summary)}</p><div class="r2">${roles}${params}</div>${missing.length ? `<p class="tmiss">Add ${missing.map(r => r.label.toLowerCase()).join(', ')} to the line first.</p>` : ''}<p class="tmiss" id="tplMsg"></p></div>`,
  [{ t: 'Cancel' }, { t: 'Add Sequence', pri: 1, keep: 1, fn: () => {
    const roleIds = {}; for (const s of $$('#mbox select[data-role]')) roleIds[s.dataset.role] = s.value;
    const prm = {}; for (const i of $$('#mbox input[data-tp]')) { const x = parseNum(i.value); if (x == null) { $('#tplMsg').textContent = `${i.dataset.tp}: a number of seconds, at least 0`; return; } prm[i.dataset.tp] = x; }
    const r = applyTemplate(t.id, roleIds, prm);
    if (!r.ok) { $('#tplMsg').textContent = r.msg; return; }
    closeModal();
    dk().chart = r.id; dk().step = null; hooks.render(true);
    const w = r.problems.filter(x => x.level === 'warn');
    toast(`Added a sequence from the template ${t.label}${w.length ? ` · ⚠ ${w[0].msg}` : ''}`, w.length ? 'warn' : 'ok');
  } }]);
  const ok = $('#mbox .mf .btn.pri'); if (ok) { ok.id = 'tplOk'; ok.disabled = missing.length > 0; }
  $('#tplSel').onchange = e => wizard(e.target.value);
}

// ---- the mini SFC diagram: pure SVG text of a chart (vertical chain in list order, jumps on the left margin)
const BW = 60, BH = 22, CX = 56;
export function sfcSVG(c, st) {
  if (!c || !c.steps.length) return '';
  const active = new Set(st && st.active || []), alarm = st && st.alarm ? st.alarm.step : null;
  const ids = c.steps.map(s => s.id), first = new Map();
  for (const t of c.trans) { const f = t.from[0]; if (!first.has(f)) first.set(f, []); first.get(f).push(t); }
  const parts = []; let y = 8, maxX = 200;
  const short = s => { s = String(s || ''); return s.length > 28 ? s.slice(0, 27) + '…' : s; };
  c.steps.forEach((s, i) => {
    const next = ids[i + 1], trs = first.get(s.id) || [], y0 = y;
    const cls = `${active.has(s.id) ? 'act' : ''}${alarm === s.id ? ' alarm' : ''}`.trim();
    parts.push(`<g data-step="${esc(s.id)}"${cls ? ` class="${cls}"` : ''}><title>${esc(s.id)} ${esc(s.name || '')}</title><rect class="bx" x="${CX - BW / 2}" y="${y0}" width="${BW}" height="${BH}"/>${s.init ? `<rect class="bx" x="${CX - BW / 2 + 3}" y="${y0 + 3}" width="${BW - 6}" height="${BH - 6}" fill="none"/>` : ''}<text x="${CX}" y="${y0 + 15}" text-anchor="middle">${esc(s.id)}</text><circle class="tok" cx="${CX + BW / 2 - 8}" cy="${y0 + BH / 2}" r="3"/><text class="c" x="${CX + BW / 2 + 6}" y="${y0 + 15}">${esc(short(s.name))}</text></g>`);
    y += BH;
    if (!trs.length) { y += 14; return; }
    const toNext = trs.some(t => t.to.includes(next));
    trs.forEach((t, k) => {
      const yb = y + 10;
      parts.push(`<line class="ln" x1="${CX}" y1="${y}" x2="${CX}" y2="${yb}"/>`);
      if (t.from.length > 1) parts.push(`<line class="ln" x1="${CX - 26}" y1="${yb - 5}" x2="${CX + 26}" y2="${yb - 5}"/><line class="ln" x1="${CX - 26}" y1="${yb - 3}" x2="${CX + 26}" y2="${yb - 3}"/>`);
      parts.push(`<line class="ln" x1="${CX - 9}" y1="${yb}" x2="${CX + 9}" y2="${yb}" stroke-width="2"/><text class="c" x="${CX + 14}" y="${yb + 4}">${esc(t.id)} ${esc(short(t.cond))}</text>`);
      if (t.to.length > 1) parts.push(`<line class="ln" x1="${CX - 26}" y1="${yb + 4}" x2="${CX + 26}" y2="${yb + 4}"/><line class="ln" x1="${CX - 26}" y1="${yb + 6}" x2="${CX + 26}" y2="${yb + 6}"/>`);
      const jumps = t.to.filter(x => x !== next);
      if (jumps.length) parts.push(`<path class="jp" d="M${CX - 9} ${yb} H6"/><text x="2" y="${yb + 13}">→ ${esc(jumps.join(', '))}</text>`);
      maxX = Math.max(maxX, CX + 14 + 7 * (t.id.length + 1 + short(t.cond).length));
      y = yb + (jumps.length ? 16 : 6) + (k === trs.length - 1 ? 0 : 2);
    });
    if (toNext && next) parts.push(`<line class="ln" x1="${CX}" y1="${y}" x2="${CX}" y2="${y + 10}"/>`);
    y += 10;
  });
  const w = Math.max(240, Math.ceil(maxX) + 8), h = y + 6;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="SFC of ${esc(c.tag)}">${parts.join('')}</svg>`;
}

// ---- live refresh: classes and texts only
function findCache(el) {
  cache = { list: new Map(), rows: new Map(), tv: new Map(), g: new Map(), lamps: new Map(), key: '' };
  for (const r of el.querySelectorAll('#seqList [data-chart]')) cache.list.set(r.dataset.chart, r);
  for (const r of el.querySelectorAll('#stepTbl tr[data-step]')) { cache.rows.set(r.dataset.step, r); cache.lamps.set(r.dataset.step, r.querySelector('.lamp')); }
  for (const r of el.querySelectorAll('#stepTbl tr[data-trans]')) cache.tv.set(r.dataset.trans, r.querySelector('.tv'));
  for (const g of el.querySelectorAll('#sfc g[data-step]')) cache.g.set(g.dataset.step, g);
}
const tog = (el, c, on) => { if (el && el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); };
function seqLive(st) {
  if (!cache) return;
  const running = st.state === 'run', byId = new Map(st.charts.map(c => [c.id, c]));
  for (const [id, r] of cache.list) {
    const c = byId.get(id), act = c && c.active && c.active.length > 0;
    tog(r, 'run', act && running); tog(r, 'fault', !!(c && c.alarm));
    const s = r.querySelector('.st'), t = c && c.active ? c.active.join(',') : '';
    if (s && s.textContent !== t) s.textContent = t;
  }
  const c = byId.get(dk().chart), A = new Set(c && c.active || []), al = c && c.alarm ? c.alarm.step : null;
  for (const [sid, r] of cache.rows) { tog(r, 'act', A.has(sid)); tog(r, 'alarm', al === sid); tog(cache.lamps.get(sid), 'on', A.has(sid)); }
  for (const [sid, g] of cache.g) { tog(g, 'act', A.has(sid)); tog(g, 'alarm', al === sid); }
  const tv = c && c.trans || {};
  for (const [tid, el] of cache.tv) { const v = tv[tid]; tog(el, 't', v === true); tog(el, 'f', v === false); }
}

// ---- events
function selectStep(sid, scroll) {
  dk().step = sid;
  for (const r of $$('#stepTbl tr[data-step]')) r.classList.toggle('sel', r.dataset.step === sid);
  const r = $(`#stepTbl tr[data-step="${sid}"]`); if (r && scroll && r.scrollIntoView) try { r.scrollIntoView({ block: 'nearest' }); } catch (_) { }
}
function selectChart(id) { if (dk().chart === id) return; dk().chart = id; dk().step = null; ui.aed = null; pickClose(); hooks.render(true); const r = $(`#seqList [data-chart="${id}"]`); if (r) r.focus(); }
function newChart() { return { steps: [{ id: 'S0', name: 'Initial step', init: true, timeout: 0, actions: [] }], trans: [] }; }
function stepAfter(c, sid) { const i = c.steps.findIndex(s => s.id === sid); return c.steps[i + 1] ? c.steps[i + 1].id : c.steps[0].id; }
function focusProblem(x) {
  if (!x) return;
  if (!x.chart && /^Variable|variable/.test(x.msg)) { hooks.setTab && hooks.setTab('vars'); return; }
  if (x.trans) { const i = $(`#stepTbl tr[data-trans="${x.trans}"] [data-tf="cond"]`); if (i) { i.focus(); try { i.select(); } catch (_) { } } return; }
  if (x.step) { selectStep(x.step, true); if (x.action != null) openAed(x.step, x.action); else { const i = $(`#stepTbl tr[data-step="${x.step}"] [data-sf="name"]`); if (i) i.focus(); } }
}
function onClick(e) {
  const t = e.target;
  const g = t.closest('#sfc g[data-step]'); if (g) { selectStep(g.dataset.step, true); return; }
  const pr = t.closest('#seqProbs [data-pi]'); if (pr) { focusProblem(probList[+pr.dataset.pi]); return; }
  const row = t.closest('#seqList [data-chart]'); if (row) { selectChart(row.dataset.chart); return; }
  if (t.closest('#seqPop')) { const b = t.closest('[data-pa]'); if (b) b.dataset.pa === 'ok' ? pickOk() : pickClose(); return; }
  const b = t.closest('button'); const c = curChart();
  if (!b) { const sr = t.closest('#stepTbl tr[data-step]'); if (sr) selectStep(sr.dataset.step); return; }
  if (b.disabled) return;
  if (b.id === 'seqAdd') { const id = addChart(newChart()); if (id) { dk().chart = id; dk().step = 'S0'; hooks.render(true); } return; }
  if (b.id === 'seqTpl') { wizard(); return; }
  if (!c) return;
  if (b.id === 'seqDup') { const id = dupChart(c.id); if (id) { dk().chart = id; hooks.render(true); } return; }
  if (b.id === 'seqDel') { const tag = c.tag; if (removeChart(c.id)) toast(`Deleted ${tag} · Ctrl+Z to undo`); return; }
  if (b.id === 'seqUp' || b.id === 'seqDown') { moveChart(c.id, b.id === 'seqUp' ? -1 : 1); return; }
  if (b.id === 'seqRenumber') { renumber(c.id); return; }
  if (b.id === 'stepAdd') { const after = dk().step && c.steps.some(s => s.id === dk().step) ? dk().step : c.steps.length ? c.steps[c.steps.length - 1].id : null; const sid = after ? insertStepAfter(c.id, after) : null; if (sid) { dk().step = sid; hooks.render(true); const i = $(`#stepTbl tr[data-step="${sid}"] [data-sf="name"]`); if (i) i.focus(); } return; }
  if (b.dataset.ae) { const k = b.dataset.ae; if (k === 'ok') aedCommit(); else if (k === 'del') aedRemove(); else if (k === 'left') aedLeft(); else { ui.aed = null; hooks.render(); } return; }
  const sr = b.closest('tr[data-step]'), tr = b.closest('tr[data-trans]');
  if (sr) {
    const sid = sr.dataset.step; selectStep(sid);
    if (b.dataset.act != null) { openAed(sid, +b.dataset.act); return; }
    if (b.dataset.aa) { openAed(sid, -1); return; }
    if (b.dataset.ta === 'add') { addTrans(c.id, { from: [sid], to: [stepAfter(c, sid)], cond: 'TRUE', delay: 0 }); return; }
    if (b.dataset.ta === 'close') { const st = startStep(c), tid = st && addTrans(c.id, { from: [sid], to: [st.id], cond: 'TRUE', delay: 0 }); if (tid) { hooks.render(true); const i = $(`#stepTbl tr[data-trans="${tid}"] [data-tf="cond"]`); if (i) i.focus(); } return; }
    const sa = b.dataset.sa;
    if (sa === 'dup') { const n = dupStep(c.id, sid); if (n) dk().step = n; return; }
    if (sa === 'up' || sa === 'down') { moveStep(c.id, sid, sa === 'up' ? -1 : 1); return; }
    if (sa === 'del') { removeStep(c.id, sid, true); return; }
  }
  if (tr) {
    const tid = tr.dataset.trans;
    if (b.dataset.ta === 'del') { removeTrans(c.id, tid); return; }
    if (b.dataset.ta === 'pick') { openPick(tid); return; }
  }
}
function onChange(e) {
  const el = e.target, c = curChart();
  if (el.closest('#seqPop')) { const P = ui.pick; if (!P) return; const f = el.dataset.pf; if (f === 'src') { P.src = el.value; P.sig = ''; } else if (f) P[f] = el.value; pickRender(); const n = $(`#seqPop [data-pf="${f === 'src' ? 'sig' : f}"]`); if (n) n.focus(); return; }
  if (el.dataset.af) { if (ui.aed) aedField(el); return; }
  if (!c) return;
  const redo = ok => { if (!ok) hooks.render(true); };
  if (el.dataset.cf) {
    const k = el.dataset.cf;
    if (k === 'name') return redo(updateChart(c.id, { name: el.value.trim() || c.name }));
    if (k === 'tag') { const v = el.value.trim(); if (v === c.tag) return; const r = renameChartTag(c.id, v); if (!r || !r.ok) { toast((r && r.msg) || `Could not rename ${c.tag}`, 'warn'); hooks.render(true); } else if (r.renamed) toast(`Renamed ${c.tag} to ${v}: ${r.renamed} reference${r.renamed === 1 ? '' : 's'} updated`); return; }
    if (k === 'on') return redo(updateChart(c.id, { on: el.checked }));
    if (k === 'fault') return redo(updateChart(c.id, { fault: el.value }));
    if (k === 'cycle') return redo(updateChart(c.id, { cycle: el.value }));
  }
  const sr = el.closest('tr[data-step]');
  if (sr && el.dataset.sf) {
    const sid = sr.dataset.step, k = el.dataset.sf, s = c.steps.find(x => x.id === sid); if (!s) return;
    if (k === 'init') return redo(updateStep(c.id, sid, { init: el.checked }));
    if (k === 'name') return redo(updateStep(c.id, sid, { name: el.value.trim() }));
    if (k === 'timeout') { const x = parseNum(el.value); if (x == null) { el.value = numStr(s.timeout || 0); return; } return redo(updateStep(c.id, sid, { timeout: x })); }
  }
  const tr = el.closest('tr[data-trans]');
  if (tr && el.dataset.tf) {
    const tid = tr.dataset.trans, k = el.dataset.tf, t = c.trans.find(x => x.id === tid); if (!t) return;
    if (k === 'to' || k === 'from') { if (el.value === '__par') return openParallel(tid); if (el.value === '__multi') return; return redo(updateTrans(c.id, tid, { [k]: [el.value] })); }
    if (k === 'cond') { const v = normExpr(el.value) || 'TRUE'; if (v === t.cond) { if (el.value !== v) el.value = v; return; } return redo(updateTrans(c.id, tid, { cond: v })); }
    if (k === 'delay') { const x = parseNum(el.value); if (x == null) { el.value = numStr(t.delay || 0); return; } return redo(updateTrans(c.id, tid, { delay: x })); }
  }
}
function onKey(e) {
  const el = e.target;
  if (e.key === 'Enter') {
    if (el.closest('#seqPop')) { e.preventDefault(); if (el.dataset.pf === 'val') ui.pick.val = el.value; pickOk(); return; }
    if (el.closest('tr.aed') && el.tagName !== 'BUTTON') { e.preventDefault(); aedCommit(); return; }
    if (el.matches('input[type=text]')) { e.preventDefault(); el.dispatchEvent(new Event('change', { bubbles: true })); return; } // applies it; the focus stays
    if (el.matches('#seqList [data-chart]')) { e.preventDefault(); const i = $('#stepTbl [data-sf="name"]'); if (i) i.focus(); return; }
  }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && el.matches('#seqList [data-chart]')) {
    e.preventDefault(); const rows = $$('#seqList [data-chart]'), i = rows.indexOf(el), j = Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    if (rows[j]) selectChart(rows[j].dataset.chart);
  }
  if (e.key === 'Enter' && el.closest('#seqProbs [data-pi]')) { e.preventDefault(); focusProblem(probList[+el.dataset.pi]); }
}
function onInput(e) {
  const el = e.target;
  if (el.closest('#seqPop') && el.dataset.pf === 'val' && ui.pick) { ui.pick.val = el.value; const p = $('#pickPrev'); if (p) p.textContent = pickResult(); }
}
export function setAutoStart(on) { if (!setAuto(!!on)) hooks.render(true); }
export function init(h) {
  hooks = { ...hooks, ...h };
  const el = $('#dSeq');
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  el.addEventListener('keydown', onKey);
  el.addEventListener('input', onInput);
}
