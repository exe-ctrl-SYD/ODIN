// @target: /packages/core/scripts/copy-catalog.mjs [new file] | @lang: javascript | @theory: Operating Systems
// @intent: Builds packages/core/dist/index.js via esbuild in low memory and copies toolkit catalogs and declarations into dist/cards.

import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const targetDir = path.join(distDir, 'cards');
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(targetDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(root, 'src', 'index.ts')],
  outfile: path.join(distDir, 'index.js'),
  bundle: true,
  platform: 'neutral',
  mainFields: ['module', 'main'],
  format: 'esm',
  packages: 'external',
  sourcemap: false,
  logLevel: 'silent',
});

fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from '../src/index';\n", 'utf8');

fs.copyFileSync(
  path.join(root, 'src', 'cards', 'toolkit-catalog.v1.json'),
  path.join(targetDir, 'toolkit-catalog.v1.json'),
);
fs.writeFileSync(
  path.join(targetDir, 'toolkit-catalog.v1.d.ts'),
  'declare const catalog: any;\nexport default catalog;\n',
  'utf8',
);
fs.copyFileSync(
  path.join(root, 'src', 'cards', 'toolkit-catalog.v2.json'),
  path.join(targetDir, 'toolkit-catalog.v2.json'),
);
fs.writeFileSync(
  path.join(targetDir, 'toolkit-catalog.v2.d.ts'),
  'declare const catalogV2: any;\nexport default catalogV2;\n',
  'utf8',
);
