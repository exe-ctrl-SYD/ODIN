// @target: /packages/core/src/cognition/situationalCortex.ts [new file] | @lang: typescript | @theory: Situation-Indexed Associative Cortex, Non-Destructive Narrowing & OOD Novelty Damping
// @intent: Implement Odin's Phase 8 Situational Cortex: situation fingerprinting with Yggdrasil/Encyclopedia semantic similarity, OOD novelty damping, unified visible+asked clue evidence, overlay-only dormancy & sprouts, dryRun/freeze, and bounded RAM audit ring buffer.

import {
  DEFAULT_IMMUTABLE_PROMISE_BOOK,
  isCardNuidKey,
  validateSituationalFitEvent,
  validateSproutShortcutEvent,
  type HardVerifierKind,
  type ImmutablePromiseBook,
} from '../lorescript/v5/promises';
import { lookupTag } from '../tags/tagEncyclopedia';
import type { ConceptHabitOverlay } from './conceptHabitOverlay';
import type { EchoStateReservoir } from './relevance/echoStateCooling';
import type { YggdrasilLexicalGraph } from './yggdrasilLexicalGraph';

export const CORTEX_CLUE_TOP = 3 as const;
export const CORTEX_SIM_MIN = 300 as const;
export const CORTEX_DORM_SIM = 600 as const;
export const CORTEX_HEB_STEP = 4 as const;
export const CORTEX_HEB_CAP = 8 as const;
export const CORTEX_HEB_CEIL = 100 as const;
export const CORTEX_IDLE_DAYS = 4 as const;
export const CORTEX_DECAY = 8 as const;
export const CORTEX_DECAY_MAX = 60 as const;
export const CORTEX_DORMANT_FLOOR = 150 as const;
export const CORTEX_MIN_COFIRE = 3 as const;
export const CORTEX_MIN_WAKE = 2 as const;
export const CORTEX_SPROUT_WEIGHT = 200 as const;
export const CORTEX_MAX_SPROUTS = 6 as const;
export const CORTEX_REL_DEFAULT = 500 as const;
export const CORTEX_REL_STEP = 60 as const;
export const CORTEX_CONF_N = 5 as const;
export const CORTEX_MAX_RING_EVENTS = 256 as const;
export const CORTEX_BASE_EDGE_WEIGHT = 350 as const;

export interface SituationToken {
  readonly key: string;
  readonly weight: number;
  readonly bucket: 0 | 1 | 2;
}

export interface SituationContext {
  readonly sig: string;
  readonly seeds: readonly string[];
  readonly clues: Readonly<Record<string, number>>;
  readonly tokens: readonly SituationToken[];
  readonly pov: string;
}

export interface SituationSimilarityResult {
  readonly totalSimMilli: number;
  readonly clueOverlapMilli: number;
  readonly semanticBridges: number;
}

export interface CortexSproutShortcut {
  readonly id: string;
  readonly sourceConcept: string;
  readonly targetConcept: string;
  readonly ctxSig: string;
  readonly weightMilli: number;
  readonly createdDay: number;
  readonly hardVerifier: HardVerifierKind;
  readonly verifierRef: string;
}

export interface CortexCaseRecord {
  readonly key: string;
  readonly ctxSig: string;
  readonly truthOutcome: string;
  notHereOutcomes: string[];
  count: number;
  lastDay: number;
  readonly clues: readonly string[];
}

export interface CortexClueEvidenceEntry {
  readonly present: Record<string, number>;
  readonly absent: Record<string, number>;
  n: number;
}

export interface CortexPredictionRecord {
  readonly id: string;
  readonly ctx: SituationContext;
  readonly ranked: ReadonlyArray<{ readonly outcomeKey: string; readonly actMilli: number }>;
  readonly edgePathsByOutcome?: Readonly<Record<string, ReadonlyArray<{ readonly edgeKey: string; readonly shareMilli: number; readonly logitMilli: number }>>>;
  readonly askInfo?: { readonly clueTag: string; readonly answerMilli: number; readonly absent?: boolean };
}

export interface CortexVerifierReveal {
  readonly predictionId: string;
  readonly truthOutcome: string;
  readonly hardVerifier: HardVerifierKind;
  readonly verifierRef: string;
  readonly missedPathEdgeKeys?: readonly string[];
  readonly causalSourceConcept?: string;
}

export interface CortexAuditEvent {
  readonly seq: number;
  readonly day: number;
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly prevHash: string;
  readonly hash: string;
}

export interface SituationalSleepSummary {
  readonly day: number;
  readonly dryRun: boolean;
  readonly frozen: boolean;
  readonly wokenDormantCount: number;
  readonly hebbUpdatedCount: number;
  readonly decayedCount: number;
  readonly dormantMarkedCount: number;
  readonly fitNotesCount: number;
  readonly sproutsCreatedCount: number;
  readonly relevanceUpdatedCount: number;
  readonly wouldHaveChangedCount: number;
  readonly oodSurpriseCount: number;
  readonly stateHash: string;
  readonly echoCoolingHeatMilli?: number;
  readonly echoDecayedHabitsCount?: number;
}

export interface SituationalCortexSnapshot {
  readonly seed: number;
  readonly day: number;
  readonly frozen: boolean;
  readonly prevHash: string;
  readonly eventSeq: number;
  readonly generalOverlay: Readonly<Record<string, number>>;
  readonly fitTable: Readonly<Record<string, number>>;
  readonly noteGen: Readonly<Record<string, number>>;
  readonly ruledOut: Readonly<Record<string, { readonly count: number; readonly dormant: boolean; readonly lastDay: number }>>;
  readonly proven: readonly string[];
  readonly contexts: Readonly<Record<string, SituationContext>>;
  readonly cases: readonly CortexCaseRecord[];
  readonly clueRelevance: Readonly<Record<string, number>>;
  readonly clueEvidence: Readonly<Record<string, CortexClueEvidenceEntry>>;
  readonly idleDays: Readonly<Record<string, number>>;
  readonly dormantEdges: readonly string[];
  readonly sprouts: readonly CortexSproutShortcut[];
}

function clampInt(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`).join(',')}}`;
}

export function normalizeConceptPairKey(a: string, b: string): string {
  const cA = String(a ?? '').trim().toLowerCase();
  const cB = String(b ?? '').trim().toLowerCase();
  return cA <= cB ? `${cA}|${cB}` : `${cB}|${cA}`;
}

function clueIntensityBucket(val: number): 0 | 1 | 2 {
  const v = Math.trunc(val);
  if (v < 334) return 0;
  if (v < 667) return 1;
  return 2;
}

/** Builds a domain-general integer situation fingerprint: seeds (2000) + top-3 weighted clues + POV. */
export function makeSituationContext(
  seeds: readonly string[],
  clues: Readonly<Record<string, number>> = {},
  pov = 'PUBLIC',
  relLookup?: (clueTag: string) => number,
): SituationContext {
  const cleanSeeds = Array.from(
    new Set(seeds.map((s) => String(s ?? '').trim().toLowerCase()).filter(Boolean)),
  ).sort();
  const cleanClues: Record<string, number> = Object.create(null);
  const scoredClues: Array<{ tag: string; intensity: number; rankWeight: number }> = [];

  for (const rawKey of Object.keys(clues)) {
    if (!hasOwn(clues, rawKey)) continue;
    const rawVal = clues[rawKey];
    if (!Number.isFinite(rawVal) || rawVal <= 0) continue;
    const tag = rawKey.trim().toLowerCase();
    if (!tag) continue;
    const intensity = clampInt(rawVal, 1, 1000);
    cleanClues[tag] = intensity;
    const rel = relLookup ? clampInt(relLookup(tag), 0, 1000) : CORTEX_REL_DEFAULT;
    scoredClues.push({ tag, intensity, rankWeight: intensity * rel });
  }

  scoredClues.sort(
    (a, b) => b.rankWeight - a.rankWeight || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0),
  );
  const topClues = scoredClues.slice(0, CORTEX_CLUE_TOP);

  const tokens: SituationToken[] = [];
  for (const s of cleanSeeds) {
    tokens.push({ key: `s:${s}`, weight: 2000, bucket: 0 });
  }
  for (const c of topClues) {
    tokens.push({ key: `t:${c.tag}`, weight: 1000, bucket: clueIntensityBucket(c.intensity) });
  }
  const cleanPov = String(pov || 'PUBLIC').trim() || 'PUBLIC';
  if (cleanPov !== 'PUBLIC') {
    tokens.push({ key: `p:${cleanPov.toLowerCase()}`, weight: 1000, bucket: 0 });
  }
  tokens.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  return {
    sig: tokens.map((t) => `${t.key}@${t.bucket}`).join(','),
    seeds: cleanSeeds,
    clues: cleanClues,
    tokens,
    pov: cleanPov,
  };
}

function semanticClueMatchMilli(
  tagA: string,
  tagB: string,
  lexicon?: YggdrasilLexicalGraph,
  useEncyclopedia = true,
): number {
  if (tagA === tagB) return 1000;
  if (useEncyclopedia) {
    const defA = lookupTag(tagA);
    const defB = lookupTag(tagB);
    if (defA && defB) {
      if (defA.id === defB.id) return 850;
      if (defA.section === defB.section && defA.subCategory === defB.subCategory) return 500;
      if (defA.section === defB.section) return 300;
    }
  }
  if (lexicon) {
    const synsA = lexicon.lookupSynsetsForWord(tagA);
    const synsB = lexicon.lookupSynsetsForWord(tagB);
    if (synsA.length > 0 && synsB.length > 0) {
      const hypsA = new Set<string>(synsA.map((s) => s.id));
      for (const s of synsA) {
        if (s.hypernymId) hypsA.add(s.hypernymId);
      }
      for (const s of synsB) {
        if (hypsA.has(s.id) || (s.hypernymId && hypsA.has(s.hypernymId))) {
          return 450;
        }
      }
    }
  }
  return 0;
}

/**
 * Computes weighted token overlap in integer milli (`0..1000`) AND separate `clueOverlapMilli`
 * across clue tokens (`t:*`) so OOD novelty guards never confuse shared seeds with matching clues.
 */
export function computeSituationSimilarity(
  ctxA: SituationContext,
  ctxB: SituationContext,
  options: {
    readonly relLookup?: (clueTag: string) => number;
    readonly lexicon?: YggdrasilLexicalGraph;
    readonly useEncyclopedia?: boolean;
  } = {},
): SituationSimilarityResult {
  const tokenWeight = (tok: SituationToken): number => {
    if (tok.key.startsWith('t:') && options.relLookup) {
      const r = clampInt(options.relLookup(tok.key.slice(2)), 0, 1000);
      return 250 + Math.floor((r * 1750) / 1000);
    }
    return tok.weight;
  };

  const bMap = new Map<string, SituationToken>();
  const bClues: SituationToken[] = [];
  for (const t of ctxB.tokens) {
    bMap.set(t.key, t);
    if (t.key.startsWith('t:')) bClues.push(t);
  }

  let num = 0;
  let den = 0;
  let clueNum = 0;
  let clueDen = 0;
  let semanticBridges = 0;
  const seen = new Set<string>();

  for (const tokA of ctxA.tokens) {
    const wA = tokenWeight(tokA);
    seen.add(tokA.key);
    const isClue = tokA.key.startsWith('t:');
    const exactB = bMap.get(tokA.key);

    if (exactB) {
      const wB = tokenWeight(exactB);
      const bucketFactor = 1000 - 250 * Math.abs(tokA.bucket - exactB.bucket);
      const part = Math.min(wA, wB) * bucketFactor;
      const dPart = Math.max(wA, wB) * 1000;
      num += part;
      den += dPart;
      if (isClue) {
        clueNum += part;
        clueDen += dPart;
      }
      continue;
    }

    if (isClue && (options.lexicon || options.useEncyclopedia !== false)) {
      const tagA = tokA.key.slice(2);
      let bestSem = 0;
      for (const tokB of bClues) {
        const sem = semanticClueMatchMilli(
          tagA,
          tokB.key.slice(2),
          options.lexicon,
          options.useEncyclopedia !== false,
        );
        if (sem > bestSem) bestSem = sem;
      }
      if (bestSem > 0) {
        semanticBridges += 1;
        const part = Math.floor((wA * bestSem) / 2);
        num += part;
        clueNum += part;
      }
    }

    den += wA * 1000;
    if (isClue) clueDen += wA * 1000;
  }

  for (const tokB of ctxB.tokens) {
    if (seen.has(tokB.key)) continue;
    const wB = tokenWeight(tokB);
    den += wB * 1000;
    if (tokB.key.startsWith('t:')) clueDen += wB * 1000;
  }

  return {
    totalSimMilli: den > 0 ? clampInt(Math.floor((num * 1000) / den), 0, 1000) : 0,
    clueOverlapMilli: clueDen > 0 ? clampInt(Math.floor((clueNum * 1000) / clueDen), 0, 1000) : 0,
    semanticBridges,
  };
}

/**
 * Pure integer Situational Cortex engine implementing Story Cortex's verified mechanisms:
 * - Bounded general habits + situation-specific fit & non-destructive `"not here"` narrowing
 * - OOD / clue-novelty damping so unseen clue sets are not drowned out by majority seed history
 * - Unified visible + asked clue-outcome statistics
 * - Overlay-only dormancy/wake & verified shortcut sprouts (<= 6)
 * - Bounded 256-entry RAM audit ring buffer with drainable JSONL disk-spill queue
 */
export class SituationalCortex {
  public readonly promiseBook: ImmutablePromiseBook;
  public readonly seed: number;
  public day = 0;
  public frozen = false;

  private generalOverlay: Record<string, number> = Object.create(null);
  private fitTable: Record<string, number> = Object.create(null);
  private noteGen: Record<string, number> = Object.create(null);
  private ruledOut: Record<string, { count: number; dormant: boolean; lastDay: number }> = Object.create(null);
  private proven: Record<string, boolean> = Object.create(null);
  private contexts: Record<string, SituationContext> = Object.create(null);
  private cases: Record<string, CortexCaseRecord> = Object.create(null);
  private clueRelevance: Record<string, number> = Object.create(null);
  private tagOutcomeCounts: Record<string, Record<string, number>> = Object.create(null);
  private clueEvidence: Record<string, CortexClueEvidenceEntry> = Object.create(null);
  private idleDays: Record<string, number> = Object.create(null);
  private dormantEdges = new Set<string>();
  private sprouts: CortexSproutShortcut[] = [];

  private dayCofire: Record<string, { ticks: number; seeded: boolean }> = Object.create(null);
  private dayUsed = new Set<string>();
  private predictions = new Map<string, CortexPredictionRecord>();

  private prevHash = '00000000';
  private eventSeq = 0;
  private recentRing: CortexAuditEvent[] = [];
  private pendingDiskEvents: CortexAuditEvent[] = [];
  private readonly relLookup = (t: string): number => this.getClueRelevanceMilli(t);

  constructor(options: { seed?: number; promiseBook?: ImmutablePromiseBook; frozen?: boolean } = {}) {
    this.seed = Math.trunc(options.seed ?? 1);
    this.promiseBook = options.promiseBook ?? DEFAULT_IMMUTABLE_PROMISE_BOOK;
    this.frozen = Boolean(options.frozen);
  }

  public freezeLearning(freeze = true): void {
    this.frozen = freeze;
    this.emitAudit('learning_freeze', { frozen: freeze });
  }

  public isFrozen(): boolean {
    return this.frozen;
  }

  public getClueRelevanceMilli(clueTag: string): number {
    const key = String(clueTag ?? '').trim().toLowerCase();
    if (!key || !hasOwn(this.clueRelevance, key)) return CORTEX_REL_DEFAULT;
    return this.clueRelevance[key];
  }

  public getGeneralOffset(edgeKey: string): number {
    if (!edgeKey || !hasOwn(this.generalOverlay, edgeKey)) return 0;
    return this.generalOverlay[edgeKey];
  }

  public getEffectiveEdgeWeightMilli(
    conceptA: string,
    conceptB: string,
    ctxFitMap?: Readonly<Record<string, number>>,
    baseMilli: number = CORTEX_BASE_EDGE_WEIGHT,
  ): number {
    const key = normalizeConceptPairKey(conceptA, conceptB);
    const g = this.getGeneralOffset(key);
    const f = ctxFitMap && hasOwn(ctxFitMap, key) ? ctxFitMap[key] : 0;
    const ng = hasOwn(this.noteGen, key) ? this.noteGen[key] : 0;
    return clampInt(Math.trunc(baseMilli) + g + f + ng, 0, 1000);
  }

  public isEdgeDormant(edgeId: string): boolean {
    return this.dormantEdges.has(edgeId);
  }

  public getSprouts(): readonly CortexSproutShortcut[] {
    return this.sprouts;
  }

  public getCases(): readonly CortexCaseRecord[] {
    return Object.keys(this.cases).sort().map((k) => this.cases[k]);
  }

  public getRecentAuditEvents(): readonly CortexAuditEvent[] {
    return this.recentRing;
  }

  public drainPendingAuditEvents(): CortexAuditEvent[] {
    const out = this.pendingDiskEvents;
    this.pendingDiskEvents = [];
    return out;
  }

  private emitAudit(type: string, payload: Readonly<Record<string, unknown>>): CortexAuditEvent {
    this.eventSeq += 1;
    const raw = {
      seq: this.eventSeq,
      day: this.day,
      type,
      payload,
      prevHash: this.prevHash,
    };
    const hash = fnv1aHex(stableJson(raw));
    const evt: CortexAuditEvent = { ...raw, hash };
    this.prevHash = hash;
    this.recentRing.push(evt);
    if (this.recentRing.length > CORTEX_MAX_RING_EVENTS) {
      this.recentRing.splice(0, this.recentRing.length - CORTEX_MAX_RING_EVENTS);
    }
    this.pendingDiskEvents.push(evt);
    return evt;
  }

  public makeContext(
    seeds: readonly string[],
    clues: Readonly<Record<string, number>> = {},
    pov = 'PUBLIC',
  ): SituationContext {
    return makeSituationContext(seeds, clues, pov, this.relLookup);
  }

  /**
   * Detects out-of-distribution (OOD) clue novelty: when visible clue tokens exist, checks
   * whether any stored situation shares >= 1 clue token (or semantic Yggdrasil/Encyclopedia bridge).
   * Prevents stale majority seed habits and `"not here"` exclusions from drowning out novel clues.
   */
  public assessContextNovelty(
    ctx: SituationContext,
    lexicon?: YggdrasilLexicalGraph,
  ): { readonly isNovelOod: boolean; readonly maxClueOverlapMilli: number; readonly contextCount: number } {
    const clueTokens = ctx.tokens.filter((t) => t.key.startsWith('t:'));
    const ctxKeys = Object.keys(this.contexts);
    if (clueTokens.length === 0 || ctxKeys.length === 0) {
      return { isNovelOod: false, maxClueOverlapMilli: 0, contextCount: ctxKeys.length };
    }
    let maxClueOverlap = 0;
    for (const sig of ctxKeys) {
      const other = this.contexts[sig];
      const sim = computeSituationSimilarity(ctx, other, { relLookup: this.relLookup, lexicon });
      if (sim.clueOverlapMilli > maxClueOverlap) {
        maxClueOverlap = sim.clueOverlapMilli;
      }
    }
    return {
      isNovelOod: maxClueOverlap === 0,
      maxClueOverlapMilli: maxClueOverlap,
      contextCount: ctxKeys.length,
    };
  }

  public getFitMapForContext(
    ctx: SituationContext,
    lexicon?: YggdrasilLexicalGraph,
  ): Record<string, number> {
    const out: Record<string, number> = Object.create(null);
    const novelty = this.assessContextNovelty(ctx, lexicon);
    if (novelty.isNovelOod) return out;

    for (const fk of Object.keys(this.fitTable)) {
      if (!hasOwn(this.fitTable, fk)) continue;
      const sep = fk.indexOf('#');
      if (sep <= 0) continue;
      const otherSig = fk.slice(0, sep);
      const edgeKey = fk.slice(sep + 1);
      const otherCtx = hasOwn(this.contexts, otherSig) ? this.contexts[otherSig] : undefined;
      if (!otherCtx) continue;
      const sim = computeSituationSimilarity(ctx, otherCtx, { relLookup: this.relLookup, lexicon });
      if (sim.totalSimMilli >= CORTEX_SIM_MIN) {
        const contrib = Math.floor((this.fitTable[fk] * sim.totalSimMilli) / 1000);
        const next = (hasOwn(out, edgeKey) ? out[edgeKey] : 0) + contrib;
        out[edgeKey] = clampInt(next, -this.promiseBook.fitCapMilli, this.promiseBook.fitCapMilli);
      }
    }
    return out;
  }

  public isRuledOut(
    ctx: SituationContext,
    outcomeKey: string,
    lexicon?: YggdrasilLexicalGraph,
  ): boolean {
    const cleanOutcome = String(outcomeKey ?? '').trim().toLowerCase();
    if (!cleanOutcome) return false;
    const novelty = this.assessContextNovelty(ctx, lexicon);
    if (novelty.isNovelOod) return false;

    let bestNotHere = 0;
    for (const rk of Object.keys(this.ruledOut)) {
      if (!hasOwn(this.ruledOut, rk)) continue;
      const bar = rk.indexOf('|');
      if (bar <= 0) continue;
      if (rk.slice(bar + 1) !== cleanOutcome) continue;
      if (!this.ruledOut[rk].dormant) continue;
      const otherCtx = hasOwn(this.contexts, rk.slice(0, bar)) ? this.contexts[rk.slice(0, bar)] : undefined;
      if (!otherCtx) continue;
      const sim = computeSituationSimilarity(ctx, otherCtx, { relLookup: this.relLookup, lexicon });
      if (sim.totalSimMilli > bestNotHere) bestNotHere = sim.totalSimMilli;
    }
    if (bestNotHere < CORTEX_DORM_SIM) return false;

    let bestProven = 0;
    for (const pk of Object.keys(this.proven)) {
      if (!hasOwn(this.proven, pk)) continue;
      const bar = pk.indexOf('|');
      if (bar <= 0 || pk.slice(bar + 1) !== cleanOutcome) continue;
      const otherCtx = hasOwn(this.contexts, pk.slice(0, bar)) ? this.contexts[pk.slice(0, bar)] : undefined;
      if (!otherCtx) continue;
      const sim = computeSituationSimilarity(ctx, otherCtx, { relLookup: this.relLookup, lexicon });
      if (sim.totalSimMilli > bestProven) bestProven = sim.totalSimMilli;
    }
    return bestNotHere > bestProven;
  }

  /** Queries unified observed + asked clue-outcome probability in [0, 1000] milli. */
  public getUnifiedClueSupportMilli(
    ctxSig: string,
    clueTag: string,
    outcomeKey: string,
    isPresent: boolean,
  ): number {
    const cleanTag = clueTag.trim().toLowerCase();
    const cleanOutcome = outcomeKey.trim().toLowerCase();
    const scoreBucket = (entry: CortexClueEvidenceEntry | undefined, scaleMilli: number): number | null => {
      if (!entry) return null;
      const bucket = isPresent ? entry.present : entry.absent;
      let total = 0;
      for (const o of Object.keys(bucket)) {
        if (hasOwn(bucket, o)) total += bucket[o];
      }
      if (total < 2) return null;
      const hits = hasOwn(bucket, cleanOutcome) ? bucket[cleanOutcome] : 0;
      return Math.floor((hits * scaleMilli) / total);
    };

    const exactKey = `${ctxSig}#${cleanTag}`;
    const exactScore = scoreBucket(hasOwn(this.clueEvidence, exactKey) ? this.clueEvidence[exactKey] : undefined, 1000);
    if (exactScore !== null) return exactScore;

    const globalKey = `*#${cleanTag}`;
    const globalScore = scoreBucket(hasOwn(this.clueEvidence, globalKey) ? this.clueEvidence[globalKey] : undefined, 800);
    return globalScore ?? 0;
  }

  public getClueEvidenceStats(ctxSig: string, clueTag: string): CortexClueEvidenceEntry | null {
    const k = `${ctxSig}#${clueTag.trim().toLowerCase()}`;
    return hasOwn(this.clueEvidence, k) ? this.clueEvidence[k] : null;
  }

  public beginDay(day: number): void {
    this.day = Math.trunc(day);
    this.dayCofire = Object.create(null);
    this.dayUsed.clear();
  }

  public recordCoFiring(conceptA: string, conceptB: string, seeded: boolean, ticks = 1): void {
    if (isCardNuidKey(conceptA) || isCardNuidKey(conceptB)) return;
    const pairKey = normalizeConceptPairKey(conceptA, conceptB);
    const prev = hasOwn(this.dayCofire, pairKey) ? this.dayCofire[pairKey] : { ticks: 0, seeded: false };
    prev.ticks += Math.max(1, Math.trunc(ticks));
    if (seeded) prev.seeded = true;
    this.dayCofire[pairKey] = prev;
    this.dayUsed.add(pairKey);
  }

  public recordEdgeUsed(edgeId: string): void {
    if (edgeId) this.dayUsed.add(edgeId);
  }

  public recordPrediction(pred: CortexPredictionRecord): void {
    this.predictions.set(pred.id, pred);
    this.emitAudit('predict', {
      id: pred.id,
      ctxSig: pred.ctx.sig,
      topOutcome: pred.ranked[0]?.outcomeKey ?? null,
    });
  }

  private recordUnifiedClueEvidence(
    ctxSig: string,
    clueTag: string,
    present: boolean,
    truthOutcome: string,
  ): void {
    const cleanTag = clueTag.trim().toLowerCase();
    const cleanTruth = truthOutcome.trim().toLowerCase();
    if (!cleanTag || !cleanTruth) return;
    const keys = [`${ctxSig}#${cleanTag}`, `*#${cleanTag}`];
    for (const key of keys) {
      if (!hasOwn(this.clueEvidence, key)) {
        this.clueEvidence[key] = {
          present: Object.create(null),
          absent: Object.create(null),
          n: 0,
        };
      }
      const entry = this.clueEvidence[key];
      entry.n += 1;
      const bucket = present ? entry.present : entry.absent;
      bucket[cleanTruth] = (hasOwn(bucket, cleanTruth) ? bucket[cleanTruth] : 0) + 1;
    }
  }

  /**
   * Consolidates verified outcomes, co-firing Hebbian bounds, idle dormancy/decay,
   * situational fit + `"not here"` notes, unified clue-evidence, relevance, and verified sprouts.
   * Respects `frozen` and `dryRun` (never mutates canon or link weightMilli).
   */
  public consolidateSleep(
    reveals: readonly CortexVerifierReveal[],
    options: {
      readonly dryRun?: boolean;
      readonly day?: number;
      readonly lexicon?: YggdrasilLexicalGraph;
      readonly echoCooling?: EchoStateReservoir;
      readonly habitOverlay?: ConceptHabitOverlay;
    } = {},
  ): SituationalSleepSummary {
    const dryRun = Boolean(options.dryRun) || this.frozen;
    if (options.day !== undefined) this.day = Math.trunc(options.day);

    let wokenDormantCount = 0;
    let hebbUpdatedCount = 0;
    let decayedCount = 0;
    let dormantMarkedCount = 0;
    let fitNotesCount = 0;
    let sproutsCreatedCount = 0;
    let relevanceUpdatedCount = 0;
    let wouldHaveChangedCount = 0;
    let oodSurpriseCount = 0;

    if (dryRun) {
      for (const rev of reveals) {
        const pred = this.predictions.get(rev.predictionId);
        if (!pred) continue;
        const topOutcome = pred.ranked[0]?.outcomeKey;
        wouldHaveChangedCount += 1;
        this.emitAudit('would_have_changed', {
          predId: rev.predictionId,
          truth: rev.truthOutcome,
          predicted: topOutcome ?? null,
          action: topOutcome === rev.truthOutcome ? 'credit_fit' : 'not_here',
          applied: false,
        });
      }
      return {
        day: this.day,
        dryRun: true,
        frozen: this.frozen,
        wokenDormantCount,
        hebbUpdatedCount,
        decayedCount,
        dormantMarkedCount,
        fitNotesCount,
        sproutsCreatedCount,
        relevanceUpdatedCount,
        wouldHaveChangedCount,
        oodSurpriseCount,
        stateHash: this.stateHash(),
      };
    }

    // 1. Wake dormant edges co-firing above threshold
    for (const pairKey of Object.keys(this.dayCofire)) {
      if (!hasOwn(this.dayCofire, pairKey)) continue;
      if (this.dormantEdges.has(pairKey) && this.dayCofire[pairKey].ticks >= CORTEX_MIN_WAKE) {
        this.dormantEdges.delete(pairKey);
        wokenDormantCount += 1;
        const prev = this.getGeneralOffset(pairKey);
        const next = clampInt(
          prev + CORTEX_HEB_CAP,
          -this.promiseBook.maxHabitMagnitudeMilli,
          this.promiseBook.maxHabitMagnitudeMilli,
        );
        this.generalOverlay[pairKey] = next;
        this.emitAudit('wake', { edgeKey: pairKey, newOffsetMilli: next, writesWeightMilli: false });
      }
    }

    // 2. Bounded homeostatic co-firing habits (capped strictly at hebbCeilingMilli = 100)
    for (const pairKey of Object.keys(this.dayCofire)) {
      if (!hasOwn(this.dayCofire, pairKey)) continue;
      const co = this.dayCofire[pairKey];
      if (co.ticks < CORTEX_MIN_COFIRE || this.dormantEdges.has(pairKey)) continue;
      const g = this.getGeneralOffset(pairKey);
      if (g >= this.promiseBook.hebbCeilingMilli) continue;
      const rawStep = Math.floor(
        (CORTEX_HEB_STEP * (this.promiseBook.hebbCeilingMilli - g)) /
          this.promiseBook.hebbCeilingMilli /
          (co.seeded ? 1 : 2),
      );
      if (rawStep > 0) {
        const next = clampInt(g + rawStep, -this.promiseBook.maxHabitMagnitudeMilli, this.promiseBook.hebbCeilingMilli);
        this.generalOverlay[pairKey] = next;
        hebbUpdatedCount += 1;
        this.emitAudit('weight_change', {
          edgeKey: pairKey,
          deltaMilli: next - g,
          cause: 'homeostatic_cofire',
          writesWeightMilli: false,
        });
      }
    }

    // 3. Gentle decay + overlay dormancy (after IDLE_DAYS, capped at DECAY_MAX = 60)
    const knownKeys = new Set<string>([
      ...Object.keys(this.generalOverlay),
      ...Object.keys(this.idleDays),
      ...Object.keys(this.dayCofire),
    ]);
    for (const k of Array.from(knownKeys).sort()) {
      const used = this.dayUsed.has(k) || hasOwn(this.dayCofire, k);
      this.idleDays[k] = used ? 0 : (hasOwn(this.idleDays, k) ? this.idleDays[k] : 0) + 1;
      if (used || this.dormantEdges.has(k)) continue;
      if (this.idleDays[k] >= CORTEX_IDLE_DAYS) {
        const cur = this.getGeneralOffset(k);
        if (cur > -CORTEX_DECAY_MAX) {
          const next = Math.max(-CORTEX_DECAY_MAX, cur - CORTEX_DECAY);
          if (next === 0) delete this.generalOverlay[k];
          else this.generalOverlay[k] = next;
          decayedCount += 1;
        }
        if (CORTEX_BASE_EDGE_WEIGHT + this.getGeneralOffset(k) < CORTEX_DORMANT_FLOOR) {
          this.dormantEdges.add(k);
          dormantMarkedCount += 1;
          this.emitAudit('dormant', { edgeKey: k, idleDays: this.idleDays[k], writesWeightMilli: false });
        }
      }
    }

    // 4. Hard-verified reveals -> Situational Fit + "not here" narrowing + Unified ClueEvidence + Relevance + Sprouts
    const touchedRelTags = new Set<string>();
    for (const rev of reveals) {
      const pred = this.predictions.get(rev.predictionId);
      if (!pred) continue;
      const cleanTruth = rev.truthOutcome.trim().toLowerCase();
      if (!cleanTruth) continue;

      if (this.assessContextNovelty(pred.ctx, options.lexicon).isNovelOod) {
        oodSurpriseCount += 1;
      }

      if (
        hasOwn(this.contexts, pred.ctx.sig) ||
        Object.keys(this.contexts).length < this.promiseBook.maxContexts
      ) {
        this.contexts[pred.ctx.sig] = pred.ctx;
      }

      // Unified clue evidence: record EVERY visible clue AND any revealed/absent asked clue!
      for (const clueTag of Object.keys(pred.ctx.clues)) {
        if (!hasOwn(pred.ctx.clues, clueTag)) continue;
        this.recordUnifiedClueEvidence(pred.ctx.sig, clueTag, true, cleanTruth);
        if (!hasOwn(this.tagOutcomeCounts, clueTag)) {
          this.tagOutcomeCounts[clueTag] = Object.create(null);
        }
        const tc = this.tagOutcomeCounts[clueTag];
        tc[cleanTruth] = (hasOwn(tc, cleanTruth) ? tc[cleanTruth] : 0) + 1;
        touchedRelTags.add(clueTag);
      }
      if (pred.askInfo?.clueTag) {
        const wasPresent = !pred.askInfo.absent && pred.askInfo.answerMilli > 0;
        this.recordUnifiedClueEvidence(pred.ctx.sig, pred.askInfo.clueTag, wasPresent, cleanTruth);
        touchedRelTags.add(pred.askInfo.clueTag.trim().toLowerCase());
      }

      // Consolidate case record
      const wrong = pred.ranked
        .filter((r) => r.outcomeKey.toLowerCase() !== cleanTruth && r.actMilli > 0)
        .map((r) => r.outcomeKey.toLowerCase());
      const caseKey = `${pred.ctx.sig}>${cleanTruth}`;
      if (!hasOwn(this.cases, caseKey)) {
        this.cases[caseKey] = {
          key: caseKey,
          ctxSig: pred.ctx.sig,
          truthOutcome: cleanTruth,
          notHereOutcomes: [],
          count: 0,
          lastDay: this.day,
          clues: Object.keys(pred.ctx.clues).sort(),
        };
      }
      const cRec = this.cases[caseKey];
      cRec.count += 1;
      cRec.lastDay = this.day;
      for (const w of wrong) {
        if (!cRec.notHereOutcomes.includes(w)) cRec.notHereOutcomes.push(w);
      }
      cRec.notHereOutcomes.sort();

      // Proven vs ruledOut ("not here") tracking
      this.proven[`${pred.ctx.sig}|${cleanTruth}`] = true;
      if (hasOwn(this.ruledOut, `${pred.ctx.sig}|${cleanTruth}`)) {
        this.ruledOut[`${pred.ctx.sig}|${cleanTruth}`].dormant = false;
      }
      for (const w of wrong) {
        const rk = `${pred.ctx.sig}|${w}`;
        const prevR = hasOwn(this.ruledOut, rk) ? this.ruledOut[rk] : { count: 0, dormant: false, lastDay: 0 };
        prevR.count += 1;
        prevR.dormant = true;
        prevR.lastDay = this.day;
        this.ruledOut[rk] = prevR;
      }

      // Bounded Situational Fit updates on blamed paths
      const targets: Array<{ outcome: string; surprise: number }> = [
        {
          outcome: cleanTruth,
          surprise: 1000 - (pred.ranked.find((r) => r.outcomeKey.toLowerCase() === cleanTruth)?.actMilli ?? 0),
        },
        ...pred.ranked
          .filter((r) => r.outcomeKey.toLowerCase() !== cleanTruth && r.actMilli > 0)
          .map((r) => ({ outcome: r.outcomeKey.toLowerCase(), surprise: -r.actMilli })),
      ];

      for (const t of targets) {
        const paths = pred.edgePathsByOutcome?.[t.outcome] ?? [];
        for (const p of paths) {
          const fk = `${pred.ctx.sig}#${p.edgeKey}`;
          if (!hasOwn(this.fitTable, fk) && Object.keys(this.fitTable).length >= this.promiseBook.maxFitEntries) {
            continue;
          }
          const curFit = hasOwn(this.fitTable, fk) ? this.fitTable[fk] : 0;
          const rawDelta = Math.trunc((t.surprise * p.shareMilli) / 20_000);
          const step = clampInt(
            rawDelta === 0 ? (t.surprise >= 0 ? 4 : -4) : rawDelta,
            -this.promiseBook.fitStepMilli,
            this.promiseBook.fitStepMilli,
          );
          const nextFit = clampInt(curFit + step, -this.promiseBook.fitCapMilli, this.promiseBook.fitCapMilli);
          const check = validateSituationalFitEvent(
            {
              id: `fit_${this.eventSeq + 1}`,
              ctxSig: pred.ctx.sig,
              edgeKey: p.edgeKey,
              deltaMilli: step,
              newFitMilli: nextFit,
              hardVerifier: rev.hardVerifier,
              verifierRef: rev.verifierRef,
              day: this.day,
              mutatesCanon: false,
              mutatesWeightMilli: false,
            },
            this.promiseBook,
          );
          if (check.ok) {
            this.fitTable[fk] = nextFit;
            fitNotesCount += 1;
            this.emitAudit('context_note', {
              fk,
              deltaMilli: step,
              newFitMilli: nextFit,
              cause: rev.hardVerifier,
              verifierRef: rev.verifierRef,
              writesWeightMilli: false,
            });
          }
        }
        // Bounded general plausibility nudge (never exceeds NOTE_GEN_TOTAL = 24)
        const ngDelta = t.surprise >= 0 ? 2 : -2;
        for (const p of paths) {
          const curNg = hasOwn(this.noteGen, p.edgeKey) ? this.noteGen[p.edgeKey] : 0;
          this.noteGen[p.edgeKey] = clampInt(
            curNg + ngDelta,
            -this.promiseBook.noteGenTotalMilli,
            this.promiseBook.noteGenTotalMilli,
          );
        }
      }

      // Overlay-only Sprout shortcut if truth missed top-1 and we still have capacity (<= 6)
      const topPick = pred.ranked[0]?.outcomeKey.toLowerCase();
      if (
        topPick !== cleanTruth &&
        rev.causalSourceConcept &&
        this.sprouts.length < this.promiseBook.maxSprouts
      ) {
        const src = rev.causalSourceConcept.trim().toLowerCase();
        const exists = this.sprouts.some((sp) => sp.sourceConcept === src && sp.targetConcept === cleanTruth);
        if (!exists && !isCardNuidKey(src) && !isCardNuidKey(cleanTruth)) {
          const check = validateSproutShortcutEvent(
            {
              id: `sprout_${this.sprouts.length + 1}`,
              sourceConcept: src,
              targetConcept: cleanTruth,
              ctxSig: pred.ctx.sig,
              weightMilli: CORTEX_SPROUT_WEIGHT,
              totalSproutsAfter: this.sprouts.length + 1,
              hardVerifier: rev.hardVerifier,
              verifierRef: rev.verifierRef,
              day: this.day,
              mutatesCanon: false,
              mutatesWeightMilli: false,
            },
            this.promiseBook,
          );
          if (check.ok) {
            const sprout: CortexSproutShortcut = {
              id: `sprout_${this.sprouts.length + 1}`,
              sourceConcept: src,
              targetConcept: cleanTruth,
              ctxSig: pred.ctx.sig,
              weightMilli: CORTEX_SPROUT_WEIGHT,
              createdDay: this.day,
              hardVerifier: rev.hardVerifier,
              verifierRef: rev.verifierRef,
            };
            this.sprouts.push(sprout);
            sproutsCreatedCount += 1;
            this.emitAudit('sprout', {
              id: sprout.id,
              source: src,
              target: cleanTruth,
              cause: 'hard_verifier',
              verifierRef: rev.verifierRef,
              writesWeightMilli: false,
            });
          }
        }
      }
    }

    // 5. Clue-tag discriminative relevance updates (capped at +-60 per sleep)
    for (const tag of Array.from(touchedRelTags).sort()) {
      const tc = this.tagOutcomeCounts[tag];
      if (!tc) continue;
      let total = 0;
      let best = 0;
      for (const k of Object.keys(tc)) {
        if (!hasOwn(tc, k)) continue;
        total += tc[k];
        if (tc[k] > best) best = tc[k];
      }
      if (total <= 0) continue;
      const purity = Math.floor((best * 1000) / total);
      const conf = Math.floor((Math.min(total, CORTEX_CONF_N) * 1000) / CORTEX_CONF_N);
      const target = Math.floor((purity * conf) / 1000);
      const cur = this.getClueRelevanceMilli(tag);
      const delta = clampInt(target - cur, -CORTEX_REL_STEP, CORTEX_REL_STEP);
      if (delta !== 0) {
        const after = clampInt(cur + delta, 0, 1000);
        this.clueRelevance[tag] = after;
        relevanceUpdatedCount += 1;
        this.emitAudit('relevance_note', {
          tag,
          beforeMilli: cur,
          afterMilli: after,
          deltaMilli: after - cur,
          cause: 'hard_verifier_cases',
          writesWeightMilli: false,
        });
      }
    }

    this.dayCofire = Object.create(null);
    this.dayUsed.clear();

    let echoCoolingHeatMilli: number | undefined;
    let echoDecayedHabitsCount: number | undefined;
    if (options.echoCooling) {
      if (options.habitOverlay) {
        const cooled = options.echoCooling.coolHabitOverlay(options.habitOverlay);
        echoCoolingHeatMilli = cooled.readoutHeatMilli;
        echoDecayedHabitsCount = cooled.decayedKeys;
      } else {
        echoCoolingHeatMilli = options.echoCooling.coolSteps(1);
      }
    }

    return {
      day: this.day,
      dryRun: false,
      frozen: this.frozen,
      wokenDormantCount,
      hebbUpdatedCount,
      decayedCount,
      dormantMarkedCount,
      fitNotesCount,
      sproutsCreatedCount,
      relevanceUpdatedCount,
      wouldHaveChangedCount,
      oodSurpriseCount,
      stateHash: this.stateHash(),
      ...(echoCoolingHeatMilli !== undefined ? { echoCoolingHeatMilli } : {}),
      ...(echoDecayedHabitsCount !== undefined ? { echoDecayedHabitsCount } : {}),
    };
  }

  public getTelemetry(): {
    readonly day: number;
    readonly frozen: boolean;
    readonly overlayCount: number;
    readonly fitCount: number;
    readonly contextCount: number;
    readonly caseCount: number;
    readonly sproutCount: number;
    readonly dormantCount: number;
    readonly ramRingCount: number;
    readonly pendingSpillCount: number;
    readonly stateHash: string;
  } {
    return {
      day: this.day,
      frozen: this.frozen,
      overlayCount: Object.keys(this.generalOverlay).length,
      fitCount: Object.keys(this.fitTable).length,
      contextCount: Object.keys(this.contexts).length,
      caseCount: Object.keys(this.cases).length,
      sproutCount: this.sprouts.length,
      dormantCount: this.dormantEdges.size,
      ramRingCount: this.recentRing.length,
      pendingSpillCount: this.pendingDiskEvents.length,
      stateHash: this.stateHash(),
    };
  }

  public stateHash(): string {
    const snap = this.exportSnapshot();
    const sortedOverlay = Object.keys(snap.generalOverlay)
      .sort()
      .map((k) => `${k}=${snap.generalOverlay[k]}`);
    const sortedFit = Object.keys(snap.fitTable)
      .sort()
      .map((k) => `${k}=${snap.fitTable[k]}`);
    const sortedCases = snap.cases.map((c) => `${c.key}:${c.count}`).sort();
    const sortedRel = Object.keys(snap.clueRelevance)
      .sort()
      .map((k) => `${k}=${snap.clueRelevance[k]}`);
    const sortedRuled = Object.keys(snap.ruledOut)
      .filter((k) => snap.ruledOut[k].dormant)
      .sort();
    return fnv1aHex(
      stableJson({
        seed: this.seed,
        sortedOverlay,
        sortedFit,
        sortedCases,
        sortedRel,
        sortedRuled,
        dormant: snap.dormantEdges,
        sprouts: snap.sprouts.map((s) => `${s.sourceConcept}>${s.targetConcept}:${s.weightMilli}`),
      }),
    );
  }

  public exportSnapshot(): SituationalCortexSnapshot {
    const cloneNumRecord = (src: Record<string, number>): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const k of Object.keys(src).sort()) out[k] = src[k];
      return out;
    };
    const ruledOutCopy: Record<string, { count: number; dormant: boolean; lastDay: number }> = {};
    for (const k of Object.keys(this.ruledOut).sort()) ruledOutCopy[k] = { ...this.ruledOut[k] };
    const ctxCopy: Record<string, SituationContext> = {};
    for (const k of Object.keys(this.contexts).sort()) ctxCopy[k] = this.contexts[k];
    const evCopy: Record<string, CortexClueEvidenceEntry> = {};
    for (const k of Object.keys(this.clueEvidence).sort()) {
      const e = this.clueEvidence[k];
      evCopy[k] = { present: cloneNumRecord(e.present), absent: cloneNumRecord(e.absent), n: e.n };
    }
    return {
      seed: this.seed,
      day: this.day,
      frozen: this.frozen,
      prevHash: this.prevHash,
      eventSeq: this.eventSeq,
      generalOverlay: cloneNumRecord(this.generalOverlay),
      fitTable: cloneNumRecord(this.fitTable),
      noteGen: cloneNumRecord(this.noteGen),
      ruledOut: ruledOutCopy,
      proven: Object.keys(this.proven).filter((k) => this.proven[k]).sort(),
      contexts: ctxCopy,
      cases: this.getCases().map((c) => ({ ...c, notHereOutcomes: [...c.notHereOutcomes] })),
      clueRelevance: cloneNumRecord(this.clueRelevance),
      clueEvidence: evCopy,
      idleDays: cloneNumRecord(this.idleDays),
      dormantEdges: Array.from(this.dormantEdges).sort(),
      sprouts: this.sprouts.map((s) => ({ ...s })),
    };
  }

  public checkpoint(): SituationalCortexSnapshot {
    return this.exportSnapshot();
  }

  public rollback(snapshot: SituationalCortexSnapshot): void {
    this.importSnapshot(snapshot);
  }

  public importSnapshot(snapshot: SituationalCortexSnapshot): void {
    if (!snapshot || typeof snapshot !== 'object') return;
    this.day = Math.trunc(snapshot.day ?? 0);
    this.frozen = Boolean(snapshot.frozen);
    this.prevHash = String(snapshot.prevHash || '00000000');
    this.eventSeq = Math.trunc(snapshot.eventSeq ?? 0);

    const copyIntoNull = (src: Readonly<Record<string, number>> | undefined): Record<string, number> => {
      const out: Record<string, number> = Object.create(null);
      if (!src) return out;
      for (const k of Object.keys(src)) {
        if (hasOwn(src, k) && Number.isFinite(src[k])) out[k] = Math.trunc(src[k]);
      }
      return out;
    };

    this.generalOverlay = copyIntoNull(snapshot.generalOverlay);
    this.fitTable = copyIntoNull(snapshot.fitTable);
    this.noteGen = copyIntoNull(snapshot.noteGen);
    this.clueRelevance = copyIntoNull(snapshot.clueRelevance);
    this.idleDays = copyIntoNull(snapshot.idleDays);

    this.ruledOut = Object.create(null);
    for (const k of Object.keys(snapshot.ruledOut ?? {})) {
      if (hasOwn(snapshot.ruledOut, k)) {
        this.ruledOut[k] = { ...snapshot.ruledOut[k] };
      }
    }
    this.proven = Object.create(null);
    for (const k of snapshot.proven ?? []) this.proven[k] = true;

    this.contexts = Object.create(null);
    for (const k of Object.keys(snapshot.contexts ?? {})) {
      if (hasOwn(snapshot.contexts, k)) this.contexts[k] = snapshot.contexts[k];
    }
    this.cases = Object.create(null);
    for (const c of snapshot.cases ?? []) {
      this.cases[c.key] = { ...c, notHereOutcomes: [...c.notHereOutcomes] };
    }
    this.clueEvidence = Object.create(null);
    for (const k of Object.keys(snapshot.clueEvidence ?? {})) {
      if (!hasOwn(snapshot.clueEvidence, k)) continue;
      const e = snapshot.clueEvidence[k];
      this.clueEvidence[k] = {
        present: copyIntoNull(e.present),
        absent: copyIntoNull(e.absent),
        n: Math.trunc(e.n ?? 0),
      };
    }
    this.dormantEdges = new Set(snapshot.dormantEdges ?? []);
    this.sprouts = (snapshot.sprouts ?? []).slice(0, this.promiseBook.maxSprouts).map((s) => ({ ...s }));
  }
}
