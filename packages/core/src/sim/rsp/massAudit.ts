// @target: /packages/core/src/sim/rsp/massAudit.ts [new file] | @lang: typescript | @theory: Conservation Laws & Non-Equilibrium Stoichiometry
// @intent: Two-way RSP mass-balance auditor verifying every chemical reaction rule balances (used = produced + heat), keep + send = 1000 permille across spreading, and 20-seed simulations incur 0 ppm drift with identical replay.

import { FIXED_SCALE } from '../../kernel/fixedMath';
import { CognitiveOntologyRegistry } from '../../cognition/cognitiveOntology';
import {
  buildCsrFromEdgeList,
  createInfluenceFieldSet,
  getChannelSinkMilli,
} from '../../cognition/graphInfluence';
import {
  MetacognitiveRspEngine,
  diffuseActiveRspOverGraph,
} from '../../cognition/metacognitiveRsp';
import { openStream } from '../../rng/stream';
import { DEFAULT_RSP_CHEMICAL_REACTIONS, diffuseTraces, stepRspMedium } from './rspKineticsEngine';
import type { RSPMediumState, RSPTrace, RspChemicalReactionRule } from './types';

export interface RspReactionAuditLine {
  readonly ruleId: string;
  readonly name: string;
  readonly usedPpm: number;
  readonly producedPpm: number;
  readonly heatPpm: number;
  readonly netLeakPpm: number;
  readonly minCoversConsumed: boolean;
  readonly balanced: boolean;
  readonly line: string;
}

export interface RspMassSeedReport {
  readonly seed: string;
  readonly engineInitialPpm: number;
  readonly engineFinalPpm: number;
  readonly engineDriftPpm: number;
  readonly mediumInitialPpm: number;
  readonly mediumFinalPpm: number;
  readonly mediumDriftPpm: number;
  readonly spreadInitialMilli: number;
  readonly spreadFinalMilli: number;
  readonly spreadDriftMilli: number;
  readonly keepPlusSend1000: boolean;
  readonly replaySignature: string;
}

export interface RspMassAuditReport {
  readonly ruleAudits: readonly RspReactionAuditLine[];
  readonly allRulesBalanced: boolean;
  readonly seedCount: number;
  readonly seedReports: readonly RspMassSeedReport[];
  readonly minDriftPpm: number;
  readonly maxDriftPpm: number;
  readonly maxAbsDriftPpm: number;
  readonly minSpreadDriftMilli: number;
  readonly maxSpreadDriftMilli: number;
  readonly maxAbsSpreadDriftMilli: number;
  readonly keepPlusSendAll1000: boolean;
  readonly replayIdentical: boolean;
  readonly passed: boolean;
}

export function auditReactionRulesStoichiometry(
  rules: readonly RspChemicalReactionRule[] = DEFAULT_RSP_CHEMICAL_REACTIONS,
): RspReactionAuditLine[] {
  return rules.map((rule) => {
    const usedPpm = rule.reactants.reduce((acc, r) => acc + Math.max(0, Math.trunc(r.consumedPpm)), 0);
    const producedPpm = rule.products.reduce((acc, p) => acc + Math.max(0, Math.trunc(p.producedPpm)), 0);
    const heatPpm = Math.max(0, Math.trunc(rule.heatPpm ?? 0));
    const netLeakPpm = (producedPpm + heatPpm) - usedPpm;
    const minCoversConsumed = rule.reactants.every((r) => r.minPpm >= r.consumedPpm);
    const balanced = netLeakPpm === 0 && minCoversConsumed;
    const sign = netLeakPpm > 0 ? `+${netLeakPpm}` : String(netLeakPpm);
    const line = balanced
      ? `${rule.id} (${rule.name}): BALANCED (used=${usedPpm}, produced=${producedPpm}, heat=${heatPpm})`
      : `${rule.id} (${rule.name}): LEAKS ${sign} (used=${usedPpm}, produced=${producedPpm}, heat=${heatPpm}, minOk=${minCoversConsumed})`;
    return {
      ruleId: rule.id,
      name: rule.name,
      usedPpm,
      producedPpm,
      heatPpm,
      netLeakPpm,
      minCoversConsumed,
      balanced,
      line,
    };
  });
}

function sumTraces(list: readonly RSPTrace[]): number {
  let s = 0;
  for (const t of list) s += Math.max(0, Math.trunc(t.ppm));
  return s;
}

function runSingleMassAuditSeed(
  seed: string,
  rules: readonly RspChemicalReactionRule[],
): RspMassSeedReport {
  const stream = openStream(seed, 'rsp-mass-audit', 'audit');
  const reg = new CognitiveOntologyRegistry();
  // Ensure a high-volatility (> 600) primitive exists so spread conservation at volatility >= 900 is audited directly
  reg.registerPrimitive({
    id: 'volatilespark',
    tag: '#VolatileSpark',
    label: 'Volatile Spark',
    family: 'epistemic',
    volatilityMilli: 900,
    bindingMilli: 200,
    polarity: '+',
    activationEnergyMilli: 250,
    catalysts: [],
    inhibitors: [],
    counterparts: [],
    conflicts: [],
    requires: [],
    implies: [],
    description: 'High-volatility probe primitive for RSP spread conservation audit.',
  });

  // 1. MetacognitiveRspEngine multi-element active + reservoir + heatSink conservation
  const rsp = new MetacognitiveRspEngine(reg);
  const candidateTags = ['#Confidence', '#Skepticism', '#Urgency', '#Contradicted', '#Verified', '#VolatileSpark'];
  let engineInitialPpm = 0;
  for (const tag of candidateTags) {
    const amt = 120_000 + stream.int(180_000);
    rsp.stimulate(tag, amt);
    engineInitialPpm += amt;
  }
  const steps = 1 + stream.int(12);
  rsp.step(steps);
  const engineMass = rsp.getSystemMassPpm();
  const engineFinalPpm = engineMass.totalPpm;
  const engineDriftPpm = engineFinalPpm - engineInitialPpm;

  // 2. stepRspMedium with chemical reactions + leaching + decay
  const initialBuffer: RSPTrace[] = [
    { elementId: 'curiosity', tag: '#Curiosity', ppm: 260_000 + stream.int(80_000), volatility: 0.08, binding: 0.85, valence: 2, polarity: '+', activationEnergy: 0.35 },
    { elementId: 'clue', tag: '#Clue', ppm: 220_000 + stream.int(80_000), volatility: 0.12, binding: 0.78, valence: 2, polarity: '+', activationEnergy: 0.4 },
    { elementId: 'focus', tag: '#Focus', ppm: 80_000 + stream.int(40_000), volatility: 0.15, binding: 0.4, valence: 1, polarity: '+', activationEnergy: 0.2 },
    { elementId: 'pride', tag: '#Pride', ppm: 240_000 + stream.int(80_000), volatility: 0.1, binding: 0.8, valence: 2, polarity: '+', activationEnergy: 0.4 },
    { elementId: 'disgrace', tag: '#Disgrace', ppm: 220_000 + stream.int(80_000), volatility: 0.14, binding: 0.65, valence: 2, polarity: '-', activationEnergy: 0.4 },
  ];
  const mediumInitialPpm = sumTraces(initialBuffer);
  const medState: RSPMediumState = {
    activeBuffer: initialBuffer,
    coreReservoir: [],
    equilibriumStress: 0.2,
    heatSinkPpm: 0,
  };
  const medTicks = 1 + stream.int(6);
  const medRes = stepRspMedium(medState, medTicks, {
    enableChemistry: true,
    reactions: rules,
    ambientEnergyMilli: 650 + stream.int(200),
  });
  const mediumFinalPpm =
    sumTraces(medRes.updatedBuffer) + sumTraces(medRes.coreReservoir) + medRes.heatSinkPpm;
  const diffSrc: RSPTrace[] = [
    { elementId: 'curiosity', tag: '#Curiosity', ppm: 300_000 + stream.int(500_000), volatility: 0.08, binding: 0.85, valence: 2, polarity: '+', activationEnergy: 0.35 },
  ];
  const diffDst: RSPTrace[] = [
    { elementId: 'curiosity', tag: '#Curiosity', ppm: 900_000 + stream.int(100_000), volatility: 0.08, binding: 0.85, valence: 2, polarity: '+', activationEnergy: 0.35 },
  ];
  const diffInit = sumTraces(diffSrc) + sumTraces(diffDst);
  const diffOut = diffuseTraces(diffSrc, diffDst, 0.5, 1.0);
  const diffFinal = sumTraces(diffOut.updatedSource) + sumTraces(diffOut.updatedTarget) + diffOut.overflowSinkPpm;
  const mediumDriftPpm = (mediumFinalPpm - mediumInitialPpm) + (diffFinal - diffInit);

  // 3. diffuseActiveRspOverGraph across a CSR graph (with cycles + dead-end sink + volatility=900)
  const nodeCount = 6;
  const srcs = new Int32Array([0, 0, 1, 2, 3, 4]);
  const dsts = new Int32Array([1, 2, 3, 4, 0, 3]);
  const wts = new Int32Array([300 + stream.int(400), 150 + stream.int(250), 500, 700, 400, 250]);
  const csr = buildCsrFromEdgeList(nodeCount, srcs, dsts, wts);
  const fields = createInfluenceFieldSet(nodeCount);
  const seedVal0 = 400 + stream.int(600);
  const seedVal4 = 200 + stream.int(400);
  const spreadInitialMilli = seedVal0 + seedVal4;
  const diffRep = diffuseActiveRspOverGraph(
    csr,
    fields,
    {
      '#VolatileSpark': [
        { nodeIdx: 0, valueMilli: seedVal0 },
        { nodeIdx: 4, valueMilli: seedVal4 },
      ],
    },
    reg,
    1 + stream.int(8),
  );
  const chName = 'rsp:volatilespark';
  const chEntry = diffRep[chName];
  const chBuf = fields.channels.get(chName);
  let chSum = 0;
  if (chBuf) {
    for (let i = 0; i < chBuf.length; i += 1) chSum += chBuf[i];
  }
  const spreadFinalMilli = chSum + getChannelSinkMilli(fields, chName);
  const spreadDriftMilli = spreadFinalMilli - spreadInitialMilli;
  const keepPlusSend1000 =
    Boolean(chEntry) && chEntry.retentionMilli + chEntry.spreadMilli === FIXED_SCALE;

  const replaySignature = `${engineMass.activePpm}:${engineMass.reservoirPpm}:${engineMass.heatSinkPpm}|${sumTraces(medRes.updatedBuffer)}:${sumTraces(medRes.coreReservoir)}:${medRes.heatSinkPpm}|${chSum}:${getChannelSinkMilli(fields, chName)}`;
  return {
    seed,
    engineInitialPpm,
    engineFinalPpm,
    engineDriftPpm,
    mediumInitialPpm,
    mediumFinalPpm,
    mediumDriftPpm,
    spreadInitialMilli,
    spreadFinalMilli,
    spreadDriftMilli,
    keepPlusSend1000,
    replaySignature,
  };
}

/**
 * Runs Soleil's two-way RSP Mass Audit checking reaction stoichiometry, live leaching/decay,
 * keep + send = 1000‰ spreading at all volatilities (including 900), and 20-seed replay parity.
 */
export function auditRspMassBalance(options: {
  seedCount?: number;
  rules?: readonly RspChemicalReactionRule[];
} = {}): RspMassAuditReport {
  const seedCount = Math.max(1, Math.min(100, Math.trunc(options.seedCount ?? 20)));
  const rules = options.rules ?? DEFAULT_RSP_CHEMICAL_REACTIONS;
  const ruleAudits = auditReactionRulesStoichiometry(rules);
  const allRulesBalanced = ruleAudits.every((r) => r.balanced);

  const seedReports: RspMassSeedReport[] = [];
  let minDriftPpm = 0;
  let maxDriftPpm = 0;
  let minSpreadDriftMilli = 0;
  let maxSpreadDriftMilli = 0;
  let keepPlusSendAll1000 = true;
  let replayIdentical = true;

  for (let i = 0; i < seedCount; i += 1) {
    const seed = `rsp-audit-seed-${i + 1}`;
    const pass1 = runSingleMassAuditSeed(seed, rules);
    const pass2 = runSingleMassAuditSeed(seed, rules);
    if (pass1.replaySignature !== pass2.replaySignature) {
      replayIdentical = false;
    }
    seedReports.push(pass1);

    for (const d of [pass1.engineDriftPpm, pass1.mediumDriftPpm]) {
      if (d < minDriftPpm) minDriftPpm = d;
      if (d > maxDriftPpm) maxDriftPpm = d;
    }
    if (pass1.spreadDriftMilli < minSpreadDriftMilli) minSpreadDriftMilli = pass1.spreadDriftMilli;
    if (pass1.spreadDriftMilli > maxSpreadDriftMilli) maxSpreadDriftMilli = pass1.spreadDriftMilli;
    if (!pass1.keepPlusSend1000) keepPlusSendAll1000 = false;
  }

  const maxAbsDriftPpm = Math.max(Math.abs(minDriftPpm), Math.abs(maxDriftPpm));
  const maxAbsSpreadDriftMilli = Math.max(
    Math.abs(minSpreadDriftMilli),
    Math.abs(maxSpreadDriftMilli),
  );
  const passed =
    allRulesBalanced &&
    minDriftPpm === 0 &&
    maxDriftPpm === 0 &&
    minSpreadDriftMilli === 0 &&
    maxSpreadDriftMilli === 0 &&
    keepPlusSendAll1000 &&
    replayIdentical;

  return {
    ruleAudits,
    allRulesBalanced,
    seedCount,
    seedReports,
    minDriftPpm,
    maxDriftPpm,
    maxAbsDriftPpm,
    minSpreadDriftMilli,
    maxSpreadDriftMilli,
    maxAbsSpreadDriftMilli,
    keepPlusSendAll1000,
    replayIdentical,
    passed,
  };
}
