// @target: /packages/swarm/scripts/build-dist.mjs [new file] | @lang: javascript | @theory: Operating Systems
// @intent: Bundles @workspace/swarm into dist/index.js in low memory while externalizing @workspace/core and @workspace/linguistics.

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
      name: 'external-workspace-deps',
      setup(build) {
        build.onResolve({ filter: /^@workspace\/core(\/.*)?$/ }, () => ({
          path: '../../core/dist/index.js',
          external: true,
        }));
        build.onResolve({ filter: /^@workspace\/core-store-json(\/.*)?$/ }, () => ({
          path: '../../core-store-json/dist/index.js',
          external: true,
        }));
        build.onResolve({ filter: /^@workspace\/linguistics(\/.*)?$/ }, () => ({
          path: '../../linguistics/dist/index.js',
          external: true,
        }));
      },
    },
  ],
});

fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from '../src/index';\n", 'utf8');
