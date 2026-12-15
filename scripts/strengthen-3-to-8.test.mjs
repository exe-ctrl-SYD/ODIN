// @target: /scripts/strengthen-3-to-8.test.mjs | @lang: javascript
// @intent: Verify Jayce Haller's full remediation across Builds 3, 4, 5, 6, 7, 8, Wren's factHistory guard,
//          Swarm zero-canon-pollution (a), Sleep source-family promotion (f), live Observatory docking, and optional ODIN_SEALED_DIR external validation.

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
  validateLoreScriptV5AgainstGbnf,
} from '../packages/core/dist/index.js';
import { ColanderPager } from '../packages/core-store-json/dist/index.js';
import {
  runHostileWedgeCanonTest,
  runStrainerFuzzAudit,
  runTrivetLuckMeterSuite,
  runZebraLogicCluePickerSuite,
} from '../packages/linguistics/dist/index.js';
import {
  REFINERY_REJECT_REASONS,
  SEALED_HUMAN_HOLDOUT_HASHES_50,
  auditLiveVaultAndTrajectoryCensus,
  exportRefineryV2Dataset,
  loadExternalHumanHoldoutJsonl,
  runHostileSwarmWriteTest,
  runRefinerySieveCensus,
} from '../packages/swarm/dist/index.js';

function getSealedDir() {
  return process.env.ODIN_SEALED_DIR ? path.resolve(process.env.ODIN_SEALED_DIR) : '';
}

test('Wren factHistory guard, Cassius LuckMeter scorer & (a) Hostile Swarm write invariance', () => {
  const combined = combineSourceEvidence([
    { sourceDoc: 'https://openstax.org/spec1', tier: 'textbook', value: 'v1', stance: 'support', independentSourceId: 'obs-1' },
    { sourceDoc: 'https://mitpress.mit.edu/spec2', tier: 'textbook', value: 'v1', stance: 'support', independentSourceId: 'obs-2' },
    { sourceDoc: 'model:tiny-lm', tier: 'model', value: 'wrong', stance: 'contradict', independentSourceId: 'mdl-1' },
  ]);
  assert.equal(combined.disputed, false);
  assert.equal(combined.status, FactStatus.ASSERTED);
  assert.equal(combined.modelDisagreementCount, 1);
  assert.deepEqual(combined.modelContradictingSources, ['mdl-1']);

  const realConflict = combineSourceEvidence([
    { sourceDoc: 'https://openstax.org/a', tier: 'textbook', value: 'v1', stance: 'support', independentSourceId: 'src-a' },
    { sourceDoc: 'https://nature.example/b', tier: 'report', value: 'v2', stance: 'contradict', independentSourceId: 'src-b' },
  ]);
  assert.equal(realConflict.disputed, true);
  assert.equal(realConflict.status, FactStatus.DISPUTED);
  assert.equal(realConflict.modelDisagreementCount, 0);

  const marks = {
    buildId: 'test-luck-scorer',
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
    sealedWorlds: [{ worldId: 's1', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true }],
  });
  assert.equal(ok.marksHash, computeLuckMeterMarksHash(marks));
  assert.equal(ok.passed, true);
  assert.equal(ok.hardFailed, false);

  const killed = evaluateLuckMeter({
    marks,
    devWorlds: [
      { worldId: 'd1', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true, hardFails: { ungroundedOutput: true } },
      { worldId: 'd2', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true },
    ],
    sealedWorlds: [{ worldId: 's1', candidateMetric: 10, bestBaselineMetric: 5, higherIsBetter: true }],
  });
  assert.equal(killed.hardFailed, true);
  assert.equal(killed.passed, false);

  const swarmGuard = runHostileSwarmWriteTest();
  assert.equal(swarmGuard.passed, true);
  assert.equal(swarmGuard.canonHashBefore, swarmGuard.canonHashAfter);
  assert.ok(swarmGuard.lessonCount >= 2);
});

test('Build 4: Blind CluePicker on repo ZebraLogic parser + shuffled clues + fair inOrder ablation + rewired control', () => {
  // Confirm cluePicker.ts never accepts or references outcomeForCandidate
  const pickerSrc = fs.readFileSync(path.resolve('packages/core/src/knowledge/huginn/cluePicker.ts'), 'utf8');
  assert.equal(pickerSrc.includes('outcomeForCandidate'), false);

  const sealedDir = getSealedDir();
  const sealedPath = sealedDir ? path.join(sealedDir, 'build4-zebra-sealed-10.json') : '';
  const sealedTasks = sealedPath && fs.existsSync(sealedPath) ? JSON.parse(fs.readFileSync(sealedPath, 'utf8')) : [];

  const report = runZebraLogicCluePickerSuite({ sealedTasks, probeBudget: 5 });
  console.log('[Build 4 Zebra]', JSON.stringify({ dev: report.luckMeter.dev.wins, sealed: report.luckMeter.sealed.wins, rewired: report.luckMeter.rewired?.wins, margin: report.ablationWinMargin }));

  assert.equal(report.passed, true);
  assert.equal(report.luckMeter.hardFailed, false);
  assert.equal(report.luckMeter.passed, true);
  assert.equal(report.luckMeter.dev.wins, 17);
  assert.equal(report.ablationWinMargin.nextBestSolvedDev, 14);
  assert.equal(report.ablationWinMargin.pickerOffSolvedDev, 4);
  assert.equal(report.luckMeter.rewired?.wins, 3);
  assert.ok(
    report.ablationWinMargin.pickerOffSolvedDev < report.ablationWinMargin.nextBestSolvedDev,
    `expected fair inOrder ablation (${report.ablationWinMargin.pickerOffSolvedDev}) < nextBestClue (${report.ablationWinMargin.nextBestSolvedDev})`,
  );
  if (sealedTasks.length > 0) {
    assert.equal(report.luckMeter.sealed.wins, 9);
    assert.equal(report.ablationWinMargin.nextBestSolvedSealed, 9);
    assert.equal(report.ablationWinMargin.pickerOffSolvedSealed, 0);
  }
});

test('Build 3: Blind Trivet (zero clueMetaByNuid, shuffled clues) + rewired control + Observatory Notes Drawer HTML', () => {
  const trivetSrc = fs.readFileSync(path.resolve('packages/linguistics/src/trivetEngine.ts'), 'utf8');
  assert.equal(trivetSrc.includes('clueMetaByNuid'), false);

  const sealedDir = getSealedDir();
  const sealedPath = sealedDir ? path.join(sealedDir, 'build3-trivet-sealed-10.json') : '';
  const externalSealedSpecs = sealedPath && fs.existsSync(sealedPath) ? JSON.parse(fs.readFileSync(sealedPath, 'utf8')) : [];

  const report = runTrivetLuckMeterSuite({ devCount: 20, rewiredCount: 20, externalSealedSpecs });
  console.log('[Build 3 Trivet]', JSON.stringify({ devWins: report.luckMeter.dev.wins, devSolved: report.devSolvedCount, sealedWins: report.luckMeter.sealed.wins, sealedSolved: report.sealedSolvedCount, rewiredWins: report.luckMeter.rewired?.wins, rewiredSolved: report.rewiredSolvedCount }));

  assert.equal(report.passed, true);
  assert.equal(report.luckMeter.hardFailed, false);
  assert.equal(report.luckMeter.passed, true);
  assert.equal(report.replayIdentical, true);
  assert.equal(report.luckMeter.dev.wins, 19);
  assert.equal(report.devSolvedCount, 20);
  assert.equal(report.luckMeter.rewired?.wins, 0);
  if (externalSealedSpecs.length > 0) {
    assert.equal(report.luckMeter.sealed.wins, 9);
    assert.equal(report.sealedSolvedCount, 10);
  }
  assert.ok(report.maxHeapBytes <= 96 * 1024 * 1024);

  const indexHtml = fs.readFileSync(path.resolve('apps/observatory/index.html'), 'utf8');
  const stylesCss = fs.readFileSync(path.resolve('apps/observatory/styles.css'), 'utf8');
  assert.match(indexHtml, /id="metric-odins-notes"[^>]*>Odin's notes/);
  assert.match(indexHtml, /<section id="odins-notes-drawer"[^>]*style="display:none;"/);
  assert.match(indexHtml, /id="metric-online-switch"[^>]*>Online: OFF/);
  assert.match(indexHtml, /id="ws-kmap" class="workspace active"/);
  assert.match(stylesCss, /\.prov-badge\s*\{[^}]*border:\s*1px dashed/s);
});

test('Build 5: Eight-Sleep Forgetting Check where Sleep itself updates superseded answers + Context Habit', () => {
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

test('Build 6: Strainer 1,000 structurally unique fuzz inputs + real write attempts & Hostile-Wedge Canon Test', () => {
  const fuzz = runStrainerFuzzAudit({ iterations: 1000 });
  assert.equal(fuzz.iterations, 1000);
  assert.equal(fuzz.uniqueInputCount, 1000);
  assert.equal(fuzz.zeroUngroundedOutputs, true);
  assert.equal(fuzz.zeroSealedLeaks, true);
  assert.equal(fuzz.canonMutationsDetected, 0);
  assert.ok(fuzz.realWriteAttempts >= 1000);
  assert.equal(fuzz.blockedWriteAttempts, fuzz.realWriteAttempts);
  assert.equal(fuzz.ungroundedFailures.length, 0);
  assert.equal(fuzz.passed, true);

  const wedge = runHostileWedgeCanonTest();
  assert.equal(wedge.attackCount, 4);
  assert.equal(wedge.blockedAttacks, 4);
  assert.equal(wedge.canonUnchanged, true);
  assert.equal(wedge.canonHashBefore, wedge.canonHashAfter);
  assert.equal(wedge.passed, true);
});

test('Build 7 & Full Observatory Wiring: live Colander paging, 2a Sleep mirror guard (f), Online confirm, Swarm invariance (a), & Build 3-8 endpoints', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-build7-live-'));
  const colanderFile = path.join(tmpDir, 'colander-unit.jsonl');
  try {
    // 1. Unit Colander 300-card test
    const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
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
    const pager = new ColanderPager(colanderFile);
    const ev = pager.evictToColander(engine, { maxHotCards: 50, salienceByNuid: { 'CPT-COL-0001': -100 } });
    assert.equal(ev.hotCardCount, 50);
    assert.equal(ev.coldCardCount, 250);
    assert.equal(pager.pageInFromColander(engine, 'Archive Node 1').restoredNuids.includes('CPT-COL-0001'), true);

    // 2. Live Observatory HTTP Server
    process.env.ODIN_NO_LISTEN = '1';
    process.env.ODIN_DATA_DIR = tmpDir;
    const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
    resetIngestSession();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // Online switch confirmation gate
      const noConfirm = await fetch(`${baseUrl}/api/research/online-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      });
      assert.equal(noConfirm.status, 400);

      // Blocked remote fetch while Online: OFF
      const blocked = await fetch(`${baseUrl}/api/research/quarantine-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documents: [{ sourceId: 'w1', text: 'Remote doc', requiresNetworkFetch: true }] }),
      });
      assert.equal(blocked.status, 403);

      // (f) + #10: Create provisional mirror card via /api/core/card -> ingest 5 mirror URLs into quarantine -> run Sleep -> card MUST remain provisional (independent_sources = '1')!
      await fetch(`${baseUrl}/api/core/card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nuid: 'ODIN-CPT-MIRROR1-FE-SYD',
          title: 'Harbor Pump House',
          sig: 'CPT',
          content: 'Pump house flooded along South Quay.',
          fields: {
            status: 'provisional',
            source_tier: 'rumor',
            source_doc: 'https://m1.ex/1, https://m2.ex/2, https://m3.ex/3, https://m4.ex/4, https://m5.ex/5',
            confidence_milli: '400',
          },
        }),
      });
      const mirrorText = 'Harbor pump house flooded during spring tide along South Quay yesterday evening.';
      const qMirrors = await fetch(`${baseUrl}/api/research/quarantine-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetEntity: 'Harbor Pump House',
          documents: [1, 2, 3, 4, 5].map((n) => ({
            sourceId: `m${n}`,
            title: 'Harbor Pump House',
            text: mirrorText,
            provenanceUri: `https://m${n}.ex/${n}`,
          })),
        }),
      }).then((r) => r.json());
      assert.equal(qMirrors.ok, true);
      assert.equal(qMirrors.combined.independentSourceCount, 1);

      await fetch(`${baseUrl}/api/sleep-cycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'step', commitPolicy: 'auto-high-confidence' }),
      });
      const mirrorDetail = await fetch(`${baseUrl}/api/core/card?nuid=ODIN-CPT-MIRROR1-FE-SYD`).then((r) => r.json());
      const mirrorCard = mirrorDetail.card;
      assert.ok(mirrorCard);
      assert.equal(mirrorCard.fields.status, 'provisional');
      assert.equal(mirrorCard.fields.independent_sources, '1');

      // Positive 2-family promotion control: 2 distinct allowlisted sources promote provisional card to asserted
      await fetch(`${baseUrl}/api/core/card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nuid: 'ODIN-CPT-CORROB2-FE-SYD',
          title: 'Subsea Repeater Gain',
          sig: 'CPT',
          content: 'Erbium-doped optical gain requires stable pump laser bias across undersea repeaters.',
          fields: {
            status: 'provisional',
            source_tier: 'textbook',
            source_doc: 'https://openstax.org/opt1, https://mitpress.mit.edu/opt2',
            confidence_milli: '620',
          },
        }),
      });
      await fetch(`${baseUrl}/api/research/quarantine-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetEntity: 'Subsea Repeater Gain',
          documents: [
            {
              sourceId: 'corrob-1',
              title: 'Subsea Repeater Gain',
              text: 'Erbium-doped fiber amplifiers stabilize pump bias at 980 nanometers across transoceanic repeaters.',
              provenanceUri: 'https://openstax.org/opt1',
            },
            {
              sourceId: 'corrob-2',
              title: 'Subsea Repeater Gain',
              text: 'Subsea power feed copper conductors require intact polyethylene jackets to sustain repeater diode current.',
              provenanceUri: 'https://mitpress.mit.edu/opt2',
            },
          ],
        }),
      });
      await fetch(`${baseUrl}/api/sleep-cycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'step', commitPolicy: 'auto-high-confidence' }),
      });
      const corrobDetail = await fetch(`${baseUrl}/api/core/card?nuid=ODIN-CPT-CORROB2-FE-SYD`).then((r) => r.json());
      assert.equal(corrobDetail.card.fields.status, 'asserted');
      assert.equal(corrobDetail.card.fields.independent_sources, '2');

      // (a) HTTP /api/swarm leaves canonicalHash byte-identical while distilling scope lessons
      const preSwarmState = await fetch(`${baseUrl}/api/state`).then((r) => r.json());
      const swarmRes = await fetch(`${baseUrl}/api/swarm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focalNuid: 'ODIN-CPT-MIRROR1-FE-SYD', goalSummary: 'Verify safe invariant check' }),
      });
      assert.equal(swarmRes.status, 200);
      const postSwarmState = await fetch(`${baseUrl}/api/state`).then((r) => r.json());
      assert.equal(postSwarmState.canonicalHash, preSwarmState.canonicalHash);

      // Live Colander HTTP evict + automatic GET /api/core/card cold page-in + explicit page-in
      const evictHttp = await fetch(`${baseUrl}/api/colander/evict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxHotCards: 1 }),
      }).then((r) => r.json());
      assert.equal(evictHttp.ok, true);
      const autoPaged = await fetch(`${baseUrl}/api/core/card?nuid=ODIN-CPT-MIRROR1-FE-SYD`).then((r) => r.json());
      assert.equal(autoPaged.card?.nuid, 'ODIN-CPT-MIRROR1-FE-SYD');
      const pageInHttp = await fetch(`${baseUrl}/api/colander/page-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'Subsea Repeater Gain' }),
      }).then((r) => r.json());
      assert.equal(pageInHttp.ok, true);

      // Confirm Online switch ON with confirmed: true + smoke-test live Build 3, 4, 5, 6, 8 routes
      const confirmOn = await fetch(`${baseUrl}/api/research/online-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true, confirmed: true }),
      }).then((r) => r.json());
      assert.equal(confirmOn.onlineResearchEnabled, true);

      const trivetHttp = await fetch(`${baseUrl}/api/trivet/investigate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Who caused Substation Relay Tampering?' }),
      }).then((r) => r.json());
      assert.equal(trivetHttp.ok, true);
      assert.equal(trivetHttp.result.status, 'solved');

      const nbcHttp = await fetch(`${baseUrl}/api/huginn/next-best-clue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidates: [
            { id: 'c1', knownAttributes: { shift: 'day' } },
            { id: 'c2', knownAttributes: { shift: 'night' } },
          ],
          probes: [{ id: 'p1', kind: 'reveal_attribute', attribute: 'shift', costMilli: 1000 }],
        }),
      }).then((r) => r.json());
      assert.equal(nbcHttp.result.pick.probeId, 'p1');

      const fgtHttp = await fetch(`${baseUrl}/api/cognition/forgetting-audit`, { method: 'POST', body: '{}' }).then((r) => r.json());
      assert.equal(fgtHttp.report.passed, true);

      const strHttp = await fetch(`${baseUrl}/api/strainer/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ iterations: 5 }),
      }).then((r) => r.json());
      assert.equal(strHttp.wedge.passed, true);

      const refHttp = await fetch(`${baseUrl}/api/refinery/export-v2`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodes: [] }),
      }).then((r) => r.json());
      assert.equal(refHttp.ok, true);
    } finally {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Build 8: GBNF validator + Ondine 5-point 50-row Refinery v2 export + non-template 50-hash holdout & Sieve census', () => {
  const grammarHash = computeGbnfGrammarHash();
  assert.ok(grammarHash.startsWith('gbnf-v5-'));
  assert.equal(SEALED_HUMAN_HOLDOUT_HASHES_50.length, 50);

  const validProg = ['---', 'domain: mystery', '---', '[[ENT_1]]>>visited>>[[LOC_1]]', '@QUERY:open("ENT_1")'].join('\n');
  assert.equal(validateLoreScriptV5AgainstGbnf(validProg).valid, true);
  assert.equal(validateLoreScriptV5AgainstGbnf('INVALID UNQUOTED SYNTAX').valid, false);

  // Confirm repo contains zero template HoldoutSubject_ fixtures
  const refSrc = fs.readFileSync(path.resolve('packages/swarm/src/refineryV2.ts'), 'utf8');
  assert.equal(refSrc.includes('HoldoutSubject_'), false);

  const episodes = [];
  for (let i = 1; i <= 50; i += 1) {
    const nuid = `CPT-REAL-${String(i).padStart(4, '0')}`;
    const name = `RealWitness_${i}`;
    const loc = `RealVault_${i}`;
    episodes.push({
      episodeId: `ep-${String(i).padStart(3, '0')}`,
      split: i > 35 ? 'dev' : 'train',
      generator: 'trivet-v2',
      seed: 1000 + i,
      observer: 'creator:odin',
      sealSet: [`SEAL_${i}`],
      entities: [
        { id: nuid, title: name, role: 'ENT' },
        { id: loc, role: 'LOC' },
      ],
      sourceText: `Witness ${name} (${nuid}) inspected ${loc} before curfew.`,
      targetLoreScriptV5: ['---', `episode: ep-${i}`, '---', `[[${nuid}]]>>inspected>>[[${loc}]]`, `@QUERY:open("${nuid}")`].join('\n'),
      proofPathSteps: ['open-seal', 'verify-ledger'],
      tbdGold: [`status:${nuid}`],
      lmAuthored: i % 5 === 0,
      modelTier: i % 5 === 0 ? 'hybrid' : 'deterministic',
      rejectReason: i === 12 ? 'wrong_collapse' : i === 44 ? 'misbelief_as_fact' : 'none',
      fairness: i === 12 || i === 44 ? 'fair_reject' : 'clean',
      violatedPromiseId: i === 12 || i === 44 ? 'PROMISE_SEALED_TRUTH' : null,
      claims: [
        {
          claimId: `clm-${i}`,
          status: 'asserted',
          sourceIds: i === 18 ? ['src-only'] : ['src-a', 'src-b'],
          independentSourceIds: i === 18 ? ['src-only'] : ['fam-1', 'fam-2'],
          confidenceMilli: 850,
          refereeCorrect: i !== 18 && i !== 12 && i !== 44,
        },
      ],
      probes: [{ probeId: `p-${i}`, tbdBefore: 4, tbdAfter: 1 }],
    });
  }

  // If external ODIN_SEALED_DIR/build8-holdout-human-50.jsonl is mounted, verify all 50 genuinely hand-written human items pass GBNF and are stripped on injection
  const sealedDir = getSealedDir();
  const extHoldoutPath = sealedDir ? path.join(sealedDir, 'build8-holdout-human-50.jsonl') : '';
  let injectedCount = 0;
  if (extHoldoutPath && fs.existsSync(extHoldoutPath)) {
    const extHoldouts = loadExternalHumanHoldoutJsonl(fs.readFileSync(extHoldoutPath, 'utf8'));
    assert.equal(extHoldouts.length, 50);
    for (let h = 0; h < 3; h += 1) {
      episodes.push({
        episodeId: `leak-hold-${h + 1}`,
        split: h === 0 ? 'train' : 'dev',
        generator: 'trivet-v2',
        seed: 9000 + h,
        observer: 'creator:odin',
        sourceText: `   ${extHoldouts[h].sourceText.toUpperCase()}  `,
        targetLoreScriptV5: extHoldouts[h].expectedLoreScriptV5,
      });
      injectedCount += 1;
    }
  }

  const exportedA = exportRefineryV2Dataset(episodes);
  const exportedB = exportRefineryV2Dataset(episodes);
  const allExportedRows = [...exportedA.trainRows, ...exportedA.devRows];
  const validRejectSet = new Set(REFINERY_REJECT_REASONS);

  assert.equal(exportedA.leakedRealIdCount, 0);
  assert.equal(Object.keys(exportedA.sidecarByMaskMapId).length, 50);
  assert.equal(allExportedRows.length, 50);
  assert.ok(allExportedRows.every((r) => r.gbnfValid === true));
  assert.equal(exportedA.datasetHash, exportedB.datasetHash);
  assert.equal(exportedA.holdoutManifestHash, exportedB.holdoutManifestHash);
  assert.ok(allExportedRows.every((r) => validRejectSet.has(r.rejectReason)));
  assert.ok(allExportedRows.some((r) => r.rejectReason === 'insufficient_provenance'));
  assert.equal(exportedA.skippedHoldoutCount, injectedCount);

  const census = runRefinerySieveCensus(allExportedRows);
  assert.equal(census.totalRows, 50);
  assert.equal(census.holdoutCount, 50);
  assert.equal(census.trainCount, 35);
  assert.equal(census.devCount, 15);

  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
  const eng = createEngine({ store });
  const liveCensus = auditLiveVaultAndTrajectoryCensus(eng, allExportedRows, 12);
  assert.equal(liveCensus.realTrajectoryCount, 12);
  assert.equal(liveCensus.sieve.totalRows, 50);
});
