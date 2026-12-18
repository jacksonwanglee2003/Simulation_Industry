// Assembly and Library environment controls: the Assembly button on the line, Insert Components, Export STEP,
// Add Motion (the assembly into the Library environment) and the file pickers for opening an assembly,
// a STEP or component file in the Library environment and inserting a part file.
import { S } from '../core/state.js';
import { $, esc } from '../core/util.js';
import { currentPart, exportAsmStep, insertCurrentPart, insertFile, openAssembly, openAsmFile } from '../document/asm.js';
import { asmToLibrary, openLibFile } from '../document/lib-env.js';
import { convertParts, editCadPart } from '../document/edit-part.js';
import { modal } from './dialogs.js';

// Insert Components: the part open in the Part environment, or a file.
export function insertMenu() {
  const p = currentPart();
  if (!p) { $('#fAsmIns').click(); return; }
  modal('Insert Components', `<p>Insert <b>${esc(p.name)}</b>, the part open in the Part environment, or a part file (.part.json or STEP).</p>`,
    [{ t: 'Cancel' }, { t: 'From a file…', fn: () => $('#fAsmIns').click() }, { t: `Insert ${p.name}`, pri: 1, fn: () => insertCurrentPart() }]);
}
const readFile = async (e, fn) => { const f = e.target.files[0]; e.target.value = ''; if (f) return fn(f.name, await f.text()); };

export function init() {
  $('#bAsm').onclick = () => openAssembly();
  $('#bAsmIns').onclick = insertMenu;
  $('#bAsmStep').onclick = () => exportAsmStep();
  $('#fAsm').onchange = e => readFile(e, openAsmFile);
  $('#fAsmIns').onchange = e => readFile(e, insertFile);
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
