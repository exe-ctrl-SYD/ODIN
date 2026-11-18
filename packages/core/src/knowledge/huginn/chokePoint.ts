// @target: /packages/core/src/knowledge/huginn/chokePoint.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Implement the single Huginn epistemic choke point enforcing {observer, role}, implicit self-knowledge with self:unaware overrides, and fail-closed epistemic event filtering for all other observers.

import { CATALOG_V2 } from '../../cards/componentRegistry';
import type {
  CoreCardRecord,
  CoreStoredComponentRecord,
  CoreWorldState,
  EpisodicMemoryRecord,
  FieldVisibility,
} from '../../persistence/store';

const CATALOG_SHADOW_FIELD_KEYS = new Set<string>(
  CATALOG_V2.components
    .filter((c) => Boolean(c.shadowGated))
    .flatMap((c) => c.fields.map((f) => f.key.toLowerCase())),
);

export type ObserverRole =
  | 'creator'
  | 'writing-assistant'
  | 'world-assistant'
  | 'narrator'
  | 'npc-agent'
  | 'player';

export type ContextPurpose = 'dialogue' | 'combat' | 'travel' | 'writing';

export interface ReadObserverContext {
  observer: string;
  role: ObserverRole;
  /** True when `writing-assistant` acts directly on behalf of the creator. Defaults to true for `writing-assistant`. */
  actingForCreator?: boolean;
  purpose?: ContextPurpose;
}

export type EpistemicAccessLevel = 'none' | 'public' | 'known-to-related' | 'hidden' | 'self' | 'author';

export interface EpistemicAccessEvaluation {
  allowed: boolean;
  level: EpistemicAccessLevel;
  revealedFields: Set<string>;
  sources: string[];
}

function normId(id: string | number | null | undefined): string {
  return String(id ?? '').trim().toLowerCase();
}

export function isAuthorUnfilteredRole(ctx: ReadObserverContext): boolean {
  if (ctx.role === 'creator') return true;
  if (ctx.role === 'writing-assistant' && ctx.actingForCreator !== false) return true;
  return false;
}

export function isShadowFieldKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    CATALOG_SHADOW_FIELD_KEYS.has(lower) ||
    lower.startsWith('sex_') ||
    lower.startsWith('shadow_') ||
    lower === 'shadow_purpose' ||
    lower.includes('mature_expression') ||
    lower.includes('hostility_brutality') ||
    lower.includes('_trauma') ||
    lower.includes('_taboo') ||
    lower.includes('violence_cruelty') ||
    lower.includes('trafficking')
  );
}

/**
 * Classifies whether a field belongs to `Shadow` (mature themes, §10.2 & §10.10).
 */
export function isShadowField(key: string, card?: CoreCardRecord): boolean {
  const meta = card?.fieldMeta?.[key];
  if (meta?.shadow !== undefined) return meta.shadow;
  if (meta?.componentId === 'core.Shadow' || meta?.componentId === 'core.Intimacy') return true;
  if (card?.components?.['core.Shadow']?.fields && key in card.components['core.Shadow'].fields) return true;
  if (card?.components?.['core.Intimacy']?.fields && key in card.components['core.Intimacy'].fields) return true;
  return isShadowFieldKey(key);
}

/**
 * Resolves the default visibility of a field key when not explicitly overridden in `card.fieldMeta`.
 */
export function classifyFieldVisibility(key: string, card: CoreCardRecord): FieldVisibility {
  const explicit = card.fieldMeta?.[key]?.visibility;
  if (explicit) return explicit;
  const comp = card.fieldMeta?.[key]?.componentId;
  if (comp === 'core.Hooks' || comp === 'core.Themes' || comp === 'core.StoryStructure') {
    return 'author-only';
  }
  if (comp === 'core.Secrets' || comp === 'core.Knowledge' || comp === 'core.Intent' || comp === 'core.Drives') {
    return 'hidden';
  }
  if (
    comp === 'core.History' ||
    comp === 'core.Relationships' ||
    comp === 'core.Capabilities' ||
    comp === 'core.Esoteric' ||
    comp === 'core.Mind' ||
    comp === 'core.Psyche'
  ) {
    return 'known-to-related';
  }

  const lower = key.toLowerCase();
  if (
    lower.includes('hook') ||
    lower.includes('theme') ||
    lower.includes('core_conflict') ||
    lower.startsWith('scn_')
  ) {
    return 'author-only';
  }
  if (
    lower.includes('secret') ||
    lower.includes('hidden') ||
    lower.includes('conspirator') ||
    lower.includes('forbidden')
  ) {
    return 'hidden';
  }
  if (
    lower.includes('history') ||
    lower.includes('early_life') ||
    lower.includes('motivation') ||
    lower.includes('fear') ||
    lower.includes('personality') ||
    lower.includes('family') ||
    lower.includes('rival') ||
    lower.includes('romantic') ||
    lower.includes('prowess') ||
    lower.includes('abilities')
  ) {
    return 'known-to-related';
  }
  return 'public';
}

function findCardByObserverRef(world: CoreWorldState, observerRef: string): CoreCardRecord | undefined {
  const target = normId(observerRef);
  if (!target) return undefined;
  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    if (normId(card.nuid) === target || normId(card.id) === target || normId(card.title) === target) {
      return card;
    }
  }
  return undefined;
}

function visibilityRank(level: 'none' | 'public' | 'known-to-related' | 'hidden'): number {
  switch (level) {
    case 'none':
      return 0;
    case 'public':
      return 1;
    case 'known-to-related':
      return 2;
    case 'hidden':
      return 3;
  }
}

/**
 * Evaluates what epistemic access `ctx.observer` has to `subjectCard` in `world`.
 * - Author roles (`creator`, `writing-assistant` acting for creator): `'author'`
 * - Self (`observer === subject`): `'self'` (implicit self-knowledge)
 * - Everyone else: fail-closed (`'none'`) unless connected by shared place, defined relationship, or epistemic event.
 */
export function evaluateEpistemicAccess(
  world: CoreWorldState,
  subjectCard: CoreCardRecord,
  ctx: ReadObserverContext,
): EpistemicAccessEvaluation {
  if (subjectCard.deleted) {
    return { allowed: false, level: 'none', revealedFields: new Set(), sources: [] };
  }
  if (!world.settings.shadowEnabled && subjectCard.sig.toUpperCase() === 'SEX') {
    return { allowed: false, level: 'none', revealedFields: new Set(), sources: [] };
  }

  if (isAuthorUnfilteredRole(ctx)) {
    return { allowed: true, level: 'author', revealedFields: new Set(['*']), sources: ['author_role'] };
  }

  const observerCard = findCardByObserverRef(world, ctx.observer);
  const observerNuidNorm = observerCard ? normId(observerCard.nuid) : normId(ctx.observer);
  const subjectNuidNorm = normId(subjectCard.nuid);
  const subjectIdNorm = normId(subjectCard.id);

  if (
    observerNuidNorm &&
    (observerNuidNorm === subjectNuidNorm ||
      observerNuidNorm === subjectIdNorm ||
      normId(ctx.observer) === normId(subjectCard.title))
  ) {
    return { allowed: true, level: 'self', revealedFields: new Set(['*']), sources: ['self_implicit'] };
  }

  let highestRank = 0;
  let highestLevel: 'none' | 'public' | 'known-to-related' | 'hidden' = 'none';
  const revealedFields = new Set<string>();
  const sources: string[] = [];

  const promote = (level: 'public' | 'known-to-related' | 'hidden', source: string) => {
    const rank = visibilityRank(level);
    if (rank > highestRank) {
      highestRank = rank;
      highestLevel = level;
    }
    sources.push(source);
  };

  // 1. Shared place (co-location)
  if (observerCard) {
    const obsPlace = normId(observerCard.parentPlaceNuid);
    const subjPlace = normId(subjectCard.parentPlaceNuid);
    if (
      (obsPlace && subjPlace && obsPlace === subjPlace) ||
      (obsPlace && obsPlace === subjectNuidNorm) ||
      (subjPlace && subjPlace === observerNuidNorm)
    ) {
      promote('public', 'shared_place');
    }
  }

  // 2. Defined relationship (non-secret edge in world.links)
  for (const link of world.links) {
    if (link.isSecret) continue;
    const srcNorm = normId(link.sourceNuid);
    const tgtNorm = normId(link.targetNuid);
    const matchesForward =
      (srcNorm === observerNuidNorm || srcNorm === normId(ctx.observer)) &&
      (tgtNorm === subjectNuidNorm || tgtNorm === subjectIdNorm);
    const matchesReverse =
      Boolean(link.isBidirectional ?? true) &&
      (tgtNorm === observerNuidNorm || tgtNorm === normId(ctx.observer)) &&
      (srcNorm === subjectNuidNorm || srcNorm === subjectIdNorm);

    if (matchesForward || matchesReverse) {
      promote('known-to-related', `relationship:${link.relationshipType}`);
    }
  }

  // 3. Journaled epistemic events
  for (const ev of world.epistemicEvents) {
    const evSubj = normId(ev.subjectNuid);
    if (evSubj !== subjectNuidNorm && evSubj !== subjectIdNorm && evSubj !== normId(subjectCard.title)) {
      continue;
    }

    if (ev.kind === 'common_knowledge') {
      const scope = ev.scope;
      const matchesWorld = Boolean(scope?.worldWide);
      const matchesPlace =
        Boolean(scope?.placeNuid) &&
        Boolean(observerCard?.parentPlaceNuid) &&
        normId(scope!.placeNuid) === normId(observerCard!.parentPlaceNuid);
      const matchesFaction =
        Boolean(scope?.factionId) &&
        Boolean(observerCard?.factionId) &&
        normId(scope!.factionId) === normId(observerCard!.factionId);

      if (matchesWorld || matchesPlace || matchesFaction) {
        promote(ev.revealedVisibility ?? 'public', `common_knowledge:${ev.id}`);
        for (const f of ev.revealedFields ?? []) revealedFields.add(f);
      }
      continue;
    }

    const evObs = normId(ev.observerNuid);
    if (evObs !== observerNuidNorm && evObs !== normId(ctx.observer)) {
      continue;
    }

    const visibleEventFields = (ev.revealedFields ?? []).filter(
      (f) => world.settings.shadowEnabled || !isShadowField(f, subjectCard),
    );
    if (ev.revealedFields && ev.revealedFields.length > 0 && visibleEventFields.length === 0) {
      continue;
    }

    if (ev.kind === 'observed' || ev.kind === 'shared_place') {
      promote(ev.revealedVisibility ?? 'public', `${ev.kind}:${ev.id}`);
    } else if (ev.kind === 'told' || ev.kind === 'defined_relationship') {
      promote(ev.revealedVisibility ?? 'known-to-related', `${ev.kind}:${ev.id}`);
    } else if (ev.kind === 'knowledge_assert') {
      promote(ev.revealedVisibility ?? 'hidden', `knowledge_assert:${ev.id}`);
    }

    for (const f of visibleEventFields) {
      revealedFields.add(f);
    }
  }

  return {
    allowed: highestLevel !== 'none' || revealedFields.size > 0,
    level: highestLevel,
    revealedFields,
    sources,
  };
}

/**
 * Single Huginn choke point for card reads.
 * Returns a filtered copy of `card` for `ctx`, or `null` when fail-closed blocks access.
 */
export function filterCardForObserver(
  world: CoreWorldState,
  card: CoreCardRecord,
  ctx: ReadObserverContext,
): CoreCardRecord | null {
  const access = evaluateEpistemicAccess(world, card, ctx);
  if (!access.allowed) return null;

  const shadowAllowed = world.settings.shadowEnabled;
  const selfUnaware = new Set((card.selfUnawareFields ?? []).map((f) => f.toLowerCase()));

  const filteredFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(card.fields)) {
    if (!shadowAllowed && isShadowField(key, card)) {
      continue;
    }

    if (access.level === 'author') {
      filteredFields[key] = value;
      continue;
    }

    const visibility = classifyFieldVisibility(key, card);
    if (visibility === 'author-only') {
      continue;
    }

    if (access.level === 'self') {
      const metaSelf = card.fieldMeta?.[key]?.self;
      if (metaSelf === 'unaware' || selfUnaware.has(key.toLowerCase())) {
        continue;
      }
      filteredFields[key] = value;
      continue;
    }

    // Other in-world observer
    if (access.revealedFields.has(key) || access.revealedFields.has('*')) {
      filteredFields[key] = value;
      continue;
    }

    const fieldRank = visibilityRank(visibility);
    const observerRank = visibilityRank(access.level);
    if (observerRank >= fieldRank) {
      filteredFields[key] = value;
    }
  }

  let filteredComponents: Record<string, CoreStoredComponentRecord> | undefined;
  if (card.components) {
    filteredComponents = {};
    for (const [cid, inst] of Object.entries(card.components)) {
      if (!shadowAllowed && (cid === 'core.Shadow' || cid === 'core.Intimacy')) {
        continue;
      }
      if (inst.detached) {
        filteredComponents[cid] = { ...inst, fields: {} };
        continue;
      }
      filteredComponents[cid] = {
        ...inst,
        fields: Object.fromEntries(
          Object.entries(inst.fields).filter(([fk]) => shadowAllowed || !isShadowField(fk, card)),
        ),
      };
    }
  }

  return {
    ...card,
    tags: [...card.tags],
    fields: filteredFields,
    ...(filteredComponents !== undefined ? { components: filteredComponents } : {}),
  };
}

/**
 * Filters episodic memories through the Huginn choke point:
 * - Author roles see all memories (except Shadow-referencing memories when Shadow is disabled).
 * - Non-author observers see only memories owned by `ctx.observer` whose subject (if any) is epistemically accessible.
 * - Ranked deterministically by `(salience DESC, tick DESC, id ASC)`.
 */
export function filterMemoriesForObserver(
  world: CoreWorldState,
  ctx: ReadObserverContext,
  query?: string,
): EpisodicMemoryRecord[] {
  const authorMode = isAuthorUnfilteredRole(ctx);
  const shadowAllowed = world.settings.shadowEnabled;
  const observerCard = findCardByObserverRef(world, ctx.observer);
  const observerNuidNorm = observerCard ? normId(observerCard.nuid) : normId(ctx.observer);
  const qNorm = query?.trim().toLowerCase() ?? '';

  const matched = world.memories.filter((mem) => {
    const subjCard = mem.subjectNuid ? findCardByObserverRef(world, mem.subjectNuid) : undefined;
    if (!shadowAllowed) {
      if (subjCard && subjCard.sig.toUpperCase() === 'SEX') {
        return false;
      }
      if (mem.sourceFacts.some((fact) => isShadowField(fact, subjCard))) {
        return false;
      }
      if (mem.summary.includes('[SHADOW]')) {
        return false;
      }
    }
    if (!authorMode) {
      if (normId(mem.ownerNuid) !== observerNuidNorm && normId(mem.ownerNuid) !== normId(ctx.observer)) {
        return false;
      }
      if (subjCard && !evaluateEpistemicAccess(world, subjCard, ctx).allowed) {
        return false;
      }
    }
    if (qNorm && !mem.summary.toLowerCase().includes(qNorm) && !mem.sourceFacts.some((f) => f.toLowerCase().includes(qNorm))) {
      return false;
    }
    return true;
  });

  matched.sort((a, b) => {
    if (b.salience !== a.salience) return b.salience - a.salience;
    if (b.tick !== a.tick) return b.tick - a.tick;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return matched;
}

/**
 * Produces the §10.7 diagnostic report listing characters/entities with no epistemic links
 * (no shared place, no relationships, and no epistemic events).
 */
export function findUnlinkedEpistemicEntities(world: CoreWorldState): string[] {
  const unlinked: string[] = [];
  const allCards = Array.from(world.cards.values()).filter((c) => !c.deleted);

  for (const card of allCards) {
    const nuidNorm = normId(card.nuid);
    const idNorm = normId(card.id);

    const hasSharedPlace =
      Boolean(card.parentPlaceNuid) &&
      allCards.some(
        (other) =>
          other.nuid !== card.nuid &&
          (normId(other.parentPlaceNuid) === normId(card.parentPlaceNuid) ||
            normId(other.nuid) === normId(card.parentPlaceNuid)),
      );

    const hasLink = world.links.some(
      (l) =>
        normId(l.sourceNuid) === nuidNorm ||
        normId(l.targetNuid) === nuidNorm ||
        normId(l.sourceNuid) === idNorm ||
        normId(l.targetNuid) === idNorm,
    );

    const hasEvent = world.epistemicEvents.some(
      (e) =>
        normId(e.subjectNuid) === nuidNorm ||
        normId(e.observerNuid) === nuidNorm ||
        normId(e.subjectNuid) === idNorm ||
        normId(e.observerNuid) === idNorm,
    );

    if (!hasSharedPlace && !hasLink && !hasEvent) {
      unlinked.push(card.nuid);
    }
  }

  return unlinked.sort();
}
