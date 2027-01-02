// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/curiosityQueue.ts | @lang: typescript | @theory: Budgeted Active Inquiry, Integer VOI/Cost Ranking & Island Quota Scheduling
// @intent: Wave W5 Frontier Leap 2 — Aggregate [TBD] frontiers, Bragi skippedTbdIds, orphan zero-receipt nodes, low-corroboration provisionals, and opaque assertion seams into a bounded 64-entry CuriosityQueue with integer VOI/cost scoring, exponential tick cooldowns, clearance gating, and 1/5 islandQuota.

import { compareCodeUnit } from '../kernel/fixedMath';
import type {
  EpistemicGapScanResult,
  LexicalSeedGapScanResult,
} from '../knowledge/huginn/epistemicGapScanner';
import type { CoreNodeBoundary, FieldVisibility } from '../persistence/store';
import { computeValueOfInformation, type CompiledBayesNet } from './bayesian';
import { isContainerBoundaryVisibleToObserver } from './containerTree';
import { sanitizeCreditKey } from './lexicalCreditLedger';

export const DEFAULT_CURIOSITY_QUEUE_CAP = 64 as const;
export const DEFAULT_CURIOSITY_TOP_K = 3 as const;
export const DEFAULT_CURIOSITY_ISLAND_QUOTA_INTERVAL = 5 as const;
export const DEFAULT_CURIOSITY_BASE_COOLDOWN_TICKS = 2 as const;

export type CuriosityGapSource =
  | 'tbd_frontier'
  | 'bragi_skipped_tbd'
  | 'orphan_zero_receipt'
  | 'low_corroboration_provisional'
  | 'opaque_assertion_seam';

export interface CuriosityGapCandidate {
  readonly gapId: string;
  readonly source: CuriosityGapSource;
  readonly nodeId: string;
  readonly question: string;
  readonly downstreamBlastRadius: number;
  readonly uncertaintyMilli: number;
  readonly probeCostMilli: number;
  readonly isDisconnectedComponent?: boolean;
  readonly boundary?: CoreNodeBoundary;
}

export interface CuriosityQueueEntry extends CuriosityGapCandidate {
  readonly curiosityScoreMilli: number;
  attemptCount: number;
  lastAttemptTick: number | null;
}

export interface CuriositySelectionResult {
  readonly enabled: boolean;
  readonly selected: readonly CuriosityQueueEntry[];
  readonly skippedCooldownIds: readonly string[];
  readonly skippedClearanceCount: number;
}

/**
 * Pure integer VOI/cost curiosity scoring formula:
 * `floor((downstreamBlastRadius * uncertaintyMilli * clearancePermitted) / max(1, probeCostMilli))`
 */
export function computeCuriosityScoreMilli(input: {
  readonly downstreamBlastRadius: number;
  readonly uncertaintyMilli: number;
  readonly clearancePermitted: boolean;
  readonly probeCostMilli: number;
}): number {
  if (!input.clearancePermitted) return 0;
  const blast = Math.max(0, Math.trunc(Number.isFinite(input.downstreamBlastRadius) ? input.downstreamBlastRadius : 0));
  const unc = Math.max(0, Math.min(1000, Math.trunc(Number.isFinite(input.uncertaintyMilli) ? input.uncertaintyMilli : 0)));
  const cost = Math.max(1, Math.trunc(Number.isFinite(input.probeCostMilli) ? input.probeCostMilli : 1));
  return Math.floor((blast * unc) / cost);
}

/**
 * Bounded active-inquiry queue (cap 64) with integer VOI/cost scoring, optional Bayesian
 * `computeValueOfInformation` boost, per-gap exponential tick cooldown, clearance non-interference,
 * and 1-of-5 `islandQuota` reserving slots for disconnected components.
 */
export class CuriosityQueue {
  public readonly maxEntries: number;
  public readonly baseCooldownTicks: number;
  public readonly islandQuotaInterval: number;
  private readonly entries = new Map<string, CuriosityQueueEntry>();
  private emittedSlotCount = 0;

  constructor(options: {
    readonly maxEntries?: number;
    readonly baseCooldownTicks?: number;
    readonly islandQuotaInterval?: number;
  } = {}) {
    this.maxEntries = Math.max(
      1,
      Math.min(DEFAULT_CURIOSITY_QUEUE_CAP, Math.trunc(options.maxEntries ?? DEFAULT_CURIOSITY_QUEUE_CAP)),
    );
    this.baseCooldownTicks = Math.max(
      1,
      Math.trunc(options.baseCooldownTicks ?? DEFAULT_CURIOSITY_BASE_COOLDOWN_TICKS),
    );
    this.islandQuotaInterval = Math.max(
      2,
      Math.trunc(options.islandQuotaInterval ?? DEFAULT_CURIOSITY_ISLAND_QUOTA_INTERVAL),
    );
  }

  public get size(): number {
    return this.entries.size;
  }

  public getEntry(gapId: string): CuriosityQueueEntry | undefined {
    const key = sanitizeCreditKey(gapId);
    const hit = this.entries.get(key);
    return hit ? { ...hit } : undefined;
  }

  public enqueue(candidate: CuriosityGapCandidate): boolean {
    const gapId = sanitizeCreditKey(candidate.gapId);
    if (!gapId) return false;
    const nodeId = sanitizeCreditKey(candidate.nodeId) || gapId;
    const score = computeCuriosityScoreMilli({
      downstreamBlastRadius: candidate.downstreamBlastRadius,
      uncertaintyMilli: candidate.uncertaintyMilli,
      clearancePermitted: true,
      probeCostMilli: candidate.probeCostMilli,
    });
    const existing = this.entries.get(gapId);
    const next: CuriosityQueueEntry = {
      gapId,
      source: candidate.source,
      nodeId,
      question: String(candidate.question ?? '').trim().slice(0, 200),
      downstreamBlastRadius: Math.max(0, Math.trunc(candidate.downstreamBlastRadius)),
      uncertaintyMilli: Math.max(0, Math.min(1000, Math.trunc(candidate.uncertaintyMilli))),
      probeCostMilli: Math.max(1, Math.trunc(candidate.probeCostMilli)),
      isDisconnectedComponent: Boolean(candidate.isDisconnectedComponent),
      ...(candidate.boundary ? { boundary: candidate.boundary } : {}),
      curiosityScoreMilli: score,
      attemptCount: existing ? existing.attemptCount : 0,
      lastAttemptTick: existing ? existing.lastAttemptTick : null,
    };

    if (!existing && this.entries.size >= this.maxEntries) {
      let lowestId = '';
      let lowestScore = Number.POSITIVE_INFINITY;
      for (const [id, entry] of this.entries.entries()) {
        if (
          entry.curiosityScoreMilli < lowestScore ||
          (entry.curiosityScoreMilli === lowestScore && compareCodeUnit(id, lowestId) > 0)
        ) {
          lowestScore = entry.curiosityScoreMilli;
          lowestId = id;
        }
      }
      if (
        next.curiosityScoreMilli < lowestScore ||
        (next.curiosityScoreMilli === lowestScore && compareCodeUnit(gapId, lowestId) >= 0)
      ) {
        return false;
      }
      this.entries.delete(lowestId);
    }

    this.entries.set(gapId, next);
    return true;
  }

  public enqueueBatch(candidates: readonly CuriosityGapCandidate[]): number {
    let accepted = 0;
    for (let i = 0; i < candidates.length; i += 1) {
      if (this.enqueue(candidates[i])) accepted += 1;
    }
    return accepted;
  }

  public getCooldownTicks(attemptCount: number): number {
    if (attemptCount <= 0) return 0;
    return this.baseCooldownTicks * (1 << Math.min(8, attemptCount - 1));
  }

  public recordAttempt(gapId: string, currentTick: number): boolean {
    const key = sanitizeCreditKey(gapId);
    const entry = this.entries.get(key);
    if (!entry) return false;
    entry.attemptCount += 1;
    entry.lastAttemptTick = Math.trunc(currentTick);
    return true;
  }

  public selectTopK(options: {
    readonly topK?: number;
    readonly currentTick?: number;
    readonly observerClearance?: FieldVisibility;
    readonly enableCuriosityQueue?: boolean;
    readonly bayesNet?: CompiledBayesNet;
    readonly bayesTargetNodeId?: string;
    readonly bayesEvidence?: Record<string, string | number>;
  } = {}): CuriositySelectionResult {
    if (options.enableCuriosityQueue === false) {
      return {
        enabled: false,
        selected: [],
        skippedCooldownIds: [],
        skippedClearanceCount: 0,
      };
    }

    const topK = Math.max(1, Math.min(this.maxEntries, Math.trunc(options.topK ?? DEFAULT_CURIOSITY_TOP_K)));
    const currentTick = Math.trunc(options.currentTick ?? 0);
    const observerClearance: FieldVisibility = options.observerClearance ?? 'public';

    const voiBonusByNode = new Map<string, number>();
    if (options.bayesNet && options.bayesTargetNodeId && options.bayesEvidence) {
      const voi = computeValueOfInformation(
        options.bayesNet,
        options.bayesTargetNodeId,
        options.bayesEvidence,
      );
      for (let i = 0; i < voi.length; i += 1) {
        voiBonusByNode.set(voi[i].nodeId, voi[i].infoGainMilli);
      }
    }

    const eligible: Array<{ entry: CuriosityQueueEntry; effectiveScoreMilli: number }> = [];
    const skippedCooldownIds: string[] = [];
    let skippedClearanceCount = 0;

    for (const entry of this.entries.values()) {
      const permitted = isContainerBoundaryVisibleToObserver(entry.boundary, observerClearance);
      if (!permitted) {
        skippedClearanceCount += 1;
        continue;
      }
      if (entry.lastAttemptTick !== null) {
        const cooldown = this.getCooldownTicks(entry.attemptCount);
        if (currentTick < entry.lastAttemptTick + cooldown) {
          skippedCooldownIds.push(entry.gapId);
          continue;
        }
      }
      const voiBoost = voiBonusByNode.get(entry.nodeId) ?? 0;
      const effectiveScoreMilli = computeCuriosityScoreMilli({
        downstreamBlastRadius: entry.downstreamBlastRadius,
        uncertaintyMilli: Math.min(1000, entry.uncertaintyMilli + voiBoost),
        clearancePermitted: true,
        probeCostMilli: entry.probeCostMilli,
      });
      eligible.push({
        entry: { ...entry, curiosityScoreMilli: effectiveScoreMilli },
        effectiveScoreMilli,
      });
    }

    eligible.sort(
      (a, b) =>
        b.effectiveScoreMilli - a.effectiveScoreMilli ||
        compareCodeUnit(a.entry.gapId, b.entry.gapId),
    );
    skippedCooldownIds.sort(compareCodeUnit);

    const selected: CuriosityQueueEntry[] = [];
    const pickedIds = new Set<string>();

    for (let slot = 0; slot < topK; slot += 1) {
      const nextGlobalSlot = this.emittedSlotCount + 1;
      const isIslandSlot = nextGlobalSlot % this.islandQuotaInterval === 0;
      let chosenIdx = -1;

      if (isIslandSlot) {
        for (let i = 0; i < eligible.length; i += 1) {
          const item = eligible[i];
          if (!pickedIds.has(item.entry.gapId) && item.entry.isDisconnectedComponent) {
            chosenIdx = i;
            break;
          }
        }
      }
      if (chosenIdx === -1) {
        for (let i = 0; i < eligible.length; i += 1) {
          if (!pickedIds.has(eligible[i].entry.gapId)) {
            chosenIdx = i;
            break;
          }
        }
      }
      if (chosenIdx === -1) break;

      const picked = eligible[chosenIdx].entry;
      pickedIds.add(picked.gapId);
      selected.push(picked);
      this.emittedSlotCount += 1;
    }

    return {
      enabled: true,
      selected,
      skippedCooldownIds,
      skippedClearanceCount,
    };
  }
}

/**
 * Aggregates all 4 Wave W5 blind-spot gap sources into normalized `CuriosityGapCandidate[]`
 * sorted deterministically by `compareCodeUnit`.
 */
export function aggregateCuriosityGaps(options: {
  readonly epistemicGapScan?: EpistemicGapScanResult;
  readonly lexicalSeedGaps?: LexicalSeedGapScanResult;
  readonly bragiSkippedTbdIds?: readonly string[];
  readonly orphanZeroReceiptIds?: readonly string[];
  readonly lowCorroborationProvisionals?: ReadonlyArray<{
    readonly nodeId: string;
    readonly distinctOriginCount: number;
    readonly boundary?: CoreNodeBoundary;
  }>;
  readonly opaqueAssertionTargets?: readonly string[];
  readonly blastRadiusByNodeId?: Readonly<Record<string, number>>;
  readonly disconnectedNodeIds?: ReadonlySet<string>;
}): CuriosityGapCandidate[] {
  const blastMap = options.blastRadiusByNodeId ?? {};
  const disconnected = options.disconnectedNodeIds;
  const out: CuriosityGapCandidate[] = [];

  const getBlast = (nodeId: string, fallback: number): number =>
    Object.prototype.hasOwnProperty.call(blastMap, nodeId)
      ? Math.max(1, Math.trunc(blastMap[nodeId]))
      : fallback;

  for (const g of options.epistemicGapScan?.missingTemplateFields ?? []) {
    out.push({
      gapId: `tbd:${g.cardNuid}:${g.fieldKey}`,
      source: 'tbd_frontier',
      nodeId: g.cardNuid,
      question: g.questions[0] ?? `Resolve [TBD] field ${g.fieldKey} on ${g.cardTitle}`,
      downstreamBlastRadius: getBlast(g.cardNuid, Math.max(1, g.priority)),
      uncertaintyMilli: 800,
      probeCostMilli: 200,
      isDisconnectedComponent: Boolean(disconnected?.has(g.cardNuid)),
    });
  }

  for (const g of options.lexicalSeedGaps?.synsetGaps ?? []) {
    out.push({
      gapId: `synset-tbd:${g.synsetId}:${g.field}`,
      source: 'tbd_frontier',
      nodeId: g.synsetId,
      question: g.question,
      downstreamBlastRadius: getBlast(g.synsetId, Math.max(1, g.priority)),
      uncertaintyMilli: 750,
      probeCostMilli: 200,
      isDisconnectedComponent: Boolean(disconnected?.has(g.synsetId)),
    });
  }

  for (const tbdId of options.bragiSkippedTbdIds ?? []) {
    const clean = sanitizeCreditKey(tbdId);
    if (!clean) continue;
    out.push({
      gapId: `bragi-tbd:${clean}`,
      source: 'bragi_skipped_tbd',
      nodeId: clean,
      question: `Resolve skipped [TBD] lexical node "${clean}"`,
      downstreamBlastRadius: getBlast(clean, 2),
      uncertaintyMilli: 850,
      probeCostMilli: 150,
      isDisconnectedComponent: Boolean(disconnected?.has(clean)),
    });
  }

  for (const orphanId of options.orphanZeroReceiptIds ?? []) {
    const clean = sanitizeCreditKey(orphanId);
    if (!clean) continue;
    out.push({
      gapId: `orphan:${clean}`,
      source: 'orphan_zero_receipt',
      nodeId: clean,
      question: `Ground orphaned zero-receipt node "${clean}"`,
      downstreamBlastRadius: getBlast(clean, 1),
      uncertaintyMilli: 650,
      probeCostMilli: 250,
      isDisconnectedComponent: disconnected ? disconnected.has(clean) : true,
    });
  }

  for (const p of options.lowCorroborationProvisionals ?? []) {
    if (p.distinctOriginCount >= 2) continue;
    const clean = sanitizeCreditKey(p.nodeId);
    if (!clean) continue;
    out.push({
      gapId: `prov:${clean}`,
      source: 'low_corroboration_provisional',
      nodeId: clean,
      question: `Obtain independent corroboration for provisional node "${clean}"`,
      downstreamBlastRadius: getBlast(clean, 2),
      uncertaintyMilli: 700,
      probeCostMilli: 200,
      isDisconnectedComponent: Boolean(disconnected?.has(clean)),
      ...(p.boundary ? { boundary: p.boundary } : {}),
    });
  }

  for (const target of options.opaqueAssertionTargets ?? []) {
    const clean = sanitizeCreditKey(target);
    if (!clean) continue;
    out.push({
      gapId: `opaque:${clean}`,
      source: 'opaque_assertion_seam',
      nodeId: clean,
      question: `Replace opaque regex assertion on "${clean}" with typed field check`,
      downstreamBlastRadius: getBlast(clean, 3),
      uncertaintyMilli: 600,
      probeCostMilli: 300,
      isDisconnectedComponent: Boolean(disconnected?.has(clean)),
    });
  }

  out.sort((a, b) => compareCodeUnit(a.gapId, b.gapId));
  return out;
}
