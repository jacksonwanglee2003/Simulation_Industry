// Record Video: films the 3D viewport while you work. Whatever the graphics area shows goes into the video,
// so zooming, panning, rotating the view, a standard view or Zoom to Fit while it records are in the film too.
// The browser does the encoding (canvas.captureStream + MediaRecorder): MP4 (H.264) where the browser can
// record it, WebM (VP9 or VP8) otherwise. Stop saves the file. Only the WebGL canvas is filmed: page elements
// drawn over it (the view toolbar, dimension labels in Part, toasts) are not in the video.
import { $ } from '../core/util.js';
import { invalidate, live } from '../core/redraw.js';
import { canvas } from '../viewport/scene.js';
import { resize } from '../viewport/render-loop.js';
import { downloadBlob, slug, toast } from './dialogs.js';

export const FPS = 30;
// Best first. MP4 opens everywhere (Windows Media Player, PowerPoint, phones); WebM is the fallback.
export const TYPES = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4',
  'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
export function pickType(MR) {
  if (!MR || typeof MR.isTypeSupported !== 'function') return '';
  for (const t of TYPES) { try { if (MR.isTypeSupported(t)) return t; } catch (_) { } }
  return '';
}
export const extOf = type => /mp4/i.test(type) ? 'mp4' : 'webm';
// About 0.12 bit per pixel per frame: sharp edges on CAD models without huge files. 2 to 16 Mbit/s.
export const bitrate = (w, h, fps = FPS) => Math.round(Math.min(16e6, Math.max(2e6, w * h * fps * 0.12)));
const two = n => String(n).padStart(2, '0');
export const clock = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + two(m) : String(m)) + ':' + two(s % 60); };
export const fileName = (base, type, d = new Date()) =>
  `${base}-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.${extOf(type)}`;

let rec = null, tick = 0;
export const recording = () => !!rec;
export const recInfo = () => rec && { type: rec.type, width: rec.w, height: rec.h, bitrate: rec.bps, seconds: (now() - rec.t0) / 1000 };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function show() {
  const b = $('#bRec'), badge = $('#recBadge');
  if (!b) return;
  b.classList.toggle('on', !!rec);
  const t = rec ? clock((now() - rec.t0) / 1000) : '';
  b.querySelector('.rl').textContent = rec ? 'Stop ' + t : 'Record';
  b.title = rec ? 'Stop — stop recording and save the video' : 'Record — a video of the 3D view; zoom, pan and rotate while it records and the video follows';
  if (badge) { badge.hidden = !rec; badge.querySelector('b').textContent = t; }
}

export function startRec() {
  if (rec) return true;
  const MR = window.MediaRecorder;
  if (!MR || typeof canvas.captureStream !== 'function') { toast('This browser cannot record video. Try a current Chrome, Edge or Firefox.'); return false; }
  // Draw every frame from now on, and give the frame an even size, before the stream starts.
  live.on = true; resize();
  let stream, mr;
  const type = pickType(MR), w = canvas.width, h = canvas.height, bps = bitrate(w, h);
  try {
    stream = canvas.captureStream(FPS);
    const opt = { videoBitsPerSecond: bps }; if (type) opt.mimeType = type;
    mr = new MR(stream, opt);
  } catch (e) {
    try { stream && stream.getTracks().forEach(t => t.stop()); } catch (_) { }
    live.on = false; resize();
    toast('This browser could not start the recording'); return false;
  }
  const r = rec = { mr, stream, type: mr.mimeType || type || 'video/webm', w, h, bps, chunks: [], t0: now(), err: null };
  mr.ondataavailable = e => { if (e.data && e.data.size) r.chunks.push(e.data); };
  mr.onerror = e => { r.err = e && (e.error || e); if (rec === r) stopRec(); };
  mr.onstop = () => finish(r);
  // Hand the data over every second, so a long recording does not sit in one buffer.
  mr.start(1000);
  clearInterval(tick); tick = setInterval(show, 250);
  show(); invalidate();
  toast('Recording the 3D view. Click Stop to save the video.');
  return true;
}

// The video saved last: { name, size, mime, seconds } (null before the first one).
let lastVid = null;
export const lastVideo = () => lastVid;
// Stop: resolves with the saved video's { name, size, mime, seconds }, or null when nothing was recorded.
export function stopRec() {
  const r = rec; if (!r) return Promise.resolve(null);
  const done = new Promise(res => { r.onDone = res; });
  rec = null; clearInterval(tick);
  try { if (r.mr.state !== 'inactive') r.mr.stop(); else finish(r); } catch (_) { finish(r); }
  // Back to normal drawing only after the recorder has its last frame.
  live.on = false; resize(); show();
  return done;
}

function finish(r) {
  if (r.done) return; r.done = true;
  try { r.stream.getTracks().forEach(t => t.stop()); } catch (_) { }
  const secs = (now() - r.t0) / 1000, end = v => { if (r.onDone) r.onDone(v); return v; };
  if (!r.chunks.length) { toast(r.err ? 'The recording stopped with an error and has no video' : 'The recording is empty'); return end(null); }
  const type = r.type.split(';')[0];
  const blob = new Blob(r.chunks, { type }), name = fileName(slug(), type);
  if (r.err) toast('The recording stopped with an error. Saving what was recorded.');
  lastVid = { name, size: blob.size, mime: type, seconds: Math.round(secs * 100) / 100 };
  const info = lastVid;
  return downloadBlob(name, blob).then(() => { r.secs = secs; return end(info); }, () => end(info));
}

export const toggleRec = () => rec ? (stopRec(), false) : startRec();

export function init() {
  const b = $('#bRec'); if (b) b.onclick = () => toggleRec();
  // The badge on the graphics area also stops it, in Part where the Motion Study bar is hidden.
  const g = $('#recBadge'); if (g) g.onclick = () => stopRec();
  // A tab closed or reloaded loses the recording; ask first.
  window.addEventListener('beforeunload', e => { if (rec) { e.preventDefault(); e.returnValue = ''; } });
  show();
}
