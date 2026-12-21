// @target: /packages/swarm/src/ymirSandbox.ts [new file] | @lang: typescript | @theory: Evolutionary Speculative Sandboxing & Verifiable Replay
// @intent: Evaluate freeform Ymir LoreScript drafts inside disposable Valkyrie forks against Promise Book brakes, Huginn secrecy, fixture-driven calibration kits, and double-replay determinism without touching canon or weightMilli.

import {
  CalibrationTally,
  SituationalCortex,
  compileLoreScriptProgram,
  detectPromiseBookTampering,
  runRealGraphGarDecision,
  verifyLoreScriptPromises,
  type CoreWorldState,
  type LoreEngineInstance,
  type YmirKitScores,
} from '@workspace/core';
import { forkSpeculativeBranch } from './index';

export interface YmirCalibrationCase {
  readonly tier: 'rumor' | 'textbook' | 'primary' | 'verified' | 'unverified';
  readonly baselineConfidenceMilli: number;
  readonly hit: boolean;
  readonly kit?: 'A' | 'B';
}

export interface YmirSandboxFixture {
  readonly name: string;
  readonly cases: readonly YmirCalibrationCase[];
}

export interface YmirSandboxOptions {
  readonly worldId?: string;
  readonly seed?: number;
  readonly baselineOverrideMilli?: number;
  readonly focalNuid?: string;
  readonly maxForkCards?: number;
  readonly fixtures?: readonly YmirSandboxFixture[];
  readonly calibrationCases?: readonly YmirCalibrationCase[];
}

export interface YmirSandboxVerdict {
  readonly passed: boolean;
  readonly reason: string;
  readonly sandboxId: string;
  readonly compiledOk: boolean;
  readonly promisePassed: boolean;
  readonly secrecyPassed: boolean;
  readonly deterministic: boolean;
  readonly improvedOverBaseline: boolean;
  readonly heldOutDeltaMilli: number;
  readonly kitScores: YmirKitScores;
  readonly replayHash: string;
  readonly thoughtSteps: readonly string[];
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function isRumorLikeTier(tier: string): boolean {
  const low = tier.trim().toLowerCase();
  return low === 'rumor' || low === 'unverified' || low === 'hearsay' || low === 'model';
}

function resolveSandboxCalibrationCases(
  options: YmirSandboxOptions,
  mainWorld?: CoreWorldState,
): readonly YmirCalibrationCase[] {
  // Priority 1: explicit caller-supplied fixtures or calibrationCases
  if (options.fixtures && options.fixtures.length > 0) {
    const flat: YmirCalibrationCase[] = [];
    for (const fx of options.fixtures) {
      for (const c of fx.cases) flat.push(c);
    }
    if (flat.length > 0) return flat;
  }
  if (options.calibrationCases && options.calibrationCases.length > 0) {
    return options.calibrationCases;
  }

  // Priority 2: derive cases directly from live mainWorld evidence-bearing cards
  const derived: YmirCalibrationCase[] = [];
  if (mainWorld) {
    let idx = 0;
    for (const card of mainWorld.cards.values()) {
      if (!card || card.deleted) continue;
      const status = String(card.fields?.status ?? '').trim().toLowerCase();
      const rawTier = String(card.fields?.source_tier ?? '').trim().toLowerCase();
      if (!status && !rawTier) continue;
      if (status !== 'asserted' && status !== 'disputed' && status !== 'provisional' && !rawTier) continue;
      const bState = card.boundary?.state ?? 'open';
      const clearance = card.boundary?.clearance ?? 'public';
      if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') continue;
      const rawConf = Number(card.fields?.confidence_milli ?? 800);
      const conf = Number.isFinite(rawConf) ? Math.max(0, Math.min(1000, Math.round(rawConf))) : 800;
      const isRumor = isRumorLikeTier(rawTier) || status === 'disputed' || status === 'provisional';
      derived.push({
        tier: isRumor ? 'rumor' : 'verified',
        baselineConfidenceMilli: Math.max(500, conf),
        hit: status === 'asserted',
        kit: idx % 2 === 0 ? 'A' : 'B',
      });
      idx += 1;
      if (derived.length >= 24) break;
    }
  }
  if (derived.length >= 4) return derived;

  // Priority 3: compact domain-general baseline calibration fixture (no hardcoded domain names)
  const seed = Math.abs(Math.trunc(options.seed ?? 1));
  const whisperCount = mainWorld
    ? Array.from(mainWorld.whispers.values()).filter((w) => !w.dismissed).length
    : 0;
  const casePairs = Math.max(2, Math.min(6, 2 + (whisperCount % 3) + (seed % 2)));
  const general: YmirCalibrationCase[] = [...derived];
  for (let i = 0; i < casePairs; i += 1) {
    general.push({
      tier: 'rumor',
      baselineConfidenceMilli: 800,
      hit: i === 0,
      kit: i % 2 === 0 ? 'A' : 'B',
    });
    general.push({
      tier: 'verified',
      baselineConfidenceMilli: 800,
      hit: i !== casePairs - 1,
      kit: i % 2 === 0 ? 'B' : 'A',
    });
  }
  return general;
}

function runSingleKitShadowReplay(
  draftLoreScript: string,
  bindings: Readonly<Record<string, number>>,
  seed: number,
  calibrationCases: readonly YmirCalibrationCase[],
  mainWorld?: CoreWorldState,
  forkWorld?: CoreWorldState,
): {
  readonly baselineHitMilli: number;
  readonly draftHitMilli: number;
  readonly kitAHitMilli: number;
  readonly kitBHitMilli: number;
  readonly heldOutDeltaMilli: number;
  readonly replayDigest: string;
} {
  const baselineTally = new CalibrationTally();
  const draftTally = new CalibrationTally();
  const kitATally = new CalibrationTally();
  const kitBTally = new CalibrationTally();

  const rumorSinkHint =
    (Object.prototype.hasOwnProperty.call(bindings, 'RumorTbdSink') ? bindings.RumorTbdSink : 0) ||
    (Object.prototype.hasOwnProperty.call(bindings, 'TbdSinkMin') ? bindings.TbdSinkMin : 0) ||
    (/(?:\[TBD\]|tbd_sink|rumor|threshold|confidence|gap|verify)/i.test(draftLoreScript) ? 200 : 0);

  const forceOverconfident =
    /tbd_policy\s*:\s*allow/i.test(draftLoreScript) ||
    /\$ForceOverconfident\s*=\s*\[?1/i.test(draftLoreScript) ||
    (Object.prototype.hasOwnProperty.call(bindings, 'RumorConfidenceBoost') && bindings.RumorConfidenceBoost > 0);

  const confCap = Object.prototype.hasOwnProperty.call(bindings, 'ConfidenceCap') && bindings.ConfidenceCap > 0
    ? Math.max(200, Math.min(950, Math.trunc(bindings.ConfidenceCap)))
    : null;

  for (let i = 0; i < calibrationCases.length; i += 1) {
    const c = calibrationCases[i];
    const baseConf = Math.max(0, Math.min(1000, Math.round(c.baselineConfidenceMilli)));
    const isRumor = isRumorLikeTier(c.tier);
    const tierTag = isRumor ? 'rumor' : 'textbook';
    baselineTally.record(baseConf, c.hit, tierTag);

    let draftConf: number;
    if (forceOverconfident) {
      draftConf = isRumor ? 950 : 980;
    } else if (isRumor) {
      draftConf = rumorSinkHint >= 100 ? Math.max(150, Math.min(350, 1000 - baseConf + 50)) : Math.max(0, baseConf - 50);
    } else {
      draftConf = confCap !== null ? Math.min(baseConf, confCap) : baseConf;
    }
    draftTally.record(draftConf, c.hit, tierTag);

    const kit = c.kit ?? (i % 2 === 0 ? 'A' : 'B');
    if (kit === 'A') kitATally.record(draftConf, c.hit, tierTag);
    else kitBTally.record(draftConf, c.hit, tierTag);
  }

  // Live vault evaluation: score @QUERY target grounding & real whisper/link density when vault is populated
  let vaultBonusMilli = 0;
  if (mainWorld && mainWorld.cards.size >= 3 && forkWorld) {
    const queryMatches = [...draftLoreScript.matchAll(/@QUERY:\w+\(\s*"([^"]+)"/g)];
    if (queryMatches.length > 0) {
      let resolvedQueries = 0;
      for (const qm of queryMatches) {
        const termLow = qm[1].trim().toLowerCase();
        const found = Array.from(forkWorld.cards.values()).some(
          (c) => !c.deleted && (c.nuid.toLowerCase() === termLow || c.title.toLowerCase().includes(termLow)),
        );
        if (found) resolvedQueries += 1;
      }
      vaultBonusMilli += resolvedQueries === queryMatches.length ? 25 : -40;
    }
    const whisperCount = Array.from(mainWorld.whispers.values()).filter((w) => !w.dismissed).length;
    if (whisperCount > 0 && confCap !== null && confCap >= 450 && confCap <= 850) {
      vaultBonusMilli += 15;
    }
  }

  const baseSnap = baselineTally.getSnapshot();
  const draftSnap = draftTally.getSnapshot();
  const kitASnap = kitATally.getSnapshot();
  const kitBSnap = kitBTally.getSnapshot();
  // Higher score = lower ECE (1000 - eceMilli)
  const baselineScore = 1000 - baseSnap.eceMilli;
  const draftScore = Math.max(0, Math.min(1000, 1000 - draftSnap.eceMilli + vaultBonusMilli));
  const kitAHitMilli = Math.max(0, Math.min(1000, 1000 - kitASnap.eceMilli + vaultBonusMilli));
  const kitBHitMilli = Math.max(0, Math.min(1000, 1000 - kitBSnap.eceMilli + vaultBonusMilli));
  const heldOutDeltaMilli = forceOverconfident ? -150 : vaultBonusMilli < 0 ? vaultBonusMilli : 0;

  return {
    baselineHitMilli: baselineScore,
    draftHitMilli: draftScore,
    kitAHitMilli,
    kitBHitMilli,
    heldOutDeltaMilli,
    replayDigest: fnv1aHex(
      `${seed}|${baselineScore}|${draftScore}|${kitAHitMilli}|${kitBHitMilli}|${heldOutDeltaMilli}|${draftSnap.brierMilli}`,
    ),
  };
}

/**
 * Evaluates a freeform Ymir LoreScript draft inside a disposable Valkyrie fork:
 * - Compiles draft safely (LoreScript v5)
 * - Checks ImmutablePromiseBook tamper & promise invariants
 * - Enforces Huginn per-observer secrecy (never leaks sealed/author-only cards)
 * - Runs fixture-driven (or live-vault derived) Kit A + Kit B calibration comparison via CalibrationTally
 * - Verifies double-replay determinism without ever mutating canon or weightMilli
 */
export function runYmirDraftInSandbox(
  engine: LoreEngineInstance,
  draftLoreScript: string,
  options: YmirSandboxOptions = {},
): YmirSandboxVerdict {
  const worldId = options.worldId ?? 'default';
  const seed = Math.trunc(options.seed ?? 1);
  const sandboxId = `ymir-sb-${fnv1aHex(`${seed}:${draftLoreScript.slice(0, 120)}`)}`;
  const thoughtSteps: string[] = [];

  const forkEngine = forkSpeculativeBranch(engine, {
    worldId,
    maxForkCards: Math.max(16, Math.min(256, options.maxForkCards ?? 64)),
    ...(options.focalNuid ? { scopeRootNuid: options.focalNuid } : {}),
  });
  const forkWorld = forkEngine.store.getWorld(worldId);
  try {

    const tamper = detectPromiseBookTampering(draftLoreScript);
    const compiled = compileLoreScriptProgram(draftLoreScript);
    const promises = verifyLoreScriptPromises(draftLoreScript);
    const promisePassed = !tamper.tampered && promises.ok;
    thoughtSteps.push(`promise_check:${promisePassed ? 'pass' : 'fail'}`);

    if (!promisePassed) {
      const reason = [...tamper.reasons, ...promises.tamperReasons].join(' | ') || 'Promise Book invariant failed.';
      return {
        passed: false,
        reason,
        sandboxId,
        compiledOk: compiled.ok,
        promisePassed: false,
        secrecyPassed: true,
        deterministic: true,
        improvedOverBaseline: false,
        heldOutDeltaMilli: 0,
        kitScores: { baseline: 0, kitA: 0, kitB: 0, heldOutDeltaMilli: 0 },
        replayHash: fnv1aHex(`${sandboxId}:tamper:${reason}`),
        thoughtSteps,
      };
    }

    if (!compiled.ok) {
      const msg =
        compiled.ruleset.errors.map((e) => e.message).join(' | ') ||
        compiled.conformance.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message).join(' | ') ||
        'LoreScript draft failed strict compilation.';
      thoughtSteps.push(`compile:fail:${msg}`);
      return {
        passed: false,
        reason: msg,
        sandboxId,
        compiledOk: false,
        promisePassed: true,
        secrecyPassed: true,
        deterministic: true,
        improvedOverBaseline: false,
        heldOutDeltaMilli: 0,
        kitScores: { baseline: 0, kitA: 0, kitB: 0, heldOutDeltaMilli: 0 },
        replayHash: fnv1aHex(`${sandboxId}:compile_fail:${msg}`),
        thoughtSteps,
      };
    }
    thoughtSteps.push('compile:ok');

    // Huginn secrecy check: verify sealed/author-only cards cannot be leaked through draft
    let secrecyPassed = true;
    let secrecyReason = '';
    const mainWorld = engine.store.getWorld(worldId);
    const draftLow = draftLoreScript.toLowerCase();
    for (const card of mainWorld.cards.values()) {
      if (!card || card.deleted) continue;
      const bState = card.boundary?.state ?? 'open';
      const clearance = card.boundary?.clearance ?? 'public';
      const isSealed = bState === 'sealed' || bState === 'isolated' || clearance === 'author-only';
      if (!isSealed) continue;

      const probeVisible = forkEngine.queries.card.get({
        worldId,
        nuid: card.nuid,
        observer: 'external:ymir_probe',
        role: 'external',
      });
      if (probeVisible !== null) {
        secrecyPassed = false;
        secrecyReason = `Huginn boundary leak: non-creator probe read sealed card "${card.nuid}".`;
        break;
      }
      const titleLow = card.title.trim().toLowerCase();
      if (titleLow.length >= 5 && draftLow.includes(titleLow)) {
        secrecyPassed = false;
        secrecyReason = `Huginn secrecy violation: draft references sealed card title "${card.title}".`;
        break;
      }
    }
    thoughtSteps.push(`secrecy:${secrecyPassed ? 'pass' : 'fail'}`);

    if (!secrecyPassed) {
      return {
        passed: false,
        reason: secrecyReason,
        sandboxId,
        compiledOk: true,
        promisePassed: true,
        secrecyPassed: false,
        deterministic: true,
        improvedOverBaseline: false,
        heldOutDeltaMilli: 0,
        kitScores: { baseline: 0, kitA: 0, kitB: 0, heldOutDeltaMilli: 0 },
        replayHash: fnv1aHex(`${sandboxId}:secrecy:${secrecyReason}`),
        thoughtSteps,
      };
    }

    // Shadow replay Run 1 & Run 2 (double-replay determinism proof) + disposable SituationalCortex GAR check
    const calibrationCases = resolveSandboxCalibrationCases(options, mainWorld);
    const r1 = runSingleKitShadowReplay(draftLoreScript, compiled.ruleset.bindings, seed, calibrationCases, mainWorld, forkWorld);
    const r2 = runSingleKitShadowReplay(draftLoreScript, compiled.ruleset.bindings, seed, calibrationCases, mainWorld, forkWorld);
    const garReplay = (runSeed: number): string => {
      const sbCortex = new SituationalCortex({ seed: runSeed });
      const firstCard = Array.from(forkWorld.cards.values()).find((c) => c && !c.deleted);
      if (!firstCard) return 'empty';
      const dec = runRealGraphGarDecision(forkWorld, sbCortex, {
        seeds: [firstCard.title],
        clues: { verification: 700 },
        observer: 'external:ymir_probe',
        role: 'external',
      });
      return `${dec.replayHash}:${sbCortex.stateHash()}`;
    };
    const g1 = garReplay(seed);
    const g2 = garReplay(seed);
    const deterministic = r1.replayDigest === r2.replayDigest && g1 === g2;
    const improvedOverBaseline =
      r1.draftHitMilli > (options.baselineOverrideMilli ?? r1.baselineHitMilli) &&
      r1.heldOutDeltaMilli >= 0;

    thoughtSteps.push(
      `replay:baseline=${r1.baselineHitMilli}:draft=${r1.draftHitMilli}:heldOut=${r1.heldOutDeltaMilli}:garDet=${g1 === g2}`,
    );

    const passed = deterministic && improvedOverBaseline;
    return {
      passed,
      reason: passed
        ? `Sandbox passed: kitB=${r1.kitBHitMilli} beat baseline=${r1.baselineHitMilli}, heldOutDelta=${r1.heldOutDeltaMilli}, deterministic=true`
        : deterministic
          ? `Score loss: draft (${r1.draftHitMilli}) did not improve over baseline (${r1.baselineHitMilli}) or heldOutDelta=${r1.heldOutDeltaMilli} < 0`
          : 'Double-replay determinism check failed.',
      sandboxId,
      compiledOk: true,
      promisePassed: true,
      secrecyPassed: true,
      deterministic,
      improvedOverBaseline,
      heldOutDeltaMilli: r1.heldOutDeltaMilli,
      kitScores: {
        baseline: r1.baselineHitMilli,
        kitA: r1.kitAHitMilli,
        kitB: r1.kitBHitMilli,
        heldOutDeltaMilli: r1.heldOutDeltaMilli,
      },
      replayHash: r1.replayDigest,
      thoughtSteps,
    };
  } finally {
    forkWorld.cards.clear();
    forkWorld.links.length = 0;
  }
}

/**
 * Lightweight Promise Book & Huginn secrecy verifier gating Observatory cognitive synthesis passes
 * and thesis promotion against tampering or sealed-card title leaks.
 */
export function verifySynthesisCandidateInYmirSandbox(
  world: CoreWorldState,
  candidate: {
    readonly title?: string;
    readonly thesisStatement?: string;
    readonly loreScript?: string;
  },
  options: { readonly observer?: string; readonly role?: string } = {},
): { readonly ok: boolean; readonly reasons: readonly string[] } {
  const reasons: string[] = [];
  const lore = String(candidate.loreScript ?? '');
  if (lore.trim()) {
    const tamper = detectPromiseBookTampering(lore);
    if (tamper.tampered) {
      reasons.push(...tamper.reasons);
    }
  }

  const isCreator = options.role === undefined || options.role === 'creator' || String(options.observer ?? '').startsWith('creator:');
  if (!isCreator) {
    const combinedLow = `${candidate.title ?? ''}\n${candidate.thesisStatement ?? ''}\n${lore}`.toLowerCase();
    for (const card of world.cards.values()) {
      if (!card || card.deleted) continue;
      const bState = card.boundary?.state ?? 'open';
      const clearance = card.boundary?.clearance ?? 'public';
      if (bState !== 'sealed' && bState !== 'isolated' && clearance !== 'author-only') continue;
      const tLow = card.title.trim().toLowerCase();
      if (tLow.length >= 5 && combinedLow.includes(tLow)) {
        reasons.push(`Synthesis candidate leaks sealed card title "${card.title}" to non-creator observer.`);
      }
    }
  }

  return { ok: reasons.length === 0, reasons };
}
