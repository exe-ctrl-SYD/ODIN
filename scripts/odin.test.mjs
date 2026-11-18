// @target: /scripts/odin.test.mjs [new file] | @lang: javascript | @theory: Computability Theory & Information Theory
// @intent: Verify Odin Textacy ingestion & compression, SplitMix64 Tracery determinism, Huginn secrecy, loopback guardrails, speculative sub-agent branching, cherry-pick merging, and single-batch undo.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createEngine,
  createInMemoryStore,
} from '../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  computeCompressionMetrics,
  expandTraceryGrammar,
  generateGroundedOrLoopback,
  isLoopbackEndpoint,
  synthesizeGroundedResponse,
} from '../packages/linguistics/dist/index.js';
import {
  cherryPickBranchToCanon,
  runSpeculativeSwarm,
} from '../packages/swarm/dist/index.js';

test('Odin 1: Textacy NLP ingestion classifies Sigils and compresses verbose prose into dense LoreScript / @LORE_CONTEXT', () => {
  const verboseOpsIncident =
    'During the early morning maintenance window at approximately 02:14 UTC on Tuesday, Production Database Cluster Alpha began experiencing progressively severe replication lag across multiple secondary read replicas, ' +
    'while Traffic Router automated health-check logic shifted incoming customer webhook traffic over toward Standby Cluster Beta in an effort to prevent lost requests. ' +
    'At the exact same moment, Security Auditor flagged an expired TLS certificate sitting on Edge Gateway North that had quietly blocked automated health probes across three separate availability zones, ' +
    'prompting Lead Engineer Reyes to issue a mandatory order requiring full snapshot verification before promoting Standby Cluster Beta so billing transactions cannot drop or corrupt during failover.';

  const analysis = analyzeProseWithTextacy(verboseOpsIncident);
  assert.ok(analysis.entities.length >= 2);
  assert.ok(analysis.svoTriples.length >= 1);
  assert.ok(analysis.loreScriptContext.includes('@'));

  const metrics = computeCompressionMetrics(
    verboseOpsIncident,
    `@LORE_CONTEXT 1\n@NODE {"id":"ODIN-CHA-INCOPS-FE-SYD","type":"CHA","label":"Reyes","canonicalFacts":{"role":"Lead Engineer"},"tags":["ops"],"utilities":{}}`,
    analysis.loreScriptContext,
  );
  assert.ok(metrics.rawTokens > metrics.loreContextTokens);
  assert.ok(metrics.tokenSavingsPct > 20, `Expected >20% token reduction, got ${metrics.tokenSavingsPct}%`);
});

test('Odin 2: SplitMix64 Tracery is deterministic, respects Huginn secrecy, and blocks non-loopback endpoints', async () => {
  const grammar = {
    opener: ['Odin', 'Coordinator'],
    verb: ['resolved', 'verified', 'synchronized'],
    origin: '#opener# #verb# #target.a# with #branch_id#.',
  };
  const runA = expandTraceryGrammar(grammar, 'origin', 42, { target: 'outage', branch_id: 'gamma' });
  const runB = expandTraceryGrammar(grammar, 'origin', 42, { target: 'outage', branch_id: 'gamma' });
  assert.equal(runA.text, runB.text);
  assert.ok(runA.text.includes('an outage'));

  // Huginn secrecy check: secret field masked out of @LORE_CONTEXT never leaks into Tracery prose
  const store = createInMemoryStore();
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-VALENC-FE-SYD',
      title: 'Vaelen',
      sig: 'CHA',
      fields: {
        cha_role: 'Bridge Warden',
        cha_secret_key: 'TOP_SECRET_CIPHER_999',
      },
      fieldMeta: {
        cha_secret_key: { visibility: 'hidden', self: 'unaware' },
      },
    },
  });
  engine.commands.knowledge.assert({
    actor: 'creator:odin',
    event: {
      id: 'k-obs-1',
      kind: 'observed',
      observerNuid: 'agent:ops-gamma',
      subjectNuid: 'ODIN-CHA-VALENC-FE-SYD',
      revealedVisibility: 'public',
    },
  });

  const filteredCtx = engine.queries.context.loreContext({
    focalNuid: 'ODIN-CHA-VALENC-FE-SYD',
    observer: 'agent:ops-gamma',
    role: 'npc-agent',
  });
  assert.equal(filteredCtx.allowed, true);
  assert.ok(!filteredCtx.text.includes('TOP_SECRET_CIPHER_999'));

  const synth = synthesizeGroundedResponse({
    seed: 42,
    loreContextText: filteredCtx.text,
    planSteps: ['avoid', 'seek'],
    branchId: 'gamma',
    branchScore: 95,
  });
  assert.ok(!synth.text.includes('TOP_SECRET_CIPHER_999'));
  assert.ok(synth.text.includes('avoid -> seek'));

  // Loopback air-gap check
  assert.equal(isLoopbackEndpoint('http://127.0.0.1:11434/api/generate'), true);
  assert.equal(isLoopbackEndpoint('http://localhost:11434/api/generate'), true);
  assert.equal(isLoopbackEndpoint('https://api.openai.com/v1/chat/completions'), false);

  const remoteBlocked = await generateGroundedOrLoopback({
    seed: 42,
    loreContextText: filteredCtx.text,
    planSteps: ['avoid'],
    useLoopbackModel: true,
    endpointUrl: 'https://example.com/v1/generate',
  });
  assert.equal(remoteBlocked.mode, 'offline-tracery');
  assert.match(remoteBlocked.fallbackReason ?? '', /Blocked non-loopback endpoint/i);
});

test('Odin 3: Speculative 3-branch swarm protects canon hash, cherry-picks winner + adapts weights, and undoes cleanly', () => {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const mainEngine = createEngine({ store });
  mainEngine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-INCOPS-FE-SYD',
      title: 'Odin Ops Coordinator',
      sig: 'CHA',
      fields: {
        cha_role: 'Incident Coordinator',
        odin_drive_weights_json: JSON.stringify({ safety: 500, curiosity: 500 }),
        cha_secret_vault_key: 'PROD_KEY_UNTOUCHED',
      },
      fieldMeta: {
        cha_secret_vault_key: { visibility: 'hidden', self: 'unaware' },
      },
    },
  });

  const canonBefore = mainEngine.queries.canonicalHash();

  const swarm = runSpeculativeSwarm(mainEngine, {
    focalNuid: 'ODIN-CHA-INCOPS-FE-SYD',
    seed: 42,
    strategies: [
      {
        branchId: 'alpha-reckless',
        name: 'Branch Alpha',
        actor: 'agent:alpha',
        driveWeights: { safety: 100, curiosity: 300 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: { cha_secret_vault_key: 'EXPOSED_BY_ALPHA', cha_remediation_mode: 'force' },
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_vault_key'], riskScore: 90, targetRiskCeiling: 40 },
      },
      {
        branchId: 'beta-hold',
        name: 'Branch Beta',
        actor: 'agent:beta',
        driveWeights: { safety: 700, curiosity: 300 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: { cha_remediation_mode: 'manual_hold' },
          },
        ],
        constraints: { riskScore: 35, targetRiskCeiling: 40 },
      },
      {
        branchId: 'gamma-verified',
        name: 'Branch Gamma',
        actor: 'agent:gamma',
        driveWeights: { safety: 950, curiosity: 820 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: {
              cha_remediation_mode: 'blue_green_failover',
              cha_rollback_snapshot: 'snap_0214',
            },
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_vault_key'], riskScore: 5, targetRiskCeiling: 40 },
      },
    ],
  });

  // Zero mutation to main canon during speculative exploration
  assert.equal(swarm.mainCanonHashBefore, canonBefore);
  assert.equal(swarm.mainCanonHashAfter, canonBefore);
  assert.equal(mainEngine.queries.canonicalHash(), canonBefore);

  const alpha = swarm.branches.find((b) => b.branchId === 'alpha-reckless');
  const gamma = swarm.branches.find((b) => b.branchId === 'gamma-verified');
  assert.equal(alpha?.score.verdict, 'failed');
  assert.equal(gamma?.score.verdict, 'overwhelming_success');
  assert.equal(swarm.winner?.branchId, 'gamma-verified');
  assert.equal(swarm.recommendAutoCherryPick, true);

  // Cherry-pick winner + adapt core weights into mainEngine under one batchId
  const pick = cherryPickBranchToCanon(mainEngine, swarm.winner, {
    actor: 'creator:odin',
    adaptCoreParameters: true,
  });
  assert.equal(pick.ok, true);
  assert.equal(pick.adaptedParameters, true);
  assert.notEqual(mainEngine.queries.canonicalHash(), canonBefore);

  const updated = mainEngine.queries.card.get({
    nuid: 'ODIN-CHA-INCOPS-FE-SYD',
    observer: 'creator:odin',
    role: 'creator',
  });
  assert.equal(updated?.fields.cha_remediation_mode, 'blue_green_failover');
  assert.equal(updated?.fields.odin_winning_branch, 'gamma-verified');
  assert.equal(updated?.fields.cha_secret_vault_key, 'PROD_KEY_UNTOUCHED');

  // Single-batch undo restores exact pre-merge canonicalHash()
  const undone = mainEngine.commands.change.undo({
    actor: 'creator:odin',
    targetId: pick.batchId,
    cascade: true,
  });
  assert.equal(undone.ok, true);
  assert.equal(mainEngine.queries.canonicalHash(), canonBefore);
});
