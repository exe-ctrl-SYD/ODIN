// @target: /packages/mcp/src/valkyrieDiamonds.ts | @lang: typescript | @theory: Information Bottleneck, Pearl do-Calculus ACE & Epistemic Topography via Valkyrie Forks
// @intent: Wire ODIN's dormant @workspace/core diamonds into MCP via disposable copy-on-write Valkyrie workers (Skuld, Róta, Eir, Brynhildr, Freya) with zero main-canon mutation and Heimdall sealed isolation.

import {
  TBD_SENTINEL,
  buildCsrFromWorld,
  compareCodeUnit,
  computeInformationBottleneckMilli,
  computeOrographicRainShadow,
  createInfluenceFieldSet,
  diffuseChannel,
  evaluateCardsEpistemicDebt,
  evaluateDoCalculusAce,
  evaluateLoreScript,
  isTbdSentinel,
  mapRainShadowToEpistemicTbd,
  runHydraulicBeliefErosion,
  seedChannel,
  tokenizeRelevanceTerms,
  type CoreCardRecord,
  type CoreWorldState,
  type DoCalculusAceResult,
  type InformationBottleneckSample,
  type ObserverRole,
} from '@workspace/core';
import type { OdinMcpSession } from './headlessSession';
import { isCodeStructureCard } from './idleSleep';
import { formatKvasirRefError, isKvasirRefAmbiguous } from './kvasir';

const ROOT_ANCHOR_ID = 'ODIN-RUNE-ROOT-FE-SYD';

export interface MuninnIbSummary {
  readonly compressionMilli: number;
  readonly relevanceRetentionMilli: number;
  readonly qualityScoreMilli: number;
  readonly lagrangianMilliBits: number;
  readonly sampleCount: number;
}

/**
 * Scores how well Muninn's compiled horizon `T` compresses raw Box text `X`
 * while preserving query goal terms `Y` using Tishby's integer Information Bottleneck.
 */
export function scoreMuninnInformationBottleneck(
  focalRawBoxText: string,
  compiledHorizonText: string,
  queryText: string,
): MuninnIbSummary {
  const xTerms = tokenizeRelevanceTerms(focalRawBoxText).slice(0, 64);
  const tSet = new Set(tokenizeRelevanceTerms(compiledHorizonText));
  const ySet = new Set(tokenizeRelevanceTerms(queryText));
  const samples: InformationBottleneckSample[] = [];

  for (let i = 0; i < xTerms.length; i += 1) {
    const tok = xTerms[i];
    samples.push({
      x: tok,
      t: tSet.has(tok) ? tok : '__dropped__',
      y: ySet.has(tok) ? 'goal_hit' : 'background',
    });
  }
  const extraT = tokenizeRelevanceTerms(compiledHorizonText).slice(0, 16);
  for (const tok of extraT) {
    if (ySet.has(tok)) {
      samples.push({ x: '__neighbor__', t: tok, y: 'goal_hit' });
    }
  }

  const res = computeInformationBottleneckMilli(samples, 2000);
  return {
    compressionMilli: res.compressionMilli,
    relevanceRetentionMilli: res.relevanceRetentionMilli,
    qualityScoreMilli: res.qualityScoreMilli,
    lagrangianMilliBits: res.lagrangianMilliBits,
    sampleCount: res.sampleCount,
  };
}

function isRestrictedCard(card: CoreCardRecord): boolean {
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  return (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'author-only' ||
    clearance === 'hidden'
  );
}

function readNumericFieldMilli(card: CoreCardRecord, fieldKey: string): number | null {
  const raw = card.fields?.[fieldKey];
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'boolean') return raw ? 1000 : 0;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '[TBD]' || trimmed.startsWith('[TBD:')) return TBD_SENTINEL;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed <= 1 && parsed >= -1 && parsed !== 0 ? Math.round(parsed * 1000) : Math.trunc(parsed);
    }
    return null;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (isTbdSentinel(raw)) return TBD_SENTINEL;
    return raw <= 1 && raw >= -1 && raw !== 0 ? Math.round(raw * 1000) : Math.trunc(raw);
  }
  return null;
}

export interface ValkyrieDoCalculusInput {
  readonly observer: string;
  readonly role: ObserverRole;
  readonly actingForCreator: boolean;
  readonly treatmentRef: string;
  readonly outcomeRef?: string;
  readonly treatmentField?: string;
  readonly outcomeField?: string;
  readonly trials?: number;
}

export type ValkyrieDoCalculusOutput =
  | {
      readonly ok: true;
      readonly result: DoCalculusAceResult;
      readonly valkyrieSquad: readonly ['Skuld', 'Brynhildr', 'Freya'];
      readonly canonUnmutated: true;
      readonly treatmentTitle: string;
      readonly outcomeTitle: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly mcpError?: ReturnType<typeof formatKvasirRefError>;
    };

export function isValkyrieDoCalculusFailure(
  out: ValkyrieDoCalculusOutput,
): out is Extract<ValkyrieDoCalculusOutput, { ok: false }> {
  return out.ok === false;
}

/**
 * Diamond #3: Runs Pearl's `do`-calculus ACE (`E[Y|do(X=1)] - E[Y|do(X=0)]`) across
 * paired disposable copy-on-write Valkyrie (Skuld) forks with Brynhildr Heimdall gating
 * and Freya arbitration. Never mutates main canon.
 */
export function runValkyrieDoCalculusAce(
  session: OdinMcpSession,
  input: ValkyrieDoCalculusInput,
): ValkyrieDoCalculusOutput {
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const engine = session.getEngine();
  const treatmentField = String(input.treatmentField ?? 'active').trim() || 'active';
  const outcomeField = String(input.outcomeField ?? treatmentField).trim() || treatmentField;

  const tRes = session.resolveVisibleCardRefDetailed(input.treatmentRef, input.observer, input.role);
  if (isKvasirRefAmbiguous(tRes)) {
    return { ok: false, error: 'ambiguous_ref', mcpError: formatKvasirRefError(tRes, input.treatmentRef, { action: 'do_calculus' }) };
  }
  if (!tRes.ok) {
    // If treatment card exists as sealed/hidden for non-creator, report Heimdall block cleanly without leaking title.
    const rawSealedHit = Array.from(world.cards.values()).find(
      (c) => !c.deleted && isRestrictedCard(c) && (c.nuid === input.treatmentRef || c.title === input.treatmentRef),
    );
    if (rawSealedHit && input.role !== 'creator') {
      const blocked = evaluateDoCalculusAce({
        treatmentId: input.treatmentRef,
        outcomeId: input.outcomeRef ?? input.treatmentRef,
        isSealedTreatment: true,
        observerRole: input.role,
        runFork: () => ({ outcomeMilli: 0 }),
      });
      return {
        ok: true,
        result: blocked,
        valkyrieSquad: ['Skuld', 'Brynhildr', 'Freya'],
        canonUnmutated: true,
        treatmentTitle: '[SEALED]',
        outcomeTitle: input.outcomeRef ?? '[SEALED]',
      };
    }
    return { ok: false, error: 'treatment_not_found' };
  }

  const treatmentCard = tRes.card;
  let outcomeCard = treatmentCard;
  if (input.outcomeRef && input.outcomeRef.trim()) {
    const oRes = session.resolveVisibleCardRefDetailed(input.outcomeRef.trim(), input.observer, input.role);
    if (isKvasirRefAmbiguous(oRes)) {
      return { ok: false, error: 'ambiguous_ref', mcpError: formatKvasirRefError(oRes, input.outcomeRef, { action: 'do_calculus' }) };
    }
    if (!oRes.ok) return { ok: false, error: 'outcome_not_found' };
    outcomeCard = oRes.card;
  }

  const isSealedTreatment = isRestrictedCard(treatmentCard) || isRestrictedCard(outcomeCard);
  const visibleCards = engine.queries.card
    .list({ worldId, observer: input.observer, role: input.role, actingForCreator: input.actingForCreator })
    .filter((c) => !c.deleted && c.nuid !== ROOT_ANCHOR_ID);
  const visibleNuids = new Set(visibleCards.map((c) => c.nuid));

  const trials = Math.max(1, Math.min(3, Math.trunc(input.trials ?? 1)));
  const result = evaluateDoCalculusAce({
    treatmentId: treatmentCard.nuid,
    outcomeId: outcomeCard.nuid,
    trials,
    isSealedTreatment,
    observerRole: input.role,
    runFork: (interventionValue, trialIndex) => {
      const forkedCards = new Map<string, CoreCardRecord>();
      for (const c of visibleCards) {
        forkedCards.set(c.nuid, { ...c, fields: { ...(c.fields ?? {}) } });
      }
      const fTreat = forkedCards.get(treatmentCard.nuid);
      if (fTreat) {
        fTreat.fields = { ...(fTreat.fields ?? {}), [treatmentField]: interventionValue === 1 ? 1000 : 0 };
      }
      const forkedLinks = world.links.filter(
        (l) => (!l.isSecret || input.role === 'creator') && visibleNuids.has(l.sourceNuid) && visibleNuids.has(l.targetNuid),
      );
      const forkedWorld: CoreWorldState = {
        ...world,
        cards: forkedCards,
        links: forkedLinks,
      };
      const fOut = forkedCards.get(outcomeCard.nuid);
      let outcomeMilli = interventionValue === 1 ? 1000 : 0;

      if (fOut && typeof fOut.content === 'string' && /@(?:LET|RULE|FORMULA|BAYES)\b/.test(fOut.content)) {
        const lsRes = evaluateLoreScript(fOut.content, {
          [treatmentField]: interventionValue === 1 ? 1000 : 0,
        });
        const vars = lsRes.bindings;
        const val = vars?.[outcomeField] ?? vars?.[treatmentField];
        if (typeof val === 'number' && Number.isFinite(val)) {
          outcomeMilli = isTbdSentinel(val) ? TBD_SENTINEL : Math.trunc(val);
        } else {
          outcomeMilli = TBD_SENTINEL;
        }
      } else if (treatmentCard.nuid !== outcomeCard.nuid) {
        const explicitOut = fOut ? readNumericFieldMilli(fOut, outcomeField) : null;
        if (explicitOut !== null && isTbdSentinel(explicitOut)) {
          outcomeMilli = TBD_SENTINEL;
        } else {
          const csr = buildCsrFromWorld(forkedWorld);
          const seedIdx = csr.nodeToId.get(treatmentCard.nuid);
          const outIdx = csr.nodeToId.get(outcomeCard.nuid);
          if (seedIdx !== undefined && outIdx !== undefined) {
            const fields = createInfluenceFieldSet(csr.nodeCount);
            seedChannel(fields, 'causal_risk', [{ nodeIdx: seedIdx, valueMilli: interventionValue === 1 ? 1000 : 0 }], { clearFirst: true });
            diffuseChannel(csr, fields, 'causal_risk', {
              retentionMilli: 250,
              spreadMilli: 750,
              iterations: 6,
            });
            const diffArr = fields.channels.get('causal_risk');
            const propagated = Math.max(0, Math.min(1000, diffArr?.[outIdx] ?? 0));
            outcomeMilli = propagated;
          } else {
            outcomeMilli = 0;
          }
        }
      } else if (fOut) {
        const v = readNumericFieldMilli(fOut, outcomeField);
        outcomeMilli = v !== null ? v : interventionValue === 1 ? 1000 : 0;
      }

      return {
        outcomeMilli,
        provenanceTag: `valkyrie:skuld:do(${treatmentCard.title}=${interventionValue})@t${trialIndex}`,
      };
    },
  });

  return {
    ok: true,
    result,
    valkyrieSquad: ['Skuld', 'Brynhildr', 'Freya'],
    canonUnmutated: true,
    treatmentTitle: treatmentCard.title,
    outcomeTitle: outcomeCard.title,
  };
}

export interface EpistemicTopographyReport {
  readonly ok: true;
  readonly valkyrieSquad: readonly ['Róta', 'Eir', 'Brynhildr'];
  readonly canonUnmutated: true;
  readonly gridSize: number;
  readonly mappedCardCount: number;
  readonly rainShadowCount: number;
  readonly rainShadowedCards: readonly { readonly nuid: string; readonly title: string; readonly certaintyMilli: number }[];
  readonly erosionBasins: readonly { readonly nuid: string; readonly title: string; readonly flowMilli: number; readonly pooledDroplets: number }[];
  readonly epistemicDebt: {
    readonly stabilityScoreMilli: number;
    readonly totalDebtMilli: number;
    readonly hasDebt: boolean;
    readonly visibleCardCount: number;
    readonly maskedSealedCount: number;
    readonly anomalyCount: number;
    readonly topAnomalies: readonly string[];
    readonly tbdStats: readonly string[];
  };
}

/**
 * Diamond #4: Deploys Róta (Scout), Eir (Constraint-Debt), and Brynhildr (Heimdall Gate)
 * over an 8x8 deterministic epistemic grid to expose Rain-Shadow blind spots behind
 * high-degree hub docs, Hydraulic Erosion synthesis basins, and Goldilocks Epistemic Debt.
 */
export function runEpistemicTopographyScout(
  session: OdinMcpSession,
  observer: string,
  role: ObserverRole,
  actingForCreator: boolean,
): EpistemicTopographyReport {
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const engine = session.getEngine();

  const visibleCards = engine.queries.card
    .list({ worldId, observer, role, actingForCreator })
    .filter((c) => !c.deleted && c.nuid !== ROOT_ANCHOR_ID);

  const nonCode = visibleCards.filter((c) => !isCodeStructureCard(c));
  const pool = (nonCode.length >= 4 ? nonCode : visibleCards)
    .slice()
    .sort((a, b) => compareCodeUnit(a.nuid, b.nuid));

  const degree = new Map<string, number>();
  for (const l of world.links) {
    if (l.isSecret && role !== 'creator') continue;
    degree.set(l.sourceNuid, (degree.get(l.sourceNuid) ?? 0) + 1);
    degree.set(l.targetNuid, (degree.get(l.targetNuid) ?? 0) + 1);
  }

  const width = 8;
  const height = 8;
  const gridSize = width * height;
  const elevationMilli = new Int32Array(gridSize);
  const sealedCellMask = new Uint8Array(gridSize);
  const cellCard: Array<CoreCardRecord | null> = new Array(gridSize).fill(null);

  const mappedCardCount = Math.min(gridSize, pool.length);
  for (let i = 0; i < mappedCardCount; i += 1) {
    const c = pool[i];
    cellCard[i] = c;
    if (role !== 'creator' && isRestrictedCard(c)) {
      sealedCellMask[i] = 1;
      elevationMilli[i] = 200;
      continue;
    }
    const deg = degree.get(c.nuid) ?? 0;
    const rawConf = Number(c.fields?.confidence_milli ?? 500);
    const confBonus = Number.isFinite(rawConf) ? Math.round((rawConf - 500) / 5) : 0;
    elevationMilli[i] = Math.max(100, Math.min(980, 220 + deg * 90 + confBonus));
  }
  for (let i = mappedCardCount; i < gridSize; i += 1) {
    elevationMilli[i] = 180;
  }

  const rainShadow = computeOrographicRainShadow({
    width,
    height,
    elevationMilli,
    windAzimuthDeg: 270,
    initialMoistureMilli: 800,
  });
  const projection = mapRainShadowToEpistemicTbd(rainShadow, elevationMilli, sealedCellMask);

  const rainShadowedCards: Array<{ nuid: string; title: string; certaintyMilli: number }> = [];
  for (const idx of projection.tbdIndices) {
    const c = cellCard[idx];
    if (!c) continue;
    rainShadowedCards.push({
      nuid: c.nuid,
      title: c.title,
      certaintyMilli: projection.effectiveCertainty[idx],
    });
    if (rainShadowedCards.length >= 6) break;
  }

  const erosion = runHydraulicBeliefErosion({
    width,
    height,
    seed: 'odin-topography',
    initialElevationMilli: elevationMilli,
    iterations: 600,
    maxSteps: 20,
  });

  const erosionBasins: Array<{ nuid: string; title: string; flowMilli: number; pooledDroplets: number }> = [];
  for (const hub of erosion.synthesisHubs) {
    const c = cellCard[hub.index];
    if (!c) continue;
    erosionBasins.push({
      nuid: c.nuid,
      title: c.title,
      flowMilli: hub.normalizedFlowMilli,
      pooledDroplets: hub.pooledDroplets,
    });
    if (erosionBasins.length >= 6) break;
  }

  const debt = evaluateCardsEpistemicDebt(
    visibleCards.map((c) => ({
      id: c.nuid,
      title: c.title,
      boundary: c.boundary,
      fields: c.fields,
      hasContradiction: String(c.fields?.status ?? '').toLowerCase() === 'disputed',
    })),
    role,
  );

  return {
    ok: true,
    valkyrieSquad: ['Róta', 'Eir', 'Brynhildr'],
    canonUnmutated: true,
    gridSize,
    mappedCardCount,
    rainShadowCount: rainShadow.rainShadowCount,
    rainShadowedCards,
    erosionBasins,
    epistemicDebt: {
      stabilityScoreMilli: debt.stabilityScoreMilli,
      totalDebtMilli: debt.totalDebtMilli,
      hasDebt: debt.hasDebt,
      visibleCardCount: debt.visibleCardCount,
      maskedSealedCount: debt.maskedSealedCount,
      anomalyCount: debt.anomalies.length,
      topAnomalies: debt.anomalies.slice(0, 4).map((a) => `${a.stat}(${a.boundViolated}:${a.severity})`),
      tbdStats: debt.tbdStats,
    },
  };
}

/**
 * Orders candidate causal/rollout IDs by epistemic topography leverage so rain-shadowed
 * blind spots and erosion basins are probed first, tie-broken strictly by `compareCodeUnit`.
 */
export function orderCandidateIdsByEpistemicTopography(
  report: EpistemicTopographyReport,
  candidateIds: readonly string[],
): string[] {
  const rankById = new Map<string, number>();
  for (let i = 0; i < report.rainShadowedCards.length; i += 1) {
    const nuid = report.rainShadowedCards[i].nuid;
    if (!rankById.has(nuid)) rankById.set(nuid, 0);
  }
  for (let i = 0; i < report.erosionBasins.length; i += 1) {
    const nuid = report.erosionBasins[i].nuid;
    if (!rankById.has(nuid)) rankById.set(nuid, 1);
  }
  return candidateIds
    .slice()
    .sort((a, b) => {
      const ra = rankById.get(a) ?? 2;
      const rb = rankById.get(b) ?? 2;
      return ra - rb || compareCodeUnit(a, b);
    });
}
