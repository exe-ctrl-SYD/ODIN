// @target: /packages/core/src/cognition/cognitiveIdeaSynthesizer.ts [new file] | @lang: typescript | @theory: Neuro-Symbolic Dialectical & Associative Idea Synthesis
// @intent: Pure in-house Odin cognitive synthesis engine that projects Box & Lid Cards, Yggdrasil Synsets, and Whispers into 7 native Epistemic Roles, discovers Convergent Bridges, Dialectical Tensions (antonym clashes), and Epistemic Closures in O(N), computes Binary Space Partitioning (BSP) cognitive tiling layouts, and emits LoreScript v5.0 synthesis scaffolds.

import { compareCodeUnit } from '../kernel/fixedMath';
import { classifyEntitySig, inferSemanticRelationVerb } from '../cards/sigClassifier';
import type { ContainmentAxis, CoreCardRecord, CoreLinkRecord, CoreWhisperRecord } from '../persistence/store';
import {
  normalizeLexicalPos,
  type LexicalPos,
  type LexicalSynsetNode,
  type YggdrasilLexicalGraph,
} from './yggdrasilLexicalGraph';

export type OdinEpistemicRole =
  | 'axiom_concept'
  | 'empirical_claim'
  | 'epistemic_question'
  | 'causal_mechanism'
  | 'dialectical_tension'
  | 'action_plan'
  | 'emergent_thesis';

export const ODIN_EPISTEMIC_ROLE_META: Record<
  OdinEpistemicRole,
  { label: string; shortLabel: string; axis: ContainmentAxis | 'epistemic' | 'semantic'; description: string }
> = {
  axiom_concept: {
    label: 'Axiom & @CONCEPT',
    shortLabel: 'Axiom',
    axis: 'taxonomic',
    description: 'Grounded Yggdrasil taxonomic concept or foundational definition.',
  },
  empirical_claim: {
    label: 'Empirical Claim & Fact',
    shortLabel: 'Claim',
    axis: 'epistemic',
    description: 'Factual assertion, domain observation, or verified state property.',
  },
  epistemic_question: {
    label: 'Epistemic Frontier [TBD]',
    shortLabel: 'Question',
    axis: 'epistemic',
    description: 'Unresolved [TBD] sentinel, template inquiry, or active Huginn whisper.',
  },
  causal_mechanism: {
    label: 'Causal & Compositional Mechanism',
    shortLabel: 'Mechanism',
    axis: 'causal',
    description: 'Dynamic process, event, verb action, or structural part-whole mechanism.',
  },
  dialectical_tension: {
    label: 'Dialectical Tension & Contrast',
    shortLabel: 'Tension',
    axis: 'epistemic',
    description: 'Opposing Yggdrasil antonym polarity or cross-domain conceptual contrast.',
  },
  action_plan: {
    label: 'Norn Thinking Tree & Skill',
    shortLabel: 'Plan',
    axis: 'causal',
    description: 'Executable @TASK, @METHOD, @ACT, or procedural skill node.',
  },
  emergent_thesis: {
    label: 'Emergent Synthesized Thesis',
    shortLabel: 'Thesis',
    axis: 'semantic',
    description: 'Higher-order synthesis card bridging multiple concepts or resolving a dialectical tension.',
  },
};

export interface CognitiveNodeRoleProfile {
  id: string;
  cardNuid?: string;
  synsetId?: string;
  title: string;
  sig: string;
  pos?: LexicalPos;
  epistemicRole: OdinEpistemicRole;
  roleLabel: string;
  tags: string[];
  contextCueTags: string[];
  hypernymId?: string | null;
  meronyms: string[];
  topAffinities: Array<{ sig: string; score: number; directScore: number; antonymPenalty: number }>;
  antonymTensionScore: number;
  opposingTokens: string[];
  degreeCentrality: number;
  tbdCount: number;
  salienceScore: number;
  muninnAnnotation: string;
}

export type CognitiveClusterKind = 'convergent_bridge' | 'dialectical_tension' | 'epistemic_closure';

export interface CognitiveSynthesisCluster {
  clusterId: string;
  kind: CognitiveClusterKind;
  focalNodes: Array<{
    id: string;
    cardNuid?: string;
    synsetId?: string;
    title: string;
    sig: string;
    epistemicRole: OdinEpistemicRole;
  }>;
  dominantSig: string;
  secondarySig?: string;
  sharedAnchors: string[];
  tensionTokens: string[];
  proposedThesisTitle: string;
  proposedThesisSig: string;
  proposedThesisSummary: string;
  proposedThesisTags: string[];
  proposedLoreScript: string;
  proposedEdges: Array<{
    sourceNuid: string;
    targetNuid: string;
    targetTitle: string;
    relationshipType: string;
    axis: ContainmentAxis;
    direction: 'forward' | 'bidirectional';
  }>;
  confidence: number;
  rationale: string;
  wantTraceRef?: string;
}

export interface CognitiveBspTile {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  weight: number;
  depth: number;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function countTbdOccurrencesFast(text: string): number {
  if (!text) return 0;
  const upper = text.toUpperCase();
  let count = 0;
  let idx = 0;
  while (idx < upper.length) {
    const hit = upper.indexOf('[TBD', idx);
    if (hit === -1) break;
    count += 1;
    idx = hit + 4;
  }
  return count;
}

const CODE_CARD_SKIP_FIELDS = new Set<string>([
  'file_path',
  'source_file',
  'symbol_name',
  'symbol_kind',
  'exported',
  'start_line',
  'end_line',
  'span',
  'line_count',
  'signature',
  'calls_preview',
  'qualified_name',
]);

function isCodeStructureCard(card: CoreCardRecord): boolean {
  const sig = String(card.sig || card.type || '').trim().toUpperCase();
  if (sig === 'MOD' || sig === 'TEC') return true;
  return (card.tags ?? []).includes('ast-ear');
}

const CODE_EVIDENCE_STOP = new Set<string>([
  'exported', 'function', 'signature', 'packages', 'export', 'technology', 'module',
  'symbol', 'const', 'class', 'interface', 'enum', 'lines', 'source', 'summary',
  'async', 'return', 'fr' + 'om', 'with', 'that', 'this', 'over', 'into',
]);

function collectCodeEvidenceTokens(card: CoreCardRecord): string[] {
  const chunks: string[] = [];
  const pushField = (key: string): void => {
    const v = card.fields?.[key];
    if (typeof v === 'string' && v.trim()) chunks.push(v);
  };
  pushField('doc_summary');
  pushField('intent');
  pushField('summary');
  if (typeof card.content === 'string') {
    const idx = card.content.indexOf('Summary:');
    if (idx >= 0) chunks.push(card.content.slice(idx + 8));
  }
  const text = chunks.join(' ');
  const out: string[] = [];
  let cur = '';
  const flush = (): void => {
    if (cur.length >= 4) {
      const tok = cur.toLowerCase();
      if (!CODE_EVIDENCE_STOP.has(tok) && !out.includes(tok)) out.push(tok);
    }
    cur = '';
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    const isWord = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
    if (isWord) cur += text[i];
    else flush();
  }
  flush();
  return out;
}

function extractCardProseAndFields(card: CoreCardRecord): { text: string; tbdCount: number } {
  const parts: string[] = [];
  let tbdCount = 0;
  const skipCodeMeta = isCodeStructureCard(card);
  if (typeof card.content === 'string' && card.content.trim()) {
    parts.push(card.content.trim());
    tbdCount += countTbdOccurrencesFast(card.content);
  }
  const fields = card.fields ?? {};
  for (const k of Object.keys(fields)) {
    if (!hasOwn(fields, k)) continue;
    if (skipCodeMeta && CODE_CARD_SKIP_FIELDS.has(k)) continue;
    const v = fields[k];
    if (typeof v === 'string') {
      const clean = v.trim();
      if (!clean) continue;
      if (clean.toUpperCase().includes('[TBD') || clean.toLowerCase() === 'tbd') {
        tbdCount += 1;
      } else if (!k.startsWith('odin_') && k !== 'cpt_concept_id' && k !== 'cpt_synset_id') {
        parts.push(clean);
      }
    } else if (Array.isArray(v) && v.length > 0) {
      parts.push(v.map((x) => String(x ?? '')).join(' '));
    }
  }
  return { text: parts.join(' '), tbdCount };
}

/**
 * Projects a Vault Card (and optional paired Yggdrasil synset) into Odin's 7 native
 * Epistemic Roles using in-house Yggdrasil affinities, antonym penalties, LoreScript blocks,
 * and Huginn topology.
 */
export function analyzeCognitiveNodeRole(input: {
  card?: CoreCardRecord;
  synset?: LexicalSynsetNode;
  lexicon: YggdrasilLexicalGraph;
  links?: readonly CoreLinkRecord[];
  whispers?: readonly CoreWhisperRecord[];
  precomputedDegree?: number;
  precomputedWhisperCount?: number;
}): CognitiveNodeRoleProfile {
  const { card, synset, lexicon } = input;
  const links = input.links ?? [];
  const whispers = input.whispers ?? [];

  const id = card?.nuid ?? synset?.id ?? 'unknown';
  const title = card?.title ?? synset?.lemma ?? id;
  const rawPos =
    synset?.pos ??
    (typeof card?.fields?.cpt_pos === 'string' ? normalizeLexicalPos(card.fields.cpt_pos) : undefined);

  const { text: cardProse, tbdCount: rawTbd } = card
    ? extractCardProseAndFields(card)
    : { text: synset?.gloss ?? '', tbdCount: synset?.status === 'tbd' ? 1 : 0 };
  const combinedBody = `${cardProse} ${synset?.gloss ?? ''}`.trim();

  const activeWhisperCount =
    input.precomputedWhisperCount !== undefined
      ? input.precomputedWhisperCount
      : card
        ? whispers.filter((w) => !w.dismissed && w.targetNuid === card.nuid).length
        : 0;
  const tbdCount = rawTbd + activeWhisperCount;

  const cls = classifyEntitySig({
    title,
    body: combinedBody,
    tags: card?.tags ?? synset?.tags ?? [],
    ...(rawPos ? { pos: rawPos } : {}),
  });
  const curSig = String(card?.sig ?? synset?.sig ?? cls.sig ?? 'CPT').toUpperCase();
  const effectiveSig = curSig !== 'CPT' && curSig !== 'LOR' ? curSig : cls.sig || 'CPT';

  const hypernymId =
    synset?.hypernymId ??
    (typeof card?.fields?.cpt_hypernym === 'string' && card.fields.cpt_hypernym !== 'none'
      ? card.fields.cpt_hypernym
      : null);

  const meronyms =
    synset && synset.meronymPartIds.length > 0
      ? synset.meronymPartIds.map((pid) => lexicon.getSynset(pid)?.lemma ?? pid.replace(/\.(?:[nvrapcdi]|prn)\..*$/, ''))
      : typeof card?.fields?.cpt_meronyms === 'string'
        ? card.fields.cpt_meronyms
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
        : [];

  const derivedTags = lexicon.deriveSemanticTagsForSynset({
    lemma: synset?.lemma ?? title,
    pos: rawPos ?? 'NOUN',
    gloss: combinedBody,
    sig: effectiveSig,
    hypernymId,
    meronymParts: meronyms,
    synonyms: synset?.synonyms ?? [],
    existingTags: [...(card?.tags ?? []), ...(synset?.tags ?? [])],
    existingContextCues: synset?.contextCueTags ?? [],
  });

  const affs = lexicon.scoreTextSigAffinities(`${title} ${combinedBody}`, {
    ...(rawPos ? { posHint: rawPos } : {}),
    includeNeighbors: true,
    titleTokens: [title],
  });

  let maxAntonymPenalty = 0;
  const opposingTokens: string[] = [];
  for (const a of affs.slice(0, 4)) {
    if (a.antonymPenalty > maxAntonymPenalty) {
      maxAntonymPenalty = a.antonymPenalty;
    }
    for (const p of a.antonymPenalties) {
      const label = `${p.token}≠${p.opposes}`;
      if (!opposingTokens.includes(label)) opposingTokens.push(label);
    }
  }

  let degreeCentrality = 0;
  if (input.precomputedDegree !== undefined) {
    degreeCentrality = input.precomputedDegree;
  } else if (card) {
    for (const l of links) {
      if (l.sourceNuid === card.nuid || l.targetNuid === card.nuid) {
        degreeCentrality += 1;
      }
    }
  } else if (synset) {
    degreeCentrality =
      (synset.hypernymId ? 1 : 0) +
      synset.hyponymIds.length +
      synset.meronymPartIds.length +
      synset.holonymIds.length;
  }

  const tagSet = new Set(derivedTags.tags.map((t) => t.toLowerCase()));
  const upperBody = combinedBody.toUpperCase();
  const isSynthesizedThesis =
    curSig === 'THS' ||
    tagSet.has('emergent-thesis') ||
    tagSet.has('synthesized-thesis') ||
    tagSet.has('thesis') ||
    card?.fields?.odin_epistemic_role === 'emergent_thesis';
  const isActionPlan =
    curSig === 'SKL' ||
    curSig === 'TSK' ||
    upperBody.includes('@TASK') ||
    upperBody.includes('@METHOD') ||
    upperBody.includes('@ACT');
  const isQuestion =
    tbdCount > 0 ||
    combinedBody.trim().endsWith('?') ||
    /^(?:what|why|how|where|when|which|who)\b/i.test(combinedBody.trim());
  const isTension =
    maxAntonymPenalty >= 1.2 ||
    tagSet.has('dialectical-tension') ||
    tagSet.has('contradiction') ||
    /\b(?:whereas|conversely|contrasts?\s+with|opposes|contradicts|versus)\b/i.test(combinedBody);
  const isCausalMechanism =
    rawPos === 'VERB' ||
    curSig === 'EVN' ||
    curSig === 'MOD' ||
    (synset?.preconditions && synset.preconditions.length > 0) ||
    (synset?.effects && synset.effects.length > 0) ||
    meronyms.length >= 2 ||
    /\b(?:causes|produces|converts|transforms|triggers|synthesizes|drives|regulates)\b/i.test(combinedBody);
  const isAxiomConcept =
    Boolean(synset) ||
    Boolean(card?.nuid.startsWith('CONCEPT:')) ||
    tagSet.has('concept') ||
    upperBody.includes('@CONCEPT');

  let epistemicRole: OdinEpistemicRole = 'empirical_claim';
  if (isSynthesizedThesis) {
    epistemicRole = 'emergent_thesis';
  } else if (isActionPlan) {
    epistemicRole = 'action_plan';
  } else if (isTension) {
    epistemicRole = 'dialectical_tension';
  } else if (isQuestion && !isAxiomConcept) {
    epistemicRole = 'epistemic_question';
  } else if (isCausalMechanism && !isAxiomConcept) {
    epistemicRole = 'causal_mechanism';
  } else if (isAxiomConcept) {
    epistemicRole = isQuestion && tbdCount >= 2 ? 'epistemic_question' : 'axiom_concept';
  }

  const topAffScore = affs[0]?.score ?? 0;
  const rawSalience =
    1.5 +
    Math.min(8, degreeCentrality * 0.9) +
    Math.min(6, Math.max(0, topAffScore) * 0.35) +
    Math.min(4, maxAntonymPenalty * 1.1) +
    Math.min(4, tbdCount * 0.85) +
    (epistemicRole === 'emergent_thesis' ? 2.5 : 0);
  const salienceScore = Math.max(100, Math.min(1000, Math.round(rawSalience * 40)));

  const roleMeta = ODIN_EPISTEMIC_ROLE_META[epistemicRole];
  const parentLemma = hypernymId ? lexicon.getSynset(hypernymId)?.lemma ?? hypernymId.replace(/\..*$/, '') : '';
  const annotationParts: string[] = [`${effectiveSig} ${roleMeta.shortLabel}`];
  if (parentLemma && parentLemma !== 'entity' && parentLemma !== 'act') {
    annotationParts.push(`is_a:${parentLemma}`);
  }
  if (meronyms.length > 0) {
    annotationParts.push(`parts:${meronyms.slice(0, 3).join(',')}`);
  }
  if (opposingTokens.length > 0) {
    annotationParts.push(`tension:${opposingTokens.slice(0, 2).join(',')}`);
  } else if (affs[0]?.contributors?.length) {
    annotationParts.push(
      `cues:${affs[0].contributors
        .slice(0, 3)
        .map((c) => c.token)
        .join(',')}`,
    );
  }
  if (tbdCount > 0) {
    annotationParts.push(`${tbdCount} [TBD]`);
  }

  return {
    id,
    ...(card ? { cardNuid: card.nuid } : {}),
    ...(synset ? { synsetId: synset.id } : {}),
    title,
    sig: effectiveSig,
    ...(rawPos ? { pos: rawPos } : {}),
    epistemicRole,
    roleLabel: roleMeta.label,
    tags: derivedTags.tags,
    contextCueTags: derivedTags.contextCueTags,
    hypernymId,
    meronyms,
    topAffinities: affs.slice(0, 3).map((a) => ({
      sig: a.sig,
      score: a.score,
      directScore: a.directScore,
      antonymPenalty: a.antonymPenalty,
    })),
    antonymTensionScore: round3(maxAntonymPenalty),
    opposingTokens,
    degreeCentrality,
    tbdCount,
    salienceScore,
    muninnAnnotation: annotationParts.join(' • '),
  };
}

/**
 * Scans active Vault Cards & Yggdrasil Synsets in O(N) using inverted semantic/hypernym/antonym
 * buckets to discover Convergent Bridges, Dialectical Tensions, and Epistemic Closures,
 * emitting executable LoreScript v5.0 synthesis scaffolds.
 */
const SYNTHESIS_EXCLUDED_TAGS = new Set<string>([
  'emergent-thesis',
  'dialectical-bridge',
  'domain-bridge',
  'convergent-bridge',
  'dialectical-tension',
  'epistemic-closure',
  'source-box',
  'odin-task',
  'source-passage',
  'task-synthesis',
  'synthesis',
  'auto-thesis',
]);

const SYNTHESIS_PROPAGATED_TAG_BLOCKLIST = new Set<string>([
  'concept',
  'auto-hypernym',
  'source-box',
  'odin-task',
  'source-passage',
  'task-synthesis',
  'auto-ingested',
  'synthesis',
]);

function isExcludedFromSynthesis(card: CoreCardRecord): boolean {
  if (!card || card.deleted) return true;
  if (card.nuid === 'ODIN-RUNE-ROOT-FE-SYD') return true;
  if (String(card.sig || card.type).toUpperCase() === 'RUNE') return true;
  for (const rawTag of card.tags ?? []) {
    if (SYNTHESIS_EXCLUDED_TAGS.has(String(rawTag).trim().toLowerCase())) {
      return true;
    }
  }
  const fields = card.fields ?? {};
  if (
    fields.odin_epistemic_role === 'emergent_thesis' ||
    fields.odin_container_kind === 'source_box' ||
    Boolean(fields.task_goal) ||
    Boolean(fields.odin_task_goal)
  ) {
    return true;
  }
  const title = String(card.title ?? '').trim();
  if (/^Task:/i.test(title) || /\b(?:Bridge|Synthesis|Dialectic)\b/i.test(title)) {
    return true;
  }
  return false;
}

export function discoverSynthesizableClusters(input: {
  cards: readonly CoreCardRecord[];
  links: readonly CoreLinkRecord[];
  whispers?: readonly CoreWhisperRecord[];
  lexicon: YggdrasilLexicalGraph;
  selectedNuids?: readonly string[];
  maxClusters?: number;
}): CognitiveSynthesisCluster[] {
  const { lexicon } = input;
  const maxClusters = Math.max(1, Math.min(24, input.maxClusters ?? 8));
  const selectedSet =
    input.selectedNuids && input.selectedNuids.length > 0 ? new Set<string>(input.selectedNuids) : null;

  const activeCards = input.cards.filter(
    (c) =>
      c &&
      !c.deleted &&
      c.nuid !== 'ODIN-RUNE-ROOT-FE-SYD' &&
      String(c.sig || c.type).toUpperCase() !== 'RUNE' &&
      (selectedSet ? selectedSet.has(c.nuid) : !isExcludedFromSynthesis(c)),
  );

  // Pre-index degree and active whisper counts in O(E + W) to avoid O(V * E) scans on large vaults
  const degreeByNuid = new Map<string, number>();
  for (const l of input.links) {
    degreeByNuid.set(l.sourceNuid, (degreeByNuid.get(l.sourceNuid) ?? 0) + 1);
    degreeByNuid.set(l.targetNuid, (degreeByNuid.get(l.targetNuid) ?? 0) + 1);
  }
  const whisperCountByNuid = new Map<string, number>();
  for (const w of input.whispers ?? []) {
    if (!w.dismissed && w.targetNuid) {
      whisperCountByNuid.set(w.targetNuid, (whisperCountByNuid.get(w.targetNuid) ?? 0) + 1);
    }
  }

  let candidateCards = activeCards;
  if (!selectedSet && activeCards.length > 120) {
    const scored = activeCards.map((c) => {
      const deg = degreeByNuid.get(c.nuid) ?? 0;
      const wCnt = whisperCountByNuid.get(c.nuid) ?? 0;
      let hasTbd = 0;
      if (c.content && c.content.includes('[TBD')) hasTbd = 1;
      return {
        card: c,
        priority: deg * 3 + hasTbd * 2 + wCnt * 2,
      };
    });
    scored.sort((a, b) => b.priority - a.priority || compareCodeUnit(a.card.nuid, b.card.nuid));
    candidateCards = scored.slice(0, 120).map((s) => s.card);
  }

  // If the vault has fewer than 2 non-root cards, supplement with top domain Yggdrasil synsets
  const profiles: CognitiveNodeRoleProfile[] = [];
  const seenSynIds = new Set<string>();

  for (const card of candidateCards) {
    const synId =
      typeof card.fields?.cpt_synset_id === 'string'
        ? card.fields.cpt_synset_id.trim().toLowerCase()
        : lexicon.lookupSynsetsForWord(card.title)[0]?.id;
    const pairedSyn = synId ? lexicon.getSynset(synId) : undefined;
    if (pairedSyn) seenSynIds.add(pairedSyn.id);
    const profile = analyzeCognitiveNodeRole({
      card,
      synset: pairedSyn,
      lexicon,
      precomputedDegree: degreeByNuid.get(card.nuid) ?? 0,
      precomputedWhisperCount: whisperCountByNuid.get(card.nuid) ?? 0,
    });
    if (isCodeStructureCard(card)) {
      for (const tok of collectCodeEvidenceTokens(card)) {
        if (!profile.contextCueTags.includes(tok)) profile.contextCueTags.push(tok);
        if (!profile.tags.includes(tok)) profile.tags.push(tok);
      }
    }
    profiles.push(profile);
  }

  if (!selectedSet && profiles.length < 6) {
    for (const syn of lexicon.listSynsets()) {
      if (profiles.length >= 16) break;
      if (seenSynIds.has(syn.id)) continue;
      if (syn.status === 'tbd' || syn.tags.includes('auto-hypernym') || syn.id.endsWith('.part')) continue;
      if (syn.pos !== 'NOUN' && syn.pos !== 'VERB' && syn.pos !== 'ADJ') continue;
      if (syn.sig === 'CPT') continue;
      seenSynIds.add(syn.id);
      profiles.push(
        analyzeCognitiveNodeRole({
          synset: syn,
          lexicon,
          links: input.links,
          whispers: input.whispers,
        }),
      );
    }
  }

  if (profiles.length < 2) return [];

  const existingEdgeSet = new Set<string>();
  for (const l of input.links) {
    existingEdgeSet.add(`${l.sourceNuid}::${l.targetNuid}`);
    existingEdgeSet.add(`${l.targetNuid}::${l.sourceNuid}`);
  }

  const clusters: CognitiveSynthesisCluster[] = [];
  const seenPairs = new Set<string>();
  const BOILERPLATE_SYNTHESIS_TAGS = new Set<string>([
    'self-vault-auto',
    'odin-doc',
    'passage',
    'ast-ear',
    'source-section',
    'source-box',
    'odin-task',
    'cold-storage',
    'auto-hypernym',
    'exported',
    'function',
    'signature',
    'packages',
    'export',
    'technology',
    'module',
    'symbol',
    'const',
    'class',
    'interface',
    'enum',
    'lines',
  ]);

  const buildClusterBetween = (
    a: CognitiveNodeRoleProfile,
    b: CognitiveNodeRoleProfile,
    forcedKind?: CognitiveClusterKind,
  ): CognitiveSynthesisCluster | null => {
    if (a.id === b.id) return null;
    const pairKey = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
    if (seenPairs.has(pairKey)) return null;

    const aCues = new Set<string>([...a.tags, ...a.contextCueTags, ...a.meronyms].map((x) => x.toLowerCase()));
    const bCues = new Set<string>([...b.tags, ...b.contextCueTags, ...b.meronyms].map((x) => x.toLowerCase()));
    const sharedAnchors: string[] = [];
    for (const tok of aCues) {
      if (tok.length >= 3 && !tok.startsWith('part:') && !BOILERPLATE_SYNTHESIS_TAGS.has(tok) && bCues.has(tok)) {
        sharedAnchors.push(tok);
      }
    }
    if (
      a.hypernymId &&
      a.hypernymId === b.hypernymId &&
      a.hypernymId !== 'entity.n.01' &&
      a.hypernymId !== 'act.v.01'
    ) {
      const hLemma = lexicon.getSynset(a.hypernymId)?.lemma ?? a.hypernymId.replace(/\..*$/, '');
      if (hLemma && !sharedAnchors.includes(hLemma)) sharedAnchors.unshift(hLemma);
    }

    // Check direct antonym tension between A and B tokens
    const tensionTokens: string[] = [];
    for (const tokA of aCues) {
      const cleanA = tokA.replace(/^part:/, '');
      for (const ant of lexicon.getAntonyms(cleanA)) {
        if (bCues.has(ant) || b.title.toLowerCase() === ant) {
          const pairLabel = `${cleanA}↔${ant}`;
          if (!tensionTokens.includes(pairLabel)) tensionTokens.push(pairLabel);
        }
      }
    }
    for (const op of [...a.opposingTokens, ...b.opposingTokens]) {
      if (!tensionTokens.includes(op)) tensionTokens.push(op);
    }

    const sameSig = a.sig === b.sig && a.sig !== 'CPT';
    const codePair = a.sig === 'MOD' || a.sig === 'TEC' || b.sig === 'MOD' || b.sig === 'TEC';
    const hasEdge =
      Boolean(a.cardNuid && b.cardNuid && existingEdgeSet.has(`${a.cardNuid}::${b.cardNuid}`));

    let kind: CognitiveClusterKind | null = forcedKind ?? null;
    if (!kind) {
      if (tensionTokens.length > 0 && (sameSig || sharedAnchors.length > 0 || selectedSet)) {
        kind = 'dialectical_tension';
      } else if ((a.tbdCount > 0 || b.tbdCount > 0) && (sameSig || sharedAnchors.length > 0 || selectedSet)) {
        kind = 'epistemic_closure';
      } else if (
        (!hasEdge || selectedSet) &&
        (sharedAnchors.length >= 1 || (!codePair && sameSig) || (selectedSet && !codePair) || (selectedSet && sharedAnchors.length >= 1))
      ) {
        kind = 'convergent_bridge';
      }
    }
    if (!kind) return null;

    seenPairs.add(pairKey);
    const dominantSig = a.sig !== 'CPT' ? a.sig : b.sig !== 'CPT' ? b.sig : 'CPT';
    const secondarySig = b.sig !== dominantSig && b.sig !== 'CPT' ? b.sig : undefined;
    const anchorStr = sharedAnchors.slice(0, 3).join(', ') || dominantSig.toLowerCase();

    const proposedThesisTitle =
      kind === 'dialectical_tension'
        ? `${a.title} vs ${b.title} Dialectic`
        : kind === 'epistemic_closure'
          ? `${a.title} & ${b.title} Synthesis`
          : `${a.title}–${b.title} Bridge`;

    const relVerb =
      kind === 'dialectical_tension'
        ? 'contrasts_with'
        : inferSemanticRelationVerb(a.sig, b.sig, `${a.title} ${b.title} ${anchorStr}`);
    const relAxis: ContainmentAxis =
      kind === 'dialectical_tension'
        ? 'scope'
        : sameSig && a.hypernymId === b.hypernymId
          ? 'taxonomic'
          : 'associative';

    const proposedThesisSummary =
      kind === 'dialectical_tension'
        ? `Dialectical synthesis bridging ${a.title} (${a.sig}) and ${b.title} (${b.sig}) across opposing polarity (${tensionTokens.slice(0, 2).join(', ') || 'domain contrast'}) within ${anchorStr}.`
        : kind === 'epistemic_closure'
          ? `Epistemic closure uniting ${a.title} (${a.sig}) and ${b.title} (${b.sig}) through shared ${anchorStr} structure to resolve open [TBD] inquiry.`
          : `Convergent cognitive bridge connecting ${a.title} (${a.sig}) and ${b.title} (${b.sig}) via shared ${anchorStr} lineage and empirical affinity.`;

    const mergedTags = Array.from(
      new Set<string>([
        'emergent-thesis',
        kind.replace(/_/g, '-'),
        dominantSig.toLowerCase(),
        ...sharedAnchors.slice(0, 4),
        ...a.tags.slice(0, 3),
        ...b.tags.slice(0, 3),
      ]),
    )
      .filter((t) => t && !SYNTHESIS_PROPAGATED_TAG_BLOCKLIST.has(String(t).trim().toLowerCase()))
      .slice(0, 10);

    const thesisConceptSlug = `${a.title}_${b.title}`
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);

    const loreLines = [
      `@CONCEPT:${thesisConceptSlug || 'emergent_thesis'} {`,
      `  pos: noun,`,
      `  sig: ${dominantSig},`,
      `  hypernym: ${sharedAnchors[0] || 'concept'},`,
      `  gloss: ${JSON.stringify(proposedThesisSummary)}`,
      `}`,
      `[[${proposedThesisTitle}]] >>epistemic:synthesizes>> [[${a.title}]]`,
      `[[${proposedThesisTitle}]] >>epistemic:synthesizes>> [[${b.title}]]`,
      `[[${a.title}]] >>${relAxis}:${relVerb}>> [[${b.title}]]`,
    ];

    const proposedEdges: CognitiveSynthesisCluster['proposedEdges'] = [];
    if (a.cardNuid && b.cardNuid && !hasEdge) {
      proposedEdges.push({
        sourceNuid: a.cardNuid,
        targetNuid: b.cardNuid,
        targetTitle: b.title,
        relationshipType: relVerb,
        axis: relAxis,
        direction: kind === 'dialectical_tension' ? 'bidirectional' : 'forward',
      });
    }

    const baseConf =
      kind === 'dialectical_tension'
        ? 0.89
        : sharedAnchors.length >= 2
          ? 0.91
          : sameSig
            ? 0.86
            : 0.82;

    return {
      clusterId: `synth:${kind}:${a.id}:${b.id}`,
      kind,
      focalNodes: [
        {
          id: a.id,
          ...(a.cardNuid ? { cardNuid: a.cardNuid } : {}),
          ...(a.synsetId ? { synsetId: a.synsetId } : {}),
          title: a.title,
          sig: a.sig,
          epistemicRole: a.epistemicRole,
        },
        {
          id: b.id,
          ...(b.cardNuid ? { cardNuid: b.cardNuid } : {}),
          ...(b.synsetId ? { synsetId: b.synsetId } : {}),
          title: b.title,
          sig: b.sig,
          epistemicRole: b.epistemicRole,
        },
      ],
      dominantSig,
      ...(secondarySig ? { secondarySig } : {}),
      sharedAnchors: sharedAnchors.slice(0, 6),
      tensionTokens: tensionTokens.slice(0, 4),
      proposedThesisTitle,
      proposedThesisSig: dominantSig,
      proposedThesisSummary,
      proposedThesisTags: mergedTags,
      proposedLoreScript: loreLines.join('\n'),
      proposedEdges,
      confidence: round3(Math.min(0.96, baseConf + Math.min(0.06, sharedAnchors.length * 0.02))),
      rationale:
        kind === 'dialectical_tension'
          ? `Detected antonym/polarity tension (${tensionTokens.slice(0, 2).join(', ')}) between ${a.title} and ${b.title}.`
          : `Detected ${sharedAnchors.length} shared semantic anchor(s) (${anchorStr}) across ${a.title} and ${b.title}.`,
      wantTraceRef: `synth:${kind}:${a.id}:${b.id}`,
    };
  };

  // If the user explicitly selected 2+ nodes, synthesize across the selected set first
  if (selectedSet && profiles.length >= 2) {
    for (let i = 0; i < profiles.length && clusters.length < maxClusters; i += 1) {
      for (let j = i + 1; j < profiles.length && clusters.length < maxClusters; j += 1) {
        const c = buildClusterBetween(profiles[i], profiles[j], undefined);
        if (c) clusters.push(c);
      }
    }
    return clusters;
  }

  // O(N) bucket indexing by SIG, hypernym, and top semantic tags
  const buckets = Object.create(null) as Record<string, CognitiveNodeRoleProfile[]>;
  const addToBucket = (key: string, p: CognitiveNodeRoleProfile) => {
    if (!key) return;
    if (!hasOwn(buckets, key)) buckets[key] = [];
    if (buckets[key].length < 10 && !buckets[key].some((x) => x.id === p.id)) {
      buckets[key].push(p);
    }
  };

  for (const p of profiles) {
    if (p.sig && p.sig !== 'CPT') addToBucket(`sig:${p.sig}`, p);
    if (p.hypernymId && p.hypernymId !== 'entity.n.01' && p.hypernymId !== 'act.v.01') {
      addToBucket(`hyp:${p.hypernymId}`, p);
    }
    for (const t of p.tags.slice(0, 5)) {
      if (t.length >= 4 && t !== 'concept' && t !== 'noun' && t !== 'verb') {
        addToBucket(`tag:${t}`, p);
      }
    }
  }

  for (const bKey of Object.keys(buckets)) {
    if (clusters.length >= maxClusters) break;
    const group = buckets[bKey];
    for (let i = 0; i < group.length && clusters.length < maxClusters; i += 1) {
      for (let j = i + 1; j < group.length && clusters.length < maxClusters; j += 1) {
        const c = buildClusterBetween(group[i], group[j]);
        if (c) clusters.push(c);
      }
    }
  }

  // Fallback pairwise check on top-salience nodes if buckets had < 2 items
  if (clusters.length === 0 && profiles.length >= 2) {
    const sorted = [...profiles].sort((a, b) => b.salienceScore - a.salienceScore);
    for (let i = 0; i < Math.min(6, sorted.length) && clusters.length < maxClusters; i += 1) {
      for (let j = i + 1; j < Math.min(6, sorted.length) && clusters.length < maxClusters; j += 1) {
        const c = buildClusterBetween(sorted[i], sorted[j], 'convergent_bridge');
        if (c) clusters.push(c);
      }
    }
  }

  clusters.sort((a, b) => b.confidence - a.confidence);
  return clusters.slice(0, maxClusters);
}

/**
 * Computes a deterministic Binary Space Partitioning (BSP) spatial tiling layout
 * sized by each cognitive node's salience weight.
 */
export function computeCognitiveBspTiling(
  items: ReadonlyArray<{ id: string; weight: number }>,
  width = 1000,
  height = 640,
): CognitiveBspTile[] {
  if (items.length === 0) return [];
  const clean = items.map((it) => ({
    id: it.id,
    weight: Math.max(0.5, Number.isFinite(it.weight) ? it.weight : 1),
  }));
  clean.sort((a, b) => b.weight - a.weight || compareCodeUnit(a.id, b.id));

  const out: CognitiveBspTile[] = [];

  const subdivide = (
    slice: Array<{ id: string; weight: number }>,
    x: number,
    y: number,
    w: number,
    h: number,
    depth: number,
  ): void => {
    if (slice.length === 0) return;
    if (slice.length === 1) {
      out.push({
        id: slice[0].id,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        w: Math.max(12, Math.round(w * 10) / 10),
        h: Math.max(12, Math.round(h * 10) / 10),
        weight: round3(slice[0].weight),
        depth,
      });
      return;
    }

    let total = 0;
    for (const s of slice) total += s.weight;
    const half = total / 2;
    let acc = 0;
    let splitIdx = 1;
    for (let i = 0; i < slice.length - 1; i += 1) {
      acc += slice[i].weight;
      splitIdx = i + 1;
      if (acc >= half) break;
    }
    const left = slice.slice(0, splitIdx);
    const right = slice.slice(splitIdx);
    let leftSum = 0;
    for (const s of left) leftSum += s.weight;
    const ratio = total > 0 ? Math.max(0.22, Math.min(0.78, leftSum / total)) : 0.5;

    if (w >= h) {
      const wLeft = w * ratio;
      subdivide(left, x, y, wLeft, h, depth + 1);
      subdivide(right, x + wLeft, y, w - wLeft, h, depth + 1);
    } else {
      const hTop = h * ratio;
      subdivide(left, x, y, w, hTop, depth + 1);
      subdivide(right, x, y + hTop, w, h - hTop, depth + 1);
    }
  };

  subdivide(clean, 0, 0, Math.max(100, width), Math.max(100, height), 0);
  return out;
}
