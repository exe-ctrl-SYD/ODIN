// @target: /scripts/wave-e-export-lenses.test.mjs | @lang: javascript | @theory: Zero-Dependency Portable Export Lenses & Envelope Secrecy
// @intent: Verify Wave E1/E2 Mermaid (.mmd) and OPML 2.0 (.opml) exporters, Heimdall downward seal omission, XML/Mermaid escaping, bounds/cycle guards, CLI integration & fail-closed error handling, and dual-locale byte parity under 96 MB heap.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createEngine, defaultPermsForBoundaryState } from '../packages/core/dist/index.js';
import {
  CARTRIDGE_STACK_MANIFEST_FILENAME,
  compileSubsystemCartridge,
  loadCartridgeStackManifest,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  exportYggdrasilMermaid,
  exportYggdrasilOpml,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function openBnd(clearance = 'public') {
  return { state: 'open', ...defaultPermsForBoundaryState('open'), clearance };
}

function sealedBnd(clearance = 'author-only') {
  return { state: 'sealed', ...defaultPermsForBoundaryState('sealed'), clearance };
}

function runCli(args, envOverride = {}) {
  return spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, ...args],
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: { ...process.env, ...envOverride },
    },
  );
}

function buildSixLevelTree() {
  return {
    id: 'vault:demo',
    kind: 'vault',
    label: 'Demo Vault',
    parentContainerId: null,
    childIds: ['shelf:main'],
    boundary: openBnd(),
    seams: [
      {
        fromContainerId: 'box:payments',
        toContainerId: 'box:ledger',
        lcaContainerId: 'sub-cartridge:core',
        clearance: 'public',
        relation: 'posts_entry',
      },
      {
        fromContainerId: 'box:payments',
        toContainerId: 'box:ledger',
        lcaContainerId: 'sub-cartridge:core',
        clearance: 'author-only',
        relation: 'secret_audit_tap',
      },
      {
        fromContainerId: 'box:payments',
        toContainerId: 'card:secret_leaf',
        lcaContainerId: 'sub-cartridge:core',
        clearance: 'public',
        relation: 'should_not_leak',
      },
    ],
    children: [
      {
        id: 'shelf:main',
        kind: 'shelf',
        label: 'Main Shelf',
        parentContainerId: 'vault:demo',
        childIds: ['cartridge:billing'],
        boundary: openBnd(),
        children: [
          {
            id: 'cartridge:billing',
            kind: 'cartridge',
            label: 'Billing',
            parentContainerId: 'shelf:main',
            childIds: ['sub-cartridge:core'],
            boundary: openBnd(),
            children: [
              {
                id: 'sub-cartridge:core',
                kind: 'sub-cartridge',
                label: 'Core',
                parentContainerId: 'cartridge:billing',
                childIds: ['box:sealed_vault', 'box:payments', 'box:ledger'],
                boundary: openBnd(),
                children: [
                  {
                    id: 'box:sealed_vault',
                    kind: 'box',
                    label: 'TOP_SECRET_BOX',
                    parentContainerId: 'sub-cartridge:core',
                    childIds: ['card:secret_leaf'],
                    boundary: sealedBnd('author-only'),
                    children: [
                      {
                        id: 'card:secret_leaf',
                        kind: 'card',
                        label: 'SECRET_TOKEN_XYZ',
                        parentContainerId: 'box:sealed_vault',
                        childIds: [],
                        boundary: openBnd(),
                        children: [],
                      },
                    ],
                  },
                  {
                    id: 'box:payments',
                    kind: 'box',
                    label: 'end [Pay] "A&B"',
                    parentContainerId: 'sub-cartridge:core',
                    childIds: ['card:pay_z', 'card:pay_a'],
                    boundary: openBnd(),
                    children: [
                      {
                        id: 'card:pay_z',
                        kind: 'card',
                        label: 'Zebra Card',
                        parentContainerId: 'box:payments',
                        childIds: [],
                        boundary: openBnd(),
                        children: [],
                      },
                      {
                        id: 'card:pay_a',
                        kind: 'card',
                        label: 'Alpha Card',
                        parentContainerId: 'box:payments',
                        childIds: [],
                        boundary: openBnd(),
                        children: [],
                      },
                    ],
                  },
                  {
                    id: 'box:ledger',
                    kind: 'box',
                    label: 'Ledger',
                    parentContainerId: 'sub-cartridge:core',
                    childIds: [],
                    boundary: openBnd(),
                    children: [],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

test('Wave E1: exportYggdrasilMermaid covers 6-level hierarchy, seam clearance, downward seal omission, escaping, bounds, and cycle guard', () => {
  const tree = buildSixLevelTree();
  const mmdPublicRes = exportYggdrasilMermaid(tree, { role: 'external' });
  const mmdPublic = mmdPublicRes.content;
  assert.equal(mmdPublicRes.stats.omittedNodes, 0);
  assert.equal(mmdPublicRes.stats.truncatedByNodes, false);
  assert.equal(mmdPublicRes.stats.truncatedByDepth, false);
  assert.ok(mmdPublic.startsWith('flowchart TD\n'));
  assert.ok(mmdPublic.includes('&#91;vault&#93; Demo Vault'));
  assert.ok(mmdPublic.includes('&#91;shelf&#93; Main Shelf'));
  assert.ok(mmdPublic.includes('&#91;cartridge&#93; Billing'));
  assert.ok(mmdPublic.includes('&#91;sub-cartridge&#93; Core'));
  assert.ok(mmdPublic.includes('&#91;box&#93; Ledger'));
  assert.ok(mmdPublic.includes('Alpha Card'));
  assert.ok(mmdPublic.includes('Zebra Card'));
  // Deterministic ordering: Alpha Card (card:pay_a) before Zebra Card (card:pay_z)
  assert.ok(mmdPublic.indexOf('Alpha Card') < mmdPublic.indexOf('Zebra Card'));
  // Authorized public seam emitted; author-only seam & seam to sealed leaf omitted
  assert.ok(mmdPublic.includes('posts_entry'));
  assert.equal(mmdPublic.includes('secret_audit_tap'), false);
  assert.equal(mmdPublic.includes('should_not_leak'), false);
  // Heimdall zero-leak: sealed box AND its open child completely absent
  assert.equal(mmdPublic.includes('TOP_SECRET_BOX'), false);
  assert.equal(mmdPublic.includes('SECRET_TOKEN_XYZ'), false);
  // Escaping: quotes, brackets, ampersand sanitized; safe subgraph/node IDs avoid raw "end"
  assert.ok(mmdPublic.includes('&quot;A&amp;B&quot;'));
  assert.ok(mmdPublic.includes('&#91;Pay&#93;'));
  assert.equal(/^\s+subgraph end\[/m.test(mmdPublic), false);

  // Creator sees sealed subtree and author-only seam
  const mmdCreator = exportYggdrasilMermaid(tree, { role: 'creator' }).content;
  assert.ok(mmdCreator.includes('TOP_SECRET_BOX'));
  assert.ok(mmdCreator.includes('SECRET_TOKEN_XYZ'));
  assert.ok(mmdCreator.includes('secret_audit_tap'));

  // Hidden root emits empty flowchart
  const hiddenRoot = { ...tree, boundary: sealedBnd('author-only') };
  const hiddenRes = exportYggdrasilMermaid(hiddenRoot, { role: 'external' });
  assert.equal(hiddenRes.content, 'flowchart TD\n%% empty\n');
  assert.equal(hiddenRes.stats.emittedNodes, 0);
  assert.equal(hiddenRes.stats.omittedNodes, 0);

  // maxDepth & maxNodes bounding
  const boundedDepthRes = exportYggdrasilMermaid(tree, { role: 'external', maxDepth: 2 });
  assert.ok(boundedDepthRes.content.includes('%% truncated: maxDepth=2'));
  assert.equal(boundedDepthRes.content.includes('Alpha Card'), false);
  assert.equal(boundedDepthRes.stats.truncatedByDepth, true);
  assert.ok(boundedDepthRes.stats.omittedNodes > 0);

  const boundedNodesRes = exportYggdrasilMermaid(tree, { role: 'external', maxNodes: 3 });
  assert.ok(boundedNodesRes.content.includes('%% truncated: maxNodes=3'));
  assert.equal(boundedNodesRes.stats.emittedNodes, 3);
  assert.equal(boundedNodesRes.stats.truncatedByNodes, true);
  assert.ok(boundedNodesRes.stats.omittedNodes > 0);

  // Cycle guard via nodesById
  const cycA = {
    id: 'box:a',
    kind: 'box',
    label: 'A',
    parentContainerId: 'box:b',
    childIds: ['box:b'],
    boundary: openBnd(),
  };
  const cycB = {
    id: 'box:b',
    kind: 'box',
    label: 'B',
    parentContainerId: 'box:a',
    childIds: ['box:a'],
    boundary: openBnd(),
  };
  const cycOut = exportYggdrasilMermaid(cycA, {
    nodesById: { 'box:a': cycA, 'box:b': cycB },
  }).content;
  assert.ok(cycOut.includes('&#91;box&#93; A'));
  assert.ok(cycOut.includes('&#91;box&#93; B'));
});

test('Wave E2: exportYggdrasilOpml emits valid deterministic OPML 2.0 with XML escaping and Envelope isolation', () => {
  const tree = buildSixLevelTree();
  const opmlPublicRes = exportYggdrasilOpml(tree, {
    role: 'external',
    title: 'Map <1> & "2" \'3\'',
  });
  const opmlPublic = opmlPublicRes.content;
  assert.equal(opmlPublicRes.stats.omittedNodes, 0);
  assert.ok(opmlPublic.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n'));
  assert.ok(opmlPublic.includes('<title>Map &lt;1&gt; &amp; &quot;2&quot; &apos;3&apos;</title>'));
  assert.equal(opmlPublic.includes('<dateCreated>'), false, 'no wall-clock timestamps allowed');
  assert.ok(opmlPublic.includes('end [Pay] &quot;A&amp;B&quot;'));
  assert.ok(opmlPublic.includes('parentContainerId="sub-cartridge:core"'));
  assert.ok(opmlPublic.indexOf('id="card:pay_a"') < opmlPublic.indexOf('id="card:pay_z"'));
  // Balanced <outline> open/close tags
  const opens = (opmlPublic.match(/<outline\b[^>]*[^/]>/g) ?? []).length;
  const closes = (opmlPublic.match(/<\/outline>/g) ?? []).length;
  assert.equal(opens, closes);
  assert.ok(opens >= 4);
  // Heimdall zero-leak
  assert.equal(opmlPublic.includes('TOP_SECRET_BOX'), false);
  assert.equal(opmlPublic.includes('SECRET_TOKEN_XYZ'), false);

  const opmlCreator = exportYggdrasilOpml(tree, { role: 'creator' }).content;
  assert.ok(opmlCreator.includes('TOP_SECRET_BOX'));
  assert.ok(opmlCreator.includes('SECRET_TOKEN_XYZ'));
});

test('Wave E3: odin-cli export integrates with Wave D cartridges, vaults, atomic --out, and fail-closed errors', () => {
  const repo = makeTempDir('odin-we-repo-');
  const out = makeTempDir('odin-we-out-');
  try {
    writeFile(path.join(repo, 'bill/pay.ts'), 'export function charge(n: number): number { return n; }\n');
    writeFile(path.join(repo, 'bill/secret_keys.ts'), 'export function masterKey(): string { return "k"; }\n');
    writeFile(path.join(repo, 'bill/sub/refund.ts'), 'export function refund(n: number): number { return n; }\n');

    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'bill',
      outDir: out,
      includeRoots: ['bill'],
      serviceBox: 'billing/payments',
      sealedPaths: ['bill/secret_keys.ts'],
      childSpecs: [
        {
          subsystemId: 'bill_sub',
          includeRoots: ['bill/sub'],
          serviceBox: 'billing/refunds',
        },
      ],
    });
    assert.equal(report.ok, true);

    // Cartridge export (.mmd)
    const mmdRun = runCli(['export', '--format', 'mmd', '--cartridge-dir', report.romDir]);
    assert.equal(mmdRun.status, 0, mmdRun.stderr);
    assert.ok(mmdRun.stdout.startsWith('flowchart TD\n'));
    assert.ok(mmdRun.stdout.includes('billing/payments'));
    assert.ok(mmdRun.stdout.includes('bill_sub'));
    assert.equal(mmdRun.stdout.toLowerCase().includes('secret_keys'), false);
    assert.equal(mmdRun.stdout.toLowerCase().includes('masterkey'), false);

    // Cartridge export (.opml) with atomic --out
    const opmlOutPath = path.join(out, 'export.opml');
    const opmlRun = runCli(['export', '--format', 'opml', '--cartridge-dir', report.romDir, '--out', opmlOutPath]);
    assert.equal(opmlRun.status, 0, opmlRun.stderr);
    const opmlSummary = JSON.parse(opmlRun.stdout);
    assert.equal(opmlSummary.ok, true);
    assert.equal(opmlSummary.format, 'opml');
    assert.ok(opmlSummary.bytes > 0);
    const opmlDisk = fs.readFileSync(opmlOutPath, 'utf8');
    assert.ok(opmlDisk.includes('<opml version="2.0">'));
    assert.ok(opmlDisk.includes('billing/payments'));
    assert.equal(opmlDisk.toLowerCase().includes('secret_keys'), false);

    // Vault export: external omits sealed card & child; creator includes them
    const vaultPath = path.join(out, 'vault.json');
    const engine = createEngine();
    engine.commands.card.create({
      actor: 'creator:syd',
      card: {
        nuid: 'CARD_PUB',
        title: 'Public Note',
        type: 'CPT',
        sig: 'CPT',
        tags: [],
        content: 'visible',
        fields: { service_box: 'ops/runbooks' },
      },
    });
    engine.commands.card.create({
      actor: 'creator:syd',
      card: {
        nuid: 'CARD_SEALED',
        title: 'Sealed Parent',
        type: 'CPT',
        sig: 'CPT',
        tags: [],
        content: 'top secret',
        fields: { service_box: 'ops/runbooks' },
        boundary: sealedBnd('author-only'),
      },
    });
    engine.commands.card.create({
      actor: 'creator:syd',
      card: {
        nuid: 'CARD_CHILD_OF_SEALED',
        title: 'Descendant Secret',
        type: 'CPT',
        sig: 'CPT',
        tags: [],
        content: 'under seal',
        fields: {},
        parentPlaceNuid: 'CARD_SEALED',
      },
    });
    saveWorldVaultToDisk(vaultPath, engine.store.getWorld('default'));

    const vExt = runCli(['export', '--format', 'opml', '--vault-path', vaultPath, '--role', 'external']);
    assert.equal(vExt.status, 0, vExt.stderr);
    assert.ok(vExt.stdout.includes('Public Note'));
    assert.ok(vExt.stdout.includes('ops/runbooks'));
    assert.equal(vExt.stdout.includes('Sealed Parent'), false);
    assert.equal(vExt.stdout.includes('Descendant Secret'), false);

    const vCreator = runCli(['export', '--format', 'opml', '--vault-path', vaultPath, '--role', 'creator']);
    assert.equal(vCreator.status, 0, vCreator.stderr);
    assert.ok(vCreator.stdout.includes('Sealed Parent'));
    assert.ok(vCreator.stdout.includes('Descendant Secret'));

    // Negative: invalid format
    const badFmt = runCli(['export', '--format', 'bogus', '--cartridge-dir', report.romDir]);
    assert.equal(badFmt.status, 1);
    assert.equal(JSON.parse(badFmt.stderr).errorCode, 'INVALID_FLAG_VALUE');

    // Negative: missing input
    const noIn = runCli(['export', '--format', 'mmd']);
    assert.equal(noIn.status, 1);
    assert.equal(JSON.parse(noIn.stderr).errorCode, 'MISSING_INPUT');

    // Negative: missing directory
    const missingDir = runCli(['export', '--format', 'mmd', '--cartridge-dir', path.join(out, 'nope')]);
    assert.equal(missingDir.status, 1);
    assert.equal(JSON.parse(missingDir.stderr).errorCode, 'INPUT_NOT_FOUND');

    // Negative: cyclic stack-manifest.json fails closed with CARTRIDGE_CONTAINER_CYCLE
    const cycDir = path.join(out, 'cyc_parent');
    fs.mkdirSync(cycDir, { recursive: true });
    const srcManifest = loadCartridgeStackManifest(report.romDir);
    writeFile(
      path.join(cycDir, CARTRIDGE_STACK_MANIFEST_FILENAME),
      JSON.stringify({
        ...srcManifest,
        subsystemId: 'cyc_parent',
        childCartridges: [
          {
            subsystemId: 'cyc_parent',
            relDir: '..',
            containerKind: 'sub-cartridge',
            parentContainerId: 'cartridge:cyc_parent',
            stackLidSha256: '0'.repeat(64),
            publicStackLidSha256: '0'.repeat(64),
            fileCount: 0,
            symbolCount: 0,
            cardCount: 0,
          },
        ],
      }),
    );
    const cycRun = runCli(['export', '--format', 'mmd', '--cartridge-dir', cycDir]);
    assert.equal(cycRun.status, 1);
    assert.equal(JSON.parse(cycRun.stderr).errorCode, 'CARTRIDGE_CONTAINER_CYCLE');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave E4: dual-locale byte parity (LC_ALL=C vs tr_TR.UTF-8) for .mmd and .opml CLI exports', () => {
  const repo = makeTempDir('odin-we-loc-repo-');
  const out = makeTempDir('odin-we-loc-out-');
  try {
    writeFile(path.join(repo, 'iota/init.ts'), 'export function initItem(): number { return 1; }\n');
    writeFile(path.join(repo, 'iota/sub/index.ts'), 'export function idx(): number { return 2; }\n');
    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'iota',
      outDir: out,
      includeRoots: ['iota'],
      serviceBox: 'infra/INDEX',
      childSpecs: [{ subsystemId: 'iota_sub', includeRoots: ['iota/sub'] }],
    });

    for (const fmt of ['mmd', 'opml']) {
      const cRun = runCli(['export', '--format', fmt, '--cartridge-dir', report.romDir], { LC_ALL: 'C', LANG: 'C' });
      const trRun = runCli(['export', '--format', fmt, '--cartridge-dir', report.romDir], { LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' });
      assert.equal(cRun.status, 0, cRun.stderr);
      assert.equal(trRun.status, 0, trRun.stderr);
      assert.equal(
        Buffer.compare(Buffer.from(cRun.stdout, 'utf8'), Buffer.from(trRun.stdout, 'utf8')),
        0,
        `expected byte-identical ${fmt} output under LC_ALL=C and tr_TR.UTF-8`,
      );
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});
