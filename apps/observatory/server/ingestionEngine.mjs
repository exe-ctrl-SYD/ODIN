// @target: /apps/observatory/server/ingestionEngine.mjs | @lang: javascript
// @intent: LoreScript/Textacy ingestion pipeline, alias disambiguation, batch rollback, and unknown-word scan.
import {
  ALL_RECOGNIZED_SIGILS,
  PROVISIONAL_CARD_CAP,
  PROVISIONAL_MIN_SUPPORT_SOURCES,
  PROVISIONAL_PROMOTION_THRESHOLD,
  SOURCE_TRUST_TIER_META,
  canonicalIndependentSourceId,
  classifyEdgeVerbToAxis,
  commonNounIdentityKey,
  defaultPermsForBoundaryState,
  edgeIntroducedCardFields,
  entityIdentityKey,
  evaluateMentionAgainstCardScopes,
  extractContextCues,
  foldEntityName,
  getCategoryForSig,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  inferSourceTrustTier,
  isColdStorageCard,
  isConceptId,
  isLexicalConceptCard,
  isProvisionalCoinedCard,
  isReservedSigOrSystemRef,
  isSystemProtectedCard,
  mentionScope,
  normalizeSourceTrustTier,
  planLoreScriptCanonCommit,
  preferSingularCommonTitle,
  scanRawUnknownProseWords,
  sigCompatibility,
  speculativeForkMayMerge,
} from '../../../packages/core/dist/index.js';
import {
  analyzeProseWithSaga,
  chooseIngestSig,
  computeCompressionMetrics,
  discoverVocabularyFromProse,
  isCoinedLowercaseUnknownNoun,
  isJunkEntityName,
  lemmatizeVerb,
} from '../../../packages/linguistics/dist/index.js';
import {
  forkSpeculativeBranch,
  runValkyrieForkFromLoreScript,
} from '../../../packages/swarm/dist/index.js';
import {
  JOB_YIELD_MS,
  JobStoppedError,
  yieldEventLoop,
} from '../jobRunner.mjs';
import {
  ensureSourceBoxCard,
  linkPassagesToMentionedEntities,
  materializePassageCardsForSource,
} from '../sourceBoxes.mjs';
import { ROOT_ANCHOR_NUID } from './httpUtils.mjs';
import {
  analyzeProseOffThread,
  appendTrainingTrajectories,
  finishActiveJob,
  flushGraphBatch,
  jobs,
  queueGraphItems,
  recordTrace,
  resolveActiveDomainPack,
  rt,
  startActiveJob,
  updateActiveJob,
} from './runtimeState.mjs';
import {
  CHAT_STOPWORDS,
  allocateNextNuid,
  appendAttributedEvidence,
  cardHasTbd,
  cardSourceDocsList,
  classifyTextSigOrFallback,
  commitSagaBeliefs,
  ensureBeliefLedger,
  findCardByRef,
  getFocalNuid,
  getSessionCore,
  hasDuplicateLink,
  makeUniqueLinkId,
  mergeSourceDocsField,
  normalizeBoundaryInput,
  normalizeContainmentAxis,
  normalizeEdgeDirection,
  resetNuidAllocator,
  syncWorldAndPersist,
} from './vaultSession.mjs';
import { harvestMissingSigFieldWhispers } from './whispersAndInward.mjs';
export function materializeLoreScriptIntoWorld(exec, {
  actor = 'creator:odin',
  batchId = `ls-${Date.now().toString(36)}`,
  source = '',
  engine = rt.state.engine,
  includeEdges = true,
  includeScopes = true,
  includeConcepts = true,
} = {}) {
  const createdCardNuids = [];
  const updatedBoundaryNuids = [];
  let persistedEdges = 0;
  if (!exec?.program?.ok) {
    return { persistedEdges, createdCardNuids, updatedBoundaryNuids, skipped: true, reason: 'program_not_ok' };
  }
  const world = engine.store.getWorld('default');
  const cardByRefMap = new Map();
  const registerCardRef = (card) => {
    if (!card || card.deleted || isColdStorageCard(card)) return;
    cardByRefMap.set(card.nuid, card);
    cardByRefMap.set(card.nuid.toLowerCase(), card);
    const tLow = card.title.trim().toLowerCase();
    if (tLow && !cardByRefMap.has(tLow)) cardByRefMap.set(tLow, card);
    const tFold = foldEntityName(card.title);
    if (tFold && !cardByRefMap.has(tFold)) cardByRefMap.set(tFold, card);
  };
  for (const card of world.cards.values()) registerCardRef(card);
  const linkKeySet = new Set();
  const linkSignatureKey = (src, tgt, relType, direction, axis) =>
    `${src}\u0000${tgt}\u0000${String(relType ?? '').trim().toLowerCase()}\u0000${direction}\u0000${axis}`;
  for (const l of world.links) {
    linkKeySet.add(
      linkSignatureKey(
        l.sourceNuid,
        l.targetNuid,
        l.relationshipType,
        l.direction ?? (l.isBidirectional ? 'bidirectional' : 'forward'),
        l.axis ?? 'associative',
      ),
    );
  }
  const fastFindCardByRef = (ref) => {
    const clean = String(ref ?? '').trim();
    if (!clean) return null;
    const direct = world.cards.get(clean);
    if (direct && !direct.deleted) return direct;
    return cardByRefMap.get(clean.toLowerCase()) ?? cardByRefMap.get(foldEntityName(clean)) ?? null;
  };

  const committedConceptByLemma = new Map();
  if (includeConcepts) {
    for (const c of exec.conceptsCommitted ?? []) {
      committedConceptByLemma.set(c.lemma.trim().toLowerCase(), c);
    }
  }

  function findOrCreateEntityNuid(ref, fallbackTag = 'lorescript-v5') {
    const clean = String(ref ?? '').trim();
    if (!clean) return null;
    const existing = fastFindCardByRef(clean);
    if (existing) return existing.nuid;

    const conceptMatch = committedConceptByLemma.get(clean.toLowerCase());
    if (conceptMatch || isConceptId(clean)) {
      const targetNuid = conceptMatch ? conceptMatch.conceptId : clean;
      const existingConcept = world.cards.get(targetNuid);
      if (existingConcept && !existingConcept.deleted) return existingConcept.nuid;
      const perms = defaultPermsForBoundaryState('abstract');
      const createdConcept = engine.commands.card.create({
        actor,
        batchId,
        mode: 'discovery',
        card: {
          nuid: targetNuid,
          title: conceptMatch ? conceptMatch.lemma : clean,
          sig: 'CPT',
          type: 'CPT',
          tags: ['concept', 'lorescript-v5', ...(conceptMatch?.tags ?? [])],
          content: conceptMatch?.gloss ?? '',
          fields: conceptMatch
            ? {
              cpt_concept_id: conceptMatch.conceptId,
              cpt_pos: conceptMatch.pos,
              cpt_hypernym: conceptMatch.hypernym,
            }
            : {},
          boundary: {
            state: 'abstract',
            ...perms,
            clearance: 'public',
            summaryDigest: conceptMatch?.lemma ?? clean,
          },
        },
      });
      registerCardRef(createdConcept);
      createdCardNuids.push(targetNuid);
      return targetNuid;
    }

    const inferredSig = classifyTextSigOrFallback(clean, '', 'CPT');
    const nuid = allocateNextNuid(world, 'ODIN', inferredSig, clean, 'SYD');
    const createdNode = engine.commands.card.create({
      actor,
      batchId,
      mode: 'discovery',
      card: {
        nuid,
        title: clean,
        sig: inferredSig,
        type: inferredSig,
        templateId: getDefaultTemplateForSig(inferredSig)?.id,
        tags: [fallbackTag, inferredSig.toLowerCase(), 'tbd'],
        content: `Node introduced via LoreScript edge reference "${clean}".`,
        fields: edgeIntroducedCardFields(source, clean),
      },
    });
    registerCardRef(createdNode);
    createdCardNuids.push(nuid);
    return nuid;
  }

  if (includeEdges) for (const edge of exec.program?.edges ?? []) {
    const srcNuid = findOrCreateEntityNuid(edge.source);
    const tgtNuid = findOrCreateEntityNuid(edge.target);
    if (!srcNuid || !tgtNuid || srcNuid === tgtNuid) continue;
    const axis = normalizeContainmentAxis(edge.axis);
    const direction = normalizeEdgeDirection(edge.direction);
    const relType = String(edge.relation ?? 'related_to').trim() || 'related_to';
    const sigKey = linkSignatureKey(srcNuid, tgtNuid, relType, direction, axis);
    if (linkKeySet.has(sigKey)) continue;

    engine.commands.link.create({
      actor,
      batchId,
      mode: 'discovery',
      link: {
        id: makeUniqueLinkId('lnk-ls'),
        sourceNuid: srcNuid,
        targetNuid: tgtNuid,
        relationshipType: relType,
        direction,
        axis,
        isBidirectional: direction === 'bidirectional',
      },
    });
    linkKeySet.add(sigKey);
    persistedEdges += 1;
  }

  if (includeScopes) for (const sc of exec.program?.bundle?.scopes ?? []) {
    const target = fastFindCardByRef(sc.id);
    if (!target) continue;
    const nextBoundary = normalizeBoundaryInput(
      {
        state: sc.state,
        epistemicPermMilli: sc.epistemicPermMilli,
        causalPermMilli: sc.causalPermMilli,
        kineticPermMilli: sc.kineticPermMilli,
        physicalPermMilli: sc.physicalPermMilli,
        clearance: sc.clearance,
        shadowGated: sc.shadowGated,
        summaryDigest: sc.summaryDigest ?? target.title,
      },
      target.boundary,
      target.title,
    );
    engine.commands.card.update({
      actor,
      nuid: target.nuid,
      batchId,
      mode: 'discovery',
      patch: { boundary: nextBoundary },
    });
    updatedBoundaryNuids.push(target.nuid);
  }

  return { persistedEdges, createdCardNuids, updatedBoundaryNuids, skipped: false, reason: null };
}

export function applyLoreScriptFromEntry(core, exec, { actor = 'creator:odin', batchId, source = '', speculative = true } = {}) {
  const plan = planLoreScriptCanonCommit(exec.program, { speculative });
  const empty = {
    persistedEdges: 0,
    createdCardNuids: [],
    updatedBoundaryNuids: [],
    conceptsCommitted: [],
    skipped: true,
    reason: plan.reason,
    forkResults: [],
  };
  if (
    !plan.writeEdges &&
    !plan.writeScopes &&
    !plan.writeConcepts &&
    !plan.stageEdgesOnFork &&
    !plan.stageScopesOnFork &&
    !plan.stageConceptsOnFork &&
    !plan.runDeclaredForks
  ) {
    return empty;
  }

  const frozenLearning = Boolean(rt.state?.situationalCortex?.isFrozen?.());
  let conceptsCommitted = exec.conceptsCommitted ?? [];
  if (plan.writeConcepts && !frozenLearning && conceptsCommitted.length === 0) {
    conceptsCommitted = core.commitCompiledConcepts(exec.program.concepts);
  }
  const matExec = { ...exec, conceptsCommitted: plan.writeConcepts || plan.stageConceptsOnFork ? conceptsCommitted : [] };
  const mat = materializeLoreScriptIntoWorld(matExec, {
    actor,
    batchId,
    source,
    includeEdges: plan.writeEdges,
    includeScopes: plan.writeScopes,
    includeConcepts: plan.writeConcepts,
  });

  const forkResults = [];
  if (plan.runDeclaredForks) {
    const world = rt.state.engine.store.getWorld('default');
    for (const fk of exec.program.forks) {
      const targetFocal = findCardByRef(world, fk.focal);
      if (!targetFocal) {
        forkResults.push({ forkId: fk.forkId, verdict: 'skipped_missing_focal', focal: fk.focal });
        continue;
      }
      const fRes = runValkyrieForkFromLoreScript(rt.state.engine, { ...fk, focal: targetFocal.nuid });
      if (fRes) {
        if (fRes.trainingTrajectories?.length > 0) appendTrainingTrajectories(fRes.trainingTrajectories);
        forkResults.push({
          forkId: fRes.forkId,
          focalNuid: targetFocal.nuid,
          verdict: fRes.verdict,
          roundsExecuted: fRes.roundsExecuted,
          pivotsTaken: fRes.finalHoldover?.pivotsTaken,
          collapsed: fRes.collapsed,
          deleted: fRes.deleted,
        });
      }
    }
  }

  if (plan.stageEdgesOnFork || plan.stageScopesOnFork || plan.stageConceptsOnFork) {
    const branch = forkSpeculativeBranch(rt.state.engine, { worldId: 'default' });
    if (plan.stageEdgesOnFork || plan.stageScopesOnFork) {
      materializeLoreScriptIntoWorld(exec, {
        actor,
        batchId: `${batchId}-fork`,
        source,
        engine: branch,
        includeEdges: Boolean(plan.stageEdgesOnFork),
        includeScopes: Boolean(plan.stageScopesOnFork),
        includeConcepts: false,
      });
    }
    const verdicts = forkResults.map((row) => row.verdict);
    if (speculativeForkMayMerge(exec.program, verdicts, { speculative })) {
      if (plan.stageEdgesOnFork) {
        const mergedEdges = materializeLoreScriptIntoWorld(exec, {
          actor,
          batchId,
          source,
          includeEdges: true,
          includeScopes: false,
          includeConcepts: false,
        });
        mat.persistedEdges += mergedEdges.persistedEdges;
        mat.createdCardNuids.push(...mergedEdges.createdCardNuids);
      }
      if (plan.stageScopesOnFork) {
        const mergedScopes = materializeLoreScriptIntoWorld(exec, {
          actor,
          batchId,
          source,
          includeEdges: false,
          includeScopes: true,
          includeConcepts: false,
        });
        mat.updatedBoundaryNuids.push(...mergedScopes.updatedBoundaryNuids);
      }
      if (plan.stageConceptsOnFork && !frozenLearning && conceptsCommitted.length === 0) {
        conceptsCommitted = core.commitCompiledConcepts(exec.program.concepts);
        const mergedConcepts = materializeLoreScriptIntoWorld(
          { ...exec, conceptsCommitted },
          { actor, batchId, source, includeEdges: false, includeScopes: false, includeConcepts: true },
        );
        mat.createdCardNuids.push(...mergedConcepts.createdCardNuids);
      }
    }
  }

  return {
    ...mat,
    conceptsCommitted,
    skipped: false,
    reason: plan.reason,
    forkResults,
  };
}

export const PERSON_SIG_SET = new Set(['PER', 'CHA', 'NPC']);

export function isPersonalCardOrEnt(sig) {
  return PERSON_SIG_SET.has(String(sig ?? '').trim().toUpperCase());
}

export function surfaceFormsOf(ent) {
  const forms = [];
  for (const raw of [ent?.name, ...(ent?.aliases ?? [])]) {
    const clean = String(raw ?? '').trim();
    if (clean && !forms.includes(clean)) forms.push(clean);
  }
  return forms;
}

export function neighboursOfMention(ent) {
  const neighbours = [];
  for (const action of ent?.actionsPerformed ?? []) {
    if (action?.target && !neighbours.includes(action.target)) neighbours.push(action.target);
  }
  for (const action of ent?.actionsReceived ?? []) {
    if (action?.source && !neighbours.includes(action.source)) neighbours.push(action.source);
  }
  return neighbours;
}

export function neighboursFromAliasScope(scope) {
  const head = String(scope ?? '').split(':').slice(1).join(':');
  if (!head || head === 'none') return [];
  return head.split('+').filter(Boolean);
}

export function formsRelate(left, right) {
  const a = entityIdentityKey(left);
  const b = entityIdentityKey(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const aParts = String(left).trim().split(/\s+/);
  const bParts = String(right).trim().split(/\s+/);
  if (aParts.length === 1 && bParts.length >= 2 && a === entityIdentityKey(bParts[bParts.length - 1])) return true;
  if (bParts.length === 1 && aParts.length >= 2 && b === entityIdentityKey(aParts[aParts.length - 1])) return true;
  return false;
}

export function buildMentionAliasIndex(world) {
  const bySurface = new Map();
  const byLastToken = new Map();
  const byInflection = new Map();
  const addAliasRecord = (record) => {
    if (!record || record.componentId !== 'mention' || !record.surface) return;
    const key = entityIdentityKey(record.surface);
    if (!key) return;
    let sList = bySurface.get(key);
    if (!sList) {
      sList = [];
      bySurface.set(key, sList);
    }
    sList.push(record);
    const targetCard = world.cards.get(record.targetNuid);
    const parts = String(record.surface).trim().split(/\s+/);
    const last = parts.length >= 2 ? entityIdentityKey(parts[parts.length - 1]) : '';
    if (last && last !== key && isPersonalCardOrEnt(targetCard?.sig)) {
      let lList = byLastToken.get(last);
      if (!lList) {
        lList = [];
        byLastToken.set(last, lList);
      }
      lList.push(record);
    }
    if (!isPersonalCardOrEnt(targetCard?.sig)) {
      const lemmaKey = commonNounIdentityKey(record.surface, { sig: targetCard?.sig });
      if (lemmaKey) {
        let iList = byInflection.get(lemmaKey);
        if (!iList) {
          iList = [];
          byInflection.set(lemmaKey, iList);
        }
        iList.push(record);
      }
    }
  };
  for (const record of world.nuidAliases.values()) {
    addAliasRecord(record);
  }
  const linkNeighborsByNuid = new Map();
  for (const link of world.links) {
    const src = world.cards.get(link.sourceNuid);
    const tgt = world.cards.get(link.targetNuid);
    if (!src || src.deleted || !tgt || tgt.deleted) continue;
    let sN = linkNeighborsByNuid.get(src.nuid);
    if (!sN) {
      sN = [];
      linkNeighborsByNuid.set(src.nuid, sN);
    }
    if (sN.length < 8 && !sN.includes(tgt.title)) sN.push(tgt.title);
    let tN = linkNeighborsByNuid.get(tgt.nuid);
    if (!tN) {
      tN = [];
      linkNeighborsByNuid.set(tgt.nuid, tN);
    }
    if (tN.length < 8 && !tN.includes(src.title)) tN.push(src.title);
  }
  return { bySurface, byLastToken, byInflection, addAliasRecord, linkNeighborsByNuid };
}

export function collectCandidateMentionRecords(world, forms, aliasIndex, ent = null) {
  const isPersonEnt = isPersonalCardOrEnt(ent?.sig);
  if (!aliasIndex) {
    const matched = [];
    for (const record of world.nuidAliases.values()) {
      if (record.componentId !== 'mention' || !record.surface) continue;
      if (forms.some((form) => formsRelate(form, record.surface))) {
        matched.push(record);
        continue;
      }
      if (!isPersonEnt) {
        const targetCard = world.cards.get(record.targetNuid);
        if (!isPersonalCardOrEnt(targetCard?.sig)) {
          const recLemma = commonNounIdentityKey(record.surface, { sig: targetCard?.sig });
          if (
            recLemma &&
            forms.some((form) => commonNounIdentityKey(form, { sig: ent?.sig }) === recLemma)
          ) {
            matched.push(record);
          }
        }
      }
    }
    return matched;
  }
  const seen = new Set();
  const matched = [];
  const pushUnique = (list) => {
    for (const record of list ?? []) {
      if (seen.has(record.aliasNuid)) continue;
      seen.add(record.aliasNuid);
      matched.push(record);
    }
  };
  for (const form of forms) {
    const key = entityIdentityKey(form);
    if (!key) continue;
    pushUnique(aliasIndex.bySurface.get(key));
    pushUnique(aliasIndex.byLastToken.get(key));
    if (isPersonEnt) {
      const parts = String(form).trim().split(/\s+/);
      if (parts.length >= 2) {
        const last = entityIdentityKey(parts[parts.length - 1]);
        if (last) pushUnique(aliasIndex.bySurface.get(last));
      }
    }
    if (!isPersonEnt && aliasIndex.byInflection) {
      const lemmaKey = commonNounIdentityKey(form, { sig: ent?.sig });
      if (lemmaKey) pushUnique(aliasIndex.byInflection.get(lemmaKey));
    }
  }
  return matched;
}

export function chooseAliasTarget(world, ent, triples, batchNuids = new Set(), sourceDoc = 'ingest', aliasIndex = null, sourceBoxNuid = null) {
  const forms = surfaceFormsOf(ent);
  const neighbours = neighboursOfMention(ent);
  const evidenceLine = ingestEvidenceLine(ent);
  const cues = ent?.contextCues?.length
    ? ent.contextCues
    : extractContextCues(evidenceLine, ent?.name ?? '', 10);
  const scope = mentionScope(ent.sig, neighbours, cues);
  const isPersonEnt = isPersonalCardOrEnt(ent?.sig);
  const records = collectCandidateMentionRecords(world, forms, aliasIndex, ent);
  const byNuid = new Map();
  for (const record of records) {
    const card = world.cards.get(record.targetNuid);
    if (!card || card.deleted) continue;
    if (card.sig === 'SEC' || card.sig === 'CHP' || card.sig === 'PRJ' || (card.sig === 'REF' && card.tags?.includes('source-box'))) {
      continue;
    }
    if (sourceBoxNuid && card.parentPlaceNuid && card.parentPlaceNuid !== sourceBoxNuid) {
      continue;
    }
    let bucket = byNuid.get(card.nuid);
    if (!bucket) {
      bucket = { card, scopes: [], exactSurface: false, sameLemma: false };
      byNuid.set(card.nuid, bucket);
    }
    if (record.scope && !bucket.scopes.includes(record.scope)) {
      bucket.scopes.push(record.scope);
    }
    if (forms.some((form) => entityIdentityKey(form) === entityIdentityKey(record.surface))) {
      bucket.exactSurface = true;
    }
    if (!isPersonEnt && !isPersonalCardOrEnt(card.sig)) {
      const recLemma = commonNounIdentityKey(record.surface, { sig: card.sig });
      if (recLemma && forms.some((form) => commonNounIdentityKey(form, { sig: ent?.sig }) === recLemma)) {
        bucket.sameLemma = true;
      }
    }
  }

  const evaluations = [];
  for (const bucket of byNuid.values()) {
    const { card, scopes, exactSurface, sameLemma } = bucket;
    const sigRel = sigCompatibility(ent.sig, card.sig);
    if (sigRel === 'conflict') continue;
    const neighborTitles = aliasIndex?.linkNeighborsByNuid?.get(card.nuid) ?? [];
    const fallbackCues = extractContextCues(
      `${card.content ?? ''} ${neighborTitles.join(' ')}`,
      card.title ?? '',
      12,
    );
    const relation = evaluateMentionAgainstCardScopes(
      { sig: ent.sig, neighbours, contextCues: cues },
      { sig: card.sig, scopes, fallbackCues },
    );
    evaluations.push({
      nuid: card.nuid,
      card,
      relation,
      exactSurface,
      sameLemma,
      sameSourceDoc: cardSourceDocsList(card).includes(sourceDoc),
      sigRel,
    });
  }

  const supported = evaluations.filter((item) => item.relation === 'support');
  if (supported.length === 1) {
    return { action: 'attach', nuid: supported[0].nuid, scope, forms };
  }
  if (supported.length > 1) {
    const sameDocSupported = supported.filter(
      (item) => item.sameSourceDoc && (item.exactSurface || item.sameLemma),
    );
    if (sameDocSupported.length === 1) {
      return { action: 'attach', nuid: sameDocSupported[0].nuid, scope, forms };
    }
    return { action: 'candidate', nuids: supported.map((item) => item.nuid), scope, forms };
  }

  const identityCandidates = evaluations.filter((item) => item.exactSurface || item.sameLemma);
  if (identityCandidates.length === 1) {
    const only = identityCandidates[0];
    if (only.relation === 'conflict') {
      if (
        !batchNuids.has(only.nuid) &&
        !isPersonEnt &&
        !isPersonalCardOrEnt(only.card.sig) &&
        only.sameSourceDoc &&
        (only.exactSurface || only.sameLemma) &&
        only.sigRel !== 'conflict'
      ) {
        return { action: 'attach', nuid: only.nuid, scope, forms };
      }
      return { action: 'create', scope, forms };
    }
    const existingDocs = cardSourceDocsList(only.card);
    const isCrossDoc = !batchNuids.has(only.nuid) && existingDocs.length > 0 && !existingDocs.includes(sourceDoc);
    if (isCrossDoc) {
      return { action: 'candidate', nuids: [only.nuid], scope, forms };
    }
    return { action: 'attach', nuid: only.nuid, scope, forms };
  }
  if (identityCandidates.length > 1) {
    const sameDocNonConflict = identityCandidates.filter(
      (item) => item.sameSourceDoc && item.relation !== 'conflict',
    );
    if (sameDocNonConflict.length === 1) {
      return { action: 'attach', nuid: sameDocNonConflict[0].nuid, scope, forms };
    }
    return { action: 'candidate', nuids: identityCandidates.map((item) => item.nuid), scope, forms };
  }

  const nonConflictingPartial = evaluations.filter((item) => item.relation !== 'conflict');
  if (nonConflictingPartial.length > 0) {
    return { action: 'candidate', nuids: nonConflictingPartial.map((item) => item.nuid), scope, forms };
  }
  return { action: 'create', scope, forms };
}

export function noteMentionAliases(actor, batchId, targetNuid, forms, scope, aliasIndex = null, world = null) {
  for (const surface of forms) {
    rt.state.engine.commands.alias.noteSurface({ actor, batchId, targetNuid, surface, scope });
    if (aliasIndex && world) {
      const cleanSurface = String(surface ?? '').trim();
      const key = entityIdentityKey(cleanSurface);
      if (key) {
        aliasIndex.addAliasRecord({
          aliasNuid: `mention:${targetNuid}:${key}:${scope}`,
          targetNuid,
          componentId: 'mention',
          surface: cleanSurface,
          scope,
        });
      }
    }
  }
}

export function ingestEvidenceLine(ent) {
  const list = ent.evidenceSentences ?? [];
  const useful = list.find((sentence) => {
    const text = String(sentence ?? '').trim();
    return text.length >= 40 && !/^(?:figure|table|learning objectives|review questions)\b/i.test(text);
  });
  return String(useful ?? list[0] ?? '').slice(0, 400);
}

export function ingestCardFields(
  ent,
  sourceDoc = 'ingest',
  domainPack = 'world',
  { sourceTier = undefined, independentSourceId = undefined } = {},
) {
  const cleanDoc = String(sourceDoc ?? 'ingest').trim() || 'ingest';
  const effectiveTier =
    normalizeSourceTrustTier(sourceTier) ?? inferSourceTrustTier(cleanDoc, { domainPack });
  const effectiveSourceId = canonicalIndependentSourceId(cleanDoc, independentSourceId);
  const fields = {
    status: 'provisional',
    confidence_milli: String(SOURCE_TRUST_TIER_META[effectiveTier].baseConfidenceMilli),
    source_doc: cleanDoc,
    source_docs: cleanDoc,
    source_tier: effectiveTier,
    independent_sources: effectiveSourceId,
    ...(domainPack === 'science'
      ? {
        domain_pack: 'science',
        domain_category: ent.category || getCategoryForSig(ent.sig, { domainPack: 'science' }),
      }
      : {}),
  };
  if (ent.spanStart >= 0 && ent.spanEnd > ent.spanStart) {
    fields.source_start = String(ent.spanStart);
    fields.source_end = String(ent.spanEnd);
  }
  if ((ent.aliases ?? []).length > 0) {
    const cleanAliases = [...new Set(
      (ent.aliases ?? [])
        .map((a) => String(a ?? '').trim())
        .filter((a) => a && a !== ent.name),
    )];
    if (cleanAliases.length > 0) fields.aliases = cleanAliases.join(' | ');
  }
  const unsure = (ent.mergeCandidates ?? []).filter(
    (candidate) => candidate.reason !== 'accent-or-case' && candidate.reason !== 'possessive',
  );
  if (unsure.length > 0) {
    fields.merge_candidates = unsure.map((candidate) => `${candidate.name} (${candidate.reason})`).join(' | ');
  }
  return fields;
}

export async function rollbackIngestBatch(actor, batchId, createdNuids) {
  let undone = false;
  try {
    const undo = rt.state.engine.commands.change.undo({
      worldId: 'default',
      actor,
      targetId: batchId,
      cascade: true,
    });
    undone = Boolean(undo?.ok);
  } catch {
    undone = false;
  }
  if (!undone) {
    for (const nuid of createdNuids) {
      try {
        rt.state.engine.commands.card.update({
          actor,
          nuid,
          patch: {
            tags: ['ingested', 'incomplete'],
            fields: { ingest_status: 'incomplete', ingest_batch: batchId },
          },
        });
      } catch {
        // The card may already be gone.
      }
    }
  }
  resetNuidAllocator();
  return undone;
}

export function toLiveGraphCardNode(card, domainPack = resolveActiveDomainPack()) {
  if (!card || card.deleted) return null;
  const sig = String(card.sig || 'CPT').trim().toUpperCase();
  const info = ALL_RECOGNIZED_SIGILS[sig];
  const resolvedPack =
    card.fields?.domain_pack === 'science' || card.fields?.domain_pack === 'world'
      ? card.fields.domain_pack
      : domainPack;
  const category =
    card.fields?.domain_category ||
    (resolvedPack === 'science'
      ? getCategoryForSig(sig, { domainPack: 'science' })
      : info?.category ?? 'General Purpose');
  return {
    id: card.nuid,
    nuid: card.nuid,
    synsetId: card.fields?.cpt_synset_id ?? null,
    label: card.title,
    kind: 'card',
    sig,
    sigLabel: info?.label ?? sig,
    category,
    boundaryState: card.boundary?.state ?? 'open',
    clearance: card.boundary?.clearance ?? 'public',
    summary: String(card.content || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    tags: Array.isArray(card.tags) ? card.tags.slice(0, 8) : [],
    completenessPct: 50,
    isStub: false,
    isProvisional: isProvisionalCoinedCard(card),
    provisionalScore: isProvisionalCoinedCard(card) ? Math.max(1, Math.trunc(Number(card.fields?.provisional_score ?? 1))) : 0,
    hasTbd: cardHasTbd(card),
    whisperCount: 0,
    whisperSummaries: [],
    degree: 0,
    liveBatch: true,
  };
}

export function toLiveGraphEdge(link) {
  if (!link || !link.sourceNuid || !link.targetNuid || link.sourceNuid === link.targetNuid) return null;
  return {
    id: link.id,
    source: link.sourceNuid,
    target: link.targetNuid,
    kind: 'vault_link',
    axis: link.axis ?? 'associative',
    direction: link.direction ?? (link.isBidirectional ? 'bidirectional' : 'forward'),
    relation: link.relationshipType || 'relates_to',
    isSecret: Boolean(link.isSecret),
  };
}

export async function runIngestion(
  rawText,
  {
    actor = 'creator:odin',
    sourceDoc = 'ingest',
    domainPack = undefined,
    sourceTier = undefined,
    independentSourceId = undefined,
    manageJob = true,
    createSourceBox = undefined,
    deferSave = false,
  } = {},
) {
  const runningJob = jobs.getActiveJob();
  const ownsJob = manageJob && !runningJob;
  const job = ownsJob
    ? startActiveJob('ingest', 'reading_text', { message: `Ingesting ${String(sourceDoc ?? 'ingest')}` })
    : runningJob;
  const startEpoch = rt.sessionEpoch;
  const startEngine = rt.state.engine;
  const cleanSourceDoc = String(sourceDoc ?? 'ingest').trim() || 'ingest';
  const effectiveDomainPack = resolveActiveDomainPack(domainPack, cleanSourceDoc, rawText);
  const effectiveSourceTier =
    normalizeSourceTrustTier(sourceTier) ??
    inferSourceTrustTier(cleanSourceDoc, { domainPack: effectiveDomainPack });
  const effectiveSourceId = canonicalIndependentSourceId(cleanSourceDoc, independentSourceId);
  rt.state.rawText = rawText.length > 250000 ? rawText.slice(0, 4000) : rawText;
  const world = startEngine.store.getWorld('default');
  const batchId = `ingest-${Date.now().toString(36)}`;
  const createdNuids = [];
  const updatedNuids = [];
  let arenaMark = null;
  let beliefsWritten = 0;
  let linkedSvoCount = 0;
  let lastYieldAt = Date.now();
  const checkStop = () => {
    if (job?.stopRequested) throw new JobStoppedError('Ingest stopped by user');
    if (rt.sessionEpoch !== startEpoch || rt.state.engine !== startEngine) {
      throw new Error('Ingest aborted because workspace session switched.');
    }
  };
  const maybeYield = async (phase) => {
    checkStop();
    if (Date.now() - lastYieldAt < JOB_YIELD_MS) return;
    updateActiveJob(job, { phase, cardsSoFar: createdNuids.length + updatedNuids.length, linksSoFar: linkedSvoCount });
    flushGraphBatch(job, false);
    await yieldEventLoop();
    lastYieldAt = Date.now();
    checkStop();
  };
  try {
    let analyzed;
    if (rawText.length > 4000) {
      analyzed = await analyzeProseOffThread(rawText, {
        maxChunkChars: 16000,
        sourceDoc: cleanSourceDoc,
        domainPack: effectiveDomainPack,
        job,
        onProgress: (info) => {
          updateActiveJob(job, { phase: 'reading_text', chunksDone: info.chunksDone, totalChunks: info.totalChunks });
        },
      });
    } else {
      await yieldEventLoop();
      analyzed = analyzeProseWithSaga(rawText, { sourceDoc: cleanSourceDoc, domainPack: effectiveDomainPack });
    }
    checkStop();
    lastYieldAt = Date.now();
    const entities = analyzed.entities ?? [];
    const triples = analyzed.svoTriples ?? [];
    const taxonomicAssertions = analyzed.taxonomicAssertions ?? [];
    const coinedUnknownNouns = analyzed.coinedUnknownNouns ?? [];
    const sentenceCount = analyzed.sentenceCount ?? 0;
    const ingestion = analyzed.ingestion ?? null;
    const loreHint = String(analyzed.loreScriptContext ?? '').slice(0, 4000);
    analyzed = null;
    const discoveryHints = discoverVocabularyFromProse(rawText.slice(0, 32000), {
      sourceDoc: cleanSourceDoc,
      lexicon: getDefaultYggdrasilLexicon(),
      maxWords: 30,
    });

    rt.state.textacy = {
      sentenceCount,
      ingestion,
      entityCount: entities.length,
      svoCount: triples.length,
    };

    const beliefSource = {
      entities: entities.map((ent) => ({
        name: ent.name,
        confidence: ent.confidence,
        spanStart: ent.spanStart,
        spanEnd: ent.spanEnd,
      })),
      svoTriples: triples.map((svo) => ({
        subject: svo.subject,
        object: svo.object,
        predicate: svo.predicate,
        confidence: svo.confidence,
        spanStart: svo.spanStart,
        spanEnd: svo.spanEnd,
      })),
    };
    let factsWithSpan = 0;
    const factsTotal = beliefSource.entities.length + beliefSource.svoTriples.length;
    for (const row of [...beliefSource.entities, ...beliefSource.svoTriples]) {
      if (row.spanStart >= 0 && row.spanEnd > row.spanStart) factsWithSpan += 1;
    }
    const activeLedger = ensureBeliefLedger();
    arenaMark = activeLedger.checkpoint();
    beliefsWritten = commitSagaBeliefs(beliefSource, cleanSourceDoc, {
      sourceTier: effectiveSourceTier,
      independentSourceId: effectiveSourceId,
      domainPack: effectiveDomainPack,
    });

    const failAfter = Number(process.env.ODIN_INGEST_FAIL_AFTER ?? '');
    const batchNuids = new Set();
    const aliasIndex = buildMentionAliasIndex(world);
    const shouldBoxSource = createSourceBox === true || (createSourceBox !== false && rawText.length >= 600);
    let sourceBoxNuid = null;
    const passageNuids = [];
    if (shouldBoxSource) {
      const boxRes = ensureSourceBoxCard(rt.state.engine, world, cleanSourceDoc, {
        actor,
        batchId,
        rootAnchorNuid: ROOT_ANCHOR_NUID,
        allocateNextNuid,
        makeUniqueLinkId,
        hasDuplicateLink,
      });
      sourceBoxNuid = boxRes.nuid;
      if (boxRes.created) createdNuids.push(boxRes.nuid);
    }
    updateActiveJob(job, { phase: 'creating_cards' });
    for (const ent of entities) {
      await maybeYield('creating_cards');
      if (!ent?.name || isJunkEntityName(ent.name)) continue;
      const evidence = ingestEvidenceLine(ent);
      const fields = ingestCardFields(ent, cleanSourceDoc, effectiveDomainPack, {
        sourceTier: effectiveSourceTier,
        independentSourceId: effectiveSourceId,
      });
      const entBelief = activeLedger.getBelief(ent.name, 'identity');
      if (entBelief) {
        fields.confidence_milli = String(entBelief.confidenceMilli);
        fields.source_tier = entBelief.dominantTier;
        fields.independent_sources = String(entBelief.independentSourceCount);
      }
      const decision = chooseAliasTarget(world, ent, triples, batchNuids, cleanSourceDoc, aliasIndex, sourceBoxNuid);
      if (decision.action === 'candidate') {
        const names = decision.nuids.map((nuid) => world.cards.get(nuid)?.title).filter(Boolean);
        fields.merge_candidates = [...new Set([...names, ...(fields.merge_candidates ? fields.merge_candidates.split(' | ') : [])])].filter(Boolean).join(' | ');
      }
      if (decision.action === 'attach') {
        const existing = world.cards.get(decision.nuid);
        if (existing && !existing.deleted) {
          const existingTokens = String(existing.title ?? '').split(/\s+/).filter(Boolean).length;
          const nextTokens = String(ent.name).split(/\s+/).filter(Boolean).length;
          let nextTitle = nextTokens > existingTokens ? ent.name : existing.title;
          if (
            nextTokens === existingTokens &&
            !isPersonalCardOrEnt(existing.sig) &&
            !isPersonalCardOrEnt(ent.sig)
          ) {
            const existingLemma = commonNounIdentityKey(existing.title, { sig: existing.sig });
            const nextLemma = commonNounIdentityKey(ent.name, { sig: ent.sig });
            if (existingLemma && existingLemma === nextLemma) {
              nextTitle = preferSingularCommonTitle(existing.title, ent.name, { sig: existing.sig });
            }
          }
          const hasSpan = Number(existing.fields?.source_start ?? -1) >= 0;
          const existingDocs = cardSourceDocsList(existing);
          const isNewDoc = !existingDocs.includes(cleanSourceDoc);
          const prevSources = String(existing.fields?.independent_sources ?? '')
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean);
          if (!prevSources.includes(effectiveSourceId)) prevSources.push(effectiveSourceId);
          const prevTier = normalizeSourceTrustTier(existing.fields?.source_tier);
          const bestTier =
            prevTier && SOURCE_TRUST_TIER_META[prevTier].rank > SOURCE_TRUST_TIER_META[effectiveSourceTier].rank
              ? prevTier
              : effectiveSourceTier;
          const nextFields = {
            ...fields,
            source_doc: existing.fields?.source_doc ? String(existing.fields.source_doc) : cleanSourceDoc,
            source_docs: mergeSourceDocsField(existing, cleanSourceDoc),
            source_tier: bestTier,
            independent_sources: prevSources.join(' | '),
            mention_count: String(Number(existing.fields?.mention_count ?? 1) + 1),
          };
          if (existing.fields?.domain_pack && !nextFields.domain_pack) {
            nextFields.domain_pack = String(existing.fields.domain_pack);
          }
          if (existing.fields?.domain_category && !nextFields.domain_category) {
            nextFields.domain_category = String(existing.fields.domain_category);
          }
          const mergedAliases = [
            ...String(existing.fields?.aliases ?? '').split(' | '),
            ...String(fields.aliases ?? '').split(' | '),
            existing.title,
            ent.name,
            ...(ent.aliases ?? []),
          ]
            .map((s) => String(s ?? '').trim())
            .filter((s) => s && s !== nextTitle);
          if (mergedAliases.length > 0) {
            nextFields.aliases = [...new Set(mergedAliases)].join(' | ');
          }
          if (hasSpan) {
            nextFields.source_start = String(existing.fields.source_start);
            nextFields.source_end = String(existing.fields.source_end);
          }
          if (existing.fields?.merge_candidates || fields.merge_candidates) {
            const mergedCands = [
              ...String(existing.fields?.merge_candidates ?? '').split(' | '),
              ...String(fields.merge_candidates ?? '').split(' | '),
            ].map((s) => s.trim()).filter(Boolean);
            if (mergedCands.length > 0) {
              nextFields.merge_candidates = [...new Set(mergedCands)].join(' | ');
            }
          }
          const nextContent = appendAttributedEvidence(existing.content, evidence, cleanSourceDoc, isNewDoc);
          rt.state.engine.commands.card.update({
            actor,
            nuid: existing.nuid,
            batchId,
            mode: 'discovery',
            patch: {
              title: nextTitle,
              content: nextContent,
              fields: nextFields,
            },
          });
          noteMentionAliases(
            actor,
            batchId,
            existing.nuid,
            [existing.title, nextTitle, ...decision.forms],
            decision.scope,
            aliasIndex,
            world,
          );
          batchNuids.add(existing.nuid);
          if (!updatedNuids.includes(existing.nuid)) updatedNuids.push(existing.nuid);
          if (job) {
            job.cardsSoFar = createdNuids.length + updatedNuids.length;
            const liveUpdated = toLiveGraphCardNode(world.cards.get(existing.nuid), effectiveDomainPack);
            if (liveUpdated && queueGraphItems(job, { cards: [liveUpdated] })) {
              await yieldEventLoop();
              lastYieldAt = Date.now();
              checkStop();
            }
          }
          continue;
        }
      }
      const nuid = allocateNextNuid(world, 'ODIN', ent.sig, ent.name, 'SYD');
      const initialContent = evidence && cleanSourceDoc !== 'ingest' ? `[${cleanSourceDoc}] ${evidence}` : evidence;
      rt.state.engine.commands.card.create({
        actor,
        batchId,
        mode: 'discovery',
        card: {
          nuid,
          title: ent.name,
          sig: ent.sig,
          type: ent.sig,
          ...(sourceBoxNuid ? { parentPlaceNuid: sourceBoxNuid } : {}),
          tags: ['ingested', String(ent.sig ?? 'cpt').toLowerCase()],
          content: initialContent,
          fields,
        },
      });
      noteMentionAliases(actor, batchId, nuid, decision.forms, decision.scope, aliasIndex, world);
      batchNuids.add(nuid);
      createdNuids.push(nuid);
      if (job) {
        job.cardsSoFar = createdNuids.length + updatedNuids.length;
        const liveCreated = toLiveGraphCardNode(world.cards.get(nuid), effectiveDomainPack);
        if (liveCreated && queueGraphItems(job, { cards: [liveCreated] })) {
          await yieldEventLoop();
          lastYieldAt = Date.now();
          checkStop();
        }
      }
      if (Number.isFinite(failAfter) && failAfter > 0 && createdNuids.length >= failAfter) {
        throw new Error(`Ingest stopped after ${createdNuids.length} cards`);
      }
    }

    if (sourceBoxNuid) {
      const passages = materializePassageCardsForSource(rt.state.engine, world, rawText, cleanSourceDoc, sourceBoxNuid, {
        actor,
        batchId,
        allocateNextNuid,
        makeUniqueLinkId,
        hasDuplicateLink,
      });
      for (const p of passages) {
        passageNuids.push(p.nuid);
        createdNuids.push(p.nuid);
      }
      linkPassagesToMentionedEntities(rt.state.engine, world, passages, Array.from(batchNuids), {
        actor,
        batchId,
        makeUniqueLinkId,
        hasDuplicateLink,
      });
    }

    let ingestSigSeeded = 0;
    for (const tid of createdNuids) {
      if (ingestSigSeeded >= 6) break;
      const tc = world.cards.get(tid);
      if (!tc || tc.deleted || isSystemProtectedCard(tc) || isLexicalConceptCard(tc) || isProvisionalCoinedCard(tc)) continue;
      if (tc.tags?.includes('source-box') || tc.tags?.includes('source-passage') || tc.tags?.includes('odin-task')) continue;
      const harvestedSig = harvestMissingSigFieldWhispers(actor || 'creator:odin', 'creator', {
        targetNuid: tid,
        maxPerCard: 2,
        maxTotal: 2,
      });
      if (harvestedSig.length > 0) ingestSigSeeded += 1;
    }

    {
      const lex = getDefaultYggdrasilLexicon();
      const learningFrozen = Boolean(rt.state.situationalCortex?.isFrozen?.());
      const coinedCandidates = new Map();
      const lowerWindow = rawText.slice(0, 64000);
      const registerCoinedCandidate = (rawWord, count, sampleSentence) => {
        const word = String(rawWord ?? '').trim().toLowerCase();
        if (!/^[a-z]{3,24}$/.test(word)) return;
        if (CHAT_STOPWORDS.has(word) || isReservedSigOrSystemRef(word, { strictUppercaseSig: false })) return;
        if (isJunkEntityName(word)) return;
        if (!isCoinedLowercaseUnknownNoun(word, lex)) return;
        if (aliasIndex.byKey?.has(entityIdentityKey(word))) return;
        const verbLemma = lemmatizeVerb(word, { lexicon: lex });
        if (verbLemma !== word && (lex.lookupWordProfile(verbLemma) || lex.lookupSynsetsForWord(verbLemma).some((s) => s.status !== 'tbd'))) return;
        // Require at least one lowercase occurrence in prose so Capitalized proper names (e.g. Freud) never coin
        const hasLowerOccurrence = new RegExp(`(?:^|[^A-Za-z])${word}(?:[^A-Za-z]|$)`).test(lowerWindow);
        if (!hasLowerOccurrence) return;
        const prev = coinedCandidates.get(word);
        const safeCount = Math.max(1, Math.trunc(Number(count ?? 1)));
        const cleanSample = String(sampleSentence ?? '').trim();
        if (prev) {
          prev.count = Math.max(prev.count, safeCount);
          if (!prev.sampleSentence && cleanSample) prev.sampleSentence = cleanSample;
        } else {
          coinedCandidates.set(word, { word, count: safeCount, sampleSentence: cleanSample });
        }
      };
      for (const c of coinedUnknownNouns) {
        registerCoinedCandidate(c?.word, c?.count, c?.sampleSentence);
      }
      for (const dw of discoveryHints?.words ?? []) {
        registerCoinedCandidate(dw?.word, dw?.frequency ?? dw?.count, dw?.contexts?.[0]);
      }

      if (coinedCandidates.size > 0) {
        const existingByLowerTitle = new Map();
        let activeProvisionalCount = 0;
        for (const card of world.cards.values()) {
          if (!card || card.deleted) continue;
          if (isProvisionalCoinedCard(card)) activeProvisionalCount += 1;
          const titleLow = String(card.title ?? '').trim().toLowerCase();
          if (titleLow && !existingByLowerTitle.has(titleLow)) {
            existingByLowerTitle.set(titleLow, card);
          }
        }

        for (const cand of coinedCandidates.values()) {
          const existing = existingByLowerTitle.get(cand.word);
          if (existing) {
            const isCold =
              String(existing.fields?.cold_storage ?? '').trim().toLowerCase() === 'true' ||
              (existing.tags ?? []).some((t) => String(t).toLowerCase() === 'cold-storage');
            if (isProvisionalCoinedCard(existing)) {
              const prevSources = String(existing.fields?.independent_sources ?? '')
                .split('|')
                .map((s) => s.trim())
                .filter((s) => s && !/^\d+$/.test(s));
              const isNewIndSource = !prevSources.includes(effectiveSourceId);
              if (isNewIndSource) prevSources.push(effectiveSourceId);
              const prevScore = Math.max(1, Math.trunc(Number(existing.fields?.provisional_score ?? 1)));
              const nextScore = isNewIndSource ? prevScore + 1 : prevScore;
              const prevMentions = Math.max(1, Math.trunc(Number(existing.fields?.mention_count ?? 1)));
              const nextMentions = prevMentions + cand.count;
              const mergedSourceDocs = mergeSourceDocsField(existing, cleanSourceDoc);
              const shouldPromote =
                !learningFrozen &&
                nextScore >= PROVISIONAL_PROMOTION_THRESHOLD &&
                prevSources.length >= PROVISIONAL_MIN_SUPPORT_SOURCES;
              const nextTags = shouldPromote
                ? [...new Set([...(existing.tags ?? []).filter((t) => t !== 'provisional-coined'), 'ingested', 'provisional-promoted'])]
                : [...new Set([...(existing.tags ?? []), 'provisional-coined'])];
              const nextFields = {
                ...(existing.fields ?? {}),
                status: shouldPromote ? 'asserted' : 'provisional',
                provisional_coined: shouldPromote ? 'false' : 'true',
                ...(shouldPromote ? { provisional_promoted: 'true' } : {}),
                provisional_score: String(nextScore),
                mention_count: String(nextMentions),
                source_doc: existing.fields?.source_doc ? String(existing.fields.source_doc) : cleanSourceDoc,
                source_docs: mergedSourceDocs,
                independent_sources: prevSources.join(' | '),
                confidence_milli: shouldPromote ? '850' : String(existing.fields?.confidence_milli ?? '350'),
              };
              rt.state.engine.commands.card.update({
                actor,
                batchId,
                mode: 'discovery',
                nuid: existing.nuid,
                replaceFields: false,
                patch: {
                  tags: nextTags,
                  fields: nextFields,
                },
              });
              updatedNuids.push(existing.nuid);
              if (shouldPromote) activeProvisionalCount = Math.max(0, activeProvisionalCount - 1);
            } else if (!isCold) {
              continue;
            }
          } else if (activeProvisionalCount < PROVISIONAL_CARD_CAP) {
            const nuid = allocateNextNuid(world, 'ODIN', 'CPT', cand.word, 'SYD');
            const initialBody = cand.sampleSentence
              ? (cleanSourceDoc !== 'ingest' ? `[${cleanSourceDoc}] ${cand.sampleSentence}` : cand.sampleSentence)
              : (cleanSourceDoc !== 'ingest' ? `[${cleanSourceDoc}] Provisional coined term "${cand.word}".` : `Provisional coined term "${cand.word}".`);
            rt.state.engine.commands.card.create({
              actor,
              batchId,
              mode: 'discovery',
              card: {
                nuid,
                title: cand.word,
                sig: 'CPT',
                type: 'CPT',
                ...(sourceBoxNuid ? { parentPlaceNuid: sourceBoxNuid } : {}),
                tags: ['provisional-coined', 'cpt'],
                content: initialBody,
                fields: {
                  status: 'provisional',
                  provisional_coined: 'true',
                  provisional_score: '1',
                  mention_count: String(cand.count),
                  source_doc: cleanSourceDoc,
                  source_docs: cleanSourceDoc,
                  independent_sources: effectiveSourceId,
                  confidence_milli: '350',
                },
              },
            });
            const createdCard = world.cards.get(nuid);
            if (createdCard) existingByLowerTitle.set(cand.word, createdCard);
            activeProvisionalCount += 1;
            createdNuids.push(nuid);
          }
        }
      }
    }

    const ensureEndpoint = (rawName, otherName, spanStart, spanEnd, sentenceText = '') => {
      const clean = String(rawName ?? '').trim();
      if (!clean || isJunkEntityName(clean)) return null;
      const existingDirect = findCardByRef(world, clean);
      if (existingDirect && !existingDirect.deleted && isProvisionalCoinedCard(existingDirect)) {
        return existingDirect.nuid;
      }
      const inferredSig = chooseIngestSig(clean, sentenceText, { domainPack: effectiveDomainPack });
      const stubCues = extractContextCues(`${otherName ?? ''} ${sentenceText ?? ''}`, clean, 8);
      const stub = {
        name: clean,
        sig: inferredSig,
        aliases: [],
        contextCues: stubCues,
        actionsPerformed: otherName ? [{ target: otherName }] : [],
      };
      const decision = chooseAliasTarget(world, stub, [], batchNuids, cleanSourceDoc, aliasIndex, sourceBoxNuid);
      if (decision.action === 'attach') {
        const existingCard = world.cards.get(decision.nuid);
        if (existingCard && !existingCard.deleted && entityIdentityKey(existingCard.title) !== entityIdentityKey(clean)) {
          noteMentionAliases(actor, batchId, decision.nuid, [clean], decision.scope, aliasIndex, world);
        }
        return decision.nuid;
      }
      // Do not materialize vague lowercase non-entity copula complements as standalone TBD stub cards
      if (/^[a-z]/.test(clean) && clean.split(/\s+/).length >= 2 && inferredSig === 'CPT') {
        return null;
      }
      const nuid = allocateNextNuid(world, 'ODIN', inferredSig, clean, 'SYD');
      const edgeFields = edgeIntroducedCardFields(rawText, clean, {
        sourceDoc: cleanSourceDoc,
        start: spanStart,
        end: spanEnd,
      });
      edgeFields.source_docs = cleanSourceDoc;
      if (decision.action === 'candidate') {
        const names = decision.nuids.map((id) => world.cards.get(id)?.title).filter(Boolean);
        if (names.length > 0) edgeFields.merge_candidates = [...new Set(names)].join(' | ');
      }
      rt.state.engine.commands.card.create({
        actor,
        batchId,
        mode: 'discovery',
        card: {
          nuid,
          title: clean,
          sig: inferredSig,
          type: inferredSig,
          ...(sourceBoxNuid ? { parentPlaceNuid: sourceBoxNuid } : {}),
          tags: ['ingested', 'tbd', inferredSig.toLowerCase()],
          content: `Node introduced via edge reference "${clean}".`,
          fields: edgeFields,
        },
      });
      noteMentionAliases(actor, batchId, nuid, [clean], decision.scope, aliasIndex, world);
      batchNuids.add(nuid);
      createdNuids.push(nuid);
      if (job) {
        job.cardsSoFar = createdNuids.length + updatedNuids.length;
        const liveEndpoint = toLiveGraphCardNode(world.cards.get(nuid), effectiveDomainPack);
        if (liveEndpoint) queueGraphItems(job, { cards: [liveEndpoint] });
      }
      return nuid;
    };

    if (flushGraphBatch(job, true)) {
      await yieldEventLoop();
      lastYieldAt = Date.now();
      checkStop();
    }
    updateActiveJob(job, { phase: 'linking_ideas' });
    for (const svo of triples) {
      await maybeYield('linking_ideas');
      const srcNuid = ensureEndpoint(svo.subject, svo.object, svo.spanStart, svo.spanEnd, svo.sentence);
      const tgtNuid = ensureEndpoint(svo.object, svo.subject, svo.spanStart, svo.spanEnd, svo.sentence);
      if (!srcNuid || !tgtNuid || srcNuid === tgtNuid) continue;
      const rel = String(svo.predicate || 'related_to').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const axis = normalizeContainmentAxis(classifyEdgeVerbToAxis(rel));
      if (hasDuplicateLink(world, srcNuid, tgtNuid, rel, 'forward', axis)) continue;
      const linkObj = {
        id: makeUniqueLinkId('lnk-svo'),
        sourceNuid: srcNuid,
        targetNuid: tgtNuid,
        relationshipType: rel,
        direction: 'forward',
        axis,
        isBidirectional: false,
      };
      rt.state.engine.commands.link.create({
        actor,
        batchId,
        mode: 'discovery',
        link: linkObj,
      });
      linkedSvoCount += 1;
      if (job) {
        job.linksSoFar = linkedSvoCount;
        const liveEdge = toLiveGraphEdge(linkObj);
        if (liveEdge && queueGraphItems(job, { links: [liveEdge] })) {
          await yieldEventLoop();
          lastYieldAt = Date.now();
          checkStop();
        }
      }
    }
    flushGraphBatch(job, true);

    let loreExecInfo = null;
    if (/(?:>>|<<|@(?:CONCEPT|TASK|METHOD|ACT|FORK|SCOPE|FSM|BAYES|CONSTRAINT|RSP))/.test(rawText)) {
      const core = getSessionCore();
      const exec = core.executeLoreScriptProgram(rawText, { commitConcepts: false });
      const mat = applyLoreScriptFromEntry(core, exec, { actor, batchId, source: rawText, speculative: true });
      if (mat.skipped) rt.state.coreNeedsFullSync = true;
      if (exec.program.ok && exec.program.bundle.actions.length > 0 && !mat.skipped) {
        core.actionRegistry.syncToWorld(world);
      }
      loreExecInfo = {
        conceptsCommitted: mat.conceptsCommitted.length,
        persistedEdges: mat.persistedEdges,
        createdCardNuids: mat.createdCardNuids,
        skipped: mat.skipped,
        reason: mat.reason,
      };
    }

    const focalNuid = getFocalNuid(world);
    const focalCard = world.cards.get(focalNuid);
    const ctx = focalCard && rawText.length <= 80000
      ? rt.state.engine.queries.context.loreContext({
        focalNuid,
        observer: 'creator:odin',
        role: 'creator',
        purpose: 'writing',
      })
      : { text: '' };

    rt.state.compression = computeCompressionMetrics(rawText.length > 80000 ? rawText.slice(0, 8000) : rawText, ctx.text, loreHint);
    if (rt.state.extrapolationLedger) {
      const learningFrozen = Boolean(rt.state.situationalCortex?.isFrozen?.());
      const recheckTriples = [];
      for (const t of triples) {
        if (!t?.subject || !t?.predicate || !t?.object) continue;
        const predName = String(t.predicate).trim().toLowerCase().replace(/\s+/g, '_');
        recheckTriples.push({
          subject: t.subject,
          predicate: predName,
          object: t.object,
          negated: Boolean(t.negated),
          kind: 'fact_triple',
        });
      }
      for (const ta of taxonomicAssertions) {
        if (!ta?.subject || !ta?.parent) continue;
        recheckTriples.push({
          subject: ta.subject,
          predicate: 'is_a',
          object: ta.parent,
          negated: Boolean(ta.negated),
          kind: 'fact_triple',
        });
      }
      for (const ent of entities) {
        if (!ent?.name || !ent?.sig) continue;
        recheckTriples.push({
          subject: ent.name,
          predicate: 'predicted_sig',
          object: String(ent.sig).trim().toLowerCase(),
          kind: 'category_guess',
        });
      }
      if (recheckTriples.length > 0) {
        const extrapRes = rt.state.extrapolationLedger.recheckPredictionsAgainstTriples(recheckTriples, world.tick);
        if (!learningFrozen) {
          for (const cPred of extrapRes.confirmed) {
            rt.state.ymirCalibrationTally.record(cPred.confidenceMilli, true, 'extrapolation');
          }
          for (const rPred of extrapRes.refuted) {
            rt.state.ymirCalibrationTally.record(rPred.confidenceMilli, false, 'extrapolation');
          }
        }
      }

      // Record new checkable open predictions from this ingest AFTER rechecking prior predictions.
      let recordedThisIngest = 0;
      const maxPerIngest = 24;
      for (const nid of createdNuids) {
        if (recordedThisIngest >= maxPerIngest) break;
        const card = world.cards.get(nid);
        if (!card || card.deleted || card.nuid === ROOT_ANCHOR_NUID) continue;
        if (card.tags?.includes('source-box') || card.tags?.includes('source-passage') || isProvisionalCoinedCard(card)) continue;
        const subj = String(card.title ?? '').trim().toLowerCase();
        const sigLow = String(card.sig ?? 'cpt').trim().toLowerCase();
        if (!subj || subj.length < 2) continue;
        const pid = `pred:ingest:sig:${subj.replace(/[^a-z0-9_]+/g, '_')}:${sigLow}`;
        rt.state.extrapolationLedger.recordPrediction({
          id: pid,
          kind: 'category_guess',
          source: 'ingest',
          subject: subj,
          expectedPredicate: 'predicted_sig',
          expectedObject: sigLow,
          justifyingMentionIds: [card.nuid],
          confidenceMilli: Number(card.fields?.confidence_milli ?? 580) || 580,
          createdTick: world.tick,
        });
        recordedThisIngest += 1;
      }
      for (const ta of taxonomicAssertions) {
        if (recordedThisIngest >= maxPerIngest) break;
        if (!ta?.subject || !ta?.parent || ta.negated) continue;
        const subj = String(ta.subject).trim().toLowerCase();
        const obj = String(ta.parent).trim().toLowerCase();
        if (!subj || !obj || subj === obj) continue;
        const pid = `pred:ingest:isa:${subj.replace(/[^a-z0-9_]+/g, '_')}:${obj.replace(/[^a-z0-9_]+/g, '_')}`;
        rt.state.extrapolationLedger.recordPrediction({
          id: pid,
          kind: 'fact_triple',
          source: 'ingest',
          subject: subj,
          expectedPredicate: 'is_a',
          expectedObject: obj,
          justifyingMentionIds: [sourceBoxNuid || batchId],
          confidenceMilli: 640,
          createdTick: world.tick,
        });
        recordedThisIngest += 1;
      }
      for (const t of triples) {
        if (recordedThisIngest >= maxPerIngest) break;
        if (!t?.subject || !t?.predicate || !t?.object || t.negated) continue;
        const subj = String(t.subject).trim().toLowerCase();
        const predName = String(t.predicate).trim().toLowerCase().replace(/\s+/g, '_');
        const obj = String(t.object).trim().toLowerCase();
        if (!subj || !predName || !obj || subj === obj) continue;
        const pid = `pred:ingest:rel:${subj.replace(/[^a-z0-9_]+/g, '_')}:${predName.replace(/[^a-z0-9_]+/g, '_')}:${obj.replace(/[^a-z0-9_]+/g, '_')}`;
        rt.state.extrapolationLedger.recordPrediction({
          id: pid,
          kind: 'fact_triple',
          source: 'ingest',
          subject: subj,
          expectedPredicate: predName,
          expectedObject: obj,
          justifyingMentionIds: [sourceBoxNuid || batchId],
          confidenceMilli: 610,
          createdTick: world.tick,
        });
        recordedThisIngest += 1;
      }
      rt.state.extrapolationLedger.prune(world.tick);
    }
    rt.state.stage = 'ingested';
    if (!deferSave) {
      syncWorldAndPersist({ saveLexicon: Boolean(loreExecInfo?.conceptsCommitted) });
    }

    const cardsWithSpan = [...world.cards.values()].filter((card) => !card.deleted && Number(card.fields?.source_start ?? -1) >= 0).length;
    recordTrace(
      'Textacy + Muninn',
      'ingested',
      `Ingested ${createdNuids.length} new entities, updated ${updatedNuids.length}, ${linkedSvoCount} SVO links, ${beliefsWritten} beliefs [tier=${effectiveSourceTier}] (-${rt.state.compression.tokenSavingsPct}% tokens).`,
    );

    if (ownsJob) {
      finishActiveJob(job, 'completed', {
        cardsSoFar: createdNuids.length + updatedNuids.length,
        linksSoFar: linkedSvoCount,
        message: `Ingest complete: ${createdNuids.length} new cards, ${linkedSvoCount} links.`,
      });
    }
    return {
      batchId,
      sourceBoxNuid,
      passageNuids,
      domainPack: effectiveDomainPack,
      sourceTier: effectiveSourceTier,
      independentSourceId: effectiveSourceId,
      createdNuids,
      updatedNuids,
      linkedSvoCount,
      loreExecInfo,
      beliefsWritten,
      factsTotal,
      factsWithSpan,
      cardsWithSpan,
      sentenceCount,
      ingestion,
    };
  } catch (err) {
    const stopped = Boolean(err?.isJobStopped);
    const stillSameSession = rt.sessionEpoch === startEpoch && rt.state.engine === startEngine;
    const nothingWrittenYet = createdNuids.length === 0 && updatedNuids.length === 0 && linkedSvoCount === 0;
    const undone = !stillSameSession
      ? false
      : nothingWrittenYet
        ? (resetNuidAllocator(), true)
        : await rollbackIngestBatch(actor, batchId, createdNuids);
    if (stillSameSession && arenaMark && rt.state.beliefLedger?.rollback) {
      try { rt.state.beliefLedger.rollback(arenaMark); } catch { /* the belief ledger rollback is best-effort */ }
    } else if (stillSameSession && arenaMark?.arenaMark && rt.state.factArena?.rollback) {
      try { rt.state.factArena.rollback(arenaMark.arenaMark); } catch { /* the belief table is best-effort */ }
    }
    if (ownsJob) {
      finishActiveJob(job, stopped ? 'stopped' : 'failed', {
        stopped,
        rolledBack: undone,
        message: stopped
          ? undone
            ? 'Ingest stopped. The partial batch was rolled back.'
            : 'Ingest stopped. Partial cards were marked incomplete.'
          : `Ingest failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
    if (stopped) {
      recordTrace('Textacy + Muninn', 'stopped', `Ingest stopped by user; batch ${batchId} ${undone ? 'rolled back' : 'marked incomplete'}.`);
      return {
        stopped: true,
        rolledBack: undone,
        createdNuids: [],
        updatedNuids: [],
        linkedSvoCount: 0,
        loreExecInfo: null,
        beliefsWritten: 0,
        factsTotal: 0,
        factsWithSpan: 0,
        cardsWithSpan: 0,
        sentenceCount: 0,
        ingestion: null,
      };
    }
    if (err && typeof err === 'object') err.ingestRolledBack = undone;
    throw err;
  }
}

export function mentionAliases() {
  const world = rt.state.engine.store.getWorld('default');
  return [...world.nuidAliases.values()]
    .filter((alias) => alias.componentId === 'mention')
    .map((alias) => ({
      surface: alias.surface,
      scope: alias.scope,
      targetNuid: alias.targetNuid,
      mark: alias.mark,
    }));
}

export function vaultCardTitles() {
  const world = rt.state.engine.store.getWorld('default');
  return [...world.cards.values()].filter((card) => !card.deleted).map((card) => ({
    nuid: card.nuid,
    title: card.title,
    sig: card.sig,
    tags: card.tags,
    content: card.content,
    fields: card.fields,
  }));
}

export function getRawUnknownGapScan({ maxUnknowns = 50, includePromoted = false } = {}) {
  const world = rt.state.engine.store.getWorld('default');
  return scanRawUnknownProseWords(
    getDefaultYggdrasilLexicon(),
    Array.from(world.cards.values()),
    { maxUnknowns, includePromoted },
  );
}
