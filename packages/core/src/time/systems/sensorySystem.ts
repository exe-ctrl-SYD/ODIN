// @target: /packages/core/src/time/systems/sensorySystem.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Model the 0-5 sensory acuity scale across physical senses and compute environmental attenuation and behavioral predictions.

export type PhysicalSense = 'sight' | 'sound' | 'smell' | 'taste' | 'touch';

export const SENSORY_SIGNATURE_ALIASES: Record<string, PhysicalSense> = Object.assign(
  Object.create(null) as Record<string, PhysicalSense>,
  {
    sight: 'sight',
    visual: 'sight',
    optical: 'sight',
    vision: 'sight',
    light: 'sight',
    chromatic: 'sight',
    infrared: 'sight',
    ultraviolet: 'sight',
    screen: 'sight',
    glare: 'sight',
    sound: 'sound',
    auditory: 'sound',
    acoustic: 'sound',
    audio: 'sound',
    sonic: 'sound',
    vibration: 'sound',
    voice: 'sound',
    alarm: 'sound',
    ring: 'sound',
    noise: 'sound',
    smell: 'smell',
    olfactory: 'smell',
    scent: 'smell',
    odor: 'smell',
    aroma: 'smell',
    chemosensory: 'smell',
    smoke: 'smell',
    gas: 'smell',
    fragrance: 'smell',
    taste: 'taste',
    gustatory: 'taste',
    flavor: 'taste',
    palate: 'taste',
    bitter: 'taste',
    sweet: 'taste',
    sour: 'taste',
    salty: 'taste',
    umami: 'taste',
    touch: 'touch',
    tactile: 'touch',
    haptic: 'touch',
    thermal: 'touch',
    temperature: 'touch',
    pressure: 'touch',
    texture: 'touch',
    seismic: 'touch',
    kinetic: 'touch',
    pain: 'touch',
  },
);

export function resolveSensorySignatureAlias(raw: string): PhysicalSense | null {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/^sns-/, '')
    .replace(/^sense:/, '');
  if (!cleaned) return null;
  return Object.prototype.hasOwnProperty.call(SENSORY_SIGNATURE_ALIASES, cleaned)
    ? SENSORY_SIGNATURE_ALIASES[cleaned]
    : null;
}

export function normalizeSensorySignatures(tags: readonly string[]): PhysicalSense[] {
  const out: PhysicalSense[] = [];
  const seen = new Set<PhysicalSense>();
  for (const tag of tags) {
    const resolved = resolveSensorySignatureAlias(tag);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      out.push(resolved);
    }
  }
  return out;
}

export type SensoryLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface SensoryLevelInfo {
  level: SensoryLevel;
  name: string;
  shortLabel: string;
  description: string;
  multiplierMilli: number;
}

export const SENSORY_SCALE: Record<SensoryLevel, SensoryLevelInfo> = {
  0: {
    level: 0,
    name: 'None',
    shortLabel: '0 - None',
    description: 'Complete absence or non-functioning organ. Zero signal received through this medium.',
    multiplierMilli: 0,
  },
  1: {
    level: 1,
    name: 'Bad',
    shortLabel: '1 - Bad',
    description: 'Severely degraded. Fails on standard stimuli; requires overwhelming or adjacent sources.',
    multiplierMilli: 350,
  },
  2: {
    level: 2,
    name: 'Poor',
    shortLabel: '2 - Poor',
    description: 'Impaired. Fine details missing; easily deceived by ambient noise, shadows, or light cover.',
    multiplierMilli: 700,
  },
  3: {
    level: 3,
    name: 'Normal',
    shortLabel: '3 - Normal',
    description: 'Standard baseline mortal perception under ambient environmental conditions.',
    multiplierMilli: 1000,
  },
  4: {
    level: 4,
    name: 'Good',
    shortLabel: '4 - Good',
    description: 'Keen and honed acuity. Senses faint emissions, distant murmurs, and concealed traces.',
    multiplierMilli: 1300,
  },
  5: {
    level: 5,
    name: 'Excellent',
    shortLabel: '5 - Excellent',
    description: 'Apex / hyper-attuned acuity. Pinpoint fidelity; penetrates cloaks and subterfuge.',
    multiplierMilli: 1600,
  },
};

export interface EntitySensoryProfile {
  entityId?: string;
  sight: SensoryLevel;
  sound: SensoryLevel;
  smell: SensoryLevel;
  taste: SensoryLevel;
  touch: SensoryLevel;
  specialTraits?: string[];
}

export interface EnvironmentalSensoryConditions {
  lighting?: 'pitch_black' | 'dim' | 'normal' | 'bright' | 'blinding';
  ambientNoise?: 'silent' | 'quiet' | 'normal' | 'loud' | 'cacophony';
  atmosphere?: 'clear' | 'fog' | 'heavy_smoke' | 'noxious_fumes';
  temperature?: 'extreme_cold' | 'cold' | 'temperate' | 'scorching';
  distanceToSubject?: number;
}

export interface SensoryStimulus {
  type?: 'visual' | 'auditory' | 'olfactory' | 'gustatory' | 'tactile' | 'multimodal';
  visualIntensityMilli?: number;
  auditoryIntensityMilli?: number;
  olfactoryIntensityMilli?: number;
  gustatoryIntensityMilli?: number;
  tactileIntensityMilli?: number;
  pendingTbdCount?: number;
  epistemicClarityMilli?: number;
  isHostileSign?: boolean;
  isNoxiousOrToxic?: boolean;
  isAmbushAttempt?: boolean;
  isFoodOrPotion?: boolean;
}

export interface SenseModalityReadout {
  sense: PhysicalSense;
  rawLevel: SensoryLevel;
  effectiveAcuityMilli: number;
  detected: boolean;
  clarityMilli: number;
  description: string;
}

export interface BehaviorPrediction {
  sensoryCertaintyMilli: number;
  reactionLatencyMs: number;
  ambushVulnerabilityMilli: number;
  perceivedThreatScore: number;
  paranoiaBiasMilli: number;
  shouldTriggerTbdVerification: boolean;
  tbdVerificationPriorityMilli: number;
  predictedAction:
    | '@ACT:verify_tbd'
    | '@ACT:audit_sources'
    | '@ACT:attack_ranged'
    | '@ACT:attack_melee'
    | '@ACT:defend_brace'
    | '@ACT:flee'
    | '@ACT:scan_perimeter'
    | '@ACT:ambush'
    | '@ACT:consume_safe'
    | '@ACT:discard_toxin'
    | '@ACT:track_scent'
    | '@ACT:idle_vigilant';
  actionUtilityModifiers: Record<string, number>;
  readouts: Record<PhysicalSense, SenseModalityReadout>;
  rationale: string;
}

const MILLI_MAX = 1000;
function clampMilli(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(MILLI_MAX, Math.round(val)));
}

export class SensorySystem {
  public static createDefaultProfile(entityId?: string): EntitySensoryProfile {
    return {
      entityId,
      sight: 3,
      sound: 3,
      smell: 3,
      taste: 3,
      touch: 3,
      specialTraits: [],
    };
  }

  public static clampLevel(level: number): SensoryLevel {
    if (isNaN(level) || level <= 0) return 0;
    if (level >= 5) return 5;
    return Math.round(level) as SensoryLevel;
  }

  public static setAcuity(
    profile: EntitySensoryProfile,
    sense: PhysicalSense,
    level: number,
  ): EntitySensoryProfile {
    return {
      ...profile,
      [sense]: this.clampLevel(level),
    };
  }

  public static getAcuity(profile: EntitySensoryProfile, sense: PhysicalSense): SensoryLevel {
    return profile[sense] ?? 3;
  }

  public static deriveProfileFromTags(tags: string[], entityId?: string): EntitySensoryProfile {
    const profile = this.createDefaultProfile(entityId);
    const lowerTags = tags.map((t) => t.toLowerCase().trim());
    const specialTraits: string[] = [];

    for (const tag of lowerTags) {
      const match = tag.match(/^sns-(sight|sound|smell|taste|touch)-([0-5])$/);
      if (match) {
        const sense = match[1] as PhysicalSense;
        const level = parseInt(match[2], 10) as SensoryLevel;
        profile[sense] = level;
        continue;
      }

      if (tag === 'blind' || tag === 'eyeless') profile.sight = 0;
      else if (tag === 'nearsighted' || tag === 'cataracts' || tag === 'tunnel-vision') profile.sight = 1;
      else if (tag === 'poor-vision' || tag === 'impaired-sight') profile.sight = 2;
      else if (tag === 'keen-eyes' || tag === 'hawk-eyed' || tag === 'sharp-vision') profile.sight = 4;
      else if (tag === 'apex-vision' || tag === 'eagle-vision' || tag === 'telescopic-sight') profile.sight = 5;

      if (tag === 'deaf' || tag === 'earless') profile.sound = 0;
      else if (tag === 'hard-of-hearing' || tag === 'ringing-ears') profile.sound = 1;
      else if (tag === 'muffled-hearing' || tag === 'dulled-hearing') profile.sound = 2;
      else if (tag === 'keen-hearing' || tag === 'sharp-ears' || tag === 'hound-ears') profile.sound = 4;
      else if (tag === 'echolocation' || tag === 'sonar-hearing' || tag === 'apex-hearing') {
        profile.sound = 5;
        specialTraits.push('echolocation');
      }

      if (tag === 'anosmic' || tag === 'noseless') profile.smell = 0;
      else if (tag === 'dulled-scent' || tag === 'congested') profile.smell = 1;
      else if (tag === 'poor-scent') profile.smell = 2;
      else if (tag === 'keen-scent' || tag === 'hound-nose' || tag === 'scent-tracker') {
        profile.smell = 4;
        specialTraits.push('scent-tracker');
      } else if (tag === 'bloodhound-scent' || tag === 'apex-olfaction' || tag === 'chemoreceptor') {
        profile.smell = 5;
        specialTraits.push('bloodhound-scent');
      }

      if (tag === 'ageusic' || tag === 'tongueless') profile.taste = 0;
      else if (tag === 'dulled-palate' || tag === 'numb-tongue') profile.taste = 1;
      else if (tag === 'poor-taste') profile.taste = 2;
      else if (tag === 'gourmet-palate' || tag === 'poison-taster' || tag === 'keen-taste') {
        profile.taste = 4;
        specialTraits.push('poison-taster');
      } else if (tag === 'molecular-gustation' || tag === 'apex-taste') profile.taste = 5;

      if (tag === 'numb' || tag === 'anesthetic' || tag === 'nerve-dead') profile.touch = 0;
      else if (tag === 'calloused' || tag === 'dulled-nerves') profile.touch = 1;
      else if (tag === 'poor-touch') profile.touch = 2;
      else if (tag === 'sensitive-skin' || tag === 'keen-touch' || tag === 'tactile-master') profile.touch = 4;
      else if (tag === 'tremorsense' || tag === 'seismic-touch' || tag === 'apex-tactile') {
        profile.touch = 5;
        specialTraits.push('tremorsense');
      }

      if (tag === 'darkvision' || tag === 'night-vision') specialTraits.push('darkvision');
    }

    profile.specialTraits = Array.from(new Set(specialTraits));
    return profile;
  }

  public static serializeToTags(profile: EntitySensoryProfile): string[] {
    const senses: PhysicalSense[] = ['sight', 'sound', 'smell', 'taste', 'touch'];
    const result = senses.map((s) => `sns-${s}-${profile[s]}`);
    if (profile.specialTraits) {
      for (const t of profile.specialTraits) {
        if (!result.includes(t)) result.push(t);
      }
    }
    return result;
  }

  public static calculateEffectiveAcuity(
    profile: EntitySensoryProfile,
    conditions: EnvironmentalSensoryConditions = {},
  ): Record<PhysicalSense, number> {
    const hasDarkvision = profile.specialTraits?.includes('darkvision');
    const hasEcholocation = profile.specialTraits?.includes('echolocation');
    const hasTremorsense = profile.specialTraits?.includes('tremorsense');

    // Integer 0..1000 milli scale (level 0..5 -> 0, 200, 400, 600, 800, 1000).
    let sightModMilli = 0;
    if (conditions.lighting === 'pitch_black') sightModMilli -= hasDarkvision ? 100 : 600;
    else if (conditions.lighting === 'dim') sightModMilli -= hasDarkvision ? 0 : 200;
    else if (conditions.lighting === 'blinding') sightModMilli -= 400;

    if (conditions.atmosphere === 'fog') sightModMilli -= 300;
    else if (conditions.atmosphere === 'heavy_smoke') sightModMilli -= 500;

    let soundModMilli = 0;
    if (conditions.ambientNoise === 'cacophony') soundModMilli -= 500;
    else if (conditions.ambientNoise === 'loud') soundModMilli -= 240;
    else if (conditions.ambientNoise === 'silent') soundModMilli += 100;

    let smellModMilli = 0;
    if (conditions.atmosphere === 'noxious_fumes') smellModMilli -= 500;
    else if (conditions.atmosphere === 'heavy_smoke') smellModMilli -= 300;

    let touchModMilli = 0;
    if (conditions.temperature === 'extreme_cold') touchModMilli -= 300;
    else if (conditions.temperature === 'scorching') touchModMilli -= 160;

    if (hasTremorsense) touchModMilli += 200;
    if (hasEcholocation && soundModMilli < 0) soundModMilli = Math.trunc(soundModMilli / 2);

    return {
      sight: profile.sight === 0 ? 0 : clampMilli(profile.sight * 200 + sightModMilli),
      sound: profile.sound === 0 ? 0 : clampMilli(profile.sound * 200 + soundModMilli),
      smell: profile.smell === 0 ? 0 : clampMilli(profile.smell * 200 + smellModMilli),
      taste: profile.taste * 200,
      touch: profile.touch === 0 ? 0 : clampMilli(profile.touch * 200 + touchModMilli),
    };
  }

  public static predictBehavior(
    profile: EntitySensoryProfile,
    stimulus: SensoryStimulus = { type: 'multimodal' },
    conditions: EnvironmentalSensoryConditions = {},
    baseThreatLevel = 3,
  ): BehaviorPrediction {
    const effective = this.calculateEffectiveAcuity(profile, conditions);

    const visIntMilli = clampMilli(stimulus.visualIntensityMilli ?? 700);
    const audIntMilli = clampMilli(stimulus.auditoryIntensityMilli ?? 700);
    const olfIntMilli = clampMilli(stimulus.olfactoryIntensityMilli ?? 300);
    const gusIntMilli = clampMilli(stimulus.gustatoryIntensityMilli ?? 100);
    const tacIntMilli = clampMilli(stimulus.tactileIntensityMilli ?? 300);

    const sightClarityMilli = clampMilli(Math.floor((effective.sight * visIntMilli * 1300) / (MILLI_MAX * MILLI_MAX)));
    const soundClarityMilli = clampMilli(Math.floor((effective.sound * audIntMilli * 1300) / (MILLI_MAX * MILLI_MAX)));
    const smellClarityMilli = clampMilli(Math.floor((effective.smell * olfIntMilli * 1400) / (MILLI_MAX * MILLI_MAX)));
    const tasteClarityMilli = clampMilli(Math.floor((effective.taste * gusIntMilli * 1500) / (MILLI_MAX * MILLI_MAX)));
    const touchClarityMilli = clampMilli(Math.floor((effective.touch * tacIntMilli * 1400) / (MILLI_MAX * MILLI_MAX)));

    const readouts: Record<PhysicalSense, SenseModalityReadout> = {
      sight: {
        sense: 'sight',
        rawLevel: profile.sight,
        effectiveAcuityMilli: effective.sight,
        detected: sightClarityMilli >= 200,
        clarityMilli: sightClarityMilli,
        description: `Visual acuity Level ${profile.sight} (effectiveMilli: ${effective.sight}). Clarity: ${Math.round(sightClarityMilli / 10)}%`,
      },
      sound: {
        sense: 'sound',
        rawLevel: profile.sound,
        effectiveAcuityMilli: effective.sound,
        detected: soundClarityMilli >= 200,
        clarityMilli: soundClarityMilli,
        description: `Auditory acuity Level ${profile.sound} (effectiveMilli: ${effective.sound}). Clarity: ${Math.round(soundClarityMilli / 10)}%`,
      },
      smell: {
        sense: 'smell',
        rawLevel: profile.smell,
        effectiveAcuityMilli: effective.smell,
        detected: smellClarityMilli >= 200,
        clarityMilli: smellClarityMilli,
        description: `Olfactory acuity Level ${profile.smell} (effectiveMilli: ${effective.smell}). Clarity: ${Math.round(smellClarityMilli / 10)}%`,
      },
      taste: {
        sense: 'taste',
        rawLevel: profile.taste,
        effectiveAcuityMilli: effective.taste,
        detected: tasteClarityMilli >= 200,
        clarityMilli: tasteClarityMilli,
        description: `Gustatory acuity Level ${profile.taste} (effectiveMilli: ${effective.taste}). Clarity: ${Math.round(tasteClarityMilli / 10)}%`,
      },
      touch: {
        sense: 'touch',
        rawLevel: profile.touch,
        effectiveAcuityMilli: effective.touch,
        detected: touchClarityMilli >= 200,
        clarityMilli: touchClarityMilli,
        description: `Somatosensory acuity Level ${profile.touch} (effectiveMilli: ${effective.touch}). Clarity: ${Math.round(touchClarityMilli / 10)}%`,
      },
    };

    const dominantClarityMilli = Math.max(sightClarityMilli, soundClarityMilli, smellClarityMilli, touchClarityMilli);
    const multimodalSupportMilli = Math.floor(
      (sightClarityMilli * 350 + soundClarityMilli * 350 + smellClarityMilli * 150 + touchClarityMilli * 150) / MILLI_MAX,
    );
    const rawCertaintyMilli = Math.floor((dominantClarityMilli * 650 + multimodalSupportMilli * 350) / MILLI_MAX);
    const sensoryCertaintyMilli =
      stimulus.epistemicClarityMilli !== undefined
        ? clampMilli(Math.floor((rawCertaintyMilli + clampMilli(stimulus.epistemicClarityMilli)) / 2))
        : clampMilli(rawCertaintyMilli);

    const meanAcuityMilli = Math.floor((effective.sight + effective.sound + effective.touch) / 3);
    const latencyBase = 120;
    const latencyLag = Math.max(0, Math.floor(((MILLI_MAX - meanAcuityMilli) * 1100) / MILLI_MAX));
    const reactionLatencyMs = Math.round(latencyBase + latencyLag);

    const vigilanceMilli = Math.floor(
      (effective.sound * 450 + effective.sight * 350 + effective.touch * 150 + effective.smell * 50) / MILLI_MAX,
    );
    const ambushVulnerabilityMilli = Math.max(
      50,
      Math.min(MILLI_MAX, MILLI_MAX - Math.floor((vigilanceMilli * 850) / MILLI_MAX)),
    );

    const pendingTbdCount = Math.max(0, Math.trunc(stimulus.pendingTbdCount ?? 0));
    const unverifiedNoise = soundClarityMilli > 250 && sightClarityMilli < 250;
    const unverifiedScent = smellClarityMilli > 300 && sightClarityMilli < 200;
    let paranoiaBiasMilli = 0;
    if (unverifiedNoise) paranoiaBiasMilli += 400;
    if (unverifiedScent) paranoiaBiasMilli += 300;
    if (effective.sight <= 200 && baseThreatLevel > 2) paranoiaBiasMilli += 300;
    if (pendingTbdCount > 0 && sensoryCertaintyMilli < 700) {
      paranoiaBiasMilli += Math.min(400, pendingTbdCount * 150);
    }
    paranoiaBiasMilli = clampMilli(paranoiaBiasMilli);

    // Repurpose paranoiaBiasMilli into an active [TBD] verification trigger.
    const shouldTriggerTbdVerification =
      paranoiaBiasMilli >= 300 || (pendingTbdCount > 0 && sensoryCertaintyMilli < 650);
    const tbdVerificationPriorityMilli = shouldTriggerTbdVerification
      ? clampMilli(Math.max(paranoiaBiasMilli, Math.min(MILLI_MAX, 350 + pendingTbdCount * 150)))
      : 0;

    const perceivedThreatScore = Math.round(
      Math.min(10, Math.max(1, baseThreatLevel + Math.floor((paranoiaBiasMilli * 35) / 10000))),
    );

    const actionMods: Record<string, number> = {
      '@ACT:verify_tbd': 0,
      '@ACT:audit_sources': 0,
      '@ACT:attack_ranged': 0,
      '@ACT:attack_melee': 0,
      '@ACT:defend_brace': 0,
      '@ACT:flee': 0,
      '@ACT:scan_perimeter': 0,
      '@ACT:ambush': 0,
      '@ACT:consume_safe': 0,
      '@ACT:discard_toxin': 0,
      '@ACT:track_scent': 0,
    };

    if (effective.sight >= 800) actionMods['@ACT:attack_ranged'] += Math.floor(((effective.sight - 600) * 15) / 200);
    else if (effective.sight <= 400) actionMods['@ACT:attack_ranged'] -= Math.floor(((600 - effective.sight) * 25) / 200);

    if (effective.touch >= 800) actionMods['@ACT:attack_melee'] += 12;
    if (effective.touch <= 200) actionMods['@ACT:attack_melee'] -= 15;

    if (shouldTriggerTbdVerification) {
      actionMods['@ACT:verify_tbd'] += Math.round((tbdVerificationPriorityMilli * 60) / MILLI_MAX);
      actionMods['@ACT:audit_sources'] += Math.round((tbdVerificationPriorityMilli * 45) / MILLI_MAX);
      actionMods['@ACT:defend_brace'] += Math.round((paranoiaBiasMilli * 35) / MILLI_MAX);
      actionMods['@ACT:scan_perimeter'] += Math.round((paranoiaBiasMilli * 25) / MILLI_MAX);
      if (baseThreatLevel >= 4) {
        actionMods['@ACT:flee'] += Math.round((paranoiaBiasMilli * 40) / MILLI_MAX);
      }
    }

    if (effective.sight >= 800 || effective.sound >= 800) {
      actionMods['@ACT:scan_perimeter'] += 15;
      actionMods['@ACT:ambush'] += 20;
    }

    if (effective.smell >= 800) {
      actionMods['@ACT:track_scent'] += Math.floor(((effective.smell - 600) * 25) / 200);
    }

    if (stimulus.isFoodOrPotion) {
      if (stimulus.isNoxiousOrToxic) {
        if (effective.smell >= 800 || effective.taste >= 600) {
          actionMods['@ACT:discard_toxin'] += 50;
          actionMods['@ACT:consume_safe'] -= 60;
        } else {
          actionMods['@ACT:consume_safe'] += 20;
        }
      } else {
        actionMods['@ACT:consume_safe'] += 25;
      }
    }

    let predictedAction: BehaviorPrediction['predictedAction'] = '@ACT:idle_vigilant';
    let rationale = '';

    if (stimulus.isFoodOrPotion) {
      if (actionMods['@ACT:discard_toxin'] > 30) {
        predictedAction = '@ACT:discard_toxin';
        rationale = `Keen chemical senses (Smell Level ${profile.smell}, Taste Level ${profile.taste}) detected toxic taint in the substance; entity rejects and discards it.`;
      } else {
        predictedAction = '@ACT:consume_safe';
        rationale = 'Substance appears palatable; sensory inspection confirms safe consumption profile.';
      }
    } else if (shouldTriggerTbdVerification && pendingTbdCount > 0) {
      predictedAction = '@ACT:verify_tbd';
      rationale = `Active [TBD] verification triggered (paranoiaBiasMilli=${paranoiaBiasMilli}, pendingTbdCount=${pendingTbdCount}, certaintyMilli=${sensoryCertaintyMilli}); entity prioritizes evidence verification before committing.`;
    } else if (paranoiaBiasMilli >= 500 && baseThreatLevel >= 3) {
      predictedAction = '@ACT:flee';
      rationale = `Impaired vision (Sight Level ${profile.sight}) in adverse conditions combined with unverified signals raised paranoiaBiasMilli=${paranoiaBiasMilli}; entity retreats and flags verification.`;
    } else if (unverifiedNoise || paranoiaBiasMilli > 250) {
      predictedAction = '@ACT:audit_sources';
      rationale = `Unverified signals detected (Sound Level ${profile.sound}, paranoiaBiasMilli=${paranoiaBiasMilli}); entity audits sources before escalating.`;
    } else if (effective.sight >= 800 && stimulus.isHostileSign) {
      predictedAction = '@ACT:attack_ranged';
      rationale = `Keen optical acuity (Sight Level ${profile.sight}) confirmed target coordinates with ${Math.round(sightClarityMilli / 10)}% certainty; entity engages with precision ranged attack.`;
    } else if (effective.touch >= 800 && stimulus.isHostileSign) {
      predictedAction = '@ACT:attack_melee';
      rationale = `Superior somatosensory reflexes (Touch Level ${profile.touch}) grant close-quarters spatial dominance; entity engages in direct melee.`;
    } else if (effective.smell >= 800 && !readouts.sight.detected) {
      predictedAction = '@ACT:track_scent';
      rationale = `Target is visually concealed, but sharp olfaction (Smell Level ${profile.smell}) picked up scent trail; entity initiates tracking routine.`;
    } else if (effective.sound >= 800 || effective.sight >= 800) {
      predictedAction = '@ACT:scan_perimeter';
      rationale = 'Heightened senses maintain wide-spectrum situational vigilance; entity conducts active perimeter scan.';
    } else {
      predictedAction = '@ACT:idle_vigilant';
      rationale = 'Sensory readings remain baseline (Normal Level 3); entity maintains standard passive watchfulness.';
    }

    return {
      sensoryCertaintyMilli,
      reactionLatencyMs,
      ambushVulnerabilityMilli,
      perceivedThreatScore,
      paranoiaBiasMilli,
      shouldTriggerTbdVerification,
      tbdVerificationPriorityMilli,
      predictedAction,
      actionUtilityModifiers: actionMods,
      readouts,
      rationale,
    };
  }

  public static applySensoryModifiers(
    actionId: string,
    baseUtility: number,
    profile: EntitySensoryProfile,
    conditions: EnvironmentalSensoryConditions = {},
    stimulus: SensoryStimulus = {},
  ): number {
    const prediction = this.predictBehavior(profile, stimulus, conditions);
    const mod = prediction.actionUtilityModifiers[actionId] ?? 0;
    return Math.max(0, baseUtility + mod);
  }
}
