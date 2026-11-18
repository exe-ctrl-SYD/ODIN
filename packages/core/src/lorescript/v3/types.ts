/** The additive, runtime-independent LoreScript v3 semantic contract. */
export const LORESCRIPT_V3_VERSION = '3.0' as const;

export type AuthorityLayer =
  | 'authored' | 'inherited' | 'derived' | 'runtime' | 'perceived'
  | 'believed' | 'proposed' | 'unresolved' | 'presentation' | 'historical';

export interface SourceSpan {
  sourceId: string;
  start: number;
  end: number;
  startLine?: number;
  startColumn?: number;
  endLine?: number;
  endColumn?: number;
}

export interface Provenance {
  sourceId: string;
  sourceNodeId?: string;
  source?: SourceSpan;
  authority: AuthorityLayer;
  revision?: string;
  derivationSources?: string[];
  checksum?: string;
}

export interface Diagnostic {
  code:
    | 'duplicate-node-id' | 'duplicate-nuid-subject' | 'dangling-reference'
    | 'dangling-membership' | 'ambiguous-human-reference'
    | 'invalid-containment' | 'unknown-sig' | 'missing-stable-id' | 'invalid-reference';
  severity: 'error' | 'warning';
  message: string;
  source?: SourceSpan;
  nodeId?: string;
  relatedNodeIds?: string[];
  authority?: AuthorityLayer;
  repair?: string;
}

export interface NuidSubject {
  nuid: string;
  name: string;
  aliases?: string[];
}

export interface CardNode {
  kind: 'card';
  id: string;
  /** Optional for legacy or Zen-writer Cards that have not chosen a SIG. */
  sig?: string;
  title: string;
  /** A Card's identity is distinct from the subject it describes. */
  subject?: NuidSubject;
  about?: Reference;
  fields: Readonly<Record<string, unknown>>;
  fieldRecords: readonly FieldRecord[];
  provenance: Provenance;
}

export interface DeckNode {
  kind: 'deck';
  id: string;
  title: string;
  /** IDs only: membership never copies Card semantics. */
  cardIds: readonly string[];
  memberships: readonly MembershipReference[];
  provenance: Provenance;
}

export interface CodexNode {
  kind: 'codex';
  id: string;
  title: string;
  /** A Codex may contain Decks and standalone Cards, never another Codex. */
  memberIds: readonly string[];
  memberships: readonly MembershipReference[];
  provenance: Provenance;
}

export interface Reference {
  authored: string;
  kind: 'human' | 'nuid' | 'node-id';
  targetId?: string;
  resolvedNuid?: string;
  state: 'resolved' | 'ambiguous' | 'dangling' | 'invalid';
  candidates: readonly string[];
}

export interface FieldRecord {
  id: string;
  value: unknown;
  authority: AuthorityLayer;
  provenance: Provenance;
  source?: SourceSpan;
}

export interface MembershipReference {
  authored: string;
  kind: 'node-id';
  targetId?: string;
  state: 'resolved' | 'dangling' | 'invalid';
  candidates: readonly string[];
}

export type SemanticNode = CardNode | DeckNode | CodexNode;

export interface SemanticGraph {
  version: typeof LORESCRIPT_V3_VERSION;
  nodes: readonly SemanticNode[];
  subjects: readonly NuidSubject[];
  diagnostics: readonly Diagnostic[];
}