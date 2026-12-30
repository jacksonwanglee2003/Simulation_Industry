// Bundles src/main.js with esbuild and inlines it, with the styles, into src/index.html.
// The result is one self-contained HTML file that opens offline: dist/mo-phong-he-thong-3d.html
// Usage: node scripts/build.mjs          (one build)
//        node scripts/build.mjs --watch  (rebuild on every change under src/)
import * as esbuild from 'esbuild';
import fs from 'fs';
import zlib from 'zlib';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = p => path.join(root, 'src', p);
const OUT = path.join(root, 'dist', 'mo-phong-he-thong-3d.html');
// Order matters: later sheets override earlier ones.
const STYLES = ['styles/base.css', 'styles/panels.css', 'styles/theme.css', 'styles/pro.css', 'styles/prog.css', 'styles/help.css'];
const LICENSE = '/* three.js r187, MIT License, Copyright 2010-2026 three.js authors */\n';
// The CAD kernel: OpenCascade compiled to WebAssembly by occt-wasm (LGPL-2.1 with the OCCT exception;
// source at https://github.com/Open-Cascade-SAS/OCCT and https://github.com/andymai/occt-wasm).
const OCCT_LICENSE = '/* occt-wasm, OpenCascade Technology 8, LGPL-2.1-only WITH OCCT-exception-1.0, https://github.com/andymai/occt-wasm */\n';
const WASM = path.join(root, 'node_modules', 'occt-wasm', 'dist', 'occt-wasm.wasm');
// The gzipped binary changes only when the package does, so it is cached beside node_modules.
function occtB64() {
  const st = fs.statSync(WASM), cache = path.join(root, 'node_modules', '.cache', `occt-${st.size}-${st.mtimeMs | 0}.b64`);
  if (fs.existsSync(cache)) return fs.readFileSync(cache, 'utf8');
  const b64 = zlib.gzipSync(fs.readFileSync(WASM), { level: 9 }).toString('base64');
  fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, b64);
  return b64;
}
// The 2D sketch solver: FreeCAD's PlaneGCS compiled to WebAssembly by @salusoft89/planegcs.
const PLANEGCS = path.join(root, 'node_modules', '@salusoft89', 'planegcs', 'dist', 'planegcs_dist', 'planegcs.wasm');
const PLANEGCS_LICENSE = '/* @salusoft89/planegcs 1.3.0 (FreeCAD PlaneGCS), LGPL-2.0-or-later, https://github.com/Salusoft89/planegcs */\n';
const noClose = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

export async function build() {
  const r = await esbuild.build({
    entryPoints: [src('main.js')], bundle: true, minify: true, format: 'iife',
    write: false, target: 'es2020', legalComments: 'none',
    // planegcs' loader also has a Node branch; in the page it is never taken
    external: ['node:*'], define: { 'import.meta.url': '"https://localhost/app.js"' }, logLevel: 'error',
  });
  // The CAD worker is a bundle of its own, kept in the page as text until a CAD screen starts it.
  const wr = await esbuild.build({
    entryPoints: [src('cad/worker.js')], bundle: true, minify: true, format: 'iife', platform: 'browser',
    write: false, target: 'es2022', legalComments: 'none', external: ['node:*'],
    define: { 'import.meta.url': '"https://localhost/cad-worker.js"' }, logLevel: 'error',
  });
  // Keep the inlined scripts from closing their own <script> tag.
  const js = noClose(r.outputFiles[0].text), wjs = noClose(OCCT_LICENSE + wr.outputFiles[0].text);
  const css = STYLES.map(f => fs.readFileSync(src(f), 'utf8')).join('\n');
  const html = fs.readFileSync(src('index.html'), 'utf8')
    .replace('/*STYLES*/', () => css)
    .replace('/*CADWORKER*/', () => wjs)
    .replace('/*OCCTWASM*/', () => occtB64())
    .replace('/*PLANEGCS*/', () => fs.readFileSync(PLANEGCS).toString('base64'))
    .replace('/*APPJS*/', () => LICENSE + PLANEGCS_LICENSE + js);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, html);
  return { bytes: html.length, js: js.length };
}

const t0 = Date.now();
const r = await build();
console.log(`built ${path.relative(root, OUT)}: ${(r.bytes / 1024).toFixed(0)} KB in ${Date.now() - t0} ms`);

if (process.argv.includes('--watch')) {
  let timer = null;
  console.log('watching src/ for changes (Ctrl+C to stop)');
  fs.watch(path.join(root, 'src'), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => build()
      .then(r => console.log(`rebuilt: ${(r.bytes / 1024).toFixed(0)} KB`))
      .catch(e => console.error(e.message)), 100);
  });
}
