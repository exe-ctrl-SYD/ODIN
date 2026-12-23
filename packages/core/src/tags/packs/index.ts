// @target: /packages/core/src/tags/packs/index.ts [new file] | @lang: typescript | @theory: Modular Pack Registry & Checksum Receipts
// @intent: Compose Wave 1 default (68 tags: 22 universalCore + 36 miloBatch1 + 10 voidRndWave1) and Wave 2 opt-in (70 tags) into 138 zero-overlap tags with deterministic activePackDigest receipts.

import { compareCodeUnit } from '../../kernel/fixedMath';
import { assertNoTagIdCollisions } from '../tagCollision';
import {
  DEFAULT_TAG_BEHAVIOR_BUNDLES,
  TagActionBehaviorRegistry,
  type TagBehaviorBundle,
} from '../tagActionBehaviors';
import { MILO_BATCH_1_BUNDLES } from './miloBatch1';
import { MILO_BATCH_2_BUNDLES } from './miloBatch2';
import {
  VOID_RND_PARKING_LOT_TAGS,
  VOID_RND_WAVE1_BUNDLES,
  VOID_RND_WAVE2_BUNDLES,
} from './voidRndSystems';

export * from './miloBatch1';
export * from './miloBatch2';
export * from './voidRndSystems';

export type TagPackId =
  | 'universalCore'
  | 'miloBatch1'
  | 'voidRndWave1'
  | 'miloBatch2'
  | 'voidRndWave2';

export interface TagPackManifest {
  readonly id: TagPackId;
  readonly version: number;
  readonly wave: 1 | 2;
  readonly defaultEnabled: boolean;
  readonly summary: string;
  readonly bundles: readonly TagBehaviorBundle[];
}

export const TAG_PACK_MANIFESTS: Readonly<Record<TagPackId, TagPackManifest>> = {
  universalCore: {
    id: 'universalCore',
    version: 1,
    wave: 1,
    defaultEnabled: true,
    summary: '22 always-on universal core tags (#archer..#deep_work).',
    bundles: DEFAULT_TAG_BEHAVIOR_BUNDLES,
  },
  miloBatch1: {
    id: 'miloBatch1',
    version: 1,
    wave: 1,
    defaultEnabled: true,
    summary: '36 everyday & work-ops tags (Wave 1 default).',
    bundles: MILO_BATCH_1_BUNDLES,
  },
  voidRndWave1: {
    id: 'voidRndWave1',
    version: 1,
    wave: 1,
    defaultEnabled: true,
    summary: '10 high-safety Void R&D tags (Wave 1 default).',
    bundles: VOID_RND_WAVE1_BUNDLES,
  },
  miloBatch2: {
    id: 'miloBatch2',
    version: 1,
    wave: 2,
    defaultEnabled: false,
    summary: '38 life, learning, agent-ops & energy tags (Wave 2 opt-in).',
    bundles: MILO_BATCH_2_BUNDLES,
  },
  voidRndWave2: {
    id: 'voidRndWave2',
    version: 1,
    wave: 2,
    defaultEnabled: false,
    summary: '32 remaining Void R&D systems/science tags (Wave 2 opt-in).',
    bundles: VOID_RND_WAVE2_BUNDLES,
  },
};

export const WAVE1_DEFAULT_PACK_IDS: readonly TagPackId[] = [
  'universalCore',
  'miloBatch1',
  'voidRndWave1',
] as const;

export const ALL_TAG_PACK_IDS: readonly TagPackId[] = [
  'universalCore',
  'miloBatch1',
  'voidRndWave1',
  'miloBatch2',
  'voidRndWave2',
] as const;

function fnv1aHex(raw: string): string {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Resolves requested pack IDs (or aliases `wave1`, `wave2`, `all`, `voidRndSystems`)
 * while guaranteeing `universalCore` stays enabled.
 */
export function resolveEnabledPackIds(requested?: readonly string[]): TagPackId[] {
  const source = requested && requested.length > 0 ? requested : WAVE1_DEFAULT_PACK_IDS;
  const set = new Set<TagPackId>(['universalCore']);
  for (const raw of source) {
    const clean = String(raw ?? '').trim();
    if (!clean) continue;
    if (clean === 'wave1') {
      set.add('miloBatch1');
      set.add('voidRndWave1');
    } else if (clean === 'wave2' || clean === 'all') {
      for (const id of ALL_TAG_PACK_IDS) set.add(id);
    } else if (clean === 'voidRndSystems') {
      set.add('voidRndWave1');
      set.add('voidRndWave2');
    } else if (Object.prototype.hasOwnProperty.call(TAG_PACK_MANIFESTS, clean)) {
      set.add(clean as TagPackId);
    }
  }
  return Array.from(set).sort(compareCodeUnit);
}

/**
 * Emits a deterministic checksum receipt over sorted enabled packs and tag IDs.
 * Matches TagActionBehaviorRegistry.activePackDigest for identical pack sets.
 */
export function computeActivePackDigest(packIds: readonly TagPackId[]): string {
  const sorted = Array.from(new Set(packIds)).sort(compareCodeUnit);
  const tagSet = new Set<string>();
  for (const id of sorted) {
    for (const b of TAG_PACK_MANIFESTS[id].bundles) {
      const clean = b.tag.trim().toLowerCase();
      tagSet.add(clean.startsWith('#') ? clean : `#${clean}`);
    }
  }
  const tagList = Array.from(tagSet).sort(compareCodeUnit);
  return fnv1aHex(`packs:${sorted.join(',')}|count:${tagList.length}|tags:${tagList.join(',')}`);
}

export function collectBundlesForPacks(requested?: readonly string[]): {
  readonly enabledPacks: TagPackId[];
  readonly activePackDigest: string;
  readonly bundles: TagBehaviorBundle[];
} {
  const enabledPacks = resolveEnabledPackIds(requested);
  const bundles: TagBehaviorBundle[] = [];
  for (const id of enabledPacks) {
    bundles.push(...TAG_PACK_MANIFESTS[id].bundles);
  }
  assertNoTagIdCollisions(bundles);
  return {
    enabledPacks,
    activePackDigest: computeActivePackDigest(enabledPacks),
    bundles,
  };
}

export function createTagBehaviorRegistryForPacks(
  requested?: readonly string[],
): TagActionBehaviorRegistry {
  const { enabledPacks, activePackDigest, bundles } = collectBundlesForPacks(requested);
  return new TagActionBehaviorRegistry(bundles, {
    enabledPacks,
    activePackDigest,
  });
}

export function getWave1DefaultTagBehaviorRegistry(): TagActionBehaviorRegistry {
  return createTagBehaviorRegistryForPacks(WAVE1_DEFAULT_PACK_IDS);
}

export { VOID_RND_PARKING_LOT_TAGS };
