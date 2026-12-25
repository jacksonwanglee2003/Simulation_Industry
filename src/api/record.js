// sim.record: video of the 3D view (Record in the Motion Study bar): start, stop (a Promise: the video is saved as
// <name>-<date>-<time>.mp4 or .webm), last, status.
import { lastVideo, recInfo, recording, startRec, stopRec } from '../ui/recorder.js';
import { def, fail, listen, round, said } from './core.js';

const R = (name, meta, fn) => def('record', name, meta, fn);
const status = () => { const i = recInfo(); return i ? { recording: true, seconds: round(i.seconds, 100), type: i.type, width: i.width, height: i.height, bitrate: i.bitrate } : { recording: false, seconds: null, type: null, width: null, height: null, bitrate: null }; };
R('start', {
  summary: 'Start recording the 3D view (Record). Everything the view shows goes in: runs, camera moves, view changes. MP4 (H.264) where the browser can, else WebM.',
  params: [], returns: '{ recording, seconds, type, width, height, bitrate }',
  example: "sim.record.start(); sim.run.play(); /* ... */ const video = await sim.record.stop(); // resolves once the file is saved",
}, () => {
  if (recording()) return status();
  if (!listen(() => startRec())) fail('UNSUPPORTED', `sim.record.start: ${said() || 'this browser cannot record video'}`);
  return status();
});
R('stop', {
  summary: 'Stop recording and save the video file (Stop). Resolves once the file is saved: what was recorded (seconds, type) and the file (name, size in bytes, mime type; sim.record.last() gives the same later). When no recording was running, or it had no video, the fields it does not have are null.',
  params: [],
  returns: 'Promise<{ recording: false, seconds, type, name, size, mime }>',
  example: 'const v = await sim.record.stop(); v.name // → "line-2026-12-25-1030.webm"',
}, async () => {
  const s = status(), none = { recording: false, seconds: null, type: null, name: null, size: null, mime: null };
  if (!s.recording) return none;
  const v = await stopRec();
  return { ...none, seconds: s.seconds, type: s.type, ...(v ? { name: v.name, size: v.size, mime: v.mime } : {}) };
});
R('last', {
  summary: 'The video file saved last (by sim.record.stop or the Stop button): its name, size in bytes, mime type and length in seconds, or null before the first one.',
  params: [], returns: '{ name, size, mime, seconds } | null', example: 'sim.record.last()',
}, () => lastVideo() ? { ...lastVideo() } : null);
R('status', {
  summary: 'Whether a recording is running, and for how long.',
  params: [], returns: '{ recording, seconds, type, width, height, bitrate } (null when not recording)', example: 'sim.record.status()',
}, status);
