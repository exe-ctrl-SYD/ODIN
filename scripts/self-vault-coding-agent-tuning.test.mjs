// @target: /scripts/self-vault-coding-agent-tuning.test.mjs | @lang: javascript | @theory: Coding-Agent Self-Vault Tuning
// @intent: Regression-cover Gjallarhorn leaf fanout, Kvasir Pantheon organ nicknames, code-vault synthesis/Valkyrie ranking, and Muninn token_metrics owning-file baselines.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { discoverSynthesizableClusters, getDefaultYggdrasilLexicon } from '../packages/core/dist/index.js';
import { indexRepositoryWithVor } from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
  kvasirResolveCardRef,
  soundGjallarhornPlan,
} from '../packages/mcp/dist/index.js';
import { runHypothesisTournament } from '../packages/swarm/dist/index.js';

function writeFile(root, rel, content) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

function rpc(mcp, id, method, params = {}) {
  return mcp.router.handleMessage({ jsonrpc: '2.0', id, method, params });
}

function callTool(mcp, id, name, args = {}) {
  return rpc(mcp, id, 'tools/call', { name, arguments: args });
}

test('Tuning 1: leaf module edits stay PARTIAL_CIRCUITS while hubs/config/orphans/dynamic still escalate', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-tune-gjallarhorn-'));
  try {
    writeFile(dir, 'src/leaf/leaf.mjs', `export function leafFn() { return 1; }\n`);
    writeFile(dir, 'src/hub/hub.mjs', `export function hubFn() { return 2; }\n`);
    writeFile(dir, 'src/a/a.mjs', `import { hubFn } from '../hub/hub.mjs';\nexport function runA() { return hubFn(); }\n`);
    writeFile(dir, 'src/b/b.mjs', `import { hubFn } from '../hub/hub.mjs';\nexport function runB() { return hubFn(); }\n`);
    writeFile(dir, 'src/c/c.mjs', `import { hubFn } from '../hub/hub.mjs';\nexport function runC() { return hubFn(); }\n`);
    writeFile(dir, 'src/d/d.mjs', `import { hubFn } from '../hub/hub.mjs';\nexport function runD() { return hubFn(); }\n`);
    writeFile(dir, 'src/e/e.mjs', `import { hubFn } from '../hub/hub.mjs';\nexport function runE() { return hubFn(); }\n`);
    writeFile(
      dir,
      'src/server/server.mjs',
      `import { leafFn } from '../leaf/leaf.mjs';\nexport function resetSession() { return 0; }\nexport function useLeaf() { return leafFn(); }\n`,
    );
    writeFile(dir, 'src/dyn/dyn.mjs', `export function readFlag() { return process.env.MY_FLAG; }\n`);
    writeFile(dir, 'src/orphan/orphan.mjs', `export function lonely() { return 42; }\n`);
    writeFile(dir, 'src/leaf/leaf.test.mjs', `import test from 'node:test';\nimport { leafFn } from './leaf.mjs';\ntest('leaf', () => { leafFn(); });\n`);
    writeFile(dir, 'src/a/a.test.mjs', `import test from 'node:test';\nimport { runA } from './a.mjs';\ntest('a', () => { runA(); });\n`);
    writeFile(dir, 'src/b/b.test.mjs', `import test from 'node:test';\nimport { runB } from './b.mjs';\ntest('b', () => { runB(); });\n`);
    writeFile(dir, 'src/c/c.test.mjs', `import test from 'node:test';\nimport { runC } from './c.mjs';\ntest('c', () => { runC(); });\n`);
    writeFile(dir, 'src/d/d.test.mjs', `import test from 'node:test';\nimport { runD } from './d.mjs';\ntest('d', () => { runD(); });\n`);
    writeFile(dir, 'src/e/e.test.mjs', `import test from 'node:test';\nimport { runE } from './e.mjs';\ntest('e', () => { runE(); });\n`);
    writeFile(
      dir,
      'src/server/boot.test.mjs',
      `import test from 'node:test';\nimport { resetSession } from './server.mjs';\ntest('boot', () => { resetSession(); });\n`,
    );
    writeFile(dir, 'src/dyn/dyn.test.mjs', `import test from 'node:test';\nimport { readFlag } from './dyn.mjs';\ntest('dyn', () => { readFlag(); });\n`);
    for (let i = 1; i <= 8; i += 1) {
      writeFile(dir, `src/iso${i}/iso${i}.mjs`, `export function iso${i}() { return ${i}; }\n`);
      writeFile(
        dir,
        `src/iso${i}/iso${i}.test.mjs`,
        `import test from 'node:test';\nimport { iso${i} } from './iso${i}.mjs';\ntest('iso${i}', () => { iso${i}(); });\n`,
      );
    }

    const ast = indexRepositoryWithVor({ repoRoot: dir, includeTests: true });
    const world = ast.engine.store.getWorld('default');
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };

    const leafPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/leaf/leaf.mjs'] });
    assert.equal(leafPlan.ok, true);
    assert.equal(leafPlan.escalatedToMaster, false, `leaf escalated: ${leafPlan.reasons.join(', ')}`);
    assert.equal(leafPlan.mode, 'PARTIAL_CIRCUITS');
    const leafIds = leafPlan.selectedCircuits.map((c) => c.id);
    assert.ok(leafIds.includes('src:leaf'), `missing src:leaf in ${leafIds.join(',')}`);
    assert.equal(leafIds.some((id) => id.startsWith('src:iso')), false, `leaf fanout leaked into isolated circuits: ${leafIds.join(',')}`);
    assert.ok(leafPlan.selectedCircuits.length * 100 <= leafPlan.allCircuits.length * 30);

    const hubPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/hub/hub.mjs'] });
    assert.equal(hubPlan.escalatedToMaster, true);
    assert.ok(hubPlan.reasons.some((r) => r.startsWith('HUB_BLAST_RADIUS:')));

    const cfgPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['package.json'] });
    assert.equal(cfgPlan.escalatedToMaster, true);
    assert.ok(cfgPlan.reasons.some((r) => r.startsWith('CONFIG_FILE:')));

    const dynPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/dyn/dyn.mjs'] });
    assert.equal(dynPlan.escalatedToMaster, true);
    assert.ok(dynPlan.reasons.some((r) => r.startsWith('DYNAMIC_WIRING:')));

    const orphanPlan = soundGjallarhornPlan(world, creator, { changedPaths: ['src/orphan/orphan.mjs'] });
    assert.equal(orphanPlan.escalatedToMaster, true);
    assert.ok(orphanPlan.reasons.includes('NO_TEST_CIRCUIT:src/orphan/orphan.mjs'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Tuning 2: bare Pantheon organ nicknames resolve to indexed module cards', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-tune-pantheon-'));
  try {
    writeFile(dir, 'packages/mcp/src/kvasir.ts', `/** Kvasir resolver */\nexport function kvasirResolveCardRef() { return 1; }\n`);
    writeFile(dir, 'packages/mcp/src/gjallarhorn.ts', `/** Gjallarhorn planner */\nexport function soundGjallarhornPlan() { return 1; }\n`);
    writeFile(dir, 'packages/core-store-json/src/helheimPager.ts', `export class HelheimPager {}\n`);
    writeFile(dir, 'packages/linguistics/src/bragiEngine.ts', `export class BragiGrammar {}\n`);
    writeFile(dir, 'packages/core-store-json/src/vorIndexer.ts', `export function indexRepositoryWithVor() { return 1; }\n`);
    writeFile(dir, 'packages/mcp/src/gladsheimBlackboard.ts', `export function runGladsheimBlackboardSolve() { return 1; }\n`);
    writeFile(dir, 'packages/linguistics/src/tyrTrivet.ts', `export function runTyrTrivet() { return 1; }\n`);
    writeFile(dir, 'packages/linguistics/src/tyrStrainer.ts', `export function runTyrStrainer() { return 1; }\n`);

    const ast = indexRepositoryWithVor({ repoRoot: dir, includeTests: false });
    const world = ast.engine.store.getWorld('default');
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };
    const external = { observer: 'reader', role: 'external', actingForCreator: false };

    for (const [name, expected] of [
      ['Kvasir', 'packages/mcp/src/kvasir.ts'],
      ['Gjallarhorn', 'packages/mcp/src/gjallarhorn.ts'],
      ['Helheim', 'packages/core-store-json/src/helheimPager.ts'],
      ['Bragi', 'packages/linguistics/src/bragiEngine.ts'],
      ['Vor', 'packages/core-store-json/src/vorIndexer.ts'],
      ['Vör', 'packages/core-store-json/src/vorIndexer.ts'],
      ['Gladsheim', 'packages/mcp/src/gladsheimBlackboard.ts'],
    ]) {
      const res = kvasirResolveCardRef(world, name, creator);
      assert.equal(res.ok, true, `${name} should resolve`);
      assert.equal(res.card.fields?.file_path, expected);
    }

    const tyr = kvasirResolveCardRef(world, 'Tyr', creator);
    assert.equal(tyr.ok, false);
    assert.equal(tyr.error, 'ambiguous_ref');
    assert.ok(tyr.candidates.length >= 2);
    const tyrPaths = tyr.candidates.map((c) => c.filePath).sort();
    assert.deepEqual(tyrPaths, ['packages/linguistics/src/tyrStrainer.ts', 'packages/linguistics/src/tyrTrivet.ts']);

    const kvasirCard = [...world.cards.values()].find((c) => c.fields?.file_path === 'packages/mcp/src/kvasir.ts' && c.sig === 'MOD');
    assert.ok(kvasirCard);
    kvasirCard.boundary = {
      state: 'sealed',
      epistemicPermMilli: 0,
      causalPermMilli: 0,
      kineticPermMilli: 0,
      physicalPermMilli: 0,
      clearance: 'author-only',
      summaryDigest: 'Sealed module',
    };
    const sealed = kvasirResolveCardRef(world, 'Kvasir', external);
    assert.equal(sealed.ok, false);
    assert.equal(sealed.error, 'not_found_or_inaccessible');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Tuning 3: code-vault synthesis ignores metadata stop-words and Valkyrie ranks substantive evidence over module blurbs', async () => {
  const lexicon = getDefaultYggdrasilLexicon();
  const codeCards = [
    {
      id: 'TEC-A',
      nuid: 'TEC-A',
      version: 1,
      title: 'filterCardForObserver (packages/core/src/knowledge/huginn/chokePoint.ts:724)',
      sig: 'TEC',
      type: 'TEC',
      tags: ['ast-ear', 'function', 'exported'],
      content:
        'function filterCardForObserver at packages/core/src/knowledge/huginn/chokePoint.ts:724-780\nSignature: export function filterCardForObserver(\nSummary: Heimdall observer projection hides sealed cards from unauthorized readers.',
      fields: {
        file_path: 'packages/core/src/knowledge/huginn/chokePoint.ts',
        symbol_name: 'filterCardForObserver',
        symbol_kind: 'function',
        exported: true,
        signature: 'export function filterCardForObserver(',
        summary: 'Heimdall observer projection hides sealed cards from unauthorized readers.',
        doc_summary: 'Heimdall observer projection hides sealed cards from unauthorized readers.',
      },
      boundary: { state: 'open', clearance: 'public' },
    },
    {
      id: 'TEC-B',
      nuid: 'TEC-B',
      version: 1,
      title: 'kvasirResolveCardRef (packages/mcp/src/kvasir.ts:189)',
      sig: 'TEC',
      type: 'TEC',
      tags: ['ast-ear', 'function', 'exported'],
      content:
        'function kvasirResolveCardRef at packages/mcp/src/kvasir.ts:189-360\nSignature: export function kvasirResolveCardRef(\nSummary: Resolve a caller-supplied card reference strictly over Heimdall-visible observer cards.',
      fields: {
        file_path: 'packages/mcp/src/kvasir.ts',
        symbol_name: 'kvasirResolveCardRef',
        symbol_kind: 'function',
        exported: true,
        signature: 'export function kvasirResolveCardRef(',
        summary: 'Resolve a caller-supplied card reference strictly over Heimdall-visible observer cards.',
        doc_summary: 'Resolve a caller-supplied card reference strictly over Heimdall-visible observer cards.',
      },
      boundary: { state: 'open', clearance: 'public' },
    },
    {
      id: 'TEC-C',
      nuid: 'TEC-C',
      version: 1,
      title: 'unrelatedHelper (packages/play/src/index.ts:4)',
      sig: 'TEC',
      type: 'TEC',
      tags: ['ast-ear', 'function', 'exported'],
      content: 'function unrelatedHelper at packages/play/src/index.ts:4-8\nSignature: export function unrelatedHelper(',
      fields: {
        file_path: 'packages/play/src/index.ts',
        symbol_name: 'unrelatedHelper',
        symbol_kind: 'function',
        exported: true,
        signature: 'export function unrelatedHelper(',
        summary: 'function unrelatedHelper (packages/play/src/index.ts:4-8)',
      },
      boundary: { state: 'open', clearance: 'public' },
    },
  ];

  const clusters = discoverSynthesizableClusters({
    cards: codeCards,
    links: [],
    lexicon,
    selectedNuids: codeCards.map((c) => c.nuid),
    maxClusters: 6,
  });
  const boilerplate = new Set(['exported', 'signature', 'function', 'packages', 'export', 'technology', 'module']);
  for (const cluster of clusters) {
    for (const anchor of cluster.sharedAnchors) {
      assert.equal(boilerplate.has(String(anchor).toLowerCase()), false, `boilerplate anchor leaked: ${anchor}`);
    }
  }
  const heimdallBridge = clusters.find((c) =>
    c.focalNodes.some((n) => n.cardNuid === 'TEC-A') && c.focalNodes.some((n) => n.cardNuid === 'TEC-B'),
  );
  assert.ok(heimdallBridge, 'expected Heimdall/Kvasir cards to bridge on substantive terms');
  assert.ok(
    heimdallBridge.sharedAnchors.some((a) => /heimdall|card|observer|visible/i.test(a)),
    `expected substantive anchors, got ${heimdallBridge.sharedAnchors.join(',')}`,
  );

  const proseCards = [
    {
      id: 'DOC-1',
      nuid: 'DOC-1',
      version: 1,
      title: 'Morphology Primer',
      sig: 'LAN',
      type: 'LAN',
      tags: ['language', 'grammar'],
      content: 'Morphology studies language grammar structure across related word forms.',
      fields: { summary: 'language grammar morphology' },
      boundary: { state: 'open', clearance: 'public' },
    },
    {
      id: 'DOC-2',
      nuid: 'DOC-2',
      version: 1,
      title: 'Syntax Primer',
      sig: 'LAN',
      type: 'LAN',
      tags: ['language', 'grammar'],
      content: 'Syntax studies language grammar structure across sentence composition.',
      fields: { summary: 'language grammar syntax' },
      boundary: { state: 'open', clearance: 'public' },
    },
  ];
  const proseClusters = discoverSynthesizableClusters({
    cards: proseCards,
    links: [],
    lexicon,
  });
  assert.ok(proseClusters.length >= 1, 'prose vault synthesis must still discover clusters');
  assert.ok(
    proseClusters[0].sharedAnchors.includes('language') || proseClusters[0].sharedAnchors.includes('grammar'),
    `prose anchors changed unexpectedly: ${proseClusters[0].sharedAnchors.join(',')}`,
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-tune-valkyrie-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: { maxRole: 'creator', defaultObserver: 'syd', readOnly: false, profile: 'full' },
  });
  try {
    const world = session.getWorld();
    world.cards.set('MOD-BLURB', {
      id: 'MOD-BLURB',
      nuid: 'MOD-BLURB',
      version: 1,
      title: 'packages/core/src/knowledge/huginn/chokePoint.ts',
      sig: 'MOD',
      type: 'MOD',
      tags: ['ast-ear', 'module'],
      content: 'Source module packages/core/src/knowledge/huginn/chokePoint.ts (778 lines).',
      fields: { file_path: 'packages/core/src/knowledge/huginn/chokePoint.ts', summary: 'Source module chokePoint.ts (778 lines).' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('TEC-HEIM', codeCards[0]);
    world.cards.set('DOC-HEIM', {
      id: 'DOC-HEIM',
      nuid: 'DOC-HEIM',
      version: 1,
      title: 'Heimdall observer filtering',
      sig: 'DOC',
      type: 'DOC',
      tags: ['odin-doc'],
      content: 'Heimdall filters cards for an observer by applying sealed boundary checks before any lid is returned.',
      fields: { summary: 'Heimdall observer filtering' },
      boundary: { state: 'open', clearance: 'public' },
    });
    const tourney = runHypothesisTournament(session.getEngine(), {
      worldId: 'default',
      goalText: 'How does Heimdall filter cards for an observer?',
      observer: 'syd',
      role: 'creator',
      lexicon,
    });
    assert.ok(tourney.ranked.length >= 1, 'expected ranked hypotheses');
    const top = tourney.ranked[0];
    assert.equal(
      /Source module .*778 lines/.test(top.hypothesis.claimText),
      false,
      `module blurb ranked first: ${top.hypothesis.claimText}`,
    );
    const topSources = top.hypothesis.sourceCardNuids;
    assert.equal(topSources.includes('MOD-BLURB') && !topSources.includes('TEC-HEIM') && !topSources.includes('DOC-HEIM'), false);
  } finally {
    session.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Tuning 4: token_metrics on AST symbol cards uses the owning source-file baseline', async () => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-tune-metrics-repo-'));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-tune-metrics-data-'));
  const prevRoot = process.env.ODIN_REPO_ROOT;
  try {
    const body = [
      '// @intent: Observer filter for Heimdall secrecy.',
      'export function filterCardForObserver(card) {',
      '  if (!card || card.sealed) return null;',
      '  return card;',
      '}',
      'export function projectCognitiveNodeForObserver(card) {',
      '  return filterCardForObserver(card);',
      '}',
      ...Array.from({ length: 40 }, (_, i) => `export const PAD_${i} = ${i};`),
      '',
    ].join('\n');
    writeFile(repoDir, 'packages/core/src/knowledge/huginn/chokePoint.ts', body);
    const ast = indexRepositoryWithVor({ repoRoot: repoDir, includeTests: false });
    const session = createHeadlessOdinSession({
      dataRootDir: dataDir,
      security: { maxRole: 'creator', defaultObserver: 'syd', readOnly: false, profile: 'full' },
    });
    const world = session.getWorld();
    for (const card of ast.cards) world.cards.set(card.nuid, card);
    for (const link of ast.links) world.links.push(link);
    process.env.ODIN_REPO_ROOT = repoDir;
    const mcp = createOdinMcpServer(session);
    try {
      const symbol = ast.cards.find((c) => c.fields?.symbol_name === 'filterCardForObserver');
      assert.ok(symbol, 'expected indexed symbol card');
      const tok = await callTool(mcp, 1, 'odin_muninn', {
        action: 'token_metrics',
        focalEntity: symbol.nuid,
      });
      assert.equal(tok.result.structuredContent.ok, true);
      assert.equal(tok.result.structuredContent.baselineKind, 'owning_source_file');
      const metrics = tok.result.structuredContent.metrics;
      const stubMetrics = tok.result.structuredContent.stubMetrics;
      assert.ok(metrics.rawTokens > stubMetrics.rawTokens, 'owning file baseline should exceed stub tokens');
      assert.ok(metrics.tokenSavingsPct > stubMetrics.tokenSavingsPct, 'owning-file savings should beat stub-only comparison');

      world.cards.set('DOC-PROSE', {
        id: 'DOC-PROSE',
        nuid: 'DOC-PROSE',
        version: 1,
        title: 'Action potentials',
        sig: 'DOC',
        type: 'DOC',
        tags: ['passage'],
        content:
          'During an action potential, voltage-gated sodium channels open rapidly, allowing sodium ions to enter the axon and depolarize the neuronal membrane from resting threshold toward positive peak voltage.',
        fields: { summary: 'action potential prose' },
        boundary: { state: 'open', clearance: 'public' },
      });
      const proseTok = await callTool(mcp, 2, 'odin_muninn', {
        action: 'token_metrics',
        focalEntity: 'DOC-PROSE',
      });
      assert.equal(proseTok.result.structuredContent.ok, true);
      assert.equal(proseTok.result.structuredContent.baselineKind, undefined);
      assert.ok(proseTok.result.structuredContent.metrics.rawTokens > 10);
    } finally {
      session.close();
    }
  } finally {
    if (prevRoot === undefined) delete process.env.ODIN_REPO_ROOT;
    else process.env.ODIN_REPO_ROOT = prevRoot;
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
