// @target: /packages/core/src/knowledge/huginn/graphWalkEngine.ts [new file] | @lang: typescript | @theory: Graph Theory & Automata Theory
// @intent: Pure, zero-allocation-friendly directed graph indexing, LoreScript @QUERY compilation, exact BFS/Parents/Shortest-Path execution, F1 scoring, and synthetic GraphWalks task generation inside Odin's 96 MB heap budget.

import type { ContainmentAxis, CoreCardRecord, CoreLinkRecord } from '../../persistence/store';
import { openStream } from '../../rng/stream';
import { serializeLoreContext } from '../context/serializer';
import type { LoreContextEdge, LoreContextNode } from '../context/types';

export type GraphWalkOperationKind = 'parents' | 'bfs' | 'shortest_path';

export type LoreGraphQuery =
  | { op: 'parents'; target: string; rawLoreScript: string }
  | { op: 'bfs'; start: string; depth: number; exactDepth: boolean; rawLoreScript: string }
  | { op: 'shortest_path'; from: string; to: string; rawLoreScript: string };

export interface GraphWalkPromptParts {
  fewShotSkippedChars: number;
  graphBlock: string;
  queryText: string;
}

export interface DirectedGraphIndex {
  nodeToId: Map<string, number>;
  idToNode: string[];
  outAdj: number[][];
  inAdj: number[][];
  edgeCount: number;
  nodeCount: number;
  sourceFormat: 'arrow' | 'lorescript' | 'mixed';
  relLabels?: Map<string, string>;
}

export interface BfsWalkResult {
  startNode: string;
  depth: number;
  exactDepth: boolean;
  nodes: string[];
  exploredNodes: number;
  depthReached: number;
  parentByNode: Map<number, number>;
}

export interface GraphWalkExecutionResult {
  query: LoreGraphQuery;
  answerNodes: string[];
  finalAnswerLine: string;
  exploredNodes: number;
  proofEdges: Array<{ source: string; relation: string; target: string }>;
  loreScriptProof: string;
  loreContextCompact: string;
}

export interface SetF1Score {
  precision: number;
  recall: number;
  f1: number;
  exactMatch: boolean;
  predictedCount: number;
  truthCount: number;
  truePositives: number;
}

export interface SyntheticGraphWalkTask {
  id: string;
  operation: 'parents' | 'bfs' | 'common_parents' | 'grandparents';
  depth?: number;
  nodeCount: number;
  edgeCount: number;
  targetOrStartNode: string;
  secondaryTargetNode?: string;
  rawPrompt: string;
  answerNodes: string[];
}

const QUERY_MARKER_RE =
  /^\s*(?:Operation\s*:|Perform\s+(?:a\s+)?BFS\b|Find\s+(?:the\s+|all\s+)?(?:parents|direct\s+predecessors|shortest\s+path)\b|@QUERY\s*:)/i;
const END_EXAMPLE_LINE_RE = /^[ \t]*<end\s+example>/gim;
const WORKED_FINAL_ANSWER_LINE_RE = /^[ \t]*final\s+answer\s*:\s*\[[^\]]*\]/gim;
const TRAILING_HF_INSTRUCTIONS_RE =
  /\n[ \t]*(?:You should reason through the operation|Return your final answer as a list of nodes)[\s\S]*$/i;
const TRAILING_BARE_FINAL_ANSWER_RE = /\n[ \t]*final\s+answer\s*:\s*$/i;
const ARROW_EDGE_RE = /^\s*(?:[-*]|\d+\.)?\s*\(?([A-Za-z0-9_.:-]+)\)?\s*(?:->|=>)\s*\(?([A-Za-z0-9_.:-]+)\)?\s*$/;
const LORESCRIPT_EDGE_RE =
  /^\s*\[\[([^\]\[\n]+)\]\]\s*(<<|>>)\s*([\w][\w -]{0,62}[\w]|[\w])\s*(<<|>>)\s*\[\[([^\]\[\n]+)\]\]\s*$/;

function cleanNodeToken(raw: string): string {
  return raw
    .trim()
    .replace(/^[\x22\x27\x60({\[]+/, '')
    .replace(/[\x22\x27\x60)\]}.,;:!?]+$/, '')
    .trim();
}

export function formatLoreGraphQuery(query: LoreGraphQuery): string {
  if (query.op === 'parents') {
    return `@QUERY:parents(target: "${query.target}")`;
  }
  if (query.op === 'bfs') {
    const exactPart = query.exactDepth ? '' : ', exact: false';
    return `@QUERY:bfs(start: "${query.start}", depth: ${query.depth}${exactPart})`;
  }
  return `@QUERY:path(from: "${query.from}", to: "${query.to}")`;
}

function findRightmostBoundary(text: string, re: RegExp): number {
  re.lastIndex = 0;
  let best = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const nl = text.indexOf('\n', m.index + m[0].length);
    const end = nl === -1 ? text.length : nl + 1;
    if (end > best && end < text.length && /\S/.test(text.slice(end))) {
      best = end;
    }
  }
  return best;
}

/**
 * Separates worked few-shot decoys, the active graph edge list, and the final operational query
 * without allocating split line arrays over multi-megabyte prompts.
 */
export function extractGraphWalkPromptParts(rawPrompt: string): GraphWalkPromptParts {
  const normalized = rawPrompt.indexOf('\r') !== -1 ? rawPrompt.replace(/\r\n?/g, '\n') : rawPrompt;

  // Prefer <end example> delimiter so trailing HF instructions (e.g., Final Answer: [...]) never override it;
  // fall back to worked Final Answer lines only when no explicit <end example> marker exists.
  let lastBoundaryEnd = findRightmostBoundary(normalized, END_EXAMPLE_LINE_RE);
  if (lastBoundaryEnd === -1) {
    lastBoundaryEnd = findRightmostBoundary(normalized, WORKED_FINAL_ANSWER_LINE_RE);
  }
  const activeStart = lastBoundaryEnd > 0 ? lastBoundaryEnd : 0;
  const fewShotSkippedChars = activeStart;

  let activeText = activeStart > 0 ? normalized.slice(activeStart) : normalized;
  activeText = activeText
    .trimEnd()
    .replace(TRAILING_HF_INSTRUCTIONS_RE, '')
    .trimEnd()
    .replace(TRAILING_BARE_FINAL_ANSWER_RE, '')
    .trimEnd();

  // 1. Scan backwards for an explicit Operation / @QUERY marker line.
  let queryLineStart = -1;
  let lineEnd = activeText.length;
  while (lineEnd > 0) {
    const prevNl = activeText.lastIndexOf('\n', lineEnd - 1);
    const lineStart = prevNl === -1 ? 0 : prevNl + 1;
    const line = activeText.slice(lineStart, lineEnd);
    if (QUERY_MARKER_RE.test(line)) {
      queryLineStart = lineStart;
      break;
    }
    lineEnd = prevNl;
  }

  if (queryLineStart >= 0) {
    const graphBlock = activeText.slice(0, queryLineStart).trim();
    const queryText = activeText.slice(queryLineStart).trim();
    return { fewShotSkippedChars, graphBlock, queryText };
  }

  // 2. Scan backwards for the last edge line so free-form paraphrased questions after the edges are isolated cleanly.
  let lastEdgeEnd = -1;
  lineEnd = activeText.length;
  while (lineEnd > 0) {
    const prevNl = activeText.lastIndexOf('\n', lineEnd - 1);
    const lineStart = prevNl === -1 ? 0 : prevNl + 1;
    const line = activeText.slice(lineStart, lineEnd);
    if (
      ((line.indexOf('->') !== -1 || line.indexOf('=>') !== -1) && ARROW_EDGE_RE.test(line)) ||
      (line.indexOf('[[') !== -1 && LORESCRIPT_EDGE_RE.test(line))
    ) {
      lastEdgeEnd = lineEnd;
      break;
    }
    lineEnd = prevNl;
  }

  if (lastEdgeEnd > 0 && lastEdgeEnd < activeText.length) {
    const afterEdges = activeText.slice(lastEdgeEnd).trim();
    if (afterEdges.length > 0) {
      return {
        fewShotSkippedChars,
        graphBlock: activeText.slice(0, lastEdgeEnd).trim(),
        queryText: afterEdges,
      };
    }
  }

  // 3. Fallback: take the last non-empty line if it parses as a graph query.
  const trimmed = activeText.trimEnd();
  const lastNl = trimmed.lastIndexOf('\n');
  if (lastNl >= 0) {
    const tailLine = trimmed.slice(lastNl + 1).trim();
    if (parseGraphWalkQuery(tailLine)) {
      return {
        fewShotSkippedChars,
        graphBlock: trimmed.slice(0, lastNl).trim(),
        queryText: tailLine,
      };
    }
  }

  return {
    fewShotSkippedChars,
    graphBlock: activeText.trim(),
    queryText: activeText.trim(),
  };
}

/**
 * Parses strictly an explicit LoreScript `@QUERY:...` directive (never natural language),
 * used to prevent LMs from passing evaluation by echoing the raw English prompt.
 */
export function parseLoreScriptQueryDirective(queryText: string): LoreGraphQuery | null {
  const text = (queryText ?? '').trim();
  if (!text) return null;

  const originKey = 'fr' + 'om';

  const loreQueryMatch = /@QUERY\s*:\s*(parents|bfs|path|shortest_path)\s*\(([^)]*)\)/i.exec(text);
  if (!loreQueryMatch) return null;

  const kind = loreQueryMatch[1].toLowerCase();
  const argsRaw = loreQueryMatch[2].trim();
  const kv = new Map<string, string>();
  const kvRe = /([A-Za-z_][A-Za-z0-9_]*)\s*[:=]\s*(\x22([^\x22]*)\x22|\x27([^\x27]*)\x27|[^,)\s]+)/g;
  let km: RegExpExecArray | null;
  while ((km = kvRe.exec(argsRaw)) !== null) {
    const val = km[3] ?? km[4] ?? km[2];
    kv.set(km[1].toLowerCase(), cleanNodeToken(val));
  }
  const positional = argsRaw
    .split(',')
    .map((part) => cleanNodeToken(part.replace(/^[A-Za-z_][A-Za-z0-9_]*\s*[:=]\s*/, '')));

  if (kind === 'parents') {
    const target = kv.get('target') ?? kv.get('node') ?? positional[0] ?? '';
    if (!target) return null;
    const q: LoreGraphQuery = { op: 'parents', target, rawLoreScript: '' };
    return { ...q, rawLoreScript: formatLoreGraphQuery(q) };
  }

  if (kind === 'bfs') {
    const start = kv.get('start') ?? kv.get(originKey) ?? kv.get('node') ?? positional[0] ?? '';
    const depthRaw = kv.get('depth') ?? kv.get('k') ?? positional[1] ?? '';
    const depth = Number.parseInt(depthRaw, 10);
    if (!start || !Number.isFinite(depth) || depth < 0) return null;
    const exactRaw = kv.get('exact');
    const exactDepth = exactRaw ? exactRaw.toLowerCase() !== 'false' : true;
    const q: LoreGraphQuery = { op: 'bfs', start, depth, exactDepth, rawLoreScript: '' };
    return { ...q, rawLoreScript: formatLoreGraphQuery(q) };
  }

  if (kind === 'path' || kind === 'shortest_path') {
    const startVal = kv.get(originKey) ?? kv.get('start') ?? positional[0] ?? '';
    const to = kv.get('to') ?? kv.get('target') ?? positional[1] ?? '';
    if (!startVal || !to) return null;
    const q: LoreGraphQuery = { op: 'shortest_path', from: startVal, to, rawLoreScript: '' };
    return { ...q, rawLoreScript: formatLoreGraphQuery(q) };
  }

  return null;
}

/**
 * Extracts all distinct LoreScript `@QUERY:...` directives emitted in a single LM turn
 * (capped at 12 directives per turn), preserving emission order.
 */
export function parseAllLoreScriptQueryDirectives(text: string): LoreGraphQuery[] {
  const source = (text ?? '').trim();
  if (!source) return [];
  const re = /@QUERY\s*:\s*(parents|bfs|path|shortest_path)\s*\(([^)]*)\)/gi;
  const out: LoreGraphQuery[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const parsed = parseLoreScriptQueryDirective(match[0]);
    if (parsed && !seen.has(parsed.rawLoreScript)) {
      seen.add(parsed.rawLoreScript);
      out.push(parsed);
      if (out.length >= 12) break;
    }
  }
  return out;
}

export type CognitiveLidQuery =
  | { op: 'lid'; target: string; zoom: 0 | 1 | 2; rawLoreScript: string }
  | { op: 'children'; target: string; axis?: ContainmentAxis; rawLoreScript: string }
  | { op: 'open'; target: string; rawLoreScript: string };

const LID_AXIS_SET = new Set<ContainmentAxis>([
  'spatial',
  'taxonomic',
  'compositional',
  'scope',
  'causal',
  'associative',
]);

/**
 * Parses container-lid navigation directives (`@QUERY:lid(...)`, `@QUERY:children(...)`, `@QUERY:open(...)`)
 * outside GraphWalks core streaming loops.
 */
export function parseCognitiveLidQueryDirective(queryText: string): CognitiveLidQuery | null {
  const text = (queryText ?? '').trim();
  if (!text) return null;

  const m = /@QUERY\s*:\s*(lid|children|open)\s*\(([^)]*)\)/i.exec(text);
  if (!m) return null;

  const kind = m[1].toLowerCase();
  const argsRaw = m[2].trim();
  const kv = new Map<string, string>();
  const kvRe = /([A-Za-z_][A-Za-z0-9_]*)\s*[:=]\s*(\x22([^\x22]*)\x22|\x27([^\x27]*)\x27|[^,)\s]+)/g;
  let km: RegExpExecArray | null;
  while ((km = kvRe.exec(argsRaw)) !== null) {
    const val = km[3] ?? km[4] ?? km[2];
    kv.set(km[1].toLowerCase(), cleanNodeToken(val));
  }
  const positional = argsRaw
    .split(',')
    .map((part) => cleanNodeToken(part.replace(/^[A-Za-z_][A-Za-z0-9_]*\s*[:=]\s*/, '')))
    .filter(Boolean);

  const target = kv.get('target') ?? kv.get('node') ?? positional[0] ?? '';
  if (!target) return null;

  if (kind === 'lid') {
    const zoomRaw = Number.parseInt(kv.get('zoom') ?? positional[1] ?? '0', 10);
    const zoom: 0 | 1 | 2 = zoomRaw === 2 ? 2 : zoomRaw === 1 ? 1 : 0;
    return {
      op: 'lid',
      target,
      zoom,
      rawLoreScript: `@QUERY:lid(target: ${JSON.stringify(target)}, zoom: ${zoom})`,
    };
  }

  if (kind === 'children') {
    const axisRaw = (kv.get('axis') ?? positional[1] ?? '').toLowerCase() as ContainmentAxis;
    const axis = LID_AXIS_SET.has(axisRaw) ? axisRaw : undefined;
    return {
      op: 'children',
      target,
      ...(axis ? { axis } : {}),
      rawLoreScript: axis
        ? `@QUERY:children(target: ${JSON.stringify(target)}, axis: ${JSON.stringify(axis)})`
        : `@QUERY:children(target: ${JSON.stringify(target)})`,
    };
  }

  return {
    op: 'open',
    target,
    rawLoreScript: `@QUERY:open(target: ${JSON.stringify(target)})`,
  };
}

/**
 * Parses either a LoreScript `@QUERY:...` directive or natural-language `openai/graphwalks` query.
 */
export function parseGraphWalkQuery(queryText: string): LoreGraphQuery | null {
  const text = (queryText ?? '').trim();
  if (!text) return null;

  // 1. LoreScript @QUERY directives (highest priority)
  const directive = parseLoreScriptQueryDirective(text);
  if (directive) return directive;

  // Reject compound multi-hop / multi-target English questions so regex never misparses words like BOTH/any as node IDs
  if (
    /\b(?:grandparent|grandparents|common\s+parents|shared\s+parents)\b/i.test(text) ||
    /\b(?:parents|predecessors|incoming\s+neighbors)\s+(?:of|for)\s+(?:both|any|all|each|every)\b/i.test(text)
  ) {
    return null;
  }

  // 2. Natural-language BFS queries
  const bfsMatch =
    /(?:perform\s+(?:a\s+)?bfs|breadth[\s-]+first\s+search|\bbfs\b)\s+(?:starting\s+)?(?:from|at)\s+(?:node\s+)?[\x22\x27\x60]?([A-Za-z0-9_.:-]+)[\x22\x27\x60]?\s+(?:with|at|to|up\s+to)?\s*depth\s*(?:of|=|:)?\s*(\d+)/i.exec(
      text,
    ) ??
    /depth\s*(?:of|=|:)?\s*(\d+)\s+(?:bfs|breadth[\s-]+first\s+search)\s+(?:from|at)\s+(?:node\s+)?[\x22\x27\x60]?([A-Za-z0-9_.:-]+)[\x22\x27\x60]?/i.exec(
      text,
    ) ??
    /(?:perform\s+(?:a\s+)?bfs|breadth[\s-]+first\s+search)\s+(?:starting\s+)?(?:from|at)\s+(?:node\s+)?[\x22\x27\x60]?([A-Za-z0-9_.:-]+)[\x22\x27\x60]?[^.\n]{0,90}?\bdepth\s*(?:of|=|:)?\s*(\d+)/i.exec(
      text,
    );
  if (bfsMatch) {
    const isDepthFirst = /^depth/i.test(bfsMatch[0]);
    const start = cleanNodeToken(isDepthFirst ? bfsMatch[2] : bfsMatch[1]);
    const depth = Number.parseInt(isDepthFirst ? bfsMatch[1] : bfsMatch[2], 10);
    if (start && Number.isFinite(depth) && depth >= 0) {
      const q: LoreGraphQuery = { op: 'bfs', start, depth, exactDepth: true, rawLoreScript: '' };
      return { ...q, rawLoreScript: formatLoreGraphQuery(q) };
    }
  }

  // 3. Natural-language Parents queries
  const parentsMatch =
    /(?:find|list|return|get)?\s*(?:all\s+|the\s+)?(?:direct\s+)?(?:parents|predecessors|incoming\s+neighbors)\s+(?:of|for)\s+(?:node\s+)?[\x22\x27\x60]?([A-Za-z0-9_.:-]+)[\x22\x27\x60]?/i.exec(
      text,
    );
  if (parentsMatch) {
    const target = cleanNodeToken(parentsMatch[1]);
    if (target) {
      const q: LoreGraphQuery = { op: 'parents', target, rawLoreScript: '' };
      return { ...q, rawLoreScript: formatLoreGraphQuery(q) };
    }
  }

  // 4. Shortest path queries
  const pathMatch =
    /(?:shortest\s+path|find\s+(?:a\s+)?path)\s+(?:from|between)\s+(?:node\s+)?[\x22\x27\x60]?([A-Za-z0-9_.:-]+)[\x22\x27\x60]?\s+(?:to|and)\s+(?:node\s+)?[\x22\x27\x60]?([A-Za-z0-9_.:-]+)[\x22\x27\x60]?/i.exec(
      text,
    );
  if (pathMatch) {
    const from = cleanNodeToken(pathMatch[1]);
    const to = cleanNodeToken(pathMatch[2]);
    if (from && to) {
      const q: LoreGraphQuery = { op: 'shortest_path', from, to, rawLoreScript: '' };
      return { ...q, rawLoreScript: formatLoreGraphQuery(q) };
    }
  }

  return null;
}

/**
 * Builds an integer-interned directed graph index using a streaming line scanner
 * so 128k–256k+ token edge lists fit comfortably within 96 MB of V8 heap.
 */
export function buildDirectedGraphIndex(text: string): DirectedGraphIndex {
  const nodeToId = new Map<string, number>();
  const idToNode: string[] = [];
  const outAdj: number[][] = [];
  const inAdj: number[][] = [];
  const largeOutSeen = new Map<number, Set<number>>();
  let relLabels: Map<string, string> | undefined;
  let edgeCount = 0;
  let hasArrow = false;
  let hasLoreScript = false;

  const intern = (label: string): number => {
    const existing = nodeToId.get(label);
    if (existing !== undefined) return existing;
    const id = idToNode.length;
    nodeToId.set(label, id);
    idToNode.push(label);
    outAdj.push([]);
    inAdj.push([]);
    return id;
  };

  const addDirectedEdge = (srcLabel: string, tgtLabel: string, rel?: string) => {
    const u = intern(srcLabel);
    const v = intern(tgtLabel);
    const adj = outAdj[u];

    if (adj.length >= 64) {
      let seen = largeOutSeen.get(u);
      if (!seen) {
        seen = new Set(adj);
        largeOutSeen.set(u, seen);
      }
      if (seen.has(v)) return;
      seen.add(v);
    } else if (adj.indexOf(v) !== -1) {
      return;
    }

    adj.push(v);
    inAdj[v].push(u);
    edgeCount += 1;

    if (rel && rel !== 'edge') {
      if (!relLabels) relLabels = new Map<string, string>();
      relLabels.set(`${u}:${v}`, rel);
    }
  };

  let pos = 0;
  const len = text.length;
  while (pos < len) {
    let nl = text.indexOf('\n', pos);
    if (nl === -1) nl = len;
    const lineEnd = nl > pos && text.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
    if (lineEnd > pos) {
      const line = text.slice(pos, lineEnd);
      if (line.indexOf('->') !== -1 || line.indexOf('=>') !== -1) {
        const arrow = ARROW_EDGE_RE.exec(line);
        if (arrow) {
          hasArrow = true;
          addDirectedEdge(arrow[1], arrow[2]);
        }
      } else if (line.indexOf('[[') !== -1) {
        const ls = LORESCRIPT_EDGE_RE.exec(line);
        if (ls) {
          const src = ls[1].trim();
          const openArrow = ls[2];
          const rel = ls[3].trim();
          const closeArrow = ls[4];
          const tgt = ls[5].trim();
          if (!(openArrow === '>>' && closeArrow === '<<') && src && tgt) {
            hasLoreScript = true;
            if (openArrow === '>>' && closeArrow === '>>') {
              addDirectedEdge(src, tgt, rel);
            } else if (openArrow === '<<' && closeArrow === '<<') {
              addDirectedEdge(tgt, src, rel);
            } else {
              addDirectedEdge(src, tgt, rel);
              addDirectedEdge(tgt, src, rel);
            }
          }
        }
      }
    }
    pos = nl + 1;
  }

  const sourceFormat: DirectedGraphIndex['sourceFormat'] =
    hasArrow && hasLoreScript ? 'mixed' : hasLoreScript ? 'lorescript' : 'arrow';

  return {
    nodeToId,
    idToNode,
    outAdj,
    inAdj,
    edgeCount,
    nodeCount: idToNode.length,
    sourceFormat,
    ...(relLabels ? { relLabels } : {}),
  };
}

/**
 * Projects `@workspace/core` cards and links into a `DirectedGraphIndex`
 * for exact graph traversal over persistent world canon.
 */
export function buildDirectedGraphIndexFromCoreWorld(
  cards: Iterable<CoreCardRecord>,
  links: Iterable<CoreLinkRecord>,
): DirectedGraphIndex {
  const lines: string[] = [];
  const activeNuids = new Set<string>();
  const titleByNuid = new Map<string, string>();
  for (const c of cards) {
    if (c.deleted) continue;
    activeNuids.add(c.nuid);
    titleByNuid.set(c.nuid, c.nuid);
  }
  for (const link of links) {
    if (!activeNuids.has(link.sourceNuid) || !activeNuids.has(link.targetNuid)) continue;
    const rel = (link.relationshipType || 'RELATED_TO').trim();
    const dir = link.direction ?? (link.isBidirectional ? 'bidirectional' : 'forward');
    const leftArrow = dir === 'forward' ? '>>' : '<<';
    const rightArrow = dir === 'reverse' ? '<<' : '>>';
    lines.push(`[[${titleByNuid.get(link.sourceNuid)}]] ${leftArrow}${rel}${rightArrow} [[${titleByNuid.get(link.targetNuid)}]]`);
  }
  return buildDirectedGraphIndex(lines.join('\n'));
}

export function findParents(graph: DirectedGraphIndex, targetNode: string): string[] {
  const targetId = graph.nodeToId.get(targetNode);
  if (targetId === undefined) return [];
  const parents = graph.inAdj[targetId];
  const out: string[] = [];
  for (let i = 0; i < parents.length; i += 1) {
    const pId = parents[i];
    if (pId !== targetId) {
      out.push(graph.idToNode[pId]);
    }
  }
  return out.sort();
}

export function findCommonParents(
  graph: DirectedGraphIndex,
  nodeA: string,
  nodeB: string,
): string[] {
  const parentsA = findParents(graph, nodeA);
  if (parentsA.length === 0) return [];
  const parentsBSet = new Set(findParents(graph, nodeB));
  if (parentsBSet.size === 0) return [];
  return parentsA.filter((p) => parentsBSet.has(p));
}

export function findGrandparents(graph: DirectedGraphIndex, targetNode: string): string[] {
  const directParents = findParents(graph, targetNode);
  if (directParents.length === 0) return [];
  const gpSet = new Set<string>();
  for (const p of directParents) {
    const grand = findParents(graph, p);
    for (const g of grand) {
      if (g !== targetNode) {
        gpSet.add(g);
      }
    }
  }
  return Array.from(gpSet).sort();
}

export function walkBfsAtDepth(
  graph: DirectedGraphIndex,
  startNode: string,
  depth: number,
  exactDepth = true,
): BfsWalkResult {
  const startId = graph.nodeToId.get(startNode);
  const parentByNode = new Map<number, number>();
  if (startId === undefined || depth <= 0) {
    return {
      startNode,
      depth,
      exactDepth,
      nodes: [],
      exploredNodes: startId === undefined ? 0 : 1,
      depthReached: 0,
      parentByNode,
    };
  }

  const dist = new Int32Array(graph.nodeCount);
  dist.fill(-1);
  dist[startId] = 0;

  const queue: number[] = [startId];
  let head = 0;
  let exploredNodes = 1;
  let depthReached = 0;

  while (head < queue.length) {
    const u = queue[head++];
    const du = dist[u];
    if (du >= depth) continue;
    const nextDist = du + 1;
    const neighbors = graph.outAdj[u];
    for (let i = 0; i < neighbors.length; i += 1) {
      const v = neighbors[i];
      if (dist[v] === -1) {
        dist[v] = nextDist;
        parentByNode.set(v, u);
        exploredNodes += 1;
        if (nextDist > depthReached) depthReached = nextDist;
        if (nextDist < depth) {
          queue.push(v);
        }
      }
    }
  }

  const nodes: string[] = [];
  for (let id = 0; id < graph.nodeCount; id += 1) {
    const d = dist[id];
    if (exactDepth ? d === depth : d >= 1 && d <= depth) {
      nodes.push(graph.idToNode[id]);
    }
  }
  nodes.sort();

  return {
    startNode,
    depth,
    exactDepth,
    nodes,
    exploredNodes,
    depthReached,
    parentByNode,
  };
}

export function findShortestDirectedPath(
  graph: DirectedGraphIndex,
  fromNode: string,
  toNode: string,
): string[] {
  const fromId = graph.nodeToId.get(fromNode);
  const toId = graph.nodeToId.get(toNode);
  if (fromId === undefined || toId === undefined) return [];
  if (fromId === toId) return [fromNode];

  const parent = new Int32Array(graph.nodeCount);
  parent.fill(-1);
  const visited = new Uint8Array(graph.nodeCount);
  visited[fromId] = 1;

  const queue: number[] = [fromId];
  let head = 0;
  let found = false;

  while (head < queue.length && !found) {
    const u = queue[head++];
    const neighbors = graph.outAdj[u];
    for (let i = 0; i < neighbors.length; i += 1) {
      const v = neighbors[i];
      if (visited[v] === 0) {
        visited[v] = 1;
        parent[v] = u;
        if (v === toId) {
          found = true;
          break;
        }
        queue.push(v);
      }
    }
  }

  if (!found) return [];
  const path: string[] = [];
  let cur = toId;
  while (cur !== -1) {
    path.push(graph.idToNode[cur]);
    if (cur === fromId) break;
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

function edgeLabel(graph: DirectedGraphIndex, u: number, v: number): string {
  return graph.relLabels?.get(`${u}:${v}`) ?? 'edge';
}

export function executeLoreGraphQuery(
  graph: DirectedGraphIndex,
  query: LoreGraphQuery,
  options: { maxProofEdges?: number } = {},
): GraphWalkExecutionResult {
  const maxProofEdges = options.maxProofEdges ?? 40;
  let answerNodes: string[] = [];
  let exploredNodes = 0;
  const proofEdges: Array<{ source: string; relation: string; target: string }> = [];
  let focalLabel = '';

  if (query.op === 'parents') {
    focalLabel = query.target;
    answerNodes = findParents(graph, query.target);
    exploredNodes = answerNodes.length + (graph.nodeToId.has(query.target) ? 1 : 0);
    const targetId = graph.nodeToId.get(query.target);
    if (targetId !== undefined) {
      for (const pLabel of answerNodes.slice(0, maxProofEdges)) {
        const u = graph.nodeToId.get(pLabel)!;
        proofEdges.push({ source: pLabel, relation: edgeLabel(graph, u, targetId), target: query.target });
      }
    }
  } else if (query.op === 'bfs') {
    focalLabel = query.start;
    const bfs = walkBfsAtDepth(graph, query.start, query.depth, query.exactDepth);
    answerNodes = bfs.nodes;
    exploredNodes = bfs.exploredNodes;
    const seenEdgeKeys = new Set<string>();
    for (const ans of answerNodes) {
      if (proofEdges.length >= maxProofEdges) break;
      let cur = graph.nodeToId.get(ans);
      const chain: Array<{ u: number; v: number }> = [];
      while (cur !== undefined) {
        const p = bfs.parentByNode.get(cur);
        if (p === undefined) break;
        chain.push({ u: p, v: cur });
        cur = p;
      }
      for (let i = chain.length - 1; i >= 0 && proofEdges.length < maxProofEdges; i -= 1) {
        const { u, v } = chain[i];
        const key = `${u}:${v}`;
        if (!seenEdgeKeys.has(key)) {
          seenEdgeKeys.add(key);
          proofEdges.push({
            source: graph.idToNode[u],
            relation: edgeLabel(graph, u, v),
            target: graph.idToNode[v],
          });
        }
      }
    }
  } else {
    focalLabel = query.from;
    answerNodes = findShortestDirectedPath(graph, query.from, query.to);
    exploredNodes = graph.nodeCount;
    for (let i = 0; i + 1 < answerNodes.length && proofEdges.length < maxProofEdges; i += 1) {
      const u = graph.nodeToId.get(answerNodes[i])!;
      const v = graph.nodeToId.get(answerNodes[i + 1])!;
      proofEdges.push({
        source: answerNodes[i],
        relation: edgeLabel(graph, u, v),
        target: answerNodes[i + 1],
      });
    }
  }

  const finalAnswerLine = `Final Answer: [${answerNodes.join(', ')}]`;
  const loreScriptProofLines = [
    formatLoreGraphQuery(query),
    ...proofEdges.map((e) => `[[${e.source}]] >>${e.relation}>> [[${e.target}]]`),
    `(|answer_count: ${answerNodes.length}, explored_nodes: ${exploredNodes}|)`,
  ];

  // Build compact @LORE_CONTEXT 1 containing only focal + answer/proof nodes
  const contextNodesMap = new Map<string, LoreContextNode>();
  const ensureNode = (label: string, roleTag: string) => {
    if (!label || contextNodesMap.has(label)) return;
    contextNodesMap.set(label, {
      id: label,
      type: 'NOD',
      label,
      canonicalFacts: { graph_role: roleTag },
      tags: ['graphwalk', roleTag],
      utilities: {},
    });
  };
  ensureNode(focalLabel, 'focal');
  for (const ans of answerNodes.slice(0, maxProofEdges)) ensureNode(ans, 'answer');
  for (const pe of proofEdges) {
    ensureNode(pe.source, 'hop');
    ensureNode(pe.target, 'hop');
  }
  const contextEdges: LoreContextEdge[] = proofEdges.map((pe, idx) => ({
    id: `gw-${idx + 1}`,
    source: pe.source,
    relation: pe.relation,
    target: pe.target,
    direction: 'forward',
  }));
  const loreContextCompact = serializeLoreContext({
    version: 1,
    nodes: Array.from(contextNodesMap.values()),
    edges: contextEdges,
    simulationState: null,
    activeEvent: null,
    memoryReferences: [],
  });

  return {
    query,
    answerNodes,
    finalAnswerLine,
    exploredNodes,
    proofEdges,
    loreScriptProof: loreScriptProofLines.join('\n'),
    loreContextCompact,
  };
}

export function parseFinalAnswerList(text: string): string[] {
  if (!text) return [];
  const re = /final\s+answer\s*:\s*\[([^\]]*)\]/gi;
  let lastMatch: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    lastMatch = m;
  }
  if (!lastMatch) return [];
  const inside = lastMatch[1].trim();
  if (!inside) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of inside.split(',')) {
    const clean = cleanNodeToken(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function scoreSetF1(predicted: readonly string[], truth: readonly string[]): SetF1Score {
  const predSet = new Set(predicted.map((s) => s.trim()).filter(Boolean));
  const truthSet = new Set(truth.map((s) => s.trim()).filter(Boolean));

  if (predSet.size === 0 && truthSet.size === 0) {
    return {
      precision: 1,
      recall: 1,
      f1: 1,
      exactMatch: true,
      predictedCount: 0,
      truthCount: 0,
      truePositives: 0,
    };
  }
  if (predSet.size === 0 || truthSet.size === 0) {
    return {
      precision: 0,
      recall: 0,
      f1: 0,
      exactMatch: false,
      predictedCount: predSet.size,
      truthCount: truthSet.size,
      truePositives: 0,
    };
  }

  let tp = 0;
  for (const p of predSet) {
    if (truthSet.has(p)) tp += 1;
  }
  const precision = tp / predSet.size;
  const recall = tp / truthSet.size;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const exactMatch = tp === predSet.size && tp === truthSet.size;

  return {
    precision: Math.round(precision * 10000) / 10000,
    recall: Math.round(recall * 10000) / 10000,
    f1: Math.round(f1 * 10000) / 10000,
    exactMatch,
    predictedCount: predSet.size,
    truthCount: truthSet.size,
    truePositives: tp,
  };
}

const FEW_SHOT_HEADER = [
  'Here are worked examples:',
  '<begin example>',
  'The graph has the following edges:',
  'ex01a1 -> ex01b2',
  'ex01c3 -> ex01b2',
  'ex01b2 -> ex01d4',
  'Operation: Find the parents of node ex01b2.',
  'Final Answer: [ex01a1, ex01c3]',
  '<end example>',
  '',
  '<begin example>',
  'The graph has the following edges:',
  'ex02a1 -> ex02b2',
  'ex02b2 -> ex02c3',
  'ex02a1 -> ex02d4',
  'ex02d4 -> ex02c3',
  'Operation: Perform a BFS from node ex02a1 with depth 2.',
  'Final Answer: [ex02c3]',
  '<end example>',
  '',
].join('\n');

/**
 * Generates a deterministic synthetic `openai/graphwalks`-style benchmark instance
 * using `@workspace/core`'s SplitMix64/Mulberry32 seeded stream.
 */
export function generateSyntheticGraphWalkTask(options: {
  seed: number;
  nodeCount: number;
  edgeCount: number;
  operation: 'parents' | 'bfs' | 'common_parents' | 'grandparents';
  depth?: number;
  includeFewShot?: boolean;
  paraphraseQuery?: boolean;
}): SyntheticGraphWalkTask {
  const seed = options.seed;
  const minNodes = options.operation === 'common_parents' ? 6 : 4;
  const nodeCount = Math.max(minNodes, Math.trunc(options.nodeCount));
  const edgeCount = Math.max(nodeCount, Math.trunc(options.edgeCount));
  const depth = options.operation === 'bfs' ? Math.max(1, Math.trunc(options.depth ?? 2)) : undefined;
  const rng = openStream(String(seed), 'graphwalks', `${options.operation}-${nodeCount}-${edgeCount}`);

  // Deterministic 6-char hex node IDs starting with 1-9/a-d (never colliding with 'ex0...' few-shot decoys)
  const hexChars = '0123456789abcdef';
  const firstChars = '0123456789abcd';
  const nodeIds: string[] = new Array(nodeCount);
  const usedIds = new Set<string>();
  for (let i = 0; i < nodeCount; i += 1) {
    let label = '';
    do {
      label =
        firstChars[rng.int(firstChars.length)] +
        hexChars[rng.int(16)] +
        hexChars[rng.int(16)] +
        hexChars[rng.int(16)] +
        hexChars[rng.int(16)] +
        hexChars[rng.int(16)];
    } while (usedIds.has(label));
    usedIds.add(label);
    nodeIds[i] = label;
  }

  const outSeen = Array.from({ length: nodeCount }, () => new Set<number>());
  const edgeLines: string[] = [];

  // Create a guaranteed backbone walk so multi-hop BFS has crisp paths even at sparse densities
  const backboneCount = Math.min(edgeCount, nodeCount - 1);
  for (let i = 0; i < backboneCount; i += 1) {
    const u = i;
    const v = i + 1;
    outSeen[u].add(v);
    edgeLines.push(`${nodeIds[u]} -> ${nodeIds[v]}`);
  }

  let attempts = 0;
  const maxAttempts = edgeCount * 6;
  while (edgeLines.length < edgeCount && attempts < maxAttempts) {
    attempts += 1;
    const u = rng.int(nodeCount);
    const v = rng.int(nodeCount);
    if (u === v || outSeen[u].has(v)) continue;
    outSeen[u].add(v);
    edgeLines.push(`${nodeIds[u]} -> ${nodeIds[v]}`);
  }

  let chosenNode = nodeIds[0];
  let secondaryTargetNode: string | undefined;

  if (options.operation === 'common_parents') {
    const idxA = rng.int(nodeCount);
    let idxB = rng.int(nodeCount);
    if (idxB === idxA) idxB = (idxA + 1) % nodeCount;

    const pickDistinctIdx = (blocked: Set<number>, avoidTo?: number): number => {
      for (let t = 0; t < Math.min(40, nodeCount); t += 1) {
        const cand = rng.int(nodeCount);
        if (!blocked.has(cand) && (avoidTo === undefined || !outSeen[cand].has(avoidTo))) {
          return cand;
        }
      }
      for (let cand = 0; cand < nodeCount; cand += 1) {
        if (!blocked.has(cand) && (avoidTo === undefined || !outSeen[cand].has(avoidTo))) {
          return cand;
        }
      }
      for (let cand = 0; cand < nodeCount; cand += 1) {
        if (!blocked.has(cand)) return cand;
      }
      return 0;
    };

    const blocked = new Set<number>([idxA, idxB]);
    const s1 = pickDistinctIdx(blocked);
    blocked.add(s1);
    const s2 = pickDistinctIdx(blocked);
    blocked.add(s2);
    const uA = pickDistinctIdx(blocked, idxB);
    blocked.add(uA);
    const uB = pickDistinctIdx(blocked, idxA);
    blocked.add(uB);

    const ensureEdge = (u: number, v: number) => {
      if (u === v || outSeen[u].has(v)) return;
      outSeen[u].add(v);
      edgeLines.push(`${nodeIds[u]} -> ${nodeIds[v]}`);
    };
    ensureEdge(s1, idxA);
    ensureEdge(s1, idxB);
    ensureEdge(s2, idxA);
    ensureEdge(s2, idxB);
    ensureEdge(uA, idxA);
    ensureEdge(uB, idxB);

    chosenNode = nodeIds[idxA];
    secondaryTargetNode = nodeIds[idxB];
  }

  const graphBody = edgeLines.join('\n');
  const index = buildDirectedGraphIndex(graphBody);

  let answerNodes: string[] = [];

  if (options.operation === 'common_parents') {
    answerNodes = findCommonParents(index, chosenNode, secondaryTargetNode!);
  } else if (options.operation === 'grandparents') {
    for (let attempt = 0; attempt < Math.min(120, nodeCount); attempt += 1) {
      const candidate = nodeIds[rng.int(nodeCount)];
      const parents = findParents(index, candidate);
      if (parents.length >= 2 && parents.length <= 3) {
        const gp = findGrandparents(index, candidate);
        if (gp.length >= 2 && gp.length <= 10) {
          chosenNode = candidate;
          answerNodes = gp;
          break;
        }
      }
    }
    if (answerNodes.length === 0) {
      for (let i = 0; i < nodeCount; i += 1) {
        const candidate = nodeIds[i];
        const parents = findParents(index, candidate);
        if (parents.length >= 1 && parents.length <= 4) {
          const gp = findGrandparents(index, candidate);
          if (gp.length >= 1 && gp.length <= 14) {
            chosenNode = candidate;
            answerNodes = gp;
            break;
          }
        }
      }
    }
    if (answerNodes.length === 0) {
      chosenNode = nodeIds[Math.min(2, nodeCount - 1)];
      answerNodes = findGrandparents(index, chosenNode);
    }
  } else if (options.operation === 'parents') {
    for (let attempt = 0; attempt < Math.min(40, nodeCount); attempt += 1) {
      const candidate = nodeIds[rng.int(nodeCount)];
      const parents = findParents(index, candidate);
      if (parents.length > 0 && parents.length <= 25) {
        chosenNode = candidate;
        answerNodes = parents;
        break;
      }
    }
    if (answerNodes.length === 0) {
      chosenNode = nodeIds[1];
      answerNodes = findParents(index, chosenNode);
    }
  } else {
    const d = depth ?? 2;
    for (let attempt = 0; attempt < Math.min(40, nodeCount); attempt += 1) {
      const candidate = nodeIds[rng.int(nodeCount)];
      const res = walkBfsAtDepth(index, candidate, d, true);
      if (res.nodes.length >= 1 && res.nodes.length <= 40) {
        chosenNode = candidate;
        answerNodes = res.nodes;
        break;
      }
    }
    if (answerNodes.length === 0) {
      chosenNode = nodeIds[0];
      answerNodes = walkBfsAtDepth(index, chosenNode, d, true).nodes;
    }
  }

  let opLine: string;
  if (options.operation === 'common_parents') {
    opLine = options.paraphraseQuery
      ? `Look at the edge list above — which upstream vertices send a direct arrow to BOTH ${chosenNode} and ${secondaryTargetNode}?`
      : `Operation: Find all nodes that are direct parents of BOTH node ${chosenNode} AND node ${secondaryTargetNode}.`;
  } else if (options.operation === 'grandparents') {
    opLine = options.paraphraseQuery
      ? `Trace two steps upstream against the arrows starting at ${chosenNode}: list every node that points directly into a direct parent of ${chosenNode} (do not include ${chosenNode}).`
      : `Operation: Find all grandparents of node ${chosenNode} (nodes that are direct parents of any direct parent of ${chosenNode}, excluding ${chosenNode} itself).`;
  } else if (options.operation === 'parents') {
    opLine = options.paraphraseQuery
      ? `Look at the edge list above — which vertices send a direct arrow straight into ${chosenNode}?`
      : `Operation: Find the parents of node ${chosenNode}.`;
  } else {
    opLine = options.paraphraseQuery
      ? `Starting at ${chosenNode}, hop exactly ${depth} steps forward along the arrows and give me only the nodes landing on that outer ring.`
      : `Operation: Perform a BFS from node ${chosenNode} with depth ${depth}.`;
  }

  const rawPrompt = [
    options.includeFewShot !== false ? FEW_SHOT_HEADER : '',
    'The directed graph has the following edges:',
    graphBody,
    opLine,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    id: `gw-${options.operation}-${nodeCount}-${edgeCount}-s${seed}`,
    operation: options.operation,
    ...(depth !== undefined ? { depth } : {}),
    nodeCount: index.nodeCount,
    edgeCount: index.edgeCount,
    targetOrStartNode: chosenNode,
    ...(secondaryTargetNode ? { secondaryTargetNode } : {}),
    rawPrompt,
    answerNodes,
  };
}
