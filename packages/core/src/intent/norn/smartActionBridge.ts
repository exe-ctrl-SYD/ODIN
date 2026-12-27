// @target: /packages/core/src/intent/norn/smartActionBridge.ts [new file] | @lang: typescript | @theory: Unified Capability Envelope, Fail-Closed Safety & Deterministic Dry-Run Preview
// @intent: Thin read-only adapter unifying TagActionBehaviorRegistry, gatherSmartActions, and ActionRegistry behind one ActionSafetyMeta contract with why-blocked receipts and dryRunAction previews.

import { compareCodeUnit } from '../../kernel/fixedMath';
import { filterCardForObserver, type ObserverRole } from '../../knowledge/huginn/chokePoint';
import type { CoreCardRecord, CoreWorldState } from '../../persistence/store';
import type { ActionExecutionContext, ActionExecutionResult, ActionRegistry } from '../../sim/actionRegistry';
import { applyEffects, satisfiesAll, type FactEffect, type FactPredicate, type FactState } from '../../sim/contracts';
import {
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  pruneBlockedTagActions,
  resolveActionSafetyMeta,
  type ActionBlockedReceipt,
  type ActionSafetyMeta,
  type InferredTagMeta,
  type TagActionBehaviorRegistry,
} from '../../tags/tagActionBehaviors';
import { gatherSmartActions, type SmartActionActorState } from './smartActions';
import {
  WAKE_UP_QUEUE_DEFAULT_LIMIT,
  WAKE_UP_QUEUE_MAX_LIMIT,
  clampWakeUpQueueLimit,
  rankAndFilterWakeUpQueue,
  type WakeUpActionQueueItem,
  type WakeUpActionReason,
} from './cardAffordances';

export {
  WAKE_UP_QUEUE_DEFAULT_LIMIT,
  WAKE_UP_QUEUE_MAX_LIMIT,
  clampWakeUpQueueLimit,
  rankAndFilterWakeUpQueue,
  type WakeUpActionQueueItem,
  type WakeUpActionReason,
};

export type UnifiedActionSource = 'tag_behavior' | 'smart_action' | 'action_registry';

export interface ActionDryRunPreview {
  readonly preconditionsMet: boolean;
  readonly before: FactState;
  readonly after: FactState;
  readonly changedFacts: readonly string[];
}

export interface UnifiedSmartActionEntry {
  readonly actionId: string;
  readonly label: string;
  readonly source: UnifiedActionSource;
  readonly domain: string;
  readonly cost: number;
  readonly safety: ActionSafetyMeta;
  readonly available: boolean;
  readonly blockedReasons: readonly string[];
  readonly cardNuid?: string;
  readonly cardTitle?: string;
  readonly dryRunPreview?: ActionDryRunPreview;
}

export interface UnifiedSmartActionEvaluation {
  readonly observer: string;
  readonly role: ObserverRole;
  readonly cardVisible: boolean;
  readonly activePackDigest: string;
  readonly enabledPacks: readonly string[];
  readonly available: readonly UnifiedSmartActionEntry[];
  readonly blocked: readonly ActionBlockedReceipt[];
}

export interface EvaluateUnifiedSmartActionsOptions {
  readonly cardNuid?: string;
  readonly tags?: readonly string[];
  readonly activeBlockers?: readonly string[];
  readonly tagRegistry?: TagActionBehaviorRegistry;
  readonly actionRegistry?: ActionRegistry;
  readonly includeOfficialCatalog?: boolean;
  readonly includeInferredTags?: boolean;
  readonly maxActions?: number;
}

function readInferredTagStrings(card: CoreCardRecord): string[] {
  const raw = card.fields?.inferred_tags;
  if (!raw) return [];
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  }
  const out: string[] = [];
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim());
    } else if (
      item &&
      typeof item === 'object' &&
      (item as Partial<InferredTagMeta>).inferred === true &&
      typeof (item as Partial<InferredTagMeta>).tag === 'string'
    ) {
      out.push((item as InferredTagMeta).tag);
    }
  }
  return out;
}

function recordToPredicates(rec: Readonly<Record<string, boolean | number | string>>): FactPredicate[] {
  const out: FactPredicate[] = [];
  for (const key of Object.keys(rec).sort(compareCodeUnit)) {
    if (!Object.prototype.hasOwnProperty.call(rec, key)) continue;
    const val = rec[key];
    if (val === true) out.push({ fact: key, operator: 'truthy' });
    else if (val === false) out.push({ fact: key, operator: 'falsy' });
    else out.push({ fact: key, operator: 'equals', value: val });
  }
  return out;
}

function recordToEffects(rec: Readonly<Record<string, boolean | number | string>>): FactEffect[] {
  const out: FactEffect[] = [];
  for (const key of Object.keys(rec).sort(compareCodeUnit)) {
    if (!Object.prototype.hasOwnProperty.call(rec, key)) continue;
    out.push({ fact: key, operation: 'set', value: rec[key] });
  }
  return out;
}

/**
 * Computes a deterministic, zero-mutation before/after fact diff preview for confirm-gated actions.
 */
export function computeActionDryRunPreview(
  actionId: string,
  preconditions: readonly FactPredicate[],
  effects: readonly FactEffect[],
  facts: FactState,
  actionRegistry?: ActionRegistry,
): ActionDryRunPreview {
  if (actionRegistry && actionRegistry.getAction(actionId)) {
    const dr = actionRegistry.dryRunAction(actionId, facts);
    const changed = Array.from(
      new Set([...Object.keys(dr.before), ...Object.keys(dr.after)]),
    )
      .filter((k) => dr.before[k] !== dr.after[k])
      .sort(compareCodeUnit);
    return {
      preconditionsMet: dr.preconditionsMet,
      before: dr.before,
      after: dr.after,
      changedFacts: changed,
    };
  }
  const preconditionsMet = satisfiesAll(facts, preconditions);
  const after = preconditionsMet ? applyEffects(facts, effects) : { ...facts };
  const changed = Array.from(
    new Set([...Object.keys(facts), ...Object.keys(after)]),
  )
    .filter((k) => facts[k] !== after[k])
    .sort(compareCodeUnit);
  return {
    preconditionsMet,
    before: { ...facts },
    after,
    changedFacts: changed,
  };
}

function isHiddenCardForNonCreator(
  world: CoreWorldState,
  card: CoreCardRecord,
  actor: SmartActionActorState,
): CoreCardRecord | null {
  if (actor.role === 'creator') return card;
  const effectiveRole: ObserverRole = actor.role ?? 'external';
  const filtered = filterCardForObserver(world, card, {
    observer: actor.actorId,
    role: effectiveRole,
    actingForCreator: false,
  });
  if (!filtered) return null;
  const bState = filtered.boundary?.state ?? 'open';
  const clearance = filtered.boundary?.clearance ?? 'public';
  if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') {
    return null;
  }
  return filtered;
}

/**
 * Unified read-only evaluator bridging:
 *  1) TagActionBehaviorRegistry (active packs + live everyday blockers + why-blocked receipts)
 *  2) gatherSmartActions (12 LoreScript @ACT actions with whisper_secret & hidden fieldMeta gating)
 *  3) ActionRegistry (approval-gated registered actions with dryRunAction previews)
 */
export function evaluateUnifiedSmartActions(
  world: CoreWorldState,
  actor: SmartActionActorState,
  options: EvaluateUnifiedSmartActionsOptions = {},
): UnifiedSmartActionEvaluation {
  // P0 fail-closed: only explicit role === 'creator' grants creator visibility.
  const role: ObserverRole = actor.role ?? 'external';
  const isCreator = role === 'creator';
  const tagRegistry = options.tagRegistry ?? DEFAULT_TAG_BEHAVIOR_REGISTRY;
  const maxActions = Math.max(1, Math.min(128, Math.trunc(options.maxActions ?? 48)));
  const activeBlockers = options.activeBlockers ?? [];
  const includeInferred = options.includeInferredTags !== false;
  const safeActor: SmartActionActorState = { ...actor, role };

  let scopedCard: CoreCardRecord | null = null;
  let cardVisible = true;
  if (options.cardNuid) {
    const raw = world.cards.get(options.cardNuid);
    if (!raw || raw.deleted) {
      cardVisible = false;
    } else {
      scopedCard = isHiddenCardForNonCreator(world, raw, safeActor);
      if (!scopedCard) cardVisible = false;
    }
    if (!cardVisible) {
      return {
        observer: safeActor.actorId,
        role,
        cardVisible: false,
        activePackDigest: tagRegistry.activePackDigest,
        enabledPacks: tagRegistry.enabledPacks,
        available: [],
        blocked: [],
      };
    }
  }

  const available: UnifiedSmartActionEntry[] = [];
  const blocked: ActionBlockedReceipt[] = [];
  const seenKeys = new Set<string>();

  const attachPreviewIfNeeded = (
    actionId: string,
    safety: ActionSafetyMeta,
    preconditions: readonly FactPredicate[],
    effects: readonly FactEffect[],
  ): ActionDryRunPreview | undefined => {
    if (safety.riskTier !== 'confirm_required' && safety.riskTier !== 'privacy_restricted') {
      return undefined;
    }
    return computeActionDryRunPreview(actionId, preconditions, effects, safeActor.facts, options.actionRegistry);
  };

  // 1. Tag Behavior Tree Actions
  const tagPool: string[] = [];
  if (options.tags) tagPool.push(...options.tags);
  if (scopedCard) {
    tagPool.push(...(scopedCard.tags ?? []));
    if (includeInferred) tagPool.push(...readInferredTagStrings(scopedCard));
  }
  const allTagActions = tagRegistry.collectActionsForTags(tagPool);
  const prunedTagRes = activeBlockers.length > 0
    ? pruneBlockedTagActions(allTagActions, activeBlockers)
    : { allowed: allTagActions, pruned: [] };

  for (const pruned of prunedTagRes.pruned) {
    const safety = resolveActionSafetyMeta({
      safety: pruned.action.safety,
      effects: pruned.action.effects,
    });
    if (!isCreator && safety.privacyBoundary === 'sealed') continue;
    blocked.push({
      actionId: pruned.action.actionId,
      label: pruned.action.label,
      source: 'tag_behavior',
      blockedBy: [...pruned.blockedBy].sort(compareCodeUnit),
      missingFacts: [],
      reason: `blocked_by:${pruned.blockedBy.join(',')}`,
      ...(safety.packId ? { packId: safety.packId } : {}),
    });
  }

  for (const spec of prunedTagRes.allowed) {
    const safety = resolveActionSafetyMeta({
      safety: spec.safety,
      effects: spec.effects,
    });
    if (!isCreator && safety.privacyBoundary === 'sealed') continue;
    const preds = recordToPredicates(spec.preconditions);
    const effs = recordToEffects(spec.effects);
    const missingFacts = preds
      .filter((p) => !satisfiesAll(safeActor.facts, [p]))
      .map((p) => p.fact)
      .sort(compareCodeUnit);
    if (missingFacts.length > 0) {
      blocked.push({
        actionId: spec.actionId,
        label: spec.label,
        source: 'tag_behavior',
        blockedBy: [],
        missingFacts,
        reason: `missing_fact:${missingFacts.join(',')}`,
        ...(safety.packId ? { packId: safety.packId } : {}),
      });
      continue;
    }
    const dedupeKey = `tag:${spec.actionId}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    const preview = attachPreviewIfNeeded(spec.actionId, safety, preds, effs);
    available.push({
      actionId: spec.actionId,
      label: spec.label,
      source: 'tag_behavior',
      domain: spec.category,
      cost: Math.max(0, spec.cost),
      safety,
      available: true,
      blockedReasons: [],
      ...(scopedCard ? { cardNuid: scopedCard.nuid, cardTitle: scopedCard.title } : {}),
      ...(preview ? { dryRunPreview: preview } : {}),
    });
  }

  // 2. Official & Card-Carried LoreScript Smart Actions (preserves whisper_secret & hidden fieldMeta gating)
  const scopedCardHasUnknownHiddenField = Boolean(
    !isCreator &&
      scopedCard?.fieldMeta &&
      Object.entries(scopedCard.fieldMeta).some(([fKey, meta]) => {
        if (!meta || (meta.visibility !== 'hidden' && meta.visibility !== 'author-only')) return false;
        return !(
          safeActor.knownTopics?.has(fKey) ||
          safeActor.knownSecrets?.has(fKey) ||
          safeActor.facts[`knows_${fKey}`] === true ||
          safeActor.facts.actor_knows_secret === true
        );
      }),
  );
  const gathered = gatherSmartActions(world, safeActor, {
    includeOfficialCatalog: options.includeOfficialCatalog !== false,
  });
  for (const act of gathered) {
    if (scopedCard && act.cardNuid && act.cardNuid !== scopedCard.nuid) continue;
    if (scopedCardHasUnknownHiddenField && (act.id === 'ask_about' || act.id === 'whisper_secret')) continue;
    const safety = resolveActionSafetyMeta({
      safety: {
        ...(act.riskTier ? { riskTier: act.riskTier } : {}),
        ...(act.requiresConfirm !== undefined ? { requiresConfirm: act.requiresConfirm } : {}),
        ...(act.privacyBoundary ? { privacyBoundary: act.privacyBoundary } : {}),
      },
      effects: act.effects,
      privacyBoundary: act.visibility === 'hidden' ? 'private' : 'public',
    });
    if (!isCreator && safety.privacyBoundary === 'sealed') continue;
    const missingFacts = act.preconditions
      .filter((p) => !satisfiesAll(safeActor.facts, [p]))
      .map((p) => p.fact)
      .sort(compareCodeUnit);
    if (missingFacts.length > 0) {
      blocked.push({
        actionId: act.id,
        label: act.name,
        source: 'smart_action',
        blockedBy: [],
        missingFacts,
        reason: `missing_fact:${missingFacts.join(',')}`,
      });
      continue;
    }
    const dedupeKey = `sa:${act.id}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    const preview = attachPreviewIfNeeded(act.id, safety, act.preconditions, act.effects);
    available.push({
      actionId: act.id,
      label: act.name,
      source: 'smart_action',
      domain: act.domain,
      cost: Math.max(0, act.cost),
      safety,
      available: true,
      blockedReasons: [],
      ...(act.cardNuid ? { cardNuid: act.cardNuid } : {}),
      ...(act.cardTitle ? { cardTitle: act.cardTitle } : {}),
      ...(preview ? { dryRunPreview: preview } : {}),
    });
  }

  // 3. ActionRegistry (approval-gated registered actions)
  if (options.actionRegistry) {
    for (const rec of options.actionRegistry.listActions()) {
      if (rec.sourceCardNuid) {
        if (scopedCard && rec.sourceCardNuid !== scopedCard.nuid) continue;
        const srcCard = world.cards.get(rec.sourceCardNuid);
        if (!srcCard || srcCard.deleted) continue;
        if (!isHiddenCardForNonCreator(world, srcCard, safeActor)) continue;
      } else if (scopedCard) {
        continue;
      }
      const safety = resolveActionSafetyMeta({
        safety: {
          ...(rec.riskTier ? { riskTier: rec.riskTier } : {}),
          ...(rec.requiresConfirm !== undefined ? { requiresConfirm: rec.requiresConfirm } : {}),
          ...(rec.privacyBoundary ? { privacyBoundary: rec.privacyBoundary } : {}),
        },
        effects: rec.effects,
      });
      if (!isCreator && safety.privacyBoundary === 'sealed') continue;
      if (rec.status !== 'approved') {
        blocked.push({
          actionId: rec.id,
          label: rec.name,
          source: 'action_registry',
          blockedBy: [`status:${rec.status}`],
          missingFacts: [],
          reason: `action_not_approved:${rec.status}`,
        });
        continue;
      }
      const missingFacts = rec.preconditions
        .filter((p) => !satisfiesAll(safeActor.facts, [p]))
        .map((p) => p.fact)
        .sort(compareCodeUnit);
      if (missingFacts.length > 0) {
        blocked.push({
          actionId: rec.id,
          label: rec.name,
          source: 'action_registry',
          blockedBy: [],
          missingFacts,
          reason: `missing_fact:${missingFacts.join(',')}`,
        });
        continue;
      }
      const dedupeKey = `reg:${rec.id}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      const preview = attachPreviewIfNeeded(rec.id, safety, rec.preconditions, rec.effects);
      available.push({
        actionId: rec.id,
        label: rec.name,
        source: 'action_registry',
        domain: rec.domain,
        cost: Math.max(0, rec.cost),
        safety,
        available: true,
        blockedReasons: [],
        ...(rec.sourceCardNuid ? { cardNuid: rec.sourceCardNuid } : {}),
        ...(preview ? { dryRunPreview: preview } : {}),
      });
    }
  }

  available.sort((a, b) => a.cost - b.cost || compareCodeUnit(a.actionId, b.actionId));
  blocked.sort((a, b) => compareCodeUnit(a.actionId, b.actionId) || compareCodeUnit(a.reason, b.reason));

  return {
    observer: safeActor.actorId,
    role,
    cardVisible: true,
    activePackDigest: tagRegistry.activePackDigest,
    enabledPacks: tagRegistry.enabledPacks,
    available: available.slice(0, maxActions),
    blocked: blocked.slice(0, maxActions),
  };
}

/**
 * Single mutating execution gate routing through ActionRegistry.executeAction,
 * enforcing `status === 'approved'` and explicit confirmation for confirm-gated actions.
 */
export function executeUnifiedSmartAction(
  actionRegistry: ActionRegistry,
  actionId: string,
  ctx: ActionExecutionContext,
  safetyMeta?: ActionSafetyMeta,
): ActionExecutionResult {
  const rec = actionRegistry.getAction(actionId);
  const resolved = resolveActionSafetyMeta({
    safety: safetyMeta ?? {
      ...(rec?.riskTier ? { riskTier: rec.riskTier } : {}),
      ...(rec?.requiresConfirm !== undefined ? { requiresConfirm: rec.requiresConfirm } : {}),
      ...(rec?.privacyBoundary ? { privacyBoundary: rec.privacyBoundary } : {}),
    },
    effects: rec?.effects,
  });
  if (resolved.requiresConfirm && !ctx.permission?.granted) {
    return {
      ok: false,
      actionId,
      refused: true,
      reason: 'confirm_required',
      before: ctx.facts,
      after: ctx.facts,
    };
  }
  return actionRegistry.executeAction(actionId, ctx);
}

export interface BuildWakeUpActionQueueOptions {
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly settledTbdNuids?: ReadonlySet<string> | readonly string[];
  readonly contradictionNuids?: ReadonlySet<string> | readonly string[];
  readonly pendingProposals?: ReadonlyArray<{
    readonly id: string;
    readonly job: string;
    readonly targetNuid?: string;
    readonly summary?: string;
    readonly blockedByImmune?: boolean;
    readonly detail?: Record<string, unknown>;
  }>;
  readonly limit?: number;
}

const WAKE_UP_TAG_SPECS: ReadonlyArray<{
  readonly tag: string;
  readonly reason: WakeUpActionReason;
  readonly priorityMilli: number;
  readonly actionId: string;
  readonly label: string;
}> = [
  {
    tag: '#contradiction_detected',
    reason: 'contradiction_detected',
    priorityMilli: 950,
    actionId: '@ACT:resolve_contradiction',
    label: 'Resolve Contradiction',
  },
  {
    tag: '#needs_review',
    reason: 'needs_review',
    priorityMilli: 750,
    actionId: '@ACT:review_flagged_node',
    label: 'Review Flagged Node',
  },
  {
    tag: '#stale_claim',
    reason: 'stale_claim',
    priorityMilli: 600,
    actionId: '@ACT:refresh_stale_claim',
    label: 'Refresh Stale Claim',
  },
];

function collectCardAllTagStrings(card: CoreCardRecord): Set<string> {
  const tags = new Set<string>();
  for (const t of card.tags ?? []) {
    const clean = String(t ?? '').trim().toLowerCase();
    if (clean) tags.add(clean.startsWith('#') ? clean : `#${clean}`);
  }
  for (const t of readInferredTagStrings(card)) {
    const clean = String(t ?? '').trim().toLowerCase();
    if (clean) tags.add(clean.startsWith('#') ? clean : `#${clean}`);
  }
  return tags;
}

function cardPrivacyBoundaryForWakeUp(card: CoreCardRecord): 'public' | 'private' | 'sealed' {
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') {
    return 'sealed';
  }
  const hasSealedTag = (card.tags ?? []).some((t) => {
    const low = String(t ?? '').trim().toLowerCase();
    return low === '#leakage_risk' || low === '#redacted_vault' || low === 'sealed' || low === '#sealed';
  });
  if (hasSealedTag) return 'sealed';
  if (clearance === 'hidden' || clearance === 'known-to-related') return 'private';
  return 'public';
}

/**
 * Builds the deterministic, Heimdall-filtered wake-up smart-action queue from world state and
 * Sleep proposals. Priority order (integer milli + `compareCodeUnit(cardNuid)` tie-break):
 * `#contradiction_detected` (950) -> settled `[TBD]` (850) -> `#needs_review` (750) -> `#stale_claim` (600).
 */
export function buildWakeUpActionQueueFromWorld(
  world: CoreWorldState,
  options: BuildWakeUpActionQueueOptions = {},
): WakeUpActionQueueItem[] {
  const settledSet = new Set<string>(
    options.settledTbdNuids ? Array.from(options.settledTbdNuids) : [],
  );
  const contradictionSet = new Set<string>(
    options.contradictionNuids ? Array.from(options.contradictionNuids) : [],
  );
  const stagedTagsByNuid = new Map<string, Set<string>>();
  for (const prop of options.pendingProposals ?? []) {
    if (!prop || prop.blockedByImmune || !prop.targetNuid) continue;
    if (prop.job === 'discover_and_settle_tbd') {
      settledSet.add(prop.targetNuid);
    }
    if (prop.id.startsWith('autotag:') && Array.isArray(prop.detail?.added)) {
      let bucket = stagedTagsByNuid.get(prop.targetNuid);
      if (!bucket) {
        bucket = new Set<string>();
        stagedTagsByNuid.set(prop.targetNuid, bucket);
      }
      for (const rawTag of prop.detail.added as unknown[]) {
        const clean = String(rawTag ?? '').trim().toLowerCase();
        if (clean) bucket.add(clean.startsWith('#') ? clean : `#${clean}`);
      }
    }
  }

  const cards = Array.from(world.cards.values())
    .filter((c) => c && !c.deleted)
    .sort((a, b) => compareCodeUnit(a.nuid, b.nuid));

  const candidates: WakeUpActionQueueItem[] = [];
  for (const card of cards) {
    const tagSet = collectCardAllTagStrings(card);
    const stagedForCard = stagedTagsByNuid.get(card.nuid);
    if (stagedForCard) {
      for (const st of stagedForCard) tagSet.add(st);
    }
    const privacyBoundary = cardPrivacyBoundaryForWakeUp(card);
    const statusLow = String(card.fields?.status ?? '').trim().toLowerCase();
    const isContradicted =
      tagSet.has('#contradiction_detected') ||
      contradictionSet.has(card.nuid) ||
      statusLow === 'disputed' ||
      String(card.fields?.contradiction_flag ?? '').trim().toLowerCase() === 'true';

    if (isContradicted) {
      const spec = WAKE_UP_TAG_SPECS[0];
      candidates.push({
        id: `wakeup:${card.nuid}:contradiction_detected`,
        cardNuid: card.nuid,
        cardTitle: card.title,
        reason: spec.reason,
        triggerTag: spec.tag,
        priorityMilli: spec.priorityMilli,
        actionId: spec.actionId,
        label: spec.label,
        summary: `Resolve contradiction on "${card.title}"`,
        privacyBoundary,
      });
    }

    if (settledSet.has(card.nuid)) {
      candidates.push({
        id: `wakeup:${card.nuid}:tbd_settled`,
        cardNuid: card.nuid,
        cardTitle: card.title,
        reason: 'tbd_settled',
        triggerTag: '#tbd_settled',
        priorityMilli: 850,
        actionId: '@ACT:review_settled_tbd',
        label: 'Review Settled [TBD]',
        summary: `Review settled [TBD] on "${card.title}"`,
        privacyBoundary,
      });
    }

    for (let i = 1; i < WAKE_UP_TAG_SPECS.length; i += 1) {
      const spec = WAKE_UP_TAG_SPECS[i];
      if (!tagSet.has(spec.tag)) continue;
      candidates.push({
        id: `wakeup:${card.nuid}:${spec.reason}`,
        cardNuid: card.nuid,
        cardTitle: card.title,
        reason: spec.reason,
        triggerTag: spec.tag,
        priorityMilli: spec.priorityMilli,
        actionId: spec.actionId,
        label: spec.label,
        summary: `${spec.label}: "${card.title}"`,
        privacyBoundary,
      });
    }
  }

  return rankAndFilterWakeUpQueue(candidates, {
    world,
    observer: options.observer,
    role: options.role,
    limit: options.limit,
  });
}
