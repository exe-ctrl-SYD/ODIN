// @target: /packages/mcp/src/gladsheimBlackboard.ts | @lang: typescript | @theory: Inverted-Transducer Blackboard, Hybrid Relevance & Self-Evolving Symbolic Brain
// @intent: Gladsheim — Orchestrate EpistemicBlackboard ($rN registers, LLM strictly last-resort fallback), HybridScorer (BM25+CMI+NCD+ACE), TbdFrontierMapper, 6-Valkyrie valkyrieDuties + graphStructure + YmirSandbox self-evolution, and Ratatoskr Mycelium shard rebalancing without mutating canon.

import {
  CognitiveSymbolTable,
  EpistemicBlackboard,
  FactArena,
  LeanReteEngine,
  compareCodeUnit,
  deduplicateHorizonByCmi,
  isCardHeimdallBoundaryRestricted,
  rankByHybridRelevance,
  registerIntersect,
  registerUnion,
  runBlackboardCycle,
  serializeLoreContext,
  tbdFrontierMapper,
  type CoreCardRecord,
  type HuginnPathEdge,
  type HuginnPathNode,
  type KnowledgeSourceDef,
  type LoreContextEdge,
  type LoreContextNode,
  type ObserverRole,
  type ReteRuleDef,
} from '@workspace/core';
import {
  HelheimPager,
  MyceliumNetwork,
  type HelheimStatus,
  type MyceliumShardLedgerEntry,
  type MyceliumTransferRecord,
  type RomShardName,
} from '@workspace/core-store-json';
import {
  discoverVocabularyFromProse,
  extractNinePosProfile,
  parseLmCognitiveProposal,
  synthesizeGroundedResponse,
  verifyLmCognitiveProposal,
  type LmProposalVerificationResult,
} from '@workspace/linguistics';
import {
  discoverCrossBoxBridges,
  runConceptPass,
  runYmirDraftInSandbox,
  type CrossBoxBridgeProposal,
  type YmirSandboxVerdict,
} from '@workspace/swarm';
import {
  ROOT_ANCHOR_NUID,
  getCardSummary,
  isTransientCartridgeBoxCard,
  type OdinMcpSession,
} from './headlessSession';
import { isSleipnirEarMatch } from './sleipnirReflex';

export const GLADSHEIM_CODENAME = 'Gladsheim';

const MAX_BLACKBOARD_POOL = 120;
const MAX_FRONTIER_CARDS = 120;
const MAX_SUBGRAPH_FRONTIER = 24;
const MAX_BOX_GROUPS = 16;

const BOILERPLATE_INDEX_TAGS = new Set<string>([
  'self-vault-auto',
  'odin-doc',
  'passage',
  'ast-ear',
  'source-section',
  'source-box',
  'odin-task',
  'cold-storage',
  'auto-hypernym',
]);

function isTestStructureCard(card: CoreCardRecord): boolean {
  const tags = Array.isArray(card.tags) ? card.tags : [];
  if (tags.some((t) => String(t).trim().toLowerCase() === 'test')) return true;
  const hay = `${card.title} ${String(card.fields?.file_path ?? '')}`.toLowerCase();
  return (
    hay.includes('.test.mjs') ||
    hay.includes('.test.ts') ||
    hay.includes('.spec.ts') ||
    hay.includes('.spec.mjs')
  );
}

function isCardRestricted(card: CoreCardRecord): boolean {
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  return (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'author-only' ||
    clearance === 'hidden'
  );
}

function isCodeCard(card: CoreCardRecord): boolean {
  const sig = String(card.sig || card.type || '').trim().toUpperCase();
  if (sig === 'MOD' || sig === 'TEC') return true;
  return (card.tags ?? []).includes('ast-ear');
}

function cardHasTbdMarker(card: CoreCardRecord): boolean {
  const st = String(card.fields?.status ?? '').trim().toLowerCase();
  if (st === 'tbd') return true;
  if (typeof card.content === 'string' && card.content.includes('[TBD')) return true;
  for (const val of Object.values(card.fields ?? {})) {
    if (typeof val === 'string' && val.includes('[TBD')) return true;
  }
  return false;
}

function buildCardPathNode(card: CoreCardRecord, isTbd: boolean): HuginnPathNode {
  const missingFields: string[] = [];
  for (const [k, v] of Object.entries(card.fields ?? {})) {
    if (typeof v === 'string' && v.toUpperCase().includes('[TBD')) {
      missingFields.push(k);
    }
  }
  const cleanTags = Array.isArray(card.tags)
    ? card.tags.filter((t) => !BOILERPLATE_INDEX_TAGS.has(String(t ?? '').trim().toLowerCase()))
    : [];
  return {
    id: card.nuid,
    nuid: card.nuid,
    title: card.title,
    sigType: String(card.sig || card.type || 'CPT').toUpperCase(),
    tags: cleanTags,
    isTbd,
    authorityLayer: isTbd ? 'Unresolved' : 'Authored',
    fields: { ...(card.fields ?? {}) },
    missingFields,
  };
}

function estimateTokens(text: string): number {
  return Math.max(0, Math.ceil(text.length / 4));
}

export interface GladsheimOptions {
  readonly query: string;
  readonly focalEntity?: string;
  readonly maxTokens?: number;
  readonly observer: string;
  readonly role: ObserverRole;
  readonly actingForCreator: boolean;
}

export interface GladsheimHybridHit {
  readonly id: string;
  readonly title: string;
  readonly scoreMilli: number;
  readonly bm25Milli: number;
  readonly cmiResidualMilli: number;
  readonly ncdSimilarityMilli: number;
  readonly aceLeverageMilli: number;
}

export interface GladsheimResult {
  readonly ok: true;
  readonly query: string;
  readonly resolved: boolean;
  readonly lmFallbackInvoked: boolean;
  readonly stepsExecuted: number;
  readonly executedKsIds: readonly string[];
  readonly registers: {
    readonly r0: readonly string[];
    readonly r1: readonly string[];
    readonly r2: readonly string[];
    readonly r3: readonly string[];
  };
  readonly hybridTopHits: readonly GladsheimHybridHit[];
  readonly frontierGaps: readonly string[];
  readonly reteFiredRules: readonly {
    readonly ruleId: string;
    readonly entityNuids: readonly string[];
    readonly salience: number;
  }[];
  readonly demandPagedCount: number;
  readonly pointerLockedAnswer: string | null;
  readonly traceryProse: string | null;
  readonly traceryAbstained: boolean;
  readonly residualContextPacket: string | null;
  readonly sealedSkippedCount: number;
  readonly estimatedTokensSaved: number;
  readonly canonUnmutated: true;
}

/**
 * Inverted-Transducer Global Workspace:
 * Executes deterministic symbolic Knowledge Sources over zero-copy `$rN` node-ID registers first,
 * and invokes `isLmFallback` strictly when unresolved `[TBD]` gaps or low-confidence hits remain.
 */
export function runGladsheimBlackboardSolve(
  session: OdinMcpSession,
  options: GladsheimOptions,
): GladsheimResult {
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const query = String(options.query ?? '').trim();
  const maxTokens = Math.max(128, Math.min(4096, Math.trunc(options.maxTokens ?? 900)));
  const isCreator = options.role === 'creator';

  const allVisible = engine.queries.card
    .list({
      worldId,
      observer: options.observer,
      role: options.role,
      actingForCreator: options.actingForCreator,
    })
    .filter((c) => c.nuid !== ROOT_ANCHOR_NUID && !c.deleted);

  let sealedSkippedCount = 0;
  const accessibleCards: CoreCardRecord[] = [];
  for (const c of allVisible) {
    if (isTransientCartridgeBoxCard(c)) continue;
    if (!isCreator && (isCardRestricted(c) || isCardHeimdallBoundaryRestricted(world, c))) {
      sealedSkippedCount += 1;
      continue;
    }
    accessibleCards.push(c);
  }
  const accessibleByNuid = new Map<string, CoreCardRecord>();
  for (const c of accessibleCards) accessibleByNuid.set(c.nuid, c);

  // Build bounded candidate pool seeded by semantic index + title/summary fallback (non-test preferred)
  const poolMap = new Map<string, CoreCardRecord>();
  let demandPagedCount = 0;
  const nonTestAccessible = accessibleCards.filter((c) => !isTestStructureCard(c));
  const preferredPool = nonTestAccessible.length > 0 ? nonTestAccessible : accessibleCards;
  if (query.length > 0) {
    const semHits = session.getGeriFrekiIndex().search(query, 64);
    for (const hit of semHits) {
      const card = accessibleByNuid.get(hit.nuid);
      if (card && !isTestStructureCard(card) && poolMap.size < MAX_BLACKBOARD_POOL) {
        poolMap.set(card.nuid, card);
      }
    }
    if (poolMap.size < 4) {
      for (const hit of semHits) {
        const card = accessibleByNuid.get(hit.nuid);
        if (card && poolMap.size < MAX_BLACKBOARD_POOL) {
          poolMap.set(card.nuid, card);
        }
      }
    }
    if (session.searchCartridgeShelfL0 && poolMap.size < MAX_BLACKBOARD_POOL) {
      const cartRes = session.searchCartridgeShelfL0(query, options.observer, options.role, {
        maxHits: 6,
      });
      for (const ch of cartRes.hits) {
        if (poolMap.size >= MAX_BLACKBOARD_POOL) break;
        if (!isCreator && (isCardRestricted(ch.card) || isCardHeimdallBoundaryRestricted(world, ch.card))) {
          sealedSkippedCount += 1;
          continue;
        }
        accessibleByNuid.set(ch.card.nuid, ch.card);
        if (!poolMap.has(ch.card.nuid)) {
          poolMap.set(ch.card.nuid, ch.card);
          demandPagedCount += 1;
        }
      }
    }
  }
  if (poolMap.size < MAX_BLACKBOARD_POOL) {
    const qTerms = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2);
    if (qTerms.length > 0) {
      for (const c of preferredPool) {
        if (poolMap.size >= MAX_BLACKBOARD_POOL) break;
        if (poolMap.has(c.nuid)) continue;
        const hay = `${c.title} ${getCardSummary(c)}`.toLowerCase();
        if (qTerms.some((t) => hay.includes(t))) {
          poolMap.set(c.nuid, c);
        }
      }
    }
  }
  // Transparent Colander demand-paging when hot pool misses cold cards
  const colander = session.getHelheimPager?.();
  if (query.length > 0 && poolMap.size < 6 && colander && colander.getColdCardCount() > 0) {
    const paged = colander.pageInFromHelheim(engine, query, {
      worldId,
      maxRestore: 6,
      includeOneHopNeighbors: false,
    });
    for (const nuid of paged.restoredNuids) {
      const card = world.cards.get(nuid);
      if (!card || card.deleted || card.nuid === ROOT_ANCHOR_NUID) continue;
      if (!isCreator && (isCardRestricted(card) || isCardHeimdallBoundaryRestricted(world, card))) {
        sealedSkippedCount += 1;
        continue;
      }
      accessibleByNuid.set(card.nuid, card);
      if (!poolMap.has(card.nuid)) {
        poolMap.set(card.nuid, card);
        demandPagedCount += 1;
      }
    }
  }
  if (poolMap.size < Math.min(24, preferredPool.length)) {
    const sorted = [...preferredPool].sort((a, b) => compareCodeUnit(a.nuid, b.nuid));
    for (const c of sorted) {
      if (poolMap.size >= MAX_BLACKBOARD_POOL) break;
      if (!poolMap.has(c.nuid)) poolMap.set(c.nuid, c);
    }
  }
  const pool = Array.from(poolMap.values());

  let parentLidText = '';
  if (options.focalEntity) {
    const focalCard = session.findVisibleCardByRef(options.focalEntity, options.observer, options.role);
    if (focalCard && (isCreator || !isCardRestricted(focalCard))) {
      parentLidText = `${focalCard.title} ${getCardSummary(focalCard)}`.trim();
    }
  }

  const board = new EpistemicBlackboard();
  let hybridTopHits: GladsheimHybridHit[] = [];
  let frontierGaps: string[] = [];
  let reteFiredRules: Array<{ ruleId: string; entityNuids: string[]; salience: number }> = [];
  let pointerLockedAnswer: string | null = null;
  let traceryProse: string | null = null;
  let traceryAbstained = false;
  let residualContextPacket: string | null = null;
  let rawPoolTokens = 0;
  for (const c of pool) {
    const body = session.readCardBoxContent(c, options.observer, options.role);
    rawPoolTokens += estimateTokens(body || getCardSummary(c) || c.title);
  }

  const ks1ReflexEar: KnowledgeSourceDef = {
    id: 'ks:reflex_ear',
    priority: 100,
    cost: 1,
    canActivate: (ctx) => !ctx.executionCounts.get('ks:reflex_ear') && query.length > 0,
    execute: (ctx) => {
      const reg = session.getSleipnirRegistry?.();
      if (!reg) return { posted: 0, resolved: false };
      const ear = reg.matchEar(query);
      if (!isSleipnirEarMatch(ear)) return { posted: 0, resolved: false };
      ctx.board.post({
        id: 'hyp:reflex_ear',
        panel: 'hypotheses',
        key: 'reflex_match',
        value: { ruleId: ear.ruleId, bindings: ear.bindings },
        visibility: 'public',
        authorityLayer: 'derived',
        confidenceMilli: 900,
        producer: 'ks:reflex_ear',
        provenance: [`reflex:${ear.ruleId}`],
        tick: ctx.tick,
      });
      pointerLockedAnswer = `[REFLEX:${ear.ruleId}] ${JSON.stringify(ear.bindings)}`;
      return { posted: 1, resolved: true, notes: `reflex matched ${ear.ruleId}` };
    },
  };

  const ks2HybridRelevance: KnowledgeSourceDef = {
    id: 'ks:hybrid_relevance',
    priority: 90,
    cost: 2,
    canActivate: (ctx) => !ctx.executionCounts.get('ks:hybrid_relevance'),
    execute: (ctx) => {
      const nonTestPool = pool.filter((c) => !isTestStructureCard(c));
      const rankPool = nonTestPool.length > 0 ? nonTestPool : pool;
      const candidates = rankPool.map((c) => {
        const sum = getCardSummary(c);
        const body = sum || session.readCardBoxContent(c, options.observer, options.role).slice(0, 320);
        return {
          id: c.nuid,
          text: `${c.title} ${body}`.trim(),
          boundary: { state: c.boundary?.state ?? 'open' },
        };
      });
      const ranked = rankByHybridRelevance(candidates, {
        queryText: query || '[TBD]',
        parentLidText,
        observerRole: options.role,
        maxResults: 12,
      });
      sealedSkippedCount += ranked.sealedSkippedCount;
      const topIds = ranked.ranked.map((r) => r.candidate.id);
      hybridTopHits = ranked.ranked.map((r) => ({
        id: r.candidate.id,
        title: accessibleByNuid.get(r.candidate.id)?.title ?? r.candidate.id,
        scoreMilli: r.scoreMilli,
        bm25Milli: r.bm25Milli,
        cmiResidualMilli: r.cmiResidualMilli,
        ncdSimilarityMilli: r.ncdSimilarityMilli,
        aceLeverageMilli: r.aceLeverageMilli,
      }));
      ctx.board.bindRegister('$r0', topIds, {
        producer: 'ks:hybrid_relevance',
        provenance: 'hybrid:bm25+cmi+ncd+ace',
        tick: ctx.tick,
      });
      return { posted: 1, resolved: false, notes: `r0=${topIds.length}` };
    },
  };

  const ks3HuginnExpand: KnowledgeSourceDef = {
    id: 'ks:huginn_expand',
    priority: 80,
    cost: 2,
    canActivate: (ctx) =>
      !ctx.executionCounts.get('ks:huginn_expand') && Boolean(ctx.board.getRegister('$r0')),
    execute: (ctx) => {
      const r0 = ctx.board.getRegister('$r0')?.nodes ?? [];
      const seeds = new Set(r0.slice(0, 3));
      const neighbors: string[] = [];
      for (const l of world.links) {
        if (l.isSecret && !isCreator) continue;
        if (seeds.has(l.sourceNuid) && accessibleByNuid.has(l.targetNuid)) {
          neighbors.push(l.targetNuid);
        } else if (seeds.has(l.targetNuid) && accessibleByNuid.has(l.sourceNuid)) {
          neighbors.push(l.sourceNuid);
        }
        if (neighbors.length >= 24) break;
      }
      ctx.board.bindRegister('$r1', neighbors, {
        producer: 'ks:huginn_expand',
        provenance: 'huginn:1hop',
        tick: ctx.tick,
      });
      const r2 = registerIntersect(r0, neighbors);
      const r3 = registerUnion(r0, neighbors);
      ctx.board.bindRegister('$r2', r2, {
        producer: 'ks:huginn_expand',
        provenance: 'register:intersect(r0,r1)',
        tick: ctx.tick,
      });
      ctx.board.bindRegister('$r3', r3, {
        producer: 'ks:huginn_expand',
        provenance: 'register:union(r0,r1)',
        tick: ctx.tick,
      });
      return { posted: 3, resolved: false, notes: `r1=${neighbors.length} r2=${r2.length} r3=${r3.length}` };
    },
  };

  const ksReteDeduce: KnowledgeSourceDef = {
    id: 'ks:rete_deduce',
    priority: 75,
    cost: 2,
    canActivate: (ctx) =>
      !ctx.executionCounts.get('ks:rete_deduce') && Boolean(ctx.board.getRegister('$r3')),
    execute: (ctx) => {
      const r3 = (ctx.board.getRegister('$r3')?.nodes ?? []).slice(0, MAX_SUBGRAPH_FRONTIER);
      if (r3.length === 0) return { posted: 0, resolved: false };
      const symbols = new CognitiveSymbolTable();
      const arena = new FactArena({ symbols, initialCapacity: Math.max(64, r3.length * 8) });
      const statusKey = symbols.internKey('status');
      const sigKey = symbols.internKey('sig');
      const tbdKey = symbols.internKey('has_tbd');
      const degKey = symbols.internKey('link_degree');
      const r3Set = new Set(r3);
      const degMap = new Map<string, number>();
      for (const l of world.links) {
        if (l.isSecret && !isCreator) continue;
        if (r3Set.has(l.sourceNuid)) degMap.set(l.sourceNuid, (degMap.get(l.sourceNuid) ?? 0) + 1);
        if (r3Set.has(l.targetNuid)) degMap.set(l.targetNuid, (degMap.get(l.targetNuid) ?? 0) + 1);
      }
      for (const nuid of r3) {
        const c = accessibleByNuid.get(nuid);
        if (!c) continue;
        const eid = symbols.internEntity(c.nuid);
        const st = String(c.fields?.status ?? 'open').trim().toLowerCase() || 'open';
        const sig = String(c.sig || c.type || 'CPT').trim().toUpperCase();
        arena.setSymbol(eid, statusKey, st);
        arena.setSymbol(eid, sigKey, sig);
        arena.setBool(eid, tbdKey, cardHasTbdMarker(c));
        arena.setMilli(eid, degKey, (degMap.get(c.nuid) ?? 0) * 1000);
      }
      const rules: ReteRuleDef[] = [
        {
          id: 'rete:tbd_blocker',
          salience: 90,
          target: 'rule',
          payloadId: 'tbd_blocker',
          conditions: [{ key: 'has_tbd', op: 'truthy' }],
        },
        {
          id: 'rete:disputed_tension',
          salience: 85,
          target: 'rule',
          payloadId: 'disputed_tension',
          conditions: [{ key: 'status', op: 'eq', value: 'disputed' }],
        },
        {
          id: 'rete:grounded_hub',
          salience: 60,
          target: 'rule',
          payloadId: 'grounded_hub',
          conditions: [
            { key: 'has_tbd', op: 'falsy' },
            { key: 'link_degree', op: 'gte', value: 1 },
          ],
        },
      ];
      const rete = new LeanReteEngine(symbols);
      for (const r of rules) rete.addRule(r);
      rete.fullSyncFromArena(arena);
      const agenda = rete.evaluateAgenda(arena);
      const byRule = new Map<string, { ruleId: string; salience: number; nuids: Set<string> }>();
      for (const item of agenda) {
        let entry = byRule.get(item.ruleId);
        if (!entry) {
          entry = { ruleId: item.ruleId, salience: item.salience, nuids: new Set<string>() };
          byRule.set(item.ruleId, entry);
        }
        for (const nid of item.entityNuids) entry.nuids.add(nid);
      }
      reteFiredRules = Array.from(byRule.values())
        .map((e) => ({
          ruleId: e.ruleId,
          salience: e.salience,
          entityNuids: Array.from(e.nuids).sort(compareCodeUnit),
        }))
        .sort((a, b) => b.salience - a.salience || compareCodeUnit(a.ruleId, b.ruleId));
      if (reteFiredRules.length > 0) {
        ctx.board.post({
          id: 'hyp:rete_deduce',
          panel: 'hypotheses',
          key: 'rete_deductions',
          value: reteFiredRules,
          visibility: 'public',
          authorityLayer: 'derived',
          confidenceMilli: 920,
          producer: 'ks:rete_deduce',
          provenance: reteFiredRules.map((r) => r.ruleId),
          tick: ctx.tick,
        });
        return { posted: 1, resolved: false, notes: `reteRules=${reteFiredRules.length}` };
      }
      return { posted: 0, resolved: false, notes: 'reteRules=0' };
    },
  };

  const ks4FrontierProbe: KnowledgeSourceDef = {
    id: 'ks:frontier_probe',
    priority: 70,
    cost: 3,
    canActivate: (ctx) =>
      !ctx.executionCounts.get('ks:frontier_probe') && Boolean(ctx.board.getRegister('$r3')),
    execute: (ctx) => {
      const r3 = (ctx.board.getRegister('$r3')?.nodes ?? []).slice(0, MAX_SUBGRAPH_FRONTIER);
      const nodes = new Map<string, HuginnPathNode>();
      for (const nuid of r3) {
        const card = accessibleByNuid.get(nuid);
        if (!card) continue;
        nodes.set(nuid, buildCardPathNode(card, cardHasTbdMarker(card)));
      }
      const edges: HuginnPathEdge[] = [];
      for (const l of world.links) {
        if (l.isSecret && !isCreator) continue;
        if (!nodes.has(l.sourceNuid) || !nodes.has(l.targetNuid)) continue;
        edges.push({
          id: l.id,
          source: l.sourceNuid,
          target: l.targetNuid,
          relationshipType: l.relationshipType,
          direction: l.direction,
          axis: l.axis,
          isSecret: l.isSecret,
          baseWeight: 1,
          conductivity: 1,
          prerequisites: [],
          isBlocked: false,
        });
      }
      const report = tbdFrontierMapper.scanFrontier(nodes, edges, { minTagAffinityThreshold: 0.6 });
      const topCard = accessibleByNuid.get(ctx.board.getRegister('$r0')?.nodes[0] ?? '');
      const gapLines: string[] = [];
      for (const g of [...report.extrapolations, ...report.missingSigFields, ...report.interpolations].slice(0, 8)) {
        gapLines.push(`[${g.kind}] ${g.anchorSourceNuid}: ${g.promptQuestion}`);
      }
      frontierGaps = gapLines;
      let posted = 0;
      if (gapLines.length > 0) {
        ctx.board.post({
          id: 'conflict:frontier_tbd',
          panel: 'conflicts',
          key: 'tbd_frontier',
          value: {
            totalGaps: report.totalGapsDiscovered,
            focalHasTbd: topCard ? cardHasTbdMarker(topCard) : false,
            gaps: gapLines,
          },
          visibility: 'public',
          authorityLayer: 'derived',
          confidenceMilli: 800,
          producer: 'ks:frontier_probe',
          provenance: ['tbdFrontierMapper'],
          tick: ctx.tick,
        });
        posted = 1;
      }
      return { posted, resolved: false, notes: `gaps=${report.totalGapsDiscovered}` };
    },
  };

  const ks5SymbolicMouth: KnowledgeSourceDef = {
    id: 'ks:symbolic_pointer_mouth',
    priority: 60,
    cost: 2,
    canActivate: (ctx) =>
      !ctx.executionCounts.get('ks:symbolic_pointer_mouth') && Boolean(ctx.board.getRegister('$r0')),
    execute: (ctx) => {
      if (hybridTopHits.length === 0) return { posted: 0, resolved: false };
      const top = hybridTopHits[0];
      const topCard = accessibleByNuid.get(top.id);
      if (!topCard) return { posted: 0, resolved: false };
      const queryIsTbd = !query || query === '[TBD]' || query.startsWith('[TBD:');
      const topHasTbd = cardHasTbdMarker(topCard);
      const topIsFocusedGap =
        topHasTbd ||
        frontierGaps.some((g) => g.startsWith('[missing_sig_field] ' + top.id + ':'));

      if (!queryIsTbd && top.scoreMilli >= 500 && !topIsFocusedGap) {
        const topHits = hybridTopHits.slice(0, 3);
        const ptrLines = topHits.map((h) => {
          const c = accessibleByNuid.get(h.id);
          const sum = c ? getCardSummary(c) : '';
          return `- [${h.id}] ${h.title}${sum ? `: ${sum}` : ''} (hybrid=${h.scoreMilli}m)`;
        });
        pointerLockedAnswer = ptrLines.join('\n');

        // Synthesize deterministic Tracery prose bound strictly to visible Huginn-filtered @LORE_CONTEXT 1 nodes
        const loreNodes: LoreContextNode[] = [];
        const loreNodeIds = new Set<string>();
        for (const h of topHits) {
          const c = accessibleByNuid.get(h.id);
          if (!c) continue;
          loreNodeIds.add(c.nuid);
          loreNodes.push({
            id: c.nuid,
            type: String(c.sig || c.type || 'CPT').toUpperCase(),
            label: c.title,
            canonicalFacts: { summary: getCardSummary(c) || c.title },
            tags: Array.isArray(c.tags) ? c.tags.filter((t) => !BOILERPLATE_INDEX_TAGS.has(String(t).toLowerCase())) : [],
            utilities: {},
          });
        }
        const loreEdges: LoreContextEdge[] = [];
        for (const l of world.links) {
          if (l.isSecret && !isCreator) continue;
          if (!loreNodeIds.has(l.sourceNuid) || !loreNodeIds.has(l.targetNuid)) continue;
          loreEdges.push({
            id: l.id,
            source: l.sourceNuid,
            relation: l.relationshipType,
            target: l.targetNuid,
            direction: l.direction,
            axis: l.axis,
          });
        }
        const loreContextText = serializeLoreContext({
          version: 1,
          nodes: loreNodes,
          edges: loreEdges,
          simulationState: null,
          activeEvent: null,
          memoryReferences: [],
        });
        const tracery = synthesizeGroundedResponse({
          seed: 42,
          loreContextText,
          actorLabel: 'Odin',
          goalSummary: query.slice(0, 80),
          planSteps: ['ks:hybrid_relevance', 'ks:huginn_expand', 'ks:symbolic_pointer_mouth'],
          requireGrounding: true,
        });
        traceryAbstained = Boolean(tracery.abstained);
        traceryProse = tracery.text;

        ctx.board.post({
          id: 'hyp:pointer_mouth',
          panel: 'hypotheses',
          key: 'pointer_locked_answer',
          value: pointerLockedAnswer,
          subjectNuid: top.id,
          visibility: 'public',
          authorityLayer: 'derived',
          confidenceMilli: top.scoreMilli,
          producer: 'ks:symbolic_pointer_mouth',
          provenance: [top.id],
          tick: ctx.tick,
        });
        return { posted: 1, resolved: true, notes: `pointer-locked top=${top.id} score=${top.scoreMilli}m` };
      }
      return { posted: 0, resolved: false, notes: 'residual gap requires LM fallback' };
    },
  };

  const ks6LmFallback: KnowledgeSourceDef = {
    id: 'ks:lm_residual_fallback',
    priority: 10,
    cost: 100,
    isLmFallback: true,
    canActivate: (ctx) => !ctx.executionCounts.get('ks:lm_residual_fallback'),
    execute: (ctx) => {
      const r0 = ctx.board.getRegister('$r0')?.nodes ?? [];
      const dedupInputs = r0
        .map((id) => {
          const c = accessibleByNuid.get(id);
          if (!c) return null;
          return {
            id: c.nuid,
            text: `${c.title} ${getCardSummary(c)}`.trim(),
            baseScoreMilli: 500,
          };
        })
        .filter((x): x is { id: string; text: string; baseScoreMilli: number } => x !== null);
      const dedup = deduplicateHorizonByCmi(dedupInputs, {
        goalText: query || '[TBD]',
        parentLidText,
        minResidualMilli: 0,
        maxSelected: 6,
        observerRole: options.role,
      });
      const charCap = maxTokens * 4;
      const lines: string[] = [
        '@RUNE_CONTEXT 1',
        `// Residual LM Handoff (suppressedByCmi=${dedup.suppressed.length} gaps=${frontierGaps.length})`,
        `// query: ${query || '[TBD]'}`,
      ];
      for (const s of dedup.selected) {
        const line = `- [${s.candidate.id}] ${s.candidate.text}`;
        if (lines.join('\n').length + line.length + 1 <= charCap) {
          lines.push(line);
        }
      }
      for (const g of frontierGaps.slice(0, 4)) {
        const line = `// residual_gap: ${g}`;
        if (lines.join('\n').length + line.length + 1 <= charCap) {
          lines.push(line);
        }
      }
      residualContextPacket = lines.join('\n').slice(0, charCap);
      return { posted: 1, resolved: false, notes: `residual packet (${residualContextPacket.length} chars)` };
    },
  };

  const cycle = runBlackboardCycle(board, {
    knowledgeSources: [
      ks1ReflexEar,
      ks2HybridRelevance,
      ks3HuginnExpand,
      ksReteDeduce,
      ks4FrontierProbe,
      ks5SymbolicMouth,
      ks6LmFallback,
    ],
    maxSteps: 12,
  });

  // Ensure observer-filtered readback exercises Heimdall gate
  board.readForObserver(world, {
    observer: options.observer,
    role: options.role,
    actingForCreator: options.actingForCreator,
  });

  const outTokens = estimateTokens(pointerLockedAnswer ?? residualContextPacket ?? '');
  const estimatedTokensSaved = Math.max(0, rawPoolTokens - outTokens);

  return {
    ok: true,
    query,
    resolved: cycle.resolved,
    lmFallbackInvoked: cycle.lmFallbackInvoked,
    stepsExecuted: cycle.stepsExecuted,
    executedKsIds: cycle.executedKsIds,
    registers: {
      r0: board.getRegister('$r0')?.nodes ?? [],
      r1: board.getRegister('$r1')?.nodes ?? [],
      r2: board.getRegister('$r2')?.nodes ?? [],
      r3: board.getRegister('$r3')?.nodes ?? [],
    },
    hybridTopHits,
    frontierGaps,
    reteFiredRules,
    demandPagedCount,
    pointerLockedAnswer,
    traceryProse,
    traceryAbstained,
    residualContextPacket,
    sealedSkippedCount,
    estimatedTokensSaved,
    canonUnmutated: true,
  };
}

export interface TbdFrontierScoutResult {
  readonly ok: true;
  readonly scannedCards: number;
  readonly sealedSkippedCount: number;
  readonly totalGapsDiscovered: number;
  readonly counts: {
    readonly interpolations: number;
    readonly extrapolations: number;
    readonly missingSigFields: number;
    readonly unlinkedMentions: number;
  };
  readonly topInterpolations: readonly string[];
  readonly topExtrapolations: readonly string[];
  readonly topMissingFields: readonly string[];
  readonly canonUnmutated: true;
}

/**
 * Active [TBD] frontier scout wrapping `@workspace/core` `tbdFrontierMapper` with Heimdall sealing.
 */
export function runTbdFrontierScout(
  session: OdinMcpSession,
  options: { readonly observer: string; readonly role: ObserverRole; readonly actingForCreator: boolean },
): TbdFrontierScoutResult {
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const isCreator = options.role === 'creator';

  const visible = engine.queries.card
    .list({
      worldId,
      observer: options.observer,
      role: options.role,
      actingForCreator: options.actingForCreator,
    })
    .filter((c) => c.nuid !== ROOT_ANCHOR_NUID && !c.deleted);

  let sealedSkippedCount = 0;
  const nodes = new Map<string, HuginnPathNode>();
  for (const c of visible) {
    if (!isCreator && (isCardRestricted(c) || isCardHeimdallBoundaryRestricted(world, c))) {
      sealedSkippedCount += 1;
      continue;
    }
    if (nodes.size >= MAX_FRONTIER_CARDS) break;
    nodes.set(c.nuid, buildCardPathNode(c, cardHasTbdMarker(c)));
  }

  const edges: HuginnPathEdge[] = [];
  for (const l of world.links) {
    if (l.isSecret && !isCreator) continue;
    if (!nodes.has(l.sourceNuid) || !nodes.has(l.targetNuid)) continue;
    edges.push({
      id: l.id,
      source: l.sourceNuid,
      target: l.targetNuid,
      relationshipType: l.relationshipType,
      direction: l.direction,
      axis: l.axis,
      isSecret: l.isSecret,
      baseWeight: 1,
      conductivity: 1,
      prerequisites: [],
      isBlocked: false,
    });
  }

  const report = tbdFrontierMapper.scanFrontier(nodes, edges, { minTagAffinityThreshold: 0.6 });
  return {
    ok: true,
    scannedCards: nodes.size,
    sealedSkippedCount,
    totalGapsDiscovered: report.totalGapsDiscovered,
    counts: {
      interpolations: report.interpolations.length,
      extrapolations: report.extrapolations.length,
      missingSigFields: report.missingSigFields.length,
      unlinkedMentions: report.unlinkedMentions.length,
    },
    topInterpolations: report.interpolations.slice(0, 6).map((g) => g.promptQuestion),
    topExtrapolations: report.extrapolations.slice(0, 6).map((g) => g.promptQuestion),
    topMissingFields: report.missingSigFields.slice(0, 6).map((g) => g.promptQuestion),
    canonUnmutated: true,
  };
}

export interface ValkyrieSelfEvolutionOptions {
  readonly observer: string;
  readonly role: ObserverRole;
  readonly actingForCreator: boolean;
  readonly maxCards?: number;
  readonly draftLoreScript?: string;
  readonly runSandbox?: boolean;
}

export interface DiscoveredWordSummary {
  readonly word: string;
  readonly lemma: string;
  readonly hypernym: string | null;
  readonly methods: readonly string[];
  readonly confidenceMilli: number;
}

export interface ValkyrieSelfEvolutionResult {
  readonly ok: true;
  readonly scannedProseCards: number;
  readonly stagedConcepts: readonly string[];
  readonly rejectedConcepts: readonly string[];
  readonly crossBoxBridges: readonly CrossBoxBridgeProposal[];
  readonly discoveredWords: readonly DiscoveredWordSummary[];
  readonly ninePosCoverage: number;
  readonly sandboxVerdict: YmirSandboxVerdict | null;
  readonly canonUnmutated: true;
}

/**
 * Zero-LM 6-Valkyrie concept pass (`Róta`/`Sigrún`/`Brynhildr`/`Eir`/`Freya`),
 * cross-box structural bridge discovery, and optional disposable `YmirSandbox` verification.
 */
export function runValkyrieSelfEvolutionPass(
  session: OdinMcpSession,
  options: ValkyrieSelfEvolutionOptions,
): ValkyrieSelfEvolutionResult {
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const lexicon = session.getLexicon();
  const isCreator = options.role === 'creator';
  const maxCards = Math.max(1, Math.min(40, Math.trunc(options.maxCards ?? 20)));

  const blockedSourceNuids = new Set<string>();
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    if (isCardRestricted(c) || isCardHeimdallBoundaryRestricted(world, c)) {
      blockedSourceNuids.add(c.nuid);
    }
  }

  const visibleCards = engine.queries.card
    .list({
      worldId,
      observer: options.observer,
      role: options.role,
      actingForCreator: options.actingForCreator,
    })
    .filter((c) => c.nuid !== ROOT_ANCHOR_NUID && !c.deleted && !isCodeCard(c));

  const accessibleProse = isCreator
    ? visibleCards
    : visibleCards.filter((c) => !blockedSourceNuids.has(c.nuid));

  const sampleCards = accessibleProse.slice(0, maxCards);
  const texts = sampleCards
    .map((c) => ({
      sourceNuid: c.nuid,
      text: session.readCardBoxContent(c, options.observer, options.role) || getCardSummary(c),
    }))
    .filter((t) => t.text.trim().length > 0);

  const conceptRes = runConceptPass(texts, {
    lexicon,
    existingCardTitles: accessibleProse.map((c) => c.title).filter(Boolean),
    blockedSourceNuids,
    maxProposals: 6,
  });

  // Group non-code cards by source box / doc / SIG for cross-box bridge discovery
  const boxMap = new Map<string, CoreCardRecord[]>();
  for (const c of accessibleProse) {
    const rawKey = String(c.fields?.source_title || c.fields?.file_path || c.sig || 'default').trim();
    const key = rawKey || 'default';
    let list = boxMap.get(key);
    if (!list) {
      if (boxMap.size >= MAX_BOX_GROUPS) continue;
      list = [];
      boxMap.set(key, list);
    }
    list.push(c);
  }
  const visibleNuidSet = new Set(accessibleProse.map((c) => c.nuid));
  const visibleLinks = world.links.filter(
    (l) => (!l.isSecret || isCreator) && visibleNuidSet.has(l.sourceNuid) && visibleNuidSet.has(l.targetNuid),
  );
  const crossBoxBridges = discoverCrossBoxBridges(boxMap, visibleLinks, lexicon);

  const combinedProse = texts.map((t) => t.text).join('\n').slice(0, 8000);
  const discoveryRes = combinedProse.trim()
    ? discoverVocabularyFromProse(combinedProse, {
        lexicon,
        sourceDoc: 'odin-evolution',
        maxWords: 12,
      })
    : { words: [] };
  const discoveredWords: DiscoveredWordSummary[] = discoveryRes.words.map((w) => ({
    word: w.word,
    lemma: w.lemma,
    hypernym: w.inferredHypernym ?? null,
    methods: w.methods,
    confidenceMilli: w.confidenceMilli,
  }));
  const posProfile = combinedProse.trim()
    ? extractNinePosProfile(combinedProse.slice(0, 4000))
    : null;
  const ninePosCoverage = posProfile ? posProfile.coveredPosCount : 0;

  let sandboxVerdict: YmirSandboxVerdict | null = null;
  const draft = typeof options.draftLoreScript === 'string' ? options.draftLoreScript.trim() : '';
  if (draft.length > 0 || options.runSandbox) {
    const effectiveDraft =
      draft.length > 0
        ? draft
        : '// Ymir autonomous sanity draft\n$confidence = [750]\n';
    sandboxVerdict = runYmirDraftInSandbox(engine, effectiveDraft, {
      worldId,
      maxForkCards: 80,
    });
  }

  return {
    ok: true,
    scannedProseCards: texts.length,
    stagedConcepts: conceptRes.staged.map((p) => p.phrase),
    rejectedConcepts: conceptRes.rejected.map((p) => p.phrase),
    crossBoxBridges,
    discoveredWords,
    ninePosCoverage,
    sandboxVerdict,
    canonUnmutated: true,
  };
}

export interface RatatoskrRebalanceResult {
  readonly ok: true;
  readonly codename: 'Ratatoskr';
  readonly role: ObserverRole;
  readonly tick: number;
  readonly visibleShards: readonly RomShardName[];
  readonly transfers: readonly MyceliumTransferRecord[];
  readonly redactedSecretTransfers: number;
  readonly throttledShards: readonly RomShardName[];
  readonly totalBandwidthBeforeMilli: number;
  readonly totalBandwidthAfterMilli: number;
  readonly ledgerSnapshot: Partial<Record<RomShardName, MyceliumShardLedgerEntry>>;
}

/**
 * Ratatoskr (`MyceliumNetwork`) shard trust & verification-bandwidth rebalance over `Urðarbrunnr` ROM shards.
 * Non-creators strictly observe `['public']` with zero `secret` shard metadata leakage.
 */
export function runRatatoskrMyceliumRebalance(
  session: OdinMcpSession,
  role: ObserverRole,
): RatatoskrRebalanceResult {
  const network = session.getMyceliumNetwork?.() ?? new MyceliumNetwork();
  const isCreator = role === 'creator';
  const consoleInstance = session.getCartridgeConsole?.();
  const hasPrimary = Boolean(consoleInstance?.getCartridge('primary'));

  const res =
    isCreator && hasPrimary && consoleInstance
      ? network.rebalanceVerificationBudgets({
          console: consoleInstance,
          cartridgeId: 'primary',
        })
      : network.rebalanceVerificationBudgets({
          visibleShards: isCreator ? ['guild', 'public'] : ['public'],
        });

  const ledgerSnapshot: Partial<Record<RomShardName, MyceliumShardLedgerEntry>> = {};
  if (isCreator) {
    ledgerSnapshot.public = res.ledgerSnapshot.public;
    ledgerSnapshot.guild = res.ledgerSnapshot.guild;
    ledgerSnapshot.secret = res.ledgerSnapshot.secret;
  } else {
    ledgerSnapshot.public = res.ledgerSnapshot.public;
  }

  return {
    ok: true,
    codename: 'Ratatoskr',
    role,
    tick: res.tick,
    visibleShards: isCreator ? res.visibleShards : (['public'] as const),
    transfers: isCreator
      ? res.transfers
      : res.transfers.filter((t) => t.fromShard === 'public' && t.toShard === 'public'),
    redactedSecretTransfers: isCreator ? res.redactedSecretTransfers : 0,
    throttledShards: isCreator
      ? res.throttledShards
      : res.throttledShards.filter((s) => s === 'public'),
    totalBandwidthBeforeMilli: res.totalBandwidthBeforeMilli,
    totalBandwidthAfterMilli: res.totalBandwidthAfterMilli,
    ledgerSnapshot,
  };
}

export interface HelheimPagingOptions {
  readonly mode: 'status' | 'evict' | 'page_in';
  readonly maxHotCards?: number;
  readonly query?: string;
  readonly observer: string;
  readonly role: ObserverRole;
}

export type HelheimPagingResult =
  | {
      readonly ok: true;
      readonly mode: 'status' | 'evict' | 'page_in';
      readonly hotCardCount: number;
      readonly hotLinkCount: number;
      readonly coldCardCount: number;
      readonly coldBytesOnDisk: number;
      readonly pageFilePath?: string;
      readonly evictedCount?: number;
      readonly restoredNuids?: readonly string[];
      readonly restoredLinkCount?: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly mode: 'status' | 'evict' | 'page_in';
    };

export function isHelheimPagingFailure(
  res: HelheimPagingResult,
): res is Extract<HelheimPagingResult, { ok: false }> {
  return res.ok === false;
}

/**
 * Two-tier hot/cold external-memory paging (`The Colander`) keeping low-salience neighborhoods
 * in byte-offset JSONL outside V8's 96 MB heap and restoring them on demand.
 */
export function runHelheimPagingAction(
  session: OdinMcpSession,
  options: HelheimPagingOptions,
): HelheimPagingResult {
  const pager: HelheimPager | undefined = session.getHelheimPager?.();
  if (!pager) {
    return { ok: false, error: 'colander_unavailable', mode: options.mode };
  }
  const engine = session.getEngine();
  const worldId = session.getWorldId();
  const isCreator = options.role === 'creator';

  const sanitizeStatus = (st: HelheimStatus) => ({
    hotCardCount: st.hotCardCount,
    hotLinkCount: st.hotLinkCount,
    coldCardCount: st.coldCardCount,
    coldBytesOnDisk: st.coldBytesOnDisk,
    ...(isCreator ? { pageFilePath: st.pageFilePath } : {}),
  });

  if (options.mode === 'status') {
    return { ok: true, mode: 'status', ...sanitizeStatus(pager.getStatus(engine, worldId)) };
  }

  if (session.security.readOnly) {
    return { ok: false, error: 'read_only', mode: options.mode };
  }
  if (!isCreator) {
    return { ok: false, error: 'creator_required', mode: options.mode };
  }

  if (options.mode === 'evict') {
    const ev = pager.evictToHelheim(engine, {
      worldId,
      maxHotCards: Math.max(8, Math.trunc(options.maxHotCards ?? 500)),
    });
    return {
      ok: true,
      mode: 'evict',
      evictedCount: ev.evictedCount,
      ...sanitizeStatus(pager.getStatus(engine, worldId)),
    };
  }

  const restore = pager.pageInFromHelheim(engine, String(options.query ?? ''), {
    worldId,
    maxRestore: 16,
    includeOneHopNeighbors: true,
  });
  return {
    ok: true,
    mode: 'page_in',
    restoredNuids: restore.restoredNuids,
    restoredLinkCount: restore.restoredLinkCount,
    ...sanitizeStatus(pager.getStatus(engine, worldId)),
  };
}

export interface ProposalVerifyOptions {
  readonly rawProposalText: string;
  readonly fallbackAnswer?: string;
  readonly observer: string;
  readonly role: ObserverRole;
  readonly actingForCreator: boolean;
}

export type ProposalVerifyResult =
  | {
      readonly ok: true;
      readonly parseOk: true;
      readonly verified: LmProposalVerificationResult;
      readonly canonUnmutated: true;
    }
  | {
      readonly ok: false;
      readonly parseOk: false;
      readonly error: string;
      readonly canonUnmutated: true;
    };

export function isProposalVerifyFailure(
  res: ProposalVerifyResult,
): res is Extract<ProposalVerifyResult, { ok: false }> {
  return res.ok === false;
}

/**
 * Propose-Verify-Refine (PVR) boundary verifier for local/external LLM proposals.
 * Enforces Heimdall visibility filtering, citation checking, and BeliefLedger trust hierarchy without mutating canon.
 */
export function runNeuroCognitiveProposalVerify(
  session: OdinMcpSession,
  options: ProposalVerifyOptions,
): ProposalVerifyResult {
  const parsed = parseLmCognitiveProposal(options.rawProposalText);
  if (!parsed.ok) {
    return {
      ok: false,
      parseOk: false,
      error: parsed.parseError ?? 'invalid_proposal_json',
      canonUnmutated: true,
    };
  }
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const isCreator = options.role === 'creator';
  const visibleCards = engine.queries.card
    .list({
      worldId,
      observer: options.observer,
      role: options.role,
      actingForCreator: options.actingForCreator,
    })
    .filter((c) => {
      if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID) return false;
      if (!isCreator && (isCardRestricted(c) || isCardHeimdallBoundaryRestricted(world, c))) {
        return false;
      }
      return true;
    });

  const verified = verifyLmCognitiveProposal({
    proposal: parsed.proposal,
    world,
    lexicon: session.getLexicon(),
    beliefLedger: session.getBeliefLedger(),
    observer: options.observer,
    role: options.role,
    visibleCards,
    fallbackGroundedAnswer: options.fallbackAnswer?.trim() || 'Insufficient grounded canon evidence. [TBD]',
  });

  return {
    ok: true,
    parseOk: true,
    verified,
    canonUnmutated: true,
  };
}
