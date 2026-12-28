// Agent C, UI round 2 (swarm/ui1) — exploratory regression over B's UI work:
// - the environments: Layout → Assembly → Library → Part → Layout by the toolbar buttons and by sim.app.setMode; each
//   switch emits one 'mode' event, the body class, the environment label (#ribTabs) and the run-state chip follow,
//   Help opens on the environment's topic, no errors;
// - the theme switched (button and sim.view.setTheme) while Help is open: Help stays open on its topic, the switch
//   is kept in the browser, the button's aria state follows;
// - the library by keyboard while an agent's batch works and a run plays: held with the hold toast, Space neither
//   adds nor pauses; a batch that fails takes back what it did and the keys work again;
// - toasts during Play: shown whole while the render loop writes the panel (the toast is in the quiet set), one
//   'toast' event each, the kind of an error toast replaced by a plain one;
// - window.sim: describe(), line.add (a 'change' event), app.select ('select'), run.play / pause / reset ('run'
//   ready → running → paused → ready, the chip follows), view.setTheme (returns the theme, the page follows), run
//   events delivered once each while the run plays.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({ theme: 'light' }), { ok, sim, d, w, S, A, key } = P;
const $ = s => d.querySelector(s);
const ev = {}; for (const k of ['change', 'mode', 'select', 'run', 'toast', 'event', 'batch', 'error']) { ev[k] = []; sim.app.on(k, e => ev[k].push(e)); }
const mark = () => Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, v.length]));
const since = (m, k) => ev[k].slice(m[k]);
const HOLD = /An agent is making changes/;
const chip = () => $('#simS').dataset.state;
await P.sleep(60);

// ================= environments
{
  const vis = el => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { if (n.hidden || w.getComputedStyle(n).display === 'none') return false; } return true; };
  const shown = () => [...d.querySelectorAll('#ribTabs span')].filter(vis).map(s => s.textContent).join('|');
  const steps = [['assembly', () => $('#bAsm').click()], ['library', () => sim.app.setMode('library')], ['line', () => $('#bDsgClose').click()], ['part', () => $('#bPart').click()], ['line', () => sim.app.setMode('line')], ['library', () => $('#bComp').click()], ['line', () => sim.app.setMode('line')]];
  const res = [];
  for (const [want, go] of steps) {
    const m = mark(), from = sim.app.getMode();
    go(); await P.sleep(120);
    const me = since(m, 'mode'), mode = sim.app.getMode();
    sim.help.open(); await P.sleep(20); const topic = sim.help.state().topic; sim.help.close(); await P.sleep(10);
    res.push({ want, mode, me: me.map(e => `${e.from}>${e.to}`).join(','), body: d.body.className, tabs: shown(), chip: chip(), topic, okE: me.length === 1 && me[0].from === from && me[0].to === want });
  }
  const bad = res.filter(r => r.mode !== r.want || !r.okE || r.chip !== 'ready');
  ok(!bad.length, `7 switches of environment by button and API: the mode, one 'mode' event each (from → to), the chip ready · ${res.map(r => `${r.want}: ${r.me} [${r.chip}]`).join('; ')} · bad: ${JSON.stringify(bad)}`);
  const topics = Object.fromEntries(res.map(r => [r.want, r.topic]));
  ok(new Set(Object.values(topics)).size >= 3, `Help opens on the topic of each environment (${JSON.stringify(topics)})`);
  const lab = Object.fromEntries(res.map(r => [r.want, r.tabs]));
  ok(lab.line === '' && lab.assembly === 'Assembly' && lab.library === 'Library' && !/Assembly|Library/.test(lab.part), `the environment label follows (hidden in Layout and Part, B's U9) (${JSON.stringify(lab)})`);
  ok(!P.errs.length, `no errors in the switches ${P.errs.slice(0, 2).join(' | ')}`);
}

// ================= the theme switched with Help open
{
  key('F1'); await P.sleep(30);
  const st0 = sim.help.state(), b = $('#bTheme'), th0 = sim.view.theme();
  b.click(); await P.sleep(40);
  const th1 = sim.view.theme(), st1 = sim.help.state();
  ok(st0.open && th1 !== th0 && d.documentElement.dataset.theme === th1 && st1.open && st1.topic === st0.topic && !$('#help').hidden, `the theme button with Help open: ${th0} → ${th1}, Help still open on "${st1.topic}"`);
  ok(w.localStorage.getItem('sim3d.theme') === th1, `the switch is kept in the browser (${w.localStorage.getItem('sim3d.theme')})`);
  const r = sim.view.setTheme(th0); await P.sleep(30);
  ok(r === th0 && d.documentElement.dataset.theme === th0 && sim.help.state().open && w.localStorage.getItem('sim3d.theme') === th0, `sim.view.setTheme('${th0}') with Help open: returns ${r}, the page follows, Help stays open`);
  const lbl = b.getAttribute('aria-label') || b.title; b.click(); await P.sleep(20); const lbl2 = b.getAttribute('aria-label') || b.title; b.click(); await P.sleep(20);
  ok(!!lbl && !!lbl2, `the theme button keeps a name (${lbl} / ${lbl2})`);
  // Help's search and nav still work after the switch
  const hits = sim.help.search('băng tải'); ok(Array.isArray(hits) && hits.length > 0, `Help search after the switch (${hits.length} topics for "băng tải")`);
  key('Escape'); await P.sleep(20);
  ok(!sim.help.state().open, 'Esc closes Help');
}

// ================= the library by keyboard while a batch works (a batch refuses to start during a run: RUNNING)
const ent = sel => $(`#libList .ent${sel}`);
const keyOn = (el, k, o = {}) => { const e = new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }); el.dispatchEvent(e); return e; };
const items = () => S.doc.items.filter(i => !i.spawned).length;
{
  sim.app.new({ title: 'Batch' }); await P.sleep(30);
  const conv = sim.line.add({ preset: 'conv', params: { feed: 1 } }); await P.sleep(20);
  sim.run.play(); await P.sleep(200);
  const rx = await P.err(() => sim.app.batch(() => { }));
  ok(rx instanceof sim.SimError && rx.code === 'RUNNING' && S.play, `sim.app.batch during a run: RUNNING (${rx && rx.code}), the run goes on`);
  sim.run.reset(); await P.sleep(30);
  const m = mark(), n0 = items();
  let done; const pb = sim.app.batch(() => new Promise(r => { done = r; }));
  await P.sleep(50);
  const e0 = ent('[data-pre="eye"]'); e0.focus(); keyOn(e0, 'Enter'); await P.sleep(30);
  const sp = keyOn(e0, ' '); await P.sleep(60);
  key(' '); await P.sleep(60); const played = S.play; // Space outside the library while the batch works
  ok(sim.app.state().batch && items() === n0 && !S.play && sp.defaultPrevented && since(m, 'toast').filter(t => HOLD.test(t.text)).length >= 1, `a batch working: Enter and Space on an entry add nothing (${items()}), Space on the entry does not Play, the hold is said (${since(m, 'toast').map(t => t.text.slice(0, 30)).join(' | ')})`);
  ok(!played, `Space elsewhere while the batch works does not start a run either (play ${played})`);
  if (S.play) { sim.run.pause(); }
  done(); await P.err(() => pb); await P.sleep(30);
  sim.run.reset(); await P.sleep(20);
  ok(since(m, 'batch').map(b => b.state).join() === 'start,end' && since(m, 'batch')[1].ok === true, `the batch's 'batch' events: ${JSON.stringify(since(m, 'batch'))}`);
  // a batch that fails: what it did is taken back, the keys work after it
  const n1 = items(), m2 = mark();
  const bad = await P.err(() => sim.app.batch(async () => { sim.line.add({ preset: 'box', on: conv.id }); await P.sleep(30); keyOn(ent('[data-pre="post"]'), 'Enter'); await P.sleep(20); throw new Error('nope'); }));
  await P.sleep(30);
  ok(bad && bad.message === 'nope' && items() === n1 && since(m2, 'batch').at(-1)?.ok === false, `a failed batch: its error comes out (${bad && bad.message}), the box it added is taken back (${n1} → ${items()}), the key pressed meanwhile added nothing, 'batch' end ok false`);
  const e1 = ent('[data-pre="eye"]'); e1.focus(); keyOn(e1, 'Enter'); await P.sleep(30);
  ok(items() === n1 + 1, `after it, Enter on an entry adds again (${n1} → ${items()})`);
}

// ================= toasts during Play
{
  sim.app.new({ title: 'Toasts' }); await P.sleep(30);
  const conv = sim.line.add({ preset: 'conv', params: { feed: 1 } }); sim.line.add({ preset: 'eye', on: conv.id }); await P.sleep(20);
  $('#bStats').click(); sim.run.setRate(4); sim.run.play();
  for (let i = 0; i < 300 && !(sim.run.events().length && $('#sCsv') && !$('#sCsv').disabled); i++) await P.sleep(20);
  await P.sleep(300);
  const m = mark(), T = $('#toast');
  $('#sCsv').click(); await P.sleep(40);
  const t1 = T.textContent;
  await P.sleep(1500);
  ok(S.play && /^Exported \d+ events? to /.test(t1) && T.classList.contains('show') && T.textContent === t1 && since(m, 'toast').at(-1)?.text === t1, `Export CSV during Play: the toast "${t1}" is still shown whole 1.5 s later while the panel is written (${T.textContent === t1}), the last 'toast' event is it (${since(m, 'toast').map(t => t.text).join(' | ')})`);
  await P.sleep(1400);
  ok(!T.classList.contains('show'), 'and goes after about 2.6 s during Play too');
  key('s', { ctrlKey: true }); await P.sleep(60);
  ok(T.classList.contains('show') && /Saved|Downloaded|\.json/.test(T.textContent) && !('kind' in T.dataset) && S.play, `Ctrl+S during Play: "${T.textContent}" without a kind, the run goes on`);
  const errs = since(m, 'error').length;
  sim.run.reset(); await P.sleep(40);
  ok(errs === 0, `no 'error' events (${errs})`);
}

// ================= window.sim calls and their events
{
  const all = sim.describe();
  ok(Array.isArray(all) && all.length > 100 && ['line.add', 'run.play', 'run.pause', 'run.reset', 'view.setTheme', 'app.on'].every(n => sim.describe(n).length === 1), `describe(): ${all.length} functions, line.add / run.play / run.pause / run.reset / view.setTheme / app.on described`);
  sim.app.new({ title: 'API' }); await P.sleep(30);
  let m = mark(); const rev0 = sim.app.state().rev;
  const conv = sim.line.add({ preset: 'conv', params: { feed: 1, L: 1500 } }); await P.sleep(30);
  const eye = sim.line.add({ preset: 'eye', on: conv.id }); await P.sleep(30);
  ok(since(m, 'change').length >= 1 && sim.app.state().rev > rev0 && sim.line.list().length === 2, `line.add: 'change' events (${since(m, 'change').length}), rev ${rev0} → ${sim.app.state().rev}`);
  const s0 = S.sel; m = mark(); sim.app.select(conv.id); await P.sleep(30);
  ok(s0 !== conv.id && since(m, 'select').map(e => e.id).join() === conv.id && S.sel === conv.id, `app.select: one 'select' event with the id (${JSON.stringify(since(m, 'select'))})`);
  m = mark(); const chips = [chip()];
  sim.run.setRate(4); sim.run.play(); for (let i = 0; i < 300 && sim.run.events().length < 3; i++) await P.sleep(20); await P.sleep(100); chips.push(chip());
  sim.run.pause(); await P.sleep(60); chips.push(chip());
  const evN = since(m, 'event').length, inRun = sim.run.events().length;
  sim.run.reset(); await P.sleep(60); chips.push(chip());
  const runs = since(m, 'run').map(e => e.state).join(',');
  ok(runs === 'running,paused,ready', `run.play / pause / reset: 'run' events ${runs}`);
  ok(chips.join(',') === 'ready,run,pause,ready', `the run-state chip follows: ${chips.join(' → ')}`);
  ok(evN > 0 && evN === inRun, `the run's events are delivered once each while it plays (${evN} 'event' events, run.events() ${inRun})`);
  const r1 = sim.view.setTheme('dark'); await P.sleep(20); const t1 = d.documentElement.dataset.theme;
  const r2 = sim.view.setTheme('light'); await P.sleep(20); const t2 = d.documentElement.dataset.theme;
  ok(r1 === 'dark' && t1 === 'dark' && r2 === 'light' && t2 === 'light' && sim.view.theme() === 'light', `view.setTheme: ${r1}/${t1} then ${r2}/${t2}`);
  const x = await P.err(() => sim.view.setTheme('blue'));
  ok(x instanceof sim.SimError && x.code === 'BAD_ARG' && sim.view.theme() === 'light', `view.setTheme('blue') is a SimError BAD_ARG (${x && x.code}), the theme stays`);
  const m2 = mark(); await P.err(() => sim.line.add({ preset: 'nope' }));
  ok(since(m2, 'error').some(e => e.source === 'api' && e.fn && e.code), `a call that throws emits an 'error' event (${JSON.stringify(since(m2, 'error')[0] || null)})`);
}
P.end();
