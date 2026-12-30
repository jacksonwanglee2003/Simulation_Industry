// Agent B3, round 7 — the mechanical types through the API and files: params are checked as the other types'
// (an option not in the list, a number where a select wants a string, a value under the minimum, an unknown key:
// BAD_ARG naming what is allowed); update redraws the model (profile length and orientation, guide blocks, servo
// gearbox, cylinder rod) as one Undo step; a hand-edited file with bad mechanical values opens and draws (numbers
// that are no number get the default and are reported); the Properties panel shows the fields (ratio only with a
// gearbox); docs/API.md has the types and presets.
import { simPage } from './lib/sim-page.mjs';
import fs from 'fs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const world = A.world;
const $ = s => d.querySelector(s);
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
// the model's box in the line frame (every mesh but the instanced details)
const box = id => {
  const r = world.rt.get(id); r.g.updateMatrixWorld(true);
  const mn = { x: Infinity, y: Infinity, z: Infinity }, mx = { x: -Infinity, y: -Infinity, z: -Infinity };
  r.g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const a = o.geometry.attributes.position.array, e = o.matrixWorld.elements;
    for (let i = 0; i < a.length; i += 3) {
      const p = { x: e[0] * a[i] + e[4] * a[i + 1] + e[8] * a[i + 2] + e[12], y: e[1] * a[i] + e[5] * a[i + 1] + e[9] * a[i + 2] + e[13], z: e[2] * a[i] + e[6] * a[i + 1] + e[10] * a[i + 2] + e[14] };
      for (const k of 'xyz') { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    }
  });
  return { min: mn, max: mx };
};
const finite = id => { let ok2 = true; world.rt.get(id).g.traverse(o => { if (o.isMesh) { for (const v of o.geometry.attributes.position.array) if (!Number.isFinite(v)) { ok2 = false; break; } } }); return ok2; };

sim.app.new({ title: 'Mech API' }); await P.sleep(40);
// ---- validation
{
  const cases = [
    [{ type: 'profile', params: { ser: '5050' } }, /ser must be one of "2020", "3030", "4040", "4545", "4080"/],
    [{ type: 'profile', params: { ser: 4040 } }, /ser must be one of/],
    [{ type: 'guide', params: { size: '20' } }, /size must be one of 15, 20, 25, 30/],
    [{ type: 'guide', params: { L: 50 } }, /params\.L \(Rail length\) must be at least 100 mm, got 50/],
    [{ type: 'servo', params: { gb: 'harmonic' } }, /gb must be one of "none", "pl"/],
    [{ type: 'aircyl', params: { bore: 45 } }, /bore must be one of 12, 16, 20, 25, 32, 40, 50, 63/],
    [{ type: 'cup', params: { D: 30, cup: 1 } }, /Vacuum Cup has no parameter cup\. Parameters: D, style, hl/],
    [{ preset: 'belt', params: { z1: NaN } }, /params\.z1 .* must be a finite number/],
    [{ preset: 'fence', params: { H: 100 } }, /params\.H \(Height\) must be at least 300 mm/],
    [{ type: 'gripper', params: { open: true } }, /open must be one of 1, 0/],
  ];
  const n0 = S.doc.items.length, bad = [];
  for (const [o, re] of cases) { const e = await P.err(() => sim.line.add(o)); if (!e || e.code !== 'BAD_ARG' || !re.test(e.message)) bad.push(`${JSON.stringify(o)} → ${e ? e.code + ' ' + e.message.slice(0, 120) : 'no error'}`); }
  ok(!bad.length && S.doc.items.length === n0, `bad mechanical params are BAD_ARG naming what is allowed, nothing added (${cases.length} cases) · ${bad.join(' | ')}`);
  const e = await P.err(() => sim.line.list({ type: 'servoX' }));
  ok(e && e.code === 'BAD_ARG' && /"servo"/.test(e.message) && /"aircyl"/.test(e.message), 'list({ type }) with a typo names the mechanical types too');
  const e2 = await P.err(() => sim.line.list({ type: 'guide20' }));
  ok(e2 && /'guide20' is a preset id: its type is 'guide'/.test(e2.message), 'a preset id given as a type says its type');
}
// ---- update redraws, one Undo step each
{
  const pr = sim.line.add({ preset: 'prof40', pos: [0, 0, 0] });
  ok(near(box(pr.id).max.z, 1000) && near(box(pr.id).min.z, 0), 'a profile 40 × 40 × 1000 stands 1000 high from the floor');
  const u0 = sim.app.state().undo ?? null;
  sim.line.update(pr.id, { params: { L: 500, orient: 'x' } });
  const b = box(pr.id);
  ok(near(b.max.x - b.min.x, 500) && near(b.max.z, 40) && near(b.min.z, 0) && near(b.min.x, -250), `update { L: 500, orient: 'x' } lays it along X, centred, 40 high (${(b.max.x - b.min.x).toFixed(1)} × ${(b.max.z - b.min.z).toFixed(1)})`);
  sim.line.update(pr.id, { params: { ser: '4080', orient: 'y' } });
  const b2 = box(pr.id);
  ok(near(b2.max.y - b2.min.y, 500) && near(b2.max.z, 80) && near(b2.max.x - b2.min.x, 40), `4080 lying along Y stands on its 40 side, 80 high (${(b2.max.x - b2.min.x).toFixed(1)} × ${(b2.max.y - b2.min.y).toFixed(1)} × ${(b2.max.z - b2.min.z).toFixed(1)})`);
  const top = sim.line.add({ preset: 'angle40', on: pr.id });
  ok(near(top.world.pos[2], 80), `its top mount is on its top face when lying (z ${top.world.pos[2]})`);
  sim.app.undo(); sim.app.undo();
  ok(S.doc.items.find(i => i.id === pr.id).p.orient === 'x' && !S.doc.items.some(i => i.id === top.id), 'Undo takes back the add, then the update, one step each');
  const g = sim.line.add({ preset: 'guide20', pos: [0, 1000, 0] }), own0 = world.rt.get(g.id).own.length;
  sim.line.update(g.id, { params: { blocks: 2 } });
  ok(world.rt.get(g.id).own.length === own0 + 1, `2 blocks: one more pickable mesh, after the others (mates keep their indices) (${own0} → ${world.rt.get(g.id).own.length})`);
  const sv = sim.line.add({ preset: 'servo400', pos: [0, 2000, 0] }), L0 = box(sv.id).max.x;
  sim.line.update(sv.id, { params: { gb: 'pl', ratio: 50 } });
  const L1 = box(sv.id).max.x;
  sim.line.update(sv.id, { params: { ratio: 5 } });
  const L2 = box(sv.id).max.x;
  ok(L1 > L0 + 60 && L2 < L1 && L2 > L0, `a gearbox lengthens the servo forward (+X), a 2-stage ratio more (${L0.toFixed(0)} → ${L1.toFixed(0)} → ${L2.toFixed(0)})`);
  const cy = sim.line.add({ preset: 'cylC32', pos: [0, 3000, 0] }), x0 = box(cy.id).max.x;
  sim.line.update(cy.id, { params: { ext: 1 } });
  ok(near(box(cy.id).max.x - x0, 50, 0.5), `Rod Extended puts the rod out by the stroke (${(box(cy.id).max.x - x0).toFixed(1)} mm)`);
}
// ---- Properties: the fields, ratio only with a gearbox
{
  const sv = sim.line.add({ preset: 'servo400', pos: [800, 0, 0] });
  sim.app.select(sv.id); await P.sleep(30);
  const keys = () => [...d.querySelectorAll('#pane [data-k^="p."]')].map(e => e.dataset.k);
  ok(keys().join() === 'p.F,p.gb,p.rpm', `the servo's Properties: Flange size, Gearbox, Motor speed (round 9) (${keys().join(', ')})`);
  sim.line.update(sv.id, { params: { gb: 'pl' } }); await P.sleep(30);
  ok(keys().join() === 'p.F,p.gb,p.ratio,p.rpm', `with a gearbox, Gear ratio too (${keys().join(', ')})`);
  const sel = d.querySelector('#pane [data-k="p.F"]');
  sel.value = '130'; sel.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(30);
  ok(S.doc.items.find(i => i.id === sv.id).p.F === 130, `picking 130 in the panel stores the number 130 (${JSON.stringify(S.doc.items.find(i => i.id === sv.id).p.F)})`);
}
// ---- a hand-edited file
{
  const items = [
    { id: 'm1', type: 'profile', name: 'P', p: { ser: 'xyz', L: 'abc', orient: 'q' } },
    { id: 'm2', type: 'guide', name: 'G', p: { size: 'abc', L: '700', x: 1e9, blocks: 7 } },
    { id: 'm3', type: 'servo', name: 'S', p: { F: 55, gb: 'pl', ratio: 'x' } },
    { id: 'm4', type: 'belt', name: 'B', p: { z1: 3, z2: 500, C: 10, bw: 0 } },
    { id: 'm5', type: 'cup', name: 'C', p: { D: null, style: 'zz', hl: -40 }, pos: [0, 0, 500] },
    { id: 'm6', type: 'gripper', name: 'R', p: { bore: 99, Lf: 0, open: 'x' }, pos: [0, 0, 500] },
    { id: 'm7', type: 'aircyl', name: 'A', p: { style: 'iso', bore: 12, S: 0, ext: 1 } },
    { id: 'm8', type: 'fence', name: 'F', p: { W: 10, H: 10, clear: 9999 } },
    { id: 'm9', type: 'screw', name: 'W', p: { d: 0, lead: 7, L: 5, x: -1e6 } },
  ];
  const r = await sim.app.loadDocument({ app: 'vsim3d', v: 2, title: 'Edited', items, mates: [] });
  ok(S.doc.items.length === items.length && items.every(i => world.rt.get(i.id) && finite(i.id)), 'a hand-edited file with bad mechanical values opens and every part draws without NaN');
  const def = (r.defaulted || []).map(x => `${x.name}.${x.param}`);
  ok(def.includes('P.L') && def.includes('G.size') && def.includes('S.ratio') && def.includes('C.D') && !def.includes('G.L'), `numbers that are no number get the default and are reported (${def.join(', ')}); a numeric string is read as the number`);
  ok(S.doc.items.find(i => i.id === 'm2').p.L === 700, 'guide L "700" → 700');
}
// ---- docs/API.md has the types and presets (made from sim.line.types() / presets())
{
  const md = fs.readFileSync('docs/API.md', 'utf8');
  const types = ['profile', 'angle', 'foot', 'caster', 'fence', 'guide', 'screw', 'servo', 'coupling', 'bearing', 'belt', 'aircyl', 'gripper', 'cup'];
  ok(types.every(t => md.includes(`| \`${t}\` |`)), 'docs/API.md lists every mechanical type');
  ok(sim.line.presets().filter(p => types.includes(p.type)).every(p => md.includes(`| \`${p.id}\` | \`${p.type}\` |`)), 'docs/API.md lists every mechanical preset');
  ok(/\*\*Mechanical parts\.\*\*|Mechanical parts/.test(md), 'docs/API.md has the Mechanical parts placement row');
}
P.end();
