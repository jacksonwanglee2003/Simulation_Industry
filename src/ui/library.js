// Equipment library panel: lists presets and handles drag-and-drop onto the canvas.
// On the line it also lists My Components (the Design Library: saved from the Library environment or
// the Assembly) with a category filter, sorting, Edit, Open in Assembly, Rename, Duplicate, Export and
// Delete; in the Library environment it lists the part templates instead, and in the Assembly the
// library components that can go into an assembly.
import { S } from '../core/state.js';
import { KEY, KEYASM, KEYDRAFT, KEYLIB, KEYPART, onStoreFull } from '../core/storage.js';
import { ic } from './icons.js';
import { $, esc } from '../core/util.js';
import { closeDesigner, newComponent, openDesigner } from '../document/designer.js';
import { addPreset } from '../document/edit.js';
import { currentPart, inAsm, insertAgain, insertCurrentPart } from '../document/asm.js';
import { KEYSRC, getSrc, srcReady, srcStats } from '../document/cad-src.js';
import { asmEntry, asmReady, insertLibComponent, openEntryInAssembly, saveAsmToLibrary } from '../document/lib-asm.js';
import { libDelete, libDuplicate, libFile, libGet, libImport, libList, libRename, libSize, libText, libUseSrcs } from '../document/library.js';
import { PRESETS, TYPES } from '../equipment/catalog.js';
import { PART_PRESETS } from '../equipment/sketch.js';
import { groundAt, overCanvas, pick } from '../viewport/pointer.js';
import { showMenu } from './context-menu.js';
import { download, modal, toast } from './dialogs.js';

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
  part: '<path d="M12 22l20-8 20 8-20 8z"/><path d="M12 22v12l20 8V30M52 22v12l-20 8"/><ellipse cx="32" cy="22" rx="6" ry="2.5"/>',
  custom: '<path d="M8 34l26-10 20 7-26 10z"/><path d="M8 34v4l20 7v-4M54 31v4L28 45"/><path d="M24 27l10-4 8 3-10 4z" fill="currentColor" fill-opacity=".25"/><path d="M33 23V10M33 10l-4 4M33 10l4 4"/>',
};
const iconSVG = (t) => `<svg viewBox="0 0 64 52" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${ICON[t] || ICON.part}</svg>`;
const PEN = ic('pen'), BIN = ic('bin'), ASM = ic('assembly'), MORE = '<svg class="i" viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>';
// How My Components is shown: a category ('' all) and the order within each category.
const view = { cat: '', sort: 'name' };
const SORTS = { name: 'Name', newest: 'Newest', size: 'Size', parts: 'Parts' };
export const fmtSize = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} kB` : `${(n / 1048576).toFixed(1)} MB`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// The facts a library row shows: maker and part number, parts, motions, degrees of freedom, size.
export function libFacts(c) {
  const mp = [c.meta && c.meta.maker, c.meta && c.meta.pn].filter(Boolean).join(' ');
  return [mp, plural(c.def.items.length, 'part'), c.def.drivers.length ? plural(c.def.drivers.length, 'motion') : '', Number.isInteger(c.dof) ? `${c.dof} DOF` : '', fmtSize(libSize(c))].filter(Boolean).join(' · ');
}
function sorted(list) {
  const by = { name: (a, b) => a.name.localeCompare(b.name), newest: (a, b) => (b.at || 0) - (a.at || 0) || a.name.localeCompare(b.name),
    size: (a, b) => libSize(b) - libSize(a), parts: (a, b) => b.def.items.length - a.def.items.length || a.name.localeCompare(b.name) }[view.sort] || ((a, b) => a.name.localeCompare(b.name));
  return list.slice().sort(by);
}
const entHTML = (key, id, type, name, sub, extra = '', thumb = '', tip = '') => `<div class="ent${thumb ? ' th' : ''}" data-${key}="${esc(id)}" title="${esc(tip || 'Drag into the viewport, or click to add')}"><div class="ic">${thumb ? `<img src="${esc(thumb)}" alt="">` : iconSVG(type)}</div><div class="tx"><b>${esc(name)}</b><small>${esc(sub)}</small></div>${extra}</div>`;
const catHTML = (cat, ents, extra = '') => `<details class="cat" open><summary><span>${esc(cat)}</span><em>${ents.length}</em></summary>${ents.join('')}${extra}</details>`;

export function renderLib() {
  const q = $('#q').value.trim().toLowerCase(), has = s => !q || s.toLowerCase().includes(q);
  const design = S.mode === 'design', asm = design && S.design && S.design.env === 'asm';
  $('#lib .ph').textContent = asm ? 'Insert Components' : design ? 'Insert Components' : 'Component Library';
  let html;
  if (design) {
    // the part open in the Part environment, a file, and another copy of a part already in the assembly
    const cp = currentPart(), used = new Map();
    for (const i of S.doc.items) if (i.type === 'cad') used.set(i.src, (used.get(i.src) || 0) + 1);
    const act = (k, v, name, sub) => `<div class="ent aent" data-${k}="${esc(v)}" title="Click to insert"><div class="ic">${iconSVG('part')}</div><div class="tx"><b>${esc(name)}</b><small>${esc(sub)}</small></div></div>`;
    const ins = [cp ? act('acur', 1, cp.name, 'The part open in the Part environment') : '', act('afile', 1, 'From a file…', 'A .part.json from the Part environment or a STEP file'),
      asm ? '' : act('aopen', 1, 'Open an assembly…', 'An .asm.json or STEP file, as the whole component')].filter(Boolean);
    const mine = [...used].map(([k, n]) => { const sc = getSrc(k); return sc && has(sc.name) ? act('asrc', k, sc.name, `${n} in the ${asm ? 'assembly' : 'component'} · ${sc.kind === 'step' ? 'STEP file' : 'part file'} · click for another copy`) : ''; }).filter(Boolean);
    html = catHTML('Insert', ins) + (mine.length ? catHTML(asm ? 'Parts in this assembly' : 'Parts in this component', mine) : '');
    if (asm) {
      // library components go into the assembly as their parts and mates (drag in, or click)
      const comps = sorted(libList().filter(c => asmReady(c) && has(libText(c)))).map(c => entHTML('alib', c.id, 'custom', c.name, libFacts(c), '', c.thumb, `${c.name}\nDrag into the assembly, or click to insert its parts and mates`).replace('class="ent', 'class="ent aent'));
      if (comps.length) html += catHTML('My Components', comps);
    }
    if (!asm) {
      // simple parts modeled right here, as before the Part environment
      const ents = PART_PRESETS.filter(p => has(p.name + ' ' + p.sub)).map(p => entHTML('part', p.id, 'part', p.name, p.sub));
      if (ents.length) html += catHTML('Part Templates', ents);
    }
  } else {
    const cats = [...new Set(Object.values(TYPES).filter(t => t.cat !== 'Parts' && t.cat !== 'My Components').map(t => t.cat))];
    html = cats.map(cat => {
      const ents = PRESETS.filter(p => TYPES[p.type].cat === cat && has(p.name + ' ' + p.sub + ' ' + (p.brand || '') + ' ' + TYPES[p.type].label));
      return ents.length ? catHTML(cat, ents.map(p => entHTML('pre', p.id, p.type, p.name, p.sub))) : '';
    }).join('');
    // My Components, one group per category (the category typed in the component's properties)
    const all = libList(), lcats = [...new Set(all.map(c => c.meta && c.meta.cat || ''))].filter(Boolean).sort((a, b) => a.localeCompare(b));
    if (view.cat && !lcats.includes(view.cat)) view.cat = '';
    const mine = sorted(all.filter(c => has(libText(c) + ' my components') && (!view.cat || (c.meta && c.meta.cat || '') === view.cat)));
    const ent = c => entHTML('lib', c.id, 'custom', c.name, libFacts(c),
      `<div class="ub"><button data-ledit="${esc(c.id)}" title="Edit in the Library environment">${PEN}</button>${asmReady(c) ? `<button data-lasm="${esc(c.id)}" title="Open in the Assembly environment">${ASM}</button>` : ''}<button data-lmore="${esc(c.id)}" title="More: Rename, Duplicate, Export, Delete">${MORE}</button><button data-ldel="${esc(c.id)}" title="Delete from the library">${BIN}</button></div>`,
      c.thumb, [c.name, c.meta && c.meta.desc, c.sub + (c.v ? ` · version ${c.v}` : ''), 'Drag into the viewport, or click to add. Right-click for more.'].filter(Boolean).join('\n'));
    const groups = [...new Set(mine.map(c => c.meta && c.meta.cat || ''))].sort((a, b) => !a ? -1 : !b ? 1 : a.localeCompare(b));
    const bar = all.length ? `<div class="libbar"><select id="lCat" title="Show one category" aria-label="Category"><option value="">All categories</option>${lcats.map(k => `<option${k === view.cat ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select><select id="lSort" title="Sort My Components" aria-label="Sort">${Object.entries(SORTS).map(([k, t]) => `<option value="${k}"${k === view.sort ? ' selected' : ''}>${t}</option>`).join('')}</select></div>` : '';
    const act = `<div class="libact"><button class="btn" id="lNew">+ New Component</button>${!all.length ? '<div class="empty" style="padding:0">No components yet. Click New Component to model parts, mate them and give them motion, or Save to Library in the Assembly.</div>' : !mine.length ? '<div class="empty" style="padding:0">No component matches.</div>' : ''}</div>`;
    html = bar + (groups.length ? groups.map((k, i) => catHTML(k ? `My Components · ${k}` : 'My Components', mine.filter(c => (c.meta && c.meta.cat || '') === k).map(ent), i === groups.length - 1 ? act : '')).join('') : catHTML('My Components', [], act)) + html;
  }
  $('#libList').innerHTML = html || '<div class="empty">No matching components</div>';
  $('#libHelp').hidden = design; $('#dsgHelp').hidden = !design || asm;
  const st = srcStats(), ls = $('#lStore');
  if (ls) ls.textContent = st.n ? `Part files kept in this browser: ${st.n} · ${fmtSize(st.bytes)}${st.mode === 'idb' ? '' : st.mode === 'local' ? ' (browser storage, about 5 MB)' : ''}` : '';
}
function delLib(id) {
  const c = libGet(id); if (!c) return;
  modal('Delete component', `<p>Delete <b>${esc(c.name)}</b> from the library? Copies already placed in the line stay as they are.</p>${c.src === 'file' ? '<p>It comes from library/components.json, so it stays hidden in this browser. Export Library and replace that file to remove it for everyone.</p>' : ''}`,
    [{ t: 'Cancel' }, { t: 'Delete', pri: 1, fn: () => { libDelete(id); renderLib(); toast(`Deleted ${c.name} from the library`); } }]);
}
function renameLib(id) {
  const c = libGet(id); if (!c) return;
  const cats = [...new Set(libList().map(x => x.meta && x.meta.cat).filter(Boolean))].sort();
  modal('Rename component', `<div class="r"><label>Name</label><input type="text" id="mLibName" value="${esc(c.name)}"></div><div class="r"><label>Category</label><input type="text" id="mLibCat" list="mLibCats" value="${esc(c.meta && c.meta.cat || '')}"><datalist id="mLibCats">${cats.map(k => `<option value="${esc(k)}">`).join('')}</datalist></div>`,
    [{ t: 'Cancel' }, { t: 'Rename', pri: 1, fn: () => { const e = libRename(id, $('#mLibName').value, $('#mLibCat').value); renderLib(); if (e) toast(`Renamed to ${e.name}`); else if (!$('#mLibName').value.trim()) toast('A component needs a name'); } }]);
  enterOk();
}
function dupLib(id) { const e = libDuplicate(id); renderLib(); if (e) toast(`Added ${e.name} to My Components`); }
function exportLib(id) {
  const c = libGet(id); if (!c) return;
  const f = { app: 'vsim3d', kind: 'component', v: 1, id: c.id, title: c.name, ...c.def, ...(c.meta ? { meta: c.meta } : {}), ...(c.srcs ? { parts: c.srcs } : {}) };
  download((c.name.replace(/[\\/:*?"<>|]+/g, '-') || 'Component') + '.component.json', JSON.stringify(f, null, 1), 'application/json');
}
function libMenu(id, x, y) {
  const c = libGet(id); if (!c) return;
  showMenu(x, y, [{ h: c.name }, { l: 'Edit in Library', sub: 'Mates, motion, properties', fn: () => openDesigner({ lib: id }) },
    { l: 'Open in Assembly', sub: asmReady(c) ? 'Change its parts and mates, then Save to Library' : 'Convert its Part Templates first', dis: !asmReady(c), fn: () => askOpenInAsm(id) },
    '-', { l: 'Rename…', fn: () => renameLib(id) }, { l: 'Duplicate', fn: () => dupLib(id) }, { l: 'Export Component…', sub: '.component.json with its part files', fn: () => exportLib(id) },
    '-', { l: 'Delete…', dan: 1, fn: () => delLib(id) }]);
}
// Open an entry in the Assembly environment; the assembly open there is replaced, so ask first if it has parts.
function askOpenInAsm(id) {
  const c = libGet(id), d = (inAsm() ? S.doc : null) || store0(KEYASM);
  if (!c) return;
  if (!d || !Array.isArray(d.items) || !d.items.length || (d.fromLib && d.fromLib.id === id)) return openEntryInAssembly(id);
  modal('Open in Assembly', `<p>The Assembly environment has <b>${esc(d.title || 'an assembly')}</b> open. Opening <b>${esc(c.name)}</b> replaces it. Save it as an .asm.json first if you want to keep it.</p>`,
    [{ t: 'Cancel' }, { t: `Open ${c.name}`, pri: 1, fn: () => openEntryInAssembly(id) }]);
}
const store0 = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
// Save to Library in the Assembly: name and category, then save (or update the component it came from).
export function saveAsmDialog() {
  if (!inAsm()) return;
  if (!S.doc.items.length) return toast('Insert parts before saving the assembly to the library');
  const prev = asmEntry(), cats = [...new Set(libList().map(x => x.meta && x.meta.cat).filter(Boolean))].sort();
  const name = prev ? prev.name : (S.doc.title || 'Assembly1'), cat = prev && prev.meta && prev.meta.cat || '';
  const go = update => { const e = saveAsmToLibrary({ name: $('#mLibName').value, cat: $('#mLibCat').value, update }); renderLib(); return e; };
  modal('Save Assembly to Library', `<p>Saves the assembly's parts and mates to My Components as one component, ready to drag into the Layout. Add Motion gives its free degrees of freedom motion.</p>
    <div class="r"><label>Name</label><input type="text" id="mLibName" value="${esc(name)}"></div><div class="r"><label>Category</label><input type="text" id="mLibCat" list="mLibCats" value="${esc(cat)}" placeholder="e.g. Grippers"><datalist id="mLibCats">${cats.map(k => `<option value="${esc(k)}">`).join('')}</datalist></div>
    ${prev ? `<p>This assembly was opened from <b>${esc(prev.name)}</b> (version ${prev.v || 1}). <b>Update</b> makes it version ${(prev.v || 1) + 1} and keeps its motions; copies in the Layout can then be updated.</p>` : ''}`,
    prev ? [{ t: 'Cancel' }, { t: 'Save as New', fn: () => go(false) }, { t: `Update ${prev.name}`, pri: 1, fn: () => go(true) }] : [{ t: 'Cancel' }, { t: 'Save', pri: 1, fn: () => go(false) }]);
  enterOk();
}
// In the name and category boxes, Enter is the dialog's main button.
function enterOk() {
  for (const el of document.querySelectorAll('#mbox input')) el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = document.querySelector('#mbox .mf .pri'); if (b) b.click(); } });
  const f = $('#mLibName'); if (f) { f.focus(); f.select && f.select(); }
}
// Browser storage full: say what could not be kept and how to keep it (a dialog the first time, then a toast).
const WHAT = { [KEYSRC]: 'The part files (STEP text and part features) of your assemblies and components', [KEYLIB]: 'The component library', [KEY]: 'The layout', [KEYASM]: 'The assembly', [KEYDRAFT]: 'The component draft', [KEYPART]: 'The part' };
let fullShown = false, fullT = 0;
function storageFull(key) {
  const what = WHAT[key] || 'Some of your work';
  const msg = `${what} could not be kept in this browser: its storage is full. Nothing is lost while this page stays open.`;
  if (!fullShown) {
    fullShown = true;
    modal('Browser storage is full', `<p>${esc(msg)}</p><p>To keep your work: click <b>Export Library</b> (the file carries every component with its part files), save open assemblies and parts as files, or delete library components you no longer use.</p>`,
      [{ t: 'Close' }, { t: 'Export Library', pri: 1, fn: () => exportAll() }]);
  } else if (Date.now() - fullT > 15000) toast(msg);
  fullT = Date.now();
}
// Export Library once the part files kept in IndexedDB have been read.
async function exportAll() {
  await srcReady();
  const f = libFile(); download('components.json', JSON.stringify(f, null, 1), 'application/json');
  toast(`Exported ${f.components.length} components · put the file in library/ and rebuild to load it by default`);
}
let libDrag = null;
const entPreset = en => {
  if (en.dataset.pre) return PRESETS.find(p => p.id === en.dataset.pre);
  if (en.dataset.part) { const p = PART_PRESETS.find(x => x.id === en.dataset.part); return p && { type: 'part', name: p.name, part: p.part }; }
  if (en.dataset.alib) return { type: 'libasm', lib: en.dataset.alib };
  if (en.dataset.lib) { const c = libGet(en.dataset.lib); if (c) libUseSrcs(c); return c && { type: 'custom', name: c.name, def: c.def, lib: c.id, libv: c.v, brand: c.meta && c.meta.maker, model: c.meta && c.meta.pn }; }
  return null;
};

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  $('#q').addEventListener('input', renderLib);
  $('#libList').addEventListener('click', e => {
    const a = e.target.closest('.aent');
    if (a) {
      document.body.classList.remove('libOpen');
      if (a.dataset.acur) return insertCurrentPart();
      if (a.dataset.afile) return $('#fAsmIns').click();
      if (a.dataset.asrc) return insertAgain(a.dataset.asrc);
      if (a.dataset.aopen) return $('#fComp').click();
      if (a.dataset.alib) return insertLibComponent(a.dataset.alib);
    }
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'lNew') return newComponent();
    if (b.dataset.ledit) return openDesigner({ lib: b.dataset.ledit });
    if (b.dataset.lasm) return askOpenInAsm(b.dataset.lasm);
    if (b.dataset.lmore) { const r = b.getBoundingClientRect(); return libMenu(b.dataset.lmore, r.left, r.bottom); }
    if (b.dataset.ldel) return delLib(b.dataset.ldel);
  });
  $('#libList').addEventListener('change', e => {
    if (e.target.id === 'lCat') { view.cat = e.target.value; renderLib(); }
    if (e.target.id === 'lSort') { view.sort = e.target.value; renderLib(); }
  });
  $('#libList').addEventListener('contextmenu', e => {
    const en = e.target.closest('.ent[data-lib]'); if (!en) return;
    e.preventDefault(); libMenu(en.dataset.lib, e.clientX, e.clientY);
  });
  $('#lExport').onclick = () => exportAll();
  const sl = $('#bAsmSaveLib'); if (sl) sl.onclick = () => saveAsmDialog();
  onStoreFull(storageFull);
  // part files kept in IndexedDB arrive a moment after the page opens
  srcReady().then(() => renderLib());
  $('#lImport').onclick = () => $('#fLib').click();
  $('#fLib').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let n = -1; try { n = libImport(JSON.parse(await f.text())); } catch (_) { }
    if (n < 0) return toast('This file is not a component library');
    if (S.mode !== 'design') renderLib();
    toast(`Added ${n} component${n === 1 ? '' : 's'} to My Components`);
  };
  $('#dClose').onclick = closeDesigner;
  $('#libList').addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const en = e.target.closest('.ent'); if (!en || (en.classList.contains('aent') && !en.dataset.alib) || e.button !== 0) return;
    const pr = entPreset(en); if (!pr) return;
    libDrag = { pr, x: e.clientX, y: e.clientY, on: false };
  });
  window.addEventListener('pointermove', e => {
    if (!libDrag) return;
    // the button was let go outside the page: drop the drag instead of leaving the ghost stuck to the cursor
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) { libDrag = null; $('#ghost').style.display = 'none'; return; }
    if (!libDrag.on && Math.hypot(e.clientX - libDrag.x, e.clientY - libDrag.y) > 6) {
      libDrag.on = true; const g = $('#ghost'); g.innerHTML = iconSVG(libDrag.pr.type); g.style.display = 'block';
      document.body.classList.remove('libOpen');
    }
    if (libDrag.on) { const g = $('#ghost'); g.style.left = e.clientX - 32 + 'px'; g.style.top = e.clientY - 26 + 'px'; }
  });
  window.addEventListener('pointerup', e => {
    if (!libDrag) return;
    const d = libDrag; libDrag = null; $('#ghost').style.display = 'none';
    if (d.pr.type === 'libasm') { if (d.on && overCanvas(e)) insertLibComponent(d.pr.lib, { ground: groundAt(e, 0) }); return; } // a click inserts it (the click handler)
    if (!d.on) { if (e.target.closest && e.target.closest('.ent')) { addPreset(d.pr); document.body.classList.remove('libOpen'); } return; }
    if (!overCanvas(e)) return;
    const hit = pick(e);
    addPreset(d.pr, hit ? { hit } : { ground: groundAt(e, 0) });
  });
  window.addEventListener('pointercancel', () => { libDrag = null; $('#ghost').style.display = 'none'; });
  window.addEventListener('blur', () => { if (libDrag) { libDrag = null; $('#ghost').style.display = 'none'; } });
}
