// Agent C round 5 — a regression pass over the whole app as a user, through the page's own buttons and keys where
// the page has them (jsdom, the real CAD kernel), with window.sim to read what happened:
// the Sample line, Play / Pause / Step / Reset; Statistics and its Export CSV; Record start / stop; Measure; the Part
// environment (a sketch and an extrude, Back to Line); the Assembly (insert, a Coincident mate through the
// PropertyManager, Save to Library); the library component clicked into the line; F1 in every environment (and with
// Statistics or Measure open, and while a sketch is edited); Undo across it all; no page error.
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({
  env: null, setup(w) {
    w.HTMLCanvasElement.prototype.toDataURL = function (t) { return `data:${t || 'image/png'};base64,` + 'A'.repeat(300); };
    class MR {
      static isTypeSupported(t) { return /webm/.test(t); }
      constructor(stream, opt) { this.mimeType = opt.mimeType || 'video/webm'; this.state = 'inactive'; }
      start() { this.state = 'recording'; this.iv = setInterval(() => this.ondataavailable && this.ondataavailable({ data: new w.Blob([new Uint8Array(100)], { type: this.mimeType }) }), 20); }
      stop() { clearInterval(this.iv); this.state = 'inactive'; setTimeout(() => { this.onstop && this.onstop(); }, 5); }
    }
    w.MediaRecorder = MR;
    w.HTMLCanvasElement.prototype.captureStream = () => ({ getTracks: () => [{ stop() { } }] });
  },
});
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const $ = id => d.getElementById(id);
const key = (k, o = {}) => (o.target || d).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const F1 = () => { key('F1'); const t = sim.help.state().topic; key('Escape'); return t; };
const pane = () => $('pane');

// ======== the Sample line and the run buttons
sim.app.setMode('line');
ok(F1() === 'line', 'F1 in Layout: the Layout topic');
$('bDemo').click(); await H.sleep(20);
if ($('ccOk') && !$('cc').hidden) $('ccOk').click();
await H.until(() => sim.app.state().sample === true && sim.line.list().length > 3, 5000);
const st0 = sim.app.state();
ok(st0.sample === true && st0.items > 3, `Sample loads the sample line (${st0.items} components)`);
$('bPlay').click(); await H.until(() => sim.run.time().time > 0.2, 5000);
const tPlay = sim.run.time();
ok(tPlay.state === 'running' && tPlay.time > 0 && $('bPlay').classList.contains('on') !== undefined, `Play runs it (${tPlay.time} s)`);
$('bPlay').click(); await H.sleep(30);
const tPause = sim.run.time();
ok(tPause.state === 'paused', 'Play again pauses');
$('bStep').click(); await H.sleep(30);
ok(sim.run.time().time > tPause.time && sim.run.time().state === 'paused', `Step moves on one step (${tPause.time} → ${sim.run.time().time} s)`);
$('bReset').click(); await H.sleep(30);
ok(sim.run.time().state === 'ready' && sim.run.time().time === 0 && sim.run.events().length === 0, 'Reset: ready, 0 s, the events cleared');

// ======== Statistics and Export CSV, Record
sim.run.advance(20);
$('bStats').click();
const s = sim.run.stats();
const fedCell = pane().querySelector('[data-stat="fed"]');
ok(S.pm === 'stats' && fedCell && fedCell.textContent.startsWith(String(s.fed)), `Statistics opens with the numbers of the run (fed ${s.fed})`);
ok(F1() === 'automation' && S.pm === 'stats', 'F1 with Statistics open: the automation topic, Statistics stays');
const nSaved = H.saved.length;
$('sCsv').click(); await H.sleep(20);
const csvBlob = H.saved[nSaved];
const csvText = csvBlob ? await csvBlob.text() : '';
ok(csvBlob && csvText === sim.run.exportCsv().text, `Export CSV downloads the CSV sim.run.exportCsv() gives (${csvText.split('\n').length - 1} lines)`);
key('Escape'); ok(!S.pm, 'Esc closes Statistics');
$('bRec').click(); await H.sleep(80);
ok(sim.record.status().recording && $('bRec').classList.contains('on'), 'Record starts recording (the button shows it)');
$('bRec').click(); await H.until(() => !sim.record.status().recording, 3000); await H.sleep(30);
const last = sim.record.last();
ok(!sim.record.status().recording && last && last.size > 0 && /webm/.test(last.mime), `Record again stops it and keeps the video (${last && last.size} bytes, ${last && last.mime})`);
sim.run.reset();

// ======== Measure
$('bMeasure').click();
ok(S.meas && $('bMeasure').classList.contains('on'), 'Measure opens');
{ const t = F1(); ok(t === 'measure', 'F1 with Measure open: the Measure topic · ' + t); }
const L = sim.line.list(), conv = L.find(i => i.type === 'conveyor'), cam = L.find(i => i.type === 'camera');
sim.measure.pick({ item: conv.id, origin: true }); sim.measure.pick({ item: cam.id, origin: true });
const ms = sim.measure.state();
const wc = sim.line.get(conv.id).world.pos, wk = sim.line.get(cam.id).world.pos;
ok(ms.selections.length === 2 && Math.abs(ms.between.distance - Math.hypot(wc[0] - wk[0], wc[1] - wk[1], wc[2] - wk[2])) < 1e-3, `two origins picked: the distance between them (${ms.between && ms.between.distance} mm)`);
$('bMeasure').click();
ok(!S.meas, 'the Measure button closes it');

// ======== Part: a sketch and an extrude, Back to Line
const u0 = sim.app.state().undo;
$('bPart').click(); await H.until(() => sim.app.getMode() === 'part', 10000);
ok(sim.app.getMode() === 'part' && F1() === 'part', 'the Part button opens the Part environment; F1 there: the Part topic');
sim.part.new({ name: 'Plate' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [100, 60] }, { type: 'circle', c: [50, 30], r: 10 }], keepOpen: true });
ok(F1() === 'sketch', 'F1 while a sketch is edited: the Sketch topic');
$('pExit').click(); await H.until(() => !sim.part.get().sketch, 5000);
ok(!sim.part.get().sketch, 'Exit Sketch closes the sketch');
const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
const vol = sim.part.get().volume;
ok(ex.ok && Math.abs(vol - (100 * 60 * 10 - Math.PI * 100 * 10)) < 2, `Boss-Extrude of the plate with a hole: volume ${vol}`);
$('pUndo').click(); await H.until(() => sim.part.get().features.length === 1, 5000);
ok(sim.part.get().features.length === 1, 'Undo in Part takes the extrude back');
$('pRedo').click(); await H.until(() => sim.part.get().features.length === 2, 5000); await H.until(() => !sim.part.get().busy, 10000);
ok(sim.part.get().features.length === 2 && Math.abs(sim.part.get().volume - vol) < 1e-6, 'Redo puts it back · ' + JSON.stringify({ f: sim.part.get().features.map(f => f.name), v: sim.part.get().volume }));
const plate = sim.app.getDocument();
$('bPartClose').click(); await H.until(() => sim.app.getMode() === 'line', 10000);
ok(sim.app.getMode() === 'line' && sim.line.list().length === L.length && sim.app.state().undo === u0, 'Back to Line: the line as it was, with its Undo history');

// ======== Assembly: insert, a mate through the PropertyManager, Save to Library
$('bAsm').click(); await H.until(() => sim.app.getMode() === 'assembly', 10000);
ok(sim.app.getMode() === 'assembly' && F1() === 'assembly', 'the Assembly button opens the Assembly; F1: the Assembly topic');
sim.assembly.new({ title: 'Plates' });
const [a] = await sim.assembly.insert({ part: plate, name: 'Plate' }), [b] = await sim.assembly.insert({ part: plate, name: 'Plate', at: [200, 0, 0] });
await H.until(() => H.built(), 20000);
const r = H.mate([H.PL(b.id, 0, 0, -1), H.PL(a.id, 0, 0, 1)]);
ok(S.doc.mates.length === 1 && S.doc.mates[0].t === 'coin', 'a mate made in the PropertyManager (two faces, OK): Coincident');
const wa = sim.assembly.get(a.id).world.pos, wb = sim.assembly.get(b.id).world.pos;
ok(Math.abs(wb[2] - wa[2] - 10) < 1e-3, `the second plate sits on the first (ΔZ ${wb[2] - wa[2]})`);
const H2 = H.mate([H.AX(b.id, f => Math.abs(f.r - 10) < 1e-6), H.AX(a.id, f => Math.abs(f.r - 10) < 1e-6)]);
ok(S.doc.mates.length === 2 && S.doc.mates[1].t === 'conc', 'two hole axes: Concentric');
const dof = sim.mates.dof({ item: b.id })[0].dof;
ok(dof === 1, `the plate turns about the hole: ${dof} DOF`);
const lc = sim.assembly.saveToLibrary({ name: 'Plate pair', category: 'C108' });
ok(sim.library.list({ search: 'Plate pair' }).some(c => c.id === lc.id), 'Save to Library: the pair is in My Components');

// ======== Library environment, then the component clicked into the line
$('bDsgClose') && sim.app.setMode('line');
$('bComp').click(); await H.until(() => sim.app.getMode() === 'library', 10000);
ok(sim.app.getMode() === 'library' && F1() === 'library', 'the Library button opens the Library environment; F1: its topic');
sim.app.setMode('line');
const n0 = sim.line.list().length;
const pe = (type, x, y) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
const en = d.querySelector(`#libList [data-lib="${lc.id}"]`);
if (en) { en.dispatchEvent(pe('pointerdown', 5, 5)); en.dispatchEvent(pe('pointerup', 5, 5)); }
await H.until(() => sim.line.list().length > n0, 10000);
const added = sim.line.list().slice(n0)[0];
ok(en && added && added.library && added.library.id === lc.id, `a click on the library entry puts the pair in the line, linked to it · ${JSON.stringify(added && { name: added.name, library: added.library })}`);
$('bUndo').click(); await H.sleep(30);
ok(sim.line.list().length === n0, 'Undo takes it out again');
$('bRedo').click(); await H.sleep(30);
ok(sim.line.list().length === n0 + 1, 'Redo puts it back');
ok(sim.run.advance(3).time === 3, 'the line runs with it');
sim.run.reset();

ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
