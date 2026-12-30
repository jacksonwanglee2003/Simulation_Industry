// Icons (round r7, agent B1): one family for the toolbar (24 grid), the Component Library, the drag ghost and the
// Layout tree (32-grid equipment icons).
// - every <svg data-ic> name in index.html and every literal ic('name') in src/ui has a drawing in ICONS, and the
//   page draws them; every gradient an icon uses is defined in DEFS;
// - EQ has an icon for every equipment type and for every camera / light kind and mechanical type the spec names;
//   eqIcon() returns a 32 × 32 svg for each key and the 'part' icon for unknown keys; eqKey() picks the key from a
//   type and its kind (camera kind area/smart/line, lens tele, light kinds, air cylinder style, servo gearbox) or
//   from a preset's own icon;
// - library rows show the preset's equipment icon (class eq), the drag ghost too; Layout tree rows start with the
//   item's 16 px glyph (span.tic) and their text stays the same;
// - the CSS gives the icons the theme's ink (currentColor) and sizes them.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';
import { DEFS, EQ, ICONS, eqIcon, eqKey, ic } from '../src/ui/icons.js';
import { MATE } from '../src/mates/types.js';

const P = await simPage(), { ok, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];

// ---- toolbar names
const html = fs.readFileSync('src/index.html', 'utf8');
const used = [...new Set([...html.matchAll(/data-ic="([A-Za-z0-9_]+)"/g)].map(m => m[1]))];
const missing = used.filter(n => !ICONS[n]);
ok(used.length > 60 && !missing.length, `every data-ic name in index.html (${used.length}) has a drawing in ICONS${missing.length ? ': missing ' + missing : ''}`);
const lit = new Set();
for (const f of fs.readdirSync('src/ui')) for (const m of fs.readFileSync('src/ui/' + f, 'utf8').matchAll(/\bic\('([A-Za-z0-9_]+)'\)/g)) lit.add(m[1]);
for (const m of fs.readFileSync('src/ui/part-ui.js', 'utf8').matchAll(/IC = Object\.fromEntries\(\[([^\]]+)\]/g)) for (const n of m[1].matchAll(/'([A-Za-z0-9_]+)'/g)) lit.add(n[1]);
const miss2 = [...lit].filter(n => !ICONS[n]);
ok(lit.size > 10 && !miss2.length, `every icon name src/ui asks for by ic('…') (${lit.size}) is drawn${miss2.length ? ': missing ' + miss2 : ''}`);
const mm = Object.keys(MATE).filter(t => !ICONS['m_' + t]);
ok(!mm.length, `every mate type has its m_ icon${mm.length ? ': missing ' + mm : ''}`);
const keep = ['new', 'open', 'save', 'undo', 'redo', 'delete', 'cancel', 'props', 'pm', 'iso', 'part', 'thru', 'eye2', 'cpattern', 'lpattern', 'positions', 'copy', 'assembly', 'mate', 'explode', 'insert', 'help', 'logic', 'stats', 'rec', 'recStop', 'pen', 'bin', 'eye', 'eyeOff'];
ok(keep.every(n => ICONS[n] && ICONS[n].length > 50), 'the existing icon names are kept');
ok(ICONS.delete !== ICONS.cancel && ICONS.props !== ICONS.pm && ICONS.iso !== ICONS.part && ICONS.copy !== ICONS.assembly && ICONS.copy !== ICONS.positions && ICONS.reverse !== ICONS.m_coupler, 'no two commands share a drawing any more (delete/cancel, props/pm, iso/part, copy/assembly/positions, reverse/m_coupler)');
const drawn = $$('svg[data-ic]'), empty = drawn.filter(s => s.innerHTML.length < 40).map(s => s.dataset.ic);
ok(drawn.length > 60 && !empty.length, `the page draws every toolbar icon (${drawn.length})${empty.length ? ': empty ' + empty : ''}`);
ok(/url\(#ig-blue\)/.test(ICONS.help) && /currentColor/.test(ICONS.stats) && /currentColor/.test(ICONS.fit) && /currentColor/.test(ICONS.tree) && /currentColor/.test(ICONS.measure), 'lines that are not part of a solid use currentColor (stats axes, fit handle, tree connectors, measure)');
ok(!/#1a5fd0/i.test(Object.values(ICONS).join('')) && /#2f80ed/.test(ICONS.line), 'sketch blue is #2f80ed (reads on the dark theme)');
const ids = new Set([...DEFS.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const refs = new Set([...(Object.values(ICONS).join('') + Object.values(EQ).join('')).matchAll(/url\(#([^)]+)\)/g)].map(m => m[1]));
const undef = [...refs].filter(r => !ids.has(r));
ok(refs.size > 30 && !undef.length, `every gradient the icons use is defined in DEFS (${refs.size})${undef.length ? ': missing ' + undef : ''}`);
ok($('#icdefs') && $('#icdefs').querySelectorAll('linearGradient,radialGradient').length === ids.size, 'the page holds the shared gradients once');

// ---- equipment icons
const J2 = x => JSON.stringify(x);
const SPEC = ['conveyor', 'rotary', 'linear', 'base', 'post', 'arm', 'product', 'part', 'custom', 'sensor', 'pusher',
  'camArea', 'camSmart', 'camLine', 'camTele', 'ring', 'lowangle', 'dome', 'flatdome', 'coaxial', 'backlight', 'bar', 'spot', 'linelight',
  'profile', 'angle', 'guide', 'screw', 'servo', 'servoGb', 'cylCompact', 'cylIso', 'gripper', 'cup', 'bearing', 'coupling', 'belt',
  'foot', 'caster', 'fence', 'chain', 'camera', 'light', 'cad', 'aircyl',
  'sThru', 'sDiffuse', 'sFiber', 'sFork', 'sColor', 'sInd', 'sCap', 'sUltra', 'sLaser', 'sCurtain', 'sEncoder', 'sReed', 'sLimit',
  // round 9 (spec 4.9): motors, gearboxes, PLC, IPC
  'motorAc', 'motorStep', 'gbPl', 'gbWorm', 'gbHel', 'gbBev', 'plc', 'plcMod', 'ipcBox', 'ipcPanel', 'ipcRack', 'ipcDin'];
const noEq = SPEC.filter(k => !EQ[k]);
ok(!noEq.length, `EQ has every key of the spec (${SPEC.length})${noEq.length ? ': missing ' + noEq : ''}`);
const types = Object.keys(A.PRESETS.reduce((o, p) => (o[p.type] = 1, o), {}));
ok(types.every(t => EQ[t] || eqKey({ type: t }) !== 'part' || t === 'part'), 'every type a preset uses has its own equipment icon');
const badEq = Object.keys(EQ).filter(k => { const s = eqIcon(k); return !/^<svg class="eq" viewBox="0 0 32 32"/.test(s) || s.length < 200 || !s.includes(EQ[k]); });
ok(!badEq.length, `eqIcon returns a 32 × 32 svg (class eq) with the drawing for every key in EQ (${Object.keys(EQ).length})${badEq.length ? ': ' + badEq : ''}`);
ok(eqIcon('noSuchThing') === eqIcon('part') && eqIcon(undefined) === eqIcon('part') && eqKey({ type: 'what' }) === 'part' && eqKey(null) === 'part', 'an unknown key or type falls back to the part icon');
ok(eqIcon('ring', 'eq big').startsWith('<svg class="eq big"'), 'eqIcon takes a class');
const k = (type, p) => eqKey({ type, p, pos: [0, 0, 0] });
ok(k('camera', {}) === 'camArea' && k('camera', { kind: 'area' }) === 'camArea' && k('camera', { kind: 'smart' }) === 'camSmart' && k('camera', { kind: 'line' }) === 'camLine' && k('camera', { kind: 'area', lens: 'tele' }) === 'camTele', 'eqKey: camera kinds area / smart / line and the telecentric lens');
const LK = { ring: 'ring', lowangle: 'lowangle', dome: 'dome', flatdome: 'flatdome', coaxial: 'coaxial', back: 'backlight', bar: 'bar', spot: 'spot', line: 'linelight' };
ok(Object.entries(LK).every(([kind, key]) => k('light', { kind }) === key) && k('light', {}) === 'ring' && k('light', { kind: 'xyz' }) === 'ring', 'eqKey: every light kind (back → backlight, line → linelight; none → ring)');
ok(k('aircyl', { style: 'compact' }) === 'cylCompact' && k('aircyl', { style: 'iso' }) === 'cylIso' && k('servo', { gb: 'pl' }) === 'servoGb' && k('servo', { gb: 'none' }) === 'servo'
  && ['profile', 'angle', 'foot', 'caster', 'fence', 'guide', 'screw', 'chain', 'coupling', 'bearing', 'belt', 'gripper', 'cup'].every(t => k(t, {}) === t), 'eqKey: mechanical types (air cylinder style, servo gearbox)');
ok(k('motor', {}) === 'motorAc' && k('motor', { kind: 'ac' }) === 'motorAc' && k('motor', { kind: 'step' }) === 'motorStep' && J2(['pl', 'worm', 'helical', 'bevel', undefined].map(kind => k('gearbox', { kind }))) === J2(['gbPl', 'gbWorm', 'gbHel', 'gbBev', 'gbPl'])
  && k('plc', { kind: 'compact' }) === 'plc' && k('plc', { kind: 'modular' }) === 'plcMod' && J2(['box', 'panel', 'rack', 'din'].map(kind => k('ipc', { kind }))) === J2(['ipcBox', 'ipcPanel', 'ipcRack', 'ipcDin'])
  && eqKey('motor') === 'motor' && EQ.motor === EQ.motorAc && EQ.gearbox === EQ.gbPl && EQ.ipc === EQ.ipcBox, 'eqKey: motor, gearbox, PLC and IPC kinds (round 9); the type keys motor, gearbox, ipc draw their default kind');
ok(k('conveyor', { style: 'roller' }) === 'convRoller' && k('product', { shape: 'cyl' }) === 'can' && EQ[k('cad', {})] === EQ.part && eqKey({ type: 'libasm' }) === 'custom', 'eqKey: roller conveyor, cylinder product, CAD part, library assembly');
ok(eqKey({ id: 'x', type: 'light', icon: 'dome' }) === 'dome' && eqKey({ id: 'x', type: 'light', icon: 'nope', p: { kind: 'spot' } }) === 'spot' && eqKey('camLine') === 'camLine' && eqKey('nope') === 'part', 'eqKey: a preset\'s own icon first, then its kind; a key string is taken as is');

// ---- library rows
const rows = $$('#libList .ent[data-pre]');
const norm = s => { const t = d.createElement('div'); t.innerHTML = s; return t.innerHTML; };
const wrong = rows.filter(r => { const pr = A.PRESETS.find(p => p.id === r.dataset.pre), sv = r.querySelector('.ic > svg.eq'); return !pr || !sv || sv.outerHTML !== norm(eqIcon(eqKey(pr))); }).map(r => r.dataset.pre);
ok(rows.length >= 17 && !wrong.length, `every preset row shows its equipment icon (${rows.length} rows)${wrong.length ? ': wrong ' + wrong : ''}`);
const row = id => $(`#libList .ent[data-pre="${id}"] .ic svg`);
ok(row('cam') && /ig-fov/.test(row('cam').innerHTML) && row('ring') && /ig-yt|ig-pool/.test(row('ring').innerHTML) && row('cyl') && row('cyl').outerHTML === norm(eqIcon('linear')) && row('convRoll').outerHTML === norm(eqIcon('convRoller')) && row('can').outerHTML === norm(eqIcon('can')),
  'the camera row has its field of view, the ring light its glow, the roller conveyor and cylinder product their own icons; the Pneumatic Cylinder preset (a Linear Axis) the linear-axis icon its Layout tree row shows too');
ok(!$$('#libList .ent .ic svg').some(s => s.getAttribute('stroke') === 'currentColor' && !s.classList.contains('eq') && s.closest('.ent[data-pre]')), 'no preset row keeps the old grey line art');

// ---- drag ghost
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
const lr = $('#libList .ent[data-pre="lowAng"]') || $('#libList .ent[data-pre="ring"]');
lr.dispatchEvent(pe('pointerdown', 5, 5)); w.dispatchEvent(pe('pointermove', 60, 40));
const gh = $('#ghost');
ok(gh.style.display === 'block' && gh.querySelector('svg.eq') && gh.querySelector('svg.eq').outerHTML === norm(eqIcon(eqKey(A.PRESETS.find(p => p.id === lr.dataset.pre)))), 'the drag ghost shows the same equipment icon');
w.dispatchEvent(new w.Event('blur')); ok(gh.style.display === 'none', 'and goes when the drag is dropped');

// ---- Layout tree
S.tab = 'tree'; A.select(null);
const trs = $$('#pane .tr[data-id]').filter(r => !r.dataset.sub);
const badTr = trs.filter(r => { const it = S.doc.items.find(i => i.id === r.dataset.id), g = r.querySelector(':scope > span.tic > svg.eq'); return !it || !g || g.outerHTML !== norm(eqIcon(eqKey(it))) || r.querySelector('span.tic').nextElementSibling.tagName !== 'B'; }).map(r => r.textContent);
ok(S.doc.items.length > 2 && trs.length === S.doc.items.length && !badTr.length, `every Layout tree row starts its name with the item's type glyph (${trs.length} rows)${badTr.length ? ': ' + badTr : ''}`);
const cam = S.doc.items.find(i => i.type === 'camera');
if (cam) ok($(`#pane .tr[data-id="${cam.id}"] .tic svg`).outerHTML === norm(eqIcon('camArea')), 'the camera row has the camera glyph');
ok(trs.every(r => { const it = S.doc.items.find(i => i.id === r.dataset.id); return r.querySelector('b').textContent === it.name && r.textContent.includes(it.name); }), 'the row text is unchanged (the glyph adds no text)');

// ---- CSS
const css = [...d.querySelectorAll('style')].map(s => s.textContent).join('\n');
ok(/svg\.i\.xi,svg\.xi,svg\.eq\{color:var\(--ic-ink\)\}/.test(css) && /:root\[data-theme=dark\]\{--ic-ink:#[0-9a-f]{6}\}/.test(css), 'icons take the ink of the theme (--ic-ink, dark and light)');
ok(/\.ent \.ic svg\.eq\{width:30px;height:30px\}/.test(css) && /\.tr \.tic svg\{width:16px;height:16px;flex:none\}/.test(css) && /svg\.eq\{fill:none;stroke:none/.test(css), 'library icons are 30 px, tree glyphs 16 px, and the svg itself draws no stroke');
ok(ic('thru').includes('ig-glass') && ic('eye2').includes('ig-at'), 'View Through Camera and the photo eye are drawn in the new camera and amber tones');
P.end();
