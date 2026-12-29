// Agent C (tester), round 7: the public API of the new types: sim.line.types() (kinds per field and option, numeric
// options of the mechanical selects), add with type and with preset, update with bad option values, out-of-range
// numbers and params of another kind (consistent with the docs), list({ type }) for every new type, get().optics for
// every camera kind (and none for lights and mechanical parts), a telecentric lens left on a camera whose kind has no
// lens, describe() entries, docs/API.md up to date.
import { simPage } from './lib/sim-page.mjs';
import { spawnSync } from 'child_process';

const P = await simPage();
const { ok, sim, err } = P;
const J = x => JSON.stringify(x);
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const E = async f => (await err(f)) || { code: 'none', message: '' };

const T = sim.line.types(), PR = sim.line.presets();
const NEW = ['profile', 'angle', 'foot', 'caster', 'fence', 'guide', 'screw', 'servo', 'coupling', 'bearing', 'belt', 'aircyl', 'gripper', 'cup', 'camera', 'light'];
const ty = t => T.find(x => x.type === t);

// ======== types(): kinds and options
{
  const bad = [];
  for (const t of ['camera', 'light']) {
    const kinds = ty(t).params.find(p => p.key === 'kind').options.map(o => o.value);
    for (const p of ty(t).params) {
      if (p.kinds && !(p.kinds.length && p.kinds.every(k => kinds.includes(k)))) bad.push(`${t}.${p.key} kinds ${J(p.kinds)}`);
      for (const o of p.options || []) if (o.kinds && !o.kinds.every(k => kinds.includes(k))) bad.push(`${t}.${p.key}=${o.value} kinds ${J(o.kinds)}`);
      if (p.options && !p.options.some(o => o.value === p.default)) bad.push(`${t}.${p.key} default ${J(p.default)} not an option`);
    }
  }
  ok(!bad.length, 'camera and light: every kinds list names real kinds, every select default is one of its options · ' + bad.join(' | '));
  const nums = [];
  for (const t of NEW) for (const p of ty(t).params) if (p.options && typeof p.default === 'number' && !p.options.every(o => typeof o.value === 'number')) nums.push(`${t}.${p.key}`);
  ok(!nums.length, 'a select whose default is a number has numeric option values (mechanical sizes, light on, show) · ' + nums.join(', '));
  ok(NEW.every(t => ty(t) && ty(t).category && ty(t).summary && ty(t).params.length), 'every new type is in sim.line.types() with a category, summary and params');
  // a field that applies to every kind has no kinds; one for some kinds has them (the doc says so)
  const lightAll = ty('light').params.filter(p => !p.kinds).map(p => p.key).join();
  ok(lightAll === 'kind,H,col,on', 'light params for every kind: kind, H, col, on · ' + lightAll);
  const bl = ty('camera').params.find(p => p.key === 'bl');
  ok(bl.max === 90 || (bl.maxOf && bl.maxOf.offset != null) || /90/.test(bl.hint || ''), 'camera bl: its 90 mm limit is given in types() (max, or at least the hint) · ' + J(bl));
  ok(bl.max === 90, 'camera bl: types() gives the limit add/update enforce as a machine-readable max (as min is) · ' + J(bl));
}

sim.app.new({ title: 'api' });

// ======== add with type and with preset, list({ type }) for each new type
{
  const bad = [], made = {};
  let x = -4000;
  for (const t of NEW) {
    try { const a = sim.line.add({ type: t, pos: [x, 3000, t === 'camera' || t === 'light' ? 1200 : 0] }); x += 200; made[t] = [a.id]; if (a.type !== t || a.label !== ty(t).label) bad.push(`${t}: type/label ${a.type}/${a.label}`); }
    catch (e) { bad.push(`${t}: ${e.message}`); }
  }
  for (const p of PR.filter(p => NEW.includes(p.type))) {
    try { const a = sim.line.add({ preset: p.id, pos: [x, 3500, p.type === 'camera' || p.type === 'light' ? 1200 : 0] }); x += 150; made[p.type].push(a.id); } catch (e) { bad.push(`${p.id}: ${e.message}`); }
  }
  ok(!bad.length, 'every new type adds by type (its label) and every new preset by preset · ' + bad.join(' | '));
  const lb = NEW.filter(t => J(sim.line.list({ type: t }).map(i => i.id).sort()) !== J(made[t].slice().sort()));
  ok(!lb.length, 'list({ type }) gives exactly the components of that type, for every new type · ' + lb.join(', '));
  // get: optics for cameras only; lens/aim for cameras only
  const g = NEW.flatMap(t => made[t].map(id => sim.line.get(id)));
  const wrong = g.filter(c => (c.type === 'camera') !== ('optics' in c) || (c.type === 'camera') !== ('lens' in c)).map(c => c.name);
  ok(!wrong.length, 'optics, lens and aim on cameras only (no light or mechanical part has them) · ' + wrong.join(', '));
  // the defaults a preset gives are exactly the type's keys
  const keys = PR.filter(p => NEW.includes(p.type)).filter(p => J(Object.keys(p.params).sort()) !== J(ty(p.type).params.map(q => q.key).sort())).map(p => p.id);
  ok(!keys.length, 'every new preset\'s params have exactly its type\'s keys · ' + keys.join(', '));
}

// ======== optics for every camera kind
{
  const o = (params, preset = 'cam') => sim.line.get(sim.line.add({ preset, pos: [0, -3000, 1200], params }).id).optics;
  const area = o({}), smart = o({ kind: 'smart' }), line = o({}, 'lsc4k'), tele = o({}, 'camTele');
  const has = (x, ks) => ks.every(k => k in x);
  ok(has(area, ['sensor', 'mmPerPx', 'mmPerPxY', 'focal', 'focalStd']) && !('lineRateAt100' in area) && !('magnification' in area), 'area: sensor, mm/px across and down, focal, standard focal · ' + J(area));
  ok(has(smart, ['sensor', 'mmPerPx', 'mmPerPxY', 'focal', 'focalStd']) && !('lineRateAt100' in smart), 'smart: as an area camera · ' + J(smart));
  ok(has(line, ['sensor', 'mmPerPx', 'focal', 'focalStd', 'lineRateAt100', 'lineRateMax']) && !('mmPerPxY' in line) && near(line.sensor[1], 0.00704, 1e-6), 'line: sensor one pixel high, line rates, no mm/px down · ' + J(line));
  ok(tele.focal === null && tele.magnification > 0, 'telecentric: no focal length, a magnification · ' + J(tele));
  ok([area, smart, line, tele].every(x => x.sensor.every(Number.isFinite) && Number.isFinite(x.mmPerPx)), 'all finite');
  // a telecentric camera switched to kind smart keeps lens 'tele' (lens is for kind area only): it is no telecentric
  // camera any more (the model draws a smart camera's lens), so its optics are an FA lens's
  const tc = sim.line.add({ preset: 'camTele', pos: [500, -3000, 1200] });
  sim.line.update(tc.id, { params: { kind: 'smart' } });
  const st = sim.line.get(tc.id);
  ok(st.params.lens === 'tele' && st.optics.focal !== null && !('magnification' in st.optics), `a camTele switched to kind smart: optics of the smart camera's FA lens, not telecentric · lens ${st.params.lens} · ${J(st.optics)}`);
  // and get → update of it passes; setting lens back to 'fa' on the smart camera is refused (lens is area only): the
  // leftover can not be cleared without going back to area
  const e = await E(() => sim.line.update(tc.id, { params: { lens: 'fa' } }));
  ok(e.code === 'BAD_ARG' && /lens/.test(e.message), 'lens on a smart camera: BAD_ARG naming its kinds · ' + e.message);
  const rt = await E(() => sim.line.update(tc.id, { params: sim.line.get(tc.id).params }));
  ok(rt.code === 'none', 'its get → update round trip passes · ' + rt.message);
}

// ======== update: bad options, out of range, params of another kind (as the docs say)
{
  const lt = sim.line.add({ preset: 'ring', pos: [0, -2000, 1000] });
  const cases = [
    ['light kind typo', () => sim.line.update(lt.id, { params: { kind: 'rng' } }), /must be one of/],
    ['light col not an option', () => sim.line.update(lt.id, { params: { col: 'yellow' } }), /must be one of/],
    ['light on true (not 1)', () => sim.line.update(lt.id, { params: { on: true } }), /must be one of/],
    ['light D below min', () => sim.line.update(lt.id, { params: { D: 5 } }), /at least 20/],
    ['light H negative', () => sim.line.update(lt.id, { params: { H: -1 } }), /at least 0/],
    ['light L on a ring (bar, line, back, flatdome, coaxial only)', () => sim.line.update(lt.id, { params: { L: 300 } }), /kind/],
    ['light tilt on a ring', () => sim.line.update(lt.id, { params: { tilt: 20 } }), /kind/],
    ['light D NaN', () => sim.line.update(lt.id, { params: { D: NaN } }), /finite number/],
    ['light D as a string', () => sim.line.update(lt.id, { params: { D: '150' } }), /finite number/],
  ];
  const gv = sim.line.add({ preset: 'guide20', pos: [0, -2500, 0] });
  const sv = sim.line.add({ preset: 'servo400', pos: [300, -2500, 0] });
  const fe = sim.line.add({ preset: 'fence', pos: [600, -2500, 0] });
  const bt = sim.line.add({ preset: 'belt', pos: [900, -2500, 0] });
  cases.push(
    ['guide size 17', () => sim.line.update(gv.id, { params: { size: 17 } }), /must be one of/],
    ['guide size "20" (string)', () => sim.line.update(gv.id, { params: { size: '20' } }), /must be one of/],
    ['guide L below 100', () => sim.line.update(gv.id, { params: { L: 50 } }), /at least 100/],
    ['servo F 50', () => sim.line.update(sv.id, { params: { F: 50 } }), /must be one of/],
    ['servo gb planetary', () => sim.line.update(sv.id, { params: { gb: 'harmonic' } }), /must be one of/],
    ['fence clear negative', () => sim.line.update(fe.id, { params: { clear: -10 } }), /at least 0/],
    ['fence a camera param', () => sim.line.update(fe.id, { params: { wd: 100 } }), /no parameter wd/],
    ['belt teeth 5', () => sim.line.update(bt.id, { params: { z1: 5 } }), /at least 10/],
  );
  const bad = [];
  for (const [n, f, re] of cases) { const e = await E(f); if (e.code !== 'BAD_ARG' || !re.test(e.message)) bad.push(`${n}: ${e.code} ${e.message}`); }
  ok(!bad.length, `bad values are BAD_ARG with a message that says why (${cases.length} cases) · ${bad.join(' | ')}`);
  ok(sim.line.get(lt.id).params.kind === 'ring' && sim.line.get(gv.id).params.size === 20, 'nothing changed');
  // a whole number of teeth / pixels: a fractional value is a mistake
  const frac = [];
  for (const [n, f] of [['belt z1 20.5', () => sim.line.update(bt.id, { params: { z1: 20.5 } })], ['camera resX 1920.5', () => sim.line.update(sim.line.list({ type: 'camera' })[0].id, { params: { resX: 1920.5 } })]]) { const e = await E(f); if (e.code !== 'BAD_ARG') frac.push(n + ' accepted'); }
  ok(!frac.length, 'a count (teeth, sensor pixels) must be a whole number · ' + frac.join(', '));
  // with kind in the same patch the other kind's params are taken
  const r = await E(() => sim.line.update(lt.id, { params: { kind: 'bar', L: 300, tilt: 20 } }));
  ok(r.code === 'none' && sim.line.get(lt.id).params.L === 300 && sim.line.get(lt.id).params.tilt === 20, 'kind bar with L and tilt in the same patch: taken · ' + r.message);
  // back to ring: L and tilt stay as they are (round trip still passes)
  const r2 = await E(() => sim.line.update(lt.id, { params: { kind: 'ring' } }));
  const g = sim.line.get(lt.id);
  const r3 = await E(() => sim.line.update(lt.id, { params: g.params }));
  ok(r2.code === 'none' && r3.code === 'none', 'back to ring, and its get → update round trip passes · ' + r2.message + r3.message);
  // add with a preset and a param of another kind
  const a1 = await E(() => sim.line.add({ preset: 'bar', params: { D: 50 } }));
  ok(a1.code === 'BAD_ARG' && /kind/.test(a1.message), 'add a Bar Light with D (rings, domes, spots): BAD_ARG · ' + a1.message);
  const a2 = await E(() => sim.line.add({ type: 'light', params: { L: 300 } }));
  ok(a2.code === 'BAD_ARG' && /give kind/.test(a2.message), 'add a light (kind ring) with L: BAD_ARG saying to give the kind · ' + a2.message);
  const a3 = await E(() => sim.line.add({ type: 'light', params: { kind: 'line', L: 300, tilt: 10 } }));
  ok(a3.code === 'none', 'add a line light with L and tilt: taken · ' + a3.message);
  const a4 = await E(() => sim.line.add({ preset: 'back', params: { wd: 0 } }));
  ok(a4.code === 'BAD_ARG', 'add a Backlight with wd (not for a backlight): BAD_ARG · ' + a4.message);
  // a smart camera's integrated light on an area camera
  const cam = sim.line.add({ preset: 'cam', pos: [1500, -2000, 1200] });
  const a5 = await E(() => sim.line.update(cam.id, { params: { ilc: 'red' } }));
  ok(a5.code === 'BAD_ARG' && /'smart'/.test(a5.message), 'ilc on an area camera: BAD_ARG naming kind smart · ' + a5.message);
  // switching to line with the area camera's trig 'off' is fine (off and logic are for every kind)
  const a6 = await E(() => sim.line.update(cam.id, { params: { kind: 'line' } }));
  ok(a6.code === 'none' && sim.line.get(cam.id).params.kind === 'line', 'an area camera with trig off becomes a line-scan camera without giving trig · ' + a6.message);
  // the guide's block position past the rail: taken (the model clamps it), a camera on the block stays on the rail
  sim.line.update(gv.id, { params: { x: 5000 } });
  const c2 = sim.line.add({ preset: 'cam', on: gv.id });
  const wx = sim.line.get(c2.id).world.pos[0], gx = sim.line.get(gv.id).world.pos[0], L = sim.line.get(gv.id).params.L;
  ok(Math.abs(wx - gx) <= L / 2 + 1e-6, `a guide's block x 5000 on a 600 rail: the block (and a camera on it) stays on the rail · camera x ${wx - gx} from the rail centre`);
}

// ======== describe() and the docs
{
  const d = sim.describe('line');
  const add = d.find(x => x.name === 'add' || x.name === 'line.add' || /add$/.test(x.name));
  ok(add && /Parallel Gripper|Vacuum Cup/.test(add.summary) && /backlight/i.test(add.summary), 'describe: line.add documents the gripper / cup hang and the backlight');
  const get = d.find(x => /get$/.test(x.name));
  ok(get && /optics/.test(get.returns), 'describe: line.get returns optics');
  const list = d.find(x => /list$/.test(x.name));
  ok(list && NEW.every(t => J(list.params).includes(t)), 'describe: line.list names every new type in opts.type');
  const run = sim.describe('run');
  ok(run.find(x => /inspect$/.test(x.name)) && /line-scan|scan line/i.test(run.find(x => /inspect$/.test(x.name)).summary), 'describe: run.inspect says what a line-scan camera gives');
  const r = spawnSync(process.execPath, ['scripts/gen-api-docs.mjs', '--check'], { encoding: 'utf8' });
  ok(r.status === 0, 'docs/API.md is up to date (gen-api-docs --check) · ' + (r.stdout + r.stderr).trim().slice(0, 200));
  // the types table of docs/API.md (and the Help API topic) says which kinds a param is for, as the spec asks ("(kinds: line)")
  const md = (await import('fs')).readFileSync('docs/API.md', 'utf8');
  const camRow = md.split('\n').find(l => l.startsWith('| `camera` |')) || '', ltRow = md.split('\n').find(l => l.startsWith('| `light` |')) || '';
  ok(/`lr` Max line rate[^;]*kinds?:? ?'?line/.test(camRow) && /`tilt` Tilt[^;]*kinds?/.test(ltRow), 'docs/API.md types table: the camera\'s lr and the light\'s tilt name the kinds they are for · ' + (camRow.match(/`lr`[^;]*/) || [''])[0] + ' · ' + (ltRow.match(/`tilt`[^;]*/) || [''])[0]);
  const trigTxt = (camRow.match(/`trig`[^;]*/) || [''])[0];
  ok(/pass[^,]*line/i.test(trigTxt), 'and the trig option pass says it is for line-scan cameras · ' + trigTxt);
  const conv = sim.describe('line').length && sim.help.topic('api') ? sim.help.topic('api').text : '';
  ok(/Line-scan camera/.test(conv) && /Lights/.test(conv) && /Mechanical parts/.test(conv), 'the API Help topic has the PLACEMENT rows Line-scan camera, Lights, Mechanical parts');
}
P.end();
