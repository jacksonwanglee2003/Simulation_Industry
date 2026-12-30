// What a sensor of each kind sees, as plain numbers (round 8): its sensing geometry in its own frame, the rated
// sensing distances of proximity sensors (IEC 60947-5-2) and the material factors, the colour distance of a colour
// sensor, and the static figures that Properties and sim.line.get(id).sensing show. No THREE, no DOM: Node-testable.
// world.js updateSensors() tests these segments against the products every step; the 3D models
// (equipment/builders/sensor.js) may draw zones from them.
//
// The sensor's own frame: origin on the surface it is mounted on (a belt, the floor), Z up.
// - retro, thru, fiber (two-ended beams) and curtain: beams from (0, −L/2, z) to (0, +L/2, z) along local Y
//   (dir 'y') or from (−L/2, 0, z) to (L/2, 0, z) along X (dir 'x'); z = h (a curtain: h, h + pitch, ...).
// - fork: one beam of length gap (the slot) centred on the origin, at height h.
// - one-sided kinds (diffuse, color, ind, cap, ultra, laser, limit): a lens point a and a unit axis u: dir 'y'
//   a = (0, −off, h), u = +Y; dir 'x' a = (−off, 0, h), u = +X; dir 'z' (looking down) a = (0, 0, h), u = −Z.
// - encoder, cylsw: no geometry (they read a conveyor's belt travel, a cylinder's position).
import { SENSOR_KINDS, sBarrel, sDir, sKind } from '../equipment/kinds.js';

// Rated sensing distance Sn (mm) by barrel size, [flush, non-flush]: inductive on mild steel (Fe 360, IEC 60947-5-2),
// capacitive on earthed metal.
export const SN_IND = { 8: [1.5, 2.5], 12: [2, 4], 18: [5, 8], 30: [10, 15] };
export const SN_CAP = { 12: [4, 8], 18: [8, 12], 30: [15, 25] };
// Reduction factors: the part of Sn a product of that material is seen at (0: not seen at all).
export const MAT_IND = { steel: 1, alu: 0.4, card: 0, plastic: 0, wood: 0, glass: 0 };
export const MAT_CAP = { steel: 1, alu: 1, glass: 0.6, plastic: 0.5, wood: 0.5, card: 0.3 };
export const ASSURED = 0.81;   // assured operating distance Sa = 0.81 · Sn
export const CONE = 6;         // ultrasonic sound cone, ± degrees
export const CONTACT = 6;      // limit switch: the contact zone in front of its roller, mm
export const MAX_BEAMS = 400;  // light curtain beams at most

const rnd = (x, q = 100) => Math.round(x * q) / q;
// The rated Sn of an inductive or capacitive sensor (mm); null for the other kinds.
export function snRated(p) {
  const k = sKind(p), t = k === 'ind' ? SN_IND : k === 'cap' ? SN_CAP : null;
  if (!t) return null;
  const row = t[sBarrel(p)] || t[18];
  return row[p.face === 'nonflush' ? 1 : 0];
}
// The reach (mm) of an inductive or capacitive sensor for a product of material mat (an unknown material: cardboard).
export function matFactor(p, mat) {
  const k = sKind(p), t = k === 'ind' ? MAT_IND : k === 'cap' ? MAT_CAP : null;
  if (!t) return 1;
  return t[mat] != null ? t[mat] : t.card;
}
export function snFor(p, mat) { const sn = snRated(p); return sn == null ? null : sn * matFactor(p, mat); }

// Distance between two colours #rrggbb in % (Euclidean RGB distance / (255·√3) × 100: 0 the same, 100 black to white).
// An invalid colour is Infinity (it matches nothing).
const rgb = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
export function colorDist(a, b) {
  const x = rgb(a), y = rgb(b); if (!x || !y) return Infinity;
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / (255 * Math.sqrt(3)) * 100;
}
export const colorMatch = (c, p) => colorDist(c, p.tcol) <= +p.ctol + 1e-9;

// The lens of a one-sided sensor: point a, unit axis u and two unit normals n1, n2 (u × n1 = n2 up to sign), local.
export function lensAxis(p) {
  const d = sDir(p), h = +p.h || 0, off = +p.off || 0;
  if (d === 'z') return { a: [0, 0, h], u: [0, 0, -1], n1: [1, 0, 0], n2: [0, 1, 0] };
  if (d === 'x') return { a: [-off, 0, h], u: [1, 0, 0], n1: [0, 1, 0], n2: [0, 0, 1] };
  return { a: [0, -off, h], u: [0, 1, 0], n1: [1, 0, 0], n2: [0, 0, 1] };
}
const add = (a, u, s) => [a[0] + u[0] * s, a[1] + u[1] * s, a[2] + u[2] * s];
// A beam of length len centred on the origin at height z, along the sensor's dir (Y or X).
const beam = (p, len, z) => sDir(p) === 'x' ? [[-len / 2, 0, z], [len / 2, 0, z]] : [[0, -len / 2, z], [0, len / 2, z]];
// The number of beams of a light curtain: one every pitch from h to h + Hc, at most MAX_BEAMS.
export const curtainN = p => Math.max(1, Math.min(MAX_BEAMS, Math.floor(Math.max(0, +p.Hc || 0) / Math.max(1, +p.pitch || 10) + 1e-9) + 1));
// The rays of an ultrasonic sensor: the axis and four tilted by the cone half-angle towards ±n1 and ±n2 (unit vectors).
export function coneRays(ax, deg = CONE) {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), out = [ax.u];
  for (const n of [ax.n1, ax.n2]) for (const g of [1, -1]) out.push([ax.u[0] * c + n[0] * s * g, ax.u[1] * c + n[1] * s * g, ax.u[2] * c + n[2] * s * g]);
  return out;
}

// The segments a sensor senses along, in its own frame: [[a, b], ...] ([x, y, z] each). The first one is the main
// one (the beam, the axis; the swept test uses it). ind / cap: the axis and four parallel rays ±0.35·M off it (the face),
// each the rated Sn long (a product's material scales it, matFactor). ultra: the axis and four rays tilted ±6°, laser
// the axis, from rMin to rMax. curtain: every beam, lowest first. encoder, cylsw: none.
export function sensorSegs(p) {
  const k = sKind(p), h = +p.h || 0;
  if (k === 'retro' || k === 'thru' || k === 'fiber') return [beam(p, +p.L, h)];
  if (k === 'fork') return [beam(p, +p.gap, h)];
  if (k === 'curtain') { const n = curtainN(p), out = []; for (let i = 0; i < n; i++) out.push(beam(p, +p.L, h + i * (+p.pitch || 10))); return out; }
  if (k === 'encoder' || k === 'cylsw') return [];
  const ax = lensAxis(p);
  if (k === 'diffuse' || k === 'color') return [[ax.a, add(ax.a, ax.u, +p.Sn || 0)]];
  if (k === 'limit') return [[ax.a, add(ax.a, ax.u, CONTACT)]];
  if (k === 'ind' || k === 'cap') {
    const sn = snRated(p), o = 0.35 * sBarrel(p), out = [[ax.a, add(ax.a, ax.u, sn)]];
    for (const n of [ax.n1, ax.n2]) for (const g of [o, -o]) { const a = add(ax.a, n, g); out.push([a, add(a, ax.u, sn)]); }
    return out;
  }
  const r0 = Math.max(0, +p.rMin || 0), r1 = Math.max(r0, +p.rMax || 0);
  return (k === 'ultra' ? coneRays(ax) : [ax.u]).map(u => [add(ax.a, u, r0), add(ax.a, u, r1)]);
}

// The resolution of a distance sensor's value: a laser with a range up to 1000 mm (triangulation) 0.01 mm, else 1 mm.
export const resolution = p => sKind(p) === 'laser' && +p.rMax <= 1000 ? 0.01 : 1;
export const roundTo = (x, q) => q < 1 ? Math.round(x * 100) / 100 : Math.round(x);

// The host a sensor reads (walking up what it moves with): an encoder's conveyor, a cylinder switch's linear axis,
// reject pusher or air cylinder. items: the document's items. null when it has none.
export const HOST_TYPES = { encoder: ['conveyor'], cylsw: ['linear', 'pusher', 'aircyl'] };
export function sensorHost(items, it) {
  const types = HOST_TYPES[sKind(it.p)]; if (!types) return null;
  const by = id => items.find(i => i.id === id), seen = new Set([it.id]);
  for (let c = it.parent && by(it.parent.id); c && !seen.has(c.id); c = c.parent && by(c.parent.id)) {
    if (types.includes(c.type)) return c;
    seen.add(c.id);
  }
  return null;
}

// What a sensor's settings mean, for Properties and sim.line.get(id).sensing (no run needed):
// { kind, unit, beam? (mm: L, or a fork's gap), Sn?, Sa?, onAlu?, factors?, range? [near, far], resolution?, beams?,
//   mmPerPulse?, contact?, host? (encoder, cylsw: the id of the conveyor / cylinder it reads, or null) }.
export function sensing(p, host) {
  const k = sKind(p), o = { kind: k, unit: SENSOR_KINDS[k].unit || null };
  if (k === 'retro' || k === 'thru' || k === 'fiber' || k === 'curtain') o.beam = +p.L;
  if (k === 'fork') o.beam = +p.gap;
  if (k === 'diffuse' || k === 'color') o.Sn = +p.Sn;
  if (k === 'ind' || k === 'cap') {
    const sn = snRated(p); Object.assign(o, { Sn: sn, Sa: rnd(ASSURED * sn), barrel: sBarrel(p) });
    if (k === 'ind') o.onAlu = rnd(sn * MAT_IND.alu);
    o.factors = { ...(k === 'ind' ? MAT_IND : MAT_CAP) };
  }
  if (k === 'ultra' || k === 'laser') { o.range = [+p.rMin, +p.rMax]; o.resolution = resolution(p); if (k === 'ultra') o.barrel = sBarrel(p); }
  if (k === 'curtain') { o.beams = curtainN(p); o.resolution = (+p.pitch || 10) + 4; }
  if (k === 'encoder') o.mmPerPulse = rnd(+p.wheel / +p.ppr, 1e6);
  if (k === 'limit') o.contact = CONTACT;
  if (k === 'encoder' || k === 'cylsw') o.host = host ? host.id : null;
  return o;
}
