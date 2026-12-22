// Render on demand. The viewport draws only for a short while after something changed (input, a kernel
// reply, a change to the page, the camera moving, playback), so an idle app leaves the GPU alone.
let until = 0;
// How long the viewport keeps drawing after the last change, in ms. Covers follow-up work such as a
// preview that a timer starts.
export const KEEP = 500;
export function invalidate(ms = KEEP) {
  const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + ms;
  if (t > until) until = t;
}
// live.on: draw every frame, whatever changed (a video recording needs a steady stream of frames).
export const live = { on: false };
export const drawing = now => live.on || now < until;
