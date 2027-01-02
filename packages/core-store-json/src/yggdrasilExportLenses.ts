// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core-store-json/src/yggdrasilExportLenses.ts | @lang: typescript | @theory: Zero-Dependency Portable Tree Lenses & Envelope Secrecy
// @intent: Read-only pure-string Mermaid (.mmd) and OPML 2.0 (.opml) exporters over any recursive Yggdrasil ContainerNode tree, honoring downward Envelope visibility and deterministic compareCodeUnit ordering with zero external dependencies.

import {
  compareCodeUnit,
  defaultPermsForBoundaryState,
  observerClearanceRank,
  requiredClearanceRank,
  resolveDeterministicParentContainerId,
  type ContainerNode,
  type ContainerSeamGrant,
  type CoreCardRecord,
  type CoreNodeBoundary,
  type FieldVisibility,
  type NodeContainmentState,
  type YggdrasilContainerKind,
} from '@workspace/core';
import type {
  CartridgeBoxContainerNode,
  CartridgeStackTreeNode,
} from './subsystemCartridges';

export interface YggdrasilExportTreeNode extends ContainerNode {
  readonly children?: readonly YggdrasilExportTreeNode[];
}

export type YggdrasilExportOrder = 'dfs' | 'bfs';

export interface YggdrasilExportStats {
  readonly emittedNodes: number;
  readonly omittedNodes: number;
  readonly truncatedByNodes: boolean;
  readonly truncatedByDepth: boolean;
}

export interface YggdrasilExportResult {
  readonly content: string;
  readonly stats: YggdrasilExportStats;
}

export interface YggdrasilExportOptions {
  readonly observerClearance?: FieldVisibility;
  readonly role?: 'creator' | 'external';
  readonly maxDepth?: number;
  readonly maxNodes?: number;
  readonly order?: YggdrasilExportOrder;
  readonly includeOmittedMarker?: boolean;
  readonly deterministicDateCreated?: string;
  readonly includeSeams?: boolean;
  readonly title?: string;
  readonly nodesById?:
    | ReadonlyMap<string, ContainerNode>
    | Readonly<Record<string, ContainerNode>>;
}

const DEFAULT_MAX_DEPTH = 16;
const DEFAULT_MAX_NODES = 500;

const VALID_CLEARANCES: ReadonlySet<string> = new Set<string>([
  'public',
  'known-to-related',
  'hidden',
  'author-only',
]);

const VALID_BOUNDARY_STATES: ReadonlySet<string> = new Set<string>([
  'open',
  'permeable',
  'sealed',
  'isolated',
]);

function normalizeClearance(raw: unknown): FieldVisibility | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toLowerCase();
  return VALID_CLEARANCES.has(trimmed) ? (trimmed as FieldVisibility) : undefined;
}

function normalizeBoundaryState(raw: unknown): NodeContainmentState | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toLowerCase();
  return VALID_BOUNDARY_STATES.has(trimmed) ? (trimmed as NodeContainmentState) : undefined;
}

function openBoundary(): CoreNodeBoundary {
  return {
    state: 'open',
    ...defaultPermsForBoundaryState('open'),
    clearance: 'public',
  };
}

/**
 * Resolves the effective observer clearance, failing closed to `'public'` for
 * non-creator roles when `observerClearance` is omitted.
 */
export function resolveObserverClearance(options?: YggdrasilExportOptions): FieldVisibility {
  const explicit = normalizeClearance(options?.observerClearance);
  if (explicit) return explicit;
  return options?.role === 'creator' ? 'author-only' : 'public';
}

/**
 * Structural Envelope visibility check. When false, the node AND its entire
 * descendant subtree must be omitted with zero stubs or placeholders.
 */
export function isContainerVisibleToObserver(
  node: Pick<ContainerNode, 'boundary'>,
  observerClearance: FieldVisibility,
): boolean {
  const boundary = node.boundary ?? openBoundary();
  const nodeClearance: FieldVisibility = boundary.clearance ?? 'public';
  if (observerClearanceRank(observerClearance) < requiredClearanceRank(nodeClearance)) {
    return false;
  }
  if (observerClearance !== 'author-only') {
    const state = String(boundary.state ?? 'open').trim().toLowerCase();
    if (state === 'sealed' || state === 'isolated') {
      return false;
    }
    const epiPerm = boundary.epistemicPermMilli;
    if (typeof epiPerm === 'number' && epiPerm <= 0) {
      return false;
    }
  }
  return true;
}

function lookupNodeFromMap(
  nodesById: YggdrasilExportOptions['nodesById'],
  id: string,
): ContainerNode | undefined {
  if (!nodesById) return undefined;
  if (nodesById instanceof Map) {
    return nodesById.get(id);
  }
  if (Object.prototype.hasOwnProperty.call(nodesById, id)) {
    return (nodesById as Readonly<Record<string, ContainerNode>>)[id];
  }
  return undefined;
}

function resolveSortedChildren(
  node: YggdrasilExportTreeNode,
  nodesById: YggdrasilExportOptions['nodesById'],
): YggdrasilExportTreeNode[] {
  const byId = new Map<string, YggdrasilExportTreeNode>();
  if (Array.isArray(node.children)) {
    for (let i = 0; i < node.children.length; i += 1) {
      const child = node.children[i];
      if (child && typeof child.id === 'string' && !byId.has(child.id)) {
        byId.set(child.id, child);
      }
    }
  }
  if (Array.isArray(node.childIds) && nodesById) {
    for (let i = 0; i < node.childIds.length; i += 1) {
      const cid = node.childIds[i];
      if (typeof cid !== 'string' || byId.has(cid)) continue;
      const resolved = lookupNodeFromMap(nodesById, cid);
      if (resolved) byId.set(resolved.id, resolved);
    }
  }
  return Array.from(byId.values()).sort((a, b) => compareCodeUnit(a.id, b.id));
}

function normalizePositiveBound(raw: number | undefined, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1) return fallback;
  return Math.floor(raw);
}

/**
 * Sanitizes text for safe inclusion inside quoted Mermaid node/subgraph labels.
 */
function escapeMermaidLabel(text: string): string {
  return String(text ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\[/g, '&#91;')
    .replace(/\]/g, '&#93;')
    .trim();
}

/**
 * Strict XML 1.0 attribute/text escaping with illegal control char stripping.
 */
function escapeXml(text: string): string {
  let out = '';
  const str = String(text ?? '');
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd)
    ) {
      switch (code) {
        case 0x26:
          out += '&amp;';
          break;
        case 0x3c:
          out += '&lt;';
          break;
        case 0x3e:
          out += '&gt;';
          break;
        case 0x22:
          out += '&quot;';
          break;
        case 0x27:
          out += '&apos;';
          break;
        default:
          out += str[i];
          break;
      }
    }
  }
  return out;
}

interface ExportSelectionPlan {
  readonly selectedIds: Set<string>;
  readonly omittedByParentId: Map<string, number>;
  readonly omittedNodes: number;
  readonly truncatedByNodes: boolean;
  readonly truncatedByDepth: boolean;
}

function getVisibleChildren(
  node: YggdrasilExportTreeNode,
  observerClearance: FieldVisibility,
  nodesById: YggdrasilExportOptions['nodesById'],
  ancestors: ReadonlySet<string>,
): YggdrasilExportTreeNode[] {
  const rawChildren = resolveSortedChildren(node, nodesById);
  const visibleChildren: YggdrasilExportTreeNode[] = [];
  for (let i = 0; i < rawChildren.length; i += 1) {
    const ch = rawChildren[i];
    if (!ancestors.has(ch.id) && isContainerVisibleToObserver(ch, observerClearance)) {
      visibleChildren.push(ch);
    }
  }
  return visibleChildren;
}

/**
 * Selects visible nodes to export in either DFS (default) or BFS level order,
 * strictly excluding invisible/sealed subtrees from both output and omission counts.
 */
function selectExportNodes(
  root: YggdrasilExportTreeNode,
  observerClearance: FieldVisibility,
  maxDepth: number,
  maxNodes: number,
  order: YggdrasilExportOrder,
  nodesById: YggdrasilExportOptions['nodesById'],
): ExportSelectionPlan {
  const selectedIds = new Set<string>();
  let truncatedByNodes = false;
  let truncatedByDepth = false;

  if (order === 'bfs') {
    const queue: Array<{ node: YggdrasilExportTreeNode; depth: number; ancestors: Set<string> }> = [
      { node: root, depth: 0, ancestors: new Set<string>([root.id]) },
    ];
    const queuedIds = new Set<string>([root.id]);
    let head = 0;
    while (head < queue.length) {
      const current = queue[head++];
      if (selectedIds.size >= maxNodes) {
        truncatedByNodes = true;
        break;
      }
      selectedIds.add(current.node.id);
      const visibleChildren = getVisibleChildren(
        current.node,
        observerClearance,
        nodesById,
        current.ancestors,
      );
      if (visibleChildren.length === 0) continue;
      if (current.depth >= maxDepth) {
        truncatedByDepth = true;
        continue;
      }
      for (let i = 0; i < visibleChildren.length; i += 1) {
        const ch = visibleChildren[i];
        if (queuedIds.has(ch.id)) continue;
        queuedIds.add(ch.id);
        const nextAncestors = new Set(current.ancestors);
        nextAncestors.add(ch.id);
        queue.push({ node: ch, depth: current.depth + 1, ancestors: nextAncestors });
      }
    }
  } else {
    const selectDfs = (
      node: YggdrasilExportTreeNode,
      depth: number,
      ancestors: Set<string>,
    ): void => {
      if (ancestors.has(node.id) || selectedIds.has(node.id)) return;
      if (!isContainerVisibleToObserver(node, observerClearance)) return;
      if (selectedIds.size >= maxNodes) {
        truncatedByNodes = true;
        return;
      }
      selectedIds.add(node.id);
      const nextAncestors = new Set(ancestors);
      nextAncestors.add(node.id);
      const visibleChildren = getVisibleChildren(node, observerClearance, nodesById, nextAncestors);
      if (visibleChildren.length === 0) return;
      if (depth >= maxDepth) {
        truncatedByDepth = true;
        return;
      }
      for (let i = 0; i < visibleChildren.length; i += 1) {
        if (selectedIds.size >= maxNodes) {
          truncatedByNodes = true;
          break;
        }
        selectDfs(visibleChildren[i], depth + 1, nextAncestors);
      }
    };
    selectDfs(root, 0, new Set<string>());
  }

  // Visible-only count pass (never touches sealed/invisible nodes or leaks their counts).
  const countedVisibleIds = new Set<string>();
  const attributedOmittedIds = new Set<string>();
  const omittedByParentId = new Map<string, number>();

  const countUnselectedSubtree = (
    node: YggdrasilExportTreeNode,
    ancestors: Set<string>,
  ): number => {
    if (ancestors.has(node.id)) return 0;
    if (!isContainerVisibleToObserver(node, observerClearance)) return 0;
    countedVisibleIds.add(node.id);
    let added = 0;
    if (!selectedIds.has(node.id) && !attributedOmittedIds.has(node.id)) {
      attributedOmittedIds.add(node.id);
      added = 1;
    }
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(node.id);
    const visibleChildren = getVisibleChildren(node, observerClearance, nodesById, nextAncestors);
    for (let i = 0; i < visibleChildren.length; i += 1) {
      added += countUnselectedSubtree(visibleChildren[i], nextAncestors);
    }
    return added;
  };

  const countFromSelected = (
    node: YggdrasilExportTreeNode,
    ancestors: Set<string>,
  ): void => {
    if (ancestors.has(node.id)) return;
    if (!isContainerVisibleToObserver(node, observerClearance)) return;
    countedVisibleIds.add(node.id);
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(node.id);
    const visibleChildren = getVisibleChildren(node, observerClearance, nodesById, nextAncestors);
    let omittedHere = 0;
    for (let i = 0; i < visibleChildren.length; i += 1) {
      const ch = visibleChildren[i];
      if (selectedIds.has(ch.id)) {
        countFromSelected(ch, nextAncestors);
      } else {
        omittedHere += countUnselectedSubtree(ch, nextAncestors);
      }
    }
    if (omittedHere > 0) {
      omittedByParentId.set(node.id, (omittedByParentId.get(node.id) ?? 0) + omittedHere);
    }
  };

  countFromSelected(root, new Set<string>());
  const omittedNodes = Math.max(0, countedVisibleIds.size - selectedIds.size);

  return {
    selectedIds,
    omittedByParentId,
    omittedNodes,
    truncatedByNodes,
    truncatedByDepth,
  };
}

/**
 * E1: Read-only pure-string serializer emitting bounded Mermaid (`flowchart TD` / `subgraph`)
 * syntax over any recursive Yggdrasil `ContainerNode` tree, honoring Envelope visibility.
 */
export function exportYggdrasilMermaid(
  root: YggdrasilExportTreeNode,
  options?: YggdrasilExportOptions,
): YggdrasilExportResult {
  const observerClearance = resolveObserverClearance(options);
  if (!root || !isContainerVisibleToObserver(root, observerClearance)) {
    return {
      content: 'flowchart TD\n%% empty\n',
      stats: {
        emittedNodes: 0,
        omittedNodes: 0,
        truncatedByNodes: false,
        truncatedByDepth: false,
      },
    };
  }

  const maxDepth = normalizePositiveBound(options?.maxDepth, DEFAULT_MAX_DEPTH);
  const maxNodes = normalizePositiveBound(options?.maxNodes, DEFAULT_MAX_NODES);
  const order: YggdrasilExportOrder = options?.order === 'bfs' ? 'bfs' : 'dfs';
  const includeOmittedMarker = options?.includeOmittedMarker === true;
  const includeSeams = options?.includeSeams !== false;
  const nodesById = options?.nodesById;

  const plan = selectExportNodes(root, observerClearance, maxDepth, maxNodes, order, nodesById);
  const lines: string[] = ['flowchart TD'];
  const mermaidIdByContainerId = new Map<string, string>();
  const collectedSeams: ContainerSeamGrant[] = [];
  let leafCounter = 0;
  let subgraphCounter = 0;
  let emittedCount = 0;

  const emitNode = (
    node: YggdrasilExportTreeNode,
    depth: number,
    ancestors: Set<string>,
  ): void => {
    if (ancestors.has(node.id) || !plan.selectedIds.has(node.id)) return;
    if (!isContainerVisibleToObserver(node, observerClearance)) return;

    emittedCount += 1;
    const indent = '  '.repeat(depth + 1);
    const label = escapeMermaidLabel(`[${node.kind}] ${node.label || node.id}`);

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(node.id);

    const selectedChildren = getVisibleChildren(node, observerClearance, nodesById, nextAncestors)
      .filter((ch) => plan.selectedIds.has(ch.id));

    if (includeSeams && Array.isArray(node.seams)) {
      for (let i = 0; i < node.seams.length; i += 1) {
        collectedSeams.push(node.seams[i]);
      }
    }

    if (selectedChildren.length > 0) {
      const sgId = `sg${subgraphCounter}`;
      subgraphCounter += 1;
      mermaidIdByContainerId.set(node.id, sgId);
      lines.push(`${indent}subgraph ${sgId}["${label}"]`);
      for (let i = 0; i < selectedChildren.length; i += 1) {
        emitNode(selectedChildren[i], depth + 1, nextAncestors);
      }
      lines.push(`${indent}end`);
    } else {
      const nId = `n${leafCounter}`;
      leafCounter += 1;
      mermaidIdByContainerId.set(node.id, nId);
      lines.push(`${indent}${nId}["${label}"]`);
    }
  };

  emitNode(root, 0, new Set<string>());

  if (includeSeams && collectedSeams.length > 0) {
    const seamLines = new Set<string>();
    for (let i = 0; i < collectedSeams.length; i += 1) {
      const seam = collectedSeams[i];
      if (!seam) continue;
      if (observerClearanceRank(observerClearance) < requiredClearanceRank(seam.clearance)) continue;
      const fromId = mermaidIdByContainerId.get(seam.fromContainerId);
      const toId = mermaidIdByContainerId.get(seam.toContainerId);
      if (!fromId || !toId) continue;
      const rel = escapeMermaidLabel(seam.relation || 'seam');
      seamLines.add(`  ${fromId} -. "${rel}" .-> ${toId}`);
    }
    const sortedSeams = Array.from(seamLines).sort(compareCodeUnit);
    for (let i = 0; i < sortedSeams.length; i += 1) {
      lines.push(sortedSeams[i]);
    }
  }

  if (includeOmittedMarker && plan.omittedNodes > 0) {
    lines.push(`%% [... ${plan.omittedNodes} omitted]`);
  }

  if (plan.truncatedByNodes || plan.truncatedByDepth) {
    const reasons: string[] = [];
    if (plan.truncatedByNodes) reasons.push(`maxNodes=${maxNodes}`);
    if (plan.truncatedByDepth) reasons.push(`maxDepth=${maxDepth}`);
    lines.push(`%% truncated: ${reasons.join(', ')}`);
  }

  return {
    content: `${lines.join('\n')}\n`,
    stats: {
      emittedNodes: emittedCount,
      omittedNodes: plan.omittedNodes,
      truncatedByNodes: plan.truncatedByNodes,
      truncatedByDepth: plan.truncatedByDepth,
    },
  };
}

/**
 * E2: Read-only pure-string serializer emitting valid OPML 2.0 XML outlines mirroring
 * the exact recursive `parentContainerId` hierarchy, honoring Envelope visibility.
 * Omits wall-clock timestamps for deterministic dual-locale byte parity.
 */
export function exportYggdrasilOpml(
  root: YggdrasilExportTreeNode,
  options?: YggdrasilExportOptions,
): YggdrasilExportResult {
  const observerClearance = resolveObserverClearance(options);
  const titleText = escapeXml(options?.title || root?.label || root?.id || 'Yggdrasil');
  const maxDepth = normalizePositiveBound(options?.maxDepth, DEFAULT_MAX_DEPTH);
  const maxNodes = normalizePositiveBound(options?.maxNodes, DEFAULT_MAX_NODES);
  const order: YggdrasilExportOrder = options?.order === 'bfs' ? 'bfs' : 'dfs';
  const includeOmittedMarker = options?.includeOmittedMarker === true;
  const deterministicDateCreated =
    typeof options?.deterministicDateCreated === 'string' && options.deterministicDateCreated.trim().length > 0
      ? options.deterministicDateCreated.trim()
      : undefined;
  const nodesById = options?.nodesById;

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${titleText}</title>`,
  ];
  if (deterministicDateCreated) {
    lines.push(`    <dateCreated>${escapeXml(deterministicDateCreated)}</dateCreated>`);
  }
  lines.push('  </head>');
  lines.push('  <body>');

  if (!root || !isContainerVisibleToObserver(root, observerClearance)) {
    lines.push('  </body>');
    lines.push('</opml>');
    return {
      content: `${lines.join('\n')}\n`,
      stats: {
        emittedNodes: 0,
        omittedNodes: 0,
        truncatedByNodes: false,
        truncatedByDepth: false,
      },
    };
  }

  const plan = selectExportNodes(root, observerClearance, maxDepth, maxNodes, order, nodesById);
  let emittedCount = 0;

  const emitNode = (
    node: YggdrasilExportTreeNode,
    depth: number,
    ancestors: Set<string>,
  ): void => {
    if (ancestors.has(node.id) || !plan.selectedIds.has(node.id)) return;
    if (!isContainerVisibleToObserver(node, observerClearance)) return;

    emittedCount += 1;
    const indent = '  '.repeat(depth + 2);
    const boundary = node.boundary ?? openBoundary();
    const attrs: string[] = [
      `text="${escapeXml(node.label || node.id)}"`,
      `id="${escapeXml(node.id)}"`,
      `kind="${escapeXml(node.kind)}"`,
    ];
    if (node.parentContainerId) {
      attrs.push(`parentContainerId="${escapeXml(node.parentContainerId)}"`);
    }
    attrs.push(`boundaryState="${escapeXml(boundary.state ?? 'open')}"`);
    attrs.push(`clearance="${escapeXml(boundary.clearance ?? 'public')}"`);

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(node.id);

    const selectedChildren = getVisibleChildren(node, observerClearance, nodesById, nextAncestors)
      .filter((ch) => plan.selectedIds.has(ch.id));
    const omittedHere = includeOmittedMarker ? (plan.omittedByParentId.get(node.id) ?? 0) : 0;

    if (selectedChildren.length > 0 || omittedHere > 0) {
      lines.push(`${indent}<outline ${attrs.join(' ')}>`);
      for (let i = 0; i < selectedChildren.length; i += 1) {
        emitNode(selectedChildren[i], depth + 1, nextAncestors);
      }
      if (omittedHere > 0) {
        lines.push(`${indent}  <outline text="[... ${omittedHere} omitted]"/>`);
      }
      lines.push(`${indent}</outline>`);
    } else {
      lines.push(`${indent}<outline ${attrs.join(' ')}/>`);
    }
  };

  emitNode(root, 0, new Set<string>());

  if (plan.truncatedByNodes || plan.truncatedByDepth) {
    const reasons: string[] = [];
    if (plan.truncatedByNodes) reasons.push(`maxNodes=${maxNodes}`);
    if (plan.truncatedByDepth) reasons.push(`maxDepth=${maxDepth}`);
    lines.push(`    <!-- truncated: ${escapeXml(reasons.join(', '))} -->`);
  }

  lines.push('  </body>');
  lines.push('</opml>');
  return {
    content: `${lines.join('\n')}\n`,
    stats: {
      emittedNodes: emittedCount,
      omittedNodes: plan.omittedNodes,
      truncatedByNodes: plan.truncatedByNodes,
      truncatedByDepth: plan.truncatedByDepth,
    },
  };
}

/**
 * Adapts a recursive Wave D `CartridgeStackTreeNode` (cartridge, nested sub-cartridges,
 * `Box` container nodes, and leaf card NUIDs) into a `YggdrasilExportTreeNode`.
 */
export function buildExportTreeFromCartridgeStackTree(
  tree: CartridgeStackTreeNode,
): YggdrasilExportTreeNode {
  const boxes = Array.isArray(tree.boxes) ? tree.boxes : [];
  const boxMap = new Map<string, CartridgeBoxContainerNode>();
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i];
    if (box && typeof box.id === 'string') {
      boxMap.set(box.id, box);
    }
  }

  const boxChildrenByParent = new Map<string, CartridgeBoxContainerNode[]>();
  for (const box of boxMap.values()) {
    const pid = boxMap.has(box.parentContainerId) ? box.parentContainerId : tree.containerId;
    const list = boxChildrenByParent.get(pid);
    if (list) list.push(box);
    else boxChildrenByParent.set(pid, [box]);
  }
  for (const list of boxChildrenByParent.values()) {
    list.sort((a, b) => compareCodeUnit(a.id, b.id));
  }

  const visitedBoxes = new Set<string>();
  const buildBoxNode = (box: CartridgeBoxContainerNode): YggdrasilExportTreeNode => {
    visitedBoxes.add(box.id);
    const children: YggdrasilExportTreeNode[] = [];
    const nestedBoxes = boxChildrenByParent.get(box.id) ?? [];
    for (let i = 0; i < nestedBoxes.length; i += 1) {
      if (!visitedBoxes.has(nestedBoxes[i].id)) {
        children.push(buildBoxNode(nestedBoxes[i]));
      }
    }
    const cardNuids = Array.isArray(box.childCardNuids)
      ? Array.from(new Set(box.childCardNuids)).sort(compareCodeUnit)
      : [];
    for (let i = 0; i < cardNuids.length; i += 1) {
      const nuid = cardNuids[i];
      children.push({
        id: nuid,
        kind: 'card',
        label: nuid,
        parentContainerId: box.id,
        childIds: [],
        boundary: openBoundary(),
      });
    }
    children.sort((a, b) => compareCodeUnit(a.id, b.id));
    return {
      id: box.id,
      kind: 'box',
      label: box.name || box.id,
      parentContainerId: box.parentContainerId,
      childIds: children.map((c) => c.id),
      boundary: box.boundary ?? openBoundary(),
      children,
    };
  };

  const directBoxes = boxChildrenByParent.get(tree.containerId) ?? [];
  const rootChildren: YggdrasilExportTreeNode[] = [];
  for (let i = 0; i < directBoxes.length; i += 1) {
    if (!visitedBoxes.has(directBoxes[i].id)) {
      rootChildren.push(buildBoxNode(directBoxes[i]));
    }
  }

  const childCartridges = Array.isArray(tree.children)
    ? [...tree.children].sort((a, b) => compareCodeUnit(a.containerId, b.containerId))
    : [];
  for (let i = 0; i < childCartridges.length; i += 1) {
    rootChildren.push(buildExportTreeFromCartridgeStackTree(childCartridges[i]));
  }
  rootChildren.sort((a, b) => compareCodeUnit(a.id, b.id));

  return {
    id: tree.containerId,
    kind: tree.containerKind,
    label: tree.manifest?.subsystemId || tree.containerId,
    parentContainerId: tree.parentContainerId ?? null,
    childIds: rootChildren.map((c) => c.id),
    boundary: openBoundary(),
    children: rootChildren,
  };
}

function inferContainerKindFromId(id: string): YggdrasilContainerKind {
  if (id.startsWith('vault:')) return 'vault';
  if (id.startsWith('shelf:')) return 'shelf';
  if (id.startsWith('sub-cartridge:')) return 'sub-cartridge';
  if (id.startsWith('cartridge:')) return 'cartridge';
  if (id.startsWith('box:')) return 'box';
  return 'card';
}

function inferCardBoundary(card: CoreCardRecord): CoreNodeBoundary {
  const fields = card.fields && typeof card.fields === 'object' ? card.fields : undefined;
  if (card.boundary && typeof card.boundary === 'object') {
    const state = normalizeBoundaryState(card.boundary.state) ?? 'open';
    const perms = defaultPermsForBoundaryState(state);
    return {
      state,
      epistemicPermMilli:
        typeof card.boundary.epistemicPermMilli === 'number'
          ? card.boundary.epistemicPermMilli
          : perms.epistemicPermMilli,
      causalPermMilli:
        typeof card.boundary.causalPermMilli === 'number'
          ? card.boundary.causalPermMilli
          : perms.causalPermMilli,
      kineticPermMilli:
        typeof card.boundary.kineticPermMilli === 'number'
          ? card.boundary.kineticPermMilli
          : perms.kineticPermMilli,
      physicalPermMilli:
        typeof card.boundary.physicalPermMilli === 'number'
          ? card.boundary.physicalPermMilli
          : perms.physicalPermMilli,
      clearance: normalizeClearance(card.boundary.clearance) ?? 'public',
    };
  }

  const fieldState = normalizeBoundaryState(fields?.boundary_state);
  const fieldClearance =
    normalizeClearance(fields?.clearance) ?? normalizeClearance(fields?.visibility);
  const isSealedFlag =
    fields?.sealed === true || fields?.is_sealed === true || fields?.is_secret === true;

  if (fieldState || fieldClearance || isSealedFlag) {
    const state: NodeContainmentState = fieldState ?? (isSealedFlag ? 'sealed' : 'open');
    const clearance: FieldVisibility =
      fieldClearance ?? (isSealedFlag ? 'author-only' : 'public');
    return {
      state,
      ...defaultPermsForBoundaryState(state),
      clearance,
    };
  }

  return openBoundary();
}

/**
 * Adapts a vault card collection into a rooted recursive `YggdrasilExportTreeNode`,
 * resolving each card's parent via `resolveDeterministicParentContainerId` and
 * synthesizing intermediate `shelf`/`cartridge`/`sub-cartridge`/`box` containers
 * (including splitting nested `box:a/b` paths so `box:a` parents `box:a/b`).
 */
export function buildExportTreeFromVault(vault: {
  readonly cards: readonly CoreCardRecord[];
  readonly workspaceId?: string;
}): YggdrasilExportTreeNode {
  const workspaceId = (vault.workspaceId ?? 'default').trim() || 'default';
  const rootId = `vault:${workspaceId}`;

  interface MutableNode {
    id: string;
    kind: YggdrasilContainerKind;
    label: string;
    parentContainerId: string | null;
    boundary: CoreNodeBoundary;
    children: Map<string, MutableNode>;
  }

  const nodes = new Map<string, MutableNode>();
  const ensureNode = (
    id: string,
    kind: YggdrasilContainerKind,
    label: string,
    parentContainerId: string | null,
    boundary: CoreNodeBoundary,
  ): MutableNode => {
    const existing = nodes.get(id);
    if (existing) return existing;
    const created: MutableNode = {
      id,
      kind,
      label,
      parentContainerId,
      boundary,
      children: new Map<string, MutableNode>(),
    };
    nodes.set(id, created);
    return created;
  };

  ensureNode(rootId, 'vault', workspaceId, null, openBoundary());

  const ensureSyntheticContainerChain = (containerId: string): void => {
    if (nodes.has(containerId) || containerId === rootId) return;
    if (containerId.startsWith('box:')) {
      const boxPath = containerId
        .slice(4)
        .replace(/\\/g, '/')
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      let prevParent = rootId;
      for (let i = 0; i < boxPath.length; i += 1) {
        const segName = boxPath.slice(0, i + 1).join('/');
        const segId = `box:${segName}`;
        ensureNode(segId, 'box', segName, prevParent, openBoundary());
        prevParent = segId;
      }
      return;
    }
    const kind = inferContainerKindFromId(containerId);
    const colon = containerId.indexOf(':');
    const label = colon >= 0 ? containerId.slice(colon + 1) || containerId : containerId;
    ensureNode(containerId, kind, label, rootId, openBoundary());
  };

  const rawCards = Array.isArray(vault.cards) ? vault.cards : [];
  const activeCards = rawCards
    .filter((c) => c && typeof c.nuid === 'string' && c.nuid.length > 0 && c.deleted !== true)
    .sort((a, b) => compareCodeUnit(a.nuid, b.nuid));

  for (let i = 0; i < activeCards.length; i += 1) {
    const card = activeCards[i];
    const parentId = resolveDeterministicParentContainerId(card, rootId) ?? rootId;
    const boundary = inferCardBoundary(card);
    const existing = nodes.get(card.nuid);
    if (existing) {
      existing.label = card.title || card.nuid;
      existing.parentContainerId = parentId === card.nuid ? rootId : parentId;
      existing.boundary = boundary;
      existing.kind = card.sig === 'BOX' ? 'box' : inferContainerKindFromId(card.nuid);
    } else {
      ensureNode(
        card.nuid,
        card.sig === 'BOX' ? 'box' : inferContainerKindFromId(card.nuid),
        card.title || card.nuid,
        parentId === card.nuid ? rootId : parentId,
        boundary,
      );
    }
  }

  // Synthesize missing parent containers (including split nested box:a/b chains).
  const initialIds = Array.from(nodes.keys()).sort(compareCodeUnit);
  for (let i = 0; i < initialIds.length; i += 1) {
    const node = nodes.get(initialIds[i]);
    if (!node || !node.parentContainerId || node.parentContainerId === node.id) continue;
    if (!nodes.has(node.parentContainerId)) {
      ensureSyntheticContainerChain(node.parentContainerId);
    }
  }

  // Wire parent -> child adjacency deterministically, guarding against cycles.
  const attachesToAncestor = (childId: string, candidateParentId: string): boolean => {
    const seen = new Set<string>();
    let cur: string | null = candidateParentId;
    while (cur !== null && !seen.has(cur)) {
      if (cur === childId) return true;
      seen.add(cur);
      cur = nodes.get(cur)?.parentContainerId ?? null;
    }
    return false;
  };

  for (const node of nodes.values()) {
    if (node.id === rootId) continue;
    const targetParentId =
      node.parentContainerId &&
      nodes.has(node.parentContainerId) &&
      !attachesToAncestor(node.id, node.parentContainerId)
        ? node.parentContainerId
        : rootId;
    node.parentContainerId = targetParentId;
    const parentNode = nodes.get(targetParentId);
    if (parentNode && parentNode.id !== node.id) {
      parentNode.children.set(node.id, node);
    }
  }

  const freeze = (m: MutableNode, visited: Set<string>): YggdrasilExportTreeNode => {
    const nextVisited = new Set(visited);
    nextVisited.add(m.id);
    const sortedChildren = Array.from(m.children.values())
      .filter((ch) => !nextVisited.has(ch.id))
      .sort((a, b) => compareCodeUnit(a.id, b.id))
      .map((ch) => freeze(ch, nextVisited));
    return {
      id: m.id,
      kind: m.kind,
      label: m.label,
      parentContainerId: m.parentContainerId,
      childIds: sortedChildren.map((c) => c.id),
      boundary: m.boundary,
      children: sortedChildren,
    };
  };

  return freeze(nodes.get(rootId)!, new Set<string>());
}
