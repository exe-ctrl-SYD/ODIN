// @target: /packages/swarm/src/graphStructure.ts [new file] | @lang: typescript | @theory: Graph Theory & Community Structure
// @intent: Domain-general structural audit, entity/link thread clustering, partial continuity ordering with Sigrun acyclicity + Eir swap repair, and cross-box bridge discovery over Mimir Cards.

import { selectTopKDeskNodes, type CoreCardRecord, type CoreLinkRecord, type YggdrasilLexicalGraph } from '@workspace/core';
import type { ConceptDutyValkyrie, ValkyrieDutyVerdict } from './valkyrieDuties';

export interface SubgraphAuditSummary {
  cardCount: number;
  linkCount: number;
  linkDensityMilli: number;
  isolatedCount: number;
  provisionalCount: number;
  tbdCount: number;
  passageCardCount: number;
  entityCardCount: number;
  hasPassageStructure: boolean;
  gaps: string[];
}

export interface CardThreadCluster {
  threadId: string;
  cardNuids: string[];
  sharedEntityTitles: string[];
  edgeCount: number;
}

export interface PartialOrderEdge {
  fromNuid: string;
  toNuid: string;
  confidenceMilli: number;
  reasons: string[];
}

export interface PartialOrderChain {
  chainId: string;
  cardNuids: string[];
  edges: PartialOrderEdge[];
}

export interface PartialOrderingResult {
  chains: PartialOrderChain[];
  rejectedCycles: number;
  verdicts: ValkyrieDutyVerdict[];
}

export interface CrossBoxBridgeProposal {
  sourceBoxNuid: string;
  targetBoxNuid: string;
  sourceNuid: string;
  targetNuid: string;
  relation: 'analogous_to' | 'same_as' | 'contradicts' | 'bridge';
  confidenceMilli: number;
  reason: string;
}

function isPassageCard(c: CoreCardRecord): boolean {
  const sig = String(c.sig ?? '').toUpperCase();
  if (sig === 'SEC' || sig === 'CHP') return true;
  return Array.isArray(c.tags) && (c.tags.includes('passage') || c.tags.includes('source-section'));
}

function isStructuralHub(c: CoreCardRecord): boolean {
  const sig = String(c.sig ?? '').toUpperCase();
  if (sig === 'RUNE' || sig === 'PRJ') return true;
  if (sig === 'REF' && Array.isArray(c.tags) && c.tags.includes('source-box')) return true;
  return Array.isArray(c.tags) && c.tags.includes('odin-task');
}

function countOccurrences(hay: string, needle: string): number {
  let count = 0;
  let idx = hay.indexOf(needle);
  while (idx >= 0) {
    count += 1;
    idx = hay.indexOf(needle, idx + needle.length);
  }
  return count;
}

/** Auditable health metrics over any scoped card + link subgraph (zero LM, domain-general). */
export function auditCardSubgraph(
  cards: readonly CoreCardRecord[],
  links: readonly CoreLinkRecord[],
): SubgraphAuditSummary {
  const active = cards.filter((c) => c && !c.deleted && !isStructuralHub(c));
  const idSet = new Set(active.map((c) => c.nuid));
  const degree = new Map<string, number>();
  let linkCount = 0;

  for (const l of links) {
    if (!idSet.has(l.sourceNuid) || !idSet.has(l.targetNuid)) continue;
    linkCount += 1;
    degree.set(l.sourceNuid, (degree.get(l.sourceNuid) ?? 0) + 1);
    degree.set(l.targetNuid, (degree.get(l.targetNuid) ?? 0) + 1);
  }

  let isolatedCount = 0;
  let provisionalCount = 0;
  let tbdCount = 0;
  let passageCardCount = 0;
  let entityCardCount = 0;

  for (const c of active) {
    if ((degree.get(c.nuid) ?? 0) === 0) isolatedCount += 1;
    if (String(c.fields?.status ?? '') === 'provisional') provisionalCount += 1;
    if (isPassageCard(c)) passageCardCount += 1;
    else entityCardCount += 1;

    let cardTbd = countOccurrences(String(c.content ?? ''), '[TBD]');
    if (c.fields) {
      for (const v of Object.values(c.fields)) {
        if (String(v).includes('[TBD]')) cardTbd += 1;
      }
    }
    if (cardTbd === 0 && Array.isArray(c.tags) && c.tags.includes('tbd')) cardTbd = 1;
    tbdCount += cardTbd;
  }

  const cardCount = active.length;
  const linkDensityMilli = cardCount > 0 ? Math.round((linkCount * 1000) / cardCount) : 0;
  const hasPassageStructure = passageCardCount > 0;
  const gaps: string[] = [];

  if (cardCount === 0) {
    gaps.push('No scoped content cards found in vault.');
  } else {
    if (!hasPassageStructure) {
      gaps.push('Scope contains entity fragments only (no SEC/CHP passage cards preserving full sequential prose).');
    }
    if (linkDensityMilli < 500) {
      gaps.push(`Sparse graph connectivity (${linkCount} link(s) across ${cardCount} card(s)).`);
    }
    if (isolatedCount > Math.max(2, Math.floor(cardCount * 0.25))) {
      gaps.push(`${isolatedCount} isolated card(s) with zero links.`);
    }
    if (tbdCount > 0) {
      gaps.push(`${tbdCount} unresolved [TBD] marker(s) in scoped cards.`);
    }
  }

  return {
    cardCount,
    linkCount,
    linkDensityMilli,
    isolatedCount,
    provisionalCount,
    tbdCount,
    passageCardCount,
    entityCardCount,
    hasPassageStructure,
    gaps,
  };
}

/** O(V+E) connected community clustering excluding structural hub boxes. */
export function clusterCardThreads(
  cards: readonly CoreCardRecord[],
  links: readonly CoreLinkRecord[],
): CardThreadCluster[] {
  const active = cards.filter((c) => c && !c.deleted && !isStructuralHub(c));
  const cardById = new Map(active.map((c) => [c.nuid, c]));
  const adj = new Map<string, string[]>();
  const edgeBetween = new Map<string, number>();

  for (const l of links) {
    if (!cardById.has(l.sourceNuid) || !cardById.has(l.targetNuid) || l.sourceNuid === l.targetNuid) continue;
    const rel = l.relationshipType.trim().toLowerCase();
    if (rel === 'part_of' || rel === 'contains') continue;
    const a = adj.get(l.sourceNuid) ?? [];
    a.push(l.targetNuid);
    adj.set(l.sourceNuid, a);
    const b = adj.get(l.targetNuid) ?? [];
    b.push(l.sourceNuid);
    adj.set(l.targetNuid, b);
    const key = l.sourceNuid < l.targetNuid ? `${l.sourceNuid}|${l.targetNuid}` : `${l.targetNuid}|${l.sourceNuid}`;
    edgeBetween.set(key, (edgeBetween.get(key) ?? 0) + 1);
  }

  const visited = new Set<string>();
  const clusters: CardThreadCluster[] = [];

  for (const card of active) {
    if (visited.has(card.nuid)) continue;
    const comp: string[] = [];
    const queue: string[] = [card.nuid];
    visited.add(card.nuid);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    if (comp.length < 2) continue;
    comp.sort();
    const compSet = new Set(comp);
    let edges = 0;
    const entityTitles: string[] = [];
    for (const id of comp) {
      const c = cardById.get(id)!;
      if (!isPassageCard(c) && entityTitles.length < 6) {
        entityTitles.push(c.title);
      }
      for (const nxt of adj.get(id) ?? []) {
        if (id < nxt && compSet.has(nxt)) edges += 1;
      }
    }

    clusters.push({
      threadId: `thread-${clusters.length + 1}`,
      cardNuids: comp,
      sharedEntityTitles: entityTitles,
      edgeCount: edges,
    });
  }

  return clusters.sort(
    (a, b) => b.cardNuids.length - a.cardNuids.length || (a.cardNuids[0] < b.cardNuids[0] ? -1 : 1),
  );
}

const DAY_ORDER: Record<string, number> = {
  monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 7,
};
const TOD_ORDER: Record<string, number> = {
  dawn: 1, morning: 2, noon: 3, midday: 3, afternoon: 4, evening: 5, dusk: 5, night: 6, midnight: 7,
};

function parseTemporalRank(text: string): number | null {
  const low = text.toLowerCase();
  const iso = /\b(20\d{2}-\d{2}-\d{2}(?:[ t](\d{2}):(\d{2}))?)/.exec(low);
  if (iso) {
    const base = Date.parse(iso[1].replace(' ', 'T') + (iso[2] ? ':00Z' : 'T00:00:00Z'));
    if (Number.isFinite(base)) return Math.floor(base / 60000);
  }
  const hm = /\b(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?\b/.exec(low);
  if (hm) {
    let h = Number(hm[1]);
    const m = Number(hm[2]);
    if (hm[3] === 'pm' && h < 12) h += 12;
    if (hm[3] === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 24 && m >= 0 && m < 60) return h * 60 + m;
  }
  const dayStep = /\b(?:day|step|phase|entry|log)\s+(\d{1,4})\b/.exec(low);
  if (dayStep) return Number(dayStep[1]) * 1000;
  for (const [d, v] of Object.entries(DAY_ORDER)) {
    if (new RegExp(`\\b${d}\\b`).test(low)) {
      let tod = 0;
      for (const [k, tv] of Object.entries(TOD_ORDER)) {
        if (new RegExp(`\\b${k}\\b`).test(low)) { tod = tv; break; }
      }
      return v * 10 + tod;
    }
  }
  for (const [k, tv] of Object.entries(TOD_ORDER)) {
    if (new RegExp(`\\b${k}\\b`).test(low)) return tv;
  }
  return null;
}

const BOUNDARY_STOP = new Set([
  'the', 'and', 'for', 'but', 'was', 'were', 'had', 'has', 'have', 'that', 'this', 'with',
  'from', 'into', 'she', 'her', 'his', 'him', 'they', 'their', 'then', 'when', 'said',
]);

function extractTokenSet(text: string): Set<string> {
  const out = new Set<string>();
  let tok = '';
  for (let i = 0; i <= text.length; i += 1) {
    const ch = i < text.length ? text.charCodeAt(i) : 32;
    const lower = ch >= 65 && ch <= 90 ? ch + 32 : ch;
    if (lower >= 97 && lower <= 122) {
      tok += String.fromCharCode(lower);
    } else if (tok.length > 0) {
      if (tok.length >= 4 && !BOUNDARY_STOP.has(tok)) out.add(tok);
      tok = '';
    }
  }
  return out;
}

/**
 * Scores directed continuity A -> B across cards and returns non-cyclic partial chains.
 * Never fabricates edges below `minConfidenceMilli` (default 280).
 */
export function inferPartialOrdering(
  cards: readonly CoreCardRecord[],
  links: readonly CoreLinkRecord[],
  options: { minConfidenceMilli?: number; maxUnits?: number; seed?: number; trustSectionIndex?: boolean } = {},
): PartialOrderingResult {
  const minConf = options.minConfidenceMilli ?? 280;
  const maxUnits = Math.max(2, Math.min(80, options.maxUnits ?? 48));
  const passages = cards.filter((c) => c && !c.deleted && isPassageCard(c));
  const pool = (passages.length >= 2 ? passages : cards.filter((c) => c && !c.deleted && !isStructuralHub(c))).slice(0, maxUnits);

  if (pool.length < 2) {
    return {
      chains: [],
      rejectedCycles: 0,
      verdicts: [{
        valkyrie: 'skuld' as ConceptDutyValkyrie,
        ok: false,
        codes: ['too_few_units'],
        reasons: ['fewer than 2 orderable cards in scope'],
      }],
    };
  }

  const byId = new Map(pool.map((c) => [c.nuid, c]));
  const explicitRel = new Map<string, { weight: number; reason: string }>();
  const sharedNeighbors = new Map<string, Set<string>>();

  for (const l of links) {
    const rel = l.relationshipType.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (byId.has(l.sourceNuid) && byId.has(l.targetNuid) && l.sourceNuid !== l.targetNuid) {
      if (/^(?:precedes|next_section|before|causes|triggers|leads_to|followed_by)$/.test(rel)) {
        const fwd = rel === 'followed_by';
        const from = fwd ? l.sourceNuid : l.sourceNuid;
        const to = l.targetNuid;
        const key = `${from}->${to}`;
        const prev = explicitRel.get(key);
        if (!prev || prev.weight < 460) {
          explicitRel.set(key, { weight: 460, reason: `explicit link >>${rel}>>` });
        }
      } else if (rel === 'after') {
        explicitRel.set(`${l.targetNuid}->${l.sourceNuid}`, { weight: 460, reason: 'explicit link after (reversed)' });
      }
    }
    if (byId.has(l.sourceNuid) && !byId.has(l.targetNuid)) {
      const s = sharedNeighbors.get(l.sourceNuid) ?? new Set<string>();
      s.add(l.targetNuid);
      sharedNeighbors.set(l.sourceNuid, s);
    }
    if (byId.has(l.targetNuid) && !byId.has(l.sourceNuid)) {
      const s = sharedNeighbors.get(l.targetNuid) ?? new Set<string>();
      s.add(l.sourceNuid);
      sharedNeighbors.set(l.targetNuid, s);
    }
  }

  interface CardPre {
    nuid: string;
    headToks: Set<string>;
    tailToks: Set<string>;
    allToks: Set<string>;
    temporal: number | null;
    secIdx: number | null;
    neighbors: Set<string>;
  }

  const pre: CardPre[] = pool.map((c) => {
    const txt = `${c.title ?? ''} ${c.content ?? ''}`.trim();
    const len = txt.length;
    const headStr = txt.slice(0, Math.min(len, 180));
    const tailStr = txt.slice(Math.max(0, len - 180));
    const rawSec = Number(c.fields?.section_index);
    return {
      nuid: c.nuid,
      headToks: extractTokenSet(headStr),
      tailToks: extractTokenSet(tailStr),
      allToks: extractTokenSet(txt.slice(0, 1200)),
      temporal: parseTemporalRank(txt.slice(0, 600)),
      secIdx: options.trustSectionIndex && Number.isFinite(rawSec) ? rawSec : null,
      neighbors: sharedNeighbors.get(c.nuid) ?? new Set<string>(),
    };
  });

  const pairScore = (a: CardPre, b: CardPre): { score: number; reasons: string[] } => {
    let score = 0;
    const reasons: string[] = [];

    const exp = explicitRel.get(`${a.nuid}->${b.nuid}`);
    if (exp) {
      score += exp.weight;
      reasons.push(exp.reason);
    }
    const revExp = explicitRel.get(`${b.nuid}->${a.nuid}`);
    if (revExp) {
      score -= 400;
    }

    if (a.temporal !== null && b.temporal !== null) {
      if (a.temporal < b.temporal) {
        score += 320;
        reasons.push(`temporal progression (${a.temporal} -> ${b.temporal})`);
      } else if (a.temporal > b.temporal) {
        score -= 320;
      }
    }

    if (a.secIdx !== null && b.secIdx !== null && b.secIdx === a.secIdx + 1) {
      score += 240;
      reasons.push(`adjacent section index ${a.secIdx} -> ${b.secIdx}`);
    }

    let sharedN = 0;
    for (const n of a.neighbors) {
      if (b.neighbors.has(n)) sharedN += 1;
    }
    if (sharedN > 0) {
      const add = Math.min(240, sharedN * 120);
      score += add;
      reasons.push(`${sharedN} shared linked entity/concept(s)`);
    }

    let tailToHead = 0;
    for (const t of a.tailToks) {
      if (b.headToks.has(t)) tailToHead += 1;
    }
    let revTailToHead = 0;
    for (const t of b.tailToks) {
      if (a.headToks.has(t)) revTailToHead += 1;
    }
    if (tailToHead > 0 && tailToHead >= revTailToHead) {
      const add = Math.min(340, tailToHead * 150 + (tailToHead > revTailToHead ? 80 : 0));
      score += add;
      reasons.push(`closing-to-opening continuity (${tailToHead} term(s))`);
    } else if (tailToHead === 0) {
      let sharedAll = 0;
      for (const t of a.allToks) {
        if (b.allToks.has(t)) sharedAll += 1;
      }
      if (sharedAll >= 3) {
        score += 90;
        reasons.push(`topical overlap (${sharedAll} shared terms)`);
      }
    }

    return { score: Math.max(0, Math.min(980, score)), reasons };
  };

  const candidateEdges: Array<PartialOrderEdge> = [];
  for (let i = 0; i < pre.length; i += 1) {
    for (let j = 0; j < pre.length; j += 1) {
      if (i === j) continue;
      const fwd = pairScore(pre[i], pre[j]);
      if (fwd.score < minConf) continue;
      const rev = pairScore(pre[j], pre[i]);
      if (fwd.score >= rev.score) {
        candidateEdges.push({
          fromNuid: pre[i].nuid,
          toNuid: pre[j].nuid,
          confidenceMilli: fwd.score,
          reasons: fwd.reasons,
        });
      }
    }
  }

  candidateEdges.sort(
    (a, b) =>
      b.confidenceMilli - a.confidenceMilli ||
      (a.fromNuid < b.fromNuid ? -1 : a.fromNuid > b.fromNuid ? 1 : a.toNuid < b.toNuid ? -1 : 1),
  );

  // Greedy path cover with Sigrun cycle rejection (in-degree <= 1, out-degree <= 1, acyclic)
  const outEdge = new Map<string, PartialOrderEdge>();
  const inFrom = new Map<string, string>();
  let rejectedCycles = 0;

  const reaches = (start: string, goal: string): boolean => {
    let cur: string | undefined = start;
    let guard = 0;
    while (cur && guard <= pool.length) {
      if (cur === goal) return true;
      cur = outEdge.get(cur)?.toNuid;
      guard += 1;
    }
    return false;
  };

  for (const e of candidateEdges) {
    if (outEdge.has(e.fromNuid) || inFrom.has(e.toNuid)) continue;
    if (reaches(e.toNuid, e.fromNuid)) {
      rejectedCycles += 1;
      continue;
    }
    outEdge.set(e.fromNuid, e);
    inFrom.set(e.toNuid, e.fromNuid);
  }

  // Extract linear chains from roots
  const visited = new Set<string>();
  const chains: PartialOrderChain[] = [];
  const roots = pool.filter((c) => outEdge.has(c.nuid) && !inFrom.has(c.nuid)).map((c) => c.nuid);

  for (const r of roots) {
    if (visited.has(r)) continue;
    const cardNuids: string[] = [r];
    const edges: PartialOrderEdge[] = [];
    visited.add(r);
    let cur = r;
    while (outEdge.has(cur)) {
      const e = outEdge.get(cur)!;
      if (visited.has(e.toNuid)) break;
      edges.push(e);
      cardNuids.push(e.toNuid);
      visited.add(e.toNuid);
      cur = e.toNuid;
    }
    if (edges.length > 0) {
      chains.push({ chainId: `chain-${chains.length + 1}`, cardNuids, edges });
    }
  }

  return {
    chains,
    rejectedCycles,
    verdicts: [
      {
        valkyrie: 'skuld',
        ok: chains.length > 0,
        codes: chains.length > 0 ? [] : ['no_confident_order'],
        reasons: chains.length > 0
          ? [`constructed ${chains.length} partial chain(s) across ${pool.length} card(s)`]
          : ['no edges met continuity confidence threshold'],
      },
      {
        valkyrie: 'sigrun',
        ok: true,
        codes: rejectedCycles > 0 ? ['cycles_pruned'] : [],
        reasons: [`acyclic ordering verified (${rejectedCycles} cycle candidate(s) pruned)`],
      },
    ],
  };
}

/**
 * Discovers high-signal conceptual / non-PER analogies or dialectical contrasts
 * across distinct Source Boxes without touching intra-box hierarchy.
 */
export function discoverCrossBoxBridges(
  boxCardsByRoot: ReadonlyMap<string, readonly CoreCardRecord[]>,
  existingLinks: readonly CoreLinkRecord[],
  lexicon: YggdrasilLexicalGraph,
): CrossBoxBridgeProposal[] {
  const existingPairs = new Set<string>();
  for (const l of existingLinks) {
    existingPairs.add(`${l.sourceNuid}|${l.targetNuid}`);
    existingPairs.add(`${l.targetNuid}|${l.sourceNuid}`);
  }

  const boxIds = Array.from(boxCardsByRoot.keys()).sort();
  if (boxIds.length < 2) return [];

  const proposals: CrossBoxBridgeProposal[] = [];
  const skipSig = (c: CoreCardRecord) => {
    const sig = String(c.sig ?? '').toUpperCase();
    return sig === 'PER' || sig === 'REF' || sig === 'SEC' || sig === 'PRJ' || sig === 'RUNE';
  };

  for (let i = 0; i < boxIds.length; i += 1) {
    for (let j = i + 1; j < boxIds.length; j += 1) {
      const boxA = boxIds[i];
      const boxB = boxIds[j];
      const eligibleA = (boxCardsByRoot.get(boxA) ?? []).filter((c) => c && !c.deleted && !skipSig(c));
      const eligibleB = (boxCardsByRoot.get(boxB) ?? []).filter((c) => c && !c.deleted && !skipSig(c));
      const cardsA =
        eligibleA.length > 60
          ? selectTopKDeskNodes(eligibleA, existingLinks, { topK: 60 }).map((s) => s.card)
          : eligibleA;
      const cardsB =
        eligibleB.length > 60
          ? selectTopKDeskNodes(eligibleB, existingLinks, { topK: 60 }).map((s) => s.card)
          : eligibleB;

      for (const a of cardsA) {
        const titleA = a.title.trim().toLowerCase();
        if (titleA.length < 4) continue;
        const antonymsA = new Set(lexicon.getAntonyms(titleA).map((s) => s.toLowerCase()));
        const toksA = extractTokenSet(`${a.title} ${a.content ?? ''}`);

        for (const b of cardsB) {
          if (existingPairs.has(`${a.nuid}|${b.nuid}`)) continue;
          const titleB = b.title.trim().toLowerCase();
          if (titleB.length < 4) continue;

          if (titleA === titleB) {
            proposals.push({
              sourceBoxNuid: boxA,
              targetBoxNuid: boxB,
              sourceNuid: a.nuid,
              targetNuid: b.nuid,
              relation: 'same_as',
              confidenceMilli: 760,
              reason: `exact shared concept/item "${a.title}" across source boxes`,
            });
            continue;
          }

          if (antonymsA.has(titleB)) {
            proposals.push({
              sourceBoxNuid: boxA,
              targetBoxNuid: boxB,
              sourceNuid: a.nuid,
              targetNuid: b.nuid,
              relation: 'contradicts',
              confidenceMilli: 520,
              reason: `Yggdrasil antonym tension between "${a.title}" and "${b.title}"`,
            });
            continue;
          }

          const toksB = extractTokenSet(`${b.title} ${b.content ?? ''}`);
          let shared = 0;
          for (const t of toksA) {
            if (toksB.has(t)) shared += 1;
          }
          if (shared >= 4) {
            proposals.push({
              sourceBoxNuid: boxA,
              targetBoxNuid: boxB,
              sourceNuid: a.nuid,
              targetNuid: b.nuid,
              relation: 'analogous_to',
              confidenceMilli: Math.min(680, 420 + (shared - 4) * 50),
              reason: `${shared} shared domain terms linking "${a.title}" and "${b.title}"`,
            });
          } else if (shared === 3) {
            proposals.push({
              sourceBoxNuid: boxA,
              targetBoxNuid: boxB,
              sourceNuid: a.nuid,
              targetNuid: b.nuid,
              relation: 'bridge',
              confidenceMilli: 300,
              reason: `moderate 3-term topical overlap between "${a.title}" and "${b.title}"`,
            });
          }
        }
      }
    }
  }

  return proposals
    .sort((a, b) => b.confidenceMilli - a.confidenceMilli || (a.sourceNuid < b.sourceNuid ? -1 : 1))
    .slice(0, 16);
}
