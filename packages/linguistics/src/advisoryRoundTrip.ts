// SPDX-License-Identifier: Apache-2.0
// @target: /packages/linguistics/src/advisoryRoundTrip.ts | @lang: typescript | @theory: Read-Only Advisory Round-Trip Diagnostics (RT-18)
// @intent: Provide strictly read-only Bragi-to-Saga and slim-card field round-trip diagnostics with zero automatic scarring or demotion until baseline false-positive rate measures < 5% and human review approves verified promotion.

import {
  LexicalOverlayView,
  compareCodeUnit,
  getDefaultYggdrasilLexicon,
  toAsciiLower,
  type CoreCardRecord,
  type LexicalPos,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import { synthesizeScoredSentence } from './bragiEngine';
import { analyzeProseWithSaga } from './sagaProseEngine';

export const ADVISORY_AUTO_SCAR_MAX_FP_MILLI = 50; // < 5% FP gate
export const ADVISORY_MODE_DEFAULT = 'read-only-advisory' as const;

export interface AdvisoryBragiSagaRoundTripResult {
  readonly mode: 'read-only-advisory';
  readonly autoScarringEnabled: false;
  readonly scarsApplied: 0;
  readonly demotionsApplied: 0;
  readonly requiresHumanApprovalForVerified: true;
  readonly fpGateMaxMilli: number;
  readonly synthesizedText: string;
  readonly targetSig: string;
  readonly focusRecovered: boolean;
  readonly extractedEntityCount: number;
  readonly discrepancies: readonly string[];
}

/**
 * Synthesizes a sentence via Bragi and re-parses it via Saga strictly in read-only
 * advisory mode (RT-18): zero scars or demotions are ever applied automatically.
 */
export function runAdvisoryBragiSagaRoundTrip(input: {
  readonly promptText?: string;
  readonly focusTitle?: string;
  readonly targetSig?: string;
  readonly seed?: string | number;
  readonly lexicon?: YggdrasilLexicalGraph;
}): AdvisoryBragiSagaRoundTripResult {
  const synth = synthesizeScoredSentence({
    ...(input.promptText !== undefined ? { promptText: input.promptText } : {}),
    ...(input.focusTitle !== undefined ? { focusTitle: input.focusTitle } : {}),
    ...(input.targetSig !== undefined ? { targetSig: input.targetSig } : {}),
    seed: input.seed ?? 42,
    ...(input.lexicon ? { lexicon: input.lexicon } : {}),
  });

  const parsed = analyzeProseWithSaga(
    synth.text,
    input.lexicon ? { lexicon: input.lexicon } : undefined,
  );

  const discrepancies: string[] = [];
  const focusRaw = String(input.focusTitle ?? '').trim().toLowerCase();
  const focusRecovered = !focusRaw
    ? parsed.entities.length > 0
    : synth.text.toLowerCase().includes(focusRaw) &&
      (parsed.entities.some((e) => e.name.toLowerCase().includes(focusRaw)) ||
        parsed.nounChunks.some((nc) => nc.text.toLowerCase().includes(focusRaw)));

  if (!focusRecovered) {
    discrepancies.push(`advisory:focus_not_recovered:${focusRaw || 'none'}`);
  }
  if (!synth.text.trim()) {
    discrepancies.push('advisory:empty_synthesis');
  }

  return {
    mode: ADVISORY_MODE_DEFAULT,
    autoScarringEnabled: false,
    scarsApplied: 0,
    demotionsApplied: 0,
    requiresHumanApprovalForVerified: true,
    fpGateMaxMilli: ADVISORY_AUTO_SCAR_MAX_FP_MILLI,
    synthesizedText: synth.text,
    targetSig: synth.targetSig,
    focusRecovered,
    extractedEntityCount: parsed.entities.length,
    discrepancies,
  };
}

export interface AdvisoryCodeCardContractResult {
  readonly mode: 'read-only-advisory';
  readonly ok: boolean;
  readonly scarsApplied: 0;
  readonly demotionsApplied: 0;
  readonly checkedFields: readonly ['members_preview', 'calls_preview'];
  readonly symbolName: string;
  readonly symbolKind: string;
  readonly missingMembers: readonly string[];
  readonly missingCalls: readonly string[];
}

/**
 * Checks a slim code (`TEC`) card strictly against typed envelope fields
 * (`fields.members_preview`, `fields.calls_preview`, `fields.symbol_name`, `fields.symbol_kind`)
 * without ever matching raw `card.content` or applying automatic scars (RT-18).
 */
export function runAdvisoryCodeCardContractCheck(input: {
  readonly card: CoreCardRecord;
  readonly expectedMembers?: readonly string[];
  readonly expectedCalls?: readonly string[];
}): AdvisoryCodeCardContractResult {
  const fields = input.card.fields ?? {};
  const symbolName = typeof fields.symbol_name === 'string' ? fields.symbol_name : '';
  const symbolKind = typeof fields.symbol_kind === 'string' ? fields.symbol_kind : '';
  const membersPreview = typeof fields.members_preview === 'string' ? fields.members_preview : '';
  const callsPreview = typeof fields.calls_preview === 'string' ? fields.calls_preview : '';

  const missingMembers: string[] = [];
  for (const m of input.expectedMembers ?? []) {
    const clean = String(m ?? '').trim();
    if (clean && !membersPreview.includes(clean)) {
      missingMembers.push(clean);
    }
  }
  const missingCalls: string[] = [];
  for (const c of input.expectedCalls ?? []) {
    const clean = String(c ?? '').trim();
    if (clean && !callsPreview.includes(clean)) {
      missingCalls.push(clean);
    }
  }

  return {
    mode: ADVISORY_MODE_DEFAULT,
    ok: missingMembers.length === 0 && missingCalls.length === 0,
    scarsApplied: 0,
    demotionsApplied: 0,
    checkedFields: ['members_preview', 'calls_preview'],
    symbolName,
    symbolKind,
    missingMembers,
    missingCalls,
  };
}

export type AdvisoryRoundTripMismatchKind =
  | 'INFLECTION_LOST'
  | 'HYPERNYM_DRIFT'
  | 'AMBIGUOUS_CONTEXT_CUE'
  | 'ANTONYM_FLIP';

export interface AdvisorySeedRoundTripSample {
  readonly synsetId: string;
  readonly lemma: string;
  readonly pos: LexicalPos;
  readonly synthesizedText: string;
  readonly focusRecovered: boolean;
  readonly mismatchKind: AdvisoryRoundTripMismatchKind | null;
}

export interface AdvisorySeedRoundTripSweepResult {
  readonly mode: 'read-only-advisory';
  readonly autoScarringEnabled: false;
  readonly scarsApplied: 0;
  readonly demotionsApplied: 0;
  readonly totalChecked: number;
  readonly mismatchCount: number;
  readonly fpRateMilli: number;
  readonly fpGateMaxMilli: number;
  readonly passesFpGate: boolean;
  readonly histogram: Readonly<Record<AdvisoryRoundTripMismatchKind, number>>;
  readonly samples: readonly AdvisorySeedRoundTripSample[];
}

/**
 * Executes a deterministic read-only Bragi-to-Saga round-trip sweep across `SEED_SYNSETS`
 * (NOUN, VERB, ADJ sample) over an isolated `LexicalOverlayView`, reporting exact mismatch
 * histogram and FP rate in integer milli units against `ADVISORY_AUTO_SCAR_MAX_FP_MILLI` (< 5%).
 */
export function runAdvisorySeedRoundTripSweep(options: {
  readonly lexicon?: YggdrasilLexicalGraph;
  readonly maxPerPos?: number;
  readonly seed?: string | number;
} = {}): AdvisorySeedRoundTripSweepResult {
  const baseLex = options.lexicon ?? getDefaultYggdrasilLexicon();
  const readOnlyView = new LexicalOverlayView(baseLex, {
    observerClearance: 'public',
    containerId: 'advisory:seed-sweep',
  });
  const maxPerPos = Math.max(1, Math.min(40, Math.trunc(options.maxPerPos ?? 12)));
  const seed = options.seed ?? 'wt-w2-seed-sweep';
  const targetPos: readonly LexicalPos[] = ['NOUN', 'VERB', 'ADJ'];

  const allSeeds = readOnlyView
    .listSynsets()
    .filter((s) => s.status === 'seed' && !s.id.endsWith('.part') && s.hypernymId !== null)
    .sort((a, b) => compareCodeUnit(a.id, b.id));

  const selected: typeof allSeeds = [];
  for (const pos of targetPos) {
    let count = 0;
    for (let i = 0; i < allSeeds.length && count < maxPerPos; i += 1) {
      const s = allSeeds[i];
      if (s.pos !== pos) continue;
      if (s.tags.includes('root') || s.tags.includes('auxiliary') || s.tags.includes('negation')) continue;
      selected.push(s);
      count += 1;
    }
  }

  const histogram: Record<AdvisoryRoundTripMismatchKind, number> = {
    INFLECTION_LOST: 0,
    HYPERNYM_DRIFT: 0,
    AMBIGUOUS_CONTEXT_CUE: 0,
    ANTONYM_FLIP: 0,
  };
  const samples: AdvisorySeedRoundTripSample[] = [];
  let mismatchCount = 0;

  for (let i = 0; i < selected.length; i += 1) {
    const s = selected[i];
    const focusTitle = s.lemma.replace(/_/g, ' ');
    const rt = runAdvisoryBragiSagaRoundTrip({
      focusTitle,
      targetSig: s.sig,
      promptText: s.gloss,
      seed: `${seed}:${s.id}`,
      lexicon: readOnlyView,
    });
    const textLow = toAsciiLower(rt.synthesizedText);
    const parentNode = s.hypernymId ? readOnlyView.peekSynset(s.hypernymId) : undefined;
    const parentLemma = parentNode ? toAsciiLower(parentNode.lemma.replace(/_/g, ' ')) : '';
    const hasAntonymFlip = s.antonyms.some((ant) => {
      const cleanAnt = toAsciiLower(ant.replace(/_/g, ' ').trim());
      if (cleanAnt.length < 3) return false;
      const re = new RegExp(`\\b${cleanAnt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      return re.test(textLow) && !textLow.includes(`not ${cleanAnt}`);
    });

    let mismatchKind: AdvisoryRoundTripMismatchKind | null = null;
    if (hasAntonymFlip) {
      mismatchKind = 'ANTONYM_FLIP';
    } else if (!rt.focusRecovered) {
      mismatchKind =
        s.inflections.length > 0 && !textLow.includes(toAsciiLower(focusTitle))
          ? 'INFLECTION_LOST'
          : s.contextCueTags.length > 0
            ? 'AMBIGUOUS_CONTEXT_CUE'
            : 'INFLECTION_LOST';
    } else if (parentLemma && !textLow.includes(parentLemma)) {
      mismatchKind = 'HYPERNYM_DRIFT';
    }

    if (mismatchKind) {
      mismatchCount += 1;
      histogram[mismatchKind] += 1;
    }
    samples.push({
      synsetId: s.id,
      lemma: s.lemma,
      pos: s.pos,
      synthesizedText: rt.synthesizedText,
      focusRecovered: rt.focusRecovered,
      mismatchKind,
    });
  }

  const totalChecked = samples.length;
  const fpRateMilli = Math.round((mismatchCount * 1000) / Math.max(1, totalChecked));

  return {
    mode: ADVISORY_MODE_DEFAULT,
    autoScarringEnabled: false,
    scarsApplied: 0,
    demotionsApplied: 0,
    totalChecked,
    mismatchCount,
    fpRateMilli,
    fpGateMaxMilli: ADVISORY_AUTO_SCAR_MAX_FP_MILLI,
    passesFpGate: fpRateMilli < ADVISORY_AUTO_SCAR_MAX_FP_MILLI,
    histogram,
    samples,
  };
}
