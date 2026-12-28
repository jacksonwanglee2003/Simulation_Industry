// Agent C, UI round 1 (swarm/ui1) — Statistics refreshed in place during Play (B's U2 and R2, src/ui/stats.js):
// while the run plays the render loop calls refreshStats; it writes the numbers into the panel as it is and adds the
// new events to the log (the table, its rows, #statsBody, #sLog and #sCsv stay the same elements); the panel is made
// again on the first event after none, on a Reset and when more than 2000 events come at once; past 2000 events the
// log shows the last 2000 with the note "Showing the last 2000 of N events"; a log scrolled to its end stays at the
// end; a reader scrolled up keeps the row they read where it was, also when rows are trimmed from the top; the rows
// made in place read exactly as the rows of a panel made from scratch; Export CSV still has every event.
// jsdom has no layout: #sLog gets a stand-in box (100 px tall, 20 px a row) so the scroll logic can be checked.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const world = A.world;
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await P.sleep(20); return f(); };
const { STATION_EXAMPLE } = await import('../src/help/content.js');
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text)));

// ---- a stand-in layout for the event log: rows 20 px, a 20 px header, a 100 px tall box
const RH = 20, BOX = 100, scr = new WeakMap();
const isLog = el => el && el.id === 'sLog';
const logMax = el => Math.max(0, el.scrollHeight - el.clientHeight);
Object.defineProperty(w.HTMLElement.prototype, 'scrollTop', { configurable: true,
  get() { return isLog(this) ? (scr.get(this) || 0) : 0; },
  set(v) { if (isLog(this)) scr.set(this, Math.max(0, Math.min(logMax(this), Math.round(+v || 0)))); } });
Object.defineProperty(w.HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return isLog(this) ? RH + (this.querySelector('tbody')?.rows.length || 0) * RH : 0; } });
Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return isLog(this) ? BOX : 0; } });
Object.defineProperty(w.HTMLTableRowElement.prototype, 'offsetTop', { configurable: true, get() { return this.closest('#sLog') && this.parentElement?.tagName === 'TBODY' ? RH + this.sectionRowIndex * RH : 0; } });

const $ = s => d.querySelector(s);
const rows = () => [...d.querySelectorAll('#sLog tbody tr')];
const shownN = () => { const h = $('#sLog')?.closest('.sec')?.querySelector('h4'); const m = h && /\((\d+)\)/.exec(h.textContent); return m ? +m[1] : 0; };
const num = s => parseFloat(String(s).replace(/,/g, ''));
// the log rows against the events they stand for: the last min(n, 2000) of the first n events (n = the count the
// panel shows); t (to 2 decimals) and kind of each row
function rowsMatch() {
  const n = shownN(), ev = world.events.slice(0, n), want = ev.slice(Math.max(0, n - 2000)), rs = rows();
  if (rs.length !== want.length) return `rows ${rs.length} vs ${want.length} events (n ${n})`;
  for (let k = 0; k < rs.length; k++) {
    const c = rs[k].children, e = want[k];
    if (Math.abs(num(c[0].textContent) - e.t) > 0.006 || c[1].textContent !== e.kind) return `row ${k}: ${c[0].textContent} ${c[1].textContent} vs ${e.t} ${e.kind}`;
  }
  return '';
}
const unique = () => ['#statsBody', '#sLog', '#sCsv'].every(s => d.querySelectorAll(s).length === 1);
// synthetic events (copies of real ones) with their own times, to pass 2000 rows quickly; the log treats them as events
let synT = 1000;
const pushSyn = n => { const src = world.events.filter(e => e.kind === 'sensor'); for (let k = 0; k < n; k++) { const e = { ...src[k % src.length], t: synT }; synT = Math.round((synT + 0.01) * 100) / 100; world.events.push(e); } };

// ---- the station of the Help example, Statistics open
new w.Function('sim', STATION_EXAMPLE.replace(/sim\.run\.advance\(30\);[\s\S]*$/, ''))(sim); await P.sleep(30);
sim.run.reset(); await P.sleep(30);
$('#bStats').click(); await P.sleep(30);
ok(S.pm === 'stats' && $('#statsBody') && !$('#sLog') && /No events yet/.test($('#statsBody').textContent) && $('#sCsv')?.disabled, 'Statistics before a run: #statsBody, no log, "No events yet", Export CSV disabled');

// ---- the first event after none: the panel is made again with the log
sim.run.setRate(4); sim.run.play();
await until(() => rows().length >= 2);
const lg1 = $('#sLog');
ok(!!lg1 && unique() && !$('#sCsv').disabled && rowsMatch() === '', `the first events of the run: the log appears, rows = events (${rows().length}) ${rowsMatch()}`);
ok(lg1 && lg1.scrollTop === logMax(lg1), `a new log is scrolled to its end (${lg1 && lg1.scrollTop} of ${lg1 && logMax(lg1)})`);

// ---- in place: the same body, log, table, rows and number cells; rows appended
const body = $('#statsBody'), tb = $('#sLog tbody'), r0 = rows()[0], fedCell = $('[data-stat="fed"]'), timeCell = $('[data-stat="time"]'), csvBtn = $('#sCsv');
const n0 = rows().length, time0 = timeCell.textContent;
let mut = 0; const mo = new w.MutationObserver(rs => { for (const r of rs) for (const x of r.removedNodes) if (x.nodeType === 1 && x.tagName === 'TR') mut++; });
mo.observe(tb, { childList: true });
await until(() => rows().length >= n0 + 6 && rows().length >= 8);
ok($('#statsBody') === body && $('#sLog') === lg1 && $('#sLog tbody') === tb && rows()[0] === r0 && $('[data-stat="fed"]') === fedCell && $('#sCsv') === csvBtn,
  'during Play the panel is not made again: the same #statsBody, #sLog, tbody, first row, number cells and Export CSV button');
ok(rows().length > n0 && mut === 0, `new events are appended as rows (${n0} → ${rows().length}), no row removed (${mut})`);
ok(timeCell.textContent !== time0 && /s$/.test(timeCell.textContent), `the Run time cell is written in place (${time0} → ${timeCell.textContent})`);
ok(rowsMatch() === '', `every row stands for its event, in order · ${rowsMatch()}`);
ok(new RegExp(`Event Log \\(${shownN()}\\)`).test(lg1.closest('.sec').querySelector('h4').textContent) && shownN() <= world.events.length && shownN() >= world.events.length - 30, `the log caption counts the events (${shownN()} of ${world.events.length})`);
ok(lg1.scrollTop === logMax(lg1) && logMax(lg1) > 0, `a log at its end stays at its end as rows come (${lg1.scrollTop} of ${logMax(lg1)})`);
ok(/^Running at /.test($('#pane .pmhd > div').textContent), `the caption says Running at … (${$('#pane .pmhd > div').textContent})`);

// ---- a reader scrolled up (no trimming yet): the place stays
lg1.scrollTop = RH * 2; const nUp = rows().length;
await until(() => rows().length >= nUp + 3);
ok(rows().length > nUp && lg1.scrollTop === RH * 2, `scrolled up, new rows below do not move the log (${lg1.scrollTop}, rows ${nUp} → ${rows().length})`);
lg1.scrollTop = 1e9; // back to the end

// ---- the numbers in place equal sim.run.stats() once paused (a refresh after Pause repaints them)
sim.run.pause(); await P.sleep(80);
{
  const s = sim.run.stats(), cell = id => $(`[data-stat="${id}"]`).textContent;
  ok(num(cell('fed')) === s.fed && num(cell('removed')) === s.removed && num(cell('inLine')) === s.inLine, `the Production numbers equal sim.run.stats() (fed ${cell('fed')}, left ${cell('removed')}, in the line ${cell('inLine')})`);
}
// ---- rows made in place = rows of a panel made from scratch
{
  const n = rows().length, patched = rows().map(r => r.className + '|' + r.innerHTML);
  $('#sClose').click(); await P.sleep(20); $('#bStats').click(); await P.sleep(30);
  const fresh = rows().slice(0, n).map(r => r.className + '|' + r.innerHTML);
  const k = patched.findIndex((x, i) => x !== fresh[i]);
  ok(n > 5 && k < 0, `the rows added in place read exactly as the rows of the panel made again (${n} rows) · first difference ${k}: ${patched[k]} | ${fresh[k]}`);
  ok(unique() && $('#statsBody') !== body, 'Close and reopen makes the panel again, with #statsBody, #sLog and #sCsv once each');
}

// ---- Export CSV (button) still has every event
{
  const t0 = toasts.length, s0 = P.saved.length;
  $('#sCsv').click(); await P.sleep(30);
  const blob = P.saved[s0], txt = blob && blob.text ? await blob.text() : '';
  const lines = txt.split('\n').filter(Boolean).length;
  ok(blob && lines === world.events.length + 1 && toasts.slice(t0).some(t => new RegExp(`Exported ${world.events.length} events? to .*-events\\.csv`).test(t)), `Export CSV: a file with a row per event (${lines - 1} rows, ${world.events.length} events) and its toast`);
}

// ---- Reset: the panel is made again (no events); Play again: the first event brings the log back
sim.run.reset(); await P.sleep(60);
ok(S.pm === 'stats' && $('#statsBody') && !$('#sLog') && /No events yet/.test($('#statsBody').textContent) && $('#sCsv').disabled, 'Reset: the panel shows no events, Export CSV disabled');
sim.run.play(); await until(() => rows().length >= 2);
const lg2 = $('#sLog');
ok(lg2 && lg2 !== lg1 && rowsMatch() === '' && rows()[0].children[1].textContent === world.events[0].kind, `after Reset the first event of the new run makes the log again, from that run's first event · ${rowsMatch()}`);

// ---- past 2000 events: only the last 2000, with the note; rows trimmed in place
sim.run.pause(); await P.sleep(30);
pushSyn(1990 - world.events.length); // just under 2000, made while paused
sim.run.play(); await until(() => shownN() >= 1990, 4000);
ok(rows().length === shownN() && !$('#sLog + small.h') && rowsMatch() === '', `${shownN()} events: every one has a row, no note · ${rowsMatch()}`);
// a reader in the middle of the log when it passes 2000 events (the panel is made again then)
const lgA = $('#sLog'); lgA.scrollTop = RH * 1000; const markT = rows()[1000].children[0].textContent;
pushSyn(40); await until(() => shownN() > 2000, 4000);
const note = () => $('#sLog + small.h')?.textContent || '';
ok(rows().length === 2000 && note() === `Showing the last 2000 of ${shownN()} events. Export CSV has all of them.` && rowsMatch() === '', `past 2000 events: the last 2000 rows and the note "${note()}" · ${rowsMatch()}`);
{
  const lg = $('#sLog'), at = rows().findIndex(r => r.children[0].textContent === markT);
  ok(at >= 0 && lg.scrollTop === RH + at * RH - RH, `R2: a reader scrolled to the middle keeps the row they read at the top of the log when the log first passes 2000 events and is made again · row ${markT} now at ${lg.scrollTop} px, it is at ${RH + at * RH - RH} px`);
}
// now in place with trimming
const lgB = $('#sLog'), tbB = $('#sLog tbody');
lgB.scrollTop = 1e9;
pushSyn(30); const nB = world.events.length; await until(() => shownN() >= nB, 4000);
ok($('#sLog') === lgB && $('#sLog tbody') === tbB && rows().length === 2000 && rowsMatch() === '' && note() === `Showing the last 2000 of ${shownN()} events. Export CSV has all of them.`,
  `more events past 2000: rows trimmed from the top in place (same log), still 2000, the note counts ${shownN()} · ${rowsMatch()}`);
ok(lgB.scrollTop === logMax(lgB), `at the end, the log stays at its end while rows are trimmed (${lgB.scrollTop} of ${logMax(lgB)})`);
// R2: scrolled up while rows are trimmed from the top: the row read stays where it was
{
  lgB.scrollTop = RH * 1200; const mark = rows()[1199]; mark.dataset.mark = '1'; const y0 = mark.offsetTop - lgB.scrollTop;
  pushSyn(50); const n = world.events.length; await until(() => shownN() >= n, 4000);
  const m = $('#sLog tr[data-mark]');
  ok($('#sLog') === lgB && m === mark && m.offsetTop - lgB.scrollTop === y0 && rows().length === 2000, `R2: scrolled up while 50+ rows are trimmed from the top, the row read stays at the same place in the box (${y0} px from the top → ${m ? m.offsetTop - lgB.scrollTop : 'gone'})`);
}
// more than 2000 events at once: the panel is made again with the last 2000
{
  lgB.scrollTop = 1e9;
  pushSyn(2100); const n = world.events.length; await until(() => shownN() >= n, 4000);
  const lg = $('#sLog');
  ok(rows().length === 2000 && rowsMatch() === '' && note().includes(`of ${shownN()} events`) && unique(), `${n - 2100} → ${shownN()} events at once: the last 2000 rows, the note, ids once each · ${rowsMatch()}`);
  ok(lg.scrollTop === logMax(lg) && logMax(lg) > 0, `a log at its end is at its end again after it is made again (${lg.scrollTop} of ${logMax(lg)})`);
}
sim.run.pause(); await P.sleep(40);
{
  const s0 = P.saved.length; $('#sCsv').click(); await P.sleep(30);
  const blob = P.saved[s0], txt = blob && blob.text ? await blob.text() : '';
  ok(txt.split('\n').filter(Boolean).length === world.events.length + 1, `Export CSV past 2000 events has all ${world.events.length} of them`);
}
sim.run.reset(); await P.sleep(30);
P.end();
