// Factory building around the line: steel portal frames with lattice roof trusses, ribbed wall and
// roof cladding, skylights, sectional doors, high-bay lights and painted floor markings.
// Everything is built in code from boxes and flat panels (no model files), then merged into one mesh
// per material, so the whole hall costs about a dozen draw calls. Walls and roof face inward only,
// so from outside the hall the camera looks straight through them into the building.
// The building is scenery: it is not part of the document, casts no shadows and is never picked.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V3 = THREE.Vector3, UP = new V3(0, 0, 1);

// Hall size in mm. The origin is the middle of the floor.
export const HALL = {
  L: 30000, // along X
  W: 20000, // along Y
  eave: 7000, // wall height
  ridge: 8400, // roof peak
  bay: 6000, // spacing of the portal frames
};

// --- textures ---------------------------------------------------------------------------------
// Trapezoid ribs of profiled sheet, one rib per texture repeat. along = 'u' gives stripes that run
// along v (wall and roof cladding); along = 'v' gives horizontal stripes (sectional door panels).
function ribTexture(along, period) {
  const N = 64, d = new Uint8Array(N * 4 * 4);
  for (let i = 0; i < N; i++) {
    const t = i / N;
    let s = 0.93;
    if (t < 0.1) s = 0.8; else if (t < 0.16) s = 1.0; else if (t < 0.3) s = 0.95; else if (t < 0.34) s = 0.86;
    for (let j = 0; j < 4; j++) {
      const k = (along === 'u' ? j * N + i : i * 4 + j) * 4, c = Math.round(255 * s);
      d[k] = d[k + 1] = d[k + 2] = c; d[k + 3] = 255;
    }
  }
  const tex = along === 'u' ? new THREE.DataTexture(d, N, 4) : new THREE.DataTexture(d, 4, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter;
  tex.repeat.set(1 / period, 1 / period); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}
// Diagonal yellow and black hatching for keep-clear zones; one stripe pair per 400 mm.
function hatchTexture() {
  const N = 32, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, yellow = ((x + y) % N) < N / 2;
    d[k] = yellow ? 226 : 32; d[k + 1] = yellow ? 177 : 33; d[k + 2] = yellow ? 15 : 36; d[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(d, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter;
  tex.repeat.set(1 / 400, 1 / 400); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}

function materials() {
  const std = o => new THREE.MeshStandardMaterial(o);
  const paint = c => std({ color: c, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return {
    steel: std({ color: 0x8b9298, roughness: 0.5, metalness: 0.4 }),
    darkSteel: std({ color: 0x3b4046, roughness: 0.55, metalness: 0.35 }),
    wall: std({ color: 0xc8cdd2, map: ribTexture('u', 250), roughness: 0.7, metalness: 0.1 }),
    roof: std({ color: 0xa9afb5, map: ribTexture('u', 300), roughness: 0.75, metalness: 0.1 }),
    plinth: std({ color: 0x8d9095, roughness: 0.92, metalness: 0 }),
    sky: std({ color: 0xe9eff4, emissive: 0xd5e0ea, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0 }),
    door: std({ color: 0x3d5a7c, map: ribTexture('v', 500), roughness: 0.55, metalness: 0.3 }),
    lamp: std({ color: 0xffffff, emissive: 0xfff4e2, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0 }),
    yellow: paint(0xe2b10f),
    white: paint(0xe9e9e6),
    hatch: std({ map: hatchTexture(), roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}

// --- geometry helpers ---------------------------------------------------------------------------
// Collects geometries per material and merges each list into a single mesh at the end.
function collector() {
  const lists = new Map();
  const add = (mat, geo) => { if (!lists.has(mat)) lists.set(mat, []); lists.get(mat).push(geo); };
  const build = group => {
    for (const [mat, list] of lists) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false;
      mesh.userData.nopick = 1; mesh.raycast = () => { };
      group.add(mesh);
      for (const g of list) g.dispose();
    }
  };
  return { add, build };
}

export function makeFactory(scene, look) {
  const { L, W, eave, ridge, bay } = HALL;
  const group = new THREE.Group(); group.name = 'factory'; group.userData.nopick = 1;
  scene.add(group);

  // Builds the hall into group. setVisible builds it when the hall is shown and frees it when hidden, so a
  // hidden hall holds no GPU memory.
  function build() {
  const M = materials(), C = collector();

  // Axis-aligned box: size and centre.
  const box = (mat, sx, sy, sz, x, y, z) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); C.add(mat, g); };
  // Square bar from a to b.
  const bar = (mat, a, b, s) => {
    const d = b.clone().sub(a), len = d.length(); if (len < 1) return;
    const g = new THREE.BoxGeometry(len, s, s);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(1, 0, 0), d.divideScalar(len)));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); C.add(mat, g);
  };
  // Flat panel from a 2D outline in (u, v) mm, placed at origin with axes u and v. It faces u x v.
  // The uv coordinates stay in mm, so textures tile at a fixed real size.
  const panel = (mat, pts, origin, u, v) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))));
    const n = u.clone().cross(v).normalize();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(u, v, n).setPosition(origin)); C.add(mat, g);
  };
  const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
  // Vertical wall panel along the floor line from a to b; it faces the side given by the normal n.
  const wallPanel = (mat, a, n, w, z0, h, inset = 0) => {
    const u = UP.clone().cross(n); // so that u x up = n
    const o = a.clone().addScaledVector(n, inset); o.z = z0;
    panel(mat, rect(w, h), o, u, UP);
  };

  // --- portal frames: H-section columns and a lattice truss on each, every `bay` mm -----------
  const frames = [];
  for (let x = -L / 2 + 200; x <= L / 2 - 199; x += bay) frames.push(x);
  if (frames[frames.length - 1] < L / 2 - 200) frames.push(L / 2 - 200);
  const yc = W / 2 - 170; // column centre line, just inside the wall
  const half = 8, depth = 1000; // truss panels per half span, truss depth
  for (const x of frames) {
    for (const s of [-1, 1]) {
      const y = s * yc;
      box(M.steel, 220, 16, eave, x, y - s * 142, eave / 2); // flanges
      box(M.steel, 220, 16, eave, x, y + s * 142, eave / 2);
      box(M.steel, 12, 268, eave, x, y, eave / 2); // web
      box(M.darkSteel, 420, 460, 20, x, y, 10); // base plate
      // Truss half from the column head to the ridge.
      const T = i => new V3(x, s * yc * (1 - i / half), eave + (ridge - eave) * i / half);
      const B = i => T(i).add(new V3(0, 0, -depth));
      bar(M.steel, T(0), T(half), 140);
      bar(M.steel, B(0), B(half), 120);
      for (let i = 0; i <= half; i++) bar(M.steel, T(i), B(i), 70);
      for (let i = 0; i < half; i++) bar(M.steel, i % 2 ? B(i) : T(i), i % 2 ? T(i + 1) : B(i + 1), 60);
    }
  }
  // Purlins under the roof sheet, eave beams and the ridge beam run the full length.
  for (const s of [-1, 1]) for (let i = 0; i <= half; i++) {
    const y = s * yc * (1 - i / half), z = eave + (ridge - eave) * i / half + 130;
    if (i === half && s > 0) continue;
    box(i === 0 ? M.darkSteel : M.steel, L - 200, 80, 160, 0, y, z);
  }
  // Cross bracing in the two end bays: in both long walls and in the roof.
  for (const [x0, x1] of [[frames[0], frames[1]], [frames[frames.length - 2], frames[frames.length - 1]]]) {
    for (const s of [-1, 1]) {
      const y = s * (yc - 200);
      bar(M.darkSteel, new V3(x0, y, 300), new V3(x1, y, eave - 300), 30);
      bar(M.darkSteel, new V3(x1, y, 300), new V3(x0, y, eave - 300), 30);
      const e = new V3(0, s * yc, eave + 60), r = new V3(0, 0, ridge + 60);
      bar(M.darkSteel, e.clone().setX(x0), r.clone().setX(x1), 30);
      bar(M.darkSteel, e.clone().setX(x1), r.clone().setX(x0), 30);
    }
  }

  // --- cladding ----------------------------------------------------------------------------------
  const plinthH = 1200, band = [4600, 5400]; // concrete plinth, and a strip of translucent wall panels
  // Long walls (y = -W/2 and y = +W/2), facing into the hall.
  for (const s of [-1, 1]) {
    const n = new V3(0, -s, 0), a = new V3(s < 0 ? L / 2 : -L / 2, s * W / 2, 0);
    wallPanel(M.wall, a, n, L, 0, eave);
    wallPanel(M.plinth, a, n, L, 0, plinthH, 6);
    wallPanel(M.sky, a, n, L, band[0], band[1] - band[0], 6);
  }
  // Gable walls (x = -L/2 and x = +L/2) with the roof pitch on top.
  const gable = [[0, 0], [W, 0], [W, eave], [W / 2, ridge], [0, eave]];
  for (const s of [-1, 1]) {
    const n = new V3(-s, 0, 0), u = UP.clone().cross(n);
    const o = new V3(s * L / 2, 0, 0).addScaledVector(u, -W / 2);
    panel(M.wall, gable, o, u, UP);
    wallPanel(M.plinth, o, n, W, 0, plinthH, 6);
  }
  // Roof: two slopes seen from below, with a skylight strip in each.
  const slope = Math.hypot(W / 2, ridge - eave);
  for (const s of [-1, 1]) {
    const eaveEdge = new V3(-s * L / 2, s * W / 2, eave + 220);
    const up = new V3(0, -s * W / 2, ridge - eave).normalize(); // up the slope
    const u = new V3(s, 0, 0); // u x up must point down into the hall
    panel(M.roof, rect(L, slope), eaveEdge, u, up);
    for (const [a, b] of [[0.3, 0.42], [0.62, 0.74]]) {
      const o = eaveEdge.clone().addScaledVector(up, slope * a); o.z -= 6;
      panel(M.sky, rect(L - 2 * bay, slope * (b - a)), o.addScaledVector(u, bay), u, up);
    }
  }

  // --- doors on the +X gable: two sectional doors and one personnel door ----------------------
  const xd = L / 2;
  const door = (yMid, w, h, mat) => {
    const n = new V3(-1, 0, 0), a = new V3(xd, yMid + w / 2, 0);
    wallPanel(mat, a, n, w, 0, h, 12);
    // Frame: two jambs and a header box for the door drum.
    box(M.darkSteel, 160, 160, h + 400, xd - 90, yMid - w / 2 - 80, (h + 400) / 2);
    box(M.darkSteel, 160, 160, h + 400, xd - 90, yMid + w / 2 + 80, (h + 400) / 2);
    box(M.darkSteel, 500, w + 320, 520, xd - 260, yMid, h + 260);
  };
  door(-6100, 4000, 4500, M.door); // on the aisle
  door(3000, 4000, 4500, M.door);
  door(7400, 1000, 2200, M.door);

  // --- high-bay lights under the trusses ---------------------------------------------------------
  for (const x of frames) for (const y of [-W / 4, W / 4]) {
    const zc = eave + (ridge - eave) * (1 - Math.abs(y) / yc) - depth; // bottom chord height here
    const zl = zc - 900;
    bar(M.darkSteel, new V3(x, y, zc), new V3(x, y, zl + 200), 14);
    const shade = new THREE.CylinderGeometry(160, 300, 320, 20, 1, true); shade.rotateX(Math.PI / 2); shade.translate(x, y, zl + 60);
    C.add(M.darkSteel, shade);
    const lens = new THREE.CircleGeometry(290, 20); lens.rotateX(Math.PI); lens.translate(x, y, zl - 98);
    C.add(M.lamp, lens);
  }

  // --- floor markings ----------------------------------------------------------------------------
  const zf = 1.5;
  const flat = (mat, x0, y0, x1, y1) => panel(mat, rect(x1 - x0, y1 - y0), new V3(x0, y0, zf), new V3(1, 0, 0), new V3(0, 1, 0));
  const line = 100;
  // Work cell outline around the middle of the floor.
  const cell = [-4200, -1800, 4200, 2400];
  flat(M.yellow, cell[0], cell[1], cell[2], cell[1] + line);
  flat(M.yellow, cell[0], cell[3] - line, cell[2], cell[3]);
  flat(M.yellow, cell[0], cell[1], cell[0] + line, cell[3]);
  flat(M.yellow, cell[2] - line, cell[1], cell[2], cell[3]);
  // Forklift aisle along the hall, lined up with the two big doors.
  const aisle = [-8600, -3600];
  for (const y of aisle) flat(M.yellow, -L / 2 + 600, y - line / 2, L / 2 - 200, y + line / 2);
  // Pedestrian crossing over the aisle.
  for (let x = -9000; x < -6400; x += 700) flat(M.white, x, aisle[0] + 300, x + 400, aisle[1] - 300);
  // Keep-clear hatching in front of the doors, and a hatched zone in the far corner.
  flat(M.hatch, L / 2 - 1800, -8600, L / 2 - 200, -3600);
  flat(M.hatch, L / 2 - 1800, 800, L / 2 - 200, 5200);
  flat(M.hatch, -L / 2 + 400, W / 2 - 3200, -L / 2 + 3600, W / 2 - 400);
  // Pallet places: yellow corner marks.
  const corner = (x, y, sx, sy) => { flat(M.yellow, Math.min(x, x + sx * 600), y, Math.max(x, x + sx * 600), y + sy * line); flat(M.yellow, x, Math.min(y, y + sy * 600), x + sx * line, Math.max(y, y + sy * 600)); };
  for (let k = 0; k < 3; k++) {
    const x0 = 5600 + k * 1800, y0 = 4600, x1 = x0 + 1400, y1 = y0 + 1600;
    corner(x0, y0, 1, 1); corner(x1, y0, -1, 1); corner(x0, y1, 1, -1); corner(x1, y1, -1, -1);
  }

  C.build(group);
  group.updateMatrixWorld(true);
  }
  function release() {
    for (const m of [...group.children]) {
      group.remove(m); m.geometry.dispose();
      for (const k of ['map', 'alphaMap']) if (m.material[k]) m.material[k].dispose();
      m.material.dispose();
    }
  }

  function setVisible(v) {
    if (v && !group.children.length) build();
    if (!v && group.children.length) release();
    group.visible = v;
    if (look && look.setFloorEdge) look.setFloorEdge(!v); // a closed hall has a solid floor to the walls
  }
  return { group, setVisible };
}
