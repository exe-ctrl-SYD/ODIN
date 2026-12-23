// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core-store-json/src/narratorReadingSidecar.ts | @lang: typescript | @theory: Non-Canon Atomic Sidecar Persistence
// @intent: Atomically persist and restore undoable NarratorReadingStore snapshots in a separate non-canon sidecar file (odin-narrator-readings.json) with symlink guards and graceful fallback.

import fs from 'node:fs';
import path from 'node:path';
import type { NarratorReading, NarratorReadingStoreSnapshot } from '@workspace/core';
import { writeFileAtomicWithRetry } from './organStateStore.js';

export const NARRATOR_READINGS_SIDECAR_FILENAME = 'odin-narrator-readings.json' as const;
const MAX_SIDECAR_BYTES = 4 * 1024 * 1024;
const hasOwn = Object.prototype.hasOwnProperty;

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

function normalizeSnapshot(raw: unknown): NarratorReadingStoreSnapshot | null {
  if (!isPlainRecord(raw) || raw.schemaVersion !== 1) return null;
  if (!Array.isArray(raw.records)) return null;
  if (!isPlainRecord(raw.historyBySource)) return null;
  if (!Array.isArray(raw.undoneIds)) return null;
  if (!isPlainRecord(raw.nextSeqBySource)) return null;

  const records: NarratorReading[] = [];
  for (let i = 0; i < raw.records.length; i += 1) {
    const rec = raw.records[i];
    if (!isPlainRecord(rec)) continue;
    if (typeof rec.readingId !== 'string' || !rec.readingId) continue;
    if (typeof rec.sourceSetId !== 'string' || !rec.sourceSetId) continue;
    records.push({
      ...(rec as unknown as NarratorReading),
      selfClaim: true,
      undoable: true,
      canonWrite: false,
    });
  }

  const historyBySource: Record<string, string[]> = {};
  const historyKeys = Object.keys(raw.historyBySource);
  for (let i = 0; i < historyKeys.length; i += 1) {
    const key = historyKeys[i];
    if (!hasOwn.call(raw.historyBySource, key)) continue;
    const arr = raw.historyBySource[key];
    if (!Array.isArray(arr)) continue;
    historyBySource[key] = arr.filter((id): id is string => typeof id === 'string' && id.length > 0);
  }

  const undoneIds = raw.undoneIds.filter((id): id is string => typeof id === 'string' && id.length > 0);

  const nextSeqBySource: Record<string, number> = {};
  const seqKeys = Object.keys(raw.nextSeqBySource);
  for (let i = 0; i < seqKeys.length; i += 1) {
    const key = seqKeys[i];
    if (!hasOwn.call(raw.nextSeqBySource, key)) continue;
    const val = Number(raw.nextSeqBySource[key]);
    if (Number.isFinite(val) && val >= 1) {
      nextSeqBySource[key] = Math.trunc(val);
    }
  }

  return {
    schemaVersion: 1,
    canonWrite: false,
    records,
    historyBySource,
    undoneIds,
    nextSeqBySource,
  };
}

/**
 * Atomically writes an undoable NarratorReadingStore snapshot to a non-canon sidecar file.
 */
export function saveNarratorReadingSidecar(
  filePath: string,
  snapshot: NarratorReadingStoreSnapshot,
): NarratorReadingStoreSnapshot {
  const clean: NarratorReadingStoreSnapshot = {
    schemaVersion: 1,
    canonWrite: false,
    records: snapshot.records.map((rec) => ({
      ...rec,
      selfClaim: true,
      undoable: true,
      canonWrite: false,
    })),
    historyBySource: { ...snapshot.historyBySource },
    undoneIds: [...snapshot.undoneIds],
    nextSeqBySource: { ...snapshot.nextSeqBySource },
  };
  writeFileAtomicWithRetry(filePath, `${JSON.stringify(clean)}\n`, 'utf8');
  return clean;
}

/**
 * Loads and validates a persisted non-canon narrator reading sidecar snapshot.
 * Returns null if missing, corrupt, symlinked, or oversized.
 */
export function loadNarratorReadingSidecar(filePath: string): NarratorReadingStoreSnapshot | null {
  try {
    const resolved = path.resolve(filePath);
    assertNotSymlink(resolved);
    if (!fs.existsSync(resolved)) return null;
    const stat = fs.statSync(resolved);
    if (stat.size > MAX_SIDECAR_BYTES) return null;
    const rawText = fs.readFileSync(resolved, 'utf8');
    if (rawText.length > MAX_SIDECAR_BYTES) return null;
    return normalizeSnapshot(JSON.parse(rawText));
  } catch {
    return null;
  }
}
