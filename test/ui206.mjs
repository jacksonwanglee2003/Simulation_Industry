// Agent C (tester), round 10: Help, docs, fonts and the worked example (spec §10.6, §11):
// - the Help topic `program`: its sections (§11), every signal of §3.2, the system signals, every operator button and
//   qualifier, the links [[automation]] [[mech]] [[api]]; F1 with the focus in the dock opens it; `automation` has
//   "Line Logic hay Program?" with a link to it, `mech` links it;
// - the worked example as the topic gives it (layout + program text, and the same program by sim.seq.add) runs in the
//   page: after 60 s nParts ≥ 5, ≥ 5 cycles of plausible length, products moved onto the table and unloaded, no alarm;
// - docs/API.md documents every sim.seq / sim.io function;
// - fonts: the tokens (--font-ui, --font-mono, --fs-xs / sm / md / lg, --lh); every font-size / font / font-family in
//   src/styles uses them except the two /* fs-exception */ lines (glyph sizes calc() of a token are reported); no
//   hard-coded font size in the dock's markup; prog.css sits after pro.css, before help.css in the built page.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';
import { PROG_EXAMPLE, PROG_EXAMPLE_ADD } from '../src/help/content.js';

const P = await simPage(), { ok, sim, S, A, d, w, key } = P;
const J = x => JSON.stringify(x);

// ======== the topic
{
  const t = sim.help.topic('program'), x = t.text;
  ok(t.title === 'Lập trình logic (Sequence / SFC)', 'topic program: "Lập trình logic (Sequence / SFC)"');
  const secs = ['Khái niệm', 'Mở Program', 'Tags và địa chỉ PLC', 'Lệnh và trạng thái của từng cơ cấu', 'Qualifier', 'Biểu thức điều kiện', 'Bảng vận hành', 'Watchdog và chu kỳ máy', 'Forcing', 'Text', 'Mẫu', 'Ví dụ', 'Lỗi thường gặp'];
  const miss = secs.filter(s => !x.includes(s));
  ok(!miss.length, 'its sections: ' + secs.join(', ') + (miss.length ? ' · missing ' + miss.join(', ') : ''));
  const sigs = ['RUN', 'SPEED', 'RUNNING', 'INDEX', 'GOTO', 'STATION_SP', 'HOME', 'INPOS', 'BUSY', 'STATION', 'GO_A', 'GO_B', 'TARGET', 'GO', 'AT_A', 'AT_B', 'POS', 'EXT', 'RET', 'AT_EXT', 'AT_RET', 'FIRE', 'CLOSE', 'OPEN', 'CLOSED', 'OPENED', 'HOLD', 'VAC', 'ON', 'VALUE', 'NG', 'OK', 'COUNT', 'TRIG', 'DONE', 'RPM',
    'OP.START', 'OP.STOP', 'OP.RESET', 'OP.NEXT', 'OP.RUN', 'OP.FAULT', 'OP.STEPMODE', 'SYS.FIRST', 'SYS.T', 'SYS.CLK1', 'SYS.SCAN', 'CYCLES', 'CYCLE_T'];
  const ms = sigs.filter(s => !new RegExp(`\\b${s.replace('.', '\\.')}\\b`).test(x));
  ok(!ms.length, `every signal of §3.2 and every system signal is named in the topic (${sigs.length}) · missing ${ms.join(', ')}`);
  const pre = ['CV', 'RT', 'AX', 'CYL', 'PU', 'GR', 'VC', 'PE', 'CS', 'PX', 'DS', 'LC', 'ENC', 'RS', 'LS', 'CAM'].filter(p => !new RegExp(`\\b${p}\\d?\\b|\\b${p}\\.`).test(x));
  ok(!pre.length, 'every tag prefix (CV, RT, AX, CYL, PU, GR, VC, PE, CS, PX, DS, LC, ENC, RS, LS, CAM) · missing ' + pre.join(', '));
  const btn = ['Start', 'Stop', 'Reset', 'Step mode', 'Next', 'Ack', 'IDLE', 'RUN', 'STOP', 'FAULT'].filter(b => !x.includes(b));
  ok(!btn.length, 'every operator button and state · missing ' + btn.join(', '));
  const q = ['N', 'S', 'R', 'P', 'D', 'L', 'SET', 'INC', 'DEC', 'LOG', 'ALARM', 'RE', 'FE', 'ABS', 'MIN', 'MAX', 'XOR', 'DELAY', 'TIMEOUT', 'T#'].filter(k => !x.includes(k));
  ok(!q.length, 'qualifiers, functions, DELAY / TIMEOUT, time literals · missing ' + q.join(', '));
  const links = ['automation', 'mech', 'api'].filter(l => !x.includes(`[[${l}]]`) && !(sim.help.topics().find(z => z.id === l) && new RegExp(sim.help.topics().find(z => z.id === l).title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(x)));
  ok(!links.length, 'links to automation, mech, api · missing ' + links.join(', '));
  ok(/not Triggered|Triggered/.test(x) && /single solenoid|đơn|RET/.test(x) && /P .*level|một scan|1\/60/.test(x), 'Lỗi thường gặp covers not Triggered, the single solenoid RET, P on a level output');
  const au = sim.help.topic('automation').text, me = sim.help.topic('mech').text;
  ok(/Line Logic hay Program\?/.test(au) && /\[\[program\]\]|Lập trình logic/.test(au), 'automation: "Line Logic hay Program?" with a link to program');
  ok(/\[\[program\]\]|Lập trình logic \(Sequence/.test(me), 'mech links the program topic (B2 asked B3 to turn the plain text into [[program]] at the merge) · ' + (me.match(/.{60}nút \*\*Program\*\*.{0,40}/) || [''])[0]);
  ok(/tĩnh/.test(me) && /Linear Axis/.test(me) && /Pneumatic Cylinder/.test(me) && /Rotary Table/.test(me), 'mech keeps the words ui168 asserts (tĩnh, Linear Axis, Pneumatic Cylinder, Rotary Table)');
  // F1 from the dock
  sim.app.new({ title: 'f1' });
  d.querySelector('#bProg').click();
  const tab = d.querySelector('#dock [data-dtab="seq"]'); tab.focus();
  key('F1', { target: tab });
  await P.sleep(50);
  ok(sim.help.state().open && sim.help.state().topic === 'program', 'F1 with the focus in the dock opens the program topic · ' + J(sim.help.state()));
  sim.help.close(); d.querySelector('#bProg').click();
}

// ======== the worked example, as the topic gives it
async function runExample(code) {
  const logs = [];
  await new Function('sim', 'logs', `return (async () => { ${code.replace(/console\.log/g, 'logs.push').replace(/sim\.run\.reset\(\);\s*$/, '')} })()`)(sim, logs);
  return logs;
}
{
  const logs = await runExample(PROG_EXAMPLE);
  const st = sim.seq.state(), cy = st.charts[0].cycles, ev = sim.run.events();
  const rt = S.doc.items.find(i => i.type === 'rotary');
  const onTable = A.world.doc.items.filter(i => i.type === 'product' && i.parent && i.parent.id === rt.id).length, unl = ev.filter(e => e.kind === 'unload').length;
  ok(logs[0] >= 5 && sim.io.read('nParts') === logs[0], `the topic's example after 60 s: nParts ${logs[0]} (≥ 5)`);
  ok(cy.n >= 5 && cy.min >= 3 && cy.max < 15, `≥ 5 machine cycles of plausible length: ${J(cy)}`);
  ok(!ev.some(e => e.kind === 'alarm') && st.state === 'run', 'no alarm, still RUN');
  ok(onTable + unl >= 5 && unl >= 3, `products pushed onto the table (${onTable} on it now, ${unl} unloaded at the out station)`);
  ok(ev.filter(e => e.kind === 'cycle').length === cy.n && ev.filter(e => e.kind === 'step').length >= 4 * cy.n, 'step and cycle events of every cycle');
  sim.run.reset();
  // the same program by sim.seq.add on the same layout
  const layout = PROG_EXAMPLE.split('const PROGRAM')[0];
  await runExample(layout);
  const logs2 = await runExample(PROG_EXAMPLE_ADD.replace(/sim\.run\.advance\(60\);/, 'sim.run.advance(60); logs.push(sim.io.read("nParts")); logs.push(sim.seq.state().charts[0].cycles);'));
  ok(logs2[0] === logs[0] && J(logs2[1]) === J(cy), `PROG_EXAMPLE_ADD (sim.seq.add) gives the same run: nParts ${logs2[0]}, cycles ${J(logs2[1])}`);
  sim.run.reset();
}

// ======== docs/API.md
{
  const md = fs.readFileSync('docs/API.md', 'utf8');
  const fns = [...Object.keys(sim.seq).map(k => `sim.seq.${k}`), ...Object.keys(sim.io).map(k => `sim.io.${k}`)].filter(k => typeof eval(k) === 'function');
  const miss = fns.filter(f => !md.includes(f + '('));
  ok(fns.length >= 40 && !miss.length, `docs/API.md documents every sim.seq / sim.io function (${fns.length}) · missing ${miss.join(', ')}`);
  ok(/Tags and signals/.test(md) && /Sequences/.test(md) && /Forcing/.test(md), 'docs/API.md has the conventions Tags and signals, Sequences, Forcing');
}

// ======== fonts
{
  const files = fs.readdirSync('src/styles').filter(f => f.endsWith('.css'));
  const bad = [], fam = [], exc = [], calc = [];
  for (const f of files) {
    const lines = fs.readFileSync('src/styles/' + f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      for (const m of l.matchAll(/(font-size|font-family|font)\s*:\s*([^;}]*)/g)) {
        const [, prop, val] = m, v = val.trim();
        if (v === 'inherit') continue;
        if (/fs-exception/.test(l)) { exc.push(`${f}:${i + 1}`); continue; }
        if (prop === 'font-family') { if (!/^var\(--font-(ui|mono)\)/.test(v)) fam.push(`${f}:${i + 1} ${v}`); continue; }
        if (prop === 'font-size') { if (/^calc\(var\(--fs-(xs|sm|md|lg)\)/.test(v)) { calc.push(`${f}:${i + 1} ${v}`); continue; } if (!/^var\(--fs-(xs|sm|md|lg)\)$/.test(v)) bad.push(`${f}:${i + 1} ${v}`); continue; }
        // shorthand font: a size token and a family token
        if (!/var\(--fs-(xs|sm|md|lg)\)/.test(v) || !/var\(--font-(ui|mono)\)/.test(v)) bad.push(`${f}:${i + 1} font:${v}`);
      }
    });
  }
  ok(!bad.length, 'every font-size / font in src/styles uses var(--fs-xs|sm|md|lg) (font: also a family token) · ' + bad.slice(0, 5).join(' | '));
  ok(!fam.length, 'every font-family uses var(--font-ui) / var(--font-mono) · ' + fam.slice(0, 5).join(' | '));
  ok(exc.length === 2, `exactly two /* fs-exception */ lines (${exc.join(', ')})`);
  console.log(`info: glyph sizes written as calc() of a token (B3 deviation): ${calc.join(' | ')}`);
  const pro = fs.readFileSync('src/styles/pro.css', 'utf8');
  ok(/--font-ui:\s*"Segoe UI",\s*system-ui,\s*-apple-system,\s*Roboto,\s*"Helvetica Neue",\s*Arial,\s*sans-serif/.test(pro) && /--font-mono:\s*Consolas,\s*"SF Mono",\s*ui-monospace,\s*"JetBrains Mono",\s*monospace/.test(pro) && /--fs-xs:\s*11px;\s*--fs-sm:\s*12px;\s*--fs-md:\s*13px;\s*--fs-lg:\s*15px;\s*--lh:\s*1\.45/.test(pro),
    'tokens: --font-ui "Segoe UI" … sans-serif, --font-mono Consolas …, --fs-xs 11 / sm 12 / md 13 / lg 15 px, --lh 1.45');
  const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
  const iPro = html.indexOf('--fs-xs:11px'), iProg = html.indexOf('#dock{display:none'), iHelp = html.indexOf('#help');
  ok(iPro > 0 && iProg > iPro && iHelp > iProg, 'prog.css is built after pro.css and before help.css');
  const dock = d.querySelector('#dock').outerHTML + d.querySelector('#dSeq').outerHTML;
  ok(!/font-size\s*:\s*\d|font\s*:\s*\d|font-family\s*:/.test(dock), 'no inline font size / family in the dock\'s markup');
  const pc = fs.readFileSync('src/styles/prog.css', 'utf8');
  ok(/#dock\{[^}]*font:var\(--fs-sm\)\/var\(--lh\) var\(--font-ui\)/.test(pc) && /#dock \.mono[^{]*\{[^}]*font-family:var\(--font-mono\);font-size:var\(--fs-sm\)/.test(pc), 'the dock: 12 px UI font, mono 12 px for tags / conditions / the text');
  const th = pc.match(/#dock[^{]*\bth\b[^{]*\{[^}]*\}/);
  ok(th && /font-size:var\(--fs-xs\)/.test(th[0]) && /uppercase/.test(th[0]) && /letter-spacing:\.06em/.test(th[0]), 'column headers 11 px upper case, letter-spacing .06em · ' + (th && th[0].slice(0, 120)));
}
P.end();
