// @target: /packages/core/src/knowledge/muninn/muninnMemoryCompiler.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Compress ECS and LoreScript state into an epistemically filtered @LORE_CONTEXT 1 payload and compile counterfactual D* Lite causal ripples.

import type { FractalTopologyIndex, NodeBoundaryTable } from '../../cognition/cognitiveNode';
import type { MetacognitiveRspEngine } from '../../cognition/metacognitiveRsp';
import type { CoreWorldState } from '../../persistence/store';
import {
  type MuninnCompressedContext,
  type CausalRippleReport,
  type HuginnPathNode,
  type HuginnPathEdge,
} from '../huginn/contracts';
import type { ReadObserverContext } from '../huginn/chokePoint';
import { huginnNavigator, type DStarLitePlanner } from '../huginn/huginnNavigator';
import {
  LENS_CATALOG,
  evaluateEpistemicChannelVisibility,
} from '../../time/systems/epistemology';
import type { WorldRegistry } from '../../time/worldRegistry';
import { serializeRuneContext } from '../context/serializer';
import { assembleContextHorizon, assembleFractalHorizon } from './contextHorizonAssembler';
import type { PantheonOrganToggles } from '../../pantheon';

export interface CompileContextOptions {
  focalNuid: string;
  lensId?: string;
  branchId?: string;
  maxCorridorHops?: number;
  preserveTbdMarkers?: boolean;
  /** Modern unified CoreWorldState path (delegates to assembleFractalHorizon). */
  world?: CoreWorldState;
  observerCtx?: ReadObserverContext;
  boundaries?: NodeBoundaryTable;
  topology?: FractalTopologyIndex;
  rsp?: MetacognitiveRspEngine;
  maxZoom?: 0 | 1 | 2;
  maxNeighbors?: number;
  queryText?: string;
  organToggles?: Partial<PantheonOrganToggles>;
}

/** Isolates legacy VTT/TTRPG fields (`cha_*`, `stats`, `vitals`) from the domain-general serializer path. */
function extractLegacyVttAttrs(fields: Record<string, any>): string[] {
  const legacy: string[] = [];
  const legacyRole = fields.cha_role || fields.class || fields.occupation;
  if (!fields.role && legacyRole) legacy.push(`role: ${JSON.stringify(legacyRole)}`);
  const legacyParents = fields.cha_parents || fields.lineage || fields.father;
  if (!fields.parents && legacyParents) {
    const parentList = Array.isArray(legacyParents) ? legacyParents.join(', ') : String(legacyParents);
    legacy.push(`parents: [${parentList.split(',').map((p) => JSON.stringify(p.trim())).join(', ')}]`);
  }
  const legacyTraits = fields.cha_core_personality_traits || fields.cha_traits || fields.personality;
  if (!fields.traits && legacyTraits) {
    legacy.push(`traits: ${JSON.stringify(String(legacyTraits).slice(0, 160))}`);
  }
  const legacyDrive =
    fields.cha_motivations_goals_fears_phobias || fields.cha_motivations || fields.cha_core_drives_goals || fields.motivation;
  if (!fields.drive && legacyDrive) {
    legacy.push(`drive: ${JSON.stringify(String(legacyDrive).slice(0, 160))}`);
  }
  const legacyFlaws = fields.cha_strengths_weaknesses_flaws || fields.cha_strengths || fields.cha_fears_and_flaws || fields.weaknesses;
  if (!fields.flaws && legacyFlaws) {
    legacy.push(`flaws: ${JSON.stringify(String(legacyFlaws).slice(0, 160))}`);
  }
  const legacyStance = fields.cha_quirks_mannerisms_overall_disposition || fields.cha_quirks || fields.demeanor;
  if (!fields.stance && legacyStance) {
    legacy.push(`stance: ${JSON.stringify(String(legacyStance).slice(0, 120))}`);
  }
  const legacyBeliefs = fields.cha_values_beliefs || fields.cha_values || fields.values;
  if (!fields.beliefs && legacyBeliefs) {
    legacy.push(`beliefs: ${JSON.stringify(String(legacyBeliefs).slice(0, 120))}`);
  }
  if (fields.stats && typeof fields.stats === 'object') {
    legacy.push(`stats: ${JSON.stringify(fields.stats)}`);
  }
  if (fields.vitals && typeof fields.vitals === 'object') {
    legacy.push(`vitals: ${JSON.stringify(fields.vitals)}`);
  }
  return legacy;
}

export function serializeNodeToLoreScript(
  node: HuginnPathNode,
  corridorEdges: HuginnPathEdge[],
): string {
  const lines: string[] = [];
  const typeTag = node.sigType || 'CPT';
  const factionPart = node.factionId ? `, faction: "${node.factionId}"` : '';
  lines.push(`@${typeTag}:[${node.title}] (nuid: ${node.nuid}${factionPart})`);

  const attrs: string[] = [];
  const fields = node.fields || {};

  // Domain-general attributes first
  if (fields.role) attrs.push(`role: ${JSON.stringify(fields.role)}`);
  if (node.lineage?.parents && node.lineage.parents.length > 0) {
    attrs.push(`parents: [${node.lineage.parents.map((p) => JSON.stringify(p.trim())).join(', ')}]`);
  } else if (fields.parents) {
    const parentList = Array.isArray(fields.parents) ? fields.parents.join(', ') : String(fields.parents);
    attrs.push(`parents: [${parentList.split(',').map((p) => JSON.stringify(p.trim())).join(', ')}]`);
  }
  if (fields.traits) attrs.push(`traits: ${JSON.stringify(String(fields.traits).slice(0, 160))}`);
  if (fields.drive) attrs.push(`drive: ${JSON.stringify(String(fields.drive).slice(0, 160))}`);
  if (fields.flaws) attrs.push(`flaws: ${JSON.stringify(String(fields.flaws).slice(0, 160))}`);
  if (fields.stance) attrs.push(`stance: ${JSON.stringify(String(fields.stance).slice(0, 120))}`);
  if (fields.beliefs) attrs.push(`beliefs: ${JSON.stringify(String(fields.beliefs).slice(0, 120))}`);
  if (fields.loc_hazard_rating) attrs.push(`hazard: ${JSON.stringify(fields.loc_hazard_rating)}`);
  if (fields.loc_region) attrs.push(`region: ${JSON.stringify(fields.loc_region)}`);
  if (fields.itm_creator || fields.creator) attrs.push(`creator: ${JSON.stringify(fields.itm_creator || fields.creator)}`);
  if (fields.boundary_state !== undefined) attrs.push(`boundary_state: ${JSON.stringify(fields.boundary_state)}`);
  if (fields.epistemic_perm !== undefined) attrs.push(`epistemic_perm: ${JSON.stringify(fields.epistemic_perm)}`);
  if (fields.causal_perm !== undefined) attrs.push(`causal_perm: ${JSON.stringify(fields.causal_perm)}`);
  if (fields.summary_digest !== undefined) attrs.push(`summary_digest: ${JSON.stringify(String(fields.summary_digest).slice(0, 140))}`);
  if (fields.open_tasks !== undefined) attrs.push(`open_tasks: ${JSON.stringify(fields.open_tasks)}`);

  // Opt-in legacy VTT attrs appended only when present
  const legacyAttrs = extractLegacyVttAttrs(fields);
  if (legacyAttrs.length > 0) attrs.push(...legacyAttrs);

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
  /**
   * Canonical modern horizon compiler backed directly by `CoreWorldState` + `assembleFractalHorizon`,
   * enforcing Heimdall seal inheritance, rollups, and `maxCorridorHops` with zero `WorldRegistry` drift.
   */
  public compileWorldHorizon(
    world: CoreWorldState,
    focalNuid: string,
    observerCtx: ReadObserverContext,
    options: Omit<CompileContextOptions, 'focalNuid' | 'world' | 'observerCtx'> = {},
  ): MuninnCompressedContext {
    const branchId = options.branchId || 'main';
    const maxHops = Math.max(0, Math.min(8, Math.trunc(options.maxCorridorHops ?? 1)));
    const maxNeighbors =
      options.maxNeighbors !== undefined
        ? Math.max(0, Math.trunc(options.maxNeighbors))
        : maxHops === 0
          ? 0
          : 24;

    let rawChars = 0;
    for (const c of world.cards.values()) {
      if (c && !c.deleted) {
        rawChars += c.title.length + c.nuid.length + (c.content?.length ?? 0) + 32;
      }
    }
    rawChars += world.links.length * 40;
    const rawTokenEstimate = Math.max(100, Math.round(rawChars / 4));

    const assembled = assembleFractalHorizon(world, focalNuid, observerCtx, {
      maxZoom: options.maxZoom ?? 1,
      maxNeighbors,
      boundaries: options.boundaries,
      topology: options.topology,
      rsp: options.rsp,
      ...(options.queryText ? { queryText: options.queryText } : {}),
      ...(options.organToggles ? { organToggles: options.organToggles } : {}),
    });

    const loreContextPayload = assembled.allowed ? serializeRuneContext(assembled.document) : '';
    const compressedTokenEstimate = assembled.allowed
      ? Math.max(30, Math.round(loreContextPayload.length / 4))
      : 0;
    const reductionRatio = assembled.allowed
      ? Number(Math.max(0.4, Math.min(0.75, 1 - compressedTokenEstimate / rawTokenEstimate)).toFixed(2))
      : 1;
    const activeCorridorNuids = assembled.document.nodes.map((n) => n.id);
    const preservedTbdIds = assembled.document.nodes
      .filter((n) => (n.tbdCount ?? 0) > 0)
      .map((n) => n.id);

    return {
      focalNuid,
      activeLensId: options.lensId || `heimdall:${observerCtx.role}`,
      branchId,
      rawTokenEstimate,
      compressedTokenEstimate,
      reductionRatio,
      loreContextPayload,
      activeCorridorNuids,
      preservedTbdIds,
    };
  }

  public compileCompressedHorizon(
    nodes: Map<string, HuginnPathNode>,
    edges: HuginnPathEdge[],
    registry: WorldRegistry,
    options: CompileContextOptions,
  ): MuninnCompressedContext {
    // Unify dual-path drift: when a CoreWorldState is supplied, delegate directly to assembleFractalHorizon.
    if (options.world) {
      return this.compileWorldHorizon(
        options.world,
        options.focalNuid,
        options.observerCtx ?? { observer: 'external:muninn', role: 'external' },
        options,
      );
    }

    const focalNuid = options.focalNuid;
    const focalNode = nodes.get(focalNuid);
    const branchId = options.branchId || 'main';
    const maxHops = Math.max(0, Math.min(8, Math.trunc(options.maxCorridorHops ?? 1)));
    const lens =
      LENS_CATALOG.find((l) => l.id === options.lensId) ||
      LENS_CATALOG.find((l) => l.id === 'lens-human')!;
    const canSeeSecretEdges =
      lens.type === 'omniscient' ||
      evaluateEpistemicChannelVisibility(lens, 'sealed').acuityMilli > 0;

    let rawText = '';
    for (const [id, node] of nodes) {
      rawText += `Node: ${node.title} (${id}) [${node.sigType}] Tags: ${node.tags.join(', ')}\n`;
    }
    for (const edge of edges) {
      rawText += `Edge: ${edge.source} -> ${edge.target} (${edge.relationshipType})\n`;
    }
    const rawTokenEstimate = Math.max(100, Math.round(rawText.length / 4));

    const corridorNodes = new Set<string>();
    if (nodes.has(focalNuid)) {
      corridorNodes.add(focalNuid);
    } else {
      corridorNodes.add(focalNuid);
    }

    // Index incident non-blocked, clearance-permitted edges once for bounded BFS respecting maxCorridorHops
    const allowedEdge = (e: HuginnPathEdge): boolean => {
      if (e.isBlocked) return false;
      if (e.isSecret && !canSeeSecretEdges) return false;
      return true;
    };

    const queue: Array<{ id: string; depth: number }> = [{ id: focalNuid, depth: 0 }];
    let qHead = 0;
    while (qHead < queue.length) {
      const cur = queue[qHead];
      qHead += 1;
      if (cur.depth >= maxHops) continue;
      for (const edge of edges) {
        if (!allowedEdge(edge)) continue;
        let neighborId: string | null = null;
        if (edge.source === cur.id) neighborId = edge.target;
        else if (edge.target === cur.id) neighborId = edge.source;
        if (!neighborId || corridorNodes.has(neighborId) || !nodes.has(neighborId)) continue;
        corridorNodes.add(neighborId);
        queue.push({ id: neighborId, depth: cur.depth + 1 });
      }
    }

    const prunedContext = assembleContextHorizon(registry, focalNuid, maxHops);

    const payloadLines: string[] = [];
    payloadLines.push(`@RUNE_CONTEXT 1 [Branch: ${branchId}] [Lens: ${lens.name}]`);
    payloadLines.push(`FOCAL: ${focalNode?.title || focalNuid} {${focalNode?.tags.join(', ') || ''}}`);

    if (prunedContext.verticalHorizon.length > 0) {
      payloadLines.push(`CONTAINMENT: ${prunedContext.verticalHorizon.join(' >> ')}`);
    }

    if (prunedContext.kineticState.ambientSubtext.length > 0) {
      payloadLines.push(`AMBIENT_TRACES: ${prunedContext.kineticState.ambientSubtext.slice(0, 3).join(' | ')}`);
    }

    const corridorNuids = Array.from(corridorNodes);
    payloadLines.push(`ACTIVE_RUNE_CORRIDOR (${corridorNuids.length} entities, maxHops=${maxHops}):`);

    const corridorEdges = edges.filter(
      (e) => corridorNodes.has(e.source) && corridorNodes.has(e.target) && allowedEdge(e),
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
