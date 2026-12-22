// @target: /packages/core/src/cognition/relevance/echoStateCooling.ts [new file] | @lang: typescript | @theory: Echo State Networks & Fixed-Point Relevance Cooling
// @intent: Opt-in pure integer-milli sparse ring-buffer reservoir (Norse codename: **Niflheim**) cooling foreground activation heat (Lod2Beacon.heatMilli & ConceptHabitOverlay) toward resting baseline during sleep without ever decaying underlying FactArena truth values.

import { compareCodeUnit } from '../../kernel/fixedMath';
import type { FactArena } from '../arena';

function clampInt(value: number, min: number, max: number): number {
  const t = Math.trunc(value);
  return t < min ? min : t > max ? max : t;
}

function clampMilli(value: number): number {
  return clampInt(value, 0, 1000);
}

export interface EchoStateCoolingOptions {
  /** Fixed ring-buffer / reservoir size (clamped 4..64, default 16). */
  readonly capacity?: number;
  /** Integer leak rate in [1, 1000] milli controlling cooling responsiveness (default 300). */
  readonly leakRateMilli?: number;
  /** Input coupling weight in [0, 1000] milli (default 350). */
  readonly inputWeightMilli?: number;
  /** Sparse recurrent weight in [0, 950] milli (< 1000 guarantees contractive echo-state stability, default 550). */
  readonly recurrentWeightMilli?: number;
  /** Resting foreground baseline heat in [0, 1000] milli (default 100). */
  readonly baselineHeatMilli?: number;
  /** Initial fill heat in [0, 1000] milli (defaults to baselineHeatMilli). */
  readonly initialHeatMilli?: number;
}

export interface EchoStateSnapshot {
  readonly capacity: number;
  readonly head: number;
  readonly stepCount: number;
  readonly baselineHeatMilli: number;
  readonly readoutMilli: number;
  readonly state: readonly number[];
  readonly ring: readonly number[];
}

export interface BeaconCoolingReport {
  readonly cooledCount: number;
  readonly meanHeatBeforeMilli: number;
  readonly meanHeatAfterMilli: number;
  readonly readoutHeatMilli: number;
}

export interface HabitCoolingReport {
  readonly decayedKeys: number;
  readonly decayStepMilli: number;
  readonly readoutHeatMilli: number;
}

/**
 * Fixed-size pure `Int32Array` integer-milli sparse echo-state reservoir.
 * Deterministically cools active foreground relevance heat toward `baselineHeatMilli`
 * with zero floating-point drift, zero unbounded allocations, and zero `FactArena` mutation.
 */
export class EchoStateReservoir {
  public readonly capacity: number;
  public readonly leakRateMilli: number;
  public readonly inputWeightMilli: number;
  public readonly recurrentWeightMilli: number;
  public readonly baselineHeatMilli: number;

  private readonly stateBuf: Int32Array;
  private readonly ringBuf: Int32Array;
  private readonly readoutWeights: Int32Array;
  private head = 0;
  private stepCount = 0;

  public constructor(options: EchoStateCoolingOptions = {}) {
    this.capacity = clampInt(options.capacity ?? 16, 4, 64);
    this.leakRateMilli = clampInt(options.leakRateMilli ?? 300, 1, 1000);
    this.inputWeightMilli = clampInt(options.inputWeightMilli ?? 350, 0, 1000);
    // Keep recurrent spectral contraction strictly < 1000 milli for stable cooling
    this.recurrentWeightMilli = clampInt(options.recurrentWeightMilli ?? 550, 0, 950);
    this.baselineHeatMilli = clampMilli(options.baselineHeatMilli ?? 100);
    const initial = clampMilli(options.initialHeatMilli ?? this.baselineHeatMilli);

    this.stateBuf = new Int32Array(this.capacity);
    this.ringBuf = new Int32Array(this.capacity);
    this.readoutWeights = new Int32Array(this.capacity);

    this.stateBuf.fill(initial);
    this.ringBuf.fill(initial);

    // Deterministic decaying readout weights summing strictly to 1000 milli
    let weightSum = 0;
    const raw: number[] = [];
    for (let i = 0; i < this.capacity; i += 1) {
      const w = this.capacity - i;
      raw.push(w);
      weightSum += w;
    }
    let allocated = 0;
    for (let i = 0; i < this.capacity - 1; i += 1) {
      const share = Math.floor((raw[i] * 1000) / weightSum);
      this.readoutWeights[i] = share;
      allocated += share;
    }
    this.readoutWeights[this.capacity - 1] = 1000 - allocated;
  }

  /**
   * Advances the sparse echo-state reservoir by one deterministic integer step.
   */
  public step(inputHeatMilli: number): number {
    const input = clampMilli(inputHeatMilli);
    this.ringBuf[this.head] = input;
    const n = this.capacity;
    const nextState = new Int32Array(n);

    // Weight balance between input, sparse recurrent coupling, and resting baseline anchor
    const baselineWeight = Math.max(0, 1000 - this.inputWeightMilli - this.recurrentWeightMilli);
    const totalW = Math.max(1, this.inputWeightMilli + this.recurrentWeightMilli + baselineWeight);

    for (let i = 0; i < n; i += 1) {
      const prevA = this.stateBuf[(i + n - 1) % n];
      const prevB = this.stateBuf[(i + 3) % n];
      const recurrentDrive = Math.floor((prevA * 3 + prevB) / 4);
      const drive = Math.floor(
        (input * this.inputWeightMilli +
          recurrentDrive * this.recurrentWeightMilli +
          this.baselineHeatMilli * baselineWeight) /
          totalW,
      );
      const cur = this.stateBuf[i];
      const next = Math.floor(
        (cur * (1000 - this.leakRateMilli) + drive * this.leakRateMilli) / 1000,
      );
      nextState[i] = clampMilli(next);
    }

    this.stateBuf.set(nextState);
    this.head = (this.head + 1) % n;
    this.stepCount += 1;
    return this.getReadoutMilli();
  }

  /**
   * Runs `turns` cooling steps toward `inputHeatMilli` (defaults to `baselineHeatMilli`).
   */
  public coolSteps(turns: number, inputHeatMilli: number = this.baselineHeatMilli): number {
    const count = Math.max(1, Math.min(200, Math.trunc(turns)));
    let readout = this.getReadoutMilli();
    for (let i = 0; i < count; i += 1) {
      readout = this.step(inputHeatMilli);
    }
    return readout;
  }

  public getReadoutMilli(): number {
    let sum = 0;
    for (let i = 0; i < this.capacity; i += 1) {
      sum += this.stateBuf[i] * this.readoutWeights[i];
    }
    return clampMilli(Math.floor(sum / 1000));
  }

  public reset(heatMilli: number = this.baselineHeatMilli): void {
    const h = clampMilli(heatMilli);
    this.stateBuf.fill(h);
    this.ringBuf.fill(h);
    this.head = 0;
    this.stepCount = 0;
  }

  public getSnapshot(): EchoStateSnapshot {
    return {
      capacity: this.capacity,
      head: this.head,
      stepCount: this.stepCount,
      baselineHeatMilli: this.baselineHeatMilli,
      readoutMilli: this.getReadoutMilli(),
      state: Array.from(this.stateBuf),
      ring: Array.from(this.ringBuf),
    };
  }

  /**
   * Restores a previously persisted snapshot with strict integer clamping and bounds checking.
   * Silently ignores missing/malformed entries so corrupt state never crashes startup.
   */
  public restoreSnapshot(snapshot: Partial<EchoStateSnapshot> | null | undefined): boolean {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const rawState = Array.isArray(snapshot.state) ? snapshot.state : null;
    const rawRing = Array.isArray(snapshot.ring) ? snapshot.ring : null;
    if (!rawState || !rawRing) return false;
    for (let i = 0; i < this.capacity; i += 1) {
      const sv = Number(rawState[i]);
      const rv = Number(rawRing[i]);
      this.stateBuf[i] = Number.isFinite(sv) ? clampMilli(sv) : this.baselineHeatMilli;
      this.ringBuf[i] = Number.isFinite(rv) ? clampMilli(rv) : this.baselineHeatMilli;
    }
    const head = Number(snapshot.head);
    const stepCount = Number(snapshot.stepCount);
    this.head = Number.isFinite(head) ? ((Math.trunc(head) % this.capacity) + this.capacity) % this.capacity : 0;
    this.stepCount = Number.isFinite(stepCount) && stepCount >= 0 ? Math.trunc(stepCount) : 0;
    return true;
  }

  /**
   * Smoothly cools foreground beacon `heatMilli` values toward `baselineHeatMilli`
   * without touching canon cards or `FactArena`.
   */
  public coolBeaconList<T extends { readonly chunkId: string; heatMilli: number }>(
    beacons: readonly T[],
    turns = 1,
  ): BeaconCoolingReport {
    if (beacons.length === 0) {
      const readoutHeatMilli = this.coolSteps(turns, this.baselineHeatMilli);
      return { cooledCount: 0, meanHeatBeforeMilli: 0, meanHeatAfterMilli: 0, readoutHeatMilli };
    }

    const sorted = [...beacons].sort((a, b) => compareCodeUnit(a.chunkId, b.chunkId));
    let beforeSum = 0;
    for (let i = 0; i < sorted.length; i += 1) beforeSum += clampMilli(sorted[i].heatMilli);
    const meanHeatBeforeMilli = Math.floor(beforeSum / sorted.length);

    const readoutHeatMilli = this.coolSteps(turns, this.baselineHeatMilli);
    const blendMilli = Math.max(100, Math.min(800, this.leakRateMilli));
    let afterSum = 0;
    let cooledCount = 0;

    for (let i = 0; i < sorted.length; i += 1) {
      const cur = clampMilli(sorted[i].heatMilli);
      const target = cur > this.baselineHeatMilli ? this.baselineHeatMilli : cur;
      const cooled = clampMilli(
        Math.floor((cur * (1000 - blendMilli) + target * blendMilli) / 1000),
      );
      if (cooled !== cur) {
        sorted[i].heatMilli = cooled;
        cooledCount += 1;
      }
      afterSum += cooled;
    }

    return {
      cooledCount,
      meanHeatBeforeMilli,
      meanHeatAfterMilli: Math.floor(afterSum / sorted.length),
      readoutHeatMilli,
    };
  }

  /**
   * Applies reservoir-paced relevance decay to a `ConceptHabitOverlay`-compatible map
   * without altering underlying factual truth values.
   */
  public coolHabitOverlay(
    overlay: { applyDecay(decayMilli?: number, exemptKeys?: ReadonlySet<string>): number },
    options: {
      readonly exemptKeys?: ReadonlySet<string>;
      readonly maxDecayStepMilli?: number;
      readonly turns?: number;
    } = {},
  ): HabitCoolingReport {
    const readoutHeatMilli = this.coolSteps(options.turns ?? 1, this.baselineHeatMilli);
    const maxStep = Math.max(1, Math.trunc(options.maxDecayStepMilli ?? 8));
    // Cooler readout relative to baseline yields stronger decay (bounded 1..maxStep)
    const heatExcess = Math.max(0, readoutHeatMilli - this.baselineHeatMilli);
    const coolingFactor = Math.max(1, 1000 - heatExcess);
    const decayStepMilli = Math.max(1, Math.min(maxStep, Math.ceil((maxStep * coolingFactor) / 1000)));
    const decayedKeys = overlay.applyDecay(decayStepMilli, options.exemptKeys);
    return {
      decayedKeys,
      decayStepMilli,
      readoutHeatMilli,
    };
  }
}

export interface FactArenaValueEntry {
  readonly entityId: number;
  readonly keyId: number;
  readonly kind: number;
  readonly value: number;
  readonly rev: number;
}

/**
 * Captures an immutable snapshot of all active truth entries in a `FactArena`
 * so tests and audits can verify Echo State cooling NEVER decays or mutates facts.
 */
export function captureFactArenaValuesSnapshot(
  arena: FactArena,
  entityIds: readonly number[],
): FactArenaValueEntry[] {
  const entries: FactArenaValueEntry[] = [];
  const sortedIds = [...new Set(entityIds)].sort((a, b) => a - b);
  for (let i = 0; i < sortedIds.length; i += 1) {
    const eid = sortedIds[i];
    arena.forEachEntityFact(eid, (keyId, kind, value, rev) => {
      entries.push({ entityId: eid, keyId, kind, value, rev });
    });
  }
  entries.sort((a, b) => {
    if (a.entityId !== b.entityId) return a.entityId - b.entityId;
    return a.keyId - b.keyId;
  });
  return entries;
}

/**
 * Verifies exact bit-level invariance of `FactArena` truth entries before and after cooling.
 */
export function verifyFactArenaValuesUnchanged(
  before: readonly FactArenaValueEntry[],
  arena: FactArena,
  entityIds: readonly number[],
): { readonly unchanged: boolean; readonly mismatches: number } {
  const after = captureFactArenaValuesSnapshot(arena, entityIds);
  if (before.length !== after.length) {
    return { unchanged: false, mismatches: Math.abs(before.length - after.length) };
  }
  let mismatches = 0;
  for (let i = 0; i < before.length; i += 1) {
    const a = before[i];
    const b = after[i];
    if (
      a.entityId !== b.entityId ||
      a.keyId !== b.keyId ||
      a.kind !== b.kind ||
      a.value !== b.value ||
      a.rev !== b.rev
    ) {
      mismatches += 1;
    }
  }
  return { unchanged: mismatches === 0, mismatches };
}

/** Norse organ codename for `cognition/relevance/echoStateCooling.ts` (Echo State foreground relevance cooling). */
export const NIFLHEIM_CODENAME = 'Niflheim' as const;

/** Niflheim (Realm of Mist & Cooling) — ASCII-safe Norse codename alias for `EchoStateReservoir`. */
export const Niflheim = EchoStateReservoir;
export type Niflheim = EchoStateReservoir;

/** Niflheim (`NiflheimCooling`) — ASCII-safe Norse codename namespace for Echo State Relevance Cooling. */
export const NiflheimCooling = {
  codename: NIFLHEIM_CODENAME,
  Reservoir: EchoStateReservoir,
  captureFactArenaValuesSnapshot,
  verifyFactArenaValuesUnchanged,
} as const;
