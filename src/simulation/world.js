// The simulated world: builds each item with its builder, keeps the scene graph in sync with the
// document and steps conveyors, axes, tables and products through time. No DOM, so it runs in Node tests.
import * as THREE from 'three';
import { BUILD } from '../equipment/builders/index.js';
import { setRollers } from '../equipment/builders/conveyor.js';
import { D2R, TYPES, V3, newItem } from '../equipment/catalog.js';
import { BEAM, LED_OFF, LED_ON } from '../equipment/builders/sensor.js';
import { SENSOR_KINDS, sDir, sKind } from '../equipment/kinds.js';
import { DRIVEN, chainOf, effP, isDrivePart } from './drive.js';
import { CONE, colorMatch, lensAxis, matFactor, resolution, roundTo, sensorHost, sensorSegs } from './sensors.js';
import { FOVC } from '../equipment/builders/vision.js';
import { linearPos, prof, rotaryAngle } from './kinematics.js';
import { logicReset, logicStep } from './logic.js';
import { seqLive, seqReset, seqStep } from './seq.js';
import { actCmd, actLive, actPose, actRead, actReset, actStep, cylPos } from './actuators.js';
import { Mechanism } from './mechanism.js';
import { inspect, scanFrame, scanSampling } from './vision.js';

// A sensor's LED (mov.led): the model's two shared materials (builders/sensor.js) swapped with its output (amber ON,
// dark OFF), never one per frame.
export const SENSOR_LED = { on: LED_ON, off: LED_OFF };
const LEVER = 12 * Math.PI / 180;

// Half extents of a product in its parent frame (x, y), given its yaw.
function halfXY(it) {
  const p = it.p;
  if (p.shape === 'cyl') return [p.L / 2, p.L / 2];
  const a = it.rot[2] * D2R, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return [c * p.L / 2 + s * p.W / 2, s * p.L / 2 + c * p.W / 2];
}

const r1 = x => Math.round(x * 10) / 10;

// Distance from point p to the segment a-b.
function segPointDist(a, b, p) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, L2 = abx * abx + aby * aby + abz * abz;
  const u = L2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / L2)) : 0;
  return Math.hypot(a.x + u * abx - p.x, a.y + u * aby - p.y, a.z + u * abz - p.z);
}
// Does the segment a-b (in the product's own frame: origin at the middle of its bottom) cross the product's body?
export function segHitsProduct(a, b, p) {
  let t0 = 0, t1 = 1;
  const d = [b.x - a.x, b.y - a.y, b.z - a.z], o = [a.x, a.y, a.z];
  const slab = (k, lo, hi) => {
    if (Math.abs(d[k]) < 1e-12) return o[k] >= lo && o[k] <= hi;
    let u0 = (lo - o[k]) / d[k], u1 = (hi - o[k]) / d[k]; if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); return t0 <= t1;
  };
  if (!slab(2, 0, +p.H)) return false;
  if (p.shape === 'cyl') { // the part of the segment inside the height, against the circle
    const r = +p.L / 2, ax = o[0] + d[0] * t0, ay = o[1] + d[1] * t0, bx = o[0] + d[0] * t1, by = o[1] + d[1] * t1;
    const ex = bx - ax, ey = by - ay, L2 = ex * ex + ey * ey, u = L2 > 0 ? Math.max(0, Math.min(1, -(ax * ex + ay * ey) / L2)) : 0;
    return Math.hypot(ax + u * ex, ay + u * ey) <= r;
  }
  return slab(0, -p.L / 2, +p.L / 2) && slab(1, -p.W / 2, +p.W / 2);
}

// Where the segment a-b (product frame, as segHitsProduct) first enters the product's body: the segment parameter
// u in [0, 1] of the first point inside it (0 when a is inside), or −1 when it misses. Distance sensors use it.
export function segEnter(a, b, p) {
  let t0 = 0, t1 = 1;
  const d = [b.x - a.x, b.y - a.y, b.z - a.z], o = [a.x, a.y, a.z];
  const slab = (k, lo, hi) => {
    if (Math.abs(d[k]) < 1e-12) return o[k] >= lo && o[k] <= hi;
    let u0 = (lo - o[k]) / d[k], u1 = (hi - o[k]) / d[k]; if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); return t0 <= t1;
  };
  if (!slab(2, 0, +p.H)) return -1;
  if (p.shape === 'cyl') { // the first t in [t0, t1] whose point is within the radius of the axis
    const r = +p.L / 2, ox = o[0] + d[0] * t0, oy = o[1] + d[1] * t0;
    if (Math.hypot(ox, oy) <= r) return t0;
    const qa = d[0] * d[0] + d[1] * d[1], qb = 2 * (ox * d[0] + oy * d[1]), qc = ox * ox + oy * oy - r * r, disc = qb * qb - 4 * qa * qc;
    if (qa < 1e-18 || disc < 0) return -1;
    const u = t0 + (-qb - Math.sqrt(disc)) / (2 * qa);
    return u >= t0 - 1e-12 && u <= t1 + 1e-12 ? Math.max(t0, Math.min(t1, u)) : -1;
  }
  return slab(0, -p.L / 2, +p.L / 2) && slab(1, -p.W / 2, +p.W / 2) ? t0 : -1;
}

// A coordinate triad of length L (mm), drawn over the parts, never picked or used for mates.
// Used for each component's own frame and for the global frame at the ground origin.
const CSYS_MAT = [0xe5484d, 0x30a46c, 0x3e7bfa, 0xf2f2f2].map(c => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.95, toneMapped: false }));
export function makeCsys(L) {
  const g = new THREE.Group(); g.name = 'csys'; g.userData.csys = 1;
  const r = Math.max(2, L * 0.018), hl = L * 0.2;
  const add = (geo, mat, rot, pos) => { const m = new THREE.Mesh(geo, mat); if (rot) m.rotation.set(...rot); m.position.set(...pos); g.add(m); return m; };
  // cylinders and cones point along +Y; turn them onto X, Y and Z
  const turns = [[0, 0, -Math.PI / 2], null, [Math.PI / 2, 0, 0]];
  for (let k = 0; k < 3; k++) {
    const at = d => { const v = [0, 0, 0]; v[k] = d; return v; };
    add(new THREE.CylinderGeometry(r, r, L - hl, 10), CSYS_MAT[k], turns[k], at((L - hl) / 2));
    add(new THREE.ConeGeometry(r * 3, hl, 14), CSYS_MAT[k], turns[k], at(L - hl / 2));
  }
  add(new THREE.SphereGeometry(r * 2.4, 14, 10), CSYS_MAT[3], null, [0, 0, 0]);
  g.traverse(o => { o.userData.nopick = 1; o.userData.deco = 1; o.renderOrder = 999; o.castShadow = false; o.receiveShadow = false; if (o.isMesh) o.raycast = () => {}; });
  return g;
}

export class World {
  constructor(scene) {
    this.root = new THREE.Group(); this.root.name = 'world';
    if (scene) scene.add(this.root);
    this.rt = new Map(); this.doc = { items: [] }; this.showFov = true;
    this.forces = new Map(); // program forcing (round 10, seq.js): signal key -> value; runtime only, kept across Reset
    this.resetSim();
  }
  resetSim() {
    if (this.mech) this.mech.reset(); this.mech = null; this.t = 0; this.belt = new Map(); this.beltD = new Map(); this.feedNext = new Map(); this.spawnN = 0; this.events = [];
    // line logic, sensors and inspection (all runtime: Reset clears them, the document keeps the rules)
    this.sens = new Map();    // sensor id -> { on (output), n, product, tOn, rises: [t], det (detects now), want, tw, value, cur, beams?, pulses?, position? }
    this.cams = new Map();    // camera id -> { n, full, partial, missed, ok, ng, t, result }
    this.camPer = new Map();  // camera id -> periodic shots so far (Trigger Every period; extra shots not counted)
    this.scans = new Map();   // line-scan camera id -> { on: product id -> scan in progress, prev: product id -> [y0, y1], arms }
    this.eyePrev = null; this.jumped = null; // poses at the previous sensor check (swept beam test): { prods: id -> inverse matrix, beams: id -> [a, b] (main segment) }
    this.push = new Map();    // pusher id -> { t0, att: [product ids], released }
    this.pushN = new Map();   // pusher id -> times fired
    this.cmdRun = new Map();  // conveyor id -> 1 / 0 set by a rule (overrides its State)
    this.axCmd = new Map();   // Triggered linear axis id -> { from, to, t0 }
    this.rotCmd = new Map();  // Triggered rotary table id -> { a0, t0 (null: at rest), n (indexes waiting), k (indexes completed) }
    this.fedN = new Map();    // conveyor id -> products fed (for every N-th NG)
    this.fedNG = 0; this.count = {}; this.names = new Map(); this.qual = new Map();
    this.extSig = [];       // signals from outside a step (a camera fired by sim.run.trigger), for the next step's rules
    this.dc = new Map();    // equipment id -> { ch, ep }: its drive chain and effective params (Drive 'motor'), for the run
    // what a program writes (round 10, mech-io.js): conveyor speeds (id -> mm/s, over its own speed), setpoints
    // (id -> { TARGET, STATION_SP, SPEED }), the time of each camera's last TRIG; the air cylinders, grippers and
    // vacuum cups it moves (actuators.js)
    this.cmdV = new Map(); this.sp = new Map(); this.camTrig = new Map();
    actReset(this);
    logicReset(this);
    seqReset(this);
  }
  // Quality (OK / NG) of a product, also after it left the line.
  qOf(id) { const it = this.item(id); return it ? (it.p.q === 'NG' ? 'NG' : 'OK') : this.qual.get(id) || null; }
  // Record an event of the run (world.events), count it, and remember the names of what it names, so the log can
  // show them after a product is gone.
  emit(e) {
    this.events.push(e); this.count[e.kind] = (this.count[e.kind] || 0) + 1;
    for (const k of ['id', 'from', 'to', 'product']) { const it = e[k] && this.item(e[k]); if (it) { this.names.set(it.id, it.name); if (it.type === 'product') this.qual.set(it.id, it.p.q === 'NG' ? 'NG' : 'OK'); } }
    if (e.products) for (const x of e.products) this.names.set(x.id, x.name);
  }
  item(id) { return this.doc.items.find(i => i.id === id); }
  // The parameters a conveyor, axis or table moves by (round 9): it.p itself with Drive 'set' (no lookup: as before);
  // with Drive 'motor' the copy whose speed comes from its drive chain (simulation/drive.js effP).
  ep(it) { const p = it.p; return p && p.drive === 'motor' ? this.drv(it).ep : p; }
  // The drive chain of equipment with Drive 'motor' and its effective params: { ch, ep }. In a run kept until the run
  // ends (edits are refused in a run, so a chain cannot change: cleared at rebuild and Reset), so a run allocates
  // nothing for drives after its first step; before a run (t 0, editing) computed afresh, so a Moves with or a
  // parameter change that does not rebuild is seen at once.
  drv(it) {
    let d = this.t > 0 && this.dc.get(it.id);
    if (!d) { const ch = chainOf(this.doc.items, it); d = { ch, ep: effP(this.doc.items, it, ch) }; if (this.t > 0) this.dc.set(it.id, d); }
    return d;
  }

  disposeAll() {
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } });
    this.root.clear(); this.rt.clear();
  }
  build(it) {
    // a type with no model yet (a new type before its builder is registered) is an empty group
    const r = BUILD[it.type] ? BUILD[it.type](it) : { g: new THREE.Group(), mounts: {}, mov: {} };
    r.g.userData.root = it.id;
    r.g.traverse(o => { o.userData.id = it.id; });
    r.g.rotation.order = 'ZYX';
    // pickable meshes of this component and the group each one moves with
    const under = (o, grp) => { for (let x = o; x; x = x.parent) if (x === grp) return true; return false; };
    // static parts: every face is the top mount's (a drop on any face keeps the mount, as on a base)
    const statTop = it.type === 'base' || it.type === 'post' || it.type === 'arm' || (TYPES[it.type].cat === 'Mechanical' && TYPES[it.type].mount === 'top');
    r.own = [];
    r.g.traverse(o => {
      if (!o.isMesh || o.userData.nopick) return;
      o.userData.grp = o.userData.cgrp ? o.userData.cgrp : r.mov.car && under(o, r.mov.car) ? 'car' : r.mov.rot && under(o, r.mov.rot) ? 'plate' : o.userData.belt ? 'belt' : statTop ? 'top' : 'body';
      if (!o.userData.deco) r.own.push(o);
    });
    r.it = it;
    this.rt.set(it.id, r);
    r.size = new THREE.Box3().setFromObject(r.g).getSize(new V3()).length();
    if (it.csys) this.setCsys(it.id, true);
    return r;
  }
  parentGroup(it) {
    if (!it.parent) return this.root;
    const pr = this.rt.get(it.parent.id);
    if (!pr) return this.root;
    if (it.parent.mount === 'body') return pr.g;
    return pr.mounts[it.parent.mount] || (String(it.parent.mount).startsWith('p:') ? pr.g : this.root);
  }
  place(it) {
    const r = this.rt.get(it.id);
    r.g.position.set(...it.pos);
    r.g.rotation.set(it.rot[0] * D2R, it.rot[1] * D2R, it.rot[2] * D2R, 'ZYX');
  }
  rebuild() {
    if (this.mech) this.mech = null;
    this.eyePrev = null; // the scene is new: no swept beam test against the poses before
    this.dc.clear();
    this.disposeAll();
    const ids = new Set(this.doc.items.map(i => i.id));
    for (const it of this.doc.items) {
      if (it.parent && (!ids.has(it.parent.id) || it.parent.id === it.id)) it.parent = null;
      if (it.parent && it.parent.mount !== 'body') {
        const host = this.item(it.parent.id), T = TYPES[host.type];
        // a part of a designed component is a mount of its own: 'p:<part id>'
        if (host.type === 'custom') { const pid = String(it.parent.mount).slice(2); if (!String(it.parent.mount).startsWith('p:') || !(host.def && (host.def.items || []).some(x => x.id === pid))) it.parent.mount = 'body'; }
        else it.parent.mount = T.mount || 'body';
      }
    }
    // break cycles
    for (const it of this.doc.items) {
      const seen = new Set([it.id]); let c = it;
      while (c.parent) { if (seen.has(c.parent.id)) { it.parent = null; break; } seen.add(c.parent.id); c = this.item(c.parent.id); }
    }
    for (const it of this.doc.items) this.build(it);
    for (const it of this.doc.items) { this.parentGroup(it).add(this.rt.get(it.id).g); this.place(it); }
    for (const it of this.doc.items) if (it.hidden || it.sup) this.setHidden(it.id, true); // suppressed components are not shown either
    this.pose();
    this.root.updateMatrixWorld(true);
    this.buildN = (this.buildN || 0) + 1;
  }
  setFov(v) { this.showFov = v; for (const r of this.rt.values()) if (r.mov.fov) r.mov.fov.visible = v && !!+r.it.p.show; }

  // Apply time-based poses (linear axes, rotary tables, belt textures).
  pose() {
    const t = this.t;
    // a component being designed: its drivers move the parts while the motion test runs
    if (this.doc.drivers && this.doc.drivers.length) {
      if (t > 0) (this.mech || (this.mech = new Mechanism(this, this.doc))).apply(t);
      else if (this.mech) this.mech.reset();
    }
    for (const r of this.rt.values()) {
      const it = r.it, p = it.p;
      if (it.type === 'linear') { const x = this.linPos(it); if (r.mov.axis === 'z') r.mov.car.position.z = r.mov.z0 + x; else r.mov.car.position.x = x; }
      else if (it.type === 'rotary') r.mov.rot.rotation.z = this.rotAngle(it) * D2R;
      else if (it.type === 'conveyor' && r.mov.tex) r.mov.tex.offset.x = -(this.belt.get(it.id) || 0) / 100;
      else if (it.type === 'conveyor' && r.mov.rollers) { const u = r.mov.rollers.userData; setRollers(r.mov.rollers, u.dir * (this.belt.get(it.id) || 0) / u.R); }
      else if (it.type === 'custom' && r.mov.sub) { r.mov.sub.t = t; r.mov.sub.pose(); }
      else if (it.type === 'camera' && r.mov.fov) r.mov.fov.visible = this.showFov && !!+p.show;
      else if (it.type === 'pusher') r.mov.rod.position.y = this.pushY(it);
      else if (it.type === 'aircyl' || it.type === 'gripper') actPose(this, r, it);
      else if (r.mov.shaft && isDrivePart(it)) { r.mov.shaft.rotation.x = 0; if (r.mov.gbShaft) r.mov.gbShaft.rotation.x = 0; } // turned below while it drives
      else if (it.type === 'sensor' && r.mov.wheel) {
        // an encoder's measuring wheel rolls on its conveyor's belt: turned by travel / radius about its axle (local Y)
        const w = r.mov.wheel, host = this.sensorHost(it), R = Math.max(1, w.userData.R || (+p.wheel || 200) / (2 * Math.PI));
        w.rotation.y = host ? -(host.p.dir < 0 ? -1 : 1) * (this.belt.get(host.id) || 0) / R : 0;
      }
    }
    for (const r of this.rt.values()) if (r.it.p && r.it.p.drive === 'motor' && DRIVEN.includes(r.it.type)) this.poseShafts(r.it);
    this.poseSignals();
  }
  // The shafts of the motor and gearboxes that drive E (Drive 'motor', chain ok) turn with it: the motor angle from
  // E's motion (belt travel ÷ drum radius, carriage travel ÷ lead, table angle × its own ratio) × the total ratio; each
  // gearbox's output shaft that ÷ the ratios up to it (the servo's built-in gearbox first). A model's mov.shaft (its
  // output shaft; mov.gbShaft the servo's gearbox output) turns about its local X; a missing handle does nothing.
  poseShafts(E) {
    const ch = this.drv(E).ch; if (ch.status !== 'ok') return;
    const p = E.p, i = ch.i;
    const th = E.type === 'conveyor' ? (p.dir < 0 ? -1 : 1) * 2 * (this.belt.get(E.id) || 0) * i / (+p.drum || 100)
      : E.type === 'linear' ? 2 * Math.PI * this.linPos(E) * i / (+p.lead || 10) : this.rotAngle(E) * D2R * Math.max(1, +p.itab || 1) * i;
    const mr = this.rt.get(ch.motor.id); if (mr && mr.mov.shaft) mr.mov.shaft.rotation.x = th;
    let q = 1;
    for (const s of ch.stages) {
      q *= s.data.ratio;
      const r = this.rt.get(s.id), h = r && (s.builtin ? r.mov.gbShaft : r.mov.shaft);
      if (h) h.rotation.x = th / q;
    }
  }
  // The motor and output speed (rpm) of E's drive chain now (Drive 'motor', chain ok; else null): a conveyor's full
  // speed while it runs, an axis's or table's from its speed now (its acceleration and dwells included); 0 before a run
  // and after Reset (time 0: nothing turns yet).
  drvNow(E) {
    if (!E || !E.p || E.p.drive !== 'motor' || !DRIVEN.includes(E.type)) return null;
    const { ch, ep } = this.drv(E); if (ch.status !== 'ok') return null;
    const t = this.t, h = 1e-4, p = E.p;
    let out;
    if (E.type === 'conveyor') {
      // a program's SPEED on an inverter (mech-io.js writeSig) sets the belt speed: the drum turns at v ÷ its circumference
      const v = this.cmdV.has(E.id) ? +this.cmdV.get(E.id) : +ep.v;
      out = t > 0 && (this.cmdRun.has(E.id) ? this.cmdRun.get(E.id) : +p.run) && v > 0 ? (this.cmdV.has(E.id) ? v * 60 / (Math.PI * (+p.drum || 100)) : ch.outRpm) : 0;
    }
    else if (E.type === 'linear') out = t > 0 ? Math.abs(this.linPos(E, t) - this.linPos(E, t - h)) / h * 60 / (+p.lead || 10) : 0;
    else out = t > 0 ? Math.abs(this.rotAngle(E, t) - this.rotAngle(E, t - h)) / h * Math.max(1, +p.itab || 1) / 6 : 0;
    return { motorRpm: out * ch.i, outRpm: out };
  }
  // Colours that show state: a sensor's beam or zone (green clear, red while it detects: a photo eye's beam blocked),
  // its LED (the output: amber ON, dark OFF), a laser's spot on what it measures, a limit switch's lever turned while
  // a product presses its roller; a camera's field of view for 0.2 s after it fired (green OK, red NG, orange when it
  // saw no whole product in focus). Only shared materials are swapped and colours set: nothing is made per frame.
  poseSignals() {
    for (const r of this.rt.values()) {
      const it = r.it;
      if (it.type === 'sensor') this.poseSensor(r, it);
      else if (it.type === 'camera' && r.mov.fovMats) {
        const st = this.cams.get(it.id), on = st && st.n && this.t - st.t < 0.2 - 1e-9;
        const c = on ? (st.result === 'NG' ? FOVC.ng : st.result === 'OK' ? FOVC.ok : FOVC.miss) : null;
        const op = r.mov.fovOp || [0.1, 0.22];
        r.mov.fovMats[0].color.setHex(c ?? FOVC.line); r.mov.fovMats[1].color.setHex(c ?? FOVC.plane); r.mov.fovMats[1].opacity = on ? op[1] : op[0];
      }
    }
  }
  // The handles a sensor model may give (builders/sensor.js), each optional: mov.beam (the beam, zone, cone or the
  // curtain's LineSegments: shown with Show beam, coloured by detection; a laser's stays red), mov.led (a mesh whose
  // material becomes SENSOR_LED.on / .off with the output), mov.spot (a laser's spot: put at the measured point on the
  // axis, in the sensor's own frame, hidden with nothing measured), mov.lever (a limit switch's lever: turned 12° about
  // its own X while detecting), mov.wheel (an encoder's wheel: pose() turns it).
  poseSensor(r, it) {
    const st = this.sens.get(it.id), mv = r.mov, p = it.p, kind = sKind(p), shown = !!+p.show && !it.hidden && !it.sup, det = !!(st && st.det);
    if (mv.beam) {
      mv.beam.visible = shown;
      if (kind !== 'laser' && mv.beam.material && mv.beam.material.color) mv.beam.material.color.setHex(det ? BEAM.blocked : BEAM.clear);
    }
    if (mv.led && mv.led.isMesh) { const m = st && st.on ? SENSOR_LED.on : SENSOR_LED.off; if (mv.led.material !== m) mv.led.material = m; }
    // the lever turns about its own X by the model's userData.turn (rad, its sign set by where the roller is)
    if (mv.lever) mv.lever.rotation.x = det ? (Number.isFinite(mv.lever.userData.turn) ? mv.lever.userData.turn : LEVER) : 0;
    if (mv.spot) {
      // a laser's beam and spot are in its lens frame (+Y the sensing axis, the rod 1 long scaled along Y): the rod
      // runs to the measured point (to the end of its range, or the surface below, with nothing measured), the spot
      // sits on that point (0.4 mm before it, so it does not fight the product's face)
      // (before the first step, editing: what it would read with nothing in front, the surface below within its range)
      const h = Math.max(0, +p.h || 0), still = sDir(p) === 'z' && h >= (+p.rMin || 0) && h <= +p.rMax ? h : null;
      const v = kind !== 'laser' ? null : !st ? still : st.value != null ? +st.value : null;
      mv.spot.visible = shown && v != null;
      if (v != null) mv.spot.position.set(0, Math.max(0.1, v - 0.4), 0);
      if (mv.beam && kind === 'laser') {
        const far = Math.max(1, +p.rMax || 300), len = Math.max(0.1, v != null ? v : sDir(p) === 'z' ? Math.min(far, h) : far);
        if (mv.beam.scale.y !== len) { mv.beam.scale.y = len; mv.beam.position.y = len / 2; }
      }
    }
  }
  // Carriage position (mm) of a linear axis now: its own profile, or for a Triggered axis the last Go to A / B.
  linPos(it, t = this.t) {
    const p = this.ep(it);
    if (p.mode !== 'trig') return linearPos(p, t);
    const lim = Math.max(0, (p.L - p.Lc) / 2), c = x => Math.max(-lim, Math.min(lim, +x || 0)), m = this.axCmd.get(it.id);
    if (!m) return c(p.A);
    const d = m.to - m.from; return m.from + Math.sign(d) * prof(d, p.v, p.acc).p(t - m.t0);
  }
  // Table angle (degrees) of a rotary table now: its own profile, or for a Triggered table its indexes so far.
  rotAngle(it, t = this.t) {
    const p = this.ep(it);
    if (p.mode !== 'trig') return rotaryAngle(p, t);
    const m = this.rotCmd.get(it.id); if (!m) return +p.A || 0;
    if (m.t0 == null || t <= m.t0) return m.a0;
    return m.a0 + (p.dir < 0 ? -1 : 1) * prof(p.step, p.w, p.acc).p(t - m.t0);
  }
  // Paddle position (mm along +Y) of a reject pusher now.
  pushY(it, t = this.t) {
    const st = this.push.get(it.id); if (!st) return 0;
    const p = it.p, S = +p.S, v = Math.max(1, +p.v), Te = S / v, dw = Math.max(0, +p.dwell || 0), u = t - st.t0;
    // held out by a program's EXT: out from y0 at t0 up to S; back from yr at tr down to 0
    if (st.hold) return st.tr == null ? Math.min(S, st.y0 + v * Math.max(0, u)) : Math.max(0, st.yr - v * Math.max(0, t - st.tr));
    if (u <= 0) return 0; if (u < Te) return v * u; if (u < Te + dw) return S; if (u < 2 * Te + dw) return S - v * (u - Te - dw); return 0;
  }

  // Hide or show a component (SolidWorks' Hide Components): its own meshes and edges, not the components nested
  // under it. A hidden component can't be picked, and its mates still hold.
  setHidden(id, on) {
    const r = this.rt.get(id); if (!r) return;
    r.g.traverse(o => { if (o !== r.g && o.userData.id === id && o !== r.csys) o.visible = !on; });
  }
  // Show or hide a component's own coordinate system: X red, Y green, Z blue arrows at its origin.
  setCsys(id, on) {
    const r = this.rt.get(id); if (!r) return;
    if (r.csys) { r.g.remove(r.csys); r.csys.traverse(o => { if (o.geometry) o.geometry.dispose(); }); r.csys = null; }
    if (!on) return;
    r.csys = makeCsys(Math.max(80, Math.min(450, (r.size || 600) * 0.3)));
    r.csys.traverse(o => { o.userData.id = id; });
    r.g.add(r.csys);
  }
  children(id) { return this.doc.items.filter(i => i.parent && i.parent.id === id); }
  descendants(id) { const out = []; const walk = x => { for (const c of this.children(x)) { out.push(c); walk(c.id); } }; walk(id); return out; }

  // Read a group's transform back into its item.
  readBack(it, fine) {
    const g = this.rt.get(it.id).g, q = fine ? 1000 : 10, rp = x => { const v = Math.round(x * q) / q; return Math.abs(v) < 1e-9 ? 0 : v; };
    it.pos = [rp(g.position.x), rp(g.position.y), rp(g.position.z)];
    const e = new THREE.Euler().setFromQuaternion(g.quaternion, 'ZYX');
    it.rot = [e.x, e.y, e.z].map(a => rp(a / D2R));
  }
  // Move item to new parent (null = ground), keeping its world transform.
  // grp: a mount name or 'body' (the component's own frame); default is the parent's mount.
  reparent(it, parentId, grp) {
    const r = this.rt.get(it.id);
    let mount = null;
    const pr = parentId && this.rt.get(parentId);
    if (parentId) {
      const host = this.item(parentId), T = TYPES[host.type];
      if (host.type === 'custom') mount = grp && String(grp).startsWith('p:') && pr.mounts[grp] ? grp : 'body';
      else mount = grp === 'body' || !T.mount ? 'body' : T.mount;
    }
    const target = parentId ? (mount === 'body' ? pr.g : pr.mounts[mount]) : this.root;
    this.root.updateMatrixWorld(true);
    target.attach(r.g);
    it.parent = parentId ? { id: parentId, mount } : null;
    this.readBack(it, true);
  }
  mountOf(id) { const it = this.item(id); const T = it && TYPES[it.type]; return T && T.mount ? this.rt.get(id).mounts[T.mount] : null; }

  // Find a carrier surface (another conveyor or a rotary table) under a world point near height wz.
  findCarrier(wp, excludeId) {
    const v = new V3();
    for (const it of this.doc.items) {
      if (it.id === excludeId || (it.type !== 'conveyor' && it.type !== 'rotary')) continue;
      const m = this.mountOf(it.id); m.updateWorldMatrix(true, false);
      v.copy(wp); m.worldToLocal(v);
      if (v.z < -5 || v.z > 150) continue;
      if (it.type === 'conveyor' && Math.abs(v.x) <= it.p.L / 2 && Math.abs(v.y) <= it.p.W / 2) return it;
      if (it.type === 'rotary' && Math.hypot(v.x, v.y) <= it.p.D / 2) return it;
    }
    return null;
  }

  removeItem(it) {
    const r = this.rt.get(it.id);
    for (const c of this.descendants(it.id)) this.rt.delete(c.id);
    r.g.removeFromParent();
    r.g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.rt.delete(it.id);
    const gone = new Set([it.id, ...this.descendants(it.id).map(c => c.id)]);
    // a drive part or driven equipment taken away changes a drive chain: read the chains afresh (a product leaving
    // the belt, the usual removal in a run, does not)
    if (this.doc.items.some(i => gone.has(i.id) && (isDrivePart(i) || DRIVEN.includes(i.type)))) this.dc.clear();
    this.doc.items = this.doc.items.filter(i => !gone.has(i.id));
  }

  spawn(conv) {
    const p = conv.p, sgn = p.dir < 0 ? -1 : 1;
    // every N-th product fed by this conveyor is defective (deterministic, so runs and tests repeat)
    const k = (this.fedN.get(conv.id) || 0) + 1, N = Math.round(+p.ngEvery || 0), q = N > 0 && k % N === 0 ? 'NG' : 'OK';
    this.fedN.set(conv.id, k); if (q === 'NG') this.fedNG++;
    const it = newItem('product', { color: p.fColor, p: { shape: p.fShape, L: +p.fL, W: p.fShape === 'cyl' ? +p.fL : +p.fW, H: +p.fH, mat: p.fMat || 'card', q } });
    it.spawned = 1; it.name = 'Product ' + (++this.spawnN);
    // a deterministic id: <conveyor id>-p<k> (k-th product this conveyor fed in this run), so two identical runs give
    // identical events; never one that the document already uses
    let pid = `${conv.id}-p${k}`;
    for (let j = 2; this.item(pid); j++) pid = `${conv.id}-p${k}-${j}`;
    it.id = pid;
    const hx = halfXY(it)[0];
    it.pos = [r1(-sgn * (p.L / 2 - hx)), 0, 0];
    it.parent = { id: conv.id, mount: 'belt' };
    this.doc.items.push(it);
    this.build(it); this.mountOf(conv.id).add(this.rt.get(it.id).g); this.place(it);
    return it;
  }

  // Advance simulation by dt seconds.
  step(dt) {
    this.t += dt; this.jumped = null; // products a looping belt puts back to its start in this step
    const wp = new V3();
    for (const conv of this.doc.items.filter(i => i.type === 'conveyor')) {
      const p = this.ep(conv), sgn = p.dir < 0 ? -1 : 1, L = +p.L;
      // the belt speed: a program's SPEED (mech-io.js) over its own
      const v = this.cmdV.has(conv.id) ? this.cmdV.get(conv.id) : p.v;
      const on = (this.cmdRun.has(conv.id) ? this.cmdRun.get(conv.id) : +p.run) && +v > 0;
      if (on) this.belt.set(conv.id, (this.belt.get(conv.id) || 0) + v * dt);
      this.beltD.set(conv.id, on ? v * dt : 0); // the travel of this step (an encoder's first evaluation starts before it)
      const mount = this.mountOf(conv.id);
      // feeder
      if (+p.feed > 0 && on) {
        const nx = this.feedNext.has(conv.id) ? this.feedNext.get(conv.id) : 0;
        if (this.t >= nx) {
          const need = +p.fL + 10;
          const busy = this.children(conv.id).some(c => c.type === 'product' && sgn * c.pos[0] - halfXY(c)[0] < -L / 2 + need);
          if (!busy) { this.spawn(conv); this.feedNext.set(conv.id, Math.max(nx + +p.feed, this.t)); }
        }
      }
      if (!on) continue;
      const prods = this.children(conv.id).filter(c => c.type === 'product' && c.parent.mount === 'belt').sort((a, b) => sgn * b.pos[0] - sgn * a.pos[0]);
      let ahead = null; // [frontCoordOfBackEdge]
      mount.updateWorldMatrix(true, false);
      for (const it of prods) {
        const hx = halfXY(it)[0]; let looped = false;
        if (it.fixed) { ahead = sgn * it.pos[0] - hx; continue; } // held in place: acts as a stop
        let x = sgn * it.pos[0] + v * dt; // coordinate along travel
        if (ahead !== null) x = Math.min(x, ahead - hx - 2);
        let gone = false;
        if (x + hx > L / 2) {
          const wasOn = sgn * it.pos[0] + hx <= L / 2 + 1e-6;
          wp.set(sgn * (L / 2 + hx + 1), it.pos[1], 0); mount.localToWorld(wp);
          const tgt = this.findCarrier(wp, conv.id);
          if (tgt && wasOn && !this.canAccept(tgt, wp, it)) x = L / 2 - hx; // wait at the end
          else if (tgt) {
            if (x >= L / 2 + hx) {
              it.pos[0] = sgn * x; this.rt.get(it.id).g.position.x = it.pos[0];
              this.reparent(it, tgt.id);
              it.pos[2] = 0;
              if (tgt.type === 'conveyor') { const hy2 = halfXY(it)[1]; const lim = Math.max(0, tgt.p.W / 2 - hy2); it.pos[1] = Math.max(-lim, Math.min(lim, it.pos[1])); }
              if (tgt.type === 'rotary') it.arr = this.rotAngle(tgt);
              this.place(it);
              this.emit({ t: this.t, kind: 'transfer', id: it.id, product: it.id, from: conv.id, to: tgt.id });
              gone = true;
            }
          } else if (p.end === 'remove') { if (x >= L / 2 + hx) { this.names.set(it.id, it.name); this.qual.set(it.id, it.p.q === 'NG' ? 'NG' : 'OK'); this.removeItem(it); this.emit({ t: this.t, kind: 'remove', id: it.id, product: it.id, from: conv.id }); gone = true; } }
          else if (p.end === 'loop') { x = -L / 2 + hx; looped = true; (this.jumped || (this.jumped = new Set())).add(it.id); }
          else x = L / 2 - hx;
        }
        if (gone) continue;
        it.pos[0] = sgn * x;
        this.rt.get(it.id).g.position.x = sgn * x;
        if (!looped) ahead = x - hx;
      }
    }
    // unload stations on rotary tables
    for (const rt of this.doc.items.filter(i => i.type === 'rotary' && +i.p.out > 0)) {
      if (!this.rotaryIdle(rt)) continue;
      const a = this.rotAngle(rt);
      for (const c of this.children(rt.id)) if (c.type === 'product' && !c.fixed && c.arr !== undefined && Math.abs(a - c.arr) >= +rt.p.out - 0.01) {
        this.names.set(c.id, c.name); this.qual.set(c.id, c.p.q === 'NG' ? 'NG' : 'OK'); this.removeItem(c); this.emit({ t: this.t, kind: 'unload', id: c.id, product: c.id, from: rt.id });
      }
    }
    const items = this.doc.items, has = t => items.some(i => i.type === t);
    const live = this.extSig.length || this.rotCmd.size || this.push.size || has('sensor') || items.some(i => i.type === 'camera' && i.p.trig && i.p.trig !== 'off') || (this.doc.logic && this.doc.logic.length)
      || actLive(this) || seqLive(this);
    if (live) this.stepCommands();
    this.pose();
    if (live) {
      const sig = this.extSig.splice(0).concat(this.updateSensors(), this.updateCameras(), this.updateLineScans());
      logicStep(this, sig);
      seqStep(this, dt); // the program's sequences (seq.js): after the rules, one scan per step
      this.poseSignals();
    }
  }
  rotaryIdle(it) {
    if (it.p.mode === 'trig') { const m = this.rotCmd.get(it.id); return !m || m.t0 == null; }
    const p = this.ep(it); return Math.abs(rotaryAngle(p, this.t) - rotaryAngle(p, this.t - 0.03)) < 1e-4;
  }

  // ---- line logic: what rules command, sensors, cameras, the reject pusher
  // One action of a rule (logic.js); returns the signal it gives (a camera result) or null.
  act(a) {
    const it = a.id && this.item(a.id); if (!it && a.do !== 'wait') return null;
    if (a.do === 'conveyor' && it.type === 'conveyor') this.cmdRun.set(it.id, a.run ? 1 : 0);
    else if (a.do === 'axis' && it.type === 'linear') this.cmdAxis(it, a.to);
    else if (a.do === 'rotary' && it.type === 'rotary') this.cmdRotary(it);
    else if (a.do === 'camera' && it.type === 'camera' && it.p.kind === 'line') this.armScan(it);
    else if (a.do === 'camera' && it.type === 'camera' && it.p.trig !== 'off') return this.triggerCamera(it);
    else if (a.do === 'pusher' && it.type === 'pusher') this.firePusher(it);
    return null;
  }
  cmdAxis(it, to) { return this.cmdAxisTo(it, to === 'A' ? it.p.A : it.p.B); }
  // A Triggered linear axis moves to x (mm from the body centre, clamped to its travel): Go to A / B of a rule, a
  // program's GO_A / GO_B / GO (mech-io.js). T: the move's time, for INPOS.
  cmdAxisTo(it, x) {
    if (it.p.mode !== 'trig') return false;
    const p = it.p, lim = Math.max(0, (p.L - p.Lc) / 2), to = Math.max(-lim, Math.min(lim, +x || 0)), from = this.linPos(it), ep = this.ep(it);
    this.axCmd.set(it.id, { from, to, t0: this.t, T: prof(to - from, ep.v, ep.acc).T }); return true;
  }
  // A linear axis is in position: a Triggered one's last move finished (none yet: at A), another moves slower than
  // 1e-3 mm/s.
  axisInPos(it) {
    if (it.p.mode === 'trig') { const m = this.axCmd.get(it.id); return !m || this.t - m.t0 >= m.T - 1e-9; }
    const h = 1e-3; return Math.abs(this.linPos(it) - this.linPos(it, this.t - h)) / h < 1e-3;
  }
  cmdRotary(it) {
    if (it.p.mode !== 'trig') return false;
    const m = this.rotCmd.get(it.id) || { a0: +it.p.A || 0, t0: null, n: 0, k: 0 };
    if (m.t0 == null) m.t0 = this.t; else m.n++;
    this.rotCmd.set(it.id, m); return true;
  }
  // A rotary table's stations (round 10, a program's STATION / GOTO / HOME): N = 360 / index angle (rounded, at least
  // 1). Station now: a Triggered table's indexes completed since the run started, modulo N; another's angle from its
  // start angle in index steps, modulo N.
  rotN(it) { return Math.max(1, Math.round(360 / Math.max(1e-6, Math.abs(+it.p.step || 0)))); }
  rotStation(it) {
    const N = this.rotN(it), mod = k => ((k % N) + N) % N;
    if (it.p.mode === 'trig') { const m = this.rotCmd.get(it.id); return m ? mod(m.k || 0) : 0; }
    const st = Math.abs(+it.p.step || 0); return st > 0 ? mod(Math.round((this.rotAngle(it) - (+it.p.A || 0)) / st)) : 0;
  }
  // The indexes a Triggered table has done or will do: completed + the one turning + those waiting.
  rotPlanned(it) { const m = this.rotCmd.get(it.id); return m ? (m.k || 0) + (m.t0 != null ? 1 : 0) + m.n : 0; }
  // Turn forward to a station: the indexes it needs after those planned (none when it gets there anyway).
  rotGoto(it, station) {
    if (it.p.mode !== 'trig') return false;
    const N = this.rotN(it), k = (((Math.trunc(+station || 0) - this.rotPlanned(it)) % N) + N) % N;
    for (let i = 0; i < k; i++) this.cmdRotary(it);
    return true;
  }
  // hold (a program's EXT, round 10): the paddle extends and holds at full stroke until pushExt(it, false); a FIRE
  // cycle (hold false) is the rules' action, unchanged.
  firePusher(it, hold) {
    if (this.push.has(it.id)) return false; // still out: a second fire is ignored
    const st = { t0: this.t, att: [], released: false };
    if (hold) { st.hold = true; st.y0 = 0; st.tr = null; st.yr = 0; }
    this.push.set(it.id, st); this.pushN.set(it.id, (this.pushN.get(it.id) || 0) + 1); return true;
  }
  // A program's pusher EXT (mech-io.js): on, extend and hold (from where it is when it was retracting); off, retract
  // from where it is (products it carries are released at once when the stroke was not finished). A FIRE cycle
  // running is left to finish.
  pushExt(it, on) {
    const st = this.push.get(it.id);
    if (on) {
      if (!st) return this.firePusher(it, true);
      if (!st.hold || st.tr == null) return false;
      const y = this.pushY(it); st.t0 = this.t; st.y0 = y; st.tr = null; st.released = false; st.yp = y; st.att = [];
      return true;
    }
    if (!st || !st.hold || st.tr != null) return false;
    st.yr = this.pushY(it); st.tr = this.t; return true;
  }
  // The camera fires: inspect, count, remember each whole product's result (for NG tracking), flash, log.
  triggerCamera(cam) {
    const res = inspect(this, cam), st = this.cams.get(cam.id) || { n: 0, full: 0, partial: 0, missed: 0, ok: 0, ng: 0, t: -1, result: 'none' };
    st.n++; st.t = this.t; st.result = res.result;
    for (const e of res.products) {
      if (e.full && e.focus) { st.full++; if (e.result === 'NG') st.ng++; else st.ok++; const p = this.item(e.id); if (p) p.insp = e.result; }
      else st.partial++;
    }
    if (res.result === 'none') st.missed++;
    this.cams.set(cam.id, st);
    this.emit({ t: this.t, kind: 'inspect', id: cam.id, result: res.result, products: res.products });
    return { type: 'camera', id: cam.id, result: res.result };
  }
  // Moves that commands started: Triggered tables finishing an index (and starting the next one waiting), pushers.
  stepCommands() {
    for (const [id, m] of this.rotCmd) {
      const it = this.item(id); if (!it || m.t0 == null) continue;
      if (this.t - m.t0 >= prof(it.p.step, this.ep(it).w, it.p.acc).T - 1e-9) {
        m.a0 += (it.p.dir < 0 ? -1 : 1) * Math.abs(+it.p.step || 0); m.k = (m.k || 0) + 1;
        if (m.n > 0) { m.n--; m.t0 = this.t; } else m.t0 = null;
      }
    }
    for (const [id, st] of [...this.push]) {
      const it = this.item(id), r = this.rt.get(id); if (!it || !r) { this.push.delete(id); continue; }
      const p = it.p, S = +p.S, v = Math.max(1, +p.v), Te = S / v, dw = Math.max(0, +p.dwell || 0), u = this.t - st.t0, y = this.pushY(it);
      if (st.hold) { this.pushHeld(it, r, st, S, v, u, y); continue; }
      if (!st.released) {
        // the paddle face swept from where it was at the last step to where it is now (full stroke once the stroke
        // time is over, even when the stroke takes less than one step): every product in that sweep goes along
        const yc = u < Te ? y : S;
        r.mov.rod.position.y = yc;
        this.pushContact(it, r, st.yp || 0, yc, st); st.yp = yc;
        if (u >= Te) { st.released = true; this.pushRelease(it, r, st); }
      }
      r.mov.rod.position.y = y;
      if (u >= 2 * Te + dw) this.push.delete(id);
    }
    actStep(this); // air cylinders, grippers, vacuum cups: picks and releases (actuators.js)
  }
  // A pusher held out by a program's EXT: products in the paddle's sweep go along while it extends and are released
  // at full stroke (as a FIRE cycle does); a retract before the full stroke releases them where they are. The entry
  // ends once it is back.
  pushHeld(it, r, st, S, v, u, y) {
    if (!st.released) {
      if (st.tr == null) {
        const reach = u >= (S - st.y0) / v - 1e-9, yc = reach ? S : y;
        r.mov.rod.position.y = yc;
        this.pushContact(it, r, st.yp || 0, yc, st); st.yp = yc;
        if (reach) { st.released = true; this.pushRelease(it, r, st); }
      } else { st.released = true; this.pushRelease(it, r, st); }
    }
    r.mov.rod.position.y = y;
    if (st.tr != null && y <= 0) this.push.delete(it.id);
  }
  // Products the paddle reaches go along with the paddle. In the pusher's frame: across the paddle's width and
  // height, and the paddle face swept over the product's near side in this step (from yp to y), so a fast paddle
  // never passes through a small product. Each one is put with its near side on the paddle face.
  pushContact(it, r, yp, y, st) {
    const p = it.p, hw = +p.Wp / 2, z0 = +p.H + 5, z1 = z0 + +p.Hp, rod = r.mov.rod;
    r.g.updateWorldMatrix(true, false);
    const inv = r.g.matrixWorld.clone().invert(), M = new THREE.Matrix4(), c = new V3();
    for (const pr of this.doc.items) {
      if (pr.type !== 'product' || pr.sup || pr.fixed || pr.held || st.att.includes(pr.id)) continue; // held: in a gripper or cup
      const q = this.rt.get(pr.id); if (!q) continue;
      q.g.updateWorldMatrix(true, false); M.multiplyMatrices(inv, q.g.matrixWorld);
      const P = pr.p, hx = P.L / 2, hy = P.shape === 'cyl' ? P.L / 2 : P.W / 2;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zl = Infinity, zh = -Infinity;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const z of [0, +P.H]) {
        c.set(sx * hx, sy * hy, z).applyMatrix4(M);
        x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); zl = Math.min(zl, c.z); zh = Math.max(zh, c.z);
      }
      // the near side of a cylinder is its circle, not the corner of its bounding square
      if (P.shape === 'cyl') { c.set(0, 0, 0).applyMatrix4(M); y0 = c.y - P.L / 2; y1 = c.y + P.L / 2; }
      if (x1 < -hw || x0 > hw || zh < z0 || zl > z1 || y0 > y || y1 < yp) continue;
      st.att.push(pr.id); pr.from = pr.parent ? pr.parent.id : null;
      rod.attach(q.g); pr.parent = { id: it.id, mount: 'rod' };
      if (y0 < y) q.g.position.y += y - y0; // against the paddle face (the rod's frame is the pusher's, moved along Y)
      this.readBack(pr, true);
    }
  }
  // At full stroke: each product pushed goes to the carrier under it on that side (another conveyor, a table), back on
  // its belt when the stroke did not take it off, or out of the system (a reject bin). Event 'reject' when it left.
  pushRelease(it, r, st) {
    const wp = new V3(), v = new V3();
    for (const pid of st.att) {
      const pr = this.item(pid); if (!pr || !pr.parent || pr.parent.id !== it.id) continue;
      const q = this.rt.get(pid); q.g.updateWorldMatrix(true, false); q.g.getWorldPosition(wp);
      const src = pr.from && this.item(pr.from), tgt = this.findCarrier(wp, pr.from);
      const onto = t => {
        this.reparent(pr, t.id); pr.pos[2] = 0;
        if (t.type === 'conveyor') { const hy = halfXY(pr)[1], lim = Math.max(0, t.p.W / 2 - hy); pr.pos[1] = Math.max(-lim, Math.min(lim, pr.pos[1])); }
        if (t.type === 'rotary') pr.arr = this.rotAngle(t);
        this.place(pr);
      };
      if (tgt) { onto(tgt); this.emit({ t: this.t, kind: 'reject', id: it.id, product: pid, from: pr.from || null, to: tgt.id }); continue; }
      if (src && (src.type === 'conveyor' || src.type === 'rotary')) {
        const m = this.mountOf(src.id); m.updateWorldMatrix(true, false); v.copy(wp); m.worldToLocal(v);
        const on = src.type === 'conveyor' ? Math.abs(v.x) <= src.p.L / 2 && Math.abs(v.y) <= src.p.W / 2 : Math.hypot(v.x, v.y) <= src.p.D / 2;
        if (on) { onto(src); continue; } // the stroke did not take it off its belt
      }
      this.names.set(pid, pr.name); this.qual.set(pid, pr.p.q === 'NG' ? 'NG' : 'OK'); this.removeItem(pr);
      this.emit({ t: this.t, kind: 'reject', id: it.id, product: pid, from: pr.from || null, to: null });
    }
    st.att = [];
  }
  // Sensors (round 8: every kind of kinds.js SENSOR_KINDS). Each step: what the kind detects (det), then the output
  // stage (NO / NC, on-delay, off-delay: sensorOut) whose edges are the events and the Line Logic signals.
  // - Beams and short zones (retro, thru, fiber, fork; diffuse, color, limit; ind / cap on five parallel rays, each as
  //   long as the product's material lets it see): a product's body crosses a segment. The main segment is also tested
  //   over the move since the last check (its poses then and now, in the product's frame, at sub-steps finer than the
  //   product): a product that crossed it within one step (a fast belt, a small product) is counted, with an ON and an
  //   OFF edge at this step. The retro-reflective photo eye (the default kind) is exactly the photo eye of earlier
  //   versions: the same test, the same edges and events.
  // - ultra, laser: the nearest product body on their rays from rMin to rMax (and, looking down, the surface they stand
  //   over at distance h): value in mm; ON within the switch point.
  // - curtain: the beams blocked by any product (no swept test): value = the height of the highest blocked beam.
  // - encoder: the belt travel of its conveyor, in pulses; an output pulse every outEvery mm.
  // - cylsw: its cylinder (linear axis, reject pusher, air cylinder) at position A or B within ± tol.
  updateSensors() {
    const sig = [], prods = this.doc.items.filter(i => i.type === 'product' && !i.sup && this.rt.get(i.id));
    if (!this.doc.items.some(i => i.type === 'sensor')) { this.eyePrev = null; return sig; }
    const prev = this.eyePrev, now = { prods: new Map(), pos: new Map(), beams: new Map() }, jumped = this.jumped || new Set();
    const inv = new Map(), a = new V3(), b = new V3(), la = new V3(), lb = new V3(), pa = new V3(), pb = new V3(), sa = new V3(), sb = new V3(), wpos = new V3(), c1 = new V3();
    // scratch vectors kept between steps (no allocation per sensor per step): a curtain's product centre, the four extra
    // rays of an inductive / capacitive sensor
    const sv = this._sv || (this._sv = { ib: new V3(), wa: [null, new V3(), new V3(), new V3(), new V3()], wb: [null, new V3(), new V3(), new V3(), new V3()] });
    const invOf = pr => { let m = inv.get(pr.id); if (!m) { const g = this.rt.get(pr.id).g; g.updateWorldMatrix(true, false); m = g.matrixWorld.clone().invert(); inv.set(pr.id, m); now.prods.set(pr.id, m); now.pos.set(pr.id, new V3().setFromMatrixPosition(g.matrixWorld)); } return m; };
    const radOf = pr => Math.hypot(+pr.p.L, pr.p.shape === 'cyl' ? +pr.p.L : +pr.p.W, +pr.p.H);
    for (const pr of prods) invOf(pr);
    for (const s of this.doc.items) {
      if (s.type !== 'sensor' || s.sup) continue;
      const r = this.rt.get(s.id); if (!r) continue;
      const p = s.p, kind = sKind(p);
      let st = this.sens.get(s.id);
      if (!st) {
        // first evaluation: an NC output is ON while it detects nothing, with no event
        const nc = p.out === 'nc' && kind !== 'encoder';
        st = { on: nc, n: 0, product: null, tOn: this.t, rises: [], det: false, want: nc, tw: this.t, value: null, cur: null };
      }
      if (kind === 'encoder') { this.sensorEncoder(s, st, sig); this.sens.set(s.id, st); continue; }
      let det = false, hit = null, swept = null, value = null;
      if (kind === 'cylsw') det = this.cylAt(s);
      else {
        r.g.updateWorldMatrix(true, false);
        // the segments in the sensor's frame, made again only when a parameter they depend on changes
        const sk = `${kind}|${p.dir}|${p.L}|${p.gap}|${p.h}|${p.off}|${p.Sn}|${p.M}|${p.face}|${p.rMin}|${p.rMax}|${p.Hc}|${p.pitch}`;
        if (st.segK !== sk) { st.segK = sk; st.segs = sensorSegs(p); st.lens = kind === 'ultra' || kind === 'laser' ? lensAxis(p).a : null; }
        const W = r.g.matrixWorld, segs = st.segs;
        if (kind === 'ultra' || kind === 'laser') {
          // the nearest product body on any ray (every product, no break), then the surface looking down
          const r0 = Math.max(0, +p.rMin || 0), span = Math.max(0, +p.rMax - r0);
          a.set(...segs[0][0]).applyMatrix4(W); b.set(...segs[0][1]).applyMatrix4(W);
          const wide = kind === 'ultra' ? (r0 + span) * Math.sin(CONE * Math.PI / 180) : 0;
          // the blind zone (nearer than rMin): a body that a ray enters between the lens and rMin (reaching into the
          // blind zone, wholly inside it, or the surface below looking down) is measured as nothing (value null) and
          // hides whatever is farther, as a real sensor gives no valid reading there
          let best = Infinity, blind = Infinity;
          const L0 = st.lens, lens = pa.set(L0[0], L0[1], L0[2]).applyMatrix4(W);
          for (const pr of prods) {
            wpos.setFromMatrixPosition(this.rt.get(pr.id).g.matrixWorld);
            if (segPointDist(r0 > 0 ? lens : a, b, wpos) > radOf(pr) + wide) continue;
            const m = invOf(pr);
            if (r0 > 0) c1.copy(lens).applyMatrix4(m);
            for (const [ea, eb] of segs) {
              la.set(...ea).applyMatrix4(W).applyMatrix4(m);
              if (r0 > 0) {
                // from the lens to the start of the range (r0 long on every ray): where the body begins
                const e = segEnter(c1, la, pr.p);
                if (e >= 0 && e * r0 < r0 - 1e-6) { blind = Math.min(blind, e * r0); continue; }
              }
              lb.set(...eb).applyMatrix4(W).applyMatrix4(m);
              const u = segEnter(la, lb, pr.p);
              if (u >= 0 && r0 + u * span < best) { best = r0 + u * span; hit = pr; }
            }
          }
          const h = +p.h || 0;
          if (sDir(p) === 'z' && h <= r0 + span + 1e-9 && h < best) {
            if (h >= r0 - 1e-6) { best = h; hit = null; } else blind = Math.min(blind, Math.max(0, h));
          }
          if (blind < best) { best = Infinity; hit = null; }
          value = best < Infinity ? roundTo(best, resolution(p)) : null;
          det = value != null && (!(+p.sp > 0) || value <= +p.sp + 1e-9);
          if (!det) hit = null;
        } else if (kind === 'curtain') {
          // every beam against every product near the curtain; value: the height of the highest beam blocked
          const n = segs.length, pitch = +p.pitch || 10, h = +p.h || 0, L = +p.L, along = sDir(p) === 'x' ? 'x' : 'y', across = along === 'x' ? 'y' : 'x';
          if (!st.mask || st.mask.length !== n) st.mask = new Uint8Array(n); else st.mask.fill(0);
          const ib = sv.ib, invS = (this._invS || (this._invS = new THREE.Matrix4())).copy(W).invert();
          a.set(...segs[0][0]).applyMatrix4(W); b.set(...segs[0][1]).applyMatrix4(W); pa.set(...segs[n - 1][0]).applyMatrix4(W); pb.set(...segs[n - 1][1]).applyMatrix4(W);
          let top = -1, cnt = 0;
          for (const pr of prods) {
            ib.setFromMatrixPosition(this.rt.get(pr.id).g.matrixWorld).applyMatrix4(invS);
            const rad = radOf(pr);
            if (Math.abs(ib[across]) > rad || Math.abs(ib[along]) > L / 2 + rad || ib.z < h - rad || ib.z > h + (n - 1) * pitch + rad) continue;
            const m = invOf(pr); la.copy(a).applyMatrix4(m); lb.copy(b).applyMatrix4(m); sa.copy(pa).applyMatrix4(m); sb.copy(pb).applyMatrix4(m);
            for (let i = 0; i < n; i++) {
              if (st.mask[i]) continue;
              const u = n > 1 ? i / (n - 1) : 0;
              wpos.lerpVectors(la, sa, u); c1.copy(wpos); wpos.lerpVectors(lb, sb, u);
              if (segHitsProduct(c1, wpos, pr.p)) { st.mask[i] = 1; cnt++; if (i > top) { top = i; hit = pr; } }
            }
          }
          det = cnt > 0; value = det ? Math.round((h + top * pitch) * 1000) / 1000 : null; st.beams = cnt;
        } else {
          // segments: the main one first (tested over the move too); ind / cap: their reach scaled by the material
          const nr = segs.length, wa = sv.wa, wb = sv.wb; wa[0] = a; wb[0] = b;
          a.set(...segs[0][0]).applyMatrix4(W); b.set(...segs[0][1]).applyMatrix4(W);
          for (let k = 1; k < nr; k++) { wa[k].set(...segs[k][0]).applyMatrix4(W); wb[k].set(...segs[k][1]).applyMatrix4(W); }
          now.beams.set(s.id, [a.clone(), b.clone()]);
          const prox = kind === 'ind' || kind === 'cap';
          // a beam (retro, through-beam, fibre, fork) is broken by any product in it (the first in the document, as the
          // photo eye always named it); a one-sided sensor (diffuse, colour, limit, inductive, capacitive) sees the
          // nearest product on its rays: that one decides (a colour sensor reads its colour, matched or not)
          const one = kind !== 'retro' && kind !== 'thru' && kind !== 'fiber' && kind !== 'fork';
          let seen = null, seenD = Infinity;
          for (const pr of prods) {
            const f = prox ? matFactor(p, pr.p.mat) : 1; if (f <= 0) continue;
            const ok = kind !== 'color' || colorMatch(pr.color, p);
            const g = this.rt.get(pr.id).g; wpos.setFromMatrixPosition(g.matrixWorld);
            const rad = radOf(pr);
            // the poses at the last check (none for a product just made, or one a belt end looped back to its start)
            const pm = prev && !jumped.has(pr.id) && prev.prods.get(pr.id), pbm = prev && prev.beams.get(s.id);
            const move = pm && pbm ? wpos.distanceTo(prev.pos.get(pr.id)) + pbm[0].distanceTo(a) + pbm[1].distanceTo(b) : 0;
            let inside = false, near = false, dist = Infinity;
            for (let k = 0; k < nr && (one || !inside); k++) {
              const A = wa[k], B = f === 1 ? wb[k] : c1.lerpVectors(wa[k], wb[k], f);
              if (segPointDist(A, B, wpos) > rad + move) continue;
              near = true;
              const m = invOf(pr); la.copy(A).applyMatrix4(m); lb.copy(B).applyMatrix4(m);
              if (!segHitsProduct(la, lb, pr.p)) continue;
              inside = true;
              if (one) { const u = segEnter(la, lb, pr.p); dist = Math.min(dist, (u >= 0 ? u : 1) * A.distanceTo(B)); }
            }
            if (inside) {
              if (!one) { if (!seen) seen = pr; if (ok) { hit = pr; break; } continue; }
              if (dist < seenD) { seenD = dist; seen = pr; }
              continue;
            }
            // swept: only for a sensor that saw nothing at the last check, a product it did not see then (main segment)
            if (!near || !ok || st.det || swept || !pm || !pbm) continue;
            const m = invOf(pr); la.copy(a).applyMatrix4(m); lb.copy(f === 1 ? b : c1.lerpVectors(a, b, f)).applyMatrix4(m);
            pa.copy(pbm[0]).applyMatrix4(pm); pb.copy(pbm[1]).applyMatrix4(pm); if (f !== 1) pb.lerpVectors(pa, pb, f);
            const d = Math.max(pa.distanceTo(la), pb.distanceTo(lb)), size = Math.max(1, Math.min(+pr.p.L, pr.p.shape === 'cyl' ? +pr.p.L : +pr.p.W, +pr.p.H) / 4);
            const N = Math.min(400, Math.ceil(d / size));
            for (let k = 1; k < N; k++) {
              const u = k / N; sa.lerpVectors(pa, la, u); sb.lerpVectors(pb, lb, u);
              if (segHitsProduct(sa, sb, pr.p)) { swept = pr; break; }
            }
          }
          if (one && seen && (kind !== 'color' || colorMatch(seen.color, p))) hit = seen;
          det = !!hit;
          // background suppression looking down: the surface it stands over is a target at distance h
          if (kind === 'diffuse' && sDir(p) === 'z' && +p.Sn >= +p.h) det = true;
          if (kind === 'color') value = seen ? seen.color : null;
        }
      }
      this.sensorOut(s, st, det, hit, swept, value, sig);
      this.sens.set(s.id, st);
    }
    this.eyePrev = now;
    return sig;
  }
  // The output stage of a sensor (every kind but the encoder): NO (ON while it detects) or NC (ON while it detects
  // nothing), switched once the wanted state has held the on-delay (turning ON) or the off-delay (turning OFF). A
  // product in and out of a segment within one step (swept) gives the detection edge now and the clear edge now (or
  // toff later). st.n / st.rises count detections (the edge into the detecting state).
  sensorOut(s, st, det, hit, swept, value, sig) {
    const p = s.p, t = this.t, nc = p.out === 'nc', ton = Math.max(0, +p.ton || 0), toff = Math.max(0, +p.toff || 0);
    st.det = det; st.value = value; st.cur = hit ? hit.id : null;
    const want = nc ? !det : det;
    if (want !== st.want) { st.want = want; st.tw = t; }
    const into = nc ? toff : ton; // the delay of the edge into the detecting state
    if (!det && swept && into === 0 && st.on === nc) {
      this.sensorEdge(s, st, !nc, swept.id, sig);
      st.tw = t; // the clear edge comes after its delay from now
      if ((nc ? ton : toff) === 0) this.sensorEdge(s, st, nc, swept.id, sig);
    } else if (st.on !== st.want && t - st.tw >= (st.want ? ton : toff) - 1e-9) this.sensorEdge(s, st, st.want, hit ? hit.id : null, sig);
  }
  // The output switches: an event and a Line Logic signal. A detection edge names the product it detected and counts;
  // a clear edge names the last one detected. OFF rows carry dur (how long the output was ON); kinds with a unit their
  // value (a light curtain also the beams blocked).
  sensorEdge(s, st, on, pid, sig) {
    const t = this.t, nc = s.p.out === 'nc' && sKind(s.p) !== 'encoder', into = on !== nc, kind = sKind(s.p), unit = SENSOR_KINDS[kind].unit;
    const dur = t - st.tOn;
    st.on = on;
    if (into) { st.n++; st.product = pid || null; st.rises.push(t); if (st.rises.length > 1000) st.rises.shift(); }
    if (on) st.tOn = t;
    const vx = unit ? { value: st.value, ...(kind === 'curtain' ? { beams: st.beams || 0 } : {}) } : {};
    this.emit({ t, kind: 'sensor', id: s.id, on, product: st.product, ...(on ? {} : { dur }), ...vx });
    sig.push({ type: 'sensor', id: s.id, on, product: st.product, ...(unit ? { value: st.value } : {}) });
  }
  // A sensor's host (sensors.js sensorHost): an encoder's conveyor, a cylinder switch's cylinder.
  sensorHost(s) { return sensorHost(this.doc.items, s); }
  // Rotary encoder on a conveyor: pulses = belt travel × ppr / wheel circumference; the output gives one short ON
  // pulse (ON this step, OFF at the next) each time the belt has run another outEvery mm (at least 5); several in one
  // step give ON / OFF pairs (dur 0) but the last, at most 20.
  sensorEncoder(s, st, sig) {
    const p = s.p, host = this.sensorHost(s), travel = host ? this.belt.get(host.id) || 0 : 0;
    st.position = Math.round(travel * 10) / 10; st.pulses = Math.floor(travel * (+p.ppr || 1000) / (+p.wheel || 200) + 1e-6); st.value = st.pulses;
    const E = +p.outEvery > 0 ? Math.max(5, +p.outEvery) : 0, k = E ? Math.floor(travel / E + 1e-6) : 0;
    // first evaluation: from the travel before this step, so the pulses crossed in it count (from 0 after Reset)
    if (st.k == null) st.k = E ? Math.floor((travel - (host && this.beltD.get(host.id) || 0)) / E + 1e-6) : 0;
    if (st.on) this.sensorEdge(s, st, false, null, sig);
    const c = Math.min(20, k - st.k); st.k = k;
    for (let i = 0; i < c; i++) { this.sensorEdge(s, st, true, null, sig); if (i < c - 1) this.sensorEdge(s, st, false, null, sig); }
    st.det = st.on; st.cur = null;
  }
  // Cylinder switch: ON when its cylinder is at position A or B within ± tol. A linear axis (Pneumatic Cylinder): its
  // carriage at A or B (on its travel); a reject pusher: retracted (A) or at full stroke (B); an air cylinder (a static
  // model): its rod Extended (B) or Retracted (A); once a program moved it, its rod travel at 0 or the stroke ± tol. No
  // such host: never ON.
  cylAt(s) {
    const h = this.sensorHost(s); if (!h) return false;
    const p = s.p, B = p.at !== 'A', tol = Math.max(0.1, +p.tol || 0) + 1e-9;
    if (h.type === 'linear') { const lim = Math.max(0, (h.p.L - h.p.Lc) / 2), x = Math.max(-lim, Math.min(lim, +(B ? h.p.B : h.p.A) || 0)); return Math.abs(this.linPos(h) - x) <= tol; }
    if (h.type === 'pusher') { const y = this.pushY(h); return B ? y >= +h.p.S - tol : y <= tol; }
    if (this.cyl.has(h.id)) { const x = cylPos(this, h), S = Math.max(1, Number.isFinite(+h.p.S) ? +h.p.S : 200); return B ? x >= S - tol : x <= tol; }
    return B ? +h.p.ext === 1 : +h.p.ext !== 1;
  }
  // The air cylinders, parallel grippers and vacuum cups a program moves (actuators.js; mech-io.js reads and writes
  // through these).
  actCmd(it, sig, v) { return actCmd(this, it, sig, v); }
  actRead(it, sig) { return actRead(this, it, sig); }
  cylPos(it, t = this.t) { return cylPos(this, it, t); }
  // Cameras whose Trigger is Every period fire at period, 2·period... seconds, whatever extra shots rules or
  // sim.run.trigger take in between.
  updateCameras() {
    const sig = [];
    for (const c of this.doc.items) {
      if (c.type !== 'camera' || c.p.trig !== 'every' || c.sup || c.p.kind === 'line') continue;
      // the periodic shots keep their own count, so an extra shot (a rule, sim.run.trigger) never shifts the schedule
      const per = Math.max(0.05, +c.p.period || 1), n = this.camPer.get(c.id) || 0;
      if (this.t >= (n + 1) * per - 1e-6) { this.camPer.set(c.id, n + 1); sig.push(this.triggerCamera(c)); }
    }
    return sig;
  }
  // A line-scan camera whose Trigger is By Line Logic: a Camera Trigger arms it, and the next product that reaches
  // its line is imaged (arms queue). A product that reached the line in this very step and is not imaged yet takes
  // the arm at once. Returns whether the camera takes arms (its Trigger is By Line Logic).
  armScan(cam) {
    if (cam.p.kind !== 'line' || cam.p.trig !== 'logic' || cam.sup) return false;
    const sc = this.scanOf(cam.id), now = [...sc.on.values()].find(e => !e.img && e.t0 >= this.t - 1e-9);
    if (now) now.img = true; else sc.arms++;
    return true;
  }
  scanOf(id) { let sc = this.scans.get(id); if (!sc) this.scans.set(id, sc = { on: new Map(), prev: new Map(), arms: 0, seen: false }); return sc; }
  // Line-scan cameras (kind 'line', Trigger Each product that passes or By Line Logic): follow each product from the
  // step it reaches the scan line until the step it has left it. Its image is complete when it left on the other
  // side (it crossed the whole line): then the camera reports it (event 'inspect' with scan: true, counts, the flash,
  // and the signal for Line Logic Camera result rules). A product on the line when the run starts, removed while on
  // it, or going back the way it came is a missed (partial) image, result 'none'.
  updateLineScans() {
    const sig = [], at = e => e.near && e.y0 <= 1e-9 && e.y1 >= -1e-9;
    for (const cam of this.doc.items) {
      if (cam.type !== 'camera' || cam.p.kind !== 'line' || cam.sup || !['pass', 'logic'].includes(cam.p.trig)) continue;
      const sc = this.scanOf(cam.id), fr = scanFrame(this, cam), by = new Map(fr.map(e => [e.it.id, e]));
      for (const e of fr) {
        const pv = sc.prev.get(e.it.id); sc.prev.set(e.it.id, [e.y0, e.y1, e.y, this.t]);
        if (sc.on.has(e.it.id)) { const s = sc.on.get(e.it.id); if (at(e)) { s.across = s.across && e.across; s.focus = s.focus && e.focus; } continue; }
        // past the whole line within one step (a short or fast product): it reached the line and left it in this step
        const jump = e.near && pv && ((pv[1] < 0 && e.y0 > 0) || (pv[0] > 0 && e.y1 < 0));
        if (!at(e) && !jump) continue;
        const img = cam.p.trig === 'pass' || (sc.arms > 0 && sc.arms-- > 0);
        const side0 = jump ? Math.sign(pv[2]) : Math.sign(e.y) || (pv ? Math.sign(pv[2]) : -1) || -1;
        sc.on.set(e.it.id, { side0, across: e.across, focus: e.focus, y0: jump ? pv[2] : e.y, t0: jump ? pv[3] : this.t, img, jump, bad: !pv && !sc.seen });
      }
      for (const [id, s] of [...sc.on]) {
        const e = by.get(id);
        if (e && at(e) && !s.jump) continue;
        sc.on.delete(id);
        if (!s.img) continue;
        // complete when it left on the other side: it crossed the whole line
        const complete = !!e && !s.bad && Math.sign(e.y) === -s.side0;
        const length = e ? Math.abs(e.y - s.y0) : 0, smp = scanSampling(cam.p, length, this.t - s.t0);
        const it = e && e.it, name = it ? it.name : this.names.get(id) || id, q = it ? (it.p.q === 'NG' ? 'NG' : 'OK') : this.qual.get(id) || 'OK';
        sig.push(this.scanResult(cam, { id, name, full: complete && s.across, focus: s.focus, result: q, lines: complete ? smp.lines : 0, aspect: complete ? smp.aspect : null }));
      }
      for (const id of [...sc.prev.keys()]) if (!by.has(id)) sc.prev.delete(id);
      sc.seen = true;
    }
    return sig;
  }
  // A line-scan image is done: count it, remember a whole product's result (for NG tracking), flash, log.
  scanResult(cam, prod) {
    const st = this.cams.get(cam.id) || { n: 0, full: 0, partial: 0, missed: 0, ok: 0, ng: 0, t: -1, result: 'none' };
    const seen = prod.full && prod.focus, result = seen ? prod.result : 'none';
    st.n++; st.t = this.t; st.result = result;
    if (seen) { st.full++; if (result === 'NG') st.ng++; else st.ok++; const p = this.item(prod.id); if (p) p.insp = result; }
    else { st.partial++; st.missed++; }
    this.cams.set(cam.id, st);
    this.emit({ t: this.t, kind: 'inspect', id: cam.id, result, products: [prod], scan: true });
    return { type: 'camera', id: cam.id, result };
  }
  canAccept(tgt, wp, it) {
    if (tgt.type === 'rotary' && !this.rotaryIdle(tgt)) return false;
    const rad = c => c.p.shape === 'cyl' ? c.p.L / 2 : Math.hypot(c.p.L, c.p.W) / 2 * 0.85;
    const v = new V3();
    for (const c of this.children(tgt.id)) {
      if (c.type !== 'product') continue;
      this.rt.get(c.id).g.getWorldPosition(v);
      if (Math.hypot(v.x - wp.x, v.y - wp.y) < rad(c) + rad(it) + 2) return false;
    }
    return true;
  }
}
