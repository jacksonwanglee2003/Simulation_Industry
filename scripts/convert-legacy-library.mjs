// Convert the parts of a component library (or a .component.json) made in the old Component Designer
// into Part environment parts: each part becomes a real B-rep solid of the same shape and place, kept
// with its features in the entry's srcs, so mates and motions still fit and the parts export to STEP.
//   node scripts/convert-legacy-library.mjs library/components.json [out.json]
import fs from 'fs';
import { legacyFeats } from '../src/cad/legacy.js';
import { srcKey } from '../src/cad/registry.js';
import { fixPart } from '../src/equipment/sketch.js';

const [inp, out = inp] = process.argv.slice(2);
if (!inp) { console.error('usage: node scripts/convert-legacy-library.mjs <library or component file> [out]'); process.exit(1); }
const o = JSON.parse(fs.readFileSync(inp, 'utf8'));
let n = 0;
function convert(def, srcs) {
  const ids = new Set();
  def.items = def.items.map(it => {
    if (it.type !== 'part') return it;
    const src = { kind: 'part', name: it.name, feats: legacyFeats(fixPart(it.part)) }, key = srcKey(src);
    srcs[key] = src; ids.add(it.id); n++;
    const { part, ...rest } = it;
    return { ...rest, type: 'cad', src: key, body: 0 };
  });
  for (const m of def.mates || []) for (const k of ['a', 'b', 'c', 'd']) if (m[k] && ids.has(m[k].id)) m[k].mi = 0;
}
if (o.kind === 'library') for (const c of o.components) { c.srcs = c.srcs || {}; convert(c.def, c.srcs); if (!Object.keys(c.srcs).length) delete c.srcs; }
else if (o.kind === 'component') { o.parts = o.parts || {}; convert(o, o.parts); }
else { console.error('not a library or component file'); process.exit(1); }
fs.writeFileSync(out, JSON.stringify(o, null, 1) + '\n');
console.log(`converted ${n} part${n === 1 ? '' : 's'} into ${out}`);
