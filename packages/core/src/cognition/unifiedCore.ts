// @target: /packages/core/src/cognition/unifiedCore.ts [new file] | @lang: typescript | @theory: Cognitive Architecture & Data-Oriented Design
// @intent: Unify Arena, Fuzzy, CSR Influence Maps, Bayesian VoI, CSP/WFC, Lean Rete, Epistemic Blackboard, BDI, HTN, Storylets/Director, and MCTS behind one deterministic runtime facade.

import type { LoreEngineInstance } from '../api/createEngine';
import { FIXED_SCALE, isTbdSentinel } from '../kernel/fixedMath';
import {
  createSleepDStarRouteCache,
  type SleepDStarRouteCache,
} from '../knowledge/huginn/huginnNavigator';
import {
  projectCognitiveNodeForObserver,
  type ObserverRole,
  type ProjectCognitiveNodeOptions,
  type ReadObserverContext,
} from '../knowledge/huginn/chokePoint';
import {
  runRealGraphGarDecision,
  type GarDecisionOptions,
  type GarDecisionResult,
} from '../knowledge/huginn/garEngine';
import { SituationalCortex } from './situationalCortex';
import {
  createDualControlState,
  type DualControlState,
  type BehavioralControlStepResult,
} from './behavioralControl';
import { EchoStateReservoir } from './relevance/echoStateCooling';
import { ConceptHabitOverlay } from './conceptHabitOverlay';
import {
  assembleFractalHorizon as assembleFractalHorizonDoc,
  type FractalHorizonOptions,
  type FractalHorizonResult,
} from '../knowledge/muninn/contextHorizonAssembler';
import { createLatencyQueue } from '../lorescript/v4/conformance';
import { reconstructCardAfterFromDiff, type ChangeLogEntry, type CoreWorldState } from '../persistence/store';
import type { ActionDefinition, FactValue, GoalDefinition, SimulationCycle, UtilityDrive } from '../sim/contracts';
import { ActionRegistry, createActionRegistry } from '../sim/actionRegistry';
import {
  weaveNornFate,
  type NornWeaveResult,
  type WeaveNornOptions,
} from '../intent/norn/nornEngine';
import type { CognitiveNodeView } from '../ucs/cognitiveNodeSchema';
import { CognitiveSymbolTable, FactArena, FactKind, applyJournalChangesToArena, loadWorldIntoArena } from './arena';
import { compileBayesianNetwork, computeValueOfInformation, inferPosteriors, type BayesInferenceResult, type BayesVoiCandidate, type CompiledBayesNet } from './bayesian';
import { BdiAgentRuntime, type BdiEvaluationResult, type IntentionCommitmentMode } from './bdi';
import { EpistemicBlackboard, runBlackboardCycle, type BlackboardCycleResult, type BlackboardEntry, type KnowledgeSourceDef } from './blackboard';
import {
  FractalTopologyIndex,
  NodeBoundaryTable,
  compileCardLoreScriptToNode,
  ingestCoreLinksIntoTopology,
  propagateContainerRollups,
  stepNodeFsms,
} from './cognitiveNode';
import {
  CognitiveOntologyRegistry,
  compileOntologyCspConstraints,
  createLegacyNarrativeVttPackAdapter,
  type CognitiveOntologyPack,
} from './cognitiveOntology';
import { collapseSuperpositions, type CspConstraintDef, type CspProblem, type CspSolveOptions, type CspSolveResult } from './cspWfc';
import { evaluateFuzzyRuleSet, type FuzzyEvaluationResult, type FuzzyRuleDef } from './fuzzy';
import { buildCsrFromWorld, combineChannels, createInfluenceFieldSet, diffuseChannel, seedChannel, topKInfluencedNodes, type CsrGraph, type GraphInfluenceFieldSet } from './graphInfluence';
import { planHtnTask, type HtnDomain, type HtnPlanResult } from './htn';
import { compileUnifiedLoreScriptBundle, type UnifiedLoreScriptBundle } from './loreScriptCompiler';
import { createMctsTreePool, runMctsSearch, type MctsSearchResult, type MctsTreePool } from './mcts';
import {
  MetacognitiveRspEngine,
  injectModulationIntoArena,
  type MetacognitiveModulationProfile,
} from './metacognitiveRsp';
import { LeanReteEngine, type ReteAgendaItem } from './rete';
import {
  MimirAfferentMemory,
  commitAfferentFrameToArena,
  compileAfferentSensoryFrame,
  type AfferentDomainKind,
  type SensoryProprioceptiveFrame,
} from './sensoryProprioception';
import { AiDirector, StoryletDeck, type SelectedStorylet } from './storylets';
import {
  runCoreSleepCycleStep,
  type SleepCycleStepInput,
  type SleepCycleStepResult,
} from './sleepCycle';
import { YggdrasilLexicalGraph, getDefaultYggdrasilLexicon } from './yggdrasilLexicalGraph';
import { SpatialSystem, type SpatialRelationshipTriple } from '../time/systems/spatialGraph';
import type { WorldRegistry } from '../time/worldRegistry';
import { compileLoreScriptProgram, type CompiledConceptBlock, type LoreScriptProgram } from '../lorescript/v5/compiler';
import { foldEntityName } from './nameFold';
import type { AnalyzeLoreScriptOptions } from '../lorescript/v4/conformance';

export interface UnifiedCoreTelemetry {
  arena: ReturnType<FactArena['getTelemetry']>;
  reteRules: number;
  reteAlphas: number;
  blackboardEntries: number;
  storyletsRegistered: number;
  directorTensionMilli: number;
  mctsPoolCapacity: number;
  mctsPoolLastUsed: number;
  csrNodes: number;
  csrEdges: number;
  rspEquilibriumStressMilli: number;
  rspDominantTag: string;
  ontologyPrimitiveCount: number;
  loadedPacks: string[];
  spatialNodeCount: number;
  mimirAssimilatedCount: number;
  lexiconSynsetCount: number;
  topologyEdges: number;
  sealedBoundaries: number;
  causalCycles: number;
  pendingLatencyItems: number;
  echoCoolingHeatMilli?: number;
  behavioralLastDecision?: BehavioralControlStepResult['decision'];
  lastCompactedAndSealed?: number;
  lastTemplatesMined?: number;
  lastTemplatesPruned?: number;
}

export interface UnifiedCognitiveCycleOptions {
  world: CoreWorldState;
  observer: string;
  role: ObserverRole;
  entityNuid: string;
  tick: number;
  seed: number;
  rootTaskId?: string;
  goal?: GoalDefinition;
  drives?: readonly UtilityDrive[];
  actions?: readonly ActionDefinition[];
  knowledgeSources?: readonly KnowledgeSourceDef[];
  enableMcts?: boolean;
  mctsIterations?: number;
  mctsDepth?: number;
  mctsExplorationMilli?: number;
  bdiCommitment?: IntentionCommitmentMode;
  autoModulateWithRsp?: boolean;
  /**
   * When true, runs an idle read-only deliberation slice: evaluates Rete agenda,
   * Blackboard, BDI canon observation, Fuzzy rules, RSP modulation snapshot, and
   * AI Director storylets without mutating canon or FactArena and with MCTS disabled.
   */
  readOnly?: boolean;
  determinize?: (arena: FactArena, iterSeed: number) => void;
}

export interface UnifiedCognitiveCycleResult {
  tick: number;
  entityNuid: string;
  readOnly: boolean;
  reteAgenda: ReteAgendaItem[];
  blackboardCycle: BlackboardCycleResult;
  observerBlackboardView: BlackboardEntry[];
  bdiResult: BdiEvaluationResult | null;
  fuzzyEvaluation: FuzzyEvaluationResult | null;
  rspModulation: MetacognitiveModulationProfile;
  selectedStorylets: SelectedStorylet[];
  htnResult: HtnPlanResult | null;
  mctsResult: MctsSearchResult | null;
  telemetry: UnifiedCoreTelemetry;
}

export interface UnifiedCognitiveCore {
  readonly symbols: CognitiveSymbolTable;
  readonly arena: FactArena;
  readonly rete: LeanReteEngine;
  readonly blackboard: EpistemicBlackboard;
  readonly bdi: BdiAgentRuntime;
  readonly storylets: StoryletDeck;
  readonly director: AiDirector;
  readonly mctsPool: MctsTreePool;
  readonly ontology: CognitiveOntologyRegistry;
  readonly rsp: MetacognitiveRspEngine;
  readonly spatial: SpatialSystem;
  readonly mimir: MimirAfferentMemory;
  readonly lexicon: YggdrasilLexicalGraph;
  readonly topology: FractalTopologyIndex;
  readonly boundaries: NodeBoundaryTable;
  readonly situationalCortex: SituationalCortex;
  readonly latencyQueue: ReturnType<typeof createLatencyQueue>;
  registerOntologyPack(pack: CognitiveOntologyPack): void;
  stimulateRsp(stimuli: ReadonlyArray<{ id: string; deltaPpm: number }>): MetacognitiveModulationProfile;
  stepMetacognitiveRsp(ticks?: number): MetacognitiveModulationProfile;
  compileOntologyConstraints(
    slotVariables: readonly string[],
    domainBySlot: Record<string, readonly string[]>,
  ): CspConstraintDef[];
  ingestAfferentProse(
    text: string,
    options?: {
      domain?: AfferentDomainKind;
      validSymbols?: readonly string[];
      aliasToSymbol?: ReadonlyMap<string, string>;
      houses?: number;
    },
  ): SensoryProprioceptiveFrame;
  getHtnDomain(): HtnDomain;
  setHtnDomain(domain: HtnDomain): void;
  getFuzzyRules(): readonly FuzzyRuleDef[];
  setFuzzyRules(rules: readonly FuzzyRuleDef[]): void;
  getBayesNet(): CompiledBayesNet | null;
  setBayesNet(net: CompiledBayesNet | null): void;
  getConstraintProblems(): readonly CspProblem[];
  loadLoreScriptBundle(source: string): UnifiedLoreScriptBundle;
  commitCompiledConcepts(concepts: readonly CompiledConceptBlock[]): CompiledConceptBlock[];
  executeLoreScriptProgram(
    source: string,
    options?: {
      entityId?: string;
      taskName?: string;
      seed?: number;
      analyzeOptions?: AnalyzeLoreScriptOptions;
      /** When false, @CONCEPT blocks stay in the program IR and are not written to Yggdrasil. */
      commitConcepts?: boolean;
    },
  ): {
    program: LoreScriptProgram;
    conceptsCommitted: CompiledConceptBlock[];
    edgesAdded: number;
    htnPlan: HtnPlanResult | null;
  };
  syncFromEngine(engine: LoreEngineInstance, worldId?: string): { dirtySlotCount: number; nodeCount: number; edgeCount: number };
  ingestJournalChanges(changes: readonly ChangeLogEntry[]): { dirtySlotCount: number; agenda: ReteAgendaItem[] };
  computeInfluenceFields(options?: { iterations?: number; topK?: number }): {
    topTbdNodes: Array<{ nodeIdx: number; nodeId: string; scoreMilli: number }>;
    topRiskNodes: Array<{ nodeIdx: number; nodeId: string; scoreMilli: number }>;
    topPriorityNodes: Array<{ nodeIdx: number; nodeId: string; scoreMilli: number }>;
  };
  diagnoseAndRankTbd(
    targetVar: string,
    evidence: Record<string, string | number>,
    candidateIds?: readonly string[],
  ): { inference: BayesInferenceResult; voiRanking: BayesVoiCandidate[] } | null;
  collapseTbdSuperpositions(problem: CspProblem, options?: CspSolveOptions): CspSolveResult;
  stepCognitiveCycle(options: UnifiedCognitiveCycleOptions): UnifiedCognitiveCycleResult;
  projectNode(
    world: CoreWorldState,
    nuid: string,
    ctx: ReadObserverContext,
    options?: ProjectCognitiveNodeOptions,
  ): CognitiveNodeView | null;
  assembleFractalHorizon(
    world: CoreWorldState,
    focalNuid: string,
    ctx: ReadObserverContext,
    options?: FractalHorizonOptions,
  ): FractalHorizonResult;
  stepBoundaryDiffusion(options?: { iterations?: number; topK?: number }): {
    rollups: { nodesProcessed: number; aggregateRiskMilli: number; totalTbdRollup: number };
    influence: ReturnType<UnifiedCognitiveCore['computeInfluenceFields']>;
  };
  stepNodeFsmsForEntity(entityNuid: string): ReturnType<typeof stepNodeFsms>;
  syncWithEdda(edda: WorldRegistry, world: CoreWorldState, ctx: ReadObserverContext): {
    syncedNodes: number;
    boundariesSynced: number;
  };
  readonly actionRegistry: ActionRegistry;
  weaveNorn(
    options: Omit<WeaveNornOptions, 'actionRegistry'> & {
      entityNuid?: string;
      actionRegistry?: ActionRegistry;
    },
  ): NornWeaveResult;
  getPendingSleepDirtyEntities(): string[];
  consumePendingSleepDirtyEntities(): string[];
  runSleepCycle(
    input: Omit<SleepCycleStepInput, 'arena' | 'lexicon'> & {
      lexicon?: YggdrasilLexicalGraph;
    },
  ): SleepCycleStepResult;
  runGarDecision(world: CoreWorldState, options: GarDecisionOptions): GarDecisionResult;
  getTelemetry(): UnifiedCoreTelemetry;
}

export function createUnifiedCognitiveCore(
  options: {
    arena?: FactArena;
    targetTensionCurveMilli?: readonly number[];
    initialTensionMilli?: number;
    mctsPoolCapacity?: number;
    arenaInitialCapacity?: number;
    extraPacks?: readonly CognitiveOntologyPack[];
    enableLegacyVttPack?: boolean;
  } = {},
): UnifiedCognitiveCore {
  const arena = options.arena ?? new FactArena({ initialCapacity: options.arenaInitialCapacity ?? 4096 });
  const symbols = arena.symbols;
  const rete = new LeanReteEngine(symbols);
  const blackboard = new EpistemicBlackboard();
  const bdi = new BdiAgentRuntime();
  const storylets = new StoryletDeck();
  const director = new AiDirector({
    targetTensionCurveMilli: options.targetTensionCurveMilli,
    initialTensionMilli: options.initialTensionMilli,
  });
  const mctsPool = createMctsTreePool(options.mctsPoolCapacity ?? 2048);
  const ontology = new CognitiveOntologyRegistry({
    includeCorePack: true,
    extraPacks: options.extraPacks,
  });
  if (options.enableLegacyVttPack) {
    ontology.registerPack(createLegacyNarrativeVttPackAdapter());
  }
  const rsp = new MetacognitiveRspEngine(ontology);
  const spatial = new SpatialSystem();
  const mimir = new MimirAfferentMemory();
  const lexicon = getDefaultYggdrasilLexicon();
  const topology = new FractalTopologyIndex(symbols);
  const boundaries = new NodeBoundaryTable();
  const latencyQueue = createLatencyQueue();
  const actionRegistry = createActionRegistry();
  const sleepDStarCache: SleepDStarRouteCache = createSleepDStarRouteCache();
  const situationalCortex = new SituationalCortex({ seed: 1 });
  const echoCooling = new EchoStateReservoir({ capacity: 16, baselineHeatMilli: 100, initialHeatMilli: 400 });
  const habitOverlay = new ConceptHabitOverlay();
  let behavioralControlState: DualControlState = createDualControlState({ sesMilli: 500, sisMilli: 100 });
  let lastBehavioralDecision: BehavioralControlStepResult | undefined;
  let lastCompactedAndSealed = 0;
  let lastTemplatesMined = 0;
  let lastTemplatesPruned = 0;
  const pendingSleepDirtyEntities = new Set<string>();
  const accumulatedTriples: SpatialRelationshipTriple[] = [];
  const loadedRspStimuli: Array<{ id: string; deltaPpm: number }> = [];
  const spatialKnownNodes = new Set<string>();

  function recordReteDirtySlots(dirty: Int32Array): void {
    for (let i = 0; i < dirty.length; i += 2) {
      if (pendingSleepDirtyEntities.size >= 512) break;
      const entityName = symbols.getEntityName(dirty[i]);
      if (entityName) pendingSleepDirtyEntities.add(entityName);
    }
  }

  function mergePrimitivesById(
    ...lists: ReadonlyArray<readonly ActionDefinition[]>
  ): ActionDefinition[] {
    const byId = new Map<string, ActionDefinition>();
    for (const list of lists) {
      for (const act of list) {
        if (act && act.id) byId.set(act.id, act);
      }
    }
    return Array.from(byId.values());
  }

  let htnDomain: HtnDomain = { tasks: Object.create(null), primitives: [] };
  let fuzzyRules: FuzzyRuleDef[] = [];
  let bayesNet: CompiledBayesNet | null = null;
  let constraintProblems: CspProblem[] = [];
  let csrGraph: CsrGraph | null = null;
  let influenceFields: GraphInfluenceFieldSet | null = null;

  function commitCompiledConcepts(concepts: readonly CompiledConceptBlock[]): CompiledConceptBlock[] {
    const committed: CompiledConceptBlock[] = [];
    for (const concept of concepts) {
      const hyperSynsets = lexicon.lookupSynsetsForWord(concept.hypernym, concept.pos);
      const fallbackParent =
        concept.pos === 'VERB'
          ? 'act.v.01'
          : concept.pos === 'ADJ'
            ? 'state_property.a.01'
            : concept.pos === 'NOUN'
              ? 'entity.n.01'
              : undefined;
      const parentId = hyperSynsets[0]?.id ?? fallbackParent;
      const res = lexicon.commitLexicalProposal({
        lemma: concept.lemma,
        pos: concept.pos,
        gloss: concept.gloss,
        ...(concept.sig ? { sig: concept.sig } : {}),
        ...(parentId ? { hypernymId: parentId } : {}),
        meronymParts: [...concept.meronyms],
        synonyms: [...concept.synonyms],
        tags: [...concept.tags],
        actor: 'lorescript:v5',
        rationale: `Compiled from @CONCEPT:${concept.lemma}`,
      });
      if (res.evaluation.ok) committed.push(concept);
    }
    return committed;
  }

  const core: UnifiedCognitiveCore = {
    symbols,
    arena,
    rete,
    blackboard,
    bdi,
    storylets,
    director,
    mctsPool,
    ontology,
    rsp,
    spatial,
    mimir,
    lexicon,
    topology,
    boundaries,
    situationalCortex,
    latencyQueue,
    actionRegistry,

    registerOntologyPack(pack: CognitiveOntologyPack) {
      ontology.registerPack(pack);
    },
    stimulateRsp(stimuli) {
      rsp.stimulateBatch(stimuli);
      return rsp.computeModulation();
    },
    stepMetacognitiveRsp(ticks = 1) {
      rsp.step(ticks);
      return rsp.computeModulation();
    },
    compileOntologyConstraints(slotVariables, domainBySlot) {
      return compileOntologyCspConstraints(ontology, slotVariables, domainBySlot);
    },
    ingestAfferentProse(text, ingestOpts = {}) {
      const frame = compileAfferentSensoryFrame(text, { ...ingestOpts, mimir, lexicon });
      if (frame.spatialTriples.length > 0) {
        for (const triple of frame.spatialTriples) {
          accumulatedTriples.push(triple);
          spatialKnownNodes.add(triple.source.toLowerCase());
          spatialKnownNodes.add(triple.target.toLowerCase());
          topology.addEdge({
            source: triple.source,
            target: triple.target,
            relType: triple.relType,
            axis: triple.axis ?? 'spatial',
            direction: triple.direction ?? 'forward',
          });
        }
        spatial.rebuildGraph(accumulatedTriples);
      }
      commitAfferentFrameToArena(frame, arena);
      const dirty = arena.consumeDirtySlots();
      if (dirty.length > 0) {
        rete.syncFromArenaDeltas(arena, dirty);
        recordReteDirtySlots(dirty);
      }
      return frame;
    },

    getHtnDomain: () => htnDomain,
    setHtnDomain: (domain) => {
      htnDomain = domain;
    },
    getFuzzyRules: () => fuzzyRules,
    setFuzzyRules: (rules) => {
      fuzzyRules = [...rules];
    },
    getBayesNet: () => bayesNet,
    setBayesNet: (net) => {
      bayesNet = net;
    },
    getConstraintProblems: () => constraintProblems,

    loadLoreScriptBundle(source: string): UnifiedLoreScriptBundle {
      const bundle = compileUnifiedLoreScriptBundle(source);
      for (const act of bundle.actions) {
        actionRegistry.registerAction(
          {
            id: act.id,
            name: act.name,
            domain: act.domain,
            cost: act.cost,
            pre: act.preconditions,
            eff: act.effects,
            tags: act.tags,
            parents: act.parents,
            loreScriptSource: act.loreScriptSource,
            author: act.author ?? 'user',
            ...(act.verb !== undefined ? { verb: act.verb } : {}),
            ...(act.bark !== undefined ? { bark: act.bark } : {}),
            ...(act.beat !== undefined ? { beat: act.beat } : {}),
            ...(act.primitive !== undefined ? { primitive: act.primitive } : {}),
          },
          { allowOverwrite: true },
        );
      }
      htnDomain = {
        tasks: { ...htnDomain.tasks, ...bundle.htnDomain.tasks },
        primitives: mergePrimitivesById(
          htnDomain.primitives.filter((p) => !actionRegistry.getAction(p.id)),
          actionRegistry.toPlanningActions(),
        ),
      };
      storylets.registerAll(bundle.storylets, rete);
      fuzzyRules = [...fuzzyRules, ...bundle.fuzzyRules];
      if (bundle.bayesNodes.length > 0) {
        bayesNet = compileBayesianNetwork(bundle.bayesNodes);
      }
      if (bundle.constraintProblems.length > 0) {
        constraintProblems = [...constraintProblems, ...bundle.constraintProblems];
      }
      if (bundle.rspPrimitives.length > 0) {
        for (const prim of bundle.rspPrimitives) {
          ontology.registerPrimitive(prim);
        }
      }
      if (bundle.rspInitialStimuli.length > 0) {
        loadedRspStimuli.push(...bundle.rspInitialStimuli);
        rsp.stimulateBatch(bundle.rspInitialStimuli);
      }
      return bundle;
    },

    commitCompiledConcepts,

    executeLoreScriptProgram(source, execOpts = {}) {
      const program = compileLoreScriptProgram(source, execOpts.analyzeOptions);
      if (!program.ok) {
        return { program, conceptsCommitted: [], edgesAdded: 0, htnPlan: null };
      }
      core.loadLoreScriptBundle(source);

      // Load ruleset bindings into FactArena under interned keys so HTN preconditions can see them.
      const entityNuid = execOpts.entityId ?? 'odin:self';
      const entNum = symbols.internEntity(entityNuid);
      {
        for (const [k, v] of Object.entries(program.ruleset.bindings)) {
          const kid = symbols.internKey(k);
          if (isTbdSentinel(v)) {
            arena.setTbd(entNum, kid);
          } else if (typeof v === 'number' && Number.isFinite(v)) {
            arena.setScalar(entNum, kid, v);
          }
        }
        for (const [k, sVal] of Object.entries(program.ruleset.stringBindings)) {
          const kid = symbols.internKey(k);
          const low = sVal.trim().toLowerCase();
          if (low === 'true' || low === 'false') {
            arena.setBool(entNum, kid, low === 'true');
          } else {
            arena.setScalar(entNum, kid, sVal);
          }
        }
      }

      const conceptsCommitted =
        execOpts.commitConcepts === false ? [] : commitCompiledConcepts(program.concepts);

      // Ingest typed directional edges into FractalTopologyIndex.
      let edgesAdded = 0;
      for (const edge of program.edges) {
        if (
          topology.addEdge({
            source: edge.source,
            target: edge.target,
            relType: edge.relation,
            axis: edge.axis,
            direction: edge.direction,
          })
        ) {
          edgesAdded += 1;
        }
      }

      // Execute requested or first declared @TASK Thinking Tree
      const taskKeys = Object.keys(htnDomain.tasks);
      const targetTaskId =
        execOpts.taskName && Object.prototype.hasOwnProperty.call(htnDomain.tasks, execOpts.taskName)
          ? execOpts.taskName
          : Object.keys(program.bundle.htnDomain.tasks)[0] ?? taskKeys[0];

      let htnPlan: HtnPlanResult | null = null;
      if (targetTaskId) {
        htnPlan = planHtnTask({
          domain: htnDomain,
          rootTaskId: targetTaskId,
          arena,
          entityId: entNum,
          cycle: {
            contractVersion: 1,
            id: 'lorescript-v5',
            index: 1,
            seed: execOpts.seed ?? 1337,
            elapsedMs: 0,
          },
        });
      }

      return {
        program,
        conceptsCommitted,
        edgesAdded,
        htnPlan,
      };
    },

    syncFromEngine(engine: LoreEngineInstance, worldId = 'default') {
      const world = engine.store.getWorld(worldId);
      topology.clear();
      boundaries.clear();
      rsp.clear();
      if (loadedRspStimuli.length > 0) {
        rsp.stimulateBatch(loadedRspStimuli);
      }
      accumulatedTriples.length = 0;
      spatialKnownNodes.clear();
      pendingSleepDirtyEntities.clear();
      sleepDStarCache.sessions.clear();
      sleepDStarCache.hubNuid = null;

      const dirty = loadWorldIntoArena(world, arena);
      rete.syncFromArenaDeltas(arena, dirty);

      const refToNuid = new Map<string, string>();
      for (const card of world.cards.values()) {
        if (card.deleted) continue;
        refToNuid.set(card.nuid.toLowerCase(), card.nuid);
        refToNuid.set(String(card.id).toLowerCase(), card.nuid);
        refToNuid.set(card.title.trim().toLowerCase(), card.nuid);
        const foldedTitle = foldEntityName(card.title);
        if (foldedTitle) refToNuid.set(foldedTitle, card.nuid);
      }

      for (const card of world.cards.values()) {
        if (card.deleted) continue;
        compileCardLoreScriptToNode(card, {
          arena,
          topology,
          boundaries,
          rete,
          ontology,
          rsp,
          refToNuid,
        });
      }

      ingestCoreLinksIntoTopology(world.links, topology);
      for (const l of world.links) {
        const rel = l.relationshipType.toLowerCase();
        if (rel === 'inside' || rel === 'contains' || rel === 'within' || rel === 'adjacent' || rel === 'connected' || rel === 'borders') {
          accumulatedTriples.push({
            source: l.sourceNuid,
            target: l.targetNuid,
            relType: l.relationshipType,
            axis: l.axis ?? 'spatial',
            direction: l.direction ?? (l.isBidirectional ? 'bidirectional' : 'forward'),
          });
          spatialKnownNodes.add(l.sourceNuid.toLowerCase());
          spatialKnownNodes.add(l.targetNuid.toLowerCase());
        }
      }
      spatial.rebuildGraph(accumulatedTriples);
      propagateContainerRollups(topology, boundaries, rsp);

      const compiledDirty = arena.consumeDirtySlots();
      if (compiledDirty.length > 0) {
        rete.syncFromArenaDeltas(arena, compiledDirty);
      }

      actionRegistry.hydrateFromWorld(world);
      actionRegistry.syncFromCards(world.cards.values(), { tick: world.tick });
      actionRegistry.syncToWorld(world);
      htnDomain = {
        tasks: htnDomain.tasks,
        primitives: mergePrimitivesById(
          htnDomain.primitives.filter((p) => !actionRegistry.getAction(p.id)),
          actionRegistry.toPlanningActions(),
        ),
      };

      csrGraph = buildCsrFromWorld(world);
      influenceFields = createInfluenceFieldSet(csrGraph.nodeCount, ['priority']);
      return {
        dirtySlotCount: (dirty.length + compiledDirty.length) / 2,
        nodeCount: csrGraph.nodeCount,
        edgeCount: csrGraph.edgeCount,
      };
    },

    ingestJournalChanges(changes: readonly ChangeLogEntry[]) {
      const dirty = applyJournalChangesToArena(changes, arena);
      const refToNuid = new Map<string, string>();
      for (let i = 0; i < symbols.entityCount; i += 1) {
        const name = symbols.getEntityName(i);
        if (name) refToNuid.set(name.toLowerCase(), name);
      }
      for (const entry of changes) {
        for (const cd of entry.cardDiffs ?? []) {
          const resolvedAfter = reconstructCardAfterFromDiff(cd, entry.fieldDiffs);
          if (resolvedAfter && !cd.deletedAfter) {
            refToNuid.set(resolvedAfter.nuid.toLowerCase(), resolvedAfter.nuid);
            refToNuid.set(resolvedAfter.title.trim().toLowerCase(), resolvedAfter.nuid);
          }
        }
      }
      let structuralChange = false;
      let compiledLoreScript = false;
      for (const entry of changes) {
        if (entry.status !== 'active') {
          for (const cd of entry.cardDiffs ?? []) {
            if (cd.cardBefore?.boundary) {
              const nid = symbols.internEntity(cd.nuid);
              boundaries.setBoundary(nid, cd.cardBefore.boundary);
              structuralChange = true;
            }
          }
          continue;
        }
        for (const cd of entry.cardDiffs ?? []) {
          const resolvedAfter = reconstructCardAfterFromDiff(cd, entry.fieldDiffs);
          if (resolvedAfter?.boundary) {
            const nid = symbols.internEntity(cd.nuid);
            boundaries.setBoundary(nid, resolvedAfter.boundary);
            structuralChange = true;
          }
          if (
            cd.existedAfter &&
            !cd.deletedAfter &&
            resolvedAfter &&
            resolvedAfter.content &&
            /(?:>>|<<|@(?:SCOPE|TRAIT|TAGSET|TRACE|FSM|TASK|METHOD|ACT|STORYLET|FUZZY|BAYES|CONSTRAINT|RSP))/.test(
              resolvedAfter.content,
            )
          ) {
            compileCardLoreScriptToNode(resolvedAfter, {
              arena,
              topology,
              boundaries,
              rete,
              ontology,
              rsp,
              refToNuid,
            });
            compiledLoreScript = true;
            structuralChange = true;
          }
        }
        for (const ld of entry.linkDiffs ?? []) {
          const link = ld.after;
          if (link) {
            const dir = link.direction ?? (link.isBidirectional ? 'bidirectional' : 'forward');
            topology.addEdge({
              source: dir === 'reverse' ? link.targetNuid : link.sourceNuid,
              target: dir === 'reverse' ? link.sourceNuid : link.targetNuid,
              relType: link.relationshipType,
              axis: link.axis,
              direction: dir,
              weightMilli: link.weightMilli,
              isSecret: link.isSecret,
            });
            structuralChange = true;
          } else if (ld.before) {
            structuralChange = true;
          }
        }
      }
      if (structuralChange) {
        propagateContainerRollups(topology, boundaries, rsp);
      }
      rete.syncFromArenaDeltas(arena, dirty);
      recordReteDirtySlots(dirty);
      const extraDirty = compiledLoreScript ? arena.consumeDirtySlots() : new Int32Array(0);
      if (extraDirty.length > 0) {
        rete.syncFromArenaDeltas(arena, extraDirty);
        recordReteDirtySlots(extraDirty);
      }
      const agenda = rete.evaluateAgenda(arena);
      return { dirtySlotCount: (dirty.length + extraDirty.length) / 2, agenda };
    },

    computeInfluenceFields(opts = {}) {
      if (!csrGraph || !influenceFields) {
        return { topTbdNodes: [], topRiskNodes: [], topPriorityNodes: [] };
      }
      const iterations = Math.min(32, Math.max(1, Math.trunc(opts.iterations ?? 6)));
      const topK = Math.max(1, Math.trunc(opts.topK ?? 5));

      const tbdSeeds: Array<{ nodeIdx: number; valueMilli: number }> = [];
      const riskSeeds: Array<{ nodeIdx: number; valueMilli: number }> = [];
      const boundaryPermMilli = new Int32Array(csrGraph.nodeCount).fill(FIXED_SCALE);

      for (let i = 0; i < csrGraph.nodeCount; i += 1) {
        const nuid = csrGraph.idToNode[i];
        const eid = symbols.getEntityId(nuid);
        if (eid < 0) continue;
        const bnd = boundaries.getBoundary(eid);
        boundaryPermMilli[i] = bnd.causalPermMilli;

        let tbdCount = 0;
        let maxRisk = bnd.riskSelfMilli;
        arena.forEachEntityFact(eid, (kid, kind, val) => {
          if (kind === FactKind.TBD) {
            tbdCount += 1;
          } else if (kind === FactKind.MILLI) {
            const kName = (symbols.getKeyName(kid) ?? '').toLowerCase();
            if (kName.includes('risk') || kName.includes('hazard') || kName.includes('severity')) {
              if (val > maxRisk) maxRisk = val;
            }
          }
        });
        const effTbdCount = Math.max(tbdCount, bnd.tbdSelfCount);
        if (effTbdCount > 0) tbdSeeds.push({ nodeIdx: i, valueMilli: effTbdCount * FIXED_SCALE });
        if (maxRisk > 0) riskSeeds.push({ nodeIdx: i, valueMilli: maxRisk });
      }

      seedChannel(influenceFields, 'tbd_uncertainty', tbdSeeds, { clearFirst: true });
      seedChannel(influenceFields, 'causal_risk', riskSeeds, { clearFirst: true });
      diffuseChannel(csrGraph, influenceFields, 'tbd_uncertainty', { iterations, boundaryPermMilli });
      diffuseChannel(csrGraph, influenceFields, 'causal_risk', { iterations, boundaryPermMilli });
      combineChannels(
        influenceFields,
        [
          { channel: 'tbd_uncertainty', weightMilli: 1000 },
          { channel: 'causal_risk', weightMilli: 750 },
        ],
        'priority',
      );

      return {
        topTbdNodes: topKInfluencedNodes(csrGraph, influenceFields, 'tbd_uncertainty', topK),
        topRiskNodes: topKInfluencedNodes(csrGraph, influenceFields, 'causal_risk', topK),
        topPriorityNodes: topKInfluencedNodes(csrGraph, influenceFields, 'priority', topK),
      };
    },

    diagnoseAndRankTbd(targetVar, evidence, candidateIds) {
      if (!bayesNet) return null;
      const inference = inferPosteriors(bayesNet, evidence);
      const voiRanking = computeValueOfInformation(bayesNet, targetVar, evidence, candidateIds);
      return { inference, voiRanking };
    },

    collapseTbdSuperpositions(problem, opts) {
      return collapseSuperpositions(problem, opts);
    },

    stepCognitiveCycle(opts: UnifiedCognitiveCycleOptions): UnifiedCognitiveCycleResult {
      const isReadOnly = Boolean(opts.readOnly);
      const eid = symbols.internEntity(opts.entityNuid);
      const rspModulation = rsp.computeModulation();
      const applyRspMod = !isReadOnly && rspModulation.hasActiveTraces && opts.autoModulateWithRsp !== false;

      if (applyRspMod) {
        injectModulationIntoArena(arena, eid, rspModulation);
      }

      const dirty = isReadOnly ? new Int32Array(0) : arena.consumeDirtySlots();
      if (dirty.length > 0) {
        rete.syncFromArenaDeltas(arena, dirty);
      }
      const reteAgenda = rete.evaluateAgenda(arena);

      const bbCycle = runBlackboardCycle(blackboard, {
        knowledgeSources: opts.knowledgeSources ?? [],
        reteAgenda,
        tick: opts.tick,
      });

      const observerBlackboardView = blackboard.readForObserver(opts.world, {
        observer: opts.observer,
        role: opts.role,
      });

      if (!isReadOnly || (opts.drives && opts.goal)) {
        bdi.observeFromCanon(
          opts.observer,
          opts.world,
          { observer: opts.observer, role: opts.role },
          opts.tick,
        );
      }

      const fuzzyEvaluation =
        fuzzyRules.length > 0 ? evaluateFuzzyRuleSet(fuzzyRules, arena, eid) : null;

      const baseConflict =
        fuzzyEvaluation && fuzzyEvaluation.crispMilli >= 0
          ? Math.min(FIXED_SCALE, fuzzyEvaluation.crispMilli)
          : 0;

      director.updateSignals({
        tick: opts.tick,
        ...(applyRspMod
          ? {
            currentTensionMilli: rspModulation.directorTensionMilli,
            contradictionPressureMilli: Math.max(baseConflict, rspModulation.equilibriumStressMilli),
          }
          : baseConflict > 0
            ? { contradictionPressureMilli: baseConflict }
            : {}),
      });

      let storyletAgenda = reteAgenda;
      if (applyRspMod && rspModulation.shouldSuppressLowPriorityTbd) {
        const filteredAgenda = reteAgenda.filter((item) => {
          if (item.target !== 'storylet') return true;
          const st = storylets.getStorylet(item.payloadId);
          return !st?.tags.some((t) => {
            const lt = t.toLowerCase();
            return lt === 'tbd' || lt === 'inquiry';
          });
        });
        if (filteredAgenda.some((item) => item.target === 'storylet')) {
          storyletAgenda = filteredAgenda;
        }
      }

      const selectedStorylets = director.selectStorylets(storylets, storyletAgenda, {
        tick: opts.tick,
        seed: opts.seed,
      });

      const cycle: SimulationCycle = {
        contractVersion: 1,
        id: `unified-${opts.tick}-${opts.seed}`,
        index: opts.tick,
        seed: opts.seed,
        elapsedMs: 1,
      };

      const availableActions =
        opts.actions && opts.actions.length > 0
          ? opts.actions
          : mergePrimitivesById(
            htnDomain.primitives.filter((p) => !actionRegistry.getAction(p.id)),
            actionRegistry.toPlanningActions(),
          );

      const bdiResult =
        opts.drives && opts.goal
          ? bdi.evaluateDesiresAndIntentions(opts.observer, {
            entityNuid: opts.entityNuid,
            drives: opts.drives,
            goals: [opts.goal],
            actions: availableActions,
            cycle,
            commitment:
              opts.bdiCommitment ??
              (applyRspMod ? rspModulation.recommendedBdiCommitment : undefined),
          })
          : null;

      const effectiveTaskId = opts.rootTaskId ?? selectedStorylets[0]?.storylet.taskId;
      let htnResult: HtnPlanResult | null = null;
      if (effectiveTaskId && Object.prototype.hasOwnProperty.call(htnDomain.tasks, effectiveTaskId)) {
        htnResult = planHtnTask({
          domain: { tasks: htnDomain.tasks, primitives: availableActions },
          rootTaskId: effectiveTaskId,
          arena,
          entityId: eid,
          cycle,
        });
      }

      let mctsResult: MctsSearchResult | null = null;
      if (!isReadOnly && opts.enableMcts && opts.goal && availableActions.length > 0) {
        mctsResult = runMctsSearch({
          arena,
          entityId: eid,
          actions: availableActions,
          goal: opts.goal,
          maxIterations: opts.mctsIterations ?? 64,
          maxRolloutDepth:
            opts.mctsDepth ?? (applyRspMod ? rspModulation.mctsRecommendedDepth : 6),
          explorationMilli:
            opts.mctsExplorationMilli ??
            (applyRspMod ? rspModulation.mctsExplorationMilli : 1414),
          seed: opts.seed,
          pool: mctsPool,
          determinize: opts.determinize,
          cycleId: cycle.id,
        });
      }

      return {
        tick: opts.tick,
        entityNuid: opts.entityNuid,
        readOnly: isReadOnly,
        reteAgenda,
        blackboardCycle: bbCycle,
        observerBlackboardView,
        bdiResult,
        fuzzyEvaluation,
        rspModulation,
        selectedStorylets,
        htnResult,
        mctsResult,
        telemetry: core.getTelemetry(),
      };
    },

    projectNode(world, nuid, ctx, projectOpts = {}) {
      return projectCognitiveNodeForObserver(world, nuid, ctx, {
        ...projectOpts,
        boundaries: projectOpts.boundaries ?? boundaries,
        topology: projectOpts.topology ?? topology,
        rsp: projectOpts.rsp ?? rsp,
      });
    },

    assembleFractalHorizon(world, focalNuid, ctx, horizonOpts = {}) {
      return assembleFractalHorizonDoc(world, focalNuid, ctx, {
        ...horizonOpts,
        boundaries: horizonOpts.boundaries ?? boundaries,
        topology: horizonOpts.topology ?? topology,
        rsp: horizonOpts.rsp ?? rsp,
      });
    },

    stepBoundaryDiffusion(opts = {}) {
      const rollups = propagateContainerRollups(topology, boundaries, rsp);
      const influence = core.computeInfluenceFields(opts);
      return { rollups, influence };
    },

    stepNodeFsmsForEntity(entityNuid) {
      const nid = symbols.getEntityId(entityNuid);
      if (nid < 0) return [];
      return stepNodeFsms(nid, arena, topology, boundaries, rsp);
    },

    syncWithEdda(edda, world, ctx) {
      let syncedNodes = 0;
      let boundariesSynced = 0;
      for (const card of world.cards.values()) {
        if (card.deleted) continue;
        const view = core.projectNode(world, card.nuid, ctx);
        if (!view) continue;
        edda.ingestCognitiveNode(view);
        syncedNodes += 1;
        if (view.boundary.state === 'sealed' || view.boundary.state === 'isolated') {
          boundariesSynced += 1;
        }
      }
      return { syncedNodes, boundariesSynced };
    },

    weaveNorn(opts) {
      let mergedFacts: Record<string, FactValue> = {};
      if (opts.entityNuid) {
        const eid = symbols.getEntityId(opts.entityNuid);
        if (eid >= 0) {
          mergedFacts = { ...arena.toFactStateForEntity(eid) };
        }
      }
      if (opts.facts) {
        for (const [k, v] of Object.entries(opts.facts)) {
          if (v !== undefined) mergedFacts[k] = v;
        }
      }
      return weaveNornFate({
        ...opts,
        facts: mergedFacts,
        actionRegistry: opts.actionRegistry ?? actionRegistry,
      });
    },

    getPendingSleepDirtyEntities() {
      return Array.from(pendingSleepDirtyEntities);
    },

    consumePendingSleepDirtyEntities() {
      const out = Array.from(pendingSleepDirtyEntities);
      pendingSleepDirtyEntities.clear();
      return out;
    },

    runSleepCycle(input) {
      const incrementalRequested =
        Boolean(input.incremental) || input.sinceChangeCursor !== undefined;
      const reteDirty =
        input.reteDirtyEntityNames ??
        (incrementalRequested && pendingSleepDirtyEntities.size > 0
          ? Array.from(pendingSleepDirtyEntities)
          : undefined);
      const result = runCoreSleepCycleStep({
        ...input,
        arena,
        lexicon: input.lexicon ?? lexicon,
        dstarCache: input.dstarCache ?? sleepDStarCache,
        situationalCortex: input.situationalCortex ?? situationalCortex,
        echoCooling: input.echoCooling ?? echoCooling,
        habitOverlay: input.habitOverlay ?? habitOverlay,
        behavioralControl: input.behavioralControl ?? behavioralControlState,
        ...(reteDirty ? { reteDirtyEntityNames: reteDirty } : {}),
      });
      if (result.behavioralDecision) {
        lastBehavioralDecision = result.behavioralDecision;
        behavioralControlState = result.behavioralDecision.nextState;
      }
      lastCompactedAndSealed = result.summary.compactedAndSealed;
      lastTemplatesMined = result.summary.templatesMined;
      lastTemplatesPruned = result.summary.templatesPruned;
      if (result.ok) {
        pendingSleepDirtyEntities.clear();
      }
      return result;
    },

    runGarDecision(world, garOpts) {
      return runRealGraphGarDecision(world, situationalCortex, {
        ...garOpts,
        rsp: garOpts.rsp ?? rsp,
        lexicon: garOpts.lexicon ?? lexicon,
      });
    },

    getTelemetry(): UnifiedCoreTelemetry {
      return {
        arena: arena.getTelemetry(),
        reteRules: rete.ruleCount,
        reteAlphas: rete.alphaCount,
        blackboardEntries: blackboard.size,
        storyletsRegistered: storylets.getAllStorylets().length,
        directorTensionMilli: director.currentTensionMilli,
        mctsPoolCapacity: mctsPool.capacity,
        mctsPoolLastUsed: mctsPool.count,
        csrNodes: csrGraph?.nodeCount ?? 0,
        csrEdges: csrGraph?.edgeCount ?? 0,
        rspEquilibriumStressMilli: rsp.equilibriumStressMilli,
        rspDominantTag: rsp.computeModulation().dominantTag,
        ontologyPrimitiveCount: ontology.count,
        loadedPacks: [...ontology.listPackIds()],
        spatialNodeCount: spatialKnownNodes.size,
        mimirAssimilatedCount: mimir.assimilatedCount,
        lexiconSynsetCount: lexicon.size,
        topologyEdges: topology.edgeCount,
        sealedBoundaries: boundaries.countSealedBoundaries(),
        causalCycles: topology.detectCausalCycles().length,
        pendingLatencyItems: latencyQueue.listPending().length,
        echoCoolingHeatMilli: echoCooling.getReadoutMilli(),
        ...(lastBehavioralDecision ? { behavioralLastDecision: lastBehavioralDecision.decision } : {}),
        lastCompactedAndSealed,
        lastTemplatesMined,
        lastTemplatesPruned,
      };
    },
  };

  return core;
}
