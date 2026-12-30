// Agent B3, round 7 — the Component Library panel (spec A §4): categories in the catalog order with Mechanical right
// after Structure; inside Mechanical a small sub-heading per group (Frame and Profiles, Linear Motion, Drives and
// Transmission, Pneumatics and Handling), not focusable, the category count still the number of presets; the search
// looks through the tags and the group too, in English and Vietnamese, with or without accents; the tooltip has the
// name, maker and model, the sub text and a use hint; the Help topic "Thư viện cơ khí" and the PLACEMENT row.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const search = async q => { $('#q').value = q; $('#q').dispatchEvent(new w.Event('input', { bubbles: true })); await P.sleep(20); };
const cat = name => $$('#libList details.cat').find(x => x.querySelector('summary span').textContent === name);
const presetsIn = el => [...el.querySelectorAll('.ent[data-pre]')].map(e => e.dataset.pre);

sim.app.new({ title: 'Library' }); await P.sleep(40);
// ---- categories and sub-headings
{
  const names = $$('#libList details.cat:not(.mine) summary span').map(s => s.textContent);
  const iS = names.indexOf('Structure'), iM = names.indexOf('Mechanical');
  ok(names[0] === 'Motion' && iM === iS + 1 && names.indexOf('Machine Vision') > iM && names.indexOf('Sensors and Actuators') > iM, `the categories: ${names.join(' · ')} (Mechanical right after Structure)`);
  const m = cat('Mechanical'), heads = [...m.querySelectorAll('.lsub')];
  ok(heads.map(h => h.textContent).join('|') === 'Frame and Profiles|Linear Motion|Motors and Gearboxes|Drives and Transmission|Pneumatics and Handling', `Mechanical has 5 sub-headings (round 9: + Motors and Gearboxes): ${heads.map(h => h.textContent).join(' | ')}`);
  ok(m.querySelector('summary em').textContent === '33' && presetsIn(m).length === 33, /* 22 + 6 motors, 5 gearboxes (round 9) */ `its count is the number of presets (${m.querySelector('summary em').textContent}), not the rows`);
  // each sub-heading is followed by its group's presets
  const kids = [...m.children].filter(x => x.tagName !== 'SUMMARY'), seq = [];
  let gr = null; for (const k of kids) { if (k.classList.contains('lsub')) gr = k.textContent; else seq.push(`${gr}:${k.dataset.pre}`); }
  const want = sim.line.presets().filter(p => p.group && sim.line.types().find(t => t.type === p.type).category === 'Mechanical').map(p => `${p.group}:${p.id}`);
  ok(seq.join() === want.join(), 'each preset is under the sub-heading of its group, in the catalog order');
  ok(heads.every(h => h.tabIndex < 0 && !h.hasAttribute('tabindex') && h.getAttribute('role') === 'presentation' && !h.dataset.pre), 'a sub-heading is not focusable and is no entry');
  for (const c of ['Motion', 'Structure', 'Products']) ok(cat(c) && !cat(c).querySelector('.lsub'), `${c} has no sub-headings (its presets have no group)`);
  ok($$('#libList .ent[data-pre]').length === sim.line.presets().length, `every preset has one entry (${$$('#libList .ent[data-pre]').length})`);
  ok(presetsIn(m).every(id => $(`#libList .ent[data-pre="${id}"] .ic svg`)), 'every mechanical entry shows an icon');
  // the CSS of the sub-heading: small, uppercase, muted
  const css = d.documentElement.outerHTML;
  ok(/\.lsub\{[^}]*font-size:var\(--fs-xs\)[^}]*text-transform:uppercase[^}]*color:var\(--muted\)/.test(css), 'the sub-heading style: 11 px (var(--fs-xs)), uppercase, muted');
}
// ---- tooltip
{
  const t = $('#libList .ent[data-pre="screw16"]').title;
  ok(/^Ball Screw Ø16\nØ16 × 500 mm, lead 5\n.*5 mm per turn.*\nDrag into the viewport, or click to add$/s.test(t), `the tooltip: name, sub text, use hint, how to add · ${JSON.stringify(t)}`);
  const c = $('#libList .ent[data-pre="cam"]').title;
  ok(/^Camera · Basler a2A1920-51gm\n/.test(c), `a preset with a maker and model names them after its name · ${JSON.stringify(c.split('\n')[0])}`);
}
// ---- search: tags, group, Vietnamese with or without accents
{
  const found = async q => { await search(q); return $$('#libList .ent[data-pre]').map(e => e.dataset.pre); };
  const cases = [
    ['vít me', ['screw16']], ['vit me', ['screw16']], ['VÍT ME BI', ['screw16']],
    ['giác hút', ['cup30', 'cup40b']], ['giac hut', ['cup30', 'cup40b']],
    ['nhôm định hình', ['prof40', 'prof45', 'prof4080', 'prof20', 'angle40']], ['nhom dinh hinh', ['prof40', 'prof45', 'prof4080', 'prof20', 'angle40']],
    ['ray dẫn hướng', ['guide20', 'guide25']], ['LM guide', ['guide20', 'guide25']],
    ['động cơ servo', ['servo400', 'servo750', 'servoGb']], ['hộp số', ['servoGb', 'gbPl10', 'gbPl50', 'gbWorm30', 'gbHel20', 'gbBev20']], /* round 9: + the gearboxes */
    ['xi lanh khí nén', ['cyl', 'cylC32', 'cylIso50']], ['Festo', ['cylC32', 'cylIso50']],
    ['hàng rào an toàn', ['fence']], ['SFU1605', ['screw16']], ['UCP', ['ucp205']], ['tay kẹp', ['grip16']],
    ['Linear Motion', ['guide20', 'guide25', 'screw16']], ['Pneumatics and Handling', ['cylC32', 'cylIso50', 'grip16', 'cup30', 'cup40b']],
  ];
  const bad = [];
  for (const [q, want] of cases) { const got = await found(q); if (got.join() !== want.join()) bad.push(`"${q}" → ${got.join(', ') || 'none'} (want ${want.join(', ')})`); }
  ok(!bad.length, `the search finds presets by their tags and group, English and Vietnamese, with or without accents (${cases.length} queries) · ${bad.join(' | ')}`);
  await search('giác hút');
  const m = cat('Mechanical');
  ok(m && [...m.querySelectorAll('.lsub')].map(h => h.textContent).join() === 'Pneumatics and Handling' && m.querySelector('summary em').textContent === '2', 'a search shows only the sub-headings with matches, and the count of what matches');
  await search('Ball Screw');
  ok($$('#libList .ent[data-pre]').map(e => e.dataset.pre).join() === 'screw16', 'the search still finds by name');
  await search('xyzzy-nothing');
  ok(!$$('#libList .ent[data-pre]').length && !$$('#libList .lsub').length, 'no match: no preset and no sub-heading');
  await search('');
  ok($$('#libList .ent[data-pre]').length === sim.line.presets().length, 'clearing the search shows every preset again');
}
// ---- Help: the topic, the line topic, PLACEMENT
{
  const t = sim.help.topics().find(x => x.id === 'mech');
  ok(t && t.title === 'Thư viện cơ khí', `Help has the topic "Thư viện cơ khí" (${t && t.title})`);
  const txt = sim.help.topic('mech').text;
  ok(['Frame and Profiles', 'Linear Motion', 'Drives and Transmission', 'Pneumatics and Handling', 'tĩnh', 'mặt đáy', 'treo', '1000 mm', 'Linear Axis', 'Pneumatic Cylinder', 'Rotary Table', 'Mate', 'UCP205'.slice(0, 3)].every(k => txt.includes(k)),
    'the topic: the four groups, static models, origin on the bottom face, the hanging gripper and cup, how to make them move');
  const L = sim.help.topic('line').text;
  ok(/Mechanical/.test(L) && /Thư viện cơ khí/.test(L) && /Thiết bị cơ khí/.test(L) && /không dấu/.test(L), 'the Layout topic lists the presets by category, links Thư viện cơ khí and has the row Thiết bị cơ khí');
  const api = sim.help.topic('api').text;
  ok(/Mechanical parts/.test(api) && /static/.test(api) && /hang from their \*?\*?top face|hang from their top face/.test(api.replace(/\*\*/g, '')), 'the API topic (PLACEMENT) has the Mechanical parts row');
  sim.help.open('mech'); await P.sleep(20);
  ok([...d.querySelectorAll('#helpNav a')].some(a => /Thư viện cơ khí/.test(a.textContent)), 'the Help nav lists it');
  sim.help.close();
}
P.end();
