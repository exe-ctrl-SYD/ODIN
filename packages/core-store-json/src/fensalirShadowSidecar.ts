// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core-store-json/src/fensalirShadowSidecar.ts | @lang: typescript | @theory: Non-Canon Atomic Proposal Shadow Queue Persistence
// @intent: Fensalir — Atomically persist and restore staged/quarantined Proposal packets in a separate non-canon sidecar file (odin-proposal-shadow-queue.json) with symlink guards, 32-entry cap, and commitOpsCount===0 invariant.

import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomicWithRetry } from './organStateStore.js';

export const FENSALIR_CODENAME = 'Fensalir';

export const FENSALIR_SHADOW_SIDECAR_FILENAME = 'odin-proposal-shadow-queue.json' as const;
export const MAX_FENSALIR_SHADOW_ENTRIES = 32;
const MAX_SIDECAR_BYTES = 4 * 1024 * 1024;

export interface FensalirShadowQueueSnapshot {
  readonly schemaVersion: 1;
  readonly canonWrite: false;
  readonly commitOpsCount: 0;
  readonly entries: readonly Readonly<Record<string, unknown>>[];
  readonly droppedMalformedCount?: number;
}

const VALID_PROPOSAL_STATUSES = new Set<string>(['staged', 'quarantined']);

function assertNotSymlink(targetPath: string): void {
  try {
    const st = fs.lstatSync(targetPath);
    if (st.isSymbolicLink()) {
      throw new Error(`Refusing symlink path: ${path.basename(targetPath)}`);
    }
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return;
    throw err;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeStringArray(raw: unknown): string[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const v = raw[i];
    if (typeof v !== 'string') return null;
    out.push(v);
  }
  return out;
}

function sanitizeCandidate(raw: unknown): Readonly<Record<string, unknown>> | null {
  if (!isPlainRecord(raw)) return null;
  if (!Array.isArray(raw.evidenceRefs)) return null;
  const evidenceRefs: string[] = [];
  for (let i = 0; i < raw.evidenceRefs.length; i += 1) {
    const ref = raw.evidenceRefs[i];
    if (typeof ref !== 'string' || !ref.trim()) return null;
    evidenceRefs.push(ref.trim());
  }
  const clean: Record<string, unknown> = { evidenceRefs };
  if (raw.id !== undefined) {
    if (typeof raw.id !== 'string') return null;
    clean.id = raw.id;
  }
  if (raw.targetNuid !== undefined) {
    if (typeof raw.targetNuid !== 'string' || !raw.targetNuid.trim()) return null;
    clean.targetNuid = raw.targetNuid.trim();
  }
  if (raw.field !== undefined) {
    if (typeof raw.field !== 'string') return null;
    clean.field = raw.field;
  }
  if (raw.proposedValue !== undefined) {
    if (typeof raw.proposedValue !== 'string') return null;
    clean.proposedValue = raw.proposedValue;
  }
  if (raw.claim !== undefined) {
    if (typeof raw.claim !== 'string') return null;
    clean.claim = raw.claim;
  }
  if (raw.fillsTbd !== undefined) {
    if (typeof raw.fillsTbd !== 'boolean') return null;
    clean.fillsTbd = raw.fillsTbd;
  }
  if (raw.requiredPermMilli !== undefined) {
    if (typeof raw.requiredPermMilli !== 'number' || !Number.isFinite(raw.requiredPermMilli) || !Number.isInteger(raw.requiredPermMilli)) {
      return null;
    }
    clean.requiredPermMilli = raw.requiredPermMilli;
  }
  return clean;
}

function sanitizeProposalEntry(raw: unknown): Readonly<Record<string, unknown>> | null {
  if (!isPlainRecord(raw)) return null;
  if (typeof raw.origin !== 'string' || !raw.origin.trim()) return null;
  const origin = raw.origin.trim();
  if (origin.toLowerCase() === 'creator:odin') return null;
  if (typeof raw.status !== 'string' || !VALID_PROPOSAL_STATUSES.has(raw.status)) return null;
  if (typeof raw.parentEnvelopeDigest !== 'string' || !raw.parentEnvelopeDigest.trim()) return null;
  if (typeof raw.targetScope !== 'string' || !raw.targetScope.trim()) return null;
  if (!Array.isArray(raw.candidates) || raw.candidates.length === 0) return null;

  const candidates: Readonly<Record<string, unknown>>[] = [];
  for (let i = 0; i < raw.candidates.length; i += 1) {
    const cleanCand = sanitizeCandidate(raw.candidates[i]);
    if (!cleanCand) return null;
    candidates.push(cleanCand);
  }
  const riskFlags = sanitizeStringArray(raw.riskFlags);
  if (riskFlags === null) return null;
  const quarantineReasons = sanitizeStringArray(raw.quarantineReasons);
  if (quarantineReasons === null) return null;

  return {
    candidates,
    commitOpsCount: 0,
    origin,
    parentEnvelopeDigest: raw.parentEnvelopeDigest.trim(),
    quarantineReasons,
    riskFlags,
    status: raw.status,
    targetScope: raw.targetScope.trim(),
  };
}

function normalizeEntries(raw: unknown): {
  entries: Readonly<Record<string, unknown>>[];
  droppedMalformedCount: number;
} {
  if (!Array.isArray(raw)) return { entries: [], droppedMalformedCount: 0 };
  const out: Readonly<Record<string, unknown>>[] = [];
  let droppedMalformedCount = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const sanitized = sanitizeProposalEntry(raw[i]);
    if (!sanitized) {
      droppedMalformedCount += 1;
      continue;
    }
    out.push(sanitized);
  }
  if (out.length > MAX_FENSALIR_SHADOW_ENTRIES) {
    return {
      entries: out.slice(out.length - MAX_FENSALIR_SHADOW_ENTRIES),
      droppedMalformedCount,
    };
  }
  return { entries: out, droppedMalformedCount };
}

/**
 * Atomically writes staged/quarantined Proposal shadow entries to a non-canon sidecar file.
 * Deliberately excluded from extendedContentHash so staging never mutates canon or G7 hashes.
 */
export function saveFensalirShadowSidecar(
  filePath: string,
  entries: readonly Readonly<Record<string, unknown>>[],
): FensalirShadowQueueSnapshot {
  const resolved = path.resolve(filePath);
  assertNotSymlink(resolved);
  const { entries: cleanEntries, droppedMalformedCount } = normalizeEntries(entries);
  const diskSnapshot: FensalirShadowQueueSnapshot = {
    schemaVersion: 1,
    canonWrite: false,
    commitOpsCount: 0,
    entries: cleanEntries,
  };
  writeFileAtomicWithRetry(resolved, `${JSON.stringify(diskSnapshot)}\n`, 'utf8');
  return {
    ...diskSnapshot,
    droppedMalformedCount,
  };
}

/**
 * Loads and validates a persisted non-canon proposal shadow queue sidecar snapshot.
 * Drops malformed individual entries cleanly without wiping valid siblings.
 * Returns null if missing, corrupt, symlinked, or oversized.
 */
export function loadFensalirShadowSidecar(filePath: string): FensalirShadowQueueSnapshot | null {
  try {
    const resolved = path.resolve(filePath);
    assertNotSymlink(resolved);
    if (!fs.existsSync(resolved)) return null;
    const stat = fs.statSync(resolved);
    if (stat.size > MAX_SIDECAR_BYTES) return null;
    const rawText = fs.readFileSync(resolved, 'utf8');
    if (rawText.length > MAX_SIDECAR_BYTES) return null;
    const parsed = JSON.parse(rawText) as unknown;
    if (!isPlainRecord(parsed) || parsed.schemaVersion !== 1 || parsed.canonWrite !== false) {
      return null;
    }
    if (!Array.isArray(parsed.entries)) return null;
    const { entries, droppedMalformedCount } = normalizeEntries(parsed.entries);
    return {
      schemaVersion: 1,
      canonWrite: false,
      commitOpsCount: 0,
      entries,
      droppedMalformedCount,
    };
  } catch {
    return null;
  }
}
