// OpenCascade for the Node tests: the same occt-wasm kernel the CAD worker runs, without its console output.
import { OcctKernel } from 'occt-wasm';
import createModule from 'occt-wasm/dist/occt-wasm.js';
export const kernel = () => OcctKernel.init({ createModule: o => createModule({ ...o, print() {}, printErr() {} }) });
