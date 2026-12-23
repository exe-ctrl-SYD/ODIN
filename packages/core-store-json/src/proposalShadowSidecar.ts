// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core-store-json/src/proposalShadowSidecar.ts | @lang: typescript | @theory: Non-Canon Atomic Proposal Shadow Queue Persistence
// @intent: Atomically persist and restore staged/quarantined Proposal packets in a separate non-canon sidecar file (odin-proposal-shadow-queue.json) with symlink guards, 32-entry cap, and commitOpsCount===0 invariant.

import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomicWithRetry } from './organStateStore.js';

export const PROPOSAL_SHADOW_SIDECAR_FILENAME = 'odin-proposal-shadow-queue.json' as const;
export const MAX_PROPOSAL_SHADOW_ENTRIES = 32;
const MAX_SIDECAR_BYTES = 4 * 1024 * 1024;

export interface ProposalShadowQueueSnapshot {
  readonly schemaVersion: 1;
  readonly canonWrite: false;
  readonly commitOpsCount: 0;
  readonly entries: readonly Readonly<Record<string, unknown>>[];
}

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

function normalizeEntries(raw: unknown): Readonly<Record<string, unknown>>[] {
  if (!Array.isArray(raw)) return [];
  const out: Readonly<Record<string, unknown>>[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    out.push({
      ...item,
      commitOpsCount: 0,
    });
  }
  if (out.length > MAX_PROPOSAL_SHADOW_ENTRIES) {
    return out.slice(out.length - MAX_PROPOSAL_SHADOW_ENTRIES);
  }
  return out;
}

/**
 * Atomically writes staged/quarantined Proposal shadow entries to a non-canon sidecar file.
 * Deliberately excluded from extendedContentHash so staging never mutates canon or G7 hashes.
 */
export function saveProposalShadowSidecar(
  filePath: string,
  entries: readonly Readonly<Record<string, unknown>>[],
): ProposalShadowQueueSnapshot {
  const resolved = path.resolve(filePath);
  assertNotSymlink(resolved);
  const clean: ProposalShadowQueueSnapshot = {
    schemaVersion: 1,
    canonWrite: false,
    commitOpsCount: 0,
    entries: normalizeEntries(entries),
  };
  writeFileAtomicWithRetry(resolved, `${JSON.stringify(clean)}\n`, 'utf8');
  return clean;
}

/**
 * Loads and validates a persisted non-canon proposal shadow queue sidecar snapshot.
 * Returns null if missing, corrupt, symlinked, or oversized.
 */
export function loadProposalShadowSidecar(filePath: string): ProposalShadowQueueSnapshot | null {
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
    return {
      schemaVersion: 1,
      canonWrite: false,
      commitOpsCount: 0,
      entries: normalizeEntries(parsed.entries),
    };
  } catch {
    return null;
  }
}
