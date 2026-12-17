import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { demoDoc } from '../src/equipment/sample-line.js';
import { TYPES, PRESETS, newItem } from '../src/equipment/catalog.js';
import { prof, recip, linearPos, rotaryAngle } from '../src/simulation/kinematics.js';
const ok=(c,m)=>{ if(!c){console.error('FAIL',m);process.exitCode=1} else console.log('ok',m) };
// kin
const m=prof(600,250,1000); ok(Math.abs(m.p(m.T)-600)<1e-6,'prof end '+m.T.toFixed(3));
ok(Math.abs(prof(10,250,1000).p(prof(10,250,1000).T)-10)<1e-6,'prof triangular');
let mx=-1e9,mn=1e9; for(let t=0;t<20;t+=0.01){const x=recip(t,-250,250,250,1000,.5,.5,0,'recip');mx=Math.max(mx,x);mn=Math.min(mn,x)} ok(Math.abs(mx-250)<1e-6&&Math.abs(mn+250)<1e-6,'recip range');
const rp={mode:'index',step:90,w:120,acc:480,dwell:1.5,dir:1,A:0,delay:0}; ok(Math.abs(rotaryAngle(rp,2.5)-90)<1e-6,'index after 1 cycle '+rotaryAngle(rp,2.5));
// world
const scene=new THREE.Scene(); const w=new World(scene); w.doc=demoDoc(); w.rebuild();
ok(w.rt.size===w.doc.items.length,'built '+w.rt.size);
const cam=w.doc.items.find(i=>i.type==='camera'); const v=new THREE.Vector3(); w.rt.get(cam.id).g.getWorldPosition(v); console.log('camera world',v.toArray().map(Math.round));
const types=Object.keys(TYPES); for(const t of types){const W2=new World(); W2.doc={items:[newItem(t)]}; W2.rebuild(); ok(W2.rt.size===1,'type '+t)}
for(const p of PRESETS) ok(TYPES[p.type],'preset '+p.id);
// simulate 60 s
let nan=false; const dt=1/60; const counts={};
for(let k=0;k<60*60;k++){ w.step(dt); for(const it of w.doc.items){ if(it.pos.some(x=>!Number.isFinite(x))) nan=true } }
for(const e of w.events){counts[e.kind]=(counts[e.kind]||0)+1}
ok(!nan,'no NaN'); console.log('events',counts,'items now',w.doc.items.length, 't',w.t.toFixed(2));
const prods=w.doc.items.filter(i=>i.type==='product'); console.log(prods.map(p=>p.name+'@'+w.item(p.parent.id).name+':'+p.pos.map(x=>Math.round(x)).join(',')).join('\n'));
// overlap check on each conveyor
for(const c of w.doc.items.filter(i=>i.type==='conveyor')){ const ps=w.children(c.id).map(p=>p.pos[0]).sort((a,b)=>a-b); for(let i=1;i<ps.length;i++) ok(ps[i]-ps[i-1]>=119,'gap on '+c.name+' '+(ps[i]-ps[i-1]).toFixed(1)); }
// rotary overlap
const rot=w.doc.items.find(i=>i.type==='rotary'); const rp2=w.children(rot.id).map(p=>{w.rt.get(p.id).g.getWorldPosition(v);return [v.x,v.y]});
for(let i=0;i<rp2.length;i++)for(let j=i+1;j<rp2.length;j++) ok(Math.hypot(rp2[i][0]-rp2[j][0],rp2[i][1]-rp2[j][1])>100,'rotary spacing');
// reparent keep world
const W3=new World(); const b=newItem('base'); const pr=newItem('product'); pr.pos=[100,50,700]; W3.doc={items:[b,pr]}; W3.rebuild();
W3.reparent(pr,b.id); ok(Math.abs(pr.pos[2])<0.2 && pr.pos[0]===100,'reparent keeps world '+pr.pos);
