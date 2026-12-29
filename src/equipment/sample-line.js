// The sample production line shown on first start.
import { TYPES, newItem } from './catalog.js';

export function demoDoc() {
  const items = [];
  const add = (type, o, pos, rot, parent) => {
    const it = newItem(type, o); it.pos = pos; it.rot = rot || [0, 0, 0];
    if (parent) it.parent = { id: parent.id, mount: TYPES[parent.type].mount };
    items.push(it); return it;
  };
  const c1 = add('conveyor', { name: 'Infeed Conveyor', brand: 'Bosch Rexroth', model: 'VarioFlow', p: { L: 1600, W: 300, H: 800, v: 200, feed: 2.5 } }, [-1100, 0, 0]);
  const c2 = add('conveyor', { name: 'Inspection Conveyor', p: { L: 1600, W: 300, H: 800, v: 150 } }, [500, 0, 0]);
  const tbl = add('base', { name: 'Rotary Table Base', p: { L: 600, W: 600, H: 600 } }, [1580, 0, 0]);
  const rt = add('rotary', { name: 'Indexing Rotary Table', brand: 'Tünkers', model: 'RT-500', p: { D: 500, H: 180, mode: 'index', w: 120, acc: 480, step: 90, dwell: 1.5, out: 270 } }, [0, 0, 0], null, tbl);
  const post = add('post', { name: 'Camera Post', p: { S: 80, H: 980 } }, [500, -330, 0]);
  const ax = add('linear', { name: 'X Scan Axis', brand: 'HIWIN', model: 'KK8610', p: { L: 1000, Lc: 160, W: 100, Hb: 70, A: -350, B: 350, v: 300, acc: 1500, dA: 0.3, dB: 0.3 } }, [0, 0, 0], null, post);
  const az = add('linear', { name: 'Z Focus Axis', brand: 'HIWIN', model: 'KK6005', p: { orient: 'v', L: 400, Lc: 160, W: 80, Hb: 60, A: 0, B: 60, v: 80, acc: 400, dA: 1, dB: 1 } }, [0, 0, 0], [0, 0, 180], ax);
  const arm = add('arm', { name: 'Camera Bracket', p: { L: 60, W: 300, H: 20 } }, [0, -150, -20], null, az);
  add('camera', { name: 'Inspection Camera', brand: 'Basler', model: 'a2A1920-51gm', p: { wd: 300, fw: 200, fh: 150, show: 1, bw: 29, bh: 29, bl: 55.5 } }, [0, -120, -20], null, arm);
  for (const x of [c1, c2, tbl, post]) x.fixed = 1;
  const mates = [
    { id: 'm1', t: 'coin', s: -1, a: { id: rt.id, auto: 'down' }, b: { id: tbl.id, auto: 'up', grp: 'top' } },
    { id: 'm2', t: 'coin', s: -1, a: { id: ax.id, auto: 'down' }, b: { id: post.id, auto: 'up', grp: 'top' } },
  ];
  return { app: 'vsim3d', v: 2, title: 'Sample line: infeed, inspection, rotary table', items, mates };
}
