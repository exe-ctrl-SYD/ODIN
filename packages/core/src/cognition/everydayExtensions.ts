// @target: /packages/core/src/cognition/everydayExtensions.ts [new file] | @lang: typescript | @theory: Fixed-Point Temporal Decay, Constraint Pruning & Fail-Closed Epistemic Access
// @intent: Opt-in everyday cognition extensions (6D): integer milli freshness/maintenance decay (zero float drift), real-life promise & contradiction catcher, one_arm-style constraint facets wired into GOAP pre-search pruning, and fail-closed Heimdall presets (self, household, guest, work) with zero omniscient bypass.

import { compareCodeUnit, isTbdSentinel } from '../kernel/fixedMath';
import {
  evaluateOpticalRefraction,
  type OpticalRefractionInput,
  type OpticalRefractionResult,
  type OpticsBiasFlag,
} from './optics';
import {
  buildEpistemicWorldIndex,
  filterCardForObserver,
  type ObserverRole,
} from '../knowledge/huginn/chokePoint';
import type { CoreCardRecord, CoreWorldState } from '../persistence/store';
import type { ActionDefinition, FactState, GoalDefinition, PlanResult, SimulationCycle } from '../sim/contracts';
import { planGoal, pruneActionsByBlockers } from '../sim/decisionPipeline';

// ── 6D.1 Integer Milli Freshness / Maintenance Decay ─────────────────────────

export type EverydayFreshnessCategory =
  | 'oil_change'
  | 'filter'
  | 'pantry'
  | 'medication'
  | 'warranty'
  | 'custom';

export const DEFAULT_EVERYDAY_HALF_LIFE_TICKS: Readonly<Record<Exclude<EverydayFreshnessCategory, 'custom'>, number>> = {
  oil_change: 90,
  filter: 60,
  pantry: 14,
  medication: 30,
  warranty: 365,
};

/**
 * 17-point integer milli lookup table for 2^(-i/16), i = 0..16.
 * Guarantees exact 1000 at f=0, 707 at f=0.5, and 500 at f=1 with zero floating-point math.
 */
const HALF_LIFE_FRAC_LUT_MILLI: readonly number[] = [
  1000, 958, 917, 878, 841, 805, 771, 738, 707, 677, 648, 621, 595, 569, 545, 522, 500,
];

export interface FreshnessDecaySpec {
  readonly category: EverydayFreshnessCategory;
  readonly lastServicedTick: number;
  readonly halfLifeTicks: number;
  readonly initialMilli: number;
}

export interface EverydayFreshnessReport {
  readonly nuid: string;
  readonly title: string;
  readonly category: EverydayFreshnessCategory;
  readonly elapsedTicks: number | null;
  readonly halfLifeTicks: number | null;
  readonly freshnessMilli: number | null;
  readonly status: 'fresh' | 'due_soon' | 'overdue' | 'tbd_unknown';
  readonly needsMaintenance: boolean;
}

/**
 * Exact integer-only exponential half-life decay in milli-units (0..1000).
 * Uses integer halving per full half-life and a 17-point integer LUT for fractional ticks,
 * eliminating floating-point drift across repeated evaluations.
 */
export function computeIntegerHalfLifeDecayMilli(
  initialMilli: number,
  elapsedTicks: number,
  halfLifeTicks: number,
): number {
  const init = Math.max(0, Math.min(1000, Math.trunc(initialMilli)));
  const elapsed = Math.max(0, Math.trunc(elapsedTicks));
  const halfLife = Math.max(1, Math.trunc(halfLifeTicks));

  if (init === 0 || elapsed === 0) return init;

  const fullHalvings = Math.floor(elapsed / halfLife);
  if (fullHalvings >= 11) return 0; // 1000 >> 11 === 0

  let val = init;
  for (let i = 0; i < fullHalvings; i += 1) {
    val = Math.floor(val / 2);
  }
  const rem = elapsed - fullHalvings * halfLife;
  if (rem === 0 || val === 0) return val;

  // Map rem / halfLife onto [0..16] integer steps with linear integer interpolation
  const scaled = Math.floor((rem * 16 * 1000) / halfLife);
  const idx = Math.min(15, Math.floor(scaled / 1000));
  const frac = scaled - idx * 1000;
  const lo = HALF_LIFE_FRAC_LUT_MILLI[idx];
  const hi = HALF_LIFE_FRAC_LUT_MILLI[idx + 1];
  const factorMilli = lo - Math.floor(((lo - hi) * frac) / 1000);
  return Math.max(0, Math.min(1000, Math.floor((val * factorMilli) / 1000)));
}

function isTbdLike(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number') return !Number.isFinite(val) || isTbdSentinel(val);
  if (typeof val === 'string') {
    const s = val.trim().toUpperCase();
    return !s || s === 'TBD' || s.startsWith('[TBD');
  }
  if (typeof val === 'object' && !Array.isArray(val) && (val as { kind?: unknown }).kind === 'tbd') {
    return true;
  }
  return true;
}

function parseIntOrNull(val: unknown): number | null {
  if (isTbdLike(val)) return null;
  const n = typeof val === 'number' ? val : Number(String(val).trim());
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function inferFreshnessCategory(card: CoreCardRecord): EverydayFreshnessCategory {
  const raw = String(card.fields?.freshness_category ?? '').trim().toLowerCase();
  if (
    raw === 'oil_change' ||
    raw === 'filter' ||
    raw === 'pantry' ||
    raw === 'medication' ||
    raw === 'warranty'
  ) {
    return raw;
  }
  const tags = new Set((card.tags ?? []).map((t) => String(t).trim().toLowerCase().replace(/^#/, '')));
  for (const cat of ['oil_change', 'filter', 'pantry', 'medication', 'warranty'] as const) {
    if (tags.has(cat)) return cat;
  }
  return 'custom';
}

/**
 * Evaluates everyday maintenance/freshness decay on a card without coercing `[TBD]` to `0`.
 */
export function evaluateEverydayCardFreshness(
  card: CoreCardRecord,
  currentTick: number,
  overrides: Partial<FreshnessDecaySpec> = {},
): EverydayFreshnessReport {
  const category = overrides.category ?? inferFreshnessCategory(card);
  const fields = card.fields ?? {};
  const lastRaw = overrides.lastServicedTick !== undefined
    ? overrides.lastServicedTick
    : fields.last_serviced_tick;
  const lastTick = parseIntOrNull(lastRaw);

  const defaultHl = category === 'custom' ? null : DEFAULT_EVERYDAY_HALF_LIFE_TICKS[category];
  const halfLifeRaw = overrides.halfLifeTicks !== undefined
    ? overrides.halfLifeTicks
    : (fields.half_life_ticks ?? defaultHl);
  const halfLifeTicks = parseIntOrNull(halfLifeRaw);

  if (lastTick === null || halfLifeTicks === null || halfLifeTicks <= 0) {
    return {
      nuid: card.nuid,
      title: card.title,
      category,
      elapsedTicks: null,
      halfLifeTicks: halfLifeTicks !== null && halfLifeTicks > 0 ? halfLifeTicks : null,
      freshnessMilli: null,
      status: 'tbd_unknown',
      needsMaintenance: false,
    };
  }

  const initialMilli = overrides.initialMilli ?? (parseIntOrNull(fields.initial_freshness_milli) ?? 1000);
  const elapsedTicks = Math.max(0, Math.trunc(currentTick) - lastTick);
  const freshnessMilli = computeIntegerHalfLifeDecayMilli(initialMilli, elapsedTicks, halfLifeTicks);
  const status: EverydayFreshnessReport['status'] =
    freshnessMilli > 500 ? 'fresh' : freshnessMilli >= 250 ? 'due_soon' : 'overdue';

  return {
    nuid: card.nuid,
    title: card.title,
    category,
    elapsedTicks,
    halfLifeTicks,
    freshnessMilli,
    status,
    needsMaintenance: freshnessMilli <= 500,
  };
}

// ── 6D.2 Real-Life Promise & Contradiction Catcher ───────────────────────────

export type EverydayConflictKind =
  | 'date_conflict'
  | 'commitment_overlap'
  | 'unfulfilled_promise';

export interface EverydayConflictSpan {
  readonly nuid: string;
  readonly field: string;
  readonly value: string;
  readonly sourceDoc?: string;
  readonly span?: string;
}

export interface EverydayConflictRecord {
  readonly conflictId: string;
  readonly kind: EverydayConflictKind;
  readonly severityMilli: number;
  readonly cardNuids: readonly string[];
  readonly sourceSpans: readonly EverydayConflictSpan[];
  readonly summary: string;
}

export interface EverydayContradictionReport {
  readonly currentDateIso: string;
  readonly conflictCount: number;
  readonly conflicts: readonly EverydayConflictRecord[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_SLOT_RE = /^(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})$/;

function extractIsoDate(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return ISO_DATE_RE.test(trimmed) ? trimmed : null;
}

function parseTimeRangeMinutes(slot: unknown): [number, number] | null {
  if (typeof slot !== 'string') return null;
  const m = TIME_SLOT_RE.exec(slot.trim());
  if (!m) return null;
  const start = Number(m[1]) * 60 + Number(m[2]);
  const end = Number(m[3]) * 60 + Number(m[4]);
  if (end <= start || start >= 24 * 60 || end > 24 * 60) return null;
  return [start, end];
}

function makeConflictSpan(card: CoreCardRecord, field: string, value: string): EverydayConflictSpan {
  const sourceDoc = typeof card.fields?.source_doc === 'string' && card.fields.source_doc.trim()
    ? card.fields.source_doc.trim()
    : undefined;
  const span = typeof card.fields?.source_span === 'string' && card.fields.source_span.trim()
    ? card.fields.source_span.trim()
    : undefined;
  return {
    nuid: card.nuid,
    field,
    value,
    ...(sourceDoc ? { sourceDoc } : {}),
    ...(span ? { span } : {}),
  };
}

/**
 * Flags overlapping calendar commitments, linked conflicting dates, and overdue
 * unfulfilled promises across visible cards with exact card IDs and source spans.
 */
export function detectEverydayPromisesAndContradictions(
  world: CoreWorldState,
  options: {
    readonly currentDateIso?: string;
    readonly observer?: string;
    readonly role?: ObserverRole;
  } = {},
): EverydayContradictionReport {
  const currentDateIso = extractIsoDate(options.currentDateIso) ?? '2026-12-21';
  const filterByObserver = options.observer !== undefined || options.role !== undefined;
  const obsCtx = filterByObserver
    ? {
        observer: options.observer ?? 'external:check',
        role: options.role ?? 'external',
        actingForCreator: (options.role ?? 'external') === 'creator',
      }
    : null;
  const epIdx = obsCtx ? buildEpistemicWorldIndex(world) : undefined;

  const visible = new Map<string, CoreCardRecord>();
  const sortedNuids = Array.from(world.cards.keys()).sort(compareCodeUnit);
  for (const nuid of sortedNuids) {
    const raw = world.cards.get(nuid);
    if (!raw || raw.deleted) continue;
    if (obsCtx) {
      const vis = filterCardForObserver(world, raw, obsCtx, epIdx);
      if (vis) visible.set(vis.nuid, vis);
    } else {
      visible.set(raw.nuid, raw);
    }
  }

  const conflicts: EverydayConflictRecord[] = [];
  const seenIds = new Set<string>();
  const pushConflict = (rec: EverydayConflictRecord): void => {
    if (seenIds.has(rec.conflictId)) return;
    seenIds.add(rec.conflictId);
    conflicts.push(rec);
  };

  // 1. Overlapping commitments on the same ISO date & overlapping time_slot
  const byDate = new Map<string, Array<{ card: CoreCardRecord; field: string; range: [number, number] | null; rawSlot: string }>>();
  for (const nuid of Array.from(visible.keys()).sort(compareCodeUnit)) {
    const card = visible.get(nuid)!;
    const fields = card.fields ?? {};
    const dateField = extractIsoDate(fields.scheduled_date)
      ? 'scheduled_date'
      : extractIsoDate(fields.date)
        ? 'date'
        : null;
    if (dateField) {
      const iso = String(fields[dateField]).trim();
      const rawSlot = typeof fields.time_slot === 'string' ? fields.time_slot.trim() : '';
      const range = parseTimeRangeMinutes(rawSlot);
      if (range) {
        const list = byDate.get(iso) ?? [];
        list.push({ card, field: dateField, range, rawSlot });
        byDate.set(iso, list);
      }
    }

    // 2. Unfulfilled overdue promise
    const tags = new Set((card.tags ?? []).map((t) => String(t).trim().toLowerCase().replace(/^#/, '')));
    const dueIso = extractIsoDate(fields.promise_due_date);
    const status = String(fields.status ?? '').trim().toLowerCase();
    const isClosed = status === 'fulfilled' || status === 'completed' || status === 'cancelled' || status === 'done';
    if ((tags.has('promise') || tags.has('commitment') || typeof fields.promised_to === 'string') && dueIso && !isClosed) {
      if (compareCodeUnit(dueIso, currentDateIso) < 0) {
        const promisedTo = typeof fields.promised_to === 'string' ? fields.promised_to.trim() : 'unspecified';
        pushConflict({
          conflictId: `promise:${card.nuid}:${dueIso}`,
          kind: 'unfulfilled_promise',
          severityMilli: 800,
          cardNuids: [card.nuid],
          sourceSpans: [makeConflictSpan(card, 'promise_due_date', dueIso)],
          summary: `Overdue promise on "${card.title}" due ${dueIso} (to: ${promisedTo}, current: ${currentDateIso}).`,
        });
      }
    }
  }

  for (const iso of Array.from(byDate.keys()).sort(compareCodeUnit)) {
    const items = byDate.get(iso)!;
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        if (!a.range || !b.range) continue;
        const overlaps = a.range[0] < b.range[1] && b.range[0] < a.range[1];
        if (!overlaps) continue;
        const pair = [a.card.nuid, b.card.nuid].sort(compareCodeUnit);
        pushConflict({
          conflictId: `overlap:${iso}:${pair[0]}:${pair[1]}`,
          kind: 'commitment_overlap',
          severityMilli: 900,
          cardNuids: pair,
          sourceSpans: [
            makeConflictSpan(a.card, 'time_slot', `${iso} ${a.rawSlot}`),
            makeConflictSpan(b.card, 'time_slot', `${iso} ${b.rawSlot}`),
          ],
          summary: `Overlapping commitments on ${iso}: "${a.card.title}" (${a.rawSlot}) vs "${b.card.title}" (${b.rawSlot}).`,
        });
      }
    }
  }

  // 3. Conflicting dates across linked cards (or cards sharing commitment_id)
  const getCardDate = (card: CoreCardRecord): { field: string; value: string } | null => {
    const fields = card.fields ?? {};
    for (const field of ['scheduled_date', 'due_date', 'date']) {
      const iso = extractIsoDate(fields[field]);
      if (iso) return { field, value: iso };
    }
    return null;
  };

  for (const link of world.links) {
    if (obsCtx && link.isSecret) continue;
    const src = visible.get(link.sourceNuid);
    const tgt = visible.get(link.targetNuid);
    if (!src || !tgt) continue;
    const d1 = getCardDate(src);
    const d2 = getCardDate(tgt);
    if (!d1 || !d2 || d1.value === d2.value) continue;
    const rel = String(link.relationshipType ?? '').toLowerCase();
    const isSyncRel =
      rel === 'same_event' ||
      rel === 'schedules' ||
      rel === 'contradicts' ||
      rel === 'updates' ||
      (src.fields?.commitment_id && src.fields.commitment_id === tgt.fields?.commitment_id);
    if (!isSyncRel) continue;
    const pair = [src.nuid, tgt.nuid].sort(compareCodeUnit);
    pushConflict({
      conflictId: `date:${pair[0]}:${pair[1]}`,
      kind: 'date_conflict',
      severityMilli: 850,
      cardNuids: pair,
      sourceSpans: [
        makeConflictSpan(src, d1.field, d1.value),
        makeConflictSpan(tgt, d2.field, d2.value),
      ],
      summary: `Conflicting dates between "${src.title}" (${d1.value}) and "${tgt.title}" (${d2.value}).`,
    });
  }

  conflicts.sort((a, b) => compareCodeUnit(a.conflictId, b.conflictId));

  return {
    currentDateIso,
    conflictCount: conflicts.length,
    conflicts,
  };
}

// ── 6D.3 one_arm-Style Real-Life Constraint Facets in GOAP ───────────────────

export const EVERYDAY_CONSTRAINT_FACETS = [
  'only_30_min',
  'car_in_shop',
  'offline',
  'low_energy',
] as const;

export type EverydayConstraintFacet = (typeof EVERYDAY_CONSTRAINT_FACETS)[number];

export interface EverydayConstrainedAction extends ActionDefinition {
  readonly durationMinutes?: number;
  readonly requiresVehicle?: boolean;
  readonly requiresNetwork?: boolean;
  readonly energyCostMilli?: number;
  readonly constraintTags?: readonly string[];
}

export function deriveEverydayActionBlockers(action: EverydayConstrainedAction): string[] {
  const blockers = new Set<string>(action.blockedBy ?? []);
  const tags = new Set((action.constraintTags ?? []).map((t) => t.trim().toLowerCase()));

  if (
    (action.durationMinutes !== undefined && action.durationMinutes > 30) ||
    tags.has('long_errand') ||
    tags.has('deep_work') ||
    tags.has('multi_hour')
  ) {
    blockers.add('only_30_min');
  }
  if (action.requiresVehicle || tags.has('driving') || tags.has('requires_car')) {
    blockers.add('car_in_shop');
  }
  if (
    action.requiresNetwork ||
    tags.has('online') ||
    tags.has('requires_network') ||
    tags.has('cloud_sync')
  ) {
    blockers.add('offline');
  }
  if (
    (action.energyCostMilli !== undefined && action.energyCostMilli > 500) ||
    tags.has('high_energy') ||
    tags.has('heavy_labor') ||
    tags.has('intense_workout')
  ) {
    blockers.add('low_energy');
  }
  return Array.from(blockers).sort(compareCodeUnit);
}

export function pruneEverydayConstrainedActions(
  actions: readonly EverydayConstrainedAction[],
  facts: FactState,
  activeConstraints: readonly EverydayConstraintFacet[] = [],
): {
  readonly allowed: EverydayConstrainedAction[];
  readonly prunedIds: string[];
  readonly prunedReasons: Record<string, string[]>;
} {
  const enriched: EverydayConstrainedAction[] = actions.map((a) => ({
    ...a,
    blockedBy: deriveEverydayActionBlockers(a),
  }));
  const activeSet = new Set<string>(activeConstraints.map((c) => c.toLowerCase()));
  const { allowed, prunedIds } = pruneActionsByBlockers(enriched, facts, activeConstraints);
  const prunedReasons: Record<string, string[]> = Object.create(null);

  for (const act of enriched) {
    if (!prunedIds.includes(act.id)) continue;
    const matched = (act.blockedBy ?? []).filter((b) => activeSet.has(b) || facts[b] === true || facts[b] === 1);
    prunedReasons[act.id] = matched;
  }

  return {
    allowed: allowed as EverydayConstrainedAction[],
    prunedIds,
    prunedReasons,
  };
}

export function planEverydayGoal(options: {
  readonly entityId: string;
  readonly cycle: SimulationCycle;
  readonly facts: FactState;
  readonly goal: GoalDefinition | undefined;
  readonly actions: readonly EverydayConstrainedAction[];
  readonly activeConstraints?: readonly EverydayConstraintFacet[];
  readonly maxExploredStates?: number;
  readonly maxDepth?: number;
}): {
  readonly planResult: PlanResult;
  readonly allowedActionIds: string[];
  readonly prunedIds: string[];
  readonly prunedReasons: Record<string, string[]>;
} {
  const activeConstraints = options.activeConstraints ?? [];
  const pruned = pruneEverydayConstrainedActions(options.actions, options.facts, activeConstraints);
  const planResult = planGoal({
    entityId: options.entityId,
    cycle: options.cycle,
    facts: options.facts,
    goal: options.goal,
    actions: pruned.allowed,
    activeBlockers: activeConstraints,
    maxExploredStates: options.maxExploredStates,
    maxDepth: options.maxDepth,
  });

  return {
    planResult,
    allowedActionIds: pruned.allowed.map((a) => a.id),
    prunedIds: pruned.prunedIds,
    prunedReasons: pruned.prunedReasons,
  };
}

// ── 6D.4 Heimdall Everyday Observer Presets (Zero omniscient Bypass) ──────────

export type EverydayHeimdallPresetId = 'self' | 'household' | 'guest' | 'work';

export interface EverydayHeimdallPreset {
  readonly id: EverydayHeimdallPresetId;
  readonly label: string;
  readonly observerId: string;
  readonly observerRole: ObserverRole;
  readonly omniscient: false;
  readonly allowSelfPrivate: boolean;
  readonly allowedScopeTags: readonly string[];
  readonly lensId: string;
}

export const EVERYDAY_HEIMDALL_PRESETS: Readonly<Record<EverydayHeimdallPresetId, EverydayHeimdallPreset>> = {
  self: {
    id: 'self',
    label: 'Self (Private Owner — No Omniscient Bypass)',
    observerId: 'self:owner',
    observerRole: 'vault-assistant',
    omniscient: false,
    allowSelfPrivate: true,
    allowedScopeTags: ['self', 'personal', 'household', 'household_shared', 'work', 'project', 'public'],
    lensId: 'lens-owner',
  },
  household: {
    id: 'household',
    label: 'Household Member',
    observerId: 'household:member',
    observerRole: 'user',
    omniscient: false,
    allowSelfPrivate: false,
    allowedScopeTags: ['household', 'household_shared', 'public'],
    lensId: 'lens-household',
  },
  work: {
    id: 'work',
    label: 'Work / Collaborator',
    observerId: 'work:collaborator',
    observerRole: 'agent',
    omniscient: false,
    allowSelfPrivate: false,
    allowedScopeTags: ['work', 'project', 'public'],
    lensId: 'lens-work',
  },
  guest: {
    id: 'guest',
    label: 'Guest / External Visitor',
    observerId: 'guest:visitor',
    observerRole: 'external',
    omniscient: false,
    allowSelfPrivate: false,
    allowedScopeTags: ['public'],
    lensId: 'lens-guest',
  },
};

export function getEverydayHeimdallPreset(id: EverydayHeimdallPresetId): EverydayHeimdallPreset {
  const preset = EVERYDAY_HEIMDALL_PRESETS[id];
  return {
    ...preset,
    allowedScopeTags: [...preset.allowedScopeTags],
  };
}

function normalizedCardTags(card: CoreCardRecord): Set<string> {
  return new Set((card.tags ?? []).map((t) => String(t).trim().toLowerCase().replace(/^#/, '')));
}

function stripRestrictedFieldsForPreset(
  card: CoreCardRecord,
  preset: EverydayHeimdallPreset,
): CoreCardRecord {
  const unawareSet = new Set(card.selfUnawareFields ?? []);
  const nextFields: Record<string, unknown> = {};
  for (const key of Object.keys(card.fields ?? {})) {
    if (unawareSet.has(key)) continue;
    const meta = card.fieldMeta?.[key];
    if (meta?.self === 'unaware') continue;
    if (meta?.shadow) continue;
    const vis = meta?.visibility ?? 'public';
    if (vis === 'author-only') continue;
    if (vis === 'hidden' && !preset.allowSelfPrivate) continue;
    nextFields[key] = card.fields[key];
  }
  return {
    ...card,
    fields: nextFields,
  };
}

/**
 * Evaluates fail-closed Box/Lid access for one of the 4 everyday Heimdall presets.
 * Zero `omniscient` bypass: `isolated` cards, `author-only` fields, and `selfUnawareFields`
 * are denied/redacted even for `self`.
 */
export function evaluateEverydayBoxLidAccess(
  world: CoreWorldState,
  card: CoreCardRecord,
  presetId: EverydayHeimdallPresetId,
  opticsInput?: OpticalRefractionInput,
): {
  readonly allowed: boolean;
  readonly reason: string;
  readonly card: CoreCardRecord | null;
  readonly optics?: OpticalRefractionResult;
  readonly opticsFlag?: OpticsBiasFlag;
} {
  const optics = opticsInput ? evaluateOpticalRefraction(opticsInput) : undefined;
  const withOptics = (res: {
    readonly allowed: boolean;
    readonly reason: string;
    readonly card: CoreCardRecord | null;
  }) => (optics ? { ...res, optics, opticsFlag: optics.biasFlag } : res);

  const preset = EVERYDAY_HEIMDALL_PRESETS[presetId];
  if (!preset || card.deleted) {
    return withOptics({ allowed: false, reason: 'missing_or_deleted', card: null });
  }

  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  const tags = normalizedCardTags(card);
  const isSelfPrivate = tags.has('self') || tags.has('personal') || tags.has('private');

  // Hard fail-closed: isolated cards are denied to ALL 4 everyday presets (zero omniscient bypass)
  if (bState === 'isolated') {
    return withOptics({ allowed: false, reason: 'isolated_denied_no_omniscient_bypass', card: null });
  }

  // Author-only cards are denied to all everyday presets (including self)
  if (clearance === 'author-only') {
    return withOptics({ allowed: false, reason: 'author_only_denied', card: null });
  }

  if (bState === 'sealed' || clearance === 'hidden') {
    if (!preset.allowSelfPrivate || !isSelfPrivate) {
      return withOptics({ allowed: false, reason: 'sealed_or_hidden_denied', card: null });
    }
    return withOptics({
      allowed: true,
      reason: 'self_private_allowed_with_redaction',
      card: stripRestrictedFieldsForPreset(card, preset),
    });
  }

  if (presetId === 'guest') {
    if (clearance !== 'public' || isSelfPrivate || tags.has('household') || tags.has('work')) {
      return withOptics({ allowed: false, reason: 'guest_public_only', card: null });
    }
  } else if (presetId === 'household') {
    const isWorkOnly = (tags.has('work') || tags.has('project')) && !tags.has('household_shared') && !tags.has('public');
    if (isSelfPrivate || isWorkOnly) {
      return withOptics({ allowed: false, reason: 'household_scope_denied', card: null });
    }
    if (clearance === 'known-to-related' && !tags.has('household') && !tags.has('household_shared')) {
      return withOptics({ allowed: false, reason: 'household_missing_scope_tag', card: null });
    }
  } else if (presetId === 'work') {
    const isHouseholdOnly = (tags.has('household') || tags.has('household_shared')) && !tags.has('work') && !tags.has('public');
    if (isSelfPrivate || isHouseholdOnly) {
      return withOptics({ allowed: false, reason: 'work_scope_denied', card: null });
    }
    if (clearance === 'known-to-related' && !tags.has('work') && !tags.has('project')) {
      return withOptics({ allowed: false, reason: 'work_missing_scope_tag', card: null });
    }
  }

  const sanitized = stripRestrictedFieldsForPreset(card, preset);
  if (world.links.length > 0 && presetId === 'guest') {
    const coreVis = filterCardForObserver(world, sanitized, {
      observer: preset.observerId,
      role: preset.observerRole,
    });
    if (coreVis) {
      return withOptics({ allowed: true, reason: 'allowed_public', card: stripRestrictedFieldsForPreset(coreVis, preset) });
    }
  }
  return withOptics({ allowed: true, reason: `allowed_${presetId}`, card: sanitized });
}

export function filterWorldForEverydayPreset(
  world: CoreWorldState,
  presetId: EverydayHeimdallPresetId,
): CoreCardRecord[] {
  const out: CoreCardRecord[] = [];
  for (const nuid of Array.from(world.cards.keys()).sort(compareCodeUnit)) {
    const raw = world.cards.get(nuid);
    if (!raw || raw.deleted) continue;
    const verdict = evaluateEverydayBoxLidAccess(world, raw, presetId);
    if (verdict.allowed && verdict.card) {
      out.push(verdict.card);
    }
  }
  return out;
}
