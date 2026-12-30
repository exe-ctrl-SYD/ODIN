// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/valkyrie-scoped-fingerprint.test.mjs | @lang: javascript | @theory: Speculative Branching & Scoped Canon Guards
// @intent: Verify Valkyrie scoped fingerprints ignore out-of-scope edits, cherry-pick refuses in-scope main mutations, and reuse the forkSpeculativeBranch structural walk.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createEngine, createInMemoryStore } from '../packages/core/dist/index.js';
import {
  cherryPickBranchToCanon,
  collectForkScopeNuids,
  deploySubAgent,
  forkSpeculativeBranch,
  runValkyrieFork,
  VALKYRIE_ROSTER,
} from '../packages/swarm/dist/index.js';

function seedScopedWorld() {
  const engine = createEngine({ store: createInMemoryStore() });
  const create = (nuid, title, parentPlaceNuid) =>
    engine.commands.card.create({
      actor: 'creator:syd',
      card: {
        nuid,
        title,
        sig: 'SYS',
        fields: { status: 'initial' },
        ...(parentPlaceNuid ? { parentPlaceNuid } : {}),
      },
    });
  create('SCOPE-ROOT', 'Scope Root');
  create('INSIDE-CHILD', 'Inside Child', 'SCOPE-ROOT');
  create('OUTSIDE-NODE', 'Outside Node');
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'l-scope-child',
      sourceNuid: 'SCOPE-ROOT',
      targetNuid: 'INSIDE-CHILD',
      relationshipType: 'contains',
      axis: 'spatial',
      direction: 'forward',
    },
  });
  return engine;
}

function scopedFingerprint(engine, scopeRootNuid) {
  const world = engine.store.getWorld('default');
  const eligible = new Map();
  for (const card of world.cards.values()) {
    if (!card.deleted) eligible.set(card.nuid, card);
  }
  const scopeNuids = collectForkScopeNuids(eligible, world.links, scopeRootNuid);
  return engine.queries.canonicalHash({ worldId: 'default', scopeNuids: Array.from(scopeNuids) });
}

test('scoped fingerprint changes inside the scope and ignores outside cards', () => {
  const engine = seedScopedWorld();
  const world = engine.store.getWorld('default');
  const eligible = new Map();
  for (const card of world.cards.values()) eligible.set(card.nuid, card);
  const scope = collectForkScopeNuids(eligible, world.links, 'SCOPE-ROOT');
  assert.equal(scope.has('SCOPE-ROOT'), true);
  assert.equal(scope.has('INSIDE-CHILD'), true);
  assert.equal(scope.has('OUTSIDE-NODE'), false);

  const fork = forkSpeculativeBranch(engine, { scopeRootNuid: 'SCOPE-ROOT' });
  const forkWorld = fork.store.getWorld('default');
  assert.equal(forkWorld.cards.has('INSIDE-CHILD'), true);
  assert.equal(forkWorld.cards.has('OUTSIDE-NODE'), false);

  const before = scopedFingerprint(engine, 'SCOPE-ROOT');
  engine.commands.card.updateFields({
    actor: 'creator:syd',
    nuid: 'OUTSIDE-NODE',
    fields: { status: 'changed-outside' },
    mode: 'discovery',
  });
  assert.equal(scopedFingerprint(engine, 'SCOPE-ROOT'), before);

  engine.commands.card.updateFields({
    actor: 'creator:syd',
    nuid: 'INSIDE-CHILD',
    fields: { status: 'changed-inside' },
    mode: 'discovery',
  });
  assert.notEqual(scopedFingerprint(engine, 'SCOPE-ROOT'), before);
});

test('cherry-pick refuses when main changed inside the Valkyrie scope', () => {
  const engine = seedScopedWorld();
  const expected = scopedFingerprint(engine, 'SCOPE-ROOT');
  const branch = deploySubAgent(engine, {
    focalNuid: 'SCOPE-ROOT',
    scopeRootNuid: 'SCOPE-ROOT',
    strategy: {
      branchId: 'skuld-scope',
      name: 'Skuld Scope',
      actor: VALKYRIE_ROSTER.skuld.actorId,
      driveWeights: { curiosity: 1 },
      facts: {},
      constraints: { requirePlanSuccess: false },
      candidateWrites: [{ targetNuid: 'INSIDE-CHILD', fields: { status: 'fork-write' } }],
    },
  });

  engine.commands.card.updateFields({
    actor: 'creator:syd',
    nuid: 'INSIDE-CHILD',
    fields: { status: 'main-changed' },
    mode: 'discovery',
  });

  const refused = cherryPickBranchToCanon(engine, branch, {
    scopeRootNuid: 'SCOPE-ROOT',
    expectedCanonHash: expected,
  });
  assert.equal(refused.ok, false);
  assert.equal(engine.store.getWorld('default').cards.get('INSIDE-CHILD').fields.status, 'main-changed');

  const forkEngine = seedScopedWorld();
  const forkRes = runValkyrieFork(forkEngine, {
    forkId: 'scope-conflict-1',
    focalNuid: 'SCOPE-ROOT',
    scopeRootNuid: 'SCOPE-ROOT',
    goalSummary: 'Promote only if scope is unchanged',
    maxRounds: 1,
    planRound: () => {
      forkEngine.commands.card.updateFields({
        actor: 'creator:syd',
        nuid: 'INSIDE-CHILD',
        fields: { status: 'concurrent-main' },
        mode: 'discovery',
      });
      return {
        strategies: [
          {
            branchId: 'eir-scope',
            name: 'Eir Scope',
            actor: VALKYRIE_ROSTER.eir.actorId,
            driveWeights: { integrity: 1 },
            facts: {},
            constraints: { requirePlanSuccess: false },
            candidateWrites: [{ targetNuid: 'INSIDE-CHILD', fields: { status: 'fork-promoted' } }],
          },
        ],
      };
    },
  });
  assert.equal(forkRes.verdict, 'passed');
  assert.equal(forkRes.canonicalized?.ok, false);
  assert.equal(forkEngine.store.getWorld('default').cards.get('INSIDE-CHILD').fields.status, 'concurrent-main');
});
