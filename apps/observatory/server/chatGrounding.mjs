// @target: /apps/observatory/server/chatGrounding.mjs | @lang: javascript
// @intent: Offline deterministic chat grounding, direct teach parsing, telemetry summary, and askOfflineGrounded.
import {
  compareCodeUnit,
  createPantheonOrganFireCounts,
  defaultRootSynsetForPos,
  formatConceptId,
  getDefaultYggdrasilLexicon,
  isColdStorageCard,
  normalizeLexicalPos,
  resolvePantheonOrganToggles,
} from '../../../packages/core/dist/index.js';
import {
  analyzeLargeProseInChunks,
  analyzeProseWithTextacy,
  resolvePronounCoreferences,
  segmentProseSentences,
  synthesizeMultiSentenceResponse,
  tagSentencePOS,
} from '../../../packages/linguistics/dist/index.js';
import { stripContractionsForScan } from '../chatLoop.mjs';
import { ROOT_ANCHOR_NUID } from './httpUtils.mjs';
import {
  rt,
  semanticIndex,
} from './runtimeState.mjs';
import {
  CHAT_STOPWORDS,
  collectCardBeliefSummary,
  findCardByRef,
  getFocalNuid,
  getSessionCore,
  parseListInput,
  reindexWorldSemantics,
} from './vaultSession.mjs';
export function parseDirectTeachCommand(message) {
  const raw = String(message ?? '').trim();
  if (!/^teach\s+/i.test(raw) || /^teach\s+yourself\b/i.test(raw)) return null;

  const segments = raw.split(/\s*;\s*/).map((s) => s.trim()).filter(Boolean);
  const head = segments[0] ?? '';
  let meronymParts = [];
  let synonyms = [];
  let extraHypernym = '';
  let extraSig = '';
  let extraPos = '';

  for (const seg of segments.slice(1)) {
    const kv = /^([a-z_ ]+?)\s*:\s*(.+)$/i.exec(seg);
    if (!kv) continue;
    const k = kv[1].trim().toLowerCase();
    const v = kv[2].trim();
    if (k === 'parts' || k === 'meronyms') meronymParts = parseListInput(v);
    else if (k === 'synonyms') synonyms = parseListInput(v);
    else if (k === 'is_a' || k === 'hypernym') extraHypernym = v;
    else if (k === 'sig') extraSig = v.toUpperCase();
    else if (k === 'pos') extraPos = v.toUpperCase();
  }

  let match = /^teach\s+([A-Za-z][A-Za-z0-9_-]{1,32})(?:\s*\((noun|pron|verb|adj|adv|prep|adp|conj|det|intj)\)|\s+(noun|pron|verb|adj|adv|prep|adp|conj|det|intj))?(?:\s+sig:([A-Za-z]{3,4}))?\s+(?:is\s+an?|as)\s+([A-Za-z][A-Za-z0-9_.-]{1,32})\s*(?::|-|that)\s*(.+)$/i.exec(head);
  let lemma = '';
  let posRaw = '';
  let sigRaw = '';
  let hypernym = '';
  let gloss = '';

  if (match) {
    lemma = match[1].trim().toLowerCase();
    posRaw = (match[2] || match[3] || extraPos || 'NOUN').toUpperCase();
    sigRaw = (match[4] || extraSig || '').toUpperCase();
    hypernym = (extraHypernym || match[5] || '').trim().toLowerCase();
    gloss = match[6].trim();
  } else {
    match = /^teach\s+([A-Za-z][A-Za-z0-9_-]{1,32})(?:\s*\((noun|pron|verb|adj|adv|prep|adp|conj|det|intj)\)|\s+(noun|pron|verb|adj|adv|prep|adp|conj|det|intj))?(?:\s+sig:([A-Za-z]{3,4}))?\s*:\s*(.+)$/i.exec(head);
    if (!match) return null;
    lemma = match[1].trim().toLowerCase();
    posRaw = (match[2] || match[3] || extraPos || 'NOUN').toUpperCase();
    sigRaw = (match[4] || extraSig || '').toUpperCase();
    hypernym = extraHypernym.trim().toLowerCase();
    gloss = match[5].trim();
  }

  if (!lemma || !gloss || gloss.length < 3) return null;
  const pos = normalizeLexicalPos(posRaw) ?? 'NOUN';
  const defaultHyp = defaultRootSynsetForPos(pos).split('.')[0] || 'entity';
  return {
    lemma,
    pos,
    hypernym: hypernym || defaultHyp,
    sig: sigRaw || undefined,
    gloss,
    meronymParts,
    synonyms,
  };
}

export function collectChatOdinTelemetry({
  message,
  world,
  observer,
  role,
  focalNuid,
  loreContext,
}) {
  const lexicon = getDefaultYggdrasilLexicon();
  const cleanMsg = String(message ?? '').trim();
  const sentences = segmentProseSentences(cleanMsg).slice(0, 6);
  const posTags = [];
  const seenPos = new Set();

  for (const sent of sentences) {
    for (const tok of tagSentencePOS(sent)) {
      const k = `${tok.lower}:${tok.pos}`;
      if (seenPos.has(k) || posTags.length >= 30) continue;
      seenPos.add(k);
      const prof = lexicon.lookupWordProfile(tok.lower, { contextText: sent });
      posTags.push({
        text: tok.text,
        lemma: prof?.lemma ?? tok.lemma,
        pos: tok.pos,
        fromYggdrasil: Boolean(prof),
      });
    }
  }

  const corefMap = resolvePronounCoreferences(sentences);
  const coreferences = [];
  for (const [sentenceIndex, resolvedEntity] of corefMap.entries()) {
    coreferences.push({
      sentenceIndex,
      sentencePreview: (sentences[sentenceIndex] ?? '').slice(0, 90),
      resolvedEntity,
    });
  }

  const analysis =
    cleanMsg.length > 24000 ? analyzeLargeProseInChunks(cleanMsg) : analyzeProseWithTextacy(cleanMsg);
  const detectedEntities = (analysis.entities ?? []).slice(0, 8).map((e) => ({
    name: e.name,
    sig: e.sig,
    category: e.category,
  }));
  const svoTriples = (analysis.svoTriples ?? []).slice(0, 6).map((t) => ({
    subject: t.subject,
    predicate: t.predicate,
    object: t.object,
  }));

  const rawTokens = Array.from(
    new Set(
      stripContractionsForScan(cleanMsg)
        .toLowerCase()
        .replace(/@[a-z_]+(?::[a-z0-9_.-]+)?/gi, ' ')
        .split(/[^a-z0-9_]+/)
        .filter((t) => t.length >= 3 && !CHAT_STOPWORDS.has(t) && !/(.)\1{2,}/.test(t)),
    ),
  ).slice(0, 16);

  const yggdrasilHits = [];
  const seenSynIds = new Set();
  const lexicalGaps = [];
  for (const tok of rawTokens) {
    const prof = lexicon.lookupWordProfile(tok, { contextText: cleanMsg });
    if (prof) {
      if (!seenSynIds.has(prof.synsetId) && yggdrasilHits.length < 8) {
        seenSynIds.add(prof.synsetId);
        yggdrasilHits.push({
          lemma: prof.lemma,
          synsetId: prof.synsetId,
          conceptId: formatConceptId(prof.lemma, 1),
          pos: prof.pos,
          sig: prof.sig,
          hypernym: prof.hypernym ?? 'entity',
          gloss: prof.gloss,
          meronyms: prof.meronyms.slice(0, 6),
        });
      }
    } else if (!findCardByRef(world, tok)) {
      const gap = lexicon.detectLexicalKnowledgeGap(tok);
      if (gap && lexicalGaps.length < 6) lexicalGaps.push(tok);
    }
  }

  const actingForCreator = role === 'creator';
  const focalCard =
    focalNuid && world.cards.has(focalNuid)
      ? rt.state.engine.queries.card.get({ nuid: focalNuid, observer, role, actingForCreator })
      : null;
  const multiSynth = cleanMsg
    ? synthesizeMultiSentenceResponse({
      promptText: cleanMsg,
      loreContextText: loreContext || undefined,
      focalTitle: focalCard?.title,
      maxSentences: 4,
    })
    : { text: '', sentences: [], grammarSymbolsUsed: [] };

  return {
    sentences,
    posTags,
    posDistribution: analysis.posDistribution,
    lexicalCoverage: analysis.lexicalCoverage,
    taxonomicAssertions: analysis.taxonomicAssertions,
    coreferences,
    detectedEntities,
    svoTriples,
    yggdrasilHits,
    lexicalGaps,
    tracerySynthesis: {
      text: multiSynth.text,
      sentences: multiSynth.sentences,
      scoredSentence: multiSynth.scoredSentence,
      grammarSymbolsUsed: multiSynth.grammarSymbolsUsed,
    },
  };
}

export function buildOfflineGroundedReply({
  message,
  world,
  observer,
  role,
  focalNuid,
  semanticHits,
  interceptedQueries,
  loreScriptResult,
  learnedConcept,
  directTaught,
  manualTeachPrompt,
  loreContext,
  odinTelemetry,
  abstained = false,
}) {
  if (abstained) {
    const cleanPrompt = String(message ?? '').trim().slice(0, 120);
    return `I don't have grounded evidence in this vault to answer "${cleanPrompt}". [TBD] Insufficient grounded evidence in canon; abstaining rather than guessing from unrelated cards.`;
  }
  const sections = [];
  const lexicon = getDefaultYggdrasilLexicon();
  const telemetry =
    odinTelemetry ??
    collectChatOdinTelemetry({ message, world, observer, role, focalNuid, loreContext });

  if (directTaught) {
    const partsTxt = directTaught.meronyms?.length ? ` | parts: ${directTaught.meronyms.join(', ')}` : '';
    sections.push(
      `Direct Teaching Committed to Yggdrasil:\n` +
      `- ${directTaught.conceptId} (${directTaught.pos} • ${directTaught.sig} • is_a: ${directTaught.hypernymId ?? 'entity'})${partsTxt}\n` +
      `  Gloss: ${directTaught.gloss}` +
      (directTaught.cardNuid ? `\n  Vault Card: ${directTaught.cardNuid}` : ''),
    );
  }

  if (manualTeachPrompt) {
    sections.push(
      `Odin Direct Notice: "${manualTeachPrompt.term}" is not yet in Yggdrasil. Fill the inline Teach Word drawer below (zero LM needed) or type: teach ${manualTeachPrompt.term} is a <category>: <definition>`,
    );
  }

  if (loreScriptResult) {
    const lsBits = [];
    if (loreScriptResult.conceptsCommitted?.length) {
      lsBits.push(`Committed concepts: ${loreScriptResult.conceptsCommitted.join(', ')}`);
    }
    if (loreScriptResult.persistedEdges > 0 || loreScriptResult.edgesAdded > 0) {
      lsBits.push(`Persisted edges: ${loreScriptResult.persistedEdges ?? loreScriptResult.edgesAdded}`);
    }
    if (loreScriptResult.htnPlanSteps?.length) {
      lsBits.push(`Thinking Tree steps: ${loreScriptResult.htnPlanSteps.join(' -> ')}`);
    }
    if (loreScriptResult.forkOutcomes?.length) {
      lsBits.push(`Valkyrie forks: ${loreScriptResult.forkOutcomes.map((f) => `${f.forkId}=${f.verdict}`).join(', ')}`);
    }
    if (loreScriptResult.recallMatches?.length) {
      for (const rm of loreScriptResult.recallMatches) {
        const hitStr = rm.hits.map((h) => `${h.title} (${h.scoreMilli}/1000)`).join(', ') || 'no matches';
        lsBits.push(`@QUERY:recall("${rm.queryText}") -> ${hitStr}`);
      }
    }
    sections.push(`LoreScript v${loreScriptResult.version} executed:\n- ${lsBits.join('\n- ') || 'Compiled cleanly.'}`);
  }

  if (interceptedQueries.length > 0) {
    const qLines = interceptedQueries.map((q) => {
      if (q.error) return `- ${q.directive}: ${q.error}`;
      if (q.result?.blocked) return `- ${q.directive}: Blocked by Huginn/Heimdall for observer "${observer}"`;
      const fCount = Object.keys(q.result?.facts ?? {}).length;
      return `- ${q.directive} -> "${q.result.title}" [${q.result.boundary}, ${fCount} visible facts, ${q.result.tbdCount} TBD]`;
    });
    sections.push(`Huginn Query Results:\n${qLines.join('\n')}`);
  }

  if (learnedConcept) {
    sections.push(
      `Yggdrasil Self-Teaching ("${learnedConcept.term}"): status=${learnedConcept.status}` +
      (learnedConcept.hypernym ? ` | is_a: ${learnedConcept.hypernym}` : '') +
      (learnedConcept.definition ? ` | definition: ${learnedConcept.definition}` : '') +
      (learnedConcept.errorReason ? ` (${learnedConcept.errorReason})` : ''),
    );
  }

  const matchedSynsets = telemetry.yggdrasilHits.slice(0, 4).map(
    (s) =>
      `- ${s.conceptId} (${s.pos} • ${s.sig}): ${s.gloss}` +
      (s.hypernym ? ` | is_a: ${s.hypernym}` : '') +
      (s.meronyms.length > 0 ? ` | parts: ${s.meronyms.join(', ')}` : ''),
  );
  const lexicalGaps = telemetry.lexicalGaps;

  if (matchedSynsets.length > 0) {
    sections.push(`Yggdrasil Lexicon Grounding:\n${matchedSynsets.join('\n')}`);
  }

  // Surface top matching visible cards in the vault
  const isGapQuery = /\b(?:tbd|unresolved|epistemic\s+gap|gaps?|merge[\s_-]?candidates?)\b/i.test(String(message ?? ''));
  const topCardNuids = [];
  for (const hit of semanticHits ?? []) {
    if (!topCardNuids.includes(hit.nuid)) topCardNuids.push(hit.nuid);
  }
  if (
    focalNuid &&
    !topCardNuids.includes(focalNuid) &&
    (topCardNuids.length === 0 || focalNuid !== ROOT_ANCHOR_NUID)
  ) {
    topCardNuids.unshift(focalNuid);
  }

  const gapTbdCards = [];
  const gapMergeCards = [];
  let provisionalCount = 0;
  const actingForCreator = role === 'creator';
  if (isGapQuery) {
    for (const rawCard of world.cards.values()) {
      if (rawCard.nuid === ROOT_ANCHOR_NUID || rawCard.deleted || isColdStorageCard(rawCard)) continue;
      const visible = rt.state.engine.queries.card.get({ nuid: rawCard.nuid, observer, role, actingForCreator });
      if (!visible) continue;
      const fields = visible.fields ?? {};
      if (fields.status === 'provisional') provisionalCount += 1;
      const hasTbd =
        fields.status === 'tbd' ||
        String(visible.content ?? '').includes('[TBD]') ||
        Object.values(fields).some((val) => String(val ?? '').includes('[TBD]'));
      const hasMerge = Boolean(String(fields.merge_candidates ?? '').trim());
      if (hasTbd) gapTbdCards.push(visible);
      if (hasMerge) gapMergeCards.push(visible);
    }
    gapMergeCards.sort((a, b) => {
      const aMulti = String(a.fields?.source_docs ?? '').includes('|') ? 1 : 0;
      const bMulti = String(b.fields?.source_docs ?? '').includes('|') ? 1 : 0;
      if (aMulti !== bMulti) return bMulti - aMulti;
      return compareCodeUnit(String(a.title ?? ''), String(b.title ?? ''));
    });
    const prioritizedGapNuids = Array.from(new Set([
      ...gapTbdCards.map((c) => c.nuid),
      ...gapMergeCards.map((c) => c.nuid),
    ]));
    for (const gapNuid of prioritizedGapNuids.slice(0, 6).reverse()) {
      const idx = topCardNuids.indexOf(gapNuid);
      if (idx >= 0) topCardNuids.splice(idx, 1);
      topCardNuids.unshift(gapNuid);
    }
  }

  const cardSummaries = [];
  for (const nuid of topCardNuids.slice(0, 6)) {
    const visible = rt.state.engine.queries.card.get({ nuid, observer, role, actingForCreator });
    if (!visible) continue;
    const sourcesRaw = String(visible.fields?.source_docs ?? visible.fields?.source_doc ?? '').trim();
    const mergeCands = String(visible.fields?.merge_candidates ?? '').trim();
    const visibleLinks = [];
    const seenLinks = new Set();
    let totalLinkCount = 0;
    for (const link of world.links) {
      if (link.sourceNuid !== visible.nuid && link.targetNuid !== visible.nuid) continue;
      if (link.isSecret && !actingForCreator) continue;
      totalLinkCount += 1;
      if (visibleLinks.length >= 5) continue;
      const otherNuid = link.sourceNuid === visible.nuid ? link.targetNuid : link.sourceNuid;
      const otherVisible = rt.state.engine.queries.card.get({ nuid: otherNuid, observer, role, actingForCreator });
      if (!otherVisible) continue;
      const srcTitle = link.sourceNuid === visible.nuid ? visible.title : otherVisible.title;
      const tgtTitle = link.targetNuid === visible.nuid ? visible.title : otherVisible.title;
      const rel = String(link.relationshipType ?? 'related_to');
      const arrow = link.direction === 'bidirectional' || link.isBidirectional ? `<<${rel}>>` : `>>${rel}>>`;
      const edgeText = `[[${srcTitle}]] ${arrow} [[${tgtTitle}]]`;
      if (!seenLinks.has(edgeText)) {
        seenLinks.add(edgeText);
        visibleLinks.push(edgeText);
      }
    }
    const factEntries = Object.entries(visible.fields ?? {})
      .filter(([k]) => !['source_doc', 'source_docs', 'merge_candidates', 'ingest_status', 'ingest_batch'].includes(k))
      .slice(0, 6)
      .map(([k, v]) => `${k}=${String(v)}`);
    const hitScore = semanticHits?.find((h) => h.nuid === visible.nuid)?.scoreMilli;
    const trustInfo = collectCardBeliefSummary(visible);
    cardSummaries.push(
      `- ${visible.title} (${visible.nuid} • ${visible.sig}${hitScore !== undefined ? ` • recall=${hitScore}/1000` : ''}${trustInfo?.trustTag ? ` • trust=${trustInfo.trustTag}` : ''}${sourcesRaw ? ` • sources=${sourcesRaw}` : ''}, ${totalLinkCount} links)` +
      (visible.content ? `\n  ${String(visible.content).slice(0, 360)}` : '') +
      (visibleLinks.length > 0 ? `\n  Links: ${visibleLinks.join('; ')}` : '') +
      (mergeCands ? `\n  Merge candidates: ${mergeCands}` : '') +
      (factEntries.length > 0 ? `\n  Facts: ${factEntries.join('; ')}` : ''),
    );
  }

  const hasGroundedGapAnswer = isGapQuery && (gapTbdCards.length > 0 || gapMergeCards.length > 0 || world.cards.size > 1);
  if (isGapQuery) {
    sections.unshift(
      `Epistemic Gaps & Sleep-Cycle Candidates (${observer}): ${gapTbdCards.length} unresolved [TBD] card(s), ${gapMergeCards.length} card(s) with merge_candidates, ${provisionalCount} provisional card(s).`,
    );
  }
  const nonRootHits = (semanticHits ?? []).filter((h) => h.nuid !== ROOT_ANCHOR_NUID);
  const topHitScore = nonRootHits[0]?.scoreMilli ?? 0;
  if (cardSummaries.length > 0) {
    sections.unshift(`Vault Knowledge (${observer}):\n${cardSummaries.join('\n')}`);
  }
  if (!hasGroundedGapAnswer && (nonRootHits.length === 0 || topHitScore < 160)) {
    sections.push(
      '[TBD] Insufficient grounded evidence in vault for this query; abstaining rather than fabricating facts.',
    );
  }

  if (lexicalGaps.length > 0 && sections.length < 3) {
    sections.push(
      `Unknown Terms Detected (${lexicalGaps.slice(0, 4).join(', ')}): Click "+ Teach" below, type "teach <word> is a <category>: <definition>", or switch to Odin + AI.`,
    );
  }

  const hasMultiSentence = /[.!?]\s+\S/.test(String(message ?? '').trim());
  if (!loreScriptResult && !directTaught && (hasMultiSentence || matchedSynsets.length > 0 || Boolean(loreContext))) {
    const synthText = telemetry.tracerySynthesis?.text;
    if (synthText) {
      const entityList = (telemetry.detectedEntities ?? [])
        .slice(0, 5)
        .map((e) => `${e.name} [${e.sig}]`)
        .join(', ');
      const synthBlock =
        `Synthesized Understanding (Yggdrasil + Textacy + Tracery):\n${synthText}` +
        (entityList ? `\nDetected Entities: ${entityList}` : '');
      if (learnedConcept || manualTeachPrompt || cardSummaries.length > 0) {
        sections.push(synthBlock);
      } else {
        sections.unshift(synthBlock);
      }
    }
  }

  if (sections.length === 0) {
    return `Vault has ${world.cards.size} card(s), ${world.links.length} link(s), and ${lexicon.size} Yggdrasil synsets under observer "${observer}".`;
  }

  return sections.join('\n\n');
}

export function askOfflineGrounded(message, { observer = 'creator:odin', role = 'creator' } = {}) {
  const actingForCreator = role === 'creator';
  const world = rt.state.engine.store.getWorld('default');
  reindexWorldSemantics();
  const visibleCards = rt.state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator });
  const visibleMap = new Map(visibleCards.map((c) => [c.nuid, c]));
  const semanticHits = semanticIndex.search(String(message ?? ''), 6).filter((h) => visibleMap.has(h.nuid));
  const focalNuid =
    semanticHits[0]?.nuid ??
    visibleCards.find((c) => c.nuid !== ROOT_ANCHOR_NUID)?.nuid ??
    (actingForCreator ? getFocalNuid(world) : null);
  const core = getSessionCore();
  let loreContext = '';
  if (focalNuid && visibleMap.has(focalNuid)) {
    const horizon = core.assembleFractalHorizon(
      world,
      focalNuid,
      { observer, role, actingForCreator },
      {
        maxZoom: 1,
        queryText: String(message ?? '').trim(),
        organToggles: resolvePantheonOrganToggles(process.env),
      },
    );
    if (horizon.forsetiApplied && rt.state) {
      rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
      rt.state.organFireCounts.forseti += 1;
    }
    loreContext = horizon.text;
  }
  const reply = buildOfflineGroundedReply({
    message: String(message ?? ''),
    world,
    observer,
    role,
    focalNuid,
    semanticHits,
    interceptedQueries: [],
    loreScriptResult: null,
    learnedConcept: null,
    directTaught: null,
    manualTeachPrompt: null,
    loreContext,
  });
  const beliefContext = semanticHits
    .slice(0, 6)
    .map((h) => {
      const vis = rt.state.engine.queries.card.get({ nuid: h.nuid, observer, role, actingForCreator });
      return vis ? collectCardBeliefSummary(vis) : null;
    })
    .filter(Boolean);
  return { reply, semanticHits, focalNuid, beliefContext };
}
