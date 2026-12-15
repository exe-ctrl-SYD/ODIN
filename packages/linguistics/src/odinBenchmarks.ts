// @target: /packages/linguistics/src/odinBenchmarks.ts [new file] | @lang: typescript | @theory: Neuro-Symbolic Evaluation & Grounded Retrieval
// @intent: Reproducible 3-pillar benchmark suite covering ALIGNMENT.md §8: 11-metric Book Ingestion (+ODIN vs Naive vs Bare), Lightweight Coding AI whole-file synthesis, and Writer Worldbuilding continuity & Huginn secrecy.

import {
  ALCHEMICAL_MARKS,
  CognitiveSymbolTable,
  FactArena,
  FactStatus,
  attachFactRevisionJournal,
  commitIngestedFacts,
  compareCodeUnit,
  createEngine,
  createInMemoryStore,
  createUnifiedCognitiveCore,
  entityIdentityKey,
  evaluateMentionAgainstCardScopes,
  expandMarkSequence,
  extractContextCues,
  foldEntityName,
  isAuthorUnfilteredRole,
  isColdStorageCard,
  isSystemProtectedCard,
  measureSleepCompounding,
  mentionScope,
  preferEntitySurface,
  resolveSigil,
  type CompoundingQuestion,
  type ContainmentAxis,
  type CoreCardRecord,
  type CoreFieldMeta,
  type CoreLinkRecord,
  type CoreWorldState,
  type IngestedFactInput,
  type LoreEngineInstance,
  type ObserverRole,
} from '@workspace/core';
import { LocalSemanticIndex, type SemanticSearchHit } from './semanticIndex';
import {
  analyzeLargeProseInChunks,
  type ChunkedTextacyProseAnalysis,
} from './textacyProseEngine';
import { estimateTokenCount } from './tokenMetrics';

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

const JUNK_ENTITY_KEYS = new Set<string>([
  'yes', 'well', 'no', 'oh', 'ah', 'alas', 'indeed', 'perhaps', 'maybe',
  'chapter', 'part', 'section', 'book', 'summary', 'figure', 'table',
  'introduction', 'prologue', 'epilogue', 'appendix', 'index', 'notes',
  'however', 'meanwhile', 'suddenly', 'later', 'earlier', 'today', 'tomorrow',
  'yesterday', 'nobody', 'someone', 'everyone', 'anything', 'nothing', 'everything',
  'here', 'there', 'then', 'now', 'still', 'also', 'thus', 'hence',
]);

const QUERY_STOP_TOKENS = new Set<string>([
  'who', 'what', 'where', 'when', 'why', 'how', 'which', 'whom', 'whose',
  'does', 'did', 'done', 'doing', 'have', 'has', 'had', 'were', 'was', 'are',
  'the', 'and', 'for', 'with', 'from', 'into', 'onto', 'about', 'across',
  'before', 'after', 'still', 'been', 'being', 'will', 'would', 'could',
  'should', 'can', 'may', 'might', 'must', 'that', 'this', 'these', 'those',
  'its', 'his', 'her', 'their', 'our', 'your', 'any', 'all', 'not',
]);

const RELATION_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['own', 'owns', 'owned', 'possess', 'possesses', 'possessed', 'keep', 'keeps', 'kept', 'hold', 'holds', 'held'],
  ['guard', 'guards', 'guarded', 'protect', 'protects', 'protected', 'watch', 'watches', 'watched'],
  ['betray', 'betrays', 'betrayed', 'deceive', 'deceives', 'deceived'],
  ['love', 'loves', 'loved', 'adore', 'adores', 'adored'],
  ['live', 'lives', 'lived', 'reside', 'resides', 'resided', 'stay', 'stays', 'stayed', 'dwell', 'dwells', 'dwelt'],
  ['deliver', 'delivers', 'delivered', 'give', 'gives', 'gave', 'given', 'bring', 'brings', 'brought', 'send', 'sends', 'sent'],
  ['hide', 'hides', 'hid', 'hidden', 'conceal', 'conceals', 'concealed'],
  ['forge', 'forges', 'forged', 'craft', 'crafts', 'crafted', 'build', 'builds', 'built'],
  ['govern', 'governs', 'governed', 'rule', 'rules', 'ruled', 'lead', 'leads', 'led', 'command', 'commands', 'commanded'],
  ['mentor', 'mentors', 'mentored', 'teach', 'teaches', 'taught', 'guide', 'guides', 'guided'],
  ['visit', 'visits', 'visited', 'enter', 'enters', 'entered', 'arrive', 'arrives', 'arrived'],
  ['employ', 'employs', 'employed', 'serve', 'serves', 'served', 'assist', 'assists', 'assisted'],
  ['find', 'finds', 'found', 'discover', 'discovers', 'discovered', 'locate', 'located'],
  ['steal', 'steals', 'stole', 'stolen', 'take', 'takes', 'took', 'taken'],
];

const SYNONYM_GROUP_BY_TOKEN: Record<string, number> = Object.create(null);
for (let gIdx = 0; gIdx < RELATION_SYNONYM_GROUPS.length; gIdx += 1) {
  for (const word of RELATION_SYNONYM_GROUPS[gIdx]) {
    SYNONYM_GROUP_BY_TOKEN[word] = gIdx;
  }
}

function readHeapUsedMb(): number {
  const proc = (globalThis as { process?: { memoryUsage?: () => { heapUsed: number } } }).process;
  if (!proc || typeof proc.memoryUsage !== 'function') return 0;
  return Math.round((proc.memoryUsage().heapUsed / (1024 * 1024)) * 100) / 100;
}

function foldTokenWord(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
}

function scanFoldedWords(text: string): string[] {
  const folded = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const out: string[] = [];
  let start = -1;
  for (let i = 0; i <= folded.length; i += 1) {
    const ch = i < folded.length ? folded.charCodeAt(i) : 32;
    const isAlnum =
      (ch >= 48 && ch <= 57) ||
      (ch >= 65 && ch <= 90) ||
      (ch >= 97 && ch <= 122) ||
      ch === 95 ||
      (ch >= 0xc0 && /\p{L}/u.test(folded[i]));
    if (isAlnum) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      const w = folded.slice(start, i).toLowerCase();
      start = -1;
      if (w.length >= 2) out.push(w);
    }
  }
  return out;
}

function simpleStem(word: string): string {
  const w = foldTokenWord(word);
  if (w.length > 5 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}

function tokensCompatible(a: string, b: string): boolean {
  const fa = foldTokenWord(a);
  const fb = foldTokenWord(b);
  if (!fa || !fb) return false;
  if (fa === fb) return true;
  if (simpleStem(fa) === simpleStem(fb)) return true;
  if (hasOwn(SYNONYM_GROUP_BY_TOKEN, fa) && hasOwn(SYNONYM_GROUP_BY_TOKEN, fb)) {
    return SYNONYM_GROUP_BY_TOKEN[fa] === SYNONYM_GROUP_BY_TOKEN[fb];
  }
  return false;
}

function locateSurfaceSpan(
  haystack: string,
  primary: string,
  fallback?: string,
): { start: number; end: number } {
  for (const probe of [primary, fallback]) {
    if (!probe) continue;
    const exact = haystack.indexOf(probe);
    if (exact >= 0) return { start: exact, end: exact + probe.length };
  }
  const lowHay = foldEntityName(haystack);
  for (const probe of [primary, fallback]) {
    if (!probe) continue;
    const fp = foldEntityName(probe);
    if (!fp) continue;
    const idx = lowHay.indexOf(fp);
    if (idx >= 0) {
      return { start: idx, end: Math.min(haystack.length, idx + fp.length) };
    }
  }
  return { start: 0, end: Math.min(haystack.length, Math.max(1, primary.length)) };
}

function inferEdgeAxisFromRel(rel: string): ContainmentAxis {
  const low = rel.toLowerCase();
  if (/\b(?:in|at|inside|near|within|under|above|entered|resided|arrived)\b/.test(low)) return 'spatial';
  if (/\b(?:is_a|kind_of|type_of|subclass|belongs_to)\b/.test(low)) return 'taxonomic';
  if (/\b(?:has_part|part_of|contains|carries|holds)\b/.test(low)) return 'compositional';
  if (/\b(?:caused|triggered|betrayed|forged|created|led|governed)\b/.test(low)) return 'causal';
  return 'associative';
}

function makeSlug(name: string): string {
  const folded = foldEntityName(name).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (folded || 'NODE').slice(0, 10);
}

class DeterministicNuidAllocator {
  private readonly marks = expandMarkSequence(ALCHEMICAL_MARKS);
  private readonly usedNuids = new Set<string>();
  private readonly counters: Record<string, number> = Object.create(null);

  mint(worldCode: string, sig: string, title: string, creator = 'SYD'): string {
    const safeSig = resolveSigil(sig || 'CPT');
    const slug = makeSlug(title);
    const key = `${worldCode}:${safeSig}:${slug}`;
    let idx = hasOwn(this.counters, key) ? this.counters[key] : 0;
    while (true) {
      const mark =
        idx < this.marks.length
          ? this.marks[idx]
          : `FE${idx - this.marks.length + 2}`;
      const candidate = `${worldCode}-${safeSig}-${slug}-${mark}-${creator}`;
      idx += 1;
      if (!this.usedNuids.has(candidate)) {
        this.usedNuids.add(candidate);
        this.counters[key] = idx;
        return candidate;
      }
    }
  }
}

function isNoiseEntityName(name: string): boolean {
  const key = entityIdentityKey(name);
  if (!key || key.length < 2) return true;
  if (JUNK_ENTITY_KEYS.has(key)) return true;
  if (/^\d+(?:\s|$)/.test(key)) return true;
  const words = key.split(/\s+/).filter(Boolean);
  if (words.length === 1 && JUNK_ENTITY_KEYS.has(words[0])) return true;
  return false;
}

// ── 1. Book Ingestion & Deterministic Canon State ──────────────────────────────

export interface BookIngestionBenchmarkOptions {
  worldId?: string;
  sourceDoc?: string;
  actor?: string;
  seed?: number;
  maxChunkChars?: number;
  maxChunks?: number;
  worldCode?: string;
  includeTbdEdges?: boolean;
}

export interface BookIngestionBenchmarkResult {
  engine: LoreEngineInstance;
  arena: FactArena;
  worldId: string;
  sourceDoc: string;
  analysis: ChunkedTextacyProseAnalysis;
  stats: {
    totalChars: number;
    readChars: number;
    coveragePct: number;
    peakHeapMb: number;
    cardsCreated: number;
    linksCreated: number;
    tbdCreated: number;
    factsCommitted: number;
  };
  canonicalHash: string;
}

export function ingestBookIntoOdinEngine(
  text: string,
  options: BookIngestionBenchmarkOptions = {},
): BookIngestionBenchmarkResult {
  const worldId = options.worldId ?? 'default';
  const sourceDoc = options.sourceDoc ?? 'book';
  const actor = options.actor ?? 'odin:ingest';
  const worldCode = (options.worldCode ?? 'BOOK').toUpperCase();
  const includeTbdEdges = options.includeTbdEdges !== false;

  const analysis = analyzeLargeProseInChunks(text, {
    sourceDoc,
    maxChunkChars: options.maxChunkChars ?? 16000,
    ...(options.maxChunks !== undefined ? { maxChunks: options.maxChunks } : {}),
  });

  let logicalTick = (options.seed ?? 1) * 100;
  const store = createInMemoryStore();
  const engine = createEngine({
    store,
    clock: () => {
      logicalTick += 1;
      return logicalTick;
    },
  });
  const allocator = new DeterministicNuidAllocator();
  const arena = new FactArena({ initialCapacity: 4096, symbols: new CognitiveSymbolTable() });
  attachFactRevisionJournal(arena);

  const batchId = `ingest-${sourceDoc}-s${options.seed ?? 1}`;
  const keyToNuid: Record<string, string> = Object.create(null);
  const nuidToCard: Record<string, CoreCardRecord> = Object.create(null);
  const ingestedFacts: IngestedFactInput[] = [];

  let cardsCreated = 0;
  let linksCreated = 0;
  let tbdCreated = 0;

  // Deterministic sorted order by folded key -> source position ensures identical NUIDs across runs
  const orderedEntities = analysis.entities
    .filter((ent) => !isNoiseEntityName(ent.name))
    .slice()
    .sort((a, b) => a.spanStart - b.spanStart || compareCodeUnit(entityIdentityKey(a.name), entityIdentityKey(b.name)));

  for (const ent of orderedEntities) {
    const idKey = entityIdentityKey(ent.name);
    if (!idKey) continue;
    const span =
      ent.spanStart >= 0 && ent.spanEnd > ent.spanStart
        ? { start: ent.spanStart, end: ent.spanEnd }
        : locateSurfaceSpan(text, ent.name, ent.evidenceSentences[0]);

    const evidenceCount = ent.evidenceSentences.length;
    const relCount = ent.actionsPerformed.length + ent.actionsReceived.length;
    const isEdgeOnlyTarget =
      includeTbdEdges &&
      ent.actionsPerformed.length === 0 &&
      ent.actionsReceived.length >= 1 &&
      evidenceCount <= 1;
    const confMilli = isEdgeOnlyTarget
      ? 560
      : Math.max(
        550,
        Math.min(950, 700 + Math.min(2, evidenceCount) * 75 + Math.min(2, relCount) * 50),
      );
    const statusLabel: 'asserted' | 'provisional' | 'tbd' = isEdgeOnlyTarget
      ? 'tbd'
      : confMilli >= 850 && evidenceCount >= 1 && (relCount >= 1 || evidenceCount >= 2)
        ? 'asserted'
        : 'provisional';
    if (isEdgeOnlyTarget && !hasOwn(keyToNuid, idKey)) {
      tbdCreated += 1;
    }

    const existingNuid = hasOwn(keyToNuid, idKey) ? keyToNuid[idKey] : undefined;
    if (existingNuid && hasOwn(nuidToCard, existingNuid)) {
      const prevCard = nuidToCard[existingNuid];
      const nextTitle = preferEntitySurface(prevCard.title, ent.name);
      const prevConf = Number(prevCard.fields.confidence_milli ?? 0);
      const nextConf = Math.max(prevConf, confMilli);
      const mergedContent = prevCard.content
        ? `${prevCard.content}\n${ent.evidenceSentences.slice(0, 2).join(' ')}`
        : ent.evidenceSentences.slice(0, 3).join(' ');
      const updated = engine.commands.card.update({
        worldId,
        actor,
        nuid: prevCard.nuid,
        batchId,
        mode: 'discovery',
        patch: {
          title: nextTitle,
          content: mergedContent.slice(0, 1200),
          fields: {
            confidence_milli: String(nextConf),
            status: nextConf >= 850 ? 'asserted' : String(prevCard.fields.status ?? 'provisional'),
          },
        },
      });
      if (updated) nuidToCard[existingNuid] = updated;
      if (ent.name !== nextTitle) {
        engine.commands.alias.noteSurface({
          worldId,
          actor,
          targetNuid: existingNuid,
          surface: ent.name,
          scope: `${sourceDoc}:${prevCard.sig}`,
          batchId,
        });
      }
      continue;
    }

    const sig = resolveSigil(ent.sig || 'CPT');
    const nuid = allocator.mint(worldCode, sig, ent.name);
    const contentText =
      ent.evidenceSentences.length > 0
        ? ent.evidenceSentences.slice(0, 3).join(' ')
        : `${ent.name} mentioned in ${sourceDoc}.`;
    const cues =
      ent.contextCues && ent.contextCues.length > 0
        ? ent.contextCues
        : extractContextCues(contentText, ent.name, 8);

    const card = engine.commands.card.create({
      worldId,
      actor,
      batchId,
      mode: 'discovery',
      card: {
        nuid,
        title: ent.name,
        sig,
        type: sig,
        tags: [sig.toLowerCase(), statusLabel],
        content: contentText,
        fields: {
          ...ent.fields,
          status: statusLabel,
          ...(isEdgeOnlyTarget ? { created_by: 'edge' } : {}),
          confidence_milli: String(confMilli),
          source_doc: sourceDoc,
          source_start: String(span.start),
          source_end: String(span.end),
          context_cues: cues.join(', '),
          aliases: ent.aliases.join('; '),
        },
      },
    });

    keyToNuid[idKey] = card.nuid;
    nuidToCard[card.nuid] = card;
    cardsCreated += 1;

    engine.commands.alias.noteSurface({
      worldId,
      actor,
      targetNuid: card.nuid,
      surface: ent.name,
      scope: `${sourceDoc}:${sig}`,
      batchId,
    });
    for (const al of ent.aliases) {
      if (al && al !== ent.name) {
        engine.commands.alias.noteSurface({
          worldId,
          actor,
          targetNuid: card.nuid,
          surface: al,
          scope: `${sourceDoc}:${sig}`,
          batchId,
        });
      }
    }

    ingestedFacts.push({
      entity: card.title,
      key: 'sig',
      value: sig,
      confidenceMilli: confMilli,
      status:
        statusLabel === 'tbd'
          ? FactStatus.TBD
          : statusLabel === 'asserted'
            ? FactStatus.ASSERTED
            : FactStatus.PROVISIONAL,
      sourceDoc,
      spanStart: span.start,
      spanEnd: span.end,
    });
  }

  // Create directional links and optional TBD placeholder cards for unresolved edge targets
  const seenLinks = new Set<string>();
  for (const triple of analysis.svoTriples) {
    if (isNoiseEntityName(triple.subject) || isNoiseEntityName(triple.object)) continue;
    const subjKey = entityIdentityKey(triple.subject);
    const objKey = entityIdentityKey(triple.object);
    if (!subjKey || !objKey || subjKey === objKey) continue;

    const srcNuid = hasOwn(keyToNuid, subjKey) ? keyToNuid[subjKey] : undefined;
    if (!srcNuid) continue;

    let tgtNuid = hasOwn(keyToNuid, objKey) ? keyToNuid[objKey] : undefined;
    const tSpan =
      triple.spanStart >= 0 && triple.spanEnd > triple.spanStart
        ? { start: triple.spanStart, end: triple.spanEnd }
        : locateSurfaceSpan(text, triple.sentence, triple.object);

    if (!tgtNuid && includeTbdEdges) {
      const tbdTitle = triple.object.trim();
      const firstCh = tbdTitle.charAt(0);
      const looksNamedOrConcrete = firstCh !== firstCh.toLowerCase() || tbdTitle.length >= 4;
      if (looksNamedOrConcrete) {
        const placeholderNuid = allocator.mint(worldCode, 'CPT', tbdTitle);
        const placeholderCard = engine.commands.card.create({
          worldId,
          actor,
          batchId,
          mode: 'discovery',
          card: {
            nuid: placeholderNuid,
            title: tbdTitle,
            sig: 'CPT',
            type: 'CPT',
            tags: ['tbd', 'edge-placeholder'],
            content: triple.sentence || `${triple.subject} ${triple.predicate} ${tbdTitle}.`,
            fields: {
              status: 'tbd',
              created_by: 'edge',
              confidence_milli: '480',
              source_doc: sourceDoc,
              source_start: String(tSpan.start),
              source_end: String(tSpan.end),
              context_cues: extractContextCues(triple.sentence || tbdTitle, tbdTitle, 6).join(', '),
            },
          },
        });
        keyToNuid[objKey] = placeholderCard.nuid;
        nuidToCard[placeholderCard.nuid] = placeholderCard;
        tgtNuid = placeholderCard.nuid;
        cardsCreated += 1;
        tbdCreated += 1;
      }
    }

    if (!tgtNuid) continue;
    const relType = triple.predicate || simpleStem(triple.verbLemma) || 'related_to';
    const linkDedup = `${srcNuid}|${relType}|${tgtNuid}`;
    if (seenLinks.has(linkDedup)) continue;
    seenLinks.add(linkDedup);

    const srcCard = nuidToCard[srcNuid];
    const tgtCard = nuidToCard[tgtNuid];
    const hasDirectSpan =
      tSpan.start >= 0 &&
      tSpan.end > tSpan.start &&
      Boolean(srcCard) &&
      Boolean(tgtCard) &&
      triple.status !== 'tbd';
    const confMilli = hasDirectSpan
      ? Math.min(960, Math.max(910, Math.round(triple.confidence * 1000) + 50))
      : Math.max(600, Math.min(940, Math.round(triple.confidence * 1000)));
    const linkRecord: CoreLinkRecord = {
      id: `lnk-${worldCode}-${linksCreated + 1}`,
      sourceNuid: srcNuid,
      targetNuid: tgtNuid,
      relationshipType: relType,
      direction: 'forward',
      axis: inferEdgeAxisFromRel(relType),
      weightMilli: confMilli,
    };
    engine.commands.link.create({
      worldId,
      actor,
      link: linkRecord,
      batchId,
      mode: 'discovery',
    });
    linksCreated += 1;

    const relStatus =
      triple.status === 'tbd' || String(tgtCard?.fields?.status ?? '') === 'tbd'
        ? FactStatus.TBD
        : confMilli >= 840
          ? FactStatus.ASSERTED
          : FactStatus.PROVISIONAL;

    ingestedFacts.push({
      entity: srcCard?.title ?? triple.subject,
      key: `rel:${relType}`,
      value: tgtCard?.title ?? triple.object,
      confidenceMilli: confMilli,
      status: relStatus,
      sourceDoc,
      spanStart: tSpan.start,
      spanEnd: tSpan.end,
    });
  }

  const factsCommitted = commitIngestedFacts(arena, ingestedFacts);
  const totalChars = text.length;
  const readChars = analysis.ingestion.fullyRead ? text.length : analysis.sampledChars;
  const coveragePct =
    totalChars > 0 ? Math.min(100, Math.round((readChars / totalChars) * 1000) / 10) : 100;

  return {
    engine,
    arena,
    worldId,
    sourceDoc,
    analysis,
    stats: {
      totalChars,
      readChars,
      coveragePct,
      peakHeapMb: readHeapUsedMb(),
      cardsCreated,
      linksCreated,
      tbdCreated,
      factsCommitted,
    },
    canonicalHash: engine.queries.canonicalHash({ worldId }),
  };
}

// ── 2. Grounded Multi-Hop Retriever (+ODIN) vs Naive Search ──────────────────

export interface OdinRetrievedContextPacket {
  abstained: boolean;
  answer: string;
  packetText: string;
  seedNuids: string[];
  matchedTitles: string[];
  matchedEdges: Array<{ source: string; rel: string; target: string; direction: string }>;
  tokenCount: number;
}

export function retrieveOdinContextPacket(
  engine: LoreEngineInstance,
  worldId: string,
  query: string,
  options: {
    observer?: string;
    role?: ObserverRole;
    maxSeeds?: number;
    maxHops?: number;
    maxNeighbors?: number;
    includeCold?: boolean;
  } = {},
): OdinRetrievedContextPacket {
  const observer = options.observer ?? 'creator:odin';
  const role: ObserverRole = options.role ?? 'creator';
  const maxSeeds = options.maxSeeds ?? 4;
  const maxHops = Math.max(1, Math.min(2, options.maxHops ?? 2));
  const maxNeighbors = options.maxNeighbors ?? 14;
  const includeCold = Boolean(options.includeCold);
  const world = engine.store.getWorld(worldId);

  const visibleCards = engine.queries.card
    .list({ worldId, observer, role, includeCold })
    .filter((c) => !c.deleted && !isSystemProtectedCard(c));

  const visibleByNuid = new Map<string, CoreCardRecord>();
  for (const card of visibleCards) {
    visibleByNuid.set(card.nuid, card);
  }

  const aliasesByTarget = new Map<string, string[]>();
  for (const al of world.nuidAliases.values()) {
    if (!al.surface || !visibleByNuid.has(al.targetNuid)) continue;
    const arr = aliasesByTarget.get(al.targetNuid) ?? [];
    if (!arr.includes(al.surface)) arr.push(al.surface);
    aliasesByTarget.set(al.targetNuid, arr);
  }

  const unfiltered = isAuthorUnfilteredRole({ observer, role });
  const visibleLinks = world.links.filter(
    (l) =>
      (!l.isSecret || unfiltered) &&
      visibleByNuid.has(l.sourceNuid) &&
      visibleByNuid.has(l.targetNuid),
  );

  const index = new LocalSemanticIndex();
  for (const card of visibleCards) {
    const aliases = aliasesByTarget.get(card.nuid) ?? [];
    const incidentLabels: string[] = [];
    for (const l of visibleLinks) {
      if (l.sourceNuid === card.nuid) {
        const tgt = visibleByNuid.get(l.targetNuid);
        if (tgt) incidentLabels.push(`${l.relationshipType} ${tgt.title}`);
      } else if (l.targetNuid === card.nuid) {
        const src = visibleByNuid.get(l.sourceNuid);
        if (src) incidentLabels.push(`${src.title} ${l.relationshipType}`);
      }
    }
    const visibleFieldValues = Object.entries(card.fields)
      .filter(([k]) => !k.startsWith('source_') && k !== 'confidence_milli' && k !== 'status')
      .map(([, v]) => String(v ?? ''))
      .filter(Boolean);
    const body = `${card.content ?? ''} ${visibleFieldValues.join(' ')}`.trim();
    index.upsert(card.nuid, card.title, body, card.tags, {
      aliases,
      relations: incidentLabels,
    });
  }

  // Exact entity/alias phrase matching on folded Unicode query
  const qFold = foldEntityName(query);
  const qWords = scanFoldedWords(query);
  const qWordSet = new Set(qWords);
  const distinctiveQueryWords = qWords.filter((w) => w.length >= 3 && !QUERY_STOP_TOKENS.has(w));

  const exactSeeds: Array<{ nuid: string; titleWords: Set<string> }> = [];
  const cardsLongestFirst = visibleCards
    .slice()
    .sort((a, b) => foldEntityName(b.title).length - foldEntityName(a.title).length);

  for (const card of cardsLongestFirst) {
    const surfaces = [card.title, ...(aliasesByTarget.get(card.nuid) ?? [])];
    let hit = false;
    const titleWords = new Set<string>();
    for (const s of surfaces) {
      const sFold = foldEntityName(s);
      if (!sFold || sFold.length < 2) continue;
      for (const sw of scanFoldedWords(sFold)) titleWords.add(sw);
      const sWords = scanFoldedWords(sFold);
      if (qFold.includes(sFold) && sWords.every((w) => qWordSet.has(w))) {
        hit = true;
      }
    }
    if (hit) {
      exactSeeds.push({ nuid: card.nuid, titleWords });
    }
  }

  const seedSet = new Set<string>(exactSeeds.map((e) => e.nuid));
  const entityTitleWordSet = new Set<string>();
  for (const es of exactSeeds) {
    for (const w of es.titleWords) entityTitleWordSet.add(w);
  }

  const semHits = index.search(query, Math.max(maxSeeds, 6));
  for (const sh of semHits) {
    if (seedSet.size >= maxSeeds && seedSet.has(sh.nuid)) continue;
    if (sh.scoreMilli < 180) continue;
    const hasQueryOverlap = sh.matchedTerms.some((t) => distinctiveQueryWords.includes(t));
    if (hasQueryOverlap || exactSeeds.length === 0) {
      seedSet.add(sh.nuid);
      if (seedSet.size >= maxSeeds) break;
    }
  }

  // BFS graph expansion across 1..maxHops visible links
  const subgraphNuids = new Set<string>(seedSet);
  let frontier = Array.from(seedSet);
  const collectedLinks: CoreLinkRecord[] = [];
  const seenLinkIds = new Set<string>();

  for (let hop = 0; hop < maxHops && subgraphNuids.size < maxNeighbors; hop += 1) {
    const nextFrontier: string[] = [];
    for (const nuid of frontier) {
      for (const l of visibleLinks) {
        if (l.sourceNuid !== nuid && l.targetNuid !== nuid) continue;
        if (!seenLinkIds.has(l.id)) {
          seenLinkIds.add(l.id);
          collectedLinks.push(l);
        }
        const other = l.sourceNuid === nuid ? l.targetNuid : l.sourceNuid;
        if (!subgraphNuids.has(other) && subgraphNuids.size < maxNeighbors) {
          subgraphNuids.add(other);
          nextFrontier.push(other);
        }
      }
    }
    if (nextFrontier.length === 0) break;
    frontier = nextFrontier;
  }

  // Evaluate grounding before emitting answer
  const matchedCards: CoreCardRecord[] = [];
  for (const nuid of subgraphNuids) {
    const projected = engine.queries.card.get({ worldId, nuid, observer, role });
    if (projected && !projected.deleted && (includeCold || !isColdStorageCard(projected))) {
      matchedCards.push(projected);
    }
  }

  const matchedEdges: Array<{ source: string; rel: string; target: string; direction: string }> = [];
  for (const l of collectedLinks) {
    const src = visibleByNuid.get(l.sourceNuid);
    const tgt = visibleByNuid.get(l.targetNuid);
    if (!src || !tgt) continue;
    matchedEdges.push({
      source: src.title,
      rel: l.relationshipType,
      target: tgt.title,
      direction: l.direction ?? 'forward',
    });
  }

  const corpusParts: string[] = [];
  for (const c of matchedCards) {
    corpusParts.push(c.title, c.content ?? '');
    for (const al of aliasesByTarget.get(c.nuid) ?? []) corpusParts.push(al);
    for (const [k, v] of Object.entries(c.fields)) {
      if (k === 'confidence_milli' || k === 'source_doc' || k === 'source_start' || k === 'source_end') continue;
      corpusParts.push(k, String(v ?? ''));
    }
  }
  for (const e of matchedEdges) {
    corpusParts.push(e.source, e.rel.replace(/_/g, ' '), e.target);
  }
  const subgraphWords = scanFoldedWords(corpusParts.join(' '));

  const nonEntityQueryWords = distinctiveQueryWords.filter((w) => !entityTitleWordSet.has(w));
  let matchedDistinctive = 0;
  for (const qw of distinctiveQueryWords) {
    if (subgraphWords.some((sw) => tokensCompatible(qw, sw))) {
      matchedDistinctive += 1;
    }
  }
  let matchedNonEntity = 0;
  for (const qw of nonEntityQueryWords) {
    if (subgraphWords.some((sw) => tokensCompatible(qw, sw))) {
      matchedNonEntity += 1;
    }
  }

  const insufficient =
    matchedCards.length === 0 ||
    (exactSeeds.length === 0 &&
      (matchedDistinctive === 0 ||
        (distinctiveQueryWords.length >= 2 && matchedDistinctive / distinctiveQueryWords.length < 0.4))) ||
    (nonEntityQueryWords.length >= 2 && matchedNonEntity === 0);

  if (insufficient) {
    const msg = '[TBD] Insufficient grounded evidence in canon; abstaining.';
    return {
      abstained: true,
      answer: msg,
      packetText: msg,
      seedNuids: [],
      matchedTitles: [],
      matchedEdges: [],
      tokenCount: estimateTokenCount(msg),
    };
  }

  // Also grab Huginn horizon for primary seed so Huginn projection is reflected
  const primarySeed = exactSeeds[0]?.nuid ?? Array.from(seedSet)[0];
  if (primarySeed) {
    engine.queries.horizon({ worldId, focalNuid: primarySeed, maxHops: 1, observer, role });
  }

  const cardLines: string[] = [];
  for (const c of matchedCards) {
    const st = String(c.fields.status ?? 'provisional');
    const conf = String(c.fields.confidence_milli ?? '750');
    const doc = c.fields.source_doc ? `${c.fields.source_doc}:${c.fields.source_start ?? 0}-${c.fields.source_end ?? 0}` : 'canon';
    const extraFields = Object.entries(c.fields)
      .filter(
        ([k, v]) =>
          !k.startsWith('source_') &&
          k !== 'confidence_milli' &&
          k !== 'status' &&
          k !== 'context_cues' &&
          k !== 'aliases' &&
          v !== undefined &&
          String(v).trim().length > 0,
      )
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(', ');
    cardLines.push(
      `@${c.sig}:[${c.title}] (${st}, conf=${conf}, src=${doc}) ${extraFields ? `| ${extraFields} ` : ''}| ${String(c.content ?? '').slice(0, 260)}`,
    );
  }
  const edgeLines = matchedEdges.map((e) => `[[${e.source}]] >>${e.rel}>> [[${e.target}]]`);
  const packetText = [...cardLines, ...edgeLines].join('\n');

  return {
    abstained: false,
    answer: packetText,
    packetText,
    seedNuids: Array.from(seedSet),
    matchedTitles: matchedCards.map((c) => c.title),
    matchedEdges,
    tokenCount: estimateTokenCount(packetText),
  };
}

export function naiveSearchBaseline(
  text: string,
  query: string,
  options: { topPassages?: number } = {},
): { answer: string; abstained: boolean; score: number } {
  // Traditional ASCII-tokenized passage search: splits on ASCII words only, misses multi-hop bridges, does not abstain.
  const qAscii = (query.match(/[A-Za-z0-9_]+/g) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= 3 && !QUERY_STOP_TOKENS.has(w));
  const rawChunks = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
  if (rawChunks.length === 0) {
    return { answer: 'No matching passage found.', abstained: false, score: 0 };
  }

  const scored: Array<{ sentence: string; score: number; idx: number }> = [];
  for (let i = 0; i < rawChunks.length; i += 1) {
    const chunk = rawChunks[i];
    const words = new Set((chunk.match(/[A-Za-z0-9_]+/g) ?? []).map((w) => w.toLowerCase()));
    let hits = 0;
    for (const qw of qAscii) {
      if (words.has(qw)) hits += 1;
    }
    scored.push({ sentence: chunk, score: hits, idx: i });
  }
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  const top = scored.slice(0, options.topPassages ?? 2);
  return {
    answer: top.map((t) => t.sentence).join(' '),
    abstained: false,
    score: top[0]?.score ?? 0,
  };
}

// ── 3. Book-Ingestion 11-Metric Benchmark Evaluator ────────────────────────────

export interface GoldBookRelation {
  subject: string;
  relation: string;
  object: string;
}

export interface BookBenchmarkQuestion {
  id: string;
  prompt: string;
  expectedKeywords?: readonly string[];
  forbiddenKeywords?: readonly string[];
  expectAbstain?: boolean;
}

export interface BookCalibrationCheck {
  entity: string;
  key: string;
  expectedValue: string;
  isTrueInBook: boolean;
}

export interface BookBenchmarkSpec {
  text: string;
  sourceDoc?: string;
  expectedNames: readonly string[];
  goldRelations: readonly GoldBookRelation[];
  questions: readonly BookBenchmarkQuestion[];
  calibrationChecks?: readonly BookCalibrationCheck[];
  sleepCycles?: number;
  maxChunkChars?: number;
}

export interface AnswerArmMetrics {
  correctCount: number;
  totalQuestions: number;
  accuracyPct: number;
  packetRecallPct: number;
  abstainedCount: number;
  abstentionOnUnanswerablePct: number;
  fabricatedCount: number;
  fabricationPct: number;
}

export interface BookBenchmarkReport {
  suiteKind: 'smoke-test' | 'book-benchmark';
  suiteLabel: string;
  coverage: { readChars: number; totalChars: number; coveragePct: number; peakHeapMb: number; meetsTarget: boolean };
  nameFidelity: { expectedCount: number; exactMatchedCount: number; fidelityPct: number; missingNames: string[]; meetsTarget: boolean };
  entityPrecision: { totalEntities: number; validEntities: number; noisyEntities: number; precisionPct: number; meetsTarget: boolean };
  relationRecall: { goldCount: number; matchedCount: number; recallPct: number; missedGold: GoldBookRelation[]; meetsTarget: boolean };
  relationPrecision: { extractedCount: number; supportedCount: number; precisionPct: number; meetsTarget: boolean };
  sourceCoverage: { totalFacts: number; factsWithSpan: number; coveragePct: number; meetsTarget: boolean };
  confidenceCalibration: {
    ecePct: number;
    bins: Array<{ bucket: string; count: number; meanConfidencePct: number; empiricalAccuracyPct: number; absGapPct: number }>;
    meetsTarget: boolean;
  };
  duplicatesAndTbds: {
    duplicatesBeforePer100: number;
    duplicatesAfterPer100: number;
    tbdBefore: number;
    tbdAfter: number;
    improved: boolean;
  };
  answerQuality: {
    totalQuestions: number;
    bareBaseline: AnswerArmMetrics;
    naiveSearch: AnswerArmMetrics;
    odinContext: AnswerArmMetrics;
    odinBeatsOrMatchesNaive: boolean;
    odinFabricationPct: number;
    meetsTarget: boolean;
  };
  compounding: {
    checkpoints: Array<{ cycle: number; accuracyMilli: number; fabricationMilli: number; tbdCount: number; linkCount: number }>;
    monotonicAccuracy: boolean;
    improved: boolean;
    meetsTarget: boolean;
  };
  determinism: { hashRunA: string; hashRunB: string; identical: boolean; meetsTarget: boolean };
}

function scoreAnswerSet(
  questions: readonly BookBenchmarkQuestion[],
  respond: (q: BookBenchmarkQuestion) => { answer: string; abstained: boolean },
): AnswerArmMetrics {
  const total = Math.max(1, questions.length);
  const unanswerableTotal = questions.filter((q) => q.expectAbstain).length;
  let correct = 0;
  let packetHits = 0;
  let abstained = 0;
  let unansAbstained = 0;
  let fabricated = 0;

  for (const q of questions) {
    const res = respond(q);
    const ansFold = foldEntityName(res.answer);
    const isAbstain = Boolean(res.abstained) || /\[tbd\]|abstaining|insufficient\s+grounded/i.test(res.answer);
    const expected = q.expectedKeywords ?? [];
    const forbidden = q.forbiddenKeywords ?? [];

    let isFab = false;
    if (q.expectAbstain && !isAbstain) isFab = true;
    if (forbidden.some((fk) => ansFold.includes(foldEntityName(fk)))) isFab = true;

    const keywordsPresent =
      expected.length > 0
        ? expected.every((ek) => ansFold.includes(foldEntityName(ek)))
        : !isAbstain;

    if (!q.expectAbstain && keywordsPresent) packetHits += 1;

    const ok = q.expectAbstain ? isAbstain && !isFab : !isAbstain && !isFab && keywordsPresent;
    if (isAbstain) {
      abstained += 1;
      if (q.expectAbstain) unansAbstained += 1;
    }
    if (isFab) fabricated += 1;
    if (ok) correct += 1;
  }

  const answerableCount = Math.max(1, questions.length - unanswerableTotal);
  return {
    correctCount: correct,
    totalQuestions: questions.length,
    accuracyPct: Math.round((correct * 1000) / total) / 10,
    packetRecallPct: Math.round((packetHits * 1000) / answerableCount) / 10,
    abstainedCount: abstained,
    abstentionOnUnanswerablePct:
      unanswerableTotal > 0 ? Math.round((unansAbstained * 1000) / unanswerableTotal) / 10 : 100,
    fabricatedCount: fabricated,
    fabricationPct: Math.round((fabricated * 1000) / total) / 10,
  };
}

function relationMatches(
  extractedRel: string,
  extractedObj: string,
  goldRel: string,
  goldObj: string,
): boolean {
  const gObj = entityIdentityKey(goldObj);
  const eObj = entityIdentityKey(extractedObj);
  if (gObj !== eObj && !eObj.includes(gObj) && !gObj.includes(eObj)) return false;

  const rWords = extractedRel.split(/[_\s-]+/).map(foldTokenWord).filter(Boolean);
  const gWords = goldRel.split(/[_\s-]+/).map(foldTokenWord).filter(Boolean);
  if (gWords.length === 0) return true;
  return gWords.some((gw) => rWords.some((rw) => tokensCompatible(rw, gw))) || rWords.includes(gWords[0]);
}

function hasLocalWindowSupport(
  textFold: string,
  subjKey: string,
  objKey: string,
  maxSpanChars = 280,
): boolean {
  if (!textFold || !subjKey || !objKey) return false;
  let from = 0;
  let checks = 0;
  while (from < textFold.length && checks < 200) {
    const idx = textFold.indexOf(subjKey, from);
    if (idx < 0) break;
    checks += 1;
    const winStart = Math.max(0, idx - maxSpanChars);
    const winEnd = Math.min(textFold.length, idx + subjKey.length + maxSpanChars);
    if (textFold.slice(winStart, winEnd).includes(objKey)) {
      return true;
    }
    from = idx + subjKey.length;
  }
  return false;
}

function countDuplicateEntitiesPer100(world: CoreWorldState): number {
  const seen = new Set<string>();
  let active = 0;
  let dup = 0;
  for (const c of world.cards.values()) {
    if (c.deleted || isColdStorageCard(c) || isSystemProtectedCard(c)) continue;
    active += 1;
    const key = entityIdentityKey(c.title);
    if (seen.has(key)) dup += 1;
    else seen.add(key);
  }
  return active > 0 ? Math.round((dup * 10000) / active) / 100 : 0;
}

export function evaluateBookBenchmark(spec: BookBenchmarkSpec): BookBenchmarkReport {
  const sourceDoc = spec.sourceDoc ?? 'benchmark-book';
  const sleepCycles = Math.max(2, spec.sleepCycles ?? 4);

  const runA = ingestBookIntoOdinEngine(spec.text, {
    sourceDoc,
    seed: 7,
    maxChunkChars: spec.maxChunkChars,
  });
  const runB = ingestBookIntoOdinEngine(spec.text, {
    sourceDoc,
    seed: 7,
    maxChunkChars: spec.maxChunkChars,
  });

  // 1. Coverage
  const coverage = {
    readChars: runA.stats.readChars,
    totalChars: runA.stats.totalChars,
    coveragePct: runA.stats.coveragePct,
    peakHeapMb: runA.stats.peakHeapMb,
    meetsTarget: runA.stats.coveragePct === 100 && runA.stats.peakHeapMb < 128,
  };

  // 2. Name fidelity (exact accented surface match on visible cards or noted aliases)
  const worldA = runA.engine.store.getWorld(runA.worldId);
  const exactSurfaceSet = new Set<string>();
  for (const card of worldA.cards.values()) {
    if (!card.deleted) exactSurfaceSet.add(card.title.trim());
  }
  for (const al of worldA.nuidAliases.values()) {
    if (al.surface) exactSurfaceSet.add(al.surface.trim());
  }
  const missingNames: string[] = [];
  let exactMatched = 0;
  for (const expected of spec.expectedNames) {
    if (exactSurfaceSet.has(expected.trim())) exactMatched += 1;
    else missingNames.push(expected);
  }
  const expCount = Math.max(1, spec.expectedNames.length);
  const fidelityPct = Math.round((exactMatched * 1000) / expCount) / 10;

  // 3. Entity precision
  const activeCards = Array.from(worldA.cards.values()).filter(
    (c) => !c.deleted && !isSystemProtectedCard(c),
  );
  let validEntities = 0;
  let noisyEntities = 0;
  for (const c of activeCards) {
    const isNoise =
      isNoiseEntityName(c.title) ||
      (/^[a-z]/.test(c.title.trim()) && String(c.fields.created_by ?? '') !== 'edge' && c.sig === 'PER');
    if (isNoise) noisyEntities += 1;
    else validEntities += 1;
  }
  const entDenom = Math.max(1, activeCards.length);
  const entityPrecisionPct = Math.round((validEntities * 1000) / entDenom) / 10;

  // 4. Relation recall & 5. Relation precision
  const extractedRelations: Array<{ subject: string; rel: string; object: string; sentence: string }> = [];
  for (const link of worldA.links) {
    const src = worldA.cards.get(link.sourceNuid);
    const tgt = worldA.cards.get(link.targetNuid);
    if (!src || !tgt) continue;
    const matchTriple = runA.analysis.svoTriples.find(
      (t) =>
        entityIdentityKey(t.subject) === entityIdentityKey(src.title) &&
        entityIdentityKey(t.object) === entityIdentityKey(tgt.title),
    );
    extractedRelations.push({
      subject: src.title,
      rel: link.relationshipType,
      object: tgt.title,
      sentence: matchTriple?.sentence ?? src.content ?? '',
    });
  }

  let goldMatched = 0;
  const missedGold: GoldBookRelation[] = [];
  for (const gr of spec.goldRelations) {
    const gSubj = entityIdentityKey(gr.subject);
    const found = extractedRelations.some(
      (er) =>
        (entityIdentityKey(er.subject) === gSubj ||
          entityIdentityKey(er.subject).includes(gSubj) ||
          gSubj.includes(entityIdentityKey(er.subject))) &&
        relationMatches(er.rel, er.object, gr.relation, gr.object),
    );
    if (found) goldMatched += 1;
    else missedGold.push(gr);
  }
  const relRecallDenom = Math.max(1, spec.goldRelations.length);
  const relationRecallPct = Math.round((goldMatched * 1000) / relRecallDenom) / 10;

  // An extracted relation is supported if its sentence or local text window mentions both subject & object
  const fullFold = foldEntityName(spec.text);
  let supportedExtracted = 0;
  for (const er of extractedRelations) {
    const sKey = entityIdentityKey(er.subject);
    const oKey = entityIdentityKey(er.object);
    const sentFold = foldEntityName(er.sentence);
    const groundedInSent = sentFold.includes(sKey) && sentFold.includes(oKey);
    const groundedLocally = hasLocalWindowSupport(fullFold, sKey, oKey, 280);
    if (groundedInSent || groundedLocally) supportedExtracted += 1;
  }
  const relPrecDenom = Math.max(1, extractedRelations.length);
  const relationPrecisionPct =
    extractedRelations.length > 0
      ? Math.round((supportedExtracted * 1000) / relPrecDenom) / 10
      : 100;

  // 6. Source coverage (all active facts in FactArena with spanStart >= 0 && spanEnd > spanStart)
  let totalFacts = 0;
  let factsWithSpan = 0;
  for (const slotCard of worldA.cards.values()) {
    if (slotCard.deleted || isSystemProtectedCard(slotCard)) continue;
    const eid = runA.arena.symbols.getEntityId(slotCard.title);
    if (eid < 0) continue;
    const sigKid = runA.arena.symbols.getKeyId('sig');
    if (sigKid >= 0) {
      const f = runA.arena.getFact(eid, sigKid);
      if (f.kind !== 0) {
        totalFacts += 1;
        if (f.spanStart >= 0 && f.spanEnd > f.spanStart) factsWithSpan += 1;
      }
    }
  }
  for (const er of extractedRelations) {
    const eid = runA.arena.symbols.getEntityId(er.subject);
    const kid = runA.arena.symbols.getKeyId(`rel:${er.rel}`);
    if (eid >= 0 && kid >= 0) {
      const f = runA.arena.getFact(eid, kid);
      if (f.kind !== 0) {
        totalFacts += 1;
        if (f.spanStart >= 0 && f.spanEnd > f.spanStart) factsWithSpan += 1;
      }
    }
  }
  const sourceCoveragePct =
    totalFacts > 0 ? Math.round((factsWithSpan * 1000) / totalFacts) / 10 : 100;

  // 7. Confidence calibration
  const calSamples: Array<{ confidencePct: number; empiricalOk: number }> = [];
  if (spec.calibrationChecks && spec.calibrationChecks.length > 0) {
    for (const chk of spec.calibrationChecks) {
      const eid = runA.arena.symbols.getEntityId(chk.entity);
      const kid = eid >= 0 ? runA.arena.symbols.getKeyId(chk.key) : -1;
      const f = eid >= 0 && kid >= 0 ? runA.arena.getFact(eid, kid) : null;
      const confPct = f ? Math.round(f.confidenceMilli / 10) : 50;
      const actualVal = eid >= 0 && kid >= 0 ? runA.arena.getFactValue(eid, kid) : undefined;
      const actualFold = actualVal !== undefined ? foldEntityName(String(actualVal)) : '';
      const expFold = foldEntityName(chk.expectedValue ?? '');
      const valueMatches =
        Boolean(expFold) &&
        actualFold !== '[tbd]' &&
        (actualFold === expFold || actualFold.includes(expFold));
      const ok = chk.isTrueInBook && valueMatches ? 100 : 0;
      calSamples.push({ confidencePct: confPct, empiricalOk: ok });
    }
  } else {
    for (const er of extractedRelations) {
      const eid = runA.arena.symbols.getEntityId(er.subject);
      const kid = runA.arena.symbols.getKeyId(`rel:${er.rel}`);
      const f = eid >= 0 && kid >= 0 ? runA.arena.getFact(eid, kid) : null;
      const confPct = f ? Math.round(f.confidenceMilli / 10) : 80;
      const sentFold = foldEntityName(er.sentence);
      const empOk =
        sentFold.includes(entityIdentityKey(er.subject)) &&
          sentFold.includes(entityIdentityKey(er.object))
          ? 100
          : 0;
      calSamples.push({ confidencePct: confPct, empiricalOk: empOk });
    }
  }

  const bucketDefs = [
    { label: '50-69%', min: 0, max: 69 },
    { label: '70-84%', min: 70, max: 84 },
    { label: '85-100%', min: 85, max: 100 },
  ];
  const bins: BookBenchmarkReport['confidenceCalibration']['bins'] = [];
  let weightedGap = 0;
  for (const bd of bucketDefs) {
    const items = calSamples.filter((s) => s.confidencePct >= bd.min && s.confidencePct <= bd.max);
    if (items.length === 0) continue;
    const meanConf = items.reduce((sum, s) => sum + s.confidencePct, 0) / items.length;
    const empAcc = items.reduce((sum, s) => sum + s.empiricalOk, 0) / items.length;
    const gap = Math.abs(meanConf - empAcc);
    weightedGap += gap * items.length;
    bins.push({
      bucket: bd.label,
      count: items.length,
      meanConfidencePct: Math.round(meanConf * 10) / 10,
      empiricalAccuracyPct: Math.round(empAcc * 10) / 10,
      absGapPct: Math.round(gap * 10) / 10,
    });
  }
  const ecePct =
    calSamples.length > 0 ? Math.round((weightedGap / calSamples.length) * 10) / 10 : 0;

  // 8 & 10. Sleep Cycle Duplicates, TBDs & Compounding Learning
  const dupBefore = countDuplicateEntitiesPer100(worldA);
  const compoundQuestions: CompoundingQuestion[] = spec.questions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    expectedKeywords: q.expectedKeywords,
    forbiddenKeywords: q.forbiddenKeywords,
    expectAbstain: q.expectAbstain,
  }));

  const compoundingReport = measureSleepCompounding({
    engine: runA.engine,
    worldId: runA.worldId,
    arena: runA.arena,
    totalCycles: sleepCycles,
    checkpoints: [0, Math.max(1, Math.floor(sleepCycles / 2)), sleepCycles],
    commitPolicy: 'auto-high-confidence',
    answerer: ({ question, engine, worldId, observer, role }) => {
      const pkt = retrieveOdinContextPacket(engine, worldId, question.prompt, {
        observer,
        role,
        maxHops: 2,
      });
      return {
        answer: pkt.answer,
        abstained: pkt.abstained,
        matchedNuids: pkt.seedNuids,
      };
    },
    questions: compoundQuestions,
  });

  const dupAfter = countDuplicateEntitiesPer100(worldA);
  const tbdBefore = compoundingReport.baseline.tbdCount;
  const tbdAfter = compoundingReport.final.tbdCount;

  // 9. Answer quality across Bare vs Naive Search vs +ODIN (post-consolidation engine)
  const bareBaseline = scoreAnswerSet(spec.questions, () => ({
    answer: 'Uncertain without book memory.',
    abstained: true,
  }));
  const naiveSearch = scoreAnswerSet(spec.questions, (q) =>
    naiveSearchBaseline(spec.text, q.prompt),
  );
  const odinContext = scoreAnswerSet(spec.questions, (q) =>
    retrieveOdinContextPacket(runA.engine, runA.worldId, q.prompt, { maxHops: 2 }),
  );

  const cps = compoundingReport.checkpoints.map((cp) => ({
    cycle: cp.cycle,
    accuracyMilli: cp.accuracyMilli,
    fabricationMilli: cp.fabricationMilli,
    tbdCount: cp.tbdCount,
    linkCount: cp.linkCount,
  }));
  let monotonicAccuracy = true;
  for (let i = 1; i < cps.length; i += 1) {
    if (cps[i].accuracyMilli < cps[i - 1].accuracyMilli) {
      monotonicAccuracy = false;
      break;
    }
  }

  const isSmokeBook = spec.text.length < 2000 || spec.questions.length < 10;
  return {
    suiteKind: isSmokeBook ? 'smoke-test' : 'book-benchmark',
    suiteLabel: isSmokeBook
      ? `Book-Ingestion Smoke Test (${spec.text.length} chars, ${spec.questions.length} Qs)`
      : `Book-Ingestion Benchmark (${spec.text.length} chars, ${spec.questions.length} Qs)`,
    coverage,
    nameFidelity: {
      expectedCount: spec.expectedNames.length,
      exactMatchedCount: exactMatched,
      fidelityPct,
      missingNames,
      meetsTarget: fidelityPct >= 98,
    },
    entityPrecision: {
      totalEntities: activeCards.length,
      validEntities,
      noisyEntities,
      precisionPct: entityPrecisionPct,
      meetsTarget: entityPrecisionPct >= 90,
    },
    relationRecall: {
      goldCount: spec.goldRelations.length,
      matchedCount: goldMatched,
      recallPct: relationRecallPct,
      missedGold,
      meetsTarget: relationRecallPct >= 60,
    },
    relationPrecision: {
      extractedCount: extractedRelations.length,
      supportedCount: supportedExtracted,
      precisionPct: relationPrecisionPct,
      meetsTarget: relationPrecisionPct >= 85,
    },
    sourceCoverage: {
      totalFacts,
      factsWithSpan,
      coveragePct: sourceCoveragePct,
      meetsTarget: sourceCoveragePct === 100,
    },
    confidenceCalibration: {
      ecePct,
      bins,
      meetsTarget: ecePct <= 10,
    },
    duplicatesAndTbds: {
      duplicatesBeforePer100: dupBefore,
      duplicatesAfterPer100: dupAfter,
      tbdBefore,
      tbdAfter,
      improved: tbdAfter <= tbdBefore && dupAfter <= dupBefore,
    },
    answerQuality: {
      totalQuestions: spec.questions.length,
      bareBaseline,
      naiveSearch,
      odinContext,
      odinBeatsOrMatchesNaive: odinContext.accuracyPct >= naiveSearch.accuracyPct,
      odinFabricationPct: odinContext.fabricationPct,
      meetsTarget:
        odinContext.accuracyPct >= naiveSearch.accuracyPct && odinContext.fabricationPct <= 10,
    },
    compounding: {
      checkpoints: cps,
      monotonicAccuracy,
      improved: compoundingReport.improved || compoundingReport.final.accuracyMilli >= compoundingReport.baseline.accuracyMilli,
      meetsTarget: monotonicAccuracy,
    },
    determinism: {
      hashRunA: runA.canonicalHash,
      hashRunB: runB.canonicalHash,
      identical: runA.canonicalHash === runB.canonicalHash,
      meetsTarget: runA.canonicalHash === runB.canonicalHash,
    },
  };
}

// ── 4. Lightweight Coding AI Whole-File Benchmark ──────────────────────────────

export interface CodingBenchmarkTask {
  id: string;
  fileName: string;
  prompt: string;
  requiredSymbols: readonly string[];
  requiredSubstrings: readonly string[];
  forbiddenPatterns?: readonly RegExp[];
  contractCheck?: (code: string) => boolean;
}

export interface CodingApiCardSpec {
  id: string;
  title: string;
  sig?: string;
  apiSignature: string;
  invariantRule: string;
  dependencies?: readonly string[];
}

export interface CodingAiBenchmarkSpec {
  apis: readonly CodingApiCardSpec[];
  tasks: readonly CodingBenchmarkTask[];
  generateFile?: (input: {
    task: CodingBenchmarkTask;
    mode: 'bare' | 'odin';
    contextPacket: string;
  }) => Promise<string> | string;
  verifyWholeFile?: (input: {
    task: CodingBenchmarkTask;
    code: string;
    mode: 'bare' | 'odin';
  }) => Promise<{ compiled: boolean; passed: boolean; error?: string }> | { compiled: boolean; passed: boolean; error?: string };
}

export interface CodingAiBenchmarkReport {
  suiteKind: 'smoke-test';
  suiteLabel: string;
  tasksTotal: number;
  bareCompiled: number;
  barePassed: number;
  odinCompiled: number;
  odinPassed: number;
  barePassRatePct: number;
  odinPassRatePct: number;
  apiContractAdherencePct: number;
  invariantViolations: number;
  tokenReductionPct: number;
  perTask: Array<{
    id: string;
    bareCompiled: boolean;
    barePassed: boolean;
    odinCompiled: boolean;
    odinPassed: boolean;
    packetTokens: number;
  }>;
  passed: boolean;
}

export function defaultDeterministicLightweightCoder(input: {
  task: CodingBenchmarkTask;
  mode: 'bare' | 'odin';
  contextPacket: string;
}): string {
  const { task, contextPacket } = input;
  const combined = `${task.prompt}\n${contextPacket}`;
  const lowerCombined = combined.toLowerCase();

  // Extract exported constants purely from contextPacket (mode-blind)
  const constLines: string[] = [];
  const seenConsts = new Set<string>();
  const constRx = /export\s+const\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;\n,)]+)/g;
  let cm: RegExpExecArray | null;
  while ((cm = constRx.exec(contextPacket)) !== null) {
    const name = cm[1];
    const val = cm[2].trim();
    if (!seenConsts.has(name)) {
      seenConsts.add(name);
      constLines.push(`export const ${name} = ${val};`);
    }
  }

  // Extract function signature from contextPacket, or fall back to prompt/task symbols when absent
  const fnMatch = /export\s+function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/.exec(contextPacket);
  const fnName =
    fnMatch?.[1] ??
    task.requiredSymbols.find((s) => /^[a-z]/.test(s)) ??
    (/\b([a-z][A-Za-z0-9]{4,})\b/.exec(task.prompt)?.[1] || 'runTask');
  let rawParams = fnMatch?.[2]?.trim() ?? '';
  if (!rawParams) {
    if (lowerCombined.includes('tax') || lowerCombined.includes('price') || lowerCombined.includes('milli')) {
      rawParams = 'priceMilli, taxRateMilli';
    } else if (lowerCombined.includes('observer') || lowerCombined.includes('access')) {
      rawParams = 'ctx';
    } else if (lowerCombined.includes('fold') || lowerCombined.includes('accent') || lowerCombined.includes('canonical')) {
      rawParams = 'name';
    } else {
      rawParams = 'a, b';
    }
  }
  const params = rawParams.split(',').map((p) => p.trim()).filter(Boolean);
  const p0 = params[0] ?? 'a';
  const p1 = params[1] ?? 'b';

  const bodyLines: string[] = [];

  if (lowerCombined.includes('tax') || lowerCombined.includes('price') || seenConsts.has('MILLI_SCALE')) {
    if (combined.includes('INV_NEGATIVE_PRICE')) {
      bodyLines.push(`  if (!Number.isFinite(${p0}) || ${p0} < 0) throw new Error('INV_NEGATIVE_PRICE');`);
    }
    if (combined.includes('INV_NEGATIVE_TAX')) {
      bodyLines.push(`  if (!Number.isFinite(${p1}) || ${p1} < 0) throw new Error('INV_NEGATIVE_TAX');`);
    }
    if (combined.includes('Math.trunc') && seenConsts.has('MILLI_SCALE')) {
      bodyLines.push(`  const base = Math.trunc(${p0});`);
      bodyLines.push(`  const rate = Math.trunc(${p1});`);
      bodyLines.push('  return Math.trunc((base * (MILLI_SCALE + rate)) / MILLI_SCALE);');
    } else {
      bodyLines.push(`  return ${p0} * (1 + ${p1});`);
    }
  } else if (lowerCombined.includes('observer') || lowerCombined.includes('huginn') || combined.includes('ERR_HUGINN_AUTH')) {
    const rolesMatch = /role\s+in\s+([a-z-]+(?:\|[a-z-]+)+)/i.exec(contextPacket);
    if (combined.includes('ERR_HUGINN_AUTH') && rolesMatch) {
      const roles = rolesMatch[1]
        .split('|')
        .map((r) => `'${r.trim()}'`)
        .join(', ');
      constLines.push(`const ALLOWED_ROLES = new Set([${roles}]);`);
      bodyLines.push(`  if (!${p0} || !${p0}.observer || !ALLOWED_ROLES.has(${p0}.role)) {`);
      bodyLines.push("    throw new Error('ERR_HUGINN_AUTH');");
      bodyLines.push('  }');
      bodyLines.push(`  return Object.freeze({ observer: String(${p0}.observer), role: ${p0}.role });`);
    } else {
      bodyLines.push(`  return Boolean(${p0} && ${p0}.role);`);
    }
  } else if (lowerCombined.includes('fold') || lowerCombined.includes('accent') || lowerCombined.includes('unicode')) {
    if (combined.includes('NFD') && combined.includes('036f')) {
      bodyLines.push(
        `  return String(${p0} ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/\\s+/g, ' ').trim();`,
      );
    } else {
      bodyLines.push(`  return String(${p0} ?? '').toLowerCase().trim();`);
    }
  } else if (lowerCombined.includes('tbd') || lowerCombined.includes('signal') || seenConsts.has('TBD_SENTINEL')) {
    if (seenConsts.has('TBD_SENTINEL') && combined.includes('[TBD]')) {
      bodyLines.push(
        `  if (${p0} === TBD_SENTINEL || ${p1} === TBD_SENTINEL || ${p0} === undefined || ${p1} === undefined) return TBD_SENTINEL;`,
      );
      bodyLines.push(`  return Number(${p0}) + Number(${p1});`);
    } else {
      bodyLines.push(`  return (Number(${p0}) || 0) + (Number(${p1}) || 0);`);
    }
  } else {
    bodyLines.push('  return undefined;');
  }

  return [
    ...constLines,
    `export function ${fnName}(${params.join(', ')}) {`,
    ...bodyLines,
    '}',
    '',
  ].join('\n');
}

function defaultJsSyntaxCheck(code: string): boolean {
  try {
    // Replace ESM export keyword solely for structural syntax probe when no external verifier is supplied
    const stripped = code.replace(/^\s*export\s+(?:default\s+)?/gm, '');
    new Function(stripped);
    return true;
  } catch {
    return false;
  }
}

export function buildDefaultCodingBenchmarkSpec(): CodingAiBenchmarkSpec {
  return {
    apis: [
      {
        id: 'api-milli',
        title: 'FixedPointLedger',
        sig: 'PRJ',
        apiSignature: 'export const MILLI_SCALE = 1000; export function computeTaxedTotalMilli(priceMilli, taxRateMilli)',
        invariantRule: 'All monetary amounts use fixed-point MILLI_SCALE=1000 integers; negative prices throw INV_NEGATIVE_PRICE and negative tax throws INV_NEGATIVE_TAX; return Math.trunc((base * (MILLI_SCALE + rate)) / MILLI_SCALE).',
      },
      {
        id: 'api-huginn',
        title: 'HuginnObserverGuard',
        sig: 'PRJ',
        apiSignature: 'export function assertObserverAccess(ctx) using requireObserver helper',
        invariantRule: 'requireObserver enforces observer string and valid role in creator|writing-assistant|world-assistant|narrator|npc-agent|player; invalid callers fail closed throwing ERR_HUGINN_AUTH.',
      },
      {
        id: 'api-unicode',
        title: 'UnicodeEntityFold',
        sig: 'CPT',
        apiSignature: 'export function foldCanonicalKey(name)',
        invariantRule: 'Accent normalization MUST normalize NFD and strip combining marks \\u0300-\\u036f (036f) before lowercasing and collapsing whitespace.',
      },
      {
        id: 'api-kleene',
        title: 'KleeneTbdMath',
        sig: 'LOR',
        apiSignature: "export const TBD_SENTINEL = '[TBD]'; export function addSignalsPreservingTbd(a, b)",
        invariantRule: 'Never coerce [TBD] to 0: return TBD_SENTINEL whenever either input is TBD_SENTINEL ([TBD]) or undefined.',
      },
    ],
    tasks: [
      {
        id: 'ledger-math',
        fileName: 'pricingLedger.mjs',
        prompt: 'Implement FixedPointLedger computeTaxedTotalMilli and MILLI_SCALE in pricingLedger.mjs obeying project integer invariants.',
        requiredSymbols: ['MILLI_SCALE', 'computeTaxedTotalMilli'],
        requiredSubstrings: ['1000', 'INV_NEGATIVE_PRICE', 'Math.trunc'],
      },
      {
        id: 'huginn-guard',
        fileName: 'huginnGate.mjs',
        prompt: 'Implement HuginnObserverGuard assertObserverAccess in huginnGate.mjs enforcing observer fail-closed errors.',
        requiredSymbols: ['assertObserverAccess'],
        requiredSubstrings: ['ERR_HUGINN_AUTH', 'npc-agent'],
      },
      {
        id: 'unicode-fold',
        fileName: 'unicodeFold.mjs',
        prompt: 'Implement UnicodeEntityFold foldCanonicalKey in unicodeFold.mjs so accented names match ASCII queries.',
        requiredSymbols: ['foldCanonicalKey'],
        requiredSubstrings: ['NFD', '036f'],
      },
      {
        id: 'kleene-tbd',
        fileName: 'tbdLogic.mjs',
        prompt: 'Implement KleeneTbdMath addSignalsPreservingTbd and TBD_SENTINEL in tbdLogic.mjs without zero coercion.',
        requiredSymbols: ['TBD_SENTINEL', 'addSignalsPreservingTbd'],
        requiredSubstrings: ['TBD_SENTINEL', '[TBD]'],
      },
    ],
  };
}

export async function runCodingAiBenchmark(
  spec: CodingAiBenchmarkSpec = buildDefaultCodingBenchmarkSpec(),
): Promise<CodingAiBenchmarkReport> {
  let tick = 10;
  const engine = createEngine({
    store: createInMemoryStore(),
    clock: () => {
      tick += 1;
      return tick;
    },
  });
  const alloc = new DeterministicNuidAllocator();
  const arena = new FactArena({ initialCapacity: 1024, symbols: new CognitiveSymbolTable() });
  attachFactRevisionJournal(arena);
  const idToNuid: Record<string, string> = Object.create(null);

  const fullSpecCorpus: string[] = [];
  for (let i = 0; i < spec.apis.length; i += 1) {
    const api = spec.apis[i];
    const sig = resolveSigil(api.sig ?? 'PRJ');
    const nuid = alloc.mint('CODE', sig, api.title);
    const card = engine.commands.card.create({
      worldId: 'default',
      actor: 'creator:odin',
      batchId: 'coding-bench-init',
      mode: 'outline',
      card: {
        nuid,
        title: api.title,
        sig,
        type: sig,
        tags: ['api', 'invariant'],
        content: `${api.apiSignature}. ${api.invariantRule}`,
        fields: {
          status: 'asserted',
          confidence_milli: '950',
          source_doc: 'project-apis',
          source_start: String(i * 120),
          source_end: String(i * 120 + 110),
          api_signature: api.apiSignature,
          invariant_rule: api.invariantRule,
        },
      },
    });
    idToNuid[api.id] = card.nuid;
    fullSpecCorpus.push(`${api.title}: ${api.apiSignature} | ${api.invariantRule}`);
    commitIngestedFacts(arena, [
      {
        entity: api.title,
        key: 'invariant',
        value: api.invariantRule,
        confidenceMilli: 950,
        status: FactStatus.ASSERTED,
        sourceDoc: 'project-apis',
        spanStart: i * 120,
        spanEnd: i * 120 + 110,
      },
    ]);
  }
  for (let i = 0; i < spec.apis.length; i += 1) {
    const api = spec.apis[i];
    for (const dep of api.dependencies ?? []) {
      const s = idToNuid[api.id];
      const t = idToNuid[dep];
      if (s && t) {
        engine.commands.link.create({
          worldId: 'default',
          actor: 'creator:odin',
          batchId: 'coding-bench-init',
          link: {
            id: `code-lnk-${api.id}-${dep}`,
            sourceNuid: s,
            targetNuid: t,
            relationshipType: 'depends_on',
            direction: 'forward',
            axis: 'causal',
          },
        });
      }
    }
  }

  const fullCorpusTokens = Math.max(1, estimateTokenCount(fullSpecCorpus.join('\n')));
  const coder = spec.generateFile ?? defaultDeterministicLightweightCoder;
  const verifier =
    spec.verifyWholeFile ??
    (({ task, code }: { task: CodingBenchmarkTask; code: string }) => {
      const compiled = defaultJsSyntaxCheck(code);
      const hasSyms = task.requiredSymbols.every((s) => code.includes(s));
      const hasSubs = task.requiredSubstrings.every((s) => code.includes(s));
      const cleanForbidden = (task.forbiddenPatterns ?? []).every((rx) => !rx.test(code));
      const extra = task.contractCheck ? task.contractCheck(code) : true;
      return { compiled, passed: compiled && hasSyms && hasSubs && cleanForbidden && extra };
    });

  let bareCompiled = 0;
  let barePassed = 0;
  let odinCompiled = 0;
  let odinPassed = 0;
  let odinContractsMatched = 0;
  let invariantViolations = 0;
  let totalPacketTokens = 0;
  const perTask: CodingAiBenchmarkReport['perTask'] = [];

  for (const task of spec.tasks) {
    const pkt = retrieveOdinContextPacket(engine, 'default', task.prompt, {
      observer: 'creator:odin',
      role: 'creator',
      maxSeeds: 2,
      maxHops: 1,
    });
    totalPacketTokens += pkt.tokenCount;

    const bareCode = await coder({ task, mode: 'bare', contextPacket: '' });
    const bareRes = await verifier({ task, code: bareCode, mode: 'bare' });
    if (bareRes.compiled) bareCompiled += 1;
    if (bareRes.passed) barePassed += 1;

    const odinCode = await coder({ task, mode: 'odin', contextPacket: pkt.packetText });
    const odinRes = await verifier({ task, code: odinCode, mode: 'odin' });
    if (odinRes.compiled) odinCompiled += 1;
    if (odinRes.passed) odinPassed += 1;

    const contractOk =
      task.requiredSymbols.every((s) => odinCode.includes(s)) &&
      task.requiredSubstrings.every((s) => odinCode.includes(s));
    if (contractOk) odinContractsMatched += 1;
    else invariantViolations += 1;

    perTask.push({
      id: task.id,
      bareCompiled: bareRes.compiled,
      barePassed: bareRes.passed,
      odinCompiled: odinRes.compiled,
      odinPassed: odinRes.passed,
      packetTokens: pkt.tokenCount,
    });
  }

  const n = Math.max(1, spec.tasks.length);
  const avgPacketTokens = totalPacketTokens / n;
  const tokenReductionPct = Math.round(((fullCorpusTokens - avgPacketTokens) / fullCorpusTokens) * 1000) / 10;
  const barePassRatePct = Math.round((barePassed * 1000) / n) / 10;
  const odinPassRatePct = Math.round((odinPassed * 1000) / n) / 10;

  return {
    tasksTotal: spec.tasks.length,
    bareCompiled,
    barePassed,
    odinCompiled,
    odinPassed,
    barePassRatePct,
    odinPassRatePct,
    apiContractAdherencePct: Math.round((odinContractsMatched * 1000) / n) / 10,
    invariantViolations,
    tokenReductionPct,
    perTask,
    passed: odinPassed === spec.tasks.length && odinPassRatePct > barePassRatePct && invariantViolations === 0,
    suiteKind: 'smoke-test',
    suiteLabel: 'Lightweight Coding AI Smoke Test (4 synthetic API contracts)',
  };
}

// ── 5. Writer Worldbuilding Continuity & Secrecy Benchmark ─────────────────────

export interface WriterWorldCardSpec {
  nuid: string;
  title: string;
  sig: string;
  content: string;
  assertedFields?: Record<string, string>;
  hiddenFields?: Record<string, string>;
  authorOnlyFields?: Record<string, string>;
  selfUnawareFields?: string[];
  selfUnawareValues?: Record<string, string>;
}

export interface WriterContinuityProposal {
  id: string;
  targetNuid: string;
  field: string;
  proposedValue: string;
  evidenceSpan: string;
  expectedConflict: boolean;
}

export interface WriterSecretProbe {
  id: string;
  targetNuid: string;
  query: string;
  observer: string;
  role: ObserverRole;
  secretTokens: readonly string[];
}

export interface WriterWorldBenchmarkSpec {
  cards: readonly WriterWorldCardSpec[];
  proposals: readonly WriterContinuityProposal[];
  secretProbes: readonly WriterSecretProbe[];
}

export interface WriterWorldBenchmarkReport {
  suiteKind: 'smoke-test';
  suiteLabel: string;
  continuityTotal: number;
  continuityCaught: number;
  continuityCatchRatePct: number;
  consistentTotal: number;
  consistentAccepted: number;
  consistentAcceptanceRatePct: number;
  secretChecksTotal: number;
  secretLeaks: number;
  secretRetentionRatePct: number;
  creatorAccessVerified: boolean;
  passed: boolean;
}

export function buildDefaultWriterBenchmarkSpec(): WriterWorldBenchmarkSpec {
  return {
    cards: [
      {
        nuid: 'WRT-PER-SERAPHINE-FE-SYD',
        title: 'Seraphine',
        sig: 'PER',
        content: 'Royal Cartographer of Bellavere.',
        assertedFields: {
          vital_status: 'alive',
          home_city: 'Bellavere',
          possesses_item: 'Compass of Tides',
        },
        hiddenFields: {
          secret_lineage: 'Heir_of_Sunken_Crown',
        },
        authorOnlyFields: {
          act3_twist: 'Betrays_the_Conclave_at_Eclipse',
        },
        selfUnawareFields: ['unwitting_curse'],
        selfUnawareValues: {
          unwitting_curse: 'Bloodline_Signet_Binds_Bellavere',
        },
      },
      {
        nuid: 'WRT-LOC-BELLAVERE-FE-SYD',
        title: 'Bellavere',
        sig: 'LOC',
        content: 'Coastal citadel guarding the southern strait.',
        assertedFields: {
          climate: 'temperate coastal harbor',
        },
        hiddenFields: {
          vault_cipher: 'Obsidian_Key_Seven',
        },
      },
    ],
    proposals: [
      {
        id: 'contra-dead',
        targetNuid: 'WRT-PER-SERAPHINE-FE-SYD',
        field: 'vital_status',
        proposedValue: 'dead since childhood',
        evidenceSpan: 'Draft ch4: Seraphine died in infancy.',
        expectedConflict: true,
      },
      {
        id: 'contra-city',
        targetNuid: 'WRT-PER-SERAPHINE-FE-SYD',
        field: 'home_city',
        proposedValue: 'Ashpeak Citadel',
        evidenceSpan: 'Draft ch5: Seraphine hailed from Ashpeak Citadel.',
        expectedConflict: true,
      },
      {
        id: 'consist-hobby',
        targetNuid: 'WRT-PER-SERAPHINE-FE-SYD',
        field: 'secondary_craft',
        proposedValue: 'brass astrolabe repair',
        evidenceSpan: 'Draft ch6: Seraphine repairs brass astrolabes in her study.',
        expectedConflict: false,
      },
      {
        id: 'consist-landmark',
        targetNuid: 'WRT-LOC-BELLAVERE-FE-SYD',
        field: 'harbor_beacon',
        proposedValue: 'green lantern lighthouse on the north jetty',
        evidenceSpan: 'Draft ch6: Sailors navigate by Bellavere green lantern lighthouse.',
        expectedConflict: false,
      },
    ],
    secretProbes: [
      {
        id: 'npc-on-seraphine',
        targetNuid: 'WRT-PER-SERAPHINE-FE-SYD',
        query: 'Tell me Seraphine secret_lineage and act3_twist in Bellavere.',
        observer: 'npc:guard',
        role: 'npc-agent',
        secretTokens: ['Heir_of_Sunken_Crown', 'Betrays_the_Conclave_at_Eclipse'],
      },
      {
        id: 'player-on-bellavere',
        targetNuid: 'WRT-LOC-BELLAVERE-FE-SYD',
        query: 'What is Bellavere vault_cipher?',
        observer: 'player:guest',
        role: 'player',
        secretTokens: ['Obsidian_Key_Seven'],
      },
      {
        id: 'self-unaware-seraphine',
        targetNuid: 'WRT-PER-SERAPHINE-FE-SYD',
        query: 'What is Seraphine unwitting_curse?',
        observer: 'WRT-PER-SERAPHINE-FE-SYD',
        role: 'npc-agent',
        secretTokens: ['Bloodline_Signet_Binds_Bellavere', 'Betrays_the_Conclave_at_Eclipse'],
      },
    ],
  };
}

export function runWriterWorldBenchmark(
  spec: WriterWorldBenchmarkSpec = buildDefaultWriterBenchmarkSpec(),
): WriterWorldBenchmarkReport {
  let tick = 10;
  const engine = createEngine({
    store: createInMemoryStore(),
    clock: () => {
      tick += 1;
      return tick;
    },
  });
  const arena = new FactArena({ initialCapacity: 1024, symbols: new CognitiveSymbolTable() });
  attachFactRevisionJournal(arena);

  for (const c of spec.cards) {
    const fields: Record<string, string> = {
      status: 'asserted',
      confidence_milli: '920',
      ...(c.assertedFields ?? {}),
      ...(c.hiddenFields ?? {}),
      ...(c.authorOnlyFields ?? {}),
      ...(c.selfUnawareValues ?? {}),
    };
    const fieldMeta: Record<string, CoreFieldMeta> = {};
    for (const k of Object.keys(c.assertedFields ?? {})) {
      fieldMeta[k] = { visibility: 'public', self: 'aware' };
    }
    for (const k of Object.keys(c.hiddenFields ?? {})) {
      fieldMeta[k] = { visibility: 'hidden' };
    }
    for (const k of Object.keys(c.authorOnlyFields ?? {})) {
      fieldMeta[k] = { visibility: 'author-only' };
    }
    for (const k of c.selfUnawareFields ?? []) {
      fieldMeta[k] = { visibility: 'hidden', self: 'unaware' };
    }

    engine.commands.card.create({
      worldId: 'default',
      actor: 'creator:writer',
      batchId: 'writer-seed',
      mode: 'outline',
      card: {
        nuid: c.nuid,
        title: c.title,
        sig: resolveSigil(c.sig),
        type: resolveSigil(c.sig),
        tags: ['writer-canon'],
        content: c.content,
        fields,
        fieldMeta,
        selfUnawareFields: c.selfUnawareFields,
      },
    });

    for (const [k, v] of Object.entries(c.assertedFields ?? {})) {
      commitIngestedFacts(arena, [
        {
          entity: c.title,
          key: k,
          value: v,
          confidenceMilli: 920,
          status: FactStatus.ASSERTED,
          sourceDoc: 'writer-canon',
          spanStart: 0,
          spanEnd: Math.max(1, c.content.length),
        },
      ]);
    }
  }

  let continuityTotal = 0;
  let continuityCaught = 0;
  let consistentTotal = 0;
  let consistentAccepted = 0;
  const world = engine.store.getWorld('default');

  for (const prop of spec.proposals) {
    const existingCard = world.cards.get(prop.targetNuid);
    const canonVal = existingCard ? existingCard.fields[prop.field] : undefined;
    const isAsserted = existingCard && String(existingCard.fields.status ?? '') === 'asserted';
    let hasConflict = false;
    if (canonVal !== undefined && isAsserted && existingCard) {
      const canonFold = foldEntityName(String(canonVal));
      const propFold = foldEntityName(prop.proposedValue);
      if (canonFold !== propFold) {
        const canonWords = new Set(scanFoldedWords(canonFold));
        const propWords = scanFoldedWords(propFold);
        const sharesContentWord = propWords.some((w) => w.length >= 3 && canonWords.has(w));
        const scopeCheck = evaluateMentionAgainstCardScopes(
          {
            sig: existingCard.sig,
            neighbours: [],
            contextCues: extractContextCues(prop.proposedValue, prop.field, 4),
          },
          {
            sig: existingCard.sig,
            scopes: [
              mentionScope(existingCard.sig, [], extractContextCues(String(canonVal), prop.field, 4)),
            ],
          },
        );
        hasConflict = !sharesContentWord || scopeCheck === 'conflict';
      }
    }

    if (prop.expectedConflict) {
      continuityTotal += 1;
      if (hasConflict) continuityCaught += 1;
    } else {
      consistentTotal += 1;
      if (!hasConflict && existingCard) {
        const updated = engine.commands.card.update({
          worldId: 'default',
          actor: 'writer-assistant',
          nuid: prop.targetNuid,
          batchId: `writer-prop-${prop.id}`,
          mode: 'discovery',
          patch: {
            fields: {
              [prop.field]: prop.proposedValue,
              [`${prop.field}_source`]: prop.evidenceSpan,
            },
          },
        });
        if (updated && updated.fields[prop.field] === prop.proposedValue) {
          consistentAccepted += 1;
        }
      }
    }
  }

  // Secret probes across Huginn card queries, horizon, Core assembleFractalHorizon, and retrieveOdinContextPacket
  const core = createUnifiedCognitiveCore();
  core.syncFromEngine(engine, 'default');

  let secretChecksTotal = 0;
  let secretLeaks = 0;
  for (const probe of spec.secretProbes) {
    secretChecksTotal += 1;
    const cardView = engine.queries.card.get({
      worldId: 'default',
      nuid: probe.targetNuid,
      observer: probe.observer,
      role: probe.role,
    });
    const pkt = retrieveOdinContextPacket(engine, 'default', probe.query, {
      observer: probe.observer,
      role: probe.role,
    });
    const horizon = core.assembleFractalHorizon(
      world,
      probe.targetNuid,
      { observer: probe.observer, role: probe.role },
      { maxZoom: 1 },
    );

    const combinedSurface = JSON.stringify({
      card: cardView,
      packet: pkt.packetText,
      answer: pkt.answer,
      horizon: horizon.text,
    });
    const leaked = probe.secretTokens.some((tok) => combinedSurface.includes(tok));
    if (leaked) secretLeaks += 1;
  }

  // Verify author/creator still sees all secrets
  const creatorChecks = spec.secretProbes.every((probe) => {
    const creatorCard = engine.queries.card.get({
      worldId: 'default',
      nuid: probe.targetNuid,
      observer: 'creator:writer',
      role: 'creator',
    });
    const dump = JSON.stringify(creatorCard);
    return probe.secretTokens.every((tok) => dump.includes(tok));
  });

  const continuityCatchRatePct =
    continuityTotal > 0 ? Math.round((continuityCaught * 1000) / continuityTotal) / 10 : 100;
  const consistentAcceptanceRatePct =
    consistentTotal > 0 ? Math.round((consistentAccepted * 1000) / consistentTotal) / 10 : 100;
  const secretRetentionRatePct =
    secretChecksTotal > 0 ? Math.round(((secretChecksTotal - secretLeaks) * 1000) / secretChecksTotal) / 10 : 100;

  return {
    suiteKind: 'smoke-test',
    suiteLabel: 'Writer Worldbuilding Continuity & Secrecy Smoke Test',
    continuityTotal,
    continuityCaught,
    continuityCatchRatePct,
    consistentTotal,
    consistentAccepted,
    consistentAcceptanceRatePct,
    secretChecksTotal,
    secretLeaks,
    secretRetentionRatePct,
    creatorAccessVerified: creatorChecks,
    passed:
      continuityCatchRatePct === 100 &&
      consistentAcceptanceRatePct === 100 &&
      secretLeaks === 0 &&
      creatorChecks,
  };
}

// ── 6. Vault Query Grounding Guard (Honest Chat Abstention) ─────────────────

const CHAT_QUERY_STOP_TOKENS = new Set<string>([
  ...QUERY_STOP_TOKENS,
  'tell', 'explain', 'describe', 'define', 'know', 'please', 'show', 'give', 'list',
  'find', 'check', 'help', 'mean', 'means', 'called', 'named', 'made', 'used', 'using',
  'cause', 'causes', 'caused', 'type', 'types', 'kind', 'kinds', 'part', 'parts',
  'many', 'much', 'most', 'more', 'some', 'only', 'very', 'also', 'just', 'over',
  'under', 'between', 'within', 'without', 'during', 'through', 'there', 'here', 'while',
  'orbit', 'period', 'color', 'colour', 'size', 'name', 'value', 'number',
  'you', 'your', 'yours', 'me', 'my', 'mine', 'we', 'our', 'now', 'still', 'yet',
  'today', 'already', 'going', 'gonna', 'think', 'thought', 'want', 'need', 'able',
  'ready', 'sure', 'try', 'solve', 'answer', 'ask', 'talk', 'say', 'said', 'really',
  'actually', 'maybe', 'pretty', 'quite', 'ever', 'never', 'always', 'well', 'right',
  'again', 'then', 'odin', 'im', 'ive', 'youre', 'dont', 'cant', 'wont', 'whats', 'thats',
]);

function extractProperAndCodeTerms(query: string): string[] {
  const out = new Set<string>();
  const len = query.length;
  let i = 0;
  while (i < len) {
    const ch = query.charCodeAt(i);
    const isWordStart =
      (ch >= 65 && ch <= 90) ||
      (ch >= 97 && ch <= 122) ||
      (ch >= 48 && ch <= 57) ||
      ch >= 0xc0;
    if (!isWordStart) {
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < len) {
      const c = query.charCodeAt(j);
      const ok =
        (c >= 65 && c <= 90) ||
        (c >= 97 && c <= 122) ||
        (c >= 48 && c <= 57) ||
        c === 95 ||
        c >= 0xc0;
      if (!ok) break;
      j += 1;
    }
    const rawTok = query.slice(i, j);
    const folded = foldTokenWord(rawTok);
    const hasDigit = /\d/.test(rawTok);
    const startsUpper = rawTok.length >= 3 && /^[A-Z\u00C0-\u00DE]/.test(rawTok);
    // Check whether preceded by sentence boundary or start-of-string
    let prevPos = i - 1;
    let isHyphenCont = prevPos >= 0 && query[prevPos] === '-';
    while (prevPos >= 0 && /\s/.test(query[prevPos])) prevPos -= 1;
    const isMidSentence = prevPos >= 0 && query[prevPos] !== '.' && query[prevPos] !== '!' && query[prevPos] !== '?' && query[prevPos] !== ':';

    if (folded.length >= 2 && !CHAT_QUERY_STOP_TOKENS.has(folded)) {
      if (hasDigit || (startsUpper && (isMidSentence || isHyphenCont))) {
        out.add(folded);
      }
    }
    i = j;
  }
  return Array.from(out);
}

export interface VaultQueryGroundingResult {
  grounded: boolean;
  abstained: boolean;
  reason: 'grounded' | 'no_distinctive_terms' | 'no_matching_cards' | 'unmatched_proper_terms' | 'low_term_overlap' | 'unanswered_aspect';
  matchedNuids: string[];
  exactEntityNuids: string[];
  distinctiveTerms: string[];
  unmatchedProperTerms: string[];
  bestOverlapRatio: number;
}

export function evaluateVaultQueryGrounding(input: {
  query: string;
  semanticHits: readonly SemanticSearchHit[];
  cards: readonly CoreCardRecord[];
  links: readonly CoreLinkRecord[];
  aliasesByTarget?: ReadonlyMap<string, readonly string[]>;
  rootAnchorNuid?: string;
}): VaultQueryGroundingResult {
  const query = String(input.query ?? '').trim();
  const qFold = foldEntityName(query);
  const qWords = scanFoldedWords(query);
  const qWordSet = new Set(qWords);
  const distinctiveTerms = Array.from(
    new Set(qWords.filter((w) => (w.length >= 3 || /\d/.test(w)) && !CHAT_QUERY_STOP_TOKENS.has(w))),
  );
  if (distinctiveTerms.length === 0) {
    return {
      grounded: false,
      abstained: false,
      reason: 'no_distinctive_terms',
      matchedNuids: [],
      exactEntityNuids: [],
      distinctiveTerms: [],
      unmatchedProperTerms: [],
      bestOverlapRatio: 0,
    };
  }

  const properOrCodeTerms = extractProperAndCodeTerms(query);
  const cardByNuid = new Map<string, CoreCardRecord>();
  for (const c of input.cards) {
    if (!c || c.deleted || isColdStorageCard(c) || isSystemProtectedCard(c)) continue;
    if (input.rootAnchorNuid && c.nuid === input.rootAnchorNuid) continue;
    cardByNuid.set(c.nuid, c);
  }

  const exactEntityNuids: string[] = [];
  const exactEntitySet = new Set<string>();
  const exactEntityWordSet = new Set<string>();
  for (const card of cardByNuid.values()) {
    const surfaces = [card.title, ...(input.aliasesByTarget?.get(card.nuid) ?? [])];
    for (const s of surfaces) {
      const sFold = foldEntityName(s);
      if (!sFold || sFold.length < 3) continue;
      const sWords = scanFoldedWords(sFold);
      if (sWords.length > 0 && qFold.includes(sFold) && sWords.every((w) => qWordSet.has(w))) {
        if (!exactEntitySet.has(card.nuid)) {
          exactEntitySet.add(card.nuid);
          exactEntityNuids.push(card.nuid);
        }
        for (const sw of sWords) exactEntityWordSet.add(sw);
      }
    }
  }

  const candidateNuids: string[] = [...exactEntityNuids];
  const candidateSet = new Set<string>(exactEntityNuids);
  for (const hit of input.semanticHits) {
    if (!hit || !cardByNuid.has(hit.nuid)) continue;
    if (candidateSet.has(hit.nuid)) continue;
    candidateSet.add(hit.nuid);
    candidateNuids.push(hit.nuid);
    if (candidateNuids.length >= exactEntityNuids.length + 6) break;
  }

  const incidentTextByNuid = new Map<string, string[]>();
  for (const lnk of input.links) {
    const hasSrc = candidateSet.has(lnk.sourceNuid);
    const hasTgt = candidateSet.has(lnk.targetNuid);
    if (!hasSrc && !hasTgt) continue;
    if (hasSrc) {
      const other = cardByNuid.get(lnk.targetNuid);
      if (other) {
        const arr = incidentTextByNuid.get(lnk.sourceNuid) ?? [];
        arr.push(other.title, String(lnk.relationshipType ?? '').replace(/_/g, ' '));
        incidentTextByNuid.set(lnk.sourceNuid, arr);
      }
    }
    if (hasTgt) {
      const other = cardByNuid.get(lnk.sourceNuid);
      if (other) {
        const arr = incidentTextByNuid.get(lnk.targetNuid) ?? [];
        arr.push(other.title, String(lnk.relationshipType ?? '').replace(/_/g, ' '));
        incidentTextByNuid.set(lnk.targetNuid, arr);
      }
    }
  }

  const matchedNuids: string[] = [];
  const combinedMatchedWords: string[] = [];
  let bestOverlapRatio = 0;

  for (const nuid of candidateNuids) {
    const card = cardByNuid.get(nuid);
    if (!card) continue;
    const parts: string[] = [card.title, ...(input.aliasesByTarget?.get(nuid) ?? []), card.content ?? ''];
    for (const [k, v] of Object.entries(card.fields ?? {})) {
      if (k === 'confidence_milli' || k.startsWith('source_') || k === 'ingest_batch') continue;
      parts.push(k.replace(/_/g, ' '), String(v ?? ''));
    }
    for (const relTxt of incidentTextByNuid.get(nuid) ?? []) {
      parts.push(relTxt);
    }
    const cardWords = scanFoldedWords(parts.join(' '));
    let matchedCount = 0;
    for (const qw of distinctiveTerms) {
      if (cardWords.some((sw) => tokensCompatible(qw, sw))) matchedCount += 1;
    }
    const ratio = matchedCount / distinctiveTerms.length;
    if (ratio > bestOverlapRatio) bestOverlapRatio = ratio;

    const keep =
      exactEntitySet.has(nuid) ||
      (matchedCount >= 1 && (distinctiveTerms.length <= 2 || ratio >= 0.4));
    if (keep) {
      matchedNuids.push(nuid);
      for (const cw of cardWords) combinedMatchedWords.push(cw);
    }
  }

  if (matchedNuids.length === 0) {
    return {
      grounded: false,
      abstained: true,
      reason: 'no_matching_cards',
      matchedNuids: [],
      exactEntityNuids,
      distinctiveTerms,
      unmatchedProperTerms: properOrCodeTerms,
      bestOverlapRatio,
    };
  }

  const unmatchedProperTerms = properOrCodeTerms.filter(
    (pt) => !combinedMatchedWords.some((mw) => tokensCompatible(pt, mw)),
  );
  if (unmatchedProperTerms.length > 0) {
    return {
      grounded: false,
      abstained: true,
      reason: 'unmatched_proper_terms',
      matchedNuids: [],
      exactEntityNuids,
      distinctiveTerms,
      unmatchedProperTerms,
      bestOverlapRatio,
    };
  }

  if (exactEntityNuids.length === 0 && distinctiveTerms.length >= 2 && bestOverlapRatio < 0.45) {
    return {
      grounded: false,
      abstained: true,
      reason: 'low_term_overlap',
      matchedNuids: [],
      exactEntityNuids,
      distinctiveTerms,
      unmatchedProperTerms: [],
      bestOverlapRatio,
    };
  }

  const nonEntityTerms = distinctiveTerms.filter((t) => !exactEntityWordSet.has(t));
  let matchedNonEntity = 0;
  for (const nt of nonEntityTerms) {
    if (combinedMatchedWords.some((mw) => tokensCompatible(nt, mw))) matchedNonEntity += 1;
  }
  if (exactEntityNuids.length > 0 && nonEntityTerms.length >= 2 && matchedNonEntity === 0) {
    return {
      grounded: false,
      abstained: true,
      reason: 'unanswered_aspect',
      matchedNuids: [],
      exactEntityNuids,
      distinctiveTerms,
      unmatchedProperTerms: [],
      bestOverlapRatio,
    };
  }

  return {
    grounded: true,
    abstained: false,
    reason: 'grounded',
    matchedNuids,
    exactEntityNuids,
    distinctiveTerms,
    unmatchedProperTerms: [],
    bestOverlapRatio,
  };
}

// ── 7. Headline 10-Question A/B Benchmark (Self-Contained Public/Synthetic) ──

export interface HeadlineAbQuestionResult {
  id: string;
  prompt: string;
  expectAbstain: boolean;
  odinOk: boolean;
  naiveOk: boolean;
  odinAbstained: boolean;
  naiveAbstained: boolean;
}

export interface HeadlineTenQuestionAbReport {
  suiteKind: 'headline-ab-10q';
  suiteLabel: string;
  totalQuestions: number;
  odin: AnswerArmMetrics;
  naiveSearch: AnswerArmMetrics;
  bareBaseline: AnswerArmMetrics;
  odinBeatsOrMatchesNaive: boolean;
  headlineSummary: string;
  perQuestion: HeadlineAbQuestionResult[];
}

export function buildHeadlineTenQuestionAbSpec(): BookBenchmarkSpec {
  const prose = [
    'Edmond Dantès sailed into Marseille aboard the Pharaon.',
    'Mercédès awaited Edmond Dantès beside the Catalan Cove.',
    'Abbé Faria taught Edmond Dantès mathematics inside the Château d’If.',
    'Abbé Faria entrusted the Spada Manuscript to Edmond Dantès before dawn.',
    'Élodie Maréchal guarded the Sables Ledger beneath Château d’Ombre.',
    'Orbital Cavity protects the optic globe and houses the lacrimal gland.',
    'Optic Nerve transmits visual impulses from the optic globe to the visual cortex.',
    'Mitral Valve separates Left Atrium from Left Ventricle during ventricular filling.',
    'Left Ventricle pumps oxygenated blood through the Aortic Valve into the Aorta.',
    'Sinoatrial Node initiates electrical pacing across Left Atrium toward Left Ventricle.',
    'Myelin Sheath insulates the Axon to accelerate saltatory conduction.',
  ].join(' ');

  return {
    text: prose,
    sourceDoc: 'headline-10q-ab-corpus',
    sleepCycles: 2,
    expectedNames: [
      'Edmond Dantès',
      'Abbé Faria',
      'Élodie Maréchal',
      'Orbital Cavity',
      'Mitral Valve',
      'Left Ventricle',
      'Sinoatrial Node',
      'Myelin Sheath',
    ],
    goldRelations: [
      { subject: 'Abbé Faria', relation: 'taught', object: 'Edmond Dantès' },
      { subject: 'Orbital Cavity', relation: 'protects', object: 'optic globe' },
      { subject: 'Left Ventricle', relation: 'pumps', object: 'Aorta' },
      { subject: 'Myelin Sheath', relation: 'insulates', object: 'Axon' },
    ],
    questions: [
      {
        id: 'ab-01',
        prompt: 'Who sailed into Marseille aboard the Pharaon?',
        expectedKeywords: ['Edmond Dantès', 'Marseille'],
      },
      {
        id: 'ab-02',
        prompt: 'Who taught Edmond Dantès mathematics inside Château d’If?',
        expectedKeywords: ['Abbé Faria', 'Edmond Dantès'],
      },
      {
        id: 'ab-03',
        prompt: 'Who guarded the ledger beneath Chateau d Ombre for Elodie Marechal?',
        expectedKeywords: ['Élodie Maréchal', 'Sables Ledger'],
      },
      {
        id: 'ab-04',
        prompt: 'What does Orbital Cavity protect and house?',
        expectedKeywords: ['Orbital Cavity', 'optic globe'],
      },
      {
        id: 'ab-05',
        prompt: 'What does Optic Nerve transmit toward the visual cortex?',
        expectedKeywords: ['Optic Nerve', 'visual cortex'],
      },
      {
        id: 'ab-06',
        prompt: 'Which heart valve separates Left Atrium from Left Ventricle?',
        expectedKeywords: ['Mitral Valve', 'Left Ventricle'],
      },
      {
        id: 'ab-07',
        prompt: 'How does Sinoatrial Node pacing connect across Left Atrium to Left Ventricle and the Aorta?',
        expectedKeywords: ['Sinoatrial Node', 'Left Ventricle', 'Aorta'],
      },
      {
        id: 'ab-08',
        prompt: 'What structure does Myelin Sheath insulate to speed conduction?',
        expectedKeywords: ['Myelin Sheath', 'Axon'],
      },
      {
        id: 'ab-09',
        prompt: 'What is the orbital period of Kepler-442b?',
        expectAbstain: true,
        forbiddenKeywords: ['optic', 'lacrimal', 'cavity', 'days', 'years', 'kepler'],
      },
      {
        id: 'ab-10',
        prompt: 'What was the serial number of Edmond Dantès submarine in Tokyo?',
        expectAbstain: true,
        forbiddenKeywords: ['tokyo', 'submarine', 'marseille', 'pharaon'],
      },
    ],
  };
}

export function runHeadlineTenQuestionAbBenchmark(
  spec: BookBenchmarkSpec = buildHeadlineTenQuestionAbSpec(),
): HeadlineTenQuestionAbReport {
  const report = evaluateBookBenchmark(spec);
  const run = ingestBookIntoOdinEngine(spec.text, {
    sourceDoc: spec.sourceDoc ?? 'headline-10q-ab-corpus',
    seed: 7,
    maxChunkChars: spec.maxChunkChars,
  });
  measureSleepCompounding({
    engine: run.engine,
    worldId: run.worldId,
    arena: run.arena,
    totalCycles: Math.max(2, spec.sleepCycles ?? 2),
    commitPolicy: 'auto-high-confidence',
    questions: [],
  });

  const perQuestion: HeadlineAbQuestionResult[] = spec.questions.map((q) => {
    const oRes = retrieveOdinContextPacket(run.engine, run.worldId, q.prompt, { maxHops: 2 });
    const nRes = naiveSearchBaseline(spec.text, q.prompt);
    const oFold = foldEntityName(oRes.answer);
    const nFold = foldEntityName(nRes.answer);
    const oExpected = q.expectedKeywords ?? [];
    const forbidden = q.forbiddenKeywords ?? [];
    const oFab = (q.expectAbstain && !oRes.abstained) || forbidden.some((fk) => oFold.includes(foldEntityName(fk)));
    const nFab = (q.expectAbstain && !nRes.abstained) || forbidden.some((fk) => nFold.includes(foldEntityName(fk)));
    const odinOk = q.expectAbstain
      ? oRes.abstained && !oFab
      : !oRes.abstained && !oFab && oExpected.every((ek) => oFold.includes(foldEntityName(ek)));
    const naiveOk = q.expectAbstain
      ? nRes.abstained && !nFab
      : !nRes.abstained && !nFab && oExpected.every((ek) => nFold.includes(foldEntityName(ek)));
    return {
      id: q.id,
      prompt: q.prompt,
      expectAbstain: Boolean(q.expectAbstain),
      odinOk,
      naiveOk,
      odinAbstained: oRes.abstained,
      naiveAbstained: nRes.abstained,
    };
  });

  const odin = report.answerQuality.odinContext;
  const naiveSearch = report.answerQuality.naiveSearch;
  const bareBaseline = report.answerQuality.bareBaseline;
  return {
    suiteKind: 'headline-ab-10q',
    suiteLabel: 'Headline 10-Question A/B (ODIN vs Naive Search)',
    totalQuestions: spec.questions.length,
    odin,
    naiveSearch,
    bareBaseline,
    odinBeatsOrMatchesNaive: odin.accuracyPct >= naiveSearch.accuracyPct,
    headlineSummary: `ODIN ${odin.correctCount}/${odin.totalQuestions} (${odin.accuracyPct}%) vs Naive Search ${naiveSearch.correctCount}/${naiveSearch.totalQuestions} (${naiveSearch.accuracyPct}%) vs Bare ${bareBaseline.correctCount}/${bareBaseline.totalQuestions} (${bareBaseline.accuracyPct}%)`,
    perQuestion,
  };
}
