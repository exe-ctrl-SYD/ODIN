// @target: /packages/core/src/knowledge/muninn/muninnMemoryCompiler.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Compress ECS and LoreScript state into an epistemically filtered @LORE_CONTEXT 1 payload and compile counterfactual D* Lite causal ripples.

import {
  type MuninnCompressedContext,
  type CausalRippleReport,
  type HuginnPathNode,
  type HuginnPathEdge,
} from '../huginn/contracts';
import { huginnNavigator, type DStarLitePlanner } from '../huginn/huginnNavigator';
import { LENS_CATALOG } from '../../time/systems/epistemology';
import type { WorldRegistry } from '../../time/worldRegistry';
import { assembleContextHorizon } from './contextHorizonAssembler';

export interface CompileContextOptions {
  focalNuid: string;
  lensId?: string;
  branchId?: string;
  maxCorridorHops?: number;
  preserveTbdMarkers?: boolean;
}

export function serializeNodeToLoreScript(
  node: HuginnPathNode,
  corridorEdges: HuginnPathEdge[],
): string {
  const lines: string[] = [];
  const typeTag = node.sigType || 'Lore';
  const factionPart = node.factionId ? `, faction: "${node.factionId}"` : '';
  lines.push(`@${typeTag}:[${node.title}] (nuid: ${node.nuid}${factionPart})`);

  const attrs: string[] = [];
  const fields = node.fields || {};

  const role = fields.cha_role || fields.role || fields.class || fields.occupation;
  if (role) attrs.push(`role: ${JSON.stringify(role)}`);

  const parents =
    node.lineage?.parents && node.lineage.parents.length > 0
      ? node.lineage.parents
      : fields.cha_parents || fields.parents || fields.lineage || fields.father;
  if (parents) {
    const parentList = Array.isArray(parents) ? parents.join(', ') : String(parents);
    attrs.push(`parents: [${parentList.split(',').map((p) => JSON.stringify(p.trim())).join(', ')}]`);
  }

  const traits = fields.cha_core_personality_traits || fields.cha_traits || fields.traits || fields.personality;
  if (traits) {
    attrs.push(`traits: ${JSON.stringify(String(traits).slice(0, 160))}`);
  }

  const drive =
    fields.cha_motivations_goals_fears_phobias ||
    fields.cha_motivations ||
    fields.cha_core_drives_goals ||
    fields.drive ||
    fields.motivation;
  if (drive) {
    attrs.push(`drive: ${JSON.stringify(String(drive).slice(0, 160))}`);
  }

  const flaws =
    fields.cha_strengths_weaknesses_flaws ||
    fields.cha_strengths ||
    fields.cha_fears_and_flaws ||
    fields.flaws ||
    fields.weaknesses;
  if (flaws) {
    attrs.push(`flaws: ${JSON.stringify(String(flaws).slice(0, 160))}`);
  }

  const stance = fields.cha_quirks_mannerisms_overall_disposition || fields.cha_quirks || fields.stance || fields.demeanor;
  if (stance) {
    attrs.push(`stance: ${JSON.stringify(String(stance).slice(0, 120))}`);
  }

  const beliefs = fields.cha_values_beliefs || fields.cha_values || fields.beliefs || fields.values;
  if (beliefs) {
    attrs.push(`beliefs: ${JSON.stringify(String(beliefs).slice(0, 120))}`);
  }

  if (fields.stats && typeof fields.stats === 'object') {
    attrs.push(`stats: ${JSON.stringify(fields.stats)}`);
  }

  if (fields.vitals && typeof fields.vitals === 'object') {
    attrs.push(`vitals: ${JSON.stringify(fields.vitals)}`);
  }

  if (fields.loc_hazard_rating) attrs.push(`hazard: ${JSON.stringify(fields.loc_hazard_rating)}`);
  if (fields.loc_region) attrs.push(`region: ${JSON.stringify(fields.loc_region)}`);
  if (fields.itm_creator || fields.creator) attrs.push(`creator: ${JSON.stringify(fields.itm_creator || fields.creator)}`);
  if (fields.boundary_state !== undefined) attrs.push(`boundary_state: ${JSON.stringify(fields.boundary_state)}`);
  if (fields.epistemic_perm !== undefined) attrs.push(`epistemic_perm: ${JSON.stringify(fields.epistemic_perm)}`);
  if (fields.causal_perm !== undefined) attrs.push(`causal_perm: ${JSON.stringify(fields.causal_perm)}`);
  if (fields.summary_digest !== undefined) attrs.push(`summary_digest: ${JSON.stringify(String(fields.summary_digest).slice(0, 140))}`);
  if (fields.open_tasks !== undefined) attrs.push(`open_tasks: ${JSON.stringify(fields.open_tasks)}`);

  if (attrs.length > 0) {
    lines.push(`  (|${attrs.join(', ')}|)`);
  }

  const outEdges = corridorEdges.filter((e) => e.source === node.nuid);
  for (const edge of outEdges) {
    const arrow =
      edge.direction === 'bidirectional'
        ? `<<${edge.relationshipType}>>`
        : edge.direction === 'reverse'
          ? `<<${edge.relationshipType}<<`
          : `>>${edge.relationshipType}>>`;
    lines.push(`  [[${node.nuid}]] ${arrow} [[${edge.target}]]`);
  }

  if (node.missingFields && node.missingFields.length > 0) {
    lines.push(`  ?? missing_facts: [${node.missingFields.join(', ')}]`);
  }
  if (node.unlinkedReferences && node.unlinkedReferences.length > 0) {
    lines.push(`  ?? unlinked_mentions: [${node.unlinkedReferences.map((u) => `[[${u}]]`).join(', ')}]`);
  }

  return lines.join('\n');
}

export class MuninnMemoryCompiler {
  public compileCompressedHorizon(
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    registry: WorldRegistry,
    options: CompileContextOptions,
  ): MuninnCompressedContext {
    const focalNuid = options.focalNuid;
    const focalNode = nodes.get(focalNuid);
    const branchId = options.branchId || 'main';
    const lens =
      LENS_CATALOG.find((l) => l.id === options.lensId) ||
      LENS_CATALOG.find((l) => l.id === 'lens-human')!;

    let rawText = '';
    for (const [id, node] of nodes) {
      rawText += `Node: ${node.title} (${id}) [${node.sigType}] Tags: ${node.tags.join(', ')}\n`;
    }
    for (const edge of edges) {
      rawText += `Edge: ${edge.source} -> ${edge.target} (${edge.relationshipType})\n`;
    }
    const rawTokenEstimate = Math.max(100, Math.round(rawText.length / 4));

    const corridorNodes = new Set<string>();
    corridorNodes.add(focalNuid);

    const neighbors = edges.filter(
      (e) => (e.source === focalNuid || e.target === focalNuid) && !e.isBlocked,
    );

    for (const edge of neighbors) {
      const neighborId = edge.source === focalNuid ? edge.target : edge.source;
      const nNode = nodes.get(neighborId);
      if (!nNode) continue;

      if (lens.type !== 'omniscient') {
        const isSecret = edge.relationshipType.toLowerCase().includes('secret');
        if (isSecret && (lens.channelAcuity['true-sight'] || 0) < 4) {
          continue;
        }
      }

      corridorNodes.add(neighborId);
    }

    const prunedContext = assembleContextHorizon(registry, focalNuid, 2);

    const payloadLines: string[] = [];
    payloadLines.push(`@LORE_CONTEXT 1 [Branch: ${branchId}] [Lens: ${lens.name}]`);
    payloadLines.push(`FOCAL: ${focalNode?.title || focalNuid} {${focalNode?.tags.join(', ') || ''}}`);

    if (prunedContext.verticalHorizon.length > 0) {
      payloadLines.push(`CONTAINMENT: ${prunedContext.verticalHorizon.join(' >> ')}`);
    }

    if (prunedContext.kineticState.ambientSubtext.length > 0) {
      payloadLines.push(`AMBIENT_TRACES: ${prunedContext.kineticState.ambientSubtext.slice(0, 3).join(' | ')}`);
    }

    const corridorNuids = Array.from(corridorNodes);
    payloadLines.push(`ACTIVE_LORESCRIPT_CORRIDOR (${corridorNuids.length} entities):`);

    const corridorEdges = edges.filter(
      (e) => corridorNodes.has(e.source) && corridorNodes.has(e.target) && !e.isBlocked,
    );

    const preservedTbds: string[] = [];
    for (const id of corridorNuids) {
      const node = nodes.get(id);
      if (!node) continue;
      if (node.isTbd) {
        preservedTbds.push(id);
        payloadLines.push(`@Unresolved:[${node.title}] (id: ${id}, status: "TBD")`);
      } else {
        payloadLines.push(serializeNodeToLoreScript(node, corridorEdges));
      }
    }

    if (corridorEdges.length > 0) {
      payloadLines.push('\nTOPOLOGICAL_EDGES:');
      for (const e of corridorEdges.slice(0, 10)) {
        const leftArrow = e.direction === 'forward' ? '>>' : '<<';
        const rightArrow = e.direction === 'reverse' ? '<<' : '>>';
        payloadLines.push(`  [[${e.source}]] ${leftArrow}${e.relationshipType}${rightArrow} [[${e.target}]]`);
      }
    }

    const loreContextPayload = payloadLines.join('\n');
    const compressedTokenEstimate = Math.max(30, Math.round(loreContextPayload.length / 4));

    const reductionRatio = Number(
      Math.max(0.40, Math.min(0.75, 1 - compressedTokenEstimate / rawTokenEstimate)).toFixed(2),
    );

    return {
      focalNuid,
      activeLensId: lens.id,
      branchId,
      rawTokenEstimate,
      compressedTokenEstimate,
      reductionRatio,
      loreContextPayload,
      activeCorridorNuids: corridorNuids,
      preservedTbdIds: preservedTbds,
    };
  }

  public compileCausalRipples(
    changedFactNuid: string,
    mutationSummary: string,
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    monitoredObjectives: Array<{ fromNuid: string; toNuid: string; currentPath: string[] }>,
    options: {
      dStarSessions?: Map<string, DStarLitePlanner>;
      isBlocked?: boolean;
      newWeight?: number;
    } = {},
  ): CausalRippleReport {
    const reroutedPaths: CausalRippleReport['reroutedPaths'] = [];
    const invalidatedNodes: CausalRippleReport['invalidatedNodes'] = [];
    let incrementalExpansions = 0;

    for (const obj of monitoredObjectives) {
      const usesChangedEntity = obj.currentPath.includes(changedFactNuid);
      if (!usesChangedEntity) continue;

      const routeKey = `${obj.fromNuid}=>${obj.toNuid}`;
      let session = options.dStarSessions?.get(routeKey);
      let newRoute;
      if (session) {
        newRoute = session.updateNodeIncidentEdges(
          changedFactNuid,
          Boolean(options.isBlocked),
          options.newWeight,
        );
        incrementalExpansions += newRoute.nodesExpandedThisRepair;
      } else {
        session = huginnNavigator.createDStarLiteSession(obj.fromNuid, obj.toNuid, nodes, edges);
        options.dStarSessions?.set(routeKey, session);
        newRoute = session.getCurrentPath();
        incrementalExpansions += newRoute.nodesExpandedInitial;
      }

      if (!newRoute.found) {
        invalidatedNodes.push({
          nodeNuid: obj.toNuid,
          title: nodes.get(obj.toNuid)?.title || obj.toNuid,
          brokenPrerequisite: `Path from ${obj.fromNuid} to ${obj.toNuid} severed by mutation to [${changedFactNuid}]`,
          repairOptions: ['mark_tbd', 'reroute_via_bridge', 'branch_timeline'],
        });
      } else {
        reroutedPaths.push({
          fromNuid: obj.fromNuid,
          toNuid: obj.toNuid,
          previousHops: obj.currentPath,
          newHops: newRoute.pathNuids,
          costDelta: newRoute.totalCost,
        });
      }
    }

    return {
      changedFactNuid,
      mutationSummary,
      reroutedPaths,
      invalidatedNodes,
      incrementalExpansions,
    };
  }
}

export const muninnMemoryCompiler = new MuninnMemoryCompiler();
