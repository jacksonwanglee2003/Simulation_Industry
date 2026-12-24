// Mate catalog: each SolidWorks-style mate type, which feature kinds it accepts and its value fields.
// f: value fields shown in the PropertyManager. k = panel key, m = where the value is kept on the mate.
export const MATE = {
  coin: { g: 'std', l: 'Coincident', d: 'Puts the selected faces or axes on the same plane or line' },
  para: { g: 'std', l: 'Parallel', d: 'Keeps the selected faces or axes parallel' },
  perp: { g: 'std', l: 'Perpendicular', d: 'Keeps the selected faces or axes at 90°' },
  conc: { g: 'std', l: 'Concentric', d: 'Puts two cylindrical axes on the same line' },
  dist: { g: 'std', l: 'Distance', d: 'Keeps two parallel faces, two axes, an axis and a face, or vertices a set distance apart', f: [{ k: 'dist', m: 'v', l: 'Distance', u: 'mm' }] },
  angle: { g: 'std', l: 'Angle', d: 'Keeps two faces or axes at a set angle', f: [{ k: 'angle', m: 'v', l: 'Angle', u: '°', min: 0, max: 180 }] },
  lock: { g: 'std', l: 'Lock', d: 'Holds the position and orientation of one component relative to the other' },
  tan: { g: 'std', l: 'Tangent', d: 'Puts a cylindrical face tangent to a planar face or to another cylindrical face' },
  profile: { g: 'adv', l: 'Profile Center', d: 'Centers one face on another: faces touch and their centers line up', f: [{ k: 'off', m: 'v', l: 'Offset distance', u: 'mm' }] },
  sym: { g: 'adv', l: 'Symmetric', d: 'Makes two faces or axes mirror images of each other about a symmetry plane' },
  width: { g: 'adv', l: 'Width', d: 'Centers a tab between two faces (Centered constraint)' },
  path: { g: 'adv', l: 'Path Mate', d: 'Not available here: this app has no sketch paths to select', na: 1 },
  coupler: { g: 'adv', l: 'Linear/Linear Coupler', d: 'Moves one component along its direction by a ratio of how far the other one moves', f: [{ k: 'ratio', m: 'v', l: 'Ratio', u: 'mm : mm' }] },
  limdist: { g: 'adv', l: 'Limit Distance', d: 'Lets the distance between two faces vary between a minimum and a maximum', f: [{ k: 'dmax', m: 'v2', l: 'Maximum distance', u: 'mm' }, { k: 'dmin', m: 'v', l: 'Minimum distance', u: 'mm' }] },
  limang: { g: 'adv', l: 'Limit Angle', d: 'Lets the angle between two faces or axes vary between a minimum and a maximum', f: [{ k: 'amax', m: 'v2', l: 'Maximum angle', u: '°', min: 0, max: 180 }, { k: 'amin', m: 'v', l: 'Minimum angle', u: '°', min: 0, max: 180 }] },
  // Mechanical mates
  hinge: { g: 'mech', l: 'Hinge', d: 'Concentric and Coincident in one mate: the part only turns about the axis, optionally between angle limits', f: [{ k: 'hmax', m: 'v2', l: 'Maximum angle', u: '°', show: M => !!M.lim }, { k: 'hmin', m: 'v', l: 'Minimum angle', u: '°', show: M => !!M.lim }] },
  slot: { g: 'mech', l: 'Slot', d: 'Keeps a pin or axis in a slot: it slides along the slot and turns freely', f: [{ k: 'sd', m: 'v', l: 'Distance along slot', u: 'mm', show: M => M.con === 'dist' }, { k: 'sp', m: 'v', l: 'Percent along slot', u: '%', min: 0, max: 100, show: M => M.con === 'pct' }] },
  gear: { g: 'mech', l: 'Gear', d: 'Couples the turning of two parts about their axes by a ratio, like two gears in mesh', f: [{ k: 'ga', m: 'v', l: 'Ratio (first)', u: 'mm' }, { k: 'gb', m: 'v2', l: 'Ratio (second)', u: 'mm' }] },
  rack: { g: 'mech', l: 'Rack Pinion', d: 'Travel of the rack along its edge turns the pinion: one turn of the pinion moves the rack π × its pitch diameter', f: [{ k: 'pd', m: 'v', l: 'Pinion pitch diameter', u: 'mm' }] },
  screw: { g: 'mech', l: 'Screw', d: 'Concentric axes, and turning one part moves the other along the axis by the pitch', f: [{ k: 'pitch', m: 'v', l: 'Distance/revolution', u: 'mm' }] },
};
export const TOL = { mm: 0.1, deg: 0.1 };
// Advanced and mechanical mates take their selections slot by slot, like the PropertyManager's boxes.
export const isAdv = t => !!MATE[t] && MATE[t].g !== 'std';
export const groupOf = t => MATE[t] ? MATE[t].g : 'std';
// Values a mate keeps besides its numbers: hinge angle limits on or off, the slot's constraint.
export const SLOTCON = [['free', 'Free'], ['center', 'Center in slot'], ['dist', 'Distance along slot'], ['pct', 'Percent along slot']];

// Selection boxes of each type: [slot, box label, required kind or null].
export function slotsOf(t) {
  if (t === 'sym') return [['a', 'Entities to Mate', null], ['b', 'Entities to Mate', null], ['c', 'Symmetry Plane', 'plane']];
  if (t === 'width') return [['a', 'Width selections', 'plane'], ['b', 'Width selections', 'plane'], ['c', 'Tab selections', 'plane'], ['d', 'Tab selections', 'plane']];
  if (t === 'profile' || t === 'limdist') return [['a', 'Entities to Mate', 'plane'], ['b', 'Entities to Mate', 'plane']];
  if (t === 'hinge') return [['a', 'Concentric Selections', 'axis'], ['b', 'Concentric Selections', 'axis'], ['c', 'Coincident Selections', 'plane'], ['d', 'Coincident Selections', 'plane']];
  if (t === 'slot') return [['a', 'Mate Selections', 'axis'], ['b', 'Mate Selections', 'axis']];
  if (t === 'gear' || t === 'screw') return [['a', 'Mate Selections', 'axis'], ['b', 'Mate Selections', 'axis']];
  if (t === 'rack') return [['a', 'Rack', 'axis'], ['b', 'Pinion/Gear', 'axis']];
  return [['a', 'Entities to Mate', null], ['b', 'Entities to Mate', null]];
}
// Why a feature can't go in a slot, or '' when it can. kinds: function feature -> 'plane' | 'axis'.
export function slotProblem(t, slot, f, M, kindOf) {
  const req = (slotsOf(t).find(s => s[0] === slot) || [])[2], k = kindOf(f);
  if (k === 'point' && isAdv(t)) return 'A vertex takes Coincident and Distance only: select a face, edge or axis here';
  if (req && k !== req) return req === 'plane' ? 'Select a planar face here' : 'Select a cylindrical face here';
  if (t === 'width') {
    if (slot === 'b' && M.a && f.id !== M.a.id) return 'Both width selections must be on the same component';
    if (slot === 'd' && M.c && f.id !== M.c.id) return 'Both tab selections must be on the same component';
    if ((slot === 'c' || slot === 'd') && M.a && f.id === M.a.id) return 'The tab must be on a different component from the width selections';
    return '';
  }
  if (t === 'hinge') {
    if (slot === 'c' && M.a && f.id !== M.a.id) return 'Pick the coincident face on the same part as the first concentric selection';
    if (slot === 'd' && M.b && f.id !== M.b.id) return 'Pick the coincident face on the same part as the second concentric selection';
  }
  if (t === 'rack' && slot === 'a' && f.ek === 'circle') return 'Select a straight edge of the rack here';
  if (t === 'slot' && slot === 'b' && !f.q) return 'Select a face of a straight slot (round ends) here';
  if (slot === 'b' && M.a && f.id === M.a.id) return 'Both selections are on the same part. A mate joins two parts, so pick the second one on another part';
  if (t === 'sym' && slot === 'b' && M.a && kindOf(M.a) !== k) return 'Both entities must be the same kind: two faces or two axes';
  return '';
}

// Which mate types make sense for two feature kinds.
// edges: both selections are edges, which can also be made Coincident (straight edges on one line,
// circular edges centre on centre).
export function allowed(ka, kb, edges) {
  // a vertex: Coincident and Distance with a vertex, a face or an axis
  if (ka === 'point' || kb === 'point') return ['coin', 'dist'];
  if (ka === 'plane' && kb === 'plane') return ['coin', 'para', 'perp', 'dist', 'angle', 'lock'];
  if (ka === 'axis' && kb === 'axis') return edges ? ['coin', 'conc', 'para', 'perp', 'dist', 'angle', 'lock'] : ['conc', 'para', 'perp', 'dist', 'angle', 'lock', 'tan'];
  return ['coin', 'para', 'perp', 'dist', 'lock', 'tan'];
}
// two straight edges default to Coincident (on one line), as in SolidWorks; other axis pairs to Concentric
export const defType = (ka, kb, lines) => ka === 'axis' && kb === 'axis' && !lines ? 'conc' : 'coin';
// Types whose result depends on the alignment sign s.
export const usesSign = (t, ka, kb) => ka === 'point' || kb === 'point' ? false : t === 'dist' && ka === 'axis' ? false : ['coin', 'dist'].includes(t) ? ka === kb : ['para', 'conc', 'angle', 'profile', 'limdist', 'limang', 'coupler', 'tan', 'gear', 'rack', 'screw'].includes(t) || (t === 'perp' && ka !== kb);
