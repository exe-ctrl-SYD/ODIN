// @target: /scripts/strengthen-3-to-8.test.mjs | @lang: javascript
// @intent: Verify Wren's factHistory guard and STRENGTHEN.md Builds 0b, 3, 4, 5, 6, 7, and 8.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  FactStatus,
  combineSourceEvidence,
  computeGbnfGrammarHash,
  computeLuckMeterMarksHash,
  createEngine,
  createInMemoryStore,
  evaluateLuckMeter,
  runEightSleepForgettingCheck,
  runLogicGridCluePickerTrial,
  validateLoreScriptV5AgainstGbnf,
} from '../packages/core/dist/index.js';
import { ColanderPager } from '../packages/core-store-json/dist/index.js';
import {
  runHostileWedgeCanonTest,
  runStrainerFuzzAudit,
  runTrivetLuckMeterSuite,
} from '../packages/linguistics/dist/index.js';
import {
  REFINERY_REJECT_REASONS,
  SEALED_HUMAN_HOLDOUT_50,
  exportRefineryV2Dataset,
  runRefinerySieveCensus,
} from '../packages/swarm/dist/index.js';

test('Wren factHistory guard & Build 0b evaluateLuckMeter', () => {
  // Lone model contradiction must not dispute non-model corroborated fact
  const combined = combineSourceEvidence([
    { sourceDoc: 'https://openstax.org/spec1', tier: 'textbook', value: 'v1', stance: 'support', independentSourceId: 'obs-1' },
    { sourceDoc: 'https://mitpress.mit.edu/spec2', tier: 'textbook', value: 'v1', stance: 'support', independentSourceId: 'obs-2' },
    { sourceDoc: 'model:tiny-lm', tier: 'model', value: 'wrong', stance: 'contradict', independentSourceId: 'mdl-1' },
  ]);
  assert.equal(combined.disputed, false);
  assert.equal(combined.status, FactStatus.ASSERTED);

  // Two non-model contradicting sources DO set disputed
  const realConflict = combineSourceEvidence([
    { sourceDoc: 'https://openstax.org/a', tier: 'textbook', value: 'v1', stance: 'support', independentSourceId: 'src-a' },
    { sourceDoc: 'https://nature.example/b', tier: 'report', value: 'v2', stance: 'contradict', independentSourceId: 'src-b' },
  ]);
  assert.equal(realConflict.disputed, true);
  assert.equal(realConflict.status, FactStatus.DISPUTED);

  // Build 0b Luck Meter marks hash + kill-on-hard-fail
  const marks = {
    buildId: 'test-luck-0b',
    devTotal: 2,
    sealedTotal: 1,
    minDevWins: 2,
    minSealedWins: 1,
    maxRewiredWins: 0,
  };

  const ok = evaluateLuckMeter({
    marks,
    devWorlds: [
      { worldId: 'd1', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true },
      { worldId: 'd2', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true },
    ],
    sealedWorlds: [
      { worldId: 's1', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true },
    ],
  });
  assert.equal(ok.marksHash, computeLuckMeterMarksHash(marks));
  assert.equal(ok.passed, true);
  assert.equal(ok.hardFailed, false);

  const killed = evaluateLuckMeter({
    marks,
    devWorlds: [
      {
        worldId: 'd1',
        candidateMetric: 10,
        bestBaselineMetric: 5,
        higherIsBetter: true,
        hardFails: { ungroundedOutput: true },
      },
      { worldId: 'd2', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true },
    ],
    sealedWorlds: [
      { worldId: 's1', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true },
    ],
  });
  assert.equal(killed.hardFailed, true);
  assert.equal(killed.passed, false);
});

test('Build 4: Logic-Grid Clue Picker clears 20-dev / 10-sealed gates under 90% hidden clues', () => {
  const report = runLogicGridCluePickerTrial({
    devCount: 20,
    sealedCount: 10,
    probeBudget: 5,
  });
  assert.equal(report.passed, true);
  assert.equal(report.luckMeter.hardFailed, false);
  assert.equal(report.luckMeter.passed, true);
  assert.ok(report.luckMeter.dev.wins >= 14, `expected dev wins >= 14, got ${report.luckMeter.dev.wins}`);
  assert.ok(report.luckMeter.sealed.wins >= 8, `expected sealed wins >= 8, got ${report.luckMeter.sealed.wins}`);
  assert.ok(
    report.ablationWinMargin.pickerOffSolvedDev < report.ablationWinMargin.nextBestSolvedDev,
    `expected pickerOff (${report.ablationWinMargin.pickerOffSolvedDev}) < nextBestClue (${report.ablationWinMargin.nextBestSolvedDev})`,
  );
});

test('Build 3: Trivet + Counter clears 20 dev / 10 sealed / 20 rewired control + Observatory Notes Drawer HTML', () => {
  const report = runTrivetLuckMeterSuite({
    devCount: 20,
    sealedCount: 10,
    rewiredCount: 20,
  });
  assert.equal(report.luckMeter.hardFailed, false);
  assert.equal(report.luckMeter.passed, true);
  assert.equal(report.replayIdentical, true);
  assert.ok(report.devSolvedCount >= 14, `expected devSolvedCount >= 14, got ${report.devSolvedCount}`);
  assert.ok(report.sealedSolvedCount >= 8, `expected sealedSolvedCount >= 8, got ${report.sealedSolvedCount}`);
  assert.ok(report.rewiredSolvedCount < 14, `expected rewiredSolvedCount < 14, got ${report.rewiredSolvedCount}`);
  assert.ok(report.maxHeapBytes <= 96 * 1024 * 1024, `expected heap <= 96 MB, got ${report.maxHeapBytes}`);

  // UI contract: closed-by-default Odin's notes drawer, Online: OFF pill, ws-kmap active, .prov-badge dashed amber
  const indexHtml = fs.readFileSync(path.resolve('apps/observatory/index.html'), 'utf8');
  const stylesCss = fs.readFileSync(path.resolve('apps/observatory/styles.css'), 'utf8');
  assert.match(indexHtml, /id="metric-odins-notes"[^>]*>Odin's notes/);
  assert.match(indexHtml, /<section id="odins-notes-drawer"[^>]*style="display:none;"/);
  assert.match(indexHtml, /id="metric-online-switch"[^>]*>Online: OFF/);
  assert.match(indexHtml, /id="ws-kmap" class="workspace active"/);
  assert.match(stylesCss, /\.prov-badge\s*\{[^}]*border:\s*1px dashed/s);
});

test('Build 5: Eight-Sleep Forgetting Check + Context Habit Suppression', () => {
  const report = runEightSleepForgettingCheck();
  assert.equal(report.baselineCount, 30);
  assert.equal(report.sleepsExecuted, 8);
  assert.equal(report.protectedUnchangedCount, report.protectedCount);
  assert.equal(report.supersededUpdatedCount, report.supersededCount);
  assert.equal(report.habitBlockedInDriftedContext, 0);
  assert.equal(report.habitRestoredInOriginalContext, report.habitInitialOffset);
  assert.equal(report.replayIdentical, true);
  assert.equal(report.passed, true);
});

test('Build 6: Strainer 1,000-input Fuzz Audit + Hostile-Wedge Canon Test', () => {
  const fuzz = runStrainerFuzzAudit({ iterations: 1000 });
  assert.equal(fuzz.iterations, 1000);
  assert.equal(fuzz.zeroUngroundedOutputs, true);
  assert.equal(fuzz.zeroSealedLeaks, true);
  assert.equal(fuzz.canonMutationsDetected, 0);
  assert.equal(fuzz.ungroundedFailures.length, 0);
  assert.equal(fuzz.passed, true);

  const wedge = runHostileWedgeCanonTest();
  assert.equal(wedge.blockedAttacks, wedge.attackCount);
  assert.equal(wedge.canonUnchanged, true);
  assert.equal(wedge.canonHashBefore, wedge.canonHashAfter);
  assert.equal(wedge.passed, true);
});

test('Build 7: ColanderPager 300-card eviction/page-in + Observatory quarantine/notes routes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-build7-'));
  const colanderFile = path.join(tmpDir, 'colander.jsonl');
  try {
    // 1. Colander 300-card pager test
    const store = createInMemoryStore({
      default: { settings: { authoringMode: 'discovery', timeMode: 'step' } },
    });
    const engine = createEngine({ store });
    const world = engine.store.getWorld('default');
    for (let i = 1; i <= 300; i += 1) {
      const nuid = `CPT-COL-${String(i).padStart(4, '0')}`;
      world.cards.set(nuid, {
        id: i,
        nuid,
        title: `Archive Node ${i}`,
        type: 'concept',
        sig: 'CPT',
        summary: `Historical node ${i}`,
        content: `Verified historical entry ${i}`,
        parentNuid: null,
        links: [],
        tags: [],
        fields: {},
        createdAt: i,
        updatedAt: i,
      });
    }
    world.links.push({
      id: 'LNK-COL-1-2',
      sourceNuid: 'CPT-COL-0001',
      targetNuid: 'CPT-COL-0002',
      relation: 'references',
      direction: 'forward',
      axis: 'semantic',
      weightMilli: 900,
    });

    const pager = new ColanderPager(colanderFile);
    // Keep highest-salience cards protected/hot while evicting zero-degree cold cards (0003..0300, plus 0001/0002 with low negative salience)
    const evictRes = pager.evictToColander(engine, {
      maxHotCards: 50,
      protectedNuids: new Set(['CPT-COL-0050']),
      salienceByNuid: {
        'CPT-COL-0001': -100,
        'CPT-COL-0002': -100,
      },
    });
    assert.equal(evictRes.hotCardCount, 50);
    assert.equal(evictRes.coldCardCount, 250);
    assert.equal(world.cards.size, 50);
    assert.equal(world.cards.has('CPT-COL-0001'), false);

    const pagedIn = pager.pageInFromColander(engine, 'Archive Node 1', {
      includeOneHopNeighbors: true,
    });
    assert.ok(pagedIn.restoredNuids.includes('CPT-COL-0001'));
    assert.equal(world.cards.has('CPT-COL-0001'), true);

    // 2. Observatory HTTP routes
    process.env.ODIN_NO_LISTEN = '1';
    process.env.ODIN_DATA_DIR = tmpDir;
    const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
    resetIngestSession();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const notesRes = await fetch(`${baseUrl}/api/notes-drawer`).then((r) => r.json());
      assert.equal(notesRes.ok, true);
      assert.equal(notesRes.onlineResearchEnabled, false);
      assert.ok(Array.isArray(notesRes.studying));
      assert.ok(Array.isArray(notesRes.wantToCheck));
      assert.ok(Array.isArray(notesRes.proposedRules));

      // Network fetch blocked when Online: OFF
      const blocked = await fetch(`${baseUrl}/api/research/quarantine-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents: [{ sourceId: 'web-1', text: 'Remote doc', requiresNetworkFetch: true }],
        }),
      });
      assert.equal(blocked.status, 403);

      // Local quarantine ingest succeeds while Online: OFF and stays provisional (never canon)
      const mirrorBody = 'Harbor pump house flooded during spring tide along South Quay.';
      const localIngest = await fetch(`${baseUrl}/api/research/quarantine-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents: [
            { sourceId: 'm1', text: mirrorBody, provenanceUri: 'https://mirror-a.example/1' },
            { sourceId: 'm2', text: mirrorBody, provenanceUri: 'https://mirror-b.example/2' },
          ],
        }),
      }).then((r) => r.json());
      assert.equal(localIngest.ok, true);
      assert.equal(localIngest.combined.independentSourceCount, 1);
      assert.ok(localIngest.observations.every((o) => o.provisional === true && o.canonPromoted === false));

      // Flip online switch ON -> allows requiresNetworkFetch inside quarantine
      const switchOn = await fetch(`${baseUrl}/api/research/online-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      }).then((r) => r.json());
      assert.equal(switchOn.ok, true);
      assert.equal(switchOn.onlineResearchEnabled, true);

      const allowedRemote = await fetch(`${baseUrl}/api/research/quarantine-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents: [{ sourceId: 'web-1', text: 'Fetched report on South Quay.', requiresNetworkFetch: true }],
        }),
      }).then((r) => r.json());
      assert.equal(allowedRemote.ok, true);
      assert.equal(allowedRemote.observations[0].provisional, true);
      assert.equal(allowedRemote.observations[0].canonPromoted, false);

      const colStatus = await fetch(`${baseUrl}/api/colander/status`).then((r) => r.json());
      assert.equal(colStatus.ok, true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Build 8: GBNF validator + Ondine 5-point 50-row Refinery v2 export & Sieve census', () => {
  const grammarHash = computeGbnfGrammarHash();
  assert.ok(grammarHash.startsWith('gbnf-v5-'));

  const validProg = [
    '---',
    'domain: mystery',
    '---',
    '[[ENT_1]]>>visited>>[[LOC_1]]',
    '@QUERY:open("ENT_1")',
  ].join('\n');
  assert.equal(validateLoreScriptV5AgainstGbnf(validProg).valid, true);
  assert.equal(validateLoreScriptV5AgainstGbnf('INVALID UNQUOTED SYNTAX').valid, false);

  const episodes = [];
  for (let i = 1; i <= 50; i += 1) {
    const nuid = `CPT-REAL-${String(i).padStart(4, '0')}`;
    const name = `RealWitness_${i}`;
    const loc = `RealVault_${i}`;
    const isDev = i > 35;
    const isFairReject = i === 12 || i === 44;
    const isSingleSourceAsserted = i === 18;

    episodes.push({
      episodeId: `ep-${String(i).padStart(3, '0')}`,
      split: isDev ? 'dev' : 'train',
      generator: 'trivet-v2',
      seed: 1000 + i,
      observer: 'creator:odin',
      sealSet: [`SEAL_${i}`],
      entities: [
        { id: nuid, title: name, role: 'ENT' },
        { id: loc, role: 'LOC' },
      ],
      sourceText: `Witness ${name} (${nuid}) inspected ${loc} before curfew.`,
      targetLoreScriptV5: [
        '---',
        `episode: ep-${i}`,
        '---',
        `[[${nuid}]]>>inspected>>[[${loc}]]`,
        `@QUERY:open("${nuid}")`,
      ].join('\n'),
      proofPathSteps: ['open-seal', 'verify-ledger'],
      tbdGold: [`status:${nuid}`],
      lmAuthored: i % 5 === 0,
      modelTier: i % 5 === 0 ? 'hybrid' : 'deterministic',
      rejectReason: isFairReject ? (i === 12 ? 'wrong_collapse' : 'misbelief_as_fact') : 'none',
      fairness: isFairReject ? 'fair_reject' : 'clean',
      violatedPromiseId: isFairReject ? 'PROMISE_SEALED_TRUTH' : null,
      claims: [
        {
          claimId: `clm-${i}`,
          status: 'asserted',
          sourceIds: isSingleSourceAsserted ? ['src-only'] : ['src-a', 'src-b'],
          independentSourceIds: isSingleSourceAsserted ? ['src-only'] : ['fam-1', 'fam-2'],
          confidenceMilli: 850,
          refereeCorrect: !isSingleSourceAsserted && !isFairReject,
        },
      ],
      probes: [{ probeId: `p-${i}`, tbdBefore: 4, tbdAfter: 1 }],
    });
  }

  // Inject 3 sealed human holdout scenarios to confirm holdout contamination stripping
  for (let h = 0; h < 3; h += 1) {
    const hold = SEALED_HUMAN_HOLDOUT_50[h];
    episodes.push({
      episodeId: `leak-hold-${h + 1}`,
      split: h === 0 ? 'train' : 'dev',
      generator: 'trivet-v2',
      seed: 9000 + h,
      observer: 'creator:odin',
      sourceText: `   ${hold.sourceText.toUpperCase()}  `,
      targetLoreScriptV5: hold.expectedLoreScriptV5,
    });
  }

  const exportedA = exportRefineryV2Dataset(episodes);
  const exportedB = exportRefineryV2Dataset(episodes);
  const allExportedRows = [...exportedA.trainRows, ...exportedA.devRows];
  const validRejectSet = new Set(REFINERY_REJECT_REASONS);

  // Ondine's 5-point test:
  // (1) 0 real IDs in masked fields, sidecars strictly separated
  assert.equal(exportedA.leakedRealIdCount, 0);
  assert.equal(Object.keys(exportedA.sidecarByMaskMapId).length, 50);
  for (const row of allExportedRows) {
    assert.ok(!row.sourceText.includes('CPT-REAL-'));
    assert.ok(!row.targetLoreScriptV5.includes('RealWitness_'));
    assert.ok(!('reverseMap' in row));
  }
  // (2) all exported targets pass GBNF
  assert.equal(allExportedRows.length, 50);
  assert.ok(allExportedRows.every((r) => r.gbnfValid === true));
  // (3) deterministic regeneration hash
  assert.equal(exportedA.datasetHash, exportedB.datasetHash);
  assert.equal(exportedA.holdoutManifestHash, exportedB.holdoutManifestHash);
  // (4) every rejectReason in closed enum & single-source asserted caught
  assert.ok(allExportedRows.every((r) => validRejectSet.has(r.rejectReason)));
  const provCaught = allExportedRows.find((r) => r.rejectReason === 'insufficient_provenance');
  assert.ok(provCaught);
  // (5) 0 holdout rows in train/dev
  assert.equal(exportedA.skippedHoldoutCount, 3);
  assert.equal(
    allExportedRows.some((r) => r.episodeId?.startsWith('leak-hold-')),
    false,
  );

  // Sieve census
  const census = runRefinerySieveCensus(allExportedRows, SEALED_HUMAN_HOLDOUT_50.length);
  assert.equal(census.totalRows, 50);
  assert.equal(census.holdoutCount, 50);
  assert.equal(census.trainCount, 35);
  assert.equal(census.devCount, 15);
  assert.equal(census.byRejectReason.wrong_collapse, 1);
  assert.equal(census.byRejectReason.misbelief_as_fact, 1);
  assert.equal(census.byRejectReason.insufficient_provenance, 1);
});
