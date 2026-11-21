// @target: /packages/core/src/intent/norn/nornEngine.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Implement Norn (The Fate Weaver), bridging Huginn (RSP/Sensors) and Muninn (Memory/Horizon) with F.E.A.R.-style Goal-Oriented Action Planning driven by Behavioral, RSP Story, and Encyclopedia tags.

import { DEFAULT_BEHAVIORAL_TAGS, loadAllBehavioralTags } from '../../tags/behavioralTags';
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
  const clean = rawTag.replace(/^[#@]/, '').trim().toLowerCase();
  const bTags = loadAllBehavioralTags();
  const found =
    bTags.find(b => b.name.toLowerCase() === clean) ||
    DEFAULT_BEHAVIORAL_TAGS.find(b => b.name.toLowerCase() === clean);
  if (!found) return null;

  const tag = `#${found.name}`;

  switch (found.name.toLowerCase()) {
    case 'archer':
      return {
        tag,
        category: 'behavioral',
        domain: 'vtt_tactical',
        drives: [
          {
            id: 'drive_archer_supremacy',
            goalId: 'goal_target_pinned_from_vantage',
            baseScore: 0.72,
            considerations: [
              { id: 'c_threat', predicate: { fact: 'threat_detected', operator: 'truthy' }, weight: 1.5, scoreWhenTrue: 0.95, scoreWhenFalse: 0.25 },
              { id: 'c_ranged', predicate: { fact: 'has_ranged_capacity', operator: 'truthy' }, weight: 1.2, scoreWhenTrue: 0.9, scoreWhenFalse: 0.1 },
            ],
          },
        ],
        goals: [
          {
            id: 'goal_target_pinned_from_vantage',
            label: 'Pin Target from High Ground (#archer)',
            sourceTag: tag,
            domain: 'vtt_tactical',
            description: 'Break melee contact, secure elevated sightlines, and suppress the target with ranged volleys.',
            desiredFacts: [{ fact: 'target_suppressed', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: 'act_archer_kite_back',
            label: 'Kite & Break Melee Spacing',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'Goto',
            cost: 1,
            preconditions: [{ fact: 'threat_detected', operator: 'truthy' }],
            effects: [{ fact: 'optimal_range_established', operation: 'set', value: true }],
            vttBark: '"Too close! Disengaging to firing range!"',
            loreScriptVerb: 'kites_away_from',
            narrativeBeat: 'backs away with practiced footwork to open a clean firing lane',
          },
          {
            id: 'act_archer_take_vantage',
            label: 'Scale Vantage Point',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'UseSmartObject',
            cost: 1,
            preconditions: [{ fact: 'optimal_range_established', operator: 'truthy' }],
            effects: [{ fact: 'at_vantage_point', operation: 'set', value: true }],
            vttBark: '"Taking the high ground—cover me!"',
            loreScriptVerb: 'commands_vantage_over',
            narrativeBeat: 'claims elevated cover overlooking the battlefield',
          },
          {
            id: 'act_archer_pinning_volley',
            label: 'Loose Pinning Volley',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [
              { fact: 'optimal_range_established', operator: 'truthy' },
              { fact: 'at_vantage_point', operator: 'truthy' },
            ],
            effects: [{ fact: 'target_suppressed', operation: 'set', value: true }],
            vttBark: '"Pinning target down! Advance on my mark!"',
            loreScriptVerb: 'suppresses_with_volley',
            rspDelta: { tag: '#Fear', ppmDelta: 120000 },
            narrativeBeat: 'looses a disciplined volley that pins the opposition behind cover',
          },
        ],
      };

    case 'coward':
      return {
        tag,
        category: 'behavioral',
        domain: 'vtt_tactical',
        drives: [
          {
            id: 'drive_coward_survive',
            goalId: 'goal_escape_threat_zone',
            baseScore: 0.78,
            considerations: [
              { id: 'c_threat', predicate: { fact: 'threat_detected', operator: 'truthy' }, weight: 2.0, scoreWhenTrue: 1.0, scoreWhenFalse: 0.2 },
            ],
          },
        ],
        goals: [
          {
            id: 'goal_escape_threat_zone',
            label: 'Survive & Escape Threat (#coward)',
            sourceTag: tag,
            domain: 'vtt_tactical',
            description: 'Create an obstruction, break line of sight, and retreat to safety.',
            desiredFacts: [{ fact: 'escaped_to_sanctuary', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: 'act_coward_topple_obstacle',
            label: 'Topple Smart Object as Barrier',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'UseSmartObject',
            cost: 1,
            preconditions: [{ fact: 'threat_detected', operator: 'truthy' }],
            effects: [{ fact: 'pursuer_obstructed', operation: 'set', value: true }],
            vttBark: '"Keep them back! Block the passage!"',
            loreScriptVerb: 'barricades_against',
            narrativeBeat: 'frantically overturns nearby furnishings to block the line of advance',
          },
          {
            id: 'act_coward_flee_sanctuary',
            label: 'Bolt for Sanctuary',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'Goto',
            cost: 1,
            preconditions: [{ fact: 'pursuer_obstructed', operator: 'truthy' }],
            effects: [{ fact: 'escaped_to_sanctuary', operation: 'set', value: true }],
            vttBark: '"Every soul for themselves—I’m falling back!"',
            loreScriptVerb: 'flees_from',
            narrativeBeat: 'scrambles into the shadows away from the clash',
          },
        ],
      };

    case 'berserker':
      return {
        tag,
        category: 'behavioral',
        domain: 'vtt_tactical',
        drives: [
          {
            id: 'drive_berserker_crush',
            goalId: 'goal_shatter_frontline',
            baseScore: 0.76,
            considerations: [
              { id: 'c_threat', predicate: { fact: 'threat_detected', operator: 'truthy' }, weight: 1.8, scoreWhenTrue: 0.98, scoreWhenFalse: 0.3 },
            ],
          },
        ],
        goals: [
          {
            id: 'goal_shatter_frontline',
            label: 'Shatter Enemy Frontline (#berserker)',
            sourceTag: tag,
            domain: 'vtt_tactical',
            description: 'Close distance recklessly and overwhelm the target in close-quarters melee.',
            desiredFacts: [{ fact: 'frontline_shattered', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: 'act_berserker_blood_charge',
            label: 'Reckless Blood-Charge',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'Goto',
            cost: 1,
            preconditions: [{ fact: 'threat_detected', operator: 'truthy' }],
            effects: [{ fact: 'melee_engaged', operation: 'set', value: true }],
            vttBark: '"No cover! No retreat! Break their line!"',
            loreScriptVerb: 'charges_into',
            narrativeBeat: 'charges headlong through the fray without regard for defense',
          },
          {
            id: 'act_berserker_cleave_assault',
            label: 'Frenzied Cleave',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [{ fact: 'melee_engaged', operator: 'truthy' }],
            effects: [{ fact: 'frontline_shattered', operation: 'set', value: true }],
            vttBark: '"Blood and iron!"',
            loreScriptVerb: 'overwhelms_in_melee',
            rspDelta: { tag: '#Rage', ppmDelta: 180000 },
            narrativeBeat: 'unleashes a relentless close-quarters onslaught',
          },
        ],
      };

    case 'healer':
      return {
        tag,
        category: 'behavioral',
        domain: 'vtt_tactical',
        drives: [
          {
            id: 'drive_healer_preserve',
            goalId: 'goal_ally_stabilized',
            baseScore: 0.70,
            considerations: [
              { id: 'c_threat', predicate: { fact: 'threat_detected', operator: 'truthy' }, weight: 1.4, scoreWhenTrue: 0.9, scoreWhenFalse: 0.5 },
            ],
          },
        ],
        goals: [
          {
            id: 'goal_ally_stabilized',
            label: 'Stabilize & Ward Allies (#healer)',
            sourceTag: tag,
            domain: 'vtt_tactical',
            description: 'Establish protected triage position and mend wounded allies.',
            desiredFacts: [{ fact: 'squad_stabilized', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: 'act_healer_secure_cover',
            label: 'Establish Triage Cover',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'Goto',
            cost: 1,
            preconditions: [{ fact: 'in_cover', operator: 'falsy' }],
            effects: [{ fact: 'in_cover', operation: 'set', value: true }],
            vttBark: '"Pull the wounded behind cover!"',
            loreScriptVerb: 'shelters',
            narrativeBeat: 'establishes a sheltered triage position behind solid cover',
          },
          {
            id: 'act_healer_mend_vitals',
            label: 'Administer Restorative Aid',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [{ fact: 'in_cover', operator: 'truthy' }],
            effects: [{ fact: 'squad_stabilized', operation: 'set', value: true }],
            vttBark: '"Hold still—binding the wound now!"',
            loreScriptVerb: 'mends_and_stabilizes',
            rspDelta: { tag: '#Compassion', ppmDelta: 110000 },
            narrativeBeat: 'staunches the bleeding and restores vital equilibrium',
          },
        ],
      };

    case 'skirmisher':
      return {
        tag,
        category: 'behavioral',
        domain: 'vtt_tactical',
        drives: [
          {
            id: 'drive_skirmisher_flank',
            goalId: 'goal_target_flanked',
            baseScore: 0.74,
            considerations: [
              { id: 'c_threat', predicate: { fact: 'threat_detected', operator: 'truthy' }, weight: 1.5, scoreWhenTrue: 0.92, scoreWhenFalse: 0.3 },
            ],
          },
        ],
        goals: [
          {
            id: 'goal_target_flanked',
            label: 'Flank & Harass Blindspot (#skirmisher)',
            sourceTag: tag,
            domain: 'vtt_tactical',
            description: 'Use Squad Blackboard suppression to circle behind the target and strike their exposed flank.',
            desiredFacts: [{ fact: 'flank_compromised', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: 'act_skirmisher_circle_flank',
            label: 'Circle Perimeter to Blindspot',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'Goto',
            cost: 1,
            preconditions: [{ fact: 'threat_detected', operator: 'truthy' }],
            effects: [{ fact: 'in_flanking_position', operation: 'set', value: true }],
            vttBark: '"Hold their eyes front—I’m circling left!"',
            loreScriptVerb: 'outflanks',
            narrativeBeat: 'darts through peripheral cover to reach the target’s blindside',
          },
          {
            id: 'act_skirmisher_harass_strike',
            label: 'Opportunistic Flank Strike',
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [{ fact: 'in_flanking_position', operator: 'truthy' }],
            effects: [{ fact: 'flank_compromised', operation: 'set', value: true }],
            vttBark: '"Flank exposed—striking now!"',
            loreScriptVerb: 'ambushes_from_flank',
            narrativeBeat: 'delivers a swift precision strike from the exposed flank',
          },
        ],
      };

    case 'diplomat':
      return {
        tag,
        category: 'behavioral',
        domain: 'emergent_lore',
        drives: [
          {
            id: 'drive_diplomat_accord',
            goalId: 'goal_accord_brokered',
            baseScore: 0.73,
            considerations: [
              { id: 'c_social', predicate: { fact: 'parley_possible', operator: 'truthy' }, weight: 1.6, scoreWhenTrue: 0.95, scoreWhenFalse: 0.4 },
            ],
          },
        ],
        goals: [
          {
            id: 'goal_accord_brokered',
            label: 'Broker Diplomatic Accord (#diplomat)',
            sourceTag: tag,
            domain: 'emergent_lore',
            description: 'De-escalate hostilities through leverage and formalize a binding pact.',
            desiredFacts: [{ fact: 'treaty_sealed', operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: 'act_diplomat_invoke_parley',
            label: 'Invoke Banner of Parley',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [],
            effects: [{ fact: 'parley_opened', operation: 'set', value: true }],
            vttBark: '"Stay your blades! Hear the terms of accord!"',
            loreScriptVerb: 'opens_parley_with',
            narrativeBeat: 'raises the diplomatic seal to halt immediate bloodshed',
          },
          {
            id: 'act_diplomat_seal_treaty',
            label: 'Draft & Seal Mutual Accord',
            sourceTag: tag,
            domain: 'emergent_lore',
            primitive: 'WeaveLoreRelation',
            cost: 1,
            preconditions: [{ fact: 'parley_opened', operator: 'truthy' }],
            effects: [{ fact: 'treaty_sealed', operation: 'set', value: true }],
            vttBark: '"The wax is pressed—our houses stand bound by treaty."',
            loreScriptVerb: 'brokers_treaty_with',
            rspDelta: { tag: '#Alliance', ppmDelta: 150000 },
            narrativeBeat: 'negotiates a binding concession and seals a formal pact',
          },
        ],
      };

    default:
      return {
        tag,
        category: 'behavioral',
        domain: 'vtt_tactical',
        drives: [
          {
            id: `drive_${found.name}`,
            goalId: `goal_${found.name}_equilibrium`,
            baseScore: 0.60,
            considerations: [],
          },
        ],
        goals: [
          {
            id: `goal_${found.name}_equilibrium`,
            label: `Maintain ${found.label} Readiness (${tag})`,
            sourceTag: tag,
            domain: 'vtt_tactical',
            description: found.description,
            desiredFacts: [{ fact: `state_${found.name}_ready`, operator: 'truthy' }],
          },
        ],
        actions: [
          {
            id: `act_${found.name}_stabilize`,
            label: `Execute ${found.label} Protocol`,
            sourceTag: tag,
            domain: 'vtt_tactical',
            primitive: 'AnimateAct',
            cost: 1,
            preconditions: [],
            effects: [{ fact: `state_${found.name}_ready`, operation: 'set', value: true }],
            vttBark: `"Maintaining ${found.label.toLowerCase()} posture."`,
            loreScriptVerb: 'adapts_to',
            narrativeBeat: `acts according to ${found.label.toLowerCase()} instincts`,
          },
        ],
      };
  }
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

  return null;
}

export function compileNornCartridgesForTags(
  tags: readonly string[],
  rspKineticScores: Record<string, number> = {},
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

    const bCart = getBehavioralTagCartridge(norm);
    if (bCart) {
      cartridges.push(bCart);
      continue;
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
}

export function weaveNornFate(options: WeaveNornOptions): NornWeaveResult {
  initializeTagVocabulary();
  const {
    actorName,
    targetName = 'Rival Faction',
    locationName = 'The Contested Sanctum',
    tags,
    rspTraces = {},
    smartObjectTags = [],
    domain = 'hybrid',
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
  const allCartridges = compileNornCartridgesForTags(allInputTags, kineticScoresByTag);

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

  const mutableFacts: Record<string, FactValue> = {};
  for (const wm of workingMemory) {
    mutableFacts[wm.key] = wm.value;
  }
  const facts: FactState = mutableFacts;

  const drives: UtilityDrive[] = activeCartridges.flatMap(c => c.drives);
  const goals: NornGoapGoal[] = activeCartridges.flatMap(c => c.goals);
  const actions: NornGoapAction[] = activeCartridges.flatMap(c => c.actions);

  const driveSelection = selectDrive(drives, facts, seed);
  const selectedGoal =
    (preferredGoalId ? goals.find(g => g.id === preferredGoalId) : undefined) ||
    (driveSelection.selected ? goals.find(g => g.id === driveSelection.selected!.goalId) : undefined) ||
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
    cognitive: ['#graphwalk', '#research', '#verify'],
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
  });
}
