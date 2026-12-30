// Line Logic PropertyManager (Motion Study › Line Logic): the line's IF-THEN rules, each with its trigger (When),
// a delay and its actions (Then). Every change is one Undo step (document/logic-doc.js); a rule that names a
// deleted component shows red and is skipped in the run, a warning (an axis not in Triggered mode) shows orange.
import { S } from '../core/state.js';
import { $, esc, numStr } from '../core/util.js';
import { addRule, moveRule, removeRule, ruleById, rules, updateRule } from '../document/logic-doc.js';
import { locked } from '../document/query.js';
import { ACTIONS, TRIGGERS, ruleProblems, ruleText } from '../simulation/logic.js';
import { world } from '../viewport/scene.js';
import { ic } from './icons.js';

const sec = (t, h) => `<div class="sec"><h4>${esc(t)}</h4>${h}</div>`;
const opts = (list, v) => list.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('');
// the components of a type, for a rule's item lists (a deleted one stays listed as "(deleted)" so the rule shows it)
function itemOpts(type, id) {
  const its = S.doc.items.filter(i => i.type === type && !i.spawned);
  const list = its.map(i => [i.id, i.name]);
  if (id && !its.some(i => i.id === id)) list.unshift([id, S.doc.items.some(i => i.id === id) ? '(wrong type)' : '(deleted)']);
  if (!id) list.unshift(['', `Choose a ${type === 'linear' ? 'linear axis' : type === 'rotary' ? 'rotary table' : type === 'sensor' ? 'sensor' : type === 'pusher' ? 'pusher' : type}…`]);
  return opts(list, id || '');
}
const numIn = (attr, v, u, dis, title) => `<span class="u lnum"><input type="text" inputmode="decimal" ${attr} value="${esc(numStr(v))}"${dis} title="${esc(title)}"><span>${esc(u)}</span></span>`;

function whenHTML(r, dis) {
  const w = r.when, sel = (k, list, v) => `<select data-lw="${k}"${dis}>${opts(list, v)}</select>`;
  let h = sel('type', Object.entries(TRIGGERS).map(([k, t]) => [k, t.label]), w.type);
  if (w.type === 'sensor') h += `<select data-lw="id"${dis}>${itemOpts('sensor', w.id)}</select>` + sel('edge', [['on', 'turns ON'], ['off', 'turns OFF']], w.edge) + sel('result', [['', 'any product'], ['NG', 'product inspected NG'], ['OK', 'product inspected OK']], w.result || '');
  else if (w.type === 'camera') h += `<select data-lw="id"${dis}>${itemOpts('camera', w.id)}</select>` + sel('result', [['NG', 'result NG'], ['OK', 'result OK']], w.result);
  else if (w.type === 'timer') h += numIn('data-lw="every"', w.every, 's', dis, 'Every (s)') + `<small>from</small>` + numIn('data-lw="start"', w.start, 's', dis, 'First at start + every (s)');
  return `<div class="lrow lwhen"><b>When</b>${h}</div>`;
}
function actHTML(a, k, n, dis) {
  const sel = (key, list, v) => `<select data-la="${key}" data-ai="${k}"${dis}>${opts(list, v)}</select>`;
  let h = sel('do', Object.entries(ACTIONS).map(([key, t]) => [key, t.label]), a.do);
  if (a.do === 'wait') h += numIn(`data-la="s" data-ai="${k}"`, a.s, 's', dis, 'Wait (s)');
  else {
    h += `<select data-la="id" data-ai="${k}"${dis}>${itemOpts(ACTIONS[a.do].ref, a.id)}</select>`;
    if (a.do === 'conveyor') h += sel('run', [['0', 'Stop'], ['1', 'Run']], a.run ? '1' : '0');
    if (a.do === 'axis') h += sel('to', [['A', 'Go to A'], ['B', 'Go to B']], a.to);
  }
  const b = (attr, icon, t, off) => `<button class="lib" ${attr}="${k}" title="${t}" aria-label="${t}"${dis || off ? ' disabled' : ''}>${icon}</button>`;
  return `<div class="lrow lact" data-ai="${k}"><b>${k ? '' : 'Then'}</b>${h}${b('data-laup', '↑', 'Move this action up', !k)}${b('data-ladel', '×', 'Remove this action')}</div>`;
}
function ruleHTML(r, i, n, dis) {
  const pr = ruleProblems(r, S.doc.items), err = pr.some(p => p.level === 'error'), fired = locked() && world.lg ? world.lg.fired.get(r.id) || 0 : null;
  return `<div class="lrule${err ? ' bad' : ''}${r.on ? '' : ' off'}" data-rule="${esc(r.id)}">
    <div class="lrow lhead"><label class="ck" title="Enabled: the rule runs"><input type="checkbox" data-lr="on"${r.on ? ' checked' : ''}${dis}></label><input type="text" class="lname" data-lr="name" value="${esc(r.name)}" aria-label="Rule name"${dis}>${fired != null ? `<em class="lfired" title="Times this rule fired in the run">${fired}×</em>` : ''}<button class="lib" data-lmove="-1" title="Move the rule up" aria-label="Move the rule up"${dis || !i ? ' disabled' : ''}>↑</button><button class="lib" data-lmove="1" title="Move the rule down" aria-label="Move the rule down"${dis || i === n - 1 ? ' disabled' : ''}>↓</button><button class="lib dan" data-ldel="1" title="Delete Rule" aria-label="Delete Rule"${dis}>${ic('delete')}</button></div>
    ${whenHTML(r, dis)}
    <div class="lrow"><b>Delay</b>${numIn('data-lr="delay"', r.delay, 's', dis, 'Delay before the first action (s)')}</div>
    ${r.then.map((a, k) => actHTML(a, k, r.then.length, dis)).join('') || '<div class="lrow lact"><b>Then</b><small>No actions yet</small></div>'}
    <div class="lrow"><b></b><button class="btn" data-laadd="1"${dis}>+ Add Action</button></div>
    <div class="ltext">${esc(ruleText(r, S.doc.items))}</div>
    ${pr.map(p => `<div class="lprob ${p.level}">${p.level === 'error' ? '⛔' : '⚠'} ${esc(p.msg)}${p.level === 'error' ? ' · skipped in the run' : ''}</div>`).join('')}
  </div>`;
}
export function logicHTML() {
  const list = rules(), dis = locked() ? ' disabled' : '';
  const lock = locked() ? `<div class="lock">Rules are locked while the simulation runs. Click <b>Reset</b> (Home) to edit. The counts show how often each rule fired.</div>` : '';
  return `<div class="hd pmhd"><h2>${ic('logic')} Line Logic</h2><div>IF-THEN rules between sensors, cameras and the equipment, run on every simulation step</div><button class="btn" id="lClose" title="Close Line Logic (Esc)">Close</button></div>${lock}
  ${sec(`Rules (${list.length})`, `${list.map((r, i) => ruleHTML(r, i, list.length, dis)).join('') || '<div class="empty">No rules yet. A rule waits for a trigger (a photo eye turns ON, a camera result, a timer, the start) and then runs its actions in order: stop or run a conveyor, move a Triggered axis to A or B, index a Triggered rotary table, trigger a camera, fire a pusher, wait.</div>'}
    <div class="acts"><button class="btn pri" id="lAdd"${dis}>+ Add Rule</button></div>`)}
  ${sec('How it works', `<ol class="steps"><li>Add a <b>Photo Eye</b> from the library on a conveyor, across the belt.</li><li>Click <b>+ Add Rule</b>: <i>When</i> the photo eye turns ON, <i>Then</i> Stop the conveyor, Wait 2 s, Run it.</li><li>Equipment moved by rules: set <b>Motion type</b> to <b>Triggered</b> (linear axis, rotary table) and a camera's <b>Trigger</b> to <b>By Line Logic</b>.</li><li>Click <b>Play</b>. <b>Statistics</b> shows the counts and the event log.</li></ol><p class="hint">For a machine cycle (step by step) use <b>Program</b>.</p>`)}`;
}

// a sensible new rule: the first photo eye turning ON, no action yet
function newRule() {
  const eye = S.doc.items.find(i => i.type === 'sensor'), conv = S.doc.items.find(i => i.type === 'conveyor' && !i.spawned);
  return { when: eye ? { type: 'sensor', id: eye.id, edge: 'on' } : { type: 'start' }, delay: 0, then: conv ? [{ do: 'conveyor', id: conv.id, run: false }] : [] };
}
const parseNum = v => { const x = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? Math.max(0, x) : null; };
function onChange(el) {
  const box = el.closest('[data-rule]'); if (!box) return;
  const r = ruleById(box.dataset.rule); if (!r) return;
  if (el.dataset.lr) {
    const k = el.dataset.lr;
    if (k === 'on') return updateRule(r.id, { on: el.checked });
    if (k === 'name') return updateRule(r.id, { name: el.value.trim() || r.name });
    if (k === 'delay') { const x = parseNum(el.value); return x == null ? (el.value = numStr(r.delay)) : updateRule(r.id, { delay: x }); }
  }
  if (el.dataset.lw) {
    const k = el.dataset.lw, w = { ...r.when };
    if (k === 'type') { const t = el.value, first = TRIGGERS[t].ref && S.doc.items.find(i => i.type === TRIGGERS[t].ref); return updateRule(r.id, { when: { type: t, id: first ? first.id : '', edge: 'on', result: t === 'camera' ? 'NG' : undefined, every: 5, start: 0 } }); }
    if (k === 'every' || k === 'start') { const x = parseNum(el.value); if (x == null) { el.value = numStr(w[k]); return; } w[k] = x; }
    else if (k === 'result' && !el.value) delete w.result; else w[k] = el.value;
    return updateRule(r.id, { when: w });
  }
  if (el.dataset.la) {
    const k = el.dataset.la, i = +el.dataset.ai, then = r.then.map(a => ({ ...a })), a = then[i]; if (!a) return;
    if (k === 'do') { const ref = ACTIONS[el.value].ref, first = ref && S.doc.items.find(x => x.type === ref && !x.spawned); then[i] = { do: el.value, id: first ? first.id : '', run: false, to: 'B', s: 1 }; }
    else if (k === 's') { const x = parseNum(el.value); if (x == null) { el.value = numStr(a.s); return; } a.s = x; }
    else if (k === 'run') a.run = el.value === '1';
    else a[k] = el.value;
    return updateRule(r.id, { then });
  }
}
function onClick(e) {
  const t = e.target.closest('button'); if (!t || t.disabled) return false;
  if (t.id === 'lClose') { closeLogic(); return true; }
  if (t.id === 'lAdd') { addRule(newRule()); return true; }
  const box = t.closest('[data-rule]'), r = box && ruleById(box.dataset.rule); if (!r) return false;
  if (t.dataset.ldel) { removeRule(r.id); return true; }
  if (t.dataset.lmove) { moveRule(r.id, +t.dataset.lmove); return true; }
  if (t.dataset.laadd) { const conv = S.doc.items.find(i => i.type === 'conveyor' && !i.spawned); updateRule(r.id, { then: [...r.then, r.then.length ? { do: 'wait', s: 1 } : { do: 'conveyor', id: conv ? conv.id : '', run: false }] }); return true; }
  if (t.dataset.ladel) { updateRule(r.id, { then: r.then.filter((_, k) => k !== +t.dataset.ladel) }); return true; }
  if (t.dataset.laup) { const k = +t.dataset.laup, th = r.then.slice(); if (k > 0) { [th[k - 1], th[k]] = [th[k], th[k - 1]]; updateRule(r.id, { then: th }); } return true; }
  return false;
}
let hooks = { repane: () => { }, ui: () => { } };
export function openLogic() { S.pm = 'logic'; S.tab = 'prop'; hooks.repane(); hooks.ui(); document.body.classList.add('sideOpen'); }
export function closeLogic() { if (S.pm === 'logic') S.pm = null; hooks.repane(); hooks.ui(); }

// Event wiring: main.js calls init() once (via properties.js, which owns the pane).
export function init(h) {
  hooks = h;
  $('#pane').addEventListener('change', e => { if (S.pm !== 'logic') return; const el = e.target; if (el.matches('[data-lr],[data-lw],[data-la]')) { e.stopPropagation(); onChange(el); } }, true);
  $('#pane').addEventListener('keydown', e => { if (S.pm !== 'logic' || e.key !== 'Enter') return; const el = e.target; if (el.matches('input[type=text][data-lr],input[data-lw],input[data-la]')) { e.preventDefault(); e.stopPropagation(); el.blur(); onChange(el); } }, true);
  $('#pane').addEventListener('click', e => { if (S.pm === 'logic' && onClick(e)) { e.stopPropagation(); } }, true);
}
