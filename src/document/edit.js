// Editing commands on items: add from the library, copy, delete, rotate, nudge.
import { S, run } from '../core/state.js';
import { V3, r1 } from '../core/util.js';
import { D2R, newItem, uid } from '../equipment/catalog.js';
import { featFromHit, featLocal, featWorld } from '../mates/features.js';
import { slotKeys } from '../mates/geometry.js';
import { toast } from '../ui/dialogs.js';
import { repane } from '../ui/properties.js';
import { controls } from '../viewport/camera-controls.js';
import { world } from '../viewport/scene.js';
import { carry, changed, lockMsg, pushUndo } from './lifecycle.js';
import { T, cur, item, locked } from './query.js';

export function addPreset(pr, at) {
  if (locked()) return lockMsg();
  const it = newItem(pr.type, { name: pr.name, brand: pr.brand, model: pr.model, color: pr.color, p: pr.p });
  const names = new Set(S.doc.items.map(i => i.name));
  if (names.has(it.name)) { let n = 2; while (names.has(`${pr.name} ${n}`)) n++; it.name = `${pr.name} ${n}`; }
  const hang = it.type === 'camera' || it.type === 'light';
  let host = null, local = null;
  const mountable = !['conveyor', 'base'].includes(it.type);
  if (at && at.hit && !mountable) at = { ground: at.hit.point.clone().setZ(0) };
  if (at && at.hit) {
    let hid = at.hit.object.userData.id;
    while (hid && !T(item(hid)).mount) hid = item(hid).parent?.id;
    if (hid) { host = item(hid); local = world.mountOf(hid).worldToLocal(at.hit.point.clone()); }
  } else if (!at) {
    const s = cur();
    if (s && T(s).mount && mountable) { host = s; local = new V3(); }
  }
  if (host) {
    it.parent = { id: host.id, mount: T(host).mount };
    const sn = v => S.set.snap ? Math.round(v / 10) * 10 : r1(v);
    it.pos = [sn(local.x), sn(local.y), 0];
    if (hang) it.pos[2] = host.type === 'arm' ? -host.p.H : it.type === 'camera' ? +it.p.wd + 100 : 200;
    if (host.type === 'conveyor' && it.type === 'product') it.pos[1] = 0;
  } else {
    let p = at && at.ground;
    if (!p) { p = controls.target.clone(); p.z = 0; const n = S.doc.items.filter(i => !i.parent).length; p.x += (n % 5) * 60; }
    const sn = v => S.set.snap ? Math.round(v / 10) * 10 : r1(v);
    it.pos = [sn(p.x), sn(p.y), hang ? (it.type === 'camera' ? 1200 : 1000) : 0];
  }
  // SmartMate: dropped on an upward face, so mate the new part's bottom face to it (coincident)
  let smart = null;
  if (at && at.hit && host && !hang) {
    const f = featFromHit(world, at.hit), W = f && featWorld(world, f);
    if (f && W && W.k === 'plane' && W.n.z > 0.9) smart = f;
  }
  pushUndo();
  S.doc.items.push(it);
  S.sel = it.id;
  if (smart) {
    const L = featLocal(world, smart);
    const grp = L && L.mesh.userData.grp;
    if (grp && grp !== T(host).mount && smart.id === host.id) it.parent.mount = grp === 'body' ? 'body' : T(host).mount;
    S.doc.mates.push({ id: 'm' + uid().slice(1), t: 'coin', s: -1, a: { id: it.id, auto: 'down' }, b: smart });
  }
  changed();
  toast(host ? `Mounted ${it.name} on the ${T(host).mountLabel.toLowerCase()} of ${host.name}${smart ? ', with a Coincident mate (SmartMate)' : ''}` : `Added ${it.name}`);
}
function subtree(id) { return [item(id), ...world.descendants(id)]; }
export function del() {
  if (locked()) return lockMsg();
  const it = cur(); if (!it) return;
  const all = subtree(it.id), gone = new Set(all.map(i => i.id));
  pushUndo();
  S.doc.items = S.doc.items.filter(i => !gone.has(i.id)); world.doc = S.doc;
  S.doc.mates = S.doc.mates.filter(m => !slotKeys(m).some(k => gone.has(m[k].id)));
  S.sel = null; changed();
  toast(all.length > 1 ? `Deleted ${it.name} and ${all.length - 1} component${all.length > 2 ? 's' : ''} mounted on it (Ctrl+Z to undo)` : `Deleted ${it.name}`);
}
export function dup() {
  if (locked()) return lockMsg();
  const it = cur(); if (!it) return;
  const src = subtree(it.id), map = new Map(src.map(i => [i.id, uid()]));
  pushUndo();
  const copies = src.map(i => { const c = JSON.parse(JSON.stringify(i)); c.id = map.get(i.id); if (c.parent && map.has(c.parent.id)) c.parent.id = map.get(c.parent.id); delete c.spawned; delete c.arr; return c; });
  const top = copies[0];
  const a = top.rot[2] * D2R, off = it.type === 'conveyor' ? +it.p.W + 200 : 200;
  top.pos = [r1(top.pos[0] - Math.sin(a) * off), r1(top.pos[1] + Math.cos(a) * off), top.pos[2]];
  top.name = it.name + ' (copy)';
  const cm = S.doc.mates.filter(m => slotKeys(m).every(k => map.has(m[k].id))).map(m => { const c = JSON.parse(JSON.stringify(m)); c.id = 'm' + uid().slice(1); for (const k of slotKeys(m)) c[k].id = map.get(m[k].id); return c; });
  delete top.fixed;
  S.doc.items.push(...copies); S.doc.mates.push(...cm); S.sel = top.id; changed();
  toast(copies.length > 1 ? `Copied the subassembly: ${copies.length} components` : 'Copied');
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
  pushUndo(); carry(it.id, () => { it.rot[2] = r1(((it.rot[2] + deg) % 360 + 540) % 360 - 180); world.place(it); }); changed(false);
}
export function nudge(dx, dy, dz) {
  if (locked()) return lockMsg();
  const it = cur(); if (!it) return;
  if (it.fixed) return toast(`${it.name} is fixed. Float it before moving.`);
  pushUndo();
  const g = world.rt.get(it.id).g, w = g.getWorldPosition(new V3()).add(new V3(dx, dy, dz));
  carry(it.id, () => { g.parent.worldToLocal(w); it.pos = [r1(w.x), r1(w.y), r1(w.z)]; world.place(it); }); changed(false);
}
