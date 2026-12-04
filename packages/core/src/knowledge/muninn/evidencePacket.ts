// @target: /packages/core/src/knowledge/muninn/evidencePacket.ts [new file] | @lang: typescript | @theory: Information Theory & Grounded Abstention
// @intent: Assemble budgeted push-based EvidencePackets (facts, extractive spans, hypotheses, explicit gaps) and verify LM answers against cited packet IDs.

import type { LoreEngineInstance } from '../../api/createEngine';
import type { CoreCardRecord } from '../../persistence/store';
import { filterCardForObserver, type ObserverRole } from '../huginn/chokePoint';

export interface EvidenceFactItem {
  readonly id: string;
  readonly nuid: string;
  readonly line: string;
  readonly sourceSpanId?: string;
}

export interface EvidenceSpanItem {
  readonly id: string;
  readonly nuid: string;
  readonly title: string;
  readonly text: string;
}

export interface EvidenceHypothesisItem {
  readonly id: string;
  readonly line: string;
}

export interface EvidencePacket {
  readonly facts: readonly EvidenceFactItem[];
  readonly spans: readonly EvidenceSpanItem[];
  readonly hypotheses: readonly EvidenceHypothesisItem[];
  readonly gaps: readonly string[];
  readonly tokenBudget: number;
  readonly estimatedTokens: number;
  readonly packetHash: string;
}

export interface StructuredAnswerPayload {
  readonly answer: string;
  readonly citations: readonly string[];
  readonly confidenceMilli?: number;
  readonly abstain?: boolean;
}

export interface AnswerVerificationResult {
  readonly ok: boolean;
  readonly abstainRecommended: boolean;
  readonly violations: readonly string[];
  readonly validCitations: readonly string[];
}

function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function cardMatchesQuery(card: CoreCardRecord, qLow: string): boolean {
  const titleLow = card.title.trim().toLowerCase();
  if (card.nuid.toLowerCase() === qLow || titleLow === qLow || titleLow.includes(qLow)) {
    return true;
  }
  const rawAliases = card.fields?.aliases ?? card.fields?.cpt_synonyms;
  if (Array.isArray(rawAliases)) {
    return rawAliases.some((a) => String(a).trim().toLowerCase() === qLow);
  }
  if (typeof rawAliases === 'string' && rawAliases.trim()) {
    return rawAliases.split(',').some((a) => a.trim().toLowerCase() === qLow);
  }
  return false;
}

/**
 * Builds a compact, push-based EvidencePacket strictly filtered through Huginn's observer wall
 * within a token budget (default 600 tokens).
 */
export function buildEvidencePacket(
  engine: LoreEngineInstance,
  worldId: string,
  queryEntities: readonly string[],
  options: {
    readonly tokenBudget?: number;
    readonly observer?: string;
    readonly role?: ObserverRole;
    readonly extraSpans?: readonly EvidenceSpanItem[];
    readonly hypotheses?: readonly EvidenceHypothesisItem[];
  } = {},
): EvidencePacket {
  const tokenBudget = Math.max(100, Math.min(4000, Math.trunc(options.tokenBudget ?? 600)));
  const observer = options.observer ?? 'creator:odin';
  const role: ObserverRole = options.role ?? 'creator';
  const world = engine.store.getWorld(worldId);

  const facts: EvidenceFactItem[] = [];
  const spans: EvidenceSpanItem[] = [];
  const hypotheses: EvidenceHypothesisItem[] = [...(options.hypotheses ?? [])];
  const gaps: string[] = [];

  const targetCards: CoreCardRecord[] = [];
  const seenNuids = new Set<string>();
  const queryLows = queryEntities.map((q) => q.trim().toLowerCase()).filter(Boolean);

  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    const vis = filterCardForObserver(world, card, { observer, role });
    if (!vis) continue;
    const hit = queryLows.length === 0 || queryLows.some((q) => cardMatchesQuery(vis, q));
    if (hit && !seenNuids.has(vis.nuid)) {
      seenNuids.add(vis.nuid);
      targetCards.push(vis);
    }
    if (targetCards.length >= 16) break;
  }

  for (const q of queryLows) {
    const matched = targetCards.some((c) => cardMatchesQuery(c, q));
    if (!matched) gaps.push(`No visible card matched "${q}"`);
  }

  let usedTokens = 0;
  let factIdx = 0;
  for (const card of targetCards) {
    if (usedTokens >= tokenBudget) break;
    const spanId = `S:${card.nuid}`;
    const snippet = card.content.trim().slice(0, 220);
    if (snippet) {
      const spanCost = estimateTokens(snippet) + 6;
      if (usedTokens + spanCost <= tokenBudget) {
        spans.push({ id: spanId, nuid: card.nuid, title: card.title, text: snippet });
        usedTokens += spanCost;
      }
    }

    for (const link of world.links) {
      if (link.sourceNuid !== card.nuid && link.targetNuid !== card.nuid) continue;
      const otherId = link.sourceNuid === card.nuid ? link.targetNuid : link.sourceNuid;
      const rawOther = world.cards.get(otherId);
      const visOther = rawOther && !rawOther.deleted ? filterCardForObserver(world, rawOther, { observer, role }) : null;
      if (!visOther) continue;
      factIdx += 1;
      const fid = `F${factIdx}`;
      const line =
        link.sourceNuid === card.nuid
          ? `${fid} ${card.title} --${link.relationshipType}--> ${visOther.title} [${spanId}]`
          : `${fid} ${visOther.title} --${link.relationshipType}--> ${card.title} [${spanId}]`;
      const cost = estimateTokens(line);
      if (usedTokens + cost > tokenBudget) break;
      facts.push({ id: fid, nuid: card.nuid, line, sourceSpanId: spanId });
      usedTokens += cost;
    }

    if (card.content.includes('[TBD]')) {
      gaps.push(`Card "${card.title}" contains unresolved [TBD] fields.`);
    }
  }

  for (const extra of options.extraSpans ?? []) {
    const cost = estimateTokens(extra.text) + 6;
    if (usedTokens + cost > tokenBudget) break;
    spans.push(extra);
    usedTokens += cost;
  }

  const hashInput = `${observer}|${facts.map((f) => f.line).join(';')}|${spans.map((s) => s.id).join(',')}|${gaps.join(',')}`;
  return {
    facts,
    spans,
    hypotheses,
    gaps,
    tokenBudget,
    estimatedTokens: usedTokens,
    packetHash: fnv1aHex(hashInput),
  };
}

/**
 * Immune check verifying that every citation ID in a structured LM answer exists in the
 * EvidencePacket and recommending abstention if citations are missing or fabricated.
 */
export function verifyAnswerAgainstEvidencePacket(
  answer: StructuredAnswerPayload,
  packet: EvidencePacket,
): AnswerVerificationResult {
  const validIds = new Set<string>();
  for (const f of packet.facts) validIds.add(f.id);
  for (const s of packet.spans) validIds.add(s.id);

  const violations: string[] = [];
  const validCitations: string[] = [];

  if (answer.abstain) {
    return { ok: true, abstainRecommended: true, violations: [], validCitations: [] };
  }

  for (const cid of answer.citations) {
    const clean = String(cid ?? '').trim();
    if (!clean) continue;
    if (!validIds.has(clean)) {
      violations.push(`Fabricated or out-of-packet citation "${clean}".`);
    } else {
      validCitations.push(clean);
    }
  }

  if (answer.answer.trim() && validCitations.length === 0) {
    violations.push('Non-abstaining answer has zero verified citations in EvidencePacket.');
  }

  const abstainRecommended = violations.length > 0 || (packet.facts.length === 0 && packet.spans.length === 0);
  return {
    ok: violations.length === 0,
    abstainRecommended,
    violations,
    validCitations,
  };
}
