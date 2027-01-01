// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-0b-bugs-exports-headroom.test.mjs | @lang: javascript | @theory: Wave 0B Bug-Hunt Fixes, Export Receipts & Contract Drift Verification
// @intent: Verify BH-01 linear episodic decay, BH-02 boundary-safe formatCallsPreview, BH-03 export receipts/BFS/omitted markers/dual-locale parity, BH-05 generic test-card extraction & template brace tracking, and BH-06 contract-drift verifier.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts', 'odin-cli.mjs');
const driftPath = path.join(rootDir, 'scripts', 'contract-drift-check.mjs');

const corePkg = await import(pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href);
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages', 'core-store-json', 'dist', 'index.js')).href;
const storePkg = await import(storePkgUrl);
const driftPkg = await import(pathToFileURL(driftPath).href);

const { tickEpisodicMemoryDecay, defaultPermsForBoundaryState } = corePkg;
const {
  formatCallsPreview,
  extractSingleFileWithVor,
  extractSourceFileAst,
  indexRepositoryWithVor,
  exportYggdrasilOpml,
  exportYggdrasilMermaid,
  saveWorldVaultToDisk,
} = storePkg;
const { checkCardContractDriftInText } = driftPkg;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function openBnd() {
  return {
    state: 'open',
    ...defaultPermsForBoundaryState('open'),
    clearance: 'public',
  };
}

function sealedBnd(clearance = 'author-only') {
  return {
    state: 'sealed',
    epistemicPermMilli: 0,
    causalPermMilli: 0,
    kineticPermMilli: 0,
    physicalPermMilli: 0,
    clearance,
  };
}

function runCli(args, envOverrides = {}) {
  return spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', cliPath, ...args],
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: { ...process.env, ...envOverrides },
    },
  );
}

test('Wave 0B (BH-01): tickEpisodicMemoryDecay decays linearly across repeated sleep calls without compounding', () => {
  const memories = [
    { id: 'm1', ownerNuid: 'C1', summary: 'Alpha', salience: 1000, tick: 0, actorId: 'creator:test', sourceFacts: [] },
    { id: 'm2', ownerNuid: 'C1', summary: 'Beta', salience: 1000, tick: 0, actorId: 'creator:test', sourceFacts: [] },
    { id: 'm3', ownerNuid: 'C1', summary: 'Gamma', salience: 1000, tick: 0, actorId: 'creator:test', sourceFacts: [] },
  ];

  // First call at tick 10 decays 1000 -> 900.
  const first = tickEpisodicMemoryDecay(memories, { currentTick: 10, decayPerTickMilli: 10, archiveThresholdMilli: 150 });
  assert.equal(first.decayedCount, 3);
  for (const m of memories) {
    assert.equal(m.salience, 900);
    assert.equal(m.lastDecayTick, 10);
  }

  // Repeated calls at same tick 10 must NOT compound decay.
  for (let i = 0; i < 4; i += 1) {
    const repeat = tickEpisodicMemoryDecay(memories, { currentTick: 10, decayPerTickMilli: 10, archiveThresholdMilli: 150 });
    assert.equal(repeat.decayedCount, 0);
    for (const m of memories) assert.equal(m.salience, 900);
  }

  // Advancing to tick 20 subtracts only deltaTicks=10 -> 800.
  const final = tickEpisodicMemoryDecay(memories, { currentTick: 20, decayPerTickMilli: 10, archiveThresholdMilli: 150 });
  assert.equal(final.decayedCount, 3);
  for (const m of memories) {
    assert.equal(m.salience, 800);
    assert.equal(m.lastDecayTick, 20);
  }
  assert.deepEqual(final.activeIds, ['m1', 'm2', 'm3']);
  assert.deepEqual(final.archivedIds, []);

  // Optional baseSalienceMilli path is also idempotent and linear.
  const anchored = [
    { id: 'b1', ownerNuid: 'C1', summary: 'Anchored', salience: 1000, baseSalienceMilli: 1000, tick: 0, actorId: 'creator:test', sourceFacts: [] },
  ];
  tickEpisodicMemoryDecay(anchored, { currentTick: 10, decayPerTickMilli: 10 });
  tickEpisodicMemoryDecay(anchored, { currentTick: 10, decayPerTickMilli: 10 });
  assert.equal(anchored[0].salience, 900);
  tickEpisodicMemoryDecay(anchored, { currentTick: 25, decayPerTickMilli: 10 });
  assert.equal(anchored[0].salience, 750);

  // Unit-scale 0..1 compatibility.
  const unit = [
    { id: 'u1', ownerNuid: 'C1', summary: 'Unit', salience: 0.9, tick: 0, actorId: 'creator:test', sourceFacts: [] },
  ];
  tickEpisodicMemoryDecay(unit, { currentTick: 10, decayPerTickMilli: 10 });
  tickEpisodicMemoryDecay(unit, { currentTick: 10, decayPerTickMilli: 10 });
  assert.equal(unit[0].salience, 0.8);
});

test('Wave 0B (BH-02): formatCallsPreview stops strictly on identifier boundaries and matches both Vor card paths', () => {
  const calls = [
    'resolveCanonicalContainerNodeIdentifier',
    'validateBoundaryClearanceAndSealState',
    'serializeDeterministicReceiptEnvelopeRecord',
    'emitCrossModuleDirectionalReferenceLink',
  ];
  // Total joined length exceeds 120 chars (165 chars).
  assert.ok(calls.join(', ').length > 135);

  const fmt = formatCallsPreview(calls, 6, 120);
  assert.ok(fmt.preview.length <= 120);
  assert.equal(fmt.totalCount, calls.length);
  assert.equal(fmt.truncated, true);
  const emittedTokens = fmt.preview.split(', ');
  assert.ok(emittedTokens.length >= 2 && emittedTokens.length < calls.length);
  for (const tok of emittedTokens) {
    assert.ok(calls.includes(tok), `emitted token must be exact identifier without mid-word slice: ${tok}`);
  }

  // Empty & exact-fit cases
  assert.deepEqual(formatCallsPreview([], 6, 120), { preview: '', totalCount: 0, truncated: false });
  assert.deepEqual(formatCallsPreview(['foo', 'bar'], 6, 120), { preview: 'foo, bar', totalCount: 2, truncated: false });

  // Single-file and repo-index Vor card paths must agree identically (calls are compareCodeUnit-sorted in Vor)
  const sortedCalls = [...calls].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const sortedFmt = formatCallsPreview(sortedCalls, 6, 120);
  const src = `export function orchestrate() {\n${calls.map((c) => `  ${c}();`).join('\n')}\n}\n`;
  const single = extractSingleFileWithVor({ relPath: 'src/orch.ts', sourceText: src });
  const singleFn = single.cards.find((c) => c.fields?.symbol_name === 'orchestrate');
  assert.equal(singleFn.fields.calls_preview, sortedFmt.preview);
  assert.equal(singleFn.fields.callsTotalCount, calls.length);
  assert.equal(singleFn.fields.callsPreviewTruncated, true);

  const repo = makeTempDir('odin-wb-calls-');
  try {
    writeFile(path.join(repo, 'src/orch.ts'), src);
    const repoRes = indexRepositoryWithVor({ repoRoot: repo, includeRoots: ['src'] });
    const repoFn = repoRes.cards.find((c) => c.fields?.symbol_name === 'orchestrate');
    assert.equal(repoFn.fields.calls_preview, sortedFmt.preview);
    assert.equal(repoFn.fields.callsTotalCount, calls.length);
    assert.equal(repoFn.fields.callsPreviewTruncated, true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

function buildThreeBranchHundredNodeTree() {
  // Total visible nodes = 1 (root) + 3 (branches) + 79 (branch A leaves) + 8 (branch B leaves) + 9 (branch C leaves) = 100
  const makeLeaves = (prefix, parentId, count) => {
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const id = `${prefix}:${String(i).padStart(3, '0')}`;
      out.push({
        id,
        kind: 'card',
        label: `Leaf ${id}`,
        parentContainerId: parentId,
        childIds: [],
        boundary: openBnd(),
      });
    }
    return out;
  };
  // Deep chain under branch A (79 nodes total below branch A)
  let tail = {
    id: 'a:deep_078',
    kind: 'card',
    label: 'A Deep 78',
    parentContainerId: 'a:deep_077',
    childIds: [],
    boundary: openBnd(),
  };
  for (let i = 77; i >= 0; i -= 1) {
    const id = `a:deep_${String(i).padStart(3, '0')}`;
    const pid = i === 0 ? 'branch:a' : `a:deep_${String(i - 1).padStart(3, '0')}`;
    tail = {
      id,
      kind: 'box',
      label: `A Deep ${i}`,
      parentContainerId: pid,
      childIds: [tail.id],
      boundary: openBnd(),
      children: [tail],
    };
  }
  const branchA = {
    id: 'branch:a',
    kind: 'box',
    label: 'Branch A',
    parentContainerId: 'vault:root',
    childIds: [tail.id],
    boundary: openBnd(),
    children: [tail],
  };
  const bLeaves = makeLeaves('b:leaf', 'branch:b', 8);
  const branchB = {
    id: 'branch:b',
    kind: 'box',
    label: 'Branch B',
    parentContainerId: 'vault:root',
    childIds: bLeaves.map((n) => n.id),
    boundary: openBnd(),
    children: bLeaves,
  };
  const cLeaves = makeLeaves('c:leaf', 'branch:c', 9);
  const branchC = {
    id: 'branch:c',
    kind: 'box',
    label: 'Branch C',
    parentContainerId: 'vault:root',
    childIds: cLeaves.map((n) => n.id),
    boundary: openBnd(),
    children: cLeaves,
  };
  // Sealed branch D (MUST NOT be counted in omittedNodes for external observer!)
  const sealedBranch = {
    id: 'branch:z_sealed',
    kind: 'box',
    label: 'SECRET_BRANCH_DO_NOT_LEAK',
    parentContainerId: 'vault:root',
    childIds: ['z:secret_child'],
    boundary: sealedBnd('author-only'),
    children: [
      {
        id: 'z:secret_child',
        kind: 'card',
        label: 'SECRET_LEAF_DO_NOT_LEAK',
        parentContainerId: 'branch:z_sealed',
        childIds: [],
        boundary: openBnd(),
      },
    ],
  };
  return {
    id: 'vault:root',
    kind: 'vault',
    label: 'Root Vault',
    parentContainerId: null,
    childIds: [branchA.id, branchB.id, branchC.id, sealedBranch.id],
    boundary: openBnd(),
    children: [branchA, branchB, branchC, sealedBranch],
  };
}

test('Wave 0B (BH-03): export receipts, --order bfs, omitted marker, XML 1.0 validity, zero sealed leak, and dual-locale parity', () => {
  const tree = buildThreeBranchHundredNodeTree();

  // Direct OPML BFS export capped at 20 visible nodes
  const opmlRes = exportYggdrasilOpml(tree, {
    role: 'external',
    maxNodes: 20,
    maxDepth: 100,
    order: 'bfs',
    includeOmittedMarker: true,
    title: 'BFS Synthetic Tree',
  });
  assert.equal(opmlRes.stats.emittedNodes, 20);
  assert.equal(opmlRes.stats.omittedNodes, 80);
  assert.equal(opmlRes.stats.truncatedByNodes, true);
  assert.equal(opmlRes.stats.truncatedByDepth, false);

  const xml = opmlRes.content;
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n'));
  assert.equal(xml.includes('<dateCreated>'), false, 'no wall-clock timestamp by default');
  assert.equal(/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), false, 'zero illegal XML 1.0 control chars');
  assert.ok(xml.includes('id="branch:a"'));
  assert.ok(xml.includes('id="branch:b"'));
  assert.ok(xml.includes('id="branch:c"'));
  assert.ok(xml.includes('<outline text="[... '), 'expected visible omitted marker outline');
  assert.equal(xml.includes('SECRET_BRANCH_DO_NOT_LEAK'), false);
  assert.equal(xml.includes('SECRET_LEAF_DO_NOT_LEAK'), false);
  const opens = (xml.match(/<outline\b[^>]*[^/]>/g) ?? []).length;
  const closes = (xml.match(/<\/outline>/g) ?? []).length;
  assert.equal(opens, closes);
  const markerSum = Array.from(xml.matchAll(/text="\[\.\.\. (\d+) omitted\]"/g))
    .reduce((acc, m) => acc + Number(m[1]), 0);
  assert.equal(markerSum, 80, 'omitted marker counts must sum cleanly to omittedNodes');

  // Direct Mermaid BFS export capped at 20 visible nodes
  const mmdRes = exportYggdrasilMermaid(tree, {
    role: 'external',
    maxNodes: 20,
    maxDepth: 100,
    order: 'bfs',
    includeOmittedMarker: true,
  });
  assert.equal(mmdRes.stats.emittedNodes, 20);
  assert.equal(mmdRes.stats.omittedNodes, 80);
  assert.equal(mmdRes.stats.truncatedByNodes, true);
  assert.ok(mmdRes.content.includes('Branch A'));
  assert.ok(mmdRes.content.includes('Branch B'));
  assert.ok(mmdRes.content.includes('Branch C'));
  assert.ok(mmdRes.content.includes('%% [... 80 omitted]'));
  assert.equal(mmdRes.content.includes('SECRET_BRANCH_DO_NOT_LEAK'), false);

  // Dual-locale byte parity for OPML + Mermaid BFS exports
  const parityScript = `
    import { exportYggdrasilOpml, exportYggdrasilMermaid } from ${JSON.stringify(storePkgUrl)};
    const tree = ${JSON.stringify(tree)};
    const opts = { role: 'external', maxNodes: 20, maxDepth: 100, order: 'bfs', includeOmittedMarker: true, deterministicDateCreated: '2027-01-01T00:00:00Z' };
    process.stdout.write(JSON.stringify({ opml: exportYggdrasilOpml(tree, opts), mmd: exportYggdrasilMermaid(tree, opts) }));
  `;
  const runLocale = (loc) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', parityScript], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: loc, LANG: loc },
    });
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));

  // CLI JSON receipt check
  const tmpDir = makeTempDir('odin-wb-cli-exp-');
  try {
    const vaultPath = path.join(tmpDir, 'vault.json');
    const outPath = path.join(tmpDir, 'tree.opml');
    const engine = corePkg.createEngine();
    for (let i = 0; i < 25; i += 1) {
      engine.commands.card.create({
        actor: 'creator:test',
        card: {
          nuid: `CARD_${String(i).padStart(3, '0')}`,
          title: `Card ${i}`,
          type: 'CPT',
          sig: 'CPT',
          tags: [],
          content: 'ok',
          fields: { service_box: i < 10 ? 'box/alpha' : 'box/beta' },
        },
      });
    }
    saveWorldVaultToDisk(vaultPath, engine.store.getWorld('default'));

    const res = runCli([
      'export', '--format', 'opml', '--vault-path', vaultPath,
      '--order', 'bfs', '--max-nodes', '10', '--include-omitted-marker',
      '--out', outPath,
    ]);
    assert.equal(res.status, 0, res.stderr);
    const receipt = JSON.parse(res.stdout);
    assert.equal(receipt.ok, true);
    assert.equal(receipt.order, 'bfs');
    assert.equal(receipt.emittedNodes, 10);
    assert.ok(receipt.omittedNodes > 0);
    assert.equal(receipt.truncated, true);
    assert.equal(receipt.truncatedByNodes, true);
    assert.equal(receipt.truncatedByDepth, false);

    // Invalid --order rejected
    const badOrder = runCli(['export', '--format', 'opml', '--vault-path', vaultPath, '--order', 'zigzag']);
    assert.equal(badOrder.status, 1);
    assert.equal(JSON.parse(badOrder.stderr).errorCode, 'INVALID_FLAG_VALUE');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Wave 0B (BH-05): multi-line template literal brace drift fixed and generic test-card extraction emits bounded assertion summary', () => {
  const synthTest = `
import assert from 'node:assert/strict';
import test, { describe, it } from 'node:test';

function makeSnippet() {
  return \`
#ifdef CONFIG_DEBUG
  if (flag > 1) {
#else
  if (flag > 0) {
#endif
    return 1;
  }
  const obj = { nested: \`inner \${ { a: 1 }.a }\` };
  return obj;
\`;
}

test('synthetic top-level test', () => {
  const res = { fields: { calls_preview: 'a', callsTotalCount: 2 }, stats: { emittedNodes: 5 } };
  assert.equal(res.fields.calls_preview, 'a');
  assert.ok(res.stats.emittedNodes === 5);
  assert.match('INVALID_FLAG_VALUE', /INVALID/);
});

await test('synthetic awaited test', async () => {
  assert.deepEqual(['CONTRACT_OK'], ['CONTRACT_OK']);
});

it.skip('synthetic skipped test', () => {
  assert.ok(true);
});

describe('synthetic suite', () => {
  it('nested suite case', () => {
    assert.equal('ALPHA_CODE_ONE', 'ALPHA_CODE_ONE');
    assert.equal('BETA_CODE_TWO', 'BETA_CODE_TWO');
    assert.equal('GAMMA_CODE_THREE', 'GAMMA_CODE_THREE');
    assert.equal('DELTA_CODE_FOUR', 'DELTA_CODE_FOUR');
    assert.equal('EPSILON_CODE_FIVE', 'EPSILON_CODE_FIVE');
    assert.equal('ZETA_CODE_SIX', 'ZETA_CODE_SIX');
    assert.equal('ETA_CODE_SEVEN', 'ETA_CODE_SEVEN');
    assert.equal('THETA_CODE_EIGHT', 'THETA_CODE_EIGHT');
    assert.equal('IOTA_CODE_NINE', 'IOTA_CODE_NINE');
    assert.equal('KAPPA_CODE_TEN', 'KAPPA_CODE_TEN');
    assert.equal('LAMBDA_CODE_ELEVEN', 'LAMBDA_CODE_ELEVEN');
    assert.equal('MU_CODE_TWELVE', 'MU_CODE_TWELVE');
  });
});
`;
  const extracted = extractSingleFileWithVor({ relPath: 'scripts/synth-sample.test.mjs', sourceText: synthTest });
  const testCards = extracted.cards.filter((c) => c.fields?.symbol_kind === 'test');
  const names = testCards.map((c) => c.fields.symbol_name);
  assert.deepEqual(names, [
    'synthetic top-level test',
    'synthetic awaited test',
    'synthetic skipped test',
    'nested suite case',
  ]);
  const topCard = testCards.find((c) => c.fields.symbol_name === 'synthetic top-level test');
  assert.ok(topCard.fields.test_assertions_summary.includes('assert.equal'));
  assert.ok(topCard.fields.test_assertions_summary.includes('fields.calls_preview'));
  assert.ok(topCard.fields.test_assertions_summary.includes('INVALID_FLAG_VALUE'));
  const nestedCard = testCards.find((c) => c.fields.symbol_name === 'nested suite case');
  assert.ok(nestedCard.fields.test_assertions_summary.length <= 160);
  // Non-test helper card MUST NOT carry test_assertions_summary
  const helperCard = extracted.cards.find((c) => c.fields?.symbol_name === 'makeSnippet');
  assert.ok(helperCard);
  assert.equal(helperCard.fields.test_assertions_summary, undefined);
  assert.ok(helperCard.fields.end_line < 20, `makeSnippet span should close before test() blocks, got ${helperCard.fields.span}`);

  // Real scripts/vor-c-kernel.test.mjs must now yield all 5 test cards
  const realSrc = fs.readFileSync(path.join(rootDir, 'scripts', 'vor-c-kernel.test.mjs'), 'utf8');
  const realAst = extractSourceFileAst('scripts/vor-c-kernel.test.mjs', realSrc);
  const realTests = realAst.symbols.filter((s) => s.kind === 'test');
  assert.equal(realTests.length, 5, `expected 5 test cards in vor-c-kernel.test.mjs, got ${realTests.length}: ${realTests.map((s) => s.name).join(', ')}`);
});

test('Wave 0B (BH-06): contract-drift-check passes on repo and fails loudly with file:line on stale slim-card assertion', () => {
  const okRun = spawnSync(process.execPath, [driftPath], { cwd: rootDir, encoding: 'utf8' });
  assert.equal(okRun.status, 0, okRun.stderr);
  assert.ok(okRun.stdout.includes('contract-drift-check: OK'));

  // Pure unit negative test (split token so repo scan ignores this fixture)
  const staleAssertion = ["assert.ok(fnCard?.con", "tent?.includes('Members:'));"].join('');
  const badFindings = checkCardContractDriftInText(
    'scripts/fake.test.mjs',
    [
      'import assert from "node:assert/strict";',
      "assert.equal(fnCard?.content, '');",
      staleAssertion,
    ].join('\n'),
  );
  assert.equal(badFindings.length, 1);
  assert.equal(badFindings[0].line, 3);
  assert.equal(badFindings[0].file, 'scripts/fake.test.mjs');

  // CLI negative test
  const tmpDir = makeTempDir('odin-wb-drift-');
  try {
    const fakeTestPath = path.join(tmpDir, 'stale.test.mjs');
    writeFile(fakeTestPath, `${staleAssertion}\n`);
    const badRun = spawnSync(process.execPath, [driftPath, '--test-file', fakeTestPath], {
      cwd: rootDir,
      encoding: 'utf8',
    });
    assert.equal(badRun.status, 1);
    assert.ok(badRun.stderr.includes(':1 '), `expected offending file:line in stderr, got: ${badRun.stderr}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
