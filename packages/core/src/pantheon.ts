// @target: /packages/core/src/pantheon.ts [new file] | @lang: typescript | @theory: Cognitive Architecture & Naming Taxonomy
// @intent: First-class Norse Pantheon aliases mapping Odin's core subsystems to memorable, role-aligned identities without breaking technical exports.

import { CommandBus, ODIN_COGNITIVE_ACTION_CARDS } from './time/commandBus';
import { EventBus } from './time/eventBus';
import { WorldRuntime } from './time/worldRuntime';
import { WorldRegistry } from './time/worldRegistry';
import { NodeBoundaryTable } from './cognition/cognitiveNode';
import {
  evaluateEpistemicAccess,
  filterCardForObserver,
  projectCognitiveNodeForObserver,
} from './knowledge/huginn/chokePoint';
import { huginnNavigator } from './knowledge/huginn/huginnNavigator';
import {
  executeLoreGraphQuery,
  parseCognitiveLidQueryDirective,
} from './knowledge/huginn/graphWalkEngine';
import {
  assembleContextHorizon,
  assembleFractalHorizon,
} from './knowledge/muninn/contextHorizonAssembler';
import {
  muninnMemoryCompiler,
  serializeNodeToLoreScript,
} from './knowledge/muninn/muninnMemoryCompiler';
import {
  compileNornCartridgesForTags,
  listEstablishedNornTags,
  weaveCognitiveNodeFate,
  weaveNornFate,
} from './intent/norn/nornEngine';
import {
  YggdrasilLexicalGraph,
  getDefaultYggdrasilLexicon,
} from './cognition/yggdrasilLexicalGraph';
import { compileLoreScriptEdges } from './cognition/cognitiveNode';
import { compileUnifiedLoreScriptBundle } from './cognition/loreScriptCompiler';
import { parseLoreContext } from './knowledge/context/parser';
import { serializeRuneContext } from './knowledge/context/serializer';
import { evaluateLoreScript } from './lorescript/loreScriptRuleset';
import { parseLoreScript } from './lorescript/parseLoreScript';
import { LORESCRIPT_V5_GBNF_GRAMMAR } from './lorescript/v5/gbnfGrammar';

/** Gungnir (Odin's Spear) — Authoritative command execution bus (`CommandBus`). */
export const Gungnir = CommandBus;
export type Gungnir = CommandBus;

/** Bifröst (The Rainbow Bridge) — Pan-systemic pub/sub event backbone (`EventBus`). */
export const Bifrost = EventBus;
export type Bifrost = EventBus;

/** Midgard (The Living Realm) — Active simulation loop (`WorldRuntime`). */
export const Midgard = WorldRuntime;
export type Midgard = WorldRuntime;

/** Edda (The Canonical Compendium) — Flat Data-Oriented entity/component registry (`WorldRegistry`). */
export const Edda = WorldRegistry;
export type Edda = WorldRegistry;

/** Heimdall (The Watchman at the Gate) — Boundary seals, epistemic access, and observer projection. */
export const Heimdall = {
  NodeBoundaryTable,
  evaluateEpistemicAccess,
  filterCardForObserver,
  projectCognitiveNodeForObserver,
} as const;

/** Huginn (Thought) — Graph navigation, GraphWalks, and cognitive lid queries. */
export const Huginn = {
  navigator: huginnNavigator,
  executeLoreGraphQuery,
  parseCognitiveLidQueryDirective,
} as const;

/** Muninn (Memory) — Fractal context horizon assembly and memory compilation. */
export const Muninn = {
  assembleFractalHorizon,
  assembleContextHorizon,
  compiler: muninnMemoryCompiler,
  serializeNodeToLoreScript,
  serializeNodeToRune: serializeNodeToLoreScript,
} as const;

/** Norn (Fate Weavers) — GOAP/HTN intent planning and cognitive cartridges. */
export const Norn = {
  weaveFate: weaveNornFate,
  weaveCognitiveNodeFate,
  compileCartridges: compileNornCartridgesForTags,
  listEstablishedTags: listEstablishedNornTags,
} as const;

/** Yggdrasil (World Tree) — Fractal lexical & taxonomic graph. */
export const Yggdrasil = {
  LexicalGraph: YggdrasilLexicalGraph,
  getDefaultLexicon: getDefaultYggdrasilLexicon,
} as const;

/** Rune v5 GBNF grammar (domain-neutral alias for `LORESCRIPT_V5_GBNF_GRAMMAR`). */
export const RUNE_V5_GBNF_GRAMMAR = LORESCRIPT_V5_GBNF_GRAMMAR;

/** Rune — Odin's executable symbolic language namespace (domain-neutral alias layer over LoreScript). */
export const Rune = {
  parse: parseLoreScript,
  evaluate: evaluateLoreScript,
  compileBundle: compileUnifiedLoreScriptBundle,
  compileEdges: compileLoreScriptEdges,
  GBNF_GRAMMAR: RUNE_V5_GBNF_GRAMMAR,
  serializeNode: serializeNodeToLoreScript,
  serializeContext: serializeRuneContext,
  parseContext: parseLoreContext,
} as const;

/** Gungnir default Odin cognitive action cards. */
export const GUNGNIR_COGNITIVE_ACTIONS = ODIN_COGNITIVE_ACTION_CARDS;

export interface PantheonEntry {
  norseName: string;
  meaning: string;
  technicalName: string;
  role: string;
}

export const PANTHEON_MANIFEST: readonly PantheonEntry[] = [
  { norseName: 'Odin', meaning: 'The All-Father', technicalName: 'UnifiedCognitiveCore', role: 'Central orchestrator and long-term canon memory' },
  { norseName: 'Huginn', meaning: 'Thought', technicalName: 'HuginnNavigator / GraphWalkEngine', role: 'Graph traversal, GraphWalks, and exact symbolic retrieval' },
  { norseName: 'Muninn', meaning: 'Memory', technicalName: 'ContextHorizonAssembler / MuninnMemoryCompiler', role: 'Multi-scale @RUNE_CONTEXT horizon assembly and compression' },
  { norseName: 'Norn', meaning: 'Fate Weavers', technicalName: 'NornEngine', role: 'GOAP/HTN planning, drives, and cognitive cartridges' },
  { norseName: 'Yggdrasil', meaning: 'World Tree', technicalName: 'YggdrasilLexicalGraph', role: 'Fractal lexical taxonomy and hypernym/meronym inheritance' },
  { norseName: 'Mimir', meaning: 'Well of Wisdom', technicalName: 'CoreStoreJson / Mimir Persistence', role: 'Persistent disk snapshots and verified knowledge assimilation' },
  { norseName: 'Gungnir', meaning: 'Odin\'s Spear', technicalName: 'CommandBus', role: 'Authoritative @ACT command execution that never misses its target' },
  { norseName: 'Bifrost', meaning: 'Rainbow Bridge', technicalName: 'EventBus', role: 'Pan-systemic deterministic event pub/sub backbone' },
  { norseName: 'Midgard', meaning: 'The Living Realm', technicalName: 'WorldRuntime', role: 'Active simulation loop stepping CognitiveNodeSystem, OsmoticBleed, and SpatialSystem' },
  { norseName: 'Edda', meaning: 'Canonical Compendium', technicalName: 'WorldRegistry', role: 'Flat Data-Oriented entity and component pool registry' },
  { norseName: 'Heimdall', meaning: 'Gate Watchman', technicalName: 'NodeBoundaryTable / ChokePoint', role: 'Sealed/isolated boundary enforcement, clearance, and secrecy rollups' },
  { norseName: 'Hlidskjalf', meaning: 'Odin\'s High Seat', technicalName: 'apps/observatory', role: 'Local Observatory UI overlooking all nodes, graphs, and diagnostics' },
  { norseName: 'Valkyries', meaning: 'Choosers of the Worthy', technicalName: '@workspace/swarm', role: 'Scoped speculative branch & goal-bound fork workers (Freya, Skuld, Sigrun, Brynhildr, Rota, Eir)' },
  { norseName: 'Ymir', meaning: 'The Primal Architect', technicalName: 'YmirOrgan / CalibrationTally', role: 'Awakened inner drive & mood FSM proposing sandboxed Rune v5.1 overlays under ImmutablePromiseBook brakes' },
  { norseName: 'Situational Cortex', meaning: 'Associative Memory & GAR', technicalName: 'SituationalCortex / Huginn GarEngine', role: 'Situation-indexed associative overlay, non-destructive narrowing, OOD novelty damping, unified clue evidence, and 5-stage GAR loop' },
  { norseName: 'Working Desk & RSP', meaning: 'Attention & Chemistry', technicalName: 'WorkingDesk v5 / MetacognitiveRspEngine', role: 'Fixed-point integer attention, RSP equilibrium stress modulation, and Rune Descent habit calibration' },
];
