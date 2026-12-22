// @target: /scripts/bughunt-hardening.test.mjs | @lang: javascript
// @intent: Regression tests (B1-B6) for bug-hunt hardening fixes on ODIN.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EchoStateReservoir,
  InMemoryJournalStore,
  createUnifiedCognitiveCore,
  YmirOrgan,
  createDualControlState,
  createEngine,
  createInMemoryStore,
  evaluateBehavioralControlStep,
} from '../packages/core/dist/index.js';
import {
  FoundryJsonlLogger,
  indexRepositoryWithAstEar,
  loadOrganControlState,
  saveOrganControlState,
} from '../packages/core-store-json/dist/index.js';
import { createHeadlessOdinSession } from '../packages/mcp/dist/index.js';

// B1: Permanent SIS lockout fixed via deterministic scar decay while acute brake still slams
test('B1: failureScarCount >= 5 slams halt_brake then decays all the way to 0 across clean ticks', () => {
  let state = createDualControlState({
    sesMilli: 800,
    sisMilli: 100,
    contextFitMilli: 900,
    failureScarCount: 0,
  });

  // Fresh spike of 5 scars immediately slams halt_brake and keeps full scar count on that step
  const slammed = evaluateBehavioralControlStep(state, {
    failureScarsDelta: 5,
    cueMilli: 800,
  });
  assert.equal(slammed.decision, 'halt_brake');
  assert.equal(slammed.allowed, false);
  assert.equal(slammed.effectiveSisMilli, 700);
  assert.equal(slammed.nextState.failureScarCount, 5);

  // Subsequent clean ticks (no new scars) gently decay failureScarCount all the way to 0
  state = slammed.nextState;
  const decisions = [];
  for (let i = 0; i < 6; i += 1) {
    const res = evaluateBehavioralControlStep(state, {
      cueMilli: 800,
      sesMilli: 800,
      sisMilli: 100,
      contextFitMilli: 900,
    });
    decisions.push({ decision: res.decision, scars: res.nextState.failureScarCount });
    state = res.nextState;
  }
  assert.equal(decisions[0].decision, 'halt_brake');
  assert.equal(decisions[0].scars, 4);
  assert.equal(decisions[decisions.length - 1].decision, 'proceed', 'should recover to proceed after decay');
  assert.equal(state.failureScarCount, 0, 'clean proceed ticks should decay failureScarCount down to 0');
});

// B2: FoundryJsonlLogger rejects sealed card without echoing raw nuid
test('B2: FoundryJsonlLogger masks sealed card nuid in rejection reason', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-b2-'));
  try {
    const store = createInMemoryStore();
    const world = store.getWorld('default');
    const secretNuid = 'CARD-TOP-SECRET-OMEGA-9999';
    world.cards.set(secretNuid, {
      id: secretNuid,
      nuid: secretNuid,
      title: 'Private Vault Item',
      type: 'CPT',
      sig: 'CPT',
      content: 'UltraClassifiedCipherText',
      tags: [],
      fields: {},
      boundary: { state: 'sealed', clearance: 'author-only' },
    });

    const logger = new FoundryJsonlLogger({
      outputPath: path.join(tmpDir, 'foundry.jsonl'),
      world,
    });
    const res = logger.logSleepTemplateMining({
      recordId: 'rec-b2-1',
      verified: true,
      observer: 'odin',
      role: 'author',
      sealScope: 'public',
      sourceNuids: [secretNuid],
      payload: { ok: true },
    });
    assert.equal(res.written, false);
    assert.equal(res.rejectedReason, 'sealed_source_card_blocked');
    assert.ok(!String(res.detail ?? '').includes(secretNuid), `raw sealed nuid leaked in detail: ${res.detail}`);
    assert.match(String(res.detail ?? ''), /sealed:[0-9a-f]{8,16}/, `expected opaque sealed hash in detail: ${res.detail}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// B3: Ymir thoughtLog, lessonDiary, and versionedOverlay stay strictly capped
test('B3: Ymir internal logs and versionedOverlay stay strictly capped after hundreds of steps', () => {
  const ymir = new YmirOrgan({ mode: 'auto', seed: 101 });
  const drives = { curiosity: 800, coherence: 700, rest: 100, calibration_gap: 600 };
  const traces = [
    { id: 'trace:1', drive: 'curiosity', intensityMilli: 800, traceRef: 'gap:1', evidenceSummary: 'valid trace' },
  ];
  for (let i = 0; i < 650; i += 1) {
    ymir.stepMood(drives, [
      { id: `untraced_${i}`, drive: 'curiosity', intensityMilli: 500, traceRef: '', evidenceSummary: '' },
      ...traces,
    ]);
  }
  assert.equal(ymir.getThoughtLog().length, 500, `thoughtLog should cap at 500: ${ymir.getThoughtLog().length}`);
  assert.equal(ymir.getLessonDiary().length, 250, `lessonDiary should cap at 250: ${ymir.getLessonDiary().length}`);

  const ymirOverlay = new YmirOrgan({
    mode: 'auto',
    seed: 102,
  });
  const baseDrives = { curiosity: 700, coherence: 800, rest: 100, calibration_gap: 400 };
  const baseTraces = [
    { id: 'tr:ok', drive: 'curiosity', intensityMilli: 750, traceRef: 'gap:ok', evidenceSummary: 'grounding pass' },
  ];
  for (let i = 0; i < 240; i += 1) {
    // Reset per-pass sleep proposal budget ($ProposalBudget = 3) so >200 overlay entries are actually pushed
    if (i % 3 === 0) ymirOverlay.resetSleepBudget();
    ymirOverlay.stepMood(baseDrives, baseTraces);
    const ev = ymirOverlay.recordDraftEvaluation({
      proposalId: `prop-${i}`,
      wantId: 'w1',
      traceRef: 'gap:ok',
      attentionShareMilli: 200,
      draftLoreScript: `@TRACE "NOTE_${i}"`,
      sandboxId: `sbx-${i}`,
      hardVerifier: 'sigrun_constraint',
      kitScores: { kitA: 900, kitB: 880, baseline: 800, heldOutDeltaMilli: 25 },
      promisePassed: true,
      secrecyPassed: true,
      deterministic: true,
      improvedOverBaseline: true,
    });
    assert.equal(ev.accepted, true, `expected draft ${i} to be accepted: ${ev.reasons?.join('; ')}`);
  }
  const overlay = ymirOverlay.getVersionedOverlay();
  assert.equal(overlay.length, 200, `versionedOverlay should be capped at exactly 200: ${overlay.length}`);
  assert.ok(ymirOverlay.getThoughtLog().length <= 500, 'ymirOverlay thoughtLog exceeded 500');
  assert.ok(ymirOverlay.getLessonDiary().length <= 250, 'ymirOverlay lessonDiary exceeded 250');
  assert.equal(overlay[overlay.length - 1].version, 240, 'overlay version should remain strictly monotonic at 240');
});

// B4: organStateStore rejects symlinks and safely handles concurrent temp filenames
test('B4: organStateStore rejects symlinks and writes cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-b4-'));
  try {
    const realTarget = path.join(tmpDir, 'real-state.json');
    const linkPath = path.join(tmpDir, 'link-state.json');
    fs.writeFileSync(realTarget, '{"schemaVersion":1,"echoCooling":null,"behavioralControl":null}\n', 'utf8');
    fs.symlinkSync(realTarget, linkPath);

    assert.throws(
      () => saveOrganControlState(linkPath, { behavioralControl: createDualControlState() }),
      /symlink/i,
    );
    const loaded = loadOrganControlState(linkPath);
    assert.equal(loaded.echoCooling, null);
    assert.equal(loaded.behavioralControl, null);

    const goodPath = path.join(tmpDir, 'organ-state.json');
    for (let i = 0; i < 8; i += 1) {
      saveOrganControlState(goodPath, {
        behavioralControl: createDualControlState({ sesMilli: 500 + i, sisMilli: 120, failureScarCount: i }),
      });
    }
    const entries = fs.readdirSync(tmpDir);
    assert.ok(!entries.some((f) => f.includes('.tmp-')), `stray tmp file left behind: ${entries.join(', ')}`);
    const roundTrip = loadOrganControlState(goodPath);
    assert.equal(roundTrip.behavioralControl?.failureScarCount, 7);
    assert.equal(roundTrip.behavioralControl?.sesMilli, 507);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// B4b: headless MCP session persists & restores live echoCooling and behavioralControlState across restarts
test('B4b: headlessSession persists and restores live organ state across restarts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-b4b-'));
  try {
    const session1 = createHeadlessOdinSession({ dataRootDir: tmpDir, skipLockfile: true });
    const reservoir = session1.getEchoCooling();
    assert.ok(reservoir instanceof EchoStateReservoir);
    const readoutAfterHeat = reservoir.step(900);
    const snapBefore = reservoir.getSnapshot();
    session1.setBehavioralControlState(
      createDualControlState({ sesMilli: 640, sisMilli: 220, failureScarCount: 2 }),
    );
    session1.persistVault();
    session1.close();

    const session2 = createHeadlessOdinSession({ dataRootDir: tmpDir, skipLockfile: true });
    assert.equal(session2.getEchoCooling().getReadoutMilli(), readoutAfterHeat);
    assert.equal(session2.getEchoCooling().getSnapshot().stepCount, snapBefore.stepCount);
    assert.equal(session2.getBehavioralControlState().sesMilli, 640);
    assert.equal(session2.getBehavioralControlState().sisMilli, 220);
    assert.equal(session2.getBehavioralControlState().failureScarCount, 2);
    session2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// B5: Job 4 skips canon_sealed === 'true' cards even without odin_sig_locked
test('B5: sleepCycle Job 4 skips canon_sealed === true cards', () => {
  const store = createInMemoryStore();
  const journal = new InMemoryJournalStore();
  const engine = createEngine({ store, journal });
  const world = store.getWorld('default');
  const core = createUnifiedCognitiveCore(engine);

  const cardId = 'CARD-SEALED-B5';
  world.cards.set(cardId, {
    id: cardId,
    nuid: cardId,
    title: 'River Stone Pact',
    type: 'EVT',
    sig: 'EVT',
    content: 'The ancient pact signed at River Stone by the council.',
    tags: ['canon'],
    fields: {
      status: 'asserted',
      confidence: '0.95',
      canon_sealed: 'true',
      // intentionally NO odin_sig_locked
      sources: 'src_alpha, src_beta',
    },
    boundary: { state: 'open', clearance: 'public' },
  });

  core.runSleepCycle({
    engine,
    worldId: 'default',
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 10,
    cycleNumber: 1,
    observer: 'creator:odin',
    role: 'creator',
  });

  const after = world.cards.get(cardId);
  assert.equal(after.sig, 'EVT', 'canon_sealed card must not be reclassified by Job 4');
  assert.equal(after.fields.canon_sealed, 'true');
});

// B6: astEarIndexer ignores symlinks pointing outside the root directory
test('B6: astEarIndexer ignores symlinks escaping repoRoot', () => {
  const outerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-b6-outer-'));
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-b6-repo-'));
  try {
    const outsideFile = path.join(outerDir, 'escape.ts');
    fs.writeFileSync(outsideFile, 'export function secretEscape() { return 42; }\n', 'utf8');
    fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(repoDir, 'scripts', 'inside.ts'), 'export function insideFn() { return 1; }\n', 'utf8');
    fs.symlinkSync(outsideFile, path.join(repoDir, 'scripts', 'escape_link.ts'));

    const res = indexRepositoryWithAstEar({
      repoRoot: repoDir,
      includeRoots: ['scripts'],
      maxFiles: 50,
    });
    const indexedPaths = res.files.map((f) => f.relPath);
    assert.ok(indexedPaths.includes('scripts/inside.ts'), `expected inside.ts in ${indexedPaths}`);
    assert.ok(!indexedPaths.some((p) => p.includes('escape_link')), `external symlink should be ignored: ${indexedPaths}`);
  } finally {
    fs.rmSync(outerDir, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
});
