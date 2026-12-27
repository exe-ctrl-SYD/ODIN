// @target: /packages/core/src/intent/norn/cardAffordances.ts [new file] | @lang: typescript | @theory: Ecological Psychology & GOAP Affordances
// @intent: Advertise real vault cards as Sims-style SmartObjectAffordances derived from gaps, aliases, source spans, and merge candidates without VTT defaults.

import { entityIdentityKey } from '../../cognition/nameFold';
import { compareCodeUnit } from '../../kernel/fixedMath';
import {
  scanUnlinkedCardMentions,
  type MissingTemplateFieldGap,
  type UnlinkedMentionGap,
} from '../../knowledge/huginn/epistemicGapScanner';
import { isSystemProtectedCard } from '../../knowledge/huginn/systemBoundaryGuard';
import { filterCardForObserver, type ObserverRole } from '../../knowledge/huginn/chokePoint';
import type { CoreCardRecord, CoreWorldState } from '../../persistence/store';
import {
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  pruneBlockedTagActions,
  resolveActionSafetyMeta,
  type ActionBlockedReceipt,
  type ActionSafetyMeta,
  type InferredTagMeta,
  type TagActionBehaviorRegistry,
} from '../../tags/tagActionBehaviors';
import {
  SmartObjectAffordanceRegistry,
  type SmartObjectAffordance,
} from './nornEngine';

export type CardAffordanceKind =
  | 'ask_missing_field'
  | 'propose_link'
  | 'open_source_span'
  | 'merge_candidate_review'
  | 'tag_dynamic_action'
  | 'link_relation_affordance';

export interface CardAffordanceDescriptor extends SmartObjectAffordance {
  kind: CardAffordanceKind;
  fieldKey?: string;
  fieldLabel?: string;
  targetRef?: string;
  sourceDoc?: string;
  spanStart?: number;
  spanEnd?: number;
  mergeCandidate?: string;
  aliasSurface?: string;
  actionId?: string;
  relationshipType?: string;
  linkedNuid?: string;
  safety?: ActionSafetyMeta;
}

export interface VaultCardAffordancesInput {
  missingTemplateFields?: readonly MissingTemplateFieldGap[];
  unlinkedMentions?: readonly UnlinkedMentionGap[];
  stagedWhisperIds?: ReadonlySet<string>;
  observer?: string;
  role?: ObserverRole;
  maxAffordances?: number;
  maxPerCard?: number;
  activeBlockers?: readonly string[];
  tagRegistry?: TagActionBehaviorRegistry;
  includeInferredTags?: boolean;
}

export interface VaultCardAffordanceBundle {
  registry: SmartObjectAffordanceRegistry;
  affordances: CardAffordanceDescriptor[];
  byId: Map<string, CardAffordanceDescriptor>;
  whyBlocked: ActionBlockedReceipt[];
}

function slugifyAffordancePart(raw: string, maxLen = 28): string {
  const lower = String(raw ?? '').trim().toLowerCase();
  let out = '';
  let prevUnderscore = false;
  for (let i = 0; i < lower.length && out.length < maxLen; i += 1) {
    const code = lower.charCodeAt(i);
    const isAlnum = (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
    if (isAlnum) {
      out += lower[i];
      prevUnderscore = false;
    } else if (!prevUnderscore && out.length > 0) {
      out += '_';
      prevUnderscore = true;
    }
  }
  while (out.endsWith('_')) out = out.slice(0, -1);
  return out || 'item';
}

function slugifyUnlinkedToken(raw: string): string {
  const lower = String(raw ?? '').trim().toLowerCase();
  let out = '';
  let prevDash = false;
  for (let i = 0; i < lower.length && out.length < 48; i += 1) {
    const code = lower.charCodeAt(i);
    const isAlnum = (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
    if (isAlnum) {
      out += lower[i];
      prevDash = false;
    } else if (!prevDash && out.length > 0) {
      out += '-';
      prevDash = true;
    }
  }
  while (out.endsWith('-')) out = out.slice(0, -1);
  return out || 'ref';
}

function isSmartObjectEligibleCard(card: CoreCardRecord | undefined): card is CoreCardRecord {
  if (!card || card.deleted) return false;
  if (isSystemProtectedCard(card)) return false;
  if ((card.tags ?? []).some((t) => String(t).toLowerCase() === 'cold-storage')) return false;
  const st = String(card.fields?.status ?? '').trim().toLowerCase();
  if (st === 'cold' || st === 'cold-storage') return false;
  if (card.fields?.cold_storage === 'true' || card.fields?.cold_storage === true) return false;
  return true;
}

function isExplicitTbdValue(val: unknown): string | null {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    const obj = val as { kind?: unknown; question?: unknown };
    if (obj.kind === 'tbd') {
      return typeof obj.question === 'string' && obj.question.trim() ? obj.question.trim() : '';
    }
    return null;
  }
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  const m = /^\[(?:TBD|To Be Determined)(?::([^\]]*))?\]\.?$/i.exec(trimmed);
  if (m) return (m[1] ?? '').trim();
  if (/^TBD$/i.test(trimmed)) return '';
  return null;
}

function splitPipeTokens(raw: unknown): string[] {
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

function cleanMergeCandidateName(raw: string): string {
  const paren = raw.indexOf('(');
  return (paren >= 0 ? raw.slice(0, paren) : raw).trim();
}

function isWhisperBlocked(
  wid: string,
  world: CoreWorldState,
  stagedWhisperIds?: ReadonlySet<string>,
): boolean {
  if (world.whispers.has(wid)) return true;
  if (stagedWhisperIds?.has(wid)) return true;
  return false;
}

function readStagedInferredTagNames(card: CoreCardRecord): string[] {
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

function isCardBoundaryHiddenFromNonCreator(card: CoreCardRecord): boolean {
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  return bState === 'sealed' || bState === 'isolated' || clearance === 'author-only';
}

function selectBalancedCardAffordances(
  candidates: readonly CardAffordanceDescriptor[],
  maxPerCard: number,
): CardAffordanceDescriptor[] {
  if (candidates.length <= maxPerCard) {
    return [...candidates].sort((a, b) => a.cost - b.cost || compareCodeUnit(a.id, b.id));
  }
  const picked: CardAffordanceDescriptor[] = [];
  const pickedIds = new Set<string>();
  const reserveFirst = (kind: CardAffordanceKind): void => {
    if (picked.length >= maxPerCard) return;
    const match = candidates
      .filter((c) => c.kind === kind && !pickedIds.has(c.id))
      .sort((a, b) => a.cost - b.cost || compareCodeUnit(a.id, b.id))[0];
    if (match) {
      picked.push(match);
      pickedIds.add(match.id);
    }
  };

  // Deterministic slot floors: never let tag actions crowd out missing-field, link, or provenance actions.
  reserveFirst('ask_missing_field');
  reserveFirst('link_relation_affordance');
  reserveFirst('propose_link');
  reserveFirst('open_source_span');
  reserveFirst('merge_candidate_review');

  const remaining = candidates
    .filter((c) => !pickedIds.has(c.id))
    .sort((a, b) => a.cost - b.cost || compareCodeUnit(a.id, b.id));
  for (const item of remaining) {
    if (picked.length >= maxPerCard) break;
    picked.push(item);
    pickedIds.add(item.id);
  }
  return picked;
}

export function collectCardAffordancesForCard(
  card: CoreCardRecord,
  context: {
    world: CoreWorldState;
    missingTemplateFields?: readonly MissingTemplateFieldGap[];
    unlinkedMentions?: readonly UnlinkedMentionGap[];
    aliasMergeHintsByNuid?: ReadonlyMap<string, readonly string[]>;
    stagedWhisperIds?: ReadonlySet<string>;
    observer?: string;
    role?: ObserverRole;
    maxPerCard?: number;
    activeBlockers?: readonly string[];
    tagRegistry?: TagActionBehaviorRegistry;
    includeInferredTags?: boolean;
    whyBlockedOut?: ActionBlockedReceipt[];
  },
): CardAffordanceDescriptor[] {
  if (!isSmartObjectEligibleCard(card)) return [];
  const { world, stagedWhisperIds } = context;
  const maxPerCard = Math.max(1, Math.min(12, Math.trunc(context.maxPerCard ?? 6)));
  // P0 fail-closed: only an explicit role === 'creator' receives creator visibility.
  const isCreator = context.role === 'creator';
  if (!isCreator && isCardBoundaryHiddenFromNonCreator(card)) {
    return [];
  }
  const cardSlug = slugifyAffordancePart(card.title, 20);
  const candidates: CardAffordanceDescriptor[] = [];
  const seenIds = new Set<string>();

  const pushUnique = (desc: CardAffordanceDescriptor): void => {
    if (seenIds.has(desc.id)) return;
    seenIds.add(desc.id);
    candidates.push(desc);
  };

  // 1. ask_missing_field (from scanner gaps OR explicit [TBD] fields)
  let addedFieldAffordance = false;
  for (const gap of context.missingTemplateFields ?? []) {
    if (gap.cardNuid !== card.nuid) continue;
    const wid = `whisper:sig:${card.nuid}:${gap.fieldKey}`;
    if (isWhisperBlocked(wid, world, stagedWhisperIds)) continue;
    const fieldLabel = gap.fieldLabel || gap.fieldKey;
    pushUnique({
      id: `ask_missing_field_${cardSlug}_${slugifyAffordancePart(gap.fieldKey, 18)}`,
      kind: 'ask_missing_field',
      objectNuid: card.nuid,
      objectTitle: card.title,
      affordanceTag: '#learn',
      label: `Ask Missing Field \x22${fieldLabel}\x22 on ${card.title}`,
      cost: 1.1,
      preconditions: [{ fact: 'missing_fields_present', operator: 'truthy' }],
      effects: [
        { fact: 'card_field_question_staged', operation: 'set', value: true },
        { fact: 'learning_step_staged', operation: 'set', value: true },
      ],
      loreScriptVerb: 'asks_missing_field_on',
      fieldKey: gap.fieldKey,
      fieldLabel,
    });
    addedFieldAffordance = true;
    break;
  }

  if (!addedFieldAffordance) {
    const fields = card.fields ?? {};
    for (const fKey of Object.keys(fields)) {
      if (!Object.prototype.hasOwnProperty.call(fields, fKey)) continue;
      if (isExplicitTbdValue(fields[fKey]) === null) continue;
      const wid = `whisper:tbd:${card.nuid}:${fKey}`;
      if (isWhisperBlocked(wid, world, stagedWhisperIds)) continue;
      pushUnique({
        id: `ask_missing_field_${cardSlug}_${slugifyAffordancePart(fKey, 18)}`,
        kind: 'ask_missing_field',
        objectNuid: card.nuid,
        objectTitle: card.title,
        affordanceTag: '#learn',
        label: `Ask Missing Field \x22${fKey}\x22 on ${card.title}`,
        cost: 1.1,
        preconditions: [{ fact: 'missing_fields_present', operator: 'truthy' }],
        effects: [
          { fact: 'card_field_question_staged', operation: 'set', value: true },
          { fact: 'learning_step_staged', operation: 'set', value: true },
        ],
        loreScriptVerb: 'asks_missing_field_on',
        fieldKey: fKey,
        fieldLabel: fKey,
      });
      break;
    }
  }

  // 2. propose_link (from scanner unlinked mentions on this card)
  for (const gap of context.unlinkedMentions ?? []) {
    if (gap.sourceNuid !== card.nuid) continue;
    const wid = `whisper:unlinked:${slugifyUnlinkedToken(gap.targetRef)}`;
    if (isWhisperBlocked(wid, world, stagedWhisperIds)) continue;
    pushUnique({
      id: `propose_link_${cardSlug}_${slugifyAffordancePart(gap.targetRef, 18)}`,
      kind: 'propose_link',
      objectNuid: card.nuid,
      objectTitle: card.title,
      affordanceTag: '#learn',
      label: `Propose Link [[${gap.targetRef}]] on ${card.title}`,
      cost: 1.1,
      preconditions: [{ fact: 'unlinked_mentions_present', operator: 'truthy' }],
      effects: [
        { fact: 'card_link_proposal_staged', operation: 'set', value: true },
        { fact: 'learning_step_staged', operation: 'set', value: true },
      ],
      loreScriptVerb: 'proposes_link_on',
      targetRef: gap.targetRef,
    });
    break;
  }

  // 3. merge_candidate_review (from fields.merge_candidates or colliding aliases)
  const rawMergeCands = splitPipeTokens(card.fields?.merge_candidates);
  const aliasHints = context.aliasMergeHintsByNuid?.get(card.nuid) ?? [];
  let addedMerge = false;
  for (const rawCand of rawMergeCands) {
    const cleanCand = cleanMergeCandidateName(rawCand);
    if (!cleanCand) continue;
    const wid = `whisper:merge:${card.nuid}:${slugifyUnlinkedToken(cleanCand)}`;
    if (isWhisperBlocked(wid, world, stagedWhisperIds)) continue;
    pushUnique({
      id: `merge_candidate_review_${cardSlug}_${slugifyAffordancePart(cleanCand, 18)}`,
      kind: 'merge_candidate_review',
      objectNuid: card.nuid,
      objectTitle: card.title,
      affordanceTag: '#learn',
      label: `Review Merge Candidate \x22${cleanCand}\x22 on ${card.title}`,
      cost: 1.1,
      preconditions: [],
      effects: [
        { fact: 'card_merge_review_staged', operation: 'set', value: true },
        { fact: 'learning_step_staged', operation: 'set', value: true },
      ],
      loreScriptVerb: 'reviews_merge_candidate_on',
      mergeCandidate: cleanCand,
    });
    addedMerge = true;
    break;
  }
  if (!addedMerge && aliasHints.length > 0) {
    const aliasSurface = aliasHints[0];
    const wid = `whisper:merge:${card.nuid}:${slugifyUnlinkedToken(aliasSurface)}`;
    if (!isWhisperBlocked(wid, world, stagedWhisperIds)) {
      pushUnique({
        id: `merge_candidate_review_${cardSlug}_${slugifyAffordancePart(aliasSurface, 18)}`,
        kind: 'merge_candidate_review',
        objectNuid: card.nuid,
        objectTitle: card.title,
        affordanceTag: '#learn',
        label: `Review Alias Overlap \x22${aliasSurface}\x22 on ${card.title}`,
        cost: 1.1,
        preconditions: [],
        effects: [
          { fact: 'card_merge_review_staged', operation: 'set', value: true },
          { fact: 'learning_step_staged', operation: 'set', value: true },
        ],
        loreScriptVerb: 'reviews_merge_candidate_on',
        mergeCandidate: aliasSurface,
        aliasSurface,
      });
    }
  }

  // 4. open_source_span (when card retains source span provenance)
  const sourceDoc = String(card.fields?.source_doc ?? '').trim();
  const spanStart = Number(card.fields?.source_start ?? -1);
  const spanEnd = Number(card.fields?.source_end ?? -1);
  if (
    sourceDoc &&
    Number.isFinite(spanStart) &&
    Number.isFinite(spanEnd) &&
    spanStart >= 0 &&
    spanEnd > spanStart
  ) {
    const startInt = Math.trunc(spanStart);
    const endInt = Math.trunc(spanEnd);
    const wid = `whisper:span:${card.nuid}:${startInt}_${endInt}`;
    if (!isWhisperBlocked(wid, world, stagedWhisperIds)) {
      pushUnique({
        id: `open_source_span_${cardSlug}_${startInt}_${endInt}`,
        kind: 'open_source_span',
        objectNuid: card.nuid,
        objectTitle: card.title,
        affordanceTag: '#learn',
        label: `Open Source Span (${sourceDoc} [${startInt}..${endInt}]) on ${card.title}`,
        cost: 1.2,
        preconditions: [],
        effects: [
          { fact: 'card_source_span_opened', operation: 'set', value: true },
          { fact: 'source_read_requested', operation: 'set', value: true },
        ],
        loreScriptVerb: 'opens_source_span_on',
        sourceDoc,
        spanStart: startInt,
        spanEnd: endInt,
      });
    }
  }

  // 5. tag_dynamic_action (dynamic actions & behavior trees attached to the card's tags + staged inferred tags)
  const tagRegistry = context.tagRegistry ?? DEFAULT_TAG_BEHAVIOR_REGISTRY;
  const includeInferred = context.includeInferredTags !== false;
  const effectiveTags = includeInferred
    ? [...(card.tags ?? []), ...readStagedInferredTagNames(card)]
    : [...(card.tags ?? [])];
  const allTagActions = tagRegistry.collectActionsForTags(effectiveTags);
  const activeBlockers = context.activeBlockers ?? [];
  const prunedTagResult = activeBlockers.length > 0
    ? pruneBlockedTagActions(allTagActions, activeBlockers)
    : { allowed: allTagActions, pruned: [] };

  if (context.whyBlockedOut && prunedTagResult.pruned.length > 0) {
    for (const p of prunedTagResult.pruned) {
      const safety = resolveActionSafetyMeta({
        safety: p.action.safety,
        effects: p.action.effects,
      });
      if (!isCreator && safety.privacyBoundary === 'sealed') continue;
      context.whyBlockedOut.push({
        actionId: p.action.actionId,
        label: p.action.label,
        source: 'card_affordance',
        blockedBy: [...p.blockedBy].sort(compareCodeUnit),
        missingFacts: [],
        reason: `blocked_by:${p.blockedBy.join(',')}`,
        ...(safety.packId ? { packId: safety.packId } : {}),
      });
    }
  }

  for (const spec of prunedTagResult.allowed) {
    const safety = resolveActionSafetyMeta({
      safety: spec.safety,
      effects: spec.effects,
    });
    if (!isCreator && safety.privacyBoundary === 'sealed') continue;
    const actSlug = slugifyAffordancePart(spec.actionId.replace(/^@ACT:/i, ''), 24);
    pushUnique({
      id: `tag_act_${cardSlug}_${actSlug}`,
      kind: 'tag_dynamic_action',
      objectNuid: card.nuid,
      objectTitle: card.title,
      affordanceTag: '#tag_action',
      label: `${spec.label} on ${card.title}`,
      cost: Math.max(1, spec.cost),
      preconditions: Object.keys(spec.preconditions).map((k) => ({ fact: k, operator: 'truthy' as const })),
      effects: Object.entries(spec.effects).map(([k, v]) => ({ fact: k, operation: 'set' as const, value: v })),
      loreScriptVerb: spec.actionId.replace(/^@ACT:/i, ''),
      actionId: spec.actionId,
      safety,
    });
  }

  // 6. link_relation_affordance (smart-object actions derived from world.links, Huginn-filtered)
  const classifyRelAffordance = (relLow: string): { tag: string; verb: string; prefix: string } | null => {
    if (['made_of', 'crafted_from', 'forged_from', 'built_from', 'composed_of', 'consists_of', 'part_of'].includes(relLow)) {
      return { tag: '#composition', verb: 'inspect_material_composition', prefix: 'Inspect Composition' };
    }
    if (['worn_on', 'worn_over', 'equipped_on', 'protects', 'shields', 'guards', 'defends'].includes(relLow)) {
      return { tag: '#protection', verb: 'equip_or_protect', prefix: 'Equip / Protect' };
    }
    if (['powered_by', 'fueled_by', 'requires', 'depends_on'].includes(relLow)) {
      return { tag: '#dependency', verb: 'verify_power_dependency', prefix: 'Verify Dependency' };
    }
    if (['located_in', 'stored_in', 'housed_in', 'contains'].includes(relLow)) {
      return { tag: '#spatial', verb: 'locate_or_retrieve', prefix: 'Locate / Retrieve' };
    }
    if (['causes', 'triggers', 'prevents', 'inhibits', 'activates', 'enables', 'regulates'].includes(relLow)) {
      return { tag: '#causal', verb: 'trace_causal_effect', prefix: 'Trace Causal Link' };
    }
    return null;
  };

  for (const link of world.links) {
    if (link.sourceNuid !== card.nuid && link.targetNuid !== card.nuid) continue;
    const otherNuid = link.sourceNuid === card.nuid ? link.targetNuid : link.sourceNuid;
    const otherCard = world.cards.get(otherNuid);
    if (!otherCard || otherCard.deleted) continue;
    if (!isCreator) {
      if (link.isSecret) continue;
      if (isCardBoundaryHiddenFromNonCreator(otherCard)) continue;
    }
    const relLow = String(link.relationshipType ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const mapped = classifyRelAffordance(relLow);
    if (!mapped) continue;
    const targetSlug = slugifyAffordancePart(otherCard.title || otherCard.nuid, 16);
    pushUnique({
      id: `link_aff_${cardSlug}_${slugifyAffordancePart(relLow, 14)}_${targetSlug}`,
      kind: 'link_relation_affordance',
      objectNuid: card.nuid,
      objectTitle: card.title,
      affordanceTag: mapped.tag,
      label: `${mapped.prefix} (${relLow} -> ${otherCard.title})`,
      cost: 1.3,
      preconditions: [],
      effects: [{ fact: `${mapped.verb}_checked`, operation: 'set', value: true }],
      loreScriptVerb: mapped.verb,
      relationshipType: relLow,
      linkedNuid: otherCard.nuid,
      safety: resolveActionSafetyMeta({ safety: { riskTier: 'read_only', requiresConfirm: false, privacyBoundary: 'public' } }),
    });
  }

  return selectBalancedCardAffordances(candidates, maxPerCard);
}

/**
 * Derive domain-general Sims-style SmartObjectAffordances for every active vault card
 * so Norn planning receives concrete card-level actions instead of empty VTT defaults.
 */
export function buildVaultCardAffordanceRegistry(
  world: CoreWorldState,
  input: VaultCardAffordancesInput = {},
): VaultCardAffordanceBundle {
  const maxAffordances = Math.max(1, Math.min(256, Math.trunc(input.maxAffordances ?? 64)));
  const maxPerCard = Math.max(1, Math.min(12, Math.trunc(input.maxPerCard ?? 6)));
  // P0 fail-closed: only an explicit role === 'creator' receives creator visibility.
  const isCreator = input.role === 'creator';
  const activeCards: CoreCardRecord[] = [];
  const activeByKey = new Map<string, CoreCardRecord[]>();

  for (const card of world.cards.values()) {
    if (!isSmartObjectEligibleCard(card)) continue;
    if (!isCreator && isCardBoundaryHiddenFromNonCreator(card)) continue;
    activeCards.push(card);
    const k = entityIdentityKey(card.title);
    if (k) {
      let list = activeByKey.get(k);
      if (!list) {
        list = [];
        activeByKey.set(k, list);
      }
      list.push(card);
    }
  }
  activeCards.sort((a, b) => (a.nuid < b.nuid ? -1 : a.nuid > b.nuid ? 1 : 0));

  const unlinkedMentions =
    input.unlinkedMentions ??
    scanUnlinkedCardMentions(activeCards, {
      shadowEnabled: Boolean(world.settings?.shadowEnabled),
      maxTotal: 32,
    });

  // Detect alias surfaces that match another active card's title for merge_candidate_review
  const aliasMergeHintsByNuid = new Map<string, string[]>();
  for (const alias of world.nuidAliases.values()) {
    if (!alias?.targetNuid || !alias.surface) continue;
    const aliasKey = entityIdentityKey(alias.surface);
    if (!aliasKey) continue;
    const matchingCards = activeByKey.get(aliasKey) ?? [];
    const collides = matchingCards.some((c) => c.nuid !== alias.targetNuid);
    if (!collides) continue;
    let hints = aliasMergeHintsByNuid.get(alias.targetNuid);
    if (!hints) {
      hints = [];
      aliasMergeHintsByNuid.set(alias.targetNuid, hints);
    }
    if (!hints.includes(alias.surface)) hints.push(alias.surface);
  }

  const registry = new SmartObjectAffordanceRegistry();
  const affordances: CardAffordanceDescriptor[] = [];
  const byId = new Map<string, CardAffordanceDescriptor>();
  const whyBlocked: ActionBlockedReceipt[] = [];

  for (const card of activeCards) {
    if (affordances.length >= maxAffordances) break;
    const cardAffs = collectCardAffordancesForCard(card, {
      world,
      missingTemplateFields: input.missingTemplateFields,
      unlinkedMentions,
      aliasMergeHintsByNuid,
      stagedWhisperIds: input.stagedWhisperIds,
      observer: input.observer,
      role: input.role,
      maxPerCard,
      activeBlockers: input.activeBlockers,
      tagRegistry: input.tagRegistry,
      includeInferredTags: input.includeInferredTags,
      whyBlockedOut: whyBlocked,
    });
    for (const aff of cardAffs) {
      if (affordances.length >= maxAffordances) break;
      if (byId.has(aff.id)) continue;
      registry.registerAffordance(aff);
      affordances.push(aff);
      byId.set(aff.id, aff);
    }
  }

  whyBlocked.sort((a, b) => compareCodeUnit(a.actionId, b.actionId) || compareCodeUnit(a.reason, b.reason));
  return { registry, affordances, byId, whyBlocked };
}

export const WAKE_UP_QUEUE_DEFAULT_LIMIT = 12;
export const WAKE_UP_QUEUE_MAX_LIMIT = 32;

export type WakeUpActionReason =
  | 'contradiction_detected'
  | 'tbd_settled'
  | 'needs_review'
  | 'stale_claim';

export interface WakeUpActionQueueItem {
  readonly id: string;
  readonly cardNuid: string;
  readonly cardTitle: string;
  readonly reason: WakeUpActionReason;
  readonly triggerTag: string;
  readonly priorityMilli: number;
  readonly actionId: string;
  readonly label: string;
  readonly summary: string;
  readonly privacyBoundary: 'public' | 'private' | 'sealed';
}

export interface RankAndFilterWakeUpQueueOptions {
  readonly world: CoreWorldState;
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly limit?: number;
}

const SEALED_TRIGGER_TAGS = new Set<string>(['#leakage_risk', '#redacted_vault']);
const RESTRICTED_CARD_TAG_RE = /^(?:#?(?:secret|private|sealed|author-only|leakage_risk|redacted_vault))$/i;
const PRIVILEGED_OBS_RE = /^(?:creator|system)(?::|$)/i;

/** Clamps wake-up action queue limit to 1..32, defaulting to 12. */
export function clampWakeUpQueueLimit(rawLimit?: number): number {
  if (rawLimit === undefined || rawLimit === null || !Number.isFinite(Number(rawLimit))) {
    return WAKE_UP_QUEUE_DEFAULT_LIMIT;
  }
  const n = Math.trunc(Number(rawLimit));
  if (n < 1) return 1;
  if (n > WAKE_UP_QUEUE_MAX_LIMIT) return WAKE_UP_QUEUE_MAX_LIMIT;
  return n;
}

function sanitizeWakeUpObserver(observer: string | undefined, role: ObserverRole): string {
  const trimmed = String(observer ?? '').trim();
  if (!trimmed) return role === 'creator' ? 'creator:odin' : `${role}:wakeup`;
  if (role !== 'creator' && PRIVILEGED_OBS_RE.test(trimmed)) {
    return `${role}:wakeup`;
  }
  return trimmed;
}

function isCardRestrictedForNonCreator(
  world: CoreWorldState,
  card: CoreCardRecord,
  observer: string,
  role: ObserverRole,
): boolean {
  if (role === 'creator') return false;
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') {
    return true;
  }
  if ((card.tags ?? []).some((t) => RESTRICTED_CARD_TAG_RE.test(String(t).trim()))) {
    return true;
  }
  const filtered = filterCardForObserver(world, card, { observer, role, actingForCreator: false });
  return filtered === null;
}

/**
 * Deterministically ranks and Heimdall-filters wake-up smart-action queue items.
 * Fails closed when `role` is omitted (`'external'`), clamps spoofed `creator:`/`system:` prefixes,
 * sorts by descending integer `priorityMilli` then `compareCodeUnit(cardNuid)` then `id`,
 * and caps at `limit` (default 12, max 32).
 */
export function rankAndFilterWakeUpQueue(
  items: readonly WakeUpActionQueueItem[],
  options: RankAndFilterWakeUpQueueOptions,
): WakeUpActionQueueItem[] {
  const role: ObserverRole = options.role ?? 'external';
  const isCreator = role === 'creator';
  const observer = sanitizeWakeUpObserver(options.observer, role);
  const limit = clampWakeUpQueueLimit(options.limit);

  const deduped = new Map<string, WakeUpActionQueueItem>();
  for (const item of items) {
    if (!item || !item.cardNuid) continue;
    const card = options.world.cards.get(item.cardNuid);
    if (!card || card.deleted) continue;
    if (!isCreator) {
      if (item.privacyBoundary === 'sealed') continue;
      if (SEALED_TRIGGER_TAGS.has(String(item.triggerTag ?? '').trim().toLowerCase())) continue;
      if (isCardRestrictedForNonCreator(options.world, card, observer, role)) continue;
    }
    const dedupeKey = `${item.cardNuid}:${item.reason}`;
    const prev = deduped.get(dedupeKey);
    if (
      !prev ||
      item.priorityMilli > prev.priorityMilli ||
      (item.priorityMilli === prev.priorityMilli && compareCodeUnit(item.id, prev.id) < 0)
    ) {
      deduped.set(dedupeKey, item);
    }
  }

  const out = Array.from(deduped.values());
  out.sort(
    (a, b) =>
      b.priorityMilli - a.priorityMilli ||
      compareCodeUnit(a.cardNuid, b.cardNuid) ||
      compareCodeUnit(a.id, b.id),
  );
  return out.slice(0, limit);
}
