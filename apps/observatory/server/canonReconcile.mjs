// @target: /apps/observatory/server/canonReconcile.mjs | @lang: javascript
// @intent: Canonical fact reconciliation, reparent weight calibration, batch application, and undo.
import {
  evaluateDatabaseCapStatus,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  isLexicalConceptCard,
  isSeedSynset,
  reconcileCanon,
  resetDefaultYggdrasilLexicon,
} from '../../../packages/core/dist/index.js';
import { isLoopbackEndpoint } from '../../../packages/linguistics/dist/index.js';
import {
  callRawLoopbackLm,
  getDefaultLoopbackConfig,
  recordTrace,
  rt,
  sleepCycleRunner,
} from './runtimeState.mjs';
import {
  currentDbUsage,
  hasDuplicateLink,
  makeUniqueLinkId,
  resolveRecognizedSigil,
  syncWorldAndPersist,
} from './vaultSession.mjs';
export function buildStagedWhisperFactCheckInputs() {
  const inputs = [];
  for (const [wid, st] of rt.state.stagedWhisperProposals.entries()) {
    const pr = st?.proposal ?? {};
    inputs.push({
      whisperId: wid,
      kind: st?.kind ?? 'lexical_gap',
      targetNuid: pr.targetNuid,
      synsetId: pr.synsetId,
      lemma: pr.lemma,
      pos: pr.pos,
      sig: pr.sig ?? pr.cardSig,
      hypernym: pr.hypernym,
      definition: pr.definition,
      field: pr.field,
      suggestedValue: pr.suggestedValue,
      title: pr.title ?? pr.targetTitle,
    });
  }
  return inputs;
}

export function calibrateReparentWeights(proposal, approved, reason = '') {
  if (!rt.state.reconcileCalibration) {
    rt.state.reconcileCalibration = {
      weights: { genusPhrase: 0.76, glossMatch: 0.66, exactLemmaBonus: 0.08, sigMatchBonus: 0.10 },
      approvals: 0,
      rejections: 0,
      history: [],
    };
  }
  const cal = rt.state.reconcileCalibration;
  const cues = Array.isArray(proposal?.payload?.matchedCues) ? proposal.payload.matchedCues : ['glossMatch'];
  const delta = approved ? 0.015 : -0.025;
  const bounds = {
    genusPhrase: [0.35, 0.90],
    glossMatch: [0.30, 0.88],
    exactLemmaBonus: [0.02, 0.22],
    sigMatchBonus: [0.02, 0.25],
  };
  for (const cue of cues) {
    if (!Object.prototype.hasOwnProperty.call(cal.weights, cue)) continue;
    const [lo, hi] = bounds[cue] || [0.1, 0.9];
    const nextVal = Math.max(lo, Math.min(hi, Number((cal.weights[cue] + delta).toFixed(4))));
    cal.weights[cue] = nextVal;
  }
  if (approved) cal.approvals += 1;
  else cal.rejections += 1;
  cal.history.unshift({
    at: new Date().toISOString(),
    proposalId: proposal?.id ?? 'unknown',
    targetTitle: proposal?.targetTitle ?? '',
    approved: Boolean(approved),
    cues,
    confidence: proposal?.confidence ?? 0,
    reason,
    weights: { ...cal.weights },
  });
  if (cal.history.length > 200) cal.history.length = 200;
  return cal;
}

export async function verifyReparentProposalWithLm(proposal, { observer = 'creator:odin', role = 'creator', config = null } = {}) {
  if (!proposal || proposal.kind !== 'reparent_synset') {
    return { ok: false, error: 'Not a reparent_synset proposal' };
  }
  const lexicon = getDefaultYggdrasilLexicon();
  const syn = proposal.targetSynsetId ? lexicon.getSynset(proposal.targetSynsetId) : null;
  const cfg = config || getDefaultLoopbackConfig();
  if (!cfg.endpointUrl || !isLoopbackEndpoint(cfg.endpointUrl)) {
    return { ok: false, offline: true, decision: 'DEFER', reason: 'Loopback LM offline/unconfigured' };
  }
  const prompt = [
    `Evaluate whether this taxonomy reparent is accurate:`,
    `Concept: "${proposal.targetTitle}" (${syn?.id || proposal.targetSynsetId || ''}, POS=${syn?.pos || 'n'})`,
    `Gloss: "${syn?.gloss || proposal.summary}"`,
    `Current Parent: ${proposal.payload?.prevHypernymId || 'generic root'}`,
    `Proposed Parent: ${proposal.payload?.nextHypernymLemma || ''} (${proposal.payload?.nextHypernymId || ''})`,
    `Evidence cues: ${(proposal.evidence || []).join('; ')}`,
    `Reply strictly on line 1 with APPROVE or REJECT, and line 2 with a concise 1-sentence reason.`,
  ].join('\n');

  const lmRes = await callRawLoopbackLm({
    endpointUrl: cfg.endpointUrl,
    apiFormat: cfg.apiFormat || 'ollama',
    modelName: cfg.modelName || 'qwen3:1.7b',
    systemPrompt: 'You are Odin Taxonomy Verifier. Only APPROVE if the proposed parent is truly a broader taxonomic hypernym of the concept. Reject circular, lateral, or spurious keyword matches.',
    prompt,
    timeoutMs: 25_000,
    lockPriority: 'passive',
    statelessWipe: true,
    numCtx: 2048,
    temperature: 0.15,
    keepAlive: '2m',
    lockSource: 'reconcile-reparent-verify',
    lockLabel: `Verify reparent ${proposal.targetTitle}`,
  });
  if (!lmRes.ok) {
    return { ok: false, offline: true, decision: 'DEFER', reason: lmRes.error || 'LM call failed' };
  }
  const rawText = String(lmRes.text ?? '').trim();
  const upperFirstLine = rawText.split(/\r?\n/)[0]?.toUpperCase() || '';
  const approved = upperFirstLine.includes('APPROVE') && !upperFirstLine.includes('REJECT');
  const reason = rawText.split(/\r?\n/).slice(1).join(' ').trim() || rawText.slice(0, 160);

  if (approved) {
    const res = applyReconciliationBatch({ proposalIds: [proposal.id], observer, role });
    return { ok: true, decision: 'APPROVE', reason, applied: res.applied, calibration: rt.state.reconcileCalibration };
  }
  rt.state.dismissedReconcileIds.add(String(proposal.id));
  calibrateReparentWeights(proposal, false, `LM rejected: ${reason}`);
  return { ok: true, decision: 'REJECT', reason, calibration: rt.state.reconcileCalibration };
}

export function runCanonReconciliationScan(observer = 'creator:odin', role = 'creator', options = {}) {
  const world = rt.state.engine.store.getWorld('default');
  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const lexicon = getDefaultYggdrasilLexicon();
  const stagedWhispers = buildStagedWhisperFactCheckInputs();
  const mergedOptions = {
    ...(options || {}),
    reparentWeights: rt.state.reconcileCalibration?.weights,
  };
  const report = reconcileCanon({
    cards: visibleCards,
    links: world.links,
    lexicon,
    stagedWhispers,
    dismissedIds: rt.state.dismissedReconcileIds,
    options: mergedOptions,
  });

  rt.state.reconciliationProposals = report.proposals;
  rt.state.reconciliationSummary = report.summary;
  rt.state.reconciliationLastScanAt = new Date().toISOString();

  // Annotate staged whisper proposals so Whispers Queue surfaces contradictions/repairs inline
  for (const st of rt.state.stagedWhisperProposals.values()) {
    delete st.factCheckStatus;
    delete st.factCheckNotes;
  }
  for (const p of report.proposals) {
    if (!p.sourceWhisperId) continue;
    const st = rt.state.stagedWhisperProposals.get(p.sourceWhisperId);
    if (!st) continue;
    st.factCheckStatus =
      p.kind === 'contradiction_flag'
        ? 'contradiction'
        : p.payload.whisperAction === 'repair_hypernym'
          ? 'bad_hypernym'
          : 'resolved';
    st.factCheckNotes = st.factCheckNotes ? [...st.factCheckNotes, p.summary] : [p.summary];
  }

  return {
    ...report,
    lastScanAt: rt.state.reconciliationLastScanAt,
    canUndo: (rt.state.reconcileUndoStack?.length ?? 0) > 0,
    lastUndoBatchId: rt.state.reconcileUndoStack?.[0]?.batchId ?? null,
  };
}

export function runScopedCanonCheckForWhisper(wid, observer = 'creator:odin', role = 'creator') {
  const world = rt.state.engine.store.getWorld('default');
  if (world.cards.size <= 600) {
    return runCanonReconciliationScan(observer, role);
  }
  const stagedInputs = buildStagedWhisperFactCheckInputs().filter((sw) => sw.whisperId === wid);
  if (stagedInputs.length === 0) return { proposals: [] };
  const targetNuid = stagedInputs[0]?.targetNuid || stagedInputs[0]?.sourceNuid || '';
  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const visibleMap = new Map(visibleCards.map((c) => [c.nuid, c]));
  const scopedNuids = new Set();
  if (targetNuid && visibleMap.has(targetNuid)) scopedNuids.add(targetNuid);
  for (const l of world.links) {
    if (l.sourceNuid === targetNuid && visibleMap.has(l.targetNuid)) scopedNuids.add(l.targetNuid);
    else if (l.targetNuid === targetNuid && visibleMap.has(l.sourceNuid)) scopedNuids.add(l.sourceNuid);
  }
  const scopedCards = Array.from(scopedNuids).map((id) => visibleMap.get(id)).filter(Boolean);
  const scopedLinks = world.links.filter((l) => scopedNuids.has(l.sourceNuid) && scopedNuids.has(l.targetNuid));
  return reconcileCanon({
    cards: scopedCards,
    links: scopedLinks,
    lexicon: getDefaultYggdrasilLexicon(),
    stagedWhispers: stagedInputs,
    dismissedIds: rt.state.dismissedReconcileIds,
    options: { includeKinds: ['contradiction_flag', 'whisper_fact_check'], maxProposals: 20 },
  });
}

export function applyReconciliationBatch({
  proposalIds = null,
  applyHighConfidence = false,
  minConfidence = 0.85,
  maxApply = 120,
  caps = sleepCycleRunner.caps,
  observer = 'creator:odin',
  role = 'creator',
} = {}) {
  if (!rt.state.reconciliationLastScanAt) {
    runCanonReconciliationScan(observer, role);
  }
  const world = rt.state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const wantedSet = Array.isArray(proposalIds) ? new Set(proposalIds.map(String)) : null;

  const targets = rt.state.reconciliationProposals.filter((p) => {
    if (wantedSet) return wantedSet.has(p.id);
    if (applyHighConfidence) return p.safeToAutoApply && p.confidence >= minConfidence;
    return false;
  }).slice(0, maxApply);

  const preLexiconSnapshot = lexicon.exportSnapshot();
  const batchId = `rec-${Date.now().toString(36)}-${++rt.state.traceSeq}`;
  const applied = [];
  const skipped = [];
  const errors = [];
  let hadVaultMutations = false;
  let hadLexiconMutations = false;

  for (const p of targets) {
    if (p.kind === 'contradiction_flag') {
      skipped.push({ id: p.id, reason: 'Contradiction flags require manual resolution or Whisper review.' });
      continue;
    }
    const capStatus = evaluateDatabaseCapStatus(currentDbUsage(world), caps);

    if (p.kind === 'prune_stub' && p.payload.pruneSynsetId) {
      if (lexicon.deleteSynset(p.payload.pruneSynsetId)) {
        hadLexiconMutations = true;
        applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
      }
      continue;
    }

    if (p.kind === 'reparent_synset' && p.targetSynsetId && p.payload.nextHypernymId) {
      const curSyn = lexicon.getSynset(p.targetSynsetId);
      if (!curSyn) {
        errors.push({ id: p.id, error: `Synset ${p.targetSynsetId} not found.` });
        continue;
      }
      if (isSeedSynset(curSyn)) {
        skipped.push({ id: p.id, reason: 'Seed synset is locked.' });
        continue;
      }
      const cRes = lexicon.commitLexicalProposal({
        targetSynsetId: curSyn.id,
        lemma: curSyn.lemma,
        pos: curSyn.pos,
        gloss: curSyn.gloss,
        ...(curSyn.sig && curSyn.sig !== 'CPT' ? { sig: curSyn.sig } : {}),
        hypernymId: p.payload.nextHypernymId,
        synonyms: curSyn.synonyms,
        tags: Array.from(new Set([...curSyn.tags.filter((t) => t !== 'auto-hypernym'), 'reparent-locked'])),
        materializeMeronymStubs: false,
        overwrite: !isSeedSynset(curSyn),
        actor: observer,
        rationale: `Canon reconciliation reparent -> ${p.payload.nextHypernymId}`,
      });
      if (!cRes.evaluation.ok) {
        errors.push({ id: p.id, error: cRes.evaluation.reasons.join('; ') || 'Reparent rejected' });
        continue;
      }
      hadLexiconMutations = true;
      if (p.targetCardNuid && world.cards.has(p.targetCardNuid)) {
        rt.state.engine.commands.card.update({
          actor: observer,
          batchId,
          mode: 'discovery',
          nuid: p.targetCardNuid,
          patch: {
            fields: {
              cpt_hypernym: p.payload.nextHypernymId,
              odin_reparent_locked: 'true',
            },
          },
          replaceFields: false,
        });
        hadVaultMutations = true;
      }
      calibrateReparentWeights(p, true, 'applied');
      applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
      continue;
    }

    if (p.kind === 'reclassify_sig' && p.payload.nextSig) {
      const nextSig = resolveRecognizedSigil(p.payload.nextSig, 'CPT');
      if (p.targetCardNuid && world.cards.has(p.targetCardNuid)) {
        const card = world.cards.get(p.targetCardNuid);
        if (card?.fields?.odin_sig_locked === 'true' || card?.fields?.odin_sig_locked === true) {
          skipped.push({ id: p.id, reason: 'Card SIG is pinned/locked by user.' });
          continue;
        }
        const nextTplId = isLexicalConceptCard(card)
          ? 'yggdrasil-lexical-node'
          : (p.payload.nextTemplateId || getDefaultTemplateForSig(nextSig)?.id);
        rt.state.engine.commands.card.update({
          actor: observer,
          batchId,
          mode: 'discovery',
          nuid: p.targetCardNuid,
          patch: {
            sig: nextSig,
            type: nextSig,
            ...(nextTplId ? { templateId: nextTplId } : {}),
          },
        });
        hadVaultMutations = true;
      }
      if (p.targetSynsetId) {
        const curSyn = lexicon.getSynset(p.targetSynsetId);
        if (curSyn && !isSeedSynset(curSyn)) {
          const cRes = lexicon.commitLexicalProposal({
            targetSynsetId: curSyn.id,
            lemma: curSyn.lemma,
            pos: curSyn.pos,
            gloss: curSyn.gloss,
            sig: nextSig,
            hypernymId: curSyn.hypernymId,
            synonyms: curSyn.synonyms,
            tags: curSyn.tags,
            materializeMeronymStubs: false,
            overwrite: !isSeedSynset(curSyn),
            actor: observer,
            rationale: `Canon reconciliation re-SIG -> ${nextSig}`,
          });
          if (cRes.evaluation.ok) hadLexiconMutations = true;
        }
      }
      applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle, nextSig });
      continue;
    }

    if (p.kind === 'auto_link' && p.payload.link) {
      if (!capStatus.canCreateLink) {
        skipped.push({ id: p.id, reason: capStatus.reasons[0] || 'Link database cap reached.' });
        continue;
      }
      const lnk = p.payload.link;
      if (!world.cards.has(lnk.sourceNuid) || !world.cards.has(lnk.targetNuid)) {
        skipped.push({ id: p.id, reason: 'Source or target card no longer exists.' });
        continue;
      }
      const alreadyLinked =
        hasDuplicateLink(world, lnk.sourceNuid, lnk.targetNuid, lnk.relationshipType, lnk.direction || 'forward', lnk.axis || 'associative') ||
        world.links.some((l) => l.sourceNuid === lnk.targetNuid && l.targetNuid === lnk.sourceNuid);
      if (alreadyLinked) {
        skipped.push({ id: p.id, reason: 'Link already exists.' });
        continue;
      }
      rt.state.engine.commands.link.create({
        actor: observer,
        batchId,
        mode: 'discovery',
        link: {
          id: makeUniqueLinkId('lnk-rec'),
          sourceNuid: lnk.sourceNuid,
          targetNuid: lnk.targetNuid,
          relationshipType: lnk.relationshipType,
          direction: lnk.direction || 'forward',
          axis: lnk.axis || 'associative',
          isBidirectional: lnk.direction === 'bidirectional',
        },
      });
      hadVaultMutations = true;
      applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
      rt.state.ymirCalibrationTally.record(Math.round((p.confidence ?? 0.75) * 1000), true, 'reconciler');
      continue;
    }

    if (p.kind === 'append_card_fact' && p.targetCardNuid && p.payload.appendField) {
      const card = world.cards.get(p.targetCardNuid);
      if (!card) continue;
      const af = p.payload.appendField;

      if (af.fieldKey === 'odin_tags' || Array.isArray(p.payload.appendTags)) {
        const addTags = Array.isArray(p.payload.appendTags)
          ? p.payload.appendTags
          : String(af.value ?? '')
            .split(',')
            .map((x) => x.trim().toLowerCase())
            .filter(Boolean);
        const mergedTags = Array.from(new Set([...(card.tags ?? []), ...addTags])).slice(0, 14);
        rt.state.engine.commands.card.update({
          actor: observer,
          batchId,
          mode: 'discovery',
          nuid: card.nuid,
          patch: { tags: mergedTags },
          replaceFields: false,
        });
        hadVaultMutations = true;
        if (p.targetSynsetId) {
          const syn = lexicon.getSynset(p.targetSynsetId);
          if (syn && !isSeedSynset(syn)) {
            const nextSynTags = Array.from(new Set([...(syn.tags ?? []), ...addTags])).slice(0, 12);
            const nextSynCues = Array.from(
              new Set([...(syn.contextCueTags ?? []), ...(p.payload.appendContextCues ?? [])]),
            ).slice(0, 10);
            lexicon.commitLexicalProposal({
              targetSynsetId: syn.id,
              lemma: syn.lemma,
              pos: syn.pos,
              gloss: syn.gloss,
              sig: syn.sig,
              hypernymId: syn.hypernymId,
              meronymParts: (syn.meronymPartIds ?? []).map(
                (pid) => lexicon.getSynset(pid)?.lemma ?? pid.replace(/\.(?:[nvrapcdi]|prn)\..*$/, ''),
              ),
              synonyms: syn.synonyms,
              antonyms: syn.antonyms,
              inflections: syn.inflections,
              holonyms: syn.holonymIds,
              tags: nextSynTags,
              contextCueTags: nextSynCues,
              materializeMeronymStubs: false,
              overwrite: !isSeedSynset(syn),
              actor: observer,
              rationale: `Backfilled multi-layer semantic tags (${batchId})`,
            });
            hadLexiconMutations = true;
          }
        }
        applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
        continue;
      }

      const curVal = card.fields?.[af.fieldKey];
      let nextVal = af.value;
      if (af.mode === 'merge_list') {
        const curItems = Array.isArray(curVal)
          ? curVal.map((x) => String(x ?? '').trim()).filter(Boolean)
          : String(curVal ?? '')
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);
        const addItems = String(af.value ?? '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        const seen = new Set(curItems.map((x) => x.toLowerCase()));
        const merged = [...curItems];
        for (const item of addItems) {
          if (!seen.has(item.toLowerCase())) {
            seen.add(item.toLowerCase());
            merged.push(item);
          }
        }
        nextVal = merged.join(', ');
      } else if (af.mode === 'append_note' && typeof curVal === 'string' && curVal.trim()) {
        nextVal = `${curVal.trim()}\n${af.value}`;
      }
      rt.state.engine.commands.card.update({
        actor: observer,
        batchId,
        mode: 'discovery',
        nuid: card.nuid,
        patch: { fields: { [af.fieldKey]: nextVal } },
        replaceFields: false,
      });
      hadVaultMutations = true;
      applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
      rt.state.ymirCalibrationTally.record(Math.round((p.confidence ?? 0.75) * 1000), true, 'reconciler');
      continue;
    }

    if (p.kind === 'whisper_fact_check' && p.sourceWhisperId) {
      if (p.payload.whisperAction === 'dismiss_resolved') {
        rt.state.stagedWhisperProposals.delete(p.sourceWhisperId);
        if (world.whispers.has(p.sourceWhisperId) && !world.whispers.get(p.sourceWhisperId)?.dismissed) {
          rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: p.sourceWhisperId });
          hadVaultMutations = true;
        }
        applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
      } else if (p.payload.whisperAction === 'repair_hypernym' && p.payload.nextHypernymLemma) {
        const st = rt.state.stagedWhisperProposals.get(p.sourceWhisperId);
        if (st?.proposal) {
          st.proposal.hypernym = p.payload.nextHypernymLemma;
          delete st.factCheckStatus;
          delete st.factCheckNotes;
          applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
        }
      }
    }
  }

  if (applied.length > 0 && (hadVaultMutations || hadLexiconMutations)) {
    rt.state.reconcileUndoStack.unshift({
      batchId,
      appliedCount: applied.length,
      preLexiconSnapshot,
      hadVaultMutations,
      hadLexiconMutations,
      appliedAt: new Date().toISOString(),
    });
    if (rt.state.reconcileUndoStack.length > 10) rt.state.reconcileUndoStack.length = 10;
    syncWorldAndPersist({ reindex: true, saveVault: hadVaultMutations, saveLexicon: hadLexiconMutations });
    recordTrace('Mimir Reconcile', 'applied', `Applied ${applied.length} reconciliation proposal(s) in batch ${batchId}.`);
  }

  const freshScan = runCanonReconciliationScan(observer, role);
  return {
    ok: errors.length === 0,
    batchId: applied.length > 0 ? batchId : null,
    applied,
    skipped,
    errors,
    ...freshScan,
  };
}

export function undoLastReconciliationBatch({ batchId = null, observer = 'creator:odin', role = 'creator' } = {}) {
  if (!rt.state.reconcileUndoStack || rt.state.reconcileUndoStack.length === 0) {
    return { ok: false, error: 'No reconciliation batch to undo.' };
  }
  let idx = 0;
  if (batchId) {
    idx = rt.state.reconcileUndoStack.findIndex((entry) => entry.batchId === batchId);
    if (idx === -1) return { ok: false, error: `Batch "${batchId}" not found in reconciliation undo stack.` };
  }
  const [entry] = rt.state.reconcileUndoStack.splice(idx, 1);
  if (entry.hadVaultMutations) {
    rt.state.engine.commands.change.undo({
      actor: observer,
      targetId: entry.batchId,
      cascade: true,
    });
  }
  if (entry.hadLexiconMutations && entry.preLexiconSnapshot) {
    resetDefaultYggdrasilLexicon(entry.preLexiconSnapshot);
  }
  syncWorldAndPersist({ reindex: true, saveVault: entry.hadVaultMutations, saveLexicon: entry.hadLexiconMutations });
  recordTrace('Mimir Reconcile', 'undone', `Undid reconciliation batch "${entry.batchId}" (${entry.appliedCount} items).`);
  const freshScan = runCanonReconciliationScan(observer, role);
  return { ok: true, undoneBatchId: entry.batchId, ...freshScan };
}
