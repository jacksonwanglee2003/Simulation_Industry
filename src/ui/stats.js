// Statistics PropertyManager (Motion Study › Statistics): production counts of the run (fed, passed on, left the
// line, rejected), throughput, sensor counts, cycle times and values, camera inspections, pushers, rules, and the event log
// with Export CSV. Numbers come from simulation/stats.js; while the simulation plays the render loop refreshes the
// panel a few times a second (refreshStats), which costs no extra drawing of the 3D view.
import { S } from '../core/state.js';
import { $, esc, nf } from '../core/util.js';
import { eventRow, eventsCsv, lineStats, sensorValueText } from '../simulation/stats.js';
import { world } from '../viewport/scene.js';
import { download, slug, toast } from './dialogs.js';
import { ic } from './icons.js';

export const LOG_ROWS = 2000; // rows of the event log shown (Export CSV has every event)
const sec = (t, h) => `<div class="sec"><h4>${esc(t)}</h4>${h}</div>`;
const row = (a, b, id) => `<tr><td>${esc(a)}</td><td class="n"${id ? ` data-stat="${id}"` : ''}>${b}</td></tr>`;
const tbl = (head, rows) => `<table class="stbl"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const v = x => x == null ? '–' : esc(String(x));
// a sensor row's value: its kind's text (sensorValueText) or a dash
const valText = x => sensorValueText(x.kind, x.value, x.beams) || '–';

const evClass = r => `ev-${esc(r.kind)}${r.result === 'NG' ? ' res-ng' : r.result === 'OK' ? ' res-ok' : ''}`;
const logRow = e => { const r = eventRow(world, e); return `<tr class="${evClass(r)}"><td class="n">${nf(r.t, 2)}</td><td>${esc(r.kind)}</td><td>${esc(r.item)}</td><td>${esc(r.product)}</td><td>${esc([r.state, r.result, r.detail].filter(Boolean).join(' · '))}</td></tr>`; };
// The Production table's values, by their data-stat id (HTML: some carry a <small> note).
const prodVals = s => ({
  time: nf(s.time, 2) + ' s', fed: `${s.fed}${s.fedNG ? ` <small>(${s.fedOK} OK, ${s.fedNG} NG)</small>` : ''}`, inLine: String(s.inLine), transferred: String(s.transferred),
  removed: String(s.removed), unloaded: String(s.unloaded), rejected: `${s.rejected}${s.rejected ? ` <small>(${s.rejectedNG} NG)</small>` : ''}`, throughput: nf(s.throughput, 2) + ' /min',
});
const camsOf = s => s.cameras.filter(c => c.trigger !== 'off' || c.triggers);
// a sequence's row after its name: state, cycles, last / avg / min / max cycle time
const cyT = x => x == null || !Number.isFinite(x) ? '–' : nf(x, 2);
const seqCells = q => [String(q.state || '').toUpperCase() || '–', String(q.cycles || 0), cyT(q.last), cyT(q.avg), cyT(q.min), cyT(q.max)];
const logNote = n => `Showing the last ${LOG_ROWS} of ${n} events. Export CSV has all of them.`;
const headText = () => `${world.t > 0 ? (S.play ? 'Running' : 'Paused') + ' at ' + nf(world.t, 2) + ' s' : 'Ready · click Play or Step to collect numbers'}. Reset clears them.`;
// What decides the panel's layout (its sections and rows); while it stays the same a refresh only writes numbers.
const shapeOf = (s, evs) => JSON.stringify([s.sensors.map(x => [x.id, x.name]), camsOf(s).map(c => [c.id, c.name]), s.pushers.map(p => [p.id, p.name]),
  s.rules.map(r => [r.id, r.name, r.on, r.text]), (s.seq || []).map(q => [q.id, q.tag, q.name]), evs.length > 0]);
let built = null; // { key, n, evs } of the last panel body made by bodyHTML

function bodyHTML(s = lineStats(world)) {
  const pv = prodVals(s);
  const prod = `<table><tbody>${row('Run time', pv.time, 'time')}${row('Products fed', pv.fed, 'fed')}${row('In the line now', pv.inLine, 'inLine')}${row('Passed to the next conveyor or table', pv.transferred, 'transferred')}${row('Left the line at a belt end', pv.removed, 'removed')}${row('Unloaded from a rotary table', pv.unloaded, 'unloaded')}${row('Rejected by a pusher', pv.rejected, 'rejected')}${row('Throughput (leaving the line)', pv.throughput, 'throughput')}</tbody></table>`;
  const eyes = s.sensors.length ? sec('Sensors', tbl(['Sensor', 'State', 'Count', 'Cycle time', 'Value'], s.sensors.map(x => `<tr data-eye="${esc(x.id)}"><td>${esc(x.name)}</td><td class="${x.on ? 'son' : ''}">${x.on ? 'ON' : 'OFF'}</td><td class="n">${x.count}</td><td class="n">${x.cycle == null ? '–' : nf(x.cycle, 2) + ' s'}</td><td class="n">${esc(valText(x))}</td></tr>`)) + '<small class="h">Count: detections (an encoder: output pulses). Cycle time: the mean time between them. Value: what a measuring sensor reads now (distance, colour, encoder pulses).</small>') : '';
  const cams = camsOf(s);
  const insp = cams.length ? sec('Inspections', tbl(['Camera', 'Triggers', 'Whole', 'Partly', 'Missed', 'OK', 'NG'], cams.map(c => `<tr data-cam="${esc(c.id)}"><td>${esc(c.name)}</td><td class="n">${c.triggers}</td><td class="n">${c.full}</td><td class="n">${c.partial}</td><td class="n">${c.missed}</td><td class="n ok">${c.ok}</td><td class="n ng${c.ng ? ' hot' : ''}">${c.ng}</td></tr>`)) + '<small class="h">Whole: products whole in the field of view and in focus. Partly: partly in view or out of focus (a missed image). Missed: triggers that saw no whole product.</small>') : '';
  const push = s.pushers.length ? sec('Pushers', tbl(['Pusher', 'Fired', 'Rejected'], s.pushers.map(p => `<tr data-push="${esc(p.id)}"><td>${esc(p.name)}</td><td class="n">${p.fired}</td><td class="n">${p.rejected}</td></tr>`))) : '';
  const rules = s.rules.length ? sec('Rules', tbl(['Rule', 'Fired'], s.rules.map(r => `<tr data-rule="${esc(r.id)}" title="${esc(r.text)}"${r.on ? '' : ' class="off"'}><td>${esc(r.name)}</td><td class="n">${r.fired}</td></tr>`))) : '';
  const seq = s.seq && s.seq.length ? sec('Sequences', tbl(['Sequence', 'State', 'Cycles', 'Last', 'Avg', 'Min', 'Max'], s.seq.map(q => `<tr data-seq="${esc(q.id)}"><td>${esc(q.tag)} · ${esc(q.name)}</td>${seqCells(q).map((x, j) => `<td${j ? ' class="n"' : ''}>${esc(x)}</td>`).join('')}</tr>`)) + '<small class="h">Program sequences: machine cycles done and their times in seconds (the last, the mean, the shortest, the longest). Program › Sequences.</small>') : '';
  const evs = world.events, from = Math.max(0, evs.length - LOG_ROWS);
  const log = evs.slice(from).map(logRow);
  const logSec = sec(`Event Log (${evs.length})`, `${evs.length ? `<div class="slog" id="sLog">${tbl(['t (s)', 'Event', 'Item', 'Product', 'Detail'], log)}</div>${from ? `<small class="h">${logNote(evs.length)}</small>` : ''}` : '<div class="empty">No events yet. Click Play or Step: transfers, photo eyes, inspections, rejects and rules are listed here.</div>'}
    <div class="acts"><button class="btn" id="sCsv"${evs.length ? '' : ' disabled'} title="Download the event log as a .csv file (one row per event)">Export CSV</button></div>`);
  built = { key: shapeOf(s, evs), n: evs.length, evs };
  return sec('Production', prod) + eyes + insp + push + rules + seq + logSec;
}
export function statsHTML() {
  return `<div class="hd pmhd"><h2>${ic('stats')} Statistics</h2><div>${headText()}</div><button class="btn" id="sClose" title="Close Statistics (Esc)">Close</button></div><div id="statsBody">${bodyHTML()}</div>`;
}
const setT = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
const setH = (el, h) => { if (el && el._h !== h) { el._h = h; el.innerHTML = h; } };
// Write the new numbers into the panel as it is (no new rows or sections), and add the new events to the log.
function patch(b, s, evs, st, atEnd) {
  const pv = prodVals(s);
  for (const c of b.querySelectorAll('[data-stat]')) if (c.dataset.stat in pv) setH(c, pv[c.dataset.stat]);
  const eyes = b.querySelectorAll('tr[data-eye]');
  s.sensors.forEach((x, k) => { const r = eyes[k]; if (!r) return; const c = r.children; if (c[1].className !== (x.on ? 'son' : '')) c[1].className = x.on ? 'son' : ''; setT(c[1], x.on ? 'ON' : 'OFF'); setT(c[2], String(x.count)); setT(c[3], x.cycle == null ? '–' : nf(x.cycle, 2) + ' s'); setT(c[4], valText(x)); });
  const cams = b.querySelectorAll('tr[data-cam]');
  camsOf(s).forEach((x, k) => { const r = cams[k]; if (!r) return; const c = r.children; [x.triggers, x.full, x.partial, x.missed, x.ok, x.ng].forEach((v, j) => setT(c[j + 1], String(v))); c[6].classList.toggle('hot', !!x.ng); });
  const push = b.querySelectorAll('tr[data-push]');
  s.pushers.forEach((p, k) => { const r = push[k]; if (r) { setT(r.children[1], String(p.fired)); setT(r.children[2], String(p.rejected)); } });
  const seqs = b.querySelectorAll('tr[data-seq]');
  (s.seq || []).forEach((q, k) => { const r = seqs[k]; if (r) seqCells(q).forEach((x, j) => setT(r.children[j + 1], x)); });
  const rules = b.querySelectorAll('tr[data-rule]');
  s.rules.forEach((x, k) => { const r = rules[k]; if (r) setT(r.children[1], String(x.fired)); });
  const lg = $('#sLog');
  if (lg) {
    setT(lg.closest('.sec').querySelector('h4'), `Event Log (${evs.length})`);
    const tb = lg.querySelector('tbody');
    if (evs.length > st.n) {
      tb.insertAdjacentHTML('beforeend', evs.slice(Math.max(st.n, evs.length - LOG_ROWS)).map(logRow).join(''));
      const extra = tb.rows.length - LOG_ROWS;
      if (extra > 0) {
        // rows trimmed from the top would move what the person is reading: keep the first row that stays where it was
        const keep = !atEnd && tb.rows[extra], y0 = keep ? keep.offsetTop : 0;
        for (let k = 0; k < extra; k++) tb.firstElementChild.remove();
        if (keep) lg.scrollTop -= y0 - keep.offsetTop;
      }
    }
    const note = lg.nextElementSibling;
    if (note && note.matches('small.h')) setT(note, logNote(evs.length));
    else if (evs.length > LOG_ROWS) lg.insertAdjacentHTML('afterend', `<small class="h">${esc(logNote(evs.length))}</small>`);
  }
  st.n = evs.length;
}
// The row at the top of a log scrolled up (the first row not above the box), as its event's index and its place in the
// box, so a log made again can show that row at the same place. null at the end of the log or with no log.
function logAnchor(lg, st, atEnd) {
  if (!lg || atEnd || !st) return null;
  const rs = lg.querySelector('tbody').rows, top = lg.scrollTop;
  let lo = 0, hi = rs.length - 1; // rows are in order: find the first with offsetTop >= scrollTop
  if (hi < 0) return null;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rs[m].offsetTop < top) lo = m + 1; else hi = m; }
  return { i: st.n - rs.length + lo, dy: rs[lo].offsetTop - top };
}
// Refresh the numbers in place (keeps the event log scrolled to its end when it was there). The panel is made again
// only when its layout changes (a photo eye, camera, pusher or rule added, removed or renamed, the first event,
// more events at once than the log shows, a Reset); otherwise only the numbers are written and new events added to
// the log, so a refresh during Play costs little and keeps hover, focus and the log's scroll position. When the
// panel is made again in the same run, a reader scrolled up keeps the row they read at the same place (or, when that
// row is no longer shown, sees the oldest row shown); a log at its end stays at its end.
export function refreshStats() {
  const b = $('#statsBody'); if (!b || S.pm !== 'stats') return;
  const lg = $('#sLog'), atEnd = !lg || lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 4;
  const s = lineStats(world), evs = world.events, st = b._st || (b._st = built);
  if (!st || st.evs !== evs || evs.length < st.n || evs.length - st.n > LOG_ROWS || st.key !== shapeOf(s, evs)) {
    const a = st && st.evs === evs && evs.length >= st.n ? logAnchor(lg, st, atEnd) : null;
    b.innerHTML = bodyHTML(s); b._st = built;
    const l2 = a && $('#sLog');
    if (l2) { const r = l2.querySelector('tbody').rows[a.i - Math.max(0, evs.length - LOG_ROWS)]; l2.scrollTop = r ? r.offsetTop - a.dy : 0; }
  } else patch(b, s, evs, st, atEnd);
  setT($('#pane .pmhd > div'), headText());
  const l2 = $('#sLog'); if (l2 && atEnd) l2.scrollTop = l2.scrollHeight;
}
export function exportCsv() {
  if (!world.events.length) { toast('No events yet: run the simulation first'); return null; }
  const text = eventsCsv(world), name = slug() + '-events.csv';
  download(name, text, 'text/csv');
  toast(`Exported ${world.events.length} event${world.events.length === 1 ? '' : 's'} to ${name}`);
  return { name, text };
}
let hooks = { repane: () => { }, ui: () => { } };
export function openStats() { S.pm = 'stats'; S.tab = 'prop'; hooks.repane(); hooks.ui(); document.body.classList.add('sideOpen'); const l = $('#sLog'); if (l) l.scrollTop = l.scrollHeight; }
export function closeStats() { if (S.pm === 'stats') S.pm = null; hooks.repane(); hooks.ui(); }
export function init(h) {
  hooks = h;
  $('#pane').addEventListener('click', e => {
    if (S.pm !== 'stats') return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'sClose') { e.stopPropagation(); closeStats(); }
    if (t.id === 'sCsv') { e.stopPropagation(); exportCsv(); }
  }, true);
}
