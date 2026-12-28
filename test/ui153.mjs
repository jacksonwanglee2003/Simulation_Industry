// Agent C, UI round 1 (swarm/ui1) — the library by keyboard (B's U14 and R1, src/ui/library.js):
// every entry is a button for the keyboard (tabindex 0, role button); Enter or Space on a focused entry adds it as a
// click does (a preset, a library component), the same component a pointer click adds; Space on an entry never
// starts Play (nor scrolls: default prevented); a held key (repeat) and Ctrl / Alt / Meta + Enter add nothing; in
// "Select several" mode Enter / Space pick and unpick a library component and the focus stays on it; while an
// agent's batch works the key adds nothing and says why (the same hold as the pointer); after the batch it works.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s);
const ent = sel => $(`#libList .ent${sel}`);
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text)));
const HOLD = /An agent is making changes/;
const keyOn = (el, k, o = {}) => { const e = new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }); el.dispatchEvent(e); return e; };
const items = () => S.doc.items.filter(i => !i.spawned);
const n = () => items().length;
const last = () => items().at(-1);
const ptr = (el, type, o = {}) => { const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: 900, clientY: 300, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); el.dispatchEvent(e); };
const pclick = el => { ptr(el, 'pointerdown'); ptr(el, 'pointerup'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };

sim.app.new({ title: 'Keys' }); await P.sleep(40);
const all = [...d.querySelectorAll('#libList .ent')];
ok(all.length > 10 && all.every(e => e.tabIndex === 0 && e.getAttribute('role') === 'button'), `every library entry takes the focus and is a button (${all.length} entries)`);

// ---- Enter on a preset = a click on it
{
  const e0 = ent('[data-pre="conv"]'); const n0 = n();
  e0.focus(); const ev = keyOn(e0, 'Enter');
  await P.sleep(30);
  const a = last();
  ok(n() === n0 + 1 && a.type === 'conveyor' && ev.defaultPrevented && !S.play, `Enter on Conveyor adds a conveyor (${n0} → ${n()}, ${a && a.type}), default prevented, no Play`);
  const n1 = n(); pclick(ent('[data-pre="conv"]')); await P.sleep(30);
  const b = last();
  ok(n() === n1 + 1 && b.type === a.type && b.name.replace(/\s*\d+$/, '') === a.name.replace(/\s*\d+$/, '') && JSON.stringify(Object.keys(b.p).sort()) === JSON.stringify(Object.keys(a.p).sort()), `a pointer click on it adds the same kind of component (${a.name} / ${b.name})`);
}
// ---- Space: adds, never Play
{
  const e0 = ent('[data-pre="box"]'); const n0 = n(), t0 = sim.run.time().time;
  e0.focus(); const ev = keyOn(e0, ' ');
  await P.sleep(200);
  ok(n() === n0 + 1 && last().preset === 'box' || n() === n0 + 1 && /box/i.test(last().type + last().name), `Space on Box adds it (${n0} → ${n()}, ${last().type} ${last().name})`);
  ok(!S.play && sim.run.time().time === t0 && ev.defaultPrevented && $('#simS').dataset.state === 'ready', `Space on an entry does not start Play (play ${S.play}, time ${sim.run.time().time}, ${$('#simS').dataset.state}) and does not scroll (default prevented)`);
  // a key held down repeats: nothing more
  const n1 = n(); keyOn(e0, ' ', { repeat: true }); keyOn(e0, 'Enter', { repeat: true }); await P.sleep(30);
  ok(n() === n1 && !S.play, `a held key (repeat) adds nothing more and does not Play (${n()})`);
  // with Ctrl / Alt / Meta: not the entry's key
  const n2 = n(); keyOn(e0, 'Enter', { ctrlKey: true }); keyOn(e0, 'Enter', { altKey: true }); keyOn(e0, 'Enter', { metaKey: true }); await P.sleep(30);
  ok(n() === n2, `Ctrl / Alt / Meta + Enter add nothing (${n()})`);
  // Space elsewhere (not on an entry) still plays
  e0.blur(); d.body.focus(); keyOn(d.body, ' '); await P.sleep(60);
  ok(S.play, 'Space outside the library still plays');
  keyOn(d.body, ' '); await P.sleep(30); sim.run.reset(); await P.sleep(30);
}
// ---- a library component (My Components) by keyboard
{
  const e0 = ent('[data-lib]'); const id = e0.dataset.lib, n0 = n();
  e0.focus(); keyOn(e0, 'Enter'); await P.sleep(60);
  const a = last();
  ok(n() === n0 + 1 && a.lib && (a.lib.id || a.lib) === id || n() === n0 + 1 && JSON.stringify(a).includes(id), `Enter on the library component ${id} places a copy of it (${n0} → ${n()}, ${a && a.name})`);
}
// ---- Select several: Enter / Space pick, the focus stays on the entry
{
  $('#lPick').click(); await P.sleep(20);
  const e0 = ent('[data-lib]'); const id = e0.dataset.lib, n0 = n();
  const box = () => ent(`[data-lib="${id}"]`)?.querySelector('input[type=checkbox]');
  e0.focus(); keyOn(e0, 'Enter'); await P.sleep(20);
  const a1 = d.activeElement;
  ok(n() === n0 && box()?.checked && a1?.dataset?.lib === id, `Select several: Enter picks ${id} (box ${box()?.checked}), adds nothing, the focus stays on it (${a1 && a1.dataset && a1.dataset.lib})`);
  keyOn(d.activeElement, ' '); await P.sleep(20);
  ok(n() === n0 && box() && !box().checked && d.activeElement?.dataset?.lib === id && !S.play, `Space unpicks it, the focus still on it, no Play`);
  // presets are not pickable: Enter adds the preset as usual
  const p0 = ent('[data-pre="post"]'); p0.focus(); keyOn(p0, 'Enter'); await P.sleep(30);
  ok(n() === n0 + 1, `in Select several a preset (Post) still goes in on Enter (${n0} → ${n()})`);
  $('#lPick').click(); await P.sleep(20);
}
// ---- an agent's batch: the key is held like the pointer
{
  const n0 = n(), k = toasts.length;
  let done; const p = sim.app.batch(() => new Promise(r => { done = r; }));
  await P.sleep(50);
  const e0 = ent('[data-pre="eye"]'); e0.focus(); keyOn(e0, 'Enter'); await P.sleep(30);
  const e1 = ent('[data-lib]'); e1.focus(); keyOn(e1, ' '); await P.sleep(30);
  ok(n() === n0 && toasts.slice(k).filter(t => HOLD.test(t)).length >= 2 && !S.play, `while a batch works, Enter / Space on an entry add nothing and say so (${n()} items, ${toasts.slice(k).filter(t => HOLD.test(t)).length} hold toasts), no Play`);
  // the pointer path says the same
  const k2 = toasts.length; pclick(ent('[data-pre="eye"]')); await P.sleep(30);
  ok(n() === n0 && toasts.slice(k2).some(t => HOLD.test(t)), 'a pointer click is held the same way');
  done(); await p; await P.sleep(30);
  const e2 = ent('[data-pre="eye"]'); e2.focus(); keyOn(e2, 'Enter'); await P.sleep(30);
  ok(n() === n0 + 1 && last().type === 'sensor', `after the batch Enter adds again (${n()}, ${last().type})`);
}
// ---- the focus ring shows the entry's buttons too (CSS)
{
  const css = (await import('fs')).readFileSync('src/styles/panels.css', 'utf8') + (await import('fs')).readFileSync('src/styles/pro.css', 'utf8') + (await import('fs')).readFileSync('src/styles/base.css', 'utf8');
  ok(/\.ent:focus-within \.ub\{display:flex\}/.test(css), 'a focused entry shows its edit / favourite buttons (.ent:focus-within .ub)');
  ok(/\.ent:focus-visible|\.ent:focus\b/.test(css), 'a focused entry has a visible focus style (.ent:focus-visible)');
}
P.end();
