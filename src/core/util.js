// Small helpers shared by every layer: DOM query, HTML escaping, number formatting.
// Also sets three.js to Z-up before anything else is built (units are mm, angles in degrees).
import * as THREE from 'three';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
export const V3 = THREE.Vector3;
export const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const nf = (x, d = 0) => Number.isFinite(x) ? x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '–';
export const r1 = x => Math.round(x * 10) / 10;
export const numStr = v => String(Math.round(+v * 1000) / 1000);
