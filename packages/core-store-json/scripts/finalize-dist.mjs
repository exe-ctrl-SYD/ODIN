// @target: /packages/core-store-json/scripts/finalize-dist.mjs [new file] | @lang: javascript | @theory: Operating Systems
// @intent: Builds packages/core-store-json/dist/index.js via esbuild in low memory while referencing ../../core/dist/index.js as an external ESM dependency.

import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(root, 'src', 'index.ts')],
  outfile: path.join(distDir, 'index.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  sourcemap: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'external-workspace-core',
      setup(build) {
        build.onResolve({ filter: /^@workspace\/core(\/.*)?$/ }, () => ({
          path: '../../core/dist/index.js',
          external: true,
        }));
      },
    },
  ],
});

fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from '../src/index';\n", 'utf8');
