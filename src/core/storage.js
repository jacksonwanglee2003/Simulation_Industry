// localStorage wrapper. KEY holds the current design, KEYSET the view settings, KEYDRAFT the component
// open in the Component Designer, KEYLIB the components saved to the library in this browser and KEYPART
// the part open in the Part environment and KEYASM the assembly open in the Assembly environment.
export const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { } } };
export const KEY = 'vsim3d-doc', KEYSET = 'vsim3d-set', KEYDRAFT = 'vsim3d-draft', KEYLIB = 'vsim3d-lib', KEYPART = 'vsim3d-part', KEYASM = 'vsim3d-asm';
