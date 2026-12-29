// Agent C (tester), round 7: the Properties panel and the mounts of the new types: every select of every new type
// stores a value of its option's type (numbers stay numbers), every kind of a light shows the fields that apply to it
// and only those (as sim.line.types() kinds say), a part mounted on a mechanical part follows its mount when a
// param moves it (guide block x, ball-screw nut x, air cylinder rod extended, profile orientation, servo frame),
// duplicate keeps a hanging part's params and parent.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const J = x => JSON.stringify(x);
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const pane = async id => { sim.app.select(id); await P.sleep(25); };
const keys = () => $$('#pane [data-k^="p."]').map(e => e.dataset.k.slice(2));
const T = sim.line.types();
const NEW = ['profile', 'angle', 'foot', 'caster', 'fence', 'guide', 'screw', 'servo', 'coupling', 'bearing', 'belt', 'aircyl', 'gripper', 'cup', 'camera', 'light'];

sim.app.new({ title: 'props' });

// ======== every select of every new type, picked in Properties, stores its option's value (number or string)
{
  const bad = [];
  let x = 0;
  for (const t of NEW) {
    const it = sim.line.add({ type: t, pos: [x, 0, t === 'camera' || t === 'light' ? 1200 : 0] }); x += 300;
    for (const f of T.find(y => y.type === t).params.filter(f => f.options)) {
      for (const o of f.options) {
        if (f.key === 'kind') continue;
        if (o.kinds && !o.kinds.includes(sim.line.get(it.id).params.kind)) continue;
        if (t === 'servo' && f.key === 'ratio') sim.line.update(it.id, { params: { gb: 'pl' } });
        await pane(it.id);
        const sel = $(`#pane select[data-k="p.${f.key}"]`);
        if (!sel) { if (!(f.kinds && !f.kinds.includes(sim.line.get(it.id).params.kind))) bad.push(`${t}.${f.key}: no select`); break; }
        sel.value = String(o.value); sel.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(5);
        const v = S.doc.items.find(i => i.id === it.id).p[f.key];
        if (v !== o.value) bad.push(`${t}.${f.key} = ${J(o.value)} stored as ${J(v)}`);
      }
    }
  }
  ok(!bad.length, 'every option of every select of the new types, picked in Properties, is stored as its value (numbers as numbers) · ' + bad.slice(0, 8).join(' | '));
}

// ======== each light kind shows exactly its fields in Properties
{
  const lt = sim.line.add({ preset: 'ring', pos: [0, 2000, 1000] });
  const ps = T.find(t => t.type === 'light').params, bad = [];
  for (const kind of ps.find(p => p.key === 'kind').options.map(o => o.value)) {
    sim.line.update(lt.id, { params: { kind } }); await pane(lt.id);
    const want = ps.filter(p => !p.kinds || p.kinds.includes(kind)).map(p => p.key).join(), got = keys().join();
    if (want !== got) bad.push(`${kind}: ${got} (want ${want})`);
  }
  ok(!bad.length, 'Properties of a light shows the fields its kind has (as types() kinds say), for every kind · ' + bad.join(' | '));
  const cam = sim.line.add({ preset: 'cam', pos: [500, 2000, 1200] });
  const cps = T.find(t => t.type === 'camera').params, cb = [];
  for (const [kind, trig] of [['area', 'off'], ['smart', 'off'], ['line', 'off'], ['area', 'every']]) {
    sim.line.update(cam.id, { params: { kind, trig } }); await pane(cam.id);
    const p = sim.line.get(cam.id).params;
    const want = cps.filter(f => (!f.kinds || f.kinds.includes(kind)) && (f.key !== 'period' || p.trig === 'every')).map(f => f.key).sort().join(), got = keys().sort().join();
    if (want !== got) cb.push(`${kind}/${trig}: ${got} (want ${want})`);
  }
  ok(!cb.length, 'Properties of a camera shows the fields its kind has, for every kind · ' + cb.join(' | '));
  // a number typed in Properties for a light: Di, tilt
  sim.line.update(lt.id, { params: { kind: 'bar' } }); await pane(lt.id);
  const tilt = $('#pane input[data-k="p.tilt"]'); tilt.value = '-25'; tilt.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(10);
  ok(S.doc.items.find(i => i.id === lt.id).p.tilt === -25, 'a tilt typed in Properties (−25°) is stored as the number −25');
}

// ======== a part on a mechanical mount follows it when a param moves the mount
{
  sim.app.new({ title: 'mounts' });
  const wpos = id => sim.line.get(id).world.pos;
  const g = sim.line.add({ preset: 'guide20', pos: [0, 0, 0] });
  const c = sim.line.add({ preset: 'cam', on: g.id });
  const x0 = wpos(c.id)[0];
  sim.line.update(g.id, { params: { x: 150 } });
  ok(near(wpos(c.id)[0] - x0, 150), `a camera on a guide block moves with the block (block x 0 → 150: camera x ${x0} → ${wpos(c.id)[0]})`);
  sim.app.undo();
  ok(near(wpos(c.id)[0], x0), 'Undo puts both back');
  const s = sim.line.add({ preset: 'screw16', pos: [0, 1000, 0] });
  const pl = sim.line.add({ preset: 'ring', on: s.id });
  const sx0 = wpos(pl.id)[0];
  sim.line.update(s.id, { params: { x: -100 } });
  ok(near(wpos(pl.id)[0] - sx0, -100), `a light on a ball-screw nut moves with the nut (x −100: ${sx0} → ${wpos(pl.id)[0]})`);
  const cy = sim.line.add({ preset: 'cylIso50', pos: [0, 2000, 0] });
  const gr = sim.line.add({ preset: 'grip16', on: cy.id });
  const S0 = sim.line.get(cy.id).params.S, gx0 = wpos(gr.id)[0];
  sim.line.update(cy.id, { params: { ext: 1 } });
  ok(near(wpos(gr.id)[0] - gx0, S0), `a gripper on an air cylinder's rod end moves out by the stroke when the rod is set extended (${S0} mm: ${gx0} → ${wpos(gr.id)[0]})`);
  const pr = sim.line.add({ preset: 'prof40', pos: [0, 3000, 0] });
  const top = sim.line.add({ preset: 'foot16', on: pr.id });
  const z0 = wpos(top.id)[2];
  sim.line.update(pr.id, { params: { orient: 'x' } });
  ok(near(z0, 1000) && near(wpos(top.id)[2], 40), `a part on a profile's top: on the end (z ${z0}) when vertical, on the top face (z 40) once it lies along X · z ${wpos(top.id)[2]}`);
  const sv = sim.line.add({ preset: 'servo400', pos: [0, 4000, 0] });
  const on = sim.line.add({ preset: 'angle40', on: sv.id });
  const h0 = wpos(on.id)[2];
  sim.line.update(sv.id, { params: { F: 130 } });
  ok(wpos(on.id)[2] > h0 + 50, `a bracket on a servo's body top rises with a bigger frame (60 → 130: z ${h0} → ${wpos(on.id)[2]})`);
  // duplicate a hanging gripper and a line-scan camera
  const arm = sim.line.add({ preset: 'arm', on: sim.line.add({ preset: 'post', pos: [2000, 0, 0] }).id });
  const gq = sim.line.add({ preset: 'grip16', on: arm.id, params: { Lf: 55, open: 0 } });
  const lc = sim.line.add({ preset: 'lsc8k', pos: [3000, 0, 1500], rot: [0, 0, 90], params: { sync: 'free' } });
  const d1 = sim.line.duplicate(gq.id), d2 = sim.line.duplicate(lc.id);
  const a = Array.isArray(d1) ? d1[0] : d1, b = Array.isArray(d2) ? d2[0] : d2;
  const ga = sim.line.get(a.id || a), gb = sim.line.get(b.id || b);
  ok(J(ga.params) === J(sim.line.get(gq.id).params) && ga.parent && ga.parent.id === arm.id && near(ga.pos[2], sim.line.get(gq.id).pos[2]), 'Duplicate of a gripper under a bracket: same params, same bracket, still hanging · ' + J({ p: ga.params, parent: ga.parent, pos: ga.pos }));
  ok(J(gb.params) === J(sim.line.get(lc.id).params) && J(gb.rot) === J(sim.line.get(lc.id).rot), 'Duplicate of a line-scan camera: same params (kind, sync, trig) and turn');
}
// ======== a hand-edited file: a numeric choice that is not one of its options (as a string choice is, it should get
// the default and be reported in defaulted, so that the get → update round trip passes)
{
  sim.app.new({ title: 'edited' });
  const items = [
    { id: 'g1', type: 'guide', name: 'G', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { size: 17, L: 600, x: 0, blocks: 3 } },
    { id: 's1', type: 'servo', name: 'S', pos: [500, 0, 0], rot: [0, 0, 0], parent: null, p: { F: 55, gb: 'none', ratio: 10 } },
    { id: 'l1', type: 'light', name: 'L', pos: [1000, 0, 1000], rot: [0, 0, 0], parent: null, p: { kind: 'ring', D: 120, on: 2 } },
    { id: 'c1', type: 'camera', name: 'C', pos: [1500, 0, 1200], rot: [0, 0, 0], parent: null, p: { show: 7 } },
    { id: 'k1', type: 'light', name: 'K', pos: [2000, 0, 1000], rot: [0, 0, 0], parent: null, p: { kind: 'ring', col: 'yellow' } },
  ];
  const r = await sim.app.loadDocument({ app: 'vsim3d', v: 2, title: 'Edited', items, mates: [] });
  const def = r.defaulted.map(x => `${x.id}.${x.param}`);
  ok(def.includes('k1.col'), 'a string choice not among its options (light col yellow) is reported in defaulted · ' + def.join(', '));
  const want = ['g1.size', 'g1.blocks', 's1.F', 'l1.on', 'c1.show'];
  ok(want.every(k => def.includes(k)), `a numeric choice not among its options (guide size 17, blocks 3, servo frame 55, light on 2, camera show 7) is reported in defaulted too, as loadDocument's doc says of choices · defaulted ${def.join(', ')}`);
  const rt = [];
  for (const i of items) { const e = await P.err(() => sim.line.update(i.id, { params: sim.line.get(i.id).params })); if (e) rt.push(`${i.id}: ${e.message}`); }
  ok(!rt.length, 'and the get → update round trip of each passes · ' + rt.join(' | '));
}
P.end();
