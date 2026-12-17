// Equipment library panel: lists presets and handles drag-and-drop onto the canvas.
import { $, esc } from '../core/util.js';
import { addPreset } from '../document/edit.js';
import { PRESETS, TYPES } from '../equipment/catalog.js';
import { groundAt, overCanvas, pick } from '../viewport/pointer.js';

const ICON = {
  conveyor: '<path d="M6 30l34-14 18 8-34 14z"/><path d="M6 30v4l18 8v-4M58 24v4L24 42"/><path d="M14 27l6 3M22 24l6 3M30 21l6 3M38 18l6 3"/><path d="M12 36v8M50 31v8"/>',
  rotary: '<ellipse cx="32" cy="20" rx="22" ry="9"/><path d="M10 20v6c0 5 10 9 22 9s22-4 22-9v-6"/><path d="M16 26v12c0 4 7 7 16 7s16-3 16-7V26"/><path d="M32 20l14-4"/><path d="M44 12a14 6 0 0 1 8 6"/>',
  linear: '<path d="M4 30l40-16 16 6-40 16z"/><path d="M4 30v6l16 6v-6M60 20v6L20 42"/><path d="M22 23l10-4 8 3-10 4z" fill="currentColor" fill-opacity=".25"/><path d="M22 23v5l8 3v-5M40 22v5l-10 4"/>',
  base: '<path d="M8 18l26-8 22 6-26 8z"/><path d="M8 18v3l22 6v-3M56 16v3L30 27"/><path d="M12 21v20M28 26v20M52 19v20M36 15v6"/>',
  post: '<path d="M26 8l6-2 6 2-6 2z"/><path d="M26 8v34l6 2 6-2V8"/><path d="M32 10v34"/><path d="M20 44l12 4 12-4"/>',
  arm: '<path d="M10 26l36-14 10 4-36 14z"/><path d="M10 26v4l10 4v-4M56 16v4L20 34"/>',
  camera: '<path d="M24 8h16v16H24z"/><path d="M28 24h8v8h-8z"/><path d="M32 32L14 50M32 32l18 18M14 50h36" stroke-dasharray="3 3"/>',
  light: '<ellipse cx="32" cy="22" rx="20" ry="8"/><ellipse cx="32" cy="22" rx="11" ry="4"/><path d="M12 22v4c0 4 9 8 20 8s20-4 20-8v-4"/><path d="M18 38l-4 8M32 40v8M46 38l4 8"/>',
  product: '<path d="M14 20l18-7 18 7-18 7z"/><path d="M14 20v16l18 7V27M50 20v16l-18 7"/>',
};
const iconSVG = (t) => `<svg viewBox="0 0 64 52" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${ICON[t]}</svg>`;
export function renderLib() {
  const q = $('#q').value.trim().toLowerCase();
  const cats = [...new Set(Object.values(TYPES).map(t => t.cat))];
  $('#libList').innerHTML = cats.map(cat => {
    const ents = PRESETS.filter(p => TYPES[p.type].cat === cat && (!q || (p.name + ' ' + p.sub + ' ' + (p.brand || '') + ' ' + TYPES[p.type].label).toLowerCase().includes(q)));
    if (!ents.length) return '';
    return `<details class="cat" open><summary><span>${esc(cat)}</span><em>${ents.length}</em></summary>${ents.map(p => `<div class="ent" data-pre="${p.id}" title="Drag into the viewport, or click to add"><div class="ic">${iconSVG(p.type, p.color || TYPES[p.type].color)}</div><div class="tx"><b>${esc(p.name)}</b><small>${esc(p.sub)}</small></div></div>`).join('')}</details>`;
  }).join('') || '<div class="empty">No matching components</div>';
}
let libDrag = null;

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  $('#q').addEventListener('input', renderLib);
  $('#libList').addEventListener('pointerdown', e => {
    const en = e.target.closest('.ent'); if (!en || e.button !== 0) return;
    libDrag = { pr: PRESETS.find(p => p.id === en.dataset.pre), x: e.clientX, y: e.clientY, on: false };
  });
  window.addEventListener('pointermove', e => {
    if (!libDrag) return;
    if (!libDrag.on && Math.hypot(e.clientX - libDrag.x, e.clientY - libDrag.y) > 6) {
      libDrag.on = true; const g = $('#ghost'); g.innerHTML = iconSVG(libDrag.pr.type, libDrag.pr.color || TYPES[libDrag.pr.type].color); g.style.display = 'block';
      document.body.classList.remove('libOpen');
    }
    if (libDrag.on) { const g = $('#ghost'); g.style.left = e.clientX - 32 + 'px'; g.style.top = e.clientY - 26 + 'px'; }
  });
  window.addEventListener('pointerup', e => {
    if (!libDrag) return;
    const d = libDrag; libDrag = null; $('#ghost').style.display = 'none';
    if (!d.on) { if (e.target.closest && e.target.closest('.ent')) { addPreset(d.pr); document.body.classList.remove('libOpen'); } return; }
    if (!overCanvas(e)) return;
    const hit = pick(e);
    addPreset(d.pr, hit ? { hit } : { ground: groundAt(e, 0) });
  });
  window.addEventListener('pointercancel', () => { libDrag = null; $('#ghost').style.display = 'none'; });
}
