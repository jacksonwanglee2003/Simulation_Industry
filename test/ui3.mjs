// Advanced Mates panel and English UI, driven through the DOM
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
    c.toDataURL = () => 'data:image/png;base64,' + 'A'.repeat(200);
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
await new Promise(r => setTimeout(r, 300));
const A = w.__app, S = A.S;
const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const item = id => S.doc.items.find(i => i.id === id);
const wpos = id => { const v = A.world.root.position.clone(); A.world.rt.get(id).g.getWorldPosition(v); return v; };
const VI = /[ĂăĐđƠơƯưẠ-ỹàáâãèéêìíòóôõùúýÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝ]/;
const enter = el => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

// ---- English everywhere
ok(d.documentElement.lang === 'en' && d.title === '3D Motion Simulator', 'page is English: ' + d.title);
const viText = () => { const t = [...d.body.querySelectorAll('*')].filter(e => !e.closest('script,style')).map(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ')).join(' ') + [...d.querySelectorAll('[title],[placeholder]')].map(e => (e.title || '') + ' ' + (e.placeholder || '')).join(' '); const m = t.match(new RegExp('.{0,30}' + VI.source + '.{0,30}')); return m ? m[0] : ''; };
ok(!viText(), 'no Vietnamese in the start screen ' + viText());
for (const tab of ['prop', 'tree', 'calc', 'help']) { const b = d.querySelector(`.tabs [data-tab="${tab}"]`); if (b) { b.click(); ok(!viText(), 'no Vietnamese in ' + tab + ' ' + viText()); } }
d.querySelector('.tabs [data-tab="prop"]').click();
A.select(S.doc.items[0].id); ok(!viText(), 'no Vietnamese in properties ' + viText());

// ---- set up: fixed base, product above it
d.querySelector('#bNew').click();
A.addPreset(A.PRESETS.find(p => p.id === 'base')); const base = S.doc.items.at(-1); A.setFixed(base, true);
A.select(null); A.addPreset(A.PRESETS.find(p => p.id === 'box')); const bx = S.doc.items.at(-1);
bx.pos = [150, 900, 1000]; A.world.place(bx); A.select(bx.id);
key('m'); ok(S.mate && d.querySelector('#mOK'), 'M opens the Mate PropertyManager');
ok(d.querySelector('.mtab') && /Standard Mates/.test(d.querySelector('.mtab').textContent) && /Advanced Mates/.test(d.querySelector('.mtab').textContent), 'Standard and Advanced tabs');
d.querySelector('[data-mtab="adv"]').click();
ok(S.mate.tab === 'adv' && d.querySelector('[data-mtab="adv"]').classList.contains('on'), 'Advanced tab opens');
const names = [...d.querySelectorAll('.mts button')].map(b => b.textContent.trim());
ok(['Profile Center', 'Symmetric', 'Width', 'Path Mate', 'Linear/Linear Coupler', 'Limit Distance', 'Limit Angle'].every(n => names.some(x => x.includes(n))), 'advanced types listed: ' + names.join(' | '));
const pb = d.querySelector('[data-mt="path"]'); ok(pb.disabled && /no sketch paths/.test(pb.title), 'Path Mate is greyed out and explains why');

// ---- Limit Distance through the panel
d.querySelector('[data-mt="limdist"]').click(); ok(S.mate.t === 'limdist', 'Limit Distance chosen first');
ok(/Mate Selections/.test(d.querySelector('#pane, body').textContent), 'Mate Selections box');
A.mateClick({ id: bx.id, mi: 0, k: 'axis', n: [0, 0, 1] }); ok(!S.mate.a, 'Limit Distance refuses an axis');
A.mateClick({ id: bx.id, mi: 0, k: 'plane', n: [0, 0, -1] });
A.mateClick({ id: base.id, auto: 'up', grp: 'top' });
ok(S.mate.a && S.mate.b, 'two faces selected');
const zNow = wpos(bx.id).z - base.p.H;
ok(Math.abs(zNow - 300) < 1, 'nothing jumps when the limit is added gap=' + zNow.toFixed(1));
const fmax = d.querySelector('[data-mk="dmax"]'), fmin = d.querySelector('[data-mk="dmin"]');
ok(fmax && fmin, 'Maximum and Minimum distance fields');
fmax.value = '50'; enter(fmax);
ok(Math.abs(wpos(bx.id).z - base.p.H - 50) < 0.3, 'max 50 clamps the gap z=' + (wpos(bx.id).z - base.p.H).toFixed(2));
d.querySelector('#mOK').click();
const lm = S.doc.mates.at(-1);
ok(lm && lm.t === 'limdist' && lm.v2 === 50, 'Limit Distance saved ' + JSON.stringify(lm && { t: lm.t, v: lm.v, v2: lm.v2 }));
ok(S.mate && S.mate.tab === 'adv', 'panel stays on Advanced for the next mate');
key('Escape');
d.querySelector('.tabs [data-tab="tree"]').click();
ok([...d.querySelectorAll('.tm')].some(r => /Limit Distance/.test(r.textContent)), 'tree lists Limit Distance');
d.querySelector('.tabs [data-tab="prop"]').click();

// ---- Symmetric needs a third selection
key('m'); d.querySelector('[data-mtab="adv"]').click(); d.querySelector('[data-mt="sym"]').click();
ok(d.querySelectorAll('.fsel').length === 3 && /Symmetry Plane/.test(d.body.textContent), 'Symmetric shows a Symmetry Plane selection');
key('Escape');

// ---- Width shows width and tab selections
key('m'); d.querySelector('[data-mtab="adv"]').click(); d.querySelector('[data-mt="width"]').click();
ok(d.querySelectorAll('.fsel').length === 4 && /Width selections/.test(d.body.textContent) && /Tab selections/.test(d.body.textContent), 'Width shows width and tab selections');
key('Escape');

// ---- Linear/Linear Coupler drives the product during the run
d.querySelector('#bNew').click();
A.addPreset(A.PRESETS.find(p => p.id === 'linX')); const ax = S.doc.items.at(-1); A.setFixed(ax, true);
A.select(null); A.addPreset(A.PRESETS.find(p => p.id === 'box')); const pr = S.doc.items.at(-1);
pr.pos = [0, 500, 0]; A.world.place(pr);
const car = A.world.rt.get(ax.id).own.findIndex(m => m.userData.grp === 'car');
key('m'); d.querySelector('[data-mtab="adv"]').click(); d.querySelector('[data-mt="coupler"]').click();
A.mateClick({ id: pr.id, mi: 0, k: 'plane', n: [0, 0, 1] });
A.mateClick({ id: ax.id, mi: car, k: 'plane', n: [1, 0, 0] });
const fr = d.querySelector('[data-mk="ratio"]'); ok(fr, 'Ratio field'); fr.value = '0.5'; enter(fr);
ok(/Direction/.test(d.body.textContent) && /Reverse/.test(d.body.textContent), 'coupler shows Direction Same/Reverse');
d.querySelector('#mOK').click(); key('Escape');
const cm = S.doc.mates.at(-1); ok(cm && cm.t === 'coupler' && cm.v === 0.5 && cm.ref && cm.ref.length === 12, 'coupler saved with its start frame');
const z0 = wpos(pr.id).z, x0 = A.world.rt.get(ax.id).own[car].getWorldPosition(A.world.root.position.clone()).x;
A.play(); A.advance(1); A.play();
const x1 = A.world.rt.get(ax.id).own[car].getWorldPosition(A.world.root.position.clone()).x, z1 = wpos(pr.id).z;
ok(Math.abs(x1 - x0) > 30 && Math.abs((z1 - z0) - 0.5 * (x1 - x0)) < 0.5, `product follows carriage: dx=${(x1 - x0).toFixed(1)} dz=${(z1 - z0).toFixed(1)}`);
A.resetSim();
ok(Math.abs(wpos(pr.id).z - z0) < 0.05, 'reset puts the product back');

// ---- save / reload keeps advanced mates
A.undo(); A.redo();
ok(S.doc.mates.some(m => m.t === 'coupler'), 'undo/redo keeps the coupler');
ok(!errs.length, 'no runtime errors ' + errs.join('\n'));
w.close(); process.exit(process.exitCode || 0);
