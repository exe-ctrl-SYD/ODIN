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

export type PromotedPantheonOrganId =
  | 'syn'
  | 'skollHati'
  | 'forseti'
  | 'niflheim'
  | 'bifrostOptics'
  | 'ratatoskr';

export type PantheonOrganToggles = Readonly<Record<PromotedPantheonOrganId, boolean>>;

export const PROMOTED_PANTHEON_ORGAN_IDS: readonly PromotedPantheonOrganId[] = Object.freeze([
  'syn',
  'skollHati',
  'forseti',
  'niflheim',
  'bifrostOptics',
  'ratatoskr',
]);

export const DEFAULT_PANTHEON_ORGAN_TOGGLES: PantheonOrganToggles = Object.freeze({
  syn: true,
  skollHati: true,
  forseti: true,
  niflheim: true,
  bifrostOptics: true,
  ratatoskr: true,
});

export const PANTHEON_ORGAN_ENV_VARS: Readonly<Record<PromotedPantheonOrganId, string>> = Object.freeze({
  syn: 'ODIN_ORGAN_SYN',
  skollHati: 'ODIN_ORGAN_SKOLL_HATI',
  forseti: 'ODIN_ORGAN_FORSETI',
  niflheim: 'ODIN_ORGAN_NIFLHEIM',
  bifrostOptics: 'ODIN_ORGAN_BIFROST_OPTICS',
  ratatoskr: 'ODIN_ORGAN_RATATOSKR',
});

export function parseOrganToggleValue(raw: string | boolean | undefined, fallback = true): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw !== 'string') return fallback;
  const norm = raw.trim().toLowerCase();
  if (norm === '0' || norm === 'false' || norm === 'off' || norm === 'no' || norm === 'disabled') {
    return false;
  }
  if (norm === '1' || norm === 'true' || norm === 'on' || norm === 'yes' || norm === 'enabled') {
    return true;
  }
  return fallback;
}

export function resolvePantheonOrganToggles(
  envMap?: Readonly<Record<string, string | undefined>>,
  overrides?: Partial<Record<PromotedPantheonOrganId, boolean>>,
): PantheonOrganToggles {
  const out: Record<PromotedPantheonOrganId, boolean> = {
    syn: DEFAULT_PANTHEON_ORGAN_TOGGLES.syn,
    skollHati: DEFAULT_PANTHEON_ORGAN_TOGGLES.skollHati,
    forseti: DEFAULT_PANTHEON_ORGAN_TOGGLES.forseti,
    niflheim: DEFAULT_PANTHEON_ORGAN_TOGGLES.niflheim,
    bifrostOptics: DEFAULT_PANTHEON_ORGAN_TOGGLES.bifrostOptics,
    ratatoskr: DEFAULT_PANTHEON_ORGAN_TOGGLES.ratatoskr,
  };
  for (let i = 0; i < PROMOTED_PANTHEON_ORGAN_IDS.length; i += 1) {
    const id = PROMOTED_PANTHEON_ORGAN_IDS[i];
    if (envMap) {
      const envKey = PANTHEON_ORGAN_ENV_VARS[id];
      if (Object.prototype.hasOwnProperty.call(envMap, envKey)) {
        out[id] = parseOrganToggleValue(envMap[envKey], out[id]);
      }
    }
    if (overrides && Object.prototype.hasOwnProperty.call(overrides, id) && typeof overrides[id] === 'boolean') {
      out[id] = overrides[id]!;
    }
  }
  return out;
}

export interface PantheonOrganFireCounts {
  syn: number;
  skollHati: number;
  forseti: number;
  niflheim: number;
  bifrostOptics: number;
  ratatoskr: number;
}

export function createPantheonOrganFireCounts(): PantheonOrganFireCounts {
  return {
    syn: 0,
    skollHati: 0,
    forseti: 0,
    niflheim: 0,
    bifrostOptics: 0,
    ratatoskr: 0,
  };
}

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
  { norseName: 'Bifröst (Optics)', asciiAlias: 'BifrostOptics', meaning: 'Rainbow Prism', technicalName: 'cognition/optics.ts', role: 'Integer Snell refraction & total internal reflection [BIAS/TIR] echo-chamber guard', status: 'live' },
  { norseName: 'Midgard', asciiAlias: 'Midgard', meaning: 'The Living Realm', technicalName: 'WorldRuntime', role: 'Active simulation loop stepping CognitiveNodeSystem, OsmoticBleed, and SpatialSystem', status: 'live' },
  { norseName: 'Midgard (Planetary)', asciiAlias: 'MidgardPlanetary', meaning: 'Earthly Physics', technicalName: 'sim/planetary/', role: 'Planetary equilibrium, constraint debt, hydraulic erosion, hillshade & rain shadow physics', status: 'opt-in' },
  { norseName: 'Edda', meaning: 'Canonical Compendium', technicalName: 'WorldRegistry', role: 'Flat Data-Oriented entity and component pool registry', status: 'live' },
  { norseName: 'Heimdall', meaning: 'Gate Watchman', technicalName: 'NodeBoundaryTable / ChokePoint', role: 'Sealed/isolated boundary enforcement, clearance, and secrecy rollups', status: 'live' },
  { norseName: 'Hlidskjalf', meaning: 'Odin\'s High Seat', technicalName: 'apps/observatory', role: 'Local Observatory UI overlooking all nodes, graphs, and diagnostics', status: 'opt-in' },
  { norseName: 'Valkyries', meaning: 'Choosers of the Worthy', technicalName: '@workspace/swarm', role: 'Scoped speculative branch & goal-bound fork workers (Freya, Skuld, Sigrun, Brynhildr, Rota, Eir)', status: 'live' },
  { norseName: 'Rune', asciiAlias: 'Rune', meaning: 'Executable Glyph', technicalName: 'lorescript/ (Rune DSL)', role: 'Domain-neutral executable symbolic language compiling math DAGs, graphs, @ACT, and @QUERY', status: 'live' },
  { norseName: 'Ymir', meaning: 'The Primal Architect', technicalName: 'YmirOrgan / CalibrationTally', role: 'Awakened inner drive & mood FSM proposing sandboxed Rune v5.1 overlays under ImmutablePromiseBook brakes', status: 'live' },
  { norseName: 'Snotra', asciiAlias: 'Snotra', meaning: 'Prudence & Recall', technicalName: 'SituationalCortex / Huginn GarEngine', role: 'Situation-indexed associative overlay, non-destructive narrowing, OOD novelty damping, unified clue evidence, and 5-stage GAR loop', status: 'live' },
  { norseName: 'Iðunn', asciiAlias: 'Idunn', meaning: 'Keeper of Equilibrium', technicalName: 'WorkingDesk v5 / MetacognitiveRspEngine', role: 'Fixed-point integer attention, RSP equilibrium stress modulation, and Rune Descent habit calibration', status: 'live' },
  { norseName: 'Ratatoskr', asciiAlias: 'Ratatoskr', meaning: 'World-Tree Messenger', technicalName: 'myceliumNetwork.ts', role: 'Mycelium shard trust & verification-bandwidth trading with Heimdall-scoped Foundry logging', status: 'opt-in' },
  { norseName: 'Sköll & Hati', asciiAlias: 'SkollHati', meaning: 'Pursuit & Restraint', technicalName: 'cognition/behavioralControl.ts', role: 'Dual Control SES/SIS brake, Basson circular activation & refractory cooldown', status: 'live' },
  { norseName: 'Niflheim', asciiAlias: 'Niflheim', meaning: 'Realm of Mist & Cooling', technicalName: 'cognition/relevance/echoStateCooling.ts', role: 'Fixed Int32Array Echo State reservoir cooling foreground relevance heat (FactArena non-decay)', status: 'live' },
  { norseName: 'Syn', asciiAlias: 'Syn', meaning: 'Guardian of the Threshold', technicalName: 'infra/dataJitsuDefense.ts', role: 'Deterministic ingress sanitizer & threshold guard', status: 'live' },
  { norseName: 'Nótt', asciiAlias: 'Nott', meaning: 'Night', technicalName: 'cognition/sleepCycle.ts', role: 'Adaptive Sleep Cycle consolidation, immune gate, template mining & cold-storage compaction', status: 'live' },
  { norseName: 'Urðarbrunnr', asciiAlias: 'Urd', meaning: 'Well of Fate', technicalName: 'cartridgeRomVault.ts', role: 'Seal-sharded immutable binary ROM vault (public.bin/guild.bin/secret.bin), LOD 2 beacons & delta overlays', status: 'live' },
  { norseName: 'Forseti', asciiAlias: 'Forseti', meaning: 'Arbiter of Justice', technicalName: 'cognition/relevance/', role: '4-framework mathematical relevance arbiter (BM25, CMI, NCD, IB, Pearl do-calculus ACE)', status: 'live' },
  { norseName: 'Kvasir', asciiAlias: 'Kvasir', meaning: 'Wisest of the Gods', technicalName: 'packages/mcp/src/kvasir.ts', role: 'Human-first Heimdall-visible card reference resolution with fail-closed ambiguous_ref reporting', status: 'live' },
  { norseName: 'Gjallarhorn', asciiAlias: 'Gjallarhorn', meaning: 'Heimdall\'s Resonant Horn', technicalName: 'packages/mcp/src/gjallarhorn.ts', role: 'Blast-radius breaker planner, failing-symbol triage, and compact LOTO receipts', status: 'live' },
  { norseName: 'Helheim', asciiAlias: 'Helheim', meaning: 'Realm of the Departed', technicalName: 'helheimPager.ts / HelheimPager', role: 'Two-tier virtual memory and transparent demand paging for cold vault neighborhoods', status: 'live' },
  { norseName: 'Bragi', asciiAlias: 'Bragi', meaning: 'Skald of Eloquence', technicalName: 'bragiEngine.ts / BragiGrammar', role: 'Deterministic SplitMix64 prose mouth and grounded grammar realization', status: 'live' },
  { norseName: 'Vör', asciiAlias: 'Vor', meaning: 'Goddess of Awareness', technicalName: 'vorIndexer.ts / indexRepositoryWithVor', role: 'AST-Ear codebase symbol indexer and dynamic-wiring ear', status: 'live' },
  { norseName: 'Sága', asciiAlias: 'Saga', meaning: 'Goddess of Stories', technicalName: 'sagaProseEngine.ts / sagaCompounds.ts', role: 'Deterministic prose analysis, SVO extraction, and compound concept synthesis', status: 'live' },
  { norseName: 'Gladsheim', asciiAlias: 'Gladsheim', meaning: 'Hall of Gladness', technicalName: 'gladsheimBlackboard.ts / runGladsheimBlackboardSolve', role: 'Rete / inverted-transducer blackboard with hybrid relevance and last-resort LM fallback', status: 'live' },
  { norseName: 'Sleipnir', asciiAlias: 'Sleipnir', meaning: 'Odin\'s Eight-Legged Steed', technicalName: 'sleipnirReflex.ts / SleipnirReflexRegistry', role: 'Live reflex mining and zero-LLM Ear/Mouth fast path', status: 'live' },
  { norseName: 'Sindri', asciiAlias: 'Sindri', meaning: 'Master Smith', technicalName: 'sindriCrucible.ts / sindriRefinery.ts', role: 'Opt-in training capture, sidecar-masked distillation, and verified trajectory export', status: 'opt-in' },
  { norseName: 'Vár', asciiAlias: 'Var', meaning: 'Goddess of Oaths', technicalName: 'varDoctor.ts / runVarDoctor', role: 'Vault integrity, broken-link, and workspace readiness checks', status: 'live' },
  { norseName: 'Geri & Freki', asciiAlias: 'GeriFreki', meaning: 'Odin\'s Wolves', technicalName: 'geriFrekiIndex.ts / GeriFrekiIndex', role: 'Quantized Int8 semantic similarity search with optional loopback embeddings', status: 'live' },
  { norseName: 'Víðarr', asciiAlias: 'Vidarr', meaning: 'The Silent Avenger', technicalName: 'Zero-LLM Weaning Loop / sleipnirReflex.ts', role: 'Zero-LLM weaning loop: reflex mine, Ear/Mouth roundtrip, and weaning_gauge savings', status: 'live' },
  { norseName: 'Týr', asciiAlias: 'Tyr', meaning: 'God of Law and Justice', technicalName: 'tyrTrivet.ts / tyrStrainer.ts', role: 'PVR / Trivet verification, pointer-locked investigation, and deterministic fuzzing', status: 'live' },
  { norseName: 'Óðrerir', asciiAlias: 'Odrerir', meaning: 'Cauldron of Inspiration', technicalName: 'odrerirBlobStore.ts / OdrerirBlobStore', role: 'Off-RAM content-addressed large body blob store', status: 'live' },
  { norseName: 'Fensalir', asciiAlias: 'Fensalir', meaning: 'Frigg\'s Marsh Halls', technicalName: 'fensalirShadowSidecar.ts', role: 'Shadow Box / staging veil for non-canon proposal persistence', status: 'live' },
];

export function listPantheonOrganAliases(entry: PantheonEntry): string[] {
  const out: string[] = [];
  const push = (raw: string | undefined): void => {
    const t = String(raw ?? '').trim();
    if (t && !out.includes(t)) out.push(t);
  };
  push(entry.norseName);
  if (entry.asciiAlias && entry.asciiAlias !== entry.norseName) push(entry.asciiAlias);
  return out;
}

function isPantheonHintChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (
    (c >= 48 && c <= 57) ||
    (c >= 65 && c <= 90) ||
    (c >= 97 && c <= 122) ||
    ch === '_' ||
    ch === '-' ||
    ch === '.' ||
    ch === '/' ||
    ch === '@'
  );
}

export function extractPantheonPathHints(technicalName: string): string[] {
  const src = String(technicalName ?? '');
  const hints: string[] = [];
  let i = 0;
  while (i < src.length) {
    if (!isPantheonHintChar(src[i]!)) {
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < src.length && isPantheonHintChar(src[j]!)) j += 1;
    let tok = src.slice(i, j);
    i = j;
    if (tok.startsWith('@')) tok = tok.slice(1);
    if ((tok.includes('.') || tok.includes('/')) && !hints.includes(tok)) hints.push(tok);
  }
  return hints;
}

export function modulePathMatchesPantheonHint(modulePath: string, hint: string): boolean {
  const mod = String(modulePath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  let h = String(hint ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (h.startsWith('@')) h = h.slice(1);
  if (!mod || !h) return false;
  if (mod === h || mod.endsWith(`/${h}`)) return true;
  if (h.endsWith('/')) {
    return mod.startsWith(h) || mod.includes(`/${h}`);
  }
  const slash = mod.lastIndexOf('/');
  const base = slash >= 0 ? mod.slice(slash + 1) : mod;
  return base === h;
}

export function matchPantheonEntryToModulePaths(
  entry: PantheonEntry,
  modulePaths: readonly string[],
): string[] {
  const hints = extractPantheonPathHints(entry.technicalName);
  if (hints.length === 0) return [];
  const hits: string[] = [];
  for (const mod of modulePaths) {
    for (const hint of hints) {
      if (modulePathMatchesPantheonHint(mod, hint)) {
        if (!hits.includes(mod)) hits.push(mod);
        break;
      }
    }
  }
  return hits;
}
