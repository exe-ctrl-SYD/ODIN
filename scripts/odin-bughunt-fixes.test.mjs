// @target: /scripts/odin-bughunt-fixes.test.mjs | @lang: javascript | @theory: Regression Suite for Live ODIN Bug Hunt Findings (#1-#5)
// @intent: Guard all 5 bugs uncovered by live ODIN dogfooding: code/doc SIG reclassification immunity, creator-only undoable set_boundary + semanticIndex scrub, odin_synthesis whisper Heimdall filtering + small-vault selectedNuids, odin://card/:ref/box hidden clearance gate, and third-person chat profile hijack.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  getDefaultYggdrasilLexicon,
  reconcileCanon,
} from '../packages/core/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
  readOdinMcpResource,
} from '../packages/mcp/dist/index.js';
import { extractUserProfileUpdates } from '../apps/observatory/chatLoop.mjs';

function rpc(mcp, id, method, params = {}) {
  return mcp.router.handleMessage({ jsonrpc: '2.0', id, method, params });
}

function callTool(mcp, id, name, args = {}) {
  return rpc(mcp, id, 'tools/call', { name, arguments: args });
}

function makeTempSession(securityOverrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-bughunt-5-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'creator',
      defaultObserver: 'syd',
      readOnly: false,
      profile: 'full',
      ...securityOverrides,
    },
  });
  return { tmpDir, session, mcp: createOdinMcpServer(session) };
}

function cleanup(tmpDir, session) {
  try {
    session.close();
  } catch {
    // ignore
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

test('BugHunt #1: reconcileCanon never reclassifies authoritative code, module, sys, or doc cards into legacy SIGs', () => {
  const lexicon = getDefaultYggdrasilLexicon();
  const cards = [
    {
      id: 'ODIN-SYS-PKG_CORE',
      nuid: 'ODIN-SYS-PKG_CORE',
      version: 1,
      title: '@workspace/core',
      sig: 'SYS',
      type: 'SYS',
      tags: ['self-vault-auto', 'package'],
      content: 'Pure deterministic cognitive engine settlement.',
      fields: { summary: 'Core package' },
    },
    {
      id: 'ODIN-DOC-GUIDE',
      nuid: 'ODIN-DOC-GUIDE',
      version: 1,
      title: 'docs/AGENT_SETUP.md — ODIN Agent Setup Guide',
      sig: 'DOC',
      type: 'DOC',
      tags: ['self-vault-auto'],
      content: 'Character profile setup instructions for agents in the local village.',
      fields: { file_path: 'docs/AGENT_SETUP.md', summary: 'Setup guide' },
    },
    {
      id: 'ODIN-TEC-SYM_ACT',
      nuid: 'ODIN-TEC-SYM_ACT',
      version: 1,
      title: 'ActionRegistry (packages/core/src/sim/actionRegistry.ts:224)',
      sig: 'TEC',
      type: 'TEC',
      tags: ['ast-ear', 'class'],
      content: 'class ActionRegistry chapter language settlement',
      fields: { file_path: 'packages/core/src/sim/actionRegistry.ts', symbol_kind: 'class', summary: 'class ActionRegistry' },
    },
    {
      id: 'ODIN-MOD-SRV',
      nuid: 'ODIN-MOD-SRV',
      version: 1,
      title: 'packages/mcp/src/server.ts',
      sig: 'MOD',
      type: 'MOD',
      tags: ['ast-ear', 'module'],
      content: 'Source module server.ts',
      fields: { file_path: 'packages/mcp/src/server.ts', summary: 'server module' },
    },
    {
      id: 'CONCEPT:linguistics.01',
      nuid: 'CONCEPT:linguistics.01',
      version: 1,
      title: 'Linguistics',
      sig: 'CPT',
      type: 'CPT',
      tags: ['concept'],
      content: 'Linguistics is the scientific study of human language and dialect.',
      fields: { summary: 'Scientific study of human language and dialect.' },
    },
  ];

  const report = reconcileCanon({ cards, links: [], lexicon });
  const badResigs = report.proposals.filter(
    (p) => p.kind === 'reclassify_sig' && p.targetCardNuid !== 'CONCEPT:linguistics.01',
  );
  assert.deepEqual(badResigs, [], `Unexpected code/doc SIG reclassifications: ${JSON.stringify(badResigs)}`);
});

test('BugHunt #2: odin_mimir(set_boundary) enforces creator role, records undoable batchId, and scrubs semanticIndex', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const createRes = await callTool(mcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'QuartzCipherNote',
      sig: 'NOTE',
      summary: 'Unique zymurgy quartz cipher passphrase token.',
      content: 'Secret passphrase: quartz-zymurgy-7741',
    });
    assert.equal(createRes.result.structuredContent.ok, true);
    const nuid = createRes.result.structuredContent.nuid;

    // Non-creator writing-assistant must be blocked from mutating boundaries
    const denied = await callTool(mcp, 2, 'odin_mimir', {
      action: 'set_boundary',
      nuid,
      boundaryState: 'sealed',
      asObserver: 'assistant',
      asRole: 'writing-assistant',
    });
    assert.equal(denied.result.isError, true);
    assert.equal(denied.result.structuredContent.error, 'creator_only_boundary_mutation');
    assert.equal(session.getWorld().cards.get(nuid).boundary?.state ?? 'open', 'open');

    // Creator seal succeeds with undoable batchId and immediately scrubs semanticIndex
    const sealed = await callTool(mcp, 3, 'odin_mimir', {
      action: 'set_boundary',
      nuid,
      boundaryState: 'sealed',
      batchId: 'seal-batch-42',
    });
    assert.equal(sealed.result.structuredContent.ok, true);
    assert.equal(sealed.result.structuredContent.batchId, 'seal-batch-42');
    assert.equal(session.getWorld().cards.get(nuid).boundary?.state, 'sealed');

    const hitWhileSealed = session.getGeriFrekiIndex().search('zymurgy quartz cipher', 5);
    assert.equal(
      hitWhileSealed.some((h) => h.nuid === nuid),
      false,
      'Sealed card must be scrubbed from semanticIndex immediately',
    );

    // Undo cleanly reverts boundary state back to open
    const undone = await callTool(mcp, 4, 'odin_mimir', {
      action: 'undo',
      batchId: 'seal-batch-42',
    });
    assert.equal(undone.result.structuredContent.ok, true);
    assert.notEqual(session.getWorld().cards.get(nuid).boundary?.state, 'sealed');
  } finally {
    cleanup(tmpDir, session);
  }
});

test('BugHunt #3: odin_synthesis filters sealed whispers for non-creators and honors selectedNuids on small vaults', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    world.cards.set('PUB-1', {
      id: 'PUB-1',
      nuid: 'PUB-1',
      version: 1,
      title: 'PublicAlpha',
      sig: 'CPT',
      type: 'CPT',
      tags: ['concept'],
      content: 'Public alpha documentation.',
      fields: { summary: 'Public alpha' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('PUB-2', {
      id: 'PUB-2',
      nuid: 'PUB-2',
      version: 1,
      title: 'PublicBeta',
      sig: 'CPT',
      type: 'CPT',
      tags: ['concept'],
      content: 'Public beta documentation.',
      fields: { summary: 'Public beta' },
      boundary: { state: 'open', clearance: 'public' },
    });
    world.cards.set('SEC-1', {
      id: 'SEC-1',
      nuid: 'SEC-1',
      version: 1,
      title: 'ClassifiedReactor',
      sig: 'CPT',
      type: 'CPT',
      tags: ['secret'],
      content: 'Top secret reactor leak token.',
      fields: { summary: 'Classified' },
      boundary: { state: 'sealed', clearance: 'hidden' },
    });
    world.whispers.set('w-secret', {
      id: 'w-secret',
      message: 'ULTRA_SECRET_WHISPER_TOKEN regarding ClassifiedReactor',
      actor: 'yggdrasil',
      targetNuid: 'SEC-1',
      tick: 1,
      dismissed: false,
    });

    // Small vault (<=500 cards) honors selectedNuids filter
    const scoped = await callTool(mcp, 1, 'odin_synthesis', {
      action: 'reconcile_canon',
      selectedNuids: ['PUB-1'],
    });
    assert.equal(scoped.result.structuredContent.ok, true);
    assert.equal(scoped.result.structuredContent.scannedCardCount, 1);

    // Non-creator synthesize_ideas must never see secret whisper text
    const synthExt = await callTool(mcp, 2, 'odin_synthesis', {
      action: 'synthesize_ideas',
      asObserver: 'guest',
      asRole: 'external',
    });
    assert.equal(synthExt.result.structuredContent.ok, true);
    assert.equal(
      JSON.stringify(synthExt.result).includes('ULTRA_SECRET_WHISPER_TOKEN'),
      false,
      'Sealed whisper leaked into non-creator odin_synthesis output',
    );
  } finally {
    cleanup(tmpDir, session);
  }
});

test('BugHunt #4: odin://card/:ref/box returns null for non-creators on clearance=hidden cards', () => {
  const { tmpDir, session } = makeTempSession({ maxRole: 'external', defaultObserver: 'guest' });
  try {
    session.getWorld().cards.set('HID-1', {
      id: 'HID-1',
      nuid: 'HID-1',
      version: 1,
      title: 'HiddenBoxCard',
      sig: 'CPT',
      type: 'CPT',
      tags: [],
      content: 'Should not return empty text resource for hidden clearance.',
      fields: {},
      boundary: { state: 'open', clearance: 'hidden' },
    });
    const res = readOdinMcpResource(session, 'odin://card/HID-1/box', 'guest', 'external');
    assert.equal(res, null);
  } finally {
    cleanup(tmpDir, session);
  }
});

test('BugHunt #5: extractUserProfileUpdates ignores third-person "is a man/woman" statements', () => {
  assert.equal(
    extractUserProfileUpdates('Sherlock Holmes is a man who lived at Baker Street.'),
    null,
  );
  assert.equal(
    extractUserProfileUpdates('Ada Lovelace is a woman who pioneered computing.'),
    null,
  );
  const firstPerson = extractUserProfileUpdates("I'm a man and I build compilers.");
  assert.equal(firstPerson?.gender, 'man');
  assert.equal(firstPerson?.pronouns, 'he/him');
});

test('BugHunt #6: odin_valkyrie(tournament) preserves distinct candidateWrites branchName when title is omitted', async () => {
  const { tmpDir, session } = makeTempSession();
  const mcp = createOdinMcpServer(session);
  try {
    session.getWorld().cards.set('ODIN-MOD-TARGET_1', {
      id: 'ODIN-MOD-TARGET_1',
      nuid: 'ODIN-MOD-TARGET_1',
      version: 1,
      title: 'packages/mcp/src/gjallarhorn.ts',
      sig: 'MOD',
      type: 'MOD',
      tags: ['ast-ear'],
      content: 'Breaker board planner.',
      fields: { file_path: 'packages/mcp/src/gjallarhorn.ts' },
      boundary: { state: 'open', clearance: 'public' },
    });
    const res = await callTool(mcp, 1, 'odin_valkyrie', {
      action: 'tournament',
      background: false,
      focalEntity: 'ODIN-MOD-TARGET_1',
      goal: 'Pick best fanout reduction strategy',
      candidateWrites: [
        { branchName: 'split-observatory-server', summary: 'Split HTTP shell from testable routes' },
        { branchName: 'function-level-slicing', summary: 'Slice intra-file exports in AST-Ear' },
        { branchName: 'explicit-title-branch', title: 'Keep Strict Main Bus', summary: 'Retain strict hub escalation' },
      ],
    });
    assert.equal(res.result.structuredContent.ok, true);
    const ranked = res.result.structuredContent.tournament?.ranked ?? [];
    const predicates = ranked.map((r) => r.hypothesis.predicate);
    const claimTexts = ranked.map((r) => r.hypothesis.claimText);
    assert.ok(predicates.includes('split_observatory_server'), `Missing split_observatory_server in ${JSON.stringify(predicates)}`);
    assert.ok(predicates.includes('function_level_slicing'), `Missing function_level_slicing in ${JSON.stringify(predicates)}`);
    assert.ok(predicates.includes('explicit_title_branch'), `Missing explicit_title_branch in ${JSON.stringify(predicates)}`);
    assert.ok(claimTexts.includes('Split HTTP shell from testable routes'));
    assert.ok(claimTexts.includes('Slice intra-file exports in AST-Ear'));
    assert.ok(claimTexts.includes('Retain strict hub escalation'));
  } finally {
    cleanup(tmpDir, session);
  }
});
