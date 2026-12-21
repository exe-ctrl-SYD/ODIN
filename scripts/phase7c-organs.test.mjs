// @target: /scripts/phase7c-organs.test.mjs [new file] | @lang: javascript | @theory: Optics/TIR, Decentralized Trust Ledgers, Dual Control & Echo State Cooling
// @intent: Verify Phase 7C opt-in organs (Optics, Mycelium, Behavioral Control, Echo State Cooling) and Phase 7 close-out (repoStatusGenerator, odinDoctor probe, smoke probe) for integer determinism, Heimdall fail-closed isolation, FactArena non-decay invariant, and 96 MB heap compliance.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BdiAgentRuntime,
  Bifrost,
  BifrostOptics,
  CognitiveSymbolTable,
  ConceptHabitOverlay,
  EchoStateReservoir,
  EventBus,
  FactArena,
  Forseti,
  Midgard,
  MidgardPlanetary,
  Niflheim,
  Nott,
  SituationalCortex,
  SkollHati,
  Syn,
  WorldRuntime,
  YmirOrgan,
  captureFactArenaValuesSnapshot,
  computeOrographicRainShadow,
  computeSisBrakeFromMimirLessons,
  createDualControlState,
  createEngine,
  defaultPermsForBoundaryState,
  deriveHeimdallEpistemicLens,
  detectEchoChamberTir,
  evaluateBehavioralControlStep,
  evaluateEpistemicAccess,
  evaluateEpistemicChannelVisibility,
  evaluateEverydayBoxLidAccess,
  evaluateMediumKinetics,
  evaluateOpticalRefraction,
  projectOpticsOverRainShadow,
  runCoreSleepCycleStep,
  stepRspMedium,
  verifyFactArenaValuesUnchanged,
  TBD_SENTINEL,
} from '../packages/core/dist/index.js';
import { buildEvidencePacket } from '../packages/core/dist/index.js';
import {
  CartridgeConsole,
  FoundryJsonlLogger,
  MyceliumNetwork,
  Ratatoskr,
  SlimeMoldChunkPager,
  Urd,
  compileSealShardedRom,
  generateRepoStatusMarkdown,
  readAndValidateFoundryJsonl,
  runOdinDoctor,
  runPhase7OrgansSmokeProbe,
} from '../packages/core-store-json/dist/index.js';
import { runValkyrieFork } from '../packages/swarm/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeCard(nuid, title, opts = {}) {
  const state = opts.boundary?.state ?? 'open';
  const clearance = opts.boundary?.clearance ?? 'public';
  return {
    id: nuid,
    nuid,
    title,
    type: opts.sig ?? 'CPT',
    sig: opts.sig ?? 'CPT',
    tags: opts.tags ?? ['canon'],
    content: opts.content ?? `Body for ${title}`,
    fields: opts.fields ?? {},
    boundary: {
      state,
      ...defaultPermsForBoundaryState(state),
      clearance,
      summaryDigest: opts.boundary?.summaryDigest ?? title,
    },
    version: 1,
  };
}

test('7C.1 Optics & Refraction: Snell TIR echo-chamber detection, rain-shadow projection & Heimdall-strict hooks', () => {
  const clear = evaluateOpticalRefraction({ observerIndexMilli: 1000, sourceIndexMilli: 1050, incidenceDeg: 30 });
  assert.equal(clear.biasFlag, 'none');
  assert.equal(clear.totalInternalReflection, false);
  assert.equal(Number.isInteger(clear.refractedDeg), true);

  const biased = evaluateOpticalRefraction({ observerIndexMilli: 1400, sourceIndexMilli: 1000, incidenceDeg: 25 });
  assert.equal(biased.biasFlag, '[BIAS]');
  assert.equal(biased.requiresVerification, true);

  const tir = evaluateOpticalRefraction({ observerIndexMilli: 1600, sourceIndexMilli: 1000, incidenceDeg: 60, isClosedLoop: true });
  assert.equal(tir.totalInternalReflection, true);
  assert.equal(tir.biasFlag, '[BIAS/TIR]');
  assert.equal(tir.refractedDeg, 90);

  // Echo chamber loop report
  const loop = detectEchoChamberTir([
    { id: 'claim-a', indexMilli: 1700, incidenceDeg: 60 },
    { id: 'claim-b', indexMilli: 1000, incidenceDeg: 30 },
    { id: 'claim-c', indexMilli: 1650, incidenceDeg: 55 },
  ]);
  assert.equal(loop.isClosedLoop, true);
  assert.equal(loop.tirDetected, true);
  assert.ok(loop.flags.includes('[BIAS/TIR]'));
  assert.ok(loop.trappedTransitions.length >= 1);

  // Rain-shadow composition reuses mapRainShadowToEpistemicTbd without losing TBD_SENTINEL
  const rs = computeOrographicRainShadow({
    width: 6,
    height: 1,
    elevationMilli: [100, 300, 850, 400, 300, 300],
    windAzimuthDeg: 270,
  });
  const proj = projectOpticsOverRainShadow(rs, [800, 800, 800, 800, 800, 800], {
    observerIndexMilli: 1600,
    sourceIndexMilli: 1000,
    incidenceDeg: 60,
    isClosedLoop: true,
  });
  assert.equal(proj.optics.biasFlag, '[BIAS/TIR]');
  assert.ok(proj.projection.effectiveCertainty.includes(TBD_SENTINEL));

  // Opt-in hooks NEVER loosen Heimdall sealed/isolated denials
  const extLens = deriveHeimdallEpistemicLens('external:guest', 'external');
  const chVis = evaluateEpistemicChannelVisibility(extLens, 'sealed', 500, {
    observerIndexMilli: 1600,
    sourceIndexMilli: 1000,
    incidenceDeg: 60,
    isClosedLoop: true,
  });
  assert.equal(chVis.visible, false);
  assert.equal(chVis.biasFlag, '[BIAS/TIR]');
  assert.equal(chVis.requiresVerification, true);

  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-SEALED', 'Classified Ledger', {
      content: 'TOP_SECRET_OPTICS_CANARY',
      boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Sealed' },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-PUBLIC', 'Public Almanac', { content: 'Open weather observations.' }),
  });
  const world = engine.store.getWorld('default');
  const sealedCard = world.cards.get('ODIN-SEALED');

  const access = evaluateEpistemicAccess(world, sealedCard, {
    observer: 'external:reader',
    role: 'external',
    opticsInput: { observerIndexMilli: 1600, sourceIndexMilli: 1000, incidenceDeg: 60, isClosedLoop: true },
  });
  assert.equal(access.allowed, false);
  assert.equal(access.opticsFlag, '[BIAS/TIR]');

  const boxLid = evaluateEverydayBoxLidAccess(world, sealedCard, 'guest', {
    observerIndexMilli: 1600,
    sourceIndexMilli: 1000,
    incidenceDeg: 60,
    isClosedLoop: true,
  });
  assert.equal(boxLid.allowed, false);
  assert.equal(boxLid.opticsFlag, '[BIAS/TIR]');

  const pkt = buildEvidencePacket(engine, 'default', ['Public', 'Classified'], {
    observer: 'external:reader',
    role: 'external',
    opticsInput: { observerIndexMilli: 1600, sourceIndexMilli: 1000, incidenceDeg: 60, isClosedLoop: true },
  });
  assert.deepEqual(pkt.opticsFlags, ['[BIAS/TIR]']);
  assert.equal(JSON.stringify(pkt).includes('TOP_SECRET_OPTICS_CANARY'), false);
});

test('7C.2 Mycelium: shard trust/bandwidth rebalancing, peer throttling & zero secret foundry leaks', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p7c-mycelium-'));
  const romDir = path.join(tmpDir, 'rom');
  const foundryPath = path.join(tmpDir, 'foundry.jsonl');

  try {
    compileSealShardedRom(
      romDir,
      [
        makeCard('ODIN-PUB-1', 'Public Note', { content: 'Open data [TBD:metric]' }),
        makeCard('ODIN-GLD-1', 'Guild Spec', {
          content: 'Internal guild note [TBD:spec] [TBD:rate]',
          boundary: { state: 'open', clearance: 'known-to-related', summaryDigest: 'Guild' },
        }),
        makeCard('ODIN-SEC-1', 'Secret Vault', {
          content: 'CANARY_MYCELIUM_SECRET_8841',
          boundary: { state: 'sealed', clearance: 'author-only', summaryDigest: 'Secret' },
        }),
      ],
      [],
    );

    const consoleInst = new CartridgeConsole();
    const guildReader = consoleInst.mountCartridge('main', romDir, 'vault-assistant');
    const pager = new SlimeMoldChunkPager(guildReader, { maxHotChunks: 4 });
    const beacons = pager.getPinnedBeacons();
    const guildBeacon = beacons.find((b) => b.shard === 'guild');
    assert.ok(guildBeacon);
    pager.recordRspHeat(guildBeacon.chunkId, 600);

    const foundry = new FoundryJsonlLogger({ outputPath: foundryPath, allowedScope: 'guild' });
    const net = new MyceliumNetwork({
      initialTrustMilli: { public: 800, guild: 850, secret: 900 },
      initialBandwidthMilli: { public: 600, guild: 300, secret: 700 },
    });

    const reb1 = net.rebalanceVerificationBudgets({ pager, foundryLogger: foundry, cycleTick: 1 });
    assert.equal(reb1.totalBandwidthBeforeMilli, reb1.totalBandwidthAfterMilli);
    assert.equal(reb1.transfers.length, 1);
    assert.equal(reb1.transfers[0].fromShard, 'public');
    assert.equal(reb1.transfers[0].toShard, 'guild');
    assert.equal(reb1.transfers[0].loggedToFoundry, true);
    assert.equal(reb1.redactedSecretTransfers, 0);

    // Throttle unreliable peer and ensure it cannot receive bandwidth
    net.recordVerificationOutcome('guild', false, 600);
    assert.equal(net.getEntry('guild').throttled, true);
    const reb2 = net.rebalanceVerificationBudgets({
      visibleShards: ['public', 'guild', 'secret'],
      foundryLogger: foundry,
      cycleTick: 2,
    });
    assert.equal(reb2.throttledShards.includes('guild'), true);
    assert.equal(reb2.transfers.some((t) => t.toShard === 'guild'), false);

    // Secret shard transfers MUST be redacted from FoundryJsonlLogger
    const netSecret = new MyceliumNetwork({
      initialTrustMilli: { public: 800, guild: 800, secret: 800 },
      initialBandwidthMilli: { public: 600, guild: 500, secret: 400 },
    });
    // Force stress on secret via pager opened as creator
    const creatorReader = consoleInst.mountCartridge('creator', romDir, 'creator');
    const creatorPager = new SlimeMoldChunkPager(creatorReader, { maxHotChunks: 4 });
    const secBeacon = creatorPager.getPinnedBeacons().find((b) => b.shard === 'secret');
    assert.ok(secBeacon);
    creatorPager.recordRspHeat(secBeacon.chunkId, 900);
    const rebSec = netSecret.rebalanceVerificationBudgets({
      pager: creatorPager,
      foundryLogger: foundry,
      cycleTick: 3,
    });
    assert.ok(rebSec.redactedSecretTransfers >= 1);
    assert.equal(rebSec.transfers.some((t) => t.foundryScope === 'secret_redacted' && !t.loggedToFoundry), true);

    const validated = readAndValidateFoundryJsonl(foundryPath);
    assert.equal(validated.invalidLines, 0);
    assert.equal(JSON.stringify(validated.records).includes('CANARY_MYCELIUM_SECRET_8841'), false);
    assert.equal(JSON.stringify(validated.records).includes('"secret"'), false);

    consoleInst.closeAll();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('7C.3 Behavioral Control: SIS brake halts SES=1000, Basson activation, refractory + novelty reset & all hooks', () => {
  // High curiosity (SES=1000) with slammed brake (SIS=800) MUST halt
  const base = createDualControlState({ sesMilli: 1000, sisMilli: 800 });
  const halted = evaluateBehavioralControlStep(base, { cueMilli: 1000, contextFitMilli: 1000 });
  assert.equal(halted.decision, 'halt_brake');
  assert.equal(halted.allowed, false);
  assert.equal(halted.netDriveMilli, 0);

  // Basson activation proceeds with low brake & strong context fit
  const active = evaluateBehavioralControlStep(
    createDualControlState({ sesMilli: 650, sisMilli: 100 }),
    { cueMilli: 700, cueSignature: 'cue-1', contextFitMilli: 800 },
  );
  assert.equal(active.decision, 'proceed');
  assert.equal(active.allowed, true);
  assert.ok(active.nextState.momentumMilli > 0);

  // Post-completion refractory cooldown + novelty reset
  const cooled = evaluateBehavioralControlStep(active.nextState, { markCompleted: true, refractoryDurationTicks: 2 });
  assert.equal(cooled.decision, 'refractory_cooldown');
  assert.equal(cooled.allowed, false);
  const sameCue = evaluateBehavioralControlStep(cooled.nextState, { cueSignature: 'cue-1', noveltyMilli: 900 });
  assert.equal(sameCue.decision, 'refractory_cooldown');
  const novelCue = evaluateBehavioralControlStep(sameCue.nextState, { cueSignature: 'cue-2', noveltyMilli: 900, contextFitMilli: 800 });
  assert.equal(novelCue.refractoryResetByNovelty, true);
  assert.equal(novelCue.decision, 'proceed');
  assert.equal(novelCue.allowed, true);

  // Mimir lessons scar parsing
  const brakeInfo = computeSisBrakeFromMimirLessons(
    JSON.stringify({ blockedFields: ['a', 'b', 'c'], abandonedApproaches: ['x', 'y', 'z'] }),
  );
  assert.equal(brakeInfo.scarCount, 6);
  assert.equal(brakeInfo.sisBoostMilli, 720);

  // Hook 1: YmirOrgan stepMood halted by SIS brake
  const ymir = new YmirOrgan({ seed: 42 });
  const moodRes = ymir.stepMood(
    { curiosity: 950, coherence: 500, rest: 100, calibration_gap: 500 },
    [{ id: 't1', drive: 'curiosity', gapRef: 'gap:1', rationale: 'test', requestedShareMilli: 100 }],
    { behavioralControl: createDualControlState({ sesMilli: 950, sisMilli: 850 }) },
  );
  assert.equal(moodRes.moodAfter, 'Idle');
  assert.equal(moodRes.guard, 'behavioral_sis_brake');
  assert.equal(moodRes.behavioralDecision.decision, 'halt_brake');

  // Hook 2: BdiAgentRuntime intention gate
  const bdi = new BdiAgentRuntime();
  const gate = bdi.evaluateIntentionGate('agent-1', createDualControlState({ sesMilli: 900, sisMilli: 800 }));
  assert.equal(gate.allowed, false);

  // Hook 3: RSP kinetics hooks
  const rspState = { activeBuffer: [{ tag: '#Curiosity', ppm: 200_000 }], coreReservoir: [], equilibriumStress: 0 };
  const evalKin = evaluateMediumKinetics(rspState, { behavioralControl: createDualControlState({ sesMilli: 900, sisMilli: 800 }) });
  assert.equal(evalKin.behavioralDecision.decision, 'halt_brake');
  const stepKin = stepRspMedium(rspState, 1, { behavioralControl: createDualControlState({ sesMilli: 900, sisMilli: 800 }) });
  assert.equal(stepKin.behavioralDecision.decision, 'halt_brake');

  // Hook 4: sleepCycle short-circuits cleanly on SIS brake with zero mutations
  const engine = createEngine();
  engine.commands.card.create({ actor: 'creator:odin', card: makeCard('ODIN-SLEEP-1', 'Focal Node') });
  const sleepRes = runCoreSleepCycleStep({
    engine,
    behavioralControl: createDualControlState({ sesMilli: 1000, sisMilli: 850 }),
  });
  assert.equal(sleepRes.ok, false);
  assert.equal(sleepRes.progressed, false);
  assert.equal(sleepRes.appliedCount, 0);
  assert.equal(sleepRes.behavioralDecision.decision, 'halt_brake');

  // Hook 5: swarm runValkyrieFork halts on persistent Mimir failure scars
  const swarmEngine = createEngine();
  swarmEngine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-SCAR-1', 'Scarred Target', {
      fields: {
        odin_mimir_lessons_json: JSON.stringify({
          blockedFields: ['f1', 'f2', 'f3'],
          abandonedApproaches: ['a1', 'a2', 'a3'],
        }),
      },
    }),
  });
  const forkRes = runValkyrieFork(swarmEngine, {
    forkId: 'scar-test',
    focalNuid: 'ODIN-SCAR-1',
    goalSummary: 'Verify SIS scar brake',
    behavioralControl: createDualControlState({ sesMilli: 900, sisMilli: 100 }),
    planRound: () => {
      throw new Error('Should not execute round when SIS scars halt fork');
    },
  });
  assert.equal(forkRes.verdict, 'deferred_needs_info');
  assert.equal(forkRes.roundsExecuted, 0);
  assert.equal(forkRes.deleted, true);
});

test('7C.4 Echo State Relevance Cooling: cools beacons & habits while FactArena truths stay bit-identical', () => {
  const syms = new CognitiveSymbolTable();
  const arena = new FactArena(syms);
  const eid = syms.internEntity('ODIN-TRUTH-1');
  arena.setMilli(eid, syms.internKey('verified_metric'), 42_000);
  arena.setBool(eid, syms.internKey('canonical_flag'), true);
  const truthBefore = captureFactArenaValuesSnapshot(arena, [eid]);

  const r1 = new EchoStateReservoir({ capacity: 16, baselineHeatMilli: 100, initialHeatMilli: 800 });
  const r2 = new EchoStateReservoir({ capacity: 16, baselineHeatMilli: 100, initialHeatMilli: 800 });

  const beacons = [
    { chunkId: 'chunk-a', heatMilli: 900 },
    { chunkId: 'chunk-b', heatMilli: 650 },
  ];
  const coolReport = r1.coolBeaconList(beacons, 5);
  assert.ok(coolReport.meanHeatAfterMilli < coolReport.meanHeatBeforeMilli);
  assert.equal(beacons[0].heatMilli < 900, true);

  // Bit-exact replay parity
  const beacons2 = [
    { chunkId: 'chunk-a', heatMilli: 900 },
    { chunkId: 'chunk-b', heatMilli: 650 },
  ];
  const coolReport2 = r2.coolBeaconList(beacons2, 5);
  assert.deepEqual(coolReport, coolReport2);
  assert.deepEqual(beacons, beacons2);

  // Habit overlay + SituationalCortex.consolidateSleep opt-in hook
  const overlay = new ConceptHabitOverlay();
  overlay.importSnapshot({ offsets: { 'alpha->beta': 40 } });
  const cortex = new SituationalCortex();
  const sleepOut = cortex.consolidateSleep([], { echoCooling: r1, habitOverlay: overlay });
  assert.ok(typeof sleepOut.echoCoolingHeatMilli === 'number');
  assert.ok((sleepOut.echoDecayedHabitsCount ?? 0) >= 1);

  // Invariant: underlying FactArena truth values NEVER decay or mutate
  const check = verifyFactArenaValuesUnchanged(truthBefore, arena, [eid]);
  assert.equal(check.unchanged, true);
  assert.equal(check.mismatches, 0);
});

test('7C.5 Phase 7 close-out: repoStatusGenerator, odinDoctor readiness probe & end-to-end smoke probe', () => {
  const md = generateRepoStatusMarkdown({ repoRoot: REPO_ROOT, headSha: 'testsha' });
  for (const codename of [
    '**Midgard (Planetary)**',
    '**Bifröst (Optics)**',
    '**Ratatoskr**',
    '**Sköll & Hati**',
    '**Niflheim**',
    '**Syn**',
    '**Nótt**',
    '**Urðarbrunnr**',
    '**Forseti**',
    '**Rune**',
    '**Heimdall**',
  ]) {
    assert.equal(md.includes(codename), true, `Missing codename in status markdown: ${codename}`);
  }
  for (const techPath of [
    'sim/planetary/',
    'cognition/optics.ts',
    'myceliumNetwork.ts',
    'cognition/behavioralControl.ts',
    'cognition/relevance/echoStateCooling.ts',
    'infra/dataJitsuDefense.ts',
    'cognition/sleepCycle.ts',
    'cartridgeRomVault.ts',
    'cognition/relevance/',
  ]) {
    assert.equal(md.includes(techPath), true, `Missing domain-neutral path in status markdown: ${techPath}`);
  }
  assert.equal(md.includes('| opt-in |'), true);

  // Verify ASCII-safe Norse codename aliases & non-breaking legacy bindings
  assert.equal(Midgard, WorldRuntime);
  assert.equal(Bifrost, EventBus);
  assert.equal(MidgardPlanetary.codename, 'Midgard');
  assert.equal(BifrostOptics.codename, 'Bifröst');
  assert.equal(Ratatoskr, MyceliumNetwork);
  assert.equal(SkollHati.codename, 'Sköll & Hati');
  assert.equal(Niflheim, EchoStateReservoir);
  assert.equal(Syn.codename, 'Syn');
  assert.equal(Nott.codename, 'Nótt');
  assert.equal(Urd.codename, 'Urðarbrunnr');
  assert.equal(Forseti.codename, 'Forseti');

  const doc = runOdinDoctor({ repoRoot: REPO_ROOT });
  assert.equal(doc.ok, true, JSON.stringify(doc.checks));
  assert.equal(doc.checks.find((c) => c.id === 'phase7_organs_readiness')?.ok, true);
  assert.ok(doc.heapHeadroomMb >= 70, `Expected >= 70 MB headroom, got ${doc.heapHeadroomMb} MB`);

  const smoke = runPhase7OrgansSmokeProbe();
  assert.equal(smoke.ok, true);
  assert.equal(smoke.cmiSuppressedDuplicate, true);
  assert.equal(smoke.tirDetected, true);
  assert.equal(smoke.sisBrakeHalted, true);
  assert.equal(smoke.coolingReducedHeat, true);
});
