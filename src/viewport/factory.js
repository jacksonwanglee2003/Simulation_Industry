// Factory hall around the line: a 30 × 20 m steel-frame hall, 8 m to the eaves, with columns, roof
// trusses, wall cladding, a roller door, high-bay lamps and painted aisle lines on the floor.
// It is scenery only: nothing in it can be picked, and the walls face inward, so a camera outside
// the hall looks straight through them. The Factory toggle on the status bar shows or hides it.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { scene } from './scene.js';

const LX = 30000, LY = 20000, H = 8000, BAY = 6000;
export const HALL = { LX, LY, H };

function stripes(w, h, light, dark, n) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext && c.getContext('2d'); if (!g) return null;
  g.fillStyle = light; g.fillRect(0, 0, w, h); g.fillStyle = dark;
  for (let i = 0; i < n; i++) g.fillRect(i * w / n, 0, w / n * 0.18, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeHall() {
  const g = new THREE.Group(); g.name = 'factory-hall';
  const steel = new THREE.MeshStandardMaterial({ color: 0x3f6f9e, roughness: 0.55, metalness: 0.35 });
  const truss = new THREE.MeshStandardMaterial({ color: 0x8c949c, roughness: 0.5, metalness: 0.45 });
  const plinth = new THREE.MeshStandardMaterial({ color: 0xa7a9ab, roughness: 0.9, side: THREE.FrontSide });
  let ctex = null; try { ctex = stripes(256, 64, '#d9dde1', '#c3c8cd', 16); } catch (_) { ctex = null; }
  const clad = new THREE.MeshStandardMaterial({ color: 0xffffff, map: ctex, roughness: 0.7, metalness: 0.1, side: THREE.FrontSide });
  if (!ctex) clad.color.set(0xd3d7db);
  const door = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, roughness: 0.6, metalness: 0.3 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.7 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.5, metalness: 0.4 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 1.2 });
  const box = (sx, sy, sz, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.receiveShadow = true; g.add(o); return o; };

  // walls: inward-facing planes (a 1.2 m concrete plinth and steel cladding above it)
  const wall = (len, x, y, rotZ, m, z0, z1) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, z1 - z0), m);
    p.rotation.set(Math.PI / 2, 0, rotZ, 'ZXY'); p.position.set(x, y, (z0 + z1) / 2); p.receiveShadow = true; g.add(p);
    if (m.map) { m.map.repeat.set(len / 4000, 1); }
    return p;
  };
  for (const [len, x, y, rz] of [[LX, 0, LY / 2, 0], [LX, 0, -LY / 2, Math.PI], [LY, LX / 2, 0, -Math.PI / 2], [LY, -LX / 2, 0, Math.PI / 2]]) {
    wall(len, x, y, rz, plinth, 0, 1200);
    wall(len, x, y, rz, clad.clone(), 1200, H);
  }
  // roller door on the front wall (−Y)
  box(5000, 120, 5000, 6000, -LY / 2 + 80, 2500, door);
  box(5400, 160, 300, 6000, -LY / 2 + 100, 5150, steel);

  // columns (I-sections) every bay along both long walls, and on the gable walls
  const col = (x, y) => { box(300, 300, H, x, y, H / 2, steel).castShadow = false; };
  for (let x = -LX / 2; x <= LX / 2 + 1; x += BAY) { col(x, LY / 2 - 200); col(x, -LY / 2 + 200); }
  for (const y of [-LY / 6, LY / 6]) { col(-LX / 2 + 200, y); col(LX / 2 - 200, y); }
  // roof trusses across the hall, purlins along it
  for (let x = -LX / 2; x <= LX / 2 + 1; x += BAY) {
    box(220, LY, 300, x, 0, H, truss);
    box(220, LY, 200, x, 0, H + 1100, truss);
    for (let y = -LY / 2 + 1250; y < LY / 2; y += 2500) box(120, 80, 1100, x, y, H + 550, truss);
  }
  for (let y = -LY / 2 + 200; y <= LY / 2; y += 3300) box(LX, 120, 160, 0, y, H + 1250, truss);
  // eave beams
  box(LX, 260, 400, 0, LY / 2 - 200, H, steel); box(LX, 260, 400, 0, -LY / 2 + 200, H, steel);

  // high-bay lamps hanging between the trusses
  for (let x = -LX / 2 + BAY / 2; x < LX / 2; x += BAY) for (const y of [-LY / 4, LY / 4]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(260, 380, 260, 24, 1, true), lamp); c.rotation.x = Math.PI / 2; c.position.set(x, y, H - 900); g.add(c);
    const d = new THREE.Mesh(new THREE.CircleGeometry(250, 24), glow); d.position.set(x, y, H - 1031); d.rotation.x = Math.PI; g.add(d);
    box(20, 20, 900, x, y, H - 450, lamp);
  }
  // painted aisle lines: a yellow walkway around the work area
  const line = (sx, sy, x, y) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), yellow); p.position.set(x, y, 1.2); p.receiveShadow = true; p.renderOrder = 1; g.add(p); };
  const ax = LX / 2 - 2500, ay = LY / 2 - 2500, w = 100;
  for (const s of [-1, 1]) { line(2 * ax + w, w, 0, s * ay); line(w, 2 * ay + w, s * ax, 0); line(2 * ax + w, w, 0, s * (ay - 1500)); }

  g.traverse(o => { o.userData.nopick = 1; o.userData.hall = 1; });
  return g;
}

export const hall = makeHall();
hall.visible = !!S.set.hall;
scene.add(hall);
