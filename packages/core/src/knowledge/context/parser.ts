import {
  LORE_CONTEXT_VERSION,
  emptyLoreContext,
  type BoundaryState,
  type DeliveryMode,
  type EpistemicAuthority,
  type LoreActiveEvent,
  type LoreCanonicalFacts,
  type LoreContextDiagnostic,
  type LoreContextDocument,
  type LoreContextEdge,
  type LoreContextNode,
  type LoreContextParseResult,
  type LoreMemoryReference,
  type LoreShadowBlock,
  type LoreSimulationState,
  type PacketType,
  type RunePacketMeta,
  type RunePacketPayload,
} from './types';
import { compareCodeUnit } from '../../kernel/fixedMath';
import { CONTAINMENT_AXES } from '../../persistence/store';

const CONTEXT_DIRECTIVE = /^@(RUNE_CONTEXT|CONTEXT|LORE_CONTEXT|PACKET_META|PACKET_PAYLOAD|NODE|EDGES|SIMULATION_STATE|ACTIVE_EVENT|MEMORY_REFERENCES|SHADOW)\b/;
const KNOWN_DIRECTIVE = /^@([A-Z_]+)\b/;

const VALID_PACKET_TYPES = new Set<string>(['context', 'reasoning', 'gap', 'proposal']);
const VALID_DELIVERY_MODES = new Set<string>(['full', 'delta']);
const VALID_EPISTEMIC_AUTHORITIES = new Set<string>([
  'canon',
  'derived_receipt',
  'absence_map',
  'unverified_proposal',
]);

const EXPECTED_AUTHORITY_BY_PACKET_TYPE: Readonly<Record<PacketType, EpistemicAuthority>> = {
  context: 'canon',
  reasoning: 'derived_receipt',
  gap: 'absence_map',
  proposal: 'unverified_proposal',
};

const VALID_REASONING_VERDICTS = new Set<string>([
  'STATED',
  'ATTRIBUTED',
  'CONFLICTED',
  'NOT STATED',
]);

function validateTypedPacketPayload(meta: RunePacketMeta, payload: RunePacketPayload): string | null {
  const expectedAuth = EXPECTED_AUTHORITY_BY_PACKET_TYPE[meta.packetType];
  if (meta.epistemicAuthority !== expectedAuth) {
    return `packetType "${meta.packetType}" requires epistemicAuthority "${expectedAuth}", got "${meta.epistemicAuthority}".`;
  }
  if (meta.deliveryMode === 'delta') {
    if (meta.fromRevision === undefined || meta.toRevision === undefined) {
      return 'Delta packet meta requires fromRevision and toRevision.';
    }
    if (typeof payload.snapshotHash !== 'string' || !payload.snapshotHash.trim()) {
      return 'Delta packet payload requires non-empty snapshotHash.';
    }
    for (const k of ['addedNodes', 'updatedNodes', 'removedNodeIds', 'addedEdges', 'removedEdgeIds', 'endpointStubs'] as const) {
      if (payload[k] !== undefined && !Array.isArray(payload[k])) {
        return `Delta packet payload field "${k}" must be an array when present.`;
      }
    }
    if (Array.isArray(payload.endpointStubs)) {
      for (const stub of payload.endpointStubs as unknown[]) {
        if (
          !isRecord(stub) ||
          typeof stub.id !== 'string' || !stub.id.trim() ||
          !isNonNegInt(stub.revision) ||
          stub.zoom !== 0 ||
          stub.stub !== true
        ) {
          return 'Delta endpointStub must have { id, revision, zoom: 0, stub: true }.';
        }
      }
    }
    return null;
  }
  if (meta.packetType === 'proposal') {
    if (Array.isArray(payload.proposals)) {
      if (payload.commitOpsCount !== 0) {
        return 'Proposal queue listing requires commitOpsCount === 0.';
      }
      if (!isNonNegInt(payload.queuedCount)) {
        return 'Proposal queue listing requires non-negative integer queuedCount.';
      }
      for (const entry of payload.proposals) {
        if (!isRecord(entry) || entry.commitOpsCount !== 0) {
          return 'Each proposal queue entry must be an object with commitOpsCount === 0.';
        }
      }
      return null;
    }
    if (typeof payload.origin !== 'string' || !payload.origin.trim()) {
      return 'Proposal packet payload requires non-empty string origin.';
    }
    if (typeof payload.parentEnvelopeDigest !== 'string' || !payload.parentEnvelopeDigest.trim()) {
      return 'Proposal packet payload requires non-empty string parentEnvelopeDigest.';
    }
    if (typeof payload.targetScope !== 'string' || !payload.targetScope.trim()) {
      return 'Proposal packet payload requires non-empty string targetScope.';
    }
    if (!Array.isArray(payload.candidates) || payload.candidates.length === 0) {
      return 'Proposal packet payload requires non-empty candidates array.';
    }
    for (const cand of payload.candidates) {
      if (
        !isRecord(cand) ||
        !Array.isArray(cand.evidenceRefs) ||
        !cand.evidenceRefs.every((r) => typeof r === 'string' && r.trim().length > 0)
      ) {
        return 'Each proposal candidate requires a string[] evidenceRefs array.';
      }
    }
    if (!Array.isArray(payload.riskFlags) || !payload.riskFlags.every((f) => typeof f === 'string')) {
      return 'Proposal packet payload requires string[] riskFlags.';
    }
    if (payload.commitOpsCount !== 0) {
      return 'Proposal packet payload requires commitOpsCount === 0.';
    }
    return null;
  }
  if (meta.packetType === 'context') {
    if (!Array.isArray(payload.passages)) {
      return 'Context packet payload requires a passages array.';
    }
    return null;
  }
  if (meta.packetType === 'reasoning') {
    if (typeof payload.query !== 'string') return 'Reasoning packet payload requires string query.';
    if (typeof payload.verdict !== 'string' || !VALID_REASONING_VERDICTS.has(payload.verdict)) {
      return 'Reasoning packet payload requires valid verdict.';
    }
    if (!Array.isArray(payload.claims)) return 'Reasoning packet payload requires claims array.';
    if (!Array.isArray(payload.verdicts)) return 'Reasoning packet payload requires verdicts array.';
    if (!Array.isArray(payload.contradictions)) return 'Reasoning packet payload requires contradictions array.';
    if (!Array.isArray(payload.narratorBindings)) return 'Reasoning packet payload requires narratorBindings array.';
    if (!isNonNegInt(payload.gapCount)) return 'Reasoning packet payload requires non-negative integer gapCount.';
    if (typeof payload.receiptHash !== 'string' || !payload.receiptHash.trim()) {
      return 'Reasoning packet payload requires non-empty receiptHash.';
    }
    if (typeof payload.decidingRule !== 'string' || !payload.decidingRule.trim()) {
      return 'Reasoning packet payload requires non-empty decidingRule.';
    }
    return null;
  }
  if (meta.packetType === 'gap') {
    if (!Array.isArray(payload.gaps)) return 'Gap packet payload requires gaps array.';
    if (!Array.isArray(payload.checkedPassageIds)) return 'Gap packet payload requires checkedPassageIds array.';
    if (!Array.isArray(payload.blockedConclusions)) return 'Gap packet payload requires blockedConclusions array.';
    if (!Array.isArray(payload.nextProbes)) return 'Gap packet payload requires nextProbes array.';
    if (typeof payload.budgetNote !== 'string') return 'Gap packet payload requires string budgetNote.';
    return null;
  }
  return null;
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPermMilli(value: unknown): value is number {
  return isNonNegInt(value) && value <= 1000;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isScalar(value: unknown): value is string | number | boolean | null {
  return value === null || typeof value === 'string' || typeof value === 'boolean'
    || (typeof value === 'number' && Number.isFinite(value));
}

function parseFacts(value: unknown): LoreCanonicalFacts | null {
  if (value === undefined) return {};
  if (!isRecord(value) || !Object.values(value).every(isScalar)) return null;
  return { ...value } as LoreCanonicalFacts;
}

function parseJson(line: string, directive: string): unknown {
  const raw = line.slice(directive.length).trim();
  if (!raw) throw new Error('missing JSON payload');
  return JSON.parse(raw) as unknown;
}

const VALID_BOUNDARY_STATES = new Set(['open', 'sealed', 'isolated', 'breached', 'abstract']);
const VALID_CONTAINMENT_AXES = new Set<string>(CONTAINMENT_AXES);

function parseNode(value: unknown): LoreContextNode | null {
  if (!isRecord(value)) return null;
  const { id, type, label } = value;
  const facts = parseFacts(value.canonicalFacts);
  const tags = value.tags ?? [];
  const utilities = value.utilities ?? {};
  if (
    typeof id !== 'string' || !id.trim()
    || typeof type !== 'string' || !type.trim()
    || typeof label !== 'string' || !label.trim()
    || facts === null
    || !Array.isArray(tags) || !tags.every(tag => typeof tag === 'string' && tag.trim())
    || !isRecord(utilities)
    || !Object.entries(utilities).every(([key, score]) => (
      key.trim() && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 1
    ))
  ) return null;

  const node: LoreContextNode = {
    id: id.trim(),
    type: type.trim(),
    label: label.trim(),
    canonicalFacts: facts,
    tags: [...new Set(tags.map(tag => tag.trim()))].sort(),
    utilities: Object.fromEntries(Object.entries(utilities).sort(([a], [b]) => compareCodeUnit(a, b))) as Record<string, number>,
  };

  if (value.zoom !== undefined) {
    if (value.zoom !== 0 && value.zoom !== 1 && value.zoom !== 2) return null;
    node.zoom = value.zoom;
  }

  if (value.boundary !== undefined) {
    if (!isRecord(value.boundary)) return null;
    const { state, epistemicPermMilli, causalPermMilli, summaryDigest } = value.boundary;
    if (
      typeof state !== 'string' || !VALID_BOUNDARY_STATES.has(state)
      || typeof epistemicPermMilli !== 'number' || !Number.isFinite(epistemicPermMilli)
      || typeof causalPermMilli !== 'number' || !Number.isFinite(causalPermMilli)
      || (summaryDigest !== undefined && typeof summaryDigest !== 'string')
    ) return null;
    const cleanSummaryDigest = typeof summaryDigest === 'string' ? summaryDigest : undefined;
    node.boundary = {
      state: state as NonNullable<LoreContextNode['boundary']>['state'],
      epistemicPermMilli,
      causalPermMilli,
      ...(cleanSummaryDigest !== undefined ? { summaryDigest: cleanSummaryDigest } : {}),
    };
  }

  if (value.axes !== undefined) {
    if (!Array.isArray(value.axes) || !value.axes.every(a => typeof a === 'string' && a.trim())) return null;
    node.axes = value.axes.map(a => (a as string).trim());
  }

  if (value.gauges !== undefined) {
    if (!Array.isArray(value.gauges)) return null;
    const parsedGauges: Array<{ label: string; current: number; ceiling: number | string }> = [];
    for (const g of value.gauges) {
      if (!isRecord(g)) return null;
      const gLabel = g.label;
      const gCur = g.current;
      const gCeil = g.ceiling;
      if (
        typeof gLabel !== 'string' || !gLabel.trim()
        || typeof gCur !== 'number' || !Number.isFinite(gCur)
        || !(typeof gCeil === 'string' || (typeof gCeil === 'number' && Number.isFinite(gCeil)))
      ) return null;
      parsedGauges.push({ label: gLabel.trim(), current: gCur, ceiling: gCeil });
    }
    node.gauges = parsedGauges;
  }

  if (value.kinetics !== undefined) {
    if (!isRecord(value.kinetics)) return null;
    const { tbdUncertaintyMilli, causalRiskMilli, salienceMilli } = value.kinetics;
    if (
      typeof tbdUncertaintyMilli !== 'number' || !Number.isFinite(tbdUncertaintyMilli)
      || typeof causalRiskMilli !== 'number' || !Number.isFinite(causalRiskMilli)
      || typeof salienceMilli !== 'number' || !Number.isFinite(salienceMilli)
    ) return null;
    node.kinetics = { tbdUncertaintyMilli, causalRiskMilli, salienceMilli };
  }

  if (value.tbdCount !== undefined) {
    if (!Number.isInteger(value.tbdCount) || (value.tbdCount as number) < 0) return null;
    node.tbdCount = value.tbdCount as number;
  }

  if (value.openTaskCount !== undefined) {
    if (!Number.isInteger(value.openTaskCount) || (value.openTaskCount as number) < 0) return null;
    node.openTaskCount = value.openTaskCount as number;
  }

  return node;
}

function parseEdge(value: unknown): LoreContextEdge | null {
  if (!isRecord(value)) return null;
  const { source, relation, target } = value;
  const direction = value.direction ?? 'forward';
  if (
    typeof source !== 'string' || !source.trim()
    || typeof relation !== 'string' || !relation.trim()
    || typeof target !== 'string' || !target.trim()
    || !['forward', 'reverse', 'bidirectional'].includes(String(direction))
  ) return null;
  if (value.axis !== undefined && (typeof value.axis !== 'string' || !VALID_CONTAINMENT_AXES.has(value.axis))) {
    return null;
  }
  const id = typeof value.id === 'string' && value.id.trim()
    ? value.id.trim()
    : `${source.trim()}::${relation.trim()}::${target.trim()}::${direction}`;
  return {
    id,
    source: source.trim(),
    relation: relation.trim(),
    target: target.trim(),
    direction: direction as LoreContextEdge['direction'],
    ...(value.axis !== undefined ? { axis: value.axis as LoreContextEdge['axis'] } : {}),
  };
}

function parseSimulationState(value: unknown): LoreSimulationState | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.cycleId !== 'string' || !value.cycleId.trim()
    || !Number.isInteger(value.cycleIndex) || (value.cycleIndex as number) < 0
    || !Number.isInteger(value.seed)
  ) return null;
  return {
    cycleId: value.cycleId.trim(),
    cycleIndex: value.cycleIndex as number,
    seed: value.seed as number,
  };
}

function parseActiveEvent(value: unknown): LoreActiveEvent | null {
  if (!isRecord(value)) return null;
  const facts = parseFacts(value.facts);
  const participants = value.participantIds ?? [];
  if (
    typeof value.id !== 'string' || !value.id.trim()
    || typeof value.type !== 'string' || !value.type.trim()
    || typeof value.subjectId !== 'string' || !value.subjectId.trim()
    || !Array.isArray(participants) || !participants.every(id => typeof id === 'string' && id.trim())
    || facts === null
  ) return null;
  return {
    id: value.id.trim(),
    type: value.type.trim(),
    subjectId: value.subjectId.trim(),
    participantIds: [...new Set(participants.map(id => id.trim()))].sort(),
    facts,
  };
}

function parseMemoryReferences(value: unknown): LoreMemoryReference[] | null {
  if (!Array.isArray(value)) return null;
  const references: LoreMemoryReference[] = [];
  for (const candidate of value) {
    if (
      !isRecord(candidate)
      || typeof candidate.id !== 'string' || !candidate.id.trim()
      || typeof candidate.summary !== 'string'
      || !Array.isArray(candidate.sourceEventIds)
      || !candidate.sourceEventIds.every(id => typeof id === 'string' && id.trim())
       || (candidate.contextRevision !== undefined
         && (!Number.isInteger(candidate.contextRevision) || (candidate.contextRevision as number) < 0))
       || (candidate.provenance !== undefined
         && (typeof candidate.provenance !== 'string' || !candidate.provenance.trim()))
    ) return null;
    const reference: LoreMemoryReference = {
      id: candidate.id.trim(),
      summary: candidate.summary,
      sourceEventIds: [...new Set(candidate.sourceEventIds.map(id => id.trim()))].sort(),
    };
    if (candidate.contextRevision !== undefined) reference.contextRevision = candidate.contextRevision as number;
    if (candidate.provenance !== undefined) reference.provenance = (candidate.provenance as string).trim();
    references.push(reference);
  }
  return references;
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJsonValue);
  if (isRecord(value)) {
    const out: Record<string, unknown> = Object.create(null);
    const keys = Object.keys(value).sort(compareCodeUnit);
    for (const k of keys) {
      const v = value[k];
      if (v !== undefined) out[k] = canonicalizeJsonValue(v);
    }
    return out;
  }
  return value;
}

function validatePacketMetaInvariants(meta: RunePacketMeta): string | null {
  if (meta.canonMutationAllowed !== false) {
    return 'canonMutationAllowed must be false.';
  }
  const expectedAuth = EXPECTED_AUTHORITY_BY_PACKET_TYPE[meta.packetType];
  if (meta.epistemicAuthority !== expectedAuth) {
    return `packetType "${meta.packetType}" requires epistemicAuthority "${expectedAuth}", got "${meta.epistemicAuthority}".`;
  }
  if (meta.tokensOut > meta.maxTokens) {
    return `tokensOut (${meta.tokensOut}) must be <= maxTokens (${meta.maxTokens}).`;
  }
  if (meta.estimatedTokens !== meta.tokensOut) {
    return `estimatedTokens (${meta.estimatedTokens}) must equal tokensOut (${meta.tokensOut}).`;
  }
  return null;
}

function parsePacketMeta(value: unknown): RunePacketMeta | null {
  if (!isRecord(value)) return null;
  const {
    packetType,
    deliveryMode,
    fromRevision,
    toRevision,
    epistemicAuthority,
    canonMutationAllowed,
    contextRevision,
    contentHash,
    producer,
    sourceIds,
    boundaryState,
    epistemicPermMilli,
    causalPermMilli,
    summaryDigest,
    tokensIn,
    tokensOut,
    estimatedTokens,
    maxTokens,
    truncated,
  } = value;

  // Always-required invariants on every @PACKET_META (full or compact)
  if (
    typeof packetType !== 'string' || !VALID_PACKET_TYPES.has(packetType)
    || canonMutationAllowed !== false
    || !isNonNegInt(tokensOut)
    || !isNonNegInt(maxTokens) || maxTokens < 1
    || typeof truncated !== 'boolean'
  ) return null;

  if (tokensOut > maxTokens) return null;
  if (estimatedTokens !== undefined && (!isNonNegInt(estimatedTokens) || estimatedTokens !== tokensOut)) {
    return null;
  }
  const expectedAuth = EXPECTED_AUTHORITY_BY_PACKET_TYPE[packetType as PacketType];
  if (epistemicAuthority !== undefined) {
    if (typeof epistemicAuthority !== 'string' || !VALID_EPISTEMIC_AUTHORITIES.has(epistemicAuthority)) {
      return null;
    }
    if (epistemicAuthority !== expectedAuth) return null;
  }

  const keys = Object.keys(value);
  const isCompactTierC =
    truncated === true &&
    keys.length === 5 &&
    deliveryMode === undefined &&
    epistemicAuthority === undefined &&
    estimatedTokens === undefined &&
    producer === undefined &&
    contextRevision === undefined &&
    contentHash === undefined &&
    sourceIds === undefined &&
    boundaryState === undefined &&
    epistemicPermMilli === undefined &&
    causalPermMilli === undefined &&
    tokensIn === undefined;

  if (isCompactTierC) {
    return {
      packetType: packetType as PacketType,
      deliveryMode: 'full',
      epistemicAuthority: expectedAuth,
      canonMutationAllowed: false,
      contextRevision: 0,
      contentHash: '',
      producer: 'odin',
      sourceIds: [],
      boundaryState: 'open',
      epistemicPermMilli: 1000,
      causalPermMilli: 1000,
      tokensIn: 0,
      tokensOut,
      estimatedTokens: tokensOut,
      maxTokens,
      truncated: true,
      wireCompact: 'tier_c',
    };
  }

  const isCompactTierB =
    truncated === true &&
    keys.length === 8 &&
    typeof epistemicAuthority === 'string' &&
    isNonNegInt(estimatedTokens) &&
    typeof producer === 'string' && producer.trim().length > 0 &&
    deliveryMode === undefined &&
    contextRevision === undefined &&
    contentHash === undefined &&
    sourceIds === undefined &&
    boundaryState === undefined &&
    epistemicPermMilli === undefined &&
    causalPermMilli === undefined &&
    tokensIn === undefined;

  if (isCompactTierB) {
    return {
      packetType: packetType as PacketType,
      deliveryMode: 'full',
      epistemicAuthority: epistemicAuthority as EpistemicAuthority,
      canonMutationAllowed: false,
      contextRevision: 0,
      contentHash: '',
      producer: (producer as string).trim(),
      sourceIds: [],
      boundaryState: 'open',
      epistemicPermMilli: 1000,
      causalPermMilli: 1000,
      tokensIn: 0,
      tokensOut,
      estimatedTokens: estimatedTokens as number,
      maxTokens,
      truncated: true,
      wireCompact: 'tier_b',
    };
  }

  // Full strict validation for standard 16+-field @PACKET_META
  if (
    typeof deliveryMode !== 'string' || !VALID_DELIVERY_MODES.has(deliveryMode)
    || typeof epistemicAuthority !== 'string' || !VALID_EPISTEMIC_AUTHORITIES.has(epistemicAuthority)
    || !isNonNegInt(contextRevision)
    || typeof contentHash !== 'string' || !contentHash.trim()
    || typeof producer !== 'string' || !producer.trim()
    || !Array.isArray(sourceIds) || !sourceIds.every(id => typeof id === 'string' && id.trim())
    || typeof boundaryState !== 'string' || !VALID_BOUNDARY_STATES.has(boundaryState)
    || !isPermMilli(epistemicPermMilli)
    || !isPermMilli(causalPermMilli)
    || (summaryDigest !== undefined && typeof summaryDigest !== 'string')
    || !isNonNegInt(tokensIn)
    || !isNonNegInt(estimatedTokens)
  ) return null;

  if (fromRevision !== undefined && !isNonNegInt(fromRevision)) return null;
  if (toRevision !== undefined && !isNonNegInt(toRevision)) return null;
  if (deliveryMode === 'delta' && (fromRevision === undefined || toRevision === undefined)) return null;

  const cleanFrom = fromRevision !== undefined ? (fromRevision as number) : undefined;
  const cleanTo = toRevision !== undefined ? (toRevision as number) : undefined;
  const cleanSummaryDigest = typeof summaryDigest === 'string' ? summaryDigest : undefined;

  return {
    packetType: packetType as PacketType,
    deliveryMode: deliveryMode as DeliveryMode,
    ...(cleanFrom !== undefined ? { fromRevision: cleanFrom } : {}),
    ...(cleanTo !== undefined ? { toRevision: cleanTo } : {}),
    epistemicAuthority: epistemicAuthority as EpistemicAuthority,
    canonMutationAllowed: false,
    contextRevision,
    contentHash: contentHash.trim(),
    producer: producer.trim(),
    sourceIds: [...new Set(sourceIds.map(id => id.trim()))].sort(compareCodeUnit),
    boundaryState: boundaryState as BoundaryState,
    epistemicPermMilli,
    causalPermMilli,
    ...(cleanSummaryDigest !== undefined ? { summaryDigest: cleanSummaryDigest } : {}),
    tokensIn,
    tokensOut,
    estimatedTokens,
    maxTokens,
    truncated,
  };
}

export function parseLoreContext(text: string): LoreContextParseResult {
  const lines = text.split(/\r?\n/);
  const hasContextDirective = lines.some(line => CONTEXT_DIRECTIVE.test(line.trim()));
  if (!hasContextDirective) {
    return {
      mode: 'legacy',
      valid: true,
      document: emptyLoreContext(),
      diagnostics: [{
        line: 1,
        severity: 'warning',
        code: 'LEGACY_CONTEXT',
        message: 'No Rune context directives found; use the existing inline Rune parser.',
      }],
    };
  }

  const diagnostics: LoreContextDiagnostic[] = [];
  const nodes: LoreContextNode[] = [];
  const edges: LoreContextEdge[] = [];
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  let versionSeen = false;
  let simulationState: LoreSimulationState | null = null;
  let simulationStateSeen = false;
  let activeEvent: LoreActiveEvent | null = null;
  let activeEventSeen = false;
  let memoryReferences: LoreMemoryReference[] = [];
  let memoryReferencesSeen = false;
  let shadowBlock: LoreShadowBlock | undefined;
  let shadowBlockSeen = false;
  let packetMeta: RunePacketMeta | undefined;
  let packetMetaSeen = false;
  let packetPayload: RunePacketPayload | undefined;
  let packetPayloadSeen = false;

  const error = (line: number, code: LoreContextDiagnostic['code'], message: string) => {
    diagnostics.push({ line, severity: 'error', code, message });
  };

  lines.forEach((sourceLine, index) => {
    const lineNumber = index + 1;
    const line = sourceLine.trim();
    if (!line || line.startsWith('//')) return;
    if (
      line.startsWith('@RUNE_CONTEXT') ||
      line.startsWith('@CONTEXT') ||
      line.startsWith('@LORE_CONTEXT')
    ) {
      const match = /^@(?:RUNE_CONTEXT|CONTEXT|LORE_CONTEXT)\s+(\d+)$/.exec(line);
      if (!match) return error(lineNumber, 'UNSUPPORTED_VERSION', 'Expected @RUNE_CONTEXT 1.');
      if (versionSeen) return error(lineNumber, 'DUPLICATE_BLOCK', 'Rune context version may appear only once.');
      versionSeen = true;
      if (Number(match[1]) !== LORE_CONTEXT_VERSION) {
        error(lineNumber, 'UNSUPPORTED_VERSION', `Unsupported Rune context version ${match[1]}.`);
      }
      return;
    }

    const directive = CONTEXT_DIRECTIVE.exec(line)?.[1];
    if (!directive) {
      const unknown = KNOWN_DIRECTIVE.exec(line)?.[1];
      if (unknown) error(lineNumber, 'UNKNOWN_DIRECTIVE', `Unknown context directive @${unknown}.`);
      return;
    }
    try {
      const value = parseJson(line, `@${directive}`);
      if (directive === 'PACKET_META') {
        if (packetMetaSeen) return error(lineNumber, 'DUPLICATE_BLOCK', 'Packet metadata may appear only once.');
        packetMetaSeen = true;
        const parsed = parsePacketMeta(value);
        if (!parsed) error(lineNumber, 'INVALID_PACKET_META', 'Packet metadata failed RunePacketMeta schema validation.');
        else packetMeta = parsed;
      } else if (directive === 'PACKET_PAYLOAD') {
        if (packetPayloadSeen) return error(lineNumber, 'DUPLICATE_BLOCK', 'Packet payload may appear only once.');
        packetPayloadSeen = true;
        if (!isRecord(value)) error(lineNumber, 'INVALID_PACKET_PAYLOAD', 'Packet payload must be a JSON object.');
        else packetPayload = canonicalizeJsonValue(value) as RunePacketPayload;
      } else if (directive === 'NODE') {
        const node = parseNode(value);
        if (!node) return error(lineNumber, 'INVALID_NODE', 'Node requires id, type, label, scalar canonicalFacts, string tags, and 0..1 utilities.');
        if (nodeIds.has(node.id)) return error(lineNumber, 'DUPLICATE_NODE', `Duplicate node id ${node.id}.`);
        nodeIds.add(node.id);
        nodes.push(node);
      } else if (directive === 'EDGES') {
        const values = Array.isArray(value) ? value : [value];
        for (const candidate of values) {
          const edge = parseEdge(candidate);
          if (!edge) {
            error(lineNumber, 'INVALID_EDGE', 'Edge requires source, relation, target, and a valid direction.');
            continue;
          }
          if (edgeIds.has(edge.id)) {
            error(lineNumber, 'DUPLICATE_EDGE', `Duplicate edge id ${edge.id}.`);
            continue;
          }
          edgeIds.add(edge.id);
          edges.push(edge);
        }
      } else if (directive === 'SIMULATION_STATE') {
        if (simulationStateSeen) return error(lineNumber, 'DUPLICATE_BLOCK', 'Simulation state may appear only once.');
        simulationStateSeen = true;
        simulationState = parseSimulationState(value);
        if (!simulationState) error(lineNumber, 'INVALID_SIMULATION_STATE', 'Simulation state requires cycleId, non-negative cycleIndex, and integer seed.');
      } else if (directive === 'ACTIVE_EVENT') {
        if (activeEventSeen) return error(lineNumber, 'DUPLICATE_BLOCK', 'Active event may appear only once.');
        activeEventSeen = true;
        activeEvent = parseActiveEvent(value);
        if (!activeEvent) error(lineNumber, 'INVALID_ACTIVE_EVENT', 'Active event requires id, type, subjectId, participantIds, and scalar facts.');
      } else if (directive === 'MEMORY_REFERENCES') {
        if (memoryReferencesSeen) return error(lineNumber, 'DUPLICATE_BLOCK', 'Memory references may appear only once.');
        memoryReferencesSeen = true;
        const parsed = parseMemoryReferences(value);
        if (!parsed) error(lineNumber, 'INVALID_MEMORY_REFERENCES', 'Memory references require id, summary, and sourceEventIds.');
        else memoryReferences = parsed;
      } else if (directive === 'SHADOW') {
        if (shadowBlockSeen) return error(lineNumber, 'DUPLICATE_BLOCK', 'Shadow block may appear only once.');
        shadowBlockSeen = true;
        if (
          !isRecord(value) ||
          typeof value.purpose !== 'string' ||
          typeof value.systemNote !== 'string' ||
          !isRecord(value.fields)
        ) {
          error(lineNumber, 'INVALID_SHADOW', 'Shadow block requires purpose, systemNote, and string fields.');
        } else {
          shadowBlock = {
            purpose: value.purpose,
            systemNote: value.systemNote,
            fields: Object.fromEntries(
              Object.entries(value.fields)
                .sort(([a], [b]) => compareCodeUnit(a, b))
                .map(([k, v]) => [k, String(v ?? '')]),
            ),
          };
        }
      }
    } catch (caught) {
      error(lineNumber, 'MALFORMED_JSON', caught instanceof Error ? caught.message : 'Malformed JSON payload.');
    }
  });

  if (!versionSeen) error(1, 'MISSING_VERSION', 'Context documents must begin with @RUNE_CONTEXT 1.');
  if (packetMeta) {
    const metaErr = validatePacketMetaInvariants(packetMeta);
    if (metaErr) error(1, 'INVALID_PACKET_META', metaErr);
    if (packetPayload) {
      const payloadErr = validateTypedPacketPayload(packetMeta, packetPayload);
      if (payloadErr) error(1, 'INVALID_PACKET_PAYLOAD', payloadErr);
    }
  }
  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      error(1, 'INVALID_EDGE', `Edge ${edge.id} references a missing node.`);
    }
  }
  const document: LoreContextDocument = {
    version: LORE_CONTEXT_VERSION,
    nodes,
    edges,
    simulationState,
    activeEvent,
    memoryReferences,
    ...(shadowBlock ? { shadowBlock } : {}),
    ...(packetMeta ? { packetMeta } : {}),
    ...(packetPayload ? { packetPayload } : {}),
  };
  return {
    mode: 'context',
    valid: !diagnostics.some(diagnostic => diagnostic.severity === 'error'),
    document,
    diagnostics,
  };
}

/** Domain-neutral alias accepting `@RUNE_CONTEXT 1`, `@CONTEXT 1`, and legacy `@LORE_CONTEXT 1`. */
export const parseRuneContext = parseLoreContext;
