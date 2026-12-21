// @target: /packages/core/src/cognition/metacognitiveRsp.ts [new file] | @lang: typescript | @theory: Non-Equilibrium Chemical Kinetics & Neuromodulation
// @intent: Implement Odin's pure fixed-point SoA Metacognitive RSP Kinetics engine modulating Fuzzy, BDI, AI Director, MCTS, and sparse CSR Graph Influence fields.

import { FIXED_SCALE, fxMul } from '../kernel/fixedMath';
import {
  RSP_CATALYST_EA_MULTIPLIER_MILLI,
  RSP_INHIBITOR_EA_MULTIPLIER_MILLI,
} from '../sim/rsp/types';
import { FactArena } from './arena';
import type { BdiIntention } from './bdi';
import { CognitiveOntologyRegistry } from './cognitiveOntology';
import { evalFuzzyMembership, intSqrt, type FuzzyTrapezoid } from './fuzzy';
import {
  diffuseChannel,
  seedChannel,
  type CsrGraph,
  type GraphInfluenceFieldSet,
} from './graphInfluence';

export const PPM_SCALE = 1_000_000 as const;

const ELEVATED_SIGNAL_CURVE: FuzzyTrapezoid = {
  a: 100,
  b: 650,
  c: 1000,
  d: 1000,
  rightShoulder: true,
};

export interface RspCheckpoint {
  readonly tick: number;
  readonly activePpm: Int32Array;
  readonly reservoirPpm: Int32Array;
  readonly equilibriumStressMilli: number;
  readonly dominantIdx: number;
  readonly heatSinkPpm?: number;
}

export interface RspActiveTraceSummary {
  readonly id: string;
  readonly tag: string;
  readonly activePpm: number;
  readonly reservoirPpm: number;
  readonly totalPpm: number;
  readonly kineticMilli: number;
  readonly fuzzyMilli: number;
  readonly catalyzed: boolean;
  readonly inhibited: boolean;
}

export interface MetacognitiveModulationProfile {
  readonly tick: number;
  readonly hasActiveTraces: boolean;
  readonly dominantTag: string;
  readonly dominantKineticMilli: number;
  readonly equilibriumStressMilli: number;
  readonly fuzzyMemberships: Record<string, number>;
  readonly recommendedBdiCommitment: BdiIntention['commitment'];
  readonly directorTensionMilli: number;
  readonly mctsExplorationMilli: number;
  readonly mctsRecommendedDepth: number;
  readonly shouldTriggerVerificationAudit: boolean;
  readonly shouldSuppressLowPriorityTbd: boolean;
  readonly safetyCeilingMultiplierMilli: number;
  readonly activeTraces: RspActiveTraceSummary[];
}

export class MetacognitiveRspEngine {
  public readonly registry: CognitiveOntologyRegistry;

  private activePpm: Int32Array;
  private reservoirPpm: Int32Array;
  private effectiveKineticMilli: Int32Array;
  private catalyzedFlags: Uint8Array;
  private inhibitedFlags: Uint8Array;

  public tick = 0;
  public equilibriumStressMilli = 0;
  public dominantIdx = -1;
  private heatSinkPpm = 0;

  public constructor(registry?: CognitiveOntologyRegistry) {
    this.registry = registry ?? new CognitiveOntologyRegistry();
    const cap = Math.max(64, this.registry.count);
    this.activePpm = new Int32Array(cap);
    this.reservoirPpm = new Int32Array(cap);
    this.effectiveKineticMilli = new Int32Array(cap);
    this.catalyzedFlags = new Uint8Array(cap);
    this.inhibitedFlags = new Uint8Array(cap);
  }

  private ensureCapacity(): void {
    const needed = this.registry.count;
    if (needed <= this.activePpm.length) return;
    const cap = Math.max(needed, this.activePpm.length * 2);
    const growI32 = (src: Int32Array) => {
      const dst = new Int32Array(cap);
      dst.set(src);
      return dst;
    };
    const growU8 = (src: Uint8Array) => {
      const dst = new Uint8Array(cap);
      dst.set(src);
      return dst;
    };
    this.activePpm = growI32(this.activePpm);
    this.reservoirPpm = growI32(this.reservoirPpm);
    this.effectiveKineticMilli = growI32(this.effectiveKineticMilli);
    this.catalyzedFlags = growU8(this.catalyzedFlags);
    this.inhibitedFlags = growU8(this.inhibitedFlags);
  }

  public checkpoint(): RspCheckpoint {
    return {
      tick: this.tick,
      activePpm: new Int32Array(this.activePpm),
      reservoirPpm: new Int32Array(this.reservoirPpm),
      equilibriumStressMilli: this.equilibriumStressMilli,
      dominantIdx: this.dominantIdx,
      heatSinkPpm: this.heatSinkPpm,
    };
  }

  public rollback(mark: RspCheckpoint): void {
    this.ensureCapacity();
    this.tick = mark.tick;
    this.activePpm.fill(0);
    this.reservoirPpm.fill(0);
    this.activePpm.set(mark.activePpm.subarray(0, this.activePpm.length));
    this.reservoirPpm.set(mark.reservoirPpm.subarray(0, this.reservoirPpm.length));
    this.equilibriumStressMilli = mark.equilibriumStressMilli;
    this.dominantIdx = mark.dominantIdx;
    this.heatSinkPpm = mark.heatSinkPpm ?? 0;
    this.evaluateKinetics();
  }

  public clear(): void {
    this.activePpm.fill(0);
    this.reservoirPpm.fill(0);
    this.effectiveKineticMilli.fill(0);
    this.catalyzedFlags.fill(0);
    this.inhibitedFlags.fill(0);
    this.equilibriumStressMilli = 0;
    this.dominantIdx = -1;
    this.tick = 0;
    this.heatSinkPpm = 0;
  }

  public stimulate(idOrTag: string, deltaPpm: number): boolean {
    const idx = this.registry.getIndex(idOrTag);
    if (idx < 0) return false;
    this.ensureCapacity();
    const next = Math.max(0, Math.min(PPM_SCALE, this.activePpm[idx] + Math.trunc(deltaPpm)));
    this.activePpm[idx] = next;
    this.evaluateKinetics();
    return true;
  }

  public stimulateBatch(stimuli: ReadonlyArray<{ id: string; deltaPpm: number }>): void {
    this.ensureCapacity();
    for (const s of stimuli) {
      const idx = this.registry.getIndex(s.id);
      if (idx < 0) continue;
      this.activePpm[idx] = Math.max(0, Math.min(PPM_SCALE, this.activePpm[idx] + Math.trunc(s.deltaPpm)));
    }
    this.evaluateKinetics();
  }

  public setReservoir(idOrTag: string, ppm: number): boolean {
    const idx = this.registry.getIndex(idOrTag);
    if (idx < 0) return false;
    this.ensureCapacity();
    this.reservoirPpm[idx] = Math.max(0, Math.min(PPM_SCALE, Math.trunc(ppm)));
    this.evaluateKinetics();
    return true;
  }

  public getTotalPpm(idOrTag: string): number {
    const idx = this.registry.getIndex(idOrTag);
    if (idx < 0 || idx >= this.activePpm.length) return 0;
    return Math.min(PPM_SCALE, this.activePpm[idx] + this.reservoirPpm[idx]);
  }

  public getActivePpm(idOrTag: string): number {
    const idx = this.registry.getIndex(idOrTag);
    if (idx < 0 || idx >= this.activePpm.length) return 0;
    return this.activePpm[idx];
  }

  public getReservoirPpm(idOrTag: string): number {
    const idx = this.registry.getIndex(idOrTag);
    if (idx < 0 || idx >= this.reservoirPpm.length) return 0;
    return this.reservoirPpm[idx];
  }

  public getKineticMilli(idOrTag: string): number {
    const idx = this.registry.getIndex(idOrTag);
    if (idx < 0 || idx >= this.effectiveKineticMilli.length) return 0;
    return this.effectiveKineticMilli[idx];
  }

  public getHeatSinkPpm(): number {
    return this.heatSinkPpm;
  }

  public getSystemMassPpm(): {
    readonly activePpm: number;
    readonly reservoirPpm: number;
    readonly heatSinkPpm: number;
    readonly totalPpm: number;
  } {
    let activePpm = 0;
    let reservoirPpm = 0;
    for (let i = 0; i < this.registry.count; i += 1) {
      activePpm += this.activePpm[i] ?? 0;
      reservoirPpm += this.reservoirPpm[i] ?? 0;
    }
    return {
      activePpm,
      reservoirPpm,
      heatSinkPpm: this.heatSinkPpm,
      totalPpm: activePpm + reservoirPpm + this.heatSinkPpm,
    };
  }

  /**
   * Advances non-equilibrium RSP kinetics purely in integer arithmetic with exact conservation:
   * - High-binding traces (>= 750 milli) above 100k PPM transfer mass from activePpm into coreReservoir.
   * - Active traces decay according to volatilityMilli; dissipated + <1,000 dispersion mass moves into heatSinkPpm.
   */
  public step(ticks = 1): void {
    this.ensureCapacity();
    const clampedTicks = Math.max(1, Math.min(64, Math.trunc(ticks)));
    const n = this.registry.count;

    for (let t = 0; t < clampedTicks; t += 1) {
      this.tick += 1;
      for (let i = 0; i < n; i += 1) {
        const act = this.activePpm[i];
        if (act <= 0) continue;
        const def = this.registry.getByIndex(i);
        if (!def) continue;

        let afterLeach = act;
        if (def.bindingMilli >= 750 && act >= 100_000) {
          const rawAbsorbed = Math.floor((act * 80 * def.bindingMilli) / PPM_SCALE);
          const room = Math.max(0, PPM_SCALE - this.reservoirPpm[i]);
          const actualAbsorbed = Math.min(act, Math.min(rawAbsorbed, room));
          this.reservoirPpm[i] += actualAbsorbed;
          afterLeach = act - actualAbsorbed;
        }

        const retained = Math.floor((afterLeach * Math.max(0, FIXED_SCALE - def.volatilityMilli)) / FIXED_SCALE);
        const nextAct = retained >= 1000 ? retained : 0;
        this.activePpm[i] = nextAct;
        this.heatSinkPpm += afterLeach - nextAct;
      }
    }

    this.evaluateKinetics();
  }

  public evaluateKinetics(): void {
    this.ensureCapacity();
    const n = this.registry.count;
    this.effectiveKineticMilli.fill(0);
    this.catalyzedFlags.fill(0);
    this.inhibitedFlags.fill(0);

    let bestIdx = -1;
    let bestScore = 0;

    // Pre-collect high-stress (>= 100k PPM) active indices for equilibrium stress
    const stressIndices: number[] = [];

    for (let i = 0; i < n; i += 1) {
      const total = Math.min(PPM_SCALE, this.activePpm[i] + this.reservoirPpm[i]);
      if (total < 10_000) continue;
      if (total >= 100_000) stressIndices.push(i);

      const def = this.registry.getByIndex(i);
      if (!def) continue;

      let ea = def.activationEnergyMilli;
      for (const catId of def.catalysts) {
        const ci = this.registry.getIndex(catId);
        if (ci >= 0 && this.activePpm[ci] + this.reservoirPpm[ci] >= 10_000) {
          ea = Math.floor((ea * RSP_CATALYST_EA_MULTIPLIER_MILLI) / FIXED_SCALE);
          this.catalyzedFlags[i] = 1;
        }
      }
      for (const inhId of def.inhibitors) {
        const ii = this.registry.getIndex(inhId);
        if (ii >= 0 && this.activePpm[ii] + this.reservoirPpm[ii] >= 10_000) {
          ea = Math.min(FIXED_SCALE, Math.floor((ea * RSP_INHIBITOR_EA_MULTIPLIER_MILLI) / FIXED_SCALE));
          this.inhibitedFlags[i] = 1;
        }
      }

      const normMilli = Math.floor(total / FIXED_SCALE);
      const tenacityMilli = 500 + Math.floor(def.bindingMilli / 2);
      const easeMilli = Math.max(50, FIXED_SCALE - ea);
      const score = fxMul(fxMul(normMilli, tenacityMilli), easeMilli);
      this.effectiveKineticMilli[i] = score;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    this.dominantIdx = bestIdx;

    if (stressIndices.length < 2) {
      this.equilibriumStressMilli = 0;
      return;
    }

    let totalStress = 0;
    let comparisons = 0;
    for (let a = 0; a < stressIndices.length; a += 1) {
      const i = stressIndices[a];
      const defA = this.registry.getByIndex(i);
      if (!defA) continue;
      const normA = Math.floor(Math.min(PPM_SCALE, this.activePpm[i] + this.reservoirPpm[i]) / FIXED_SCALE);

      for (let b = a + 1; b < stressIndices.length; b += 1) {
        const j = stressIndices[b];
        const defB = this.registry.getByIndex(j);
        if (!defB) continue;
        comparisons += 1;

        const isCounterpart =
          defA.counterparts.includes(defB.id) ||
          defB.counterparts.includes(defA.id) ||
          defA.conflicts.includes(defB.id) ||
          defB.conflicts.includes(defA.id);
        const isPolarOpposite =
          (defA.polarity === '+' && defB.polarity === '-') ||
          (defA.polarity === '-' && defB.polarity === '+');

        if (isCounterpart || isPolarOpposite) {
          const normB = Math.floor(Math.min(PPM_SCALE, this.activePpm[j] + this.reservoirPpm[j]) / FIXED_SCALE);
          const mag = fxMul(normA, normB);
          totalStress += isCounterpart ? Math.floor((mag * 1500) / FIXED_SCALE) : mag;
        }
      }
    }

    this.equilibriumStressMilli =
      comparisons > 0
        ? Math.min(FIXED_SCALE, Math.floor((totalStress * 100) / Math.max(1, intSqrt(comparisons * 10000))))
        : 0;
  }

  private signalStrengthMilli(id: string): number {
    const idx = this.registry.getIndex(id);
    if (idx < 0 || idx >= this.activePpm.length) return 0;
    const total = Math.min(PPM_SCALE, this.activePpm[idx] + this.reservoirPpm[idx]);
    if (total < 10_000) return 0;
    const def = this.registry.getByIndex(idx);
    if (!def) return 0;
    const normMilli = Math.floor(total / FIXED_SCALE);
    const fuzzy = evalFuzzyMembership(normMilli, ELEVATED_SIGNAL_CURVE);
    let signal = fuzzy > this.effectiveKineticMilli[idx] ? fuzzy : this.effectiveKineticMilli[idx];
    if (this.inhibitedFlags[idx]) {
      signal = Math.floor((signal * 450) / FIXED_SCALE);
    } else if (this.catalyzedFlags[idx]) {
      signal = Math.min(FIXED_SCALE, signal + 200);
    }
    return signal;
  }

  public computeModulation(): MetacognitiveModulationProfile {
    const n = this.registry.count;
    const fuzzyMemberships: Record<string, number> = Object.create(null);
    const activeTraces: RspActiveTraceSummary[] = [];

    for (let i = 0; i < n; i += 1) {
      const act = this.activePpm[i];
      const res = this.reservoirPpm[i];
      const total = Math.min(PPM_SCALE, act + res);
      if (total < 10_000) continue;
      const def = this.registry.getByIndex(i);
      if (!def) continue;
      const normMilli = Math.floor(total / FIXED_SCALE);
      const fuzzyMilli = evalFuzzyMembership(normMilli, ELEVATED_SIGNAL_CURVE);
      fuzzyMemberships[def.id] = fuzzyMilli;
      activeTraces.push({
        id: def.id,
        tag: def.tag,
        activePpm: act,
        reservoirPpm: res,
        totalPpm: total,
        kineticMilli: this.effectiveKineticMilli[i],
        fuzzyMilli,
        catalyzed: this.catalyzedFlags[i] === 1,
        inhibited: this.inhibitedFlags[i] === 1,
      });
    }

    activeTraces.sort(
      (a, b) => b.kineticMilli - a.kineticMilli || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

    const k = (id: string) => this.signalStrengthMilli(id);

    const stress = this.equilibriumStressMilli;
    const skep = k('skepticism');
    const conf = k('confidence');
    const load = k('cognitive_load');
    const comm = k('commitment');
    const urg = k('urgency');
    const expl = k('exploration');
    const nov = k('novelty');
    const rig = k('rigor');
    const vel = k('velocity');
    const riskAv = k('risk_aversion');
    const contra = k('contradicted');

    let recommendedBdiCommitment: BdiIntention['commitment'] = 'single_minded';
    if (stress >= 550 || load >= 500 || skep >= 550) {
      recommendedBdiCommitment = 'open_minded';
    } else if (comm >= 650 && conf >= 500 && stress < 300) {
      recommendedBdiCommitment = 'blind';
    }

    const directorTensionMilli = Math.min(
      FIXED_SCALE,
      Math.max(stress, Math.floor((urg * 700 + load * 500) / FIXED_SCALE)),
    );

    const mctsExplorationMilli = Math.max(
      600,
      Math.min(2400, 1414 + expl - urg + Math.floor(nov / 2)),
    );

    const mctsRecommendedDepth = Math.max(
      3,
      Math.min(12, 6 + Math.floor(rig / 250) - Math.floor(urg / 250)),
    );

    const shouldTriggerVerificationAudit = stress >= 450 || skep >= 500 || contra >= 350;
    const shouldSuppressLowPriorityTbd = urg >= 600 || load >= 650;
    const safetyCeilingMultiplierMilli = Math.max(
      500,
      Math.min(1250, FIXED_SCALE - Math.floor((riskAv + rig) / 4) + Math.floor(vel / 4)),
    );

    const domDef = this.dominantIdx >= 0 ? this.registry.getByIndex(this.dominantIdx) : undefined;

    return {
      tick: this.tick,
      hasActiveTraces: activeTraces.length > 0,
      dominantTag: domDef?.tag ?? '#Equilibrium',
      dominantKineticMilli: this.dominantIdx >= 0 ? this.effectiveKineticMilli[this.dominantIdx] : 0,
      equilibriumStressMilli: stress,
      fuzzyMemberships,
      recommendedBdiCommitment,
      directorTensionMilli,
      mctsExplorationMilli,
      mctsRecommendedDepth,
      shouldTriggerVerificationAudit,
      shouldSuppressLowPriorityTbd,
      safetyCeilingMultiplierMilli,
      activeTraces,
    };
  }
}

export function injectModulationIntoArena(
  arena: FactArena,
  entityId: number,
  mod: MetacognitiveModulationProfile,
): void {
  arena.setMilli(entityId, arena.symbols.internKey('rsp:stress'), mod.equilibriumStressMilli);
  arena.setMilli(entityId, arena.symbols.internKey('rsp:tension'), mod.directorTensionMilli);
  arena.setMilli(entityId, arena.symbols.internKey('rsp:exploration'), mod.mctsExplorationMilli);
  arena.setBool(
    entityId,
    arena.symbols.internKey('rsp:audit_needed'),
    mod.shouldTriggerVerificationAudit,
  );
  arena.setBool(
    entityId,
    arena.symbols.internKey('rsp:suppress_tbd'),
    mod.shouldSuppressLowPriorityTbd,
  );
  for (const t of mod.activeTraces.slice(0, 12)) {
    arena.setMilli(entityId, arena.symbols.internKey(`rsp_trace:${t.id}`), t.kineticMilli);
  }
}

/**
 * Allocates sparse CSR influence channels ONLY for actively seeded RSP tags
 * and diffuses them using each primitive's real `volatilityMilli`.
 */
export function diffuseActiveRspOverGraph(
  graph: CsrGraph,
  fieldSet: GraphInfluenceFieldSet,
  nodeSeedsByTag: Record<string, ReadonlyArray<{ nodeIdx: number; valueMilli: number }>>,
  registry: CognitiveOntologyRegistry,
  iterations = 6,
): Record<
  string,
  { iterationsRun: number; maxDeltaMilli: number; sinkMilli: number; retentionMilli: number; spreadMilli: number }
> {
  const report: Record<
    string,
    { iterationsRun: number; maxDeltaMilli: number; sinkMilli: number; retentionMilli: number; spreadMilli: number }
  > = Object.create(null);

  for (const rawTag of Object.keys(nodeSeedsByTag)) {
    const seeds = nodeSeedsByTag[rawTag];
    if (!seeds || seeds.length === 0) continue;
    const def = registry.getById(rawTag);
    const rawVol = def ? def.volatilityMilli : 150;
    const clampedVol = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(rawVol)));
    const retentionMilli = Math.max(50, Math.min(950, FIXED_SCALE - clampedVol));
    const spreadMilli = FIXED_SCALE - retentionMilli; // keep + send === 1000‰
    const channelName = `rsp:${def ? def.id : rawTag.replace(/^[#@]/, '').toLowerCase()}`;
    seedChannel(fieldSet, channelName, seeds, { clearFirst: true });
    const diffRes = diffuseChannel(graph, fieldSet, channelName, {
      retentionMilli,
      spreadMilli,
      iterations,
    });
    report[channelName] = {
      ...diffRes,
      retentionMilli,
      spreadMilli,
    };
  }

  return report;
}

export interface UnifiedAttentionRspParams {
  readonly ambientEnergyMilli: number;
  readonly activationEnergyMilli: number;
  readonly temperatureMilli: number;
  readonly dropThresholdMilli: number;
  readonly spreadMilli: number;
  readonly retentionMilli: number;
}

/**
 * Unifies Attention Engine Temperature & drop thresholds with RSP ambient & activation
 * energy in pure fixed-point milli math so attention and cognitive chemistry share one mechanism.
 */
export function unifyAttentionAndRspParameters(input: {
  readonly temperatureMilli?: number;
  readonly dropThresholdMilli?: number;
  readonly ambientEnergyMilli?: number;
  readonly activationEnergyMilli?: number;
  readonly overlayDeltaMilli?: number;
}): UnifiedAttentionRspParams {
  const baseTemp = input.temperatureMilli ?? input.ambientEnergyMilli ?? 650;
  const temperatureMilli = Math.max(100, Math.min(1500, Math.trunc(baseTemp)));
  const ambientEnergyMilli = Math.max(100, Math.min(1000, temperatureMilli));

  const baseActivation = input.activationEnergyMilli ?? input.dropThresholdMilli ?? 350;
  const delta = Math.max(-100, Math.min(100, Math.trunc(input.overlayDeltaMilli ?? 0)));
  const activationEnergyMilli = Math.max(50, Math.min(950, Math.trunc(baseActivation) + delta));
  const dropThresholdMilli = activationEnergyMilli;

  const spreadMilli = Math.max(100, Math.min(700, Math.trunc((ambientEnergyMilli * 600) / FIXED_SCALE)));
  const retentionMilli = Math.max(200, FIXED_SCALE - spreadMilli);

  return {
    ambientEnergyMilli,
    activationEnergyMilli,
    temperatureMilli,
    dropThresholdMilli,
    spreadMilli,
    retentionMilli,
  };
}
