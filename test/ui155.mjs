// Agent C, UI round 1 (swarm/ui1) — accessibility additions and regression (B's U14, U17, U18, U19, R4):
// toggles carry aria-pressed that follows them; every role=tablist holds role=tab children whose aria-selected
// follows the tab shown (side panel tabs by click); #ribTabs is not a tablist of spans; every field of the
// Properties of each kind of component has an accessible name (aria-label, a label for it, or a wrapping label);
// the icon-only top-bar buttons keep a text for screen readers; Help is lang="vi" (nav and article) and its text says
// where the REC badge and the Component Library are; tooltips read "Command (Shortcut) — description" and each
// shortcut a tooltip names does what it says (Space, ., Home, Ctrl+Z, Ctrl+Y, Ctrl+D, Del, M, F1, Ctrl+S); Record's
// tooltip follows the recording. Regression: window.sim answers (describe, line.add / list, run.advance / stats,
// errors as SimError), F1 and the Help button open Help, Esc closes it.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({ record: true }), { ok, sim, d, w, S, A, key } = P;
const $ = s => d.querySelector(s);
await P.sleep(60);

// ================= aria-pressed on the toggles
{
  const tg = [...d.querySelectorAll('[data-set]')];
  ok(tg.length >= 5 && tg.every(b => b.getAttribute('aria-pressed') === String(!!S.set[b.dataset.set])), `${tg.length} view toggles: aria-pressed equals their state (${tg.map(b => b.dataset.set + '=' + b.getAttribute('aria-pressed')).join(' ')})`);
  const g = $('[data-set="grid"]'), was = !!S.set.grid;
  g.click(); await P.sleep(20); const a1 = g.getAttribute('aria-pressed'), s1 = !!S.set.grid;
  g.click(); await P.sleep(20); const a2 = g.getAttribute('aria-pressed'), s2 = !!S.set.grid;
  ok(s1 !== was && a1 === String(s1) && s2 === was && a2 === String(s2), `clicking Grid flips aria-pressed with it (${was} → ${a1} → ${a2})`);
}
// ================= tab lists
{
  const lists = [...d.querySelectorAll('[role=tablist]')];
  const bad = lists.filter(l => { const t = [...l.querySelectorAll('[role=tab]')]; return !t.length || t.some(x => !/^(true|false)$/.test(x.getAttribute('aria-selected') || '')) || t.filter(x => x.getAttribute('aria-selected') === 'true').length !== 1; });
  ok(lists.length >= 3 && !bad.length, `${lists.length} tab lists, each with role=tab children and one aria-selected tab · bad: ${bad.map(l => l.id || l.className).join(', ')}`);
  ok(![...d.querySelectorAll('[role=tab]')].some(t => !t.closest('[role=tablist]')), 'every role=tab is inside a tablist');
  ok($('#ribTabs') && $('#ribTabs').getAttribute('role') !== 'tablist', '#ribTabs (spans that show the environment) is not a tablist');
  const tabs = [...d.querySelectorAll('.tabs [data-tab]')];
  const sel = () => tabs.map(b => b.dataset.tab + '=' + b.getAttribute('aria-selected')).join(' ');
  $('.tabs [data-tab="tree"]').click(); await P.sleep(20); const s1 = sel();
  $('.tabs [data-tab="prop"]').click(); await P.sleep(20); const s2 = sel();
  ok(s1 === 'prop=false tree=true' && s2 === 'prop=true tree=false', `the side panel tabs: aria-selected follows the click (${s1} · ${s2})`);
  ok(['ptFeat', 'ptSketch', 'mtTree', 'mtPm'].every(id => $('#' + id)?.getAttribute('role') === 'tab'), 'the Part CommandManager and manager tabs are tabs (role=tab)');
}
// ================= the Properties fields have names, for every kind of component
{
  const unnamed = [];
  const nameOf = el => (el.getAttribute('aria-label') || '').trim() || (el.id && d.querySelector(`label[for="${el.id}"]`)?.textContent.trim()) || el.closest('label')?.textContent.trim() || (el.getAttribute('aria-labelledby') && d.getElementById(el.getAttribute('aria-labelledby'))?.textContent.trim()) || '';
  const kinds = new Map(); for (const it of S.doc.items) if (!it.spawned && !kinds.has(it.type)) kinds.set(it.type, it);
  for (const [t, it] of kinds) {
    A.select(it.id); await P.sleep(20);
    for (const el of d.querySelectorAll('#pane input:not([type=hidden]), #pane select, #pane textarea')) if (!nameOf(el)) unnamed.push(`${t}: ${el.tagName.toLowerCase()}[data-k=${el.dataset.k || el.id || '?'}]`);
  }
  A.select(null);
  ok(kinds.size >= 4 && !unnamed.length, `every field of the Properties of ${kinds.size} kinds of component (${[...kinds.keys()].join(', ')}) has an accessible name · without one: ${[...new Set(unnamed)].join(', ')}`);
  A.select(S.doc.items.find(i => i.type === 'conveyor').id); await P.sleep(20);
  const f = [...d.querySelectorAll('#pane .u input[aria-label]')].find(x => x.nextElementSibling && x.nextElementSibling.textContent);
  ok(f && f.getAttribute('aria-label').includes(`(${f.nextElementSibling.textContent})`), `a number field's name has its unit (${f && f.getAttribute('aria-label')})`);
  A.select(null);
}
// ================= icon-only buttons keep a text for screen readers
{
  const ic = [...d.querySelectorAll('.tbb.ic')];
  const blank = ic.filter(b => !(b.getAttribute('aria-label') || b.textContent).trim());
  ok(ic.length >= 6 && !blank.length, `${ic.length} icon-only top-bar buttons have a name · without: ${blank.map(b => b.id).join(' ')}`);
  const css = fs.readFileSync('src/styles/pro.css', 'utf8');
  ok(/\.tbb\.ic span[^{]*\{[^}]*(clip|clip-path)[^}]*\}/.test(css) && !/\.tbb\.ic span\{display:none/.test(css), 'their labels are hidden visually, not with display:none (screen readers still read them)');
  const nameless = [...d.querySelectorAll('button')].filter(b => !(b.getAttribute('aria-label') || b.textContent || b.title).trim());
  ok(!nameless.length, `every button has a name (text, aria-label or title) · ${nameless.map(b => b.id || b.className).join(' ')}`);
}
// ================= Help: lang, text
{
  key('F1'); await P.sleep(30);
  ok(sim.help.state().open && !$('#help').hidden, 'F1 opens Help');
  ok($('#helpNav').getAttribute('lang') === 'vi' && $('#helpDoc').getAttribute('lang') === 'vi', 'Help nav and article are lang="vi"');
  key('Escape'); await P.sleep(20);
  ok(!sim.help.state().open, 'Esc closes Help');
  $('#bHelp').click(); await P.sleep(20); const o1 = sim.help.state().open; $('#bHelp').click(); await P.sleep(20);
  ok(o1 && !sim.help.state().open, 'the Help button opens and closes it');
  const { TOPICS } = await import('../src/help/content.js');
  const all = JSON.stringify(TOPICS);
  ok(/góc dưới trái vùng vẽ có nhãn REC/.test(all) && !/góc trên trái vùng vẽ có nhãn REC/.test(all), 'Help says the REC badge is at the bottom left');
  ok(/Panel \*\*Component Library\*\* bên phải/.test(all) && !/Panel bên trái liệt kê các part/.test(all), 'Help says the Assembly\'s insert list is the Component Library panel on the right');
  const css = fs.readFileSync('src/styles/pro.css', 'utf8');
  ok(/#recBadge\{[^}]*bottom:[^}]*left:|#recBadge\{[^}]*left:[^}]*bottom:/.test(css), 'and pro.css puts #recBadge at the bottom left');
}
// ================= tooltips: "Command (Shortcut) — description", and the shortcuts work
{
  const btns = [...d.querySelectorAll('#tb button[title], #rib button[title], #mm button[title], #prib button[title]')];
  const odd = btns.filter(b => !/^[A-Z0-9][^—]*?( \([^()]+\))?( — [^—]+)?$/.test(b.title) || / — [A-Z]/.test(b.title) && false);
  ok(btns.length > 40 && !odd.length, `${btns.length} tooltips of the top bar, ribbons and Motion Study bar read "Command (Shortcut) — description" · odd: ${odd.slice(0, 5).map(b => `${b.id}: ${b.title}`).join(' | ')}`);
  const sc = id => (/^[^(—]+ \(([^)]+)\)/.exec($('#' + id)?.title || '') || [])[1];
  const want = { bPlay: 'Space', bStep: '.', bReset: 'Home', bUndo: 'Ctrl+Z', bRedo: 'Ctrl+Y', bDup: 'Ctrl+D', bDel: 'Del', bMate: 'M', bHelp: 'F1', bSave: 'Ctrl+S', bFit: 'F' };
  const wrong = Object.entries(want).filter(([id, k]) => sc(id) !== k);
  ok(!wrong.length, `the tooltips name the shortcuts (${Object.entries(want).map(([id]) => id + ' ' + sc(id)).join(', ')}) · wrong: ${wrong.map(([id, k]) => `${id} ${sc(id)} (want ${k})`).join(', ')}`);
  sim.app.new({ title: 'Keys' }); await P.sleep(30);
  const n = () => S.doc.items.filter(i => !i.spawned).length;
  const conv = sim.line.add({ preset: 'conv', params: { feed: 1 } }); await P.sleep(20);
  const box = sim.line.add({ preset: 'box', on: conv.id }); await P.sleep(20);
  const res = {};
  key(' '); await P.sleep(150); res.space = S.play; key(' '); await P.sleep(20);
  key('Home'); await P.sleep(20); res.home = sim.run.time().time === 0;
  key('.'); await P.sleep(20); res.dot = Math.abs(sim.run.time().time - 0.1) < 1e-6; key('Home'); await P.sleep(20);
  const n0 = n(); A.select(box.id); key('d', { ctrlKey: true }); await P.sleep(20); res.ctrlD = n() === n0 + 1;
  key('z', { ctrlKey: true }); await P.sleep(20); res.ctrlZ = n() === n0;
  key('y', { ctrlKey: true }); await P.sleep(20); res.ctrlY = n() === n0 + 1;
  A.select(S.doc.items.filter(i => !i.spawned).at(-1).id); key('Delete'); await P.sleep(20); res.del = n() === n0;
  key('m'); await P.sleep(20); res.m = !!S.mate; key('Escape'); await P.sleep(20); res.mEsc = !S.mate;
  const s0 = P.saved.length; key('s', { ctrlKey: true }); await P.sleep(40); res.ctrlS = P.saved.length === s0 + 1;
  key('F1'); await P.sleep(20); res.f1 = sim.help.state().open; key('Escape'); await P.sleep(20);
  ok(Object.values(res).every(Boolean), `each shortcut a tooltip names works · ${Object.entries(res).map(([k, v]) => k + ' ' + v).join(', ')}`);
  // Record's tooltip follows the recording
  const rec = $('#bRec'), t0 = rec.title;
  rec.click(); await P.sleep(120); const t1 = rec.title, on = rec.classList.contains('on');
  rec.click(); await P.sleep(200); const t2 = rec.title;
  ok(/^Record — /.test(t0) && on && /^Stop — /.test(t1) && /^Record — /.test(t2), `Record's tooltip: "${t0.slice(0, 20)}…" → "${t1.slice(0, 20)}…" while it records → "${t2.slice(0, 20)}…"`);
}
// ================= regression: the public API
{
  const all = sim.describe();
  ok(Array.isArray(all) && all.length > 100 && all.every(f => f.name && f.summary), `sim.describe() lists ${all.length} functions with names and summaries`);
  ok(sim.describe('run.stats').length === 1 && sim.describe('line.add')[0].params.some(p => p.name === 'opts.preset' || p.name.startsWith('opts')), 'describe(name) gives one function with its params');
  sim.app.new({ title: 'API' }); await P.sleep(20);
  const c = sim.line.add({ preset: 'conv', params: { feed: 1, L: 1500 } }), e = sim.line.add({ preset: 'eye', on: c.id });
  ok(sim.line.list().length === 2 && sim.line.list({ type: 'sensor' })[0].id === e.id, 'line.add and line.list');
  const x = await P.err(() => sim.line.add({ preset: 'nope' }));
  ok(x instanceof sim.SimError && ['BAD_ARG', 'NOT_FOUND'].includes(x.code), `a bad call throws a SimError (${x && x.code}: ${x && x.message.slice(0, 60)})`);
  sim.run.advance(10);
  const s = sim.run.stats();
  ok(s.fed >= 5 && s.time === 10 && sim.run.events().length > 0, `run.advance(10) and run.stats (fed ${s.fed}, ${sim.run.events().length} events)`);
  const y = await P.err(() => sim.line.add({ preset: 'conv' }));
  ok(y instanceof sim.SimError && y.code === 'RUNNING' && /sim\.run\.reset\(\)/.test(y.details.fix || ''), `an edit after a run is RUNNING with the fix (${y && y.code}, ${y && y.details.fix})`);
  sim.run.reset();
  // Statistics opens from its button after these calls and shows the numbers
  sim.run.advance(5); $('#bStats').click(); await P.sleep(20);
  ok(S.pm === 'stats' && $('[data-stat="fed"]') && +$('[data-stat="fed"]').textContent.split(' ')[0] === sim.run.stats().fed, 'Statistics opens with the run\'s numbers');
  key('F1'); await P.sleep(20);
  ok(sim.help.state().open && sim.help.state().topic === 'automation', `F1 with Statistics open opens the automation topic (${sim.help.state().topic})`);
  key('Escape'); key('Escape'); await P.sleep(20);
  ok(!sim.help.state().open && !S.pm, 'Esc closes Help, a second Esc closes Statistics');
  sim.run.reset();
}
P.end();
