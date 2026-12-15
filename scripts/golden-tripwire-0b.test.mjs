// @target: /scripts/golden-tripwire-0b.test.mjs | @lang: javascript | @theory: Deterministic Build CanonicalHash Replay
// @intent: Build 0b (STRENGTHEN.md): permanent normalized-canon Golden-Run Tripwire & en-US / tr-TR cross-locale subprocess replay guard.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  FactStatus,
  compileLoreScriptProgram,
  compareCodeUnit,
  createBeliefLedger,
  createEngine,
  createInMemoryStore,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';
import {
  distillSwarmWaveLessonsToCore,
  getValkyrieScopeLessons,
  runSpeculativeSwarm,
} from '../packages/swarm/dist/index.js';

// Pinned golden hash verified across en-US and tr-TR locales; fail-closed tripwire if canon serialization drifts.
const PINNED_GOLDEN_0B_CANON_HASH = '893670ab3dcac7263a59a78943bf90e801b8cd97ddc80512208cf63057f1cd28';

function runGoldenTripwireWorkload() {
  const store = createInMemoryStore({
    default: { settings: { authoringMode: 'discovery', timeMode: 'step' } },
  });
  const engine = createEngine({ store });
  const ledger = createBeliefLedger();

  const cards = [
    {
      nuid: 'ODIN-CPT-IST01-FE-SYD',
      title: 'Istanbul_Inspection_Item',
      sig: 'CPT',
      type: 'CPT',
      content: 'Primary intake valve check with Turkish capital dotted/dotless casing edge cases.',
      fields: { status: 'provisional', source_tier: 'report', source_doc: 'https://reports.org/a' },
    },
    {
      nuid: 'ODIN-CPT-II02-FE-SYD',
      title: 'II_Bridge_Valve',
      sig: 'CPT',
      type: 'CPT',
      content: 'Bridge valve feeding reservoir line B.',
      fields: { status: 'provisional', source_tier: 'textbook', source_doc: 'https://openstax.org/b' },
    },
    {
      nuid: 'ODIN-CPT-ITM03-FE-SYD',
      title: 'item_relay',
      sig: 'CPT',
      type: 'CPT',
      content: 'Lowercase item relay sensor.',
      fields: { status: 'asserted', source_tier: 'peer-reviewed', source_doc: 'https://nature.com/c' },
    },
    {
      nuid: 'ODIN-CPT-BBB04-FE-SYD',
      title: 'B_Busbar',
      sig: 'CPT',
      type: 'CPT',
      content: 'Main busbar tie point.',
      fields: { status: 'tbd', status_note: '[TBD] awaiting physical probe' },
    },
  ];

  for (const card of cards) {
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card,
    });
  }

  engine.commands.link.create({
    actor: 'creator:odin',
    mode: 'discovery',
    link: {
      id: 'lnk-0b-1',
      sourceNuid: 'ODIN-CPT-IST01-FE-SYD',
      targetNuid: 'ODIN-CPT-II02-FE-SYD',
      relationshipType: 'feeds',
      isBidirectional: false,
      direction: 'forward',
      axis: 'causal',
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    mode: 'discovery',
    link: {
      id: 'lnk-0b-2',
      sourceNuid: 'ODIN-CPT-II02-FE-SYD',
      targetNuid: 'ODIN-CPT-BBB04-FE-SYD',
      relationshipType: 'monitors',
      isBidirectional: true,
      direction: 'bidirectional',
      axis: 'spatial',
    },
  });

  // Compile malformed-UID block (must fail closed) vs valid read-only LoreScript v5 query
  const badCompile = compileLoreScriptProgram('@CHA:[Mal] (|uid: "BAD-UID"|)');
  const goodCompile = compileLoreScriptProgram('---\nlorescript: "5.0"\n---\n@QUERY:bfs("ODIN-CPT-IST01-FE-SYD", 2)');

  // BeliefLedger observations & Sleep consolidation
  ledger.recordObservation({
    entity: 'Istanbul_Inspection_Item',
    key: 'identity',
    value: 'Istanbul_Inspection_Item',
    confidenceMilli: 900,
    status: FactStatus.PROVISIONAL,
    sourceDoc: 'https://openstax.org/valve-spec',
    sourceTier: 'textbook',
    independentSourceId: 'fam-openstax-1',
    spanStart: 0,
    spanEnd: 24,
  });
  ledger.recordObservation({
    entity: 'Istanbul_Inspection_Item',
    key: 'identity',
    value: 'Istanbul_Inspection_Item',
    confidenceMilli: 900,
    status: FactStatus.PROVISIONAL,
    sourceDoc: 'https://mitpress.mit.edu/valve-manual',
    sourceTier: 'textbook',
    independentSourceId: 'fam-mitpress-2',
    spanStart: 0,
    spanEnd: 24,
  });

  const sleepRes = runCoreSleepCycleStep({
    engine,
    beliefLedger: ledger,
    cycleNumber: 1,
    commitPolicy: 'auto-high-confidence',
  });

  const canonHashPreSwarm = engine.queries.canonicalHash();
  const swarmRes = runSpeculativeSwarm(engine, {
    focalNuid: 'ODIN-CPT-IST01-FE-SYD',
    seed: 77,
    strategies: [
      {
        branchId: 'eir-0b',
        name: 'Eir Safe Diagnostic',
        actor: 'valkyrie:eir',
        driveWeights: { safety: 900 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [{ targetNuid: 'ODIN-CPT-IST01-FE-SYD', fields: { diagnostic: 'checked' } }],
        constraints: { forbiddenFields: ['status'], riskScore: 10, targetRiskCeiling: 60 },
      },
    ],
  });
  const distilled = distillSwarmWaveLessonsToCore(engine, swarmRes, {
    scopeRootNuid: 'ODIN-CPT-IST01-FE-SYD',
    waveIndex: 1,
  });
  const scopeLessonsCount = getValkyrieScopeLessons(engine, 'ODIN-CPT-IST01-FE-SYD').length;
  const canonHashPostSwarm = engine.queries.canonicalHash();

  const world = engine.store.getWorld('default');
  const sortedTitles = Array.from(world.cards.values())
    .map((c) => c.title)
    .sort(compareCodeUnit);
  const canonSnapshotJson = JSON.stringify({
    cardCount: world.cards.size,
    linkCount: world.links.length,
    sortedTitles,
    istStatus: world.cards.get('ODIN-CPT-IST01-FE-SYD')?.fields?.status ?? null,
    scopeLessonsCount,
  });

  return {
    badCompileOk: badCompile.ok,
    goodCompileOk: goodCompile.ok,
    sleepOk: sleepRes.ok,
    distilledCount: distilled.totalPersisted,
    canonHashPreSwarm,
    canonHashPostSwarm,
    canonSnapshotJson,
  };
}

if (process.env.ODIN_GOLDEN_0B_EMIT === '1') {
  process.stdout.write(JSON.stringify(runGoldenTripwireWorkload()));
  process.exit(0);
}

test('Build 0b Golden-Run Tripwire & en-US / tr-TR cross-locale subprocess replay match deterministically', () => {
  const scriptPath = fileURLToPath(import.meta.url);
  const enOut = JSON.parse(
    execFileSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        LC_ALL: 'en_US.UTF-8',
        LANG: 'en_US.UTF-8',
        ODIN_GOLDEN_0B_EMIT: '1',
      },
    }),
  );
  const trOut = JSON.parse(
    execFileSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        LC_ALL: 'tr_TR.UTF-8',
        LANG: 'tr_TR.UTF-8',
        ODIN_GOLDEN_0B_EMIT: '1',
      },
    }),
  );

  assert.equal(enOut.badCompileOk, false);
  assert.equal(enOut.goodCompileOk, true);
  assert.equal(enOut.sleepOk, true);
  assert.equal(enOut.canonHashPreSwarm, enOut.canonHashPostSwarm);
  assert.equal(enOut.canonHashPostSwarm, trOut.canonHashPostSwarm);
  assert.equal(enOut.canonSnapshotJson, trOut.canonSnapshotJson);
  assert.equal(
    enOut.canonHashPostSwarm,
    PINNED_GOLDEN_0B_CANON_HASH,
    `Golden 0b canonicalHash drifted! Expected ${PINNED_GOLDEN_0B_CANON_HASH}, got ${enOut.canonHashPostSwarm}`,
  );
});
