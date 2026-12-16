// @target: /packages/mcp/scripts/build-dist.mjs | @lang: javascript | @theory: Operating Systems
// @intent: Bundle @workspace/mcp library and CLI entrypoints under the 96 MB heap budget while externalizing Odin workspace packages.

import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

const externalWorkspacePlugin = {
  name: 'external-workspace-deps',
  setup(build) {
    build.onResolve({ filter: /^@workspace\/core-store-json(\/.*)?$/ }, () => ({
      path: '../../core-store-json/dist/index.js',
      external: true,
    }));
    build.onResolve({ filter: /^@workspace\/core(\/.*)?$/ }, () => ({
      path: '../../core/dist/index.js',
      external: true,
    }));
    build.onResolve({ filter: /^@workspace\/linguistics(\/.*)?$/ }, () => ({
      path: '../../linguistics/dist/index.js',
      external: true,
    }));
    build.onResolve({ filter: /^@workspace\/swarm(\/.*)?$/ }, () => ({
      path: '../../swarm/dist/index.js',
      external: true,
    }));
  },
};

await esbuild.build({
  entryPoints: [
    path.join(root, 'src', 'index.ts'),
    path.join(root, 'src', 'cli.ts'),
  ],
  outdir: distDir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  sourcemap: false,
  logLevel: 'silent',
  plugins: [externalWorkspacePlugin],
});

fs.writeFileSync(path.join(distDir, 'index.d.ts'), "export * from '../src/index';\n", 'utf8');
