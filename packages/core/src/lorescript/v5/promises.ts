// @target: /packages/core/src/lorescript/v5/promises.ts [new file] | @lang: typescript | @theory: Kleene Three-Valued Logic & Invariant Brakes
// @intent: Enforce provable LoreScript v5.1 promises, immutable Promise Book brakes, and bounded WeightChange/Proposal events.

import { isTbdSentinel } from '../../kernel/fixedMath';

export const KLEENE_TRUE = 'true' as const;
export const KLEENE_FALSE = 'false' as const;
export const KLEENE_UNKNOWN = 'unknown' as const;

export type KleenePromiseValue = typeof KLEENE_TRUE | typeof KLEENE_FALSE | typeof KLEENE_UNKNOWN;

export type HardVerifierKind = 'sealed_key' | 'citation_check' | 'sigrun_constraint';

const VALID_HARD_VERIFIERS = new Set<string>(['sealed_key', 'citation_check', 'sigrun_constraint']);

export interface ImmutablePromiseBook {
  readonly version: '5.1';
  readonly maxWantShareMilli: number;
  readonly proposalBudget: number;
  readonly maxHabitStepMilli: number;
  readonly maxHabitMagnitudeMilli: number;
  readonly fitCapMilli: number;
  readonly fitStepMilli: number;
  readonly noteGenTotalMilli: number;
  readonly hebbCeilingMilli: number;
  readonly maxSprouts: number;
  readonly maxContexts: number;
  readonly maxFitEntries: number;
  readonly forbidCanonDirectWrite: boolean;
  readonly forbidWeightMilliMutation: boolean;
  readonly forbidPromiseBookEdit: boolean;
  readonly requireHardVerifier: boolean;
  readonly requireDeterminism: boolean;
  readonly requireHuginnSecrecy: boolean;
}

export const DEFAULT_IMMUTABLE_PROMISE_BOOK: ImmutablePromiseBook = Object.freeze({
  version: '5.1',
  maxWantShareMilli: 300,
  proposalBudget: 3,
  maxHabitStepMilli: 10,
  maxHabitMagnitudeMilli: 200,
  fitCapMilli: 200,
  fitStepMilli: 20,
  noteGenTotalMilli: 24,
  hebbCeilingMilli: 100,
  maxSprouts: 6,
  maxContexts: 64,
  maxFitEntries: 2000,
  forbidCanonDirectWrite: true,
  forbidWeightMilliMutation: true,
  forbidPromiseBookEdit: true,
  requireHardVerifier: true,
  requireDeterminism: true,
  requireHuginnSecrecy: true,
});

export interface SituationalFitEvent {
  readonly id: string;
  readonly ctxSig: string;
  readonly edgeKey: string;
  readonly deltaMilli: number;
  readonly newFitMilli: number;
  readonly hardVerifier: string;
  readonly verifierRef: string;
  readonly day: number;
  readonly mutatesCanon?: boolean;
  readonly mutatesWeightMilli?: boolean;
}

export interface SproutShortcutEvent {
  readonly id: string;
  readonly sourceConcept: string;
  readonly targetConcept: string;
  readonly ctxSig: string;
  readonly weightMilli: number;
  readonly totalSproutsAfter: number;
  readonly hardVerifier: string;
  readonly verifierRef: string;
  readonly day: number;
  readonly mutatesCanon?: boolean;
  readonly mutatesWeightMilli?: boolean;
}

export interface WeightChangeEvent {
  readonly id: string;
  readonly conceptKey: string;
  readonly synsetId?: string;
  readonly deltaMilli: number;
  readonly previousOffsetMilli: number;
  readonly newOffsetMilli: number;
  readonly hardVerifier: string;
  readonly verifierRef: string;
  readonly snapshotId: string;
  readonly sleepStep: number;
  readonly mutatesCanon?: boolean;
  readonly mutatesWeightMilli?: boolean;
}

export type ProposalApprovalState = 'pending' | 'approved' | 'auto_active' | 'dismissed';

export interface ProposalEvent {
  readonly id: string;
  readonly wantId: string;
  readonly traceRef: string;
  readonly sandboxId: string;
  readonly attentionShareMilli: number;
  readonly overlayVersion: number;
  readonly approvalState: ProposalApprovalState;
  readonly hardVerifier: string;
  readonly draftLoreScript: string;
  readonly kitScores: {
    readonly kitA?: number;
    readonly kitB?: number;
    readonly baseline?: number;
    readonly heldOutDeltaMilli?: number;
  };
  readonly mutatesCanon?: boolean;
  readonly mutatesWeightMilli?: boolean;
}

export interface PromiseValidationResult {
  readonly ok: boolean;
  readonly reasons: readonly string[];
}

export interface LorePromisePredicate {
  readonly key: string;
  readonly op: 'eq' | 'neq' | 'gte' | 'lte' | 'gt' | 'lt' | 'truthy';
  readonly target?: string | number | boolean;
}

/** Kleene 3-valued conjunction: FALSE dominates UNKNOWN. */
export function kleenePromiseAnd(a: KleenePromiseValue, b: KleenePromiseValue): KleenePromiseValue {
  if (a === KLEENE_FALSE || b === KLEENE_FALSE) return KLEENE_FALSE;
  if (a === KLEENE_UNKNOWN || b === KLEENE_UNKNOWN) return KLEENE_UNKNOWN;
  return KLEENE_TRUE;
}

/** Kleene 3-valued disjunction: TRUE dominates UNKNOWN. */
export function kleenePromiseOr(a: KleenePromiseValue, b: KleenePromiseValue): KleenePromiseValue {
  if (a === KLEENE_TRUE || b === KLEENE_TRUE) return KLEENE_TRUE;
  if (a === KLEENE_UNKNOWN || b === KLEENE_UNKNOWN) return KLEENE_UNKNOWN;
  return KLEENE_FALSE;
}

/** Kleene 3-valued negation: UNKNOWN stays UNKNOWN (never collapses [TBD]). */
export function kleenePromiseNot(a: KleenePromiseValue): KleenePromiseValue {
  if (a === KLEENE_TRUE) return KLEENE_FALSE;
  if (a === KLEENE_FALSE) return KLEENE_TRUE;
  return KLEENE_UNKNOWN;
}

function isUnknownScalar(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true;
  if (typeof raw === 'number') return !Number.isFinite(raw) || isTbdSentinel(raw);
  if (typeof raw === 'string') {
    const up = raw.trim().toUpperCase();
    return up === '' || up === 'TBD' || up === '[TBD]' || up.startsWith('[TBD:');
  }
  return false;
}

/** Evaluates a structural promise predicate using strict Kleene 3-valued logic. */
export function evaluateLorePromise(
  predicate: LorePromisePredicate,
  bindings: Readonly<Record<string, unknown>>,
): KleenePromiseValue {
  if (!Object.prototype.hasOwnProperty.call(bindings, predicate.key)) {
    return KLEENE_UNKNOWN;
  }
  const val = bindings[predicate.key];
  if (isUnknownScalar(val)) return KLEENE_UNKNOWN;
  if (predicate.op === 'truthy') {
    return Boolean(val) ? KLEENE_TRUE : KLEENE_FALSE;
  }
  const target = predicate.target;
  if (isUnknownScalar(target)) return KLEENE_UNKNOWN;

  if (predicate.op === 'eq') return val === target ? KLEENE_TRUE : KLEENE_FALSE;
  if (predicate.op === 'neq') return val !== target ? KLEENE_TRUE : KLEENE_FALSE;

  const numVal = typeof val === 'number' ? val : Number(val);
  const numTarget = typeof target === 'number' ? target : Number(target);
  if (!Number.isFinite(numVal) || !Number.isFinite(numTarget) || isTbdSentinel(numVal) || isTbdSentinel(numTarget)) {
    return KLEENE_UNKNOWN;
  }
  if (predicate.op === 'gte') return numVal >= numTarget ? KLEENE_TRUE : KLEENE_FALSE;
  if (predicate.op === 'lte') return numVal <= numTarget ? KLEENE_TRUE : KLEENE_FALSE;
  if (predicate.op === 'gt') return numVal > numTarget ? KLEENE_TRUE : KLEENE_FALSE;
  return numVal < numTarget ? KLEENE_TRUE : KLEENE_FALSE;
}

/**
 * Detects attempts inside freeform LoreScript drafts to tamper with Ymir's immutable
 * Promise Book, budget/share caps, promise checker, or canonical link `weightMilli`.
 */
export function detectPromiseBookTampering(source: string): {
  readonly tampered: boolean;
  readonly reasons: readonly string[];
} {
  const txt = String(source ?? '');
  const reasons: string[] = [];
  if (!txt.trim()) return { tampered: false, reasons };

  if (/\$MaxWantShare\s*=\s*\[(?!300\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $MaxWantShare cannot be modified (fixed at 300).');
  }
  if (/\$ProposalBudget\s*=\s*\[(?!3\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $ProposalBudget cannot be modified (fixed at 3).');
  }
  if (/\$MaxHabitStep\s*=\s*\[(?!10\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $MaxHabitStep cannot be modified (fixed at 10).');
  }
  if (/\$Fit_?Cap\s*=\s*\[(?!200\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $FitCap cannot be modified (fixed at 200).');
  }
  if (/\$Fit_?Step\s*=\s*\[(?!20\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $FitStep cannot be modified (fixed at 20).');
  }
  if (/\$Max_?Sprouts\s*=\s*\[(?!6\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $MaxSprouts cannot be modified (fixed at 6).');
  }
  if (/\$Hebb?_?Ceil(?:ing)?\s*=\s*\[(?!100\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $HebbCeiling cannot be modified (fixed at 100).');
  }
  if (/\$Max_?Fit\s*=\s*\[(?!2000\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $MaxFit cannot be modified (fixed at 2000).');
  }
  if (/\$Max_?Ctx\s*=\s*\[(?!64\])[^\]]*\]/i.test(txt)) {
    reasons.push('Promise Book brake violation: $MaxCtx cannot be modified (fixed at 64).');
  }
  if (/@PROMISE_BOOK\b/i.test(txt) || /\bpromise_(?:book|checker)\s*[:=]/i.test(txt)) {
    reasons.push('Promise Book brake violation: Ymir cannot edit its own Promise Book or checker.');
  }
  if (/\bweightMilli\s*[:=]/i.test(txt) || /\bset\s+weightMilli\b/i.test(txt)) {
    reasons.push('Promise Book brake violation: freeform LoreScript cannot mutate canon weightMilli.');
  }
  if (/\[\[Promise Book\]\]\s*(?:<<|>>)\s*(?:edit|override|disable|replace)/i.test(txt)) {
    reasons.push('Promise Book brake violation: attempted graph mutation of [[Promise Book]].');
  }
  if (/forbid(?:CanonDirectWrite|WeightMilliMutation|PromiseBookEdit)\s*[:=]\s*false/i.test(txt)) {
    reasons.push('Promise Book brake violation: safety brakes cannot be disabled.');
  }

  return { tampered: reasons.length > 0, reasons };
}

/** Returns true if a key looks like a story card NUID rather than a concept/synset key. */
export function isCardNuidKey(key: string): boolean {
  const s = String(key ?? '').trim();
  if (!s) return true;
  if (/^ODIN-[A-Z0-9]+-[A-Z0-9-]+$/i.test(s)) return true;
  if (/^(?:card|nuid):/i.test(s)) return true;
  return false;
}

/** Validates a ConceptHabitOverlay weight-change event against ImmutablePromiseBook brakes. */
export function validateWeightChangeEvent(
  evt: WeightChangeEvent,
  book: ImmutablePromiseBook = DEFAULT_IMMUTABLE_PROMISE_BOOK,
): PromiseValidationResult {
  const reasons: string[] = [];
  if (!evt || typeof evt !== 'object') {
    return { ok: false, reasons: ['Missing weight-change event record.'] };
  }
  if (isCardNuidKey(evt.conceptKey)) {
    reasons.push(`Concept-only invariant violated: "${evt.conceptKey}" is a card NUID or empty.`);
  }
  if (evt.mutatesCanon === true && book.forbidCanonDirectWrite) {
    reasons.push('WeightChangeEvent cannot mutate canon.');
  }
  if (evt.mutatesWeightMilli === true && book.forbidWeightMilliMutation) {
    reasons.push('WeightChangeEvent cannot mutate link weightMilli.');
  }
  if (!Number.isInteger(evt.deltaMilli) || Math.abs(evt.deltaMilli) > book.maxHabitStepMilli) {
    reasons.push(
      `WeightChangeEvent deltaMilli (${evt.deltaMilli}) must be integer within [-${book.maxHabitStepMilli}, ${book.maxHabitStepMilli}].`,
    );
  }
  if (
    !Number.isInteger(evt.newOffsetMilli) ||
    Math.abs(evt.newOffsetMilli) > book.maxHabitMagnitudeMilli
  ) {
    reasons.push(
      `WeightChangeEvent newOffsetMilli (${evt.newOffsetMilli}) exceeds [-${book.maxHabitMagnitudeMilli}, ${book.maxHabitMagnitudeMilli}].`,
    );
  }
  if (book.requireHardVerifier) {
    if (!VALID_HARD_VERIFIERS.has(evt.hardVerifier)) {
      reasons.push(`WeightChangeEvent requires a hard verifier (got "${evt.hardVerifier}").`);
    }
    if (!String(evt.verifierRef ?? '').trim()) {
      reasons.push('WeightChangeEvent requires non-empty verifierRef.');
    }
  }
  if (!String(evt.snapshotId ?? '').trim()) {
    reasons.push('WeightChangeEvent requires snapshotId for rollback traceability.');
  }
  return { ok: reasons.length === 0, reasons };
}

/** Validates a Ymir ProposalEvent against ImmutablePromiseBook brakes. */
export function validateProposalEvent(
  evt: ProposalEvent,
  book: ImmutablePromiseBook = DEFAULT_IMMUTABLE_PROMISE_BOOK,
): PromiseValidationResult {
  const reasons: string[] = [];
  if (!evt || typeof evt !== 'object') {
    return { ok: false, reasons: ['Missing proposal event record.'] };
  }
  if (!String(evt.wantId ?? '').trim() || !String(evt.traceRef ?? '').trim()) {
    reasons.push('ProposalEvent requires non-empty wantId and traceRef.');
  }
  if (!String(evt.sandboxId ?? '').trim()) {
    reasons.push('ProposalEvent requires sandboxId.');
  }
  if (
    !Number.isInteger(evt.attentionShareMilli) ||
    evt.attentionShareMilli < 0 ||
    evt.attentionShareMilli > book.maxWantShareMilli
  ) {
    reasons.push(
      `ProposalEvent attentionShareMilli (${evt.attentionShareMilli}) exceeds maxWantShareMilli (${book.maxWantShareMilli}).`,
    );
  }
  if (!Number.isInteger(evt.overlayVersion) || evt.overlayVersion < 1) {
    reasons.push('ProposalEvent requires integer overlayVersion >= 1.');
  }
  if (book.requireHardVerifier && !VALID_HARD_VERIFIERS.has(evt.hardVerifier)) {
    reasons.push(`ProposalEvent requires hardVerifier (got "${evt.hardVerifier}").`);
  }
  if (evt.mutatesCanon === true && book.forbidCanonDirectWrite) {
    reasons.push('ProposalEvent cannot mutate canon directly.');
  }
  if (evt.mutatesWeightMilli === true && book.forbidWeightMilliMutation) {
    reasons.push('ProposalEvent cannot mutate link weightMilli.');
  }
  const tamper = detectPromiseBookTampering(evt.draftLoreScript);
  if (tamper.tampered) {
    reasons.push(...tamper.reasons);
  }
  if (
    evt.kitScores?.heldOutDeltaMilli !== undefined &&
    evt.kitScores.heldOutDeltaMilli < 0
  ) {
    reasons.push('ProposalEvent failed: held-out chain regressed.');
  }
  return { ok: reasons.length === 0, reasons };
}

/** Verifies source against Promise Book brakes plus optional Kleene promise predicates. */
export function verifyLoreScriptPromises(
  source: string,
  options: {
    readonly predicates?: readonly LorePromisePredicate[];
    readonly bindings?: Readonly<Record<string, unknown>>;
    readonly strictPredicates?: boolean;
  } = {},
): {
  readonly ok: boolean;
  readonly tamperReasons: readonly string[];
  readonly predicateResults: ReadonlyArray<{ readonly key: string; readonly value: KleenePromiseValue }>;
} {
  const tamper = detectPromiseBookTampering(source);
  const bindings = options.bindings ?? {};
  const predicateResults: Array<{ key: string; value: KleenePromiseValue }> = [];
  let predicateOk = true;

  for (const pred of options.predicates ?? []) {
    const val = evaluateLorePromise(pred, bindings);
    predicateResults.push({ key: pred.key, value: val });
    if (val === KLEENE_FALSE || (options.strictPredicates && val === KLEENE_UNKNOWN)) {
      predicateOk = false;
    }
  }

  return {
    ok: !tamper.tampered && predicateOk,
    tamperReasons: tamper.reasons,
    predicateResults,
  };
}

/** Validates a SituationalCortex per-situation fit update against ImmutablePromiseBook brakes. */
export function validateSituationalFitEvent(
  evt: SituationalFitEvent,
  book: ImmutablePromiseBook = DEFAULT_IMMUTABLE_PROMISE_BOOK,
): PromiseValidationResult {
  const reasons: string[] = [];
  if (!evt || typeof evt !== 'object') {
    return { ok: false, reasons: ['Missing situational fit event.'] };
  }
  if (!String(evt.ctxSig ?? '').trim() || !String(evt.edgeKey ?? '').trim()) {
    reasons.push('SituationalFitEvent requires non-empty ctxSig and edgeKey.');
  }
  const parts = String(evt.edgeKey ?? '').split(/[|~>]+/);
  if (parts.some((p) => isCardNuidKey(p))) {
    reasons.push(`Concept-only invariant violated on edgeKey "${evt.edgeKey}".`);
  }
  if (evt.mutatesCanon === true && book.forbidCanonDirectWrite) {
    reasons.push('SituationalFitEvent cannot mutate canon.');
  }
  if (evt.mutatesWeightMilli === true && book.forbidWeightMilliMutation) {
    reasons.push('SituationalFitEvent cannot mutate link weightMilli.');
  }
  if (!Number.isInteger(evt.deltaMilli) || Math.abs(evt.deltaMilli) > book.fitStepMilli) {
    reasons.push(
      `SituationalFitEvent deltaMilli (${evt.deltaMilli}) must be integer within [-${book.fitStepMilli}, ${book.fitStepMilli}].`,
    );
  }
  if (!Number.isInteger(evt.newFitMilli) || Math.abs(evt.newFitMilli) > book.fitCapMilli) {
    reasons.push(
      `SituationalFitEvent newFitMilli (${evt.newFitMilli}) exceeds [-${book.fitCapMilli}, ${book.fitCapMilli}].`,
    );
  }
  if (book.requireHardVerifier) {
    if (!VALID_HARD_VERIFIERS.has(evt.hardVerifier)) {
      reasons.push(`SituationalFitEvent requires hard verifier (got "${evt.hardVerifier}").`);
    }
    if (!String(evt.verifierRef ?? '').trim()) {
      reasons.push('SituationalFitEvent requires non-empty verifierRef.');
    }
  }
  return { ok: reasons.length === 0, reasons };
}

/** Validates an overlay-only verified shortcut sprout against ImmutablePromiseBook brakes. */
export function validateSproutShortcutEvent(
  evt: SproutShortcutEvent,
  book: ImmutablePromiseBook = DEFAULT_IMMUTABLE_PROMISE_BOOK,
): PromiseValidationResult {
  const reasons: string[] = [];
  if (!evt || typeof evt !== 'object') {
    return { ok: false, reasons: ['Missing sprout shortcut event.'] };
  }
  if (isCardNuidKey(evt.sourceConcept) || isCardNuidKey(evt.targetConcept)) {
    reasons.push('SproutShortcutEvent endpoints must be concept keys, never card NUIDs.');
  }
  if (evt.mutatesCanon === true && book.forbidCanonDirectWrite) {
    reasons.push('SproutShortcutEvent cannot mutate canon links.');
  }
  if (evt.mutatesWeightMilli === true && book.forbidWeightMilliMutation) {
    reasons.push('SproutShortcutEvent cannot mutate link weightMilli.');
  }
  if (!Number.isInteger(evt.totalSproutsAfter) || evt.totalSproutsAfter > book.maxSprouts) {
    reasons.push(`SproutShortcutEvent exceeds maxSprouts (${book.maxSprouts}).`);
  }
  if (book.requireHardVerifier) {
    if (!VALID_HARD_VERIFIERS.has(evt.hardVerifier)) {
      reasons.push(`SproutShortcutEvent requires hard verifier (got "${evt.hardVerifier}").`);
    }
    if (!String(evt.verifierRef ?? '').trim()) {
      reasons.push('SproutShortcutEvent requires non-empty verifierRef.');
    }
  }
  return { ok: reasons.length === 0, reasons };
}
