// @target: /packages/core/src/tags/tagEncyclopedia.ts [new file] | @lang: typescript | @theory: Data-Oriented Design & Universal Ontology
// @intent: Master technical directory for the Nexus UID System and Lore Engine across 13 systemic tag sections.

export interface SystemTagDef {
  id: string;
  name: string;
  section: string;
  subCategory: string;
  description: string;
  aliases?: string[];
  conflicts?: string[];
  requires?: string[];
  statModifiers?: Array<{
    stat: string;
    op: 'add' | 'multiply' | 'set';
    value: number;
  }>;
}

export const ENCYCLOPEDIA_SECTIONS = [
  'Offense',
  'Defense',
  'Action',
  'Verbs',
  'Control',
  'Operations',
  'Physics',
  'Object',
  'Material',
  'Status',
  'Entity',
  'Location',
  'Sensory',
] as const;

export type EncyclopediaSection = (typeof ENCYCLOPEDIA_SECTIONS)[number];

export const TAG_ENCYCLOPEDIA: SystemTagDef[] = [
  // ── I. OFFENSE (DAMAGE & INTERACTION) ──────────────────────────────────────
  { id: 'off-concussive', name: 'Concussive', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Force of a blast wave; focuses on knockback, stunning, and internal organ bruising.' },
  { id: 'off-fracturing', name: 'Fracturing', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Targets structural rigidity; causes bone-snapping or chassis-cracking.' },
  { id: 'off-impact', name: 'Impact', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Blunt damage; focuses on internal trauma, bone-breaking, and crushing.' },
  { id: 'off-kinetic', name: 'Kinetic', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Raw velocity and mass; standard for ballistics or high-speed projectile impact.' },
  { id: 'off-lacerating', name: 'Lacerating', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Tearing/Ripping; focuses on irregular, hard-to-close wounds and tissue loss.' },
  { id: 'off-piercing', name: 'Piercing', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'High-pressure point contact; focuses on depth and puncturing layers.' },
  { id: 'off-penetrating', name: 'Penetrating', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Bypasses a flat portion of Damage Threshold or Armor Class.' },
  { id: 'off-slashing', name: 'Slashing', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Drawing across a surface; focuses on superficial surface area and length.' },
  { id: 'off-sunder', name: 'Sunder', section: 'Offense', subCategory: 'Kinetic & Structural', description: 'Specifically designed to degrade, dent, or destroy armor and structural integrity.' },

  // 2. Energy & Elemental
  { id: 'off-cryogenic', name: 'Cryogenic', section: 'Offense', subCategory: 'Energy & Elemental', description: 'Extreme heat removal; causes molecular brittleness, slowing, and cold-snap shattering.' },
  { id: 'off-electrical', name: 'Electrical', section: 'Offense', subCategory: 'Energy & Elemental', description: 'Ionization and current; disrupts nervous systems, fries electronics, and causes muscle spasms.' },
  { id: 'off-plasma', name: 'Plasma', section: 'Offense', subCategory: 'Energy & Elemental', description: 'Superheated ionized gas; bypasses traditional thermal shielding; melts and burns simultaneously.' },
  { id: 'off-radiated', name: 'Radiated', section: 'Offense', subCategory: 'Energy & Elemental', aliases: ['Blight'], description: 'Long-term cellular or molecular decay; lowers maximum health/integrity over time.' },
  { id: 'off-sonic', name: 'Sonic', section: 'Offense', subCategory: 'Energy & Elemental', aliases: ['Acoustic'], description: 'Vibration-based damage; bypasses physical armor to vibrate internal components/liquids.' },
  { id: 'off-thermal', name: 'Thermal', section: 'Offense', subCategory: 'Energy & Elemental', description: 'High-heat transfer; focuses on burning, melting, and ignition.' },
  { id: 'off-volatile', name: 'Volatile', section: 'Offense', subCategory: 'Energy & Elemental', description: 'Instability leading to explosions or fragmentation upon impact.' },

  // 3. Biological & Chemical
  { id: 'off-barbed', name: 'Barbed', section: 'Offense', subCategory: 'Biological & Chemical', aliases: ['Jagged'], description: 'Deals extra damage upon removal or whenever the target moves.' },
  { id: 'off-frail', name: 'Frail', section: 'Offense', subCategory: 'Biological & Chemical', aliases: ['Splintering'], description: 'Leaves debris inside the target; causes persistent damage during movement.' },
  { id: 'off-necrotic', name: 'Necrotic', section: 'Offense', subCategory: 'Biological & Chemical', aliases: ['Atrophic'], description: 'Prevents healing, cellular regeneration, or automated repair.' },
  { id: 'off-systemic', name: 'Systemic', section: 'Offense', subCategory: 'Biological & Chemical', description: 'Chemical, toxin, or acid; targets internal chemistry or dissolves surfaces.' },
  { id: 'off-transmutative', name: 'Transmutative', section: 'Offense', subCategory: 'Biological & Chemical', description: 'Triggers metabolic or physical change (e.g. flesh to stone, metal to rust).' },
  { id: 'off-vampiric', name: 'Vampiric', section: 'Offense', subCategory: 'Biological & Chemical', aliases: ['Siphoning'], description: 'Converts target energy or biological material into resources for the user.' },
  { id: 'off-vascular', name: 'Vascular', section: 'Offense', subCategory: 'Biological & Chemical', description: 'Specifically targets fluid systems (blood/hydraulics); causes rapid leaking and pressure loss.' },

  // 4. Tactical & Spatial
  { id: 'off-bracing', name: 'Bracing', section: 'Offense', subCategory: 'Tactical & Spatial', description: 'Can be set against a charge to redirect an enemy momentum back at them.' },
  { id: 'off-entangling', name: 'Entangling', section: 'Offense', subCategory: 'Tactical & Spatial', description: 'Restricts movement, tethers a target, or reduces mobility to zero.' },
  { id: 'off-homing', name: 'Homing', section: 'Offense', subCategory: 'Tactical & Spatial', aliases: ['Seeking'], description: 'Self-correcting trajectory; bypasses traditional evasion or cover.' },
  { id: 'off-persistent', name: 'Persistent', section: 'Offense', subCategory: 'Tactical & Spatial', aliases: ['Lingering'], description: 'Leaves a Hazard Zone (gas, fire, nanites) in the environment post-attack.' },
  { id: 'off-point-blank', name: 'Point-Blank', section: 'Offense', subCategory: 'Tactical & Spatial', description: 'Optimized for zero-distance; loses effectiveness or gains penalties at range.' },
  { id: 'off-reach', name: 'Reach', section: 'Offense', subCategory: 'Tactical & Spatial', aliases: ['Elongating'], description: 'Extends the interaction range (spears, whips, or telescoping limbs).' },
  { id: 'off-sweep', name: 'Sweep', section: 'Offense', subCategory: 'Tactical & Spatial', aliases: ['Cleaving'], description: 'Affects multiple targets in a defined horizontal or vertical arc.' },

  // ── II. DEFENSE (MITIGATION TYPE) ──────────────────────────────────────────
  { id: 'def-ablative', name: 'Ablative', section: 'Defense', subCategory: 'Physical & Structural', description: 'Sacrificial layers that break away to negate high-impact or thermal damage.' },
  { id: 'def-brittle-res', name: 'Brittle-Resistant', section: 'Defense', subCategory: 'Physical & Structural', description: 'Specialized against Cryogenic or rapid-temp-shift shattering.' },
  { id: 'def-dampening', name: 'Dampening', section: 'Defense', subCategory: 'Physical & Structural', description: 'Absorbs vibrations and kinetic energy; specialized against Blunt and Concussive force.' },
  { id: 'def-density', name: 'Density', section: 'Defense', subCategory: 'Physical & Structural', description: 'Massive structural weight; reduces knockback, kinetic penetration, and displacement.' },
  { id: 'def-elastic', name: 'Elastic', section: 'Defense', subCategory: 'Physical & Structural', aliases: ['Tensile'], description: 'Highly flexible; resists Fracturing and Lacerating by stretching rather than snapping.' },
  { id: 'def-hardness', name: 'Hardness', section: 'Defense', subCategory: 'Physical & Structural', aliases: ['Threshold'], description: 'A gatekeeper value; damage below this number is ignored entirely.' },
  { id: 'def-malleable', name: 'Malleable', section: 'Defense', subCategory: 'Physical & Structural', description: 'Non-Newtonian properties; remains soft for movement but hardens instantly upon impact.' },
  { id: 'def-reinforced', name: 'Reinforced', section: 'Defense', subCategory: 'Physical & Structural', description: 'Hardened protection for critical internals (Vascular zones, CPUs, or vital organs).' },

  // 2. Energy, EMF & Electronic
  { id: 'def-air-gapped', name: 'Air-Gapped', section: 'Defense', subCategory: 'Energy & Electronic', description: 'Physically isolated; immune to remote Disruptive or Cyber attacks.' },
  { id: 'def-faraday', name: 'Faraday-Shielded', section: 'Defense', subCategory: 'Energy & Electronic', aliases: ['EMF-Shielding'], description: 'Complete immunity to EMP, microwave bursts, and electronic interference.' },
  { id: 'def-grounding', name: 'Grounding', section: 'Defense', subCategory: 'Energy & Electronic', aliases: ['Earthing'], description: 'Safely redirects Electrical current into the environment/ground.' },
  { id: 'def-hardened-circ', name: 'Hardened-Circuitry', section: 'Defense', subCategory: 'Energy & Electronic', description: 'Resists Logic Burn or hardware-level frying from high-voltage surges.' },
  { id: 'def-insulated', name: 'Insulated', section: 'Defense', subCategory: 'Energy & Electronic', description: 'Blocks Thermal and Cryogenic transfer; maintains internal equilibrium.' },
  { id: 'def-non-magnetic', name: 'Non-Magnetic', section: 'Defense', subCategory: 'Energy & Electronic', description: 'Undetectable by magnetic sensors; immune to railgun-grip or magnetic tethering.' },
  { id: 'def-polarized', name: 'Polarized', section: 'Defense', subCategory: 'Energy & Electronic', description: 'Specifically tuned to negate Phasic, Plasma, or Radiated signatures.' },
  { id: 'def-reflective', name: 'Reflective', section: 'Defense', subCategory: 'Energy & Electronic', description: 'Bounces a portion of energy damage back at the source.' },
  { id: 'def-refractive', name: 'Refractive', section: 'Defense', subCategory: 'Energy & Electronic', description: 'Scatters and diffuses beam-based energy (Lasers/Light), reducing focus.' },

  // 3. Information & Cyber
  { id: 'def-cloaked', name: 'Cloaked', section: 'Defense', subCategory: 'Cyber & Digital', description: 'Bypasses visual and standard sensor spectrums.' },
  { id: 'def-cognitive-fw', name: 'Cognitive-Firewall', section: 'Defense', subCategory: 'Cyber & Digital', description: 'Protects sentient minds or AI from Psychic, Memetic, or Cognitohazard attacks.' },
  { id: 'def-cryptographic', name: 'Cryptographic', section: 'Defense', subCategory: 'Cyber & Digital', description: 'Data and internal signals are encrypted; prevents Hijacking or Information Leaks.' },
  { id: 'def-decoy', name: 'Decoy', section: 'Defense', subCategory: 'Cyber & Digital', aliases: ['Spoofing'], description: 'Generates false signatures to redirect Homing/Seeking attacks.' },
  { id: 'def-low-observable', name: 'Low-Observable', section: 'Defense', subCategory: 'Cyber & Digital', aliases: ['Stealth'], description: 'Actively reduces detection signatures (Radar, Heat, Sound).' },
  { id: 'def-parity', name: 'Parity-Checksum', section: 'Defense', subCategory: 'Cyber & Digital', description: 'Automated error correction; resists Disruptive data-corruption or logic-bombs.' },
  { id: 'def-sandboxed', name: 'Sandboxed', section: 'Defense', subCategory: 'Cyber & Digital', description: 'Damage to sub-systems is isolated; prevents cascading failure from hitting the core.' },

  // 4. Biological & Organic
  { id: 'def-coagulant', name: 'Coagulant', section: 'Defense', subCategory: 'Biological & Organic', description: 'Specialized against Vascular traits; seals fluid leaks/bleeds near-instantly.' },
  { id: 'def-dormancy', name: 'Dormancy', section: 'Defense', subCategory: 'Biological & Organic', description: 'Ability to enter a Low-Power or Stasis state to survive extreme environmental stress.' },
  { id: 'def-filtering', name: 'Filtering', section: 'Defense', subCategory: 'Biological & Organic', description: 'Protects against Systemic (Toxin/Gas) attacks via respiratory or fluid scrubbing.' },
  { id: 'def-inured', name: 'Inured', section: 'Defense', subCategory: 'Biological & Organic', description: 'High tolerance for Pain/Coercive traits; ignores flinching or morale-shaking.' },
  { id: 'def-regenerative', name: 'Regenerative', section: 'Defense', subCategory: 'Biological & Organic', description: 'Passive or active repair of biological tissue or mechanical chassis over time.' },
  { id: 'def-symbiotic', name: 'Symbiotic', section: 'Defense', subCategory: 'Biological & Organic', description: 'Defense is provided by a secondary organism (e.g. bacterial layer eating acid).' },
  { id: 'def-synthetic', name: 'Synthetic', section: 'Defense', subCategory: 'Biological & Organic', description: 'Immune to traits targeting biology (Necrotic, Toxins, Vascular).' },

  // 5. Tactical, Spatial & Ontological
  { id: 'def-anchored', name: 'Anchored', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Complete immunity to Gravimetric, Singularity, or forced displacement.' },
  { id: 'def-dim-pocket', name: 'Dimensional-Pocket', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Redirects the energy of an impact into a sub-dimension.' },
  { id: 'def-distortion', name: 'Distortion', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Warps local space, causing Linear or Vector attacks to curve away.' },
  { id: 'def-evasive', name: 'Evasive', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Physical profile or movement logic makes landing Point-Source attacks difficult.' },
  { id: 'def-interception', name: 'Interception', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Automated Point-Defense that shoots down incoming projectiles.' },
  { id: 'def-phasing', name: 'Phasing', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Periodically shifts out of the physical plane; attacks pass through harmlessly.' },
  { id: 'def-reactive', name: 'Reactive', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Triggers an automatic defensive move (flare deployment, dodge) upon detection.' },
  { id: 'def-temporal-stasis', name: 'Temporal-Stasis', section: 'Defense', subCategory: 'Tactical & Ontological', description: 'Freezes state in time, rendering object invulnerable for a duration.' },

  // 6. Exotic & Metaphysical
  { id: 'def-conceptual', name: 'Conceptual', section: 'Defense', subCategory: 'Exotic & Metaphysical', description: 'A hard-coded rule defense (e.g., Cannot be harmed by anything forged in fire).' },
  { id: 'def-entropic-res', name: 'Entropic-Resistance', section: 'Defense', subCategory: 'Exotic & Metaphysical', description: 'Immune to Aging, Rust, or Decay effects.' },
  { id: 'def-feedback', name: 'Feedback', section: 'Defense', subCategory: 'Exotic & Metaphysical', aliases: ['Retributive'], description: 'Inflicts incoming damage back onto attacker nervous/logic system.' },
  { id: 'def-karmic', name: 'Karmic', section: 'Defense', subCategory: 'Exotic & Metaphysical', description: 'Any damage dealt to this object is shared equally with the attacker.' },
  { id: 'def-reality-stab', name: 'Reality-Stabilization', section: 'Defense', subCategory: 'Exotic & Metaphysical', description: 'Prevents Transmutative, Temporal, or Narrative traits from altering form.' },
  { id: 'def-warded', name: 'Warded', section: 'Defense', subCategory: 'Exotic & Metaphysical', description: 'Specialized protection against Aetheric, Psychic, or Disruptive traits.' },

  // 7. Environmental & Magnitude
  { id: 'def-buoyant', name: 'Buoyant', section: 'Defense', subCategory: 'Environmental Adaptation', description: 'Prevents sinking; resists being pulled into gravity wells or liquid pits.' },
  { id: 'def-corrosion-proof', name: 'Corrosion-Proof', section: 'Defense', subCategory: 'Environmental Adaptation', description: 'Immunity to environmental oxidation, salt-water, or industrial acids.' },
  { id: 'def-diffusing', name: 'Diffusing', section: 'Defense', subCategory: 'Environmental Adaptation', description: 'Spreads a Point-Source impact across surface area to prevent penetration.' },
  { id: 'def-fire-retardant', name: 'Fire-Retardant', section: 'Defense', subCategory: 'Environmental Adaptation', description: 'Specifically prevents the Ignition state from catching.' },
  { id: 'def-pressurized', name: 'Pressurized', section: 'Defense', subCategory: 'Environmental Adaptation', description: 'Withstands extreme pressure (Deep Sea) or vacuum.' },
  { id: 'def-redundant', name: 'Redundant', section: 'Defense', subCategory: 'Environmental Adaptation', description: 'Critical systems are duplicated; functions until all cores are destroyed.' },
  { id: 'def-self-cleaning', name: 'Self-Cleaning', section: 'Defense', subCategory: 'Environmental Adaptation', description: 'Prevents Obstructive or Entangling materials (mud, foam, resin) from sticking.' },

  // ── III. ACTION LOGIC (STANCES & POSTURE) ──────────────────────────────────
  { id: 'act-all-in', name: 'All-In', section: 'Action', subCategory: 'Offensive Stance', description: 'High-risk, high-reward; doubles output but applies self-damage or severe penalty on failure.' },
  { id: 'act-bracing', name: 'Bracing-Stance', section: 'Action', subCategory: 'Offensive Stance', description: 'Prepared stance to receive a charge, redirecting momentum.' },
  { id: 'act-overcharge', name: 'Overcharge', section: 'Action', subCategory: 'Offensive Stance', description: 'Spends extra resources (Energy/Ammo/Tempo) for amplified immediate effect.' },
  { id: 'act-torrent', name: 'Torrent', section: 'Action', subCategory: 'Offensive Stance', aliases: ['High-Cycle'], description: 'Focuses on extreme volume/rate of fire over precision.' },
  { id: 'act-volley', name: 'Volley', section: 'Action', subCategory: 'Offensive Stance', aliases: ['Burst'], description: 'Focuses on short, controlled bursts of output.' },
  { id: 'act-cover', name: 'Cover-Stance', section: 'Action', subCategory: 'Defensive Stance', description: 'Utilizes environmental objects; grants bonus to Evasion or Refractive traits.' },
  { id: 'act-deflection', name: 'Deflection', section: 'Action', subCategory: 'Defensive Stance', aliases: ['Parrying'], description: 'Offers passive or active bonus to defensive posture.' },
  { id: 'act-dodge', name: 'Dodge', section: 'Action', subCategory: 'Defensive Stance', aliases: ['Weave'], description: 'Movement focused purely on avoiding incoming vectors; consumes Strain.' },
  { id: 'act-guard', name: 'Guard', section: 'Action', subCategory: 'Defensive Stance', aliases: ['Block'], description: 'Full attention dedicated to defense; grants bonus to Hardness or Threshold.' },
  { id: 'act-diagnostic', name: 'Diagnostic', section: 'Action', subCategory: 'Utility Stance', aliases: ['Scanning'], description: 'Focuses on gathering Information/Sensor data without conflict.' },
  { id: 'act-finesse', name: 'Finesse', section: 'Action', subCategory: 'Utility Stance', description: 'Efficiency scales with precision/agility rather than raw output/strength.' },
  { id: 'act-obstructive', name: 'Obstructive', section: 'Action', subCategory: 'Utility Stance', description: 'Action focuses on creating barriers or impedance.' },
  { id: 'act-silent', name: 'Silent', section: 'Action', subCategory: 'Utility Stance', aliases: ['Dampened'], description: 'Action minimizes sensory signature.' },
  { id: 'act-support', name: 'Support', section: 'Action', subCategory: 'Utility Stance', aliases: ['Aura-Stance'], description: 'Action affects friendly targets in an area rather than enemies.' },
  { id: 'act-ambient', name: 'Ambient', section: 'Action', subCategory: 'Passive Stance', aliases: ['Persistent-Stance'], description: 'Affects surroundings constantly just by existing.' },
  { id: 'act-cumbersome', name: 'Cumbersome', section: 'Action', subCategory: 'Passive Stance', description: 'Imposes movement, evasion, or speed penalties on the user.' },
  { id: 'act-passive', name: 'Passive-Action', section: 'Action', subCategory: 'Passive Stance', description: 'Provides traits constantly without user input.' },
  { id: 'act-agile', name: 'Agile', section: 'Action', subCategory: 'Movement Stance', aliases: ['Fluid'], description: 'Reduces Strain or Tempo cost of movement actions.' },
  { id: 'act-momentum', name: 'Momentum-Based', section: 'Action', subCategory: 'Movement Stance', description: 'Movement cannot be instantly stopped or started; acceleration/deceleration applies.' },
  { id: 'act-rooted', name: 'Rooted', section: 'Action', subCategory: 'Movement Stance', aliases: ['Anchored-Stance'], description: 'Temporary or permanent immunity to forced movement.' },

  // ── IV. ACTION VERBS (SKILLS) ─────────────────────────────────────────────
  { id: 'vrb-block', name: 'Block/Brace', section: 'Verbs', subCategory: 'Physical (Body)', description: 'Dedicates full attention to defense; utilizes Endurance (B2).' },
  { id: 'vrb-climb', name: 'Climb/Crawl', section: 'Verbs', subCategory: 'Physical (Body)', description: 'Movement in difficult terrain; interacts with environment integrity.' },
  { id: 'vrb-jump', name: 'Jump/Vault', section: 'Verbs', subCategory: 'Physical (Body)', description: 'Vertical or horizontal displacement; requires Agility (B3).' },
  { id: 'vrb-lift', name: 'Lift/Push/Pull', section: 'Verbs', subCategory: 'Physical (Body)', description: 'Feat of raw power; utilizes Strength (B1).' },
  { id: 'vrb-sprint', name: 'Run/Sprint', section: 'Verbs', subCategory: 'Physical (Body)', description: 'Maximum possible distance in a single action; governed by Agility (B3).' },
  { id: 'vrb-strike', name: 'Strike/Stab/Cleave', section: 'Verbs', subCategory: 'Physical (Body)', description: 'Direct attack action; utilizes Strength (B1) and Tempo (B3).' },
  { id: 'vrb-analyze', name: 'Decipher/Analyze', section: 'Verbs', subCategory: 'Cognitive (Mind)', description: 'Cognitive processing and problem-solving; governed by Intellect (M1).' },
  { id: 'vrb-persuade', name: 'Lie/Persuade/Intimidate', section: 'Verbs', subCategory: 'Cognitive (Mind)', description: 'Rhetorical engagement; utilizes Acuity (M3) and Impulse (M1).' },
  { id: 'vrb-recall', name: 'Recall/Search', section: 'Verbs', subCategory: 'Cognitive (Mind)', description: 'Memory or data retrieval action; uses Intellect (M1).' },
  { id: 'vrb-root', name: 'Root/Intercept', section: 'Verbs', subCategory: 'Cognitive (Mind)', description: 'Using focus (Acuity/M3) to stop opponent movement.' },
  { id: 'vrb-sense', name: 'Sense/Acuity-Check', section: 'Verbs', subCategory: 'Cognitive (Mind)', description: 'Active sensory scan; utilizes Acuity (M3).' },
  { id: 'vrb-bind', name: 'Bind/Weld', section: 'Verbs', subCategory: 'Utility (Meta)', description: 'Applying permanent connection between two or more objects.' },
  { id: 'vrb-build', name: 'Build/Fabricate', section: 'Verbs', subCategory: 'Utility (Meta)', description: 'Creating a new object or structure; tied to skill check.' },
  { id: 'vrb-repair', name: 'Fix/Repair', section: 'Verbs', subCategory: 'Utility (Meta)', description: 'Restoring structural integrity or clearing a Fault Tag.' },
  { id: 'vrb-hack', name: 'Hack/Bypass', section: 'Verbs', subCategory: 'Utility (Meta)', description: 'Non-physical access of systems; Intellect (M1) or Arcane (X3).' },
  { id: 'vrb-harvest', name: 'Harvest/Scavenge', section: 'Verbs', subCategory: 'Utility (Meta)', description: 'Resource gathering from environment; Endurance (B2).' },

  // ── V. NON-LETHAL & RESTRAINT (CONTROL) ───────────────────────────────────
  { id: 'ctl-coercive', name: 'Coercive', section: 'Control', subCategory: 'Restraint & Control', description: 'Pain compliance; deals high pain values to force retreat/flinch with minimal HP damage.' },
  { id: 'ctl-incapacitating', name: 'Incapacitating', section: 'Control', subCategory: 'Restraint & Control', description: 'Shuts down systems entirely (Neural Shock / System Shutdown) without destruction.' },
  { id: 'ctl-obstructive', name: 'Obstructive-Control', section: 'Control', subCategory: 'Restraint & Control', description: 'Creates physical barriers (foams, nets, sticky resins) to impede movement.' },
  { id: 'ctl-paralytic', name: 'Paralytic', section: 'Control', subCategory: 'Restraint & Control', description: 'Severs motor control; target remains conscious but cannot move.' },
  { id: 'ctl-sedative', name: 'Sedative', section: 'Control', subCategory: 'Restraint & Control', aliases: ['Hypnotic'], description: 'Chemical or energetic traits that induce sleep or unconsciousness.' },
  { id: 'ctl-strain', name: 'Strain-Inflicting', section: 'Control', subCategory: 'Restraint & Control', description: 'Inflicts exhaustion or fatigue; attacks stamina pool rather than HP.' },
  { id: 'ctl-stupefying', name: 'Stupefying', section: 'Control', subCategory: 'Restraint & Control', aliases: ['Dazing'], description: 'Targets cognitive processing; causes disorientation or slowed reaction frames.' },
  { id: 'ctl-subduing', name: 'Subduing', section: 'Control', subCategory: 'Restraint & Control', description: 'Specifically reduces target Will or Morale to continue fighting.' },

  // ── VI. OPERATIONAL LOGIC (MECHANICS) ─────────────────────────────────────
  { id: 'opr-loading', name: 'Loading', section: 'Operations', subCategory: 'Operational Logic', aliases: ['Cycle-Rate'], description: 'Dictates downtime, reload, or cooling window between activations.' },
  { id: 'opr-recoil', name: 'Recoil', section: 'Operations', subCategory: 'Operational Logic', aliases: ['Impulse'], description: 'Physical kickback that affects user positioning or aim.' },
  { id: 'opr-reliability', name: 'Reliability', section: 'Operations', subCategory: 'Operational Logic', description: 'Probability of mechanical failure, jamming, or structural breakage.' },

  // ── VII. ONTOLOGICAL & MAGNITUDE (PHYSICS) ────────────────────────────────
  { id: 'phy-amorphous', name: 'Amorphous', section: 'Physics', subCategory: 'Ontological Physics', description: 'Has no fixed shape; can flow through gaps (liquid metal, gas, swarms).' },
  { id: 'phy-global', name: 'Global', section: 'Physics', subCategory: 'Ontological Physics', aliases: ['Orbital'], description: 'Scales based on macro-coordinates rather than local combat grids.' },
  { id: 'phy-linear', name: 'Linear', section: 'Physics', subCategory: 'Ontological Physics', aliases: ['Vector'], description: 'Damage travels in a straight line, potentially over-penetrating multiple targets.' },
  { id: 'phy-mass-dep', name: 'Mass-Dependent', section: 'Physics', subCategory: 'Ontological Physics', description: 'Effectiveness scales directly with object weight and velocity (F=ma).' },
  { id: 'phy-point-source', name: 'Point-Source', section: 'Physics', subCategory: 'Ontological Physics', description: 'Damage originates from an infinitesimal point (needles, lasers).' },
  { id: 'phy-signature', name: 'Signature', section: 'Physics', subCategory: 'Ontological Physics', description: 'Leaves a specific trace (radiation, heat, acoustic ping) that can be tracked.' },
  { id: 'phy-volume', name: 'Volume', section: 'Physics', subCategory: 'Ontological Physics', aliases: ['Area'], description: 'Damage fills a defined 3D space (cloud, blast radius).' },

  // ── VIII. OBJECT LOGIC (TYPE & FORM) ──────────────────────────────────────
  { id: 'obj-active', name: 'Active', section: 'Object', subCategory: 'Nature of Action', description: 'Requires deliberate action/input from user to function.' },
  { id: 'obj-ambient', name: 'Ambient-Nature', section: 'Object', subCategory: 'Nature of Action', description: 'Affects surroundings just by existing (radioactive core, gravity well).' },
  { id: 'obj-autonomous', name: 'Autonomous', section: 'Object', subCategory: 'Nature of Action', description: 'Internal logic/AI acting independently once activated (drone, missile).' },
  { id: 'obj-passive', name: 'Passive-Nature', section: 'Object', subCategory: 'Nature of Action', description: 'Provides traits constantly without user input (armor plating, passive sensor).' },
  { id: 'obj-reactive', name: 'Reactive-Nature', section: 'Object', subCategory: 'Nature of Action', description: 'Functions automatically in response to external trigger (reactive armor, mine).' },
  { id: 'obj-area-vol', name: 'Area-Delivery', section: 'Object', subCategory: 'Delivery Method', description: 'Affects designated 3D space regardless of specific projectile path.' },
  { id: 'obj-ballistic', name: 'Ballistic', section: 'Object', subCategory: 'Delivery Method', description: 'Projectile fired via internal pressure/energy (firearms, railguns).' },
  { id: 'obj-deployed', name: 'Deployed', section: 'Object', subCategory: 'Delivery Method', aliases: ['Static'], description: 'Placed in world and remains stationary until triggered (turrets, traps).' },
  { id: 'obj-direct', name: 'Direct', section: 'Object', subCategory: 'Delivery Method', aliases: ['Melee'], description: 'Interaction occurs at point of physical contact.' },
  { id: 'obj-projected', name: 'Projected', section: 'Object', subCategory: 'Delivery Method', aliases: ['Continuous'], description: 'Constant stream of matter or energy (flamethrowers, beam weapons).' },
  { id: 'obj-thrown', name: 'Thrown', section: 'Object', subCategory: 'Delivery Method', aliases: ['Aerodynamic'], description: 'Launched using user own momentum or strength.' },
  { id: 'obj-transmitted', name: 'Transmitted', section: 'Object', subCategory: 'Delivery Method', description: 'Delivered via wireless signal, sound, or light (hacking, sonic).' },
  { id: 'obj-handheld-2h', name: 'Handheld-2H', section: 'Object', subCategory: 'Size & Placement', description: 'Requires two grip points; higher mass or recoil.' },
  { id: 'obj-handheld-1h', name: 'Handheld-1H', section: 'Object', subCategory: 'Size & Placement', description: 'Requires one grip point; allows dual-wielding or off-hand utility.' },
  { id: 'obj-integrated', name: 'Integrated', section: 'Object', subCategory: 'Size & Placement', description: 'Part of user base chassis or anatomy (cyber-limbs, claws, built-in sensors).' },
  { id: 'obj-micro-nano', name: 'Micro-Nano', section: 'Object', subCategory: 'Size & Placement', description: 'Too small to see; delivered as cloud or injection.' },
  { id: 'obj-mounted', name: 'Mounted', section: 'Object', subCategory: 'Size & Placement', description: 'Too heavy for individual carry; requires vehicle or tripod chassis.' },
  { id: 'obj-satellite', name: 'Satellite-Orbital', section: 'Object', subCategory: 'Size & Placement', description: 'Operates from macro-scale distance; carries Global trait.' },
  { id: 'obj-wearable', name: 'Wearable', section: 'Object', subCategory: 'Size & Placement', aliases: ['Apparel'], description: 'Fits onto anatomical slot (head, torso, limbs).' },
  { id: 'obj-pwr-bio', name: 'Biological-Power', section: 'Object', subCategory: 'Power Source', description: 'Powered by user health, stamina, or blood (living weapons, bio-suits).' },
  { id: 'obj-pwr-chem', name: 'Chemical-Power', section: 'Object', subCategory: 'Power Source', description: 'Uses explosive or chemical reactions (firearms, rockets).' },
  { id: 'obj-pwr-elec', name: 'Electrical-Power', section: 'Object', subCategory: 'Power Source', description: 'Requires battery, capacitor, or power grid connection.' },
  { id: 'obj-pwr-aetheric', name: 'Exotic-Power', section: 'Object', subCategory: 'Power Source', aliases: ['Aetheric-Power'], description: 'Powered by non-standard physics (mana, dark energy, vacuum).' },
  { id: 'obj-pwr-kinetic', name: 'Manual-Power', section: 'Object', subCategory: 'Power Source', aliases: ['Kinetic-Power'], description: 'Powered by physical exertion (bows, hammers).' },
  { id: 'obj-pwr-self', name: 'Self-Sustaining-Power', section: 'Object', subCategory: 'Power Source', description: 'Draws power from environment (solar, kinetic harvesting).' },
  { id: 'obj-consumable', name: 'Consumable', section: 'Object', subCategory: 'Lifecycle & Durability', description: 'Single-use; destroyed or depleted upon activation.' },
  { id: 'obj-degradable', name: 'Degradable', section: 'Object', subCategory: 'Lifecycle & Durability', description: 'Loses effectiveness or traits as it takes damage or is used.' },
  { id: 'obj-fragmentary', name: 'Fragmentary', section: 'Object', subCategory: 'Lifecycle & Durability', description: 'Designed to break apart into smaller sub-objects (cluster munitions).' },
  { id: 'obj-permanent', name: 'Permanent', section: 'Object', subCategory: 'Lifecycle & Durability', description: 'High durability; intended to last entire user lifecycle.' },
  { id: 'obj-rechargeable', name: 'Rechargeable', section: 'Object', subCategory: 'Lifecycle & Durability', description: 'Requires downtime window to replenish resource pool.' },
  { id: 'obj-role-cosmetic', name: 'Cosmetic', section: 'Object', subCategory: 'Functional Role', description: 'Provides no mechanical benefit; exists for social or thematic flavor.' },
  { id: 'obj-role-defensive', name: 'Defensive-Role', section: 'Object', subCategory: 'Functional Role', description: 'Primary goal is providing defense traits.' },
  { id: 'obj-role-sensor', name: 'Sensor-Role', section: 'Object', subCategory: 'Functional Role', aliases: ['Information-Role'], description: 'Provides data, mapping, or target tagging without physical impact.' },
  { id: 'obj-role-medical', name: 'Medical-Role', section: 'Object', subCategory: 'Functional Role', aliases: ['Restorative-Role'], description: 'Reverses damage or status effects.' },
  { id: 'obj-role-offensive', name: 'Offensive-Role', section: 'Object', subCategory: 'Functional Role', description: 'Primary goal is inflicting offensive traits.' },
  { id: 'obj-role-utility', name: 'Utility-Role', section: 'Object', subCategory: 'Functional Role', description: 'Facilitates environmental interaction (lockpicks, scanners, torches).' },

  // ── IX. MATERIAL & PHASE (SUBSTANCE) ──────────────────────────────────────
  { id: 'mat-calcified', name: 'Calcified', section: 'Material', subCategory: 'Organic & Biological', description: 'Bone or ivory; high Hardness, vulnerable to Fracturing.' },
  { id: 'mat-cellular', name: 'Cellular', section: 'Material', subCategory: 'Organic & Biological', aliases: ['Fibrous'], description: 'Plant matter or wood; vulnerable to Thermal, resists Electrical.' },
  { id: 'mat-chitinous', name: 'Chitinous', section: 'Material', subCategory: 'Organic & Biological', description: 'Insectile or crustacean shell; Ablative by nature.' },
  { id: 'mat-soft-tissue', name: 'Soft-Tissue', section: 'Material', subCategory: 'Organic & Biological', description: 'Flesh, skin, or organs; highly vulnerable to Slashing and Systemic.' },
  { id: 'mat-ferrous', name: 'Ferrous', section: 'Material', subCategory: 'Metallic & Alloys', description: 'Iron/Steel; high Density, magnetic, prone to Corrosion.' },
  { id: 'mat-non-ferrous', name: 'Non-Ferrous', section: 'Material', subCategory: 'Metallic & Alloys', description: 'Aluminum/Copper; high Conductivity, non-magnetic.' },
  { id: 'mat-super-alloy', name: 'Super-Alloy', section: 'Material', subCategory: 'Metallic & Alloys', description: 'Titanium/Tungsten; extreme Hardness and Thermal resistance.' },
  { id: 'mat-liquid-metal', name: 'Liquid-Metal', section: 'Material', subCategory: 'Metallic & Alloys', description: 'Amorphous metals; immune to Fracturing, vulnerable to Cryogenic.' },
  { id: 'mat-lithic', name: 'Lithic', section: 'Material', subCategory: 'Mineral & Ceramic', description: 'Natural stone; high Hardness, vulnerable to Sonic and Concussive.' },
  { id: 'mat-crystalline', name: 'Crystalline', section: 'Material', subCategory: 'Mineral & Ceramic', description: 'Glass or gems; high Refractive properties, extremely Brittle.' },
  { id: 'mat-ceramic', name: 'Ceramic', section: 'Material', subCategory: 'Mineral & Ceramic', description: 'Industrial heat-shielding; extreme Thermal resistance, low Tensile strength.' },
  { id: 'mat-elastic', name: 'Elastic-Material', section: 'Material', subCategory: 'Synthetic & Polymeric', description: 'Rubber or silicone; immune to Blunt, vulnerable to Thermal.' },
  { id: 'mat-composite', name: 'Composite', section: 'Material', subCategory: 'Synthetic & Polymeric', description: 'Carbon fiber or Kevlar; high strength-to-weight, resists Kinetic.' },
  { id: 'mat-fluidic', name: 'Fluidic', section: 'Material', subCategory: 'Synthetic & Polymeric', aliases: ['Viscous'], description: 'Slimes or gels; immune to Piercing/Slashing, vulnerable to Systemic.' },
  { id: 'mat-hard-light', name: 'Hard-Light', section: 'Material', subCategory: 'Exotic & Energy', description: 'Solidified photons; immune to Physical traits, flickers under Disruptive.' },
  { id: 'mat-plasmic', name: 'Plasmic', section: 'Material', subCategory: 'Exotic & Energy', description: 'Contained high-energy gas; deals Thermal on contact.' },
  { id: 'mat-aetheric', name: 'Aetheric-Substance', section: 'Material', subCategory: 'Exotic & Energy', aliases: ['Spectral'], description: 'Non-corporeal matter; ignored by Kinetic, hit by Psychic/Phasic.' },
  { id: 'mat-data-construct', name: 'Data-Construct', section: 'Material', subCategory: 'Exotic & Energy', description: 'Physicalized code; vulnerable to Cyber/Logic traits.' },
  { id: 'mat-isotopic', name: 'Isotopic', section: 'Material', subCategory: 'Phase & State', aliases: ['Fissile'], description: 'Radioactive materials; inherently carries Radiated trait and heat.' },
  { id: 'mat-nanitic', name: 'Nanitic', section: 'Material', subCategory: 'Phase & State', aliases: ['Swarm'], description: 'Composed of billions of micro-machines; functions as material and agent.' },
  { id: 'mat-super-conductive', name: 'Super-Conductive', section: 'Material', subCategory: 'Phase & State', description: 'Zero electrical resistance; sensitive to Cryogenic shifts.' },
  { id: 'mat-memory-alloy', name: 'Memory-Alloy', section: 'Material', subCategory: 'Phase & State', aliases: ['Self-Healing-Metal'], description: 'Returns to save-point shape when triggered by heat or current.' },
  { id: 'mat-gaseous-aerosol', name: 'Gaseous-Aerosol', section: 'Material', subCategory: 'Phase & State', description: 'Non-solid matter; interacts via Volume/Area and Chemical logic.' },
  { id: 'mat-super-fluid', name: 'Super-Fluid', section: 'Material', subCategory: 'Phase & State', description: 'Zero viscosity; passes through microscopic gaps, ignores Obstructive.' },
  { id: 'mat-phase-shifted', name: 'Phase-Shifted', section: 'Material', subCategory: 'Phase & State', aliases: ['Dimensional-Mat'], description: 'Matter existing partially elsewhere; permanent Phasic trait.' },

  // ── X. CONDITION REGISTRY (STATUS EFFECTS) ────────────────────────────────
  { id: 'cnd-hemorrhaging', name: 'Hemorrhaging', section: 'Status', subCategory: 'Biological Conditions', description: 'Active Vascular loss; lowers HP over time.' },
  { id: 'cnd-septic', name: 'Septic', section: 'Status', subCategory: 'Biological Conditions', description: 'Infection; reduces healing/regeneration efficiency.' },
  { id: 'cnd-envenomed', name: 'Envenomed', section: 'Status', subCategory: 'Biological Conditions', description: 'Active Systemic toxin; causes stat degradation or paralysis.' },
  { id: 'cnd-necrosed', name: 'Necrosed', section: 'Status', subCategory: 'Biological Conditions', description: 'Dead tissue; permanent HP maximum reduction until treated.' },
  { id: 'cnd-traumatized', name: 'Traumatized-Physical', section: 'Status', subCategory: 'Biological Conditions', description: 'Broken limbs or organ failure; severe penalties to Finesse or Movement.' },
  { id: 'cnd-hallucinating', name: 'Hallucinating', section: 'Status', subCategory: 'Biological Conditions', description: 'Perceptual shift; causes missed attacks or friendly fire.' },
  { id: 'cnd-flash-burn', name: 'Flash-Burn', section: 'Status', subCategory: 'Biological Conditions', aliases: ['Desiccation'], description: 'Acute superficial thermal damage; temporary penalty to Systemic/Regenerative checks.' },
  { id: 'cnd-dented', name: 'Dented', section: 'Status', subCategory: 'Mechanical Conditions', aliases: ['Deformed'], description: 'Permanent reduction in Hardness or Evasion.' },
  { id: 'cnd-jammed', name: 'Jammed', section: 'Status', subCategory: 'Mechanical Conditions', description: 'Operational failure; object cannot use Active traits.' },
  { id: 'cnd-overheated', name: 'Overheated', section: 'Status', subCategory: 'Mechanical Conditions', description: 'Thermal limit reached; forces shutdown or deals self-damage.' },
  { id: 'cnd-fractured', name: 'Fractured', section: 'Status', subCategory: 'Mechanical Conditions', description: 'Structural integrity compromised; next Kinetic hit deals double damage.' },
  { id: 'cnd-leaking', name: 'Leaking', section: 'Status', subCategory: 'Mechanical Conditions', description: 'Loss of internal fluids (fuel/hydraulics); leads to System Shutdown.' },
  { id: 'cnd-glitched', name: 'Glitched', section: 'Status', subCategory: 'Electronic Conditions', description: 'Randomized output; Active traits have chance to fail or trigger incorrectly.' },
  { id: 'cnd-infected-digital', name: 'Infected-Digital', section: 'Status', subCategory: 'Electronic Conditions', description: 'Malware/Virus; drains energy or leaks Signature data.' },
  { id: 'cnd-corrupted-data', name: 'Corrupted-Data', section: 'Status', subCategory: 'Electronic Conditions', description: 'Data loss; permanent loss of skills or programmed behaviors.' },
  { id: 'cnd-hijacked', name: 'Hijacked', section: 'Status', subCategory: 'Electronic Conditions', description: 'External control; user loses authority over object.' },
  { id: 'cnd-emp-stunned', name: 'EMP-Stunned', section: 'Status', subCategory: 'Electronic Conditions', description: 'Total electrical lockout; temporary Incapacitation.' },
  { id: 'cnd-ignited', name: 'Ignited', section: 'Status', subCategory: 'Environmental Conditions', description: 'Ongoing Thermal damage; can spread to adjacent materials.' },
  { id: 'cnd-frozen', name: 'Frozen', section: 'Status', subCategory: 'Environmental Conditions', description: 'Complete loss of mobility; material becomes Brittle.' },
  { id: 'cnd-corroding', name: 'Corroding', section: 'Status', subCategory: 'Environmental Conditions', description: 'Ongoing Sunder effect; armor/defense values drop every turn.' },
  { id: 'cnd-phase-locked', name: 'Phase-Locked', section: 'Status', subCategory: 'Environmental Conditions', description: 'Cannot enter or exit Ethereal/Phasic states.' },
  { id: 'cnd-anchored-cnd', name: 'Anchored-State', section: 'Status', subCategory: 'Environmental Conditions', description: 'Cannot be moved by Gravimetric or Kinetic forces.' },
  { id: 'cnd-weightless', name: 'Weightless', section: 'Status', subCategory: 'Environmental Conditions', description: 'Null-gravity; movement is momentum-based only.' },
  { id: 'cnd-broken-morale', name: 'Broken-Morale', section: 'Status', subCategory: 'Mental Conditions', description: 'Target ceases offensive actions and attempts to flee.' },
  { id: 'cnd-suppressed', name: 'Suppressed', section: 'Status', subCategory: 'Mental Conditions', description: 'High Pain/Coercive pressure; reduces rate of action.' },
  { id: 'cnd-berserk', name: 'Berserk', section: 'Status', subCategory: 'Mental Conditions', description: 'Loss of control; forces Active/Melee attacks on nearest target.' },
  { id: 'cnd-stupefied-cnd', name: 'Stupefied-State', section: 'Status', subCategory: 'Mental Conditions', description: 'Total cognitive fog; target cannot take complex actions.' },
  { id: 'cnd-depleted', name: 'Depleted', section: 'Status', subCategory: 'Resource States', description: 'Zero internal fuel/energy; all Active traits disabled.' },
  { id: 'cnd-surged', name: 'Surged', section: 'Status', subCategory: 'Resource States', aliases: ['Overloaded'], description: 'Active traits are 200% effective but deal self-damage.' },
  { id: 'cnd-starved', name: 'Starved', section: 'Status', subCategory: 'Resource States', description: 'Lack of metabolic input; triggers Strain and eventual System Shutdown.' },
  { id: 'cnd-saturated', name: 'Saturated', section: 'Status', subCategory: 'Resource States', description: 'Absorbed maximum substance; drips/radiates substance onto environment.' },
  { id: 'cnd-drained', name: 'Drained', section: 'Status', subCategory: 'Resource States', description: 'Imposes penalty to resource generation without hitting zero.' },
  { id: 'cnd-blinded', name: 'Blinded', section: 'Status', subCategory: 'Sensory States', aliases: ['Sensor-Occluded'], description: 'Sensors non-functional; Homing and Precision traits fail.' },
  { id: 'cnd-deafened', name: 'Deafened', section: 'Status', subCategory: 'Sensory States', aliases: ['Acoustic-Dampened'], description: 'Cannot perceive Sonic data; immune to sonic stun but loses awareness.' },
  { id: 'cnd-flagged', name: 'Flagged', section: 'Status', subCategory: 'Sensory States', aliases: ['Wanted'], description: 'Recognized as Hostile by automated world systems.' },
  { id: 'cnd-authorized', name: 'Authorized', section: 'Status', subCategory: 'Sensory States', description: 'Recognized as Friendly; ignores Obstructive security barriers.' },
  { id: 'cnd-ghosted', name: 'Ghosted', section: 'Status', subCategory: 'Sensory States', description: 'Wiped from local sensor-memory; ignored by AI logic.' },
  { id: 'cnd-incandescent', name: 'Incandescent', section: 'Status', subCategory: 'Phase States', aliases: ['Boiling'], description: 'Transitioning to gas; constant Thermal damage on contact.' },
  { id: 'cnd-sublimated', name: 'Sublimated', section: 'Status', subCategory: 'Phase States', description: 'Skipped liquid to gas; effectively Amorphous and Evasive.' },
  { id: 'cnd-fossilized', name: 'Fossilized', section: 'Status', subCategory: 'Phase States', aliases: ['Calcified-State'], description: 'Hardened to stone; HP is high, but Movement is zero.' },
  { id: 'cnd-brittle-cnd', name: 'Brittle-State', section: 'Status', subCategory: 'Phase States', description: 'Tensile strength gone; next Kinetic hit triggers Fractured.' },
  { id: 'cnd-dilated', name: 'Dilated', section: 'Status', subCategory: 'Temporal States', description: 'Time moves slower; Cycle-Rate doubled, Evasion increased.' },
  { id: 'cnd-accelerated', name: 'Accelerated', section: 'Status', subCategory: 'Temporal States', description: 'Time moves faster; Cycle-Rate halved, takes Entropic damage.' },
  { id: 'cnd-desynced', name: 'Desynced', section: 'Status', subCategory: 'Temporal States', description: 'Slightly out of phase with reality; cannot be hit by Direct attacks.' },
  { id: 'cnd-displaced', name: 'Displaced', section: 'Status', subCategory: 'Temporal States', description: 'Coordinates jittered; appears in multiple places at once (massive Evasion).' },

  // ── XI. ENTITY DEFINITION (LORE & BIOLOGY) ────────────────────────────────
  { id: 'ent-phy-bio', name: 'Biological-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Carbon/silicon life; vulnerable to vascular and systemic traits.' },
  { id: 'ent-phy-digital', name: 'Digital-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Infovore; exists as code; requires hardware host to affect physical space.' },
  { id: 'ent-phy-eldritch', name: 'Eldritch-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Anomalous physics; inherently Memetic or Temporal.' },
  { id: 'ent-phy-ethereal', name: 'Ethereal-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Pure energy or light; inherently Phasic.' },
  { id: 'ent-phy-fungoid', name: 'Fungoid-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Spore-based; focuses on Regenerative and Systemic traits.' },
  { id: 'ent-phy-gaseous', name: 'Gaseous-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Sentient vapor; inherently Amorphous and Evasive.' },
  { id: 'ent-phy-lithic', name: 'Lithic-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Living mineral/crystal; high Hardness, immune to Vascular loss.' },
  { id: 'ent-phy-mechanical', name: 'Mechanical-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Inorganic constructs; relies on electrical fuel and hardened circuitry.' },
  { id: 'ent-phy-synthetic', name: 'Synthetic-Phylum', section: 'Entity', subCategory: 'Phylum', description: 'Hybrid; organic tissue integrated with mechanical hardware.' },

  // 2. Anatomical Configuration
  { id: 'ent-ana-amorphous', name: 'Amorphous-Chassis', section: 'Entity', subCategory: 'Anatomy', description: 'No fixed symmetry; passes through gaps, immune to Fracturing.' },
  { id: 'ent-ana-aquatic', name: 'Aquatic-Chassis', section: 'Entity', subCategory: 'Anatomy', description: 'Streamlined for high-pressure liquid environments.' },
  { id: 'ent-ana-avian', name: 'Avian-Chassis', section: 'Entity', subCategory: 'Anatomy', description: 'Winged structures, hollow bones; high verticality, Brittle.' },
  { id: 'ent-ana-colossal', name: 'Colossal-Scale', section: 'Entity', subCategory: 'Anatomy', description: 'Macro-scale; standard attacks treated as Microscopic.' },
  { id: 'ent-ana-humanoid', name: 'Humanoid', section: 'Entity', subCategory: 'Anatomy', description: 'Two arms, two legs, upright; optimized for Handheld tool use.' },
  { id: 'ent-ana-multiped', name: 'Multiped', section: 'Entity', subCategory: 'Anatomy', description: 'Six or more limbs; high stability, immune to most Knockback.' },
  { id: 'ent-ana-quadruped', name: 'Quadruped', section: 'Entity', subCategory: 'Anatomy', description: 'Horizontal spine, four legs; high Kinetic and Mass-Dependent power.' },
  { id: 'ent-ana-serpentine', name: 'Serpentine', section: 'Entity', subCategory: 'Anatomy', description: 'No limbs, elongated; optimized for Entangling and stealth.' },
  { id: 'ent-ana-sessile', name: 'Sessile', section: 'Entity', subCategory: 'Anatomy', description: 'Rooted/Fixed; cannot move (sentient plants, stationary cores).' },

  // 3. Metabolism & Sustenance
  { id: 'ent-met-aetheric', name: 'Aetheric-Metabolism', section: 'Entity', subCategory: 'Metabolism', description: 'Consumes essence, minds, or souls.' },
  { id: 'ent-met-autotrophic', name: 'Autotrophic', section: 'Entity', subCategory: 'Metabolism', description: 'Draws energy from light (Photosynthetic) or chemicals (Chemosynthetic).' },
  { id: 'ent-met-electric', name: 'Electric-Metabolism', section: 'Entity', subCategory: 'Metabolism', description: 'Requires external power grids or battery swaps.' },
  { id: 'ent-met-heterotrophic', name: 'Heterotrophic', section: 'Entity', subCategory: 'Metabolism', description: 'Consumes other lifeforms (organic matter).' },
  { id: 'ent-met-necrophagic', name: 'Necrophagic', section: 'Entity', subCategory: 'Metabolism', description: 'Feeds specifically on decaying matter.' },
  { id: 'ent-met-parasitic', name: 'Parasitic', section: 'Entity', subCategory: 'Metabolism', description: 'Must be attached to a host to draw sustenance.' },
  { id: 'ent-met-radiotrophic', name: 'Radiotrophic', section: 'Entity', subCategory: 'Metabolism', description: 'Feeds on radiation; heals in Blight zones.' },
  { id: 'ent-met-vacuum', name: 'Vacuum-Sustained', section: 'Entity', subCategory: 'Metabolism', description: 'Draws energy from the void; requires no atmosphere.' },

  // 4. Consciousness & Social Behavior
  { id: 'ent-cog-gestalt', name: 'Gestalt', section: 'Entity', subCategory: 'Consciousness', description: 'Multiple bodies sharing a single consciousness.' },
  { id: 'ent-cog-hive-sub', name: 'Hive-Mind', section: 'Entity', subCategory: 'Consciousness', aliases: ['Subordinate-Mind'], description: 'No self-will; acts on orders from a central node.' },
  { id: 'ent-cog-individual', name: 'Individualist', section: 'Entity', subCategory: 'Consciousness', description: 'Self-aware ego; pursues self-preservation.' },
  { id: 'ent-cog-instinctual', name: 'Instinctual', section: 'Entity', subCategory: 'Consciousness', description: 'Driven by primal needs (hunger/fear); ignores Morale.' },
  { id: 'ent-cog-mimetic', name: 'Mimetic', section: 'Entity', subCategory: 'Consciousness', description: 'Copies behaviors and traits of observed entities.' },
  { id: 'ent-cog-scripted', name: 'Scripted', section: 'Entity', subCategory: 'Consciousness', description: 'Hard-coded IF/THEN logic; immune to Coercive and Subduing.' },
  { id: 'ent-cog-transcendental', name: 'Transcendental', section: 'Entity', subCategory: 'Consciousness', description: 'Higher-dimensional logic; non-linear or narrative goals.' },

  // 5. Sensory Suite
  { id: 'ent-sns-acoustic', name: 'Acoustic-Sense', section: 'Entity', subCategory: 'Sensory Suite', description: 'Perceives via sound/vibrations; ignores Blindness.' },
  { id: 'ent-sns-chemo', name: 'Chemosensory', section: 'Entity', subCategory: 'Sensory Suite', description: 'Extreme chemical tracking and smell.' },
  { id: 'ent-sns-em-radio', name: 'EM-Radio-Sense', section: 'Entity', subCategory: 'Sensory Suite', description: 'Detects data-streams and electrical signals.' },
  { id: 'ent-sns-multi-spectral', name: 'Multi-Spectral', section: 'Entity', subCategory: 'Sensory Suite', description: 'Detects UV to X-ray; no environmental blind spots.' },
  { id: 'ent-sns-optic', name: 'Optic-Sense', section: 'Entity', subCategory: 'Sensory Suite', description: 'Standard visible light spectrum.' },
  { id: 'ent-sns-psionic', name: 'Psionic-Sense', section: 'Entity', subCategory: 'Sensory Suite', description: 'Senses the presence of minds or souls.' },
  { id: 'ent-sns-thermal', name: 'Thermal-Sense', section: 'Entity', subCategory: 'Sensory Suite', description: 'Perceives heat signatures; ignores Visual Cloaking.' },

  // 6. Socio-Legal Standing
  { id: 'ent-leg-contraband', name: 'Contraband', section: 'Entity', subCategory: 'Socio-Legal', description: 'Existence is a crime; triggers immediate hostility from security.' },
  { id: 'ent-leg-indentured', name: 'Indentured', section: 'Entity', subCategory: 'Socio-Legal', description: 'Legally owned or contractually obligated to another entity.' },
  { id: 'ent-leg-non-entity', name: 'Non-Entity', section: 'Entity', subCategory: 'Socio-Legal', description: 'Treated as an object/property; no legal protections.' },
  { id: 'ent-leg-outcast', name: 'Outcast', section: 'Entity', subCategory: 'Socio-Legal', description: 'Recognized but unwelcome; Flagged in civilized zones.' },
  { id: 'ent-leg-sovereign', name: 'Sovereign', section: 'Entity', subCategory: 'Socio-Legal', description: 'Full legal rights and recognized citizenship.' },

  // 7. Social & Contextual
  { id: 'ent-soc-aligned', name: 'Aligned', section: 'Entity', subCategory: 'Social & Contextual', description: 'Loyalty and resource access within a specific faction.' },
  { id: 'ent-soc-diplomatic', name: 'Diplomatic', section: 'Entity', subCategory: 'Social & Contextual', description: 'Exempt from local laws; handled only by Global/Orbital authority.' },
  { id: 'ent-soc-heroic', name: 'Heroic', section: 'Entity', subCategory: 'Social & Contextual', aliases: ['Iconic'], description: 'Generates positive status effects or support from civilian/allied NPCs.' },
  { id: 'ent-soc-infamous', name: 'Infamous', section: 'Entity', subCategory: 'Social & Contextual', aliases: ['Hated'], description: 'Generates negative status effects or hostility from civilian/neutral NPCs.' },
  { id: 'ent-soc-sacred', name: 'Sacred', section: 'Entity', subCategory: 'Social & Contextual', description: 'Protected by religious/cosmic law; harm triggers Retributive effects.' },
  { id: 'ent-soc-vowed', name: 'Vowed', section: 'Entity', subCategory: 'Social & Contextual', aliases: ['Debt-Bonded'], description: 'Compelled by an outside, non-legal oath or mandate.' },

  // 8. Lifecycle & Continuity
  { id: 'ent-lif-asexual', name: 'Asexual', section: 'Entity', subCategory: 'Lifecycle & Continuity', description: 'Self-replication via cloning or budding.' },
  { id: 'ent-lif-eternal', name: 'Eternal', section: 'Entity', subCategory: 'Lifecycle & Continuity', description: 'Does not age; dies only through Hard Structural Damage.' },
  { id: 'ent-lif-manufactured', name: 'Manufactured', section: 'Entity', subCategory: 'Lifecycle & Continuity', description: 'Built in a facility; birth is an assembly process.' },
  { id: 'ent-lif-reincarnating', name: 'Reincarnating', section: 'Entity', subCategory: 'Lifecycle & Continuity', description: 'Consciousness migrates to a new host upon System Shutdown.' },
  { id: 'ent-lif-sexual', name: 'Sexual-Reproduction', section: 'Entity', subCategory: 'Lifecycle & Continuity', description: 'Requires a pair for reproduction.' },
  { id: 'ent-lif-viral', name: 'Viral-Propagation', section: 'Entity', subCategory: 'Lifecycle & Continuity', description: 'Spreads by converting other entities into its own phylum.' },

  // ── XII. SPATIAL & ENVIRONMENTAL (LOCATION LOGIC) ─────────────────────────
  { id: 'loc-scl-city', name: 'City', section: 'Location', subCategory: 'Scale & Density', description: 'Major population hub; high density, full services, complex legal standing.' },
  { id: 'loc-scl-metropolis', name: 'Metropolis', section: 'Location', subCategory: 'Scale & Density', description: 'Large-scale center; highest density, maximum services, high Sovereign/Contraband activity.' },
  { id: 'loc-scl-outpost', name: 'Outpost', section: 'Location', subCategory: 'Scale & Density', aliases: ['Hold'], description: 'Minimal population, military/industrial; focused on single resource.' },
  { id: 'loc-scl-town', name: 'Town', section: 'Location', subCategory: 'Scale & Density', aliases: ['Village'], description: 'Low population, basic services; lower Flagged status enforcement.' },

  // 2. Structure & Function
  { id: 'loc-fnc-dungeon', name: 'Dungeon', section: 'Location', subCategory: 'Structure & Function', aliases: ['Adventure-Site'], description: 'Focus is exploration and combat; contains high-value resources and traps.' },
  { id: 'loc-fnc-district', name: 'District', section: 'Location', subCategory: 'Structure & Function', aliases: ['Ward'], description: 'Subdivision of City/Metropolis applying unique Social & Contextual traits.' },
  { id: 'loc-fnc-fortress', name: 'Fortress', section: 'Location', subCategory: 'Structure & Function', aliases: ['Stronghold'], description: 'Defensive and structural focus; grants ambient Reinforced and Interception traits.' },
  { id: 'loc-fnc-poi', name: 'Point-of-Interest', section: 'Location', subCategory: 'Structure & Function', aliases: ['POI'], description: 'Landmark or unique spot; primarily for Narrative tags.' },
  { id: 'loc-fnc-wildlands', name: 'Wildlands', section: 'Location', subCategory: 'Structure & Function', aliases: ['Untamed'], description: 'Ecological and hazardous; grants ambient Frail/Splintering and Amorphous enemy tags.' },

  // 3. Environmental Status
  { id: 'loc-env-corrupted', name: 'Blight-Zone', section: 'Location', subCategory: 'Environmental Status', aliases: ['Corrupted-Zone'], description: 'Active Radiated/Blight damage applied to all entities without Filtering.' },
  { id: 'loc-env-sealed', name: 'Sealed-Atmosphere', section: 'Location', subCategory: 'Environmental Status', aliases: ['Pressurized-Zone'], description: 'Closed system; requires an atmospheric integrity check.' },
  { id: 'loc-env-submerged', name: 'Submerged-Zone', section: 'Location', subCategory: 'Environmental Status', description: 'Liquid environment; applies penalties to Kinetic and Thermal attacks.' },
  { id: 'loc-env-void', name: 'Zero-G-Void', section: 'Location', subCategory: 'Environmental Status', aliases: ['Vacuum-Zone'], description: 'Null-gravity environment; movement is Momentum-Based only.' },

  // ── XIII. SENSORY (EPISTEMIC PERCEPTION PIPELINE) ──────────────────────────────────
  { id: 'sns-emit-thermal', name: 'Thermal-Signature', section: 'Sensory', subCategory: 'Emission', description: 'Emits significant heat energy; detectable by infrared or thermal sensors.' },
  { id: 'sns-emit-arcane', name: 'Arcane-Signature', section: 'Sensory', subCategory: 'Emission', description: 'Emits magical or mana resonance; detectable by arcane sight or attuned individuals.' },
  { id: 'sns-emit-acoustic', name: 'Acoustic-Signature', section: 'Sensory', subCategory: 'Emission', description: 'Emits significant sound; detectable by seismic or auditory sensors.' },
  { id: 'sns-emit-electromagnetic', name: 'EM-Signature', section: 'Sensory', subCategory: 'Emission', description: 'Emits radio waves or strong magnetic fields; detectable by EM sensors.' },
  { id: 'sns-emit-biological', name: 'Bio-Signature', section: 'Sensory', subCategory: 'Emission', description: 'Emits pheromones, respiration, or heartbeat; detectable by biological senses.' },

  // 2. Sensor Profiles
  { id: 'sns-sense-thermal', name: 'Thermal-Vision', section: 'Sensory', subCategory: 'Sensor', description: 'Ability to perceive Thermal-Signatures; overrides visual obfuscation (smoke, darkness).' },
  { id: 'sns-sense-arcane', name: 'Arcane-Sight', section: 'Sensory', subCategory: 'Sensor', description: 'Ability to perceive Arcane-Signatures; can see invisible magical entities.' },
  { id: 'sns-sense-seismic', name: 'Seismic-Sense', section: 'Sensory', subCategory: 'Sensor', description: 'Ability to perceive Acoustic-Signatures through ground vibrations.' },
  { id: 'sns-sense-em', name: 'EM-Scanner', section: 'Sensory', subCategory: 'Sensor', description: 'Ability to perceive EM-Signatures.' },
  { id: 'sns-sense-true', name: 'True-Sight', section: 'Sensory', subCategory: 'Sensor', description: 'Omniscient or highly-attuned perception; bypasses all mundane and magical obfuscation.' },

  // 3. Obfuscation
  { id: 'sns-mask-optical', name: 'Optical-Camouflage', section: 'Sensory', subCategory: 'Obfuscation', aliases: ['Invisibility'], description: 'Bypasses standard visual perception.' },
  { id: 'sns-mask-thermal', name: 'Cold-Blooded', section: 'Sensory', subCategory: 'Obfuscation', aliases: ['Thermal-Dampening'], description: 'Masks Thermal-Signatures.' },
  { id: 'sns-mask-arcane', name: 'Nondetection', section: 'Sensory', subCategory: 'Obfuscation', description: 'Masks Arcane-Signatures.' },
];

export const TAG_MAP: Map<string, SystemTagDef> = new Map();

for (const tag of TAG_ENCYCLOPEDIA) {
  TAG_MAP.set(tag.name.toLowerCase(), tag);
  TAG_MAP.set(tag.id.toLowerCase(), tag);
  if (tag.aliases) {
    for (const alias of tag.aliases) {
      TAG_MAP.set(alias.toLowerCase(), tag);
    }
  }
}

export function lookupTag(nameOrAlias: string): SystemTagDef | undefined {
  return TAG_MAP.get(nameOrAlias.trim().toLowerCase());
}
