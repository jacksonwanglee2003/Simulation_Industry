// Agent C round 2 — Statistics, the event log and its CSV (A's pick 5), the Line Logic PropertyManager in the UI,
// and determinism: names with commas, quotes and line breaks are quoted in the CSV and read back exactly; every
// CSV row equals its event (sim.run.events({ names })); the counts per kind in the CSV match sim.run.stats() and
// the panel; a run with more than 2000 events shows the last 2000 and says so, the CSV has them all; two runs
// after Reset, and a run after Save → Open, give the same CSV and the same events; the panel numbers vs
// sim.run.stats(); Statistics in the Assembly is refused. Line Logic PM: + Add Rule, When / Then selects, numbers
// typed with a comma, a bad number reverts, + Add Action, ↑, ×, Delete Rule, rule ↓, the enable box, the name,
// every change one Undo step, locked while running with the times each rule fired, Esc, F1, dark theme.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A, key } = P;
const near = (a, b, e) => Math.abs(a - b) <= e;
const pane = () => d.getElementById('pane');
const change = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
// a CSV reader (RFC 4180: quoted cells, doubled quotes, line breaks inside quotes)
function parseCsv(t) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c === '\r') { /* CRLF */ } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ---- a station whose names need quoting
sim.app.new({ title: 'Quotes, "and" commas' });
const conv = sim.line.add({ preset: 'conv', name: 'Belt, main', pos: [0, 0, 0], params: { L: 2000, v: 200, feed: 2, ngEvery: 3, end: 'remove' } });
const eye = sim.line.add({ preset: 'eye', name: 'Eye "A"', on: conv.id, pos: [-300, 0, 0] });
const cam = sim.line.add({ preset: 'cam', name: 'Cam\nTop', on: conv.id, pos: [-360, 0, 480], params: { trig: 'logic', fw: 250, fh: 200 } });
const pu = sim.line.add({ preset: 'pusher', name: 'Kick, left', on: conv.id, pos: [400, -150, 0] });
const r1 = sim.logic.add({ name: 'Shoot, now', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
sim.logic.add({ name: 'Reject "NG"', when: { type: 'camera', id: cam.id, result: 'NG' }, delay: 3.6, then: [{ do: 'pusher', id: pu.id }] });
sim.run.advance(40);
const ev = sim.run.events({ names: true }), csv = sim.run.exportCsv();
const rows = parseCsv(csv.text);
ok(rows[0].join(',') === 't,kind,item,product,from,to,state,result,detail', 'the CSV header');
ok(rows.length === ev.length + 1 && csv.rows === ev.length, `one row per event (${rows.length - 1} rows, ${ev.length} events)`);
ok(rows.slice(1).every(r => r.length === 9), 'every row has 9 cells');
const head = rows[0];
const same = rows.slice(1).every((r, k) => { const e = ev[k]; return +r[0] === e.t && r[1] === e.kind && head.slice(2).every((h, j) => r[j + 2] === String(e.row[h] ?? '')); });
ok(same, 'every row reads back exactly as its event (names with commas, quotes and a line break are quoted)');
ok(rows.some(r => r[2] === 'Eye "A"') && rows.some(r => r[2] === 'Cam\nTop') && rows.some(r => r[2] === 'Kick, left') && rows.some(r => r[2] === 'Shoot, now'), 'the odd names come back as they are');
ok(rows.slice(1).every((r, k) => k === 0 || +r[0] >= +rows[k][0]), 'rows are in time order');
// counts per kind: CSV = events = stats
const cnt = k => rows.slice(1).filter(r => r[1] === k).length;
const s = sim.run.stats();
ok(cnt('remove') === s.removed && cnt('reject') === s.rejected && cnt('rule') === s.rules.reduce((a, r) => a + r.fired, 0) && cnt('inspect') === s.inspectionTotals.triggers && cnt('sensor') === s.photoEyes[0].count * 2 - (s.photoEyes[0].on ? 1 : 0), `the CSV's rows per kind match sim.run.stats() (remove ${s.removed}, reject ${s.rejected}, inspect ${s.inspectionTotals.triggers}, sensor ${cnt('sensor')})`);
ok(s.fed === s.removed + s.rejected + s.inLine && s.fedNG === Math.floor(s.fed / 3), `fed ${s.fed} = left ${s.removed} + rejected ${s.rejected} + in the line ${s.inLine}`);
ok(near(s.throughput, s.removed / (40 / 60), 1e-3) && near(s.rejectRate, s.rejected / (40 / 60), 1e-3), `throughput ${s.throughput} /min and reject rate ${s.rejectRate} /min`);
ok(s.rejected >= 4 && s.rejectedNG === s.rejected, `rejected ${s.rejected}, all NG`);
// the panel
d.getElementById('bStats').click();
const cell = id => pane().querySelector(`[data-stat="${id}"]`).textContent;
ok(cell('fed') === `${s.fed} (${s.fedOK} OK, ${s.fedNG} NG)` && cell('removed') === String(s.removed) && cell('rejected') === `${s.rejected} (${s.rejectedNG} NG)` && cell('inLine') === String(s.inLine) && cell('time') === '40 s', `the panel: fed "${cell('fed')}", left ${cell('removed')}, rejected "${cell('rejected')}", run time ${cell('time')}`);
const camRow = pane().querySelector(`[data-cam="${cam.id}"]`);
ok(camRow && [...camRow.children].slice(1).map(c => +c.textContent).join() === [s.cameras[0].triggers, s.cameras[0].full, s.cameras[0].partial, s.cameras[0].missed, s.cameras[0].ok, s.cameras[0].ng].join(), 'the Inspections row equals sim.run.stats().cameras');
ok(/Kick, left/.test(pane().textContent) && /Shoot, now/.test(pane().textContent), 'Pushers and Rules sections list them by name');
const logTr = pane().querySelectorAll('#sLog tbody tr');
ok(logTr.length === ev.length, 'the event log has a row per event');
key('F1'); ok(sim.help.state().open && sim.help.state().topic === 'automation', 'F1 with Statistics open: the Help topic on sensors, logic and statistics'); key('Escape');
ok(S.pm === 'stats', 'Esc closes Help first, Statistics stays');
key('Escape');
ok(!S.pm, 'a second Esc closes Statistics');

// ---- determinism: Reset and run again; Save → Open and run again
const csv1 = csv.text, evIds1 = JSON.stringify(sim.run.events());
sim.run.reset();
sim.run.advance(40);
ok(sim.run.exportCsv().text === csv1, 'a second run after Reset gives the same CSV');
const evIds2 = JSON.stringify(sim.run.events());
const strip = j => JSON.parse(j).map(e => JSON.stringify(e, (k, v) => (k === 'id' || k === 'product') && typeof v === 'string' && v.startsWith('c') && !S.doc.items.some(i => i.id === v && !i.spawned) ? '#' : v));
ok(JSON.stringify(strip(evIds1)) === JSON.stringify(strip(evIds2)), 'the same events (apart from product ids)');
ok(evIds1 === evIds2, 'the same events, product ids too (sim.run.events() of two identical runs is identical)');
const doc = sim.app.getDocument();
sim.run.reset();
sim.app.new({ title: 'x' });
await sim.app.loadDocument(doc);
sim.run.advance(40);
ok(sim.run.exportCsv().text === csv1, 'Save → Open → the same run, the same CSV');
sim.run.reset();

// ---- more than 2000 events: the log shows the last 2000, the CSV has all
sim.line.update(cam.id, { params: { trig: 'every', period: 0.05 } });
sim.run.advance(110);
const n = sim.run.events().length;
d.getElementById('bStats').click();
ok(n > 2000 && pane().querySelectorAll('#sLog tbody tr').length === 2000 && new RegExp(`Showing the last 2000 of ${n} events`).test(pane().textContent) && new RegExp(`Event Log \\(${n}\\)`).test(pane().textContent), `${n} events: the log shows the last 2000 and says so`);
ok(parseCsv(sim.run.exportCsv().text).length === n + 1, 'the CSV has every event');
ok(pane().querySelector('#sLog tbody tr:last-child').children[0].textContent === sim.run.events().slice(-1)[0].t.toLocaleString('en-US', { maximumFractionDigits: 2 }), 'newest last');
sim.run.reset();
key('Escape');
sim.line.update(cam.id, { params: { trig: 'logic' } });

// ---- Statistics outside Layout
await sim.assembly.open();
ok((await err(() => sim.run.stats())).code === 'WRONG_MODE' && (await err(() => sim.run.exportCsv())).code === 'WRONG_MODE' && (await err(() => sim.logic.list())).code === 'WRONG_MODE', 'stats, exportCsv and logic in the Assembly: WRONG_MODE');
ok(d.getElementById('bStats').classList.contains('line-only') && d.getElementById('bLogic').classList.contains('line-only'), 'the Statistics and Line Logic buttons are Layout-only');
sim.app.setMode('line');
await sim.app.loadDocument(doc);

// ---- the Line Logic PropertyManager
d.getElementById('bLogic').click();
ok(S.pm === 'logic' && d.getElementById('bLogic').classList.contains('on') && /Line Logic/.test(pane().querySelector('h2').textContent), 'Line Logic opens');
const boxes = () => [...pane().querySelectorAll('.lrule')];
ok(boxes().length === 2 && /Shoot, now/.test(boxes()[0].querySelector('.lname').value), 'it lists the two rules');
let u0 = sim.app.state().undo;
d.getElementById('lAdd').click();
let nr = sim.logic.list()[2];
ok(boxes().length === 3 && nr.when.type === 'sensor' && nr.when.id === eye.id && nr.then[0].do === 'conveyor' && nr.then[0].id === conv.id && sim.app.state().undo === u0 + 1, `+ Add Rule: a new rule on the first photo eye, one Undo step (${nr.text})`);
const B = () => boxes()[2];
change(B().querySelector('select[data-lw="type"]'), 'timer');
nr = sim.logic.list()[2];
ok(nr.when.type === 'timer' && nr.when.every === 5 && B().querySelector('input[data-lw="every"]'), 'When → Timer: every 5 s, its fields appear');
change(B().querySelector('input[data-lw="every"]'), '2,5');
ok(sim.logic.list()[2].when.every === 2.5, 'a number typed with a decimal comma (2,5) is 2.5');
change(B().querySelector('input[data-lr="delay"]'), 'abc');
ok(sim.logic.list()[2].delay === 0 && B().querySelector('input[data-lr="delay"]').value === '0', 'a bad number is not taken (the field shows the old value)');
change(B().querySelector('input[data-lr="delay"]'), '0.75');
ok(sim.logic.list()[2].delay === 0.75, 'Delay 0.75');
B().querySelector('[data-laadd]').click();
ok(sim.logic.list()[2].then.length === 2 && sim.logic.list()[2].then[1].do === 'wait', '+ Add Action adds a Wait');
change(B().querySelector('select[data-la="do"][data-ai="1"]'), 'pusher');
ok(sim.logic.list()[2].then[1].do === 'pusher' && sim.logic.list()[2].then[1].id === pu.id, 'action 2 → Pusher Fire: the first pusher is chosen');
B().querySelector('[data-laup="1"]').click();
ok(sim.logic.list()[2].then[0].do === 'pusher' && sim.logic.list()[2].then[1].do === 'conveyor', '↑ moves it up');
change(B().querySelector('select[data-la="run"][data-ai="1"]'), '1');
ok(sim.logic.list()[2].then[1].run === true, 'Stop → Run');
B().querySelector('[data-ladel="0"]').click();
ok(sim.logic.list()[2].then.length === 1 && sim.logic.list()[2].then[0].do === 'conveyor', '× removes an action');
const nameIn = B().querySelector('input[data-lr="name"]'); change(nameIn, 'Pulse, every 2.5 s');
ok(sim.logic.list()[2].name === 'Pulse, every 2.5 s', 'the rule name');
B().querySelector('input[data-lr="on"]').checked = false; B().querySelector('input[data-lr="on"]').dispatchEvent(new w.Event('change', { bubbles: true }));
ok(sim.logic.list()[2].enabled === false && B().classList.contains('off'), 'unticking the box disables the rule (shown off)');
boxes()[0].querySelector('[data-lmove="1"]').click();
ok(sim.logic.list()[1].id === r1.id, 'rule ↓ moves the first rule down');
const uEdits = sim.app.state().undo - u0;
ok(uEdits === 12, `each of the 12 edits was one Undo step (${uEdits})`);
for (let i = 0; i < uEdits; i++) sim.app.undo();
ok(sim.logic.list().length === 2 && sim.logic.list()[0].id === r1.id && boxes().length === 2, 'undoing all of them gives the two rules back in order, and the panel follows');
for (let i = 0; i < uEdits; i++) sim.app.redo();
ok(sim.logic.list().length === 3 && sim.logic.list()[2].name === 'Pulse, every 2.5 s' && !sim.logic.list()[2].enabled, 'Redo brings every edit back');
// locked while running, with fired counts
sim.logic.update(sim.logic.list()[2].id, { enabled: true });
sim.run.advance(10);
ok(pane().querySelector('.lock') && [...pane().querySelectorAll('.lrule input, .lrule select, .lrule button, #lAdd')].every(e => e.disabled), 'while the run is paused mid-way every field and button is disabled, with the lock message');
const fired = [...pane().querySelectorAll('.lfired')].map(e => e.textContent);
ok(fired.length === 3 && fired[2] === `${sim.logic.list()[2].fired}×` && sim.logic.list()[2].fired === 4, `each rule shows how often it fired (${fired.join(' ')})`);
d.getElementById('lAdd').click();
ok(sim.logic.list().length === 3, 'a click on the disabled + Add Rule adds nothing');
sim.run.reset();
ok(!pane().querySelector('.lock') && !pane().querySelector('.lfired') && !d.getElementById('lAdd').disabled, 'Reset unlocks it');
// Delete Rule
u0 = sim.app.state().undo;
B().querySelector('[data-ldel]').click();
ok(sim.logic.list().length === 2 && sim.app.state().undo === u0 + 1, 'Delete Rule: one Undo step');
key('F1'); ok(sim.help.state().topic === 'automation', 'F1 in Line Logic opens the automation topic'); key('Escape');
// dark theme: it still renders
sim.view.setTheme('dark');
d.getElementById('bLogic').click(); d.getElementById('bLogic').click();
ok(S.pm === 'logic' && pane().querySelectorAll('.lrule').length === 2 && d.documentElement.dataset.theme === 'dark', 'dark theme: Line Logic renders');
sim.view.setTheme('light');
key('Escape');
ok(!S.pm && !d.getElementById('bLogic').classList.contains('on'), 'Esc closes Line Logic');
// Esc while typing a rule name does not close the panel
d.getElementById('bLogic').click();
const nm = pane().querySelector('input[data-lr="name"]'); nm.focus();
nm.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
ok(S.pm === 'logic', 'Esc while typing in a rule name does not close Line Logic');
d.getElementById('lClose').click();
ok(!S.pm, 'Close closes it');
P.end();
