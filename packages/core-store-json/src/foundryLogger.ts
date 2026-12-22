// @target: /packages/core-store-json/src/foundryLogger.ts [new file] | @lang: typescript | @theory: Verified Training Data Refinery & Information-Flow Security
// @intent: Append-only Heimdall-scoped JSONL foundry logger capturing verified Propose-Verify-Refine traces, Ymir GOAP chains, and Sleep template-mining outcomes while strictly excluding unverified traces and sealed Box data.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { compareCodeUnit, type CoreCardRecord, type CoreWorldState } from '@workspace/core';

export const FoundryTraceKindSchema = z.enum([
  'propose_verify_refine',
  'ymir_goap_chain',
  'sleep_template_mining',
]);

export type FoundryTraceKind = z.infer<typeof FoundryTraceKindSchema>;

export const FoundrySealScopeSchema = z.enum(['public', 'guild']);
export type FoundrySealScope = z.infer<typeof FoundrySealScopeSchema>;

export const FoundryLogRecordSchema = z.object({
  schemaVersion: z.literal(1),
  recordId: z.string().min(1),
  kind: FoundryTraceKindSchema,
  verified: z.literal(true),
  observer: z.string().min(1),
  role: z.string().min(1),
  sealScope: FoundrySealScopeSchema,
  sourceNuids: z.array(z.string()),
  payload: z.record(z.unknown()),
  replayHash: z.string().min(8),
});

export type FoundryLogRecord = z.infer<typeof FoundryLogRecordSchema>;

export type FoundryRejectReason =
  | 'unverified_trace'
  | 'secret_scope_blocked'
  | 'sealed_source_card_blocked'
  | 'sealed_payload_leak_blocked'
  | 'schema_invalid';

export interface FoundryLogInput {
  readonly recordId: string;
  readonly kind?: FoundryTraceKind;
  readonly verified: boolean;
  readonly observer: string;
  readonly role: string;
  readonly sealScope: FoundrySealScope | 'secret';
  readonly sourceNuids?: readonly string[];
  readonly payload: Record<string, unknown>;
  readonly replayHash?: string;
}

export interface FoundryLogAttemptResult {
  readonly written: boolean;
  readonly rejectedReason?: FoundryRejectReason;
  readonly record?: FoundryLogRecord;
  readonly detail?: string;
}

export interface FoundryLoggerOptions {
  readonly outputPath: string;
  readonly world?: CoreWorldState;
  readonly sealedTokens?: readonly string[];
  readonly allowedScope?: FoundrySealScope;
}

export interface FoundryLoggerStats {
  readonly outputPath: string;
  readonly writtenCount: number;
  readonly rejectedCount: number;
  readonly rejectedByReason: Record<string, number>;
}

const SCOPE_RANK: Readonly<Record<'public' | 'guild' | 'secret', number>> = {
  public: 0,
  guild: 1,
  secret: 2,
};

function isCardSealedLike(card: CoreCardRecord): boolean {
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  return (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'hidden' ||
    clearance === 'author-only'
  );
}

function sha256Short(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function addCandidateToken(raw: unknown, out: Set<string>): void {
  if (typeof raw !== 'string') return;
  const trimmed = raw.trim();
  if (trimmed.length >= 6) {
    out.add(trimmed.toLowerCase());
  }
}

function collectSealedTokens(world?: CoreWorldState, explicit?: readonly string[]): string[] {
  const tokens = new Set<string>();
  for (const tok of explicit ?? []) {
    addCandidateToken(tok, tokens);
  }
  if (world) {
    for (const card of world.cards.values()) {
      if (!card || card.deleted) continue;
      if (!isCardSealedLike(card)) continue;
      addCandidateToken(card.nuid, tokens);
      addCandidateToken(card.title, tokens);
      addCandidateToken(card.content, tokens);
      // Also guard individual non-trivial tokens inside sealed content so partial leaks are caught
      if (typeof card.content === 'string') {
        const parts = card.content.split(/\s+/);
        for (const p of parts) {
          const clean = p.replace(/^[^a-zA-Z0-9_]+|[^a-zA-Z0-9_]+$/g, '');
          if (clean.length >= 8) tokens.add(clean.toLowerCase());
        }
      }
      for (const val of Object.values(card.fields ?? {})) {
        addCandidateToken(val, tokens);
      }
    }
  }
  return Array.from(tokens).sort(compareCodeUnit);
}

/**
 * Append-only Heimdall-scoped JSONL foundry logger.
 * Enforces: verified-only traces, no `secret` scope, no sealed source NUIDs,
 * zero sealed token leakage, and Zod schema validation before appending.
 */
export class FoundryJsonlLogger {
  public readonly outputPath: string;
  public readonly allowedScope: FoundrySealScope;
  private readonly world?: CoreWorldState;
  private readonly sealedTokens: readonly string[];
  private writtenCount = 0;
  private rejectedCount = 0;
  private readonly rejectedByReason: Record<string, number> = Object.create(null);

  public constructor(options: FoundryLoggerOptions) {
    this.outputPath = path.resolve(options.outputPath);
    this.allowedScope = options.allowedScope ?? 'guild';
    this.world = options.world;
    this.sealedTokens = collectSealedTokens(options.world, options.sealedTokens);
  }

  private reject(reason: FoundryRejectReason, detail?: string): FoundryLogAttemptResult {
    this.rejectedCount += 1;
    this.rejectedByReason[reason] = (this.rejectedByReason[reason] ?? 0) + 1;
    return {
      written: false,
      rejectedReason: reason,
      ...(detail ? { detail } : {}),
    };
  }

  public logRecord(kind: FoundryTraceKind, input: FoundryLogInput): FoundryLogAttemptResult {
    // 1. Exclude unverified/failed traces
    if (input.verified !== true) {
      return this.reject('unverified_trace', 'Only verified=true traces enter the foundry JSONL.');
    }

    // 2. Enforce scope ceiling (never allow 'secret' into unsealed training logs)
    if (
      input.sealScope === 'secret' ||
      SCOPE_RANK[input.sealScope] > SCOPE_RANK[this.allowedScope]
    ) {
      return this.reject(
        'secret_scope_blocked',
        `Scope "${input.sealScope}" is barred from unsealed foundry log (max="${this.allowedScope}").`,
      );
    }

    const sourceNuids = Array.from(new Set(input.sourceNuids ?? [])).sort(compareCodeUnit);

    // 3. Reject any trace referencing a sealed/isolated/hidden/author-only card in world
    if (this.world) {
      for (const nuid of sourceNuids) {
        const card = this.world.cards.get(nuid);
        if (card && isCardSealedLike(card)) {
          return this.reject(
            'sealed_source_card_blocked',
            `Source card "sealed:${sha256Short(nuid)}" is sealed/restricted under Heimdall.`,
          );
        }
      }
    }

    const replayHash =
      input.replayHash && input.replayHash.length >= 8
        ? input.replayHash
        : sha256Short(
            JSON.stringify({
              kind,
              recordId: input.recordId,
              observer: input.observer,
              role: input.role,
              sealScope: input.sealScope,
              sourceNuids,
              payload: input.payload,
            }),
          );

    const candidate = {
      schemaVersion: 1 as const,
      recordId: input.recordId,
      kind,
      verified: true as const,
      observer: input.observer,
      role: input.role,
      sealScope: input.sealScope,
      sourceNuids,
      payload: input.payload,
      replayHash,
    };

    // 4. Schema validation
    const parsed = FoundryLogRecordSchema.safeParse(candidate);
    if (!parsed.success) {
      return this.reject('schema_invalid', parsed.error.issues.map((i) => i.message).join('; '));
    }

    // 5. Sealed token leak scan against the exact serialized JSON line
    const serialized = JSON.stringify(parsed.data);
    const lowLine = serialized.toLowerCase();
    for (const token of this.sealedTokens) {
      if (lowLine.includes(token)) {
        return this.reject(
          'sealed_payload_leak_blocked',
          'Candidate record matched a sealed Box token.',
        );
      }
    }

    // 6. Append to JSONL atomically per line
    fs.mkdirSync(path.dirname(this.outputPath), { recursive: true });
    fs.appendFileSync(this.outputPath, `${serialized}\n`, 'utf8');
    this.writtenCount += 1;

    return {
      written: true,
      record: parsed.data,
    };
  }

  public logProposeVerifyRefine(input: FoundryLogInput): FoundryLogAttemptResult {
    return this.logRecord('propose_verify_refine', input);
  }

  public logYmirGoapChain(input: FoundryLogInput): FoundryLogAttemptResult {
    return this.logRecord('ymir_goap_chain', input);
  }

  public logSleepTemplateMining(input: FoundryLogInput): FoundryLogAttemptResult {
    return this.logRecord('sleep_template_mining', input);
  }

  public getStats(): FoundryLoggerStats {
    return {
      outputPath: this.outputPath,
      writtenCount: this.writtenCount,
      rejectedCount: this.rejectedCount,
      rejectedByReason: { ...this.rejectedByReason },
    };
  }
}

export function readAndValidateFoundryJsonl(filePath: string): {
  valid: boolean;
  records: FoundryLogRecord[];
  invalidLines: number;
} {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { valid: true, records: [], invalidLines: 0 };
  }
  const raw = fs.readFileSync(resolved, 'utf8');
  const records: FoundryLogRecord[] = [];
  let invalidLines = 0;
  let start = 0;
  while (start < raw.length) {
    const nl = raw.indexOf('\n', start);
    const line = (nl === -1 ? raw.slice(start) : raw.slice(start, nl)).trim();
    start = nl === -1 ? raw.length : nl + 1;
    if (!line) continue;
    try {
      const obj = JSON.parse(line);
      const parsed = FoundryLogRecordSchema.safeParse(obj);
      if (parsed.success) {
        records.push(parsed.data);
      } else {
        invalidLines += 1;
      }
    } catch {
      invalidLines += 1;
    }
  }
  return {
    valid: invalidLines === 0,
    records,
    invalidLines,
  };
}
