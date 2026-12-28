// Agent C, UI round 2 (swarm/ui1, verification of B's T3 and T4 fixes): in both themes, switched in the page
// (sim.view.setTheme, as the moon/sun button does) and back, the colours the page computes:
// - T3: every state mark of a selected FeatureManager row ((f) fixed, (f) fully defined, (-) under defined, (+) over
//   defined, (s) suppressed) at least 4.5:1 on the row's selection colour, and the marks of a row that is not
//   selected on the panel; a real fixed component's mark too; the selected row's background is the theme's --accbg
//   (the switch reaches it); in the right-click menu, the note under a focused row and Delete focused at least 4.5:1
//   on the focused row's background, Delete not focused on the menu's;
// - T4: the Properties fields Color and Moves with have their names (aria-label), and every field in the Properties
//   has a name, after every way the Properties are drawn again: another component selected and back, a field changed,
//   Undo, Redo, a theme switch, Play and Reset.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({ theme: 'light' }), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s);
const cs = el => w.getComputedStyle(el);
const rgb = s => (/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s) || []).slice(1).map(Number);
const hex = h => { h = h.trim().slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const token = k => cs(d.documentElement).getPropertyValue(k).trim();
// the background an element's text sits on: its own, else the first parent's that is not transparent
const bgOf = el => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const b = cs(n).backgroundColor; if (b && !/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return rgb(b); } return rgb(cs(d.body).backgroundColor); };
const nameOf = el => (el.getAttribute('aria-label') || '').trim() || (el.id && d.querySelector(`label[for="${el.id}"]`)?.textContent.trim()) || el.closest('label')?.textContent.trim() || '';

sim.app.new({ title: 'Marks' }); await P.sleep(30);
const conv = sim.line.add({ preset: 'conv', params: { feed: 1 } }), eye = sim.line.add({ preset: 'eye', on: conv.id }), base = sim.line.add({ preset: 'base' });
await P.sleep(30);
A.setFixed(A.S.doc.items.find(i => i.id === base.id), true); await P.sleep(20);
const tree = () => { $('.tabs button[data-tab="tree"]').click(); };
const prop = () => { $('.tabs button[data-tab="prop"]').click(); };

for (const theme of ['light', 'dark', 'light']) {
  sim.view.setTheme(theme); await P.sleep(40);
  ok(d.documentElement.dataset.theme === theme && sim.view.theme() === theme, `${theme}: the theme is switched in the page (data-theme ${d.documentElement.dataset.theme})`);
  // ---- the selected row, its marks in every state
  A.select(conv.id); tree(); await P.sleep(30);
  const row = $('#pane .tr.on'), fx = row && row.querySelector('.fx'), rbg = row && rgb(cs(row).backgroundColor);
  ok(row && rbg.join() === hex(token('--accbg')).join(), `${theme}: the selected tree row's background is this theme's --accbg (${row && cs(row).backgroundColor}, --accbg ${token('--accbg')})`);
  const low = [], seen = [];
  for (const [k, m] of [['fixed', 'f'], ['full', 'f'], ['under', '-'], ['over', '+'], ['sup', 's']]) {
    fx.className = 'fx ' + k; fx.textContent = `(${m})`;
    const r = ratio(rgb(cs(fx).color), rbg); seen.push(`${k} ${r.toFixed(2)}`);
    if (!(r >= 4.5)) low.push(`(${m}) ${k} ${cs(fx).color} ${r.toFixed(2)}:1`);
  }
  ok(!low.length, `${theme}: every state mark on a selected tree row is at least 4.5:1 on it (${seen.join(', ')}) · below: ${low.join(', ')}`);
  // the marks on rows that are not selected, on the panel
  const low2 = [];
  for (const r of d.querySelectorAll('#pane .tr:not(.on)')) {
    const f = r.querySelector('.fx'); if (!f) continue;
    for (const k of ['fixed', 'full', 'under', 'over', 'sup']) { const was = f.className; f.className = 'fx ' + k; const x = ratio(rgb(cs(f).color), bgOf(r)); if (!(x >= 4.5)) low2.push(`${k} ${x.toFixed(2)}`); f.className = was; }
  }
  ok(d.querySelectorAll('#pane .tr:not(.on) .fx').length >= 2 && !low2.length, `${theme}: the state marks of rows not selected are at least 4.5:1 on the panel · below: ${low2.join(', ')}`);
  // a real fixed component, selected
  A.select(base.id); await P.sleep(30);
  const rb = $('#pane .tr.on'), fb = rb && rb.querySelector('.fx');
  ok(fb && fb.dataset.def === 'fixed' && fb.textContent === '(f)' && ratio(rgb(cs(fb).color), rgb(cs(rb).backgroundColor)) >= 4.5, `${theme}: the base (fixed) selected: its (f) mark ${fb && cs(fb).color} is ${fb && ratio(rgb(cs(fb).color), rgb(cs(rb).backgroundColor)).toFixed(2)}:1 on the row`);
  // ---- the right-click menu: a note under a focused row, Delete focused and not
  A.menuAt(500, 300, conv.id); await P.sleep(20);
  const btns = [...d.querySelectorAll('#cmenu button')], withNote = btns.find(b => b.querySelector('small') && !b.disabled), dan = btns.find(b => b.classList.contains('dan') && !b.disabled);
  const other = btns.find(b => b !== dan && !b.disabled);
  other.focus(); const danOff = ratio(rgb(cs(dan).color), bgOf(dan));
  withNote.focus(); const sm = withNote.querySelector('small'), noteR = ratio(rgb(cs(sm).color), rgb(cs(withNote).backgroundColor)), focusBg = cs(withNote).backgroundColor;
  dan.focus(); const danR = ratio(rgb(cs(dan).color), rgb(cs(dan).backgroundColor));
  ok(withNote && dan && d.activeElement === dan && !/rgba\(0, 0, 0, 0\)/.test(focusBg), `${theme}: the menu has a row with a note and Delete, a focused row has its own background (${focusBg})`);
  ok(noteR >= 4.5, `${theme}: the note under a focused menu row ("${sm.textContent.slice(0, 24)}") ${cs(sm).color} is ${noteR.toFixed(2)}:1 on ${focusBg}`);
  ok(danR >= 4.5 && danOff >= 4.5, `${theme}: Delete focused ${cs(dan).color} is ${danR.toFixed(2)}:1 on ${cs(dan).backgroundColor}; not focused ${danOff.toFixed(2)}:1 on the menu`);
  $('#cmenu').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await P.sleep(10);
}

// ================= T4: the names of the Properties fields after every redraw
{
  const check = async (what) => {
    prop(); await P.sleep(30);
    const col = $('#pane input[type=color][data-k="color"]'), par = $('#pane select[data-k="parent"]');
    const unnamed = [...d.querySelectorAll('#pane input:not([type=hidden]), #pane select, #pane textarea')].filter(el => !nameOf(el)).map(el => `${el.tagName.toLowerCase()}[data-k=${el.dataset.k || el.id || '?'}]`);
    ok(col && par && col.getAttribute('aria-label') === 'Color' && par.getAttribute('aria-label') === 'Moves with' && !unnamed.length, `${what}: Color and Moves with are named (${col && col.getAttribute('aria-label')}, ${par && par.getAttribute('aria-label')}), every field of the Properties has a name · without: ${unnamed.join(', ')}`);
  };
  A.select(conv.id); await check('a conveyor selected');
  A.select(eye.id); await check('a photo eye selected');
  A.select(conv.id); await check('the conveyor selected again');
  const nm = $('#pane input[data-k="name"]'); nm.value = 'Belt A'; A.applyField(nm); await P.sleep(30);
  ok(sim.line.list().find(i => i.id === conv.id).name === 'Belt A', 'the conveyor renamed through its Name field');
  await check('after a field is changed (the Properties drawn again)');
  A.undo(); await P.sleep(30); await check('after Undo');
  A.redo(); await P.sleep(30); await check('after Redo');
  sim.view.setTheme('dark'); await P.sleep(30); await check('after a switch to the dark theme');
  sim.run.play(); await P.sleep(300); A.select(eye.id); await P.sleep(30);
  {
    prop(); await P.sleep(30);
    const col = $('#pane input[type=color][data-k="color"]'), par = $('#pane select[data-k="parent"]');
    ok(col && par && col.getAttribute('aria-label') === 'Color' && par.getAttribute('aria-label') === 'Moves with' && col.disabled && par.disabled, `during Play (fields locked): Color and Moves with keep their names (${col && col.disabled}, ${par && par.disabled})`);
  }
  sim.run.reset(); await P.sleep(40); A.select(conv.id); await check('after Reset, the conveyor selected');
  sim.view.setTheme('light'); await P.sleep(30);
}
P.end();
