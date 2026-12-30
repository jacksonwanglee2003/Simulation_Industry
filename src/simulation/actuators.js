// The Air Cylinder, Parallel Gripper and Vacuum Cup as a program moves them (round 10, spec §6): their valve's coils
// (mech-io.js writes them), the rod and jaw motions (time based, so the pose is exact at any step), picking a product
// and placing it. Without a program nothing here runs: they stay as their parameters show them (rod Extended or
// Retracted, jaws Open or Closed), as before.
//
// - Valve: single solenoid (5/2 monostable, 'mono'): the valve follows coil 14 (EXT / CLOSE), a spring returns it.
//   Double solenoid (5/2 bistable, 'bi'): it moves to the side whose coil alone is on (14: extend / close, 12: retract /
//   open) and stays there with both coils off or both on.
// - Air cylinder: the rod moves at its Rod speed v between 0 and the stroke S. w.cyl: id → { from, to, t0, coil14,
//   coil12, valveExt }.
// - Gripper: the gap between the fingers moves by the jaw stroke in the Jaw time tj, between the open gap gO and the
//   closed gap gC (builders/mech.js gripDims). Closing, it looks for the product between its fingers (gripTest): the
//   jaws stop on it and pick it; with none they close fully. Opening releases what it holds. w.grip: id → { id, from,
//   to, t0, coil14, coil12, cl (valve on the close side), held, stop, cand }.
// - Vacuum cup: while VAC is on and it holds nothing, a product whose top face its lip touches (cupTouch) for 0.1 s is
//   picked; VAC off releases it. w.vac: id → { id, on, t0, seal, held, lz, tol }.
// - Pick: the product is reparented into the tool (it keeps its world pose) and moves with it, through every level of
//   the attach tree (a gripper on a cylinder rod on an axis carriage); belts, tables and pushers leave it alone (it is
//   no longer their child; pr.held = the tool). Place: onto the conveyor or table under it (w.findCarrier), else on the
//   ground where it is (no gravity). Events 'pick' { id: tool, product } and 'place' { id, product, to }.
import * as THREE from 'three';
import { cupDims, gripDims } from '../equipment/builders/mech.js';

const COS25 = Math.cos(25 * Math.PI / 180);
const num = (v, d) => Number.isFinite(+v) ? +v : d;
const stroke = p => Math.max(1, num(p.S, 200));
const rodV = p => Math.max(1, num(p.v, 300));
const jawT = p => Math.max(0.01, num(p.tj, 0.2));
// scratch objects (nothing is allocated per step)
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

export function actReset(w) { w.cyl = new Map(); w.grip = new Map(); w.vac = new Map(); }
// Something a program moved: the World steps its commands (picks, seals).
export const actLive = w => w.cyl.size > 0 || w.grip.size > 0 || w.vac.size > 0;

// The coils of a valve after a write of coil sig (EXT / CLOSE: 14; RET / OPEN: 12; v null: both released) and the
// side it moves to: 1 (14), 0 (12), or null (it stays).
function valve(p, m, sig, v) {
  const bi = p.valve === 'bi', c14 = sig === 'EXT' || sig === 'CLOSE';
  if (v === null) { m.coil14 = 0; m.coil12 = 0; return bi ? null : 0; }
  if (c14) m.coil14 = v ? 1 : 0; else if (bi) m.coil12 = v ? 1 : 0; else return null; // no coil 12 on a single solenoid
  if (!bi) return m.coil14;
  return m.coil14 && !m.coil12 ? 1 : m.coil12 && !m.coil14 ? 0 : null;
}
// A motion from `from` to `to` at speed v (units / s) started at t0, at time t.
const travel = (m, v, t) => { const d = m.to - m.from; return m.from + Math.sign(d) * Math.min(Math.abs(d), v * Math.max(0, t - m.t0)); };

// ---- air cylinder
// Rod travel (mm, 0 … S) now: as built (Extended: S) until a program switched its valve.
export function cylPos(w, it, t = w.t) {
  const m = w.cyl.get(it.id);
  return m ? travel(m, rodV(it.p), t) : +it.p.ext === 1 ? stroke(it.p) : 0;
}
function cylCmd(w, it, sig, v) {
  if (sig !== 'EXT' && sig !== 'RET') return;
  let m = w.cyl.get(it.id);
  if (!m) { const x = cylPos(w, it); m = { from: x, to: x, t0: w.t, coil14: 0, coil12: 0, valveExt: +it.p.ext === 1 ? 1 : 0 }; w.cyl.set(it.id, m); }
  const s = valve(it.p, m, sig, v);
  if (s === null || s === m.valveExt) return;
  const x = cylPos(w, it); m.from = x; m.to = s ? stroke(it.p) : 0; m.t0 = w.t; m.valveExt = s;
}

// ---- gripper
// Its gaps: from the model (the builder keeps them on the left jaw) or computed.
function gd(w, it) { const r = w.rt.get(it.id), j = r && r.mov.jawL; return j && j.userData.gd ? j.userData.gd : gripDims(it.p); }
// The gap between the fingers now (mm).
export function gripGap(w, it, t = w.t) {
  const m = w.grip.get(it.id), g = gd(w, it);
  return m ? travel(m, g.s.s / jawT(it.p), t) : +it.p.open === 0 ? g.gC : g.gO;
}
// Can the gripper (gaps g, gap now x) take product pr? In the gripper's frame: its centre between the fingers
// (|x| ≤ gO/2, |y| within the finger depth), its width across the jaws between the closed gap and the gap now (at most
// gO), its height range overlapping the finger zone [−h − Lf, −h] by min(5, Lf/2). gI: the gripper's inverse world
// matrix, q: the product's model (World.rt). Returns its width, or −1.
function gripTest(gI, g, q, x) {
  q.g.updateWorldMatrix(true, false);
  _m.multiplyMatrices(gI, q.g.matrixWorld);
  const e = _m.elements, P = q.it.p, L = +P.L, W = P.shape === 'cyl' ? +P.L : +P.W, H = +P.H;
  const cx = e[12] + e[8] * H / 2, cy = e[13] + e[9] * H / 2, cz = e[14] + e[10] * H / 2;
  let hx, hz;
  if (P.shape === 'cyl') { const r = L / 2; hx = r * Math.sqrt(Math.max(0, 1 - e[8] * e[8])) + H / 2 * Math.abs(e[8]); hz = r * Math.sqrt(Math.max(0, 1 - e[10] * e[10])) + H / 2 * Math.abs(e[10]); }
  else { hx = Math.abs(e[0]) * L / 2 + Math.abs(e[4]) * W / 2 + Math.abs(e[8]) * H / 2; hz = Math.abs(e[2]) * L / 2 + Math.abs(e[6]) * W / 2 + Math.abs(e[10]) * H / 2; }
  const s = g.s, wd = 2 * hx, z0 = -s.h - g.Lf, z1 = -s.h;
  if (Math.abs(cx) > g.gO / 2 + 1e-6 || Math.abs(cy) > 0.31 * s.d + 2 + 1e-6) return -1;
  if (wd < g.gC - 1e-6 || wd > Math.min(g.gO, x) + 1e-6) return -1;
  if (Math.min(cz + hz, z1) - Math.max(cz - hz, z0) < Math.min(5, g.Lf / 2) - 1e-9) return -1;
  return wd;
}
// A product that may be picked: not suppressed, fixed, held or on a pusher's paddle.
const pickable = pr => pr.type === 'product' && !pr.sup && !pr.fixed && !pr.held && !(pr.parent && pr.parent.mount === 'rod');
// The product between the fingers nearest the gripper's axis: { pr, w } or null.
function gripFind(w, it, g, x) {
  const r = w.rt.get(it.id); if (!r) return null;
  r.g.updateWorldMatrix(true, false); _inv.copy(r.g.matrixWorld).invert();
  let best = null, bd = Infinity;
  for (const pr of w.doc.items) {
    if (!pickable(pr)) continue;
    const q = w.rt.get(pr.id); if (!q) continue;
    const wd = gripTest(_inv, g, q, x); if (wd < 0) continue;
    const e = _m.elements, d = Math.abs(e[12]) + Math.abs(e[13]);
    if (d < bd) { bd = d; best = { pr, w: wd }; }
  }
  return best;
}
function gripCmd(w, it, sig, v) {
  if (sig !== 'CLOSE' && sig !== 'OPEN') return;
  let m = w.grip.get(it.id);
  if (!m) { const x = gripGap(w, it); m = { id: it.id, from: x, to: x, t0: w.t, coil14: 0, coil12: 0, cl: +it.p.open === 0 ? 1 : 0, held: null, stop: null, cand: null }; w.grip.set(it.id, m); }
  const s = valve(it.p, m, sig, v);
  if (s === null || s === m.cl) return;
  const g = gd(w, it), x = gripGap(w, it);
  m.cl = s; m.from = x; m.t0 = w.t; m.stop = null; m.cand = null;
  if (s) { const c = gripFind(w, it, g, x); if (c) { m.stop = c.w; m.cand = c.pr.id; m.to = c.w; } else m.to = g.gC; }
  else { if (m.held) release(w, it, m); m.to = g.gO; }
}

// ---- vacuum cup
// The product whose top face the cup's lip is on: the lip centre within tol of the top face and inside it, the cup's
// axis within 25° of the product's +Z; null when none.
function cupTouch(w, it, m) {
  const r = w.rt.get(it.id); if (!r) return null;
  r.g.updateWorldMatrix(true, false);
  _a.set(0, 0, m.lz).applyMatrix4(r.g.matrixWorld); _b.setFromMatrixColumn(r.g.matrixWorld, 2).normalize();
  for (const pr of w.doc.items) {
    if (!pickable(pr)) continue;
    const q = w.rt.get(pr.id); if (!q) continue;
    q.g.updateWorldMatrix(true, false);
    const P = pr.p, L = +P.L, W = P.shape === 'cyl' ? L : +P.W, H = +P.H;
    _w.setFromMatrixPosition(q.g.matrixWorld);
    if (_w.distanceTo(_a) > Math.hypot(L, W, H) + 10) continue; // bounding sphere
    _v.setFromMatrixColumn(q.g.matrixWorld, 2).normalize(); if (_v.dot(_b) < COS25) continue;
    _inv.copy(q.g.matrixWorld).invert(); _v.copy(_a).applyMatrix4(_inv);
    if (Math.abs(_v.z - H) > m.tol) continue;
    if (P.shape === 'cyl' ? Math.hypot(_v.x, _v.y) > L / 2 : Math.abs(_v.x) > L / 2 || Math.abs(_v.y) > W / 2) continue;
    return pr;
  }
  return null;
}
function vacCmd(w, it, sig, v) {
  if (sig !== 'VAC') return;
  let m = w.vac.get(it.id);
  if (!m) {
    // the lip: z0 − hc below the cup's top face; a bellows cup seals over 0.3 of its height more
    const c = cupDims(it.p);
    m = { id: it.id, on: 0, t0: 0, seal: null, held: null, lz: -(c.m * 1.2 + c.hl + c.hc), tol: 3 + (c.bel ? 0.3 * c.hc : 0) };
    w.vac.set(it.id, m);
  }
  const on = v ? 1 : 0; if (on === m.on) return;
  m.on = on; m.seal = null;
  if (!on && m.held) release(w, it, m);
}

// ---- pick and place
const halfY = pr => { const p = pr.p; if (p.shape === 'cyl') return p.L / 2; const a = pr.rot[2] * Math.PI / 180; return Math.abs(Math.sin(a)) * p.L / 2 + Math.abs(Math.cos(a)) * p.W / 2; };
function pick(w, tool, pr) {
  w.reparent(pr, tool.id, 'body'); pr.held = tool.id;
  w.emit({ t: w.t, kind: 'pick', id: tool.id, product: pr.id });
}
// The tool lets go of what it holds (m.held): onto the conveyor or table under it, else on the ground where it is.
function release(w, tool, m) {
  const pr = w.item(m.held); m.held = null;
  if (!pr || !pr.parent || pr.parent.id !== tool.id) { if (pr) delete pr.held; return; }
  const q = w.rt.get(pr.id); q.g.updateWorldMatrix(true, false); q.g.getWorldPosition(_v);
  const tgt = w.findCarrier(_v, null);
  if (tgt) {
    w.reparent(pr, tgt.id); pr.pos[2] = 0;
    if (tgt.type === 'conveyor') { const lim = Math.max(0, tgt.p.W / 2 - halfY(pr)); pr.pos[1] = Math.max(-lim, Math.min(lim, pr.pos[1])); }
    if (tgt.type === 'rotary') pr.arr = w.rotAngle(tgt);
    w.place(pr);
  } else w.reparent(pr, null);
  delete pr.held;
  w.emit({ t: w.t, kind: 'place', id: tool.id, product: pr.id, to: tgt ? tgt.id : null });
}

// ---- the World's hooks
// A program writes a valve coil (mech-io.js writeSig): v 0 | 1, null to release.
export function actCmd(w, it, sig, v) {
  if (it.type === 'aircyl') cylCmd(w, it, sig, v);
  else if (it.type === 'gripper') gripCmd(w, it, sig, v);
  else if (it.type === 'cup') vacCmd(w, it, sig, v);
}
// A signal of an air cylinder, gripper or cup (mech-io.js readSig): a number, BOOL 0 / 1; unknown: NaN.
export function actRead(w, it, sig) {
  if (it.type === 'aircyl') {
    const m = w.cyl.get(it.id), x = cylPos(w, it), S = stroke(it.p);
    if (sig === 'EXT') return m ? m.coil14 : 0;
    if (sig === 'RET') return m ? m.coil12 : 0;
    if (sig === 'AT_EXT') return x >= S - 1 - 1e-9 ? 1 : 0;
    if (sig === 'AT_RET') return x <= 1 + 1e-9 ? 1 : 0;
    if (sig === 'POS') return x;
    if (sig === 'BUSY') return m && Math.abs(x - m.to) > 1e-9 ? 1 : 0;
  } else if (it.type === 'gripper') {
    const m = w.grip.get(it.id);
    if (sig === 'CLOSE') return m ? m.coil14 : 0;
    if (sig === 'OPEN') return m ? m.coil12 : 0;
    if (sig === 'HOLD') return m && m.held ? 1 : 0;
    if (!m) { if (sig === 'CLOSED') return +it.p.open === 0 ? 1 : 0; if (sig === 'OPENED') return +it.p.open === 0 ? 0 : 1; return NaN; }
    const x = gripGap(w, it), still = Math.abs(x - m.to) <= 1e-9;
    if (sig === 'CLOSED') return m.cl && still ? 1 : 0;
    if (sig === 'OPENED') return !m.cl && still && x >= gd(w, it).gO - 1e-9 ? 1 : 0;
  } else if (it.type === 'cup') {
    const m = w.vac.get(it.id);
    if (sig === 'VAC') return m ? m.on : 0;
    if (sig === 'HOLD') return m && m.held ? 1 : 0;
  }
  return NaN;
}
// Each step (World.stepCommands): a gripper whose jaws reached the product it closes on picks it (it closes fully if
// the product is no longer there); a cup sealed on a product for 0.1 s picks it.
export function actStep(w) {
  if (w.grip.size) for (const m of w.grip.values()) {
    if (!m.cl || m.held || !m.cand) continue;
    const it = w.item(m.id); if (!it) continue;
    if (gripGap(w, it) > m.to + 1e-9) continue; // not yet on it
    const g = gd(w, it), pr = w.item(m.cand), r = w.rt.get(it.id), q = pr && w.rt.get(pr.id);
    let fit = false;
    if (q && pickable(pr)) { r.g.updateWorldMatrix(true, false); _inv.copy(r.g.matrixWorld).invert(); fit = gripTest(_inv, g, q, m.to + 0.5) >= 0; }
    m.cand = null;
    if (fit) { pick(w, it, pr); m.held = pr.id; }
    else { m.from = m.to; m.to = g.gC; m.t0 = w.t; m.stop = null; } // gone: the jaws close fully
  }
  if (w.vac.size) for (const m of w.vac.values()) {
    if (!m.on || m.held) continue;
    const it = w.item(m.id); if (!it || it.sup) continue;
    const pr = cupTouch(w, it, m);
    if (!pr) { m.seal = null; continue; }
    if (m.seal !== pr.id) { m.seal = pr.id; m.t0 = w.t; }
    if (w.t - m.t0 >= 0.1 - 1e-9) { pick(w, it, pr); m.held = pr.id; m.seal = null; }
  }
}
// The pose (World.pose): the rod group of an air cylinder at its travel, the gripper's jaws at half the gap beyond the
// closed one each side. The models keep these handles (builders/mech.js mov.rod, mov.jawL / jawR); nothing is allocated.
export function actPose(w, r, it) {
  if (it.type === 'aircyl') { if (r.mov.rod) r.mov.rod.position.x = cylPos(w, it); return; }
  const jl = r.mov.jawL, jr = r.mov.jawR; if (!jl || !jr || !jl.userData.gd) return;
  const d = (gripGap(w, it) - jl.userData.gd.gC) / 2;
  jl.position.x = -d; jr.position.x = d;
}
