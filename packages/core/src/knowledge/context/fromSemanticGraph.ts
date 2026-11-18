import type { CardNode, SemanticGraph } from '../../lorescript/v3/types';
import {
  LORE_CONTEXT_VERSION,
  type LoreCanonicalFacts,
  type LoreContextDocument,
  type LoreContextEdge,
  type LoreContextNode,
  type LoreScalar,
} from './types';

function flattenScalars(
  value: Readonly<Record<string, unknown>>,
  output: Record<string, LoreScalar> = {},
  prefix = '',
): Record<string, LoreScalar> {
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (child === null || typeof child === 'string' || typeof child === 'number' || typeof child === 'boolean') {
      output[path] = child as LoreScalar;
    } else if (child && typeof child === 'object' && !Array.isArray(child)) {
      flattenScalars(child as Record<string, unknown>, output, path);
    }
  }
  return output;
}

function tagsFor(card: CardNode): string[] {
  const raw = Object.entries(flattenScalars(card.fields))
    .find(([key]) => key.toLocaleLowerCase().endsWith('tags'))?.[1];
  if (Array.isArray(raw)) return raw.map(String);
  return typeof raw === 'string'
    ? raw.split(',').map((tag) => tag.trim()).filter(Boolean)
    : [];
}

function utilitiesFor(facts: LoreCanonicalFacts): Record<string, number> {
  const utilities: Record<string, number> = {};
  for (const [key, value] of Object.entries(facts)) {
    const name = key.split('.').at(-1) ?? key;
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!name.toLocaleLowerCase().startsWith('util_') || !Number.isFinite(numeric)) continue;
    utilities[name] = Math.max(0, Math.min(1, numeric > 1 ? numeric / 100 : numeric));
  }
  return utilities;
}

/** Materializes immutable runtime context from the v3 semantic graph. */
export function loreContextFromSemanticGraph(graph: SemanticGraph): LoreContextDocument {
  const cards = graph.nodes.filter((node): node is CardNode => node.kind === 'card');
  const subjectCards = new Map(cards.flatMap((card) =>
    card.subject ? [[card.subject.nuid, card.id] as const] : []));
  const nodes: LoreContextNode[] = cards.map((card) => {
    const canonicalFacts = flattenScalars(card.fields);
    return {
      id: card.id,
      type: card.sig ?? 'Card',
      label: card.title,
      canonicalFacts,
      tags: tagsFor(card),
      utilities: utilitiesFor(canonicalFacts),
    };
  });
  const edges: LoreContextEdge[] = cards.flatMap((card) => {
    if (!card.about || card.about.state !== 'resolved' || !card.about.targetId) return [];
    const target = subjectCards.get(card.about.targetId) ?? card.about.targetId;
    return [{
      id: `${card.id}::ABOUT::${target}`,
      source: card.id,
      relation: 'ABOUT',
      target,
      direction: 'forward' as const,
    }];
  });
  return {
    version: LORE_CONTEXT_VERSION,
    nodes,
    edges,
    simulationState: null,
    activeEvent: null,
    memoryReferences: [],
  };
}