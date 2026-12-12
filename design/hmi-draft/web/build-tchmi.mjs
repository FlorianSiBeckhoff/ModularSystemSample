// Copies the 3D parts into the TwinCAT HMI project:
//   HMI/Lib/three-cupline.js          three.js (one file, loaded as a dependency in tchmiconfig.json)
//   HMI/Imports/Models/cup-line.glb   the Blender model for every number of cups (see ../blender/build.ps1)
// The HMI code itself (HMI/CodeBehind/CupLine3D.js) is edited directly in the HMI project.
//   npm run tchmi
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const hmi = join(here, '..', '..', '..', 'HMI');

mkdirSync(join(hmi, 'Lib'), { recursive: true });
mkdirSync(join(hmi, 'Imports', 'Models'), { recursive: true });

const libPath = join(hmi, 'Lib', 'three-cupline.js');
await build({
  entryPoints: [join(here, 'src', 'three-vendor.js')],
  bundle: true, minify: true, format: 'iife', target: 'es2022', outfile: libPath,
  legalComments: 'eof',
  banner: { js: '/* three.js r187 (MIT license) for the cup line 3D view. Built by design/hmi-draft/web/build-tchmi.mjs - do not edit. */' },
});
const glbPath = join(hmi, 'Imports', 'Models', 'cup-line.glb');
copyFileSync(join(here, '..', 'build', 'cup-line.glb'), glbPath);

for (const p of [libPath, glbPath]) console.log(`${p}  ${(statSync(p).size / 1048576).toFixed(2)} MB`);
