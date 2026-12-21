// @target: /packages/core/src/time/systems/epistemology.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Decouple objective reality from subjective rendering via mathematical sensory lenses across all physical and metaphysical sensory modalities using a 0-5 acuity scale.

import {
  evaluateOpticalRefraction,
  type OpticalRefractionInput,
  type OpticalRefractionResult,
  type OpticsBiasFlag,
} from '../../cognition/optics';
import type { ObserverRole } from '../../knowledge/huginn/chokePoint';
import { TAG_CATALOG_MAP } from '../../tags/tagRegistry';
import type { SensoryChannel } from '../../tags/tagSpec';
import { getTagSpec } from '../../tags/vocabulary';

export type { SensoryChannel };

export const EPISTEMIC_CHANNELS = [
  'direct-evidence',
  'hearsay',
  'inferred',
  'sealed',
  'tool-verified',
] as const;
export type EpistemicChannel = (typeof EPISTEMIC_CHANNELS)[number];
export type EpistemicChannelAcuityMap = Record<EpistemicChannel, number>;

export interface EpistemicChannelVisibilityResult {
  readonly channel: EpistemicChannel;
  readonly visible: boolean;
  readonly acuityMilli: number;
  readonly clarityMilli: number;
  readonly degraded: boolean;
  readonly requiresVerification: boolean;
  readonly optics?: OpticalRefractionResult;
  readonly biasFlag?: OpticsBiasFlag;
}

export type LensType =
  | 'omniscient'
  | 'biological'
  | 'arcane-sight'
  | 'faction-loyalist'
  | 'thermal'
  | 'acoustic'
  | 'chemosensory'
  | 'electromagnetic'
  | 'psionic'
  | 'multi-spectral'
  | 'custom';

export type SenseAcuity = 0 | 1 | 2 | 3 | 4 | 5;

export const SENSE_ACUITY_LABELS: Record<SenseAcuity, string> = {
  0: 'None',
  1: 'Bad',
  2: 'Poor',
  3: 'Normal',
  4: 'Good',
  5: 'Excellent',
};

export const SENSE_ACUITY_DESCRIPTIONS: Record<SenseAcuity, string> = {
  0: 'None: Completely absent or blind/deaf. Zero input registered through this medium.',
  1: 'Bad: Severely degraded. Fails on standard stimuli; requires overwhelming or adjacent sources.',
  2: 'Poor: Impaired. Fine details missing; easily confounded by low-grade stealth or interference.',
  3: 'Normal: Standard baseline acuity under ambient conditions; defeated by standard masks.',
  4: 'Good: Heightened/keen acuity. Senses faint emissions and pierces basic concealment.',
  5: 'Excellent: Apex/hyper-attuned acuity. Penetrates standard cloaking with pinpoint fidelity.',
};

export type SensoryAcuityMap = Record<SensoryChannel, SenseAcuity>;

export const DEFAULT_ACUITY_MAP: SensoryAcuityMap = {
  'true-sight': 0,
  optical: 3,
  acoustic: 3,
  thermal: 0,
  seismic: 0,
  chemosensory: 1,
  arcane: 0,
  electromagnetic: 0,
  psionic: 0,
};

export interface EpistemicLens {
  id: string;
  name: string;
  type: LensType;
  description: string;
  requiredSensors: string[];
  channelAcuity: SensoryAcuityMap;
  epistemicChannelAcuityMilli?: EpistemicChannelAcuityMap;
  observerRole?: ObserverRole;
  clearanceLevel?: string;
  canSeeNormalVision: boolean;
  blinded?: boolean;
}

function clampEpistemicMilli(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1000, Math.round(val)));
}

/**
 * Maps Heimdall observer role/clearance into an EpistemicLens over the 5 abstract
 * epistemic channels (`direct-evidence`, `hearsay`, `inferred`, `sealed`, `tool-verified`)
 * using integer 0..1000 milli acuity.
 */
export function deriveHeimdallEpistemicLens(
  observer: string,
  role: ObserverRole,
  options: { clearance?: string; tags?: readonly string[] } = {},
): EpistemicLens {
  const clearance = (options.clearance ?? '').trim().toLowerCase();
  const isElevatedRole =
    role === 'writing-assistant' ||
    role === 'vault-assistant' ||
    role === 'world-assistant' ||
    role === 'narrator' ||
    clearance === 'faction' ||
    clearance === 'elevated';
  const baseAcuity: EpistemicChannelAcuityMap =
    role === 'creator'
      ? {
        'direct-evidence': 1000,
        'tool-verified': 1000,
        inferred: 1000,
        hearsay: 1000,
        sealed: 1000,
      }
      : isElevatedRole
        ? {
          'direct-evidence': 850,
          'tool-verified': 900,
          inferred: 700,
          hearsay: 600,
          sealed: 250,
        }
        : {
          'direct-evidence': 700,
          'tool-verified': 800,
          inferred: 450,
          hearsay: 350,
          sealed: 0,
        };

  if (options.tags && options.tags.length > 0) {
    const tagSet = new Set(options.tags.map((t) => t.toLowerCase()));
    if (tagSet.has('verified-observer') || tagSet.has('tool-access')) {
      baseAcuity['tool-verified'] = clampEpistemicMilli(baseAcuity['tool-verified'] + 150);
    }
    if (tagSet.has('high-skepticism')) {
      baseAcuity.hearsay = clampEpistemicMilli(baseAcuity.hearsay - 150);
    }
  }

  const sensoryLevel: SenseAcuity =
    role === 'creator' ? 5 : isElevatedRole ? 4 : 3;

  return {
    id: `lens-heimdall-${role}-${observer.toLowerCase().replace(/[^a-z0-9:_-]+/g, '-')}`,
    name: `Heimdall (${role})`,
    type: role === 'creator' ? 'omniscient' : isElevatedRole ? 'faction-loyalist' : 'custom',
    description: `Heimdall observer lens for role="${role}" over abstract epistemic channels (0..1000 milli).`,
    requiredSensors: role === 'creator' ? ['sns-sense-true'] : [],
    channelAcuity: {
      'true-sight': role === 'creator' ? 5 : 0,
      optical: sensoryLevel,
      acoustic: sensoryLevel,
      thermal: 0,
      seismic: 0,
      chemosensory: 0,
      arcane: role === 'creator' ? 5 : 0,
      electromagnetic: role === 'creator' ? 5 : 0,
      psionic: role === 'creator' ? 5 : 0,
    },
    epistemicChannelAcuityMilli: baseAcuity,
    observerRole: role,
    ...(clearance ? { clearanceLevel: clearance } : {}),
    canSeeNormalVision: true,
  };
}

/**
 * Evaluates partial visibility over an abstract epistemic channel using integer 0..1000 milli math.
 */
export function evaluateEpistemicChannelVisibility(
  lens: EpistemicLens,
  channel: EpistemicChannel,
  requiredAcuityMilli = 500,
  opticsInput?: OpticalRefractionInput,
): EpistemicChannelVisibilityResult {
  const req = Math.max(1, clampEpistemicMilli(requiredAcuityMilli));
  const acuityMilli = clampEpistemicMilli(
    lens.epistemicChannelAcuityMilli?.[channel] ??
      (lens.type === 'omniscient' ? 1000 : channel === 'sealed' ? 0 : 500),
  );
  const visible = channel === 'sealed' ? acuityMilli >= Math.max(500, req) : acuityMilli >= 200;
  const clarityMilli = visible ? clampEpistemicMilli(Math.floor((acuityMilli * 1000) / Math.max(req, 1000))) : 0;
  const degraded = visible && acuityMilli < req;
  const optics = opticsInput ? evaluateOpticalRefraction(opticsInput) : undefined;
  const biasFlag = optics?.biasFlag;
  const requiresVerification =
    !visible ||
    degraded ||
    channel === 'hearsay' ||
    channel === 'inferred' ||
    Boolean(optics && optics.biasFlag !== 'none');
  return {
    channel,
    visible,
    acuityMilli,
    clarityMilli,
    degraded,
    requiresVerification,
    ...(optics ? { optics, biasFlag } : {}),
  };
}

export const LENS_CATALOG: EpistemicLens[] = [
  {
    id: 'lens-dm',
    name: 'Director / Omniscient Observer',
    type: 'omniscient',
    description: 'Perfect information. Sees all tags, states, and invisible entities across all realms.',
    requiredSensors: ['sns-sense-true'],
    channelAcuity: {
      'true-sight': 5,
      optical: 5,
      thermal: 5,
      acoustic: 5,
      seismic: 5,
      chemosensory: 5,
      arcane: 5,
      electromagnetic: 5,
      psionic: 5,
    },
    canSeeNormalVision: true,
  },
  {
    id: 'lens-human',
    name: 'Mundane Observer (Humanoid)',
    type: 'biological',
    description: 'Standard optical and ambient hearing (Level 3). Defeated by optical camouflage, magical silence, and darkness.',
    requiredSensors: ['ent-sns-optic', 'ent-sns-acoustic'],
    channelAcuity: {
      'true-sight': 0,
      optical: 3,
      acoustic: 3,
      thermal: 0,
      seismic: 1,
      chemosensory: 1,
      arcane: 0,
      electromagnetic: 0,
      psionic: 0,
    },
    canSeeNormalVision: true,
  },
  {
    id: 'lens-predator',
    name: 'Thermal Predator',
    type: 'thermal',
    description: 'Apex infrared perception (Level 5). Blind to normal visible light; detects heat signatures and body temperatures.',
    requiredSensors: ['sns-sense-thermal'],
    channelAcuity: {
      'true-sight': 0,
      optical: 0,
      thermal: 5,
      acoustic: 3,
      seismic: 3,
      chemosensory: 2,
      arcane: 0,
      electromagnetic: 1,
      psionic: 0,
    },
    canSeeNormalVision: false,
  },
  {
    id: 'lens-mage',
    name: 'Metaphysical / Resonance Attuned',
    type: 'arcane-sight',
    description: 'Perceives energetic resonances, fields, and active weave patterns (Level 5) in addition to standard optical sight (Level 3).',
    requiredSensors: ['sns-sense-arcane', 'ent-sns-optic'],
    channelAcuity: {
      'true-sight': 0,
      optical: 3,
      acoustic: 3,
      thermal: 0,
      seismic: 0,
      chemosensory: 1,
      arcane: 5,
      electromagnetic: 0,
      psionic: 2,
    },
    canSeeNormalVision: true,
  },
  {
    id: 'lens-hound',
    name: 'Chemosensory Tracker (Hound / Beast)',
    type: 'chemosensory',
    description: 'Apex chemical, pheromone, and scent tracking (Level 5) with keen hearing (Level 4). Modest vision (Level 2).',
    requiredSensors: ['ent-sns-chemo', 'ent-sns-acoustic'],
    channelAcuity: {
      'true-sight': 0,
      optical: 2,
      acoustic: 4,
      thermal: 1,
      seismic: 3,
      chemosensory: 5,
      arcane: 0,
      electromagnetic: 0,
      psionic: 1,
    },
    canSeeNormalVision: true,
  },
  {
    id: 'lens-bat',
    name: 'Echolocator / Seismic (Blind Subterranean)',
    type: 'acoustic',
    description: 'Completely blind (Level 0). Uses hyper-frequency acoustics (Level 5) and seismic ground vibrations (Level 4) to navigate.',
    requiredSensors: ['ent-sns-acoustic', 'sns-sense-seismic'],
    channelAcuity: {
      'true-sight': 0,
      optical: 0,
      acoustic: 5,
      seismic: 4,
      thermal: 0,
      chemosensory: 2,
      arcane: 0,
      electromagnetic: 0,
      psionic: 0,
    },
    canSeeNormalVision: false,
    blinded: true,
  },
  {
    id: 'lens-cyber',
    name: 'Cybernetic Scanner (Multi-Spectral)',
    type: 'multi-spectral',
    description: 'High-grade electromagnetic scanning (Level 5), thermal imaging (Level 4), and enhanced optical telemetry (Level 4).',
    requiredSensors: ['ent-sns-multi-spectral', 'sns-sense-em', 'sns-sense-thermal'],
    channelAcuity: {
      'true-sight': 0,
      optical: 4,
      acoustic: 3,
      thermal: 4,
      seismic: 2,
      chemosensory: 0,
      arcane: 0,
      electromagnetic: 5,
      psionic: 0,
    },
    canSeeNormalVision: true,
  },
  {
    id: 'lens-psion',
    name: 'Psionic Seer (Mind Reader)',
    type: 'psionic',
    description: 'Hyper-attuned cognitive resonance (Level 5). Directly senses conscious minds; blind to automata and mindless constructs.',
    requiredSensors: ['ent-sns-psionic'],
    channelAcuity: {
      'true-sight': 0,
      optical: 3,
      acoustic: 3,
      thermal: 0,
      seismic: 0,
      chemosensory: 1,
      arcane: 2,
      electromagnetic: 0,
      psionic: 5,
    },
    canSeeNormalVision: true,
  },
];

/**
 * Opt-in everyday EpistemicLens presets.
 * IMPORTANT: `lens-owner` intentionally strips `type: 'omniscient'` and sets
 * `true-sight: 0` / `sealed: 0` so ALL everyday presets remain subject to Heimdall checks.
 */
export const EVERYDAY_LENS_PRESETS: readonly EpistemicLens[] = [
  {
    id: 'lens-owner',
    name: 'Workspace Owner (Heimdall-Gated)',
    type: 'custom',
    description: 'Primary everyday observer with high direct/tool acuity, non-omniscient and subject to Heimdall seal checks.',
    requiredSensors: [],
    channelAcuity: {
      'true-sight': 0,
      optical: 4,
      acoustic: 4,
      thermal: 0,
      seismic: 1,
      chemosensory: 2,
      arcane: 0,
      electromagnetic: 0,
      psionic: 0,
    },
    epistemicChannelAcuityMilli: {
      'direct-evidence': 1000,
      'tool-verified': 1000,
      inferred: 800,
      hearsay: 500,
      sealed: 0,
    },
    observerRole: 'vault-assistant',
    canSeeNormalVision: true,
  },
  {
    id: 'lens-household',
    name: 'Household Member',
    type: 'custom',
    description: 'Shared household observer with full everyday direct access and zero sealed-vault visibility.',
    requiredSensors: [],
    channelAcuity: {
      'true-sight': 0,
      optical: 3,
      acoustic: 3,
      thermal: 0,
      seismic: 1,
      chemosensory: 1,
      arcane: 0,
      electromagnetic: 0,
      psionic: 0,
    },
    epistemicChannelAcuityMilli: {
      'direct-evidence': 900,
      'tool-verified': 750,
      inferred: 600,
      hearsay: 500,
      sealed: 0,
    },
    observerRole: 'user',
    canSeeNormalVision: true,
  },
  {
    id: 'lens-work',
    name: 'Work / Collaborator',
    type: 'custom',
    description: 'Scoped collaborator observer focused on shared work evidence; zero sealed-vault visibility.',
    requiredSensors: [],
    channelAcuity: {
      'true-sight': 0,
      optical: 3,
      acoustic: 3,
      thermal: 0,
      seismic: 0,
      chemosensory: 0,
      arcane: 0,
      electromagnetic: 0,
      psionic: 0,
    },
    epistemicChannelAcuityMilli: {
      'direct-evidence': 800,
      'tool-verified': 900,
      inferred: 550,
      hearsay: 350,
      sealed: 0,
    },
    observerRole: 'agent',
    canSeeNormalVision: true,
  },
  {
    id: 'lens-guest',
    name: 'Guest / External Observer',
    type: 'biological',
    description: 'Minimal external observer seeing only public-facing direct observations; zero sealed-vault visibility.',
    requiredSensors: [],
    channelAcuity: {
      'true-sight': 0,
      optical: 3,
      acoustic: 3,
      thermal: 0,
      seismic: 0,
      chemosensory: 1,
      arcane: 0,
      electromagnetic: 0,
      psionic: 0,
    },
    epistemicChannelAcuityMilli: {
      'direct-evidence': 600,
      'tool-verified': 400,
      inferred: 250,
      hearsay: 250,
      sealed: 0,
    },
    observerRole: 'external',
    canSeeNormalVision: true,
  },
];

export function resolveEverydayLens(id: string): EpistemicLens | undefined {
  const clean = String(id ?? '').trim().toLowerCase();
  if (!clean) return undefined;
  const found = EVERYDAY_LENS_PRESETS.find((lens) => lens.id === clean);
  if (!found) return undefined;
  return {
    ...found,
    requiredSensors: [...found.requiredSensors],
    channelAcuity: { ...found.channelAcuity },
    ...(found.epistemicChannelAcuityMilli
      ? { epistemicChannelAcuityMilli: { ...found.epistemicChannelAcuityMilli } }
      : {}),
  };
}

export type SenseClarity = 'none' | 'faint' | 'clear' | 'pinpoint';

export interface ChannelPerceptionResult {
  channel: SensoryChannel;
  acuity: SenseAcuity;
  acuityLabel: string;
  perceived: boolean;
  clarity: SenseClarity;
  notes: string;
}

export interface PerceivedEntity {
  isVisible: boolean;
  perceivedChannels: SensoryChannel[];
  channelResults: Partial<Record<SensoryChannel, ChannelPerceptionResult>>;
  highestClarity: SenseClarity;
  highestAcuity: SenseAcuity;
  obfuscatedTags: string[];
  falseTags: string[];
  degradedName?: string;
  primaryChannel?: SensoryChannel;
}

function parseTagAcuity(tag: string, prefix: string): SenseAcuity | null {
  if (tag.startsWith(`${prefix}:`)) {
    const rawVal = parseInt(tag.split(':')[1], 10);
    if (!isNaN(rawVal) && rawVal >= 0 && rawVal <= 5) {
      return rawVal as SenseAcuity;
    }
  }
  return null;
}

export function deriveEntityLens(entityTags: string[], entityName: string = 'Entity'): EpistemicLens {
  const tags = new Set(entityTags.map((t) => t.toLowerCase()));
  const rawTagList = entityTags.map((t) => t.toLowerCase());

  const hasTrueSight = tags.has('sns-sense-true') || tags.has('true-sight') || tags.has('omniscient');
  if (hasTrueSight) {
    return {
      id: `lens-entity-${entityName.toLowerCase().replace(/\s+/g, '-')}`,
      name: `${entityName} (True-Sight)`,
      type: 'omniscient',
      description: 'Omniscient transcendent perception.',
      requiredSensors: ['sns-sense-true'],
      channelAcuity: {
        'true-sight': 5,
        optical: 5,
        thermal: 5,
        acoustic: 5,
        seismic: 5,
        chemosensory: 5,
        arcane: 5,
        electromagnetic: 5,
        psionic: 5,
      },
      epistemicChannelAcuityMilli: {
        'direct-evidence': 1000,
        'tool-verified': 1000,
        inferred: 1000,
        hearsay: 1000,
        sealed: 1000,
      },
      canSeeNormalVision: true,
    };
  }

  const isBlinded = tags.has('cnd-blinded') || tags.has('blind') || tags.has('blinded');
  const isDeafened = tags.has('cnd-deafened') || tags.has('deafened') || tags.has('deaf');

  const acuity: SensoryAcuityMap = {
    'true-sight': 0,
    optical: 0,
    acoustic: 0,
    thermal: 0,
    seismic: 0,
    chemosensory: 0,
    arcane: 0,
    electromagnetic: 0,
    psionic: 0,
  };

  if (!isBlinded) {
    const hasNoEyes = tags.has('eyeless') || tags.has('ooze');
    if (!hasNoEyes || tags.has('ent-sns-optic')) {
      acuity.optical = 3;

      if (tags.has('hawk-eye') || tags.has('eagle-eye') || tags.has('keen-vision') || tags.has('sharp-eyes')) {
        acuity.optical = 4;
      }
      if (tags.has('apex-predator-vision') || tags.has('sniper-optics') || tags.has('hyper-vision')) {
        acuity.optical = 5;
      }
      if (tags.has('poor-eyesight') || tags.has('nearsighted') || tags.has('myopic')) {
        acuity.optical = 2;
      }
      if (tags.has('dim-vision') || tags.has('bad-eyesight') || tags.has('cataracts')) {
        acuity.optical = 1;
      }
    }
  }

  if (!isDeafened) {
    acuity.acoustic = 3;

    if (tags.has('keen-hearing') || tags.has('sharp-ears') || tags.has('ent-sns-acoustic') || tags.has('beast') || tags.has('canine')) {
      acuity.acoustic = 4;
    }
    if (tags.has('echolocation') || tags.has('sonar') || tags.has('biosonar') || tags.has('bat-hearing')) {
      acuity.acoustic = 5;
    }
    if (tags.has('hard-of-hearing') || tags.has('tinnitus')) {
      acuity.acoustic = 2;
    }
    if (tags.has('near-deaf') || tags.has('bad-hearing')) {
      acuity.acoustic = 1;
    }
  }

  if (tags.has('sns-sense-thermal') || tags.has('ent-sns-thermal') || tags.has('thermal-vision') || tags.has('thermal-sense') || tags.has('infrared')) {
    acuity.thermal = 4;
    if (tags.has('predator') || tags.has('hyper-thermal') || tags.has('pit-viper')) {
      acuity.thermal = 5;
    }
  } else if (tags.has('ent-sns-multi-spectral') || tags.has('multi-spectral')) {
    acuity.thermal = 4;
  }

  if (tags.has('ent-sns-chemo') || tags.has('chemosensory') || tags.has('scent') || tags.has('hound') || tags.has('predator') || tags.has('wolf') || tags.has('canine')) {
    acuity.chemosensory = 4;
    if (tags.has('bloodhound') || tags.has('tracker') || tags.has('shark-smell')) {
      acuity.chemosensory = 5;
    }
  } else if (tags.has('humanoid') || tags.has('living')) {
    acuity.chemosensory = 1;
  }

  if (tags.has('sns-sense-arcane') || tags.has('arcane-sight') || tags.has('mage') || tags.has('wizard') || tags.has('sorcerer') || tags.has('witch')) {
    acuity.arcane = 4;
    if (tags.has('archmage') || tags.has('avatar') || tags.has('mystic-seer')) {
      acuity.arcane = 5;
    }
  } else if (tags.has('apprentice') || tags.has('mana-sensitive')) {
    acuity.arcane = 2;
  }

  if (tags.has('sns-sense-seismic') || tags.has('seismic-sense') || tags.has('tremorsense')) {
    acuity.seismic = 4;
    if (tags.has('burrowing') || tags.has('earth-elemental') || tags.has('subterranean-apex')) {
      acuity.seismic = 5;
    }
  } else if (!tags.has('flying') && (tags.has('beast') || tags.has('reptile'))) {
    acuity.seismic = 2;
  } else if (!tags.has('flying')) {
    acuity.seismic = 1;
  }

  if (tags.has('sns-sense-em') || tags.has('ent-sns-em-radio') || tags.has('em-scanner') || tags.has('machine') || tags.has('drone') || tags.has('synthetic') || tags.has('cybernetic')) {
    acuity.electromagnetic = 4;
    if (tags.has('military-sensor') || tags.has('sigint') || tags.has('radar-array')) {
      acuity.electromagnetic = 5;
    }
  } else if (tags.has('ent-sns-multi-spectral')) {
    acuity.electromagnetic = 4;
  }

  if (tags.has('ent-sns-psionic') || tags.has('psionic-sense') || tags.has('telepath') || tags.has('psion') || tags.has('mind-flayer')) {
    acuity.psionic = 4;
    if (tags.has('overmind') || tags.has('elder-brain') || tags.has('master-telepath')) {
      acuity.psionic = 5;
    }
  } else if (tags.has('sentient') || tags.has('sensitive')) {
    acuity.psionic = 1;
  }

  for (const t of rawTagList) {
    const optVal = parseTagAcuity(t, 'ent-sns-optic') ?? parseTagAcuity(t, 'optical') ?? parseTagAcuity(t, 'optic');
    if (optVal !== null) acuity.optical = optVal;

    const acVal = parseTagAcuity(t, 'ent-sns-acoustic') ?? parseTagAcuity(t, 'acoustic') ?? parseTagAcuity(t, 'hearing');
    if (acVal !== null) acuity.acoustic = acVal;

    const thVal = parseTagAcuity(t, 'sns-sense-thermal') ?? parseTagAcuity(t, 'thermal');
    if (thVal !== null) acuity.thermal = thVal;

    const chVal = parseTagAcuity(t, 'ent-sns-chemo') ?? parseTagAcuity(t, 'chemo') ?? parseTagAcuity(t, 'scent');
    if (chVal !== null) acuity.chemosensory = chVal;

    const arVal = parseTagAcuity(t, 'sns-sense-arcane') ?? parseTagAcuity(t, 'arcane');
    if (arVal !== null) acuity.arcane = arVal;

    const seVal = parseTagAcuity(t, 'sns-sense-seismic') ?? parseTagAcuity(t, 'seismic');
    if (seVal !== null) acuity.seismic = seVal;

    const emVal = parseTagAcuity(t, 'sns-sense-em') ?? parseTagAcuity(t, 'em');
    if (emVal !== null) acuity.electromagnetic = emVal;

    const psiVal = parseTagAcuity(t, 'ent-sns-psionic') ?? parseTagAcuity(t, 'psionic');
    if (psiVal !== null) acuity.psionic = psiVal;
  }

  const requiredSensors: string[] = [];
  for (const t of rawTagList) {
    if (t.startsWith('sns-sense-') || t.startsWith('ent-sns-')) {
      if (!requiredSensors.includes(t)) requiredSensors.push(t);
    }
  }

  if (acuity.optical >= 2 && !requiredSensors.includes('ent-sns-optic')) requiredSensors.push('ent-sns-optic');
  if (acuity.acoustic >= 2 && !requiredSensors.includes('ent-sns-acoustic')) requiredSensors.push('ent-sns-acoustic');
  if (acuity.thermal >= 2 && !requiredSensors.includes('sns-sense-thermal')) requiredSensors.push('sns-sense-thermal');
  if (acuity.chemosensory >= 2 && !requiredSensors.includes('ent-sns-chemo')) requiredSensors.push('ent-sns-chemo');
  if (acuity.arcane >= 2 && !requiredSensors.includes('sns-sense-arcane')) requiredSensors.push('sns-sense-arcane');
  if (acuity.seismic >= 2 && !requiredSensors.includes('sns-sense-seismic')) requiredSensors.push('sns-sense-seismic');
  if (acuity.electromagnetic >= 2 && !requiredSensors.includes('sns-sense-em')) requiredSensors.push('sns-sense-em');
  if (acuity.psionic >= 2 && !requiredSensors.includes('ent-sns-psionic')) requiredSensors.push('ent-sns-psionic');

  return {
    id: `lens-entity-${entityName.toLowerCase().replace(/\s+/g, '-')}`,
    name: `${entityName} Perspective`,
    type: 'custom',
    description: `Dynamic sensory lens for ${entityName} with calibrated 0-5 acuity levels.`,
    requiredSensors,
    channelAcuity: acuity,
    epistemicChannelAcuityMilli: {
      'direct-evidence': 700,
      'tool-verified': 750,
      inferred: 500,
      hearsay: 400,
      sealed: 0,
    },
    canSeeNormalVision: acuity.optical >= 2,
    blinded: isBlinded || acuity.optical === 0,
  };
}

function getTargetMaskRating(channel: SensoryChannel, tagSet: Set<string>): number {
  switch (channel) {
    case 'optical': {
      if (tagSet.has('greater-invisibility') || tagSet.has('sns-mask-optical:5') || tagSet.has('perfect-camouflage')) return 5;
      if (tagSet.has('active-camouflage') || tagSet.has('refractive-cloak') || tagSet.has('sns-mask-optical:4')) return 4;
      if (tagSet.has('sns-mask-optical') || tagSet.has('optical-camouflage') || tagSet.has('invisibility')) return 3;
      if (tagSet.has('stealth') || tagSet.has('cloaked') || tagSet.has('ghillie-suit') || tagSet.has('shadow-blend')) return 2;
      if (tagSet.has('faint-camo') || tagSet.has('low-profile') || tagSet.has('dim-light')) return 1;
      return 0;
    }
    case 'thermal': {
      if (tagSet.has('sns-mask-thermal:5') || tagSet.has('cryo-sealed')) return 5;
      if (tagSet.has('sns-mask-thermal') || tagSet.has('cold-blooded') || tagSet.has('thermal-dampening') || tagSet.has('exoskeleton-insulation')) return 4;
      if (tagSet.has('chilled') || tagSet.has('cool-skinned')) return 3;
      return 0;
    }
    case 'acoustic': {
      if (tagSet.has('sns-mask-acoustic:5') || tagSet.has('absolute-silence')) return 5;
      if (tagSet.has('zone-of-silence') || tagSet.has('sns-mask-acoustic') || tagSet.has('silenced') || tagSet.has('cnd-ghosted')) return 4;
      if (tagSet.has('silent') || tagSet.has('padded-feet') || tagSet.has('sneaking')) return 3;
      if (tagSet.has('muffled')) return 2;
      return 0;
    }
    case 'seismic': {
      if (tagSet.has('flying') || tagSet.has('levitating') || tagSet.has('ethereal') || tagSet.has('intangible')) return 5;
      if (tagSet.has('feather-fall') || tagSet.has('hovering') || tagSet.has('sns-mask-seismic') || tagSet.has('damped-stride')) return 4;
      if (tagSet.has('light-step')) return 3;
      return 0;
    }
    case 'chemosensory': {
      if (tagSet.has('sns-mask-chemo:5') || tagSet.has('scent-erased') || tagSet.has('vacuum-sealed')) return 5;
      if (tagSet.has('sns-mask-chemo') || tagSet.has('airtight') || tagSet.has('scentless') || tagSet.has('deodorized')) return 4;
      if (tagSet.has('mud-covered') || tagSet.has('perfumed-mask')) return 3;
      return 0;
    }
    case 'arcane': {
      if (tagSet.has('sns-mask-arcane:5') || tagSet.has('mind-blank') || tagSet.has('antimagic-field')) return 5;
      if (tagSet.has('sns-mask-arcane') || tagSet.has('nondetection') || tagSet.has('spell-warded') || tagSet.has('mana-dampened')) return 4;
      if (tagSet.has('minor-shroud')) return 3;
      return 0;
    }
    case 'electromagnetic': {
      if (tagSet.has('sns-mask-em:5') || tagSet.has('superconducting-cage')) return 5;
      if (tagSet.has('sns-mask-em') || tagSet.has('faraday-shielded') || tagSet.has('emp-dampened') || tagSet.has('signal-scrambler')) return 4;
      if (tagSet.has('low-emission')) return 3;
      return 0;
    }
    case 'psionic': {
      if (tagSet.has('mindless') || tagSet.has('construct') || tagSet.has('automaton') || tagSet.has('mind-blank')) return 5;
      if (tagSet.has('sns-mask-psionic') || tagSet.has('iron-will') || tagSet.has('mind-shielded') || tagSet.has('psionic-barrier')) return 4;
      if (tagSet.has('meditating') || tagSet.has('disciplined-thought')) return 3;
      return 0;
    }
    case 'true-sight':
      return 0;
  }
}

function getTargetEmissionStrength(channel: SensoryChannel, tagSet: Set<string>): number {
  switch (channel) {
    case 'optical':
      if (tagSet.has('blinding') || tagSet.has('luminous') || tagSet.has('radiant')) return 5;
      if (tagSet.has('glowing') || tagSet.has('bright')) return 4;
      return 3;
    case 'thermal':
      if (tagSet.has('inferno') || tagSet.has('sun-hot') || tagSet.has('molten')) return 5;
      if (tagSet.has('sns-emit-thermal') || tagSet.has('plasma') || tagSet.has('fire')) return 4;
      if (tagSet.has('living') || tagSet.has('beast') || tagSet.has('humanoid') || tagSet.has('warm-blooded')) return 3;
      if (tagSet.has('lukewarm') || tagSet.has('faint-heat')) return 2;
      return 0;
    case 'acoustic':
      if (tagSet.has('thunderous') || tagSet.has('explosion') || tagSet.has('siren')) return 5;
      if (tagSet.has('sns-emit-acoustic') || tagSet.has('acoustic-signature') || tagSet.has('hostile') || tagSet.has('aggressive') || tagSet.has('combat')) return 4;
      if (tagSet.has('beast') || tagSet.has('machine') || tagSet.has('action')) return 3;
      if (tagSet.has('moving') || tagSet.has('running') || tagSet.has('talking')) return 2;
      return 0;
    case 'seismic':
      if (tagSet.has('colossal') || tagSet.has('earthquake') || tagSet.has('titan')) return 5;
      if (tagSet.has('large') || tagSet.has('heavy') || tagSet.has('construct') || tagSet.has('tread-vehicle')) return 4;
      if (tagSet.has('beast') || tagSet.has('hostile') || tagSet.has('combat') || tagSet.has('sns-emit-acoustic')) return 3;
      if (tagSet.has('moving') || tagSet.has('running')) return 2;
      return 0;
    case 'chemosensory':
      if (tagSet.has('putrid') || tagSet.has('overpowering-scent') || tagSet.has('skunk')) return 5;
      if (tagSet.has('sns-emit-biological') || tagSet.has('bleeding') || tagSet.has('blood') || tagSet.has('pheromones')) return 4;
      if (tagSet.has('living') || tagSet.has('beast') || tagSet.has('organic') || tagSet.has('flesh') || tagSet.has('humanoid')) return 3;
      if (tagSet.has('faint-scent')) return 2;
      return 0;
    case 'arcane':
      if (tagSet.has('artifact') || tagSet.has('deity') || tagSet.has('planar-rift')) return 5;
      if (tagSet.has('sns-emit-arcane') || tagSet.has('spell') || tagSet.has('magic') || tagSet.has('enchanted') || tagSet.has('mana')) return 4;
      if (tagSet.has('celestial') || tagSet.has('fiend') || tagSet.has('undead') || tagSet.has('leyline')) return 3;
      if (tagSet.has('faint-aura')) return 2;
      return 0;
    case 'electromagnetic':
      if (tagSet.has('emp-burst') || tagSet.has('lightning-rod') || tagSet.has('power-plant')) return 5;
      if (tagSet.has('sns-emit-electromagnetic') || tagSet.has('em-signature') || tagSet.has('lightning') || tagSet.has('plasma') || tagSet.has('shield-active')) return 4;
      if (tagSet.has('machine') || tagSet.has('robot') || tagSet.has('synth') || tagSet.has('cybernetic')) return 3;
      if (tagSet.has('battery') || tagSet.has('micro-circuit')) return 2;
      return 0;
    case 'psionic':
      if (tagSet.has('psionic-god') || tagSet.has('psychic-storm') || tagSet.has('hive-mind')) return 5;
      if (tagSet.has('psionic') || tagSet.has('telepath') || tagSet.has('mind-blast')) return 4;
      if (tagSet.has('sentient') || tagSet.has('conscious') || tagSet.has('humanoid') || tagSet.has('beast')) return 3;
      if (tagSet.has('simple-mind') || tagSet.has('vermin')) return 2;
      return 0;
    case 'true-sight':
      return 5;
  }
}

export function evaluatePerception(entityTags: string[], lens: EpistemicLens): PerceivedEntity {
  const tags = entityTags.map((t) => t.toLowerCase());
  const tagSet = new Set(tags);

  const trueSightAcuity = lens.channelAcuity?.['true-sight'] ?? (lens.type === 'omniscient' ? 5 : 0);
  if (trueSightAcuity >= 5) {
    const channelResults: Partial<Record<SensoryChannel, ChannelPerceptionResult>> = {
      'true-sight': {
        channel: 'true-sight',
        acuity: 5,
        acuityLabel: 'Excellent',
        perceived: true,
        clarity: 'pinpoint',
        notes: 'True-Sight pierces all physical, magical, and psychic obfuscation.',
      },
    };
    return {
      isVisible: true,
      perceivedChannels: ['true-sight'],
      channelResults,
      highestClarity: 'pinpoint',
      highestAcuity: 5,
      obfuscatedTags: [],
      falseTags: [],
      primaryChannel: 'true-sight',
    };
  }

  const perceivedChannels: SensoryChannel[] = [];
  const channelResults: Partial<Record<SensoryChannel, ChannelPerceptionResult>> = {};
  const obfuscatedTags: string[] = [];
  let highestClarity: SenseClarity = 'none';
  let highestAcuity: SenseAcuity = 0;

  const modalities: SensoryChannel[] = [
    'optical',
    'thermal',
    'acoustic',
    'seismic',
    'chemosensory',
    'arcane',
    'electromagnetic',
    'psionic',
  ];

  for (const channel of modalities) {
    let acuity: SenseAcuity = lens.channelAcuity?.[channel] ?? 0;

    if (channel === 'optical' && lens.blinded) {
      acuity = 0;
    }
    if (!lens.channelAcuity) {
      if (channel === 'optical' && !lens.canSeeNormalVision) acuity = 0;
      if (channel === 'thermal' && lens.requiredSensors.includes('sns-sense-thermal')) acuity = 4;
      if (channel === 'arcane' && lens.requiredSensors.includes('sns-sense-arcane')) acuity = 4;
      if (channel === 'acoustic' && lens.requiredSensors.includes('ent-sns-acoustic')) acuity = 4;
      if (channel === 'chemosensory' && lens.requiredSensors.includes('ent-sns-chemo')) acuity = 4;
      if (channel === 'seismic' && lens.requiredSensors.includes('sns-sense-seismic')) acuity = 4;
      if (channel === 'electromagnetic' && (lens.requiredSensors.includes('sns-sense-em') || lens.requiredSensors.includes('ent-sns-em-radio'))) acuity = 4;
      if (channel === 'psionic' && lens.requiredSensors.includes('ent-sns-psionic')) acuity = 4;
    }

    const acuityLabel = SENSE_ACUITY_LABELS[acuity];

    if (acuity === 0) {
      channelResults[channel] = {
        channel,
        acuity: 0,
        acuityLabel: 'None',
        perceived: false,
        clarity: 'none',
        notes: `No sensory receptor or organ for ${channel}.`,
      };
      continue;
    }

    const emission = getTargetEmissionStrength(channel, tagSet);
    const mask = getTargetMaskRating(channel, tagSet);

    if (emission === 0) {
      channelResults[channel] = {
        channel,
        acuity,
        acuityLabel,
        perceived: false,
        clarity: 'none',
        notes: `Target does not emit detectable ${channel} signatures.`,
      };
      continue;
    }

    if (acuity === 1) {
      if (emission >= 4 && mask === 0) {
        perceivedChannels.push(channel);
        if (highestClarity === 'none') highestClarity = 'faint';
        if (acuity > highestAcuity) highestAcuity = acuity;
        channelResults[channel] = {
          channel,
          acuity,
          acuityLabel,
          perceived: true,
          clarity: 'faint',
          notes: `Bad acuity (1) caught overwhelming emission (${emission}/5).`,
        };
      } else {
        channelResults[channel] = {
          channel,
          acuity,
          acuityLabel,
          perceived: false,
          clarity: 'none',
          notes: `Bad acuity (1) failed: emission (${emission}/5) too weak or masked (${mask}/5).`,
        };
      }
      continue;
    }

    if (acuity === 2) {
      if (mask >= 2) {
        channelResults[channel] = {
          channel,
          acuity,
          acuityLabel,
          perceived: false,
          clarity: 'none',
          notes: `Poor acuity (2) defeated by concealment / mask rating (${mask}/5).`,
        };
      } else if (emission < 3) {
        channelResults[channel] = {
          channel,
          acuity,
          acuityLabel,
          perceived: false,
          clarity: 'none',
          notes: `Poor acuity (2) could not register faint emission (${emission}/5).`,
        };
      } else {
        perceivedChannels.push(channel);
        if (highestClarity === 'none') highestClarity = 'faint';
        if (acuity > highestAcuity) highestAcuity = acuity;
        channelResults[channel] = {
          channel,
          acuity,
          acuityLabel,
          perceived: true,
          clarity: 'faint',
          notes: 'Poor acuity (2) registered target presence with degraded detail.',
        };
      }
      continue;
    }

    if (acuity <= mask) {
      channelResults[channel] = {
        channel,
        acuity,
        acuityLabel,
        perceived: false,
        clarity: 'none',
        notes: `${acuityLabel} acuity (${acuity}/5) defeated by mask rating (${mask}/5).`,
      };
      continue;
    }

    let clarity: SenseClarity = 'clear';
    let notes = '';

    if (acuity === 5 && mask === 5) {
      clarity = 'faint';
      notes = 'Apex acuity (5) barely detected faint resonance through impenetrable mask (5).';
    } else if (acuity - mask >= 2 || acuity === 5) {
      clarity = 'pinpoint';
      notes = `${acuityLabel} acuity (${acuity}/5) decisively pierced mask (${mask}/5) with pinpoint fidelity.`;
    } else {
      clarity = 'clear';
      notes = `${acuityLabel} acuity (${acuity}/5) cleanly detected target through minor concealment (${mask}/5).`;
    }

    perceivedChannels.push(channel);
    if (acuity > highestAcuity) highestAcuity = acuity;

    if (clarity === 'pinpoint') {
      highestClarity = 'pinpoint';
    } else if (clarity === 'clear' && highestClarity !== 'pinpoint') {
      highestClarity = 'clear';
    } else if (clarity === 'faint' && highestClarity === 'none') {
      highestClarity = 'faint';
    }

    channelResults[channel] = {
      channel,
      acuity,
      acuityLabel,
      perceived: true,
      clarity,
      notes,
    };
  }

  const arcaneAcuity = lens.channelAcuity?.arcane ?? 0;
  const emAcuity = lens.channelAcuity?.electromagnetic ?? 0;
  const psionicAcuity = lens.channelAcuity?.psionic ?? 0;

  tags.forEach((t) => {
    const def = TAG_CATALOG_MAP.get(t);
    const vocabSpec = getTagSpec(t);
    const perceptionRule = vocabSpec?.family === 'world' ? vocabSpec.world?.perception : undefined;

    if (perceptionRule && perceptionRule.channel !== 'optical') {
      const channelAcuity = lens.channelAcuity?.[perceptionRule.channel] ?? 0;
      if (channelAcuity < perceptionRule.minAcuity) {
        obfuscatedTags.push(t);
        return;
      }
    }

    if (arcaneAcuity < 3 && (def?.category === 'Magic' || t.includes('arcane') || t.includes('magic'))) {
      obfuscatedTags.push(t);
    } else if (emAcuity < 3 && (t.startsWith('sns-emit-em') || t.includes('cybernetic') || t.includes('circuit'))) {
      obfuscatedTags.push(t);
    } else if (psionicAcuity < 3 && (t.includes('psionic') || t.includes('telepathic'))) {
      obfuscatedTags.push(t);
    }
  });

  const isVisible = perceivedChannels.length > 0;
  const primaryChannel = perceivedChannels[0];

  return {
    isVisible,
    perceivedChannels,
    channelResults,
    highestClarity,
    highestAcuity,
    obfuscatedTags,
    falseTags: [],
    degradedName: !isVisible ? undefined : highestClarity === 'faint' ? 'Vague Presence' : undefined,
    primaryChannel,
  };
}

export function evaluateEntityPerception(
  observerTags: string[],
  targetTags: string[],
  observerName?: string,
): PerceivedEntity {
  const lens = deriveEntityLens(observerTags, observerName);
  return evaluatePerception(targetTags, lens);
}
