// @target: /packages/core/src/knowledge/huginn/chokePoint.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Implement the single Huginn epistemic choke point enforcing {observer, role}, implicit self-knowledge with self:unaware overrides, and fail-closed epistemic event filtering for all other observers.

import { CATALOG_V2 } from '../../cards/componentRegistry';
import { isShadowTemplate, isShadowTemplateFieldKey } from '../../cards/templateRegistry';
import { classifyEdgeVerbToAxis, type FractalTopologyIndex, type NodeBoundaryTable } from '../../cognition/cognitiveNode';
import {
  evaluateOpticalRefraction,
  type OpticalRefractionInput,
  type OpticalRefractionResult,
  type OpticsBiasFlag,
} from '../../cognition/optics';
import type { MetacognitiveRspEngine } from '../../cognition/metacognitiveRsp';
import type {
  ContainmentAxis,
  CoreCardRecord,
  CoreLinkRecord,
  CoreStoredComponentRecord,
  CoreWorldState,
  EdgeDirection,
  EpistemicEventRecord,
  EpisodicMemoryRecord,
  FieldVisibility,
} from '../../persistence/store';
import {
  computeCognitiveNodeChecksum,
  resolveLidAnswerLabel,
  type CognitiveNodeView,
} from '../../ucs/cognitiveNodeSchema';
import { extractCognitiveNode } from '../../ucs/extractUniversalContainer';

const CATALOG_SHADOW_FIELD_KEYS = new Set<string>(
  CATALOG_V2.components
    .filter((c) => Boolean(c.shadowGated))
    .flatMap((c) => c.fields.map((f) => f.key.toLowerCase())),
);

export type ObserverRole =
  | 'creator'
  | 'writing-assistant'
  | 'vault-assistant'
  | 'world-assistant'
  | 'narrator'
  | 'agent'
  | 'npc-agent'
  | 'external'
  | 'user'
  | 'player';

/** Returns true for rank-0 external observer roles (`external`, `user`, legacy `player`). */
export function isExternalObserverRole(role: ObserverRole): boolean {
  return role === 'external' || role === 'user' || role === 'player';
}

/** Maps legacy TTRPG role names onto their domain-neutral canonical equivalents. */
export function normalizeObserverRoleCanonical(
  role: ObserverRole,
): 'creator' | 'writing-assistant' | 'vault-assistant' | 'narrator' | 'agent' | 'external' | 'user' {
  if (role === 'player') return 'external';
  if (role === 'npc-agent') return 'agent';
  if (role === 'world-assistant') return 'vault-assistant';
  return role;
}

export type ContextPurpose = 'dialogue' | 'combat' | 'travel' | 'writing';

export interface ReadObserverContext {
  observer: string;
  role: ObserverRole;
  /** True when `writing-assistant` acts directly on behalf of the creator. Defaults to true for `writing-assistant`. */
  actingForCreator?: boolean;
  purpose?: ContextPurpose;
  /** Optional Phase 7C Optics refraction probe attaching `[BIAS]` / `[BIAS/TIR]` metadata without loosening access. */
  opticsInput?: OpticalRefractionInput;
}

export type EpistemicAccessLevel = 'none' | 'public' | 'known-to-related' | 'hidden' | 'self' | 'author';

export interface EpistemicAccessEvaluation {
  allowed: boolean;
  level: EpistemicAccessLevel;
  revealedFields: Set<string>;
  sources: string[];
  optics?: OpticalRefractionResult;
  opticsFlag?: OpticsBiasFlag;
}

function attachOpticsMetadata(
  evaluation: EpistemicAccessEvaluation,
  opticsInput?: OpticalRefractionInput,
): EpistemicAccessEvaluation {
  if (!opticsInput) return evaluation;
  const optics = evaluateOpticalRefraction(opticsInput);
  return {
    ...evaluation,
    optics,
    opticsFlag: optics.biasFlag,
  };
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
    isShadowTemplateFieldKey(lower) ||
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
  if (meta?.templatePath && isShadowTemplateFieldKey(meta.templatePath)) return true;
  if (meta?.componentId === 'core.Shadow' || meta?.componentId === 'core.Intimacy') return true;
  if (card?.components?.['core.Shadow']?.fields && key in card.components['core.Shadow'].fields) return true;
  if (card?.components?.['core.Intimacy']?.fields && key in card.components['core.Intimacy'].fields) return true;
  return isShadowFieldKey(key);
}

const SHADOW_BOX_TEXT_FAST_RE = /@shadow\s*[:{]|(?:^|\n)[ \t]*(?:sex|shadow)_[a-z0-9_]*[ \t]*[:=]/i;
const SHADOW_FIELD_LINE_RE = /^[ \t]*(?:sex|shadow)_[a-z0-9_]*[ \t]*[:=]/i;

function isWordCharCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

/**
 * Strips `@SHADOW { ... }` blocks, `@SHADOW:` lines, and `sex_*:`/`shadow_*:`/`=` lines
 * from card prose/field text using O(N) char-code scanning (no whole-doc split).
 */
export function stripShadowBoxText(raw: string): string {
  if (!raw) return '';
  if (!SHADOW_BOX_TEXT_FAST_RE.test(raw)) return raw;

  const lower = raw.toLowerCase();
  const len = raw.length;
  const parts: string[] = [];
  let cursor = 0;
  let removedBlock = false;

  while (cursor < len) {
    const idx = lower.indexOf('@shadow', cursor);
    if (idx < 0) break;
    if (idx > 0 && isWordCharCode(raw.charCodeAt(idx - 1))) {
      parts.push(raw.slice(cursor, idx + 7));
      cursor = idx + 7;
      continue;
    }

    let p = idx + 7;
    while (p < len) {
      const ws = raw.charCodeAt(p);
      if (ws === 32 || ws === 9 || ws === 13 || ws === 10) p += 1;
      else break;
    }

    const nextCode = p < len ? raw.charCodeAt(p) : -1;
    if (nextCode === 123) {
      removedBlock = true;
      parts.push(raw.slice(cursor, idx));
      let depth = 1;
      let inQuote = 0;
      p += 1;
      while (p < len && depth > 0) {
        const ch = raw.charCodeAt(p);
        if (inQuote !== 0) {
          if (ch === 92) {
            p += 2;
            continue;
          }
          if (ch === inQuote) inQuote = 0;
        } else {
          if (ch === 34 || ch === 39) inQuote = ch;
          else if (ch === 123) depth += 1;
          else if (ch === 125) depth -= 1;
        }
        p += 1;
      }
      if (depth > 0) {
        cursor = len;
        break;
      }
      cursor = p;
      continue;
    }

    if (nextCode === 58) {
      removedBlock = true;
      parts.push(raw.slice(cursor, idx));
      const nl = raw.indexOf('\n', p);
      cursor = nl >= 0 ? nl : len;
      continue;
    }

    parts.push(raw.slice(cursor, idx + 7));
    cursor = idx + 7;
  }

  let noBlocks = raw;
  if (removedBlock) {
    if (cursor < len) parts.push(raw.slice(cursor));
    noBlocks = parts.join('');
  }

  const keptLines: string[] = [];
  let pos = 0;
  let removedLine = false;
  while (pos <= noBlocks.length) {
    const nl = noBlocks.indexOf('\n', pos);
    const line = nl >= 0 ? noBlocks.slice(pos, nl) : noBlocks.slice(pos);
    if (SHADOW_FIELD_LINE_RE.test(line)) {
      removedLine = true;
    } else {
      keptLines.push(line);
    }
    if (nl < 0) break;
    pos = nl + 1;
  }

  if (!removedBlock && !removedLine) return raw;
  return keptLines.join('\n').trim();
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

export interface EpistemicWorldIndex {
  world: CoreWorldState;
  cardByNormRef: Map<string, CoreCardRecord>;
  activeCardNuidsNorm: Set<string>;
  linksByCardNorm: Map<string, CoreLinkRecord[]>;
  eventsBySubjectNorm: Map<string, EpistemicEventRecord[]>;
  eventParticipantNorms: Set<string>;
  placePopulationCount: Map<string, number>;
  directParentsCache: Map<string, CoreCardRecord[]>;
  ancestorNuidSetCache: Map<string, Set<string>>;
  sealedAncestorsCache: Map<string, CoreCardRecord[]>;
}

/**
 * Builds O(V + E) lookup indices over a world snapshot so batch observer queries,
 * sealed-boundary inheritance checks, and Huginn projections avoid O(V * (V + E)) scans.
 */
export function buildEpistemicWorldIndex(world: CoreWorldState): EpistemicWorldIndex {
  const cardByNormRef = new Map<string, CoreCardRecord>();
  const activeCardNuidsNorm = new Set<string>();
  const linksByCardNorm = new Map<string, CoreLinkRecord[]>();
  const eventsBySubjectNorm = new Map<string, EpistemicEventRecord[]>();
  const eventParticipantNorms = new Set<string>();
  const placePopulationCount = new Map<string, number>();

  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    const nuidNorm = normId(card.nuid);
    const idNorm = normId(card.id);
    const titleNorm = normId(card.title);
    if (nuidNorm) {
      activeCardNuidsNorm.add(nuidNorm);
      if (!cardByNormRef.has(nuidNorm)) cardByNormRef.set(nuidNorm, card);
    }
    if (idNorm && !cardByNormRef.has(idNorm)) cardByNormRef.set(idNorm, card);
    if (titleNorm && !cardByNormRef.has(titleNorm)) cardByNormRef.set(titleNorm, card);

    const placeNorm = normId(card.parentPlaceNuid);
    if (placeNorm) {
      placePopulationCount.set(placeNorm, (placePopulationCount.get(placeNorm) ?? 0) + 1);
    }
  }

  for (const link of world.links) {
    const srcNorm = normId(link.sourceNuid);
    const tgtNorm = normId(link.targetNuid);
    if (srcNorm) {
      let arr = linksByCardNorm.get(srcNorm);
      if (!arr) {
        arr = [];
        linksByCardNorm.set(srcNorm, arr);
      }
      arr.push(link);
    }
    if (tgtNorm && tgtNorm !== srcNorm) {
      let arr = linksByCardNorm.get(tgtNorm);
      if (!arr) {
        arr = [];
        linksByCardNorm.set(tgtNorm, arr);
      }
      arr.push(link);
    }
  }

  for (const ev of world.epistemicEvents) {
    const subjNorm = normId(ev.subjectNuid);
    const obsNorm = normId(ev.observerNuid);
    if (subjNorm) {
      let arr = eventsBySubjectNorm.get(subjNorm);
      if (!arr) {
        arr = [];
        eventsBySubjectNorm.set(subjNorm, arr);
      }
      arr.push(ev);
      eventParticipantNorms.add(subjNorm);
    }
    if (obsNorm) {
      eventParticipantNorms.add(obsNorm);
    }
  }

  return {
    world,
    cardByNormRef,
    activeCardNuidsNorm,
    linksByCardNorm,
    eventsBySubjectNorm,
    eventParticipantNorms,
    placePopulationCount,
    directParentsCache: new Map<string, CoreCardRecord[]>(),
    ancestorNuidSetCache: new Map<string, Set<string>>(),
    sealedAncestorsCache: new Map<string, CoreCardRecord[]>(),
  };
}

function getCandidateLinksForRefs(
  world: CoreWorldState,
  primaryNorm: string,
  secondaryNorm: string,
  index?: EpistemicWorldIndex,
): readonly CoreLinkRecord[] {
  if (!index) return world.links;
  const primary = primaryNorm ? index.linksByCardNorm.get(primaryNorm) : undefined;
  const secondary =
    secondaryNorm && secondaryNorm !== primaryNorm
      ? index.linksByCardNorm.get(secondaryNorm)
      : undefined;
  if (!primary && !secondary) return [];
  if (!secondary || secondary.length === 0) return primary ?? [];
  if (!primary || primary.length === 0) return secondary;
  const merged = new Set<CoreLinkRecord>(primary);
  for (const l of secondary) merged.add(l);
  return Array.from(merged);
}

function getCandidateEventsForSubject(
  world: CoreWorldState,
  subjectCard: CoreCardRecord,
  index?: EpistemicWorldIndex,
): readonly EpistemicEventRecord[] {
  if (!index) return world.epistemicEvents;
  const k1 = normId(subjectCard.nuid);
  const k2 = normId(subjectCard.id);
  const k3 = normId(subjectCard.title);
  const a1 = k1 ? index.eventsBySubjectNorm.get(k1) : undefined;
  const a2 = k2 && k2 !== k1 ? index.eventsBySubjectNorm.get(k2) : undefined;
  const a3 = k3 && k3 !== k1 && k3 !== k2 ? index.eventsBySubjectNorm.get(k3) : undefined;
  const nonEmptyCount = (a1?.length ? 1 : 0) + (a2?.length ? 1 : 0) + (a3?.length ? 1 : 0);
  if (nonEmptyCount === 0) return [];
  if (nonEmptyCount === 1) return a1?.length ? a1 : a2?.length ? a2 : a3!;
  const merged = new Set<EpistemicEventRecord>();
  if (a1) for (const ev of a1) merged.add(ev);
  if (a2) for (const ev of a2) merged.add(ev);
  if (a3) for (const ev of a3) merged.add(ev);
  return Array.from(merged);
}

function findCardByObserverRef(
  world: CoreWorldState,
  observerRef: string,
  index?: EpistemicWorldIndex,
): CoreCardRecord | undefined {
  const target = normId(observerRef);
  if (!target) return undefined;
  if (index) {
    return index.cardByNormRef.get(target);
  }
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
  index?: EpistemicWorldIndex,
): EpistemicAccessEvaluation {
  if (subjectCard.deleted) {
    return { allowed: false, level: 'none', revealedFields: new Set(), sources: [] };
  }
  if (
    !world.settings.shadowEnabled &&
    (subjectCard.sig.toUpperCase() === 'SEX' || isShadowTemplate(subjectCard.templateId ?? ''))
  ) {
    return { allowed: false, level: 'none', revealedFields: new Set(), sources: [] };
  }

  if (isAuthorUnfilteredRole(ctx)) {
    return attachOpticsMetadata(
      { allowed: true, level: 'author', revealedFields: new Set(['*']), sources: ['author_role'] },
      ctx.opticsInput,
    );
  }

  const observerCard = findCardByObserverRef(world, ctx.observer, index);
  const observerNuidNorm = observerCard ? normId(observerCard.nuid) : normId(ctx.observer);
  const subjectNuidNorm = normId(subjectCard.nuid);
  const subjectIdNorm = normId(subjectCard.id);

  if (
    observerNuidNorm &&
    (observerNuidNorm === subjectNuidNorm ||
      observerNuidNorm === subjectIdNorm ||
      normId(ctx.observer) === normId(subjectCard.title))
  ) {
    return attachOpticsMetadata(
      { allowed: true, level: 'self', revealedFields: new Set(['*']), sources: ['self_implicit'] },
      ctx.opticsInput,
    );
  }

  const candidateEvents = getCandidateEventsForSubject(world, subjectCard, index);

  // Sealed/Isolated ancestor inheritance check (co-located insiders & direct EpistemicEventRecord bypass)
  const sealedAncestors = collectSealedContainerAncestors(world, subjectCard, index);
  if (sealedAncestors.length > 0) {
    const observerAncestors = observerCard ? collectAncestorNuidSet(world, observerCard, index) : null;

    const isCoLocatedInsideAllSealed = sealedAncestors.every((anc) => {
      const ancNorm = normId(anc.nuid);
      return Boolean(
        observerCard &&
        (ancNorm === observerNuidNorm || observerAncestors?.has(ancNorm)),
      );
    });

    const hasDirectEpistemicReveal = candidateEvents.some((ev) => {
      if (ev.kind === 'common_knowledge') return false;
      const evSubj = normId(ev.subjectNuid);
      if (evSubj !== subjectNuidNorm && evSubj !== subjectIdNorm && evSubj !== normId(subjectCard.title)) {
        return false;
      }
      const evObs = normId(ev.observerNuid);
      if (evObs !== observerNuidNorm && evObs !== normId(ctx.observer)) {
        return false;
      }
      if (ev.revealedFields && ev.revealedFields.length > 0) {
        const visible = ev.revealedFields.filter(
          (f) => world.settings.shadowEnabled || !isShadowField(f, subjectCard),
        );
        if (visible.length === 0) return false;
      }
      return true;
    });

    if (!isCoLocatedInsideAllSealed && !hasDirectEpistemicReveal) {
      return attachOpticsMetadata(
        {
          allowed: false,
          level: 'none',
          revealedFields: new Set(),
          sources: ['blocked_by_sealed_ancestor'],
        },
        ctx.opticsInput,
      );
    }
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

  // 1. Public open-card baseline for external observers & non-creator-acting writing-assistants
  if (
    (isExternalObserverRole(ctx.role) || (ctx.role === 'writing-assistant' && ctx.actingForCreator === false)) &&
    !observerCard &&
    sealedAncestors.length === 0
  ) {
    const selfClearance = subjectCard.boundary?.clearance ?? 'public';
    const hasRestrictedTag =
      Array.isArray(subjectCard.tags) &&
      subjectCard.tags.some((t) => /^(?:secret|private|sealed|author-only)$/i.test(String(t).trim()));
    const isSelfRestricted =
      isCardBoundarySealed(subjectCard, world.settings.shadowEnabled) ||
      selfClearance === 'author-only' ||
      selfClearance === 'hidden' ||
      selfClearance === 'known-to-related' ||
      hasRestrictedTag;
    if (!isSelfRestricted) {
      promote('public', 'public_open_card');
    }
  }

  // 2. Shared place (co-location)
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

  // 2. Defined relationship (non-secret edge in world.links, honoring direction)
  const obsNorm = normId(ctx.observer);
  let candidateLinks: readonly CoreLinkRecord[];
  if (index) {
    const subjLinks = getCandidateLinksForRefs(world, subjectNuidNorm, subjectIdNorm, index);
    const obsLinks = getCandidateLinksForRefs(world, observerNuidNorm, obsNorm, index);
    candidateLinks = subjLinks.length <= obsLinks.length ? subjLinks : obsLinks;
  } else {
    candidateLinks = world.links;
  }
  for (const link of candidateLinks) {
    if (link.isSecret) continue;
    const srcNorm = normId(link.sourceNuid);
    const tgtNorm = normId(link.targetNuid);
    const isObserverAtSrc = srcNorm === observerNuidNorm || srcNorm === obsNorm;
    const isObserverAtTgt = tgtNorm === observerNuidNorm || tgtNorm === obsNorm;
    const isSubjectAtTgt = tgtNorm === subjectNuidNorm || tgtNorm === subjectIdNorm;
    const isSubjectAtSrc = srcNorm === subjectNuidNorm || srcNorm === subjectIdNorm;

    const dir: EdgeDirection | undefined = link.direction;
    let linked = false;
    if (dir === 'reverse') {
      linked =
        (isObserverAtTgt && isSubjectAtSrc) ||
        (Boolean(link.isBidirectional) && isObserverAtSrc && isSubjectAtTgt);
    } else if (dir === 'forward') {
      linked =
        (isObserverAtSrc && isSubjectAtTgt) ||
        (Boolean(link.isBidirectional) && isObserverAtTgt && isSubjectAtSrc);
    } else {
      linked =
        (isObserverAtSrc && isSubjectAtTgt) ||
        (Boolean(link.isBidirectional ?? true) && isObserverAtTgt && isSubjectAtSrc);
    }

    if (linked) {
      promote('known-to-related', `relationship:${link.relationshipType}`);
    }
  }

  // 3. Journaled epistemic events
  for (const ev of candidateEvents) {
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

  return attachOpticsMetadata(
    {
      allowed: highestLevel !== 'none' || revealedFields.size > 0,
      level: highestLevel,
      revealedFields,
      sources,
    },
    ctx.opticsInput,
  );
}

/**
 * Single Huginn choke point for card reads.
 * Returns a filtered copy of `card` for `ctx`, or `null` when fail-closed blocks access.
 */
export function filterCardForObserver(
  world: CoreWorldState,
  card: CoreCardRecord,
  ctx: ReadObserverContext,
  index?: EpistemicWorldIndex,
): CoreCardRecord | null {
  const access = evaluateEpistemicAccess(world, card, ctx, index);
  if (!access.allowed) return null;

  const shadowAllowed = world.settings.shadowEnabled;
  const selfUnaware = new Set((card.selfUnawareFields ?? []).map((f) => f.toLowerCase()));

  const filteredFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(card.fields)) {
    if (!shadowAllowed && isShadowField(key, card)) {
      continue;
    }
    const safeValue = !shadowAllowed && typeof value === 'string' ? stripShadowBoxText(value) : value;

    if (access.level === 'author') {
      filteredFields[key] = safeValue;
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
      filteredFields[key] = safeValue;
      continue;
    }

    // Other in-world observer
    if (access.revealedFields.has(key) || access.revealedFields.has('*')) {
      filteredFields[key] = safeValue;
      continue;
    }

    const fieldRank = visibilityRank(visibility);
    const observerRank = visibilityRank(access.level);
    if (observerRank >= fieldRank) {
      filteredFields[key] = safeValue;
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
      if (access.level === 'author') {
        if (shadowAllowed) {
          filteredComponents[cid] = {
            ...inst,
            fields: { ...inst.fields },
          };
        } else {
          const nextCompFields: Record<string, unknown> = {};
          for (const [fk, fv] of Object.entries(inst.fields)) {
            if (isShadowField(fk, card)) continue;
            nextCompFields[fk] = typeof fv === 'string' ? stripShadowBoxText(fv) : fv;
          }
          filteredComponents[cid] = {
            ...inst,
            fields: nextCompFields,
          };
        }
        continue;
      }
      const nextCompFields: Record<string, unknown> = {};
      for (const [fk, fv] of Object.entries(inst.fields)) {
        if (!shadowAllowed && isShadowField(fk, card)) {
          continue;
        }
        const safeFv = !shadowAllowed && typeof fv === 'string' ? stripShadowBoxText(fv) : fv;
        const vis = classifyFieldVisibility(fk, card);
        if (vis === 'author-only' || cid === 'core.Hooks' || cid === 'core.Themes' || cid === 'core.StoryStructure') {
          continue;
        }
        if (access.level === 'self') {
          const metaSelf = card.fieldMeta?.[fk]?.self;
          if (metaSelf === 'unaware' || selfUnaware.has(fk.toLowerCase())) {
            continue;
          }
          nextCompFields[fk] = safeFv;
          continue;
        }
        const revealedByField = access.revealedFields.has(fk) || access.revealedFields.has('*');
        if (revealedByField) {
          nextCompFields[fk] = safeFv;
          continue;
        }
        if (cid === 'core.Secrets' || cid === 'core.Knowledge' || cid === 'core.Intent' || cid === 'core.Drives') {
          if (visibilityRank(access.level) >= visibilityRank('hidden')) {
            nextCompFields[fk] = safeFv;
          }
          continue;
        }
        if (visibilityRank(access.level) >= visibilityRank(vis)) {
          nextCompFields[fk] = safeFv;
        }
      }
      filteredComponents[cid] = {
        ...inst,
        fields: nextCompFields,
      };
    }
  }

  const filteredContent =
    !shadowAllowed && typeof card.content === 'string'
      ? stripShadowBoxText(card.content)
      : card.content;

  return {
    ...card,
    content: filteredContent,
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
  const index = buildEpistemicWorldIndex(world);
  const observerCard = findCardByObserverRef(world, ctx.observer, index);
  const observerNuidNorm = observerCard ? normId(observerCard.nuid) : normId(ctx.observer);
  const qNorm = query?.trim().toLowerCase() ?? '';

  const matched: EpisodicMemoryRecord[] = [];
  for (const mem of world.memories) {
    const subjCard = mem.subjectNuid ? findCardByObserverRef(world, mem.subjectNuid, index) : undefined;
    let cleanSummary = mem.summary;
    if (!shadowAllowed) {
      if (subjCard && (subjCard.sig.toUpperCase() === 'SEX' || isShadowTemplate(subjCard.templateId ?? ''))) {
        continue;
      }
      if (mem.sourceFacts.some((fact) => isShadowField(fact, subjCard))) {
        continue;
      }
      if (mem.summary.includes('[SHADOW]')) {
        continue;
      }
      cleanSummary = stripShadowBoxText(mem.summary);
      if (cleanSummary.length === 0 && mem.summary.trim().length > 0) {
        continue;
      }
    }
    if (!authorMode) {
      if (normId(mem.ownerNuid) !== observerNuidNorm && normId(mem.ownerNuid) !== normId(ctx.observer)) {
        continue;
      }
      if (subjCard && !evaluateEpistemicAccess(world, subjCard, ctx, index).allowed) {
        continue;
      }
    }
    if (qNorm && !cleanSummary.toLowerCase().includes(qNorm) && !mem.sourceFacts.some((f) => f.toLowerCase().includes(qNorm))) {
      continue;
    }
    matched.push(cleanSummary === mem.summary ? mem : { ...mem, summary: cleanSummary });
  }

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
export function findUnlinkedEpistemicEntities(
  world: CoreWorldState,
  index?: EpistemicWorldIndex,
): string[] {
  const idx = index ?? buildEpistemicWorldIndex(world);
  const unlinked: string[] = [];

  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    const nuidNorm = normId(card.nuid);
    const idNorm = normId(card.id);
    const placeNorm = normId(card.parentPlaceNuid);

    const hasSharedPlace =
      Boolean(placeNorm) &&
      ((idx.placePopulationCount.get(placeNorm) ?? 0) > 1 ||
        (placeNorm !== nuidNorm && idx.activeCardNuidsNorm.has(placeNorm)));

    const hasLink =
      idx.linksByCardNorm.has(nuidNorm) ||
      (Boolean(idNorm) && idNorm !== nuidNorm && idx.linksByCardNorm.has(idNorm));

    const hasEvent =
      idx.eventParticipantNorms.has(nuidNorm) ||
      (Boolean(idNorm) && idNorm !== nuidNorm && idx.eventParticipantNorms.has(idNorm));

    if (!hasSharedPlace && !hasLink && !hasEvent) {
      unlinked.push(card.nuid);
    }
  }

  return unlinked.sort();
}

const ANCESTOR_AXES = new Set<string>(['spatial', 'scope', 'compositional', 'composition', 'taxonomic']);
const INV_PARENT_VERBS = new Set([
  'contains',
  'has_part',
  'hypernym_of',
  'holonym_of',
  'composed_of',
  'contains_subtype',
]);
const DIRECT_PARENT_VERBS = new Set([
  'located_in',
  'inside',
  'within',
  'in_place',
  'at_location',
  'is_a',
  'subtype_of',
  'hyponym_of',
  'instance_of',
  'kind_of',
  'part_of',
  'meronym_of',
  'component_of',
  'in_scope',
  'member_of',
  'belongs_to',
  'in_deck',
  'in_codex',
]);

function resolveCardByRef(
  world: CoreWorldState,
  ref: string,
  index?: EpistemicWorldIndex,
): CoreCardRecord | undefined {
  const direct = world.cards.get(ref);
  if (direct && !direct.deleted) return direct;
  return findCardByObserverRef(world, ref, index);
}

export function getDirectContainerParents(
  world: CoreWorldState,
  card: CoreCardRecord,
  index?: EpistemicWorldIndex,
): CoreCardRecord[] {
  const cardNuidNorm = normId(card.nuid);
  const cached = index?.directParentsCache.get(cardNuidNorm);
  if (cached) return cached;

  const parents: CoreCardRecord[] = [];
  const seen = new Set<string>([cardNuidNorm]);
  const cardIdNorm = normId(card.id);

  if (card.parentPlaceNuid) {
    const p = resolveCardByRef(world, card.parentPlaceNuid, index);
    if (p && !seen.has(normId(p.nuid))) {
      seen.add(normId(p.nuid));
      parents.push(p);
    }
  }

  const candidateLinks = Array.isArray(world?.links)
    ? getCandidateLinksForRefs(world, cardNuidNorm, cardIdNorm, index)
    : [];
  for (const link of candidateLinks) {
    const axis = link.axis ?? classifyEdgeVerbToAxis(link.relationshipType);
    if (!ANCESTOR_AXES.has(axis)) continue;
    const relNorm = link.relationshipType.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const isInv = INV_PARENT_VERBS.has(relNorm);
    const isDirect = DIRECT_PARENT_VERBS.has(relNorm);
    if (!isInv && !isDirect) continue;

    const dir = link.direction ?? 'forward';
    const logicalChild = isInv
      ? dir === 'reverse'
        ? link.sourceNuid
        : link.targetNuid
      : dir === 'reverse'
        ? link.targetNuid
        : link.sourceNuid;
    const logicalParent = logicalChild === link.sourceNuid ? link.targetNuid : link.sourceNuid;

    const childNorm = normId(logicalChild);
    if (childNorm !== cardNuidNorm && childNorm !== cardIdNorm) continue;

    const p = resolveCardByRef(world, logicalParent, index);
    if (p && !seen.has(normId(p.nuid))) {
      seen.add(normId(p.nuid));
      parents.push(p);
    }
  }

  index?.directParentsCache.set(cardNuidNorm, parents);
  return parents;
}

function collectAncestorNuidSet(
  world: CoreWorldState,
  startCard: CoreCardRecord,
  index?: EpistemicWorldIndex,
): Set<string> {
  const startNorm = normId(startCard.nuid);
  const cached = index?.ancestorNuidSetCache.get(startNorm);
  if (cached) return cached;

  const ancestors = new Set<string>();
  const visited = new Set<string>([startNorm]);
  const queue: CoreCardRecord[] = [startCard];

  while (queue.length > 0 && visited.size < 64) {
    const cur = queue.shift()!;
    for (const parent of getDirectContainerParents(world, cur, index)) {
      const pNorm = normId(parent.nuid);
      if (!visited.has(pNorm)) {
        visited.add(pNorm);
        ancestors.add(pNorm);
        queue.push(parent);
      }
    }
  }
  index?.ancestorNuidSetCache.set(startNorm, ancestors);
  return ancestors;
}

function isCardBoundarySealed(card: CoreCardRecord, shadowEnabled: boolean): boolean {
  const b = card.boundary;
  if (!b) return false;
  if (b.state === 'sealed' || b.state === 'isolated') return true;
  if (b.clearance === 'author-only') return true;
  if (b.epistemicPermMilli === 0) return true;
  if (b.shadowGated && !shadowEnabled) return true;
  return false;
}

function collectSealedContainerAncestors(
  world: CoreWorldState,
  subjectCard: CoreCardRecord,
  index?: EpistemicWorldIndex,
): CoreCardRecord[] {
  const startNorm = normId(subjectCard.nuid);
  const cached = index?.sealedAncestorsCache.get(startNorm);
  if (cached) return cached;

  const sealed: CoreCardRecord[] = [];
  const visited = new Set<string>([startNorm]);
  const queue: CoreCardRecord[] = [subjectCard];

  while (queue.length > 0 && visited.size < 64) {
    const cur = queue.shift()!;
    for (const parent of getDirectContainerParents(world, cur, index)) {
      const pNorm = normId(parent.nuid);
      if (visited.has(pNorm)) continue;
      visited.add(pNorm);
      if (isCardBoundarySealed(parent, world.settings.shadowEnabled)) {
        sealed.push(parent);
      }
      queue.push(parent);
    }
  }

  index?.sealedAncestorsCache.set(startNorm, sealed);
  return sealed;
}

export interface ProjectCognitiveNodeOptions {
  zoom?: 0 | 1 | 2;
  playEnabled?: boolean;
  includeVttEmbodiment?: boolean;
  boundaries?: NodeBoundaryTable;
  topology?: FractalTopologyIndex;
  rsp?: MetacognitiveRspEngine;
  index?: EpistemicWorldIndex;
  candidateLinks?: readonly CoreLinkRecord[];
}

/**
 * Single Huginn-gated Cognitive Node projection ("UCS Lid").
 * Masks closed-zoom secrets, `secretTbdRollupCount`, and hidden/sealed child NUIDs
 * according to the observer's `{observer, role}` clearance and requested zoom depth.
 */
export function projectCognitiveNodeForObserver(
  world: CoreWorldState,
  nuidOrRef: string,
  ctx: ReadObserverContext,
  options: ProjectCognitiveNodeOptions = {},
): CognitiveNodeView | null {
  const authorUnfiltered = isAuthorUnfilteredRole(ctx);
  let index: EpistemicWorldIndex | undefined = options.index;
  let rawCard: CoreCardRecord | undefined;
  if (!index && authorUnfiltered) {
    const directRaw = world.cards.get(nuidOrRef);
    if (directRaw && !directRaw.deleted) {
      rawCard = directRaw;
    }
  }
  if (!rawCard) {
    if (!index) {
      index = buildEpistemicWorldIndex(world);
    }
    rawCard = resolveCardByRef(world, nuidOrRef, index);
  }
  if (!rawCard || rawCard.deleted) return null;

  const access = evaluateEpistemicAccess(world, rawCard, ctx, index);
  if (!access.allowed) return null;

  const filteredCard = filterCardForObserver(world, rawCard, ctx, index);
  if (!filteredCard) return null;

  const zoom = options.zoom ?? 1;
  const isPrivileged = access.level === 'author' || access.level === 'self';
  const rawCardNuidNorm = normId(rawCard.nuid);
  const worldLinks = (
    options.candidateLinks ??
    getCandidateLinksForRefs(world, rawCardNuidNorm, normId(rawCard.id), index)
  ).filter(
    (l) =>
      (normId(l.sourceNuid) === rawCardNuidNorm || normId(l.targetNuid) === rawCardNuidNorm) &&
      (isPrivileged || !l.isSecret),
  );
  const rawCardNodeId =
    options.boundaries && options.topology ? options.topology.symbols.getEntityId(rawCard.nuid) : -1;
  const rtCardBnd = options.boundaries && rawCardNodeId >= 0 ? options.boundaries.getBoundary(rawCardNodeId) : null;
  const isInitiallySealed =
    isCardBoundarySealed(rawCard, world.settings.shadowEnabled) ||
    Boolean(
      rtCardBnd &&
        (rtCardBnd.state === 'sealed' ||
          rtCardBnd.state === 'isolated' ||
          rtCardBnd.epistemicPermMilli === 0 ||
          (rtCardBnd.shadowGated && !world.settings.shadowEnabled)),
    );

  const node = extractCognitiveNode(
    {
      ...filteredCard,
      // For outsiders looking at a sealed box lid, avoid leaking raw interior Rune lines
      content: !isPrivileged && isInitiallySealed ? '' : filteredCard.content,
    },
    {
      entriesMap: world.cards,
      playEnabled: options.playEnabled,
      shadowEnabled: world.settings.shadowEnabled,
      includeVttEmbodiment: options.includeVttEmbodiment,
      zoomDepth: zoom,
      links: worldLinks,
    },
  );

  // Overlay SoA runtime telemetry if available
  const nodeId = options.boundaries
    ? (options.topology?.symbols.getEntityId(rawCard.nuid) ?? -1)
    : -1;
  if (options.boundaries && nodeId >= 0) {
    const rtBnd = options.boundaries.getBoundary(nodeId);
    node.boundary.state = rtBnd.state;
    node.boundary.epistemicPermMilli = rtBnd.epistemicPermMilli;
    node.boundary.causalPermMilli = rtBnd.causalPermMilli;
    node.boundary.kineticPermMilli = rtBnd.kineticPermMilli;
    node.boundary.physicalPermMilli = rtBnd.physicalPermMilli;
    node.boundary.clearance = rtBnd.clearance;
    node.boundary.shadowGated = rtBnd.shadowGated;
    if (rtBnd.summaryDigest) node.boundary.summaryDigest = rtBnd.summaryDigest;
    node.boundary.rolledUpRiskMilli = rtBnd.riskRollupMilli;
    node.boundary.rolledUpTbdCount = isPrivileged
      ? Math.max(node.state.unresolvedTbd.length, rtBnd.tbdRollupCount)
      : Math.max(0, rtBnd.tbdRollupCount - rtBnd.secretTbdRollupCount);
    node.identity.nodeId = nodeId;
  }

  if (options.topology && nodeId >= 0) {
    const rtEdges = options.topology.getLateralEdges(nodeId, { includeSecret: isPrivileged });
    for (const e of rtEdges) {
      if (
        !node.topology.lateralEdges.some(
          (x) =>
            x.targetNuid === e.targetNuid &&
            x.relation === e.relation &&
            x.direction === e.direction &&
            x.axis === e.axis,
        )
      ) {
        node.topology.lateralEdges.push(e);
      }
    }
  }

  if (!isPrivileged) {
    const canSeeRef = (ref: string): boolean => {
      const target = resolveCardByRef(world, ref, index);
      if (!target) return false;
      return evaluateEpistemicAccess(world, target, ctx, index).allowed;
    };

    for (const ax of Object.keys(node.topology.childrenByAxis) as ContainmentAxis[]) {
      const list = node.topology.childrenByAxis[ax];
      if (list) {
        const filtered = list.filter(canSeeRef);
        if (filtered.length > 0) node.topology.childrenByAxis[ax] = filtered;
        else delete node.topology.childrenByAxis[ax];
      }
    }
    for (const ax of Object.keys(node.topology.parentsByAxis) as ContainmentAxis[]) {
      const list = node.topology.parentsByAxis[ax];
      if (list) {
        const filtered = list.filter(canSeeRef);
        if (filtered.length > 0) node.topology.parentsByAxis[ax] = filtered;
        else delete node.topology.parentsByAxis[ax];
      }
    }

    node.topology.lateralEdges = node.topology.lateralEdges.filter(
      (e) => !e.isSecret && canSeeRef(e.targetNuid),
    );
    node.topology.closedRefs = node.topology.closedRefs.filter(canSeeRef);
    node.topology.transcludedRefs = node.topology.transcludedRefs.filter(canSeeRef);
    node.topology.adjacentNodes = node.topology.adjacentNodes.filter(canSeeRef);
  }

  const observerCardForSeal = !isPrivileged ? findCardByObserverRef(world, ctx.observer, index) : null;
  const isCoLocatedInsideContainer = Boolean(
    observerCardForSeal?.parentPlaceNuid &&
      normId(observerCardForSeal.parentPlaceNuid) === normId(rawCard.nuid),
  );
  const overlaidSealed =
    node.boundary.state === 'sealed' ||
    node.boundary.state === 'isolated' ||
    node.boundary.epistemicPermMilli === 0 ||
    (Boolean(node.boundary.shadowGated) && !world.settings.shadowEnabled);
  const isSealedToObserver =
    !isPrivileged &&
    !isCoLocatedInsideContainer &&
    (overlaidSealed || isCardBoundarySealed(rawCard, world.settings.shadowEnabled));
  if (isSealedToObserver || zoom === 0) {
    // Zoom 0 or sealed exterior Lid: return compact lid summary & rollups without heavy internals
    node.topology.transcludedRefs = [];
    if (isSealedToObserver) {
      node.state.facts = {};
      node.state.gauges = [];
      node.state.openTasks = [];
      node.state.unresolvedTbd = [];
      node.topology.childrenByAxis = {};
      if (!options.boundaries) {
        node.boundary.rolledUpTbdCount = 0;
        node.kinetics.influence.tbdUncertaintyMilli = 0;
      }
      delete node.boundary.coverage;
      node.boundary.fieldFidelity = {};
      if (node.boundary.indexStatus === 'TRUNCATED') {
        node.boundary.indexStatus = 'INDEXED';
      }
      node.boundary.answerLabel = resolveLidAnswerLabel({
        indexStatus: node.boundary.indexStatus,
        fieldFidelity: 'EXACT',
      });
      if (node.facets) delete node.facets.vttEmbodiment;
    } else if (zoom === 0) {
      node.state.facts = {};
      if (node.facets) delete node.facets.vttEmbodiment;
    }
  }

  if (options.rsp && !isSealedToObserver) {
    const mod = options.rsp.computeModulation();
    const baseSalience = node.kinetics.influence.salienceMilli;
    const rspDelta = Math.trunc((mod.equilibriumStressMilli - 400) / 8) + (mod.hasActiveTraces ? 25 : 0);
    node.kinetics.influence.salienceMilli = Math.max(0, Math.min(1000, baseSalience + rspDelta));
  }

  const { checksum: _old, ...identityRest } = node.identity;
  const recomputed = computeCognitiveNodeChecksum({
    ...node,
    identity: identityRest,
  });
  node.identity.checksum = recomputed;

  return node;
}
