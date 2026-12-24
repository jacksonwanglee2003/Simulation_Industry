// Assembly round 3 core on Node: Exploded View steps, saved Positions and the Bill of Materials
// (src/document/asm-extra.js): cleaning for files, offsets step by step, rigid sub-assemblies explode as
// one, positions applied, BOM modes and CSV quoting.
import { addExplodeStep, applyPosition, bomCSV, bomRows, delExplodeStep, delPosition, explodeIds, explodeOffsets, fixExplode, fixPositions, savePosition } from '../src/document/asm-extra.js';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const it = (id, name, o = {}) => ({ id, type: 'cad', name, src: o.src || 'k' + name, body: 0, pos: [0, 0, 0], rot: [0, 0, 0], ...o });
const doc = { items: [it('a', 'Plate'), it('b', 'Bolt', { src: 'kb' }), it('c', 'Bolt 2', { src: 'kb' }), it('d', 'Nut', { sub: 'S' }), it('e', 'Washer', { sub: 'S' }), it('f', 'Nut 2', { src: 'kNut', sub: 'T' }), it('g', 'Washer 2', { src: 'kWasher', sub: 'T' })],
  subs: [{ id: 'S', name: 'Fastener, "M6"', flex: 0, file: 'fast.asm.json', locks: {} }, { id: 'T', name: 'Fastener, "M6"', flex: 0, locks: {} }], mates: [] };

// ---- explode steps
ok(explodeIds(doc, ['d']).sort().join() === 'd,e' && explodeIds(doc, ['a', 'zz']).join() === 'a', 'a component of a rigid sub-assembly brings the whole sub-assembly; unknown ids are left out');
const s1 = addExplodeStep(doc, { ids: ['b'], dir: [0, 0, 2], dist: 50 }), s2 = addExplodeStep(doc, { ids: ['b', 'f'], dir: [1, 0, 0], dist: -20 });
ok(s1 && s1.dir.join() === '0,0,1' && s2.ids.sort().join() === 'b,f,g', 'steps keep a unit direction and the ids they move');
let off = explodeOffsets(doc);
ok(off.get('b').join() === '-20,0,50' && off.get('f').join() === '-20,0,0' && !off.has('a'), 'offsets add up step after step · b ' + off.get('b'));
ok(explodeOffsets(doc, 1).get('b').join() === '0,0,50' && !explodeOffsets(doc, 1).has('f'), 'the view after the first step only');
doc.items[1].sup = 1; ok(!explodeOffsets(doc).has('b'), 'a suppressed component is not moved'); delete doc.items[1].sup;
ok(!addExplodeStep(doc, { ids: [], dir: [1, 0, 0], dist: 5 }) && !addExplodeStep(doc, { ids: ['a'], dir: [0, 0, 0], dist: 5 }), 'no components or no direction: no step');
const fx = fixExplode({ steps: [...doc.explode.steps, { ids: ['gone'], dir: [1, 0, 0], dist: 3 }, { ids: ['a'], dir: [0, 0, 0] }, null, { ids: ['a', 'a'], dir: ['1', 0, 0], dist: 'x' }] }, doc.items);
ok(fx.steps.length === 3 && fx.steps[2].ids.join() === 'a' && fx.steps[2].dist === 0 && fixExplode({ steps: 'no' }, doc.items) === null && fixExplode(null, doc.items) === null, 'fixExplode keeps the steps on components the file has, drops the rest');
delExplodeStep(doc, s1.id); delExplodeStep(doc, s2.id); ok(!doc.explode, 'deleting every step leaves no exploded view');

// ---- positions
doc.items[0].pos = [10, 0, 0]; const p1 = savePosition(doc, 'Home'); doc.items[0].pos = [99, 5, 0]; doc.items[0].rot = [0, 0, 45];
const p2 = savePosition(doc, '');
ok(p1.name === 'Home' && p2.name === 'Position2' && p1.poses.a.join() === '10,0,0,0,0,0', 'two positions: Home and Position2');
ok(applyPosition(doc, p1.id) === 1 && doc.items[0].pos.join() === '10,0,0' && doc.items[0].rot.join() === '0,0,0' && applyPosition(doc, 'nope') === -1, 'going to Home moves the plate back; an unknown position does nothing');
const fp = fixPositions([...doc.positions, { name: 'bad', poses: { a: [1, 2, 'x', 0, 0, 0], zz: [0, 0, 0, 0, 0, 0] } }, 7], doc.items);
ok(fp.length === 2 && fp[0].poses.a.length === 6, 'fixPositions keeps whole poses of components the file has');
delPosition(doc, p1.id); delPosition(doc, p2.id); ok(!doc.positions, 'delete');

// ---- BOM
const info = x => ({ name: x.name.replace(/ \d+$/, ''), file: x.src === 'kb' ? 'bolt.step' : '' });
let rows = bomRows(doc, 'parts', info);
ok(rows.map(r => r.no + ':' + r.name + '×' + r.qty).join() === '1:Plate×1,2:Bolt×2,3:Nut×2,4:Washer×2', 'Parts only: one line per part source (the copies of the bolt are one line) · ' + rows.map(r => r.name + '×' + r.qty).join());
rows = bomRows(doc, 'top', info);
ok(rows.map(r => r.no + ':' + r.name + '×' + r.qty).join() === '1:Plate×1,2:Bolt×2,3:Fastener, "M6"×2', 'Top-level only: the two sub-assemblies named alike are one line ×2');
rows = bomRows(doc, 'indented', info);
ok(rows.map(r => r.no).join() === '1,2,3,3.1,3.2' && rows[3].level === 1, 'Indented: the parts of one sub-assembly under it (3.1, 3.2)');
const csv = bomCSV(rows).split('\r\n');
ok(csv[3] === '3,"Fastener, ""M6""",2,fast.asm.json,Sub-assembly' && csv[4] === '3.1,  Nut,1,,Part' && csv.at(-1) === '', 'CSV: quotes a name with a comma and quotes, indents the parts under a sub-assembly · ' + csv[3]);
