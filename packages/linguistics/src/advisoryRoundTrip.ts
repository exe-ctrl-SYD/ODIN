// SPDX-License-Identifier: Apache-2.0
// @target: /packages/linguistics/src/advisoryRoundTrip.ts | @lang: typescript | @theory: Read-Only Advisory Round-Trip Diagnostics (RT-18)
// @intent: Provide strictly read-only Bragi-to-Saga and slim-card field round-trip diagnostics with zero automatic scarring or demotion until baseline false-positive rate measures < 5% and human review approves verified promotion.

import {
  LexicalOverlayView,
  appendDerivationStep,
  compareCodeUnit,
  getDefaultYggdrasilLexicon,
  sanitizeCreditKey,
  toAsciiLower,
  walkBlameChain,
  type BlameWalkOutcome,
  type CoreCardRecord,
  type CoreNodeBoundary,
  type DerivationStep,
  type FieldVisibility,
  type LexicalPos,
  type YggdrasilLexicalGraph,
} from '@workspace/core';
import { isCodeIdentifierToken, synthesizeScoredSentence } from './bragiEngine';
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

function hasExactIdentifierToken(text: string, ident: string): boolean {
  if (!ident) return false;
  let from = 0;
  while (from <= text.length - ident.length) {
    const idx = text.indexOf(ident, from);
    if (idx === -1) return false;
    const prev = idx > 0 ? text.charCodeAt(idx - 1) : 0;
    const next = idx + ident.length < text.length ? text.charCodeAt(idx + ident.length) : 0;
    const isIdentChar = (c: number): boolean =>
      (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
    if (!isIdentChar(prev) && !isIdentChar(next)) return true;
    from = idx + 1;
  }
  return false;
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
    ...(input.focusTitle !== undefined ? { focusTerm: input.focusTitle } : {}),
    ...(input.targetSig !== undefined ? { targetSig: input.targetSig } : {}),
    seed: input.seed ?? 42,
    ...(input.lexicon ? { lexicon: input.lexicon } : {}),
  });

  const parsed = analyzeProseWithSaga(
    synth.text,
    input.lexicon ? { lexicon: input.lexicon } : undefined,
  );

  const discrepancies: string[] = [];
  const focusTrimmed = String(input.focusTitle ?? '').trim();
  const focusAscii = toAsciiLower(focusTrimmed);
  const isIdentFocus = isCodeIdentifierToken(focusTrimmed);
  const synthLow = toAsciiLower(synth.text);
  const firstClause = synth.text.split(/[.,;]/, 1)[0] ?? '';
  const focusRecovered = !focusAscii
    ? parsed.entities.length > 0
    : isIdentFocus
      ? hasExactIdentifierToken(synth.text, focusTrimmed) &&
        (parsed.entities.some((e) => toAsciiLower(e.name).includes(focusAscii)) ||
          parsed.nounChunks.some((nc) => toAsciiLower(nc.text).includes(focusAscii)) ||
          parsed.keyterms.some((kt) => toAsciiLower(kt.term).includes(focusAscii)) ||
          hasExactIdentifierToken(firstClause, focusTrimmed))
      : synthLow.includes(focusAscii) &&
        (parsed.entities.some((e) => toAsciiLower(e.name).includes(focusAscii)) ||
          parsed.nounChunks.some((nc) => toAsciiLower(nc.text).includes(focusAscii)));

  if (!focusRecovered) {
    discrepancies.push(`advisory:focus_not_recovered:${isIdentFocus ? focusTrimmed : (focusAscii || 'none')}`);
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

export type CodeDomainMismatchClass =
  | 'NORMALIZATION_ASYMMETRY'
  | 'STALE_FIELD_ASSERTION'
  | 'CONTRACT_ARITY_SKEW'
  | 'ORPHAN_FRAME_EFFECT'
  | 'UNCHECKED_OPAQUE_ASSERTION';

export interface CodeDomainAdvisoryMismatch {
  readonly code: CodeDomainMismatchClass;
  readonly target: string;
  readonly detail: string;
  readonly blame?: BlameWalkOutcome;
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
  readonly mismatches: readonly CodeDomainAdvisoryMismatch[];
  readonly blameOutcomes: readonly BlameWalkOutcome[];
}

const SLIM_MOVED_FIELD_TOKENS = new Set([
  'Members:',
  'Calls:',
  'members_preview',
  'calls_preview',
  'const_table_summary',
]);

function isOpaqueRegexPattern(pattern: string): boolean {
  const s = String(pattern ?? '').trim();
  if (!s) return false;
  return /\(\?[=!<]|\\[1-9]|(?<!\\)\([^)]*\|[^)]*\)|(?<!\\)\[[^\]]+\]|(?<!\\)[+*?]\{?|[{}]/.test(s);
}

function parseArityFromCardFields(fields: Readonly<Record<string, unknown>>): number | null {
  if (typeof fields.arity === 'number' && Number.isFinite(fields.arity)) {
    return Math.max(0, Math.trunc(fields.arity));
  }
  if (typeof fields.signature === 'string') {
    const open = fields.signature.indexOf('(');
    const close = fields.signature.indexOf(')', open + 1);
    if (open >= 0 && close > open) {
      const inner = fields.signature.slice(open + 1, close).trim();
      if (!inner) return 0;
      return inner.split(',').filter((p) => p.trim().length > 0).length;
    }
  }
  return null;
}

function extractPreviewTokenSet(preview: string): ReadonlySet<string> {
  const out = new Set<string>();
  const trimmed = preview.trim();
  if (!trimmed) return out;
  for (const raw of trimmed.split(/[\s,;]+/)) {
    const cleaned = raw.replace(/(?:\.{2,}|…+)$/, '').replace(/\(\)$/, '').trim();
    if (cleaned && cleaned !== '...' && cleaned !== '…') {
      out.add(cleaned);
    }
  }
  return out;
}

/**
 * Checks a slim code (`TEC`) card strictly against typed envelope fields
 * (`fields.members_preview`, `fields.calls_preview`, `fields.symbol_name`, `fields.symbol_kind`)
 * and emits typed Wave W3 Code-Domain advisory mismatches routed through `walkBlameChain`
 * without ever matching raw `card.content` or applying automatic scars (RT-18 / W3).
 */
export function runAdvisoryCodeCardContractCheck(input: {
  readonly card: CoreCardRecord;
  readonly expectedMembers?: readonly string[];
  readonly expectedCalls?: readonly string[];
  readonly expectedArity?: number;
  readonly expectedEffects?: readonly string[];
  readonly siblingNormalizations?: ReadonlyArray<{
    readonly branchId: string;
    readonly normalizedValue: string;
    readonly containerId?: string;
    readonly boundary?: CoreNodeBoundary;
  }>;
  readonly consumerFieldAssertions?: ReadonlyArray<{
    readonly assertionSource: string;
    readonly targetField?: string;
    readonly regexPattern?: string;
    readonly containerId?: string;
    readonly boundary?: CoreNodeBoundary;
  }>;
  readonly derivationTrace?: readonly DerivationStep[];
  readonly observerClearance?: FieldVisibility;
}): AdvisoryCodeCardContractResult {
  const fields = input.card.fields ?? {};
  const observerClearance: FieldVisibility = input.observerClearance ?? 'public';
  const symbolName = typeof fields.symbol_name === 'string' ? fields.symbol_name : '';
  const symbolKind = typeof fields.symbol_kind === 'string' ? fields.symbol_kind : '';
  const membersPreview = typeof fields.members_preview === 'string' ? fields.members_preview : '';
  const callsPreview = typeof fields.calls_preview === 'string' ? fields.calls_preview : '';
  const memberTokens = extractPreviewTokenSet(membersPreview);
  const callTokens = extractPreviewTokenSet(callsPreview);

  const missingMembers: string[] = [];
  for (const m of input.expectedMembers ?? []) {
    const clean = String(m ?? '').trim();
    if (clean && !memberTokens.has(clean)) {
      missingMembers.push(clean);
    }
  }
  const missingCalls: string[] = [];
  for (const c of input.expectedCalls ?? []) {
    const clean = String(c ?? '').trim();
    if (clean && !callTokens.has(clean)) {
      missingCalls.push(clean);
    }
  }

  const mismatches: CodeDomainAdvisoryMismatch[] = [];
  const blameOutcomes: BlameWalkOutcome[] = [];

  const runBlameOnTrace = (
    trace: readonly DerivationStep[],
    failingStepId: number,
  ): BlameWalkOutcome => {
    const out = walkBlameChain(trace, failingStepId, { observerClearance });
    blameOutcomes.push(out);
    return out;
  };

  // 1. NORMALIZATION_ASYMMETRY
  if (Array.isArray(input.siblingNormalizations) && input.siblingNormalizations.length >= 2) {
    const distinct = new Set(input.siblingNormalizations.map((s) => String(s.normalizedValue ?? '')));
    if (distinct.size >= 2) {
      let blame: BlameWalkOutcome | undefined;
      if (input.derivationTrace && input.derivationTrace.length > 0) {
        const lastStep = input.derivationTrace[input.derivationTrace.length - 1];
        blame = runBlameOnTrace(input.derivationTrace, lastStep.stepId);
      } else {
        const trace: DerivationStep[] = [];
        appendDerivationStep(trace, {
          stepId: 0,
          parentStep: null,
          kind: 'root',
          nodeId: sanitizeCreditKey(symbolName || input.card.nuid || 'code:root'),
          containerId: sanitizeCreditKey(input.card.parentContainerId ?? 'code:root'),
          contractSatisfied: true,
        });
        const baseline = String(input.siblingNormalizations[0].normalizedValue ?? '');
        let failingId = 0;
        for (let i = 0; i < input.siblingNormalizations.length; i += 1) {
          const sib = input.siblingNormalizations[i];
          const stepId = i + 1;
          const matches = String(sib.normalizedValue ?? '') === baseline;
          appendDerivationStep(trace, {
            stepId,
            parentStep: 0,
            kind: 'leaf',
            nodeId: sanitizeCreditKey(sib.branchId || `branch:${i}`),
            containerId: sanitizeCreditKey(sib.containerId ?? input.card.parentContainerId ?? 'code:branch'),
            ...(sib.boundary ? { boundary: sib.boundary } : {}),
            contractSatisfied: matches,
          });
          if (!matches && failingId === 0) failingId = stepId;
        }
        if (failingId > 0) {
          blame = runBlameOnTrace(trace, failingId);
        }
      }
      mismatches.push({
        code: 'NORMALIZATION_ASYMMETRY',
        target: symbolName || input.card.title,
        detail: `Divergent sibling normalizations across ${input.siblingNormalizations.length} branch(es)`,
        ...(blame ? { blame } : {}),
      });
    }
  }

  // 2. CONTRACT_ARITY_SKEW
  if (typeof input.expectedArity === 'number' && Number.isFinite(input.expectedArity)) {
    const actualArity = parseArityFromCardFields(fields);
    if (actualArity !== null && actualArity !== Math.trunc(input.expectedArity)) {
      mismatches.push({
        code: 'CONTRACT_ARITY_SKEW',
        target: symbolName || input.card.title,
        detail: `expectedArity=${Math.trunc(input.expectedArity)} actualArity=${actualArity}`,
      });
    }
  }

  // 3. ORPHAN_FRAME_EFFECT
  if (Array.isArray(input.expectedEffects) && input.expectedEffects.length > 0) {
    const cardEffects = new Set<string>();
    const rawEff = fields.effects;
    if (Array.isArray(rawEff)) {
      for (const e of rawEff) cardEffects.add(toAsciiLower(String(e ?? '').trim()));
    } else if (typeof rawEff === 'string') {
      for (const e of rawEff.split(',')) {
        const clean = toAsciiLower(e.trim());
        if (clean) cardEffects.add(clean);
      }
    }
    const callsLow = toAsciiLower(callsPreview);
    for (const eff of input.expectedEffects) {
      const clean = toAsciiLower(String(eff ?? '').trim());
      if (!clean) continue;
      if (!cardEffects.has(clean) && !callsLow.includes(clean)) {
        mismatches.push({
          code: 'ORPHAN_FRAME_EFFECT',
          target: clean,
          detail: `Effect "${clean}" missing from card fields.effects and calls_preview`,
        });
      }
    }
  }

  // 4. STALE_FIELD_ASSERTION & 5. UNCHECKED_OPAQUE_ASSERTION
  for (const assertion of input.consumerFieldAssertions ?? []) {
    if (!assertion) continue;
    const src = String(assertion.assertionSource ?? '').trim();
    const targetField = String(assertion.targetField ?? '').trim();
    if (assertion.regexPattern && isOpaqueRegexPattern(assertion.regexPattern)) {
      mismatches.push({
        code: 'UNCHECKED_OPAQUE_ASSERTION',
        target: src || 'assertion',
        detail: 'Regex pattern exceeds structured field-accessor bounds',
      });
      continue;
    }
    const targetsMovedContent =
      (targetField === 'content' || /\bcontent\b/.test(src)) &&
      Array.from(SLIM_MOVED_FIELD_TOKENS).some((tok) => src.includes(tok));
    const missingTypedField =
      targetField !== '' &&
      targetField !== 'content' &&
      !(Object.prototype.hasOwnProperty.call(fields, targetField) && fields[targetField] !== undefined && fields[targetField] !== '');
    if (targetsMovedContent || missingTypedField) {
      const blame = input.derivationTrace && input.derivationTrace.length > 0
        ? runBlameOnTrace(input.derivationTrace, input.derivationTrace[input.derivationTrace.length - 1].stepId)
        : undefined;
      mismatches.push({
        code: 'STALE_FIELD_ASSERTION',
        target: targetField || src || 'field',
        detail: targetsMovedContent
          ? `Assertion targets moved slim-card field via raw content (${src})`
          : `Typed field "${targetField}" absent or empty on card envelope`,
        ...(blame ? { blame } : {}),
      });
    }
  }

  mismatches.sort(
    (a, b) =>
      compareCodeUnit(a.code, b.code) ||
      compareCodeUnit(a.target, b.target) ||
      compareCodeUnit(a.detail, b.detail),
  );

  return {
    mode: ADVISORY_MODE_DEFAULT,
    ok: missingMembers.length === 0 && missingCalls.length === 0 && mismatches.length === 0,
    scarsApplied: 0,
    demotionsApplied: 0,
    checkedFields: ['members_preview', 'calls_preview'],
    symbolName,
    symbolKind,
    missingMembers,
    missingCalls,
    mismatches,
    blameOutcomes,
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
