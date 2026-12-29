// Equipment library panel: lists presets and handles drag-and-drop onto the canvas.
// On the line it also lists My Components (the Design Library: saved from the Library environment or
// the Assembly) with a category filter, sorting, Edit, Open in Assembly, Rename, Duplicate, Export and
// Delete; in the Library environment it lists the part templates instead, and in the Assembly the
// library components that can go into an assembly.
import { S, run } from '../core/state.js';
import { KEY, KEYASM, KEYDRAFT, KEYLIB, KEYPART, onStoreFull } from '../core/storage.js';
import { ic } from './icons.js';
import { $, esc } from '../core/util.js';
import { closeDesigner, newComponent, openDesigner } from '../document/designer.js';
import { addPreset } from '../document/edit.js';
import { currentPart, inAsm, insertAgain, insertCurrentPart } from '../document/asm.js';
import { KEYSRC, cleanSrcs, getSrc, srcReady, srcStats, unusedSrcs } from '../document/cad-src.js';
import { asmEntry, asmReady, insertLibComponent, libUpdateOf, openEntryInAssembly, saveAsmToLibrary, updateSubFromLib } from '../document/lib-asm.js';
import { subById, subLabel } from '../mates/sub.js';
import { libDelete, libDeleteMany, libDuplicate, libEditProps, libFav, libFile, libGet, libImportApply, libImportPlan, libList, libMissing, libReady, libRename, libRevert, libSaved, libSize, libStats, libText, libToggleFav, libUseSrcs, libVersions, linePack, missingNote } from '../document/library.js';
import { loadDoc, persist, pushUndo } from '../document/lifecycle.js';
import { locked } from '../document/query.js';
import { resetSim } from '../document/playback.js';
import { fixItem } from '../equipment/catalog.js';
import { fixMates } from '../mates/solver.js';
import { mateCancel } from './mate-manager.js';
import { ui } from './ribbon.js';
import { PRESETS, TYPES } from '../equipment/catalog.js';
import { PART_PRESETS } from '../equipment/sketch.js';
import { logicOf } from '../simulation/logic.js';
import { groundAt, overCanvas, pick } from '../viewport/pointer.js';
import { showMenu } from './context-menu.js';
import { download, modal, slug, toast } from './dialogs.js';
import { held } from './agent-hold.js';

const ICON = {
  conveyor: '<path d="M6 30l34-14 18 8-34 14z"/><path d="M6 30v4l18 8v-4M58 24v4L24 42"/><path d="M14 27l6 3M22 24l6 3M30 21l6 3M38 18l6 3"/><path d="M12 36v8M50 31v8"/>',
  rotary: '<ellipse cx="32" cy="20" rx="22" ry="9"/><path d="M10 20v6c0 5 10 9 22 9s22-4 22-9v-6"/><path d="M16 26v12c0 4 7 7 16 7s16-3 16-7V26"/><path d="M32 20l14-4"/><path d="M44 12a14 6 0 0 1 8 6"/>',
  linear: '<path d="M4 30l40-16 16 6-40 16z"/><path d="M4 30v6l16 6v-6M60 20v6L20 42"/><path d="M22 23l10-4 8 3-10 4z" fill="currentColor" fill-opacity=".25"/><path d="M22 23v5l8 3v-5M40 22v5l-10 4"/>',
  base: '<path d="M8 18l26-8 22 6-26 8z"/><path d="M8 18v3l22 6v-3M56 16v3L30 27"/><path d="M12 21v20M28 26v20M52 19v20M36 15v6"/>',
  post: '<path d="M26 8l6-2 6 2-6 2z"/><path d="M26 8v34l6 2 6-2V8"/><path d="M32 10v34"/><path d="M20 44l12 4 12-4"/>',
  arm: '<path d="M10 26l36-14 10 4-36 14z"/><path d="M10 26v4l10 4v-4M56 16v4L20 34"/>',
  camera: '<path d="M24 8h16v16H24z"/><path d="M28 24h8v8h-8z"/><path d="M32 32L14 50M32 32l18 18M14 50h36" stroke-dasharray="3 3"/>',
  light: '<ellipse cx="32" cy="22" rx="20" ry="8"/><ellipse cx="32" cy="22" rx="11" ry="4"/><path d="M12 22v4c0 4 9 8 20 8s20-4 20-8v-4"/><path d="M18 38l-4 8M32 40v8M46 38l4 8"/>',
  sensor: '<path d="M8 22h8v14H8z"/><path d="M48 23h4v12h-4z"/><path d="M16 29h32" stroke-dasharray="4 3"/><path d="M12 36v8M50 35v9"/><circle cx="12" cy="26" r="1.5" fill="currentColor"/>',
  pusher: '<path d="M6 22h26v14H6z"/><path d="M32 27h12v4H32"/><path d="M44 18h4v22h-4z" fill="currentColor" fill-opacity=".25"/><path d="M52 24l6 5-6 5"/><path d="M10 36v8M28 36v8"/>',
  product: '<path d="M14 20l18-7 18 7-18 7z"/><path d="M14 20v16l18 7V27M50 20v16l-18 7"/>',
  part: '<path d="M12 22l20-8 20 8-20 8z"/><path d="M12 22v12l20 8V30M52 22v12l-20 8"/><ellipse cx="32" cy="22" rx="6" ry="2.5"/>',
  custom: '<path d="M8 34l26-10 20 7-26 10z"/><path d="M8 34v4l20 7v-4M54 31v4L28 45"/><path d="M24 27l10-4 8 3-10 4z" fill="currentColor" fill-opacity=".25"/><path d="M33 23V10M33 10l-4 4M33 10l4 4"/>',
};
const iconSVG = (t) => `<svg viewBox="0 0 64 52" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${ICON[t] || ICON.part}</svg>`;
const PEN = ic('pen'), BIN = ic('bin'), ASM = ic('assembly'), MORE = '<svg class="i" viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>';
// How My Components is shown: a category ('' all) and the order within each category.
// grid: bigger pictures in a grid instead of the list; pick: the select mode (several at once) and what is selected.
const view = { cat: '', sort: 'name', grid: false, pick: false };
const picked = new Set();
const FAV = '\u2605 Favourites';
const SORTS = { name: 'Name', newest: 'Newest', size: 'Size', parts: 'Parts' };
export const fmtSize = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} kB` : `${(n / 1048576).toFixed(1)} MB`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// The facts a library row shows: maker and part number, parts, motions, degrees of freedom, size.
export function libFacts(c) {
  const mp = [c.meta && c.meta.maker, c.meta && c.meta.pn].filter(Boolean).join(' ');
  return [libMissing(c).length ? '\u26a0 Part files missing' : '', mp, plural(c.def.items.length, 'part'), c.def.drivers.length ? plural(c.def.drivers.length, 'motion') : '', Number.isInteger(c.dof) ? `${c.dof} DOF` : '', fmtSize(libSize(c))].filter(Boolean).join(' · ');
}
const favFirst = list => list.filter(c => libFav(c.id)).concat(list.filter(c => !libFav(c.id)));
function sorted(list) {
  const by = { name: (a, b) => a.name.localeCompare(b.name), newest: (a, b) => (b.at || 0) - (a.at || 0) || a.name.localeCompare(b.name),
    size: (a, b) => libSize(b) - libSize(a), parts: (a, b) => b.def.items.length - a.def.items.length || a.name.localeCompare(b.name) }[view.sort] || ((a, b) => a.name.localeCompare(b.name));
  return list.slice().sort(by);
}
// The note a component whose part files this browser does not have shows (its parts cannot be built).
const missTip = c => { const m = libMissing(c); return m.length ? `\u26a0 ${missingNote(m, c).replace(/^its/, 'Its')} ${m.length === 1 ? 'is' : 'are'} not in this browser, so it cannot be built (they were not kept, as when the storage was full). Import its component or library file again.` : ''; };
// Placing such a component in the line: it goes in, but says why it shows no parts.
const warnMiss = id => { const c = libGet(id); if (c && libMissing(c).length) toast(`Placed ${c.name}, but ${missingNote(libMissing(c), c)} ${libMissing(c).length === 1 ? 'is' : 'are'} not in this browser, so its parts cannot be built. Import its component or library file again.`); };
const entHTML = (key, id, type, name, sub, extra = '', thumb = '', tip = '') => `<div class="ent${thumb ? ' th' : ''}" data-${key}="${esc(id)}" title="${esc(tip || 'Drag into the viewport, or click to add')}" tabindex="0" role="button"><div class="ic">${thumb ? `<img src="${esc(thumb)}" alt="">` : iconSVG(type)}</div><div class="tx"><b>${esc(name)}</b><small>${esc(sub)}</small></div>${extra}</div>`;
const catHTML = (cat, ents, extra = '', n = ents.length) => `<details class="cat" open><summary><span>${esc(cat)}</span><em>${n}</em></summary>${ents.join('')}${extra}</details>`;
// Line presets: the sub-group they show under (the preset's group, else its type's), the words the search looks
// through (name, sub text, maker and model, type, group and the preset's tags, English and Vietnamese), the icon
// (the preset's own, else its type's) and the tooltip (name, maker and model, sub text, a one-line use hint).
export const preGroup = p => p.group || (TYPES[p.type] && TYPES[p.type].grp) || '';
const preText = p => [p.name, p.sub, p.brand, p.model, TYPES[p.type].label, preGroup(p), p.tags].filter(Boolean).join(' ');
export const preIcon = p => p.icon || p.type;
const preTip = p => [p.name + (p.brand || p.model ? ` · ${[p.brand, p.model].filter(Boolean).join(' ')}` : ''), p.sub, p.hint, 'Drag into the viewport, or click to add'].filter(Boolean).join('\n');
// Search without accents too ("giac hut" finds "giác hút"), case-insensitive.
export const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

export function renderLib() {
  const q = $('#q').value.trim().toLowerCase(), has = s => !q || s.toLowerCase().includes(q);
  const design = S.mode === 'design', asm = design && S.design && S.design.env === 'asm';
  $('#lib .ph').textContent = asm ? 'Insert Components' : design ? 'Insert Components' : 'Component Library';
  let html;
  if (design) {
    // the part open in the Part environment, a file, and another copy of a part already in the assembly
    const cp = currentPart(), used = new Map();
    for (const i of S.doc.items) if (i.type === 'cad') used.set(i.src, (used.get(i.src) || 0) + 1);
    const act = (k, v, name, sub) => `<div class="ent aent" data-${k}="${esc(v)}" title="Click to insert" tabindex="0" role="button"><div class="ic">${iconSVG('part')}</div><div class="tx"><b>${esc(name)}</b><small>${esc(sub)}</small></div></div>`;
    const ins = [cp ? act('acur', 1, cp.name, 'The part open in the Part environment') : '', act('afile', 1, 'From a file…', 'A .part.json from the Part environment or a STEP file'),
      asm ? '' : act('aopen', 1, 'Open an assembly…', 'An .asm.json or STEP file, as the whole component')].filter(Boolean);
    const mine = [...used].map(([k, n]) => { const sc = getSrc(k); return sc && has(sc.name) ? act('asrc', k, sc.name, `${n} in the ${asm ? 'assembly' : 'component'} · ${sc.kind === 'step' ? 'STEP file' : 'part file'} · click for another copy`) : ''; }).filter(Boolean);
    html = catHTML('Insert', ins) + (mine.length ? catHTML(asm ? 'Parts in this assembly' : 'Parts in this component', mine) : '');
    if (asm) {
      // library components go into the assembly as their parts and mates (drag in, or click)
      // searched by name, description, tags, maker and part number; favourites first
      const comps = favFirst(sorted(libList().filter(c => asmReady(c) && has(libText(c))))).map(c => entHTML('alib', c.id, 'custom', (libFav(c.id) ? '\u2605 ' : '') + c.name, libFacts(c), '', c.thumb, [c.name, c.meta && c.meta.desc, c.meta && c.meta.tags ? 'Tags: ' + c.meta.tags : '', missTip(c), 'Drag into the assembly, or click to insert it as a sub-assembly'].filter(Boolean).join('\n')).replace('class="ent', 'class="ent aent'));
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
      const ents = PRESETS.filter(p => TYPES[p.type].cat === cat && (!q || fold(preText(p)).includes(fold(q))));
      // presets with a group show under a small sub-heading (Cameras, Lighting; Frame and Profiles...), the groups in
      // the order they first come in the catalog; a category without groups shows its presets as before
      const groups = [...new Set(ents.map(preGroup))];
      const rows = groups.flatMap(gr => [gr ? `<div class="lsub" role="presentation">${esc(gr)}</div>` : '',
        ...ents.filter(p => preGroup(p) === gr).map(p => entHTML('pre', p.id, preIcon(p), p.name, p.sub, '', '', preTip(p)))]).filter(Boolean);
      return ents.length ? catHTML(cat, rows, '', ents.length) : '';
    }).join('');
    // My Components, one group per category (the category typed in the component's properties)
    const all = libList(), lcats = [...new Set(all.map(c => c.meta && c.meta.cat || ''))].filter(Boolean).sort((a, b) => a.localeCompare(b));
    if (view.cat && view.cat !== FAV && !lcats.includes(view.cat)) view.cat = '';
    for (const id of [...picked]) if (!all.some(c => c.id === id)) picked.delete(id);
    const inCat = c => !view.cat || (view.cat === FAV ? libFav(c.id) : (c.meta && c.meta.cat || '') === view.cat);
    const mine = sorted(all.filter(c => has(libText(c) + ' my components') && inCat(c)));
    const ent = c => {
      const fav = libFav(c.id), box = view.pick ? `<input type="checkbox" class="lpick" data-lsel="${esc(c.id)}" aria-label="Select ${esc(c.name)}"${picked.has(c.id) ? ' checked' : ''}>` : '';
      return entHTML('lib', c.id, 'custom', (fav ? '\u2605 ' : '') + c.name, libFacts(c),
        `<div class="ub"><button data-lfav="${esc(c.id)}" class="${fav ? 'on' : ''}" title="${fav ? 'Remove from Favourites' : 'Add to Favourites'}">${fav ? '\u2605' : '\u2606'}</button><button data-ledit="${esc(c.id)}" title="Edit in the Library environment">${PEN}</button>${asmReady(c) ? `<button data-lasm="${esc(c.id)}" title="Open in the Assembly environment">${ASM}</button>` : ''}<button data-lmore="${esc(c.id)}" title="More: Properties, Rename, Duplicate, Pack and Go, Delete">${MORE}</button><button data-ldel="${esc(c.id)}" title="Delete from the library">${BIN}</button></div>`,
        c.thumb, [c.name, c.meta && c.meta.desc, c.meta && c.meta.tags ? 'Tags: ' + c.meta.tags : '', c.sub + (c.v ? ` · version ${c.v}` : ''), missTip(c), 'Drag into the viewport, or click to add. Right-click for more.'].filter(Boolean).join('\n')).replace('<div class="ic">', box + '<div class="ic">');
    };
    const groups = [...new Set(mine.map(c => c.meta && c.meta.cat || ''))].sort((a, b) => !a ? -1 : !b ? 1 : a.localeCompare(b));
    const bar = all.length ? `<div class="libbar"><select id="lCat" title="Show one category, or your favourites" aria-label="Category"><option value="">All categories</option><option value="${FAV}"${view.cat === FAV ? ' selected' : ''}>${FAV}</option>${lcats.map(k => `<option${k === view.cat ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select><select id="lSort" title="Sort My Components" aria-label="Sort">${Object.entries(SORTS).map(([k, t]) => `<option value="${k}"${k === view.sort ? ' selected' : ''}>${t}</option>`).join('')}</select>`
      + `<button class="lvb${view.grid ? ' on' : ''}" id="lView" title="${view.grid ? 'Show My Components as a list' : 'Show My Components as a grid of bigger pictures'}" aria-pressed="${view.grid}">${view.grid ? 'List' : 'Grid'}</button><button class="lvb${view.pick ? ' on' : ''}" id="lPick" title="Select several components to export or delete them at once" aria-pressed="${view.pick}">Select</button></div>`
      + (view.pick ? `<div class="libbar lselbar" id="lSelBar"><span>${picked.size} selected</span><button class="lvb" id="lSelAll" title="Select every component listed">All</button><button class="lvb" id="lSelFav" title="Add the selected components to Favourites"${picked.size ? '' : ' disabled'}>\u2605</button><button class="lvb" id="lSelExp" title="Export the selected components with their part files as one library file"${picked.size ? '' : ' disabled'}>Export</button><button class="lvb dan" id="lSelDel" title="Delete the selected components"${picked.size ? '' : ' disabled'}>Delete</button></div>` : '') : '';
    const act = `<div class="libact"><button class="btn" id="lNew">+ New Component</button>${!all.length ? '<div class="empty" style="padding:0">No components yet. Click New Component to model parts, mate them and give them motion, or Save to Library in the Assembly.</div>' : !mine.length ? `<div class="empty" style="padding:0">${view.cat === FAV ? 'No favourites yet: click the star of a component.' : 'No component matches.'}</div>` : ''}</div>`;
    const cat = (k, ents, extra) => catHTML(k, ents, extra).replace('<details class="cat"', `<details class="cat mine${view.grid ? ' grid' : ''}"`);
    html = bar + (groups.length ? groups.map((k, i) => cat(k ? `My Components · ${k}` : 'My Components', mine.filter(c => (c.meta && c.meta.cat || '') === k).map(ent), i === groups.length - 1 ? act : '')).join('') : cat('My Components', [], act)) + html;
  }
  $('#libList').innerHTML = html || '<div class="empty">No matching components</div>';
  $('#libHelp').hidden = design; $('#dsgHelp').hidden = !design || asm;
  const st = srcStats(), ls = $('#lStore');
  if (ls) ls.textContent = st.n ? `Part files kept in this browser: ${st.n} · ${fmtSize(st.bytes)}${st.mode === 'idb' ? '' : st.mode === 'local' ? ' (browser storage, about 5 MB)' : ''}` : '';
  if ($('#libList')) $('#libList').classList.toggle('picking', !design && view.pick);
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
// Properties of an entry, edited from the library: name, category, description, tags, maker and part number.
function propsLib(id) {
  const c = libGet(id); if (!c) return;
  const m = c.meta || {}, cats = [...new Set(libList().map(x => x.meta && x.meta.cat).filter(Boolean))].sort();
  const row = (k, label, v, ph = '') => `<div class="r"><label>${label}</label><input type="text" id="mLib_${k}" value="${esc(v || '')}"${ph ? ` placeholder="${esc(ph)}"` : ''}${k === 'cat' ? ' list="mLibCats"' : ''}></div>`;
  modal('Component properties', `<div class="r"><label>Name</label><input type="text" id="mLibName" value="${esc(c.name)}"></div>${row('cat', 'Category', m.cat, 'e.g. Grippers')}<datalist id="mLibCats">${cats.map(k => `<option value="${esc(k)}">`).join('')}</datalist>
    ${row('tags', 'Tags', m.tags, 'comma separated, e.g. pneumatic, 2-jaw')}${row('maker', 'Maker', m.maker)}${row('pn', 'Part number', m.pn)}<div class="r"><label>Description</label><textarea id="mLib_desc" rows="3">${esc(m.desc || '')}</textarea></div>`,
    [{ t: 'Cancel' }, { t: 'Save', pri: 1, fn: () => {
      const v = k => $('#mLib_' + k).value, e = libEditProps(id, { name: $('#mLibName').value, cat: v('cat'), tags: v('tags'), maker: v('maker'), pn: v('pn'), desc: v('desc') });
      renderLib(); toast(e ? `Saved the properties of ${e.name}` : 'A component needs a name');
    } }]);
  enterOk();
}
// ---- several components at once (select mode)
function exportPicked() {
  const ids = [...picked]; if (!ids.length) return;
  const f = libFile(ids); download(ids.length === 1 ? (f.components[0].name.replace(/[\\/:*?"<>|]+/g, '-') || 'Component') + '.library.json' : 'components-selection.json', JSON.stringify(f, null, 1), 'application/json');
  toast(`Exported ${plural(f.components.length, 'component')} with their part files`);
}
function deletePicked() {
  const list = [...picked].map(libGet).filter(Boolean); if (!list.length) return;
  const fromFile = list.filter(c => c.src === 'file').length;
  modal('Delete components', `<p>Delete ${list.length === 1 ? `<b>${esc(list[0].name)}</b>` : `these ${list.length} components`} from the library? Copies already placed in the line stay as they are.</p>${list.length > 1 ? `<p>${list.slice(0, 12).map(c => esc(c.name)).join(', ')}${list.length > 12 ? ', …' : ''}</p>` : ''}${fromFile ? '<p>Components from library/components.json stay hidden in this browser.</p>' : ''}`,
    [{ t: 'Cancel' }, { t: `Delete ${list.length}`, pri: 1, fn: () => { libDeleteMany(list.map(c => c.id)); picked.clear(); renderLib(); toast(`Deleted ${plural(list.length, 'component')} from the library`); } }]);
}
// ---- Import with conflicts: a component already here under the same id but different
function importSummary(r) {
  const why = [r.same ? `${r.same} already here` : '', r.kept ? `kept yours of ${r.kept}` : ''].filter(Boolean).join(', ');
  const p = [r.added.length ? `added ${r.added.length}` : '', r.updated.length ? `updated ${r.updated.length}` : '', r.copies.length ? `added ${r.copies.length} as a copy` : '', r.skipped ? `skipped ${r.skipped} (${why})` : '', r.failed ? `${r.failed} could not be kept` : ''].filter(Boolean);
  return p.length ? p.join(' · ') : 'nothing to add';
}
// Add the components of a library, component or Pack and Go file. A component already here in another
// version or content is not put over it without asking: Keep mine, Replace or Keep both. then(r) runs
// once it is done (not when the dialog is cancelled). Answers false if the file holds no components.
// choice ('keep', 'replace' or 'both') answers the conflict question without asking (the public API).
export function importComponents(o, then, note = '', choice = null) {
  const plan = libImportPlan(o); if (!plan) return false;
  const finish = choice => {
    const r = libImportApply(plan, choice);
    renderLib();
    const names = [...r.added, ...r.updated, ...r.copies].map(c => c.name);
    toast(`Import: ${importSummary(r)}${names.length && names.length <= 3 ? ` · ${names.join(', ')}` : ''}${note}`);
    if (then) then(r);
  };
  if (!plan.conflict.length || choice) { finish(choice || 'keep'); return true; }
  const n = plan.conflict.length, more = [plan.add.length ? plural(plan.add.length, 'new component') : '', plan.update.length ? `${plural(plan.update.length, 'newer version')}` : ''].filter(Boolean).join(' and ');
  modal('Import components', `<p>${n === 1 ? 'A component in the file is' : `${n} components in the file are`} already in your library in another version:</p>
    <ul class="lconf">${plan.conflict.map(({ inc, cur, older }) => `<li><b>${esc(cur.name)}</b>: the file has version ${inc.v || 1}${inc.name !== cur.name ? ` (${esc(inc.name)})` : ''}, yours is version ${cur.v || 1}${older ? ' · the file\'s is older' : ' · a different one'}</li>`).join('')}</ul>
    <p><b>Keep mine</b> leaves ${n === 1 ? 'it' : 'them'} as ${n === 1 ? 'it is' : 'they are'}, <b>Replace</b> takes the file's, <b>Keep both</b> adds the file's as a copy.${more ? ` The ${more} in the file are added either way.` : ''}</p>`,
    [{ t: 'Cancel' }, { t: 'Keep both', fn: () => finish('both') }, { t: 'Replace', fn: () => finish('replace') }, { t: 'Keep mine', pri: 1, fn: () => finish('keep') }]);
  return true;
}
// ---- Pack and Go: the line with the library components it uses and every part file, in one file
export async function packLine() {
  if (S.mode === 'design') return toast('Pack and Go packs the Layout line: go back to the line first');
  await srcReady();
  const d = run0(), f = linePack(d);
  if (!f.line.items.length) return toast('The line is empty: nothing to pack');
  download(slug() + '.pack.json', JSON.stringify(f, null, 1), 'application/json');
  toast(`Packed ${f.title || 'the line'}: ${plural(f.line.items.length, 'component')}, ${plural(f.components.length, 'library component')}, ${plural(Object.keys(f.parts || {}).length, 'part file')}`);
}
const run0 = () => run.snap0 ? JSON.parse(run.snap0) : S.doc;
// Open a Pack and Go file: its library components come into the library (asking on conflicts), then its line opens.
export function openPack(o, choice = null) {
  if (!o || o.kind !== 'pack' || !o.line || !Array.isArray(o.line.items)) { toast('This file is not a Pack and Go file'); return false; }
  const load = r => {
    if (S.mode === 'design') closeDesigner();
    if (locked()) resetSim(); if (S.mate) mateCancel();
    libUseSrcs({ srcs: o.parts });
    const items = o.line.items.map(fixItem).filter(Boolean), mates = fixMates(o.line.mates, new Set(items.map(i => i.id)));
    // Keep both: the line's copies belong to the copy that came with the file, not to the different one here
    const mv = (r && r.moved) || {};
    for (const it of items) if (it.type === 'custom' && it.lib && mv[it.lib]) it.lib = mv[it.lib];
    pushUndo(); S.sel = null; S.isDemo = false;
    loadDoc({ app: 'vsim3d', v: 2, title: String(o.line.title || o.title || 'Line'), items, mates, ...logicOf(o.line) }); persist();
    toast(`Opened ${S.doc.title}: ${plural(items.length, 'component')}${o.components.length ? `, its ${plural(o.components.length, 'library component')} are in My Components` : ''}`);
  };
  if (!importComponents({ kind: 'library', components: o.components || [], parts: o.parts }, load, '', choice)) load();
  return true;
}
// ---- Browser storage: what the library and the part files use, what the browser gives, and a clean-up
async function storagePanel() {
  await Promise.all([srcReady(), libReady()]);
  const st = srcStats(), ls = libStats(), un = unusedSrcs();
  let est = null; try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (_) { est = null; }
  const where = st.mode === 'idb' ? 'IndexedDB (the browser\'s database: room for large STEP files)' : 'browser storage (localStorage, about 5 MB in all)';
  const bar = est && est.quota ? `<div class="lsbar"><i style="width:${Math.min(100, 100 * (est.usage || 0) / est.quota).toFixed(1)}%"></i></div><p>This site uses <b>${fmtSize(est.usage || 0)}</b> of <b>${fmtSize(est.quota)}</b> the browser allows · ${fmtSize(Math.max(0, est.quota - (est.usage || 0)))} free</p>` : '<p>This browser does not say how much room is left.</p>';
  modal('Browser storage', `<p>Kept in ${where}.</p>
    <table class="lstab"><tr><td>Library components saved here</td><td>${ls.n} · ${fmtSize(ls.bytes)}</td></tr><tr><td>Part files (STEP text, part features)</td><td>${st.n} · ${fmtSize(st.bytes)}</td></tr><tr><td>Part files nothing uses any more</td><td id="mUnused">${un.keys.length} · ${fmtSize(un.bytes)}</td></tr></table>${bar}
    <p>Part files that no assembly, part, line, Undo step or library component uses can go. Export Library first if you want a copy of everything.</p>`,
    [{ t: 'Close' }, { t: 'Export Library', safe: 1, fn: () => exportAll() }, { t: 'Clean up unused part files', pri: !!un.keys.length, keep: 1, fn: async () => {
      const r = await cleanSrcs(); renderLib(); toast(r.n ? `Removed ${plural(r.n, 'unused part file')} · ${fmtSize(r.bytes)} freed` : 'No unused part files'); const el = $('#mUnused'); if (el) el.textContent = '0 · 0 B';
    } }]);
}
function exportLib(id) {
  const c = libGet(id); if (!c) return;
  const f = { app: 'vsim3d', kind: 'component', v: 1, id: c.id, title: c.name, ...c.def, ...(c.meta ? { meta: c.meta } : {}), ...(c.v ? { lv: c.v } : {}), ...(c.thumb ? { thumb: c.thumb } : {}), ...(c.srcs ? { parts: c.srcs } : {}) };
  download((c.name.replace(/[\\/:*?"<>|]+/g, '-') || 'Component') + '.component.json', JSON.stringify(f, null, 1), 'application/json');
}
function libMenu(id, x, y) {
  const c = libGet(id); if (!c) return;
  showMenu(x, y, [{ h: c.name }, { l: 'Edit in Library', sub: 'Mates, motion, properties', fn: () => openDesigner({ lib: id }) },
    { l: 'Open in Assembly', sub: asmReady(c) ? 'Change its parts and mates, then Save to Library' : 'Convert its Part Templates first', dis: !asmReady(c), fn: () => askOpenInAsm(id) },
    '-', { l: 'Properties…', sub: 'Name, category, description, tags, maker', fn: () => propsLib(id) }, { l: 'Rename…', fn: () => renameLib(id) }, { l: 'Duplicate', fn: () => dupLib(id) },
    { l: libFav(id) ? 'Remove from Favourites' : 'Add to Favourites', fn: () => { libToggleFav(id); renderLib(); } },
    { l: 'Export Component…', sub: 'Pack and Go: .component.json with its part files', fn: () => exportLib(id) },
    { l: 'Version History…', sub: libVersions(id).length ? `Version ${c.v || 1} · ${plural(libVersions(id).length, 'earlier version')} kept` : 'No earlier version kept yet', dis: !libVersions(id).length, fn: () => historyLib(id) },
    '-', { l: 'Delete…', dan: 1, fn: () => delLib(id) }]);
}
// Version History: the earlier versions kept of an entry; Revert to version n makes it the newest version.
export function historyLib(id) {
  const c = libGet(id), vs = libVersions(id); if (!c) return;
  if (!vs.length) return toast(`${c.name} has no earlier version kept in this browser`);
  const when = t => t ? new Date(t).toLocaleString() : '';
  modal(`Version history · ${c.name}`, `<p>Now: <b>version ${c.v || 1}</b> · ${esc(libFacts(c))}</p>
    <table class="lstab">${vs.map(x => `<tr><td>Version ${x.v}</td><td>${esc([plural(x.parts, 'part'), x.motions ? plural(x.motions, 'motion') : 'no motion', Number.isInteger(x.dof) ? `${x.dof} DOF` : '', when(x.at)].filter(Boolean).join(' · '))}</td></tr>`).join('')}</table>
    <p><b>Revert</b> brings that version's parts, mates and motions back as version ${(c.v || 1) + 1}; the version it replaces stays in the history. Copies in the Layout can then be updated. Name and properties stay as they are.</p>`,
    [{ t: 'Close' }, ...vs.map(x => ({ t: `Revert to version ${x.v}`, fn: () => { const e = libRevert(id, x.v); renderLib(); toast(e ? `Reverted ${e.name} to version ${x.v}: it is version ${e.v} now` : 'Could not revert the component'); } }))]);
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
  // the version the assembly was opened from (or last saved as), and whether the library has a newer one
  // since (Revert, or Update from another assembly): Update would put this over it, as SolidWorks warns
  // about a file someone else changed
  const was = prev ? (S.doc.fromLib && +S.doc.fromLib.v) || prev.v || 1 : 0, now = prev ? prev.v || 1 : 0, newer = prev && now > was;
  const why = newer ? `<div class="lwarn" id="mLibNewer"><p>\u26a0 The library has <b>version ${now}</b> of ${esc(prev.name)} since this assembly was opened from version ${was} (it was changed in the library meanwhile, by a Revert or an Update from another assembly).</p><p><b>Update anyway</b> keeps this assembly as version ${now + 1} over it (version ${now} stays in its Version History), <b>Save as New</b> keeps both.</p></div>` : '';
  modal('Save Assembly to Library', `<p>Saves the assembly's parts and mates to My Components as one component, ready to drag into the Layout. Add Motion gives its free degrees of freedom motion.</p>
    <div class="r"><label>Name</label><input type="text" id="mLibName" value="${esc(name)}"></div><div class="r"><label>Category</label><input type="text" id="mLibCat" list="mLibCats" value="${esc(cat)}" placeholder="e.g. Grippers"><datalist id="mLibCats">${cats.map(k => `<option value="${esc(k)}">`).join('')}</datalist></div>
    ${prev ? `<p>This assembly was opened from <b>${esc(prev.name)}</b> (version ${was}). <b>Update</b> makes it version ${now + 1} and keeps its motions; copies in the Layout can then be updated.</p>${why}` : ''}`,
    prev ? [{ t: 'Cancel' }, { t: 'Save as New', pri: newer ? 1 : 0, fn: () => go(false) }, { t: newer ? 'Update anyway' : `Update ${prev.name}`, pri: newer ? 0 : 1, fn: () => go(true) }] : [{ t: 'Cancel' }, { t: 'Save', pri: 1, fn: () => go(false) }]);
  enterOk();
}
// ---- a library component in an assembly (a sub-assembly linked to its entry): Update from Library and
// Replace with Library Component, on its tree row and in its right-click menu
// The marker on a sub-assembly's tree row when its library entry has a newer version (click to update).
export function subLibBtn(s) {
  const c = libUpdateOf(s); if (!c) return '';
  return `<button class="rv libup" data-sublib="${esc(s.id)}" title="${esc(`${c.name} has version ${c.v || 1} in the library; this copy is version ${s.lib.v || 1}. Click to Update from Library.`)}" aria-label="Update from Library">↻</button>`;
}
// The rows of a sub-assembly's right-click menu for its library link.
export function libSubRows(sb, lk) {
  const c = sb.lib && libGet(sb.lib.id), up = libUpdateOf(sb);
  const rows = [];
  if (sb.lib) rows.push({ l: 'Update from Library', sub: !c ? 'Its library component is no longer in the library' : up ? `${c.name}: version ${sb.lib.v || 1} → ${up.v || 1}` : `Version ${sb.lib.v || 1} is the newest of ${c.name}`, fn: () => updateSubFromLib(sb.id), dis: lk || !up });
  rows.push({ l: 'Replace with Library Component…', sub: 'Another component of My Components in its place', fn: () => replaceSubDialog(sb.id), dis: lk || !libList().some(asmReady) });
  return rows;
}
// Replace with Library Component: pick an entry; it goes where the sub-assembly is, mates to the parts of the
// same name kept.
export function replaceSubDialog(sid) {
  const s = subById(S.doc, sid); if (!s) return;
  const list = favFirst(sorted(libList().filter(asmReady)));
  if (!list.length) return toast('My Components has no component that can go into an assembly');
  const cur = s.lib && s.lib.id;
  modal('Replace with Library Component', `<p>Replace <b>${esc(subLabel(S.doc, s))}</b> with a component of My Components. It goes in the same place; mates from the rest of the assembly to its parts are kept where a part of the same name has the face, edge or vertex they use.</p>
    <div class="r"><label>Component</label><select id="mLibRep">${list.map(c => `<option value="${esc(c.id)}"${c.id === cur ? ' selected' : ''}>${esc((libFav(c.id) ? '★ ' : '') + c.name)} · ${esc(libFacts(c))}</option>`).join('')}</select></div>`,
    [{ t: 'Cancel' }, { t: 'Replace', pri: 1, fn: () => { const id = $('#mLibRep').value; updateSubFromLib(sid, { entry: id, replace: true }); } }]);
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
      [{ t: 'Close' }, { t: 'Export Library', pri: 1, safe: 1, fn: () => exportAll() }]);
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
  // keyboard: Enter or Space on a focused library entry does what a click on it does
  // (entries are added on pointerdown + pointerup, not on click, so the key runs the same steps itself)
  $('#libList').addEventListener('keydown', e => {
    const en = e.target;
    if (!(e.key === 'Enter' || e.key === ' ') || !en.classList || !en.classList.contains('ent') || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation(); // Space must not reach the window shortcuts (Play)
    if (e.repeat) return;
    if (en.classList.contains('aent')) return en.click();
    if (view.pick && en.dataset.lib && S.mode !== 'design') {
      const id = en.dataset.lib; if (picked.has(id)) picked.delete(id); else picked.add(id); renderLib();
      const again = [...document.querySelectorAll('#libList .ent[data-lib]')].find(x => x.dataset.lib === id); if (again) again.focus();
      return;
    }
    if (held()) return; // same agent hold as the pointer path (ui/agent-hold.js)
    const pr = entPreset(en); if (!pr) return;
    if (pr.type === 'libasm') return insertLibComponent(pr.lib);
    addPreset(pr); document.body.classList.remove('libOpen'); if (pr.lib) warnMiss(pr.lib);
  });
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
    if (b.id === 'lView') { view.grid = !view.grid; return renderLib(); }
    if (b.id === 'lPick') { view.pick = !view.pick; if (!view.pick) picked.clear(); return renderLib(); }
    if (b.id === 'lSelAll') { for (const el of document.querySelectorAll('#libList [data-lsel]')) picked.add(el.dataset.lsel); return renderLib(); }
    if (b.id === 'lSelFav') { for (const id of picked) libToggleFav(id, true); renderLib(); return toast(`Added ${plural(picked.size, 'component')} to Favourites`); }
    if (b.id === 'lSelExp') return exportPicked();
    if (b.id === 'lSelDel') return deletePicked();
    if (b.dataset.lfav) { const on = libToggleFav(b.dataset.lfav); renderLib(); const c = libGet(b.dataset.lfav); return c && toast(on ? `${c.name} is a favourite · show Favourites in the category list` : `${c.name} is no longer a favourite`); }
    if (b.dataset.ledit) return openDesigner({ lib: b.dataset.ledit });
    if (b.dataset.lasm) return askOpenInAsm(b.dataset.lasm);
    if (b.dataset.lmore) { const r = b.getBoundingClientRect(); return libMenu(b.dataset.lmore, r.left, r.bottom); }
    if (b.dataset.ldel) return delLib(b.dataset.ldel);
  });
  $('#libList').addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.lsel) { if (e.target.checked) picked.add(e.target.dataset.lsel); else picked.delete(e.target.dataset.lsel); return renderLib(); }
    if (e.target.id === 'lCat') { view.cat = e.target.value; renderLib(); }
    if (e.target.id === 'lSort') { view.sort = e.target.value; renderLib(); }
  });
  $('#libList').addEventListener('contextmenu', e => {
    const en = e.target.closest('.ent[data-lib]'); if (!en) return;
    e.preventDefault(); libMenu(en.dataset.lib, e.clientX, e.clientY);
  });
  $('#lExport').onclick = () => exportAll();
  if ($('#lPack')) $('#lPack').onclick = () => packLine();
  if ($('#lStorage')) $('#lStorage').onclick = () => storagePanel();
  const sl = $('#bAsmSaveLib'); if (sl) sl.onclick = () => saveAsmDialog();
  onStoreFull(storageFull);
  // part files kept in IndexedDB arrive a moment after the page opens
  srcReady().then(() => renderLib());
  // so do the library entries kept there: list them, and let placed copies see whether a newer version is in
  libReady().then(() => { libUseSrcs(); renderLib(); ui(); });
  $('#lImport').onclick = () => $('#fLib').click();
  $('#fLib').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let o = null; try { o = JSON.parse(await f.text()); } catch (_) { o = null; }
    await libReady();
    if (!importComponents(o, null, o && o.kind === 'pack' ? ' · a Pack and Go file: Open it to load its line too' : '')) toast('This file is not a component library');
  };
  $('#dClose').onclick = closeDesigner;
  $('#libList').addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const en = e.target.closest('.ent'); if (!en || (en.classList.contains('aent') && !en.dataset.alib) || e.button !== 0) return;
    if (view.pick && en.dataset.lib && S.mode !== 'design') { if (e.target.closest('input')) return; const id = en.dataset.lib; if (picked.has(id)) picked.delete(id); else picked.add(id); return renderLib(); }
    const pr = entPreset(en); if (!pr) return;
    libDrag = { pr, x: e.clientX, y: e.clientY, on: false };
  });
  window.addEventListener('pointermove', e => {
    if (!libDrag) return;
    // the button was let go outside the page: drop the drag instead of leaving the ghost stuck to the cursor
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) { libDrag = null; $('#ghost').style.display = 'none'; return; }
    if (!libDrag.on && Math.hypot(e.clientX - libDrag.x, e.clientY - libDrag.y) > 6) {
      libDrag.on = true; const g = $('#ghost'); g.innerHTML = iconSVG(libDrag.pr.icon || libDrag.pr.type); g.style.display = 'block';
      document.body.classList.remove('libOpen');
    }
    if (libDrag.on) { const g = $('#ghost'); g.style.left = e.clientX - 32 + 'px'; g.style.top = e.clientY - 26 + 'px'; }
  });
  window.addEventListener('pointerup', e => {
    if (!libDrag) return;
    const d = libDrag; libDrag = null; $('#ghost').style.display = 'none';
    if (held()) return; // an agent's batch started meanwhile: the person's insert waits (ui/agent-hold.js)
    if (d.pr.type === 'libasm') { if (d.on && overCanvas(e)) insertLibComponent(d.pr.lib, { ground: groundAt(e, 0) }); return; } // a click inserts it (the click handler)
    if (!d.on) { if (e.target.closest && e.target.closest('.ent')) { addPreset(d.pr); document.body.classList.remove('libOpen'); if (d.pr.lib) warnMiss(d.pr.lib); } return; }
    if (!overCanvas(e)) return;
    const hit = pick(e);
    addPreset(d.pr, hit ? { hit } : { ground: groundAt(e, 0) });
    if (d.pr.lib) warnMiss(d.pr.lib);
  });
  window.addEventListener('pointercancel', () => { libDrag = null; $('#ghost').style.display = 'none'; });
  window.addEventListener('blur', () => { if (libDrag) { libDrag = null; $('#ghost').style.display = 'none'; } });
}
