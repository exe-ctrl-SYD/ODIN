// @target: /packages/mcp/src/tools/cognitiveTools.ts | @lang: typescript | @theory: Symbolic Co-Processors, Dialectical Synthesis & Inward Crucible
// @intent: Implement Odin MCP tools #8-#11 (odin_solver, odin_synthesis, odin_cortex, odin_crucible) plus Zero-Token Hlidskjalf App-Only tools (_odin_ui_snapshot, _odin_ui_action).

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  BdiAgentRuntime,
  CognitiveSymbolTable,
  FactArena,
  MetacognitiveRspEngine,
  NEUTRAL_TEST_WORD_TABLES,
  SOURCE_TRUST_TIER_META,
  assessClaimPairContradiction,
  attendWorkingDesk,
  buildCsrFromWorld,
  buildEpistemicWorldIndex,
  buildWakeUpActionQueueFromWorld,
  buildYmirLoreScriptDraft,
  checkPassageContradictions,
  clampWakeUpQueueLimit,
  collapseSuperpositions,
  combineSourceEvidence,
  compareCodeUnit,
  compileBayesianNetwork,
  compileLoreScriptBayesNodes,
  compileLoreScriptConstraints,
  computeValueOfInformation,
  countCspSolutionsUpTo,
  createInfluenceFieldSet,
  createMctsTreePool,
  deriveTextPolarityForEvidence,
  detectEchoChamberTir,
  diffuseChannel,
  discoverSynthesizableClusters,
  evaluateOpticalRefraction,
  extractClaimsFromPassage,
  extractContentTerms,
  filterCardForObserver,
  formatSourceTrustTierDisplay,
  inferPosteriors,
  inferSourceTrustTier,
  injectModulationIntoArena,
  isAuthorUnfilteredRole,
  loadWorldIntoArena,
  lookupSlotFamilyValue,
  nextBestClue,
  normalizeSourceTrustTier,
  reconcileCanon,
  resolvePantheonOrganToggles,
  runCoreSleepCycleStep,
  runMctsSearch,
  runSoIsmctsSearch,
  seedChannel,
  tokenizeClaimText,
  topKInfluencedNodes,
  type BlindClueProbe,
  type CluePickerCandidate,
  type CspConstraintDef,
  type CspProblem,
  type EpistemicWorldIndex,
  type HiddenFactCandidate,
  type ObserverRole,
  type SleepConsolidationReceipt,
  type SourceTrustTier,
  type WorkingDeskVisibility,
} from '@workspace/core';
import {
  compileTyrQueryWithTemplateEar,
  extractNormalizedSourceHost,
  resolveQuarantinedSourceTier,
} from '@workspace/linguistics';
import { runYmirDraftInSandbox } from '@workspace/swarm';
import {
  ROOT_ANCHOR_NUID,
  getCardCategoryLabel,
  getCardSummary,
  isTransientCartridgeBoxCard,
  type OdinMcpSession,
} from '../headlessSession';
import { getAdjacencyForBatch, getWorldAdjacencyIndex, type WorldAdjacencySlice } from './pantheonTools';
import { isCodeStructureCard } from '../idleSleep';
import { isSleipnirEarMatch, isSleipnirMouthFailure } from '../sleipnirReflex';
import { runEpistemicTopographyScout } from '../valkyrieDiamonds';
import {
  isProposalVerifyFailure,
  runGladsheimBlackboardSolve,
  runNeuroCognitiveProposalVerify,
  runTbdFrontierScout,
  runValkyrieSelfEvolutionPass,
} from '../gladsheimBlackboard';
import { formatKvasirRefError, isKvasirRefAmbiguous, isKvasirRefFailure } from '../kvasir';
import {
  isGjallarhornAmbiguous,
  loadChangedFileContentsFromRepo,
  resolveBreakerRepoRoot,
  soundGjallarhornPlan,
} from '../gjallarhorn';
import type { McpToolDefinition, McpToolResult } from '../protocol';
import { canDirectlyCommitCanon, resolveEffectiveObserver } from '../security';
import { HLIDSKJALF_UI_URI } from '../uiApp';

interface StagedSleepReview {
  changeCount: number;
  linkCount: number;
  liveCardCount: number;
  proposalCount: number;
  approvedProposalIds: string[];
  summaries: string[];
  sinceChangeCursor: number;
  incremental: boolean;
  maxActions: number;
}

const stagedSleepBySession = new WeakMap<OdinMcpSession, StagedSleepReview>();
const lastReceiptBySession = new WeakMap<OdinMcpSession, { receipt: SleepConsolidationReceipt; role: ObserverRole }>();

function getStagedSleepPath(session: OdinMcpSession): string {
  return path.join(session.getWorkspacePaths().dir, 'odin-staged-sleep.json');
}

function saveStagedSleep(session: OdinMcpSession, review: StagedSleepReview): void {
  stagedSleepBySession.set(session, review);
  const p = getStagedSleepPath(session);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(review, null, 2), 'utf8');
}

function loadStagedSleep(session: OdinMcpSession): StagedSleepReview | null {
  const mem = stagedSleepBySession.get(session);
  if (mem) return mem;
  const p = getStagedSleepPath(session);
  if (!fs.existsSync(p)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8')) as StagedSleepReview;
    if (raw && Array.isArray(raw.approvedProposalIds) && Array.isArray(raw.summaries)) {
      stagedSleepBySession.set(session, raw);
      return raw;
    }
  } catch {
    // ignore corrupt staging file
  }
  return null;
}

function clearStagedSleep(session: OdinMcpSession): void {
  stagedSleepBySession.delete(session);
  const p = getStagedSleepPath(session);
  try {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // ignore
  }
}

function normalizeExcerptForDedup(excerpt: string | undefined): string {
  return String(excerpt ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const KNOWN_TRUST_TIERS = new Set([
  'peer-reviewed',
  'textbook',
  'report',
  'user-note',
  'unverified_claim',
  'unverified-claim',
  'rumor',
  'model',
]);

function liveCardCount(session: OdinMcpSession): number {
  let count = 0;
  for (const card of session.getWorld().cards.values()) {
    if (card && !card.deleted) count += 1;
  }
  return count;
}

function makeToolResult(
  text: string,
  structured: Record<string, unknown>,
  isError = false,
): McpToolResult {
  return {
    content: [{ type: 'text', text }],
    structuredContent: structured,
    ...(isError ? { isError: true } : {}),
  };
}

export function buildHlidskjalfUiSnapshot(
  session: OdinMcpSession,
  asObserver?: string,
  asRole?: string,
): Record<string, unknown> {
  const eff = resolveEffectiveObserver(session.security, asObserver, asRole);
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();
  const visibleCards = engine.queries.card
    .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
    .filter((c) => c.nuid !== ROOT_ANCHOR_NUID);
  const visibleSet = new Set(visibleCards.map((c) => c.nuid));

  const links = world.links
    .filter((l) => (!l.isSecret || eff.role === 'creator') && visibleSet.has(l.sourceNuid) && visibleSet.has(l.targetNuid))
    .slice(0, 48)
    .map((l) => ({
      id: l.id,
      sourceNuid: l.sourceNuid,
      targetNuid: l.targetNuid,
      rel: l.relationshipType,
      direction: l.direction,
      axis: l.axis,
    }));

  const whispers = [...world.whispers.values()]
    .filter((w) => !w.dismissed)
    .slice(0, 12)
    .map((w) => ({ id: w.id, message: w.message, targetNuid: w.targetNuid ?? null }));

  return {
    workspaceId: session.getActiveWorkspaceId(),
    mode: session.mode,
    effectiveObserver: eff.observer,
    effectiveRole: eff.role,
    readOnly: session.security.readOnly,
    cardCount: visibleCards.length,
    linkCount: links.length,
    cards: visibleCards.slice(0, 24).map((c) => ({
      nuid: c.nuid,
      title: c.title,
      sig: c.sig || c.type,
      summary: getCardSummary(c),
      boundaryState: c.boundary?.state ?? 'open',
    })),
    links,
    whispers,
    ymir: session.getYmirOrgan().getStateSnapshot(),
    crucible: session.crucible.getSovereigntySnapshot(),
  };
}

export function createCognitiveAndSindriTools(session: OdinMcpSession): McpToolDefinition[] {
  const sharedBdi = new BdiAgentRuntime();
  let lastSleepChangeCursor: number | null = null;

  // 8. ODIN_SOLVER — AC-3 CSP / WFC, Bayesian VoI, Trivet Blind nextBestClue, MCTS, CSR Influence Maps & Auto-Breaker Board
  const solverSchema = z.object({
    action: z
      .enum([
        'csp_solve',
        'bayes_voi',
        'next_best_clue',
        'mcts_search',
        'influence_diffuse',
        'breaker_plan',
        'blackboard_solve',
        'frontier_scan',
      ])
      .describe('Symbolic co-processor: CSP, Bayes VoI, clue, MCTS, blast_radius, breaker_plan.'),
    loreScriptSource: z.string().optional(),
    variables: z
      .array(z.object({ id: z.string(), domain: z.array(z.string()) }))
      .optional(),
    constraints: z
      .array(
        z.object({
          kind: z.enum([
            'all_different',
            'equal',
            'not_equal',
            'left_of',
            'right_of',
            'adjacent',
            'order_lt',
            'order_gt',
            'unary_allow',
            'unary_forbid',
          ]),
          variables: z.array(z.string()).optional(),
          variable: z.string().optional(),
          values: z.array(z.string()).optional(),
          left: z.string().optional(),
          right: z.string().optional(),
        }),
      )
      .optional(),
    cspMode: z.enum(['propagate_only', 'solve_one', 'solve_wfc']).optional(),
    queryTarget: z.string().optional().describe('Query, question, or seed ref.'),
    changedPaths: z.array(z.string()).optional(),
    evidence: z.record(z.string()).optional(),
    channel: z.enum(['tbd_uncertainty', 'causal_risk', 'attention', 'blast_radius']).optional(),
    directionMode: z.enum(['forward', 'reverse', 'bidirectional']).optional(),
    iterations: z.number().int().min(1).max(256).optional(),
    limit: z.number().int().min(1).max(25).optional(),
    mctsActions: z.array(z.record(z.unknown())).optional(),
    mctsGoal: z.record(z.unknown()).optional(),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinSolver: McpToolDefinition<typeof solverSchema> = {
    name: 'odin_solver',
    title: 'Odin Solver — CSP/WFC, Bayesian VoI, Trivet Clue Picker & MCTS',
    description:
      'Deterministic CPU solvers: CSP/WFC, Bayes VoI, nextBestClue, MCTS, blast_radius diffusion, and read-only breaker_plan.',
    schema: solverSchema,
    readOnlyHint: true,
    organGroup: 'core',
    _meta: { ui: { resourceUri: HLIDSKJALF_UI_URI } },
    handler: (args) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();
      const tbdCount = session.countVisibleTbds(eff.observer, eff.role);

      if (args.action === 'breaker_plan') {
        const changedPaths =
          args.changedPaths && args.changedPaths.length > 0
            ? args.changedPaths
            : args.queryTarget
              ? [args.queryTarget]
              : [];
        const planRes = soundGjallarhornPlan(
          world,
          { observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator },
          {
            changedPaths,
            ...(args.limit !== undefined ? { limit: args.limit } : {}),
            cartridgeShelf: session.getCartridgeShelf?.() ?? undefined,
            changedFileContents: loadChangedFileContentsFromRepo(resolveBreakerRepoRoot(), changedPaths),
          },
        );
        if (isGjallarhornAmbiguous(planRes)) {
          return formatKvasirRefError(
            { ok: false, error: 'ambiguous_ref', candidates: planRes.candidates },
            planRes.ref,
            { action: 'breaker_plan' },
          );
        }
        return makeToolResult(planRes.receipt, {
          ...planRes,
          action: 'breaker_plan',
        });
      }

      if (args.action === 'blackboard_solve') {
        const res = runGladsheimBlackboardSolve(session, {
          query: String(args.queryTarget ?? ''),
          maxTokens: 1200,
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
        });
        session.crucible.recordStep({
          tool: 'odin_solver',
          action: 'blackboard_solve',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: !res.lmFallbackInvoked,
          sourceText: `blackboard_solve:${res.query.slice(0, 80)}`,
          targetLoreScriptV5: `// Blackboard resolved=${res.resolved} lmFallback=${res.lmFallbackInvoked} r0=${res.registers.r0.length}`,
          citedNuids: res.registers.r0.slice(0, 6),
          tbdBefore: tbdCount,
          tbdAfter: tbdCount,
          rejectReason: 'none',
        });
        const lines = [
          `@RUNE_CONTEXT 1\n// Inverted-Transducer Blackboard (resolved=${res.resolved} lmFallback=${res.lmFallbackInvoked} steps=${res.stepsExecuted} canonUnmutated=true)`,
          `// Executed: [${res.executedKsIds.join(' -> ')}]`,
          `// Registers: $r0=${res.registers.r0.length} $r1=${res.registers.r1.length} $r2=${res.registers.r2.length} $r3=${res.registers.r3.length} reteRules=${res.reteFiredRules.length} demandPaged=${res.demandPagedCount} sealedSkipped=${res.sealedSkippedCount} estTokensSaved=~${res.estimatedTokensSaved}`,
          ...(res.pointerLockedAnswer
            ? ['// Pointer-Locked Answer:', res.pointerLockedAnswer]
            : res.residualContextPacket
              ? [res.residualContextPacket]
              : []),
          ...(res.traceryProse && !res.traceryAbstained
            ? [`// Tracery Grounded Mouth: ${res.traceryProse}`]
            : []),
        ];
        return makeToolResult(lines.join('\n'), {
          ...res,
          action: 'blackboard_solve',
        });
      }

      if (args.action === 'frontier_scan') {
        const res = runTbdFrontierScout(session, {
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
        });
        session.crucible.recordStep({
          tool: 'odin_solver',
          action: 'frontier_scan',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: 'frontier_scan',
          targetLoreScriptV5: `// Frontier gaps=${res.totalGapsDiscovered} scanned=${res.scannedCards}`,
          citedNuids: [],
          tbdBefore: tbdCount,
          tbdAfter: tbdCount,
          rejectReason: 'none',
        });
        const lines = [
          `@RUNE_CONTEXT 1\n// TBD Frontier Scout (scanned=${res.scannedCards} gaps=${res.totalGapsDiscovered} sealedSkipped=${res.sealedSkippedCount} canonUnmutated=true)`,
          `// Breakdown: interp=${res.counts.interpolations} extrap=${res.counts.extrapolations} missingFields=${res.counts.missingSigFields} unlinked=${res.counts.unlinkedMentions}`,
          ...(res.topExtrapolations.length > 0
            ? res.topExtrapolations.slice(0, 4).map((q) => `- [extrap] ${q}`)
            : []),
          ...(res.topMissingFields.length > 0
            ? res.topMissingFields.slice(0, 4).map((q) => `- [field] ${q}`)
            : []),
        ];
        return makeToolResult(lines.join('\n'), {
          ...res,
          action: 'frontier_scan',
        });
      }

      if (args.action === 'csp_solve') {
        let problem: CspProblem | undefined;
        if (args.loreScriptSource) {
          problem = compileLoreScriptConstraints(args.loreScriptSource)[0];
        } else if (args.variables && args.variables.length > 0) {
          const vars = args.variables.map((v) => ({
            id: String(v.id ?? ''),
            domain: [...(v.domain ?? [])],
          }));
          const defs: CspConstraintDef[] = (args.constraints ?? []).map((c) => {
            if (c.kind === 'all_different') {
              return { kind: 'all_different', variables: c.variables ?? [] };
            }
            if (c.kind === 'unary_allow' || c.kind === 'unary_forbid') {
              return { kind: c.kind, variable: c.variable ?? '', values: c.values ?? [] };
            }
            return {
              kind: c.kind,
              left: c.left ?? '',
              right: c.right ?? '',
            };
          });
          problem = { variables: vars, constraints: defs };
        }
        if (!problem || problem.variables.length === 0) {
          return makeToolResult(
            'No CSP variables parsed. Provide "variables"+"constraints" or valid "@CONSTRAINT" (e.g. @CONSTRAINT:p { var: A = 1, 2; var: B = 1, 2; all_different: A, B; }) in "loreScriptSource".',
            { ok: false, error: 'missing_csp' },
            true,
          );
        }
        const solved = collapseSuperpositions(problem, { mode: args.cspMode ?? 'solve_one', seed: 42 });
        const countRes = countCspSolutionsUpTo(problem, 4);
        session.crucible.recordStep({
          tool: 'odin_solver',
          action: 'csp_solve',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: `csp_solve(${problem.variables.length} vars)`,
          targetLoreScriptV5: `// AC-3 CSP status=${solved.status} solutions=${countRes.count}`,
          citedNuids: [],
          tbdBefore: tbdCount,
          tbdAfter: tbdCount,
          rejectReason: 'none',
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Bitset AC-3 CSP: status=${solved.status} solutions_up_to_4=${countRes.count} arcChecks=${solved.arcChecks}\nassignment: ${JSON.stringify(solved.assignment)}`,
          { ok: solved.status !== 'unsatisfiable', action: 'csp_solve', solved, solutionCountCheck: countRes },
        );
      }

      if (args.action === 'bayes_voi') {
        const BAYES_SYNTAX_GUIDE = [
          'Expected @BAYES LoreScript syntax:',
          '  @BAYES:rain { states: yes, no; parents: none; cpt: 300, 700 }',
          '  @BAYES:wet { states: yes, no; parents: rain; cpt: 900, 100 | 100, 900 }',
        ].join('\n');

        if (!args.loreScriptSource || !args.loreScriptSource.trim()) {
          return makeToolResult(
            `Provide @BAYES node definitions in "loreScriptSource".\n${BAYES_SYNTAX_GUIDE}`,
            { ok: false, error: 'missing_bayes_source', syntaxGuide: BAYES_SYNTAX_GUIDE },
            true,
          );
        }
        const defs = compileLoreScriptBayesNodes(args.loreScriptSource);
        if (defs.length === 0) {
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// @BAYES Parse Error: No valid @BAYES nodes parsed from "loreScriptSource". Each node requires "states: a, b; cpt: ...".\n${BAYES_SYNTAX_GUIDE}`,
            { ok: false, error: 'empty_bayes_network', syntaxGuide: BAYES_SYNTAX_GUIDE },
            true,
          );
        }
        const net = compileBayesianNetwork(defs);
        const evidence = args.evidence ?? {};
        const posteriors = inferPosteriors(net, evidence);
        const targetVar = args.queryTarget ?? defs[0].id;
        const voi = computeValueOfInformation(net, targetVar, evidence);
        session.crucible.recordStep({
          tool: 'odin_solver',
          action: 'bayes_voi',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: `bayes_voi:${targetVar}`,
          targetLoreScriptV5: `// Bayesian VoI top=${voi[0]?.nodeId ?? 'none'}`,
          citedNuids: [],
          tbdBefore: tbdCount,
          tbdAfter: tbdCount,
          rejectReason: 'none',
        });
        const posteriorLines = Object.entries(posteriors.posteriors)
          .slice(0, 8)
          .map(([nid, dist]) => `  ${nid}: ${JSON.stringify(dist)}`);
        const voiLines = voi
          .slice(0, 5)
          .map((v, i) => `  #${i + 1} ${v.nodeId} (infoGainMilli=${v.infoGainMilli}, expectedPostEntropy=${v.expectedPosteriorEntropyMilli})`);
        return makeToolResult(
          [
            `@RUNE_CONTEXT 1\n// Bayesian Posteriors (${posteriors.method}) & VoI for "${targetVar}"`,
            ...(posteriorLines.length > 0 ? ['// Posteriors:', ...posteriorLines] : []),
            ...(voiLines.length > 0 ? ['// Top VoI Questions to Ask Next:', ...voiLines] : []),
          ].join('\n'),
          { ok: true, action: 'bayes_voi', targetVar, posteriors, valueOfInformationRanking: voi },
        );
      }

      if (args.action === 'next_best_clue') {
        const question = String(args.queryTarget ?? 'Who or what resolves the primary unknown?').trim();
        const qLow = question.toLowerCase();
        const qTokens = qLow.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
        const adj = getWorldAdjacencyIndex(world);

        // Rank relevant cards instead of blindly slicing first 16 vault entries
        const relevantMap = new Map<string, { card: (typeof world.cards extends Map<string, infer V> ? V : never); relScore: number }>();
        const addRelevant = (c: (typeof world.cards extends Map<string, infer V> ? V : never) | null | undefined, score: number): void => {
          if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID) return;
          // Exclude unrelated leftover mystery/template items unless explicitly named in question
          if ((c.nuid.startsWith('SUSP') || c.title.toLowerCase() === 'vocabulary') && !qLow.includes(c.title.toLowerCase()) && !qLow.includes(c.nuid.toLowerCase())) {
            return;
          }
          const prev = relevantMap.get(c.nuid);
          if (!prev || score > prev.relScore) relevantMap.set(c.nuid, { card: c, relScore: score });
        };

        for (const hit of session.getGeriFrekiIndex().search(question, 24)) {
          const c = session.findVisibleCardByRef(hit.nuid, eff.observer, eff.role);
          addRelevant(c, hit.scoreMilli);
        }
        for (const raw of world.cards.values()) {
          if (!raw || raw.deleted || raw.nuid === ROOT_ANCHOR_NUID) continue;
          const tLow = raw.title.trim().toLowerCase();
          if (tLow === qLow || qLow.includes(tLow)) {
            const vis = session.findVisibleCardByRef(raw.nuid, eff.observer, eff.role);
            addRelevant(vis, 1000);
          } else if (qTokens.some((tok) => tLow.includes(tok))) {
            const vis = session.findVisibleCardByRef(raw.nuid, eff.observer, eff.role);
            addRelevant(vis, 750);
          }
          if (relevantMap.size >= 36) break;
        }

        // Expand 1-hop visible neighbors of top relevant seeds
        const seedIds = Array.from(relevantMap.keys()).slice(0, 8);
        for (const sid of seedIds) {
          for (const l of [...(adj.out.get(sid) ?? []), ...(adj.inc.get(sid) ?? [])].slice(0, 6)) {
            if (l.isSecret && eff.role !== 'creator') continue;
            const otherId = l.sourceNuid === sid ? l.targetNuid : l.sourceNuid;
            if (!relevantMap.has(otherId)) {
              const oc = session.findVisibleCardByRef(otherId, eff.observer, eff.role);
              addRelevant(oc, 550);
            }
          }
        }

        const rankedCards = Array.from(relevantMap.values())
          .sort((a, b) => b.relScore - a.relScore || compareCodeUnit(a.card.title, b.card.title) || compareCodeUnit(a.card.nuid, b.card.nuid))
          .slice(0, 24)
          .map((x) => x.card);

        const ear = compileTyrQueryWithTemplateEar(
          question,
          rankedCards.map((c) => c.title),
        );
        const hasCodeSymbols = rankedCards.some(
          (c) => (c.tags ?? []).includes('ast-ear') || typeof c.fields?.symbol_kind === 'string',
        );
        const candidateAttrs: Array<Record<string, string>> = [];
        const candidates: CluePickerCandidate[] = rankedCards.slice(0, 16).map((c) => {
          const attrs: Record<string, string> = {};
          for (const [k, v] of Object.entries(c.fields ?? {})) {
            if ((typeof v === 'string' || typeof v === 'number') && !String(v).includes('[TBD')) {
              attrs[k] = String(v);
            }
          }
          candidateAttrs.push(attrs);
          const ruledOut = args.evidence?.[c.nuid] === 'clear' || args.evidence?.[c.title] === 'clear';
          return { id: c.nuid, label: c.title, knownAttributes: attrs, ...(ruledOut ? { ruledOut: true } : {}) };
        });

        const probes: BlindClueProbe[] = [];
        if (hasCodeSymbols && candidates.length >= 3) {
          // Information-theoretic call-graph bisection: each symbol probe partitions the suspect cone
          // into symbols within its 2-hop causal reach vs outside, weighted by span line-count cost.
          const candSet = new Set(candidates.map((c) => c.id));
          const reachSets = new Map<string, Set<string>>();
          const hasAnyOut = rankedCards.slice(0, 16).some((p) =>
            (adj.out.get(p.nuid) ?? []).some((l) => (!l.isSecret || eff.role === 'creator') && l.relationshipType !== 'mentioned_in' && l.relationshipType !== 'part_of'),
          );
          for (const p of rankedCards.slice(0, 16)) {
            const visited = new Set<string>([p.nuid]);
            const queue: Array<{ id: string; d: number }> = [{ id: p.nuid, d: 0 }];
            while (queue.length > 0) {
              const cur = queue.shift()!;
              if (cur.d >= 2) continue;
              const edgesToWalk = hasAnyOut
                ? (adj.out.get(cur.id) ?? [])
                : [...(adj.out.get(cur.id) ?? []), ...(adj.inc.get(cur.id) ?? [])];
              for (const l of edgesToWalk) {
                if (l.isSecret && eff.role !== 'creator') continue;
                if (l.relationshipType === 'mentioned_in' || l.relationshipType === 'part_of') continue;
                const nxt = l.sourceNuid === cur.id ? l.targetNuid : l.sourceNuid;
                if (!visited.has(nxt)) {
                  visited.add(nxt);
                  if (candSet.has(nxt) || cur.d < 1) queue.push({ id: nxt, d: cur.d + 1 });
                }
              }
            }
            reachSets.set(p.nuid, visited);
            const attrKey = `cone_${p.nuid}`;
            for (let ci = 0; ci < candidates.length; ci += 1) {
              candidateAttrs[ci]![attrKey] = visited.has(candidates[ci]!.id) ? 'in_cone' : 'outside';
            }
            const startLine = Number(p.fields?.start_line);
            const endLine = Number(p.fields?.end_line);
            const spanLines = Number.isFinite(startLine) && Number.isFinite(endLine) && endLine >= startLine
              ? Math.max(1, endLine - startLine + 1)
              : 30;
            const spanCostMilli = Math.max(80, Math.min(600, 80 + Math.round(spanLines / 2)));
            const deg = (adj.out.get(p.nuid)?.length ?? 0) + (adj.inc.get(p.nuid)?.length ?? 0);
            probes.push({
              id: p.nuid,
              kind: 'reveal_attribute',
              attribute: attrKey,
              costMilli: spanCostMilli,
              degreeHint: deg,
            });
          }
        } else {
          for (const c of rankedCards) {
            const deg = (adj.out.get(c.nuid)?.length ?? 0) + (adj.inc.get(c.nuid)?.length ?? 0);
            let addedTbdProbe = false;
            for (const [fk, fv] of Object.entries(c.fields ?? {})) {
              if (typeof fv === 'string' && fv.includes('[TBD')) {
                probes.push({
                  id: `${c.nuid}:${fk}`,
                  kind: 'reveal_attribute',
                  attribute: fk,
                  costMilli: 100,
                  degreeHint: deg,
                });
                addedTbdProbe = true;
              }
            }
            if (!addedTbdProbe && deg > 0) {
              probes.push({
                id: c.nuid,
                kind: 'reveal_attribute',
                attribute: 'summary',
                costMilli: 120,
                degreeHint: deg,
              });
            }
          }
        }

        const picked =
          candidates.length > 0 && probes.length > 0
            ? nextBestClue({ candidates, probes })
            : null;
        const bestId = picked?.pick?.probeId ?? rankedCards[0]?.nuid ?? null;
        const topRankedDisplay = (picked?.rankedProbes ?? []).slice(0, 5).map((r, i) => {
          const baseNuid = r.probeId.split(':')[0];
          const c = world.cards.get(baseNuid);
          const label = c ? `${c.title} (${baseNuid})` : r.probeId;
          return `  #${i + 1} ${label} [gainPerCost=${r.gainPerCostMilli}, bitsGainMilli=${r.bitsGainMilli}]`;
        });
        const fallbackDisplay =
          topRankedDisplay.length === 0
            ? rankedCards.slice(0, 5).map((c, i) => `  #${i + 1} ${c.title} (${c.nuid}) [${getCardCategoryLabel(c)}]`)
            : topRankedDisplay;

        session.crucible.recordStep({
          tool: 'odin_solver',
          action: 'next_best_clue',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: question,
          targetLoreScriptV5: ear.loreScript || `// nextBestClue=${bestId ?? 'none'}`,
          citedNuids: bestId ? [bestId.split(':')[0]] : [],
          tbdBefore: tbdCount,
          tbdAfter: tbdCount,
          rejectReason: 'none',
        });

        return makeToolResult(
          [
            `@RUNE_CONTEXT 1\n// Trivet Blind nextBestClue for "${question}" -> selected="${bestId ?? 'none'}" (zero unopened Boxes leaked)`,
            ...(fallbackDisplay.length > 0 ? ['// Top Ranked Clue Candidates:', ...fallbackDisplay] : ['// No relevant clue cards found']),
          ].join('\n'),
          {
            ok: true,
            action: 'next_best_clue',
            selectedProbeId: bestId,
            topCandidates: rankedCards.slice(0, 5).map((c) => ({ nuid: c.nuid, title: c.title })),
            ear,
            picker: picked,
          },
        );
      }

      if (args.action === 'influence_diffuse') {
        const ch = args.channel ?? 'attention';
        const requestedSeed = String(args.queryTarget ?? '').trim();
        if (!requestedSeed) {
          return makeToolResult(
            'influence_diffuse needs a seed card in "queryTarget". No diffusion was run, and the vault root was not used as a stand-in.',
            { ok: false, action: 'influence_diffuse', error: 'missing_seed', warning: 'missing_seed' },
            true,
          );
        }
        const seedRes = session.resolveVisibleCardRefDetailed(requestedSeed, eff.observer, eff.role);
        if (isKvasirRefAmbiguous(seedRes)) {
          return formatKvasirRefError(seedRes, requestedSeed, { action: 'influence_diffuse' });
        }
        const seedCard = seedRes.ok ? seedRes.card : null;
        const forwardCsr = buildCsrFromWorld(world);
        const forwardSeedIdx = seedCard ? forwardCsr.nodeToId.get(seedCard.nuid) : undefined;
        if (!seedCard || forwardSeedIdx === undefined) {
          return makeToolResult(
            `influence_diffuse seed "${requestedSeed}" was not found in the visible vault. Diffusion was not started from the root.`,
            {
              ok: false,
              action: 'influence_diffuse',
              error: 'seed_not_found',
              warning: 'seed_not_found',
              queryTarget: requestedSeed,
            },
            true,
          );
        }
        const hasForwardOut = forwardCsr.rowOffsets[forwardSeedIdx + 1] > forwardCsr.rowOffsets[forwardSeedIdx];
        const effectiveDirection =
          args.directionMode ??
          (ch === 'blast_radius' || !hasForwardOut ? 'bidirectional' : 'forward');

        let csr = forwardCsr;
        let seedIdx = forwardSeedIdx;
        if (effectiveDirection !== 'forward') {
          const idToNode: string[] = [...forwardCsr.idToNode];
          const nodeToId = forwardCsr.nodeToId;
          const n = idToNode.length;
          const dirEdges: Array<[number, number, number]> = [];
          for (const link of world.links) {
            if (link.isSecret && eff.role !== 'creator') continue;
            if (ch === 'blast_radius' && (link.relationshipType === 'mentioned_in' || link.relationshipType === 'part_of')) {
              continue;
            }
            const u = nodeToId.get(link.sourceNuid);
            const v = nodeToId.get(link.targetNuid);
            if (u === undefined || v === undefined) continue;
            const fwdWeight = link.relationshipType === 'calls' ? 600 : 400;
            const revWeight = link.relationshipType === 'calls' ? 1000 : 500;
            if (effectiveDirection === 'bidirectional') {
              dirEdges.push([u, v, fwdWeight]);
              dirEdges.push([v, u, revWeight]);
            } else {
              dirEdges.push([v, u, revWeight]);
            }
          }
          const rowOffsets = new Int32Array(n + 1);
          for (const [u] of dirEdges) rowOffsets[u + 1] += 1;
          for (let i = 1; i <= n; i += 1) rowOffsets[i] += rowOffsets[i - 1];
          const colIndices = new Int32Array(dirEdges.length);
          const edgeWeightsMilli = new Int32Array(dirEdges.length);
          const writePos = new Int32Array(rowOffsets);
          for (const [u, v, w] of dirEdges) {
            const p = writePos[u]++;
            colIndices[p] = v;
            edgeWeightsMilli[p] = w;
          }
          csr = {
            nodeCount: n,
            edgeCount: dirEdges.length,
            rowOffsets,
            colIndices,
            edgeWeightsMilli,
            idToNode,
            nodeToId,
          };
          seedIdx = nodeToId.get(seedCard.nuid)!;
        }

        const fields = createInfluenceFieldSet(csr.nodeCount);
        seedChannel(fields, ch, [{ nodeIdx: seedIdx, valueMilli: 1000 }], { clearFirst: true });
        diffuseChannel(csr, fields, ch, {
          ...(ch === 'blast_radius' ? { retentionMilli: 350, spreadMilli: 650 } : {}),
          iterations: Math.min(12, args.iterations ?? 4),
        });
        const limit = args.limit ?? 12;
        const top = topKInfluencedNodes(csr, fields, ch, limit + 4)
          .filter((n) => n.nodeId !== ROOT_ANCHOR_NUID)
          .map((n) => {
            const c = session.findVisibleCardByRef(n.nodeId, eff.observer, eff.role);
            return c ? { ...n, title: c.title, category: getCardCategoryLabel(c) } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .slice(0, limit);
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// CSR Influence Diffusion [${ch}, dir=${effectiveDirection}] (${top.length} nodes):\n` +
            (top.map((t) => `  - ${t.title} (${t.nodeId}) [${t.category}] scoreMilli=${t.scoreMilli}`).join('\n') || '// (none)'),
          { ok: true, action: 'influence_diffuse', channel: ch, directionMode: effectiveDirection, topNodes: top },
        );
      }

      const symbols = new CognitiveSymbolTable();
      const arena = new FactArena({ symbols });
      loadWorldIntoArena(world, arena);
      const suppliedActions = (args.mctsActions ?? []).map((a) => ({
        id: String(a.id ?? ''),
        cost: Number(a.cost ?? 1),
        preconditions: (Array.isArray(a.preconditions) ? a.preconditions : []) as never,
        effects: (Array.isArray(a.effects) ? a.effects : []) as never,
      }));
      const rawGoalFacts = args.mctsGoal && Array.isArray(args.mctsGoal.desiredFacts) ? args.mctsGoal.desiredFacts : [];
      const suppliedGoal = {
        id: typeof args.mctsGoal?.id === 'string' && args.mctsGoal.id.trim() ? args.mctsGoal.id : 'mcp-mcts-goal',
        desiredFacts: rawGoalFacts,
      };
      if (suppliedActions.length === 0 || suppliedGoal.desiredFacts.length === 0) {
        const emptyMcts = { ok: false, iterationsRun: 0, bestSequence: [], reason: 'missing_mcts_spec' };
        return makeToolResult(
          '@RUNE_CONTEXT 1\n// MCTS did not run (missing_mcts_spec). iterations=0. Provide non-empty mctsActions and mctsGoal.desiredFacts.',
          { ok: false, action: 'mcts_search', error: 'missing_mcts_spec', mcts: emptyMcts },
          true,
        );
      }
      const pool = createMctsTreePool(512);
      // Wire MetacognitiveRspEngine modulation into MCTS exploration/depth (Phase 2 Task 2.3).
      const rspEngine = new MetacognitiveRspEngine();
      if (tbdCount > 0) {
        rspEngine.stimulate('#Skepticism', Math.min(700_000, tbdCount * 120_000));
        rspEngine.stimulate('#Curiosity', Math.min(500_000, tbdCount * 90_000));
      }
      rspEngine.evaluateKinetics();
      const rspModulation = rspEngine.computeModulation();
      if (rspModulation.hasActiveTraces) {
        injectModulationIntoArena(arena, 1, rspModulation);
      }

      // Wire runSoIsmctsSearch for non-creator observers when hidden/[TBD] facts exist (Phase 2 Task 2.5).
      const hiddenCandidates: HiddenFactCandidate[] = [];
      if (eff.role !== 'creator') {
        for (const df of suppliedGoal.desiredFacts) {
          const fk = typeof (df as { fact?: string }).fact === 'string' ? (df as { fact: string }).fact : '';
          if (fk && hiddenCandidates.length < 4) {
            hiddenCandidates.push({
              entityId: 1,
              factKey: fk,
              values: [
                { value: true, weightMilli: 500 },
                { value: false, weightMilli: 500 },
              ],
            });
          }
        }
      }

      const mcts =
        eff.role !== 'creator' && hiddenCandidates.length > 0
          ? runSoIsmctsSearch({
            arena,
            entityId: 1,
            pool,
            actions: suppliedActions,
            goal: { id: suppliedGoal.id, desiredFacts: suppliedGoal.desiredFacts as never },
            hiddenCandidates,
            maxIterations: Math.min(128, args.iterations ?? 32),
            rspModulation,
            seed: 42,
          })
          : runMctsSearch({
            arena,
            entityId: 1,
            pool,
            actions: suppliedActions,
            goal: { id: suppliedGoal.id, desiredFacts: suppliedGoal.desiredFacts as never },
            maxIterations: Math.min(128, args.iterations ?? 32),
            rspModulation,
            seed: 42,
          });
      if (!mcts.ok || mcts.iterationsRun === 0 || mcts.bestSequence.length === 0) {
        const reason = mcts.reason ?? 'mcts_did_not_run';
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// MCTS did not run (${reason}). iterations=${mcts.iterationsRun}. No action was chosen.`,
          { ok: false, action: 'mcts_search', error: reason, mcts },
          true,
        );
      }
      return makeToolResult(
        `@RUNE_CONTEXT 1\n// Deterministic MCTS Lookahead: iterations=${mcts.iterationsRun} bestAction=${mcts.bestSequence[0]} sequence=${mcts.bestSequence.join(' -> ')}`,
        { ok: true, action: 'mcts_search', mcts, rspModulation },
      );
    },
  };

  // 9. ODIN_SYNTHESIS — Dialectical Idea Synthesizer, BeliefLedger Source-Family Weighing & Canon Reconciler
  const synthesisSchema = z.object({
    action: z
      .enum(['synthesize_ideas', 'weigh_evidence', 'reconcile_canon', 'epistemic_topography', 'verify_proposal'])
      .default('synthesize_ideas')
      .describe('Synthesize bridges/tensions, weigh independent source families, reconcile canon, or scout epistemic topography.'),
    selectedNuids: z.array(z.string()).optional(),
    claimSubject: z.string().optional().describe('Claim or fact key when action="weigh_evidence".'),
    sources: z
      .array(
        z.object({
          sourceId: z.string().describe('URL, DOI, file path, or witness ID (deduped by canonical independent source family).'),
          polarity: z
            .enum(['supports', 'contradicts'])
            .optional()
            .describe('Ignored: polarity is derived strictly from excerpt text.'),
          trustTier: z.string().optional().describe('Tier (peer-reviewed, report, textbook, user-note, unverified_claim, model).'),
          excerpt: z.string().optional(),
        }),
      )
      .optional(),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinSynthesis: McpToolDefinition<typeof synthesisSchema> = {
    name: 'odin_synthesis',
    title: 'Odin Synthesis — Dialectical Bridges, BeliefLedger & Canon Reconciler',
    description:
      'Project vault cards/synsets into 7 epistemic roles to discover Convergent Bridges and Dialectical Tensions, weigh conflicting evidence with independent source-family deduplication, and reconcile drifted canon.',
    schema: synthesisSchema,
    readOnlyHint: false,
    organGroup: 'specialist',
    _meta: { ui: { resourceUri: HLIDSKJALF_UI_URI } },
    handler: (args) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();
      const lexicon = session.getLexicon();
      const tbdCount = session.countVisibleTbds(eff.observer, eff.role);

      if (args.action === 'weigh_evidence') {
        const subject = String(args.claimSubject ?? 'claim').trim();
        const rawSources = args.sources ?? [];
        if (rawSources.length === 0) {
          return makeToolResult('Provide at least one entry in "sources" for weigh_evidence.', { ok: false, error: 'missing_sources' }, true);
        }

        // Deduplicate by both canonical host/base ID (stripping #fragment) AND normalized content hash (cross-host mirrors)
        const parent = rawSources.map((_, i) => i);
        const findRoot = (i: number): number => {
          while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
          }
          return i;
        };
        const union = (a: number, b: number): void => {
          const ra = findRoot(a);
          const rb = findRoot(b);
          if (ra !== rb) parent[rb] = ra;
        };

        const firstByBaseKey = new Map<string, number>();
        const firstByContentHash = new Map<string, number>();
        const itemMeta = rawSources.map((s, idx) => {
          const host = extractNormalizedSourceHost(s.sourceId);
          const baseKey = host ?? s.sourceId.split('#')[0].trim().toLowerCase();
          if (baseKey) {
            const prev = firstByBaseKey.get(baseKey);
            if (prev !== undefined) union(prev, idx);
            else firstByBaseKey.set(baseKey, idx);
          }
          const normExcerpt = normalizeExcerptForDedup(s.excerpt);
          const contentHash =
            normExcerpt.length >= 24
              ? createHash('sha256').update(normExcerpt).digest('hex').slice(0, 16)
              : null;
          if (contentHash) {
            const prev = firstByContentHash.get(contentHash);
            if (prev !== undefined) union(prev, idx);
            else firstByContentHash.set(contentHash, idx);
          }

          const rawTierLow = s.trustTier?.trim().toLowerCase();
          const normalizedTier = rawTierLow ? normalizeSourceTrustTier(rawTierLow) : null;
          const resolvedTier = normalizedTier
            ? normalizedTier
            : rawTierLow
              ? KNOWN_TRUST_TIERS.has(rawTierLow)
                ? (rawTierLow as ReturnType<typeof inferSourceTrustTier>)
                : inferSourceTrustTier(rawTierLow)
              : resolveQuarantinedSourceTier(s.sourceId).tier;
          return { baseKey, contentHash, resolvedTier };
        });

        const familyKeyByRoot = new Map<number, string>();
        const resolvedFamilyKeys = rawSources.map((_, idx) => {
          const root = findRoot(idx);
          const meta = itemMeta[idx];
          let famKey = familyKeyByRoot.get(root);
          if (!famKey) {
            famKey = itemMeta[root].baseKey || meta.baseKey || `src-${root}`;
            familyKeyByRoot.set(root, famKey);
          }
          return famKey;
        });

        // Derive polarity strictly from claim/excerpt text — ignore caller-supplied s.polarity completely.
        const findSlotMatchInText = (text: string) => {
          const toks = tokenizeClaimText(text, { removeStopWords: false, stem: true, preservePronouns: false });
          for (let i = toks.length - 1; i >= 0; i -= 1) {
            const tok = toks[i];
            if (tok.isStopWord || tok.isNegation) continue;
            const hit =
              lookupSlotFamilyValue(NEUTRAL_TEST_WORD_TABLES, tok.lower) ??
              lookupSlotFamilyValue(NEUTRAL_TEST_WORD_TABLES, tok.stem);
            if (hit) return hit;
          }
          return null;
        };

        const subjectPolarity = deriveTextPolarityForEvidence(subject);
        const subjectSlot = findSlotMatchInText(subject);
        const slotAt = rawSources.map((s) => (s.excerpt?.trim() ? findSlotMatchInText(s.excerpt.trim()) : null));

        const AFFIRMATIVE_SHORT_REPLIES = new Set(['yes', 'true', 'confirmed', 'correct', 'agreed']);
        const NEGATIVE_SHORT_REPLIES = new Set(['no', 'false', 'denied', 'incorrect', 'disagreed']);
        const isPropositionalClaim = /\s/.test(subject);

        let derivedStanceByIdx: Array<'support' | 'contradict' | 'neutral'>;

        if (isPropositionalClaim) {
          const subjectClaims = extractClaimsFromPassage(
            { passageId: 'claim-subject', text: subject, speaker: '__claim__' },
            { wordTables: NEUTRAL_TEST_WORD_TABLES },
          );
          const subjectClaim = subjectClaims[0] ?? null;
          const subjectContentTerms = new Set(extractContentTerms(subject));
          const subjAnchorSet = new Set(
            subjectClaim?.subject ? extractContentTerms(subjectClaim.subject) : [],
          );
          const predicateTerms = Array.from(subjectContentTerms).filter((t) => !subjAnchorSet.has(t));
          const subjectRel = subjectClaim ? subjectClaim.relation : '';

          derivedStanceByIdx = rawSources.map((s, idx) => {
            const excerpt = (s.excerpt ?? '').trim();
            if (!excerpt) return 'neutral';

            const shortLow = excerpt.toLowerCase().replace(/[.!]+$/g, '').trim();
            if (AFFIRMATIVE_SHORT_REPLIES.has(shortLow)) return 'support';
            if (NEGATIVE_SHORT_REPLIES.has(shortLow)) return 'contradict';

            const exClaims = extractClaimsFromPassage(
              { passageId: `ev-${idx}`, text: excerpt, speaker: resolvedFamilyKeys[idx] },
              { wordTables: NEUTRAL_TEST_WORD_TABLES },
            );

            if (subjectClaim) {
              for (const exClaim of exClaims) {
                const pair = assessClaimPairContradiction(subjectClaim, exClaim, {
                  wordTables: NEUTRAL_TEST_WORD_TABLES,
                });
                if (pair.verdict === 'CONFLICT') {
                  return 'contradict';
                }
              }
            }

            const exPol = deriveTextPolarityForEvidence(excerpt);
            const exTerms = extractContentTerms(excerpt);
            const exTermSet = new Set(exTerms);
            const exSlot = slotAt[idx];

            if (subjectSlot && exSlot && subjectSlot.familyId === exSlot.familyId) {
              const slotNoise = new Set([
                subjectSlot.canonicalValue,
                exSlot.canonicalValue,
                ...extractContentTerms(subjectSlot.canonicalValue),
                ...extractContentTerms(exSlot.canonicalValue),
              ]);
              let sharesTopicTerm = false;
              for (const term of subjectContentTerms) {
                if (slotNoise.has(term)) continue;
                if (term === 'lock' || term === 'unlock' || term === 'open' || term === 'close' || term === 'shut') {
                  continue;
                }
                if (exTermSet.has(term)) {
                  sharesTopicTerm = true;
                  break;
                }
              }
              if (sharesTopicTerm) {
                if (exSlot.canonicalValue !== subjectSlot.canonicalValue) {
                  return exPol === subjectPolarity ? 'contradict' : 'support';
                }
                return exPol !== subjectPolarity ? 'contradict' : 'support';
              }
            }

            const hasSubjectOverlap =
              subjAnchorSet.size > 0
                ? Array.from(subjAnchorSet).some((t) => exTermSet.has(t))
                : Array.from(subjectContentTerms).some((t) => exTermSet.has(t));
            const hasPredicateOverlap = predicateTerms.some((t) => exTermSet.has(t));
            const hasVerbMatch =
              Boolean(subjectRel) &&
              subjectRel !== 'is' &&
              exClaims.some((c) => c.relation === subjectRel);

            if (hasSubjectOverlap && (predicateTerms.length === 0 || hasPredicateOverlap || hasVerbMatch)) {
              return exPol !== subjectPolarity ? 'contradict' : 'support';
            }

            return 'neutral';
          });
        } else {
          derivedStanceByIdx = rawSources.map((s) => {
            const excerpt = (s.excerpt ?? '').trim();
            const exPol = excerpt ? deriveTextPolarityForEvidence(excerpt) : subjectPolarity;
            return exPol !== subjectPolarity ? 'contradict' : 'support';
          });
        }

        const evPassages = rawSources
          .map((s, idx) => ({
            passageId: `ev-${idx}`,
            text: (s.excerpt ?? '').trim(),
            speaker: resolvedFamilyKeys[idx],
            storyOrderBase: idx * 100,
          }))
          .filter((p, idx) => p.text.length > 0 && derivedStanceByIdx[idx] !== 'neutral');
        const contradictionReport = checkPassageContradictions(evPassages, {
          wordTables: NEUTRAL_TEST_WORD_TABLES,
        });

        if (!isPropositionalClaim) {
          const parseEvIdx = (passageId: string): number => {
            if (!passageId.startsWith('ev-')) return -1;
            const n = Number.parseInt(passageId.slice(3), 10);
            return Number.isInteger(n) && n >= 0 && n < rawSources.length ? n : -1;
          };

          for (const conflict of contradictionReport.conflicts) {
            const idxA = parseEvIdx(conflict.passageAId);
            const idxB = parseEvIdx(conflict.passageBId);
            if (idxA === -1 || idxB === -1) continue;
            if (derivedStanceByIdx[idxA] === 'neutral' || derivedStanceByIdx[idxB] === 'neutral') continue;
            if (derivedStanceByIdx[idxA] !== derivedStanceByIdx[idxB]) continue;

            if (conflict.slotFamily && subjectSlot && subjectSlot.familyId === conflict.slotFamily) {
              const aOpposesSubject =
                slotAt[idxA] !== null && slotAt[idxA]!.canonicalValue !== subjectSlot.canonicalValue;
              const bOpposesSubject =
                slotAt[idxB] !== null && slotAt[idxB]!.canonicalValue !== subjectSlot.canonicalValue;
              if (aOpposesSubject && !bOpposesSubject) {
                derivedStanceByIdx[idxA] = 'contradict';
                continue;
              }
              if (bOpposesSubject && !aOpposesSubject) {
                derivedStanceByIdx[idxB] = 'contradict';
                continue;
              }
            }
            derivedStanceByIdx[idxB] = derivedStanceByIdx[idxA] === 'support' ? 'contradict' : 'support';
          }
        }

        const familyMap = new Map<
          string,
          { host: string; count: number; tier: SourceTrustTier; tiers: Set<SourceTrustTier>; stances: Set<string>; contentMatched: boolean }
        >();
        const neutralSourceSet = new Set<string>();
        const evidenceItems: Array<{
          sourceDoc: string;
          independentSourceId: string;
          tier: SourceTrustTier;
          stance: 'support' | 'contradict';
          value: string;
        }> = [];
        let neutralCount = 0;

        rawSources.forEach((s, idx) => {
          const meta = itemMeta[idx];
          const famKey = resolvedFamilyKeys[idx];
          const derivedStance = derivedStanceByIdx[idx];
          const fam = familyMap.get(famKey) ?? {
            host: famKey,
            count: 0,
            tier: meta.resolvedTier,
            tiers: new Set<SourceTrustTier>(),
            stances: new Set<string>(),
            contentMatched: false,
          };
          fam.count += 1;
          fam.tiers.add(meta.resolvedTier);
          if (SOURCE_TRUST_TIER_META[meta.resolvedTier].rank > SOURCE_TRUST_TIER_META[fam.tier].rank) {
            fam.tier = meta.resolvedTier;
          }
          if (meta.baseKey !== famKey && meta.contentHash) fam.contentMatched = true;
          fam.stances.add(
            derivedStance === 'neutral'
              ? 'neutral'
              : derivedStance === 'support'
                ? 'supports'
                : 'contradicts',
          );
          familyMap.set(famKey, fam);

          if (derivedStance === 'neutral') {
            neutralCount += 1;
            neutralSourceSet.add(s.sourceId);
            return;
          }

          evidenceItems.push({
            sourceDoc: s.sourceId,
            independentSourceId: famKey,
            tier: meta.resolvedTier,
            stance: derivedStance,
            value: s.excerpt ?? subject,
          });
        });

        const neutralSources = Array.from(neutralSourceSet).sort(compareCodeUnit);
        const verdict = combineSourceEvidence(evidenceItems);
        const corroborated = verdict.independentSourceCount >= 2 && !verdict.disputed && !verdict.isTbd;
        const familyLines = Array.from(familyMap.values()).map((f) => {
          const tierLabel = formatSourceTrustTierDisplay(f.tier);
          const tierDisplay =
            f.tiers.size > 1
              ? `tier=${tierLabel} (mixed: ${Array.from(f.tiers)
                  .sort((a, b) => SOURCE_TRUST_TIER_META[b].rank - SOURCE_TRUST_TIER_META[a].rank)
                  .map(formatSourceTrustTierDisplay)
                  .join('/')})`
              : `tier=${tierLabel}`;
          return `  - family="${f.host}" (submissions=${f.count}${f.contentMatched ? ', crossHostMirrorDedup=true' : ''}, ${tierDisplay}, stance=${Array.from(f.stances).sort(compareCodeUnit).join('/')})`;
        });

        session.crucible.recordStep({
          tool: 'odin_synthesis',
          action: 'weigh_evidence',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: `weigh:${subject}`,
          targetLoreScriptV5: `// BeliefLedger ${subject} -> confMilli=${verdict.confidenceMilli} indep=${verdict.independentSourceCount}`,
          citedNuids: [],
          tbdBefore: tbdCount,
          tbdAfter: tbdCount,
          rejectReason: 'none',
          claims: [
            {
              claimId: subject,
              status: verdict.disputed ? 'disputed' : corroborated ? 'asserted' : 'provisional',
              observed: corroborated,
              sourceIds: rawSources.map((s) => s.sourceId),
              independentSourceIds: Array.from(familyMap.keys()),
              confidenceMilli: verdict.confidenceMilli,
              refereeCorrect: true,
            },
          ],
        });
        return makeToolResult(
          [
            `@RUNE_CONTEXT 1\n// BeliefLedger Source-Family Verdict for "${subject}": confidenceMilli=${verdict.confidenceMilli} independentSources=${verdict.independentSourceCount} (from ${rawSources.length} raw submissions) supporting=${verdict.supportingCount} contradicting=${verdict.contradictingCount} disputed=${verdict.disputed}`,
            '// Deduplicated Source Families:',
            ...familyLines,
          ].join('\n'),
          {
            ok: true,
            action: 'weigh_evidence',
            claimSubject: subject,
            deduplicatedFamilies: Array.from(familyMap.keys()),
            verdict,
            contradictions: contradictionReport,
            neutralCount,
            neutralSources,
            polaritySource: 'text_derived',
          },
        );
      }

      const isCreatorRole = eff.role === 'creator';
      const visibleCards = engine.queries.card
        .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: isCreatorRole })
        .filter((c) => {
          if (isCreatorRole) return true;
          const bState = c.boundary?.state ?? 'open';
          const clearance = c.boundary?.clearance ?? 'public';
          return (
            bState !== 'sealed' &&
            bState !== 'isolated' &&
            clearance !== 'author-only' &&
            clearance !== 'hidden'
          );
        });
      let resolvedSelectedNuids: string[] | undefined;
      if (args.selectedNuids && args.selectedNuids.length > 0) {
        resolvedSelectedNuids = [];
        for (const rawRef of args.selectedNuids) {
          const selRes = session.resolveVisibleCardRefDetailed(rawRef, eff.observer, eff.role);
          if (isKvasirRefAmbiguous(selRes)) {
            return formatKvasirRefError(selRes, rawRef, { action: args.action });
          }
          if (selRes.ok) resolvedSelectedNuids.push(selRes.card.nuid);
        }
      }
      let targetCards = visibleCards;
      if (resolvedSelectedNuids && resolvedSelectedNuids.length > 0) {
        const selSet = new Set(resolvedSelectedNuids);
        targetCards = visibleCards.filter((c) => selSet.has(c.nuid));
      } else {
        let candidatePool = visibleCards;
        if (args.action === 'synthesize_ideas') {
          const nonCodeCards = visibleCards.filter((c) => !isCodeStructureCard(c));
          if (nonCodeCards.length >= 2) candidatePool = nonCodeCards;
        }
        const cap = args.action === 'reconcile_canon' ? 400 : 200;
        if (candidatePool.length > cap) {
          const adj = getWorldAdjacencyIndex(world);
          targetCards = [...candidatePool]
            .sort((a, b) => {
              const da = (adj.out.get(a.nuid)?.length ?? 0) + (adj.inc.get(a.nuid)?.length ?? 0);
              const db = (adj.out.get(b.nuid)?.length ?? 0) + (adj.inc.get(b.nuid)?.length ?? 0);
              return db !== da ? db - da : compareCodeUnit(a.nuid, b.nuid);
            })
            .slice(0, cap);
        } else {
          targetCards = candidatePool;
        }
      }
      const targetSet = new Set(targetCards.map((c) => c.nuid));
      const visibleLinks = world.links.filter(
        (l) => (!l.isSecret || eff.role === 'creator') && targetSet.has(l.sourceNuid) && targetSet.has(l.targetNuid),
      );
      const whispers = [...world.whispers.values()].filter(
        (w) =>
          !w.dismissed &&
          (eff.actingForCreator ||
            !w.targetNuid ||
            Boolean(session.findVisibleCardByRef(w.targetNuid, eff.observer, eff.role))),
      );

      if (args.action === 'verify_proposal') {
        const res = runNeuroCognitiveProposalVerify(session, {
          rawProposalText: String(args.claimSubject ?? ''),
          fallbackAnswer: args.sources?.[0]?.excerpt,
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
        });
        session.crucible.recordStep({
          tool: 'odin_synthesis',
          action: 'verify_proposal',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: 'verify_proposal',
          targetLoreScriptV5: isProposalVerifyFailure(res)
            ? `// PVR parseError=${res.error}`
            : `// PVR accepted=${res.verified.accepted} score=${res.verified.groundingScoreMilli}m rejected=${res.verified.rejectedClaims.length}`,
          citedNuids: [],
          tbdBefore: 0,
          tbdAfter: 0,
          rejectReason: 'none',
        });
        if (isProposalVerifyFailure(res)) {
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// PVR Proposal Parse Error: ${res.error}`,
            { ...res, action: 'verify_proposal' },
            true,
          );
        }
        const v = res.verified;
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// PVR Verifier (accepted=${v.accepted} score=${v.groundingScoreMilli}m acceptedClaims=${v.acceptedClaims.length} rejectedClaims=${v.rejectedClaims.length} canonUnmutated=true)\n` +
            `// Answer: ${v.repairedAnswer}` +
            (v.diagnostics.length > 0 ? `\n// Diagnostics: ${v.diagnostics.slice(0, 4).join(' | ')}` : ''),
          { ...res, action: 'verify_proposal' },
        );
      }

      if (args.action === 'epistemic_topography') {
        const topo = runEpistemicTopographyScout(session, eff.observer, eff.role, eff.actingForCreator);
        session.crucible.recordStep({
          tool: 'odin_synthesis',
          action: 'epistemic_topography',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: 'epistemic_topography',
          targetLoreScriptV5: `// Topography rainShadow=${topo.rainShadowCount} stability=${topo.epistemicDebt.stabilityScoreMilli}m`,
          citedNuids: [],
          tbdBefore: 0,
          tbdAfter: 0,
          rejectReason: 'none',
        });
        const lines = [
          `@RUNE_CONTEXT 1\n// Epistemic Topography Scout (Valkyrie=${topo.valkyrieSquad.join('/')} | canonUnmutated=true | mapped=${topo.mappedCardCount}/${topo.gridSize})`,
          `// Rain Shadows (${topo.rainShadowCount} cells): ${topo.rainShadowedCards.map((c) => c.title).join(' | ') || 'none'}`,
          `// Erosion Synthesis Basins: ${topo.erosionBasins.map((b) => `${b.title}[flow=${b.flowMilli}m]`).join(' | ') || 'none'}`,
          `// Goldilocks Debt: stability=${topo.epistemicDebt.stabilityScoreMilli}m totalDebt=${topo.epistemicDebt.totalDebtMilli}m anomalies=${topo.epistemicDebt.anomalyCount} maskedSealed=${topo.epistemicDebt.maskedSealedCount}`,
        ];
        return makeToolResult(lines.join('\n'), { action: 'epistemic_topography', ...topo });
      }

      if (args.action === 'reconcile_canon') {
        const report = reconcileCanon({
          cards: targetCards,
          links: visibleLinks,
          lexicon,
        });
        const byKind: Record<string, number> = {};
        for (const p of report.proposals) {
          byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
        }
        const topProposals = report.proposals
          .slice(0, 15)
          .map((p) => `  - [${p.kind}] ${p.targetTitle} (conf=${p.confidence}) — ${p.summary}`);
        return makeToolResult(
          [
            `@RUNE_CONTEXT 1\n// Mimir O(N) Canon Reconciler (scanned ${targetCards.length} cards): ${report.proposals.length} proposal(s)`,
            `// Breakdown: ${JSON.stringify(byKind)}`,
            ...(topProposals.length > 0 ? ['// Top Proposals:', ...topProposals] : ['// Canon is clean']),
          ].join('\n'),
          {
            ok: true,
            action: 'reconcile_canon',
            scannedCardCount: targetCards.length,
            proposalCount: report.proposals.length,
            breakdownByKind: byKind,
            proposals: report.proposals.slice(0, 20),
          },
        );
      }

      const rawClusters = discoverSynthesizableClusters({
        cards: targetCards,
        links: visibleLinks,
        whispers,
        lexicon,
        selectedNuids: resolvedSelectedNuids,
        maxClusters: resolvedSelectedNuids ? 6 : 64,
      });
      // Prefer cross-document bridges and cap same-doc clusters so one giant hub doc never shadows others.
      const clusters = (() => {
        if (resolvedSelectedNuids || rawClusters.length <= 6) return rawClusters.slice(0, 6);
        const docGroupForNode = (fn: (typeof rawClusters)[number]['focalNodes'][number] | undefined): string => {
          const card = fn?.cardNuid ? world.cards.get(fn.cardNuid) : undefined;
          const sd = String(card?.fields?.source_doc ?? '').trim().toLowerCase();
          if (sd) return sd;
          const title = String(fn?.title ?? '');
          const dashIdx = title.indexOf(' — ');
          return (dashIdx > 0 ? title.slice(0, dashIdx) : title).trim().toLowerCase();
        };
        const crossDoc = rawClusters.filter((c) => {
          const groups = new Set(c.focalNodes.map(docGroupForNode));
          return groups.size >= 2;
        });
        const sameDoc = rawClusters.filter((c) => {
          const groups = new Set(c.focalNodes.map(docGroupForNode));
          return groups.size < 2;
        });
        const counts = new Map<string, number>();
        const picked: typeof rawClusters = [];
        const deferred: typeof rawClusters = [];
        for (const c of [...crossDoc, ...sameDoc]) {
          const pairKey = Array.from(new Set(c.focalNodes.map(docGroupForNode))).sort(compareCodeUnit).join('|');
          const primaryKey = docGroupForNode(c.focalNodes[0]);
          const isSameDoc = !pairKey.includes('|');
          const pairUsed = counts.get(`p:${pairKey}`) ?? 0;
          const primaryUsed = counts.get(`d:${primaryKey}`) ?? 0;
          const cap = isSameDoc ? 1 : 2;
          if (picked.length < 6 && pairUsed < cap && primaryUsed < 3) {
            counts.set(`p:${pairKey}`, pairUsed + 1);
            counts.set(`d:${primaryKey}`, primaryUsed + 1);
            picked.push(c);
          } else {
            deferred.push(c);
          }
        }
        for (const c of deferred) {
          if (picked.length >= 6) break;
          picked.push(c);
        }
        return picked;
      })();
      const organToggles = resolvePantheonOrganToggles(process.env);
      const enrichedClusters = clusters.map((c) => {
        if (!organToggles.bifrostOptics) return c;
        const focalCards = c.focalNodes
          .map((fn) => (fn.cardNuid ? world.cards.get(fn.cardNuid) : undefined))
          .filter((card): card is NonNullable<typeof card> => Boolean(card));
        const loopNodes = focalCards.map((card) => {
          const rawIdx = Number(card.fields?.stance_index_milli);
          const confMilli = Number(card.fields?.confidence_milli ?? 600);
          const sourceDoc = String(card.fields?.source_doc ?? '').trim();
          const indexMilli = Number.isFinite(rawIdx)
            ? Math.trunc(rawIdx)
            : sourceDoc
              ? Math.max(900, Math.min(2000, 1000 + Math.trunc((confMilli - 500) / 2)))
              : 1650;
          return {
            id: card.nuid,
            indexMilli,
            incidenceDeg: sourceDoc ? 45 : 65,
          };
        });
        const uniqueSources = new Set<string>();
        for (const card of focalCards) {
          const sd = String(card.fields?.source_doc ?? '').trim();
          if (sd) uniqueSources.add(sd.toLowerCase());
        }
        const singleSourceEcho = focalCards.length >= 2 && uniqueSources.size <= 1;
        let opticsFlag: 'none' | '[BIAS]' | '[BIAS/TIR]' = 'none';
        let tirDetected = false;
        let maxIndexDeltaMilli = 0;
        let detail = 'Clear refraction';
        if (loopNodes.length >= 2) {
          const tir = detectEchoChamberTir(
            singleSourceEcho
              ? loopNodes.map((n, idx) => ({ ...n, indexMilli: idx % 2 === 0 ? Math.max(n.indexMilli, 1650) : Math.min(n.indexMilli, 900), incidenceDeg: 65 }))
              : loopNodes,
          );
          tirDetected = tir.tirDetected;
          maxIndexDeltaMilli = tir.maxIndexDeltaMilli;
          if (tir.tirDetected) {
            opticsFlag = '[BIAS/TIR]';
            detail = tir.trappedTransitions[0]?.result.detail ?? '[BIAS/TIR] Echo chamber detected';
          } else if (tir.flags.includes('[BIAS]')) {
            opticsFlag = '[BIAS]';
            detail = `[BIAS] Refractive index delta ${tir.maxIndexDeltaMilli} milli`;
          }
        } else if (loopNodes.length === 1) {
          const ref = evaluateOpticalRefraction({
            observerIndexMilli: loopNodes[0].indexMilli,
            sourceIndexMilli: 1000,
            incidenceDeg: loopNodes[0].incidenceDeg,
            observerLabel: loopNodes[0].id,
            sourceLabel: 'canon',
          });
          opticsFlag = ref.biasFlag;
          tirDetected = ref.totalInternalReflection;
          maxIndexDeltaMilli = ref.refractiveIndexDeltaMilli;
          detail = ref.detail;
        }
        return {
          ...c,
          optics: {
            flag: opticsFlag,
            tirDetected,
            maxIndexDeltaMilli,
            detail,
          },
        };
      });
      const cited = enrichedClusters
        .flatMap((c) => c.focalNodes.map((n) => n.cardNuid).filter((id): id is string => Boolean(id)))
        .slice(0, 8);
      session.crucible.recordStep({
        tool: 'odin_synthesis',
        action: 'synthesize_ideas',
        observer: eff.observer,
        role: eff.role,
        deterministicOrganSolved: true,
        sourceText: 'synthesize_ideas',
        targetLoreScriptV5: enrichedClusters[0]?.proposedLoreScript ?? '// cognitive synthesis',
        citedNuids: cited,
        tbdBefore: tbdCount,
        tbdAfter: tbdCount,
        rejectReason: 'none',
      });
      const clusterLines = enrichedClusters.map((c, i) => {
        const optTag =
          'optics' in c && c.optics && c.optics.flag !== 'none' ? ` ${c.optics.flag}` : '';
        return (
          `  ${i + 1}. [${c.kind}]${optTag} ${c.proposedThesisTitle} — focal: [${c.focalNodes.map((f) => f.title).join(', ')}]\n` +
          `     summary: ${c.proposedThesisSummary}\n` +
          `     anchors: [${c.sharedAnchors.slice(0, 5).join(', ')}] tensions: [${c.tensionTokens.slice(0, 5).join(', ')}]`
        );
      });
      return makeToolResult(
        [
          `@RUNE_CONTEXT 1\n// Cognitive Idea Synthesizer (scanned ${targetCards.length} cards): ${enrichedClusters.length} cluster(s)`,
          ...(clusterLines.length > 0 ? clusterLines : ['// No multi-node synthesis clusters discovered yet.']),
        ].join('\n'),
        { ok: true, action: 'synthesize_ideas', clusterCount: enrichedClusters.length, clusters: enrichedClusters },
      );
    },
  };

  // 10. ODIN_CORTEX — Situational Cortex GAR, Working Desk v5 + RSP, Ymir Organ & BDI / Midgard
  const cortexSchema = z.object({
    action: z
      .enum([
        'gar_recall',
        'desk_focus',
        'ymir_status',
        'ymir_step',
        'ymir_evolve',
        'bdi_view',
        'bdi_assert',
        'midgard_step',
        'consolidation_status',
      ])
      .default('desk_focus')
      .describe('GAR, Working Desk, Ymir, BDI/Midgard, or read-only Ring 1 consolidation_status.'),
    queryTokens: z.array(z.string()).optional().describe('Situation cues or attention query terms.'),
    topK: z.number().int().min(1).max(32).optional(),
    agentId: z.string().optional().describe('Subjective BDI agent observer ID (for Theory-of-Mind stale/false beliefs).'),
    subjectEntity: z.string().optional().describe('Card ref the BDI agent holds a belief about.'),
    beliefKey: z.string().optional(),
    beliefValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
    draftLoreScript: z.string().optional(),
    ticks: z.number().int().min(1).max(20).optional(),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinCortex: McpToolDefinition<typeof cortexSchema> = {
    name: 'odin_cortex',
    title: 'Odin Cortex — Situational GAR, Working Desk, Ymir & BDI ToM',
    description:
      'Engage Odin Situational Cortex (OOD novelty damping & associative GAR), Working Desk v5 fixed-point attention + RSP modulation, Ymir mood/Want FSM under ImmutablePromiseBook brakes, and BDI Theory-of-Mind false-belief tracking.',
    schema: cortexSchema,
    readOnlyHint: false,
    organGroup: 'specialist',
    handler: (args) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const engine = session.getEngine();
      const world = session.getWorld();
      const worldId = session.getWorldId();

      if (args.action === 'consolidation_status') {
        const limit = args.topK ? clampWakeUpQueueLimit(args.topK) : 12;
        const wakeUpActionQueue = buildWakeUpActionQueueFromWorld(world, {
          observer: eff.observer,
          role: eff.role,
          limit,
        });
        const cached = session.getLastConsolidationReceipt?.() ?? lastReceiptBySession.get(session) ?? null;
        const canSeeReceipt =
          cached !== null && (eff.role === 'creator' || cached.role !== 'creator');
        const consolidationReceipt = canSeeReceipt ? cached.receipt : null;
        const idleSleep = session.getIdleSleepStatus?.() ?? null;
        const idleSuffix = idleSleep
          ? ` idleSleep=${idleSleep.state}(cycles=${idleSleep.cyclesCompleted}) niflheim=${idleSleep.lastNiflheimCooledBeacons} bridges=${idleSleep.lastCrossBoxBridges}`
          : '';
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Cortex consolidation_status (readOnly=true): wakeup=${wakeUpActionQueue.length} receipt=${consolidationReceipt ? consolidationReceipt.outputDigest : 'none'}${idleSuffix}`,
          {
            ok: true,
            action: 'consolidation_status',
            readOnly: true,
            observer: eff.observer,
            role: eff.role,
            clampedFromEscalation: eff.clampedFromEscalation,
            wakeUpActionQueue,
            consolidationReceipt,
            ...(idleSleep ? { idleSleep } : {}),
          },
        );
      }

      if (args.action === 'gar_recall') {
        const cortex = session.getSituationalCortex();
        const originalTokens = (args.queryTokens ?? []).map((t) => String(t).trim()).filter(Boolean);
        const rawTokens = (originalTokens.length > 0 ? originalTokens : ['general']).map((t) => t.toLowerCase());
        const clueWeights: Record<string, number> = {};
        for (const t of rawTokens) clueWeights[t] = 1000;
        const ctx = cortex.makeContext(rawTokens, clueWeights, eff.observer);
        const novelty = cortex.assessContextNovelty(ctx, session.getLexicon());
        const fitMap = cortex.getFitMapForContext(ctx, session.getLexicon());

        // Surface real visible vault Lids & associative links matching queryTokens
        const topK = args.topK ?? 8;
        const qStr = rawTokens.join(' ');
        const obsCtx = {
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
        };
        const authorUnfiltered = isAuthorUnfilteredRole(obsCtx);
        let lazyEpIdx: EpistemicWorldIndex | undefined;
        const getEpIdx = (): EpistemicWorldIndex | undefined => {
          if (authorUnfiltered) return undefined;
          if (!lazyEpIdx) lazyEpIdx = buildEpistemicWorldIndex(world);
          return lazyEpIdx;
        };

        // Run bounded L0 cartridge search BEFORE GeriFrekiIndex so transient ROM reads don't stack.
        const cartSearchHits =
          originalTokens.length > 0 && session.searchCartridgeShelfL0
            ? session.searchCartridgeShelfL0(
                originalTokens.join(' '),
                eff.observer,
                eff.role,
                { maxHits: Math.min(topK, 8), queryTokens: originalTokens },
              ).hits
            : [];

        const hits = session.getGeriFrekiIndex().search(qStr, topK);
        const seenNuids = new Set<string>();
        const recalledLids: Array<{
          nuid: string;
          title: string;
          category: string;
          scoreMilli: number;
          summary: string;
          edges: string[];
          answerLabel?: string;
          cartridgeSubsystemId?: string;
        }> = [];
        const targetNuidSet = new Set<string>();
        const matchedSemCards: Array<{ card: typeof world.cards extends Map<string, infer V> ? V : never; scoreMilli: number }> = [];
        for (const h of hits) {
          const raw = world.cards.get(h.nuid);
          if (!raw || raw.deleted || raw.nuid === ROOT_ANCHOR_NUID || isTransientCartridgeBoxCard(raw)) continue;
          const c = filterCardForObserver(world, raw, obsCtx, getEpIdx());
          if (!c || seenNuids.has(c.nuid)) continue;
          seenNuids.add(c.nuid);
          targetNuidSet.add(c.nuid);
          matchedSemCards.push({ card: c, scoreMilli: h.scoreMilli });
        }
        for (const ch of cartSearchHits) {
          targetNuidSet.add(ch.card.nuid);
        }

        const adjSlice = getAdjacencyForBatch(world, targetNuidSet);
        const collectEdges = (
          adjIdx: WorldAdjacencySlice,
          nuid: string,
        ): string[] => {
          const edges: string[] = [];
          for (const l of [...(adjIdx.out.get(nuid) ?? []), ...(adjIdx.inc.get(nuid) ?? [])].slice(0, 4)) {
            if (l.isSecret && eff.role !== 'creator') continue;
            const otherId = l.sourceNuid === nuid ? l.targetNuid : l.sourceNuid;
            const oc = world.cards.get(otherId);
            if (oc && !oc.deleted) {
              edges.push(l.sourceNuid === nuid ? `>>${l.relationshipType}>> [[${oc.title}]]` : `<<${l.relationshipType}<< [[${oc.title}]]`);
            }
          }
          return edges;
        };

        for (const item of matchedSemCards) {
          const c = item.card;
          recalledLids.push({
            nuid: c.nuid,
            title: c.title,
            category: getCardCategoryLabel(c),
            scoreMilli: item.scoreMilli,
            summary: getCardSummary(c).slice(0, 140),
            edges: collectEdges(adjSlice, c.nuid),
          });
        }

        let cartridgeHitsCount = 0;
        for (const ch of cartSearchHits) {
          if (seenNuids.has(ch.card.nuid)) continue;
          seenNuids.add(ch.card.nuid);
          const exactMatch = originalTokens.some(
            (t) => t === ch.card.title || t === ch.card.fields?.symbol_name || t === ch.filePath,
          );
          const scoreMilli = exactMatch ? 980 : 860;
          recalledLids.push({
            nuid: ch.card.nuid,
            title: ch.card.title,
            category: getCardCategoryLabel(ch.card),
            scoreMilli,
            summary: getCardSummary(ch.card).slice(0, 140),
            edges: collectEdges(adjSlice, ch.card.nuid),
            answerLabel: ch.answerLabel,
            cartridgeSubsystemId: ch.subsystemId,
          });
          cartridgeHitsCount += 1;
        }

        recalledLids.sort(
          (a, b) => b.scoreMilli - a.scoreMilli || compareCodeUnit(a.title, b.title) || compareCodeUnit(a.nuid, b.nuid),
        );
        const topRecalled = recalledLids.slice(0, topK);

        const lidLines = topRecalled.map(
          (r) =>
            `- [[${r.title}]] (${r.nuid}) [${r.category}] score=${r.scoreMilli}${r.answerLabel ? ` [${r.answerLabel}${r.cartridgeSubsystemId ? ` | cartridge:${r.cartridgeSubsystemId}` : ''}]` : ''}${r.summary ? `\n    ${r.summary}` : ''}${r.edges.length ? `\n    edges: ${r.edges.join(' ; ')}` : ''}`,
        );

        return makeToolResult(
          [
            `@RUNE_CONTEXT 1\n// Situational Cortex GAR for [${rawTokens.join(', ')}]: sig="${ctx.sig}" isNovelOod=${novelty.isNovelOod} overlapMilli=${novelty.maxClueOverlapMilli} sprouts=${cortex.getSprouts().length}`,
            ...(lidLines.length > 0 ? ['// Recalled Associative Lids:', ...lidLines] : ['// No matching vault cards recalled']),
          ].join('\n'),
          {
            ok: true,
            action: 'gar_recall',
            contextSig: ctx.sig,
            novelty,
            fitMap,
            recalledLids: topRecalled,
            ...(cartridgeHitsCount > 0 ? { cartridgeHitsCount } : {}),
            telemetry: cortex.getTelemetry(),
          },
        );
      }

      if (args.action === 'desk_focus') {
        const visible = engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .filter((c) => c.nuid !== ROOT_ANCHOR_NUID);
        const queryTerms = (args.queryTokens ?? []).map((t) => t.toLowerCase());
        const records = visible.slice(0, 64).map((c, idx) => {
          const hay = `${c.title} ${getCardSummary(c)}`.toLowerCase();
          const matchHits = queryTerms.filter((q) => hay.includes(q)).length;
          const hasTbd = Object.values(c.fields ?? {}).some((v) => typeof v === 'string' && v.includes('[TBD'));
          const vis = (c.boundary?.clearance ?? 'public') as WorkingDeskVisibility;
          return {
            id: c.nuid,
            concept: c.title,
            features: [1000, matchHits * 500 + 100, hasTbd ? '[TBD]' : 100, Math.max(50, 500 - idx * 5)],
            visibility: vis,
            isSecret: c.boundary?.state === 'sealed',
          };
        });
        const attended = attendWorkingDesk({
          records,
          query: [1000, 900, 500, 300],
          observer: { id: eff.observer, role: eff.role },
          defaultTop: args.topK ?? 6,
          temperature: 1000,
          activationEnergy: 100,
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Working Desk v5 Top-${args.topK ?? 6} Focus (replayHash=${attended.replayHash})\n` +
            attended.desk.map((d) => `- ${d.id} (${d.concept}) milli=${d.milli} shareMilli=${d.shareMilli}`).join('\n'),
          { ok: true, action: 'desk_focus', attended },
        );
      }

      if (args.action === 'ymir_status') {
        if (eff.role !== 'creator') {
          return makeToolResult(
            '[Heimdall Gate] odin_cortex action "ymir_status" requires creator clearance.',
            { ok: false, error: 'creator_required', action: 'ymir_status' },
            true,
          );
        }
        const ymir = session.getYmirOrgan();
        const idleSleep = session.getIdleSleepStatus?.() ?? null;
        const idleSuffix = idleSleep
          ? ` idleSleep=${idleSleep.state}(cycles=${idleSleep.cyclesCompleted}) niflheim=${idleSleep.lastNiflheimCooledBeacons} bridges=${idleSleep.lastCrossBoxBridges}`
          : '';
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Ymir Organ: mood=${ymir.mood} tick=${ymir.tick} lessons=${ymir.getLessonDiary().length}${idleSuffix}`,
          {
            ok: true,
            action: 'ymir_status',
            snapshot: ymir.getStateSnapshot(),
            recentThoughts: ymir.getThoughtLog(5),
            lessons: ymir.getLessonDiary().slice(-5),
            ...(idleSleep ? { idleSleep } : {}),
          },
        );
      }

      if (args.action === 'ymir_evolve') {
        const res = runValkyrieSelfEvolutionPass(session, {
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.actingForCreator,
          ...(args.draftLoreScript ? { draftLoreScript: args.draftLoreScript, runSandbox: true } : {}),
        });
        const sandboxSummary = res.sandboxVerdict
          ? ` sandboxPassed=${res.sandboxVerdict.passed}(det=${res.sandboxVerdict.deterministic})`
          : '';
        const lines = [
          `@RUNE_CONTEXT 1\n// Valkyrie Self-Evolution Pass (scanned=${res.scannedProseCards} staged=${res.stagedConcepts.length} rejected=${res.rejectedConcepts.length} bridges=${res.crossBoxBridges.length} discoveredWords=${res.discoveredWords.length} pos9=${res.ninePosCoverage}/9${sandboxSummary} canonUnmutated=true)`,
          ...(res.stagedConcepts.length > 0 ? [`// Staged Concepts: ${res.stagedConcepts.join(', ')}`] : []),
          ...(res.crossBoxBridges.length > 0
            ? res.crossBoxBridges
                .slice(0, 5)
                .map((b) => `- [${b.relation} conf=${b.confidenceMilli}m] ${b.sourceNuid} <-> ${b.targetNuid}: ${b.reason}`)
            : []),
        ];
        return makeToolResult(lines.join('\n'), {
          ...res,
          action: 'ymir_evolve',
        });
      }

      if (args.action === 'ymir_step') {
        const ymir = session.getYmirOrgan();
        const visibleCards = engine.queries.card
          .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
          .filter((c) => c.nuid !== ROOT_ANCHOR_NUID && !c.deleted);
        const activeWhispers = [...world.whispers.values()].filter((w) => {
          if (w.dismissed) return false;
          if (eff.actingForCreator) return true;
          if (!w.targetNuid) return true;
          return Boolean(session.findVisibleCardByRef(w.targetNuid, eff.observer, eff.role));
        });
        const tbdCards = visibleCards.filter((c) => {
          const st = String(c.fields?.status ?? '').toLowerCase();
          if (st === 'tbd') return true;
          if (typeof c.content === 'string' && c.content.includes('[TBD')) return true;
          return Object.values(c.fields ?? {}).some((v) => typeof v === 'string' && v.includes('[TBD'));
        });
        const disputedCards = visibleCards.filter(
          (c) => String(c.fields?.status ?? '').toLowerCase() === 'disputed',
        );
        const calSnap = session.crucible.calibrationTally.getSnapshot();

        const curiosity = Math.min(1000, activeWhispers.length * 140 + tbdCards.length * 120);
        const hasConflictWhisper = activeWhispers.some((w) => /conflict|contradict|disput/i.test(w.message));
        const coherence = Math.min(1000, disputedCards.length * 250 + (hasConflictWhisper ? 200 : 0));
        const noOpenGaps =
          activeWhispers.length === 0 &&
          tbdCards.length === 0 &&
          disputedCards.length === 0 &&
          calSnap.eceMilli === 0;
        const rest = Math.min(1000, ymir.proposalsUsed * 250 + (noOpenGaps ? 700 : 50));
        const calibration_gap = calSnap.eceMilli;
        const drives = { curiosity, coherence, rest, calibration_gap };

        const traces: Array<{
          id: string;
          drive: 'curiosity' | 'coherence' | 'rest' | 'calibration_gap';
          intensityMilli: number;
          traceRef: string;
          evidenceSummary: string;
        }> = [];
        for (let i = 0; i < Math.min(4, activeWhispers.length); i += 1) {
          const w = activeWhispers[i];
          traces.push({
            id: `want_whisper_${i + 1}`,
            drive: /conflict|contradict|disput/i.test(w.message) ? 'coherence' : 'curiosity',
            intensityMilli: Math.min(950, 420 + (w.message.length % 180)),
            traceRef: w.id,
            evidenceSummary: w.message,
          });
        }
        for (let i = 0; i < Math.min(3, tbdCards.length); i += 1) {
          const card = tbdCards[i];
          traces.push({
            id: `want_tbd_${i + 1}`,
            drive: 'curiosity',
            intensityMilli: Math.min(900, 450 + i * 50),
            traceRef: `tbd:${card.nuid}`,
            evidenceSummary: `Unresolved [TBD] on ${card.title}`,
          });
        }
        for (let i = 0; i < Math.min(2, disputedCards.length); i += 1) {
          const card = disputedCards[i];
          traces.push({
            id: `want_disputed_${i + 1}`,
            drive: 'coherence',
            intensityMilli: Math.min(950, 600 + i * 50),
            traceRef: `disputed:${card.nuid}`,
            evidenceSummary: `Disputed status on ${card.title}`,
          });
        }
        if (calSnap.eceMilli > 0) {
          traces.push({
            id: 'want_calibration_ece',
            drive: 'calibration_gap',
            intensityMilli: Math.min(1000, calSnap.eceMilli),
            traceRef: `ece:${calSnap.eceMilli}`,
            evidenceSummary: `Crucible ECE calibration gap=${calSnap.eceMilli} milli`,
          });
        }

        const stepped = ymir.stepMood(drives, traces);
        const canRunSandbox =
          Boolean(stepped.selection.selectedTrace) &&
          (stepped.selection.shouldDraft || Boolean(args.draftLoreScript)) &&
          ymir.proposalsUsed < ymir.promiseBook.proposalBudget;

        let draftLoreScript: string | undefined;
        let sandboxVerdict: ReturnType<typeof runYmirDraftInSandbox> | undefined;
        let evaluation: ReturnType<typeof ymir.recordDraftEvaluation> | undefined;

        if (canRunSandbox && stepped.selection.selectedTrace) {
          draftLoreScript =
            args.draftLoreScript ??
            buildYmirLoreScriptDraft({
              drive: stepped.selection.selectedDrive,
              attentionShareMilli: stepped.selection.attentionShareMilli,
              traceRef: stepped.selection.selectedTrace.traceRef,
              gapTerm: tbdCards[0]?.title ?? visibleCards[0]?.title,
              tensionA: disputedCards[0]?.title,
              tensionB: disputedCards[1]?.title,
              calibrationHitMilli: calSnap.eceMilli > 0 ? Math.max(200, 1000 - calSnap.eceMilli) : 500,
            });
          sandboxVerdict = runYmirDraftInSandbox(engine, draftLoreScript, {
            worldId,
            seed: ymir.seed + ymir.tick,
          });
          evaluation = ymir.recordDraftEvaluation({
            proposalId: `ymir_mcp_${ymir.tick}_${ymir.proposalsUsed + 1}`,
            wantId: stepped.selection.selectedTrace.id,
            traceRef: stepped.selection.selectedTrace.traceRef,
            attentionShareMilli: stepped.selection.attentionShareMilli,
            draftLoreScript,
            sandboxId: sandboxVerdict.sandboxId,
            hardVerifier: 'sealed_key',
            kitScores: sandboxVerdict.kitScores,
            promisePassed: sandboxVerdict.promisePassed,
            secrecyPassed: sandboxVerdict.secrecyPassed,
            deterministic: sandboxVerdict.deterministic,
            improvedOverBaseline: sandboxVerdict.improvedOverBaseline,
            ...(sandboxVerdict.passed ? {} : { failureReason: sandboxVerdict.reason }),
          });
        }

        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Ymir FSM Step: ${stepped.moodBefore} -> ${stepped.moodAfter} (guard=${stepped.guard})` +
            (sandboxVerdict ? ` | sandbox=${sandboxVerdict.passed ? 'pass' : 'reject'}` : ''),
          {
            ok: true,
            action: 'ymir_step',
            drives,
            stepped,
            ...(sandboxVerdict ? { draftLoreScript, sandboxVerdict, evaluation } : {}),
            snapshot: ymir.getStateSnapshot(),
          },
        );
      }

      if (args.action === 'bdi_assert') {
        const agent = String(args.agentId ?? eff.observer).trim();
        if (!args.subjectEntity || !args.beliefKey) {
          return makeToolResult('Provide visible "subjectEntity" and "beliefKey" for bdi_assert.', { ok: false, error: 'missing_bdi_args' }, true);
        }
        const cardRes = session.resolveVisibleCardRefDetailed(args.subjectEntity, eff.observer, eff.role);
        if (isKvasirRefFailure(cardRes)) {
          return formatKvasirRefError(cardRes, args.subjectEntity, {
            action: 'bdi_assert',
            error: 'missing_bdi_args',
          });
        }
        const card = cardRes.card;
        const entry = sharedBdi.assertBelief(agent, card.nuid, args.beliefKey, args.beliefValue ?? '[TBD]', {
          tick: world.tick,
          authority: 'believed',
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// BDI Subjective Belief: agent="${agent}" believes ${card.title}.${args.beliefKey} = ${JSON.stringify(entry.value)}`,
          { ok: true, action: 'bdi_assert', agent, belief: entry },
        );
      }

      if (args.action === 'bdi_view') {
        const agent = String(args.agentId ?? eff.observer).trim();
        const beliefs = sharedBdi.getAllBeliefsForAgent(agent);
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// BDI Belief Overlay for "${agent}" (${beliefs.length} belief(s))`,
          { ok: true, action: 'bdi_view', agent, beliefs },
        );
      }

      if (session.security.readOnly || !canDirectlyCommitCanon(eff.role, session.security.readOnly)) {
        return makeToolResult('[Heimdall Gate] Midgard world tick requires writable clearance.', { ok: false, error: 'read_only' }, true);
      }
      const deltaTicks = args.ticks ?? 1;
      world.tick += deltaTicks;
      session.persistVault();
      return makeToolResult(`@RUNE_CONTEXT 1\n// Midgard stepped +${deltaTicks} tick(s) -> tick=${world.tick}`, {
        ok: true,
        action: 'midgard_step',
        tick: world.tick,
      });
    },
  };

  // 11. ODIN_CRUCIBLE — Inward Model Self-Forging, Rune Descent Calibration, Sleep/Forgetting Audit & Data Sovereignty Opt-Out
  const crucibleSchema = z.object({
    action: z
      .enum([
        'weaning_gauge',
        'predict',
        'score_outcome',
        'sleep_step',
        'sleep_accept',
        'forgetting_audit',
        'flush_refinery',
        'set_opt_out',
        'purge_crucible',
        'job_status',
        'job_list',
        'job_cancel',
        'reflex_mine',
        'reflex_run',
      ])
      .default('weaning_gauge')
      .describe('Inward Crucible controls: Transducer Sovereignty gauge, Rune Descent Brier/ECE calibration, CPU Sleep Cycle staged for review (sleep_accept writes it), 8-Sleep Forgetting Audit, Refinery v2 sidecar-masked distillation, Opt-Out / Purge, or poll/cancel background sleep jobs.'),
    conceptId: z.string().optional().describe('Concept or domain tag for Rune Descent prediction.'),
    statement: z.string().optional().describe('Falsifiable prediction statement logged BEFORE checking outcome.'),
    probabilityMilli: z.number().int().min(0).max(1000).optional().describe('Predicted probability in milli-units (0-1000, e.g. 750 = 75%).'),
    predictionId: z.string().optional().describe('Prediction ID returned by action="predict".'),
    outcome: z.boolean().optional().describe('Verified ground-truth boolean outcome for score_outcome.'),
    optOut: z.boolean().optional().describe('Training capture is off until turned on. Pass false to enable capture; true to turn it off.'),
    purgeScope: z.enum(['staging', 'sidecars', 'all']).optional().describe('What local Crucible files to wipe on purge_crucible.'),
    background: z.boolean().optional().describe('Run sleep_step asynchronously and return jobId immediately (default true when vault > 1500 cards).'),
    jobId: z.string().optional().describe('Background job ID for job_status or job_cancel.'),
    maxActions: z.number().int().min(1).max(50).optional().describe('Max actions per sleep step (default 10).'),
    fullScan: z.boolean().optional().describe('Force full-vault sleep scan instead of incremental dirty-card sleep.'),
    inputText: z.string().optional(),
    bindings: z.record(z.string(), z.string()).optional(),
    asObserver: z.string().optional(),
    asRole: z.string().optional(),
  });

  const odinCrucible: McpToolDefinition<typeof crucibleSchema> = {
    name: 'odin_crucible',
    title: 'Odin Crucible — Sovereignty, Calibration, Sleep & Open-Source Opt-Out',
    description:
      'Manage Odin Inward Crucible: log/score Rune Descent calibrated predictions, run CPU Sleep consolidation & 8-Sleep Forgetting Audits, flush entity-masked Refinery v2 training/DPO sets, inspect the Transducer Sovereignty gauge, or toggle Opt-Out / Purge.',
    schema: crucibleSchema,
    readOnlyHint: false,
    organGroup: 'specialist',
    _meta: { ui: { resourceUri: HLIDSKJALF_UI_URI } },
    handler: (args, rpcCtx) => {
      const eff = resolveEffectiveObserver(session.security, args.asObserver, args.asRole);
      const world = session.getWorld();

      if (args.action === 'weaning_gauge') {
        const snap = session.crucible.getSovereigntySnapshot();
        const reflexMetrics = session.getSleipnirRegistry?.()?.getMetrics() ?? null;
        const reflexSuffix = reflexMetrics
          ? ` reflexes=${reflexMetrics.activeRuleCount} hits=${reflexMetrics.reflexParseHits + reflexMetrics.reflexRealizeHits} tokensSaved=~${reflexMetrics.estimatedLlmTokensSaved}`
          : '';
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Odin Crucible Sovereignty: optOut=${snap.optOut} deterministicRatio=${(snap.metrics.sovereigntyRatioMilli / 10).toFixed(1)}% (${snap.metrics.deterministicOrganSolvedOps}/${snap.metrics.totalCognitiveOps}) brierMilli=${snap.brierScoreMilli}${reflexSuffix}`,
          {
            ok: true,
            action: 'weaning_gauge',
            sovereignty: snap,
            ...(reflexMetrics ? { reflexMetrics } : {}),
          },
        );
      }

      if (args.action === 'reflex_run') {
        const registry = session.getSleipnirRegistry?.();
        if (!registry) {
          return makeToolResult('Reflex registry unavailable in this session.', { ok: false, error: 'reflex_unavailable' }, true);
        }
        if (args.bindings) {
          const ruleId = String(args.conceptId ?? '').trim();
          const out = registry.realizeMouth(ruleId, args.bindings);
          if (!isSleipnirMouthFailure(out)) {
            session.crucible.recordStep({
              tool: 'odin_crucible',
              action: 'reflex_run',
              observer: eff.observer,
              role: eff.role,
              deterministicOrganSolved: true,
              sourceText: ruleId,
              targetLoreScriptV5: out.text,
              citedNuids: [],
              tbdBefore: 0,
              tbdAfter: 0,
              rejectReason: 'none',
            });
            return makeToolResult(
              `@RUNE_CONTEXT 1\n// Reflex Mouth [${out.ruleId}] (0 LLM tokens, ~${out.tokensSavedEstimate} saved): ${out.text}`,
              { ok: true, action: 'reflex_run', mode: 'mouth', ...out },
            );
          }
          return makeToolResult(
            `Reflex Mouth failed (${out.error})${out.missingSlots ? `: missing ${out.missingSlots.join(', ')}` : ''}.`,
            { action: 'reflex_run', mode: 'mouth', ...out },
            true,
          );
        }
        if (args.inputText !== undefined) {
          const ear = registry.matchEar(args.inputText);
          if (isSleipnirEarMatch(ear)) {
            session.crucible.recordStep({
              tool: 'odin_crucible',
              action: 'reflex_run',
              observer: eff.observer,
              role: eff.role,
              deterministicOrganSolved: true,
              sourceText: args.inputText,
              targetLoreScriptV5: `// Ear matched ${ear.ruleId}`,
              citedNuids: [],
              tbdBefore: 0,
              tbdAfter: 0,
              rejectReason: 'none',
            });
            return makeToolResult(
              `@RUNE_CONTEXT 1\n// Reflex Ear [${ear.ruleId}] (0 LLM tokens, ~${ear.tokensSavedEstimate} saved): ${JSON.stringify(ear.bindings)}`,
              { ok: true, action: 'reflex_run', mode: 'ear', ...ear },
            );
          }
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// Reflex Ear miss (checked=${ear.checkedRules}): fallback to transducer.`,
            { ok: true, action: 'reflex_run', mode: 'ear', ...ear },
          );
        }
        return makeToolResult('Provide "inputText" (Ear) or "conceptId" + "bindings" (Mouth).', { ok: false, error: 'missing_reflex_args' }, true);
      }

      if (args.action === 'forgetting_audit') {
        const audit = session.crucible.runForgettingAudit();
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// 8-Sleep Anti-Catastrophic-Forgetting Audit: passed=${audit.passed} replayIdentical=${audit.replayIdentical}`,
          { ok: audit.passed, action: 'forgetting_audit', audit },
        );
      }

      if (session.security.readOnly) {
        return makeToolResult('[Heimdall Gate] Session is read-only; Crucible mutations are disabled.', { ok: false, error: 'read_only' }, true);
      }

      if (eff.role !== 'creator') {
        return makeToolResult('[Heimdall Gate] Crucible dataset/opt-out/sleep controls require creator clearance.', { ok: false, error: 'creator_required' }, true);
      }

      if (args.action === 'reflex_mine') {
        const registry = session.getSleipnirRegistry?.();
        if (!registry) {
          return makeToolResult('Reflex registry unavailable in this session.', { ok: false, error: 'reflex_unavailable' }, true);
        }
        const report = registry.mineFromWorld(session.getEngine(), session.getWorldId(), eff.observer, eff.role);
        session.crucible.recordStep({
          tool: 'odin_crucible',
          action: 'reflex_mine',
          observer: eff.observer,
          role: eff.role,
          deterministicOrganSolved: true,
          sourceText: 'reflex_mine',
          targetLoreScriptV5: `// Reflex rules=${report.activeRuleCount} avgNcd=${report.avgCompressionSavingsMilli}m`,
          citedNuids: [],
          tbdBefore: 0,
          tbdAfter: 0,
          rejectReason: 'none',
        });
        const topLines = report.rules
          .slice(0, 6)
          .map((e) => `  - [${e.rule.id}] fit=${e.rule.fitnessMilli}m ncd=${e.compressionSavingsMilli}m hits=${e.hits} pattern="${e.rule.pattern}"`);
        return makeToolResult(
          [
            `@RUNE_CONTEXT 1\n// Zero-LLM Reflex Mining: active=${report.activeRuleCount} candidates=${report.minedCandidates} acceptedNcd=${report.acceptedByNcd} rejectedNcd=${report.rejectedByNcd} rejectedTir=${report.rejectedByTir} pruned=${report.prunedBySlimeMold} avgSavings=${report.avgCompressionSavingsMilli}m`,
            ...topLines,
          ].join('\n'),
          { ok: true, action: 'reflex_mine', report },
        );
      }

      if (args.action === 'predict') {
        const reg = session.crucible.registerPrediction({
          conceptId: args.conceptId ?? 'CONCEPT:general.01',
          statement: args.statement ?? 'Hypothesis holds under hard verification',
          probabilityMilli: args.probabilityMilli ?? 500,
        });
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Rune Descent Prediction Logged: id="${reg.predictionId}" probMilli=${reg.probabilityMilli}`,
          { ok: true, action: 'predict', ...reg },
        );
      }

      if (args.action === 'score_outcome') {
        if (!args.predictionId || args.outcome === undefined) {
          return makeToolResult('Provide "predictionId" and boolean "outcome".', { ok: false, error: 'missing_outcome_args' }, true);
        }
        const scored = session.crucible.scorePredictionOutcome({
          predictionId: args.predictionId,
          outcome: args.outcome,
        });
        rpcCtx.notifyResourceUpdated('odin://crucible/sovereignty');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Rune Descent Scored: found=${scored.found} brierMilli=${scored.brierScoreMilli} eceMilli=${scored.eceMilli} habitDelta=${scored.habitDeltaApplied}`,
          { ok: scored.found, action: 'score_outcome', ...scored },
          !scored.found,
        );
      }

      if (args.action === 'set_opt_out') {
        const next = args.optOut ?? true;
        const res = session.crucible.setOptOut(next, next);
        rpcCtx.notifyResourceUpdated('odin://crucible/sovereignty');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Crucible Training Capture Opt-Out = ${res.optOut} (purgedStaging=${res.purgedStaging})`,
          { ok: true, action: 'set_opt_out', ...res },
        );
      }

      if (args.action === 'purge_crucible') {
        const scope = args.purgeScope ?? 'staging';
        const res = session.crucible.purge(scope);
        rpcCtx.notifyResourceUpdated('odin://crucible/sovereignty');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Purged local Crucible files (scope=${scope}): ${res.purgedFiles.join(', ') || 'none'}`,
          { ok: true, action: 'purge_crucible', scope, ...res },
        );
      }

      if (args.action === 'job_list') {
        const list = session.jobs.listJobs().filter((j) => j.kind === 'sleep_step');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Crucible Sleep Jobs (${list.length})\n` +
            (list.map((j) => `- ${j.id} [${j.status}] ${j.progress}`).join('\n') || '// none'),
          { ok: true, action: 'job_list', jobs: list },
        );
      }

      if (args.action === 'job_cancel') {
        const rec = args.jobId ? session.jobs.cancelJob(args.jobId) : null;
        if (!rec) return makeToolResult(`Job "${args.jobId ?? ''}" not found.`, { ok: false, error: 'job_not_found' }, true);
        return makeToolResult(`@RUNE_CONTEXT 1\n// Cancelled job ${rec.id} (status=${rec.status})`, { ok: true, action: 'job_cancel', job: rec });
      }

      if (args.action === 'job_status') {
        const rec = args.jobId ? session.jobs.getStatus(args.jobId) : null;
        if (!rec) return makeToolResult(`Job "${args.jobId ?? ''}" not found.`, { ok: false, error: 'job_not_found' }, true);
        if (rec.status === 'completed' && rec.resultText) {
          return makeToolResult(rec.resultText, { ok: true, action: 'job_status', job: rec, ...(rec.resultData ?? {}) });
        }
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Job ${rec.id}: status=${rec.status} progress="${rec.progress}"${rec.error ? ` error="${rec.error}"` : ''}`,
          { ok: rec.status !== 'failed', action: 'job_status', job: rec },
          rec.status === 'failed',
        );
      }

      if (args.action === 'sleep_accept') {
        if (session.security.readOnly) {
          return makeToolResult('[Heimdall Gate] Session is read-only.', { ok: false, error: 'read_only' }, true);
        }
        const staged = loadStagedSleep(session);
        if (!staged) {
          return makeToolResult(
            'Nothing is staged. Run sleep_step, review the proposals, then accept.',
            { ok: false, action: 'sleep_accept', error: 'nothing_staged' },
            true,
          );
        }
        if (
          world.changes.length !== staged.changeCount ||
          world.links.length !== staged.linkCount ||
          liveCardCount(session) !== staged.liveCardCount
        ) {
          clearStagedSleep(session);
          return makeToolResult(
            'The vault changed after this Sleep was staged. Nothing was written. Run sleep_step again.',
            { ok: false, action: 'sleep_accept', error: 'stale_staging' },
            true,
          );
        }
        const sleepRes = runCoreSleepCycleStep({
          engine: session.getEngine(),
          worldId: session.getWorldId(),
          lexicon: session.getLexicon(),
          beliefLedger: session.getBeliefLedger(),
          commitPolicy: 'apply-approved',
          approvedProposalIds: staged.approvedProposalIds,
          incremental: staged.incremental,
          sinceChangeCursor: staged.sinceChangeCursor,
          maxActionsPerCycle: staged.maxActions,
          observer: eff.observer,
          role: eff.role,
          organToggles: resolvePantheonOrganToggles(process.env),
          ...(session.getEchoCooling ? { echoCooling: session.getEchoCooling() } : {}),
          ...(session.getBehavioralControlState ? { behavioralControl: session.getBehavioralControlState() } : {}),
        });
        lastReceiptBySession.set(session, { receipt: sleepRes.consolidationReceipt, role: eff.role });
        session.setLastConsolidationReceipt?.({ receipt: sleepRes.consolidationReceipt, role: eff.role });
        if (sleepRes.behavioralDecision?.nextState && session.setBehavioralControlState) {
          session.setBehavioralControlState(sleepRes.behavioralDecision.nextState);
        }
        const appliedProposalIds = sleepRes.proposals.filter((p) => p.applied).map((p) => p.id);
        clearStagedSleep(session);
        session.persistVault();
        rpcCtx.notifyResourceUpdated('odin://crucible/sovereignty');
        return makeToolResult(
          `@RUNE_CONTEXT 1\n// Sleep accepted into canon: applied=${sleepRes.appliedCount} batchId="${sleepRes.batchId ?? 'none'}"`,
          {
            ok: true,
            action: 'sleep_accept',
            appliedCount: sleepRes.appliedCount,
            stagedCount: sleepRes.stagedCount,
            batchId: sleepRes.batchId,
            approvedProposalIds: staged.approvedProposalIds,
            appliedProposalIds,
            acceptedSummaries: staged.summaries,
            compactedAndSealed: sleepRes.summary.compactedAndSealed,
            templatesMined: sleepRes.summary.templatesMined,
            templatesPruned: sleepRes.summary.templatesPruned,
            echoCoolingHeatMilli: sleepRes.cortexSummary?.echoCoolingHeatMilli ?? null,
            behavioralDecision: sleepRes.behavioralDecision?.decision ?? null,
            consolidationReceipt: sleepRes.consolidationReceipt,
            wakeUpActionQueue: sleepRes.wakeUpActionQueue,
          },
        );
      }

      if (args.action === 'sleep_step') {
        if (session.security.readOnly) {
          return makeToolResult('[Heimdall Gate] Session is read-only.', { ok: false, error: 'read_only' }, true);
        }

        const executeSleepTask = () => {
          const isLargeVault = world.cards.size > 1500;
          const useIncremental = !args.fullScan;
          const cursorStart =
            lastSleepChangeCursor ??
            (isLargeVault ? Math.max(0, world.changes.length - 50) : 0);

          const sleepRes = runCoreSleepCycleStep({
            engine: session.getEngine(),
            worldId: session.getWorldId(),
            lexicon: session.getLexicon(),
            beliefLedger: session.getBeliefLedger(),
            commitPolicy: 'stage-review',
            incremental: useIncremental,
            sinceChangeCursor: cursorStart,
            maxActionsPerCycle: args.maxActions ?? 10,
            observer: eff.observer,
            role: eff.role,
            organToggles: resolvePantheonOrganToggles(process.env),
            ...(session.getEchoCooling ? { echoCooling: session.getEchoCooling() } : {}),
            ...(session.getBehavioralControlState ? { behavioralControl: session.getBehavioralControlState() } : {}),
          });
          lastReceiptBySession.set(session, { receipt: sleepRes.consolidationReceipt, role: eff.role });
          session.setLastConsolidationReceipt?.({ receipt: sleepRes.consolidationReceipt, role: eff.role });
          if (sleepRes.behavioralDecision?.nextState && session.setBehavioralControlState) {
            session.setBehavioralControlState(sleepRes.behavioralDecision.nextState);
          }
          lastSleepChangeCursor = sleepRes.incremental?.changeCursorAfter ?? world.changes.length;
          const unappliedProposals = sleepRes.proposals.filter((p) => !p.applied && !p.blockedByImmune);
          const approvedProposalIds = unappliedProposals.slice(0, args.maxActions ?? 10).map((p) => p.id);
          const summaries = unappliedProposals
            .slice(0, 12)
            .map((p) => `[${p.job}] ${p.summary}`);
          if (sleepRes.stagedCount > 0 && approvedProposalIds.length > 0) {
            saveStagedSleep(session, {
              changeCount: world.changes.length,
              linkCount: world.links.length,
              liveCardCount: liveCardCount(session),
              proposalCount: sleepRes.stagedCount,
              approvedProposalIds,
              summaries,
              sinceChangeCursor: cursorStart,
              incremental: useIncremental,
              maxActions: args.maxActions ?? 10,
            });
          } else {
            clearStagedSleep(session);
          }
          const flushed = session.crucible.flushToSindriRefinery(world);
          session.persistVault();
          rpcCtx.notifyResourceUpdated('odin://crucible/sovereignty');

          const text = [
            `@RUNE_CONTEXT 1\n// Odin CPU Sleep staged for review (not written to canon): staged=${sleepRes.stagedCount} applied=${sleepRes.appliedCount}`,
            `// Accept with odin_crucible({ action: "sleep_accept" }) after review.`,
            `// Incremental: scanned=${sleepRes.incremental?.cardsScanned ?? 0}/${sleepRes.incremental?.totalActiveCards ?? world.cards.size}`,
            `// Crucible Flush: train=${flushed.trainCount} dpo=${flushed.dpoPairCount} leakedRealIds=${flushed.leakedRealIdCount}`,
            ...(summaries.length > 0 ? ['// Staged proposals:', ...summaries.map((line) => `  - ${line}`)] : []),
          ].join('\n');
          return {
            text,
            data: {
              ok: true,
              action: 'sleep_step',
              committed: false,
              batchId: sleepRes.batchId,
              appliedCount: sleepRes.appliedCount,
              stagedCount: sleepRes.stagedCount,
              proposals: summaries,
              sleepSummary: sleepRes.summary,
              consolidationReceipt: sleepRes.consolidationReceipt,
              wakeUpActionQueue: sleepRes.wakeUpActionQueue,
              crucibleFlush: flushed,
            },
          };
        };

        const runAsync = args.background ?? world.cards.size > 1500;
        if (runAsync) {
          const job = session.jobs.enqueue('sleep_step', () => executeSleepTask());
          return makeToolResult(
            `@RUNE_CONTEXT 1\n// Started background Odin Sleep Step jobId="${job.id}" (status=${job.status}). Poll via odin_crucible({ action: "job_status", jobId: "${job.id}" }).`,
            { ok: true, action: 'sleep_step', status: job.status, jobId: job.id, background: true },
          );
        }

        const syncOut = executeSleepTask();
        return makeToolResult(syncOut.text, syncOut.data);
      }

      const flushed = session.crucible.flushToSindriRefinery(world);
      rpcCtx.notifyResourceUpdated('odin://crucible/sovereignty');
      return makeToolResult(
        flushed.optedOut
          ? '@RUNE_CONTEXT 1\n// Crucible is OPTED OUT — zero training episodes recorded or exported.'
          : `@RUNE_CONTEXT 1\n// Refinery v2 Flushed: train=${flushed.trainCount} dev=${flushed.devCount} dpoPairs=${flushed.dpoPairCount} leakedRealIdCount=${flushed.leakedRealIdCount} skippedHoldouts=${flushed.skippedHoldoutCount}`,
        { ok: true, action: 'flush_refinery', ...flushed },
      );
    },
  };

  // APP-ONLY ZERO-TOKEN TOOLS (hidden from LLM system prompt via visibility: ["app"])
  const uiSnapshotSchema = z.object({});
  const uiSnapshotTool: McpToolDefinition<typeof uiSnapshotSchema> = {
    name: '_odin_ui_snapshot',
    title: 'Hlidskjalf App Snapshot',
    description: 'App-only zero-token Hlidskjalf snapshot fetcher.',
    schema: uiSnapshotSchema,
    readOnlyHint: true,
    organGroup: 'app',
    _meta: { ui: { visibility: ['app'] } },
    handler: () => {
      const snapshot = buildHlidskjalfUiSnapshot(session);
      return makeToolResult('ok', { ok: true, snapshot });
    },
  };

  const uiActionSchema = z.object({
    op: z.enum(['set_opt_out', 'flush_refinery', 'purge']),
    optOut: z.boolean().optional(),
    scope: z.enum(['staging', 'sidecars', 'all']).optional(),
  });
  const uiActionTool: McpToolDefinition<typeof uiActionSchema> = {
    name: '_odin_ui_action',
    title: 'Hlidskjalf App Sovereignty Action',
    description: 'App-only zero-token Crucible sovereignty controls.',
    schema: uiActionSchema,
    readOnlyHint: false,
    organGroup: 'app',
    _meta: { ui: { visibility: ['app'] } },
    handler: (args, rpcCtx) => {
      if (session.security.readOnly) {
        return makeToolResult('Session is read-only.', { ok: false, error: 'read_only' }, true);
      }
      if (session.security.maxRole !== 'creator') {
        return makeToolResult('Creator clearance required.', { ok: false, error: 'creator_required' }, true);
      }
      if (args.op === 'set_opt_out') {
        session.crucible.setOptOut(Boolean(args.optOut), Boolean(args.optOut));
      } else if (args.op === 'flush_refinery') {
        session.crucible.flushToSindriRefinery(session.getWorld());
      } else if (args.op === 'purge') {
        session.crucible.purge(args.scope ?? 'staging');
      }
      rpcCtx.notifyResourceUpdated('odin://crucible/sovereignty');
      const snapshot = buildHlidskjalfUiSnapshot(session);
      return makeToolResult('ok', { ok: true, snapshot });
    },
  };

  return [
    odinSolver,
    odinSynthesis,
    odinCortex,
    odinCrucible,
    uiSnapshotTool,
    uiActionTool,
  ];
}
