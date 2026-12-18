// Save and Export in the Claude artifact viewer: the page saves files through the downloads capability
// (window.claude.use("downloads")), as the online copy does, and handles a cancelled or refused save.
// Here a stand-in for the viewer keeps each file the page offers.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
    w.__saves = []; w.__answer = null;
    // the viewer answers a moment after the page starts, as the real one does
    w.claude = { use: name => new Promise(r => setTimeout(() => r(name === 'downloads' ? { save: async q => { if (w.__answer) throw w.__answer; w.__saves.push(q); return { status: 'saved' }; } } : null), 50)) };
    w.URL.createObjectURL = () => { w.__links = (w.__links || 0) + 1; return 'blob:x'; };
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const wait = ms => new Promise(r => setTimeout(r, ms));
await wait(300);
const A = w.__app, S = A.S, K = A.sketch, P = A.part;
const $ = s => d.querySelector(s);
const toastT = () => $('#toast').textContent;
const until = async (fn, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await wait(20); } return false; };
const last = () => w.__saves[w.__saves.length - 1];
const txt = q => typeof q.data === 'string' ? q.data : new w.TextDecoder().decode(q.data);

// ---- Save on the layout
$('#bSave').click();
await until(() => w.__saves.length === 1);
ok(w.__saves.length === 1 && /\.json$/.test(last().filename) && JSON.parse(txt(last())).items, 'Save hands the layout file to the viewer as JSON');
ok(!w.__links, 'no plain download link is used in the viewer');
ok(/Saved/.test(toastT()) && !$('#modal').classList.contains('open'), 'the page says it saved and shows no copy-by-hand dialog');

// ---- Library export
$('#lExport').click();
await until(() => w.__saves.length === 2);
ok(last() && last().filename === 'components.json' && Array.isArray(JSON.parse(txt(last())).components || JSON.parse(txt(last()))), 'Export Library hands components.json to the viewer');

// ---- Save Part in the Part environment
$('#bPart').click();
await P.sketchSolver(); await wait(50);
P.startSketch('XY'); P.skEdit(sk => { K.addRect(sk, [0, 0], [50, 20]); }); P.exitSketch();
$('#pSave').click();
await until(() => w.__saves.length === 3);
ok(last() && /\.part\.json$/.test(last().filename) && JSON.parse(txt(last())).kind === 'part', 'Save Part hands a .part.json file to the viewer');

// ---- the viewer says no, or cannot save
w.__answer = { code: 'declined', message: 'no' };
$('#pSave').click(); await wait(50);
ok(w.__saves.length === 3 && /cancel/i.test(toastT()) && !$('#modal').classList.contains('open'), 'a declined save only says it was cancelled');
w.__answer = { code: 'host_unavailable', message: 'no' };
$('#pSave').click(); await wait(50);
ok(/browser or on a computer/.test(toastT()), 'an app that cannot save files says where to open the page instead');
w.__answer = { code: 'unavailable', message: 'no' };
$('#pSave').click(); await wait(50);
ok($('#modal').classList.contains('open') && $('#mbox textarea') && /"kind"/.test($('#mbox textarea').value), 'any other refusal shows the file text to copy by hand');

ok(!errs.length, 'no script errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit();
