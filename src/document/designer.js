// Component Designer: a workspace of its own for modeling parts, mating them and adding motion.
// Opening it puts the production line aside (with its undo history) and brings it back on close.
// The component being designed is kept as a draft in the browser until it is saved to the library.
import { S, redoS, run, undoS } from '../core/state.js';
import { KEYDRAFT, store } from '../core/storage.js';
import { $ } from '../core/util.js';
import { fixDef } from '../equipment/catalog.js';
import { toast } from '../ui/dialogs.js';
import { renderLib } from '../ui/library.js';
import { mateCancel } from '../ui/mate-manager.js';
import { libGet, libSave } from './library.js';
import { loadDoc, persist } from './lifecycle.js';
import { resetSim } from './playback.js';
import { locked } from './query.js';

export const emptyComponent = (title = 'New component') => ({ app: 'vsim3d', kind: 'component', v: 1, title, items: [], mates: [], drivers: [] });
const asComponent = (d, title, lib) => ({ ...emptyComponent(title), ...fixDef(d), ...(lib ? { lib } : {}) });

// Open the designer: on a library component (Edit), on a given component, or on the last draft.
export function openDesigner({ lib, comp } = {}) {
  if (locked()) resetSim();
  if (S.mate) mateCancel();
  let doc;
  if (lib) { const e = libGet(lib); if (!e) return toast('That component is no longer in the library'); doc = asComponent(e.def, e.name, e.id); }
  else if (comp) doc = asComponent(comp, comp.title || 'Component', comp.lib);
  else { const d = store.get(KEYDRAFT); doc = d && Array.isArray(d.items) && d.items.length ? asComponent(d, d.title || 'New component', d.lib) : emptyComponent(); }
  if (S.mode !== 'design') S.design = { line: S.doc, sel: S.sel, isDemo: S.isDemo, undo: undoS.splice(0), redo: redoS.splice(0), tab: S.tab };
  else { undoS.length = 0; redoS.length = 0; }
  S.mode = 'design'; S.sel = null; S.isDemo = false; S.tab = 'prop';
  document.body.classList.add('design');
  renderLib();
  loadDoc(doc); persist();
  toast(lib ? `Editing ${doc.title} · Save to Library to keep the changes` : doc.items.length ? `Continuing ${doc.title} · click New to start over` : 'Component Designer · add parts from the library on the left');
}
export function closeDesigner({ keep = true } = {}) {
  if (S.mode !== 'design') return;
  if (locked()) resetSim();
  // a new component that was not saved waits as a draft; changes to a library component are dropped unless saved
  if (S.mate) mateCancel();
  if (keep !== false && S.doc.items.length && !S.doc.lib) store.set(KEYDRAFT, JSON.parse(JSON.stringify(S.doc)));
  const D = S.design; S.design = null; S.mode = 'line'; S.dof = {};
  undoS.length = 0; redoS.length = 0; undoS.push(...D.undo); redoS.push(...D.redo);
  S.sel = D.sel; S.isDemo = D.isDemo; S.tab = D.tab || 'prop';
  document.body.classList.remove('design');
  renderLib();
  loadDoc(D.line);
}
// Start an empty component in the designer.
export function newComponent() { store.set(KEYDRAFT, null); if (S.mode === 'design') { S.sel = null; undoS.length = 0; redoS.length = 0; loadDoc(emptyComponent()); persist(); } else openDesigner(); }

// Save the component to the library (a new entry, or the one being edited), then go back to the line.
export function saveToLibrary() {
  if (S.mode !== 'design') return;
  const d = run.snap0 ? JSON.parse(run.snap0) : S.doc;
  if (!d.items.length) return toast('Add at least one part before saving the component');
  const name = (d.title || '').trim() || 'Component';
  const e = libSave({ id: d.lib || undefined, name, def: d });
  if (!e) return toast('Could not save the component');
  store.set(KEYDRAFT, null);
  closeDesigner({ keep: false });
  $('#q').value = ''; renderLib();
  toast(`Saved ${e.name} to My Components · drag it into the line`);
  return e;
}
