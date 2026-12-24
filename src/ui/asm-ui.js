// Assembly and Library environment controls: the Assembly button on the line, Insert Components, Export STEP,
// Add Motion (the assembly into the Library environment) and the file pickers for opening an assembly,
// a STEP or component file in the Library environment and inserting a part file.
import { S } from '../core/state.js';
import { $, esc } from '../core/util.js';
import { currentPart, exportAsmStep, insertCurrentPart, insertFiles, openAssembly, openAsmFile } from '../document/asm.js';
import { locked } from '../document/query.js';
import { groundAt } from '../viewport/pointer.js';
import { asmToLibrary, openLibFile } from '../document/lib-env.js';
import { convertParts, editCadPart } from '../document/edit-part.js';
import { modal, toast } from './dialogs.js';
import { init as initMovePM, openMovePM } from './move-pm.js';
import { init as initInterf, openInterf } from './interfere-pm.js';
import { init as initPattern, openPattern } from './pattern-pm.js';
import { init as initTools, openTool } from './asm-tools.js';

// Insert Components: the part open in the Part environment, or a file.
export function insertMenu() {
  const p = currentPart();
  if (!p) { $('#fAsmIns').click(); return; }
  modal('Insert Components', `<p>Insert <b>${esc(p.name)}</b>, the part open in the Part environment, or part files (.part.json, .asm.json or STEP; select several at once, or drop them on the 3D view).</p>`,
    [{ t: 'Cancel' }, { t: 'From a file…', fn: () => $('#fAsmIns').click() }, { t: `Insert ${p.name}`, pri: 1, fn: () => insertCurrentPart() }]);
}
const readFile = async (e, fn) => { const f = e.target.files[0]; e.target.value = ''; if (f) return fn(f.name, await f.text()); };

export function init() {
  $('#bAsm').onclick = () => openAssembly();
  initMovePM(); initInterf(); initPattern(); initTools();
  $('#bExplode').onclick = () => openTool('exp');
  $('#bBom').onclick = () => openTool('bom');
  $('#bPositions').onclick = () => openTool('pos');
  $('#bMoveC').onclick = () => openMovePM('move');
  $('#bRotC').onclick = () => openMovePM('rotate');
  $('#bInterf').onclick = () => openInterf();
  $('#bPattern').onclick = () => openPattern('linear');
  $('#bAsmIns').onclick = insertMenu;
  $('#bAsmStep').onclick = () => exportAsmStep();
  $('#fAsm').onchange = e => readFile(e, openAsmFile);
  $('#fAsmIns').onchange = e => { const fs = [...(e.target.files || [])]; e.target.value = ''; return insertFiles(fs); };
  // Files dropped on the 3D view: in Assembly and Library they are inserted where they were dropped
  // (STEP, .part.json; an .asm.json comes in as a sub-assembly). In Layout an .asm.json opens in Assembly.
  const st = $('#stage'), files = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  st.addEventListener('dragover', e => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  st.addEventListener('drop', e => {
    if (!files(e)) return;
    e.preventDefault();
    const fs = [...(e.dataTransfer.files || [])]; if (!fs.length) return;
    if (S.mode === 'part') return toast('Drop STEP or part files on the Assembly or Library environment. In Part, use Open.');
    if (locked()) return toast('Simulation in progress. Click Reset (Home) to edit.');
    if (S.mode !== 'design') {
      const a = fs.find(f => /\.json$/i.test(f.name));
      if (fs.length === 1 && a) return a.text().then(t => { let o = null; try { o = JSON.parse(t); } catch { o = null; } if (o && o.kind === 'assembly') return openAsmFile(a.name, t); toast('Open the Assembly environment to insert parts'); });
      openAssembly();
    }
    const at = S.doc.items.length ? groundAt(e, 0) : null;
    return insertFiles(fs, at ? { at } : {});
  });
  $('#bAsmLib').onclick = () => asmToLibrary();
  $('#fComp').onchange = e => readFile(e, openLibFile);
  // Edit Part and Convert on the Properties panel
  $('#pane').addEventListener('click', e => {
    const b = e.target.closest('button[data-epart],button[data-conv]'); if (!b || b.disabled) return;
    if (b.dataset.epart) editCadPart(b.dataset.epart);
    else convertParts(b.dataset.conv === 'all' ? null : [b.dataset.conv]);
  });
}
export const asmOpen = () => S.mode === 'design' && S.design && S.design.env === 'asm';
