// @target: /scripts/search-gjallarhorn-cartridge-lids.test.mjs | @lang: javascript | @theory: L0 Search Routing & Gjallarhorn LKI-054 Verification
// @intent: Verify Phase (e) (Section 7): odin_huginn search, odin_yggdrasil semantic_search, odin_cortex gar_recall, and Gladsheim blackboard_solve route through the L0 shelf index with "Lid-routed, Box-confirmed" labels without adding cartridge Box cards to GeriFrekiIndex; Heimdall shard enforcement across search and Gjallarhorn; LKI-054 reason split (NOT_IN_VAULT, IN_CARTRIDGE, NO_TEST_CIRCUIT); hot-cache independence; and 556-cartridge realistic memory & dual-locale byte parity under 96 MB.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  buildShelfL0Index,
  compileSealShardedRom,
  compileSubsystemCartridge,
  indexRepositoryWithVor,
  isDerivedCartridgeCard,
  isDerivedCartridgeLink,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;
const mcpPkgUrl = pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

async function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

function buildPhaseEFixture(liveRepoDir, cartRepoDir, dataDir) {
  // Live vault: async.c (untested look-alike async_schedule), tested.c + 3 isolated modules with KUnit tests (so tested.c <= 30% hub threshold)
  writeFile(
    path.join(liveRepoDir, 'kernel/async.c'),
    `int async_schedule(int cpu) { return cpu + 10; }\n`,
  );
  writeFile(
    path.join(liveRepoDir, 'kernel/tested.h'),
    `#ifndef _TESTED_H\n#define _TESTED_H\nint tested_helper(int x);\n#endif\n`,
  );
  writeFile(
    path.join(liveRepoDir, 'kernel/tested.c'),
    `#include "tested.h"\nint tested_helper(int x) { return x + 1; }\n`,
  );
  writeFile(
    path.join(liveRepoDir, 'kernel/tested_kunit_test.c'),
    `#include "tested.h"\nstatic void test_tested(struct kunit *t) { tested_helper(1); }\nstatic struct kunit_case c[] = { KUNIT_CASE(test_tested), {} };\n`,
  );
  for (let i = 1; i <= 3; i += 1) {
    writeFile(
      path.join(liveRepoDir, `iso${i}/iso${i}.h`),
      `#ifndef _ISO${i}_H\n#define _ISO${i}_H\nint iso${i}_fn(int x);\n#endif\n`,
    );
    writeFile(
      path.join(liveRepoDir, `iso${i}/iso${i}.c`),
      `#include "iso${i}.h"\nint iso${i}_fn(int x) { return x + ${i}; }\n`,
    );
    writeFile(
      path.join(liveRepoDir, `iso${i}/iso${i}_kunit_test.c`),
      `#include "iso${i}.h"\nstatic void test_iso${i}(struct kunit *t) { iso${i}_fn(${i}); }\nstatic struct kunit_case c[] = { KUNIT_CASE(test_iso${i}), {} };\n`,
    );
  }
  const ast = indexRepositoryWithVor({
    repoRoot: liveRepoDir,
    includeTests: true,
  });
  saveWorldVaultToDisk(
    path.join(dataDir, 'odin-personal-vault.json'),
    ast.engine.store.getWorld('default'),
  );

  // Cartridge shelf: kernel_sched (schedule, shared_hook, sealed sched_secret_policy) + mm (kmalloc, shared_hook)
  const cartDir = path.join(dataDir, 'cartridges');
  writeFile(
    path.join(cartRepoDir, 'kernel/sched/core.c'),
    `int schedule(int cpu) { return cpu + 1; }\nint shared_hook(int v) { return v + 2; }\nEXPORT_SYMBOL_GPL(schedule);\n`,
  );
  writeFile(
    path.join(cartRepoDir, 'kernel/sched/secret_key.c'),
    `int sched_secret_policy(void) { return 1337; }\n`,
  );
  writeFile(
    path.join(cartRepoDir, 'mm/slab.c'),
    `int kmalloc(int size) { return size; }\nint shared_hook(int v) { return v + 3; }\nEXPORT_SYMBOL_GPL(kmalloc);\n`,
  );
  compileSubsystemCartridge({
    repoRoot: cartRepoDir,
    subsystemId: 'kernel_sched',
    outDir: cartDir,
    includeRoots: ['kernel/sched'],
    followIncludes: false,
    sealedPaths: ['kernel/sched/secret_key.c'],
  });
  compileSubsystemCartridge({
    repoRoot: cartRepoDir,
    subsystemId: 'mm',
    outDir: cartDir,
    includeRoots: ['mm'],
    followIncludes: false,
  });
  buildShelfL0Index(cartDir);
}

test('SearchGjallarhorn #1: search, semantic_search, gar_recall, and Gladsheim route through L0 without polluting GeriFrekiIndex', async () => {
  const liveRepoDir = makeTempDir('odin-se-live-');
  const cartRepoDir = makeTempDir('odin-se-cart-');
  const dataDir = makeTempDir('odin-se-data-');
  try {
    buildPhaseEFixture(liveRepoDir, cartRepoDir, dataDir);
    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      maxHotCartridgeCards: 16,
      security: {
        maxRole: 'creator',
        defaultObserver: 'creator:syd',
        readOnly: false,
        profile: 'full',
        crucibleOptOut: true,
      },
    });
    try {
      const mcp = createOdinMcpServer(session);
      const semSizeBefore = session.getGeriFrekiIndex().size;

      // 1. odin_huginn search "schedule"
      const huginnRes = await callTool(mcp, 1, 'odin_huginn', {
        action: 'search',
        query: 'schedule',
        limit: 10,
      });
      const huginnData = huginnRes.result.structuredContent;
      assert.equal(huginnData.ok, true);
      assert.ok(huginnData.cartridgeHitsCount >= 1);
      assert.deepEqual(huginnData.cartridgeSubsystems, ['kernel_sched']);
      const matchesSym = (title, sym) => title === sym || title.startsWith(`${sym} (`);
      const schedLid = huginnData.lids.find((l) => matchesSym(l.title, 'schedule'));
      assert.ok(schedLid, 'expected kernel_sched schedule in odin_huginn search lids');
      assert.equal(schedLid.answerLabel, 'Lid-routed, Box-confirmed');
      assert.equal(schedLid.cartridgeSubsystemId, 'kernel_sched');
      assert.ok(
        huginnData.lids.some((l) => matchesSym(l.title, 'async_schedule')),
        'expected live look-alike async_schedule alongside cartridge hit',
      );
      const huginnText = huginnRes.result.content[0].text;
      assert.ok(huginnText.includes('Lid-routed, Box-confirmed'), 'expected compact packet to retain answerLabel');
      assert.ok(huginnText.includes('kernel_sched'), 'expected compact packet to retain cartridgeSubsystemId');

      // 2. odin_yggdrasil semantic_search "schedule"
      const semRes = await callTool(mcp, 2, 'odin_yggdrasil', {
        action: 'semantic_search',
        query: 'schedule',
        topK: 8,
      });
      const semData = semRes.result.structuredContent;
      assert.equal(semData.ok, true);
      const semSched = semData.hits.find((h) => matchesSym(h.lid.title, 'schedule'));
      assert.ok(semSched, 'expected schedule in semantic_search hits');
      assert.equal(semSched.answerLabel, 'Lid-routed, Box-confirmed');
      assert.equal(semSched.cartridgeSubsystemId, 'kernel_sched');
      assert.ok(semRes.result.content[0].text.includes('Lid-routed, Box-confirmed'));

      // 3. odin_cortex gar_recall ["schedule"]
      const garRes = await callTool(mcp, 3, 'odin_cortex', {
        action: 'gar_recall',
        queryTokens: ['schedule'],
        topK: 8,
      });
      const garData = garRes.result.structuredContent;
      assert.equal(garData.ok, true);
      const garSched = garData.recalledLids.find((r) => matchesSym(r.title, 'schedule'));
      assert.ok(garSched, 'expected schedule in gar_recall recalledLids');
      assert.equal(garSched.answerLabel, 'Lid-routed, Box-confirmed');
      assert.equal(garSched.cartridgeSubsystemId, 'kernel_sched');
      assert.ok(garRes.result.content[0].text.includes('Lid-routed, Box-confirmed'));

      // 4. odin_solver blackboard_solve "schedule" (Gladsheim)
      const bbRes = await callTool(mcp, 4, 'odin_solver', {
        action: 'blackboard_solve',
        queryTarget: 'schedule',
      });
      const bbData = bbRes.result.structuredContent;
      assert.equal(bbData.ok, true);
      const bbPoolOrRegs = JSON.stringify(bbData);
      assert.ok(bbPoolOrRegs.includes(schedLid.nuid), 'expected Gladsheim blackboard_solve to include schedule NUID');

      // 5. GeriFrekiIndex stays completely clean of cartridge Box cards (even after full reindex)
      assert.equal(session.getGeriFrekiIndex().size, semSizeBefore);
      session.reindexSemantics();
      assert.equal(session.getGeriFrekiIndex().size, semSizeBefore);

      // 6. Query-history independence: warm hot cache with kmalloc, re-run search "schedule"
      const warmRes = await callTool(mcp, 5, 'odin_huginn', {
        action: 'lookup',
        entity: 'kmalloc',
      });
      assert.equal(warmRes.result.structuredContent.ok, true);
      const huginnRes2 = await callTool(mcp, 6, 'odin_huginn', {
        action: 'search',
        query: 'schedule',
        limit: 10,
      });
      assert.deepEqual(
        huginnRes2.result.structuredContent.lids.map((l) => ({ nuid: l.nuid, title: l.title })),
        huginnData.lids.map((l) => ({ nuid: l.nuid, title: l.title })),
      );
    } finally {
      session.close();
    }
  } finally {
    fs.rmSync(liveRepoDir, { recursive: true, force: true });
    fs.rmSync(cartRepoDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('SearchGjallarhorn #2: Heimdall zero-leak across search, semantic_search, gar_recall, and breaker_plan', async () => {
  const liveRepoDir = makeTempDir('odin-se-heim-live-');
  const cartRepoDir = makeTempDir('odin-se-heim-cart-');
  const dataDir = makeTempDir('odin-se-heim-data-');
  try {
    buildPhaseEFixture(liveRepoDir, cartRepoDir, dataDir);
    const matchesSym = (title, sym) => title === sym || title.startsWith(`${sym} (`);

    // External observer sees zero sealed symbols/files across all tools (readOnly: false lets odin_yggdrasil run under maxRole: external)
    const extSession = createHeadlessOdinSession({
      dataRootDir: dataDir,
      maxHotCartridgeCards: 16,
      security: {
        maxRole: 'external',
        defaultObserver: 'external:guest',
        readOnly: false,
        profile: 'full',
        crucibleOptOut: true,
      },
    });
    try {
      const mcp = createOdinMcpServer(extSession);
      const s1 = await callTool(mcp, 1, 'odin_huginn', { action: 'search', query: 'sched_secret_policy' });
      assert.equal(s1.result.structuredContent.lids.some((l) => matchesSym(l.title, 'sched_secret_policy')), false);
      const s2 = await callTool(mcp, 2, 'odin_yggdrasil', { action: 'semantic_search', query: 'sched_secret_policy' });
      assert.equal(s2.result.structuredContent.hits.some((h) => matchesSym(h.lid.title, 'sched_secret_policy')), false);
      const s3 = await callTool(mcp, 3, 'odin_cortex', { action: 'gar_recall', queryTokens: ['sched_secret_policy'] });
      assert.equal(s3.result.structuredContent.recalledLids.some((r) => matchesSym(r.title, 'sched_secret_policy')), false);
      const bpExt = await callTool(mcp, 4, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['kernel/sched/secret_key.c'],
      });
      const bpExtData = bpExt.result.structuredContent;
      assert.equal(bpExtData.ok, true);
      assert.equal(bpExtData.escalatedToMaster, true);
      assert.ok(bpExtData.reasons.includes('NOT_IN_VAULT:kernel/sched/secret_key.c'));
      assert.equal(bpExtData.reasons.some((r) => r.startsWith('IN_CARTRIDGE:')), false);
    } finally {
      extSession.close();
    }

    // Creator observer DOES see the sealed cartridge file via Gjallarhorn
    const creatorSession = createHeadlessOdinSession({
      dataRootDir: dataDir,
      maxHotCartridgeCards: 16,
      security: {
        maxRole: 'creator',
        defaultObserver: 'creator:syd',
        readOnly: true,
        profile: 'full',
        crucibleOptOut: true,
      },
    });
    try {
      const mcp = createOdinMcpServer(creatorSession);
      const bpCreator = await callTool(mcp, 1, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['kernel/sched/secret_key.c'],
      });
      const bpCreatorData = bpCreator.result.structuredContent;
      assert.equal(bpCreatorData.ok, true);
      assert.ok(bpCreatorData.reasons.includes('IN_CARTRIDGE:kernel_sched:kernel/sched/secret_key.c'));
    } finally {
      creatorSession.close();
    }
  } finally {
    fs.rmSync(liveRepoDir, { recursive: true, force: true });
    fs.rmSync(cartRepoDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('SearchGjallarhorn #3: LKI-054 reason split, hot-cache invariance, ambiguity, and derived-only vault saves', async () => {
  const liveRepoDir = makeTempDir('odin-se-gj-live-');
  const cartRepoDir = makeTempDir('odin-se-gj-cart-');
  const dataDir = makeTempDir('odin-se-gj-data-');
  try {
    buildPhaseEFixture(liveRepoDir, cartRepoDir, dataDir);
    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      maxHotCartridgeCards: 16,
      security: {
        maxRole: 'creator',
        defaultObserver: 'creator:syd',
        readOnly: false,
        profile: 'full',
        crucibleOptOut: true,
      },
    });
    try {
      const mcp = createOdinMcpServer(session);

      // Cartridge file -> IN_CARTRIDGE (cold)
      const coldPlan = (await callTool(mcp, 1, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['kernel/sched/core.c'],
      })).result.structuredContent;
      assert.equal(coldPlan.ok, true);
      assert.equal(coldPlan.escalatedToMaster, true);
      assert.equal(coldPlan.mode, 'MAIN_BUS_ESCALATION');
      assert.deepEqual(coldPlan.reasons, ['IN_CARTRIDGE:kernel_sched:kernel/sched/core.c']);
      assert.equal(coldPlan.resolvedInputs[0].cartridgeSubsystemId, 'kernel_sched');
      assert.equal(coldPlan.resolvedInputs[0].answerLabel, 'Lid-routed, Box-confirmed');
      assert.equal(coldPlan.reasons.some((r) => r.startsWith('UNMAPPED_ORPHAN:')), false);

      // Warm hot cache with lookup, re-run breaker_plan -> byte-identical
      await callTool(mcp, 2, 'odin_huginn', { action: 'lookup', entity: 'kernel/sched/core.c' });
      const warmPlan = (await callTool(mcp, 3, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['kernel/sched/core.c'],
      })).result.structuredContent;
      assert.deepEqual(warmPlan.reasons, coldPlan.reasons);
      assert.deepEqual(warmPlan.coverage, coldPlan.coverage);
      assert.equal(warmPlan.receipt, coldPlan.receipt);

      // Live untested file -> NO_TEST_CIRCUIT
      const untestedPlan = (await callTool(mcp, 4, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['kernel/async.c'],
      })).result.structuredContent;
      assert.equal(untestedPlan.ok, true);
      assert.equal(untestedPlan.escalatedToMaster, true);
      assert.deepEqual(untestedPlan.reasons, ['NO_TEST_CIRCUIT:kernel/async.c']);
      assert.equal(untestedPlan.reasons.some((r) => r.startsWith('UNMAPPED_ORPHAN:')), false);

      // Missing file -> NOT_IN_VAULT
      const missingPlan = (await callTool(mcp, 5, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['no/such/file.c'],
      })).result.structuredContent;
      assert.equal(missingPlan.ok, true);
      assert.equal(missingPlan.escalatedToMaster, true);
      assert.equal(missingPlan.mode, 'MAIN_BUS_ESCALATION');
      assert.deepEqual(missingPlan.reasons, ['NOT_IN_VAULT:no/such/file.c']);
      assert.equal(missingPlan.reasons.some((r) => r.startsWith('UNMAPPED_ORPHAN:')), false);

      // Tested live file -> PARTIAL_CIRCUITS
      const testedPlan = (await callTool(mcp, 6, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['kernel/tested.c'],
      })).result.structuredContent;
      assert.equal(testedPlan.ok, true);
      assert.equal(testedPlan.mode, 'PARTIAL_CIRCUITS');
      assert.equal(testedPlan.escalatedToMaster, false);
      assert.deepEqual(testedPlan.reasons, []);

      // Ambiguous cartridge symbol across kernel_sched + mm -> ambiguous_ref
      const ambigPlan = (await callTool(mcp, 7, 'odin_solver', {
        action: 'breaker_plan',
        changedPaths: ['shared_hook'],
      })).result.structuredContent;
      assert.equal(ambigPlan.ok, false);
      assert.equal(ambigPlan.error, 'ambiguous_ref');
      assert.equal(ambigPlan.candidates.length, 2);

      // Save vault -> 0 derived cartridge cards/links persisted
      session.persistVault();
      const vaultJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'odin-personal-vault.json'), 'utf8'));
      assert.equal((vaultJson.cards ?? []).filter((c) => isDerivedCartridgeCard(c)).length, 0);
      assert.equal((vaultJson.links ?? []).filter((l) => isDerivedCartridgeLink(l)).length, 0);
    } finally {
      session.close();
    }
  } finally {
    fs.rmSync(liveRepoDir, { recursive: true, force: true });
    fs.rmSync(cartRepoDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('SearchGjallarhorn #4: 556 real Urðarbrunnr ROM cartridges stay bounded under 96 MB with C vs tr_TR.UTF-8 byte parity', () => {
  const dataDir = makeTempDir('odin-se-556-');
  const liveRepoDir = makeTempDir('odin-se-556-live-');
  const cartDir = path.join(dataDir, 'cartridges');
  try {
    // Live vault with 1 untested file + 1 tested module so TESTS_NOT_INDEXED isn't emitted
    writeFile(path.join(liveRepoDir, 'kernel/async.c'), `int async_tick(void) { return 1; }\n`);
    writeFile(path.join(liveRepoDir, 'kernel/ok.h'), `int ok_fn(void);\n`);
    writeFile(path.join(liveRepoDir, 'kernel/ok.c'), `#include "ok.h"\nint ok_fn(void) { return 0; }\n`);
    writeFile(
      path.join(liveRepoDir, 'kernel/ok_kunit_test.c'),
      `#include "ok.h"\nstatic void test_ok(struct kunit *t) { ok_fn(); }\nstatic struct kunit_case c[] = { KUNIT_CASE(test_ok), {} };\n`,
    );
    const liveAst = indexRepositoryWithVor({ repoRoot: liveRepoDir, includeTests: true });
    saveWorldVaultToDisk(
      path.join(dataDir, 'odin-personal-vault.json'),
      liveAst.engine.store.getWorld('default'),
    );

    const CARTRIDGE_COUNT = 556;
    for (let i = 0; i < CARTRIDGE_COUNT; i += 1) {
      const id = `sub_${String(i).padStart(3, '0')}`;
      const subDir = path.join(cartDir, id);
      const filePath = `drivers/${id}/core.c`;
      const fnName = i === 17 ? 'InitSchedTick' : `sub_${String(i).padStart(3, '0')}_fn`;
      const fileNuid = `ODIN-MOD-SUB_${i}_CORE`;
      const fnNuid = `ODIN-TEC-SUB_${i}_FN`;
      const cards = [
        {
          id: fileNuid,
          nuid: fileNuid,
          version: 1,
          title: filePath,
          sig: 'MOD',
          type: 'MOD',
          tags: ['vor-file'],
          content: `int ${fnName}(void) { return ${i}; }`,
          fields: { file_path: filePath, summary: `Module ${filePath}` },
          boundary: { state: 'open', clearance: 'public', summaryDigest: `Module ${filePath}` },
        },
        {
          id: fnNuid,
          nuid: fnNuid,
          version: 1,
          title: fnName,
          sig: 'TEC',
          type: 'TEC',
          parentPlaceNuid: fileNuid,
          tags: ['vor-symbol'],
          content: `int ${fnName}(void) { return ${i}; }`,
          fields: { file_path: filePath, symbol_name: fnName, summary: `Function ${fnName}` },
          boundary: { state: 'open', clearance: 'public', summaryDigest: `Function ${fnName}` },
        },
      ];
      const files = [{ filePath, nuid: fileNuid, shard: 'public' }];
      const symbols = {
        [fnName]: [{ nuid: fnNuid, filePath, shard: 'public' }],
      };
      if (i === 23) {
        const irqNuid = 'ODIN-TEC-SUB_23_IRQ';
        cards.push({
          id: irqNuid,
          nuid: irqNuid,
          version: 1,
          title: 'irq_init',
          sig: 'TEC',
          type: 'TEC',
          parentPlaceNuid: fileNuid,
          tags: ['vor-symbol'],
          content: 'int irq_init(void) { return 23; }',
          fields: { file_path: filePath, symbol_name: 'irq_init', summary: 'IRQ init helper' },
          boundary: { state: 'open', clearance: 'public', summaryDigest: 'IRQ init helper' },
        });
        symbols.irq_init = [{ nuid: irqNuid, filePath, shard: 'public' }];
      }
      compileSealShardedRom(subDir, cards, []);
      fs.writeFileSync(
        path.join(subDir, 'cartridge-catalog.json'),
        JSON.stringify({
          version: 1,
          subsystemId: id,
          scope: `cart:${id}`,
          fileCount: 1,
          symbolCount: Object.keys(symbols).length,
          cardCount: cards.length,
          linkCount: cards.length - 1,
          shardCounts: { public: cards.length, guild: 0, secret: 0 },
          exportedKsyms: Object.keys(symbols),
          consumedKsyms: [],
          kconfigSymbols: [],
          syscalls: [],
          uapiEndpoints: [],
          opsTables: [],
          indexStatus: 'INDEXED',
          files,
          symbols,
        }),
        'utf8',
      );
    }
    buildShelfL0Index(cartDir);

    const runProbe = (locale) => {
      const script = `
        import assert from 'node:assert/strict';
        import fs from 'node:fs';
        import path from 'node:path';
        import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(mcpPkgUrl)};
        import { isDerivedCartridgeCard, isDerivedCartridgeLink } from ${JSON.stringify(storePkgUrl)};

        const dataDir = ${JSON.stringify(dataDir)};
        const session = createHeadlessOdinSession({
          dataRootDir: dataDir,
          maxHotCartridgeCards: 16,
          security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
        });
        const mcp = createOdinMcpServer(session);
        const semBefore = session.getGeriFrekiIndex().size;
        let peakHeapMb = 0;

        const call = (id, name, args) => mcp.router.handleMessage({
          jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args },
        });

        for (let i = 0; i < 24; i += 1) {
          const sym = i === 17 ? 'InitSchedTick' : \`sub_\${String(i).padStart(3, '0')}_fn\`;
          const fp = \`drivers/sub_\${String(i).padStart(3, '0')}/core.c\`;
          const sRes = await call(i * 4 + 1, 'odin_huginn', { action: 'search', query: sym, limit: 6 });
          assert.equal(sRes.result.structuredContent.ok, true);
          assert.ok(sRes.result.structuredContent.lids.some((l) => l.title === sym && l.answerLabel === 'Lid-routed, Box-confirmed'));
          const semRes = await call(i * 4 + 2, 'odin_yggdrasil', { action: 'semantic_search', query: sym, topK: 6 });
          assert.ok(semRes.result.structuredContent.hits.some((h) => h.lid.title === sym && h.answerLabel === 'Lid-routed, Box-confirmed'));
          const garRes = await call(i * 4 + 3, 'odin_cortex', { action: 'gar_recall', queryTokens: [sym], topK: 6 });
          assert.ok(garRes.result.structuredContent.recalledLids.some((r) => r.title === sym && r.answerLabel === 'Lid-routed, Box-confirmed'));
          const bpRes = await call(i * 4 + 4, 'odin_solver', { action: 'breaker_plan', changedPaths: [fp] });
          assert.deepEqual(bpRes.result.structuredContent.reasons, [\`IN_CARTRIDGE:sub_\${String(i).padStart(3, '0')}:\${fp}\`]);

          const stats = session.getCartridgeHotCacheStats();
          assert.ok(stats.hotCardCount <= 16, \`hotCardCount \${stats.hotCardCount} > 16\`);
          assert.ok(stats.mountedReaders <= 2, \`mountedReaders \${stats.mountedReaders} > 2\`);
          peakHeapMb = Math.max(peakHeapMb, process.memoryUsage().heapUsed / (1024 * 1024));
        }

        const irqRes = await call(200, 'odin_huginn', { action: 'search', query: 'irq_init', limit: 6 });
        const initRes = await call(201, 'odin_huginn', { action: 'search', query: 'InitSchedTick', limit: 6 });
        const missingBp = await call(202, 'odin_solver', { action: 'breaker_plan', changedPaths: ['no/such/kernel.c'] });
        const asyncBp = await call(203, 'odin_solver', { action: 'breaker_plan', changedPaths: ['kernel/async.c'] });

        assert.deepEqual(missingBp.result.structuredContent.reasons, ['NOT_IN_VAULT:no/such/kernel.c']);
        assert.deepEqual(asyncBp.result.structuredContent.reasons, ['NO_TEST_CIRCUIT:kernel/async.c']);
        assert.equal(session.getGeriFrekiIndex().size, semBefore, 'GeriFrekiIndex must not absorb cartridge Box cards');
        assert.ok(peakHeapMb < 96, \`peak heap \${peakHeapMb.toFixed(1)} MB >= 96 MB\`);

        session.persistVault();
        const vaultJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'odin-personal-vault.json'), 'utf8'));
        assert.equal((vaultJson.cards ?? []).filter((c) => isDerivedCartridgeCard(c)).length, 0);
        assert.equal((vaultJson.links ?? []).filter((l) => isDerivedCartridgeLink(l)).length, 0);

        const finalStats = session.getCartridgeHotCacheStats();
        assert.ok(finalStats.hotCardCount <= 16);
        assert.ok(finalStats.mountedReaders <= 2);
        session.close();

        process.stdout.write(JSON.stringify({
          irqLids: irqRes.result.structuredContent.lids.map((l) => ({ nuid: l.nuid, title: l.title, label: l.answerLabel, sub: l.cartridgeSubsystemId })),
          initLids: initRes.result.structuredContent.lids.map((l) => ({ nuid: l.nuid, title: l.title, label: l.answerLabel, sub: l.cartridgeSubsystemId })),
          missingReasons: missingBp.result.structuredContent.reasons,
          asyncReasons: asyncBp.result.structuredContent.reasons,
        }));
      `;
      return execFileSync(
        process.execPath,
        ['--expose-gc', '--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
    };

    const outC = runProbe('C');
    const outTr = runProbe('tr_TR.UTF-8');
    assert.equal(outC, outTr, '556-cartridge search & Gjallarhorn outputs must be byte-identical across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(liveRepoDir, { recursive: true, force: true });
  }
});

test('SearchGjallarhorn #5: 12,688-card + 23,000-link live vault passes semantic_search, 4-call breaker_plan, and Phase (d) + back-to-back huginn search under 96 MB without --expose-gc', () => {
  const dataDir = makeTempDir('odin-se-12k-data-');
  const cartRepoDir = makeTempDir('odin-se-12k-cart-');
  const cartDir = path.join(dataDir, 'cartridges');
  try {
    // 1. Build a 12,688-card + ~23,000-link live vault mimicking linux-kernel-full scale
    const cards = [];
    const links = [];

    // Live untested file: kernel/async.c (with async_schedule look-alike)
    cards.push({
      id: 'ODIN-MOD-KERNEL_ASYNC',
      nuid: 'ODIN-MOD-KERNEL_ASYNC',
      version: 1,
      title: 'kernel/async.c',
      sig: 'MOD',
      type: 'MOD',
      tags: ['vor-file', 'ast-ear'],
      content: 'int async_schedule(int cpu) { return cpu + 10; }',
      fields: { file_path: 'kernel/async.c', summary: 'Async execution scheduling helpers' },
      boundary: { state: 'open', clearance: 'public', summaryDigest: 'Async execution scheduling helpers' },
    });
    cards.push({
      id: 'ODIN-TEC-ASYNC_SCHEDULE',
      nuid: 'ODIN-TEC-ASYNC_SCHEDULE',
      version: 1,
      title: 'async_schedule',
      sig: 'TEC',
      type: 'TEC',
      parentPlaceNuid: 'ODIN-MOD-KERNEL_ASYNC',
      tags: ['vor-symbol', 'ast-ear'],
      content: 'int async_schedule(int cpu) { return cpu + 10; }',
      fields: {
        file_path: 'kernel/async.c',
        symbol_name: 'async_schedule',
        summary: 'Schedule an asynchronous kernel callback on a target CPU.',
      },
      boundary: { state: 'open', clearance: 'public', summaryDigest: 'Schedule an asynchronous kernel callback.' },
    });
    links.push({
      id: 'lnk:async_def',
      sourceNuid: 'ODIN-MOD-KERNEL_ASYNC',
      targetNuid: 'ODIN-TEC-ASYNC_SCHEDULE',
      relationshipType: 'defines',
      direction: 'forward',
      axis: 'compositional',
      weightMilli: 1000,
      isBidirectional: false,
    });

    // Tested KUnit modules so TESTS_NOT_INDEXED is not raised
    for (let t = 0; t < 4; t += 1) {
      const mId = `ODIN-MOD-KUNIT_M_${t}`;
      const tId = `ODIN-MOD-KUNIT_T_${t}`;
      const fp = `kernel/iso_${t}.c`;
      const tfp = `kernel/iso_${t}_kunit_test.c`;
      cards.push({
        id: mId,
        nuid: mId,
        version: 1,
        title: fp,
        sig: 'MOD',
        type: 'MOD',
        tags: ['vor-file', 'ast-ear'],
        content: `int iso_${t}_fn(void) { return ${t}; }`,
        fields: { file_path: fp, summary: `Isolated module ${t}` },
        boundary: { state: 'open', clearance: 'public', summaryDigest: `Isolated module ${t}` },
      });
      cards.push({
        id: tId,
        nuid: tId,
        version: 1,
        title: tfp,
        sig: 'MOD',
        type: 'MOD',
        tags: ['vor-file', 'ast-ear', 'test-file'],
        content: `static void test_iso_${t}(struct kunit *k) { iso_${t}_fn(); }`,
        fields: { file_path: tfp, summary: `KUnit test ${t}` },
        boundary: { state: 'open', clearance: 'public', summaryDigest: `KUnit test ${t}` },
      });
      links.push({
        id: `lnk:kunit_${t}`,
        sourceNuid: tId,
        targetNuid: mId,
        relationshipType: 'imports',
        direction: 'forward',
        axis: 'causal',
        weightMilli: 1000,
        isBidirectional: false,
      });
    }

    // Pad to exactly 12,688 live cards and ~23,000 links
    const TARGET_CARDS = 12_688;
    let modSeq = 0;
    while (cards.length < TARGET_CARDS) {
      const modNuid = `ODIN-MOD-LK_${modSeq}`;
      const modPath = `drivers/grp${modSeq % 64}/mod_${modSeq}.c`;
      cards.push({
        id: modNuid,
        nuid: modNuid,
        version: 1,
        title: modPath,
        sig: 'MOD',
        type: 'MOD',
        tags: ['vor-file', 'ast-ear'],
        content: `/* module ${modSeq} */ int lk_mod_${modSeq}_init(void) { return ${modSeq}; }`,
        fields: { file_path: modPath, summary: `Kernel driver module ${modSeq} handling device queue state.` },
        boundary: { state: 'open', clearance: 'public', summaryDigest: `Kernel driver module ${modSeq}.` },
      });
      for (let s = 0; s < 3 && cards.length < TARGET_CARDS; s += 1) {
        const symNuid = `ODIN-TEC-LK_${modSeq}_${s}`;
        const symName = `lk_mod_${modSeq}_op_${s}`;
        cards.push({
          id: symNuid,
          nuid: symNuid,
          version: 1,
          title: symName,
          sig: 'TEC',
          type: 'TEC',
          parentPlaceNuid: modNuid,
          tags: ['vor-symbol', 'ast-ear'],
          content: `int ${symName}(int arg) { return arg + ${s}; }`,
          fields: {
            file_path: modPath,
            symbol_name: symName,
            summary: `Helper ${symName} updates queue buffer metrics and flags.`,
          },
          boundary: { state: 'open', clearance: 'public', summaryDigest: `Helper ${symName}.` },
        });
        links.push({
          id: `lnk:d_${modSeq}_${s}`,
          sourceNuid: modNuid,
          targetNuid: symNuid,
          relationshipType: 'defines',
          direction: 'forward',
          axis: 'compositional',
          weightMilli: 1000,
          isBidirectional: false,
        });
        if (s > 0) {
          links.push({
            id: `lnk:c_${modSeq}_${s}`,
            sourceNuid: symNuid,
            targetNuid: `ODIN-TEC-LK_${modSeq}_${s - 1}`,
            relationshipType: 'calls',
            direction: 'forward',
            axis: 'causal',
            weightMilli: 800,
            isBidirectional: false,
          });
        } else if (modSeq > 0) {
          links.push({
            id: `lnk:i_${modSeq}`,
            sourceNuid: modNuid,
            targetNuid: `ODIN-MOD-LK_${modSeq - 1}`,
            relationshipType: 'imports',
            direction: 'forward',
            axis: 'causal',
            weightMilli: 700,
            isBidirectional: false,
          });
        }
      }
      modSeq += 1;
    }

    // Stream-write vault JSON directly to stay lean
    const vaultPath = path.join(dataDir, 'odin-personal-vault.json');
    const fd = fs.openSync(vaultPath, 'w');
    fs.writeSync(fd, '{"version":1,"tick":1,"cards":[');
    for (let i = 0; i < cards.length; i += 1) {
      if (i > 0) fs.writeSync(fd, ',');
      fs.writeSync(fd, JSON.stringify(cards[i]));
    }
    fs.writeSync(fd, '],"links":[');
    for (let i = 0; i < links.length; i += 1) {
      if (i > 0) fs.writeSync(fd, ',');
      fs.writeSync(fd, JSON.stringify(links[i]));
    }
    fs.writeSync(fd, ']}');
    fs.closeSync(fd);
    cards.length = 0;
    links.length = 0;

    // 2. Build multi-cartridge shelf (kernel_sched + mm + tools_testing + 20 extra cartridges)
    writeFile(
      path.join(cartRepoDir, 'kernel/sched/core.c'),
      `int schedule(int cpu) { return cpu + 1; }\nint sched_helper(int v) { return v + 2; }\nEXPORT_SYMBOL_GPL(schedule);\n`,
    );
    writeFile(
      path.join(cartRepoDir, 'kernel/sched/secret_key.c'),
      `int sched_secret_policy(void) { return 1337; }\n`,
    );
    writeFile(
      path.join(cartRepoDir, 'mm/slab.c'),
      `int kmalloc(int size) { return size; }\nint mm_free(int p) { return p; }\nEXPORT_SYMBOL_GPL(kmalloc);\n`,
    );
    writeFile(
      path.join(cartRepoDir, 'tools/testing/mock_sched.c'),
      `int schedule(int cpu) { return cpu; }\n`,
    );
    compileSubsystemCartridge({
      repoRoot: cartRepoDir,
      subsystemId: 'kernel_sched',
      outDir: cartDir,
      includeRoots: ['kernel/sched'],
      followIncludes: false,
      sealedPaths: ['kernel/sched/secret_key.c'],
    });
    compileSubsystemCartridge({
      repoRoot: cartRepoDir,
      subsystemId: 'mm',
      outDir: cartDir,
      includeRoots: ['mm'],
      followIncludes: false,
    });
    compileSubsystemCartridge({
      repoRoot: cartRepoDir,
      subsystemId: 'tools_testing',
      outDir: cartDir,
      includeRoots: ['tools/testing'],
      followIncludes: false,
    });
    for (let i = 0; i < 20; i += 1) {
      const id = `extra_${String(i).padStart(2, '0')}`;
      const rel = `drivers/${id}`;
      writeFile(path.join(cartRepoDir, rel, 'main.c'), `int ${id}_entry(int x) { return x + ${i}; }\n`);
      compileSubsystemCartridge({
        repoRoot: cartRepoDir,
        subsystemId: id,
        outDir: cartDir,
        includeRoots: [rel],
        followIncludes: false,
      });
    }
    buildShelfL0Index(cartDir);

    // Helper: run an isolated child process WITHOUT --expose-gc under 96 MB cap
    const runScenario = (mode, locale, role) => {
      const script = `
        import assert from 'node:assert/strict';
        import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(mcpPkgUrl)};

        const dataDir = ${JSON.stringify(dataDir)};
        const mode = ${JSON.stringify(mode)};
        const role = ${JSON.stringify(role)};
        const observer = role === 'creator' ? 'creator:syd' : 'external:guest';
        const session = createHeadlessOdinSession({
          dataRootDir: dataDir,
          maxHotCartridgeCards: 16,
          security: { maxRole: role, defaultObserver: observer, readOnly: false, profile: 'full', crucibleOptOut: true },
        });
        const mcp = createOdinMcpServer(session);
        const call = (id, name, args) => mcp.router.handleMessage({
          jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args },
        });
        const matchesSym = (title, sym) => title === sym || title.startsWith(\`\${sym} (\`);

        let out;
        if (mode === 'semantic_search') {
          const semBefore = session.getGeriFrekiIndex().size;
          const res = await call(1, 'odin_yggdrasil', { action: 'semantic_search', query: 'schedule', topK: 8 });
          const data = res.result.structuredContent;
          assert.equal(data.ok, true);
          const sched = data.hits.find((h) => h.cartridgeSubsystemId === 'kernel_sched' && matchesSym(h.lid.title, 'schedule'));
          assert.ok(sched, 'expected kernel_sched schedule hit');
          assert.equal(sched.answerLabel, 'Lid-routed, Box-confirmed');
          assert.equal(session.getCartridgeHotCacheStats().mountedReaders, 0, 'mountedReaders must be 0 after semantic_search');
          assert.equal(session.getGeriFrekiIndex().size, semBefore, 'GeriFrekiIndex must stay clean');
          out = { hits: data.hits.map((h) => ({ nuid: h.lid.nuid, title: h.lid.title, score: h.scoreMilli, label: h.answerLabel, sub: h.cartridgeSubsystemId })) };
        } else if (mode === 'breaker_plan_4') {
          const r1 = (await call(1, 'odin_solver', { action: 'breaker_plan', changedPaths: ['kernel/sched/core.c'] })).result.structuredContent;
          const r2 = (await call(2, 'odin_solver', { action: 'breaker_plan', changedPaths: ['kernel/async.c'] })).result.structuredContent;
          const r3 = (await call(3, 'odin_solver', { action: 'breaker_plan', changedPaths: ['kernel/does/not/exist_pr36.c'] })).result.structuredContent;
          const r4 = (await call(4, 'odin_solver', { action: 'breaker_plan', changedPaths: ['schedule'] })).result.structuredContent;
          assert.deepEqual(r1.reasons, ['IN_CARTRIDGE:kernel_sched:kernel/sched/core.c']);
          assert.deepEqual(r2.reasons, ['NO_TEST_CIRCUIT:kernel/async.c']);
          assert.deepEqual(r3.reasons, ['NOT_IN_VAULT:kernel/does/not/exist_pr36.c']);
          assert.equal(r4.ok, false);
          assert.equal(r4.error, 'ambiguous_ref');
          assert.equal(session.getCartridgeHotCacheStats().mountedReaders, 0, 'mountedReaders must be 0 after breaker_plan');
          out = { r1: r1.reasons, r2: r2.reasons, r3: r3.reasons, r4Err: r4.error, r4Cands: r4.candidates };
        } else if (mode === 'phased_plus_huginn_search_2') {
          const lk = (await call(1, 'odin_huginn', { action: 'lookup', entity: 'kmalloc' })).result.structuredContent;
          assert.equal(lk.ok, true);
          const op = (await call(2, 'odin_huginn', { action: 'open', entity: 'kmalloc' })).result.structuredContent;
          assert.equal(op.ok, true);
          const pa = (await call(3, 'odin_huginn', { action: 'parents', entity: lk.lid.nuid })).result.structuredContent;
          assert.equal(pa.ok, true);
          const s1 = (await call(4, 'odin_huginn', { action: 'search', query: 'schedule', limit: 10 })).result.structuredContent;
          const s2 = (await call(5, 'odin_huginn', { action: 'search', query: 'nonexistent_symbol_pr36_xyz', limit: 10 })).result.structuredContent;
          assert.equal(s1.ok, true);
          assert.equal(s2.ok, true);
          assert.ok(s1.lids.some((l) => l.cartridgeSubsystemId === 'kernel_sched' && matchesSym(l.title, 'schedule')));
          assert.equal(s2.lids.length, 0);
          assert.equal(session.getCartridgeHotCacheStats().mountedReaders, 0, 'mountedReaders must be 0 after search');
          out = { s1: s1.lids.map((l) => ({ nuid: l.nuid, title: l.title, label: l.answerLabel, sub: l.cartridgeSubsystemId })), s2Count: s2.lids.length };
        } else if (mode === 'external_heimdall') {
          const sem = (await call(1, 'odin_yggdrasil', { action: 'semantic_search', query: 'sched_secret_policy', topK: 8 })).result.structuredContent;
          const bp = (await call(2, 'odin_solver', { action: 'breaker_plan', changedPaths: ['kernel/sched/secret_key.c'] })).result.structuredContent;
          const s1 = (await call(3, 'odin_huginn', { action: 'search', query: 'schedule', limit: 10 })).result.structuredContent;
          const s2 = (await call(4, 'odin_huginn', { action: 'search', query: 'sched_secret_policy', limit: 10 })).result.structuredContent;
          assert.equal(sem.ok, true);
          assert.equal(sem.hits.some((h) => matchesSym(h.lid.title, 'sched_secret_policy')), false);
          assert.equal(bp.ok, true);
          assert.deepEqual(bp.reasons, ['NOT_IN_VAULT:kernel/sched/secret_key.c']);
          assert.equal(s1.ok, true);
          assert.equal(s2.ok, true);
          assert.equal(s2.lids.some((l) => matchesSym(l.title, 'sched_secret_policy')), false);
          assert.equal(session.getCartridgeHotCacheStats().mountedReaders, 0);
          out = { semCount: sem.hits.length, bpReasons: bp.reasons, s1Count: s1.lids.length, s2Count: s2.lids.length };
        }
        session.close();
        process.stdout.write(JSON.stringify(out));
      `;
      return execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
    };

    for (const [mode, role] of [
      ['semantic_search', 'creator'],
      ['breaker_plan_4', 'creator'],
      ['phased_plus_huginn_search_2', 'creator'],
      ['external_heimdall', 'external'],
    ]) {
      const outC = runScenario(mode, 'C', role);
      const outTr = runScenario(mode, 'tr_TR.UTF-8', role);
      assert.equal(outC, outTr, `12,688-card ${mode} (${role}) must be byte-identical across C and tr_TR.UTF-8`);
    }
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(cartRepoDir, { recursive: true, force: true });
  }
});
