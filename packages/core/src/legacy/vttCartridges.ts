// @target: /packages/core/src/legacy/vttCartridges.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Preserved legacy VTT tactical behavioral cartridges (#archer, #coward, #berserker, #healer, #skirmisher, #diplomat) extracted from NornEngine.

import { DEFAULT_BEHAVIORAL_TAGS, loadAllBehavioralTags } from '../tags/behavioralTags';
import type { NornCartridge } from '../intent/norn/nornEngine';

export const LEGACY_VTT_TACTICAL_TAGS: readonly string[] = [
  '#archer',
  '#coward',
  '#berserker',
  '#healer',
  '#skirmisher',
  '#diplomat',
];

export function getLegacyVttBehavioralCartridge(rawTag: string): NornCartridge | null {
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
