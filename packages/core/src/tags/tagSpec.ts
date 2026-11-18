// @target: /packages/core/src/tags/tagSpec.ts [new file] | @lang: typescript | @theory: Data-Oriented Design, Formal Ontologies & Combinatorial Game Theory
// @intent: Defines the canonical Zod schemas and TypeScript contracts for the unified 3-family Tag Vocabulary (Story, Logic, World) and 4-tier completeness tracking.

import { z } from 'zod';
import type { RSPDomain, RSPElemenalFamily, RSPPolarity } from '../sim/rsp/types';
import type { CollisionEffectType } from './tagCollision';

export type SensoryChannel =
  | 'true-sight'
  | 'optical'
  | 'thermal'
  | 'acoustic'
  | 'seismic'
  | 'chemosensory'
  | 'arcane'
  | 'electromagnetic'
  | 'psionic';

export type TagSchema<T> = z.ZodType<T, z.ZodTypeDef, unknown>;

export const normalizeTagRef = (raw: string): string =>
  String(raw).replace(/^[#@]/, '').trim().toLowerCase();

export const TagRefSchema = z.string().min(1).transform(normalizeTagRef);

export const TagCompletenessTierSchema = z.enum([
  'named',
  'related',
  'functional',
  'verified',
]);
export type TagCompletenessTier = z.infer<typeof TagCompletenessTierSchema>;

export const TagRulesetSchema = z.enum(['universal', 'fantasy', 'scifi', 'custom']);
export type TagRuleset = z.infer<typeof TagRulesetSchema>;

export const TagFamilySchema = z.enum(['story', 'logic', 'world']);
export type TagFamily = z.infer<typeof TagFamilySchema>;

export interface TagRelations {
  aliases: string[];
  conflicts: string[];
  requires: string[];
  implies: string[];
  opposes: string[];
  amplifies: string[];
}

export const TagRelationsSchema: TagSchema<TagRelations> = z.object({
  aliases: z.array(z.string()).default([]),
  conflicts: z.array(TagRefSchema).default([]),
  requires: z.array(TagRefSchema).default([]),
  implies: z.array(TagRefSchema).default([]),
  opposes: z.array(TagRefSchema).default([]),
  amplifies: z.array(TagRefSchema).default([]),
}) as unknown as TagSchema<TagRelations>;

export interface TagProvenance {
  tier: TagCompletenessTier;
  source: 'legacy' | 'recipe' | 'drafted' | 'human';
  ruleset: TagRuleset;
  reviewedAt?: string;
}

export const TagProvenanceSchema: TagSchema<TagProvenance> = z.object({
  tier: TagCompletenessTierSchema,
  source: z.enum(['legacy', 'recipe', 'drafted', 'human']),
  ruleset: TagRulesetSchema.default('universal'),
  reviewedAt: z.string().optional(),
}) as unknown as TagSchema<TagProvenance>;

export interface StatModifierSpec {
  stat: string;
  operation: 'add' | 'multiply' | 'set';
  value: number;
}

export const StatModifierSpecSchema: TagSchema<StatModifierSpec> = z.object({
  stat: z.string(),
  operation: z.enum(['add', 'multiply', 'set']),
  value: z.number(),
}) as unknown as TagSchema<StatModifierSpec>;

export const RSPDomainSchema = z.enum([
  'CharacterDriver',
  'RelationalDynamic',
  'PlotMechanic',
  'RevelationType',
  'PowerStructure',
  'TemporalElement',
  'MoralTension',
  'SettingAtmosphere',
  'NarrativeDevice',
]);

export const RSPElementalFamilySchema = z.enum([
  'DenseMineral',
  'Volatile',
  'Solvent',
  'Binder',
  'Biotic',
  'Radiation',
]);

export const RSPPolaritySchema = z.enum(['+', '-', '0', '+/-']);

export const StoryArcBeatRoleSchema = z.enum([
  'setup',
  'escalation',
  'crisis',
  'climax',
  'resolution',
  'afterglow',
  'any',
]);
export type StoryArcBeatRole = z.infer<typeof StoryArcBeatRoleSchema>;

export interface StoryRSPProfile {
  family: RSPElemenalFamily;
  volatility: number;
  binding: number;
  valence: number;
  polarity: RSPPolarity;
  activationEnergy: number;
  catalysts: string[];
  inhibitors: string[];
  counterparts: string[];
  sensory: string[];
}

export const StoryRSPProfileSchema: TagSchema<StoryRSPProfile> = z.object({
  family: RSPElementalFamilySchema,
  volatility: z.number().min(0).max(1),
  binding: z.number().min(0).max(1),
  valence: z.number().int().min(1).max(8),
  polarity: RSPPolaritySchema,
  activationEnergy: z.number().min(0).max(1),
  catalysts: z.array(TagRefSchema).default([]),
  inhibitors: z.array(TagRefSchema).default([]),
  counterparts: z.array(TagRefSchema).default([]),
  sensory: z.array(z.string()).min(1),
}) as unknown as TagSchema<StoryRSPProfile>;

export interface StoryArcProfile {
  beatRole: StoryArcBeatRole;
  pressureRate: number;
  ignites: string[];
}

export const StoryArcProfileSchema: TagSchema<StoryArcProfile> = z.object({
  beatRole: StoryArcBeatRoleSchema.default('any'),
  pressureRate: z.number().min(0).max(1).default(0.25),
  ignites: z.array(TagRefSchema).default([]),
}) as unknown as TagSchema<StoryArcProfile>;

export const CollisionEffectTypeSchema = z.enum([
  'invert_polarity',
  'multiply_delta',
  'flat_mitigate',
  'cancel_event',
  'apply_condition',
]);

export interface TagCollisionSpec {
  id?: string;
  sourceTag: string;
  targetTag: string;
  effect: CollisionEffectType;
  params?: {
    multiplier?: number;
    flatReduction?: number;
    condition?: string;
  };
  description: string;
}

export const TagCollisionSpecSchema: TagSchema<TagCollisionSpec> = z.object({
  id: z.string().optional(),
  sourceTag: TagRefSchema,
  targetTag: TagRefSchema,
  effect: CollisionEffectTypeSchema,
  params: z
    .object({
      multiplier: z.number().optional(),
      flatReduction: z.number().optional(),
      condition: z.string().optional(),
    })
    .optional(),
  description: z.string(),
}) as unknown as TagSchema<TagCollisionSpec>;

export const LogicRoleSchema = z.enum([
  'damage',
  'mitigation',
  'condition',
  'stance',
  'verb',
  'control',
  'operation',
]);
export type LogicRole = z.infer<typeof LogicRoleSchema>;

export interface LogicProfile {
  role: LogicRole;
  damageClass?: string;
  mitigatedBy: string[];
  vulnerableTo: string[];
  appliesConditions: Array<{
    tag: string;
    durationRounds?: number;
  }>;
  vital?: {
    vital: 'health' | 'stress' | 'energy';
    perRound: number;
  };
  collision: TagCollisionSpec[];
  behavior?: {
    loreScript: string;
    aiModifiers: Record<string, number>;
  };
  goap?: {
    goalLabel: string;
    actionLabel: string;
    primitive: 'Goto' | 'AnimateAct' | 'UseSmartObject' | 'WeaveLoreRelation';
    preconditions: string[];
    effects: string[];
    cost: number;
    vttBark?: string;
    loreScriptVerb?: string;
    narrativeBeat?: string;
  };
}

export const LogicProfileSchema: TagSchema<LogicProfile> = z.object({
  role: LogicRoleSchema,
  damageClass: z.string().optional(),
  mitigatedBy: z.array(TagRefSchema).default([]),
  vulnerableTo: z.array(TagRefSchema).default([]),
  appliesConditions: z
    .array(
      z.object({
        tag: TagRefSchema,
        durationRounds: z.number().int().min(1).optional(),
      }),
    )
    .default([]),
  vital: z
    .object({
      vital: z.enum(['health', 'stress', 'energy']),
      perRound: z.number(),
    })
    .optional(),
  collision: z.array(TagCollisionSpecSchema).default([]),
  behavior: z
    .object({
      loreScript: z.string(),
      aiModifiers: z.record(z.string(), z.number()).default({}),
    })
    .optional(),
  goap: z
    .object({
      goalLabel: z.string(),
      actionLabel: z.string(),
      primitive: z
        .enum(['Goto', 'AnimateAct', 'UseSmartObject', 'WeaveLoreRelation'])
        .default('AnimateAct'),
      preconditions: z.array(z.string()).default([]),
      effects: z.array(z.string()).default([]),
      cost: z.number().min(0.1).default(1),
      vttBark: z.string().optional(),
      loreScriptVerb: z.string().optional(),
      narrativeBeat: z.string().optional(),
    })
    .optional(),
}) as unknown as TagSchema<LogicProfile>;

export const SensoryChannelSchema = z.enum([
  'true-sight',
  'optical',
  'thermal',
  'acoustic',
  'seismic',
  'chemosensory',
  'arcane',
  'electromagnetic',
  'psionic',
]);

export interface WorldProfile {
  properties: Record<string, number | string | boolean>;
  statModifiers: StatModifierSpec[];
  perception?: {
    channel: SensoryChannel;
    minAcuity: number;
    emissionSignature?: string;
  };
}

export const WorldProfileSchema: TagSchema<WorldProfile> = z.object({
  properties: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  statModifiers: z.array(StatModifierSpecSchema).default([]),
  perception: z
    .object({
      channel: SensoryChannelSchema,
      minAcuity: z.number().int().min(0).max(5),
      emissionSignature: z.string().optional(),
    })
    .optional(),
}) as unknown as TagSchema<WorldProfile>;

interface BaseTagSpecShape {
  key: string;
  name: string;
  category: string;
  section: string;
  subCategory?: string;
  color?: string;
  description: string;
  relations: TagRelations;
  provenance: TagProvenance;
}

export interface StoryTagSpec extends BaseTagSpecShape {
  family: 'story';
  domain: RSPDomain;
  rsp?: StoryRSPProfile;
  arc?: StoryArcProfile;
}

export interface LogicTagSpec extends BaseTagSpecShape {
  family: 'logic';
  logic?: LogicProfile;
}

export interface WorldTagSpec extends BaseTagSpecShape {
  family: 'world';
  world?: WorldProfile;
}

export type TagSpec = StoryTagSpec | LogicTagSpec | WorldTagSpec;

const BaseTagSpecSchema = z.object({
  key: TagRefSchema,
  name: z.string().min(1),
  category: z.string().min(1),
  section: z.string().min(1),
  subCategory: z.string().optional(),
  color: z.string().optional(),
  description: z.string().min(8),
  relations: TagRelationsSchema.default({
    aliases: [],
    conflicts: [],
    requires: [],
    implies: [],
    opposes: [],
    amplifies: [],
  }),
  provenance: TagProvenanceSchema,
});

const RawStoryTagSpecSchema = BaseTagSpecSchema.extend({
  family: z.literal('story'),
  domain: RSPDomainSchema,
  rsp: StoryRSPProfileSchema.optional(),
  arc: StoryArcProfileSchema.optional(),
});

const RawLogicTagSpecSchema = BaseTagSpecSchema.extend({
  family: z.literal('logic'),
  logic: LogicProfileSchema.optional(),
});

const RawWorldTagSpecSchema = BaseTagSpecSchema.extend({
  family: z.literal('world'),
  world: WorldProfileSchema.optional(),
});

export const StoryTagSpecSchema: TagSchema<StoryTagSpec> =
  RawStoryTagSpecSchema as unknown as TagSchema<StoryTagSpec>;
export const LogicTagSpecSchema: TagSchema<LogicTagSpec> =
  RawLogicTagSpecSchema as unknown as TagSchema<LogicTagSpec>;
export const WorldTagSpecSchema: TagSchema<WorldTagSpec> =
  RawWorldTagSpecSchema as unknown as TagSchema<WorldTagSpec>;

export const TagSpecSchema: TagSchema<TagSpec> = z.discriminatedUnion('family', [
  RawStoryTagSpecSchema,
  RawLogicTagSpecSchema,
  RawWorldTagSpecSchema,
]) as unknown as TagSchema<TagSpec>;

export function inferTagFamily(section: string, category: string): TagFamily {
  const sec = (section || '').toLowerCase();
  const cat = (category || '').toLowerCase();

  if (
    sec === 'psychology' ||
    sec === 'social' ||
    sec === 'factions' ||
    sec === 'narrative' ||
    sec === 'epistemic' ||
    sec === 'temporal' ||
    sec === 'themes' ||
    cat.includes('driver') ||
    cat.includes('relational') ||
    cat.includes('plot') ||
    cat.includes('revelation') ||
    cat.includes('power structure') ||
    cat.includes('temporal') ||
    cat.includes('moral') ||
    cat.includes('atmosphere') ||
    cat.includes('narrative device')
  ) {
    return 'story';
  }

  if (
    sec === 'offense' ||
    sec === 'defense' ||
    sec === 'status' ||
    sec === 'action' ||
    sec === 'verbs' ||
    sec === 'control' ||
    sec === 'operations' ||
    cat.includes('offensive') ||
    cat.includes('mitigation') ||
    cat.includes('condition')
  ) {
    return 'logic';
  }

  return 'world';
}

export function inferRSPDomain(section: string, category: string): RSPDomain {
  const cat = (category || '').toLowerCase();
  const sec = (section || '').toLowerCase();
  if (cat.includes('driver') || sec === 'psychology') return 'CharacterDriver';
  if (cat.includes('relational') || sec === 'social') return 'RelationalDynamic';
  if (cat.includes('plot')) return 'PlotMechanic';
  if (cat.includes('revelation') || sec === 'epistemic') return 'RevelationType';
  if (cat.includes('power') || cat.includes('faction') || sec === 'factions') return 'PowerStructure';
  if (cat.includes('temporal') || sec === 'temporal') return 'TemporalElement';
  if (cat.includes('moral') || cat.includes('theme') || sec === 'themes') return 'MoralTension';
  if (cat.includes('atmosphere') || cat.includes('environment') || sec === 'location') {
    return 'SettingAtmosphere';
  }
  return 'NarrativeDevice';
}

export type { RSPDomain, RSPElemenalFamily, RSPPolarity, CollisionEffectType };
