// Round 7 fixes, engine level: one rule for a telecentric lens and one icon mapping (kinds.js) used by the model,
// inspection, optics and icons; an ISO-style air cylinder under bore 32 is compact for the model and the icon alike;
// air cylinder rods have the standard diameters (ISO 15552, CQ2 compact); a file opened with an invalid value gets the
// default and names it in fixedNumbers() for numeric choices, counts with a fraction, a camera body past 90 mm and
// a trigger of another kind (a line-scan camera's 'every' opens as 'pass'); valid values are kept.
import { PRESETS, TYPES, fixItem, fixedNumbers, newItem, visionIcon } from '../src/equipment/catalog.js';
import { BORES, cylIso, isTele, visionIcon as vi2 } from '../src/equipment/kinds.js';
import { aircylLayout } from '../src/equipment/builders/mech.js';
import { camTop } from '../src/equipment/builders/vision.js';
import { opticsCalc } from '../src/simulation/vision.js';
import { eqKey } from '../src/ui/icons.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
const J = x => JSON.stringify(x);

// ======== one telecentric rule, one icon mapping
{
  const cp = over => ({ ...TYPES.camera.p, ...over });
  ok(isTele(cp({ lens: 'tele' })) && !isTele(cp({ lens: 'tele', kind: 'smart' })) && !isTele(cp({ lens: 'tele', kind: 'line' })) && !isTele(cp({})), 'isTele: lens tele on an area camera only');
  ok(visionIcon === vi2, 'catalog.visionIcon is kinds.visionIcon (one mapping)');
  const rows = [['area', 'tele', 'camTele'], ['smart', 'tele', 'camSmart'], ['line', 'tele', 'camLine'], ['area', 'fa', 'camArea']];
  const bad = rows.filter(([kind, lens, want]) => { const p = cp({ kind, lens }); return eqKey({ type: 'camera', p, pos: [0, 0, 0] }) !== want || visionIcon('camera', p) !== want; });
  ok(!bad.length, 'eqKey and visionIcon give the same camera icon for every kind / lens, a lens tele left on a smart or line camera ignored · ' + J(bad));
  const lk = TYPES.light.size.find(f => f.k === 'kind').opts.map(o => o[0]);
  ok(lk.every(kind => eqKey({ type: 'light', p: { kind }, pos: [0, 0, 0] }) === visionIcon('light', { kind })), 'eqKey gives visionIcon\'s icon for every light kind');
  const st = cp({ kind: 'smart', lens: 'tele' }), sf = cp({ kind: 'smart', lens: 'fa' });
  ok(J(opticsCalc(st)) === J(opticsCalc(sf)) && camTop(st) === camTop(sf), 'a smart camera\'s optics and model height do not depend on a lens tele left on it');
}

// ======== air cylinder: one ISO rule (model and icon), standard rods
{
  const bad = [];
  for (const style of ['iso', 'compact']) for (const bore of BORES) {
    const p = { ...TYPES.aircyl.p, style, bore }, L = aircylLayout(p), key = eqKey({ type: 'aircyl', p, pos: [0, 0, 0] });
    if (L.iso !== cylIso(p) || key !== (L.iso ? 'cylIso' : 'cylCompact')) bad.push(`${style} ${bore}: iso ${L.iso}, icon ${key}`);
  }
  ok(!bad.length, 'an air cylinder\'s icon follows how it is drawn (ISO from bore 32; a smaller ISO bore is compact) · ' + bad.join(', '));
  const rod = (style, bore) => 2 * aircylLayout({ ...TYPES.aircyl.p, style, bore }).rr;
  const iso = [[32, 12], [40, 16], [50, 20], [63, 20]], cq = [[12, 6], [16, 8], [20, 10], [25, 12], [32, 16], [40, 16], [50, 20], [63, 20]];
  ok(iso.every(([b, d]) => rod('iso', b) === d) && cq.every(([b, d]) => rod('compact', b) === d), 'rod diameters from ISO 15552 (32→12, 40→16, 50→20, 63→20) and CQ2 (12→6 … 63→20) · ' + J([iso.map(([b]) => rod('iso', b)), cq.map(([b]) => rod('compact', b))]));
  ok(cylIso({ style: 'iso' }) && aircylLayout({ style: 'iso' }).bore === 50, 'no bore at all: the type\'s default 50 (ISO)');
}

// ======== the Pneumatic Cylinder preset: the same icon in the library and in the tree (a Linear Axis)
{
  const pr = PRESETS.find(p => p.id === 'cyl'), it = newItem(pr.type, { p: pr.p });
  ok(eqKey(pr) === eqKey(it) && eqKey(it) === 'linear', 'cyl: preset and item show the same icon · ' + eqKey(pr) + ' / ' + eqKey(it));
  const diff = PRESETS.filter(p => !['part', 'cad', 'custom'].includes(p.type)).filter(p => eqKey(p) !== eqKey(newItem(p.type, { p: p.p }))).map(p => p.id);
  ok(!diff.length, 'every preset\'s library icon is its item\'s tree icon · ' + diff.join(', '));
}

// ======== open: invalid values are repaired (choice → default, count rounded, past max / below min clamped) and named
// (fix2, R7-14 / review N1-N2: a fraction for a count and a value past max were set to the type's default; they now
// keep what the file meant, as the Properties panel repairs a typed value)
{
  fixedNumbers();
  const open = (type, p) => fixItem({ id: type + '1', type, name: type, p });
  const D = (type, k) => TYPES[type].p[k];
  // [type, params in the file, { param: value after open }] (each param in it named once in defaulted)
  const cases = [
    ['guide', { size: 17, blocks: 3 }, { size: D('guide', 'size'), blocks: D('guide', 'blocks') }], ['servo', { F: 55 }, { F: D('servo', 'F') }], ['light', { on: 2 }, { on: D('light', 'on') }], ['camera', { show: 7 }, { show: D('camera', 'show') }],
    ['belt', { z1: 20.5, z2: 40 }, { z1: 21 }], ['camera', { resX: 1920.5, resY: 1200 }, { resX: 1921 }], ['camera', { bl: 120 }, { bl: 90 }],
    ['conveyor', { ngEvery: 2.5 }, { ngEvery: 3 }], ['belt', { z1: 9.4 }, { z1: 10 }], ['camera', { wd: -5, resX: 10 }, { wd: 10, resX: 64 }], ['conveyor', { v: -50 }, { v: 0 }],
    ['camera', { kind: 'line', trig: 'every' }, { trig: 'pass' }], ['camera', { kind: 'area', trig: 'pass' }, { trig: 'every' }],
    ['camera', { kind: 'smart', lens: 'tele', trig: 'every' }, {}], ['guide', { size: '25', blocks: '2' }, {}], ['light', { on: true }, {}], ['camera', { bl: 90, resX: 4096 }, {}],
    ['camera', { bl: 'abc' }, { bl: D('camera', 'bl') }],
  ];
  const bad = [];
  for (const [type, p, want] of cases) {
    const it = open(type, p), got = fixedNumbers().map(x => x.param).sort(), keys = Object.keys(want).sort();
    if (J(got) !== J(keys) || keys.some(k => it.p[k] !== want[k])) bad.push(`${type} ${J(p)}: named ${J(got)}, values ${J(keys.map(k => it.p[k]))}, want ${J(want)}`);
  }
  ok(!bad.length, 'open: a choice off its options gets the default, a fraction for a count is rounded, a value past max or below min is clamped, a trigger of another kind is mapped, each named once; valid values (numeric strings, true for 1, a lens tele hidden on a smart camera) are kept · ' + bad.join(' | '));
  // a maximum that follows another field is not applied on open: an old file's linear axis with a longer carriage opens as it is
  const ax = open('linear', { L: 300, Lc: 400 });
  ok(ax.p.Lc === 400 && !fixedNumbers().length, 'open: a linear axis with Lc past L − 10 (maxOf) opens as it is, nothing named · ' + J(ax.p.Lc));
  const l = open('camera', { kind: 'line', trig: 'every' }), a = open('camera', { kind: 'area', trig: 'pass' }); fixedNumbers();
  ok(l.p.trig === 'pass' && a.p.trig === 'every', 'a line-scan camera\'s trig every opens as pass, an area camera\'s pass as every · ' + l.p.trig + ', ' + a.p.trig);
  const g = open('guide', { size: '25', blocks: '2' }), s = open('camera', { kind: 'smart', lens: 'tele' }); fixedNumbers();
  ok(g.p.size === 25 && g.p.blocks === 2 && s.p.lens === 'tele', 'a numeric string and true are read as their option; a hidden lens stays as saved (ignored by kind smart)');
}

// ======== field flags: int and maxV
{
  const f = (t, k) => [...TYPES[t].size, ...TYPES[t].motion, ...(TYPES[t].feed || []), ...(TYPES[t].insp || [])].find(x => x.k === k);
  ok(['z1', 'z2'].every(k => f('belt', k).int) && ['resX', 'resY'].every(k => f('camera', k).int) && f('conveyor', 'ngEvery').int && !f('camera', 'px').int, 'counts are int fields: belt teeth, sensor pixels, every N-th NG (not the pixel size)');
  ok(f('camera', 'bl').maxV === 90, 'camera bl has its 90 mm max');
}
