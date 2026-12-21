// @target: /packages/core/src/llm/colibriGuard.ts [new file] | @lang: typescript | @theory: Information-Flow Security & Tiered Inference Scheduling
// @intent: Enforce Colibri local inference guardrails: never share COLI_KV_SHARE=1 across Heimdall seals or observers, keep cold NVMe-streamed models on async/batch queues, and prefer KV16 on reconciliation/verification passes.

export type ColibriKvPrecision = 'KV16' | 'KV8' | 'KV4';
export type ColibriQueueClass = 'interactive_hot' | 'async_batch_cold';
export type ColibriSealBoundary = 'public' | 'guild' | 'secret';
export type ColibriPassKind =
  | 'reconciliation'
  | 'verification'
  | 'draft'
  | 'chat'
  | 'batch_ingest';
export type ColibriModelResidency = 'ram_hot' | 'nvme_cold_stream';

export interface ColibriRequestPolicyInput {
  readonly observerId: string;
  readonly sealBoundary: ColibriSealBoundary;
  readonly passKind: ColibriPassKind;
  readonly modelResidency: ColibriModelResidency;
  readonly requestedQueue?: ColibriQueueClass;
  readonly requestedKvPrecision?: ColibriKvPrecision;
  readonly requestedKvShare?: boolean;
  readonly sharedWithObserverId?: string;
  readonly sharedWithSealBoundary?: ColibriSealBoundary;
}

export interface ColibriGuardrailDecision {
  readonly allowed: boolean;
  readonly kvShareAllowed: boolean;
  readonly kvShareBlocked: boolean;
  readonly effectiveQueue: ColibriQueueClass;
  readonly effectiveKvPrecision: ColibriKvPrecision;
  readonly kvPartitionKey: string;
  readonly envOverrides: {
    readonly COLI_KV_SHARE: '0' | '1';
    readonly COLI_KV_PRECISION: ColibriKvPrecision;
  };
  readonly violations: string[];
  readonly adjustments: string[];
}

function sanitizePartitionToken(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '-') || 'anonymous';
}

/**
 * Evaluates and hardens a Colibri inference request against Heimdall seal isolation,
 * cold NVMe queue separation, and KV16 verification precision invariants.
 */
export function evaluateColibriGuardrails(
  input: ColibriRequestPolicyInput,
): ColibriGuardrailDecision {
  const violations: string[] = [];
  const adjustments: string[] = [];
  const observerClean = sanitizePartitionToken(input.observerId);
  const seal = input.sealBoundary;
  const kvPartitionKey = `coli:${seal}:${observerClean}`;

  // 1. Never share COLI_KV_SHARE=1 across Heimdall seals, across observers, or on secret data
  let kvShareAllowed = false;
  let kvShareBlocked = false;
  if (input.requestedKvShare === true) {
    const sharedObsClean = input.sharedWithObserverId
      ? sanitizePartitionToken(input.sharedWithObserverId)
      : observerClean;
    const sameObserver = sharedObsClean === observerClean;
    const sameSeal =
      !input.sharedWithSealBoundary || input.sharedWithSealBoundary === seal;
    const nonSecret = seal !== 'secret' && input.sharedWithSealBoundary !== 'secret';

    if (nonSecret && sameObserver && sameSeal) {
      kvShareAllowed = true;
    } else {
      kvShareBlocked = true;
      violations.push('kv_share_cross_observer_or_seal_blocked');
    }
  }

  // 2. Keep cold NVMe-streamed models strictly on async/batch queues
  let effectiveQueue: ColibriQueueClass = input.requestedQueue ?? (
    input.modelResidency === 'nvme_cold_stream' ? 'async_batch_cold' : 'interactive_hot'
  );
  if (input.modelResidency === 'nvme_cold_stream' && effectiveQueue !== 'async_batch_cold') {
    effectiveQueue = 'async_batch_cold';
    adjustments.push('cold_nvme_forced_async_batch');
  }

  // 3. Prefer KV16 over KV8/KV4 on reconciliation & verification passes
  let effectiveKvPrecision: ColibriKvPrecision = input.requestedKvPrecision ?? 'KV16';
  if (
    (input.passKind === 'reconciliation' || input.passKind === 'verification') &&
    effectiveKvPrecision !== 'KV16'
  ) {
    effectiveKvPrecision = 'KV16';
    adjustments.push('precision_upgraded_kv16_for_verification');
  }

  return {
    allowed: violations.length === 0,
    kvShareAllowed,
    kvShareBlocked,
    effectiveQueue,
    effectiveKvPrecision,
    kvPartitionKey,
    envOverrides: {
      COLI_KV_SHARE: kvShareAllowed ? '1' : '0',
      COLI_KV_PRECISION: effectiveKvPrecision,
    },
    violations,
    adjustments,
  };
}
