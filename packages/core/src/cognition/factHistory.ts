// @target: /packages/core/src/cognition/factHistory.ts [new file] | @lang: typescript | @theory: Event Sourcing
// @intent: Keep prior fact beliefs in the hash-chained journal when a committed arena revises them.

import { TBD_SENTINEL } from '../kernel/fixedMath';
import { InMemoryJournalStore, type JournalStorePort } from '../time/journal';
import {
  FACT_STATUS_NAMES,
  FactArena,
  FactKind,
  FactStatus,
  isTbdMarker,
  type ArenaCheckpoint,
  type FactRevisionNote,
  type FactStatusValue,
  type FactWriteMeta,
} from './arena';

export const SOURCE_TRUST_TIERS = [
  'peer-reviewed',
  'textbook',
  'report',
  'user-note',
  'rumor',
  'model',
] as const;

export type SourceTrustTier = (typeof SOURCE_TRUST_TIERS)[number];

export interface SourceTrustTierSpec {
  readonly tier: SourceTrustTier;
  readonly label: string;
  readonly rank: number;
  readonly baseConfidenceMilli: number;
  readonly maxConfidenceMilli: number;
}

export const SOURCE_TRUST_TIER_META: Readonly<Record<SourceTrustTier, SourceTrustTierSpec>> = {
  'peer-reviewed': {
    tier: 'peer-reviewed',
    label: 'peer-reviewed',
    rank: 6,
    baseConfidenceMilli: 850,
    maxConfidenceMilli: 980,
  },
  textbook: {
    tier: 'textbook',
    label: 'textbook',
    rank: 5,
    baseConfidenceMilli: 780,
    maxConfidenceMilli: 960,
  },
  report: {
    tier: 'report',
    label: 'report',
    rank: 4,
    baseConfidenceMilli: 680,
    maxConfidenceMilli: 920,
  },
  'user-note': {
    tier: 'user-note',
    label: 'user note',
    rank: 3,
    baseConfidenceMilli: 560,
    maxConfidenceMilli: 880,
  },
  rumor: {
    tier: 'rumor',
    label: 'unverified_claim',
    rank: 2,
    baseConfidenceMilli: 340,
    maxConfidenceMilli: 760,
  },
  model: {
    tier: 'model',
    label: 'model',
    rank: 1,
    baseConfidenceMilli: 300,
    maxConfidenceMilli: 340,
  },
};

export interface IngestedFactInput {
  entity: string;
  key: string;
  value: string | number | boolean;
  confidenceMilli: number;
  status: FactStatusValue;
  sourceDoc: string;
  spanStart: number;
  spanEnd: number;
  sourceTier?: SourceTrustTier;
  independentSourceId?: string;
  stance?: 'support' | 'contradict';
  provisional?: boolean;
}

export interface BeliefEvidenceObservation {
  independentSourceId?: string;
  sourceDoc: string;
  tier: SourceTrustTier;
  value: string | number | boolean;
  stance?: 'support' | 'contradict';
  spanStart?: number;
  spanEnd?: number;
  provisional?: boolean;
}

export interface CombinedSourceEvidence {
  confidenceMilli: number;
  status: FactStatusValue;
  isTbd: boolean;
  tbdSentinel: number | null;
  disputed: boolean;
  dominantTier: SourceTrustTier;
  independentSourceCount: number;
  supportingCount: number;
  contradictingCount: number;
  supportingTiers: Record<SourceTrustTier, number>;
  contradictingTiers: Record<SourceTrustTier, number>;
  supportingSources: string[];
  contradictingSources: string[];
  tbdObservationCount: number;
  hasNonModelSupport: boolean;
  modelDisagreementCount: number;
  modelContradictingSources: string[];
  competingValues: readonly string[];
}

export interface BeliefRecord {
  entity: string;
  key: string;
  value: string | number | boolean;
  kind: 'tbd' | 'bool' | 'milli' | 'symbol';
  confidenceMilli: number;
  status: FactStatusValue;
  statusName: string;
  dominantTier: SourceTrustTier;
  sourceDoc: string;
  spanStart: number;
  spanEnd: number;
  independentSourceCount: number;
  supportingCount: number;
  contradictingCount: number;
  supportingSources: string[];
  contradictingSources: string[];
  supportingTiers: Record<SourceTrustTier, number>;
  contradictingTiers: Record<SourceTrustTier, number>;
  disputed: boolean;
  hasNonModelSupport: boolean;
  competingValues: readonly string[];
  observations: readonly BeliefEvidenceObservation[];
}

export interface BeliefLedgerCheckpoint {
  readonly arenaMark: ArenaCheckpoint;
  readonly snapshot: ReadonlyArray<readonly [string, BeliefEvidenceObservation[]]>;
  readonly sleepRevisedSlots: readonly string[];
}

export interface BeliefLedgerSnapshot {
  readonly version: 1;
  readonly entries: ReadonlyArray<readonly [string, BeliefEvidenceObservation[]]>;
  readonly sleepRevisedSlots: readonly string[];
  readonly revisedValues?: ReadonlyArray<
    readonly [
      string,
      {
        readonly value: string | number | boolean;
        readonly confidenceMilli: number;
        readonly status: FactStatusValue;
        readonly sourceDoc: string;
        readonly spanStart: number;
        readonly spanEnd: number;
      },
    ]
  >;
}

export interface BeliefLedger {
  readonly arena: FactArena;
  readonly journal: JournalStorePort | null;
  recordObservation(input: IngestedFactInput): BeliefRecord | null;
  recordBatch(inputs: readonly IngestedFactInput[]): number;
  syncRevisionFromSleep(params: {
    entity: string;
    key: string;
    value: string | number | boolean;
    confidenceMilli: number;
    status: FactStatusValue;
    sourceDoc?: string;
    sourceTier?: SourceTrustTier;
    independentSourceId?: string;
    spanStart?: number;
    spanEnd?: number;
  }): void;
  getBelief(entity: string, key: string): BeliefRecord | null;
  getEntityBeliefs(entity: string): BeliefRecord[];
  formatEntityTrustTag(entity: string): string | null;
  checkpoint(): BeliefLedgerCheckpoint;
  rollback(mark: BeliefLedgerCheckpoint): void;
  exportSnapshot(): BeliefLedgerSnapshot;
  importSnapshot(snapshot: BeliefLedgerSnapshot): void;
}

function emptyTierCounts(): Record<SourceTrustTier, number> {
  return {
    'peer-reviewed': 0,
    textbook: 0,
    report: 0,
    'user-note': 0,
    rumor: 0,
    model: 0,
  };
}

export function normalizeSourceTrustTier(raw: unknown): SourceTrustTier | null {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
  if (!clean) return null;
  if (clean === 'peer-reviewed' || clean === 'paper' || clean === 'journal') return 'peer-reviewed';
  if (clean === 'textbook' || clean === 'book' || clean === 'manual') return 'textbook';
  if (clean === 'report' || clean === 'brief' || clean === 'article') return 'report';
  if (clean === 'user-note' || clean === 'note' || clean === 'notes' || clean === 'user') return 'user-note';
  if (
    clean === 'rumor' ||
    clean === 'rumour' ||
    clean === 'gossip' ||
    clean === 'hearsay' ||
    clean === 'unverified-claim' ||
    clean === 'unverified'
  ) {
    return 'rumor';
  }
  if (clean === 'model' || clean === 'llm' || clean === 'ai') return 'model';
  return null;
}

/** Domain-neutral constant for the canonical rank-2 unverified claim trust tier. */
export const UNVERIFIED_CLAIM_TIER: SourceTrustTier = 'rumor';

/** Formats a trust tier key using domain-neutral display wording (`unverified_claim` for rank-2 tier). */
export function formatSourceTrustTierDisplay(tier: SourceTrustTier): string {
  return tier === 'rumor' ? 'unverified_claim' : tier;
}

export function inferSourceTrustTier(
  sourceDoc: string,
  options: { domainPack?: string; sourceOrigin?: string; explicitTier?: unknown } = {},
): SourceTrustTier {
  const explicit = normalizeSourceTrustTier(options.explicitTier);
  if (explicit) return explicit;
  const originLow = String(options.sourceOrigin ?? '').trim().toLowerCase();
  const clean = String(sourceDoc ?? '').trim().toLowerCase();
  if (originLow === 'model' || /^(?:model|llm|whisper|ai)[:_-]/.test(clean)) return 'model';
  if (/\b(?:rumor|rumour|gossip|hearsay|unverified|tabloid|speculation)\b/.test(clean)) return 'rumor';
  if (/\b(?:arxiv|doi|journal|paper|peer[-_\s]?reviewed|nature|lancet|nejm|pubmed|proceedings|neurips|icml|acl)\b/.test(clean)) {
    return 'peer-reviewed';
  }
  if (/\b(?:textbook|anatomy|physiology|psychology|biology|chemistry|physics|handbook|manual|encyclopedia|lecture)\b/.test(clean)) {
    return 'textbook';
  }
  if (/\b(?:report|brief|whitepaper|audit|memo|dispatch|bulletin|article|news)\b/.test(clean)) {
    return 'report';
  }
  if (options.domainPack === 'science') return 'report';
  return 'user-note';
}

export function canonicalIndependentSourceId(sourceDoc: string, explicitId?: string): string {
  const raw = String(explicitId ?? sourceDoc ?? '').trim().toLowerCase();
  if (!raw) return 'ingest';
  const noQuery = raw.replace(/[?#].*$/, '');
  const noExt = noQuery.replace(/\.(?:txt|md|pdf|html|htm|json)$/, '');
  const stripped = noExt
    .replace(
      /(?:\s*\((?:copy|reprint|dup|duplicate|paste|v\d+)(?:\s*\d+)?\)|(?:[\s_-]+(?:copy|reprint|dup|duplicate|paste|chunk|part|page|excerpt|v)\s*\d*))+$/i,
      '',
    )
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return stripped || noExt || 'ingest';
}

/**
 * Combine source-weighted observations across deduplicated independent sources.
 * Duplicate copies of a single source count once; `[TBD]` stays Kleene-unknown and
 * model-only claims never outrank rumor.
 */
export function combineSourceEvidence(
  observations: readonly BeliefEvidenceObservation[],
): CombinedSourceEvidence {
  const supportingTiers = emptyTierCounts();
  const contradictingTiers = emptyTierCounts();
  let tbdObservationCount = 0;

  const dedupedSupport = new Map<string, BeliefEvidenceObservation & { canonicalId: string }>();
  const dedupedContra = new Map<string, BeliefEvidenceObservation & { canonicalId: string }>();

  for (const obs of observations) {
    if (!obs) continue;
    if (isTbdMarker(obs.value)) {
      tbdObservationCount += 1;
      continue;
    }
    const tier = normalizeSourceTrustTier(obs.tier) ?? inferSourceTrustTier(obs.sourceDoc);
    const canonicalId = canonicalIndependentSourceId(obs.sourceDoc, obs.independentSourceId);
    const stance = obs.stance === 'contradict' ? 'contradict' : 'support';
    const targetMap = stance === 'contradict' ? dedupedContra : dedupedSupport;
    const prev = targetMap.get(canonicalId);
    if (!prev || SOURCE_TRUST_TIER_META[tier].rank > SOURCE_TRUST_TIER_META[prev.tier].rank) {
      targetMap.set(canonicalId, { ...obs, tier, stance, canonicalId });
    }
  }

  if (dedupedSupport.size === 0 && dedupedContra.size === 0) {
    const fallbackTier =
      observations.length > 0
        ? normalizeSourceTrustTier(observations[0].tier) ?? inferSourceTrustTier(observations[0].sourceDoc)
        : 'user-note';
    return {
      confidenceMilli: 0,
      status: FactStatus.TBD,
      isTbd: true,
      tbdSentinel: TBD_SENTINEL,
      disputed: false,
      dominantTier: fallbackTier,
      independentSourceCount: 0,
      supportingCount: 0,
      contradictingCount: 0,
      supportingTiers,
      contradictingTiers,
      supportingSources: [],
      contradictingSources: [],
      tbdObservationCount,
      hasNonModelSupport: false,
      modelDisagreementCount: 0,
      modelContradictingSources: [],
      competingValues: [],
    };
  }

  let failSupportProb = 1;
  let highestSupportTier: SourceTrustTier | null = null;
  let hasNonModelSupport = false;
  const supportingSources: string[] = [];

  let allSupportProvisional = dedupedSupport.size > 0;
  for (const item of dedupedSupport.values()) {
    supportingTiers[item.tier] += 1;
    supportingSources.push(item.canonicalId);
    if (item.tier !== 'model') hasNonModelSupport = true;
    if (!item.provisional) allSupportProvisional = false;
    if (!highestSupportTier || SOURCE_TRUST_TIER_META[item.tier].rank > SOURCE_TRUST_TIER_META[highestSupportTier].rank) {
      highestSupportTier = item.tier;
    }
    const p = SOURCE_TRUST_TIER_META[item.tier].baseConfidenceMilli / 1000;
    failSupportProb *= 1 - p;
  }

  let failContraProb = 1;
  let failNonModelContraProb = 1;
  let hasNonModelContra = false;
  let highestContraTier: SourceTrustTier | null = null;
  const contradictingSources: string[] = [];
  const modelContradictingSources: string[] = [];

  for (const item of dedupedContra.values()) {
    contradictingTiers[item.tier] += 1;
    contradictingSources.push(item.canonicalId);
    if (item.tier === 'model') {
      modelContradictingSources.push(item.canonicalId);
    } else {
      hasNonModelContra = true;
    }
    if (!highestContraTier || SOURCE_TRUST_TIER_META[item.tier].rank > SOURCE_TRUST_TIER_META[highestContraTier].rank) {
      highestContraTier = item.tier;
    }
    const q = SOURCE_TRUST_TIER_META[item.tier].baseConfidenceMilli / 1000;
    failContraProb *= 1 - q;
    if (item.tier !== 'model') {
      failNonModelContraProb *= 1 - q;
    }
  }

  const supportProb = dedupedSupport.size > 0 ? 1 - failSupportProb : 0;
  const effectiveFailContraProb =
    hasNonModelSupport && !hasNonModelContra ? 1 : hasNonModelSupport ? failNonModelContraProb : failContraProb;
  const contraProb = dedupedContra.size > 0 ? 1 - effectiveFailContraProb : 0;

  let rawMilli: number;
  if (dedupedSupport.size === 0 && dedupedContra.size > 0) {
    rawMilli = 100;
  } else if (dedupedContra.size > 0 && (!hasNonModelSupport || hasNonModelContra)) {
    rawMilli = Math.round(supportProb * (1 - 0.65 * contraProb) * 1000);
  } else {
    rawMilli = Math.round(supportProb * 1000);
  }

  const dominantTier: SourceTrustTier = highestSupportTier ?? highestContraTier ?? 'rumor';
  const maxAllowed = !hasNonModelSupport
    ? SOURCE_TRUST_TIER_META.rumor.baseConfidenceMilli
    : SOURCE_TRUST_TIER_META[dominantTier].maxConfidenceMilli;
  const rawConfidenceMilli = Math.max(100, Math.min(rawMilli, maxAllowed));
  const loneProvisionalSupport = dedupedSupport.size < 2 && allSupportProvisional;
  const confidenceMilli = loneProvisionalSupport ? Math.min(rawConfidenceMilli, 740) : rawConfidenceMilli;

  const disputed =
    dedupedContra.size > 0 &&
    (!hasNonModelSupport || hasNonModelContra) &&
    contraProb >= 0.25;
  const status: FactStatusValue = disputed
    ? FactStatus.DISPUTED
    : !loneProvisionalSupport && hasNonModelSupport && confidenceMilli >= 850
      ? FactStatus.ASSERTED
      : FactStatus.PROVISIONAL;

  const uniqueSources = new Set([...supportingSources, ...contradictingSources]);
  const competingValues: string[] = [];
  const seenCompValues = new Set<string>();
  for (const obs of observations) {
    if (isTbdMarker(obs.value)) continue;
    const raw = String(obs.value ?? '').trim();
    const key = raw.toLowerCase();
    if (!key || seenCompValues.has(key)) continue;
    seenCompValues.add(key);
    competingValues.push(raw);
  }

  return {
    confidenceMilli,
    status,
    isTbd: false,
    tbdSentinel: null,
    disputed,
    dominantTier,
    independentSourceCount: uniqueSources.size,
    supportingCount: dedupedSupport.size,
    contradictingCount: dedupedContra.size,
    supportingTiers,
    contradictingTiers,
    supportingSources,
    contradictingSources,
    tbdObservationCount,
    hasNonModelSupport,
    modelDisagreementCount: modelContradictingSources.length,
    modelContradictingSources,
    competingValues,
  };
}

/**
 * Mirror each revision into the existing hash-chained journal.
 * The arena still keeps the prior in its own table; the journal is the durable chain.
 * Bind this on a committed ingest arena, not on a speculative search arena.
 */
export function attachFactRevisionJournal(
  arena: FactArena,
  journal: JournalStorePort = new InMemoryJournalStore(),
  worldId = 'fact-arena',
): { journal: JournalStorePort; worldId: string } {
  arena.bindRevisionRecorder((note: FactRevisionNote) => {
    journal.append({
      worldId,
      tick: note.rev,
      actor: 'fact-arena',
      type: 'fact.revise',
      idempotencyKey: `fact.revise:${worldId}:${note.entity}:${note.key}:${note.rev}`,
      payload: {
        entity: note.entity,
        key: note.key,
        kind: note.kindName,
        value: note.valueLabel,
        confidenceMilli: note.confidenceMilli,
        status: note.statusName,
        sourceDoc: note.sourceDoc,
        spanStart: note.spanStart,
        spanEnd: note.spanEnd,
        rev: note.rev,
      },
    });
  });
  return { journal, worldId };
}

/** Write ingested beliefs into the fast table. A later write of the same slot keeps the prior. */
export function commitIngestedFacts(arena: FactArena, facts: readonly IngestedFactInput[]): number {
  let written = 0;
  for (const fact of facts) {
    const entity = fact.entity.trim();
    const key = fact.key.trim();
    if (!entity || !key) continue;
    const eid = arena.symbols.internEntity(entity);
    const kid = arena.symbols.internKey(key);
    const meta: FactWriteMeta = {
      confidenceMilli: fact.confidenceMilli,
      status: fact.status,
      sourceDoc: fact.sourceDoc,
      spanStart: fact.spanStart,
      spanEnd: fact.spanEnd,
    };
    if (isTbdMarker(fact.value) || fact.status === FactStatus.TBD) {
      arena.setTbd(eid, kid, { ...meta, status: FactStatus.TBD });
    } else if (typeof fact.value === 'boolean') {
      arena.setBool(eid, kid, fact.value, meta);
    } else if (typeof fact.value === 'number') {
      arena.setScalar(eid, kid, fact.value, meta);
    } else {
      arena.setSymbol(eid, kid, fact.value, meta);
    }
    written += 1;
  }
  return written;
}

function ledgerSlotKey(entity: string, key: string): string {
  return `${entity.trim()}\u0000${key.trim()}`;
}

function formatTrustSummary(record: Pick<BeliefRecord, 'dominantTier' | 'confidenceMilli' | 'independentSourceCount' | 'disputed' | 'contradictingCount' | 'contradictingTiers'>): string {
  const baseLabel = SOURCE_TRUST_TIER_META[record.dominantTier]?.label ?? record.dominantTier;
  const srcUnit = record.independentSourceCount === 1 ? 'source' : 'sources';
  if (!record.disputed || record.contradictingCount === 0) {
    return `${baseLabel} (${record.confidenceMilli}/1000, ${record.independentSourceCount} ${srcUnit})`;
  }
  const contraParts: string[] = [];
  for (const tier of SOURCE_TRUST_TIERS) {
    const count = record.contradictingTiers[tier];
    if (count > 0) {
      contraParts.push(`${count} ${SOURCE_TRUST_TIER_META[tier].label}`);
    }
  }
  const contraDesc = contraParts.length > 0 ? contraParts.join(', ') : `${record.contradictingCount} source`;
  return `${baseLabel} (${record.confidenceMilli}/1000, ${contraDesc} disagrees)`;
}

/**
 * Single source-weighted belief ledger backed directly by `FactArena`.
 * Deduplicates duplicate reprints of one source and preserves `[TBD]` Kleene status.
 */
export function createBeliefLedger(options: {
  arena?: FactArena;
  journal?: JournalStorePort | null;
  worldId?: string;
} = {}): BeliefLedger {
  const arena = options.arena ?? new FactArena({ initialCapacity: 4096 });
  let journal: JournalStorePort | null = options.journal ?? null;
  if (!options.arena && options.journal === undefined) {
    const attached = attachFactRevisionJournal(arena, new InMemoryJournalStore(), options.worldId ?? 'fact-ledger');
    journal = attached.journal;
  }

  const initialArenaMark = arena.checkpoint();
  const slotObservations = new Map<string, BeliefEvidenceObservation[]>();
  const sleepRevisedSlots = new Set<string>();
  const entityKeys = new Map<string, Set<string>>();

  const buildRecord = (
    entity: string,
    key: string,
    observations: readonly BeliefEvidenceObservation[],
    overrideValue?: string | number | boolean,
  ): BeliefRecord | null => {
    const cleanEntity = entity.trim();
    const cleanKey = key.trim();
    if (!cleanEntity || !cleanKey) return null;
    const sk = ledgerSlotKey(cleanEntity, cleanKey);
    const eid = arena.symbols.getEntityId(cleanEntity);
    const kid = arena.symbols.getKeyId(cleanKey);
    const view = eid >= 0 && kid >= 0 ? arena.getFact(eid, kid) : null;
    const currentArenaVal = eid >= 0 && kid >= 0 ? arena.getFactValue(eid, kid) : undefined;

    const concreteObs = observations.filter((o) => !isTbdMarker(o.value));
    const latestConcrete = concreteObs[concreteObs.length - 1];
    const resolvedVal =
      overrideValue !== undefined
        ? overrideValue
        : currentArenaVal !== undefined
          ? currentArenaVal
          : latestConcrete?.value ?? '[TBD]';

    const combined = combineSourceEvidence(observations);
    const spanObs = concreteObs.find((o) => Number(o.spanStart ?? -1) >= 0) ?? observations[observations.length - 1];
    const spanStart = view && view.spanStart >= 0 ? view.spanStart : Number(spanObs?.spanStart ?? -1);
    const spanEnd = view && view.spanEnd >= 0 ? view.spanEnd : Number(spanObs?.spanEnd ?? -1);
    const sourceDoc = view && view.sourceDoc ? view.sourceDoc : String(spanObs?.sourceDoc ?? '');

    const preferArenaRevision = Boolean(
      view && view.kind !== FactKind.UNSET && (observations.length === 0 || sleepRevisedSlots.has(sk)),
    );
    const confidenceMilli = preferArenaRevision && view ? view.confidenceMilli : combined.confidenceMilli;
    const status = preferArenaRevision && view ? view.status : combined.status;
    const kind: BeliefRecord['kind'] =
      status === FactStatus.TBD || isTbdMarker(resolvedVal)
        ? 'tbd'
        : typeof resolvedVal === 'boolean'
          ? 'bool'
          : typeof resolvedVal === 'number'
            ? 'milli'
            : 'symbol';

    return {
      entity: cleanEntity,
      key: cleanKey,
      value: resolvedVal,
      kind,
      confidenceMilli,
      status,
      statusName: FACT_STATUS_NAMES[status] ?? 'provisional',
      dominantTier: combined.dominantTier,
      sourceDoc,
      spanStart,
      spanEnd,
      independentSourceCount: combined.independentSourceCount,
      supportingCount: combined.supportingCount,
      contradictingCount: combined.contradictingCount,
      supportingSources: combined.supportingSources,
      contradictingSources: combined.contradictingSources,
      supportingTiers: combined.supportingTiers,
      contradictingTiers: combined.contradictingTiers,
      disputed: combined.disputed,
      hasNonModelSupport: combined.hasNonModelSupport,
      competingValues: combined.competingValues,
      observations: observations.map((o) => ({ ...o })),
    };
  };

  const trackKey = (entity: string, key: string) => {
    let keys = entityKeys.get(entity);
    if (!keys) {
      keys = new Set<string>();
      entityKeys.set(entity, keys);
    }
    keys.add(key);
  };

  const writeSlotToArena = (
    entity: string,
    key: string,
    value: string | number | boolean,
    confidenceMilli: number,
    status: FactStatusValue,
    sourceDoc: string,
    spanStart: number,
    spanEnd: number,
  ) => {
    const eid = arena.symbols.internEntity(entity);
    const kid = arena.symbols.internKey(key);
    const meta: FactWriteMeta = {
      confidenceMilli,
      status,
      sourceDoc,
      spanStart,
      spanEnd,
    };
    if (isTbdMarker(value) || status === FactStatus.TBD) {
      arena.setTbd(eid, kid, { ...meta, confidenceMilli: 0, status: FactStatus.TBD });
    } else if (typeof value === 'boolean') {
      arena.setBool(eid, kid, value, meta);
    } else if (typeof value === 'number') {
      arena.setScalar(eid, kid, value, meta);
    } else {
      arena.setSymbol(eid, kid, value, meta);
    }
  };

  const ledger: BeliefLedger = {
    arena,
    journal,

    recordObservation(input: IngestedFactInput): BeliefRecord | null {
      const entity = String(input.entity ?? '').trim();
      const key = String(input.key ?? '').trim();
      if (!entity || !key) return null;

      const sk = ledgerSlotKey(entity, key);
      const list = slotObservations.get(sk) ?? [];
      const tier = input.sourceTier ?? inferSourceTrustTier(input.sourceDoc);
      const independentSourceId = canonicalIndependentSourceId(input.sourceDoc, input.independentSourceId);
      const obs: BeliefEvidenceObservation = {
        independentSourceId,
        sourceDoc: String(input.sourceDoc ?? '').trim() || 'ingest',
        tier,
        value: input.value,
        stance: input.stance ?? 'support',
        spanStart: input.spanStart,
        spanEnd: input.spanEnd,
        ...(input.provisional ? { provisional: true } : {}),
      };
      list.push(obs);
      slotObservations.set(sk, list);
      sleepRevisedSlots.delete(sk);
      trackKey(entity, key);

      const combined = combineSourceEvidence(list);
      const priorSupport = list.find((item) => item.stance !== 'contradict' && !isTbdMarker(item.value));
      const primaryValue =
        obs.stance === 'contradict'
          ? (priorSupport?.value ?? (!isTbdMarker(obs.value) ? obs.value : '[TBD]'))
          : !isTbdMarker(obs.value)
            ? obs.value
            : priorSupport?.value ?? list.find((item) => !isTbdMarker(item.value))?.value ?? '[TBD]';
      const primaryStatus: FactStatusValue =
        input.status === FactStatus.TBD && combined.supportingCount === 0 && combined.contradictingCount === 0
          ? FactStatus.TBD
          : combined.status;
      const spanObs = list.find((item) => Number(item.spanStart ?? -1) >= 0) ?? obs;
      const effStart = Number(spanObs.spanStart ?? -1);
      const effEnd = Number(spanObs.spanEnd ?? -1);

      writeSlotToArena(
        entity,
        key,
        primaryValue,
        combined.confidenceMilli,
        primaryStatus,
        obs.sourceDoc,
        effStart,
        effEnd,
      );
      return buildRecord(entity, key, list, primaryValue);
    },

    recordBatch(inputs: readonly IngestedFactInput[]): number {
      let count = 0;
      for (const item of inputs) {
        if (ledger.recordObservation(item)) count += 1;
      }
      return count;
    },

    syncRevisionFromSleep(params): void {
      const entity = String(params.entity ?? '').trim();
      const key = String(params.key ?? '').trim();
      if (!entity || !key) return;
      const sk = ledgerSlotKey(entity, key);
      const list = slotObservations.get(sk) ?? [];
      const tier =
        params.sourceTier ??
        inferSourceTrustTier(params.sourceDoc ?? '');
      const cid = canonicalIndependentSourceId(params.sourceDoc ?? '', params.independentSourceId);
      const hasCid = list.some((o) => canonicalIndependentSourceId(o.sourceDoc, o.independentSourceId) === cid);
      if (!hasCid && (params.sourceDoc || params.independentSourceId)) {
        list.push({
          independentSourceId: cid,
          sourceDoc: params.sourceDoc ?? cid,
          tier,
          value: params.value,
          stance: params.status === FactStatus.DISPUTED ? 'contradict' : 'support',
          spanStart: params.spanStart ?? -1,
          spanEnd: params.spanEnd ?? -1,
        });
        slotObservations.set(sk, list);
      }
      sleepRevisedSlots.add(sk);
      trackKey(entity, key);
      writeSlotToArena(
        entity,
        key,
        params.value,
        params.confidenceMilli,
        params.status,
        params.sourceDoc ?? '',
        params.spanStart ?? -1,
        params.spanEnd ?? -1,
      );
    },

    getBelief(entity: string, key: string): BeliefRecord | null {
      const cleanEntity = String(entity ?? '').trim();
      const cleanKey = String(key ?? '').trim();
      if (!cleanEntity || !cleanKey) return null;
      const list = slotObservations.get(ledgerSlotKey(cleanEntity, cleanKey)) ?? [];
      const eid = arena.symbols.getEntityId(cleanEntity);
      const kid = arena.symbols.getKeyId(cleanKey);
      if (list.length === 0 && (eid < 0 || kid < 0 || arena.getFact(eid, kid).kind === FactKind.UNSET)) {
        return null;
      }
      return buildRecord(cleanEntity, cleanKey, list);
    },

    getEntityBeliefs(entity: string): BeliefRecord[] {
      const cleanEntity = String(entity ?? '').trim();
      if (!cleanEntity) return [];
      const out: BeliefRecord[] = [];
      const seenKeys = new Set<string>();
      for (const key of entityKeys.get(cleanEntity) ?? []) {
        seenKeys.add(key);
        const rec = ledger.getBelief(cleanEntity, key);
        if (rec) out.push(rec);
      }
      const eid = arena.symbols.getEntityId(cleanEntity);
      if (eid >= 0) {
        arena.forEachEntityFact(eid, (kid) => {
          const keyName = arena.symbols.getKeyName(kid);
          if (!keyName || seenKeys.has(keyName)) return;
          seenKeys.add(keyName);
          const rec = ledger.getBelief(cleanEntity, keyName);
          if (rec) out.push(rec);
        });
      }
      return out;
    },

    formatEntityTrustTag(entity: string): string | null {
      const belief =
        ledger.getBelief(entity, 'identity') ??
        ledger.getBelief(entity, 'status') ??
        ledger.getEntityBeliefs(entity)[0] ??
        null;
      if (!belief) return null;
      return formatTrustSummary(belief);
    },

    checkpoint(): BeliefLedgerCheckpoint {
      const snapshot: Array<readonly [string, BeliefEvidenceObservation[]]> = [];
      for (const [k, list] of slotObservations.entries()) {
        snapshot.push([k, list.map((o) => ({ ...o }))]);
      }
      return {
        arenaMark: arena.checkpoint(),
        snapshot,
        sleepRevisedSlots: Array.from(sleepRevisedSlots),
      };
    },

    rollback(mark: BeliefLedgerCheckpoint): void {
      arena.rollback(mark.arenaMark);
      slotObservations.clear();
      sleepRevisedSlots.clear();
      entityKeys.clear();
      for (const sk of mark.sleepRevisedSlots ?? []) {
        sleepRevisedSlots.add(sk);
      }
      for (const [k, list] of mark.snapshot) {
        slotObservations.set(k, list.map((o) => ({ ...o })));
        const sep = k.indexOf('\u0000');
        if (sep > 0) {
          trackKey(k.slice(0, sep), k.slice(sep + 1));
        }
      }
    },

    exportSnapshot(): BeliefLedgerSnapshot {
      const entries: Array<readonly [string, BeliefEvidenceObservation[]]> = [];
      const revisedValues: NonNullable<BeliefLedgerSnapshot['revisedValues']>[number][] = [];
      for (const [k, list] of slotObservations.entries()) {
        entries.push([k, list.map((o) => ({ ...o }))]);
        if (sleepRevisedSlots.has(k)) {
          const sep = k.indexOf('\u0000');
          if (sep > 0) {
            const eid = arena.symbols.getEntityId(k.slice(0, sep));
            const kid = arena.symbols.getKeyId(k.slice(sep + 1));
            const view = eid >= 0 && kid >= 0 ? arena.getFact(eid, kid) : null;
            const val = eid >= 0 && kid >= 0 ? arena.getFactValue(eid, kid) : undefined;
            if (view && view.kind !== FactKind.UNSET && val !== undefined) {
              revisedValues.push([
                k,
                {
                  value: val,
                  confidenceMilli: view.confidenceMilli,
                  status: view.status,
                  sourceDoc: view.sourceDoc,
                  spanStart: view.spanStart,
                  spanEnd: view.spanEnd,
                },
              ]);
            }
          }
        }
      }
      return {
        version: 1,
        entries,
        sleepRevisedSlots: Array.from(sleepRevisedSlots),
        revisedValues,
      };
    },

    importSnapshot(snapshot: BeliefLedgerSnapshot): void {
      if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.entries)) return;
      arena.rollback(initialArenaMark);
      slotObservations.clear();
      sleepRevisedSlots.clear();
      entityKeys.clear();
      for (const sk of snapshot.sleepRevisedSlots ?? []) {
        sleepRevisedSlots.add(sk);
      }
      const revisedBySlot = new Map(snapshot.revisedValues ?? []);
      for (const [sk, list] of snapshot.entries) {
        const sep = sk.indexOf('\u0000');
        if (sep <= 0) continue;
        const entity = sk.slice(0, sep);
        const key = sk.slice(sep + 1);
        const copied = list.map((o) => ({ ...o }));
        slotObservations.set(sk, copied);
        trackKey(entity, key);
        const rev = revisedBySlot.get(sk);
        if (rev) {
          writeSlotToArena(
            entity,
            key,
            rev.value,
            rev.confidenceMilli,
            rev.status,
            rev.sourceDoc,
            rev.spanStart,
            rev.spanEnd,
          );
          continue;
        }
        const combined = combineSourceEvidence(copied);
        const priorSupport = copied.find((item) => item.stance !== 'contradict' && !isTbdMarker(item.value));
        const val = priorSupport?.value ?? copied.find((item) => !isTbdMarker(item.value))?.value ?? '[TBD]';
        const spanObs = copied.find((item) => Number(item.spanStart ?? -1) >= 0) ?? copied[0];
        writeSlotToArena(
          entity,
          key,
          val,
          combined.confidenceMilli,
          combined.status,
          spanObs?.sourceDoc ?? 'snapshot',
          Number(spanObs?.spanStart ?? -1),
          Number(spanObs?.spanEnd ?? -1),
        );
      }
    },
  };

  return ledger;
}

import type { CalibrationTallySnapshot } from './runeDescent';

/** Write weighted observations through a BeliefLedger so sources combine without double-counting copies. */
export function commitWeightedBeliefs(ledger: BeliefLedger, facts: readonly IngestedFactInput[]): number {
  return ledger.recordBatch(facts);
}

/** Projects a CalibrationTally snapshot into an integer Ymir calibration_gap drive summary. */
export function summarizeCalibrationGapSignal(snapshot?: CalibrationTallySnapshot): {
  readonly calibrationGapMilli: number;
  readonly overconfidentTier: string | null;
} {
  if (!snapshot || snapshot.totalSamples === 0) {
    return { calibrationGapMilli: 0, overconfidentTier: null };
  }
  let worstTier: string | null = null;
  let worstGap = 0;
  for (const k of Object.keys(snapshot.tiers)) {
    const t = snapshot.tiers[k];
    if (t && t.gapMilli > worstGap) {
      worstGap = t.gapMilli;
      worstTier = k;
    }
  }
  return {
    calibrationGapMilli: Math.max(0, Math.min(1000, Math.max(snapshot.eceMilli, worstGap))),
    overconfidentTier: worstTier,
  };
}
