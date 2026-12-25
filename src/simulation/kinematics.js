// Motion profiles. Pure functions, units: mm (or deg) and seconds.

// Trapezoidal move over distance D>=0 with max speed v and acceleration a.
export function prof(D, v, a) {
  D = Math.abs(+D || 0); v = Math.max(+v || 0, 1e-6); a = +a > 0 ? +a : 1e9;
  if (D < 1e-9) return { T: 0, p: () => 0 };
  let ta = v / a, da = 0.5 * a * ta * ta;
  if (2 * da >= D) {
    ta = Math.sqrt(D / a);
    const T = 2 * ta;
    return { T, p: t => t <= 0 ? 0 : t >= T ? D : t < ta ? 0.5 * a * t * t : D - 0.5 * a * (T - t) ** 2 };
  }
  const tc = (D - 2 * da) / v, T = 2 * ta + tc;
  return { T, p: t => t <= 0 ? 0 : t >= T ? D : t < ta ? 0.5 * a * t * t : t < ta + tc ? da + v * (t - ta) : D - 0.5 * a * (T - t) ** 2 };
}

// Back and forth between A and B. Returns position at time t.
export function recip(t, A, B, v, a, dA, dB, delay, mode) {
  if (mode === 'stop' || mode === 'trig') return A; // 'trig': at A until Line Logic moves it (see World.linPos)
  t -= delay || 0;
  if (t <= 0) return A;
  const d = B - A, s = Math.sign(d) || 1, m = prof(d, v, a);
  if (mode === 'once') return A + s * m.p(t);
  const cyc = 2 * m.T + Math.max(dA || 0, 0) + Math.max(dB || 0, 0);
  if (cyc <= 0) return A;
  const u = t % cyc;
  if (u < m.T) return A + s * m.p(u);
  if (u < m.T + dB) return B;
  if (u < 2 * m.T + dB) return B - s * m.p(u - m.T - dB);
  return A;
}

export function recipCycle(A, B, v, a, dA, dB) {
  const m = prof(B - A, v, a);
  return { move: m.T, cycle: 2 * m.T + Math.max(dA || 0, 0) + Math.max(dB || 0, 0) };
}

// Linear axis carriage position (mm, relative to axis centre).
export function linearPos(p, t) {
  const lim = Math.max(0, (p.L - p.Lc) / 2);
  const c = x => Math.max(-lim, Math.min(lim, +x || 0));
  return recip(t, c(p.A), c(p.B), p.v, p.acc, p.dA, p.dB, p.delay, p.mode);
}

// Rotary table angle in degrees.
export function rotaryAngle(p, t) {
  const dir = p.dir < 0 ? -1 : 1;
  if (p.mode === 'stop' || p.mode === 'trig') return +p.A || 0; // 'trig': at A until Line Logic indexes it (see World.rotAngle)
  const tt = t - (p.delay || 0);
  if (p.mode === 'osc') return recip(t, +p.A || 0, +p.B || 0, p.w, p.acc, p.dwell, p.dwell, p.delay, 'recip');
  if (tt <= 0) return +p.A || 0;
  if (p.mode === 'cont') return (+p.A || 0) + dir * (+p.w || 0) * tt;
  // index
  const m = prof(p.step, p.w, p.acc), cyc = m.T + Math.max(+p.dwell || 0, 0);
  if (cyc <= 0) return +p.A || 0;
  const n = Math.floor(tt / cyc), u = tt - n * cyc;
  return (+p.A || 0) + dir * (n * Math.abs(+p.step || 0) + m.p(u));
}

export function indexCycle(p) {
  const m = prof(p.step, p.w, p.acc);
  return { move: m.T, cycle: m.T + Math.max(+p.dwell || 0, 0) };
}
