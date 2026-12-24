// Meshes of CAD part sources (a .part.json part or a STEP file), by source key: filled once the CAD
// worker has built them, read by the 'cad' item builder. Documents only name the source key and the
// body, so undo snapshots and saved lines stay small; files carry the sources themselves.
export const MESH = new Map(); // key -> { bodies: [{ name, mesh, volume, bbox }], inst? } or { err }
export const WANT = new Set(); // keys a build asked for that have no mesh yet
export const bodiesOf = key => { const e = MESH.get(key); return e && e.bodies ? e.bodies : null; };
export const errorOf = key => { const e = MESH.get(key); return e && e.err || ''; };
// Placed copies of the bodies of a STEP assembly read with its structure: [{ body, m, name, color }], or null.
export const instOf = key => { const e = MESH.get(key); return e && e.inst || null; };
export function bodyOf(key, i) {
  const b = bodiesOf(key);
  if (!b) { if (!MESH.has(key)) WANT.add(key); return null; }
  return b[i || 0] || null;
}
// Key of a source: a hash of what it is made of, so the same part inserted twice shares one mesh.
export function srcKey(src) {
  const t = JSON.stringify(src.kind === 'step' ? (src.xcaf ? ['stepx', src.text] : ['step', src.text]) : ['part', src.feats || []]);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); }
  return 's' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + t.length.toString(36);
}
