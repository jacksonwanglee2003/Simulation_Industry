// localStorage wrapper. KEY holds the current design, KEYSET the view settings, KEYDRAFT the component
// open in the Component Designer and KEYLIB the components saved to the library in this browser.
export const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { } } };
export const KEY = 'vsim3d-doc', KEYSET = 'vsim3d-set', KEYDRAFT = 'vsim3d-draft', KEYLIB = 'vsim3d-lib';
