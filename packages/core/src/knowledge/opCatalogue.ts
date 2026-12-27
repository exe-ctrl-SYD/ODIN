// @target: /packages/core/src/knowledge/opCatalogue.ts [new file] | @lang: typescript | @theory: Structured Tool Calling & Epistemic Access Control
// @intent: Provide Odin's bounded, enum-constrained Op Catalogue v1 so small LMs invoke deterministic core queries over candidate IDs without free-text hallucination.

import type { LoreEngineInstance } from '../api/createEngine';
import type { CoreCardRecord, CoreWorldState } from '../persistence/store';
import { rollCounterPool } from '../rng/splitmix64';
import {
  evaluateEpistemicAccess,
  filterCardForObserver,
  isAuthorUnfilteredRole,
  type ObserverRole,
  type ReadObserverContext,
} from './huginn/chokePoint';
import {
  buildDirectedGraphIndexFromCoreWorld,
  executeLoreGraphQuery,
  type LoreGraphQuery,
} from './huginn/graphWalkEngine';

export const ODIN_OP_CATALOGUE = [
  'lookup',
  'relations',
  'parents',
  'children',
  'bfs',
  'path',
  'recall',
  'count',
  'compare',
  'timeline',
  'who_knows',
  'plan',
  'roll',
] as const;

export type OdinCatalogueOpName = (typeof ODIN_OP_CATALOGUE)[number];

export interface OdinOpCall {
  readonly op: OdinCatalogueOpName;
  readonly entity?: string;
  readonly targetEntity?: string;
  readonly field?: string;
  readonly axis?: string;
  readonly text?: string;
  readonly depth?: number;
  readonly k?: number;
  readonly expr?: string;
}

export interface OdinOpResult {
  readonly ok: boolean;
  readonly op: OdinCatalogueOpName;
  readonly summary: string;
  readonly data: unknown;
  readonly citedNuids: readonly string[];
  readonly error?: string;
}

function cardHasAlias(card: CoreCardRecord, low: string): boolean {
  const rawAliases = card.fields?.aliases ?? card.fields?.cpt_synonyms;
  if (Array.isArray(rawAliases)) {
    return rawAliases.some((a) => String(a).trim().toLowerCase() === low);
  }
  if (typeof rawAliases === 'string' && rawAliases.trim()) {
    return rawAliases.split(',').some((a) => a.trim().toLowerCase() === low);
  }
  return false;
}

function resolveVisibleCard(
  world: CoreWorldState,
  ref: string,
  obsCtx: ReadObserverContext,
): CoreCardRecord | null {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const direct = world.cards.get(trimmed);
  if (direct && !direct.deleted) {
    return filterCardForObserver(world, direct, obsCtx);
  }
  const low = trimmed.toLowerCase();
  for (const c of world.cards.values()) {
    if (c.deleted) continue;
    if (c.title.trim().toLowerCase() === low || cardHasAlias(c, low)) {
      return filterCardForObserver(world, c, obsCtx);
    }
  }
  return null;
}

/**
 * Executes a single enum-constrained Odin catalogue op safely through Huginn's observer wall.
 * When `candidateIds` is supplied, entity arguments must resolve within the candidate allowlist.
 */
export function executeCatalogueOp(
  engine: LoreEngineInstance,
  worldId: string,
  call: OdinOpCall,
  options: {
    readonly observer?: string;
    readonly role?: ObserverRole;
    readonly actingForCreator?: boolean;
    readonly candidateIds?: ReadonlySet<string>;
  } = {},
): OdinOpResult {
  const observer = options.observer ?? 'creator:odin';
  const role: ObserverRole = options.role ?? 'creator';
  const obsCtx: ReadObserverContext = {
    observer,
    role,
    ...(options.actingForCreator !== undefined ? { actingForCreator: options.actingForCreator } : {}),
  };
  const authorUnfiltered = isAuthorUnfilteredRole(obsCtx);
  const world = engine.store.getWorld(worldId);

  if (!ODIN_OP_CATALOGUE.includes(call.op)) {
    return {
      ok: false,
      op: call.op,
      summary: `Unsupported op "${String(call.op)}".`,
      data: null,
      citedNuids: [],
      error: 'unknown_op',
    };
  }

  if (call.op === 'roll') {
    const expr = String(call.expr ?? '1d20').trim() || '1d20';
    const match = /^(\d+)d(\d+)$/i.exec(expr);
    const count = match ? Math.max(1, Math.min(20, Number(match[1]))) : 1;
    const sides = match ? Math.max(2, Math.min(1000, Number(match[2]))) : 20;
    const pool = rollCounterPool(1, world.tick, count, sides);
    return {
      ok: true,
      op: 'roll',
      summary: `Rolled ${count}d${sides} = ${pool.sum}`,
      data: { expr: `${count}d${sides}`, dice: pool.faces, total: pool.sum },
      citedNuids: [],
    };
  }

  if (call.op === 'recall') {
    const queryText = String(call.text ?? call.entity ?? '').trim();
    const qLow = queryText.toLowerCase();
    const limit = Math.max(1, Math.min(12, Math.trunc(call.k ?? 5)));
    const matches: Array<{ nuid: string; title: string; snippet: string }> = [];
    for (const card of world.cards.values()) {
      if (card.deleted) continue;
      const vis = filterCardForObserver(world, card, obsCtx);
      if (!vis) continue;
      const hay = `${vis.title} ${vis.content}`.toLowerCase();
      if (!qLow || hay.includes(qLow)) {
        matches.push({ nuid: vis.nuid, title: vis.title, snippet: vis.content.slice(0, 180) });
        if (matches.length >= limit) break;
      }
    }
    return {
      ok: true,
      op: 'recall',
      summary: `Found ${matches.length} visible match(es) for "${queryText}".`,
      data: matches,
      citedNuids: matches.map((m) => m.nuid),
    };
  }

  if (call.op === 'count') {
    const filterType = String(call.entity ?? call.field ?? '').trim().toUpperCase();
    let total = 0;
    for (const card of world.cards.values()) {
      if (card.deleted) continue;
      const vis = filterCardForObserver(world, card, obsCtx);
      if (!vis) continue;
      if (!filterType || vis.sig === filterType || vis.type === filterType) total += 1;
    }
    return {
      ok: true,
      op: 'count',
      summary: `Count(${filterType || 'ALL'}) = ${total}`,
      data: { filter: filterType || 'ALL', count: total },
      citedNuids: [],
    };
  }

  if (call.op === 'plan') {
    const goalText = String(call.text ?? call.entity ?? 'close_gap').trim();
    const tbd = engine.queries.tbd.epistemicGaps({
      observer,
      role,
      ...(options.actingForCreator !== undefined ? { actingForCreator: options.actingForCreator } : {}),
      maxTotal: 5,
    });
    return {
      ok: true,
      op: 'plan',
      summary: `Plan "${goalText}": ${tbd.missingTemplateFields.length} missing fields, ${tbd.unlinkedMentions.length} unlinked mentions.`,
      data: tbd,
      citedNuids: [],
    };
  }

  const entityRef = String(call.entity ?? '').trim();
  const card = resolveVisibleCard(world, entityRef, obsCtx);
  if (!card) {
    return {
      ok: false,
      op: call.op,
      summary: `Entity "${entityRef}" not visible or not found.`,
      data: null,
      citedNuids: [],
      error: 'entity_not_visible',
    };
  }
  if (options.candidateIds && options.candidateIds.size > 0 && !options.candidateIds.has(card.nuid)) {
    return {
      ok: false,
      op: call.op,
      summary: `Entity "${card.nuid}" outside allowed candidate set.`,
      data: null,
      citedNuids: [],
      error: 'outside_candidate_set',
    };
  }

  if (call.op === 'lookup') {
    const fieldKey = call.field ? String(call.field).trim() : '';
    const fieldVal = fieldKey ? card.fields?.[fieldKey] : undefined;
    return {
      ok: true,
      op: 'lookup',
      summary: fieldKey
        ? `${card.title}.${fieldKey} = ${fieldVal ?? '[TBD]'}`
        : `${card.title} (${card.sig}): ${card.content.slice(0, 180)}`,
      data: fieldKey ? { nuid: card.nuid, field: fieldKey, value: fieldVal ?? null } : card,
      citedNuids: [card.nuid],
    };
  }

  if (call.op === 'relations') {
    const axisFilter = call.axis ? String(call.axis).trim().toLowerCase() : '';
    const rels = world.links
      .filter((l) => {
        if (l.sourceNuid !== card.nuid && l.targetNuid !== card.nuid) return false;
        if (axisFilter && (l.axis ?? '') !== axisFilter) return false;
        if (l.isSecret && !authorUnfiltered) return false;
        const otherNuid = l.sourceNuid === card.nuid ? l.targetNuid : l.sourceNuid;
        const other = world.cards.get(otherNuid);
        return Boolean(other && !other.deleted && filterCardForObserver(world, other, obsCtx));
      })
      .map((l) => ({
        id: l.id,
        sourceNuid: l.sourceNuid,
        targetNuid: l.targetNuid,
        relationshipType: l.relationshipType,
        axis: l.axis ?? 'associative',
        direction: l.direction ?? 'forward',
      }));
    return {
      ok: true,
      op: 'relations',
      summary: `${card.title} has ${rels.length} relation(s)${axisFilter ? ` on axis ${axisFilter}` : ''}.`,
      data: rels,
      citedNuids: [card.nuid],
    };
  }

  if (call.op === 'children') {
    const children: string[] = [];
    const seenChildren = new Set<string>();
    const addChild = (nuid: string): void => {
      if (!seenChildren.has(nuid)) {
        seenChildren.add(nuid);
        children.push(nuid);
      }
    };
    for (const c of world.cards.values()) {
      if (c.deleted) continue;
      const vis = filterCardForObserver(world, c, obsCtx);
      if (vis && vis.parentPlaceNuid === card.nuid) addChild(vis.nuid);
    }
    const containmentRels = new Set(['contains', 'has_part', 'contains_subtype', 'includes', 'comprises', 'anchors', 'mentions']);
    for (const l of world.links) {
      if (l.isSecret && !authorUnfiltered) continue;
      if (l.sourceNuid === card.nuid && containmentRels.has(l.relationshipType)) {
        const tgt = world.cards.get(l.targetNuid);
        if (tgt && !tgt.deleted && filterCardForObserver(world, tgt, obsCtx)) {
          addChild(tgt.nuid);
        }
      }
    }
    if (children.length === 0) {
      for (const l of world.links) {
        if (l.sourceNuid !== card.nuid) continue;
        if (l.isSecret && !authorUnfiltered) continue;
        const tgt = world.cards.get(l.targetNuid);
        if (tgt && !tgt.deleted && filterCardForObserver(world, tgt, obsCtx)) {
          addChild(tgt.nuid);
          if (children.length >= 64) break;
        }
      }
    }
    return {
      ok: true,
      op: 'children',
      summary: `children(${card.title}): ${children.length} node(s).`,
      data: children,
      citedNuids: [card.nuid, ...children],
    };
  }

  if (call.op === 'parents' || call.op === 'bfs' || call.op === 'path') {
    const visibleCards: CoreCardRecord[] = [];
    for (const c of world.cards.values()) {
      if (c.deleted) continue;
      const vis = filterCardForObserver(world, c, obsCtx);
      if (vis) visibleCards.push(vis);
    }
    const visibleLinks = world.links.filter((l) => !l.isSecret || authorUnfiltered);
    const graph = buildDirectedGraphIndexFromCoreWorld(visibleCards, visibleLinks);
    const depth = Math.max(1, Math.min(6, Math.trunc(call.depth ?? 2)));
    let query: LoreGraphQuery;
    if (call.op === 'path') {
      const targetCard = call.targetEntity
        ? resolveVisibleCard(world, call.targetEntity, obsCtx)
        : null;
      if (!targetCard) {
        return {
          ok: false,
          op: 'path',
          summary: 'Path target not found or not visible.',
          data: null,
          citedNuids: [card.nuid],
          error: 'target_not_visible',
        };
      }
      query = {
        op: 'shortest_path',
        from: card.nuid,
        to: targetCard.nuid,
        rawLoreScript: `@QUERY:path("${card.nuid}", "${targetCard.nuid}")`,
      };
    } else if (call.op === 'bfs') {
      query = {
        op: 'bfs',
        start: card.nuid,
        depth,
        exactDepth: false,
        rawLoreScript: `@QUERY:bfs("${card.nuid}", ${depth})`,
      };
    } else {
      query = {
        op: 'parents',
        target: card.nuid,
        rawLoreScript: `@QUERY:parents("${card.nuid}")`,
      };
    }
    const gRes = executeLoreGraphQuery(graph, query);
    return {
      ok: true,
      op: call.op,
      summary: `${call.op}(${card.title}): ${gRes.answerNodes.length} node(s).`,
      data: gRes,
      citedNuids: [card.nuid, ...gRes.answerNodes],
    };
  }

  if (call.op === 'compare') {
    const other = call.targetEntity
      ? resolveVisibleCard(world, call.targetEntity, obsCtx)
      : null;
    if (!other) {
      return {
        ok: false,
        op: 'compare',
        summary: 'Comparison target not found or not visible.',
        data: null,
        citedNuids: [card.nuid],
        error: 'target_not_visible',
      };
    }
    const field = call.field ? String(call.field).trim() : '';
    return {
      ok: true,
      op: 'compare',
      summary: field
        ? `${card.title}.${field}=${card.fields?.[field] ?? '[TBD]'} vs ${other.title}.${field}=${other.fields?.[field] ?? '[TBD]'}`
        : `${card.title} (${card.sig}) vs ${other.title} (${other.sig})`,
      data: {
        a: { nuid: card.nuid, title: card.title, sig: card.sig, value: field ? card.fields?.[field] ?? null : card.content.slice(0, 120) },
        b: { nuid: other.nuid, title: other.title, sig: other.sig, value: field ? other.fields?.[field] ?? null : other.content.slice(0, 120) },
      },
      citedNuids: [card.nuid, other.nuid],
    };
  }

  if (call.op === 'timeline') {
    const events = world.epistemicEvents
      .filter((e) => e.subjectNuid === card.nuid)
      .slice(-12);
    return {
      ok: true,
      op: 'timeline',
      summary: `${card.title}: ${events.length} epistemic timeline event(s).`,
      data: events,
      citedNuids: [card.nuid],
    };
  }

  // who_knows
  const access = evaluateEpistemicAccess(world, card, obsCtx);
  return {
    ok: true,
    op: 'who_knows',
    summary: `${observer} (${role}) access to ${card.title}: ${access.allowed ? 'allowed' : 'denied'} (level=${access.level}, sources=${access.sources.join(', ') || 'none'})`,
    data: access,
    citedNuids: [card.nuid],
  };
}
