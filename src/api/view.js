// sim.view: the 3D view: standard views, Zoom to Fit, the camera, a picture of the view, the theme and the
// status bar toggles (Grid, Snap, Field of View, Building, Shadows, Origin).
import * as THREE from 'three';
import { invalidate } from '../core/redraw.js';
import { S } from '../core/state.js';
import { $ } from '../core/util.js';
import { editing } from '../document/part.js';
import { fitView, isoView, normalTo } from '../ui/part-ui.js';
import { viewImage } from '../ui/ribbon.js';
import { controls, fitClip } from '../viewport/camera-controls.js';
import { camera } from '../viewport/scene.js';
import { view } from '../viewport/views.js';
import { def, fail, listen, mode, oneOf, vec } from './core.js';

const V = (name, meta, fn) => def('view', name, meta, fn);
const NAMES = { iso: 'iso', isometric: 'iso', top: 'top', front: 'front', right: 'side' };
V('list', {
  summary: "The standard views of the current mode: 'iso', 'top', 'front', 'right' (in Part: 'iso' and 'normal', which looks straight at the sketch or picked plane).",
  params: [], returns: 'string[]', example: 'sim.view.list()',
}, () => mode() === 'part' ? ['iso', 'normal'] : ['iso', 'top', 'front', 'right']);
const camJSON = () => ({ position: vec(camera.position), target: vec(controls.target), up: vec(camera.up), fov: camera.fov });
V('set', {
  summary: 'Turn the camera to a standard view and fit the model, as the view toolbar buttons and the keys 1-4 do (in Part: Isometric and Normal To).',
  params: [{ name: 'name', type: 'string', required: true, desc: "'iso', 'top', 'front', 'right' (Part: 'iso', 'normal')" }],
  returns: 'the camera, as sim.view.camera()', example: "sim.view.set('top')",
}, name => {
  if (mode() === 'part') {
    oneOf('sim.view.set', 'name', name, ['iso', 'normal']);
    if (name === 'iso') isoView(); else { const f = editing(), pl = f ? f.plane : S.pe.plane; if (!pl) fail('REFUSED', 'sim.view.set: Normal To needs a sketch open or a plane picked'); normalTo(pl); }
  } else { oneOf('sim.view.set', 'name', name, Object.keys(NAMES)); view(NAMES[name]); }
  invalidate(); return camJSON();
});
V('fit', {
  summary: 'Zoom to Fit: the whole model in view (F).',
  params: [], returns: 'the camera', example: 'sim.view.fit()',
}, () => { if (mode() === 'part') fitView(); else view('iso'); invalidate(); return camJSON(); });
V('camera', {
  summary: 'The camera: position and target (the point it orbits about) in mm, up direction, vertical field of view in degrees.',
  params: [], returns: '{ position, target, up, fov }', example: 'sim.view.camera()',
}, camJSON);
V('setCamera', {
  summary: 'Place the camera: position and/or target (mm), field of view (degrees, 10 to 90). Z stays up.',
  params: [{ name: 'opts', type: 'object', required: true }, { name: 'opts.position', type: 'number[3]', desc: 'Camera position (mm)' },
    { name: 'opts.target', type: 'number[3]', desc: 'Point looked at (mm)' }, { name: 'opts.fov', type: 'number', desc: 'Vertical field of view (degrees)' }],
  returns: 'the camera', example: 'sim.view.setCamera({ position: [3000, -3000, 2500], target: [0, 0, 500] })',
}, o => {
  if (o.fov != null && !(o.fov >= 10 && o.fov <= 90)) fail('BAD_ARG', 'sim.view.setCamera: fov must be from 10 to 90 degrees');
  const p = o.position ? new THREE.Vector3(...o.position) : camera.position.clone(), t = o.target ? new THREE.Vector3(...o.target) : controls.target.clone();
  if (p.distanceTo(t) < 1e-6) fail('BAD_ARG', 'sim.view.setCamera: the position and the target must differ');
  camera.position.copy(p); controls.target.copy(t);
  if (o.fov != null) camera.fov = o.fov;
  camera.updateProjectionMatrix(); controls.update(); fitClip(); invalidate();
  return camJSON();
});
V('screenshot', {
  summary: 'A picture of the 3D view as a data: URL (what Export PNG saves, without the selection box and handles). Only the 3D canvas, not the toolbars or labels over it.',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.type', type: 'string', default: "'png'", desc: "'png' or 'jpeg'" }],
  returns: '{ dataUrl, width, height, type }', example: "const { dataUrl } = sim.view.screenshot();",
}, (o = {}) => {
  const t = oneOf('sim.view.screenshot', 'opts.type', o.type || 'png', ['png', 'jpeg']);
  const url = viewImage('image/' + t), c = document.querySelector('#stage canvas');
  if (!url) fail('UNSUPPORTED', 'sim.view.screenshot: this browser could not read the 3D view (no WebGL picture)');
  return { dataUrl: url, width: c ? c.width : 0, height: c ? c.height : 0, type: 'image/' + t };
});
V('theme', {
  summary: "The interface theme: 'dark' or 'light'.",
  params: [], returns: "'dark' | 'light'", example: 'sim.view.theme()',
}, () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
V('setTheme', {
  summary: 'Switch the dark or light theme, as the moon/sun button does (kept in this browser).',
  params: [{ name: 'theme', type: 'string', required: true, desc: "'dark' or 'light'" }],
  returns: "'dark' | 'light'", example: "sim.view.setTheme('light')",
}, t => { oneOf('sim.view.setTheme', 'theme', t, ['dark', 'light']); if ((document.documentElement.dataset.theme === 'light' ? 'light' : 'dark') !== t) listen(() => $('#bTheme').click()); return t; });
const SETS = { grid: 'grid', snap: 'snap', fov: 'fieldOfView', hall: 'building', shadow: 'shadows', axes: 'origin' };
const settings = () => Object.fromEntries(Object.entries(SETS).map(([k, n]) => [n, !!S.set[k]]));
V('settings', {
  summary: 'The view toggles of the status bar: grid, snap, fieldOfView (camera fields of view), building (the factory hall), shadows, origin (axes).',
  params: [], returns: '{ grid, snap, fieldOfView, building, shadows, origin }', example: 'sim.view.settings()',
}, settings);
V('setSettings', {
  summary: 'Turn view toggles on or off, as their buttons on the status bar do (kept in this browser).',
  params: [{ name: 'opts', type: 'object', required: true }, ...Object.values(SETS).map(n => ({ name: 'opts.' + n, type: 'boolean' }))],
  returns: 'the settings', example: 'sim.view.setSettings({ building: false, shadows: false })',
}, o => {
  for (const [k, n] of Object.entries(SETS)) if (o[n] != null && !!S.set[k] !== o[n]) { const b = document.querySelector(`[data-set="${k}"]`); if (b) b.click(); }
  return settings();
});
