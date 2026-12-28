// Toasts, modal dialogs and file download.
import { S, agent } from '../core/state.js';
import { $, $$, esc } from '../core/util.js';

// onToast(fn): fn(text) hears every toast (the public API reports what the app said, see src/api/core.js).
const toastFns = [];
export const onToast = fn => { toastFns.push(fn); };
// kind (optional): 'ok', 'warn' or 'error' colours the toast's edge; an error stays 5 s. Listeners get only the text.
let tT; export function toast(t, kind) {
  const el = $('#toast'); el.textContent = t; el.classList.add('show');
  if (kind) el.dataset.kind = kind; else delete el.dataset.kind;
  clearTimeout(tT); tT = setTimeout(() => el.classList.remove('show'), kind === 'error' ? 5000 : 2600);
  for (const f of toastFns) { try { f(String(t)); } catch (_) { } }
}
// The dialog takes the focus when it opens (its first field, else its main button), keeps Tab inside it and gives the
// focus back to what had it when it closes. A caller that focuses a field itself after modal() still wins. A dialog
// opened from the right-click menu gives it back to what had the focus before the menu opened (the menu is closed
// by then); when that element is gone or no longer shows, to the element made in its place (same id or library
// entry) or else to the 3D view, never to a hidden or removed node.
let opener = null;
const shows = e => !!e && e.isConnected && !e.closest('[hidden]') && e.getClientRects().length > 0;
const sameAs = o => o.id ? document.getElementById(o.id) : o.dataset && o.dataset.lib ? $$('[data-lib]').find(e => e.dataset.lib === o.dataset.lib && e.tagName === o.tagName && e.className === o.className) : null;
function focusBack(o) {
  const t = [o, o && !o.isConnected && sameAs(o), $('#stage > canvas')].find(shows);
  if (t) try { t.focus({ preventScroll: true }); } catch (_) { }
}
const focusables = () => $$('#mbox input:not([type=hidden]):not([disabled]),#mbox select:not([disabled]),#mbox textarea:not([disabled]),#mbox button:not([disabled]),#mbox a[href],#mbox [tabindex]:not([tabindex="-1"])').filter(e => e.offsetParent !== null || e.getClientRects().length);
export function modal(title, html, btns = [{ t: 'Close', pri: 1 }]) {
  const wasOpen = $('#modal').classList.contains('open'), ae = document.activeElement;
  if (!wasOpen) { const cm = $('#cmenu'), from = cm && cm.contains(ae) ? cm._from : ae; opener = from && from !== document.body && !$('#modal').contains(from) ? from : null; }
  $('#mbox').innerHTML = `<div class="mh" id="mTitle">${esc(title)}</div><div class="mb">${html}</div><div class="mf">${btns.map((b, i) => `<button class="btn${b.pri ? ' pri' : ''}" data-i="${i}"${b.safe ? ' data-safe="1"' : ''}>${esc(b.t)}</button>`).join('')}</div>`;
  $$('#mbox .mf button').forEach(b => b.onclick = () => { const x = btns[+b.dataset.i]; if (x.fn) x.fn(); if (!x.keep) closeModal(); });
  $('#modal').classList.add('open');
  const f = $('#mbox .mb input:not([type=hidden]):not([disabled]):not([readonly]),#mbox .mb select:not([disabled])') || $('#mbox .mf .btn.pri') || $('#mbox .mf button');
  if (f) try { f.focus({ preventScroll: true }); } catch (_) { }
}
export function closeModal() {
  const m = $('#modal'), was = m.classList.contains('open'); m.classList.remove('open');
  const o = opener; opener = null;
  const a = document.activeElement;
  if (was && (o || (a && m.contains(a))) && (!a || a === document.body || m.contains(a) || !shows(a))) focusBack(o);
}

// downloads (same approach as the 2D app)
const inFrame = (() => { try { return self !== top } catch (_) { return true } })();
// In the Claude artifact viewer a page saves files through the downloads capability; elsewhere a plain link does.
let dlNs = null, dlP = null;
function dataBytes(u) { const b = atob(u.split(',')[1]); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++)a[i] = b.charCodeAt(i); return a }
function copyText(t) { try { navigator.clipboard.writeText(t).then(() => toast('Copied', 'ok'), () => toast('Could not copy. Select the text and copy it by hand.', 'error')) } catch (_) { toast('Could not copy', 'error') } }
function showFallback(name, data) {
  if (data.startsWith('data:image')) { modal(name, `<p>If the file does not download, right-click (or press and hold) the image and choose Save image.</p><img src="${data}" alt="Viewport image">`); return }
  modal(name, `<p>If the file does not download, copy the text below and save it as <b>${esc(name)}</b>.</p><textarea readonly>${esc(data)}</textarea>`, [{ t: 'Copy', keep: 1, safe: 1, fn: () => copyText(data) }, { t: 'Close', pri: 1 }]);
}
// The app's own download link: its click is the app's, not the person's (agent.api, ui/agent-hold.js), so it works while
// an agent's batch works (C96). false when something cancelled the click (no file was saved).
function clickLink(url, name) {
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a);
  let ev = null; a.addEventListener('click', e => { ev = e; });
  const h0 = agent.held;
  agent.api++; try { a.click(); } finally { agent.api--; a.remove(); }
  return agent.held === h0 && !(ev && ev.defaultPrevented);
}
export function download(name, data, mime) {
  // the capability answers a moment after the page starts: wait for it (at most 3 s) before falling back to a link
  if (!dlNs && dlP) { const p = dlP; dlP = null; Promise.race([p, new Promise(r => setTimeout(r, 3000))]).then(() => download(name, data, mime)); return }
  if (dlNs) { dlNs.save({ filename: name, data: data.startsWith('data:') ? dataBytes(data) : data }).then(() => toast('Saved ' + name), err => { if (err?.code === 'declined') toast('Save cancelled', 'warn'); else if (err?.code === 'rate_limited') toast('Another save dialog is open. Try again in a moment.'); else if (err?.code === 'host_unavailable') toast('This app cannot save files. Open the page in a browser or on a computer to save ' + name + '.', 'error'); else showFallback(name, data) }); return }
  let went = false;
  try { const url = data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type: mime })); went = clickLink(url, name); } catch (_) { }
  if (!inFrame && went) { toast('Downloaded ' + name); return } showFallback(name, data);
}
// A binary file such as a video. Same routes as download(); the fallback shows the video with a link to save it.
export async function downloadBlob(name, blob) {
  if (!dlNs && dlP) { const p = dlP; dlP = null; await Promise.race([p, new Promise(r => setTimeout(r, 3000))]); }
  const url = (() => { try { return URL.createObjectURL(blob) } catch (_) { return '' } })();
  const fallback = () => {
    if (!url) return toast('This browser could not save ' + name, 'error');
    const vid = /^video\//.test(blob.type) ? `<video src="${url}" controls playsinline style="width:100%;max-height:50vh;background:#000"></video>` : '';
    modal(name, `<p>If the file did not download, use the link below, or right-click (or press and hold) the video and choose Save video.</p>${vid}<p><a href="${url}" download="${esc(name)}">Save ${esc(name)}</a></p>`);
  };
  if (dlNs) {
    try { await dlNs.save({ filename: name, data: new Uint8Array(await blob.arrayBuffer()) }); toast('Saved ' + name); }
    catch (err) { if (err?.code === 'declined') toast('Save cancelled', 'warn'); else if (err?.code === 'rate_limited') toast('Another save dialog is open. Try again in a moment.'); else fallback(); }
    return;
  }
  let went = false;
  try { if (url) went = clickLink(url, name); } catch (_) { }
  if (!inFrame && went) { toast('Downloaded ' + name); return } fallback();
}
export const slug = () => (S.doc.title || 'system').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'system';

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  $('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') closeModal(); });
  // Tab and Shift+Tab go round the dialog's own controls
  $('#modal').addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !$('#modal').classList.contains('open')) return;
    const fs = focusables(); if (!fs.length) return;
    const i = fs.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); fs[fs.length - 1].focus(); } else if (!e.shiftKey && (i === -1 || i === fs.length - 1)) { e.preventDefault(); fs[0].focus(); }
  }); try { const u = window.claude?.use?.('downloads'); if (u) dlP = u.then(x => { dlNs = x; dlP = null }, () => { dlP = null }) } catch (_) { }
}
