import type {
  AuthorityLayer, CardNode, CodexNode, DeckNode, Diagnostic, FieldRecord, MembershipReference,
  NuidSubject, Provenance, Reference, SemanticGraph, SemanticNode, SourceSpan,
} from './types';
import { LORESCRIPT_V3_VERSION } from './types';

export interface ToolkitSig { sig: string; label?: string; [key: string]: unknown }
export type SigLookup = (sig: string) => ToolkitSig | undefined;
export interface SimpleEntry {
  id?: string | number; nodeId?: string; title?: string; name?: string; type?: string; sig?: string;
  nuid?: string; nexus_uid?: string; deckId?: string | number; setId?: string | number;
  aliases?: string[]; about?: string | Reference; fields?: Record<string, unknown>;
  sourceSpan?: SourceSpan; sourceId?: string; sourceNodeId?: string; authority?: AuthorityLayer;
  sourceFields?: Array<{ id: string; value: unknown; sourceSpan: SourceSpan; sourceNodeId?: string }>;
}
export interface SimpleDeck {
  id?: string | number; nodeId?: string; title?: string; name?: string;
  cardIds?: Array<string | number>; entryIds?: Array<string | number>; members?: Array<string | number>;
  setId?: string | number; sourceSpan?: SourceSpan; sourceId?: string;
}
export interface SimpleCodex {
  id?: string | number; nodeId?: string; title?: string; name?: string;
  members?: Array<string | number>; deckIds?: Array<string | number>; cardIds?: Array<string | number>;
  sourceSpan?: SourceSpan; sourceId?: string;
}
export interface BuildInput {
  entries?: readonly SimpleEntry[]; decks?: readonly SimpleDeck[];
  sets?: readonly SimpleCodex[]; codices?: readonly SimpleCodex[];
}
export interface BuildOptions { sigLookup?: SigLookup; sourceId?: string; revision?: string }

const key = (value: string | number) => String(value);
const titleOf = (item: { title?: string; name?: string }, fallback: string) =>
  String(item.title ?? item.name ?? fallback);
const spanOf = (item: { sourceSpan?: SourceSpan }, sourceId: string) => item.sourceSpan;
const provenance = (item: { sourceSpan?: SourceSpan; sourceId?: string; sourceNodeId?: string; authority?: AuthorityLayer }, fallback: string, revision?: string): Provenance => ({
  sourceId: item.sourceId ?? item.sourceSpan?.sourceId ?? fallback,
  ...(item.sourceNodeId ? { sourceNodeId: item.sourceNodeId } : {}),
  ...(item.sourceSpan ? { source: item.sourceSpan } : {}),
  authority: item.authority ?? 'authored', ...(revision ? { revision } : {}),
});
const nestedString = (record: Record<string, unknown> | undefined, names: string[]): string | undefined => {
  if (!record) return undefined;
  for (const name of names) if (typeof record[name] === 'string' && record[name]) return record[name] as string;
  for (const value of Object.values(record)) if (value && typeof value === 'object') {
    const found = nestedString(value as Record<string, unknown>, names); if (found) return found;
  }
  return undefined;
};
const freeze = <T>(value: T): T => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value as Record<string, unknown>)) freeze(child);
  return value;
};
const clone = <T>(value: T): T => {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => clone(item)) as T;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) result[key] = clone(child);
  return result as T;
};
const reference = (value: string | Reference): Reference => {
  if (typeof value !== 'string') return {
    authored: value.authored, kind: value.kind, state: 'dangling', candidates: [],
  };
  const authored = value.trim();
  const bracket = authored.match(/^\[\[(.+)\]\]$/);
  const spelling = bracket?.[1] ?? authored;
  const kind = spelling.includes('-') && /^[A-Z0-9-]+$/.test(spelling) ? 'nuid' : 'human';
  return { authored, kind, state: 'dangling', candidates: [] };
};

/** Two-pass deterministic builder. Inputs are only read; all graph values are fresh. */
export function buildSemanticGraph(input: BuildInput, options: BuildOptions = {}): SemanticGraph {
  const diagnostics: Diagnostic[] = [];
  const entries = [...input.entries ?? []], decks = [...input.decks ?? []];
  const codexInputs = [...input.codices ?? [], ...input.sets ?? []];
  type Declaration<T> = { input: T; id: string; kind: 'card' | 'deck' | 'codex'; accepted: boolean };
  const entryDeclarations: Declaration<SimpleEntry>[] = [], deckDeclarations: Declaration<SimpleDeck>[] = [], codexDeclarations: Declaration<SimpleCodex>[] = [];
  const byId = new Map<string, SemanticNode>();
  const subjects: NuidSubject[] = [], nodes: SemanticNode[] = [];
  const subjectCards = new Map<string, string[]>();
  const cardTitles = new Map<string, string[]>();
  const allocate = (explicit: string | number | undefined, kind: string, title: string, span?: SourceSpan, nuid?: string) => {
    const supplied = explicit == null ? undefined : key(explicit);
    const stable = supplied ?? `${kind}:${span?.sourceId ?? options.sourceId ?? 'source'}:${span?.start ?? ''}:${span?.end ?? ''}:${title}:${nuid ?? ''}`;
    if (!supplied) diagnostics.push({ code: 'missing-stable-id', severity: 'warning', message: `${kind} "${title}" has no stable ID; provide nodeId or id.`, source: span, repair: 'Add a stable nodeId.' });
    return stable;
  };
  const add = (node: SemanticNode) => {
    if (byId.has(node.id)) diagnostics.push({ code: 'duplicate-node-id', severity: 'error', nodeId: node.id, source: node.provenance.source, message: `Node ID "${node.id}" is declared more than once.`, repair: 'Give each semantic node a stable unique ID.' });
    else { byId.set(node.id, node); nodes.push(node); return true; }
    return false;
  };
  const entryNuid = (entry: SimpleEntry) => entry.nuid ?? entry.nexus_uid ?? nestedString(entry.fields, ['nuid', 'nexus_uid']);
  // Pass one: IDs and Cards, then container shells. No relationship is resolved here.
  entries.forEach((entry) => {
    const nuid = entryNuid(entry), id = allocate(entry.nodeId ?? entry.id, 'card', titleOf(entry, 'Untitled'), spanOf(entry, options.sourceId ?? 'entries'), nuid);
    const span = spanOf(entry, options.sourceId ?? 'entries'), sig = String(entry.sig ?? entry.type ?? '').trim().toUpperCase();
    if (sig && options.sigLookup && !options.sigLookup(sig)) diagnostics.push({ code: 'unknown-sig', severity: 'error', nodeId: id, source: span, message: `SIG "${sig}" is not present in the toolkit catalog.`, repair: 'Use a SIG from the toolkit catalog.' });
    const subject = nuid ? { nuid: String(nuid), name: titleOf(entry, id), aliases: entry.aliases } : undefined;
    const fieldRecords: FieldRecord[] = entry.sourceFields
      ? entry.sourceFields.map((field) => ({
        id: field.id,
        value: clone(field.value),
        authority: entry.authority ?? 'authored',
        provenance: clone(provenance({
          sourceId: entry.sourceId,
          sourceSpan: field.sourceSpan,
          sourceNodeId: field.sourceNodeId,
          authority: entry.authority,
        }, options.sourceId ?? 'entries', options.revision)),
        source: clone(field.sourceSpan),
      }))
      : Object.entries(entry.fields ?? {}).map(([fieldId, value]) => ({
        id: fieldId, value: clone(value), authority: entry.authority ?? 'authored', provenance: clone(provenance(entry, options.sourceId ?? 'entries', options.revision)), ...(span ? { source: clone(span) } : {}),
      }));
    const node: CardNode = { kind: 'card', id, ...(sig ? { sig } : {}), title: titleOf(entry, id), ...(subject ? { subject: clone(subject) } : {}), ...(entry.about ? { about: reference(entry.about) } : {}),
      fields: clone(entry.fields ?? {}), fieldRecords, provenance: clone(provenance(entry, options.sourceId ?? 'entries', options.revision)) };
    const acceptedNode = add(node);
    entryDeclarations.push({ input: entry, id, kind: 'card', accepted: acceptedNode });
    if (acceptedNode && subject) {
      if (subjects.some((s) => s.nuid === subject.nuid)) diagnostics.push({ code: 'duplicate-nuid-subject', severity: 'error', nodeId: id, source: span, message: `NUID subject "${subject.nuid}" is declared more than once.` });
      else subjects.push(clone(subject));
      subjectCards.set(subject.nuid, [...subjectCards.get(subject.nuid) ?? [], id]);
    }
    if (acceptedNode) {
      const titleKey = titleOf(entry, id).trim().toLocaleLowerCase();
      cardTitles.set(titleKey, [...cardTitles.get(titleKey) ?? [], id]);
    }
  });
  decks.forEach((deck, i) => {
    const id = allocate(deck.nodeId ?? deck.id, 'deck', titleOf(deck, `Deck ${i + 1}`), spanOf(deck, options.sourceId ?? 'decks'));
    const acceptedNode = add({ kind: 'deck', id, title: titleOf(deck, `Deck ${i + 1}`), cardIds: [], memberships: [], provenance: clone(provenance(deck, options.sourceId ?? 'decks', options.revision)) });
    deckDeclarations.push({ input: deck, id, kind: 'deck', accepted: acceptedNode });
  });
  codexInputs.forEach((codex, i) => {
    const id = allocate(codex.nodeId ?? codex.id, 'codex', titleOf(codex, `Codex ${i + 1}`), spanOf(codex, options.sourceId ?? 'codices'));
    const acceptedNode = add({ kind: 'codex', id, title: titleOf(codex, `Codex ${i + 1}`), memberIds: [], memberships: [], provenance: clone(provenance(codex, options.sourceId ?? 'codices', options.revision)) });
    codexDeclarations.push({ input: codex, id, kind: 'codex', accepted: acceptedNode });
  });
  const membership = (owner: SemanticNode, values: Array<string | number>, allowed: string[]): MembershipReference[] => values.map((raw) => {
    const authored = key(raw), target = byId.get(authored), candidates = target ? [target.id] : [];
    const state = !target ? 'dangling' : allowed.includes(target.kind) ? 'resolved' : 'invalid';
    if (!target) diagnostics.push({ code: 'dangling-membership', severity: 'error', nodeId: owner.id, source: owner.provenance.source, message: `Membership "${authored}" does not name a graph node.` });
    if (target && state === 'invalid') diagnostics.push({ code: 'invalid-containment', severity: 'error', nodeId: owner.id, source: owner.provenance.source, message: `Node "${authored}" cannot be contained by a ${owner.kind}.` });
    return { authored, kind: 'node-id', ...(target ? { targetId: target.id } : {}), state, candidates };
  });
  // Pass two: resolve all explicit and relational memberships via the pre-index.
  deckDeclarations.forEach((declaration) => {
    if (!declaration.accepted) return;
    const found = byId.get(declaration.id);
    if (!found || found.kind !== declaration.kind) return;
    const owner = found;
    const relational = entryDeclarations.filter((e) => e.accepted && e.input.deckId != null && key(e.input.deckId!) === owner.id).map((e) => e.id);
    const deck = declaration.input;
    const refs = membership(owner, [...deck.cardIds ?? [], ...deck.entryIds ?? [], ...deck.members ?? [], ...relational], ['card']);
    const valid = refs.filter((r) => r.state === 'resolved' && r.targetId).map((r) => r.targetId!);
    Object.assign(owner, { cardIds: [...new Set(valid)], memberships: refs });
  });
  codexDeclarations.forEach((declaration) => {
    if (!declaration.accepted) return;
    const found = byId.get(declaration.id);
    if (!found || found.kind !== declaration.kind) return;
    const owner = found;
    const codex = declaration.input;
    const cards = entryDeclarations.filter((e) => e.accepted && e.input.setId != null && key(e.input.setId!) === owner.id).map((e) => e.id);
    const relatedDecks = deckDeclarations.filter((d) => d.accepted && d.input.setId != null && key(d.input.setId!) === owner.id).map((d) => d.id);
    const refs = membership(owner, [...codex.deckIds ?? [], ...codex.cardIds ?? [], ...codex.members ?? [], ...cards, ...relatedDecks], ['card', 'deck']);
    Object.assign(owner, { memberIds: [...new Set(refs.filter((r) => r.state === 'resolved' && r.targetId).map((r) => r.targetId!))], memberships: refs });
  });
  for (const node of nodes) if (node.kind === 'card' && node.about) {
    const ref = node.about, spelling = ref.authored.replace(/^\[\[|\]\]$/g, '');
    if (ref.kind === 'node-id') {
      const target = byId.get(spelling);
      if (!target) {
        Object.assign(ref, { state: 'dangling', candidates: [] });
        diagnostics.push({ code: 'dangling-reference', severity: 'error', nodeId: node.id, source: node.provenance.source, message: `ABOUT node "${spelling}" does not resolve.` });
        continue;
      }
      if (target.kind !== 'card' || !target.subject) {
        Object.assign(ref, { state: 'invalid', candidates: [target.id] });
        diagnostics.push({ code: 'invalid-reference', severity: 'error', nodeId: node.id, relatedNodeIds: [target.id], source: node.provenance.source, message: `ABOUT node "${spelling}" must be a subject-bearing Card.`, repair: 'Reference a Card with a declared NUID subject.' });
        continue;
      }
      Object.assign(ref, { targetId: target.id, resolvedNuid: target.subject.nuid, state: 'resolved', candidates: [target.id] });
      continue;
    }
    const exact = ref.kind === 'nuid' ? subjects.filter((s) => s.nuid === spelling) : [];
    const matches = exact.length ? exact : subjects.filter((s) => s.name === spelling || (s.aliases ?? []).includes(spelling));
    const candidateIds = [...new Set(matches.flatMap((s) => subjectCards.get(s.nuid) ?? []))];
    const titleCandidates = ref.kind === 'human' ? [...new Set(cardTitles.get(spelling.toLocaleLowerCase()) ?? [])] : [];
    const resolved = candidateIds.length === 1
      ? { targetId: matches[0].nuid, resolvedNuid: matches[0].nuid, state: 'resolved' as const, candidates: candidateIds }
      : candidateIds.length > 1
        ? { state: 'ambiguous' as const, candidates: candidateIds }
        : titleCandidates.length === 1
          ? { targetId: titleCandidates[0], state: 'resolved' as const, candidates: titleCandidates }
          : titleCandidates.length > 1
            ? { state: 'ambiguous' as const, candidates: titleCandidates }
            : { state: 'dangling' as const, candidates: [] };
    Object.assign(ref, resolved);
    if (ref.state === 'dangling') diagnostics.push({ code: 'dangling-reference', severity: 'error', nodeId: node.id, source: node.provenance.source, message: `ABOUT reference "${spelling}" does not resolve.` });
    if (ref.state === 'ambiguous') diagnostics.push({ code: 'ambiguous-human-reference', severity: 'error', nodeId: node.id, source: node.provenance.source, message: `ABOUT reference "${spelling}" matches multiple subjects.` });
  }
  return freeze({ version: LORESCRIPT_V3_VERSION, nodes, subjects, diagnostics });
}