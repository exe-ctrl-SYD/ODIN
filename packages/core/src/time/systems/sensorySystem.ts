// @target: /packages/core/src/time/systems/sensorySystem.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Model the 0-5 sensory acuity scale across physical senses and compute environmental attenuation and behavioral predictions.

export type PhysicalSense = 'sight' | 'sound' | 'smell' | 'taste' | 'touch';

export type SensoryLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface SensoryLevelInfo {
  level: SensoryLevel;
  name: string;
  shortLabel: string;
  description: string;
  multiplier: number;
  colorClass: string;
  badgeClass: string;
}

export const SENSORY_SCALE: Record<SensoryLevel, SensoryLevelInfo> = {
  0: {
    level: 0,
    name: 'None',
    shortLabel: '0 - None',
    description: 'Complete absence or non-functioning organ. Zero signal received through this medium.',
    multiplier: 0.0,
    colorClass: 'text-slate-500',
    badgeClass: 'bg-slate-900/80 text-slate-400 border-slate-700/60',
  },
  1: {
    level: 1,
    name: 'Bad',
    shortLabel: '1 - Bad',
    description: 'Severely degraded. Fails on standard stimuli; requires overwhelming or adjacent sources.',
    multiplier: 0.35,
    colorClass: 'text-rose-400',
    badgeClass: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  },
  2: {
    level: 2,
    name: 'Poor',
    shortLabel: '2 - Poor',
    description: 'Impaired. Fine details missing; easily deceived by ambient noise, shadows, or light cover.',
    multiplier: 0.7,
    colorClass: 'text-amber-400',
    badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  },
  3: {
    level: 3,
    name: 'Normal',
    shortLabel: '3 - Normal',
    description: 'Standard baseline mortal perception under ambient environmental conditions.',
    multiplier: 1.0,
    colorClass: 'text-sky-400',
    badgeClass: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  },
  4: {
    level: 4,
    name: 'Good',
    shortLabel: '4 - Good',
    description: 'Keen and honed acuity. Senses faint emissions, distant murmurs, and concealed traces.',
    multiplier: 1.3,
    colorClass: 'text-emerald-400',
    badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  },
  5: {
    level: 5,
    name: 'Excellent',
    shortLabel: '5 - Excellent',
    description: 'Apex / hyper-attuned acuity. Pinpoint fidelity; penetrates cloaks and subterfuge.',
    multiplier: 1.6,
    colorClass: 'text-purple-400',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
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
  visualIntensity?: number;
  auditoryIntensity?: number;
  olfactoryIntensity?: number;
  gustatoryIntensity?: number;
  tactileIntensity?: number;
  isHostileSign?: boolean;
  isNoxiousOrToxic?: boolean;
  isAmbushAttempt?: boolean;
  isFoodOrPotion?: boolean;
}

export interface SenseModalityReadout {
  sense: PhysicalSense;
  rawLevel: SensoryLevel;
  effectiveLevel: number;
  detected: boolean;
  clarity: number;
  description: string;
}

export interface BehaviorPrediction {
  sensoryCertainty: number;
  reactionLatencyMs: number;
  ambushVulnerability: number;
  perceivedThreatScore: number;
  paranoiaBias: number;
  predictedAction:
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

    let sightMod = 0;
    if (conditions.lighting === 'pitch_black') sightMod -= hasDarkvision ? 0.5 : 3.0;
    else if (conditions.lighting === 'dim') sightMod -= hasDarkvision ? 0 : 1.0;
    else if (conditions.lighting === 'blinding') sightMod -= 2.0;

    if (conditions.atmosphere === 'fog') sightMod -= 1.5;
    else if (conditions.atmosphere === 'heavy_smoke') sightMod -= 2.5;

    let soundMod = 0;
    if (conditions.ambientNoise === 'cacophony') soundMod -= 2.5;
    else if (conditions.ambientNoise === 'loud') soundMod -= 1.2;
    else if (conditions.ambientNoise === 'silent') soundMod += 0.5;

    let smellMod = 0;
    if (conditions.atmosphere === 'noxious_fumes') smellMod -= 2.5;
    else if (conditions.atmosphere === 'heavy_smoke') smellMod -= 1.5;

    let touchMod = 0;
    if (conditions.temperature === 'extreme_cold') touchMod -= 1.5;
    else if (conditions.temperature === 'scorching') touchMod -= 0.8;

    if (hasTremorsense) touchMod += 1.0;
    if (hasEcholocation && soundMod < 0) soundMod *= 0.5;

    const clamp = (val: number) => Math.max(0, Math.min(5, Math.round(val * 10) / 10));

    return {
      sight: profile.sight === 0 ? 0 : clamp(profile.sight + sightMod),
      sound: profile.sound === 0 ? 0 : clamp(profile.sound + soundMod),
      smell: profile.smell === 0 ? 0 : clamp(profile.smell + smellMod),
      taste: profile.taste,
      touch: profile.touch === 0 ? 0 : clamp(profile.touch + touchMod),
    };
  }

  public static predictBehavior(
    profile: EntitySensoryProfile,
    stimulus: SensoryStimulus = { type: 'multimodal' },
    conditions: EnvironmentalSensoryConditions = {},
    baseThreatLevel = 3,
  ): BehaviorPrediction {
    const effective = this.calculateEffectiveAcuity(profile, conditions);

    const visInt = stimulus.visualIntensity ?? 0.7;
    const audInt = stimulus.auditoryIntensity ?? 0.7;
    const olfInt = stimulus.olfactoryIntensity ?? 0.3;
    const gusInt = stimulus.gustatoryIntensity ?? 0.1;
    const tacInt = stimulus.tactileIntensity ?? 0.3;

    const sightClarity = Math.min(1.0, (effective.sight / 5) * visInt * 1.3);
    const soundClarity = Math.min(1.0, (effective.sound / 5) * audInt * 1.3);
    const smellClarity = Math.min(1.0, (effective.smell / 5) * olfInt * 1.4);
    const tasteClarity = Math.min(1.0, (effective.taste / 5) * gusInt * 1.5);
    const touchClarity = Math.min(1.0, (effective.touch / 5) * tacInt * 1.4);

    const readouts: Record<PhysicalSense, SenseModalityReadout> = {
      sight: {
        sense: 'sight',
        rawLevel: profile.sight,
        effectiveLevel: effective.sight,
        detected: sightClarity >= 0.2,
        clarity: Math.round(sightClarity * 100) / 100,
        description: `Visual acuity Level ${profile.sight} (effective: ${effective.sight}). Clarity: ${Math.round(sightClarity * 100)}%`,
      },
      sound: {
        sense: 'sound',
        rawLevel: profile.sound,
        effectiveLevel: effective.sound,
        detected: soundClarity >= 0.2,
        clarity: Math.round(soundClarity * 100) / 100,
        description: `Auditory acuity Level ${profile.sound} (effective: ${effective.sound}). Clarity: ${Math.round(soundClarity * 100)}%`,
      },
      smell: {
        sense: 'smell',
        rawLevel: profile.smell,
        effectiveLevel: effective.smell,
        detected: smellClarity >= 0.2,
        clarity: Math.round(smellClarity * 100) / 100,
        description: `Olfactory acuity Level ${profile.smell} (effective: ${effective.smell}). Clarity: ${Math.round(smellClarity * 100)}%`,
      },
      taste: {
        sense: 'taste',
        rawLevel: profile.taste,
        effectiveLevel: effective.taste,
        detected: tasteClarity >= 0.2,
        clarity: Math.round(tasteClarity * 100) / 100,
        description: `Gustatory acuity Level ${profile.taste} (effective: ${effective.taste}). Clarity: ${Math.round(tasteClarity * 100)}%`,
      },
      touch: {
        sense: 'touch',
        rawLevel: profile.touch,
        effectiveLevel: effective.touch,
        detected: touchClarity >= 0.2,
        clarity: Math.round(touchClarity * 100) / 100,
        description: `Somatosensory acuity Level ${profile.touch} (effective: ${effective.touch}). Clarity: ${Math.round(touchClarity * 100)}%`,
      },
    };

    const dominantClarity = Math.max(sightClarity, soundClarity, smellClarity, touchClarity);
    const multimodalSupport =
      sightClarity * 0.35 + soundClarity * 0.35 + smellClarity * 0.15 + touchClarity * 0.15;
    const certainty = Math.min(1.0, dominantClarity * 0.65 + multimodalSupport * 0.35);

    const meanAcuity = (effective.sight + effective.sound + effective.touch) / 3;
    const latencyBase = 120;
    const latencyLag = Math.max(0, (5 - meanAcuity) * 220);
    const reactionLatencyMs = Math.round(latencyBase + latencyLag);

    const vigilanceRating =
      (effective.sound * 0.45 + effective.sight * 0.35 + effective.touch * 0.15 + effective.smell * 0.05) / 5;
    const ambushVulnerability = Math.round(Math.max(0.05, Math.min(1.0, 1.0 - vigilanceRating * 0.85)) * 100) / 100;

    const unverifiedNoise = soundClarity > 0.25 && sightClarity < 0.25;
    const unverifiedScent = smellClarity > 0.3 && sightClarity < 0.2;
    let paranoiaBias = 0;
    if (unverifiedNoise) paranoiaBias += 0.4;
    if (unverifiedScent) paranoiaBias += 0.3;
    if (effective.sight <= 1 && baseThreatLevel > 2) paranoiaBias += 0.3;
    paranoiaBias = Math.min(1.0, paranoiaBias);

    const perceivedThreatScore = Math.round(
      Math.min(10, Math.max(1, baseThreatLevel + paranoiaBias * 3.5)),
    );

    const actionMods: Record<string, number> = {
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

    if (effective.sight >= 4) actionMods['@ACT:attack_ranged'] += (effective.sight - 3) * 15;
    else if (effective.sight <= 2) actionMods['@ACT:attack_ranged'] -= (3 - effective.sight) * 25;

    if (effective.touch >= 4) actionMods['@ACT:attack_melee'] += 12;
    if (effective.touch <= 1) actionMods['@ACT:attack_melee'] -= 15;

    if (paranoiaBias > 0.3) {
      actionMods['@ACT:defend_brace'] += Math.round(paranoiaBias * 35);
      actionMods['@ACT:scan_perimeter'] += Math.round(paranoiaBias * 25);
      if (baseThreatLevel >= 4) {
        actionMods['@ACT:flee'] += Math.round(paranoiaBias * 40);
      }
    }

    if (effective.sight >= 4 || effective.sound >= 4) {
      actionMods['@ACT:scan_perimeter'] += 15;
      actionMods['@ACT:ambush'] += 20;
    }

    if (effective.smell >= 4) {
      actionMods['@ACT:track_scent'] += (effective.smell - 3) * 25;
    }

    if (stimulus.isFoodOrPotion) {
      if (stimulus.isNoxiousOrToxic) {
        if (effective.smell >= 4 || effective.taste >= 3) {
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
    } else if (paranoiaBias >= 0.5 && baseThreatLevel >= 3) {
      predictedAction = '@ACT:flee';
      rationale = `Impaired vision (Sight Level ${profile.sight}) in adverse conditions combined with ambient acoustic signals induced severe paranoia (Bias: ${Math.round(paranoiaBias * 100)}%); entity predicts hostile ambush and initiates tactical retreat.`;
    } else if (unverifiedNoise || paranoiaBias > 0.25) {
      predictedAction = '@ACT:defend_brace';
      rationale = `Auditory contact established (Sound Level ${profile.sound}), but lack of clear line of sight prevents target identification. Entity assumes defensive stance and braces.`;
    } else if (effective.sight >= 4 && stimulus.isHostileSign) {
      predictedAction = '@ACT:attack_ranged';
      rationale = `Keen optical acuity (Sight Level ${profile.sight}) confirmed target coordinates with ${Math.round(sightClarity * 100)}% certainty; entity engages with precision ranged attack.`;
    } else if (effective.touch >= 4 && stimulus.isHostileSign) {
      predictedAction = '@ACT:attack_melee';
      rationale = `Superior somatosensory reflexes (Touch Level ${profile.touch}) grant close-quarters spatial dominance; entity engages in direct melee.`;
    } else if (effective.smell >= 4 && !readouts.sight.detected) {
      predictedAction = '@ACT:track_scent';
      rationale = `Target is visually concealed, but sharp olfaction (Smell Level ${profile.smell}) picked up scent trail; entity initiates tracking routine.`;
    } else if (effective.sound >= 4 || effective.sight >= 4) {
      predictedAction = '@ACT:scan_perimeter';
      rationale = 'Heightened senses maintain wide-spectrum situational vigilance; entity conducts active perimeter scan.';
    } else {
      predictedAction = '@ACT:idle_vigilant';
      rationale = 'Sensory readings remain baseline (Normal Level 3); entity maintains standard passive watchfulness.';
    }

    return {
      sensoryCertainty: Math.round(certainty * 100) / 100,
      reactionLatencyMs,
      ambushVulnerability,
      perceivedThreatScore,
      paranoiaBias: Math.round(paranoiaBias * 100) / 100,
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
