// The Help panel (its labels are English like the rest of the interface, its guide Vietnamese): a drawer on the right (over the Component Library, so the 3D view stays in sight) with the
// topic list, a search box and the topic. F1 or the ? button opens it on the topic of the environment in use
// (Layout, Assembly, Library, Part, a sketch); Esc closes it. The text is in src/help/content.js; the
// 'API cho agent' topic is written from the API's own descriptions (src/api), the same source as docs/API.md.
import { S } from '../core/state.js';
import { $, esc } from '../core/util.js';
import { invalidate } from '../core/redraw.js';
import { REG, CODES } from '../api/core.js';
import { TOPICS, topicFor, topicText } from './content.js';

const st = { open: false, topic: 'start', q: '' };
export const helpOpen = () => st.open;
export const helpTopic = () => st.topic;
// The environment Help opens on: 'sketch' while a sketch is edited in Part.
export function helpContext() {
  if (S.meas && S.mode !== 'part') return 'measure';
  if (S.mode === 'part') return S.pe && S.pe.fi >= 0 ? 'sketch' : 'part';
  if (S.mode === 'design') return S.design && S.design.env === 'asm' ? 'assembly' : 'library';
  return S.pm === 'logic' || S.pm === 'stats' ? 'logic' : 'line';
}

// ---- the API topic, from the registry
const sig = e => `sim.${e.ns}.${e.name}(${(e.meta.params || []).filter(p => !p.name.includes('.')).map(p => p.required ? p.name : p.name + '?').join(', ')})`;
export function apiBlocks() {
  const t = TOPICS.find(x => x.id === 'api'), out = [...t.blocks];
  out.push({ h: 'Mã lỗi (SimError.code)' }, { table: Object.entries(CODES).map(([k, v]) => [`\`${k}\``, v]), head: ['code', 'Nghĩa'] });
  const nss = [...new Set(REG.map(e => e.ns))];
  for (const ns of nss) {
    out.push({ h: `sim.${ns}` });
    for (const e of REG.filter(x => x.ns === ns)) {
      out.push({ fn: e });
    }
  }
  return out;
}

// ---- rendering
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (_, id, l) => `<a href="#help-${id}" data-topic="${id}">${l || esc((TOPICS.find(t => t.id === id) || { title: id }).title)}</a>`);
let copies = [];
function fnHTML(e) {
  const m = e.meta, params = m.params || [];
  const rows = params.map(p => `<tr><td><code>${esc(p.name)}</code></td><td>${esc(p.type)}${p.required ? ' <b>*</b>' : ''}</td><td>${esc(p.desc || '')}${p.default != null ? ` <small>(mặc định ${esc(String(p.default))})</small>` : ''}</td></tr>`).join('');
  const k = copies.push(m.example || '') - 1;
  return `<div class="hfn" id="help-fn-${e.ns}-${e.name}"><div class="hsig"><code>${esc(sig(e))}</code>${m.modes ? `<span class="hmode">${m.modes.map(esc).join(' · ')}</span>` : ''}</div>
    <p>${esc(m.summary)}</p>${rows ? `<table class="htab"><thead><tr><th>Tham số</th><th>Kiểu</th><th>Mô tả</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
    <p class="hret"><b>Trả về:</b> <code>${esc(m.returns || 'nothing')}</code></p>
    ${m.example ? `<div class="hcode"><pre><code>${esc(m.example)}</code></pre><button type="button" class="btn hcopy" data-copy="${k}" title="Copy">Copy</button></div>` : ''}</div>`;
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
// Search: every word must appear in the topic (title, text; the API topic also its functions). Best first.
export function searchTopics(q) {
  const words = String(q || '').toLowerCase().normalize('NFC').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const t of TOPICS) {
    const text = (t.id === 'api' ? topicText(t) + '\n' + REG.map(e => `${sig(e)} ${e.meta.summary}`).join('\n') : topicText(t)).toLowerCase();
    if (!words.every(w => text.includes(w))) continue;
    const title = t.title.toLowerCase(), score = words.reduce((s, w) => s + (title.includes(w) ? 10 : 0) + text.split(w).length - 1, 0);
    const i = text.indexOf(words[0]), line = text.slice(Math.max(0, text.lastIndexOf('\n', i) + 1), (text.indexOf('\n', i) + 1 || text.length + 1) - 1);
    out.push({ id: t.id, title: t.title, score, snippet: line.length > 160 ? line.slice(Math.max(0, line.indexOf(words[0]) - 60), line.indexOf(words[0]) + 100) : line });
  }
  return out.sort((a, b) => b.score - a.score);
}
function render() {
  const el = $('#help'); if (!el) return;
  copies = [];
  const hits = st.q ? searchTopics(st.q) : null, ids = hits ? new Set(hits.map(h => h.id)) : null;
  $('#helpNav').innerHTML = TOPICS.map(t => `<a href="#help-${t.id}" data-topic="${t.id}" class="${t.id === st.topic && !hits ? 'on' : ''}"${ids && !ids.has(t.id) ? ' hidden' : ''}${t.id === st.topic ? ' aria-current="page"' : ''}>${esc(t.title)}</a>`).join('') + (hits && !hits.length ? '<p class="hnone">Không tìm thấy</p>' : '');
  const doc = $('#helpDoc');
  if (hits) {
    const mark = s => { let h = esc(s); for (const w of st.q.toLowerCase().split(/\s+/).filter(Boolean)) h = h.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`); return h; };
    doc.innerHTML = `<h2>Kết quả cho “${esc(st.q)}”</h2>` + (hits.length ? `<ul class="hres">${hits.map(h => `<li><a href="#help-${h.id}" data-topic="${h.id}">${esc(h.title)}</a><small>${mark(h.snippet)}</small></li>`).join('')}</ul>` : '<p>Không có chủ đề nào chứa các từ này. Thử từ khác, ví dụ tên một nút như <b>Mate</b>.</p>');
  } else {
    const t = TOPICS.find(x => x.id === st.topic) || TOPICS[0];
    doc.innerHTML = `<h2 id="helpH">${esc(t.title)}</h2><p class="hsum">${esc(t.summary)}</p>` + blocksOf(t.id).map(blockHTML).join('');
  }
  doc.dataset.shown = hits ? '' : st.topic;
}
export function openHelp(topic) {
  const el = $('#help'); if (!el) return false;
  if (topic && !TOPICS.some(t => t.id === topic)) return false;
  st.topic = topic || topicFor(helpContext()); st.q = ''; $('#helpQ').value = '';
  st.open = true; el.hidden = false; document.body.classList.add('helpOpen'); $('#bHelp').classList.add('on'); $('#bHelp').setAttribute('aria-expanded', 'true');
  render(); $('#helpDoc').scrollTop = 0; invalidate();
  try { $('#helpQ').focus({ preventScroll: true }); } catch (_) { }
  return true;
}
export function showTopic(id) { if (!TOPICS.some(t => t.id === id)) return false; st.topic = id; st.q = ''; $('#helpQ').value = ''; render(); $('#helpDoc').scrollTop = 0; return true; }
export function searchHelp(q) { st.q = String(q || '').trim(); $('#helpQ').value = st.q; render(); return searchTopics(st.q); }
export function closeHelp() {
  const el = $('#help'); if (!el || !st.open) return false;
  st.open = false; el.hidden = true; document.body.classList.remove('helpOpen');
  // the guide is Vietnamese; closed, the panel keeps none of it in the page (the app's own labels are English)
  $('#helpNav').innerHTML = ''; $('#helpDoc').innerHTML = ''; $('#bHelp').classList.remove('on'); $('#bHelp').setAttribute('aria-expanded', 'false');
  invalidate(); try { $('#bHelp').focus({ preventScroll: true }); } catch (_) { }
  return true;
}
export const toggleHelp = () => st.open ? closeHelp() : openHelp();

export function init() {
  document.body.insertAdjacentHTML('beforeend', `<aside id="help" role="dialog" aria-modal="false" aria-labelledby="helpTitle" hidden>
  <div class="hh"><b id="helpTitle">Help</b><input type="search" id="helpQ" placeholder="Search Help…" aria-label="Search Help" autocomplete="off"><button type="button" class="hx" id="helpClose" title="Close (Esc)" aria-label="Close Help">×</button></div>
  <div class="hbody"><nav id="helpNav" aria-label="Help topics"></nav><article id="helpDoc" tabindex="-1"></article></div></aside>`);
  const el = $('#help');
  $('#bHelp').onclick = () => toggleHelp();
  $('#helpClose').onclick = () => closeHelp();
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
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (st.q) { st.q = ''; $('#helpQ').value = ''; render(); } else closeHelp(); } });
}
