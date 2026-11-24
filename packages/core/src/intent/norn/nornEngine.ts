// @target: /packages/core/src/intent/norn/nornEngine.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Implement Norn (The Fate Weaver), bridging Huginn (RSP/Sensors) and Muninn (Memory/Horizon) with F.E.A.R.-style Goal-Oriented Action Planning driven by Behavioral, RSP Story, and Encyclopedia tags.

import { DEFAULT_BEHAVIORAL_TAGS } from '../../tags/behavioralTags';
import { getLegacyVttBehavioralCartridge } from '../../legacy/vttCartridges';
import { TAG_ENCYCLOPEDIA, lookupTag, type SystemTagDef } from '../../tags/tagEncyclopedia';
import { RSP_ELEMENTS, getRSPElement } from '../../sim/rsp/elementCatalog';
import { getTagSpec, initializeTagVocabulary } from '../../tags/vocabulary';
import { evaluateMediumKinetics } from '../../sim/rsp/rspKineticsEngine';
import type { RSPMediumState, RSPTrace } from '../../sim/rsp/types';
import {
  planGoal,
  selectDrive,
  type DriveSelection,
} from '../../sim/decisionPipeline';
import type { CompiledLoreGoapAction } from '../../sim/abilityCompiler';
import type { ActionRegistry } from '../../sim/actionRegistry';
import type {
  ActionDefinition,
  FactState,
  FactValue,
  GoalDefinition,
  PlanResult,
  SimulationCycle,
  UtilityDrive,
} from '../../sim/contracts';
import type { CognitiveNodeView } from '../../ucs/cognitiveNodeSchema';

export type NornDomain = 'vtt_tactical' | 'emergent_lore' | 'cognitive' | 'hybrid';

export interface NornWorkingMemoryFact {
  key: string;
  value: boolean | number | string;
  category: 'sensor' | 'rsp_drive' | 'tag_state' | 'smart_object' | 'squad_blackboard' | 'lore_relation';
  confidence: number;
  sourceTag?: string;
  targetEntity?: string;
}

export interface NornGoapAction extends ActionDefinition {
  label: string;
  sourceTag: string;
  domain: 'vtt_tactical' | 'emergent_lore' | 'cognitive';
  primitive: 'Goto' | 'AnimateAct' | 'UseSmartObject' | 'WeaveLoreRelation' | 'GraphWalk' | 'SynthesizeKnowledge';
  vttBark: string;
  loreScriptVerb?: string;
  rspDelta?: { tag: string; ppmDelta: number };
  narrativeBeat: string;
}

export interface NornGoapGoal extends GoalDefinition {
  label: string;
  sourceTag: string;
  domain: 'vtt_tactical' | 'emergent_lore' | 'cognitive';
  description: string;
}

export interface NornCartridge {
  tag: string;
  category: 'behavioral' | 'rsp_story' | 'encyclopedia' | 'cognitive';
  domain: 'vtt_tactical' | 'emergent_lore' | 'cognitive';
  drives: UtilityDrive[];
  goals: NornGoapGoal[];
  actions: NornGoapAction[];
}

export interface NornWeaveResult {
  actorName: string;
  targetName: string;
  locationName: string;
  domain: NornDomain;
  activeTags: string[];
  workingMemory: NornWorkingMemoryFact[];
  facts: FactState;
  dominantRspDrive: {
    tag: string;
    kineticScore: number;
    equilibriumStress: number;
  };
  driveSelection: DriveSelection;
  selectedGoal: NornGoapGoal | null;
  planResult: PlanResult;
  plannedSteps: NornGoapAction[];
  squadBlackboardBarks: string[];
  loreScriptMutations: string[];
  chronicleProse: string[];
}

function getBehavioralTagCartridge(rawTag: string): NornCartridge | null {
  return getLegacyVttBehavioralCartridge(rawTag);
}

function getRspStoryTagCartridge(rawTag: string, kineticScore = 0.65): NornCartridge | null {
  const elem = getRSPElement(rawTag.startsWith('#') ? rawTag : `#${rawTag}`);
  if (!elem) return null;

  const tag = elem.tag;
  const slug = elem.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const dynamicBase = Math.min(0.95, Math.max(0.55, 0.55 + kineticScore * 0.4));

  switch (elem.tag) {
    case '#Ambition':
    case '#Crown':
      return {
        tag,
        category: 'rsp_story',
        domain: 'emergent_lore',
        drives: [
          {
            id: `drive_rsp_${slug}`,
            goalId: `goal_rsp_${slug}_ascendancy`,
            baseScore: dynamicBase,
            considerations: [
              { id: `c_${slug}_rival`, predicate: { fact: 'power_vacuum_present', operator: 'truthy' }, weight: 1.6, scoreWhenTrue: 0.96, scoreWhenFalse: 0.65 },
            ],
          },
        ],
        goals: [
          {
            id: `goal_rsp_${slug}_ascendancy`,
            label: `Seize Sovereign Ascendancy (${tag})`,
            sourceTag: tag,
            domain: 'emergent_lore',
            description: 'Acquire political leverage, undermine the reigning authority, and claim sovereign dominion.',
            desiredFacts: [{ fact: 'sovereignty_claimed', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: `act_${slug}_gather_leverage`,
            label: 'Acquire Compromising Ledger',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'UseSmartObject',
            cost: 1,
            preconditions: [],
            effects: [{ fact: 'political_leverage_held', operation: 'set', value: true }],
            vttBark: '"Every throne rests on a secret someone paid to bury."',
            loreScriptVerb: 'uncovers_leverage_against',
            rspDelta: { tag: '#Evidence', ppmDelta: 140000 },
            narrativeBeat: 'secures compromising ledgers and debt-bonds from the court archives',
          },
          {
            id: `act_${slug}_sway_garrison`,
            label: 'Subvert Key Vassals & Garrison',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [{ fact: 'political_leverage_held', operator: 'truthy' }],
            effects: [{ fact: 'vassals_swayed', operation: 'set', value: true }],
            vttBark: '"The watch captains know who signs theiravenir."',
            loreScriptVerb: 'subverts_allegiance_of',
            rspDelta: { tag: '#Conspiracy', ppmDelta: 160000 },
            narrativeBeat: 'turns key commanders with promises of rank and blackmail',
          },
          {
            id: `act_${slug}_claim_dominion`,
            label: 'Usurp & Claim Sovereign Seat',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [
              { fact: 'political_leverage_held', operator: 'truthy' },
              { fact: 'vassals_swayed', operator: 'truthy' },
            ],
            effects: [{ fact: 'sovereignty_claimed', operation: 'set', value: true }],
            vttBark: '"The old order is spent. Kneel to the new decree!"',
            loreScriptVerb: 'usurps_authority_over',
            rspDelta: { tag: '#Crown', ppmDelta: 220000 },
            narrativeBeat: 'seizes the seat of authority in a decisive bloodless coup',
          },
        ],
      };

    case '#Conspiracy':
    case '#Betrayal':
    case '#Suspicion':
    case '#Paranoia':
      return {
        tag,
        category: 'rsp_story',
        domain: 'emergent_lore',
        drives: [
          {
            id: `drive_rsp_${slug}`,
            goalId: `goal_rsp_${slug}_plot`,
            baseScore: dynamicBase,
            considerations: [
              { id: `c_${slug}`, predicate: { fact: 'trust_fragile', operator: 'truthy' }, weight: 1.5, scoreWhenTrue: 0.94, scoreWhenFalse: 0.62 },
            ],
          },
        ],
        goals: [
          {
            id: `goal_rsp_${slug}_plot`,
            label: `Execute Shadow Plot (${tag})`,
            sourceTag: tag,
            domain: 'emergent_lore',
            description: 'Sow distrust among allies, plant false evidence, and spring a covert trap.',
            desiredFacts: [{ fact: 'shadow_plot_consummated', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: `act_${slug}_plant_cipher`,
            label: 'Plant Forged Cipher & Rumor',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'UseSmartObject',
            cost: 1,
            preconditions: [],
            effects: [{ fact: 'distrust_seeded', operation: 'set', value: true }],
            vttBark: '"A whispered lie travels faster than a courier."',
            loreScriptVerb: 'frames_with_forged_evidence',
            rspDelta: { tag: '#Suspicion', ppmDelta: 150000 },
            narrativeBeat: 'plants a forged dispatch implicating a trusted lieutenant',
          },
          {
            id: `act_${slug}_spring_betrayal`,
            label: 'Spring Covert Betrayal',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [{ fact: 'distrust_seeded', operator: 'truthy' }],
            effects: [{ fact: 'shadow_plot_consummated', operation: 'set', value: true }],
            vttBark: '"Nothing personal—the board simply changed."',
            loreScriptVerb: 'betrays_in_shadow',
            rspDelta: { tag: '#Betrayal', ppmDelta: 240000 },
            narrativeBeat: 'springs the trap once the target stands isolated from allies',
          },
        ],
      };

    case '#Loyalty':
    case '#Duty':
    case '#Devotion':
    case '#Sacrifice':
    case '#Order':
      return {
        tag,
        category: 'rsp_story',
        domain: 'emergent_lore',
        drives: [
          {
            id: `drive_rsp_${slug}`,
            goalId: `goal_rsp_${slug}_oath`,
            baseScore: dynamicBase,
            considerations: [
              { id: `c_${slug}`, predicate: { fact: 'threat_detected', operator: 'truthy' }, weight: 1.5, scoreWhenTrue: 0.93, scoreWhenFalse: 0.65 },
            ],
          },
        ],
        goals: [
          {
            id: `goal_rsp_${slug}_oath`,
            label: `Uphold Sacred Oath (${tag})`,
            sourceTag: tag,
            domain: 'emergent_lore',
            description: 'Stand fast against corruption or peril, shield the ward, and fulfill the sworn mandate.',
            desiredFacts: [{ fact: 'sacred_oath_upheld', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: `act_${slug}_swear_vigil`,
            label: 'Stand Unyielding Vigil',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [],
            effects: [{ fact: 'vigil_sworn', operation: 'set', value: true }],
            vttBark: '"By iron and blood, this threshold shall not fall!"',
            loreScriptVerb: 'swears_protection_over',
            rspDelta: { tag: '#Duty', ppmDelta: 140000 },
            narrativeBeat: 'plants their banner at the threshold and refuses to yield a single pace',
          },
          {
            id: `act_${slug}_interpose_shield`,
            label: 'Interpose & Fulfill Mandate',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [{ fact: 'vigil_sworn', operator: 'truthy' }],
            effects: [{ fact: 'sacred_oath_upheld', operation: 'set', value: true }],
            vttBark: '"Strike me if you must—my oath holds!"',
            loreScriptVerb: 'shields_with_oath',
            rspDelta: { tag: '#Loyalty', ppmDelta: 190000 },
            narrativeBeat: 'absorbs the brunt of the crisis to keep the sworn charge intact',
          },
        ],
      };

    case '#Vengeance':
    case '#Rage':
    case '#Rebellion':
      return {
        tag,
        category: 'rsp_story',
        domain: 'emergent_lore',
        drives: [
          {
            id: `drive_rsp_${slug}`,
            goalId: `goal_rsp_${slug}_reckoning`,
            baseScore: dynamicBase,
            considerations: [],
          },
        ],
        goals: [
          {
            id: `goal_rsp_${slug}_reckoning`,
            label: `Exact Blood Reckoning (${tag})`,
            sourceTag: tag,
            domain: 'emergent_lore',
            description: 'Rally the wronged, denounce the oppressor, and strike down the target of grievance.',
            desiredFacts: [{ fact: 'reckoning_exacted', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: `act_${slug}_denounce`,
            label: 'Proclaim Blood Grievance',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [],
            effects: [{ fact: 'vendetta_declared', operation: 'set', value: true }],
            vttBark: '"The debt is written in ash—today it is paid!"',
            loreScriptVerb: 'declares_blood_feud_against',
            rspDelta: { tag: '#Vengeance', ppmDelta: 160000 },
            narrativeBeat: 'publicly names the grievance and rallies the aggrieved to arms',
          },
          {
            id: `act_${slug}_strike_reckoning`,
            label: 'Execute Reckoning Strike',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [{ fact: 'vendetta_declared', operator: 'truthy' }],
            effects: [{ fact: 'reckoning_exacted', operation: 'set', value: true }],
            vttBark: '"For those you broke—fall!"',
            loreScriptVerb: 'exacts_vengeance_upon',
            rspDelta: { tag: '#Rage', ppmDelta: 200000 },
            narrativeBeat: 'leads a decisive strike against the seat of the rival',
          },
        ],
      };

    case '#Heist':
    case '#Curiosity':
    case '#Obsession':
    case '#Evidence':
    case '#Unmasking':
      return {
        tag,
        category: 'rsp_story',
        domain: 'emergent_lore',
        drives: [
          {
            id: `drive_rsp_${slug}`,
            goalId: `goal_rsp_${slug}_uncover`,
            baseScore: dynamicBase,
            considerations: [],
          },
        ],
        goals: [
          {
            id: `goal_rsp_${slug}_uncover`,
            label: `Infiltrate & Unmask Secret (${tag})`,
            sourceTag: tag,
            domain: 'emergent_lore',
            description: 'Bypass wards, extract the hidden artifact or truth, and expose the secret.',
            desiredFacts: [{ fact: 'forbidden_truth_claimed', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: `act_${slug}_bypass_wards`,
            label: 'Bypass Vault Locks & Wards',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'UseSmartObject',
            cost: 1,
            preconditions: [],
            effects: [{ fact: 'sanctum_breached', operation: 'set', value: true }],
            vttBark: '"The tumblers yield—we’re inside the inner vault."',
            loreScriptVerb: 'infiltrates_vault_of',
            narrativeBeat: 'disarms the outer wards and slips past the sentry patrol',
          },
          {
            id: `act_${slug}_seize_secret`,
            label: 'Seize Relic & Expose Truth',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [{ fact: 'sanctum_breached', operator: 'truthy' }],
            effects: [{ fact: 'forbidden_truth_claimed', operation: 'set', value: true }],
            vttBark: '"Here is the proof they swore never existed!"',
            loreScriptVerb: 'seizes_secret_from',
            rspDelta: { tag: '#Unmasking', ppmDelta: 175000 },
            narrativeBeat: 'claims the sealed relic and brings the hidden truth to light',
          },
        ],
      };

    default:
      return {
        tag,
        category: 'rsp_story',
        domain: 'emergent_lore',
        drives: [
          {
            id: `drive_rsp_${slug}`,
            goalId: `goal_rsp_${slug}_manifest`,
            baseScore: dynamicBase,
            considerations: [],
          },
        ],
        goals: [
          {
            id: `goal_rsp_${slug}_manifest`,
            label: `Weave ${elem.name} Fate (${tag})`,
            sourceTag: tag,
            domain: 'emergent_lore',
            description: `Catalyze ${elem.name} (${elem.domain}) into a permanent canonical world event.`,
            desiredFacts: [{ fact: `rsp_${slug}_manifested`, operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: `act_rsp_${slug}_catalyze`,
            label: `Ignite ${elem.name} Catalyst`,
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'UseSmartObject',
            cost: 1,
            preconditions: [],
            effects: [{ fact: `rsp_${slug}_catalyzed`, operation: 'set', value: true }],
            vttBark: `"The signs of ${elem.name} can no longer be ignored."`,
            loreScriptVerb: `catalyzes_${slug}_in`,
            narrativeBeat: `draws upon ${elem.sensoryDescriptors[0] || elem.name.toLowerCase()} to ignite ${elem.name.toLowerCase()}`,
          },
          {
            id: `act_rsp_${slug}_weave`,
            label: `Consummate ${elem.name} in Canon`,
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [{ fact: `rsp_${slug}_catalyzed`, operator: 'truthy' }],
            effects: [{ fact: `rsp_${slug}_manifested`, operation: 'set', value: true }],
            vttBark: `"Thus the thread of ${elem.name} is woven into fate!"`,
            loreScriptVerb: `manifests_${slug}_upon`,
            rspDelta: { tag: elem.tag, ppmDelta: 150000 },
            narrativeBeat: `binds ${elem.name.toLowerCase()} into the permanent history of the realm`,
          },
        ],
      };
  }
}

function getEncyclopediaTagCartridge(rawTag: string): NornCartridge | null {
  initializeTagVocabulary();
  const clean = rawTag.replace(/^[#@]/, '').trim();
  const sysTag: SystemTagDef | undefined = lookupTag(clean);
  const vocabSpec = getTagSpec(clean);

  if (!sysTag && !vocabSpec) return null;

  const displayName = sysTag?.name ?? vocabSpec!.name;
  const section = sysTag?.section ?? vocabSpec!.section;
  const subCategory = sysTag?.subCategory ?? vocabSpec!.subCategory ?? vocabSpec!.category;
  const description = vocabSpec?.description ?? sysTag!.description;
  const tag = `#${displayName}`;
  const slug = (sysTag?.id ?? vocabSpec!.key).replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  const isLoreSection = section === 'Entity' || section === 'Location' || vocabSpec?.family === 'world';
  const domain: 'vtt_tactical' | 'emergent_lore' = isLoreSection ? 'emergent_lore' : 'vtt_tactical';

  const goapSpec = vocabSpec?.family === 'logic' ? vocabSpec.logic?.goap : undefined;

  return {
    tag,
    category: 'encyclopedia',
    domain,
    drives: [
      {
        id: `drive_enc_${slug}`,
        goalId: `goal_enc_${slug}`,
        baseScore: isLoreSection ? 0.66 : 0.68,
        considerations: [],
      },
    ],
    goals: [
      {
        id: `goal_enc_${slug}`,
        label: goapSpec?.goalLabel ?? `Execute ${displayName} [${section}]`,
        sourceTag: tag,
        domain,
        description,
        desiredFacts: [{ fact: `enc_${slug}_achieved`, operator: 'truthy' }],
      },
    ],
    actions: [
      {
        id: `act_enc_${slug}_prep`,
        label: `Prime ${displayName} (${subCategory})`,
        sourceTag: tag,
        domain,
        primitive: domain === 'vtt_tactical' ? 'UseSmartObject' : 'AnimateAct',
        cost: 1,
        preconditions: [],
        effects: [{ fact: `enc_${slug}_primed`, operation: 'set', value: true }],
        vttBark: `"Priming ${displayName} [${subCategory}]!"`,
        loreScriptVerb: `primes_${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        narrativeBeat: `readies ${displayName.toLowerCase()} capability (${description.toLowerCase()})`,
      },
      {
        id: `act_enc_${slug}_execute`,
        label: goapSpec?.actionLabel ?? `Deploy ${displayName}`,
        sourceTag: tag,
        domain,
        primitive: goapSpec?.primitive ?? (domain === 'vtt_tactical' ? 'AnimateAct' : 'WeaveLoreRelation'),
        cost: goapSpec?.cost ?? 1,
        preconditions: [{ fact: `enc_${slug}_primed`, operator: 'truthy' }],
        effects: [{ fact: `enc_${slug}_achieved`, operation: 'set', value: true }],
        vttBark: goapSpec?.vttBark ?? `"Executing ${displayName}!"`,
        loreScriptVerb: goapSpec?.loreScriptVerb ?? `wields_${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_against`,
        narrativeBeat: goapSpec?.narrativeBeat ?? `applies ${displayName} to decisive effect`,
      },
    ],
  };
}

function getCognitiveTagCartridge(rawTag: string): NornCartridge | null {
  const clean = rawTag.replace(/^[#@]/, '').trim().toLowerCase();
  if (clean === 'graphwalk' || clean === 'traversal' || clean === 'bfs' || clean === 'parents') {
    const tag = `#${clean}`;
    return {
      tag,
      category: 'cognitive',
      domain: 'cognitive',
      drives: [
        {
          id: 'drive_cognitive_graphwalk',
          goalId: 'goal_exact_graph_answer',
          baseScore: 0.9,
          considerations: [
            { id: 'c_graph_loaded', predicate: { fact: 'graph_loaded', operator: 'truthy' }, weight: 1.5, scoreWhenTrue: 0.98, scoreWhenFalse: 0.1 },
            { id: 'c_query_parsed', predicate: { fact: 'query_parsed', operator: 'truthy' }, weight: 1.4, scoreWhenTrue: 0.96, scoreWhenFalse: 0.2 },
          ],
        },
      ],
      goals: [
        {
          id: 'goal_exact_graph_answer',
          label: `Execute Deterministic GraphWalk (${tag})`,
          sourceTag: tag,
          domain: 'cognitive',
          description: 'Index the raw edge list outside the LM window, execute exact Huginn traversal, and ground the final answer.',
          desiredFacts: [{ fact: 'graph_answer_grounded', operator: 'truthy' }],
        },
      ],
      actions: [
        {
          id: 'act_cog_index_graph',
          label: 'Index Directed Graph Off-Window',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'GraphWalk',
          cost: 1,
          preconditions: [{ fact: 'graph_loaded', operator: 'truthy' }],
          effects: [{ fact: 'graph_indexed', operation: 'set', value: true }],
          vttBark: '"Indexing directed edge topology outside LM context."',
          loreScriptVerb: 'indexes_graph_of',
          narrativeBeat: 'interns every edge into Huginn integer adjacency buffers without burning LM tokens',
        },
        {
          id: 'act_cog_huginn_walk',
          label: 'Run Exact BFS / Parents Traversal',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'GraphWalk',
          cost: 1,
          preconditions: [
            { fact: 'graph_indexed', operator: 'truthy' },
            { fact: 'query_parsed', operator: 'truthy' },
          ],
          effects: [{ fact: 'traversal_verified', operation: 'set', value: true }],
          vttBark: '"Executing exact Huginn shortest-depth walk."',
          loreScriptVerb: 'traverses_exact_subgraph_of',
          narrativeBeat: 'computes the exact target node set and proof edges deterministically',
        },
        {
          id: 'act_cog_ground_answer',
          label: 'Emit Grounded LoreScript Answer',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'SynthesizeKnowledge',
          cost: 1,
          preconditions: [{ fact: 'traversal_verified', operator: 'truthy' }],
          effects: [{ fact: 'graph_answer_grounded', operation: 'set', value: true }],
          vttBark: '"Final Answer verified from Huginn proof."',
          loreScriptVerb: 'grounds_answer_for',
          narrativeBeat: 'emits the exact Final Answer set and compact @LORE_CONTEXT proof',
        },
      ],
    };
  }

  if (clean === 'research' || clean === 'synthesis' || clean === 'knowledge') {
    const tag = `#${clean}`;
    return {
      tag,
      category: 'cognitive',
      domain: 'cognitive',
      drives: [
        {
          id: 'drive_cognitive_synthesis',
          goalId: 'goal_verified_knowledge_base',
          baseScore: 0.85,
          considerations: [
            { id: 'c_tbd_gaps', predicate: { fact: 'tbd_gaps_present', operator: 'truthy' }, weight: 1.4, scoreWhenTrue: 0.94, scoreWhenFalse: 0.45 },
          ],
        },
      ],
      goals: [
        {
          id: 'goal_verified_knowledge_base',
          label: `Synthesize Verified Knowledge Base (${tag})`,
          sourceTag: tag,
          domain: 'cognitive',
          description: 'Extract structured claims from documents, map [TBD] frontiers, and verify before merging to canon.',
          desiredFacts: [{ fact: 'knowledge_base_synthesized', operator: 'truthy' }],
        },
      ],
      actions: [
        {
          id: 'act_cog_extract_claims',
          label: 'Extract Structured Claims & Entities',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'SynthesizeKnowledge',
          cost: 1,
          preconditions: [],
          effects: [{ fact: 'claims_extracted', operation: 'set', value: true }],
          vttBark: '"Decomposing prose into SIG nodes and SVO relations."',
          loreScriptVerb: 'extracts_claims_from',
          narrativeBeat: 'decomposes raw documents into LoreScript entities and relational triples',
        },
        {
          id: 'act_cog_map_tbd',
          label: 'Map [TBD] Epistemic Frontiers',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'GraphWalk',
          cost: 1,
          preconditions: [{ fact: 'claims_extracted', operator: 'truthy' }],
          effects: [{ fact: 'frontiers_mapped', operation: 'set', value: true }],
          vttBark: '"Mapping [TBD] gaps and Physarum concept veins."',
          loreScriptVerb: 'maps_frontiers_of',
          narrativeBeat: 'surfaces unresolved gaps and cross-chapter connection candidates',
        },
        {
          id: 'act_cog_verify_merge',
          label: 'Verify & Merge into Canon Journal',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'SynthesizeKnowledge',
          cost: 1,
          preconditions: [{ fact: 'frontiers_mapped', operator: 'truthy' }],
          effects: [{ fact: 'knowledge_base_synthesized', operation: 'set', value: true }],
          vttBark: '"Verified diff merged under undoable batch."',
          loreScriptVerb: 'commits_verified_knowledge_to',
          narrativeBeat: 'commits the verified synthesis into the hash-chained persistent world',
        },
      ],
    };
  }

  if (clean === 'verify' || clean === 'contradiction' || clean === 'audit') {
    const tag = `#${clean}`;
    return {
      tag,
      category: 'cognitive',
      domain: 'cognitive',
      drives: [
        {
          id: 'drive_cognitive_verify',
          goalId: 'goal_contradictions_resolved',
          baseScore: 0.88,
          considerations: [],
        },
      ],
      goals: [
        {
          id: 'goal_contradictions_resolved',
          label: `Audit Causal Ripples & Contradictions (${tag})`,
          sourceTag: tag,
          domain: 'cognitive',
          description: 'Trace causal ripples in speculative branches and cherry-pick only invariant-preserving diffs.',
          desiredFacts: [{ fact: 'contradictions_resolved', operator: 'truthy' }],
        },
      ],
      actions: [
        {
          id: 'act_cog_trace_ripples',
          label: 'Trace Muninn Causal Ripples',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'GraphWalk',
          cost: 1,
          preconditions: [],
          effects: [{ fact: 'ripples_traced', operation: 'set', value: true }],
          vttBark: '"Evaluating causal ripple impact across canon."',
          loreScriptVerb: 'traces_ripples_across',
          narrativeBeat: 'evaluates downstream route and invariant impacts before committing',
        },
        {
          id: 'act_cog_branch_verify',
          label: 'Verify in Isolated Speculative Branch',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'SynthesizeKnowledge',
          cost: 1,
          preconditions: [{ fact: 'ripples_traced', operator: 'truthy' }],
          effects: [{ fact: 'branch_verified', operation: 'set', value: true }],
          vttBark: '"Speculative branch cleared all invariants."',
          loreScriptVerb: 'verifies_branch_for',
          narrativeBeat: 'validates candidate diffs inside an isolated zero-pollution sandbox',
        },
        {
          id: 'act_cog_cherry_pick',
          label: 'Cherry-Pick Verified Diff',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'SynthesizeKnowledge',
          cost: 1,
          preconditions: [{ fact: 'branch_verified', operator: 'truthy' }],
          effects: [{ fact: 'contradictions_resolved', operation: 'set', value: true }],
          vttBark: '"Cherry-picked verified diff and exported trajectory."',
          loreScriptVerb: 'cherry_picks_verified_diff_for',
          narrativeBeat: 'promotes the winning verified diff and logs a training trajectory',
        },
      ],
    };
  }

  if (clean === 'quarantine' || clean === 'seal' || clean === 'boundary') {
    const tag = `#${clean}`;
    return {
      tag,
      category: 'cognitive',
      domain: 'cognitive',
      drives: [
        {
          id: 'drive_cognitive_quarantine',
          goalId: 'goal_boundary_sealed',
          baseScore: 0.88,
          considerations: [
            { id: 'c_boundary_audit', predicate: { fact: 'tbd_gaps_present', operator: 'truthy' }, weight: 1.3, scoreWhenTrue: 0.92, scoreWhenFalse: 0.55 },
          ],
        },
      ],
      goals: [
        {
          id: 'goal_boundary_sealed',
          label: `Enforce Sealed Cognitive Boundary (${tag})`,
          sourceTag: tag,
          domain: 'cognitive',
          description: 'Audit permeability, seal the container boundary, and propagate downward secrecy rollups.',
          desiredFacts: [{ fact: 'boundary_sealed', operator: 'truthy' }],
        },
      ],
      actions: [
        {
          id: 'act_cog_audit_permeability',
          label: 'Audit Node Boundary Permeability',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'GraphWalk',
          cost: 1,
          preconditions: [],
          effects: [{ fact: 'boundary_audited', operation: 'set', value: true }],
          vttBark: '"Auditing container permeability and descendant leak vectors."',
          loreScriptVerb: 'audits_boundary_of',
          narrativeBeat: 'inspects permeability channels and descendant TBD visibility rules',
        },
        {
          id: 'act_cog_seal_container',
          label: 'Seal Container & Roll Up Descendants',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'SynthesizeKnowledge',
          cost: 1,
          preconditions: [{ fact: 'boundary_audited', operator: 'truthy' }],
          effects: [{ fact: 'boundary_sealed', operation: 'set', value: true }],
          vttBark: '"Boundary sealed; internal TBD counts masked from unauthorized observers."',
          loreScriptVerb: 'seals_boundary_of',
          narrativeBeat: 'seals the cognitive node boundary and updates fractal rollups',
        },
      ],
    };
  }

  if (clean === 'decompose' || clean === 'tbd' || clean === 'frontier') {
    const tag = `#${clean}`;
    return {
      tag,
      category: 'cognitive',
      domain: 'cognitive',
      drives: [
        {
          id: 'drive_cognitive_decompose',
          goalId: 'goal_tbd_frontier_decomposed',
          baseScore: 0.86,
          considerations: [
            { id: 'c_tbd_present', predicate: { fact: 'tbd_gaps_present', operator: 'truthy' }, weight: 1.5, scoreWhenTrue: 0.96, scoreWhenFalse: 0.4 },
          ],
        },
      ],
      goals: [
        {
          id: 'goal_tbd_frontier_decomposed',
          label: `Decompose TBD Frontier into Subtasks (${tag})`,
          sourceTag: tag,
          domain: 'cognitive',
          description: 'Identify missing fields on the cognitive lid, rank by VoI, and emit concrete resolution tasks.',
          desiredFacts: [{ fact: 'frontier_decomposed', operator: 'truthy' }],
        },
      ],
      actions: [
        {
          id: 'act_cog_scan_tbd_lid',
          label: 'Scan Cognitive Lid for TBD Frontier',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'GraphWalk',
          cost: 1,
          preconditions: [],
          effects: [{ fact: 'tbd_frontier_mapped', operation: 'set', value: true }],
          vttBark: '"Mapping unresolved TBD fields across the cognitive lid."',
          loreScriptVerb: 'maps_tbd_frontier_of',
          narrativeBeat: 'enumerates unresolved [TBD] sentinels without coercing unknowns',
        },
        {
          id: 'act_cog_emit_subtasks',
          label: 'Emit Ranked Resolution Subtasks',
          sourceTag: tag,
          domain: 'cognitive',
          primitive: 'SynthesizeKnowledge',
          cost: 1,
          preconditions: [{ fact: 'tbd_frontier_mapped', operator: 'truthy' }],
          effects: [{ fact: 'frontier_decomposed', operation: 'set', value: true }],
          vttBark: '"Decomposed TBD frontier into prioritized resolution tasks."',
          loreScriptVerb: 'decomposes_frontier_of',
          narrativeBeat: 'generates targeted questions and LoreScript @TASK units for each unknown',
        },
      ],
    };
  }

  return null;
}

export function compileNornCartridgesForTags(
  tags: readonly string[],
  rspKineticScores: Record<string, number> = {},
  domain: NornDomain = 'cognitive',
): NornCartridge[] {
  initializeTagVocabulary();
  const cartridges: NornCartridge[] = [];
  const seenTags = new Set<string>();

  for (const raw of tags) {
    const norm = raw.replace(/^[#@]/, '').trim().toLowerCase();
    if (!norm || seenTags.has(norm)) continue;
    seenTags.add(norm);

    const cCart = getCognitiveTagCartridge(norm);
    if (cCart) {
      cartridges.push(cCart);
      continue;
    }

    if (domain !== 'cognitive') {
      const bCart = getBehavioralTagCartridge(norm);
      if (bCart) {
        cartridges.push(bCart);
        continue;
      }
    }

    const rCart = getRspStoryTagCartridge(norm, rspKineticScores[`#${norm}`] ?? 0.65);
    if (rCart) {
      cartridges.push(rCart);
      continue;
    }

    const eCart = getEncyclopediaTagCartridge(norm);
    if (eCart) {
      cartridges.push(eCart);
    }
  }

  return cartridges;
}

function isNornGoapAction(
  a: ActionDefinition | CompiledLoreGoapAction | NornGoapAction,
): a is NornGoapAction {
  return 'primitive' in a && 'vttBark' in a;
}

function toNornAction(
  act: ActionDefinition | CompiledLoreGoapAction | NornGoapAction,
): NornGoapAction {
  if (isNornGoapAction(act)) return act;
  const compiled = act as CompiledLoreGoapAction;
  const rawName = typeof compiled.name === 'string' && compiled.name.trim() ? compiled.name : act.id;
  const rawDomain =
    compiled.domain === 'vtt_tactical' || compiled.domain === 'emergent_lore'
      ? compiled.domain
      : 'cognitive';
  const rawPrim = compiled.primitive;
  const primitive: NornGoapAction['primitive'] =
    rawPrim === 'Goto' ||
      rawPrim === 'AnimateAct' ||
      rawPrim === 'UseSmartObject' ||
      rawPrim === 'WeaveLoreRelation' ||
      rawPrim === 'GraphWalk' ||
      rawPrim === 'SynthesizeKnowledge'
      ? rawPrim
      : 'SynthesizeKnowledge';
  const loreScriptVerb =
    typeof compiled.verb === 'string' && compiled.verb.trim()
      ? compiled.verb
      : act.id.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const vttBark =
    typeof compiled.bark === 'string' && compiled.bark.trim()
      ? compiled.bark
      : `\x22Executing @ACT:${act.id} (${rawName}).\x22`;
  const narrativeBeat =
    typeof compiled.beat === 'string' && compiled.beat.trim()
      ? compiled.beat
      : `executes ${rawName}`;
  const firstTag = compiled.tags?.[0];
  return {
    id: act.id,
    cost: act.cost,
    preconditions: act.preconditions,
    effects: act.effects,
    label: rawName,
    sourceTag: firstTag ? (firstTag.startsWith('#') ? firstTag : `#${firstTag}`) : `@ACT:${act.id}`,
    domain: rawDomain,
    primitive,
    vttBark,
    loreScriptVerb,
    narrativeBeat,
  };
}

function toNornGoal(g: GoalDefinition | NornGoapGoal, domain: NornDomain): NornGoapGoal {
  if ('label' in g && 'sourceTag' in g && 'description' in g) {
    return g;
  }
  const normDomain: NornGoapGoal['domain'] =
    domain === 'vtt_tactical' || domain === 'emergent_lore' ? domain : 'cognitive';
  return {
    id: g.id,
    desiredFacts: g.desiredFacts,
    label: g.id,
    sourceTag: '@GOAL',
    domain: normDomain,
    description: `Satisfy goal ${g.id}`,
  };
}

export interface SmartObjectAffordance {
  id: string;
  objectNuid: string;
  objectTitle: string;
  affordanceTag: string;
  label: string;
  cost: number;
  preconditions: ActionDefinition['preconditions'];
  effects: ActionDefinition['effects'];
  requiredActorTags?: readonly string[];
  loreScriptVerb?: string;
}

/**
 * Sims-style Smart Object Affordance Registry allowing world objects to advertise
 * context-gated GOAP actions directly into Norn planning.
 */
export class SmartObjectAffordanceRegistry {
  private readonly affordances = new Map<string, SmartObjectAffordance>();

  public registerAffordance(aff: SmartObjectAffordance): void {
    const reqTags = aff.requiredActorTags ? [...aff.requiredActorTags] : undefined;
    this.affordances.set(aff.id, {
      ...aff,
      ...(reqTags ? { requiredActorTags: reqTags } : {}),
      preconditions: aff.preconditions.map((p) => ({ ...p })),
      effects: aff.effects.map((e) => ({ ...e })),
    });
  }

  public removeAffordance(id: string): boolean {
    return this.affordances.delete(id);
  }

  public listAffordancesForActor(actorTags: readonly string[]): SmartObjectAffordance[] {
    const actorTagSet = new Set(actorTags.map((t) => t.replace(/^#/, '').toLowerCase()));
    const out: SmartObjectAffordance[] = [];
    for (const aff of this.affordances.values()) {
      if (aff.requiredActorTags && aff.requiredActorTags.length > 0) {
        const hasMatch = aff.requiredActorTags.some((rt) =>
          actorTagSet.has(rt.replace(/^#/, '').toLowerCase()),
        );
        if (!hasMatch) continue;
      }
      out.push(aff);
    }
    return out;
  }

  public toNornActions(actorTags: readonly string[], domain: NornDomain = 'cognitive'): NornGoapAction[] {
    const normDom: NornGoapAction['domain'] =
      domain === 'vtt_tactical' || domain === 'emergent_lore' ? domain : 'cognitive';
    return this.listAffordancesForActor(actorTags).map((aff) => ({
      id: aff.id,
      cost: aff.cost,
      preconditions: aff.preconditions,
      effects: aff.effects,
      label: aff.label,
      sourceTag: aff.affordanceTag.startsWith('#') ? aff.affordanceTag : `#${aff.affordanceTag}`,
      domain: normDom,
      primitive: 'UseSmartObject',
      vttBark: `\x22Using smart object ${aff.objectTitle}: ${aff.label}.\x22`,
      loreScriptVerb: aff.loreScriptVerb ?? aff.id.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      narrativeBeat: `engages ${aff.objectTitle} (${aff.label})`,
    }));
  }
}

export interface SquadBlackboardFact {
  id: string;
  squadId: string;
  authorId: string;
  key: string;
  value: FactValue;
  confidenceMilli: number;
  postedAtTick: number;
  ttlTicks: number;
}

export interface SquadGoalClaim {
  squadId: string;
  goalId: string;
  claimerId: string;
  claimedAtTick: number;
  ttlTicks: number;
}

/**
 * Squad-scoped blackboard with TTL expiration and exclusive goal claims
 * so teammates share situational facts without colliding on identical goals.
 */
export class SquadTacticsBoard {
  private readonly facts = new Map<string, SquadBlackboardFact>();
  private readonly claims = new Map<string, SquadGoalClaim>();

  public postFact(fact: SquadBlackboardFact): void {
    const storageKey = `${fact.squadId}::${fact.key}`;
    this.facts.set(storageKey, { ...fact });
  }

  public claimGoal(claim: SquadGoalClaim): boolean {
    const cKey = `${claim.squadId}::${claim.goalId}`;
    const existing = this.claims.get(cKey);
    if (
      existing &&
      existing.claimerId !== claim.claimerId &&
      existing.claimedAtTick + existing.ttlTicks > claim.claimedAtTick
    ) {
      return false;
    }
    this.claims.set(cKey, { ...claim });
    return true;
  }

  public releaseClaim(squadId: string, goalId: string, claimerId: string): boolean {
    const cKey = `${squadId}::${goalId}`;
    const existing = this.claims.get(cKey);
    if (!existing || existing.claimerId !== claimerId) return false;
    return this.claims.delete(cKey);
  }

  public isGoalClaimedByOther(squadId: string, goalId: string, agentId: string, currentTick: number): boolean {
    const existing = this.claims.get(`${squadId}::${goalId}`);
    if (!existing) return false;
    if (existing.claimedAtTick + existing.ttlTicks <= currentTick) {
      this.claims.delete(`${squadId}::${goalId}`);
      return false;
    }
    return existing.claimerId !== agentId;
  }

  public queryFactsForAgent(squadId: string, currentTick: number): SquadBlackboardFact[] {
    const out: SquadBlackboardFact[] = [];
    for (const [k, f] of this.facts.entries()) {
      if (f.squadId !== squadId) continue;
      if (f.postedAtTick + f.ttlTicks <= currentTick) {
        this.facts.delete(k);
        continue;
      }
      out.push({ ...f });
    }
    return out;
  }

  public pruneExpired(currentTick: number): number {
    let removed = 0;
    for (const [k, f] of this.facts.entries()) {
      if (f.postedAtTick + f.ttlTicks <= currentTick) {
        this.facts.delete(k);
        removed += 1;
      }
    }
    for (const [k, c] of this.claims.entries()) {
      if (c.claimedAtTick + c.ttlTicks <= currentTick) {
        this.claims.delete(k);
        removed += 1;
      }
    }
    return removed;
  }
}

export interface WeaveNornOptions {
  actorName: string;
  targetName?: string;
  locationName?: string;
  tags: readonly string[];
  rspTraces?: Record<string, number>;
  smartObjectTags?: readonly string[];
  domain?: NornDomain;
  preferredGoalId?: string;
  seed?: number;
  actions?: readonly (ActionDefinition | CompiledLoreGoapAction | NornGoapAction)[];
  actionRegistry?: ActionRegistry;
  affordanceRegistry?: SmartObjectAffordanceRegistry;
  squadBoard?: SquadTacticsBoard;
  squadId?: string;
  currentTick?: number;
  facts?: FactState;
  goal?: GoalDefinition | NornGoapGoal;
  goals?: readonly (GoalDefinition | NornGoapGoal)[];
  useActionHistoryCosts?: boolean;
}

export function weaveNornFate(options: WeaveNornOptions): NornWeaveResult {
  initializeTagVocabulary();
  const {
    actorName,
    targetName = 'Target Node',
    locationName = 'Root Scope',
    tags,
    rspTraces = {},
    smartObjectTags = [],
    domain = 'cognitive',
    preferredGoalId,
    seed = 1337,
  } = options;

  const traceList: RSPTrace[] = [];
  const combinedRspMap: Record<string, number> = { ...rspTraces };

  for (const t of tags) {
    const elem = getRSPElement(t.startsWith('#') ? t : `#${t}`);
    if (elem && combinedRspMap[elem.tag] === undefined) {
      combinedRspMap[elem.tag] = 420000;
    }
  }

  for (const [rawKey, ppm] of Object.entries(combinedRspMap)) {
    const elem = getRSPElement(rawKey.startsWith('#') ? rawKey : `#${rawKey}`);
    if (elem && ppm > 0) {
      traceList.push({
        elementId: elem.id,
        tag: elem.tag,
        ppm,
        volatility: elem.defaultVolatility,
        binding: elem.defaultBinding,
        valence: elem.valence,
        polarity: elem.polarity,
        activationEnergy: elem.activationEnergy,
      });
    }
  }

  const rspState: RSPMediumState = {
    activeBuffer: traceList,
    coreReservoir: [],
    equilibriumStress: 0,
  };
  const kinetics = evaluateMediumKinetics(rspState);

  const kineticScoresByTag: Record<string, number> = {};
  for (const rt of kinetics.rankedTraces) {
    kineticScoresByTag[rt.tag.toLowerCase()] = rt.kineticScore;
  }

  const allInputTags = [...tags, ...smartObjectTags];
  const allCartridges = compileNornCartridgesForTags(allInputTags, kineticScoresByTag, domain);

  const filteredCartridges =
    domain === 'hybrid'
      ? allCartridges
      : allCartridges.filter(c => c.domain === domain);

  const activeCartridges = filteredCartridges.length > 0 ? filteredCartridges : allCartridges;

  const workingMemory: NornWorkingMemoryFact[] = [
    {
      key: 'threat_detected',
      value: true,
      category: 'sensor',
      confidence: 0.94,
      targetEntity: targetName,
    },
    {
      key: 'has_ranged_capacity',
      value: allInputTags.some(t => /archer|ballistic|projected|thrown|volley/i.test(t)),
      category: 'tag_state',
      confidence: 1.0,
    },
    {
      key: 'in_cover',
      value: false,
      category: 'sensor',
      confidence: 0.90,
    },
    {
      key: 'parley_possible',
      value: true,
      category: 'lore_relation',
      confidence: 0.85,
      targetEntity: targetName,
    },
    {
      key: 'power_vacuum_present',
      value: true,
      category: 'lore_relation',
      confidence: 0.88,
      targetEntity: locationName,
    },
    {
      key: 'trust_fragile',
      value: kinetics.equilibriumStress > 0.25 || allInputTags.some(t => /suspicion|betrayal|paranoia|conspiracy/i.test(t)),
      category: 'rsp_drive',
      confidence: 0.92,
    },
    {
      key: 'graph_loaded',
      value: true,
      category: 'sensor',
      confidence: 1.0,
    },
    {
      key: 'query_parsed',
      value: true,
      category: 'sensor',
      confidence: 1.0,
    },
    {
      key: 'tbd_gaps_present',
      value: true,
      category: 'lore_relation',
      confidence: 0.9,
    },
  ];

  for (const c of activeCartridges) {
    workingMemory.push({
      key: `has_tag_${c.tag.replace('#', '').toLowerCase()}`,
      value: true,
      category: 'tag_state',
      confidence: 1.0,
      sourceTag: c.tag,
    });
  }

  if (options.affordanceRegistry) {
    const visibleAffordances = options.affordanceRegistry.listAffordancesForActor(allInputTags);
    for (const aff of visibleAffordances) {
      workingMemory.push({
        key: `affordance_${aff.id}`,
        value: true,
        category: 'smart_object',
        confidence: 1.0,
        sourceTag: aff.affordanceTag,
        targetEntity: aff.objectTitle,
      });
    }
  }

  if (options.squadBoard && options.squadId) {
    const squadFacts = options.squadBoard.queryFactsForAgent(
      options.squadId,
      options.currentTick ?? seed,
    );
    for (const sf of squadFacts) {
      const existingIdx = workingMemory.findIndex((wm) => wm.key === sf.key);
      const entry: NornWorkingMemoryFact = {
        key: sf.key,
        value: sf.value,
        category: 'squad_blackboard',
        confidence: Math.max(0, Math.min(1, sf.confidenceMilli / 1000)),
        targetEntity: sf.authorId,
      };
      if (existingIdx >= 0) workingMemory[existingIdx] = entry;
      else workingMemory.push(entry);
    }
  }

  if (options.facts) {
    for (const [k, v] of Object.entries(options.facts)) {
      if (v === undefined || v === null) continue;
      const existingIdx = workingMemory.findIndex((wm) => wm.key === k);
      const entry: NornWorkingMemoryFact = {
        key: k,
        value: v,
        category: 'lore_relation',
        confidence: 1.0,
        targetEntity: targetName,
      };
      if (existingIdx >= 0) workingMemory[existingIdx] = entry;
      else workingMemory.push(entry);
    }
  }

  const mutableFacts: Record<string, FactValue> = {};
  for (const wm of workingMemory) {
    mutableFacts[wm.key] = wm.value;
  }
  if (options.facts) {
    for (const [k, v] of Object.entries(options.facts)) {
      if (v !== undefined) mutableFacts[k] = v;
    }
  }
  const facts: FactState = mutableFacts;

  const drives: UtilityDrive[] = activeCartridges.flatMap(c => c.drives);

  const goalsMap = new Map<string, NornGoapGoal>();
  for (const cGoal of activeCartridges.flatMap(c => c.goals)) {
    goalsMap.set(cGoal.id, cGoal);
  }
  for (const extraGoal of options.goals ?? []) {
    const ng = toNornGoal(extraGoal, domain);
    goalsMap.set(ng.id, ng);
  }
  const explicitGoal = options.goal ? toNornGoal(options.goal, domain) : null;
  if (explicitGoal) {
    goalsMap.set(explicitGoal.id, explicitGoal);
  }
  const goals: NornGoapGoal[] = Array.from(goalsMap.values());

  const mergedActionsMap = new Map<string, NornGoapAction>();
  for (const cAct of activeCartridges.flatMap(c => c.actions)) {
    mergedActionsMap.set(cAct.id, cAct);
  }
  const registryPlanningActions = options.actionRegistry
    ? options.actionRegistry.toPlanningActions({
      adjustCostsByHistory: options.useActionHistoryCosts !== false,
    })
    : [];
  for (const rAct of registryPlanningActions) {
    mergedActionsMap.set(rAct.id, toNornAction(rAct));
  }
  if (options.affordanceRegistry) {
    for (const affAct of options.affordanceRegistry.toNornActions(allInputTags, domain)) {
      mergedActionsMap.set(affAct.id, affAct);
    }
  }
  for (const customAct of options.actions ?? []) {
    mergedActionsMap.set(customAct.id, toNornAction(customAct));
  }
  const actions: NornGoapAction[] = Array.from(mergedActionsMap.values());

  const driveSelection = selectDrive(drives, facts, seed);
  const nowTick = options.currentTick ?? seed;
  const isClaimedElsewhere = (gId: string): boolean =>
    Boolean(
      options.squadBoard &&
        options.squadId &&
        options.squadBoard.isGoalClaimedByOther(options.squadId, gId, actorName, nowTick),
    );
  const callerGoals = (options.goals ?? []).map((g) => toNornGoal(g, domain));
  const preferredGoal = preferredGoalId ? goals.find((g) => g.id === preferredGoalId) : undefined;
  const driveGoal = driveSelection.selected ? goals.find((g) => g.id === driveSelection.selected!.goalId) : undefined;
  const unclaimedCallerGoal = callerGoals.find((g) => !isClaimedElsewhere(g.id));
  const unclaimedGoalFallback = goals.find((g) => !isClaimedElsewhere(g.id));
  const selectedGoal =
    explicitGoal ||
    (preferredGoal && !isClaimedElsewhere(preferredGoal.id) ? preferredGoal : undefined) ||
    unclaimedCallerGoal ||
    (driveGoal && !isClaimedElsewhere(driveGoal.id) ? driveGoal : undefined) ||
    unclaimedGoalFallback ||
    goals[0] ||
    null;

  const cycle: SimulationCycle = {
    contractVersion: 1,
    id: `norn_cycle_${seed}`,
    index: 1,
    seed,
    elapsedMs: 16,
  };

  const planResult = planGoal({
    entityId: actorName,
    cycle,
    facts,
    goal: selectedGoal ?? undefined,
    actions,
  });

  const actionById = new Map(actions.map(a => [a.id, a]));
  const plannedSteps: NornGoapAction[] = planResult.ok
    ? planResult.plan.steps.map(s => actionById.get(s.actionId)).filter((a): a is NornGoapAction => Boolean(a))
    : [];

  const squadBlackboardBarks = plannedSteps.map(
    (step, idx) => `[Step ${idx + 1} · ${step.primitive} · ${step.sourceTag}] ${actorName}: ${step.vttBark}`,
  );

  const loreScriptMutations: string[] = [];
  for (const step of plannedSteps) {
    if (step.loreScriptVerb) {
      const rhs = step.primitive === 'UseSmartObject' ? locationName : targetName;
      loreScriptMutations.push(`[[${actorName}]] >>${step.loreScriptVerb}>> [[${rhs}]]`);
    }
    if (step.rspDelta) {
      loreScriptMutations.push(`(|rsp_shift: "${step.rspDelta.tag} +${(step.rspDelta.ppmDelta / 1000).toFixed(0)}k PPM"|)`);
    }
  }

  const chronicleProse = plannedSteps.map(
    (step, idx) => `${idx + 1}. Driven by ${step.sourceTag}, ${actorName} ${step.narrativeBeat} against ${targetName} at ${locationName}.`,
  );

  return {
    actorName,
    targetName,
    locationName,
    domain,
    activeTags: activeCartridges.map(c => c.tag),
    workingMemory,
    facts,
    dominantRspDrive: {
      tag: kinetics.activeDominantDrive.tag,
      kineticScore: kinetics.activeDominantDrive.kineticScore,
      equilibriumStress: kinetics.equilibriumStress,
    },
    driveSelection,
    selectedGoal,
    planResult,
    plannedSteps,
    squadBlackboardBarks,
    loreScriptMutations,
    chronicleProse,
  };
}

export function listEstablishedNornTags(): {
  behavioral: string[];
  rspStory: string[];
  encyclopedia: string[];
  cognitive: string[];
} {
  return {
    behavioral: DEFAULT_BEHAVIORAL_TAGS.map(t => `#${t.name}`),
    rspStory: RSP_ELEMENTS.map(e => e.tag),
    encyclopedia: TAG_ENCYCLOPEDIA.map(t => `#${t.name}`),
    cognitive: ['#graphwalk', '#research', '#verify', '#quarantine', '#decompose'],
  };
}

/**
 * Feeds a domain-general 5-pillar Cognitive Node ("UCS Lid") into Norn's GOAP + RSP engine
 * without any VTT-only assumptions.
 */
export function weaveCognitiveNodeFate(
  node: CognitiveNodeView,
  options: {
    targetName?: string;
    locationName?: string;
    domain?: NornDomain;
    preferredGoalId?: string;
    seed?: number;
    actions?: WeaveNornOptions['actions'];
    actionRegistry?: ActionRegistry;
    affordanceRegistry?: SmartObjectAffordanceRegistry;
    squadBoard?: SquadTacticsBoard;
    squadId?: string;
    currentTick?: number;
    facts?: FactState;
    goal?: WeaveNornOptions['goal'];
    goals?: WeaveNornOptions['goals'];
    useActionHistoryCosts?: boolean;
  } = {},
): NornWeaveResult {
  const tags = new Set<string>(node.identity.tags.map((t) => (t.startsWith('#') ? t : `#${t}`)));
  if (node.state.unresolvedTbd.length > 0 || node.boundary.rolledUpTbdCount > 0) {
    tags.add('#verify');
  }
  if (node.state.openTasks.length > 0) {
    tags.add('#research');
  }
  if (tags.size === 0) {
    tags.add('#graphwalk');
  }

  const rspTraces: Record<string, number> = {};
  for (const tr of node.kinetics.activeRspTraces) {
    const k = tr.id.startsWith('#') ? tr.id : `#${tr.id}`;
    rspTraces[k] = tr.ppm > 0 ? tr.ppm : 250_000;
  }

  const locationName =
    options.locationName ??
    node.topology.parentsByAxis.spatial?.[0] ??
    node.identity.title;
  const targetName =
    options.targetName ??
    node.topology.lateralEdges[0]?.targetNuid ??
    node.identity.title;

  return weaveNornFate({
    actorName: node.identity.title,
    targetName,
    locationName,
    tags: Array.from(tags),
    rspTraces,
    domain: options.domain ?? 'cognitive',
    preferredGoalId: options.preferredGoalId,
    seed: options.seed,
    ...(options.actions !== undefined ? { actions: options.actions } : {}),
    ...(options.actionRegistry !== undefined ? { actionRegistry: options.actionRegistry } : {}),
    ...(options.affordanceRegistry !== undefined ? { affordanceRegistry: options.affordanceRegistry } : {}),
    ...(options.squadBoard !== undefined ? { squadBoard: options.squadBoard } : {}),
    ...(options.squadId !== undefined ? { squadId: options.squadId } : {}),
    ...(options.currentTick !== undefined ? { currentTick: options.currentTick } : {}),
    ...(options.facts !== undefined ? { facts: options.facts } : {}),
    ...(options.goal !== undefined ? { goal: options.goal } : {}),
    ...(options.goals !== undefined ? { goals: options.goals } : {}),
    ...(options.useActionHistoryCosts !== undefined ? { useActionHistoryCosts: options.useActionHistoryCosts } : {}),
  });
}
