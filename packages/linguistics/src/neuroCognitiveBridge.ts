// @target: /packages/linguistics/src/neuroCognitiveBridge.ts | @lang: typescript | @theory: Neuro-Symbolic Cognitive Architecture
// @intent: Propose-Verify-Refine bridge letting local loopback LMs propose structured hypotheses while Odin verifies boundaries, [TBD] unknowns, Yggdrasil synsets, and source-weighted BeliefLedger evidence.

import {
  FactStatus,
  SOURCE_TRUST_TIER_META,
  entityIdentityKey,
  isSystemProtectedCard,
  normalizeSourceTrustTier,
  type BeliefLedger,
  type CoreCardRecord,
  type CoreWorldState,
  type SourceTrustTier,
} from '@workspace/core';
import {
  callLoopbackTextModel,
  isLoopbackEndpoint,
  stripReasoningTags,
  type LoopbackApiFormat,
} from './localModelBridge';

export const RECOMMENDED_LOCAL_MODELS = [
  'gemma3:4b',
  'gemma2:9b',
  'qwen2.5:7b',
  'qwen2.5:3b',
  'llama3.2:3b',
  'qwen2.5:0.5b',
] as const;

export const LM_PROPOSAL_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'claims', 'relations', 'tbdHonored', 'followUpQuestions'],
  properties: {
    answer: { type: 'string' },
    claims: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['subject', 'key', 'value', 'citations'],
        properties: {
          subject: { type: 'string' },
          key: { type: 'string' },
          value: { type: 'string' },
          citations: { type: 'array', items: { type: 'string' } },
          rationale: { type: 'string' },
        },
      },
    },
    relations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['source', 'relation', 'target', 'citations'],
        properties: {
          source: { type: 'string' },
          relation: { type: 'string' },
          target: { type: 'string' },
          axis: { type: 'string' },
          citations: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    tbdHonored: { type: 'array', items: { type: 'string' } },
    followUpQuestions: { type: 'array', items: { type: 'string' } },
  },
} as const;

export interface LmProposedClaim {
  subject: string;
  key: string;
  value: string;
  citations: string[];
  rationale?: string;
}

export interface LmProposedRelation {
  source: string;
  relation: string;
  target: string;
  axis?: string;
  citations: string[];
}

export interface LmCognitiveProposal {
  answer: string;
  claims: LmProposedClaim[];
  relations: LmProposedRelation[];
  tbdHonored: string[];
  followUpQuestions: string[];
}

export interface OdinPacketCardSummary {
  nuid: string;
  title: string;
  sig: string;
  tbdFields: string[];
  sourceDocs: string[];
}

export interface OdinPacketSynsetSummary {
  lemma: string;
  pos: string;
  sig: string;
  hypernym: string;
  gloss: string;
}

export interface OdinPacketBeliefSummary {
  entity: string;
  key: string;
  value: string;
  dominantTier: SourceTrustTier;
  confidenceMilli: number;
  disputed: boolean;
}

export interface OdinPacketTbdTarget {
  nuid: string;
  title: string;
  fieldKey: string;
}

export interface OdinCognitivePacket {
  prompt: string;
  observer: string;
  role: string;
  loreContextText: string;
  visibleCards: OdinPacketCardSummary[];
  /** Kept strictly server-side; NEVER serialized into the LM prompt. */
  sealedNuids: string[];
  synsetGlossary: OdinPacketSynsetSummary[];
  knownBeliefs: OdinPacketBeliefSummary[];
  openTbdTargets: OdinPacketTbdTarget[];
}

export type LmRejectionReason =
  | 'sealed_boundary_violation'
  | 'system_protected'
  | 'tbd_fabrication'
  | 'belief_contradiction'
  | 'ungrounded_entity'
  | 'invalid_relation'
  | 'empty_claim';

export interface VerifiedLmClaim {
  claim: LmProposedClaim;
  resolvedNuid: string | null;
  resolvedTitle: string;
  sourceTier: 'model';
  citations: string[];
}

export interface RejectedLmClaim {
  claim: LmProposedClaim;
  reason: LmRejectionReason;
  detail: string;
  existingBelief?: {
    value: string;
    dominantTier: SourceTrustTier;
    confidenceMilli: number;
  };
}

export interface VerifiedLmRelation {
  relation: LmProposedRelation;
  sourceNuid: string | null;
  targetNuid: string | null;
  sourceTitle: string;
  targetTitle: string;
}

export interface RejectedLmRelation {
  relation: LmProposedRelation;
  reason: LmRejectionReason;
  detail: string;
}

export interface LmProposalVerificationResult {
  accepted: boolean;
  groundingScoreMilli: number;
  repairedAnswer: string;
  acceptedClaims: VerifiedLmClaim[];
  rejectedClaims: RejectedLmClaim[];
  acceptedRelations: VerifiedLmRelation[];
  rejectedRelations: RejectedLmRelation[];
  tbdHonored: string[];
  followUpQuestions: string[];
  diagnostics: string[];
}

export interface LmRefineryTrajectoryRecord {
  id: string;
  format: 'sft' | 'dpo';
  source: 'lm_propose_verify';
  system: string;
  prompt: string;
  chosen: string;
  rejected?: string;
  metadata: Record<string, unknown>;
}

export interface ProposeAndVerifyWithLoopbackResult {
  mode: 'loopback-verified' | 'offline-fallback';
  modelName: string;
  rawModelText: string;
  parsedProposal: LmCognitiveProposal;
  verification: LmProposalVerificationResult;
  refineryRecords: LmRefineryTrajectoryRecord[];
  fallbackReason?: string;
  latencyMs: number;
}

export interface MinimalLexiconLookup {
  lookupSynsetsForWord(word: string): ReadonlyArray<{ id: string; lemma: string; gloss: string }>;
}

function emptyProposal(fallbackAnswer = ''): LmCognitiveProposal {
  return {
    answer: fallbackAnswer,
    claims: [],
    relations: [],
    tbdHonored: [],
    followUpQuestions: [],
  };
}

function normalizeStringArray(raw: unknown, maxItems = 12): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function extractOutermostJsonObject(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return candidate.slice(start, end + 1);
  }
  return candidate;
}

export function parseLmCognitiveProposal(rawText: string): {
  ok: boolean;
  proposal: LmCognitiveProposal;
  parseError?: string;
} {
  const stripped = stripReasoningTags(String(rawText ?? ''));
  if (!stripped) {
    return { ok: false, proposal: emptyProposal(), parseError: 'Empty model output' };
  }
  const jsonCandidate = extractOutermostJsonObject(stripped);
  try {
    const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, proposal: emptyProposal(stripped), parseError: 'Output JSON is not an object' };
    }
    const claims: LmProposedClaim[] = Array.isArray(parsed.claims)
      ? parsed.claims
          .slice(0, 24)
          .map((item) => {
            const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            return {
              subject: String(rec.subject ?? '').trim(),
              key: String(rec.key ?? '').trim(),
              value: String(rec.value ?? '').trim(),
              citations: normalizeStringArray(rec.citations, 8),
              ...(typeof rec.rationale === 'string' && rec.rationale.trim()
                ? { rationale: rec.rationale.trim() }
                : {}),
            };
          })
      : [];
    const relations: LmProposedRelation[] = Array.isArray(parsed.relations)
      ? parsed.relations
          .slice(0, 24)
          .map((item) => {
            const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            return {
              source: String(rec.source ?? '').trim(),
              relation: String(rec.relation ?? '').trim(),
              target: String(rec.target ?? '').trim(),
              ...(typeof rec.axis === 'string' && rec.axis.trim() ? { axis: rec.axis.trim() } : {}),
              citations: normalizeStringArray(rec.citations, 8),
            };
          })
      : [];
    return {
      ok: true,
      proposal: {
        answer: String(parsed.answer ?? '').trim(),
        claims,
        relations,
        tbdHonored: normalizeStringArray(parsed.tbdHonored, 16),
        followUpQuestions: normalizeStringArray(parsed.followUpQuestions, 8),
      },
    };
  } catch (err) {
    return {
      ok: false,
      proposal: emptyProposal(stripped),
      parseError: err instanceof Error ? err.message : String(err),
    };
  }
}

export function buildOdinCognitivePrompt(packet: OdinCognitivePacket): {
  system: string;
  prompt: string;
} {
  const system =
    'You are the linguistic hypothesis transducer inside Odin (a Neuro-Cognitive Contextual LM). ' +
    'You receive ONLY authorized @LORE_CONTEXT 1 horizon, Yggdrasil synset glosses, weighted BeliefLedger facts, and open [TBD] unknown fields. ' +
    'Propose structured JSON matching the schema. Rules: ' +
    '(1) Every claim or relation MUST cite visible card NUIDs, card titles, or source_doc names. ' +
    '(2) NEVER invent or guess values for fields marked [TBD]; list unresolved [TBD]s in tbdHonored. ' +
    '(3) Respect high-rank peer-reviewed/textbook beliefs unless citing stronger direct evidence from context.';

  const parts: string[] = [];
  if (packet.loreContextText.trim()) {
    parts.push(`HORIZON CONTEXT:\n${packet.loreContextText.trim().slice(0, 6000)}`);
  }
  if (packet.visibleCards.length > 0) {
    const cardLines = packet.visibleCards
      .slice(0, 16)
      .map(
        (c) =>
          `- ${c.title} [${c.nuid}, sig=${c.sig}]` +
          (c.sourceDocs.length > 0 ? ` sources=[${c.sourceDocs.join(', ')}]` : '') +
          (c.tbdFields.length > 0 ? ` tbd=[${c.tbdFields.join(', ')}]` : ''),
      );
    parts.push(`VISIBLE CARDS:\n${cardLines.join('\n')}`);
  }
  if (packet.synsetGlossary.length > 0) {
    const synLines = packet.synsetGlossary
      .slice(0, 10)
      .map((s) => `- ${s.lemma} (${s.pos}, ${s.sig}, is_a:${s.hypernym}): ${s.gloss}`);
    parts.push(`YGGDRASIL SYNSETS:\n${synLines.join('\n')}`);
  }
  if (packet.knownBeliefs.length > 0) {
    const beliefLines = packet.knownBeliefs
      .slice(0, 16)
      .map(
        (b) =>
          `- ${b.entity}.${b.key} = ${JSON.stringify(b.value)} (tier=${b.dominantTier}, conf=${b.confidenceMilli}/1000${b.disputed ? ', DISPUTED' : ''})`,
      );
    parts.push(`BELIEF LEDGER:\n${beliefLines.join('\n')}`);
  }
  if (packet.openTbdTargets.length > 0) {
    const tbdLines = packet.openTbdTargets
      .slice(0, 12)
      .map((t) => `- ${t.title} [${t.nuid}].${t.fieldKey} = [TBD]`);
    parts.push(`OPEN [TBD] UNKNOWNS (do NOT fabricate):\n${tbdLines.join('\n')}`);
  }
  parts.push(`USER REQUEST:\n${packet.prompt.trim()}`);
  parts.push('Respond strictly with valid JSON matching { answer, claims, relations, tbdHonored, followUpQuestions }.');

  return { system, prompt: parts.join('\n\n') };
}

function isTbdMarkerValue(raw: unknown): boolean {
  if (raw === null || raw === undefined) return false;
  const norm = String(raw).trim().toUpperCase();
  return norm === '[TBD]' || norm === 'TBD' || norm === 'UNKNOWN';
}

function normalizedComparable(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function extractCardSourceDocs(card: CoreCardRecord): string[] {
  const docs: string[] = [];
  const raw = String(card.fields?.source_doc ?? '').trim();
  if (raw) {
    for (const part of raw.split(/[|,]/)) {
      const clean = part.trim();
      if (clean && !docs.includes(clean)) docs.push(clean);
    }
  }
  return docs;
}

export function verifyLmCognitiveProposal(params: {
  proposal: LmCognitiveProposal;
  world: CoreWorldState;
  lexicon: MinimalLexiconLookup;
  beliefLedger?: BeliefLedger | null;
  observer: string;
  role: string;
  visibleCards: ReadonlyArray<CoreCardRecord>;
  fallbackGroundedAnswer: string;
}): LmProposalVerificationResult {
  const { proposal, world, lexicon, beliefLedger, visibleCards, fallbackGroundedAnswer } = params;

  const visibleByNuid = new Map<string, CoreCardRecord>();
  const visibleCardsByKey = new Map<string, CoreCardRecord[]>();
  const knownSourceDocs = new Set<string>();
  const knownCitationTokens = new Set<string>();

  function pushGroupedCard(map: Map<string, CoreCardRecord[]>, key: string, card: CoreCardRecord): void {
    if (!key) return;
    const list = map.get(key);
    if (!list) {
      map.set(key, [card]);
    } else if (!list.some((c) => c.nuid === card.nuid)) {
      list.push(card);
    }
  }

  for (const card of visibleCards) {
    if (!card || card.deleted) continue;
    visibleByNuid.set(card.nuid.toLowerCase(), card);
    const titleKey = entityIdentityKey(card.title);
    pushGroupedCard(visibleCardsByKey, titleKey, card);
    knownCitationTokens.add(card.nuid.toLowerCase());
    if (titleKey) knownCitationTokens.add(titleKey);
    for (const doc of extractCardSourceDocs(card)) {
      const docLower = doc.toLowerCase();
      knownSourceDocs.add(docLower);
      knownCitationTokens.add(docLower);
    }
  }

  const visibleAliasCardsByKey = new Map<string, CoreCardRecord[]>();
  for (const alias of world.nuidAliases.values()) {
    if (!alias?.surface || !alias?.targetNuid) continue;
    const target = visibleByNuid.get(alias.targetNuid.toLowerCase());
    if (!target) continue;
    const ak = entityIdentityKey(alias.surface);
    pushGroupedCard(visibleAliasCardsByKey, ak, target);
  }

  // Anything existing in world.cards outside observer-visible cards is hidden/sealed to this observer.
  const sealedNuidSet = new Set<string>();
  const sealedTitleKeys = new Set<string>();
  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    if (visibleByNuid.has(card.nuid.toLowerCase())) continue;
    sealedNuidSet.add(card.nuid.toLowerCase());
    const tk = entityIdentityKey(card.title);
    if (tk) sealedTitleKeys.add(tk);
  }
  for (const alias of world.nuidAliases.values()) {
    if (!alias?.surface || !alias?.targetNuid) continue;
    if (sealedNuidSet.has(alias.targetNuid.toLowerCase())) {
      const ak = entityIdentityKey(alias.surface);
      if (ak) sealedTitleKeys.add(ak);
    }
  }

  function resolveRef(rawRef: string): {
    sealed: boolean;
    card: CoreCardRecord | null;
    cards: CoreCardRecord[];
    synsetHit: boolean;
  } {
    const clean = String(rawRef ?? '').trim();
    if (!clean) return { sealed: false, card: null, cards: [], synsetHit: false };
    const lower = clean.toLowerCase();
    const key = entityIdentityKey(clean);
    if (sealedNuidSet.has(lower) || (key && sealedTitleKeys.has(key))) {
      return { sealed: true, card: null, cards: [], synsetHit: false };
    }
    const nuidMatch = visibleByNuid.get(lower);
    if (nuidMatch) {
      return { sealed: false, card: nuidMatch, cards: [nuidMatch], synsetHit: false };
    }
    const matched: CoreCardRecord[] = [];
    const seen = new Set<string>();
    for (const group of [
      key ? visibleCardsByKey.get(key) ?? [] : [],
      key ? visibleAliasCardsByKey.get(key) ?? [] : [],
    ]) {
      for (const c of group) {
        if (!seen.has(c.nuid)) {
          seen.add(c.nuid);
          matched.push(c);
        }
      }
    }
    if (matched.length > 0) {
      return { sealed: false, card: matched[0], cards: matched, synsetHit: false };
    }
    const synsets = lexicon.lookupSynsetsForWord(clean);
    return { sealed: false, card: null, cards: [], synsetHit: synsets.length > 0 };
  }

  function hasValidGroundedCitation(citations: readonly string[]): boolean {
    for (const cit of citations) {
      const cLower = String(cit ?? '').trim().toLowerCase();
      if (!cLower) continue;
      if (knownCitationTokens.has(cLower)) return true;
      const cKey = entityIdentityKey(cLower);
      if (cKey && knownCitationTokens.has(cKey)) return true;
      for (const tok of knownSourceDocs) {
        if (tok.length >= 4 && cLower.includes(tok)) return true;
      }
      for (const nuidLower of visibleByNuid.keys()) {
        if (cLower.includes(nuidLower)) return true;
      }
    }
    return false;
  }

  function findStrongerExistingEvidence(
    cards: readonly CoreCardRecord[],
    subject: string,
    fieldKey: string,
  ): {
    entity: string;
    key: string;
    value: string;
    dominantTier: SourceTrustTier;
    confidenceMilli: number;
  } | null {
    if (beliefLedger) {
      const entityNames = new Set<string>();
      for (const card of cards) {
        if (card.title?.trim()) entityNames.add(card.title);
        if (card.nuid?.trim()) entityNames.add(card.nuid);
      }
      if (subject.trim()) entityNames.add(subject);
      for (const entityName of entityNames) {
        const b = beliefLedger.getBelief(entityName, fieldKey);
        if (b && !isTbdMarkerValue(String(b.value))) {
          return {
            entity: b.entity,
            key: b.key,
            value: String(b.value),
            dominantTier: b.dominantTier,
            confidenceMilli: b.confidenceMilli,
          };
        }
      }
    }
    for (const card of cards) {
      const rawVal = card.fields?.[fieldKey];
      if (rawVal === undefined || rawVal === null || isTbdMarkerValue(rawVal)) continue;
      const cardValStr = String(rawVal).trim();
      if (!cardValStr) continue;
      const cardTier = normalizeSourceTrustTier(card.fields?.source_tier);
      if (cardTier && SOURCE_TRUST_TIER_META[cardTier].rank > SOURCE_TRUST_TIER_META.model.rank) {
        return {
          entity: card.title,
          key: fieldKey,
          value: cardValStr,
          dominantTier: cardTier,
          confidenceMilli: SOURCE_TRUST_TIER_META[cardTier].baseConfidenceMilli,
        };
      }
    }
    return null;
  }

  const acceptedClaims: VerifiedLmClaim[] = [];
  const rejectedClaims: RejectedLmClaim[] = [];
  const acceptedRelations: VerifiedLmRelation[] = [];
  const rejectedRelations: RejectedLmRelation[] = [];
  const diagnostics: string[] = [];

  const modelRank = SOURCE_TRUST_TIER_META.model.rank;

  for (const claim of proposal.claims) {
    if (!claim.subject.trim() || !claim.key.trim() || !claim.value.trim()) {
      rejectedClaims.push({
        claim,
        reason: 'empty_claim',
        detail: 'Claim must include non-empty subject, key, and value.',
      });
      continue;
    }

    const res = resolveRef(claim.subject);
    if (res.sealed) {
      rejectedClaims.push({
        claim,
        reason: 'sealed_boundary_violation',
        detail: `Target "${claim.subject}" crosses a sealed/hidden Heimdall observer boundary.`,
      });
      continue;
    }
    const protectedCard = res.cards.find((c) => isSystemProtectedCard(c));
    if (protectedCard) {
      rejectedClaims.push({
        claim,
        reason: 'system_protected',
        detail: `System-protected anchor "${protectedCard.title}" cannot be modified by LM proposals.`,
      });
      continue;
    }
    if (!res.card && !res.synsetHit) {
      rejectedClaims.push({
        claim,
        reason: 'ungrounded_entity',
        detail: `Subject "${claim.subject}" does not match any authorized visible card or Yggdrasil synset.`,
      });
      continue;
    }

    const tbdCard = res.cards.find((c) => isTbdMarkerValue(c.fields?.[claim.key]));
    if (tbdCard && !hasValidGroundedCitation(claim.citations)) {
      rejectedClaims.push({
        claim,
        reason: 'tbd_fabrication',
        detail: `Field "${claim.key}" on "${tbdCard.title}" is [TBD]; LM claim rejected without grounded source citation.`,
      });
      continue;
    }

    const existing = findStrongerExistingEvidence(res.cards, claim.subject, claim.key);
    if (
      existing &&
      SOURCE_TRUST_TIER_META[existing.dominantTier].rank > modelRank &&
      normalizedComparable(existing.value) !== normalizedComparable(claim.value)
    ) {
      rejectedClaims.push({
        claim,
        reason: 'belief_contradiction',
        detail: `Contradicts higher-trust ${existing.dominantTier} belief (${existing.entity}.${claim.key}=${JSON.stringify(existing.value)} vs model=${JSON.stringify(claim.value)}).`,
        existingBelief: {
          value: existing.value,
          dominantTier: existing.dominantTier,
          confidenceMilli: existing.confidenceMilli,
        },
      });
      continue;
    }

    if (!hasValidGroundedCitation(claim.citations)) {
      rejectedClaims.push({
        claim,
        reason: 'tbd_fabrication',
        detail: `Claim "${claim.subject}.${claim.key}" lacks a grounded vault or source citation.`,
      });
      continue;
    }

    acceptedClaims.push({
      claim,
      resolvedNuid: res.card?.nuid ?? null,
      resolvedTitle: res.card?.title ?? claim.subject,
      sourceTier: 'model',
      citations: claim.citations,
    });
  }

  for (const rel of proposal.relations) {
    if (!rel.source.trim() || !rel.relation.trim() || !rel.target.trim()) {
      rejectedRelations.push({
        relation: rel,
        reason: 'invalid_relation',
        detail: 'Relation requires non-empty source, relation, and target.',
      });
      continue;
    }
    const srcRes = resolveRef(rel.source);
    const tgtRes = resolveRef(rel.target);
    if (srcRes.sealed || tgtRes.sealed) {
      rejectedRelations.push({
        relation: rel,
        reason: 'sealed_boundary_violation',
        detail: `Relation "${rel.source} -> ${rel.target}" references a sealed/hidden entity.`,
      });
      continue;
    }
    if ((!srcRes.card && !srcRes.synsetHit) || (!tgtRes.card && !tgtRes.synsetHit)) {
      rejectedRelations.push({
        relation: rel,
        reason: 'ungrounded_entity',
        detail: `Relation endpoints "${rel.source}" / "${rel.target}" must resolve to visible cards or Yggdrasil synsets.`,
      });
      continue;
    }
    acceptedRelations.push({
      relation: rel,
      sourceNuid: srcRes.card?.nuid ?? null,
      targetNuid: tgtRes.card?.nuid ?? null,
      sourceTitle: srcRes.card?.title ?? rel.source,
      targetTitle: tgtRes.card?.title ?? rel.target,
    });
  }

  // Also guard free-text answer against leaking sealed card titles
  let answerLeakedSealed = false;
  const sealedLiterals: string[] = [];
  const answerLower = proposal.answer.toLowerCase();
  for (const sealedNuid of sealedNuidSet) {
    const sealedCard = world.cards.get(sealedNuid) ?? Array.from(world.cards.values()).find((c) => c.nuid.toLowerCase() === sealedNuid);
    if (sealedCard) {
      sealedLiterals.push(sealedCard.nuid);
      const titleClean = sealedCard.title.trim();
      const titleLower = titleClean.toLowerCase();
      if (titleClean.length >= 4) {
        sealedLiterals.push(titleClean);
      }
      if (
        (titleLower.length >= 4 && answerLower.includes(titleLower)) ||
        answerLower.includes(sealedNuid)
      ) {
        answerLeakedSealed = true;
        diagnostics.push('Blocked answer mentioning a hidden/sealed observer card.');
      }
    }
  }

  let score = 1000;
  for (const rc of rejectedClaims) {
    score -=
      rc.reason === 'sealed_boundary_violation' || rc.reason === 'tbd_fabrication'
        ? 400
        : 250;
  }
  for (const rr of rejectedRelations) {
    score -= rr.reason === 'sealed_boundary_violation' ? 400 : 250;
  }
  if (answerLeakedSealed) score -= 500;
  if (!proposal.answer.trim()) score -= 150;
  const groundingScoreMilli = Math.max(0, Math.min(1000, score));

  const hasRejections = rejectedClaims.length > 0 || rejectedRelations.length > 0 || answerLeakedSealed;
  let repairedAnswer = proposal.answer.trim();
  if (hasRejections || !repairedAnswer) {
    const verifiedLines = acceptedClaims.map(
      (c) => `- ${c.resolvedTitle}.${c.claim.key}: ${c.claim.value} [citations: ${c.citations.join(', ') || 'context'}]`,
    );
    const guardNotes = [
      ...rejectedClaims.map((r) =>
        r.reason === 'sealed_boundary_violation'
          ? 'Rejected (sealed_boundary_violation): Reference crosses a sealed/hidden Heimdall observer boundary.'
          : `Rejected (${r.reason}): ${r.detail}`,
      ),
      ...rejectedRelations.map((r) =>
        r.reason === 'sealed_boundary_violation'
          ? 'Rejected relation (sealed_boundary_violation): Relation crosses a sealed/hidden Heimdall observer boundary.'
          : `Rejected relation (${r.reason}): ${r.detail}`,
      ),
    ];
    repairedAnswer = [
      fallbackGroundedAnswer.trim(),
      verifiedLines.length > 0 ? `Verified Claims:\n${verifiedLines.join('\n')}` : '',
      guardNotes.length > 0 ? `Odin Verification Guard:\n${guardNotes.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  if (repairedAnswer && sealedLiterals.length > 0) {
    sealedLiterals.sort((a, b) => b.length - a.length);
    for (const lit of sealedLiterals) {
      const escaped = lit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      repairedAnswer = repairedAnswer.replace(new RegExp(escaped, 'gi'), '[REDACTED]');
    }
  }

  const safeFollowUpQuestions: string[] = [];
  for (const rawQ of proposal.followUpQuestions ?? []) {
    let q = String(rawQ ?? '').trim();
    if (!q) continue;
    for (const lit of sealedLiterals) {
      if (!lit) continue;
      const escaped = lit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      q = q.replace(new RegExp(escaped, 'gi'), '[REDACTED]');
    }
    if (q.includes('[REDACTED]')) continue;
    safeFollowUpQuestions.push(q);
  }

  for (const rc of rejectedClaims) diagnostics.push(`${rc.reason}: ${rc.detail}`);
  for (const rr of rejectedRelations) diagnostics.push(`${rr.reason}: ${rr.detail}`);

  return {
    accepted: !hasRejections && groundingScoreMilli >= 600,
    groundingScoreMilli,
    repairedAnswer,
    acceptedClaims,
    rejectedClaims,
    acceptedRelations,
    rejectedRelations,
    tbdHonored: proposal.tbdHonored,
    followUpQuestions: safeFollowUpQuestions,
    diagnostics,
  };
}

export function buildLmRefineryTrajectories(params: {
  prompt: string;
  system: string;
  modelName: string;
  rawModelText: string;
  parsedProposal: LmCognitiveProposal;
  verification: LmProposalVerificationResult;
}): LmRefineryTrajectoryRecord[] {
  const { prompt, system, modelName, rawModelText, verification } = params;
  const records: LmRefineryTrajectoryRecord[] = [];
  const stamp = Date.now().toString(36);

  const chosenObj = {
    answer: verification.repairedAnswer,
    claims: verification.acceptedClaims.map((c) => c.claim),
    relations: verification.acceptedRelations.map((r) => r.relation),
    tbdHonored: verification.tbdHonored,
    followUpQuestions: verification.followUpQuestions,
  };
  const chosenJson = JSON.stringify(chosenObj, null, 2);

  if (verification.accepted && verification.groundingScoreMilli >= 700) {
    records.push({
      id: `sft-lm-${stamp}`,
      format: 'sft',
      source: 'lm_propose_verify',
      system,
      prompt,
      chosen: chosenJson,
      metadata: {
        modelName,
        groundingScoreMilli: verification.groundingScoreMilli,
        acceptedClaims: verification.acceptedClaims.length,
        acceptedRelations: verification.acceptedRelations.length,
      },
    });
  }

  if (verification.rejectedClaims.length > 0 || verification.rejectedRelations.length > 0) {
    const rejectionReasons = Array.from(
      new Set([
        ...verification.rejectedClaims.map((r) => r.reason),
        ...verification.rejectedRelations.map((r) => r.reason),
      ]),
    );
    records.push({
      id: `dpo-lm-${stamp}`,
      format: 'dpo',
      source: 'lm_propose_verify',
      system,
      prompt,
      chosen: chosenJson,
      rejected: rawModelText,
      metadata: {
        modelName,
        groundingScoreMilli: verification.groundingScoreMilli,
        rejectionReasons,
        rejectedClaimCount: verification.rejectedClaims.length,
        rejectedRelationCount: verification.rejectedRelations.length,
      },
    });
  }

  return records;
}

export async function proposeAndVerifyWithLoopback(params: {
  packet: OdinCognitivePacket;
  world: CoreWorldState;
  lexicon: MinimalLexiconLookup;
  beliefLedger?: BeliefLedger | null;
  visibleCards: ReadonlyArray<CoreCardRecord>;
  fallbackGroundedAnswer: string;
  endpointUrl: string;
  modelName?: string;
  apiFormat?: LoopbackApiFormat;
  temperature?: number;
  maxTokens?: number;
  recordModelBeliefs?: boolean;
}): Promise<ProposeAndVerifyWithLoopbackResult> {
  const startedAt = performance.now();
  const modelName = String(params.modelName ?? 'gemma3:4b').trim() || 'gemma3:4b';
  const endpointUrl = String(params.endpointUrl ?? '').trim();
  const { system, prompt } = buildOdinCognitivePrompt(params.packet);

  if (!endpointUrl || !isLoopbackEndpoint(endpointUrl)) {
    const fallbackReason = endpointUrl
      ? 'Blocked non-loopback endpoint URL (Odin air-gap policy permits 127.0.0.1/localhost/::1 only).'
      : 'No local loopback LM URL configured';
    const proposal = emptyProposal(params.fallbackGroundedAnswer);
    return {
      mode: 'offline-fallback',
      modelName,
      rawModelText: '',
      parsedProposal: proposal,
      verification: {
        accepted: false,
        groundingScoreMilli: 1000,
        repairedAnswer: params.fallbackGroundedAnswer,
        acceptedClaims: [],
        rejectedClaims: [],
        acceptedRelations: [],
        rejectedRelations: [],
        tbdHonored: params.packet.openTbdTargets.map((t) => `${t.title}.${t.fieldKey}`),
        followUpQuestions: [],
        diagnostics: [fallbackReason],
      },
      refineryRecords: [],
      fallbackReason,
      latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
    };
  }

  try {
    const rawModelText = await callLoopbackTextModel({
      endpointUrl,
      apiFormat: params.apiFormat ?? 'ollama',
      modelName,
      system,
      prompt,
      jsonSchema: LM_PROPOSAL_JSON_SCHEMA,
      temperature: params.temperature ?? 0.1,
      maxTokens: params.maxTokens ?? 700,
    });

    const parsed = parseLmCognitiveProposal(rawModelText);
    const verification = verifyLmCognitiveProposal({
      proposal: parsed.proposal,
      world: params.world,
      lexicon: params.lexicon,
      beliefLedger: params.beliefLedger,
      observer: params.packet.observer,
      role: params.packet.role,
      visibleCards: params.visibleCards,
      fallbackGroundedAnswer: params.fallbackGroundedAnswer,
    });

    if (params.recordModelBeliefs !== false && params.beliefLedger) {
      for (const accepted of verification.acceptedClaims) {
        params.beliefLedger.recordObservation({
          entity: accepted.resolvedTitle || accepted.claim.subject,
          key: accepted.claim.key,
          value: accepted.claim.value,
          status: FactStatus.PROVISIONAL,
          spanStart: 0,
          spanEnd: 0,
          sourceDoc: `lm-proposal:${modelName}`,
          sourceTier: 'model',
          independentSourceId: `model:${modelName}`,
          confidenceMilli: 320,
        });
      }
    }

    const refineryRecords = buildLmRefineryTrajectories({
      prompt,
      system,
      modelName,
      rawModelText,
      parsedProposal: parsed.proposal,
      verification,
    });

    return {
      mode: 'loopback-verified',
      modelName,
      rawModelText,
      parsedProposal: parsed.proposal,
      verification,
      refineryRecords,
      ...(parsed.parseError ? { fallbackReason: parsed.parseError } : {}),
      latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
    };
  } catch (err) {
    const fallbackReason = err instanceof Error ? err.message : String(err);
    const proposal = emptyProposal(params.fallbackGroundedAnswer);
    return {
      mode: 'offline-fallback',
      modelName,
      rawModelText: '',
      parsedProposal: proposal,
      verification: {
        accepted: false,
        groundingScoreMilli: 1000,
        repairedAnswer: params.fallbackGroundedAnswer,
        acceptedClaims: [],
        rejectedClaims: [],
        acceptedRelations: [],
        rejectedRelations: [],
        tbdHonored: params.packet.openTbdTargets.map((t) => `${t.title}.${t.fieldKey}`),
        followUpQuestions: [],
        diagnostics: [fallbackReason],
      },
      refineryRecords: [],
      fallbackReason,
      latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
    };
  }
}
