// CAD kernel layer: meshes of OpenCascade shapes with their face and edge tables, and STEP in and out.
import { kernel } from './lib/kernel.mjs';
import { meshOf, faceInfo, edgeInfo } from '../src/cad/mesh.js';
import { makeOps } from '../src/cad/ops.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const k = await kernel();

// a plate with a through hole
const P = (x, y, z = 0) => ({ x, y, z });
const rect = k.makeFace(k.makeWire([k.makeLineEdge(P(0, 0), P(100, 0)), k.makeLineEdge(P(100, 0), P(100, 50)), k.makeLineEdge(P(100, 50), P(0, 50)), k.makeLineEdge(P(0, 50), P(0, 0))]));
const plate = k.extrude(rect, 0, 0, 20);
const pin = k.extrude(k.makeFace(k.makeWire([k.makeCircleEdge(P(50, 25), P(0, 0, 1), 10)])), 0, 0, 20);
const [s] = k.getSubShapes(k.cut(plate, pin), 'solid');
ok(near(k.getVolume(s), 100000 - Math.PI * 100 * 20, 1e-3), 'a 100 × 50 × 20 plate with a Ø20 hole has the right volume');
const m = meshOf(k, s);
ok(m.faces.length === 7, 'it has 7 faces: 6 planes and the hole');
const hole = m.faces.find(f => f.k === 'axis');
ok(hole && near(hole.r, 10) && near(Math.abs(hole.n[2]), 1) && near(hole.p[0], 50) && near(hole.p[1], 25), 'the hole is a cylinder of radius 10 on an axis through (50, 25) along Z');
ok(hole.in === true || hole.in === false, 'the cylinder face says whether its material is outside (a hole) or inside (a shaft)');
const top = m.faces.find(f => f.k === 'plane' && f.n[2] > 0.9), bot = m.faces.find(f => f.k === 'plane' && f.n[2] < -0.9);
ok(top && bot && near(top.p[2], 20) && near(bot.p[2], 0), 'the top and bottom faces point out of the material (+Z at Z 20, −Z at Z 0)');
ok(near(top.a, 5000 - Math.PI * 100, 1e-3), 'the top face area leaves out the hole');
let tri = 0; for (let g = 0; g < m.groups.length; g += 3) tri += m.groups[g + 1];
ok(tri === m.idx.length, 'every triangle belongs to a face group (groups count indices)');
ok([...m.groups].filter((_, i) => i % 3 === 2).every(fi => fi >= 0 && fi < m.faces.length), 'each group names one of the faces');
const circles = m.edges.filter(e => e.k === 'circle');
ok(circles.length === 2 && circles.every(e => near(e.r, 10) && e.full), 'the hole is edged by two full circles of radius 10');
ok(m.edges.filter(e => e.k === 'line').length === 13, 'and the plate by 12 straight edges, plus the seam line of the hole');
ok(m.lineGroups.length / 3 === m.edges.length && m.lines.length > 0, 'every edge has a polyline for the outline');

// STEP out and back in
const ops = makeOps(k);
const b = ops.box({ x: 30, y: 20, z: 10 });
ok(near(b.volume, 6000) && /ISO-10303-21/.test(b.step), 'the box op returns a mesh, its volume and STEP text');
const back = ops.importStep({ text: b.step });
ok(back.bodies.length === 1 && near(back.bodies[0].volume, 6000, 1e-3) && back.bodies[0].mesh.faces.length === 6, 'STEP reads back as one body with 6 faces');
const two = k.makeCompound([k.makeBox(10, 10, 10), k.translate(k.makeBox(5, 5, 5), 20, 0, 0)]);
const back2 = ops.importStep({ text: k.exportStep(two) });
ok(back2.bodies.length === 2 && near(back2.bodies[0].volume + back2.bodies[1].volume, 1125, 1e-3), 'a STEP file with two solids gives two bodies');
ok(ops.ping() === 'pong', 'the kernel answers');
