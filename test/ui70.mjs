// Help panel (tài liệu tra cứu cách sử dụng): the ? button on the toolbar and F1 open it on the topic of the
// environment in use (Layout, Assembly, Library, Part, a sketch), Esc closes it, the topic list, the search,
// the links between topics, the API topic written from the API's own descriptions with Copy buttons, the
// theme; and the content itself: every command it names in bold is a real command of the app, every link
// goes to a topic, and the shortcuts it lists are the ones the app handles.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';
import { TOPICS, EXAMPLE, topicFor, topicText } from '../src/help/content.js';

const P = await simPage(), { ok, sim, d, w, key, S } = P;
const help = () => d.getElementById('help'), open = () => !help().hidden;
const btn = d.getElementById('bHelp');

ok(btn && btn.closest('#tb') && btn.classList.contains('tbb') && btn.classList.contains('ic') && /F1/.test(btn.title), 'the toolbar has a Help button (icon style of the toolbar, tooltip names F1)');
ok(btn.querySelector('svg[data-ic=help]') && btn.querySelector('svg').innerHTML.length > 50 && /url\(#ig-blue\)/.test(btn.querySelector('svg').innerHTML), 'its "?" icon is drawn in the toolbar icon set (multi-tone, 24×24)');
ok(help() && help().hidden && help().getAttribute('role') === 'dialog' && help().getAttribute('aria-modal') === 'false', 'the Help panel is in the page, closed, as a non-modal dialog');

// ---- open with the button in Layout: the Layout topic
btn.click();
ok(open() && sim.help.state().topic === 'line' && d.querySelector('#helpDoc h2').textContent === 'Bố trí dây chuyền', 'the button opens Help on the Layout topic (Bố trí dây chuyền) in Layout');
ok(btn.classList.contains('on') && btn.getAttribute('aria-expanded') === 'true' && d.body.classList.contains('helpOpen'), 'the button shows it is open');
const nav = [...d.querySelectorAll('#helpNav a')];
ok(nav.length === TOPICS.length && TOPICS.every(t => nav.some(a => a.dataset.topic === t.id && a.textContent === t.title)), `the topic list lists every topic (${nav.length})`);
ok(d.querySelector('#helpNav a.on').dataset.topic === 'line' && d.querySelector('#helpNav a[aria-current=page]').dataset.topic === 'line', 'the open topic is marked in the list');
for (const id of ['start', 'line', 'library', 'assembly', 'mates', 'part', 'sketch', 'motion', 'record', 'keys', 'ui', 'api']) ok(TOPICS.some(t => t.id === id), `topic ${id} is there`);
ok(TOPICS.find(t => t.id === 'start').title === 'Bắt đầu nhanh' && TOPICS.find(t => t.id === 'line').title === 'Bố trí dây chuyền' && TOPICS.find(t => t.id === 'library').title === 'Thư viện linh kiện' && TOPICS.find(t => t.id === 'keys').title === 'Phím tắt' && TOPICS.find(t => t.id === 'record').title === 'Quay video', 'the topics have their Vietnamese titles');
btn.click(); ok(!open() && !btn.classList.contains('on'), 'the button closes it again');
ok(!d.getElementById('helpDoc').textContent && !d.getElementById('helpNav').textContent && d.getElementById('helpQ').placeholder === 'Search Help…', 'closed, it keeps no Vietnamese text in the page (its own labels are English like the rest of the interface)');

// ---- F1 and Esc
key('F1'); ok(open() && sim.help.state().topic === 'line', 'F1 opens Help on the topic of the environment (Layout)');
key('Escape'); ok(!open(), 'Esc closes it');
key('F1'); d.getElementById('helpQ').focus(); key('Escape', { target: d.getElementById('helpQ') });
ok(!open(), 'Esc closes it from the search box too');
key('F1'); const sel0 = S.sel; sim.app.select(S.doc.items[0].id); key('Escape');
ok(!open() && S.sel === S.doc.items[0].id, 'with Help open, Esc closes Help first (the selection stays)');
sim.app.select(sel0);
d.getElementById('helpClose').click(); key('F1'); d.getElementById('helpClose').click(); ok(!open(), 'the × button closes it');

// ---- the topic follows the environment
sim.app.setMode('assembly'); key('F1');
ok(sim.help.state().topic === 'assembly' && d.querySelector('#helpDoc h2').textContent === 'Assembly', 'in Assembly F1 opens the Assembly topic');
key('Escape'); sim.app.setMode('library'); key('F1');
ok(sim.help.state().topic === 'library', 'in the Library environment it opens Thư viện linh kiện');
key('Escape'); await sim.part.open(); key('F1');
ok(sim.help.state().topic === 'part', 'in Part it opens the Part topic');
key('Escape');
await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [10, 0] }], keepOpen: true });
key('F1'); ok(sim.help.state().topic === 'sketch' && /Sketch/.test(d.querySelector('#helpDoc h2').textContent), 'while a sketch is edited it opens the Sketch topic');
ok(sim.help.state().contextTopic === 'sketch', 'help.state() says which topic F1 opens now');
key('Escape'); await sim.part.exitSketch(); sim.app.setMode('line');
ok(topicFor('line') === 'line' && topicFor('assembly') === 'assembly' && topicFor('library') === 'library' && topicFor('part') === 'part' && topicFor('sketch') === 'sketch', 'each environment has its first topic');

// ---- links between topics
key('F1');
const link = d.querySelector('#helpDoc a[data-topic=mates]');
ok(link && link.textContent === 'Mates reference', 'the Layout topic links to the Mates reference');
link.click(); ok(sim.help.state().topic === 'mates' && d.querySelector('#helpDoc h2').textContent === 'Mates reference' && d.querySelector('#helpNav a.on').dataset.topic === 'mates', 'a link opens its topic, and the list follows');
d.querySelector('#helpNav a[data-topic=keys]').click(); ok(sim.help.state().topic === 'keys', 'a click in the topic list opens that topic');
const allLinks = TOPICS.flatMap(t => [...JSON.stringify(t.blocks).matchAll(/\[\[([\w-]+)/g)].map(m => m[1]));
ok(allLinks.length > 10 && allLinks.every(id => TOPICS.some(t => t.id === id)), `every link in the content goes to a topic (${allLinks.length} links)`);

// ---- search
const q = d.getElementById('helpQ');
q.value = 'Hinge'; q.dispatchEvent(new w.Event('input'));
const res = [...d.querySelectorAll('#helpDoc .hres li a')].map(a => a.dataset.topic);
ok(res[0] === 'mates', `searching Hinge lists the Mates reference first (${res.join(', ')})`);
ok(d.querySelector('#helpDoc mark') && /hinge/i.test(d.querySelector('#helpDoc mark').textContent), 'the words found are marked in the results');
ok([...d.querySelectorAll('#helpNav a')].filter(a => !a.hidden).every(a => res.includes(a.dataset.topic)), 'the topic list keeps only the topics found');
q.value = 'phím tắt'; q.dispatchEvent(new w.Event('input'));
ok(d.querySelector('#helpDoc .hres li a').dataset.topic === 'keys', 'searching "phím tắt" (Vietnamese) finds the shortcuts first');
q.value = 'Record MP4'; q.dispatchEvent(new w.Event('input'));
ok([...d.querySelectorAll('#helpDoc .hres li a')].some(a => a.dataset.topic === 'record'), 'every word must be in the topic: "Record MP4" finds Quay video');
q.value = 'xyzzy-nothing'; q.dispatchEvent(new w.Event('input'));
ok(!d.querySelector('#helpDoc .hres') && /Không/.test(d.getElementById('helpDoc').textContent) && d.querySelector('#helpNav .hnone'), 'a search with no result says so');
q.value = 'Exploded'; q.dispatchEvent(new w.Event('input'));
const first = d.querySelector('#helpDoc .hres a'); first.click(); ok(sim.help.state().topic === first.dataset.topic && d.querySelector('#helpDoc h2').textContent === TOPICS.find(t => t.id === first.dataset.topic).title && q.value === '', `a result opens its topic (${first.dataset.topic})`);
key('Escape', { target: q }); // closes
ok(!open(), 'Esc in the search box with no query closes Help');
key('F1'); q.value = 'Mate'; q.dispatchEvent(new w.Event('input')); key('Escape', { target: q });
ok(open() && q.value === '' && !d.querySelector('#helpDoc .hres'), 'Esc with a query clears the search first');
ok(sim.help.search('Pack and Go').some(r => r.id === 'library') && sim.help.search('xyzzy').length === 0, 'sim.help.search finds topics too');

// ---- the API topic, from the same descriptions as docs/API.md
sim.help.open('api');
const fns = d.querySelectorAll('#helpDoc .hfn'), all = sim.describe();
ok(fns.length === all.length && all.every(f => d.getElementById(`help-fn-${f.namespace || 'sim'}-${f.name.split('.').pop()}`)), `the API topic shows every function of sim.describe() (${fns.length})`);
ok(d.getElementById('helpDoc').textContent.includes('BAD_ARG') && d.getElementById('helpDoc').textContent.includes('WRONG_MODE'), 'it lists the error codes');
const copyBtns = d.querySelectorAll('#helpDoc [data-copy]');
ok(copyBtns.length > all.length, `the examples have Copy buttons (${copyBtns.length})`);
const exBtn = [...d.querySelectorAll('#helpDoc .hcode')].find(x => x.textContent.includes("sim.app.new({ title: 'Inspection line' })")).querySelector('[data-copy]');
exBtn.click(); await P.sleep(20);
ok(P.copied[0] === EXAMPLE && exBtn.textContent === 'Copied', 'Copy puts the worked example on the clipboard');
const addBtn = d.querySelector('#help-fn-line-add [data-copy]'); addBtn.click(); await P.sleep(20);
ok(P.copied[1] === sim.describe('sim.line.add')[0].example, 'Copy on a function puts its example on the clipboard');

// ---- theme: the panel takes its colors from the palette of the theme
const css = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
ok(/#help\{[^}]*background:var\(--bg\)[^}]*color:var\(--ink\)/.test(css) && /#helpNav a\.on\{[^}]*var\(--accbg\)/.test(css), 'the panel is drawn with the theme palette (var(--bg), var(--ink), var(--accbg))');
const th = sim.view.theme(); sim.view.setTheme(th === 'dark' ? 'light' : 'dark');
ok(d.documentElement.dataset.theme !== th && open(), 'switching the theme keeps Help open (it follows the palette)');
sim.view.setTheme(th);

// ---- the panel leaves the 3D view in sight
// (the top and bottom may come from the layout tokens: --tb-h is the toolbar's height, 38px, and --sb-h the status
// bar's; the toolbar's own height must be that token or the same 38px, so the drawer starts just under it)
{
  const m = /#help\{position:fixed;top:(38px|var\(--tb-h\));right:0;bottom:(0|var\(--sb-h\));width:min\(470px,100vw\)/.exec(css);
  const tbH = [...css.matchAll(/:root\{[^}]*--tb-h:([^;}]+)/g)].map(x => x[1].trim()), sbH = [...css.matchAll(/:root\{[^}]*--sb-h:([^;}]+)/g)].map(x => x[1].trim());
  const tbRule = [...css.matchAll(/(?:^|\})\s*#tb\{[^}]*height:([^;}]+)/gm)].map(x => x[1].trim()).at(-1); // the last #tb rule wins
  ok(!!m && tbH.length && tbH.every(v => v === '38px') && (m[2] === '0' || sbH.length) && (tbRule === '38px' || tbRule === 'var(--tb-h)'),
    `Help is a drawer on the right under the toolbar (not a modal over the 3D view) · top ${m && m[1]}, bottom ${m && m[2]}, --tb-h ${tbH.join('/')}, toolbar height ${tbRule}`);
}
ok(!d.getElementById('modal').classList.contains('open'), 'no modal dialog opens with it');
sim.help.close();

// ---- the content is accurate: every command in bold is a string of the app, the shortcuts are the app's
const page = css.replace(/<script type="text\/plain"[\s\S]*?<\/script>/g, '').replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))); // the app's own HTML and code, not the kernel
const bolds = [...new Set(TOPICS.flatMap(t => [...JSON.stringify(t.blocks).matchAll(/\*\*(.+?)\*\*/g)].map(m => m[1])))];
const plainName = b => b.replace(/ \(.*\)$/, '').replace(/…$/, '').replace(/\\"/g, '"');
const missing = bolds.filter(b => !b.split(/ \/ |, /).every(x => page.includes(plainName(x).replace(/ ?\(.*$/, '').trim())));
ok(bolds.length > 150 && !missing.length, `every command the Help names in bold is in the app (${bolds.length} names)${missing.length ? ': missing ' + missing.join(' | ') : ''}`);
const kb = fs.readFileSync('src/ui/keyboard.js', 'utf8') + fs.readFileSync('src/ui/part-ui.js', 'utf8');
const keysText = topicText(TOPICS.find(t => t.id === 'keys'));
for (const [k, code] of [['Space', "' '"], ['Home', "'Home'"], ['PageUp', "'PageUp'"], ['Ctrl+D', "'d'"], ['Ctrl+S', "'s'"], ['U', "'u'"], ['G', "'g'"], ['N', "'n'"], ['T', "'t'"], ['F1', "'F1'"]])
  ok(keysText.includes(k) && (kb.includes(`case ${code}`) || kb.includes(`=== ${code}`) || kb.includes(`(k === ${code}`)), `the shortcut ${k} is in the Help and the app handles it`);
ok(/F1/.test(keysText) && /Esc/.test(keysText) && /Ctrl\+Z/.test(keysText) && /Ctrl\+Y/.test(keysText), 'the shortcuts topic lists F1, Esc, Ctrl+Z, Ctrl+Y');
ok(TOPICS.every(t => t.summary && t.blocks.length >= 3 && topicText(t).length > 400), 'every topic has a summary and real content');
ok(sim.help.topic('mates').text.includes('Rack Pinion') && sim.help.topic('mates').text.includes('Width selections'), 'the Mates reference covers each mate (Rack Pinion, Width...)');
ok(['Coincident', 'Parallel', 'Perpendicular', 'Concentric', 'Distance', 'Angle', 'Lock', 'Tangent', 'Profile Center', 'Symmetric', 'Width', 'Linear/Linear Coupler', 'Limit Distance', 'Limit Angle', 'Hinge', 'Slot', 'Gear', 'Rack Pinion', 'Screw'].every(m => sim.help.topic('mates').text.includes(m)), 'every mate type of the app is in the Mates reference');
P.end();
