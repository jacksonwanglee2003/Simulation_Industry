// Agent C, UI round 1 (swarm/ui1) — the Properties overview during Play and the run-state chip (B's U2, U10):
// with nothing selected the overview's product counts (data-ov cells) are written in place by refreshOverview (the
// render loop no longer makes the panel again every 120 ms): the same table, counts that follow world.spawnN and the
// products in the line; an overview table without those cells is made again at most once a second. #simS carries
// data-state ready / run / pause (Play, Pause, Step, Reset, the API, Space, Home), its text says the same, the chip's
// colours come from the status tokens, and #simS is one of the render loop's quiet nodes: changing it (or the run
// time) does not wake the 3D drawing, while a change elsewhere on the page does.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A, key } = P;
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await P.sleep(20); return f(); };
const { STATION_EXAMPLE } = await import('../src/help/content.js');
const $ = s => d.querySelector(s), pane = () => $('#pane');
const ov = () => Object.fromEntries([...d.querySelectorAll('#pane [data-ov]')].map(c => [c.dataset.ov, c.textContent]));
const prods = () => S.doc.items.filter(i => i.spawned).length;

new w.Function('sim', STATION_EXAMPLE.replace(/sim\.run\.advance\(30\);[\s\S]*$/, ''))(sim); await P.sleep(30);
sim.run.reset(); A.select(null); await P.sleep(30);

// ================= the run-state chip
const chip = () => $('#simS');
const st = () => `${chip().dataset.state}/${chip().textContent}`;
ok(st() === 'ready/Ready', `before a run #simS is ready / Ready (${st()})`);
let rebuilds = 0; new w.MutationObserver(rs => { for (const r of rs) if (r.target === pane() && r.addedNodes.length) rebuilds++; }).observe(pane(), { childList: true });
sim.run.setRate(4); sim.run.play(); await P.sleep(60);
ok(st() === 'run/Running', `Play: run / Running (${st()})`);
const cs = w.getComputedStyle(chip()), rootCs = w.getComputedStyle(d.documentElement);
const rgb = h => { h = h.trim().slice(1); return `rgb(${[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ')})`; };
ok(cs.color === rgb(rootCs.getPropertyValue('--st-ok')) && cs.backgroundColor === rgb(rootCs.getPropertyValue('--st-ok-bg')), `the running chip uses --st-ok on --st-ok-bg (${cs.color} on ${cs.backgroundColor})`);

// ================= the overview during Play: counts in place
await until(() => +(ov().fed || 0) >= 2);
const tbl = $('#pane table'), fedCell = $('#pane [data-ov="fed"]');
rebuilds = 0;
await until(() => +(ov().fed || 0) >= 5, 8000);
await P.sleep(300);
ok(tbl && $('#pane table') === tbl && $('#pane [data-ov="fed"]') === fedCell && rebuilds === 0, `Play with nothing selected: the overview is not made again (same table and cells, ${rebuilds} rebuilds)`);
{
  const o = ov(), sp = A.world.spawnN, pr = prods();
  ok(+o.fed >= 5 && Math.abs(+o.fed - sp) <= 1 && Math.abs(+o.prods - pr) <= 1, `the counts follow the run: Products fed ${o.fed} (world ${sp}), in the system ${o.prods} (${pr})`);
}
// an overview table without the count cells (stand-in: their data-ov taken off again and again) is made again at most once a second
{
  rebuilds = 0; const t0 = Date.now();
  while (Date.now() - t0 < 3200) { for (const c of d.querySelectorAll('#pane [data-ov]')) c.removeAttribute('data-ov'); await P.sleep(40); }
  ok(rebuilds >= 2 && rebuilds <= 4, `a table in the overview without count cells is made again at most once a second (${rebuilds} times in 3.2 s)`);
}
// Pause: the chip, and the counts equal the world
sim.run.pause(); await P.sleep(60);
ok(st() === 'pause/Paused', `Pause: pause / Paused (${st()})`);
{
  const o = ov();
  ok(+o.fed === A.world.spawnN && +o.prods === prods(), `paused: Products fed ${o.fed} = ${A.world.spawnN}, in the system ${o.prods} = ${prods()}`);
  const cs2 = w.getComputedStyle(chip());
  ok(cs2.color === rgb(rootCs.getPropertyValue('--st-warn')), `the paused chip uses --st-warn (${cs2.color})`);
}
// a selection: Play shows the component, the overview is left alone
A.select(S.doc.items.find(i => !i.spawned).id); await P.sleep(30);
sim.run.play(); await P.sleep(400);
ok(!d.querySelector('#pane [data-ov]') && st() === 'run/Running', 'with a component selected the Properties show it while the run plays (no overview counts)');
sim.run.pause(); A.select(null); await P.sleep(30);

// keys and Step
sim.run.reset(); await P.sleep(40);
ok(st() === 'ready/Ready' && !d.querySelector('#pane [data-ov]'), `Reset: ready / Ready, the overview without run counts (${st()})`);
key(' '); await P.sleep(60); const k1 = st();
key(' '); await P.sleep(60); const k2 = st();
key('Home'); await P.sleep(60); const k3 = st();
$('#bStep').click(); await P.sleep(60); const k4 = st();
$('#bPlay').click(); await P.sleep(60); const k5 = st();
$('#bPlay').click(); await P.sleep(30);
$('#bReset').click(); await P.sleep(40); const k6 = st();
ok([k1, k2, k3, k4, k5, k6].join() === 'run/Running,pause/Paused,ready/Ready,pause/Paused,run/Running,ready/Ready', `Space, Space, Home, Step, Play, Reset: ${[k1, k2, k3, k4, k5, k6].join(' · ')}`);

// ================= quiet nodes: #simS and #simT do not wake the drawing; another page change does
async function draws(act, ms = 1000) {
  await P.sleep(900); const r = w.__renders || 0; const t0 = Date.now(); let k = 0;
  while (Date.now() - t0 < ms) { act(k++); await P.sleep(100); }
  return (w.__renders || 0) - r;
}
{
  const n = await draws(k => { const c = chip(); c.dataset.state = k % 2 ? 'run' : 'pause'; c.textContent = k % 2 ? 'Running' : 'Paused'; });
  ok(n <= 1, `changing #simS (data-state and text) ten times draws the 3D view at most once (the 2 s heartbeat) · ${n} draws`);
  const n2 = await draws(k => { $('#simT').textContent = k + '.00 s'; });
  ok(n2 <= 1, `changing #simT draws at most once · ${n2} draws`);
  const n3 = await draws(k => { $('#prompt').textContent = 'x' + k; }, 400);
  ok(n3 >= 3, `a change to another node of the page (#prompt) does wake the drawing · ${n3} draws`);
  sim.run.reset(); await P.sleep(30);
}
P.end();
