// @target: /packages/core/src/ucs/schemas.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Define the canonical 10-category Universal Container Schema in Zod so all TypeScript consumers derive their types via z.infer.

import { z } from 'zod';

export type UcsSchema<T> = z.ZodType<T, z.ZodTypeDef, unknown>;

function objectSchema<T>(shape: Record<string, z.ZodTypeAny>, catchall?: z.ZodTypeAny): UcsSchema<T> {
  const base = z.object(shape);
  return (catchall ? base.catchall(catchall) : base) as unknown as UcsSchema<T>;
}

export interface UniversalContainerShape {
  /** 1. Identity & Phylum */
  identity: {
    nuid: string;
    id: number | string;
    title: string;
    phylum: string;
    sigil: string;
    mark: string;
    creator: string;
    world: string;
    tags: string[];
    createdAt?: string;
    updatedAt?: string;
  };
  /** 2. Flexible Attribute Matrix (A dynamic stat block mapping scaling to any ruleset) */
  attributes: Record<string, string | number | boolean>;
  /** 3. Vitals & Stress Ceiling (Dynamic trackers, thresholds, burnouts) */
  vitals: Array<{
    label: string;
    current: number;
    ceiling: number | string;
    dieFace?: number | null;
    burnout: boolean;
  }>;
  /** 4. Morphology & Material (Physical form, size, composition) */
  morphology: {
    formFactor: string;
    sizeCategory: 'Micro' | 'Small' | 'Medium' | 'Large' | 'Colossal' | 'Abstract';
    primaryMaterial: string;
    integrityPct: number;
    color: string;
  };
  /** 5. The Envelope (Insulation, environmental resistances, permeability) */
  envelope: {
    insulationType: string;
    permeabilityRating: number;
    environmentalResistances: string[];
    containmentState: 'Open' | 'Sealed' | 'Breached' | 'Ethereal';
  };
  /** 6. Psychology & Personality (Drives, utility weights, goals) */
  psychology: {
    primaryDrive: string;
    alignment: string;
    utilityWeights: Record<string, number>;
    behavioralTags: string[];
  };
  /** 7. Demeanor & Aura (Perception, sensory resonance, threat signature) */
  demeanor: {
    auraSignature: string;
    threatRating: number;
    sensoryResonance: string;
    perceivedStance: 'Docile' | 'Neutral' | 'Vigilant' | 'Hostile' | 'Transcendent';
  };
  /** 8. Social Matrix & Standing (Factions, hierarchy, allegiances, debts) */
  socialMatrix: {
    faction: string;
    hierarchyRank: string;
    reputationScore: number;
    allegiances: string[];
    debts: string[];
  };
  /** 9. Contents (Recursive Hierarchy / Contained Sub-entities) */
  contents: {
    capacity: number;
    slottedItems: Array<{
      id: string | number;
      label: string;
      nuid?: string;
      container?: UniversalContainerShape;
    }>;
    nestedSubEntities: Array<{
      id: string | number;
      label: string;
      container?: UniversalContainerShape;
    }>;
    ambientTraces?: Array<{ tag: string; ppm: number; [key: string]: any }>;
  };
  /** 10. Spatial & Vectors (Adjacency Graph & Positional Vector) */
  spatial: {
    localCoordinates: { x: number; y: number; z?: number };
    parentContainerId?: string | number | null;
    adjacentNodes: string[];
    zoneContext: string;
  };
}

/** 1. Identity & Phylum */
export const UniversalIdentitySchema: UcsSchema<UniversalContainerShape['identity']> = objectSchema({
  nuid: z.string(),
  id: z.union([z.number(), z.string()] as [z.ZodTypeAny, z.ZodTypeAny]),
  title: z.string(),
  phylum: z.string(),
  sigil: z.string(),
  mark: z.string(),
  creator: z.string(),
  world: z.string(),
  tags: z.array(z.string()),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

/** 2. Flexible Attribute Matrix */
export const UniversalAttributeValueSchema: UcsSchema<string | number | boolean> = z.union([
  z.string(),
  z.number(),
  z.boolean(),
] as [z.ZodTypeAny, z.ZodTypeAny, z.ZodTypeAny]) as unknown as UcsSchema<string | number | boolean>;

export const UniversalAttributesSchema: UcsSchema<UniversalContainerShape['attributes']> = z.record(
  z.string(),
  UniversalAttributeValueSchema,
) as unknown as UcsSchema<UniversalContainerShape['attributes']>;

/** 3. Vitals & Stress Ceiling */
export const UniversalVitalSchema: UcsSchema<UniversalContainerShape['vitals'][number]> =
  objectSchema({
    label: z.string(),
    current: z.number(),
    ceiling: z.union([z.number(), z.string()] as [z.ZodTypeAny, z.ZodTypeAny]),
    dieFace: z.number().nullish(),
    burnout: z.boolean(),
  });

/** 4. Morphology & Material */
export const UniversalSizeCategorySchema = z.enum([
  'Micro',
  'Small',
  'Medium',
  'Large',
  'Colossal',
  'Abstract',
]);

export const UniversalMorphologySchema: UcsSchema<UniversalContainerShape['morphology']> =
  objectSchema({
    formFactor: z.string(),
    sizeCategory: UniversalSizeCategorySchema,
    primaryMaterial: z.string(),
    integrityPct: z.number(),
    color: z.string(),
  });

/** 5. The Envelope */
export const UniversalContainmentStateSchema = z.enum([
  'Open',
  'Sealed',
  'Breached',
  'Ethereal',
]);

export const UniversalEnvelopeSchema: UcsSchema<UniversalContainerShape['envelope']> = objectSchema({
  insulationType: z.string(),
  permeabilityRating: z.number(),
  environmentalResistances: z.array(z.string()),
  containmentState: UniversalContainmentStateSchema,
});

/** 6. Psychology & Personality */
export const UniversalPsychologySchema: UcsSchema<UniversalContainerShape['psychology']> =
  objectSchema({
    primaryDrive: z.string(),
    alignment: z.string(),
    utilityWeights: z.record(z.string(), z.number()),
    behavioralTags: z.array(z.string()),
  });

/** 7. Demeanor & Aura */
export const UniversalPerceivedStanceSchema = z.enum([
  'Docile',
  'Neutral',
  'Vigilant',
  'Hostile',
  'Transcendent',
]);

export const UniversalDemeanorSchema: UcsSchema<UniversalContainerShape['demeanor']> = objectSchema({
  auraSignature: z.string(),
  threatRating: z.number(),
  sensoryResonance: z.string(),
  perceivedStance: UniversalPerceivedStanceSchema,
});

/** 8. Social Matrix & Standing */
export const UniversalSocialMatrixSchema: UcsSchema<UniversalContainerShape['socialMatrix']> =
  objectSchema({
    faction: z.string(),
    hierarchyRank: z.string(),
    reputationScore: numberSchema(),
    allegiances: z.array(z.string()),
    debts: z.array(z.string()),
  });

function numberSchema(): z.ZodTypeAny {
  return z.number();
}

/** 9. Contents (Ambient traces & recursive containment) */
export const UniversalAmbientTraceSchema: UcsSchema<
  NonNullable<UniversalContainerShape['contents']['ambientTraces']>[number]
> = objectSchema(
  {
    tag: z.string(),
    ppm: z.number(),
  },
  z.any(),
);

/** 10. Spatial & Vectors */
export const UniversalCoordinatesSchema: UcsSchema<
  UniversalContainerShape['spatial']['localCoordinates']
> = objectSchema({
  x: z.number(),
  y: z.number(),
  z: z.number().optional(),
});

export const UniversalSpatialSchema: UcsSchema<UniversalContainerShape['spatial']> = objectSchema({
  localCoordinates: UniversalCoordinatesSchema,
  parentContainerId: z.union([z.string(), z.number()] as [z.ZodTypeAny, z.ZodTypeAny]).nullish(),
  adjacentNodes: z.array(z.string()),
  zoneContext: z.string(),
});

export const UniversalSlottedItemSchema: UcsSchema<
  UniversalContainerShape['contents']['slottedItems'][number]
> = z.lazy(() =>
  objectSchema<UniversalContainerShape['contents']['slottedItems'][number]>({
    id: z.union([z.string(), z.number()] as [z.ZodTypeAny, z.ZodTypeAny]),
    label: z.string(),
    nuid: z.string().optional(),
    container: UniversalContainerSchema.optional(),
  }),
) as unknown as UcsSchema<UniversalContainerShape['contents']['slottedItems'][number]>;

export const UniversalNestedSubEntitySchema: UcsSchema<
  UniversalContainerShape['contents']['nestedSubEntities'][number]
> = z.lazy(() =>
  objectSchema<UniversalContainerShape['contents']['nestedSubEntities'][number]>({
    id: z.union([z.string(), z.number()] as [z.ZodTypeAny, z.ZodTypeAny]),
    label: z.string(),
    container: UniversalContainerSchema.optional(),
  }),
) as unknown as UcsSchema<UniversalContainerShape['contents']['nestedSubEntities'][number]>;

export const UniversalContentsSchema: UcsSchema<UniversalContainerShape['contents']> = z.lazy(() =>
  objectSchema<UniversalContainerShape['contents']>({
    capacity: z.number(),
    slottedItems: z.array(UniversalSlottedItemSchema),
    nestedSubEntities: z.array(UniversalNestedSubEntitySchema),
    ambientTraces: z.array(UniversalAmbientTraceSchema).optional(),
  }),
) as unknown as UcsSchema<UniversalContainerShape['contents']>;

export const UniversalContainerSchema: UcsSchema<UniversalContainerShape> = z.lazy(() =>
  objectSchema<UniversalContainerShape>({
    identity: UniversalIdentitySchema,
    attributes: UniversalAttributesSchema,
    vitals: z.array(UniversalVitalSchema),
    morphology: UniversalMorphologySchema,
    envelope: UniversalEnvelopeSchema,
    psychology: UniversalPsychologySchema,
    demeanor: UniversalDemeanorSchema,
    socialMatrix: UniversalSocialMatrixSchema,
    contents: UniversalContentsSchema,
    spatial: UniversalSpatialSchema,
  }),
) as unknown as UcsSchema<UniversalContainerShape>;

export type UniversalContainer = z.infer<typeof UniversalContainerSchema>;
