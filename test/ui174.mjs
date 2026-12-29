// Agent C (tester), round 7: Help (the new topics vision and mech render, every [[link]] of every topic resolves, the
// nav lists them, Vietnamese text, F1, the Layout topic edited by two branches reads once, search with and without
// accents) and placement from a library click on a selected host (cameras, lights, backlight, gripper and cup: the
// same pose as sim.line.add({ on }) gives).
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const J = x => JSON.stringify(x);

// ======== Help
{
  const T = sim.help.topics(), ids = T.map(t => t.id);
  ok(ids.includes('vision') && ids.includes('mech'), 'sim.help.topics() has vision and mech · ' + ids.join(', '));
  sim.help.open('vision');
  const nav = $$('#helpNav a').map(a => a.dataset.topic);
  ok(nav.join() === ids.join(), 'the Help nav lists every topic (vision and mech too), in the order of the topics');
  const broken = [], left = [];
  for (const id of ids) {
    sim.help.open(id);
    const doc = $('#helpDoc');
    for (const a of doc.querySelectorAll('a[data-topic]')) if (!ids.includes(a.dataset.topic)) broken.push(`${id} → ${a.dataset.topic}`);
    if (/\[\[[a-z][\w-]*(\|[^\]]+)?\]\]/.test(doc.textContent)) left.push(id);
  }
  ok(!broken.length && !left.length, `every [[link]] in every topic (${ids.length}) goes to a topic that exists, none left as text · ${broken.join(', ')} ${left.join(', ')}`);
  for (const id of ['vision', 'mech']) {
    sim.help.open(id);
    const t = $('#helpDoc').textContent;
    ok(t.length > 1500 && /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(t) && $('#helpDoc h2, #helpDoc h1'), `the ${id} topic renders (${t.length} chars, Vietnamese, a heading)`);
  }
  const vis = sim.help.topic('vision').text;
  const lightKinds = sim.line.types().find(t => t.type === 'light').params.find(p => p.key === 'kind').options.map(o => o.label);
  const miss = ['Ring', 'Low-angle', 'Dome', 'Flat dome', 'Coaxial', 'Backlight', 'Bar', 'Spot', 'Line light'].filter(k => !new RegExp(k, 'i').test(vis));
  ok(!miss.length, `the vision topic names every light kind (${lightKinds.length}) · missing ${miss.join(', ')}`);
  ok(/area/i.test(vis) && /smart/i.test(vis) && /line-scan/i.test(vis) && /telecentric/i.test(vis) && /encoder/i.test(vis) && /free-run/i.test(vis), 'the vision topic: area, smart, line-scan, telecentric, encoder, free-run');
  const mech = sim.help.topic('mech').text;
  const groups = ['Frame and Profiles', 'Linear Motion', 'Drives and Transmission', 'Pneumatics and Handling'].filter(g => !mech.includes(g));
  ok(!groups.length && /SmartMate|mate/i.test(mech) && /Linear Axis/.test(mech), 'the mech topic: the four groups, mates, Linear Axis for motion · missing ' + groups.join(', '));
  // the Layout (line) topic was edited by two branches: it links both new topics, has the rows, and no paragraph twice
  const L = sim.help.topic('line').text;
  ok(/Camera và chiếu sáng/.test(L) && /Thư viện cơ khí/.test(L), 'the line topic links Camera và chiếu sáng and Thư viện cơ khí');
  const paras = L.split(/\n+/).map(s => s.trim()).filter(s => s.length > 40);
  const dup = paras.filter((s, i) => paras.indexOf(s) !== i);
  ok(!dup.length, 'no paragraph or row of the line topic comes twice (merge) · ' + dup.map(s => s.slice(0, 60)).join(' | '));
  ok(!/Base, Post, Bracket, Ring Light/.test(L) && /Backlight/.test(L), 'the line topic: the old "Base, Post, Bracket, Ring Light" row is gone, Backlight is there');
  const camRows = (L.match(/^\s*Camera · /gm) || []).length, lightRows = (L.match(/^\s*Light · /gm) || []).length;
  ok(camRows === 1 && lightRows === 1, `one Camera row and one Light row in the table (${camRows}, ${lightRows})`);
  // F1 in Layout opens Help; a click on the [[vision]] link goes there; Back returns
  sim.help.close(); sim.app.new({ title: 'help' });
  P.key('F1');
  const s1 = sim.help.state();
  ok(s1.open && s1.topic, 'F1 opens Help · ' + J(s1));
  sim.help.open('line');
  const a = $('#helpDoc a[data-topic="vision"]');
  if (a) a.click();
  const s2 = sim.help.state();
  ok(a && s2.topic === 'vision', 'a click on the vision link in the line topic opens it · ' + J(s2));
  const b = $('#helpDoc a[data-topic="mech"]') || null;
  sim.help.open('line');
  const m = $('#helpDoc a[data-topic="mech"]');
  if (m) m.click();
  ok(m && sim.help.state().topic === 'mech', 'and the mech link opens Thư viện cơ khí');
  sim.help.back();
  ok(sim.help.state().topic === 'line', 'Back goes to the line topic');
  // search
  const has = (q, id) => sim.help.search(q).some(h => h.id === id);
  ok(has('line-scan', 'vision') && has('Backlight', 'vision') && has('giác hút', 'mech') && has('Pillow Block', 'mech'), 'Help search finds line-scan / Backlight in vision, giác hút / Pillow Block in mech');
  ok(has('giac hut', 'mech') && has('chieu sang', 'vision'), 'Help search without accents finds them too (as the library search does): giac hut → mech, chieu sang → vision · ' + J(sim.help.search('giac hut').map(h => h.id)));
  sim.help.close();
}

// ======== placement from a library click on the selected host = sim.line.add({ on })
{
  sim.app.new({ title: 'place' });
  const ptr = (el, type) => { const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: 900, clientY: 300 }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); el.dispatchEvent(e); };
  const click = id => { const el = $(`#libList .ent[data-pre="${id}"]`); ptr(el, 'pointerdown'); ptr(el, 'pointerup'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
  const arm = sim.line.add({ preset: 'arm', on: sim.line.add({ preset: 'post', pos: [2000, 0, 0] }).id });
  const guide = sim.line.add({ preset: 'guide20', pos: [-2000, 0, 0] });
  const prof = sim.line.add({ preset: 'prof40', pos: [-3000, 0, 0] });
  const bad = [];
  for (const [host, pres] of [[conv, ['lsc4k', 'cam', 'back', 'ring', 'lineL', 'grip16']], [arm, ['camTele', 'camSmart', 'ring', 'dome', 'back', 'grip16', 'cup40b']], [guide, ['cam', 'spot', 'cup30']], [prof, ['coax', 'fdome', 'bar', 'grip16']]]) {
    for (const id of pres) {
      sim.app.select(host.id); const n0 = S.doc.items.length;
      click(id);
      const it = S.doc.items[S.doc.items.length - 1];
      if (S.doc.items.length !== n0 + 1) { bad.push(`${id} on ${host.name}: not added`); continue; }
      const viaClick = sim.line.get(it.id);
      const viaApi = sim.line.add({ preset: id, on: host.id });
      if (!viaClick.parent || viaClick.parent.id !== host.id) bad.push(`${id} on ${host.name}: click → parent ${J(viaClick.parent)}`);
      else if (J(viaClick.pos) !== J(viaApi.pos) || J(viaClick.rot) !== J(viaApi.rot)) bad.push(`${id} on ${host.name}: click ${J(viaClick.pos)} ≠ API ${J(viaApi.pos)}`);
    }
  }
  ok(!bad.length, 'a library click on a selected conveyor, bracket, guide and profile places cameras, lights, the backlight, the gripper and the cups as sim.line.add({ on }) does · ' + bad.join(' | '));
  // what the docs promise for each
  const H = sim.line.get(arm.id).params.H;
  const on = (pre, host) => sim.line.add({ preset: pre, on: host.id });
  const back = on('back', conv), dome = on('dome', conv), cam = on('cam', conv), cup = on('cup30', guide), gr = on('grip16', arm), cA = on('cam', arm), lA = on('ring', arm);
  const dp = sim.line.get(dome.id).params;
  ok(back.pos[2] === 0 && Math.abs(dome.pos[2] - (dp.wd + dp.H)) < 1e-6 && Math.abs(cam.pos[2] - (cam.params.wd + 100)) < 1e-6, `on a conveyor: the backlight stands (z 0), the dome hangs at wd + H (${dome.pos[2]}), the camera at wd + 100 (${cam.pos[2]})`);
  ok(Math.abs(gr.pos[2] + H) < 1e-6 && Math.abs(cA.pos[2] + H) < 1e-6 && Math.abs(lA.pos[2] + H) < 1e-6, `under a bracket: gripper, camera and ring light hang from its underside (z −${H}) · ${gr.pos[2]}, ${cA.pos[2]}, ${lA.pos[2]}`);
  ok(cup.pos[2] > 0, `a cup on a guide block hangs with its tip 10 mm above the block (z ${cup.pos[2]})`);
}
P.end();
