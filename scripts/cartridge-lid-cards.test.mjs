// @target: /scripts/cartridge-lid-cards.test.mjs | @lang: javascript | @theory: Cartridge Container Lids (L0/L1) in Live Vault
// @intent: Verify Phase (c) (Section 5): streaming header-only catalog reading (zero symbol maps in RAM), L0 kernel root & L1 cartridge Lid cards in world.cards, odin_huginn lid children/ports/honesty, Heimdall secret shard non-leakage, derived-only vault persistence (never saved to vault.json), and 96 MB / dual-locale parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  buildShelfL0Index,
  compileSubsystemCartridge,
  isDerivedCartridgeCard,
  loadSubsystemCartridgeLidHeader,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
  readOdinMcpResource,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildMiniKernelShelf(repoDir, cartDir) {
  writeFile(
    path.join(repoDir, 'include/linux/kernel_api.h'),
    `#ifndef _LINUX_KERNEL_API_H\n#define _LINUX_KERNEL_API_H\nextern int schedule(int cpu);\nextern int mm_alloc_pages(int order);\n#endif\n`,
  );
  writeFile(
    path.join(repoDir, 'kernel/sched/core.c'),
    `#include <linux/kernel_api.h>\nint schedule(int cpu)\n{\n#ifdef CONFIG_SCHED_SMT\n  return cpu + 1;\n#endif\n  return cpu;\n}\nEXPORT_SYMBOL_GPL(schedule);\n`,
  );
  writeFile(
    path.join(repoDir, 'kernel/sched/secret_key.c'),
    `int sched_secret_policy(void)\n{\n  return 1337;\n}\n`,
  );
  writeFile(path.join(repoDir, 'kernel/sched/Kconfig'), 'config SCHED_SMT\n\tbool "SMT"\n');

  writeFile(
    path.join(repoDir, 'mm/page_alloc.c'),
    `#include <linux/kernel_api.h>\nint mm_alloc_pages(int order)\n{\n  return order;\n}\nEXPORT_SYMBOL_GPL(mm_alloc_pages);\n`,
  );
  writeFile(
    path.join(repoDir, 'fs/ext4/sync.c'),
    `#include <linux/kernel_api.h>\nint ext4_sync_node(int ino)\n{\n  return mm_alloc_pages(0) + ino;\n}\nEXPORT_SYMBOL_GPL(ext4_sync_node);\n`,
  );

  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'kernel_sched',
    outDir: cartDir,
    includeRoots: ['kernel/sched'],
    followIncludes: true,
    sealedPaths: ['kernel/sched/secret_key.c'],
  });
  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'mm',
    outDir: cartDir,
    includeRoots: ['mm'],
    followIncludes: true,
  });
  compileSubsystemCartridge({
    repoRoot: repoDir,
    subsystemId: 'fs_ext4',
    outDir: cartDir,
    includeRoots: ['fs/ext4'],
    followIncludes: true,
  });
  buildShelfL0Index(cartDir);
}

async function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('CartridgeLids #1: streaming header loader skips symbol maps and preserves ports, folders, and honesty', () => {
  const repoDir = makeTempDir('odin-lid-hdr-repo-');
  const cartDir = makeTempDir('odin-lid-hdr-cart-');
  try {
    buildMiniKernelShelf(repoDir, cartDir);
    const schedDir = path.join(cartDir, 'kernel_sched');
    const hdr = loadSubsystemCartridgeLidHeader(schedDir);
    assert.ok(hdr);
    assert.equal(hdr.subsystemId, 'kernel_sched');
    assert.equal('symbols' in hdr, false, 'Lid header must NOT hold symbol maps in RAM');
    assert.equal('files' in hdr, false, 'Lid header must NOT hold full file arrays in RAM');
    assert.ok(hdr.folders.includes('kernel/sched'), `expected kernel/sched in folders, got ${JSON.stringify(hdr.folders)}`);
    assert.ok(hdr.exportedKsyms.includes('schedule'));
    assert.ok(hdr.kconfigSymbols.includes('CONFIG_SCHED_SMT'));
    assert.ok(hdr.romBuildIdentity && hdr.romBuildIdentity.length >= 8);
    assert.equal(hdr.indexStatus, 'INDEXED');
    // Must not expose secret shard count on public header
    assert.equal(hdr.shardCounts?.secret, undefined);
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('CartridgeLids #2: live MCP session exposes L0 kernel root + L1 cartridge Lids, ports, honesty, and never saves them to vault.json', async () => {
  const repoDir = makeTempDir('odin-lid-mcp-repo-');
  const dataDir = makeTempDir('odin-lid-mcp-data-');
  const wsDir = dataDir;
  const cartDir = path.join(wsDir, 'cartridges');
  try {
    buildMiniKernelShelf(repoDir, cartDir);

    // Add one real canon card so vault.json exists and has non-derived canon
    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: false, profile: 'full', crucibleOptOut: true },
    });
    try {
      const mcp = createOdinMcpServer(session);

      // 1. odin_huginn lid on kernel root lists the 3 cartridge Lids as children
      const rootLidRes = await callTool(mcp, 1, 'odin_huginn', {
        action: 'lid',
        entity: 'ODIN-BOX-CART_ROOT',
      });
      const rootData = rootLidRes?.result?.structuredContent;
      assert.equal(rootData?.ok, true, `expected kernel root lid ok, got ${JSON.stringify(rootLidRes)}`);
      const rootChildren = rootData?.lid?.pillars?.topology?.childrenByAxis?.spatial ?? [];
      assert.deepEqual(
        [...rootChildren].sort(),
        ['ODIN-BOX-CART_fs_ext4', 'ODIN-BOX-CART_kernel_sched', 'ODIN-BOX-CART_mm'],
      );

      // 2. odin_huginn lid on kernel_sched shows ports, honesty header, and no secret shard counts
      const schedLidRes = await callTool(mcp, 2, 'odin_huginn', {
        action: 'lid',
        entity: 'ODIN-BOX-CART_kernel_sched',
      });
      const schedData = schedLidRes?.result?.structuredContent;
      assert.equal(schedData?.ok, true);
      const schedBoundary = schedData?.lid?.pillars?.boundary;
      assert.equal(schedBoundary?.indexStatus, 'INDEXED');
      assert.ok(schedBoundary?.coverage);
      assert.ok(schedData?.lid?.ports?.exportedKsyms?.includes('schedule'));
      assert.ok(schedData?.lid?.ports?.kconfigSymbols?.includes('CONFIG_SCHED_SMT'));
      assert.equal(JSON.stringify(schedData?.lid ?? {}).includes('secret_key'), false, 'must not leak sealed file names');

      // 3. Resource odin://card/ODIN-BOX-CART_kernel_sched/lid and odin://vault/summary
      const resLid = readOdinMcpResource(session, 'odin://card/ODIN-BOX-CART_kernel_sched/lid');
      assert.ok(resLid);
      const resSummary = readOdinMcpResource(session, 'odin://vault/summary');
      assert.ok(resSummary);
      const summaryJson = JSON.parse(resSummary.text);
      assert.equal(summaryJson.cartridgeLidsCount, 3);
      assert.equal(summaryJson.cartridgeRootNuid, 'ODIN-BOX-CART_ROOT');

      // 4. Create a canon card and persistVault: vault.json must NOT contain derived Lid cards
      await callTool(mcp, 3, 'odin_mimir', {
        action: 'upsert_card',
        title: 'Canon Note',
        sig: 'CPT',
        summary: 'Real persisted canon card.',
      });
      session.persistVault();

      const vaultPath = path.join(wsDir, 'odin-personal-vault.json');
      assert.equal(fs.existsSync(vaultPath), true);
      const savedVault = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
      const savedDerived = (savedVault.cards ?? []).filter((c) => isDerivedCartridgeCard(c));
      assert.equal(savedDerived.length, 0, 'vault.json must NEVER persist derived cartridge Lid cards');
      assert.ok((savedVault.cards ?? []).some((c) => c.title === 'Canon Note'));

      const heapMb = process.memoryUsage().heapUsed / (1024 * 1024);
      assert.ok(heapMb < 96, `expected heap < 96 MB, got ${heapMb.toFixed(1)} MB`);
    } finally {
      session.close();
    }

    // 5. Reopen session: derived L0/L1 Lid cards are rebuilt cleanly from cartridges/
    const reopened = createHeadlessOdinSession({
      dataRootDir: dataDir,
      security: { maxRole: 'external', defaultObserver: 'outsider:ext', readOnly: true, profile: 'full', crucibleOptOut: true },
    });
    try {
      const mcp2 = createOdinMcpServer(reopened);
      const extLidRes = await callTool(mcp2, 4, 'odin_huginn', {
        action: 'lid',
        entity: 'ODIN-BOX-CART_kernel_sched',
      });
      assert.equal(extLidRes?.result?.structuredContent?.ok, true);
      assert.equal(
        extLidRes?.result?.structuredContent?.lid?.pillars?.boundary?.indexStatus,
        'INDEXED',
      );
    } finally {
      reopened.close();
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('CartridgeLids #3: dual-locale byte parity on streaming Lid header loading', () => {
  const repoDir = makeTempDir('odin-lid-loc-repo-');
  const cartDir = makeTempDir('odin-lid-loc-cart-');
  try {
    buildMiniKernelShelf(repoDir, cartDir);
    const schedDir = path.join(cartDir, 'kernel_sched');
    const runLocale = (locale) => {
      const script = `
        import { loadSubsystemCartridgeLidHeader } from ${JSON.stringify(storePkgUrl)};
        process.stdout.write(JSON.stringify(loadSubsystemCartridgeLidHeader(${JSON.stringify(schedDir)})));
      `;
      return execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        encoding: 'utf8',
        env: { ...process.env, LC_ALL: locale, LANG: locale },
      });
    };
    assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});
