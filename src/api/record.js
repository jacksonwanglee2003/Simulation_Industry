// sim.record: video of the 3D view (Record in the Motion Study bar): start, stop (the video is saved as
// <name>-<date>-<time>.mp4 or .webm), status.
import { lastVideo, recInfo, recording, startRec, stopRec } from '../ui/recorder.js';
import { def, fail, listen, round, said } from './core.js';

const R = (name, meta, fn) => def('record', name, meta, fn);
const status = () => { const i = recInfo(); return i ? { recording: true, seconds: round(i.seconds, 100), type: i.type, width: i.width, height: i.height, bitrate: i.bitrate } : { recording: false }; };
R('start', {
  summary: 'Start recording the 3D view (Record). Everything the view shows goes in: runs, camera moves, view changes. MP4 (H.264) where the browser can, else WebM.',
  params: [], returns: '{ recording, seconds, type, width, height, bitrate }',
  example: "sim.record.start(); sim.run.play(); /* ... */ sim.record.stop();",
}, () => {
  if (recording()) return status();
  if (!listen(() => startRec())) fail('UNSUPPORTED', `sim.record.start: ${said() || 'this browser cannot record video'}`);
  return status();
});
R('stop', {
  summary: 'Stop recording and save the video file (Stop). Returns what was recorded at once; with opts.wait it returns a Promise that resolves once the file is saved, with its name, size (bytes) and mime type (sim.record.last() gives the same later).',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.wait', type: 'boolean', default: false, desc: 'Return a Promise that resolves when the video file is saved, with name, size and mime' }],
  returns: '{ recording: false, seconds, type, name?, size?, mime? } (seconds and type of the recording that stopped, or { recording: false } when none was running; with opts.wait a Promise of it, with name, size and mime of the saved file)',
  example: 'const v = await sim.record.stop({ wait: true }); v.name // → "line-2026-12-25-1030.webm"',
}, (o = {}) => {
  const s = status();
  if (!s.recording) return o.wait ? Promise.resolve({ recording: false }) : { recording: false };
  const p = stopRec(), out = { recording: false, seconds: s.seconds, type: s.type };
  return o.wait ? p.then(v => v ? { ...out, name: v.name, size: v.size, mime: v.mime } : out) : out;
});
R('last', {
  summary: 'The video file saved last (by sim.record.stop or the Stop button): its name, size in bytes, mime type and length in seconds, or null before the first one.',
  params: [], returns: '{ name, size, mime, seconds } | null', example: 'sim.record.last()',
}, () => lastVideo() ? { ...lastVideo() } : null);
R('status', {
  summary: 'Whether a recording is running, and for how long.',
  params: [], returns: '{ recording, seconds?, type?, width?, height?, bitrate? }', example: 'sim.record.status()',
}, status);
