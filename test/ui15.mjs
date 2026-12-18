// SolidWorks-style layout of Sketch, Part and Assembly in the built page: the icon-only standard toolbar,
// the Features and Sketch tabs, the FeatureManager and PropertyManager tabs, the confirmation corner
// (OK and Cancel at the top right) and the hint in the status bar.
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
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const wait = ms => new Promise(r => setTimeout(r, ms));
await wait(300);
const A = w.__app, S = A.S, K = A.sketch, P = A.part;
const cv = d.querySelector('#stage canvas');
const $ = s => d.querySelector(s);
const has = c => d.body.classList.contains(c);
const cc = () => !$('#cc').hidden;

// ---- standard toolbar and status bar
ok(['#bNew', '#bOpen', '#bSave', '#bUndo', '#bRedo', '#bPng'].every(s => $('.stdb ' + s) && $(s).classList.contains('ic') && $(s).title), 'New, Open, Save, Undo, Redo and the picture button sit in the icon-only standard toolbar, each with a tooltip');
ok($('#sb #prompt'), 'the hint for the current command is in the status bar');
ok($('#rib #bAsmIns') && $('#bAsmIns').closest('.bs').querySelector('#bMate'), 'Insert Components sits beside Mate in the CommandManager');
ok($('#stage #cc') && !cc(), 'the confirmation corner is in the graphics area and hidden when no command is open');

// ---- Mate uses the confirmation corner
A.openMate();
ok(S.mate && cc() && !$('#ccOk').hidden && !$('#ccCancel').hidden, 'Mate shows OK and Cancel in the corner');
$('#ccCancel').click();
ok(!S.mate && !cc(), 'Cancel in the corner closes Mate');

// ---- Part: CommandManager tabs
$('#bPart').click();
await P.sketchSolver(); await wait(50);
ok(S.mode === 'part' && !has('sktab') && !has('pmv'), 'Part opens on the Features tab with the FeatureManager on the left');
$('#ptSketch').click();
ok(has('sktab') && S.pe.fi === -1 && !S.part.feats.length, 'the Sketch tab shows the sketch tools without starting a sketch');
$('#ptFeat').click();
ok(!has('sktab'), 'the Features tab shows the feature commands again');

// ---- a sketch tool with no sketch open asks for a plane, then starts the sketch with that tool
$('[data-sk="circle"]').click();
ok($('#modal').classList.contains('open') && d.querySelectorAll('#mbox [data-pp]').length === 3, 'Circle with no sketch open asks which plane to sketch on');
$('#mbox [data-pp="XY"]').click();
ok(P.editing() && S.pe.tool === 'circle' && $('[data-sk="circle"]').classList.contains('on'), 'picking Top Plane starts Sketch1 with the Circle tool ready');
ok(has('sketch') && has('sktab'), 'the Sketch tab shows while sketching');
ok(cc() && !$('#ccOk').hidden && $('#ccCancel').hidden && /Exit Sketch/.test($('#ccOk').title), 'the corner offers Exit Sketch while sketching');

// ---- FeatureManager or PropertyManager on the left
P.skEdit(sk => { K.addRect(sk, [0, 0], [100, 40]); });
ok($('#cnt').textContent === 'Under Defined', 'the status bar says Under Defined for a free rectangle');
ok(!has('pmv'), 'with nothing selected the FeatureManager stays on the left');
S.pe.sel = [P.editing().sk.ents[0].id]; A.setTool('select');
ok(has('pmv') && $('#pside .ph'), 'selecting sketch geometry shows its PropertyManager');
$('#mtTree').click();
ok(!has('pmv'), 'the FeatureManager tab brings the tree back');
$('#mtPm').click();
ok(has('pmv'), 'the PropertyManager tab shows it again');

// ---- OK in the corner exits the sketch; a feature uses both corner buttons
$('#ccOk').click();
ok(!P.editing() && !has('sketch') && !has('sktab') && !cc(), 'OK in the corner exits the sketch and goes back to the Features tab');
$('[data-feat="extrude"]').click();
ok(S.pe.dlg && S.pe.dlg.kind === 'extrude' && has('pmv') && cc() && !$('#ccCancel').hidden, 'Extruded Boss/Base opens its PropertyManager on the left with OK and Cancel in the corner');
$('#ccCancel').click();
ok(!S.pe.dlg && !cc() && !has('pmv'), 'Cancel in the corner closes the feature and shows the tree again');
ok(S.part.feats.length === 1, 'the part still has only Sketch1');

ok(!errs.length, 'no script errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit();
