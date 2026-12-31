// Agent B (implementer), round 10 fix 4, UI + API:
// - R10-16 a conveyor's SPEED is an analog output (line needs, the I/O Tags tab's class and address field, Assign
//   all, CSV) only when an AC motor on an inverter drives it. Drive set: a simulation setpoint (the belt runs at it,
//   no PLC class, no warning); a direct-on-line AC motor, a stepper or a servo: no AQ, SPEED ignored with a warning
//   in the problems; on an inverter the belt runs at SPEED up to its speed at 120 Hz and the motor's RPM follows.
// - R10-17 renaming one tag pins every other tag (PE2 and PE3 stay when PE1 becomes PE9), in one Undo step, also
//   through the I/O Tags tab and across save and open; a line without a program is saved byte-identical.
import { simPage } from './lib/sim-page.mjs';
import { acData } from '../src/equipment/drives.js';

const P = await simPage(), { ok, sim, S, A, d } = P;
const J = x => JSON.stringify(x);
const $ = s => d.querySelector(s);
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const probs = () => sim.seq.check().flatMap(x => x.problems).map(p => `${p.level}:${p.msg}`).filter(p => /SPEED/.test(p));
// belt travel in 1 s once the program runs (the first scan comes after the first step of the belt)
const per1s = async id => { await sim.run.advance(1); const b = A.world.belt.get(id); await sim.run.advance(1); return A.world.belt.get(id) - b; };
const cvSpeed = id => sim.run.equipment().conveyors.find(x => x.id === id).speed;
const prog = speed => `PROGRAM AUTO
SEQUENCE SEQ1 "Belt"
  STEP S0 INITIAL
    N CV1.RUN
    SET CV1.SPEED := ${speed}
END_SEQUENCE
`;

// ======== R10-16: Drive set → no AQ, the I/O check fits, SPEED still sets the belt speed in the simulation
{
  sim.app.new({ title: 'fix4 set' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0] }); sim.line.add({ preset: 'eye', on: C.id });
  const pl = sim.line.add({ preset: 'plcC', pos: [0, -2000, 0] });
  const io = sim.line.get(pl.id).io;
  ok(io.line.aq === 0 && io.ok && io.line.dq === 1, 'Drive set: the line needs no analog output (DQ 1: RUN), the compact PLC fits · ' + J(io));
  sim.seq.setText(prog(400));
  ok(!probs().length, 'SET CV1.SPEED on a Drive set conveyor: no problem (a simulation setpoint) · ' + J(probs()));
  const a = sim.io.assign({ all: true });
  ok(a.aq === 0 && sim.io.get('CV1.SPEED').addr === null && sim.io.get('CV1.RUN').addr === 'Q0.0', 'Assign all: CV1.SPEED gets no address (no AQ class), CV1.RUN Q0.0 · ' + J(a));
  $('#bProg').click(); $('#dock [data-dtab="io"]').click();
  const tr = $('#ioTbl tr[data-key="CV1.SPEED"]');
  ok(tr && !tr.querySelector('[data-io="addr"]') && $('#ioTbl tr[data-key="CV1.RUN"] [data-io="addr"]').placeholder === 'DQ', 'I/O Tags: CV1.SPEED has no address field (no PLC class); CV1.RUN shows DQ');
  ok(sim.io.setAddr('CV1.SPEED', 'QW80').addr === 'QW80' && sim.io.assign({ all: true }).aq === 0 && sim.io.get('CV1.SPEED').addr === 'QW80', 'an address typed on it is kept by Assign all, not counted');
  ok(/\nCV1,QW80,SPEED,/.test(sim.io.exportCsv()), 'CSV lists CV1.SPEED with the typed address');
  const v = await per1s(C.id);
  ok(near(v, 400, 1e-6) && cvSpeed(C.id) === 400, 'the belt runs at SPEED 400 (a simulation setpoint): 400 mm in 1 s; run.equipment speed 400 · ' + v);
  sim.run.reset();
}

// ======== R10-16: an AC motor direct on line → no AQ, SPEED ignored with a warning
let C, m, g, pl;
{
  sim.app.new({ title: 'fix4 motor' });
  C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 6000, drive: 'motor', drum: 100 } });
  m = sim.line.add({ preset: 'acm075', on: C.id }); g = sim.line.add({ preset: 'gbPl10', on: m.id });
  pl = sim.line.add({ preset: 'plcC', pos: [0, -2000, 0] });
  const io = sim.line.get(pl.id).io;
  ok(io.line.aq === 0 && io.ok, 'a direct-on-line AC motor: no analog output, the I/O fits · ' + J(io.line));
  sim.seq.setText(prog(100));
  const pr = probs();
  ok(pr.some(p => /^warn:.*CV1: SPEED is ignored: its AC motor runs direct on line/.test(p)), 'SET CV1.SPEED on a DOL belt warns: SPEED is ignored, direct on line · ' + J(pr));
  const v0 = sim.line.get(C.id).drive.speed;
  const v = await per1s(C.id);
  ok(near(v, v0, 0.01) && near(cvSpeed(C.id), v0, 0.01), 'the belt keeps its motor speed (' + v0 + ' mm/s) · ' + v);
  sim.run.reset();
  // a stepper or a servo: a pulse train (HS), no AQ, SPEED ignored
  sim.line.update(m.id, { params: { kind: 'step' } });
  const io2 = sim.line.get(pl.id).io;
  ok(io2.line.aq === 0 && io2.line.hs === 1 && probs().some(p => /SPEED is ignored: a stepper runs at the pulse rate/.test(p)), 'a stepper: HS 1, no AQ, SPEED ignored (warning) · ' + J(io2.line));
  sim.line.update(m.id, { params: { kind: 'ac' } });
}

// ======== R10-16: on an inverter → AQ, Assign all gives QW64, the belt runs at SPEED up to 120 Hz
{
  sim.line.update(m.id, { params: { vfd: 1, fo: 50 } });
  const io = sim.line.get(pl.id).io;
  ok(io.line.aq === 1 && !io.ok && J(io.short) === J(['aq']), 'an AC motor on an inverter: AQ 1 (the speed reference), the compact PLC is short of analog outputs · ' + J(io));
  ok(!probs().some(p => /SPEED/.test(p)), 'no SPEED warning on an inverter · ' + J(probs()));
  const a = sim.io.assign({ all: true });
  ok(a.aq === 1 && sim.io.get('CV1.SPEED').addr === 'QW64', 'Assign all: CV1.SPEED QW64 · ' + J(a));
  A.progDock.refreshProg && A.progDock.refreshProg();
  $('#dock [data-dtab="seq"]').click(); $('#dock [data-dtab="io"]').click();
  const f = $('#ioTbl tr[data-key="CV1.SPEED"] [data-io="addr"]');
  ok(f && f.placeholder === 'AQ' && f.value === 'QW64', 'I/O Tags: CV1.SPEED has an AQ address field with QW64');
  const dr = sim.line.get(C.id).drive, top = dr.speed * acData({ ...sim.line.get(m.id).params, fo: 120 }).rpm / dr.motorRpm;
  const v = await per1s(C.id);
  ok(near(v, 100, 1e-6) && cvSpeed(C.id) === 100, 'SPEED 100 on an inverter: the belt travels 100 mm in 1 s · ' + v);
  const mo = sim.run.equipment().motors.find(x => x.id === m.id);
  ok(mo && near(mo.rpm, 100 * 60 / (Math.PI * 100) * 10, 0.01), 'the motor turns at the speed the inverter gives the belt: 100 mm/s on a Ø100 drum × 10:1 = ' + (100 * 60 / Math.PI / 100 * 10).toFixed(2) + ' rpm · ' + (mo && mo.rpm));
  sim.run.reset();
  sim.seq.setText(prog(5000));
  const v2 = await per1s(C.id);
  ok(near(cvSpeed(C.id), top, 0.01) && near(v2, top, 0.01) && top < 5000, 'SPEED 5000: held to the belt speed at 120 Hz (' + top.toFixed(1) + ' mm/s) · ' + v2);
  sim.run.reset();
  ok(sim.run.equipment().conveyors.find(x => x.id === C.id).speed === dr.speed && near(sim.line.get(C.id).drive.speed, dr.speed), 'after Reset: the belt is back at its inverter speed (' + dr.speed + ' mm/s)');
  // Help and conventions
  const t = sim.help.topic('control').text, p = sim.help.topic('program').text;
  ok(/qua biến tần kéo/.test(t) && /SPEED: đặt tốc độ/.test(t) && /chuỗi xung \(HS\), không có AQ/.test(t), 'Help control: AQ only on an inverter; DOL, stepper and servo: no AQ');
  ok(/setpoint của mô phỏng/.test(p) && /SPEED bị bỏ qua/.test(p) && /PE2, PE3 giữ nguyên/.test(p), 'Help program: SPEED per drive, and a rename keeps the other tags');
}

// ======== R10-17: a rename pins every other tag, one Undo step
const eyes = () => S.doc.items.filter(i => i.type === 'sensor').map(i => sim.io.list({ item: i.id })[0].tag).join(' ');
{
  sim.app.new({ title: 'fix4 tags' });
  const c = sim.line.add({ preset: 'conv' }), e = [0, 1, 2].map(i => sim.line.add({ preset: 'eye', on: c.id, pos: [-300 + 200 * i, 0, 0] }));
  const before = sim.app.getDocument(), bj = J(before);
  ok(!('prog' in before), 'a line without a program has no prog key');
  sim.app.loadDocument(before);
  ok(J(sim.app.getDocument()) === bj, 'a line without a program: save → open → save byte-identical');
  const r = sim.io.rename(e[0].id, 'PE9');
  ok(r.tag === 'PE9' && eyes() === 'PE9 PE2 PE3', 'rename PE1 → PE9: PE2 and PE3 stay (not renumbered) · ' + eyes());
  sim.app.undo();
  ok(eyes() === 'PE1 PE2 PE3' && J(sim.app.getDocument()) === bj, 'one Undo: PE1 PE2 PE3 again and the document exactly as before (no prog) · ' + eyes());
  sim.app.redo();
  ok(eyes() === 'PE9 PE2 PE3', 'Redo: PE9 PE2 PE3 · ' + eyes());
  // save and open, then a new eye takes the first free number and the others stay
  sim.app.loadDocument(sim.app.getDocument());
  ok(eyes() === 'PE9 PE2 PE3', 'kept through save and open · ' + eyes());
  sim.line.add({ preset: 'eye', on: c.id, pos: [500, 0, 0] });
  ok(eyes() === 'PE9 PE2 PE3 PE1', 'a new eye takes PE1 (the first free number), the others stay · ' + eyes());
  sim.line.remove(e[1].id);
  ok(eyes() === 'PE9 PE3 PE1', 'deleting PE2 renumbers nothing · ' + eyes());
}
{
  // through the I/O Tags tab: rename the middle eye
  sim.app.new({ title: 'fix4 tags ui' });
  const c = sim.line.add({ preset: 'conv' });
  for (let i = 0; i < 3; i++) sim.line.add({ preset: 'eye', on: c.id, pos: [-300 + 200 * i, 0, 0] });
  $('#dock [data-dtab="seq"]').click(); $('#dock [data-dtab="io"]').click();
  const inp = $('#ioTbl tr[data-key="PE2.ON"] [data-io="tag"]');
  inp.value = 'EYE_MID'; inp.dispatchEvent(new d.defaultView.Event('change', { bubbles: true }));
  ok(eyes() === 'PE1 EYE_MID PE3', 'I/O Tags: renaming PE2 → EYE_MID keeps PE1 and PE3 · ' + eyes());
  sim.app.undo();
  ok(eyes() === 'PE1 PE2 PE3' && !S.doc.prog, 'one Undo gives PE2 back and no program · ' + eyes());
  // an address pins the others too (as before), and clearing it keeps them pinned
  sim.io.setAddr('PE3.ON', 'I0.3');
  const e1 = S.doc.items.find(i => i.type === 'sensor');
  sim.line.remove(e1.id);
  ok(eyes() === 'PE2 PE3', 'an address pins every tag: deleting PE1 leaves PE2 PE3 · ' + eyes());
  sim.io.setAddr('PE3.ON', null);
  sim.line.add({ preset: 'eye', on: c.id, pos: [500, 0, 0] });
  ok(eyes() === 'PE2 PE3 PE1', 'with the address cleared the tags stay pinned; a new eye takes PE1 · ' + eyes());
}
P.end();
