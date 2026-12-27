// @target: /packages/core/src/knowledge/muninn/evidencePacket.ts [new file] | @lang: typescript | @theory: Information Theory & Grounded Abstention
// @intent: Assemble salience-ranked, RSP-modulated, sensory-aware, budgeted push-based EvidencePackets (facts, extractive spans, hypotheses, explicit gaps) and verify LM answers against cited packet IDs.

import type { LoreEngineInstance } from '../../api/createEngine';
import { CognitiveSymbolTable, FactArena } from '../../cognition/arena';
import {
  FractalTopologyIndex,
  NodeBoundaryTable,
  compileCardLoreScriptToNode,
  ingestCoreLinksIntoTopology,
  propagateContainerRollups,
} from '../../cognition/cognitiveNode';
import {
  buildCsrFromEdgeList,
  computeSalienceAttention,
  createInfluenceFieldSet,
} from '../../cognition/graphInfluence';
import {
  MetacognitiveRspEngine,
  injectModulationIntoArena,
  unifyAttentionAndRspParameters,
  type MetacognitiveModulationProfile,
} from '../../cognition/metacognitiveRsp';
import {
  evaluateOpticalRefraction,
  type OpticalRefractionInput,
  type OpticalRefractionResult,
} from '../../cognition/optics';
import { isColdStorageCard } from '../../cognition/sleepCycle';
import { compareCodeUnit } from '../../kernel/fixedMath';
import { scoreMemorySalience } from '../../llm/index';
import type { CoreCardRecord } from '../../persistence/store';
import {
  deriveHeimdallEpistemicLens,
  evaluateEpistemicChannelVisibility,
  type EpistemicChannelAcuityMap,
  type EpistemicLens,
} from '../../time/systems/epistemology';
import {
  SensorySystem,
  type EntitySensoryProfile,
} from '../../time/systems/sensorySystem';
import {
  filterCardForObserver,
  isAuthorUnfilteredRole,
  type ObserverRole,
  type ReadObserverContext,
} from '../huginn/chokePoint';

export interface EvidenceFactItem {
  readonly id: string;
  readonly nuid: string;
  readonly line: string;
  readonly sourceSpanId?: string;
  readonly salienceMilli: number;
}

export interface EvidenceSpanItem {
  readonly id: string;
  readonly nuid: string;
  readonly title: string;
  readonly text: string;
  readonly salienceMilli?: number;
}

export interface EvidenceHypothesisItem {
  readonly id: string;
  readonly line: string;
}

export interface EvidenceSensoryTelemetry {
  readonly lensId: string;
  readonly observerRole: ObserverRole;
  readonly epistemicChannelAcuityMilli: EpistemicChannelAcuityMap;
  readonly sensoryCertaintyMilli: number;
  readonly reactionLatencyMs: number;
  readonly ambushVulnerabilityMilli: number;
  readonly paranoiaBiasMilli: number;
  readonly shouldTriggerTbdVerification: boolean;
  readonly tbdVerificationPriorityMilli: number;
  readonly actionUtilityModifiers: Record<string, number>;
}

export interface EvidencePacket {
  readonly facts: readonly EvidenceFactItem[];
  readonly spans: readonly EvidenceSpanItem[];
  readonly hypotheses: readonly EvidenceHypothesisItem[];
  readonly gaps: readonly string[];
  readonly tokenBudget: number;
  readonly estimatedTokens: number;
  readonly packetHash: string;
  readonly rspModulation?: MetacognitiveModulationProfile;
  readonly sensoryTelemetry?: EvidenceSensoryTelemetry;
  readonly optics?: OpticalRefractionResult;
  readonly opticsFlags?: readonly string[];
}

export interface StructuredAnswerPayload {
  readonly answer: string;
  readonly citations: readonly string[];
  readonly confidenceMilli?: number;
  readonly abstain?: boolean;
}

export interface AnswerVerificationResult {
  readonly ok: boolean;
  readonly abstainRecommended: boolean;
  readonly violations: readonly string[];
  readonly validCitations: readonly string[];
}

function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function clampSalienceMilli(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1000, Math.round(val)));
}

function extractExplicitSalienceMilli(card: CoreCardRecord): number | null {
  const explicitMilli = card.fields?.salienceMilli;
  if (typeof explicitMilli === 'number' && Number.isFinite(explicitMilli)) {
    return clampSalienceMilli(explicitMilli);
  }
  const raw = card.fields?.salience ?? card.fields?.salienceScore;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw > 0 && raw <= 1) return clampSalienceMilli(raw * 1000);
  if (raw > 1 && raw <= 10) return clampSalienceMilli(raw * 100);
  return clampSalienceMilli(raw);
}

function cardMatchesQuery(card: CoreCardRecord, qLow: string): boolean {
  const titleLow = card.title.trim().toLowerCase();
  if (card.nuid.toLowerCase() === qLow || titleLow === qLow || titleLow.includes(qLow)) {
    return true;
  }
  const rawAliases = card.fields?.aliases ?? card.fields?.cpt_synonyms;
  if (Array.isArray(rawAliases)) {
    return rawAliases.some((a) => String(a).trim().toLowerCase() === qLow);
  }
  if (typeof rawAliases === 'string' && rawAliases.trim()) {
    return rawAliases.split(',').some((a) => a.trim().toLowerCase() === qLow);
  }
  return false;
}

/**
 * Builds a compact, salience-ranked, RSP-modulated, sensory-aware EvidencePacket strictly
 * filtered through Heimdall's observer wall within a token budget (default 600 tokens).
 */
export function buildEvidencePacket(
  engine: LoreEngineInstance,
  worldId: string,
  queryEntities: readonly string[],
  options: {
    readonly tokenBudget?: number;
    readonly maxCards?: number;
    readonly observer?: string;
    readonly role?: ObserverRole;
    readonly actingForCreator?: boolean;
    readonly extraSpans?: readonly EvidenceSpanItem[];
    readonly hypotheses?: readonly EvidenceHypothesisItem[];
    readonly rspEngine?: MetacognitiveRspEngine;
    readonly rspModulation?: MetacognitiveModulationProfile;
    readonly rspTraces?: ReadonlyArray<{ readonly tag: string; readonly ppm: number }>;
    readonly arena?: FactArena;
    readonly entityId?: number;
    readonly epistemicLens?: EpistemicLens;
    readonly sensoryProfile?: EntitySensoryProfile;
    readonly boundaries?: NodeBoundaryTable;
    readonly topology?: FractalTopologyIndex;
    readonly opticsInput?: OpticalRefractionInput;
  } = {},
): EvidencePacket {
  const tokenBudget = Math.max(100, Math.min(4000, Math.trunc(options.tokenBudget ?? 600)));
  const maxCards = Math.max(1, Math.min(64, Math.trunc(options.maxCards ?? 16)));
  const observer = options.observer ?? 'creator:odin';
  const role: ObserverRole = options.role ?? 'creator';
  const obsCtx: ReadObserverContext = {
    observer,
    role,
    ...(options.actingForCreator !== undefined ? { actingForCreator: options.actingForCreator } : {}),
  };
  const world = engine.store.getWorld(worldId);

  const facts: EvidenceFactItem[] = [];
  const spans: EvidenceSpanItem[] = [];
  const hypotheses: EvidenceHypothesisItem[] = [...(options.hypotheses ?? [])];
  const gaps: string[] = [];

  // 1. Collect ALL visible matching candidates (no early break at 16 before scoring!).
  const candidateCards: CoreCardRecord[] = [];
  const visibleCardByNuid = new Map<string, CoreCardRecord>();
  const queryLows = queryEntities.map((q) => q.trim().toLowerCase()).filter(Boolean);

  const isCreatorObserver = obsCtx.role === 'creator' && obsCtx.actingForCreator !== false;
  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    if (!isCreatorObserver && isColdStorageCard(card)) {
      continue;
    }
    const vis = filterCardForObserver(world, card, obsCtx);
    if (!vis) continue;
    visibleCardByNuid.set(vis.nuid, vis);
    const hit = queryLows.length === 0 || queryLows.some((q) => cardMatchesQuery(vis, q));
    if (hit) {
      candidateCards.push(vis);
    }
  }

  for (const q of queryLows) {
    const matched = candidateCards.some((c) => cardMatchesQuery(c, q));
    if (!matched) gaps.push(`No visible card matched "${q}"`);
  }

  // Filter links through Heimdall (hide secret links from non-creators).
  const visibleLinks = world.links.filter(
    (link) =>
      (!link.isSecret || role === 'creator') &&
      visibleCardByNuid.has(link.sourceNuid) &&
      visibleCardByNuid.has(link.targetNuid),
  );

  // 2. Derive Heimdall EpistemicLens over abstract channels.
  const lens = options.epistemicLens ?? deriveHeimdallEpistemicLens(observer, role);
  const directVis = evaluateEpistemicChannelVisibility(lens, 'direct-evidence', 600);
  const sealedVis = evaluateEpistemicChannelVisibility(lens, 'sealed', 600);
  const isElevatedRole =
    role === 'writing-assistant' || role === 'world-assistant' || role === 'narrator';
  const epistemicChannelAcuityMilli: EpistemicChannelAcuityMap = lens.epistemicChannelAcuityMilli ?? {
    'direct-evidence': role === 'creator' ? 1000 : isElevatedRole ? 850 : 700,
    'tool-verified': role === 'creator' ? 1000 : isElevatedRole ? 900 : 800,
    inferred: role === 'creator' ? 1000 : isElevatedRole ? 700 : 450,
    hearsay: role === 'creator' ? 1000 : isElevatedRole ? 600 : 350,
    sealed: sealedVis.acuityMilli,
  };

  // 3. Compute RSP modulation and inject into arena when active.
  let rspModulation: MetacognitiveModulationProfile;
  if (options.rspModulation) {
    rspModulation = options.rspModulation;
  } else if (options.rspEngine) {
    rspModulation = options.rspEngine.computeModulation();
  } else if (options.rspTraces && options.rspTraces.length > 0) {
    const transientRsp = new MetacognitiveRspEngine();
    for (const tr of options.rspTraces) {
      if (tr.ppm > 0) transientRsp.stimulate(tr.tag, Math.trunc(tr.ppm));
    }
    transientRsp.evaluateKinetics();
    rspModulation = transientRsp.computeModulation();
  } else {
    const transientRsp = new MetacognitiveRspEngine();
    rspModulation = transientRsp.computeModulation();
  }

  if (rspModulation.hasActiveTraces && options.arena) {
    injectModulationIntoArena(options.arena, options.entityId ?? 1, rspModulation);
  }

  // 4. Unify attention & RSP parameters and run CSR salience attention over visible subgraph.
  const unifiedParams = unifyAttentionAndRspParameters({
    ambientEnergyMilli: Math.max(200, 650 - Math.trunc(rspModulation.equilibriumStressMilli / 4)),
    dropThresholdMilli: rspModulation.shouldSuppressLowPriorityTbd ? 500 : 350,
    overlayDeltaMilli: rspModulation.shouldTriggerVerificationAudit ? -100 : 0,
  });

  const sortedVisNuids = Array.from(visibleCardByNuid.keys()).sort(compareCodeUnit);
  const nuidToIdx = new Map<string, number>();
  for (let i = 0; i < sortedVisNuids.length; i += 1) {
    nuidToIdx.set(sortedVisNuids[i], i);
  }

  const edgeCount = visibleLinks.length * 2;
  const srcs = new Int32Array(edgeCount);
  const dsts = new Int32Array(edgeCount);
  const wts = new Int32Array(edgeCount);
  let ePos = 0;
  const degreeByNuid = new Map<string, number>();
  for (const link of visibleLinks) {
    const si = nuidToIdx.get(link.sourceNuid);
    const di = nuidToIdx.get(link.targetNuid);
    if (si === undefined || di === undefined) continue;
    const w = Math.max(100, Math.min(1000, Math.trunc(link.weightMilli ?? 700)));
    srcs[ePos] = si;
    dsts[ePos] = di;
    wts[ePos] = w;
    ePos += 1;
    srcs[ePos] = di;
    dsts[ePos] = si;
    wts[ePos] = w;
    ePos += 1;
    degreeByNuid.set(link.sourceNuid, (degreeByNuid.get(link.sourceNuid) ?? 0) + 1);
    degreeByNuid.set(link.targetNuid, (degreeByNuid.get(link.targetNuid) ?? 0) + 1);
  }

  const csr = buildCsrFromEdgeList(
    sortedVisNuids.length,
    srcs.subarray(0, ePos),
    dsts.subarray(0, ePos),
    wts.subarray(0, ePos),
    sortedVisNuids,
  );
  const fieldSet = createInfluenceFieldSet(sortedVisNuids.length);
  const seedNodeIds =
    candidateCards.length > 0 && queryLows.length > 0
      ? candidateCards.map((c) => c.nuid)
      : sortedVisNuids.slice(0, Math.min(4, sortedVisNuids.length));

  const attentionResult = computeSalienceAttention(csr, fieldSet, {
    seedNodeIds,
    hops: 2,
    temperatureMilli: unifiedParams.temperatureMilli,
    retentionMilli: unifiedParams.retentionMilli,
    spreadMilli: unifiedParams.spreadMilli,
    topK: Math.min(100, Math.max(16, sortedVisNuids.length)),
    tbdSinkFloorMilli: 100,
  });

  const attentionByNuid = new Map<string, number>();
  for (const node of attentionResult.topNodes) {
    attentionByNuid.set(node.nodeId, node.scoreMilli);
  }

  // 5. Look up canonical NodeBoundaryTable.tbdRollupCount (masking secret rollups for non-privileged observers).
  const isPrivileged = isAuthorUnfilteredRole(obsCtx);
  let boundaryTable = options.boundaries;
  let topologyIndex = options.topology;
  if (!boundaryTable || !topologyIndex) {
    const symbols = new CognitiveSymbolTable();
    const rollupArena = new FactArena({ symbols, initialCapacity: Math.max(64, world.cards.size * 2) });
    topologyIndex = new FractalTopologyIndex(symbols);
    boundaryTable = new NodeBoundaryTable();
    const refToNuid = new Map<string, string>();
    for (const c of world.cards.values()) {
      if (!c || c.deleted) continue;
      refToNuid.set(c.nuid.toLowerCase(), c.nuid);
      refToNuid.set(String(c.id).toLowerCase(), c.nuid);
      refToNuid.set(c.title.trim().toLowerCase(), c.nuid);
    }
    for (const c of world.cards.values()) {
      if (!c || c.deleted) continue;
      compileCardLoreScriptToNode(c, {
        arena: rollupArena,
        topology: topologyIndex,
        boundaries: boundaryTable,
        refToNuid,
      });
    }
    ingestCoreLinksIntoTopology(world.links, topologyIndex);
    propagateContainerRollups(topologyIndex, boundaryTable);
  }
  const getVisibleTbdRollup = (nuid: string): number => {
    const nodeId = topologyIndex!.symbols.getEntityId(nuid);
    if (nodeId < 0) return 0;
    const bnd = boundaryTable!.getBoundary(nodeId);
    return isPrivileged
      ? bnd.tbdRollupCount
      : Math.max(0, bnd.tbdRollupCount - bnd.secretTbdRollupCount);
  };

  // Evaluate sensory telemetry & active [TBD] verification trigger.
  const totalPendingTbd = candidateCards.reduce((acc, c) => acc + getVisibleTbdRollup(c.nuid), 0);
  const sensoryProfile = options.sensoryProfile ?? SensorySystem.createDefaultProfile(observer);
  const sensoryPrediction = SensorySystem.predictBehavior(
    sensoryProfile,
    {
      type: 'multimodal',
      pendingTbdCount: totalPendingTbd,
      epistemicClarityMilli: directVis.acuityMilli,
    },
    {},
    rspModulation.directorTensionMilli >= 600 ? 4 : 3,
  );

  // 6. Score every candidate card in integer [0, 1000] milli and sort deterministically.
  const scoredCandidates = candidateCards.map((card) => {
    const tbdCount = getVisibleTbdRollup(card.nuid);
    const degree = degreeByNuid.get(card.nuid) ?? 0;
    const contentLen = (card.content ?? '').trim().length;
    const explicitSalience = extractExplicitSalienceMilli(card);
    const memSalience = scoreMemorySalience({
      sourceEventId: card.nuid,
      tick: world.tick,
      ownerNuid: observer,
      subjectNuid: card.nuid,
      actorId: observer,
      summary: card.title,
      structuralChange: tbdCount > 0 ? 0.65 : 0.3,
      permanence: explicitSalience !== null ? explicitSalience / 1000 : Math.min(1, 0.25 + contentLen / 400),
      agency: queryLows.some((q) => card.title.trim().toLowerCase() === q || card.nuid.toLowerCase() === q)
        ? 0.95
        : 0.45,
      novelty: Math.min(1, 0.2 + (card.tags?.length ?? 0) * 0.12),
      relationshipImpact: Math.min(1, degree / 5),
    });

    const attnMilli = attentionByNuid.get(card.nuid) ?? 0;
    let combinedMilli =
      explicitSalience !== null
        ? Math.round(explicitSalience * 0.65 + memSalience.total * 0.2 + attnMilli * 0.15)
        : Math.round(memSalience.total * 0.72 + attnMilli * 0.28);

    // RSP modulation: audit elevates [TBD] cards; urgency suppresses low-priority [TBD]-only stubs.
    if (tbdCount > 0) {
      if (rspModulation.shouldTriggerVerificationAudit || sensoryPrediction.shouldTriggerTbdVerification) {
        combinedMilli += 240;
      } else if (rspModulation.shouldSuppressLowPriorityTbd && contentLen < 80) {
        combinedMilli -= 220;
      }
    }

    const salienceMilli = clampSalienceMilli(combinedMilli);
    return { card, salienceMilli, tbdCount };
  });

  scoredCandidates.sort(
    (a, b) =>
      b.salienceMilli - a.salienceMilli ||
      compareCodeUnit(a.card.nuid, b.card.nuid),
  );

  const targetCards = scoredCandidates.slice(0, maxCards);

  // 7. Pack spans & facts within tokenBudget.
  let usedTokens = 0;
  let factIdx = 0;
  for (const { card, salienceMilli, tbdCount } of targetCards) {
    if (usedTokens >= tokenBudget) break;
    const spanId = `S:${card.nuid}`;
    const snippet = card.content.trim().slice(0, 220);
    if (snippet) {
      const spanCost = estimateTokens(snippet) + 6;
      if (usedTokens + spanCost <= tokenBudget) {
        spans.push({ id: spanId, nuid: card.nuid, title: card.title, text: snippet, salienceMilli });
        usedTokens += spanCost;
      }
    }

    for (const link of visibleLinks) {
      if (link.sourceNuid !== card.nuid && link.targetNuid !== card.nuid) continue;
      const otherId = link.sourceNuid === card.nuid ? link.targetNuid : link.sourceNuid;
      const visOther = visibleCardByNuid.get(otherId);
      if (!visOther) continue;
      factIdx += 1;
      const fid = `F${factIdx}`;
      const line =
        link.sourceNuid === card.nuid
          ? `${fid} ${card.title} --${link.relationshipType}--> ${visOther.title} [${spanId}]`
          : `${fid} ${visOther.title} --${link.relationshipType}--> ${card.title} [${spanId}]`;
      const cost = estimateTokens(line);
      if (usedTokens + cost > tokenBudget) break;
      facts.push({ id: fid, nuid: card.nuid, line, sourceSpanId: spanId, salienceMilli });
      usedTokens += cost;
    }

    if (tbdCount > 0) {
      gaps.push(`Card "${card.title}" contains unresolved [TBD] fields.`);
    }
  }

  if (sensoryPrediction.shouldTriggerTbdVerification && totalPendingTbd > 0) {
    gaps.push(
      `Verification trigger active (paranoiaBiasMilli=${sensoryPrediction.paranoiaBiasMilli}, pendingTbd=${totalPendingTbd}).`,
    );
  }

  for (const extra of options.extraSpans ?? []) {
    const cost = estimateTokens(extra.text) + 6;
    if (usedTokens + cost > tokenBudget) break;
    spans.push(extra);
    usedTokens += cost;
  }

  const sensoryTelemetry: EvidenceSensoryTelemetry = {
    lensId: lens.id,
    observerRole: role,
    epistemicChannelAcuityMilli,
    sensoryCertaintyMilli: sensoryPrediction.sensoryCertaintyMilli,
    reactionLatencyMs: sensoryPrediction.reactionLatencyMs,
    ambushVulnerabilityMilli: sensoryPrediction.ambushVulnerabilityMilli,
    paranoiaBiasMilli: sensoryPrediction.paranoiaBiasMilli,
    shouldTriggerTbdVerification: sensoryPrediction.shouldTriggerTbdVerification,
    tbdVerificationPriorityMilli: sensoryPrediction.tbdVerificationPriorityMilli,
    actionUtilityModifiers: sensoryPrediction.actionUtilityModifiers,
  };

  const optics = options.opticsInput ? evaluateOpticalRefraction(options.opticsInput) : undefined;
  const opticsFlags: string[] = [];
  if (optics && optics.biasFlag !== 'none') {
    opticsFlags.push(optics.biasFlag);
    gaps.push(optics.detail);
  }

  const hashInput = `${observer}|${role}|${rspModulation.dominantTag}:${rspModulation.equilibriumStressMilli}|${targetCards
    .map((x) => `${x.card.nuid}:${x.salienceMilli}`)
    .join(',')}|${facts.map((f) => f.line).join(';')}|${spans.map((s) => s.id).join(',')}|${gaps.join(',')}`;
  return {
    facts,
    spans,
    hypotheses,
    gaps,
    tokenBudget,
    estimatedTokens: usedTokens,
    packetHash: fnv1aHex(hashInput),
    rspModulation,
    sensoryTelemetry,
    ...(optics ? { optics, opticsFlags } : {}),
  };
}

/**
 * Immune check verifying that every citation ID in a structured LM answer exists in the
 * EvidencePacket and recommending abstention if citations are missing or fabricated.
 */
export function verifyAnswerAgainstEvidencePacket(
  answer: StructuredAnswerPayload,
  packet: EvidencePacket,
): AnswerVerificationResult {
  const validIds = new Set<string>();
  for (const f of packet.facts) validIds.add(f.id);
  for (const s of packet.spans) validIds.add(s.id);

  const violations: string[] = [];
  const validCitations: string[] = [];

  if (answer.abstain) {
    return { ok: true, abstainRecommended: true, violations: [], validCitations: [] };
  }

  for (const cid of answer.citations) {
    const clean = String(cid ?? '').trim();
    if (!clean) continue;
    if (!validIds.has(clean)) {
      violations.push(`Fabricated or out-of-packet citation "${clean}".`);
    } else {
      validCitations.push(clean);
    }
  }

  if (answer.answer.trim() && validCitations.length === 0) {
    violations.push('Non-abstaining answer has zero verified citations in EvidencePacket.');
  }

  const abstainRecommended = violations.length > 0 || (packet.facts.length === 0 && packet.spans.length === 0);
  return {
    ok: violations.length === 0,
    abstainRecommended,
    violations,
    validCitations,
  };
}
