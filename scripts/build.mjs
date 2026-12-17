// Bundles src/main.js with esbuild and inlines it, with the styles, into src/index.html.
// The result is one self-contained HTML file that opens offline: dist/mo-phong-he-thong-3d.html
// Usage: node scripts/build.mjs          (one build)
//        node scripts/build.mjs --watch  (rebuild on every change under src/)
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = p => path.join(root, 'src', p);
const OUT = path.join(root, 'dist', 'mo-phong-he-thong-3d.html');
// Order matters: later sheets override earlier ones.
const STYLES = ['styles/base.css', 'styles/panels.css', 'styles/theme.css'];
const LICENSE = '/* three.js r187, MIT License, Copyright 2010-2026 three.js authors */\n';

export async function build() {
  const r = await esbuild.build({
    entryPoints: [src('main.js')], bundle: true, minify: true, format: 'iife',
    write: false, target: 'es2020', legalComments: 'none',
  });
  // Keep the inlined script from closing its own <script> tag.
  const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const css = STYLES.map(f => fs.readFileSync(src(f), 'utf8')).join('\n');
  const html = fs.readFileSync(src('index.html'), 'utf8')
    .replace('/*STYLES*/', () => css)
    .replace('/*APPJS*/', () => LICENSE + js);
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
