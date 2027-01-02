// @target: /packages/core/src/cognition/containerTree.ts [new file] | @lang: typescript | @theory: Recursive Containment Hierarchy & Envelope Non-Interference
// @intent: Pure 1:1 recursive Yggdrasil ContainerNode contract covering vault > shelf > cartridge > sub-cartridge > box > card, deterministic parentContainerId resolution, cycle detection, LCA computation, and clearance-checked seam authorization.

import type { CoreNodeBoundary, FieldVisibility } from '../persistence/store';

export const YGGDRASIL_CONTAINER_KINDS = [
  'vault',
  'shelf',
  'cartridge',
  'sub-cartridge',
  'box',
  'card',
] as const;

export type YggdrasilContainerKind = (typeof YGGDRASIL_CONTAINER_KINDS)[number];

const CONTAINER_KIND_SET: ReadonlySet<string> = new Set<string>(YGGDRASIL_CONTAINER_KINDS);

export function isYggdrasilContainerKind(value: unknown): value is YggdrasilContainerKind {
  return typeof value === 'string' && CONTAINER_KIND_SET.has(value);
}

export interface ContainerSeamGrant {
  readonly fromContainerId: string;
  readonly toContainerId: string;
  readonly lcaContainerId: string;
  readonly clearance: FieldVisibility;
  readonly relation?: string;
}

export interface ContainerNode {
  readonly id: string;
  readonly kind: YggdrasilContainerKind;
  readonly label: string;
  readonly parentContainerId: string | null;
  readonly childIds: readonly string[];
  readonly boundary: CoreNodeBoundary;
  readonly seams?: readonly ContainerSeamGrant[];
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * Fail-closed least-privilege clearance rank for an observer:
 * unrecognized values always downgrade to `0` (`'public'`).
 */
export function observerClearanceRank(clearance: unknown): number {
  switch (clearance) {
    case 'public':
      return 0;
    case 'known-to-related':
      return 1;
    case 'hidden':
      return 2;
    case 'author-only':
      return 3;
    default:
      return 0;
  }
}

/**
 * Fail-closed deny clearance rank for a required boundary/seam threshold:
 * unrecognized values always escalate to `3` (`'author-only'`).
 */
export function requiredClearanceRank(clearance: unknown): number {
  switch (clearance) {
    case 'public':
      return 0;
    case 'known-to-related':
      return 1;
    case 'hidden':
      return 2;
    case 'author-only':
      return 3;
    default:
      return 3;
  }
}

/**
 * Backward-compatible alias for `requiredClearanceRank` (fail-closed deny on unknown values).
 * New callers should explicitly choose `observerClearanceRank` vs `requiredClearanceRank`.
 */
export function clearanceRank(clearance: FieldVisibility): number {
  return requiredClearanceRank(clearance);
}

function nonEmptyTrimmed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolves a deterministic `parentContainerId` for any card/node across the recursive
 * Yggdrasil hierarchy (`vault > shelf > cartridge > sub-cartridge > box > card`).
 */
export function resolveDeterministicParentContainerId(
  input: {
    readonly parentPlaceNuid?: string | null;
    readonly fields?: Record<string, unknown>;
    readonly tags?: readonly string[];
  },
  fallbackParentId?: string | null,
): string | null {
  const fields = input.fields && typeof input.fields === 'object' ? input.fields : undefined;
  const explicitParent = nonEmptyTrimmed(fields?.parent_container_id);
  if (explicitParent) return explicitParent;

  const placeParent = nonEmptyTrimmed(input.parentPlaceNuid);
  if (placeParent) return placeParent;

  const serviceBox = nonEmptyTrimmed(fields?.service_box);
  if (serviceBox) {
    return serviceBox.startsWith('box:') ? serviceBox : `box:${serviceBox}`;
  }
  if (Array.isArray(input.tags)) {
    for (let i = 0; i < input.tags.length; i += 1) {
      const raw = input.tags[i];
      if (typeof raw === 'string' && raw.startsWith('box:')) {
        const boxName = raw.slice(4).trim();
        if (boxName) return `box:${boxName}`;
      }
    }
  }

  const subCartId = nonEmptyTrimmed(fields?.sub_cartridge_id);
  if (subCartId) {
    return subCartId.startsWith('sub-cartridge:') ? subCartId : `sub-cartridge:${subCartId}`;
  }

  const cartId = nonEmptyTrimmed(fields?.cartridge_id) ?? nonEmptyTrimmed(fields?.repo_scope);
  if (cartId) {
    return cartId.startsWith('cartridge:') ? cartId : `cartridge:${cartId}`;
  }

  const shelfId = nonEmptyTrimmed(fields?.shelf_id);
  if (shelfId) {
    return shelfId.startsWith('shelf:') ? shelfId : `shelf:${shelfId}`;
  }

  const vaultId = nonEmptyTrimmed(fields?.vault_id);
  if (vaultId) {
    return vaultId.startsWith('vault:') ? vaultId : `vault:${vaultId}`;
  }

  return nonEmptyTrimmed(fallbackParentId) ?? null;
}

/**
 * Returns the cycle-guarded ancestor chain starting with `nodeId` itself up to the root.
 */
export function getAncestorChain(
  nodeId: string,
  parentOf: (id: string) => string | null,
): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let cur: string | null = nodeId;
  while (cur !== null && !seen.has(cur)) {
    seen.add(cur);
    chain.push(cur);
    cur = parentOf(cur);
  }
  return chain;
}

/**
 * Validates that a container map forms a strict forest/tree with zero cycles.
 */
export function validateContainerTreeAcyclic(
  nodes: ReadonlyMap<string, Pick<ContainerNode, 'id' | 'parentContainerId'>>,
): { readonly ok: true } | { readonly ok: false; readonly cyclePath: readonly string[] } {
  // 0 = unvisited, 1 = visiting, 2 = verified acyclic
  const state = new Map<string, number>();
  for (const id of nodes.keys()) {
    if ((state.get(id) ?? 0) === 2) continue;
    const stack: string[] = [];
    const stackIdx = new Map<string, number>();
    let cur: string | null = id;
    while (cur !== null) {
      const st = state.get(cur) ?? 0;
      if (st === 2) break;
      if (st === 1) {
        const start = stackIdx.get(cur) ?? 0;
        return { ok: false, cyclePath: [...stack.slice(start), cur] };
      }
      state.set(cur, 1);
      stackIdx.set(cur, stack.length);
      stack.push(cur);
      const node = nodes.get(cur);
      cur = node ? node.parentContainerId : null;
    }
    for (let i = 0; i < stack.length; i += 1) {
      state.set(stack[i], 2);
    }
  }
  return { ok: true };
}

/**
 * Finds the lowest common ancestor (LCA) of two nodes in a container tree and reports
 * whether they sit in distinct sibling branches (requiring an explicit clearance-checked seam).
 */
export function findLowestCommonAncestor(
  nodeA: string,
  nodeB: string,
  parentOf: (id: string) => string | null,
): {
  readonly lcaId: string | null;
  readonly pathFromA: readonly string[];
  readonly pathFromB: readonly string[];
  readonly isSiblingBranch: boolean;
} {
  if (nodeA === nodeB) {
    return { lcaId: nodeA, pathFromA: [nodeA], pathFromB: [nodeB], isSiblingBranch: false };
  }
  const chainA = getAncestorChain(nodeA, parentOf);
  const chainB = getAncestorChain(nodeB, parentOf);
  const indexA = new Map<string, number>();
  for (let i = 0; i < chainA.length; i += 1) {
    indexA.set(chainA[i], i);
  }
  for (let j = 0; j < chainB.length; j += 1) {
    const candidate = chainB[j];
    const i = indexA.get(candidate);
    if (i !== undefined) {
      const pathFromA = chainA.slice(0, i + 1);
      const pathFromB = chainB.slice(0, j + 1);
      return {
        lcaId: candidate,
        pathFromA,
        pathFromB,
        isSiblingBranch: i > 0 && j > 0,
      };
    }
  }
  return {
    lcaId: null,
    pathFromA: chainA,
    pathFromB: chainB,
    isSiblingBranch: true,
  };
}
