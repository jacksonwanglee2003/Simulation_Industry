// Agent C round 3 — the gaps B closed (view.screenshot sizes, record.stop() (a Promise) / record.last(), library.packAndGo)
// and the API as an AI agent reads it:
// - screenshot: width only / height only keep the view's proportions, both, the limits (16–4096, whole numbers), the
//   view keeps its size, REFUSED with a size while recording (a plain one still works);
// - record: last() is null before any video, stop({ wait }) resolves with name / size / mime once saved and last()
//   gives the same, stop() without opts stays synchronous, stopping twice;
// - packAndGo: the file name from the title (accents, slashes), REFUSED when empty, the design before the run when
//   packed mid-run, WRONG_MODE in Assembly, opens again with the same run;
// - describe() as the contract an agent codes against: every function has a summary, returns and an example; async
//   says whether the call returns a Promise (a function that returns a Promise in some mode or with some option must
//   say so, or the agent does not await it); parameter names; every error code is listed in sim.errorCodes.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({ record: true }), { ok, sim, S, d, err, sleep } = P;

// ======== screenshot
const cv = d.querySelector('#stage canvas'), W0 = cv.width, H0 = cv.height;
let s = sim.view.screenshot({ width: 640 });
ok(s.width === 640 && s.height === Math.round(640 * H0 / W0) && cv.width === W0 && cv.height === H0, `width 640 only: ${s.width}×${s.height} (the view is ${W0}×${H0} and stays so)`);
s = sim.view.screenshot({ height: 300 });
ok(s.height === 300 && s.width === Math.round(300 * W0 / H0), `height 300 only: ${s.width}×${s.height}`);
s = sim.view.screenshot({ width: 100, height: 4096, type: 'jpeg' });
ok(s.width === 100 && s.height === 4096 && s.type === 'image/jpeg' && s.dataUrl.startsWith('data:image/jpeg'), 'both given (100×4096, jpeg): that size and type');
s = sim.view.screenshot({ width: 16 });
ok(s.width === 16 && s.height >= 16, `the smallest width (16): ${s.width}×${s.height} (never under 16)`);
const badShots = [];
for (const o of [{ width: 15 }, { width: 4097 }, { width: 100.5 }, { height: 0 }, { width: -5 }, { width: '640' }, { type: 'gif' }]) { const x = await err(() => sim.view.screenshot(o)); if (!x || x.code !== 'BAD_ARG') badShots.push(JSON.stringify(o)); }
ok(!badShots.length, `width 15 / 4097 / 100.5, height 0, −5, '640', type gif: BAD_ARG · ${badShots.join(' ') || 'all'}`);
ok(sim.view.camera().fov === 38 && cv.width === W0, 'after all that the view and its camera are as they were');

// ======== record
ok(sim.record.last() === null, 'record.last() before any video: null');
sim.record.start();
ok((await err(() => sim.view.screenshot({ width: 300 }))).code === 'REFUSED' && !(await err(() => sim.view.screenshot())), 'while recording: a screenshot with a size is REFUSED, one without works');
await sleep(120);
const st = sim.record.stop();
ok(st && typeof st.then === 'function', 'stop() returns a Promise');
const v = await st;
ok(v.recording === false && /\.webm$/.test(v.name) && v.size > 0 && v.mime === 'video/webm' && v.seconds > 0, `it resolves once saved: ${v.name}, ${v.size} bytes, ${v.mime}, ${v.seconds} s`);
const last = sim.record.last();
ok(last && last.name === v.name && last.size === v.size && last.mime === v.mime, 'record.last() gives the same file');
const again = await sim.record.stop(), again2 = await sim.record.stop();
ok(again.recording === false && again.name === null && again2.recording === false && again2.name === null, 'stopping when nothing records: { recording: false } with no file (name null), twice');
sim.record.start(); await sleep(60);
const sync = sim.record.stop(), syncV = await sync;
ok(sync && typeof sync.then === 'function' && syncV.recording === false && syncV.seconds > 0, 'stop() is always a Promise (one function, one kind of result; was: stays synchronous without opts)');
await sleep(60);
ok(sim.record.last() && sim.record.last().size > 0 && sim.record.last().size !== last.size, 'record.last() is the newest file after a plain stop()');
ok((await err(() => sim.record.stop({ wait: 1 }))).code === 'BAD_ARG', 'stop({ wait: 1 }): BAD_ARG (stop takes no options any more)');

// ======== packAndGo
sim.app.new({ title: 'Dây chuyền / A:B' });
let e = await err(() => sim.library.packAndGo());
ok(e && e.code === 'REFUSED' && /empty/.test(e.message), 'Pack and Go of an empty line: REFUSED');
const conv = sim.line.add({ preset: 'conv', params: { feed: 1, end: 'remove' } });
sim.line.add({ preset: 'eye', on: conv.id });
const pk = await sim.library.packAndGo();
ok(pk.name === 'day-chuyen-a-b.pack.json' && pk.file.kind === 'pack' && pk.components === 0 && pk.parts === 0 && pk.file.line.items.length === 2, `file name from the title without accents or slashes (${pk.name}); kind pack; 0 components, 0 parts`);
sim.run.advance(3);
const mid = await sim.library.packAndGo();
ok(JSON.stringify(mid.file) === JSON.stringify(pk.file), 'packed mid-run: the design before the run (no products), the same file');
const evs = JSON.stringify(sim.run.events());
sim.run.reset();
sim.app.setMode('assembly');
ok((await err(() => sim.library.packAndGo())).code === 'WRONG_MODE', 'in Assembly: WRONG_MODE');
sim.app.setMode('line'); sim.app.new();
await sim.app.loadDocument(pk.file); sim.run.advance(3);
ok(JSON.stringify(sim.run.events()) === evs, 'opened again: the same run, event for event');
sim.run.reset();

// ======== describe() as the contract
const all = sim.describe();
const noEx = all.filter(f => !f.summary || !f.returns || !f.example).map(f => f.name);
ok(!noEx.length, `every function has a summary, returns and an example (${all.length}) · ${noEx.join(' ')}`);
const mixed = all.filter(f => /Promise/.test(f.returns) && !f.async).map(f => f.name);
ok(!mixed.length, `async is true for every function that can return a Promise (else an agent that goes by async does not await it) · now false for: ${mixed.join(', ')}`);
const codes = Object.keys(sim.errorCodes);
ok(['BAD_ARG', 'NOT_FOUND', 'WRONG_MODE', 'RUNNING', 'BUSY', 'REFUSED', 'UNSUPPORTED', 'INTERNAL'].every(c => codes.includes(c)) && /Retrying/.test(sim.errorCodes.REFUSED) && /Retry the same call/.test(sim.errorCodes.BUSY) && /do not retry/.test(sim.errorCodes.RUNNING), 'sim.errorCodes lists the 8 codes (RUNNING added) and says which to retry');
const badNames = all.flatMap(f => f.params.filter(p => !/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)?$/.test(p.name)).map(p => f.name + ':' + p.name));
ok(!badNames.length, `parameter names are camelCase identifiers (opts.x for options) · ${badNames.join(' ') || 'all'}`);
P.end();
