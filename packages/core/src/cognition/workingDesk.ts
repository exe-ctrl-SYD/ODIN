// @target: /packages/core/src/cognition/workingDesk.ts [new file] | @lang: typescript | @theory: Integer Working Desk Attention v5
// @intent: Pure integer Working Desk (Q/K cosine, RSP temperature/activation modulation, Huginn secrecy mask, [TBD] feature sink, Top-K eviction, and deterministic replay hash).

import {
  TBD_SENTINEL,
  compareCodeUnit,
  fxSoftmaxMilli,
  intCosineMilli,
  isTbdSentinel,
  softmaxBin,
} from '../kernel/fixedMath';
import type { ObserverRole } from '../knowledge/huginn/chokePoint';
import type { CoreCardRecord, CoreLinkRecord } from '../persistence/store';
import type { MetacognitiveModulationProfile } from './metacognitiveRsp';

export type WorkingDeskVisibility = 'public' | 'known-to-related' | 'hidden' | 'author-only';

export interface WorkingDeskRecord {
  readonly id: string;
  readonly concept: string;
  readonly features: readonly (number | string | null | undefined)[];
  readonly visibility: WorkingDeskVisibility;
  readonly isSecret?: boolean;
}

export interface WorkingDeskObserver {
  readonly id: string;
  readonly role?: ObserverRole;
  readonly relatedIds?: readonly string[];
}

export interface WorkingDeskEntry {
  readonly id: string;
  readonly concept: string;
  readonly milli: number;
  readonly bin: number;
  readonly shareMilli: number;
}

export interface WorkingDeskAttendInput {
  readonly query: readonly number[];
  readonly records: readonly WorkingDeskRecord[];
  readonly observer: WorkingDeskObserver;
  readonly activationEnergy?: number;
  readonly defaultTop?: number;
  readonly temperature?: number;
  readonly rspProfile?: Pick<
    MetacognitiveModulationProfile,
    'equilibriumStressMilli' | 'mctsExplorationMilli' | 'shouldSuppressLowPriorityTbd'
  >;
  readonly overlay?: Readonly<Record<string, number>>;
}

export interface WorkingDeskAttendResult {
  readonly gated: string[];
  readonly tbdSinkIds: string[];
  readonly evicted: string[];
  readonly desk: WorkingDeskEntry[];
  readonly bins: number[];
  readonly shares: number[];
  readonly exps: number[];
  readonly effectiveTemperature: number;
  readonly effectiveActivationEnergy: number;
  readonly replayHash: string;
}

function clampInt(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function featureHasTbd(features: readonly (number | string | null | undefined)[]): number[] | null {
  const clean: number[] = new Array(features.length);
  for (let i = 0; i < features.length; i += 1) {
    const v = features[i];
    if (v === null || v === undefined) return null;
    if (typeof v === 'string') {
      const s = v.trim().toUpperCase();
      if (!s || s === '[TBD]' || s === 'TBD' || s.startsWith('[TBD')) return null;
      const num = Number(s);
      if (!Number.isFinite(num) || isTbdSentinel(num)) return null;
      clean[i] = Math.trunc(num);
      continue;
    }
    if (typeof v !== 'number' || !Number.isFinite(v) || isTbdSentinel(v)) return null;
    clean[i] = Math.trunc(v);
  }
  return clean;
}

/** Huginn boundary gate for Working Desk records: hidden/author-only/secret never leak onto the desk. */
export function canPerceiveDeskRecord(
  record: Pick<WorkingDeskRecord, 'id' | 'visibility' | 'isSecret'>,
  observer: WorkingDeskObserver,
): boolean {
  if (observer.role === 'creator') return true;
  if (record.isSecret) return false;
  if (record.visibility === 'hidden' || record.visibility === 'author-only') return false;
  if (record.visibility === 'known-to-related') {
    return Array.isArray(observer.relatedIds) && observer.relatedIds.includes(record.id);
  }
  return record.visibility === 'public';
}

/** Modulates temperature and activation energy deterministically from an integer RSP profile. */
export function modulateDeskParamsWithRsp(
  baseTemperature: number,
  baseActivationEnergy: number,
  rspProfile?: WorkingDeskAttendInput['rspProfile'],
): { temperature: number; activationEnergy: number } {
  const baseT = Math.max(1, Math.trunc(baseTemperature));
  const baseAct = clampInt(baseActivationEnergy, -1000, 1000);
  if (!rspProfile) return { temperature: baseT, activationEnergy: baseAct };

  const stress = clampInt(rspProfile.equilibriumStressMilli ?? 0, 0, 1000);
  const explore = clampInt(rspProfile.mctsExplorationMilli ?? 0, 0, 1000);
  // High stress raises focus temperature slightly or suppresses noise; high exploration softens activation floor
  const tempBump = stress >= 700 ? 1 : 0;
  const actShift = Math.trunc((stress - 500) / 10) - Math.trunc(explore / 25);
  return {
    temperature: Math.max(1, baseT + tempBump),
    activationEnergy: clampInt(baseAct + actShift, -1000, 1000),
  };
}

/** Runs Attention Engine v5 integer Working Desk scoring, secrecy gating, eviction, and softmax shares. */
export function attendWorkingDesk(input: WorkingDeskAttendInput): WorkingDeskAttendResult {
  const baseTemp = input.temperature ?? 1;
  if (!Number.isFinite(baseTemp) || baseTemp <= 0) {
    throw new Error('attendWorkingDesk temperature must be greater than zero');
  }
  const cleanQuery = featureHasTbd(input.query);
  if (!cleanQuery) {
    throw new Error('attendWorkingDesk query contains [TBD] or non-finite values');
  }

  const defaultTop = Math.max(1, Math.trunc(input.defaultTop ?? 10));
  const { temperature: effTemp, activationEnergy: effBaseAct } = modulateDeskParamsWithRsp(
    baseTemp,
    input.activationEnergy ?? 0,
    input.rspProfile,
  );
  const overlay = input.overlay ?? {};

  const gated: string[] = [];
  const tbdSinkIds: string[] = [];
  const scored: Array<{ id: string; concept: string; milli: number }> = [];

  for (const rec of input.records) {
    if (!rec || !rec.id) continue;
    if (!canPerceiveDeskRecord(rec, input.observer)) {
      gated.push(rec.id);
      continue;
    }
    const cleanVec = featureHasTbd(rec.features);
    if (!cleanVec || cleanVec.length !== cleanQuery.length) {
      tbdSinkIds.push(rec.id);
      continue;
    }
    const { milli } = intCosineMilli(cleanQuery, cleanVec);
    const habit = Object.prototype.hasOwnProperty.call(overlay, rec.concept)
      ? clampInt(overlay[rec.concept] ?? 0, -200, 200)
      : 0;
    const effective = clampInt(effBaseAct - habit, -1000, 1000);
    if (milli < effective) continue;
    scored.push({ id: rec.id, concept: rec.concept, milli });
  }

  scored.sort((a, b) => b.milli - a.milli || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const kept = scored.slice(0, defaultTop);
  const evicted = scored.slice(defaultTop).map((r) => r.id);
  const bins = kept.map((row) => softmaxBin(row.milli, effTemp));
  const soft = fxSoftmaxMilli(bins);
  const desk: WorkingDeskEntry[] = kept.map((row, idx) => ({
    id: row.id,
    concept: row.concept,
    milli: row.milli,
    bin: bins[idx] ?? 0,
    shareMilli: soft.milli[idx] ?? 0,
  }));

  const replayPayload = desk.map((d) => `${d.id}:${d.milli}:${d.shareMilli}`).join('|');
  return {
    gated,
    tbdSinkIds,
    evicted,
    desk,
    bins,
    shares: soft.milli,
    exps: soft.exps,
    effectiveTemperature: effTemp,
    effectiveActivationEnergy: effBaseAct,
    replayHash: fnv1aHex(`${effTemp}:${effBaseAct}:${replayPayload}`),
  };
}

export interface SelectTopKDeskNodesOptions {
  readonly queryText?: string;
  readonly seedNuids?: readonly string[];
  readonly topK?: number;
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly rspProfile?: WorkingDeskAttendInput['rspProfile'];
  readonly overlay?: Readonly<Record<string, number>>;
}

export interface TopKDeskNodeScore {
  readonly card: CoreCardRecord;
  readonly scoreMilli: number;
  readonly conceptKey: string;
}

/**
 * Huginn-aware Top-K selector over vault cards for Muninn horizon slicing and Valkyrie forks.
 * Uses pure integer scoring (seed match, query token overlap, incident degree, trust confidence,
 * plus optional ConceptHabitOverlay and RSP stress modulation) in bounded O(V + E).
 */
export function selectTopKDeskNodes(
  cards: readonly CoreCardRecord[],
  links: readonly CoreLinkRecord[],
  options: SelectTopKDeskNodesOptions = {},
): TopKDeskNodeScore[] {
  const topK = Math.max(1, Math.trunc(options.topK ?? 64));
  const role: ObserverRole = options.role ?? 'creator';
  const observerId = options.observer ?? 'creator:odin';
  const isCreator = role === 'creator' || observerId.startsWith('creator:');

  const degreeByNuid = Object.create(null) as Record<string, number>;
  for (const l of links) {
    if (!l) continue;
    if (l.isSecret && !isCreator) continue;
    degreeByNuid[l.sourceNuid] = (degreeByNuid[l.sourceNuid] ?? 0) + 1;
    if (l.targetNuid !== l.sourceNuid) {
      degreeByNuid[l.targetNuid] = (degreeByNuid[l.targetNuid] ?? 0) + 1;
    }
  }

  const seedSet = new Set<string>(options.seedNuids ?? []);
  for (const l of links) {
    if (!l || (l.isSecret && !isCreator)) continue;
    if (seedSet.has(l.sourceNuid)) seedSet.add(l.targetNuid);
  }

  const queryTerms = String(options.queryText ?? '')
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 3);
  const overlay = options.overlay ?? {};
  const rspStressBoost = options.rspProfile && options.rspProfile.equilibriumStressMilli >= 650 ? 40 : 0;

  const scored: TopKDeskNodeScore[] = [];
  for (const card of cards) {
    if (!card || card.deleted) continue;
    if (!isCreator) {
      const bState = card.boundary?.state ?? 'open';
      const clearance = card.boundary?.clearance ?? 'public';
      if (bState === 'sealed' || bState === 'isolated' || clearance === 'author-only') {
        continue;
      }
    }

    const titleLow = String(card.title ?? '').toLowerCase();
    const contentLow = String(card.content ?? '').slice(0, 320).toLowerCase();
    let tokenHits = 0;
    for (const qt of queryTerms) {
      if (titleLow.includes(qt)) tokenHits += 2;
      else if (contentLow.includes(qt)) tokenHits += 1;
    }

    const deg = Object.prototype.hasOwnProperty.call(degreeByNuid, card.nuid) ? degreeByNuid[card.nuid] : 0;
    const rawConf = card.fields?.confidence_milli;
    const parsedConf =
      typeof rawConf === 'string' && !rawConf.trim().startsWith('[TBD')
        ? Number.parseInt(rawConf, 10)
        : 500;
    const confPart = Number.isFinite(parsedConf) && parsedConf !== TBD_SENTINEL ? Math.trunc(parsedConf / 10) : 0;
    const conceptKey = titleLow.trim() || card.nuid.toLowerCase();
    const habit = Object.prototype.hasOwnProperty.call(overlay, conceptKey)
      ? clampInt(overlay[conceptKey] ?? 0, -200, 200)
      : 0;
    const seedBonus = seedSet.has(card.nuid) ? 350 : 0;
    const sigBonus = card.sig === 'RUNE' ? 120 : 0;
    const scoreMilli = seedBonus + sigBonus + Math.min(400, tokenHits * 90) + Math.min(180, deg * 25) + confPart + habit + rspStressBoost;
    scored.push({ card, scoreMilli, conceptKey });
  }

  scored.sort((a, b) => b.scoreMilli - a.scoreMilli || compareCodeUnit(a.card.nuid, b.card.nuid));
  return scored.slice(0, topK);
}
