// @target: /apps/observatory/server/whisperResolution.mjs | @lang: javascript
// @intent: Grounded evidence packing, loopback whisper resolution, auto-whisper scheduler, and approval gates.
import {
  ALL_RECOGNIZED_SIGILS,
  classifyEntitySig,
  compileAfferentSensoryFrame,
  defaultRootSynsetForPos,
  formatConceptId,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  getTemplateById,
  isLexicalConceptCard,
  isNuidOrLoreDirective,
  isReservedSigOrSystemRef,
  isSeedSynset,
  isSystemProtectedCard,
  normalizeLexicalPos,
  resolveTemplateField,
  sanitizeWhisperTargetTitle,
  validateLmProposalAgainstProprioception,
} from '../../../packages/core/dist/index.js';
import {
  enrichSynsetGapWithLoopback,
  getLoopbackLmMutexStatus,
  hasCorruptedOrForeignScript,
  learnUnknownConceptLoop,
  resolveTemplateFieldGapWithLoopback,
} from '../../../packages/linguistics/dist/index.js';
import { ROOT_ANCHOR_NUID } from './httpUtils.mjs';
import {
  appendRefineryRecord,
  callRawLoopbackLm,
  rt,
  stopWhisperAutoRunner,
  whisperRunner,
} from './runtimeState.mjs';
import {
  allocateNextNuid,
  buildSurgicalFrontierPacket,
  classifyTextSigOrFallback,
  ensureBeliefLedger,
  escapeWhisperAttr,
  findCardByRef,
  hasDuplicateLink,
  makeUniqueLinkId,
  materializeConceptCardIntoVault,
  parseListInput,
  parseWhisperRecord,
  resolveRecognizedSigil,
  slugifyToken,
  syncWorldAndPersist,
} from './vaultSession.mjs';
import {
  WHISPER_SAFETY,
  buildGroupedWhisperQueue,
  gatherInwardMentionsForTerm,
  getLinksByCardNuid,
  pushWhisperLog,
} from './whispersAndInward.mjs';
export function setStagedWhisperProposal(whisperId, payload) {
  if (rt.state.stagedWhisperProposals.size >= 150 && !rt.state.stagedWhisperProposals.has(whisperId)) {
    const firstKey = rt.state.stagedWhisperProposals.keys().next().value;
    if (firstKey) rt.state.stagedWhisperProposals.delete(firstKey);
  }
  rt.state.stagedWhisperProposals.set(whisperId, payload);
}

export function buildGroundedEvidencePackForCard(
  world,
  card,
  { observer = 'creator:odin', role = 'creator', maxChars = 2400 } = {},
) {
  if (!world || !card) return { text: '', hasSubstantiveEvidence: false, sourceNuids: [] };
  const actingForCreator = role === 'creator';
  const visibleSet = new Set(
    rt.state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator }).map((c) => c.nuid),
  );
  const isAuthor = actingForCreator;
  const chunks = [];
  const sourceNuids = [];

  const selfProse = String(card.content ?? '').replace(/\s+/g, ' ').trim();
  const metaFieldSkip = new Set([
    'name', 'title', 'status', 'confidence_milli', 'source_doc', 'source_docs', 'source_tier',
    'source_start', 'source_end', 'independent_sources', 'yggdrasil_source_file', 'yggdrasil_confidence',
    'mention_count', 'merge_candidates', 'rejected_merge_candidates', 'domain_pack', 'domain_category',
    'sleep_context_summary', 'sleep_context_cues', 'sleep_confidence_log',
  ]);
  const populatedLines = [];
  for (const [k, v] of Object.entries(card.fields ?? {})) {
    if (metaFieldSkip.has(k) || v === null || v === undefined) continue;
    const s = String(v).trim();
    if (!s || /^\[(?:TBD|To Be Determined)/i.test(s)) continue;
    populatedLines.push(`${k}: ${s.slice(0, 180)}`);
  }
  const isModelOriginSelf =
    String(card.fields?.source ?? '').trim().toLowerCase() === 'model' ||
    String(card.fields?.source_tier ?? '').trim().toLowerCase() === 'model' ||
    (card.tags ?? []).some((t) =>
      ['whisper', 'whisper-discovered', 'emergent-thesis', 'task-synthesis'].includes(String(t).trim().toLowerCase()),
    );
  if (selfProse && !isModelOriginSelf && !/^(?:Extracted|Mentioned in|Ingested)/i.test(selfProse)) {
    chunks.push(`[SELF "${card.title}"]: ${selfProse.slice(0, 800)}`);
    sourceNuids.push(card.nuid);
  }
  if (populatedLines.length > 0 && !isModelOriginSelf) {
    chunks.push(`[FIELDS "${card.title}"]: ${populatedLines.slice(0, 8).join('; ').slice(0, 500)}`);
  }

  // Linked neighbor cards (excluding Bridge / emergent-thesis / task / model meta cards)
  const neighborCards = [];
  const cardAdj = getLinksByCardNuid(world).get(card.nuid) ?? [];
  for (const l of cardAdj) {
    if (l.isSecret && !isAuthor) continue;
    if (!visibleSet.has(l.sourceNuid) || !visibleSet.has(l.targetNuid)) continue;
    const otherNuid = l.sourceNuid === card.nuid ? l.targetNuid : l.targetNuid === card.nuid ? l.sourceNuid : null;
    if (!otherNuid) continue;
    const other = world.cards.get(otherNuid);
    if (!other || other.deleted || other.nuid === ROOT_ANCHOR_NUID) continue;
    if (
      String(other.fields?.source ?? '').trim().toLowerCase() === 'model' ||
      String(other.fields?.source_tier ?? '').trim().toLowerCase() === 'model' ||
      other.tags?.includes('emergent-thesis') ||
      other.tags?.includes('odin-task') ||
      other.tags?.includes('whisper-discovered') ||
      other.tags?.includes('task-synthesis') ||
      /^(?:Dialectical|Domain|Convergent)\s+Bridge\b/i.test(other.title) ||
      /\bCross-Box\s+Bridge\b/i.test(other.title)
    ) {
      continue;
    }
    const body = String(other.content ?? '').replace(/\s+/g, ' ').trim();
    if (body.length >= 25) neighborCards.push({ card: other, rel: l.relationshipType, body });
  }
  for (const nb of neighborCards.slice(0, 4)) {
    chunks.push(`[LINK "${card.title}" >>${nb.rel}>> "${nb.card.title}"]: ${nb.body.slice(0, 400)}`);
    sourceNuids.push(nb.card.nuid);
  }

  // Source Box passages mentioning card title or aliases
  const searchNames = [card.title];
  if (card.fields?.aliases) {
    for (const a of String(card.fields.aliases).split('|')) {
      const cleanA = a.trim();
      if (cleanA.length >= 3) searchNames.push(cleanA);
    }
  }
  const lowerNames = searchNames.map((n) => n.toLowerCase()).filter((n) => n.length >= 3);
  const seenSources = new Set(sourceNuids);
  let passageHits = 0;
  for (const c of world.cards.values()) {
    if (passageHits >= 4) break;
    if (!c || c.deleted || seenSources.has(c.nuid) || !visibleSet.has(c.nuid)) continue;
    if (c.tags?.includes('emergent-thesis') || c.tags?.includes('source-box') || c.tags?.includes('odin-task')) continue;
    if (c.parentPlaceNuid && card.parentPlaceNuid && c.parentPlaceNuid !== card.parentPlaceNuid) continue;
    const body = String(c.content ?? '').replace(/\s+/g, ' ').trim();
    if (body.length < 30) continue;
    const bodyLow = body.toLowerCase();
    if (lowerNames.some((nm) => bodyLow.includes(nm))) {
      chunks.push(`[PASSAGE "${c.title}"]: ${body.slice(0, 500)}`);
      seenSources.add(c.nuid);
      sourceNuids.push(c.nuid);
      passageHits += 1;
    }
  }

  const combined = chunks.join('\n').slice(0, maxChars).trim();
  const substantiveLen = combined.replace(/\s+/g, '').length;
  return {
    text: combined,
    hasSubstantiveEvidence: substantiveLen >= 25 && (sourceNuids.length > 0 || populatedLines.length > 0),
    sourceNuids,
  };
}

export async function resolveSingleWhisperWithLm(whisperId, config) {
  const lmMutex = getLoopbackLmMutexStatus();
  if (whisperRunner.inFlight || (config.deferIfBusy && lmMutex.inFlight)) {
    return {
      ok: false,
      busy: true,
      whisperId,
      status: 'busy_deferred',
      error: `Loopback LM is currently busy (${lmMutex.activeLabel || 'in flight'}); deferred to next linear tick.`,
    };
  }
  const world = rt.state.engine.store.getWorld('default');
  const raw = world.whispers.get(whisperId);
  if (!raw || raw.dismissed) {
    return { ok: false, whisperId, status: 'missing', error: `Whisper "${whisperId}" not found or already dismissed.` };
  }
  const parsed = parseWhisperRecord(raw);
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
  if (heapUsedMb >= WHISPER_SAFETY.heapGuardMb) {
    const msg = `Heap guard triggered (${heapUsedMb} MB >= ${WHISPER_SAFETY.heapGuardMb} MB cap)`;
    pushWhisperLog({ whisperId, term: parsed.term || parsed.field, status: 'paused_heap', error: msg });
    return { ok: false, heapGuard: true, whisperId, status: 'paused_heap', error: msg };
  }

  const endpointUrl = String(config.endpointUrl ?? '').trim();
  const modelName = String(config.modelName ?? 'qwen2.5:0.5b').trim() || 'qwen2.5:0.5b';
  const apiFormat = config.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
  const approvalMode = config.approvalMode === 'auto-commit' ? 'auto-commit' : 'stage-review';
  const observer = String(config.observer ?? 'creator:odin');

  const markQueueAttempted = (status, errorMsg) => {
    const prev = rt.state.whisperQueueAttempted.get(whisperId);
    const isTransportError =
      /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|aborted|Loopback HTTP 5\d\d|Loopback HTTP 404/i.test(
        String(errorMsg ?? ''),
      );
    rt.state.whisperQueueAttempted.set(whisperId, {
      status,
      error: String(errorMsg ?? status).slice(0, 180),
      at: new Date().toISOString(),
      attempts: (prev?.attempts ?? 0) + 1,
      transportError: isTransportError,
    });
    return isTransportError;
  };

  const startEpoch = rt.sessionEpoch;
  whisperRunner.inFlight = true;
  whisperRunner.currentWhisperId = whisperId;
  whisperRunner.currentTerm = parsed.term || parsed.field || whisperId;
  whisperRunner.lastRunAt = new Date().toISOString();

  try {
    if (parsed.kind === 'lexical_gap' && parsed.term) {
      if (isReservedSigOrSystemRef(parsed.term, { strictUppercaseSig: false })) {
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        rt.state.stagedWhisperProposals.delete(whisperId);
        rt.state.whisperQueueAttempted.delete(whisperId);
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        return { ok: true, whisperId, term: parsed.term, status: 'reserved_term_dismissed' };
      }
      const lex = getDefaultYggdrasilLexicon();
      const stageOnly = approvalMode !== 'auto-commit';
      const worldForInward = rt.state.engine.store.getWorld('default');
      const inwardMentions = gatherInwardMentionsForTerm(worldForInward, parsed.term, parsed.contextProse || '', {
        observer,
        role: 'creator',
        actingForCreator: true,
      });
      const learned = await learnUnknownConceptLoop(parsed.term, {
        contextProse: parsed.contextProse || undefined,
        inwardMentions,
        endpointUrl,
        modelName,
        apiFormat,
        stageOnly,
        timeoutMs: 45_000,
      });
      if (rt.sessionEpoch !== startEpoch) {
        return { ok: false, abortedBySessionSwitch: true, whisperId, status: 'aborted_session_switch', error: 'Session switched mid-flight' };
      }

      if (learned.status === 'already_known') {
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        rt.state.stagedWhisperProposals.delete(whisperId);
        rt.state.whisperQueueAttempted.delete(whisperId);
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        pushWhisperLog({ whisperId, term: parsed.term, status: 'already_known' });
        return { ok: true, whisperId, term: parsed.term, status: 'already_known', learned };
      }

      if (learned.status === 'staged_for_review') {
        setStagedWhisperProposal(whisperId, {
          kind: 'lexical_gap',
          createdAt: new Date().toISOString(),
          model: modelName,
          mode: learned.mode,
          proposal: {
            lemma: learned.term,
            pos: learned.pos ?? 'NOUN',
            sig: learned.sig ?? 'CPT',
            synsetId: learned.synsetId,
            hypernym: learned.hypernym ?? 'entity',
            definition: learned.definition ?? '',
            meronyms: learned.meronyms ?? [],
            synonyms: learned.synonyms ?? [],
            tags: learned.tags ?? [],
            contextProse: parsed.contextProse || '',
          },
        });
        rt.state.whisperQueueAttempted.delete(whisperId);
        pushWhisperLog({ whisperId, term: parsed.term, status: 'staged_for_review', sig: learned.sig });
        return { ok: true, whisperId, term: parsed.term, status: 'staged_for_review', learned };
      }

      if (learned.status === 'learned_and_committed') {
        if (learned.sftRecord) appendRefineryRecord(learned.sftRecord);
        const committedSyn = learned.synsetId ? lex.getSynset(learned.synsetId) : undefined;
        let cardNuid = null;
        if (committedSyn) {
          cardNuid = materializeConceptCardIntoVault(committedSyn, { actor: observer, lexicon: lex });
        }
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        rt.state.stagedWhisperProposals.delete(whisperId);
        rt.state.whisperQueueAttempted.delete(whisperId);
        syncWorldAndPersist({ saveVault: true, saveLexicon: true });
        pushWhisperLog({ whisperId, term: parsed.term, status: 'learned_and_committed', sig: learned.sig, cardNuid });
        return { ok: true, whisperId, term: parsed.term, status: 'learned_and_committed', learned, cardNuid };
      }

      const errMsg = learned.errorReason || (learned.violations ?? []).join('; ') || learned.status;
      const isTr = markQueueAttempted(learned.status, errMsg);
      pushWhisperLog({ whisperId, term: parsed.term, status: learned.status, error: errMsg });
      return { ok: false, transportError: isTr, whisperId, term: parsed.term, status: learned.status, error: errMsg, learned };
    }

    if ((parsed.kind === 'missing_sig_field' || parsed.kind === 'tbd_field') && parsed.targetNuid && parsed.field) {
      const card = rt.state.engine.queries.card.get({ nuid: parsed.targetNuid, observer: 'creator:odin', role: 'creator' });
      if (!card || isSystemProtectedCard(card) || (parsed.kind === 'missing_sig_field' && isLexicalConceptCard(card))) {
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        rt.state.stagedWhisperProposals.delete(whisperId);
        rt.state.whisperQueueAttempted.delete(whisperId);
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        return { ok: true, whisperId, status: card ? 'system_protected_dismissed' : 'target_missing_dismissed' };
      }
      const ownerTpl = parsed.templateId || card.templateId || card.sig;
      const tplObj = getTemplateById(ownerTpl) ?? getDefaultTemplateForSig(card.sig);
      const resolvedField = resolveTemplateField(ownerTpl, parsed.field);
      const gapObj = {
        cardNuid: card.nuid,
        cardTitle: card.title,
        cardSig: card.sig,
        templateId: tplObj?.id ?? ownerTpl,
        templateTitle: tplObj?.title ?? card.sig,
        fieldKey: parsed.field,
        fieldPath: resolvedField?.path ?? parsed.field,
        fieldLabel: resolvedField?.field.label ?? parsed.fieldLabel ?? parsed.field,
        fieldType: resolvedField?.field.type ?? parsed.fieldType ?? 'text',
        description: resolvedField?.field.description ?? parsed.fieldDescription ?? '',
        questions:
          resolvedField?.field.questions?.length
            ? [...resolvedField.field.questions]
            : parsed.question
              ? [parsed.question]
              : [`Provide ${parsed.fieldLabel || parsed.field} for ${card.title}.`],
        examples: resolvedField?.field.examples ?? parsed.examples ?? [],
        linksTo: resolvedField?.field.links_to ?? parsed.linksTo ?? [],
        reason: parsed.kind === 'tbd_field' ? 'explicit_tbd' : 'missing_template_field',
        priority: 80,
      };
      const evidencePack = buildGroundedEvidencePackForCard(world, card, {
        observer: 'creator:odin',
        role: 'creator',
      });
      const preInwardMentions = gatherInwardMentionsForTerm(world, card.title, '', {
        observer: 'creator:odin',
        role: 'creator',
        actingForCreator: true,
      });
      const hasInwardMentionText = preInwardMentions.some((m) => String(m.snippet ?? '').trim().length >= 20);
      if (!evidencePack.hasSubstantiveEvidence && !hasInwardMentionText) {
        const cardRev = `${card.updatedAt ?? ''}:${card.version ?? 0}:${(card.content ?? '').length}`;
        const errMsg = 'Insufficient Odin vault evidence for this field (awaiting user input or new source).';
        const prev = rt.state.whisperQueueAttempted.get(whisperId);
        rt.state.whisperQueueAttempted.set(whisperId, {
          status: 'needs_evidence',
          error: errMsg,
          at: new Date().toISOString(),
          attempts: (prev?.attempts ?? 0) + 1,
          transportError: false,
          needsUserOrSource: true,
          cardRevision: cardRev,
          worldLinksCount: world.links.length,
        });
        pushWhisperLog({ whisperId, term: `${card.title}.${parsed.field}`, status: 'needs_evidence', error: errMsg });
        return { ok: false, transportError: false, whisperId, status: 'needs_evidence', error: errMsg };
      }

      const inwardFieldMentions = gatherInwardMentionsForTerm(world, card.title, '', {
        observer: 'creator:odin',
        role: 'creator',
        actingForCreator: true,
      });
      const seenPackNuids = new Set(evidencePack.sourceNuids ?? []);
      const extraMentionLines = [];
      for (const m of inwardFieldMentions) {
        if (seenPackNuids.has(m.sourceId)) continue;
        const relSuffix = Array.isArray(m.relations) && m.relations.length > 0
          ? ` (${m.relations.slice(0, 3).join('; ')})`
          : '';
        extraMentionLines.push(`[MENTION "${m.title || m.sourceId}"]: ${String(m.snippet ?? '').slice(0, 200)}${relSuffix}`);
        if (extraMentionLines.length >= 3) break;
      }
      const combinedFieldEvidence = [evidencePack.text, ...extraMentionLines]
        .filter(Boolean)
        .join('\n')
        .slice(0, 2400)
        .trim();
      const ctx = rt.state.engine.queries.context.loreContext({
        focalNuid: card.nuid,
        observer: 'creator:odin',
        role: 'creator',
        purpose: 'writing',
      });
      const resolved = await resolveTemplateFieldGapWithLoopback(gapObj, {
        loreContextText: `${combinedFieldEvidence}\n\n${ctx.text}`.slice(0, 2200),
        groundedEvidenceText: combinedFieldEvidence,
        inwardMentions: inwardFieldMentions,
        requireGroundedEvidence: true,
        endpointUrl,
        modelName,
        apiFormat,
        timeoutMs: 45_000,
      });
      if (!resolved.ok) {
        const errMsg = resolved.errorReason || 'LM could not extract SIG template field from Odin evidence';
        const isTr = markQueueAttempted(resolved.status, errMsg);
        if (!isTr) {
          const prev = rt.state.whisperQueueAttempted.get(whisperId);
          rt.state.whisperQueueAttempted.set(whisperId, {
            ...(prev ?? {}),
            needsUserOrSource: true,
            cardRevision: `${card.updatedAt ?? ''}:${card.version ?? 0}:${(card.content ?? '').length}`,
            worldLinksCount: world.links.length,
          });
        }
        pushWhisperLog({ whisperId, term: `${card.title}.${parsed.field}`, status: resolved.status, error: errMsg });
        return { ok: false, transportError: isTr, whisperId, status: resolved.status, error: errMsg };
      }
      setStagedWhisperProposal(whisperId, {
        kind: 'missing_sig_field',
        createdAt: new Date().toISOString(),
        model: modelName,
        mode: resolved.mode,
        proposal: {
          targetNuid: card.nuid,
          targetTitle: card.title,
          cardSig: card.sig,
          templateId: gapObj.templateId,
          field: gapObj.fieldKey,
          fieldLabel: gapObj.fieldLabel,
          fieldType: gapObj.fieldType,
          suggestedValue: resolved.suggestedValue,
          evidenceQuote: resolved.evidenceQuote ?? '',
          listItems: resolved.listItems,
          linkedTargets: resolved.linkedTargets,
          linksTo: gapObj.linksTo,
          confidence: resolved.confidence,
          reasoning: resolved.reasoning,
          linkCheckNote: resolved.linkCheckNote ?? '',
          question: gapObj.questions[0] ?? parsed.question,
        },
      });
      rt.state.whisperQueueAttempted.delete(whisperId);
      if (rt.state.extrapolationLedger && card.title && gapObj.fieldKey && resolved.suggestedValue) {
        rt.state.extrapolationLedger.recordPrediction({
          id: `pred:field:${card.nuid}:${gapObj.fieldKey}`,
          kind: 'field_fill',
          source: 'field_fill',
          subject: card.title,
          expectedPredicate: `field_${String(gapObj.fieldKey).toLowerCase()}`,
          expectedObject: String(resolved.suggestedValue).slice(0, 120),
          justifyingMentionIds: [card.nuid],
          confidenceMilli: Math.round((resolved.confidence ?? 0.65) * 1000),
          createdTick: world.tick,
        });
      }
      pushWhisperLog({ whisperId, term: `${card.title}.${gapObj.fieldLabel}`, status: 'staged_for_review', sig: card.sig });
      return {
        ok: true,
        whisperId,
        status: 'staged_for_review',
        suggestedValue: resolved.suggestedValue,
        linkedTargets: resolved.linkedTargets,
      };
    }

    if (parsed.kind === 'synset_enrichment' && parsed.synsetId) {
      const lex = getDefaultYggdrasilLexicon();
      const syn = lex.getSynset(parsed.synsetId);
      if (!syn) {
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        return { ok: true, whisperId, status: 'synset_missing_dismissed' };
      }
      const gapObj = {
        synsetId: syn.id,
        lemma: syn.lemma,
        pos: syn.pos,
        sig: syn.sig,
        field: parsed.field || 'definition',
        fieldLabel: parsed.field || 'definition',
        question: parsed.question || `Enrich Yggdrasil synset "${syn.lemma}" (${syn.id}).`,
        reason: parsed.reason || 'placeholder_stub',
        currentGloss: syn.gloss,
        priority: 80,
      };
      const enr = await enrichSynsetGapWithLoopback(syn, gapObj, {
        endpointUrl,
        modelName,
        apiFormat,
        timeoutMs: 45_000,
      });
      if (rt.sessionEpoch !== startEpoch) {
        return { ok: false, abortedBySessionSwitch: true, whisperId, status: 'aborted_session_switch', error: 'Session switched mid-flight' };
      }
      if (!enr.ok) {
        const errMsg = enr.errorReason || `Synset enrichment ${enr.status}`;
        const isTr = markQueueAttempted(enr.status, errMsg);
        pushWhisperLog({ whisperId, term: `${syn.lemma}.${gapObj.field}`, status: enr.status, error: errMsg });
        return { ok: false, transportError: isTr, whisperId, status: enr.status, error: errMsg };
      }
      setStagedWhisperProposal(whisperId, {
        kind: 'synset_enrichment',
        createdAt: new Date().toISOString(),
        model: modelName,
        mode: enr.mode,
        proposal: {
          synsetId: syn.id,
          lemma: syn.lemma,
          pos: syn.pos,
          sig: syn.sig,
          field: gapObj.field,
          definition: enr.definition ?? syn.gloss,
          hypernym: enr.hypernym ?? '',
          meronyms: enr.meronyms ?? [],
          preconditions: enr.preconditions ?? [],
          effects: enr.effects ?? [],
          synonyms: enr.synonyms ?? [],
          question: gapObj.question,
        },
      });
      rt.state.whisperQueueAttempted.delete(whisperId);
      pushWhisperLog({ whisperId, term: `${syn.lemma}.${gapObj.field}`, status: 'staged_for_review', sig: syn.sig });
      return { ok: true, whisperId, status: 'staged_for_review', synsetId: syn.id };
    }

    if (parsed.kind === 'unlinked_mention' && parsed.targetRef) {
      const sourceCard = parsed.targetNuid
        ? rt.state.engine.queries.card.get({ nuid: parsed.targetNuid, observer: 'creator:odin', role: 'creator' })
        : null;
      if (isReservedSigOrSystemRef(parsed.targetRef, { strictUppercaseSig: true }) || (sourceCard && isSystemProtectedCard(sourceCard))) {
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        rt.state.stagedWhisperProposals.delete(whisperId);
        rt.state.whisperQueueAttempted.delete(whisperId);
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        return { ok: true, whisperId, status: 'reserved_term_dismissed' };
      }
      const hintSigs = parsed.linksTo?.length ? parsed.linksTo.join(', ') : 'CPT, PER, ORG, LOC, MOD, REF, ITM, CUI, VEH, EVN';
      const lmRes = await callRawLoopbackLm({
        endpointUrl,
        apiFormat,
        modelName,
        timeoutMs: 45_000,
        lockPriority: 'passive',
        statelessWipe: true,
        numCtx: 2048,
        temperature: 0.15,
        keepAlive: '2m',
        systemPrompt:
          'You classify an unlinked reference for an Odin knowledge card. Reply ONLY with compact JSON {"title":"...","sig":"...","relationVerb":"...","summary":"..."} or "UNKNOWN" if unknowable.',
        prompt: [
          `Unlinked Reference: [[${parsed.targetRef}]]`,
          sourceCard ? buildSurgicalFrontierPacket(world, sourceCard, 3) : '',
          `Allowed/Candidate SIGs: ${hintSigs}`,
          `Question: ${parsed.question}`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
      if (rt.sessionEpoch !== startEpoch) {
        return { ok: false, abortedBySessionSwitch: true, whisperId, status: 'aborted_session_switch', error: 'Session switched mid-flight' };
      }
      if (!lmRes.ok || /^unknown\b/i.test(lmRes.text)) {
        const errMsg = lmRes.error || 'LM reported UNKNOWN for unlinked reference';
        const isTr = markQueueAttempted('unlinked_unresolved', errMsg);
        pushWhisperLog({ whisperId, term: parsed.targetRef, status: 'unlinked_unresolved', error: errMsg });
        return { ok: false, transportError: isTr, whisperId, status: 'unlinked_unresolved', error: errMsg };
      }
      let parsedObj = null;
      const jm = /\{[\s\S]*\}/.exec(lmRes.text);
      if (jm) {
        try {
          parsedObj = JSON.parse(jm[0]);
        } catch {
          parsedObj = null;
        }
      }
      const rawPropTitle = String(parsedObj?.title ?? parsed.targetRef).trim().slice(0, 80) || parsed.targetRef;
      const propTitle = sanitizeWhisperTargetTitle(rawPropTitle);
      if (!propTitle) {
        markQueueAttempted('unlinked_unresolved', `Rejected reserved or boilerplate unlinked title "${rawPropTitle}".`);
        return {
          ok: false,
          transportError: false,
          whisperId,
          status: 'unlinked_unresolved',
          error: `Rejected reserved or boilerplate unlinked title "${rawPropTitle}".`,
        };
      }
      const rawSig = String(parsedObj?.sig ?? parsed.linksTo?.[0] ?? '').trim().toUpperCase();
      const propSig = ALL_RECOGNIZED_SIGILS[rawSig]
        ? rawSig
        : classifyTextSigOrFallback(propTitle, String(parsedObj?.summary ?? lmRes.text), parsed.linksTo?.[0] ?? 'CPT');
      const propRel = String(parsedObj?.relationVerb ?? 'relates_to')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .slice(0, 32) || 'relates_to';
      const propSummary = String(parsedObj?.summary ?? lmRes.text).trim().slice(0, 280);
      if (
        !propSummary ||
        /^unknown\b/i.test(propSummary) ||
        hasCorruptedOrForeignScript(propSummary) ||
        isNuidOrLoreDirective(propSummary)
      ) {
        markQueueAttempted('unlinked_unresolved', 'Empty, UNKNOWN, corrupted, or directive summary for unlinked mention.');
        return {
          ok: false,
          transportError: false,
          whisperId,
          status: 'unlinked_unresolved',
          error: 'Empty, UNKNOWN, corrupted, or directive summary for unlinked mention.',
        };
      }
      setStagedWhisperProposal(whisperId, {
        kind: 'unlinked_mention',
        createdAt: new Date().toISOString(),
        model: modelName,
        mode: 'loopback-slm',
        proposal: {
          sourceNuid: parsed.targetNuid ?? null,
          sourceTitle: parsed.targetTitle ?? null,
          targetRef: parsed.targetRef,
          depth: parsed.depth ?? 0,
          title: propTitle,
          sig: propSig,
          relationVerb: propRel,
          summary: propSummary,
          question: parsed.question,
        },
      });
      rt.state.whisperQueueAttempted.delete(whisperId);
      pushWhisperLog({ whisperId, term: `[[${propTitle}]]`, status: 'staged_for_review', sig: propSig });
      return { ok: true, whisperId, status: 'staged_for_review', title: propTitle, sig: propSig };
    }

    if (parsed.kind === 'contradiction') {
      const targetCard = parsed.targetNuid
        ? rt.state.engine.queries.card.get({ nuid: parsed.targetNuid, observer: 'creator:odin', role: 'creator' })
        : findCardByRef(world, parsed.targetRef || parsed.term);
      if (!targetCard) {
        rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        return { ok: true, whisperId, status: 'target_missing_dismissed' };
      }
      const cls = classifyEntitySig({
        title: targetCard.title,
        body: String(targetCard.content ?? ''),
        tags: targetCard.tags ?? [],
        ignoreSelfLexicalSig: true,
      });
      const lmRes = await callRawLoopbackLm({
        endpointUrl,
        apiFormat,
        modelName,
        timeoutMs: 45_000,
        lockPriority: 'passive',
        statelessWipe: true,
        numCtx: 2048,
        temperature: 0.15,
        keepAlive: '2m',
        lockSource: 'whisper-fact-check',
        lockLabel: `contradiction:${targetCard.title}`,
        systemPrompt:
          'You resolve an Odin knowledge contradiction. Reply ONLY with compact JSON {"recommendedSig":"...","resolutionNote":"..."} clarifying the true domain SIG and resolving the antonym/fact conflict.',
        prompt: [
          buildSurgicalFrontierPacket(world, targetCard, 3),
          `Current SIG: ${targetCard.sig}, Classifier Suggested SIG: ${cls.sig}`,
          `Contradiction Flag: ${parsed.question}`,
        ].join('\n'),
      });
      if (rt.sessionEpoch !== startEpoch) {
        return { ok: false, abortedBySessionSwitch: true, whisperId, status: 'aborted_session_switch', error: 'Session switched mid-flight' };
      }
      let recSig = cls.sig !== 'CPT' ? cls.sig : targetCard.sig;
      let resNote = `Verified SIG ${recSig} via deterministic affinity & contradiction check.`;
      if (lmRes.ok) {
        const jm = /\{[\s\S]*\}/.exec(lmRes.text);
        if (jm) {
          try {
            const po = JSON.parse(jm[0]);
            const candSig = String(po.recommendedSig ?? '').trim().toUpperCase();
            if (ALL_RECOGNIZED_SIGILS[candSig]) recSig = candSig;
            if (po.resolutionNote) resNote = String(po.resolutionNote).trim().slice(0, 240);
          } catch {
            // keep deterministic fallback
          }
        }
      }
      setStagedWhisperProposal(whisperId, {
        kind: 'contradiction',
        createdAt: new Date().toISOString(),
        model: modelName,
        mode: lmRes.ok ? 'loopback-slm' : 'offline-deterministic',
        proposal: {
          targetNuid: targetCard.nuid,
          targetTitle: targetCard.title,
          prevSig: targetCard.sig,
          recommendedSig: recSig,
          resolutionNote: resNote,
          question: parsed.question,
        },
      });
      rt.state.whisperQueueAttempted.delete(whisperId);
      pushWhisperLog({ whisperId, term: targetCard.title, status: 'staged_for_review', sig: recSig });
      return { ok: true, whisperId, status: 'staged_for_review', sig: recSig };
    }

    markQueueAttempted('unsupported_whisper_kind', 'Whisper has no actionable lexical term or SIG question.');
    return { ok: false, transportError: false, whisperId, status: 'unsupported_whisper_kind', error: 'Whisper has no actionable lexical term or SIG question.' };
  } finally {
    whisperRunner.inFlight = false;
    whisperRunner.currentWhisperId = null;
    whisperRunner.currentTerm = null;
  }
}

export function pickNextAutoWhisper() {
  const q = buildGroupedWhisperQueue();
  return q.mainQueue[0] ?? null;
}

export function scheduleNextAutoWhisper(delayMs) {
  if (!whisperRunner.running || whisperRunner.stopRequested) return;
  if (whisperRunner.timer) {
    clearTimeout(whisperRunner.timer);
    whisperRunner.timer = null;
  }
  whisperRunner.timer = setTimeout(async () => {
    whisperRunner.timer = null;
    if (!whisperRunner.running || whisperRunner.stopRequested) return;
    if (whisperRunner.processedInRun >= whisperRunner.maxPerRun) {
      stopWhisperAutoRunner(`Completed batch cap (${whisperRunner.processedInRun}/${whisperRunner.maxPerRun})`);
      return;
    }
    if (whisperRunner.inFlight || getLoopbackLmMutexStatus().inFlight) {
      scheduleNextAutoWhisper(1500);
      return;
    }
    const nextW = pickNextAutoWhisper();
    if (!nextW) {
      const qCheck = buildGroupedWhisperQueue();
      stopWhisperAutoRunner(
        whisperRunner.processedInRun > 0
          ? `Linear queue drained (${whisperRunner.succeededInRun}/${whisperRunner.processedInRun} resolved${qCheck.deferredCount > 0 ? `, ${qCheck.deferredCount} deferred` : ''})`
          : qCheck.deferredCount > 0
            ? `All ${qCheck.deferredCount} remaining whisper(s) are in Deferred Review (click "Re-Queue Deferred" to retry)`
            : 'No un-staged eligible whispers remain in enabled groups',
      );
      return;
    }

    const res = await resolveSingleWhisperWithLm(nextW.id, {
      endpointUrl: whisperRunner.endpointUrl,
      apiFormat: whisperRunner.apiFormat,
      modelName: whisperRunner.modelName,
      approvalMode: whisperRunner.approvalMode,
      observer: 'odin:whisper-auto',
      deferIfBusy: true,
    });

    if (res.busy) {
      scheduleNextAutoWhisper(Math.max(1500, whisperRunner.cooldownMs));
      return;
    }

    whisperRunner.processedInRun += 1;
    if (res.ok) {
      rt.state.whisperQueueAttempted.delete(nextW.id);
      whisperRunner.succeededInRun += 1;
      whisperRunner.consecutiveErrors = 0;
    } else {
      const prevAtt = rt.state.whisperQueueAttempted.get(nextW.id);
      const isTransportErr =
        res.transportError === true ||
        /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|aborted|Loopback HTTP 5\d\d|Loopback HTTP 404/i.test(
          String(res.error ?? ''),
        );
      rt.state.whisperQueueAttempted.set(nextW.id, {
        status: res.status || 'failed',
        error: String(res.error ?? 'Unresolved by LM').slice(0, 180),
        at: new Date().toISOString(),
        attempts: (prevAtt?.attempts ?? 0) + 1,
        transportError: isTransportErr,
      });
      if (isTransportErr) {
        whisperRunner.consecutiveErrors += 1;
      } else {
        // Content/verifier rejections quarantine the single item to deferredQueue and advance the linear queue without tripping the transport circuit breaker
        whisperRunner.consecutiveErrors = 0;
      }
    }

    if (res.heapGuard) {
      stopWhisperAutoRunner(res.error);
      return;
    }
    if (whisperRunner.consecutiveErrors >= WHISPER_SAFETY.maxConsecutiveErrors) {
      stopWhisperAutoRunner(
        `Circuit breaker paused after ${whisperRunner.consecutiveErrors} consecutive LM transport failures (${res.error ?? 'LM unreachable'})`,
      );
      return;
    }
    if (whisperRunner.processedInRun >= whisperRunner.maxPerRun) {
      stopWhisperAutoRunner(`Completed batch cap (${whisperRunner.processedInRun}/${whisperRunner.maxPerRun})`);
      return;
    }
    if (whisperRunner.running && !whisperRunner.stopRequested) {
      scheduleNextAutoWhisper(whisperRunner.cooldownMs);
    }
  }, Math.max(0, delayMs));
}

export const WHISPER_BAD_HYPERNYMS = new Set([
  'and', 'or', 'but', 'nor', 'yet', 'so', 'for', 'of', 'in', 'on', 'to', 'at', 'by', 'from', 'as', 'with',
  'into', 'onto', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'the', 'a', 'an', 'this', 'that', 'these',
  'those', 'it', 'its', 'they', 'them', 'their', 'we', 'he', 'she', 'who', 'which', 'what', 'type', 'kind', 'sort',
  'form', 'item', 'thing', 'word', 'category', 'concept',
]);

export const CLOSED_CLASS_WHISPER_POS = new Set(['PRON', 'ADP', 'CONJ', 'DET', 'INTJ', 'ADV']);

export function isDisallowedWhisperHypernym(cleanHyp, pos, lexicon) {
  if (!cleanHyp || WHISPER_BAD_HYPERNYMS.has(cleanHyp)) return true;
  if (!CLOSED_CLASS_WHISPER_POS.has(pos)) {
    const syns = lexicon.lookupSynsetsForWord(cleanHyp);
    if (syns.length > 0 && syns.every((s) => CLOSED_CLASS_WHISPER_POS.has(s.pos))) {
      return true;
    }
  }
  return false;
}

export function validateWhisperWithProprioception(staged, mergedProposal, lexicon = getDefaultYggdrasilLexicon()) {
  const merged = mergedProposal && typeof mergedProposal === 'object' ? mergedProposal : {};
  const sourceText = String(
    merged.contextProse || merged.question || merged.definition || merged.gloss || merged.suggestedValue || staged?.label || '',
  ).trim();
  const frame = compileAfferentSensoryFrame(sourceText, { domain: 'general', lexicon });
  const directCheck = validateLmProposalAgainstProprioception(
    frame,
    {
      kind: staged?.kind,
      lemma: merged.lemma,
      pos: merged.pos,
      hypernym: merged.hypernym,
      definition: merged.definition,
      gloss: merged.gloss,
      suggestedValue: merged.suggestedValue,
      targetSynsetId: merged.synsetId,
      overwrite: Boolean(merged.overwrite),
      polarity: merged.polarity,
      predicate: merged.predicate,
      arg1: merged.arg1,
      arg2: merged.arg2,
    },
    { lexicon },
  );
  if (!directCheck.ok) return directCheck;
  if (staged?.proprioceptionCheck?.frame && staged?.proprioceptionCheck?.lmProposal) {
    return validateLmProposalAgainstProprioception(
      staged.proprioceptionCheck.frame,
      staged.proprioceptionCheck.lmProposal,
      {
        lexicon,
        ...(staged.proprioceptionCheck.stage ? { stage: staged.proprioceptionCheck.stage } : {}),
        ...(staged.proprioceptionCheck.declaredNodeIds ? { declaredNodeIds: staged.proprioceptionCheck.declaredNodeIds } : {}),
      },
    );
  }
  return { ok: true };
}

export function approveStagedWhisperById(wid, { override = null, observer = 'creator:odin' } = {}) {
  const staged = rt.state.stagedWhisperProposals.get(wid);
  if (!staged) {
    return { ok: false, error: 'No staged proposal found' };
  }
  const lexicon = getDefaultYggdrasilLexicon();
  const ov = override && typeof override === 'object' ? override : {};

  if (staged.kind === 'lexical_gap') {
    const p = { ...staged.proposal, ...ov };
    const propCheck = validateWhisperWithProprioception(staged, p, lexicon);
    if (!propCheck.ok) {
      return { ok: false, error: propCheck.diagnostic || 'Rejected by proprioception guard', blockedByProprioception: true };
    }
    const lemma = String(p.lemma ?? '').trim().toLowerCase();
    if (isReservedSigOrSystemRef(lemma, { strictUppercaseSig: false })) {
      return { ok: false, error: `Reserved Odin/SIG identifier "${lemma}" cannot be approved.` };
    }
    if (hasCorruptedOrForeignScript(String(p.definition ?? ''))) {
      return { ok: false, error: 'Definition contains corrupted leading glyphs or non-English script.' };
    }
    const posRaw = String(p.pos ?? 'NOUN').trim().toUpperCase();
    const pos = normalizeLexicalPos(posRaw) ?? 'NOUN';
    const rootFallback = defaultRootSynsetForPos(pos);
    const defaultHyp = rootFallback.split('.')[0] || 'entity';
    const cleanHyp = String(p.hypernym ?? defaultHyp).trim().toLowerCase();
    const isStubSyn = (s) => Boolean(s && (s.id.endsWith('.part') || s.tags?.includes('auto-hypernym') || s.status === 'tbd'));
    const directSyn = lexicon.getSynset(cleanHyp);
    let parentId =
      (directSyn && !isStubSyn(directSyn) ? directSyn.id : undefined) ??
      lexicon.lookupSynsetsForWord(cleanHyp, pos).find((s) => !isStubSyn(s))?.id ??
      (CLOSED_CLASS_WHISPER_POS.has(pos) ? lexicon.lookupSynsetsForWord(cleanHyp).find((s) => !isStubSyn(s))?.id : undefined);
    if (
      !parentId &&
      cleanHyp &&
      !isDisallowedWhisperHypernym(cleanHyp, pos, lexicon) &&
      !['entity', 'act', 'state_property', defaultHyp, lemma].includes(cleanHyp) &&
      /^[a-z][a-z_-]{1,22}$/.test(cleanHyp)
    ) {
      const parentCls = classifyEntitySig({ title: cleanHyp, body: String(p.definition ?? ''), pos, lexicalConceptMode: true });
      const parentSig = parentCls.confidence >= 0.72 && parentCls.sig !== 'LOR' && parentCls.sig !== 'CPT' ? parentCls.sig : undefined;
      const pRes = lexicon.commitLexicalProposal({
        lemma: cleanHyp,
        pos,
        gloss: `Taxonomic category containing concepts such as ${lemma}.`,
        ...(parentSig ? { sig: parentSig } : {}),
        hypernymId: rootFallback,
        tags: ['auto-hypernym'],
        materializeMeronymStubs: false,
        actor: observer,
        rationale: `Approved staged whisper hypernym for "${lemma}"`,
      });
      parentId = pRes.committedSynset?.id ?? rootFallback;
    }
    parentId = parentId ?? rootFallback;
    const sigRaw = String(p.sig ?? '').trim().toUpperCase();
    const commitRes = lexicon.commitLexicalProposal({
      lemma,
      pos,
      gloss: String(p.definition ?? ''),
      ...(sigRaw && sigRaw !== 'CPT' ? { sig: resolveRecognizedSigil(sigRaw, 'CPT') } : {}),
      hypernymId: parentId,
      meronymParts: Array.isArray(p.meronyms) ? p.meronyms : parseListInput(p.meronyms),
      synonyms: Array.isArray(p.synonyms) ? p.synonyms : parseListInput(p.synonyms),
      materializeMeronymStubs: false,
      overwrite: false,
      actor: observer,
      rationale: `Approved staged whisper (${staged.model})`,
    });
    if (!commitRes.evaluation.ok || !commitRes.committedSynset) {
      return { ok: false, error: commitRes.evaluation.reasons.join('; ') || 'Commit rejected' };
    }
    const syn = commitRes.committedSynset;
    const cardNuid = materializeConceptCardIntoVault(syn, { actor: observer, lexicon });
    appendRefineryRecord({
      id: `sft-wh-${syn.lemma}-${Date.now().toString(36)}`,
      format: 'sft',
      source: 'whisper_approved',
      system: 'Odin Yggdrasil Lexical Transducer: emit verified hypernym, definition, and meronyms for unknown concepts.',
      prompt: `Define unknown concept "${syn.lemma}" for Yggdrasil lexical graph.`,
      chosen: JSON.stringify({
        word: syn.lemma,
        pos: syn.pos,
        sig: syn.sig,
        hypernym: cleanHyp,
        parentSynsetId: parentId,
        definition: syn.gloss,
        meronyms: lexicon.collectInheritedMeronyms ? lexicon.collectInheritedMeronyms(syn.id) : syn.meronymPartIds,
      }),
      metadata: { term: syn.lemma, synsetId: syn.id, sig: syn.sig, model: staged.model },
    });
    rt.state.stagedWhisperProposals.delete(wid);
    rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
    return {
      ok: true,
      mutatedVault: true,
      mutatedLexicon: true,
      approvedItem: { whisperId: wid, kind: 'lexical_gap', synsetId: syn.id, sig: syn.sig, cardNuid },
    };
  }

  if (staged.kind === 'missing_sig_field' || staged.kind === 'tbd_field') {
    const p = { ...staged.proposal, ...ov };
    const propCheck = validateWhisperWithProprioception(staged, p, lexicon);
    if (!propCheck.ok) {
      return { ok: false, error: propCheck.diagnostic || 'Rejected by proprioception guard', blockedByProprioception: true };
    }
    const val = String(p.suggestedValue ?? '').trim();
    if (!val) return { ok: false, error: 'Suggested field value cannot be empty' };
    const world = rt.state.engine.store.getWorld('default');
    if (!world.cards.has(p.targetNuid)) {
      return { ok: false, error: `Target card "${p.targetNuid}" no longer exists` };
    }
    const targetOwnerCard = world.cards.get(p.targetNuid);
    const fromLmModel = staged.mode === 'loopback-slm';
    rt.state.engine.commands.card.update({
      actor: observer,
      nuid: p.targetNuid,
      patch: {
        fields: {
          [p.field]: val,
          ...(fromLmModel ? { source: 'model', source_tier: 'model' } : {}),
        },
      },
      replaceFields: false,
      mode: 'discovery',
    });
    if (rt.state.extrapolationLedger && (targetOwnerCard?.title ?? p.targetTitle)) {
      rt.state.extrapolationLedger.recheckPredictionsAgainstTriples(
        [
          {
            subject: targetOwnerCard?.title ?? p.targetTitle,
            predicate: `field_${String(p.field).toLowerCase()}`,
            object: val.slice(0, 120),
            negated: false,
            kind: 'field_fill',
          },
        ],
        world.tick,
      );
    }
    if (fromLmModel) {
      ensureBeliefLedger().recordObservation({
        entity: targetOwnerCard?.title ?? p.targetTitle ?? p.targetNuid,
        key: String(p.field),
        value: val,
        sourceDoc: `whisper:${wid}`,
        sourceTier: 'model',
        independentSourceId: `whisper:${wid}`,
      });
    }

    const linkedNuids = [];
    const followUpWhispers = [];
    const targetNames = (Array.isArray(ov.linkedTargets) ? ov.linkedTargets : p.linkedTargets ?? [])
      .map((x) => String(x ?? '').trim())
      .filter(Boolean)
      .slice(0, 3);
    const relType =
      String(p.field ?? '')
        .replace(/^[a-z]{3,4}_/, '')
        .replace(/[^a-z0-9_]+/gi, '_')
        .slice(0, 28) || 'relates_to';
    let activeWhisperCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
    const origWhisperMsg = String(world.whispers.get(wid)?.message ?? '');
    const origDepthMatch = /\bdepth="(\d+)"/i.exec(origWhisperMsg);
    const origDepth = origDepthMatch ? Number(origDepthMatch[1]) : 0;
    const allowFollowUpUnlinked = !isSystemProtectedCard(targetOwnerCard) && origDepth < 1;

    for (const targetName of targetNames) {
      if (isReservedSigOrSystemRef(targetName, { strictUppercaseSig: true })) continue;
      const existingTarget = findCardByRef(world, targetName);
      if (existingTarget && existingTarget.nuid !== p.targetNuid) {
        if (!hasDuplicateLink(world, p.targetNuid, existingTarget.nuid, relType, 'forward', 'associative')) {
          rt.state.engine.commands.link.create({
            actor: observer,
            mode: 'discovery',
            link: {
              id: makeUniqueLinkId('lnk-wh'),
              sourceNuid: p.targetNuid,
              targetNuid: existingTarget.nuid,
              relationshipType: relType,
              direction: 'forward',
              axis: 'associative',
              isBidirectional: false,
            },
          });
        }
        linkedNuids.push(existingTarget.nuid);
      } else if (allowFollowUpUnlinked && !existingTarget && Array.isArray(p.linksTo) && p.linksTo.length > 0) {
        const uWid = `whisper:unlinked:${slugifyToken(targetName)}`;
        if (activeWhisperCount < WHISPER_SAFETY.maxActiveWhispers && !world.whispers.has(uWid)) {
          const safeTarget = escapeWhisperAttr(targetName, 64);
          const safeLinks = escapeWhisperAttr(p.linksTo.join(','), 60);
          const safeQuestion = escapeWhisperAttr(
            `Referenced by ${p.targetTitle}.${p.fieldLabel || p.field} (${p.linksTo.join('/')}). What is [[${targetName}]]?`,
            190,
          );
          rt.state.engine.commands.whisper.raise({
            id: uWid,
            actor: 'odin:sig-link-followup',
            targetNuid: p.targetNuid,
            message: `[UNLINKED] target="${safeTarget}" | depth="1" | links="${safeLinks}" | question="${safeQuestion}"`,
          });
          activeWhisperCount += 1;
          followUpWhispers.push(uWid);
        }
      }
    }

    appendRefineryRecord({
      id: `sft-sig-${slugifyToken(p.targetTitle)}-${Date.now().toString(36)}`,
      format: 'sft',
      source: 'whisper_sig_field_approved',
      system: 'Odin Cognitive Transducer: answer targeted SIG template field question with optional linked entity targets.',
      prompt: `${p.targetTitle} (${p.cardSig ?? 'CPT'}) • ${p.fieldLabel || p.field}: ${p.question}`,
      chosen: JSON.stringify({
        value: val,
        linkedTargets: targetNames,
        reasoning: p.reasoning ?? '',
      }),
      metadata: { targetNuid: p.targetNuid, field: p.field, templateId: p.templateId, model: staged.model },
    });

    rt.state.stagedWhisperProposals.delete(wid);
    rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
    return {
      ok: true,
      mutatedVault: true,
      mutatedLexicon: false,
      approvedItem: { whisperId: wid, kind: staged.kind, nuid: p.targetNuid, field: p.field, linkedNuids, followUpWhispers },
    };
  }

  if (staged.kind === 'synset_enrichment') {
    const p = { ...staged.proposal, ...ov };
    const syn = lexicon.getSynset(p.synsetId);
    if (!syn) return { ok: false, error: `Synset "${p.synsetId}" not found` };
    const propCheck = validateWhisperWithProprioception(staged, p, lexicon);
    if (!propCheck.ok) {
      return { ok: false, error: propCheck.diagnostic || 'Rejected by proprioception guard', blockedByProprioception: true };
    }
    const nextGloss = String(p.definition ?? syn.gloss ?? '').trim();
    const rootFallback = defaultRootSynsetForPos(syn.pos);
    const rawHyp = String(p.hypernym ?? '').trim().toLowerCase();
    const resolvedHyp =
      (rawHyp &&
        !isDisallowedWhisperHypernym(rawHyp, syn.pos, lexicon) &&
        (lexicon.getSynset(rawHyp)?.id ??
          lexicon.lookupSynsetsForWord(rawHyp, syn.pos)[0]?.id ??
          (CLOSED_CLASS_WHISPER_POS.has(syn.pos) ? lexicon.lookupSynsetsForWord(rawHyp)[0]?.id : undefined))) ||
      syn.hypernymId ||
      rootFallback;
    const dedupeStrList = (items) => {
      const seen = new Set();
      const out = [];
      for (const x of items) {
        const s = String(x ?? '').trim();
        if (!s) continue;
        const low = s.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        out.push(s);
      }
      return out;
    };
    const nextMeronyms = dedupeStrList([
      ...(syn.meronymPartIds ?? []).map((pid) => lexicon.getSynset(pid)?.lemma ?? pid.replace(/\.(?:[nvrapcdi]|prn)\..*$/, '')),
      ...(Array.isArray(p.meronyms) ? p.meronyms : parseListInput(p.meronyms)),
    ]);
    const nextSynonyms = dedupeStrList([
      ...(syn.synonyms ?? []),
      ...(Array.isArray(p.synonyms) ? p.synonyms : parseListInput(p.synonyms)),
    ]);
    const nextPre = dedupeStrList([
      ...(syn.preconditions ?? []),
      ...(Array.isArray(p.preconditions) ? p.preconditions : parseListInput(p.preconditions)),
    ]);
    const nextEff = dedupeStrList([
      ...(syn.effects ?? []),
      ...(Array.isArray(p.effects) ? p.effects : parseListInput(p.effects)),
    ]);
    if (
      isSeedSynset(syn) &&
      nextMeronyms.length <= (syn.meronymPartIds ?? []).length &&
      nextSynonyms.length <= (syn.synonyms ?? []).length &&
      nextPre.length <= (syn.preconditions ?? []).length &&
      nextEff.length <= (syn.effects ?? []).length
    ) {
      return { ok: false, error: `Seed synset "${syn.id}" is locked and cannot be overwritten.` };
    }
    const nextTags = (syn.tags ?? []).filter((t) => t !== 'auto-hypernym');
    const commitRes = lexicon.commitLexicalProposal({
      targetSynsetId: syn.id,
      lemma: syn.lemma,
      pos: syn.pos,
      gloss: nextGloss,
      sig: syn.sig,
      hypernymId: resolvedHyp,
      meronymParts: nextMeronyms,
      synonyms: nextSynonyms,
      antonyms: syn.antonyms,
      inflections: syn.inflections,
      holonyms: syn.holonymIds,
      tags: nextTags,
      contextCueTags: syn.contextCueTags,
      ...(syn.arity !== undefined ? { arity: syn.arity } : {}),
      ...(nextPre.length > 0 ? { preconditions: nextPre } : {}),
      ...(nextEff.length > 0 ? { effects: nextEff } : {}),
      materializeMeronymStubs: false,
      overwrite: !isSeedSynset(syn),
      actor: observer,
      rationale: `Approved staged synset enrichment whisper (${staged.model})`,
    });
    if (!commitRes.evaluation.ok || !commitRes.committedSynset) {
      return { ok: false, error: commitRes.evaluation.reasons.join('; ') || 'Synset commit rejected' };
    }
    const updatedSyn = commitRes.committedSynset;
    const world = rt.state.engine.store.getWorld('default');
    const conceptId = formatConceptId(updatedSyn.lemma, 1);
    if (syn.id.endsWith('.part') || syn.tags.includes('auto-hypernym') || world.cards.has(conceptId)) {
      materializeConceptCardIntoVault(updatedSyn, { actor: observer, lexicon });
    }
    appendRefineryRecord({
      id: `sft-syn-${updatedSyn.lemma}-${Date.now().toString(36)}`,
      format: 'sft',
      source: 'whisper_synset_enriched',
      system: 'Odin Yggdrasil Enrichment: supply grounded gloss, meronyms, or preconditions for synset nodes.',
      prompt: p.question || `Enrich synset "${updatedSyn.id}".`,
      chosen: JSON.stringify({
        synsetId: updatedSyn.id,
        gloss: updatedSyn.gloss,
        meronyms: nextMeronyms,
        preconditions: nextPre,
        effects: nextEff,
      }),
      metadata: { synsetId: updatedSyn.id, field: p.field, model: staged.model },
    });
    rt.state.stagedWhisperProposals.delete(wid);
    rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
    return {
      ok: true,
      mutatedVault: true,
      mutatedLexicon: true,
      approvedItem: { whisperId: wid, kind: 'synset_enrichment', synsetId: updatedSyn.id, field: p.field },
    };
  }

  if (staged.kind === 'unlinked_mention') {
    const p = { ...staged.proposal, ...ov };
    const title = String(p.title ?? p.targetRef ?? '').trim();
    const summary = String(p.summary ?? '').trim();
    if (!title || !summary) {
      return { ok: false, error: 'Title and summary are required to materialize unlinked card' };
    }
    const world = rt.state.engine.store.getWorld('default');
    const safeSig = resolveRecognizedSigil(p.sig ?? 'CPT', 'CPT');
    const existingCard = findCardByRef(world, title) ?? findCardByRef(world, p.targetRef);
    const targetNuid = existingCard ? existingCard.nuid : allocateNextNuid(world, 'ODIN', safeSig, title, 'SYD');
    if (!existingCard) {
      const unlinkedTags = lexicon.deriveSemanticTagsForSynset({
        lemma: title,
        pos: 'NOUN',
        gloss: summary,
        sig: safeSig,
        existingTags: ['whisper-discovered', safeSig.toLowerCase()],
      });
      rt.state.engine.commands.card.create({
        actor: observer,
        mode: 'discovery',
        card: {
          nuid: targetNuid,
          title,
          sig: safeSig,
          type: safeSig,
          templateId: getDefaultTemplateForSig(safeSig)?.id,
          tags: unlinkedTags.tags,
          content: summary,
          fields: {
            status: 'provisional',
            source: staged.mode === 'loopback-slm' ? 'model' : 'whisper',
            source_tier: 'model',
            confidence_milli: '350',
          },
        },
      });
      ensureBeliefLedger().recordObservation({
        entity: title,
        key: 'identity',
        value: title,
        sourceDoc: `whisper:${wid}`,
        sourceTier: 'model',
        independentSourceId: `whisper:${wid}`,
      });
    }
    const relType = String(p.relationVerb ?? 'relates_to').trim() || 'relates_to';
    if (
      p.sourceNuid &&
      world.cards.has(p.sourceNuid) &&
      p.sourceNuid !== targetNuid &&
      !hasDuplicateLink(world, p.sourceNuid, targetNuid, relType, 'forward', 'associative')
    ) {
      rt.state.engine.commands.link.create({
        actor: observer,
        mode: 'discovery',
        link: {
          id: makeUniqueLinkId('lnk-wh'),
          sourceNuid: p.sourceNuid,
          targetNuid,
          relationshipType: relType,
          direction: 'forward',
          axis: 'associative',
          isBidirectional: false,
        },
      });
    }
    appendRefineryRecord({
      id: `sft-unl-${slugifyToken(title)}-${Date.now().toString(36)}`,
      format: 'sft',
      source: 'whisper_unlinked_approved',
      system: 'Odin Graph Discovery: classify and summarize unlinked [[entity]] references without runaway recursion.',
      prompt: p.question || `Define unlinked reference [[${p.targetRef}]].`,
      chosen: JSON.stringify({ title, sig: safeSig, relationVerb: relType, summary }),
      metadata: { targetNuid, sourceNuid: p.sourceNuid, depth: p.depth ?? 0, model: staged.model },
    });
    rt.state.stagedWhisperProposals.delete(wid);
    rt.state.whisperQueueAttempted.delete(wid);
    rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
    return {
      ok: true,
      mutatedVault: true,
      mutatedLexicon: false,
      approvedItem: { whisperId: wid, kind: 'unlinked_mention', nuid: targetNuid, sig: safeSig },
    };
  }

  if (staged.kind === 'contradiction') {
    const p = { ...staged.proposal, ...ov };
    const world = rt.state.engine.store.getWorld('default');
    const card = p.targetNuid ? world.cards.get(p.targetNuid) : null;
    if (!card) {
      rt.state.stagedWhisperProposals.delete(wid);
      rt.state.whisperQueueAttempted.delete(wid);
      rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
      return { ok: true, mutatedVault: true, mutatedLexicon: false, approvedItem: { whisperId: wid, kind: 'contradiction' } };
    }
    const nextSig = resolveRecognizedSigil(p.recommendedSig ?? card.sig, card.sig);
    const nextTpl = getDefaultTemplateForSig(nextSig)?.id ?? card.templateId;
    rt.state.engine.commands.card.update({
      actor: observer,
      mode: 'discovery',
      nuid: card.nuid,
      patch: {
        sig: nextSig,
        type: nextSig,
        ...(nextTpl ? { templateId: nextTpl } : {}),
        fields: {
          odin_contradiction_resolved: p.resolutionNote || `Verified SIG ${nextSig}`,
        },
      },
      replaceFields: false,
    });
    rt.state.stagedWhisperProposals.delete(wid);
    rt.state.whisperQueueAttempted.delete(wid);
    rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
    return {
      ok: true,
      mutatedVault: true,
      mutatedLexicon: false,
      approvedItem: { whisperId: wid, kind: 'contradiction', nuid: card.nuid, sig: nextSig },
    };
  }

  return { ok: false, error: `Unsupported staged whisper kind "${staged.kind}"` };
}
