// @target: /packages/core-store-json/src/organStateStore.ts [new file] | @lang: typescript | @theory: Bounded Atomic State Persistence
// @intent: Persist strictly validated integer-only runtime state for Niflheim (EchoStateReservoir) and Sköll & Hati (DualControlState) across Node restarts with zero sealed content leakage and graceful fallback on missing/corrupt files.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DualControlState, EchoStateSnapshot } from '@workspace/core';

let atomicTmpSeq = 0;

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

export function writeFileAtomicWithRetry(
  filePath: string,
  data: string | Uint8Array,
  encoding?: BufferEncoding,
): void {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  assertNotSymlink(resolved);

  const unique = `${process.pid}-${Date.now()}-${++atomicTmpSeq}-${crypto.randomBytes(4).toString('hex')}`;
  const tmpPath = `${resolved}.tmp-${unique}`;
  try {
    if (typeof data === 'string') {
      fs.writeFileSync(tmpPath, data, { encoding: encoding ?? 'utf8', flag: 'wx' });
    } else {
      fs.writeFileSync(tmpPath, data, { flag: 'wx' });
    }
    assertNotSymlink(tmpPath);
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        fs.renameSync(tmpPath, resolved);
        return;
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if ((code === 'EBUSY' || code === 'EPERM') && attempt < maxAttempts) {
          try {
            if (fs.existsSync(resolved)) {
              assertNotSymlink(resolved);
              fs.unlinkSync(resolved);
            }
          } catch {
            // retry rename on next pass
          }
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export interface PersistedOrganControlState {
  readonly schemaVersion: 1;
  readonly echoCooling: EchoStateSnapshot | null;
  readonly behavioralControl: DualControlState | null;
}

function clampMilli(n: unknown, fallback: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1000, Math.round(v)));
}

function sanitizeEchoSnapshot(raw: unknown): EchoStateSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const cap = Number(obj.capacity);
  if (!Number.isFinite(cap) || cap < 1 || cap > 256) return null;
  const capacity = Math.trunc(cap);
  if (!Array.isArray(obj.state) || !Array.isArray(obj.ring)) return null;
  const baselineHeatMilli = clampMilli(obj.baselineHeatMilli, 100);
  const state: number[] = [];
  const ring: number[] = [];
  for (let i = 0; i < capacity; i += 1) {
    state.push(clampMilli(obj.state[i], baselineHeatMilli));
    ring.push(clampMilli(obj.ring[i], baselineHeatMilli));
  }
  const head = Number(obj.head);
  const stepCount = Number(obj.stepCount);
  return {
    capacity,
    head: Number.isFinite(head) ? ((Math.trunc(head) % capacity) + capacity) % capacity : 0,
    stepCount: Number.isFinite(stepCount) && stepCount >= 0 ? Math.trunc(stepCount) : 0,
    baselineHeatMilli,
    readoutMilli: clampMilli(obj.readoutMilli, baselineHeatMilli),
    state,
    ring,
  };
}

function sanitizeDualControlState(raw: unknown): DualControlState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const ref = Number(obj.refractoryRemainingTicks);
  const scars = Number(obj.failureScarCount);
  const lastCue = typeof obj.lastCueSignature === 'string'
    ? obj.lastCueSignature.slice(0, 64)
    : '';
  return {
    sesMilli: clampMilli(obj.sesMilli, 500),
    sisMilli: clampMilli(obj.sisMilli, 100),
    contextFitMilli: clampMilli(obj.contextFitMilli, 500),
    momentumMilli: clampMilli(obj.momentumMilli, 0),
    refractoryRemainingTicks: Number.isFinite(ref) && ref >= 0 ? Math.min(10_000, Math.trunc(ref)) : 0,
    lastCueSignature: lastCue,
    failureScarCount: Number.isFinite(scars) && scars >= 0 ? Math.min(10_000, Math.trunc(scars)) : 0,
  };
}

/**
 * Atomically writes integer-only Niflheim & Sköll/Hati state (no card text, no sealed content).
 */
export function saveOrganControlState(
  filePath: string,
  state: {
    readonly echoCooling?: EchoStateSnapshot | null;
    readonly behavioralControl?: DualControlState | null;
  },
): PersistedOrganControlState {
  const clean: PersistedOrganControlState = {
    schemaVersion: 1,
    echoCooling: state.echoCooling ? sanitizeEchoSnapshot(state.echoCooling) : null,
    behavioralControl: state.behavioralControl ? sanitizeDualControlState(state.behavioralControl) : null,
  };
  writeFileAtomicWithRetry(filePath, `${JSON.stringify(clean)}\n`, 'utf8');
  return clean;
}

/**
 * Loads and validates persisted organ state, falling back cleanly on missing/corrupt files.
 */
export function loadOrganControlState(filePath: string): PersistedOrganControlState {
  const empty: PersistedOrganControlState = {
    schemaVersion: 1,
    echoCooling: null,
    behavioralControl: null,
  };
  try {
    const resolved = path.resolve(filePath);
    assertNotSymlink(resolved);
    if (!fs.existsSync(resolved)) return empty;
    const raw = fs.readFileSync(resolved, 'utf8');
    if (raw.length > 64 * 1024) return empty;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) return empty;
    return {
      schemaVersion: 1,
      echoCooling: sanitizeEchoSnapshot(parsed.echoCooling),
      behavioralControl: sanitizeDualControlState(parsed.behavioralControl),
    };
  } catch {
    return empty;
  }
}
