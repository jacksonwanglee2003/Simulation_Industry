// Entry point. Imports the modules in dependency order, wires up the interface, then loads the saved
// design (or the sample line) and starts the render loop. window.__app is the handle the UI tests use;
// window.sim is the public API (src/api).
import { S } from './core/state.js';
import { KEY, store } from './core/storage.js';
import { attachTo, detach, setFixed } from './document/assembly.js';
import { addPreset, del, dup, toggleCsys } from './document/edit.js';
import { loadDoc, redo, undo } from './document/lifecycle.js';
import { PRESETS, fixItem, newItem } from './equipment/catalog.js';
import { demoDoc } from './equipment/sample-line.js';
import { featFromHit } from './mates/features.js';
import { fixMates } from './mates/solver.js';
import { logicOf } from './simulation/logic.js';
import { advance, play, resetSim, stepOnce } from './document/playback.js';
import { menuAt } from './ui/context-menu.js';
import { renderLib } from './ui/library.js';
import { M_setType, delMate, mateCancel, mateClick, mateOK, matePreview, openMate } from './ui/mate-manager.js';
import { applyField } from './ui/properties.js';
import { controls, pan } from './viewport/camera-controls.js';
import { dragPlane, pickFeat } from './viewport/pointer.js';
import { frame, resize, stats as renderStats } from './viewport/render-loop.js';
import { axes, backdrop, camera, factory, grid, scene, sun, world } from './viewport/scene.js';
import { select, tc } from './viewport/selection.js';
import { view } from './viewport/views.js';
import { closeDesigner, newComponent, openDesigner, saveToLibrary } from './document/designer.js';
import { libDelete, libList, libUseSrcs } from './document/library.js';
import * as libEnv from './document/lib-env.js';
import { partAction } from './ui/part-editor.js';
import { cad, cadReady } from './cad/client.js';
import { init as initUiDialogs } from './ui/dialogs.js';
import { init as initAgentHold } from './ui/agent-hold.js';
import { fillIcons } from './ui/icons.js';
import { init as initViewportPointer } from './viewport/pointer.js';
import { init as initViewportCameraControls } from './viewport/camera-controls.js';
import { init as initUiMateManager } from './ui/mate-manager.js';
import { init as initUiContextMenu } from './ui/context-menu.js';
import { init as initUiLibrary } from './ui/library.js';
import { init as initUiProperties } from './ui/properties.js';
import { init as initUiRibbon, ui as uiRibbon } from './ui/ribbon.js';
import { init as initProgDock } from './ui/prog-dock.js';
import * as progDock from './ui/prog-dock.js';
import { sfcSVG } from './ui/prog-seq.js';
import { init as initUiKeyboard } from './ui/keyboard.js';
import { init as initViewportRenderLoop } from './viewport/render-loop.js';
import { convertPicks, editDim, init as initSketchInput, parseValue, setTool } from './viewport/sketch-input.js';
import * as sketchModel from './viewport/sketch-model.js';
import { init as initPartUi } from './ui/part-ui.js';
import { init as initAsmUi } from './ui/asm-ui.js';
import { init as initRecorder, recInfo, recording, startRec, stopRec } from './ui/recorder.js';
import * as asm from './document/asm.js';
import * as movePm from './ui/move-pm.js';
import * as subasm from './document/subasm.js';
import * as interf from './ui/interfere-pm.js';
import * as pattern from './ui/pattern-pm.js';
import * as asmTools from './ui/asm-tools.js';
import * as cadSrc from './document/cad-src.js';
import * as library from './document/library.js';
import * as libAsm from './document/lib-asm.js';
import * as cadReg from './cad/registry.js';
import * as part from './document/part.js';
import * as partFeat from './document/part-features.js';
import { pickBody } from './viewport/body-view.js';
import * as sketch from './cad/sketch.js';
import { init as initHelp } from './help/panel.js';
import { init as initMeasure } from './ui/measure-pm.js';
import sim from './api/index.js';

// Draw the toolbar icons, then wire up the interface, in the order the handlers were registered before the split.
fillIcons();
initAgentHold(tc); // first: the person's edits are held off while an agent's batch works, before any handler hears them
initUiDialogs();
initViewportPointer();
initViewportCameraControls();
initUiMateManager();
initUiContextMenu();
initUiLibrary();
initUiProperties();
initUiRibbon();
initProgDock({ ui: uiRibbon });
initUiKeyboard();
initViewportRenderLoop();
initSketchInput();
initPartUi();
initAsmUi();
initRecorder();
initHelp();
initMeasure();

function start() {
  libUseSrcs(); // part files of library components, so their parts can be built in the line
  renderLib();
  backdrop(); axes.visible = !!S.set.axes; sun.castShadow = !!S.set.shadow && S.mode === 'line';
  const saved = store.get(KEY);
  let doc = null;
  if (saved && Array.isArray(saved.items)) { const items = saved.items.map(fixItem).filter(Boolean).filter(i => !i.spawned); doc = { app: 'vsim3d', v: 2, title: String(saved.title || ''), items, mates: fixMates(saved.mates, new Set(items.map(i => i.id))), ...logicOf({ ...saved, items }) }; S.isDemo = !!saved.demo; }
  if (!doc) { doc = demoDoc(); S.isDemo = true; }
  resize();
  loadDoc(doc);
  requestAnimationFrame(frame);
}
start();
// window.sim is the public API for scripts and AI agents (src/api, docs/API.md).
window.sim = sim;
window.__app = { progDock, sfcSVG, movePm, subasm, interf, pattern, asmTools, library, libAsm, renderStats, rec: { startRec, stopRec, recording, recInfo }, asm, libEnv, cadSrc, cadReg, axes, factory, tc, loadDoc, newItem, toggleCsys, dragPlane, panState: () => pan, S, world, scene, grid, select, addPreset, attachTo, detach, setFixed, openMate, mateClick, mateOK, mateCancel, M_setType, matePreview, menuAt, delMate, featFromHit, pickFeat, play, resetSim, stepOnce, undo, redo, del, dup, view, applyField, camera, controls, PRESETS, advance, openDesigner, closeDesigner, newComponent, saveToLibrary, libList, libDelete, partAction, cad, cadReady, part, partFeat, pickBody, sketch, setTool, convertPicks, sketchModel, editDim, parseValue };
