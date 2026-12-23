// @target: /packages/core/src/tags/tagCollision.ts [new file] | @lang: typescript | @theory: Data-Oriented Design, Collision Matrices & Combinatorial Game Theory
// @intent: Implements the pan-systemic Tag Collision and Interaction Engine for genre-agnostic rules, homebrew overrides, polarity inversion, and material mitigations.

import { compareCodeUnit } from '../kernel/fixedMath';
import { parseTagPayload } from './tagRegistry';

export interface TagIdCollisionReport {
  readonly ok: boolean;
  readonly totalTags: number;
  readonly uniqueTags: number;
  readonly duplicateTags: readonly string[];
}

export interface TagActionIdCollisionReport {
  readonly ok: boolean;
  readonly totalActions: number;
  readonly uniqueActions: number;
  readonly duplicateActionIds: readonly string[];
}

/**
 * Verifies zero duplicate tag IDs across composed behavior-tree tag packs.
 */
export function detectTagIdCollisions(
  bundles: ReadonlyArray<{ readonly tag: string; readonly packId?: string }>,
): TagIdCollisionReport {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const b of bundles) {
    const clean = String(b.tag ?? '').trim().toLowerCase();
    const key = clean.startsWith('#') ? clean : `#${clean}`;
    if (!clean) continue;
    if (seen.has(key)) duplicates.add(key);
    else seen.add(key);
  }
  const duplicateTags = Array.from(duplicates).sort(compareCodeUnit);
  return {
    ok: duplicateTags.length === 0,
    totalTags: bundles.length,
    uniqueTags: seen.size,
    duplicateTags,
  };
}

/**
 * Throws when duplicate tag IDs appear across composed behavior-tree tag packs.
 */
export function assertNoTagIdCollisions(
  bundles: ReadonlyArray<{ readonly tag: string; readonly packId?: string }>,
): void {
  const report = detectTagIdCollisions(bundles);
  if (!report.ok) {
    throw new Error(`Duplicate behavior-tree tag IDs detected: ${report.duplicateTags.join(', ')}`);
  }
}

/**
 * Verifies zero duplicate @ACT:* action IDs across composed behavior-tree tag packs.
 */
export function detectTagActionIdCollisions(
  bundles: ReadonlyArray<{ readonly tag: string; readonly actions?: ReadonlyArray<{ readonly actionId: string }> }>,
): TagActionIdCollisionReport {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  let totalActions = 0;
  for (const b of bundles) {
    for (const a of b.actions ?? []) {
      const id = String(a.actionId ?? '').trim();
      if (!id) continue;
      totalActions += 1;
      if (seen.has(id)) duplicates.add(id);
      else seen.add(id);
    }
  }
  const duplicateActionIds = Array.from(duplicates).sort(compareCodeUnit);
  return {
    ok: duplicateActionIds.length === 0,
    totalActions,
    uniqueActions: seen.size,
    duplicateActionIds,
  };
}

export type CollisionEffectType =
  | 'invert_polarity'
  | 'multiply_delta'
  | 'flat_mitigate'
  | 'cancel_event'
  | 'apply_condition';

export interface TagCollisionRule {
  id?: string;
  sourceTag: string;
  targetTag: string;
  effect: CollisionEffectType;
  params?: {
    multiplier?: number;
    flatReduction?: number;
    condition?: string;
  };
  description?: string;
  isCustomHomebrew?: boolean;
}

export interface CollisionResolutionResult {
  originalDelta: number;
  effectiveDelta: number;
  isCancelled: boolean;
  cancelReason?: string;
  isInverted: boolean;
  conditionsToApply: string[];
  matchedRules: Array<{
    sourceTag: string;
    targetTag: string;
    effect: CollisionEffectType;
    description: string;
  }>;
}

export const UNIVERSAL_PHYSICAL_COLLISION_RULES: readonly TagCollisionRule[] = [
  {
    id: 'col-bone-pierce',
    sourceTag: 'piercing',
    targetTag: 'bone',
    effect: 'multiply_delta',
    params: { multiplier: 0.5 },
    description: 'Piercing attacks slip through skeletal frames with minimal impact (50% damage).',
  },
  {
    id: 'col-bone-slash',
    sourceTag: 'slashing',
    targetTag: 'bone',
    effect: 'multiply_delta',
    params: { multiplier: 0.75 },
    description: 'Slashing weapons glance off skeletal structure (75% damage).',
  },
  {
    id: 'col-bone-bludgeon',
    sourceTag: 'bludgeoning',
    targetTag: 'bone',
    effect: 'multiply_delta',
    params: { multiplier: 1.5 },
    description: 'Blunt impacts fracture skeletal marrow and chassis (150% damage).',
  },
  {
    id: 'col-brittle-bludgeon',
    sourceTag: 'bludgeoning',
    targetTag: 'brittle',
    effect: 'multiply_delta',
    params: { multiplier: 2.0 },
    description: 'Brittle composition shatters violently under bludgeoning force (200% damage).',
  },
  {
    id: 'col-brittle-cryo',
    sourceTag: 'cryogenic',
    targetTag: 'brittle',
    effect: 'multiply_delta',
    params: { multiplier: 1.5 },
    description: 'Extreme cold exacerbates crystalline brittleness (150% damage).',
  },
  {
    id: 'col-construct-poison',
    sourceTag: 'poison',
    targetTag: 'construct',
    effect: 'cancel_event',
    description: 'Inorganic constructs have no bloodstream or metabolism; immune to poison.',
  },
  {
    id: 'col-construct-bleed',
    sourceTag: 'bleed',
    targetTag: 'construct',
    effect: 'cancel_event',
    description: 'Mechanical automatons do not bleed biological fluids.',
  },
  {
    id: 'col-construct-disease',
    sourceTag: 'disease',
    targetTag: 'construct',
    effect: 'cancel_event',
    description: 'Constructs are immune to biological disease.',
  },
  {
    id: 'col-combustible-fire',
    sourceTag: 'fire',
    targetTag: 'combustible',
    effect: 'apply_condition',
    params: { condition: 'burning', multiplier: 1.5 },
    description: 'Combustible materials catch fire immediately and sustain extra thermal harm.',
  },
];

export const FANTASY_SPECIFIC_COLLISION_RULES: readonly TagCollisionRule[] = [
  {
    id: 'col-undead-radiant',
    sourceTag: 'radiant',
    targetTag: 'undead',
    effect: 'invert_polarity',
    description: 'Radiant & Holy energy burns Undead flesh instead of healing.',
  },
  {
    id: 'col-undead-holy',
    sourceTag: 'holy',
    targetTag: 'undead',
    effect: 'invert_polarity',
    description: 'Holy light sears Undead vitality.',
  },
  {
    id: 'col-undead-necrotic',
    sourceTag: 'necrotic',
    targetTag: 'undead',
    effect: 'invert_polarity',
    description: 'Necrotic energy mends and restores Undead vitality instead of harming it.',
  },
  {
    id: 'col-undead-negative',
    sourceTag: 'negative',
    targetTag: 'undead',
    effect: 'invert_polarity',
    description: 'Negative energy revitalizes Undead entities.',
  },
  {
    id: 'col-undead-poison',
    sourceTag: 'poison',
    targetTag: 'undead',
    effect: 'cancel_event',
    description: 'Undead biology is completely immune to toxins and poisons.',
  },
  {
    id: 'col-undead-bleed',
    sourceTag: 'bleed',
    targetTag: 'undead',
    effect: 'cancel_event',
    description: 'Undead circulate no living blood; immune to hemorrhaging.',
  },
  {
    id: 'col-undead-disease',
    sourceTag: 'disease',
    targetTag: 'undead',
    effect: 'cancel_event',
    description: 'Undead are immune to metabolic biological pathogens.',
  },
  {
    id: 'col-undead-suffocation',
    sourceTag: 'suffocation',
    targetTag: 'undead',
    effect: 'cancel_event',
    description: 'Undead require no respiration.',
  },
];

export const SCIFI_SPECIFIC_COLLISION_RULES: readonly TagCollisionRule[] = [
  {
    id: 'col-cyber-emp',
    sourceTag: 'emp',
    targetTag: 'cyberware',
    effect: 'apply_condition',
    params: { condition: 'disabled' },
    description: 'Electromagnetic pulses disrupt cybernetic augmentations.',
  },
  {
    id: 'col-shield-ion',
    sourceTag: 'ion',
    targetTag: 'shielded',
    effect: 'multiply_delta',
    params: { multiplier: 2.0 },
    description: 'Ion weaponry overloads energy shield matrices.',
  },
  {
    id: 'col-synthetic-nanite',
    sourceTag: 'corrosive',
    targetTag: 'synthetic',
    effect: 'multiply_delta',
    params: { multiplier: 1.5 },
    description: 'Acidic solvents dissolve synthetic seals and alloys.',
  },
];

export const STANDARD_COLLISION_RULESETS = {
  universal_physical: UNIVERSAL_PHYSICAL_COLLISION_RULES,
  fantasy: FANTASY_SPECIFIC_COLLISION_RULES,
  scifi: SCIFI_SPECIFIC_COLLISION_RULES,
} as const;

export const DEFAULT_FANTASY_COLLISION_RULES: TagCollisionRule[] = [
  ...UNIVERSAL_PHYSICAL_COLLISION_RULES,
  ...FANTASY_SPECIFIC_COLLISION_RULES,
];

export function registerVocabularyCollisionRules(rules: readonly TagCollisionRule[]): void {
  const existingIds = new Set(
    DEFAULT_FANTASY_COLLISION_RULES.map(
      (r) =>
        r.id ||
        `${normalizeTagToken(r.sourceTag)}->${normalizeTagToken(r.targetTag)}:${r.effect}`,
    ),
  );
  for (const rule of rules) {
    const key =
      rule.id ||
      `${normalizeTagToken(rule.sourceTag)}->${normalizeTagToken(rule.targetTag)}:${rule.effect}`;
    if (!existingIds.has(key)) {
      existingIds.add(key);
      DEFAULT_FANTASY_COLLISION_RULES.push(rule);
    }
  }
}

export function normalizeTagToken(raw: string): string {
  return raw.trim().toLowerCase().replace(/^[#@]/, '');
}

export function extractTagSubtype(raw: string): string {
  const clean = normalizeTagToken(raw);
  const colonIdx = clean.indexOf(':');
  if (colonIdx >= 0) {
    return clean.slice(colonIdx + 1).trim();
  }
  const slashIdx = clean.indexOf('/');
  if (slashIdx >= 0) {
    return clean.slice(slashIdx + 1).trim();
  }
  return clean;
}

export interface ResolveCollisionOptions {
  vitalLabel?: string;
  customRules?: TagCollisionRule[];
  overrideDefaultRules?: boolean;
}

export function resolveVitalCollision(
  sourceTags: Iterable<string>,
  targetTags: Iterable<string>,
  initialDelta: number,
  options: ResolveCollisionOptions = {},
): CollisionResolutionResult {
  const result: CollisionResolutionResult = {
    originalDelta: initialDelta,
    effectiveDelta: initialDelta,
    isCancelled: false,
    isInverted: false,
    conditionsToApply: [],
    matchedRules: [],
  };

  const targetTagList = Array.from(targetTags).map((t) => t.trim());
  const sourceTagList = Array.from(sourceTags).map((t) => t.trim());

  if (targetTagList.length === 0 || sourceTagList.length === 0) {
    return result;
  }

  const normalizedTargetSet = new Set<string>();
  for (const t of targetTagList) {
    normalizedTargetSet.add(normalizeTagToken(t));
    normalizedTargetSet.add(extractTagSubtype(t));
  }

  const normalizedSourceSet = new Set<string>();
  for (const s of sourceTagList) {
    normalizedSourceSet.add(normalizeTagToken(s));
    normalizedSourceSet.add(extractTagSubtype(s));
  }

  // ── TIER 1: Parametric Entity-Local Tag Overrides ───────────────────────────
  for (const rawTargetTag of targetTagList) {
    const parsed = parseTagPayload(rawTargetTag);
    const tagNameLower = parsed.name.toLowerCase();

    if (tagNameLower === 'immune' || tagNameLower === 'immunity') {
      const immuneType = (
        parsed.attributes?.type ??
        parsed.attributes?.condition ??
        parsed.attributes?.damage ??
        parsed.category
      )
        ?.toString()
        .toLowerCase();

      if (
        immuneType &&
        (normalizedSourceSet.has(immuneType) ||
          normalizedSourceSet.has(extractTagSubtype(immuneType)))
      ) {
        result.isCancelled = true;
        result.cancelReason = `Target possesses absolute immunity tag: ${rawTargetTag}`;
        result.effectiveDelta = 0;
        return result;
      }
    }

    if (tagNameLower === 'vulnerable' || tagNameLower === 'vulnerability') {
      const vulType = (
        parsed.attributes?.type ??
        parsed.attributes?.damage ??
        parsed.category
      )
        ?.toString()
        .toLowerCase();

      const factor =
        typeof parsed.attributes?.factor === 'number'
          ? parsed.attributes.factor
          : typeof parsed.scalarValue === 'number'
            ? parsed.scalarValue
            : 2.0;

      if (
        vulType &&
        (normalizedSourceSet.has(vulType) || normalizedSourceSet.has(extractTagSubtype(vulType)))
      ) {
        result.effectiveDelta *= factor;
        result.matchedRules.push({
          sourceTag: vulType,
          targetTag: rawTargetTag,
          effect: 'multiply_delta',
          description: `Entity-level parametric vulnerability multiplied delta by ${factor}x`,
        });
      }
    }

    if (tagNameLower === 'resistant' || tagNameLower === 'resistance') {
      const resType = (
        parsed.attributes?.type ??
        parsed.attributes?.damage ??
        parsed.category
      )
        ?.toString()
        .toLowerCase();

      const factor =
        typeof parsed.attributes?.factor === 'number'
          ? parsed.attributes.factor
          : typeof parsed.scalarValue === 'number'
            ? parsed.scalarValue
            : 0.5;

      if (
        resType &&
        (normalizedSourceSet.has(resType) || normalizedSourceSet.has(extractTagSubtype(resType)))
      ) {
        result.effectiveDelta *= factor;
        result.matchedRules.push({
          sourceTag: resType,
          targetTag: rawTargetTag,
          effect: 'multiply_delta',
          description: `Entity-level parametric resistance reduced delta by ${factor}x`,
        });
      }
    }
  }

  // ── TIER 2: Active Ruleset Collision Table ──────────────────────────────────
  const rulesToEvaluate = [
    ...(options.customRules || []),
    ...(options.overrideDefaultRules ? [] : DEFAULT_FANTASY_COLLISION_RULES),
  ];

  for (const rule of rulesToEvaluate) {
    const normSource = normalizeTagToken(rule.sourceTag);
    const normTarget = normalizeTagToken(rule.targetTag);

    const sourceMatches = normalizedSourceSet.has(normSource);
    const targetMatches = normalizedTargetSet.has(normTarget);

    if (sourceMatches && targetMatches) {
      switch (rule.effect) {
        case 'cancel_event':
          result.isCancelled = true;
          result.cancelReason =
            rule.description ||
            `Interaction cancelled by #${rule.targetTag} vs #${rule.sourceTag}`;
          result.effectiveDelta = 0;
          result.matchedRules.push({
            sourceTag: rule.sourceTag,
            targetTag: rule.targetTag,
            effect: 'cancel_event',
            description: rule.description || 'Action cancelled',
          });
          return result;

        case 'invert_polarity':
          result.effectiveDelta = -result.effectiveDelta;
          result.isInverted = true;
          result.matchedRules.push({
            sourceTag: rule.sourceTag,
            targetTag: rule.targetTag,
            effect: 'invert_polarity',
            description: rule.description || 'Polarity inverted',
          });
          break;

        case 'multiply_delta':
          if (typeof rule.params?.multiplier === 'number') {
            result.effectiveDelta *= rule.params.multiplier;
            result.matchedRules.push({
              sourceTag: rule.sourceTag,
              targetTag: rule.targetTag,
              effect: 'multiply_delta',
              description:
                rule.description || `Delta multiplied by ${rule.params.multiplier}x`,
            });
          }
          break;

        case 'flat_mitigate':
          if (typeof rule.params?.flatReduction === 'number') {
            if (result.effectiveDelta < 0) {
              result.effectiveDelta = Math.min(
                0,
                result.effectiveDelta + rule.params.flatReduction,
              );
            } else if (result.effectiveDelta > 0) {
              result.effectiveDelta = Math.max(
                0,
                result.effectiveDelta - rule.params.flatReduction,
              );
            }
            result.matchedRules.push({
              sourceTag: rule.sourceTag,
              targetTag: rule.targetTag,
              effect: 'flat_mitigate',
              description:
                rule.description || `Flat mitigation applied: ${rule.params.flatReduction}`,
            });
          }
          break;

        case 'apply_condition':
          if (rule.params?.condition) {
            result.conditionsToApply.push(rule.params.condition);
          }
          if (typeof rule.params?.multiplier === 'number') {
            result.effectiveDelta *= rule.params.multiplier;
          }
          result.matchedRules.push({
            sourceTag: rule.sourceTag,
            targetTag: rule.targetTag,
            effect: 'apply_condition',
            description:
              rule.description || `Applied condition ${rule.params?.condition}`,
          });
          break;
      }
    }
  }

  result.effectiveDelta = Math.round(result.effectiveDelta * 100) / 100;

  return result;
}
