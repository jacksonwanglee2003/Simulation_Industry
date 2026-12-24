// STEP files for the Assembly tests, made with the same OpenCascade kernel the app runs (occt-wasm in Node).
// `node test/lib/step-fixtures.mjs` writes them into test/fixtures/ so they can also be tried in a browser.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { kernel } from './kernel.mjs';

const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
// a turn of a° about Z, then a move
const RZ = (a, x, y, z) => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return [c, -s, 0, x, s, c, 0, y, 0, 0, 1, z]; };
// a turn of 90° about Y (the part's Z becomes X), then a move
const RY90 = (x, y, z) => [0, 0, 1, x, 0, 1, 0, y, -1, 0, 0, z];

// gearbox.step: an assembly with a nested sub-assembly, names, colors and turned parts.
//  Base (200 × 120 × 10 plate, red) at the origin
//  Shaft A, Shaft B: Ø10 × 60 shafts standing on the plate at (50, 60) and (130, 60), the same part twice
//  Gears (sub-assembly, 40 mm up): Pinion Ø60 × 10 at (50, 60), Wheel Ø100 × 10 at (130, 60), turned 30° about Z
//  Rack: 160 × 20 × 20 bar lying along X, Pin: Ø8 × 50 lying along X (turned 90° about Y) at (0, -40, 30)
export async function gearbox(k) {
  k = k || await kernel();
  const plate = k.makeBox(200, 120, 10), shaft = k.makeCylinder(5, 60), pin = k.makeCylinder(4, 50);
  const pinion = k.makeCylinder(30, 10), wheel = k.makeCylinder(50, 10), rack = k.makeBox(160, 20, 20);
  const doc = k.createXCAFDocument(); doc.setLengthUnit('mm');
  try {
    const sub = doc.addShape(k.makeCompound([k.located(pinion, T(50, 60, 0)), k.located(wheel, RZ(30, 130, 60, 0))]), { assembly: true, name: 'Gears' });
    const [p1, p2] = doc.getChildren(sub); doc.setName(p1, 'Pinion'); doc.setName(p2, 'Wheel');
    doc.setColor(doc.getReferredLabel(p1), [0.1, 0.3, 0.8]); doc.setColor(doc.getReferredLabel(p2), [0.2, 0.6, 0.2]);
    const root = doc.addShape(k.makeCompound([k.located(plate, T(0, 0, 0)), k.located(shaft, T(50, 60, 10)), k.located(shaft, T(130, 60, 10)), k.located(rack, T(20, -60, 0)), k.located(pin, RY90(0, -40, 30))]), { assembly: true, name: 'Gearbox' });
    const ch = doc.getChildren(root);
    ['Base', 'Shaft A', 'Shaft B', 'Rack', 'Pin'].forEach((n, i) => doc.setName(ch[i], n));
    doc.setColor(doc.getReferredLabel(ch[0]), [0.8, 0.1, 0.1]);
    doc.addReference(root, sub, { matrix: T(0, 0, 40) });
    return doc.exportSTEP();
  } finally { doc.close(); k.releaseAll(); }
}
// Where each part of gearbox.step is: world box [min, max] of each component by name (for the Wheel, turned
// 30°, the box of its own 100 × 100 box turned with it: 130 ± 68.3, 60 ± 68.3).
export const GEARBOX_BOX = {
  Base: [[0, 0, 0], [200, 120, 10]], 'Shaft A': [[45, 55, 10], [55, 65, 70]], 'Shaft B': [[125, 55, 10], [135, 65, 70]],
  Pinion: [[20, 30, 40], [80, 90, 50]], Wheel: [[61.70, -8.30, 40], [198.30, 128.30, 50]], Rack: [[20, -60, 0], [180, -40, 20]], Pin: [[0, -44, 26], [50, -36, 34]],
};
// block.step: one plain 80 × 40 × 30 box with no assembly structure (a single part).
export async function block(k) {
  k = k || await kernel();
  const b = k.makeBox(80, 40, 30), t = k.exportStep(b); k.releaseAll(); return t;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const k = await kernel(), dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
  fs.writeFileSync(path.join(dir, 'gearbox.step'), await gearbox(k));
  fs.writeFileSync(path.join(dir, 'block.step'), await block(k));
  console.log('wrote test/fixtures/gearbox.step and block.step');
}
