// @target: /packages/core/src/sim/rsp/types.ts [new file] | @lang: typescript | @theory: Chemical Kinetics, Non-Equilibrium Thermodynamics, Combinatorial Game Theory
// @intent: Defines the core data structures, physical trace mechanics, activation energies, and multi-factor kinetic equilibrium for the Resonance State Protocol.

export type RSPDomain =
  | 'CharacterDriver'
  | 'RelationalDynamic'
  | 'PlotMechanic'
  | 'RevelationType'
  | 'PowerStructure'
  | 'TemporalElement'
  | 'MoralTension'
  | 'SettingAtmosphere'
  | 'NarrativeDevice';

export type RSPElemenalFamily =
  | 'DenseMineral'
  | 'Volatile'
  | 'Solvent'
  | 'Binder'
  | 'Biotic'
  | 'Radiation';

export type RSPPolarity = '+' | '-' | '0' | '+/-';

export interface RSPElementDef {
  id: string;
  tag: string;
  name: string;
  domain: RSPDomain;
  family: RSPElemenalFamily;
  defaultVolatility: number;
  defaultBinding: number;
  valence: number;
  polarity: RSPPolarity;
  activationEnergy: number;
  catalysts?: string[];
  inhibitors?: string[];
  counterparts?: string[];
  sensoryDescriptors: string[];
}

export interface RSPTrace {
  elementId: string;
  tag: string;
  ppm: number;
  volatility: number;
  binding: number;
  valence: number;
  polarity: RSPPolarity;
  activationEnergy: number;
  boundWith?: string[];
  latent?: boolean;
}

export interface RSPMediumState {
  activeBuffer: RSPTrace[];
  coreReservoir: RSPTrace[];
  equilibriumStress: number;
  heatSinkPpm?: number;
  effectiveKineticLead?: {
    tag: string;
    kineticScore: number;
    reason: string;
  };
}

export enum RSPSaturationTier {
  TRACE = 'Trace',
  DILUTE = 'Dilute',
  CONCENTRATED = 'Concentrated',
  CRITICAL = 'Critical',
}

export function getSaturationTier(ppm: number): RSPSaturationTier {
  if (ppm >= 750000) return RSPSaturationTier.CRITICAL;
  if (ppm >= 250000) return RSPSaturationTier.CONCENTRATED;
  if (ppm >= 10000) return RSPSaturationTier.DILUTE;
  return RSPSaturationTier.TRACE;
}

export const RSP_CATALYST_EA_MULTIPLIER_MILLI = 200 as const;
export const RSP_INHIBITOR_EA_MULTIPLIER_MILLI = 2200 as const;

export function calculateEffectiveKineticEnergy(
  trace: RSPTrace,
  allActiveTraces: RSPTrace[],
  elementDef?: RSPElementDef,
): number {
  const normPPM = Math.min(1.0, Math.max(0, trace.ppm / 1000000));

  let currentActivationEnergyMilli = Math.max(0, Math.min(1000, Math.round(trace.activationEnergy * 1000)));
  const activeTags = new Set(allActiveTraces.map((t) => t.tag));

  if (elementDef?.catalysts) {
    for (const cat of elementDef.catalysts) {
      if (activeTags.has(cat)) {
        currentActivationEnergyMilli = Math.floor(
          (currentActivationEnergyMilli * RSP_CATALYST_EA_MULTIPLIER_MILLI) / 1000,
        );
      }
    }
  }

  if (elementDef?.inhibitors) {
    for (const inh of elementDef.inhibitors) {
      if (activeTags.has(inh)) {
        currentActivationEnergyMilli = Math.min(
          1000,
          Math.floor((currentActivationEnergyMilli * RSP_INHIBITOR_EA_MULTIPLIER_MILLI) / 1000),
        );
      }
    }
  }

  const currentActivationEnergy = currentActivationEnergyMilli / 1000;
  const tenacityWeight = 0.5 + trace.binding * 0.5;
  const kineticScore = normPPM * tenacityWeight * Math.max(0.05, 1.0 - currentActivationEnergy);
  return Number(kineticScore.toFixed(4));
}

export interface RspReactionComponent {
  tag: string;
  minPpm: number;
  consumedPpm: number;
}

export interface RspReactionProduct {
  tag: string;
  producedPpm: number;
  elementId?: string;
  volatility?: number;
  binding?: number;
}

export interface RspChemicalReactionRule {
  id: string;
  name: string;
  reactants: readonly RspReactionComponent[];
  products: readonly RspReactionProduct[];
  catalysts?: readonly string[];
  inhibitors?: readonly string[];
  activationEnergyMilli?: number;
  enthalpyDeltaMilli?: number;
  heatPpm?: number;
  description?: string;
}

export interface RspReactionEvent {
  ruleId: string;
  name: string;
  catalyzedBy: string[];
  inhibitedBy: string[];
  effectiveActivationMilli: number;
  consumed: Record<string, number>;
  produced: Record<string, number>;
  heatPpm: number;
  enthalpyDeltaMilli: number;
}

export function calculateEquilibriumStress(
  traces: RSPTrace[],
  definitions: Map<string, RSPElementDef>,
): number {
  if (traces.length < 2) return 0;

  let totalStress = 0;
  let comparisons = 0;

  for (let i = 0; i < traces.length; i++) {
    const tA = traces[i];
    const defA = definitions.get(tA.elementId);
    if (!defA || tA.ppm < 100000) continue;

    for (let j = i + 1; j < traces.length; j++) {
      const tB = traces[j];
      const defB = definitions.get(tB.elementId);
      if (!defB || tB.ppm < 100000) continue;

      comparisons++;

      const isDirectCounterpart =
        defA.counterparts?.includes(tB.tag) || defB.counterparts?.includes(tA.tag);
      const isPolarOpposite =
        (tA.polarity === '+' && tB.polarity === '-') ||
        (tA.polarity === '-' && tB.polarity === '+');

      if (isDirectCounterpart || isPolarOpposite) {
        const tensionMagnitude = (tA.ppm / 1000000) * (tB.ppm / 1000000);
        totalStress += tensionMagnitude * (isDirectCounterpart ? 1.5 : 1.0);
      }
    }
  }

  return Math.min(
    1.0,
    Number((comparisons > 0 ? totalStress / Math.sqrt(comparisons) : 0).toFixed(4)),
  );
}
