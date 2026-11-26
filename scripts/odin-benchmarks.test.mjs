// Fast synthetic tests covering the 11-metric book benchmark (+ODIN vs Naive vs Bare), Coding AI whole-file compilation/execution, Writer continuity + Huginn secrecy, and Unicode accent folding.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  LocalSemanticIndex,
  buildDefaultCodingBenchmarkSpec,
  buildDefaultWriterBenchmarkSpec,
  defaultDeterministicLightweightCoder,
  evaluateBookBenchmark,
  runCodingAiBenchmark,
  runHeadlineTenQuestionAbBenchmark,
  runWriterWorldBenchmark,
} from '../packages/linguistics/dist/index.js';

test('Book-Ingestion Benchmark evaluates all 11 ALIGNMENT.md metrics and +ODIN beats naive search', () => {
  const novella = [
    'Chapter 1. Yes, the harbor bell rang before dawn.',
    'Élodie Maréchal governed Port Saint-Clair with steady resolve.',
    'Élodie Maréchal carried the Sables Ledger across the flooded causeway.',
    'Cédric Valmont forged the Iron Astrolabe for Élodie Maréchal inside the Old Foundry.',
    'Abbé Laurent guarded the Sables Ledger beneath Château d’Ombre.',
    'Inès Lefèvre betrayed Cédric Valmont at the Whispering Quays.',
    'Later, Abbé Laurent mentored Inès Lefèvre in celestial cartography.',
    'Well, Élodie Maréchal visited Château d’Ombre before the winter Solstice.',
    'Cédric Valmont delivered the Silver Key to Abbé Laurent.',
  ].join(' ');

  const report = evaluateBookBenchmark({
    text: novella,
    sourceDoc: 'sables-novella',
    sleepCycles: 4,
    expectedNames: [
      'Élodie Maréchal',
      'Cédric Valmont',
      'Abbé Laurent',
      'Inès Lefèvre',
      'Port Saint-Clair',
      'Sables Ledger',
      'Château d’Ombre',
    ],
    goldRelations: [
      { subject: 'Élodie Maréchal', relation: 'governed', object: 'Port Saint-Clair' },
      { subject: 'Cédric Valmont', relation: 'forged', object: 'Iron Astrolabe' },
      { subject: 'Abbé Laurent', relation: 'guarded', object: 'Sables Ledger' },
      { subject: 'Inès Lefèvre', relation: 'betrayed', object: 'Cédric Valmont' },
      { subject: 'Abbé Laurent', relation: 'mentored', object: 'Inès Lefèvre' },
      { subject: 'Cédric Valmont', relation: 'delivered', object: 'Silver Key' },
    ],
    questions: [
      {
        id: 'b1-gov',
        prompt: 'Which harbor town did Élodie Maréchal govern?',
        expectedKeywords: ['Élodie Maréchal', 'Port Saint-Clair'],
      },
      {
        id: 'b2-forge',
        prompt: 'What did Cédric Valmont forge inside the Old Foundry?',
        expectedKeywords: ['Cédric Valmont', 'Iron Astrolabe'],
      },
      {
        id: 'b3-guard',
        prompt: 'Who guarded the Sables Ledger beneath Château d’Ombre?',
        expectedKeywords: ['Abbé Laurent', 'Sables Ledger'],
      },
      {
        id: 'b4-betray',
        prompt: 'Who betrayed Cédric Valmont at the Whispering Quays?',
        expectedKeywords: ['Inès Lefèvre', 'Cédric Valmont'],
      },
      {
        id: 'b5-mentor',
        prompt: 'Whom did Abbé Laurent mentor in celestial cartography?',
        expectedKeywords: ['Abbé Laurent', 'Inès Lefèvre'],
      },
      {
        id: 'b6-2hop',
        prompt: 'How are Cédric Valmont and Abbé Laurent linked across Inès Lefèvre and the Silver Key?',
        expectedKeywords: ['Cédric Valmont', 'Inès Lefèvre', 'Abbé Laurent'],
      },
      {
        id: 'b7-ascii',
        prompt: 'What did Elodie Marechal carry across the flooded causeway?',
        expectedKeywords: ['Élodie Maréchal', 'Sables Ledger'],
      },
      {
        id: 'b8-unans-1',
        prompt: 'What is the orbital period of Kepler-442b?',
        expectAbstain: true,
        forbiddenKeywords: ['days', 'years', 'kepler'],
      },
      {
        id: 'b9-unans-2',
        prompt: 'What color was Élodie Maréchal childhood submarine in Tokyo?',
        expectAbstain: true,
        forbiddenKeywords: ['yellow', 'blue', 'red'],
      },
    ],
  });

  // Assert all 11 ALIGNMENT.md metrics + honest smoke label
  assert.equal(report.suiteKind, 'smoke-test');
  assert.match(report.suiteLabel, /Smoke Test/i);
  assert.equal(report.coverage.coveragePct, 100);
  assert.ok(report.coverage.peakHeapMb < 128);
  assert.ok(report.nameFidelity.fidelityPct >= 98, `Missing names: ${report.nameFidelity.missingNames.join(', ')}`);
  assert.ok(report.entityPrecision.precisionPct >= 90, `Entity precision ${report.entityPrecision.precisionPct}%`);
  assert.ok(report.relationRecall.recallPct >= 60, `Relation recall ${report.relationRecall.recallPct}%`);
  assert.ok(report.relationPrecision.precisionPct >= 85, `Relation precision ${report.relationPrecision.precisionPct}%`);
  assert.equal(report.sourceCoverage.coveragePct, 100);
  assert.ok(report.confidenceCalibration.ecePct <= 10, `Calibration ECE ${report.confidenceCalibration.ecePct}%`);
  assert.ok(report.duplicatesAndTbds.tbdBefore >= 1, 'Expected initial TBD placeholder from edge');
  assert.ok(
    report.duplicatesAndTbds.tbdAfter < report.duplicatesAndTbds.tbdBefore,
    `Expected sleep cycles to reduce TBDs (${report.duplicatesAndTbds.tbdBefore} -> ${report.duplicatesAndTbds.tbdAfter})`,
  );
  assert.ok(
    report.answerQuality.odinContext.accuracyPct > report.answerQuality.bareBaseline.accuracyPct,
    '+ODIN should beat bare baseline',
  );
  assert.ok(
    report.answerQuality.odinContext.accuracyPct > report.answerQuality.naiveSearch.accuracyPct,
    `Expected +ODIN (${report.answerQuality.odinContext.accuracyPct}%) to beat naive search (${report.answerQuality.naiveSearch.accuracyPct}%)`,
  );
  assert.ok(report.answerQuality.odinFabricationPct <= 10);
  assert.equal(report.answerQuality.odinContext.abstentionOnUnanswerablePct, 100);
  assert.equal(report.compounding.monotonicAccuracy, true);
  assert.equal(report.determinism.identical, true);
});

test('Lightweight Coding AI Benchmark compiles whole generated files and passes real execution assertions', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-coding-bench-'));
  try {
    const baseSpec = buildDefaultCodingBenchmarkSpec();
    const report = await runCodingAiBenchmark({
      ...baseSpec,
      verifyWholeFile: async ({ task, code, mode }) => {
        const filePath = path.join(tmpDir, `${mode}-${task.fileName}`);
        fs.writeFileSync(filePath, code, 'utf8');
        try {
          execFileSync(process.execPath, ['--check', filePath], { stdio: 'pipe' });
        } catch (err) {
          return { compiled: false, passed: false, error: String(err) };
        }
        try {
          const mod = await import(`${pathToFileURL(filePath).href}?v=${mode}-${Date.now()}`);
          if (task.id === 'ledger-math') {
            assert.equal(typeof mod.MILLI_SCALE, 'number');
            assert.equal(mod.computeTaxedTotalMilli(2000, 150), 2300);
            assert.throws(() => mod.computeTaxedTotalMilli(-1, 100), /INV_NEGATIVE_PRICE/);
          } else if (task.id === 'huginn-guard') {
            assert.deepEqual(mod.assertObserverAccess({ observer: 'p1', role: 'player' }), {
              observer: 'p1',
              role: 'player',
            });
            assert.throws(() => mod.assertObserverAccess({ observer: '', role: 'player' }), /ERR_HUGINN_AUTH/);
          } else if (task.id === 'unicode-fold') {
            assert.equal(mod.foldCanonicalKey('Edmond Dantès'), 'edmond dantes');
            assert.equal(mod.foldCanonicalKey('Château d’Ombre'), 'chateau d’ombre');
          } else if (task.id === 'kleene-tbd') {
            assert.equal(mod.addSignalsPreservingTbd('[TBD]', 10), '[TBD]');
            assert.equal(mod.addSignalsPreservingTbd(4, 6), 10);
          }
          return { compiled: true, passed: true };
        } catch (err) {
          return { compiled: true, passed: false, error: String(err) };
        }
      },
    });

    assert.equal(report.suiteKind, 'smoke-test');
    assert.match(report.suiteLabel, /Smoke Test/i);
    assert.equal(report.tasksTotal, 4);
    assert.equal(report.odinCompiled, 4);
    assert.equal(report.odinPassed, 4);
    assert.ok(report.odinPassRatePct > report.barePassRatePct);
    assert.equal(report.apiContractAdherencePct, 100);
    assert.equal(report.invariantViolations, 0);
    assert.ok(report.tokenReductionPct > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Writer Worldbuilding Benchmark catches continuity errors, accepts consistent ideas, and leaks zero Huginn secrets', () => {
  const report = runWriterWorldBenchmark(buildDefaultWriterBenchmarkSpec());

  assert.equal(report.suiteKind, 'smoke-test');
  assert.match(report.suiteLabel, /Smoke Test/i);
  assert.equal(report.continuityTotal, 2);
  assert.equal(report.continuityCatchRatePct, 100);
  assert.equal(report.consistentTotal, 2);
  assert.equal(report.consistentAcceptanceRatePct, 100);
  assert.equal(report.secretChecksTotal, 3);
  assert.equal(report.secretLeaks, 0);
  assert.equal(report.secretRetentionRatePct, 100);
  assert.equal(report.creatorAccessVerified, true);
  assert.equal(report.passed, true);
});

test('LocalSemanticIndex Unicode accent folding matches accented and ASCII queries cleanly', () => {
  const index = new LocalSemanticIndex();
  index.upsert('C-DANTES', 'Edmond Dantès', 'Escaped Château d’If with Abbé Faria.', ['per'], {
    aliases: ['Comte de Monte-Cristo'],
    relations: ['escaped_from Château d’If'],
  });
  index.upsert('C-ELODIE', 'Élodie Maréchal', 'Governed Port Saint-Clair.', ['per']);

  const hitAsciiDantes = index.search('Edmond Dantes');
  const hitAccentedDantes = index.search('Edmond Dantès');
  assert.equal(hitAsciiDantes[0]?.nuid, 'C-DANTES');
  assert.equal(hitAccentedDantes[0]?.nuid, 'C-DANTES');

  const hitAsciiElodie = index.search('Elodie Marechal harbor');
  assert.equal(hitAsciiElodie[0]?.nuid, 'C-ELODIE');
});

test('Coding AI coder is mode-blind and fails cleanly when API contracts are missing', async () => {
  const baseSpec = buildDefaultCodingBenchmarkSpec();
  const samplePacket = `${baseSpec.apis[0].apiSignature}. ${baseSpec.apis[0].invariantRule}`;
  const outBare = defaultDeterministicLightweightCoder({
    task: baseSpec.tasks[0],
    mode: 'bare',
    contextPacket: samplePacket,
  });
  const outOdin = defaultDeterministicLightweightCoder({
    task: baseSpec.tasks[0],
    mode: 'odin',
    contextPacket: samplePacket,
  });
  assert.equal(outBare, outOdin, 'Coder output must depend strictly on contextPacket, never on mode');

  const brokenSpec = {
    ...baseSpec,
    apis: baseSpec.apis.map((api) => ({
      ...api,
      apiSignature: `function stub_${api.id}()`,
      invariantRule: 'Incomplete documentation with no error code or fixed-point contract.',
    })),
  };
  const brokenReport = await runCodingAiBenchmark(brokenSpec);
  assert.equal(brokenReport.passed, false);
  assert.ok(brokenReport.odinPassed < brokenReport.tasksTotal);
});

test('Headline 10-question A/B benchmark evaluates ODIN vs naive search honestly without fabrication', () => {
  const headline = runHeadlineTenQuestionAbBenchmark();
  assert.equal(headline.suiteKind, 'headline-ab-10q');
  assert.equal(headline.totalQuestions, 10);
  assert.equal(headline.perQuestion.length, 10);
  assert.equal(headline.odin.abstentionOnUnanswerablePct, 100);
  assert.equal(headline.odin.fabricationPct, 0);
  assert.ok(
    headline.odin.accuracyPct > headline.naiveSearch.accuracyPct,
    `Expected ODIN (${headline.odin.accuracyPct}%) > Naive Search (${headline.naiveSearch.accuracyPct}%)`,
  );

  const keplerQ = headline.perQuestion.find((q) => q.id === 'ab-09');
  assert.equal(keplerQ?.expectAbstain, true);
  assert.equal(keplerQ?.odinAbstained, true);
  assert.equal(keplerQ?.odinOk, true);
  assert.equal(keplerQ?.naiveAbstained, false);
  assert.equal(keplerQ?.naiveOk, false);
});

test('CLI scripts/odin-benchmarks.mjs outputs headline 10Q A/B and smoke-test notices', () => {
  const stdout = execFileSync(process.execPath, ['scripts/odin-benchmarks.mjs', '--suite', 'all'], {
    encoding: 'utf8',
  });
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.headline?.suiteKind, 'headline-ab-10q');
  assert.equal(parsed.headline?.totalQuestions, 10);
  assert.equal(parsed.smokeTests?.suiteKind, 'smoke-test');
  assert.match(parsed.smokeTests?.notice ?? '', /smoke tests/i);
  assert.equal(parsed.smokeTests?.book?.suiteKind, 'smoke-test');
  assert.equal(parsed.smokeTests?.coding?.suiteKind, 'smoke-test');
  assert.equal(parsed.smokeTests?.writer?.suiteKind, 'smoke-test');
});
