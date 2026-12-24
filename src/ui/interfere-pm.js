// Interference Detection, as SolidWorks' PropertyManager: Calculate finds every pair of components whose
// solids overlap (on the CAD kernel: the Boolean common of the two placed solids) and lists them with the
// volume they share; the shared volumes are shown in red in the viewport, the one picked in the list
// stronger. Parts that only touch don't interfere. Suppressed and hidden components are left out. The
// assembly is not changed. Drawn once per change (no animation), so it costs the GPU nothing while idle.
import * as THREE from 'three';
import { cad } from '../cad/client.js';
import { getSrc } from '../document/cad-src.js';
import { committedDoc } from '../document/asm.js';
import { S } from '../core/state.js';
import { invalidate } from '../core/redraw.js';
import { esc, nf } from '../core/util.js';
import { item } from '../document/query.js';
import { onLoad } from '../document/lifecycle.js';
import { scene, world } from '../viewport/scene.js';
import { select } from '../viewport/selection.js';
import { toast } from './dialogs.js';
import { repane, sec } from './properties.js';
import { ui } from './ribbon.js';

const ovl = new THREE.Group(); ovl.name = 'interference'; ovl.renderOrder = 12;
const matAll = new THREE.MeshBasicMaterial({ color: 0xe03131, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
const matOn = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
function clearOvl() { for (const o of ovl.children) o.geometry.dispose(); ovl.clear(); invalidate(); }
function drawOvl() {
  clearOvl();
  const R = S.idf && S.idf.res; if (!R) return;
  R.forEach((p, k) => {
    if (!p.mesh || !p.mesh.pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.mesh.pos, 3)); g.setIndex(p.mesh.idx);
    const m = new THREE.Mesh(g, k === S.idf.on ? matOn : matAll); m.userData.nopick = 1; m.renderOrder = 12; m.raycast = () => {};
    ovl.add(m);
  });
  if (!ovl.parent) scene.add(ovl);
  // the volumes are in assembly coordinates: under the world's root, as the parts are
  world.root.updateMatrixWorld(true); ovl.matrixAutoUpdate = false; ovl.matrix.copy(world.root.matrixWorld); ovl.matrixWorldNeedsUpdate = true;
  invalidate();
}

export function openInterf() {
  if (S.mode !== 'design' || !S.design || S.design.env !== 'asm') return toast('Interference Detection is in the Assembly environment');
  if (S.mate) return toast('A mate is being created. Click OK or Cancel first.');
  S.mc = null; S.idf = { res: null, busy: false, on: -1, sub: true };
  S.tab = 'prop'; ui(); repane();
  return calcInterf();
}
export function closeInterf() { if (!S.idf) return; S.idf = null; clearOvl(); repane(); }
// The parts to check, placed as they stand (never a mate only being previewed).
function partsNow() {
  const doc = committedDoc();
  world.root.updateMatrixWorld(true);
  const inv = world.root.matrixWorld.clone().invert(), ids = [], parts = [];
  for (const it of doc.items) {
    if (it.type !== 'cad' || it.sup || it.hidden || !getSrc(it.src)) continue;
    const r = world.rt.get(it.id); if (!r) continue;
    const e = inv.clone().multiply(r.g.matrixWorld).elements;
    ids.push(it.id); parts.push({ src: it.src, body: it.body || 0, m: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]] });
  }
  return { ids, parts };
}
// Calculate: resolves to the list of interferences [{ a, b, vol }] (a, b component ids), or null.
export function calcInterf() {
  const F = S.idf; if (!F) return Promise.resolve(null);
  const { ids, parts } = partsNow();
  if (parts.length < 2) { F.res = []; repane(); return Promise.resolve([]); }
  const srcs = {}; for (const p of parts) srcs[p.src] = getSrc(p.src);
  F.busy = true; repane();
  return cad('interfere', { parts, srcs }).then(r => {
    if (S.idf !== F) return null;
    let res = r.pairs.map(p => ({ a: ids[p.i], b: ids[p.j], vol: p.vol, box: p.box, mesh: p.mesh }));
    // Treat sub-assemblies as components: pairs inside one sub-assembly are not listed
    if (!F.sub) res = res.filter(p => !(item(p.a).sub && item(p.a).sub === item(p.b).sub));
    res.sort((x, y) => y.vol - x.vol);
    F.res = res; F.busy = false; F.on = -1; drawOvl(); repane();
    toast(res.length ? `${res.length} interference${res.length > 1 ? 's' : ''} found` : 'No interferences');
    return res.map(p => ({ a: p.a, b: p.b, vol: p.vol }));
  }).catch(e => { F.busy = false; F.res = null; repane(); toast('Interference Detection failed: ' + (e && e.message || e)); return null; });
}
export function interfHTML() {
  const F = S.idf, R = F.res;
  const list = F.busy ? '<div class="empty">Calculating…</div>' : !R ? '<div class="empty">Click Calculate</div>' : !R.length ? '<div class="empty"><b class="okc">No interferences.</b> No two components overlap.</div>'
    : R.map((p, k) => `<div class="tm idr${k === F.on ? ' on' : ''}" data-idr="${k}" title="Click to select it">${'<b class="bad">✕</b>'}<b>${esc(item(p.a)?.name || '?')} ↔ ${esc(item(p.b)?.name || '?')}</b><small>${nf(p.vol, p.vol < 10 ? 3 : 1)} mm³</small></div>`).join('');
  const tot = R && R.length ? `<div class="mst">${R.length} interference${R.length > 1 ? 's' : ''}, ${nf(R.reduce((s, p) => s + p.vol, 0), 1)} mm³ in all. The shared volumes are shown in red.</div>` : '';
  return `<div class="hd"><h2>Interference Detection</h2><div>Finds every pair of components whose solids overlap</div></div>
  <div class="mok"><button class="btn pri" id="idfOK">✓ OK</button><button class="btn" id="idfCalc"${F.busy ? ' disabled' : ''}>Calculate</button></div>
  ${sec('Results', list + tot)}
  ${sec('Options', `<label class="ck"><input type="checkbox" data-idfo="sub"${F.sub ? '' : ' checked'}> Treat sub-assemblies as components (leave out pairs inside one)</label><div class="mst">Touching faces are not interferences. Hidden and suppressed components are left out.</div>`)}`;
}
export function init() {
  onLoad.push(() => { if (S.idf) { S.idf = null; clearOvl(); } S.pat = null; });
  const pane = document.getElementById('pane');
  pane.addEventListener('click', e => {
    if (!S.idf) return;
    const t = e.target.closest('#idfOK,#idfCalc,[data-idr]'); if (!t) return;
    e.stopPropagation();
    if (t.id === 'idfOK') return closeInterf();
    if (t.id === 'idfCalc') return calcInterf();
    const k = +t.dataset.idr, p = S.idf.res && S.idf.res[k]; if (!p) return;
    S.idf.on = k; drawOvl(); select(p.a); S.tab = 'prop'; repane();
  });
  pane.addEventListener('change', e => { const el = e.target; if (S.idf && el.dataset && el.dataset.idfo === 'sub') { S.idf.sub = !el.checked; calcInterf(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.idf && !(e.target && e.target.tagName === 'INPUT')) closeInterf(); });
}
