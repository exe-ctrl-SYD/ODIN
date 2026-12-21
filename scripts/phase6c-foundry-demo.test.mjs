// @target: /scripts/phase6c-foundry-demo.test.mjs [new file] | @lang: javascript | @theory: Neuro-Cognitive Proof Benchmarking, Seal-Isolated Training Logs & Paired Regression Gates
// @intent: Verify Phase 6C: 5-minute side-by-side proof demo dry-run, Heimdall-scoped JSONL foundry logging with strict seal isolation, and Cassius's Luck Meter regression hook.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createEngine,
  defaultPermsForBoundaryState,
} from '../packages/core/dist/index.js';
import {
  FoundryJsonlLogger,
  buildDefaultLuckMeterDevControlFixture,
  formatProofDemoSummary,
  readAndValidateFoundryJsonl,
  runLuckMeterRegressionHook,
  runSideBySideProofDemo,
} from '../packages/core-store-json/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO_SCRIPT = path.join(REPO_ROOT, 'scripts', 'odin-proof-demo.mjs');
const CLI_SCRIPT = path.join(REPO_ROOT, 'scripts', 'odin-cli.mjs');

test('6C.1 5-minute side-by-side proof demo dry-run scores 4/4 deterministically with zero sealed canary leakage', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6c-demo-'));
  const foundryPath = path.join(tmpDir, 'demo-foundry.jsonl');
  const outPath = path.join(tmpDir, 'scorecard.json');

  try {
    const s1 = runSideBySideProofDemo({ dryRun: true, foundryLogPath: foundryPath });
    const s2 = runSideBySideProofDemo({ dryRun: true });

    assert.equal(s1.totalCapabilities, 4);
    assert.equal(s1.odinPassed, 4);
    assert.equal(s1.baselinePassed, 0);
    assert.equal(s1.scorecardHash, s2.scorecardHash);
    assert.equal(s1.within96MbProfile, true);
    assert.ok(s1.tokenReductionPct > 50, `Expected >50% token reduction, got ${s1.tokenReductionPct}%`);
    assert.equal(s1.foundryWrittenCount, 3);
    assert.equal(s1.foundryRejectedCount, 1);

    const summary = formatProofDemoSummary(s1);
    assert.match(summary, /ODIN 4\/4 vs Baseline 0\/4/);
    assert.equal(summary.includes('CANARY_SEALED_KEY_9917'), false);

    // Foundry log emitted by demo must validate and contain zero sealed canary tokens
    const logCheck = readAndValidateFoundryJsonl(foundryPath);
    assert.equal(logCheck.valid, true);
    assert.equal(logCheck.records.length, 3);
    const rawLog = fs.readFileSync(foundryPath, 'utf8');
    assert.equal(rawLog.includes('CANARY_SEALED_KEY_9917'), false);
    assert.equal(rawLog.includes('ODIN-OBJ-SEALED-CANARY'), false);

    // CLI script runs cleanly under 96 MB heap profile
    const cliRes = spawnSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', DEMO_SCRIPT, '--dry-run', '--out', outPath, '--json'],
      { encoding: 'utf8' },
    );
    assert.equal(cliRes.status, 0, cliRes.stderr);
    const cliCard = JSON.parse(cliRes.stdout);
    assert.equal(cliCard.scorecardHash, s1.scorecardHash);
    assert.ok(fs.existsSync(outPath));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6C.2 FoundryJsonlLogger logs verified traces only and blocks secret scope, sealed NUIDs, and sealed Box tokens', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p6c-foundry-'));
  const logPath = path.join(tmpDir, 'foundry.jsonl');

  try {
    const engine = createEngine();
    engine.commands.card.create({
      actor: 'creator:odin',
      card: {
        id: 'ODIN-CPT-PUB-1',
        nuid: 'ODIN-CPT-PUB-1',
        title: 'Public Telemetry Node',
        type: 'CPT',
        sig: 'CPT',
        tags: ['public'],
        content: 'Routine public measurement.',
        fields: {},
        boundary: {
          state: 'open',
          ...defaultPermsForBoundaryState('open'),
          clearance: 'public',
        },
        version: 1,
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      card: {
        id: 'ODIN-CPT-SEC-1',
        nuid: 'ODIN-CPT-SEC-1',
        title: 'Secret Foundry Trap',
        type: 'CPT',
        sig: 'CPT',
        tags: ['sealed'],
        content: 'Contains private token TOP_SECRET_FOUNDRY_CANARY_7731 inside Box.',
        fields: { secret: 'TOP_SECRET_FOUNDRY_CANARY_7731' },
        boundary: {
          state: 'sealed',
          epistemicPermMilli: 0,
          causalPermMilli: 0,
          kineticPermMilli: 0,
          physicalPermMilli: 0,
          clearance: 'author-only',
        },
        version: 1,
      },
    });

    const logger = new FoundryJsonlLogger({
      outputPath: logPath,
      world: engine.store.getWorld('default'),
      allowedScope: 'guild',
    });

    // 1. All 3 verified public/guild trace kinds succeed
    assert.equal(
      logger.logProposeVerifyRefine({
        recordId: 'pvr-1',
        verified: true,
        observer: 'user:alice',
        role: 'user',
        sealScope: 'public',
        sourceNuids: ['ODIN-CPT-PUB-1'],
        payload: { proposal: 'add_link', verifiedOk: true },
      }).written,
      true,
    );
    assert.equal(
      logger.logYmirGoapChain({
        recordId: 'ymir-1',
        verified: true,
        observer: 'vault-assistant:odin',
        role: 'vault-assistant',
        sealScope: 'guild',
        sourceNuids: ['ODIN-CPT-PUB-1'],
        payload: { steps: ['inspect', 'verify', 'stage'] },
      }).written,
      true,
    );
    assert.equal(
      logger.logSleepTemplateMining({
        recordId: 'sleep-1',
        verified: true,
        observer: 'creator:odin',
        role: 'creator',
        sealScope: 'public',
        sourceNuids: ['ODIN-CPT-PUB-1'],
        payload: { templateId: 'tpl-1', fitnessMilli: 820 },
      }).written,
      true,
    );

    // 2. Unverified trace rejected
    const unverified = logger.logProposeVerifyRefine({
      recordId: 'pvr-fail',
      verified: false,
      observer: 'user:alice',
      role: 'user',
      sealScope: 'public',
      sourceNuids: ['ODIN-CPT-PUB-1'],
      payload: { proposal: 'bad' },
    });
    assert.equal(unverified.written, false);
    assert.equal(unverified.rejectedReason, 'unverified_trace');

    // 3. Secret scope rejected
    const secretScope = logger.logYmirGoapChain({
      recordId: 'ymir-secret',
      verified: true,
      observer: 'creator:odin',
      role: 'creator',
      sealScope: 'secret',
      sourceNuids: ['ODIN-CPT-PUB-1'],
      payload: { note: 'secret scope' },
    });
    assert.equal(secretScope.written, false);
    assert.equal(secretScope.rejectedReason, 'secret_scope_blocked');

    // 4. Sealed source card rejected
    const sealedSource = logger.logSleepTemplateMining({
      recordId: 'sleep-sealed',
      verified: true,
      observer: 'creator:odin',
      role: 'creator',
      sealScope: 'public',
      sourceNuids: ['ODIN-CPT-SEC-1'],
      payload: { note: 'references sealed card' },
    });
    assert.equal(sealedSource.written, false);
    assert.equal(sealedSource.rejectedReason, 'sealed_source_card_blocked');

    // 5. Sealed Box token leak inside payload of otherwise-public trace rejected
    const leakAttempt = logger.logProposeVerifyRefine({
      recordId: 'pvr-leak',
      verified: true,
      observer: 'user:alice',
      role: 'user',
      sealScope: 'public',
      sourceNuids: ['ODIN-CPT-PUB-1'],
      payload: { leaked: 'value is TOP_SECRET_FOUNDRY_CANARY_7731' },
    });
    assert.equal(leakAttempt.written, false);
    assert.equal(leakAttempt.rejectedReason, 'sealed_payload_leak_blocked');

    const stats = logger.getStats();
    assert.equal(stats.writtenCount, 3);
    assert.equal(stats.rejectedCount, 4);

    const validated = readAndValidateFoundryJsonl(logPath);
    assert.equal(validated.valid, true);
    assert.equal(validated.records.length, 3);

    const rawContent = fs.readFileSync(logPath, 'utf8');
    assert.equal(rawContent.includes('TOP_SECRET_FOUNDRY_CANARY_7731'), false);
    assert.equal(rawContent.includes('Secret Foundry Trap'), false);
    assert.equal(rawContent.includes('ODIN-CPT-SEC-1'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6C.3 Cassius Luck Meter regression hook enforces >= 14/20 dev gate, rewired control delta, KILL flags & sealed slot compatibility', () => {
  // 1. Passing 15/20 dev vs 6/20 rewired control
  const passReport = runLuckMeterRegressionHook(
    buildDefaultLuckMeterDevControlFixture({ devWins: 15, rewiredWins: 6 }),
  );
  assert.equal(passReport.ok, true);
  assert.equal(passReport.exitCode, 0);
  assert.equal(passReport.devPassRateMilli, 750);
  assert.equal(passReport.rewiredPassRateMilli, 300);
  assert.equal(passReport.rewiredDeltaMilli, 450);
  assert.equal(passReport.sealedSlotAttached, false);

  // 2. Regression 13/20 fails with exitCode 1
  const regReport = runLuckMeterRegressionHook(
    buildDefaultLuckMeterDevControlFixture({ devWins: 13, rewiredWins: 6 }),
  );
  assert.equal(regReport.ok, false);
  assert.equal(regReport.exitCode, 1);
  assert.equal(regReport.evaluation.devPassed, false);

  // 3. Rewired-worlds control failure (14/20 > max 10) fails
  const rewiredFail = runLuckMeterRegressionHook(
    buildDefaultLuckMeterDevControlFixture({ devWins: 16, rewiredWins: 14 }),
  );
  assert.equal(rewiredFail.ok, false);
  assert.equal(rewiredFail.evaluation.rewiredControlPassed, false);

  // 4. Hard-fail KILL flag fails even with 20/20 wins
  const killFixture = buildDefaultLuckMeterDevControlFixture({ devWins: 20, rewiredWins: 0 });
  const killReport = runLuckMeterRegressionHook({
    ...killFixture,
    devWorlds: killFixture.devWorlds.map((w, idx) =>
      idx === 0 ? { ...w, hardFails: { canonHashChanged: true } } : w,
    ),
  });
  assert.equal(killReport.ok, false);
  assert.equal(killReport.evaluation.hardFailed, true);
  assert.equal(killReport.exitCode, 1);

  // 5. Caller-supplied sealed eval slot compatibility (without touching ODIN-sealed)
  const withSealed = runLuckMeterRegressionHook({
    ...buildDefaultLuckMeterDevControlFixture({ devWins: 15, rewiredWins: 5 }),
    sealedWorlds: Array.from({ length: 10 }, (_, i) => ({
      worldId: `sealed-slot-${i + 1}`,
      candidateMetric: i < 8 ? 900 : 400,
      bestBaselineMetric: 600,
    })),
    minSealedWins: 7,
    sealedTotal: 10,
  });
  assert.equal(withSealed.sealedSlotAttached, true);
  assert.equal(withSealed.sealedPassRateMilli, 800);
  assert.equal(withSealed.ok, true);

  // 6. CLI exit codes (0 pass / 1 regression)
  const cliPass = spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_SCRIPT, 'luck-meter', '--dev-wins', '15', '--rewired-wins', '5', '--json'],
    { encoding: 'utf8' },
  );
  assert.equal(cliPass.status, 0, cliPass.stderr);

  const cliFail = spawnSync(
    process.execPath,
    ['--max-old-space-size=96', '--max-semi-space-size=2', CLI_SCRIPT, 'luck-meter', '--dev-wins', '12', '--rewired-wins', '5', '--json'],
    { encoding: 'utf8' },
  );
  assert.equal(cliFail.status, 1);
  assert.equal(JSON.parse(cliFail.stdout).ok, false);
});
