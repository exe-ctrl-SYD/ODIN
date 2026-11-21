// @target: /packages/core/src/cards/schemas.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Define canonical Zod runtime schemas for LoreEngine cards, TBD placeholders, and component instances as the single source of truth.

import { z } from 'zod';

export type CoreSchema<T> = z.ZodType<T, z.ZodTypeDef, unknown>;

function objectSchema<T>(shape: Record<string, z.ZodTypeAny>): CoreSchema<T> {
  return z.object(shape) as unknown as CoreSchema<T>;
}

/**
 * Addendum A12: [TBD] is allowed on any field of any type.
 */
export interface TbdValueShape {
  kind: 'tbd';
  question?: string;
  candidates?: string[];
}

export const TbdValueSchema: CoreSchema<TbdValueShape> = objectSchema<TbdValueShape>({
  kind: z.literal('tbd').default('tbd'),
  question: z.string().optional(),
  candidates: z.array(z.string()).optional(),
});

export type TbdValue = z.infer<typeof TbdValueSchema>;

export type ComponentFieldValue =
  | string
  | number
  | boolean
  | null
  | TbdValue
  | { [key: string]: ComponentFieldValue }
  | ComponentFieldValue[];

const primitiveOrTbdSchemas: [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]] = [
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  TbdValueSchema,
  z.lazy(() => z.array(ComponentFieldValueSchema)),
  z.lazy(() => z.record(z.string(), ComponentFieldValueSchema)),
];

export const ComponentFieldValueSchema: CoreSchema<ComponentFieldValue> = z.union(
  primitiveOrTbdSchemas,
) as unknown as CoreSchema<ComponentFieldValue>;

/**
 * Section 10.1: ComponentInstance = { def: ComponentId@version, layer: authored | runtime, fields: Map<field_key, Value | TBD> }
 */
export const ComponentLayerSchema = z.enum(['authored', 'runtime']);
export type ComponentLayer = z.infer<typeof ComponentLayerSchema>;

export interface ComponentInstanceShape {
  def: string;
  version: number;
  layer: ComponentLayer;
  fields: Record<string, ComponentFieldValue>;
  origin?: Record<string, unknown>;
}

export const ComponentInstanceSchema: CoreSchema<ComponentInstanceShape> =
  objectSchema<ComponentInstanceShape>({
    def: z.string().min(1),
    version: z.number().int().positive().default(1),
    layer: ComponentLayerSchema.default('authored'),
    fields: z.record(z.string(), ComponentFieldValueSchema),
    origin: z.record(z.string(), z.unknown()).optional(),
  });

export type ComponentInstance = z.infer<typeof ComponentInstanceSchema>;

export interface FieldMetaShape {
  visibility?: 'public' | 'known-to-related' | 'hidden' | 'author-only';
  self?: 'aware' | 'unaware';
  shadow?: boolean;
  componentId?: string;
  templatePath?: string;
  fieldType?: 'text' | 'list' | 'link' | 'number' | 'checklist';
  linksTo?: string[];
}

export const FieldMetaSchema: CoreSchema<FieldMetaShape> = objectSchema<FieldMetaShape>({
  visibility: z.enum(['public', 'known-to-related', 'hidden', 'author-only']).optional(),
  self: z.enum(['aware', 'unaware']).optional(),
  shadow: z.boolean().optional(),
  componentId: z.string().optional(),
  templatePath: z.string().optional(),
  fieldType: z.enum(['text', 'list', 'link', 'number', 'checklist']).optional(),
  linksTo: z.array(z.string()).optional(),
});

export interface CardShape {
  id: number;
  templateId?: string | null;
  title: string;
  body: string;
  color: string;
  x: number;
  y: number;
  width?: number | null;
  height?: number | null;
  deckId?: number | null;
  deckSlotIndex?: number | null;
  sourceEntryId?: number | null;
  setId?: number | null;
  type: string;
  tags: string[];
  content: string;
  isPinned: boolean;
  deletedAt?: string | Date | null;
  isPlacedOnTabletop: boolean;
  rulesetId?: string | null;
  fields?: Record<string, ComponentFieldValue>;
  fieldMeta?: Record<string, FieldMetaShape>;
  components?: Record<string, ComponentInstance>;
  version: number;
  computedState?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Canonical Card (persisted Entry projection) schema.
 */
export const CardSchema: CoreSchema<CardShape> = objectSchema<CardShape>({
  id: z.number(),
  templateId: z.string().nullish(),
  title: z.string(),
  body: z.string(),
  color: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().nullish(),
  height: z.number().nullish(),
  deckId: z.number().nullish(),
  deckSlotIndex: z.number().nullish(),
  sourceEntryId: z.number().nullish(),
  setId: z.number().nullish(),
  type: z.string(),
  tags: z.array(z.string()),
  content: z.string(),
  isPinned: z.boolean(),
  deletedAt: z.union([z.string(), z.date()] as [z.ZodTypeAny, z.ZodTypeAny]).nullish(),
  isPlacedOnTabletop: z.boolean(),
  rulesetId: z.string().nullish(),
  fields: z.record(z.string(), ComponentFieldValueSchema).optional(),
  fieldMeta: z.record(z.string(), FieldMetaSchema).optional(),
  components: z.record(z.string(), ComponentInstanceSchema).optional(),
  version: z.number(),
  computedState: z.record(z.string(), z.unknown()).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Card = z.infer<typeof CardSchema>;
