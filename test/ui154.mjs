// Agent C, UI round 1 (swarm/ui1) — the design tokens (B's U1, U3–U6, U21, R3, R6): read from the style sheets
// themselves, in the order the build puts them in the page (scripts/build.mjs): every var(--x) used in the styles,
// the scripts (inline styles) and index.html is defined by a :root block, or has a fallback; every colour token of the
// light palette has its dark value in the dark palette, and the older theme.css dark block sets nothing pro.css's dark
// block leaves out (it would win over the light token in the dark theme); no backdrop-filter over the 3D view;
// WCAG 2 contrast in both themes: text pairs at least 4.5:1, field borders and the run-state chip's dot at least
// 3:1, white text on the filled buttons and the X / Y / Z tags 4.5:1; the hard-coded colours of B's round 2 (the fully
// defined mark on a selected row, Delete in the menu under the cursor) 4.5:1; and in the page (jsdom computes var()),
// the text of body, the panel and the Properties captions comes out at the token's contrast in both themes.
import fs from 'fs';
import path from 'path';
import { simPage } from './lib/sim-page.mjs';

let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); fails++; process.exitCode = 1; } else console.log('ok', m); };
const STY = ['styles/base.css', 'styles/panels.css', 'styles/theme.css', 'styles/pro.css', 'styles/prog.css', 'styles/help.css']; // round 10: prog.css (the Program dock) after pro.css
const build = fs.readFileSync('scripts/build.mjs', 'utf8');
ok(STY.every(s => build.includes(`'${s}'`)) && /\[\s*'styles\/base\.css',\s*'styles\/panels\.css',\s*'styles\/theme\.css',\s*'styles\/pro\.css',\s*'styles\/prog\.css',\s*'styles\/help\.css'\s*\]/.test(build), 'the build puts the style sheets in the page in this order: base, panels, theme, pro, prog, help');
const strip = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const css = Object.fromEntries(STY.map(s => [s, strip(fs.readFileSync('src/' + s, 'utf8'))]));
// rules: [selectors, body]; @media and @supports wrappers are looked through
const rulesOf = t => [...t.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim().replace(/^@[^{]*$/, '').split(',').map(s => s.trim()), m[2]]);
const declsOf = b => [...b.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map(x => [x[1], x[2].trim()]);
const isDark = s => /^:root\[data-theme=["']?dark["']?\]$/.test(s);
const light = {}, darkOnly = {}, darkBy = {}; // light: :root; dark: :root[data-theme=dark] (higher specificity: wins whatever the order)
for (const s of STY) for (const [sels, body] of rulesOf(css[s])) {
  const ds = declsOf(body); if (!ds.length) continue;
  for (const sel of sels) {
    if (sel === ':root' || sel === 'html') for (const [k, v] of ds) light[k] = v;
    else if (isDark(sel)) for (const [k, v] of ds) { darkOnly[k] = v; (darkBy[s] = darkBy[s] || new Set()).add(k); }
  }
}
const dark = { ...light, ...darkOnly };

// ---- every var() used is defined
{
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const files = walk('src').filter(f => /\.(css|js|html)$/.test(f));
  const local = new Set(); // custom properties set in an element's own style (style="--x:…" or el.style.setProperty)
  for (const f of files) { const t = strip(fs.readFileSync(f, 'utf8')); for (const m of t.matchAll(/(?:style="[^"]*|setProperty\(\s*['"`])(--[\w-]+)/g)) local.add(m[1]); }
  const miss = [];
  let used = 0;
  for (const f of files) {
    const t = strip(fs.readFileSync(f, 'utf8'));
    for (const m of t.matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)) { used++; if (m[2] === ')' && !(m[1] in light) && !local.has(m[1])) miss.push(`${m[1]} (${path.relative('src', f)})`); }
  }
  ok(used > 300 && !miss.length, `every var(--…) without a fallback (${used} uses in src/) is a :root token · undefined: ${[...new Set(miss)].join(', ')}`);
}
// ---- light and dark palettes
const hexy = v => /^#[0-9a-f]{3,8}$/i.test(v);
{
  const proLight = {}, proDark = {};
  for (const [sels, body] of rulesOf(css['styles/pro.css'])) for (const sel of sels) { if (sel === ':root') Object.assign(proLight, Object.fromEntries(declsOf(body))); if (isDark(sel)) Object.assign(proDark, Object.fromEntries(declsOf(body))); }
  const noDark = Object.keys(proLight).filter(k => hexy(proLight[k]) && !(k in proDark));
  ok(Object.keys(proLight).length > 40 && !noDark.length, `every colour token of pro.css's light palette has a dark value · without: ${noDark.join(' ')}`);
  const darkExtra = Object.keys(proDark).filter(k => !(k in proLight));
  ok(!darkExtra.length, `the dark palette sets no token the light one lacks · ${darkExtra.join(' ')}`);
  const stale = [...(darkBy['styles/theme.css'] || [])].filter(k => !(k in proDark));
  ok(!stale.length, `theme.css's older dark block sets no token that pro.css's dark block leaves out (it would beat the new light value in dark) · ${stale.join(' ')}`);
  const nonHex = [...Object.entries(light), ...Object.entries(dark)].filter(([k, v]) => /^--(bar|bg|panel|head|hov|ctl|field|paper|ink|muted|rule|line|acc|st-|ok-|ng-|ax|ay|az|dim|gfx)/.test(k) && !hexy(v) && !/^var\(--[\w-]+\)$/.test(v));
  ok(!nonHex.length, `the colour tokens are plain colours or another token · ${nonHex.map(([k, v]) => k + ':' + v).join(' ')}`);
}
// ---- no backdrop-filter (a blur over the WebGL canvas re-reads the pixels under it every frame)
{
  const bf = [];
  for (const s of STY) for (const m of css[s].matchAll(/backdrop-filter\s*:\s*([^;}]+)/g)) if (m[1].trim() !== 'none') bf.push(`${s}: ${m[1].trim()}`);
  const js = fs.readdirSync('src', { recursive: true }).filter(f => /\.(js|html)$/.test(f)).filter(f => /backdrop-filter\s*:\s*(?!none)/i.test(strip(fs.readFileSync(path.join('src', f), 'utf8')))) ;
  ok(!bf.length && !js.length, `no backdrop-filter anywhere · ${bf.concat(js).join(' | ')}`);
}
// ---- contrast of the token pairs, both themes
const res = (M, v, g = 0) => (g < 9 && /^var\(/.test(v)) ? res(M, M[v.match(/var\((--[\w-]+)/)[1]], g + 1) : v;
const col = (M, x) => x.startsWith('#') ? x : res(M, M[x]);
const rgbOf = h => { h = h.slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratioRgb = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const ratio = (a, b) => ratioRgb(rgbOf(a), rgbOf(b));
const TEXT = [['--ink', '--bg'], ['--ink', '--panel'], ['--ink', '--field'], ['--ink', '--head'], ['--ink', '--hov'], ['--ink', '--accbg'], ['--ink', '--paper'], ['--ink', '--ctl'],
  ['--muted', '--bg'], ['--muted', '--panel'], ['--muted', '--field'], ['--muted', '--head'], ['--muted', '--hov'], ['--muted', '--paper'],
  ['--barink', '--bar'], ['--barink', '--bar2'], ['--barmut', '--bar'], ['--barmut', '--bar2'],
  ['--acc-ink', '--accbg'], ['--acc-ink', '--panel'], ['--acc-ink', '--bg'],
  ['--st-ok', '--panel'], ['--st-ng', '--panel'], ['--st-warn', '--panel'], ['--st-info', '--panel'], ['--st-active', '--panel'], ['--st-ng', '--bg'], ['--hot', '--panel'], ['--warn', '--panel'],
  ['--st-ok', '--st-ok-bg'], ['--st-ng', '--st-ng-bg'], ['--st-warn', '--st-warn-bg'], ['--st-info', '--st-info-bg'],
  ['#ffffff', '--acc-fill'], ['#ffffff', '--ok-fill'], ['#ffffff', '--ng-fill'], ['#ffffff', '--ax-fill'], ['#ffffff', '--ay-fill'], ['#ffffff', '--az-fill'],
  ['--dim-ink', '--paper'], ['--dim-ink', '--bg']];
const UI3 = [['--line-field', '--field'], ['--line-field', '--panel'], ['--line-field', '--bg'], ['--st-ok', '--st-ok-bg'], ['--st-warn', '--st-warn-bg'], ['--acc', '--panel'], ['--acc', '--bg']];
for (const [th, M] of [['light', light], ['dark', dark]]) {
  const low = TEXT.map(([a, b]) => [a, b, ratio(col(M, a), col(M, b))]).filter(x => !(x[2] >= 4.5));
  ok(!low.length, `${th}: ${TEXT.length} text pairs at least 4.5:1 · below: ${low.map(([a, b, r]) => `${a} on ${b} ${r.toFixed(2)}`).join(', ')}`);
  const low3 = UI3.map(([a, b]) => [a, b, ratio(col(M, a), col(M, b))]).filter(x => !(x[2] >= 3));
  ok(!low3.length, `${th}: field borders, chip dots and the accent mark at least 3:1 · below: ${low3.map(([a, b, r]) => `${a} on ${b} ${r.toFixed(2)}`).join(', ')}`);
}
// the state marks of a FeatureManager row on a selected row (.tr.on, --accbg): pro.css gives them the on-accent
// tokens, (f) fixed and (-) under defined --muted-on-acc, (+) over defined --st-ng-on-acc, fully defined
// --st-ok-on-acc (B's fix of T3; the plain --muted / --st-ng are under 4.5:1 on --accbg)
{
  const pro = css['styles/pro.css'], uses = [['.tr.on .fx', '--muted-on-acc'], ['.tr.on .fx.full', '--st-ok-on-acc'], ['.tr.on .fx.over', '--st-ng-on-acc']]
    .filter(([sel, t]) => !new RegExp(sel.replace(/\./g, '\\.').replace(/ /g, '\\s+') + '\\s*\\{\\s*color\\s*:\\s*var\\(' + t + '\\)').test(pro));
  ok(!uses.length, `pro.css colours the state marks of a selected tree row with the on-accent tokens · missing: ${uses.map(u => u.join(' ')).join(', ')}`);
}
for (const [th, M] of [['light', light], ['dark', dark]]) {
  const pairs = [['--muted-on-acc', '--accbg', '(f) / (-)'], ['--st-ng-on-acc', '--accbg', '(+)'], ['--st-ok-on-acc', '--accbg', 'fully defined']];
  const low = pairs.map(([a, b, w]) => [w, a, b, ratio(col(M, a), col(M, b))]).filter(x => !(x[3] >= 4.5));
  ok(!low.length, `${th}: the state marks on a selected tree row are at least 4.5:1 · below: ${low.map(([w, a, b, r]) => `${w} ${a} on ${b} ${r.toFixed(2)}`).join(', ')}`);
}
// the colours of round 2 (now the on-accent tokens): fully defined on a selected row, Delete under the cursor (on
// --accbg when focused, on --hov when hovered)
{
  const pro = css['styles/pro.css'], dan = /#cmenu button\.dan:hover:not\(\[disabled\]\),#cmenu button\.dan:focus\{color:var\(--st-ng-on-acc\)\}/.test(pro);
  const r = [['light', light], ['dark', dark]].flatMap(([th, M]) => [[th + ' fully defined on --accbg', ratio(col(M, '--st-ok-on-acc'), col(M, '--accbg'))],
    [th + ' Delete on --accbg', ratio(col(M, '--st-ng-on-acc'), col(M, '--accbg'))], [th + ' Delete on --hov', ratio(col(M, '--st-ng-on-acc'), col(M, '--hov'))]]);
  ok(dan && r.every(x => x[1] >= 4.5), `the fully defined mark on a selected row and Delete under the cursor (--st-ng-on-acc${dan ? '' : ' not used by #cmenu button.dan'}) are at least 4.5:1 on the selection and hover colours · ${r.map(([w, x]) => `${w} ${x.toFixed(2)}`).join(', ')}`);
}
// ---- in the page: computed colours, both themes
for (const theme of ['light', 'dark']) {
  const P = await simPage({ theme }), { d, w } = P;
  const M = theme === 'dark' ? dark : light;
  const rgbStr = s => (/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s) || []).slice(1).map(Number);
  const cs = el => w.getComputedStyle(el);
  const bodyC = cs(d.body);
  ok(d.documentElement.dataset.theme === theme && bodyC.color === `rgb(${rgbOf(col(M, '--ink')).join(', ')})` && bodyC.backgroundColor === `rgb(${rgbOf(col(M, '--panel')).join(', ')})`, `${theme}: the body is --ink on --panel (${bodyC.color} on ${bodyC.backgroundColor})`);
  const h4 = d.querySelector('#pane .sec h4'), cap = h4 && rgbStr(cs(h4).color);
  ok(cap && cap.length === 3 && ratioRgb(cap, rgbStr(bodyC.backgroundColor)) >= 4.5, `${theme}: a Properties caption is ${cap && ratioRgb(cap, rgbStr(bodyC.backgroundColor)).toFixed(2)}:1 on the panel`);
  const chip = d.getElementById('simS'), cc = cs(chip);
  ok(ratioRgb(rgbStr(cc.color), rgbStr(cc.backgroundColor)) >= 4.5, `${theme}: the run-state chip text ${cc.color} on ${cc.backgroundColor} is ${ratioRgb(rgbStr(cc.color), rgbStr(cc.backgroundColor)).toFixed(2)}:1`);
  for (const stt of ['run', 'pause']) {
    chip.dataset.state = stt; const c2 = cs(chip), r2 = ratioRgb(rgbStr(c2.color), rgbStr(c2.backgroundColor));
    ok(r2 >= 4.5, `${theme}: the ${stt} chip text ${c2.color} on ${c2.backgroundColor} is ${r2.toFixed(2)}:1`);
  }
  chip.dataset.state = 'ready';
  const tg = d.querySelector('[data-set="snap"]'); tg.classList.add('on');
  const tc = cs(tg), bgc = rgbStr(tc.backgroundColor);
  ok(bgc.length === 3 && ratioRgb(rgbStr(tc.color), bgc) >= 4.5, `${theme}: a toggle that is on (.tg.on) is ${tc.color} on ${tc.backgroundColor}: ${bgc.length === 3 ? ratioRgb(rgbStr(tc.color), bgc).toFixed(2) : '?'}:1`);
  tg.classList.remove('on');
  // a selected row of the FeatureManager tree (--accbg): every bit of text on it
  {
    const A = w.__app; A.select(A.S.doc.items[0].id); d.querySelector('.tabs button[data-tab="tree"]').click(); await P.sleep(40);
    const row = d.querySelector('#pane .tr.on'), rbg = row && rgbStr(cs(row).backgroundColor), low = [];
    for (const el of row ? row.querySelectorAll('*') : []) {
      if (el.children.length || !el.textContent.trim()) continue;
      const c = cs(el), own = rgbStr(c.backgroundColor), bg = /rgba\(0, 0, 0, 0\)/.test(c.backgroundColor) ? rbg : own, r = ratioRgb(rgbStr(c.color), bg);
      if (r < 4.5) low.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim()}" ${c.color} ${r.toFixed(2)}:1`);
    }
    ok(row && !low.length, `${theme}: the text on a selected tree row is at least 4.5:1 on the selection colour · below: ${low.join(', ')}`);
  }
  ok(!P.errs.length, `${theme}: no errors ${P.errs.slice(0, 2).join(' | ')}`);
  w.close();
}
process.exit();
