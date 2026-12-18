// The operations the CAD worker runs on the OpenCascade kernel. Each takes and returns plain data,
// so the same code runs in the browser's worker, in Node tests and wherever a test supplies a kernel.
import { meshOf } from './mesh.js';

export function makeOps(k) {
  return {
    ping: () => 'pong',
    // Bodies in a STEP file, each as a mesh with its face and edge tables.
    importStep({ text }) {
      const sh = k.importStep(text), solids = k.getSubShapes(sh, 'solid');
      const bodies = (solids.length ? solids : [sh]).map((s, i) => ({ name: `Body ${i + 1}`, mesh: meshOf(k, s), volume: k.getVolume(s) }));
      k.releaseAll();
      return { bodies };
    },
    // A box, for checking that the kernel answers with a real mesh.
    box({ x = 10, y = 10, z = 10 } = {}) {
      const b = k.makeBox(x, y, z), r = { mesh: meshOf(k, b), step: k.exportStep(b), volume: k.getVolume(b) };
      k.releaseAll();
      return r;
    },
  };
}
