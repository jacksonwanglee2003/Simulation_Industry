// Editing commands on items: add from the library, copy, delete, rotate, nudge.
import * as THREE from 'three';
import { S, run, undoS } from '../core/state.js';
import { V3, r1 } from '../core/util.js';
import { D2R, newItem, uid } from '../equipment/catalog.js';
import { camTop, lightHang } from '../equipment/builders/vision.js';
import { featFromHit, featLocal, featWorld } from '../mates/features.js';
import { HANGS, hangLen } from '../equipment/builders/mech.js';
import { driveHost, isDrivePart, snapRole } from '../equipment/drive-geo.js';
import { slotKeys } from '../mates/geometry.js';
import { toast } from '../ui/dialogs.js';
import { repane } from '../ui/properties.js';
import { controls } from '../viewport/camera-controls.js';
import { world } from '../viewport/scene.js';
import { pruneGone } from './asm-extra.js';
import { carry, changed, lockMsg, pushUndo } from './lifecycle.js';
import { reseatAfter, seatState, snapOnto } from './assembly.js';
import { T, cur, item, locked } from './query.js';

// A line-scan camera or a line light: its line is its local X.
export const lineKind = it => (it.type === 'camera' || it.type === 'light') && it.p.kind === 'line';
// A line-scan camera or line light on a conveyor whose line still runs along the belt (rot [0, 0, 0], as an area
// camera or ring light is put there) after its kind was changed to 'line' (Properties, sim.line.update): turned 90°
// about Z in the same Undo step, as it would have been when added. An item already turned another way is left as it
// is. Answers 'turned', 'held' (it should be turned but stays: it is fixed, or its mates hold it; the caller says to
// turn it) or null (nothing to do).
export function turnOnBelt(it) {
  const h = it.parent && item(it.parent.id);
  if (!h || h.type !== 'conveyor' || !lineKind(it) || it.rot.some(x => x !== 0)) return null;
  if (it.fixed) return 'held';
  if (carry(it.id, () => { it.rot = [0, 0, 90]; world.place(it); }, true)) return 'turned';
  it.rot = [0, 0, 0]; world.place(it); return 'held';
}
export function addPreset(pr, at) {
  if (locked()) return lockMsg();
  const asm = S.mode === 'design' && S.design && S.design.env === 'asm';
  if (asm && pr.type !== 'cad') return toast('The assembly takes parts from the Part environment or STEP files. Use Insert Components.');
  if (S.mode === 'design' && pr.type !== 'part' && pr.type !== 'cad') return toast('The designer takes parts only. Close the designer to add equipment to the line.');
  if (S.mode !== 'design' && (pr.type === 'part' || pr.type === 'cad')) return toast('Open the Component Designer to model parts');
  const it = newItem(pr.type, { name: pr.name, brand: pr.brand, model: pr.model, color: pr.color, p: pr.p, part: pr.part, def: pr.def, src: pr.src, body: pr.body });
  if (pr.lib) { it.lib = pr.lib; if (pr.libv) it.libv = pr.libv; }
  const names = new Set(S.doc.items.map(i => i.name));
  if (names.has(it.name)) { let n = 2; while (names.has(`${pr.name} ${n}`)) n++; it.name = `${pr.name} ${n}`; }
  // cameras and lights hang over what they are put on (a backlight stands on it, lit face up)
  const hang = it.type === 'camera' || (it.type === 'light' && it.p.kind !== 'back');
  // a gripper or vacuum cup hangs from its top face, as a camera does: its tip 10 mm above the mount surface
  const hangPart = HANGS.has(it.type);
  let host = null, local = null, turned = false;
  const mountable = !['conveyor', 'base'].includes(it.type);
  if (at && at.hit && !mountable) at = { ground: at.hit.point.clone().setZ(0) };
  let hostMount = null;
  if (S.mode === 'design') {
    // parts sit side by side in the designer; mates position them
    if (!S.doc.items.length) { it.fixed = 1; it.pos = [0, 0, 0]; }
    else if (it.type === 'cad' && !at) it.pos = besideAll(pr.bbox);
    else { const p = at && (at.hit ? at.hit.point : at.ground) || controls.target.clone().setZ(0); const n = S.doc.items.length; it.pos = [r1(p.x + (at ? 0 : n * 40)), r1(p.y + (at ? 0 : n * 40)), at && at.hit ? r1(p.z) : 0]; }
    pushUndo(); S.doc.items.push(it); S.sel = it.id; changed();
    if (pr.quiet) return it;
    toast(it.fixed ? `Added ${it.name}. The first part is fixed, like the first part of a SolidWorks assembly.` : `Added ${it.name} · use Mate to assemble it`);
    return it;
  }
  // a motor or gearbox clicked with a drive part (or a conveyor, axis or table) selected, or dropped on one, snaps
  // shaft to shaft or to the equipment's drive point (drive-geo.js snapRole): one Undo step. pr.noSnap (sim.line.add
  // with a pos or rot) places it as given instead.
  const drive = isDrivePart(it), sh = drive && !pr.noSnap ? (at && at.hit ? item(at.hit.object.userData.id) : !at ? cur() : null) : null;
  if (sh && snapRole(it, sh)) {
    pushUndo(); S.doc.items.push(it); S.sel = it.id;
    const msg = snapOnto(it, sh);
    changed(); toast(msg); return;
  }
  if (at && at.hit) {
    let hid = at.hit.object.userData.id;
    // a part of a designed component is a mount of its own
    const cm = hid && item(hid) && item(hid).type === 'custom' && at.hit.object.userData.cgrp;
    if (cm && world.rt.get(hid).mounts[cm]) { host = item(hid); hostMount = cm; local = world.rt.get(hid).mounts[cm].worldToLocal(at.hit.point.clone()); }
    else {
      while (hid && !T(item(hid)).mount) hid = item(hid).parent?.id;
      if (hid) { host = item(hid); local = world.mountOf(hid).worldToLocal(at.hit.point.clone()); }
    }
  } else if (!at) {
    const s = cur();
    // a drive part may go on a drive part, which has no mount: on its body
    if (s && (T(s).mount || (drive && isDrivePart(s))) && mountable) { host = s; local = new V3(); }
  }
  if (host) {
    it.parent = { id: host.id, mount: hostMount || T(host).mount || 'body' };
    const sn = v => S.set.snap ? Math.round(v / 10) * 10 : r1(v);
    it.pos = [sn(local.x), sn(local.y), 0];
    // under a bracket: its top on the bracket's underside; on another mount: a camera's lens wd above it, a light's
    // face wd above it (z = wd + H)
    if (hang) it.pos[2] = host.type === 'arm' ? -host.p.H - (it.type === 'camera' ? camTop(it.p) : 0) : it.type === 'camera' ? +it.p.wd + 100 : lightHang(it.p);
    if (hangPart) it.pos[2] = host.type === 'arm' ? -host.p.H : r1(hangLen(it) + 10);
    // a gripper or vacuum cup put on an air cylinder from the library (not dropped on a spot, no rot given) sits on
    // the rod end with its axis along the rod (its −Z along the cylinder's +X), so a cylinder turned rod down
    // (rot [0, 90, 0]) carries a tool pointing down
    if (hangPart && host.type === 'aircyl' && !at && !pr.rotGiven) { it.pos = [0, 0, 0]; it.rot = [0, -90, 0]; }
    if (host.type === 'conveyor' && it.type === 'product') it.pos[1] = 0;
    // a Reject Pusher put on a conveyor from the library (not dropped on a spot) stands at the near belt edge
    // (−Y) and pushes across the belt (+Y), so its stroke takes a product off the far side
    if (host.type === 'conveyor' && it.type === 'pusher' && !at) it.pos[1] = -(+host.p.W) / 2;
    // a rotary encoder put on a conveyor from the library runs on the belt near its near edge (−Y), clear of the
    // products centred on the belt; a cylinder position switch put on a horizontal linear axis sits in the body's
    // side slot (it moves with the body, not the carriage) at the end position it switches at (detection never
    // depends on where it is drawn: it reads its host's position)
    if (host.type === 'conveyor' && it.type === 'sensor' && it.p.kind === 'encoder' && !at) it.pos[1] = -(+host.p.W) / 2 + 30;
    if (host.type === 'linear' && it.type === 'sensor' && it.p.kind === 'cylsw' && host.p.orient !== 'v' && !at) {
      const lim = Math.max(0, (+host.p.L - +host.p.Lc) / 2), x = +(it.p.at === 'A' ? host.p.A : host.p.B) || 0;
      it.parent.mount = 'body'; it.pos = [r1(Math.max(-lim, Math.min(lim, x))), r1(+host.p.W / 2 + 3), r1(0.7 * +host.p.Hb)];
    }
    // a line-scan camera or a line light put on a conveyor is turned 90° about Z: its line (local X) runs across the
    // belt, so products cross it (along its local Y) and are imaged; a rot given to sim.line.add (pr.rotGiven: addVia
    // sets it afterwards) replaces this, and the message does not say it was turned
    if (!pr.rotGiven && host.type === 'conveyor' && lineKind(it)) { it.rot = [0, 0, 90]; turned = true; }
  } else {
    let p = at && at.ground;
    if (!p) { p = controls.target.clone(); p.z = 0; const n = S.doc.items.filter(i => !i.parent).length; p.x += (n % 5) * 60; }
    const sn = v => S.set.snap ? Math.round(v / 10) * 10 : r1(v);
    it.pos = [sn(p.x), sn(p.y), hang ? (it.type === 'camera' ? 1200 : 1000) : 0];
    if (hangPart) it.pos[2] = 1000;
  }
  // SmartMate: dropped on an upward face, so mate the new part's bottom face to it (coincident)
  let smart = null;
  if (at && at.hit && host && !hang && !hangPart) {
    const f = featFromHit(world, at.hit), W = f && featWorld(world, f);
    if (f && W && W.k === 'plane' && W.n.z > 0.9) smart = f;
  }
  pushUndo();
  S.doc.items.push(it);
  S.sel = it.id;
  if (smart) {
    const L = featLocal(world, smart);
    const grp = L && L.mesh.userData.grp;
    if (grp && !hostMount && grp !== T(host).mount && smart.id === host.id) it.parent.mount = grp === 'body' ? 'body' : T(host).mount;
    // a library component with a mounting face goes on by that face (the face of that part that looks down)
    const mnt = it.type === 'custom' && it.def && it.def.mount;
    S.doc.mates.push({ id: 'm' + uid().slice(1), t: 'coin', s: -1, a: { id: it.id, auto: 'down', ...(mnt ? { grp: 'p:' + mnt.part } : {}) }, b: smart });
  }
  changed();
  toast(host ? `Mounted ${it.name} on the ${hostMount ? 'part ' + (host.def.items.find(x => 'p:' + x.id === hostMount) || {}).name : T(host).mountLabel ? T(host).mountLabel.toLowerCase() : 'body'} of ${host.name}${smart ? ', with a Coincident mate (SmartMate)' : ''}${turned ? ', turned 90° so its line runs across the belt' : ''}` : `Added ${it.name}`);
}
function subtree(id) { return [item(id), ...world.descendants(id)]; }
// Where a new part goes so it sits clear of the others: to the right of everything (+X), 40 mm apart.
// bb: the part's own box [[min], [max]] in its coordinates, when known.
function besideAll(bb) {
  const all = new THREE.Box3();
  for (const it of S.doc.items) { const r = world.rt.get(it.id); if (r) all.expandByObject(r.g); }
  if (all.isEmpty()) return [0, 0, 0];
  const lo = bb ? bb[0] : [0, 0, 0];
  return [r1(all.max.x + 40 - lo[0]), r1(all.min.y - lo[1]), r1(-lo[2] + Math.max(0, all.min.z))];
}
export function del() {
  if (locked()) return lockMsg();
  const it = cur(); if (!it) return;
  const all = subtree(it.id), gone = new Set(all.map(i => i.id));
  pushUndo();
  // a link removed from a drive chain on a conveyor, axis or table: the chain left there is re-seated (seated links only)
  const seat = it.parent && isDrivePart(it) && driveHost(S.doc.items, it) && seatState(it);
  S.doc.items = S.doc.items.filter(i => !gone.has(i.id)); world.doc = S.doc;
  if (seat) reseatAfter(seat);
  S.doc.mates = S.doc.mates.filter(m => !slotKeys(m).some(k => gone.has(m[k].id)));
  if (S.doc.drivers) S.doc.drivers = S.doc.drivers.filter(d => !gone.has(d.part));
  pruneGone(S.doc, gone, all);
  // In Assembly and Library an assembly keeps a fixed base part: when the only fixed one goes, the
  // first part left becomes fixed where it is (the same part an assembly starts from).
  let base = null;
  if (S.mode === 'design' && all.some(i => i.fixed) && S.doc.items.length && !S.doc.items.some(i => i.fixed)) {
    base = S.doc.items.find(i => !i.parent) || null;
    if (base) { base.fixed = 1; if (S.doc.drivers) S.doc.drivers = S.doc.drivers.filter(d => d.part !== base.id); }
  }
  S.sel = null; changed();
  const what = all.length > 1 ? `Deleted ${it.name} and ${all.length - 1} component${all.length > 2 ? 's' : ''} mounted on it` : `Deleted ${it.name}`;
  toast(base ? `${what}. ${base.name} is now the fixed part (Ctrl+Z to undo)` : all.length > 1 ? `${what} (Ctrl+Z to undo)` : what);
}
export function dup() {
  if (locked()) return lockMsg();
  const it = cur(); if (!it) return;
  const src = subtree(it.id), map = new Map(src.map(i => [i.id, uid()]));
  pushUndo();
  const copies = src.map(i => { const c = JSON.parse(JSON.stringify(i)); c.id = map.get(i.id); if (c.parent && map.has(c.parent.id)) c.parent.id = map.get(c.parent.id); delete c.spawned; delete c.arr; delete c.sub; delete c.sup; return c; }); // a copy is a component of the assembly, not of a sub-assembly
  const top = copies[0];
  // a copy of a motor, servo or gearbox of a drive chain stands free where the original is (in the line's frame): left
  // on the chain it would branch it (two drives on one conveyor, axis or table: it stands still). Its own parts keep
  // their poses on it.
  const host = it.parent && item(it.parent.id), free = isDrivePart(it) && host && (isDrivePart(host) || snapRole(it, host) === 'host');
  if (free) { const w = linePose(it.id); if (w) { top.parent = null; top.pos = w.pos; top.rot = w.rot; } }
  const a = top.rot[2] * D2R, off = it.type === 'conveyor' ? +it.p.W + 200 : 200;
  top.pos = [r1(top.pos[0] - Math.sin(a) * off), r1(top.pos[1] + Math.cos(a) * off), top.pos[2]];
  top.name = it.name + ' (copy)';
  const cm = S.doc.mates.filter(m => slotKeys(m).every(k => map.has(m[k].id))).map(m => { const c = JSON.parse(JSON.stringify(m)); c.id = 'm' + uid().slice(1); for (const k of slotKeys(m)) c[k].id = map.get(m[k].id); return c; });
  delete top.fixed;
  if (S.doc.drivers) S.doc.drivers.push(...S.doc.drivers.filter(d => map.has(d.part)).map(d => ({ ...JSON.parse(JSON.stringify(d)), id: 'd' + uid().slice(1), part: map.get(d.part) })));
  S.doc.items.push(...copies); S.doc.mates.push(...cm); S.sel = top.id; changed();
  const what = copies.length > 1 ? `Copied ${it.name} and ${copies.length - 1} component${copies.length > 2 ? 's' : ''} mounted on it` : `Copied ${it.name}`;
  toast(free && !top.parent ? `${what} (standing free: attach it to drive something)` : what);
}
// An item's pose in the line's frame (world.root), positions to 0.001 mm, angles (ZYX) to 1e-6°.
function linePose(id) {
  const rt = world.rt.get(id); if (!rt) return null;
  rt.g.updateWorldMatrix(true, false);
  const m = new THREE.Matrix4().copy(world.root.matrixWorld).invert().multiply(rt.g.matrixWorld);
  const p = new V3(), q = new THREE.Quaternion(); m.decompose(p, q, new V3());
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'), rd = (v, k) => { const x = Math.round(v * k) / k; return Math.abs(x) < 1e-12 ? 0 : x; };
  return { pos: [p.x, p.y, p.z].map(v => rd(v, 1000)), rot: [e.x, e.y, e.z].map(v => rd(v / D2R, 1e6)) };
}
// The face a library component stands on in the line: kept with the component, used when it is saved.
export function setMount(it, f) {
  if (locked()) return lockMsg();
  pushUndo(); S.doc.mount = { part: it.id, f: JSON.parse(JSON.stringify(f)) }; changed(false);
  toast(`Mounting face set on ${it.name}. Saved to the library, the component stands on it in the line.`);
}
// Hide or show a component in the part designer (Assembly and Library), like SolidWorks' Hide/Show Components.
export function toggleHidden(id) {
  if (locked()) return lockMsg();
  const it = item(id); if (!it) return;
  pushUndo();
  if (it.hidden) delete it.hidden; else it.hidden = 1;
  world.setHidden(id, !!it.hidden);
  if (it.hidden && S.sel === id) S.sel = null;
  changed(false);
  toast(it.hidden ? `${it.name} is hidden. Click its eye in the tree to show it again.` : `${it.name} is shown`);
}
// Show or hide a component's own coordinate system. Saved with the design, and undoable when editing.
export function toggleCsys(id) {
  const it = item(id); if (!it) return;
  const on = !it.csys, lk = locked();
  if (!lk) pushUndo();
  if (on) it.csys = 1; else delete it.csys;
  world.setCsys(id, on);
  if (lk && run.snap0) { const d = JSON.parse(run.snap0), x = d.items.find(i => i.id === id); if (x) { if (on) x.csys = 1; else delete x.csys; run.snap0 = JSON.stringify(d); } }
  if (lk) repane(); else changed(false);
}
export function rotZ(deg) {
  if (locked()) return lockMsg();
  const it = cur(); if (!it) return;
  if (it.fixed) return toast(`${it.name} is fixed. Float it before rotating.`);
  pushUndo(); if (!carry(it.id, () => { it.rot[2] = r1(((it.rot[2] + deg) % 360 + 540) % 360 - 180); world.place(it); })) undoS.pop(); changed(false);
}
export function nudge(dx, dy, dz) {
  if (locked()) return lockMsg();
  const it = cur(); if (!it) return;
  if (it.fixed) return toast(`${it.name} is fixed. Float it before moving.`);
  pushUndo();
  const g = world.rt.get(it.id).g, w = g.getWorldPosition(new V3()).add(new V3(dx, dy, dz));
  if (!carry(it.id, () => { g.parent.worldToLocal(w); it.pos = [r1(w.x), r1(w.y), r1(w.z)]; world.place(it); })) undoS.pop(); changed(false);
}
