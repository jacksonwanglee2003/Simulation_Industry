// Features of the Part environment: Extruded Boss and Cut, Revolved Boss and Cut, Fillet, Chamfer, Hole
// Wizard, Linear and Circular Pattern, Mirror, and opening a STEP file as a part. The part is rebuilt
// in the CAD worker (src/cad/part-build.js) after every change; while a feature's PropertyManager is
// open its result is previewed live, and the body before it is kept for picking faces and edges.
//
// S.pe.full  the whole part's rebuild {mesh, volume, bbox, status, frames}
// S.pe.dlg   the open PropertyManager {kind, fi (-1 for a new feature), f (the draft), pick (field
//            that viewport picks go to, or null), err}
// S.pe.base  the body before the feature in the PropertyManager;  S.pe.prev  its preview
// S.pe.bsel  faces and edges selected on the body when no PropertyManager is open: [{kind, i, info}]
import { S } from '../core/state.js';
import { cad } from '../cad/client.js';
import { faceFrame, sigOf } from '../cad/part-build.js';
import { download, toast } from '../ui/dialogs.js';
import { editing, emptyPart, exitSketch, fixPart, persistPart, pushPartUndo, startSketch } from './part.js';
import { partHooks } from './part-hooks.js';

// What the ribbon's feature buttons make.
export const KINDS = {
  extrude: { title: 'Boss-Extrude', name: 'Boss-Extrude' },
  cut: { title: 'Cut-Extrude', name: 'Cut-Extrude' },
  revolve: { title: 'Revolve', name: 'Revolve' },
  rcut: { title: 'Cut-Revolve', name: 'Cut-Revolve' },
  fillet: { title: 'Fillet', name: 'Fillet' },
  chamfer: { title: 'Chamfer', name: 'Chamfer' },
  hole: { title: 'Hole Wizard', name: 'Hole' },
  lpattern: { title: 'Linear Pattern', name: 'LPattern' },
  cpattern: { title: 'Circular Pattern', name: 'CirPattern' },
  mirror: { title: 'Mirror', name: 'Mirror' },
  import: { title: 'Imported', name: 'Imported' },
};
export const kindOf = f => f.t === 'extrude' ? (f.cut ? 'cut' : 'extrude') : f.t === 'revolve' ? (f.cut ? 'rcut' : 'revolve') : f.t;
// Features whose geometry a pattern or mirror can copy.
export const COPYABLE = new Set(['extrude', 'revolve', 'hole', 'lpattern', 'cpattern', 'mirror']);
// Sketches turned into solids by an extrude or revolve (hidden in the viewport like SolidWorks does).
export const usedSketches = feats => new Set(feats.filter(f => f.t === 'extrude' || f.t === 'revolve').map(f => f.sketch));

// ---------- rebuilding ----------
let seqFull = 0, seqPrev = 0, seqBase = 0, prevT = 0;
const fail = e => { toast('The CAD kernel could not start: ' + (e && e.message || e)); };
export function rebuild() {
  const P = S.pe; if (!P || !S.part) return;
  const id = ++seqFull;
  // sketches alone make no solid, so the kernel is not started for them
  if (!S.part.feats.some(f => f.t !== 'sketch')) { P.full = null; partHooks.redraw(); return Promise.resolve(); }
  P.busy = (P.busy || 0) + 1;
  // the count belongs to this editing session: after Close and reopen, S.pe is a new one with its own count
  return cad('partBuild', { feats: S.part.feats }).then(r => {
    P.busy--;
    if (S.pe !== P || id !== seqFull) return;
    S.pe.full = r;
    // sketches on faces follow their face when the body changes
    let moved = false;
    for (const [fid, fr] of Object.entries(r.frames || {})) { const f = S.part.feats.find(x => x.id === fid); if (f) { f.plane = fr; moved = true; } }
    if (moved) persistPart();
    if (S.pe.dlg && S.pe.dlg.fi < 0) S.pe.base = r;
    partHooks.redraw();
  }, e => { P.busy--; if (S.pe === P) fail(e); });
}
partHooks.rebuild = rebuild;

// The feature list with the draft in place, and where its rebuild stops.
function withDraft() {
  const d = S.pe.dlg, list = [...S.part.feats];
  if (d.fi >= 0) { list[d.fi] = d.f; return { feats: list, upto: d.fi }; }
  list.push(d.f); return { feats: list, upto: list.length - 1 };
}
function preview(now) {
  clearTimeout(prevT);
  const go = () => {
    const P = S.pe; if (!P || !P.dlg) return Promise.resolve();
    const id = ++seqPrev, { feats, upto } = withDraft();
    return cad('partBuild', { feats, upto }).then(r => {
      if (!S.pe || !S.pe.dlg || id !== seqPrev) return;
      S.pe.prev = r; const st = r.status[S.pe.dlg.f.id]; S.pe.dlg.err = st && !st.ok ? st.err : null; S.pe.dlg.warn = st && st.warn || null;
      partHooks.redraw();
    }, fail);
  };
  if (now) return go(); prevT = setTimeout(go, 120);
}
// The preview of the open PropertyManager's draft, now: resolves once its result (and error) is in S.pe.dlg.
export const previewNow = () => preview(true) || Promise.resolve();
function loadBase() {
  const P = S.pe, d = P.dlg;
  if (d.fi < 0) { P.base = P.full; return; }
  const id = ++seqBase;
  P.base = null;
  cad('partBuild', { feats: S.part.feats, upto: d.fi - 1 }).then(r => { if (S.pe && S.pe.dlg && id === seqBase) { S.pe.base = r; partHooks.redraw(); } }, fail);
}

// ---------- the PropertyManager ----------
const lastSketch = () => {
  const feats = S.part.feats, used = usedSketches(feats);
  const P = S.pe;
  if (P.tsel != null && feats[P.tsel] && feats[P.tsel].t === 'sketch') return feats[P.tsel].id;
  for (let i = feats.length - 1; i >= 0; i--) if (feats[i].t === 'sketch' && !used.has(feats[i].id)) return feats[i].id;
  for (let i = feats.length - 1; i >= 0; i--) if (feats[i].t === 'sketch') return feats[i].id;
  return null;
};
const lastCopyable = () => { const f = [...S.part.feats].reverse().find(x => COPYABLE.has(x.t)); return f ? [f.id] : []; };
const bselSigs = (pred) => (S.pe.bsel || []).filter(pred).map(b => bodySig(b, S.pe.full));
const flatFace = b => b.kind === 'face' && b.info.k === 'plane';

export function defaults(kind) {
  const sk = lastSketch(), one = (S.pe.bsel || []).length === 1 ? S.pe.bsel[0] : null;
  switch (kind) {
    case 'extrude': return { t: 'extrude', sketch: sk, end: 'blind', d: 10 };
    case 'cut': return { t: 'extrude', cut: true, sketch: sk, end: 'blind', d: 10 };
    case 'revolve': return { t: 'revolve', sketch: sk, axis: 'V', ang: 360 };
    case 'rcut': return { t: 'revolve', cut: true, sketch: sk, axis: 'V', ang: 360 };
    case 'fillet': return { t: 'fillet', refs: bselSigs(() => true), r: 2 };
    case 'chamfer': return { t: 'chamfer', refs: bselSigs(() => true), d: 1, d2: 0 };
    case 'hole': return { t: 'hole', type: 'simple', dia: 6, end: 'blind', depth: 10, tip: 118, cbDia: 11, cbDepth: 6.5, csDia: 12, csAng: 90, face: one && flatFace(one) ? bodySig(one, S.pe.full) : null, pts: [] };
    case 'lpattern': return { t: 'lpattern', feats: lastCopyable(), dir: 'X', n: 3, d: 20, flip: false };
    case 'cpattern': return { t: 'cpattern', feats: lastCopyable(), axis: 'Z', n: 4, ang: 360, equal: true };
    case 'mirror': return { t: 'mirror', feats: lastCopyable(), plane: one && flatFace(one) ? bodySig(one, S.pe.full) : 'YZ' };
  }
  return null;
}
const firstPick = f => (f.t === 'fillet' || f.t === 'chamfer') && !f.refs.length ? 'refs' : f.t === 'hole' && !(f.pts || []).length ? 'pts' : null;

export function newFeature(kind) {
  const P = S.pe; if (!P || !KINDS[kind]) return;
  if (P.dlg) cancelFeature();
  const sketching = editing();
  if (sketching) { P.tsel = P.fi; exitSketch(); }
  const f = defaults(kind);
  if ((f.t === 'extrude' || f.t === 'revolve') && !f.sketch) { toast('Draw a sketch first, then make a feature from it'); return; }
  if (f.t !== 'extrude' && f.t !== 'revolve' && !P.full?.mesh && P.busy) { toast('The part is still being rebuilt. Try again in a moment.'); return; }
  if (f.t !== 'extrude' && f.t !== 'revolve' && !P.full?.mesh) { toast(`${KINDS[kind].title} needs a body. Extrude or revolve a sketch first.`); return; }
  f.id = 'F' + (S.part.n + 1);
  P.dlg = { kind, fi: -1, f, pick: firstPick(f), err: null };
  P.bsel = []; P.bhov = null;
  loadBase(); preview(true); partHooks.redraw();
}
export function editFeature(fi) {
  const P = S.pe, f = S.part.feats[fi]; if (!f || f.t === 'sketch') return;
  if (P.dlg) cancelFeature();
  if (editing()) exitSketch();
  P.dlg = { kind: kindOf(f), fi, f: JSON.parse(JSON.stringify(f)), pick: null, err: null };
  P.bsel = []; P.bhov = null; P.tsel = fi;
  loadBase(); preview(true); partHooks.redraw();
}
// Changes to the draft: a patch of its fields, then a new preview.
export function setDraft(patch) {
  const d = S.pe && S.pe.dlg; if (!d) return;
  Object.assign(d.f, patch);
  if (patch.end === 'upto' && !d.f.face) d.pick = 'face';
  preview(); partHooks.redraw();
}
export function setPick(field) { const d = S.pe.dlg; if (!d) return; d.pick = d.pick === field ? null : field; S.pe.bhov = null; partHooks.redraw(); }
export function okFeature() {
  const P = S.pe, d = P && P.dlg; if (!d) return false;
  if (d.err) { toast(d.err); return false; }
  pushPartUndo();
  const f = d.f;
  if (d.fi >= 0) S.part.feats[d.fi] = f;
  else {
    S.part.n++; f.id = 'F' + S.part.n;
    let i = 1; while (S.part.feats.some(x => x.name === KINDS[d.kind].name + i)) i++;
    f.name = KINDS[d.kind].name + i;
    S.part.feats.push(f);
  }
  closeDlg(); persistPart(); rebuild(); partHooks.redraw();
  return true;
}
export function cancelFeature() { if (!S.pe || !S.pe.dlg) return; closeDlg(); partHooks.redraw(); }
function closeDlg() { const P = S.pe; clearTimeout(prevT); seqPrev++; seqBase++; P.dlg = null; P.prev = null; P.base = null; P.bhov = null; }

// ---------- picking on the body ----------
// A face or edge's signature, with the size of the body it was picked on, for finding it again.
export function bodySig(hit, body) {
  const s = sigOf(hit.info, hit.kind === 'face');
  if (body && body.bbox) s.bb = body.bbox;
  return s;
}
const r2 = x => Math.round(x * 100) / 100;
// What a pick field takes: a test on the face or edge, and what to tell the user when it doesn't fit.
const TAKES = {
  refs: [h => h.kind === 'edge' || h.kind === 'face', 'Pick edges or faces'],
  face: [h => h.kind === 'face' && h.info.k === 'plane', 'Pick a flat face'],
  pts: [h => h.kind === 'face' && h.info.k === 'plane', 'Click a flat face to place the hole'],
  plane: [h => h.kind === 'face' && h.info.k === 'plane', 'Pick a flat face to mirror about'],
  dir: [h => (h.kind === 'edge' && h.info.k === 'line') || (h.kind === 'face' && (h.info.k === 'plane' || h.info.k === 'axis')), 'Pick a straight edge, a flat face or a round face for the direction'],
  axis: [h => (h.kind === 'edge' && (h.info.k === 'line' || h.info.k === 'circle')) || (h.kind === 'face' && h.info.k === 'axis'), 'Pick a round face, a circular edge or a straight edge for the axis'],
};
TAKES.dir2 = TAKES.dir;
export const pickWants = field => field === 'refs' ? { face: true, edge: true } : field === 'dir' || field === 'dir2' ? { face: true, edge: true } : field === 'axis' ? { face: true, edge: true } : { face: true, edge: false };

// A click on the body while a pick field is active.
export function pickOnBody(hit) {
  const P = S.pe, d = P.dlg; if (!d || !d.pick || !hit) return;
  const [test, msg] = TAKES[d.pick]; if (!test(hit)) { toast(msg); return; }
  const s = bodySig(hit, P.base || P.full), f = d.f;
  switch (d.pick) {
    case 'refs': {
      const k = JSON.stringify([s.k, s.p || s.m, s.face || 0]);
      const i = f.refs.findIndex(r => JSON.stringify([r.k, r.p || r.m, r.face || 0]) === k);
      setDraft({ refs: i >= 0 ? f.refs.filter((_, j) => j !== i) : [...f.refs, s] }); return;
    }
    case 'pts': {
      const q = hit.point.map(r2);
      const sameFace = f.face && f.face.k === 'plane' && Math.abs(f.face.n[0] * (q[0] - f.face.p[0]) + f.face.n[1] * (q[1] - f.face.p[1]) + f.face.n[2] * (q[2] - f.face.p[2])) < 1e-3 && f.face.n.every((x, j) => Math.abs(x - s.n[j]) < 1e-6);
      setDraft(sameFace ? { pts: [...f.pts, q] } : { face: s, pts: [q] }); return;
    }
    default: setDraft({ [d.pick]: s }); d.pick = null; partHooks.redraw();
  }
}
// A click on the body with no PropertyManager open: select the face or edge (Ctrl adds). One flat face
// selected is the plane a new sketch goes on.
export function selectOnBody(hit, add) {
  const P = S.pe;
  if (!hit) { if (P.bsel && P.bsel.length) { P.bsel = []; if (P.planeFace) { P.plane = null; P.planeFace = null; } partHooks.redraw(); } return; }
  const on = (P.bsel || []).findIndex(b => b.kind === hit.kind && b.i === hit.i);
  P.bsel = add ? (on >= 0 ? P.bsel.filter((_, j) => j !== on) : [...(P.bsel || []), hit]) : on >= 0 && P.bsel.length === 1 ? [] : [hit];
  P.tsel = null;
  const one = P.bsel.length === 1 ? P.bsel[0] : null;
  if (one && flatFace(one)) { P.plane = faceFrame(one.info); P.planeFace = bodySig(one, P.full); }
  else { P.plane = null; P.planeFace = null; }
  partHooks.redraw();
}
// Sketch on the picked flat face.
export function sketchOnFace(hit) {
  if (!hit || !flatFace(hit)) return false;
  startSketch(faceFrame(hit.info), bodySig(hit, S.pe.full));
  return true;
}

// ---------- files ----------
const fileName = (n, ext) => (String(n || 'Part').trim().replace(/[\\/:*?"<>|]+/g, '-') || 'Part') + ext;
export function savePartFile() { persistPart(true); download(fileName(S.part.name, '.part.json'), JSON.stringify(S.part, null, 1), 'application/json'); }
// opt.save false: resolves to { text, bad } instead of saving the file (the public API).
export function exportStep(opt = {}) {
  if (!S.part.feats.some(f => f.t !== 'sketch')) { toast('The part has no solid body yet'); return Promise.resolve(false); }
  return cad('partStep', { feats: S.part.feats }).then(r => {
    if (opt.save !== false) download(fileName(S.part.name, '.step'), r.text, 'model/step');
    if (r.bad) toast(`${r.bad} feature${r.bad === 1 ? '' : 's'} failed and ${r.bad === 1 ? 'is' : 'are'} left out of the STEP file`);
    return opt.save === false ? { text: r.text, bad: r.bad || 0 } : true;
  }, e => { toast(e.message); return false; });
}
// Opens a .part.json (to keep editing it) or a STEP file (as a part with one imported body).
export function openPartFile(name, text) {
  let doc = null;
  if (/\.(step|stp)$/i.test(name) || /^\s*ISO-10303-21/.test(text)) {
    doc = emptyPart(name.replace(/\.(step|stp)$/i, '') || 'Part1');
    doc.feats.push({ id: 'F1', t: 'import', name: 'Imported1', file: name, step: text }); doc.n = 1;
  } else {
    try { doc = fixPart(JSON.parse(text)); } catch { doc = null; }
    if (!doc) { toast(`${name} is not a part file (.part.json) or a STEP file`); return false; }
  }
  if (S.pe.dlg) cancelFeature();
  if (editing()) exitSketch();
  pushPartUndo();
  S.part = doc; S.pe.tsel = null; S.pe.plane = null; S.pe.planeFace = null; S.pe.bsel = []; S.pe.full = null;
  persistPart(); rebuild(); partHooks.redraw(); partHooks.fit && partHooks.fit();
  return true;
}
