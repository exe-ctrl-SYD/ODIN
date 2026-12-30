// @target: /scripts/phase3-scaling-cartridges.test.mjs | @lang: javascript | @theory: Lazy Lexicon Loading & Cold-by-Default Multi-Subsystem ROM Cartridges
// @intent: Verify Phase 3 scaling upgrades under the 96 MB heap profile: lazy YggdrasilLexicalGraph loading with zero-touch disk preservation, cold-by-default multi-subsystem Linux cartridges (build, list, pread lookup, Heimdall secrecy, cross-cartridge boundaries without opening .bin shards, bounded hydrate/evict), CLI commands, and dual-locale byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const corePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core/dist/index.js')).href;
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;
const mcpPkgUrl = pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href;

const corePkg = await import(corePkgUrl);
const storePkg = await import(storePkgUrl);
const mcpPkg = await import(mcpPkgUrl);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildFourSubsystemKernelRepo(dir) {
  writeFile(
    path.join(dir, 'include/linux/kernel_api.h'),
    `#ifndef _LINUX_KERNEL_API_H
#define _LINUX_KERNEL_API_H
extern int sched_pick_next(int cpu);
extern int mm_alloc_pages(int order);
extern int ext4_sync_node(int ino);
#endif
`,
  );

  // Subsystem 1: sched (with a sealed file)
  writeFile(
    path.join(dir, 'sched/core.c'),
    `#include <linux/kernel_api.h>
int sched_pick_next(int cpu)
{
#ifdef CONFIG_KERNEL_DEMO
\treturn cpu + 1;
#endif
\treturn cpu;
}
EXPORT_SYMBOL_GPL(sched_pick_next);
`,
  );
  writeFile(
    path.join(dir, 'sched/secret_key.c'),
    `#include <linux/kernel_api.h>
int sched_secret_policy(void)
{
\treturn 1337;
}
`,
  );
  writeFile(path.join(dir, 'sched/Kconfig'), 'config KERNEL_DEMO\n\tbool "Demo"\n');

  // Subsystem 2: mm
  writeFile(
    path.join(dir, 'mm/page_alloc.c'),
    `#include <linux/kernel_api.h>
int mm_alloc_pages(int order)
{
\treturn order;
}
EXPORT_SYMBOL_GPL(mm_alloc_pages);
int mm_helper_one(int x) { return x + 1; }
int mm_helper_two(int x) { return x + 2; }
int mm_helper_three(int x) { return x + 3; }
int mm_helper_four(int x) { return x + 4; }
int mm_helper_five(int x) { return x + 5; }
int mm_helper_six(int x) { return x + 6; }
`,
  );
  writeFile(path.join(dir, 'mm/Kconfig'), 'config KERNEL_DEMO\n\tbool "Demo"\n');

  // Subsystem 3: fs_ext4
  writeFile(
    path.join(dir, 'fs/ext4/sync.c'),
    `#include <linux/kernel_api.h>
int ext4_sync_node(int ino)
{
\treturn mm_alloc_pages(0) + ino;
}
EXPORT_SYMBOL_GPL(ext4_sync_node);
`,
  );

  // Subsystem 4: drivers_nvme
  writeFile(
    path.join(dir, 'drivers/nvme/nvme_core.c'),
    `#include <linux/kernel_api.h>
int nvme_submit_cmd(int cpu)
{
#ifdef CONFIG_KERNEL_DEMO
\treturn sched_pick_next(cpu);
#endif
\treturn 0;
}
`,
  );
  writeFile(path.join(dir, 'drivers/nvme/Makefile'), 'obj-$(CONFIG_KERNEL_DEMO) += nvme_core.o\n');
}

test('Phase3 #1: lazy YggdrasilLexicalGraph loading and zero-touch disk preservation under 96 MB heap', async () => {
  const tmpData = makeTempDir('odin-phase3-lex-');
  try {
    // Build a synthetic 1,500-synset lexicon snapshot on disk
    const synsets = [];
    for (let i = 0; i < 1500; i += 1) {
      synsets.push({
        id: `syn:phase3_${i}`,
        lemma: `term_${i}`,
        pos: 'NOUN',
        gloss: `Synthetic term ${i} for lazy lexicon testing.`,
        sig: 'CPT',
        hypernymId: null,
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: [],
        antonyms: [],
        inflections: [],
        tags: [],
        contextCueTags: [],
        status: 'provisional',
        provenance: 'test',
      });
    }
    const lexPath = path.join(tmpData, 'odin-yggdrasil-lexicon.json');
    const lexJson = JSON.stringify({ version: 1, synsets });
    fs.writeFileSync(lexPath, lexJson, 'utf8');
    const beforeBytes = fs.readFileSync(lexPath, 'utf8');

    // Create 400 cards in the vault
    const engine = corePkg.createEngine();
    const world = engine.store.getWorld('default');
    for (let i = 0; i < 400; i += 1) {
      const nuid = `ODIN-CPT-P3_${i}`;
      world.cards.set(nuid, {
        id: nuid,
        nuid,
        version: 1,
        title: `Module ${i}`,
        sig: 'CPT',
        type: 'CPT',
        tags: [],
        content: `Summary content for module ${i}.`,
        fields: { summary: `Module ${i} summary.` },
      });
    }
    storePkg.saveWorldVaultToDisk(path.join(tmpData, 'odin-personal-vault.json'), world);

    const session = mcpPkg.createHeadlessOdinSession({ dataRootDir: tmpData });
    try {
      assert.equal(session.isLexiconLoaded(), false, 'lexicon must NOT load eagerly at session startup');

      const mcp = mcpPkg.createOdinMcpServer(session);
      const res = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'odin_huginn', arguments: { action: 'ask', query: 'What is Module 10?' } },
      });
      assert.ok(res && res.result, `odin_huginn(ask) must succeed without loading lexicon; got ${JSON.stringify(res)}`);
      assert.equal(session.isLexiconLoaded(), false, 'odin_huginn(ask) must keep lexicon unloaded');

      session.persistVault();
      assert.equal(session.isLexiconLoaded(), false, 'persistVault must not force-load lexicon');
      const afterBytes = fs.readFileSync(lexPath, 'utf8');
      assert.equal(afterBytes, beforeBytes, 'untouched lexicon file on disk must remain byte-identical');

      const heapBeforeLexMb = process.memoryUsage().heapUsed / (1024 * 1024);
      assert.ok(heapBeforeLexMb < 80, `expected heap < 80 MB before lexicon load, got ${heapBeforeLexMb.toFixed(1)} MB`);

      const lex = session.getLexicon();
      assert.equal(session.isLexiconLoaded(), true, 'getLexicon must hydrate lexicon on demand');
      assert.ok(lex.exportSnapshot().synsets.length >= 1500, 'loaded lexicon must contain all 1,500+ synsets');
    } finally {
      session.close();
    }
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('Phase3 #2: cold-by-default 4-subsystem Linux cartridges, pread lookup, Heimdall secrecy, boundaries, hydrate/evict, and CLI', () => {
  const repo = makeTempDir('odin-p3-repo-');
  const cartDir = makeTempDir('odin-p3-carts-');
  try {
    buildFourSubsystemKernelRepo(repo);

    // Compile 3 cartridges via API and 1 via CLI (`--follow-includes`)
    storePkg.compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'sched',
      outDir: cartDir,
      includeRoots: ['sched'],
      followIncludes: true,
      sealedPaths: ['sched/secret_key.c'],
    });
    storePkg.compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'mm',
      outDir: cartDir,
      includeRoots: ['mm'],
      followIncludes: true,
    });
    storePkg.compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'fs_ext4',
      outDir: cartDir,
      includeRoots: ['fs/ext4'],
      followIncludes: true,
    });

    const buildOut = execFileSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'cartridge', 'build',
        '--repo', repo,
        '--id', 'drivers_nvme',
        '--out-dir', cartDir,
        '--include-roots', 'drivers/nvme',
        '--follow-includes',
      ],
      { encoding: 'utf8', cwd: rootDir },
    );
    const buildJson = JSON.parse(buildOut);
    assert.equal(buildJson.ok, true);
    assert.equal(buildJson.subsystemId, 'drivers_nvme');

    const shelf = new storePkg.SubsystemCartridgeShelf(cartDir);
    try {
      // Cold by default: zero mounted ROM readers!
      assert.equal(shelf.listMounted().length, 0);
      const avail = shelf.listAvailable();
      assert.equal(avail.length, 4);
      assert.deepEqual(
        avail.map((a) => a.subsystemId),
        ['drivers_nvme', 'fs_ext4', 'mm', 'sched'],
      );

      // Cross-cartridge boundaries from JSON catalogs ONLY (zero .bin files mounted)
      const bounds = shelf.analyzeCrossCartridgeBoundaries('creator');
      assert.equal(shelf.listMounted().length, 0, 'boundary analysis must not mount any .bin shard');
      assert.equal(bounds.totalSubsystems, 4);
      assert.ok(
        bounds.matchedKsyms.some(
          (k) => k.symbol === 'sched_pick_next' && k.producers.includes('sched') && k.consumers.includes('drivers_nvme'),
        ),
        'expected matched ksym sched_pick_next (sched -> drivers_nvme)',
      );
      assert.ok(
        bounds.matchedKsyms.some(
          (k) => k.symbol === 'mm_alloc_pages' && k.producers.includes('mm') && k.consumers.includes('fs_ext4'),
        ),
        'expected matched ksym mm_alloc_pages (mm -> fs_ext4)',
      );
      assert.ok(
        bounds.sharedKconfig.some((c) => c.configName === 'CONFIG_KERNEL_DEMO' && c.subsystems.length >= 2),
        'expected shared CONFIG_KERNEL_DEMO across subsystems',
      );
      assert.ok(
        bounds.sharedHeaders.some((h) => h.filePath === 'include/linux/kernel_api.h' && h.subsystems.length === 4),
        'expected shared include/linux/kernel_api.h across all 4 subsystems',
      );

      // Heimdall secrecy: external observer MUST NOT see sched/secret_key.c or sched_secret_policy
      const extSecretFile = shelf.lookupFile('sched/secret_key.c', { role: 'external', autoMount: false });
      assert.equal(extSecretFile.length, 0, 'external observer must not see sealed file');
      const extSecretSym = shelf.lookupSymbol('sched_secret_policy', { role: 'external', autoMount: false });
      assert.equal(extSecretSym.length, 0, 'external observer must not see sealed symbol');
      const creatorSecretSym = shelf.lookupSymbol('sched_secret_policy', { role: 'creator', autoMount: false });
      assert.equal(creatorSecretSym.length, 1, 'creator observer must see sealed symbol');

      // Normal pread lookup
      const pickHits = shelf.lookupSymbol('sched_pick_next', { role: 'external', autoMount: false });
      assert.equal(pickHits.length, 1);
      assert.equal(pickHits[0].subsystemId, 'sched');

      // Bounded working-set hydration + eviction
      const engine = corePkg.createEngine();
      const world = engine.store.getWorld('default');
      const hyd = shelf.hydrateWorkingSet('mm', world, { role: 'external', maxCards: 5 });
      assert.equal(hyd.hydratedCount, 5);
      assert.ok(hyd.skippedByBudget > 0, 'expected skippedByBudget > 0 when maxCards caps hydration');
      assert.ok(world.cards.size === 5);

      const ev = shelf.evictSubsystem('mm', world);
      assert.equal(ev.evictedCount, 5);
      assert.equal(world.cards.size, 0, 'evicting subsystem must clear all its hydrated cards');
      assert.ok(!shelf.listMounted().includes('mm'), 'evicting subsystem must unmount its reader');
    } finally {
      shelf.closeAll();
    }

    // CLI list / query / boundaries
    const listOut = JSON.parse(
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, 'cartridge', 'list', '--dir', cartDir],
        { encoding: 'utf8', cwd: rootDir },
      ),
    );
    assert.equal(listOut.count, 4);

    const queryOut = JSON.parse(
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, 'cartridge', 'query', '--dir', cartDir, '--symbol', 'sched_pick_next', '--role', 'external'],
        { encoding: 'utf8', cwd: rootDir },
      ),
    );
    assert.equal(queryOut.hits.length, 1);
    assert.equal(queryOut.hits[0].subsystemId, 'sched');

    const boundsOut = JSON.parse(
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, 'cartridge', 'boundaries', '--dir', cartDir],
        { encoding: 'utf8', cwd: rootDir },
      ),
    );
    assert.equal(boundsOut.totalSubsystems, 4);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('Phase3 #3: LC_ALL=C vs LC_ALL=tr_TR.UTF-8 dual-locale byte parity on catalogs and boundaries', () => {
  const repo = makeTempDir('odin-p3-loc-repo-');
  const cartC = makeTempDir('odin-p3-loc-c-');
  const cartTr = makeTempDir('odin-p3-loc-tr-');
  try {
    writeFile(path.join(repo, 'include/linux/InitApi.h'), '#ifndef _INIT_API_H\n#define _INIT_API_H\nextern int InitIndex(void);\n#endif\n');
    writeFile(path.join(repo, 'init_a/InitCore.c'), '#include <linux/InitApi.h>\nint InitIndex(void) { return IS_ENABLED(CONFIG_INIT_DEMO); }\nEXPORT_SYMBOL(InitIndex);\n');
    writeFile(path.join(repo, 'init_b/InitUser.c'), '#include <linux/InitApi.h>\nint UseInit(void) { return InitIndex(); }\n');

    const run = (locale, outDir) => {
      const script = `
        import fs from 'node:fs';
        import path from 'node:path';
        import { compileSubsystemCartridge, SubsystemCartridgeShelf } from ${JSON.stringify(storePkgUrl)};
        compileSubsystemCartridge({ repoRoot: ${JSON.stringify(repo)}, subsystemId: 'init_a', outDir: ${JSON.stringify(outDir)}, includeRoots: ['init_a'], followIncludes: true });
        compileSubsystemCartridge({ repoRoot: ${JSON.stringify(repo)}, subsystemId: 'init_b', outDir: ${JSON.stringify(outDir)}, includeRoots: ['init_b'], followIncludes: true });
        const catA = fs.readFileSync(path.join(${JSON.stringify(outDir)}, 'init_a', 'cartridge-catalog.json'), 'utf8');
        const shelf = new SubsystemCartridgeShelf(${JSON.stringify(outDir)});
        const bounds = shelf.analyzeCrossCartridgeBoundaries('creator');
        shelf.closeAll();
        process.stdout.write(JSON.stringify({ catA, bounds }));
      `;
      return execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        encoding: 'utf8',
        env: { ...process.env, LC_ALL: locale, LANG: locale },
      });
    };

    const outC = run('C', cartC);
    const outTr = run('tr_TR.UTF-8', cartTr);
    assert.equal(outC, outTr, 'catalog and boundary report must be byte-identical across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(cartC, { recursive: true, force: true });
    fs.rmSync(cartTr, { recursive: true, force: true });
  }
});

test('Phase3 #4: mm-style 250-file C/H cartridge build with followIncludes stays under 96 MB heap and failed builds leave no empty folder', () => {
  const repo = makeTempDir('odin-p3-mm-repo-');
  const outDir = makeTempDir('odin-p3-mm-out-');
  try {
    // 1. Failed build must throw a clear error and leave no empty romDir
    const missingRepo = path.join(repo, 'does-not-exist');
    assert.throws(
      () => storePkg.compileSubsystemCartridge({
        repoRoot: missingRepo,
        subsystemId: 'mm_fail',
        outDir,
      }),
      /Failed to compile subsystem cartridge "mm_fail"/,
    );
    assert.equal(fs.existsSync(path.join(outDir, 'mm_fail')), false, 'Failed cartridge build must not leave empty romDir');

    // 2. Build 200 C files + 50 shared headers in mm/ and include/mm/
    for (let h = 0; h < 50; h += 1) {
      writeFile(
        path.join(repo, `include/mm/mm_hdr_${h}.h`),
        `#ifndef _MM_HDR_${h}_H\n#define _MM_HDR_${h}_H\nextern int mm_fn_${h}(int order);\n#endif\n`,
      );
    }
    for (let c = 0; c < 200; c += 1) {
      const h1 = c % 50;
      const h2 = (c + 1) % 50;
      writeFile(
        path.join(repo, `mm/page_mod_${c}.c`),
        `#include <mm/mm_hdr_${h1}.h>\n#include <mm/mm_hdr_${h2}.h>\nint mm_impl_${c}(int x) { return mm_fn_${h1}(x) + ${c}; }\nEXPORT_SYMBOL_GPL(mm_impl_${c});\n`,
      );
    }

    const report = storePkg.compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'mm',
      outDir,
      includeRoots: ['mm'],
      followIncludes: true,
      maxFiles: 500,
    });
    assert.equal(report.ok, true);
    assert.equal(report.fileCount, 250);
    assert.ok(report.cardCount >= 400);
    assert.ok(
      report.linkCount > report.symbolCount,
      `Expected linkCount (${report.linkCount}) > symbolCount (${report.symbolCount})`,
    );
    assert.ok(report.heapUsedMb < 85, `Expected heapUsedMb < 85 MB, got ${report.heapUsedMb} MB`);
    assert.equal(fs.existsSync(report.catalogPath), true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('Phase3 #4b: LKI-046 restores cross-file calls and imports links in cartridges with skipFilesSummary: true, spill cleanup, direct-Vor parity, <85 MB heap, and C vs tr_TR.UTF-8 parity', () => {
  const repo = makeTempDir('odin-p3-lki046-repo-');
  const outDir = makeTempDir('odin-p3-lki046-out-');
  const outC = makeTempDir('odin-p3-lki046-c-');
  const outTr = makeTempDir('odin-p3-lki046-tr-');
  try {
    // Build 50 shared headers + 200 C files (0..49 define mm_fn_<i>, all 200 #include headers & call mm_fn_<h1)
    // plus one sealed C file calling mm_fn_0 to verify isSecret preservation across spill + link passes.
    for (let h = 0; h < 50; h += 1) {
      writeFile(
        path.join(repo, `include/mm/mm_hdr_${h}.h`),
        `#ifndef _MM_HDR_${h}_H\n#define _MM_HDR_${h}_H\nextern int mm_fn_${h}(int order);\n#endif\n`,
      );
    }
    for (let c = 0; c < 200; c += 1) {
      const h1 = c % 50;
      const h2 = (c + 1) % 50;
      const defImpl = c < 50 ? `int mm_fn_${c}(int order) { return order + ${c}; }\nEXPORT_SYMBOL_GPL(mm_fn_${c});\n` : '';
      const secretCall = c === 0 ? ' + mm_secret_helper(x)' : '';
      writeFile(
        path.join(repo, `mm/page_mod_${c}.c`),
        `#include <mm/mm_hdr_${h1}.h>\n#include <mm/mm_hdr_${h2}.h>\n${defImpl}int mm_impl_${c}(int x) { return mm_fn_${h1}(x)${secretCall} + ${c}; }\nEXPORT_SYMBOL_GPL(mm_impl_${c});\n`,
      );
    }
    writeFile(
      path.join(repo, 'mm/secret_mm.c'),
      `#include <mm/mm_hdr_0.h>\nint mm_secret_helper(int v) { return v + 7; }\nint mm_secret_caller(int x) { return mm_fn_0(x); }\n`,
    );

    const spillDirsBefore = new Set(
      fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('odin-vor-link-spill-')),
    );

    const report = storePkg.compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'mm',
      outDir,
      includeRoots: ['mm'],
      followIncludes: true,
      sealedPaths: ['mm/secret_mm.c'],
      maxFiles: 500,
    });
    assert.equal(report.ok, true);
    assert.equal(report.fileCount, 251);
    assert.ok(
      report.linkCount > report.symbolCount,
      `Expected linkCount (${report.linkCount}) > symbolCount (${report.symbolCount})`,
    );
    assert.ok(report.heapUsedMb < 85, `Expected heapUsedMb < 85 MB, got ${report.heapUsedMb} MB`);

    const rawCatalog = fs.readFileSync(report.catalogPath, 'utf8');
    const catalog = JSON.parse(rawCatalog);
    assert.equal(
      rawCatalog,
      `${JSON.stringify(catalog, null, 2)}\n`,
      'Streamed cartridge-catalog.json must be byte-identical to JSON.stringify(..., null, 2)',
    );
    assert.equal(catalog.linkCount, report.linkCount);
    assert.ok(catalog.linkCount > catalog.symbolCount);

    // Check ROM crossings contain both calls and imports links
    const reader = new storePkg.SealShardedRomReader(report.romDir, 'creator');
    try {
      const crossings = reader.getVisibleCrossings();
      assert.ok(
        crossings.some((cr) => cr.sampleRelTypes.includes('calls')),
        'Expected ROM crossings to include at least one calls link',
      );
      assert.ok(
        crossings.some((cr) => cr.sampleRelTypes.includes('imports')),
        'Expected ROM crossings to include at least one imports link',
      );
    } finally {
      reader.close();
    }

    // Verify exact link parity between skipFilesSummary: true (spilled/compact) and direct Vor (skipFilesSummary: false)
    const cartVor = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      scope: 'mm',
      serviceBox: 'mm',
      includeRoots: ['mm'],
      followIncludes: true,
      sealedPaths: ['mm/secret_mm.c'],
      maxFiles: 500,
      skipEngine: true,
      skipArena: true,
      skipFilesSummary: true,
    });
    const directVor = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      scope: 'mm',
      serviceBox: 'mm',
      includeRoots: ['mm'],
      followIncludes: true,
      sealedPaths: ['mm/secret_mm.c'],
      maxFiles: 500,
      skipEngine: true,
      skipArena: true,
      skipFilesSummary: false,
    });
    assert.equal(cartVor.files.length, 0, 'skipFilesSummary: true must keep files summary array empty');
    assert.equal(cartVor.links.length, report.linkCount);
    assert.equal(cartVor.links.length, directVor.links.length);
    assert.ok(cartVor.links.some((l) => l.relationshipType === 'calls'), 'Expected calls links in Vor result');
    assert.ok(cartVor.links.some((l) => l.relationshipType === 'imports'), 'Expected imports links in Vor result');
    assert.ok(
      cartVor.links.some((l) => l.relationshipType === 'calls' && l.isSecret === true),
      'Expected sealed caller isSecret flag to survive spill',
    );
    const sealedSymNuids = new Set(
      cartVor.cards.filter((c) => c.boundary?.state === 'sealed').map((c) => c.nuid),
    );
    const assertSealCoverage = (label, links) => {
      let linksFromSealedNotSecret = 0;
      let linksToSealedNotSecret = 0;
      for (const l of links) {
        if (l.relationshipType !== 'calls' && l.relationshipType !== 'tests') continue;
        if (sealedSymNuids.has(l.sourceNuid) && l.isSecret !== true) linksFromSealedNotSecret += 1;
        if (sealedSymNuids.has(l.targetNuid) && l.isSecret !== true) linksToSealedNotSecret += 1;
      }
      assert.equal(linksFromSealedNotSecret, 0, `${label}: calls/tests from sealed symbols must have isSecret: true`);
      assert.equal(linksToSealedNotSecret, 0, `${label}: calls/tests to sealed symbols must have isSecret: true`);
    };
    assertSealCoverage('cartVor', cartVor.links);
    assertSealCoverage('directVor', directVor.links);
    const cardByNuid = new Map(cartVor.cards.map((c) => [c.nuid, c]));
    assert.ok(
      cartVor.links.some((l) => {
        if (l.relationshipType !== 'calls') return false;
        const src = cardByNuid.get(l.sourceNuid);
        const tgt = cardByNuid.get(l.targetNuid);
        return (
          src?.fields?.symbol_name === 'mm_impl_0' &&
          tgt?.fields?.symbol_name === 'mm_secret_helper' &&
          !sealedSymNuids.has(l.sourceNuid) &&
          sealedSymNuids.has(l.targetNuid) &&
          l.isSecret === true
        );
      }),
      'Expected unsealed mm_impl_0 -> sealed mm_secret_helper calls link with isSecret: true',
    );
    const extReader = new storePkg.SealShardedRomReader(report.romDir, 'external');
    try {
      for (const sNuid of sealedSymNuids) {
        assert.equal(extReader.readCardByNuid(sNuid), null, `external must not read sealed symbol ${sNuid}`);
      }
      for (const cr of extReader.getVisibleCrossings()) {
        assert.ok(
          !cr.k1.startsWith('secret:') && !cr.k2.startsWith('secret:'),
          `external must not see secret shard crossing ${cr.pairKey}`,
        );
      }
    } finally {
      extReader.close();
    }
    assert.deepEqual(cartVor.links, directVor.links, 'skipFilesSummary: true link set must match direct Vor identically');

    // Verify no temporary spill directories were left behind
    const spillDirsAfter = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('odin-vor-link-spill-'));
    const leaked = spillDirsAfter.filter((n) => !spillDirsBefore.has(n));
    assert.deepEqual(leaked, [], `Leaked temp spill directories: ${leaked.join(', ')}`);

    // Dual-locale byte parity under 96 MB heap cap
    const runLocale = (locale, targetOut) => {
      const script = `
        import assert from 'node:assert/strict';
        import fs from 'node:fs';
        import path from 'node:path';
        import { compileSubsystemCartridge, indexRepositoryWithVor } from ${JSON.stringify(storePkgUrl)};
        const report = compileSubsystemCartridge({
          repoRoot: ${JSON.stringify(repo)},
          subsystemId: 'mm',
          outDir: ${JSON.stringify(targetOut)},
          includeRoots: ['mm'],
          followIncludes: true,
          sealedPaths: ['mm/secret_mm.c'],
          maxFiles: 500,
        });
        assert.ok(report.linkCount > report.symbolCount);
        assert.ok(report.heapUsedMb < 85, 'heapUsedMb=' + report.heapUsedMb);
        const vor = indexRepositoryWithVor({
          repoRoot: ${JSON.stringify(repo)},
          scope: 'mm',
          serviceBox: 'mm',
          includeRoots: ['mm'],
          followIncludes: true,
          sealedPaths: ['mm/secret_mm.c'],
          maxFiles: 500,
          skipEngine: true,
          skipArena: true,
          skipFilesSummary: true,
        });
        const catalog = fs.readFileSync(path.join(report.romDir, 'cartridge-catalog.json'), 'utf8');
        const manifest = fs.readFileSync(path.join(report.romDir, 'manifest.json'), 'utf8');
        process.stdout.write(JSON.stringify({ catalog, manifest, links: vor.links }));
      `;
      return execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
    };

    const resC = runLocale('C', outC);
    const resTr = runLocale('tr_TR.UTF-8', outTr);
    assert.equal(resC, resTr, 'LKI-046 cartridge catalog, manifest, and links must be byte-identical across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
  }
});

test('Phase3 #4c: drivers_clk__p03-scale 331-file cartridge (~24k cards, ~47k links) stays under 85 MB heap without --expose-gc and matches across C and tr_TR.UTF-8', () => {
  const repo = makeTempDir('odin-p3-clk-repo-');
  const outC = makeTempDir('odin-p3-clk-c-');
  const outTr = makeTempDir('odin-p3-clk-tr-');
  try {
    const dirs = [
      { rel: 'drivers/clk/qcom', count: 111 },
      { rel: 'drivers/clk/ralink', count: 110 },
      { rel: 'drivers/clk/renesas', count: 110 },
    ];
    const totalFiles = 331;
    const funcsPerFile = 72;
    let fileIdx = 0;
    for (const d of dirs) {
      for (let j = 0; j < d.count; j += 1) {
        const lines = [];
        for (let k = 0; k < funcsPerFile; k += 1) {
          if (k === 0) {
            lines.push(`int clk_f${fileIdx}_0(int x) { return x + ${fileIdx}; }`);
          } else if (k % 2 === 0) {
            lines.push(`int clk_f${fileIdx}_${k}(int x) { return clk_f${fileIdx}_${k - 1}(x) + ${k}; }`);
          } else {
            const targetFile = (fileIdx + 1) % totalFiles;
            lines.push(`int clk_f${fileIdx}_${k}(int x) { return clk_f${targetFile}_0(x) + ${k}; }`);
          }
        }
        writeFile(path.join(repo, `${d.rel}/clk_${String(fileIdx).padStart(3, '0')}.c`), `${lines.join('\n')}\n`);
        fileIdx += 1;
      }
    }

    const spillDirsBefore = new Set(
      fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('odin-vor-link-spill-')),
    );

    const runLocale = (locale, targetOut) => {
      const script = `
        import assert from 'node:assert/strict';
        import { compileSubsystemCartridge, SealShardedRomReader } from ${JSON.stringify(storePkgUrl)};
        const report = compileSubsystemCartridge({
          repoRoot: ${JSON.stringify(repo)},
          subsystemId: 'drivers_clk__p03',
          outDir: ${JSON.stringify(targetOut)},
          includeRoots: ['drivers/clk/qcom', 'drivers/clk/ralink', 'drivers/clk/renesas'],
          followIncludes: false,
          maxFiles: 2000,
        });
        assert.equal(report.ok, true);
        assert.equal(report.fileCount, 331);
        assert.ok(report.cardCount >= 23800, 'Expected cardCount >= 23800, got ' + report.cardCount);
        assert.ok(report.linkCount >= 45000, 'Expected linkCount >= 45000, got ' + report.linkCount);
        assert.ok(report.heapUsedMb < 85, 'Expected heapUsedMb < 85 MB, got ' + report.heapUsedMb);
        const reader = new SealShardedRomReader(report.romDir, 'creator');
        try {
          const hasCalls = reader.getVisibleCrossings().some((cr) => cr.sampleRelTypes.includes('calls'));
          assert.ok(hasCalls, 'Expected ROM crossings to include calls links');
        } finally {
          reader.close();
        }
        process.stdout.write(JSON.stringify({
          cardCount: report.cardCount,
          linkCount: report.linkCount,
          heapUsedMb: report.heapUsedMb,
        }));
      `;
      const out = execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
      return JSON.parse(out);
    };

    const resC = runLocale('C', outC);
    const resTr = runLocale('tr_TR.UTF-8', outTr);
    assert.equal(resC.cardCount, resTr.cardCount);
    assert.equal(resC.linkCount, resTr.linkCount);

    const catC = fs.readFileSync(path.join(outC, 'drivers_clk__p03', 'cartridge-catalog.json'));
    const catTr = fs.readFileSync(path.join(outTr, 'drivers_clk__p03', 'cartridge-catalog.json'));
    assert.ok(catC.equals(catTr), 'drivers_clk__p03 cartridge-catalog.json must be byte-identical across C and tr_TR.UTF-8');

    const manC = fs.readFileSync(path.join(outC, 'drivers_clk__p03', 'manifest.json'));
    const manTr = fs.readFileSync(path.join(outTr, 'drivers_clk__p03', 'manifest.json'));
    assert.ok(manC.equals(manTr), 'drivers_clk__p03 manifest.json must be byte-identical across C and tr_TR.UTF-8');

    const spillDirsAfter = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('odin-vor-link-spill-'));
    const leaked = spillDirsAfter.filter((n) => !spillDirsBefore.has(n));
    assert.deepEqual(leaked, [], `Leaked temp spill directories: ${leaked.join(', ')}`);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
  }
});

test('Phase3 #5: cartridge build-all --jobs N produces byte-identical output to sequential build and reports failed subsystems', () => {
  const repo = makeTempDir('odin-p3-baset-');
  const outSeq = makeTempDir('odin-p3-seq-');
  const outPar = makeTempDir('odin-p3-par-');
  const outFail = makeTempDir('odin-p3-fail-');
  try {
    buildFourSubsystemKernelRepo(repo);

    const seqJson = execFileSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'cartridge',
        'build-all',
        '--repo',
        repo,
        '--out-dir',
        outSeq,
        '--subsystems',
        'sched,mm,fs_ext4,drivers_nvme',
        '--follow-includes',
        '--jobs',
        '1',
      ],
      { encoding: 'utf8', cwd: rootDir },
    );
    const seqRes = JSON.parse(seqJson);
    assert.equal(seqRes.ok, true);
    assert.equal(seqRes.succeededCount, 4);
    assert.equal(seqRes.failedCount, 0);

    const parJson = execFileSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'cartridge',
        'build-all',
        '--repo',
        repo,
        '--out-dir',
        outPar,
        '--subsystems',
        'sched,mm,fs_ext4,drivers_nvme',
        '--follow-includes',
        '--jobs',
        '3',
      ],
      { encoding: 'utf8', cwd: rootDir },
    );
    const parRes = JSON.parse(parJson);
    assert.equal(parRes.ok, true);
    assert.equal(parRes.succeededCount, 4);
    assert.equal(parRes.failedCount, 0);

    // Byte-identical comparison across all 4 subsystem folders
    for (const sub of ['sched', 'mm', 'fs_ext4', 'drivers_nvme']) {
      for (const file of ['cartridge-catalog.json', 'manifest.json', 'public.bin', 'guild.bin', 'secret.bin']) {
        const a = fs.readFileSync(path.join(outSeq, sub, file));
        const b = fs.readFileSync(path.join(outPar, sub, file));
        assert.equal(Buffer.compare(a, b), 0, `${sub}/${file} must be byte-identical between --jobs 1 and --jobs 3`);
      }
    }

    // Failed subsystem must be reported clearly without blocking valid siblings
    let failExit = 0;
    let failStdout = '';
    try {
      failStdout = execFileSync(
        process.execPath,
        [
          '--max-old-space-size=96',
          '--max-semi-space-size=2',
          cliPath,
          'cartridge',
          'build-all',
          '--repo',
          repo,
          '--out-dir',
          outFail,
          '--subsystems',
          'sched,missing_subsys',
          '--jobs',
          '2',
        ],
        { encoding: 'utf8', cwd: rootDir },
      );
    } catch (err) {
      failExit = err.status ?? 1;
      failStdout = String(err.stdout ?? '');
    }
    assert.notEqual(failExit, 0, 'build-all with a missing subsystem must exit non-zero');
    const failRes = JSON.parse(failStdout);
    assert.equal(failRes.ok, false);
    assert.equal(failRes.succeededCount, 1);
    assert.equal(failRes.failedCount, 1);
    assert.equal(failRes.failedSubsystems[0].subsystemId, 'missing_subsys');
    assert.equal(fs.existsSync(path.join(outFail, 'sched', 'cartridge-catalog.json')), true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outSeq, { recursive: true, force: true });
    fs.rmSync(outPar, { recursive: true, force: true });
    fs.rmSync(outFail, { recursive: true, force: true });
  }
});

test('Phase3 #6: shared header cache produces byte-identical cartridges and invalidates on header content change', () => {
  const repo = makeTempDir('odin-p3-hdrcache-repo-');
  const outNoCache = makeTempDir('odin-p3-hdrcache-nocache-');
  const outCached = makeTempDir('odin-p3-hdrcache-cached-');
  const cacheDir = path.join(outCached, '.vor-header-cache');
  try {
    buildFourSubsystemKernelRepo(repo);

    // 1. Uncached build vs cached build must produce byte-identical outputs
    for (const sub of ['sched', 'mm']) {
      storePkg.compileSubsystemCartridge({
        repoRoot: repo,
        subsystemId: sub,
        outDir: outNoCache,
        includeRoots: [sub],
        followIncludes: true,
        headerCacheDir: '',
      });
      storePkg.compileSubsystemCartridge({
        repoRoot: repo,
        subsystemId: sub,
        outDir: outCached,
        includeRoots: [sub],
        followIncludes: true,
        headerCacheDir: cacheDir,
      });
      for (const file of ['cartridge-catalog.json', 'manifest.json', 'public.bin', 'guild.bin', 'secret.bin']) {
        const a = fs.readFileSync(path.join(outNoCache, sub, file));
        const b = fs.readFileSync(path.join(outCached, sub, file));
        assert.equal(Buffer.compare(a, b), 0, `${sub}/${file} must be byte-identical with shared header cache`);
      }
    }
    assert.ok(fs.readdirSync(cacheDir).some((f) => f.endsWith('.json')), 'Shared header cache must persist .json entries on disk');

    // 2. Modifying header content must invalidate the cache entry and reflect the new symbol
    writeFile(
      path.join(repo, 'include/linux/kernel_api.h'),
      `#ifndef _LINUX_KERNEL_API_H
#define _LINUX_KERNEL_API_H
extern int sched_pick_next(int cpu);
extern int mm_alloc_pages(int order);
extern int ext4_sync_node(int ino);
static inline int newly_added_header_api(int flag) { return flag; }
#endif
`,
    );
    const updatedReport = storePkg.compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'mm',
      outDir: outCached,
      includeRoots: ['mm'],
      followIncludes: true,
      headerCacheDir: cacheDir,
    });
    assert.equal(updatedReport.ok, true);
    const updatedCat = storePkg.loadSubsystemCartridgeCatalog(updatedReport.romDir);
    assert.ok(updatedCat.symbols.newly_added_header_api, 'Cache invalidation must pick up newly_added_header_api after header edit');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outNoCache, { recursive: true, force: true });
    fs.rmSync(outCached, { recursive: true, force: true });
  }
});
