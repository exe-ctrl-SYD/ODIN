// @target: /packages/core/src/cognition/runeDescent.ts [new file] | @lang: typescript | @theory: Predictive Coding, Delta Rule & Integer Calibration
// @intent: Record concept-only predictions, score outcomes against hard verifiers, track integer CalibrationTally (Brier/ECE), and update ConceptHabitOverlay cleanly during sleep.

import {
  isCardNuidKey,
  type HardVerifierKind,
  type WeightChangeEvent,
} from '../lorescript/v5/promises';
import type { ObserverRole } from '../knowledge/huginn/chokePoint';
import type { ConceptHabitOverlay } from './conceptHabitOverlay';

export interface ConceptPredictionRecord {
  readonly id: string;
  readonly step: number;
  readonly conceptKeys: readonly string[];
  readonly statedConfidenceMilli: number;
  readonly tbdSinkMilli: number;
  readonly sourceTier: string;
  readonly skuldExploreShareMilli: number;
  readonly attentionHash: string;
}

export interface VerifiedConceptOutcome {
  readonly predictionId: string;
  readonly observedConcepts: readonly string[];
  readonly hit: boolean;
  readonly hardVerifier: HardVerifierKind;
  readonly citationId: string;
}

export interface CalibrationBucketStat {
  readonly bucketIndex: number;
  readonly minMilli: number;
  readonly maxMilli: number;
  readonly count: number;
  readonly hits: number;
  readonly sumStatedMilli: number;
  readonly meanStatedMilli: number;
  readonly hitRateMilli: number;
}

export interface CalibrationTierStat {
  readonly tier: string;
  readonly count: number;
  readonly hits: number;
  readonly sumStatedMilli: number;
  readonly hitRateMilli: number;
  readonly gapMilli: number;
}

export interface CalibrationTallySnapshot {
  readonly totalSamples: number;
  readonly brierMilli: number;
  readonly eceMilli: number;
  readonly buckets: readonly CalibrationBucketStat[];
  readonly tiers: Readonly<Record<string, CalibrationTierStat>>;
}

interface CalibrationSample {
  readonly statedMilli: number;
  readonly hit: boolean;
  readonly tier: string;
}

function clampInt(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

/**
 * Pure integer CalibrationTally tracking prediction accuracy per confidence decile
 * (including exact 750-850 sub-bucket queries) and per source tier, yielding Brier/ECE
 * and Ymir's calibration_gap drive.
 */
export class CalibrationTally {
  private samples: CalibrationSample[] = [];

  public record(statedConfidenceMilli: number, hit: boolean, sourceTier = 'report'): void {
    const statedMilli = clampInt(statedConfidenceMilli, 0, 1000);
    const tier = String(sourceTier || 'report').trim().toLowerCase() || 'report';
    this.samples.push({ statedMilli, hit: Boolean(hit), tier });
  }

  public getRangeAccuracy(loMilli: number, hiMilli: number): {
    readonly count: number;
    readonly hits: number;
    readonly hitRateMilli: number;
    readonly meanStatedMilli: number;
  } {
    let count = 0;
    let hits = 0;
    let sumStated = 0;
    for (const s of this.samples) {
      if (s.statedMilli >= loMilli && s.statedMilli <= hiMilli) {
        count += 1;
        if (s.hit) hits += 1;
        sumStated += s.statedMilli;
      }
    }
    return {
      count,
      hits,
      hitRateMilli: count > 0 ? Math.floor((hits * 1000) / count) : 0,
      meanStatedMilli: count > 0 ? Math.floor(sumStated / count) : 0,
    };
  }

  public getSnapshot(): CalibrationTallySnapshot {
    const buckets: CalibrationBucketStat[] = [];
    const tierAccum: Record<string, { count: number; hits: number; sumStatedMilli: number }> = Object.create(null);

    const bCounts = new Int32Array(10);
    const bHits = new Int32Array(10);
    const bSum = new Int32Array(10);

    let brierSum = 0;
    for (const s of this.samples) {
      const idx = Math.min(9, Math.max(0, Math.floor(s.statedMilli / 100)));
      bCounts[idx] += 1;
      if (s.hit) bHits[idx] += 1;
      bSum[idx] += s.statedMilli;

      const target = s.hit ? 1000 : 0;
      const diff = s.statedMilli - target;
      brierSum += Math.floor((diff * diff) / 1000);

      if (!Object.prototype.hasOwnProperty.call(tierAccum, s.tier)) {
        tierAccum[s.tier] = { count: 0, hits: 0, sumStatedMilli: 0 };
      }
      tierAccum[s.tier].count += 1;
      if (s.hit) tierAccum[s.tier].hits += 1;
      tierAccum[s.tier].sumStatedMilli += s.statedMilli;
    }

    let weightedGapSum = 0;
    for (let i = 0; i < 10; i += 1) {
      const cnt = bCounts[i];
      const meanStated = cnt > 0 ? Math.floor(bSum[i] / cnt) : 0;
      const hitRate = cnt > 0 ? Math.floor((bHits[i] * 1000) / cnt) : 0;
      weightedGapSum += cnt * Math.abs(meanStated - hitRate);
      buckets.push({
        bucketIndex: i,
        minMilli: i * 100,
        maxMilli: i === 9 ? 1000 : i * 100 + 99,
        count: cnt,
        hits: bHits[i],
        sumStatedMilli: bSum[i],
        meanStatedMilli: meanStated,
        hitRateMilli: hitRate,
      });
    }

    const tiers: Record<string, CalibrationTierStat> = {};
    for (const k of Object.keys(tierAccum).sort()) {
      const t = tierAccum[k];
      const meanStated = t.count > 0 ? Math.floor(t.sumStatedMilli / t.count) : 0;
      const hitRate = t.count > 0 ? Math.floor((t.hits * 1000) / t.count) : 0;
      tiers[k] = {
        tier: k,
        count: t.count,
        hits: t.hits,
        sumStatedMilli: t.sumStatedMilli,
        hitRateMilli: hitRate,
        gapMilli: Math.abs(meanStated - hitRate),
      };
    }

    const total = this.samples.length;
    return {
      totalSamples: total,
      brierMilli: total > 0 ? Math.floor(brierSum / total) : 0,
      eceMilli: total > 0 ? Math.floor(weightedGapSum / total) : 0,
      buckets,
      tiers,
    };
  }

  /** Computes an integer calibration_gap drive + trace reason for Ymir's Want Trace Book. */
  public computeCalibrationGapDrive(): {
    readonly intensityMilli: number;
    readonly traceReason: string;
    readonly overconfidentTier: string | null;
    readonly sampleCount: number;
  } {
    const snap = this.getSnapshot();
    if (snap.totalSamples === 0) {
      return {
        intensityMilli: 0,
        traceReason: 'no_calibration_samples',
        overconfidentTier: null,
        sampleCount: 0,
      };
    }
    let worstTier: string | null = null;
    let worstGap = -1;
    for (const tierName of Object.keys(snap.tiers)) {
      const t = snap.tiers[tierName];
      if (t.gapMilli > worstGap) {
        worstGap = t.gapMilli;
        worstTier = tierName;
      }
    }
    const intensityMilli = clampInt(Math.max(snap.eceMilli, worstGap), 0, 1000);
    return {
      intensityMilli,
      traceReason: worstTier
        ? `calibration_miss:${worstTier}:gap=${worstGap}`
        : `calibration_ece:${snap.eceMilli}`,
      overconfidentTier: worstTier,
      sampleCount: snap.totalSamples,
    };
  }

  public checkpoint(): number {
    return this.samples.length;
  }

  public rollback(lengthCursor: number): void {
    if (lengthCursor >= 0 && lengthCursor < this.samples.length) {
      this.samples.length = lengthCursor;
    }
  }
}

export interface RuneDescentSleepStepOptions {
  readonly sleepStep: number;
  readonly decayMilli?: number;
  readonly skuldMinShareMilli?: number;
  readonly role?: ObserverRole;
}

export interface RuneDescentSleepStepResult {
  readonly appliedEvents: readonly WeightChangeEvent[];
  readonly rejectedReasons: readonly string[];
  readonly calibrationSummary: CalibrationTallySnapshot;
  readonly snapshotHash: string;
}

/**
 * Runs one atomic Rune Descent consolidation step:
 * 1. Snapshots overlay + CalibrationTally before edits.
 * 2. Rejects any prediction or observed concept carrying a card NUID or non-creator secret.
 * 3. Scores predictions against hard verifiers, applying bounded (<= +-10) surprise & counterfactual deltas.
 * 4. Applies gentle decay to unblamed stale concepts and records calibration tallies.
 */
export function runRuneDescentSleepStep(
  overlay: ConceptHabitOverlay,
  tally: CalibrationTally,
  predictions: readonly ConceptPredictionRecord[],
  outcomes: readonly VerifiedConceptOutcome[],
  options: RuneDescentSleepStepOptions,
): RuneDescentSleepStepResult {
  const overlaySnap = overlay.checkpoint(`rune_step_${options.sleepStep}`);
  const tallyCursor = tally.checkpoint();

  const outcomeById = new Map<string, VerifiedConceptOutcome>();
  for (const out of outcomes) {
    if (out && out.predictionId) outcomeById.set(out.predictionId, out);
  }

  const appliedEvents: WeightChangeEvent[] = [];
  const rejectedReasons: string[] = [];
  const reinforcedConcepts = new Set<string>();
  const minExplore = clampInt(options.skuldMinShareMilli ?? 100, 0, 500);

  try {
    for (const pred of predictions) {
      const outcome = outcomeById.get(pred.id);
      if (!outcome) continue;

      if (pred.conceptKeys.some((k) => isCardNuidKey(k)) || outcome.observedConcepts.some((k) => isCardNuidKey(k))) {
        rejectedReasons.push(`Rejected prediction "${pred.id}": concept-only invariant forbids card NUIDs.`);
        continue;
      }

      if (pred.skuldExploreShareMilli < minExplore) {
        rejectedReasons.push(
          `Warning on "${pred.id}": skuldExploreShareMilli=${pred.skuldExploreShareMilli} below ${minExplore}.`,
        );
      }

      tally.record(pred.statedConfidenceMilli, outcome.hit, pred.sourceTier);

      const observedSet = new Set(outcome.observedConcepts.map((c) => c.trim().toLowerCase()).filter(Boolean));
      const predictedSet = new Set(pred.conceptKeys.map((c) => c.trim().toLowerCase()).filter(Boolean));
      const outcomeScore = outcome.hit ? 1000 : 0;
      const surprise = outcomeScore - clampInt(pred.statedConfidenceMilli, 0, 1000);
      const rawStep = surprise >= 0 ? Math.max(2, Math.floor(surprise / 50)) : Math.min(-2, Math.ceil(surprise / 50));
      const boundedStep = clampInt(rawStep, -10, 10);

      for (const cKey of predictedSet) {
        if (!cKey) continue;
        const delta = observedSet.has(cKey) ? Math.max(1, Math.min(10, Math.abs(boundedStep))) : boundedStep;
        if (delta === 0) continue;
        const applyRes = overlay.applyWeightChange({
          conceptKey: cKey,
          deltaMilli: delta,
          hardVerifier: outcome.hardVerifier,
          verifierRef: outcome.citationId,
          snapshotId: overlaySnap.snapshotId,
          sleepStep: options.sleepStep,
        });
        if (applyRes.ok && applyRes.event) {
          appliedEvents.push(applyRes.event);
          reinforcedConcepts.add(cKey);
        } else {
          rejectedReasons.push(...applyRes.reasons);
        }
      }

      // Counterfactual credit: observed true concepts missed by prediction still gain small positive attention
      for (const missed of observedSet) {
        if (predictedSet.has(missed)) continue;
        const cfRes = overlay.applyWeightChange({
          conceptKey: missed,
          deltaMilli: 5,
          hardVerifier: outcome.hardVerifier,
          verifierRef: `${outcome.citationId}:counterfactual`,
          snapshotId: overlaySnap.snapshotId,
          sleepStep: options.sleepStep,
        });
        if (cfRes.ok && cfRes.event) {
          appliedEvents.push(cfRes.event);
          reinforcedConcepts.add(missed);
        } else {
          rejectedReasons.push(...cfRes.reasons);
        }
      }
    }

    const decayMilli = options.decayMilli ?? 1;
    if (decayMilli > 0) {
      overlay.applyDecay(decayMilli, reinforcedConcepts);
    }

    return {
      appliedEvents,
      rejectedReasons,
      calibrationSummary: tally.getSnapshot(),
      snapshotHash: overlay.snapshotHash(),
    };
  } catch (err) {
    overlay.rollback(overlaySnap);
    tally.rollback(tallyCursor);
    throw err;
  }
}

export interface ExtrapolationPrediction {
  readonly id: string;
  readonly subject: string;
  readonly expectedPredicate: string;
  readonly expectedObject: string;
  readonly justifyingMentionIds: readonly string[];
  readonly confidenceMilli: number;
  status: 'open' | 'confirmed' | 'refuted';
  resolvedTick?: number;
  evidenceNote?: string;
}

export interface ExtrapolationRecheckTriple {
  readonly subject: string;
  readonly predicate: string;
  readonly object: string;
  readonly negated?: boolean;
}

/**
 * Pure ledger for checkable extrapolation predictions logged from own-memory patterns
 * and re-evaluated on subsequent ingest/sleep without crashing on failed predictions.
 */
export class ExtrapolationPredictionLedger {
  private readonly entries = new Map<string, ExtrapolationPrediction>();

  public recordPrediction(input: {
    id: string;
    subject: string;
    expectedPredicate: string;
    expectedObject: string;
    justifyingMentionIds: readonly string[];
    confidenceMilli?: number;
  }): ExtrapolationPrediction {
    const clean: ExtrapolationPrediction = {
      id: String(input.id).trim(),
      subject: String(input.subject).trim().toLowerCase(),
      expectedPredicate: String(input.expectedPredicate).trim().toLowerCase(),
      expectedObject: String(input.expectedObject).trim().toLowerCase(),
      justifyingMentionIds: [...input.justifyingMentionIds],
      confidenceMilli: clampInt(input.confidenceMilli ?? 600, 50, 950),
      status: 'open',
    };
    this.entries.set(clean.id, clean);
    return clean;
  }

  public recheckPredictionsAgainstTriples(
    triples: readonly ExtrapolationRecheckTriple[],
    tick = 0,
  ): {
    readonly confirmed: readonly ExtrapolationPrediction[];
    readonly refuted: readonly ExtrapolationPrediction[];
    readonly pendingCount: number;
  } {
    const confirmed: ExtrapolationPrediction[] = [];
    const refuted: ExtrapolationPrediction[] = [];

    for (const pred of this.entries.values()) {
      if (pred.status !== 'open') continue;
      for (const t of triples) {
        const subj = t.subject.trim().toLowerCase();
        const predName = t.predicate.trim().toLowerCase();
        const obj = t.object.trim().toLowerCase();
        if (subj !== pred.subject || predName !== pred.expectedPredicate) continue;
        if (obj === pred.expectedObject && !t.negated) {
          pred.status = 'confirmed';
          pred.resolvedTick = tick;
          pred.evidenceNote = `Confirmed by triple ${subj}>>${predName}>>${obj}`;
          confirmed.push(pred);
          break;
        }
        if ((obj === pred.expectedObject && t.negated) || (obj !== pred.expectedObject && predName === 'is_a')) {
          pred.status = 'refuted';
          pred.resolvedTick = tick;
          pred.evidenceNote = `Refuted by triple ${subj}>>${t.negated ? 'not_' : ''}${predName}>>${obj}`;
          refuted.push(pred);
          break;
        }
      }
    }

    let pendingCount = 0;
    for (const pred of this.entries.values()) {
      if (pred.status === 'open') pendingCount += 1;
    }
    return { confirmed, refuted, pendingCount };
  }

  public listOpen(): readonly ExtrapolationPrediction[] {
    const out: ExtrapolationPrediction[] = [];
    for (const pred of this.entries.values()) {
      if (pred.status === 'open') out.push(pred);
    }
    return out;
  }

  public getStats(): { open: number; confirmed: number; refuted: number; total: number } {
    let open = 0;
    let confirmed = 0;
    let refuted = 0;
    for (const p of this.entries.values()) {
      if (p.status === 'open') open += 1;
      else if (p.status === 'confirmed') confirmed += 1;
      else if (p.status === 'refuted') refuted += 1;
    }
    return { open, confirmed, refuted, total: this.entries.size };
  }
}
