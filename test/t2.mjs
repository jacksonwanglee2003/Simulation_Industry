import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { demoDoc } from '../src/equipment/sample-line.js';
import { newItem } from '../src/equipment/catalog.js';
import { solveMates, residual, lockRel, fixMates } from '../src/mates/solver.js';
import { featWorld, featFromHit } from '../src/mates/features.js';
import { mover } from '../src/mates/geometry.js';
const ok=(c,m)=>{ if(!c){console.error('FAIL',m);process.exitCode=1} else console.log('ok',m) };
const V=THREE.Vector3;
// demo mates hold
const w=new World(new THREE.Scene()); w.doc=demoDoc(); w.rebuild();
let r=solveMates(w,w.doc); ok(Object.values(r).every(x=>x.ok),'demo mates hold '+JSON.stringify(r));
ok(w.doc.items.filter(i=>i.fixed).length===4,'demo has 4 fixed');
// product floating above a conveyor, mate bottom to belt top
const W=new World(new THREE.Scene()); const cv=newItem('conveyor'); cv.fixed=1; const pr=newItem('product'); pr.pos=[100,40,1200]; pr.rot=[10,5,30];
W.doc={items:[cv,pr],mates:[{id:'x',t:'coin',s:-1,a:{id:pr.id,auto:'down'},b:{id:cv.id,auto:'up',grp:'belt'}}]}; W.rebuild();
ok(mover(W,W.doc.mates[0])==='a','mover is product');
r=solveMates(W,W.doc); ok(r.x.ok,'coin product->belt '+JSON.stringify(r.x));
const v=new V(); W.rt.get(pr.id).g.getWorldPosition(v); ok(Math.abs(v.z-cv.p.H)<0.2,'product sits on belt top z='+v.z.toFixed(2)+' pos '+pr.pos+' rot '+pr.rot);
ok(Math.abs(pr.rot[0])<0.01&&Math.abs(pr.rot[1])<0.01,'tilt removed, yaw kept '+pr.rot);
// distance
W.doc.mates[0].t='dist'; W.doc.mates[0].v=50; W.rebuild(); r=solveMates(W,W.doc); W.rt.get(pr.id).g.getWorldPosition(v); ok(r.x.ok&&Math.abs(v.z-cv.p.H-50)<0.2,'distance 50 z='+v.z.toFixed(2));
// swap: product fixed, conveyor moves
W.doc.mates[0].t='coin'; pr.fixed=1; cv.fixed=0; cv.pos=[0,0,0]; pr.pos=[0,0,1500]; pr.rot=[0,0,0]; W.rebuild(); ok(mover(W,W.doc.mates[0])==='b','mover swaps to conveyor');
r=solveMates(W,W.doc); W.rt.get(cv.id).g.getWorldPosition(v); ok(r.x.ok&&Math.abs(v.z-(1500-cv.p.H))<0.2,'conveyor moved up under product z='+v.z.toFixed(1));
// both fixed -> error
cv.fixed=1; cv.pos=[0,0,0]; W.rebuild(); r=solveMates(W,W.doc); ok(!r.x.ok&&r.x.why==='fixed','both fixed reports error');
// concentric axes: can on rotary table
const W2=new World(new THREE.Scene()); const rt=newItem('rotary'); rt.fixed=1; const can=newItem('product',{p:{shape:'cyl',L:80,H:120}}); can.pos=[300,-200,500]; can.rot=[20,0,0];
W2.doc={items:[rt,can],mates:[]}; W2.rebuild();
const canMesh=W2.rt.get(can.id).own[0], plate=W2.rt.get(rt.id).own.find(m=>m.userData.grp==='plate');
const fa={id:can.id,mi:0,k:'axis',n:[0,1,0]}, fb={id:rt.id,mi:W2.rt.get(rt.id).own.indexOf(plate),k:'axis',n:[0,1,0]};
W2.doc.mates.push({id:'c',t:'conc',s:1,a:fa,b:fb},{id:'d',t:'coin',s:-1,a:{id:can.id,auto:'down'},b:{id:rt.id,auto:'up',grp:'plate'}});
r=solveMates(W2,W2.doc); W2.rt.get(can.id).g.getWorldPosition(v); ok(r.c.ok&&r.d.ok,'concentric + coincident hold '+JSON.stringify(r)); ok(Math.hypot(v.x,v.y)<0.2&&Math.abs(v.z-rt.p.H)<0.2,'can centred on table '+v.toArray().map(x=>x.toFixed(2)));
// perpendicular / angle plane-plane
const W3=new World(new THREE.Scene()); const b1=newItem('base'); b1.fixed=1; const p2=newItem('product'); p2.pos=[0,0,1000]; p2.rot=[13,7,22];
W3.doc={items:[b1,p2],mates:[{id:'p',t:'angle',v:30,s:1,a:{id:p2.id,mi:0,k:'plane',n:[0,0,1]},b:{id:b1.id,auto:'up',grp:'top'}}]}; W3.rebuild();
r=solveMates(W3,W3.doc); const n=featWorld(W3,W3.doc.mates[0].a).n; ok(r.p.ok&&Math.abs(Math.acos(n.z)*180/Math.PI-30)<0.2,'angle 30 holds '+(Math.acos(n.z)*180/Math.PI).toFixed(2));
W3.doc.mates[0].t='perp'; r=solveMates(W3,W3.doc); ok(r.p.ok&&Math.abs(featWorld(W3,W3.doc.mates[0].a).n.z)<0.003,'perpendicular holds');
// lock
const W4=new World(new THREE.Scene()); const l1=newItem('linear'); const cam=newItem('camera'); cam.pos=[0,300,900];
W4.doc={items:[l1,cam],mates:[{id:'L',t:'lock',s:1,a:{id:cam.id,mi:0,k:'plane',n:[0,0,1]},b:{id:l1.id,auto:'up',grp:'car'}}]}; W4.rebuild();
W4.doc.mates[0].rel=lockRel(W4,W4.doc.mates[0]); l1.pos=[200,0,0]; l1.rot=[0,0,90]; W4.rebuild(); r=solveMates(W4,W4.doc); W4.rt.get(cam.id).g.getWorldPosition(v);
ok(r.L.ok&&Math.abs(v.x-(200-300))<0.3&&Math.abs(v.y)<0.3,'lock follows base move '+v.toArray().map(x=>x.toFixed(1)));
// fixMates drops broken
ok(fixMates([{t:'coin',a:{id:'zz',auto:'up'},b:{id:cv.id,auto:'up'}},{t:'nope'}],new Set([cv.id])).length===0,'fixMates drops bad');
// conveyor: fixed product holds and blocks
const W5=new World(new THREE.Scene()); const c5=newItem('conveyor'); const pA=newItem('product'); const pB=newItem('product');
W5.doc={items:[c5,pA,pB],mates:[]}; pA.parent={id:c5.id,mount:'belt'}; pA.pos=[200,0,0]; pA.fixed=1; pB.parent={id:c5.id,mount:'belt'}; pB.pos=[-500,0,0]; W5.rebuild();
for(let k=0;k<600;k++) W5.step(1/60);
ok(pA.pos[0]===200,'fixed product stays on belt'); ok(Math.abs(pB.pos[0]-(200-60-2-60))<0.5,'next product stops behind it '+pB.pos[0]);
// body mount survives rebuild
const W6=new World(new THREE.Scene()); const c6=newItem('conveyor'); const p6=newItem('product'); p6.pos=[0,500,300]; W6.doc={items:[c6,p6]}; W6.rebuild(); W6.reparent(p6,c6.id,'body'); W6.rebuild();
ok(p6.parent.mount==='body'&&Math.abs(p6.pos[1]-500)<0.01,'body mount kept '+JSON.stringify(p6.parent));
