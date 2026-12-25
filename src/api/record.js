// sim.record: video of the 3D view (Record in the Motion Study bar): start, stop (the video is saved as
// <name>-<date>-<time>.mp4 or .webm), status.
import { recInfo, recording, startRec, stopRec } from '../ui/recorder.js';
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
  summary: 'Stop recording and save the video file (Stop). Returns what was recorded.',
  params: [], returns: '{ recording: false, seconds, type } (seconds and type of the recording that stopped, or { recording: false } when none was running)',
  example: 'sim.record.stop()',
}, () => { const s = status(); if (!s.recording) return { recording: false }; stopRec(); return { recording: false, seconds: s.seconds, type: s.type }; });
R('status', {
  summary: 'Whether a recording is running, and for how long.',
  params: [], returns: '{ recording, seconds?, type?, width?, height?, bitrate? }', example: 'sim.record.status()',
}, status);
