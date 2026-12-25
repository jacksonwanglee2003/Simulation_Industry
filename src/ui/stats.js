// Statistics PropertyManager (Motion Study › Statistics): production counts of the run (fed, passed on, left the
// line, rejected), throughput, photo eye counts and cycle times, camera inspections, pushers, rules, and the event log
// with Export CSV. Numbers come from simulation/stats.js; while the simulation plays the render loop refreshes the
// panel a few times a second (refreshStats), which costs no extra drawing of the 3D view.
import { S } from '../core/state.js';
import { $, esc, nf } from '../core/util.js';
import { eventRow, eventsCsv, lineStats } from '../simulation/stats.js';
import { world } from '../viewport/scene.js';
import { download, slug, toast } from './dialogs.js';
import { ic } from './icons.js';

export const LOG_ROWS = 2000; // rows of the event log shown (Export CSV has every event)
const sec = (t, h) => `<div class="sec"><h4>${esc(t)}</h4>${h}</div>`;
const row = (a, b, id) => `<tr><td>${esc(a)}</td><td class="n"${id ? ` data-stat="${id}"` : ''}>${b}</td></tr>`;
const tbl = (head, rows) => `<table class="stbl"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const v = x => x == null ? '–' : esc(String(x));

function bodyHTML() {
  const s = lineStats(world);
  const prod = `<table><tbody>${row('Run time', nf(s.time, 2) + ' s', 'time')}${row('Products fed', `${s.fed}${s.fedNG ? ` <small>(${s.fedOK} OK, ${s.fedNG} NG)</small>` : ''}`, 'fed')}${row('In the line now', s.inLine, 'inLine')}${row('Passed to the next conveyor or table', s.transferred, 'transferred')}${row('Left the line at a belt end', s.removed, 'removed')}${row('Unloaded from a rotary table', s.unloaded, 'unloaded')}${row('Rejected by a pusher', `${s.rejected}${s.rejected ? ` <small>(${s.rejectedNG} NG)</small>` : ''}`, 'rejected')}${row('Throughput (leaving the line)', nf(s.throughput, 2) + ' /min', 'throughput')}</tbody></table>`;
  const eyes = s.sensors.length ? sec('Photo Eyes', tbl(['Photo eye', 'State', 'Count', 'Cycle time'], s.sensors.map(x => `<tr data-eye="${esc(x.id)}"><td>${esc(x.name)}</td><td class="${x.on ? 'son' : ''}">${x.on ? 'ON' : 'OFF'}</td><td class="n">${x.count}</td><td class="n">${x.cycle == null ? '–' : nf(x.cycle, 2) + ' s'}</td></tr>`)) + '<small class="h">Cycle time: the mean time between products at the photo eye.</small>') : '';
  const cams = s.cameras.filter(c => c.trigger !== 'off' || c.triggers);
  const insp = cams.length ? sec('Inspections', tbl(['Camera', 'Triggers', 'Whole', 'Partly', 'Missed', 'OK', 'NG'], cams.map(c => `<tr data-cam="${esc(c.id)}"><td>${esc(c.name)}</td><td class="n">${c.triggers}</td><td class="n">${c.full}</td><td class="n">${c.partial}</td><td class="n">${c.missed}</td><td class="n">${c.ok}</td><td class="n">${c.ng}</td></tr>`)) + '<small class="h">Whole: products whole in the field of view and in focus. Partly: partly in view or out of focus (a missed image). Missed: triggers that saw no whole product.</small>') : '';
  const push = s.pushers.length ? sec('Pushers', tbl(['Pusher', 'Fired', 'Rejected'], s.pushers.map(p => `<tr><td>${esc(p.name)}</td><td class="n">${p.fired}</td><td class="n">${p.rejected}</td></tr>`))) : '';
  const rules = s.rules.length ? sec('Rules', tbl(['Rule', 'Fired'], s.rules.map(r => `<tr title="${esc(r.text)}"${r.on ? '' : ' class="off"'}><td>${esc(r.name)}</td><td class="n">${r.fired}</td></tr>`))) : '';
  const evs = world.events, from = Math.max(0, evs.length - LOG_ROWS);
  const log = evs.slice(from).map(e => { const r = eventRow(world, e); return `<tr class="ev-${esc(r.kind)}"><td class="n">${nf(r.t, 2)}</td><td>${esc(r.kind)}</td><td>${esc(r.item)}</td><td>${esc(r.product)}</td><td>${esc([r.state, r.result, r.detail].filter(Boolean).join(' · '))}</td></tr>`; });
  const logSec = sec(`Event Log (${evs.length})`, `${evs.length ? `<div class="slog" id="sLog">${tbl(['t (s)', 'Event', 'Item', 'Product', 'Detail'], log)}</div>${from ? `<small class="h">Showing the last ${LOG_ROWS} of ${evs.length} events. Export CSV has all of them.</small>` : ''}` : '<div class="empty">No events yet. Click Play or Step: transfers, photo eyes, inspections, rejects and rules are listed here.</div>'}
    <div class="acts"><button class="btn" id="sCsv"${evs.length ? '' : ' disabled'} title="Download the event log as a .csv file (one row per event)">Export CSV</button></div>`);
  return sec('Production', prod) + eyes + insp + push + rules + logSec;
}
export function statsHTML() {
  return `<div class="hd pmhd"><h2>${ic('stats')} Statistics</h2><div>${world.t > 0 ? (S.play ? 'Running' : 'Paused') + ' at ' + nf(world.t, 2) + ' s' : 'Ready · click Play or Step to collect numbers'}. Reset clears them.</div><button class="btn" id="sClose" title="Close Statistics (Esc)">Close</button></div><div id="statsBody">${bodyHTML()}</div>`;
}
// Refresh the numbers in place (keeps the event log scrolled to its end when it was there).
export function refreshStats() {
  const b = $('#statsBody'); if (!b || S.pm !== 'stats') return;
  const lg = $('#sLog'), atEnd = !lg || lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 4;
  b.innerHTML = bodyHTML();
  const hd = $('#pane .pmhd > div'); if (hd) hd.textContent = `${world.t > 0 ? (S.play ? 'Running' : 'Paused') + ' at ' + nf(world.t, 2) + ' s' : 'Ready · click Play or Step to collect numbers'}. Reset clears them.`;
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
