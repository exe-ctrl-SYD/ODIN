// @target: /packages/core/src/lorescript/v5/commitPolicy.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Decide which LoreScript writes may touch canon, and mark edge-introduced placeholders.

export interface LoreScriptCanonProgram {
  readonly ok: boolean;
  readonly edges?: readonly unknown[];
  readonly forks?: readonly { readonly autoMerge?: boolean }[];
  readonly concepts?: readonly unknown[];
  readonly bundle?: { readonly scopes?: readonly unknown[] };
}

export interface LoreScriptCanonPlan {
  readonly writeEdges: boolean;
  readonly writeScopes: boolean;
  readonly writeConcepts: boolean;
  readonly stageEdgesOnFork?: boolean;
  readonly stageScopesOnFork: boolean;
  readonly stageConceptsOnFork: boolean;
  readonly runDeclaredForks: boolean;
  readonly reason: 'program_not_ok' | 'speculative_fork' | 'direct';
}

/**
 * Failed programs write nothing.
 * Speculative entry points (chat, ingest, `/api/lorescript/run` without an explicit apply)
 * must NOT write canon links directly: edges, @SCOPE, and @CONCEPT stage on a fork and
 * reach canon only when an @FORK sets auto_merge and passes.
 */
export function planLoreScriptCanonCommit(
  program: LoreScriptCanonProgram,
  options: { speculative?: boolean } = {},
): LoreScriptCanonPlan {
  if (!program.ok) {
    return {
      writeEdges: false,
      writeScopes: false,
      writeConcepts: false,
      stageEdgesOnFork: false,
      stageScopesOnFork: false,
      stageConceptsOnFork: false,
      runDeclaredForks: false,
      reason: 'program_not_ok',
    };
  }
  const speculative = options.speculative !== false;
  const hasEdges = (program.edges?.length ?? 0) > 0;
  const hasScopes = (program.bundle?.scopes?.length ?? 0) > 0;
  const hasConcepts = (program.concepts?.length ?? 0) > 0;
  const hasForks = (program.forks?.length ?? 0) > 0;
  if (!speculative) {
    return {
      writeEdges: true,
      writeScopes: true,
      writeConcepts: true,
      stageEdgesOnFork: false,
      stageScopesOnFork: false,
      stageConceptsOnFork: false,
      runDeclaredForks: hasForks,
      reason: 'direct',
    };
  }
  return {
    writeEdges: false,
    writeScopes: false,
    writeConcepts: false,
    stageEdgesOnFork: hasEdges,
    stageScopesOnFork: hasScopes,
    stageConceptsOnFork: hasConcepts,
    runDeclaredForks: hasForks,
    reason: 'speculative_fork',
  };
}

export function speculativeForkMayMerge(
  program: LoreScriptCanonProgram,
  verdicts: readonly string[],
  options: { speculative?: boolean; allowAutoMerge?: boolean } = {},
): boolean {
  if (options.speculative !== false && options.allowAutoMerge !== true) {
    return false;
  }
  const wantsMerge = (program.forks ?? []).some((fork) => fork.autoMerge === true);
  return wantsMerge && verdicts.some((verdict) => verdict === 'passed');
}

export interface EdgePlaceholderFields {
  status: 'tbd';
  created_by: 'edge';
  source_doc: string;
  source_start: number;
  source_end: number;
  source_span?: string;
}

/**
 * Placeholder card for a name that appears only as an edge endpoint.
 * The span is a character range in `source`, or the explicit range when the
 * caller already knows where the name sat in a document.
 */
export function edgeIntroducedCardFields(
  source: string,
  label: string,
  located?: { sourceDoc?: string; start?: number; end?: number },
): EdgePlaceholderFields {
  const sourceDoc = located?.sourceDoc?.trim() || 'lorescript';
  let start = located?.start;
  let end = located?.end;
  if ((start === undefined || end === undefined) && source && label) {
    const needle = `[[${label}]]`;
    const at = source.indexOf(needle);
    if (at >= 0) {
      start = at;
      end = at + needle.length;
    }
  }
  const fields: EdgePlaceholderFields = {
    status: 'tbd',
    created_by: 'edge',
    source_doc: sourceDoc,
    source_start: start ?? -1,
    source_end: end ?? -1,
  };
  if (start !== undefined && end !== undefined && start >= 0 && end >= start) {
    fields.source_span = `${start}:${end}`;
  }
  return fields;
}
