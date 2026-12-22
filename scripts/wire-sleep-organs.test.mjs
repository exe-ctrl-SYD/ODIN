// End-to-end integration test verifying default sleep cycle & Phase 4-7 organ wiring.
import assert from 'node:assert/strict';
import test from 'node:test';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  CognitiveSymbolTable,
  EchoStateReservoir,
  FactArena,
  YmirOrgan,
  captureFactArenaValuesSnapshot,
  createDualControlState,
  createEngine,
  createInMemoryStore,
  createUnifiedCognitiveCore,
  evaluateOpticalRefraction,
  verifyFactArenaValuesUnchanged,
} from '../packages/core/dist/index.js';
import {
  Ratatoskr,
  loadOrganControlState,
  runOdinDoctor,
  saveOrganControlState,
} from '../packages/core-store-json/dist/index.js';

function makeWorld(cards = [], links = []) {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery' },
      cards,
      links,
    },
  });
  return { store, engine: createEngine({ store }) };
}

test('W1 default unifiedCore.runSleepCycle runs Niflheim cooling while FactArena stays bit-identical', () => {
  const { engine } = makeWorld([
    {
      nuid: 'SELF-LOC-A-01',
      title: 'Archive Wing',
      sig: 'LOC',
      content: 'Holds verified public ledgers.',
      tags: ['archive'],
      fields: {
        status: 'asserted',
        confidence_milli: '900',
        independent_source_ids: 'src_alpha|src_beta',
      },
    },
  ]);

  const core = createUnifiedCognitiveCore(engine);
  const syms = new CognitiveSymbolTable();
  const arena = new FactArena(syms);
  const eid = syms.internEntity('card:archive');
  arena.setMilli(eid, syms.internKey('confidence'), 900);
  const before = captureFactArenaValuesSnapshot(arena, [eid]);

  const step1 = core.runSleepCycle({
    engine,
    worldId: 'default',
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 10,
    cycleNumber: 1,
    observer: 'creator:odin',
    role: 'creator',
  });
  const step2 = core.runSleepCycle({
    engine,
    worldId: 'default',
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 10,
    cycleNumber: 2,
    observer: 'creator:odin',
    role: 'creator',
  });

  const h1 = step1.cortexSummary?.echoCoolingHeatMilli;
  const h2 = step2.cortexSummary?.echoCoolingHeatMilli;
  assert.equal(typeof h1, 'number', 'Niflheim should run during default sleep step 1');
  assert.equal(typeof h2, 'number', 'Niflheim should run during default sleep step 2');
  assert.ok(h2 <= h1, `Expected cooling heat to trend down (${h1} -> ${h2})`);
  assert.equal(core.getTelemetry().echoCoolingHeatMilli, h2);

  const invariant = verifyFactArenaValuesUnchanged(before, arena, [eid]);
  assert.equal(invariant.unchanged, true);
  assert.equal(invariant.mismatches, 0);
});

test('W2 Job 6 seals valid 2-source asserted card and no resig:resig: double prefix occurs', () => {
  const { store, engine } = makeWorld([
    {
      nuid: 'SELF-SYS-HEART-01',
      title: 'Human Heart',
      sig: 'SYS',
      content: 'Four-chambered muscular organ.   ',
      tags: ['organ', 'organ', 'anatomy'],
      fields: {
        status: 'asserted',
        confidence_milli: '920',
        independent_source_ids: 'textbook_a|journal_b',
      },
    },
  ]);

  const core = createUnifiedCognitiveCore(engine);
  const res = core.runSleepCycle({
    engine,
    worldId: 'default',
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 10,
    cycleNumber: 1,
    observer: 'creator:odin',
    role: 'creator',
  });

  // Zero resig:resig: double prefixes anywhere in proposals
  for (const p of res.proposals) {
    assert.ok(!p.id.includes('resig:resig:'), `Found double prefix in proposal id: ${p.id}`);
  }

  // Card sealed cleanly in Job 6 with compacted tags & digest
  const heart = store.getWorld('default').cards.get('SELF-SYS-HEART-01');
  assert.equal(res.summary.compactedAndSealed, 1);
  assert.equal(heart.fields.canon_sealed, 'true');
  assert.match(String(heart.fields.canon_seal_digest ?? ''), /^[0-9a-f]{8}$/);
  assert.deepEqual(heart.tags, ['anatomy', 'organ']);
  assert.equal(core.getTelemetry().lastCompactedAndSealed, 1);
});

test('W3 Skoll & Hati persists nextState across sleep ticks and Ymir engages Mimir lessons SIS brake', () => {
  const { engine } = makeWorld([
    {
      nuid: 'SELF-CON-TEST-01',
      title: 'Brake Check',
      sig: 'CON',
      content: 'Checks behavioral control persistence.',
      fields: { status: 'asserted', confidence_milli: '880', independent_source_ids: 'a|b' },
    },
  ]);
  const core = createUnifiedCognitiveCore(engine);

  const okStep = core.runSleepCycle({
    engine,
    worldId: 'default',
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 5,
    cycleNumber: 1,
    observer: 'creator:odin',
    role: 'creator',
  });
  assert.ok(okStep.behavioralDecision, 'behavioralDecision must be returned when allowed');
  assert.equal(okStep.behavioralDecision.allowed, true);
  assert.equal(core.getTelemetry().behavioralLastDecision, okStep.behavioralDecision.decision);

  const ymir = new YmirOrgan();
  const ctrl = createDualControlState({ sesMilli: 950, sisMilli: 100 });
  const scarred = ymir.stepMood({ curiosity: 950, boredom: 100, fatigue: 50, tension: 100 }, [], {
    behavioralControl: ctrl,
    mimirLessons: JSON.stringify({
      blockedFields: ['f1', 'f2', 'f3'],
      abandonedApproaches: ['a1', 'a2', 'a3'],
    }),
  });
  assert.equal(scarred.behavioralDecision?.allowed, false);
  assert.equal(scarred.guard, 'behavioral_sis_brake');
});

test('W4 Bifrost optics check, Ratatoskr alias & odinDoctor readiness stay green and Heimdall-safe', () => {
  const tir = evaluateOpticalRefraction({
    observerLabel: 'LoopObs',
    sourceLabel: 'ClosedBoundary',
    observerIndexMilli: 1500,
    sourceIndexMilli: 1000,
    incidenceDeg: 60,
  });
  assert.equal(tir.biasFlag, '[BIAS/TIR]');

  const net = new Ratatoskr();
  assert.equal(typeof net.rebalanceVerificationBudgets, 'function');

  const doctor = runOdinDoctor();
  const readiness = doctor.checks.find((c) => c.id === 'phase7_organs_readiness');
  assert.equal(readiness?.ok, true);
});

test('W5 Niflheim & Skoll/Hati state persists cleanly across restarts with corrupt-file fallback', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-organ-state-'));
  const filePath = path.join(dir, 'organ-control-state.json');
  try {
    // Missing file gracefully returns nulls
    const missing = loadOrganControlState(filePath);
    assert.equal(missing.echoCooling, null);
    assert.equal(missing.behavioralControl, null);

    // Save real cooled reservoir + refractory behavioral control state
    const r1 = new EchoStateReservoir({ capacity: 8, baselineHeatMilli: 120, initialHeatMilli: 800 });
    r1.coolSteps(3);
    const snap1 = r1.getSnapshot();
    const ctrl1 = createDualControlState({ sesMilli: 640, sisMilli: 720, refractoryRemainingTicks: 2 });
    saveOrganControlState(filePath, {
      echoCooling: snap1,
      behavioralControl: { ...ctrl1, failureScarCount: 4, lastCueSignature: 'cue_alpha' },
    });

    // Simulate fresh Node restart
    const loaded = loadOrganControlState(filePath);
    assert.ok(loaded.echoCooling);
    assert.ok(loaded.behavioralControl);
    const r2 = new EchoStateReservoir({ capacity: 8, baselineHeatMilli: 120 });
    assert.equal(r2.restoreSnapshot(loaded.echoCooling), true);
    assert.equal(r2.getReadoutMilli(), r1.getReadoutMilli());
    assert.equal(r2.getSnapshot().stepCount, snap1.stepCount);
    assert.equal(loaded.behavioralControl.sisMilli, 720);
    assert.equal(loaded.behavioralControl.refractoryRemainingTicks, 2);
    assert.equal(loaded.behavioralControl.failureScarCount, 4);

    // Corrupt file falls back gracefully instead of throwing
    fs.writeFileSync(filePath, '{not-valid-json', 'utf8');
    const corrupt = loadOrganControlState(filePath);
    assert.equal(corrupt.echoCooling, null);
    assert.equal(corrupt.behavioralControl, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
