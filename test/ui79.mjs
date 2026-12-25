// Statistics and the event log in the app: the Statistics button of the Motion Study opens the panel; after A's
// photo eye run its numbers equal sim.run.stats() (fed = products spawned, the photo eye count, throughput =
// products leaving / run minutes); the event log lists every event newest last; Export CSV saves one row per event
// with the header t,kind,item,product,...; it refreshes while playing (the render loop) and Reset clears it; plus
// the Help topic on sensors, logic, inspection, NG and statistics, and the API reference (describe, docs/API.md).
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';
import { TOPICS, topicText } from '../src/help/content.js';

const P = await simPage(), { ok, sim, d, w, err, S, A, key } = P;
const pane = () => d.getElementById('pane'), btn = d.getElementById('bStats');
const conv = S.doc.items.find(i => i.name === 'Infeed Conveyor');
sim.line.update(conv.id, { params: { v: 150, feed: 3 } });
const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [500, 0, 0] });

ok(btn && btn.closest('#mm') && btn.querySelector('svg[data-ic=stats]') && btn.querySelector('svg').innerHTML.length > 50, 'Statistics is a button of the Motion Study bar with its own icon');
btn.click();
ok(S.pm === 'stats' && btn.classList.contains('on') && /Statistics/.test(pane().querySelector('h2').textContent) && /Ready/.test(pane().textContent), 'it opens the Statistics panel (Ready before a run)');
ok(/No events yet/.test(pane().textContent) && d.getElementById('sCsv').disabled, 'no events yet: Export CSV is disabled');
key('F1'); ok(sim.help.state().topic === 'automation', 'F1 opens the Help topic on sensors, logic and statistics'); key('Escape');

sim.run.advance(30);
const s = sim.run.stats(), cell = id => pane().querySelector(`[data-stat="${id}"]`).textContent;
ok(s.fed === S.doc.items.filter(i => i.spawned).length + s.removed + s.unloaded + s.rejected && s.fed === A.world.spawnN, `products fed = products spawned (${s.fed})`);
ok(cell('fed').startsWith(String(s.fed)) && cell('time') === '30 s', `the panel shows them: fed ${cell('fed')}, run time ${cell('time')}`);
const row = pane().querySelector(`[data-eye="${eye.id}"]`);
ok(row && row.children[2].textContent === String(s.photoEyes[0].count) && s.photoEyes[0].count === sim.run.equipment().photoEyes[0].count && s.photoEyes[0].count === sim.run.events({ kind: 'sensor' }).filter(e => e.on).length, `the photo eye count (${s.photoEyes[0].count}) equals the eye's count`);
ok(/3 s/.test(row.children[3].textContent), 'cycle time at the eye: 3 s (the feed period)');
ok(Math.abs(s.throughput - (s.removed + s.unloaded) / 0.5) < 1e-6 && cell('throughput') === `${s.throughput.toLocaleString('en-US', { maximumFractionDigits: 2 })} /min`, `throughput = products leaving / run minutes (${s.throughput} /min)`);
const logRows = pane().querySelectorAll('#sLog tbody tr');
ok(logRows.length === A.world.events.length && logRows.length > 10, `the event log lists every event (${logRows.length})`);
const last = A.world.events[A.world.events.length - 1];
ok(logRows[logRows.length - 1].children[1].textContent === last.kind, 'newest last');
ok([...logRows].some(r => r.children[1].textContent === 'sensor' && r.children[2].textContent === 'Photo Eye' && /^Product/.test(r.children[3].textContent)), 'sensor rows name the photo eye and the product');

// ---- Export CSV
const n0 = P.saved.length;
d.getElementById('sCsv').click(); await P.sleep(20);
const blob = P.saved[n0];
ok(blob && /csv/.test(blob.type), 'Export CSV hands a .csv file to the browser');
const text = await blob.text(), lines = text.trim().split('\n');
ok(lines[0] === 't,kind,item,product,from,to,state,result,detail' && lines.length === A.world.events.length + 1, `the CSV: header t,kind,item,product,... and one row per event (${lines.length - 1})`);
const api = sim.run.exportCsv();
ok(api.text === text && api.rows === A.world.events.length && /-events\.csv$/.test(api.name), 'sim.run.exportCsv() gives the same text');
ok(sim.run.exportCsv({ download: true }).rows === api.rows && P.saved.length === n0 + 2, 'with { download: true } it also saves the file');

// ---- refresh while playing, Reset clears
sim.run.play(); await P.sleep(700); sim.run.pause();
ok(+cell('time').replace(/[^\d.]/g, '') > 30, `while playing the panel refreshes (run time ${cell('time')})`);
sim.run.reset();
ok(/Ready/.test(pane().textContent) && cell('fed') === '0' && /No events yet/.test(pane().textContent), 'Reset clears the numbers and the log');
d.getElementById('sClose').click(); ok(!S.pm && !btn.classList.contains('on'), 'Close closes it');
ok((await err(() => sim.run.events({ kind: 'nope' }))).code === 'BAD_ARG', 'sim.run.events with an unknown kind: BAD_ARG');

// ---- Help
const t = TOPICS.find(x => x.id === 'automation');
ok(t && t.title === 'Cảm biến, logic và kiểm tra' && t.modes.includes('logic'), 'a Help topic: Cảm biến, logic và kiểm tra');
const tx = topicText(t);
ok(['Photo Eye', 'Line Logic', '+ Add Rule', 'Camera Trigger', 'Pusher Fire', 'View Through Camera', 'Every N-th product is NG', 'Reject Pusher', 'Statistics', 'Export CSV', 'Depth of field', 'Triggered'].every(k => tx.includes(k)), 'it covers photo eyes, rules, inspection, View Through Camera, NG, the pusher, statistics and the CSV');
for (const q of ['Photo Eye', 'Line Logic', 'Reject Pusher', 'Export CSV']) ok(sim.help.search(q)[0] && sim.help.search(q).some(r => r.id === 'automation'), `searching "${q}" finds it`);
ok(sim.help.topic('line').text.includes('Photo Eye') && sim.help.topic('motion').text.includes('Line Logic'), 'Bố trí dây chuyền and Mô phỏng point to it');
sim.help.open('api');
ok(d.getElementById('help-fn-logic-add') && d.getElementById('help-fn-run-stats') && d.getElementById('help-fn-view-throughCamera') && /Vision station/.test(d.getElementById('helpDoc').textContent), 'the API topic shows sim.logic, sim.run.stats, sim.view.throughCamera and the station example');
sim.help.close();
const md = fs.readFileSync('docs/API.md', 'utf8');
ok(['#### sim.logic.add\n', '#### sim.run.stats\n', '#### sim.run.exportCsv\n', '#### sim.view.throughCamera\n', '#### sim.run.fire\n', '#### sim.run.trigger\n', '#### sim.run.inspect\n'].every(h => md.includes(h)) && /Line Logic: IF-THEN rules/.test(md), 'docs/API.md documents the new functions and the logic namespace');
ok(sim.describe().filter(e => e.namespace === 'logic').length === 7 && /* logic.enable is now logic.update({ enabled }) */ sim.describe('run').some(e => e.name === 'sim.run.exportCsv'), 'sim.describe() lists them');
P.end();
