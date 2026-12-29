// Machine vision (r7, agent B2), engine level: the camera and light kinds build within the low-GPU budget and
// without NaN for defaults and odd values; old files open unchanged; the kinds of a field; the optics calc; the
// line-scan inspection (a product imaged only after it fully crossed the line; full / focus / NG; encoder vs
// free-run aspect; a product on the line at the start; Line Logic arming; a Camera result rule on a scan result).
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { PRESETS, TYPES, fixItem, fixedNumbers, newItem } from '../src/equipment/catalog.js';
import { BUILD } from '../src/equipment/builders/index.js';
import { camTop, lightDims, lightHang } from '../src/equipment/builders/vision.js';
import { inspect, opticsCalc } from '../src/simulation/vision.js';
import { fixLogic } from '../src/simulation/logic.js';
import { eventRow, lineStats } from '../src/simulation/stats.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const pre = id => PRESETS.find(p => p.id === id);
const fromPreset = (id, over = {}) => { const p = pre(id); return newItem(p.type, { ...p, p: { ...(p.p || {}), ...over } }); };

// what a model is made of: meshes and lines, triangles, NaN in any position, a pickable main body
function stats(it) {
  const r = BUILD[it.type](it); let meshes = 0, tris = 0, nan = false, own = 0;
  r.g.traverse(o => {
    if (!(o.isMesh || o.isLineSegments)) return;
    meshes++; const g = o.geometry; if (o.isMesh) tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    for (const v of g.attributes.position.array) if (!Number.isFinite(v)) nan = true;
    if (o.userData.own) own++;
  });
  return { meshes, tris, nan, own, r };
}

// ======== every vision preset and every light kind builds within the budget
{
  const bad = [];
  for (const p of PRESETS.filter(p => p.type === 'camera' || p.type === 'light')) {
    const s = stats(fromPreset(p.id));
    if (s.nan || s.meshes > 15 || s.tris > 2000 || s.own !== 1) bad.push(`${p.id} ${JSON.stringify({ meshes: s.meshes, tris: s.tris, nan: s.nan, own: s.own })}`);
  }
  ok(!bad.length, `every camera and light preset builds: ≤ 15 meshes, ≤ 2000 triangles, no NaN, one pickable main body (${PRESETS.filter(p => p.type === 'camera' || p.type === 'light').length} presets) · ${bad.join(' | ')}`);
  const odd = [];
  const kinds = TYPES.light.size.find(f => f.k === 'kind').opts.map(o => o[0]);
  for (const kind of kinds) for (const p of [{}, { D: 20, Di: 500, H: 0, L: 10, W: 5, tilt: 720 }, { D: 2000, Di: 1, H: 0.001, L: 3000, W: 3000, tilt: -45, col: 'uv', on: 0 }, { Di: -5, H: -1, col: 'ir' }]) {
    const s = stats(newItem('light', { p: { kind, ...p } }));
    if (s.nan || s.meshes > 15 || s.tris > 2000 || s.own !== 1) odd.push(`${kind} ${JSON.stringify(p)} ${JSON.stringify({ meshes: s.meshes, tris: s.tris, nan: s.nan, own: s.own })}`);
  }
  ok(!odd.length, `every light kind builds with its defaults and with odd values (0 = auto, tiny, huge, negative) without NaN (${kinds.length} kinds) · ${odd.join(' | ')}`);
  const oddC = [];
  for (const kind of ['area', 'smart', 'line']) for (const p of [{}, { bw: 10, bh: 10, bl: 10, fw: 1, fh: 1, wd: 10, resX: 64, resY: 1, px: 1, lr: 0.1 }, { bw: 300, bh: 200, bl: 400, fw: 5000, fh: 4000, ilc: 'off' }, { lens: 'tele', fw: 300, fh: 200 }]) {
    const s = stats(newItem('camera', { p: { kind, ...p } }));
    if (s.nan || s.meshes > 15 || s.tris > 2000 || s.own !== 1) oddC.push(`${kind} ${JSON.stringify(p)} ${JSON.stringify({ meshes: s.meshes, tris: s.tris, nan: s.nan })}`);
  }
  ok(!oddC.length, 'every camera kind (and the telecentric lens) builds with its defaults and odd values without NaN · ' + oddC.join(' | '));
  // shared glow materials: two lights of the same colour use the same material; Off swaps it, never changes it
  const a = stats(newItem('light')).r, b = stats(newItem('light', { p: { D: 80 } })).r, c = stats(newItem('light', { p: { on: 0 } })).r;
  const glowOf = r => { let m = null; r.g.traverse(o => { if (o.isMesh && o.material.emissive && o.material.emissiveIntensity > 0.3 && !m) m = o.material; }); return m; };
  const offOf = r => r.g.children.find(o => o.isMesh && o.userData.deco && o.geometry.type === 'RingGeometry').material;
  ok(glowOf(a) && glowOf(a) === glowOf(b) && offOf(c) !== glowOf(a) && offOf(c).emissive.getHex() === 0, 'lights share one cached glow material per colour; an Off light uses the shared Off material (no per-item material changes)');
}

// ======== old files open unchanged
{
  fixedNumbers();
  const cam = fixItem({ id: 'c1', type: 'camera', name: 'Cam', color: '#2b2e33', pos: [0, 0, 1000], rot: [0, 0, 0], p: { wd: 250, fw: 180, fh: 120, show: 1, dof: 30, trig: 'every', period: 2 } });
  const lt = fixItem({ id: 'l1', type: 'light', name: 'Ring Light', color: '#d9dde2', pos: [0, 0, 900], rot: [0, 0, 0], p: { D: 120 } });
  const fx = fixedNumbers();
  ok(cam.p.kind === 'area' && cam.p.bw === 50 && cam.p.bh === 50 && cam.p.bl === 55 && cam.p.lens === 'fa' && cam.p.trig === 'every' && cam.p.wd === 250 && lt.p.kind === 'ring' && lt.p.Di === 0 && lt.p.H === 0 && lt.p.on === 1 && lt.name === 'Ring Light' && lt.color === '#2b2e33' && !fx.length,
    `an old camera opens as an area camera with the old 50 × 50 × 55 body and its trigger, an old Ring Light as a ring light (name kept, old colour mapped), nothing reported · ${JSON.stringify({ cam: cam.p, lt: lt.p, fx })}`);
  const body = stats(cam).r.g.children.find(o => o.userData.own).geometry.parameters;
  const ring = lightDims(lt.p);
  ok(body.width === 50 && body.height === 50 && body.depth === 55 && near(ring.Di, 0.52 * 120) && near(ring.H, 0.24 * 120), `the old camera draws its 50 × 50 × 55 body; the old ring light its old proportions (inner Ø ${ring.Di}, height ${ring.H})`);
  const bad = fixItem({ id: 'c2', type: 'camera', name: 'Hand edited', p: { kind: 'xyz', sync: 7, lens: null, trig: 'sometimes' } });
  const fx2 = fixedNumbers();
  ok(bad.p.kind === 'area' && bad.p.sync === 'enc' && bad.p.lens === 'fa' && bad.p.trig === 'off' && ['kind', 'sync', 'lens', 'trig'].every(k => fx2.some(f => f.id === 'c2' && f.param === k)), `a hand-edited choice that is not one of its options gets the default and is reported like a number (${JSON.stringify(fx2)})`);
}

// ======== kinds of a field
{
  const f = k => [...TYPES.camera.size, ...TYPES.camera.insp].find(x => x.k === k);
  const line = { kind: 'line', trig: 'pass' }, area = { kind: 'area', trig: 'every' };
  ok(!f('fh').show(line) && f('fh').show(area) && f('lr').show(line) && !f('lr').show(area) && !f('resY').show(line) && f('ilc').show({ kind: 'smart' }) && !f('ilc').show(area) && f('lens').show(area) && !f('lens').show({ kind: 'smart' }) && !f('wd').show,
    'a field with kinds shows only for those kinds (fh, resY: area and smart; lr, sync: line; ilc: smart; lens: area); a field for every kind has no show');
  ok(f('period').show(area) && !f('period').show(line) && f('period').kinds === undefined, 'a field with its own show keeps it (period: Trigger Every period)');
  const L = k => TYPES.light.size.find(x => x.k === k);
  ok(L('wd').show({ kind: 'ring' }) && !L('wd').show({ kind: 'back' }) && L('tilt').show({ kind: 'bar' }) && !L('tilt').show({ kind: 'ring' }) && !L('H').show && !L('col').show, 'light fields: wd for all but the backlight, tilt for bar and line lights, H and colour for every kind');
}

// ======== optics
{
  const o = opticsCalc(fromPreset('cam').p);
  ok(near(o.sensor[0], 6.624, 1e-3) && near(o.sensor[1], 4.14, 1e-3) && near(o.mmPerPx, 200 / 1920, 1e-4) && near(o.mmPerPxY, 150 / 1200, 1e-4) && near(o.focal, 300 * 6.624 / 200, 1e-3) && o.focalStd === 8 && o.lineRateAt100 === undefined, 'optics of the Camera preset: sensor 6.6 × 4.1 mm, 0.104 mm/px, focal ≈ 9.9 mm, nearest standard 8 mm · ' + JSON.stringify(o));
  const l = opticsCalc(fromPreset('lsc4k').p);
  ok(near(l.sensor[0], 4096 * 7.04 / 1000, 1e-3) && near(l.sensor[1], 0.00704, 1e-5) && near(l.mmPerPx, 300 / 4096, 1e-4) && l.lineRateAt100 === Math.round(100 / (300 / 4096)) && l.lineRateMax === 26000 && l.mmPerPxY === undefined, 'optics of a line-scan camera: one-pixel-high sensor, mm/px across, the line rate square pixels need at 100 mm/s · ' + JSON.stringify(l));
  const t = opticsCalc(fromPreset('camTele').p);
  ok(t.focal === null && t.focalStd === null && near(t.magnification, 2448 * 3.45 / 1000 / 17, 1e-3), 'a telecentric lens: no focal length, its magnification (≈ 0.5×) · ' + JSON.stringify(t));
  ok(camTop(fromPreset('camTele').p) === 0 && near(camTop({ ...fromPreset('camTele').p, fw: 100, fh: 80 }), 100) && camTop(fromPreset('cam').p) === 0, 'camTop: a long telecentric lens reaches above the camera origin (fw 100: 1.6 × 100 + 40 − 100 = 100 mm), others 0');
  ok(near(lightHang(newItem('light').p), 200 + 0.24 * 120) && lightHang(fromPreset('back').p) === 0 && near(lightHang(fromPreset('dome').p), 30 + 90), 'a light hangs at wd + H (the default ring: 228.8); a backlight stands (0)');
}

// ======== line-scan inspection
// a belt along +X at 150 mm/s; a line-scan camera over it turned 90° (its scan line across the belt, its Y along it);
// a 120 × 100 × 80 box starting at x −500, so its leading edge reaches the line at 440 / 150 = 2.93 s and its
// trailing edge leaves at 560 / 150 = 3.73 s
function line({ cam = {}, box = {}, boxes = null, x = -500, T = 6, logic = null, arm = null } = {}) {
  const w = new World(new THREE.Scene());
  const conv = newItem('conveyor', { p: { feed: 0, end: 'stop' } }); conv.fixed = 1;
  const c = fromPreset('lsc4k', cam); c.pos = [0, 0, 750 + 80 + 400 + 100]; c.rot = [0, 0, 90];
  const ps = (boxes || [{ x, ...box }]).map(b => { const p = newItem('product', { name: b.name || 'Box', p: { ...b, x: undefined, name: undefined } }); delete p.p.x; delete p.p.name; p.parent = { id: conv.id, mount: 'belt' }; p.pos = [b.x, 0, 0]; return p; });
  const pusher = newItem('pusher'); pusher.pos = [0, 3000, 0];
  w.doc = { items: [conv, c, ...ps, pusher], mates: [], ...(logic ? { logic: fixLogic(logic({ conv, cam: c, pusher })) } : {}) }; w.rebuild();
  const seen = [];
  for (let k = 0; k < T * 60; k++) { if (arm && arm.includes(k)) w.armScan(c); w.step(1 / 60); seen.push(inspect(w, c).products.length); }
  return { w, conv, c, ps, ev: w.events.filter(e => e.kind === 'inspect'), seen };
}
{
  const { ev, w, c, seen } = line();
  const e = ev[0], p = e && e.products[0];
  ok(ev.length === 1 && e.scan === true && e.result === 'OK' && p.full && p.focus && near(e.t, 3.75, 0.02) && near(p.aspect, 1, 1e-9) && p.lines > 1600 && p.lines < 1700, `a box crossing the line of a 4k line-scan camera (encoder): one inspect event (scan: true) once its trailing edge left (t ${e && e.t.toFixed(3)} ≈ 3.73 s), whole and in focus, OK, aspect 1, ≈ 120 / (300 / 4096) lines · ${JSON.stringify(e)}`);
  const st = w.cams.get(c.id);
  ok(st && st.n === 1 && st.full === 1 && st.ok === 1 && st.missed === 0, 'its counts: one image, whole, OK');
  const row = eventRow(w, e);
  ok(row.kind === 'inspect' && row.result === 'OK' && /^line scan: Box whole in the line, in focus, OK, \d+ lines, aspect 1$/.test(row.detail) && lineStats(w).cameras[0].trigger === 'pass', 'the event log row of a line-scan image (lines, aspect) and the stats trigger pass · ' + row.detail);
  ok(seen.slice(0, 170).every(n => n === 0) && seen.slice(180, 220).every(n => n === 1) && seen.slice(230).every(n => n === 0), 'sim.run.inspect of a line-scan camera: the product is on the line from its leading edge to its trailing edge only');
}
{
  const { ev } = line({ cam: { sync: 'free', lr: 0.1 } });
  const p = ev[0] && ev[0].products[0];
  ok(ev.length === 1 && p.full && near(p.aspect, 150 / 100 / (300 / 4096), 1e-2) && p.lines < 100, `free-run at 0.1 kHz under a 150 mm/s belt: the image is squeezed (aspect ${p && p.aspect} = 1.5 mm/line ÷ 0.073 mm/px), few lines (${p && p.lines})`);
  const fast = line({ cam: { sync: 'enc', lr: 0.1 } }).ev[0].products[0];
  ok(near(fast.aspect, 150 / 100 / (300 / 4096), 1e-2), 'an encoder cannot go past the max line rate: the same belt at 0.1 kHz is squeezed with an encoder too (aspect ' + fast.aspect + ')');
  const slow = line({ cam: { sync: 'free', lr: 26 } }).ev[0].products[0];
  ok(slow.aspect < 0.1 && slow.lines > 20000, `free-run at 26 kHz under a 150 mm/s belt: stretched (aspect ${slow.aspect} < 1, ${slow.lines} lines)`);
}
{
  const wide = line({ box: { W: 400 } }).ev;
  ok(wide.length === 1 && wide[0].result === 'none' && !wide[0].products[0].full && wide[0].products[0].focus, 'a box wider than the scan line (400 > fw 300): imaged but not whole, result none');
  const ng = line({ box: { q: 'NG' } }).ev;
  ok(ng.length === 1 && ng[0].result === 'NG' && ng[0].products[0].result === 'NG', 'an NG box crossing the line: result NG');
  const blur = line({ box: { H: 200 } }).ev;
  ok(blur.length === 1 && blur[0].result === 'none' && blur[0].products[0].full && !blur[0].products[0].focus, 'a box 120 mm taller than the focus height: whole, out of focus, result none');
  const start = line({ x: -30, T: 3 });
  ok(start.ev.length === 1 && start.ev[0].result === 'none' && !start.ev[0].products[0].full && start.ev[0].products[0].lines === 0 && start.ev[0].products[0].aspect === null && start.w.cams.get(start.c.id).missed === 1, 'a box already on the line when the run starts: a missed image (result none, not whole, no lines) when it leaves');
  const off = line({ cam: { trig: 'off' } });
  ok(off.ev.length === 0, 'Trigger Off: no image');
  const two = line({ boxes: [{ x: -500, name: 'A' }, { x: -800, name: 'B' }], T: 10 });
  ok(two.ev.length === 2 && two.ev.map(e => e.products[0].name).join() === 'A,B' && two.ev.every(e => e.result === 'OK'), 'trig pass: every product that crosses is imaged, one event each, in order');
}
{
  const boxes = [{ x: -500, name: 'A' }, { x: -800, name: 'B' }, { x: -1100, name: 'C' }];
  const none = line({ cam: { trig: 'logic' }, boxes, T: 12 });
  ok(none.ev.length === 0, 'trig logic, never armed: no image');
  const one = line({ cam: { trig: 'logic' }, boxes, T: 12, arm: [60] });
  ok(one.ev.length === 1 && one.ev[0].products[0].name === 'A', 'trig logic: one arm (at 1 s) images the next product that reaches the line (A), and only that one');
  const q = line({ cam: { trig: 'logic' }, boxes, T: 12, arm: [10, 20] });
  ok(q.ev.length === 2 && q.ev.map(e => e.products[0].name).join() === 'A,B', 'arms queue: two arms image the next two products (A, B)');
  const late = line({ cam: { trig: 'logic' }, boxes, T: 12, arm: [200] });
  ok(late.ev.length === 1 && late.ev[0].products[0].name === 'B', 'an arm while A is already on the line (entered before it) images the next product, B');
}
{
  // a Camera result rule on a scan result: the line camera sees the NG box, the rule stops the conveyor
  const r = line({ box: { q: 'NG' }, T: 6, logic: ({ conv, cam }) => [{ name: 'Stop on NG', when: { type: 'camera', id: cam.id, result: 'NG' }, then: [{ do: 'conveyor', id: conv.id, run: false }] }] });
  const x = r.ps[0].pos[0];
  ok(r.ev.length === 1 && r.ev[0].result === 'NG' && r.w.cmdRun.get(r.conv.id) === 0 && x > 60 && x < 70, `Line Logic: a Camera result NG rule fires on a line-scan image (the conveyor stops just after the box crossed the line, x ${x.toFixed(1)})`);
  const a = line({ cam: { trig: 'logic' }, T: 6, logic: ({ cam }) => [{ name: 'Arm', when: { type: 'start' }, then: [{ do: 'camera', id: cam.id }] }] });
  ok(a.ev.length === 1 && a.ev[0].result === 'OK', 'Line Logic: a Camera Trigger action arms a line-scan camera whose Trigger is By Line Logic');
}

// ======== an old file's concentric mate between the camera's lens and the ring light (its torus then, a lathe now)
{
  const { solveMates } = await import('../src/mates/solver.js');
  const { featWorld } = await import('../src/mates/features.js');
  const w = new World(new THREE.Scene());
  const cam = fixItem({ id: 'c', type: 'camera', name: 'Cam', pos: [0, 0, 1200], rot: [0, 0, 0], p: { wd: 300, fw: 200, fh: 150 } }); cam.fixed = 1;
  const lt = fixItem({ id: 'l', type: 'light', name: 'Ring Light', pos: [40, 30, 1000], rot: [0, 0, 0], p: { D: 120 } });
  w.doc = { items: [cam, lt], mates: [{ id: 'm1', t: 'conc', s: 1, a: { id: 'l', mi: 0, k: 'axis', n: [0, 0, 1] }, b: { id: 'c', mi: 2, k: 'axis', n: [0, 1, 0] } }] }; w.rebuild();
  const res = solveMates(w, w.doc), f = featWorld(w, { id: 'l', mi: 0, k: 'axis', n: [0, 0, 1] });
  ok(res.m1 && res.m1.ok && near(lt.pos[0], 0, 1e-3) && near(lt.pos[1], 0, 1e-3) && f && near(Math.abs(f.n.z), 1, 1e-9), `an old Concentric mate on the ring light's axis (mesh 0, local Z) still solves: the light moves onto the lens axis (${lt.pos.map(x => +x.toFixed(3))})`);
  const top = featWorld(w, { id: 'l', mi: 0, k: 'plane', n: [0, 0, 1] });
  ok(top && near(top.n.z, 1, 1e-9) && near(top.p.z, lt.pos[2], 1e-6), 'the ring light\'s top face is a plane feature (+Z) at its origin, for a Coincident with a bracket');
}

// ======== a telecentric lens sees without perspective
{
  const res = lens => {
    const w = new World(new THREE.Scene());
    const cam = fromPreset('camTele', { lens, dof: 400 }); cam.pos = [0, 0, 1000];
    // a 16 × 12 box (inside the 17 × 14 field) whose top is 60 mm nearer than the working distance (110 mm)
    const box = newItem('product', { p: { L: 16, W: 12, H: 10 } }); box.pos = [0, 0, 1000 - 100 - 110 + 60 - 10];
    w.doc = { items: [cam, box], mates: [] }; w.rebuild();
    return inspect(w, cam).products[0];
  };
  const t = res('tele'), f = res('fa');
  ok(t && t.full && f && !f.full, `a telecentric lens sees a box nearer than its working distance as big as it is (whole: ${t && t.full}); a standard lens magnifies it out of the field (whole: ${f && f.full})`);
}

// ======== icon keys of the vision presets (the library and the tree draw them)
{
  const { visionIcon } = await import('../src/equipment/catalog.js');
  const bad = PRESETS.filter(p => p.type === 'camera' || p.type === 'light').filter(p => p.icon !== visionIcon(p.type, { ...TYPES[p.type].p, ...(p.p || {}) }));
  ok(!bad.length && visionIcon('light', { kind: 'line' }) === 'linelight' && visionIcon('camera', { kind: 'line' }) === 'camLine' && visionIcon('camera', {}) === 'camArea' && visionIcon('conveyor', {}) === null, 'every vision preset carries its icon key, the one visionIcon gives for its kind (a light\'s line is linelight, a camera\'s camLine) · ' + bad.map(p => p.id).join());
}
