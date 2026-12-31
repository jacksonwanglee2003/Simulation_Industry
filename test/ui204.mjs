// Agent C (tester), round 10: sim.io in the built page (spec §9.2, §3.3–3.5, §5.7):
// - list with its filters (item, dir, used, q), get / read in any case (signals, variables, step flags, system);
// - rename: the tag refactor through the program (actions, conditions token by token: PE10 untouched when PE1 is
//   renamed, LOG texts untouched, addresses, forces), its count, refusals, one Undo step; a deleted component's tag
//   kept while the program names it (red problem, Undo of the delete brings it back);
// - setAddr per style (formats, direction / class, duplicates), setStyle (clears what does not fit), assign (only the
//   program's signals or all; the report against the PLC's capacity and the short classes), exportCsv;
// - fix 2 (F8): the address of a deleted component goes with it: free at once, inherited by no new component, back with
//   Undo of the delete, dropped from a file that has one;
// - force / unforce / forces / unforceAll / pulse before a run, in a run and paused; type checks; a forced input is
//   seen by sequences, not by rules; forces kept across sim.run.reset(), never saved in the file.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, A } = P;
const J = x => JSON.stringify(x);
const E = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const code = (e, c, re) => !!e && e.code === c && (!re || re.test(e.message));

sim.app.new({ title: 'r10 io' });
const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, W: 300, v: 200, feed: 2, end: 'remove' } });
const pe = sim.line.add({ preset: 'eye', on: cv.id, pos: [600, 0, 0] });
const pes = []; for (let k = 0; k < 9; k++) pes.push(sim.line.add({ preset: 'eye', on: cv.id, pos: [-1200 + k * 100, 0, 0] }));
const us = sim.line.add({ preset: 'ultra18', on: cv.id, pos: [-200, 0, 0] });
const cy = sim.line.add({ preset: 'cylIso50', pos: [0, 2000, 0] });
const rt = sim.line.add({ preset: 'rot', pos: [2000, 2000, 0], params: { mode: 'trig', step: 90 } });
const plc = sim.line.add({ preset: 'plcC', pos: [-2000, 2000, 0] });
const pu = sim.line.add({ preset: 'pusher', on: cv.id, pos: [900, -150, 0] });

// ======== list / get / read
{
  const all = sim.io.list();
  ok(all.length > 50 && J(Object.keys(all[0])) === J(['key', 'tag', 'sig', 'item', 'name', 'type', 'kind', 'dir', 'dtype', 'mode', 'unit', 'desc', 'addr', 'value', 'forced']) && all[0].key === 'CV1.RUN' && all[0].value === true,
    'list rows { key, tag, sig, item, name, type, kind, dir, dtype, mode, unit, desc, addr, value, forced }, the first CV1.RUN (true: its State is Running; BOOL as a boolean)');
  ok(sim.io.list({ item: pe.id }).map(r => r.key).join(',') === 'PE1.ON,PE1.NG,PE1.OK,PE1.COUNT' && sim.io.list({ dir: 'out' }).every(r => r.dir === 'out') && sim.io.list({ q: 'stroke' }).length >= 1 && sim.io.list({ q: 'CYL1' }).every(r => r.tag === 'CYL1'),
    'filters: item, dir, q (key, name or description)');
  sim.seq.add({ name: 'A', steps: [{ actions: [{ q: 'N', sig: 'CV1.RUN' }], next: 'PE1.ON AND DS1.VALUE > 10.0' }, { actions: [{ q: 'N', sig: 'CYL1.EXT' }], next: 'CYL1.AT_EXT' }] });
  const used = sim.io.list({ used: true }).map(r => r.key).sort();
  ok(J(used) === J(['CV1.RUN', 'CYL1.AT_EXT', 'CYL1.EXT', 'DS1.VALUE', 'PE1.ON']) && sim.io.list({ used: false }).length === sim.io.list().length - 5, 'used: true lists the signals the program names, false the others · ' + J(used));
  ok(J(sim.io.get('pe1.on')) === J(sim.io.get('PE1.ON')) && sim.io.get('OP.START').item === null && sim.io.read('cyl1.pos') === 0 && sim.io.read('SEQ1.S0.X') === false && sim.io.read('DS1.VALUE') === null,
    'get / read in any case; system rows have item null; read of a step flag, a distance sensor that sees nothing (null)');
  ok(sim.io.read('seq1.cycles') === 0, 'sim.io.read(\'SEQ1.CYCLES\') before a run is 0, as sim.seq.state() says (cycles n 0) · ' + J(sim.io.read('seq1.cycles')));
  ok(code(await E(() => sim.io.get('PE1.OFF')), 'NOT_FOUND', /PE1 has no signal OFF \(signals: ON, NG, OK, COUNT\)/) && code(await E(() => sim.io.get('ZZ9.ON')), 'NOT_FOUND', /unknown tag ZZ9/) && code(await E(() => sim.io.read('nope')), 'NOT_FOUND') && code(await E(() => sim.io.list({ dir: 'up' })), 'BAD_ARG'),
    'NOT_FOUND with the signals of the tag / unknown tag; BAD_ARG for a bad filter');
  sim.run.advance(3);
  ok(sim.io.read('SEQ1.S0.X') === true && typeof sim.io.read('SEQ1.S0.T') === 'number' && sim.io.read('OP.RUN') === true && sim.io.list({ item: cv.id })[0].value === true, 'in a run: step flags, OP.RUN and values are live');
  sim.run.reset();
}

// ======== rename: the refactor
{
  sim.seq.setText(`PROGRAM AUTO
VAR
  PE10x : BOOL;
END_VAR
SEQUENCE SEQ1 "R"
  STEP S0 INITIAL
    N CV1.RUN
    LOG "PE1.ON seen, PE1 ok"
  TRANSITION T0 FROM S0 TO S1 WHEN PE1.ON AND NOT PE10.ON OR pe1.COUNT > 3 AND PE10x
  STEP S1
    SET CV1.SPEED := DS1.VALUE * 2.0
  TRANSITION T1 FROM S1 TO S0 WHEN RE(PE1.ON) OR FE(Pe1.ON)
END_SEQUENCE
`);
  sim.io.setAddr('PE1.ON', 'I0.0'); sim.io.setAddr('PE10.ON', 'I0.1');
  sim.io.force('PE1.ON', true);
  const undo0 = J(S.doc.prog);
  const r = sim.io.rename(pe.id, 'EYE_IN');
  const c = sim.seq.get('SEQ1');
  ok(r.tag === 'EYE_IN' && r.renamed >= 4, 'rename PE1 → EYE_IN: { tag, renamed } (4 references in T0 and T1 at least) · ' + J(r));
  ok(c.trans[0].cond === 'EYE_IN.ON AND NOT PE10.ON OR EYE_IN.COUNT > 3 AND PE10x' && c.trans[1].cond === 'RE(EYE_IN.ON) OR FE(EYE_IN.ON)' && c.steps[0].actions[1].text === 'PE1.ON seen, PE1 ok', 'token-level: PE10 and the variable PE10x untouched, pe1 / Pe1 renamed, the LOG text untouched · ' + J(c.trans.map(t => t.cond)));
  ok(sim.io.get('EYE_IN.ON').addr === 'I0.0' && sim.io.get('PE10.ON').addr === 'I0.1' && sim.io.forces().some(f => f.key === 'EYE_IN.ON') && !sim.io.forces().some(f => f.key === 'PE1.ON'), 'the address and the force follow the new tag');
  sim.app.undo();
  ok(J(S.doc.prog) === undo0 && sim.seq.get('SEQ1').trans[0].cond.startsWith('PE1.ON'), 'one Undo step restores the program (tags, conditions, addresses)');
  sim.app.redo();
  const refusals = [['PE10', /PE10/], ['seq1', /SEQ1|sequence/], ['OP', /reserved/], ['S1', /reserved|S1/], ['1x', /./], ['A'.repeat(17), /./], ['pe10x', /PE10x|variable/i]];
  const bad = []; for (const [t, re] of refusals) { const e = await E(() => sim.io.rename(pe.id, t)); if (!code(e, 'BAD_ARG', re)) bad.push(`${t}: ${e ? e.code + ' ' + e.message : 'renamed'}`); }
  ok(!bad.length, 'rename refuses a tag used by a component, a sequence tag, reserved words, a bad identifier, 17 characters, a variable name · ' + bad.join(' | '));
  ok(code(await E(() => sim.io.rename(plc.id, 'PLC1')), 'BAD_ARG', /no signals/) && code(await E(() => sim.io.rename('nope', 'X1')), 'NOT_FOUND'), 'rename of a PLC (no signals): BAD_ARG; an unknown id: NOT_FOUND');
  sim.io.unforceAll();
  // a deleted component's tag
  sim.line.remove(pe.id);
  const pr = sim.seq.get('SEQ1').problems;
  ok(pr.some(p => p.level === 'error' && /EYE_IN: the component was deleted/.test(p.msg)) && sim.io.list().every(r => r.tag !== 'EYE_IN'), 'deleting the sensor: the program shows "EYE_IN: the component was deleted" (red) · ' + J(pr.map(p => p.msg)));
  sim.app.undo();
  ok(sim.seq.get('SEQ1').problems.every(p => p.level !== 'error') && sim.io.get('EYE_IN.ON').item === pe.id, 'Undo of the delete: the tag is back on the sensor, no error');
  sim.io.rename(pe.id, 'PE1');
}

// ======== addresses
{
  const row = sim.io.setAddr('PE2.ON', 'i0.2');
  ok(row.addr === 'I0.2', 'setAddr upper-cases (i0.2 → I0.2) and returns the row');
  const cases = [['PE2.ON', 'Q0.0', /an input.*digital output/], ['PE3.ON', 'I0.2', /already the address of PE2\.ON/], ['CV1.RUN', 'I0.5', /output/], ['PE3.ON', 'I0.8', /not a Siemens address/], ['DS1.VALUE', 'I1.0', /analog|input \(AI\)/], ['PE3.ON', 'X0', /not a Siemens/]];
  const bad = []; for (const [k, a, re] of cases) { const e = await E(() => sim.io.setAddr(k, a)); if (!code(e, 'BAD_ARG', re)) bad.push(`${k} ${a}: ${e ? e.message : 'accepted'}`); }
  ok(!bad.length, 'setAddr refuses an output address on an input, a duplicate, an input address on an output, a bad format, a digital address on an analog signal, a Mitsubishi address in Siemens · ' + bad.join(' | '));
  ok(sim.io.setAddr('DS1.VALUE', 'IW70').addr === 'IW70' && sim.io.setAddr('CV1.SPEED', 'QW64').addr === 'QW64' && sim.io.setAddr('PE2.ON', null).addr === null, 'analog addresses IW / QW; null clears');
  const st = sim.io.setStyle('mitsubishi');
  ok(st.style === 'mitsubishi' && st.cleared >= 3 && sim.io.list().every(r => !r.addr), 'setStyle mitsubishi clears the Siemens addresses · ' + J(st));
  ok(sim.io.setAddr('PE2.ON', 'x17').addr === 'X17' && code(await E(() => sim.io.setAddr('PE3.ON', 'X8')), 'BAD_ARG') && sim.io.setAddr('CV1.SPEED', 'D200').addr === 'D200' && sim.io.setAddr('DS1.VALUE', 'D100').addr === 'D100', 'Mitsubishi: X17 (octal), not X8; D200 analog out, D100 analog in');
  const a1 = sim.io.assign();
  ok(a1.style === 'mitsubishi' && sim.io.get('PE1.ON').addr === 'X0' && sim.io.get('PE10.ON').addr === 'X1' && sim.io.get('CV1.RUN').addr === 'Y0' && sim.io.get('DS1.VALUE').addr === 'D100' && sim.io.get('CV1.SPEED').addr === 'D200' && sim.io.get('PE2.ON').addr === null && a1.di === 2 && a1.dq === 1 && a1.ai === 1 && a1.aq === 0 && J(a1.short) === J(['di', 'dq', 'ai', 'aq'].filter(k => a1[k] > a1.capacity[k])),
    'assign: only the program\'s signals, numbered per class (PE1 X0, PE10 X1, CV1.RUN Y0, DS1 D100); CV1.SPEED (no inverter: no AQ class, R10-16) keeps the D200 typed on it and is not counted; the others cleared; short against the PLC · ' + J(a1));
  const a2 = sim.io.assign({ style: 'siemens', all: true });
  const di = sim.io.list().filter(r => r.addr && /^I\d/.test(r.addr)).length;
  ok(a2.style === 'siemens' && sim.io.get('PE1.ON').addr === 'I0.0' && sim.io.get('PE8.ON').addr && sim.io.list().some(r => r.addr === 'I1.0') && a2.di === di && a2.capacity && J(Object.keys(a2.capacity)) === J(['di', 'dq', 'ai', 'aq']) && J(a2.short) === J(['di', 'dq', 'ai', 'aq'].filter(k => a2[k] > a2.capacity[k])),
    `assign all in Siemens: I0.0 … I1.0 …, ${a2.di} DI, ${a2.dq} DQ, ${a2.ai} AI against the PLC capacity ${J(a2.capacity)}, short ${J(a2.short)}`);
  sim.app.undo();
  ok(sim.io.get('PE1.ON').addr === 'X0', 'assign is one Undo step');
  sim.app.redo();
  const csv = sim.io.exportCsv().split('\n');
  ok(csv[0] === 'tag,address,signal,equipment,dir,type,unit,description' && csv.some(l => l.startsWith('PE1,I0.0,ON,')) && csv.length > 50, 'exportCsv: the symbol table with addresses');
}

// ======== forcing in every state
{
  sim.seq.setText(`PROGRAM AUTO
SEQUENCE SEQ1 "F"
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S1 WHEN PE2.ON
  STEP S1
    N CYL1.EXT
END_SEQUENCE
`);
  sim.logic.add({ when: { type: 'sensor', id: pes[0].id, edge: 'on' }, then: [{ do: 'pusher', id: pu.id }] });
  ok(J(sim.io.force('pe2.on', true)) === J({ key: 'PE2.ON', value: true }) && J(sim.io.forces()) === J([{ key: 'PE2.ON', value: true }]) && sim.io.get('PE2.ON').forced === true && sim.io.read('PE2.ON') === true, 'force before a run: { key, value }, forces(), the row forced, read gives the forced value');
  const tc = [[() => sim.io.force('PE2.ON', 1), /true or false/], [() => sim.io.force('CYL1.POS', 'a'), /./], [() => sim.io.force('RT1.STATION_SP', 1.5), /./], [() => sim.io.force('OP.START', true), /system signal/], [() => sim.io.pulse('CYL1.EXT'), /level output: use sim\.io\.force/], [() => sim.io.pulse('PE1.ON'), /an input: use sim\.io\.force/]];
  const bad = []; for (const [f, re] of tc) { const e = await E(f); if (!code(e, 'BAD_ARG', re)) bad.push(e ? e.message : 'accepted'); }
  ok(!bad.length, 'force type checks (BOOL true / false, INT whole), system signals refused; pulse only on pulse outputs · ' + bad.join(' | '));
  sim.run.advance(0.5);
  const st = sim.seq.state();
  ok(st.charts[0].active[0] === 'S1' && st.forces === 1, 'the forced input PE2.ON drives the transition of the sequence');
  ok(!sim.run.events().some(e => e.kind === 'reject') && !A.world.push.size, 'a rule on a sensor never sees a force (sim.logic rule on PE1 does not fire from forces; nothing pushed)');
  sim.io.force('PE1.ON', true); sim.run.advance(0.3);
  ok(!A.world.push.size, 'forcing the very sensor of the rule (PE1.ON) does not fire the rule');
  const ev = sim.run.events().filter(e => e.kind === 'force');
  ok(ev.length === 1 && ev[0].key === 'PE1.ON' && ev[0].value === 1, 'a force set in a run is an event (one: PE1.ON) · ' + J(ev));
  sim.io.unforce('PE1.ON');
  sim.io.force('CYL1.EXT', false); sim.run.advance(1);
  ok(sim.io.read('CYL1.AT_RET') === true && sim.io.read('CYL1.EXT') === false, 'a forced output (CYL1.EXT OFF) wins over the program\'s N in S1 (paused run)');
  sim.io.pulse('RT1.INDEX'); sim.run.advance(0.1);
  ok(A.world.rotCmd.has(rt.id), 'pulse RT1.INDEX in a run indexes the table');
  sim.run.reset();
  ok(J(sim.io.forces().map(f => f.key).sort()) === J(['CYL1.EXT', 'PE2.ON']), 'forces are kept across sim.run.reset()');
  ok(!J(sim.app.getDocument()).includes('"forces"') && !J(sim.app.getDocument().prog || {}).includes('PE2.ON\":1'), 'forces are never saved in the file');
  sim.run.play(); await P.sleep(150);
  sim.io.force('PE3.ON', true);
  ok(sim.io.forces().length === 3, 'force while playing');
  sim.run.pause();
  ok(J(sim.io.unforceAll()) === J({ removed: 3 }) && sim.io.forces().length === 0 && sim.io.list().every(r => !r.forced), 'unforceAll → { removed: 3 }');
  sim.run.reset();
}

// ======== round 10 fix 1 (F5): forcing on a line with no sequence logs no operator state
{
  sim.app.new({ title: 'force only' });
  const c = sim.line.add({ preset: 'conv' });
  sim.line.add({ preset: 'cylIso50', pos: [2000, 0, 0] });
  sim.io.force('CYL1.EXT', true); sim.run.advance(1);
  ok(sim.run.events({ kind: 'prog' }).length === 0 && sim.io.read('CYL1.AT_EXT') === true && c.id, 'a forced CYL1.EXT on a line with no sequence: the cylinder extends, no prog event (no "Program RUN" row) · ' + J(sim.run.events({ kind: 'prog' })));
  sim.io.unforceAll(); sim.run.reset();
}

// ======== tags of a line with addresses but no sequence follow the components
{
  sim.app.new({ title: 'addr only' });
  const c = sim.line.add({ preset: 'conv' });
  const e1 = sim.line.add({ preset: 'eye', on: c.id, pos: [-300, 0, 0] }), e2 = sim.line.add({ preset: 'eye', on: c.id, pos: [300, 0, 0] });
  sim.io.setAddr('PE2.ON', 'I0.5');
  ok(sim.io.list({ item: e2.id })[0].addr === 'I0.5', 'an address on PE2 (the second sensor), no sequence');
  sim.line.remove(e1.id);
  const rows = sim.io.list({ item: e2.id });
  ok(rows[0].addr === 'I0.5', 'deleting the first sensor: the second keeps its address I0.5 (addresses belong to the component, as the spec says: tags never shift) · ' + J(rows.map(r => [r.key, r.addr])));
}
// ======== fix 2 (review F8 / R10-7): the address of a deleted component goes with it
{
  // (a) its address is free at once
  sim.app.new({ title: 'orphan a' });
  const c = sim.line.add({ preset: 'conv' });
  const e1 = sim.line.add({ preset: 'eye', on: c.id, pos: [-300, 0, 0] }); sim.line.add({ preset: 'eye', on: c.id, pos: [300, 0, 0] });
  sim.io.setAddr('PE1.ON', 'I0.4'); sim.line.remove(e1.id);
  const ea = await E(() => sim.io.setAddr('PE2.ON', 'I0.4'));
  ok(!ea && sim.io.get('PE2.ON').addr === 'I0.4' && !('PE1.ON' in S.doc.prog.addr), '(a) I0.4 on PE1.ON, eye 1 deleted: PE2.ON takes I0.4 (the deleted eye\'s address blocks nothing) · ' + (ea && ea.message) + ' · ' + J(S.doc.prog.addr));
}
{
  // (b) no new component inherits it; Undo back to before the delete brings it back
  sim.app.new({ title: 'orphan b' });
  const c = sim.line.add({ preset: 'conv' });
  const e1 = sim.line.add({ preset: 'eye', on: c.id, pos: [-300, 0, 0] }); sim.line.add({ preset: 'eye', on: c.id, pos: [300, 0, 0] });
  sim.io.setAddr('PE1.ON', 'I0.4');
  sim.line.remove(e1.id);
  sim.seq.add({ name: 'any commit', steps: [{ next: 'TRUE' }] });
  ok(!('PE1.ON' in S.doc.prog.addr) && !Object.values(S.doc.prog.addr).includes('I0.4'), '(b) after a program commit the deleted eye\'s address is gone from the program · ' + J(S.doc.prog.addr));
  const e3 = sim.line.add({ preset: 'eye', on: c.id, pos: [600, 0, 0] }), r3 = sim.io.list({ item: e3.id }), csv = sim.io.exportCsv();
  ok(r3.every(r => !r.addr) && !/I0\.4/.test(csv) && !csv.split('\n').some(l => /^PE1,I0\.4/.test(l)), `(b) a new eye (${r3[0].key}) has no address, the CSV has no I0.4 row · ` + J(r3.map(r => [r.key, r.addr])));
  sim.app.undo(); sim.app.undo(); sim.app.undo(); // the new eye, the sequence, the delete
  ok(sim.io.get('PE1.ON').addr === 'I0.4' && S.doc.items.some(i => i.id === e1.id), 'Undo back to before the delete: eye 1 is back with I0.4 · ' + J(sim.io.list({ dir: 'in' }).filter(r => r.tag.startsWith('PE')).map(r => [r.key, r.addr])));
}
{
  // (c) a saved file with an orphan address opens without it
  sim.app.new({ title: 'orphan c' });
  const c = sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'eye', on: c.id, pos: [0, 0, 0] });
  sim.io.setAddr('PE1.ON', 'I0.1');
  const doc = JSON.parse(J(sim.app.getDocument()));
  doc.prog.addr['PE7.ON'] = 'I0.2'; doc.prog.tags['gone-item'] = 'PE7';
  await sim.app.loadDocument(doc);
  ok(J(S.doc.prog.addr) === J({ 'PE1.ON': 'I0.1' }) && !Object.values(S.doc.prog.tags).includes('PE7') && !sim.io.exportCsv().includes('I0.2'), '(c) a file with an orphan address (PE7.ON I0.2, no PE7) opens without it; PE1.ON keeps I0.1 · ' + J(S.doc.prog));
  const ec = await E(() => sim.io.setAddr('CV1.RUN', 'I0.2'));
  ok(code(ec, 'BAD_ARG', /is an output/), 'I0.2 is refused on CV1.RUN only because it is an input address');
}
P.end();
