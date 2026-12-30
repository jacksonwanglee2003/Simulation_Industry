// Program dock › I/O Tags, Variables and Text. I/O Tags: every signal of every tagged component (and the operator panel
// and system signals) with its PLC address, the value now and forcing; renaming a tag rewrites every reference. Variables:
// the program's BOOL / INT / REAL variables with their initial and live values. Text: the whole program as text
// (Apply = one Undo step). Edits go through document/prog-doc.js; forcing is runtime only (simulation/seq.js).
import { S } from '../core/state.js';
import { $, $$, esc, nf, numStr } from '../core/util.js';
import { locked } from '../document/query.js';
import { addVar, assignAddrs, prog, removeVar, renameTag, setAddr, setAddrStyle, setText, updateVar } from '../document/prog-doc.js';
import { addrClass, addrPlan, ioCsv, progProblems } from '../simulation/prog.js';
import { progToText } from '../simulation/prog-text.js';
import { forceSet, ioRows, ioValue, pulseOnce } from '../simulation/seq.js';
import { world } from '../viewport/scene.js';
import { download, slug, toast } from './dialogs.js';

let hooks = { render: () => { }, ui: () => { }, setTab: () => { } };
const dk = () => S.dock || (S.dock = { tab: 'seq', chart: null });
const opt = (v, l, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(l)}</option>`;
const dis = () => locked() ? ' disabled' : '';
const LOCK = '<div class="dlock">Editing is locked while the simulation runs. Click Reset (Home) to edit. Forcing works in a run.</div>';
const parseNum = v => { const x = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const forced = key => !!(world.forces && world.forces.has(key));
const valOf = key => { try { return ioValue(world, key); } catch (_) { return NaN; } };
const valText = (r, v) => v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '–' : r.dtype === 'INT' ? String(Math.trunc(v)) : nf(+v, 3) + (r.unit ? ' ' + r.unit : '');
const tog = (el, c, on) => { if (el && el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); };
const setT = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };

// ================= I/O Tags
const io = () => { const d = dk(); if (!d.io) d.io = { q: '', show: 'all', all: false }; return d.io; };
function rowsNow() {
  let rows; try { rows = ioRows(world, S.doc.items, prog()); } catch (_) { rows = []; }
  return rows || [];
}
let usedKeys = new Set();
function usedNow() {
  // keys the program names: actions' sig and references in conditions (a coarse token scan is enough for a filter)
  const p = prog(), s = new Set();
  for (const c of p.charts) {
    for (const st of c.steps) for (const a of st.actions) { if (a.sig) s.add(String(a.sig).toUpperCase()); if (a.expr) for (const m of String(a.expr).matchAll(/[A-Za-z_][\w]*\.[A-Za-z_]\w*/g)) s.add(m[0].toUpperCase()); }
    for (const t of c.trans) for (const m of String(t.cond).matchAll(/[A-Za-z_][\w]*\.[A-Za-z_]\w*/g)) s.add(m[0].toUpperCase());
  }
  return s;
}
function filtered(rows) {
  const f = io(), q = f.q.trim().toLowerCase();
  return rows.filter(r => (f.show === 'all' || (f.show === 'in' && r.dir === 'in') || (f.show === 'out' && r.dir === 'out') || (f.show === 'used' && usedKeys.has(r.key)) || (f.show === 'forced' && forced(r.key)))
    && (!q || [r.key, r.name, r.desc, r.addr || ''].some(x => String(x).toLowerCase().includes(q))));
}
function capText() {
  const p = prog(), style = p.addrStyle || 'siemens', n = { di: 0, dq: 0, ai: 0, aq: 0 };
  for (const a of Object.values(p.addr || {})) { const c = addrClass(style, a); if (c && c in n) n[c]++; }
  let cap = null; try { cap = addrPlan(S.doc.items, p, style, false).report.capacity; } catch (_) { cap = null; }
  const hasPlc = cap && Object.values(cap).some(x => x > 0), short = hasPlc && Object.keys(n).some(k => n[k] > cap[k]);
  const txt = ['di', 'dq', 'ai', 'aq'].map(k => `${k.toUpperCase()} ${n[k]} / ${hasPlc ? cap[k] : '–'}`).join(' · ') + (hasPlc ? '' : ' (no PLC in the line)');
  return { txt, short };
}
let ioCache = null;
function ioHTML() {
  const f = io(), p = prog(), D = dis(), all = rowsNow(); usedKeys = usedNow();
  const rows = filtered(all), cap = capText(), nf0 = world.forces ? world.forces.size : 0;
  const head = `<div class="dh"><label for="ioFilter">Filter</label><input type="text" id="ioFilter" value="${esc(f.q)}" placeholder="tag, signal, equipment" spellcheck="false">
    <select id="ioShow" aria-label="Show">${opt('all', 'All signals', f.show === 'all')}${opt('in', 'Inputs', f.show === 'in')}${opt('out', 'Outputs', f.show === 'out')}${opt('used', 'Used in program', f.show === 'used')}${opt('forced', 'Forced', f.show === 'forced')}</select>
    <label for="ioStyle">Addresses</label><select id="ioStyle" title="PLC address style"${D}>${opt('siemens', 'Siemens (I0.0 / Q0.0)', p.addrStyle !== 'mitsubishi')}${opt('mitsubishi', 'Mitsubishi (X0 / Y0)', p.addrStyle === 'mitsubishi')}</select>
    <button type="button" class="ob" id="ioAssign" title="Number the PLC addresses of the signals the program uses (tick All for every signal)"${D}>Assign addresses</button><label class="ck"><input type="checkbox" id="ioAll"${f.all ? ' checked' : ''}${D}> All</label>
    <button type="button" class="ob" id="ioClear" title="Remove every force"${nf0 ? '' : ' disabled'}>Clear forces (${nf0})</button>
    <button type="button" class="ob" id="ioCsv" title="Download the tag table as a .csv file (a PLC symbol table)">Export CSV</button>
    <span id="ioCap" class="${cap.short ? 'short' : ''}" title="Addresses given / the I/O of the line's PLCs">${esc(cap.txt)}</span></div>`;
  let prevId = null;
  const body = rows.map(r => {
    const first = r.id && r.id !== prevId; prevId = r.id;
    const tagCell = !r.id ? `<span class="mono">${esc(r.tag)}</span>` : first ? `<input type="text" data-io="tag" value="${esc(r.tag)}" title="Rename the tag: every reference in the program follows (one Undo step)" aria-label="Tag of ${esc(r.name)}" spellcheck="false"${D}>` : `<span class="mono u">${esc(r.tag)}</span>`;
    const isF = forced(r.key), bool = r.dtype === 'BOOL', sys = !r.id;
    let force = '';
    if (!sys) {
      if (bool) force = `<select data-io="force" aria-label="Force ${esc(r.key)}" title="Force the signal (commissioning): the program and the equipment see this value">${opt('', '—', !isF)}${opt('1', 'ON', isF && world.forces.get(r.key) === 1)}${opt('0', 'OFF', isF && world.forces.get(r.key) === 0)}</select>`;
      else force = `<span class="fn"><input type="text" data-io="fval" value="${isF ? esc(numStr(world.forces.get(r.key))) : ''}" aria-label="Force value of ${esc(r.key)}" placeholder="value"><button type="button" class="ob sm" data-io="fset" title="Force this value">Force</button>${isF ? '<button type="button" class="ob sm" data-io="funf" title="Remove the force">✕</button>' : ''}</span>`;
      if (r.dir === 'out' && r.mode === 'pulse') force += ` <button type="button" class="ob sm" data-io="pulse" title="Send one pulse (jog)">Pulse</button>`;
    }
    const v = valOf(r.key);
    const val = bool ? `<span class="lamp${v ? ' on' : ' off'}"></span> <span class="val">${v ? 'ON' : 'OFF'}</span>` : `<span class="val">${esc(valText(r, v))}</span>`;
    return `<tr data-key="${esc(r.key)}" class="${isF ? 'forced' : ''}"><td>${tagCell}</td><td class="k">${esc(r.sig)}${isF ? '<span class="fb" title="Forced">F</span>' : ''}</td>
      <td class="a">${r.phys || r.addr ? `<input type="text" data-io="addr" value="${esc(r.addr || '')}" placeholder="${esc(r.phys ? r.phys.toUpperCase() : '')}" title="PLC address (a label: it does not change the simulation)" aria-label="Address of ${esc(r.key)}" spellcheck="false"${D}>` : ''}</td>
      <td>${esc(r.name)}</td><td>${r.dir === 'in' ? 'IN' : 'OUT'}</td><td class="mono">${esc(r.dtype)}${r.mode ? ' ' + esc(r.mode) : ''}${r.unit ? ' ' + esc(r.unit) : ''}</td><td class="d">${esc(r.desc)}</td>
      <td class="v">${val}</td><td>${force}</td></tr>`;
  }).join('');
  const note = !all.length ? '<div class="empty">No signals yet: add equipment (conveyors, sensors, cylinders, tables…) to the line.</div>' : !rows.length ? '<div class="empty">No signal matches the filter.</div>' : '';
  const fnote = nf0 && !S.play ? `<div class="hint">Forced outputs are written to the equipment while the simulation steps (Play or Step).</div>` : '';
  return `<div class="dcol" style="flex:1">${locked() ? LOCK : ''}${head}${fnote}<div class="scroll"><table id="ioTbl" class="dt"><thead><tr><th>Tag</th><th>Signal</th><th>Address</th><th>Equipment</th><th>Dir</th><th>Type</th><th>Description</th><th>Value</th><th>Force</th></tr></thead><tbody>${body}</tbody></table>${note}</div></div>`;
}
function ioFind(el) {
  ioCache = [];
  for (const tr of el.querySelectorAll('#ioTbl tr[data-key]')) ioCache.push({ tr, key: tr.dataset.key, lamp: tr.querySelector('.lamp'), val: tr.querySelector('.val'), bool: !!tr.querySelector('.lamp') });
}
export const ioTab = {
  key: () => JSON.stringify([S.rev, locked(), io(), world.forces ? [...world.forces.keys()].join() : '', S.play]),
  render(el) { el.innerHTML = ioHTML(); ioFind(el); },
  live() {
    if (!ioCache) return;
    const rs = new Map(rowsNow().map(r => [r.key, r]));
    for (const c of ioCache) {
      const r = rs.get(c.key); if (!r) continue;
      const v = r.value != null ? (typeof r.value === 'boolean' ? (r.value ? 1 : 0) : r.value) : valOf(c.key);
      if (c.bool) { tog(c.lamp, 'on', !!v); tog(c.lamp, 'off', !v); setT(c.val, v ? 'ON' : 'OFF'); }
      else setT(c.val, valText(r, v));
    }
  },
};
export function showForced() { io().show = 'forced'; hooks.render(true); }
function ioChange(el) {
  const tr = el.closest('tr[data-key]'), key = tr && tr.dataset.key;
  if (el.id === 'ioFilter') { io().q = el.value; return hooks.render(); }
  if (el.id === 'ioShow') { io().show = el.value; return hooks.render(); }
  if (el.id === 'ioAll') { io().all = el.checked; return; }
  if (el.id === 'ioStyle') { const r = setAddrStyle(el.value); if (r && r.cleared) toast(`${r.cleared} address${r.cleared === 1 ? '' : 'es'} of the other style cleared`); hooks.render(true); return; }
  if (!key) return;
  const row = rowsNow().find(r => r.key === key);
  if (el.dataset.io === 'tag') {
    const v = el.value.trim(); if (!row || v === row.tag) return;
    const r = renameTag(row.id, v);
    if (!r || !r.ok) { toast((r && r.msg) || `Could not rename ${row.tag}`, 'warn'); hooks.render(true); }
    else toast(`Renamed ${row.tag} to ${v}${r.renamed ? `: ${r.renamed} reference${r.renamed === 1 ? '' : 's'} in the program updated` : ''}`);
    return;
  }
  if (el.dataset.io === 'addr') {
    const v = el.value.trim(); if (row && v === (row.addr || '')) return;
    const r = setAddr(key, v || null);
    if (!r || !r.ok) { toast((r && r.msg) || 'Not a valid address', 'warn'); hooks.render(true); }
    return;
  }
  if (el.dataset.io === 'force') { doForce(key, el.value === '' ? null : el.value === '1' ? 1 : 0); return; }
}
function doForce(key, v) {
  try { forceSet(world, key, v); } catch (e) { toast(String(e && e.message || e), 'warn'); }
  hooks.render(true); hooks.ui();
}
function ioClick(e) {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.id === 'ioClear') { if (world.forces) for (const k of [...world.forces.keys()]) { try { forceSet(world, k, null); } catch (_) { } } hooks.render(true); hooks.ui(); toast('Forces cleared'); return; }
  if (b.id === 'ioCsv') { let t = ''; try { t = ioCsv(S.doc.items, prog()); } catch (_) { t = ''; } download(slug() + '-io-tags.csv', t, 'text/csv'); return; }
  if (b.id === 'ioAssign') {
    const r = assignAddrs(prog().addrStyle || 'siemens', !!io().all); if (!r) return;
    const plc = r.capacity && Object.values(r.capacity).some(x => x > 0), short = plc && r.short && r.short.length ? r.short : [];
    toast(`Addresses assigned: DI ${r.di}, DQ ${r.dq}, AI ${r.ai}, AQ ${r.aq}${short.length ? ` · more than the line's PLCs have: ${short.map(x => x.toUpperCase()).join(', ')}` : plc ? '' : ' · no PLC in the line to compare with'}`, short.length ? 'warn' : 'ok');
    return;
  }
  const tr = b.closest('tr[data-key]'); if (!tr) return; const key = tr.dataset.key;
  if (b.dataset.io === 'fset') { const i = tr.querySelector('[data-io="fval"]'), x = parseNum(i && i.value); if (x == null) { toast('Type a number to force'); return; } doForce(key, x); return; }
  if (b.dataset.io === 'funf') { doForce(key, null); return; }
  if (b.dataset.io === 'pulse') { try { pulseOnce(world, key); toast(`${key}: one pulse${S.play ? '' : ' (at the next simulation step)'}`); } catch (er) { toast(String(er && er.message || er), 'warn'); } return; }
}

// ================= Variables
let varCache = null;
function varsHTML() {
  const p = prog(), D = dis();
  let probs = []; try { probs = progProblems(p, S.doc.items, S.doc.logic).filter(x => !x.chart); } catch (_) { probs = []; }
  const rows = p.vars.map(v => {
    const init = v.type === 'BOOL' ? `<select data-vf="init"${D}>${opt('0', 'FALSE', !v.init)}${opt('1', 'TRUE', !!v.init)}</select>` : `<input type="text" data-vf="init" value="${esc(numStr(v.init || 0))}"${D}>`;
    return `<tr data-var="${esc(v.name)}"><td><input type="text" data-vf="name" value="${esc(v.name)}" spellcheck="false" aria-label="Variable name"${D}></td>
      <td><select data-vf="type"${D}>${['BOOL', 'INT', 'REAL'].map(t => opt(t, t, t === v.type)).join('')}</select></td><td>${init}</td><td class="v"></td>
      <td><input type="text" data-vf="desc" value="${esc(v.desc || '')}" maxlength="120" aria-label="Description of ${esc(v.name)}"${D}></td>
      <td><button type="button" class="ib" data-va="del" title="Delete the variable" aria-label="Delete the variable"${D}>✕</button></td></tr>`;
  }).join('');
  const pr = probs.map(x => `<div class="lprob ${x.level}">${x.level === 'error' ? '⛔' : '⚠'} ${esc(x.msg)}</div>`).join('');
  return `<div class="dcol" style="flex:1">${locked() ? LOCK : ''}<div class="dh"><span class="cap">Variables (${p.vars.length})</span><button type="button" class="ob" id="varAdd" title="Add a variable (a flag, a counter, a number)"${D}>+ Variable</button><span class="u">Flags (BOOL), counters (INT) and numbers (REAL) of the program, with the value they start a run with. Conditions read them by name; actions write them (N / S / R on a flag, SET, INC / DEC).</span></div>
    <div class="scroll"><table id="varTbl" class="dt"><thead><tr><th>Name</th><th>Type</th><th>Initial</th><th>Value</th><th>Description</th><th></th></tr></thead><tbody>${rows}</tbody></table>${p.vars.length ? '' : '<div class="empty">No variables yet.</div>'}</div>${pr ? `<div id="varProbs">${pr}</div>` : ''}</div>`;
}
export const varsTab = {
  key: () => JSON.stringify([S.rev, locked()]),
  render(el) { el.innerHTML = varsHTML(); varCache = [...el.querySelectorAll('#varTbl tr[data-var]')].map(tr => ({ name: tr.dataset.var, td: tr.querySelector('td.v') })); varsTab.live(); },
  live() {
    if (!varCache) return;
    const vs = new Map(prog().vars.map(v => [v.name, v]));
    for (const c of varCache) {
      const v = vs.get(c.name); if (!v) continue;
      const x = world.t > 0 || S.play ? valOf(c.name) : NaN;
      setT(c.td, !Number.isFinite(x) ? '–' : v.type === 'BOOL' ? (x ? 'TRUE' : 'FALSE') : v.type === 'INT' ? String(Math.trunc(x)) : nf(x, 3));
    }
  },
};
function freeVar() { const have = new Set(prog().vars.map(v => v.name.toUpperCase())); for (let i = 1; ; i++) if (!have.has('VAR' + i)) return 'var' + i; }
function varChange(el) {
  const tr = el.closest('tr[data-var]'); if (!tr) return;
  const name = tr.dataset.var, v = prog().vars.find(x => x.name === name); if (!v) return;
  const k = el.dataset.vf, redo = ok => { if (!ok) hooks.render(true); };
  if (k === 'name') { const n = el.value.trim(); if (n === name) return; return redo(updateVar(name, { name: n })); }
  if (k === 'type') return redo(updateVar(name, { type: el.value, init: el.value === 'BOOL' ? false : 0 }));
  if (k === 'init') { if (v.type === 'BOOL') return redo(updateVar(name, { init: el.value === '1' })); const x = parseNum(el.value); if (x == null) { el.value = numStr(v.init || 0); return; } return redo(updateVar(name, { init: v.type === 'INT' ? Math.trunc(x) : x })); }
  if (k === 'desc') return redo(updateVar(name, { desc: el.value.trim() }));
}
function varClick(e) {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.id === 'varAdd') { const n = freeVar(); if (addVar({ name: n, type: 'BOOL', init: false, desc: '' })) { const i = $(`#varTbl tr[data-var="${n}"] [data-vf="name"]`); if (i) { i.focus(); try { i.select(); } catch (_) { } } } return; }
  const tr = b.closest('tr[data-var]'); if (tr && b.dataset.va === 'del') removeVar(tr.dataset.var);
}

// ================= Text
const tx = { dirty: false, base: '' }; // base: the program text the box was filled with
function textHTML() {
  const ro = locked(), t = progToText(prog());
  if (!tx.dirty) tx.base = t;
  const stale = tx.dirty && tx.base !== t;
  return `<div class="dcol" style="flex:1">${ro ? '<div class="dlock">The text is read-only while the simulation runs. Click Reset (Home) to edit.</div>' : ''}
    <div class="dh"><span class="cap">Program text</span><button type="button" class="ob pri" id="textApply" title="Read the text and replace the program with it (one Undo step)"${ro ? ' disabled' : ''}>Apply</button><button type="button" class="ob" id="textRevert" title="Throw away the changes typed here and show the program as it is"${ro ? ' disabled' : ''}>Revert</button>
    <span class="u">${stale ? 'The program changed since you started typing here: Revert shows it (your text is lost), Apply replaces it with yours.' : 'SEQUENCE … END_SEQUENCE, STEP, TRANSITION … WHEN, N / S / R / P / D / L / SET / INC / DEC / LOG / ALARM. F1: the syntax.'}</span></div>
    <textarea id="progText" spellcheck="false" autocomplete="off" aria-label="Program text"${ro ? ' readonly' : ''}></textarea><div id="textErr" role="list" aria-label="Errors"></div></div>`;
}
export const textTab = {
  key: () => JSON.stringify([tx.dirty ? 'dirty' : S.rev, locked()]),
  render(el) {
    const keep = tx.dirty && $('#progText') ? $('#progText').value : null;
    el.innerHTML = textHTML(); const ta = $('#progText');
    ta.value = keep != null ? keep : progToText(prog());
  },
  live() { },
};
function textErrors(errs) {
  const el = $('#textErr'); if (!el) return;
  el.innerHTML = (errs || []).map((e, i) => `<div data-te="${i}" data-line="${e.line}" data-col="${e.col}" tabindex="0" title="Click to go there">${esc(e.line)}:${esc(e.col)} ${esc(e.msg)}</div>`).join('');
}
function caretTo(line, col) {
  const ta = $('#progText'); if (!ta) return;
  const L = ta.value.split('\n'); let off = 0;
  for (let i = 0; i < Math.min(L.length, Math.max(1, line) - 1); i++) off += L[i].length + 1;
  off += Math.max(0, (col || 1) - 1);
  ta.focus(); try { ta.setSelectionRange(off, off); } catch (_) { }
}
function textApply() {
  const ta = $('#progText'); if (!ta) return;
  const r = setText(ta.value);
  if (!r) { textErrors([{ line: 1, col: 1, msg: 'Could not apply the text' }]); return; }
  if (!r.ok) { textErrors(r.errors && r.errors.length ? r.errors : [{ line: 1, col: 1, msg: 'The program has errors' }]); return; }
  tx.dirty = false; hooks.render(true);
  const errs = (r.problems || []).filter(x => x.level === 'error');
  toast(`Program applied${errs.length ? ` · ⛔ ${errs.length} problem${errs.length === 1 ? '' : 's'}: see Sequences` : ''}`, errs.length ? 'warn' : 'ok');
}

// Event wiring (prog-dock.js calls init once)
export function init(h) {
  hooks = { ...hooks, ...h };
  const di = $('#dIo');
  di.addEventListener('change', e => ioChange(e.target));
  di.addEventListener('click', ioClick);
  di.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input[type=text]')) { e.preventDefault(); if (e.target.dataset.io === 'fval') { const b = e.target.parentNode.querySelector('[data-io="fset"]'); if (b) b.click(); } else e.target.dispatchEvent(new Event('change', { bubbles: true })); } });
  let qT = 0; di.addEventListener('input', e => { if (e.target.id === 'ioFilter') { clearTimeout(qT); qT = setTimeout(() => { io().q = e.target.value; hooks.render(); }, 200); } });
  const dv = $('#dVars');
  dv.addEventListener('change', e => varChange(e.target));
  dv.addEventListener('click', varClick);
  dv.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input[type=text]')) { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); } });
  const dt = $('#dText');
  dt.addEventListener('input', e => { if (e.target.id === 'progText') tx.dirty = true; });
  dt.addEventListener('click', e => {
    const b = e.target.closest('button'); if (b && !b.disabled) { if (b.id === 'textApply') textApply(); if (b.id === 'textRevert') { tx.dirty = false; hooks.render(true); } return; }
    const er = e.target.closest('[data-te]'); if (er) caretTo(+er.dataset.line, +er.dataset.col);
  });
  dt.addEventListener('keydown', e => {
    const er = e.target.closest && e.target.closest('[data-te]'); if (er && e.key === 'Enter') { e.preventDefault(); caretTo(+er.dataset.line, +er.dataset.col); return; }
    // Ctrl+Enter applies; Tab types two spaces (Shift+Tab leaves the box)
    if (e.target.id === 'progText') {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); textApply(); return; }
      if (e.key === 'Tab' && !e.shiftKey && !e.target.readOnly) { e.preventDefault(); const ta = e.target, s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); tx.dirty = true; }
    }
  });
}
