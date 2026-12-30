// The Help panel (its labels are English like the rest of the interface, its guide Vietnamese): a drawer on the right (over the Component Library, so the 3D view stays in sight) with the
// topic list, a search box and the topic. F1 or the ? button opens it on the topic of the environment in use
// (Layout, Assembly, Library, Part, a sketch, the Program dock); Esc closes it. The text is in src/help/content.js; the
// 'API cho agent' topic is written from the API's own descriptions (src/api), the same source as docs/API.md.
import { S } from '../core/state.js';
import { $, esc } from '../core/util.js';
import { invalidate } from '../core/redraw.js';
import { REG, CODES } from '../api/core.js';
import { CONVENTIONS, PLACEMENT, equipmentTables } from '../api/conventions.js';
import { TOPICS, topicFor, topicText } from './content.js';

// back / fwd: the topics shown before (Back) and after (Forward), as a browser's history
const st = { open: false, topic: 'start', q: '', back: [], fwd: [] };
export const helpOpen = () => st.open;
export const helpTopic = () => st.topic;
// The environment Help opens on: 'sketch' while a sketch is edited in Part.
export function helpContext() {
  if (S.mate && S.mode !== 'part') return 'mate';
  if (S.meas && S.mode !== 'part') return 'measure';
  if (S.mode === 'part') return S.pe && S.pe.fi >= 0 ? 'sketch' : 'part';
  if (S.mode === 'design') return S.design && S.design.env === 'asm' ? 'assembly' : 'library';
  // the Program dock, open and with the focus in it (F1 there opens the Program topic)
  const ae = document.activeElement;
  if (document.body.classList.contains('dockOpen') && ae && ae.closest && ae.closest('#dock')) return 'prog';
  return S.pm === 'logic' || S.pm === 'stats' ? 'logic' : 'line';
}

// ---- the API topic, from the registry
const sig = e => `${e.ns ? `sim.${e.ns}.` : 'sim.'}${e.name}(${(e.meta.params || []).filter(p => !p.name.includes('.')).map(p => p.required ? p.name : p.name + '?').join(', ')})`;
export function apiBlocks() {
  const t = TOPICS.find(x => x.id === 'api'), out = [...t.blocks];
  out.push({ h: 'Quy ước của API (conventions)' }, { ul: CONVENTIONS.map(([t, x]) => `**${t}.** ${x}`) });
  out.push({ h: 'Mã lỗi (SimError.code)' }, { table: Object.entries(CODES).map(([k, v]) => [`\`${k}\``, k === 'BUSY' ? 'true' : 'false', v]), head: ['code', 'details.retry', 'Nghĩa'] });
  out.push({ h: 'Đặt thiết bị (placing equipment)' }, { p: 'Khung tọa độ, `opts.on`, băng tải, camera (ống kính dưới gốc 100 mm), Photo Eye, Reject Pusher và thời điểm của Line Logic (xem thêm [[line]]):' }, { ul: PLACEMENT.map(([t, x]) => `**${t}.** ${x}`) });
  const fnOf = n => REG.find(e => e.ns === 'line' && e.name === n).fn, eq = equipmentTables(fnOf('types')(), fnOf('presets')());
  out.push({ h: 'Preset và tham số (sim.line.presets / types)' }, { table: eq.presets.rows, head: eq.presets.head }, { table: eq.types.rows, head: eq.types.head });
  const nss = [...new Set(REG.map(e => e.ns))];
  for (const ns of nss) {
    out.push({ h: ns ? `sim.${ns}` : 'sim (top level)' });
    for (const e of REG.filter(x => x.ns === ns)) out.push({ fn: e, text: fnText(e) });
  }
  return out;
}
// One function as the panel shows it (fnHTML draws these parts; fnText is the same in words, for
// sim.help.topic('api').text and the search): signature, modes, summary, the parameter table, returns, example.
const PARAM_HEAD = ['Tham số', 'Kiểu', 'Mô tả'];
function fnParts(e) {
  const m = e.meta;
  return { sig: sig(e), modes: m.modes || null, summary: m.summary, rows: (m.params || []).map(p => ({ name: p.name, type: p.type, required: !!p.required, desc: p.desc || '', def: p.default != null ? String(p.default) : null })),
    returns: m.returns || 'nothing', example: m.example || '' };
}
function fnText(e) {
  const f = fnParts(e), L = [`${f.sig}: ${f.summary}`];
  if (f.modes) L.push(f.modes.join(' · '));
  if (f.rows.length) { L.push(PARAM_HEAD.join(' · ')); for (const r of f.rows) L.push(`${r.name} · ${r.type}${r.required ? ' *' : ''} · ${r.desc}${r.def != null ? ` (mặc định ${r.def})` : ''}`); }
  L.push(`Trả về: ${f.returns}`);
  if (f.example) L.push(f.example);
  return L.join('\n');
}

// ---- rendering
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (_, id, l) => `<a href="#help-${id}" data-topic="${id}">${l || esc((TOPICS.find(t => t.id === id) || { title: id }).title)}</a>`);
let copies = [];
function fnHTML(e) {
  const f = fnParts(e);
  const rows = f.rows.map(r => `<tr><td><code>${esc(r.name)}</code></td><td>${esc(r.type)}${r.required ? ' <b>*</b>' : ''}</td><td>${esc(r.desc)}${r.def != null ? ` <small>(mặc định ${esc(r.def)})</small>` : ''}</td></tr>`).join('');
  const k = copies.push(f.example) - 1;
  return `<div class="hfn" id="help-fn-${e.ns || 'sim'}-${e.name}"><div class="hsig"><code>${esc(f.sig)}</code>${f.modes ? `<span class="hmode">${f.modes.map(esc).join(' · ')}</span>` : ''}</div>
    <p>${esc(f.summary)}</p>${rows ? `<table class="htab"><thead><tr>${PARAM_HEAD.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>` : ''}
    <p class="hret"><b>Trả về:</b> <code>${esc(f.returns)}</code></p>
    ${f.example ? `<div class="hcode"><pre><code>${esc(f.example)}</code></pre><button type="button" class="btn hcopy" data-copy="${k}" title="Copy">Copy</button></div>` : ''}</div>`;
}
function blockHTML(b) {
  if (b.h) return `<h3>${inline(b.h)}</h3>`;
  if (b.p) return `<p>${inline(b.p)}</p>`;
  if (b.note) return `<p class="hnote">${inline(b.note)}</p>`;
  if (b.ul) return `<ul>${b.ul.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`;
  if (b.ol) return `<ol>${b.ol.map(x => `<li>${inline(x)}</li>`).join('')}</ol>`;
  if (b.table) return `<table class="htab">${b.head ? `<thead><tr>${b.head.map(h => `<th>${inline(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.table.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  if (b.code) { const k = copies.push(b.code) - 1; return `<div class="hcode"><pre><code>${esc(b.code)}</code></pre><button type="button" class="btn hcopy" data-copy="${k}" title="Copy">Copy</button></div>`; }
  if (b.fn) return fnHTML(b.fn);
  return '';
}
const blocksOf = id => id === 'api' ? apiBlocks() : (TOPICS.find(t => t.id === id) || TOPICS[0]).blocks;
// ---- search
// Text folded for search: lower case, Vietnamese diacritics taken off (đ → d), so "lap rap" finds "lắp ráp".
// map[i] is the index in the original text of folded character i (for snippets in the original case).
export function fold(s) {
  let out = ''; const map = [];
  for (let i = 0; i < s.length; i++) {
    const f = s[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
    for (const c of f) { out += c; map.push(i); }
  }
  return { text: out, map };
}
const esc$ = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A word of the query matches at the start of a word of the text; a short one (up to 3 letters) only as a
// whole word, so "bac" does not find "back" and "tu" does not find "tuning".
const wordRe = w => new RegExp(`(?<![\\p{L}\\p{N}])${esc$(w)}${w.length <= 3 ? '(?![\\p{L}\\p{N}])' : ''}`, 'gu');
const wholeRe = w => new RegExp(`(?<![\\p{L}\\p{N}])${esc$(w)}(?![\\p{L}\\p{N}])`, 'gu');
// The text of a topic as the panel shows it (the API topic with its conventions, errors, placing, presets and functions):
// what sim.help.topic(id).text gives and what search looks through.
export const helpText = t => t.id === 'api' ? topicText({ ...t, blocks: apiBlocks() }) : topicText(t);
const topicSearchText = helpText;
const index = new Map();
const indexed = t => { let x = index.get(t.id); if (!x) { const raw = topicSearchText(t); x = { raw, ...fold(raw), title: fold(t.title).text, heads: t.blocks.filter(b => b.h).map(b => fold(b.h).text).join('\n') }; index.set(t.id, x); } return x; };
// Search: every word must appear in the topic (title, text; the API topic also its functions). The user
// topics come first: a word in the title or a heading counts most, then how often it appears (capped), and
// the API reference ranks after them unless the query looks like code (sim.…, a call). Best first.
export function searchTopics(q) {
  const words = fold(String(q || '').normalize('NFC')).text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const code = /\bsim\.|\(|\w\.\w+\(/.test(String(q)), phrase = words.join(' '), out = [];
  for (const t of TOPICS) {
    const x = indexed(t), res = words.map(wordRe);
    if (!res.every(re => { re.lastIndex = 0; return re.test(x.text); })) continue;
    let score = 0;
    words.forEach((w, k) => {
      const re = res[k]; re.lastIndex = 0;
      const n = (x.text.match(re) || []).length;
      re.lastIndex = 0; const inTitle = re.test(x.title); re.lastIndex = 0; const inHead = re.test(x.heads);
      score += (inTitle ? 20 : 0) + (inHead ? 6 : 0) + Math.min(n, 5);
    });
    if (words.length > 1 && x.text.includes(phrase)) score += 15; // the words together, as typed
    if (t.id === 'api' && !code) score -= 100;
    // the snippet: where the words stand together as typed, a whole word before a word that only starts with it
    // ("Ctrl+S" finds the line of Ctrl+S, not Ctrl+Shift), else the first word
    const together = words.length > 1 && x.text.includes(phrase), lead = together ? phrase : words[0];
    let m = null;
    for (const re0 of [wholeRe(lead), wordRe(lead)]) { re0.lastIndex = 0; m = re0.exec(x.text); if (m) break; }
    const fi = m ? m.index : 0, i = x.map[fi] ?? 0, raw = x.raw;
    const a = raw.lastIndexOf('\n', i) + 1, b = raw.indexOf('\n', i) < 0 ? raw.length : raw.indexOf('\n', i), line = raw.slice(a, b);
    const at = i - a, snippet = line.length > 160 ? (at > 60 ? '…' : '') + line.slice(Math.max(0, at - 60), at + 100) + (at + 100 < line.length ? '…' : '') : line;
    out.push({ id: t.id, title: t.title, score, snippet });
  }
  // when some topics have the words together (a phrase like "bậc tự do"), only those are shown
  const together = words.length > 1 ? out.filter(h => indexed(TOPICS.find(t => t.id === h.id)).text.includes(phrase)) : [];
  return (together.length ? together : out).sort((a, b) => b.score - a.score).map(({ id, title, snippet }) => ({ id, title, snippet }));
}
function render() {
  const el = $('#help'); if (!el) return;
  copies = [];
  const hits = st.q ? searchTopics(st.q) : null, ids = hits ? new Set(hits.map(h => h.id)) : null;
  $('#helpNav').innerHTML = TOPICS.map(t => `<a href="#help-${t.id}" data-topic="${t.id}" class="${t.id === st.topic && !hits ? 'on' : ''}"${ids && !ids.has(t.id) ? ' hidden' : ''}${t.id === st.topic ? ' aria-current="page"' : ''}>${esc(t.title)}</a>`).join('') + (hits && !hits.length ? '<p class="hnone">Không tìm thấy</p>' : '');
  const doc = $('#helpDoc');
  if (hits) {
    // highlight the query words in the snippet, found on the folded text (so "lap" marks "lắp")
    const mark = s => {
      const f = fold(s), spans = [];
      for (const w of fold(st.q).text.split(/\s+/).filter(Boolean)) { const re = wordRe(w); let m; while ((m = re.exec(f.text))) { spans.push([f.map[m.index], f.map[m.index + m[0].length - 1] + 1]); if (!m[0].length) re.lastIndex++; } }
      spans.sort((a, b) => a[0] - b[0]); let h = '', at = 0;
      for (const [a, b] of spans) { if (a < at) continue; h += esc(s.slice(at, a)) + `<mark>${esc(s.slice(a, b))}</mark>`; at = b; }
      return h + esc(s.slice(at));
    };
    doc.innerHTML = `<h2>Kết quả cho “${esc(st.q)}”</h2>` + (hits.length ? `<ul class="hres">${hits.map(h => `<li><a href="#help-${h.id}" data-topic="${h.id}">${esc(h.title)}</a><small>${mark(h.snippet)}</small></li>`).join('')}</ul>` : '<p>Không có chủ đề nào chứa các từ này. Thử từ khác, ví dụ tên một nút như <b>Mate</b>.</p>');
  } else {
    const t = TOPICS.find(x => x.id === st.topic) || TOPICS[0];
    doc.innerHTML = `<h2 id="helpH">${esc(t.title)}</h2><p class="hsum">${esc(t.summary)}</p>` + blocksOf(t.id).map(blockHTML).join('');
  }
  doc.dataset.shown = hits ? '' : st.topic;
}
function navState() {
  const b = $('#helpBack'), f = $('#helpFwd'); if (!b) return;
  b.disabled = !st.back.length; f.disabled = !st.fwd.length;
  b.title = st.back.length ? `Back to ${(TOPICS.find(t => t.id === st.back[st.back.length - 1]) || {}).title} (Alt+←)` : 'Back (Alt+←)';
  f.title = st.fwd.length ? `Forward to ${(TOPICS.find(t => t.id === st.fwd[st.fwd.length - 1]) || {}).title} (Alt+→)` : 'Forward (Alt+→)';
}
// Back / Forward through the topics shown, as a browser does
export function helpBack(fwd) {
  const from = fwd ? st.fwd : st.back, to = fwd ? st.back : st.fwd;
  if (!st.open || !from.length) return false;
  to.push(st.topic); st.topic = from.pop(); st.q = ''; $('#helpQ').value = '';
  render(); $('#helpDoc').scrollTop = 0; navState(); return true;
}
export const helpHistory = () => ({ back: st.back.slice(), forward: st.fwd.slice() });
export function openHelp(topic) {
  const el = $('#help'); if (!el) return false;
  if (topic && !TOPICS.some(t => t.id === topic)) return false;
  st.topic = topic || topicFor(helpContext()); st.q = ''; $('#helpQ').value = ''; st.back = []; st.fwd = [];
  st.open = true; el.hidden = false; document.body.classList.add('helpOpen'); $('#bHelp').classList.add('on'); $('#bHelp').setAttribute('aria-expanded', 'true');
  render(); navState(); $('#helpDoc').scrollTop = 0; invalidate();
  try { $('#helpQ').focus({ preventScroll: true }); } catch (_) { }
  return true;
}
export function showTopic(id) {
  if (!TOPICS.some(t => t.id === id)) return false;
  if (id !== st.topic || st.q) { if (id !== st.topic) { st.back.push(st.topic); if (st.back.length > 50) st.back.shift(); st.fwd = []; } }
  st.topic = id; st.q = ''; $('#helpQ').value = ''; render(); navState(); $('#helpDoc').scrollTop = 0; return true;
}
export function searchHelp(q) { st.q = String(q || '').trim(); $('#helpQ').value = st.q; render(); return searchTopics(st.q); }
export function closeHelp() {
  const el = $('#help'); if (!el || !st.open) return false;
  // Back / Forward belong to the open panel: closed, it keeps no history (help.state() lists none, help.back() does nothing)
  st.open = false; st.back = []; st.fwd = []; el.hidden = true; document.body.classList.remove('helpOpen');
  // the guide is Vietnamese; closed, the panel keeps none of it in the page (the app's own labels are English)
  $('#helpNav').innerHTML = ''; $('#helpDoc').innerHTML = ''; $('#bHelp').classList.remove('on'); $('#bHelp').setAttribute('aria-expanded', 'false');
  invalidate(); try { $('#bHelp').focus({ preventScroll: true }); } catch (_) { }
  return true;
}
export const toggleHelp = () => st.open ? closeHelp() : openHelp();

export function init() {
  document.body.insertAdjacentHTML('beforeend', `<aside id="help" role="dialog" aria-modal="false" aria-labelledby="helpTitle" hidden>
  <div class="hh"><button type="button" class="hx hnav" id="helpBack" title="Back (Alt+←)" aria-label="Back" disabled>‹</button><button type="button" class="hx hnav" id="helpFwd" title="Forward (Alt+→)" aria-label="Forward" disabled>›</button><b id="helpTitle">Help</b><input type="search" id="helpQ" placeholder="Search Help…" aria-label="Search Help" autocomplete="off"><button type="button" class="hx" id="helpClose" title="Close (Esc)" aria-label="Close Help">×</button></div>
  <div class="hbody"><nav id="helpNav" aria-label="Help topics" lang="vi"></nav><article id="helpDoc" tabindex="-1" lang="vi"></article></div></aside>`);
  const el = $('#help');
  $('#bHelp').onclick = () => toggleHelp();
  $('#helpClose').onclick = () => closeHelp();
  $('#helpBack').onclick = () => helpBack(false);
  $('#helpFwd').onclick = () => helpBack(true);
  $('#helpQ').addEventListener('input', e => { st.q = e.target.value.trim(); render(); });
  el.addEventListener('click', e => {
    const a = e.target.closest('[data-topic]'); if (a) { e.preventDefault(); showTopic(a.dataset.topic); $('#helpDoc').focus({ preventScroll: true }); return; }
    const c = e.target.closest('[data-copy]');
    if (c) {
      const text = copies[+c.dataset.copy] || '';
      const done = ok => { c.textContent = ok ? 'Copied' : 'Select and copy'; setTimeout(() => { c.textContent = 'Copy'; }, 1500); };
      try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch (_) { done(false); }
    }
  });
  // Esc closes from inside the panel too (the search box and the links have the focus there)
  el.addEventListener('keydown', e => {
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); helpBack(e.key === 'ArrowRight'); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (st.q) { st.q = ''; $('#helpQ').value = ''; render(); } else closeHelp(); } });
}
