import type { SourceCardNode, SourceDocument, SourceFieldNode, SourceNode } from './sourceParser';
import { buildSemanticGraph, type BuildOptions, type SimpleEntry } from './builder';
import type { SemanticGraph, SourceSpan } from './types';

export interface SourceCompileOptions extends BuildOptions {
  /**
   * Materialize unknown wiki links as untyped Cards. This is the Zen-writer
   * path: naming a new thing makes it available without inventing a SIG.
   */
  autoCreateReferences?: boolean;
}

export interface SourceReference {
  name: string;
  span: SourceSpan;
  sourceNodeId: string;
}

export interface SourceCompilation {
  document: SourceDocument;
  entries: readonly SimpleEntry[];
  graph: SemanticGraph;
  references: readonly SourceReference[];
}

const WIKI_LINK_RE = /\[\[([^\][\n]+)\]\]/g;

function fieldsForCard(card: SourceCardNode): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const field of card.fields) {
    const value = field.value;
    if (field.section) {
      const section = (fields[field.section] ??= {}) as Record<string, unknown>;
      section[field.key] = value;
    } else {
      fields[field.key] = value;
    }
  }
  return fields;
}

function findField(card: SourceCardNode, key: string): SourceFieldNode | undefined {
  return card.fields.find((field) => field.key.toLocaleLowerCase() === key.toLocaleLowerCase());
}

function cardEntry(card: SourceCardNode): SimpleEntry {
  const fields = fieldsForCard(card);
  const explicitAbout = findField(card, 'about')?.value;
  const typedAbout = card.subjectName && normalizedName(card.subjectName) !== normalizedName(card.title)
    ? `[[${card.subjectName}]]`
    : undefined;
  const about = explicitAbout ?? typedAbout;
  return {
    nodeId: card.id,
    title: card.title,
    ...(card.sig ? { sig: card.sig } : {}),
    ...(card.nuid ? { nuid: card.nuid } : {}),
    ...(about ? { about } : {}),
    fields,
    sourceFields: card.fields.map((field) => ({
      id: field.section ? `${field.section}.${field.key}` : field.key,
      value: field.value,
      sourceSpan: field.span,
      sourceNodeId: field.id,
    })),
    sourceSpan: card.span,
    sourceId: card.span.sourceId,
    sourceNodeId: card.id,
  };
}

function collectReferences(document: SourceDocument): SourceReference[] {
  const references: SourceReference[] = [];
  const positionAt = (offset: number) => {
    const before = document.text.slice(0, offset);
    const parts = before.split(/\r\n|\n|\r/);
    return { line: parts.length, column: (parts[parts.length - 1]?.length ?? 0) + 1 };
  };
  const scan = (node: SourceNode) => {
    let match: RegExpExecArray | null;
    WIKI_LINK_RE.lastIndex = 0;
    while ((match = WIKI_LINK_RE.exec(node.raw)) !== null) {
      const name = match[1].trim();
      if (name) {
        const start = node.span.start + match.index;
        const end = start + match[0].length;
        const first = positionAt(start);
        const last = positionAt(Math.max(start, end - 1));
        references.push({
          name,
          span: {
            sourceId: document.sourceId,
            start,
            end,
            startLine: first.line,
            startColumn: first.column,
            endLine: last.line,
            endColumn: last.column,
          },
          sourceNodeId: node.id,
        });
      }
    }
  };
  const visit = (node: SourceNode) => {
    if (node.kind === 'card' || node.kind === 'section') {
      node.children.forEach(visit);
      return;
    }
    if (node.kind === 'comment' || node.kind === 'blank') return;
    scan(node);
  };
  document.nodes.forEach(visit);
  return references;
}

function normalizedName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

function referenceEntry(reference: SourceReference, document: SourceDocument): SimpleEntry {
  const id = `card:reference:${document.sourceId}:${normalizedName(reference.name)}`;
  return {
    nodeId: id,
    title: reference.name,
    fields: {},
    sourceSpan: reference.span,
    sourceId: document.sourceId,
    sourceNodeId: reference.sourceNodeId,
    authority: 'derived',
  };
}

function explicitNames(entries: readonly SimpleEntry[]): Set<string> {
  const names = new Set<string>();
  for (const entry of entries) {
    if (entry.title) names.add(normalizedName(entry.title));
    const nuid = entry.nuid ?? entry.nexus_uid;
    if (nuid) names.add(normalizedName(nuid));
  }
  return names;
}

/**
 * Compiles a lossless SourceDocument into the existing immutable semantic
 * graph. Source remains authoritative; generated Cards are only derived
 * identity shells for names that the author introduced through wiki links.
 */
export function compileLoreScriptSource(
  document: SourceDocument,
  options: SourceCompileOptions = {},
): SourceCompilation {
  const explicitEntries = document.nodes
    .filter((node): node is SourceCardNode => node.kind === 'card')
    .map(cardEntry);
  const entries = [...explicitEntries];
  const knownNames = explicitNames(entries);
  const references = collectReferences(document);
  const generatedNames = new Set<string>();

  if (options.autoCreateReferences !== false) {
    for (const reference of references) {
      const nameKey = normalizedName(reference.name);
      if (knownNames.has(nameKey) || generatedNames.has(nameKey)) continue;
      entries.push(referenceEntry(reference, document));
      generatedNames.add(nameKey);
    }
  }

  const graph = buildSemanticGraph({ entries }, {
    ...options,
    sourceId: options.sourceId ?? document.sourceId,
  });
  return { document, entries, graph, references };
}
