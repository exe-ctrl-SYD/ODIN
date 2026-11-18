import type { SourceSpan } from './types';

export const LORESCRIPT_SOURCE_VERSION = '3.0' as const;

export type SourceNodeKind =
  | 'card'
  | 'section'
  | 'field'
  | 'metadata'
  | 'typed-header'
  | 'comment'
  | 'relationship'
  | 'blank'
  | 'prose'
  | 'unknown';

export interface SourceDiagnostic {
  code:
    | 'duplicate-node-id'
    | 'missing-stable-id'
    | 'unterminated-multiline'
    | 'malformed-section'
    | 'patch-target-not-found'
    | 'ambiguous-patch-target'
    | 'overlapping-patch';
  severity: 'error' | 'warning';
  message: string;
  source?: SourceSpan;
  nodeId?: string;
  repair?: string;
}

interface SourceNodeBase {
  id: string;
  kind: SourceNodeKind;
  span: SourceSpan;
  raw: string;
}

export interface SourceFieldNode extends SourceNodeBase {
  kind: 'field' | 'metadata';
  key: string;
  value: string;
  section?: string;
  valueSpan: SourceSpan;
  quoted: boolean;
  multiline: boolean;
}

export interface SourceSectionNode extends SourceNodeBase {
  kind: 'section';
  name: string;
  children: readonly SourceNode[];
}

export interface SourceCardNode extends SourceNodeBase {
  kind: 'card';
  title: string;
  sig?: string;
  subjectName?: string;
  nuid?: string;
  children: readonly SourceNode[];
  fields: readonly SourceFieldNode[];
}

export interface SourceLineNode extends SourceNodeBase {
  kind: Exclude<SourceNodeKind, 'card' | 'section' | 'field' | 'metadata'>;
}

export type SourceNode =
  | SourceCardNode
  | SourceSectionNode
  | SourceFieldNode
  | SourceLineNode;

export interface SourceDocument {
  version: typeof LORESCRIPT_SOURCE_VERSION;
  sourceId: string;
  text: string;
  nodes: readonly SourceNode[];
  diagnostics: readonly SourceDiagnostic[];
}

export interface SourceFieldPatch {
  nodeId: string;
  field: string;
  section?: string;
  value: string;
}

interface Line {
  start: number;
  contentEnd: number;
  end: number;
  content: string;
}

function sourceSpan(sourceId: string, start: number, end: number, lines: Line[]): SourceSpan {
  const lineAt = (offset: number) => {
    let index = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].start <= offset) index = i;
      else break;
    }
    return { line: index + 1, column: offset - lines[index].start + 1 };
  };
  const first = lineAt(start);
  const last = lineAt(Math.max(start, end - 1));
  return {
    sourceId,
    start,
    end,
    startLine: first.line,
    startColumn: first.column,
    endLine: last.line,
    endColumn: last.column,
  };
}

function scanLines(text: string): Line[] {
  const result: Line[] = [];
  let start = 0;
  while (start < text.length) {
    const newline = text.slice(start).search(/\r\n|\n|\r/);
    if (newline < 0) {
      result.push({ start, contentEnd: text.length, end: text.length, content: text.slice(start) });
      break;
    }
    const contentEnd = start + newline;
    const newlineLength = text.startsWith('\r\n', contentEnd) ? 2 : 1;
    const end = contentEnd + newlineLength;
    result.push({ start, contentEnd, end, content: text.slice(start, contentEnd) });
    start = end;
  }
  if (text.length === 0) result.push({ start: 0, contentEnd: 0, end: 0, content: '' });
  return result;
}

function nodeId(kind: string, span: SourceSpan, suffix = ''): string {
  return `${kind}:${span.sourceId}:${span.start}${suffix ? `:${suffix}` : ''}`;
}

function cardStartKind(content: string): 'heading' | 'typed' | undefined {
  const trimmed = content.trim();
  if (/^#\s+.+$/.test(trimmed)) return 'heading';
  if (/^@[A-Za-z_][A-Za-z0-9_]*:\[\[[^\]]+\]\]/.test(trimmed)) return 'typed';
  return undefined;
}

function lineNode(
  kind: SourceLineNode['kind'],
  line: Line,
  sourceId: string,
  lines: Line[],
): SourceLineNode {
  const span = sourceSpan(sourceId, line.start, line.end, lines);
  return { id: nodeId(kind, span), kind, span, raw: '' };
}

function parseCard(
  text: string,
  lines: Line[],
  startIndex: number,
  endIndex: number,
  sourceId: string,
  diagnostics: SourceDiagnostic[],
): SourceCardNode {
  const startLine = lines[startIndex];
  const end = lines[endIndex - 1]?.end ?? startLine.end;
  const span = sourceSpan(sourceId, startLine.start, end, lines);
  const cardLines = lines.slice(startIndex, endIndex);
  const first = startLine.content.trim();
  const titleMatch = first.match(/^#\s+(.+)$/);
  const typedMatch = first.match(/^@([A-Za-z_][A-Za-z0-9_]*):\[\[([^\]]+)\]\]/);
  let title = titleMatch?.[1]?.trim() ?? typedMatch?.[2]?.trim() ?? 'Untitled';
  let sig = typedMatch?.[1];
  let subjectName: string | undefined = typedMatch?.[2];
  let nuid: string | undefined;
  const children: SourceNode[] = [];
  const fields: SourceFieldNode[] = [];
  let activeSection: SourceSectionNode | undefined;
  let i = 1;

  const addChild = (child: SourceNode) => {
    if (activeSection) {
      const sectionChildren = [...activeSection.children, child];
      activeSection = { ...activeSection, children: sectionChildren, span: { ...activeSection.span, end: child.span.end }, raw: '' };
      children[children.length - 1] = activeSection;
    } else {
      children.push(child);
    }
    if (child.kind === 'field' || child.kind === 'metadata') fields.push(child);
  };

  while (i < cardLines.length) {
    const line = cardLines[i];
    const trimmed = line.content.trim();
    const span = sourceSpan(sourceId, line.start, line.end, lines);
    if (/^::.*::$/.test(trimmed)) {
      const match = trimmed.match(/^::(.*?)::$/);
      if (!match || !match[1].trim()) {
        diagnostics.push({ code: 'malformed-section', severity: 'error', message: 'Section header must have a name.', source: span, repair: 'Use ::Section Name::.' });
      } else {
        activeSection = { id: nodeId('section', span, match[1].trim()), kind: 'section', name: match[1].trim(), span, raw: '', children: [] };
        children.push(activeSection);
      }
      i += 1;
      continue;
    }
    if (trimmed === '') {
      addChild({ ...lineNode('blank', line, sourceId, lines), raw: text.slice(line.start, line.end) });
      i += 1;
      continue;
    }
    if (/^\/\//.test(trimmed)) {
      addChild({ ...lineNode('comment', line, sourceId, lines), raw: text.slice(line.start, line.end) });
      i += 1;
      continue;
    }
    const typedHeader = trimmed.match(/^@([A-Za-z_][A-Za-z0-9_]*):\[\[([^\]]+)\]\]$/);
    if (typedHeader) {
      sig = typedHeader[1];
      subjectName = typedHeader[2];
      addChild({ ...lineNode('typed-header', line, sourceId, lines), raw: text.slice(line.start, line.end) });
      i += 1;
      continue;
    }
    const metadataMatch = line.content.match(/^\s*(nexus_uid|tags)\s*:\s*(.*?)\s*$/i);
    const fieldMatch = line.content.match(/^\s*([^:]+?)\s*:\s*(.*)$/);
    if (metadataMatch || fieldMatch) {
      const match = metadataMatch ?? fieldMatch!;
      const key = match[1].trim();
      const rawValue = match[2];
      const colon = line.content.indexOf(':');
      const valueStartInLine = colon + 1 + (line.content.slice(colon + 1).length - line.content.slice(colon + 1).trimStart().length);
      const valueStart = line.start + valueStartInLine;
      if (rawValue.startsWith('"""')) {
        const inlineAfterOpen = rawValue.slice(3);
        const contentStart = inlineAfterOpen.length > 0 ? valueStart + 3 : line.end;
        let closeIndex = i;
        let closeOffset = line.contentEnd;
        let foundClose = rawValue.slice(3).includes('"""');
        if (foundClose) closeOffset = valueStart + 3 + rawValue.slice(3).indexOf('"""');
        while (!foundClose && closeIndex + 1 < cardLines.length) {
          closeIndex += 1;
          const candidate = cardLines[closeIndex];
          const marker = candidate.content.indexOf('"""');
          if (marker >= 0) {
            foundClose = true;
            closeOffset = candidate.start + marker;
          }
        }
        if (!foundClose) {
          diagnostics.push({ code: 'unterminated-multiline', severity: 'error', message: `Field "${key}" has no closing triple quote.`, source: span, repair: 'Add a closing """.' });
          closeOffset = cardLines[cardLines.length - 1]?.contentEnd ?? line.contentEnd;
        }
        const valueSpan = sourceSpan(sourceId, contentStart, closeOffset, lines);
        const fieldSpan = sourceSpan(sourceId, line.start, cardLines[closeIndex].end, lines);
        const value = text.slice(contentStart, closeOffset);
        const field: SourceFieldNode = {
          id: nodeId('field', fieldSpan, key),
          kind: metadataMatch ? 'metadata' : 'field',
          key,
          value,
          section: activeSection?.name,
          span: fieldSpan,
          raw: '',
          valueSpan,
          quoted: false,
          multiline: true,
        };
        addChild(field);
        if (key.toLowerCase() === 'nexus_uid') nuid = value.trim();
        i = closeIndex + 1;
        continue;
      }
      const quoted = rawValue.startsWith('"') && rawValue.endsWith('"') && rawValue.length >= 2;
      const value = quoted ? rawValue.slice(1, -1).replace(/\\"/g, '"') : rawValue;
      const fieldSpan = sourceSpan(sourceId, line.start, line.end, lines);
      const field: SourceFieldNode = {
        id: nodeId('field', fieldSpan, key),
        kind: metadataMatch ? 'metadata' : 'field',
        key,
        value,
        section: activeSection?.name,
        span: fieldSpan,
        raw: '',
        valueSpan: sourceSpan(sourceId, valueStart, line.contentEnd, lines),
        quoted,
        multiline: false,
      };
      addChild(field);
      if (key.toLowerCase() === 'nexus_uid') nuid = value.trim();
      if (key.toLowerCase() === 'title') title = value;
      i += 1;
      continue;
    }
    const relationship = trimmed.match(/^\[\[([^\]]+)\]\]\s*(<<|>>)\s*([^<>]+?)\s*(<<|>>)\s*\[\[([^\]]+)\]\]$/);
    if (relationship) {
      addChild({ ...lineNode('relationship', line, sourceId, lines), raw: text.slice(line.start, line.end) });
    } else {
      addChild({ ...lineNode('unknown', line, sourceId, lines), raw: text.slice(line.start, line.end) });
    }
    i += 1;
  }

  if (typedMatch) {
    sig = typedMatch[1];
    subjectName = typedMatch[2];
  }
  const finalId = nuid ? `card:${nuid}` : nodeId('card', span);
  if (!nuid) diagnostics.push({ code: 'missing-stable-id', severity: 'warning', message: `Card "${title}" has no nexus_uid; its source-position ID is provisional.`, source: span, nodeId: finalId, repair: 'Add nexus_uid to give the Card a stable identity.' });
  const card: SourceCardNode = {
    id: finalId,
    kind: 'card',
    title,
    ...(sig ? { sig } : {}),
    ...(subjectName ? { subjectName } : {}),
    ...(nuid ? { nuid } : {}),
    span,
    raw: text.slice(span.start, span.end),
    children,
    fields,
  };
  return card;
}

function hydrateRaw(node: SourceNode, text: string): SourceNode {
  if (node.kind === 'card') {
    return { ...node, raw: text.slice(node.span.start, node.span.end), children: node.children.map((child) => hydrateRaw(child, text)), fields: node.fields.map((field) => hydrateRaw(field, text) as SourceFieldNode) };
  }
  if (node.kind === 'section') return { ...node, raw: text.slice(node.span.start, node.span.end), children: node.children.map((child) => hydrateRaw(child, text)) };
  return { ...node, raw: text.slice(node.span.start, node.span.end) };
}

export function parseLoreScriptSource(text: string, sourceId = 'source'): SourceDocument {
  const lines = scanLines(text);
  const diagnostics: SourceDiagnostic[] = [];
  const nodes: SourceNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const startKind = cardStartKind(lines[i].content);
    if (startKind) {
      const start = i;
      i += 1;
      let inTripleQuote = false;
      while (i < lines.length) {
        const nextKind = cardStartKind(lines[i].content);
        if (!inTripleQuote && (nextKind === 'heading' || (startKind === 'typed' && nextKind === 'typed'))) break;
        const tripleQuoteCount = lines[i].content.match(/"""/g)?.length ?? 0;
        if (tripleQuoteCount % 2 === 1) inTripleQuote = !inTripleQuote;
        i += 1;
      }
      const card = parseCard(text, lines, start, i, sourceId, diagnostics);
      if (nodes.some((node) => node.id === card.id)) diagnostics.push({ code: 'duplicate-node-id', severity: 'error', message: `Card ID "${card.id}" is declared more than once.`, source: card.span, nodeId: card.id, repair: 'Give each Card a unique nexus_uid.' });
      nodes.push(card);
      continue;
    }
    const line = lines[i];
    const trimmed = line.content.trim();
    const kind: SourceLineNode['kind'] = trimmed === '' ? 'blank' : /^\/\//.test(trimmed) ? 'comment' : /^\[\[.*\]\]\s*(<<|>>)/.test(trimmed) ? 'relationship' : 'prose';
    const node = lineNode(kind, line, sourceId, lines);
    nodes.push({ ...node, raw: text.slice(line.start, line.end) });
    i += 1;
  }
  const hydrated = nodes.map((node) => hydrateRaw(node, text));
  return { version: LORESCRIPT_SOURCE_VERSION, sourceId, text, nodes: hydrated, diagnostics };
}

function findFields(document: SourceDocument, patch: SourceFieldPatch): SourceFieldNode[] {
  return document.nodes
    .filter((node): node is SourceCardNode => node.kind === 'card' && node.id === patch.nodeId)
    .flatMap((card) => card.fields.filter((field) =>
      field.key === patch.field && (patch.section === undefined || field.section === patch.section)));
}

function formatPatchedValue(field: SourceFieldNode, value: string): string {
  if (field.multiline) {
    const ending = field.value.endsWith('\r\n') ? '\r\n' : field.value.endsWith('\n') ? '\n' : field.value.endsWith('\r') ? '\r' : '';
    return value + (ending && !value.endsWith(ending) ? ending : '');
  }
  if (field.quoted) return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return value;
}

export function patchLoreScriptSource(document: SourceDocument, patches: readonly SourceFieldPatch[]): SourceDocument {
  const replacements: Array<{ start: number; end: number; value: string }> = [];
  const diagnostics: SourceDiagnostic[] = [...document.diagnostics];
  for (const patch of patches) {
    const matches = findFields(document, patch);
    if (matches.length === 0) {
      diagnostics.push({ code: 'patch-target-not-found', severity: 'error', message: `Field "${patch.field}" was not found on Card "${patch.nodeId}".`, nodeId: patch.nodeId, repair: 'Refresh the source graph and select an existing field.' });
      continue;
    }
    if (matches.length > 1) {
      diagnostics.push({ code: 'ambiguous-patch-target', severity: 'error', message: `Field "${patch.field}" matches more than one source location on Card "${patch.nodeId}".`, nodeId: patch.nodeId, repair: 'Give Cards unique identities and fields unique names within each section.' });
      continue;
    }
    const field = matches[0];
    replacements.push({ start: field.valueSpan.start, end: field.valueSpan.end, value: formatPatchedValue(field, patch.value) });
  }
  replacements.sort((a, b) => a.start - b.start);
  for (let i = 1; i < replacements.length; i += 1) {
    if (replacements[i - 1].end > replacements[i].start) diagnostics.push({ code: 'overlapping-patch', severity: 'error', message: 'Source patches overlap and were not applied.', repair: 'Apply non-overlapping patches against the latest source.' });
  }
  if (diagnostics.some((diagnostic) =>
    diagnostic.code === 'patch-target-not-found' ||
    diagnostic.code === 'ambiguous-patch-target' ||
    diagnostic.code === 'overlapping-patch')) {
    return { ...document, diagnostics };
  }
  let text = document.text;
  for (let i = replacements.length - 1; i >= 0; i -= 1) {
    const replacement = replacements[i];
    text = text.slice(0, replacement.start) + replacement.value + text.slice(replacement.end);
  }
  return parseLoreScriptSource(text, document.sourceId);
}
