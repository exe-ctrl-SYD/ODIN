// @target: /packages/core/src/sim/rsp/rspKineticsEngine.ts [new file] | @lang: typescript | @theory: Non-Equilibrium Chemical Kinetics, Cognitive Dissonance Theory, Emergent Behavior Systems
// @intent: Evaluates multi-factor chemical kinetics, passive diffusion, and deterministic tick decay/leaching across RSP medium buffers.

import {
  RSPMediumState,
  RSPTrace,
  RSPSaturationTier,
  RSP_CATALYST_EA_MULTIPLIER_MILLI,
  RSP_INHIBITOR_EA_MULTIPLIER_MILLI,
  calculateEffectiveKineticEnergy,
  calculateEquilibriumStress,
  getSaturationTier,
  type RspChemicalReactionRule,
  type RspReactionEvent,
} from './types';
import { compareCodeUnit } from '../../kernel/fixedMath';
import {
  evaluateBehavioralControlStep,
  type BehavioralControlStepInput,
  type BehavioralControlStepResult,
  type DualControlState,
} from '../../cognition/behavioralControl';
import { RSP_ELEMENT_MAP, getRSPElement } from './elementCatalog';

function hasOwnRsp(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function normRspTagKey(tag: string): string {
  const t = tag.trim().toLowerCase();
  return t.startsWith('#') ? t : `#${t}`;
}

function displayRspTag(tag: string): string {
  const t = tag.trim();
  return t.startsWith('#') ? t : `#${t}`;
}

export const DEFAULT_RSP_CHEMICAL_REACTIONS: readonly RspChemicalReactionRule[] = [
  {
    id: 'rx_curiosity_clue_insight',
    name: 'Analytical Synthesis',
    reactants: [
      { tag: '#Curiosity', minPpm: 150000, consumedPpm: 70000 },
      { tag: '#Clue', minPpm: 120000, consumedPpm: 80000 },
    ],
    products: [
      { tag: '#Insight', producedPpm: 140000, elementId: 'insight', volatility: 0.04, binding: 0.85 },
    ],
    catalysts: ['#Focus', '#Observation', '#Wonder'],
    inhibitors: ['#Fatigue', '#Panic', '#Confusion'],
    activationEnergyMilli: 450,
    enthalpyDeltaMilli: -40,
    heatPpm: 10000,
    description: 'Combines inquiry with evidence into durable #Insight.',
  },
  {
    id: 'rx_pride_disgrace_wrath',
    name: 'Humiliation Ignition',
    reactants: [
      { tag: '#Pride', minPpm: 150000, consumedPpm: 90000 },
      { tag: '#Disgrace', minPpm: 120000, consumedPpm: 90000 },
    ],
    products: [
      { tag: '#Wrath', producedPpm: 150000, elementId: 'wrath', volatility: 0.14, binding: 0.65 },
    ],
    catalysts: ['#Mockery', '#Betrayal'],
    inhibitors: ['#Humility', '#Restraint', '#Absolution'],
    activationEnergyMilli: 420,
    enthalpyDeltaMilli: 180,
    heatPpm: 30000,
    description: 'Wounded status precipitates exothermic #Wrath.',
  },
  {
    id: 'rx_fear_isolation_paranoia',
    name: 'Isolation Escalation',
    reactants: [
      { tag: '#Fear', minPpm: 150000, consumedPpm: 80000 },
      { tag: '#Isolation', minPpm: 120000, consumedPpm: 70000 },
    ],
    products: [
      { tag: '#Paranoia', producedPpm: 130000, elementId: 'paranoia', volatility: 0.09, binding: 0.78 },
    ],
    catalysts: ['#Whisper', '#Secret'],
    inhibitors: ['#Trust', '#Safety', '#Fellowship'],
    activationEnergyMilli: 430,
    enthalpyDeltaMilli: 140,
    heatPpm: 20000,
    description: 'Sustained threat without allies crystallizes into #Paranoia.',
  },
  {
    id: 'rx_guilt_evidence_confession',
    name: 'Conscience Breakdown',
    reactants: [
      { tag: '#Guilt', minPpm: 180000, consumedPpm: 100000 },
      { tag: '#Evidence', minPpm: 120000, consumedPpm: 70000 },
    ],
    products: [
      { tag: '#Confession', producedPpm: 145000, elementId: 'confession', volatility: 0.12, binding: 0.6 },
    ],
    catalysts: ['#Witness', '#Empathy'],
    inhibitors: ['#Denial', '#Deception', '#Arrogance'],
    activationEnergyMilli: 480,
    enthalpyDeltaMilli: -90,
    heatPpm: 25000,
    description: 'Confronting internal #Guilt with #Evidence vents stress as #Confession.',
  },
  {
    id: 'rx_trust_betrayal_vengeance',
    name: 'Broken Oath Reaction',
    reactants: [
      { tag: '#Trust', minPpm: 120000, consumedPpm: 110000 },
      { tag: '#Betrayal', minPpm: 150000, consumedPpm: 90000 },
    ],
    products: [
      { tag: '#Vengeance', producedPpm: 175000, elementId: 'vengeance', volatility: 0.05, binding: 0.9 },
    ],
    catalysts: ['#Obsession', '#Grief'],
    inhibitors: ['#Forgiveness', '#Prudence'],
    activationEnergyMilli: 440,
    enthalpyDeltaMilli: 210,
    heatPpm: 25000,
    description: 'Shattered bond converts #Trust into bound #Vengeance.',
  },
  {
    id: 'rx_chaos_structure_synthesis',
    name: 'Order-Chaos Crystallization',
    reactants: [
      { tag: '#Chaos', minPpm: 150000, consumedPpm: 90000 },
      { tag: '#Structure', minPpm: 150000, consumedPpm: 80000 },
    ],
    products: [
      { tag: '#Synthesis', producedPpm: 150000, elementId: 'synthesis', volatility: 0.05, binding: 0.85 },
    ],
    catalysts: ['#Curiosity', '#Insight'],
    inhibitors: ['#Dogma', '#Panic'],
    activationEnergyMilli: 470,
    enthalpyDeltaMilli: -60,
    heatPpm: 20000,
    description: 'Balances entropy against constraint into #Synthesis.',
  },
];

export interface ChemicalReactionEvalResult {
  updatedBuffer: RSPTrace[];
  coreReservoir: RSPTrace[];
  firedReactions: RspReactionEvent[];
  enthalpyStressDelta: number;
  heatSinkPpm: number;
  logs: string[];
}

export function evaluateChemicalReactions(
  state: RSPMediumState,
  options: {
    reactions?: readonly RspChemicalReactionRule[];
    ambientEnergyMilli?: number;
    allowUnbalanced?: boolean;
  } = {},
): ChemicalReactionEvalResult {
  const rules = options.reactions ?? DEFAULT_RSP_CHEMICAL_REACTIONS;
  const ambientEnergyMilli = Math.max(0, Math.min(1000, Math.trunc(options.ambientEnergyMilli ?? 650)));

  const updatedBuffer: RSPTrace[] = state.activeBuffer.map((t) => ({ ...t }));
  const coreReservoir: RSPTrace[] = state.coreReservoir.map((t) => ({ ...t }));
  const byTag: Record<string, RSPTrace> = Object.create(null);

  for (const t of updatedBuffer) {
    byTag[normRspTagKey(t.tag)] = t;
  }
  const coreByTag: Record<string, RSPTrace> = Object.create(null);
  for (const t of coreReservoir) {
    coreByTag[normRspTagKey(t.tag)] = t;
  }

  const getPpm = (lowKey: string): number => {
    const b = hasOwnRsp(byTag, lowKey) ? byTag[lowKey].ppm : 0;
    const c = hasOwnRsp(coreByTag, lowKey) ? coreByTag[lowKey].ppm : 0;
    return Math.max(b, c);
  };
  const getCombinedPpm = (lowKey: string): number => {
    const b = hasOwnRsp(byTag, lowKey) ? byTag[lowKey].ppm : 0;
    const c = hasOwnRsp(coreByTag, lowKey) ? coreByTag[lowKey].ppm : 0;
    return b + c;
  };

  const firedReactions: RspReactionEvent[] = [];
  const logs: string[] = [];
  let enthalpyStressDelta = 0;
  let heatSinkPpm = Math.max(0, Math.trunc(state.heatSinkPpm ?? 0));

  for (const rule of rules) {
    const reactantsMet = rule.reactants.every((r) => {
      const k = normRspTagKey(r.tag);
      return getPpm(k) >= r.minPpm && getCombinedPpm(k) >= Math.max(0, Math.trunc(r.consumedPpm));
    });
    if (!reactantsMet) continue;

    const catalyzedBy: string[] = [];
    for (const cTag of rule.catalysts ?? []) {
      const k = normRspTagKey(cTag);
      if (getPpm(k) >= 25000) catalyzedBy.push(displayRspTag(cTag));
    }

    const inhibitedBy: string[] = [];
    for (const iTag of rule.inhibitors ?? []) {
      const k = normRspTagKey(iTag);
      if (getPpm(k) >= 25000) inhibitedBy.push(displayRspTag(iTag));
    }

    const baseActivation = Math.max(0, Math.min(1000, Math.trunc(rule.activationEnergyMilli ?? 500)));
    let effectiveActivationMilli = baseActivation;
    if (catalyzedBy.length > 0) {
      effectiveActivationMilli = Math.floor(
        (effectiveActivationMilli * RSP_CATALYST_EA_MULTIPLIER_MILLI) / 1000,
      );
    }
    if (inhibitedBy.length > 0) {
      effectiveActivationMilli = Math.min(
        1000,
        Math.floor((effectiveActivationMilli * RSP_INHIBITOR_EA_MULTIPLIER_MILLI) / 1000),
      );
    }

    if (effectiveActivationMilli > ambientEnergyMilli) {
      logs.push(
        `Reaction ${rule.name} suppressed (Ea=${effectiveActivationMilli} > ambient=${ambientEnergyMilli}).`,
      );
      continue;
    }

    const consumed: Record<string, number> = Object.create(null);
    let consumedSum = 0;
    for (const r of rule.reactants) {
      const k = normRspTagKey(r.tag);
      const disp = displayRspTag(r.tag);
      let remainingConsume = Math.max(0, Math.trunc(r.consumedPpm));
      let takenTotal = 0;
      if (hasOwnRsp(byTag, k)) {
        const take = Math.min(byTag[k].ppm, remainingConsume);
        byTag[k].ppm -= take;
        remainingConsume -= take;
        takenTotal += take;
      }
      if (remainingConsume > 0 && hasOwnRsp(coreByTag, k)) {
        const take = Math.min(coreByTag[k].ppm, remainingConsume);
        coreByTag[k].ppm -= take;
        takenTotal += take;
      }
      consumed[disp] = takenTotal;
      consumedSum += takenTotal;
    }

    const declaredHeat = Math.max(0, Math.trunc(rule.heatPpm ?? 0));
    let productBudget = options.allowUnbalanced
      ? Number.MAX_SAFE_INTEGER
      : Math.max(0, consumedSum - declaredHeat);
    let producedAddedSum = 0;
    const produced: Record<string, number> = Object.create(null);
    for (const p of rule.products) {
      const k = normRspTagKey(p.tag);
      const disp = displayRspTag(p.tag);
      const reqPpm = Math.max(0, Math.trunc(p.producedPpm));
      const allowedPpm = Math.min(reqPpm, productBudget);
      let addedPpm = 0;
      if (hasOwnRsp(byTag, k)) {
        const room = Math.max(0, 1000000 - byTag[k].ppm);
        addedPpm = Math.min(room, allowedPpm);
        byTag[k].ppm += addedPpm;
      } else {
        addedPpm = Math.min(1000000, allowedPpm);
        const catalogDef = getRSPElement(disp) || (p.elementId ? getRSPElement(p.elementId) : undefined);
        const createdTrace: RSPTrace = {
          elementId: catalogDef?.id ?? p.elementId ?? k.slice(1),
          tag: catalogDef?.tag ?? disp,
          ppm: addedPpm,
          volatility: p.volatility ?? catalogDef?.defaultVolatility ?? 0.06,
          binding: p.binding ?? catalogDef?.defaultBinding ?? 0.72,
          valence: catalogDef?.valence ?? 3,
          polarity: catalogDef?.polarity ?? '+',
          activationEnergy: catalogDef?.activationEnergy ?? 0.45,
        };
        updatedBuffer.push(createdTrace);
        byTag[k] = createdTrace;
      }
      produced[disp] = addedPpm;
      producedAddedSum += addedPpm;
      if (!options.allowUnbalanced) {
        productBudget = Math.max(0, productBudget - addedPpm);
      }
    }

    const eventHeatPpm = consumedSum - producedAddedSum;
    heatSinkPpm += eventHeatPpm;
    const delta = Math.trunc(rule.enthalpyDeltaMilli ?? 0);
    enthalpyStressDelta += delta;
    firedReactions.push({
      ruleId: rule.id,
      name: rule.name,
      catalyzedBy,
      inhibitedBy,
      effectiveActivationMilli,
      consumed,
      produced,
      heatPpm: eventHeatPpm,
      enthalpyDeltaMilli: delta,
    });
    logs.push(`RSP reaction ${rule.name} fired (Ea=${effectiveActivationMilli}, dH=${delta}, heat=${eventHeatPpm}).`);
  }

  return {
    updatedBuffer: updatedBuffer.filter((t) => t.ppm > 0),
    coreReservoir: coreReservoir.filter((t) => t.ppm > 0),
    firedReactions,
    enthalpyStressDelta,
    heatSinkPpm,
    logs,
  };
}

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
  behavioralDecision?: BehavioralControlStepResult;
}

export function evaluateMediumKinetics(
  state: RSPMediumState,
  options?: {
    behavioralControl?: DualControlState;
    behavioralInput?: BehavioralControlStepInput;
  },
): KineticEvaluationResult {
  const clampEvalPpm = (raw: number): number => {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
    return Math.max(0, Math.min(1_000_000, Math.trunc(raw)));
  };
  // Merge activeBuffer + coreReservoir by normalized tag so leached tags are never double-counted.
  const mergedByKey: Record<string, RSPTrace> = Object.create(null);
  const mergeList = (list: readonly RSPTrace[]): void => {
    for (const trace of list) {
      const key = normRspTagKey(trace.tag);
      const safePpm = clampEvalPpm(trace.ppm);
      if (hasOwnRsp(mergedByKey, key)) {
        const existing = mergedByKey[key];
        existing.ppm = Math.min(1_000_000, existing.ppm + safePpm);
      } else {
        mergedByKey[key] = { ...trace, ppm: safePpm };
      }
    }
  };
  mergeList(state.activeBuffer);
  mergeList(state.coreReservoir);
  const allTraces: RSPTrace[] = Object.values(mergedByKey);

  const behavioralDecision = options?.behavioralControl
    ? evaluateBehavioralControlStep(options.behavioralControl, options.behavioralInput)
    : undefined;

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
      ...(behavioralDecision ? { behavioralDecision } : {}),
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

  ranked.sort((a, b) => b.kineticScore - a.kineticScore || compareCodeUnit(a.tag, b.tag));

  const dominant = ranked[0];
  const equilibriumStress = calculateEquilibriumStress(allTraces, RSP_ELEMENT_MAP);

  let explanation = `Dominates with kinetic score of ${dominant.kineticScore.toFixed(3)} at ${dominant.tier} tier (${dominant.ppm} PPM).`;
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
    ...(behavioralDecision ? { behavioralDecision } : {}),
  };
}

export function diffuseTraces(
  source: RSPTrace[],
  target: RSPTrace[],
  diffusionCoefficient: number = 0.05,
  permeability: number = 0.5,
): { updatedSource: RSPTrace[]; updatedTarget: RSPTrace[]; overflowSinkPpm: number } {
  const targetMap = new Map<string, RSPTrace>();
  for (const t of target) {
    targetMap.set(normRspTagKey(t.tag), { ...t });
  }

  let overflowSinkPpm = 0;

  const updatedSource = source.map((srcTrace) => {
    if (srcTrace.ppm <= 1000) return { ...srcTrace };

    const transferPPM = Math.min(
      srcTrace.ppm,
      Math.max(0, Math.round(srcTrace.ppm * diffusionCoefficient * permeability)),
    );
    if (transferPPM <= 0) return { ...srcTrace };

    const normKey = normRspTagKey(srcTrace.tag);
    const existing = targetMap.get(normKey);
    if (existing) {
      const room = Math.max(0, 1_000_000 - existing.ppm);
      const accepted = Math.min(room, transferPPM);
      existing.ppm += accepted;
      overflowSinkPpm += transferPPM - accepted;
    } else {
      const accepted = Math.min(1_000_000, transferPPM);
      overflowSinkPpm += transferPPM - accepted;
      targetMap.set(normKey, {
        elementId: srcTrace.elementId,
        tag: srcTrace.tag,
        ppm: accepted,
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
    overflowSinkPpm,
  };
}

export interface RspStepResult {
  ticksElapsed: number;
  updatedBuffer: RSPTrace[];
  coreReservoir: RSPTrace[];
  heatSinkPpm: number;
  kinetics: KineticEvaluationResult;
  firedReactions?: RspReactionEvent[];
  enthalpyStressDelta?: number;
  logs: string[];
  summary: string;
  behavioralDecision?: BehavioralControlStepResult;
}

export interface RspStepOptions {
  enableChemistry?: boolean;
  reactions?: readonly RspChemicalReactionRule[];
  ambientEnergyMilli?: number;
  allowUnbalanced?: boolean;
  behavioralControl?: DualControlState;
  behavioralInput?: BehavioralControlStepInput;
}

/**
 * Deterministically advances an RSPMediumState by `ticks` cycles, decaying volatile
 * traces, optionally evaluating chemical reactions, and leaching tenacious traces into the core reservoir
 * with zero-drift integer mass conservation across buffer + reservoir + heatSinkPpm.
 *
 * @wiring Wired live into Observatory `POST /api/huginn/infuse` (Phase 2 Task 2.5).
 */
export function stepRspMedium(
  state: RSPMediumState,
  ticks: number,
  options?: RspStepOptions,
): RspStepResult {
  const clampedTicks = Math.max(1, Math.min(100, Math.floor(ticks || 1)));
  let workingBuffer = state.activeBuffer.map((t) => ({ ...t }));
  let updatedCore: RSPTrace[] = state.coreReservoir.map((c) => ({ ...c }));
  let heatSinkPpm = Math.max(0, Math.trunc(state.heatSinkPpm ?? 0));
  const logs: string[] = [];
  const firedReactions: RspReactionEvent[] = [];
  let enthalpyStressDelta = 0;

  if (options?.enableChemistry || options?.reactions) {
    const rxRes = evaluateChemicalReactions(
      {
        activeBuffer: workingBuffer,
        coreReservoir: updatedCore,
        equilibriumStress: state.equilibriumStress,
        heatSinkPpm,
      },
      {
        ...(options.reactions ? { reactions: options.reactions } : {}),
        ...(options.ambientEnergyMilli !== undefined
          ? { ambientEnergyMilli: options.ambientEnergyMilli }
          : {}),
        ...(options.allowUnbalanced ? { allowUnbalanced: options.allowUnbalanced } : {}),
      },
    );
    workingBuffer = rxRes.updatedBuffer;
    updatedCore = rxRes.coreReservoir;
    heatSinkPpm = rxRes.heatSinkPpm;
    firedReactions.push(...rxRes.firedReactions);
    enthalpyStressDelta += rxRes.enthalpyStressDelta;
    logs.push(...rxRes.logs);
  }

  for (let tickIdx = 0; tickIdx < clampedTicks; tickIdx += 1) {
    const nextBuffer: RSPTrace[] = [];
    for (const trace of workingBuffer) {
      const act = Math.max(0, Math.trunc(trace.ppm));
      if (act <= 0) continue;
      const bindingMilli = Math.max(0, Math.min(1000, Math.round(trace.binding * 1000)));
      const volMilli = Math.max(0, Math.min(1000, Math.round(trace.volatility * 1000)));
      let afterLeach = act;

      if (bindingMilli >= 750 && act >= 100000) {
        const rawAbsorbed = Math.floor((act * 80 * bindingMilli) / 1000000);
        const existingCore = updatedCore.find(
          (c) => c.tag.toLowerCase() === trace.tag.toLowerCase(),
        );
        const room = existingCore ? Math.max(0, 1000000 - existingCore.ppm) : 1000000;
        const absorbedPPM = Math.min(act, Math.min(rawAbsorbed, room));
        if (absorbedPPM > 0) {
          afterLeach = act - absorbedPPM;
          if (existingCore) {
            existingCore.ppm += absorbedPPM;
          } else {
            updatedCore.push({
              ...trace,
              ppm: absorbedPPM,
              volatility: Math.max(0.01, trace.volatility * 0.2),
            });
          }
          if (tickIdx === 0) {
            logs.push(
              `Persistent trace ${trace.tag} bound ${absorbedPPM} PPM into long-term core reservoir.`,
            );
          }
        }
      }

      const retainedPPM = Math.floor((afterLeach * (1000 - volMilli)) / 1000);
      const nextActivePPM = retainedPPM >= 1000 ? retainedPPM : 0;
      heatSinkPpm += afterLeach - nextActivePPM;

      if (nextActivePPM >= 1000) {
        nextBuffer.push({ ...trace, ppm: nextActivePPM });
      } else {
        logs.push(`Trace ${trace.tag} completely dispersed below threshold (<1k PPM).`);
      }
    }
    workingBuffer = nextBuffer;
  }
  const updatedBuffer = workingBuffer;

  const baseKinetics = evaluateMediumKinetics(
    {
      activeBuffer: updatedBuffer,
      coreReservoir: updatedCore,
      equilibriumStress: 0,
    },
    options?.behavioralControl
      ? {
          behavioralControl: options.behavioralControl,
          behavioralInput: options.behavioralInput,
        }
      : undefined,
  );
  const adjustedStress = Number(
    Math.max(
      0,
      Math.min(1.0, baseKinetics.equilibriumStress + enthalpyStressDelta / 1000),
    ).toFixed(4),
  );
  const kinetics: KineticEvaluationResult = {
    ...baseKinetics,
    equilibriumStress: adjustedStress,
  };

  return {
    ticksElapsed: clampedTicks,
    updatedBuffer,
    coreReservoir: updatedCore,
    heatSinkPpm,
    kinetics,
    ...(baseKinetics.behavioralDecision ? { behavioralDecision: baseKinetics.behavioralDecision } : {}),
    ...(options?.enableChemistry || options?.reactions
      ? { firedReactions, enthalpyStressDelta }
      : {}),
    logs,
    summary: `Cycle advanced by ${clampedTicks} tick(s). Buffer retained ${updatedBuffer.length} trace(s); Core reservoir contains ${updatedCore.length} baseline trait(s).`,
  };
}
