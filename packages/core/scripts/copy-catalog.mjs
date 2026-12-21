// @target: /packages/core/scripts/copy-catalog.mjs | @lang: javascript | @theory: Operating Systems
// @intent: Builds packages/core/dist/index.js via esbuild in low memory, slices templates.json into per-template JSON files + manifest.json, and wires a lazy loader so dist/index.js never eagerly embeds the 1.5 MB template corpus.

import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const targetDir = path.join(distDir, 'cards');
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(targetDir, { recursive: true });

const loreTemplatesSrcDir = path.join(root, 'src', 'cards', 'lore-templates');
const loreTemplatesDistDir = path.join(targetDir, 'lore-templates');
const slicesDistDir = path.join(loreTemplatesDistDir, 'slices');
fs.mkdirSync(slicesDistDir, { recursive: true });

// Copy static catalogs & declarations
for (const filename of ['templates.json', 'reference.json', 'templates.schema.json', 'fields.jsonl']) {
  const srcFile = path.join(loreTemplatesSrcDir, filename);
  if (fs.existsSync(srcFile)) {
    fs.copyFileSync(srcFile, path.join(loreTemplatesDistDir, filename));
  }
}

// Slice the 1.5 MB templates.json into per-template JSON files + compact manifest.json
const allTemplates = JSON.parse(fs.readFileSync(path.join(loreTemplatesSrcDir, 'templates.json'), 'utf8'));
const manifest = allTemplates.map((tpl) => {
  let fieldCount = 0;
  for (const sec of tpl.sections ?? []) {
    fieldCount += (sec.fields ?? []).length;
    for (const sub of sec.subsections ?? []) {
      fieldCount += (sub.fields ?? []).length;
    }
  }
  const safeId = String(tpl.id).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '_');
  fs.writeFileSync(path.join(slicesDistDir, `${safeId}.json`), JSON.stringify(tpl), 'utf8');
  return {
    id: tpl.id,
    title: tpl.title,
    category: tpl.category,
    sig: tpl.sig ?? null,
    kind: tpl.kind ?? 'template',
    component_of: tpl.component_of ?? null,
    supersedes: tpl.supersedes ?? null,
    content_flag: tpl.content_flag ?? null,
    domains: tpl.domains ?? [],
    purpose: tpl.purpose ?? '',
    fieldCount,
  };
});
fs.writeFileSync(path.join(loreTemplatesDistDir, 'manifest.json'), JSON.stringify(manifest), 'utf8');

const lazyTemplatesPlugin = {
  name: 'lazy-templates-json',
  setup(build) {
    build.onResolve({ filter: /^node:/ }, (args) => ({
      path: args.path,
      external: true,
    }));
    build.onResolve({ filter: /lore-templates[/\\]lazyLoader(?:\.ts)?$/ }, () => ({
      path: 'odin:lazy-templates-json',
      namespace: 'odin-lazy-templates',
    }));
    build.onLoad({ filter: /.*/, namespace: 'odin-lazy-templates' }, () => ({
      loader: 'js',
      contents: `
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const baseDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cards', 'lore-templates');
const slicesDir = path.join(baseDir, 'slices');
let cachedManifest = null;
let cachedAll = null;

export default {
  __odinLazyTemplates: true,
  get manifest() {
    if (!cachedManifest) {
      cachedManifest = JSON.parse(fs.readFileSync(path.join(baseDir, 'manifest.json'), 'utf8'));
    }
    return cachedManifest;
  },
  loadById(id) {
    const safeId = String(id ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '_');
    if (!safeId) return undefined;
    const slicePath = path.join(slicesDir, safeId + '.json');
    if (!fs.existsSync(slicePath)) return undefined;
    return JSON.parse(fs.readFileSync(slicePath, 'utf8'));
  },
  loadAll() {
    if (!cachedAll) {
      cachedAll = JSON.parse(fs.readFileSync(path.join(baseDir, 'templates.json'), 'utf8'));
    }
    return cachedAll;
  },
};
`,
    }));
  },
};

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
  plugins: [lazyTemplatesPlugin],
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

fs.writeFileSync(
  path.join(loreTemplatesDistDir, 'templates.d.ts'),
  'declare const templates: any[];\nexport default templates;\n',
  'utf8',
);
fs.writeFileSync(
  path.join(loreTemplatesDistDir, 'reference.d.ts'),
  'declare const reference: any;\nexport default reference;\n',
  'utf8',
);
