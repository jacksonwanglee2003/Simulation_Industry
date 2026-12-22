// Record Video: the Motion Study bar has a Record button that films the 3D view (canvas.captureStream +
// MediaRecorder). jsdom has neither, so this test puts in stand-ins that behave like the browser's and checks
// the format picked (MP4 first, WebM next), the steady drawing while recording (the viewport otherwise draws
// only after a change, which would freeze the film), the even frame size, view changes still drawing, the
// button and badge with the time, and the saved file (through the downloads capability and through a link).
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// A MediaRecorder stand-in. supported: the types isTypeSupported says yes to.
function fakes(w, supported, log) {
  w.__log = log;
  class MR {
    static isTypeSupported(t) { return supported.includes(t); }
    constructor(stream, opt) { this.stream = stream; this.opt = opt; this.mimeType = opt.mimeType || 'video/webm'; this.state = 'inactive'; log.mr = this; }
    start(ms) { this.state = 'recording'; this.slice = ms; this.iv = setInterval(() => this.ondataavailable && this.ondataavailable({ data: new w.Blob([new Uint8Array(1000)], { type: this.mimeType }) }), 20); }
    stop() { clearInterval(this.iv); this.state = 'inactive'; setTimeout(() => { this.ondataavailable && this.ondataavailable({ data: new w.Blob([new Uint8Array(500)]) }); this.onstop && this.onstop(); }, 5); }
  }
  w.MediaRecorder = MR;
  w.HTMLCanvasElement.prototype.captureStream = function (fps) { log.fps = fps; log.size = [this.width, this.height]; const tr = { stopped: false, stop() { this.stopped = true; } }; log.track = tr; return { getTracks: () => [tr] }; };
}
const mk = pre => new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    if (pre) pre(w);
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize(a, b) { c.width = a; c.height = b; }, render() { w.__renders = (w.__renders || 0) + 1; }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
    // an odd-sized graphics area
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.id === 'stage' ? 1001 : 0; } });
    Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.id === 'stage' ? 655 : 0; } });
  }
});

// ---- 1. Chrome-like: MP4 recordable; the artifact viewer's downloads capability saves the file
let saved = [];
const log = {};
let dom = mk(w => {
  fakes(w, ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], log);
  w.claude = { use: k => k === 'downloads' ? Promise.resolve({ save: o => { saved.push(o); return Promise.resolve(); } }) : Promise.reject() };
});
let w = dom.window, d = w.document;
await sleep(300);
let A = w.__app, S = A.S;
const b = d.getElementById('bRec'), badge = d.getElementById('recBadge');
ok(b && b.closest('#mm') && /Record/.test(b.textContent), 'the Motion Study bar has a Record button');
ok(b.querySelector('svg[data-ic=rec]').innerHTML.length > 20 && b.querySelector('svg[data-ic=recStop]').innerHTML.length > 20, 'it has its record and stop icons');
ok(badge && badge.hidden, 'no REC badge before recording');

// idle: the viewport stops drawing
await sleep(800);
let r0 = A.renderStats.draws; await sleep(400);
ok(A.renderStats.draws - r0 <= 1, `idle viewport does not draw (${A.renderStats.draws - r0} draws in 400 ms)`);

b.click();
ok(A.rec.recording(), 'clicking Record starts the recording');
const info = A.rec.recInfo();
ok(info.type === 'video/mp4;codecs=avc1.42E01E', 'it records MP4 (H.264) when the browser can: ' + info.type);
ok(log.fps === 30 && log.mr.opt.mimeType === info.type, 'at 30 frames per second');
ok(log.size[0] === 1000 && log.size[1] === 654, `the frame has even sides (${log.size.join(' x ')} for a 1001 x 655 area)`);
ok(log.mr.opt.videoBitsPerSecond >= 2e6 && log.mr.opt.videoBitsPerSecond <= 16e6, 'with a bit rate between 2 and 16 Mbit/s: ' + log.mr.opt.videoBitsPerSecond);
ok(log.mr.slice === 1000, 'the recorder hands its data over every second');
ok(b.classList.contains('on') && !badge.hidden, 'the button turns red and the REC badge shows');
r0 = A.renderStats.draws; await sleep(400);
ok(A.renderStats.draws - r0 >= 5, `while recording the view draws every frame, even with nothing changing (${A.renderStats.draws - r0} draws in 400 ms)`);
// zoom and pan while recording: the camera moves and the frames follow (the canvas is what is filmed)
const p0 = A.camera.position.clone();
A.view('top');
A.controls.update && A.controls.update();
await sleep(100);
ok(A.camera.position.distanceTo(p0) > 1, 'a view change during the recording moves the filmed camera');
await sleep(1100);
ok(/Stop 0:01/.test(b.textContent) && /0:01/.test(badge.textContent), 'the button and badge show the time: ' + b.textContent.trim());
b.click();
ok(!A.rec.recording() && !b.classList.contains('on') && badge.hidden, 'clicking Stop ends the recording');
await sleep(400);
ok(saved.length === 1, 'Stop saves one file');
const f = saved[0] || {};
ok(/^sample-line.*-\d{8}-\d{6}\.mp4$/.test(f.filename) || /-\d{8}-\d{6}\.mp4$/.test(f.filename), 'named after the system with the date and time, .mp4: ' + f.filename);
ok(f.data instanceof w.Uint8Array || (f.data && f.data.constructor && f.data.constructor.name === 'Uint8Array'), 'the capability gets the video bytes');
ok(f.data && f.data.length > 1500, `with every piece of the recording (${f.data && f.data.length} bytes)`);
ok(log.track.stopped, 'the captured stream is released');
r0 = A.renderStats.draws; await sleep(900); r0 = A.renderStats.draws; await sleep(400);
ok(A.renderStats.draws - r0 <= 1, 'after recording the viewport goes back to drawing only on changes');
ok(d.querySelector('#stage canvas').height === 655, 'and to its full height');
// the badge stops it too (Part hides the Motion Study bar)
A.rec.startRec(); await sleep(60); badge.click(); await sleep(200);
ok(!A.rec.recording() && saved.length === 2, 'the REC badge also stops and saves');
dom.window.close();

// ---- 2. Firefox-like: no MP4; outside the artifact viewer the file downloads through a link
const log2 = {}; let clicked = null;
dom = mk(w => {
  fakes(w, ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'], log2);
  w.URL.createObjectURL = blob => { w.__blob = blob; return 'blob:test/1'; };
  w.HTMLAnchorElement.prototype.click = function () { clicked = { href: this.href, name: this.download }; };
});
w = dom.window; d = w.document; await sleep(300); A = w.__app;
A.loadDoc({ app: 'vsim3d', v: 2, title: 'Dây chuyền Đóng gói', items: [], mates: [] });
d.getElementById('bRec').click();
ok(A.rec.recInfo().type === 'video/webm;codecs=vp9', 'without MP4 it records WebM (VP9)');
await sleep(80);
d.getElementById('bRec').click(); await sleep(200);
ok(clicked && /^day-chuyen-dong-goi-\d{8}-\d{6}\.webm$/.test(clicked.name), 'the file downloads as .webm with a plain name: ' + (clicked && clicked.name));
ok(w.__blob && w.__blob.type === 'video/webm' && w.__blob.size > 500, 'a video/webm file');
dom.window.close();

// ---- 3. A browser that cannot record
dom = mk(); w = dom.window; d = w.document; await sleep(300); A = w.__app;
d.getElementById('bRec').click();
ok(!A.rec.recording() && /cannot record/.test(d.getElementById('toast').textContent), 'a browser without recording says so and keeps working');
r0 = A.renderStats.draws; await sleep(900); r0 = A.renderStats.draws; await sleep(400);
ok(A.renderStats.draws - r0 <= 1, 'and does not keep drawing');
dom.window.close();

ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
process.exit(process.exitCode || 0);
