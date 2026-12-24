// The simulated world: builds each item with its builder, keeps the scene graph in sync with the
// document and steps conveyors, axes, tables and products through time. No DOM, so it runs in Node tests.
import * as THREE from 'three';
import { BUILD } from '../equipment/builders/index.js';
import { setRollers } from '../equipment/builders/conveyor.js';
import { D2R, TYPES, V3, newItem } from '../equipment/catalog.js';
import { linearPos, rotaryAngle } from './kinematics.js';
import { Mechanism } from './mechanism.js';

// Half extents of a product in its parent frame (x, y), given its yaw.
function halfXY(it) {
  const p = it.p;
  if (p.shape === 'cyl') return [p.L / 2, p.L / 2];
  const a = it.rot[2] * D2R, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return [c * p.L / 2 + s * p.W / 2, s * p.L / 2 + c * p.W / 2];
}

const r1 = x => Math.round(x * 10) / 10;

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
    this.resetSim();
  }
  resetSim() { if (this.mech) this.mech.reset(); this.mech = null; this.t = 0; this.belt = new Map(); this.feedNext = new Map(); this.spawnN = 0; this.events = []; }
  item(id) { return this.doc.items.find(i => i.id === id); }

  disposeAll() {
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } });
    this.root.clear(); this.rt.clear();
  }
  build(it) {
    const r = BUILD[it.type](it);
    r.g.userData.root = it.id;
    r.g.traverse(o => { o.userData.id = it.id; });
    r.g.rotation.order = 'ZYX';
    // pickable meshes of this component and the group each one moves with
    const under = (o, grp) => { for (let x = o; x; x = x.parent) if (x === grp) return true; return false; };
    const statTop = it.type === 'base' || it.type === 'post' || it.type === 'arm';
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
      if (it.type === 'linear') { const x = linearPos(p, t); if (r.mov.axis === 'z') r.mov.car.position.z = r.mov.z0 + x; else r.mov.car.position.x = x; }
      else if (it.type === 'rotary') r.mov.rot.rotation.z = rotaryAngle(p, t) * D2R;
      else if (it.type === 'conveyor' && r.mov.tex) r.mov.tex.offset.x = -(this.belt.get(it.id) || 0) / 100;
      else if (it.type === 'conveyor' && r.mov.rollers) { const u = r.mov.rollers.userData; setRollers(r.mov.rollers, u.dir * (this.belt.get(it.id) || 0) / u.R); }
      else if (it.type === 'custom' && r.mov.sub) { r.mov.sub.t = t; r.mov.sub.pose(); }
      else if (it.type === 'camera' && r.mov.fov) r.mov.fov.visible = this.showFov && !!+p.show;
    }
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
    this.doc.items = this.doc.items.filter(i => !gone.has(i.id));
  }

  spawn(conv) {
    const p = conv.p, sgn = p.dir < 0 ? -1 : 1;
    const it = newItem('product', { color: p.fColor, p: { shape: p.fShape, L: +p.fL, W: p.fShape === 'cyl' ? +p.fL : +p.fW, H: +p.fH } });
    it.spawned = 1; it.name = 'Product ' + (++this.spawnN);
    const hx = halfXY(it)[0];
    it.pos = [r1(-sgn * (p.L / 2 - hx)), 0, 0];
    it.parent = { id: conv.id, mount: 'belt' };
    this.doc.items.push(it);
    this.build(it); this.mountOf(conv.id).add(this.rt.get(it.id).g); this.place(it);
    return it;
  }

  // Advance simulation by dt seconds.
  step(dt) {
    this.t += dt;
    const wp = new V3();
    for (const conv of this.doc.items.filter(i => i.type === 'conveyor')) {
      const p = conv.p, sgn = p.dir < 0 ? -1 : 1, L = +p.L;
      const on = +p.run && +p.v > 0;
      if (on) this.belt.set(conv.id, (this.belt.get(conv.id) || 0) + p.v * dt);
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
        let x = sgn * it.pos[0] + p.v * dt; // coordinate along travel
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
              if (tgt.type === 'rotary') it.arr = rotaryAngle(tgt.p, this.t);
              this.place(it);
              this.events.push({ t: this.t, kind: 'transfer', id: it.id, from: conv.id, to: tgt.id });
              gone = true;
            }
          } else if (p.end === 'remove') { if (x >= L / 2 + hx) { this.removeItem(it); this.events.push({ t: this.t, kind: 'remove', id: it.id }); gone = true; } }
          else if (p.end === 'loop') { x = -L / 2 + hx; looped = true; }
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
      const a = rotaryAngle(rt.p, this.t);
      for (const c of this.children(rt.id)) if (c.type === 'product' && !c.fixed && c.arr !== undefined && Math.abs(a - c.arr) >= +rt.p.out - 0.01) {
        this.removeItem(c); this.events.push({ t: this.t, kind: 'unload', id: c.id, from: rt.id });
      }
    }
    this.pose();
  }
  rotaryIdle(it) { return Math.abs(rotaryAngle(it.p, this.t) - rotaryAngle(it.p, this.t - 0.03)) < 1e-4; }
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
