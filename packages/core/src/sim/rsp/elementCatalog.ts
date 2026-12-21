// @target: /packages/core/src/sim/rsp/elementCatalog.ts [new file] | @lang: typescript | @theory: Mendeleevian Taxonomy, Dramaturgical Structuralism, Multi-Variable Equilibrium
// @intent: Master element catalog of the Resonance State Protocol across all 9 narrative domains, defining physical properties, activation energies, catalysts, and sensory descriptors.

import { RSPDomain, RSPElemenalFamily, RSPElementDef, RSPPolarity } from './types';

interface RawElementSeed {
  tag: string;
  name: string;
  domain: RSPDomain;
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
}

const SEED_ELEMENTS: RawElementSeed[] = [
  // ── 1. CHARACTER DRIVERS (INTERNAL FORCES) ──────────────────────────────────
  {
    tag: '#Pride',
    name: 'Pride',
    domain: 'CharacterDriver',
    family: 'DenseMineral',
    volatility: 0.05,
    binding: 0.85,
    valence: 2,
    polarity: '+',
    activationEnergy: 0.75,
    catalysts: ['#Disgrace', '#Indignity', '#Mockery'],
    inhibitors: ['#Humility', '#Awe', '#Reverence'],
    counterparts: ['#Shame', '#Humility', '#SelfLoathing'],
    sensory: ['rigid spine', 'chin tilted upward', 'unbroken gaze', 'stiffened jaw'],
  },
  {
    tag: '#Guilt',
    name: 'Guilt',
    domain: 'CharacterDriver',
    family: 'Solvent',
    volatility: 0.08,
    binding: 0.9,
    valence: 4,
    polarity: '-',
    activationEnergy: 0.6,
    catalysts: ['#Evidence', '#Witness', '#Accusation', '#Memory'],
    inhibitors: ['#Denial', '#Arrogance', '#Absolution'],
    counterparts: ['#Righteousness', '#Innocence', '#Denial'],
    sensory: ['heavy slump of shoulders', 'eyes fixed downward', 'shallow breathing', 'hollow throat'],
  },
  {
    tag: '#Obsession',
    name: 'Obsession',
    domain: 'CharacterDriver',
    family: 'Biotic',
    volatility: 0.03,
    binding: 0.95,
    valence: 1,
    polarity: '+/-',
    activationEnergy: 0.4,
    catalysts: ['#Clue', '#Whisper', '#Secret', '#Fascination'],
    inhibitors: ['#Exhaustion', '#Apathy', '#Sedation'],
    counterparts: ['#Indifference', '#Contentment'],
    sensory: ['fevered pupils', 'restless pacing', 'trembling fingers', 'muttered repetition'],
  },
  {
    tag: '#Ambition',
    name: 'Ambition',
    domain: 'CharacterDriver',
    family: 'Volatile',
    volatility: 0.12,
    binding: 0.75,
    valence: 5,
    polarity: '+',
    activationEnergy: 0.5,
    catalysts: ['#Throne', '#Crown', '#Vacuum', '#Rivalry'],
    inhibitors: ['#Contentment', '#Fatalism'],
    counterparts: ['#Asceticism', '#Contentment', '#Apathy'],
    sensory: ['quickening stride', 'calculating sweep of the room', 'tight predatory smile'],
  },
  {
    tag: '#Desperation',
    name: 'Desperation',
    domain: 'CharacterDriver',
    family: 'Volatile',
    volatility: 0.35,
    binding: 0.4,
    valence: 8,
    polarity: '-',
    activationEnergy: 0.15,
    catalysts: ['#Deadline', '#Countdown', '#Siege', '#Starvation'],
    inhibitors: ['#Comfort', '#Sanctuary', '#Assurance'],
    counterparts: ['#Serenity', '#Equilibrium'],
    sensory: ['sweat-beaded forehead', 'erratic voice cracks', 'white-knuckle grip', 'darting eyes'],
  },
  {
    tag: '#Curiosity',
    name: 'Curiosity',
    domain: 'CharacterDriver',
    family: 'Radiation',
    volatility: 0.15,
    binding: 0.5,
    valence: 3,
    polarity: '+',
    activationEnergy: 0.3,
    catalysts: ['#Secret', '#Anomaly', '#Door', '#Cipher'],
    inhibitors: ['#Dread', '#Dogma', '#Caution'],
    counterparts: ['#Apathy', '#Dogma'],
    sensory: ['tilted head', 'drawn breath', 'fingers brushing forbidden script'],
  },
  {
    tag: '#Fear',
    name: 'Fear',
    domain: 'CharacterDriver',
    family: 'Volatile',
    volatility: 0.4,
    binding: 0.55,
    valence: 6,
    polarity: '-',
    activationEnergy: 0.2,
    catalysts: ['#Threat', '#Darkness', '#Monstrosity', '#Uncertainty'],
    inhibitors: ['#Bravery', '#Duty', '#Oath', '#Rage'],
    counterparts: ['#Bravery', '#Certainty', '#Stoicism'],
    sensory: ['cold skin', 'rapid heartbeat', 'dry mouth', 'flinching posture'],
  },
  {
    tag: '#Duty',
    name: 'Duty',
    domain: 'CharacterDriver',
    family: 'Binder',
    volatility: 0.04,
    binding: 0.95,
    valence: 3,
    polarity: '0',
    activationEnergy: 0.45,
    catalysts: ['#Command', '#Oath', '#Signal', '#Crisis'],
    inhibitors: ['#Rebellion', '#Fatigue', '#Cynicism'],
    counterparts: ['#Recklessness', '#Treason', '#SelfIndulgence'],
    sensory: ['measured cadence', 'hands resting on iron', 'stoic unblinking silence'],
  },
  {
    tag: '#Rage',
    name: 'Rage',
    domain: 'CharacterDriver',
    family: 'Volatile',
    volatility: 0.45,
    binding: 0.3,
    valence: 4,
    polarity: '+',
    activationEnergy: 0.25,
    catalysts: ['#Insult', '#Betrayal', '#Pain', '#Desecration'],
    inhibitors: ['#Patience', '#Serenity', '#Exhaustion'],
    counterparts: ['#Serenity', '#Patience', '#Compassion'],
    sensory: ['flushed neck', 'clenched fists', 'grinding teeth', 'bared teeth'],
  },
  {
    tag: '#Grief',
    name: 'Grief',
    domain: 'CharacterDriver',
    family: 'DenseMineral',
    volatility: 0.06,
    binding: 0.92,
    valence: 2,
    polarity: '-',
    activationEnergy: 0.35,
    catalysts: ['#Memento', '#Graveyard', '#Silence', '#Anniversary'],
    inhibitors: ['#Hope', '#Distraction', '#Shock'],
    counterparts: ['#Elation', '#Joy'],
    sensory: ['chest constriction', 'staring into embers', 'quiet leaden silence'],
  },
  {
    tag: '#Hope',
    name: 'Hope',
    domain: 'CharacterDriver',
    family: 'Radiation',
    volatility: 0.18,
    binding: 0.7,
    valence: 4,
    polarity: '+',
    activationEnergy: 0.4,
    catalysts: ['#Dawn', '#Signal', '#Child', '#Promise'],
    inhibitors: ['#Cynicism', '#Despair', '#Doom'],
    counterparts: ['#Despair', '#Nihilism', '#Fatalism'],
    sensory: ['lifted brow', 'slackening of facial tension', 'kindled fire in the eyes'],
  },
  {
    tag: '#Paranoia',
    name: 'Paranoia',
    domain: 'CharacterDriver',
    family: 'Solvent',
    volatility: 0.07,
    binding: 0.88,
    valence: 6,
    polarity: '-',
    activationEnergy: 0.3,
    catalysts: ['#Whisper', '#Shadow', '#UnmaskedLie', '#Poison'],
    inhibitors: ['#Certainty', '#UnbrokenTruth', '#Sanctuary'],
    counterparts: ['#Trust', '#Credulity'],
    sensory: ['checking door bolts', 'scrutinizing shadows', 'whispered questions', 'startled recoil'],
  },
  {
    tag: '#Compassion',
    name: 'Compassion',
    domain: 'CharacterDriver',
    family: 'Binder',
    volatility: 0.15,
    binding: 0.8,
    valence: 5,
    polarity: '+',
    activationEnergy: 0.35,
    catalysts: ['#Wound', '#Child', '#Plea', '#Suffering'],
    inhibitors: ['#Cruelty', '#Misanthropy', '#Vengeance'],
    counterparts: ['#Cruelty', '#Callousness'],
    sensory: ['outstretched open palm', 'softening cadence', 'kneeling to eye level'],
  },
  {
    tag: '#Devotion',
    name: 'Devotion',
    domain: 'CharacterDriver',
    family: 'Binder',
    volatility: 0.05,
    binding: 0.98,
    valence: 1,
    polarity: '+',
    activationEnergy: 0.55,
    catalysts: ['#Relic', '#Shrine', '#Beloved', '#Sacrifice'],
    inhibitors: ['#Betrayal', '#Apostasy'],
    counterparts: ['#Blasphemy', '#Cynicism', '#Treason'],
    sensory: ['reverent touch', 'bowed forehead', 'unwavering defensive stance'],
  },

  // ── 2. RELATIONAL DYNAMICS (BETWEEN CHARACTERS) ─────────────────────────────
  {
    tag: '#Betrayal',
    name: 'Betrayal',
    domain: 'RelationalDynamic',
    family: 'Solvent',
    volatility: 0.05,
    binding: 0.96,
    valence: 3,
    polarity: '-',
    activationEnergy: 0.65,
    catalysts: ['#Temptation', '#Blackmail', '#Ambition', '#Desperation'],
    inhibitors: ['#Loyalty', '#Devotion', '#Sacrifice'],
    counterparts: ['#Loyalty', '#Alliance', '#Trust'],
    sensory: ['averted glance', 'knife drawn in shadow', 'shattered seal', 'chilled room'],
  },
  {
    tag: '#Loyalty',
    name: 'Loyalty',
    domain: 'RelationalDynamic',
    family: 'Binder',
    volatility: 0.04,
    binding: 0.94,
    valence: 3,
    polarity: '+',
    activationEnergy: 0.4,
    catalysts: ['#SharedBlood', '#Trial', '#Sacrifice', '#Rescue'],
    inhibitors: ['#Suspicion', '#Neglect', '#Dishonor'],
    counterparts: ['#Betrayal', '#Treachery'],
    sensory: ['shield raised over companion', 'unprompted assent', 'steady back-to-back stance'],
  },
  {
    tag: '#Suspicion',
    name: 'Suspicion',
    domain: 'RelationalDynamic',
    family: 'Solvent',
    volatility: 0.1,
    binding: 0.82,
    valence: 4,
    polarity: '-',
    activationEnergy: 0.3,
    catalysts: ['#Secret', '#Inconsistency', '#Rumor', '#Gold'],
    inhibitors: ['#Transparency', '#Sacrifice', '#UnconditionalPact'],
    counterparts: ['#Trust', '#Faith'],
    sensory: ['lingering scrutiny', 'measured distance', 'guarded answers', 'hand on hilt'],
  },
  {
    tag: '#Sacrifice',
    name: 'Sacrifice',
    domain: 'RelationalDynamic',
    family: 'Radiation',
    volatility: 0.02,
    binding: 0.99,
    valence: 2,
    polarity: '+',
    activationEnergy: 0.8,
    catalysts: ['#MortalPeril', '#Beloved', '#Obligation', '#Endgame'],
    inhibitors: ['#SelfPreservation', '#Cowardice', '#Greed'],
    counterparts: ['#Selfishness', '#Exploitation'],
    sensory: ['stepping forward into fire', 'parting gift offered with bleeding hands', 'resigned serene smile'],
  },
  {
    tag: '#Vengeance',
    name: 'Vengeance',
    domain: 'RelationalDynamic',
    family: 'DenseMineral',
    volatility: 0.02,
    binding: 0.95,
    valence: 2,
    polarity: '-',
    activationEnergy: 0.5,
    catalysts: ['#Murder', '#Dishonor', '#Mutilation', '#Desecration'],
    inhibitors: ['#Forgiveness', '#Mercy', '#Amnesty'],
    counterparts: ['#Forgiveness', '#Reconciliation', '#Peace'],
    sensory: ['notched tally mark', 'white knuckles', 'monochrome world view', 'spat out name'],
  },
  {
    tag: '#Alliance',
    name: 'Alliance',
    domain: 'RelationalDynamic',
    family: 'Binder',
    volatility: 0.15,
    binding: 0.7,
    valence: 6,
    polarity: '+/-',
    activationEnergy: 0.45,
    catalysts: ['#CommonEnemy', '#Treaty', '#Marriage', '#Trade'],
    inhibitors: ['#Discord', '#Rivalry', '#Greed'],
    counterparts: ['#Enmity', '#War', '#Isolation'],
    sensory: ['clasping of forearms', 'wax seals pressed side by side', 'shared flagons'],
  },
  {
    tag: '#Intimidation',
    name: 'Intimidation',
    domain: 'RelationalDynamic',
    family: 'Volatile',
    volatility: 0.3,
    binding: 0.5,
    valence: 4,
    polarity: '-',
    activationEnergy: 0.25,
    catalysts: ['#ShowOfForce', '#Execution', '#Armament', '#MonstrousSize'],
    inhibitors: ['#Fearlessness', '#Spite', '#Fanaticism'],
    counterparts: ['#Defiance', '#Rebellion'],
    sensory: ['towering proximity', 'heavy shadow cast across table', 'low resonant growl'],
  },

  // ── 3. PLOT MECHANICS (EXTERNAL FORCES) ──────────────────────────────────────
  {
    tag: '#Siege',
    name: 'Siege',
    domain: 'PlotMechanic',
    family: 'DenseMineral',
    volatility: 0.03,
    binding: 0.9,
    valence: 8,
    polarity: '-',
    activationEnergy: 0.6,
    catalysts: ['#SurroundingArmy', '#Barricade', '#BlockedGate'],
    inhibitors: ['#ReliefColumn', '#Tunnel', '#Surrender'],
    sensory: ['pounding trebuchets', 'rationed grain sacks', 'smoke plumes on the horizon', 'dust rattling from stone ceilings'],
  },
  {
    tag: '#Conspiracy',
    name: 'Conspiracy',
    domain: 'PlotMechanic',
    family: 'Solvent',
    volatility: 0.06,
    binding: 0.88,
    valence: 6,
    polarity: '-',
    activationEnergy: 0.55,
    catalysts: ['#SecretMeeting', '#CodedLetter', '#PoisonVial'],
    inhibitors: ['#Inquisition', '#PublicExposure'],
    sensory: ['hooded figures at rear gates', 'whispers silenced upon entry', 'candles snuffed in alcoves'],
  },
  {
    tag: '#Prophecy',
    name: 'Prophecy',
    domain: 'PlotMechanic',
    family: 'Radiation',
    volatility: 0.01,
    binding: 0.99,
    valence: 2,
    polarity: '0',
    activationEnergy: 0.7,
    catalysts: ['#CelestialAlignment', '#Birthmark', '#Omen'],
    inhibitors: ['#Defiance', '#Skepticism'],
    sensory: ['chilled ozone in the air', 'flickering brazier shadows', 'rhythmic chanting in dead tongues'],
  },
  {
    tag: '#Heist',
    name: 'Heist',
    domain: 'PlotMechanic',
    family: 'Volatile',
    volatility: 0.25,
    binding: 0.6,
    valence: 4,
    polarity: '+/-',
    activationEnergy: 0.35,
    catalysts: ['#VaultBlueprint', '#Distraction', '#SilentLockpick'],
    inhibitors: ['#Alarm', '#GarrisonReinforcement'],
    sensory: ['greased velvet pouches', 'quiet ticking pocket watch', 'sweat on fingertips', 'distant sentry footsteps'],
  },
  {
    tag: '#Quarantine',
    name: 'Quarantine',
    domain: 'PlotMechanic',
    family: 'Binder',
    volatility: 0.05,
    binding: 0.92,
    valence: 8,
    polarity: '-',
    activationEnergy: 0.45,
    catalysts: ['#Pestilence', '#Fever', '#BlightToken'],
    inhibitors: ['#Panacea', '#Breakout'],
    sensory: ['chalk crosses on doors', 'smell of burning pitch', 'iron chains across streetways'],
  },

  // ── 4. REVELATION TYPES (TRUTH UNFOLDING) ──────────────────────────────────
  {
    tag: '#Confession',
    name: 'Confession',
    domain: 'RevelationType',
    family: 'Solvent',
    volatility: 0.04,
    binding: 0.95,
    valence: 3,
    polarity: '+/-',
    activationEnergy: 0.75,
    catalysts: ['#Interrogation', '#NearDeath', '#AbsolutionPromise'],
    inhibitors: ['#IronResolve', '#CyanideTooth'],
    sensory: ['crack in the voice', 'tears cutting through grime', 'hands falling limp'],
  },
  {
    tag: '#Unmasking',
    name: 'Unmasking',
    domain: 'RevelationType',
    family: 'Radiation',
    volatility: 0.02,
    binding: 0.98,
    valence: 4,
    polarity: '+/-',
    activationEnergy: 0.8,
    catalysts: ['#TornDisguise', '#FalseMirror', '#IrrefutableProof'],
    inhibitors: ['#Decoy', '#SecondMask'],
    sensory: ['sharp intake of air from the crowd', 'silk pulled away', 'silence dropping like lead'],
  },
  {
    tag: '#Evidence',
    name: 'Evidence',
    domain: 'RevelationType',
    family: 'DenseMineral',
    volatility: 0.01,
    binding: 0.99,
    valence: 3,
    polarity: '0',
    activationEnergy: 0.3,
    catalysts: ['#Ledger', '#BloodiedDagger', '#SealedWax'],
    inhibitors: ['#Fire', '#Forgery'],
    sensory: ['ink dried across vellum', 'wax seal unbroken', 'iron key placed on wood'],
  },
  {
    tag: '#Omen',
    name: 'Omen',
    domain: 'RevelationType',
    family: 'Radiation',
    volatility: 0.2,
    binding: 0.65,
    valence: 4,
    polarity: '-',
    activationEnergy: 0.25,
    catalysts: ['#Eclipse', '#TwoHeadedCalf', '#RedRain'],
    inhibitors: ['#ScientificExplanation', '#ClergyDismissal'],
    sensory: ['crows descending en masse', 'curdling milk', 'sudden drop in temperature'],
  },

  // ── 5. POWER STRUCTURES (SOCIAL/INSTITUTIONAL MACRO-BUFFERS) ───────────────
  {
    tag: '#Crown',
    name: 'Crown',
    domain: 'PowerStructure',
    family: 'DenseMineral',
    volatility: 0.01,
    binding: 0.99,
    valence: 8,
    polarity: '+',
    activationEnergy: 0.85,
    catalysts: ['#Regicide', '#Abdication', '#Coronation'],
    inhibitors: ['#CivilWar', '#Anarchy'],
    sensory: ['gold heavy with ancestral blood', 'echoing throne halls', 'carpet worn by kneeling suppliants'],
  },
  {
    tag: '#Rebellion',
    name: 'Rebellion',
    domain: 'PowerStructure',
    family: 'Volatile',
    volatility: 0.2,
    binding: 0.7,
    valence: 8,
    polarity: '+/-',
    activationEnergy: 0.4,
    catalysts: ['#Famine', '#TaxSpike', '#MartyrExecution'],
    inhibitors: ['#Amnesty', '#BrutalCrackdown'],
    sensory: ['torches in the cobblestone night', 'scrawled sigils on town walls', 'songs banned by law'],
  },
  {
    tag: '#Heresy',
    name: 'Heresy',
    domain: 'PowerStructure',
    family: 'Biotic',
    volatility: 0.08,
    binding: 0.85,
    valence: 5,
    polarity: '-',
    activationEnergy: 0.5,
    catalysts: ['#ForbiddenApocrypha', '#FalseProphet', '#ClericalCorruption'],
    inhibitors: ['#Inquisition', '#Pyre'],
    sensory: ['whispered revisions of holy verses', 'inverted icons worn beneath tunics', 'cellar congregations'],
  },
  {
    tag: '#Hierarchy',
    name: 'Hierarchy',
    domain: 'PowerStructure',
    family: 'Binder',
    volatility: 0.02,
    binding: 0.96,
    valence: 8,
    polarity: '0',
    activationEnergy: 0.6,
    catalysts: ['#Decree', '#Insignia', '#PrecedenceRoll'],
    inhibitors: ['#EgalitarianUprising', '#Chaos'],
    sensory: ['salutes snapped in order of rank', 'dais elevated by precise paces', 'colored sashes marking stations'],
  },

  // ── 6. TEMPORAL ELEMENTS (TIME & KINETICS) ──────────────────────────────────
  {
    tag: '#Deadline',
    name: 'Deadline',
    domain: 'TemporalElement',
    family: 'Volatile',
    volatility: 0.5,
    binding: 0.4,
    valence: 6,
    polarity: '-',
    activationEnergy: 0.1,
    catalysts: ['#TollOfBell', '#HourglassEmptying'],
    sensory: ['sand hissing through glass', 'shadow shortening against the sundial', 'galloping hooves'],
  },
  {
    tag: '#Epoch',
    name: 'Epoch',
    domain: 'TemporalElement',
    family: 'DenseMineral',
    volatility: 0.001,
    binding: 1.0,
    valence: 8,
    polarity: '0',
    activationEnergy: 0.95,
    sensory: ['strata of buried cities', 'monuments eroded smooth by sand', 'forgotten alphabets in granite'],
  },
  {
    tag: '#Decay',
    name: 'Decay',
    domain: 'TemporalElement',
    family: 'Biotic',
    volatility: 0.05,
    binding: 0.85,
    valence: 6,
    polarity: '-',
    activationEnergy: 0.2,
    sensory: ['smell of damp rot', 'flaking iron rust', 'moss eating marble inscriptions'],
  },
  {
    tag: '#Renewal',
    name: 'Renewal',
    domain: 'TemporalElement',
    family: 'Biotic',
    volatility: 0.12,
    binding: 0.8,
    valence: 5,
    polarity: '+',
    activationEnergy: 0.35,
    sensory: ['green shoots splitting ash', 'clear snowmelt rushing through stony beds', 'chimes at daybreak'],
  },

  // ── 7. MORAL THEMATIC TENSIONS (ELECTRICAL DIPOLES) ─────────────────────────
  {
    tag: '#Redemption',
    name: 'Redemption',
    domain: 'MoralTension',
    family: 'Binder',
    volatility: 0.05,
    binding: 0.95,
    valence: 3,
    polarity: '+',
    activationEnergy: 0.7,
    counterparts: ['#Damnation', '#Corruption'],
    sensory: ['ash washed from armor', 'repaired blade held with trembling reverence', 'unburdened breathing'],
  },
  {
    tag: '#Damnation',
    name: 'Damnation',
    domain: 'MoralTension',
    family: 'Solvent',
    volatility: 0.02,
    binding: 0.98,
    valence: 4,
    polarity: '-',
    activationEnergy: 0.65,
    counterparts: ['#Redemption', '#Salvation'],
    sensory: ['sulfur taint in water', 'eyes reflecting only cold cinders', 'decay touching whatever is loved'],
  },
  {
    tag: '#Order',
    name: 'Order',
    domain: 'MoralTension',
    family: 'Binder',
    volatility: 0.03,
    binding: 0.92,
    valence: 8,
    polarity: '+',
    activationEnergy: 0.5,
    counterparts: ['#Chaos'],
    sensory: ['geometrical stonework', 'synchronized sentry steps', 'unbending rules penned in ledger books'],
  },
  {
    tag: '#Chaos',
    name: 'Chaos',
    domain: 'MoralTension',
    family: 'Volatile',
    volatility: 0.4,
    binding: 0.35,
    valence: 8,
    polarity: '-',
    activationEnergy: 0.15,
    counterparts: ['#Order'],
    sensory: ['unpredictable gusts scattering embers', 'discordant shouting in the dark', 'cracked sundials'],
  },

  // ── 8. SETTING ATMOSPHERE (SPATIAL SOLVENT MEDIUM) ──────────────────────────
  {
    tag: '#Isolation',
    name: 'Isolation',
    domain: 'SettingAtmosphere',
    family: 'DenseMineral',
    volatility: 0.02,
    binding: 0.9,
    valence: 2,
    polarity: '0',
    activationEnergy: 0.2,
    sensory: ['wind howling over empty tundra', 'echo of footsteps unanswered', 'horizon unbroken by smoke'],
  },
  {
    tag: '#Metropolis',
    name: 'Metropolis',
    domain: 'SettingAtmosphere',
    family: 'Biotic',
    volatility: 0.2,
    binding: 0.75,
    valence: 8,
    polarity: '+/-',
    activationEnergy: 0.15,
    sensory: ['roar of grinding wagon wheels', 'stench of tallow and river sewage', 'thousands of jostling shoulders'],
  },
  {
    tag: '#Catacombs',
    name: 'Catacombs',
    domain: 'SettingAtmosphere',
    family: 'DenseMineral',
    volatility: 0.01,
    binding: 0.95,
    valence: 2,
    polarity: '-',
    activationEnergy: 0.1,
    sensory: ['damp chalk walls', 'skulls arranged in decorative friezes', 'air tasting of cold lime and antiquity'],
  },
  {
    tag: '#Battlefield',
    name: 'Battlefield',
    domain: 'SettingAtmosphere',
    family: 'Volatile',
    volatility: 0.25,
    binding: 0.85,
    valence: 8,
    polarity: '-',
    activationEnergy: 0.05,
    sensory: ['churned red mud', 'shattered spear shafts', 'carrion birds circling low', 'smell of copper and gut'],
  },

  // ── 9. NARRATIVE DEVICES (SCRIBE OPTICAL PRISMS) ─────────────────────────────
  {
    tag: '#ChekhovsGun',
    name: "Chekhov's Gun",
    domain: 'NarrativeDevice',
    family: 'DenseMineral',
    volatility: 0.01,
    binding: 0.99,
    valence: 1,
    polarity: '0',
    activationEnergy: 0.85,
    sensory: [
      'an iron key on the mantelpiece',
      'a notched crossbow beneath the floorboard',
      'a letter with broken seal left in drawer',
    ],
  },
  {
    tag: '#Twist',
    name: 'Twist',
    domain: 'NarrativeDevice',
    family: 'Radiation',
    volatility: 0.1,
    binding: 0.9,
    valence: 4,
    polarity: '+/-',
    activationEnergy: 0.9,
    sensory: [
      'abrupt cessation of breath',
      'the pieces rearranging in the mind',
      'the patron turning to face the light',
    ],
  },
  {
    tag: '#Foreshadowing',
    name: 'Foreshadowing',
    domain: 'NarrativeDevice',
    family: 'Radiation',
    volatility: 0.15,
    binding: 0.8,
    valence: 2,
    polarity: '0',
    activationEnergy: 0.4,
    sensory: [
      'a cold wind extinguishing the solitary candle',
      'a child singing a grim ballad',
      'a cracked mirror reflecting two faces',
    ],
  },
];

export const RSP_ELEMENTS: RSPElementDef[] = SEED_ELEMENTS.map((s) => ({
  id: `elem-${s.tag.replace('#', '').toLowerCase()}`,
  tag: s.tag,
  name: s.name,
  domain: s.domain,
  family: s.family,
  defaultVolatility: s.volatility,
  defaultBinding: s.binding,
  valence: s.valence,
  polarity: s.polarity,
  activationEnergy: s.activationEnergy,
  catalysts: s.catalysts,
  inhibitors: s.inhibitors,
  counterparts: s.counterparts,
  sensoryDescriptors: s.sensory,
}));

export const RSP_ELEMENT_MAP: Map<string, RSPElementDef> = new Map();

for (const elem of RSP_ELEMENTS) {
  RSP_ELEMENT_MAP.set(elem.id, elem);
  RSP_ELEMENT_MAP.set(elem.tag.toLowerCase(), elem);
  RSP_ELEMENT_MAP.set(elem.name.toLowerCase(), elem);
}

export function getRSPElement(identifier: string): RSPElementDef | undefined {
  if (!identifier) return undefined;
  return RSP_ELEMENT_MAP.get(identifier.toLowerCase());
}

export function getRSPElementsByDomain(domain: RSPDomain): RSPElementDef[] {
  return RSP_ELEMENTS.filter((e) => e.domain === domain);
}

export function getRSPElementsByFamily(family: RSPElemenalFamily): RSPElementDef[] {
  return RSP_ELEMENTS.filter((e) => e.family === family);
}

export function registerRSPElements(defs: readonly RSPElementDef[]): void {
  for (const def of defs) {
    const cleanTag = def.tag.startsWith('#') ? def.tag : `#${def.tag}`;
    const normalized: RSPElementDef = {
      ...def,
      tag: cleanTag,
    };
    const existingIdx = RSP_ELEMENTS.findIndex(
      (e) => e.tag.toLowerCase() === cleanTag.toLowerCase() || e.id === normalized.id,
    );
    if (existingIdx >= 0) {
      RSP_ELEMENTS[existingIdx] = normalized;
    } else {
      RSP_ELEMENTS.push(normalized);
    }
    RSP_ELEMENT_MAP.set(normalized.id, normalized);
    RSP_ELEMENT_MAP.set(normalized.tag.toLowerCase(), normalized);
    RSP_ELEMENT_MAP.set(normalized.name.toLowerCase(), normalized);
  }
}

export const REACTION_SUPPLEMENTAL_TAGS: readonly string[] = [
  '#Curiosity', '#Clue', '#Insight', '#Focus', '#Observation', '#Wonder',
  '#Fatigue', '#Panic', '#Confusion', '#Pride', '#Disgrace', '#Wrath',
  '#Mockery', '#Betrayal', '#Humility', '#Restraint', '#Absolution', '#Fear',
  '#Isolation', '#Paranoia', '#Whisper', '#Secret', '#Trust', '#Safety',
  '#Fellowship', '#Guilt', '#Evidence', '#Confession', '#Witness', '#Empathy',
  '#Denial', '#Deception', '#Arrogance', '#Vengeance', '#Obsession', '#Grief',
  '#Forgiveness', '#Prudence', '#Chaos', '#Structure', '#Synthesis', '#Dogma',
];

function slugifyRspTag(tag: string): string {
  return tag
    .replace(/^#/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function displayRspName(tag: string): string {
  const bare = tag.replace(/^#/, '').trim();
  if (!bare) return 'Unknown';
  return bare
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Deterministically registers minimal normalized `RSPElementDef` entries for any
 * dangling catalyst, inhibitor, counterpart, or reaction tag referenced in the catalog.
 */
export function reconcileElementCatalogReferences(extraReferencedTags: readonly string[] = []): number {
  const needed = new Map<string, string>();
  const record = (raw: string | undefined) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const cleanTag = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    const key = cleanTag.toLowerCase();
    if (!RSP_ELEMENT_MAP.has(key) && !needed.has(key)) {
      needed.set(key, cleanTag);
    }
  };

  for (const elem of RSP_ELEMENTS) {
    for (const c of elem.catalysts ?? []) record(c);
    for (const inh of elem.inhibitors ?? []) record(inh);
    for (const cp of elem.counterparts ?? []) record(cp);
  }
  for (const raw of extraReferencedTags) {
    record(raw);
  }

  if (needed.size === 0) return 0;

  const sortedKeys = Array.from(needed.keys()).sort();
  const additions: RSPElementDef[] = sortedKeys.map((key) => {
    const cleanTag = needed.get(key)!;
    const slug = slugifyRspTag(cleanTag) || 'reconciled';
    return {
      id: `elem-${slug}`,
      tag: cleanTag,
      name: displayRspName(cleanTag),
      domain: 'CharacterDriver',
      family: 'Solvent',
      defaultVolatility: 0.12,
      defaultBinding: 0.7,
      valence: 1,
      polarity: '0',
      activationEnergy: 0.4,
      catalysts: [],
      inhibitors: [],
      counterparts: [],
      sensoryDescriptors: [],
    };
  });

  registerRSPElements(additions);
  return additions.length;
}

reconcileElementCatalogReferences(REACTION_SUPPLEMENTAL_TAGS);
