// Icons drawn for this app in the manner of a CAD toolbar: shaded solids in warm gold, steel or anodized black,
// sketch geometry in blue, green for go and red for stop, one dark silhouette around every solid so they read on
// the dark theme (the default) and on the light one. Lines that are not part of a solid (axes, extension lines,
// connectors, handles) are drawn in currentColor, the ink of the button (svg.xi sets it per theme).
// - ICONS: toolbar and tree masters on a 24 × 24 grid. Buttons in index.html carry an empty <svg data-ic="name">;
//   fillIcons() puts the drawing in.
// - EQ: equipment icons on a 32 × 32 grid (Component Library rows, the drag ghost, the Layout tree's 16 px glyph),
//   in the same 2:1 dimetric projection as box(). eqIcon(key) draws one, eqKey(item or preset) picks the key.
// The gradients are defined once (DEFS) and shared by every icon on the page.
import { cylIso, kindIcon, sensorIcon, visionIcon } from '../equipment/kinds.js';

const r2 = n => +n.toFixed(2);
const P = pts => 'M' + pts.map(p => r2(p[0]) + ' ' + r2(p[1])).join('L') + 'Z';
const SK = '#2f80ed', INK = 'currentColor';
// outline (silhouette) and detail stroke widths: 1 / .75 on the 24 grid; the 32-grid equipment set uses 1.1 / .8
let LW = 1, DW = .75;
// While an equipment icon is drawn, BB collects the screen extent of what is drawn (at() then fits it in the grid).
let BB = null;
const rec = (x, y) => { if (BB) { if (x < BB[0]) BB[0] = x; if (y < BB[1]) BB[1] = y; if (x > BB[2]) BB[2] = x; if (y > BB[3]) BB[3] = y; } };
const recAll = (pts, pad = 0) => { if (BB) for (const p of pts) { rec(p[0] - pad, p[1] - pad); rec(p[0] + pad, p[1] + pad); } };

// Tones: top, left and right face gradients (lit from the top left), the outline, and two cylinder sheens:
// c across a vertical axis (highlight at 38 %), h across a horizontal one.
const TONES = {
  gold: { id: 'g', t: ['#fff7d9', '#f6dc8c'], l: ['#f4cf6a', '#d9a032'], r: ['#d39a2e', '#a8700f'], c: ['#c58a1f', '#fbe2a0', '#a8700f'], line: '#7a5512' },
  steel: { id: 's', t: ['#ffffff', '#dfe4ea'], l: ['#d9dfe6', '#b9c2cc'], r: ['#aab4bf', '#8995a2'], c: ['#9aa5b1', '#ffffff', '#8995a2'], line: '#56606b' },
  steel2: { id: 'q', t: ['#e6eaee', '#c6ced6'], l: ['#b4bdc7', '#97a2ae'], r: ['#8893a0', '#6e7986'], c: ['#7e8996', '#e8ecf0', '#6e7986'], line: '#3f4953' },
  blue: { id: 'b', t: ['#cfe3fb', '#8dbaf0'], l: ['#7fb0ee', '#3f7fd4'], r: ['#3f7fd4', '#2559a8'], c: ['#2f6fc0', '#cfe3fb', '#2559a8'], line: '#1d4f9e' },
  dark: { id: 'd', t: ['#848c95', '#5f6770'], l: ['#4c545d', '#3b4249'], r: ['#30363c', '#22272c'], c: ['#2a2f35', '#737b84', '#1d2126'], line: '#0b0d10' },
  rubber: { id: 'r', t: ['#555b62', '#3a3f45'], l: ['#3a3f45', '#2a2e33'], r: ['#2a2e33', '#1f2328'], c: ['#1f2328', '#5a6067', '#16191c'], line: '#0b0d10' },
  card: { id: 'k', t: ['#f0d6ae', '#e2c08f'], l: ['#d8a96f', '#c9975f'], r: ['#b8885a', '#a8794a'], c: ['#a8794a', '#f0d6ae', '#9a6d40'], line: '#6e4c26' },
  amber: { id: 'a', t: ['#ffe48f', '#ffd666'], l: ['#f7c33f', '#f0b429'], r: ['#d99c12', '#c98e0a'], c: ['#c98e0a', '#ffe48f', '#b07c08'], line: '#7a5512' },
  conv: { id: 'v', t: ['#c4e6f4', '#93cde4'], l: ['#72b8d5', '#559fc0'], r: ['#4390b2', '#2f7393'], c: ['#2f7393', '#c4e6f4', '#2a6584'], line: '#1b4d66' },
  orange: { id: 'o', t: ['#ffc58f', '#ff9f4a'], l: ['#f58a2a', '#e0701a'], r: ['#cc6312', '#a94f0c'], c: ['#b8560e', '#ffc58f', '#a94f0c'], line: '#6e330a' },
  red: { id: 'e', t: ['#ffb3ad', '#ff8f86'], l: ['#f0574d', '#c62828'], r: ['#b71c1c', '#8e1b1b'], c: ['#9e1c1c', '#ff8f86', '#8e1b1b'], line: '#6b1010' },
  white: { id: 'w', t: ['#ffffff', '#f3f5f7'], l: ['#eef1f4', '#d6dbe0'], r: ['#cdd3d9', '#b3bbc4'], c: ['#b3bbc4', '#ffffff', '#a6afb9'], line: '#56606b' },
  glow: { id: 'y', t: ['#ffffff', '#fff3b0'], l: ['#fff6c8', '#ffd95a'], r: ['#ffe27a', '#ffc93c'], c: ['#ffc93c', '#ffffff', '#ffc93c'], line: '#b8860b' },
};
const TONE = Object.fromEntries(Object.entries(TONES).map(([k, v]) => [k, { top: `url(#ig-${v.id}t)`, left: `url(#ig-${v.id}l)`, right: `url(#ig-${v.id}r)`,
  c: `url(#ig-${v.id}c)`, h: `url(#ig-${v.id}h)`, line: v.line }]));
const GLOW = '#f5b82e', GLASS = 'url(#ig-glass)', FOV = 'url(#ig-fov)', FOVL = '#2f6fc0';

// An isometric box: F is the front top corner, a and b the depths to the left and right, d the height.
// faces can recolor one face, as {top: 'blue'}.
function box(fx, fy, a, b, d, tone = 'gold', faces = {}) {
  const F = [fx, fy], L = [fx - a, fy - a / 2], R = [fx + b, fy - b / 2], B = [fx - a + b, fy - a / 2 - b / 2];
  const dn = p => [p[0], p[1] + d];
  recAll([F, L, R, B, dn(F), dn(L), dn(R)]);
  const f = k => TONE[faces[k] || tone][k], ln = k => TONE[faces[k] || tone].line;
  return `<path d="${P([F, R, B, L])}" fill="${f('top')}" stroke="${ln('top')}" stroke-width="${LW}" stroke-linejoin="round"/>`
    + (d > 0 ? `<path d="${P([L, F, dn(F), dn(L)])}" fill="${f('left')}" stroke="${ln('left')}" stroke-width="${LW}" stroke-linejoin="round"/>`
    + `<path d="${P([F, R, dn(R), dn(F)])}" fill="${f('right')}" stroke="${ln('right')}" stroke-width="${LW}" stroke-linejoin="round"/>` : '');
}
// An upright cylinder: top ellipse centered at (cx, ty), radii rx, ry, height h.
function cyl(cx, ty, rx, ry, h, tone = 'gold', cap) {
  const t = TONE[tone];
  recAll([[cx - rx, ty - ry], [cx + rx, ty + h + ry]]);
  return `<path d="M${r2(cx - rx)} ${r2(ty)}v${r2(h)}a${r2(rx)} ${r2(ry)} 0 0 0 ${r2(2 * rx)} 0v${r2(-h)}z" fill="${t.c}" stroke="${t.line}" stroke-width="${LW}"/>`
    + `<ellipse cx="${r2(cx)}" cy="${r2(ty)}" rx="${r2(rx)}" ry="${r2(ry)}" fill="${cap || t.top}" stroke="${t.line}" stroke-width="${LW}"/>`;
}
// A straight filled arrow from (x1, y1) to the tip (x2, y2), w wide.
function arrow(x1, y1, x2, y2, w = 1.8, fill = 'url(#ig-blue)', line = '#1d4f9e') {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const hl = Math.min(w * 2.2, L * .55), hw = w * 1.45, bx = x2 - ux * hl, by = y2 - uy * hl;
  const pts = [[x1 + nx * w / 2, y1 + ny * w / 2], [bx + nx * w / 2, by + ny * w / 2], [bx + nx * hw, by + ny * hw], [x2, y2],
    [bx - nx * hw, by - ny * hw], [bx - nx * w / 2, by - ny * w / 2], [x1 - nx * w / 2, y1 - ny * w / 2]];
  recAll(pts);
  return `<path d="${P(pts)}" fill="${fill}" stroke="${line}" stroke-width=".8" stroke-linejoin="round"/>`;
}
// A double arrow between (x1, y1) and (x2, y2).
function arrow2(x1, y1, x2, y2, w = 1.6, fill, line) {
  const L = Math.hypot(x2 - x1, y2 - y1), hl = Math.min(w * 2.2, L * .4), hw = w * 1.45, ux = (x2 - x1) / L, uy = (y2 - y1) / L, nx = -uy, ny = ux;
  const a = [x1 + ux * hl, y1 + uy * hl], b = [x2 - ux * hl, y2 - uy * hl], o = (p, s) => [p[0] + nx * s, p[1] + ny * s];
  const pts = [[x1, y1], o(a, hw), o(a, w / 2), o(b, w / 2), o(b, hw), [x2, y2], o(b, -hw), o(b, -w / 2), o(a, -w / 2), o(a, -hw)];
  recAll(pts);
  return `<path d="${P(pts)}" fill="${fill || 'url(#ig-blue)'}" stroke="${line || '#1d4f9e'}" stroke-width=".8" stroke-linejoin="round"/>`;
}
// A curved arrow: a tube along an SVG path and a head at its end, tip at (tx, ty) pointing at angle deg.
function tube(d, tx, ty, deg, c = 'blue') {
  const [dark, light, fill] = c === 'green' ? ['#1f6b2a', '#7fd36d', 'url(#ig-green)'] : ['#1d4f9e', '#7fb3f0', 'url(#ig-blue)'];
  return `<path d="${d}" fill="none" stroke="${dark}" stroke-width="3.4" stroke-linecap="butt"/><path d="${d}" fill="none" stroke="${light}" stroke-width="1.8" stroke-linecap="butt"/>`
    + `<path d="M0 -3.6L4.2 0 0 3.6z" transform="translate(${r2(tx)} ${r2(ty)}) rotate(${deg})" fill="${fill}" stroke="${dark}" stroke-width=".8" stroke-linejoin="round"/>`;
}
const pt = (x, y) => `<rect x="${r2(x - 1.5)}" y="${r2(y - 1.5)}" width="3" height="3" fill="#fff" stroke="${SK}" stroke-width="1"/>`;
const skl = (d, extra = '') => `<path d="${d}" fill="none" stroke="${SK}"${/stroke-width/.test(extra) ? '' : ' stroke-width="1.6"'} stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const page = (x = 5, y = 2.5, w = 14, h = 19) => `<path d="M${x} ${y}h${w - 4.5}l4.5 4.5V${y + h}H${x}z" fill="url(#ig-page)" stroke="#6b7785" stroke-width="1" stroke-linejoin="round"/><path d="M${x + w - 4.5} ${y}v4.5h4.5" fill="#d9dee5" stroke="#6b7785" stroke-width="1" stroke-linejoin="round"/>`;
const badge = (cx, cy, kind = 'plus') => `<circle cx="${cx}" cy="${cy}" r="4.3" fill="url(#ig-green)" stroke="#1f6b2a" stroke-width="1"/>`
  + (kind === 'plus' ? `<path d="M${cx - 2.3} ${cy}h4.6M${cx} ${cy - 2.3}v4.6" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>` : '');
const cursor = (s = 1, x = 0, y = 0) => `<path transform="translate(${x} ${y}) scale(${s})" d="M6 2.5v16l4.2-3.7 2.9 6.4 2.7-1.2-2.9-6.3H19z" fill="url(#ig-page)" stroke="#1e2328" stroke-width="1.1" stroke-linejoin="round"/>`;
const paper = () => `<rect x="2.5" y="4.5" width="16" height="16" fill="#fff" stroke="#6b7785" stroke-width="1"/><path d="M6.5 4.5v16M10.5 4.5v16M14.5 4.5v16M2.5 8.5h16M2.5 12.5h16M2.5 16.5h16" stroke="#cfdef3" stroke-width=".7"/>`;
const pencil = (x = 16.5, y = 6, deg = 45, s = 1) => `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${s})"><rect x="-1.6" y="-7.5" width="3.2" height="2.2" fill="#e98ea0" stroke="#7a5512" stroke-width=".7"/><rect x="-1.6" y="-5.3" width="3.2" height="8.8" fill="url(#ig-gl)" stroke="#7a5512" stroke-width=".7"/><path d="M-1.6 3.5h3.2L0 7.3z" fill="#f3dcb0" stroke="#7a5512" stroke-width=".7" stroke-linejoin="round"/><path d="M-.55 5.8h1.1L0 7.3z" fill="#333"/></g>`;
const xmark = (s = 1, x = 12, y = 12) => `<path transform="translate(${x} ${y}) rotate(45) scale(${s})" d="M-1.9 -8.6h3.8v6.7h6.7v3.8h-6.7v6.7h-3.8v-6.7h-6.7v-3.8h6.7z" fill="url(#ig-red)" stroke="#8e1b1b" stroke-width="${r2(1 / s)}" stroke-linejoin="round"/>`;
const check = (s = 1, x = 0, y = 0) => `<path transform="translate(${x} ${y}) scale(${s})" d="M3.6 12.6l3-3 3.6 3.6 7.6-7.7 3 3-10.6 10.7z" fill="url(#ig-green)" stroke="#1f6b2a" stroke-width="${r2(1 / s)}" stroke-linejoin="round"/>`;
function gear(cx, cy, ro, ri, n, fill = 'url(#ig-st)', line = '#56606b', hole = '#fff') {
  const pts = [];
  for (let i = 0; i < n * 4; i++) { const a = (i / (n * 4)) * Math.PI * 2, r = (i % 4 < 2) ? ro : ri; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return `<path d="${P(pts)}" fill="${fill}" stroke="${line}" stroke-width="1" stroke-linejoin="round"/><circle cx="${cx}" cy="${cy}" r="${r2(ri * .42)}" fill="${hole}" stroke="${line}" stroke-width="1"/>`;
}
const books = () => `<rect x="3.5" y="5" width="5" height="15" rx=".6" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/><rect x="9" y="3.5" width="5" height="16.5" rx=".6" fill="url(#ig-gl)" stroke="#7a5512" stroke-width="1"/><rect x="14.5" y="6" width="5" height="14" rx=".6" fill="url(#ig-green)" stroke="#1f6b2a" stroke-width="1"/><path d="M4.5 8h3M10 6.5h3M15.5 9h3M4.5 17h3M10 17h3M15.5 17h3" stroke="#fff" stroke-width=".8" opacity=".8"/><path d="M2.5 20.6h19" stroke="${INK}" stroke-width="1.2"/>`;
// A property panel: blue title bar and rows of fields; head adds a glyph in the title bar
const panel = (head = '') => `<rect x="3.5" y="3" width="17" height="18" rx="1" fill="url(#ig-page)" stroke="#6b7785" stroke-width="1"/><rect x="3.5" y="3" width="17" height="4.5" rx="1" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/><path d="M6.5 11h4M12 11h6M6.5 14.5h4M12 14.5h6M6.5 18h4M12 18h6" stroke="#8a949f" stroke-width="1.2" stroke-linecap="round"/>` + head;
const bar = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".7" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/>`;
const tri = (pts, c = 'green') => `<path d="${P(pts)}" fill="url(#ig-${c})" stroke="${c === 'green' ? '#1f6b2a' : '#1d4f9e'}" stroke-width="1" stroke-linejoin="round"/>`;
const plane = (x = 12, y = 12, w = 9, h = 4.6, op = 1) => `<path d="${P([[x - w, y], [x, y - h], [x + w, y], [x, y + h]])}" fill="url(#ig-plane)" stroke="#4f78b0" stroke-width="1" stroke-linejoin="round" opacity="${op}"/>`;
// A blade of the scissors: from the handle (x1, y1) to the tip (x2, y2), w wide at the pivot end.
const blade = (x1, y1, x2, y2, w) => { const L = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / L * w / 2, ny = (x2 - x1) / L * w / 2;
  return `<path d="${P([[x1 + nx, y1 + ny], [x2, y2], [x1 - nx, y1 - ny]])}" fill="url(#ig-st)" stroke="#3b4652" stroke-width="1" stroke-linejoin="round"/>`; };

const eye = (x, y, s = 1) => `<path d="M${x - 9 * s} ${y}C${x - 6 * s} ${y - 5 * s} ${x + 6 * s} ${y - 5 * s} ${x + 9 * s} ${y}C${x + 6 * s} ${y + 5 * s} ${x - 6 * s} ${y + 5 * s} ${x - 9 * s} ${y}z" fill="#fff" stroke="#3b4652" stroke-width="1.1" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="${3.3 * s}" fill="url(#ig-disk)"/><circle cx="${x}" cy="${y}" r="${1.4 * s}" fill="#0f2747"/><circle cx="${x - 1.1 * s}" cy="${y - 1.1 * s}" r="${.7 * s}" fill="#fff"/>`;
const I = {};
// ---- files and environments
I.new = page();
I.partNew = page(3.5, 2, 13, 18) + box(17, 16.5, 4.2, 4.2, 4.2);
I.open = `<path d="M2.5 6.2h6.2l2 2h9.2V19h-17.4z" fill="#dca33a" stroke="#8a5f10" stroke-width="1" stroke-linejoin="round"/><path d="M2.5 19.2l2.6-8.4h17.2l-2.6 8.4z" fill="url(#ig-folder)" stroke="#8a5f10" stroke-width="1" stroke-linejoin="round"/>`;
I.save = `<path d="M3.5 4.5a1 1 0 011-1h12.6l3.4 3.4v12.6a1 1 0 01-1 1h-15a1 1 0 01-1-1z" fill="url(#ig-disk)" stroke="#173d78" stroke-width="1" stroke-linejoin="round"/><rect x="7" y="3.5" width="9" height="6" fill="#eef2f6" stroke="#173d78" stroke-width=".8"/><rect x="12.6" y="4.6" width="2" height="3.8" fill="#3b4652"/><rect x="6.5" y="13" width="11" height="7.5" rx=".5" fill="#fff" stroke="#173d78" stroke-width=".8"/><path d="M8.5 15.5h7M8.5 18h7" stroke="#b7c2cf" stroke-width="1"/>`;
I.undo = tube('M8 9.5h6.5a4.8 4.8 0 010 9.6H10', 4.2, 9.5, 180);
I.redo = `<g transform="translate(24 0) scale(-1 1)">${I.undo}</g>`;
I.delete = box(9.5, 10.5, 5.5, 5.5, 5.5) + xmark(.66, 15.2, 15.2);
I.step = page(3, 2, 13, 18) + box(9.5, 12, 4, 4, 4) + arrow(12, 19, 22, 19, 2.2, 'url(#ig-green)', '#1f6b2a');
I.png = `<rect x="2.5" y="4.5" width="19" height="15" rx="1" fill="#fff" stroke="#6b7785" stroke-width="1"/><rect x="4" y="6" width="16" height="12" fill="url(#ig-sky)"/><path d="M4 18l5-6 3.5 3.5 2.5-2.5 5 5z" fill="url(#ig-green)" stroke="#1f6b2a" stroke-width=".7" stroke-linejoin="round"/><circle cx="16" cy="9.2" r="1.8" fill="#ffd34d" stroke="#b8860b" stroke-width=".5"/>`;
I.library = books();
I.libSave = books() + badge(18.5, 17.5);
I.sample = `<rect x="2" y="14" width="20" height="5" rx="2.5" fill="url(#ig-st)" stroke="#56606b" stroke-width="1"/><circle cx="4.6" cy="16.5" r="1.4" fill="#8a949f" stroke="#56606b" stroke-width=".7"/><circle cx="19.4" cy="16.5" r="1.4" fill="#8a949f" stroke="#56606b" stroke-width=".7"/>` + box(10, 11, 4, 4, 3) + box(17, 9.5, 2.8, 2.8, 2.6, 'steel');
I.part = box(12, 13, 8, 8, 7.5);
I.back = arrow(20.5, 12, 3, 12, 4.2);
I.assembly = cyl(16.5, 5, 4, 2, 8.5, 'steel') + box(9.5, 14.5, 6.5, 6.5, 6.5);
I.motion = gear(10, 13, 7.2, 5.4, 9) + tube('M13.5 4.6a7 7 0 016.6 7.8', 19.9, 13.6, 96, 'green');
I.props = `<rect x="3.5" y="3" width="17" height="18" rx="1" fill="url(#ig-page)" stroke="#6b7785" stroke-width="1"/><rect x="3.5" y="3" width="17" height="6" rx="1" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/><path d="M11.5 6h6.5" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><path d="M6.5 12.5h4M12 12.5h6M6.5 15.5h4M12 15.5h6M6.5 18.5h4M12 18.5h6" stroke="#8a949f" stroke-width="1.2" stroke-linecap="round"/>` + box(8, 6, 2.4, 2.4, 2.4);
// Help: a blue sphere with a question mark
I.help = `<circle cx="12" cy="12" r="9.5" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/><ellipse cx="10" cy="8" rx="4.5" ry="2.6" fill="#fff" opacity=".28"/><path d="M9.2 9.4a2.9 2.9 0 115 2c-.9.8-2.2 1.3-2.2 2.9v.6" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.35" fill="#fff"/>`;
// ---- assembly and layout commands
I.select = cursor();
I.move = arrow(12, 12, 12, 2.3, 2.1) + arrow(12, 12, 12, 21.7, 2.1) + arrow(12, 12, 2.3, 12, 2.1) + arrow(12, 12, 21.7, 12, 2.1) + `<circle cx="12" cy="12" r="2.2" fill="#fff" stroke="#1d4f9e" stroke-width="1"/>`;
I.rotate = box(12, 14, 4, 4, 4) + tube('M5.2 15.5A7.5 7.5 0 1119 15.5', 19, 15.6, 105);
I.insert = box(10.5, 12, 8, 8, 8) + badge(18.5, 18.5);
I.mate = box(12, 7.5, 6.5, 6.5, 3, 'steel') + box(12, 19.5, 6.5, 6.5, 3) + arrow2(12, 10.8, 12, 18.8, 1.8);
I.fix = `<path d="M8.6 15.4L3.5 20.5" stroke="#6b7785" stroke-width="1.6" stroke-linecap="round"/><path d="M6.8 11.9l5.3 5.3 1.6-1.6-.4-2.4 3.9-3.9 1.8.4 1.2-1.2-5.4-5.4-1.2 1.2.4 1.8-3.9 3.9-2.4-.4z" fill="url(#ig-red)" stroke="#8e1b1b" stroke-width="1" stroke-linejoin="round"/>`;
I.detach = `<rect x="2.5" y="8.5" width="9" height="7" rx="3.5" fill="none" stroke="#1d4f9e" stroke-width="2.6"/><rect x="2.5" y="8.5" width="9" height="7" rx="3.5" fill="none" stroke="#7fb3f0" stroke-width="1.2"/><rect x="12.5" y="8.5" width="9" height="7" rx="3.5" fill="none" stroke="#1d4f9e" stroke-width="2.6"/><rect x="12.5" y="8.5" width="9" height="7" rx="3.5" fill="none" stroke="#7fb3f0" stroke-width="1.2"/><path d="M12 3.5v3M9 4.5l1.3 2M15 4.5l-1.3 2M12 20.5v-3M9 19.5l1.3-2M15 19.5l-1.3-2" stroke="#c62828" stroke-width="1.2" stroke-linecap="round"/>`;
I.copy = box(16.5, 8.5, 5, 5, 5, 'steel') + box(10, 15, 7, 7, 7);
// Interference Detection: two blocks cutting into each other, the shared volume in red
I.interf = box(9.5, 12.5, 6, 6, 6, 'steel') + box(15, 13.5, 5, 5, 5) + `<path d="M11.2 11.6l3.8-1.9 2.2 1.1-3.8 1.9z" fill="url(#ig-red)" stroke="#8e1b1b" stroke-width=".8" stroke-linejoin="round"/>`;
// Measure: a steel rule with a dimension line and its arrows above it
I.measure = `<path d="${P([[2.5, 15], [21.5, 15], [21.5, 20.5], [2.5, 20.5]])}" fill="url(#ig-st)" stroke="#56606b" stroke-width="1" stroke-linejoin="round"/><path d="M5.5 15v2.4M8.5 15v1.4M11.5 15v2.4M14.5 15v1.4M17.5 15v2.4" stroke="#56606b" stroke-width="1"/><path d="M3.5 4.5v7M20.5 4.5v7" stroke="${INK}" stroke-width="1"/>` + arrow(12, 8, 3.8, 8, 1.3) + arrow(12, 8, 20.2, 8, 1.3);
I.explode = box(12, 6.5, 5.8, 5.8, 2.8, 'steel') + box(12, 19.5, 5.8, 5.8, 2.8) + arrow(3.3, 15, 3.3, 6.5, 1.8) + arrow(20.7, 9, 20.7, 17.5, 1.8);
I.bom = `<rect x="4.5" y="3.5" width="15" height="17" rx="1" fill="url(#ig-page)" stroke="#6b7785" stroke-width="1"/><path d="M7 7.5h10M7 11h10M7 14.5h10M7 18h6" stroke="${SK}" stroke-width="1.2"/><path d="M14.5 3.5v17" stroke="#6b7785" stroke-width=".8"/>`;
I.positions = box(11.5, 13, 7.5, 7.5, 7.5, 'steel') + `<path d="M15 1.5h5.6v10.2l-2.8-2.3-2.8 2.3z" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1" stroke-linejoin="round"/>`;
I.rot90 = box(12, 15, 6, 6, 5) + tube('M4 8.5Q12 1 20 8.5', 20.3, 8.8, 40);
// ---- part features
I.extrude = `<path d="${P([[11, 20], [18, 16.5], [11, 13], [4, 16.5]])}" fill="none" stroke="${SK}" stroke-width="1.2" stroke-dasharray="1.6 1"/>` + box(11, 13, 7, 7, 7) + arrow(21, 18, 21, 2.5, 1.9);
I.revolve = cyl(11, 6.5, 6.2, 2.4, 11) + tube('M2 13.2a9.4 3.4 0 0016.5 2.6', 18.6, 15.7, -38);
I.cut = box(12, 13, 8, 8, 7.5) + `<path d="${P([[12, 11.4], [15.6, 9.2], [12, 7], [8.4, 9.2]])}" fill="url(#ig-dk)" stroke="#5a3e0c" stroke-width="1" stroke-linejoin="round"/><path d="${P([[8.4, 9.2], [12, 7], [15.6, 9.2], [12, 7.8]])}" fill="#3a2706" opacity=".45"/>`;
I.rcut = cyl(12, 5.5, 7, 2.7, 13) + `<path d="M5 10.5a7 2.7 0 0014 0v2.6a7 2.7 0 01-14 0z" fill="url(#ig-dk)" stroke="#5a3e0c" stroke-width=".8"/>`;
I.fillet = box(12, 13, 8, 8, 7.5) + `<path d="M10.3 12.1Q12 14.2 13.7 12.1V19.6Q12 21.7 10.3 19.6z" fill="url(#ig-round)" stroke="${SK}" stroke-width="1"/>`;
I.chamfer = box(12, 13, 8, 8, 7.5) + `<path d="M10.3 12.1L12 13l1.7-.9V19.6L12 20.5l-1.7-.9z" fill="#fbe7a9" stroke="${SK}" stroke-width="1" stroke-linejoin="round"/>`;
I.hole = box(12, 13.5, 8, 8, 7) + `<ellipse cx="12" cy="9.5" rx="4.6" ry="2.3" fill="#d6a33f" stroke="#5a3e0c" stroke-width=".8"/><ellipse cx="12" cy="9.6" rx="3" ry="1.5" fill="url(#ig-dk)" stroke="#3a2706" stroke-width=".8"/>`;
I.lpattern = arrow(2.5, 21.8, 21.5, 12.3, 1.3) + box(17.5, 8.4, 4.2, 4.2, 4.2, 'steel') + box(11.5, 11.4, 4.2, 4.2, 4.2, 'steel') + box(5.5, 14.4, 4.2, 4.2, 4.2);
I.cpattern = `<ellipse cx="12" cy="14" rx="9.6" ry="4.8" fill="none" stroke="${SK}" stroke-width="1" stroke-dasharray="2 1.3"/>` + box(12, 8.4, 4.2, 4.2, 4.2, 'steel') + box(5.8, 15.6, 4.2, 4.2, 4.2) + box(18.2, 15.6, 4.2, 4.2, 4.2, 'steel');
I.mirror = box(6.5, 11, 3.5, 3.5, 8) + `<path d="${P([[10.5, 6], [13.5, 4.5], [13.5, 19], [10.5, 20.5]])}" fill="url(#ig-plane)" opacity=".85" stroke="#4f78b0" stroke-width="1" stroke-dasharray="1.8 1"/>` + box(17.5, 8.8, 3.5, 3.5, 8);
// ---- sketch
I.sketch = paper() + skl('M5.5 17.5h8v-6h-8z') + pencil(17.6, 8.8, 45);
I.exitSketch = paper() + skl('M5.5 17.5h8v-6h-8z') + arrow(12, 9, 22.5, 9, 2.6, 'url(#ig-green)', '#1f6b2a');
I.dim = `<rect x="4" y="15" width="16" height="5.5" fill="url(#ig-st)" stroke="#56606b" stroke-width="1"/><path d="M4.5 14V6.5M19.5 14V6.5" stroke="${INK}" stroke-width="1"/>` + skl('M7.5 10h9', ' stroke-width="1.2"') + `<path d="M4.6 10l3.4-2v4zM19.4 10l-3.4-2v4z" fill="${SK}"/><rect x="8.4" y="2" width="7.2" height="5" rx=".6" fill="#fff" stroke="${SK}" stroke-width="1"/><path d="M10.3 4.5h3.4" stroke="${SK}" stroke-width="1.2"/>`;
I.line = skl('M4.5 19L19.5 5') + pt(4.5, 19) + pt(19.5, 5);
I.rect = skl('M4 6.5h16v11H4z') + pt(4, 6.5) + pt(20, 6.5) + pt(20, 17.5) + pt(4, 17.5);
I.slot = skl('M8 7h8a5 5 0 010 10H8a5 5 0 010-10z') + `<path d="M8 12h8" stroke="${SK}" stroke-width="1" stroke-dasharray="2.2 1 .8 1"/>` + pt(8, 12) + pt(16, 12);
I.circle = skl('M19.5 12a7.5 7.5 0 11-15 0 7.5 7.5 0 0115 0z') + `<path d="M12 9.5v5M9.5 12h5" stroke="${SK}" stroke-width="1"/>` + pt(19.5, 12);
I.arc = skl('M4 17.5A8.5 8.5 0 0120 17.5') + pt(4, 17.5) + pt(20, 17.5) + pt(12, 5.6);
I.point = `<path d="M12 3.5v17M3.5 12h17" stroke="${SK}" stroke-width="1" stroke-dasharray="1.5 1.2" opacity=".6"/><circle cx="12" cy="12" r="3.3" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/>`;
I.trim = `<path d="M2.5 19.5H8.5M15.5 19.5h6" stroke="${SK}" stroke-width="1.6" stroke-linecap="round"/><path d="M8.5 19.5h7" stroke="#e5483d" stroke-width="1.6" stroke-dasharray="1.6 1.2"/>` + blade(9, 8.2, 15.4, 17.6, 2.6) + blade(15, 8.2, 8.6, 17.6, 2.6) + `<circle cx="7.4" cy="5.2" r="2.6" fill="none" stroke="#c62828" stroke-width="1.8"/><circle cx="16.6" cy="5.2" r="2.6" fill="none" stroke="#c62828" stroke-width="1.8"/><circle cx="12" cy="12.4" r="1.1" fill="#56606b" stroke="#fff" stroke-width=".5"/>`;
// Convert Entities: a gray model edge with its blue copy projected onto the sketch below
I.convert = `<path d="M5 3.5h11l3.5 3.5v5.5H8.5L5 9z" fill="#dde2e8" stroke="#6b7785" stroke-width="1.2" stroke-linejoin="round"/><path d="M8.5 12.5V9H5M8.5 9l11-2" fill="none" stroke="#6b7785" stroke-width="1"/><path d="M12 13.6v3.2" stroke="${INK}" stroke-width="1.2"/><path d="M10.3 15.4L12 17.2l1.7-1.8" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 20.5h18" stroke="${SK}" stroke-width="1.8" stroke-linecap="round"/>` + pt(3, 20.5) + pt(21, 20.5);
I.construction = `<circle cx="12" cy="12" r="8" fill="none" stroke="${SK}" stroke-width="1.6" stroke-dasharray="3.2 1.5 1 1.5"/>` + `<path d="M4 20L20 4" stroke="${SK}" stroke-width="1.6" stroke-dasharray="3.2 1.5 1 1.5"/>` + pt(12, 12);
// ---- managers, confirmation corner, views, motion
I.tree = `<path d="M6 6v12.5M6 6.5h4.5M6 12.5h4.5M6 18.5h4.5" fill="none" stroke="${INK}" stroke-width="1"/><rect x="3.5" y="2" width="5" height="4" fill="url(#ig-gl)" stroke="#7a5512" stroke-width=".8"/><rect x="10.5" y="4.5" width="10" height="4" fill="url(#ig-plane)" stroke="#4f78b0" stroke-width=".8"/><rect x="10.5" y="10.5" width="10" height="4" fill="url(#ig-gl)" stroke="#7a5512" stroke-width=".8"/><rect x="10.5" y="16.5" width="10" height="4" fill="url(#ig-gl)" stroke="#7a5512" stroke-width=".8"/>`;
I.pm = panel() + check(.46, 11.6, 9.6) ;
I.ok = `<path d="M3.6 12.6l3-3 3.6 3.6 7.6-7.7 3 3-10.6 10.7z" fill="url(#ig-green)" stroke="#1f6b2a" stroke-width="1" stroke-linejoin="round"/>`;
I.cancel = xmark(.9);
// Rebuild: a traffic light, as on the Modify box in SolidWorks.
I.rebuild = `<rect x="8" y="2.5" width="8" height="19" rx="2" fill="#3b4652" stroke="#1d232a" stroke-width="1"/><circle cx="12" cy="7" r="2.1" fill="#e5483d"/><circle cx="12" cy="12" r="2.1" fill="#f2b632"/><circle cx="12" cy="17" r="2.1" fill="#3fae4f"/>`;
// Reverse the sense of a dimension.
I.reverse = tube('M4.5 8.5H15.2', 15, 8.5, 0) + tube('M19.5 15.5H8.8', 9, 15.5, 180);
I.fit = `<circle cx="10" cy="10" r="6.8" fill="url(#ig-lens)" stroke="#56606b" stroke-width="2.6"/><circle cx="10" cy="10" r="6.8" fill="none" stroke="#e8ecf0" stroke-width="1"/>` + box(10, 11.4, 3, 3, 3) + `<path d="M15.3 15.3l5.6 5.6" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
I.iso = box(13.5, 12.5, 7.5, 7.5, 7.5, 'steel') + `<path d="M3.5 21V15.8M3.5 21l4.4-2.2M3.5 21l-2-1" fill="none" stroke="${SK}" stroke-width="1.3" stroke-linecap="round"/>`;
I.top = box(12, 13, 8, 8, 7.5, 'steel', { top: 'blue' });
I.front = box(12, 13, 8, 8, 7.5, 'steel', { left: 'blue' });
I.right = box(12, 13, 8, 8, 7.5, 'steel', { right: 'blue' });
I.normal = box(12, 15, 7.5, 7.5, 6, 'steel', { top: 'blue' }) + arrow(12, 11.3, 12, 1.5, 1.8);
I.play = tri([[6.5, 4], [19.5, 12], [6.5, 20]]);
I.pause = bar(6, 4.5, 4.2, 15) + bar(13.8, 4.5, 4.2, 15);
I.stepFwd = tri([[4.5, 5], [15, 12], [4.5, 19]]) + bar(16, 5, 3.6, 14);
// Record Video: a red record dot; Stop: a red square.
I.rec = `<circle cx="12" cy="12" r="8.6" fill="#fff" stroke="#6b7785" stroke-width="1"/><circle cx="12" cy="12" r="5.2" fill="url(#ig-red)" stroke="#8e1b1b" stroke-width="1"/>`;
I.recStop = `<rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="url(#ig-red)" stroke="#8e1b1b" stroke-width="1"/>`;
I.reset = bar(4.5, 5, 3.6, 14) + tri([[20, 5], [9.5, 12], [20, 19]], 'blue');
// Line Logic: an IF diamond with a THEN box and the line between them (a rule as a PLC ladder would read it)
I.logic = `<path d="M7.5 2.5l5 5-5 5-5-5z" fill="url(#ig-gt)" stroke="#7a5512" stroke-width="1" stroke-linejoin="round"/><path d="M7.5 12.5v4.5h4" fill="none" stroke="${INK}" stroke-width="1.2"/>`
  + `<rect x="11.5" y="13.5" width="10" height="7" rx="1" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/><path d="M12.5 7.5h5.5v6" fill="none" stroke="${INK}" stroke-width="1.2" stroke-dasharray="1.6 1"/>`
  + `<path d="M14 17h5" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>`;
// Program: an SFC chart — the initial step (double box), a transition bar, the next step, and a jump back on the left
I.prog = `<rect x="7" y="2" width="10" height="6.5" rx=".5" fill="url(#ig-page)" stroke="#1d4f9e" stroke-width="1"/><rect x="8.6" y="3.6" width="6.8" height="3.3" fill="none" stroke="#1d4f9e" stroke-width=".8"/>`
  + `<path d="M12 8.5v7" stroke="${INK}" stroke-width="1.2"/><path d="M9 12h6" stroke="${INK}" stroke-width="2"/>`
  + `<rect x="7" y="15.5" width="10" height="6.5" rx=".5" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/><path d="M7 18.7H3.5V5.2H7" fill="none" stroke="${INK}" stroke-width="1" stroke-dasharray="1.6 1"/>`;
// Statistics: a bar chart with a rising trend
I.stats = `<path d="M3 3.5V20.5H21.5" fill="none" stroke="${INK}" stroke-width="1.2"/>` + bar(5.5, 13, 3.2, 7) + bar(10, 9, 3.2, 11) + bar(14.5, 11, 3.2, 9)
  + `<rect x="19" y="5" width="2.4" height="15" rx=".6" fill="url(#ig-green)" stroke="#1f6b2a" stroke-width="1"/>`;
// View Through Camera: a camera body with its view cone opening toward the viewer
I.thru = `<path d="M11 12L22 4.5v15z" fill="${FOV}" stroke="${FOVL}" stroke-width=".9" stroke-linejoin="round" opacity=".75"/>`
  + `<rect x="1.5" y="6.5" width="7.5" height="11" rx="1.2" fill="url(#ig-dt)" stroke="#0b0d10" stroke-width="1"/><path d="M2.6 7.6h5.3" stroke="#9aa2ab" stroke-width="1" stroke-linecap="round"/><rect x="9" y="8.6" width="2.4" height="6.8" fill="url(#ig-dh)" stroke="#0b0d10" stroke-width="1"/><ellipse cx="11.4" cy="12" rx="1.1" ry="3.3" fill="url(#ig-glass)" stroke="#0b0d10" stroke-width=".8"/>` + eye(18.4, 12, .5);
// Photo eye and reject pusher (Properties actions)
I.eye2 = box(19.2, 6.6, 1.2, 3, 6.2, 'red') + `<path d="M8.2 14.4L18.6 9.2" stroke="#7fe08a" stroke-width="2.6" stroke-linecap="round"/><path d="M8.2 14.4L18.6 9.2" stroke="#1f8f3a" stroke-width="1.1" stroke-linecap="round"/>` + box(6.5, 11, 3, 3.4, 8.5, 'amber') + `<ellipse cx="8.2" cy="14.4" rx=".9" ry="1.2" fill="#1d2126"/>`;
// ---- FeatureManager tree
I.plane = plane(12, 12, 9.5, 5.5);
I.eye = eye(12, 12);
I.eyeOff = eye(12, 12) + `<path d="M4 20L20 4" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M4 20L20 4" stroke="#c0392b" stroke-width="1.8" stroke-linecap="round"/>`;
// Hide/Show Planes for the heads-up toolbar: two origin planes with an eye in front
I.planes = plane(10, 9, 8, 4.2, .9) + plane(13, 13.5, 8, 4.2) + eye(16.5, 18.5, .62);

I.origin = arrow(8, 16, 8, 3.5, 1.5, 'url(#ig-green)', '#1f6b2a') + arrow(8, 16, 20.5, 16, 1.5, 'url(#ig-red)', '#8e1b1b') + `<circle cx="8" cy="16" r="2.2" fill="url(#ig-blue)" stroke="#1d4f9e" stroke-width="1"/>`;
I.skItem = paper() + skl('M5.5 17.5h10v-8h-10z');
I.import = box(10, 14, 6.5, 6.5, 6.5, 'steel') + arrow(22, 4, 15, 9.5, 2);
// ---- mate types
I.m_coin = box(12, 10, 7.5, 7.5, 3, 'steel') + box(12, 16.5, 7.5, 7.5, 3) + `<path d="M4.5 13.2L12 16.9l7.5-3.7" fill="none" stroke="${SK}" stroke-width="1.3"/>`;
I.m_para = box(12, 8, 8, 8, 2.4, 'steel') + box(12, 17, 8, 8, 2.4) + `<path d="M21.5 6.5v11" stroke="${SK}" stroke-width="1.2"/><path d="M20 6.5h3M20 17.5h3" stroke="${SK}" stroke-width="1.2"/>`;
I.m_perp = box(10, 17, 8, 4, 3) + box(15, 13.5, 2.5, 2.5, 9, 'steel') + `<path d="M3 6v4h4" fill="none" stroke="${SK}" stroke-width="1.2"/>`;
I.m_conc = cyl(12, 7, 8.5, 3.2, 10) + `<ellipse cx="12" cy="7" rx="4.2" ry="1.6" fill="url(#ig-dk)" stroke="#5a3e0c" stroke-width=".8"/>` + cyl(12, 3.5, 2.8, 1.1, 5, 'steel') + `<path d="M12 1v22" stroke="${SK}" stroke-width="1" stroke-dasharray="2.4 1 .8 1"/>`;
I.m_dist = box(12, 6.5, 7, 7, 2.2, 'steel') + box(12, 17.5, 7, 7, 2.2) + `<path d="M21 5.5v12" stroke="${SK}" stroke-width="1.1"/><path d="M21 5.5l-1.6 2.6h3.2zM21 17.5l-1.6-2.6h3.2z" fill="${SK}"/>`;
I.m_angle = `<path d="${P([[2, 19], [16, 19], [22, 15], [8, 15]])}" fill="url(#ig-gt)" stroke="#7a5512" stroke-width="1" stroke-linejoin="round"/><path d="${P([[2, 19], [13, 5], [19, 2], [8, 15]])}" fill="url(#ig-st)" stroke="#56606b" stroke-width="1" stroke-linejoin="round"/>` + skl('M11 19a8 8 0 00-2.2-5.6', ' stroke-width="1.2"');
I.m_lock = `<path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="#56606b" stroke-width="2.2"/><path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="#c7ced6" stroke-width="1"/><rect x="5" y="10.5" width="14" height="10" rx="1.2" fill="url(#ig-folder)" stroke="#8a5f10" stroke-width="1"/><circle cx="12" cy="15" r="1.4" fill="#5a3e0c"/><path d="M12 15.5v2.6" stroke="#5a3e0c" stroke-width="1.2"/>`;
I.m_profile = box(12, 17, 8.5, 8.5, 3) + box(12, 10, 4.5, 4.5, 6, 'steel') + `<path d="M12 1v22" stroke="${SK}" stroke-width="1" stroke-dasharray="2.4 1 .8 1"/>`;
I.m_sym = box(5.5, 13, 3, 3, 6, 'steel') + `<path d="${P([[10.5, 6], [13.5, 4.5], [13.5, 19], [10.5, 20.5]])}" fill="url(#ig-plane)" opacity=".85" stroke="#4f78b0" stroke-width="1" stroke-dasharray="1.8 1"/>` + box(18.5, 10, 3, 3, 6, 'steel');
I.m_width = `<path d="M2.5 8v13M21.5 8v13" stroke="#7a5512" stroke-width="2.4"/>` + box(12, 13, 4, 4, 8, 'steel') + `<path d="M3.5 4.5h17" stroke="${SK}" stroke-width="1.1"/><path d="M3 4.5l2.6-1.6v3.2zM21 4.5l-2.6-1.6v3.2z" fill="${SK}"/>`;
I.m_path = tube('M2.5 19c4-10 8 2 11.5-6s3-6 4-6', 17.8, 7, 0) + `<circle cx="9" cy="13.8" r="3" fill="url(#ig-gl)" stroke="#7a5512" stroke-width="1"/>`;
// Linear/Linear Coupler: a gold block and a steel block, each with its own short arrow (one along x, one along y), and a
// dashed link between them, as SolidWorks draws it (not the two opposite arrows of Reverse)
I.m_coupler = box(6.5, 14.5, 3.5, 3.5, 3.5) + arrow(3.5, 22.5, 11, 18.75, 1.6) + box(17, 8, 3.5, 3.5, 3.5, 'steel') + arrow(23, 16, 17, 13, 1.6)
  + `<path d="M9.5 12.2L14.6 9.6" stroke="${SK}" stroke-width="1" stroke-dasharray="1.6 1"/>`;
I.m_limdist = box(12, 5.5, 7, 7, 2, 'steel') + box(12, 18, 7, 7, 2) + `<path d="M9 6.5v11M15 9v6.5" stroke="${SK}" stroke-width="1.1"/><path d="M9 6.5l-1.5 2.4h3zM9 17.5l-1.5-2.4h3zM15 9l-1.5 2.4h3zM15 15.5l-1.5-2.4h3z" fill="${SK}"/>`;
I.m_limang = `<path d="${P([[2, 20], [16, 20], [22, 16.5], [8, 16.5]])}" fill="url(#ig-gt)" stroke="#7a5512" stroke-width="1" stroke-linejoin="round"/><path d="${P([[2, 20], [11, 4.5], [17, 2], [8, 16.5]])}" fill="url(#ig-st)" stroke="#56606b" stroke-width="1" stroke-linejoin="round" opacity=".9"/>` + skl('M14 20a10 10 0 00-1.6-6.4', ' stroke-width="1.1" stroke-dasharray="1.8 1"') + skl('M10.5 20a7 7 0 00-1-3.8', ' stroke-width="1.1"');
I.m_tan = box(12, 15, 8.5, 8.5, 3) + `<ellipse cx="12" cy="8.2" rx="6.2" ry="2.4" fill="url(#ig-sc)" stroke="#56606b" stroke-width="1"/><path d="M5.8 8.2v-3.4M18.2 8.2v-3.4" stroke="#56606b" stroke-width="1"/><ellipse cx="12" cy="4.8" rx="6.2" ry="2.4" fill="#e7ebef" stroke="#56606b" stroke-width="1"/><path d="M2.5 10.6h19" stroke="${SK}" stroke-width="1.1" stroke-dasharray="2.2 1"/>`;
I.m_hinge = `<rect x="3" y="5" width="7.5" height="15" rx=".8" fill="url(#ig-gl)" stroke="#7a5512" stroke-width="1"/><rect x="13.5" y="5" width="7.5" height="15" rx=".8" fill="url(#ig-st)" stroke="#56606b" stroke-width="1"/>` + cyl(12, 3, 2.2, .9, 18, 'steel') + `<path d="M12 1v22" stroke="${SK}" stroke-width="1" stroke-dasharray="2.4 1 .8 1"/>`;
I.m_slot = `<rect x="2.5" y="7" width="19" height="10" rx="1" fill="url(#ig-gl)" stroke="#7a5512" stroke-width="1"/><rect x="5" y="10" width="14" height="4" rx="2" fill="#5a3e0c"/><circle cx="9" cy="12" r="2.6" fill="url(#ig-sc)" stroke="#56606b" stroke-width="1"/>` + arrow(13, 4.5, 20, 4.5, 1.4) + arrow(11, 19.5, 4, 19.5, 1.4);
I.m_gear = gear(8.5, 9.5, 6, 4.6, 8) + gear(16.5, 16, 5, 3.8, 7);
I.m_rack = gear(12, 8, 6.4, 4.8, 8) + `<path d="M2 21h20v-4h-1.5l-1-1.6h-1l-1 1.6h-1.5l-1-1.6h-1l-1 1.6h-1.5l-1-1.6h-1l-1 1.6h-1.5l-1-1.6h-1l-1 1.6H2z" fill="url(#ig-gl)" stroke="#7a5512" stroke-width=".8" stroke-linejoin="round"/>`;
I.m_screw = `<rect x="10" y="1.5" width="4" height="21" rx="1" fill="url(#ig-sc)" stroke="#56606b" stroke-width="1"/><path d="M10 5l4 -1.6M10 8l4 -1.6M10 11l4 -1.6M10 14l4 -1.6M10 17l4 -1.6M10 20l4 -1.6" stroke="#56606b" stroke-width=".8"/><rect x="5" y="9.5" width="14" height="6" rx="1" fill="url(#ig-gl)" stroke="#7a5512" stroke-width="1"/>`;
// ---- library row buttons
I.pen = pencil(12, 12, 45, 1.25);
I.bin = `<path d="M6 7.5h12l-1.1 13.2H7.1z" fill="url(#ig-st)" stroke="#56606b" stroke-width="1" stroke-linejoin="round"/><path d="M9.5 10v8.5M12 10v8.5M14.5 10v8.5" stroke="#8a949f" stroke-width="1"/><rect x="4.5" y="5" width="15" height="2.5" rx=".6" fill="url(#ig-st)" stroke="#56606b" stroke-width="1"/><path d="M9.5 5V3.5h5V5" fill="none" stroke="#56606b" stroke-width="1"/>`;

export const ICONS = I;

// ---------------------------------------------------------------------------------------------------------------
// Equipment icons, 32 × 32. A small 3D toolkit in the box() projection: x goes 1 right and ½ up, y 1 left and ½ up,
// z 1 up (screen units), seen from (−x, −y, +z): the faces at x min ("left"), y min ("right") and z max (top) show.
let O = [16, 16];
const pj = (x, y, z) => [O[0] + x - y, O[1] - (x + y) / 2 - z];
// at() draws an icon around the origin (ox, oy), then scales and moves it so that it fits 1.5…30.5 (up to 1.15×
// bigger when small), centred.
const at = (ox, oy, f) => {
  const o = O, w = [LW, DW]; O = [ox, oy]; LW = 1.1; DW = .8; BB = [1e9, 1e9, -1e9, -1e9];
  const s = f(), [x0, y0, x1, y1] = [BB[0] - .55, BB[1] - .55, BB[2] + .55, BB[3] + .55]; O = o; [LW, DW] = w; BB = null;
  const k = Math.min(29 / (x1 - x0), 29 / (y1 - y0), 1.15), tx = 16 - k * (x0 + x1) / 2, ty = 16 - k * (y0 + y1) / 2;
  return Math.abs(k - 1) < .005 && Math.abs(tx) < .05 && Math.abs(ty) < .05 ? s : `<g transform="translate(${r2(tx)} ${r2(ty)})${Math.abs(k - 1) < .005 ? '' : ` scale(${r2(k)})`}">${s}</g>`;
};
const pth = (pts, fill, stroke = 'none', w = DW, extra = '') => (recAll(pts), '') + `<path d="${P(pts)}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round"${extra}/>`;
const p3 = (pts, ...a) => pth(pts.map(p => pj(...p)), ...a);
const ln = (pts, stroke, w = DW, extra = '') => (recAll(pts), '') + `<path d="M${pts.map(p => r2(p[0]) + ' ' + r2(p[1])).join('L')}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const l3 = (pts, ...a) => ln(pts.map(p => pj(...p)), ...a);
// a box from the corner (x, y, z) with sizes sx, sy, sz
const B = (x, y, z, sx, sy, sz, tone = 'steel', faces) => { const F = pj(x, y, z + sz); return box(F[0], F[1], sy, sx, sz, tone, faces); };
// circles: the screen vectors of a unit radius in the plane across each axis, and the axis direction
const AX = { z: [[1, -.5], [-1, -.5]], x: [[-1, -.5], [0, -1]], y: [[1, -.5], [0, -1]] }, DIR = { x: [1, -.5], y: [-1, -.5], z: [0, -1] };
// an ellipse from its centre and two conjugate half-diameters (the image of a circle)
function ell(c, u, v, fill, stroke = 'none', w = LW, extra = '') {
  const sxx = u[0] * u[0] + v[0] * v[0], syy = u[1] * u[1] + v[1] * v[1], sxy = u[0] * u[1] + v[0] * v[1];
  const m = (sxx + syy) / 2, d = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy ** 2), deg = 90 * Math.atan2(2 * sxy, sxx - syy) / Math.PI;
  { const a = deg * Math.PI / 180, RX = Math.sqrt(m + d), RY = Math.sqrt(Math.max(0, m - d)), ex = Math.hypot(RX * Math.cos(a), RY * Math.sin(a)), ey = Math.hypot(RX * Math.sin(a), RY * Math.cos(a)); recAll([[c[0] - ex, c[1] - ey], [c[0] + ex, c[1] + ey]]); }
  const rot = Math.abs(deg) > .01 ? ` transform="rotate(${r2(deg)} ${r2(c[0])} ${r2(c[1])})"` : '';
  return `<ellipse cx="${r2(c[0])}" cy="${r2(c[1])}" rx="${r2(Math.sqrt(m + d))}" ry="${r2(Math.sqrt(Math.max(0, m - d)))}"${rot} fill="${fill}" stroke="${stroke}" stroke-width="${w}"${extra}/>`;
}
const sc = (v, k) => [v[0] * k, v[1] * k];
// a disc of radius r at (x, y, z) across the axis
const disc = (x, y, z, r, axis, fill, stroke = 'none', w = DW, extra = '') => ell(pj(x, y, z), sc(AX[axis][0], r), sc(AX[axis][1], r), fill, stroke, w, extra);
// points of that circle, from angle a0 to a1 (radians), n steps
const arcPts = (x, y, z, r, axis, a0, a1, n = 16) => { const c = pj(x, y, z), [u, v] = AX[axis]; return Array.from({ length: n + 1 }, (_, k) => { const a = a0 + (a1 - a0) * k / n; return [c[0] + r * (u[0] * Math.cos(a) + v[0] * Math.sin(a)), c[1] + r * (u[1] * Math.cos(a) + v[1] * Math.sin(a))]; }); };
// A cylinder of radius r along an axis from (x, y, z), len long. The near cap shows: the top for z, the start for x and y.
// r1 makes a cone (radius r1 at the far end).
function C(x, y, z, r, len, axis = 'z', tone = 'steel', cap, r1 = r) {
  const t = TONE[tone], [u0, v0] = AX[axis], D = DIR[axis];
  const c0 = axis === 'z' ? pj(x, y, z + len) : pj(x, y, z), d = axis === 'z' ? [0, len] : sc(D, len);
  const c1 = [c0[0] + d[0], c0[1] + d[1]], cr = (a, b) => a[0] * b[1] - a[1] * b[0];
  const t1 = Math.atan2(cr(v0, d), cr(u0, d)), m = t1 + Math.PI / 2, wv = [u0[0] * Math.cos(m) + v0[0] * Math.sin(m), u0[1] * Math.cos(m) + v0[1] * Math.sin(m)];
  const s = wv[0] * d[0] + wv[1] * d[1] > 0 ? 1 : -1;
  const e = (c, rr, a) => [c[0] + rr * (u0[0] * Math.cos(a) + v0[0] * Math.sin(a)), c[1] + rr * (u0[1] * Math.cos(a) + v0[1] * Math.sin(a))];
  const pts = [];
  for (let k = 0; k <= 16; k++) pts.push(e(c1, r1, t1 + s * Math.PI * k / 16));
  for (let k = 0; k <= 16; k++) pts.push(e(c0, r, t1 + s * Math.PI + s * Math.PI * k / 16));
  return pth(pts, axis === 'z' ? t.c : t.h, t.line, LW) + ell(c0, sc(u0, r), sc(v0, r), cap || t.top, t.line, LW);
}
// A convex prism standing along z: base polygon [[x, y], ...] counterclockwise seen from above, from z to z + h.
function PZ(pts, z, h, tone = 'steel', top) {
  const t = TONE[tone]; let s = '';
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], nx = dy, ny = -dx;
    if (-nx - ny > 1e-6) s += p3([[a[0], a[1], z + h], [b[0], b[1], z + h], [b[0], b[1], z], [a[0], a[1], z]], nx < ny ? t.left : t.right, t.line, LW); });
  return s + p3(pts.map(p => [p[0], p[1], z + h]), top || t.top, t.line, LW);
}
// A convex prism along x: section [[y, z], ...] counterclockwise (y right, z up), from x to x + len; glow lists face
// indices (edge i → i + 1) to draw lit.
function PX(sec, x, len, tone = 'dark', glow = []) {
  const t = TONE[tone]; let s = '';
  sec.forEach((a, i) => { const b = sec[(i + 1) % sec.length], dy = b[0] - a[0], dz = b[1] - a[1], ny = dz, nz = -dy;
    if (-ny + nz > 1e-6) s += p3([[x, a[0], a[1]], [x + len, a[0], a[1]], [x + len, b[0], b[1]], [x, b[0], b[1]]], glow.includes(i) ? TONE.glow.top : nz > Math.abs(ny) ? t.top : t.right, t.line, LW); });
  return s + p3(sec.map(p => [x, p[0], p[1]]), t.left, t.line, LW);
}
const rot2 = (pts, deg, cy = 0, cz = 0) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return pts.map(([y, z]) => [cy + (y - cy) * c - (z - cz) * s, cz + (y - cy) * s + (z - cz) * c]); };
const hexPts = (r, a0 = 0) => Array.from({ length: 6 }, (_, k) => [r * Math.cos(a0 + k * Math.PI / 3), r * Math.sin(a0 + k * Math.PI / 3)]);
// light: a ray (screen points), a soft pool on the floor
const ray = (a, b, w = 1) => ln([a, b], GLOW, w);
const r3 = (a, b, w) => ray(pj(...a), pj(...b), w);
const pool = (x, y, r, op = .6) => disc(x, y, 0, r, 'z', 'url(#ig-pool)', 'none', 0, ` opacity="${op}"`);
// a flat ring (annulus) lying on z: outer radius R, inner r, height h, the far inner wall drawn in wall
function ringZ(z, R, r, h, tone = 'dark', inner = TONE.glow.top, wall) {
  const t = TONE[tone], c = pj(0, 0, z + h), Rx = R * Math.SQRT2, Ry = R / Math.SQRT2, rx = r * Math.SQRT2, ry = r / Math.SQRT2, X = c[0], Y = c[1];
  recAll([[X - Rx, Y - Ry], [X + Rx, Y + h + Ry]]);
  const side = `<path d="M${r2(X - Rx)} ${r2(Y)}v${r2(h)}a${r2(Rx)} ${r2(Ry)} 0 0 0 ${r2(2 * Rx)} 0v${r2(-h)}z" fill="${t.c}" stroke="${t.line}" stroke-width="${LW}"/>`;
  const top = `<path d="M${r2(X - Rx)} ${r2(Y)}a${r2(Rx)} ${r2(Ry)} 0 1 0 ${r2(2 * Rx)} 0a${r2(Rx)} ${r2(Ry)} 0 1 0 ${r2(-2 * Rx)} 0zM${r2(X - rx)} ${r2(Y)}a${r2(rx)} ${r2(ry)} 0 1 0 ${r2(2 * rx)} 0a${r2(rx)} ${r2(ry)} 0 1 0 ${r2(-2 * rx)} 0z" fill-rule="evenodd" fill="${t.top}" stroke="${t.line}" stroke-width="${LW}"/>`;
  const hole = `<ellipse cx="${r2(X)}" cy="${r2(Y)}" rx="${r2(rx)}" ry="${r2(ry)}" fill="${inner}"/>`;
  const hw = Math.min(h, ry * 1.6);
  const far = `<path d="M${r2(X - rx)} ${r2(Y)}a${r2(rx)} ${r2(ry)} 0 0 1 ${r2(2 * rx)} 0v${r2(hw)}a${r2(rx)} ${r2(ry)} 0 0 0 ${r2(-2 * rx)} 0z" fill="${wall || t.left}" stroke="${t.line}" stroke-width="${DW}"/>`;
  return side + hole + far + top;
}
// a hatch of short lines across a bar from a to b (screen), every step, slanted by (sx, sy)
const hatch = (a, b, n, sx, sy, stroke, w = .7) => { let d = ''; recAll([a, b]); for (let k = 1; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; d += `M${r2(x - sx)} ${r2(y - sy)}L${r2(x + sx)} ${r2(y + sy)}`; } return `<path d="${d}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`; };
const gearBadge = (cx, cy) => (recAll([[cx - 5.4, cy - 5.4], [cx + 5.4, cy + 5.4]]), '') + `<circle cx="${cx}" cy="${cy}" r="5.4" fill="url(#ig-green)" stroke="#1f6b2a" stroke-width="1"/>` + gear(cx, cy, 3.6, 2.6, 7, '#fff', '#1f6b2a', 'url(#ig-green)').replace(/stroke-width="1"/g, 'stroke-width=".6"');

const E = {};
// ---- Motion
E.conveyor = at(10, 27.5, () => B(1.2, .8, 0, 1.6, 1.6, 7) + B(17, .8, 0, 1.6, 1.6, 7)
  + B(0, 0, 7, 20, 8, 3, 'conv', { top: 'rubber' })
  + [3.5, 9, 14.5].map(x => l3([[x, 1.6, 10], [x + 2.4, 4, 10], [x, 6.4, 10]], '#dfe5ea', 1.1)).join('')
  + [1.8, 18.2].map(x => disc(x, 0, 8.5, 1.2, 'y', TONE.steel.top, '#1b4d66', .8)).join(''));
E.convRoller = at(10, 27.5, () => B(1.2, .8, 0, 1.6, 1.6, 7) + B(17, .8, 0, 1.6, 1.6, 7)
  + B(0, 0, 7, 20, 8, 3, 'conv', { top: 'rubber' })
  + [17.5, 14, 10.5, 7, 3.5].map(x => C(x, .5, 9.4, 1.3, 7, 'y', 'steel')).join('') + B(0, 0, 7, 20, .9, 3.6, 'conv'));
E.rotary = at(16, 23.5, () => C(0, 0, 0, 8.2, 4, 'z', 'dark') + C(0, 0, 4, 9.6, 2.2, 'z', 'steel')
  + [[0, 5.6], [5.6, 0], [-5.6, 0], [0, -5.6]].sort((a, b) => (b[0] + b[1]) - (a[0] + a[1])).map(([x, y]) => B(x - 1.3, y - 1.3, 6.2, 2.6, 2.6, 2.2, 'dark')).join('')
  + (() => { const pts = arcPts(0, 0, 6.2, 10.6, 'z', Math.PI * .95, Math.PI * 1.95, 12); const d = 'M' + pts.map(p => r2(p[0]) + ' ' + r2(p[1])).join('L'), a = pts[pts.length - 2], b = pts[pts.length - 1]; recAll(pts, 1.2); recAll([b], 3.6);
    return tube(d, b[0], b[1], Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI).replace(/3\.4/, '3').replace(/1\.8/, '1.5'); })());
E.linear = at(11.5, 24, () => B(-5, .5, 0, 5, 5, 5.5, 'dark') + B(0, 0, 0, 18, 6, 4)
  + p3([[1.5, 2.2, 4], [16.5, 2.2, 4], [16.5, 3.8, 4], [1.5, 3.8, 4]], '#2e343a', '#0b0d10', .6)
  + B(7, -.6, 4, 6, 7.2, 2.6, 'gold') + B(-5, .5, 0, 5, 5, 5.5, 'dark')
  + arrow2(...pj(5, 3, 11), ...pj(17, 3, 11), 1.5));
// ---- Structure
E.base = at(13.5, 29, () => [[15, 9], [15, .5], [.5, 9], [.5, .5]].map(([x, y]) => B(x - .3, y - .3, 0, 2.2, 2.2, 1.4, 'dark') + B(x, y, 1.4, 1.6, 1.6, 9.6)).join('')
  + B(0, 0, 11, 17, 11, 2.5));
E.post = at(16, 26.5, () => B(-4.5, -4.5, 0, 9, 9, 1.6, 'dark') + B(-2.6, -2.6, 1.6, 5.2, 5.2, 21)
  + l3([[-2.6, 0, 3], [-2.6, 0, 21.5]], '#56606b', 1.1) + l3([[0, -2.6, 3], [0, -2.6, 21.5]], '#56606b', 1.1)
  + disc(0, 0, 22.6, .9, 'z', '#56606b'));
E.arm = at(9.5, 23, () => B(0, 0, 0, 20, 7, 3)
  + [[2.5, 8.5], [11, 17.5]].map(([a, b]) => p3([[a, 2.4, 3], [b, 2.4, 3], [b, 4.6, 3], [a, 4.6, 3]], '#3b4249', '#22272c', .7)).join(''));
// ---- Products and parts
E.product = at(14.5, 27, () => B(0, 0, 0, 13, 10, 10, 'card')
  + p3([[0, 4, 10], [13, 4, 10], [13, 6, 10], [0, 6, 10]], '#f6e2c0', '#b58a55', .6)
  + p3([[0, 4, 10], [0, 6, 10], [0, 6, 6.5], [0, 4, 6.5]], '#f6e2c0', '#b58a55', .6));
E.can = at(16, 26, () => { const c = pj(0, 0, 9), rx = 9.9, ry = 4.95;
  return C(0, 0, 0, 7, 14, 'z', 'steel') + `<path d="M${r2(c[0] - rx)} ${r2(c[1])}v5a${rx} ${ry} 0 0 0 ${r2(2 * rx)} 0v-5a${rx} ${ry} 0 0 1 ${r2(-2 * rx)} 0z" fill="#e8833a" opacity=".85"/>`; });
E.part = at(16, 26.5, () => B(-6.5, -6.5, 0, 13, 13, 8.5, 'gold')
  + disc(0, 0, 8.5, 3.6, 'z', '#d6a33f', '#5a3e0c', .8) + disc(0, 0, 8.5, 2.4, 'z', 'url(#ig-dk)', '#3a2706', .8));
E.custom = at(13.5, 27, () => B(0, 0, 0, 12, 10, 7, 'gold') + C(6, 5, 7, 3.4, 7.5, 'z', 'steel') + gearBadge(25.5, 25.5));
// ---- Sensors and actuators
E.sensor = at(6, 27, () => p3([[0, -1.5, 0], [21, -1.5, 0], [21, 5, 0], [0, 5, 0]], 'url(#ig-plane)', '#4f78b0', .7, ' opacity=".7"')
  + B(17.5, 0, 0, 4, 4, 10.5, 'amber') + l3([[1.6, 2, 6.5], [17.5, 2, 6.5]], '#7fe08a', 2.6) + l3([[1.6, 2, 6.5], [17.5, 2, 6.5]], '#1f8f3a', 1.1)
  + disc(17.5, 2, 6.5, 1.1, 'x', '#1d2126', '#0b0d10', .6) + B(0, .3, 1.5, 1.6, 3.4, 8.5, 'red'));
// the other sensor kinds (round 8; kinds.js SENSOR_KINDS gives each kind its key): beams green, drawn back to front
const beamL = (a, b) => l3([a, b], '#7fe08a', 2.6) + l3([a, b], '#1f8f3a', 1.1);
// a threaded barrel along x with two hex nuts, its sensing face (colour face) at x = 0 facing −x
const barrelI = (face, r = 3.4) => { const nut = x => PX(hexPts(r * 1.55, Math.PI / 6).map(([y, z]) => [y, z + 5]), x, 1.6, 'steel2');
  return C(12.6, 0, 5, r, 8, 'x', 'steel') + C(20.6, 0, 5, r * 1.15, 2.4, 'x', 'dark') + nut(11) + C(6.6, 0, 5, r, 4.4, 'x', 'steel') + nut(5) + C(0, 0, 5, r, 5, 'x', 'steel', face); };
E.sThru = at(6, 25, () => B(17.5, 0, 0, 4, 4, 10.5, 'amber') + beamL([3.6, 2, 6.5], [17.5, 2, 6.5]) + disc(17.5, 2, 6.5, 1.1, 'x', '#1d2126', '#0b0d10', .6)
  + B(-.4, 0, 0, 4, 4, 10.5, 'amber') + disc(1.6, 0, 9, .7, 'y', '#3fd36a', '#14612b', .5));
E.sDiffuse = at(8, 26, () => B(12, -1.5, 0, 7, 7, 7, 'card') + beamL([4, 2, 5.5], [12, 2, 5.5]) + B(0, 0, 0, 4, 4, 10, 'amber')
  + disc(2, 0, 7.5, .9, 'y', GLASS, '#0b0d10', .5) + disc(2, 0, 3.5, .9, 'y', GLASS, '#0b0d10', .5));
E.sFiber = at(9, 25, () => C(19, 2, 4, 1.2, 3.2, 'x', 'steel') + beamL([10.6, 2, 4], [19, 2, 4])
  + l3([[22.2, 2, 4], [24, 2, 3], [23, 4, .8], [4, 9, .8]], '#1d2126', 1.1) + l3([[3, 7.5, 6], [6, 4, 5], [7.4, 2, 4]], '#1d2126', 1.1)
  + C(7.4, 2, 4, 1.2, 3.2, 'x', 'steel') + B(-1, 6, 0, 3.2, 11, 9, 'dark') + disc(-1, 9, 9, .7, 'z', '#f5b82e', '#7a5512', .4));
E.sFork = at(13, 27, () => B(0, 0, 0, 6, 17, 3, 'amber') + B(0, 13, 3, 6, 4, 10, 'amber') + beamL([3, 4, 9], [3, 13, 9])
  + B(0, 0, 3, 6, 4, 10, 'amber') + disc(3, 0, 11.5, .7, 'y', '#3fd36a', '#14612b', .5));
E.sColor = at(10, 25, () => [['#e5484d', 15, -4], ['#3fb950', 13, 1], ['#2f80ed', 17.5, 3.5]].map(([c, x, y]) => disc(x, y, 0, 2.3, 'z', c, '#22272c', .6)).join('')
  + beamL([4, 2, 6], [14.5, 0, 0.6]) + B(0, 0, 0, 4, 4, 10, 'white') + disc(2, 0, 6, 1.4, 'y', '#f4f4f2', '#6b7785', .6) + disc(2, 0, 6, .8, 'y', GLASS));
E.sInd = at(10, 24, () => barrelI('#3a6ea5'));
E.sCap = at(12, 24, () => barrelI('#d9cfb4') + [5.2, 7.6].map(r => ln(arcPts(-1.2, 0, 5, r, 'x', -1.1, 1.1, 10), '#8a6d2a', .9)).join(''));
E.sUltra = at(13, 24, () => barrelI('#d8d3c4', 3.8) + p3([[0, 0, 8.8], [-11, 0, 12], [-11, 0, -2], [0, 0, 1.2]], FOV, FOVL, .7, ' opacity=".5"')
  + disc(-11, 0, 5, 7, 'x', 'none', FOVL, .7, ' opacity=".7"'));
E.sLaser = at(16, 26, () => p3([[-8, -8, 0], [8, -8, 0], [8, 8, 0], [-8, 8, 0]], 'url(#ig-plane)', '#4f78b0', .6, ' opacity=".7"')
  + disc(0, 0, 0, 2.6, 'z', '#ff8f86') + disc(0, 0, 0, 1.1, 'z', '#e5231b') + l3([[0, 0, 12], [0, 0, .4]], '#ff3b30', 1.5)
  + B(-4, -3, 12, 8, 6, 10, 'white') + disc(0, -3, 14.5, 1.3, 'y', '#ff3b30', '#8e1b1b', .5));
E.sCurtain = at(14, 28, () => B(0, 14, 0, 3, 3, 22, 'dark') + [4, 8, 12, 16, 20].map(z => beamL([1.5, 3, z], [1.5, 14, z])).join('') + B(0, 0, 0, 3, 3, 22, 'dark')
  + l3([[0, 1.5, 2], [0, 1.5, 21]], '#5f6770', .8));
E.sEncoder = at(8, 25, () => B(0, -1, 0, 22, 9, 1.6, 'rubber') + C(11, 1, 7.1, 5.5, 3.6, 'y', 'rubber') + C(11, -4.2, 7.1, 3.6, 5.2, 'y', 'dark')
  + disc(11, -4.2, 7.1, 1.1, 'y', TONE.steel.top, '#56606b', .6));
E.sReed = at(10, 23, () => C(0, 0, 5, 4.6, 20, 'x', 'steel') + C(-3, 0, 5, 1.3, 3, 'x', 'steel') + B(7, -1.2, 9.3, 7, 2.4, 1.8, 'dark')
  + disc(12.4, 0, 11.1, .75, 'z', '#3fd36a', '#14612b', .5) + l3([[14, 0, 10.2], [21, 0, 10.4], [25, 1, 12]], '#1d2126', 1.1));
E.sLimit = at(14, 27, () => B(0, 0, 0, 8, 8, 12, 'steel') + B(0, 0, 12, 8, 8, 3.4, 'dark') + l3([[3, 0, 13.6], [-6, 0, 7]], '#56606b', 1.9)
  + disc(3, 0, 13.6, 1.1, 'y', TONE.steel.top, '#56606b', .6) + C(-6, 0, 5.2, 2.3, 3.2, 'z', 'dark') + disc(-6, 0, 8.4, .8, 'z', TONE.steel.top, '#56606b', .5));
E.pusher = at(9.5, 22, () => C(16.5, 0, 6, 3.9, 1.6, 'x', 'dark') + C(5, 0, 6, 3.6, 11.5, 'x', 'steel') + C(3.4, 0, 6, 3.9, 1.6, 'x', 'dark')
  + C(-1.5, 0, 6, 1.1, 4.9, 'x', 'steel') + B(-2.7, -5.5, 0, 1.2, 11, 12, 'white') + arrow(...pj(-4, 0, 6), ...pj(-10, 0, 6), 2));
// ---- Control systems (round 9): fronts face −y (the right-hand faces); DIN rails along x behind; drawn back to front
const rect = (x0, x1, y, z0, z1, fill, stroke = 'none', w = .5) => p3([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], fill, stroke, w);
const dinRail = (x, len, y, z) => B(x, y, z, len, 1.2, 4.4, 'steel2');
const leds = (pts, c) => pts.map(([x, y, z]) => disc(x, y, z, .55, 'y', c, 'none')).join('');
E.plc = at(10, 26, () => dinRail(-3, 22, 9.5, 4.5) + B(0, 0, 0, 15, 9.5, 13, 'dark')
  + B(1, -.9, 9.6, 13, .9, 2.4, 'rubber') + B(1, -.9, 1, 13, .9, 2.4, 'rubber')
  + leds([2.6, 4.4, 6.2, 8, 9.8, 11.6].map(x => [x, -.05, 8.4]), '#35d05a') + leds([2.6, 4.4, 6.2, 8, 9.8].map(x => [x, -.05, 4.6]), '#ffb020')
  + rect(5.5, 12.5, -.05, 5.6, 7.4, '#c7ccd1'));
E.plcMod = at(9, 27, () => dinRail(-3, 26, 9.5, 6) + [17, 13.4, 9.8].map(x => B(x, 0, 0, 3.4, 9.5, 15, 'dark') + rect(x + .4, x + 3, -.05, 3, 11, '#5f6770', '#0b0d10', .4) + leds([[x + 1.7, -.1, 13.2]], '#35d05a')).join('')
  + B(4, 0, 0, 5.6, 9.5, 15, 'dark') + rect(4.6, 9, -.05, 10.2, 13.2, '#0d1a2b', '#5f6770', .4) + rect(4.6, 9, -.05, 2, 9.2, '#3b4249', '#0b0d10', .4)
  + B(0, 0, 0, 3.8, 9.5, 15, 'steel2') + leds([[1.9, -.1, 13.2]], '#35d05a'));
E.ipcBox = at(12, 25, () => B(0, 0, 0, 18, 13, 6.5, 'steel2') + [16.4, 14, 11.6, 9.2, 6.8, 4.4, 2].map(x => B(x, .6, 6.5, .9, 11.8, 2.4, 'steel2')).join('')
  + [3, 5.4, 7.8, 10.2].map(x => B(x, -.6, 1.6, 1.8, .6, 1.6, 'rubber')).join('') + leds([[15.5, -.05, 4.6]], '#35d05a'));
E.ipcPanel = at(16, 27, () => B(-10, 0, 0, 20, 2.6, 15, 'dark') + rect(-9, 9, -.05, 1.2, 13.8, '#0d1a2b', '#5f6770', .5)
  + [['#2f80ed', -8, 8], ['#35b05a', -2, 8], ['#e8a33a', 4, 8], ['#5a6573', -8, 2.4], ['#d0473d', -2, 2.4], ['#3aa3b8', 4, 2.4]].map(([c, x, z]) => rect(x, x + 4.6, -.1, z, z + 4, c)).join(''));
E.ipcRack = at(15, 24, () => B(-9, 0, 0, 18, 15, 6, 'steel') + B(-11, -.6, 0, 22, .6, 6, 'steel')
  + [-10, 10].map(x => B(x - .6, -2, 1, 1.2, 1.4, 4, 'steel2')).join('') + [1.6, 3, 4.4].map(z => rect(-7.5, -.5, -.65, z, z + .6, '#2a2f35')).join('')
  + [2, 4, 6].map(x => B(x, -1.1, 2.2, 1.6, .5, 1.6, 'rubber')).join('') + leds([[8, -.7, 4.4]], '#35d05a'));
E.ipcDin = at(12, 26, () => dinRail(-3, 16, 7.5, 5) + B(0, 0, 0, 10, 7.5, 13, 'steel2') + [8.6, 6.2, 3.8, 1.4].map(x => B(x, .5, 13, .8, 6.5, 1.4, 'steel2')).join('')
  + rect(1, 9, -.05, 9.5, 11.6, '#c7ccd1') + [1.4, 4].map(x => B(x, -.6, 2, 2, .6, 1.8, 'rubber')).join('') + leds([[1.8, -.05, 7.4], [3.4, -.05, 7.4], [5, -.05, 7.4]], '#35d05a'));
E.ipc = E.ipcBox; // the type's own key (kinds.js kindIcon gives each kind its key)
// ---- Machine vision: cameras look down (−z) onto the floor (z = 0)
const fovPyr = (z, a, b) => { const T = [0, 0, z], Q = [[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0]];
  return { back: p3(Q, FOV, FOVL, .8, ' opacity=".55"') + l3([T, Q[2]], FOVL, .7, ' opacity=".8"'),
    front: p3([T, Q[3], Q[0]], FOV, FOVL, .7, ' opacity=".5"') + p3([T, Q[0], Q[1]], FOV, FOVL, .7, ' opacity=".5"') }; };
E.camArea = at(16, 25.5, () => { const f = fovPyr(7, 6.5, 4.8); return f.back + C(0, 0, 7, 2.8, 6.2, 'z', 'dark') + disc(0, 0, 8.4, 2.8, 'z', 'none', '#8fb7e8', .9)
  + B(-3.4, -3.4, 13.2, 6.8, 6.8, 6.6, 'dark') + f.front; });
E.camSmart = at(16, 25, () => { const f = fovPyr(8, 6.5, 4.8);
  return f.back + C(0, 0, 8, 2.4, 3.2, 'z', 'dark') + B(-5.5, -3.8, 11.2, 11, 7.6, 7, 'dark')
  + [0, 1, 2, 3, 4, 5].map(k => { const a = Math.PI * (.12 + k * .152); return disc(4.6 * Math.cos(a) * .9 - 0, -4.6 * Math.sin(a) * .0 - 3.8 + 0, 11.2, 0, 'z', 'none'); }).join('')
  + [[-4.2, -3.8, 13.6], [-2.2, -3.8, 13.6], [-.2, -3.8, 13.6], [1.8, -3.8, 13.6], [3.8, -3.8, 13.6]].map(p => disc(...p, .75, 'y', TONE.glow.top, '#b8860b', .5)).join('')
  + disc(-3.5, -3.8, 16.3, 1.5, 'y', GLASS, '#0b0d10', .6)
  + disc(3.4, 0, 18.2, .9, 'z', '#3fd36a', '#14612b', .6) + f.front; });
E.camLine = at(16, 25.5, () => { const T = [0, 0, 9];
  return p3([[-11, -1.4, 0], [11, -1.4, 0], [11, 1.4, 0], [-11, 1.4, 0]], 'url(#ig-plane)', '#4f78b0', .6, ' opacity=".75"')
  + p3([T, [-11, 0, 0], [11, 0, 0]], FOV, FOVL, .7, ' opacity=".45"')
  + l3([[-11, 0, 0], [11, 0, 0]], '#1d6ff2', 1.8)
  + C(0, 0, 9, 3.2, 4.4, 'z', 'dark') + disc(0, 0, 10.4, 3.2, 'z', 'none', '#8fb7e8', .8)
  + B(-5.2, -5.2, 13.4, 10.4, 10.4, 4.2, 'dark') + disc(2.6, -5.2, 15.5, .8, 'y', '#3fd36a', '#14612b', .5); });
E.camTele = at(16, 26.5, () => { const a = 3.6, b = 2.8, Q = z => [[-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z]];
  return p3(Q(0), FOV, FOVL, .8, ' opacity=".55"') + l3([[a, b, 0], [a, b, 5]], FOVL, .7)
  + C(0, 0, 5, 4.8, 3.4, 'z', 'steel') + C(0, 0, 8.4, 2.1, 4.6, 'z', 'steel', undefined, 4.8) + C(0, 0, 13, 2.1, 5, 'z', 'steel')
  + B(-2.8, -2.8, 18, 5.6, 5.6, 4.6, 'dark')
  + p3([Q(5)[3], Q(5)[0], Q(0)[0], Q(0)[3]], FOV, FOVL, .7, ' opacity=".45"') + p3([Q(5)[0], Q(5)[1], Q(0)[1], Q(0)[0]], FOV, FOVL, .7, ' opacity=".45"'); });
// lights shine down (−z); the floor shows the lit pool
E.ring = at(16, 26, () => pool(0, 0, 6, .7) + r3([-5, -5, 9.5], [-2.6, -2.6, 3.5]) + r3([0, -6.5, 9.5], [0, -3.2, 3.2]) + r3([-6.5, 0, 9.5], [-3.2, 0, 3.2])
  + ringZ(10, 9.6, 5.8, 3.6, 'dark', TONE.glow.top));
E.lowangle = at(16, 25, () => pool(0, 0, 7.5, .55) + ringZ(7, 10, 7.6, 2.4, 'dark', 'none', TONE.glow.top)
  + [[-1, 6.8], [1, 6.8], [6.8, -1], [6.8, 1]].map(([x, y], k) => r3([x * (k < 2 ? 1 : 1), y, 7.6], [x * .45, y * .45, 4.6])).join(''));
E.dome = at(16, 25.5, () => { const c = pj(0, 0, 7), rx = 13.2, ry = 6.6, hy = 11.4, X = c[0], Y = c[1];
  recAll([[X - rx, Y - hy], [X + rx, Y + ry]]);
  return pool(0, 0, 6, .7) + r3([-4, -4, 6], [-2, -2, 2.5]) + r3([0, -5.5, 6], [0, -2.5, 2]) + r3([-5.5, 0, 6], [-2.5, 0, 2])
    + `<path d="M${r2(X - rx)} ${r2(Y)}a${r2(rx)} ${r2(ry)} 0 0 0 ${r2(2 * rx)} 0z" fill="${TONE.glow.top}" stroke="#b8860b" stroke-width=".8"/>`
    + `<path d="M${r2(X - rx)} ${r2(Y)}A${r2(rx)} ${r2(hy)} 0 0 1 ${r2(X + rx)} ${r2(Y)}a${r2(rx)} ${r2(ry)} 0 0 1 ${r2(-2 * rx)} 0z" fill="url(#ig-sph)" stroke="#0b0d10" stroke-width="${LW}"/>`
    + `<path d="M${r2(X - rx)} ${r2(Y)}a${r2(rx)} ${r2(ry)} 0 0 0 ${r2(2 * rx)} 0" fill="none" stroke="${GLOW}" stroke-width="1.4"/>`
    + `<ellipse cx="${r2(X)}" cy="${r2(Y - 9.6)}" rx="2.4" ry="1.2" fill="#0b0d10" stroke="#5f6770" stroke-width=".6"/>`; });
E.flatdome = at(16, 23, () => p3([[-6.5, -6.5, 0], [6.5, -6.5, 0], [6.5, 6.5, 0], [-6.5, 6.5, 0]], 'url(#ig-pool)', 'none', 0, ' opacity=".6"')
  + [-4, 0, 4].map(k => r3([k, -6.5, 9], [k, -6.5, 3]) + r3([-6.5, k, 9], [-6.5, k, 3])).join('')
  + B(-6.5, -6.5, 9.5, 13, 13, 2.6, 'dark') + l3([[-6.5, 6.5, 9.5], [-6.5, -6.5, 9.5], [6.5, -6.5, 9.5]], GLOW, 1.6)
  + disc(0, 0, 12.1, 2, 'z', '#0b0d10', '#5f6770', .6));
E.coaxial = at(16, 26.5, () => pool(0, 0, 4.5, .7) + l3([[0, 0, 3.5], [0, 0, 0]], SK, 1, ' stroke-dasharray="1.6 1.1"')
  + B(-5.5, -5.5, 3.5, 11, 11, 11, 'dark')
  + p3([[-5.5, -3, 6], [-5.5, 3, 6], [-5.5, 3, 12], [-5.5, -3, 12]], GLASS, '#0b0d10', .7) + l3([[-5.5, -3, 6.4], [-5.5, 3, 11.6]], '#dfe9f5', 1.1)
  + B(-2.6, -8.5, 6.5, 5.2, 3, 5.2, 'dark', { right: 'glow' })
  + l3([[0, 0, 14.5], [0, 0, 21.5]], SK, 1.1, ' stroke-dasharray="1.6 1.1"'));
E.backlight = at(16, 25.5, () => B(-8.5, -5.5, 0, 17, 11, 2.4, 'dark')
  + p3([[-7.3, -4.3, 2.4], [7.3, -4.3, 2.4], [7.3, 4.3, 2.4], [-7.3, 4.3, 2.4]], 'url(#ig-pool)', '#b8860b', .6)
  + [[-6, -4.3], [-1, -4.3], [4, -4.3], [-7.3, 1], [-7.3, -2.2]].map(([x, y]) => r3([x, y, 3.5], [x, y, 9.5])).join('')
  + B(-2.5, -1.8, 2.4, 5, 3.6, 4.2, 'rubber'));
E.bar = at(16, 23, () => { const sec = rot2([[-2.4, 0], [2.4, 0], [2.4, 3], [-2.4, 3]], -28, 0, 1.5).map(([y, z]) => [y, z + 11]);
  return p3([[-11, -6, 0], [11, -6, 0], [11, -1, 0], [-11, -1, 0]], 'url(#ig-pool)', 'none', 0, ' opacity=".55"')
    + [-8, -2, 4, 10].map(x => r3([x, -2, 10.6], [x, -4.6, 2])).join('') + PX(sec, -11, 22, 'dark', [0]); });
E.spot = at(16, 24.5, () => p3([[-2.2, -2.2, 11], [2.2, 2.2, 11], [5, 5, 0], [-5, -5, 0]], TONE.glow.top, 'none', 0, ' opacity=".45"') + pool(0, 0, 5, .8)
  + C(0, 0, 11, 3.2, 9, 'z', 'dark') + ln(arcPts(0, 0, 11, 3.2, 'z', Math.PI * .75, Math.PI * 1.75, 14), GLOW, 1.6));
E.linelight = at(16, 23.5, () => p3([[-11, -1.2, 0], [11, -1.2, 0], [11, 1.2, 0], [-11, 1.2, 0]], 'url(#ig-pool)', 'none', 0, ' opacity=".6"')
  + [-9, 9].map(x => p3([[x, -2.5, 11.4], [x, 2.5, 11.4], [x, 0, 0]], TONE.glow.top, GLOW, .7, ' opacity=".55"')).join('')
  + l3([[-11, 0, 0], [11, 0, 0]], GLOW, 1.6) + B(-11, -2.5, 11.5, 22, 5, 4.2, 'dark')
  + l3([[-11, -2.5, 11.1], [11, -2.5, 11.1]], '#fff6c8', 1.8) + l3([[-11, -2.5, 11.1], [11, -2.5, 11.1]], GLOW, .7));
// ---- Mechanical: frame and profiles
const tslot = (h, o, w, d) => { // one side of a T-slot profile, from (−h, −h) to (h, −h) with the slot centred
  return [[-h, -h], [-o, -h], [-o, -h + d], [-w, -h + d], [-w, -h + 2 * d], [w, -h + 2 * d], [w, -h + d], [o, -h + d], [o, -h], [h, -h]]; };
E.profile = at(16, 27.5, () => { const h = 6, side = tslot(h, 1.2, 2.6, 1.3), sec = [];
  for (let k = 0; k < 4; k++) for (const [x, y] of side.slice(0, -1)) { const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); sec.push([x * c - y * s, x * s + y * c]); }
  const z = 14;
  return B(-h, -h, 0, 2 * h, 2 * h, z)
    + p3([[-h, -1.2, 0], [-h, 1.2, 0], [-h, 1.2, z], [-h, -1.2, z]], '#3b4249', '#22272c', .6) + p3([[-1.2, -h, 0], [1.2, -h, 0], [1.2, -h, z], [-1.2, -h, z]], '#3b4249', '#22272c', .6)
    + p3([[-h, -h, z], [h, -h, z], [h, h, z], [-h, h, z]], '#3b4249', '#22272c', .6) + p3(sec.map(([x, y]) => [x, y, z]), TONE.steel.top, '#56606b', .8)
    + disc(0, 0, z, 1.4, 'z', '#3b4249', '#22272c', .6); });
E.angle = at(14, 26.5, () => B(0, 9, 0, 12, 2, 12) + disc(9.4, 9, 8, 1.4, 'y', '#3b4249', '#22272c', .7)
  + B(0, 0, 0, 12, 9, 2) + disc(3, 4.5, 2, 1.4, 'z', '#3b4249', '#22272c', .7)
  + p3([[6.6, 2.2, 2], [6.6, 9, 2], [6.6, 9, 9]], TONE.steel.right, '#56606b', LW) + p3([[5.4, 2.2, 2], [5.4, 9, 9], [6.6, 9, 9], [6.6, 2.2, 2]], TONE.steel.top, '#56606b', LW)
  + p3([[5.4, 2.2, 2], [5.4, 9, 2], [5.4, 9, 9]], TONE.steel.left, '#56606b', LW));
E.foot = at(16, 26, () => C(0, 0, 0, 7.6, 2.4, 'z', 'rubber') + C(0, 0, 2.4, 6, 2, 'z', 'steel') + PZ(hexPts(3.6, Math.PI / 12), 4.4, 2.6, 'steel')
  + C(0, 0, 7, 1.7, 13, 'z', 'steel') + hatch(pj(0, 0, 8.5), pj(0, 0, 19.5), 9, 2.2, -.9, '#56606b', .7));
E.caster = at(16, 27, () => { const fork = x => p3([[x, -3.2, 16], [x, 3.2, 16], [x, 1.6, 6.5], [x, -1.6, 6.5]], TONE.steel.left, '#56606b', LW);
  return fork(2.6) + C(-1.6, 0, 6.5, 6.5, 3.4, 'x', 'rubber') + disc(-1.6, 0, 6.5, 2.4, 'x', TONE.steel.top, '#56606b', .8) + fork(-2.4)
    + disc(-2.4, 0, 6.5, .9, 'x', '#3b4249') + C(0, 0, 16, 3, 1.6, 'z', 'steel') + B(-6, -6, 17.6, 12, 12, 1.4); });
E.fence = at(5.5, 28.5, () => { const mesh = []; for (let x = 4; x < 18; x += 2.8) mesh.push([[x, 0, 2.5], [x, 0, 17.5]]); for (let z = 5; z < 18; z += 2.8) mesh.push([[2, 0, z], [18, 0, z]]);
  return B(18, -1, 0, 2, 2, 19.5, 'amber') + p3([[2, 0, 2.5], [18, 0, 2.5], [18, 0, 17.5], [2, 0, 17.5]], '#2a2f35', '#0b0d10', .6, ' fill-opacity=".35"')
    + mesh.map(m => l3(m, INK, .6, ' opacity=".8"')).join('') + B(2, -.5, 17.3, 16, 1, 1.2) + B(2, -.5, 1.4, 16, 1, 1.2) + B(0, -1, 0, 2, 2, 19.5, 'amber'); });
// ---- Mechanical: linear motion
E.guide = at(5.5, 22.5, () => B(0, -2, 0, 24, 4, 3.2) + [3, 21].map(x => disc(x, 0, 3.2, .8, 'z', '#56606b')).join('')
  + B(16, -4.2, 1.6, 1, 8.4, 5.6, 'rubber') + B(8, -4.2, 1.6, 8, 8.4, 5.6, 'steel2') + B(7, -4.2, 1.6, 1, 8.4, 5.6, 'rubber')
  + [[10, -2], [14, 2]].map(([x, y]) => disc(x, y, 7.2, .8, 'z', '#2e343a')).join(''));
E.screw = at(8.5, 22.5, () => B(19.5, -2.2, 0, 2.6, 4.4, 7.4, 'dark') + C(1.5, 0, 5, 1.6, 18, 'x', 'steel')
  + hatch(pj(2.4, 0, 5), pj(19, 0, 5), 16, -.7, -1.4, '#56606b', .7)
  + C(10.2, 0, 5, 2.7, 4.6, 'x', 'gold') + C(9, 0, 5, 3.8, 1.2, 'x', 'gold') + disc(9, 0, 5, 1.7, 'x', 'url(#ig-gc)', '#7a5512', .6) + B(-1.1, -2.2, 0, 2.6, 4.4, 7.4, 'dark'));
E.chain = at(4.5, 25, () => { const path = y => { const pts = [pj(19, y, 12), pj(5, y, 12)]; const out = [pj(0, y, 3), pj(15, y, 3)];
    for (let k = 0; k <= 10; k++) { const a = -Math.PI / 2 + Math.PI * k / 10; out.push(pj(15 + 4.5 * Math.cos(a), y, 7.5 + 4.5 * Math.sin(a))); }
    out.push(pj(4, y, 12)); recAll(out, 2.2); return out.map(p => r2(p[0]) + ' ' + r2(p[1])).join('L'); };
  const band = (y, c) => `<path d="M${path(y)}" fill="none" stroke="#1f2328" stroke-width="5" stroke-linejoin="round"/><path d="M${path(y)}" fill="none" stroke="${c}" stroke-width="3.2" stroke-linejoin="round"/><path d="M${path(y)}" fill="none" stroke="#1f2328" stroke-width="3.3" stroke-dasharray=".7 2.1"/>`;
  return band(3.5, '#b8560e') + band(0, '#f58a2a') + B(-1.5, -.5, 1, 2, 4.5, 4.5, 'dark') + B(2.5, -.5, 10, 2, 4.5, 4.5, 'dark'); });
// ---- Mechanical: drives and transmission
E.servo = at(10, 24, () => B(17, -3.4, 1.6, 2.2, 6.8, 6.8, 'dark') + B(3, -4, 1, 14, 8, 8, 'dark')
  + B(11.5, -1.6, 9, 3.6, 3.2, 2.4, 'dark') + B(1.4, -5, 0, 1.6, 10, 10) + [[-3.2, 1.8], [3.2, 1.8], [-3.2, 8.2], [3.2, 8.2]].map(([y, z]) => disc(1.4, y, z, .7, 'x', '#56606b')).join('')
  + C(-2.4, 0, 5, 1.1, 3.8, 'x', 'steel'));
E.servoGb = at(11.5, 22.5, () => B(14, -3.4, 1.6, 2, 6.8, 6.8, 'dark') + B(6.4, -4, 1, 7.6, 8, 8, 'dark') + B(9, -1.6, 9, 3.2, 3.2, 2.2, 'dark')
  + B(4.8, -5, 0, 1.6, 10, 10) + C(.6, 0, 5, 4, 4.2, 'x', 'steel') + C(-2, 0, 5, 2.8, 2.6, 'x', 'steel') + C(-4.6, 0, 5, 1.1, 2.6, 'x', 'steel'));
// ---- Mechanical: motors and gearboxes (round 9; kinds.js kindIcon picks the key from the kind)
E.motorAc = at(11, 23, () => B(3.6, -4.6, 0, 11, 9.2, 1.4, 'dark') + C(15.2, 0, 6.4, 5.5, 3.2, 'x', 'dark')
  + C(3, 0, 6.4, 5.1, 12.2, 'x', 'blue') + [[-2.6, 10.8], [-4.4, 9], [-5.1, 6.4]].map(([y, z]) => l3([[4.2, y * 1.04, z + (z - 6.4) * .04], [14.6, y * 1.04, z + (z - 6.4) * .04]], '#1d4f9e', .7)).join('')
  + B(7.4, -2.2, 10.9, 4.4, 4.4, 2.6, 'blue') + C(1.4, 0, 6.4, 4.3, 1.6, 'x', 'blue') + C(-2.6, 0, 6.4, 1.1, 4, 'x', 'steel'));
E.motorStep = at(12, 23, () => B(12.4, -4, 1, 2.4, 8, 8) + B(14, -1.6, 9, 2.2, 3.2, 1.4, 'dark') + B(4.4, -3.8, 1.2, 8, 7.6, 7.6, 'dark')
  + B(2, -4, 1, 2.4, 8, 8) + [[-2.9, 2.1], [2.9, 2.1], [-2.9, 7.9], [2.9, 7.9]].map(([y, z]) => disc(2, y, z, .6, 'x', '#56606b')).join('')
  + C(1.2, 0, 5, 2.4, .8, 'x', 'steel') + C(-2.8, 0, 5, .9, 4, 'x', 'steel'));
E.gbPl = at(11.5, 22.5, () => B(12, -4, 1, 3.2, 8, 8) + C(4.6, 0, 5, 3.9, 7.4, 'x', 'dark') + C(8.2, 0, 5, 4.2, 1.4, 'x', 'dark')
  + B(2.4, -4.4, .6, 2.2, 8.8, 8.8) + C(1.2, 0, 5, 3, 1.2, 'x', 'steel') + C(-2.8, 0, 5, 1.2, 4, 'x', 'steel'));
E.gbWorm = at(13, 24, () => C(11, 0, 9.2, 3.2, 2.6, 'x', 'steel') + B(0, -4.5, 0, 11, 9, 11, 'blue')
  + disc(5.5, -4.5, 5.2, 4.2, 'y', TONE.blue.right, '#1d4f9e', .8) + C(5.5, -9, 5.2, 1.2, 4.5, 'y', 'steel'));
E.gbHel = at(11, 23.5, () => C(14, 0, 6.6, 4, 2, 'x', 'steel') + B(.2, -5.6, 0, 14, 11.2, 1.2, 'dark') + B(1, -4.6, 1.2, 13, 9.2, 11, 'blue')
  + C(-.8, 0, 6.6, 3, 1.8, 'x', 'blue') + C(-4.4, 0, 6.6, 1.3, 3.6, 'x', 'steel'));
E.gbBev = at(12, 24, () => C(14.4, 0, 6.6, 4, 2, 'x', 'steel') + B(-.4, -5.6, 0, 15, 11.2, 1.2, 'dark') + B(.4, -4.6, 1.2, 14, 9.2, 11, 'blue')
  + disc(5.6, -4.6, 6.6, 3.2, 'y', TONE.blue.right, '#1d4f9e', .8) + C(5.6, -8.8, 6.6, 1.3, 4.2, 'y', 'steel'));
E.motor = E.motorAc; E.gearbox = E.gbPl; // the types' own keys (kinds.js kindIcon gives each kind its key)
E.coupling = at(13, 22.5, () => C(15, 0, 5, 1.5, 3, 'x', 'steel') + C(7.2, 0, 5, 4.6, 7.8, 'x', 'steel') + C(4.4, 0, 5, 4, 2.8, 'x', 'orange')
  + C(-3.5, 0, 5, 4.6, 7.9, 'x', 'steel') + disc(-3.5, 0, 5, 1.5, 'x', '#3b4249', '#22272c', .7)
  + [[0, -4.6], [11, -4.6]].map(([x, y]) => disc(x, y, 5, .7, 'y', '#22272c')).join(''));
E.bearing = at(16, 25, () => B(-11, -4, 0, 22, 8, 3) + [-8, 8].map(x => disc(x, 0, 3, 1.3, 'z', '#22272c', '#0b0d10', .6)).join('')
  + B(-5.5, -3.5, 3, 11, 7, 5, 'steel2') + C(0, -3.5, 8.6, 6.2, 7, 'y', 'steel2') + disc(0, -3.5, 8.6, 3.2, 'y', TONE.steel.top, '#56606b', .8)
  + C(0, -7.5, 8.6, 2.2, 4, 'y', 'steel'));
E.belt = at(16, 22.5, () => { const P1 = [-8, 0, 7], P2 = [7.5, 0, 9], R1 = 3.8, R2 = 6.2;
  const pts = [...arcPts(...P1, R1 + 1.1, 'y', 0, 2 * Math.PI, 36), ...arcPts(...P2, R2 + 1.1, 'y', 0, 2 * Math.PI, 36)];
  const hull = (() => { const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
    for (const p of s) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of s.reverse()) { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    return lo.slice(0, -1).concat(hi.slice(0, -1)); })();
  const pul = ([x, y, z], r) => C(x, y - 2.5, z, r, 5, 'y', 'steel') + ln(arcPts(x, y - 2.5, z, r * .82, 'y', 0, 2 * Math.PI, 40), '#8995a2', .6, ' stroke-dasharray=".6 .8"') + disc(x, y - 2.5, z, r * .3, 'y', '#3b4249', '#22272c', .6);
  return pul(P2, R2) + pul(P1, R1) + pth(hull, 'none', '#16191c', 2.6) + pth(hull, 'none', '#4a5058', 1.1); });
// ---- Mechanical: pneumatics and handling
E.cylCompact = at(13.5, 23, () => C(-1.8, 0, 6, 1.6, 7, 'x', 'steel') + B(5.2, -5.5, .5, 8, 11, 11) + C(-3.6, 0, 6, 2, 1.8, 'x', 'steel')
  + [[7.5, -2], [10.5, 2]].map(([x, y]) => disc(x, y, 11.5, .9, 'z', '#2e343a')).join('') + disc(5.2, 0, 6, 3.4, 'x', 'none', '#8995a2', .7));
E.cylIso = at(11, 23.5, () => B(19.5, -4.6, .4, 2.2, 9.2, 9.2, 'dark') + B(5, -4, 1, 14.5, 8, 8)
  + l3([[5, -2.8, 9], [19.5, -2.8, 9]], '#8995a2', .8) + l3([[5, 2.8, 9], [19.5, 2.8, 9]], '#8995a2', .8)
  + l3([[5, -4, 2.2], [19.5, -4, 2.2]], '#56606b', .8) + l3([[5, -4, 7.8], [19.5, -4, 7.8]], '#56606b', .8)
  + C(-.5, 0, 5, 1.3, 3, 'x', 'steel') + B(2.8, -4.6, .4, 2.2, 9.2, 9.2, 'dark') + B(-4, -1.8, 3.2, 3.6, 3.6, 3.6) + disc(-4, 0, 5, .9, 'x', '#22272c'));
E.gripper = at(16, 21, () => B(2.4, -2.4, -2, 2.4, 4.8, 10.5, 'gold') + B(-4.8, -2.4, -2, 2.4, 4.8, 10.5, 'gold')
  + B(-6.5, -4.5, 8.5, 13, 9, 7) + arrow2(...pj(-2.2, -2.4, 2.6), ...pj(2.2, -2.4, 2.6), 1.6)
  + disc(0, 0, 15.5, 2, 'z', '#8995a2', '#56606b', .6));
E.cup = at(16, 23.5, () => C(0, 0, 0, 6.4, 1.8, 'z', 'rubber', undefined) + C(0, 0, 1.8, 4.2, 2.2, 'z', 'rubber', undefined, 6.4) + C(0, 0, 4, 4.6, 2.2, 'z', 'rubber') + C(0, 0, 6.2, 3.4, 2, 'z', 'rubber', undefined, 4.6)
  + C(0, 0, 8.2, 1.6, 6, 'z', 'steel') + PZ(hexPts(3.4, Math.PI / 12), 14, 3, 'steel') + C(0, 0, 17, 1.4, 3.5, 'z', 'steel'));

// names the item's kind or type does not give directly: camera and light kinds, and aliases
E.camera = E.camArea; E.light = E.ring; E.cad = E.part; E.aircyl = E.cylIso;
export const EQ = E;
// The icon of an item ({ type, p }) or a library preset ({ id, type, p, icon }): the preset's own icon, else its kind
// (camera kind area / smart / line and the telecentric lens of an area camera, light kind: kinds.js visionIcon, the one
// mapping; sensor kind: kinds.js sensorIcon; motor, gearbox, PLC and IPC kind: kinds.js kindIcon; air cylinder style as
// it is drawn: kinds.js cylIso; servo gearbox; roller conveyor; cylinder product), else
// the type; 'part' when nothing matches. A preset's icon is the one its item gets in the Layout tree.
export function eqKey(x) {
  if (!x) return 'part';
  if (typeof x === 'string') return E[x] ? x : 'part';
  if (x.icon && E[x.icon]) return x.icon;
  const p = x.p || {}, t = x.type;
  if (t === 'camera' || t === 'light') return visionIcon(t, p);
  if (t === 'sensor') return sensorIcon(p);
  const ki = kindIcon(t, p); if (ki) return E[ki] ? ki : 'part';
  if (t === 'aircyl') return cylIso(p) ? 'cylIso' : 'cylCompact';
  if (t === 'servo') return p.gb && p.gb !== 'none' ? 'servoGb' : 'servo';
  if (t === 'conveyor' && p.style === 'roller') return 'convRoller';
  if (t === 'product' && p.shape === 'cyl') return 'can';
  if (t === 'libasm') return 'custom';
  return E[t] ? t : 'part';
}
// An equipment icon as an <svg> (32 × 32 grid): key is an EQ key or anything eqKey takes; unknown keys draw 'part'.
export const eqIcon = (key, cls = 'eq') => `<svg class="${cls}" viewBox="0 0 32 32" aria-hidden="true" focusable="false">${E[typeof key === 'string' ? key : eqKey(key)] || E.part}</svg>`;

const lg = (id, a, b, h) => `<linearGradient id="${id}" x1="0" y1="0" x2="${h ? 1 : 0}" y2="${h ? 0 : 1}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const sheen = (id, [a, b, c], v) => `<linearGradient id="${id}" x1="0" y1="0" x2="${v ? 0 : 1}" y2="${v ? 1 : 0}"><stop offset="0" stop-color="${a}"/><stop offset=".38" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
const rg = (id, stops, cx = .5, cy = .5, r = .5) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('')}</radialGradient>`;
export const DEFS = '<defs>'
  + Object.values(TONES).map(v => lg(`ig-${v.id}t`, ...v.t) + lg(`ig-${v.id}l`, ...v.l) + lg(`ig-${v.id}r`, ...v.r) + sheen(`ig-${v.id}c`, v.c) + sheen(`ig-${v.id}h`, v.c, 1)).join('')
  + '<linearGradient id="ig-round" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e0aa3e"/><stop offset=".45" stop-color="#fff3cf"/><stop offset="1" stop-color="#b47b16"/></linearGradient>'
  + lg('ig-dk', '#4a3207', '#b4812a') + lg('ig-blue', '#8cc0f5', '#2f6fc0') + lg('ig-green', '#9be08a', '#2f8f3a')
  + lg('ig-red', '#ff8f86', '#c62828') + lg('ig-page', '#ffffff', '#e4e9ef') + lg('ig-folder', '#ffe594', '#e8b13a')
  + lg('ig-disk', '#5b95e0', '#1f4f9a') + lg('ig-sky', '#d7ebff', '#9fc9f2') + lg('ig-plane', '#e6f0fc', '#b3cdef')
  + lg('ig-fov', '#b9d6ff', '#4f8fe0')
  + rg('ig-lens', [[0, '#ffffff'], [1, '#bcd6f3']], .35, .35, .8)
  + rg('ig-glass', [[0, '#cfe6ff'], [.55, '#5f93cf'], [1, '#2a5d9a']], .35, .35, .75)
  + rg('ig-glow', [[0, '#ffffff'], [.6, '#fff3b0'], [1, '#ffc93c']])
  + rg('ig-pool', [[0, '#fff6c8', 1], [.55, '#ffd95a', .8], [1, '#ffc93c', 0]])
  + rg('ig-sph', [[0, '#9aa2ab'], [.45, '#4c545d'], [1, '#1d2126']], .32, .3, .8)
  + '</defs>';

export const ic = (name, cls = 'i xi') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[name] || ''}</svg>`;

// Put the shared gradients in the page once and draw every <svg data-ic> under root.
export function fillIcons(root = document) {
  if (!document.getElementById('icdefs')) document.body.insertAdjacentHTML('afterbegin', `<svg id="icdefs" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">${DEFS}</svg>`);
  root.querySelectorAll('svg[data-ic]').forEach(s => { s.innerHTML = I[s.dataset.ic] || ''; s.setAttribute('viewBox', '0 0 24 24'); s.classList.add('xi'); });
}
