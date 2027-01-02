// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/lexicalCreditLedger.ts | @lang: typescript | @theory: Bounded Integer Credit Assignment, DAG Blame Localization & Envelope Non-Interference
// @intent: Pure @workspace/core implementation of Wave 2 hardening (RT-06 through RT-11, RT-13): container-partitioned CollocationRing, bounded LexicalReceiptRing with LIFO/recompute undo & RECEIPT_EVICTED, write-boundary non-spoofable provenance IDs, DAG-enforced DerivationStep blame walk with MULTI_CAUSE_COMPOSITION and opaque UNLOCALIZED_EXTERNAL_BOUNDARY, and anti-DoS ProvisionalQuarantineTracker.

import { compareCodeUnit } from '../kernel/fixedMath';
import type { CoreNodeBoundary, FieldVisibility } from '../persistence/store';
import {
  MAX_OVERLAY_CHAIN_DEPTH,
  isContainerBoundaryVisibleToObserver,
  observerClearanceRank,
  requiredClearanceRank,
  type ContainerSeamGrant,
} from './containerTree';
import { toAsciiLower } from './yggdrasilLexicalGraph';

export const DEFAULT_RECEIPT_RING_CAP = 256;
export const DEFAULT_COLLOCATION_GLOBAL_CAP = 512;
export const MAX_BLAME_WALK_DEPTH = 16;
export const MAX_CREDIT_KEY_CHARS = 64;
export const DEFAULT_QUARANTINE_MIN_ORIGINS = 2;
export const DEFAULT_QUARANTINE_MIN_SCARS = 2;

export type CreditActorKind = 'creator' | 'user' | 'loopback-slm' | 'swarm' | 'system';

function isDisallowedCreditKeyChar(code: number): boolean {
  return (
    code < 0x20 ||
    code === 0x7f ||
    code === 0x061c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

/**
 * Strips ASCII control chars and Unicode BiDi controls/isolates, trims whitespace,
 * and caps keys at `maxChars` (default 64) to prevent unbounded string retention and
 * display-spoofing inside credit rings and provenance traces (RT-13, DF-0.1).
 */
export function sanitizeCreditKey(raw: string, maxChars = MAX_CREDIT_KEY_CHARS): string {
  const cap = Math.max(1, Math.min(MAX_CREDIT_KEY_CHARS, Math.trunc(maxChars)));
  const src = String(raw ?? '').trim();
  let out = '';
  for (let i = 0; i < src.length && out.length < cap; i += 1) {
    const code = src.charCodeAt(i);
    if (!isDisallowedCreditKeyChar(code)) {
      out += src[i];
    }
  }
  return out;
}

function hashPairFnv1a(text: string): string {
  let h1 = 0x811c9dc5 | 0;
  let h2 = 0x01000193 | 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i * 31) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deterministically derives a non-spoofable provenance `sourceFamilyId` at the write
 * boundary from `(actorKind, containerId, modelOrAuthorTag)` (RT-06).
 */
export function deriveWriteBoundarySourceFamilyId(input: {
  readonly actorKind: CreditActorKind;
  readonly containerId: string;
  readonly modelOrAuthorTag: string;
}): string {
  const actor = input.actorKind;
  const containerNorm = toAsciiLower(sanitizeCreditKey(input.containerId));
  const tagNorm = toAsciiLower(sanitizeCreditKey(input.modelOrAuthorTag));
  const hex16 = hashPairFnv1a(`${actor}\0${containerNorm}\0${tagNorm}`);
  return `sf:${actor}:${hex16}`;
}

/**
 * Bounded integer-interned collocation ring strictly partitioned by `containerId` (RT-06 / RT-13).
 * Never aggregates upward across containers without an explicit clearance-checked `ContainerSeamGrant`.
 */
export class CollocationRing {
  public readonly maxGlobalSlots: number;
  private readonly termToId = new Map<string, number>();
  private readonly containerToId = new Map<string, number>();
  private readonly buckets = new Map<string, number>();
  private readonly insertionOrder: string[] = [];
  private head = 0;

  constructor(options: { readonly maxGlobalSlots?: number } = {}) {
    this.maxGlobalSlots = Math.max(
      1,
      Math.min(DEFAULT_COLLOCATION_GLOBAL_CAP, Math.trunc(options.maxGlobalSlots ?? DEFAULT_COLLOCATION_GLOBAL_CAP)),
    );
  }

  public get size(): number {
    return this.buckets.size;
  }

  private internContainer(raw: string): number {
    const clean = toAsciiLower(sanitizeCreditKey(raw));
    const existing = this.containerToId.get(clean);
    if (existing !== undefined) return existing;
    const id = this.containerToId.size + 1;
    this.containerToId.set(clean, id);
    return id;
  }

  private internTerm(raw: string): number {
    const clean = toAsciiLower(sanitizeCreditKey(raw));
    const existing = this.termToId.get(clean);
    if (existing !== undefined) return existing;
    const id = this.termToId.size + 1;
    this.termToId.set(clean, id);
    return id;
  }

  private makeBucketKey(containerId: string, termA: string, termB: string): string {
    const cId = this.internContainer(containerId);
    const aId = this.internTerm(termA);
    const bId = this.internTerm(termB);
    return aId <= bId ? `${cId}:${aId}:${bId}` : `${cId}:${bId}:${aId}`;
  }

  private peekBucketKey(containerId: string, termA: string, termB: string): string | null {
    const cId = this.containerToId.get(toAsciiLower(sanitizeCreditKey(containerId)));
    const aId = this.termToId.get(toAsciiLower(sanitizeCreditKey(termA)));
    const bId = this.termToId.get(toAsciiLower(sanitizeCreditKey(termB)));
    if (cId === undefined || aId === undefined || bId === undefined) return null;
    return aId <= bId ? `${cId}:${aId}:${bId}` : `${cId}:${bId}:${aId}`;
  }

  public record(containerId: string, termA: string, termB: string, weightMilli = 1): number {
    const cleanContainer = sanitizeCreditKey(containerId);
    const cleanA = sanitizeCreditKey(termA);
    const cleanB = sanitizeCreditKey(termB);
    if (!cleanContainer || !cleanA || !cleanB) return 0;
    const delta = Math.trunc(weightMilli);
    if (delta === 0) return this.queryContainer(cleanContainer, cleanA, cleanB);

    const key = this.makeBucketKey(cleanContainer, cleanA, cleanB);
    const existing = this.buckets.get(key);
    if (existing !== undefined) {
      const next = existing + delta;
      this.buckets.set(key, next);
      return next;
    }
    if (this.buckets.size >= this.maxGlobalSlots) {
      const evictKey = this.insertionOrder[this.head];
      if (evictKey !== undefined) {
        this.buckets.delete(evictKey);
      }
      this.insertionOrder[this.head] = key;
      this.head = (this.head + 1) % this.maxGlobalSlots;
    } else {
      this.insertionOrder.push(key);
    }
    this.buckets.set(key, delta);
    return delta;
  }

  public queryContainer(containerId: string, termA: string, termB: string): number {
    const key = this.peekBucketKey(containerId, termA, termB);
    if (!key) return 0;
    return this.buckets.get(key) ?? 0;
  }

  /**
   * Queries a container's collocation weight and optionally walks up to `MAX_OVERLAY_CHAIN_DEPTH` (4)
   * ancestor hops, crossing into a parent bucket strictly when an explicit authorized `ContainerSeamGrant` exists.
   */
  public queryWithSeamGrants(options: {
    readonly startContainerId: string;
    readonly ancestorChain: readonly string[];
    readonly seamGrants: readonly ContainerSeamGrant[];
    readonly observerClearance: FieldVisibility;
    readonly termA: string;
    readonly termB: string;
    readonly maxDepth?: number;
  }): {
    readonly totalWeightMilli: number;
    readonly visitedContainerIds: readonly string[];
    readonly truncatedByDepthCap: boolean;
  } {
    const depthCap = Math.min(
      MAX_OVERLAY_CHAIN_DEPTH,
      Math.max(1, Math.trunc(options.maxDepth ?? MAX_OVERLAY_CHAIN_DEPTH)),
    );
    const obsRank = observerClearanceRank(options.observerClearance);
    const startId = sanitizeCreditKey(options.startContainerId);
    const visitedContainerIds: string[] = [startId];
    let totalWeightMilli = this.queryContainer(startId, options.termA, options.termB);

    let currentId = startId;
    const maxHops = Math.max(0, depthCap - 1);
    let hops = 0;
    let truncatedByDepthCap = false;

    for (let i = 0; i < options.ancestorChain.length; i += 1) {
      const parentId = sanitizeCreditKey(options.ancestorChain[i]);
      if (!parentId || parentId === currentId) continue;
      if (hops >= maxHops) {
        truncatedByDepthCap = true;
        break;
      }
      const grant = options.seamGrants.find(
        (g) =>
          g.fromContainerId === currentId &&
          g.toContainerId === parentId &&
          obsRank >= requiredClearanceRank(g.clearance),
      );
      if (!grant) {
        // Hard stop: never aggregate upward into a parent bucket without an explicit authorized seam grant.
        break;
      }
      visitedContainerIds.push(parentId);
      totalWeightMilli += this.queryContainer(parentId, options.termA, options.termB);
      currentId = parentId;
      hops += 1;
    }

    return {
      totalWeightMilli,
      visitedContainerIds,
      truncatedByDepthCap,
    };
  }
}

export type LexicalReceiptKind = 'reward' | 'scar' | 'weight';

export interface LexicalReceiptEntry {
  readonly receiptId: number;
  readonly nodeId: string;
  readonly containerId: string;
  readonly sourceFamilyId: string;
  readonly deltaMilli: number;
  readonly kind: LexicalReceiptKind;
  readonly rolledBack: boolean;
}

interface InternalReceiptSlot {
  readonly receiptId: number;
  readonly containerKeyId: number;
  readonly nodeKeyId: number;
  readonly sourceFamilyId: string;
  readonly deltaMilli: number;
  readonly kind: LexicalReceiptKind;
  rolledBack: boolean;
}

export type ReceiptRollbackResult =
  | {
      readonly ok: true;
      readonly receiptId: number;
      readonly nodeId: string;
      readonly newWeightMilli: number;
      readonly policy: 'recompute' | 'lifo-only';
    }
  | {
      readonly ok: false;
      readonly code: 'RECEIPT_EVICTED' | 'ALREADY_ROLLED_BACK' | 'NON_LIFO_ROLLBACK_BLOCKED';
      readonly receiptId: number;
      readonly nodeId: string | null;
      readonly newWeightMilli: number | null;
    };

/**
 * Bounded integer receipt ring (default/max 256 slots) storing compact integer deltas
 * with zero raw prose snippets, write-boundary provenance derivation, sealed baseline
 * compaction on eviction, and non-clobbering LIFO/recompute rollback (RT-06 / RT-11 / RT-13).
 */
export class LexicalReceiptRing {
  public readonly maxSlots: number;
  private readonly keyToId = new Map<string, number>();
  private readonly idToKey: string[] = [''];
  private readonly slots: InternalReceiptSlot[] = [];
  private readonly sealedBaseline = new Map<string, number>();
  private nextReceiptId = 1;
  private evictedUpToReceiptId = 0;

  constructor(options: { readonly maxSlots?: number } = {}) {
    this.maxSlots = Math.max(
      1,
      Math.min(DEFAULT_RECEIPT_RING_CAP, Math.trunc(options.maxSlots ?? DEFAULT_RECEIPT_RING_CAP)),
    );
  }

  public get size(): number {
    return this.slots.length;
  }

  public get lastEvictedReceiptId(): number {
    return this.evictedUpToReceiptId;
  }

  private internKey(raw: string): number {
    const clean = sanitizeCreditKey(raw);
    const existing = this.keyToId.get(clean);
    if (existing !== undefined) return existing;
    const id = this.idToKey.length;
    this.keyToId.set(clean, id);
    this.idToKey.push(clean);
    return id;
  }

  private peekKeyId(raw: string): number | undefined {
    return this.keyToId.get(sanitizeCreditKey(raw));
  }

  private pairKey(containerKeyId: number, nodeKeyId: number): string {
    return `${containerKeyId}:${nodeKeyId}`;
  }

  private toPublicEntry(slot: InternalReceiptSlot): LexicalReceiptEntry {
    return {
      receiptId: slot.receiptId,
      nodeId: this.idToKey[slot.nodeKeyId] ?? '',
      containerId: this.idToKey[slot.containerKeyId] ?? '',
      sourceFamilyId: slot.sourceFamilyId,
      deltaMilli: slot.deltaMilli,
      kind: slot.kind,
      rolledBack: slot.rolledBack,
    };
  }

  public append(input: {
    readonly nodeId: string;
    readonly containerId: string;
    readonly actorKind: CreditActorKind;
    readonly modelOrAuthorTag: string;
    readonly deltaMilli: number;
    readonly kind: LexicalReceiptKind;
  }): LexicalReceiptEntry {
    const nodeClean = sanitizeCreditKey(input.nodeId);
    const containerClean = sanitizeCreditKey(input.containerId);
    const sourceFamilyId = deriveWriteBoundarySourceFamilyId({
      actorKind: input.actorKind,
      containerId: containerClean,
      modelOrAuthorTag: input.modelOrAuthorTag,
    });
    const nodeKeyId = this.internKey(nodeClean);
    const containerKeyId = this.internKey(containerClean);
    const deltaMilli = Number.isFinite(input.deltaMilli) ? Math.trunc(input.deltaMilli) : 0;

    if (this.slots.length >= this.maxSlots) {
      const evicted = this.slots.shift()!;
      this.evictedUpToReceiptId = Math.max(this.evictedUpToReceiptId, evicted.receiptId);
      if (!evicted.rolledBack) {
        const pk = this.pairKey(evicted.containerKeyId, evicted.nodeKeyId);
        this.sealedBaseline.set(pk, (this.sealedBaseline.get(pk) ?? 0) + evicted.deltaMilli);
      }
    }

    const slot: InternalReceiptSlot = {
      receiptId: this.nextReceiptId++,
      containerKeyId,
      nodeKeyId,
      sourceFamilyId,
      deltaMilli,
      kind: input.kind,
      rolledBack: false,
    };
    this.slots.push(slot);
    return this.toPublicEntry(slot);
  }

  private computeWeightByIds(containerKeyId: number, nodeKeyId: number, initialBaselineMilli: number): number {
    const pk = this.pairKey(containerKeyId, nodeKeyId);
    let total = Math.trunc(initialBaselineMilli) + (this.sealedBaseline.get(pk) ?? 0);
    for (let i = 0; i < this.slots.length; i += 1) {
      const s = this.slots[i];
      if (!s.rolledBack && s.containerKeyId === containerKeyId && s.nodeKeyId === nodeKeyId) {
        total += s.deltaMilli;
      }
    }
    return total;
  }

  public getNodeWeightMilli(containerId: string, nodeId: string, initialBaselineMilli = 0): number {
    const cId = this.peekKeyId(containerId);
    const nId = this.peekKeyId(nodeId);
    if (cId === undefined || nId === undefined) return Math.trunc(initialBaselineMilli);
    return this.computeWeightByIds(cId, nId, initialBaselineMilli);
  }

  public getAllReceipts(): LexicalReceiptEntry[] {
    const out: LexicalReceiptEntry[] = [];
    for (let i = 0; i < this.slots.length; i += 1) {
      out.push(this.toPublicEntry(this.slots[i]));
    }
    return out;
  }

  public getContainerReceipts(containerId: string): LexicalReceiptEntry[] {
    const cId = this.peekKeyId(containerId);
    if (cId === undefined) return [];
    const out: LexicalReceiptEntry[] = [];
    for (let i = 0; i < this.slots.length; i += 1) {
      if (this.slots[i].containerKeyId === cId) {
        out.push(this.toPublicEntry(this.slots[i]));
      }
    }
    return out;
  }

  public rollbackReceiptDelta(
    receiptId: number,
    options: { readonly policy?: 'recompute' | 'lifo-only'; readonly initialBaselineMilli?: number } = {},
  ): ReceiptRollbackResult {
    const policy = options.policy === 'lifo-only' ? 'lifo-only' : 'recompute';
    const initialBaselineMilli = options.initialBaselineMilli ?? 0;

    if (!Number.isInteger(receiptId) || receiptId <= this.evictedUpToReceiptId) {
      return {
        ok: false,
        code: 'RECEIPT_EVICTED',
        receiptId,
        nodeId: null,
        newWeightMilli: null,
      };
    }

    let targetIdx = -1;
    for (let i = 0; i < this.slots.length; i += 1) {
      if (this.slots[i].receiptId === receiptId) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      return {
        ok: false,
        code: 'RECEIPT_EVICTED',
        receiptId,
        nodeId: null,
        newWeightMilli: null,
      };
    }

    const target = this.slots[targetIdx];
    const nodeId = this.idToKey[target.nodeKeyId] ?? '';
    if (target.rolledBack) {
      return {
        ok: false,
        code: 'ALREADY_ROLLED_BACK',
        receiptId,
        nodeId,
        newWeightMilli: this.computeWeightByIds(target.containerKeyId, target.nodeKeyId, initialBaselineMilli),
      };
    }

    if (policy === 'lifo-only') {
      for (let i = targetIdx + 1; i < this.slots.length; i += 1) {
        const later = this.slots[i];
        if (
          !later.rolledBack &&
          later.containerKeyId === target.containerKeyId &&
          later.nodeKeyId === target.nodeKeyId
        ) {
          return {
            ok: false,
            code: 'NON_LIFO_ROLLBACK_BLOCKED',
            receiptId,
            nodeId,
            newWeightMilli: this.computeWeightByIds(target.containerKeyId, target.nodeKeyId, initialBaselineMilli),
          };
        }
      }
    }

    target.rolledBack = true;
    const newWeightMilli = this.computeWeightByIds(target.containerKeyId, target.nodeKeyId, initialBaselineMilli);
    return {
      ok: true,
      receiptId,
      nodeId,
      newWeightMilli,
      policy,
    };
  }
}

export type DerivationStepKind = 'leaf' | 'composition' | 'external' | 'root';

export interface DerivationStep {
  readonly stepId: number;
  readonly parentStep: number | null;
  readonly childStepIds?: readonly number[];
  readonly kind: DerivationStepKind;
  readonly nodeId: string;
  readonly containerId: string;
  readonly boundary?: CoreNodeBoundary;
  readonly contractSatisfied: boolean;
  readonly compositionEdgeId?: string;
}

export type DerivationStepValidationResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: 'INVALID_STEP_DAG' | 'INVALID_STEP_KEY' | 'DUPLICATE_STEP_ID';
      readonly reason: string;
    };

/**
 * Validates the structural DAG invariant `parentStep === null || parentStep < stepId`
 * and bounded key invariants (<= 64 chars, zero raw prose snippets) (RT-07 / RT-13).
 */
export function validateDerivationStep(
  step: DerivationStep,
  existingSteps?: readonly DerivationStep[],
): DerivationStepValidationResult {
  if (!Number.isInteger(step.stepId) || step.stepId < 0) {
    return {
      ok: false,
      code: 'INVALID_STEP_DAG',
      reason: `stepId must be a non-negative integer; received ${String(step.stepId)}.`,
    };
  }
  if (
    step.parentStep !== null &&
    (!Number.isInteger(step.parentStep) || step.parentStep < 0 || step.parentStep >= step.stepId)
  ) {
    return {
      ok: false,
      code: 'INVALID_STEP_DAG',
      reason: `DAG invariant violated: parentStep (${String(step.parentStep)}) must be null or strictly less than stepId (${step.stepId}).`,
    };
  }
  if (
    typeof step.nodeId !== 'string' ||
    step.nodeId.trim().length === 0 ||
    step.nodeId.length > MAX_CREDIT_KEY_CHARS ||
    typeof step.containerId !== 'string' ||
    step.containerId.trim().length === 0 ||
    step.containerId.length > MAX_CREDIT_KEY_CHARS
  ) {
    return {
      ok: false,
      code: 'INVALID_STEP_KEY',
      reason: `nodeId and containerId must be non-empty strings <= ${MAX_CREDIT_KEY_CHARS} chars.`,
    };
  }
  if (step.compositionEdgeId !== undefined && step.compositionEdgeId.length > MAX_CREDIT_KEY_CHARS) {
    return {
      ok: false,
      code: 'INVALID_STEP_KEY',
      reason: `compositionEdgeId must be <= ${MAX_CREDIT_KEY_CHARS} chars.`,
    };
  }
  if (existingSteps) {
    for (let i = 0; i < existingSteps.length; i += 1) {
      if (existingSteps[i].stepId === step.stepId) {
        return {
          ok: false,
          code: 'DUPLICATE_STEP_ID',
          reason: `Duplicate stepId ${step.stepId} already present in trace.`,
        };
      }
    }
  }
  return { ok: true };
}

/** Appends a validated, sanitized `DerivationStep` to a trace array (rejecting cycles/oversized keys). */
export function appendDerivationStep(
  trace: DerivationStep[],
  step: DerivationStep,
): DerivationStepValidationResult {
  const check = validateDerivationStep(step, trace);
  if (!check.ok) return check;
  const clean: DerivationStep = {
    stepId: step.stepId,
    parentStep: step.parentStep,
    ...(step.childStepIds ? { childStepIds: [...step.childStepIds] } : {}),
    kind: step.kind,
    nodeId: sanitizeCreditKey(step.nodeId),
    containerId: sanitizeCreditKey(step.containerId),
    ...(step.boundary ? { boundary: step.boundary } : {}),
    contractSatisfied: Boolean(step.contractSatisfied),
    ...(step.compositionEdgeId ? { compositionEdgeId: sanitizeCreditKey(step.compositionEdgeId) } : {}),
  };
  trace.push(clean);
  return { ok: true };
}

export type BlameOutcomeCode =
  | 'LOCALIZED_LEAF_VIOLATION'
  | 'MULTI_CAUSE_COMPOSITION'
  | 'TRACE_TRUNCATED_UNLOCALIZED'
  | 'UNLOCALIZED_EXTERNAL_BOUNDARY';

export interface AuthorOnlySeamAuditDiagnostic {
  readonly stepId: number;
  readonly containerId: string;
  readonly reason: 'SEALED_BOUNDARY' | 'ROOT_STEP' | 'EXTERNAL_INPUT' | 'MISSING_PARENT';
}

export interface BlameWalkOutcome {
  readonly outcome: BlameOutcomeCode;
  readonly blamedNodeId: string | null;
  readonly compositionEdgeId: string | null;
  readonly scarDelta: number;
}

const OPAQUE_EXTERNAL_OUTCOME: BlameWalkOutcome = Object.freeze({
  outcome: 'UNLOCALIZED_EXTERNAL_BOUNDARY',
  blamedNodeId: null,
  compositionEdgeId: null,
  scarDelta: 0,
});

const TRUNCATED_UNLOCALIZED_OUTCOME: BlameWalkOutcome = Object.freeze({
  outcome: 'TRACE_TRUNCATED_UNLOCALIZED',
  blamedNodeId: null,
  compositionEdgeId: null,
  scarDelta: 0,
});

/**
 * Backward DAG blame walk enforcing depth cap 16, cycle fail-close (`TRACE_TRUNCATED_UNLOCALIZED`),
 * conjunctive composition handling (`MULTI_CAUSE_COMPOSITION`), and opaque cross-envelope stops
 * (`UNLOCALIZED_EXTERNAL_BOUNDARY` identical across root, external input, and sealed containers)
 * (RT-07 / RT-08 / RT-10).
 */
export function walkBlameChain(
  steps: readonly DerivationStep[],
  failingStepId: number,
  options: {
    readonly observerClearance?: FieldVisibility;
    readonly maxDepth?: number;
    readonly auditSink?: (diag: AuthorOnlySeamAuditDiagnostic) => void;
    readonly auditClearance?: FieldVisibility;
  } = {},
): BlameWalkOutcome {
  const observerClearance: FieldVisibility = options.observerClearance ?? 'public';
  const auditClearance: FieldVisibility = options.auditClearance ?? observerClearance;
  const maxDepth = Math.min(
    MAX_BLAME_WALK_DEPTH,
    Math.max(1, Math.trunc(options.maxDepth ?? MAX_BLAME_WALK_DEPTH)),
  );
  const stepById = new Map<number, DerivationStep>();
  for (let i = 0; i < steps.length; i += 1) {
    stepById.set(steps[i].stepId, steps[i]);
  }

  const emitAuditIfAuthorOnly = (diag: AuthorOnlySeamAuditDiagnostic): void => {
    if (auditClearance === 'author-only' && typeof options.auditSink === 'function') {
      options.auditSink(diag);
    }
  };

  const visited = new Set<number>();
  let depth = 0;
  let curId = failingStepId;

  while (true) {
    if (depth >= maxDepth || visited.has(curId)) {
      return { ...TRUNCATED_UNLOCALIZED_OUTCOME };
    }
    const step = stepById.get(curId);
    if (!step) {
      emitAuditIfAuthorOnly({ stepId: curId, containerId: '', reason: 'MISSING_PARENT' });
      return { ...OPAQUE_EXTERNAL_OUTCOME };
    }
    visited.add(curId);
    depth += 1;

    if (!isContainerBoundaryVisibleToObserver(step.boundary, observerClearance)) {
      emitAuditIfAuthorOnly({
        stepId: step.stepId,
        containerId: step.containerId,
        reason: 'SEALED_BOUNDARY',
      });
      return { ...OPAQUE_EXTERNAL_OUTCOME };
    }

    if (step.kind === 'root' || step.kind === 'external') {
      emitAuditIfAuthorOnly({
        stepId: step.stepId,
        containerId: step.containerId,
        reason: step.kind === 'root' ? 'ROOT_STEP' : 'EXTERNAL_INPUT',
      });
      return { ...OPAQUE_EXTERNAL_OUTCOME };
    }

    if (
      step.kind === 'composition' &&
      !step.contractSatisfied &&
      Array.isArray(step.childStepIds) &&
      step.childStepIds.length >= 2
    ) {
      let failingChildId: number | null = null;
      for (let i = 0; i < step.childStepIds.length; i += 1) {
        const cid = step.childStepIds[i];
        const child = stepById.get(cid);
        if (!child || !isContainerBoundaryVisibleToObserver(child.boundary, observerClearance)) {
          emitAuditIfAuthorOnly({
            stepId: cid,
            containerId: child?.containerId ?? '',
            reason: child ? 'SEALED_BOUNDARY' : 'MISSING_PARENT',
          });
          return { ...OPAQUE_EXTERNAL_OUTCOME };
        }
        if (!child.contractSatisfied && failingChildId === null) {
          failingChildId = child.stepId;
        }
      }
      if (failingChildId !== null) {
        curId = failingChildId;
        continue;
      }
      return {
        outcome: 'MULTI_CAUSE_COMPOSITION',
        blamedNodeId: null,
        compositionEdgeId: sanitizeCreditKey(step.compositionEdgeId ?? step.nodeId),
        scarDelta: 0,
      };
    }

    if (step.kind === 'leaf' && !step.contractSatisfied) {
      return {
        outcome: 'LOCALIZED_LEAF_VIOLATION',
        blamedNodeId: step.nodeId,
        compositionEdgeId: null,
        scarDelta: 1,
      };
    }

    if (step.parentStep === null) {
      emitAuditIfAuthorOnly({
        stepId: step.stepId,
        containerId: step.containerId,
        reason: 'ROOT_STEP',
      });
      return { ...OPAQUE_EXTERNAL_OUTCOME };
    }
    if (step.parentStep >= step.stepId) {
      return { ...TRUNCATED_UNLOCALIZED_OUTCOME };
    }
    curId = step.parentStep;
  }
}

export type QuarantineTier = 'session' | 'shared-provisional';

interface SharedProvisionalState {
  scarCount: number;
  readonly origins: Set<string>;
  quarantined: boolean;
}

export interface QuarantineStatus {
  readonly scarCount: number;
  readonly distinctOriginCount: number;
  readonly quarantined: boolean;
  readonly sessionScarCount: number;
}

/**
 * Anti-DoS quarantine tracker (RT-09): requires `distinctOriginCount >= 2` (or explicit human
 * confirmation) before quarantining a shared provisional node, and keeps session-tier scars
 * strictly isolated from shared base nodes.
 */
export class ProvisionalQuarantineTracker {
  public readonly minDistinctOrigins: number;
  public readonly minScarCount: number;
  private readonly shared = new Map<string, SharedProvisionalState>();
  private readonly sessionScars = new Map<string, number>();

  constructor(options: { readonly minDistinctOrigins?: number; readonly minScarCount?: number } = {}) {
    this.minDistinctOrigins = Math.max(
      1,
      Math.trunc(options.minDistinctOrigins ?? DEFAULT_QUARANTINE_MIN_ORIGINS),
    );
    this.minScarCount = Math.max(1, Math.trunc(options.minScarCount ?? DEFAULT_QUARANTINE_MIN_SCARS));
  }

  public recordFailure(input: {
    readonly nodeId: string;
    readonly actorKind: CreditActorKind;
    readonly containerId: string;
    readonly modelOrAuthorTag: string;
    readonly tier: QuarantineTier;
    readonly humanConfirmed?: boolean;
  }): QuarantineStatus & { readonly sourceFamilyId: string } {
    const nodeKey = sanitizeCreditKey(input.nodeId);
    const containerKey = sanitizeCreditKey(input.containerId);
    const sourceFamilyId = deriveWriteBoundarySourceFamilyId({
      actorKind: input.actorKind,
      containerId: containerKey,
      modelOrAuthorTag: input.modelOrAuthorTag,
    });

    if (input.tier === 'session') {
      const sk = `${containerKey}\0${nodeKey}`;
      this.sessionScars.set(sk, (this.sessionScars.get(sk) ?? 0) + 1);
      return { ...this.getStatus(nodeKey, containerKey), sourceFamilyId };
    }

    let state = this.shared.get(nodeKey);
    if (!state) {
      state = { scarCount: 0, origins: new Set<string>(), quarantined: false };
      this.shared.set(nodeKey, state);
    }
    state.scarCount += 1;
    state.origins.add(sourceFamilyId);
    if (
      input.humanConfirmed === true ||
      (state.origins.size >= this.minDistinctOrigins && state.scarCount >= this.minScarCount)
    ) {
      state.quarantined = true;
    }

    return {
      scarCount: state.scarCount,
      distinctOriginCount: state.origins.size,
      quarantined: state.quarantined,
      sessionScarCount: this.sessionScars.get(`${containerKey}\0${nodeKey}`) ?? 0,
      sourceFamilyId,
    };
  }

  public getStatus(nodeId: string, sessionContainerId?: string): QuarantineStatus {
    const nodeKey = sanitizeCreditKey(nodeId);
    const state = this.shared.get(nodeKey);
    const sessionScarCount = sessionContainerId
      ? (this.sessionScars.get(`${sanitizeCreditKey(sessionContainerId)}\0${nodeKey}`) ?? 0)
      : 0;
    return {
      scarCount: state?.scarCount ?? 0,
      distinctOriginCount: state?.origins.size ?? 0,
      quarantined: state?.quarantined ?? false,
      sessionScarCount,
    };
  }

  public listQuarantinedNodeIds(): string[] {
    const out: string[] = [];
    for (const [id, st] of this.shared.entries()) {
      if (st.quarantined) out.push(id);
    }
    out.sort(compareCodeUnit);
    return out;
  }
}
