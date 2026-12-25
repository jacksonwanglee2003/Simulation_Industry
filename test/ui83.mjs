// Agent C: the Help (tài liệu tra cứu cách sử dụng), checked as a user and against A's acceptance list.
// - ? and F1 open it on the topic of the environment (Layout, Assembly, Library, Part, a sketch), also from
//   inside a text box; F1 inside the Mate PropertyManager opens the Mates topic (A); Esc clears the search,
//   then closes; Esc with Help open does not also cancel the Mate PropertyManager behind it;
// - search: finds "Hinge", "Hole Wizard", "Record", "Pack and Go" with the user topic first (A); Vietnamese
//   typed without diacritics finds the same topics as with them (most people type "lap rap" for "lắp ráp");
//   snippets keep the text's case;
// - every link goes to a topic; the theme follows; every button label of the four environments appears in a
//   user topic (A);
// - the shortcuts it lists are real: spot checks against the key handlers (Ctrl+S, F, R, U, Delete, Part N,
//   sketch L/R/C/A/D/T/S);
// - the API topic matches describe(): every function with the same signature, no "sim..describe".
import { simPage } from './lib/sim-page.mjs';
import { TOPICS } from '../src/help/content.js';

const P = await simPage(), { ok, sim, w, d, key, S, err } = P;
const st = () => sim.help.state();

// ---- context topic per environment, with ? and F1
d.getElementById('bHelp').click(); ok(st().open && st().topic === 'line', '? in Layout: the Layout topic');
key('Escape'); ok(!st().open, 'Esc closes it');
const title = d.getElementById('title'); title.focus();
key('F1', { target: title }); ok(st().open && st().topic === 'line', 'F1 while typing in the title box opens Help too');
key('Escape', { target: d.getElementById('helpQ') }); ok(!st().open, 'Esc in the search box (empty) closes Help');
sim.app.setMode('assembly'); key('F1'); ok(st().topic === 'assembly', 'F1 in Assembly: the Assembly topic'); key('Escape');
sim.app.setMode('library'); key('F1'); ok(st().topic === 'library', 'F1 in Library: the Library topic'); key('Escape');
sim.app.setMode('line');
// F1 inside the Mate PropertyManager (A's acceptance)
sim.app.select(sim.line.list()[0].id); key('m');
ok(!!S.mate, 'M opens the Mate PropertyManager');
key('F1'); ok(st().open && st().topic === 'mates', 'F1 inside the Mate PropertyManager opens the Mates topic (A) · opened ' + st().topic);
key('Escape'); ok(!st().open && !!S.mate, 'Esc closes Help first; the Mate PropertyManager behind it stays open');
key('Escape'); ok(!S.mate, 'a second Esc cancels the Mate PropertyManager');
ok(sim.help.state().contextTopic === 'line', 'contextTopic in Layout is line');

// ---- search (A's acceptance words): the user topic first, not the API reference
const first = q => (sim.help.search(q)[0] || {}).id;
for (const [q, want] of [['Hinge', 'mates'], ['Hole Wizard', 'part'], ['Record', 'record'], ['Pack and Go', 'library']]) {
  const r = sim.help.search(q);
  ok(r.some(x => x.id === want), `search "${q}" finds the ${want} topic`);
  ok(first(q) === want, `search "${q}": the ${want} topic comes first, before the API reference · order ${r.map(x => x.id).join(',')}`);
}
// Vietnamese without diacritics
for (const [plain, marked] of [['lap rap', 'lắp ráp'], ['mo phong', 'mô phỏng'], ['phim tat', 'phím tắt'], ['bang tai', 'băng tải'], ['quay video', 'quay video']]) {
  const a = sim.help.search(marked).map(x => x.id).sort().join(), b = sim.help.search(plain).map(x => x.id).sort().join();
  ok(a && a === b, `"${plain}" (no diacritics) finds the same topics as "${marked}" · ${b || 'nothing'} vs ${a}`);
}
ok(sim.help.search('bac tu do').every(x => /bậc tự do/i.test(sim.help.topic(x.id).text)), '"bac tu do" finds only topics about bậc tự do (no "back", "tu" inside other words) · ' + sim.help.search('bac tu do').map(x => x.id).join(','));
const sn = sim.help.search('docs/API.md')[0];
ok(sn && sn.snippet.includes('docs/API.md'), 'a snippet keeps the case of the text (docs/API.md, not docs/api.md) · ' + (sn && sn.snippet));
ok(sim.help.search('').length === 0 && sim.help.search('   ').length === 0, 'an empty search finds nothing (and does not throw)');
ok(sim.help.search('zzqqxx').length === 0, 'a word that is nowhere finds nothing');
// search in the panel, then Esc clears it before closing
sim.help.open(); sim.help.search('Mate');
const q = d.getElementById('helpQ');
ok(q.value === 'Mate' && d.querySelectorAll('#helpDoc .hres li').length > 0, 'the panel shows the results');
key('Escape', { target: q }); ok(st().open && q.value === '' && d.querySelector('#helpDoc h2').id === 'helpH', 'Esc clears the search and shows the topic again');
key('Escape', { target: q }); ok(!st().open, 'a second Esc closes Help');

// ---- links, theme
const ids = TOPICS.map(t => t.id), dead = [];
for (const id of ids) { sim.help.open(id); for (const a of d.querySelectorAll('#helpDoc a[data-topic]')) if (!ids.includes(a.dataset.topic)) dead.push(`${id} → ${a.dataset.topic}`); }
ok(!dead.length, 'every link in every topic goes to a topic · ' + dead.join(', '));
sim.help.open('start'); const link = d.querySelector('#helpDoc a[data-topic]'); const to = link.dataset.topic; link.click();
ok(st().topic === to && d.querySelector('#helpNav a.on').dataset.topic === to, 'a click on a link opens that topic');
sim.view.setTheme('light');
const bgL = w.getComputedStyle(d.getElementById('help')).backgroundColor; sim.view.setTheme('dark');
const bgD = w.getComputedStyle(d.getElementById('help')).backgroundColor;
ok(bgL !== bgD, `the panel follows the theme (${bgL} / ${bgD})`);
sim.help.close();

// ---- every button label of the four environments is in a user topic (A); Shown/Hidden are states of the axes button
const guide = TOPICS.filter(t => t.id !== 'api').map(t => sim.help.topic(t.id).text).join('\n').toLowerCase();
const labels = new Map();
const collect = env => { for (const b of d.querySelectorAll('button')) { if (b.closest('#help')) continue; const sp = b.querySelector('span'); const t = (sp ? sp.textContent : b.textContent).replace(/^\+\s*/, '').trim(); if (t.length > 1 && /[A-Za-z]{2}/.test(t) && !['Shown', 'Hidden'].includes(t)) labels.set(t, (labels.get(t) || new Set()).add(env)); } };
collect('line'); await sim.assembly.open(); collect('assembly'); sim.app.setMode('library'); collect('library'); sim.app.setMode('line');
const missing = [...labels.keys()].filter(t => !guide.includes(t.toLowerCase()));
ok(labels.size > 50 && !missing.length, `every button label (${labels.size}) appears in a user topic · missing: ${missing.join(', ')}`);

// ---- the shortcuts table is true (spot checks against the handlers)
const keys = sim.help.topic('keys').text;
ok(/Ctrl\+S · Save/.test(keys), 'the keys topic lists Ctrl+S Save under General (Chung)');
// Ctrl+S in Layout saves a file
let n0 = P.saved.length; key('s', { ctrlKey: true }); await P.sleep(30);
ok(P.saved.length === n0 + 1, 'Ctrl+S in Layout saves the line');
// R turns the selected component 15° (Shift+R the other way); U detaches; F is Zoom to Fit; Delete deletes
const post = sim.line.add({ preset: 'post', pos: [3000, 3000, 0] });
key('r'); ok(Math.abs(sim.line.get(post.id).rot[2] - 15) < 1e-6, 'R turns 15° about the vertical axis');
key('R', { shiftKey: true }); ok(Math.abs(sim.line.get(post.id).rot[2]) < 1e-6, 'Shift+R turns back');
key('ArrowRight', { shiftKey: true }); ok(Math.abs(sim.line.get(post.id).pos[0] - 3001) < 1e-6, 'Shift+→ moves 1 mm');
key('PageUp'); ok(Math.abs(sim.line.get(post.id).pos[2] - 10) < 1e-6, 'PageUp raises 10 mm');
key('Delete'); ok(!S.doc.items.some(i => i.id === post.id), 'Delete deletes the selected component');
sim.app.undo();
// Part: Ctrl+S is listed as general; the Part topic says Save Part writes .part.json
await sim.part.open();
n0 = P.saved.length; key('s', { ctrlKey: true }); await P.sleep(30);
ok(P.saved.length === n0 + 1, 'Ctrl+S in Part saves the part, as the keys topic says for every environment (Chung)');
key('F1'); ok(st().topic === 'part', 'F1 in Part: the Part topic'); key('Escape');
const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }] });
key('F1'); ok(st().topic === 'sketch', 'F1 while a sketch is edited: the Sketch topic'); key('Escape');
const tools = [];
for (const [k, tool] of [['l', 'line'], ['r', 'rect'], ['c', 'circle'], ['a', 'arc'], ['d', 'dim'], ['t', 'trim'], ['s', 'select']]) { key(k); tools.push(S.pe.tool === tool ? '' : `${k}→${S.pe.tool}`); }
ok(tools.every(x => !x), 'sketch keys L R C A D T S pick Line, Corner Rectangle, Circle, 3 Point Arc, Smart Dimension, Trim, Select · ' + tools.filter(Boolean).join(' '));
await sim.part.exitSketch();
sim.app.setMode('line');

// ---- the API topic matches describe()
sim.help.open('api');
const fns = [...d.querySelectorAll('#helpDoc .hfn')];
ok(fns.length === sim.describe().length, `the API topic lists every function (${fns.length} / ${sim.describe().length})`);
const sigOf = e => `${e.name}(${e.params.filter(p => !p.name.includes('.')).map(p => p.required ? p.name : p.name + '?').join(', ')})`;
const shown = new Set(fns.map(f => f.querySelector('.hsig code').textContent));
const notShown = sim.describe().filter(e => !shown.has(sigOf(e))).map(sigOf);
ok(!notShown.length, 'each function shows the signature describe() gives · not shown: ' + notShown.join(', '));
ok(![...d.querySelectorAll('#helpDoc h3')].some(h => h.textContent.trim() === 'sim.') && !d.getElementById('helpDoc').textContent.includes('sim..'), 'no empty namespace heading "sim." and no "sim..describe" in the API topic');
const ex = d.querySelector('#helpDoc .hcode'); const btn = ex && ex.querySelector('.hcopy'); btn && btn.click(); await P.sleep(20);
ok(P.copied.length && P.copied[P.copied.length - 1] === ex.querySelector('code').textContent, 'Copy puts the example on the clipboard');
sim.help.close();
ok(d.getElementById('helpDoc').innerHTML === '' && !d.getElementById('help').textContent.includes('Bố trí'), 'closed, the panel keeps none of the guide in the page');

// ---- A: a way back after following a link
sim.help.open('start'); d.querySelector('#helpDoc a[data-topic="line"]')?.click();
const back = d.querySelector('#help [aria-label*="Back" i], #help [title*="Back" i]');
ok(!!back, 'Help has a Back button after following a link (A: back/forward)');
if (back) { back.click(); ok(st().topic === 'start', 'Back returns to the topic before'); }
sim.help.close();
P.end();
