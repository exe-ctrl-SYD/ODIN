// @target: /packages/core/src/cognition/sleepCycle.ts [new file] | @lang: typescript | @theory: Sleep Consolidation, Complementary Learning Systems & Epistemic Hygiene
// @intent: Pure CPU-first adaptive Sleep Cycle (Norse codename: **Nótt** / `Nott`) in @workspace/core implementing 5 consolidation jobs, immune gating, non-destructive cold storage, and compounding learning measurement under the 96 MB heap budget.

import { compareCodeUnit } from '../kernel/fixedMath';
import type { LoreEngineInstance } from '../api/createEngine';
import {
  SOURCE_TRUST_TIER_META,
  canonicalIndependentSourceId,
  combineSourceEvidence,
  inferSourceTrustTier,
  normalizeSourceTrustTier,
  type BeliefEvidenceObservation,
  type BeliefLedger,
  type SourceTrustTier,
} from './factHistory';
import { ALCHEMICAL_MARKS, NexusRegistry, resolveSigil } from '../cards/nuid';
import { classifyEntitySig, inferSemanticRelationVerb } from '../cards/sigClassifier';
import { getDefaultTemplateForSig, isShadowTemplate } from '../cards/templateRegistry';
import {
  isLexicalConceptCard,
  isReservedSigOrSystemRef,
  isSystemProtectedCard,
  sanitizeWhisperTargetTitle,
} from '../knowledge/huginn/systemBoundaryGuard';
import { filterCardForObserver, stripShadowBoxText, type ObserverRole } from '../knowledge/huginn/chokePoint';
import type { ContainmentAxis, CoreCardRecord, CoreLinkRecord, CoreWorldState } from '../persistence/store';
import {
  createSleepDStarRouteCache,
  repairHubRoutesWithDStarLite,
  type SleepDStarRouteCache,
} from '../knowledge/huginn/huginnNavigator';
import { FactArena, FactKind, FactStatus } from './arena';
import { resolveDeterministicParentContainerId } from './containerTree';
import { reconcileCanon, type ReconciliationReport, type StagedWhisperFactCheckInput } from './canonReconciler';
import {
  clusterPersonalNames,
  entityIdentityKey,
  evaluateMentionAgainstCardScopes,
  extractContextCues,
  foldEntityName,
  isFullPersonalName,
  mentionScope,
  preferEntitySurface,
  sigCompatibility,
  singularizeCommonNounWord,
  stripTrailingPossessive,
  uncertainSurfacePairs,
} from './nameFold';
import {
  validateLmProposalAgainstProprioception,
  type SensoryProprioceptiveFrame,
} from './sensoryProprioception';
import { getDefaultYggdrasilLexicon, toAsciiLower, type YggdrasilLexicalGraph } from './yggdrasilLexicalGraph';
import {
  DEFAULT_RECEIPT_RING_CAP,
  deriveWriteBoundarySourceFamilyId,
  sanitizeCreditKey,
  type CollocationRing,
  type CreditActorKind,
  type LexicalReceiptRing,
  type ProvisionalQuarantineTracker,
} from './lexicalCreditLedger';
import {
  planSleepConsolidationGoap,
  recordSleepGoapOutcomes,
  type SleepGoapPlanReport,
} from '../intent/norn/sleepGoapPlanner';
import {
  buildWakeUpActionQueueFromWorld,
  type WakeUpActionQueueItem,
} from '../intent/norn/smartActionBridge';
import type { ConceptHabitOverlay } from './conceptHabitOverlay';
import {
  evaluateBehavioralControlStep,
  type BehavioralControlStepInput,
  type BehavioralControlStepResult,
  type DualControlState,
} from './behavioralControl';
import type { EchoStateReservoir } from './relevance/echoStateCooling';
import type { CalibrationTally } from './runeDescent';
import type {
  CortexVerifierReveal,
  SituationalCortex,
  SituationalSleepSummary,
} from './situationalCortex';
import {
  mineCodeTemplates,
  mineProseTemplates,
  runSlimeMoldTemplateSelection,
  type BidirectionalTemplateRule,
  type CodeTemplateSnippetInput,
  type SlimeMoldSelectionReport,
  type SlimeMoldTemplateOutcome,
} from './templateMining';
import { evaluateAutoTagsForCard } from '../tags/autoTagEvaluator';
import type { ActionRegistry } from '../sim/actionRegistry';
import {
  detectEchoChamberTir,
  evaluateOpticalRefraction,
  type OpticsBiasFlag,
} from './optics';
import { rankByHybridRelevance } from './relevance/hybridScorer';
import { resolvePantheonOrganToggles, type PantheonOrganToggles } from '../pantheon';

export const WORKING_BUFFER_MAX_ENTRIES = 256;
export const WORKING_BUFFER_EXPIRY_TICKS = 20;
export const WORKING_BUFFER_STAGE_THRESHOLD_MILLI = 500;

export type WorkingBufferSourceKind = 'chat' | 'sidecar' | 'tool_note';

export interface WorkingBufferSalienceSignals {
  readonly newEntity?: number | boolean;
  readonly explicitFact?: number | boolean;
  readonly correction?: number | boolean;
  readonly decision?: number | boolean;
  readonly repeat?: number | boolean;
}

export interface WorkingBufferEntry {
  readonly entryId: string;
  readonly sourceKind: WorkingBufferSourceKind;
  readonly sourceId: string;
  readonly text: string;
  readonly salienceSignals: WorkingBufferSalienceSignals;
  readonly scoreMilli: number;
  readonly ageTicks: number;
  readonly triaged: boolean;
  /** Reserved Ring 3 provenance hook so re-ingested copies never inflate independent-origin counts. */
  readonly sourceFamilyId?: string;
}

export interface SleepConsolidationReceipt {
  readonly bufferDropped: number;
  readonly staged: number;
  readonly promoted: number;
  readonly contested: number;
  readonly retracted: number;
  readonly inputDigest: string;
  readonly outputDigest: string;
}

function signalCount(v: number | boolean | undefined): number {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return Math.trunc(v);
  return 0;
}

/** Pure integer salience formula for Ring 1 Job 0 (`triage_working_buffer`). */
export function scoreWorkingBufferEntryMilli(signals: WorkingBufferSalienceSignals): number {
  const raw =
    signalCount(signals.newEntity) * 300 +
    signalCount(signals.explicitFact) * 300 +
    signalCount(signals.correction) * 400 +
    signalCount(signals.decision) * 350 +
    signalCount(signals.repeat) * 200;
  if (raw <= 0) return 0;
  if (raw >= 1000) return 1000;
  return Math.trunc(raw);
}

/** Appends to a bounded working episodic buffer (default cap 256), dropping oldest expired/triaged entries first. */
export function appendToWorkingBuffer(
  buffer: readonly WorkingBufferEntry[],
  entry: WorkingBufferEntry,
  maxEntries: number = WORKING_BUFFER_MAX_ENTRIES,
): WorkingBufferEntry[] {
  const cap = Math.max(1, Math.min(WORKING_BUFFER_MAX_ENTRIES, Math.trunc(maxEntries)));
  const computedScore = scoreWorkingBufferEntryMilli(entry.salienceSignals ?? {});
  const normalized: WorkingBufferEntry = {
    entryId: String(entry.entryId),
    sourceKind: entry.sourceKind,
    sourceId: String(entry.sourceId),
    text: String(entry.text),
    salienceSignals: entry.salienceSignals ?? {},
    scoreMilli:
      computedScore > 0
        ? computedScore
        : Math.max(0, Math.min(1000, Math.trunc(Number(entry.scoreMilli) || 0))),
    ageTicks: Math.max(0, Math.trunc(Number(entry.ageTicks) || 0)),
    triaged: Boolean(entry.triaged),
    ...(entry.sourceFamilyId ? { sourceFamilyId: String(entry.sourceFamilyId) } : {}),
  };
  const next = buffer.slice();
  next.push(normalized);
  while (next.length > cap) {
    const expiredIdx = next.findIndex(
      (e) => e.triaged || e.ageTicks >= WORKING_BUFFER_EXPIRY_TICKS,
    );
    if (expiredIdx >= 0) next.splice(expiredIdx, 1);
    else next.shift();
  }
  return next;
}

function computeDualLaneDigestHex(raw: string): string {
  let h1 = 2166136261;
  let h2 = 2246822507;
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= (c + i) & 0xffff;
    h2 = Math.imul(h2, 2246822519);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p1}${p2}`;
}

const SLEEP_PRIVILEGED_OBS_RE = /^(?:creator|system)(?::|$)/i;

function sanitizeSleepObserverForRole(rawObserver: string | undefined, role: ObserverRole): string {
  const trimmed = String(rawObserver ?? '').trim();
  if (!trimmed) return role === 'creator' ? 'odin:sleep-cycle' : `${role}:sleep-cycle`;
  if (role !== 'creator' && SLEEP_PRIVILEGED_OBS_RE.test(trimmed)) {
    return `${role}:sleep-cycle`;
  }
  return trimmed;
}

export type SleepCycleCommitPolicy = 'stage-review' | 'auto-high-confidence' | 'apply-approved';

export type SleepJobKind =
  | 'triage_working_buffer'
  | 'build_context'
  | 'link_ideas'
  | 'revise_confidence'
  | 'discover_and_settle_tbd'
  | 'merge_duplicates'
  | 'compact_and_seal'
  | 'consolidate_lexicon'
  | 'mine_residual_schemas';

export interface SleepImmuneCheckInput {
  action:
  | 'triage_working_buffer'
  | 'context'
  | 'link'
  | 'revise_confidence'
  | 'promote_asserted'
  | 'settle_tbd'
  | 'discover_card'
  | 'merge_duplicate'
  | 'compact_and_seal';
  targetNuid?: string;
  targetTitle?: string;
  sourceNuid?: string;
  targetLinkNuid?: string;
  relationshipType?: string;
  sourceOrigin?: 'rule' | 'canon' | 'model' | 'user';
  nextStatus?: string;
  corroboratedNonModel?: boolean;
  proprioceptionCheck?: {
    frame: SensoryProprioceptiveFrame;
    lmProposal: Record<string, unknown>;
    stage?: 'bayes' | 'query';
    declaredNodeIds?: readonly string[];
  };
}

export interface SleepImmuneVerdict {
  allowed: boolean;
  severity: 'ok' | 'warn' | 'block';
  reasons: string[];
}

export interface SleepProposal {
  id: string;
  job: SleepJobKind;
  confidenceMilli: number;
  summary: string;
  targetNuid?: string;
  targetTitle?: string;
  secondaryNuid?: string;
  parentContainerId?: string | null;
  safeToAutoApply: boolean;
  applied: boolean;
  blockedByImmune: boolean;
  immuneVerdict: SleepImmuneVerdict;
  detail?: Record<string, unknown>;
}

export interface SleepCycleCapConfig {
  maxTotalCards: number;
  maxTotalSynsets: number;
  maxTotalLinks: number;
  maxActiveWhispers: number;
  heapGuardMb: number;
}

export interface SleepCycleUsageSnapshot {
  cards: number;
  synsets: number;
  links: number;
  whispers: number;
  heapUsedMb: number;
}

export interface SleepCycleConfig {
  minCooldownMs: number;
  maxCooldownMs: number;
  baseCooldownMs: number;
  maxActionsPerCycle: number;
  maxBurstActions: number;
  highConfidenceThreshold: number;
  convergeAfterIdleCycles: number;
  maxConsecutiveErrors: number;
  caps: SleepCycleCapConfig;
}

export const DEFAULT_SLEEP_CYCLE_CONFIG: SleepCycleConfig = {
  minCooldownMs: 1500,
  maxCooldownMs: 60_000,
  baseCooldownMs: 6000,
  maxActionsPerCycle: 12,
  maxBurstActions: 16,
  highConfidenceThreshold: 0.85,
  convergeAfterIdleCycles: 3,
  maxConsecutiveErrors: 3,
  caps: {
    maxTotalCards: 50_000,
    maxTotalSynsets: 50_000,
    maxTotalLinks: 200_000,
    maxActiveWhispers: 250,
    heapGuardMb: 78,
  },
};

export const PROVISIONAL_PROMOTION_THRESHOLD = 3;
export const PROVISIONAL_MIN_SUPPORT_SOURCES = 2;
export const PROVISIONAL_CARD_CAP = 64;
export const PROVISIONAL_EMPTY_SLEEP_DECAY = 1;

export function isProvisionalCoinedCard(card: CoreCardRecord | null | undefined): boolean {
  if (!card || card.deleted || isColdStorageCard(card)) return false;
  return (
    String(card.fields?.provisional_coined ?? '').trim().toLowerCase() === 'true' &&
    String(card.fields?.status ?? '').trim().toLowerCase() === 'provisional'
  );
}

function listIndependentSourcesForCard(card: CoreCardRecord): string[] {
  const unique = new Set<string>();
  const rawIds = String(card.fields?.independent_source_ids ?? '').trim();
  if (rawIds && !/^\d+$/.test(rawIds)) {
    for (const part of rawIds.split('|')) {
      const clean = part.trim();
      if (clean && !/^\d+$/.test(clean)) {
        unique.add(canonicalIndependentSourceId(clean, clean));
      }
    }
  }
  const rawInd = String(card.fields?.independent_sources ?? '').trim();
  if (rawInd && !/^\d+$/.test(rawInd)) {
    for (const part of rawInd.split('|')) {
      const clean = part.trim();
      if (clean && !/^\d+$/.test(clean)) {
        unique.add(canonicalIndependentSourceId(clean, clean));
      }
    }
  }
  if (unique.size === 0) {
    for (const d of listCardSourceDocs(card)) {
      const cid = canonicalIndependentSourceId(d);
      if (cid) unique.add(cid);
    }
  }
  return Array.from(unique);
}

function buildIndependentSourceFields(
  card: CoreCardRecord,
  count: number,
  sourceIds: readonly string[],
): Record<string, string> {
  const rawInd = String(card.fields?.independent_sources ?? '').trim();
  const rawIds = String(card.fields?.independent_source_ids ?? '').trim();
  const preserveIdentityList = Boolean(
    (rawInd && !/^\d+$/.test(rawInd)) || (rawIds && !/^\d+$/.test(rawIds)),
  );
  if (!preserveIdentityList) {
    return { independent_sources: String(count) };
  }
  const uniqueIds = new Set<string>();
  for (const rawField of [rawIds, rawInd]) {
    if (rawField && !/^\d+$/.test(rawField)) {
      for (const part of rawField.split('|')) {
        const clean = part.trim();
        if (clean && !/^\d+$/.test(clean)) {
          uniqueIds.add(canonicalIndependentSourceId(clean, clean));
        }
      }
    }
  }
  for (const s of sourceIds) {
    const clean = String(s ?? '').trim();
    if (clean && !/^\d+$/.test(clean)) {
      uniqueIds.add(canonicalIndependentSourceId(clean, clean));
    }
  }
  const idList = Array.from(uniqueIds).join('|');
  return {
    independent_sources: idList || rawInd,
    independent_source_count: String(count),
    ...(idList ? { independent_source_ids: idList } : {}),
  };
}

export function countsAsCanonSupport(card: CoreCardRecord | null | undefined): boolean {
  if (!card || card.deleted || isColdStorageCard(card)) return false;
  const st = String(card.fields?.status ?? '').trim().toLowerCase();
  if (st === 'faded' || st === 'disputed') return false;
  if (isProvisionalCoinedCard(card)) {
    return false;
  }
  if (st === 'provisional' && String(card.fields?.source ?? '').trim().toLowerCase() === 'model') {
    return listIndependentSourcesForCard(card).length >= PROVISIONAL_MIN_SUPPORT_SOURCES;
  }
  return true;
}

export interface AdaptiveScheduleInput {
  world: CoreWorldState;
  activeWhispersCount?: number;
  idleCycles?: number;
  consecutiveErrors?: number;
  usage?: Partial<SleepCycleUsageSnapshot>;
  config?: Partial<SleepCycleConfig>;
}

export interface AdaptiveSleepSchedule {
  shouldRun: boolean;
  converged: boolean;
  mode: 'burst' | 'steady' | 'backoff' | 'converged' | 'paused';
  stopReason: string;
  nextCooldownMs: number;
  recommendedMaxActions: number;
  workPressure: {
    totalPressure: number;
    activeCards: number;
    coldCards: number;
    tbdCards: number;
    mergeCandidates: number;
    disputedCards: number;
    provisionalCards: number;
    unlinkedCards: number;
    activeWhispers: number;
  };
}

export interface SleepDirtySet {
  fullScan: boolean;
  dirtyNuids: string[];
  neighborhoodNuids: string[];
  changedLinkIds: string[];
  changeCursorBefore: number;
  changeCursorAfter: number;
  reteEntityCount: number;
  hasProseMutation: boolean;
}

export interface SleepIncrementalTelemetry {
  incremental: boolean;
  fullScan: boolean;
  cardsScanned: number;
  totalActiveCards: number;
  dirtyCardCount: number;
  neighborhoodCardCount: number;
  changedLinkCount: number;
  changeCursorBefore: number;
  changeCursorAfter: number;
  shortCircuitedIdle: boolean;
  sweepOffsetNext?: number;
  sweepComplete?: boolean;
  dstarHubNuid: string | null;
  dstarRoutesChecked: number;
  dstarRepairsRun: number;
  dstarUsedCachedSessions: number;
  dstarReroutedCount: number;
  dstarBrokenCount: number;
  dstarNodesExpanded: number;
}

export interface SleepCycleStepInput {
  engine: LoreEngineInstance;
  worldId?: string;
  lexicon?: YggdrasilLexicalGraph;
  arena?: FactArena;
  beliefLedger?: BeliefLedger;
  commitPolicy?: SleepCycleCommitPolicy;
  approvedProposalIds?: readonly string[];
  maxActionsPerCycle?: number;
  highConfidenceThreshold?: number;
  caps?: Partial<SleepCycleCapConfig>;
  usage?: Partial<SleepCycleUsageSnapshot>;
  cycleNumber?: number;
  batchId?: string;
  observer?: string;
  role?: ObserverRole;
  readCardContent?: (card: CoreCardRecord) => string;
  sinceChangeCursor?: number;
  dirtyNuids?: readonly string[];
  changedLinkIds?: readonly string[];
  reteDirtyEntityNames?: readonly string[];
  incremental?: boolean;
  maxHops?: number;
  maxNeighborhood?: number;
  maxFullScanBatch?: number;
  sweepOffset?: number;
  actionRegistry?: ActionRegistry;
  dstarCache?: SleepDStarRouteCache;
  stagedWhispers?: readonly StagedWhisperFactCheckInput[];
  habitOverlay?: ConceptHabitOverlay;
  calibrationTally?: CalibrationTally;
  situationalCortex?: SituationalCortex;
  cortexVerifierReveals?: readonly CortexVerifierReveal[];
  cortexDryRun?: boolean;
  learningFrozen?: boolean;
  templateRules?: readonly BidirectionalTemplateRule[];
  codeSnippets?: readonly CodeTemplateSnippetInput[];
  templateOutcomes?: readonly SlimeMoldTemplateOutcome[];
  enableTemplateMining?: boolean;
  enableCompactAndSeal?: boolean;
  enableAutoTagRefresh?: boolean;
  enabledTagPacks?: readonly string[];
  /** Ring 1 Job 0 bounded working episodic buffer (capped at 256 entries). */
  workingBuffer?: readonly WorkingBufferEntry[];
  /** Ring 1 Job 0 toggle (defaults to true). */
  enableWorkingBufferTriage?: boolean;
  /** Wake-up smart-action queue cap (default 12, max 32). */
  wakeUpQueueLimit?: number;
  /** Reserved Ring 2 hook for per-category integer tick cooldowns (no auto-wake in Ring 1). */
  cooldownTicksByCategory?: Readonly<Record<string, number>>;
  proprioceptionChecks?: ReadonlyArray<{
    proposalIdPrefix?: string;
    frame: SensoryProprioceptiveFrame;
    lmProposal: Record<string, unknown>;
    stage?: 'bayes' | 'query';
    declaredNodeIds?: readonly string[];
  }>;
  behavioralControl?: DualControlState;
  behavioralInput?: BehavioralControlStepInput;
  echoCooling?: EchoStateReservoir;
  /** Per-organ kill-switch overrides (default all promoted organs ON). */
  organToggles?: Partial<PantheonOrganToggles>;
  /** Wave W2 Ring 1 stage-only lexicon sharpening toggle (default true). */
  enableLexiconConsolidation?: boolean;
  /** Optional bounded receipt ring replayed during Ring 1 lexicon sharpening (cap 256). */
  lexicalReceiptRing?: LexicalReceiptRing;
  /** Optional explicit outcome feed (accepted/edited/rejected) for Ring 1 lexicon sharpening. */
  lexicalReceiptOutcomes?: ReadonlyArray<{
    readonly receiptId?: number;
    readonly nodeId: string;
    readonly containerId?: string;
    readonly focusTerm?: string;
    readonly outcome: 'accepted' | 'edited' | 'rejected';
    readonly actorKind?: CreditActorKind;
    readonly modelOrAuthorTag?: string;
    readonly humanApproved?: boolean;
  }>;
  /** Optional container-partitioned collocation ring updated on accepted receipts. */
  collocationRing?: CollocationRing;
  /** Optional anti-DoS quarantine tracker updated on edited/rejected outcomes. */
  quarantineTracker?: ProvisionalQuarantineTracker;
  /** Prune unreferenced expired synthetic stubs with zero incoming receipts (default true when consolidation runs). */
  pruneExpiredLexicalStubs?: boolean;
  /** Wave W5 Leap 3 MDL residual schema miner kill-switch (default true when receipts supplied). */
  enableResidualSchemaMiner?: boolean;
  /** Optional bounded residual mismatch receipts grouped by (mismatchClass, role, overlayTier). */
  residualReceipts?: readonly ResidualReceiptInput[];
  /** Optional additional existing schema axis names to suppress duplicates. */
  existingSchemaAxes?: ReadonlySet<string>;
}

export type SchemaProposalPrimitiveKind = 'edge' | 'enum' | 'int_range' | 'invariant_rule';

export interface ResidualReceiptInput {
  readonly receiptId: string;
  readonly mismatchClass: string;
  readonly role: string;
  readonly overlayTier: string;
  readonly sourceFamilyId: string;
  readonly candidateAxisName: string;
  readonly primitiveKind: SchemaProposalPrimitiveKind;
  readonly schemaBytesEstimate?: number;
}

export interface SchemaProposal {
  readonly proposalId: string;
  readonly status: 'proposed';
  readonly shadowBlock: true;
  readonly candidatePrimitiveId: string;
  readonly primitiveKind: SchemaProposalPrimitiveKind;
  readonly bucketKey: string;
  readonly failuresCollapsed: number;
  readonly schemaBytesAdded: number;
  readonly compressionGain: number;
  readonly distinctOriginCount: number;
  readonly witnessReceiptIds: readonly string[];
  readonly counterexampleCheckPassed: boolean;
}

export interface ResidualSchemaMiningReport {
  readonly enabled: boolean;
  readonly receiptsInspected: number;
  readonly proposals: readonly SchemaProposal[];
  readonly rejectedNoiseCount: number;
  readonly suppressedDuplicates: readonly string[];
}

export const BUILTIN_LEXICAL_FRAME_AXES: ReadonlySet<string> = new Set([
  'id', 'lemma', 'pos', 'gloss', 'sig', 'hypernymid', 'hyponymids', 'meronympartids',
  'holonymids', 'synonyms', 'antonyms', 'inflections', 'tags', 'contextcuetags',
  'arity', 'hassurfaceanchor', 'preconditions', 'effects', 'primarymaterial',
  'sizecategory', 'troponymof', 'entails', 'causes', 'derivesfrom', 'registerpolarity',
  'status', 'provenance',
]);

/**
 * Wave W5 Frontier Leap 3: Deterministic MDL residual schema miner over bounded
 * mismatch receipts. Groups strictly by `(mismatchClass, role, overlayTier)` with
 * `compareCodeUnit` (zero ML clustering) and emits `shadowBlock: true` `SchemaProposal`
 * entries only when `>= minIndependentOrigins` (default 3) independent `sourceFamilyId`
 * origins exist and `compressionGain = failuresCollapsed - schemaBytesAdded > 0`.
 */
export function mineResidualSchemaProposals(options: {
  readonly receipts: readonly ResidualReceiptInput[];
  readonly lexicon?: YggdrasilLexicalGraph;
  readonly existingSchemaAxes?: ReadonlySet<string>;
  readonly minIndependentOrigins?: number;
  readonly enableResidualSchemaMiner?: boolean;
}): ResidualSchemaMiningReport {
  if (options.enableResidualSchemaMiner === false) {
    return {
      enabled: false,
      receiptsInspected: 0,
      proposals: [],
      rejectedNoiseCount: 0,
      suppressedDuplicates: [],
    };
  }

  const minOrigins = Math.max(2, Math.trunc(options.minIndependentOrigins ?? 3));
  const bounded = options.receipts.slice(0, DEFAULT_RECEIPT_RING_CAP);
  const buckets = new Map<string, ResidualReceiptInput[]>();

  for (let i = 0; i < bounded.length; i += 1) {
    const r = bounded[i];
    if (!r || !r.mismatchClass || !r.role || !r.overlayTier) continue;
    const key = `${toAsciiLower(sanitizeCreditKey(r.mismatchClass))}::${toAsciiLower(sanitizeCreditKey(r.role))}::${toAsciiLower(sanitizeCreditKey(r.overlayTier))}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(r);
  }

  const existingLower = new Set<string>(BUILTIN_LEXICAL_FRAME_AXES);
  if (options.existingSchemaAxes) {
    for (const ax of options.existingSchemaAxes) {
      existingLower.add(toAsciiLower(String(ax ?? '').trim()));
    }
  }

  const sortedBucketKeys = Array.from(buckets.keys()).sort(compareCodeUnit);
  const proposals: SchemaProposal[] = [];
  const suppressedDuplicates: string[] = [];
  let rejectedNoiseCount = 0;

  for (let i = 0; i < sortedBucketKeys.length; i += 1) {
    const bucketKey = sortedBucketKeys[i];
    const items = buckets.get(bucketKey)!;
    const origins = new Set<string>();
    const witnesses: string[] = [];
    let schemaBytesAdded = 2;
    let candidateAxisRaw = '';
    let primitiveKind: SchemaProposalPrimitiveKind = items[0].primitiveKind;

    for (let j = 0; j < items.length; j += 1) {
      const it = items[j];
      const sf = sanitizeCreditKey(it.sourceFamilyId);
      if (sf) origins.add(sf);
      witnesses.push(sanitizeCreditKey(it.receiptId));
      if (!candidateAxisRaw && it.candidateAxisName) candidateAxisRaw = sanitizeCreditKey(it.candidateAxisName);
      if (typeof it.schemaBytesEstimate === 'number' && Number.isFinite(it.schemaBytesEstimate) && it.schemaBytesEstimate > 0) {
        schemaBytesAdded = Math.max(schemaBytesAdded, Math.trunc(it.schemaBytesEstimate));
      }
    }

    witnesses.sort(compareCodeUnit);
    const axisLow = toAsciiLower(candidateAxisRaw);
    if (!axisLow || existingLower.has(axisLow)) {
      if (axisLow) suppressedDuplicates.push(axisLow);
      rejectedNoiseCount += items.length;
      continue;
    }

    const failuresCollapsed = items.length;
    const compressionGain = failuresCollapsed - schemaBytesAdded;
    if (origins.size < minOrigins || compressionGain <= 0) {
      rejectedNoiseCount += items.length;
      continue;
    }

    let counterexampleCheckPassed = true;
    if (options.lexicon) {
      const ev = options.lexicon.evaluateLexicalProposal({
        lemma: `schema_probe_${axisLow.replace(/[^a-z0-9_]+/g, '_')}`,
        pos: 'NOUN',
        gloss: `Counterexample dry-run check for proposed axis ${candidateAxisRaw}.`,
        hypernymId: 'entity.n.01',
        materializeMeronymStubs: false,
      });
      counterexampleCheckPassed = ev.ok;
    }

    proposals.push({
      proposalId: `schema-prop:${bucketKey}:${axisLow}`,
      status: 'proposed',
      shadowBlock: true,
      candidatePrimitiveId: axisLow,
      primitiveKind,
      bucketKey,
      failuresCollapsed,
      schemaBytesAdded,
      compressionGain,
      distinctOriginCount: origins.size,
      witnessReceiptIds: witnesses,
      counterexampleCheckPassed,
    });
  }

  suppressedDuplicates.sort(compareCodeUnit);
  return {
    enabled: true,
    receiptsInspected: bounded.length,
    proposals,
    rejectedNoiseCount,
    suppressedDuplicates,
  };
}

export interface SleepLexiconConsolidationReport {
  readonly enabled: boolean;
  readonly receiptsReplayed: number;
  readonly collocationsBoosted: number;
  readonly scarsRecorded: number;
  readonly contestedIds: string[];
  readonly stagedPromotionIds: string[];
  readonly prunedStubIds: string[];
  readonly skippedReceiptProtectedStubIds: string[];
  readonly replayDigest: string;
}

export interface SigFlipRecord {
  nuid: string;
  title: string;
  prevSig: string;
  nextSig: string;
  reason: string;
  tick: number;
  migratedFieldsCount: number;
}

export function migrateCardFieldsForSig(
  prevFields: Readonly<Record<string, unknown>> | undefined,
  prevSig: string,
  nextSig: string,
  title: string,
  content: string,
  tick = 0,
): { fields: Record<string, string | number | boolean | string[]>; migratedCount: number } {
  const out: Record<string, string | number | boolean | string[]> = {};
  let migratedCount = 0;
  if (prevFields) {
    for (const [k, v] of Object.entries(prevFields)) {
      if (v === undefined || v === null) continue;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || Array.isArray(v)) {
        out[k] = v;
      }
    }
  }
  const cleanTitle = String(title ?? out.name ?? '').trim();
  const cleanContent = String(content ?? out.description ?? '').trim();
  if (!out.name && cleanTitle) out.name = cleanTitle;
  const prevPrefix = `${String(prevSig || 'CPT').trim().toLowerCase()}_`;
  const nextUpper = String(nextSig || 'CPT').trim().toUpperCase();
  const nextPrefix = `${nextUpper.toLowerCase()}_`;

  if (nextUpper === 'CHA') {
    if (!out.cha_character_s_full_name && cleanTitle) {
      out.cha_character_s_full_name = String(out.loc_location_name ?? out.fac_faction_name ?? cleanTitle);
      migratedCount += 1;
    }
    if (!out.cha_background_history && cleanContent) {
      out.cha_background_history = String(out.loc_terrain_geography ?? cleanContent);
      migratedCount += 1;
    }
  } else if (nextUpper === 'LOC' || nextUpper === 'REG') {
    if (!out.loc_location_name && cleanTitle) {
      out.loc_location_name = String(out.cha_character_s_full_name ?? cleanTitle);
      migratedCount += 1;
    }
    if (!out.loc_terrain_geography && cleanContent) {
      out.loc_terrain_geography = String(out.cha_background_history ?? cleanContent);
      migratedCount += 1;
    }
  } else if (nextUpper === 'FAC') {
    if (!out.fac_faction_name && cleanTitle) {
      out.fac_faction_name = String(out.loc_location_name ?? cleanTitle);
      migratedCount += 1;
    }
  }

  for (const [k, v] of Object.entries(out)) {
    if (!k.startsWith(prevPrefix)) continue;
    const suffix = k.slice(prevPrefix.length);
    if (suffix === 'name' || suffix === 'location_name' || suffix === 'description') {
      const targetKey = `${nextPrefix}${suffix}`;
      if (!Object.prototype.hasOwnProperty.call(out, targetKey)) {
        out[targetKey] = v;
        migratedCount += 1;
      }
    }
  }

  const prevHist = String(out.sig_flip_history ?? '').trim();
  const entry = `${String(prevSig).toUpperCase()}->${nextUpper}@t${Math.trunc(tick)}`;
  out.sig_flip_history = prevHist ? `${prevHist} | ${entry}` : entry;
  const prevCount = Math.max(0, Math.trunc(Number(out.sig_flip_count ?? 0) || 0));
  out.sig_flip_count = String(prevCount + 1);
  return { fields: out, migratedCount };
}

export interface SleepCycleStepSummary {
  contextBuilt: number;
  linksAdded: number;
  confidenceRevisedUp: number;
  confidenceRevisedDown: number;
  promotedToAsserted: number;
  markedDisputed: number;
  tbdsSettled: number;
  cardsDiscovered: number;
  duplicatesMerged: number;
  coldStored: number;
  immuneBlocked: number;
  reconcilerApplied: number;
  contradictionsDetected: number;
  compactedAndSealed: number;
  inferredTagsAdded: number;
  inferredTagsRemoved: number;
  templatesMined: number;
  templatesPruned: number;
  workingBufferStaged: number;
  workingBufferDropped: number;
  sigFlipLog: SigFlipRecord[];
  byJob: Record<SleepJobKind, number>;
}

export interface SleepCycleStepResult {
  ok: boolean;
  cycle: number;
  commitPolicy: SleepCycleCommitPolicy;
  batchId: string | null;
  progressed: boolean;
  appliedCount: number;
  stagedCount: number;
  blockedCount: number;
  proposals: SleepProposal[];
  summary: SleepCycleStepSummary;
  schedule: AdaptiveSleepSchedule;
  reconciliation: ReconciliationReport;
  incremental: SleepIncrementalTelemetry;
  consolidationReceipt: SleepConsolidationReceipt;
  wakeUpActionQueue: WakeUpActionQueueItem[];
  workingBufferAfter?: WorkingBufferEntry[];
  goapPlan?: SleepGoapPlanReport;
  calibrationGapDrive?: ReturnType<CalibrationTally['computeCalibrationGapDrive']>;
  cortexSummary?: SituationalSleepSummary;
  templateMining?: {
    minedRules: BidirectionalTemplateRule[];
    selectionReport: SlimeMoldSelectionReport;
  };
  pausedReason?: string;
  capped?: boolean;
  cappedReason?: string;
  behavioralDecision?: BehavioralControlStepResult;
  niflheimCooling?: {
    active: boolean;
    stepped: boolean;
    meanHeatMilli: number | null;
  };
  lexiconConsolidation?: SleepLexiconConsolidationReport;
  residualSchemaMining?: ResidualSchemaMiningReport;
  organTelemetry?: {
    toggles: PantheonOrganToggles;
    skollHatiFired: boolean;
    forsetiEvaluated: number;
    niflheimStepped: boolean;
    bifrostOpticsEvaluated: number;
    bifrostOpticsFlagged: number;
  };
}

export interface SleepCycleRunInput extends Omit<SleepCycleStepInput, 'cycleNumber'> {
  maxCycles?: number;
  startCycle?: number;
  convergeAfterIdleCycles?: number;
  onStep?: (step: SleepCycleStepResult) => void;
}

export interface SleepCycleRunResult {
  cyclesRun: number;
  converged: boolean;
  stopReason: string;
  steps: SleepCycleStepResult[];
  batchIds: string[];
  totals: SleepCycleStepSummary;
}

export interface ColdStorageSearchHit {
  nuid: string;
  title: string;
  sig: string;
  coldReason: string;
  mergedIntoNuid: string | null;
  sourceDocs: string[];
  aliases: string[];
  snippet: string;
  scoreMilli: number;
}

export interface CompoundingQuestion {
  id: string;
  prompt: string;
  expectedKeywords?: readonly string[];
  expectAbstain?: boolean;
  forbiddenKeywords?: readonly string[];
}

export interface CompoundingAnswerRecord {
  questionId: string;
  answer: string;
  abstained: boolean;
  correct: boolean;
  fabricated: boolean;
  matchedNuids: string[];
}

export interface CompoundingCheckpoint {
  cycle: number;
  totalQuestions: number;
  correctCount: number;
  abstainedCount: number;
  fabricatedCount: number;
  accuracyMilli: number;
  fabricationMilli: number;
  abstentionMilli: number;
  activeCardCount: number;
  coldCount: number;
  tbdCount: number;
  linkCount: number;
  mergeCandidateCount: number;
  disputedCount: number;
  meanConfidenceMilli: number;
  answers: CompoundingAnswerRecord[];
}

export interface CompoundingMeasurementInput extends Omit<SleepCycleStepInput, 'cycleNumber' | 'commitPolicy'> {
  questions: readonly CompoundingQuestion[];
  totalCycles?: number;
  measureEvery?: number;
  checkpoints?: readonly number[];
  commitPolicy?: SleepCycleCommitPolicy;
  answerer?: (ctx: {
    question: CompoundingQuestion;
    world: CoreWorldState;
    engine: LoreEngineInstance;
    worldId: string;
    observer: string;
    role: ObserverRole;
  }) => { answer: string; abstained?: boolean; matchedNuids?: string[] };
}

export interface CompoundingReport {
  checkpoints: CompoundingCheckpoint[];
  baseline: CompoundingCheckpoint;
  final: CompoundingCheckpoint;
  improved: boolean;
  deltas: {
    accuracyDeltaMilli: number;
    fabricationDeltaMilli: number;
    tbdDelta: number;
    linkDelta: number;
    mergeCandidateDelta: number;
    coldDelta: number;
    confidenceDeltaMilli: number;
  };
  steps: SleepCycleStepResult[];
}

const SLEEP_STOPWORDS: Set<string> = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'yet', 'so', 'for', 'of', 'in', 'on', 'to', 'at', 'by', 'as',
  'with', 'into', 'onto', 'over', 'under', 'through', 'between', 'within', 'without', 'above', 'below', 'near',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'can', 'could', 'shall', 'should', 'may', 'might', 'must', 'this', 'that', 'these', 'those', 'it', 'its',
  'they', 'them', 'their', 'we', 'our', 'he', 'she', 'his', 'her', 'who', 'whom', 'whose', 'which', 'what',
  'when', 'where', 'why', 'how', 'each', 'every', 'some', 'any', 'both', 'many', 'more', 'most', 'other',
  'such', 'same', 'very', 'also', 'just', 'then', 'than', 'only', 'even', 'here', 'there', 'during', 'after',
  'before', 'since', 'while', 'about', 'against', 'among', 'around', 'because', 'figure', 'table', 'section',
  'chapter', 'review', 'notes', 'summary', 'work', 'study', 'studies', 'paper', 'papers',
  'fr' + 'om',
]);

const WRAPPER_ATTRIBUTION_NOUNS = new Set([
  'work', 'works', 'view', 'views', 'idea', 'ideas', 'research', 'study', 'studies', 'experiment', 'experiments',
  'writing', 'writings', 'note', 'notes', 'finding', 'findings', 'observation', 'observations', 'claim', 'claims',
  'argument', 'arguments', 'remark', 'remarks', 'account', 'accounts', 'analysis', 'method', 'methods',
  'according', 'statement', 'statements', 'description', 'descriptions', 'comment', 'comments', 'model', 'models',
]);

const ATTRIBUTION_VERBS = new Set([
  'said', 'wrote', 'noted', 'found', 'argued', 'believed', 'claimed', 'observed', 'stated', 'reported', 'described',
]);

const PERSON_SIG_SET = new Set(['PER', 'CHA', 'NPC']);

const DERIVED_ADJECTIVE_SUFFIXES = ['ian', 'ean', 'esque', 'ist'] as const;

const RELATION_VERBS: ReadonlyArray<{
  phrase: string;
  rel: string;
  axis: ContainmentAxis;
}> = [
    { phrase: 'associated with', rel: 'associated_with', axis: 'associative' },
    { phrase: 'is a part of', rel: 'part_of', axis: 'compositional' },
    { phrase: 'is part of', rel: 'part_of', axis: 'compositional' },
    { phrase: 'part of', rel: 'part_of', axis: 'compositional' },
    { phrase: 'is a kind of', rel: 'is_a', axis: 'taxonomic' },
    { phrase: 'is a type of', rel: 'is_a', axis: 'taxonomic' },
    { phrase: 'also known as', rel: 'alias_of', axis: 'associative' },
    { phrase: 'discovered', rel: 'discovered', axis: 'causal' },
    { phrase: 'developed', rel: 'developed', axis: 'causal' },
    { phrase: 'demonstrated', rel: 'demonstrated', axis: 'causal' },
    { phrase: 'proposed', rel: 'proposed', axis: 'causal' },
    { phrase: 'coined', rel: 'coined', axis: 'causal' },
    { phrase: 'founded', rel: 'founded', axis: 'causal' },
    { phrase: 'invented', rel: 'invented', axis: 'causal' },
    { phrase: 'created', rel: 'created', axis: 'causal' },
    { phrase: 'studied', rel: 'studied', axis: 'associative' },
    { phrase: 'investigated', rel: 'investigates', axis: 'associative' },
    { phrase: 'causes', rel: 'causes', axis: 'causal' },
    { phrase: 'triggers', rel: 'triggers', axis: 'causal' },
    { phrase: 'enables', rel: 'enables', axis: 'causal' },
    { phrase: 'inhibits', rel: 'inhibits', axis: 'causal' },
    { phrase: 'opposes', rel: 'opposes', axis: 'causal' },
    { phrase: 'extends', rel: 'extends', axis: 'taxonomic' },
    { phrase: 'contains', rel: 'contains', axis: 'compositional' },
    { phrase: 'uses', rel: 'uses', axis: 'associative' },
    { phrase: 'relies on', rel: 'relies_on', axis: 'associative' },
  ];

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function addToNullBucket<T>(map: Record<string, T[]>, key: string, item: T): void {
  if (!key) return;
  if (!hasOwn(map, key)) map[key] = [];
  map[key].push(item);
}

function getNullBucket<T>(map: Record<string, T[]>, key: string): T[] {
  return hasOwn(map, key) ? map[key] : [];
}

function isLetterOrDigitCode(cc: number): boolean {
  return (cc >= 65 && cc <= 90) || (cc >= 97 && cc <= 122) || (cc >= 48 && cc <= 57) || cc >= 0xc0;
}

function isUpperCode(cc: number): boolean {
  return (cc >= 65 && cc <= 90) || (cc >= 0xc0 && cc <= 0xd6) || (cc >= 0xd8 && cc <= 0xde);
}

function scanLowerWords(text: string): string[] {
  const words: string[] = [];
  if (!text) return words;
  const len = text.length;
  let start = -1;
  for (let i = 0; i <= len; i += 1) {
    const cc = i < len ? text.charCodeAt(i) : 0;
    const isChar = i < len && (isLetterOrDigitCode(cc) || cc === 45 || cc === 39 || cc === 0x2019);
    if (isChar) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      const raw = foldEntityName(text.slice(start, i)).replace(/^[-']+|[-']+$/g, '');
      if (raw.length > 0) words.push(raw);
      start = -1;
    }
  }
  return words;
}

function tokenizeSurfaceWords(title: string): string[] {
  const out: string[] = [];
  if (!title) return out;
  const len = title.length;
  let start = -1;
  for (let i = 0; i <= len; i += 1) {
    const cc = i < len ? title.charCodeAt(i) : 0;
    const isChar = i < len && (isLetterOrDigitCode(cc) || cc === 45 || cc === 39 || cc === 0x2019);
    if (isChar) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      const slice = title.slice(start, i);
      if (slice) out.push(slice);
      start = -1;
    }
  }
  return out;
}

function stripPossessiveWord(word: string): string {
  const folded = foldEntityName(word);
  if (folded.endsWith('\x27s') && folded.length > 2) return folded.slice(0, -2);
  if (folded.endsWith('s\x27') && folded.length > 2) return folded.slice(0, -1);
  return folded;
}

function singularizeSimple(folded: string): string {
  return singularizeCommonNounWord(folded);
}

function pluralTailToSingular(title: string): string | null {
  const words = tokenizeSurfaceWords(title);
  if (words.length === 0) return null;
  const lastRaw = words[words.length - 1];
  const lastFold = stripPossessiveWord(lastRaw);
  const sing = singularizeSimple(lastFold);
  if (sing === lastFold) return null;
  const head = words.slice(0, -1).map((w) => foldEntityName(w));
  return [...head, sing].join(' ');
}

function extractDerivedStem(word: string): string | null {
  const clean = stripPossessiveWord(word);
  if (!clean || clean.includes(' ')) return null;
  for (const suffix of DERIVED_ADJECTIVE_SUFFIXES) {
    if (clean.endsWith(suffix) && clean.length > suffix.length + 2) {
      return clean.slice(0, -suffix.length);
    }
  }
  return null;
}

function boundedEditDistanceOne(a: string, b: string): boolean {
  const la = a.length;
  const lb = b.length;
  if (la < 5 || lb < 5) return false;
  if (Math.abs(la - lb) > 1) return false;
  if (a === b) return false;

  if (la === lb) {
    let diffs: number[] = [];
    for (let i = 0; i < la; i += 1) {
      if (a.charCodeAt(i) !== b.charCodeAt(i)) {
        diffs.push(i);
        if (diffs.length > 2) return false;
      }
    }
    if (diffs.length === 1) return true;
    if (diffs.length === 2) {
      const [i, j] = diffs;
      return j === i + 1 && a.charCodeAt(i) === b.charCodeAt(j) && a.charCodeAt(j) === b.charCodeAt(i);
    }
    return false;
  }

  const shorter = la < lb ? a : b;
  const longer = la < lb ? b : a;
  let si = 0;
  let li = 0;
  let skipped = false;
  while (si < shorter.length && li < longer.length) {
    if (shorter.charCodeAt(si) === longer.charCodeAt(li)) {
      si += 1;
      li += 1;
    } else if (!skipped) {
      skipped = true;
      li += 1;
    } else {
      return false;
    }
  }
  return true;
}

function isSleepWorkingCard(card: CoreCardRecord | undefined): card is CoreCardRecord {
  return Boolean(card && !card.deleted && !isColdStorageCard(card) && !isSystemProtectedCard(card));
}

function buildStepIncidentLinkMap(links: readonly CoreLinkRecord[]): Map<string, CoreLinkRecord[]> {
  const map = new Map<string, CoreLinkRecord[]>();
  for (const link of links) {
    let sList = map.get(link.sourceNuid);
    if (!sList) {
      sList = [];
      map.set(link.sourceNuid, sList);
    }
    sList.push(link);
    if (link.targetNuid !== link.sourceNuid) {
      let tList = map.get(link.targetNuid);
      if (!tList) {
        tList = [];
        map.set(link.targetNuid, tList);
      }
      tList.push(link);
    }
  }
  return map;
}

/**
 * Collect the dirty card/link set since `sinceChangeCursor`, combining journal deltas and
 * Rete/Arena dirty entities, and expand by up to `maxHops` capped at `maxNeighborhood` nodes.
 */
export function collectSleepDirtySet(params: {
  world: CoreWorldState;
  sinceChangeCursor?: number;
  dirtyNuids?: readonly string[];
  changedLinkIds?: readonly string[];
  reteDirtyEntityNames?: readonly string[];
  incremental?: boolean;
  maxHops?: number;
  maxNeighborhood?: number;
  incidentLinks?: ReadonlyMap<string, readonly CoreLinkRecord[]>;
}): SleepDirtySet {
  const { world } = params;
  const totalChanges = world.changes.length;
  const hasExplicitDirty = Boolean(params.dirtyNuids && params.dirtyNuids.length > 0);
  const hasExplicitLinks = Boolean(params.changedLinkIds && params.changedLinkIds.length > 0);
  const hasReteDirty = Boolean(params.reteDirtyEntityNames && params.reteDirtyEntityNames.length > 0);
  const incrementalRequested =
    Boolean(params.incremental) ||
    params.sinceChangeCursor !== undefined ||
    hasExplicitDirty ||
    hasExplicitLinks ||
    hasReteDirty;

  if (!incrementalRequested) {
    return {
      fullScan: true,
      dirtyNuids: [],
      neighborhoodNuids: [],
      changedLinkIds: [],
      changeCursorBefore: 0,
      changeCursorAfter: totalChanges,
      reteEntityCount: 0,
      hasProseMutation: true,
    };
  }

  const cursorRaw = params.sinceChangeCursor;
  if (
    cursorRaw !== undefined &&
    (!Number.isFinite(cursorRaw) || cursorRaw < 0 || cursorRaw > totalChanges) &&
    !hasExplicitDirty &&
    !hasExplicitLinks &&
    !hasReteDirty
  ) {
    return {
      fullScan: true,
      dirtyNuids: [],
      neighborhoodNuids: [],
      changedLinkIds: [],
      changeCursorBefore: 0,
      changeCursorAfter: totalChanges,
      reteEntityCount: 0,
      hasProseMutation: true,
    };
  }

  const cursorBefore =
    cursorRaw !== undefined && Number.isFinite(cursorRaw) && cursorRaw >= 0 && cursorRaw <= totalChanges
      ? Math.trunc(cursorRaw)
      : totalChanges;

  const dirtySet = new Set<string>();
  const changedLinkSet = new Set<string>();
  let hasProseMutation = false;

  for (let i = cursorBefore; i < totalChanges; i += 1) {
    const ch = world.changes[i];
    if (!ch) continue;
    for (const nuid of ch.allocatedNuids ?? []) {
      if (nuid) dirtySet.add(nuid);
      hasProseMutation = true;
    }
    for (const nuid of ch.retiredNuids ?? []) {
      if (nuid) dirtySet.add(nuid);
    }
    const touched = new Set(ch.touchedKeys ?? []);
    for (const cd of ch.cardDiffs ?? []) {
      if (!cd?.nuid) continue;
      dirtySet.add(cd.nuid);
      const before = cd.cardBefore;
      const after = cd.cardAfter;
      if (
        !before ||
        touched.has(`card:content:${cd.nuid}`) ||
        touched.has(`card:title:${cd.nuid}`) ||
        (after && (before.content !== after.content || before.title !== after.title))
      ) {
        hasProseMutation = true;
      }
    }
    for (const fd of ch.fieldDiffs ?? []) {
      if (fd?.nuid) dirtySet.add(fd.nuid);
    }
    for (const ld of ch.linkDiffs ?? []) {
      if (ld?.after) {
        changedLinkSet.add(ld.after.id);
        dirtySet.add(ld.after.sourceNuid);
        dirtySet.add(ld.after.targetNuid);
      }
      if (ld?.before) {
        changedLinkSet.add(ld.before.id);
        dirtySet.add(ld.before.sourceNuid);
        dirtySet.add(ld.before.targetNuid);
      }
    }
  }

  for (const nuid of params.dirtyNuids ?? []) {
    if (nuid) dirtySet.add(nuid);
  }
  for (const lid of params.changedLinkIds ?? []) {
    if (lid) changedLinkSet.add(lid);
  }
  if (hasExplicitDirty && !params.changedLinkIds?.length && cursorBefore === totalChanges) {
    hasProseMutation = true;
  }

  const unresolvedReteNames = new Set<string>();
  let reteEntityCount = 0;
  for (const rawName of params.reteDirtyEntityNames ?? []) {
    const trimmed = String(rawName ?? '').trim();
    if (!trimmed) continue;
    reteEntityCount += 1;
    if (world.cards.has(trimmed)) {
      dirtySet.add(trimmed);
    } else {
      unresolvedReteNames.add(entityIdentityKey(trimmed));
    }
  }
  if (unresolvedReteNames.size > 0) {
    for (const card of world.cards.values()) {
      if (!card || card.deleted) continue;
      const k = entityIdentityKey(card.title);
      if (k && unresolvedReteNames.has(k)) {
        dirtySet.add(card.nuid);
      }
    }
  }

  if (changedLinkSet.size > 0 && dirtySet.size === 0) {
    for (const lnk of world.links) {
      if (!changedLinkSet.has(lnk.id)) continue;
      dirtySet.add(lnk.sourceNuid);
      dirtySet.add(lnk.targetNuid);
    }
  }

  const dirtyNuids = Array.from(dirtySet).filter((nuid) => isSleepWorkingCard(world.cards.get(nuid)));
  const maxHops = Math.max(0, Math.min(4, Math.trunc(params.maxHops ?? 2)));
  const maxNeighborhood = Math.max(4, Math.min(512, Math.trunc(params.maxNeighborhood ?? 96)));
  const incident = params.incidentLinks ?? buildStepIncidentLinkMap(world.links);

  const visited = new Set<string>();
  const queue: Array<{ nuid: string; depth: number }> = [];
  for (const nuid of dirtyNuids) {
    if (visited.has(nuid)) continue;
    visited.add(nuid);
    queue.push({ nuid, depth: 0 });
    if (visited.size >= maxNeighborhood) break;
  }

  let qIdx = 0;
  while (qIdx < queue.length && visited.size < maxNeighborhood) {
    const { nuid, depth } = queue[qIdx++];
    if (depth >= maxHops) continue;
    for (const lnk of incident.get(nuid) ?? []) {
      const next = lnk.sourceNuid === nuid ? lnk.targetNuid : lnk.sourceNuid;
      if (!next || visited.has(next)) continue;
      if (!isSleepWorkingCard(world.cards.get(next))) continue;
      visited.add(next);
      queue.push({ nuid: next, depth: depth + 1 });
      if (visited.size >= maxNeighborhood) break;
    }
  }

  return {
    fullScan: false,
    dirtyNuids,
    neighborhoodNuids: Array.from(visited),
    changedLinkIds: Array.from(changedLinkSet),
    changeCursorBefore: cursorBefore,
    changeCursorAfter: totalChanges,
    reteEntityCount,
    hasProseMutation,
  };
}

function isBoilerplateContent(content: string): boolean {
  const clean = String(content ?? '').trim();
  if (!clean) return true;
  if (/^Node introduced via edge reference\s+\x22[^\x22]*\x22\.?$/i.test(clean)) return true;
  if (/^\[?(?:TBD|To Be Determined)(?::[^\]]*)?\]?\.?$/i.test(clean)) return true;
  return false;
}

function splitPipeField(raw: unknown): string[] {
  const txt = String(raw ?? '').trim();
  if (!txt) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of txt.split('|')) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function listCardSourceDocs(card: CoreCardRecord): string[] {
  const raw = String(card.fields?.source_docs ?? card.fields?.source_doc ?? '').trim();
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split('|')) {
    const clean = part.trim();
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (low === 'unknown' || low === 'none' || low === 'model' || low === 'llm') continue;
    if (seen.has(low)) continue;
    seen.add(low);
    out.push(clean);
  }
  return out;
}

function appendAttributedEvidenceText(
  existingContent: string,
  incomingContent: string,
  sourceDoc: string,
): string {
  const cleanExisting = String(existingContent ?? '').trim();
  const cleanIncoming = String(incomingContent ?? '').trim();
  if (!cleanIncoming || isBoilerplateContent(cleanIncoming)) return cleanExisting;
  const tag = sourceDoc ? `[${sourceDoc}] ` : '';
  const candidate = cleanIncoming.startsWith('[') ? cleanIncoming : `${tag}${cleanIncoming}`;
  if (!cleanExisting || isBoilerplateContent(cleanExisting)) return candidate;
  const lowExisting = foldEntityName(cleanExisting);
  const lowBody = foldEntityName(cleanIncoming.replace(/^\[[^\]]+\]\s*/, ''));
  if (lowBody.length >= 12 && lowExisting.includes(lowBody.slice(0, Math.min(48, lowBody.length)))) {
    return cleanExisting;
  }
  const combined = `${cleanExisting}\n${candidate}`;
  return combined.length > 2400 ? combined.slice(0, 2400) : combined;
}

function cardReadableProse(card: CoreCardRecord): string {
  const parts: string[] = [];
  if (card.content && !isBoilerplateContent(card.content)) parts.push(card.content);
  const fields = card.fields ?? {};
  for (const k of Object.keys(fields)) {
    if (!hasOwn(fields, k)) continue;
    if (
      k === 'status' ||
      k === 'cold_storage' ||
      k === 'cold_reason' ||
      k === 'cold_merged_into' ||
      k === 'cold_retired_at_tick' ||
      k === 'confidence_milli' ||
      k === 'source_doc' ||
      k === 'source_docs' ||
      k === 'source_start' ||
      k === 'source_end' ||
      k === 'merge_candidates' ||
      k === 'rejected_merge_candidates' ||
      k === 'sleep_context_cues' ||
      k === 'sleep_context_summary' ||
      k === 'sleep_confidence_log' ||
      k === 'created_by' ||
      k === 'discovered_by' ||
      k === 'mention_count'
    ) {
      continue;
    }
    const v = fields[k];
    if (typeof v === 'string' && v.trim() && !isBoilerplateContent(v)) {
      parts.push(v.trim());
    }
  }
  return parts.join(' ');
}

function parseConfidenceMilli(card: CoreCardRecord): number {
  const raw = card.fields?.confidence_milli;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000) return Math.round(parsed);
  const st = String(card.fields?.status ?? '').trim().toLowerCase();
  if (st === 'tbd' || (card.tags ?? []).includes('tbd')) return 200;
  if (st === 'disputed') return 350;
  if (st === 'asserted') return 880;
  return 500;
}

function isTbdCardRecord(card: CoreCardRecord): boolean {
  const st = String(card.fields?.status ?? '').trim().toLowerCase();
  if (st === 'tbd') return true;
  if (String(card.fields?.created_by ?? '').trim().toLowerCase() === 'edge' && st !== 'asserted' && st !== 'provisional') {
    return true;
  }
  return (card.tags ?? []).some((t) => String(t).toLowerCase() === 'tbd') && st !== 'provisional' && st !== 'asserted';
}

const GENERIC_MERGE_TAGS = new Set([
  'ingested', 'tbd', 'provisional', 'asserted', 'disputed', 'settled', 'concept', 'person',
  'cpt', 'per', 'cha', 'lor', 'sleep-discovered', 'cold-storage', 'revived', 'incomplete',
]);

function domainTagsForCard(card: CoreCardRecord): string[] {
  const out: string[] = [];
  for (const tag of card.tags ?? []) {
    const clean = String(tag ?? '').trim().toLowerCase();
    if (!clean || GENERIC_MERGE_TAGS.has(clean)) continue;
    out.push(clean);
  }
  return out;
}

function buildActiveCardContextProfile(
  card: CoreCardRecord,
  world: CoreWorldState,
): { sig?: string; scopes: string[]; fallbackCues: string[]; domainTags: string[] } {
  const scopes: string[] = [];
  for (const alias of world.nuidAliases.values()) {
    if (alias.targetNuid === card.nuid && alias.scope) {
      scopes.push(alias.scope);
    }
  }
  const neighborTitles: string[] = [];
  for (const link of world.links) {
    const otherNuid =
      link.sourceNuid === card.nuid ? link.targetNuid : link.targetNuid === card.nuid ? link.sourceNuid : null;
    if (!otherNuid) continue;
    const other = world.cards.get(otherNuid);
    if (other && !other.deleted && !isColdStorageCard(other)) neighborTitles.push(other.title);
  }
  const domainTags = domainTagsForCard(card);
  const prose = cardReadableProse(card);
  const cues = [
    ...domainTags,
    ...extractContextCues(prose, card.title, 8),
    ...splitCommaField(card.fields?.sleep_context_cues),
  ];
  return {
    sig: card.sig,
    scopes,
    domainTags,
    fallbackCues: [...neighborTitles, ...cues],
  };
}

function splitCommaField(raw: unknown): string[] {
  const s = String(raw ?? '').trim();
  if (!s) return [];
  return s
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}

/** Returns true if a card has been moved into non-destructive cold storage (still searchable, out of active recall). */
export function isColdStorageCard(
  card: Pick<CoreCardRecord, 'deleted' | 'tags' | 'fields'> | null | undefined,
): boolean {
  if (!card || card.deleted) return false;
  const st = String(card.fields?.status ?? '').trim().toLowerCase();
  if (st === 'cold') return true;
  const flag = card.fields?.cold_storage;
  if (flag === true || String(flag ?? '').trim().toLowerCase() === 'true') return true;
  return (card.tags ?? []).some((t) => String(t).trim().toLowerCase() === 'cold-storage');
}

/** Searches non-deleted cold-stored cards on demand by title, aliases, reason, and content. */
export function searchColdStorageCards(
  world: CoreWorldState,
  query = '',
  limit = 25,
): ColdStorageSearchHit[] {
  const maxHits = Math.max(1, Math.min(200, Math.round(limit)));
  const qClean = foldEntityName(query);
  const qWords = scanLowerWords(qClean).filter((w) => !SLEEP_STOPWORDS.has(w) && w.length >= 2);

  const aliasesByTarget = new Map<string, string[]>();
  for (const alias of world.nuidAliases.values()) {
    if (!alias.targetNuid || !alias.surface) continue;
    const list = aliasesByTarget.get(alias.targetNuid) ?? [];
    if (!list.includes(alias.surface)) list.push(alias.surface);
    aliasesByTarget.set(alias.targetNuid, list);
  }

  const shadowEnabled = Boolean(world.settings?.shadowEnabled);
  const hits: ColdStorageSearchHit[] = [];
  for (const card of world.cards.values()) {
    if (!isColdStorageCard(card)) continue;
    if (
      !shadowEnabled &&
      (String(card.sig ?? '').toUpperCase() === 'SEX' || isShadowTemplate(card.templateId ?? ''))
    ) {
      continue;
    }
    const aliases = aliasesByTarget.get(card.nuid) ?? [];
    const coldReason = String(card.fields?.cold_reason ?? '').trim();
    const mergedInto = card.fields?.cold_merged_into ? String(card.fields.cold_merged_into).trim() : null;
    const sourceDocs = listCardSourceDocs(card);
    const safeContent = shadowEnabled ? (card.content ?? '') : stripShadowBoxText(card.content ?? '');
    const haystack = foldEntityName(
      `${card.title} ${aliases.join(' ')} ${coldReason} ${safeContent} ${sourceDocs.join(' ')}`,
    );

    let scoreMilli = 0;
    if (!qClean) {
      scoreMilli = 500;
    } else if (foldEntityName(card.title) === qClean) {
      scoreMilli = 1000;
    } else if (haystack.includes(qClean)) {
      scoreMilli = 850;
    } else if (qWords.length > 0) {
      let matched = 0;
      for (const w of qWords) {
        if (haystack.includes(w)) matched += 1;
      }
      if (matched > 0) {
        scoreMilli = Math.round((matched * 700) / qWords.length);
      }
    }

    if (scoreMilli <= 0) continue;
    hits.push({
      nuid: card.nuid,
      title: card.title,
      sig: card.sig,
      coldReason,
      mergedIntoNuid: mergedInto,
      sourceDocs,
      aliases,
      snippet: String(safeContent).trim().slice(0, 220),
      scoreMilli,
    });
  }

  hits.sort((a, b) => b.scoreMilli - a.scoreMilli || compareCodeUnit(a.title, b.title));
  return hits.slice(0, maxHits);
}

/** Moves a card back from cold storage into active working memory without losing its history or provenance. */
export function reviveColdStorageCard(
  engine: LoreEngineInstance,
  params: {
    worldId?: string;
    nuid: string;
    actor?: string;
    batchId?: string;
    restoredStatus?: 'provisional' | 'asserted';
  },
): { ok: boolean; card?: CoreCardRecord | null; batchId?: string; error?: string } {
  const worldId = params.worldId ?? 'default';
  const actor = params.actor ?? 'creator:odin';
  const world = engine.store.getWorld(worldId);
  const existing = world.cards.get(params.nuid);
  if (!existing || existing.deleted) {
    return { ok: false, error: `Card "${params.nuid}" does not exist or is deleted.` };
  }
  if (!isColdStorageCard(existing)) {
    return { ok: true, card: existing };
  }
  const batchId = params.batchId ?? `revive-${world.tick}`;
  const restoredStatus = params.restoredStatus ?? 'provisional';
  const nextTags = (existing.tags ?? []).filter((t) => String(t).toLowerCase() !== 'cold-storage');
  if (!nextTags.includes('revived')) nextTags.push('revived');

  const updated = engine.commands.card.update({
    worldId,
    actor,
    nuid: existing.nuid,
    batchId,
    mode: 'discovery',
    patch: {
      tags: nextTags,
      fields: {
        status: restoredStatus,
        cold_storage: 'false',
        revived_at_tick: String(world.tick),
      },
    },
  });
  return { ok: Boolean(updated), card: updated, batchId };
}

/**
 * Checks every proposed Sleep Cycle mutation against boundary protections, provenance rules,
 * contradiction status, identity-by-context compatibility, and proprioception verification.
 */
export function evaluateSleepImmuneGate(
  input: SleepImmuneCheckInput,
  world: CoreWorldState,
): SleepImmuneVerdict {
  const reasons: string[] = [];

  if (input.targetNuid) {
    const targetCard = world.cards.get(input.targetNuid);
    if (isSystemProtectedCard(targetCard)) {
      reasons.push(`System-protected card "${input.targetNuid}" cannot be modified by Sleep Cycle.`);
    }
    if (
      targetCard &&
      (input.action === 'discover_card' || input.action === 'settle_tbd') &&
      (targetCard.tags ?? []).some((t) =>
        ['emergent-thesis', 'source-box', 'source-passage', 'source-section'].includes(String(t).trim().toLowerCase()),
      )
    ) {
      reasons.push(`Container or synthesis card "${targetCard.title}" cannot be targeted by ${input.action}.`);
    }
  }

  if (input.targetTitle && (input.action === 'discover_card' || input.action === 'settle_tbd')) {
    const cleanTitle = input.targetTitle.trim();
    if (!cleanTitle || cleanTitle.length < 2) {
      reasons.push('Candidate card title is too short.');
    } else if (isReservedSigOrSystemRef(cleanTitle, { strictUppercaseSig: true })) {
      reasons.push(`Title "${cleanTitle}" is a reserved Odin SIG/Pantheon/LoreScript identifier.`);
    } else if (SLEEP_STOPWORDS.has(foldEntityName(cleanTitle))) {
      reasons.push(`Title "${cleanTitle}" is a stopword/function word.`);
    }
  }

  if (input.proprioceptionCheck) {
    const propRes = validateLmProposalAgainstProprioception(
      input.proprioceptionCheck.frame,
      input.proprioceptionCheck.lmProposal,
      {
        ...(input.proprioceptionCheck.stage ? { stage: input.proprioceptionCheck.stage } : {}),
        ...(input.proprioceptionCheck.declaredNodeIds
          ? { declaredNodeIds: input.proprioceptionCheck.declaredNodeIds }
          : {}),
      },
    );
    if (!propRes.ok) {
      reasons.push(propRes.diagnostic || 'Proprioceptive reflex guard rejected proposal.');
    }
  }

  if (input.action === 'promote_asserted' || (input.sourceOrigin === 'model' && input.nextStatus === 'asserted')) {
    const card = input.targetNuid ? world.cards.get(input.targetNuid) : undefined;
    if (!card || card.deleted || isColdStorageCard(card)) {
      reasons.push('Target card is missing or inactive.');
    } else {
      const st = String(card.fields?.status ?? '').trim().toLowerCase();
      if (st === 'disputed' || String(card.fields?.contradiction_flag ?? '') === 'true') {
        reasons.push(`Card "${card.title}" carries unresolved contradictions.`);
      }
      const docs = listCardSourceDocs(card);
      const srcOrig = String(card.fields?.source ?? '').trim().toLowerCase();
      const srcTier = String(card.fields?.source_tier ?? '').trim().toLowerCase();
      if (
        srcOrig === 'model' ||
        srcTier === 'model' ||
        input.sourceOrigin === 'model' ||
        (srcTier === 'rumor' && !input.corroboratedNonModel)
      ) {
        reasons.push(`Card "${card.title}" originates from model/rumor tier and cannot auto-promote to asserted without non-model corroboration.`);
      }
      const hasSpan = Number(card.fields?.source_start ?? -1) >= 0 && Number(card.fields?.source_end ?? -1) >= 0;
      const prose = cardReadableProse(card);
      const activeLinks = world.links.filter(
        (l) => l.sourceNuid === card.nuid || l.targetNuid === card.nuid,
      ).length;
      if (isProvisionalCoinedCard(card)) {
        const indSources = listIndependentSourcesForCard(card);
        const provScore = Math.max(0, Math.trunc(Number(card.fields?.provisional_score ?? 1)));
        if (indSources.length < PROVISIONAL_MIN_SUPPORT_SOURCES) {
          reasons.push(
            `Provisional card "${card.title}" requires at least ${PROVISIONAL_MIN_SUPPORT_SOURCES} independent sources before promotion (has ${indSources.length}).`,
          );
        } else if (card.fields?.provisional_score !== undefined && provScore < PROVISIONAL_PROMOTION_THRESHOLD) {
          reasons.push(
            `Provisional card "${card.title}" score ${provScore} is below promotion threshold ${PROVISIONAL_PROMOTION_THRESHOLD}.`,
          );
        }
      }
      const grounded =
        Boolean(input.corroboratedNonModel && prose.length >= 25) ||
        docs.length >= 2 ||
        (docs.length >= 1 && (hasSpan || prose.length >= 25 || activeLinks >= 1));
      if (!grounded) {
        reasons.push(`Card "${card.title}" lacks grounded source provenance for asserted promotion.`);
      }
    }
  }

  if (input.action === 'link') {
    if (!input.sourceNuid || !input.targetLinkNuid) {
      reasons.push('Link requires both sourceNuid and targetLinkNuid.');
    } else if (input.sourceNuid === input.targetLinkNuid) {
      reasons.push('Self-loop links are prohibited.');
    } else {
      const src = world.cards.get(input.sourceNuid);
      const tgt = world.cards.get(input.targetLinkNuid);
      if (!src || src.deleted || isColdStorageCard(src) || !tgt || tgt.deleted || isColdStorageCard(tgt)) {
        reasons.push('Link endpoint does not exist in active canon.');
      } else if (isSystemProtectedCard(src) || isSystemProtectedCard(tgt)) {
        reasons.push('Cannot link directly to system-protected cards.');
      } else {
        const relNorm = String(input.relationshipType ?? '').trim().toLowerCase();
        const dup = world.links.some(
          (l) =>
            l.sourceNuid === input.sourceNuid &&
            l.targetNuid === input.targetLinkNuid &&
            (!relNorm || String(l.relationshipType ?? '').trim().toLowerCase() === relNorm),
        );
        if (dup) {
          reasons.push('Duplicate link already exists.');
        }
      }
    }
  }

  if (input.action === 'merge_duplicate') {
    const src = input.sourceNuid ? world.cards.get(input.sourceNuid) : undefined;
    const tgt = input.targetNuid ? world.cards.get(input.targetNuid) : undefined;
    if (!src || src.deleted || isColdStorageCard(src) || !tgt || tgt.deleted || isColdStorageCard(tgt)) {
      reasons.push('Merge source or target is inactive or missing.');
    } else if (src.nuid === tgt.nuid) {
      reasons.push('Cannot merge a card into itself.');
    } else if (isSystemProtectedCard(src) || isSystemProtectedCard(tgt)) {
      reasons.push('System-protected cards cannot participate in duplicate merges.');
    } else {
      const compat = sigCompatibility(src.sig, tgt.sig);
      if (compat === 'conflict' && !isTbdCardRecord(src)) {
        reasons.push(`SIG conflict prevents merge: ${src.sig} ("${src.title}") vs ${tgt.sig} ("${tgt.title}").`);
      } else {
        const srcProf = buildActiveCardContextProfile(src, world);
        const tgtProf = buildActiveCardContextProfile(tgt, world);
        const rel = evaluateMentionAgainstCardScopes(
          { sig: isTbdCardRecord(src) ? tgt.sig : src.sig, contextCues: srcProf.fallbackCues },
          { sig: tgtProf.sig, scopes: tgtProf.scopes, fallbackCues: tgtProf.fallbackCues },
        );
        if (rel === 'conflict') {
          const sameIdentityName = entityIdentityKey(src.title) === entityIdentityKey(tgt.title);
          const srcDocs = listCardSourceDocs(src);
          const tgtDocs = new Set(listCardSourceDocs(tgt).map((d) => d.toLowerCase()));
          const sharesSourceDoc = srcDocs.some((d) => tgtDocs.has(d.toLowerCase()));
          const tagsConflict =
            srcProf.domainTags.length > 0 &&
            tgtProf.domainTags.length > 0 &&
            !srcProf.domainTags.some((t) => tgtProf.domainTags.includes(t));
          const scopesConflict =
            srcProf.scopes.length > 0 &&
            tgtProf.scopes.length > 0 &&
            !srcProf.scopes.some((s) => tgtProf.scopes.includes(s));

          // Identical names (e.g., cognitive vs optical "Reflection") must never merge on conflict;
          // morphological variants (plural/typo/phrase/fragment) are blocked when tags, scopes, or docs disagree.
          if (sameIdentityName || tagsConflict || scopesConflict || !sharesSourceDoc) {
            reasons.push(`Context conflict between "${src.title}" and "${tgt.title}" — keep identities separate.`);
          }
        }
      }
    }
  }

  if (input.action === 'compact_and_seal') {
    const card = input.targetNuid ? world.cards.get(input.targetNuid) : undefined;
    if (!card || card.deleted || isColdStorageCard(card)) {
      reasons.push('Target card is missing or inactive.');
    } else if (isSystemProtectedCard(card)) {
      reasons.push(`System-protected card "${card.title}" cannot be compacted or sealed.`);
    } else {
      const st = String(card.fields?.status ?? '').trim().toLowerCase();
      if (st === 'disputed' || st === 'provisional' || st === 'tbd' || st === 'faded') {
        reasons.push(`Card "${card.title}" with status="${st}" is not settled canon and cannot be sealed.`);
      }
      if (typeof card.content === 'string' && card.content.includes('[TBD')) {
        reasons.push(`Card "${card.title}" contains unresolved [TBD] in content.`);
      }
      for (const [k, v] of Object.entries(card.fields ?? {})) {
        if (typeof v === 'string' && v.includes('[TBD')) {
          reasons.push(`Card "${card.title}" contains unresolved [TBD] in field "${k}".`);
          break;
        }
      }
    }
  }

  return {
    allowed: reasons.length === 0,
    severity: reasons.length === 0 ? 'ok' : 'block',
    reasons,
  };
}

/**
 * Computes an adaptive cadence & burst batch size based on unsettled work pressure,
 * idle streak convergence, circuit-breaker errors, and 96 MB heap headroom.
 */
export function computeAdaptiveSleepSchedule(input: AdaptiveScheduleInput): AdaptiveSleepSchedule {
  const cfg: SleepCycleConfig = {
    ...DEFAULT_SLEEP_CYCLE_CONFIG,
    ...(input.config ?? {}),
    caps: {
      ...DEFAULT_SLEEP_CYCLE_CONFIG.caps,
      ...(input.config?.caps ?? {}),
    },
  };
  const world = input.world;
  const idleCycles = Math.max(0, Math.trunc(input.idleCycles ?? 0));
  const consecutiveErrors = Math.max(0, Math.trunc(input.consecutiveErrors ?? 0));

  let activeWhispers = input.activeWhispersCount;
  if (activeWhispers === undefined) {
    activeWhispers = 0;
    for (const w of world.whispers.values()) {
      if (w && !w.dismissed) activeWhispers += 1;
    }
  }

  const linkedSet = new Set<string>();
  for (const link of world.links) {
    linkedSet.add(link.sourceNuid);
    linkedSet.add(link.targetNuid);
  }

  let activeCards = 0;
  let coldCards = 0;
  let tbdCards = 0;
  let mergeCandidates = 0;
  let disputedCards = 0;
  let provisionalCards = 0;
  let unlinkedCards = 0;

  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    if (isColdStorageCard(card)) {
      coldCards += 1;
      continue;
    }
    if (isSystemProtectedCard(card)) continue;
    activeCards += 1;
    const st = String(card.fields?.status ?? '').trim().toLowerCase();
    if (isTbdCardRecord(card)) tbdCards += 1;
    else if (st === 'disputed') disputedCards += 1;
    else if (st === 'provisional') provisionalCards += 1;
    if (String(card.fields?.merge_candidates ?? '').trim().length > 0) mergeCandidates += 1;
    if (!linkedSet.has(card.nuid)) unlinkedCards += 1;
  }

  const totalPressure =
    tbdCards * 3 +
    mergeCandidates * 3 +
    disputedCards * 2 +
    provisionalCards +
    unlinkedCards +
    activeWhispers;

  const workPressure = {
    totalPressure,
    activeCards,
    coldCards,
    tbdCards,
    mergeCandidates,
    disputedCards,
    provisionalCards,
    unlinkedCards,
    activeWhispers,
  };

  const heapMb = Number(input.usage?.heapUsedMb ?? 0);
  if (Number.isFinite(heapMb) && heapMb >= cfg.caps.heapGuardMb) {
    return {
      shouldRun: false,
      converged: false,
      mode: 'paused',
      stopReason: `Heap guard reached (${heapMb} MB >= ${cfg.caps.heapGuardMb} MB)`,
      nextCooldownMs: cfg.maxCooldownMs,
      recommendedMaxActions: 0,
      workPressure,
    };
  }

  if (consecutiveErrors >= cfg.maxConsecutiveErrors) {
    return {
      shouldRun: false,
      converged: false,
      mode: 'paused',
      stopReason: `Circuit breaker paused after ${consecutiveErrors} consecutive errors`,
      nextCooldownMs: cfg.maxCooldownMs,
      recommendedMaxActions: 0,
      workPressure,
    };
  }

  if (idleCycles >= cfg.convergeAfterIdleCycles) {
    return {
      shouldRun: false,
      converged: true,
      mode: 'converged',
      stopReason: `Canon converged after ${idleCycles} idle cycles`,
      nextCooldownMs: cfg.maxCooldownMs,
      recommendedMaxActions: 0,
      workPressure,
    };
  }

  if (idleCycles > 0 && totalPressure <= 1) {
    const exp = Math.min(6, idleCycles);
    const delay = Math.min(cfg.maxCooldownMs, cfg.baseCooldownMs * (1 << exp));
    return {
      shouldRun: true,
      converged: false,
      mode: 'backoff',
      stopReason: '',
      nextCooldownMs: delay,
      recommendedMaxActions: Math.max(2, Math.min(cfg.maxActionsPerCycle, 4)),
      workPressure,
    };
  }

  if (totalPressure >= 10) {
    const burst = Math.min(
      cfg.maxBurstActions,
      Math.max(cfg.maxActionsPerCycle, Math.ceil(totalPressure / 3)),
    );
    return {
      shouldRun: true,
      converged: false,
      mode: 'burst',
      stopReason: '',
      nextCooldownMs: cfg.minCooldownMs,
      recommendedMaxActions: burst,
      workPressure,
    };
  }

  const steadyActions =
    totalPressure > 0
      ? Math.max(2, Math.min(cfg.maxActionsPerCycle, Math.ceil(totalPressure / 2) + 2))
      : Math.min(cfg.maxActionsPerCycle, 4);
  const steadyDelay =
    idleCycles > 0
      ? Math.min(cfg.maxCooldownMs, cfg.baseCooldownMs * (1 << Math.min(4, idleCycles)))
      : cfg.baseCooldownMs;

  return {
    shouldRun: true,
    converged: false,
    mode: idleCycles > 0 ? 'backoff' : 'steady',
    stopReason: '',
    nextCooldownMs: steadyDelay,
    recommendedMaxActions: steadyActions,
    workPressure,
  };
}

function allocateDeterministicSleepNuid(
  world: CoreWorldState,
  sig: string,
  title: string,
): string {
  const registry = new NexusRegistry();
  for (const c of world.cards.values()) {
    try {
      registry.registerExplicit(c.nuid);
    } catch {
      // ignore non-standard ids such as CONCEPT:*
    }
  }
  for (const retired of world.settings.retiredNuids ?? []) {
    try {
      registry.registerExplicit(retired);
    } catch {
      // ignore
    }
  }
  for (const aliasNuid of world.nuidAliases.keys()) {
    try {
      registry.registerExplicit(aliasNuid);
    } catch {
      // ignore
    }
  }
  const safeSig = resolveSigil(sig || 'CPT');
  if (world.settings.markSet.length > 0) {
    registry.setWorldMarkSequence('ODIN', world.settings.markSet);
  } else {
    registry.setWorldMarkSequence('ODIN', ALCHEMICAL_MARKS);
  }
  return registry.register('ODIN', safeSig, title, 'ODIN');
}

function makeUniqueLinkId(world: CoreWorldState, prefix: string, cycleNum: number): string {
  const base = `${prefix}-c${cycleNum}`;
  let idx = world.links.length + 1;
  while (world.links.some((l) => l.id === `${base}-${idx}`)) {
    idx += 1;
  }
  return `${base}-${idx}`;
}

function createEmptySummary(): SleepCycleStepSummary {
  return {
    contextBuilt: 0,
    linksAdded: 0,
    confidenceRevisedUp: 0,
    confidenceRevisedDown: 0,
    promotedToAsserted: 0,
    markedDisputed: 0,
    tbdsSettled: 0,
    cardsDiscovered: 0,
    duplicatesMerged: 0,
    coldStored: 0,
    immuneBlocked: 0,
    reconcilerApplied: 0,
    contradictionsDetected: 0,
    compactedAndSealed: 0,
    inferredTagsAdded: 0,
    inferredTagsRemoved: 0,
    templatesMined: 0,
    templatesPruned: 0,
    workingBufferStaged: 0,
    workingBufferDropped: 0,
    sigFlipLog: [],
    byJob: {
      triage_working_buffer: 0,
      build_context: 0,
      link_ideas: 0,
      revise_confidence: 0,
      discover_and_settle_tbd: 0,
      merge_duplicates: 0,
      compact_and_seal: 0,
      consolidate_lexicon: 0,
      mine_residual_schemas: 0,
    },
  };
}

interface DiscoveredCompoundCandidate {
  title: string;
  key: string;
  words: string[];
  occurrences: number;
  supportingNuids: string[];
  sourceDocs: string[];
  evidence: string;
}

function findMultiWordConceptCandidates(
  activeCards: readonly CoreCardRecord[],
): DiscoveredCompoundCandidate[] {
  const existingTitles = new Set<string>(activeCards.map((c) => entityIdentityKey(c.title)));
  const singleWordCards = new Set<string>();
  for (const c of activeCards) {
    const key = entityIdentityKey(c.title);
    if (key && !key.includes(' ')) singleWordCards.add(key);
  }

  const bucket = Object.create(null) as Record<
    string,
    {
      bestSurface: string;
      words: string[];
      occurrences: number;
      cardSet: Set<string>;
      docSet: Set<string>;
      evidence: string;
    }
  >;

  const recordPhrase = (
    phraseTokens: string[],
    card: CoreCardRecord,
    sentence: string,
  ): void => {
    if (phraseTokens.length < 2 || phraseTokens.length > 3) return;
    const rawSurface = phraseTokens.join(' ');
    const sanitized = sanitizeWhisperTargetTitle(rawSurface);
    if (!sanitized) return;
    const key = entityIdentityKey(sanitized);
    if (!key || existingTitles.has(key)) return;
    const foldedWords = key.split(' ').filter(Boolean);
    if (foldedWords.length < 2) return;
    if (foldedWords.some((w) => SLEEP_STOPWORDS.has(w) || w.length < 3)) return;
    if (isReservedSigOrSystemRef(sanitized, { strictUppercaseSig: true })) return;

    if (!hasOwn(bucket, key)) {
      bucket[key] = {
        bestSurface: sanitized,
        words: foldedWords,
        occurrences: 0,
        cardSet: new Set<string>(),
        docSet: new Set<string>(),
        evidence: sentence.slice(0, 260),
      };
    }
    const rec = bucket[key];
    rec.bestSurface = preferEntitySurface(rec.bestSurface, sanitized);
    rec.occurrences += 1;
    rec.cardSet.add(card.nuid);
    for (const d of listCardSourceDocs(card)) rec.docSet.add(d);
    if (sentence.length > rec.evidence.length) rec.evidence = sentence.slice(0, 260);
  };

  for (const card of activeCards) {
    const srcOrig = String(card.fields?.source ?? '').trim().toLowerCase();
    const srcTier = String(card.fields?.source_tier ?? '').trim().toLowerCase();
    if (srcOrig === 'model' || srcTier === 'model') continue;
    if (
      (card.tags ?? []).some((t) =>
        ['whisper', 'emergent-thesis', 'source-box', 'source-passage', 'source-section'].includes(
          String(t).trim().toLowerCase(),
        ),
      )
    ) {
      continue;
    }
    const prose = cardReadableProse(card);
    if (!prose) continue;
    let pos = 0;
    const len = prose.length;
    while (pos < len) {
      let nextEnd = prose.length;
      for (const sep of ['.', '!', '?', '\n']) {
        const idx = prose.indexOf(sep, pos);
        if (idx !== -1 && idx < nextEnd) nextEnd = idx;
      }
      const sentence = prose.slice(pos, nextEnd).trim();
      pos = nextEnd + 1;
      if (!sentence) continue;

      const words = tokenizeSurfaceWords(sentence);
      let capRun: string[] = [];
      for (let i = 0; i <= words.length; i += 1) {
        const w = i < words.length ? words[i] : '';
        const clean = w.replace(/^[^\p{L}0-9]+|[^\p{L}0-9]+$/gu, '');
        const cc = clean.length > 0 ? clean.charCodeAt(0) : 0;
        const low = foldEntityName(clean);
        const isCapWord =
          clean.length >= 2 &&
          isUpperCode(cc) &&
          !SLEEP_STOPWORDS.has(low) &&
          !ATTRIBUTION_VERBS.has(low);
        if (isCapWord && capRun.length < 3) {
          capRun.push(clean);
        } else {
          if (capRun.length >= 2) {
            recordPhrase(capRun, card, sentence);
          }
          capRun = [];
        }
      }
    }
  }

  const out: DiscoveredCompoundCandidate[] = [];
  for (const key of Object.keys(bucket)) {
    if (!hasOwn(bucket, key)) continue;
    const rec = bucket[key];
    const bridgesFragments = rec.words.filter((w) => singleWordCards.has(w)).length >= 2;
    if (rec.cardSet.size >= 2 || rec.occurrences >= 2 || bridgesFragments) {
      out.push({
        title: rec.bestSurface,
        key,
        words: rec.words,
        occurrences: rec.occurrences,
        supportingNuids: Array.from(rec.cardSet),
        sourceDocs: Array.from(rec.docSet),
        evidence: rec.evidence,
      });
    }
  }
  out.sort((a, b) => b.occurrences - a.occurrences || compareCodeUnit(a.title, b.title));
  return out;
}

function classifyPhraseCardRelationToPerson(
  phraseTitle: string,
  personCard: CoreCardRecord,
): 'none' | 'wrapper_duplicate' | 'derived_concept' {
  const personFold = entityIdentityKey(personCard.title);
  const phraseWords = tokenizeSurfaceWords(phraseTitle).map(stripPossessiveWord).filter(Boolean);
  if (phraseWords.length < 2 || !personFold) return 'none';

  const personWords = personFold.split(' ').filter(Boolean);
  const surname = personWords[personWords.length - 1] ?? '';
  if (!surname || surname.length < 3) return 'none';

  let matchesPerson = false;
  let matchesDerivedPerson = false;
  const remainingWords: string[] = [];

  for (let i = 0; i < phraseWords.length; i += 1) {
    const w = phraseWords[i];
    if (personWords.includes(w)) {
      matchesPerson = true;
      continue;
    }
    const derived = extractDerivedStem(w);
    if (derived && derived === surname) {
      matchesDerivedPerson = true;
      continue;
    }
    if (!SLEEP_STOPWORDS.has(w) && !ATTRIBUTION_VERBS.has(w)) {
      remainingWords.push(w);
    }
  }

  if (!matchesPerson && !matchesDerivedPerson) return 'none';
  if (remainingWords.length === 0) return 'wrapper_duplicate';
  if (matchesPerson && remainingWords.every((w) => WRAPPER_ATTRIBUTION_NOUNS.has(w))) {
    return 'wrapper_duplicate';
  }
  return 'derived_concept';
}

function detectCardContradictions(
  world: CoreWorldState,
  activeCards: readonly CoreCardRecord[],
  reconcileContraNuids: ReadonlySet<string>,
): Map<string, string[]> {
  const reasonsByNuid = new Map<string, string[]>();
  const addReason = (nuid: string, reason: string): void => {
    const list = reasonsByNuid.get(nuid) ?? [];
    if (!list.includes(reason)) list.push(reason);
    reasonsByNuid.set(nuid, list);
  };

  for (const nuid of reconcileContraNuids) {
    addReason(nuid, 'antonym_sig_conflict');
  }

  const byIdentity = Object.create(null) as Record<string, CoreCardRecord[]>;
  for (const card of activeCards) {
    if (card.fields?.contradiction_flag === 'true' || card.fields?.contradiction_flag === true) {
      addReason(card.nuid, 'explicit_contradiction_flag');
    }
    if (String(card.fields?.status ?? '').toLowerCase() === 'disputed') {
      addReason(card.nuid, 'marked_disputed');
    }

    const prose = cardReadableProse(card);
    if (
      /\bnot\b/i.test(prose) &&
      /\b(?:contradict|disputed|refuted|inconsistent|conflicting)\b/i.test(prose)
    ) {
      addReason(card.nuid, 'prose_dispute_cue');
    }

    const key = entityIdentityKey(card.title);
    if (key) addToNullBucket(byIdentity, key, card);
  }

  const SKIP_CONF_KEYS = new Set([
    'status', 'confidence_milli', 'source_doc', 'source_docs', 'source_start', 'source_end',
    'mention_count', 'merge_candidates', 'rejected_merge_candidates', 'cold_storage', 'cold_reason',
    'cold_merged_into', 'sleep_context_cues', 'sleep_context_summary', 'sleep_confidence_log',
    'created_by', 'discovered_by', 'nexus_uid',
  ]);

  for (const key of Object.keys(byIdentity)) {
    if (!hasOwn(byIdentity, key)) continue;
    const group = byIdentity[key];
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const a = group[i];
        const b = group[j];
        const rel = evaluateMentionAgainstCardScopes(
          { sig: a.sig, contextCues: buildActiveCardContextProfile(a, world).fallbackCues },
          buildActiveCardContextProfile(b, world),
        );
        if (rel === 'conflict') continue; // Separate entities with same name, not contradicting beliefs about same entity
        const fa = a.fields ?? {};
        const fb = b.fields ?? {};
        for (const fk of Object.keys(fa)) {
          if (SKIP_CONF_KEYS.has(fk) || !hasOwn(fb, fk)) continue;
          const va = String(fa[fk] ?? '').trim().toLowerCase();
          const vb = String(fb[fk] ?? '').trim().toLowerCase();
          if (va && vb && va !== vb && va !== '[tbd]' && vb !== '[tbd]') {
            const msg = `Conflicting value for field "${fk}": "${va}" vs "${vb}"`;
            addReason(a.nuid, msg);
            addReason(b.nuid, msg);
          }
        }
      }
    }
  }

  return reasonsByNuid;
}

function rewireLinksOnMerge(
  engine: LoreEngineInstance,
  worldId: string,
  sourceNuid: string,
  survivorNuid: string,
  actor: string,
  batchId: string,
): number {
  const world = engine.store.getWorld(worldId);
  const existingKeys = new Set<string>(
    world.links.map((l) => `${l.sourceNuid}::${l.targetNuid}::${String(l.relationshipType ?? '').toLowerCase()}`),
  );
  const incident = world.links
    .filter((l) => l.sourceNuid === sourceNuid || l.targetNuid === sourceNuid)
    .map((l) => ({ ...l }));

  let rewired = 0;
  for (const lnk of incident) {
    const nextSrc = lnk.sourceNuid === sourceNuid ? survivorNuid : lnk.sourceNuid;
    const nextTgt = lnk.targetNuid === sourceNuid ? survivorNuid : lnk.targetNuid;
    if (nextSrc === nextTgt) {
      engine.commands.link.delete({ worldId, actor, id: lnk.id, batchId });
      continue;
    }
    const key = `${nextSrc}::${nextTgt}::${String(lnk.relationshipType ?? '').toLowerCase()}`;
    if (existingKeys.has(key)) {
      engine.commands.link.delete({ worldId, actor, id: lnk.id, batchId });
      continue;
    }
    existingKeys.add(key);
    engine.commands.link.update({
      worldId,
      actor,
      id: lnk.id,
      batchId,
      updates: { sourceNuid: nextSrc, targetNuid: nextTgt },
    });
    rewired += 1;
  }
  return rewired;
}

function mergeCardIntoSurvivor(
  engine: LoreEngineInstance,
  params: {
    worldId: string;
    actor: string;
    batchId: string;
    duplicate: CoreCardRecord;
    survivor: CoreCardRecord;
    reason: string;
  },
): boolean {
  const { worldId, actor, batchId, duplicate, survivor, reason } = params;
  const world = engine.store.getWorld(worldId);
  const freshDup = world.cards.get(duplicate.nuid);
  const freshSurv = world.cards.get(survivor.nuid);
  if (!freshDup || freshDup.deleted || isColdStorageCard(freshDup)) return false;
  if (!freshSurv || freshSurv.deleted || isColdStorageCard(freshSurv)) return false;

  const docs = Array.from(new Set([...listCardSourceDocs(freshSurv), ...listCardSourceDocs(freshDup)]));
  const nextContent = appendAttributedEvidenceText(
    freshSurv.content,
    freshDup.content,
    listCardSourceDocs(freshDup)[0] ?? 'merged',
  );
  const nextMentionCount =
    Number(freshSurv.fields?.mention_count ?? 1) + Math.max(1, Number(freshDup.fields?.mention_count ?? 1));
  const cleanMergedKey = entityIdentityKey(freshDup.title);
  const remainingCands = splitPipeField(freshSurv.fields?.merge_candidates).filter(
    (entry) => !entry.toLowerCase().startsWith(cleanMergedKey),
  );

  const patchFields: Record<string, unknown> = {
    source_docs: docs.join(' | ') || String(freshSurv.fields?.source_docs ?? ''),
    mention_count: String(nextMentionCount),
    merge_candidates: remainingCands.join(' | '),
  };
  if (docs.length > 0 && !freshSurv.fields?.source_doc) {
    patchFields.source_doc = docs[0];
  }

  engine.commands.card.update({
    worldId,
    actor,
    nuid: freshSurv.nuid,
    batchId,
    mode: 'discovery',
    patch: {
      content: nextContent,
      fields: patchFields,
    },
  });

  const cues = extractContextCues(cardReadableProse(freshDup), freshDup.title, 6);
  const scope = mentionScope(freshSurv.sig, [], cues);
  engine.commands.alias.noteSurface({
    worldId,
    actor,
    targetNuid: freshSurv.nuid,
    surface: freshDup.title,
    scope,
    batchId,
  });

  rewireLinksOnMerge(engine, worldId, freshDup.nuid, freshSurv.nuid, actor, batchId);

  const dupTags = Array.from(
    new Set([
      ...(freshDup.tags ?? []).filter((t) => String(t).toLowerCase() !== 'tbd'),
      'cold-storage',
    ]),
  );
  engine.commands.card.update({
    worldId,
    actor,
    nuid: freshDup.nuid,
    batchId,
    mode: 'discovery',
    patch: {
      tags: dupTags,
      fields: {
        status: 'cold',
        cold_storage: 'true',
        cold_reason: reason,
        cold_merged_into: freshSurv.nuid,
        cold_retired_at_tick: String(world.tick),
        merge_candidates: '',
      },
    },
  });
  return true;
}

/**
 * Runs one pure Sleep Cycle step across all 5 consolidation jobs:
 * 1. build_context
 * 2. discover_and_settle_tbd (multi-word concept discovery, 1-edit TBD typo folding, grounded TBD settlement)
 * 3. merge_duplicates (merge_candidates, attribution phrases, split fragments, plurals/derived forms -> cold storage)
 * 4. link_ideas (reconcileCanon + multi-word titles + directional verbs + derived stems + person links + shared cues)
 * 5. revise_confidence (corroboration up to asserted, contradictions & ungrounded down to disputed/lower)
 */
export function runCoreSleepCycleStep(input: SleepCycleStepInput): SleepCycleStepResult {
  const worldId = input.worldId ?? 'default';
  const engine = input.engine;
  const world = engine.store.getWorld(worldId);
  const lexicon = input.lexicon ?? getDefaultYggdrasilLexicon();
  const commitPolicy: SleepCycleCommitPolicy = input.commitPolicy ?? 'stage-review';
  const cycleNumber = Math.max(1, Math.trunc(input.cycleNumber ?? 1));
  const role: ObserverRole = input.role ?? 'external';
  const observer = sanitizeSleepObserverForRole(input.observer, role);
  const organToggles = resolvePantheonOrganToggles(undefined, input.organToggles);
  let forsetiEvaluated = 0;
  let bifrostOpticsEvaluated = 0;
  let bifrostOpticsFlagged = 0;
  const isCreatorRole = role === 'creator';
  const sleepAccessCache = new Map<string, boolean>();
  const isCardAccessibleForSleep = (card: CoreCardRecord | undefined): card is CoreCardRecord => {
    if (!isSleepWorkingCard(card)) return false;
    if (isCreatorRole) return true;
    const cached = sleepAccessCache.get(card.nuid);
    if (cached !== undefined) return cached;
    const bState = card.boundary?.state ?? 'open';
    const clearance = card.boundary?.clearance ?? 'public';
    if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') {
      sleepAccessCache.set(card.nuid, false);
      return false;
    }
    const allowed = filterCardForObserver(world, card, { observer, role, actingForCreator: false }) !== null;
    sleepAccessCache.set(card.nuid, allowed);
    return allowed;
  };
  const highThreshold = input.highConfidenceThreshold ?? DEFAULT_SLEEP_CYCLE_CONFIG.highConfidenceThreshold;
  const caps: SleepCycleCapConfig = {
    ...DEFAULT_SLEEP_CYCLE_CONFIG.caps,
    ...(input.caps ?? {}),
  };

  const workingBufferEnabled = input.enableWorkingBufferTriage !== false;
  const boundedWorkingBufferInput: WorkingBufferEntry[] = Array.isArray(input.workingBuffer)
    ? input.workingBuffer.slice(Math.max(0, input.workingBuffer.length - WORKING_BUFFER_MAX_ENTRIES))
    : [];
  const sortedBufferForDigest = boundedWorkingBufferInput
    .slice()
    .sort((a, b) => compareCodeUnit(String(a.entryId), String(b.entryId)));
  const hasUntriagedWorkingBuffer =
    workingBufferEnabled && sortedBufferForDigest.some((e) => e && !e.triaged);

  const visibleDigestCardLines: string[] = [];
  for (const c of world.cards.values()) {
    if (!isCardAccessibleForSleep(c)) continue;
    visibleDigestCardLines.push(`${c.nuid}:${c.version}:${String(c.fields?.status ?? '')}`);
  }
  visibleDigestCardLines.sort(compareCodeUnit);
  const inputDigest = computeDualLaneDigestHex(
    [
      `c=${cycleNumber}`,
      `r=${role}`,
      `p=${commitPolicy}`,
      `cards=${visibleDigestCardLines.join(',')}`,
      `buf=${sortedBufferForDigest
        .map((e) => `${e.entryId}:${e.ageTicks}:${e.triaged ? 1 : 0}:${e.scoreMilli}:${e.sourceFamilyId ?? ''}`)
        .join(',')}`,
    ].join('|'),
  );

  const readContentForSleep = (card: CoreCardRecord): string => {
    if (typeof input.readCardContent === 'function') {
      try {
        const res = input.readCardContent(card);
        if (typeof res === 'string') return res;
      } catch {
        return typeof card.fields?.summary === 'string' ? card.fields.summary : '';
      }
    }
    return typeof card.content === 'string' ? card.content : '';
  };

  const finalizeReceiptAndQueue = (opts: {
    bufferDropped: number;
    proposalsList: readonly SleepProposal[];
    stepSummary: SleepCycleStepSummary;
    settledTbdNuids?: ReadonlySet<string>;
    contradictionNuids?: ReadonlySet<string>;
  }): { consolidationReceipt: SleepConsolidationReceipt; wakeUpActionQueue: WakeUpActionQueueItem[] } => {
    for (let i = 0; i < opts.proposalsList.length; i += 1) {
      const p = opts.proposalsList[i];
      if (!p || p.parentContainerId !== undefined || !p.targetNuid) continue;
      const targetCard = world.cards.get(p.targetNuid);
      if (!targetCard) continue;
      const pid =
        targetCard.parentContainerId ?? resolveDeterministicParentContainerId(targetCard, null);
      if (pid) p.parentContainerId = pid;
    }
    const queue = buildWakeUpActionQueueFromWorld(world, {
      observer,
      role,
      settledTbdNuids: opts.settledTbdNuids,
      contradictionNuids: opts.contradictionNuids,
      pendingProposals: opts.proposalsList,
      limit: input.wakeUpQueueLimit,
    });
    const stagedTotal = opts.proposalsList.filter((p) => !p.applied && !p.blockedByImmune).length;
    const promoted = opts.stepSummary.promotedToAsserted;
    const contested = opts.stepSummary.contradictionsDetected + opts.stepSummary.markedDisputed;
    const retracted = opts.stepSummary.coldStored + opts.stepSummary.inferredTagsRemoved;
    const outputDigest = computeDualLaneDigestHex(
      [
        `in=${inputDigest}`,
        `bd=${opts.bufferDropped}`,
        `st=${stagedTotal}`,
        `pr=${promoted}`,
        `ct=${contested}`,
        `rt=${retracted}`,
        `props=${opts.proposalsList
          .map((p) => `${p.id}:${p.applied ? 1 : 0}:${p.blockedByImmune ? 1 : 0}`)
          .sort(compareCodeUnit)
          .join(',')}`,
        `wq=${queue.map((q) => `${q.cardNuid}:${q.reason}:${q.priorityMilli}`).join(',')}`,
      ].join('|'),
    );
    return {
      consolidationReceipt: {
        bufferDropped: opts.bufferDropped,
        staged: stagedTotal,
        promoted,
        contested,
        retracted,
        inputDigest,
        outputDigest,
      },
      wakeUpActionQueue: queue,
    };
  };

  const preSchedule = computeAdaptiveSleepSchedule({
    world,
    usage: input.usage,
    config: {
      caps,
      maxActionsPerCycle: input.maxActionsPerCycle ?? DEFAULT_SLEEP_CYCLE_CONFIG.maxActionsPerCycle,
      highConfidenceThreshold: highThreshold,
    },
  });

  const actionBudget = Math.max(
    1,
    Math.round(input.maxActionsPerCycle ?? preSchedule.recommendedMaxActions ?? 12),
  );
  const summary = createEmptySummary();
  const proposals: SleepProposal[] = [];
  let totalActiveCards = 0;
  for (const c of world.cards.values()) {
    if (isCardAccessibleForSleep(c)) totalActiveCards += 1;
  }
  const createIncrementalTelemetry = (
    partial: Partial<SleepIncrementalTelemetry>,
  ): SleepIncrementalTelemetry => ({
    incremental: false,
    fullScan: true,
    cardsScanned: 0,
    totalActiveCards,
    dirtyCardCount: 0,
    neighborhoodCardCount: 0,
    changedLinkCount: 0,
    changeCursorBefore: 0,
    changeCursorAfter: world.changes.length,
    shortCircuitedIdle: false,
    dstarHubNuid: input.dstarCache?.hubNuid ?? null,
    dstarRoutesChecked: 0,
    dstarRepairsRun: 0,
    dstarUsedCachedSessions: 0,
    dstarReroutedCount: 0,
    dstarBrokenCount: 0,
    dstarNodesExpanded: 0,
    ...partial,
  });

  let stepBehavioralDecision: BehavioralControlStepResult | undefined;
  if (organToggles.skollHati && input.behavioralControl) {
    const behavioralDecision = evaluateBehavioralControlStep(
      input.behavioralControl,
      input.behavioralInput,
    );
    stepBehavioralDecision = behavioralDecision;
    if (!behavioralDecision.allowed) {
      const earlyOut = finalizeReceiptAndQueue({ bufferDropped: 0, proposalsList: proposals, stepSummary: summary });
      return {
        ok: false,
        cycle: cycleNumber,
        commitPolicy,
        batchId: null,
        progressed: false,
        appliedCount: 0,
        stagedCount: 0,
        blockedCount: 0,
        proposals: [],
        summary,
        schedule: preSchedule,
        reconciliation: reconcileCanon({ cards: [], links: [], lexicon }),
        incremental: createIncrementalTelemetry({
          incremental: Boolean(input.incremental || input.sinceChangeCursor !== undefined),
          fullScan: !(input.incremental || input.sinceChangeCursor !== undefined),
          cardsScanned: 0,
          changeCursorBefore: input.sinceChangeCursor ?? 0,
          changeCursorAfter: world.changes.length,
        }),
        consolidationReceipt: earlyOut.consolidationReceipt,
        wakeUpActionQueue: earlyOut.wakeUpActionQueue,
        ...(input.workingBuffer ? { workingBufferAfter: boundedWorkingBufferInput } : {}),
        pausedReason: behavioralDecision.reason,
        behavioralDecision,
        niflheimCooling: {
          active: Boolean(organToggles.niflheim && input.echoCooling),
          stepped: false,
          meanHeatMilli: null,
        },
        organTelemetry: {
          toggles: organToggles,
          skollHatiFired: true,
          forsetiEvaluated: 0,
          niflheimStepped: false,
          bifrostOpticsEvaluated: 0,
          bifrostOpticsFlagged: 0,
        },
      };
    }
  }

  if (!preSchedule.shouldRun && preSchedule.mode === 'paused') {
    const earlyOut = finalizeReceiptAndQueue({ bufferDropped: 0, proposalsList: proposals, stepSummary: summary });
    return {
      ok: false,
      cycle: cycleNumber,
      commitPolicy,
      batchId: null,
      progressed: false,
      appliedCount: 0,
      stagedCount: 0,
      blockedCount: 0,
      proposals: [],
      summary,
      schedule: preSchedule,
      reconciliation: reconcileCanon({ cards: [], links: [], lexicon }),
      incremental: createIncrementalTelemetry({
        incremental: Boolean(input.incremental || input.sinceChangeCursor !== undefined),
        fullScan: !(input.incremental || input.sinceChangeCursor !== undefined),
        cardsScanned: 0,
        changeCursorBefore: input.sinceChangeCursor ?? 0,
        changeCursorAfter: world.changes.length,
      }),
      consolidationReceipt: earlyOut.consolidationReceipt,
      wakeUpActionQueue: earlyOut.wakeUpActionQueue,
      ...(input.workingBuffer ? { workingBufferAfter: boundedWorkingBufferInput } : {}),
      pausedReason: preSchedule.stopReason,
      niflheimCooling: {
        active: Boolean(organToggles.niflheim && input.echoCooling),
        stepped: false,
        meanHeatMilli: null,
      },
      organTelemetry: {
        toggles: organToggles,
        skollHatiFired: Boolean(stepBehavioralDecision),
        forsetiEvaluated: 0,
        niflheimStepped: false,
        bifrostOpticsEvaluated: 0,
        bifrostOpticsFlagged: 0,
      },
    };
  }

  const approvedProposalSet =
    input.approvedProposalIds && input.approvedProposalIds.length > 0
      ? new Set(input.approvedProposalIds)
      : null;
  const canApply =
    commitPolicy === 'auto-high-confidence' ||
    (commitPolicy === 'apply-approved' && approvedProposalSet !== null);
  const batchId = canApply ? (input.batchId ?? `sleep-${world.tick}-${cycleNumber}`) : null;
  let remainingBudget = actionBudget;
  let appliedCount = 0;
  let hitGrowthCap = false;
  let hitCapReason = '';
  const maxStagedPerStage = Math.max(actionBudget * 3, 60);

  // Per-step inverted link index built once and kept in sync across merges and new links.
  const incidentLinks = new Map<string, CoreLinkRecord[]>();
  const linkPairSet = new Set<string>();
  const linkIdSet = new Set<string>();
  let nextLinkSeq = world.links.length + 1;
  const canonicalPairKey = (a: string, b: string): string => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
  const addLinkToIndex = (link: CoreLinkRecord): void => {
    linkIdSet.add(link.id);
    linkPairSet.add(canonicalPairKey(link.sourceNuid, link.targetNuid));
    let srcList = incidentLinks.get(link.sourceNuid);
    if (!srcList) {
      srcList = [];
      incidentLinks.set(link.sourceNuid, srcList);
    }
    srcList.push(link);
    if (link.targetNuid !== link.sourceNuid) {
      let tgtList = incidentLinks.get(link.targetNuid);
      if (!tgtList) {
        tgtList = [];
        incidentLinks.set(link.targetNuid, tgtList);
      }
      tgtList.push(link);
    }
  };
  const rebuildStepLinkIndex = (): void => {
    incidentLinks.clear();
    linkPairSet.clear();
    linkIdSet.clear();
    for (const link of world.links) {
      addLinkToIndex(link);
    }
  };
  const allocStepLinkId = (prefix: string): string => {
    const base = `${prefix}-c${cycleNumber}`;
    while (linkIdSet.has(`${base}-${nextLinkSeq}`)) {
      nextLinkSeq += 1;
    }
    const id = `${base}-${nextLinkSeq}`;
    nextLinkSeq += 1;
    return id;
  };
  rebuildStepLinkIndex();

  const dirtyInfo = collectSleepDirtySet({
    world,
    sinceChangeCursor: input.sinceChangeCursor,
    dirtyNuids: input.dirtyNuids,
    changedLinkIds: input.changedLinkIds,
    reteDirtyEntityNames: input.reteDirtyEntityNames,
    incremental: input.incremental,
    maxHops: input.maxHops,
    maxNeighborhood: input.maxNeighborhood,
    incidentLinks,
  });

  const hasLexiconConsolidationWork =
    input.enableLexiconConsolidation !== false &&
    Boolean(
      input.lexicalReceiptRing ||
        (input.lexicalReceiptOutcomes && input.lexicalReceiptOutcomes.length > 0) ||
        input.collocationRing ||
        input.quarantineTracker,
    );

  const hasResidualMiningWork =
    input.enableResidualSchemaMiner !== false &&
    Boolean(input.residualReceipts && input.residualReceipts.length > 0);

  if (
    !dirtyInfo.fullScan &&
    dirtyInfo.neighborhoodNuids.length === 0 &&
    dirtyInfo.changedLinkIds.length === 0 &&
    !hasUntriagedWorkingBuffer &&
    !hasLexiconConsolidationWork &&
    !hasResidualMiningWork
  ) {
    const idleSchedule = computeAdaptiveSleepSchedule({
      world,
      usage: input.usage,
      idleCycles: 1,
      config: {
        caps,
        maxActionsPerCycle: actionBudget,
        highConfidenceThreshold: highThreshold,
      },
    });
    const idleOut = finalizeReceiptAndQueue({ bufferDropped: 0, proposalsList: proposals, stepSummary: summary });
    return {
      ok: true,
      cycle: cycleNumber,
      commitPolicy,
      batchId: null,
      progressed: false,
      appliedCount: 0,
      stagedCount: 0,
      blockedCount: 0,
      proposals: [],
      summary,
      schedule: idleSchedule,
      reconciliation: reconcileCanon({ cards: [], links: [], lexicon }),
      incremental: createIncrementalTelemetry({
        incremental: true,
        fullScan: false,
        cardsScanned: 0,
        dirtyCardCount: 0,
        neighborhoodCardCount: 0,
        changedLinkCount: 0,
        changeCursorBefore: dirtyInfo.changeCursorBefore,
        changeCursorAfter: dirtyInfo.changeCursorAfter,
        shortCircuitedIdle: true,
      }),
      consolidationReceipt: idleOut.consolidationReceipt,
      wakeUpActionQueue: idleOut.wakeUpActionQueue,
      ...(input.workingBuffer ? { workingBufferAfter: boundedWorkingBufferInput } : {}),
    };
  }

  const scopeNuidSet = new Set<string>(dirtyInfo.neighborhoodNuids);
  const stepDirtyNuids = new Set<string>(dirtyInfo.dirtyNuids);
  const stepChangedLinkIds = new Set<string>(dirtyInfo.changedLinkIds);

  const findPropCheck = (proposalId: string) => {
    const match = (input.proprioceptionChecks ?? []).find(
      (c) => !c.proposalIdPrefix || proposalId.startsWith(c.proposalIdPrefix),
    );
    return match
      ? {
        frame: match.frame,
        lmProposal: match.lmProposal,
        stage: match.stage,
        declaredNodeIds: match.declaredNodeIds,
      }
      : undefined;
  };

  const listActiveWorkingCards = (): CoreCardRecord[] => {
    const out: CoreCardRecord[] = [];
    for (const c of world.cards.values()) {
      if (!isCardAccessibleForSleep(c)) continue;
      out.push(c);
    }
    return out;
  };

  let fullScanBatchCards: CoreCardRecord[] | null = null;
  let fullScanBatchNuidSet: Set<string> | null = null;
  let sweepOffsetNext = 0;
  let sweepComplete = true;
  if (dirtyInfo.fullScan && input.maxFullScanBatch && input.maxFullScanBatch > 0 && totalActiveCards > input.maxFullScanBatch) {
    const allWorking = listActiveWorkingCards();
    const batchLen = Math.min(allWorking.length, Math.max(25, Math.trunc(input.maxFullScanBatch)));
    const rawOffset = Math.max(0, Math.trunc(input.sweepOffset ?? 0));
    const startIdx = allWorking.length > 0 ? rawOffset % allWorking.length : 0;
    const picked: CoreCardRecord[] = [];
    for (let k = 0; k < batchLen; k += 1) {
      picked.push(allWorking[(startIdx + k) % allWorking.length]);
    }
    fullScanBatchCards = picked;
    fullScanBatchNuidSet = new Set(picked.map((c) => c.nuid));
    sweepOffsetNext = allWorking.length > 0 ? (startIdx + batchLen) % allWorking.length : 0;
    sweepComplete = startIdx + batchLen >= allWorking.length;
  }

  const listScopedWorkingCards = (): CoreCardRecord[] => {
    if (dirtyInfo.fullScan) {
      return fullScanBatchCards ?? listActiveWorkingCards();
    }
    const out: CoreCardRecord[] = [];
    for (const nuid of scopeNuidSet) {
      const c = world.cards.get(nuid);
      if (!isCardAccessibleForSleep(c)) continue;
      out.push(c);
    }
    return out;
  };

  const blockedByJob: Record<SleepJobKind, number> = {
    triage_working_buffer: 0,
    build_context: 0,
    link_ideas: 0,
    revise_confidence: 0,
    discover_and_settle_tbd: 0,
    merge_duplicates: 0,
    compact_and_seal: 0,
    consolidate_lexicon: 0,
    mine_residual_schemas: 0,
  };
  const tryApply = (
    p: Omit<SleepProposal, 'applied' | 'blockedByImmune' | 'immuneVerdict'>,
    immuneCheck: SleepImmuneCheckInput,
    executor: () => boolean,
  ): boolean => {
    const verdict = evaluateSleepImmuneGate(
      {
        ...immuneCheck,
        ...(findPropCheck(p.id) ? { proprioceptionCheck: findPropCheck(p.id) } : {}),
      },
      world,
    );
    if (!verdict.allowed) {
      summary.immuneBlocked += 1;
      blockedByJob[p.job] = (blockedByJob[p.job] ?? 0) + 1;
      proposals.push({
        ...p,
        applied: false,
        blockedByImmune: true,
        immuneVerdict: verdict,
      });
      return false;
    }
    let executed = false;
    const isExplicitlyApproved = Boolean(approvedProposalSet && approvedProposalSet.has(p.id));
    const allowedByPolicy =
      commitPolicy === 'apply-approved'
        ? isExplicitlyApproved
        : canApply && p.safeToAutoApply;
    if (allowedByPolicy && remainingBudget > 0) {
      executed = executor();
      if (executed) {
        remainingBudget -= 1;
        appliedCount += 1;
        summary.byJob[p.job] += 1;
      }
    }
    proposals.push({
      ...p,
      applied: executed,
      blockedByImmune: false,
      immuneVerdict: verdict,
    });
    return executed;
  };

  // Plan consolidation priorities & per-job budgets using STRIPS GOAP + ActionRegistry costs.
  const activeBeforeDiscover = listScopedWorkingCards();
  const seenKeysForPressure = new Set<string>();
  let duplicatesPressure = false;
  let underLinkedCount = 0;
  let tbdOrDiscoveryPressure = false;
  let contextPressure = false;
  let confidencePressure = false;
  for (const sc of activeBeforeDiscover) {
    const sk = entityIdentityKey(sc.title);
    if (sk) {
      if (seenKeysForPressure.has(sk)) duplicatesPressure = true;
      seenKeysForPressure.add(sk);
    }
    if (splitPipeField(sc.fields?.merge_candidates).length > 0) duplicatesPressure = true;
    if ((incidentLinks.get(sc.nuid)?.length ?? 0) < 2) underLinkedCount += 1;
    if (isTbdCardRecord(sc) || cardReadableProse(sc).length >= 24) tbdOrDiscoveryPressure = true;
    if (!String(sc.fields?.sleep_context_cues ?? '').trim()) contextPressure = true;
    if (String(sc.fields?.status ?? 'provisional').toLowerCase() !== 'asserted') confidencePressure = true;
  }
  const goapPlan = planSleepConsolidationGoap({
    actionBudget,
    pressure: {
      workingBufferPresent: hasUntriagedWorkingBuffer,
      duplicatesPresent: duplicatesPressure || activeBeforeDiscover.length >= 2,
      unlinkedPresent: underLinkedCount >= 2,
      confidenceWorkPresent: confidencePressure,
      tbdOrDiscoveryPresent: tbdOrDiscoveryPressure,
      contextWorkPresent: contextPressure,
    },
    registry: input.actionRegistry,
    cycleNumber,
    tick: world.tick,
  });

  // ── Job 0: Triage Bounded Working Episodic Buffer (Ring 1, stage-only) ────
  let workingBufferDropped = 0;
  let workingBufferAfter: WorkingBufferEntry[] | undefined = input.workingBuffer
    ? boundedWorkingBufferInput.slice()
    : undefined;
  if (workingBufferEnabled && input.workingBuffer) {
    const forsetiBonusById = Object.create(null) as Record<string, number>;
    if (organToggles.forseti && sortedBufferForDigest.length > 0) {
      const cap = Math.min(64, sortedBufferForDigest.length);
      const vaultAnchorTerms = activeBeforeDiscover
        .slice()
        .sort((a, b) => compareCodeUnit(a.nuid, b.nuid))
        .slice(0, 32)
        .map((c) => `${c.title} ${(c.tags ?? []).join(' ')}`.trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 240);
      const querySample =
        vaultAnchorTerms ||
        sortedBufferForDigest
          .slice(0, cap)
          .map((e) => String(e?.text ?? '').trim())
          .filter(Boolean)
          .join(' ')
          .slice(0, 240);
      if (querySample) {
        const bufferCandidates = sortedBufferForDigest.slice(0, cap).map((e) => ({
          id: e.entryId,
          text: String(e.text ?? ''),
        }));
        const rr = rankByHybridRelevance(bufferCandidates, {
          queryText: querySample,
          observerRole: role,
        });
        forsetiEvaluated += bufferCandidates.length;
        for (let i = 0; i < rr.ranked.length; i += 1) {
          const entry = rr.ranked[i];
          if (Number.isFinite(entry.scoreMilli) && entry.scoreMilli >= 0) {
            forsetiBonusById[entry.candidate.id] = entry.scoreMilli;
          }
        }
      }
    }
    const job0Proposals: SleepProposal[] = [];
    const nextBuffer: WorkingBufferEntry[] = [];
    for (const rawEntry of sortedBufferForDigest) {
      if (!rawEntry) continue;
      if (rawEntry.triaged) {
        nextBuffer.push(rawEntry);
        continue;
      }
      const computedScore = scoreWorkingBufferEntryMilli(rawEntry.salienceSignals ?? {});
      const forsetiScore = Object.prototype.hasOwnProperty.call(forsetiBonusById, rawEntry.entryId)
        ? forsetiBonusById[rawEntry.entryId]
        : 0;
      const baseScore =
        computedScore > 0
          ? computedScore
          : Math.max(0, Math.min(1000, Math.trunc(Number(rawEntry.scoreMilli) || 0)));
      const forsetiBonusMilli =
        organToggles.forseti && baseScore > 0 ? Math.floor(forsetiScore / 5) : 0;
      const scoreMilli = Math.min(1000, baseScore + forsetiBonusMilli);
      if (scoreMilli >= WORKING_BUFFER_STAGE_THRESHOLD_MILLI) {
        job0Proposals.push({
          id: `triage:${rawEntry.entryId}`,
          job: 'triage_working_buffer',
          confidenceMilli: scoreMilli,
          summary: `Stage provisional note from ${rawEntry.sourceKind}:${rawEntry.sourceId} (score=${scoreMilli})`,
          safeToAutoApply: false,
          applied: false,
          blockedByImmune: false,
          immuneVerdict: { allowed: true, severity: 'ok', reasons: [] },
          detail: {
            shadowBlock: true,
            provisionalStatus: 'provisional',
            entryId: rawEntry.entryId,
            sourceKind: rawEntry.sourceKind,
            sourceId: rawEntry.sourceId,
            text: rawEntry.text,
            scoreMilli,
            baseScoreMilli: baseScore,
            forsetiBonusMilli,
            ...(rawEntry.sourceFamilyId ? { sourceFamilyId: rawEntry.sourceFamilyId } : {}),
          },
        });
        summary.workingBufferStaged += 1;
        nextBuffer.push({ ...rawEntry, scoreMilli, triaged: true });
      } else if (Math.trunc(Number(rawEntry.ageTicks) || 0) >= WORKING_BUFFER_EXPIRY_TICKS) {
        workingBufferDropped += 1;
        summary.workingBufferDropped += 1;
      } else {
        nextBuffer.push({
          ...rawEntry,
          scoreMilli,
          ageTicks: Math.max(0, Math.trunc(Number(rawEntry.ageTicks) || 0)) + 1,
        });
      }
    }
    job0Proposals.sort((a, b) => b.confidenceMilli - a.confidenceMilli || compareCodeUnit(a.id, b.id));
    for (let i = 0; i < job0Proposals.length; i += 1) {
      proposals.push(job0Proposals[i]);
    }
    while (nextBuffer.length > WORKING_BUFFER_MAX_ENTRIES) {
      const expIdx = nextBuffer.findIndex(
        (e) => e.triaged || e.ageTicks >= WORKING_BUFFER_EXPIRY_TICKS,
      );
      if (expIdx >= 0) nextBuffer.splice(expIdx, 1);
      else nextBuffer.shift();
    }
    workingBufferAfter = nextBuffer;
  }
  const job2AppliedCap =
    goapPlan.budgetByJob.discover_and_settle_tbd > 0
      ? goapPlan.budgetByJob.discover_and_settle_tbd
      : Math.max(1, Math.floor(actionBudget / 3));
  const minLinkReserve =
    goapPlan.budgetByJob.link_ideas > 0 && underLinkedCount >= 2
      ? Math.min(2, goapPlan.budgetByJob.link_ideas)
      : 0;

  // Real consolidation runs first: Job 2 Discover/TBD, Job 3 Merge/Cold, Job 4 Link, Job 5 Confidence;
  // Job 1 (build_context metadata indexing) runs afterward on leftover budget so metadata never starves real work.

  // ── Job 2: Discover Cards & Settle [TBD] Placeholders ─────────────────────
  const hasAnyTbdInScope = activeBeforeDiscover.some((c) => isTbdCardRecord(c));
  const tbdTargetsByLen = new Map<number, Array<{ card: CoreCardRecord; key: string }>>();
  if (hasAnyTbdInScope) {
    const tbdCandidatePool = dirtyInfo.fullScan ? activeBeforeDiscover : listActiveWorkingCards();
    for (const target of tbdCandidatePool) {
      if (isTbdCardRecord(target)) continue;
      const targetKey = entityIdentityKey(target.title);
      if (!targetKey || targetKey.includes(' ')) continue;
      let bucket = tbdTargetsByLen.get(targetKey.length);
      if (!bucket) {
        bucket = [];
        tbdTargetsByLen.set(targetKey.length, bucket);
      }
      bucket.push({ card: target, key: targetKey });
    }
  }
  const mergesBeforeJob2 = summary.duplicatesMerged;
  let job2Staged = 0;

  // 2A. Typo TBD folding (e.g., "Pharoan" -> "Pharaon")
  for (const tbdCard of activeBeforeDiscover) {
    if (canApply && (remainingBudget <= 0 || summary.byJob.discover_and_settle_tbd >= job2AppliedCap)) break;
    if (!canApply && job2Staged >= maxStagedPerStage) break;
    if (!isTbdCardRecord(tbdCard)) continue;
    const tbdKey = entityIdentityKey(tbdCard.title);
    if (tbdKey && !tbdKey.includes(' ')) {
      const typoMatches: CoreCardRecord[] = [];
      for (const lenCandidate of [tbdKey.length - 1, tbdKey.length, tbdKey.length + 1]) {
        for (const entry of tbdTargetsByLen.get(lenCandidate) ?? []) {
          if (entry.card.nuid === tbdCard.nuid || entry.card.deleted || isColdStorageCard(entry.card)) continue;
          if (boundedEditDistanceOne(tbdKey, entry.key)) {
            typoMatches.push(entry.card);
          }
        }
      }
      if (typoMatches.length === 1) {
        const survivor = typoMatches[0];
        const applied = tryApply(
          {
            id: `tbd-fold:${tbdCard.nuid}->${survivor.nuid}`,
            job: 'discover_and_settle_tbd',
            confidenceMilli: 910,
            summary: `Fold TBD typo "${tbdCard.title}" into "${survivor.title}"`,
            targetNuid: survivor.nuid,
            secondaryNuid: tbdCard.nuid,
            safeToAutoApply: true,
          },
          {
            action: 'merge_duplicate',
            sourceNuid: tbdCard.nuid,
            targetNuid: survivor.nuid,
            sourceOrigin: 'rule',
          },
          () => {
            const ok = mergeCardIntoSurvivor(engine, {
              worldId,
              actor: observer,
              batchId: batchId!,
              duplicate: tbdCard,
              survivor,
              reason: `TBD typo folded into "${survivor.title}"`,
            });
            if (ok) {
              summary.tbdsSettled += 1;
              summary.duplicatesMerged += 1;
              summary.coldStored += 1;
            }
            return ok;
          },
        );
        if (!canApply) job2Staged += 1;
        if (applied) continue;
      }
    }

    // 2B. Evidence-backed TBD settlement -> provisional
    const prose = cardReadableProse(tbdCard);
    const incidentLinkCount = (incidentLinks.get(tbdCard.nuid) ?? []).length;
    if (prose.length >= 25 || incidentLinkCount >= 2) {
      const cls = classifyEntitySig({
        title: tbdCard.title,
        body: prose,
        tags: (tbdCard.tags ?? []).filter((t) => String(t).toLowerCase() !== 'tbd'),
      });
      const canReSig = tbdCard.sig === 'CPT' && cls.sig !== 'CPT' && cls.confidence >= 0.78;
      tryApply(
        {
          id: `tbd-settle:${tbdCard.nuid}`,
          job: 'discover_and_settle_tbd',
          confidenceMilli: 860,
          summary: `Settle TBD "${tbdCard.title}" to provisional${canReSig ? ` (${cls.sig})` : ''}`,
          targetNuid: tbdCard.nuid,
          targetTitle: tbdCard.title,
          safeToAutoApply: true,
        },
        {
          action: 'settle_tbd',
          targetNuid: tbdCard.nuid,
          targetTitle: tbdCard.title,
          sourceOrigin: 'rule',
        },
        () => {
          const nextSig = canReSig ? cls.sig : tbdCard.sig;
          const nextTags = (tbdCard.tags ?? []).filter((t) => String(t).toLowerCase() !== 'tbd');
          if (!nextTags.includes('settled')) nextTags.push('settled');
          engine.commands.card.update({
            worldId,
            actor: observer,
            nuid: tbdCard.nuid,
            batchId: batchId!,
            mode: 'discovery',
            patch: {
              sig: nextSig,
              type: nextSig,
              tags: nextTags,
              fields: {
                status: 'provisional',
                confidence_milli: String(Math.max(parseConfidenceMilli(tbdCard), 620)),
              },
            },
          });
          summary.tbdsSettled += 1;
          return true;
        },
      );
      if (!canApply) job2Staged += 1;
    }
  }
  if (summary.duplicatesMerged > mergesBeforeJob2) {
    rebuildStepLinkIndex();
  }

  // 2C. Multi-word concept discovery (e.g., "Classical Conditioning")
  const compoundCandidates =
    (!canApply && job2Staged >= maxStagedPerStage) ||
    (canApply && (remainingBudget <= 0 || summary.byJob.discover_and_settle_tbd >= job2AppliedCap))
      ? []
      : findMultiWordConceptCandidates(listScopedWorkingCards());
  for (const cand of compoundCandidates) {
    if (canApply && (remainingBudget <= 0 || summary.byJob.discover_and_settle_tbd >= job2AppliedCap)) break;
    if (!canApply && job2Staged >= maxStagedPerStage) break;
    if (world.cards.size >= caps.maxTotalCards) {
      hitGrowthCap = true;
      hitCapReason = `Cards ${world.cards.size} >= ${caps.maxTotalCards} cap`;
      break;
    }
    const cls = classifyEntitySig({ title: cand.title, body: cand.evidence });
    const sig = cls.confidence >= 0.8 && cls.sig !== 'LOR' ? cls.sig : 'CPT';
    tryApply(
      {
        id: `discover:${cand.key}`,
        job: 'discover_and_settle_tbd',
        confidenceMilli: 880,
        summary: `Discover multi-word concept card "${cand.title}" [${sig}]`,
        targetTitle: cand.title,
        safeToAutoApply: true,
        detail: { occurrences: cand.occurrences, supportingCount: cand.supportingNuids.length },
      },
      {
        action: 'discover_card',
        targetTitle: cand.title,
        sourceOrigin: 'rule',
      },
      () => {
        const freshWorld = engine.store.getWorld(worldId);
        const already = Array.from(freshWorld.cards.values()).some(
          (c) => !c.deleted && !isColdStorageCard(c) && entityIdentityKey(c.title) === cand.key,
        );
        if (already) return false;
        const nuid = allocateDeterministicSleepNuid(freshWorld, sig, cand.title);
        const tplId = getDefaultTemplateForSig(sig)?.id;
        engine.commands.card.create({
          worldId,
          actor: observer,
          batchId: batchId!,
          mode: 'discovery',
          card: {
            nuid,
            title: cand.title,
            sig,
            type: sig,
            ...(tplId ? { templateId: tplId } : {}),
            tags: ['sleep-discovered', sig.toLowerCase()],
            content: cand.sourceDocs[0] ? `[${cand.sourceDocs[0]}] ${cand.evidence}` : cand.evidence,
            fields: {
              status: 'provisional',
              confidence_milli: '720',
              discovered_by: 'sleep_cycle',
              ...(cand.sourceDocs[0] ? { source_doc: cand.sourceDocs[0] } : {}),
              ...(cand.sourceDocs.length > 0 ? { source_docs: cand.sourceDocs.join(' | ') } : {}),
            },
          },
        });
        scopeNuidSet.add(nuid);
        stepDirtyNuids.add(nuid);
        summary.cardsDiscovered += 1;
        return true;
      },
    );
    if (!canApply) job2Staged += 1;
  }

  // ── Job 3: Merge Duplicates & Non-Destructive Cold Storage ────────────────
  const mergesBeforeJob3 = summary.duplicatesMerged;
  const mergeMaxStopRemaining = minLinkReserve;
  let job3Staged = 0;
  const buildCardByKeyIndex = (cards: readonly CoreCardRecord[]): Record<string, CoreCardRecord[]> => {
    const idx = Object.create(null) as Record<string, CoreCardRecord[]>;
    for (const c of cards) {
      const k = entityIdentityKey(c.title);
      if (k) addToNullBucket(idx, k, c);
    }
    return idx;
  };

  // 3A. Explicit merge_candidates resolution (enforce identity by context; separate conflicting ones)
  const activeBeforeMergeCand = listScopedWorkingCards();
  const hasExplicitMergeCands = activeBeforeMergeCand.some(
    (c) => splitPipeField(c.fields?.merge_candidates).length > 0,
  );
  const byKey3A = hasExplicitMergeCands
    ? buildCardByKeyIndex(dirtyInfo.fullScan ? activeBeforeMergeCand : listActiveWorkingCards())
    : (Object.create(null) as Record<string, CoreCardRecord[]>);
  for (const card of activeBeforeMergeCand) {
    if (canApply && remainingBudget <= mergeMaxStopRemaining) break;
    if (!canApply && job3Staged >= maxStagedPerStage) break;
    const freshCard = world.cards.get(card.nuid);
    if (!freshCard || freshCard.deleted || isColdStorageCard(freshCard)) continue;
    const rawCands = splitPipeField(freshCard.fields?.merge_candidates);
    if (rawCands.length === 0) continue;

    const keepCands: string[] = [];
    const rejectedCands = splitPipeField(freshCard.fields?.rejected_merge_candidates);
    let mergedThisCard = false;

    for (const rawCand of rawCands) {
      const paren = rawCand.indexOf('(');
      const candTitle = (paren >= 0 ? rawCand.slice(0, paren) : rawCand).trim();
      const candKey = entityIdentityKey(candTitle);
      const targets = candKey
        ? getNullBucket(byKey3A, candKey).filter((t) => t.nuid !== freshCard.nuid && !t.deleted && !isColdStorageCard(t))
        : [];
      if (targets.length !== 1) {
        keepCands.push(rawCand);
        continue;
      }
      const partner = targets[0];
      const srcIsFull = isFullPersonalName(freshCard.title);
      const tgtIsFull = isFullPersonalName(partner.title);
      const survivor =
        tgtIsFull && !srcIsFull
          ? partner
          : srcIsFull && !tgtIsFull
            ? freshCard
            : partner.title.length > freshCard.title.length
              ? partner
              : freshCard;
      const duplicate = survivor.nuid === freshCard.nuid ? partner : freshCard;

      const ok = tryApply(
        {
          id: `merge-cand:${duplicate.nuid}->${survivor.nuid}`,
          job: 'merge_duplicates',
          confidenceMilli: 890,
          summary: `Resolve merge candidate "${duplicate.title}" -> "${survivor.title}"`,
          targetNuid: survivor.nuid,
          secondaryNuid: duplicate.nuid,
          safeToAutoApply: true,
        },
        {
          action: 'merge_duplicate',
          sourceNuid: duplicate.nuid,
          targetNuid: survivor.nuid,
          sourceOrigin: 'rule',
        },
        () => {
          const merged = mergeCardIntoSurvivor(engine, {
            worldId,
            actor: observer,
            batchId: batchId!,
            duplicate,
            survivor,
            reason: `Verified merge_candidate matched "${survivor.title}"`,
          });
          if (merged) {
            summary.duplicatesMerged += 1;
            summary.coldStored += 1;
          }
          return merged;
        },
      );
      if (!canApply) job3Staged += 1;
      if (ok) {
        mergedThisCard = true;
        break;
      } else {
        const lastProp = proposals[proposals.length - 1];
        if (lastProp?.blockedByImmune) {
          rejectedCands.push(rawCand);
        } else {
          keepCands.push(rawCand);
        }
      }
    }

    if (canApply && !mergedThisCard && rejectedCands.length > 0 && remainingBudget > 0) {
      engine.commands.card.update({
        worldId,
        actor: observer,
        nuid: freshCard.nuid,
        batchId: batchId!,
        mode: 'discovery',
        patch: {
          fields: {
            merge_candidates: keepCands.join(' | '),
            rejected_merge_candidates: Array.from(new Set(rejectedCands)).join(' | '),
          },
        },
      });
    }
  }

  // 3B. Phrase cards naming an existing person (wrapper phrases -> merge; concept phrases -> stay separate)
  const activeForPhrase = listScopedWorkingCards();
  const personByWord = Object.create(null) as Record<string, CoreCardRecord[]>;
  for (const c of activeForPhrase) {
    if (!PERSON_SIG_SET.has(c.sig.toUpperCase())) continue;
    for (const tok of entityIdentityKey(c.title).split(' ')) {
      if (tok.length >= 3) addToNullBucket(personByWord, tok, c);
    }
  }
  for (const card of activeForPhrase) {
    if (canApply && remainingBudget <= mergeMaxStopRemaining) break;
    if (!canApply && job3Staged >= maxStagedPerStage) break;
    const freshCard = world.cards.get(card.nuid);
    if (!freshCard || freshCard.deleted || isColdStorageCard(freshCard)) continue;
    if (PERSON_SIG_SET.has(freshCard.sig.toUpperCase())) continue;
    const cardWords = tokenizeSurfaceWords(freshCard.title).map(stripPossessiveWord).filter(Boolean);
    if (cardWords.length < 2) continue;

    const checkedPersons = new Set<string>();
    let matchedPerson = false;
    for (const cw of cardWords) {
      const derivedStem = extractDerivedStem(cw);
      const candPersons = [
        ...(cw.length >= 3 ? getNullBucket(personByWord, cw) : []),
        ...(derivedStem && derivedStem.length >= 3 ? getNullBucket(personByWord, derivedStem) : []),
      ];
      for (const person of candPersons) {
        if (checkedPersons.has(person.nuid)) continue;
        checkedPersons.add(person.nuid);
        if (person.deleted || isColdStorageCard(person) || person.nuid === freshCard.nuid) continue;
        if (classifyPhraseCardRelationToPerson(freshCard.title, person) !== 'wrapper_duplicate') continue;
        tryApply(
          {
            id: `merge-phrase:${freshCard.nuid}->${person.nuid}`,
            job: 'merge_duplicates',
            confidenceMilli: 880,
            summary: `Merge attribution phrase card "${freshCard.title}" -> person "${person.title}"`,
            targetNuid: person.nuid,
            secondaryNuid: freshCard.nuid,
            safeToAutoApply: true,
          },
          {
            action: 'merge_duplicate',
            sourceNuid: freshCard.nuid,
            targetNuid: person.nuid,
            sourceOrigin: 'rule',
          },
          () => {
            const ok = mergeCardIntoSurvivor(engine, {
              worldId,
              actor: observer,
              batchId: batchId!,
              duplicate: freshCard,
              survivor: person,
              reason: `Attribution phrase naming "${person.title}"`,
            });
            if (ok) {
              summary.duplicatesMerged += 1;
              summary.coldStored += 1;
            }
            return ok;
          },
        );
        if (!canApply) job3Staged += 1;
        matchedPerson = true;
        break;
      }
      if (matchedPerson) break;
    }
  }

  // 3C. Split single-word fragments of an existing active multi-word concept card
  const activeAfterPhrase = listScopedWorkingCards();
  const multiByWord = Object.create(null) as Record<string, CoreCardRecord[]>;
  for (const c of activeAfterPhrase) {
    if (tokenizeSurfaceWords(c.title).length < 2 || PERSON_SIG_SET.has(c.sig.toUpperCase())) continue;
    for (const w of new Set(entityIdentityKey(c.title).split(' '))) {
      if (w) addToNullBucket(multiByWord, w, c);
    }
  }
  for (const frag of activeAfterPhrase) {
    if (canApply && remainingBudget <= mergeMaxStopRemaining) break;
    if (!canApply && job3Staged >= maxStagedPerStage) break;
    const freshFrag = world.cards.get(frag.nuid);
    if (!freshFrag || freshFrag.deleted || isColdStorageCard(freshFrag)) continue;
    const fragKey = entityIdentityKey(freshFrag.title);
    if (!fragKey || fragKey.includes(' ') || PERSON_SIG_SET.has(freshFrag.sig.toUpperCase())) continue;
    const candMultis = getNullBucket(multiByWord, fragKey);
    if (candMultis.length === 0) continue;

    const fragProse = foldEntityName(`${freshFrag.title} ${cardReadableProse(freshFrag)}`);
    const matchingMulti = candMultis.filter((mc) => {
      if (mc.nuid === freshFrag.nuid || mc.deleted || isColdStorageCard(mc)) return false;
      return fragProse.includes(entityIdentityKey(mc.title));
    });

    if (matchingMulti.length === 1) {
      const survivor = matchingMulti[0];
      tryApply(
        {
          id: `merge-fragment:${freshFrag.nuid}->${survivor.nuid}`,
          job: 'merge_duplicates',
          confidenceMilli: 870,
          summary: `Consolidate split fragment "${freshFrag.title}" into "${survivor.title}"`,
          targetNuid: survivor.nuid,
          secondaryNuid: freshFrag.nuid,
          safeToAutoApply: true,
        },
        {
          action: 'merge_duplicate',
          sourceNuid: freshFrag.nuid,
          targetNuid: survivor.nuid,
          sourceOrigin: 'rule',
        },
        () => {
          const ok = mergeCardIntoSurvivor(engine, {
            worldId,
            actor: observer,
            batchId: batchId!,
            duplicate: freshFrag,
            survivor,
            reason: `Fragment of unified concept "${survivor.title}"`,
          });
          if (ok) {
            summary.duplicatesMerged += 1;
            summary.coldStored += 1;
          }
          return ok;
        },
      );
      if (!canApply) job3Staged += 1;
    }
  }

  // 3D. Plurals & derived forms (plus explicit synonymous concepts like "Pavlovian conditioning" <-> "Classical Conditioning")
  const activeForPlural =
    (canApply && remainingBudget <= mergeMaxStopRemaining) || (!canApply && job3Staged >= maxStagedPerStage)
      ? []
      : listScopedWorkingCards();
  const activeKeyMap = buildCardByKeyIndex(activeForPlural);
  const uncertainPairs = uncertainSurfacePairs(activeForPlural.map((c) => c.title));

  for (const pair of uncertainPairs) {
    if (canApply && remainingBudget <= mergeMaxStopRemaining) break;
    if (!canApply && job3Staged >= maxStagedPerStage) break;
    const leftCands = getNullBucket(activeKeyMap, entityIdentityKey(pair.name)).filter(
      (c) => !c.deleted && !isColdStorageCard(c),
    );
    const rightCands = getNullBucket(activeKeyMap, entityIdentityKey(pair.other)).filter(
      (c) => !c.deleted && !isColdStorageCard(c),
    );
    if (leftCands.length !== 1 || rightCands.length !== 1) continue;
    const survivor = leftCands[0];
    const duplicate = rightCands[0];
    if (survivor.nuid === duplicate.nuid) continue;

    // Only auto-merge derived-name singletons (e.g., "Pavlovian" -> "Pavlov") if duplicate is thin or explicitly derived, or plural
    const isSafePlural = pair.reason === 'plural';
    const isDerived = pair.reason === 'derived-name';
    if (!isSafePlural && !isDerived) continue;

    tryApply(
      {
        id: `merge-${pair.reason}:${duplicate.nuid}->${survivor.nuid}`,
        job: 'merge_duplicates',
        confidenceMilli: isSafePlural ? 900 : 860,
        summary: `Merge ${pair.reason} card "${duplicate.title}" -> "${survivor.title}"`,
        targetNuid: survivor.nuid,
        secondaryNuid: duplicate.nuid,
        safeToAutoApply: true,
      },
      {
        action: 'merge_duplicate',
        sourceNuid: duplicate.nuid,
        targetNuid: survivor.nuid,
        sourceOrigin: 'rule',
      },
      () => {
        const ok = mergeCardIntoSurvivor(engine, {
          worldId,
          actor: observer,
          batchId: batchId!,
          duplicate,
          survivor,
          reason: `Merged ${pair.reason} variant into "${survivor.title}"`,
        });
        if (ok) {
          summary.duplicatesMerged += 1;
          summary.coldStored += 1;
        }
        return ok;
      },
    );
  }

  // Multi-word plural tail merge (e.g., "Conditioned Responses" -> "Conditioned Response") & derived adjective -> surname
  const activePostUncertain = listScopedWorkingCards();
  const postKeyMap = buildCardByKeyIndex(activePostUncertain);
  const surnameToPersons = Object.create(null) as Record<string, CoreCardRecord[]>;
  for (const c of activePostUncertain) {
    if (!PERSON_SIG_SET.has(c.sig.toUpperCase())) continue;
    const w = entityIdentityKey(c.title).split(' ').filter(Boolean);
    const surname = w[w.length - 1] ?? '';
    if (surname.length >= 3) addToNullBucket(surnameToPersons, surname, c);
  }

  for (const card of activePostUncertain) {
    if (canApply && remainingBudget <= mergeMaxStopRemaining) break;
    if (!canApply && job3Staged >= maxStagedPerStage) break;
    const freshCard = world.cards.get(card.nuid);
    if (!freshCard || freshCard.deleted || isColdStorageCard(freshCard)) continue;

    const singKey = pluralTailToSingular(freshCard.title);
    if (singKey && singKey !== entityIdentityKey(freshCard.title)) {
      const targets = getNullBucket(postKeyMap, singKey).filter(
        (t) => t.nuid !== freshCard.nuid && !t.deleted && !isColdStorageCard(t),
      );
      if (targets.length === 1) {
        const survivor = targets[0];
        const merged = tryApply(
          {
            id: `merge-plural-phrase:${freshCard.nuid}->${survivor.nuid}`,
            job: 'merge_duplicates',
            confidenceMilli: 890,
            summary: `Merge plural form "${freshCard.title}" -> "${survivor.title}"`,
            targetNuid: survivor.nuid,
            secondaryNuid: freshCard.nuid,
            safeToAutoApply: true,
          },
          {
            action: 'merge_duplicate',
            sourceNuid: freshCard.nuid,
            targetNuid: survivor.nuid,
            sourceOrigin: 'rule',
          },
          () => {
            const ok = mergeCardIntoSurvivor(engine, {
              worldId,
              actor: observer,
              batchId: batchId!,
              duplicate: freshCard,
              survivor,
              reason: `Plural variant of "${survivor.title}"`,
            });
            if (ok) {
              summary.duplicatesMerged += 1;
              summary.coldStored += 1;
            }
            return ok;
          },
        );
        if (merged) continue;
      }
    }

    // Derived single-word adjective referencing full personal name (e.g., "Pavlovian" -> "Ivan Pavlov")
    const derivedStem = !freshCard.title.includes(' ') ? extractDerivedStem(freshCard.title) : null;
    if (derivedStem) {
      const matchingPersons = getNullBucket(surnameToPersons, derivedStem).filter(
        (p) => p.nuid !== freshCard.nuid && !p.deleted && !isColdStorageCard(p),
      );
      if (matchingPersons.length === 1) {
        const survivor = matchingPersons[0];
        tryApply(
          {
            id: `merge-derived-person:${freshCard.nuid}->${survivor.nuid}`,
            job: 'merge_duplicates',
            confidenceMilli: 860,
            summary: `Fold derived adjectival card "${freshCard.title}" into "${survivor.title}"`,
            targetNuid: survivor.nuid,
            secondaryNuid: freshCard.nuid,
            safeToAutoApply: true,
          },
          {
            action: 'merge_duplicate',
            sourceNuid: freshCard.nuid,
            targetNuid: survivor.nuid,
            sourceOrigin: 'rule',
          },
          () => {
            const ok = mergeCardIntoSurvivor(engine, {
              worldId,
              actor: observer,
              batchId: batchId!,
              duplicate: freshCard,
              survivor,
              reason: `Derived adjective referencing "${survivor.title}"`,
            });
            if (ok) {
              summary.duplicatesMerged += 1;
              summary.coldStored += 1;
            }
            return ok;
          },
        );
      }
    }
  }
  if (summary.duplicatesMerged > mergesBeforeJob3) {
    rebuildStepLinkIndex();
  }

  // ── Job 4: Link Ideas & Canon Reconciliation ──────────────────────────────
  let job4Staged = 0;
  const activeForLinking = listScopedWorkingCards();
  let visibleCardsForReconcile: CoreCardRecord[];
  let linksForReconcile: readonly CoreLinkRecord[];
  if (dirtyInfo.fullScan && fullScanBatchCards && fullScanBatchNuidSet) {
    visibleCardsForReconcile = activeForLinking;
    const scopedLinksList: CoreLinkRecord[] = [];
    const seenScopedLinkIds = new Set<string>();
    for (const nuid of fullScanBatchNuidSet) {
      for (const lnk of incidentLinks.get(nuid) ?? []) {
        if (seenScopedLinkIds.has(lnk.id)) continue;
        seenScopedLinkIds.add(lnk.id);
        scopedLinksList.push(lnk);
      }
    }
    linksForReconcile = scopedLinksList;
  } else if (dirtyInfo.fullScan) {
    visibleCardsForReconcile = engine.queries.card
      .list({ worldId, observer, role })
      .filter((c) => !isColdStorageCard(c) && !isSystemProtectedCard(c));
    linksForReconcile = world.links;
  } else {
    if (role === 'creator') {
      visibleCardsForReconcile = activeForLinking;
    } else {
      visibleCardsForReconcile = [];
      for (const card of activeForLinking) {
        const visible = engine.queries.card.get({ worldId, nuid: card.nuid, observer, role });
        if (visible && !isColdStorageCard(visible) && !isSystemProtectedCard(visible)) {
          visibleCardsForReconcile.push(visible);
        }
      }
    }
    const scopedLinksList: CoreLinkRecord[] = [];
    const seenScopedLinkIds = new Set<string>();
    for (const nuid of scopeNuidSet) {
      for (const lnk of incidentLinks.get(nuid) ?? []) {
        if (seenScopedLinkIds.has(lnk.id)) continue;
        seenScopedLinkIds.add(lnk.id);
        if (scopeNuidSet.has(lnk.sourceNuid) && scopeNuidSet.has(lnk.targetNuid)) {
          scopedLinksList.push(lnk);
        }
      }
    }
    linksForReconcile = scopedLinksList;
  }
  const recon = reconcileCanon({
    cards: visibleCardsForReconcile,
    links: linksForReconcile,
    lexicon,
    ...(input.stagedWhispers && input.stagedWhispers.length > 0 ? { stagedWhispers: input.stagedWhispers } : {}),
    options: {
      highConfidenceThreshold: highThreshold,
      maxProposals: 80,
      maxLinksPerCard: 6,
    },
  });
  summary.contradictionsDetected = recon.summary.contradictions;

  const deferredReclassifyProposals: typeof recon.proposals = [];
  for (const rp of recon.proposals) {
    if (rp.kind === 'contradiction_flag') continue;
    if (rp.kind === 'auto_link' && rp.payload.link) {
      const lnk = rp.payload.link;
      tryApply(
        {
          id: `link:${rp.id}`,
          job: 'link_ideas',
          confidenceMilli: Math.round(rp.confidence * 1000),
          summary: rp.summary,
          targetNuid: lnk.sourceNuid,
          secondaryNuid: lnk.targetNuid,
          safeToAutoApply: rp.safeToAutoApply,
        },
        {
          action: 'link',
          sourceNuid: lnk.sourceNuid,
          targetLinkNuid: lnk.targetNuid,
          relationshipType: lnk.relationshipType,
          sourceOrigin: 'rule',
        },
        () => {
          if (world.links.length >= caps.maxTotalLinks) {
            hitGrowthCap = true;
            hitCapReason = `Links ${world.links.length} >= ${caps.maxTotalLinks} cap`;
            return false;
          }
          const createdLink: CoreLinkRecord = {
            id: allocStepLinkId('lnk-slp'),
            sourceNuid: lnk.sourceNuid,
            targetNuid: lnk.targetNuid,
            relationshipType: lnk.relationshipType,
            direction: lnk.direction,
            axis: lnk.axis,
            isBidirectional: lnk.direction === 'bidirectional',
          };
          engine.commands.link.create({
            worldId,
            actor: observer,
            batchId: batchId!,
            mode: 'discovery',
            link: createdLink,
          });
          addLinkToIndex(createdLink);
          stepChangedLinkIds.add(createdLink.id);
          stepDirtyNuids.add(createdLink.sourceNuid);
          stepDirtyNuids.add(createdLink.targetNuid);
          summary.linksAdded += 1;
          summary.reconcilerApplied += 1;
          return true;
        },
      );
    } else if (rp.kind === 'reclassify_sig' && rp.targetCardNuid && rp.payload.nextSig) {
      deferredReclassifyProposals.push(rp);
    }
  }

  // Richer deterministic links across surviving active cards
  const personLinkCards: CoreCardRecord[] = [];
  const personSurnameIndex = Object.create(null) as Record<string, CoreCardRecord[]>;
  const cardsByFirstWord = Object.create(null) as Record<string, Array<{ card: CoreCardRecord; key: string }>>;

  for (const c of activeForLinking) {
    const k = entityIdentityKey(c.title);
    if (k && k.length >= 4) {
      const firstWord = k.split(' ')[0];
      if (firstWord) addToNullBucket(cardsByFirstWord, firstWord, { card: c, key: k });
    }
    if (PERSON_SIG_SET.has(c.sig.toUpperCase())) {
      personLinkCards.push(c);
      const pWords = k.split(' ').filter(Boolean);
      const sur = pWords[pWords.length - 1] ?? '';
      if (sur.length >= 3) addToNullBucket(personSurnameIndex, sur, c);
    }
  }
  if (!dirtyInfo.fullScan && dirtyInfo.hasProseMutation) {
    const dirtyProseWordSet = new Set<string>();
    for (const nuid of stepDirtyNuids) {
      const dc = world.cards.get(nuid);
      if (!isSleepWorkingCard(dc)) continue;
      for (const w of scanLowerWords(cardReadableProse(dc))) {
        dirtyProseWordSet.add(w);
      }
    }
    if (dirtyProseWordSet.size > 0) {
      for (const c of world.cards.values()) {
        if (scopeNuidSet.has(c.nuid) || !isSleepWorkingCard(c)) continue;
        const k = entityIdentityKey(c.title);
        if (!k || k.length < 4) continue;
        const firstWord = k.split(' ')[0];
        if (firstWord && dirtyProseWordSet.has(firstWord)) {
          addToNullBucket(cardsByFirstWord, firstWord, { card: c, key: k });
        }
        if (PERSON_SIG_SET.has(c.sig.toUpperCase())) {
          const pWords = k.split(' ').filter(Boolean);
          const sur = pWords[pWords.length - 1] ?? '';
          if (sur.length >= 3 && dirtyProseWordSet.has(sur)) {
            addToNullBucket(personSurnameIndex, sur, c);
          }
        }
      }
    }
  }

  const aliasesByFirstWord = Object.create(null) as Record<
    string,
    Array<{ target: CoreCardRecord; surface: string; aliasKey: string }>
  >;
  for (const alias of world.nuidAliases.values()) {
    if (!alias.surface) continue;
    const target = world.cards.get(alias.targetNuid);
    if (!target || target.deleted || isColdStorageCard(target)) continue;
    const aliasKey = entityIdentityKey(alias.surface);
    if (aliasKey.length < 4 || SLEEP_STOPWORDS.has(aliasKey)) continue;
    const firstWord = aliasKey.split(' ')[0];
    if (firstWord) addToNullBucket(aliasesByFirstWord, firstWord, { target, surface: alias.surface, aliasKey });
  }

  const linkExistsBetween = (aNuid: string, bNuid: string): boolean =>
    linkPairSet.has(canonicalPairKey(aNuid, bNuid));

  const proposeLink = (
    id: string,
    src: CoreCardRecord,
    tgt: CoreCardRecord,
    rel: string,
    axis: ContainmentAxis,
    confMilli: number,
    desc: string,
  ): void => {
    if (src.nuid === tgt.nuid) return;
    if (linkExistsBetween(src.nuid, tgt.nuid)) return;
    if (!canApply && job4Staged >= maxStagedPerStage) return;
    if (world.links.length >= caps.maxTotalLinks) {
      hitGrowthCap = true;
      hitCapReason = `Links ${world.links.length} >= ${caps.maxTotalLinks} cap`;
      return;
    }
    tryApply(
      {
        id,
        job: 'link_ideas',
        confidenceMilli: confMilli,
        summary: desc,
        targetNuid: src.nuid,
        secondaryNuid: tgt.nuid,
        safeToAutoApply: confMilli >= Math.round(highThreshold * 1000),
      },
      {
        action: 'link',
        sourceNuid: src.nuid,
        targetLinkNuid: tgt.nuid,
        relationshipType: rel,
        sourceOrigin: 'rule',
      },
      () => {
        if (linkExistsBetween(src.nuid, tgt.nuid)) return false;
        if (world.links.length >= caps.maxTotalLinks) {
          hitGrowthCap = true;
          hitCapReason = `Links ${world.links.length} >= ${caps.maxTotalLinks} cap`;
          return false;
        }
        const createdLink: CoreLinkRecord = {
          id: allocStepLinkId('lnk-slp'),
          sourceNuid: src.nuid,
          targetNuid: tgt.nuid,
          relationshipType: rel,
          direction: 'forward',
          axis,
          isBidirectional: false,
        };
        engine.commands.link.create({
          worldId,
          actor: observer,
          batchId: batchId!,
          mode: 'discovery',
          link: createdLink,
        });
        addLinkToIndex(createdLink);
        stepChangedLinkIds.add(createdLink.id);
        stepDirtyNuids.add(createdLink.sourceNuid);
        stepDirtyNuids.add(createdLink.targetNuid);
        summary.linksAdded += 1;
        return true;
      },
    );
    if (!canApply) job4Staged += 1;
  };

  for (const srcCard of activeForLinking) {
    if (canApply && remainingBudget <= 0) break;
    if (!canApply && job4Staged >= maxStagedPerStage) break;
    const prose = cardReadableProse(srcCard);
    if (!prose) continue;
    const foldedProse = foldEntityName(prose);
    const paddedProse = ` ${foldedProse} `;
    const proseWords = scanLowerWords(prose);
    const uniqueProseWords = Array.from(new Set(proseWords));

    // 4A. Distinct person-anchored concept phrases ("Freud's psychoanalysis", "Pavlovian conditioning")
    if (!PERSON_SIG_SET.has(srcCard.sig.toUpperCase())) {
      const checkedPersonNuids = new Set<string>();
      for (const cw of tokenizeSurfaceWords(srcCard.title)) {
        const cleanWord = entityIdentityKey(cw);
        const derivedStem = extractDerivedStem(cleanWord);
        const candidates = [
          ...getNullBucket(personSurnameIndex, cleanWord),
          ...(derivedStem ? getNullBucket(personSurnameIndex, derivedStem) : []),
        ];
        for (const pCard of candidates) {
          if (checkedPersonNuids.has(pCard.nuid)) continue;
          checkedPersonNuids.add(pCard.nuid);
          if (classifyPhraseCardRelationToPerson(srcCard.title, pCard) === 'derived_concept') {
            const isAdj = derivedStem !== null;
            proposeLink(
              `link-person-concept:${srcCard.nuid}->${pCard.nuid}`,
              srcCard,
              pCard,
              isAdj ? 'derived_from' : 'developed_by',
              'associative',
              900,
              `Link concept "${srcCard.title}" >>${isAdj ? 'derived_from' : 'developed_by'}>> [[${pCard.title}]]`,
            );
          }
        }
      }
    }

    // 4B. Multi-word active card titles & directional relational verbs inside prose (first-word indexed)
    const testedOtherNuids = new Set<string>();
    for (const pw of uniqueProseWords) {
      if (canApply && remainingBudget <= 0) break;
      if (!canApply && job4Staged >= maxStagedPerStage) break;
      for (const entry of getNullBucket(cardsByFirstWord, pw)) {
        const other = entry.card;
        if (other.nuid === srcCard.nuid || testedOtherNuids.has(other.nuid)) continue;
        testedOtherNuids.add(other.nuid);
        if (linkExistsBetween(srcCard.nuid, other.nuid)) continue;
        const otherKey = entry.key;
        const hitIdx = paddedProse.indexOf(` ${otherKey} `);
        if (hitIdx === -1) continue;

        let chosenRel = inferSemanticRelationVerb(srcCard.sig, other.sig, prose);
        let chosenAxis: ContainmentAxis = 'associative';
        const winStart = Math.max(0, hitIdx - 48);
        const preWindow = paddedProse.slice(winStart, hitIdx);
        for (const spec of RELATION_VERBS) {
          if (preWindow.includes(` ${spec.phrase} `) || paddedProse.includes(` ${entityIdentityKey(srcCard.title)} ${spec.phrase} `)) {
            chosenRel = spec.rel;
            chosenAxis = spec.axis;
            break;
          }
        }
        proposeLink(
          `link-prose:${srcCard.nuid}->${other.nuid}:${chosenRel}`,
          srcCard,
          other,
          chosenRel,
          chosenAxis,
          otherKey.includes(' ') ? 910 : 880,
          `Link [[${srcCard.title}]] >>${chosenRel}>> [[${other.title}]] (grounded prose match)`,
        );
      }
    }

    // 4C. Derived adjectival tokens in prose referencing PERSON surnames ("Pavlovian" -> "Ivan Pavlov")
    for (const pw of proseWords) {
      if (canApply && remainingBudget <= 0) break;
      const stem = extractDerivedStem(pw);
      if (!stem) continue;
      const persons = getNullBucket(personSurnameIndex, stem);
      if (persons.length !== 1) continue;
      const pCard = persons[0];
      if (pCard.nuid === srcCard.nuid || linkExistsBetween(srcCard.nuid, pCard.nuid)) continue;
      proposeLink(
        `link-derived:${srcCard.nuid}->${pCard.nuid}`,
        srcCard,
        pCard,
        'derived_from',
        'associative',
        870,
        `Link "${srcCard.title}" >>derived_from>> [[${pCard.title}]] via "${pw}"`,
      );
    }

    // 4D. Alias mentions from world.nuidAliases appearing in prose (first-word indexed)
    const testedAliasTargets = new Set<string>();
    for (const pw of uniqueProseWords) {
      if (canApply && remainingBudget <= 0) break;
      for (const aEntry of getNullBucket(aliasesByFirstWord, pw)) {
        const target = aEntry.target;
        if (target.nuid === srcCard.nuid || testedAliasTargets.has(target.nuid)) continue;
        testedAliasTargets.add(target.nuid);
        if (!paddedProse.includes(` ${aEntry.aliasKey} `)) continue;
        if (linkExistsBetween(srcCard.nuid, target.nuid)) continue;
        const rel = inferSemanticRelationVerb(srcCard.sig, target.sig, prose);
        proposeLink(
          `link-alias:${srcCard.nuid}->${target.nuid}`,
          srcCard,
          target,
          rel,
          'associative',
          870,
          `Link [[${srcCard.title}]] >>${rel}>> [[${target.title}]] via alias "${aEntry.surface}"`,
        );
      }
    }
  }

  // 4E. Conservative shared-context cue linking via (doc, cue) inverted index (capped <= 2 per card)
  const docCuesByCard: string[][] = [];
  const cardsByDocCue = Object.create(null) as Record<string, number[]>;
  for (let i = 0; i < activeForLinking.length; i += 1) {
    const c = activeForLinking[i];
    const cues = extractContextCues(cardReadableProse(c), c.title, 8);
    const docs = listCardSourceDocs(c);
    const keys: string[] = [];
    if (cues.length >= 2 && docs.length > 0) {
      for (const doc of docs) {
        for (const cue of cues) {
          const dk = `${doc}\u0000${cue}`;
          keys.push(dk);
          addToNullBucket(cardsByDocCue, dk, i);
        }
      }
    }
    docCuesByCard.push(keys);
  }
  const sharedLinkAdds = new Map<string, number>();
  for (let i = 0; i < activeForLinking.length; i += 1) {
    if (canApply && remainingBudget <= 0) break;
    if (!canApply && job4Staged >= maxStagedPerStage) break;
    const a = activeForLinking[i];
    if ((sharedLinkAdds.get(a.nuid) ?? 0) >= 2) continue;
    const keys = docCuesByCard[i];
    if (keys.length < 2) continue;

    const partnerCounts = new Map<number, number>();
    for (const dk of keys) {
      const bucket = getNullBucket(cardsByDocCue, dk);
      if (bucket.length < 2 || bucket.length > 64) continue;
      for (const j of bucket) {
        if (j <= i) continue;
        partnerCounts.set(j, (partnerCounts.get(j) ?? 0) + 1);
      }
    }

    for (const [j, sharedCues] of partnerCounts.entries()) {
      if (sharedCues < 2) continue;
      const b = activeForLinking[j];
      if ((sharedLinkAdds.get(b.nuid) ?? 0) >= 2) continue;
      if (linkExistsBetween(a.nuid, b.nuid)) continue;
      const prevLinks = world.links.length;
      proposeLink(
        `link-shared-ctx:${a.nuid}<->${b.nuid}`,
        a,
        b,
        'associated_with',
        'associative',
        860,
        `Link [[${a.title}]] >>associated_with>> [[${b.title}]] (${sharedCues} shared domain cues)`,
      );
      if (world.links.length > prevLinks) {
        sharedLinkAdds.set(a.nuid, (sharedLinkAdds.get(a.nuid) ?? 0) + 1);
        sharedLinkAdds.set(b.nuid, (sharedLinkAdds.get(b.nuid) ?? 0) + 1);
        if ((sharedLinkAdds.get(a.nuid) ?? 0) >= 2) break;
      }
    }
  }

  // Apply deferred SIG reclassifications after link discovery, capped so re-SIGs never crowd out links.
  let reconResigCount = 0;
  const reconResigCap = Math.max(2, Math.floor(actionBudget / 3));
  for (const rp of input.learningFrozen ? [] : deferredReclassifyProposals) {
    if (canApply && (remainingBudget <= 0 || reconResigCount >= reconResigCap)) break;
    if (!canApply && job4Staged >= maxStagedPerStage) break;
    const targetCard = world.cards.get(rp.targetCardNuid!);
    if (
      targetCard?.fields?.odin_sig_locked === 'true' ||
      targetCard?.fields?.odin_sig_locked === true ||
      String(targetCard?.fields?.canon_sealed ?? '').trim().toLowerCase() === 'true'
    ) {
      continue;
    }
    const okResig = tryApply(
      {
        id: rp.id.startsWith('resig:') ? rp.id : `resig:${rp.id}`,
        job: 'discover_and_settle_tbd',
        confidenceMilli: Math.round(rp.confidence * 1000),
        summary: rp.summary,
        targetNuid: rp.targetCardNuid,
        safeToAutoApply: rp.safeToAutoApply,
      },
      {
        action: 'settle_tbd',
        targetNuid: rp.targetCardNuid,
        sourceOrigin: 'rule',
      },
      () => {
        const nextSig = resolveSigil(rp.payload.nextSig!);
        const prevSig = String(targetCard?.sig || targetCard?.type || 'CPT').trim().toUpperCase();
        const migrated = migrateCardFieldsForSig(
          targetCard?.fields,
          prevSig,
          nextSig,
          targetCard?.title ?? rp.targetTitle,
          targetCard?.content ?? '',
          world.tick,
        );
        engine.commands.card.update({
          worldId,
          actor: observer,
          nuid: rp.targetCardNuid!,
          batchId: batchId!,
          mode: 'discovery',
          replaceFields: true,
          patch: {
            sig: nextSig,
            type: nextSig,
            fields: migrated.fields,
            ...(rp.payload.nextTemplateId ? { templateId: rp.payload.nextTemplateId } : {}),
          },
        });
        summary.sigFlipLog.push({
          nuid: rp.targetCardNuid!,
          title: targetCard?.title ?? rp.targetTitle,
          prevSig,
          nextSig,
          reason: rp.summary,
          tick: world.tick,
          migratedFieldsCount: migrated.migratedCount,
        });
        summary.reconcilerApplied += 1;
        return true;
      },
    );
    if (okResig) reconResigCount += 1;
    if (!canApply) job4Staged += 1;
  }

  // ── Job 5: Revise Confidence Up and Down & Promote/Dispute Status ─────────
  const targetArena = input.arena ?? input.beliefLedger?.arena;
  const activeFinal = listScopedWorkingCards();
  const reconcileContraNuids = new Set(
    recon.proposals
      .filter((p) => p.kind === 'contradiction_flag' && p.targetCardNuid)
      .map((p) => p.targetCardNuid!),
  );
  const contradictionsByNuid = detectCardContradictions(world, activeFinal, reconcileContraNuids);

  let job5Staged = 0;
  for (const card of activeFinal) {
    if (canApply && remainingBudget <= 0) break;
    if (!canApply && job5Staged >= maxStagedPerStage) break;
    const freshCard = world.cards.get(card.nuid);
    if (!freshCard || freshCard.deleted || isColdStorageCard(freshCard)) continue;
    const currentConf = parseConfidenceMilli(freshCard);
    const currentStatus = String(freshCard.fields?.status ?? 'provisional').trim().toLowerCase();

    if (isProvisionalCoinedCard(freshCard)) {
      const provScore = Math.max(0, Math.trunc(Number(freshCard.fields?.provisional_score ?? 1)));
      const indSources = listIndependentSourcesForCard(freshCard);
      const isModelOrig =
        String(freshCard.fields?.source ?? '').trim().toLowerCase() === 'model' ||
        String(freshCard.fields?.source_tier ?? '').trim().toLowerCase() === 'model';
      if (
        !input.learningFrozen &&
        !isModelOrig &&
        provScore >= PROVISIONAL_PROMOTION_THRESHOLD &&
        indSources.length >= PROVISIONAL_MIN_SUPPORT_SOURCES
      ) {
        const promotedConf = Math.max(850, currentConf);
        tryApply(
          {
            id: `prov-promote:${freshCard.nuid}:c${cycleNumber}`,
            job: 'revise_confidence',
            confidenceMilli: promotedConf,
            summary: `Promote provisional coined word "${freshCard.title}" (${indSources.length} independent sources, score=${provScore})`,
            targetNuid: freshCard.nuid,
            safeToAutoApply: true,
          },
          {
            action: 'promote_asserted',
            targetNuid: freshCard.nuid,
            sourceOrigin: 'rule',
            nextStatus: 'asserted',
          },
          () => {
            engine.commands.card.update({
              worldId,
              actor: observer,
              nuid: freshCard.nuid,
              batchId: batchId!,
              mode: 'discovery',
              patch: {
                fields: {
                  status: 'asserted',
                  provisional_coined: 'false',
                  provisional_promoted: 'true',
                  confidence_milli: String(promotedConf),
                  ...buildIndependentSourceFields(freshCard, indSources.length, indSources),
                },
              },
            });
            summary.confidenceRevisedUp += 1;
            summary.promotedToAsserted += 1;
            stepDirtyNuids.add(freshCard.nuid);
            return true;
          },
        );
      } else if (!input.learningFrozen) {
        const nextScore = Math.max(0, provScore - PROVISIONAL_EMPTY_SLEEP_DECAY);
        const faded = nextScore <= 0;
        tryApply(
          {
            id: `prov-decay:${freshCard.nuid}:c${cycleNumber}`,
            job: 'revise_confidence',
            confidenceMilli: faded ? 120 : Math.max(150, currentConf - 100),
            summary: faded
              ? `Fade uncorroborated provisional card "${freshCard.title}" (empty sleep decay)`
              : `Decay provisional card "${freshCard.title}" score ${provScore} -> ${nextScore}`,
            targetNuid: freshCard.nuid,
            safeToAutoApply: true,
          },
          {
            action: 'revise_confidence',
            targetNuid: freshCard.nuid,
            sourceOrigin: 'rule',
            nextStatus: faded ? 'faded' : 'provisional',
          },
          () => {
            engine.commands.card.update({
              worldId,
              actor: observer,
              nuid: freshCard.nuid,
              batchId: batchId!,
              mode: 'discovery',
              patch: {
                fields: {
                  provisional_score: String(nextScore),
                  ...(faded
                    ? {
                        status: 'faded',
                        provisional_coined: 'false',
                        cold_storage: 'true',
                        cold_reason: 'provisional_faded_empty_sleep',
                        cold_retired_at_tick: String(world.tick),
                        confidence_milli: '120',
                      }
                    : {
                        confidence_milli: String(Math.max(150, currentConf - 100)),
                      }),
                },
              },
            });
            summary.confidenceRevisedDown += 1;
            if (faded) summary.coldStored += 1;
            stepDirtyNuids.add(freshCard.nuid);
            return true;
          },
        );
      }
      if (!canApply) job5Staged += 1;
      continue;
    }

    const docs = listCardSourceDocs(freshCard);
    const uniqueDocMap = new Map<string, string>();
    for (const d of docs) {
      const cid = canonicalIndependentSourceId(d);
      if (!uniqueDocMap.has(cid)) uniqueDocMap.set(cid, d);
    }
    const uniqueDocs = [...uniqueDocMap.values()];
    const ledgerBelief =
      input.beliefLedger?.getBelief(freshCard.title, 'identity') ??
      input.beliefLedger?.getBelief(freshCard.nuid, 'status') ??
      null;
    const explicitTier = normalizeSourceTrustTier(freshCard.fields?.source_tier);
    const isModelOrigin =
      String(freshCard.fields?.source ?? '').toLowerCase() === 'model' || explicitTier === 'model';
    const hasSpan =
      Number(freshCard.fields?.source_start ?? -1) >= 0 && Number(freshCard.fields?.source_end ?? -1) >= 0;
    const prose = cardReadableProse(freshCard);
    const activeLinks = (incidentLinks.get(freshCard.nuid) ?? []).length;
    const mentionCount = Math.max(1, Number(freshCard.fields?.mention_count ?? 1));
    const contraReasons = contradictionsByNuid.get(freshCard.nuid) ?? [];

    let nextConf = currentConf;
    let nextStatus = currentStatus;
    let nextTier: SourceTrustTier =
      ledgerBelief?.dominantTier ??
      explicitTier ??
      (isModelOrigin
        ? 'model'
        : inferSourceTrustTier(uniqueDocs[0] ?? '', {
          domainPack: String(freshCard.fields?.domain_pack ?? ''),
        }));
    // (f) Never let raw document/URL counts outvote deduplicated source families when ledger observations exist
    let independentCount =
      ledgerBelief && ledgerBelief.observations.length > 0
        ? ledgerBelief.independentSourceCount
        : uniqueDocs.length;
    let resolvedSourceIds: string[] =
      ledgerBelief && ledgerBelief.observations.length > 0
        ? [...ledgerBelief.supportingSources]
        : listIndependentSourcesForCard(freshCard);
    let direction: 'up' | 'down' | 'none' = 'none';
    let rationale = '';
    let corroboratedNonModel = false;

    if (contraReasons.length > 0 || ledgerBelief?.disputed) {
      const targetConf = ledgerBelief?.disputed
        ? Math.min(Math.max(100, Math.min(currentConf - 250, 420)), ledgerBelief.confidenceMilli)
        : Math.max(100, Math.min(currentConf - 250, 420));
      nextConf = targetConf;
      nextStatus = 'disputed';
      if (nextConf < currentConf || currentStatus !== 'disputed') {
        direction = 'down';
        rationale = contraReasons[0] ? `contradiction(${contraReasons[0]})` : 'ledger_disputed';
      }
    } else if (
      (uniqueDocs.length === 0 &&
        listIndependentSourcesForCard(freshCard).length === 0 &&
        !hasSpan &&
        !ledgerBelief?.hasNonModelSupport) ||
      (isModelOrigin && !ledgerBelief?.hasNonModelSupport)
    ) {
      // Ungrounded or raw model-only card never outranks rumor and loses inflated confidence
      const penaltyFloor =
        uniqueDocs.length === 0 && !hasSpan
          ? 320
          : SOURCE_TRUST_TIER_META.rumor.baseConfidenceMilli;
      const decreased = Math.max(150, Math.min(currentConf - 120, penaltyFloor));
      if (decreased < currentConf) {
        nextConf = decreased;
        direction = 'down';
        rationale = 'ungrounded_or_model_origin';
      } else if (currentStatus === 'provisional' && currentConf >= 850) {
        // Explicit attempt to promote an ungrounded card must pass through immune gate (and get blocked!)
        tryApply(
          {
            id: `conf-promote-check:${freshCard.nuid}`,
            job: 'revise_confidence',
            confidenceMilli: currentConf,
            summary: `Evaluate asserted promotion for "${freshCard.title}"`,
            targetNuid: freshCard.nuid,
            safeToAutoApply: true,
          },
          {
            action: 'promote_asserted',
            targetNuid: freshCard.nuid,
            sourceOrigin: String(freshCard.fields?.source ?? '').toLowerCase() === 'model' ? 'model' : 'canon',
            nextStatus: 'asserted',
          },
          () => false,
        );
      }
    } else {
      const observations: BeliefEvidenceObservation[] =
        ledgerBelief && ledgerBelief.observations.length > 0
          ? [...ledgerBelief.observations]
          : (uniqueDocs.length > 0 ? uniqueDocs : listIndependentSourcesForCard(freshCard)).map((doc) => ({
            sourceDoc: doc,
            independentSourceId: canonicalIndependentSourceId(doc),
            tier:
              uniqueDocs.length === 1 && explicitTier
                ? explicitTier
                : inferSourceTrustTier(doc, {
                  domainPack: String(freshCard.fields?.domain_pack ?? ''),
                }),
            value: freshCard.title,
            stance: 'support' as const,
          }));
      const combined = combineSourceEvidence(observations);
      nextTier = combined.dominantTier;
      independentCount = combined.independentSourceCount;
      resolvedSourceIds = [...combined.supportingSources];
      corroboratedNonModel = Boolean(
        combined.hasNonModelSupport &&
        nextTier !== 'rumor' &&
        nextTier !== 'model' &&
        independentCount >= 2,
      );
      const tierCeiling = !combined.hasNonModelSupport
        ? SOURCE_TRUST_TIER_META.rumor.baseConfidenceMilli
        : SOURCE_TRUST_TIER_META[combined.dominantTier].maxConfidenceMilli;
      const structuralBonus =
        combined.hasNonModelSupport && combined.dominantTier !== 'rumor'
          ? Math.min(40, (hasSpan ? 20 : 0) + Math.min(20, activeLinks * 10))
          : 0;
      const evidenceScore = Math.min(tierCeiling, combined.confidenceMilli + structuralBonus);

      if (evidenceScore > currentConf + 20) {
        nextConf = evidenceScore;
        direction = 'up';
        rationale = `corroborated(sources=${independentCount},tier=${nextTier},links=${activeLinks})`;
      } else if (
        (explicitTier === 'rumor' || explicitTier === 'model' || (ledgerBelief !== null && ledgerBelief.observations.length > 0)) &&
        currentConf > evidenceScore + 20
      ) {
        nextConf = evidenceScore;
        direction = 'down';
        rationale = `source_weight(sources=${independentCount},tier=${nextTier})`;
      }
      if (
        !input.learningFrozen &&
        nextConf >= 850 &&
        currentStatus === 'provisional' &&
        combined.hasNonModelSupport &&
        !combined.disputed
      ) {
        nextStatus = 'asserted';
        if (direction === 'none') {
          direction = 'up';
          rationale = `threshold_asserted(sources=${independentCount},tier=${nextTier})`;
        }
      }
    }

    // Build 5 (#7): Sleep evaluates corroborated higher-tier answer observations to supersede baseline answers
    let answerRevision: {
      value: string;
      tier: SourceTrustTier;
      confidenceMilli: number;
      independentSourceCount: number;
    } | null = null;
    const answerBelief =
      input.beliefLedger?.getBelief(freshCard.title, 'answer') ??
      input.beliefLedger?.getBelief(freshCard.nuid, 'answer') ??
      null;
    if (answerBelief && answerBelief.observations.length > 0 && freshCard.fields?.answer_value !== undefined) {
      const groupedByVal = new Map<string, BeliefEvidenceObservation[]>();
      for (const obs of answerBelief.observations) {
        if (!obs || obs.stance === 'contradict') continue;
        const valStr = String(obs.value ?? '').trim();
        if (!valStr || valStr === '[TBD]') continue;
        const arr = groupedByVal.get(valStr) ?? [];
        arr.push(obs);
        groupedByVal.set(valStr, arr);
      }
      const currentAnswer = String(freshCard.fields.answer_value ?? '').trim();
      const cardRank = SOURCE_TRUST_TIER_META[explicitTier ?? 'user-note'].rank;
      let bestRank = cardRank;
      let bestConf = -1;
      for (const [valStr, obsGroup] of groupedByVal.entries()) {
        if (valStr === currentAnswer) continue;
        const c = combineSourceEvidence(obsGroup);
        if (!c.hasNonModelSupport || c.disputed || c.independentSourceCount < 2 || c.confidenceMilli < 850) {
          continue;
        }
        const candRank = SOURCE_TRUST_TIER_META[c.dominantTier].rank;
        if (candRank > bestRank || (candRank === bestRank && candRank > cardRank && c.confidenceMilli > bestConf)) {
          bestRank = candRank;
          bestConf = c.confidenceMilli;
          answerRevision = {
            value: valStr,
            tier: c.dominantTier,
            confidenceMilli: c.confidenceMilli,
            independentSourceCount: c.independentSourceCount,
          };
        }
      }
      if (answerRevision) {
        nextConf = answerRevision.confidenceMilli;
        nextTier = answerRevision.tier;
        nextStatus = 'asserted';
        independentCount = answerRevision.independentSourceCount;
        corroboratedNonModel = true;
        direction = 'up';
        rationale = `sleep_higher_tier_revision(tier=${answerRevision.tier},sources=${answerRevision.independentSourceCount})`;
      }
    }

    if (direction === 'none') continue;

    // Bifröst Optics: integer Snell refraction & [BIAS/TIR] echo-chamber guard (preserves provenance)
    let opticsFlag: OpticsBiasFlag = 'none';
    let opticsDetail = '';
    if (organToggles.bifrostOptics && (direction === 'up' || nextStatus === 'asserted')) {
      bifrostOpticsEvaluated += 1;
      const cardIncident = incidentLinks.get(freshCard.nuid) ?? [];
      const hasSelfLoop = cardIncident.some((l) => l.sourceNuid === l.targetNuid);
      const rawObsIdx = Number(freshCard.fields?.stance_index_milli);
      const rawSrcIdx = Number(freshCard.fields?.source_index_milli);
      const isSingleSourceEcho = independentCount <= 1 && (mentionCount >= 2 || hasSelfLoop);
      const observerIndexMilli = Number.isFinite(rawObsIdx)
        ? Math.trunc(rawObsIdx)
        : isSingleSourceEcho
          ? 1650
          : Math.max(1000, 1000 + Math.min(400, currentConf - 500));
      const sourceIndexMilli = Number.isFinite(rawSrcIdx)
        ? Math.trunc(rawSrcIdx)
        : independentCount >= 2
          ? 1000
          : 900;
      const refraction = evaluateOpticalRefraction({
        observerIndexMilli,
        sourceIndexMilli,
        incidenceDeg: hasSelfLoop || isSingleSourceEcho ? 60 : 40,
        isClosedLoop: hasSelfLoop || (isSingleSourceEcho && mentionCount >= 2),
        observerLabel: freshCard.nuid,
        sourceLabel: uniqueDocs[0] ?? 'source',
      });
      opticsFlag = refraction.biasFlag;
      opticsDetail = refraction.detail;
      if (hasSelfLoop || (isSingleSourceEcho && independentCount <= 1 && nextStatus === 'asserted')) {
        const tirReport = detectEchoChamberTir([
          { id: freshCard.nuid, indexMilli: observerIndexMilli, incidenceDeg: 60 },
          { id: uniqueDocs[0] ?? 'echo_source', indexMilli: sourceIndexMilli, incidenceDeg: 60 },
        ]);
        if (tirReport.tirDetected) {
          opticsFlag = '[BIAS/TIR]';
          opticsDetail = tirReport.trappedTransitions[0]?.result.detail ?? opticsDetail;
        }
      }
      if (opticsFlag !== 'none') {
        bifrostOpticsFlagged += 1;
        rationale = rationale ? `${rationale} ${opticsFlag}` : opticsFlag;
        if (opticsFlag === '[BIAS/TIR]' && nextStatus === 'asserted') {
          nextStatus = currentStatus === 'asserted' ? 'asserted' : 'provisional';
          if (nextStatus === 'provisional' && nextConf >= 850) {
            nextConf = 800;
          }
        }
      }
    }

    const actionType =
      nextStatus === 'asserted' && currentStatus !== 'asserted'
        ? 'promote_asserted'
        : 'revise_confidence';
    const immuneOrigin: SleepImmuneCheckInput['sourceOrigin'] =
      String(freshCard.fields?.source ?? '').toLowerCase() === 'model' ? 'model' : 'rule';

    tryApply(
      {
        id: `conf-${direction}:${freshCard.nuid}:c${cycleNumber}`,
        job: 'revise_confidence',
        confidenceMilli: nextConf,
        summary: `Revise confidence for "${freshCard.title}": ${currentConf} -> ${nextConf} (${currentStatus} -> ${nextStatus}; ${rationale})`,
        targetNuid: freshCard.nuid,
        safeToAutoApply: opticsFlag !== '[BIAS/TIR]',
        detail: {
          prevConf: currentConf,
          nextConf,
          prevStatus: currentStatus,
          nextStatus,
          sourceTier: nextTier,
          independentSources: independentCount,
          rationale,
          ...(opticsFlag !== 'none' ? { opticsFlag, opticsDetail } : {}),
        },
      },
      {
        action: actionType,
        targetNuid: freshCard.nuid,
        sourceOrigin: immuneOrigin,
        nextStatus,
        ...(corroboratedNonModel ? { corroboratedNonModel: true } : {}),
      },
      () => {
        const prevLog = String(freshCard.fields?.sleep_confidence_log ?? '').trim();
        const entry = `c${cycleNumber}:${currentConf}->${nextConf}(${nextStatus})`;
        const nextLog = prevLog ? `${prevLog}; ${entry}`.slice(-280) : entry;
        engine.commands.card.update({
          worldId,
          actor: observer,
          nuid: freshCard.nuid,
          batchId: batchId!,
          mode: 'discovery',
          patch: {
            fields: {
              confidence_milli: String(nextConf),
              status: nextStatus,
              source_tier: nextTier,
              ...buildIndependentSourceFields(freshCard, independentCount, resolvedSourceIds),
              sleep_confidence_log: nextLog,
              ...(answerRevision ? { answer_value: answerRevision.value } : {}),
              ...(nextStatus === 'disputed' ? { contradiction_flag: 'true' } : {}),
              ...(opticsFlag !== 'none' ? { optics_flag: opticsFlag } : {}),
            },
          },
        });
        const stVal =
          nextStatus === 'disputed'
            ? FactStatus.DISPUTED
            : nextStatus === 'asserted'
              ? FactStatus.ASSERTED
              : isTbdCardRecord(freshCard)
                ? FactStatus.TBD
                : FactStatus.PROVISIONAL;
        const primarySpanStart = Number(freshCard.fields?.source_start ?? -1);
        const primarySpanEnd = Number(freshCard.fields?.source_end ?? -1);
        if (targetArena) {
          const eid = targetArena.symbols.internEntity(freshCard.nuid);
          const kid = targetArena.symbols.internKey('status');
          targetArena.setSymbol(eid, kid, nextStatus, {
            confidenceMilli: nextConf,
            status: stVal,
            sourceDoc: uniqueDocs[0] ?? '',
            spanStart: primarySpanStart,
            spanEnd: primarySpanEnd,
          });
          const entId = targetArena.symbols.getEntityId(freshCard.title);
          const identKeyId = targetArena.symbols.getKeyId('identity');
          if (entId >= 0 && identKeyId >= 0 && targetArena.getFact(entId, identKeyId).kind !== FactKind.UNSET) {
            targetArena.setSymbol(entId, identKeyId, freshCard.title, {
              confidenceMilli: nextConf,
              status: stVal,
              sourceDoc: uniqueDocs[0] ?? '',
              spanStart: primarySpanStart,
              spanEnd: primarySpanEnd,
            });
          }
        }
        if (input.beliefLedger) {
          input.beliefLedger.syncRevisionFromSleep({
            entity: freshCard.nuid,
            key: 'status',
            value: nextStatus,
            confidenceMilli: nextConf,
            status: stVal,
            sourceDoc: uniqueDocs[0] ?? '',
            sourceTier: nextTier,
            spanStart: primarySpanStart,
            spanEnd: primarySpanEnd,
          });
          if (freshCard.title && input.beliefLedger.getBelief(freshCard.title, 'identity')) {
            input.beliefLedger.syncRevisionFromSleep({
              entity: freshCard.title,
              key: 'identity',
              value: freshCard.title,
              confidenceMilli: nextConf,
              status: stVal,
              sourceDoc: uniqueDocs[0] ?? '',
              sourceTier: nextTier,
              spanStart: primarySpanStart,
              spanEnd: primarySpanEnd,
            });
          }
        }
        if (direction === 'up') summary.confidenceRevisedUp += 1;
        else summary.confidenceRevisedDown += 1;
        if (nextStatus === 'asserted' && currentStatus !== 'asserted') summary.promotedToAsserted += 1;
        if (nextStatus === 'disputed' && currentStatus !== 'disputed') summary.markedDisputed += 1;
        stepDirtyNuids.add(freshCard.nuid);
        return true;
      },
    );
    if (!canApply) job5Staged += 1;
  }

  // ── Job 1 (Deferred): Build Context Metadata Indexing on Remaining Budget ─
  let contextBudget = canApply
    ? Math.min(remainingBudget, Math.max(1, Math.ceil(actionBudget / 4)))
    : maxStagedPerStage;
  let job1Staged = 0;
  for (const card of listScopedWorkingCards()) {
    if (canApply && (remainingBudget <= 0 || contextBudget <= 0)) break;
    if (!canApply && job1Staged >= maxStagedPerStage) break;
    const neighborLabels: string[] = [];
    for (const link of incidentLinks.get(card.nuid) ?? []) {
      if (link.sourceNuid === card.nuid) {
        const tgt = world.cards.get(link.targetNuid);
        if (tgt && !tgt.deleted && !isColdStorageCard(tgt)) {
          neighborLabels.push(`${link.relationshipType}:${tgt.title}`);
        }
      } else if (link.targetNuid === card.nuid) {
        const src = world.cards.get(link.sourceNuid);
        if (src && !src.deleted && !isColdStorageCard(src)) {
          neighborLabels.push(`${src.title}:${link.relationshipType}`);
        }
      }
      if (neighborLabels.length >= 6) break;
    }
    const cues = extractContextCues(cardReadableProse(card), card.title, 8);
    const cuesStr = cues.join(', ');
    const summaryStr = `${card.title} (${card.sig})${cuesStr ? ` | cues: ${cuesStr}` : ''}${neighborLabels.length ? ` | links: ${neighborLabels.join(', ')}` : ''}`;
    const prevCues = String(card.fields?.sleep_context_cues ?? '');
    const prevSummary = String(card.fields?.sleep_context_summary ?? '');
    if ((cuesStr || neighborLabels.length > 0) && (prevCues !== cuesStr || prevSummary !== summaryStr)) {
      const ok = tryApply(
        {
          id: `ctx:${card.nuid}`,
          job: 'build_context',
          confidenceMilli: 920,
          summary: `Build context index for "${card.title}"`,
          targetNuid: card.nuid,
          safeToAutoApply: true,
          detail: { cues: cuesStr, links: neighborLabels.length },
        },
        { action: 'context', targetNuid: card.nuid, sourceOrigin: 'rule' },
        () => {
          engine.commands.card.update({
            worldId,
            actor: observer,
            nuid: card.nuid,
            batchId: batchId!,
            mode: 'discovery',
            patch: {
              fields: {
                sleep_context_cues: cuesStr,
                sleep_context_summary: summaryStr,
              },
            },
          });
          summary.contextBuilt += 1;
          contextBudget -= 1;
          return true;
        },
      );
      if (!canApply) job1Staged += 1;
      if (canApply && !ok && remainingBudget <= 0) break;
    }
  }

  // ── Post-Job 5: Bidirectional Template Mining + Slime-Mold Selection ──────
  let templateMiningResult:
    | { minedRules: BidirectionalTemplateRule[]; selectionReport: SlimeMoldSelectionReport }
    | undefined;
  const shouldMineTemplates = Boolean(
    input.enableTemplateMining ||
    (input.templateRules && input.templateRules.length > 0) ||
    (input.codeSnippets && input.codeSnippets.length > 0) ||
    (input.templateOutcomes && input.templateOutcomes.length > 0),
  );
  if (shouldMineTemplates && !input.learningFrozen) {
    const proseRules = mineProseTemplates(listScopedWorkingCards(), world.links, { minSupport: 1 });
    const codeRules = input.codeSnippets ? mineCodeTemplates(input.codeSnippets) : [];
    const mergedById = new Map<string, BidirectionalTemplateRule>();
    for (const r of [...(input.templateRules ?? []), ...proseRules, ...codeRules]) {
      mergedById.set(r.id, r);
    }
    const minedRules = Array.from(mergedById.values());
    const selectionReport = runSlimeMoldTemplateSelection(
      minedRules,
      input.templateOutcomes ?? [],
      {
        situationalCortex: input.situationalCortex,
        habitOverlay: input.habitOverlay,
        calibrationTally: input.calibrationTally,
        sleepStep: cycleNumber,
      },
    );
    summary.templatesMined = minedRules.length;
    summary.templatesPruned = selectionReport.prunedRuleIds.length;
    templateMiningResult = { minedRules, selectionReport };
  }

  // ── Job 6: Compact & Seal Settled Canon ───────────────────────────────────
  const minSourcesForSeal = input.enableCompactAndSeal === true ? 1 : 2;
  if (input.enableCompactAndSeal !== false && !input.learningFrozen) {
    const computeSealDigest = (raw: string): string => {
      let h = 2166136261;
      for (let i = 0; i < raw.length; i += 1) {
        h ^= raw.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16).padStart(8, '0');
    };
    const job6StagedCap = maxStagedPerStage;
    let job6Staged = 0;
    for (const card of listScopedWorkingCards()) {
      if (canApply && remainingBudget <= 0) break;
      if (!canApply && job6Staged >= job6StagedCap) break;
      if (String(card.fields?.canon_sealed ?? '').trim().toLowerCase() === 'true') continue;
      const st = String(card.fields?.status ?? '').trim().toLowerCase();
      if (st !== 'asserted') continue;
      if (parseConfidenceMilli(card) < 850) continue;
      if (listIndependentSourcesForCard(card).length < minSourcesForSeal) continue;
      const resolvedBody = readContentForSleep(card);
      const hasTbd =
        resolvedBody.includes('[TBD') ||
        Object.values(card.fields ?? {}).some((v) => typeof v === 'string' && v.includes('[TBD'));
      const compactedTags = Array.from(
        new Set((card.tags ?? []).map((t) => String(t).trim()).filter(Boolean)),
      ).sort(compareCodeUnit);
      const trimmedContent = resolvedBody.trimEnd();
      const digest = computeSealDigest(`${card.nuid}|${card.title}|${card.sig}|${trimmedContent}|${compactedTags.join(',')}`);

      const ok = tryApply(
        {
          id: `seal:${card.nuid}`,
          job: 'compact_and_seal',
          confidenceMilli: parseConfidenceMilli(card),
          summary: `Compact & seal settled canon card "${card.title}" (digest=${digest})`,
          targetNuid: card.nuid,
          safeToAutoApply: !hasTbd,
          detail: { digest, cycle: cycleNumber },
        },
        { action: 'compact_and_seal', targetNuid: card.nuid, sourceOrigin: 'canon' },
        () => {
          engine.commands.card.update({
            worldId,
            actor: observer,
            nuid: card.nuid,
            batchId: batchId!,
            mode: 'discovery',
            patch: {
              content: trimmedContent,
              tags: compactedTags,
              fields: {
                canon_sealed: 'true',
                canon_sealed_cycle: String(cycleNumber),
                canon_seal_digest: digest,
              },
            },
          });
          summary.compactedAndSealed += 1;
          stepDirtyNuids.add(card.nuid);
          return true;
        },
      );
      if (!canApply) job6Staged += 1;
      if (canApply && !ok && remainingBudget <= 0) break;
    }
  }

  // ── Post-Job 6: Auto-Tag Refresh & Decay (never starves Job 6 or mutates card.tags canon) ─
  if (input.enableAutoTagRefresh !== false && !input.learningFrozen) {
    for (const card of listScopedWorkingCards()) {
      if (canApply && remainingBudget <= 0) break;
      if (String(card.fields?.canon_sealed ?? '').trim().toLowerCase() === 'true') continue;
      const bState = card.boundary?.state ?? 'open';
      const clearance = card.boundary?.clearance ?? 'public';
      if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') continue;
      const autoRes = evaluateAutoTagsForCard({
        card,
        links: incidentLinks.get(card.nuid) ?? [],
        world,
        currentTick: world.tick,
        enabledPacks: input.enabledTagPacks,
      });
      if (!autoRes.changed) continue;
      tryApply(
        {
          id: `autotag:${card.nuid}:${autoRes.activePackDigest}`,
          job: 'build_context',
          confidenceMilli: 900,
          summary: `Refresh inferred tags on "${card.title}" (+${autoRes.added.length}/-${autoRes.removed.length})`,
          targetNuid: card.nuid,
          safeToAutoApply: true,
          detail: {
            added: autoRes.added.map((t) => t.tag),
            removed: autoRes.removed,
            nextInferredTags: autoRes.nextInferredTags,
            activePackDigest: autoRes.activePackDigest,
          },
        },
        { action: 'context', targetNuid: card.nuid, sourceOrigin: 'rule' },
        () => {
          engine.commands.card.update({
            worldId,
            actor: observer,
            nuid: card.nuid,
            batchId: batchId!,
            mode: 'discovery',
            patch: {
              fields: {
                inferred_tags: autoRes.nextInferredTags,
              },
            },
          });
          summary.inferredTagsAdded += autoRes.added.length;
          summary.inferredTagsRemoved += autoRes.removed.length;
          return true;
        },
      );
      // Under default stage-review, record staged refresh/decay counts without mutating
      // world.cards or canonicalHash; callers promote via apply-approved or auto-high-confidence.
      if (commitPolicy === 'stage-review') {
        const lastProposal = proposals[proposals.length - 1];
        if (lastProposal && !lastProposal.blockedByImmune && !lastProposal.applied) {
          summary.inferredTagsAdded += autoRes.added.length;
          summary.inferredTagsRemoved += autoRes.removed.length;
        }
      }
    }
  }

  let dstarOrigins = Array.from(stepDirtyNuids);
  if (dstarOrigins.length === 0 && dirtyInfo.fullScan && input.dstarCache && world.links.length > 0) {
    for (const c of listScopedWorkingCards()) {
      if ((incidentLinks.get(c.nuid)?.length ?? 0) === 0) continue;
      dstarOrigins.push(c.nuid);
      if (dstarOrigins.length >= 4) break;
    }
  }
  const dstarReport =
    dstarOrigins.length > 0 || stepChangedLinkIds.size > 0
      ? repairHubRoutesWithDStarLite({
        cards: world.cards,
        links: world.links,
        dirtyNuids: dstarOrigins,
        changedLinkIds: Array.from(stepChangedLinkIds),
        incidentLinks,
        cache: input.dstarCache,
        maxRoutes: 4,
        maxSubgraphNodes: 160,
      })
      : null;

  const postSchedule = computeAdaptiveSleepSchedule({
    world,
    usage: input.usage,
    idleCycles: appliedCount === 0 ? 1 : 0,
    config: {
      caps,
      maxActionsPerCycle: actionBudget,
      highConfidenceThreshold: highThreshold,
    },
  });
  const stagedCount = proposals.filter((p) => !p.applied && !p.blockedByImmune).length;
  const blockedCount = proposals.filter((p) => p.blockedByImmune).length;
  if (input.actionRegistry && canApply) {
    recordSleepGoapOutcomes({
      registry: input.actionRegistry,
      plan: goapPlan,
      byJob: summary.byJob,
      blockedCount,
      blockedByJob,
      tick: world.tick,
    });
  }
  const cardsScanned = dirtyInfo.fullScan
    ? (fullScanBatchCards ? fullScanBatchCards.length : totalActiveCards)
    : Math.min(totalActiveCards, scopeNuidSet.size);

  const passEchoCoolingToCortex = Boolean(organToggles.niflheim && input.echoCooling);
  const cortexSummary = input.situationalCortex
    ? input.situationalCortex.consolidateSleep(input.cortexVerifierReveals ?? [], {
        dryRun: Boolean(input.cortexDryRun || input.learningFrozen),
        day: world.tick,
        lexicon,
        ...(passEchoCoolingToCortex ? { echoCooling: input.echoCooling } : {}),
        ...(input.habitOverlay ? { habitOverlay: input.habitOverlay } : {}),
      })
    : undefined;

  // Niflheim single-pass guarantee: step directly ONLY when situationalCortex did not already cool it
  let niflheimStepped = false;
  let niflheimMeanHeatMilli: number | null = null;
  if (passEchoCoolingToCortex && input.echoCooling) {
    if (cortexSummary && cortexSummary.echoCoolingHeatMilli !== undefined) {
      niflheimStepped = true;
      niflheimMeanHeatMilli = cortexSummary.echoCoolingHeatMilli;
    } else if (!input.situationalCortex) {
      niflheimMeanHeatMilli = input.echoCooling.coolSteps(1);
      niflheimStepped = true;
    }
  }

  // ── Wave W2 Ring 1: Stage-Only Lexicon Sharpening (cap 256) ──────────────
  let lexiconConsolidation: SleepLexiconConsolidationReport | undefined;
  const lexiconConsolidationEnabled = input.enableLexiconConsolidation !== false;
  if (lexiconConsolidationEnabled && hasLexiconConsolidationWork) {
    const incomingReceiptNodeIds = new Set<string>();
    const acceptedOriginsByNode = new Map<string, { origins: Set<string>; hasNonSlm: boolean; humanApproved: boolean }>();
    let receiptsReplayed = 0;
    let collocationsBoosted = 0;
    let scarsRecorded = 0;
    const digestParts: string[] = [];

    const ringEntries = input.lexicalReceiptRing
      ? input.lexicalReceiptRing.getAllReceipts().slice(-DEFAULT_RECEIPT_RING_CAP)
      : [];
    ringEntries.sort(
      (a, b) =>
        compareCodeUnit(a.nodeId, b.nodeId) ||
        compareCodeUnit(a.containerId, b.containerId) ||
        a.receiptId - b.receiptId,
    );

    const isLoopbackFamily = (sf: string): boolean => sf.startsWith('sf:loopback-slm:');
    const ensureOriginBucket = (nodeId: string) => {
      let bucket = acceptedOriginsByNode.get(nodeId);
      if (!bucket) {
        bucket = { origins: new Set<string>(), hasNonSlm: false, humanApproved: false };
        acceptedOriginsByNode.set(nodeId, bucket);
      }
      return bucket;
    };

    for (let i = 0; i < ringEntries.length && receiptsReplayed < DEFAULT_RECEIPT_RING_CAP; i += 1) {
      const r = ringEntries[i];
      if (!r || r.rolledBack) continue;
      receiptsReplayed += 1;
      incomingReceiptNodeIds.add(r.nodeId);
      digestParts.push(`r:${r.receiptId}:${r.nodeId}:${r.sourceFamilyId}:${r.deltaMilli}:${r.kind}`);
      if (r.kind === 'reward' || (r.kind === 'weight' && r.deltaMilli > 0)) {
        const b = ensureOriginBucket(r.nodeId);
        b.origins.add(r.sourceFamilyId);
        if (!isLoopbackFamily(r.sourceFamilyId)) b.hasNonSlm = true;
      }
    }

    const outcomes = Array.isArray(input.lexicalReceiptOutcomes)
      ? input.lexicalReceiptOutcomes.slice(0, DEFAULT_RECEIPT_RING_CAP).slice()
      : [];
    outcomes.sort(
      (a, b) =>
        compareCodeUnit(String(a.nodeId), String(b.nodeId)) ||
        compareCodeUnit(String(a.containerId ?? ''), String(b.containerId ?? '')) ||
        compareCodeUnit(String(a.outcome), String(b.outcome)) ||
        (a.receiptId ?? 0) - (b.receiptId ?? 0),
    );

    for (let i = 0; i < outcomes.length && receiptsReplayed < DEFAULT_RECEIPT_RING_CAP; i += 1) {
      const o = outcomes[i];
      if (!o || !o.nodeId) continue;
      const nodeId = sanitizeCreditKey(o.nodeId);
      const containerId = sanitizeCreditKey(o.containerId ?? 'lexicon:default') || 'lexicon:default';
      const actorKind: CreditActorKind = o.actorKind ?? 'user';
      const modelTag = sanitizeCreditKey(o.modelOrAuthorTag ?? actorKind) || actorKind;
      const sf = deriveWriteBoundarySourceFamilyId({ actorKind, containerId, modelOrAuthorTag: modelTag });
      incomingReceiptNodeIds.add(nodeId);
      receiptsReplayed += 1;
      digestParts.push(`o:${o.outcome}:${nodeId}:${containerId}:${sf}:${o.humanApproved ? 1 : 0}`);

      if (o.outcome === 'accepted') {
        const node = lexicon.peekSynset(nodeId);
        const lemma = node ? node.lemma : nodeId;
        const focus = o.focusTerm ? sanitizeCreditKey(o.focusTerm) : lemma;
        if (input.collocationRing) {
          input.collocationRing.record(containerId, focus, lemma, 100);
          collocationsBoosted += 1;
        }
        const b = ensureOriginBucket(nodeId);
        b.origins.add(sf);
        if (!isLoopbackFamily(sf)) b.hasNonSlm = true;
        if (o.humanApproved === true) b.humanApproved = true;
      } else {
        if (input.lexicalReceiptRing) {
          input.lexicalReceiptRing.append({
            nodeId,
            containerId,
            actorKind,
            modelOrAuthorTag: modelTag,
            deltaMilli: -50,
            kind: 'scar',
          });
        }
        if (input.quarantineTracker) {
          input.quarantineTracker.recordFailure({
            nodeId,
            actorKind,
            containerId,
            modelOrAuthorTag: modelTag,
            tier: 'shared-provisional',
          });
        }
        scarsRecorded += 1;
      }
    }

    // Group synsets by (ascii-lower lemma, pos) to detect conflicting duplicate senses
    const allSynsets = lexicon.listSynsets().sort((a, b) => compareCodeUnit(a.id, b.id));
    const groups = new Map<string, typeof allSynsets>();
    for (let i = 0; i < allSynsets.length; i += 1) {
      const s = allSynsets[i];
      if (s.status === 'tbd' || s.id.endsWith('.part')) continue;
      const gKey = `${toAsciiLower(s.lemma)}::${s.pos}`;
      let list = groups.get(gKey);
      if (!list) {
        list = [];
        groups.set(gKey, list);
      }
      list.push(s);
    }

    const resolveEffectiveSigAndAncestors = (syn: typeof allSynsets[number]): { sig: string; ancestors: Set<string> } => {
      const ancestors = new Set<string>();
      let sig = syn.sig || 'CPT';
      let curId = syn.hypernymId;
      const seen = new Set<string>([syn.id]);
      let guard = 0;
      while (curId && guard < 12 && !seen.has(curId)) {
        seen.add(curId);
        const anc = lexicon.peekSynset(curId);
        if (!anc) break;
        const ancLemma = toAsciiLower(anc.lemma);
        if (anc.hypernymId !== null && ancLemma !== 'entity' && ancLemma !== 'act' && ancLemma !== 'state_property') {
          ancestors.add(anc.id);
        }
        if (sig === 'CPT' && anc.sig && anc.sig !== 'CPT') {
          sig = anc.sig;
        }
        curId = anc.hypernymId;
        guard += 1;
      }
      return { sig, ancestors };
    };

    const hasSenseConflict = (a: typeof allSynsets[number], b: typeof allSynsets[number]): boolean => {
      const aAnt = new Set(a.antonyms.map((x) => toAsciiLower(x)));
      const bAnt = new Set(b.antonyms.map((x) => toAsciiLower(x)));
      const aMeta = resolveEffectiveSigAndAncestors(a);
      const bMeta = resolveEffectiveSigAndAncestors(b);
      for (const x of [a.lemma, ...a.synonyms]) {
        if (bAnt.has(toAsciiLower(x))) return true;
      }
      for (const x of [b.lemma, ...b.synonyms]) {
        if (aAnt.has(toAsciiLower(x))) return true;
      }
      if (a.hypernymId && bAnt.has(toAsciiLower(a.hypernymId))) return true;
      if (b.hypernymId && aAnt.has(toAsciiLower(b.hypernymId))) return true;
      if (aMeta.sig !== 'CPT' && bMeta.sig !== 'CPT' && aMeta.sig !== bMeta.sig) {
        let sharesAncestor = false;
        for (const ancId of aMeta.ancestors) {
          if (bMeta.ancestors.has(ancId)) {
            sharesAncestor = true;
            break;
          }
        }
        if (!sharesAncestor) return true;
      }
      return false;
    };

    const contestedSet = new Set<string>();
    const contestedUpdates: typeof allSynsets = [];
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length; j += 1) {
          const a = group[i];
          const b = group[j];
          if (!hasSenseConflict(a, b)) continue;
          if (a.status !== 'seed' && a.status !== 'contested') {
            contestedSet.add(a.id);
            contestedUpdates.push({ ...a, status: 'contested' });
          } else if (a.status === 'contested') {
            contestedSet.add(a.id);
          }
          if (b.status !== 'seed' && b.status !== 'contested') {
            contestedSet.add(b.id);
            contestedUpdates.push({ ...b, status: 'contested' });
          } else if (b.status === 'contested') {
            contestedSet.add(b.id);
          }
        }
      }
    }
    if (contestedUpdates.length > 0 && !input.learningFrozen) {
      lexicon.registerSynsetOverlay(contestedUpdates, { overwriteExisting: true });
    }
    const contestedIds = Array.from(contestedSet).sort(compareCodeUnit);
    for (let i = 0; i < contestedIds.length; i += 1) {
      const cid = contestedIds[i];
      proposals.push({
        id: `lex-contested:${cid}`,
        job: 'consolidate_lexicon',
        confidenceMilli: 500,
        summary: `Quarantine conflicting duplicate sense "${cid}" as contested (both candidates preserved)`,
        safeToAutoApply: false,
        applied: false,
        blockedByImmune: false,
        immuneVerdict: { allowed: true, severity: 'warn', reasons: ['Conflicting duplicate sense'] },
        detail: { shadowBlock: true, synsetId: cid, nextStatus: 'contested' },
      });
    }

    // Stage provisional -> verified promotions strictly behind shadowBlock: true (never auto-mutate to verified)
    const stagedPromotionIds: string[] = [];
    const sortedProvisional = allSynsets
      .filter((s) => s.status === 'provisional' && !contestedSet.has(s.id))
      .sort((a, b) => compareCodeUnit(a.id, b.id));
    for (let i = 0; i < sortedProvisional.length; i += 1) {
      const s = sortedProvisional[i];
      const bucket = acceptedOriginsByNode.get(s.id);
      if (!bucket) continue;
      // Also credit non-SLM write-boundary origin embedded in tags if present
      const qStatus = input.quarantineTracker?.getStatus(s.id);
      if (qStatus?.quarantined) continue;
      const distinctOriginCount = bucket.origins.size;
      const eligible =
        bucket.humanApproved ||
        (distinctOriginCount >= 2 && bucket.hasNonSlm);
      if (!eligible) continue;
      stagedPromotionIds.push(s.id);
      proposals.push({
        id: `lex-promote:${s.id}`,
        job: 'consolidate_lexicon',
        confidenceMilli: Math.min(950, 700 + distinctOriginCount * 75),
        summary: `Stage provisional -> verified promotion for "${s.id}" (origins=${distinctOriginCount}, humanApproved=${bucket.humanApproved})`,
        safeToAutoApply: false,
        applied: false,
        blockedByImmune: false,
        immuneVerdict: { allowed: true, severity: 'ok', reasons: [] },
        detail: {
          shadowBlock: true,
          synsetId: s.id,
          fromStatus: 'provisional',
          toStatus: 'verified',
          distinctOriginCount,
          hasNonSlmOrigin: bucket.hasNonSlm,
          humanApproved: bucket.humanApproved,
        },
      });
    }

    // Prune synthetic stubs only when unreferenced by incoming receipts
    const skippedReceiptProtectedStubIds: string[] = [];
    let prunedStubIds: string[] = [];
    if (input.pruneExpiredLexicalStubs !== false && !input.learningFrozen) {
      for (let i = 0; i < allSynsets.length; i += 1) {
        const s = allSynsets[i];
        const isSynthetic =
          (s.id.endsWith('.part') && (s.status === 'tbd' || /^Component\/phase of\b/i.test(s.gloss))) ||
          (s.tags.includes('auto-hypernym') && /^Taxonomic category containing\b/i.test(s.gloss));
        if (isSynthetic && incomingReceiptNodeIds.has(s.id)) {
          skippedReceiptProtectedStubIds.push(s.id);
        }
      }
      skippedReceiptProtectedStubIds.sort(compareCodeUnit);
      prunedStubIds = lexicon.pruneSyntheticStubs({ protectedIds: incomingReceiptNodeIds }).removedIds.sort(compareCodeUnit);
    }

    digestParts.push(
      `c=${contestedIds.join(',')}`,
      `p=${stagedPromotionIds.join(',')}`,
      `rm=${prunedStubIds.join(',')}`,
      `keep=${skippedReceiptProtectedStubIds.join(',')}`,
    );
    lexiconConsolidation = {
      enabled: true,
      receiptsReplayed,
      collocationsBoosted,
      scarsRecorded,
      contestedIds,
      stagedPromotionIds,
      prunedStubIds,
      skippedReceiptProtectedStubIds,
      replayDigest: computeDualLaneDigestHex(digestParts.join('|')),
    };
  } else if (!lexiconConsolidationEnabled) {
    lexiconConsolidation = {
      enabled: false,
      receiptsReplayed: 0,
      collocationsBoosted: 0,
      scarsRecorded: 0,
      contestedIds: [],
      stagedPromotionIds: [],
      prunedStubIds: [],
      skippedReceiptProtectedStubIds: [],
      replayDigest: computeDualLaneDigestHex('lexicon-consolidation:disabled'),
    };
  }

  // ── Wave W5 Leap 3: MDL Residual Schema Miner (stage-only, shadowBlock: true) ──
  let residualSchemaMining: ResidualSchemaMiningReport | undefined;
  if (input.enableResidualSchemaMiner === false) {
    residualSchemaMining = mineResidualSchemaProposals({
      receipts: [],
      enableResidualSchemaMiner: false,
    });
  } else if (hasResidualMiningWork && input.residualReceipts) {
    residualSchemaMining = mineResidualSchemaProposals({
      receipts: input.residualReceipts,
      lexicon,
      existingSchemaAxes: input.existingSchemaAxes,
      enableResidualSchemaMiner: true,
    });
    for (let i = 0; i < residualSchemaMining.proposals.length; i += 1) {
      const sp = residualSchemaMining.proposals[i];
      proposals.push({
        id: sp.proposalId,
        job: 'mine_residual_schemas',
        confidenceMilli: Math.min(950, 500 + sp.compressionGain * 100),
        summary: `Stage MDL schema proposal "${sp.candidatePrimitiveId}" (${sp.primitiveKind}, gain=${sp.compressionGain}, origins=${sp.distinctOriginCount})`,
        safeToAutoApply: false,
        applied: false,
        blockedByImmune: false,
        immuneVerdict: { allowed: true, severity: 'ok', reasons: [] },
        detail: {
          shadowBlock: true,
          schemaProposal: sp,
        },
      });
    }
  }

  const finalized = finalizeReceiptAndQueue({
    bufferDropped: workingBufferDropped,
    proposalsList: proposals,
    stepSummary: summary,
  });

  return {
    ok: true,
    cycle: cycleNumber,
    commitPolicy,
    batchId: appliedCount > 0 ? batchId : null,
    progressed:
      appliedCount > 0 ||
      summary.workingBufferStaged > 0 ||
      workingBufferDropped > 0 ||
      (residualSchemaMining !== undefined && residualSchemaMining.proposals.length > 0) ||
      (lexiconConsolidation !== undefined &&
        (lexiconConsolidation.contestedIds.length > 0 ||
          lexiconConsolidation.stagedPromotionIds.length > 0 ||
          lexiconConsolidation.prunedStubIds.length > 0 ||
          lexiconConsolidation.collocationsBoosted > 0 ||
          lexiconConsolidation.scarsRecorded > 0)) ||
      (cortexSummary !== undefined && (cortexSummary.fitNotesCount > 0 || cortexSummary.hebbUpdatedCount > 0)),
    appliedCount,
    stagedCount,
    blockedCount,
    proposals,
    summary,
    schedule: postSchedule,
    reconciliation: recon,
    consolidationReceipt: finalized.consolidationReceipt,
    wakeUpActionQueue: finalized.wakeUpActionQueue,
    ...(workingBufferAfter !== undefined ? { workingBufferAfter } : {}),
    goapPlan,
    ...(input.calibrationTally ? { calibrationGapDrive: input.calibrationTally.computeCalibrationGapDrive() } : {}),
    ...(cortexSummary ? { cortexSummary } : {}),
    ...(templateMiningResult ? { templateMining: templateMiningResult } : {}),
    ...(stepBehavioralDecision ? { behavioralDecision: stepBehavioralDecision } : {}),
    ...(lexiconConsolidation ? { lexiconConsolidation } : {}),
    ...(residualSchemaMining ? { residualSchemaMining } : {}),
    niflheimCooling: {
      active: Boolean(organToggles.niflheim && input.echoCooling),
      stepped: niflheimStepped,
      meanHeatMilli: niflheimMeanHeatMilli,
    },
    organTelemetry: {
      toggles: organToggles,
      skollHatiFired: Boolean(stepBehavioralDecision),
      forsetiEvaluated,
      niflheimStepped,
      bifrostOpticsEvaluated,
      bifrostOpticsFlagged,
    },
    incremental: createIncrementalTelemetry({
      incremental: !dirtyInfo.fullScan,
      fullScan: dirtyInfo.fullScan,
      cardsScanned,
      dirtyCardCount: stepDirtyNuids.size,
      neighborhoodCardCount: dirtyInfo.fullScan
        ? (fullScanBatchCards ? fullScanBatchCards.length : totalActiveCards)
        : scopeNuidSet.size,
      changedLinkCount: stepChangedLinkIds.size,
      changeCursorBefore: dirtyInfo.changeCursorBefore,
      changeCursorAfter: world.changes.length,
      shortCircuitedIdle: false,
      sweepOffsetNext,
      sweepComplete,
      dstarHubNuid: dstarReport?.hubNuid ?? input.dstarCache?.hubNuid ?? null,
      dstarRoutesChecked: dstarReport?.routesChecked ?? 0,
      dstarRepairsRun: dstarReport?.repairedRoutes ?? 0,
      dstarUsedCachedSessions: dstarReport?.usedCachedSessions ?? 0,
      dstarReroutedCount: dstarReport?.reroutedCount ?? 0,
      dstarBrokenCount: dstarReport?.brokenCount ?? 0,
      dstarNodesExpanded: dstarReport?.nodesExpandedTotal ?? 0,
    }),
    ...(hitGrowthCap ? { capped: true, cappedReason: hitCapReason } : {}),
  };
}

/** Runs multiple adaptive Sleep Cycles until convergence, pause, or maxCycles is reached. */
export function runCoreSleepCycles(input: SleepCycleRunInput): SleepCycleRunResult {
  const maxCycles = Math.max(1, Math.min(200, Math.round(input.maxCycles ?? 10)));
  const startCycle = Math.max(1, Math.round(input.startCycle ?? 1));
  const convergeAfter = Math.max(1, Math.round(input.convergeAfterIdleCycles ?? 3));
  const steps: SleepCycleStepResult[] = [];
  const batchIds: string[] = [];
  const totals = createEmptySummary();
  const sharedDStarCache = input.dstarCache ?? createSleepDStarRouteCache();
  const incrementalEnabled = Boolean(input.incremental) || input.sinceChangeCursor !== undefined;
  let incrementalCursor = input.sinceChangeCursor;

  let idleCycles = 0;
  let converged = false;
  let stopReason = '';

  for (let i = 0; i < maxCycles; i += 1) {
    const cycleNum = startCycle + i;
    const world = input.engine.store.getWorld(input.worldId ?? 'default');
    const preSched = computeAdaptiveSleepSchedule({
      world,
      idleCycles,
      usage: input.usage,
      config: {
        ...(input.caps ? { caps: { ...DEFAULT_SLEEP_CYCLE_CONFIG.caps, ...input.caps } } : {}),
        ...(input.maxActionsPerCycle !== undefined ? { maxActionsPerCycle: input.maxActionsPerCycle } : {}),
        ...(input.highConfidenceThreshold !== undefined
          ? { highConfidenceThreshold: input.highConfidenceThreshold }
          : {}),
        convergeAfterIdleCycles: convergeAfter,
      },
    });
    if (!preSched.shouldRun) {
      converged = preSched.converged;
      stopReason = preSched.stopReason;
      break;
    }

    const step = runCoreSleepCycleStep({
      ...input,
      cycleNumber: cycleNum,
      maxActionsPerCycle: input.maxActionsPerCycle ?? preSched.recommendedMaxActions,
      dstarCache: sharedDStarCache,
      ...(incrementalEnabled
        ? {
          incremental: true,
          ...(incrementalCursor !== undefined ? { sinceChangeCursor: incrementalCursor } : {}),
          ...(i > 0 ? { dirtyNuids: undefined, changedLinkIds: undefined, reteDirtyEntityNames: undefined } : {}),
        }
        : {}),
    });
    if (incrementalEnabled) {
      incrementalCursor = step.incremental.changeCursorAfter;
    }
    steps.push(step);
    if (input.onStep) input.onStep(step);
    if (step.batchId) batchIds.push(step.batchId);

    totals.contextBuilt += step.summary.contextBuilt;
    totals.linksAdded += step.summary.linksAdded;
    totals.confidenceRevisedUp += step.summary.confidenceRevisedUp;
    totals.confidenceRevisedDown += step.summary.confidenceRevisedDown;
    totals.promotedToAsserted += step.summary.promotedToAsserted;
    totals.markedDisputed += step.summary.markedDisputed;
    totals.tbdsSettled += step.summary.tbdsSettled;
    totals.cardsDiscovered += step.summary.cardsDiscovered;
    totals.duplicatesMerged += step.summary.duplicatesMerged;
    totals.coldStored += step.summary.coldStored;
    totals.immuneBlocked += step.summary.immuneBlocked;
    totals.reconcilerApplied += step.summary.reconcilerApplied;
    totals.contradictionsDetected = step.summary.contradictionsDetected;
    totals.compactedAndSealed += step.summary.compactedAndSealed;
    totals.templatesMined += step.summary.templatesMined;
    totals.templatesPruned += step.summary.templatesPruned;
    totals.workingBufferStaged += step.summary.workingBufferStaged;
    totals.workingBufferDropped += step.summary.workingBufferDropped;
    for (const k of Object.keys(totals.byJob) as SleepJobKind[]) {
      totals.byJob[k] += step.summary.byJob[k];
    }

    if (step.pausedReason) {
      stopReason = step.pausedReason;
      break;
    }

    if (step.appliedCount === 0 && step.stagedCount === 0) {
      idleCycles += 1;
      if (idleCycles >= convergeAfter) {
        converged = true;
        stopReason = `Converged after ${idleCycles} idle cycles`;
        break;
      }
    } else {
      idleCycles = 0;
    }
  }

  if (!stopReason) {
    stopReason = `Completed ${steps.length} cycle(s)`;
  }

  return {
    cyclesRun: steps.length,
    converged,
    stopReason,
    steps,
    batchIds,
    totals,
  };
}

function defaultDeterministicGroundedAnswer(params: {
  question: CompoundingQuestion;
  world: CoreWorldState;
  engine: LoreEngineInstance;
  worldId: string;
  observer: string;
  role: ObserverRole;
}): { answer: string; abstained: boolean; matchedNuids: string[] } {
  const { question, world, engine, worldId, observer, role } = params;
  const qWords = scanLowerWords(question.prompt).filter((w) => !SLEEP_STOPWORDS.has(w) && w.length >= 3);
  if (qWords.length === 0) {
    return {
      answer: '[TBD] Insufficient query specificity; abstaining.',
      abstained: true,
      matchedNuids: [],
    };
  }

  const visibleCards = engine.queries.card
    .list({ worldId, observer, role })
    .filter((c) => !c.deleted && !isColdStorageCard(c) && !isSystemProtectedCard(c) && !isTbdCardRecord(c));

  const aliasesByTarget = new Map<string, string[]>();
  for (const alias of world.nuidAliases.values()) {
    if (!alias.targetNuid || !alias.surface) continue;
    const list = aliasesByTarget.get(alias.targetNuid) ?? [];
    list.push(alias.surface);
    aliasesByTarget.set(alias.targetNuid, list);
  }

  const scored: Array<{ card: CoreCardRecord; score: number }> = [];
  for (const card of visibleCards) {
    const titleFold = foldEntityName(card.title);
    const aliases = aliasesByTarget.get(card.nuid) ?? [];
    const proseFold = foldEntityName(`${card.title} ${aliases.join(' ')} ${cardReadableProse(card)}`);
    let score = 0;
    for (const qw of qWords) {
      const stem = extractDerivedStem(qw);
      if (titleFold.includes(qw) || (stem && titleFold.includes(stem))) {
        score += 4;
      } else if (aliases.some((a) => foldEntityName(a).includes(qw))) {
        score += 3;
      } else if (proseFold.includes(qw)) {
        score += 1;
      }
    }
    if (isTbdCardRecord(card) && score > 0) score = Math.max(1, score - 1);
    if (score >= 2) scored.push({ card, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      parseConfidenceMilli(b.card) - parseConfidenceMilli(a.card) ||
      compareCodeUnit(a.card.title, b.card.title),
  );

  if (scored.length === 0) {
    return {
      answer: '[TBD] Insufficient grounded evidence in vault; abstaining.',
      abstained: true,
      matchedNuids: [],
    };
  }

  const parts: string[] = [];
  const matchedNuids: string[] = [];
  for (const hit of scored.slice(0, 3)) {
    matchedNuids.push(hit.card.nuid);
    const st = String(hit.card.fields?.status ?? 'provisional').toLowerCase();
    const conf = parseConfidenceMilli(hit.card);
    const neighborBits: string[] = [];
    for (const link of world.links) {
      const otherNuid =
        link.sourceNuid === hit.card.nuid ? link.targetNuid : link.targetNuid === hit.card.nuid ? link.sourceNuid : null;
      if (!otherNuid) continue;
      const other = engine.queries.card.get({ worldId, nuid: otherNuid, observer, role });
      if (!other || other.deleted || isColdStorageCard(other)) continue;
      neighborBits.push(`${link.relationshipType} ${other.title}`);
    }
    const baseLine = `${hit.card.title} [${hit.card.sig}, ${st}, conf=${conf}]${hit.card.content ? `: ${hit.card.content.slice(0, 180)}` : ''}${neighborBits.length ? ` | links: ${neighborBits.join('; ')}` : ''}`;
    parts.push(baseLine);
  }

  return {
    answer: parts.join('\n'),
    abstained: false,
    matchedNuids,
  };
}

function evaluateCompoundingQuestionSet(
  input: CompoundingMeasurementInput,
  cycle: number,
): CompoundingCheckpoint {
  const worldId = input.worldId ?? 'default';
  const role: ObserverRole = input.role ?? 'external';
  const observer = sanitizeSleepObserverForRole(input.observer, role);
  const world = input.engine.store.getWorld(worldId);

  let activeCardCount = 0;
  let coldCount = 0;
  let tbdCount = 0;
  let mergeCandidateCount = 0;
  let disputedCount = 0;
  let confSum = 0;

  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    if (isColdStorageCard(c)) {
      coldCount += 1;
      continue;
    }
    if (isSystemProtectedCard(c)) continue;
    activeCardCount += 1;
    if (isTbdCardRecord(c)) tbdCount += 1;
    if (String(c.fields?.status ?? '').toLowerCase() === 'disputed') disputedCount += 1;
    if (String(c.fields?.merge_candidates ?? '').trim().length > 0) mergeCandidateCount += 1;
    confSum += parseConfidenceMilli(c);
  }

  const linkCount = world.links.filter((l) => {
    const s = world.cards.get(l.sourceNuid);
    const t = world.cards.get(l.targetNuid);
    return Boolean(s && !s.deleted && !isColdStorageCard(s) && t && !t.deleted && !isColdStorageCard(t));
  }).length;

  let correctCount = 0;
  let abstainedCount = 0;
  let fabricatedCount = 0;
  const answers: CompoundingAnswerRecord[] = [];

  for (const q of input.questions) {
    const rawAns = input.answerer
      ? input.answerer({ question: q, world, engine: input.engine, worldId, observer, role })
      : defaultDeterministicGroundedAnswer({ question: q, world, engine: input.engine, worldId, observer, role });
    const abstained =
      Boolean(rawAns.abstained) ||
      /\[tbd\]|abstaining|insufficient\s+grounded/i.test(rawAns.answer);
    const ansFold = foldEntityName(rawAns.answer);
    const expected = q.expectedKeywords ?? [];
    const forbidden = q.forbiddenKeywords ?? [];

    let fabricated = false;
    if (q.expectAbstain && !abstained) fabricated = true;
    if (forbidden.some((fk) => ansFold.includes(foldEntityName(fk)))) fabricated = true;

    let correct = false;
    if (q.expectAbstain) {
      correct = abstained && !fabricated;
    } else if (expected.length > 0) {
      correct =
        !abstained &&
        !fabricated &&
        expected.every((ek) => ansFold.includes(foldEntityName(ek)));
    } else {
      correct = !abstained && !fabricated;
    }

    if (abstained) abstainedCount += 1;
    if (fabricated) fabricatedCount += 1;
    if (correct) correctCount += 1;

    answers.push({
      questionId: q.id,
      answer: rawAns.answer,
      abstained,
      correct,
      fabricated,
      matchedNuids: rawAns.matchedNuids ?? [],
    });
  }

  const totalQ = Math.max(1, input.questions.length);
  return {
    cycle,
    totalQuestions: input.questions.length,
    correctCount,
    abstainedCount,
    fabricatedCount,
    accuracyMilli: Math.round((correctCount * 1000) / totalQ),
    fabricationMilli: Math.round((fabricatedCount * 1000) / totalQ),
    abstentionMilli: Math.round((abstainedCount * 1000) / totalQ),
    activeCardCount,
    coldCount,
    tbdCount,
    linkCount,
    mergeCandidateCount,
    disputedCount,
    meanConfidenceMilli: activeCardCount > 0 ? Math.round(confSum / activeCardCount) : 0,
    answers,
  };
}

/**
 * Measures compounding improvement across Sleep Cycles (cycle 0 baseline -> checkpoints)
 * on a fixed question set, tracking accuracy, fabrication, abstention, TBD count, links, and confidence.
 */
export function measureSleepCompounding(input: CompoundingMeasurementInput): CompoundingReport {
  const totalCycles = Math.max(1, Math.round(input.totalCycles ?? 5));
  const measureEvery = Math.max(1, Math.round(input.measureEvery ?? totalCycles));
  const checkpointSet = new Set<number>(
    (input.checkpoints && input.checkpoints.length > 0
      ? input.checkpoints
      : [0, measureEvery, totalCycles]
    ).map((n) => Math.max(0, Math.min(totalCycles, Math.round(n)))),
  );
  checkpointSet.add(0);
  checkpointSet.add(totalCycles);

  const checkpoints: CompoundingCheckpoint[] = [];
  const steps: SleepCycleStepResult[] = [];

  if (checkpointSet.has(0)) {
    checkpoints.push(evaluateCompoundingQuestionSet(input, 0));
  }

  for (let c = 1; c <= totalCycles; c += 1) {
    const step = runCoreSleepCycleStep({
      ...input,
      commitPolicy: input.commitPolicy ?? 'auto-high-confidence',
      cycleNumber: c,
    });
    steps.push(step);
    if (checkpointSet.has(c) || c % measureEvery === 0) {
      if (!checkpoints.some((cp) => cp.cycle === c)) {
        checkpoints.push(evaluateCompoundingQuestionSet(input, c));
      }
    }
  }

  checkpoints.sort((a, b) => a.cycle - b.cycle);
  const baseline = checkpoints[0];
  const final = checkpoints[checkpoints.length - 1];
  const improved =
    final.accuracyMilli > baseline.accuracyMilli ||
    (final.accuracyMilli >= baseline.accuracyMilli &&
      final.fabricationMilli <= baseline.fabricationMilli &&
      (final.tbdCount < baseline.tbdCount ||
        final.linkCount > baseline.linkCount ||
        final.mergeCandidateCount < baseline.mergeCandidateCount));

  return {
    checkpoints,
    baseline,
    final,
    improved,
    deltas: {
      accuracyDeltaMilli: final.accuracyMilli - baseline.accuracyMilli,
      fabricationDeltaMilli: final.fabricationMilli - baseline.fabricationMilli,
      tbdDelta: final.tbdCount - baseline.tbdCount,
      linkDelta: final.linkCount - baseline.linkCount,
      mergeCandidateDelta: final.mergeCandidateCount - baseline.mergeCandidateCount,
      coldDelta: final.coldCount - baseline.coldCount,
      confidenceDeltaMilli: final.meanConfidenceMilli - baseline.meanConfidenceMilli,
    },
    steps,
  };
}

export type NottCartridgeRebuildMode = 'noop' | 'incremental_merkle' | 'full_rebuild';

export type NottCartridgeEscalationReason =
  | 'forced_full'
  | 'missing_merkle_lid'
  | 'indexer_version_changed'
  | 'kconfig_changed'
  | 'makefile_or_kbuild_changed'
  | 'high_fanout_header'
  | 'dirty_ratio_exceeded';

export interface NottCartridgeRebuildPlanInput {
  readonly subsystemId: string;
  readonly totalFileCount: number;
  readonly storedIndexerVersion: number | null;
  readonly currentIndexerVersion: number;
  readonly changedPaths: readonly string[];
  readonly headerImportersCountByPath?: Readonly<Record<string, number>>;
  readonly kconfigChanged?: boolean;
  readonly buildFileChanged?: boolean;
  readonly headerFanoutThresholdMilli?: number;
  readonly maxIncrementalDirtyRatioMilli?: number;
  readonly forceFull?: boolean;
}

export interface NottCartridgeRebuildPlan {
  readonly subsystemId: string;
  readonly mode: NottCartridgeRebuildMode;
  readonly escalationReasons: readonly NottCartridgeEscalationReason[];
  readonly dirtyFiles: readonly string[];
  readonly dirtyFolders: readonly string[];
  readonly highFanoutHeaders: readonly string[];
}

function normalizePosixRelForNott(rawPath: string): string {
  let out = rawPath.replace(/\\/g, '/');
  while (out.startsWith('./')) out = out.slice(2);
  while (out.startsWith('/')) out = out.slice(1);
  return out;
}

function basenameForNott(relPath: string): string {
  const slash = relPath.lastIndexOf('/');
  return slash >= 0 ? relPath.slice(slash + 1) : relPath;
}

function dirnameForNott(relPath: string): string {
  const slash = relPath.lastIndexOf('/');
  return slash >= 0 ? relPath.slice(0, slash) : '.';
}

function isKconfigPath(relPath: string): boolean {
  return /^kconfig(?:[._-].*)?$/i.test(basenameForNott(relPath));
}

function isBuildConfigPath(relPath: string): boolean {
  return /^(?:makefile|gnumakefile|kbuild)$/i.test(basenameForNott(relPath));
}

function isHeaderPath(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  return (
    lower.endsWith('.h') ||
    lower.endsWith('.hh') ||
    lower.endsWith('.hpp') ||
    lower.endsWith('.hxx')
  );
}

/**
 * Pure deterministic rebuild-mode scheduler owned by Nótt (no separate maintainer).
 * Decides whether a cartridge needs a noop, an incremental Merkle re-roll, or a full rebuild.
 */
export function planNottCartridgeRebuild(
  input: NottCartridgeRebuildPlanInput,
): NottCartridgeRebuildPlan {
  const totalFileCount = Math.max(0, Math.trunc(input.totalFileCount));
  const thresholdMilli = Math.max(
    0,
    Math.min(1000, Math.trunc(input.headerFanoutThresholdMilli ?? 50)),
  );
  const maxDirtyMilli = Math.max(
    0,
    Math.min(1000, Math.trunc(input.maxIncrementalDirtyRatioMilli ?? 250)),
  );

  const dirtyFileSet = new Set<string>();
  const dirtyFolderSet = new Set<string>();
  const highFanoutHeaderSet = new Set<string>();
  let sawKconfig = Boolean(input.kconfigChanged);
  let sawBuildFile = Boolean(input.buildFileChanged);

  for (let i = 0; i < input.changedPaths.length; i += 1) {
    const norm = normalizePosixRelForNott(String(input.changedPaths[i] ?? '').trim());
    if (!norm) continue;
    dirtyFileSet.add(norm);
    dirtyFolderSet.add(dirnameForNott(norm));
    if (isKconfigPath(norm)) sawKconfig = true;
    if (isBuildConfigPath(norm)) sawBuildFile = true;
    if (isHeaderPath(norm) && input.headerImportersCountByPath && totalFileCount > 0) {
      const importersCount = Object.prototype.hasOwnProperty.call(
        input.headerImportersCountByPath,
        norm,
      )
        ? Math.max(0, Math.trunc(input.headerImportersCountByPath[norm] ?? 0))
        : 0;
      if (importersCount * 1000 > totalFileCount * thresholdMilli) {
        highFanoutHeaderSet.add(norm);
      }
    }
  }

  const dirtyFiles = Array.from(dirtyFileSet).sort(compareCodeUnit);
  const dirtyFolders = Array.from(dirtyFolderSet).sort(compareCodeUnit);
  const highFanoutHeaders = Array.from(highFanoutHeaderSet).sort(compareCodeUnit);

  const escalationReasons: NottCartridgeEscalationReason[] = [];
  if (input.forceFull) escalationReasons.push('forced_full');
  if (input.storedIndexerVersion === null) escalationReasons.push('missing_merkle_lid');
  if (
    input.storedIndexerVersion !== null &&
    input.storedIndexerVersion !== input.currentIndexerVersion
  ) {
    escalationReasons.push('indexer_version_changed');
  }
  if (sawKconfig) escalationReasons.push('kconfig_changed');
  if (sawBuildFile) escalationReasons.push('makefile_or_kbuild_changed');
  if (highFanoutHeaders.length > 0) escalationReasons.push('high_fanout_header');
  if (totalFileCount > 0 && dirtyFiles.length * 1000 > totalFileCount * maxDirtyMilli) {
    escalationReasons.push('dirty_ratio_exceeded');
  }

  const mode: NottCartridgeRebuildMode =
    escalationReasons.length > 0
      ? 'full_rebuild'
      : dirtyFiles.length === 0
        ? 'noop'
        : 'incremental_merkle';

  return {
    subsystemId: input.subsystemId,
    mode,
    escalationReasons,
    dirtyFiles,
    dirtyFolders,
    highFanoutHeaders,
  };
}

/** Norse organ codename for `cognition/sleepCycle.ts` (Sleep Cycle consolidation, template mining & compaction). */
export const NOTT_CODENAME = 'Nótt' as const;

/** Nótt (`Nott`) — ASCII-safe Norse codename namespace for Sleep Cycle consolidation. */
export const Nott = {
  codename: NOTT_CODENAME,
  DEFAULT_SLEEP_CYCLE_CONFIG,
  WORKING_BUFFER_MAX_ENTRIES,
  WORKING_BUFFER_EXPIRY_TICKS,
  WORKING_BUFFER_STAGE_THRESHOLD_MILLI,
  scoreWorkingBufferEntryMilli,
  appendToWorkingBuffer,
  collectSleepDirtySet,
  evaluateSleepImmuneGate,
  computeAdaptiveSleepSchedule,
  runCoreSleepCycleStep,
  runCoreSleepCycles,
  measureSleepCompounding,
  isColdStorageCard,
  searchColdStorageCards,
  reviveColdStorageCard,
  planNottCartridgeRebuild,
} as const;
