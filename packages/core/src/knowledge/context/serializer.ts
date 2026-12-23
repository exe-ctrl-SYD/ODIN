import type { LoreContextDocument, RuneContextHeader } from './types';
import { compareCodeUnit } from '../../kernel/fixedMath';

function sortRecord(record: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).sort(([left], [right]) => compareCodeUnit(left, right)));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = Object.create(null);
    const keys = Object.keys(value as Record<string, unknown>).sort(compareCodeUnit);
    for (const k of keys) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = sortValue(v);
    }
    return out;
  }
  return value;
}

export function serializeLoreContext(
  document: LoreContextDocument,
  options?: { header?: RuneContextHeader },
): string {
  const header = options?.header ?? '@LORE_CONTEXT';
  const lines = [`${header} ${document.version}`];
  if (document.packetMeta) {
    const metaOut: Record<string, unknown> = {
      packetType: document.packetMeta.packetType,
      deliveryMode: document.packetMeta.deliveryMode,
      ...(document.packetMeta.fromRevision !== undefined ? { fromRevision: document.packetMeta.fromRevision } : {}),
      ...(document.packetMeta.toRevision !== undefined ? { toRevision: document.packetMeta.toRevision } : {}),
      epistemicAuthority: document.packetMeta.epistemicAuthority,
      canonMutationAllowed: false,
      contextRevision: document.packetMeta.contextRevision,
      contentHash: document.packetMeta.contentHash,
      producer: document.packetMeta.producer,
      sourceIds: [...document.packetMeta.sourceIds].sort(compareCodeUnit),
      boundaryState: document.packetMeta.boundaryState,
      epistemicPermMilli: document.packetMeta.epistemicPermMilli,
      causalPermMilli: document.packetMeta.causalPermMilli,
      ...(document.packetMeta.summaryDigest !== undefined ? { summaryDigest: document.packetMeta.summaryDigest } : {}),
      tokensIn: document.packetMeta.tokensIn,
      tokensOut: document.packetMeta.tokensOut,
      estimatedTokens: document.packetMeta.estimatedTokens,
      maxTokens: document.packetMeta.maxTokens,
      truncated: document.packetMeta.truncated,
    };
    lines.push(`@PACKET_META ${JSON.stringify(sortRecord(metaOut))}`);
  }
  if (document.packetPayload) {
    lines.push(`@PACKET_PAYLOAD ${JSON.stringify(sortValue(document.packetPayload))}`);
  }
  for (const node of [...document.nodes].sort((a, b) => compareCodeUnit(a.id, b.id))) {
    lines.push(`@NODE ${JSON.stringify({
      id: node.id,
      type: node.type,
      label: node.label,
      canonicalFacts: sortRecord(node.canonicalFacts),
      tags: [...node.tags].sort(),
      utilities: sortRecord(node.utilities),
      ...(node.zoom !== undefined ? { zoom: node.zoom } : {}),
      ...(node.boundary !== undefined ? { boundary: sortRecord(node.boundary as unknown as Record<string, unknown>) } : {}),
      ...(node.axes !== undefined ? { axes: [...node.axes] } : {}),
      ...(node.gauges !== undefined ? { gauges: node.gauges } : {}),
      ...(node.kinetics !== undefined ? { kinetics: sortRecord(node.kinetics as unknown as Record<string, unknown>) } : {}),
      ...(node.tbdCount !== undefined ? { tbdCount: node.tbdCount } : {}),
      ...(node.openTaskCount !== undefined ? { openTaskCount: node.openTaskCount } : {}),
    })}`);
  }
  if (document.edges.length > 0) {
    lines.push(`@EDGES ${JSON.stringify(
      [...document.edges]
        .sort((a, b) => compareCodeUnit(a.id, b.id))
        .map((e) => (e.axis !== undefined
          ? { id: e.id, source: e.source, relation: e.relation, target: e.target, direction: e.direction, axis: e.axis }
          : { id: e.id, source: e.source, relation: e.relation, target: e.target, direction: e.direction })),
    )}`);
  }
  if (document.simulationState) {
    lines.push(`@SIMULATION_STATE ${JSON.stringify(document.simulationState)}`);
  }
  if (document.activeEvent) {
    lines.push(`@ACTIVE_EVENT ${JSON.stringify({
      ...document.activeEvent,
      participantIds: [...document.activeEvent.participantIds].sort(),
      facts: sortRecord(document.activeEvent.facts),
    })}`);
  }
  if (document.memoryReferences.length > 0) {
    lines.push(`@MEMORY_REFERENCES ${JSON.stringify(
      [...document.memoryReferences]
        .sort((a, b) => compareCodeUnit(a.id, b.id))
        .map(reference => ({
          id: reference.id,
          summary: reference.summary,
          sourceEventIds: [...reference.sourceEventIds].sort(),
          ...(reference.contextRevision === undefined ? {} : { contextRevision: reference.contextRevision }),
          ...(reference.provenance === undefined ? {} : { provenance: reference.provenance }),
        })),
    )}`);
  }
  if (document.shadowBlock) {
    lines.push(
      `@SHADOW ${JSON.stringify({
        purpose: document.shadowBlock.purpose,
        systemNote: document.shadowBlock.systemNote,
        fields: sortRecord(document.shadowBlock.fields),
      })}`,
    );
  }
  return lines.join('\n');
}

export function serializeRuneContext(
  document: LoreContextDocument,
  options?: { header?: RuneContextHeader },
): string {
  return serializeLoreContext(document, { header: options?.header ?? '@RUNE_CONTEXT' });
}

