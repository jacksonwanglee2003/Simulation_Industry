// Agent C, UI round 2 (swarm/ui1, verification of B's T1 fix in src/ui/stats.js): the event log keeps the reader's
// place in every way the log can pass 2000 events: by one event, by a burst of 2500 at once (from none and from a
// full log), with the reader at the top, in the middle and at the end; events that came while paused and are shown
// on Play; a Reset in between (the log starts again from the new run's first event); and a change of the panel's
// layout in the same run (a rule renamed: the panel is made again, the row read stays at the same place in the box).
// A row no longer shown after the panel is made again leaves the log at its top (the oldest row shown). Rows always
// stand for the last min(n, 2000) events in order, the note "Showing the last 2000 of N events" follows N.
// The line is one conveyor without feed, so the only events are the ones the test adds (synthetic 'remove' events
// with times 0.01 s apart) and each step is exact. jsdom has no layout: #sLog gets a stand-in box (100 px tall,
// 20 px a row, a 20 px header), as in ui150.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const world = A.world;
const $ = s => d.querySelector(s);
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await P.sleep(20); return f(); };

// ---- the stand-in layout
const RH = 20, BOX = 100, scr = new WeakMap();
const isLog = el => el && el.id === 'sLog';
const logMax = el => Math.max(0, el.scrollHeight - el.clientHeight);
Object.defineProperty(w.HTMLElement.prototype, 'scrollTop', { configurable: true,
  get() { return isLog(this) ? (scr.get(this) || 0) : 0; },
  set(v) { if (isLog(this)) scr.set(this, Math.max(0, Math.min(logMax(this), Math.round(+v || 0)))); } });
Object.defineProperty(w.HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return isLog(this) ? RH + (this.querySelector('tbody')?.rows.length || 0) * RH : 0; } });
Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return isLog(this) ? BOX : 0; } });
Object.defineProperty(w.HTMLTableRowElement.prototype, 'offsetTop', { configurable: true, get() { return this.closest('#sLog') && this.parentElement?.tagName === 'TBODY' ? RH + this.sectionRowIndex * RH : 0; } });

const rows = () => [...d.querySelectorAll('#sLog tbody tr')];
const shownN = () => { const h = $('#sLog')?.closest('.sec')?.querySelector('h4'); const m = h && /\((\d+)\)/.exec(h.textContent); return m ? +m[1] : 0; };
const note = () => $('#sLog + small.h')?.textContent || '';
const num = s => parseFloat(String(s).replace(/,/g, ''));
const tOf = r => r ? num(r.children[0].textContent) : NaN;
function rowsMatch() {
  const n = shownN(), want = world.events.slice(Math.max(0, n - 2000), n), rs = rows();
  if (rs.length !== want.length) return `rows ${rs.length} vs ${want.length} events (n ${n})`;
  for (let k = 0; k < rs.length; k++) if (Math.abs(tOf(rs[k]) - want[k].t) > 0.006 || rs[k].children[1].textContent !== want[k].kind) return `row ${k}: ${rs[k].children[0].textContent} vs ${want[k].t}`;
  return '';
}
const noteOk = () => shownN() > 2000 ? note() === `Showing the last 2000 of ${shownN()} events. Export CSV has all of them.` : note() === '';
// the row at the top of the box and its offset (the first row not above the box)
const topRow = () => { const lg = $('#sLog'), st = lg.scrollTop; return rows().find(r => r.offsetTop >= st); };

// ---- a line without events of its own
sim.app.new({ title: 'Log' }); await P.sleep(30);
const conv = sim.line.add({ preset: 'conv', params: { feed: 0 } });
const rule = sim.logic.add({ name: 'Tick', when: { type: 'timer', every: 1000, start: 1000 }, then: [{ do: 'wait', s: 1 }] });
await P.sleep(30);
let T = 1;
const push = n => { for (let k = 0; k < n; k++) { world.events.push({ t: T, kind: 'remove', from: conv.id, id: conv.id }); T = Math.round((T + 0.01) * 100) / 100; } };
const settle = async () => { const n = world.events.length; return until(() => shownN() === n && rows().length === Math.min(n, 2000)); };
const fresh = async () => { sim.run.reset(); await P.sleep(40); T = 1; sim.run.setRate(1); sim.run.play(); await P.sleep(60); };
$('#bStats').click(); await P.sleep(30);
await fresh();
await P.sleep(400);
ok(S.pm === 'stats' && S.play && world.events.length === 0 && !$('#sLog'), `the line makes no events of its own while it plays (${world.events.length}), Statistics open without a log`);

// ================= passing 2000 by one event
async function byOne(where) {
  await fresh(); push(2000); await settle();
  const lg = $('#sLog');
  const pre = rows().length === 2000 && note() === '' && rowsMatch() === '';
  if (where === 'middle') lg.scrollTop = RH * 1000 + 7; else if (where === 'top') lg.scrollTop = 0; else lg.scrollTop = 1e9;
  const read = where === 'middle' ? topRow() : null, y0 = read ? read.offsetTop - lg.scrollTop : 0, tRead = tOf(read);
  push(1); await settle(); await P.sleep(300);
  const same = $('#sLog') === lg;
  let place;
  if (where === 'middle') place = read.isConnected && read.offsetTop - lg.scrollTop === y0 && tOf(topRow()) === tRead;
  else if (where === 'top') place = lg.scrollTop === 0 && tOf(rows()[0]) === world.events[1].t;
  else place = lg.scrollTop === logMax(lg) && tOf(rows().at(-1)) === world.events.at(-1).t;
  ok(pre && same && rows().length === 2000 && noteOk() && rowsMatch() === '', `2000 → 2001 events (reader at the ${where}): the same log, trimmed in place to 2000 rows, the note "${note()}" · ${rowsMatch()}`);
  ok(place, where === 'middle' ? `2000 → 2001, reader in the middle: the row read (t ${tRead}) stays ${y0} px from the top of the box (now ${read.isConnected ? read.offsetTop - lg.scrollTop : 'removed'}, top row t ${tOf(topRow())})`
    : where === 'top' ? `2000 → 2001, reader at the top: the log stays at its top (${lg.scrollTop}), its first row the oldest shown (t ${tOf(rows()[0])})`
      : `2000 → 2001, reader at the end: the log stays at its end (${lg.scrollTop} of ${logMax(lg)})`);
}
for (const where of ['middle', 'top', 'end']) await byOne(where);

// one more event after that, in the middle again: still in place
{
  const lg = $("#sLog"); lg.scrollTop = RH * 700 + 11; const read = topRow(), y0 = read.offsetTop - lg.scrollTop;
  for (let k = 0; k < 3; k++) { push(1); await settle(); await P.sleep(270); }
  ok($('#sLog') === lg && read.isConnected && read.offsetTop - lg.scrollTop === y0 && rows().length === 2000 && noteOk() && rowsMatch() === '', `three more single events past 2000, reader in the middle: in place, the row read stays ${y0} px from the top (${read.offsetTop - lg.scrollTop}), note "${note()}"`);
}

// ================= a burst of 2500 at once
async function burst(from, where) {
  await fresh();
  if (from) { push(from); await settle(); }
  const lg = $('#sLog');
  if (lg) { if (where === 'middle') lg.scrollTop = RH * Math.floor(Math.min(from, 2000) / 2); else if (where === 'top') lg.scrollTop = 0; else lg.scrollTop = 1e9; }
  push(2500); await settle(); await P.sleep(300);
  const l2 = $('#sLog'), n = world.events.length;
  ok(rows().length === 2000 && noteOk() && rowsMatch() === '' && d.querySelectorAll('#sLog').length === 1, `${from} → ${n} events at once (reader at the ${where}): the last 2000 rows, the note "${note()}", one #sLog · ${rowsMatch()}`);
  if (!from || where === 'end') ok(l2.scrollTop === logMax(l2), `${from} → ${n} at once, ${from ? 'reader at the end' : 'no log before'}: the new log is at its end (${l2.scrollTop} of ${logMax(l2)})`);
  else ok(l2.scrollTop === 0 && tOf(rows()[0]) === world.events[n - 2000].t, `${from} → ${n} at once, reader at the ${where}: the row read is no longer shown, the log is at its top, the oldest row shown (${l2.scrollTop}, t ${tOf(rows()[0])})`);
}
await burst(0, 'end');
await burst(600, 'middle');
await burst(2000, 'middle');
await burst(2000, 'top');
await burst(2000, 'end');

// ================= Pause, Step and Play: the panel is drawn again (play() / stepOnce() repane), the place stays
const placeOf = () => { const lg = $('#sLog'), r = topRow(); return { lg, t: tOf(r), y: r ? r.offsetTop - lg.scrollTop : NaN, end: lg.scrollTop === logMax(lg) }; };
{
  await fresh(); push(1800); await settle();
  $('#sLog').scrollTop = RH * 900 + 5; const p0 = placeOf();
  sim.run.pause(); await P.sleep(300);
  const p1 = placeOf();
  ok(p1.t === p0.t && p1.y === p0.y, `Pause with the reader in the middle (1800 events): the row read (t ${p0.t}) stays ${p0.y} px from the top of the box · after Pause the top row is t ${p1.t} at ${p1.y} px, scrollTop ${p1.lg.scrollTop}${p1.lg !== p0.lg ? ', the log was made again' : ''}`);
  push(400); await P.sleep(400);
  const frozen = shownN() === 1800; // no refresh while paused
  p1.lg.scrollTop = RH * 900 + 5; const p2 = placeOf(); // read the same row again, whatever Pause did
  sim.run.play(); await settle(); await P.sleep(300);
  const p3 = placeOf();
  ok(frozen && rows().length === 2000 && noteOk() && rowsMatch() === '', `400 more events while paused (the panel waits: ${frozen}), Play: the last 2000 rows, note "${note()}" · ${rowsMatch()}`);
  ok(p3.t === p2.t && p3.y === p2.y, `… Play shows them and the reader in the middle keeps the row read (t ${p2.t}) ${p2.y} px from the top · now t ${p3.t} at ${p3.y} px${p3.lg !== p2.lg ? ' (the log was made again)' : ''}`);
  // at the end: Pause keeps it at the end
  $('#sLog').scrollTop = 1e9; sim.run.pause(); await P.sleep(300);
  const p4 = placeOf();
  ok(p4.end && p4.lg.scrollTop > 0, `Pause with the reader at the end: the log stays at its end (${p4.lg.scrollTop} of ${logMax(p4.lg)})`);
  // Step (.) while paused: the place stays
  $('#sLog').scrollTop = RH * 1234 + 3; const p5 = placeOf();
  P.key('.'); await P.sleep(300);
  const p6 = placeOf();
  ok(p6.t === p5.t && p6.y === p5.y, `Step (.) while paused, reader in the middle: the row read (t ${p5.t}) stays at ${p5.y} px · now t ${p6.t} at ${p6.y} px`);
  // Pause, more than 2000 while paused, Play: the row read is gone, the top
  sim.run.play(); await P.sleep(300); $('#sLog').scrollTop = RH * 500;
  sim.run.pause(); await P.sleep(300); push(2300); sim.run.play(); await settle(); await P.sleep(300);
  const l2 = $('#sLog'), n = world.events.length;
  ok(rows().length === 2000 && noteOk() && rowsMatch() === '' && l2.scrollTop === 0 && tOf(rows()[0]) === world.events[n - 2000].t, `Pause, 2300 events while paused, Play: the last 2000 rows, the log at its top (${l2.scrollTop}), its first row the oldest shown`);
}

// ================= Reset in between
{
  const lg = $('#sLog'); lg.scrollTop = RH * 1000;
  sim.run.reset(); await P.sleep(80);
  ok(!$('#sLog') && /No events yet/.test($('#statsBody').textContent) && !note(), 'Reset with the reader in the middle of a log past 2000: no log, "No events yet", no note');
  T = 1; sim.run.play(); await P.sleep(60); push(5); await settle(); await P.sleep(300);
  const l2 = $('#sLog');
  ok(l2 && l2 !== lg && rows().length === 5 && note() === '' && rowsMatch() === '' && l2.scrollTop === logMax(l2), `Play after Reset: a new log from the new run's first event, 5 rows, no note, at its end (${l2 && l2.scrollTop} of ${l2 && logMax(l2)})`);
  push(1995); await settle(); push(10); await settle(); await P.sleep(300);
  ok(rows().length === 2000 && noteOk() && rowsMatch() === '' && $('#sLog') === l2 && l2.scrollTop === logMax(l2), `and it passes 2000 again in place (${shownN()} events, at its end)`);
}

// ================= a change of layout in the same run (the panel is made again)
{
  const lg = $('#sLog'); lg.scrollTop = RH * 1000; const read = topRow(), y0 = read.offsetTop - lg.scrollTop, tRead = tOf(read);
  world.doc.logic.find(r => r.id === rule.id).name = 'Tick renamed'; // a stand-in for a rule renamed during the run
  push(3); await settle(); await P.sleep(300);
  const l2 = $('#sLog');
  ok(l2 !== lg && /Tick renamed/.test($('#statsBody').textContent) && rows().length === 2000 && noteOk() && rowsMatch() === '', `a rule renamed during the run: the panel is made again (a new #sLog) with the new name, the last 2000 rows · ${rowsMatch()}`);
  ok(tOf(topRow()) === tRead && topRow().offsetTop - l2.scrollTop === y0, `… and the reader in the middle sees the row read (t ${tRead}) at the same place, ${y0} px from the top (now t ${tOf(topRow())}, ${topRow().offsetTop - l2.scrollTop} px)`);
  // the same at the end of the log
  l2.scrollTop = 1e9; world.doc.logic.find(r => r.id === rule.id).name = 'Tick again';
  push(2); await settle(); await P.sleep(300);
  const l3 = $('#sLog');
  ok(l3 !== l2 && /Tick again/.test($('#statsBody').textContent) && l3.scrollTop === logMax(l3) && rowsMatch() === '', `a layout change with the reader at the end: made again, still at its end (${l3.scrollTop} of ${logMax(l3)})`);
  // with fewer than 2000 rows: the reader's row is kept too
  await fresh(); push(300); await settle();
  const l4 = $('#sLog'); l4.scrollTop = RH * 120; const r4 = topRow(), y4 = r4.offsetTop - l4.scrollTop, t4 = tOf(r4);
  world.doc.logic.find(r => r.id === rule.id).name = 'Tick 3';
  push(1); await settle(); await P.sleep(300);
  const l5 = $('#sLog');
  ok(l5 !== l4 && rows().length === 301 && note() === '' && tOf(topRow()) === t4 && topRow().offsetTop - l5.scrollTop === y4, `a layout change with 300 events, reader in the middle: the row read (t ${t4}) stays at the same place (t ${tOf(topRow())}, ${topRow().offsetTop - l5.scrollTop} px), no note`);
}
sim.run.reset(); await P.sleep(40);
P.end();
