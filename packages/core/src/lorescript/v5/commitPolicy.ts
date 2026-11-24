// @target: /packages/core/src/lorescript/v5/commitPolicy.ts [new file] | @lang: typescript | @theory: Compiler Theory
// @intent: Decide which LoreScript writes may touch canon, and mark edge-introduced placeholders.

export interface LoreScriptCanonProgram {
  readonly ok: boolean;
  readonly forks?: readonly { readonly autoMerge?: boolean }[];
  readonly concepts?: readonly unknown[];
  readonly bundle?: { readonly scopes?: readonly unknown[] };
}

export interface LoreScriptCanonPlan {
  readonly writeEdges: boolean;
  readonly writeScopes: boolean;
  readonly writeConcepts: boolean;
  readonly stageScopesOnFork: boolean;
  readonly stageConceptsOnFork: boolean;
  readonly runDeclaredForks: boolean;
  readonly reason: 'program_not_ok' | 'speculative_fork' | 'direct';
}

/**
 * Failed programs write nothing.
 * Speculative entry points (chat, ingest, `/api/lorescript/run` without an explicit apply)
 * keep intentional edges, including TBD cards for unknown names, and stage @SCOPE / @CONCEPT
 * on a fork. Those staged writes reach canon only when an @FORK sets auto_merge and passes.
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
      stageScopesOnFork: false,
      stageConceptsOnFork: false,
      runDeclaredForks: false,
      reason: 'program_not_ok',
    };
  }
  const speculative = options.speculative !== false;
  const hasScopes = (program.bundle?.scopes?.length ?? 0) > 0;
  const hasConcepts = (program.concepts?.length ?? 0) > 0;
  const hasForks = (program.forks?.length ?? 0) > 0;
  if (!speculative) {
    return {
      writeEdges: true,
      writeScopes: true,
      writeConcepts: true,
      stageScopesOnFork: false,
      stageConceptsOnFork: false,
      runDeclaredForks: hasForks,
      reason: 'direct',
    };
  }
  return {
    writeEdges: true,
    writeScopes: false,
    writeConcepts: false,
    stageScopesOnFork: hasScopes,
    stageConceptsOnFork: hasConcepts,
    runDeclaredForks: hasForks,
    reason: 'speculative_fork',
  };
}

export function speculativeForkMayMerge(
  program: LoreScriptCanonProgram,
  verdicts: readonly string[],
): boolean {
  const wantsMerge = (program.forks ?? []).some((fork) => fork.autoMerge === true);
  return wantsMerge && verdicts.some((verdict) => verdict === 'passed');
}

export function edgeIntroducedCardFields(
  source: string,
  label: string,
): { status: 'tbd'; created_by: 'edge'; source_span?: string } {
  const fields: { status: 'tbd'; created_by: 'edge'; source_span?: string } = {
    status: 'tbd',
    created_by: 'edge',
  };
  if (!source || !label) return fields;
  const needle = `[[${label}]]`;
  const at = source.indexOf(needle);
  if (at < 0) return fields;
  return { ...fields, source_span: `${at}:${at + needle.length}` };
}
