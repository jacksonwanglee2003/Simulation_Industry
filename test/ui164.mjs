// Machine vision (r7, agent B2), through the public API and the Properties panel: the camera and light presets
// (group, tags, each adds and builds), kinds in sim.line.types(), checkVision (refused only for what a patch makes
// invalid; get → update round trips pass), optics on get, where cameras and lights hang, a line-scan camera on a
// belt (sim.run.inspect / equipment / events / stats / trigger), old files, the Properties optics block and the
// automatic Trigger switch, and the Help topic.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage();
const { ok, sim, d, w, err, sleep } = P;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const $ = s => d.querySelector(s);

// ======== types and presets
{
  const T = sim.line.types(), cam = T.find(t => t.type === 'camera'), lt = T.find(t => t.type === 'light');
  const K = (t, k) => t.params.find(p => p.key === k);
  ok(JSON.stringify(K(cam, 'fh').kinds) === '["area","smart"]' && JSON.stringify(K(cam, 'lr').kinds) === '["line"]' && JSON.stringify(K(cam, 'ilc').kinds) === '["smart"]' && !('kinds' in K(cam, 'wd')) && K(cam, 'kind').options.map(o => o.value).join() === 'area,smart,line' && K(cam, 'trig').options.map(o => o.value).join() === 'off,every,logic,pass',
    'sim.line.types(): camera params carry kinds where they apply to some kinds only; kind area/smart/line; trig adds pass');
  ok(JSON.stringify(K(cam, 'trig').options.find(o => o.value === 'pass').kinds) === '["line"]' && JSON.stringify(K(cam, 'trig').options.find(o => o.value === 'every').kinds) === '["area","smart"]' && !('kinds' in K(cam, 'trig').options[0]), 'trig options carry the kinds they are for (pass: line; every: area, smart)');
  ok(lt.label === 'Light' && K(lt, 'kind').options.length === 9 && JSON.stringify(K(lt, 'tilt').kinds) === '["bar","line"]' && K(lt, 'on').options.map(o => o.value).join() === '1,0' && K(lt, 'col').default === 'white', 'the light type: label Light, 9 kinds, tilt for bar and line lights, on 1 / 0, colour white');
  const PR = sim.line.presets(), vis = PR.filter(p => p.type === 'camera' || p.type === 'light');
  const ids = vis.map(p => p.id).join();
  ok(ids === 'cam,camC,camHi,camSmart,camTele,lsc2k,lsc4k,lsc8k,ring,ringS,lowAng,dome,fdome,coax,back,bar,spot,lineL', 'the vision presets: 8 cameras, 10 lights · ' + ids);
  ok(vis.every(p => p.group === (p.type === 'camera' ? 'Cameras' : 'Lighting') && typeof p.tags === 'string' && p.tags.length > 10) && PR.every(p => typeof p.tags === 'string' && /[à-ỹ]/i.test(p.tags)), 'every vision preset has a group (Cameras / Lighting) and search tags; every preset has tags with Vietnamese words (R7-7)');
  ok(/đèn vòng/.test(PR.find(p => p.id === 'ring').tags) && /quét dòng/.test(PR.find(p => p.id === 'lsc4k').tags) && /trầy xước/.test(PR.find(p => p.id === 'lowAng').tags), 'tags hold Vietnamese search words too');
  const sm = id => PR.find(p => p.id === id).summary;
  ok(sm('cam').startsWith('200 × 150 mm') && sm('ring') === 'Ø120 mm' && sm('lsc4k').startsWith(`${PR.find(p => p.id === 'lsc4k').params.fw} mm line`) && sm('dome').startsWith(`Ø${PR.find(p => p.id === 'dome').params.D} × ${PR.find(p => p.id === 'dome').params.H} mm`), 'summaries: cam starts 200 × 150 mm, ring exactly Ø120 mm, line-scan and dome from their parameters');
}

// ======== each vision preset adds and builds; get → update round trips pass; optics on get
sim.app.new({ title: 'vision' });
const conv = sim.line.add({ preset: 'conv', params: { L: 3000, feed: 0, v: 150 } });
const H = sim.line.get(conv.id).params.H;
{
  const bad = [];
  let x = -1400;
  for (const p of sim.line.presets().filter(p => p.type === 'camera' || p.type === 'light')) {
    let it;
    try { it = sim.line.add({ preset: p.id, pos: [x, 1500, 0] }); x += 160; } catch (e) { bad.push(p.id + ' ' + e.message); continue; }
    const g = sim.line.get(it.id), rt = w.__app.world.rt.get(it.id);
    if (!rt || g.type !== p.type || JSON.stringify(g.params) !== JSON.stringify(p.params)) bad.push(p.id + ' params/build');
    try { sim.line.update(it.id, { params: g.params }); } catch (e) { bad.push(p.id + ' round trip ' + e.message); }
    if (p.type === 'camera' && !(g.optics && g.optics.sensor && Number.isFinite(g.optics.mmPerPx))) bad.push(p.id + ' optics');
    if (p.type === 'light' && 'optics' in g) bad.push(p.id + ' light has optics');
  }
  ok(!bad.length, 'every vision preset adds (sim.line.add), builds, keeps its params, and its get → update round trip passes; cameras have optics · ' + bad.join(' | '));
  const cam = sim.line.list({ type: 'camera' }).find(i => i.name === 'Camera'), o = sim.line.get(cam.id).optics;
  ok(near(o.sensor[0], 6.624, 1e-6) && near(o.mmPerPx, 0.1042) && o.focalStd === 8 && near(o.focal, 9.936, 1e-3), 'sim.line.get(cam).optics: sensor 6.624 mm, 0.104 mm/px, focal 9.9 mm (standard 8 mm) · ' + JSON.stringify(o));
  const ls = sim.line.get(sim.line.list({ type: 'camera' }).find(i => i.name === 'Line-Scan Camera 4k').id).optics;
  ok(ls.lineRateAt100 === 1365 && ls.lineRateMax === 26000, 'a line-scan camera: lineRateAt100 (100 mm/s ÷ 300/4096 mm) and lineRateMax · ' + JSON.stringify(ls));
}

// ======== checkVision
{
  const e = async f => (await err(f)) || { code: 'none', message: '' };
  const area = sim.line.add({ preset: 'cam', pos: [0, -1500, 1200] });
  const line = sim.line.add({ preset: 'lsc4k', pos: [400, -1500, 1200] });
  const r1 = await e(() => sim.line.update(area.id, { params: { trig: 'pass' } }));
  ok(r1.code === 'BAD_ARG' && /'pass'/.test(r1.message) && /kind 'line'/.test(r1.message), 'trig pass on an area camera: BAD_ARG · ' + r1.message);
  const r2 = await e(() => sim.line.update(line.id, { params: { trig: 'every' } }));
  ok(r2.code === 'BAD_ARG' && /'every'/.test(r2.message), 'trig every on a line-scan camera: BAD_ARG · ' + r2.message);
  const r3 = await e(() => sim.line.update(line.id, { params: { kind: 'area' } }));
  ok(r3.code === 'BAD_ARG' && /give trig in the same patch/.test(r3.message) && sim.line.get(line.id).params.kind === 'line', 'kind area on a line-scan camera with trig pass: BAD_ARG "give trig in the same patch", nothing changed · ' + r3.message);
  sim.line.update(line.id, { params: { kind: 'area', trig: 'every' } });
  ok(sim.line.get(line.id).params.kind === 'area' && sim.line.get(line.id).params.trig === 'every', 'kind and trig in the same patch: taken');
  sim.line.update(line.id, { params: { kind: 'line', trig: 'pass' } });
  const r4 = await e(() => sim.line.update(area.id, { params: { lr: 30 } }));
  ok(r4.code === 'BAD_ARG' && /kind 'line'/.test(r4.message) && /not to kind 'area'/.test(r4.message), 'a line-scan parameter (lr) for an area camera: BAD_ARG naming its kinds · ' + r4.message);
  const lrNow = sim.line.get(area.id).params.lr;
  sim.line.update(area.id, { params: { lr: lrNow, kind: 'area' } });
  ok(true, 'the same value it has (lr) for another kind passes: a round trip');
  sim.line.update(area.id, { params: { kind: 'line', lr: 30, trig: 'logic' } });
  ok(sim.line.get(area.id).params.lr === 30, 'lr with kind line in the same patch: taken');
  sim.line.update(area.id, { params: { kind: 'area', trig: 'off' } });
  const r5 = await e(() => sim.line.add({ preset: 'lsc2k', params: { kind: 'smart' } }));
  ok(r5.code === 'BAD_ARG' && /give trig in the same call/.test(r5.message), 'add a line-scan preset as kind smart: BAD_ARG (its trig pass), give trig in the same call · ' + r5.message);
  const r6 = await e(() => sim.line.add({ preset: 'back', params: { wd: 50 } }));
  ok(r6.code === 'BAD_ARG' && /wd/.test(r6.message) && /'back'/.test(r6.message), 'a working distance for a backlight: BAD_ARG · ' + r6.message);
  const r7 = await e(() => sim.line.update(area.id, { params: { bl: 95 } }));
  ok(r7.code === 'BAD_ARG' && /at most 90/.test(r7.message), 'a camera body longer than 90 mm: BAD_ARG · ' + r7.message);
  const r8 = await e(() => sim.line.update(area.id, { params: { kind: 'fisheye' } }));
  ok(r8.code === 'BAD_ARG' && /must be one of/.test(r8.message), 'an unknown kind: BAD_ARG listing the kinds');
  const r9 = await e(() => sim.line.add({ type: 'light', params: { kind: 'bar', tilt: 20, L: 300 } }));
  ok(r9.code === 'none', 'a bar light with tilt and length: taken');
  sim.line.remove(area.id); sim.line.remove(line.id);
}

// ======== where cameras and lights hang
{
  const z = (preset, params) => { const it = sim.line.add({ preset, on: conv.id, ...(params ? { params } : {}) }); const g = sim.line.get(it.id); sim.line.remove(it.id); return g.pos[2]; };
  const ring = z('ring'), dome = z('dome'), back = z('back'), cam = z('cam'), lsc = z('lsc4k');
  ok(near(ring, 200 + 0.24 * 120) && near(dome, 30 + 90) && back === 0 && near(cam, 300 + 100) && near(lsc, 400 + 100), `on a conveyor: a light hangs with its face wd above the belt (z = wd + H: ring ${ring}, dome ${dome}), a backlight stands on it (${back}), cameras hang at wd + 100 (${cam}, ${lsc})`);
  const arm = sim.line.add({ preset: 'arm', pos: [0, -2500, 1500] });
  const tele = sim.line.add({ preset: 'camTele', on: arm.id, params: { fw: 100, fh: 80 } }), ringA = sim.line.add({ preset: 'ringS', on: arm.id });
  ok(near(sim.line.get(tele.id).pos[2], -20 - 100) && near(sim.line.get(ringA.id).pos[2], -20), `under a bracket: a light's top on its underside (${sim.line.get(ringA.id).pos[2]}); a telecentric camera whose lens reaches 100 mm above its origin hangs that much lower (${sim.line.get(tele.id).pos[2]})`);
  sim.line.remove(arm.id);
}

// ======== a line-scan camera over the belt
{
  const cam = sim.line.add({ preset: 'lsc4k', pos: [0, 0, H + 80 + 400 + 100], rot: [0, 0, 90] });
  const box = sim.line.add({ preset: 'box', on: conv.id, pos: [-500, 0, 0] });
  ok(sim.run.inspect(cam.id).products.length === 0 && sim.run.inspect(cam.id).result === 'none', 'sim.run.inspect: nothing on the line yet');
  sim.run.advance(3.2);
  const ins = sim.run.inspect(cam.id);
  ok(ins.result === 'none' && ins.products.length === 1 && ins.products[0].id === box.id && ins.products[0].across === true && ins.products[0].full === false && ins.products[0].focus, 'on the line: sim.run.inspect gives it (across, in focus, full false: the image is not complete) with result none · ' + JSON.stringify(ins));
  ok(JSON.stringify(sim.run.equipment().cameras.find(c => c.id === cam.id).inView) === JSON.stringify([box.id]), 'sim.run.equipment().cameras: inView is the product on the line');
  ok(!sim.run.events({ kind: 'inspect' }).length, 'no image while it is on the line');
  sim.run.advance(1);
  const ev = sim.run.events({ kind: 'inspect' });
  const p = ev[0] && ev[0].products[0];
  ok(ev.length === 1 && ev[0].scan === true && ev[0].result === 'OK' && p.full && p.focus && p.aspect === 1 && p.lines > 1600 && near(ev[0].t, 3.75, 0.05), 'once its trailing edge left the line: one inspect event, scan: true, whole, in focus, OK, aspect 1, lines · ' + JSON.stringify(ev[0]));
  const st = sim.run.stats().cameras.find(c => c.id === cam.id);
  ok(st.trigger === 'pass' && st.triggers === 1 && st.full === 1 && st.ok === 1, 'sim.run.stats().cameras: trigger pass, one image, whole, OK · ' + JSON.stringify(st));
  const t1 = await err(() => sim.run.trigger(cam.id));
  ok(t1 && t1.code === 'REFUSED' && /'logic'/.test(t1.message), 'sim.run.trigger on a line-scan camera that images every product: REFUSED, set trig logic');
  sim.run.reset();
  sim.line.update(cam.id, { params: { trig: 'logic' } });
  sim.run.step();
  const a = sim.run.trigger(cam.id);
  ok(a.armed === true && a.result === 'none' && a.products.length === 0, 'trig logic: sim.run.trigger arms it · ' + JSON.stringify(a));
  sim.run.advance(5);
  const ev2 = sim.run.events({ kind: 'inspect' });
  ok(ev2.length === 1 && ev2[0].scan && ev2[0].result === 'OK', 'armed: the next product to cross is imaged');
  sim.run.reset();
  sim.line.update(cam.id, { params: { sync: 'free', lr: 0.1 } });
  sim.run.advance(5);
  const fr = sim.run.events({ kind: 'inspect' });
  ok(!fr.length, 'trig logic and not armed: no image');
  sim.run.reset();
  sim.line.update(cam.id, { params: { trig: 'pass' } });
  sim.run.advance(5);
  const ev3 = sim.run.events({ kind: 'inspect', names: true });
  ok(ev3.length === 1 && ev3[0].products[0].aspect > 15, 'free-run at 0.1 kHz: the image is squeezed (aspect ' + (ev3[0] && ev3[0].products[0].aspect) + ')');
  sim.run.reset();
  sim.line.remove(cam.id); sim.line.remove(box.id);
}

// ======== old files open unchanged
{
  const doc = { app: 'vsim3d', v: 2, title: 'old vision', items: [
    { id: 'oc', type: 'camera', name: 'Old Camera', color: '#30363d', pos: [0, 0, 1200], rot: [0, 0, 0], parent: null, p: { wd: 300, fw: 200, fh: 150, show: 1, dof: 40, trig: 'every', period: 1 } },
    { id: 'ol', type: 'light', name: 'Ring Light', color: '#d9dde2', pos: [0, 0, 1000], rot: [0, 0, 0], parent: null, p: { D: 150 } },
    { id: 'hx', type: 'camera', name: 'Hand Edited', pos: [500, 0, 1200], rot: [0, 0, 0], parent: null, p: { kind: 'xyz', wd: 300, fw: 200, fh: 150 } },
  ], mates: [] };
  const r = await sim.app.loadDocument(doc);
  const c = sim.line.get('oc'), l = sim.line.get('ol'), h = sim.line.get('hx');
  ok(c.params.kind === 'area' && c.params.bw === 50 && c.params.bl === 55 && c.params.trig === 'every' && c.color === '#2b2e33' && c.label === 'Camera', 'an old camera opens as an area camera, 50 × 50 × 55, its Trigger kept');
  ok(l.params.kind === 'ring' && l.params.D === 150 && l.params.Di === 0 && l.params.H === 0 && l.name === 'Ring Light' && l.label === 'Light', 'an old Ring Light opens as a ring light, its name kept, the type label Light');
  ok(h.params.kind === 'area' && r.defaulted.length === 1 && r.defaulted[0].id === 'hx' && r.defaulted[0].param === 'kind', 'a hand-edited kind falls back to area and is reported in defaulted · ' + JSON.stringify(r.defaulted));
  sim.run.advance(1.05);
  ok(sim.run.stats().cameras.find(x => x.id === 'oc').triggers === 1, 'the old camera still fires every period');
  sim.run.reset();
}

// ======== Properties: the optics block and the Trigger that follows the kind
{
  sim.app.new({ title: 'props' });
  const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200], params: { trig: 'every' } });
  sim.app.select(cam.id);
  await sleep(30);
  const pane = () => $('#pane').textContent;
  ok(/Camera and Optics/.test(pane()) && /Sensor\s*6\.6 × 4\.1 mm/.test(pane()) && /0\.104 × 0\.125 mm\/px/.test(pane()) && /use 8 mm/.test(pane()), 'Properties: the camera section "Camera and Optics" shows the sensor, mm/px and the lens · ' + pane().slice(pane().indexOf('Camera and Optics'), pane().indexOf('Camera and Optics') + 200));
  ok(!$('#pane [data-k="p.lr"]') && $('#pane [data-k="p.fh"]') && !$('#pane [data-k="p.ilc"]'), 'an area camera shows fh, not the line-scan or smart-camera fields');
  const opts = () => [...$('#pane select[data-k="p.trig"]').options].map(o => o.value).join();
  ok(opts() === 'off,every,logic', 'an area camera\'s Trigger offers Off, Every period, By Line Logic (not Each product that passes)');
  const sel = $('#pane select[data-k="p.kind"]');
  sel.value = 'line'; sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(30);
  const g = sim.line.get(cam.id);
  ok(g.params.kind === 'line' && g.params.trig === 'pass' && $('#pane [data-k="p.lr"]') && !$('#pane [data-k="p.fh"]') && /lines\/s/.test(pane()), 'kind Line-scan in Properties: the Trigger Every period becomes Each product that passes (a toast says so), the line-scan fields show, the optics give the line rate · ' + JSON.stringify(g.params));
  ok(opts() === 'off,logic,pass', 'a line-scan camera\'s Trigger offers Off, By Line Logic, Each product that passes');
  const sel2 = $('#pane select[data-k="p.kind"]');
  sel2.value = 'smart'; sel2.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(30);
  ok(sim.line.get(cam.id).params.trig === 'every' && $('#pane [data-k="p.ilc"]'), 'back to an area-type kind (smart): Each product that passes becomes Every period; the integrated light shows');
  const bl = $('#pane input[data-k="p.bl"]');
  bl.value = '120'; bl.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(30);
  ok(sim.line.get(cam.id).params.bl === 90, 'a body length typed past 90 mm is clamped to 90 in Properties');
}

// ======== Help
{
  const t = sim.help.topic('vision');
  ok(t && /line-scan/i.test(t.text) && /Dome/.test(t.text) && /625/.test(t.text) && /encoder/i.test(t.text), 'Help topic vision: camera kinds, line scan and encoder, lights, wavelengths');
  ok(/Camera và chiếu sáng/.test(sim.help.topic('automation').text) && /line-scan/i.test(sim.help.topic('automation').text), 'the automation topic has the line-scan paragraph');
}
P.end();
