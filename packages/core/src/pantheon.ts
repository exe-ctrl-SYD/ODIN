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

export { MIDGARD_PLANETARY_CODENAME, MidgardPlanetary } from './sim/planetary';
export { BIFROST_OPTICS_CODENAME, BifrostOptics } from './cognition/optics';
export { SKOLL_HATI_CODENAME, SkollHati } from './cognition/behavioralControl';
export { NIFLHEIM_CODENAME, Niflheim, NiflheimCooling } from './cognition/relevance/echoStateCooling';
export { SYN_CODENAME, Syn } from './infra/dataJitsuDefense';
export { NOTT_CODENAME, Nott } from './cognition/sleepCycle';
export { FORSETI_CODENAME, Forseti } from './cognition/relevance';

export interface PantheonEntry {
  norseName: string;
  asciiAlias?: string;
  meaning: string;
  technicalName: string;
  role: string;
  status?: 'live' | 'opt-in';
}

export const PANTHEON_MANIFEST: readonly PantheonEntry[] = [
  { norseName: 'Odin', meaning: 'The All-Father', technicalName: 'UnifiedCognitiveCore', role: 'Central orchestrator and long-term canon memory', status: 'live' },
  { norseName: 'Huginn', meaning: 'Thought', technicalName: 'HuginnNavigator / GraphWalkEngine', role: 'Graph traversal, GraphWalks, and exact symbolic retrieval', status: 'live' },
  { norseName: 'Muninn', meaning: 'Memory', technicalName: 'ContextHorizonAssembler / MuninnMemoryCompiler', role: 'Multi-scale @RUNE_CONTEXT horizon assembly and compression', status: 'live' },
  { norseName: 'Norn', meaning: 'Fate Weavers', technicalName: 'NornEngine', role: 'GOAP/HTN planning, drives, and cognitive cartridges', status: 'live' },
  { norseName: 'Yggdrasil', meaning: 'World Tree', technicalName: 'YggdrasilLexicalGraph', role: 'Fractal lexical taxonomy and hypernym/meronym inheritance', status: 'live' },
  { norseName: 'Mimir', meaning: 'Well of Wisdom', technicalName: 'CoreStoreJson / Mimir Persistence', role: 'Persistent disk snapshots and verified knowledge assimilation', status: 'live' },
  { norseName: 'Gungnir', meaning: 'Odin\'s Spear', technicalName: 'CommandBus', role: 'Authoritative @ACT command execution that never misses its target', status: 'live' },
  { norseName: 'Bifrost', asciiAlias: 'Bifrost', meaning: 'Rainbow Bridge', technicalName: 'EventBus', role: 'Pan-systemic deterministic event pub/sub backbone', status: 'live' },
  { norseName: 'Bifröst (Optics)', asciiAlias: 'BifrostOptics', meaning: 'Rainbow Prism', technicalName: 'cognition/optics.ts', role: 'Integer Snell refraction & total internal reflection [BIAS/TIR] echo-chamber guard', status: 'opt-in' },
  { norseName: 'Midgard', asciiAlias: 'Midgard', meaning: 'The Living Realm', technicalName: 'WorldRuntime', role: 'Active simulation loop stepping CognitiveNodeSystem, OsmoticBleed, and SpatialSystem', status: 'live' },
  { norseName: 'Midgard (Planetary)', asciiAlias: 'MidgardPlanetary', meaning: 'Earthly Physics', technicalName: 'sim/planetary/', role: 'Planetary equilibrium, constraint debt, hydraulic erosion, hillshade & rain shadow physics', status: 'opt-in' },
  { norseName: 'Edda', meaning: 'Canonical Compendium', technicalName: 'WorldRegistry', role: 'Flat Data-Oriented entity and component pool registry', status: 'live' },
  { norseName: 'Heimdall', meaning: 'Gate Watchman', technicalName: 'NodeBoundaryTable / ChokePoint', role: 'Sealed/isolated boundary enforcement, clearance, and secrecy rollups', status: 'live' },
  { norseName: 'Hlidskjalf', meaning: 'Odin\'s High Seat', technicalName: 'apps/observatory', role: 'Local Observatory UI overlooking all nodes, graphs, and diagnostics', status: 'opt-in' },
  { norseName: 'Valkyries', meaning: 'Choosers of the Worthy', technicalName: '@workspace/swarm', role: 'Scoped speculative branch & goal-bound fork workers (Freya, Skuld, Sigrun, Brynhildr, Rota, Eir)', status: 'live' },
  { norseName: 'Rune', asciiAlias: 'Rune', meaning: 'Executable Glyph', technicalName: 'lorescript/ (Rune DSL)', role: 'Domain-neutral executable symbolic language compiling math DAGs, graphs, @ACT, and @QUERY', status: 'live' },
  { norseName: 'Ymir', meaning: 'The Primal Architect', technicalName: 'YmirOrgan / CalibrationTally', role: 'Awakened inner drive & mood FSM proposing sandboxed Rune v5.1 overlays under ImmutablePromiseBook brakes', status: 'live' },
  { norseName: 'Situational Cortex', meaning: 'Associative Memory & GAR', technicalName: 'SituationalCortex / Huginn GarEngine', role: 'Situation-indexed associative overlay, non-destructive narrowing, OOD novelty damping, unified clue evidence, and 5-stage GAR loop', status: 'live' },
  { norseName: 'Working Desk & RSP', meaning: 'Attention & Chemistry', technicalName: 'WorkingDesk v5 / MetacognitiveRspEngine', role: 'Fixed-point integer attention, RSP equilibrium stress modulation, and Rune Descent habit calibration', status: 'live' },
  { norseName: 'Ratatoskr', asciiAlias: 'Ratatoskr', meaning: 'World-Tree Messenger', technicalName: 'myceliumNetwork.ts', role: 'Mycelium shard trust & verification-bandwidth trading with Heimdall-scoped Foundry logging', status: 'opt-in' },
  { norseName: 'Sköll & Hati', asciiAlias: 'SkollHati', meaning: 'Pursuit & Restraint', technicalName: 'cognition/behavioralControl.ts', role: 'Dual Control SES/SIS brake, Basson circular activation & refractory cooldown', status: 'opt-in' },
  { norseName: 'Niflheim', asciiAlias: 'Niflheim', meaning: 'Realm of Mist & Cooling', technicalName: 'cognition/relevance/echoStateCooling.ts', role: 'Fixed Int32Array Echo State reservoir cooling foreground relevance heat (FactArena non-decay)', status: 'opt-in' },
  { norseName: 'Syn', asciiAlias: 'Syn', meaning: 'Guardian of the Threshold', technicalName: 'infra/dataJitsuDefense.ts', role: 'Deterministic ingress sanitizer & threshold guard', status: 'opt-in' },
  { norseName: 'Nótt', asciiAlias: 'Nott', meaning: 'Night', technicalName: 'cognition/sleepCycle.ts', role: 'Adaptive Sleep Cycle consolidation, immune gate, template mining & cold-storage compaction', status: 'live' },
  { norseName: 'Urðarbrunnr', asciiAlias: 'Urd', meaning: 'Well of Fate', technicalName: 'cartridgeRomVault.ts', role: 'Seal-sharded immutable binary ROM vault (public.bin/guild.bin/secret.bin), LOD 2 beacons & delta overlays', status: 'live' },
  { norseName: 'Forseti', asciiAlias: 'Forseti', meaning: 'Arbiter of Justice', technicalName: 'cognition/relevance/', role: '4-framework mathematical relevance arbiter (BM25, CMI, NCD, IB, Pearl do-calculus ACE)', status: 'opt-in' },
];
