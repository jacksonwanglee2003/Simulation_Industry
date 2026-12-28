// Agent C, UI round 1 (swarm/ui1) — dialogs and toasts (B's U12, U13, src/ui/dialogs.js):
// a dialog takes the focus when it opens (its first field, else its main button), is labelled by its title
// (#mTitle, aria-labelledby), keeps Tab and Shift+Tab inside it, and gives the focus back to what had it when it
// closes (Esc, a button, a click outside); a dialog opened from the right-click menu gives the focus back to a
// control that can still take it, not to the closed menu. toast(text, kind): ok / warn / error set data-kind on
// #toast (none without a kind), an error stays 5 s, other toasts 2.6 s; one toast at a time (a new one replaces the
// old one, its kind and its timer); 'toast' listeners get the text only; a long toast is kept to three lines (CSS).
// jsdom has no layout: getClientRects says an element shows unless it, or a parent, is hidden or display:none.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({
  setup(w) {
    // the Claude downloads capability, answering as w.__dlMode says
    w.__dlMode = 'ok'; w.__dlSaved = [];
    w.claude = { use: k => k === 'downloads' ? Promise.resolve({ save: f => { w.__dlSaved.push(f.filename); const m = w.__dlMode; return m === 'ok' ? Promise.resolve() : Promise.reject({ code: m }); } }) : null };
    const shows = el => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { if (n.hidden) return false; const cs = w.getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
    w.HTMLElement.prototype.getClientRects = function () { return shows(this) ? [{ width: 10, height: 10 }] : []; };
  },
});
const { ok, sim, d, w, S, key } = P;
const $ = s => d.querySelector(s);
const ae = () => d.activeElement;
const isOpen = () => $('#modal').classList.contains('open');
const desc = el => !el ? 'null' : el === d.body ? 'body' : `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.dataset && el.dataset.i ? '[data-i=' + el.dataset.i + ']' : ''}${el.dataset && el.dataset.lib ? '[data-lib=' + el.dataset.lib + ']' : ''} "${(el.textContent || el.value || '').trim().slice(0, 20)}"`;
const tab = (shift = false) => { const t = ae() || d.body; const e = new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }); t.dispatchEvent(e); return e.defaultPrevented; };
const focusables = () => [...d.querySelectorAll('#mbox input:not([type=hidden]):not([disabled]),#mbox select:not([disabled]),#mbox textarea:not([disabled]),#mbox button:not([disabled]),#mbox a[href],#mbox [tabindex]:not([tabindex="-1"])')];
const toasts = []; sim.app.on('toast', t => toasts.push(t));
for (let i = 0; i < 50 && !w.claude; i++) await P.sleep(20);
await P.sleep(50);

// ================= a dialog opened from a button: Browser storage
{
  const opener = $('#lStorage');
  ok(!!opener, 'the library has a Browser storage button');
  opener.focus(); opener.click(); await P.sleep(30);
  ok(isOpen() && $('#modal').getAttribute('role') === 'dialog' && $('#modal').getAttribute('aria-modal') === 'true' && $('#modal').getAttribute('aria-labelledby') === 'mTitle' && $('#mTitle')?.textContent === 'Browser storage',
    `the dialog: role dialog, aria-modal, labelled by #mTitle "${$('#mTitle')?.textContent}"`);
  const f = focusables();
  ok($('#mbox').contains(ae()) && ae() !== opener, `opening it moves the focus into it (${desc(ae())})`);
  const pri = $('#mbox .mf .btn.pri'), firstField = $('#mbox .mb input:not([type=hidden]):not([disabled]):not([readonly]),#mbox .mb select:not([disabled])');
  ok(ae() === (firstField || pri || $('#mbox .mf button')), `the focus is on the first field, else the main button (${desc(ae())})`);
  // Tab round the dialog
  f[f.length - 1].focus(); const p1 = tab();
  ok(p1 && ae() === f[0], `Tab on the last control goes to the first (${f.length} controls, now ${desc(ae())})`);
  const p2 = tab(true);
  ok(p2 && ae() === f[f.length - 1], `Shift+Tab on the first goes to the last (${desc(ae())})`);
  if (f.length > 2) { f[0].focus(); const p3 = tab(); ok(!p3, 'Tab in the middle of the dialog is left to the browser (not prevented)'); }
  // focus outside the dialog (a click elsewhere in a real page): Tab brings it back in
  $('#q').focus(); const p4 = new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }); $('#modal').dispatchEvent(p4);
  ok(p4.defaultPrevented && $('#mbox').contains(ae()), `Tab while the focus is outside the open dialog puts it on the dialog's first control (${desc(ae())})`);
  key('Escape'); await P.sleep(20);
  ok(!isOpen() && ae() === opener, `Esc closes it and gives the focus back to the button that opened it (${desc(ae())})`);
  // closed: Tab is no longer trapped
  const p5 = tab(); ok(!p5, 'with the dialog closed, Tab is not trapped');
  // closing by its own button
  opener.focus(); opener.click(); await P.sleep(30);
  const close = [...d.querySelectorAll('#mbox .mf button')].find(b => /Close/.test(b.textContent)) || $('#mbox .mf button');
  close.click(); await P.sleep(20);
  ok(!isOpen() && ae() === opener, `its Close button gives the focus back to the opener too (${desc(ae())})`);
  // a click on the backdrop
  opener.focus(); opener.click(); await P.sleep(30);
  $('#modal').dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true })); await P.sleep(20);
  ok(!isOpen() && ae() === opener, `a click outside the box closes it and gives the focus back (${desc(ae())})`);
}

// ================= a dialog with a field, opened from the library's right-click menu (Rename…)
{
  const en = $('#libList .ent[data-lib]');
  en.focus();
  en.dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 200 })); await P.sleep(20);
  const menuOpen = $('#cmenu').classList.contains('open'), menuFocus = $('#cmenu').contains(ae());
  const ren = [...d.querySelectorAll('#cmenu button')].find(b => /^Rename/.test(b.textContent));
  ok(menuOpen && menuFocus && !!ren, `right-click on a library component opens its menu with the focus in it (${desc(ae())})`);
  ren.focus(); ren.click(); await P.sleep(30); // a keyboard user moves to Rename… and presses Enter (a mouse click focuses it too)
  ok(isOpen() && ae() === $('#mLibName') && !$('#cmenu').classList.contains('open'), `Rename…: the dialog opens with the focus in its Name field (${desc(ae())}), the menu closed`);
  key('Escape'); await P.sleep(20);
  const a = ae(), inClosedMenu = !!(a && a.closest && a.closest('#cmenu')) && !$('#cmenu').classList.contains('open');
  ok(!isOpen() && a && a !== d.body && !inClosedMenu && a.isConnected && a.getClientRects().length > 0, `closing a dialog opened from the right-click menu gives the focus to a control that shows (expected the library entry), not to the closed menu · focus on ${desc(a)}${inClosedMenu ? ' inside the closed #cmenu' : ''}`);
}

// ================= toasts: kinds, timing, one at a time
const T = () => $('#toast');
const showing = () => T().classList.contains('show');
ok(T().getAttribute('role') === 'status' && d.querySelectorAll('#toast').length === 1, '#toast: one element, role status (read out politely)');
{
  // a plain toast (Saved, through the downloads capability): no kind, 2.6 s
  w.__dlMode = 'ok'; const n = toasts.length;
  $('#bSave').click(); await P.sleep(60);
  ok(w.__dlSaved.length === 1 && showing() && /^Saved /.test(T().textContent) && !('kind' in T().dataset), `Save: "${T().textContent}" without a kind`);
  ok(toasts.slice(n).some(t => /^Saved /.test(t.text)) && toasts.slice(n).every(t => !('kind' in t) || t.kind === undefined), `'toast' listeners get the text (${JSON.stringify(toasts.slice(n))})`);
  await P.sleep(2150); const at22 = showing(); await P.sleep(700); const at29 = showing();
  ok(at22 && !at29, `a plain toast shows about 2.6 s (at 2.2 s ${at22}, at 2.9 s ${at29})`);
  // warn: Save cancelled
  w.__dlMode = 'declined'; $('#bSave').click(); await P.sleep(60);
  ok(showing() && T().textContent === 'Save cancelled' && T().dataset.kind === 'warn', `a cancelled save: "${T().textContent}", kind ${T().dataset.kind}`);
  const cs = w.getComputedStyle(T()), rootCs = w.getComputedStyle(d.documentElement);
  const hex = h => { h = h.trim().slice(1); return `rgb(${[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ')})`; };
  ok(cs.borderLeftColor === hex(rootCs.getPropertyValue('--st-warn')), `a warn toast has the --st-warn edge (${cs.borderLeftColor})`);
  // error: the app cannot save: stays 5 s
  w.__dlMode = 'host_unavailable'; $('#bSave').click(); await P.sleep(60);
  ok(showing() && /cannot save files/.test(T().textContent) && T().dataset.kind === 'error' && w.getComputedStyle(T()).borderLeftColor === hex(rootCs.getPropertyValue('--st-ng')), `an error toast: kind error, --st-ng edge ("${T().textContent.slice(0, 40)}…")`);
  await P.sleep(3200); const at33 = showing(); await P.sleep(1400); const at47 = showing(); await P.sleep(600); const at53 = showing();
  ok(at33 && at47 && !at53, `an error stays about 5 s (at 3.3 s ${at33}, 4.7 s ${at47}, 5.3 s ${at53})`);
  // an error, then a plain toast: the plain one replaces it, its kind goes, the shorter timer counts
  w.__dlMode = 'host_unavailable'; $('#bSave').click(); await P.sleep(60);
  w.__dlMode = 'ok'; $('#bSave').click(); await P.sleep(60);
  ok(d.querySelectorAll('#toast').length === 1 && /^Saved /.test(T().textContent) && !('kind' in T().dataset), `a toast after an error replaces it (one #toast, "${T().textContent}", kind ${T().dataset.kind})`);
  await P.sleep(2900);
  ok(!showing(), 'and goes after 2.6 s, not after the error\'s 5 s');
  // a plain toast, then an error: the error's 5 s counts from it
  w.__dlMode = 'ok'; $('#bSave').click(); await P.sleep(1500);
  w.__dlMode = 'host_unavailable'; $('#bSave').click(); await P.sleep(3000);
  ok(showing() && T().dataset.kind === 'error', 'an error after a plain toast stays its own 5 s');
  await P.sleep(2200);
}
// the fallback dialog (other save error): Copy → 'Copied' ok; a clipboard that fails → error
{
  const opener = $('#bSave'); opener.focus();
  w.__dlMode = 'other'; opener.click(); await P.sleep(60);
  const copy = [...d.querySelectorAll('#mbox .mf button')].find(b => b.textContent === 'Copy');
  ok(isOpen() && !!copy && $('#mbox textarea') && $('#mbox').contains(ae()), `a save that fails another way shows the fallback dialog with the text and Copy, focus inside (${desc(ae())})`);
  copy.click(); await P.sleep(40);
  ok(T().textContent === 'Copied' && T().dataset.kind === 'ok' && isOpen() && P.copied.length === 1, `Copy: "Copied", kind ok, the dialog stays open (${T().dataset.kind})`);
  Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
  copy.click(); await P.sleep(40);
  ok(/Could not copy/.test(T().textContent) && T().dataset.kind === 'error', `a clipboard that refuses: "${T().textContent}", kind error`);
  key('Escape'); await P.sleep(20);
  ok(!isOpen() && ae() === opener, `Esc closes the fallback dialog, the focus goes back to Save (${desc(ae())})`);
}
// a long toast stays in the DOM whole; the CSS keeps it to three lines
{
  const css = fs.readFileSync('src/styles/pro.css', 'utf8');
  ok(/#toast\{[^}]*-webkit-line-clamp:3[^}]*overflow:hidden/.test(css) && /#toast,:root\[data-theme=dark\] #toast\{[^}]*white-space:normal/.test(css), 'pro.css: a toast wraps and is clamped to three lines');
  ok(/:root #toast\[data-kind=ok\]/.test(css) && /:root #toast\[data-kind=warn\]/.test(css) && /:root #toast\[data-kind=error\]/.test(css), 'pro.css: a style for each kind');
}
P.end();
