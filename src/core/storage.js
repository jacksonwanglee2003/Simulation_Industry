// localStorage wrapper. KEY holds the current design, KEYSET the view settings.
export const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { } } };
export const KEY = 'vsim3d-doc', KEYSET = 'vsim3d-set';
