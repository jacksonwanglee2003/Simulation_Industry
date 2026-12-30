// Agent C (tester), round 8: what the sensors show while a line runs, and what a long run costs.
// A fed conveyor (steel boxes) with a photo eye, an inductive M18, a triangulation laser looking down, a time-of-flight
// laser across, an ultrasonic M30 looking down, a colour sensor, a limit switch, an encoder, a light curtain of 400
// beams and a reed switch on a Pneumatic Cylinder. Each 0.1 s step for 72 s:
// - the LED of every sensor that has one wears the shared ON material exactly while its output is ON (NC too);
// - the beam / zone is red while it detects, green while clear (a laser's rod stays red);
// - a laser's spot sits on the measured point (lens + value along the axis, in the line frame) and its rod is that long;
// - the encoder wheel has turned by belt travel / radius; the limit switch lever is turned while pressed;
// - Show beam No keeps the zone hidden through the run.
// Then 600 s: no material and no geometry made per step by the sensors (counted against the same line without
// sensors), every sensor's geometry finite afterwards, within the ui95 budget.
import { simPage } from './lib/sim-page.mjs';
import * as THREE from 'three';
import { BEAM } from '../src/equipment/builders/sensor.js';
import { lensAxis } from '../src/simulation/sensors.js';

const P = await simPage(), { ok, sim, S, A } = P;
const J = x => JSON.stringify(x);
const W = () => A.world;

function buildLine(withSensors) {
  sim.app.new({ title: withSensors ? 'sensors' : 'bare' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, v: 150, feed: 1.5, fMat: 'steel', end: 'remove' } });
  const cy = sim.line.add({ preset: 'cyl', pos: [0, 1500, 300] });
  if (!withSensors) return { conv };
  const add = (preset, pos, params) => sim.line.add({ preset, on: conv.id, ...(pos ? { pos } : {}), ...(params ? { params } : {}) }).id;
  const ids = {
    eye: add('eye', [-1200, 0, 0]),
    ind: add('ind18', [-1000, 0, 0]),
    ncInd: add('ind18', [-900, 0, 0], { out: 'nc' }),
    laserTri: add('laserTri', [-800, 0, 0]),
    laserTof: add('laserTof', [-600, 0, 0]),
    ultra: add('ultra30', [-400, 0, 0]),
    color: add('colorS', [-200, 0, 0]),
    limit: add('limit', [0, 0, 0]),
    encoder: add('encoder', null),
    curtain: add('curtain', [400, 0, 0], { Hc: 2000, pitch: 5 }),
    hidden: add('cap30', [600, 0, 0], { show: 0 }),
    reed: sim.line.add({ preset: 'reed', on: cy.id }).id,
  };
  return { conv, ids };
}

// ======== the visuals, step by step
const { conv, ids } = buildLine(true);
{
  const R = id => W().rt.get(id), st = id => W().sens.get(id);
  const curt = R(ids.curtain).mov.beam;
  ok(curt.geometry.attributes.position.count === 800, `the 2000 mm curtain at pitch 5 is capped at 400 beams (${curt.geometry.attributes.position.count / 2})`);
  const it = id => S.doc.items.find(i => i.id === id);
  const bad = { led: [], beam: [], spot: [], rod: [], wheel: [], lever: [], hidden: [] };
  const seen = { ledOn: new Set(), det: new Set(), spot: 0, lever: 0 };
  let onMat = null, offMat = null;
  const v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let k = 0; k < 12 * 60; k++) {
    sim.run.step(1);
    for (const [name, id] of Object.entries(ids)) {
      const r = R(id), s = st(id), m = r.mov, p = it(id).p;
      if (!s) continue;
      if (m.led) {
        const mat = m.led.material, emissive = mat.emissive ? mat.emissive.getHex() : 0;
        if (s.on) { onMat = onMat || mat; seen.ledOn.add(name); if (mat !== onMat || emissive !== 0xffb020) bad.led.push(`${name} ON @${k}`); }
        else { offMat = offMat || mat; if (mat !== offMat || mat === onMat) bad.led.push(`${name} OFF @${k}`); }
      }
      if (m.beam && p.kind !== 'laser' && p.kind !== 'encoder') {
        if (s.det) seen.det.add(name);
        if (m.beam.material.color.getHex() !== (s.det ? BEAM.blocked : BEAM.clear)) bad.beam.push(`${name} @${k}`);
      }
      if (m.spot) {
        // the measured point: lens + value along the axis, in the line frame
        if (s.value == null) { if (m.spot.visible) bad.spot.push(`${name} visible with no value @${k}`); }
        else {
          seen.spot++;
          const ax = lensAxis(p); r.g.updateMatrixWorld(true);
          v.set(ax.a[0] + ax.u[0] * s.value, ax.a[1] + ax.u[1] * s.value, ax.a[2] + ax.u[2] * s.value).applyMatrix4(r.g.matrixWorld);
          m.spot.getWorldPosition(q);
          if (!m.spot.visible || q.distanceTo(v) > 0.6) bad.spot.push(`${name} @${k}: spot ${q.distanceTo(v).toFixed(2)} mm from the hit`);
          if (Math.abs(m.beam.scale.y - s.value) > 1e-6 || m.beam.material.color.getHex() === BEAM.clear) bad.rod.push(`${name} rod ${m.beam.scale.y} for ${s.value}`);
        }
      }
      if (m.wheel) {
        const R0 = m.wheel.userData.R, trav = Math.abs(m.wheel.rotation.y) * R0;
        if (Math.abs(trav - s.position) > 0.2) bad.wheel.push(`@${k}: ${trav.toFixed(1)} vs ${s.position}`);
      }
      if (m.lever) { if (s.det) seen.lever++; if (m.lever.rotation.x !== (s.det ? m.lever.userData.turn : 0)) bad.lever.push(`@${k}`); }
      if (name === 'hidden' && m.beam.visible) bad.hidden.push(`@${k}`);
    }
  }
  const sum = o => Object.entries(o).filter(([, a]) => a.length).map(([k, a]) => `${k}: ${a.length} (${a.slice(0, 3).join(', ')})`).join(' | ');
  ok(!bad.led.length && onMat && offMat && onMat !== offMat && seen.ledOn.has('ncInd') && seen.ledOn.has('ind') && seen.ledOn.has('reed'), `every LED wears the one shared ON material exactly while its output is ON, the OFF one otherwise (NC included; ON seen on ${[...seen.ledOn].join(', ')}) · ${sum({ led: bad.led })}`);
  ok(!bad.beam.length && ['eye', 'ind', 'ultra', 'curtain', 'limit', 'color', 'hidden'].every(n => seen.det.has(n)), `beams and zones are red exactly while their sensor detects (seen detecting: ${[...seen.det].join(', ')}) · ${sum({ beam: bad.beam })}`);
  ok(!bad.spot.length && !bad.rod.length && seen.spot > 100, `a laser's spot sits on what it measures and its rod is as long as the value, red (${seen.spot} checks) · ${sum({ spot: bad.spot, rod: bad.rod })}`);
  ok(!bad.wheel.length && Math.abs(R(ids.encoder).mov.wheel.rotation.y) > 1, `the encoder wheel has turned by belt travel / radius at every step (${R(ids.encoder).mov.wheel.rotation.y.toFixed(2)} rad after 72 s) · ${sum({ wheel: bad.wheel })}`);
  ok(!bad.lever.length && seen.lever > 0, `the limit switch lever is turned exactly while a product presses it (${seen.lever} steps) · ${sum({ lever: bad.lever })}`);
  ok(!bad.hidden.length, 'Show beam No: the zone stays hidden through the run');
  // the curtain: one LineSegments whose colour is set, never rebuilt
  ok(R(ids.curtain).mov.beam === curt, 'the curtain kept its one LineSegments through the run');
  sim.run.reset();
}

// ======== 600 s: no material or geometry made per step by the sensors; finite; time
{
  // three's ids are module counters: read the page's own through a material it can make
  const matId = () => { let o = null; [...W().rt.values()][0].g.traverse(x => { if (!o && x.isMesh && x.material && !Array.isArray(x.material)) o = x; }); const m = new o.material.constructor(); const id = m.id; m.dispose(); return id; };
  const geoId = () => { let o = null; [...W().rt.values()][0].g.traverse(x => { if (!o && x.isMesh && x.geometry) o = x; }); const g = new o.geometry.constructor(); const id = g.id; g.dispose(); return id; };
  const measure = async () => {
    sim.run.reset(); sim.run.step(1);
    const m0 = matId(), g0 = geoId(), t0 = Date.now();
    sim.run.advance(600);
    const ms = Date.now() - t0, m1 = matId(), g1 = geoId(), fed = sim.run.stats().fed;
    return { ms, mats: m1 - m0 - 1, geos: g1 - g0 - 1, fed };
  };
  const withS = await measure();
  // finite geometry and transforms of every sensor after the run
  const nan = [];
  for (const [name, id] of Object.entries(ids)) {
    const r = W().rt.get(id); r.g.updateMatrixWorld(true);
    r.g.traverse(o => {
      if (![...o.matrixWorld.elements].every(Number.isFinite)) nan.push(`${name}: ${o.type} matrix`);
      const a = o.geometry && o.geometry.attributes.position; if (a && !a.array.every(Number.isFinite)) nan.push(`${name}: ${o.type} geometry`);
    });
  }
  const rows = sim.run.stats().sensors;
  ok(!nan.length && rows.every(x => x.value == null || (typeof x.value === 'string') || Number.isFinite(x.value)), 'after 600 s every sensor\'s geometry and pose is finite, every value finite · ' + nan.slice(0, 4).join(', '));
  ok(Math.abs(rows.find(x => x.id === ids.encoder).count - 900) <= 1, `the encoder gave a pulse every 100 mm for 600 s (${rows.find(x => x.id === ids.encoder).count})`);
  sim.run.reset();
  buildLine(false);
  const bare = await measure();
  ok(withS.mats <= bare.mats && withS.geos <= bare.geos, `600 s with 12 sensors (a 400-beam curtain among them) make no more materials or geometries than the line without them (materials ${withS.mats} vs ${bare.mats}, geometries ${withS.geos} vs ${bare.geos}; ${withS.fed} vs ${bare.fed} products fed)`);
  ok(withS.ms < 240000, `600 s simulated with 12 sensors in ${withS.ms} ms (the line without them ${bare.ms} ms; ui95's budget 240 000 ms)`);
  ok(withS.ms - bare.ms < 20000, `the 12 sensors add under 20 s of computing to 600 s of line (${withS.ms - bare.ms} ms)`);
  sim.run.reset();
}
P.end();
