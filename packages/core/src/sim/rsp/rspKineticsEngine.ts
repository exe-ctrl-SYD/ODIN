// @target: /packages/core/src/sim/rsp/rspKineticsEngine.ts [new file] | @lang: typescript | @theory: Non-Equilibrium Chemical Kinetics, Cognitive Dissonance Theory, Emergent Behavior Systems
// @intent: Evaluates multi-factor chemical kinetics, passive diffusion, and deterministic tick decay/leaching across RSP medium buffers.

import {
  RSPMediumState,
  RSPTrace,
  calculateEffectiveKineticEnergy,
  calculateEquilibriumStress,
  getSaturationTier,
  RSPSaturationTier,
} from './types';
import { RSP_ELEMENT_MAP, getRSPElement } from './elementCatalog';

export interface KineticEvaluationResult {
  activeDominantDrive: {
    tag: string;
    ppm: number;
    kineticScore: number;
    tier: RSPSaturationTier;
    explanation: string;
  };
  equilibriumStress: number;
  ambientSensorySubtext: string[];
  rankedTraces: Array<{
    tag: string;
    ppm: number;
    kineticScore: number;
    tier: RSPSaturationTier;
    isCatalyzed: boolean;
    isInhibited: boolean;
  }>;
}

export function evaluateMediumKinetics(state: RSPMediumState): KineticEvaluationResult {
  const allTraces = [...state.activeBuffer, ...state.coreReservoir];

  if (allTraces.length === 0) {
    return {
      activeDominantDrive: {
        tag: '#Equilibrium',
        ppm: 0,
        kineticScore: 0,
        tier: RSPSaturationTier.TRACE,
        explanation: 'Medium is in inert equilibrium.',
      },
      equilibriumStress: 0,
      ambientSensorySubtext: [],
      rankedTraces: [],
    };
  }

  const activeTagSet = new Set(allTraces.map((t) => t.tag));

  const ranked = allTraces.map((trace) => {
    const elemDef = getRSPElement(trace.tag) || getRSPElement(trace.elementId);
    const score = calculateEffectiveKineticEnergy(trace, allTraces, elemDef);
    const tier = getSaturationTier(trace.ppm);

    let isCatalyzed = false;
    let isInhibited = false;

    if (elemDef?.catalysts?.some((c) => activeTagSet.has(c))) {
      isCatalyzed = true;
    }
    if (elemDef?.inhibitors?.some((i) => activeTagSet.has(i))) {
      isInhibited = true;
    }

    return {
      tag: trace.tag,
      ppm: trace.ppm,
      kineticScore: score,
      tier,
      isCatalyzed,
      isInhibited,
      elemDef,
    };
  });

  ranked.sort((a, b) => b.kineticScore - a.kineticScore || a.tag.localeCompare(b.tag));

  const dominant = ranked[0];
  const equilibriumStress = calculateEquilibriumStress(allTraces, RSP_ELEMENT_MAP);

  let explanation = `Dominates with kinetic score of ${dominant.kineticScore.toFixed(3)} at ${dominant.tier} tier (${dominant.ppm.toLocaleString()} PPM).`;
  if (dominant.isCatalyzed) {
    explanation += ` Catalyzed by ambient triggers, drastically lowering activation barrier.`;
  }
  if (dominant.isInhibited) {
    explanation += ` Dampened by active inhibitors.`;
  }

  const sensorySet = new Set<string>();
  for (const item of ranked.slice(0, 3)) {
    if (item.elemDef?.sensoryDescriptors) {
      for (const desc of item.elemDef.sensoryDescriptors) {
        sensorySet.add(desc);
      }
    }
  }

  return {
    activeDominantDrive: {
      tag: dominant.tag,
      ppm: dominant.ppm,
      kineticScore: dominant.kineticScore,
      tier: dominant.tier,
      explanation,
    },
    equilibriumStress,
    ambientSensorySubtext: Array.from(sensorySet).slice(0, 5),
    rankedTraces: ranked.map((r) => ({
      tag: r.tag,
      ppm: r.ppm,
      kineticScore: r.kineticScore,
      tier: r.tier,
      isCatalyzed: r.isCatalyzed,
      isInhibited: r.isInhibited,
    })),
  };
}

export function diffuseTraces(
  source: RSPTrace[],
  target: RSPTrace[],
  diffusionCoefficient: number = 0.05,
  permeability: number = 0.5,
): { updatedSource: RSPTrace[]; updatedTarget: RSPTrace[] } {
  const targetMap = new Map<string, RSPTrace>();
  for (const t of target) {
    targetMap.set(t.tag, { ...t });
  }

  const updatedSource = source.map((srcTrace) => {
    if (srcTrace.ppm <= 1000) return { ...srcTrace };

    const transferPPM = Math.round(srcTrace.ppm * diffusionCoefficient * permeability);
    if (transferPPM <= 0) return { ...srcTrace };

    const existing = targetMap.get(srcTrace.tag);
    if (existing) {
      existing.ppm = Math.min(1000000, existing.ppm + transferPPM);
    } else {
      targetMap.set(srcTrace.tag, {
        elementId: srcTrace.elementId,
        tag: srcTrace.tag,
        ppm: transferPPM,
        volatility: srcTrace.volatility,
        binding: srcTrace.binding,
        valence: srcTrace.valence,
        polarity: srcTrace.polarity,
        activationEnergy: srcTrace.activationEnergy,
      });
    }

    return {
      ...srcTrace,
      ppm: Math.max(0, srcTrace.ppm - transferPPM),
    };
  });

  return {
    updatedSource,
    updatedTarget: Array.from(targetMap.values()),
  };
}

export interface RspStepResult {
  ticksElapsed: number;
  updatedBuffer: RSPTrace[];
  coreReservoir: RSPTrace[];
  kinetics: KineticEvaluationResult;
  logs: string[];
  summary: string;
}

/**
 * Deterministically advances an RSPMediumState by `ticks` cycles, decaying volatile
 * traces and leaching tenacious traces (binding >= 0.75) into the core reservoir.
 */
export function stepRspMedium(state: RSPMediumState, ticks: number): RspStepResult {
  const clampedTicks = Math.max(1, Math.min(100, Math.floor(ticks || 1)));
  const updatedBuffer: RSPTrace[] = [];
  const updatedCore: RSPTrace[] = state.coreReservoir.map((c) => ({ ...c }));
  const logs: string[] = [];

  for (const trace of state.activeBuffer) {
    const decayFactor = Math.pow(Math.max(0, 1 - trace.volatility), clampedTicks);
    const decayedPPM = Math.round(trace.ppm * decayFactor);

    if (trace.binding >= 0.75 && trace.ppm >= 100000) {
      const absorbedPPM = Math.round(trace.ppm * 0.08 * trace.binding * clampedTicks);
      const existingCore = updatedCore.find(
        (c) => c.tag.toLowerCase() === trace.tag.toLowerCase(),
      );
      if (existingCore) {
        existingCore.ppm = Math.min(1000000, existingCore.ppm + absorbedPPM);
      } else {
        updatedCore.push({
          ...trace,
          ppm: absorbedPPM,
          volatility: Math.max(0.01, trace.volatility * 0.2),
        });
      }
      logs.push(
        `Persistent trace ${trace.tag} bound ${absorbedPPM} PPM into long-term core reservoir.`,
      );
    }

    if (decayedPPM >= 1000) {
      updatedBuffer.push({ ...trace, ppm: decayedPPM });
    } else {
      logs.push(`Trace ${trace.tag} completely dispersed below threshold (<1k PPM).`);
    }
  }

  const kinetics = evaluateMediumKinetics({
    activeBuffer: updatedBuffer,
    coreReservoir: updatedCore,
    equilibriumStress: 0,
  });

  return {
    ticksElapsed: clampedTicks,
    updatedBuffer,
    coreReservoir: updatedCore,
    kinetics,
    logs,
    summary: `Cycle advanced by ${clampedTicks} tick(s). Buffer retained ${updatedBuffer.length} trace(s); Core reservoir contains ${updatedCore.length} baseline trait(s).`,
  };
}
