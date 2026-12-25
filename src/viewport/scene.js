// The three.js scene: renderer, camera, lights, grid, the factory building and the World instance.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $ } from '../core/util.js';
import { World, makeCsys } from '../simulation/world.js';
import { makeFactory } from './factory.js';
import { makeLook } from './look.js';

export const stage = $('#stage');
export let renderer;
try {
  // Multisampled edges, but no kept drawing buffer (Save as PNG draws just before it reads).
  renderer = window.__testRenderer || new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false, powerPreference: 'default' });
} catch (e) { renderer = null; }
if (!renderer) {
  $('#nogl').style.display = 'grid';
  renderer = { domElement: document.createElement('canvas'), setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
}
export const canvas = renderer.domElement;
canvas.tabIndex = 0;
stage.prepend(canvas);
// One pixel per CSS pixel: on a high-DPI screen this draws a quarter of the pixels of the full resolution.
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

export const scene = new THREE.Scene();
export const CAM_FOV = 38; // vertical field of view of the 3D view (View Through Camera narrows it, a standard view restores it)
export const camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 5, 100000);
camera.up.set(0, 0, 1);
camera.position.set(-2600, -3400, 2600);

const look = makeLook(renderer, scene), ground = look.floor;
export const sun = look.sun;
// The factory building around the line; the Building button shows or hides it.
export const factory = makeFactory(scene, look);
factory.setVisible(!!S.set.hall);
export const grid = new THREE.Group(); scene.add(grid);
// Layout grid: faint 100 mm lines and 1 m lines that line up with the floor slabs.
function makeGrid(dark) {
  grid.clear();
  const mk = (div, color, op, z) => {
    const g = new THREE.GridHelper(12000, div, color, color);
    g.material.transparent = true; g.material.opacity = op; g.material.depthWrite = false;
    g.rotation.x = Math.PI / 2; g.position.z = z; g.userData.nopick = 1; grid.add(g);
  };
  mk(120, dark ? 0x0d0e10 : 0x24272b, dark ? 0.16 : 0.1, 0.5);
  mk(12, dark ? 0x0b0c0d : 0x1d2024, dark ? 0.34 : 0.22, 0.8);
}
// Global coordinate system at the ground origin, in the same colors as each component's own (X red, Y green, Z blue).
export const axes = makeCsys(400); axes.name = 'global-csys'; axes.position.z = 1; scene.add(axes);

export const world = new World(scene);
export const selBox = new THREE.Box3(), selHelper = new THREE.Box3Helper(selBox, 0x4c9aff); selHelper.visible = false; scene.add(selHelper);

const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches; };
// Part, Assembly and Library get a plain white graphics area, as in SolidWorks. The floor, the layout grid and
// the factory hall show only in Layout (S.mode 'line'), where the line is simulated.
let backKey = null;
export const plainBack = () => S.mode !== 'line';
export function backdrop() {
  const plain = plainBack(), d = isDark(), key = d + '|' + plain;
  grid.visible = !plain && !!S.set.grid;
  if (key === backKey) return;
  if (backKey === null || backKey.split('|')[0] !== String(d)) makeGrid(d);
  backKey = key;
  stage.style.background = look.setTheme(d, plain);
  grid.visible = !plain && !!S.set.grid;
}
function applyTheme() { backKey = null; backdrop(); }
applyTheme();
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch (_) { }
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
