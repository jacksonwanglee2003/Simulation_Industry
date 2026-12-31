// Agent C (tester), round 10 fix 3 verify (1748d8e), engine level:
// - progOf with the items (save / open): with a PLC address or a chart every component's tag is pinned (R10-14);
//   a program of variables alone pins nothing; a line without a program stays {} (no prog key);
// - dropOrphanAddrs keeps the address of a suppressed component (only a deleted one, or a RET / OPEN coil of a
//   single solenoid valve, loses it);
// - ioDemand (N1): DI / DQ / AI / AQ = the PLC classes of the tag table on a mixed line; R10-16: a conveyor whose
//   SPEED the simulation ignores (driven by its motor, a direct-on-line AC motor) asks no analog output.
// (removeStep join, joinPlan and the dock are checked in ui212 / ui213: prog-doc.js imports the UI.)
import { newItem } from '../src/equipment/catalog.js';
import { autoTags, dropOrphanAddrs, progOf, tagTable } from '../src/simulation/prog.js';
import { ioDemand } from '../src/simulation/control.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x);
const mk = (type, id, p = {}, parent = null) => { const it = newItem(type, { p }); it.id = id; it.name = id; it.pos = [0, 0, 0]; it.rot = [0, 0, 0]; if (parent) it.parent = { id: parent, mount: 'belt' }; return it; };

// ======== R10-14: progOf with the items pins the tags (address or chart), not with variables alone
{
  const cv = mk('conveyor', 'cv'), e2 = mk('sensor', 'e2', { kind: 'diffuse' }, 'cv'), e3 = mk('sensor', 'e3', { kind: 'diffuse' }, 'cv');
  // e1 (PE1) was deleted; e2 pinned PE2 with an address; e3 added since the last commit, shown as PE3 (PE1 is taken by the stale pin)
  const prog = { tags: { cv: 'CV1', e1: 'PE1', e2: 'PE2' }, addr: { 'PE2.ON': 'I0.2' } };
  const shown = autoTags(prog, [cv, e2, e3]);
  const o = progOf({ prog, items: [cv, e2, e3] });
  ok(shown.get('e3') === 'PE3' && o.prog.tags.e3 === 'PE3' && !('e1' in o.prog.tags) && o.prog.addr['PE2.ON'] === 'I0.2',
    'R10-14: the file keeps PE3 for the eye added since the last commit, drops the deleted eye\'s pin, keeps PE2\'s I0.2 · ' + J(o.prog));
  const again = progOf({ prog: o.prog, items: [cv, e2, e3] });
  ok(J(again) === J(o), 'progOf with the items is idempotent (save → open → save gives the same program)');
  const vars = progOf({ prog: { vars: [{ name: 'n', type: 'INT', init: 0 }] }, items: [cv, e2, e3] });
  ok(vars.prog && !Object.keys(vars.prog.tags || {}).length, 'a program of variables alone pins no tag · ' + J(vars));
  ok(J(progOf({ items: [cv, e2] })) === '{}' && J(progOf({ prog: {}, items: [cv] })) === '{}', 'no program (or an empty one): {} (the file has no prog key)');
}
// ======== dropOrphanAddrs and suppressed components
{
  const cv = mk('conveyor', 'cv'), e1 = mk('sensor', 'e1', { kind: 'diffuse' }, 'cv'); e1.sup = true;
  const p = dropOrphanAddrs([cv, e1], { charts: [], vars: [], tags: { cv: 'CV1', e1: 'PE1' }, addr: { 'PE1.ON': 'I0.1', 'CV1.RUN': 'Q0.0' } });
  ok(J(p.addr) === J({ 'PE1.ON': 'I0.1', 'CV1.RUN': 'Q0.0' }), 'a suppressed eye keeps its address (changed() drops only orphans) · ' + J(p.addr));
}
// ======== N1: line needs = the tag table's PLC classes
{
  const items = [mk('conveyor', 'cv'), mk('sensor', 'pe', { kind: 'diffuse' }, 'cv'), mk('sensor', 'ds', { kind: 'laser' }, 'cv'), mk('pusher', 'pu', {}, 'cv'),
    mk('rotary', 'rt', { mode: 'index' }), mk('linear', 'ax', { mode: 'recip' }), mk('camera', 'cam', { trig: 'logic' }),
    mk('aircyl', 'c1', { valve: 'bi' }), mk('aircyl', 'c2', {}), mk('gripper', 'g1', {}), mk('cup', 'v1', {})];
  const cnt = { di: 0, dq: 0, ai: 0, aq: 0 };
  for (const r of tagTable(items, null)) if (r.phys in cnt) cnt[r.phys]++;
  const d = ioDemand(items);
  ok(['di', 'dq', 'ai', 'aq'].every(k => d[k] === cnt[k]), 'N1: ioDemand DI / DQ / AI / AQ = the tag table\'s PLC classes · ' + J(d) + ' ' + J(cnt));
  ok(d.di === 1 + 1 + 1 + 2 + 3 + 2 + 2 + 2 + 1 && d.dq === 1 + 1 + 1 + 2 + 1 + 2 + 1 + 1 + 1, 'N1 by hand: DI 15 (cylinders\' reed switches, gripper, cup, INPOS, AT_A / AT_B, camera DONE / OK / NG), DQ 11 · ' + J(d));
}
// ======== R10-16: a conveyor whose SPEED is ignored asks no AQ
{
  const cv = mk('conveyor', 'cv', { drive: 'motor' }), m = mk('motor', 'm', { kind: 'ac', vfd: 0 }); m.parent = { id: 'cv', mount: 'drive' };
  const d = ioDemand([cv, m]);
  ok(d.aq === 0, 'R10-16: a conveyor driven by a direct-on-line AC motor (its SPEED is ignored: "the speed comes from its motor") asks no analog output · got ' + J(d) + ' (the tag table gives CV1.SPEED an AQ class, so Assign all addresses it too)');
}
