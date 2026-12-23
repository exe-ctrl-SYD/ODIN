// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/auto-tag-evaluator.test.mjs | @lang: javascript | @theory: Deterministic Auto-Tagging & Inferred Provenance
// @intent: Verify pure deterministic auto-tag staging under card.fields.inferred_tags (never mutating card.tags), ingest autoTagMode 'staged'/'off', and sleep refresh/decay removal when triggers stop holding.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createEngine,
  createInMemoryStore,
  evaluateAutoTagsForCard,
  readInferredTagsFromCard,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Phase 1.1: evaluateAutoTagsForCard stages inferred:true metadata with provenance without mutating card.tags', () => {
  const card = {
    id: 'C-1',
    nuid: 'C-1',
    version: 1,
    title: 'Fix login timeout',
    sig: 'TSK',
    type: 'TSK',
    tags: ['human-owned'],
    content: 'Regression in session timeout; [TBD: confirm timeout threshold].',
    fields: {
      duration_minutes: 4,
      source_tier: 'rumor',
      tokens_used: 850,
      tokens_cap: 1000,
    },
  };

  const res = evaluateAutoTagsForCard({ card, links: [], currentTick: 12 });
  assert.equal(res.changed, true);
  assert.deepEqual(card.tags, ['human-owned'], 'card.tags must NEVER be mutated');
  const addedTags = res.added.map((t) => t.tag);
  for (const expected of ['#quick_hit', '#triage', '#rough_draft', '#blindspot', '#hearsay_only', '#quota_throttled']) {
    assert.ok(addedTags.includes(expected), `Expected inferred tag ${expected}, got ${JSON.stringify(addedTags)}`);
  }
  for (const entry of res.nextInferredTags) {
    assert.equal(entry.inferred, true);
    assert.ok(entry.ruleId.length > 0);
    assert.match(entry.triggerHash, /^[0-9a-f]{8}$/);
    assert.equal(entry.evaluatedAtTick, 12);
    assert.ok(entry.packId);
  }
  // Wave 2 opt-in rule (#flash_drill) must NOT fire under default Wave 1 packs
  const wave2Card = {
    ...card,
    fields: { mastery_level: 1 },
  };
  const w1 = evaluateAutoTagsForCard({ card: wave2Card, currentTick: 12 });
  assert.ok(!w1.nextInferredTags.some((t) => t.tag === '#flash_drill'));
  const w2 = evaluateAutoTagsForCard({ card: wave2Card, currentTick: 12, enabledPacks: ['wave2'] });
  assert.ok(w2.nextInferredTags.some((t) => t.tag === '#flash_drill'));
  assert.notEqual(w1.activePackDigest, w2.activePackDigest);

  // Re-evaluating unchanged card retains existing provenance with changed=false
  const cardWithInferred = { ...card, fields: { ...card.fields, inferred_tags: res.nextInferredTags } };
  const second = evaluateAutoTagsForCard({ card: cardWithInferred, links: [], currentTick: 99 });
  assert.equal(second.changed, false);
  assert.equal(second.added.length, 0);
  assert.equal(second.removed.length, 0);
  assert.equal(second.retained.length, res.nextInferredTags.length);
  assert.equal(second.retained[0].evaluatedAtTick, 12);
});

test('Phase 1.2: sleep cycle refreshes and automatically removes inferred tags when triggers stop holding', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'CARD-SLEEP-1',
      title: 'Quick Bug Note',
      sig: 'TSK',
      type: 'TSK',
      tags: ['sprint-7'],
      content: 'Regression seen on startup.',
      fields: {
        duration_minutes: 5,
        status: 'pending',
        source_doc: 'ops.md',
        confidence_milli: '600',
      },
    },
  });

  const step1 = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 20,
    enableCompactAndSeal: false,
    enableAutoTagRefresh: true,
  });
  assert.ok(step1.summary.inferredTagsAdded >= 3, `Expected inferred tags added, got ${step1.summary.inferredTagsAdded}`);
  const afterStep1 = engine.store.getWorld('default').cards.get('CARD-SLEEP-1');
  assert.deepEqual(afterStep1.tags, ['sprint-7'], 'card.tags must remain human-curated');
  const staged1 = readInferredTagsFromCard(afterStep1).map((t) => t.tag);
  assert.ok(staged1.includes('#quick_hit'));
  assert.ok(staged1.includes('#waiting_on'));
  assert.ok(staged1.includes('#triage'));

  // Remove trigger conditions (longer duration, resolved status, severity assigned)
  engine.commands.card.update({
    actor: 'creator:tester',
    mode: 'discovery',
    nuid: 'CARD-SLEEP-1',
    patch: {
      fields: {
        duration_minutes: 45,
        status: 'done',
        severity: 'low',
      },
    },
  });

  const step2 = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 20,
    enableCompactAndSeal: false,
    enableAutoTagRefresh: true,
  });
  assert.ok(step2.summary.inferredTagsRemoved >= 3, `Expected stale inferred tags removed, got ${step2.summary.inferredTagsRemoved}`);
  const afterStep2 = engine.store.getWorld('default').cards.get('CARD-SLEEP-1');
  assert.deepEqual(afterStep2.tags, ['sprint-7']);
  const staged2 = readInferredTagsFromCard(afterStep2).map((t) => t.tag);
  assert.ok(!staged2.includes('#quick_hit'));
  assert.ok(!staged2.includes('#waiting_on'));
  assert.ok(!staged2.includes('#triage'));
});

test('Phase 1.3: ingest attaches inferred_tags by default (staged) while keeping passage card.tags unchanged', async () => {
  const dir = makeTempDir('odin-autotag-ingest-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(session);
  try {
    const res = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'odin_yggdrasil',
        arguments: {
          action: 'ingest',
          sourceTitle: 'BugNote',
          prose: 'Stack trace observed during login. Follow-up is waiting for upstream patch. [TBD: owner]',
        },
      },
    });
    assert.equal(res.result.structuredContent.ok, true);
    const pNuid = res.result.structuredContent.passageNuids[0];
    const card = session.findVisibleCardByRef(pNuid, 'creator:tester', 'creator');
    assert.ok(card);
    assert.deepEqual(card.tags, ['yggdrasil-passage', 'yggdrasil-ingested']);
    const inferred = readInferredTagsFromCard(card).map((t) => t.tag);
    assert.ok(inferred.includes('#triage'));
    assert.ok(inferred.includes('#waiting_on'));
    assert.ok(inferred.includes('#blindspot'));
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Cleanup 1: sleep auto-tagging skips boundary-sealed/isolated/author-only cards and refreshes under default stage-review', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'CARD-SEALED-SLEEP',
      title: 'Sealed Bug',
      sig: 'TSK',
      type: 'TSK',
      tags: ['private'],
      boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
      content: 'Regression in secret path.',
      fields: { duration_minutes: 3, status: 'pending' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'CARD-ISOLATED-SLEEP',
      title: 'Isolated Bug',
      sig: 'TSK',
      type: 'TSK',
      tags: ['private'],
      boundary: { state: 'isolated', clearance: 'hidden', epistemicPermMilli: 0, causalPermMilli: 0 },
      content: 'Regression in isolated path.',
      fields: { duration_minutes: 3, status: 'pending' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'CARD-OPEN-STAGE',
      title: 'Open Quick Fix',
      sig: 'TSK',
      type: 'TSK',
      tags: ['sprint-8'],
      content: 'Regression on startup.',
      fields: { duration_minutes: 4, status: 'pending', source_doc: 'ops.md' },
    },
  });

  const hashBeforeStage = engine.queries.canonicalHash();

  // Default stage-review (commitPolicy omitted -> defaults to stage-review):
  // stages full refresh proposals without mutating world.cards or canonicalHash
  const step1 = runCoreSleepCycleStep({
    engine,
    maxActionsPerCycle: 20,
    enableCompactAndSeal: false,
    enableAutoTagRefresh: true,
  });
  assert.equal(step1.commitPolicy, 'stage-review');
  assert.equal(step1.appliedCount, 0, 'stage-review must not apply canon updates');
  assert.equal(engine.queries.canonicalHash(), hashBeforeStage, 'stage-review must preserve canonicalHash');
  assert.ok(!step1.proposals.some((p) => p.id.startsWith('autotag:CARD-SEALED-SLEEP:')));
  assert.ok(!step1.proposals.some((p) => p.id.startsWith('autotag:CARD-ISOLATED-SLEEP:')));
  assert.equal(readInferredTagsFromCard(engine.store.getWorld('default').cards.get('CARD-SEALED-SLEEP')).length, 0);
  assert.equal(readInferredTagsFromCard(engine.store.getWorld('default').cards.get('CARD-ISOLATED-SLEEP')).length, 0);

  const stageProp1 = step1.proposals.find((p) => p.id.startsWith('autotag:CARD-OPEN-STAGE:'));
  assert.ok(stageProp1, 'Expected staged autotag proposal for CARD-OPEN-STAGE');
  assert.equal(stageProp1.applied, false);
  assert.ok(stageProp1.detail.added.includes('#quick_hit'));
  assert.ok(stageProp1.detail.added.includes('#waiting_on'));
  assert.ok(stageProp1.detail.added.includes('#triage'));
  assert.ok(Array.isArray(stageProp1.detail.nextInferredTags));
  assert.ok(step1.summary.inferredTagsAdded >= 3);

  // Promote staged proposal via apply-approved through the undoable journal
  const apply1 = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'apply-approved',
    approvedProposalIds: [stageProp1.id],
    maxActionsPerCycle: 20,
    enableCompactAndSeal: false,
    enableAutoTagRefresh: true,
  });
  assert.ok(apply1.appliedCount >= 1);
  const openAfter1 = engine.store.getWorld('default').cards.get('CARD-OPEN-STAGE');
  assert.deepEqual(openAfter1.tags, ['sprint-8'], 'card.tags must stay strictly human-curated');
  const openTags1 = readInferredTagsFromCard(openAfter1).map((t) => t.tag);
  assert.ok(openTags1.includes('#quick_hit'));
  assert.ok(openTags1.includes('#waiting_on'));
  assert.ok(openTags1.includes('#triage'));

  // Decay under stage-review when trigger conditions stop holding
  engine.commands.card.update({
    actor: 'creator:tester',
    mode: 'discovery',
    nuid: 'CARD-OPEN-STAGE',
    patch: { fields: { duration_minutes: 60, status: 'done', severity: 'low' } },
  });
  const hashBeforeDecay = engine.queries.canonicalHash();
  const step2 = runCoreSleepCycleStep({
    engine,
    commitPolicy: 'stage-review',
    maxActionsPerCycle: 20,
    enableCompactAndSeal: false,
    enableAutoTagRefresh: true,
  });
  assert.equal(step2.appliedCount, 0);
  assert.equal(engine.queries.canonicalHash(), hashBeforeDecay, 'stage-review decay must preserve canonicalHash');
  assert.ok(step2.summary.inferredTagsRemoved >= 3);
  const stageProp2 = step2.proposals.find((p) => p.id.startsWith('autotag:CARD-OPEN-STAGE:'));
  assert.ok(stageProp2);
  assert.ok(stageProp2.detail.removed.includes('#quick_hit'));
  assert.ok(stageProp2.detail.removed.includes('#waiting_on'));
  assert.ok(stageProp2.detail.removed.includes('#triage'));

  // Approve decay proposal via apply-approved to drop stale inferred tags
  runCoreSleepCycleStep({
    engine,
    commitPolicy: 'apply-approved',
    approvedProposalIds: [stageProp2.id],
    maxActionsPerCycle: 20,
    enableCompactAndSeal: false,
    enableAutoTagRefresh: true,
  });
  const openTags2 = readInferredTagsFromCard(engine.store.getWorld('default').cards.get('CARD-OPEN-STAGE')).map((t) => t.tag);
  assert.ok(!openTags2.includes('#quick_hit'));
  assert.ok(!openTags2.includes('#waiting_on'));
  assert.ok(!openTags2.includes('#triage'));
});
