// Agent C, UI round 3 (swarm/ui1, final verification of B's round 4):
// T5 — with Statistics showing, Play / Pause / Step refresh the panel in place (repane → refreshStats): the same
//      #statsBody and #sLog many times over, the reader at the top, in the middle and at the end keeps the place;
//      a selection change while playing keeps it too; another pane and back makes the panel once, then in place
//      again; Reset while paused makes it again with "No events yet".
// T6 — "Sketch on which plane?": a plane by click and by keyboard, Esc and Cancel: the dialog closes, the focus is
//      on a control that shows or the 3D view, never the body.
// The tooltips "Select (S)" and "Normal To (N)" (and every sketch tool tooltip with a key) do what the key does.
// --mm-h: the CSS rules (default = #mm height, 32px with #mm under max-height:820px, 0 where #mm is hidden) and the
//      toast and agent bar sit on it. The Library Help topic has the keyboard line, and the keys do what it says.
// jsdom has no layout: #sLog gets a stand-in box (100 px, 20 px a row, a 20 px header) as in ui156; getClientRects
// says an element shows unless it or a parent is hidden (as in ui157).
import { simPage } from './lib/sim-page.mjs';
import fs from 'fs';

const P = await simPage({
  setup(w) {
    const shows = el => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { if (n.hidden) return false; const cs = w.getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
    w.HTMLElement.prototype.getClientRects = function () { return shows(this) ? [{ width: 10, height: 10 }] : []; };
  },
});
const { ok, sim, d, w, S, A, key } = P;
const world = A.world;
const $ = s => d.querySelector(s);
const ae = () => d.activeElement;
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await P.sleep(20); return f(); };

// ---- the stand-in layout of #sLog
const RH = 20, BOX = 100, scr = new WeakMap();
const isLog = el => el && el.id === 'sLog';
const logMax = el => Math.max(0, el.scrollHeight - el.clientHeight);
Object.defineProperty(w.HTMLElement.prototype, 'scrollTop', { configurable: true,
  get() { return isLog(this) ? (scr.get(this) || 0) : 0; },
  set(v) { if (isLog(this)) scr.set(this, Math.max(0, Math.min(logMax(this), Math.round(+v || 0)))); } });
Object.defineProperty(w.HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return isLog(this) ? RH + (this.querySelector('tbody')?.rows.length || 0) * RH : 0; } });
Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return isLog(this) ? BOX : 0; } });
Object.defineProperty(w.HTMLTableRowElement.prototype, 'offsetTop', { configurable: true, get() { return this.closest('#sLog') && this.parentElement?.tagName === 'TBODY' ? RH + this.sectionRowIndex * RH : 0; } });
const rows = () => [...d.querySelectorAll('#sLog tbody tr')];
const num = s => parseFloat(String(s).replace(/,/g, ''));
const tOf = r => r ? num(r.children[0].textContent) : NaN;
const shownN = () => { const h = $('#sLog')?.closest('.sec')?.querySelector('h4'); const m = h && /\((\d+)\)/.exec(h.textContent); return m ? +m[1] : 0; };
const topRow = () => { const lg = $('#sLog'), st = lg.scrollTop; return rows().find(r => r.offsetTop >= st); };
const place = () => { const lg = $('#sLog'), r = topRow(); return { lg, body: $('#statsBody'), t: tOf(r), y: r ? r.offsetTop - lg.scrollTop : NaN, st: lg.scrollTop, end: lg.scrollTop === logMax(lg) }; };

// ================= T5
sim.app.new({ title: 'T5' }); await P.sleep(30);
const conv = sim.line.add({ preset: 'conv', params: { feed: 0 } });
const conv2 = sim.line.add({ preset: 'conv', pos: [0, 1500, 0], params: { feed: 0 } });
sim.logic.add({ name: 'Tick', when: { type: 'timer', every: 1000, start: 1000 }, then: [{ do: 'wait', s: 1 }] });
await P.sleep(30);
let T = 1;
const push = n => { for (let k = 0; k < n; k++) { world.events.push({ t: T, kind: 'remove', from: conv.id, id: conv.id }); T = Math.round((T + 0.01) * 100) / 100; } };
const settle = async () => { const n = world.events.length; return until(() => shownN() === n && rows().length === Math.min(n, 2000)); };
$('#bStats').click(); await P.sleep(30);
sim.run.reset(); await P.sleep(40); T = 1; sim.run.setRate(1); sim.run.play(); await P.sleep(60);
push(1500); await settle(); await P.sleep(200);
ok(S.pm === 'stats' && S.play && rows().length === 1500, `Statistics open, playing, 1500 rows in the log (${rows().length})`);

// Play / Pause / Step many times with the reader at the top, the middle and the end
for (const where of ['top', 'middle', 'end']) {
  if (!S.play) { sim.run.play(); await P.sleep(60); }
  const lg0 = $('#sLog');
  if (where === 'top') lg0.scrollTop = 0; else if (where === 'middle') lg0.scrollTop = RH * 700 + 9; else lg0.scrollTop = 1e9;
  const p0 = place(); let bad = '', sameEl = true;
  const how = ['pause', 'play', 'pause', 'step', 'step', 'play', 'space', 'step', 'space', 'button', 'button', 'pause', 'step', 'play'];
  for (const h of how) {
    if (h === 'pause') sim.run.pause(); else if (h === 'play') sim.run.play(); else if (h === 'step') key('.'); else if (h === 'space') key(' '); else $('#bPlay') ? $('#bPlay').click() : sim.run.play();
    await P.sleep(40);
    const p = place();
    if (p.lg !== p0.lg || p.body !== p0.body) sameEl = false;
    const placed = where === 'top' ? p.st === 0 : where === 'middle' ? p.t === p0.t && p.y === p0.y : p.end;
    if (!placed && !bad) bad = `after ${h}: scrollTop ${p.st}, top row t ${p.t} at ${p.y} px (was t ${p0.t} at ${p0.y})`;
  }
  ok(sameEl, `T5 ${how.length} Play/Pause/Step/Space presses, reader at the ${where}: the same #statsBody and #sLog all along (refreshed in place)`);
  ok(!bad, `T5 … and the reader at the ${where} keeps the place ${bad ? '— ' + bad : ''}`);
}
ok(d.querySelectorAll('#statsBody').length === 1 && d.querySelectorAll('#sLog').length === 1, 'T5 one #statsBody, one #sLog after all that');
ok($('#bStats').classList.contains('on') && $('#bStats').getAttribute('aria-pressed') === 'true', 'T5 the Statistics button stays pressed');

// a selection change while playing
{
  if (!S.play) { sim.run.play(); await P.sleep(60); }
  $('#sLog').scrollTop = RH * 400 + 3; const p0 = place();
  sim.app.select(conv2.id); await P.sleep(60);
  const p1 = place();
  sim.app.select(conv.id); await P.sleep(60);
  sim.app.select(null); await P.sleep(60);
  const p2 = place();
  ok(S.pm === 'stats' && p1.body === p0.body && p2.lg === p0.lg && p1.t === p0.t && p1.y === p0.y && p2.t === p0.t && p2.y === p0.y,
    `T5 a selection change while playing (select, another, none): Statistics stays, in place, the row read (t ${p0.t}) stays at ${p0.y} px · now t ${p2.t} at ${p2.y} px`);
  // and with events coming in at the same time
  push(30); sim.app.select(conv2.id); await settle(); await P.sleep(300);
  const p3 = place();
  ok(p3.lg === p0.lg && p3.t === p0.t && p3.y === p0.y && rows().length === 1530, `T5 30 events with a selection change: in place, the row read stays (t ${p3.t} at ${p3.y} px), 1530 rows`);
}

// another pane and back: made once, then in place again
for (const other of ['logic', 'tree', 'escape']) {
  const b0 = $('#statsBody');
  if (other === 'logic') { $('#bLogic').click(); await P.sleep(40); }
  else if (other === 'tree') { $('.tabs button[data-tab="tree"]').click(); await P.sleep(40); }
  else { key('Escape'); await P.sleep(40); }
  const gone = !$('#statsBody');
  if (other === 'tree') { $('.tabs button[data-tab="prop"]').click(); await P.sleep(40); }
  else { $('#bStats').click(); await P.sleep(40); }
  const b1 = $('#statsBody'), l1 = $('#sLog');
  const atEnd = l1 && l1.scrollTop === logMax(l1);
  l1.scrollTop = RH * 300; const p0 = place();
  sim.run.pause(); await P.sleep(40); key('.'); await P.sleep(40); sim.run.play(); await P.sleep(40);
  const p1 = place();
  ok(gone && b1 && b1 !== b0 && p1.body === b1 && p1.lg === l1 && p1.t === p0.t && p1.y === p0.y,
    `T5 Statistics → ${other} → Statistics: made again once (new #statsBody), then Pause/Step/Play in place (t ${p1.t} at ${p1.y} px)`);
  if (other !== 'tree') ok(atEnd, `T5 … opened again from the ribbon, the log is at its end (${l1.scrollTop} of ${logMax(l1)})`);
}
ok(S.pm === 'stats' && S.tab === 'prop' && $('.tabs button[data-tab="prop"]').getAttribute('aria-selected') === 'true', 'T5 the Properties tab is marked selected with Statistics showing');

// Reset during Pause
{
  sim.run.pause(); await P.sleep(40);
  $('#sLog').scrollTop = RH * 600; const b0 = $('#statsBody');
  sim.run.reset(); await P.sleep(80);
  ok(S.pm === 'stats' && !$('#sLog') && /No events yet/.test($('#statsBody').textContent), 'T5 Reset while paused: Statistics stays, no log, "No events yet"');
  T = 1; sim.run.play(); await P.sleep(60); push(50); await settle(); await P.sleep(300);
  const l = $('#sLog');
  ok(l && rows().length === 50 && l.scrollTop === logMax(l) && tOf(rows()[0]) === 1, `T5 Play after that: a new log of 50 rows at its end (${l && l.scrollTop} of ${l && logMax(l)})`);
  l.scrollTop = RH * 20; const p0 = place();
  sim.run.pause(); await P.sleep(40); key('.'); await P.sleep(40);
  const p1 = place();
  ok(p1.lg === l && p1.t === p0.t && p1.y === p0.y, `T5 … and Pause / Step keep the place in it (t ${p1.t} at ${p1.y} px)`);
  void b0;
}
sim.run.reset(); await P.sleep(40);
$('#bStats').click(); await P.sleep(30);
ok(S.pm !== 'stats', 'Statistics closed again');

// ================= T6 and the Part tooltips
const good = a => !!a && a !== d.body && a.isConnected && !a.closest('#modal') && a.getClientRects().length > 0;
const isOpen = () => $('#modal').classList.contains('open');
const canvas = $('#stage > canvas');
const desc = el => !el ? 'null' : el === d.body ? 'body' : `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.isConnected ? '' : ' (removed)'}`;
sim.app.setMode('part'); await P.sleep(150);
$('#ptSketch').click(); await P.sleep(30);
const bSk = $('#pSketch');
const exitSk = async () => { key('Escape'); await P.sleep(20); key('Enter'); await P.sleep(40); };
// leaving a sketch shows the Features tab: back to the Sketch tab, so the Sketch button shows
const clearPlane = async () => { for (let i = 0; i < 3; i++) { key('Escape'); await P.sleep(20); } $('#ptSketch').click(); await P.sleep(20); };
for (const [how, plane] of [['click', 'XY'], ['keyboard', 'YZ'], ['Enter', 'XZ']]) {
  await clearPlane();
  bSk.focus(); bSk.click(); await P.sleep(30);
  const opened = isOpen() && /Sketch on which plane/.test($('#mTitle').textContent) && good(bSk);
  const pl = $(`#mbox [data-pp="${plane}"]`);
  if (how === 'click') pl.click();
  else if (how === 'keyboard') { pl.focus(); pl.click(); }
  else { pl.focus(); pl.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); if (isOpen()) pl.click(); }
  await P.sleep(60);
  const a = ae();
  ok(opened && !isOpen() && good(a),
    `T6 "Sketch on which plane?" › ${plane} by ${how}: closed, the focus on a control that shows (${desc(a)})`);
  ok(!!d.querySelector('#modal:not(.open)') && !$('#mbox').contains(a), `T6 … the focus is not left in the closed dialog`);
  if (plane === 'XY') {
    // the tooltips while the sketch is open
    const selB = $('[data-sk="select"]'), nB = $('#pNormal');
    const tip = el => el.getAttribute('title') || el.dataset.tip || el.getAttribute('aria-label') || '';
    ok(/^Select \(S\)/.test(tip(selB)) && /^Normal To \(N\)/.test(tip(nB)), `the tooltips read "${tip(selB).slice(0, 10)}…" and "${tip(nB).slice(0, 13)}…"`);
    // every sketch tool tooltip with a key: the key picks that tool
    let wrong = [];
    for (const b of d.querySelectorAll('[data-sk]')) {
      const m = /\(([A-Z])\)/.exec(tip(b)); if (!m) continue;
      A.setTool(b.dataset.sk === 'line' ? 'circle' : 'line'); await P.sleep(10);
      key(m[1].toLowerCase()); await P.sleep(15);
      const lower = S.pe.tool;
      A.setTool(b.dataset.sk === 'line' ? 'circle' : 'line'); await P.sleep(10);
      key(m[1]); await P.sleep(15);
      if (lower !== b.dataset.sk || S.pe.tool !== b.dataset.sk) wrong.push(`${m[1]} → ${lower}/${S.pe.tool} (wants ${b.dataset.sk})`);
    }
    ok(!wrong.length, `every sketch tool whose tooltip names a key gets picked by that key, lower and upper case ${wrong.join('; ')}`);
    A.setTool('line'); await P.sleep(10); key('s'); await P.sleep(20);
    ok(S.pe.tool === 'select' && $('[data-sk="select"]').classList.contains('on'), 'S in a sketch picks Select and lights its button');
    // N looks straight at the plane, as the Normal To button does
    const dir = () => { const c = A.camera.position, t = A.controls.target; const v = [c.x - t.x, c.y - t.y, c.z - t.z], l = Math.hypot(...v); return v.map(x => x / l); };
    key('1'); await P.sleep(20); const iso = dir();
    key('n'); await P.sleep(20); const byKey = dir();
    key('1'); await P.sleep(20); nB.click(); await P.sleep(20); const byBtn = dir();
    key('1'); await P.sleep(20); key('N'); await P.sleep(20); const byKeyU = dir();
    const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6);
    ok(Math.abs(iso[2]) < 0.99 && Math.abs(byKey[2]) > 0.999 && same(byKey, byBtn) && same(byKeyU, byBtn), `N (and Shift+N) in an XY sketch looks straight at the plane, the same view as the Normal To button (${byKey.map(x => x.toFixed(3))})`);
  }
  await exitSk(); await P.sleep(40);
}
for (const how of ['Esc', 'Cancel']) {
  await clearPlane();
  bSk.focus(); bSk.click(); await P.sleep(30);
  const opened = isOpen();
  if (how === 'Esc') key('Escape'); else [...d.querySelectorAll('#mbox .mf button')].find(b => /^Cancel/.test(b.textContent)).click();
  await P.sleep(30);
  ok(opened && !isOpen() && ae() === bSk, `T6 "Sketch on which plane?" › ${how}: back on the Sketch button (${desc(ae())})`);
}
sim.app.setMode('line'); await P.sleep(80);

// ================= --mm-h
{
  const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  // flat list of rules with their media context
  const rules = []; let i = 0;
  (function walk(s, media) {
    let k = 0;
    while (k < s.length) {
      const o = s.indexOf('{', k); if (o < 0) break;
      const sel = s.slice(k, o).trim();
      let depth = 1, j = o + 1; while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const body = s.slice(o + 1, j - 1);
      if (sel.startsWith('@media')) walk(body, sel); else if (!sel.startsWith('@')) rules.push({ sel, body, media, i: i++ });
      k = j;
    }
  })(css, '');
  const decl = (r, p) => { const m = new RegExp(`(?:^|;)\\s*${p.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+)`).exec(r.body); return m ? m[1].trim() : null; };
  const sels = r => r.sel.split(',').map(x => x.trim());
  const mmH = rules.filter(r => decl(r, '--mm-h') != null);
  const rootDef = mmH.filter(r => !r.media && sels(r).includes(':root')).map(r => decl(r, '--mm-h'));
  const mmHeight = rules.filter(r => sels(r).includes('#mm') && decl(r, 'height') != null);
  const baseH = mmHeight.filter(r => !r.media).map(r => decl(r, 'height')).at(-1);
  ok(rootDef.length >= 1 && rootDef.at(-1) === baseH, `--mm-h by default (${rootDef.at(-1)}) is the Motion Study bar's height (${baseH})`);
  // in every media query that changes #mm's height, --mm-h follows
  const medias = [...new Set(mmHeight.filter(r => r.media).map(r => r.media))];
  const bad = [];
  for (const m of medias) {
    const h = mmHeight.filter(r => r.media === m).map(r => decl(r, 'height')).at(-1);
    const v = mmH.filter(r => r.media === m && sels(r).includes(':root')).map(r => decl(r, '--mm-h')).at(-1);
    if (h !== v) bad.push(`${m}: #mm ${h}, --mm-h ${v}`);
  }
  ok(medias.some(m => /max-height:\s*820px/.test(m)) && !bad.length, `every media query that sets #mm's height sets --mm-h to it (${medias.join(' | ')}) ${bad.join('; ')}`);
  const m820 = mmH.find(r => /max-height:\s*820px/.test(r.media) && sels(r).includes(':root'));
  ok(m820 && decl(m820, '--mm-h') === '32px', `under max-height:820px --mm-h is 32px (${m820 && decl(m820, '--mm-h')})`);
  // where #mm is hidden, --mm-h is 0
  const hid = new Set(rules.filter(r => /display\s*:\s*none/.test(r.body)).flatMap(r => sels(r)).filter(s => /^body[.\w-]*\s+#mm$/.test(s)).map(s => s.replace(/\s+#mm$/, '')));
  const zero = new Set(mmH.filter(r => /^0(px)?$/.test(decl(r, '--mm-h'))).flatMap(sels));
  const miss = [...hid].filter(s => !zero.has(s));
  ok(hid.has('body.part') && hid.has('body.design.asm') && !miss.length, `--mm-h is 0 wherever #mm is hidden (${[...hid].join(', ')}) ${miss.length ? 'missing for ' + miss.join(', ') : ''}`);
  // the 0 rule is not undone by a later :root rule of equal or lower weight in the same context — body is a closer element, so it wins anyway
  // toast and agent bar: the last bottom set on them uses --mm-h
  for (const id of ['#toast', '#agentBar']) {
    const rs = rules.filter(r => sels(r).some(s => s === id || s === ':root[data-theme=dark] ' + id) && decl(r, 'bottom') != null && !r.media);
    const last = rs.at(-1);
    ok(last && /var\(--mm-h\)/.test(decl(last, 'bottom')), `${id}: its bottom (${last ? decl(last, 'bottom') : 'none'}) uses --mm-h`);
    const medR = rules.filter(r => r.media && sels(r).includes(id) && decl(r, 'bottom') != null && !/var\(--mm-h\)/.test(decl(r, 'bottom')));
    ok(!medR.length, `${id}: no media query puts it back at a fixed bottom ${medR.map(r => r.media + ' ' + decl(r, 'bottom')).join('; ')}`);
  }
  // in the page: the computed value follows the mode (jsdom resolves custom properties set on body)
  const cv = () => w.getComputedStyle(d.body).getPropertyValue('--mm-h').trim();
  const line = cv(); sim.app.setMode('part'); await P.sleep(120); const part = cv(); sim.app.setMode('line'); await P.sleep(80);
  const want = w.innerHeight <= 820 ? '32px' : '38px';
  ok(line === want && part === '0px', `computed --mm-h on body: Layout "${line}" (window ${w.innerHeight} px tall, wants ${want}), Part "${part}"`);
}

// ================= Help › Library: the keyboard line, and the keys do it
{
  const t = sim.help.topic('library').text;
  const line = t.split('\n').find(l => /Tab/.test(l) && /Enter/.test(l) && /Space/.test(l));
  ok(!!line && /My Components|Component Library/.test(t), `the Library topic has the keyboard line: "${(line || '').trim().slice(0, 70)}…"`);
  const hits = sim.help.search ? sim.help.search('Space') : null;
  if (hits) ok((Array.isArray(hits) ? hits : hits.topics || []).some(h => (h.id || h) === 'library'), 'Help search for "Space" finds the Library topic');
  sim.app.new({ title: 'Keys' }); await P.sleep(40);
  const ents = [...d.querySelectorAll('#libList .ent[data-pre]')];
  const n0 = sim.line.list().length;
  ents[0].focus(); ents[0].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await P.sleep(60);
  const n1 = sim.line.list().length;
  const e2 = [...d.querySelectorAll('#libList .ent[data-pre]')][0]; e2.focus();
  const sp = new w.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }); e2.dispatchEvent(sp); await P.sleep(60);
  const n2 = sim.line.list().length;
  ok(n1 === n0 + 1 && n2 === n1 + 1 && !S.play && sp.defaultPrevented, `Enter and Space on a focused library entry each add it (${n0} → ${n1} → ${n2}), Space does not start Play`);
}
P.end();
