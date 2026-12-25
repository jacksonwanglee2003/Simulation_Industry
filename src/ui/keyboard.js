// Keyboard shortcuts.
import { S } from '../core/state.js';
import { $ } from '../core/util.js';
import { detach } from '../document/assembly.js';
import { del, dup, nudge, rotZ } from '../document/edit.js';
import { redo, undo } from '../document/lifecycle.js';
import { cur } from '../document/query.js';
import { play, resetSim, stepOnce } from '../document/playback.js';
import { canvas } from '../viewport/scene.js';
import { refreshGizmo, select } from '../viewport/selection.js';
import { view } from '../viewport/views.js';
import { closeMenu, menuAt } from './context-menu.js';
import { closeModal } from './dialogs.js';
import { mateCancel, mateOK, openMate } from './mate-manager.js';
import { ui } from './ribbon.js';
import { repane } from './properties.js';
import { partKey } from './part-ui.js';
import { closeHelp, helpOpen, openHelp } from '../help/panel.js';



// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  window.addEventListener('keydown', e => {
    // F1 opens Help on the topic of the environment in use (anywhere, even while typing)
    if (e.key === 'F1') { e.preventDefault(); openHelp(); return; }
    if ($('#modal').classList.contains('open')) { if (e.key === 'Escape') closeModal(); return; }
    if (e.key === 'Escape' && helpOpen()) { e.preventDefault(); closeHelp(); return; }
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    if ($('#cmenu').classList.contains('open') && e.key === 'Escape') { closeMenu(); return; }
    if (typing) return;
    if (S.mode === 'part') { partKey(e); return; }
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (S.mate && !ctrl) {
      if (k === 'Enter') { e.preventDefault(); mateOK(); return; }
      if (k === 'Escape') { e.preventDefault(); mateCancel(); return; }
      if (k === ' ' || k === 'Delete' || k === 'Backspace') return;
    }
    if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (ctrl && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
    if (ctrl && (k === 'd' || k === 'D')) { e.preventDefault(); dup(); return; }
    if (ctrl && (k === 's' || k === 'S')) { e.preventDefault(); $('#bSave').click(); return; }
    if (ctrl || e.altKey) return;
    const step = e.shiftKey ? 1 : 10;
    switch (k) {
      case ' ': e.preventDefault(); play(); break;
      case 'Home': e.preventDefault(); resetSim(); break;
      case '.': stepOnce(); break;
      case 'Escape': if (S.pm) { S.pm = null; repane(); ui(); } else if (S.sel) select(null); break;
      case 'Delete': case 'Backspace': if (S.sel) { e.preventDefault(); del(); } break;
      case 'v': case 'V': S.tool = 'select'; refreshGizmo(); ui(); break;
      case 'w': case 'W': if (S.mate) break; S.tool = 'move'; refreshGizmo(); ui(); break;
      case 'e': case 'E': if (S.mate) break; S.tool = 'rotate'; refreshGizmo(); ui(); break;
      case 'm': case 'M': case 'g': case 'G': if (!S.mate) openMate(); break;
      case 'ContextMenu': if (S.sel) { const r = canvas.getBoundingClientRect(); menuAt(r.left + r.width / 2, r.top + r.height / 2, S.sel); } break;
      case 'u': case 'U': if (!S.mate) detach(cur()); break;
      case 'r': rotZ(15); break; case 'R': rotZ(-15); break;
      case 'f': case 'F': view('iso'); break;
      case '1': view('iso'); break; case '2': view('top'); break; case '3': view('front'); break; case '4': view('side'); break;
      case 'ArrowLeft': if (S.sel) { e.preventDefault(); nudge(-step, 0, 0); } break;
      case 'ArrowRight': if (S.sel) { e.preventDefault(); nudge(step, 0, 0); } break;
      case 'ArrowUp': if (S.sel) { e.preventDefault(); nudge(0, step, 0); } break;
      case 'ArrowDown': if (S.sel) { e.preventDefault(); nudge(0, -step, 0); } break;
      case 'PageUp': if (S.sel) { e.preventDefault(); nudge(0, 0, step); } break;
      case 'PageDown': if (S.sel) { e.preventDefault(); nudge(0, 0, -step); } break;
    }
  });
}
