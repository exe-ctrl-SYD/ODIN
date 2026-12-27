// @target: /apps/observatory/server/routes/chatRoutes.mjs | @lang: javascript
// @intent: HTTP routes for Observatory grounded chat, conversation history, and clear.

import {
  buildEvidencePacket,
  classifyEntitySig,
  createPantheonOrganFireCounts,
  defaultRootSynsetForPos,
  filterCardForObserver,
  formatConceptId,
  getDefaultYggdrasilLexicon,
  isCardHeimdallBoundaryRestricted,
  isLexicalConceptCard,
  isReservedSigOrSystemRef,
  isSeedSynset,
  isSystemProtectedCard,
  parseCognitiveLidQueryDirective,
  resolvePantheonOrganToggles,
  verifyAnswerAgainstEvidencePacket,
} from '../../../../packages/core/dist/index.js';
import {
  evaluateVaultQueryGrounding,
  extractCompoundConceptCandidates,
  generateGroundedOrLoopback,
  isLoopbackEndpoint,
  learnCompoundConceptLoop,
  learnUnknownConceptLoop,
  matchKnownCompoundConcepts,
  preExtractDeterministicScaffold,
} from '../../../../packages/linguistics/dist/index.js';
import {
  VALKYRIE_ROSTER,
  runValkyrieFork,
} from '../../../../packages/swarm/dist/index.js';
import {
  buildDeterministicConversationalReply,
  classifyChatTurnIntent,
  extractAutoLearnCandidates,
  extractUserProfileUpdates,
  guardPromptText,
  sanitizeChatInput,
  sanitizeLoopbackChatReply,
  verifyLmChatReply,
} from '../../chatLoop.mjs';
import { executeChatTool } from '../../chatTools.mjs';
import { resolveScopedSourcesFromText } from '../../sourceBoxes.mjs';
import { listTaskCards } from '../../taskRunner.mjs';
import {
  buildOfflineGroundedReply,
  collectChatOdinTelemetry,
  parseDirectTeachCommand,
} from '../chatGrounding.mjs';
import {
  ROOT_ANCHOR_NUID,
  YGGDRASIL_MAX_BODY_BYTES,
  readJsonBody,
  rejectNonCreatorRole,
  sendJson,
} from '../httpUtils.mjs';
import { applyLoreScriptFromEntry } from '../ingestionEngine.mjs';
import {
  buildConceptOps,
  buildSourceOps,
  buildTaskOps,
  planNornLearning,
} from '../nornAndHeartbeat.mjs';
import {
  appendRefineryRecord,
  callRawLoopbackLm,
  chatSession,
  countRefineryRecords,
  getActiveChatHistoryPath,
  recordTrace,
  rt,
  semanticIndex,
} from '../runtimeState.mjs';
import {
  appendWorkingEpisodicBufferEntry,
  runSingleSleepCycleStep,
} from '../sleepAndSynthesis.mjs';
import { buildStatePayload } from '../statePayloads.mjs';
import {
  CHAT_STOPWORDS,
  allocateNextNuid,
  collectCardBeliefSummary,
  findCardByRef,
  getActiveParsedWhispers,
  getFocalNuid,
  getSessionCore,
  makeUniqueLinkId,
  materializeConceptCardIntoVault,
  normalizeContainmentAxis,
  normalizeEdgeDirection,
  persistPersonalVault,
  reindexWorldSemantics,
  renderSynsetLoreScript,
  resolveRecognizedSigil,
  runConceptPassSafe,
  syncWorldAndPersist,
} from '../vaultSession.mjs';
import {
  collectEntityAndSourceExclusionTerms,
  collectIncidentRelationStrings,
  dismissLexicalWhisperForTerm,
  extractWhatIsOrLearnPhrase,
  gatherInwardMentionsForTerm,
  getLinksByCardNuid,
  harvestMissingSigFieldWhispers,
  harvestWhispersFromText,
  lookupVaultAndConceptInward,
} from '../whispersAndInward.mjs';

export async function handleChatRoutes(req, res, url) {
if (req.method === 'GET' && url.pathname === '/api/chat/history') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/chat/history')) return true;
    sendJson(res, 200, {
      ok: true,
      workspaceId: rt.activeWorkspaceId,
      userProfile: chatSession.getUserProfile(),
      turns: chatSession.list(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/chat/clear') {
    const body = await readJsonBody(req).catch(() => ({}));
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/chat/clear')) return true;
    chatSession.clear(getActiveChatHistoryPath());
    sendJson(res, 200, {
      ok: true,
      workspaceId: rt.activeWorkspaceId,
      turns: [],
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/chat') {
    const startedAt = Date.now();
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    const sanitized = sanitizeChatInput(body.message);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const isCreatorChat = role === 'creator';
    const loopbackUrl = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
    const modelName = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen2.5:0.5b';
    const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
    const rawBackendMode = typeof body.backendMode === 'string' ? body.backendMode.trim().toLowerCase() : '';
    const requestedMode = ['odin-direct', 'odin-plus-ai', 'lm-first'].includes(rawBackendMode)
      ? rawBackendMode
      : (body.useLoopbackModel === false || !loopbackUrl ? 'odin-direct' : 'odin-plus-ai');

    if (sanitized.isEmpty) {
      sendJson(res, 400, { error: 'Chat message cannot be empty.' });
      return true;
    }

    rt.activeChatRequests += 1;
    try {
      const message = sanitized.cleanText;
      const world = rt.state.engine.store.getWorld('default');
      const isCommandSyntax =
        /@(?:CONCEPT|TASK|METHOD|ACT|FORK|SCOPE|FSM|BAYES|CONSTRAINT|RSP|QUERY\s*:)|>>|<<\s*[a-z0-9_:]/i.test(message) ||
        /^teach\s+/i.test(message);

      if (sanitized.isNoise && !isCommandSyntax) {
        const noiseReply = buildDeterministicConversationalReply({
          subIntent: 'noise',
          message,
          vaultStats: {
            workspaceName: rt.activeWorkspaceManifest?.name || 'Default Canon Vault',
            cards: world.cards.size,
            links: world.links.length,
            synsets: getDefaultYggdrasilLexicon().size,
            whispers: Array.from(world.whispers.values()).filter((w) => !w.dismissed).length,
          },
        });
        const mem = process.memoryUsage();
        sendJson(res, 200, {
          reply: noiseReply,
          mode: 'odin-direct',
          backendMode: requestedMode,
          intent: 'noise',
          abstained: false,
          grounded: true,
          focalNuid: null,
          semanticHits: [],
          beliefContext: [],
          learnedConcept: null,
          directTaught: null,
          manualTeachPrompt: null,
          autoLearnedConcepts: [],
          autoLearnAttempts: [],
          contextacyCompounds: [],
          historyCount: isCreatorChat ? chatSession.list().length : 0,
          odinTelemetry: collectChatOdinTelemetry({
            message,
            world,
            observer,
            role,
            focalNuid: null,
            loreContext: '',
          }),
          odinComparison: null,
          loreScriptResult: null,
          refineryCount: countRefineryRecords(),
          interceptedQueries: [],
          scaffold: preExtractDeterministicScaffold(message),
          loreContext: '',
          latencyMs: Date.now() - startedAt,
          heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
          state: buildStatePayload(observer, role),
        });
        return true;
      }

      const lastCtx = isCreatorChat ? chatSession.getLastGroundedContext() : { focalNuid: null, focalTitle: null };
      if (isCreatorChat) {
        const profilePatch = extractUserProfileUpdates(message);
        if (profilePatch) {
          chatSession.updateUserProfile(profilePatch);
        }
      }
      const activeUserProfile = isCreatorChat ? chatSession.getUserProfile() : null;
      const userProfileContext = activeUserProfile
        ? [
          activeUserProfile.name ? `Name: ${activeUserProfile.name}` : '',
          activeUserProfile.pronouns ? `Pronouns: ${activeUserProfile.pronouns}` : '',
          activeUserProfile.gender ? `Gender: ${activeUserProfile.gender}` : '',
        ]
          .filter(Boolean)
          .join(' | ')
        : undefined;

      const turnIntent = classifyChatTurnIntent(sanitized, {
        history: isCreatorChat ? chatSession.list() : [],
        lastFocalNuid: lastCtx.focalNuid,
        lastFocalTitle: lastCtx.focalTitle,
      });

      const scaffold = preExtractDeterministicScaffold(message);
      const interceptedQueries = [];
      let mutatedWorld = false;
      let mutatedLexicon = false;

      const core = getSessionCore();

      if (requestedMode !== 'lm-first') {
        for (const qLine of scaffold.queryDirectives) {
          const lidQ = parseCognitiveLidQueryDirective(qLine);
          if (lidQ) {
            const targetCard = findCardByRef(world, lidQ.targetRef);
            if (targetCard) {
              const proj = core.projectNode(world, targetCard.nuid, { observer, role, actingForCreator: role === 'creator' }, { zoom: 1 });
              interceptedQueries.push({
                directive: qLine,
                kind: lidQ.kind,
                targetNuid: targetCard.nuid,
                result: proj ? { title: proj.identity.title, sig: proj.identity.sig, boundary: proj.boundary.state, tbdCount: proj.state.unresolvedTbd.length, facts: proj.state.facts } : { blocked: true },
              });
            } else {
              interceptedQueries.push({ directive: qLine, kind: lidQ.kind, error: `Node "${lidQ.targetRef}" not found` });
            }
          }
        }
      }

      // Direct inline teaching ("teach <lemma> is a <hypernym>: <definition>") OR memory-first lookup / self-teaching
      let directTaught = null;
      let manualTeachPrompt = null;
      let learnedConcept = null;
      let inwardVaultQueryMatch = null;
      const autoLearnedConcepts = [];
      const autoLearnAttempts = [];
      const directCmd = isCreatorChat && requestedMode !== 'lm-first' ? parseDirectTeachCommand(message) : null;

      if (isCreatorChat && directCmd) {
        const lex = getDefaultYggdrasilLexicon();
        const rootFallback = defaultRootSynsetForPos(directCmd.pos);
        const defaultHyp = rootFallback.split('.')[0] || 'entity';
        let parentId = rootFallback;
        const rawHyp = directCmd.hypernym;
        if (rawHyp && !['entity', 'act', 'state_property', defaultHyp].includes(rawHyp)) {
          const hitParent = lex.getSynset(rawHyp) ?? lex.lookupSynsetsForWord(rawHyp, directCmd.pos)[0] ?? lex.lookupSynsetsForWord(rawHyp)[0];
          if (hitParent) {
            parentId = hitParent.id;
          } else if (/^[a-z][a-z_-]{1,22}$/.test(rawHyp)) {
            const parentCls = classifyEntitySig({ title: rawHyp, body: directCmd.gloss, pos: directCmd.pos });
            const parentSig =
              parentCls.confidence >= 0.6 && parentCls.sig !== 'LOR' && parentCls.sig !== 'CPT'
                ? parentCls.sig
                : undefined;
            const pRes = lex.commitLexicalProposal({
              lemma: rawHyp,
              pos: directCmd.pos,
              gloss: `Taxonomic category containing concepts such as ${directCmd.lemma}.`,
              ...(parentSig ? { sig: parentSig } : {}),
              hypernymId: rootFallback,
              tags: ['auto-hypernym'],
              actor: observer,
              rationale: `Direct chat teach hypernym for "${directCmd.lemma}"`,
            });
            parentId = pRes.committedSynset?.id ?? rootFallback;
          }
        }
        const parentNode = lex.getSynset(parentId);
        const explicitSig = directCmd.sig ? resolveRecognizedSigil(directCmd.sig, 'CPT') : undefined;
        let inferredSig = explicitSig;
        if (!inferredSig && !(parentNode?.sig && parentNode.sig !== 'CPT')) {
          const cls = classifyEntitySig({
            title: directCmd.lemma,
            pos: directCmd.pos,
            tags: rawHyp ? [rawHyp] : [],
            body: `${rawHyp} ${directCmd.gloss} ${directCmd.meronymParts.join(' ')} ${directCmd.synonyms.join(' ')}`,
          });
          if (cls.sig && cls.sig !== 'LOR' && cls.sig !== 'CPT') {
            inferredSig = resolveRecognizedSigil(cls.sig, 'CPT');
          }
        }
        const commitRes = lex.commitLexicalProposal({
          lemma: directCmd.lemma,
          pos: directCmd.pos,
          gloss: directCmd.gloss,
          ...(inferredSig ? { sig: inferredSig } : {}),
          hypernymId: parentId,
          ...(directCmd.meronymParts.length > 0 ? { meronymParts: directCmd.meronymParts } : {}),
          ...(directCmd.synonyms.length > 0 ? { synonyms: directCmd.synonyms } : {}),
          overwrite: !isSeedSynset(lex.lookupSynsetsForWord(directCmd.lemma, directCmd.pos)[0]),
          actor: observer,
          rationale: 'Direct teaching from Odin Chat',
        });
        if (commitRes.evaluation.ok && commitRes.committedSynset) {
          const syn = commitRes.committedSynset;
          const cardNuid = materializeConceptCardIntoVault(syn, { actor: observer, lexicon: lex });
          const conceptId = formatConceptId(syn.lemma, 1);
          appendRefineryRecord({
            id: `sft-chat-teach-${syn.lemma}-${Date.now().toString(36)}`,
            format: 'sft',
            source: 'chat_direct_teach',
            system: 'Odin LoreScript v5.0 Compiler: define grounded @CONCEPT in Yggdrasil.',
            prompt: `Define and classify "${syn.lemma}" (${syn.pos}) for Odin Yggdrasil.`,
            chosen: renderSynsetLoreScript(lex, syn) || `@CONCEPT:${syn.lemma} { pos: ${syn.pos.toLowerCase()}, gloss: ${JSON.stringify(syn.gloss)} }`,
            metadata: { synsetId: syn.id, conceptId, sig: syn.sig, hypernymId: syn.hypernymId },
          });
          mutatedWorld = true;
          mutatedLexicon = true;
          dismissLexicalWhisperForTerm(syn.lemma, observer);
          directTaught = {
            synsetId: syn.id,
            conceptId,
            lemma: syn.lemma,
            pos: syn.pos,
            sig: syn.sig,
            hypernymId: syn.hypernymId,
            gloss: syn.gloss,
            meronyms: lex.collectInheritedMeronyms(syn.id),
            cardNuid,
          };
        }
      } else if (requestedMode !== 'lm-first') {
        const parsedQuery = extractWhatIsOrLearnPhrase(message, turnIntent);
        if (parsedQuery) {
          const vaultHit = lookupVaultAndConceptInward(world, parsedQuery.phrase, { message, observer, role });
          const hasVaultOrConceptMatch = vaultHit.cards.length > 0 || vaultHit.synsets.length > 0;
          if (parsedQuery.kind === 'what_is' && hasVaultOrConceptMatch) {
            inwardVaultQueryMatch = {
              phrase: parsedQuery.phrase,
              cards: vaultHit.cards,
              synsets: vaultHit.synsets,
              inwardMentions: vaultHit.inwardMentions,
            };
          } else if (body.autoLearn !== false && !rt.state.situationalCortex?.isFrozen?.()) {
            if (requestedMode === 'odin-direct') {
              if (vaultHit.inwardMentions.length > 0) {
                const inwardOnly = await learnUnknownConceptLoop(parsedQuery.phrase, {
                  contextProse: message,
                  inwardMentions: vaultHit.inwardMentions,
                  stageOnly: true,
                });
                if (inwardOnly.mode === 'inward-memory' && inwardOnly.definition) {
                  learnedConcept = inwardOnly;
                }
              }
              if (!learnedConcept && !hasVaultOrConceptMatch) {
                manualTeachPrompt = {
                  term: parsedQuery.phrase.toLowerCase(),
                  contextProse: message,
                };
              }
            } else if (isCreatorChat) {
              learnedConcept = await learnUnknownConceptLoop(parsedQuery.phrase, {
                contextProse: message,
                inwardMentions: vaultHit.inwardMentions,
                endpointUrl: loopbackUrl || undefined,
                modelName,
                apiFormat,
                timeoutMs: 120_000,
                maxRetries: 1,
              });
              if (learnedConcept.status === 'learned_and_committed') {
                if (learnedConcept.sftRecord) {
                  appendRefineryRecord(learnedConcept.sftRecord);
                }
                const lex = getDefaultYggdrasilLexicon();
                const committedSyn = learnedConcept.synsetId ? lex.getSynset(learnedConcept.synsetId) : undefined;
                if (committedSyn) {
                  materializeConceptCardIntoVault(committedSyn, { actor: observer, lexicon: lex });
                  mutatedWorld = true;
                }
                dismissLexicalWhisperForTerm(committedSyn?.lemma ?? parsedQuery.phrase, observer);
                mutatedLexicon = true;
              }
            }
          }
        }
      }

      const useLoopback = Boolean(loopbackUrl && isLoopbackEndpoint(loopbackUrl));

      // Intercept full LoreScript v5.0 inline blocks, typed edges, & @QUERY:recall(...) inside chat
      let loreScriptResult = null;
      if (requestedMode !== 'lm-first' && /@(?:CONCEPT|TASK|METHOD|ACT|FORK|SCOPE|FSM|BAYES|CONSTRAINT|RSP|QUERY\s*:\s*recall)|>>|<<\s*[a-z0-9_:]/i.test(message)) {
        const lsExec = core.executeLoreScriptProgram(message, { commitConcepts: false });
        let mat;
        if (isCreatorChat) {
          mat = applyLoreScriptFromEntry(core, lsExec, {
            actor: observer,
            batchId: `chat-ls-${Date.now().toString(36)}`,
            source: message,
            speculative: true,
          });
          if (mat.persistedEdges > 0 || mat.createdCardNuids.length > 0 || mat.updatedBoundaryNuids.length > 0) {
            mutatedWorld = true;
          }
          if (lsExec.program.ok && lsExec.program.bundle.actions.length > 0 && !mat.skipped) {
            core.actionRegistry.syncToWorld(world);
            mutatedWorld = true;
          }
          if (mat.conceptsCommitted.length > 0) {
            mutatedLexicon = true;
          }
        } else {
          mat = {
            skipped: true,
            reason: 'read_only_observer',
            conceptsCommitted: [],
            persistedEdges: 0,
            createdCardNuids: [],
            updatedBoundaryNuids: [],
            forkResults: [],
          };
          rt.state.coreNeedsFullSync = true;
        }
        reindexWorldSemantics();
        const recallMatches = [];
        for (const q of lsExec.program.queries) {
          if (q.kind === 'recall') {
            const rawHits = semanticIndex.search(q.queryText, q.topK);
            const hits = isCreatorChat
              ? rawHits
              : rawHits.filter((h) => {
                  const card = world.cards.get(h.nuid);
                  return Boolean(
                    card &&
                    filterCardForObserver(world, card, { observer, role, actingForCreator: false }) &&
                    !isCardHeimdallBoundaryRestricted(world, card),
                  );
                });
            recallMatches.push({
              queryText: q.queryText,
              hits,
            });
          }
        }
        const forkOutcomes = mat.forkResults;
        if (isCreatorChat && forkOutcomes.length > 0) mutatedWorld = true;
        loreScriptResult = {
          version: lsExec.program.version,
          ok: lsExec.program.ok,
          conceptsCommitted: mat.conceptsCommitted.map((c) => c.conceptId),
          edgesAdded: lsExec.edgesAdded,
          persistedEdges: mat.persistedEdges,
          createdCardNuids: mat.createdCardNuids,
          htnPlanSteps: lsExec.htnPlan?.ok ? lsExec.htnPlan.plan?.steps.map((s) => s.actionId) ?? [] : [],
          recallMatches,
          forkOutcomes,
          bindings: lsExec.program.ruleset.bindings,
        };
      }

      // Inline automatic unknown-word learning & CONtextacy compound synthesis during natural chat in Odin (Core + LM) mode
      const contextacyCompounds = [];
      const seenContextacyLemmas = new Set();
      let loopbackTransportBroken = false;
      const inlineLearnDeadline = Date.now() + 20_000;

      const chatExclusions = collectEntityAndSourceExclusionTerms(world);
      const chatExcludedPhrases = Array.from(chatExclusions.phrases);

      if (
        isCreatorChat &&
        requestedMode === 'odin-plus-ai' &&
        body.autoLearn !== false &&
        !rt.state.situationalCortex?.isFrozen?.() &&
        useLoopback &&
        !directCmd &&
        !inwardVaultQueryMatch &&
        !learnedConcept &&
        !loreScriptResult &&
        !isCommandSyntax &&
        turnIntent.intent !== 'noise' &&
        turnIntent.intent !== 'tool_request'
      ) {
        const lex = getDefaultYggdrasilLexicon();
        const candidates = extractAutoLearnCandidates(message, {
          lexicon: lex,
          findCardByRef: (tok) => findCardByRef(world, tok),
          stopwords: CHAT_STOPWORDS,
          isReservedRef: (tok) => isReservedSigOrSystemRef(tok, { strictUppercaseSig: false }),
          excludedPhrases: chatExcludedPhrases,
          maxCandidates: 3,
        });
        for (const word of candidates) {
          if (Date.now() > inlineLearnDeadline) break;
          const inwardMentions = gatherInwardMentionsForTerm(world, word, message, {
            observer,
            role,
            actingForCreator: role === 'creator',
          });
          const learned = await learnUnknownConceptLoop(word, {
            contextProse: message,
            inwardMentions,
            endpointUrl: loopbackUrl,
            modelName,
            apiFormat,
            timeoutMs: 12_000,
            maxRetries: 1,
          });
          autoLearnAttempts.push({
            term: word,
            status: learned.status,
            ...(learned.errorReason ? { errorReason: learned.errorReason } : {}),
            ...(learned.violations?.length ? { violations: learned.violations } : {}),
          });
          if (learned.status === 'learned_and_committed') {
            if (learned.sftRecord) {
              appendRefineryRecord(learned.sftRecord);
            }
            const committedSyn = learned.synsetId ? lex.getSynset(learned.synsetId) : undefined;
            let cardNuid = null;
            if (committedSyn) {
              cardNuid = materializeConceptCardIntoVault(committedSyn, { actor: observer, lexicon: lex });
              mutatedWorld = true;
            }
            dismissLexicalWhisperForTerm(committedSyn?.lemma ?? word, observer);
            mutatedLexicon = true;
            autoLearnedConcepts.push({
              term: committedSyn?.lemma ?? word,
              synsetId: learned.synsetId,
              pos: learned.pos ?? committedSyn?.pos ?? 'NOUN',
              sig: learned.sig ?? committedSyn?.sig ?? 'CPT',
              hypernym: learned.hypernym ?? 'entity',
              definition: learned.definition ?? committedSyn?.gloss ?? '',
              ...(cardNuid ? { cardNuid } : {}),
            });
          } else if (
            learned.status === 'queued_tbd_offline' &&
            /Loopback request failed|Loopback HTTP|ECONNREFUSED|abort/i.test(learned.errorReason ?? '')
          ) {
            loopbackTransportBroken = true;
            break;
          }
        }
      }

      if (requestedMode !== 'lm-first' && !isCommandSyntax && turnIntent.intent !== 'noise' && turnIntent.intent !== 'tool_request') {
        const lex = getDefaultYggdrasilLexicon();
        const nonConceptTitles = Array.from(world.cards.values())
          .filter((c) => !c.deleted && !c.nuid.startsWith('CONCEPT:') && c.nuid !== ROOT_ANCHOR_NUID)
          .map((c) => c.title);

        for (const known of matchKnownCompoundConcepts(message, lex)) {
          if (seenContextacyLemmas.has(known.lemma)) continue;
          seenContextacyLemmas.add(known.lemma);
          const knownCard = findCardByRef(world, formatConceptId(known.lemma, 1)) ?? findCardByRef(world, known.phrase);
          contextacyCompounds.push({
            phrase: known.phrase,
            lemma: known.lemma,
            components: known.components,
            synsetId: known.synsetId,
            sig: known.sig,
            hypernym: known.hypernym ?? 'entity',
            definition: known.gloss,
            newlyFormed: false,
            ...(knownCard ? { cardNuid: knownCard.nuid } : {}),
          });
        }

        if (
          isCreatorChat &&
          requestedMode === 'odin-plus-ai' &&
          body.autoLearn !== false &&
          !rt.state.situationalCortex?.isFrozen?.() &&
          useLoopback &&
          !loopbackTransportBroken &&
          Date.now() <= inlineLearnDeadline
        ) {
          const compoundCandidates = extractCompoundConceptCandidates(message, {
            lexicon: lex,
            maxCompounds: 1,
            includeKnown: true,
            existingCardTitles: nonConceptTitles,
            excludedPhrases: chatExcludedPhrases,
          });
          for (const cand of compoundCandidates) {
            if (cand.alreadyKnown || seenContextacyLemmas.has(cand.lemma)) continue;
            if (Date.now() > inlineLearnDeadline) break;
            const compRes = await learnCompoundConceptLoop(cand, {
              contextProse: message,
              endpointUrl: loopbackUrl,
              modelName,
              apiFormat,
              timeoutMs: 15_000,
              maxRetries: 1,
            });
            if (compRes.status === 'learned_and_committed') {
              if (compRes.sftRecord) {
                appendRefineryRecord(compRes.sftRecord);
              }
              const committedSyn = compRes.synsetId ? lex.getSynset(compRes.synsetId) : undefined;
              let cardNuid = null;
              if (committedSyn) {
                cardNuid = materializeConceptCardIntoVault(committedSyn, { actor: observer, lexicon: lex });
                mutatedWorld = true;
              }
              mutatedLexicon = true;
              seenContextacyLemmas.add(cand.lemma);
              contextacyCompounds.push({
                phrase: compRes.phrase,
                lemma: compRes.lemma,
                components: compRes.components,
                synsetId: compRes.synsetId,
                sig: compRes.sig ?? committedSyn?.sig ?? 'CPT',
                hypernym: compRes.hypernym ?? 'entity',
                definition: compRes.definition ?? committedSyn?.gloss ?? '',
                newlyFormed: true,
                ...(cardNuid ? { cardNuid } : {}),
              });
            } else if (
              compRes.status === 'queued_tbd_offline' &&
              /Loopback request failed|Loopback HTTP|ECONNREFUSED|abort/i.test(compRes.errorReason ?? '')
            ) {
              break;
            }
          }
        }
      }

      const actingForCreator = role === 'creator';
      const visibleCardsForChat = rt.state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator });
      const visibleCardMapForChat = new Map(visibleCardsForChat.map((c) => [c.nuid, c]));

      reindexWorldSemantics();
      const queryForGrounding = turnIntent.strippedQuery || message;
      const semanticHits = semanticIndex.search(queryForGrounding, 6).filter((h) => visibleCardMapForChat.has(h.nuid));
      const isGapQuery = /\b(?:tbd|unresolved|epistemic\s+gap|gaps?|merge[\s_-]?candidates?)\b/i.test(message);
      const isCommandOrMetaTurn = Boolean(
        directTaught ||
        manualTeachPrompt ||
        learnedConcept ||
        loreScriptResult ||
        interceptedQueries.length > 0 ||
        (body.focalNuid && visibleCardMapForChat.has(body.focalNuid)) ||
        isGapQuery,
      );
      const chatAliasesByTarget = new Map();
      for (const al of world.nuidAliases.values()) {
        if (!al?.surface || !al?.targetNuid) continue;
        const arr = chatAliasesByTarget.get(al.targetNuid) ?? [];
        if (!arr.includes(al.surface)) arr.push(al.surface);
        chatAliasesByTarget.set(al.targetNuid, arr);
      }

      const isAlwaysOdinTool =
        turnIntent.intent === 'tool_request' &&
        ['task_create', 'task_status', 'task_step', 'task_control', 'organize_sources'].includes(turnIntent.subIntent);
      const isTaskPromptTurn = turnIntent.intent === 'conversational' && turnIntent.subIntent === 'task_prompt';
      const loopbackCfg = useLoopback ? { endpointUrl: loopbackUrl, modelName, apiFormat } : null;

      let toolResult = null;
      if (turnIntent.intent === 'tool_request' && (requestedMode !== 'lm-first' || isAlwaysOdinTool) && !isCommandOrMetaTurn) {
        toolResult = await executeChatTool(turnIntent, {
          state: rt.state,
          world,
          core,
          observer,
          role,
          lexicon: getDefaultYggdrasilLexicon(),
          getActiveParsedWhispers,
          findCardByRef,
          allocateNextNuid,
          makeUniqueLinkId,
          normalizeEdgeDirection,
          normalizeContainmentAxis,
          planNornLearning,
          runValkyrieFork,
          runSingleSleepCycleStep,
          harvestWhispersFromText,
          VALKYRIE_ROSTER,
          syncWorldAndPersist,
          persistPersonalVault,
          recordTrace,
          getFocalNuid,
          conceptOps: buildConceptOps(observer, role),
          taskOps: buildTaskOps(observer, role, loopbackCfg, { allowDuringCurrentChat: true }),
          sourceOps: buildSourceOps(observer),
          loopback: loopbackCfg,
        });
      }

      const isToolTurn = Boolean(toolResult);
      const isPureConversational = turnIntent.intent === 'conversational' && !isCommandOrMetaTurn && !isToolTurn;
      const isFollowupTurn =
        turnIntent.intent === 'followup' &&
        !isCommandOrMetaTurn &&
        !isToolTurn &&
        Boolean(turnIntent.carryFocalNuid && visibleCardMapForChat.has(turnIntent.carryFocalNuid));

      let isConceptQueryMatched = false;
      const conceptQueryCards = [];
      const conceptQuerySynsets = [];
      if (inwardVaultQueryMatch && !isCommandOrMetaTurn && !isToolTurn) {
        for (const c of inwardVaultQueryMatch.cards) {
          if (c && !c.deleted && !conceptQueryCards.some((x) => x.nuid === c.nuid)) {
            conceptQueryCards.push(c);
          }
        }
        for (const s of inwardVaultQueryMatch.synsets) {
          if (s && !conceptQuerySynsets.some((x) => x.synsetId === s.synsetId)) {
            conceptQuerySynsets.push(s);
          }
        }
        isConceptQueryMatched = conceptQuerySynsets.length > 0 || conceptQueryCards.length > 0;
      }
      if (turnIntent.intent === 'concept_query' && !isCommandOrMetaTurn && !isToolTurn && turnIntent.targetPhrase) {
        const lex = getDefaultYggdrasilLexicon();
        const tPhrase = turnIntent.targetPhrase;
        const tLemma = tPhrase.replace(/\s+/g, '_');
        const tWords = tPhrase.split(/\s+/).filter(Boolean);
        const compProf = lex.lookupWordProfile(tLemma, { contextText: message });
        if (compProf && !conceptQuerySynsets.some((p) => p.synsetId === compProf.synsetId)) {
          conceptQuerySynsets.push(compProf);
        }
        const compCard = findCardByRef(world, formatConceptId(tLemma, 1)) ?? findCardByRef(world, tPhrase);
        if (compCard && !compCard.deleted && !conceptQueryCards.some((c) => c.nuid === compCard.nuid)) {
          conceptQueryCards.push(compCard);
        }
        for (const w of tWords) {
          const wProf = lex.lookupWordProfile(w, { contextText: message });
          if (wProf && !conceptQuerySynsets.some((p) => p.synsetId === wProf.synsetId)) {
            conceptQuerySynsets.push(wProf);
          }
          const wCard = findCardByRef(world, formatConceptId(w, 1)) ?? findCardByRef(world, w);
          if (wCard && !wCard.deleted && !conceptQueryCards.some((c) => c.nuid === wCard.nuid)) {
            conceptQueryCards.push(wCard);
          }
        }
        isConceptQueryMatched = conceptQuerySynsets.length > 0 || conceptQueryCards.length > 0;
      }

      let grounding = {
        grounded: false,
        abstained: false,
        reason: 'conversational',
        matchedNuids: [],
        exactEntityNuids: [],
        distinctiveTerms: [],
        unmatchedProperTerms: [],
        bestOverlapRatio: 0,
      };
      let chatAbstained = false;
      let effectiveSemanticHits = [];

      if (isToolTurn) {
        chatAbstained = false;
        effectiveSemanticHits = [];
        grounding = {
          grounded: true,
          abstained: false,
          reason: `tool:${toolResult.tool}`,
          matchedNuids: [],
          exactEntityNuids: [],
          distinctiveTerms: [],
          unmatchedProperTerms: [],
          bestOverlapRatio: 1,
        };
      } else if (isPureConversational) {
        chatAbstained = false;
        effectiveSemanticHits = [];
      } else if (isFollowupTurn) {
        const carriedCard = visibleCardMapForChat.get(turnIntent.carryFocalNuid);
        grounding = {
          grounded: true,
          abstained: false,
          reason: 'followup_context',
          matchedNuids: [turnIntent.carryFocalNuid],
          exactEntityNuids: [turnIntent.carryFocalNuid],
          distinctiveTerms: [],
          unmatchedProperTerms: [],
          bestOverlapRatio: 1,
        };
        effectiveSemanticHits = semanticHits.filter((h) => h.nuid === turnIntent.carryFocalNuid);
        if (carriedCard && !effectiveSemanticHits.some((h) => h.nuid === carriedCard.nuid)) {
          effectiveSemanticHits.unshift({
            nuid: carriedCard.nuid,
            title: carriedCard.title,
            scoreMilli: 1000,
            matchedTerms: ['followup'],
          });
        }
      } else if (isConceptQueryMatched) {
        const matchedPhraseTerms = (inwardVaultQueryMatch?.phrase || turnIntent.targetPhrase || '')
          .split(/\s+/)
          .filter(Boolean);
        chatAbstained = false;
        grounding = {
          grounded: true,
          abstained: false,
          reason: 'concept_query',
          matchedNuids: conceptQueryCards.map((c) => c.nuid),
          exactEntityNuids: conceptQueryCards.map((c) => c.nuid),
          distinctiveTerms: matchedPhraseTerms,
          unmatchedProperTerms: [],
          bestOverlapRatio: 1,
        };
        effectiveSemanticHits = conceptQueryCards.map((c, idx) => ({
          nuid: c.nuid,
          title: c.title,
          scoreMilli: idx === 0 ? 1000 : 880,
          matchedTerms: matchedPhraseTerms,
        }));
      } else {
        grounding = evaluateVaultQueryGrounding({
          query: queryForGrounding,
          semanticHits,
          cards: visibleCardsForChat,
          links: world.links,
          aliasesByTarget: chatAliasesByTarget,
          rootAnchorNuid: ROOT_ANCHOR_NUID,
        });
        chatAbstained = !isCommandOrMetaTurn && grounding.abstained;
        effectiveSemanticHits = chatAbstained ? [] : semanticHits;
        if (!chatAbstained && !isCommandOrMetaTurn && grounding.matchedNuids.length > 0) {
          const matchedSet = new Set(grounding.matchedNuids);
          effectiveSemanticHits = semanticHits.filter((h) => matchedSet.has(h.nuid));
          for (const exactId of grounding.exactEntityNuids) {
            if (!effectiveSemanticHits.some((h) => h.nuid === exactId)) {
              const c = visibleCardMapForChat.get(exactId);
              if (c) {
                effectiveSemanticHits.unshift({ nuid: c.nuid, title: c.title, scoreMilli: 1000, matchedTerms: grounding.distinctiveTerms });
              }
            }
          }
        }
      }

      const msgLower = queryForGrounding.toLowerCase();
      const firstNonConceptNuid = (nuids) =>
        (Array.isArray(nuids) ? nuids : []).find((nuid) => {
          const c = visibleCardMapForChat.get(nuid);
          return Boolean(c && !c.deleted && !isLexicalConceptCard(c) && nuid !== ROOT_ANCHOR_NUID);
        }) ?? null;
      let focalNuid = null;
      if (!chatAbstained && !isPureConversational && !isToolTurn) {
        focalNuid =
          body.focalNuid && visibleCardMapForChat.has(body.focalNuid)
            ? body.focalNuid
            : isFollowupTurn
              ? turnIntent.carryFocalNuid
              : isConceptQueryMatched
                ? (conceptQueryCards[0]?.nuid ?? null)
                : firstNonConceptNuid(grounding.exactEntityNuids) ??
                  firstNonConceptNuid(effectiveSemanticHits.map((h) => h.nuid)) ??
                  grounding.exactEntityNuids[0] ??
                  effectiveSemanticHits[0]?.nuid ??
                  visibleCardsForChat.find(
                    (c) => !c.deleted && (msgLower.includes(c.title.toLowerCase()) || msgLower.includes(c.nuid.toLowerCase())),
                  )?.nuid ??
                  (actingForCreator ? getFocalNuid(world) : visibleCardsForChat.find((c) => c.nuid !== ROOT_ANCHOR_NUID)?.nuid ?? null);
      } else if (isToolTurn && toolResult?.cardNuid) {
        focalNuid = toolResult.cardNuid;
      }

      let loreContext = '';
      if (!chatAbstained && !isToolTurn && focalNuid && visibleCardMapForChat.has(focalNuid)) {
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

      const chatCardEvidence = [];
      if (!chatAbstained && !isPureConversational && !isToolTurn) {
        const adjForChat = getLinksByCardNuid(world);
        const seenEvIds = new Set();
        const pushCardEv = (c) => {
          if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID || seenEvIds.has(c.nuid)) return;
          const vis = rt.state.engine.queries.card.get({ nuid: c.nuid, observer, role, actingForCreator });
          if (!vis || vis.deleted) return;
          seenEvIds.add(c.nuid);
          chatCardEvidence.push({
            sourceId: vis.nuid,
            title: vis.title,
            sig: vis.sig,
            snippet: String(vis.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 220),
            relations: collectIncidentRelationStrings(world, adjForChat, vis, 4, { actingForCreator }),
          });
        };
        for (const c of conceptQueryCards) {
          if (chatCardEvidence.length >= 4) break;
          pushCardEv(c);
        }
        if (focalNuid && world.cards.has(focalNuid) && chatCardEvidence.length < 4) {
          pushCardEv(world.cards.get(focalNuid));
        }
        for (const hit of effectiveSemanticHits) {
          if (chatCardEvidence.length >= 4) break;
          if (hit?.nuid && world.cards.has(hit.nuid)) pushCardEv(world.cards.get(hit.nuid));
        }
        for (const m of inwardVaultQueryMatch?.inwardMentions ?? []) {
          if (chatCardEvidence.length >= 4) break;
          if (!m?.sourceId || seenEvIds.has(m.sourceId)) continue;
          seenEvIds.add(m.sourceId);
          chatCardEvidence.push({
            sourceId: m.sourceId,
            title: m.title ?? m.sourceId,
            sig: 'MEM',
            snippet: String(m.snippet ?? '').replace(/\s+/g, ' ').trim().slice(0, 220),
            relations: Array.isArray(m.relations) ? m.relations.slice(0, 4) : [],
          });
        }
      }
      const chatCardEvidenceText = chatCardEvidence.length > 0
        ? chatCardEvidence
          .map((e) => `- [${e.sourceId}] ${e.title} (${e.sig}): ${e.snippet}${e.relations.length ? ` | links: ${e.relations.join('; ')}` : ''}`)
          .join('\n')
          .slice(0, 900)
        : '';

      const odinTelemetry = collectChatOdinTelemetry({
        message,
        world,
        observer,
        role,
        focalNuid,
        loreContext,
      });

      const pendingWhisperCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
      const vaultStats = {
        workspaceName: rt.activeWorkspaceManifest?.name || 'Default Canon Vault',
        cards: world.cards.size,
        links: world.links.length,
        synsets: getDefaultYggdrasilLexicon().size,
        whispers: pendingWhisperCount,
      };

      const odinDirectReply = isToolTurn
        ? toolResult.summary
        : isPureConversational
          ? buildDeterministicConversationalReply({
            subIntent: turnIntent.subIntent,
            message,
            vaultStats,
            history: chatSession.list(),
            autoLearnedConcepts,
            lastFocalTitle: lastCtx.focalTitle,
            userProfile: activeUserProfile,
          })
          : buildOfflineGroundedReply({
            message,
            world,
            observer,
            role,
            focalNuid,
            semanticHits: effectiveSemanticHits,
            interceptedQueries,
            loreScriptResult,
            learnedConcept,
            directTaught,
            manualTeachPrompt,
            loreContext,
            odinTelemetry,
            abstained: chatAbstained,
          });

      let reply = '';
      let replyMode = requestedMode;
      let fallbackReason = null;
      let odinComparison = null;
      const lmHistory = chatSession.getLmHistory(6);
      let evidencePacket = null;
      try {
        const queryEntities = Array.from(
          new Set(
            [
              focalNuid,
              ...effectiveSemanticHits.slice(0, 6).map((h) => h.nuid || h.title),
            ]
              .map((s) => String(s ?? '').trim())
              .filter(Boolean),
          ),
        );
        evidencePacket = buildEvidencePacket(rt.state.engine, 'default', queryEntities, {
          tokenBudget: 600,
          observer,
          role,
          actingForCreator,
        });
      } catch {
        evidencePacket = null;
      }
      const evidencePacketText = evidencePacket
        ? [
          evidencePacket.facts.length > 0 ? `EVIDENCE FACTS:\n${evidencePacket.facts.map((f) => f.line).join('\n')}` : '',
          evidencePacket.spans.length > 0
            ? `EVIDENCE SPANS:\n${evidencePacket.spans.map((s) => `[${s.id}] ${s.title}: ${s.text}`).join('\n')}`
            : '',
          evidencePacket.gaps.length > 0 ? `GAPS:\n${evidencePacket.gaps.join('\n')}` : '',
        ]
          .filter(Boolean)
          .join('\n\n')
        : '';
      let answerVerification = null;

      if (requestedMode === 'lm-first') {
        const matchedSources = resolveScopedSourcesFromText(world, message);
        const hasNamedSource = matchedSources.boxNuids.length > 0 || matchedSources.sourceDocs.length > 0;
        const matchingTask = hasNamedSource
          ? listTaskCards(world).find((t) =>
            t.scopeBoxes.some((b) => matchedSources.boxNuids.includes(b)) ||
            t.scopeDocs.some((d) => matchedSources.sourceDocs.includes(d)))
          : null;

        if (isToolTurn) {
          reply = toolResult.summary;
          replyMode = 'odin-direct';
        } else if (isTaskPromptTurn) {
          reply = odinDirectReply;
          replyMode = 'odin-direct';
        } else if (hasNamedSource && matchingTask && matchingTask.findings.length > 0) {
          const topList = matchingTask.findings
            .slice(0, 4)
            .map((f, idx) => `${idx + 1}. [${f.confidenceMilli}/1000 ${f.commitTier}] ${f.label} (cards: ${f.sources.join(', ')})`)
            .join('\n');
          reply = `Verified task findings for ${matchingTask.scopeDocs.join(', ') || 'scoped source'} (Task ${matchingTask.nuid}):\n${topList}`;
          replyMode = 'odin-direct';
          chatAbstained = false;
        } else if (hasNamedSource) {
          const srcLabel = matchedSources.sourceDocs[0] || 'that source';
          const taskHint = matchingTask
            ? `Task ${matchingTask.nuid} is "${matchingTask.status}" (step ${matchingTask.stepIndex}/${matchingTask.steps.length}: ${matchingTask.currentStep}) with no verified answer yet.`
            : `No investigation task has resolved verified findings for "${srcLabel}" yet — say "your task is to ..." to investigate the cards instead of guessing.`;
          reply = `I don't have verified card-grounded findings to answer that question about "${srcLabel}" yet. ${taskHint}`;
          replyMode = 'odin-direct';
          chatAbstained = true;
          fallbackReason = 'lm_first_source_guard';
        } else {
          const rawRes = useLoopback
            ? await callRawLoopbackLm({
              endpointUrl: loopbackUrl,
              apiFormat,
              modelName,
              prompt: guardPromptText(message, 2000),
              lockPriority: 'high',
              lockSource: 'chat-lm',
              lockLabel: 'Direct Chat',
            })
            : { ok: false, error: loopbackUrl ? 'Blocked non-loopback endpoint URL' : 'No local loopback LM URL configured' };
          if (rawRes.ok) {
            const checkedRaw = sanitizeLoopbackChatReply(rawRes.text, { userPrompt: message });
            reply = checkedRaw.ok ? checkedRaw.text : rawRes.text;
            replyMode = 'lm-first';
            const lmAudit = collectChatOdinTelemetry({
              message: reply,
              world,
              observer,
              role,
              focalNuid,
              loreContext,
            });
            odinComparison = {
              reply: odinDirectReply.slice(0, 1200),
              unverifiedTermsInLmReply: (lmAudit.lexicalGaps ?? []).slice(0, 6),
              groundedTermsInLmReply: (lmAudit.yggdrasilHits ?? []).slice(0, 6),
            };
          } else {
            reply = 'Local LM is offline or unreachable for LM-First mode. Configure/test your local loopback LM (127.0.0.1) or switch to Odin (Core + LM).';
            replyMode = 'lm-first-offline';
            fallbackReason = rawRes.error;
            odinComparison = {
              reply: odinDirectReply.slice(0, 1200),
              unverifiedTermsInLmReply: [],
              groundedTermsInLmReply: [],
            };
          }
        }
      } else if (chatAbstained) {
        reply = odinDirectReply;
        replyMode = 'odin-direct';
      } else if (requestedMode === 'odin-plus-ai') {
        if (isToolTurn) {
          reply = toolResult.summary;
          replyMode = 'odin-direct';
        } else if (useLoopback) {
          if (isPureConversational) {
            const isSocialPhatic = ['greeting', 'farewell', 'thanks', 'ack'].includes(turnIntent.subIntent);
            const learnedLines = isSocialPhatic
              ? []
              : [
                ...autoLearnedConcepts.map((c) => `- Concept "${c.term}": ${c.definition}`),
                ...contextacyCompounds.map((c) => `- Compound concept "${c.phrase}": ${c.definition}`),
              ];
            const recapLines =
              turnIntent.subIntent === 'recap'
                ? chatSession.list().slice(-6).map((t) => `- ${t.role === 'user' ? 'User' : 'Odin'}: ${guardPromptText(t.text, 140)}`)
                : [];
            const conversationalStatusContext = [
              `WORKSPACE STATUS: "${vaultStats.workspaceName}" | ${vaultStats.cards} cards | ${vaultStats.links} links | ${vaultStats.synsets} Yggdrasil synsets | ${vaultStats.whispers} pending whispers.`,
              lastCtx.focalTitle ? `ACTIVE TOPIC: ${lastCtx.focalTitle}` : '',
              learnedLines.length > 0 ? `UNDERSTOOD CONCEPTS:\n${learnedLines.join('\n')}` : '',
              recapLines.length > 0 ? `SESSION RECAP:\n${recapLines.join('\n')}` : '',
            ]
              .filter(Boolean)
              .join('\n');
            const synth = await generateGroundedOrLoopback({
              seed: 1337,
              loreContextText: conversationalStatusContext,
              userProfileContext,
              actorLabel: 'Odin',
              goalSummary: message.slice(0, 140),
              useLoopbackModel: true,
              endpointUrl: loopbackUrl,
              modelName,
              apiFormat,
              userPrompt: guardPromptText(message, 1200),
              conversationHistory: lmHistory,
              conversationalMode: true,
              timeoutMs: 45_000,
              systemContract: isSocialPhatic
                ? 'You are Odin, a friendly and concise assistant. Respond naturally to the greeting or social remark in 1-2 warm sentences without reciting dictionary definitions or claiming the user\'s name.'
                : 'You are Odin, a friendly and concise Neuro-Cognitive Contextual LM. Reply naturally in 1-3 sentences grounded in your workspace status, understood concepts, and recent conversation. Never claim the user\'s name as your own and never fabricate vault cards or facts.',
            });
            if (synth.mode === 'loopback-slm') {
              const sanitizedReply = sanitizeLoopbackChatReply(synth.prose, { userPrompt: message });
              const verifiedReply = sanitizedReply.ok
                ? verifyLmChatReply(sanitizedReply.text, { userProfile: activeUserProfile })
                : { ok: false, reason: sanitizedReply.reason };
              if (verifiedReply.ok) {
                reply = verifiedReply.text;
                replyMode = 'odin-plus-ai';
              } else {
                fallbackReason = verifiedReply.reason;
                reply = odinDirectReply;
                replyMode = 'odin-direct';
              }
            } else {
              fallbackReason = synth.fallbackReason ?? 'Loopback LM unreachable';
              reply = odinDirectReply;
              replyMode = 'odin-direct';
            }
          } else {
            const lexGrounding = odinTelemetry.yggdrasilHits.slice(0, 5).map(
              (h) => `${h.lemma} (${h.pos}, ${h.sig}, is_a: ${h.hypernym}): ${h.gloss}`,
            );
            for (const cProf of conceptQuerySynsets) {
              const line = `${cProf.lemma.replace(/_/g, ' ')} (${cProf.pos}, ${cProf.sig}, is_a: ${cProf.hypernym ?? 'entity'}): ${cProf.gloss}`;
              if (!lexGrounding.includes(line)) lexGrounding.unshift(line);
            }
            for (const cc of contextacyCompounds) {
              const line = `Compound "${cc.phrase}" (${cc.sig}, is_a: ${cc.hypernym}, parts: ${cc.components.join(' + ')}): ${cc.definition}`;
              if (!lexGrounding.includes(line)) lexGrounding.unshift(line);
            }
            for (const al of autoLearnedConcepts) {
              lexGrounding.unshift(`Learned ${al.term} (${al.pos}, ${al.sig}, is_a: ${al.hypernym}): ${al.definition}`);
            }
            if (learnedConcept?.definition) {
              lexGrounding.unshift(`Learned ${learnedConcept.term}: ${learnedConcept.definition} (is_a: ${learnedConcept.hypernym ?? 'entity'})`);
            }
            const primaryExpectedConcept =
              isConceptQueryMatched && conceptQuerySynsets[0]
                ? {
                  phrase: conceptQuerySynsets[0].lemma.replace(/_/g, ' '),
                  definition: conceptQuerySynsets[0].gloss,
                  hypernym: conceptQuerySynsets[0].hypernym ?? 'entity',
                }
                : turnIntent.intent === 'concept_query' && learnedConcept?.status === 'learned_and_committed' && learnedConcept.definition
                  ? {
                    phrase: String(learnedConcept.term ?? '').replace(/_/g, ' '),
                    definition: learnedConcept.definition,
                    hypernym: learnedConcept.hypernym ?? 'entity',
                  }
                  : turnIntent.intent === 'concept_query' && contextacyCompounds[0]?.definition
                    ? {
                      phrase: contextacyCompounds[0].phrase,
                      definition: contextacyCompounds[0].definition,
                      hypernym: contextacyCompounds[0].hypernym ?? 'entity',
                    }
                    : null;
            const synth = await generateGroundedOrLoopback({
              seed: 1337,
              loreContextText: [
                loreContext,
                chatCardEvidenceText ? `CARD EVIDENCE:\n${chatCardEvidenceText}` : '',
                lexGrounding.length > 0 ? `YGGDRASIL SYNSETS:\n${lexGrounding.join('\n')}` : '',
                scaffold.compactPrompt,
                evidencePacketText,
                interceptedQueries.length > 0 ? `INTERCEPTED: ${JSON.stringify(interceptedQueries)}` : '',
              ]
                .filter(Boolean)
                .join('\n\n'),
              userProfileContext,
              actorLabel: 'Odin',
              goalSummary: message.slice(0, 140),
              planSteps: interceptedQueries.map((q) => q.directive),
              useLoopbackModel: true,
              endpointUrl: loopbackUrl,
              modelName,
              apiFormat,
              userPrompt: guardPromptText(message, 2000),
              conversationHistory: lmHistory,
              timeoutMs: 60_000,
              systemContract:
                'You are Odin (Neuro-Cognitive Contextual LM). Answer strictly from the provided @LORE_CONTEXT 1 horizon, Yggdrasil synsets, deterministic scaffold, and intercepted Huginn queries. Never claim the user\'s name and never fabricate facts marked [TBD].',
            });
            if (synth.mode === 'loopback-slm') {
              const sanitizedReply = sanitizeLoopbackChatReply(synth.prose, { userPrompt: message });
              const verifiedReply = sanitizedReply.ok
                ? verifyLmChatReply(sanitizedReply.text, {
                  userProfile: activeUserProfile,
                  expectedConcept: primaryExpectedConcept,
                })
                : { ok: false, reason: sanitizedReply.reason };
              let packetCitationOk = true;
              if (verifiedReply.ok && evidencePacket) {
                const explicitCites = Array.from(new Set(String(verifiedReply.text ?? '').match(/\b[FS]\d+\b/g) ?? []));
                const lowReply = String(verifiedReply.text ?? '').toLowerCase();
                const inferredCites = explicitCites.length > 0
                  ? explicitCites
                  : [
                    ...evidencePacket.facts
                      .filter((f) => {
                        const head = f.line.replace(/^F\d+\s+/, '').split(/\s+--/)[0]?.trim().toLowerCase();
                        return Boolean(head && lowReply.includes(head));
                      })
                      .map((f) => f.id),
                    ...evidencePacket.spans
                      .filter((s) => Boolean(s.title && lowReply.includes(s.title.toLowerCase())))
                      .map((s) => s.id),
                  ];
                answerVerification = verifyAnswerAgainstEvidencePacket(
                  { answer: verifiedReply.text, citations: inferredCites, abstain: false },
                  evidencePacket,
                );
                if (!answerVerification.ok) packetCitationOk = false;
              } else {
                answerVerification = {
                  ok: verifiedReply.ok,
                  abstainRecommended: !verifiedReply.ok,
                  violations: verifiedReply.ok ? [] : [verifiedReply.reason || 'lm_reply_rejected'],
                  validCitations: [],
                };
              }
              if (verifiedReply.ok && packetCitationOk) {
                reply = verifiedReply.text;
                replyMode = 'odin-plus-ai';
              } else {
                fallbackReason =
                  (!packetCitationOk && answerVerification?.violations?.length)
                    ? answerVerification.violations.join('; ')
                    : (verifiedReply.reason || 'evidence_packet_citation_mismatch');
                reply = primaryExpectedConcept
                  ? `"${primaryExpectedConcept.phrase}": ${primaryExpectedConcept.definition} (is_a: ${primaryExpectedConcept.hypernym})`
                  : odinDirectReply;
                replyMode = 'odin-direct';
                if (!packetCitationOk) chatAbstained = true;
              }
            } else {
              fallbackReason = synth.fallbackReason ?? 'Loopback LM unreachable';
              reply = odinDirectReply;
              replyMode = 'odin-direct';
            }
          }
        } else {
          fallbackReason = loopbackUrl ? 'Blocked non-loopback endpoint URL' : 'No local loopback LM URL configured';
          reply = odinDirectReply;
          replyMode = 'odin-direct';
        }
      } else {
        reply = odinDirectReply;
        replyMode = 'odin-direct';
      }

      if (
        isCreatorChat &&
        requestedMode !== 'lm-first' &&
        !directCmd &&
        !learnedConcept &&
        !isToolTurn &&
        !isPureConversational &&
        turnIntent.intent !== 'noise' &&
        turnIntent.intent !== 'question' &&
        !message.trim().endsWith('?')
      ) {
        const harvested = harvestWhispersFromText(message, { targetNuid: focalNuid, maxNew: 6, observer });
        if (harvested.length > 0) mutatedWorld = true;
      }

      const focalCard = focalNuid ? visibleCardMapForChat.get(focalNuid) ?? null : null;
      const curiosityQuestions = [];
      if (
        isCreatorChat &&
        requestedMode !== 'lm-first' &&
        !isToolTurn &&
        !isPureConversational &&
        !chatAbstained &&
        focalCard &&
        !focalCard.deleted &&
        !isLexicalConceptCard(focalCard) &&
        !isSystemProtectedCard(focalCard) &&
        !focalCard.tags?.includes('source-box') &&
        !focalCard.tags?.includes('odin-task')
      ) {
        const sigHarvested = harvestMissingSigFieldWhispers(observer, role, {
          targetNuid: focalCard.nuid,
          maxPerCard: 2,
          maxTotal: 2,
        });
        if (sigHarvested.length > 0) mutatedWorld = true;
        for (const pw of getActiveParsedWhispers()) {
          if (pw.targetNuid === focalCard.nuid && (pw.kind === 'missing_sig_field' || pw.kind === 'tbd_field')) {
            curiosityQuestions.push({
              whisperId: pw.id,
              cardNuid: focalCard.nuid,
              cardTitle: focalCard.title,
              cardSig: focalCard.sig,
              field: pw.field,
              fieldLabel: pw.fieldLabel || pw.field,
              question: pw.question,
            });
            if (curiosityQuestions.length >= 2) break;
          }
        }
      }

      if (isCreatorChat && (mutatedWorld || mutatedLexicon)) {
        syncWorldAndPersist({ reindex: false, saveVault: mutatedWorld, saveLexicon: mutatedLexicon });
      }

      if (isCreatorChat) {
        chatSession.append({
          role: 'user',
          text: message,
          intent: turnIntent.intent,
        });
        // Ring 1 Job 0: route chat turns into the bounded working episodic buffer (never directly into canon cards).
        appendWorkingEpisodicBufferEntry({
          sourceKind: 'chat',
          sourceId: rt.activeWorkspaceId || 'default',
          text: message.slice(0, 400),
          salienceSignals: {
            newEntity: autoLearnedConcepts.length > 0 ? 1 : 0,
            explicitFact: isCommandSyntax ? 1 : 0,
            correction: /\b(?:actually|correction|instead|not true|wrong)\b/i.test(message) ? 1 : 0,
            decision: /\b(?:decided|decision|approved|locked|let's use|we will)\b/i.test(message) ? 1 : 0,
            repeat: 0,
          },
          ageTicks: 0,
          triaged: false,
        });
        chatSession.append({
          role: 'assistant',
          text: reply,
          mode: replyMode,
          intent: turnIntent.intent,
          ...(focalNuid ? { focalNuid } : {}),
          ...(focalCard?.title ? { focalTitle: focalCard.title } : {}),
          abstained: chatAbstained,
          autoLearned: autoLearnedConcepts.map((c) => c.term),
        });
        chatSession.saveToFile(getActiveChatHistoryPath());
        // Deferred Valkyrie concept pass: deterministic, stages only, adds no latency to this reply.
        setImmediate(() => runConceptPassSafe({ observer, role }));
      }

      const mem = process.memoryUsage();
      if (isCreatorChat) {
        recordTrace('Odin Chat', replyMode, `Prompt (${message.length} chars, intent=${turnIntent.intent}) -> ${replyMode} (req=${requestedMode}), learned=${autoLearnedConcepts.length}, focal=${focalNuid ?? 'none'}`);
      }

      sendJson(res, 200, {
        reply,
        mode: replyMode,
        backendMode: requestedMode,
        intent: turnIntent.intent,
        abstained: chatAbstained,
        grounded: Boolean(isCommandOrMetaTurn || isPureConversational || isFollowupTurn || isConceptQueryMatched || isToolTurn || grounding.grounded),
        ...(chatAbstained ? { abstainReason: grounding.reason } : {}),
        ...(fallbackReason ? { fallbackReason } : {}),
        focalNuid: focalNuid ?? null,
        semanticHits: effectiveSemanticHits,
        cardEvidence: chatCardEvidence,
        beliefContext: effectiveSemanticHits
          .slice(0, 6)
          .map((h) => collectCardBeliefSummary(visibleCardMapForChat.get(h.nuid)))
          .filter(Boolean),
        learnedConcept,
        directTaught,
        manualTeachPrompt,
        autoLearnedConcepts,
        autoLearnAttempts,
        contextacyCompounds,
        toolResult,
        curiosityQuestions,
        userProfile: isCreatorChat ? activeUserProfile : null,
        historyCount: isCreatorChat ? chatSession.list().length : 0,
        odinTelemetry,
        odinComparison,
        loreScriptResult,
        refineryCount: countRefineryRecords(),
        interceptedQueries,
        scaffold,
        loreContext,
        evidencePacket,
        answerVerification:
          answerVerification ??
          (evidencePacket
            ? {
              ok: true,
              abstainRecommended: chatAbstained,
              violations: [],
              validCitations: evidencePacket.facts.slice(0, 4).map((f) => f.id),
            }
            : null),
        latencyMs: Date.now() - startedAt,
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        state: buildStatePayload(observer, role),
      });
      return true;
    } finally {
      rt.activeChatRequests = Math.max(0, rt.activeChatRequests - 1);
    }
  return true;
  }

  return false;
}
