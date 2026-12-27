// @target: /packages/core/src/knowledge/huginn/tbdFrontierMapper.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Discover non-pushy [TBD] interpolation gaps between canon anchors and extrapolation endpoints at the frontier of authoring.

import {
  type TbdHorizonNode,
  type HuginnPathNode,
  type HuginnPathEdge,
} from './contracts';
import {
  getDefaultTemplateForSig,
  listTemplateFields,
  resolveTemplateField,
} from '../../cards/templateRegistry';
import { calculateTagDistance } from './huginnNavigator';

export interface FrontierScanOptions {
  minTagAffinityThreshold?: number;
  maxInterpolationHops?: number;
  ignoreSelfLinks?: boolean;
}

export interface FrontierScanReport {
  interpolations: TbdHorizonNode[];
  extrapolations: TbdHorizonNode[];
  missingSigFields: TbdHorizonNode[];
  unlinkedMentions: TbdHorizonNode[];
  totalGapsDiscovered: number;
}

const FRONTIER_BOILERPLATE_TAGS = new Set<string>([
  'self-vault-auto',
  'odin-doc',
  'passage',
  'ast-ear',
  'source-section',
  'source-box',
  'odin-task',
  'cold-storage',
  'auto-hypernym',
]);

function stripBoilerplateTags(tags: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const clean = String(raw ?? '').trim();
    if (!clean) continue;
    if (FRONTIER_BOILERPLATE_TAGS.has(clean.toLowerCase())) continue;
    out.push(clean);
  }
  return out;
}

export class TbdFrontierMapper {
  public scanFrontier(
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    options: FrontierScanOptions = {},
  ): FrontierScanReport {
    const affinityThreshold = options.minTagAffinityThreshold ?? 0.60;
    const interpolations: TbdHorizonNode[] = [];
    const extrapolations: TbdHorizonNode[] = [];
    const missingSigFields: TbdHorizonNode[] = [];
    const unlinkedMentions: TbdHorizonNode[] = [];

    const adjacency = new Map<string, Set<string>>();
    for (const [id] of nodes) {
      adjacency.set(id, new Set());
    }
    for (const e of edges) {
      if (!adjacency.has(e.source)) adjacency.set(e.source, new Set());
      if (!adjacency.has(e.target)) adjacency.set(e.target, new Set());
      adjacency.get(e.source)!.add(e.target);
      adjacency.get(e.target)!.add(e.source);
    }

    for (const [id, node] of nodes) {
      if (node.isTbd || node.authorityLayer === 'Unresolved') {
        const item: TbdHorizonNode = {
          id: `tbd-extrap-${id}`,
          kind: 'extrapolation',
          authorityLayer: 'Unresolved',
          anchorSourceNuid: id,
          promptQuestion: `Unresolved frontier: What lies beyond or within "${node.title}"?`,
          inferredTags: [...node.tags],
          resolutionMode: 'manual_authorship',
        };
        extrapolations.push(item);
        continue;
      }

      const connectedCount = adjacency.get(id)?.size || 0;
      if (connectedCount === 0) {
        const item: TbdHorizonNode = {
          id: `tbd-orphan-${id}`,
          kind: 'extrapolation',
          authorityLayer: 'Unresolved',
          anchorSourceNuid: id,
          promptQuestion: `Isolated anchor: How does "${node.title}" connect to the wider world?`,
          inferredTags: [...node.tags],
          resolutionMode: 'observe_during_play',
        };
        extrapolations.push(item);
      }

      if (node.missingFields && node.missingFields.length > 0) {
        const sigType = 'sigType' in node ? (node as { sigType?: string }).sigType : undefined;
        const tpl = sigType ? getDefaultTemplateForSig(sigType) : undefined;
        const tplFields = tpl ? listTemplateFields(tpl.id) : [];

        for (const field of node.missingFields) {
          let prompt = `Unresolved ${field}: Please define canonical details for "${node.title}".`;
          const resolvedField = sigType ? resolveTemplateField(tpl?.id ?? sigType, field) : undefined;
          const fieldLower = field.toLowerCase();
          const matchedField =
            resolvedField ??
            tplFields.find(
              (f) =>
                f.field.id.toLowerCase() === fieldLower ||
                f.field.label.toLowerCase() === fieldLower ||
                f.path.toLowerCase().endsWith(`.${fieldLower}`),
            );

          if (matchedField?.field.questions && matchedField.field.questions.length > 0) {
            prompt = `${matchedField.field.label}: ${matchedField.field.questions[0]}`;
          } else if (field === 'lineage') {
            prompt = `Unresolved Lineage: Who are the parents or ancestors of "${node.title}"?`;
          } else if (field === 'role') {
            prompt = `Unresolved Archetype: What is the primary role, class, or calling of "${node.title}"?`;
          } else if (field === 'faction') {
            prompt = `Unresolved Allegiance: Which faction or sovereign power claims the loyalty of "${node.title}"?`;
          } else if (field === 'parent_region') {
            prompt = `Uncharted Domain: Which broader region or realm contains "${node.title}"?`;
          } else if (field === 'origin') {
            prompt = `Unknown Genesis: Who forged, discovered, or created "${node.title}"?`;
          }

          const fieldGap: TbdHorizonNode = {
            id: `tbd-missing-${id}-${field}`,
            kind: 'missing_sig_field',
            authorityLayer: 'Unresolved',
            anchorSourceNuid: id,
            fieldKey: field,
            promptQuestion: prompt,
            inferredTags: [...node.tags, 'missing-field', field],
            resolutionMode: 'scribe_proposal',
          };
          missingSigFields.push(fieldGap);
          extrapolations.push(fieldGap);
        }
      }

      if (node.unlinkedReferences && node.unlinkedReferences.length > 0) {
        for (const target of node.unlinkedReferences) {
          const unlinkedGap: TbdHorizonNode = {
            id: `tbd-unlinked-${id}-${target.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
            kind: 'unlinked_mention',
            authorityLayer: 'Unresolved',
            anchorSourceNuid: id,
            unlinkedTarget: target,
            promptQuestion: `Uncharted Lore: [[${target}]] is referenced by "${node.title}" but has no canonical card. Who or what is [[${target}]]?`,
            inferredTags: [...node.tags, 'unlinked-mention'],
            resolutionMode: 'scribe_proposal',
          };
          unlinkedMentions.push(unlinkedGap);
          extrapolations.push(unlinkedGap);
        }
      }
    }

    const nodeArray = Array.from(nodes.values());
    const seenPairs = new Set<string>();

    for (let i = 0; i < nodeArray.length; i++) {
      for (let j = i + 1; j < nodeArray.length; j++) {
        const nodeA = nodeArray[i];
        const nodeB = nodeArray[j];

        if (adjacency.get(nodeA.nuid)?.has(nodeB.nuid)) continue;
        if (nodeA.nuid === nodeB.nuid) continue;

        const pairKey = [nodeA.nuid, nodeB.nuid].sort().join('::');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const cleanA = stripBoilerplateTags(nodeA.tags);
        const cleanB = stripBoilerplateTags(nodeB.tags);
        const dist =
          cleanA.length > 0 && cleanB.length > 0
            ? calculateTagDistance(cleanA, cleanB)
            : 1;
        const tagAffinity = cleanA.length > 0 && cleanB.length > 0 ? 1 - dist : 0;

        const sharedContainer = nodeA.containerId && nodeA.containerId === nodeB.containerId;
        const sharedFaction = nodeA.factionId && nodeA.factionId === nodeB.factionId;

        if (tagAffinity >= affinityThreshold || sharedContainer || (sharedFaction && dist < 0.8)) {
          const cleanBLower = new Set(cleanB.map((x) => x.toLowerCase()));
          const sharedTags = cleanA.filter((t) => cleanBLower.has(t.toLowerCase()));

          interpolations.push({
            id: `tbd-interp-${nodeA.nuid}-${nodeB.nuid}`,
            kind: 'interpolation',
            authorityLayer: 'Unresolved',
            anchorSourceNuid: nodeA.nuid,
            anchorTargetNuid: nodeB.nuid,
            promptQuestion: `Potential narrative bridge: What connects "${nodeA.title}" to "${nodeB.title}"?`,
            inferredTags: sharedTags.length > 0 ? sharedTags : [...cleanA.slice(0, 2), ...cleanB.slice(0, 2)],
            resolutionMode: 'deterministic_interpolation',
          });
        }
      }
    }

    return {
      interpolations,
      extrapolations,
      missingSigFields,
      unlinkedMentions,
      totalGapsDiscovered: interpolations.length + extrapolations.length,
    };
  }

  public generateBridgeSnippet(interpolation: TbdHorizonNode, relationshipName = 'relates_to'): string {
    const source = interpolation.anchorSourceNuid;
    const target = interpolation.anchorTargetNuid || 'Unknown';
    const tagTokens = interpolation.inferredTags.map((t) => `#${t.replace(/^[#@]/, '')}`).join(' ');

    return `// @intent: Connective interpolation between [[${source}]] and [[${target}]]
[[${source}]] >>${relationshipName}>> [[${target}]]
${tagTokens ? `// Inferred thematic tags: ${tagTokens}` : ''}`;
  }
}

export const tbdFrontierMapper = new TbdFrontierMapper();
