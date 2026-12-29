// 3D models of the vision parts: cameras (area-scan, smart, line-scan; FA or telecentric lens) and lights (ring,
// low-angle, dome, flat dome, coaxial, backlight, bar, spot, line). Low GPU: shared materials (M() and the cached glow
// materials, never changed per item), 8–32 segments, no THREE lights (the glow is emissive), ≤ 15 meshes an item.
import * as THREE from 'three';
import { C, M, box, cylZ, dbox, dcylX, dcylY, dcylZ, deco } from '../parts.js';
import { isTele } from '../kinds.js';

// Field of view colours: at rest, and for 0.2 s after the camera fires (whole product seen OK, NG, or a missed image).
export const FOVC = { line: 0x5aa2ff, plane: 0x4c9aff, ok: 0x30d158, ng: 0xff3b30, miss: 0xffa31a };
export const LENS = 100; // mm from a camera's origin to its lens front, for every kind

const num = (v, d) => v !== null && v !== '' && Number.isFinite(+v) ? +v : d;
// A camera's body (mm), as drawn: width, height, length (the lens keeps at least 10 mm, so the length is at most 90).
export function camBody(p) {
  return { bw: Math.max(10, num(p.bw, 50)), bh: Math.max(10, num(p.bh, 50)), bl: Math.min(90, Math.max(10, num(p.bl, 55))) };
}
// a telecentric lens: area cameras only (kinds.js, the one rule the inspection, optics and icons use too)
export { isTele };
// A telecentric lens: front radius (bigger than its field of view) and length.
function teleLens(p) {
  const m = Math.max(num(p.fw, 1), num(p.fh, 1)), { bw } = camBody(p);
  return { rf: 0.5 * m * 1.1 + 5, rb: 0.36 * bw, len: 1.6 * m + 40 };
}
// How far the model reaches above the camera's origin (mm): a long telecentric lens can pass the body.
export function camTop(p) { return isTele(p) ? Math.max(0, teleLens(p).len - LENS) : 0; }

// One BufferGeometry of several small discs facing −Z (LED dots), so they are one mesh.
function discs(centres, r, z, seg = 8) {
  const pos = [];
  for (const [cx, cy] of centres) for (let k = 0; k < seg; k++) {
    const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2;
    pos.push(cx, cy, z, cx + r * Math.cos(a1), cy + r * Math.sin(a1), z, cx + r * Math.cos(a0), cy + r * Math.sin(a0), z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

// Glow (LED) materials: one per colour and side, plus one shared OFF material per side. Built once and never
// changed: a light switched off or recoloured is rebuilt with another of them.
const GLOW = { white: '#f4f8ff', red: '#ff3b2f', green: '#34d058', blue: '#3d7bff', ir: '#5a1f1f', uv: '#8a4dff' };
const glowCache = new Map();
export function glow(col, on = true, side = THREE.DoubleSide) {
  const c = GLOW[col] ? col : 'white', key = `${on ? c : 'off'}|${side}`;
  if (!glowCache.has(key)) glowCache.set(key, on
    ? new THREE.MeshStandardMaterial({ color: c === 'white' ? '#eef3f8' : GLOW[c], emissive: c === 'white' ? '#e8f0ff' : GLOW[c], emissiveIntensity: c === 'ir' ? 0.35 : 1.1, roughness: 0.4, side })
    : new THREE.MeshStandardMaterial({ color: '#3a3e44', roughness: 0.5, metalness: 0.1, side }));
  return glowCache.get(key);
}
const GLASS = () => M('#1d2833', { metalness: 0.3, roughness: 0.06 });

// The field of view: lines from the lens and a translucent plane at the working distance, or (line scan) the two
// edges of the fan, the scan line and a 6 mm strip, or (telecentric) a prism with parallel edges.
function fovGroup(g, p, kind) {
  const fov = new THREE.Group(); fov.userData.fov = 1; g.add(fov);
  const line = kind === 'line', z0 = -LENS, z1 = -LENS - num(p.wd, 300), hw = num(p.fw, 200) / 2, hh = line ? 3 : num(p.fh, 150) / 2;
  const pts = [], tele = !line && isTele(p);
  if (line) pts.push(0, 0, z0, -hw, 0, z1, 0, 0, z0, hw, 0, z1, -hw, 0, z1, hw, 0, z1);
  else {
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) pts.push(tele ? x : 0, tele ? y : 0, z0, x, y, z1);
    const rect = z => [-hw, -hh, z, hw, -hh, z, hw, -hh, z, hw, hh, z, hw, hh, z, -hw, hh, z, -hw, hh, z, -hw, -hh, z];
    pts.push(...rect(z1)); if (tele) pts.push(...rect(z0));
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lm = new THREE.LineBasicMaterial({ color: FOVC.line, transparent: true, opacity: line ? 0.9 : 0.8 });
  fov.add(new THREE.LineSegments(lg, lm));
  const op = line ? [0.35, 0.6] : [0.1, 0.22]; // opacity of the plane at rest and when the camera fires
  const pm = new THREE.MeshBasicMaterial({ color: FOVC.plane, transparent: true, opacity: op[0], side: THREE.DoubleSide, depthWrite: false });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hh * 2), pm);
  pl.position.z = z1; fov.add(pl);
  fov.traverse(o => { o.userData.nopick = 1; });
  fov.visible = !!+p.show;
  return { fov, fovMats: [lm, pm], fovOp: op };
}

export function buildCamera(it) {
  const p = it.p, g = new THREE.Group(), kind = ['smart', 'line'].includes(p.kind) ? p.kind : 'area';
  const { bw, bh, bl } = camBody(p), s = Math.min(bw, bh), body = M(it.color, { roughness: 0.5, metalness: 0.35 });
  const black = M(C.black, 'black'), steel = M(C.zinc, 'steel');
  box(g, bw, bh, bl, 0, 0, -bl / 2, body).userData.own = 1;
  box(g, bw * 0.8, 6, Math.min(20, bl * 0.37), 0, -bh / 2 - 3, -bl / 2, M(C.label, 'alu'));
  // connectors (GigE / I/O) on the back of the body
  for (const x of [-1, 1]) dcylY(g, Math.max(2.5, (x < 0 ? 6 : 5) * s / 50), 12, x * Math.min(10, bw * 0.3), bh / 2 + 6, -Math.min(14, bl * 0.25), steel, 16);
  const lensL = LENS - bl;
  if (isTele(p)) {
    // telecentric: a steel tube that widens to a front lens bigger than the field of view
    const { rf, rb, len } = teleLens(p), front = Math.min(len, Math.max(12, len * 0.55)), seg = rf >= 60 ? 32 : 24;
    cylZ(g, rf, front, 0, 0, -LENS + front / 2, steel, seg);
    const back = len - front;
    if (back > 0.5) { const m = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(rb, rf), rf * 0.8, back, 20), steel); m.rotation.x = Math.PI / 2; m.position.z = -LENS + front + back / 2; m.castShadow = m.receiveShadow = true; g.add(m); }
    dcylZ(g, rf * 0.86, 1.5, 0, 0, -LENS - 0.75, GLASS(), seg);
    dcylZ(g, rf * 1.02, 4, 0, 0, -LENS + front * 0.5, black, seg);
  } else {
    const r = kind === 'line' ? Math.max(12, 0.36 * bw) : kind === 'smart' ? Math.max(10, s * 0.22) : Math.max(12, s * 0.34);
    cylZ(g, r, lensL, 0, 0, -bl - lensL / 2, black, 20);
    cylZ(g, r * 13 / 17, 2, 0, 0, -LENS - 1, GLASS(), 20);
    dcylZ(g, r * 0.82, 1.5, 0, 0, -LENS + 0.4, steel, 20);
    if (kind !== 'smart') {
      // focus ring with a grip band
      dcylZ(g, r * 1.09, Math.min(9, lensL * 0.3), 0, 0, -bl - lensL * 0.25, M('#111315', { roughness: 0.75, metalness: 0.1 }), 20);
      dcylZ(g, r * 1.1, 1.2, 0, 0, -bl - lensL * 0.25 + 2, M('#2a2d31', 'black'), 20);
    }
  }
  if (kind === 'smart') {
    // integrated light: 8 LED dots around the lens on the front face (one mesh), a green status LED on the side
    const lr = Math.max(10, s * 0.22), rr = Math.max(lr + 2, Math.min(s / 2 - 4, lr + Math.max(5, s * 0.12))), n = 8;
    const cs = Array.from({ length: n }, (_, k) => [rr * Math.cos(k / n * Math.PI * 2), rr * Math.sin(k / n * Math.PI * 2)]);
    g.add(deco(new THREE.Mesh(discs(cs, Math.max(1.5, s * 0.04), -bl - 0.4), glow(p.ilc, p.ilc !== 'off'))));
    dcylY(g, 2, 1.5, bw * 0.3, -bh / 2 - 0.6, -bl * 0.2, glow('green'), 8);
  } else {
    // cooling ribs on the sides
    for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) dbox(g, 2.5, bh * 0.84, 3, sx * (bw / 2 + 1), 0, -bl * (0.25 + k * 0.4), body);
  }
  return { g, mounts: {}, mov: fovGroup(g, p, kind) };
}

const LKINDS = ['ring', 'lowangle', 'dome', 'flatdome', 'coaxial', 'back', 'bar', 'spot', 'line'];
// A light's dimensions as drawn (mm), with the 0 = auto proportions of its kind.
export function lightDims(p) {
  const kind = LKINDS.includes(p.kind) ? p.kind : 'ring';
  const D = Math.max(10, num(p.D, 120)), L = Math.max(10, num(p.L, 200)), W = Math.max(5, num(p.W, 150));
  const di = num(p.Di, 0), h = num(p.H, 0);
  const autoDi = { ring: 0.52 * D, lowangle: 0.7 * D, dome: 0.16 * D, flatdome: 0.25 * Math.min(L, W) }[kind] || 0;
  const autoH = { ring: 0.24 * D, lowangle: 0.14 * D, dome: 0.6 * D, flatdome: 30, coaxial: L, back: 20, bar: 25, spot: 2 * D, line: 55 }[kind];
  const lim = kind === 'flatdome' ? Math.min(L, W) - 4 : D - 4;
  return { kind, D, L, W, Di: Math.max(0, Math.min(di > 0 ? di : autoDi, lim)), H: Math.max(1, h > 0 ? h : autoH) };
}
// How high a light hangs over the surface of its mount: its working distance plus its height (the light face is H
// under its origin). A backlight stands on it (0).
export const lightHang = p => { const d = lightDims(p); return d.kind === 'back' ? 0 : Math.max(0, num(p.wd, 200)) + d.H; };

// A lathe about the local Z of a profile given as [r, z] points. The turn is in the geometry, so the mesh's own axes
// are the light's: mates take its axis as local Z and its top and bottom faces as ±Z (userData.axisZ), as they took
// the old ring light's torus.
function lathe(pts, seg) {
  const geo = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(Math.max(0, r), z)), seg).rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo); m.userData.axisZ = 1; return m;
}
function put(g, m, mat, own) { m.material = mat; if (!m.userData.deco) m.castShadow = m.receiveShadow = true; if (own) m.userData.own = 1; g.add(m); return m; }

export function buildLight(it) {
  const p = it.p, g = new THREE.Group(), { kind, D, L, W, Di, H } = lightDims(p);
  const on = +p.on !== 0, col = p.col, hm = M(it.color, { roughness: 0.45, metalness: 0.4 }), dark = M(C.black, 'black');
  const R = D / 2, ri = Di / 2, seg = D >= 120 ? 32 : 24;
  const flat = (par, w, h, z, mat) => { const m = deco(new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.5, w), Math.max(0.5, h)), mat)); m.position.z = z; par.add(m); return m; };
  const gland = (r, x, z) => dcylZ(g, r, r * 2, x, 0, z, dark, 12);
  if (kind === 'ring' || kind === 'lowangle') {
    put(g, lathe([[ri, -H], [R, -H], [R, 0], [ri, 0], [ri, -H]], seg), hm, 1);
    if (kind === 'ring') {
      const e = Math.min(2, (R - ri) * 0.2), dif = deco(new THREE.Mesh(new THREE.RingGeometry(ri + e, R - e, seg), glow(col, on)));
      dif.position.z = -H - 0.3; g.add(dif);
    } else {
      // dark field: the LEDs on the inner wall shine inward and down at a low angle
      const band = deco(new THREE.Mesh(new THREE.CylinderGeometry(Math.max(1, ri - 0.5), Math.max(1, ri - 0.5), H * 0.7, seg, 1, true), glow(col, on, THREE.BackSide)));
      band.rotation.x = Math.PI / 2; band.position.z = -H * 0.45; g.add(band);
    }
    gland(Math.max(2, D * 0.04), (R + ri) / 2, D * 0.04);
  } else if (kind === 'dome') {
    const t = Math.max(2, D * 0.03), f = Math.max(3, D * 0.05), a0 = Math.asin(Math.min(0.95, ri / R)), n = 8, Hi = Math.max(0.5, H - t);
    const out = [], inn = [];
    for (let k = 0; k <= n; k++) {
      const a = a0 + (Math.PI / 2 - a0) * k / n;
      out.push([R * Math.sin(a), -H + H * Math.cos(a)]);
      inn.push([(R - t) * Math.sin(a), -H + Hi * Math.cos(a)]);
    }
    // the shell: outer curve down, the bottom flange, the inner curve back up; the glowing inner surface under it
    const sd = Math.min(seg, 24); // the dome's profile has many points: fewer segments keep it under 2k triangles
    put(g, lathe([...out, [R + f, -H + f * 0.6], [R + f, -H], [R - t, -H], ...inn.slice().reverse(), out[0]], sd), hm, 1);
    put(g, deco(lathe(inn.map(([r, z]) => [r - 0.4, z - 0.4]), sd)), glow(col, on));
    gland(Math.max(2, D * 0.03), R * 0.55, -H * 0.15);
  } else if (kind === 'flatdome') {
    box(g, L, W, H, 0, 0, -H / 2, hm).userData.own = 1;
    flat(g, L - 8, W - 8, -H - 0.3, glow(col, on));
    // the hole the camera looks through, on top and in the diffuser
    if (ri > 0) for (const z of [0.3, -H - 0.6]) { const h = deco(new THREE.Mesh(new THREE.CircleGeometry(ri, 24), M('#101215', 'black'))); h.position.z = z; g.add(h); }
  } else if (kind === 'coaxial') {
    // a box with a window under it (the light comes out there) and on top (the camera looks down through it), the LED
    // pack on its +X side and the half mirror inside at 45°
    box(g, L, L, H, 0, 0, -H / 2, hm).userData.own = 1;
    flat(g, L * 0.6, L * 0.6, -H - 0.3, glow(col, on));
    flat(g, L * 0.6, L * 0.6, 0.3, GLASS());
    dbox(g, L * 0.3, L * 0.7, H * 0.7, L / 2 + L * 0.15, 0, -H / 2, hm);
    flat(g, L * 0.55, Math.min(L, H) * 0.7 * Math.SQRT2, -H / 2, M('#9fb6c8', { roughness: 0.1, metalness: 0.6 })).rotation.y = Math.PI / 4;
    gland(Math.max(2, L * 0.05), L / 2 + L * 0.15, -H * 0.15 + L * 0.05);
  } else if (kind === 'back') {
    // stands on its bottom face, lit face up; the frame shows around the diffuser
    box(g, L, W, H, 0, 0, H / 2, hm).userData.own = 1;
    flat(g, Math.max(1, L - 16), Math.max(1, W - 16), H + 0.3, glow(col, on));
  } else if (kind === 'bar' || kind === 'line') {
    const tg = new THREE.Group(); tg.rotation.x = num(p.tilt, 0) * Math.PI / 180; g.add(tg);
    box(tg, L, W, H, 0, 0, -H / 2, hm).userData.own = 1;
    const sw = kind === 'line' ? Math.max(1, Math.min(6, W - 2)) : Math.max(1, W - 6);
    const strip = deco(new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1, L - 6), sw), glow(col, on)));
    strip.position.z = -H - 0.3; tg.add(strip);
    if (kind === 'line') dcylX(tg, Math.max(2, Math.min(W / 2 - 2, 8)), Math.max(1, L - 10), 0, 0, -H, M('#cfe6ff', { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 }), 16);
    dcylY(tg, Math.max(2, W * 0.08), Math.max(3, W * 0.15), -L / 2 + Math.min(10, L / 4), W / 2, -H / 2, dark, 12);
  } else if (kind === 'spot') {
    cylZ(g, R, H, 0, 0, -H / 2, hm, 24).userData.own = 1;
    const disc = deco(new THREE.Mesh(new THREE.CircleGeometry(R * 0.82, 24), glow(col, on))); disc.position.z = -H - 0.3; g.add(disc);
    const rim = Math.min(6, H * 0.1); dcylZ(g, R * 1.05, rim, 0, 0, -H + rim / 2, dark, 24);
    gland(Math.max(2, R * 0.2), 0, Math.max(2, R * 0.2));
  }
  return { g, mounts: {}, mov: {} };
}
