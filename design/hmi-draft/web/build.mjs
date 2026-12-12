// Packs the HMI draft into one HTML file that works without internet:
// JavaScript (three.js included), CSS and the Blender model (as base64) all go inside.
//   npm install      (once)
//   npm run build    -> ../cup-line-hmi.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const glbPath = join(here, '..', 'build', 'cup-line-preview.glb');   // the model put together for 2 cups (build.ps1)
const outPath = join(here, '..', 'cup-line-hmi.html');

const js = (await build({
  entryPoints: [join(here, 'src', 'main.js')],
  bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, legalComments: 'none',
})).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const css = readFileSync(join(here, 'src', 'style.css'), 'utf8');
const glb = readFileSync(glbPath).toString('base64');
let html = readFileSync(join(here, 'src', 'index.html'), 'utf8');
html = html.replace('/*CSS*/', () => css)
           .replace('/*MODEL*/', () => `window.MODEL_B64="${glb}";`)
           .replace('/*JS*/', () => js);
writeFileSync(outPath, html);
console.log(`${outPath}  ${(statSync(outPath).size / 1048576).toFixed(1)} MB`);
