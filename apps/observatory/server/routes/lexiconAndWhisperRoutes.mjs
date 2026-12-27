// @target: /apps/observatory/server/routes/lexiconAndWhisperRoutes.mjs | @lang: javascript
// @intent: HTTP routes for lexicon inspection/edits, Yggdrasil import plan/commit, whisper queues/resolution, and /api/learn-concept.

import {
  classifyEntitySig,
  compareCodeUnit,
  defaultRootSynsetForPos,
  edgeIntroducedCardFields,
  filterCardForObserver,
  foldEntityName,
  formatConceptId,
  getDefaultYggdrasilLexicon,
  isCardHeimdallBoundaryRestricted,
  isReservedSigOrSystemRef,
  normalizeLexicalPos,
} from '../../../../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  evaluateSourceFamilyCorpus,
  expandTraceryGrammar,
  isLoopbackEndpoint,
  learnUnknownConceptLoop,
} from '../../../../packages/linguistics/dist/index.js';
import { yieldEventLoop } from '../../jobRunner.mjs';
import { extractDocumentText } from '../../pdfExtract.mjs';
import {
  YGGDRASIL_MAX_BODY_BYTES,
  readJsonBody,
  rejectNonCreatorRole,
  sendJson,
} from '../httpUtils.mjs';
import { getRawUnknownGapScan } from '../ingestionEngine.mjs';
import {
  analyzeProseOffThread,
  appendRefineryRecord,
  countRefineryRecords,
  errorStore,
  finishActiveJob,
  recordTrace,
  rejectIfJobActive,
  rt,
  startActiveJob,
  stopSleepCycleRunner,
  stopWhisperAutoRunner,
  updateActiveJob,
  whisperRunner,
} from '../runtimeState.mjs';
import {
  buildStatePayload,
  buildWorldTelemetry,
} from '../statePayloads.mjs';
import {
  cleanupStagedUpload,
  resolveUploadedFileInput,
} from '../uploadStore.mjs';
import {
  CHAT_STOPWORDS,
  commitTextacyBeliefs,
  ensureBeliefLedger,
  escapeWhisperAttr,
  getActiveParsedWhispers,
  isStructuredMarkdown,
  materializeConceptCardIntoVault,
  normalizeContainmentAxis,
  parseListInput,
  parseWhisperRecord,
  persistPersonalVault,
  renderSynsetLoreScript,
  resolveRecognizedSigil,
  slugifyToken,
  syncWorldAndPersist,
} from '../vaultSession.mjs';
import {
  approveStagedWhisperById,
  resolveSingleWhisperWithLm,
  scheduleNextAutoWhisper,
} from '../whisperResolution.mjs';
import {
  WHISPER_GROUP_DEFINITIONS,
  WHISPER_SAFETY,
  clampInt,
  dismissLexicalWhisperForTerm,
  gatherInwardMentionsForTerm,
  getWhisperRunnerStatus,
  harvestMissingSigFieldWhispers,
  harvestSeededGlossClosureWhispers,
  harvestSynsetEnrichmentWhispers,
  harvestTbdFieldWhispers,
  harvestUnlinkedMentionWhispers,
  harvestWhispersFromText,
} from '../whispersAndInward.mjs';

export async function handleLexiconAndWhisperRoutes(req, res, url) {
if (req.method === 'GET' && url.pathname === '/api/lexicon') {
    const lexicon = getDefaultYggdrasilLexicon();
    const q = String(url.searchParams.get('q') ?? '').trim().toLowerCase();
    const posFilterRaw = String(url.searchParams.get('pos') ?? '').trim().toUpperCase();
    const posFilter = posFilterRaw && posFilterRaw !== 'ALL' ? (normalizeLexicalPos(posFilterRaw) ?? posFilterRaw) : 'ALL';
    const statusFilter = String(url.searchParams.get('status') ?? '').trim().toLowerCase();
    const sigFilter = String(url.searchParams.get('sig') ?? '').trim().toUpperCase();
    const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit') ?? 200)));

    const all = lexicon.listSynsets();
    const filtered = all.filter((s) => {
      if (posFilter && posFilter !== 'ALL' && s.pos !== posFilter) return false;
      if (statusFilter && statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (sigFilter && sigFilter !== 'ALL' && s.sig !== sigFilter) return false;
      if (!q) return true;
      return (
        s.lemma.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.gloss.toLowerCase().includes(q) ||
        s.sig.toLowerCase().includes(q) ||
        s.synonyms.some((syn) => syn.toLowerCase().includes(q)) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    filtered.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'verified' ? -1 : b.status === 'verified' ? 1 : 0;
      return compareCodeUnit(a.lemma, b.lemma);
    });

    sendJson(res, 200, {
      total: all.length,
      matched: filtered.length,
      synsets: filtered.slice(0, limit).map((s) => ({
        id: s.id,
        conceptId: formatConceptId(s.lemma, 1),
        lemma: s.lemma,
        pos: s.pos,
        sig: s.sig,
        status: s.status,
        gloss: s.gloss,
        hypernymId: s.hypernymId,
        meronymParts: s.meronymPartIds,
        synonyms: s.synonyms,
        inflections: s.inflections ?? [],
        tags: s.tags,
        arity: s.arity ?? 0,
      })),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/lexicon/inspect') {
    const idOrWord = String(url.searchParams.get('id') ?? '').trim();
    if (!idOrWord) {
      sendJson(res, 400, { error: 'Query parameter "id" is required.' });
      return true;
    }
    const lexicon = getDefaultYggdrasilLexicon();
    const synset = lexicon.getSynset(idOrWord) ?? lexicon.lookupSynsetsForWord(idOrWord)[0];
    if (!synset) {
      sendJson(res, 404, { error: `Lexical synset "${idOrWord}" not found in Yggdrasil.` });
      return true;
    }
    const hypernymChain = lexicon.walkHypernymChain(synset.id).map((n) => ({
      id: n.id,
      lemma: n.lemma,
      pos: n.pos,
      gloss: n.gloss,
    }));
    const inheritedMeronyms = lexicon.collectInheritedMeronyms(synset.id);
    const descendantHyponyms = lexicon.collectDescendantHyponyms(synset.id);
    const loreScript = renderSynsetLoreScript(lexicon, synset);
    const cognitiveNode = lexicon.toCognitiveNode(synset.id);
    const wordProfile = lexicon.lookupWordProfile(synset.lemma);
    const traceryPreview = {
      glossRule: `#lex:${synset.lemma}.gloss#`,
      glossExpanded: expandTraceryGrammar({ o: [`#lex:${synset.lemma}.gloss#`] }, 'o', 7).text,
      sigRule: `#lex:${synset.sig}.sig#`,
      sigExpanded: expandTraceryGrammar({ o: [`#lex:${synset.sig}.sig#`] }, 'o', 11).text,
      posRule: `#lex:${synset.pos}.pos#`,
      posExpanded: expandTraceryGrammar({ o: [`#lex:${synset.pos}.pos#`] }, 'o', 13).text,
      inflectionRule: `#lex:${synset.lemma}.inflection#`,
      inflectionExpanded: expandTraceryGrammar({ o: [`#lex:${synset.lemma}.inflection#`] }, 'o', 17).text,
    };
    sendJson(res, 200, {
      synset,
      conceptId: formatConceptId(synset.lemma, 1),
      hypernymChain,
      inheritedMeronyms,
      descendantHyponyms,
      loreScript,
      cognitiveNode,
      wordProfile,
      traceryPreview,
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/whispers') {
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const actingForCreator = role === 'creator';
    const world = rt.state.engine.store.getWorld('default');
    const allWhispers = getActiveParsedWhispers();
    const rawWhispers = actingForCreator
      ? allWhispers
      : allWhispers.filter((w) => {
          if (w.source === 'ymir' || w.kind === 'ymir_proposal') return false;
          if (!w.targetNuid) return true;
          const card = world.cards.get(w.targetNuid);
          if (!card) return false;
          return Boolean(
            filterCardForObserver(world, card, { observer, role, actingForCreator: false }) &&
            !isCardHeimdallBoundaryRestricted(world, card),
          );
        });
    sendJson(res, 200, {
      whispers: rawWhispers,
      runner: getWhisperRunnerStatus(rawWhispers),
      safety: WHISPER_SAFETY,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/whispers/scan') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/whispers/scan')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const hasManualInput =
      (typeof body.text === 'string' && body.text.trim().length > 0) ||
      Array.isArray(body.terms) ||
      (typeof body.terms === 'string' && body.terms.trim().length > 0);
    const sources = Array.isArray(body.sources)
      ? body.sources.map((s) => String(s).trim().toLowerCase())
      : hasManualInput
        ? []
        : ['missing_sig_fields', 'seeded_gloss_gaps', 'synset_stubs', 'unlinked_mentions'];
    const sourceSet = new Set(sources);
    const maxPerCard = clampInt(body.maxPerCard ?? 4, 1, 8, 4);
    const maxTotal = clampInt(body.maxTotal ?? 20, 1, 40, 20);
    const targetNuid = typeof body.targetNuid === 'string' && body.targetNuid.trim() ? body.targetNuid.trim() : undefined;

    const added = [];
    const breakdown = {
      missingSigFields: 0,
      tbdFields: 0,
      synsetGaps: 0,
      lexicalGaps: 0,
      unlinkedMentions: 0,
    };

    if (sourceSet.has('missing_sig_fields') || sourceSet.has('tbd_fields')) {
      const sigAdded = harvestMissingSigFieldWhispers(observer, role, { maxPerCard, maxTotal, targetNuid });
      breakdown.missingSigFields += sigAdded.length;
      added.push(...sigAdded);
      const legacyTbdAdded = harvestTbdFieldWhispers(observer, role, 12, targetNuid);
      breakdown.tbdFields += legacyTbdAdded.length;
      added.push(...legacyTbdAdded);
    }

    if (sourceSet.has('synset_stubs') || sourceSet.has('synset_enrichment')) {
      const synAdded = harvestSynsetEnrichmentWhispers(observer, role, {
        maxTotal: Math.min(12, maxTotal),
        includeIncompleteMeronyms: body.includeIncompleteMeronyms !== false,
      });
      breakdown.synsetGaps += synAdded.length;
      added.push(...synAdded);
    }

    if (sourceSet.has('seeded_gloss_gaps') || sourceSet.has('vault_prose')) {
      const lexAdded = harvestSeededGlossClosureWhispers(observer, role, {
        maxTotal: Math.min(15, maxTotal),
        includeSeedGlosses: sourceSet.has('seeded_gloss_gaps'),
        includeVaultProse: sourceSet.has('vault_prose') || sourceSet.has('seeded_gloss_gaps'),
      });
      breakdown.lexicalGaps += lexAdded.length;
      added.push(...lexAdded);
    }

    if (sourceSet.has('unlinked_mentions')) {
      const unlAdded = harvestUnlinkedMentionWhispers(observer, role, { maxTotal: 10, targetNuid });
      breakdown.unlinkedMentions += unlAdded.length;
      added.push(...unlAdded);
    }

    if (typeof body.text === 'string' && body.text.trim()) {
      const textAdded = harvestWhispersFromText(body.text, { maxNew: 25, observer, allowReviveDismissed: true });
      breakdown.lexicalGaps += textAdded.length;
      added.push(...textAdded);
    }
    if (Array.isArray(body.terms) || (typeof body.terms === 'string' && body.terms.trim())) {
      const list = Array.isArray(body.terms)
        ? body.terms.map((t) => String(t).trim()).filter(Boolean)
        : String(body.terms)
          .split(/[\r\n,;]+/)
          .map((t) => t.trim())
          .filter(Boolean);
      const world = rt.state.engine.store.getWorld('default');
      const lexicon = getDefaultYggdrasilLexicon();
      let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
      for (const rawWord of list.slice(0, 50)) {
        if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
        const clean = rawWord.toLowerCase().replace(/[^a-z-]/g, '');
        if (clean.length < 3 || CHAT_STOPWORDS.has(clean)) continue;
        if (isReservedSigOrSystemRef(clean, { strictUppercaseSig: false })) continue;
        if (lexicon.lookupWordProfile(clean)) continue;
        const wid = `whisper:lex:${clean}`;
        const existing = world.whispers.get(wid);
        if (existing && !existing.dismissed) continue;
        const gap = lexicon.detectLexicalKnowledgeGap(clean);
        const q = escapeWhisperAttr(gap.tbdQuestions?.[0] ?? `Define "${clean}" for Yggdrasil`, 140);
        const raised = rt.state.engine.commands.whisper.raise({
          id: wid,
          actor: observer,
          message: `[LEXICAL_GAP] term="${clean}" | question="${q}" | source="manual"`,
        });
        activeCount += 1;
        breakdown.lexicalGaps += 1;
        added.push(parseWhisperRecord(raised));
      }
    }
    if (added.length > 0) persistPersonalVault();
    recordTrace(
      'Odin Whispers',
      'scanned',
      `Added ${added.length} whisper(s) (SIG=${breakdown.missingSigFields}, Lex=${breakdown.lexicalGaps}, Syn=${breakdown.synsetGaps}, Unlinked=${breakdown.unlinkedMentions}).`,
    );
    const scannedWhispers = getActiveParsedWhispers();
    const rawUnknownWords = getRawUnknownGapScan({
      maxUnknowns: Number(body.maxUnknowns ?? 50),
      includePromoted: Boolean(body.includePromoted),
    });
    sendJson(res, 200, {
      ok: true,
      addedCount: added.length,
      breakdown,
      added,
      whispers: scannedWhispers,
      rawUnknownWords,
      runner: getWhisperRunnerStatus(scannedWhispers),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/whispers/dismiss') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/whispers/dismiss')) return true;
    const world = rt.state.engine.store.getWorld('default');
    let dismissedCount = 0;

    if (body.dismissAll === true) {
      for (const w of world.whispers.values()) {
        if (!w.dismissed && rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: w.id })) {
          dismissedCount += 1;
        }
        rt.state.stagedWhisperProposals.delete(w.id);
      }
    } else {
      const ids = Array.isArray(body.whisperIds)
        ? body.whisperIds
        : body.whisperId
          ? [String(body.whisperId)]
          : [];
      for (const wid of ids) {
        const cleanWid = String(wid);
        const staged = rt.state.stagedWhisperProposals.get(cleanWid);
        if (
          staged &&
          (staged.kind === 'missing_sig_field' || staged.kind === 'tbd_field') &&
          staged.proposal &&
          rt.state.extrapolationLedger
        ) {
          const p = staged.proposal;
          const subj = p.targetTitle || world.cards.get(p.targetNuid)?.title || '';
          if (subj && p.field && p.suggestedValue) {
            rt.state.extrapolationLedger.recheckPredictionsAgainstTriples(
              [
                {
                  subject: subj,
                  predicate: `field_${String(p.field).toLowerCase()}`,
                  object: String(p.suggestedValue).slice(0, 120),
                  negated: true,
                  kind: 'field_fill',
                },
              ],
              world.tick,
            );
          }
        }
        rt.state.stagedWhisperProposals.delete(cleanWid);
        if (rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: cleanWid })) {
          dismissedCount += 1;
        }
      }
    }
    if (dismissedCount > 0) persistPersonalVault();
    sendJson(res, 200, {
      ok: true,
      dismissedCount,
      whispers: getActiveParsedWhispers(),
      runner: getWhisperRunnerStatus(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/whispers/resolve') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/whispers/resolve')) return true;
    if (whisperRunner.inFlight) {
      sendJson(res, 409, { error: 'Another LM whisper request is currently in flight. Please wait for it to finish.' });
      return true;
    }
    const endpointUrl = String(body.loopbackUrl ?? '').trim();
    if (endpointUrl && !isLoopbackEndpoint(endpointUrl)) {
      sendJson(res, 400, { error: 'Valid 127.0.0.1 loopback endpoint URL is required to ask the local LM.' });
      return true;
    }
    const ids = Array.isArray(body.whisperIds)
      ? body.whisperIds.map((x) => String(x)).slice(0, 10)
      : body.whisperId
        ? [String(body.whisperId)]
        : [];
    if (ids.length === 0) {
      sendJson(res, 400, { error: 'Provide whisperId or whisperIds to resolve.' });
      return true;
    }
    const cooldownMs = clampInt(
      body.cooldownMs ?? WHISPER_SAFETY.defaultCooldownMs,
      WHISPER_SAFETY.minCooldownMs,
      WHISPER_SAFETY.maxCooldownMs,
      WHISPER_SAFETY.defaultCooldownMs,
    );
    const modelName = String(body.model ?? 'qwen2.5:0.5b').trim() || 'qwen2.5:0.5b';
    const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
    const approvalMode = body.approvalMode === 'auto-commit' ? 'auto-commit' : 'stage-review';

    const results = [];
    let consecErrors = 0;
    for (let i = 0; i < ids.length; i += 1) {
      if (i > 0) {
        await new Promise((r) => setTimeout(r, cooldownMs));
      }
      const r = await resolveSingleWhisperWithLm(ids[i], {
        endpointUrl,
        apiFormat,
        modelName,
        approvalMode,
        observer,
      });
      results.push(r);
      if (r.heapGuard) break;
      if (r.ok) consecErrors = 0;
      else {
        consecErrors += 1;
        if (consecErrors >= WHISPER_SAFETY.maxConsecutiveErrors) break;
      }
    }
    sendJson(res, 200, {
      ok: results.some((r) => r.ok),
      results,
      whispers: getActiveParsedWhispers(),
      runner: getWhisperRunnerStatus(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/whispers/approve') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/whispers/approve')) return true;
    const action = body.action === 'reject' ? 'reject' : 'approve';
    const targetIds = body.approveAll === true
      ? Array.from(rt.state.stagedWhisperProposals.keys())
      : body.whisperId
        ? [String(body.whisperId)]
        : [];

    const approved = [];
    const errors = [];
    let mutatedVault = false;
    let mutatedLexicon = false;

    for (const wid of targetIds) {
      if (action === 'reject') {
        if (!rt.state.stagedWhisperProposals.has(wid)) {
          errors.push({ whisperId: wid, error: 'No staged proposal found' });
          continue;
        }
        rt.state.stagedWhisperProposals.delete(wid);
        if (body.dismissOnReject === true) {
          rt.state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
          mutatedVault = true;
        }
        rt.state.ymirCalibrationTally.record(700, false, 'model');
        approved.push({ whisperId: wid, action: 'rejected' });
        continue;
      }
      const res = approveStagedWhisperById(wid, { override: body.override, observer });
      if (!res.ok) {
        errors.push({ whisperId: wid, error: res.error });
        continue;
      }
      rt.state.ymirCalibrationTally.record(700, true, 'model');
      if (res.mutatedVault) mutatedVault = true;
      if (res.mutatedLexicon) mutatedLexicon = true;
      approved.push(res.approvedItem);
    }

    if (mutatedVault || mutatedLexicon) {
      syncWorldAndPersist({ saveVault: mutatedVault, saveLexicon: mutatedLexicon });
    }
    sendJson(res, 200, {
      ok: errors.length === 0,
      approved,
      errors,
      whispers: getActiveParsedWhispers(),
      runner: getWhisperRunnerStatus(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/whispers/auto') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/whispers/auto')) return true;
    const action = String(body.action ?? 'status').trim().toLowerCase();
    if (action === 'stop') {
      stopWhisperAutoRunner('Stopped by user');
      sendJson(res, 200, { ok: true, runner: getWhisperRunnerStatus(), whispers: getActiveParsedWhispers() });
      return true;
    }
    if (action === 'start') {
      const endpointUrl = String(body.loopbackUrl ?? '').trim();
      if (!endpointUrl || !isLoopbackEndpoint(endpointUrl)) {
        sendJson(res, 400, { error: 'Valid 127.0.0.1 loopback endpoint URL is required to start the paced Auto-Learner.' });
        return true;
      }
      stopSleepCycleRunner('Switched to single whisper auto-learner');
      whisperRunner.cooldownMs = clampInt(
        body.cooldownMs ?? WHISPER_SAFETY.defaultCooldownMs,
        WHISPER_SAFETY.minCooldownMs,
        WHISPER_SAFETY.maxCooldownMs,
        WHISPER_SAFETY.defaultCooldownMs,
      );
      whisperRunner.maxPerRun = clampInt(
        body.maxPerRun ?? WHISPER_SAFETY.defaultMaxPerRun,
        1,
        WHISPER_SAFETY.maxPerRunCap,
        WHISPER_SAFETY.defaultMaxPerRun,
      );
      whisperRunner.approvalMode = body.approvalMode === 'auto-commit' ? 'auto-commit' : 'stage-review';
      const allowedKinds = new Set(['all', 'lexical_gap', 'missing_sig_field', 'synset_enrichment', 'unlinked_mention']);
      const reqKind = String(body.kindFilter ?? 'all').trim();
      whisperRunner.kindFilter = allowedKinds.has(reqKind) ? reqKind : 'all';
      whisperRunner.endpointUrl = endpointUrl;
      whisperRunner.apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
      whisperRunner.modelName = String(body.model ?? 'qwen2.5:0.5b').trim() || 'qwen2.5:0.5b';
      whisperRunner.processedInRun = 0;
      whisperRunner.succeededInRun = 0;
      whisperRunner.consecutiveErrors = 0;
      whisperRunner.pauseReason = '';
      whisperRunner.stopRequested = false;
      whisperRunner.running = true;
      scheduleNextAutoWhisper(200);
      recordTrace(
        'Odin Whispers',
        'auto_started',
        `Started paced Whisper Auto-Learner (cooldown=${whisperRunner.cooldownMs}ms, maxPerRun=${whisperRunner.maxPerRun}, mode=${whisperRunner.approvalMode}, model=${whisperRunner.modelName}).`,
      );
      sendJson(res, 200, { ok: true, runner: getWhisperRunnerStatus(), whispers: getActiveParsedWhispers() });
      return true;
    }
    sendJson(res, 200, { ok: true, runner: getWhisperRunnerStatus(), whispers: getActiveParsedWhispers() });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/lexicon/gap') {
    const body = await readJsonBody(req);
    const term = String(body.term ?? '').trim();
    if (!term) {
      sendJson(res, 400, { error: 'Term is required.' });
      return true;
    }
    const lexicon = getDefaultYggdrasilLexicon();
    const existing = lexicon.lookupSynsetsForWord(term);
    const gap = lexicon.detectLexicalKnowledgeGap(term);
    sendJson(res, 200, {
      term,
      known: existing.length > 0,
      existingSynsets: existing.map((s) => ({ id: s.id, conceptId: formatConceptId(s.lemma, 1), lemma: s.lemma, pos: s.pos, gloss: s.gloss })),
      gap,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/lexicon/commit') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/lexicon/commit')) return true;
    const lemma = String(body.lemma ?? '').trim();
    const gloss = String(body.gloss ?? '').trim();
    if (!lemma || !gloss) {
      sendJson(res, 400, { error: 'Both lemma and gloss definition are required.' });
      return true;
    }
    const posRaw = String(body.pos ?? 'NOUN').trim().toUpperCase();
    const pos = normalizeLexicalPos(posRaw) ?? 'NOUN';
    const lexicon = getDefaultYggdrasilLexicon();
    const rawHypernym = String(body.hypernymId ?? '').trim();
    let resolvedHypernymId;
    if (rawHypernym) {
      const directParent = lexicon.getSynset(rawHypernym);
      const samePosParent = lexicon.lookupSynsetsForWord(rawHypernym, pos)[0];
      const anyParent = lexicon.lookupSynsetsForWord(rawHypernym)[0];
      if (directParent) {
        resolvedHypernymId = directParent.id;
      } else if (samePosParent) {
        resolvedHypernymId = samePosParent.id;
      } else if (anyParent) {
        resolvedHypernymId = anyParent.id;
      } else {
        const cleanHyp = rawHypernym.toLowerCase();
        const rootFallback = defaultRootSynsetForPos(pos);
        const defaultHyp = rootFallback.split('.')[0] || 'entity';
        if (
          rootFallback &&
          cleanHyp !== lemma.toLowerCase() &&
          !['entity', 'act', 'state_property', defaultHyp].includes(cleanHyp) &&
          /^[a-z][a-z_-]{1,22}$/.test(cleanHyp)
        ) {
          const parentCls = classifyEntitySig({ title: cleanHyp, body: gloss, pos });
          const parentSig =
            parentCls.confidence >= 0.6 && parentCls.sig !== 'LOR' && parentCls.sig !== 'CPT'
              ? parentCls.sig
              : undefined;
          const parentCommit = lexicon.commitLexicalProposal({
            lemma: cleanHyp,
            pos,
            gloss: `Taxonomic category containing concepts such as ${lemma}.`,
            ...(parentSig ? { sig: parentSig } : {}),
            hypernymId: rootFallback,
            tags: ['auto-hypernym'],
            actor: observer,
            rationale: `Auto-bootstrapped parent hypernym for "${lemma}"`,
          });
          resolvedHypernymId = parentCommit.committedSynset?.id ?? rootFallback;
        } else if (rootFallback) {
          resolvedHypernymId = rootFallback;
        } else {
          resolvedHypernymId = undefined;
        }
      }
    }

    const meronymParts = parseListInput(body.meronymParts);
    const synonyms = parseListInput(body.synonyms);
    const tags = parseListInput(body.tags);
    const preconditions = parseListInput(body.preconditions);
    const effects = parseListInput(body.effects);

    const explicitSigRaw = typeof body.sig === 'string' ? body.sig.trim().toUpperCase() : '';
    const hasExplicitSig = Boolean(explicitSigRaw && explicitSigRaw !== 'AUTO');
    let resolvedSig = hasExplicitSig ? resolveRecognizedSigil(explicitSigRaw, 'CPT') : undefined;
    if (!resolvedSig) {
      const parentNode = resolvedHypernymId ? lexicon.getSynset(resolvedHypernymId) : undefined;
      const parentHasSpecificSig = Boolean(parentNode && parentNode.sig && parentNode.sig !== 'CPT');
      if (!parentHasSpecificSig) {
        const termCls = classifyEntitySig({
          title: lemma,
          pos,
          tags: rawHypernym ? [rawHypernym] : [],
          body: `${rawHypernym} ${gloss} ${meronymParts.join(' ')} ${synonyms.join(' ')}`,
        });
        if (termCls.sig && termCls.sig !== 'LOR' && termCls.sig !== 'CPT') {
          resolvedSig = resolveRecognizedSigil(termCls.sig, 'CPT');
        }
      }
    }

    const resCommit = lexicon.commitLexicalProposal({
      lemma,
      pos,
      gloss,
      ...(resolvedSig ? { sig: resolvedSig } : {}),
      ...(resolvedHypernymId ? { hypernymId: resolvedHypernymId } : {}),
      ...(meronymParts.length > 0 ? { meronymParts } : {}),
      ...(synonyms.length > 0 ? { synonyms } : {}),
      ...(tags.length > 0 ? { tags } : {}),
      ...(preconditions.length > 0 ? { preconditions } : {}),
      ...(effects.length > 0 ? { effects } : {}),
      overwrite: Boolean(body.overwrite),
      actor: observer,
      rationale: String(body.rationale ?? 'Verified via Hlidskjalf Concept Teacher'),
    });

    if (!resCommit.evaluation.ok || !resCommit.committedSynset) {
      sendJson(res, 400, {
        ok: false,
        error: resCommit.evaluation.reasons.join('; ') || 'Concept commit rejected',
        evaluation: resCommit.evaluation,
      });
      return true;
    }

    const synset = resCommit.committedSynset;
    const conceptId = formatConceptId(synset.lemma, 1);
    const loreScript = renderSynsetLoreScript(lexicon, synset);

    appendRefineryRecord({
      id: `sft-teach-${synset.lemma}-${Date.now().toString(36)}`,
      format: 'sft',
      source: 'yggdrasil_teacher',
      system: 'Odin LoreScript v5.0 Compiler: define grounded @CONCEPT in Yggdrasil.',
      prompt: `Define and classify "${synset.lemma}" (${synset.pos}) for Odin Yggdrasil.`,
      chosen: loreScript || `@CONCEPT:${synset.lemma} { pos: ${synset.pos.toLowerCase()}, gloss: ${JSON.stringify(synset.gloss)} }`,
      metadata: { synsetId: synset.id, conceptId, hypernymId: synset.hypernymId },
    });

    let cardNuid = null;
    if (body.materializeCard) {
      cardNuid = materializeConceptCardIntoVault(synset, { actor: observer, lexicon });
    }
    dismissLexicalWhisperForTerm(synset.lemma, observer);

    syncWorldAndPersist({ saveVault: Boolean(cardNuid) || true, saveLexicon: true });
    recordTrace('Yggdrasil Teacher', 'learned', `Committed concept "${synset.lemma}" (${conceptId}) under ${synset.hypernymId ?? 'root'}.`);

    sendJson(res, 200, {
      ok: true,
      evaluation: resCommit.evaluation,
      synset,
      conceptId,
      loreScript,
      cardNuid,
      yggdrasilSynsets: lexicon.size,
      refineryCount: countRefineryRecords(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'DELETE' && url.pathname === '/api/lexicon') {
    const id = String(url.searchParams.get('id') ?? '').trim();
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/lexicon')) return true;
    if (!id) {
      sendJson(res, 400, { error: 'Query parameter "id" is required.' });
      return true;
    }
    const lexicon = getDefaultYggdrasilLexicon();
    const syn = lexicon.getSynset(id) ?? lexicon.lookupSynsetsForWord(id)[0];
    if (!syn) {
      sendJson(res, 404, { error: `Synset "${id}" not found in Yggdrasil.` });
      return true;
    }
    if (!lexicon.deleteSynset(syn.id)) {
      sendJson(res, 400, { error: `Cannot delete core root synset "${syn.id}".` });
      return true;
    }
    const conceptNuid = formatConceptId(syn.lemma, 1);
    const world = rt.state.engine.store.getWorld('default');
    const existingCard = world.cards.get(conceptNuid);
    let deletedCard = false;
    if (existingCard && !existingCard.deleted) {
      rt.state.engine.commands.card.softDelete({ worldId: 'default', actor: observer, nuid: conceptNuid });
      deletedCard = true;
    }
    syncWorldAndPersist({ saveVault: deletedCard, saveLexicon: true });
    recordTrace('Yggdrasil Lexicon', 'deleted', `Deleted concept "${syn.lemma}" (${syn.id}).`);
    sendJson(res, 200, {
      ok: true,
      deletedId: syn.id,
      yggdrasilSynsets: lexicon.size,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/yggdrasil/plan') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const extractWithTextacy = body.extractWithTextacy !== false;
    const worldCode = String(body.worldCode ?? 'ODIN').toUpperCase();
    const creatorCode = body.creatorCode === undefined ? 'SYD' : String(body.creatorCode).trim().toUpperCase();
    if (!/^[A-Z]{2,8}$/.test(creatorCode)) {
      sendJson(res, 400, { ok: false, error: 'Invalid creatorCode: must be 2-8 alphabetic characters.' });
      return true;
    }
    const files = Array.isArray(body.files) ? body.files : [];

    if (files.length === 0) {
      const err = new Error('Please upload or add at least one .md, .txt, or .pdf document to plan.');
      err.statusCode = 400;
      throw err;
    }

    const fileReports = [];
    const markdownFiles = [];
    const proseCards = [];
    const seenProseTitles = new Set();
    const rawSvoRelations = [];
    if (rejectIfJobActive(res)) return true;
    const planJob = startActiveJob('yggdrasil', 'reading_files', {
      ownerReq: req,
      totalChunks: files.length,
      message: `Planning import of ${files.length} file(s)`,
    });
    let planStopped = false;
    let planFilesDone = 0;

    for (const file of files) {
      if (planJob?.stopRequested) {
        planStopped = true;
        break;
      }
      updateActiveJob(planJob, { phase: 'reading_files', chunksDone: planFilesDone, cardsSoFar: proseCards.length });
      await yieldEventLoop();
      planFilesDone += 1;
      const resolved = resolveUploadedFileInput(file);
      if (resolved?.missingUpload) {
        errorStore.record({
          severity: 'error',
          source: 'yggdrasil:extract',
          route: '/api/yggdrasil/plan',
          code: 'PDF_EMPTY_PAYLOAD',
          message: resolved.error,
          context: { fileName: resolved.name, uploadId: file?.uploadId },
          worldSnapshot: buildWorldTelemetry(),
        });
        fileReports.push({
          name: resolved.name,
          format: 'pdf',
          ok: false,
          pageCount: 0,
          byteLength: 0,
          charCount: 0,
          modeUsed: 'failed',
          extractedEntityCount: 0,
          warnings: [],
          errors: [resolved.error],
          code: 'PDF_EMPTY_PAYLOAD',
          textPreview: '',
        });
        continue;
      }
      const extracted = extractDocumentText(resolved);
      for (const w of extracted.warnings ?? []) {
        errorStore.record({
          severity: 'warn',
          source: 'yggdrasil:extract',
          route: '/api/yggdrasil/plan',
          code: extracted.code,
          message: `${extracted.name}: ${w}`,
          context: { fileName: extracted.name, format: extracted.format },
          worldSnapshot: buildWorldTelemetry(),
        });
      }
      if (!extracted.ok) {
        for (const eMsg of extracted.errors ?? []) {
          errorStore.record({
            severity: 'error',
            source: 'yggdrasil:extract',
            route: '/api/yggdrasil/plan',
            code: extracted.code,
            message: `${extracted.name}: ${eMsg}`,
            context: { fileName: extracted.name, format: extracted.format, byteLength: extracted.byteLength },
            worldSnapshot: buildWorldTelemetry(),
          });
        }
        fileReports.push({
          name: extracted.name,
          format: extracted.format,
          ok: false,
          pageCount: extracted.pageCount,
          byteLength: extracted.byteLength,
          charCount: 0,
          modeUsed: 'failed',
          extractedEntityCount: 0,
          warnings: extracted.warnings,
          errors: extracted.errors,
          code: extracted.code,
          textPreview: '',
        });
        continue;
      }

      const text = extracted.text;
      const structuredMd = (extracted.format === 'md') && isStructuredMarkdown(text);

      if (!extractWithTextacy || structuredMd) {
        markdownFiles.push({ path: extracted.name, content: text });
        fileReports.push({
          name: extracted.name,
          format: extracted.format,
          ok: true,
          pageCount: extracted.pageCount,
          byteLength: extracted.byteLength,
          charCount: text.length,
          modeUsed: structuredMd ? 'structured-markdown' : 'raw-document',
          extractedEntityCount: 1,
          warnings: extracted.warnings,
          errors: [],
          textPreview: text.slice(0, 320),
        });
        continue;
      }

      const isChunkedBook = text.length > 16000;
      let analysis;
      try {
        analysis = text.length > 4000
          ? await analyzeProseOffThread(text, {
            maxChunkChars: 16000,
            sourceDoc: extracted.name,
            job: planJob,
            onProgress: (info) => {
              updateActiveJob(planJob, { phase: 'reading_files', chunksDone: info.chunksDone, totalChunks: info.totalChunks });
            },
          })
          : analyzeProseWithTextacy(text, { sourceDoc: extracted.name });
      } catch (err) {
        if (err?.isJobStopped) {
          planStopped = true;
          break;
        }
        throw err;
      }
      if (planJob?.stopRequested) {
        planStopped = true;
        break;
      }
      let entityCountForFile = 0;
      const fileTag = `src:${slugifyToken(extracted.name)}`;

      for (const ent of analysis.entities) {
        const titleKey = foldEntityName(ent.name);
        if (!titleKey || seenProseTitles.has(titleKey)) continue;
        seenProseTitles.add(titleKey);
        entityCountForFile += 1;
        proseCards.push({
          title: ent.name,
          sig: ent.sig,
          type: ent.sig,
          tags: ['yggdrasil', fileTag, ent.sig.toLowerCase()],
          content: ent.evidenceSentences.slice(0, 2).join(' ') || text.slice(0, 280),
          fields: {
            ...ent.fields,
            status: 'provisional',
            confidence_milli: String(Math.round((ent.confidence ?? 0.5) * 1000)),
            source_doc: extracted.name,
            source_start: String(ent.spanStart ?? -1),
            source_end: String(ent.spanEnd ?? -1),
            yggdrasil_source_file: extracted.name,
            yggdrasil_confidence: `${Math.round(ent.confidence * 100)}%`,
          },
        });
      }

      if (entityCountForFile === 0) {
        const baseTitle = extracted.name.replace(/\.[^.]+$/, '') || 'Imported Document';
        const titleKey = baseTitle.toLowerCase();
        if (!seenProseTitles.has(titleKey)) {
          seenProseTitles.add(titleKey);
          entityCountForFile = 1;
          proseCards.push({
            title: baseTitle,
            sig: 'LOR',
            type: 'LOR',
            tags: ['yggdrasil', fileTag, 'document'],
            content: text.slice(0, 1200),
            fields: {
              yggdrasil_source_file: extracted.name,
              lor_summary: text.slice(0, 260) || '[TBD: Summarize imported document]',
            },
          });
        }
      }

      for (const svo of analysis.svoTriples) {
        rawSvoRelations.push(svo);
        for (const endpoint of [svo.subject, svo.object]) {
          const titleKey = foldEntityName(endpoint);
          if (!titleKey || seenProseTitles.has(titleKey)) continue;
          seenProseTitles.add(titleKey);
          entityCountForFile += 1;
          proseCards.push({
            title: endpoint,
            sig: 'CPT',
            type: 'CPT',
            tags: ['yggdrasil', fileTag, 'tbd'],
            content: `Node introduced via edge reference "${endpoint}".`,
            fields: edgeIntroducedCardFields(text, endpoint, {
              sourceDoc: extracted.name,
              start: svo.spanStart,
              end: svo.spanEnd,
            }),
          });
        }
      }

      fileReports.push({
        name: extracted.name,
        format: extracted.format,
        ok: true,
        pageCount: extracted.pageCount,
        byteLength: extracted.byteLength,
        charCount: text.length,
        modeUsed: isChunkedBook ? 'textacy-chunked-book' : 'textacy-entities',
        ...(isChunkedBook
          ? {
            chunkCount: analysis.chunkCount,
            sampledChars: analysis.sampledChars,
            ingestion: analysis.ingestion,
          }
          : {}),
        extractedEntityCount: entityCountForFile,
        warnings: extracted.warnings,
        errors: [],
        textPreview: text.slice(0, 320),
      });
    }

    const canonBefore = rt.state.engine.queries.canonicalHash();
    let plan = rt.state.engine.queries.yggdrasil.plan({
      actor: 'creator:odin',
      observer,
      role,
      worldCode,
      creatorCode,
      cards: proseCards,
      markdownFiles,
    });

    const world = rt.state.engine.store.getWorld('default');
    const titleToNuid = new Map();
    const rememberPlannedTitle = (title, nuid) => {
      const key = foldEntityName(title);
      if (key) titleToNuid.set(key, nuid);
    };
    for (const existing of world.cards.values()) {
      if (!existing.deleted) rememberPlannedTitle(existing.title, existing.nuid);
    }
    for (const pc of plan.cards) {
      rememberPlannedTitle(pc.title, pc.nuid);
    }

    const candidateLinks = [];
    const seenLinkKeys = new Set();
    for (const svo of rawSvoRelations) {
      const srcNuid = titleToNuid.get(foldEntityName(svo.subject));
      const tgtNuid = titleToNuid.get(foldEntityName(svo.object));
      if (!srcNuid || !tgtNuid || srcNuid === tgtNuid) continue;
      const rel = String(svo.predicate || 'related_to').toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const key = `${srcNuid}|${rel}|${tgtNuid}`;
      if (seenLinkKeys.has(key)) continue;
      seenLinkKeys.add(key);
      candidateLinks.push({
        id: `ygg-lnk-${candidateLinks.length + 1}-${slugifyToken(srcNuid).slice(0, 10)}`,
        sourceNuid: srcNuid,
        targetNuid: tgtNuid,
        relationshipType: rel,
        direction: 'forward',
        axis: normalizeContainmentAxis(rel),
        isBidirectional: false,
        isSecret: false,
      });
    }

    if (candidateLinks.length > 0) {
      plan = rt.state.engine.queries.yggdrasil.plan({
        actor: 'creator:odin',
        observer,
        role,
        worldCode,
        creatorCode,
        cards: plan.cards,
        links: candidateLinks,
      });
    }

    const canonAfter = rt.state.engine.queries.canonicalHash();
    const canonHashUnchanged = canonBefore === canonAfter;

    rt.state.lastYggdrasilPlan = {
      plannedAt: new Date().toISOString(),
      wizard: plan.wizard,
      valid: plan.valid,
      cardCount: plan.cards.length,
      linkCount: plan.links.length,
      collisionCount: plan.collisions.length,
      tbdCount: plan.tbdGaps.length,
      errors: plan.errors,
      fileReports,
    };
    rt.state.stage = 'yggdrasil-planned';
    recordTrace(
      'Yggdrasil',
      'yggdrasil-planned',
      `Planned ${plan.cards.length} cards, ${plan.links.length} links (${plan.collisions.length} collisions, ${plan.tbdGaps.length} TBDs, 0 writes).`,
    );

    finishActiveJob(planJob, planStopped ? 'stopped' : 'completed', {
      stopped: planStopped,
      cardsSoFar: plan.cards.length,
      linksSoFar: plan.links.length,
      message: planStopped
        ? `Import plan stopped after ${fileReports.length} file(s); nothing was written.`
        : `Import plan ready: ${plan.cards.length} cards, ${plan.links.length} links.`,
    });
    sendJson(res, 200, {
      plan,
      fileReports,
      canonHashUnchanged,
      stopped: planStopped,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/yggdrasil/commit') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/yggdrasil/commit')) return true;
    if (rejectIfJobActive(res)) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const mode = body.mode === 'outline' ? 'outline' : 'discovery';
    const cards = Array.isArray(body.cards) ? body.cards : [];
    const rawLinks = Array.isArray(body.links) ? body.links : [];
    const fileNames = Array.isArray(body.fileNames) ? body.fileNames : [];
    const uploadIds = Array.isArray(body.uploadIds) ? body.uploadIds : [];

    if (cards.length === 0) {
      const err = new Error('Select at least one card before committing Yggdrasil import.');
      err.statusCode = 400;
      throw err;
    }

    const world = rt.state.engine.store.getWorld('default');
    const batchNuids = new Set(cards.map((c) => String(c.nuid ?? '').trim()).filter(Boolean));
    const validLinks = rawLinks.filter((l) => {
      const srcOk = batchNuids.has(l.sourceNuid) || world.cards.has(l.sourceNuid);
      const tgtOk = batchNuids.has(l.targetNuid) || world.cards.has(l.targetNuid);
      return srcOk && tgtOk;
    });

    const commit = rt.state.engine.commands.yggdrasil.commit({
      actor: mode === 'outline' ? 'scribe:yggdrasil' : 'creator:odin',
      mode,
      batchId: body.batchId,
      source: 'yggdrasil',
      cards,
      links: validLinks,
    });

    rt.state.yggdrasilHistory.unshift({
      batchId: commit.batchId,
      timestamp: new Date().toISOString(),
      mode: commit.mode,
      applied: commit.applied,
      fileNames,
      importedNuids: commit.importedNuids,
      proposalCount: commit.proposals.length,
      undone: false,
    });
    if (rt.state.yggdrasilHistory.length > 30) rt.state.yggdrasilHistory.length = 30;
    rt.state.stage = 'yggdrasil-committed';
    for (const uid of uploadIds) {
      if (typeof uid === 'string' && uid.trim()) cleanupStagedUpload(uid.trim());
    }
    commitTextacyBeliefs(
      {
        entities: cards.map((c) => ({
          name: c.title,
          confidence: 0.85,
          spanStart: Number(c.fields?.source_start ?? -1),
          spanEnd: Number(c.fields?.source_end ?? -1),
        })),
        svoTriples: validLinks.map((l) => ({
          subject: l.sourceNuid,
          object: l.targetNuid,
          predicate: l.relationshipType ?? 'related_to',
          confidence: 0.85,
        })),
      },
      fileNames[0] || body.source || cards[0]?.fields?.source_doc || 'yggdrasil-commit',
    );
    syncWorldAndPersist();

    recordTrace(
      'Yggdrasil',
      'yggdrasil-committed',
      commit.applied
        ? `Committed ${commit.importedNuids.length} cards (${validLinks.length} links) as undoable batch ${commit.batchId}.`
        : `Staged ${commit.proposals.length} Outline proposals in batch ${commit.batchId}.`,
    );

    sendJson(res, 200, {
      commit,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/learn-concept') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/learn-concept')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const term = String(body.term ?? '').trim();
    if (!term) {
      sendJson(res, 400, { error: 'Concept term is required.' });
      return true;
    }
    const startEpoch = rt.sessionEpoch;
    const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
    const worldForLearn = rt.state.engine.store.getWorld('default');
    const contextProse = typeof body.contextProse === 'string' ? body.contextProse : '';
    const inwardMentions = gatherInwardMentionsForTerm(worldForLearn, term, contextProse, {
      observer,
      role,
      actingForCreator: role === 'creator',
    });
    const learningFrozen = Boolean(rt.state.situationalCortex?.isFrozen?.());
    const learned = await learnUnknownConceptLoop(term, {
      contextProse: contextProse || undefined,
      inwardMentions,
      endpointUrl: typeof body.loopbackUrl === 'string' && body.loopbackUrl.trim() ? body.loopbackUrl.trim() : undefined,
      modelName: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen2.5:0.5b',
      apiFormat,
      forceRefresh: Boolean(body.forceRefresh),
      stageOnly: learningFrozen ? true : undefined,
      manualCandidate: body.manualCandidate,
      timeoutMs: 120_000,
    });
    if (rt.sessionEpoch !== startEpoch) {
      sendJson(res, 409, { error: 'Workspace switched while learning concept; discarded stale result.' });
      return true;
    }

    const lexicon = getDefaultYggdrasilLexicon();
    const committedSynset = learned.synsetId ? lexicon.getSynset(learned.synsetId) : undefined;
    let cardNuid = null;

    if (learned.status === 'learned_and_committed') {
      if (learned.sftRecord) {
        appendRefineryRecord(learned.sftRecord);
      }
      if (committedSynset && body.materializeCard !== false) {
        cardNuid = materializeConceptCardIntoVault(committedSynset, { actor: observer, lexicon });
      }
      dismissLexicalWhisperForTerm(committedSynset?.lemma ?? term, observer);
      syncWorldAndPersist({ saveVault: Boolean(cardNuid) || true, saveLexicon: true });
    }

    recordTrace(
      'Yggdrasil Learn',
      learned.status,
      `Concept "${term}" -> ${learned.status} (${learned.mode})${learned.errorReason ? ` • ${learned.errorReason}` : ''}`,
    );
    sendJson(res, 200, {
      learned,
      synset: committedSynset ?? null,
      conceptId: committedSynset ? formatConceptId(committedSynset.lemma, 1) : null,
      loreScript: committedSynset ? renderSynsetLoreScript(lexicon, committedSynset) : null,
      cardNuid,
      inwardMentionsCount: inwardMentions.length,
      inwardMentionIds: inwardMentions.map((m) => m.sourceId),
      yggdrasilSynsets: lexicon.size,
      refineryCount: countRefineryRecords(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/whispers/queue') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/whispers/queue')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const action = String(body.action ?? 'status').trim().toLowerCase();
    const validGroupKeys = new Set(WHISPER_GROUP_DEFINITIONS.map((g) => g.key));

    if (action === 'toggle_group' && body.groupKey) {
      const gKey = String(body.groupKey).trim();
      if (validGroupKeys.has(gKey)) {
        const cur = new Set(whisperRunner.enabledGroups);
        const enable = body.enabled !== undefined ? Boolean(body.enabled) : !cur.has(gKey);
        if (enable) cur.add(gKey);
        else cur.delete(gKey);
        whisperRunner.enabledGroups = WHISPER_GROUP_DEFINITIONS.map((g) => g.key).filter((k) => cur.has(k));
      }
    } else if (action === 'prioritize_group' && body.groupKey) {
      const gKey = String(body.groupKey).trim();
      if (validGroupKeys.has(gKey)) {
        whisperRunner.groupOrder = [
          gKey,
          ...whisperRunner.groupOrder.filter((k) => k !== gKey),
        ];
        if (!whisperRunner.enabledGroups.includes(gKey)) {
          whisperRunner.enabledGroups.unshift(gKey);
        }
      }
    } else if (action === 'set_group_order' && Array.isArray(body.groupOrder)) {
      const cleaned = body.groupOrder.map((k) => String(k).trim()).filter((k) => validGroupKeys.has(k));
      for (const def of WHISPER_GROUP_DEFINITIONS) {
        if (!cleaned.includes(def.key)) cleaned.push(def.key);
      }
      whisperRunner.groupOrder = cleaned;
    } else if (action === 'pin_whisper' && body.whisperId) {
      const wid = String(body.whisperId).trim();
      rt.state.whisperQueueAttempted.delete(wid);
      whisperRunner.pinnedWhisperIds = [
        wid,
        ...whisperRunner.pinnedWhisperIds.filter((x) => x !== wid),
      ].slice(0, 20);
    } else if (action === 'retry_whisper' && body.whisperId) {
      const wid = String(body.whisperId).trim();
      rt.state.whisperQueueAttempted.delete(wid);
    } else if (action === 'reset_deferred') {
      rt.state.whisperQueueAttempted.clear();
    }

    const rawWhispers = getActiveParsedWhispers();
    sendJson(res, 200, {
      ok: true,
      whispers: rawWhispers,
      runner: getWhisperRunnerStatus(rawWhispers),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/research/quarantine-ingest') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/research/quarantine-ingest')) return true;
    const docs = Array.isArray(body?.documents) ? body.documents : [];
    const onlineEnabled = Boolean(rt.onlineResearchEnabled);
    const blockedDocs = docs.filter((d) => Boolean(d?.requiresNetworkFetch) && !onlineEnabled);
    if (blockedDocs.length > 0) {
      sendJson(res, 403, {
        ok: false,
        error: 'Online research switch is OFF; network-fetch documents refused',
        blockedCount: blockedDocs.length,
        onlineResearchEnabled: onlineEnabled,
      });
      return true;
    }

    const corpusInput = docs.map((d, idx) => ({
      id: String(d?.sourceId ?? d?.id ?? `doc_${idx + 1}`),
      title: String(d?.title ?? `Document ${idx + 1}`),
      text: String(d?.text ?? ''),
      urlOrSource: String(d?.provenanceUri ?? d?.urlOrSource ?? `quarantine://doc_${idx + 1}`),
      ...(d?.stance ? { stance: d.stance } : {}),
    }));
    const corpusResult = evaluateSourceFamilyCorpus(corpusInput, {
      sameFamilyThresholdMilli: 600,
    });
    const ledger = ensureBeliefLedger();
    const targetEntity = String(body?.targetEntity ?? docs[0]?.targetEntity ?? docs[0]?.title ?? corpusInput[0]?.id ?? '').trim();
    const targetKey = String(body?.targetKey ?? 'identity').trim() || 'identity';
    const targetValue = String(body?.targetValue ?? targetEntity).trim();

    if (targetEntity && ledger) {
      for (const famObs of corpusResult.observations) {
        ledger.recordObservation({
          entity: targetEntity,
          key: targetKey,
          value: targetValue || famObs.value,
          confidenceMilli: 500,
          status: 1, // FactStatus.PROVISIONAL
          provisional: true,
          sourceDoc: famObs.sourceDoc,
          sourceTier: famObs.tier,
          independentSourceId: famObs.independentSourceId,
          stance: famObs.stance ?? 'support',
          spanStart: 0,
          spanEnd: 40,
        });
      }
    }

    const qList = (rt.state.quarantinedResearch ??= []);
    const observations = corpusInput.map((doc, idx) => {
      const famObs = corpusResult.observations[idx];
      const entry = {
        sourceId: doc.id,
        title: doc.title,
        targetEntity: targetEntity || doc.title,
        independentFamilyId: famObs?.independentSourceId ?? doc.id,
        tier: famObs?.tier ?? 'rumor',
        provisional: true,
        quarantined: true,
        canonPromoted: false,
        wordCount: doc.text.trim() ? doc.text.trim().split(/\s+/).length : 0,
      };
      qList.push(entry);
      return entry;
    });
    if (qList.length > 48) qList.splice(0, qList.length - 48);

    sendJson(res, 200, {
      ok: true,
      onlineResearchEnabled: onlineEnabled,
      targetEntity: targetEntity || null,
      families: corpusResult.families,
      combined: corpusResult.combined,
      ledgerBelief: targetEntity ? ledger?.getBelief(targetEntity, targetKey) ?? null : null,
      observations,
    });
    return true;
  }

  return false;
}
