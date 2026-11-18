// @target: /packages/core/src/tags/recipes.ts [new file] | @lang: typescript | @theory: Deterministic Ontological Synthesis, Chemical Kinetics & Combinatorial Game Theory
// @intent: Synthesizes complete Tier-2 Story, Logic, and World tag specifications across all 2,941+ catalog tags, plus missing RSP catalysts/inhibitors and collision counterparts.

import type {
  StoryTagSpec,
  LogicTagSpec,
  WorldTagSpec,
  TagSpec,
  RSPDomain,
  RSPElemenalFamily,
  RSPPolarity,
  StoryArcBeatRole,
  LogicRole,
  SensoryChannel,
} from './tagSpec';
import { normalizeTagRef, inferTagFamily, inferRSPDomain } from './tagSpec';

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickFrom<T>(arr: readonly T[], seed: number, offset = 0): T {
  return arr[(seed + offset) % arr.length];
}

export interface SupplementalTagSeed {
  name: string;
  category: string;
  section: string;
  description: string;
  aliases?: string[];
  opposes?: string[];
  catalysts?: string[];
  inhibitors?: string[];
}

export const SUPPLEMENTAL_BRIDGE_TAGS: readonly SupplementalTagSeed[] = [
  { name: 'Abdication', aliases: ['abdicaton'], category: 'Power Structures', section: 'Factions', description: 'Formal renunciation of sovereign authority, leaving a throne or mantle vacant.' },
  { name: 'Absolution', category: 'Moral Thematic Tensions', section: 'Themes', description: 'Sacred or moral release from guilt, debt, or condemnation.' },
  { name: 'AbsolutionPromise', category: 'Revelation Types', section: 'Epistemic', description: 'Pledged pardon or clemency offered in exchange for full confession.' },
  { name: 'Alarm', category: 'Plot Mechanics', section: 'Narrative', description: 'Triggered alert, klaxon, or ward warning defenders of intrusion.' },
  { name: 'Anomaly', category: 'Setting Atmosphere Elements', section: 'Location', description: 'Phenomenon that violates local natural law or expected baseline reality.' },
  { name: 'Apostasy', category: 'Power Structures', section: 'Factions', description: 'Deliberate abandonment or renunciation of a sworn faith, creed, or order.' },
  { name: 'Armament', category: 'Weapon Offensive Traits', section: 'Offense', description: 'Displayed weaponry and martial readiness signaling immediate lethal capability.' },
  { name: 'Assurance', category: 'Relational Dynamics', section: 'Social', description: 'Pledge of safety, provision, or reinforcement that steadies panicked minds.' },
  { name: 'Barricade', category: 'Defensive Mitigation Traits', section: 'Defense', description: 'Improvised or fortified physical barrier sealing a passage against assault.' },
  { name: 'Beloved', category: 'Relational Dynamics', section: 'Social', description: 'Cherished person or bond for whom an actor will risk or sacrifice everything.' },
  { name: 'Birthmark', category: 'Narrative Devices', section: 'Narrative', description: 'Inborn corporeal sign marking lineage, omen, or prophesied identity.' },
  { name: 'BlightToken', category: 'Condition Registry', section: 'Status', description: 'Visible lesion, spore, or taint proving exposure to contagious corruption.' },
  { name: 'BlockedGate', category: 'Setting Atmosphere Elements', section: 'Location', description: 'Sealed portal, portcullis, or choke point preventing egress or relief.' },
  { name: 'BloodiedDagger', category: 'Revelation Types', section: 'Epistemic', description: 'Incriminating physical weapon bearing fresh traces of violence.' },
  { name: 'Breakout', category: 'Plot Mechanics', section: 'Narrative', description: 'Forceful breach of containment, quarantine cordon, or prison perimeter.' },
  { name: 'BrutalCrackdown', category: 'Power Structures', section: 'Factions', description: 'Overwhelming authoritarian suppression crushing dissent through terror.' },
  { name: 'Callousness', category: 'Character Drivers', section: 'Psychology', description: 'Hardened emotional indifference to the suffering or pleas of others.' },
  { name: 'CelestialAlignment', category: 'Temporal Elements', section: 'Temporal', description: 'Rare conjunction of stars or moons heralding a prophesied threshold.' },
  { name: 'Child', category: 'Entity Archetype & Anatomy Stack & Individual Deviations', section: 'Entity', description: 'Young dependent life embodying future continuity, innocence, and vulnerability.' },
  { name: 'Cipher', category: 'Revelation Types', section: 'Epistemic', description: 'Encoded script or cryptographic key concealing clandestine intelligence.' },
  { name: 'CivilWar', category: 'Plot Mechanics', section: 'Narrative', description: 'Internal armed fracturing of a realm or faction into warring claimants.' },
  { name: 'ClergyDismissal', category: 'Power Structures', section: 'Factions', description: 'Official doctrinal rejection of an omen or miracle by religious authorities.' },
  { name: 'ClericalCorruption', category: 'Power Structures', section: 'Factions', description: 'Venality, simony, and moral rot within a sacred hierarchy.' },
  { name: 'Clue', category: 'Revelation Types', section: 'Epistemic', description: 'Fragment of physical or testimonial trail pointing toward a hidden truth.' },
  { name: 'CodedLetter', category: 'Revelation Types', section: 'Epistemic', description: 'Intercepted correspondence written in cipher between conspirators.' },
  { name: 'CommonEnemy', category: 'Relational Dynamics', section: 'Social', description: 'Shared existential threat forcing rivals into pragmatic coalition.' },
  { name: 'Coronation', category: 'Plot Mechanics', section: 'Narrative', description: 'Sovereign investiture ritual legitimizing rule before realm and witnesses.' },
  { name: 'CyanideTooth', category: 'Plot Mechanics', section: 'Narrative', description: 'Last-resort lethal capsule used by operatives to silence themselves before interrogation.' },
  { name: 'Decree', category: 'Power Structures', section: 'Factions', description: 'Binding sovereign proclamation carrying the force of law.' },
  { name: 'Desecration', category: 'Moral Thematic Tensions', section: 'Themes', description: 'Profane violation of a sacred shrine, oath, tomb, or revered symbol.' },
  { name: 'Distraction', category: 'Plot Mechanics', section: 'Narrative', description: 'Diversionary incident drawing attention and guards away from the true objective.' },
  { name: 'Doom', category: 'Temporal Elements', section: 'Temporal', description: 'Inescapable catastrophic fate closing in upon an actor or realm.' },
  { name: 'Door', category: 'Setting Atmosphere Elements', section: 'Location', description: 'Closed threshold or portal inviting passage into the unknown.' },
  { name: 'EgalitarianUprising', category: 'Power Structures', section: 'Factions', description: 'Leveling revolt dismantling entrenched caste and noble privilege.' },
  { name: 'Endgame', category: 'Temporal Elements', section: 'Temporal', description: 'Final irreversible phase of a conflict where all reserves are committed.' },
  { name: 'Enmity', category: 'Relational Dynamics', section: 'Social', description: 'Deep-seated hostility and mutual hatred between actors or houses.' },
  { name: 'Execution', category: 'Plot Mechanics', section: 'Narrative', description: 'Public or summary capital killing carried out as punishment or warning.' },
  { name: 'Exhaustion', category: 'Condition Registry', section: 'Status', description: 'Depletion of physical and mental reserves dulling drive and reaction.' },
  { name: 'FalseMirror', category: 'Narrative Devices', section: 'Narrative', description: 'Reflective or epistemic surface that reveals a disguised actor’s true face.' },
  { name: 'FalseProphet', category: 'Power Structures', section: 'Factions', description: 'Charismatic claimant preaching fabricated revelations to bend the faithful.' },
  { name: 'Famine', category: 'Plot Mechanics', section: 'Narrative', description: 'Widespread collapse of food stores driving populations to desperation and revolt.' },
  { name: 'Fatigue', category: 'Condition Registry', section: 'Status', description: 'Accumulated weariness eroding discipline, vigilance, and stamina.' },
  { name: 'Fearlessness', category: 'Character Drivers', section: 'Psychology', description: 'Complete absence of terror in the face of threat, pain, or intimidation.' },
  { name: 'Fever', category: 'Condition Registry', section: 'Status', description: 'Burning febrile symptom signaling systemic infection or plague.' },
  { name: 'ForbiddenApocrypha', category: 'Revelation Types', section: 'Epistemic', description: 'Banned scripture or chronicle contradicting orthodox doctrine.' },
  { name: 'GarrisonReinforcement', category: 'Power Structures', section: 'Factions', description: 'Fresh troops arriving to bolster a stronghold or patrol network.' },
  { name: 'HourglassEmptying', category: 'Temporal Elements', section: 'Temporal', description: 'Visible dwindling of remaining time before a deadline strikes.' },
  { name: 'Inconsistency', category: 'Revelation Types', section: 'Epistemic', description: 'Contradiction in alibi, ledger, or testimony that awakens suspicion.' },
  { name: 'Inquisition', category: 'Power Structures', section: 'Factions', description: 'Systematic tribunal hunting heresy, treason, and clandestine cells.' },
  { name: 'Insignia', category: 'Power Structures', section: 'Factions', description: 'Badge, seal, or heraldic mark conferring recognized rank and authority.' },
  { name: 'Insult', category: 'Relational Dynamics', section: 'Social', description: 'Pointed verbal or symbolic slight calculated to wound pride and provoke wrath.' },
  { name: 'IronResolve', category: 'Character Drivers', section: 'Psychology', description: 'Unyielding mental fortitude that resists coercion, pain, and interrogation.' },
  { name: 'IrrefutableProof', category: 'Revelation Types', section: 'Epistemic', description: 'Undeniable evidence that strips away all plausible deniability.' },
  { name: 'Joy', category: 'Character Drivers', section: 'Psychology', description: 'Radiant uplift of spirit that dissolves grief and restores vital warmth.' },
  { name: 'Ledger', category: 'Revelation Types', section: 'Epistemic', description: 'Written record of debts, bribes, shipments, or secret transactions.' },
  { name: 'Marriage', category: 'Relational Dynamics', section: 'Social', description: 'Formal dynastic or personal union binding two bloodlines or factions.' },
  { name: 'MartyrExecution', category: 'Plot Mechanics', section: 'Narrative', description: 'Killing of a revered figure whose death galvanizes mass rebellion.' },
  { name: 'Memento', category: 'Narrative Devices', section: 'Narrative', description: 'Personal keepsake anchoring memory and grief to someone lost.' },
  { name: 'MonstrousSize', category: 'Entity Archetype & Anatomy Stack & Individual Deviations', section: 'Entity', description: 'Towering physical mass that projects natural dread and dominance.' },
  { name: 'MortalPeril', category: 'Plot Mechanics', section: 'Narrative', description: 'Immediate life-or-death danger threatening a cherished ally or charge.' },
  { name: 'Murder', category: 'Plot Mechanics', section: 'Narrative', description: 'Unlawful premeditated killing that demands blood debt or justice.' },
  { name: 'Mutilation', category: 'Condition Registry', section: 'Status', description: 'Permanent maiming or disfigurement leaving an enduring grievance.' },
  { name: 'NearDeath', category: 'Condition Registry', section: 'Status', description: 'Brush with mortality at the threshold of death that strips away pretense.' },
  { name: 'Neglect', category: 'Relational Dynamics', section: 'Social', description: 'Sustained abandonment and disregard that erodes loyalty and trust.' },
  { name: 'Pain', category: 'Condition Registry', section: 'Status', description: 'Acute nociceptive trauma that sharpens rage or breaks concentration.' },
  { name: 'Panacea', category: 'Material Library', section: 'Material', description: 'Universal curative remedy capable of purging plague and lifting quarantine.' },
  { name: 'Pestilence', category: 'Plot Mechanics', section: 'Narrative', description: 'Virulent epidemic sweeping through settlements and forcing containment.' },
  { name: 'Plea', category: 'Relational Dynamics', section: 'Social', description: 'Earnest supplication begging mercy, aid, or clemency.' },
  { name: 'PoisonVial', category: 'Material Library', section: 'Material', description: 'Concealed vessel of lethal toxin prepared for covert assassination.' },
  { name: 'PrecedenceRoll', category: 'Power Structures', section: 'Factions', description: 'Formal protocol register establishing exact noble and institutional pecking order.' },
  { name: 'PublicExposure', category: 'Revelation Types', section: 'Epistemic', description: 'Open unveiling of a conspiracy before the public eye, neutralizing its secrecy.' },
  { name: 'Pyre', category: 'Plot Mechanics', section: 'Narrative', description: 'Ritual or punitive burning used to purge heresy or honor the fallen.' },
  { name: 'RedRain', category: 'Setting Atmosphere Elements', section: 'Location', description: 'Unnatural crimson precipitation interpreted as a portent of calamity.' },
  { name: 'Regicide', category: 'Plot Mechanics', section: 'Narrative', description: 'Slaying of a reigning monarch, shattering succession and realm stability.' },
  { name: 'ReliefColumn', category: 'Plot Mechanics', section: 'Narrative', description: 'Marching allied force arriving to break an encirclement or siege.' },
  { name: 'ScientificExplanation', category: 'Revelation Types', section: 'Epistemic', description: 'Rational naturalistic account that demystifies a supposed omen or portent.' },
  { name: 'SealedWax', category: 'Revelation Types', section: 'Epistemic', description: 'Unbroken signet impression authenticating provenance and confidentiality.' },
  { name: 'SecondMask', category: 'Narrative Devices', section: 'Narrative', description: 'Backup false identity or contingency alias prepared beneath a primary disguise.' },
  { name: 'SecretMeeting', category: 'Plot Mechanics', section: 'Narrative', description: 'Clandestine assembly where conspirators align plans and exchange oaths.' },
  { name: 'Sedation', category: 'Condition Registry', section: 'Status', description: 'Pharmacological or psychic dulling of agitation, mania, and obsession.' },
  { name: 'SelfIndulgence', category: 'Character Drivers', section: 'Psychology', description: 'Pursuit of personal pleasure and comfort at the expense of sworn duty.' },
  { name: 'Selfishness', category: 'Character Drivers', section: 'Psychology', description: 'Hoarding of safety and advantage above collective survival or sacrifice.' },
  { name: 'SelfPreservation', category: 'Character Drivers', section: 'Psychology', description: 'Primal instinct to survive and avoid lethal risk at all costs.' },
  { name: 'SharedBlood', category: 'Relational Dynamics', section: 'Social', description: 'Kinship or battlefield blood-bond cementing enduring loyalty.' },
  { name: 'ShowOfForce', category: 'Plot Mechanics', section: 'Narrative', description: 'Deliberate tactical display of overwhelming might to compel submission.' },
  { name: 'SilentLockpick', category: 'Narrative Devices', section: 'Narrative', description: 'Precision infiltration tool bypassing physical locks without acoustic trace.' },
  { name: 'Starvation', category: 'Condition Registry', section: 'Status', description: 'Severe caloric deprivation driving actors to desperate measures.' },
  { name: 'Suffering', category: 'Condition Registry', section: 'Status', description: 'Visible anguish and hardship that stirs compassion or hardens resolve.' },
  { name: 'SurroundingArmy', category: 'Plot Mechanics', section: 'Narrative', description: 'Encircling host cutting off supply lines and initiating a siege.' },
  { name: 'TaxSpike', category: 'Power Structures', section: 'Factions', description: 'Sudden punitive levy or tribute demand igniting popular unrest.' },
  { name: 'TollOfBell', category: 'Setting Atmosphere Elements', section: 'Location', description: 'Solemn knell marking the expiration of a deadline or passing of a soul.' },
  { name: 'TornDisguise', category: 'Revelation Types', section: 'Epistemic', description: 'Breached veil or costume exposing a hidden operative’s identity.' },
  { name: 'Trade', category: 'Power Structures', section: 'Factions', description: 'Mutually beneficial exchange of goods and treaties binding factions together.' },
  { name: 'Treachery', category: 'Relational Dynamics', section: 'Social', description: 'Perfidy and violation of sworn allegiance from within trusted ranks.' },
  { name: 'Treason', category: 'Power Structures', section: 'Factions', description: 'Betrayal of sovereign or state loyalty punishable as a capital crime.' },
  { name: 'Tunnel', category: 'Setting Atmosphere Elements', section: 'Location', description: 'Subterranean sap or hidden passage bypassing surface fortifications.' },
  { name: 'TwoHeadedCalf', category: 'Narrative Devices', section: 'Narrative', description: 'Teratological birth omen interpreted by folk and augurs as a dark portent.' },
  { name: 'UnbrokenTruth', category: 'Revelation Types', section: 'Epistemic', description: 'Verified, transparent honesty that calms paranoia and restores trust.' },
  { name: 'Uncertainty', category: 'Character Drivers', section: 'Psychology', description: 'Fog of unknown outcomes and hidden threats that feeds fear and hesitation.' },
  { name: 'UnconditionalPact', category: 'Relational Dynamics', section: 'Social', description: 'Irrevocable covenant without escape clauses that quells mutual suspicion.' },
  { name: 'UnmaskedLie', category: 'Revelation Types', section: 'Epistemic', description: 'Exposed fabrication that shatters trust and multiplies paranoia.' },
  { name: 'Vacuum', category: 'Power Structures', section: 'Factions', description: 'Unclaimed seat of power after a collapse, inviting ambitious claimants.' },
  { name: 'VaultBlueprint', category: 'Revelation Types', section: 'Epistemic', description: 'Architectural schematic revealing ward layouts and weak points for a heist.' },
  { name: 'Whisper', category: 'Revelation Types', section: 'Epistemic', description: 'Hushed rumor or covertly passed secret that seeds obsession and suspicion.' },

  // Missing Collision Engine Tags
  { name: 'Bleed', aliases: ['bleeding', 'hemorrhage'], category: 'Condition Registry', section: 'Status', description: 'Active vascular hemorrhage draining vitality each round until staunched.' },
  { name: 'Disease', aliases: ['diseased', 'pathogen'], category: 'Condition Registry', section: 'Status', description: 'Infectious biological pathogen degrading constitution and stamina.' },
  { name: 'Negative', aliases: ['negative-energy', 'entropic'], category: 'Weapon Offensive Traits', section: 'Offense', description: 'Entropic life-draining energy that withers living tissue and mends the undead.' },
  { name: 'Suffocation', aliases: ['asphyxiation', 'choking'], category: 'Condition Registry', section: 'Status', description: 'Deprivation of breathable medium causing rapid stamina and health collapse.' },
  { name: 'EMP', aliases: ['electromagnetic-pulse'], category: 'Weapon Offensive Traits', section: 'Offense', description: 'High-amplitude electromagnetic burst that overloads unshielded circuitry and cyberware.' },
  { name: 'Cyberware', aliases: ['cybernetic', 'augment'], category: 'Entity Archetype & Anatomy Stack & Individual Deviations', section: 'Entity', description: 'Integrated electromechanical neural or somatic augmentation.' },
  { name: 'Ion', aliases: ['ionic'], category: 'Weapon Offensive Traits', section: 'Offense', description: 'Charged particle stream tuned to strip energy shields and disrupt electronics.' },
  { name: 'Holy', aliases: ['sacred', 'consecrated'], category: 'Weapon Offensive Traits', section: 'Offense', description: 'Sanctified radiant force that sears fiends and the undead.' },
  { name: 'Shielded', aliases: ['energy-shield', 'warded'], category: 'Defensive Mitigation Traits', section: 'Defense', description: 'Protected by an active energy barrier or abjuration ward.' },
];

const CURATED_OPPOSITES: Record<string, string[]> = {
  pride: ['humility', 'shame'],
  humility: ['pride', 'arrogance'],
  guilt: ['innocence', 'righteousness'],
  innocence: ['guilt', 'corruption'],
  hope: ['despair', 'dread'],
  despair: ['hope', 'elation'],
  fear: ['bravery', 'fearlessness'],
  bravery: ['cowardice', 'fear'],
  cowardice: ['bravery', 'fearlessness'],
  rage: ['serenity', 'patience'],
  serenity: ['rage', 'turmoil'],
  grief: ['joy', 'elation'],
  joy: ['grief', 'melancholy'],
  love: ['hate', 'loathing'],
  hate: ['love', 'compassion'],
  compassion: ['cruelty', 'callousness'],
  cruelty: ['compassion', 'kindness'],
  loyalty: ['betrayal', 'treachery'],
  betrayal: ['loyalty', 'trust'],
  trust: ['suspicion', 'paranoia'],
  suspicion: ['trust', 'certainty'],
  order: ['chaos', 'anarchy'],
  chaos: ['order', 'equilibrium'],
  truth: ['lie', 'deception'],
  lie: ['truth', 'integrity'],
  faith: ['doubt', 'skepticism'],
  doubt: ['faith', 'certainty'],
  redemption: ['damnation', 'corruption'],
  damnation: ['redemption', 'salvation'],
  freedom: ['tyranny', 'submission'],
  tyranny: ['freedom', 'liberation'],
  war: ['peace', 'reconciliation'],
  peace: ['war', 'conflict'],
  life: ['death', 'decay'],
  death: ['life', 'vitality'],
  light: ['darkness', 'shadow'],
  darkness: ['light', 'radiance'],
  fire: ['cryogenic', 'insulated'],
  cryogenic: ['fire', 'thermal'],
  thermal: ['cryogenic', 'insulated'],
  electrical: ['grounding', 'faraday-shielded'],
  necrotic: ['regenerative', 'holy'],
  radiant: ['shadow', 'necrotic'],
};

const TEMPLATE_MARKERS = [
  'Tactical offensive vector: specifies weapon geometry, damage profile, or attack form.',
  'Defensive mitigation trait: governs armor rating, deflection, soak, or evasion stance.',
  'Physical composition: determines structural durability, density, and thermal conductivity.',
  'Active status / condition: reflects state of preservation, impairment, or active buff/debuff.',
  'Psychological driver: guides entity motivation, impulse, and decision prioritization.',
  'Environmental context: defines spatial mood, topography, and sensory atmosphere.',
  'Hierarchical authority: represents governance, sovereign mandate, and institutional rank.',
  'Literary construct: structural storytelling mechanism, perspective, or framing device.',
  'Interpersonal vector: dictates interpersonal friction, loyalty, and social bonds.',
  'Causal catalyst: drives scene transitions, plot escalations, and world events.',
  'Epistemic vector: governs how hidden truths, secrets, and discoveries surface.',
  'Chronological marker: anchors pacing, cyclical eras, and countdown pressure.',
  'Philosophical axis: frames ethical dilemmas, ideological clashes, and thematic resonance.',
  'Biological / ontological trait: defines anatomy, ancestry, or physiological baseline.',
];

export function isGenericTemplateDescription(desc: string): boolean {
  if (!desc) return true;
  return TEMPLATE_MARKERS.some((m) => desc.includes(m));
}

export function synthesizeRichDescription(
  name: string,
  category: string,
  section: string,
  existingDesc: string,
): string {
  if (existingDesc && !isGenericTemplateDescription(existingDesc)) {
    return existingDesc;
  }

  const h = deterministicHash(name.toLowerCase());
  const humanName = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  const cat = category.toLowerCase();
  const sec = section.toLowerCase();

  if (cat.includes('driver') || sec === 'psychology') {
    const nuances = [
      `Internal psychological drive of ${humanName.toLowerCase()} that shapes character priorities, stress thresholds, and GOAP goal selection under pressure.`,
      `Deep-seated motivational force of ${humanName.toLowerCase()} governing how an actor weighs risk, attachment, and moral compromise.`,
      `Cognitive and emotional impulse of ${humanName.toLowerCase()} that builds RSP concentration over time and erupts when catalyzed by scene friction.`,
    ];
    return pickFrom(nuances, h);
  }
  if (cat.includes('relational') || sec === 'social') {
    const nuances = [
      `Interpersonal bond or friction vector of ${humanName.toLowerCase()} that reshapes trust, alliance stability, and social leverage between actors.`,
      `Dyadic social dynamic of ${humanName.toLowerCase()} governing how obligations, rivalries, and shared history influence dialogue and faction standing.`,
    ];
    return pickFrom(nuances, h);
  }
  if (cat.includes('plot')) {
    return `Dramaturgical plot engine of ${humanName.toLowerCase()} that escalates stakes, reorganizes actor goals, and propels scene-to-scene causality.`;
  }
  if (cat.includes('revelation') || sec === 'epistemic') {
    return `Epistemic disclosure mechanism of ${humanName.toLowerCase()} governing how concealed facts, rumors, or proofs cross between character knowledge lenses.`;
  }
  if (cat.includes('power') || sec === 'factions') {
    return `Institutional and political structure of ${humanName.toLowerCase()} defining sovereignty, command legitimacy, and systemic pressure across factions.`;
  }
  if (cat.includes('temporal') || sec === 'temporal') {
    return `Chronological and pacing marker of ${humanName.toLowerCase()} that modulates urgency, cycle transitions, and deadline pressure in the simulation.`;
  }
  if (cat.includes('moral') || sec === 'themes') {
    return `Thematic polarity of ${humanName.toLowerCase()} anchoring ethical dilemmas, value collisions, and narrative equilibrium stress.`;
  }
  if (cat.includes('atmosphere') || sec === 'location') {
    return `Spatial and atmospheric locus of ${humanName.toLowerCase()} shaping environmental mood, traversal friction, and ambient RSP traces.`;
  }
  if (cat.includes('device') || sec === 'narrative') {
    return `Structural narrative device of ${humanName.toLowerCase()} guiding dramatic framing, expectation subversion, and story-arc beat selection.`;
  }
  if (sec === 'offense' || cat.includes('offensive')) {
    return `Offensive combat trait (${humanName}) defining delivery geometry, armor interaction, and vital trauma profile on impact.`;
  }
  if (sec === 'defense' || cat.includes('mitigation')) {
    return `Defensive mitigation trait (${humanName}) governing damage absorption, deflection, and resistance against matching offensive vectors.`;
  }
  if (sec === 'status' || cat.includes('condition')) {
    return `Active status condition (${humanName}) imposing ongoing physiological, mental, or tactical modifiers until cleansed or expired.`;
  }
  if (sec === 'material' || cat.includes('material')) {
    return `Material composition (${humanName}) specifying structural density, conductivity, hardness, and elemental reactivity.`;
  }
  if (sec === 'entity' || cat.includes('entity') || cat.includes('ancestr') || cat.includes('class')) {
    return `Ontological entity trait (${humanName}) defining baseline anatomy, sensory acuity, metabolic rules, and role capabilities.`;
  }

  return `${humanName} (${category}): canonical systemic tag governing deterministic simulation interactions and narrative context.`;
}

const DOMAIN_POOLS: Record<RSPDomain, readonly string[]> = {
  CharacterDriver: ['pride', 'guilt', 'obsession', 'ambition', 'desperation', 'curiosity', 'hope', 'fear', 'rage', 'grief', 'duty', 'compassion'],
  RelationalDynamic: ['betrayal', 'loyalty', 'sacrifice', 'alliance', 'rivalry', 'trust', 'suspicion', 'forgiveness', 'vengeance'],
  PlotMechanic: ['secret', 'conspiracy', 'prophecy', 'siege', 'rebellion', 'heist', 'quarantine', 'rescue', 'trial'],
  RevelationType: ['confession', 'unmasking', 'evidence', 'rumor', 'omen', 'clue', 'whisper', 'witness'],
  PowerStructure: ['crown', 'heresy', 'hierarchy', 'tyranny', 'sanctuary', 'inquisition', 'throne', 'rebellion'],
  TemporalElement: ['deadline', 'eclipse', 'countdown', 'dawn', 'doom', 'epoch'],
  MoralTension: ['redemption', 'corruption', 'honor', 'dishonor', 'mercy', 'justice', 'salvation'],
  SettingAtmosphere: ['isolation', 'catacombs', 'sanctuary', 'darkness', 'graveyard', 'frontier'],
  NarrativeDevice: ['chekhovsgun', 'foreshadowing', 'interrogation', 'mockery', 'memento'],
};

const SENSORY_BY_DOMAIN: Record<RSPDomain, readonly [string, string, string][]> = {
  CharacterDriver: [
    ['tightened jaw and measured breath', 'eyes fixed on the horizon', 'tremor held beneath composed posture'],
    ['pulse audible in the temple', 'white-knuckled grip', 'sudden stillness before decisive motion'],
    ['lowered voice carrying iron weight', 'unblinking focus', 'shoulders squared against unseen pressure'],
  ],
  RelationalDynamic: [
    ['shared glance heavy with unspoken history', 'guarded posture across the table', 'subtle shift in standing distance'],
    ['voice softening only for one listener', 'hand resting near a hilt during pleasantries', 'tense silence between words'],
  ],
  PlotMechanic: [
    ['distant bells echoing across the ward', 'runners moving between Torchlit posts', 'sealed dispatches changing hands'],
    ['maps weighted down with iron daggers', 'boots gathering in the courtyard', 'hushed urgency in the corridor'],
  ],
  RevelationType: [
    ['broken wax seal beside a lamp', 'ink still damp on torn parchment', 'breath catching as the piece fits'],
    ['whispered name that stops the room', 'shadow falling across the ledger', 'eyes widening in sudden recognition'],
  ],
  PowerStructure: [
    ['heraldic banners stiff in the wind', 'iron-shod staves striking marble in unison', 'seals of office displayed at the dais'],
    ['petitioners kneeling below the steps', 'armed bailiffs flanking the chamber doors', 'parchment decrees nailed to the timber'],
  ],
  TemporalElement: [
    ['sand slipping through the narrow neck of the glass', 'lengthening shadows across the dial', 'watch-horn sounding the turn of the hour'],
    ['frost riming the stone sill', 'ash settling over old inscriptions', 'first pale light cresting the ridge'],
  ],
  MoralTension: [
    ['scales balanced on a blade edge', 'hands stained yet held open', 'quiet weighing of oath against mercy'],
    ['ash and incense mingled in the air', 'gaze torn between duty and kinship', 'heavy silence after the verdict'],
  ],
  SettingAtmosphere: [
    ['cold draft carrying old stone and iron', 'torchlight guttering against damp masonry', 'distant drip of water in unseen vaults'],
    ['wind combing through dry grass and cairns', 'lanturn glow swallowed by creeping mist', 'creak of timber under shifting weight'],
  ],
  NarrativeDevice: [
    ['detail lingered on a beat too long', 'motif returning in a darker key', 'object resting in plain sight on the mantel'],
    ['mirror catching a second silhouette', 'echo of an earlier promise', 'quiet pause before the curtain shifts'],
  ],
};

export function buildStoryTagSpec(params: {
  key: string;
  name: string;
  category: string;
  section: string;
  subCategory?: string;
  color?: string;
  description: string;
  aliases?: string[];
  ruleset?: 'universal' | 'fantasy' | 'scifi' | 'custom';
  existingRsp?: {
    family: RSPElemenalFamily;
    volatility: number;
    binding: number;
    valence: number;
    polarity: RSPPolarity;
    activationEnergy: number;
    catalysts?: string[];
    inhibitors?: string[];
    counterparts?: string[];
    sensory: string[];
  };
}): StoryTagSpec {
  const key = normalizeTagRef(params.key || params.name);
  const h = deterministicHash(key);
  const domain = inferRSPDomain(params.section, params.category);

  const families: readonly RSPElemenalFamily[] = [
    'DenseMineral',
    'Volatile',
    'Solvent',
    'Binder',
    'Biotic',
    'Radiation',
  ];
  const polarities: readonly RSPPolarity[] = ['+', '-', '0', '+/-'];
  const beatRoles: readonly StoryArcBeatRole[] = [
    'setup',
    'escalation',
    'crisis',
    'climax',
    'resolution',
    'afterglow',
  ];

  const family = params.existingRsp?.family ?? pickFrom(families, h, 1);
  const volatility = params.existingRsp?.volatility ?? Number((0.08 + (h % 75) / 100).toFixed(2));
  const binding =
    params.existingRsp?.binding ?? Number((0.25 + ((h >>> 4) % 70) / 100).toFixed(2));
  const valence = params.existingRsp?.valence ?? 1 + ((h >>> 8) % 6);
  const polarity = params.existingRsp?.polarity ?? pickFrom(polarities, h, 2);
  const activationEnergy =
    params.existingRsp?.activationEnergy ?? Number((0.15 + ((h >>> 12) % 70) / 100).toFixed(2));

  const pool = DOMAIN_POOLS[domain].filter((t) => t !== key);
  const defaultCatalysts = [pickFrom(pool, h, 0), pickFrom(pool, h, 3)].filter(Boolean);
  const defaultInhibitors = [pickFrom(pool, h, 5)].filter(Boolean);
  const curatedOpp = (CURATED_OPPOSITES[key] || []).filter((t) => t !== key);
  const defaultCounterparts =
    curatedOpp.length > 0 ? curatedOpp : [pickFrom(pool, h, 7)].filter(Boolean);

  const catalysts = (params.existingRsp?.catalysts ?? defaultCatalysts).map(normalizeTagRef);
  const inhibitors = (params.existingRsp?.inhibitors ?? defaultInhibitors).map(normalizeTagRef);
  const counterparts = (params.existingRsp?.counterparts ?? defaultCounterparts).map(
    normalizeTagRef,
  );

  const sensoryTuple = pickFrom(SENSORY_BY_DOMAIN[domain], h);
  const sensory =
    params.existingRsp?.sensory && params.existingRsp.sensory.length > 0
      ? params.existingRsp.sensory
      : [...sensoryTuple];

  const beatRole = pickFrom(beatRoles, h, 4);
  const pressureRate = Number(
    Math.min(0.95, Math.max(0.1, volatility * 0.6 + (1 - activationEnergy) * 0.4)).toFixed(2),
  );

  return {
    key,
    name: params.name,
    family: 'story',
    domain,
    category: params.category,
    section: params.section,
    subCategory: params.subCategory ?? params.category,
    color: params.color,
    description: synthesizeRichDescription(
      params.name,
      params.category,
      params.section,
      params.description,
    ),
    relations: {
      aliases: params.aliases ?? [],
      conflicts: counterparts.slice(0, 1),
      requires: [],
      implies: [],
      opposes: counterparts,
      amplifies: catalysts.slice(0, 2),
    },
    rsp: {
      family,
      volatility,
      binding,
      valence,
      polarity,
      activationEnergy,
      catalysts,
      inhibitors,
      counterparts,
      sensory,
    },
    arc: {
      beatRole,
      pressureRate,
      ignites: catalysts.slice(0, 2),
    },
    provenance: {
      tier: params.existingRsp ? 'verified' : 'functional',
      source: params.existingRsp ? 'human' : 'recipe',
      ruleset: params.ruleset ?? 'universal',
    },
  };
}

export function buildLogicTagSpec(params: {
  key: string;
  name: string;
  category: string;
  section: string;
  subCategory?: string;
  color?: string;
  description: string;
  aliases?: string[];
  conflicts?: string[];
  requires?: string[];
  ruleset?: 'universal' | 'fantasy' | 'scifi' | 'custom';
  behaviorLoreScript?: string;
  aiModifiers?: Record<string, number>;
}): LogicTagSpec {
  const key = normalizeTagRef(params.key || params.name);
  const h = deterministicHash(key);
  const sec = params.section.toLowerCase();
  const cat = params.category.toLowerCase();

  let role: LogicRole = 'operation';
  if (sec === 'offense' || cat.includes('offensive')) role = 'damage';
  else if (sec === 'defense' || cat.includes('mitigation')) role = 'mitigation';
  else if (sec === 'status' || cat.includes('condition')) role = 'condition';
  else if (sec === 'action') role = 'stance';
  else if (sec === 'verbs') role = 'verb';
  else if (sec === 'control') role = 'control';

  const damageClasses = [
    'kinetic',
    'piercing',
    'slashing',
    'bludgeoning',
    'thermal',
    'cryogenic',
    'electrical',
    'necrotic',
    'radiant',
    'sonic',
    'systemic',
  ] as const;
  const mitigationTags = [
    'reinforced',
    'ablative',
    'dampening',
    'insulated',
    'grounding',
    'filtering',
    'hardness',
    'shielded',
  ] as const;
  const conditionTags = [
    'bleed',
    'burning',
    'staggered',
    'suppressed',
    'fatigued',
    'disrupted',
    'pinned',
  ] as const;

  const damageClass = role === 'damage' ? pickFrom(damageClasses, h) : undefined;
  const mitigatedBy = role === 'damage' ? [pickFrom(mitigationTags, h, 1)] : [];
  const vulnerableTo = role === 'mitigation' ? [pickFrom(damageClasses, h, 2)] : [];
  const appliesConditions =
    role === 'damage'
      ? [{ tag: pickFrom(conditionTags, h, 3), durationRounds: 1 + (h % 3) }]
      : [];

  const vital =
    role === 'condition'
      ? {
          vital: pickFrom(['health', 'stress', 'energy'] as const, h),
          perRound: h % 2 === 0 ? -(1 + (h % 4)) : 1 + (h % 3),
        }
      : undefined;

  const opposes = (
    CURATED_OPPOSITES[key] || (role === 'damage' ? mitigatedBy : vulnerableTo)
  ).map(normalizeTagRef);

  const defaultLoreScript =
    params.behaviorLoreScript ??
    (role === 'damage'
      ? `?[%distance% <= 2] -> [@ACT:attack_melee += 20]`
      : role === 'mitigation'
        ? `?[%health% < 0.5] -> [@ACT:seek_healing += 20, @ACT:flee += 15]`
        : role === 'condition'
          ? `?[%health% < 0.4] -> [@ACT:seek_healing += 25]`
          : `?[%threat% > 3] -> [@ACT:attack_ranged += 15]`);

  const slug = key.replace(/[^a-z0-9]+/g, '_');

  return {
    key,
    name: params.name,
    family: 'logic',
    category: params.category,
    section: params.section,
    subCategory: params.subCategory ?? params.category,
    color: params.color,
    description: synthesizeRichDescription(
      params.name,
      params.category,
      params.section,
      params.description,
    ),
    relations: {
      aliases: params.aliases ?? [],
      conflicts: (params.conflicts ?? opposes.slice(0, 1)).map(normalizeTagRef),
      requires: (params.requires ?? []).map(normalizeTagRef),
      implies: damageClass && damageClass !== key ? [damageClass] : [],
      opposes,
      amplifies: [],
    },
    logic: {
      role,
      damageClass,
      mitigatedBy,
      vulnerableTo,
      appliesConditions,
      vital,
      collision:
        role === 'damage' && mitigatedBy.length > 0
          ? [
              {
                id: `vocab-${slug}-mitigated`,
                sourceTag: key,
                targetTag: mitigatedBy[0],
                effect: 'multiply_delta',
                params: { multiplier: 0.75 },
                description: `#${params.name} is partially mitigated by #${mitigatedBy[0]} (75% effect).`,
              },
            ]
          : [],
      behavior: {
        loreScript: defaultLoreScript,
        aiModifiers: params.aiModifiers ?? {},
      },
      goap: {
        goalLabel: `Employ ${params.name} (${role})`,
        actionLabel: `Execute ${params.name}`,
        primitive: role === 'stance' || role === 'mitigation' ? 'UseSmartObject' : 'AnimateAct',
        preconditions: [`ready_${slug}`],
        effects: [`applied_${slug}`],
        cost: 1,
        vttBark: `"Deploying ${params.name}!"`,
        loreScriptVerb: `applies_${slug}_to`,
        narrativeBeat: `brings ${params.name.toLowerCase()} to bear in the exchange`,
      },
    },
    provenance: {
      tier: params.behaviorLoreScript ? 'verified' : 'functional',
      source: params.behaviorLoreScript ? 'human' : 'recipe',
      ruleset: params.ruleset ?? 'universal',
    },
  };
}

export function buildWorldTagSpec(params: {
  key: string;
  name: string;
  category: string;
  section: string;
  subCategory?: string;
  color?: string;
  description: string;
  aliases?: string[];
  conflicts?: string[];
  requires?: string[];
  statModifiers?: Array<{ stat: string; operation: 'add' | 'multiply' | 'set'; value: number }>;
  ruleset?: 'universal' | 'fantasy' | 'scifi' | 'custom';
}): WorldTagSpec {
  const key = normalizeTagRef(params.key || params.name);
  const h = deterministicHash(key);
  const sec = params.section.toLowerCase();
  const cat = params.category.toLowerCase();

  let channel: SensoryChannel = 'optical';
  let minAcuity = 2;

  if (
    cat.includes('arcana') ||
    cat.includes('magic') ||
    key.includes('arcane') ||
    key.includes('runic') ||
    key.includes('mana')
  ) {
    channel = 'arcane';
    minAcuity = 3;
  } else if (key.includes('psionic') || key.includes('telepath') || key.includes('mind')) {
    channel = 'psionic';
    minAcuity = 3;
  } else if (
    key.includes('cyber') ||
    key.includes('circuit') ||
    key.includes('emp') ||
    key.startsWith('sns-emit-em')
  ) {
    channel = 'electromagnetic';
    minAcuity = 3;
  } else if (
    key.includes('thermal') ||
    key.includes('fire') ||
    key.includes('cryo') ||
    key.includes('heat')
  ) {
    channel = 'thermal';
    minAcuity = 2;
  } else if (key.includes('sonic') || key.includes('acoustic') || key.includes('echo')) {
    channel = 'acoustic';
    minAcuity = 2;
  } else if (
    key.includes('toxin') ||
    key.includes('scent') ||
    key.includes('alchem') ||
    key.includes('venom')
  ) {
    channel = 'chemosensory';
    minAcuity = 2;
  }

  const properties: Record<string, number | string | boolean> = {
    densityTier: 1 + (h % 5),
    conductive: sec === 'material' ? h % 3 === 0 : false,
    tangible: sec !== 'physics',
  };

  return {
    key,
    name: params.name,
    family: 'world',
    category: params.category,
    section: params.section,
    subCategory: params.subCategory ?? params.category,
    color: params.color,
    description: synthesizeRichDescription(
      params.name,
      params.category,
      params.section,
      params.description,
    ),
    relations: {
      aliases: params.aliases ?? [],
      conflicts: (params.conflicts ?? (CURATED_OPPOSITES[key] || []).slice(0, 1)).map(
        normalizeTagRef,
      ),
      requires: (params.requires ?? []).map(normalizeTagRef),
      implies: [],
      opposes: (CURATED_OPPOSITES[key] || []).map(normalizeTagRef),
      amplifies: [],
    },
    world: {
      properties,
      statModifiers:
        params.statModifiers && params.statModifiers.length > 0
          ? params.statModifiers
          : [
              {
                stat: sec === 'material' ? 'hardness' : 'presence',
                operation: 'add',
                value: 1 + (h % 5),
              },
            ],
      perception: {
        channel,
        minAcuity,
        emissionSignature: `${channel}:${key}`,
      },
    },
    provenance: {
      tier: 'functional',
      source: 'recipe',
      ruleset: params.ruleset ?? 'universal',
    },
  };
}

export function synthesizeTagSpecForCatalogEntry(params: {
  name: string;
  category: string;
  section: string;
  subCategory?: string;
  color?: string;
  description: string;
  aliases?: string[];
  conflicts?: string[];
  requires?: string[];
  ruleset?: 'universal' | 'fantasy' | 'scifi' | 'custom';
}): TagSpec {
  const key = normalizeTagRef(params.name);
  const fullParams = { ...params, key };
  const family = inferTagFamily(params.section, params.category);
  if (family === 'story') {
    return buildStoryTagSpec(fullParams);
  }
  if (family === 'logic') {
    return buildLogicTagSpec(fullParams);
  }
  return buildWorldTagSpec(fullParams);
}
