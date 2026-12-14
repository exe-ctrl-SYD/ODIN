// @target: /apps/observatory/server.mjs [modified] | @lang: javascript | @theory: Automata Theory & Operating Systems
// @intent: Serve the 100% local Odin Hlidskjalf Knowledge Studio, Yggdrasil Lexicon & Import Studio, Box & Lid Workbench, and AI Diagnostics strictly on 127.0.0.1:PORT backed by @workspace/core, @workspace/linguistics, @workspace/core-store-json, and @workspace/swarm.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import readline from 'node:readline';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  JOB_YIELD_MS,
  JobStoppedError,
  createJobRunner,
  yieldEventLoop,
} from './jobRunner.mjs';
import {
  EXTRA_NON_CONTENT_WORDS,
  buildDeterministicConversationalReply,
  classifyChatTurnIntent,
  createChatSessionStore,
  extractAutoLearnCandidates,
  extractUserProfileUpdates,
  guardPromptText,
  isLikelyTypoOfKnownWord,
  sanitizeChatInput,
  sanitizeLoopbackChatReply,
  stripContractionsForScan,
  verifyLmChatReply,
} from './chatLoop.mjs';
import { executeChatTool } from './chatTools.mjs';
import {
  applyConceptProposals,
  dismissConceptProposals,
  listConceptProposals,
  runValkyrieConceptPass,
} from './valkyrieConcepts.mjs';
import {
  ensureSourceBoxCard,
  getAutonomySettings,
  linkPassagesToMentionedEntities,
  listSourceBoxes,
  materializePassageCardsForSource,
  organizeVaultBySource,
  resolveScopedSourcesFromText,
  updateAutonomySettings,
} from './sourceBoxes.mjs';
import {
  approveStagedTaskChanges,
  controlTaskStatus,
  createTaskCard,
  dismissStagedTaskChanges,
  findTaskCard,
  listTaskCards,
  runPassiveCrossBoxBridgePass,
  serializeTaskCardView,
  stepTask,
} from './taskRunner.mjs';

import {
  ALL_NINE_LEXICAL_POS,
  ALL_RECOGNIZED_SIGILS,
  ALCHEMICAL_MARKS,
  LORE_ENTRY_FLAGS,
  LORE_TEMPLATE_CATEGORIES,
  NexusRegistry,
  ODIN_EPISTEMIC_ROLE_META,
  PANTHEON_MANIFEST,
  analyzeCognitiveNodeRole,
  classifyEntitySig,
  compileAfferentSensoryFrame,
  compileLoreScriptProgram,
  FactArena,
  FactStatus,
  InMemoryJournalStore,
  SOURCE_TRUST_TIER_META,
  attachFactRevisionJournal,
  canonicalIndependentSourceId,
  commitIngestedFacts,
  commitWeightedBeliefs,
  createBeliefLedger,
  inferSourceTrustTier,
  normalizeSourceTrustTier,
  commonNounIdentityKey,
  edgeIntroducedCardFields,
  entityIdentityKey,
  evaluateMentionAgainstCardScopes,
  preferSingularCommonTitle,
  extractContextCues,
  foldEntityName,
  mentionScope,
  relateMentionContext,
  sigCompatibility,
  planLoreScriptCanonCommit,
  speculativeForkMayMerge,
  computeCognitiveBspTiling,
  computeAdaptiveSleepSchedule,
  createSleepDStarRouteCache,
  createActionRegistry,
  createEngine,
  createInMemoryStore,
  createUnifiedCognitiveCore,
  defaultPermsForBoundaryState,
  defaultRootSynsetForPos,
  discoverSynthesizableClusters,
  evaluateDatabaseCapStatus,
  extractEntryFlags,
  formatConceptId,
  generateSyntheticGraphWalkTask,
  getCategoryForSig,
  getComponentTemplatesFor,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  getTemplateById,
  isConceptId,
  isColdStorageCard,
  isLexicalConceptCard,
  isNuidOrLoreDirective,
  isReservedSigOrSystemRef,
  isSeedSynset,
  isSystemProtectedCard,
  listTemplateFields,
  listTemplates,
  measureSleepCompounding,
  normalizeLexicalPos,
  parseCognitiveLidQueryDirective,
  reconcileCanon,
  resetDefaultYggdrasilLexicon,
  resolveDomainPack,
  resolveSigil,
  resolveTemplateField,
  reviveColdStorageCard,
  runCoreSleepCycleStep,
  sanitizeWhisperTargetTitle,
  scanLexicalSeedAndGlossGaps,
  searchColdStorageCards,
  validateCardFieldsAgainstTemplate,
  validateLmProposalAgainstProprioception,
  validateCardLinksAgainstTemplate,
  verifyJournalHashChain,
  LEARNING_ACTION_IDS,
  LEARNING_GOAL_CLOSE_GAP,
  SquadTacticsBoard,
  VALKYRIE_FORK_GOAL,
  buildLearningWorkingMemory,
  buildVaultCardAffordanceRegistry,
  classifyEdgeVerbToAxis,
  coordinateValkyrieSquadAgent,
  recordValkyrieForkOutcomes,
  registerLearningActions,
  registerValkyrieStrategyActions,
  resolveValkyrieActionIdForBranch,
  weaveNornFate,
  CalibrationTally,
  ConceptHabitOverlay,
  DEFAULT_IMMUTABLE_PROMISE_BOOK,
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  EXTRAPOLATION_LEDGER_SLEEP_BATCH_LIMIT,
  ExtrapolationPredictionLedger,
  LORESCRIPT_V5_GBNF_GRAMMAR,
  PROVISIONAL_CARD_CAP,
  PROVISIONAL_MIN_SUPPORT_SOURCES,
  PROVISIONAL_PROMOTION_THRESHOLD,
  buildRuneDescentBatchFromLedger,
  countsAsCanonSupport,
  isProvisionalCoinedCard,
  scanRawUnknownProseWords,
  SituationalCortex,
  YmirOrgan,
  buildCsrFromWorld,
  buildEvidencePacket,
  buildOpCallGbnfGrammar,
  buildYmirDualQueueRecords,
  buildYmirLoreScriptDraft,
  computeSalienceAttention,
  createBlankYggdrasilLexicon,
  createInfluenceFieldSet,
  executeCatalogueOp,
  extractYmirOverlayDirectives,
  runRealGraphGarDecision,
  runRuneDescentSleepStep,
  tickEpisodicMemoryDecay,
  unifyAttentionAndRspParameters,
  verifyAnswerAgainstEvidencePacket,
} from '../../packages/core/dist/index.js';
import {
  LocalSemanticIndex,
  analyzeLargeProseInChunks,
  analyzeProseWithTextacy,
  chooseIngestSig,
  discoverVocabularyFromProse,
  isCoinedLowercaseUnknownNoun,
  isJunkEntityName,
  lemmatizeVerb,
  computeCompressionMetrics,
  enrichSynsetGapWithLoopback,
  evaluateVaultQueryGrounding,
  expandTraceryGrammar,
  extractImplicitRelationsWithLoopback,
  extractCompoundConceptCandidates,
  generateGroundedOrLoopback,
  getLoopbackLmMutexStatus,
  getRecentLoopbackTransducerTelemetry,
  hasCorruptedOrForeignScript,
  isLoopbackEndpoint,
  learnCompoundConceptLoop,
  learnUnknownConceptLoop,
  matchKnownCompoundConcepts,
  preExtractDeterministicScaffold,
  RECOMMENDED_LOCAL_MODELS,
  probeLoopbackEndpoint,
  proposeAndVerifyWithLoopback,
  resolvePronounCoreferences,
  verifyLmCognitiveProposal,
  resolveTemplateFieldGapWithLoopback,
  runNeuroCognitiveGraphWalk,
  segmentProseSentences,
  setLoopbackTransducerTelemetryListener,
  stripBpeGlitchPrefixes,
  synthesizeCognitiveThesisFromCluster,
  synthesizeCuriosityQuestion,
  synthesizeGroundedResponse,
  synthesizeMultiSentenceResponse,
  synthesizeScoredSentence,
  tagSentencePOS,
  withLoopbackLmLock,
} from '../../packages/linguistics/dist/index.js';
import {
  CardBodyBlobStore,
  FRACTAL_WORKSPACE_TEMPLATES,
  appendCortexAuditEventsJsonl,
  appendVaultWalDelta,
  countNonEmptyLinesFast,
  createMountedCartridgeIndex,
  deleteFractalWorkspace,
  deleteKnowledgeCartridge,
  listFractalWorkspaces,
  listKnowledgeCartridges,
  loadSituationalCortexSnapshot,
  loadWorldVaultFromDisk,
  loadWorkspaceManifest,
  loadYggdrasilLexiconFromDisk,
  mountKnowledgeCartridgeIntoWorld,
  readTailLinesSync,
  resolveWorkspacePaths,
  rotateLogIfLarge,
  sanitizeCartridgeSlug,
  sanitizeWorkspaceSlug,
  saveKnowledgeCartridge,
  saveSituationalCortexSnapshot,
  saveWorldVaultToDisk,
  saveWorkspaceManifest,
  saveYggdrasilLexiconToDisk,
  unmountKnowledgeCartridgeFromWorld,
} from '../../packages/core-store-json/dist/index.js';
import {
  VALKYRIE_ROSTER,
  cherryPickBranchToCanon,
  distillSwarmWaveLessonsToCore,
  exportGraphWalkTrainingTrajectory,
  exportSwarmTrainingTrajectories,
  forkSpeculativeBranch,
  runSpeculativeSwarm,
  runValkyrieFork,
  runValkyrieForkFromLoreScript,
  runYmirDraftInSandbox,
  serializeTrainingTrajectoriesJsonl,
  verifySynthesisCandidateInYmirSandbox,
} from '../../packages/swarm/dist/index.js';
import {
  createErrorLogStore,
  formatAiDiagnosticReport,
  runCoreSelfTests,
} from './diagnostics.mjs';
import { extractDocumentText } from './pdfExtract.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT ?? 3100);
const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024;
const YGGDRASIL_MAX_BODY_BYTES = 20 * 1024 * 1024;
const MAX_BINARY_UPLOAD_BYTES = 512 * 1024 * 1024;
const UPLOAD_TTL_MS = 30 * 60 * 1000;
const UPLOAD_TEMP_DIR = path.join(os.tmpdir(), 'odin-observatory-uploads');
const LEGACY_ROOT_ANCHOR_NUID = 'ODIN-SYS-ROOT-FE-SYD';
const ROOT_ANCHOR_NUID = 'ODIN-RUNE-ROOT-FE-SYD';

const stagedUploads = new Map();
const MAX_STAGED_UPLOADS = 16;
const MAX_TOTAL_STAGED_BYTES = 1024 * 1024 * 1024;
let sessionEpoch = 1;
let cachedKnowledgeMap = { key: '', payload: null };

function bumpSessionEpoch() {
  sessionEpoch += 1;
  cachedKnowledgeMap = { key: '', payload: null };
  return sessionEpoch;
}

function cleanupStagedUpload(uploadId) {
  if (!uploadId) return false;
  const entry = stagedUploads.get(uploadId);
  if (!entry) return false;
  stagedUploads.delete(uploadId);
  try {
    if (fs.existsSync(entry.filePath)) fs.unlinkSync(entry.filePath);
  } catch {
    // ignore temp file cleanup error
  }
  return true;
}

function cleanupExpiredUploads(now = Date.now()) {
  for (const [id, entry] of stagedUploads) {
    if (now - entry.createdAt > UPLOAD_TTL_MS) {
      cleanupStagedUpload(id);
    }
  }
}

function sweepAllStagedUploads() {
  for (const id of [...stagedUploads.keys()]) {
    cleanupStagedUpload(id);
  }
}

process.on('exit', sweepAllStagedUploads);
process.on('SIGINT', () => {
  sweepAllStagedUploads();
  process.exit(0);
});
process.on('SIGTERM', () => {
  sweepAllStagedUploads();
  process.exit(0);
});

function receiveBinaryUpload(req, rawFileName) {
  cleanupExpiredUploads();
  let totalStagedBytes = 0;
  for (const entry of stagedUploads.values()) {
    totalStagedBytes += Number(entry.byteLength ?? 0);
  }
  while (stagedUploads.size >= MAX_STAGED_UPLOADS) {
    const oldestKey = stagedUploads.keys().next().value;
    if (!oldestKey) break;
    const evicted = stagedUploads.get(oldestKey);
    totalStagedBytes = Math.max(0, totalStagedBytes - Number(evicted?.byteLength ?? 0));
    cleanupStagedUpload(oldestKey);
  }
  const baseName = path.basename(String(rawFileName || 'upload.pdf')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'upload.pdf';
  const ext = baseName.includes('.') ? baseName.slice(baseName.lastIndexOf('.')).toLowerCase() : '.pdf';
  const uploadId = `upl-${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}`;
  const declaredLen = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BINARY_UPLOAD_BYTES) {
    const err = new Error(`Upload exceeds ${Math.round(MAX_BINARY_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
    err.statusCode = 413;
    return Promise.reject(err);
  }
  if (Number.isFinite(declaredLen) && totalStagedBytes + declaredLen > MAX_TOTAL_STAGED_BYTES) {
    const err = new Error('Staged upload storage quota exceeded; commit or clear existing queued files first.');
    err.statusCode = 429;
    return Promise.reject(err);
  }

  fs.mkdirSync(UPLOAD_TEMP_DIR, { recursive: true });
  const tempPath = path.join(UPLOAD_TEMP_DIR, `${uploadId}${ext.slice(0, 12)}`);

  return new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(tempPath);
    let byteLength = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      try {
        ws.destroy();
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // ignore
      }
      reject(err);
    };

    ws.on('error', fail);
    req.on('aborted', () => fail(new Error('Upload aborted by client.')));
    req.on('error', fail);

    req.on('data', (chunk) => {
      if (settled) return;
      byteLength += chunk.length;
      if (byteLength > MAX_BINARY_UPLOAD_BYTES) {
        const err = new Error(`Upload exceeds ${Math.round(MAX_BINARY_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
        err.statusCode = 413;
        req.destroy();
        fail(err);
        return;
      }
      if (!ws.write(chunk)) {
        req.pause();
        ws.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });

    req.on('end', () => {
      if (settled) return;
      ws.end();
    });

    ws.on('finish', () => {
      if (settled) return;
      if (byteLength === 0) {
        const err = new Error(`Uploaded file "${baseName}" is 0 bytes (empty file or un-downloaded cloud placeholder).`);
        err.statusCode = 400;
        err.code = 'PDF_EMPTY_PAYLOAD';
        fail(err);
        return;
      }
      settled = true;
      const entry = {
        id: uploadId,
        name: baseName,
        format: ext.replace(/^\./, '') || 'pdf',
        filePath: tempPath,
        byteLength,
        createdAt: Date.now(),
      };
      stagedUploads.set(uploadId, entry);
      resolve({ ok: true, uploadId, name: entry.name, format: entry.format, byteLength });
    });
  });
}

function resolveUploadedFileInput(file) {
  if (typeof file?.uploadId === 'string' && file.uploadId.trim()) {
    const entry = stagedUploads.get(file.uploadId.trim());
    const name = String(file?.name ?? entry?.name ?? 'document.pdf').trim() || 'document.pdf';
    if (!entry || !fs.existsSync(entry.filePath)) {
      return {
        name,
        missingUpload: true,
        error: `Staged upload "${name}" (${file.uploadId}) expired or is missing. Re-drop the file in Yggdrasil and retry.`,
      };
    }
    entry.createdAt = Date.now();
    return {
      name,
      buffer: fs.readFileSync(entry.filePath),
    };
  }
  return file;
}

const _autoTestDataDir =
  !process.env.ODIN_DATA_DIR && process.env.NODE_TEST_CONTEXT
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'odin-test-data-'))
    : null;
if (_autoTestDataDir) {
  process.on('exit', () => {
    try {
      fs.rmSync(_autoTestDataDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  });
}
const DATA_ROOT_DIR = process.env.ODIN_DATA_DIR
  ? path.resolve(process.env.ODIN_DATA_DIR)
  : (_autoTestDataDir ?? path.resolve(__dirname, '../../data'));

const errorStore = createErrorLogStore({
  logFilePath: path.resolve(DATA_ROOT_DIR, 'odin-error-log.jsonl'),
  maxEntries: 150,
});
const SLEEP_TELEMETRY_LOG_PATH = path.resolve(DATA_ROOT_DIR, 'odin-sleep-telemetry.jsonl');
const MAX_SLEEP_TELEMETRY_MEMORY = 400;
const sleepTelemetryEvents = [];

function loadSleepTelemetryFromDisk() {
  sleepTelemetryEvents.length = 0;
  try {
    if (!fs.existsSync(SLEEP_TELEMETRY_LOG_PATH)) return;
    const tail = readTailLinesSync(SLEEP_TELEMETRY_LOG_PATH, 65_536, MAX_SLEEP_TELEMETRY_MEMORY);
    for (let i = tail.length - 1; i >= 0; i -= 1) {
      try {
        sleepTelemetryEvents.push(JSON.parse(tail[i]));
      } catch {
        // skip malformed line
      }
    }
  } catch {
    // non-fatal
  }
}

function appendSleepTelemetryEvent(event) {
  const entry = {
    id: event.id || `slp-tel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: event.timestamp || new Date().toISOString(),
    workspaceId: activeWorkspaceId || 'default',
    ...event,
  };
  sleepTelemetryEvents.unshift(entry);
  if (sleepTelemetryEvents.length > MAX_SLEEP_TELEMETRY_MEMORY) {
    sleepTelemetryEvents.length = MAX_SLEEP_TELEMETRY_MEMORY;
  }
  try {
    fs.mkdirSync(DATA_ROOT_DIR, { recursive: true });
    rotateLogIfLarge(SLEEP_TELEMETRY_LOG_PATH, 2 * 1024 * 1024);
    fs.appendFileSync(SLEEP_TELEMETRY_LOG_PATH, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    // non-fatal
  }
  return entry;
}

function clearSleepTelemetry({ clearDisk = true } = {}) {
  sleepTelemetryEvents.length = 0;
  if (clearDisk) {
    try {
      if (fs.existsSync(SLEEP_TELEMETRY_LOG_PATH)) {
        fs.writeFileSync(SLEEP_TELEMETRY_LOG_PATH, '', 'utf8');
      }
    } catch {
      // non-fatal
    }
  }
}

loadSleepTelemetryFromDisk();
setLoopbackTransducerTelemetryListener((ev) => {
  appendSleepTelemetryEvent({
    eventType: 'lm_transducer',
    ...ev,
  });
});

const semanticIndex = new LocalSemanticIndex();

let activeWorkspaceId = 'default';
let activeWorkspaceManifest = {
  version: 1,
  id: 'default',
  name: 'Default Canon Vault',
  subject: 'Primary Odin Knowledge Canon',
  templateId: 'blank',
  lexiconMode: 'seeded-9pos',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function getActiveWorkspacePaths() {
  return resolveWorkspacePaths(DATA_ROOT_DIR, activeWorkspaceId);
}

const chatSession = createChatSessionStore({ maxTurns: 24 });

function getActiveChatHistoryPath() {
  const wsPaths = getActiveWorkspacePaths();
  return wsPaths.isDefault
    ? path.resolve(DATA_ROOT_DIR, 'odin-chat-history.json')
    : path.join(wsPaths.dir, 'chat-history.json');
}

function resolveActiveDomainPack(explicitDomainPack = undefined, sourceDoc = '', sampleText = '') {
  return resolveDomainPack({
    domainPack: explicitDomainPack,
    templateId: activeWorkspaceManifest?.templateId,
    subject: activeWorkspaceManifest?.subject,
    sourceDoc,
    sampleText,
  });
}

const VALID_AXES = new Set(['spatial', 'taxonomic', 'compositional', 'scope', 'causal', 'associative']);
const VALID_BOUNDARY_STATES = new Set(['open', 'sealed', 'isolated', 'breached', 'abstract']);
const VALID_CLEARANCES = new Set(['public', 'known-to-related', 'hidden', 'author-only']);
const CHAT_STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out',
  'what', 'when', 'where', 'which', 'who', 'why', 'how', 'that', 'this', 'with', 'from', 'have', 'has', 'been',
  'will', 'would', 'could', 'should', 'about', 'into', 'over', 'after', 'than', 'then', 'them', 'they', 'their',
  'there', 'these', 'those', 'odin', 'please', 'tell', 'show', 'explain', 'learn', 'define', 'teach', 'find', 'does',
  'dont', 'cant', 'wont', 'isnt', 'arent', 'wasnt', 'werent', 'didnt', 'doesnt', 'havent', 'hasnt', 'hadnt',
  'shouldnt', 'wouldnt', 'couldnt', 'thats', 'whats', 'heres', 'theres', 'youre', 'theyre', 'were', 'ive',
  'youve', 'weve', 'theyve', 'hes', 'shes', 'its', 'lets', 'just', 'also', 'very', 'much', 'more', 'some',
  'really', 'well', 'like', 'know', 'want', 'need', 'make', 'give', 'take', 'going', 'being', 'doing', 'said', 'says',
]);

function normalizeContainmentAxis(raw) {
  const low = String(raw ?? 'associative').trim().toLowerCase();
  if (VALID_AXES.has(low)) return low;
  if (low === 'composition') return 'compositional';
  if (low === 'temporal') return 'causal';
  if (low === 'epistemic' || low === 'semantic') return 'associative';
  return 'associative';
}

function normalizeEdgeDirection(raw) {
  const low = String(raw ?? 'forward').trim().toLowerCase();
  if (low === 'reverse' || low === 'bidirectional') return low;
  return 'forward';
}

function normalizeBoundaryInput(rawBoundary, existingBoundary, fallbackTitle = 'Node') {
  if (!rawBoundary || typeof rawBoundary !== 'object') {
    return existingBoundary ? { ...existingBoundary } : undefined;
  }
  const stRaw = String(rawBoundary.state ?? existingBoundary?.state ?? 'open').trim().toLowerCase();
  const boundaryState = VALID_BOUNDARY_STATES.has(stRaw) ? stRaw : 'open';
  const basePerms = defaultPermsForBoundaryState(boundaryState);
  const clrRaw = String(rawBoundary.clearance ?? existingBoundary?.clearance ?? 'public').trim().toLowerCase();
  const clearance = VALID_CLEARANCES.has(clrRaw) ? clrRaw : 'public';
  const clampPerm = (v, dflt) => {
    const num = Number(v);
    return Number.isFinite(num) ? Math.max(0, Math.min(1000, Math.trunc(num))) : dflt;
  };
  const digestRaw = rawBoundary.summaryDigest ?? existingBoundary?.summaryDigest ?? fallbackTitle;
  return {
    state: boundaryState,
    epistemicPermMilli: clampPerm(rawBoundary.epistemicPermMilli, existingBoundary?.epistemicPermMilli ?? basePerms.epistemicPermMilli),
    causalPermMilli: clampPerm(rawBoundary.causalPermMilli, existingBoundary?.causalPermMilli ?? basePerms.causalPermMilli),
    kineticPermMilli: clampPerm(rawBoundary.kineticPermMilli, existingBoundary?.kineticPermMilli ?? basePerms.kineticPermMilli),
    physicalPermMilli: clampPerm(rawBoundary.physicalPermMilli, existingBoundary?.physicalPermMilli ?? basePerms.physicalPermMilli),
    clearance,
    ...(typeof rawBoundary.shadowGated === 'boolean'
      ? { shadowGated: rawBoundary.shadowGated }
      : existingBoundary?.shadowGated !== undefined
        ? { shadowGated: existingBoundary.shadowGated }
        : {}),
    summaryDigest: String(digestRaw ?? '').slice(0, 240),
  };
}

function sanitizeFieldMetaMap(rawMeta) {
  if (!rawMeta || typeof rawMeta !== 'object') return undefined;
  const out = {};
  for (const [k, v] of Object.entries(rawMeta)) {
    const cleanKey = String(k ?? '').trim();
    if (!cleanKey || !v || typeof v !== 'object') continue;
    const visRaw = String(v.visibility ?? 'public').trim().toLowerCase();
    const visibility = VALID_CLEARANCES.has(visRaw) ? visRaw : 'public';
    const entry = { visibility };
    if (v.self === 'aware' || v.self === 'unaware') entry.self = v.self;
    if (typeof v.shadow === 'boolean') entry.shadow = v.shadow;
    out[cleanKey] = entry;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseListInput(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x ?? '').trim()).filter(Boolean);
  }
  return String(raw ?? '')
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function renderSynsetLoreScript(lexicon, synset) {
  const fromLib = lexicon.toLoreScript(synset.id);
  if (fromLib) return fromLib;
  const parent = synset.hypernymId ? lexicon.getSynset(synset.hypernymId) : undefined;
  const parentLemma = parent?.lemma ?? 'entity';
  const meronymLemmas = (synset.meronymPartIds ?? [])
    .map((pid) => lexicon.getSynset(pid)?.lemma ?? pid.split('.')[0])
    .filter(Boolean);
  return [
    `@CONCEPT:${synset.lemma} {`,
    `  concept_id: ${formatConceptId(synset.lemma, 1)}`,
    `  pos: ${synset.pos.toLowerCase()}`,
    `  sig: ${synset.sig || 'CPT'}`,
    `  hypernym: ${parentLemma}`,
    `  gloss: ${JSON.stringify(synset.gloss)}`,
    ...(meronymLemmas.length > 0 ? [`  meronyms: [${meronymLemmas.join(', ')}]`] : []),
    ...(synset.synonyms?.length ? [`  synonyms: [${synset.synonyms.join(', ')}]`] : []),
    '}',
    `[[${synset.lemma}]] >>taxonomic:is_a>> [[${parentLemma}]]`,
    ...meronymLemmas.map((part) => `[[${synset.lemma}]] >>compositional:has_part>> [[${part}]]`),
  ].join('\n');
}

function materializeConceptCardIntoVault(synset, { actor = 'creator:odin', lexicon = getDefaultYggdrasilLexicon(), batchId = undefined } = {}) {
  if (!synset || !state?.engine) return null;
  const world = state.engine.store.getWorld('default');
  const conceptId = formatConceptId(synset.lemma, 1);
  const displayTitle = synset.lemma.includes('_') ? synset.lemma.replace(/_/g, ' ') : synset.lemma;
  const components = synset.lemma.includes('_') ? synset.lemma.split('_').filter(Boolean) : [];
  const sig = resolveSigil(synset.sig || 'CPT');
  const templateId = 'yggdrasil-lexical-node';
  const meronymLabels = (synset.meronymPartIds ?? [])
    .map((pid) => lexicon.getSynset(pid)?.lemma ?? String(pid).replace(/\.[nvra]\..*$/, ''))
    .filter(Boolean);
  const cardFields = {
    cpt_concept_id: conceptId,
    cpt_synset_id: synset.id,
    cpt_pos: synset.pos,
    cpt_hypernym: synset.hypernymId ?? 'none',
    ...(components.length > 1 ? { cpt_components: components.join(', ') } : {}),
    ...(meronymLabels.length > 0 ? { cpt_meronyms: meronymLabels.join(', ') } : {}),
    ...(synset.synonyms?.length > 0 ? { cpt_synonyms: synset.synonyms.join(', ') } : {}),
    ...(String(actor).startsWith('loopback:')
      ? { status: 'provisional', source: 'model', source_tier: 'model', confidence_milli: '350' }
      : {}),
  };
  const derivedTagging = lexicon.deriveSemanticTagsForSynset({
    lemma: synset.lemma,
    pos: synset.pos,
    gloss: synset.gloss ?? '',
    sig,
    hypernymId: synset.hypernymId ?? null,
    meronymParts: meronymLabels,
    synonyms: synset.synonyms ?? [],
    existingTags: synset.tags ?? [],
    existingContextCues: synset.contextCueTags ?? [],
  });
  const cardTags = Array.from(
    new Set([
      'concept',
      synset.pos.toLowerCase(),
      sig.toLowerCase(),
      ...(components.length > 1 ? ['compound-concept', 'contextacy'] : []),
      ...(synset.tags ?? []),
      ...derivedTagging.tags,
      ...derivedTagging.contextCueTags.slice(0, 4),
    ]),
  ).slice(0, 14);
  const boundary = {
    state: 'abstract',
    ...defaultPermsForBoundaryState('abstract'),
    clearance: 'public',
    summaryDigest: `${displayTitle} (${synset.pos})`,
  };
  if (world.cards.has(conceptId)) {
    state.engine.commands.card.update({
      actor,
      ...(batchId ? { batchId } : {}),
      nuid: conceptId,
      patch: {
        title: displayTitle,
        sig,
        type: sig,
        ...(templateId ? { templateId } : {}),
        tags: cardTags,
        content: synset.gloss,
        fields: cardFields,
        boundary,
        deleted: false,
      },
      replaceFields: true,
      mode: 'discovery',
    });
  } else {
    state.engine.commands.card.create({
      actor,
      ...(batchId ? { batchId } : {}),
      card: {
        nuid: conceptId,
        title: displayTitle,
        sig,
        type: sig,
        ...(templateId ? { templateId } : {}),
        tags: cardTags,
        content: synset.gloss,
        fields: cardFields,
        boundary,
      },
      mode: 'discovery',
    });
  }
  if (synset.hypernymId) {
    const parentSyn = lexicon.getSynset(synset.hypernymId);
    const parentCard = parentSyn
      ? findCardByRef(world, formatConceptId(parentSyn.lemma, 1)) ?? findCardByRef(world, parentSyn.lemma)
      : null;
    if (parentCard && parentCard.nuid !== conceptId && !hasDuplicateLink(world, conceptId, parentCard.nuid, 'is_a', 'forward', 'taxonomic')) {
      state.engine.commands.link.create({
        actor,
        ...(batchId ? { batchId } : {}),
        link: {
          id: makeUniqueLinkId('lnk-tax'),
          sourceNuid: conceptId,
          targetNuid: parentCard.nuid,
          relationshipType: 'is_a',
          direction: 'forward',
          axis: 'taxonomic',
          isBidirectional: false,
        },
      });
    }
  }
  for (const comp of components) {
    const compCard = findCardByRef(world, formatConceptId(comp, 1)) ?? findCardByRef(world, comp);
    if (compCard && compCard.nuid !== conceptId && !hasDuplicateLink(world, conceptId, compCard.nuid, 'composed_of', 'forward', 'compositional')) {
      state.engine.commands.link.create({
        actor,
        ...(batchId ? { batchId } : {}),
        link: {
          id: makeUniqueLinkId('lnk-comp'),
          sourceNuid: conceptId,
          targetNuid: compCard.nuid,
          relationshipType: 'composed_of',
          direction: 'forward',
          axis: 'compositional',
          isBidirectional: false,
        },
      });
    }
  }
  return conceptId;
}

function buildConceptCtx(observer = 'creator:odin', role = 'creator') {
  return {
    state,
    world: state.engine.store.getWorld('default'),
    chatSession,
    lexicon: getDefaultYggdrasilLexicon(),
    observer,
    role,
    isSystemProtectedCard,
    isLexicalConceptCard,
    learnCompoundConceptLoop,
    materializeConceptCardIntoVault,
    appendRefineryRecord,
    syncWorldAndPersist,
    recordTrace,
  };
}

function runConceptPassSafe({ force = false, observer, role } = {}) {
  try {
    return runValkyrieConceptPass(buildConceptCtx(observer, role), { force });
  } catch (err) {
    return { ran: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

let activeChatRequests = 0;
let idleTaskInFlight = false;

function getDefaultLoopbackConfig() {
  const raw = String(sleepCycleRunner.endpointUrl ?? '').trim();
  if (!raw || !isLoopbackEndpoint(raw)) return null;
  return {
    endpointUrl: raw,
    modelName: sleepCycleRunner.modelName || 'qwen2.5:0.5b',
    modelName: sleepCycleRunner.modelName || 'qwen3:1.7b',
    apiFormat: sleepCycleRunner.apiFormat || 'ollama',
  };
}

function buildTaskRunnerCtx(
  observer = 'creator:odin',
  role = 'creator',
  loopback = null,
  { allowDuringCurrentChat = false, queueManaged = false } = {},
) {
  return {
    state,
    world: state.engine.store.getWorld('default'),
    observer,
    role,
    lexicon: getDefaultYggdrasilLexicon(),
    rootAnchorNuid: ROOT_ANCHOR_NUID,
    allocateNextNuid,
    makeUniqueLinkId,
    hasDuplicateLink,
    isSystemProtectedCard,
    isLexicalConceptCard,
    appendRefineryRecord,
    syncWorldAndPersist,
    recordTrace,
    callRawLoopbackLm,
    isLoopbackEndpoint,
    harvestWhispersFromText,
    defaultCommitPolicy: sleepCycleRunner.commitPolicy,
    queueManaged,
    isChatInFlight: () => activeChatRequests > (allowDuringCurrentChat ? 1 : 0),
    loopback: loopback ?? getDefaultLoopbackConfig(),
  };
}

function buildTaskOps(observer = 'creator:odin', role = 'creator', loopback = null, opts = {}) {
  return {
    create: (goalText, createOpts) => createTaskCard(goalText, buildTaskRunnerCtx(observer, role, loopback, opts), createOpts),
    list: () => listTaskCards(state.engine.store.getWorld('default')),
    step: (ref) => stepTask(ref, buildTaskRunnerCtx(observer, role, loopback, opts)),
    control: (ref, action) => controlTaskStatus(ref, action, buildTaskRunnerCtx(observer, role, loopback, opts)),
    approve: (ref) => approveStagedTaskChanges(ref, buildTaskRunnerCtx(observer, role, loopback, opts)),
    dismiss: (ref) => dismissStagedTaskChanges(ref, buildTaskRunnerCtx(observer, role, loopback, opts)),
  };
}

function buildSourceOps(observer = 'creator:odin') {
  return {
    organize: () => {
      const world = state.engine.store.getWorld('default');
      const res = organizeVaultBySource(state.engine, world, {
        actor: observer,
        rootAnchorNuid: ROOT_ANCHOR_NUID,
        allocateNextNuid,
        makeUniqueLinkId,
        hasDuplicateLink,
        isSystemProtectedCard,
        isLexicalConceptCard,
      });
      if (res.batchId) {
        state.mergedBatches.push(res.batchId);
        syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
        recordTrace('Source Boxes', 'organized', `Boxed ${res.cardsBoxed} card(s) across ${res.sources.length} source(s) [${res.batchId}].`);
      }
      return res;
    },
    list: () => listSourceBoxes(state.engine.store.getWorld('default')),
  };
}

function buildConceptOps(observer, role) {
  return {
    scan: () => runConceptPassSafe({ force: true, observer, role }),
    list: () => listConceptProposals(state),
    apply: (target, loopback) => applyConceptProposals(buildConceptCtx(observer, role), { target, loopback }),
    dismiss: (target) => dismissConceptProposals(state, target),
  };
}

function getFocalNuid(world) {
  if (!world) return ROOT_ANCHOR_NUID;
  const root = world.cards.get(ROOT_ANCHOR_NUID);
  if (root && !root.deleted) return ROOT_ANCHOR_NUID;
  if (state?.focalNuid) {
    const cur = world.cards.get(state.focalNuid);
    if (cur && !cur.deleted) return cur.nuid;
  }
  for (const c of world.cards.values()) {
    if (!c.deleted) return c.nuid;
  }
  return ROOT_ANCHOR_NUID;
}

const INTERNAL_SEMANTIC_FIELD_KEYS = new Set([
  'status',
  'confidence_milli',
  'source_doc',
  'source_docs',
  'source_start',
  'source_end',
  'source_span',
  'mention_count',
  'ingest_status',
  'ingest_batch',
  'created_by',
]);
let lastSemanticIndexFp = '';

function computeSemanticWorldFingerprint(world) {
  let versionSum = 0;
  for (const card of world.cards.values()) {
    if (!card.deleted) versionSum += Number(card.version ?? 1);
  }
  return `${world.cards.size}:${world.links.length}:${world.nuidAliases.size}:${world.changes.length}:${world.tick}:${versionSum}`;
}

function buildSemanticCardFieldText(card) {
  return Object.entries(card.fields ?? {})
    .filter(([k, v]) => !INTERNAL_SEMANTIC_FIELD_KEYS.has(k) && v !== undefined && v !== null && String(v).trim() !== '')
    .map(([k, v]) => `${k.replace(/_/g, ' ')} ${String(v)}`)
    .join(' ');
}

function upsertSingleCardSemantics(card, world) {
  if (!card || card.deleted || isColdStorageCard(card)) {
    if (card?.nuid) semanticIndex.remove(card.nuid);
  } else {
    const aliases = [];
    for (const al of world.nuidAliases.values()) {
      if (al?.targetNuid === card.nuid && al.surface && !aliases.includes(al.surface)) {
        aliases.push(al.surface);
      }
    }
    const relations = [];
    for (const link of world.links) {
      if (relations.length >= 12) break;
      const rel = String(link.relationshipType ?? 'related_to').replace(/_/g, ' ');
      if (link.sourceNuid === card.nuid) {
        const tgt = world.cards.get(link.targetNuid);
        if (tgt && !tgt.deleted) relations.push(`${rel} ${tgt.title}`);
      } else if (link.targetNuid === card.nuid) {
        const src = world.cards.get(link.sourceNuid);
        if (src && !src.deleted) relations.push(`${src.title} ${rel}`);
      }
    }
    semanticIndex.upsert(
      card.nuid,
      card.title,
      `${card.content ?? ''} ${buildSemanticCardFieldText(card)}`,
      card.tags ?? [],
      { aliases, relations },
    );
  }
  lastSemanticIndexFp = computeSemanticWorldFingerprint(world);
  return semanticIndex.size;
}

function removeSingleCardSemantics(nuid, world) {
  if (nuid) semanticIndex.remove(nuid);
  lastSemanticIndexFp = computeSemanticWorldFingerprint(world);
  return semanticIndex.size;
}

function reindexWorldSemantics(force = false) {
  if (!state?.engine) return 0;
  const world = state.engine.store.getWorld('default');
  const fp = computeSemanticWorldFingerprint(world);
  if (!force && fp === lastSemanticIndexFp && semanticIndex.size > 0) {
    return semanticIndex.size;
  }
  semanticIndex.clear();
  const aliasesByNuid = new Map();
  for (const alias of world.nuidAliases.values()) {
    if (!alias?.targetNuid || !alias.surface) continue;
    let list = aliasesByNuid.get(alias.targetNuid);
    if (!list) {
      list = [];
      aliasesByNuid.set(alias.targetNuid, list);
    }
    if (!list.includes(alias.surface)) list.push(alias.surface);
  }
  const relationsByNuid = new Map();
  for (const link of world.links) {
    const src = world.cards.get(link.sourceNuid);
    const tgt = world.cards.get(link.targetNuid);
    if (!src || src.deleted || !tgt || tgt.deleted) continue;
    const rel = String(link.relationshipType ?? 'related_to').replace(/_/g, ' ');
    let srcRels = relationsByNuid.get(src.nuid);
    if (!srcRels) {
      srcRels = [];
      relationsByNuid.set(src.nuid, srcRels);
    }
    if (srcRels.length < 12) srcRels.push(`${rel} ${tgt.title}`);
    let tgtRels = relationsByNuid.get(tgt.nuid);
    if (!tgtRels) {
      tgtRels = [];
      relationsByNuid.set(tgt.nuid, tgtRels);
    }
    if (tgtRels.length < 12) tgtRels.push(`${src.title} ${rel}`);
  }
  for (const card of world.cards.values()) {
    if (card.deleted || isColdStorageCard(card)) continue;
    const fieldText = buildSemanticCardFieldText(card);
    semanticIndex.upsert(
      card.nuid,
      card.title,
      `${card.content ?? ''} ${fieldText}`,
      card.tags ?? [],
      {
        aliases: aliasesByNuid.get(card.nuid),
        relations: relationsByNuid.get(card.nuid),
      },
    );
  }
  lastSemanticIndexFp = fp;
  return semanticIndex.size;
}

function appendRefineryRecord(record) {
  try {
    const refineryPath = getActiveWorkspacePaths().refineryPath;
    fs.mkdirSync(path.dirname(refineryPath), { recursive: true });
    fs.appendFileSync(refineryPath, `${JSON.stringify(record)}\n`, 'utf8');
  } catch {
    // non-fatal
  }
}

function readRefineryRecords() {
  try {
    const refineryPath = getActiveWorkspacePaths().refineryPath;
    if (!fs.existsSync(refineryPath)) return [];
    const raw = fs.readFileSync(refineryPath, 'utf8').trim();
    if (!raw) return [];
    const out = [];
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try {
        out.push(JSON.parse(t));
      } catch {
        // skip malformed line
      }
    }
    return out;
  } catch {
    return [];
  }
}

let refineryCountCache = { path: '', size: -1, mtimeMs: -1, count: 0 };

function countRefineryRecords() {
  try {
    const refineryPath = getActiveWorkspacePaths().refineryPath;
    if (!fs.existsSync(refineryPath)) return 0;
    const st = fs.statSync(refineryPath);
    if (
      refineryCountCache.path === refineryPath &&
      refineryCountCache.size === st.size &&
      refineryCountCache.mtimeMs === st.mtimeMs
    ) {
      return refineryCountCache.count;
    }
    const count = countNonEmptyLinesFast(refineryPath);
    refineryCountCache = { path: refineryPath, size: st.size, mtimeMs: st.mtimeMs, count };
    return count;
  } catch {
    return 0;
  }
}

const STATIC_ASSETS = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', contentType: 'text/css; charset=utf-8' }],
  ['/liveGraphModel.js', { file: 'liveGraphModel.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/knowledgeMap.js', { file: 'knowledgeMap.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/app.js', { file: 'app.js', contentType: 'application/javascript; charset=utf-8' }],
]);

const AVAILABLE_SIGS = Object.values(ALL_RECOGNIZED_SIGILS)
  .map((s) => ({ sig: s.sigil, label: s.label, category: s.category }))
  .sort((a, b) => a.sig.localeCompare(b.sig));

const whisperRunner = {
  running: false,
  inFlight: false,
  stopRequested: false,
  timer: null,
  cooldownMs: 3500,
  maxPerRun: 5,
  processedInRun: 0,
  succeededInRun: 0,
  consecutiveErrors: 0,
  approvalMode: 'stage-review',
  kindFilter: 'all',
  enabledGroups: ['fact_check', 'sig_questions', 'unlinked_mention', 'lexical_gap', 'synset_enrichment'],
  groupOrder: ['fact_check', 'sig_questions', 'unlinked_mention', 'lexical_gap', 'synset_enrichment'],
  pinnedWhisperIds: [],
  endpointUrl: '',
  apiFormat: 'ollama',
  modelName: 'qwen2.5:0.5b',
  currentWhisperId: null,
  currentTerm: null,
  lastRunAt: null,
  pauseReason: '',
  recentLog: [],
};

const V8_HEAP_LIMIT_MB = Math.max(
  96,
  Math.round((v8.getHeapStatistics().heap_size_limit || 96 * 1024 * 1024) / (1024 * 1024)),
);
const DEFAULT_SLEEP_HEAP_GUARD_MB = Math.min(78, Math.max(72, Math.round(V8_HEAP_LIMIT_MB * 0.75)));
const DEFAULT_WHISPER_HEAP_GUARD_MB = Math.min(82, Math.max(76, Math.round(V8_HEAP_LIMIT_MB * 0.78)));
const MAX_SLEEP_HEAP_GUARD_MB = Math.max(86, Math.round(V8_HEAP_LIMIT_MB * 0.88));
const nodeRoleCache = new Map();

const SLEEP_CYCLE_DEFAULTS = {
  minCooldownMs: 2000,
  maxCooldownMs: 60_000,
  defaultCooldownMs: 6000,
  maxCyclesCap: 500,
  defaultMaxCycles: 40,
  defaultMaxActionsPerCycle: 12,
  defaultHighConfidence: 0.85,
  defaultCaps: {
    maxTotalCards: 50_000,
    maxTotalSynsets: 50_000,
    maxTotalLinks: 200_000,
    maxActiveWhispers: 150,
    heapGuardMb: DEFAULT_SLEEP_HEAP_GUARD_MB,
  },
};

const sleepCycleRunner = {
  running: false,
  inFlight: false,
  stopRequested: false,
  timer: null,
  commitPolicy: 'stage-review',
  cooldownMs: SLEEP_CYCLE_DEFAULTS.defaultCooldownMs,
  maxCycles: SLEEP_CYCLE_DEFAULTS.defaultMaxCycles,
  maxActionsPerCycle: SLEEP_CYCLE_DEFAULTS.defaultMaxActionsPerCycle,
  highConfidenceThreshold: SLEEP_CYCLE_DEFAULTS.defaultHighConfidence,
  caps: { ...SLEEP_CYCLE_DEFAULTS.defaultCaps },
  useLoopbackLm: false,
  endpointUrl: 'http://127.0.0.1:11434/api/generate',
  apiFormat: 'ollama',
  modelName: 'qwen2.5:0.5b',
  lmStatus: 'idle',
  lastStepSummary: { stepAction: 'idle', displayState: 'idle', displayReason: 'Idle', appliedCount: 0, stagedCount: 0 },
  runAttemptsByWhisperId: new Map(),
  stats: {
    cyclesRun: 0,
    idleCycles: 0,
    consecutiveErrors: 0,
    consecutiveGroundingRejections: 0,
    whispersResolved: 0,
    whispersPromoted: 0,
    whispersDeferred: 0,
    whispersDismissedStale: 0,
    reconciliationsApplied: 0,
    linksAdded: 0,
    reparentsApplied: 0,
    sigsUpdated: 0,
    appendsApplied: 0,
    contradictionsFlagged: 0,
    newWhispersDiscovered: 0,
    contextBuilt: 0,
    confidenceRevisedUp: 0,
    confidenceRevisedDown: 0,
    tbdsSettled: 0,
    cardsDiscovered: 0,
    duplicatesMerged: 0,
    coldStored: 0,
    immuneBlocked: 0,
    incrementalSteps: 0,
    dstarRepairsTotal: 0,
    dstarReroutedTotal: 0,
    lastIncremental: null,
    adaptiveDelayMs: SLEEP_CYCLE_DEFAULTS.defaultCooldownMs,
    lastWhisperId: null,
    lastWhisperLabel: null,
    lastBatchId: null,
    startedAt: null,
    lastCycleAt: null,
    stopReason: '',
    recentLog: [],
  },
};

function unloadOllamaModel(endpointUrl, modelName) {
  const cleanUrl = String(endpointUrl ?? '').trim();
  const cleanModel = String(modelName ?? '').trim();
  if (!cleanUrl || !cleanModel || !isLoopbackEndpoint(cleanUrl) || process.env.NODE_TEST_CONTEXT) {
    return;
  }
  if (cleanUrl.includes('/chat/completions')) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3000);
  fetch(cleanUrl, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cleanModel, prompt: '', keep_alive: 0, stream: false }),
    signal: ctrl.signal,
  })
    .catch(() => { })
    .finally(() => clearTimeout(t));
}

function stopSleepCycleRunner(reason = '') {
  if (sleepCycleRunner.timer) {
    clearTimeout(sleepCycleRunner.timer);
    sleepCycleRunner.timer = null;
  }
  sleepCycleRunner.running = false;
  sleepCycleRunner.stopRequested = true;
  if (reason) sleepCycleRunner.stats.stopReason = String(reason);
  if (sleepCycleRunner.useLoopbackLm && sleepCycleRunner.endpointUrl) {
    unloadOllamaModel(sleepCycleRunner.endpointUrl, sleepCycleRunner.modelName || 'qwen3:1.7b');
  }
}

function stopWhisperAutoRunner(reason = '') {
  if (whisperRunner.timer) {
    clearTimeout(whisperRunner.timer);
    whisperRunner.timer = null;
  }
  whisperRunner.running = false;
  whisperRunner.stopRequested = true;
  if (reason) whisperRunner.pauseReason = String(reason);
  stopSleepCycleRunner(reason);
}

const jobs = createJobRunner({
  onStopSleep: (reason) => {
    if (sleepCycleRunner.running) stopSleepCycleRunner(reason);
  },
});
const {
  getJobSnapshot,
  startActiveJob,
  updateActiveJob,
  finishActiveJob,
  requestStopActiveJob,
  queueGraphItems,
  flushGraphBatch,
  analyzeProseOffThread,
} = jobs;
const rejectIfJobActive = (res) => jobs.rejectIfJobActive(res, sendJson);

function setLearningFrozen(frozen) {
  const next = Boolean(frozen);
  if (state?.situationalCortex?.freezeLearning) {
    state.situationalCortex.freezeLearning(next);
  }
  const lex = getDefaultYggdrasilLexicon();
  if (lex?.setLearningFrozen) {
    lex.setLearningFrozen(next);
  }
  return next;
}

function getExtrapolationLedgerSnapshot() {
  const ledger = state?.extrapolationLedger;
  if (!ledger) {
    return {
      stats: { open: 0, confirmed: 0, refuted: 0, total: 0, pendingSleepOutcomes: 0, maxEntries: 256 },
      entries: [],
    };
  }
  return {
    stats: ledger.getStats(),
    entries: ledger.listAll().map((p) => ({ ...p })),
  };
}

function createCleanVaultSession() {
  stopWhisperAutoRunner();
  bumpSessionEpoch();
  nodeRoleCache.clear();
  semanticIndex.clear();
  lastSemanticIndexFp = '';
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const engine = createEngine({ store });
  const perms = defaultPermsForBoundaryState('open');

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: ROOT_ANCHOR_NUID,
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      templateId: 'odin-rune',
      tags: ['odin-core', 'root'],
      content: 'Root cognitive anchor for your Odin personal knowledge vault.',
      fields: {
        role: 'Cognitive Knowledge Root',
        odin_drive_weights_json: JSON.stringify({ safety: 700, curiosity: 700, integrity: 900 }),
      },
      boundary: {
        state: 'open',
        ...perms,
        clearance: 'public',
        summaryDigest: 'Odin Core Root',
      },
    },
  });

  // Grant public read clearance to sub-agent lens on the root anchor so observer lens switching behaves cleanly
  engine.commands.knowledge.assert({
    actor: 'creator:odin',
    event: {
      id: 'k-root-ops-gamma',
      kind: 'observed',
      observerNuid: 'agent:ops-gamma',
      subjectNuid: ROOT_ANCHOR_NUID,
      revealedVisibility: 'public',
    },
  });

  return {
    engine,
    focalNuid: ROOT_ANCHOR_NUID,
    rawText: '',
    textacy: null,
    compression: null,
    lastSwarm: null,
    lastCherryPick: null,
    lastFork: null,
    squadBoard: new SquadTacticsBoard(),
    lastSquadCoordination: null,
    mountedCartridges: createMountedCartridgeIndex(),
    mergedBatches: [],
    lastSynthesis: null,
    stage: 'idle',
    pipelineTrace: [],
    yggdrasilHistory: [],
    lastYggdrasilPlan: null,
    lastSelfTest: null,
    trainingTrajectories: [],
    lastGraphWalk: null,
    lastBenchmark: null,
    lastGraphWalkView: null,
    lastNornLearningRun: null,
    stagedWhisperProposals: new Map(),
    whisperQueueAttempted: new Map(),
    stagedSynthesisProposals: new Map(),
    passiveSynthesisMode: 'manual',
    ymirOrgan: new YmirOrgan({ mode: 'propose_only', seed: 1 }),
    ymirCalibrationTally: new CalibrationTally(),
    ymirQueue: [],
    ymirAppliedDirectives: [],
    conceptHabitOverlay: new ConceptHabitOverlay(),
    lastEpisodicDecayReport: null,
    lastRuneDescentReport: null,
    ingestProgress: {
      active: false,
      sourceDoc: '',
      cardsAdded: 0,
      linksAdded: 0,
      recentBatchNuids: [],
      categoryCounts: {},
      updatedAt: null,
    },
    extrapolationLedger: new ExtrapolationPredictionLedger(),
    situationalCortex: new SituationalCortex({ seed: 1 }),
    reconciliationProposals: [],
    reconciliationSummary: null,
    reconciliationLastScanAt: null,
    dismissedReconcileIds: new Set(),
    reconcileUndoStack: [],
    reconcileCalibration: {
      weights: { genusPhrase: 0.76, glossMatch: 0.66, exactLemmaBonus: 0.08, sigMatchBonus: 0.10 },
      approvals: 0,
      rejections: 0,
      history: [],
    },
    traceSeq: 0,
    factArena: null,
    factJournal: null,
    beliefLedger: null,
    unifiedCore: null,
    coreSyncedEpoch: -1,
    coreChangeCursor: 0,
    coreUndoneCount: 0,
    coreNeedsFullSync: true,
    sleepSyncedEpoch: sessionEpoch,
    sleepChangeCursor: -1,
    sleepUndoneCount: 0,
    sleepSweepOffset: 0,
    sleepDStarCache: createSleepDStarRouteCache(),
    heartbeat: {
      tickCount: 0,
      lastTickAtMs: 0,
      lastTickDurationMs: 0,
      lastTrigger: 'none',
      lastSyncMode: 'none',
      lastDirtySlotCount: 0,
      totalDirtySlotsIngested: 0,
      lastAgendaCount: 0,
      lastStoryletCount: 0,
      lastBlackboardEntries: 0,
      lastRspStressMilli: 0,
      lastRspDominantTag: 'neutral',
      lastFocalNuid: ROOT_ANCHOR_NUID,
      lastError: null,
      idleSkips: 0,
      readOnly: true,
      schedulerActive: false,
    },
  };
}

function ensureFactBeliefStore() {
  if (state.factArena && state.factJournal && state.beliefLedger) return state.factArena;
  const factArena = state.factArena ?? new FactArena({ initialCapacity: 4096 });
  const factJournal = state.factJournal ?? new InMemoryJournalStore();
  if (!state.factArena || !state.factJournal) {
    attachFactRevisionJournal(factArena, factJournal, 'ingest');
  }
  state.factArena = factArena;
  state.factJournal = factJournal;
  if (!state.beliefLedger) {
    state.beliefLedger = createBeliefLedger({
      arena: factArena,
      journal: factJournal,
      worldId: 'ingest',
    });
  }
  return factArena;
}

function ensureBeliefLedger() {
  ensureFactBeliefStore();
  return state.beliefLedger;
}

function collectCardBeliefSummary(card) {
  if (!card) return null;
  const ledger = ensureBeliefLedger();
  const rec = ledger.getBelief(card.title, 'identity') ?? ledger.getBelief(card.nuid, 'status');
  const fallbackTier =
    normalizeSourceTrustTier(card.fields?.source_tier) ??
    inferSourceTrustTier(String(card.fields?.source_doc ?? ''), {
      domainPack: card.fields?.domain_pack,
      sourceOrigin: card.fields?.source,
    });
  const confidenceMilli = rec ? rec.confidenceMilli : Number(card.fields?.confidence_milli ?? 500);
  const dominantTier = rec ? rec.dominantTier : fallbackTier;
  const independentSourceCount = rec
    ? rec.independentSourceCount
    : Math.max(1, cardSourceDocsList(card).length);
  const disputed = rec ? rec.disputed : String(card.fields?.status ?? '').toLowerCase() === 'disputed';
  const tierLabel = SOURCE_TRUST_TIER_META[dominantTier]?.label ?? dominantTier;
  const trustTag =
    rec?.disputed && rec.contradictingCount > 0
      ? `${tierLabel} ${confidenceMilli}/1000 (${rec.contradictingCount} disagree)`
      : `${tierLabel} ${confidenceMilli}/1000 (${independentSourceCount} ${independentSourceCount === 1 ? 'source' : 'sources'})`;
  return {
    nuid: card.nuid,
    title: card.title,
    confidenceMilli,
    status: rec ? rec.statusName : String(card.fields?.status ?? 'provisional'),
    dominantTier,
    independentSourceCount,
    disputed,
    trustTag,
  };
}

function commitTextacyBeliefs(
  textacy,
  sourceDoc,
  { sourceTier = undefined, independentSourceId = undefined, domainPack = undefined, stance = undefined } = {},
) {
  const ledger = ensureBeliefLedger();
  const cleanDoc = String(sourceDoc ?? 'ingest').trim() || 'ingest';
  const effectiveTier =
    normalizeSourceTrustTier(sourceTier) ?? inferSourceTrustTier(cleanDoc, { domainPack });
  const effectiveSourceId = canonicalIndependentSourceId(cleanDoc, independentSourceId);
  const tierConf = SOURCE_TRUST_TIER_META[effectiveTier].baseConfidenceMilli;
  const facts = [];
  for (const ent of textacy?.entities ?? []) {
    if (!ent?.name) continue;
    facts.push({
      entity: ent.name,
      key: 'identity',
      value: ent.name,
      confidenceMilli: tierConf,
      status: FactStatus.PROVISIONAL,
      ...(ent.provisional ? { provisional: true } : {}),
      sourceDoc: cleanDoc,
      sourceTier: effectiveTier,
      independentSourceId: effectiveSourceId,
      ...(stance ? { stance } : {}),
      spanStart: ent.spanStart ?? -1,
      spanEnd: ent.spanEnd ?? -1,
    });
  }
  for (const svo of textacy?.svoTriples ?? []) {
    const subject = String(svo.subject ?? '').trim();
    const object = String(svo.object ?? '').trim();
    const predicate = String(svo.predicate ?? 'related_to').trim() || 'related_to';
    if (!subject || !object) continue;
    facts.push({
      entity: subject,
      key: `rel:${predicate}:${foldEntityName(object)}`,
      value: object,
      confidenceMilli: tierConf,
      status: FactStatus.PROVISIONAL,
      sourceDoc: cleanDoc,
      sourceTier: effectiveTier,
      independentSourceId: effectiveSourceId,
      ...(stance ? { stance } : {}),
      spanStart: svo.spanStart ?? -1,
      spanEnd: svo.spanEnd ?? -1,
    });
  }
  return commitWeightedBeliefs(ledger, facts);
}

const HEARTBEAT_IDLE_INTERVAL_MS = 15_000;
let idleHeartbeatTimer = null;

function countUndoneChanges(world) {
  let undone = 0;
  for (const chg of world.changes ?? []) {
    if (chg && chg.status === 'undone') undone += 1;
  }
  return undone;
}

function isSessionBusyForHeartbeat() {
  return Boolean(
    jobs.getActiveJob() ||
    sleepCycleRunner.running ||
    sleepCycleRunner.inFlight ||
    whisperRunner.running,
  );
}

function getHeartbeatSnapshot() {
  const hb = state?.heartbeat ?? {};
  return {
    tickCount: hb.tickCount ?? 0,
    lastTickAtMs: hb.lastTickAtMs ?? 0,
    lastTickDurationMs: hb.lastTickDurationMs ?? 0,
    lastTrigger: hb.lastTrigger ?? 'none',
    lastSyncMode: hb.lastSyncMode ?? 'none',
    lastDirtySlotCount: hb.lastDirtySlotCount ?? 0,
    totalDirtySlotsIngested: hb.totalDirtySlotsIngested ?? 0,
    lastAgendaCount: hb.lastAgendaCount ?? 0,
    lastStoryletCount: hb.lastStoryletCount ?? 0,
    lastBlackboardEntries: hb.lastBlackboardEntries ?? 0,
    lastRspStressMilli: hb.lastRspStressMilli ?? 0,
    lastRspDominantTag: hb.lastRspDominantTag ?? 'neutral',
    lastFocalNuid: hb.lastFocalNuid ?? ROOT_ANCHOR_NUID,
    lastError: hb.lastError ?? null,
    idleSkips: hb.idleSkips ?? 0,
    readOnly: true,
    coreInitialized: Boolean(state?.unifiedCore),
    coreSyncedEpoch: state?.coreSyncedEpoch ?? -1,
    coreChangeCursor: state?.coreChangeCursor ?? 0,
    schedulerActive: Boolean(idleHeartbeatTimer),
  };
}

function syncSessionCoreDeltas({ forceFullSync = false } = {}) {
  const world = state.engine.store.getWorld('default');
  const undoneCount = countUndoneChanges(world);
  if (!state.unifiedCore || state.coreSyncedEpoch !== sessionEpoch) {
    state.unifiedCore = createUnifiedCognitiveCore({ arena: ensureFactBeliefStore() });
    const res = state.unifiedCore.syncFromEngine(state.engine, 'default');
    state.coreSyncedEpoch = sessionEpoch;
    state.coreChangeCursor = world.changes.length;
    state.coreUndoneCount = undoneCount;
    state.coreNeedsFullSync = false;
    state.heartbeat.lastSyncMode = 'full';
    state.heartbeat.lastDirtySlotCount = res.dirtySlotCount;
    state.heartbeat.totalDirtySlotsIngested += res.dirtySlotCount;
    state.heartbeat.lastError = null;
    return {
      synced: true,
      mode: 'full',
      changeCount: world.changes.length,
      dirtySlotCount: res.dirtySlotCount,
      agendaCount: state.heartbeat.lastAgendaCount,
    };
  }

  const changes = world.changes;
  if (
    forceFullSync ||
    state.coreNeedsFullSync ||
    changes.length < state.coreChangeCursor ||
    undoneCount !== state.coreUndoneCount
  ) {
    const res = state.unifiedCore.syncFromEngine(state.engine, 'default');
    state.coreChangeCursor = changes.length;
    state.coreUndoneCount = undoneCount;
    state.coreNeedsFullSync = false;
    state.heartbeat.lastSyncMode = 'full';
    state.heartbeat.lastDirtySlotCount = res.dirtySlotCount;
    state.heartbeat.totalDirtySlotsIngested += res.dirtySlotCount;
    state.heartbeat.lastError = null;
    return {
      synced: true,
      mode: 'full',
      changeCount: changes.length,
      dirtySlotCount: res.dirtySlotCount,
      agendaCount: state.heartbeat.lastAgendaCount,
    };
  }

  if (changes.length === state.coreChangeCursor) {
    return {
      synced: false,
      mode: 'noop',
      changeCount: 0,
      dirtySlotCount: 0,
      agendaCount: state.heartbeat.lastAgendaCount,
    };
  }

  const delta = changes.slice(state.coreChangeCursor);
  const res = state.unifiedCore.ingestJournalChanges(delta);
  state.coreChangeCursor = changes.length;
  state.coreUndoneCount = undoneCount;
  state.heartbeat.lastSyncMode = 'delta';
  state.heartbeat.lastDirtySlotCount = res.dirtySlotCount;
  state.heartbeat.totalDirtySlotsIngested += res.dirtySlotCount;
  state.heartbeat.lastAgendaCount = res.agenda.length;
  state.heartbeat.lastError = null;
  return {
    synced: true,
    mode: 'delta',
    changeCount: delta.length,
    dirtySlotCount: res.dirtySlotCount,
    agendaCount: res.agenda.length,
  };
}

function getSessionCore({ forceFullSync = false } = {}) {
  syncSessionCoreDeltas({ forceFullSync });
  return state.unifiedCore;
}

function getSessionEngine() {
  return state.engine;
}

function runIdleHeartbeatTick({ trigger = 'idle', observer = 'creator:odin', role = 'creator' } = {}) {
  if (isSessionBusyForHeartbeat()) {
    state.heartbeat.idleSkips += 1;
    return { ran: false, reason: 'job_active', heartbeat: getHeartbeatSnapshot() };
  }
  const startedAt = Date.now();
  const core = getSessionCore();
  const world = state.engine.store.getWorld('default');
  const focalNuid = getFocalNuid(world) || ROOT_ANCHOR_NUID;
  const nextTick = state.heartbeat.tickCount + 1;
  const seed = (sessionEpoch * 1009 + nextTick) >>> 0;
  const cycleResult = core.stepCognitiveCycle({
    world,
    observer,
    role,
    entityNuid: focalNuid,
    tick: nextTick,
    seed,
    readOnly: true,
    enableMcts: false,
    autoModulateWithRsp: false,
  });
  state.heartbeat.tickCount = nextTick;
  state.heartbeat.lastTickAtMs = Date.now();
  state.heartbeat.lastTickDurationMs = Math.max(0, state.heartbeat.lastTickAtMs - startedAt);
  state.heartbeat.lastTrigger = String(trigger || 'idle');
  state.heartbeat.lastAgendaCount = cycleResult.reteAgenda.length;
  state.heartbeat.lastStoryletCount = cycleResult.selectedStorylets.length;
  state.heartbeat.lastBlackboardEntries = cycleResult.telemetry.blackboardEntries;
  state.heartbeat.lastRspStressMilli = cycleResult.rspModulation.equilibriumStressMilli;
  state.heartbeat.lastRspDominantTag = cycleResult.rspModulation.dominantTag;
  state.heartbeat.lastFocalNuid = focalNuid;
  state.heartbeat.lastError = null;
  state.heartbeat.readOnly = true;
  state.heartbeat.schedulerActive = Boolean(idleHeartbeatTimer);
  if (
    cycleResult.reteAgenda.length > 0 ||
    cycleResult.selectedStorylets.length > 0 ||
    state.heartbeat.lastDirtySlotCount > 0 ||
    trigger !== 'idle-timer'
  ) {
    appendSleepTelemetryEvent({
      eventType: 'heartbeat_tick',
      system: 'Heartbeat',
      tick: nextTick,
      trigger: state.heartbeat.lastTrigger,
      durationMs: state.heartbeat.lastTickDurationMs,
      dirtySlots: state.heartbeat.lastDirtySlotCount,
      agendaCount: cycleResult.reteAgenda.length,
      storyletCount: cycleResult.selectedStorylets.length,
      blackboardEntries: cycleResult.telemetry.blackboardEntries,
      rspStressMilli: cycleResult.rspModulation.equilibriumStressMilli,
      dominantTag: cycleResult.rspModulation.dominantTag,
      focalNuid,
    });
  }
  return { ran: true, reason: 'ok', cycleResult, heartbeat: getHeartbeatSnapshot() };
}

function stopIdleHeartbeatScheduler() {
  if (idleHeartbeatTimer) {
    clearInterval(idleHeartbeatTimer);
    idleHeartbeatTimer = null;
  }
  if (state?.heartbeat) state.heartbeat.schedulerActive = false;
}

function startIdleHeartbeatScheduler(intervalMs = HEARTBEAT_IDLE_INTERVAL_MS) {
  stopIdleHeartbeatScheduler();
  const ms = Math.max(250, Math.trunc(Number(intervalMs) || HEARTBEAT_IDLE_INTERVAL_MS));
  idleHeartbeatTimer = setInterval(() => {
    if (isSessionBusyForHeartbeat()) {
      if (state?.heartbeat) state.heartbeat.idleSkips += 1;
      return;
    }
    try {
      runIdleHeartbeatTick({ trigger: 'idle-timer' });
      // Valkyrie concept pass & idle heartbeat stay read-only/stage-only (never auto-mutate canon via stepTask).
      runConceptPassSafe();
    } catch (err) {
      if (state?.heartbeat) {
        state.heartbeat.lastError = err instanceof Error ? err.message : String(err);
      }
    }
  }, ms);
  idleHeartbeatTimer.unref();
  if (state?.heartbeat) state.heartbeat.schedulerActive = true;
}

let state = createCleanVaultSession();
let personalVaultLoaded = false;

function persistPersonalVault() {
  try {
    const wsPaths = getActiveWorkspacePaths();
    saveWorldVaultToDisk(wsPaths.vaultPath, state.engine.store.getWorld('default'));
    try {
      const learningStatePath = path.join(path.dirname(wsPaths.vaultPath), 'odin-learning-state.json');
      fs.writeFileSync(
        learningStatePath,
        JSON.stringify(
          {
            version: 1,
            ymirAppliedDirectives: state.ymirAppliedDirectives ?? [],
            conceptHabitOverlay: state.conceptHabitOverlay?.exportSnapshot?.() ?? { offsets: {}, weightChangeLog: [] },
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch {
      // non-fatal learning state sidecar write
    }
    if (state.situationalCortex) {
      const drained = state.situationalCortex.drainPendingAuditEvents();
      if (drained.length > 0 && wsPaths.cortexAuditPath) {
        appendCortexAuditEventsJsonl(wsPaths.cortexAuditPath, drained);
      }
      if (wsPaths.cortexPath) {
        saveSituationalCortexSnapshot(wsPaths.cortexPath, state.situationalCortex.exportSnapshot());
      }
    }
  } catch {
    // non-fatal
  }
}

function getWorldActionRegistry(world) {
  const registry = createActionRegistry();
  registry.hydrateFromWorld(world);
  registry.syncFromCards(world.cards.values(), { tick: world.tick });
  registerLearningActions(registry, { tick: world.tick });
  registerValkyrieStrategyActions(registry, { tick: world.tick });
  registry.syncToWorld(world);
  return registry;
}

function listLowConfidenceLedgerBeliefs(ledger) {
  if (!ledger) return [];
  const out = [];
  const count = ledger.arena.symbols.entityCount;
  for (let eid = 0; eid < count; eid += 1) {
    const entityName = ledger.arena.symbols.getEntityName(eid);
    if (!entityName) continue;
    for (const rec of ledger.getEntityBeliefs(entityName)) {
      if (
        rec.disputed ||
        rec.contradictingCount > 0 ||
        rec.confidenceMilli < 600 ||
        rec.statusName === 'tbd' ||
        rec.statusName === 'disputed' ||
        rec.dominantTier === 'rumor' ||
        rec.dominantTier === 'model'
      ) {
        out.push(rec);
      }
    }
  }
  out.sort((a, b) => a.confidenceMilli - b.confidenceMilli || b.contradictingCount - a.contradictingCount);
  return out;
}

function buildServerLearningContext(observer = 'creator:odin', role = 'creator') {
  const world = state.engine.store.getWorld('default');
  const registry = getWorldActionRegistry(world);
  const rawGapScan = state.engine.queries.tbd.epistemicGaps({
    observer,
    role,
    maxPerCard: 3,
    maxTotal: 25,
  });
  const missingTemplateFields = rawGapScan.missingTemplateFields.filter((g) => {
    const wid = `whisper:sig:${g.cardNuid}:${g.fieldKey}`;
    return !world.whispers.has(wid) && !state.stagedWhisperProposals.has(wid);
  });
  const unlinkedMentions = rawGapScan.unlinkedMentions.filter((item) => {
    const wid = `whisper:unlinked:${slugifyToken(item.targetRef)}`;
    return !world.whispers.has(wid) && !state.stagedWhisperProposals.has(wid);
  });
  const gapScan = { missingTemplateFields, unlinkedMentions };
  const unverifiedStagedCount = Array.from(state.stagedWhisperProposals.values()).filter(
    (st) => st && !st.verifiedByNorn,
  ).length;
  const activeWhispers = getActiveParsedWhispers();
  const ledger = ensureBeliefLedger();
  const wm = buildLearningWorkingMemory(
    world,
    {
      missingTemplateFields,
      unlinkedMentions,
      activeWhispersCount: activeWhispers.length,
      stagedProposalsCount: unverifiedStagedCount,
    },
    ledger,
  );
  const stagedWhisperIds = new Set(state.stagedWhisperProposals.keys());
  const cardAffordances = buildVaultCardAffordanceRegistry(world, {
    missingTemplateFields,
    unlinkedMentions,
    stagedWhisperIds,
    observer,
    role,
    maxAffordances: 32,
    maxPerCard: 4,
  });
  return { world, registry, gapScan, ledger, wm, cardAffordances };
}

function serializeCardAffordance(aff) {
  if (!aff) return null;
  return {
    id: aff.id,
    kind: aff.kind,
    objectNuid: aff.objectNuid,
    objectTitle: aff.objectTitle,
    affordanceTag: aff.affordanceTag,
    label: aff.label,
    cost: aff.cost,
    ...(aff.fieldKey ? { fieldKey: aff.fieldKey } : {}),
    ...(aff.fieldLabel ? { fieldLabel: aff.fieldLabel } : {}),
    ...(aff.targetRef ? { targetRef: aff.targetRef } : {}),
    ...(aff.sourceDoc ? { sourceDoc: aff.sourceDoc } : {}),
    ...(aff.spanStart !== undefined ? { spanStart: aff.spanStart } : {}),
    ...(aff.spanEnd !== undefined ? { spanEnd: aff.spanEnd } : {}),
    ...(aff.mergeCandidate ? { mergeCandidate: aff.mergeCandidate } : {}),
    ...(aff.aliasSurface ? { aliasSurface: aff.aliasSurface } : {}),
  };
}

function planNornLearning({
  observer = 'creator:odin',
  role = 'creator',
  actorName = 'Odin',
  tags = [],
  facts = null,
  goal = null,
  domain = 'cognitive',
  preferredGoalId = undefined,
  targetName = undefined,
  locationName = undefined,
  seed = undefined,
  useRealWorkingMemory = true,
} = {}) {
  const { registry, gapScan, ledger, wm, cardAffordances } = buildServerLearningContext(observer, role);
  const cleanDomain = ['vtt_tactical', 'emergent_lore', 'cognitive', 'hybrid'].includes(domain)
    ? domain
    : 'cognitive';
  const mergedFacts = useRealWorkingMemory
    ? { ...wm.facts, ...(facts && typeof facts === 'object' ? facts : {}) }
    : facts && typeof facts === 'object'
      ? { ...facts }
      : undefined;

  const hasCallerTags = Array.isArray(tags) && tags.length > 0;
  const hasCallerGoal = Boolean(goal && typeof goal === 'object');
  const hasMergeAffordance = cardAffordances.affordances.some((a) => a.kind === 'merge_candidate_review');
  const hasLearningGap = Boolean(
    mergedFacts?.learning_gaps_present || mergedFacts?.tbd_gaps_present || hasMergeAffordance,
  );

  let effectiveTags = hasCallerTags ? tags : [];
  let effectiveGoal = hasCallerGoal ? goal : undefined;
  let effectivePreferredGoalId = preferredGoalId;

  if (!hasCallerTags && !hasCallerGoal && cleanDomain === 'cognitive' && hasLearningGap) {
    effectiveTags = ['#learn'];
    effectiveGoal = LEARNING_GOAL_CLOSE_GAP;
    effectivePreferredGoalId = LEARNING_GOAL_CLOSE_GAP.id;
  }

  const firstAff = cardAffordances.affordances[0] ?? null;
  const resolvedTargetName = targetName ?? wm.summary.topTargetTitle ?? firstAff?.objectTitle ?? 'Vault Knowledge';
  const result = weaveNornFate({
    actorName,
    targetName: resolvedTargetName,
    ...(locationName !== undefined ? { locationName } : { locationName: activeWorkspaceManifest?.name || 'Odin Vault' }),
    tags: effectiveTags,
    domain: cleanDomain,
    ...(effectivePreferredGoalId ? { preferredGoalId: effectivePreferredGoalId } : {}),
    ...(mergedFacts ? { facts: mergedFacts } : {}),
    ...(effectiveGoal ? { goal: effectiveGoal } : {}),
    ...(typeof seed === 'number' ? { seed } : {}),
    actionRegistry: registry,
    affordanceRegistry: cardAffordances.registry,
  });

  const learningSet = new Set(LEARNING_ACTION_IDS);
  const nextLearningAction =
    result.plannedSteps.find((s) => learningSet.has(s.id) || cardAffordances.byId.has(s.id)) ??
    result.plannedSteps[0] ??
    null;

  let matchedCardAffordance = null;
  if (nextLearningAction) {
    if (cardAffordances.byId.has(nextLearningAction.id)) {
      matchedCardAffordance = cardAffordances.byId.get(nextLearningAction.id);
    } else if (nextLearningAction.id === 'learn_ask_whisper') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'ask_missing_field') ?? null;
    } else if (nextLearningAction.id === 'learn_propose_link') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'propose_link') ?? null;
    } else if (nextLearningAction.id === 'learn_request_source') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'open_source_span') ?? null;
    } else if (nextLearningAction.id === 'learn_verify_staged') {
      matchedCardAffordance = cardAffordances.affordances.find((a) => a.kind === 'merge_candidate_review') ?? null;
    }
  }

  appendSleepTelemetryEvent({
    eventType: 'norn_plan',
    system: 'Norn',
    goalId: result.selectedGoal?.id ?? null,
    targetName: resolvedTargetName,
    steps: result.plannedSteps.map((s) => s.id),
    stepCosts: result.plannedSteps.map((s) => ({ id: s.id, cost: s.cost })),
    affordanceCount: cardAffordances.affordances.length,
    gapCount: wm.summary.tbdGaps + wm.summary.unlinkedMentions + wm.summary.lowConfidenceBeliefs,
  });

  return {
    learningNeeded: hasLearningGap,
    workingMemorySummary: wm.summary,
    gaps: {
      missingTemplateFields: gapScan.missingTemplateFields.slice(0, 10),
      unlinkedMentions: gapScan.unlinkedMentions.slice(0, 10),
      lowConfidenceBeliefs: listLowConfidenceLedgerBeliefs(ledger).slice(0, 8),
    },
    cardAffordances: cardAffordances.affordances.map(serializeCardAffordance),
    matchedCardAffordance: serializeCardAffordance(matchedCardAffordance),
    nextLearningAction,
    result,
  };
}

function executeOneStagedLearningStep({
  observer = 'creator:odin',
  role = 'creator',
  actorName = 'Odin',
  seed = undefined,
} = {}) {
  const { world, registry, gapScan, ledger, wm, cardAffordances } = buildServerLearningContext(observer, role);
  const planned = planNornLearning({
    observer,
    role,
    actorName,
    seed,
    domain: 'cognitive',
    useRealWorkingMemory: true,
  });

  if (!planned.learningNeeded || !planned.nextLearningAction) {
    state.lastNornLearningRun = {
      executed: false,
      stageOnly: true,
      canonMutated: false,
      reason: 'no_learning_gaps',
      at: new Date().toISOString(),
      workingMemorySummary: wm.summary,
    };
    return {
      ok: true,
      executed: false,
      stageOnly: true,
      canonMutated: false,
      reason: 'no_learning_gaps',
      actionId: null,
      stagedItem: null,
      outcome: null,
      reliability: null,
      workingMemorySummary: planned.workingMemorySummary,
      gaps: planned.gaps,
      cardAffordances: planned.cardAffordances,
      matchedCardAffordance: null,
      plan: planned.result,
    };
  }

  const chosen = planned.nextLearningAction;
  const actionId = chosen.id;
  const chosenAffordance = cardAffordances.byId.get(actionId) ?? null;
  const affTrackMap = {
    ask_missing_field: 'learn_ask_whisper',
    propose_link: 'learn_propose_link',
    open_source_span: 'learn_request_source',
    merge_candidate_review: 'learn_verify_staged',
  };
  const outcomeActionId = chosenAffordance ? (affTrackMap[chosenAffordance.kind] ?? actionId) : actionId;
  let stepOk = false;
  let stepReason = '';
  let contextKey = 'epistemic:general';
  let stagedItem = null;

  if (actionId === 'learn_ask_whisper' || chosenAffordance?.kind === 'ask_missing_field') {
    const visibleCards = state.engine.queries.card.list({ observer, role });
    const gap = gapScan.missingTemplateFields[0] ?? null;
    if (gap) {
      const wid = `whisper:sig:${gap.cardNuid}:${gap.fieldKey}`;
      const fallbackQ = gap.questions?.[0] ?? `Provide ${gap.fieldLabel} for ${gap.cardTitle}.`;
      const qInfo = synthesizeVaultCuriosityQuestionForCard(
        world,
        visibleCards,
        world.cards.get(gap.cardNuid),
        {
          kind: 'missing_sig_field',
          fieldKey: gap.fieldKey,
          fieldLabel: gap.fieldLabel,
          fallbackQuestion: fallbackQ,
        },
        { observer, role, seed: wid },
      );
      const qRaw = qInfo.question || fallbackQ;
      const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
      if (!world.whispers.has(wid)) {
        const msg = `[SIG_FIELD] template="${escapeWhisperAttr(gap.templateId, 60)}" | field="${escapeWhisperAttr(gap.fieldKey, 80)}" | label="${escapeWhisperAttr(gap.fieldLabel, 80)}" | type="${gap.fieldType}" | question="${escapeWhisperAttr(qRaw, 200)}" | links="" | examples=""${qsrcTag}`;
        state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-ask-whisper',
          targetNuid: gap.cardNuid,
          message: msg,
        });
      }
      stagedItem = {
        whisperId: wid,
        kind: 'missing_sig_field',
        targetNuid: gap.cardNuid,
        targetTitle: gap.cardTitle,
        field: gap.fieldKey,
        fieldLabel: gap.fieldLabel,
        question: qRaw,
        questionSource: qInfo.questionSource,
        stageOnly: true,
        source: 'norn:learn_ask_whisper',
        createdAt: new Date().toISOString(),
      };
      state.stagedWhisperProposals.set(wid, stagedItem);
      contextKey = `card:${gap.cardNuid}`;
      stepOk = true;
      stepReason = `Staged question on "${gap.cardTitle}" (${gap.fieldLabel}).`;
    } else {
      let explicitFallback = null;
      for (const card of world.cards.values()) {
        if (!card || card.deleted) continue;
        const fields = card.fields ?? {};
        for (const [fKey, fVal] of Object.entries(fields)) {
          const tbdStr = typeof fVal === 'string' && /^\[(?:TBD|To Be Determined)(?::([^\]]*))?\]\.?$/i.exec(fVal.trim());
          const tbdObj = fVal && typeof fVal === 'object' && !Array.isArray(fVal) && fVal.kind === 'tbd';
          if (!tbdStr && !tbdObj) continue;
          const wid = `whisper:tbd:${card.nuid}:${fKey}`;
          if (world.whispers.has(wid) || state.stagedWhisperProposals.has(wid)) continue;
          explicitFallback = {
            cardNuid: card.nuid,
            cardTitle: card.title,
            fieldKey: fKey,
            question: (tbdStr && tbdStr[1]?.trim()) || (tbdObj && fVal.question) || `Resolve [TBD] for ${fKey} on ${card.title}.`,
          };
          break;
        }
        if (explicitFallback) break;
      }
      if (explicitFallback) {
        const wid = `whisper:tbd:${explicitFallback.cardNuid}:${explicitFallback.fieldKey}`;
        state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-ask-whisper',
          targetNuid: explicitFallback.cardNuid,
          message: `[TBD_FIELD] field="${escapeWhisperAttr(explicitFallback.fieldKey, 80)}" | question="${escapeWhisperAttr(explicitFallback.question, 200)}"`,
        });
        stagedItem = {
          whisperId: wid,
          kind: 'tbd_field',
          targetNuid: explicitFallback.cardNuid,
          targetTitle: explicitFallback.cardTitle,
          field: explicitFallback.fieldKey,
          fieldLabel: explicitFallback.fieldKey,
          question: explicitFallback.question,
          stageOnly: true,
          source: 'norn:learn_ask_whisper',
          createdAt: new Date().toISOString(),
        };
        state.stagedWhisperProposals.set(wid, stagedItem);
        contextKey = `card:${explicitFallback.cardNuid}`;
        stepOk = true;
        stepReason = `Staged [TBD] question on "${explicitFallback.cardTitle}" (${explicitFallback.fieldKey}).`;
      } else {
        stepReason = 'No missing template fields available to stage.';
      }
    }
  } else if (actionId === 'learn_propose_link' || chosenAffordance?.kind === 'propose_link') {
    const visibleCards = state.engine.queries.card.list({ observer, role });
    const item = gapScan.unlinkedMentions[0] ?? null;
    if (item) {
      const wid = `whisper:unlinked:${slugifyToken(item.targetRef)}`;
      const qInfo = synthesizeVaultCuriosityQuestionForCard(
        world,
        visibleCards,
        world.cards.get(item.sourceNuid),
        {
          kind: 'unlinked_mention',
          targetRef: item.targetRef,
          fallbackQuestion: item.question,
        },
        { observer, role, seed: wid },
      );
      const qResolved = qInfo.question || item.question;
      const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
      if (!world.whispers.has(wid)) {
        const tSafe = escapeWhisperAttr(item.targetRef, 64);
        const qSafe = escapeWhisperAttr(qResolved, 200);
        state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-propose-link',
          targetNuid: item.sourceNuid,
          message: `[UNLINKED] target="${tSafe}" | depth="0" | links="" | question="${qSafe}"${qsrcTag}`,
        });
      }
      stagedItem = {
        whisperId: wid,
        kind: 'unlinked_mention',
        targetNuid: item.sourceNuid,
        targetTitle: item.sourceTitle,
        targetRef: item.targetRef,
        question: qResolved,
        questionSource: qInfo.questionSource,
        proposedAction: 'create_or_link_card',
        stageOnly: true,
        source: 'norn:learn_propose_link',
        createdAt: new Date().toISOString(),
      };
      state.stagedWhisperProposals.set(wid, stagedItem);
      contextKey = `unlinked:${item.targetRef}`;
      stepOk = true;
      stepReason = `Staged link proposal for [[${item.targetRef}]] from "${item.sourceTitle}".`;
    } else {
      stepReason = 'No unlinked mentions available to stage.';
    }
  } else if (actionId === 'learn_request_source') {
    const belief = listLowConfidenceLedgerBeliefs(ledger)[0] ?? null;
    if (belief) {
      const slug = slugifyToken(`${belief.entity}-${belief.key}`);
      const wid = `whisper:source:${slug}`;
      const qRaw = `Which independent primary or textbook source verifies "${belief.entity}" (${belief.key}, confidence ${belief.confidenceMilli}/1000, tier=${belief.dominantTier})?`;
      const targetCard = findCardByRef(world, belief.entity);
      if (!world.whispers.has(wid)) {
        state.engine.commands.whisper.raise({
          id: wid,
          actor: 'norn:learn-request-source',
          ...(targetCard ? { targetNuid: targetCard.nuid } : {}),
          message: `[SOURCE_REQUEST] entity="${escapeWhisperAttr(belief.entity, 64)}" | key="${escapeWhisperAttr(belief.key, 48)}" | confidence="${belief.confidenceMilli}" | tier="${escapeWhisperAttr(belief.dominantTier, 24)}" | question="${escapeWhisperAttr(qRaw, 200)}"`,
        });
      }
      stagedItem = {
        whisperId: wid,
        kind: 'source_request',
        entity: belief.entity,
        attribute: belief.key,
        targetNuid: targetCard?.nuid ?? null,
        targetTitle: targetCard?.title ?? belief.entity,
        confidenceMilli: belief.confidenceMilli,
        dominantTier: belief.dominantTier,
        question: qRaw,
        stageOnly: true,
        source: 'norn:learn_request_source',
        createdAt: new Date().toISOString(),
      };
      state.stagedWhisperProposals.set(wid, stagedItem);
      contextKey = `belief:${belief.entity}`;
      stepOk = true;
      stepReason = `Staged source verification request for "${belief.entity}" (${belief.confidenceMilli}/1000).`;
    } else {
      stepReason = 'No low-confidence or disputed beliefs found.';
    }
  } else if (actionId === 'learn_verify_staged') {
    const scanReport = runCanonReconciliationScan(observer, role);
    const entries = Array.from(state.stagedWhisperProposals.entries());
    const firstEntry = entries.find(([, st]) => !st?.verifiedByNorn) ?? entries[0] ?? null;
    if (firstEntry) {
      const [wid, st] = firstEntry;
      st.verifiedByNorn = true;
      st.verifiedAt = new Date().toISOString();
      st.factCheckStatus = st.factCheckStatus ?? 'clean';
      stagedItem = { ...st, whisperId: wid, reconcileTotal: scanReport.summary?.total ?? 0 };
      contextKey = `verify:${wid}`;
      stepOk = true;
      stepReason = `Fact-checked staged item "${st.targetTitle || st.entity || wid}" (status=${st.factCheckStatus}).`;
    } else {
      stepReason = 'No staged proposals found to verify.';
    }
  } else if (chosenAffordance?.kind === 'merge_candidate_review') {
    const targetCard = world.cards.get(chosenAffordance.objectNuid);
    const candidateName = chosenAffordance.mergeCandidate || chosenAffordance.aliasSurface || 'duplicate';
    const wid = `whisper:merge:${chosenAffordance.objectNuid}:${slugifyToken(candidateName)}`;
    const qRaw = `Should "${candidateName}" be merged with "${chosenAffordance.objectTitle}" or kept separate?`;
    if (!world.whispers.has(wid)) {
      state.engine.commands.whisper.raise({
        id: wid,
        actor: 'norn:card-affordance-merge',
        targetNuid: chosenAffordance.objectNuid,
        message: `[MERGE_REVIEW] candidate="${escapeWhisperAttr(candidateName, 80)}" | question="${escapeWhisperAttr(qRaw, 200)}"`,
      });
    }
    stagedItem = {
      whisperId: wid,
      kind: 'merge_candidate_review',
      targetNuid: chosenAffordance.objectNuid,
      targetTitle: targetCard?.title ?? chosenAffordance.objectTitle,
      mergeCandidate: candidateName,
      question: qRaw,
      stageOnly: true,
      source: 'norn:card_affordance:merge_candidate_review',
      createdAt: new Date().toISOString(),
    };
    state.stagedWhisperProposals.set(wid, stagedItem);
    contextKey = `merge:${chosenAffordance.objectNuid}`;
    stepOk = true;
    stepReason = `Staged merge review for "${candidateName}" on "${chosenAffordance.objectTitle}".`;
  } else if (chosenAffordance?.kind === 'open_source_span') {
    const targetCard = world.cards.get(chosenAffordance.objectNuid);
    const spanStart = Number(chosenAffordance.spanStart ?? 0);
    const spanEnd = Number(chosenAffordance.spanEnd ?? 0);
    const sourceDoc = String(chosenAffordance.sourceDoc ?? 'source');
    const wid = `whisper:span:${chosenAffordance.objectNuid}:${spanStart}_${spanEnd}`;
    const qRaw = `Inspect source span [${spanStart}..${spanEnd}] in ${sourceDoc} for "${chosenAffordance.objectTitle}".`;
    stagedItem = {
      whisperId: wid,
      kind: 'open_source_span',
      targetNuid: chosenAffordance.objectNuid,
      targetTitle: targetCard?.title ?? chosenAffordance.objectTitle,
      sourceDoc,
      spanStart,
      spanEnd,
      excerpt: String(targetCard?.content ?? '').slice(0, 220),
      question: qRaw,
      stageOnly: true,
      source: 'norn:card_affordance:open_source_span',
      createdAt: new Date().toISOString(),
    };
    state.stagedWhisperProposals.set(wid, stagedItem);
    contextKey = `span:${chosenAffordance.objectNuid}`;
    stepOk = true;
    stepReason = `Staged source span check (${sourceDoc} [${spanStart}..${spanEnd}]) on "${chosenAffordance.objectTitle}".`;
  } else {
    stepReason = `Action "${actionId}" is planned but not a staged-only learning runner.`;
  }

  const outcome = registry.recordOutcome(outcomeActionId, {
    ok: stepOk,
    goalId: LEARNING_GOAL_CLOSE_GAP.id,
    contextKey,
    reason: stepReason,
    tick: world.tick,
  });
  registry.syncToWorld(world);
  persistPersonalVault();
  recordTrace('Norn', 'learning_step', `${actionId}: ${stepReason}`);

  state.lastNornLearningRun = {
    executed: true,
    stageOnly: true,
    canonMutated: false,
    actionId,
    actionLabel: chosen.label,
    ok: stepOk,
    reason: stepReason,
    stagedItem,
    at: new Date().toISOString(),
  };

  return {
    ok: true,
    executed: true,
    stageOnly: true,
    canonMutated: false,
    actionId,
    actionLabel: chosen.label,
    stepOk,
    reason: stepReason,
    stagedItem,
    outcome,
    reliability: registry.computeReliabilityProfile(outcomeActionId),
    workingMemorySummary: planned.workingMemorySummary,
    gaps: planned.gaps,
    cardAffordances: planned.cardAffordances,
    matchedCardAffordance: chosenAffordance
      ? serializeCardAffordance(chosenAffordance)
      : planned.matchedCardAffordance,
    plan: planned.result,
  };
}

const bodyBlobStoresByPath = new Map();

function getWorkspaceBodyBlobStore() {
  const wsPaths = getActiveWorkspacePaths();
  const blobPath = path.join(path.dirname(wsPaths.vaultPath), 'vault-bodies.ndjson');
  let store = bodyBlobStoresByPath.get(blobPath);
  if (!store) {
    store = new CardBodyBlobStore(blobPath, { lruMaxEntries: 128, thresholdChars: 1200 });
    bodyBlobStoresByPath.set(blobPath, store);
  }
  return store;
}

function getHydratedCardContent(card) {
  if (!card) return '';
  if (card.fields?.odin_body_spilled === 'true') {
    const full = getWorkspaceBodyBlobStore().read(card.nuid);
    if (typeof full === 'string' && full.length > 0) return full;
  }
  return String(card.content ?? '');
}

function hydrateCardRecord(card) {
  if (!card || card.fields?.odin_body_spilled !== 'true') return card;
  const full = getHydratedCardContent(card);
  if (!full || full === card.content) return card;
  const nextFields = { ...(card.fields ?? {}) };
  delete nextFields.odin_body_spilled;
  return { ...card, content: full, fields: nextFields };
}

function spillColdCardBodies(world, { thresholdChars = 1200, maxPerPass = 40 } = {}) {
  if (!world || world.cards.size < 80) return { spilled: 0 };
  const store = getWorkspaceBodyBlobStore();
  const focalNuid = getFocalNuid(world);
  let spilled = 0;
  for (const c of world.cards.values()) {
    if (spilled >= maxPerPass) break;
    if (!c || c.deleted || c.nuid === focalNuid || c.nuid === ROOT_ANCHOR_NUID) continue;
    if (isSystemProtectedCard(c) || c.sig === 'PRJ' || c.fields?.odin_body_spilled === 'true') continue;
    const body = String(c.content ?? '');
    if (body.length < thresholdChars) continue;
    if (c.sig !== 'SEC' && !c.tags?.includes('cold-stored') && !c.tags?.includes('archived')) continue;
    const meta = store.spill(c.nuid, body);
    c.content = meta.summary;
    c.fields = { ...(c.fields ?? {}), odin_body_spilled: 'true', odin_body_chars: String(meta.charLen) };
    spilled += 1;
  }
  if (store.getStats().staleEntries > 200) {
    store.compact();
  }
  return { spilled, stats: store.getStats() };
}

function buildCompactFrontierIndex(world) {
  const activeWhispers = getActiveParsedWhispers();
  const openTbdCards = [];
  const orphanLids = [];
  const degreeByNuid = new Map();
  for (const l of world.links) {
    degreeByNuid.set(l.sourceNuid, (degreeByNuid.get(l.sourceNuid) ?? 0) + 1);
    degreeByNuid.set(l.targetNuid, (degreeByNuid.get(l.targetNuid) ?? 0) + 1);
  }
  for (const c of world.cards.values()) {
    if (!c || c.deleted || isSystemProtectedCard(c)) continue;
    if (cardHasTbd(c)) {
      openTbdCards.push({ nuid: c.nuid, title: c.title, sig: c.sig });
    } else if ((degreeByNuid.get(c.nuid) ?? 0) === 0 && !isLexicalConceptCard(c)) {
      orphanLids.push({ nuid: c.nuid, title: c.title, sig: c.sig });
    }
  }
  const runningTaskSlots = listTaskCards(world)
    .filter((t) => t.status === 'running' || t.status === 'planned')
    .map((t) => ({
      nuid: t.nuid,
      title: t.title,
      mode: t.mode,
      pendingSlots: Array.isArray(t.frontier) ? t.frontier.filter((x) => !x.done).length : 0,
    }));
  return {
    whisperQueueCount: activeWhispers.length,
    openTbdCount: openTbdCards.length,
    orphanLidCount: orphanLids.length,
    runningTaskCount: runningTaskSlots.length,
    topFrontier: [
      ...activeWhispers.slice(0, 4).map((w) => ({ kind: 'whisper', ref: w.term || w.targetNuid || w.id })),
      ...openTbdCards.slice(0, 3).map((c) => ({ kind: 'tbd_card', ref: `${c.title} (${c.nuid})` })),
      ...runningTaskSlots.slice(0, 2).map((t) => ({ kind: 'task', ref: `${t.title} (${t.pendingSlots} slots)` })),
    ].slice(0, 8),
  };
}

function buildSurgicalFrontierPacket(world, targetCard, maxNeighbors = 3) {
  if (!targetCard) return '';
  const parentCard = targetCard.parentPlaceNuid ? world.cards.get(targetCard.parentPlaceNuid) : null;
  const neighborLines = [];
  for (const l of world.links) {
    if (neighborLines.length >= maxNeighbors) break;
    const isSrc = l.sourceNuid === targetCard.nuid;
    const isTgt = l.targetNuid === targetCard.nuid;
    if (!isSrc && !isTgt) continue;
    const other = world.cards.get(isSrc ? l.targetNuid : l.sourceNuid);
    if (!other || other.deleted || other.boundary?.state === 'sealed') continue;
    neighborLines.push(`- ${other.title} (${other.sig}, via ${l.relationshipType})`);
  }
  const excerpt = getHydratedCardContent(targetCard).slice(0, 220).replace(/\s+/g, ' ').trim();
  return [
    `Frontier Target: ${targetCard.title} [${targetCard.sig}]`,
    parentCard && !parentCard.deleted ? `Parent Container: ${parentCard.title} [${parentCard.sig}]` : '',
    excerpt ? `Excerpt: ${excerpt}` : '',
    neighborLines.length > 0 ? `1-Hop Verified Lids:\n${neighborLines.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function syncWorldAndPersist({ reindex = true, saveVault = true, saveLexicon = false } = {}) {
  const world = state.engine.store.getWorld('default');
  if (state.mergedBatches.length > 100) {
    state.mergedBatches.splice(0, state.mergedBatches.length - 100);
  }
  const wsPaths = getActiveWorkspacePaths();
  if (Array.isArray(world.changes) && world.changes.length > 250) {
    const overflowCount = world.changes.length - 250;
    const spilledChanges = world.changes.splice(0, overflowCount);
    appendVaultWalDelta(path.join(path.dirname(wsPaths.vaultPath), 'vault.wal.jsonl'), {
      type: 'changes_spill',
      count: spilledChanges.length,
      lastSeq: spilledChanges[spilledChanges.length - 1]?.seq ?? null,
    });
  }
  state.focalNuid = getFocalNuid(world);
  syncSessionCoreDeltas();
  if (reindex) reindexWorldSemantics();
  if (saveVault) {
    try {
      saveWorldVaultToDisk(wsPaths.vaultPath, world);
    } catch {
      // non-fatal
    }
  }
  if (saveLexicon) {
    try {
      saveYggdrasilLexiconToDisk(wsPaths.lexiconPath, getDefaultYggdrasilLexicon().exportSnapshot());
    } catch {
      // non-fatal
    }
  }
  if ((saveVault || saveLexicon) && activeWorkspaceManifest) {
    try {
      let activeCardCount = 0;
      for (const c of world.cards.values()) {
        if (!c.deleted) activeCardCount += 1;
      }
      let activeWhisperCount = 0;
      for (const w of world.whispers.values()) {
        if (w && !w.dismissed) activeWhisperCount += 1;
      }
      activeWorkspaceManifest.cachedStats = {
        cardCount: activeCardCount,
        linkCount: world.links.length,
        synsetCount: getDefaultYggdrasilLexicon().size,
        whisperCount: activeWhisperCount,
        refineryCount: countRefineryRecords(),
        savedAtMs: Date.now(),
      };
      if (!wsPaths.isDefault || fs.existsSync(wsPaths.manifestPath)) {
        saveWorkspaceManifest(wsPaths.manifestPath, activeWorkspaceManifest);
      }
    } catch {
      // non-fatal
    }
  }
}

function resetLexiconForMode(lexiconMode, currentSnapshot = null) {
  if (lexiconMode === 'blank') {
    return resetDefaultYggdrasilLexicon(createBlankYggdrasilLexicon().exportSnapshot());
  }
  if (lexiconMode === 'clone-current' && currentSnapshot) {
    return resetDefaultYggdrasilLexicon(currentSnapshot);
  }
  const seeded = resetDefaultYggdrasilLexicon();
  if (lexiconMode === 'minimal-glue') {
    const rootIds = new Set([
      'entity.n.01', 'act.v.01', 'state_property.a.01',
      'manner_modifier.r.01', 'spatial_relation.p.01', 'pronoun.prn.01',
      'clause_connector.c.01', 'specifier.d.01', 'utterance_cue.i.01',
    ]);
    const minimal = seeded
      .listSynsets()
      .filter((s) => rootIds.has(s.id) || ['PRON', 'ADV', 'ADP', 'CONJ', 'DET', 'INTJ'].includes(s.pos));
    return resetDefaultYggdrasilLexicon({ version: 1, lexiconMode: 'minimal-glue', synsets: minimal });
  }
  return seeded;
}

function buildSessionFromWorkspaceTemplate(templateId, workspaceName, subject) {
  const session = createCleanVaultSession();
  const tpl = FRACTAL_WORKSPACE_TEMPLATES.find((t) => t.id === templateId) ?? FRACTAL_WORKSPACE_TEMPLATES[0];
  const world = session.engine.store.getWorld('default');
  const perms = defaultPermsForBoundaryState('open');
  const cleanName = String(workspaceName || tpl.name || 'Workspace').trim();
  const cleanSubject = String(subject || tpl.defaultSubject || 'Knowledge Canon').trim();

  if (world.cards.has(ROOT_ANCHOR_NUID)) {
    session.engine.commands.card.update({
      actor: 'creator:odin',
      nuid: ROOT_ANCHOR_NUID,
      patch: {
        content: `Root cognitive anchor for "${cleanName}" (${cleanSubject}).`,
        fields: {
          role: `Cognitive Root — ${cleanSubject}`,
          odin_drive_weights_json: JSON.stringify({ safety: 700, curiosity: 700, integrity: 900 }),
        },
      },
      replaceFields: false,
      mode: 'discovery',
    });
  }

  for (const anchor of tpl.anchorCards ?? []) {
    const nuid = `ODIN-${anchor.sig}-${anchor.slug}-FE-SYD`;
    if (!world.cards.has(nuid)) {
      session.engine.commands.card.create({
        actor: 'creator:odin',
        card: {
          nuid,
          title: anchor.title,
          sig: anchor.sig,
          type: anchor.sig,
          ...(anchor.templateId ? { templateId: anchor.templateId } : {}),
          tags: ['workspace-anchor', tpl.id],
          content: anchor.content,
          fields: {},
          boundary: {
            state: 'open',
            ...perms,
            clearance: 'public',
            summaryDigest: anchor.title,
          },
        },
        mode: 'discovery',
      });
    }
    if (!hasDuplicateLink(world, ROOT_ANCHOR_NUID, nuid, anchor.relationToRoot, 'forward', anchor.axis)) {
      session.engine.commands.link.create({
        actor: 'creator:odin',
        link: {
          id: makeUniqueLinkId('lnk-ws'),
          sourceNuid: ROOT_ANCHOR_NUID,
          targetNuid: nuid,
          relationshipType: anchor.relationToRoot,
          direction: 'forward',
          axis: anchor.axis,
          isBidirectional: false,
        },
      });
    }
  }
  return session;
}

function hydrateVaultFileIntoSession(vaultPath) {
  const vault = loadWorldVaultFromDisk(vaultPath);
  if (!vault || !Array.isArray(vault.cards) || vault.cards.length === 0) {
    return { hydrated: false, migratedLegacyRoot: false };
  }
  const world = state.engine.store.getWorld('default');
  let migratedLegacyRoot = false;
  const remapRootId = (id) => (id === LEGACY_ROOT_ANCHOR_NUID ? ROOT_ANCHOR_NUID : id);
  world.cards.clear();
  world.nuidAliases.clear();
  getWorkspaceBodyBlobStore().loadIndexFromDisk();
  for (const alias of vault.nuidAliases ?? []) {
    if (!alias?.aliasNuid || !alias?.targetNuid) continue;
    const targetNuid = remapRootId(alias.targetNuid);
    world.nuidAliases.set(alias.aliasNuid, { ...alias, targetNuid });
  }
  for (const c of vault.cards) {
    if (!c || !c.nuid) continue;
    if (c.nuid === LEGACY_ROOT_ANCHOR_NUID) {
      migratedLegacyRoot = true;
      world.cards.set(ROOT_ANCHOR_NUID, {
        ...c,
        id: ROOT_ANCHOR_NUID,
        nuid: ROOT_ANCHOR_NUID,
        sig: 'RUNE',
        type: 'RUNE',
        templateId: 'odin-rune',
      });
    } else {
      world.cards.set(c.nuid, c);
    }
  }
  world.links.length = 0;
  for (const l of vault.links ?? []) {
    if (!l) continue;
    const nextSrc = remapRootId(l.sourceNuid);
    const nextTgt = remapRootId(l.targetNuid);
    if (nextSrc !== l.sourceNuid || nextTgt !== l.targetNuid) migratedLegacyRoot = true;
    world.links.push({ ...l, sourceNuid: nextSrc, targetNuid: nextTgt });
  }
  world.epistemicEvents.length = 0;
  for (const ev of vault.epistemicEvents ?? []) {
    if (!ev) continue;
    const nextSubj = remapRootId(ev.subjectNuid);
    const nextObs = remapRootId(ev.observerNuid);
    if (nextSubj !== ev.subjectNuid || nextObs !== ev.observerNuid) migratedLegacyRoot = true;
    world.epistemicEvents.push({ ...ev, subjectNuid: nextSubj, observerNuid: nextObs });
  }
  world.memories.length = 0;
  for (const mem of vault.memories ?? []) world.memories.push(mem);
  world.whispers.clear();
  for (const dWid of vault.dismissedWhisperIds ?? []) {
    if (typeof dWid === 'string' && dWid) {
      world.whispers.set(dWid, {
        id: dWid,
        message: '[DISMISSED]',
        actor: 'yggdrasil:dismissed-tombstone',
        tick: typeof vault.tick === 'number' ? vault.tick : world.tick,
        dismissed: true,
      });
    }
  }
  for (const w of vault.whispers ?? []) {
    if (!w || typeof w.id !== 'string' || typeof w.message !== 'string') continue;
    const nextTarget = w.targetNuid ? remapRootId(w.targetNuid) : undefined;
    if (nextTarget !== w.targetNuid) migratedLegacyRoot = true;
    world.whispers.set(w.id, {
      id: w.id,
      ...(nextTarget ? { targetNuid: nextTarget } : {}),
      message: w.message,
      actor: String(w.actor ?? 'yggdrasil:gap-scanner'),
      tick: typeof w.tick === 'number' ? w.tick : world.tick,
      dismissed: Boolean(w.dismissed),
    });
  }
  if (Array.isArray(vault.recentChanges) && vault.recentChanges.length > 0) {
    world.changes.length = 0;
    for (const chg of vault.recentChanges) {
      if (chg && typeof chg.changeId === 'string') world.changes.push(chg);
    }
  }
  if (typeof vault.tick === 'number') world.tick = vault.tick;
  if (vault.settings) world.settings = vault.settings;
  world.actions.clear();
  for (const act of vault.actions ?? []) {
    if (act && typeof act.id === 'string' && act.id.trim()) {
      world.actions.set(act.id, act);
    }
  }
  getWorldActionRegistry(world);
  try {
    const learningStatePath = path.join(path.dirname(vaultPath), 'odin-learning-state.json');
    if (fs.existsSync(learningStatePath)) {
      const parsedLearn = JSON.parse(fs.readFileSync(learningStatePath, 'utf8'));
      if (Array.isArray(parsedLearn?.ymirAppliedDirectives)) {
        state.ymirAppliedDirectives = parsedLearn.ymirAppliedDirectives;
      }
      if (parsedLearn?.conceptHabitOverlay && state.conceptHabitOverlay?.importSnapshot) {
        state.conceptHabitOverlay.importSnapshot(parsedLearn.conceptHabitOverlay);
      }
    }
  } catch {
    // non-fatal learning state sidecar read
  }
  state.focalNuid = getFocalNuid(world);
  resetNuidAllocator();
  return { hydrated: true, migratedLegacyRoot };
}

function loadWorkspaceIntoSession(workspaceId) {
  stopWhisperAutoRunner('Switched workspace');
  const wsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, workspaceId);
  activeWorkspaceId = wsPaths.id;
  const loadedManifest = !wsPaths.isDefault ? loadWorkspaceManifest(wsPaths.manifestPath) : null;
  const nowIso = new Date().toISOString();
  activeWorkspaceManifest = loadedManifest ?? {
    version: 1,
    id: wsPaths.id,
    name: wsPaths.isDefault ? 'Default Canon Vault' : wsPaths.id,
    subject: wsPaths.isDefault ? 'Primary Odin Knowledge Canon' : wsPaths.id,
    templateId: 'blank',
    lexiconMode: 'seeded-9pos',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  state = createCleanVaultSession();
  personalVaultLoaded = false;

  try {
    if (wsPaths.cortexPath && fs.existsSync(wsPaths.cortexPath)) {
      const savedCortex = loadSituationalCortexSnapshot(wsPaths.cortexPath);
      if (savedCortex) state.situationalCortex.importSnapshot(savedCortex);
    }
  } catch {
    // non-fatal
  }

  try {
    const savedLex = fs.existsSync(wsPaths.lexiconPath) ? loadYggdrasilLexiconFromDisk(wsPaths.lexiconPath) : null;
    if (savedLex && Array.isArray(savedLex.synsets) && savedLex.synsets.length > 0) {
      resetDefaultYggdrasilLexicon(savedLex);
    } else {
      resetDefaultYggdrasilLexicon();
    }
  } catch {
    resetDefaultYggdrasilLexicon();
  }

  try {
    const res = hydrateVaultFileIntoSession(wsPaths.vaultPath);
    if (res.hydrated) {
      personalVaultLoaded = true;
      const world = state.engine.store.getWorld('default');
      if (res.migratedLegacyRoot) {
        persistPersonalVault();
        recordTrace('Personal Vault', 'migrated', `Migrated legacy ${LEGACY_ROOT_ANCHOR_NUID} anchor -> ${ROOT_ANCHOR_NUID} (RUNE / odin-rune).`);
      } else {
        recordTrace('Workspace', 'loaded', `Loaded "${activeWorkspaceManifest.name}" (${world.cards.size} cards, ${world.links.length} links).`);
      }
    }
  } catch {
    // Keep clean baseline vault
  }

  reindexWorldSemantics();
  getSessionCore({ forceFullSync: true });
  chatSession.loadFromFile(getActiveChatHistoryPath());
  return activeWorkspaceManifest;
}

function appendTrainingTrajectories(records) {
  if (!Array.isArray(records) || records.length === 0) return;
  for (const r of records) {
    state.trainingTrajectories.push(r);
  }
  if (state.trainingTrajectories.length > 300) {
    state.trainingTrajectories.splice(0, state.trainingTrajectories.length - 300);
  }
}

function recordTrace(module, stage, summary, detail = undefined) {
  state.traceSeq += 1;
  const timestamp = new Date().toISOString();
  state.pipelineTrace.unshift({
    id: `tr-${state.traceSeq}`,
    timestamp,
    stage,
    module,
    summary,
    ...(detail !== undefined ? { detail } : {}),
  });
  if (state.pipelineTrace.length > 100) {
    state.pipelineTrace.length = 100;
  }
  appendSleepTelemetryEvent({
    eventType: 'system_action',
    timestamp,
    system: String(module || 'Odin'),
    stage: String(stage || 'event'),
    summary: String(summary || ''),
    ...(detail !== undefined ? { detail } : {}),
  });
}

loadWorkspaceIntoSession('default');

function isAuthorObserver(observer, role) {
  if (role === 'creator' || role === 'system') return true;
  const low = String(observer ?? '').toLowerCase();
  return low === 'creator' || low.startsWith('creator:') || low === 'system' || low.startsWith('system:');
}

function cardHasTbd(card) {
  for (const v of Object.values(card.fields ?? {})) {
    if (typeof v === 'string' && /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]$/i.test(v.trim())) {
      return true;
    }
    if (v && typeof v === 'object' && v.kind === 'tbd') return true;
  }
  return false;
}

function isStructuredMarkdown(text) {
  const normalized = text.replace(/\r\n/g, '\n');
  if (/^---\n[\s\S]*?\n---(?:\n|$)/.test(normalized)) return true;
  if (/^@[A-Z]{2,6}:\[/m.test(normalized)) return true;
  if (/^\*\s+\*\*[^*]+?:\*\*/m.test(normalized)) return true;
  return false;
}

function slugifyToken(name) {
  return String(name ?? 'doc')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'doc';
}

const CODE_EXT_SIGIL_SET = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rs', '.go',
  '.java', '.c', '.cpp', '.cc', '.h', '.hpp', '.cs', '.sh', '.ps1', '.sql',
]);

function resolveRecognizedSigil(sig, fallback = 'LOR') {
  const resolved = resolveSigil(String(sig ?? fallback));
  if (ALL_RECOGNIZED_SIGILS[resolved]) return resolved;
  return ALL_RECOGNIZED_SIGILS[fallback] ? fallback : 'LOR';
}

function classifyTextSigOrFallback(title, body = '', fallback = 'CPT', domainPack = undefined) {
  const cls = classifyEntitySig({
    title: String(title ?? ''),
    body: String(body ?? ''),
    ...(domainPack ? { domainPack } : {}),
  });
  const topScore = cls?.topCandidates?.[0]?.score ?? 0;
  if (cls?.sig && cls.sig !== 'CPT' && (cls.sig !== 'LOR' || topScore > 0)) {
    return resolveRecognizedSigil(cls.sig, fallback);
  }
  return resolveRecognizedSigil(fallback, fallback);
}

function classifyUploadedFileSig(fileName, content = '') {
  const rawName = String(fileName ?? '');
  const ext = path.extname(rawName).toLowerCase();
  if (CODE_EXT_SIGIL_SET.has(ext)) return 'MOD';
  const cleanTitle = rawName.replace(/\.[A-Za-z0-9]{1,8}$/, '').replace(/[_-]+/g, ' ').trim() || rawName;
  return classifyTextSigOrFallback(cleanTitle, String(content ?? '').slice(0, 2000), 'REF');
}

let nuidAllocator = null;

function resetNuidAllocator() {
  nuidAllocator = null;
}

function allocateNextNuid(world, worldCode, sig, title, creatorCode = 'SYD') {
  const markSeq = world.settings.markSet.length > 0 ? world.settings.markSet : ALCHEMICAL_MARKS;
  const safeWorld = String(worldCode ?? 'ODIN').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(3, 'X') || 'ODIN';
  const safeCreator = String(creatorCode ?? 'SYD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(3, 'X') || 'SYD';
  const safeSig = resolveRecognizedSigil(sig, 'LOR');
  const baseName = String(title ?? 'Node').replace(/\.[A-Za-z0-9]{1,8}$/, '').trim() || String(title ?? 'Node');
  if (!nuidAllocator || nuidAllocator.world !== world) {
    nuidAllocator = {
      world,
      registry: new NexusRegistry(),
      known: new Set(),
      issued: [],
      syncedFp: -1,
    };
  }
  const alloc = nuidAllocator;
  const retired = world.settings.retiredNuids ?? [];
  const fp = world.cards.size + retired.length + world.nuidAliases.size;
  const issuedNow = alloc.issued.filter((id) => world.cards.has(id) || retired.includes(id) || world.nuidAliases.has(id));
  const growthIsOurs = fp === alloc.syncedFp + issuedNow.length && issuedNow.length === alloc.issued.length;
  if (!growthIsOurs) {
    for (const card of world.cards.values()) {
      if (alloc.known.has(card.nuid)) continue;
      try { alloc.registry.registerExplicit(card.nuid); } catch { /* retired or malformed ids stay out of the pool */ }
      alloc.known.add(card.nuid);
    }
    for (const id of retired) {
      if (alloc.known.has(id)) continue;
      try { alloc.registry.registerExplicit(id); } catch { /* ignore */ }
      alloc.known.add(id);
    }
    for (const aliasNuid of world.nuidAliases.keys()) {
      if (alloc.known.has(aliasNuid)) continue;
      try { alloc.registry.registerExplicit(aliasNuid); } catch { /* ignore */ }
      alloc.known.add(aliasNuid);
    }
  }
  alloc.issued = [];
  alloc.syncedFp = fp;
  alloc.registry.setWorldMarkSequence(safeWorld, markSeq);
  const nuid = alloc.registry.register(safeWorld, safeSig, baseName, safeCreator);
  alloc.known.add(nuid);
  alloc.issued.push(nuid);
  return nuid;
}

function findCardByRef(world, ref) {
  const clean = String(ref ?? '').trim();
  if (!clean) return null;
  const direct = world.cards.get(clean);
  if (direct && !direct.deleted) return direct;
  const low = clean.toLowerCase();
  const folded = foldEntityName(clean);
  for (const card of world.cards.values()) {
    if (card.deleted || isColdStorageCard(card)) continue;
    if (
      card.nuid.toLowerCase() === low ||
      card.title.trim().toLowerCase() === low ||
      (folded && foldEntityName(card.title) === folded)
    ) {
      return card;
    }
  }
  return null;
}

let linkUidCounter = 0;
function makeUniqueLinkId(prefix = 'lnk') {
  linkUidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${linkUidCounter.toString(36)}`;
}

function hasDuplicateLink(world, srcNuid, tgtNuid, relType, direction, axis) {
  const relLow = String(relType ?? '').trim().toLowerCase();
  const normAxis = normalizeContainmentAxis(axis);
  return world.links.some(
    (l) =>
      l.sourceNuid === srcNuid &&
      l.targetNuid === tgtNuid &&
      String(l.relationshipType ?? '').trim().toLowerCase() === relLow &&
      (l.direction ?? (l.isBidirectional ? 'bidirectional' : 'forward')) === direction &&
      normalizeContainmentAxis(l.axis ?? 'associative') === normAxis,
  );
}

function materializeLoreScriptIntoWorld(exec, {
  actor = 'creator:odin',
  batchId = `ls-${Date.now().toString(36)}`,
  source = '',
  engine = state.engine,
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

function applyLoreScriptFromEntry(core, exec, { actor = 'creator:odin', batchId, source = '', speculative = true } = {}) {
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

  const frozenLearning = Boolean(state?.situationalCortex?.isFrozen?.());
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
    const world = state.engine.store.getWorld('default');
    for (const fk of exec.program.forks) {
      const targetFocal = findCardByRef(world, fk.focal);
      if (!targetFocal) {
        forkResults.push({ forkId: fk.forkId, verdict: 'skipped_missing_focal', focal: fk.focal });
        continue;
      }
      const fRes = runValkyrieForkFromLoreScript(state.engine, { ...fk, focal: targetFocal.nuid });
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
    const branch = forkSpeculativeBranch(state.engine, { worldId: 'default' });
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
    if (speculativeForkMayMerge(exec.program, verdicts)) {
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

const PERSON_SIG_SET = new Set(['PER', 'CHA', 'NPC']);
function isPersonalCardOrEnt(sig) {
  return PERSON_SIG_SET.has(String(sig ?? '').trim().toUpperCase());
}

function surfaceFormsOf(ent) {
  const forms = [];
  for (const raw of [ent?.name, ...(ent?.aliases ?? [])]) {
    const clean = String(raw ?? '').trim();
    if (clean && !forms.includes(clean)) forms.push(clean);
  }
  return forms;
}

function neighboursOfMention(ent) {
  const neighbours = [];
  for (const action of ent?.actionsPerformed ?? []) {
    if (action?.target && !neighbours.includes(action.target)) neighbours.push(action.target);
  }
  for (const action of ent?.actionsReceived ?? []) {
    if (action?.source && !neighbours.includes(action.source)) neighbours.push(action.source);
  }
  return neighbours;
}

function neighboursFromAliasScope(scope) {
  const head = String(scope ?? '').split(':').slice(1).join(':');
  if (!head || head === 'none') return [];
  return head.split('+').filter(Boolean);
}

function formsRelate(left, right) {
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

function cardSourceDocsList(card) {
  const raw = String(card?.fields?.source_docs ?? card?.fields?.source_doc ?? '').trim();
  if (!raw) return [];
  return raw.split('|').map((s) => s.trim()).filter(Boolean);
}

function mergeSourceDocsField(existingCard, sourceDoc) {
  const list = cardSourceDocsList(existingCard);
  const cleanDoc = String(sourceDoc ?? 'ingest').trim() || 'ingest';
  if (!list.includes(cleanDoc)) list.push(cleanDoc);
  return list.join(' | ');
}

function appendAttributedEvidence(existingContent, evidence, sourceDoc, isNewDoc) {
  const cleanEvidence = String(evidence ?? '').trim();
  const cleanExisting = String(existingContent ?? '').trim();
  if (!cleanEvidence) return cleanExisting;
  const tag = sourceDoc && sourceDoc !== 'ingest' ? `[${sourceDoc}] ` : '';
  const labeled = tag && !cleanEvidence.startsWith(`[${sourceDoc}]`) ? `${tag}${cleanEvidence}` : cleanEvidence;
  if (!cleanExisting) return labeled;
  if (!isNewDoc && cleanExisting.includes(cleanEvidence.slice(0, 60))) return cleanExisting;
  if (cleanExisting.includes(cleanEvidence.slice(0, 60))) return cleanExisting;
  if (cleanExisting.length >= 1600) return cleanExisting;
  const parts = cleanExisting.split('\n\n').filter(Boolean);
  if (parts.length >= 4) return cleanExisting;
  return `${cleanExisting}\n\n${labeled}`.slice(0, 1750);
}

function buildMentionAliasIndex(world) {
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

function collectCandidateMentionRecords(world, forms, aliasIndex, ent = null) {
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

function chooseAliasTarget(world, ent, triples, batchNuids = new Set(), sourceDoc = 'ingest', aliasIndex = null, sourceBoxNuid = null) {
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

function noteMentionAliases(actor, batchId, targetNuid, forms, scope, aliasIndex = null, world = null) {
  for (const surface of forms) {
    state.engine.commands.alias.noteSurface({ actor, batchId, targetNuid, surface, scope });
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

function ingestEvidenceLine(ent) {
  const list = ent.evidenceSentences ?? [];
  const useful = list.find((sentence) => {
    const text = String(sentence ?? '').trim();
    return text.length >= 40 && !/^(?:figure|table|learning objectives|review questions)\b/i.test(text);
  });
  return String(useful ?? list[0] ?? '').slice(0, 400);
}

function ingestCardFields(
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

async function rollbackIngestBatch(actor, batchId, createdNuids) {
  let undone = false;
  try {
    const undo = state.engine.commands.change.undo({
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
        state.engine.commands.card.update({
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

function toLiveGraphCardNode(card, domainPack = resolveActiveDomainPack()) {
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

function toLiveGraphEdge(link) {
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

async function runIngestion(
  rawText,
  {
    actor = 'creator:odin',
    sourceDoc = 'ingest',
    domainPack = undefined,
    sourceTier = undefined,
    independentSourceId = undefined,
    manageJob = true,
    createSourceBox = undefined,
  } = {},
) {
  const runningJob = jobs.getActiveJob();
  const ownsJob = manageJob && !runningJob;
  const job = ownsJob
    ? startActiveJob('ingest', 'reading_text', { message: `Ingesting ${String(sourceDoc ?? 'ingest')}` })
    : runningJob;
  const startEpoch = sessionEpoch;
  const startEngine = state.engine;
  const cleanSourceDoc = String(sourceDoc ?? 'ingest').trim() || 'ingest';
  const effectiveDomainPack = resolveActiveDomainPack(domainPack, cleanSourceDoc, rawText);
  const effectiveSourceTier =
    normalizeSourceTrustTier(sourceTier) ??
    inferSourceTrustTier(cleanSourceDoc, { domainPack: effectiveDomainPack });
  const effectiveSourceId = canonicalIndependentSourceId(cleanSourceDoc, independentSourceId);
  state.rawText = rawText.length > 250000 ? rawText.slice(0, 4000) : rawText;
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
    if (sessionEpoch !== startEpoch || state.engine !== startEngine) {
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
      analyzed = analyzeProseWithTextacy(rawText, { sourceDoc: cleanSourceDoc, domainPack: effectiveDomainPack });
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

    state.textacy = {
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
    beliefsWritten = commitTextacyBeliefs(beliefSource, cleanSourceDoc, {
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
      const boxRes = ensureSourceBoxCard(state.engine, world, cleanSourceDoc, {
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
          state.engine.commands.card.update({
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
      state.engine.commands.card.create({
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
      const passages = materializePassageCardsForSource(state.engine, world, rawText, cleanSourceDoc, sourceBoxNuid, {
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
      linkPassagesToMentionedEntities(state.engine, world, passages, Array.from(batchNuids), {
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
      const learningFrozen = Boolean(state.situationalCortex?.isFrozen?.());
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
              state.engine.commands.card.update({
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
            state.engine.commands.card.create({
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
      state.engine.commands.card.create({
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
      state.engine.commands.link.create({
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
      if (mat.skipped) state.coreNeedsFullSync = true;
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
      ? state.engine.queries.context.loreContext({
        focalNuid,
        observer: 'creator:odin',
        role: 'creator',
        purpose: 'writing',
      })
      : { text: '' };

    state.compression = computeCompressionMetrics(rawText.length > 80000 ? rawText.slice(0, 8000) : rawText, ctx.text, loreHint);
    if (state.extrapolationLedger) {
      const learningFrozen = Boolean(state.situationalCortex?.isFrozen?.());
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
        const extrapRes = state.extrapolationLedger.recheckPredictionsAgainstTriples(recheckTriples, world.tick);
        if (!learningFrozen) {
          for (const cPred of extrapRes.confirmed) {
            state.ymirCalibrationTally.record(cPred.confidenceMilli, true, 'extrapolation');
          }
          for (const rPred of extrapRes.refuted) {
            state.ymirCalibrationTally.record(rPred.confidenceMilli, false, 'extrapolation');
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
        state.extrapolationLedger.recordPrediction({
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
        state.extrapolationLedger.recordPrediction({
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
        state.extrapolationLedger.recordPrediction({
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
      state.extrapolationLedger.prune(world.tick);
    }
    state.stage = 'ingested';
    syncWorldAndPersist({ saveLexicon: Boolean(loreExecInfo?.conceptsCommitted) });

    const cardsWithSpan = [...world.cards.values()].filter((card) => !card.deleted && Number(card.fields?.source_start ?? -1) >= 0).length;
    recordTrace(
      'Textacy + Muninn',
      'ingested',
      `Ingested ${createdNuids.length} new entities, updated ${updatedNuids.length}, ${linkedSvoCount} SVO links, ${beliefsWritten} beliefs [tier=${effectiveSourceTier}] (-${state.compression.tokenSavingsPct}% tokens).`,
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
    const stillSameSession = sessionEpoch === startEpoch && state.engine === startEngine;
    const nothingWrittenYet = createdNuids.length === 0 && updatedNuids.length === 0 && linkedSvoCount === 0;
    const undone = !stillSameSession
      ? false
      : nothingWrittenYet
        ? (resetNuidAllocator(), true)
        : await rollbackIngestBatch(actor, batchId, createdNuids);
    if (stillSameSession && arenaMark && state.beliefLedger?.rollback) {
      try { state.beliefLedger.rollback(arenaMark); } catch { /* the belief ledger rollback is best-effort */ }
    } else if (stillSameSession && arenaMark?.arenaMark && state.factArena?.rollback) {
      try { state.factArena.rollback(arenaMark.arenaMark); } catch { /* the belief table is best-effort */ }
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

let cachedJournalCheck = { count: -1, headHash: '', valid: true };

function getJournalVerificationCached() {
  const count = state.engine.journal.count
    ? state.engine.journal.count('default')
    : state.engine.journal.list('default').length;
  const tailSlice = count > 0 ? state.engine.journal.list('default', Math.max(0, count - 1)) : [];
  const headHash = tailSlice.length > 0 ? tailSlice[tailSlice.length - 1].hash : '';
  if (count === cachedJournalCheck.count && headHash === cachedJournalCheck.headHash) {
    return cachedJournalCheck;
  }
  const events = state.engine.journal.list('default');
  const res = verifyJournalHashChain(events);
  cachedJournalCheck = { count: res.count, headHash, valid: res.valid };
  return cachedJournalCheck;
}

function buildWorldTelemetry() {
  const world = state.engine.store.getWorld('default');
  const journalVerification = getJournalVerificationCached();
  const activeCards = Array.from(world.cards.values()).filter((c) => !c.deleted);
  const pendingProposals = state.engine.queries.proposals.list({ status: 'pending' }).length;
  const tbdCount = state.engine.queries.tbd.frontier({ observer: 'creator:odin', role: 'creator' }).length;
  return {
    scenarioId: 'vault',
    stage: state.stage,
    tick: world.tick,
    authoringMode: world.settings.authoringMode,
    shadowEnabled: world.settings.shadowEnabled,
    timeMode: world.settings.timeMode,
    canonicalHash: state.engine.queries.canonicalHash(),
    runtimeHash: state.engine.queries.time.runtimeHash(),
    totalCards: activeCards.length,
    totalLinks: world.links.length,
    pendingProposals,
    tbdCount,
    journalValid: journalVerification.valid,
    journalCount: journalVerification.count,
  };
}

const STATE_SUMMARY_CARD_CAP = 60;
const STATE_SUMMARY_LINK_CAP = 80;
const STATE_SUMMARY_TBD_CAP = 60;
const STATE_SUMMARY_PROPOSAL_CAP = 60;
const STATE_SUMMARY_RAW_TEXT_CAP = 8192;

function formatStateCardSummary(c, activeDomainPack, previewMax = 240) {
  const resolvedPack = c.fields?.domain_pack === 'science' || c.fields?.domain_pack === 'world'
    ? c.fields.domain_pack
    : activeDomainPack;
  return {
    nuid: c.nuid,
    title: c.title,
    sig: c.sig,
    category: c.fields?.domain_category || getCategoryForSig(c.sig, { domainPack: resolvedPack }),
    type: c.type,
    parentPlaceNuid: c.parentPlaceNuid ?? null,
    tags: [...c.tags],
    fieldCount: Object.keys(c.fields ?? {}).length,
    hasTbd: cardHasTbd(c),
    boundaryState: c.boundary?.state ?? 'open',
    contentPreview: String(c.content ?? '').slice(0, previewMax),
    version: c.version,
  };
}

function buildStatePayload(observer = 'creator:odin', role = 'creator', options = {}) {
  const fullDump = options?.full === true;
  const world = state.engine.store.getWorld('default');
  const focalNuid = getFocalNuid(world);
  state.focalNuid = focalNuid;
  const focalRaw = world.cards.get(focalNuid);
  const focalVisible = state.engine.queries.card.get({
    nuid: focalNuid,
    observer,
    role,
  });
  const ctx = focalRaw
    ? state.engine.queries.context.loreContext({
      focalNuid,
      observer,
      role,
      purpose: 'writing',
    })
    : { allowed: false, text: '' };
  const journalVerification = getJournalVerificationCached();

  const activeDomainPack = resolveActiveDomainPack();
  const visibleCardsRaw = state.engine.queries.card.list({ observer, role });
  const visibleNuidSet = new Set(visibleCardsRaw.map((c) => c.nuid));
  const sigDistribution = {};
  let sealedNodeCount = 0;

  for (const c of visibleCardsRaw) {
    sigDistribution[c.sig] = (sigDistribution[c.sig] ?? 0) + 1;
    if (c.boundary?.state === 'sealed' || c.boundary?.state === 'isolated') {
      sealedNodeCount += 1;
    }
  }

  const cardLimit = fullDump
    ? visibleCardsRaw.length
    : clampInt(options?.cardLimit, 1, 500, STATE_SUMMARY_CARD_CAP);
  const cardsTruncated = !fullDump && visibleCardsRaw.length > cardLimit;
  const previewMax = fullDump || !cardsTruncated ? 240 : 120;

  let selectedRawCards = visibleCardsRaw;
  if (cardsTruncated) {
    const picked = [];
    const pickedSet = new Set();
    if (focalVisible && visibleNuidSet.has(focalVisible.nuid)) {
      picked.push(focalVisible);
      pickedSet.add(focalVisible.nuid);
    }
    for (const c of visibleCardsRaw) {
      if (picked.length >= cardLimit) break;
      if (pickedSet.has(c.nuid)) continue;
      picked.push(c);
      pickedSet.add(c.nuid);
    }
    selectedRawCards = picked;
  }

  const cards = selectedRawCards.map((c) => formatStateCardSummary(c, activeDomainPack, previewMax));
  const returnedCardSet = new Set(cards.map((c) => c.nuid));
  const focalCard = focalVisible ? formatStateCardSummary(focalVisible, activeDomainPack, 240) : null;

  const authorClearance = isAuthorObserver(observer, role);
  const visibleLinksAll = world.links.filter((l) => {
    if (l.isSecret && !authorClearance) return false;
    const srcCard = world.cards.get(l.sourceNuid);
    const tgtCard = world.cards.get(l.targetNuid);
    if (srcCard?.deleted || tgtCard?.deleted) return false;
    if (authorClearance) return true;
    return visibleNuidSet.has(l.sourceNuid) && visibleNuidSet.has(l.targetNuid);
  });

  const linkLimit = fullDump
    ? visibleLinksAll.length
    : clampInt(options?.linkLimit, 0, 1000, STATE_SUMMARY_LINK_CAP);
  const linksTruncated = !fullDump && visibleLinksAll.length > linkLimit;
  let selectedLinks = visibleLinksAll;
  if (linksTruncated) {
    const prioritized = [];
    const usedIds = new Set();
    for (const l of visibleLinksAll) {
      if (prioritized.length >= linkLimit) break;
      if (l.sourceNuid === focalNuid || l.targetNuid === focalNuid) {
        prioritized.push(l);
        usedIds.add(l.id);
      }
    }
    for (const l of visibleLinksAll) {
      if (prioritized.length >= linkLimit) break;
      if (usedIds.has(l.id)) continue;
      if (returnedCardSet.has(l.sourceNuid) && returnedCardSet.has(l.targetNuid)) {
        prioritized.push(l);
        usedIds.add(l.id);
      }
    }
    for (const l of visibleLinksAll) {
      if (prioritized.length >= linkLimit) break;
      if (usedIds.has(l.id)) continue;
      prioritized.push(l);
      usedIds.add(l.id);
    }
    selectedLinks = prioritized;
  }
  const links = selectedLinks.map((l) => ({ ...l }));

  const allProposals = state.engine.queries.proposals.list();
  const pendingProposals = allProposals.filter((p) => p.status === 'pending').length;
  const proposals =
    fullDump || allProposals.length <= STATE_SUMMARY_PROPOSAL_CAP
      ? allProposals
      : allProposals.slice(-STATE_SUMMARY_PROPOSAL_CAP);

  const tbdFrontierAll = state.engine.queries.tbd.frontier({ observer, role });
  const tbdFrontierTruncated = !fullDump && tbdFrontierAll.length > STATE_SUMMARY_TBD_CAP;
  const tbdFrontier = tbdFrontierTruncated ? tbdFrontierAll.slice(0, STATE_SUMMARY_TBD_CAP) : tbdFrontierAll;
  const changes = state.engine.queries.changes
    .list({ includeUndone: true })
    .slice(-25)
    .reverse()
    .map((c) => ({
      changeId: c.changeId,
      batchId: c.batchId,
      seq: c.seq,
      actor: c.actor,
      mode: c.mode,
      tick: c.tick,
      command: c.command,
      status: c.status,
      touchedKeys: c.touchedKeys.slice(0, 12),
      allocatedNuids:
        !fullDump && Array.isArray(c.allocatedNuids) && c.allocatedNuids.length > 25
          ? c.allocatedNuids.slice(0, 25)
          : c.allocatedNuids,
    }));

  const mem = process.memoryUsage();
  const heapUsedMB = Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10;
  const heapTotalMB = Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10;
  const rssMB = Math.round((mem.rss / (1024 * 1024)) * 10) / 10;

  const branches = state.lastSwarm
    ? state.lastSwarm.branches.map((b) => ({
      branchId: b.branchId,
      name: b.name,
      actor: b.actor,
      selectedDriveId: b.selectedDriveId,
      selectedGoalId: b.selectedGoalId,
      planSteps: b.planSteps,
      planCost: b.planCost,
      score: b.score,
      synthesisProse: b.synthesisProse,
      corticalActivation: b.corticalActivation,
      branchCanonHash: b.branchCanonHash,
      changes: b.changes.map((c) => ({
        changeId: c.changeId,
        batchId: c.batchId,
        fieldDiffs: c.fieldDiffs,
        cardDiffs: c.cardDiffs.map((cd) => ({ nuid: cd.nuid, existedBefore: cd.existedBefore, existedAfter: cd.existedAfter })),
      })),
    }))
    : [];

  let hiddenFieldKeysCount = 0;
  for (const card of world.cards.values()) {
    if (card.deleted || !card.fieldMeta) continue;
    for (const meta of Object.values(card.fieldMeta)) {
      if (meta?.visibility === 'hidden' || meta?.visibility === 'author-only') {
        hiddenFieldKeysCount += 1;
      }
    }
  }

  const activePaths = getActiveWorkspacePaths();
  const vaultStatus = {
    exists: fs.existsSync(activePaths.vaultPath),
    hydratedFromVault: personalVaultLoaded,
    path: path.relative(path.resolve(__dirname, '../..'), activePaths.vaultPath).replace(/\\/g, '/'),
    cards: Array.from(world.cards.values()).filter((c) => !c.deleted).length,
    links: world.links.length,
    yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
    refineryCount: countRefineryRecords(),
    semanticIndexedCards: semanticIndex.size,
  };
  const heapCapMB = Math.round(v8.getHeapStatistics().heap_size_limit / (1024 * 1024));
  const heapPct = heapCapMB > 0 ? Math.min(100, Math.round((heapUsedMB / heapCapMB) * 100)) : 0;
  const heapTier = heapPct >= 90 ? 'critical' : heapPct >= 80 ? 'warn' : 'safe';

  return {
    activeWorkspace: {
      id: activeWorkspaceId,
      name: activeWorkspaceManifest.name,
      subject: activeWorkspaceManifest.subject,
      templateId: activeWorkspaceManifest.templateId,
      lexiconMode: activeWorkspaceManifest.lexiconMode,
      domainPack: activeDomainPack,
    },
    scenario: {
      id: 'vault',
      label: activeWorkspaceManifest.name || 'Odin Personal Cognitive Vault',
      focalNuid,
      focalTitle: focalRaw?.title ?? 'Odin Core',
      secretField: '',
    },
    vaultStatus,
    worldSettings: {
      authoringMode: world.settings.authoringMode,
      shadowEnabled: world.settings.shadowEnabled,
      timeMode: world.settings.timeMode,
    },
    stage: state.stage,
    tick: world.tick,
    canonicalHash: state.engine.queries.canonicalHash(),
    runtimeHash: state.engine.queries.time.runtimeHash(),
    journalValid: journalVerification.valid,
    journalCount: journalVerification.count,
    journalTail: state.engine.journal
      .list('default', Math.max(0, journalVerification.count - 12))
      .slice(-12)
      .map((ev) => ({
        seq: ev.seq,
        type: ev.type,
        actor: ev.actor,
        tick: ev.tick,
        hash: ev.hash.slice(0, 12),
      })),
    observerView: {
      observer,
      role,
      allowed: ctx.allowed,
      secretVisible: authorClearance,
      hiddenFieldKeysCount,
      sealedNodeCount,
      focalFields: focalVisible?.fields ?? {},
      loreContextText:
        !fullDump && ctx.text.length > STATE_SUMMARY_RAW_TEXT_CAP
          ? ctx.text.slice(0, STATE_SUMMARY_RAW_TEXT_CAP)
          : ctx.text,
      loreContextTruncated: !fullDump && ctx.text.length > STATE_SUMMARY_RAW_TEXT_CAP,
    },
    stateMode: fullDump ? 'full' : 'summary',
    totalVisibleCards: visibleCardsRaw.length,
    cardsTruncated,
    totalVisibleLinks: visibleLinksAll.length,
    linksTruncated,
    totalTbdFrontier: tbdFrontierAll.length,
    tbdFrontierTruncated,
    rawTextTruncated: !fullDump && state.rawText.length > STATE_SUMMARY_RAW_TEXT_CAP,
    focalCard,
    rawText: fullDump ? state.rawText : state.rawText.slice(0, STATE_SUMMARY_RAW_TEXT_CAP),
    textacy: state.textacy
      ? {
        sentenceCount: state.textacy.sentenceCount,
        ingestion: state.textacy.ingestion ?? null,
        svoTriples: state.textacy.svoTriples ?? [],
        keyterms: (state.textacy.keyterms ?? []).slice(0, 8),
        entities: (state.textacy.entities ?? []).map((e) => ({ name: e.name, sig: e.sig, sigLabel: e.sigLabel, confidence: e.confidence })),
        loreScriptContext: state.textacy.loreScriptContext ?? '',
      }
      : null,
    compression: state.compression,
    sigDistribution,
    swarm: state.lastSwarm
      ? {
        mainCanonHashBefore: state.lastSwarm.mainCanonHashBefore,
        mainCanonHashAfter: state.lastSwarm.mainCanonHashAfter,
        winnerBranchId: state.lastSwarm.winner?.branchId ?? null,
        marginOverRunnerUp: state.lastSwarm.marginOverRunnerUp,
        recommendAutoCherryPick: state.lastSwarm.recommendAutoCherryPick,
        branches,
      }
      : null,
    lastCherryPick: state.lastCherryPick,
    lastFork: state.lastFork,
    mergedBatches: state.mergedBatches,
    lastSynthesis: state.lastSynthesis,
    cards,
    links,
    proposals,
    tbdFrontier,
    changes,
    yggdrasilHistory: state.yggdrasilHistory.slice(0, 20).map((h) =>
      fullDump
        ? h
        : {
          ...h,
          importedCount: Array.isArray(h?.importedNuids) ? h.importedNuids.length : (h?.importedCount ?? 0),
          importedNuids: Array.isArray(h?.importedNuids) ? h.importedNuids.slice(0, 25) : [],
        },
    ),
    lastYggdrasilPlan: state.lastYggdrasilPlan,
    lastSelfTest: state.lastSelfTest,
    trainingTrajectoryCount: state.trainingTrajectories.length,
    lastGraphWalk: state.lastGraphWalk,
    lastBenchmark: state.lastBenchmark,
    lastGraphWalkView: state.lastGraphWalkView,
    lastNornLearningRun: state.lastNornLearningRun,
    pipelineTrace: state.pipelineTrace.slice(0, 40),
    errorCounts: errorStore.counts(),
    recentErrors: errorStore.list().slice(0, 20),
    whispers: getActiveParsedWhispers().slice(0, 100),
    whisperRunner: getWhisperRunnerStatus(),
    mountedCartridges: state.mountedCartridges
      ? state.mountedCartridges.list().map((m) => ({
        id: m.id,
        name: m.name,
        license: m.license,
        credits: m.credits,
        versionTag: m.versionTag,
        subject: m.subject,
        mountedAt: m.mountedAt,
        cardCount: m.mountedCardNuids.length,
        linkCount: m.mountedLinkIds.length,
        aliasCount: m.mountedAliasNuids.length,
        overlapCount: m.overlapCount,
      }))
      : [],
    availableSigs: AVAILABLE_SIGS,
    cognitiveOrgans: (() => {
      const ySnap = state.ymirOrgan.getStateSnapshot();
      const yOverlay = state.ymirOrgan.getVersionedOverlay();
      const calSnap = state.ymirCalibrationTally.getSnapshot();
      const calDrive = state.ymirCalibrationTally.computeCalibrationGapDrive();
      const cortexTelemetry = state.situationalCortex.getTelemetry();
      return {
        ymir: {
          ...ySnap,
          overlayCounts: {
            pending: yOverlay.filter((e) => e.approvalState === 'pending').length,
            approved: yOverlay.filter((e) => e.approvalState === 'approved').length,
            dismissed: yOverlay.filter((e) => e.approvalState === 'dismissed').length,
          },
          lessonCount: state.ymirOrgan.getLessonDiary().length,
          thoughtCount: state.ymirOrgan.getThoughtLog().length,
          replayHash: state.ymirOrgan.computeReplayHash(),
          calibration: {
            totalSamples: calSnap.totalSamples,
            brierMilli: calSnap.brierMilli,
            eceMilli: calSnap.eceMilli,
            gapDriveMilli: calDrive.intensityMilli,
            traceReason: calDrive.traceReason,
            overconfidentTier: calDrive.overconfidentTier,
          },
        },
        cortex: {
          ...cortexTelemetry,
          auditDiskLines: activePaths.cortexAuditPath ? countNonEmptyLinesFast(activePaths.cortexAuditPath) : 0,
        },
        rsp: {
          stressMilli: state.heartbeat?.lastRspStressMilli ?? 0,
          dominantTag: state.heartbeat?.lastRspDominantTag ?? 'neutral',
          focalNuid: state.heartbeat?.lastFocalNuid ?? focalNuid,
        },
        promiseBook: {
          maxWantShareMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxWantShareMilli,
          proposalBudget: DEFAULT_IMMUTABLE_PROMISE_BOOK.proposalBudget,
          maxHabitStepMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxHabitStepMilli,
          fitCapMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.fitCapMilli,
          fitStepMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.fitStepMilli,
          hebbCeilingMilli: DEFAULT_IMMUTABLE_PROMISE_BOOK.hebbCeilingMilli,
          maxSprouts: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxSprouts,
          maxContexts: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxContexts,
          maxFitEntries: DEFAULT_IMMUTABLE_PROMISE_BOOK.maxFitEntries,
          forbidCanonDirectWrite: DEFAULT_IMMUTABLE_PROMISE_BOOK.forbidCanonDirectWrite,
          forbidWeightMilliMutation: DEFAULT_IMMUTABLE_PROMISE_BOOK.forbidWeightMilliMutation,
        },
        sleepImmuneGate: {
          quarantineModelArtifacts: true,
          separateSleepRevisions: true,
          domainPack: activeDomainPack,
          lexiconMode: activeWorkspaceManifest.lexiconMode ?? 'seeded-9pos',
        },
        appliedDirectives: state.ymirAppliedDirectives ?? [],
        effectiveDirectives: getEffectiveYmirDirectives(),
        habitOverlay: {
          conceptCount: state.conceptHabitOverlay?.getKeys?.().length ?? 0,
          snapshotHash: state.conceptHabitOverlay?.snapshotHash?.() ?? '00000000',
          logCount: state.conceptHabitOverlay?.getWeightChangeLog?.().length ?? 0,
        },
        extrapolation: state.extrapolationLedger?.getStats?.() ?? { open: 0, confirmed: 0, refuted: 0, total: 0 },
        episodicDecay: state.lastEpisodicDecayReport,
        runeDescent: state.lastRuneDescentReport,
        salienceAttention: unifyAttentionAndRspParameters({
          ambientEnergyMilli: Math.max(200, 650 - Math.trunc((state.heartbeat?.lastRspStressMilli ?? 0) / 4)),
          dropThresholdMilli: getEffectiveYmirDirectives().rumorTbdSinkMilli ?? 350,
          overlayDeltaMilli: 0,
        }),
        tagBehaviors: {
          count: DEFAULT_TAG_BEHAVIOR_REGISTRY.listTags().length,
          tags: DEFAULT_TAG_BEHAVIOR_REGISTRY.listTags(),
        },
      };
    })(),
    systemHealth: {
      heapUsedMB,
      heapTotalMB,
      rssMB,
      heapCapMB,
      heapPct,
      heapTier,
      uptimeSec: Math.round(process.uptime()),
      totalCards: visibleCardsRaw.length,
      totalLinks: visibleLinksAll.length,
      pendingProposals,
      tbdCount: tbdFrontierAll.length,
      activeWhispers: getActiveParsedWhispers().length,
      journalValid: journalVerification.valid,
      journalCount: journalVerification.count,
      yggdrasilSynsets: vaultStatus.yggdrasilSynsets,
      refineryCount: vaultStatus.refineryCount,
      heartbeat: getHeartbeatSnapshot(),
    },
  };
}

function buildCompactIngestState(observer = 'creator:odin', role = 'creator') {
  const world = state.engine.store.getWorld('default');
  const activeDomainPack = resolveActiveDomainPack();
  const journalVerification = getJournalVerificationCached();
  let visibleCardCount = 0;
  for (const card of world.cards.values()) {
    if (!card.deleted) visibleCardCount += 1;
  }
  const activePaths = getActiveWorkspacePaths();
  return {
    lightweight: true,
    activeWorkspace: {
      id: activeWorkspaceId,
      name: activeWorkspaceManifest.name,
      subject: activeWorkspaceManifest.subject,
      templateId: activeWorkspaceManifest.templateId,
      lexiconMode: activeWorkspaceManifest.lexiconMode,
      domainPack: activeDomainPack,
    },
    vaultStatus: {
      exists: fs.existsSync(activePaths.vaultPath),
      hydratedFromVault: personalVaultLoaded,
      path: path.relative(path.resolve(__dirname, '../..'), activePaths.vaultPath).replace(/\\/g, '/'),
      cards: visibleCardCount,
      links: world.links.length,
      yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
      refineryCount: countRefineryRecords(),
      semanticIndexedCards: semanticIndex.size,
    },
    stage: state.stage,
    observer,
    role,
    tick: world.tick,
    canonicalHash: state.engine.queries.canonicalHash(),
    journalValid: journalVerification.valid,
    journalCount: journalVerification.count,
    compression: state.compression,
    textacy: state.textacy,
    systemHealth: {
      totalCards: visibleCardCount,
      totalLinks: world.links.length,
      journalValid: journalVerification.valid,
      journalCount: journalVerification.count,
      yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
      refineryCount: countRefineryRecords(),
      activeWhispers: getActiveParsedWhispers().length,
      heartbeat: getHeartbeatSnapshot(),
    },
  };
}

function buildKnowledgeMapPayload({
  observer = 'creator:odin',
  role = 'creator',
  scope = 'unified',
  includeWhispers = true,
  includeMeronyms = true,
  includeSynonyms = false,
  maxNodes = 0,
  expandCluster = '',
  clusterLimit = 250,
} = {}) {
  const world = state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const cleanScope = ['unified', 'vault', 'lexicon'].includes(scope) ? scope : 'unified';
  const cleanMaxNodes = Math.max(0, Math.min(20000, Math.floor(Number(maxNodes) || 0)));
  const cleanExpandCluster = String(expandCluster || '').trim();
  const cleanClusterLimit = Math.max(20, Math.min(600, Math.floor(Number(clusterLimit) || 250)));
  const kmCacheKey = [
    activeWorkspaceId,
    sessionEpoch,
    cleanScope,
    observer,
    role,
    includeWhispers ? 1 : 0,
    includeMeronyms ? 1 : 0,
    includeSynonyms ? 1 : 0,
    cleanMaxNodes,
    cleanExpandCluster,
    cleanClusterLimit,
    world.tick,
    state.engine.queries.canonicalHash(),
    lexicon.size,
    world.whispers.size,
    state.stagedSynthesisProposals.size,
    state.passiveSynthesisMode ?? 'manual',
    resolveActiveDomainPack(),
  ].join('|');
  if (cachedKnowledgeMap.key === kmCacheKey && cachedKnowledgeMap.payload) {
    return {
      ...cachedKnowledgeMap.payload,
      lmMutex: getLoopbackLmMutexStatus(),
    };
  }
  const activeDomainPack = resolveActiveDomainPack();
  const authorClearance = isAuthorObserver(observer, role);
  const shadowEnabled = Boolean(world.settings.shadowEnabled);

  const visibleCards = state.engine.queries.card.list({ observer, role });
  const visibleNuidSet = new Set(visibleCards.map((c) => c.nuid));
  const synsets = lexicon.listSynsets();
  const synsetById = new Map(synsets.map((s) => [s.id, s]));
  const synsetByConceptNuid = new Map();
  for (const s of synsets) {
    synsetByConceptNuid.set(formatConceptId(s.lemma, 1).toLowerCase(), s);
  }

  const nodeMap = new Map();
  const synsetIdToNodeId = new Map();

  const sigMetaFor = (rawSig, cardFields = null) => {
    const sig = String(rawSig || 'CPT').trim().toUpperCase();
    const info = ALL_RECOGNIZED_SIGILS[sig];
    const resolvedPack = cardFields?.domain_pack === 'science' || cardFields?.domain_pack === 'world'
      ? cardFields.domain_pack
      : activeDomainPack;
    const category = cardFields?.domain_category
      || (resolvedPack === 'science'
        ? getCategoryForSig(sig, { domainPack: 'science' })
        : (info?.category ?? 'General Purpose'));
    return {
      sig,
      sigLabel: info?.label ?? sig,
      category,
    };
  };

  const computeCardCompleteness = (card) => {
    const sig = String(card.sig || 'CPT').trim().toUpperCase();
    const tpl =
      (card.templateId ? getTemplateById(card.templateId) : undefined) ?? getDefaultTemplateForSig(sig);
    if (!tpl) return { templateId: null, populatedFields: Object.keys(card.fields ?? {}).length, totalTemplateFields: 0, completenessPct: 0 };
    const fields = listTemplateFields(tpl.id, { includeShadow: shadowEnabled });
    if (fields.length === 0) return { templateId: tpl.id, populatedFields: Object.keys(card.fields ?? {}).length, totalTemplateFields: 0, completenessPct: 100 };
    const populatedPaths = new Set();
    for (const [k, v] of Object.entries(card.fields ?? {})) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string') {
        const trimmed = v.trim();
        if (!trimmed || /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]\.?$/i.test(trimmed)) continue;
      } else if (typeof v === 'object' && !Array.isArray(v) && v.kind === 'tbd') {
        continue;
      }
      const res = resolveTemplateField(tpl.id, k);
      if (res) populatedPaths.add(res.path);
    }
    const populatedCount = populatedPaths.size;
    return {
      templateId: tpl.id,
      populatedFields: populatedCount,
      totalTemplateFields: fields.length,
      completenessPct: Math.min(100, Math.round((populatedCount / fields.length) * 100)),
    };
  };

  const isStubSynset = (s) => {
    const g = String(s.gloss ?? '').trim();
    return (
      s.status === 'tbd' ||
      s.id.endsWith('.part') ||
      (s.tags ?? []).includes('auto-hypernym') ||
      /^Component\/phase of\b/i.test(g) ||
      /^Taxonomic category containing\b/i.test(g)
    );
  };

  const sourceBoxByNuid = new Map();
  const sourceBoxByDocKey = new Map();
  for (const card of visibleCards) {
    if (card.tags?.includes('source-box') || card.fields?.odin_container_kind === 'source_box') {
      sourceBoxByNuid.set(card.nuid, card);
      const docKey = String(card.fields?.source_doc ?? card.title ?? '').trim().toLowerCase();
      if (docKey) sourceBoxByDocKey.set(docKey, card);
    }
  }

  if (cleanScope === 'unified' || cleanScope === 'vault') {
    let cardOrder = 0;
    for (const card of visibleCards) {
      cardOrder += 1;
      const linkedSynId =
        typeof card.fields?.cpt_synset_id === 'string' && card.fields.cpt_synset_id.trim()
          ? card.fields.cpt_synset_id.trim().toLowerCase()
          : undefined;
      const linkedSyn =
        cleanScope === 'unified'
          ? (linkedSynId ? synsetById.get(linkedSynId) : undefined) ?? synsetByConceptNuid.get(card.nuid.toLowerCase())
          : undefined;
      const sigInfo = sigMetaFor(card.sig, card.fields);
      const comp = computeCardCompleteness(card);
      const kind = linkedSyn ? 'hybrid' : 'card';
      if (linkedSyn) {
        synsetIdToNodeId.set(linkedSyn.id, card.nuid);
      }
      const isSourceBox = sourceBoxByNuid.has(card.nuid);
      const parentBox = card.parentPlaceNuid ? sourceBoxByNuid.get(card.parentPlaceNuid) : undefined;
      const docBox = !parentBox && card.fields?.source_doc
        ? sourceBoxByDocKey.get(String(card.fields.source_doc).trim().toLowerCase())
        : undefined;
      const resolvedBox = isSourceBox ? card : (parentBox ?? docBox ?? null);
      nodeMap.set(card.nuid, {
        id: card.nuid,
        nuid: card.nuid,
        synsetId: linkedSyn?.id ?? null,
        label: card.title,
        kind,
        sig: sigInfo.sig,
        sigLabel: sigInfo.sigLabel,
        category: sigInfo.category,
        pos: linkedSyn?.pos ?? null,
        boundaryState: card.boundary?.state ?? 'open',
        clearance: card.boundary?.clearance ?? 'public',
        summary: String(card.content || linkedSyn?.gloss || '').replace(/\s+/g, ' ').trim().slice(0, 220),
        tags: [...(card.tags ?? [])],
        templateId: comp.templateId,
        populatedFields: comp.populatedFields,
        totalTemplateFields: comp.totalTemplateFields,
        completenessPct: comp.completenessPct,
        isStub: linkedSyn ? isStubSynset(linkedSyn) : false,
        isProvisional: isProvisionalCoinedCard(card),
        provisionalScore: isProvisionalCoinedCard(card) ? Math.max(1, Math.trunc(Number(card.fields?.provisional_score ?? 1))) : 0,
        hasTbd: cardHasTbd(card),
        hypernymId: linkedSyn?.hypernymId ?? null,
        meronymCount: linkedSyn?.meronymPartIds?.length ?? 0,
        parentPlaceNuid: card.parentPlaceNuid ?? null,
        isSourceBox,
        sourceBoxNuid: resolvedBox?.nuid ?? null,
        sourceBoxLabel: resolvedBox?.title ?? null,
        whisperCount: 0,
        whisperSummaries: [],
        degree: 0,
        createdOrder: cardOrder,
      });
    }
  }

  if (cleanScope === 'unified' || cleanScope === 'lexicon') {
    for (const syn of synsets) {
      if (synsetIdToNodeId.has(syn.id)) continue;
      const sigInfo = sigMetaFor(syn.sig);
      const stub = isStubSynset(syn);
      const hasMero = (syn.meronymPartIds?.length ?? 0) > 0;
      const compPct = stub ? 25 : hasMero || syn.hypernymId === null ? 100 : 75;
      synsetIdToNodeId.set(syn.id, syn.id);
      nodeMap.set(syn.id, {
        id: syn.id,
        nuid: null,
        synsetId: syn.id,
        label: syn.lemma.replace(/_/g, ' '),
        kind: 'synset',
        sig: sigInfo.sig,
        sigLabel: sigInfo.sigLabel,
        category: sigInfo.category,
        pos: syn.pos,
        boundaryState: 'abstract',
        clearance: 'public',
        summary: String(syn.gloss ?? '').slice(0, 220),
        tags: [...(syn.tags ?? [])],
        templateId: 'yggdrasil-lexical-node',
        populatedFields: stub ? 2 : hasMero ? 5 : 4,
        totalTemplateFields: 5,
        completenessPct: compPct,
        isStub: stub,
        hasTbd: stub,
        hypernymId: syn.hypernymId ?? null,
        meronymCount: syn.meronymPartIds?.length ?? 0,
        whisperCount: 0,
        whisperSummaries: [],
        degree: 0,
      });
    }
  }

  const edges = [];
  const edgeSeen = new Set();
  const pushEdge = (edge) => {
    if (!edge.source || !edge.target || edge.source === edge.target) return;
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) return;
    const key = `${edge.source}::${edge.target}::${edge.relation}::${edge.kind}`;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    edges.push({
      id: edge.id ?? `km-${edges.length + 1}`,
      source: edge.source,
      target: edge.target,
      kind: edge.kind,
      axis: edge.axis || 'associative',
      direction: edge.direction || 'forward',
      relation: edge.relation || 'relates_to',
      isSecret: Boolean(edge.isSecret),
    });
  };

  if (cleanScope === 'unified' || cleanScope === 'vault') {
    for (const l of world.links) {
      if (l.isSecret && !authorClearance) continue;
      const srcCard = world.cards.get(l.sourceNuid);
      const tgtCard = world.cards.get(l.targetNuid);
      if (srcCard?.deleted || tgtCard?.deleted) continue;
      if (!authorClearance && (!visibleNuidSet.has(l.sourceNuid) || !visibleNuidSet.has(l.targetNuid))) continue;
      pushEdge({
        id: l.id,
        source: l.sourceNuid,
        target: l.targetNuid,
        kind: 'vault_link',
        axis: l.axis ?? 'associative',
        direction: l.direction ?? (l.isBidirectional ? 'bidirectional' : 'forward'),
        relation: l.relationshipType || 'relates_to',
        isSecret: Boolean(l.isSecret),
      });
    }
  }

  if (cleanScope === 'unified' || cleanScope === 'lexicon') {
    for (const syn of synsets) {
      const srcId = synsetIdToNodeId.get(syn.id) ?? syn.id;
      if (syn.hypernymId) {
        const tgtId = synsetIdToNodeId.get(syn.hypernymId) ?? syn.hypernymId;
        pushEdge({
          source: srcId,
          target: tgtId,
          kind: 'hypernym',
          axis: 'taxonomic',
          direction: 'forward',
          relation: 'is_a',
        });
      }
      if (includeMeronyms) {
        for (const partId of syn.meronymPartIds ?? []) {
          const tgtId = synsetIdToNodeId.get(partId) ?? partId;
          pushEdge({
            source: srcId,
            target: tgtId,
            kind: 'meronym',
            axis: 'compositional',
            direction: 'forward',
            relation: 'has_part',
          });
        }
      }
      if (includeSynonyms) {
        for (const synWord of syn.synonyms ?? []) {
          const hit = lexicon.lookupSynsetsForWord(synWord, syn.pos)[0];
          if (hit && hit.id !== syn.id && syn.id < hit.id) {
            const tgtId = synsetIdToNodeId.get(hit.id) ?? hit.id;
            pushEdge({
              source: srcId,
              target: tgtId,
              kind: 'synonym',
              axis: 'associative',
              direction: 'bidirectional',
              relation: 'synonym_of',
            });
          }
        }
      }
    }
  }

  if (includeWhispers) {
    const activeWhispers = getActiveParsedWhispers();
    const frontierCandidates = [];
    for (const w of activeWhispers) {
      if (w.targetNuid && !visibleNuidSet.has(w.targetNuid) && !authorClearance) {
        continue;
      }
      let attachedNode = null;
      if (w.targetNuid && nodeMap.has(w.targetNuid)) {
        attachedNode = nodeMap.get(w.targetNuid);
      } else if (w.synsetId) {
        const mappedId = synsetIdToNodeId.get(w.synsetId) ?? w.synsetId;
        if (nodeMap.has(mappedId)) attachedNode = nodeMap.get(mappedId);
      }

      if (attachedNode && (w.kind === 'missing_sig_field' || w.kind === 'tbd_field' || w.kind === 'synset_enrichment')) {
        attachedNode.whisperCount += 1;
        if (attachedNode.whisperSummaries.length < 5) {
          attachedNode.whisperSummaries.push({
            id: w.id,
            kind: w.kind,
            field: w.fieldLabel || w.field,
            question: w.question,
            staged: Boolean(w.stagedProposal),
          });
        }
      } else if (w.kind === 'unlinked_mention' || w.kind === 'lexical_gap') {
        frontierCandidates.push(w);
      }
    }

    frontierCandidates.sort((a, b) => {
      const scoreA = (a.kind === 'unlinked_mention' ? 1000 : 0) + (a.frequency || 0);
      const scoreB = (b.kind === 'unlinked_mention' ? 1000 : 0) + (b.frequency || 0);
      return scoreB - scoreA;
    });

    const lemmaToNodeId = new Map();
    for (const syn of synsets) {
      if (!lemmaToNodeId.has(syn.lemma.toLowerCase())) {
        lemmaToNodeId.set(syn.lemma.toLowerCase(), synsetIdToNodeId.get(syn.id) ?? syn.id);
      }
    }

    for (const fw of frontierCandidates.slice(0, 24)) {
      const fSigInfo = sigMetaFor(fw.linksTo?.[0] || 'CPT');
      const fId = fw.id;
      if (nodeMap.has(fId)) continue;
      const label = fw.targetRef || fw.term || fw.id;
      nodeMap.set(fId, {
        id: fId,
        nuid: null,
        synsetId: null,
        whisperId: fw.id,
        whisperKind: fw.kind,
        label,
        kind: 'frontier',
        sig: fSigInfo.sig,
        sigLabel: fSigInfo.sigLabel,
        category: fSigInfo.category,
        pos: null,
        boundaryState: 'open',
        clearance: 'public',
        summary: fw.question || fw.contextProse || 'Epistemic frontier gap awaiting exploration',
        tags: [fw.kind, fw.source || 'whisper'].filter(Boolean),
        templateId: null,
        populatedFields: 0,
        totalTemplateFields: 0,
        completenessPct: 0,
        isStub: true,
        hasTbd: true,
        frequency: fw.frequency || 0,
        hypernymId: null,
        meronymCount: 0,
        whisperCount: 1,
        whisperSummaries: [
          {
            id: fw.id,
            kind: fw.kind,
            field: fw.term || fw.targetRef,
            question: fw.question,
            staged: Boolean(fw.stagedProposal),
          },
        ],
        degree: 0,
      });

      if (fw.targetNuid && nodeMap.has(fw.targetNuid)) {
        pushEdge({
          source: fw.targetNuid,
          target: fId,
          kind: 'whisper_link',
          axis: 'scope',
          direction: 'forward',
          relation: fw.kind === 'unlinked_mention' ? 'mentions_missing' : 'lexical_gap',
        });
      } else {
        const ctxMatch = /^(?:Seed|Card)\s+"([^"]+)"/i.exec(fw.contextProse || '');
        const candidateSeedId = ctxMatch?.[1] ? lemmaToNodeId.get(ctxMatch[1].trim().toLowerCase()) : null;
        const anchorId =
          (candidateSeedId && nodeMap.has(candidateSeedId) ? candidateSeedId : null) ??
          (synsetIdToNodeId.has('entity.n.01') && nodeMap.has(synsetIdToNodeId.get('entity.n.01'))
            ? synsetIdToNodeId.get('entity.n.01')
            : visibleCards[0]?.nuid && nodeMap.has(visibleCards[0].nuid)
              ? visibleCards[0].nuid
              : null);
        if (anchorId) {
          pushEdge({
            source: anchorId,
            target: fId,
            kind: 'whisper_link',
            axis: 'scope',
            direction: 'forward',
            relation: fw.frequency ? `gap_x${fw.frequency}` : 'epistemic_gap',
          });
        }
      }
    }
  }

  for (const e of edges) {
    const s = nodeMap.get(e.source);
    const t = nodeMap.get(e.target);
    if (s) s.degree += 1;
    if (t) t.degree += 1;
  }

  let workingNodes = Array.from(nodeMap.values());
  let workingEdges = edges;

  // 1. Precompute cycle-safe, hierarchical, leaf-paginated Taxonomy Tree for Yggdrasil Sunburst lens
  const paginateTreeChildren = (rawChildren, groupPrefix, maxDirect = 20, maxPerBucket = 16) => {
    if (!Array.isArray(rawChildren) || rawChildren.length <= maxDirect) {
      return rawChildren ?? [];
    }
    const ranked = rawChildren
      .slice()
      .sort(
        (a, b) =>
          (b.leafWeight - a.leafWeight) ||
          ((b.whisperCount || 0) - (a.whisperCount || 0)) ||
          a.label.localeCompare(b.label),
      );
    const keepDirect = Math.min(14, maxDirect);
    const direct = ranked.slice(0, keepDirect);
    const rest = ranked.slice(keepDirect).sort((a, b) => a.label.localeCompare(b.label));

    const bucketCount = Math.min(6, Math.max(2, Math.ceil(rest.length / maxPerBucket)));
    const chunkSize = Math.ceil(rest.length / bucketCount);
    const buckets = [];
    for (let bi = 0; bi < rest.length; bi += chunkSize) {
      const slice = rest.slice(bi, bi + chunkSize);
      if (slice.length === 0) continue;
      const firstCh = (slice[0].label || '#').slice(0, 2).toUpperCase();
      const lastCh = (slice[slice.length - 1].label || '#').slice(0, 2).toUpperCase();
      const rangeLabel = firstCh === lastCh ? `${firstCh} (${slice.length})` : `${firstCh}–${lastCh} (${slice.length})`;
      const nestedChildren =
        slice.length > maxDirect
          ? paginateTreeChildren(slice, `${groupPrefix}:b${buckets.length}`, maxDirect, maxPerBucket)
          : slice;
      buckets.push({
        id: `${groupPrefix}:b${buckets.length}`,
        nodeId: null,
        label: rangeLabel,
        sig: slice[0].sig || 'CPT',
        category: slice[0].category || 'General Purpose',
        pos: null,
        kind: 'group',
        isStub: false,
        whisperCount: slice.reduce((acc, item) => acc + (item.whisperCount || 0), 0),
        completenessPct: Math.round(
          slice.reduce((acc, item) => acc + (item.completenessPct ?? 100), 0) / Math.max(1, slice.length),
        ),
        meronymCount: 0,
        leafWeight: slice.reduce((acc, item) => acc + Math.max(1, item.leafWeight || 1), 0),
        children: nestedChildren,
      });
    }
    return [...direct, ...buckets];
  };

  const SWARM_STOPWORDS = new Set([
    'with', 'that', 'this', 'from', 'into', 'each', 'have', 'also', 'they', 'their', 'them',
    'which', 'when', 'where', 'what', 'your', 'more', 'than', 'some', 'such', 'only', 'very',
    'most', 'between', 'during', 'through', 'about', 'after', 'before', 'under', 'over',
    'other', 'these', 'those', 'there', 'here', 'many', 'much', 'used', 'using', 'uses',
    'form', 'forms', 'part', 'parts', 'type', 'types', 'describe', 'identify', 'explain',
    'structure', 'structures', 'system', 'systems', 'process', 'processes', 'function',
    'functions', 'include', 'includes', 'including', 'involve', 'involves', 'component',
    'components', 'element', 'elements', 'factor', 'factors', 'level', 'levels', 'rate',
    'rates', 'body', 'bodies', 'area', 'areas', 'region', 'regions', 'surface', 'present',
    'presence', 'common', 'normal', 'general', 'specific', 'primary', 'major', 'small',
    'large', 'high', 'low', 'long', 'short', 'different', 'similar', 'several', 'various',
    'following', 'another', 'single', 'multiple', 'double', 'main', 'basic', 'key', 'well',
    'first', 'second', 'third', 'four', 'five', 'within', 'without', 'both', 'because',
    'however', 'while', 'usually', 'called', 'known', 'associated', 'related', 'general_purpose',
  ]);

  const assignClustersFastByCategory = (allNodes, allEdges) => {
    const groups = new Map();
    for (const n of allNodes) {
      let swId = 'swarm:cat:general';
      let label = n.category || 'General Purpose';
      let kind = 'category';
      let sourceBoxNuid = null;
      if (n.id === ROOT_ANCHOR_NUID || (n.kind === 'synset' && !n.hypernymId)) {
        swId = 'swarm:core';
        label = 'Core Anchors';
        kind = 'core';
      } else if (n.sourceBoxNuid && sourceBoxByNuid.has(n.sourceBoxNuid)) {
        sourceBoxNuid = n.sourceBoxNuid;
        swId = `swarm:box:${sourceBoxNuid}`;
        label = `Box: ${n.sourceBoxLabel || sourceBoxByNuid.get(sourceBoxNuid)?.title || sourceBoxNuid}`;
        kind = 'source_box';
      } else {
        const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'general';
        swId = `swarm:cat:${slug}`;
      }
      let grp = groups.get(swId);
      if (!grp) {
        grp = { id: swId, label, kind, sourceBoxNuid, members: [] };
        groups.set(swId, grp);
      }
      grp.members.push(n);
    }
    const list = Array.from(groups.values()).sort((a, b) => {
      if (a.id === 'swarm:core') return -1;
      if (b.id === 'swarm:core') return 1;
      if (a.kind === 'source_box' && b.kind !== 'source_box') return -1;
      if (b.kind === 'source_box' && a.kind !== 'source_box') return 1;
      return b.members.length - a.members.length || a.label.localeCompare(b.label);
    });
    const goldenAngle = 2.399963229728653;
    const layoutClusters = [];
    let nonCoreIdx = 0;
    for (const grp of list) {
      const isCore = grp.id === 'swarm:core';
      const anchorX = isCore ? 0 : Math.cos(nonCoreIdx * goldenAngle) * (320 + Math.sqrt(nonCoreIdx + 1) * 260);
      const anchorY = isCore ? 0 : Math.sin(nonCoreIdx * goldenAngle) * (320 + Math.sqrt(nonCoreIdx + 1) * 260);
      if (!isCore) nonCoreIdx += 1;
      const wellRadius = isCore
        ? Math.max(96, Math.min(220, 60 + Math.sqrt(grp.members.length) * 14))
        : Math.max(70, Math.min(265, 42 + Math.sqrt(grp.members.length) * 13));
      let hubNode = grp.members[0];
      let connectedCount = 0;
      let orphanCountForCluster = 0;
      let whisperCount = 0;
      const sigCounts = new Map();
      const catCounts = new Map();
      for (const m of grp.members) {
        sigCounts.set(m.sig, (sigCounts.get(m.sig) ?? 0) + 1);
        catCounts.set(m.category, (catCounts.get(m.category) ?? 0) + 1);
        if ((m.degree || 0) > 0) connectedCount += 1;
        else orphanCountForCluster += 1;
        whisperCount += m.whisperCount || 0;
        if (grp.sourceBoxNuid && m.id === grp.sourceBoxNuid) {
          hubNode = m;
        } else if ((!grp.sourceBoxNuid || hubNode.id !== grp.sourceBoxNuid) && (m.degree || 0) > (hubNode.degree || 0)) {
          hubNode = m;
        }
      }
      let dominantCategory = 'General Purpose';
      let bestCat = -1;
      for (const [cat, cnt] of catCounts.entries()) {
        if (cnt > bestCat) { bestCat = cnt; dominantCategory = cat; }
      }
      let dominantSig = 'CPT';
      let bestSig = -1;
      for (const [sig, cnt] of sigCounts.entries()) {
        if (cnt > bestSig) { bestSig = cnt; dominantSig = sig; }
      }
      for (const m of grp.members) {
        m.swarmId = grp.id;
        m.swarmLabel = grp.label;
        m.anchorX = Math.round(anchorX * 10) / 10;
        m.anchorY = Math.round(anchorY * 10) / 10;
        m.wellRadius = Math.round(wellRadius);
        m.swarmRole = isCore ? 'anchor' : m.id === hubNode.id ? 'hub' : (m.degree || 0) === 0 && (m.hasTbd || m.isStub) ? 'fringe' : 'member';
      }
      layoutClusters.push({
        id: grp.id,
        label: grp.label,
        kind: grp.kind,
        ...(grp.sourceBoxNuid ? { sourceBoxNuid: grp.sourceBoxNuid } : {}),
        dominantSig,
        dominantCategory,
        anchorX: Math.round(anchorX * 10) / 10,
        anchorY: Math.round(anchorY * 10) / 10,
        wellRadius: Math.round(wellRadius),
        memberCount: grp.members.length,
        connectedCount,
        orphanCount: orphanCountForCluster,
        whisperCount,
        hubNodeId: hubNode?.id ?? null,
        hubLabel: hubNode?.label ?? grp.label,
      });
    }
    const bridgeMap = new Map();
    for (const e of allEdges) {
      const sSw = nodeMap.get(e.source)?.swarmId;
      const tSw = nodeMap.get(e.target)?.swarmId;
      if (!sSw || !tSw || sSw === tSw) continue;
      const [a, b] = sSw <= tSw ? [sSw, tSw] : [tSw, sSw];
      const key = `${a}::${b}`;
      let rec = bridgeMap.get(key);
      if (!rec) {
        rec = { sourceSwarmId: a, targetSwarmId: b, weight: 0, axisCounts: {}, sampleRelations: [] };
        bridgeMap.set(key, rec);
      }
      rec.weight += 1;
      rec.axisCounts[e.axis] = (rec.axisCounts[e.axis] ?? 0) + 1;
      if (rec.sampleRelations.length < 3 && !rec.sampleRelations.includes(e.relation)) rec.sampleRelations.push(e.relation);
    }
    const swarmBridges = Array.from(bridgeMap.values()).map((b) => {
      let dominantAxis = 'associative';
      let best = -1;
      for (const [ax, cnt] of Object.entries(b.axisCounts)) {
        if (cnt > best) { best = cnt; dominantAxis = ax; }
      }
      return { sourceSwarmId: b.sourceSwarmId, targetSwarmId: b.targetSwarmId, weight: b.weight, axis: dominantAxis, sampleRelations: b.sampleRelations };
    }).sort((a, b) => b.weight - a.weight).slice(0, 80);
    let orphanCount = 0;
    for (const n of allNodes) {
      if ((n.degree || 0) === 0) orphanCount += 1;
    }
    return { swarmClusters: layoutClusters, swarmBridges, orphanCount };
  };

  const computeSwarmClusters = (allNodes, allEdges) => {
    if (allNodes.length > 1500) {
      return assignClustersFastByCategory(allNodes, allEdges);
    }
    const extractTokens = (rawText, limit) => {
      const out = [];
      const matches = String(rawText || '').toLowerCase().match(/[a-z][a-z0-9_-]{3,}/g);
      if (!matches) return out;
      for (const tok of matches) {
        if (SWARM_STOPWORDS.has(tok) || /^\d+$/.test(tok)) continue;
        if (!out.includes(tok)) {
          out.push(tok);
          if (out.length >= limit) break;
        }
      }
      return out;
    };

    const nodeTokens = new Map();
    const df = new Map();
    for (const n of allNodes) {
      const titleToks = extractTokens(n.label, 4);
      const sumToks = extractTokens(n.summary, 6);
      nodeTokens.set(n.id, { titleToks, sumToks });
      const seen = new Set([...titleToks, ...sumToks]);
      for (const tok of seen) {
        df.set(tok, (df.get(tok) ?? 0) + 1);
      }
    }

    const normalizeTopicToken = (tok) => {
      if (
        tok.length >= 5 &&
        tok.endsWith('s') &&
        !tok.endsWith('ss') &&
        !tok.endsWith('us') &&
        !tok.endsWith('is')
      ) {
        const sing = tok.slice(0, -1);
        if (df.has(sing)) return sing;
      }
      return tok;
    };

    const foldedDf = new Map();
    for (const [tok, count] of df.entries()) {
      const norm = normalizeTopicToken(tok);
      foldedDf.set(norm, (foldedDf.get(norm) ?? 0) + count);
    }

    const minDf = Math.min(4, Math.max(2, Math.floor(allNodes.length / 25)));
    const maxDf = Math.max(40, Math.floor(allNodes.length * 0.22));
    const candidateTopics = Array.from(foldedDf.entries())
      .filter(([, cnt]) => cnt >= minDf && cnt <= maxDf)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 32)
      .map(([tok]) => tok);
    const topicSet = new Set(candidateTopics);

    const assignedSwarm = new Map();
    const assignedRole = new Map();
    const unassigned = [];

    for (const n of allNodes) {
      if (n.id === ROOT_ANCHOR_NUID || (n.kind === 'synset' && !n.hypernymId)) {
        assignedSwarm.set(n.id, 'swarm:core');
        assignedRole.set(n.id, 'anchor');
        continue;
      }
      if (n.sourceBoxNuid && sourceBoxByNuid.has(n.sourceBoxNuid)) {
        assignedSwarm.set(n.id, `swarm:box:${n.sourceBoxNuid}`);
        if (n.id === n.sourceBoxNuid) assignedRole.set(n.id, 'hub');
        continue;
      }
      const { titleToks, sumToks } = nodeTokens.get(n.id) ?? { titleToks: [], sumToks: [] };
      const scoreByTopic = new Map();
      for (const t of titleToks) {
        const norm = normalizeTopicToken(t);
        if (topicSet.has(norm)) scoreByTopic.set(norm, (scoreByTopic.get(norm) ?? 0) + 3);
      }
      for (const t of sumToks) {
        const norm = normalizeTopicToken(t);
        if (topicSet.has(norm)) scoreByTopic.set(norm, (scoreByTopic.get(norm) ?? 0) + 1);
      }

      let bestTopic = null;
      let bestScore = -1;
      let bestDf = Infinity;
      for (const [topic, sc] of scoreByTopic.entries()) {
        const tDf = foldedDf.get(topic) ?? Infinity;
        if (
          sc > bestScore ||
          (sc === bestScore && tDf < bestDf) ||
          (sc === bestScore && tDf === bestDf && bestTopic !== null && topic.localeCompare(bestTopic) < 0)
        ) {
          bestTopic = topic;
          bestScore = sc;
          bestDf = tDf;
        }
      }

      if (bestTopic) {
        assignedSwarm.set(n.id, `swarm:topic:${bestTopic}`);
      } else {
        unassigned.push(n);
      }
    }

    if (unassigned.length > 0 && allEdges.length > 0) {
      const adjSwarms = new Map();
      for (const e of allEdges) {
        const sSwarm = assignedSwarm.get(e.source);
        const tSwarm = assignedSwarm.get(e.target);
        if (sSwarm && sSwarm.startsWith('swarm:topic:')) {
          let list = adjSwarms.get(e.target);
          if (!list) { list = []; adjSwarms.set(e.target, list); }
          list.push(sSwarm);
        }
        if (tSwarm && tSwarm.startsWith('swarm:topic:')) {
          let list = adjSwarms.get(e.source);
          if (!list) { list = []; adjSwarms.set(e.source, list); }
          list.push(tSwarm);
        }
      }
      for (const n of unassigned) {
        const votes = adjSwarms.get(n.id);
        if (votes && votes.length > 0) {
          const counts = new Map();
          for (const sw of votes) counts.set(sw, (counts.get(sw) ?? 0) + 1);
          let win = votes[0];
          let winCount = 0;
          for (const [sw, cnt] of counts.entries()) {
            if (cnt > winCount || (cnt === winCount && sw.localeCompare(win) < 0)) {
              win = sw;
              winCount = cnt;
            }
          }
          assignedSwarm.set(n.id, win);
        } else {
          assignedSwarm.set(n.id, `swarm:sig:${n.sig || 'CPT'}`);
        }
      }
    } else {
      for (const n of unassigned) {
        assignedSwarm.set(n.id, `swarm:sig:${n.sig || 'CPT'}`);
      }
    }

    const groups = new Map();
    for (const n of allNodes) {
      const swId = assignedSwarm.get(n.id) || `swarm:sig:${n.sig || 'CPT'}`;
      let members = groups.get(swId);
      if (!members) { members = []; groups.set(swId, members); }
      members.push(n);
    }

    const boxGroups = [];
    const topicGroups = [];
    const fallbackGroups = [];
    let coreGroup = null;
    for (const [swId, members] of groups.entries()) {
      if (swId === 'swarm:core') coreGroup = { id: swId, members };
      else if (swId.startsWith('swarm:box:')) boxGroups.push({ id: swId, members });
      else if (swId.startsWith('swarm:topic:')) topicGroups.push({ id: swId, members });
      else fallbackGroups.push({ id: swId, members });
    }
    boxGroups.sort((a, b) => b.members.length - a.members.length || a.id.localeCompare(b.id));
    topicGroups.sort((a, b) => b.members.length - a.members.length || a.id.localeCompare(b.id));
    fallbackGroups.sort((a, b) => b.members.length - a.members.length || a.id.localeCompare(b.id));

    const layoutClusters = [];
    const pushCluster = (swId, members, anchorX, anchorY) => {
      const isSourceBoxCluster = swId.startsWith('swarm:box:');
      const wellRadius =
        swId === 'swarm:core'
          ? Math.max(96, Math.min(220, 60 + Math.sqrt(members.length) * 14))
          : isSourceBoxCluster
            ? Math.max(105, Math.min(290, 56 + Math.sqrt(members.length) * 14))
            : Math.max(70, Math.min(265, 42 + Math.sqrt(members.length) * 13));

      let label = 'Core Anchors';
      let sourceBoxNuid = null;
      if (isSourceBoxCluster) {
        sourceBoxNuid = swId.slice('swarm:box:'.length);
        const boxCard = sourceBoxByNuid.get(sourceBoxNuid);
        label = `Box: ${boxCard?.title || members[0]?.sourceBoxLabel || sourceBoxNuid}`;
      } else if (swId.startsWith('swarm:topic:')) {
        const rawTopic = swId.slice('swarm:topic:'.length);
        label = rawTopic.charAt(0).toUpperCase() + rawTopic.slice(1);
      } else if (swId.startsWith('swarm:sig:')) {
        const rawSig = swId.slice('swarm:sig:'.length);
        label = `${rawSig} • ${sigMetaFor(rawSig).sigLabel}`;
      }

      let hubNode = members[0];
      const catCounts = new Map();
      const sigCounts = new Map();
      let connectedCount = 0;
      let orphanCountForCluster = 0;
      let whisperCount = 0;

      for (const m of members) {
        catCounts.set(m.category, (catCounts.get(m.category) ?? 0) + 1);
        sigCounts.set(m.sig, (sigCounts.get(m.sig) ?? 0) + 1);
        if ((m.degree || 0) > 0) connectedCount += 1;
        else orphanCountForCluster += 1;
        whisperCount += m.whisperCount || 0;
        if (sourceBoxNuid && m.id === sourceBoxNuid) {
          hubNode = m;
        } else if (
          (!sourceBoxNuid || hubNode.id !== sourceBoxNuid) &&
          ((m.degree || 0) > (hubNode.degree || 0) ||
            ((m.degree || 0) === (hubNode.degree || 0) &&
              (m.label.length < hubNode.label.length ||
                (m.label.length === hubNode.label.length && m.id.localeCompare(hubNode.id) < 0))))
        ) {
          hubNode = m;
        }
      }

      let dominantCategory = 'General Purpose';
      let bestCat = -1;
      for (const [cat, cnt] of catCounts.entries()) {
        if (cnt > bestCat) { bestCat = cnt; dominantCategory = cat; }
      }
      let dominantSig = 'CPT';
      let bestSig = -1;
      for (const [sig, cnt] of sigCounts.entries()) {
        if (cnt > bestSig) { bestSig = cnt; dominantSig = sig; }
      }

      for (const m of members) {
        m.swarmId = swId;
        m.swarmLabel = label;
        m.anchorX = anchorX;
        m.anchorY = anchorY;
        m.wellRadius = wellRadius;
        if (assignedRole.get(m.id) === 'anchor') {
          m.swarmRole = 'anchor';
        } else if (m.id === hubNode.id) {
          m.swarmRole = 'hub';
        } else if ((m.degree || 0) === 0 && (m.hasTbd || m.isStub)) {
          m.swarmRole = 'fringe';
        } else {
          m.swarmRole = 'member';
        }
      }

      layoutClusters.push({
        id: swId,
        label,
        kind: swId === 'swarm:core' ? 'core' : isSourceBoxCluster ? 'source_box' : swId.startsWith('swarm:topic:') ? 'topic' : 'sig',
        ...(sourceBoxNuid ? { sourceBoxNuid } : {}),
        dominantSig,
        dominantCategory,
        anchorX: Math.round(anchorX * 10) / 10,
        anchorY: Math.round(anchorY * 10) / 10,
        wellRadius: Math.round(wellRadius),
        memberCount: members.length,
        connectedCount,
        orphanCount: orphanCountForCluster,
        whisperCount,
        hubNodeId: hubNode?.id ?? null,
        hubLabel: hubNode?.label ?? label,
      });
    };

    if (coreGroup) {
      pushCluster(coreGroup.id, coreGroup.members, 0, 0);
    }
    let maxBoxRadius = boxGroups.length > 0 ? 440 : 0;
    const goldenAngle = 2.399963229728653;
    boxGroups.forEach((grp, idx) => {
      const ang = (idx / Math.max(1, boxGroups.length)) * Math.PI * 2 + 0.35;
      const r = boxGroups.length === 1 ? 410 : 400 + Math.sqrt(idx + 1) * 260;
      if (r > maxBoxRadius) maxBoxRadius = r;
      pushCluster(grp.id, grp.members, Math.cos(ang) * r, Math.sin(ang) * r);
    });
    let maxTopicRadius = maxBoxRadius > 0 ? maxBoxRadius + 240 : 380;
    topicGroups.forEach((grp, idx) => {
      const ang = idx * goldenAngle;
      const r = (maxBoxRadius > 0 ? maxBoxRadius + 280 : 420) + Math.sqrt(idx + 1) * 300;
      if (r > maxTopicRadius) maxTopicRadius = r;
      pushCluster(grp.id, grp.members, Math.cos(ang) * r, Math.sin(ang) * r);
    });
    fallbackGroups.forEach((grp, idx) => {
      const ang = (idx + 0.5) * goldenAngle;
      const r = maxTopicRadius + 340 + Math.sqrt(idx + 1) * 210;
      pushCluster(grp.id, grp.members, Math.cos(ang) * r, Math.sin(ang) * r);
    });

    layoutClusters.sort((a, b) => b.memberCount - a.memberCount || a.label.localeCompare(b.label));

    const bridgeMap = new Map();
    for (const e of allEdges) {
      const sNode = nodeMap.get(e.source);
      const tNode = nodeMap.get(e.target);
      const sSw = sNode?.swarmId;
      const tSw = tNode?.swarmId;
      if (!sSw || !tSw || sSw === tSw) continue;
      const [a, b] = sSw <= tSw ? [sSw, tSw] : [tSw, sSw];
      const key = `${a}::${b}`;
      let rec = bridgeMap.get(key);
      if (!rec) {
        rec = { sourceSwarmId: a, targetSwarmId: b, weight: 0, axisCounts: {}, sampleRelations: [] };
        bridgeMap.set(key, rec);
      }
      rec.weight += 1;
      rec.axisCounts[e.axis] = (rec.axisCounts[e.axis] ?? 0) + 1;
      if (rec.sampleRelations.length < 3 && !rec.sampleRelations.includes(e.relation)) {
        rec.sampleRelations.push(e.relation);
      }
    }
    const swarmBridges = Array.from(bridgeMap.values())
      .map((b) => {
        let dominantAxis = 'associative';
        let best = -1;
        for (const [ax, cnt] of Object.entries(b.axisCounts)) {
          if (cnt > best) { best = cnt; dominantAxis = ax; }
        }
        return {
          sourceSwarmId: b.sourceSwarmId,
          targetSwarmId: b.targetSwarmId,
          weight: b.weight,
          axis: dominantAxis,
          sampleRelations: b.sampleRelations,
        };
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 80);

    let orphanCount = 0;
    for (const n of allNodes) {
      if ((n.degree || 0) === 0) orphanCount += 1;
    }

    return { swarmClusters: layoutClusters, swarmBridges, orphanCount };
  };

  const enrichRolesForSlice = (targetNodes) => {
    if (nodeRoleCache.size > 25_000) nodeRoleCache.clear();
    for (const n of targetNodes) {
      if (n.epistemicRole) continue;
      if (n.kind === 'frontier') {
        const eRole = n.whisperKind === 'contradiction' ? 'dialectical_tension' : 'epistemic_question';
        const rMeta = ODIN_EPISTEMIC_ROLE_META[eRole] ?? ODIN_EPISTEMIC_ROLE_META.epistemic_question;
        n.epistemicRole = eRole;
        n.roleLabel = rMeta.label;
        n.roleShortLabel = rMeta.shortLabel;
        n.salienceScore = Math.max(1.5, 2.2 + Math.min(4, (n.frequency || 1) * 0.35) + (n.degree || 0) * 0.5);
        n.antonymTensionScore = eRole === 'dialectical_tension' ? 2.0 : 0;
        n.opposingTokens = [];
        n.muninnAnnotation = `${n.sig} ${rMeta.shortLabel} • ${n.summary.slice(0, 72)}`;
        continue;
      }
      const cardObj = n.nuid ? world.cards.get(n.nuid) : undefined;
      const synObj = n.synsetId ? synsetById.get(n.synsetId) : undefined;
      const roleCacheKey = `${n.id}::${cardObj?.version ?? 0}::${cardObj?.sig ?? ''}::${n.degree ?? 0}::${n.whisperCount ?? 0}::${synObj?.id ?? ''}::${synObj?.gloss?.length ?? 0}`;
      let roleProf = nodeRoleCache.get(roleCacheKey);
      if (!roleProf) {
        roleProf = analyzeCognitiveNodeRole({
          card: cardObj,
          synset: synObj,
          lexicon,
          precomputedDegree: n.degree ?? 0,
          precomputedWhisperCount: n.whisperCount ?? 0,
        });
        nodeRoleCache.set(roleCacheKey, roleProf);
      }
      const rMeta = ODIN_EPISTEMIC_ROLE_META[roleProf.epistemicRole] ?? ODIN_EPISTEMIC_ROLE_META.empirical_claim;
      n.epistemicRole = roleProf.epistemicRole;
      n.roleLabel = roleProf.roleLabel;
      n.roleShortLabel = rMeta.shortLabel;
      n.salienceScore = roleProf.salienceScore;
      n.antonymTensionScore = roleProf.antonymTensionScore;
      n.opposingTokens = roleProf.opposingTokens;
      n.muninnAnnotation = roleProf.muninnAnnotation;
      if (roleProf.tags.length > (n.tags?.length ?? 0)) {
        n.tags = Array.from(new Set([...(n.tags ?? []), ...roleProf.tags])).slice(0, 12);
      }
    }
  };

  const { swarmClusters, swarmBridges, orphanCount } = computeSwarmClusters(workingNodes, workingEdges);

  if (cleanExpandCluster) {
    const clusterMeta = swarmClusters.find((c) => c.id === cleanExpandCluster) ?? null;
    const totalCount = Math.max(1, workingNodes.length);
    const clusterMembers = workingNodes
      .filter((n) => n.swarmId === cleanExpandCluster)
      .sort((a, b) => {
        const scoreB = (b.degree || 0) * 6 + (b.swarmRole === 'hub' ? 18 : 0) + ((b.createdOrder || 0) / totalCount) * 8;
        const scoreA = (a.degree || 0) * 6 + (a.swarmRole === 'hub' ? 18 : 0) + ((a.createdOrder || 0) / totalCount) * 8;
        return scoreB - scoreA;
      });
    const sliceNodes = clusterMembers.slice(0, cleanClusterLimit);
    enrichRolesForSlice(sliceNodes);
    const sliceSet = new Set(sliceNodes.map((n) => n.id));
    const sliceEdges = [];
    for (const e of workingEdges) {
      if (sliceSet.has(e.source) && sliceSet.has(e.target)) {
        sliceEdges.push(e);
      } else if ((sliceSet.has(e.source) || sliceSet.has(e.target)) && sliceEdges.length < 800) {
        sliceEdges.push(e);
      }
    }
    const expandPayload = {
      ok: true,
      clusterId: cleanExpandCluster,
      cluster: clusterMeta,
      nodes: sliceNodes,
      edges: sliceEdges,
      totalClusterMembers: clusterMembers.length,
      hasMore: clusterMembers.length > sliceNodes.length,
    };
    cachedKnowledgeMap = { key: kmCacheKey, payload: expandPayload };
    return expandPayload;
  }

  const totalVaultNodes = workingNodes.length;
  const totalVaultEdges = workingEdges.length;
  let capped = false;
  if (cleanMaxNodes > 0 && workingNodes.length > cleanMaxNodes) {
    capped = true;
    const kept = [];
    const keptIds = new Set();
    const tryKeep = (n) => {
      if (!n || keptIds.has(n.id)) return;
      keptIds.add(n.id);
      kept.push(n);
    };
    const rootNode = nodeMap.get(ROOT_ANCHOR_NUID);
    if (rootNode) tryKeep(rootNode);
    for (const cl of swarmClusters) {
      if (kept.length >= cleanMaxNodes) break;
      if (cl.hubNodeId) tryKeep(nodeMap.get(cl.hubNodeId));
    }
    if (kept.length < cleanMaxNodes) {
      const denom = Math.max(1, workingNodes.length);
      const ranked = workingNodes.slice().sort((a, b) => {
        const sB = (b.degree || 0) * 6 + (b.swarmRole === 'hub' ? 18 : 0) + ((b.createdOrder || 0) / denom) * 8;
        const sA = (a.degree || 0) * 6 + (a.swarmRole === 'hub' ? 18 : 0) + ((a.createdOrder || 0) / denom) * 8;
        return sB - sA;
      });
      for (let i = 0; i < ranked.length && kept.length < cleanMaxNodes; i += 1) {
        tryKeep(ranked[i]);
      }
    }
    workingNodes = kept;
    workingEdges = workingEdges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));
  }

  const nodes = workingNodes;
  const cappedEdgeList = workingEdges;
  const edgesForView = cappedEdgeList;
  const visibleNodeMapForView = new Map(nodes.map((n) => [n.id, n]));

  const buildTaxonomyTree = () => {
    const childrenByParent = new Map();
    const roots = [];
    if (cleanScope === 'unified' || cleanScope === 'lexicon') {
      for (const syn of synsets) {
        const nodeId = synsetIdToNodeId.get(syn.id) ?? syn.id;
        if (!nodeMap.has(nodeId)) continue;
        if (!syn.hypernymId || !synsetById.has(syn.hypernymId)) {
          roots.push(syn);
        } else {
          const list = childrenByParent.get(syn.hypernymId) ?? [];
          list.push(syn);
          childrenByParent.set(syn.hypernymId, list);
        }
      }
    }
    const buildSynBranch = (syn, visited) => {
      if (visited.has(syn.id)) return null;
      const nextVisited = new Set(visited);
      nextVisited.add(syn.id);
      const nodeId = synsetIdToNodeId.get(syn.id) ?? syn.id;
      const kmNode = nodeMap.get(nodeId);
      const rawChildren = (childrenByParent.get(syn.id) ?? []).slice().sort((a, b) => a.lemma.localeCompare(b.lemma));
      const children = [];
      for (const childSyn of rawChildren) {
        const sub = buildSynBranch(childSyn, nextVisited);
        if (sub) children.push(sub);
      }
      const boundedChildren = paginateTreeChildren(children, `syn:${nodeId}`, 22, 16);
      const leafWeight =
        children.length > 0 ? children.reduce((acc, c) => acc + c.leafWeight, 0) : 1;
      return {
        id: nodeId,
        nodeId,
        label: kmNode?.label ?? syn.lemma,
        sig: kmNode?.sig ?? syn.sig,
        category: kmNode?.category ?? sigMetaFor(syn.sig).category,
        pos: syn.pos,
        kind: kmNode?.kind ?? 'synset',
        isStub: Boolean(kmNode?.isStub),
        whisperCount: kmNode?.whisperCount ?? 0,
        completenessPct: kmNode?.completenessPct ?? 100,
        meronymCount: syn.meronymPartIds?.length ?? 0,
        leafWeight,
        children: boundedChildren,
      };
    };

    const topChildren = [];
    for (const rSyn of roots.sort((a, b) => a.lemma.localeCompare(b.lemma))) {
      const br = buildSynBranch(rSyn, new Set());
      if (br) topChildren.push(br);
    }

    const vaultOnlyCards = nodes.filter((n) => n.kind === 'card');
    if (vaultOnlyCards.length > 0) {
      const vaultCardById = new Map(vaultOnlyCards.map((c) => [c.id, c]));
      const vaultChildrenByParent = new Map();
      const hasVaultParent = new Set();

      for (const e of edgesForView) {
        if (!vaultCardById.has(e.source) || !vaultCardById.has(e.target)) continue;
        const relLower = String(e.relation || '').toLowerCase();
        const isTaxoRel =
          e.axis === 'taxonomic' ||
          e.axis === 'compositional' ||
          ['is_a', 'subtype_of', 'part_of', 'belongs_to', 'contains', 'has_part'].includes(relLower);
        if (!isTaxoRel) continue;
        const parentFirst = relLower === 'contains' || relLower === 'has_part';
        const parentId = parentFirst ? e.source : e.target;
        const childId = parentFirst ? e.target : e.source;
        if (parentId === childId || hasVaultParent.has(childId)) continue;
        hasVaultParent.add(childId);
        let list = vaultChildrenByParent.get(parentId);
        if (!list) {
          list = [];
          vaultChildrenByParent.set(parentId, list);
        }
        list.push(vaultCardById.get(childId));
      }

      const visitedInVaultTree = new Set();
      const buildVaultCardBranch = (cNode, visited) => {
        if (visited.has(cNode.id)) return null;
        visitedInVaultTree.add(cNode.id);
        const nextVisited = new Set(visited);
        nextVisited.add(cNode.id);
        const rawChildren = vaultChildrenByParent.get(cNode.id) ?? [];
        const childBranches = [];
        for (const ch of rawChildren) {
          const br = buildVaultCardBranch(ch, nextVisited);
          if (br) childBranches.push(br);
        }
        const boundedChildren = paginateTreeChildren(childBranches, `vc:${cNode.id}`, 20, 16);
        const leafWeight =
          childBranches.length > 0 ? childBranches.reduce((acc, c) => acc + c.leafWeight, 0) : 1;
        return {
          id: cNode.id,
          nodeId: cNode.id,
          label: cNode.label,
          sig: cNode.sig,
          category: cNode.category,
          pos: null,
          kind: 'card',
          isStub: cNode.hasTbd,
          whisperCount: cNode.whisperCount,
          completenessPct: cNode.completenessPct,
          meronymCount: childBranches.length,
          leafWeight,
          children: boundedChildren,
        };
      };

      const vaultRootCards = vaultOnlyCards.filter((c) => !hasVaultParent.has(c.id));
      // Build branches for all root vault cards, plus any cycle-locked cards not yet visited
      const groupedByBucket = new Map();
      const useSwarmGrouping = vaultOnlyCards.length > 60;
      const pushToVaultBucket = (cNode) => {
        const key = useSwarmGrouping
          ? cNode.swarmId || `swarm:sig:${cNode.sig}`
          : `vault-sig:${cNode.sig}`;
        let bucket = groupedByBucket.get(key);
        if (!bucket) {
          const sMeta = sigMetaFor(cNode.sig);
          bucket = {
            id: useSwarmGrouping ? `tree:${key}` : key,
            label: useSwarmGrouping ? cNode.swarmLabel || `${cNode.sig} • ${sMeta.label}` : `${cNode.sig} • ${sMeta.label}`,
            sig: cNode.sig,
            category: cNode.category || sMeta.category,
            items: [],
          };
          groupedByBucket.set(key, bucket);
        }
        bucket.items.push(cNode);
      };
      for (const cNode of vaultRootCards) pushToVaultBucket(cNode);

      const vaultBranchesMap = new Map();
      const emitBucket = (bucket) => {
        const branchNodes = [];
        for (const rootCard of bucket.items) {
          const br = buildVaultCardBranch(rootCard, new Set());
          if (br) branchNodes.push(br);
        }
        if (branchNodes.length > 0) {
          vaultBranchesMap.set(bucket.id, { bucket, branchNodes });
        }
      };
      for (const bucket of groupedByBucket.values()) emitBucket(bucket);

      for (const cNode of vaultOnlyCards) {
        if (visitedInVaultTree.has(cNode.id)) continue;
        const br = buildVaultCardBranch(cNode, new Set());
        if (!br) continue;
        const key = useSwarmGrouping
          ? cNode.swarmId || `swarm:sig:${cNode.sig}`
          : `vault-sig:${cNode.sig}`;
        const bucketId = useSwarmGrouping ? `tree:${key}` : key;
        let rec = vaultBranchesMap.get(bucketId);
        if (!rec) {
          const sMeta = sigMetaFor(cNode.sig);
          rec = {
            bucket: {
              id: bucketId,
              label: useSwarmGrouping ? cNode.swarmLabel || `${cNode.sig} • ${sMeta.label}` : `${cNode.sig} • ${sMeta.label}`,
              sig: cNode.sig,
              category: cNode.category || sMeta.category,
            },
            branchNodes: [],
          };
          vaultBranchesMap.set(bucketId, rec);
        }
        rec.branchNodes.push(br);
      }

      const vaultBranches = [];
      for (const { bucket, branchNodes } of vaultBranchesMap.values()) {
        if (branchNodes.length === 0) continue;
        const bounded = paginateTreeChildren(branchNodes, bucket.id, 20, 16);
        vaultBranches.push({
          id: bucket.id,
          nodeId: null,
          label: bucket.label,
          sig: bucket.sig,
          category: bucket.category,
          pos: null,
          kind: 'group',
          isStub: false,
          whisperCount: branchNodes.reduce((a, b) => a + (b.whisperCount || 0), 0),
          completenessPct: Math.round(
            branchNodes.reduce((a, b) => a + (b.completenessPct ?? 100), 0) / Math.max(1, branchNodes.length),
          ),
          meronymCount: 0,
          leafWeight: branchNodes.reduce((a, b) => a + b.leafWeight, 0),
          children: bounded,
        });
      }
      vaultBranches.sort((a, b) => b.leafWeight - a.leafWeight || a.label.localeCompare(b.label));
      const boundedVaultBranches = paginateTreeChildren(vaultBranches, 'root:vault-branches', 24, 16);

      if (cleanScope === 'vault') {
        return {
          id: 'root:vault',
          nodeId: null,
          label: 'Vault Knowledge',
          sig: 'RUNE',
          category: 'General Purpose',
          pos: null,
          kind: 'root',
          isStub: false,
          whisperCount: vaultBranches.reduce((a, b) => a + b.whisperCount, 0),
          completenessPct: 100,
          meronymCount: 0,
          leafWeight: Math.max(1, vaultBranches.reduce((a, b) => a + b.leafWeight, 0)),
          children: boundedVaultBranches,
        };
      }
      topChildren.push({
        id: 'root:vault-cards',
        nodeId: null,
        label: 'Vault Cards',
        sig: 'RUNE',
        category: 'General Purpose',
        pos: null,
        kind: 'group',
        isStub: false,
        whisperCount: vaultBranches.reduce((a, b) => a + b.whisperCount, 0),
        completenessPct: 100,
        meronymCount: 0,
        leafWeight: vaultBranches.reduce((a, b) => a + b.leafWeight, 0),
        children: boundedVaultBranches,
      });
    }

    return {
      id: 'root:odin',
      nodeId: null,
      label: cleanScope === 'lexicon' ? 'Yggdrasil Lexicon' : 'Odin Knowledge',
      sig: 'RUNE',
      category: 'General Purpose',
      pos: null,
      kind: 'root',
      isStub: false,
      whisperCount: topChildren.reduce((a, b) => a + b.whisperCount, 0),
      completenessPct: 100,
      meronymCount: 0,
      leafWeight: Math.max(1, topChildren.reduce((a, b) => a + b.leafWeight, 0)),
      children: paginateTreeChildren(topChildren, 'root:odin-top', 24, 16),
    };
  };

  // 2. Precompute SIG Atlas clusters
  const sigAtlasMap = new Map();
  for (const n of nodes) {
    let bucket = sigAtlasMap.get(n.sig);
    if (!bucket) {
      bucket = {
        sig: n.sig,
        label: n.sigLabel,
        category: n.category,
        cardCount: 0,
        synsetCount: 0,
        hybridCount: 0,
        frontierCount: 0,
        totalCount: 0,
        whisperCount: 0,
        stubCount: 0,
        completenessSum: 0,
        items: [],
      };
      sigAtlasMap.set(n.sig, bucket);
    }
    bucket.totalCount += 1;
    if (n.kind === 'card') bucket.cardCount += 1;
    else if (n.kind === 'synset') bucket.synsetCount += 1;
    else if (n.kind === 'hybrid') bucket.hybridCount += 1;
    else if (n.kind === 'frontier') bucket.frontierCount += 1;
    bucket.whisperCount += n.whisperCount;
    if (n.isStub || n.hasTbd) bucket.stubCount += 1;
    bucket.completenessSum += n.completenessPct;
    bucket.items.push({
      id: n.id,
      label: n.label,
      kind: n.kind,
      whisperCount: n.whisperCount,
      completenessPct: n.completenessPct,
      degree: n.degree,
    });
  }
  const sigAtlas = Array.from(sigAtlasMap.values())
    .map((b) => ({
      sig: b.sig,
      label: b.label,
      category: b.category,
      cardCount: b.cardCount,
      synsetCount: b.synsetCount,
      hybridCount: b.hybridCount,
      frontierCount: b.frontierCount,
      totalCount: b.totalCount,
      whisperCount: b.whisperCount,
      stubCount: b.stubCount,
      avgCompletenessPct: b.totalCount > 0 ? Math.round(b.completenessSum / b.totalCount) : 0,
      items: b.items.sort((a, b2) => b2.degree - a.degree).slice(0, 40),
    }))
    .sort((a, b) => b.totalCount - a.totalCount);

  // 3. Precompute Cross-SIG Chord Matrix
  const sigVolume = new Map();
  for (const e of edgesForView) {
    const sSig = visibleNodeMapForView.get(e.source)?.sig;
    const tSig = visibleNodeMapForView.get(e.target)?.sig;
    if (!sSig || !tSig) continue;
    sigVolume.set(sSig, (sigVolume.get(sSig) ?? 0) + 1);
    sigVolume.set(tSig, (sigVolume.get(tSig) ?? 0) + 1);
  }
  const domains = sigAtlas
    .slice()
    .sort((a, b) => (sigVolume.get(b.sig) ?? 0) - (sigVolume.get(a.sig) ?? 0) || b.totalCount - a.totalCount)
    .slice(0, 16)
    .map((b) => ({
      sig: b.sig,
      label: b.label,
      category: b.category,
      nodeCount: b.totalCount,
      edgeVolume: sigVolume.get(b.sig) ?? 0,
    }));
  const domainSigSet = new Set(domains.map((d) => d.sig));
  const ribbonMap = new Map();
  for (const e of edgesForView) {
    const sSig = visibleNodeMapForView.get(e.source)?.sig;
    const tSig = visibleNodeMapForView.get(e.target)?.sig;
    if (!sSig || !tSig || !domainSigSet.has(sSig) || !domainSigSet.has(tSig)) continue;
    const [a, b] = sSig <= tSig ? [sSig, tSig] : [tSig, sSig];
    const rKey = `${a}::${b}`;
    let rec = ribbonMap.get(rKey);
    if (!rec) {
      rec = { sourceSig: a, targetSig: b, count: 0, axisCounts: {}, sampleRelations: [] };
      ribbonMap.set(rKey, rec);
    }
    rec.count += 1;
    rec.axisCounts[e.axis] = (rec.axisCounts[e.axis] ?? 0) + 1;
    if (rec.sampleRelations.length < 4 && !rec.sampleRelations.includes(e.relation)) {
      rec.sampleRelations.push(e.relation);
    }
  }
  const ribbons = Array.from(ribbonMap.values())
    .map((r) => {
      let dominantAxis = 'associative';
      let bestCnt = -1;
      for (const [ax, cnt] of Object.entries(r.axisCounts)) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          dominantAxis = ax;
        }
      }
      return {
        sourceSig: r.sourceSig,
        targetSig: r.targetSig,
        count: r.count,
        dominantAxis,
        axes: r.axisCounts,
        sampleRelations: r.sampleRelations,
      };
    })
    .sort((a, b) => b.count - a.count);

  enrichRolesForSlice(nodes);

  // Discover in-house synthesizable clusters & dialectical tensions
  const rawWhispersForSynth = Array.from(world.whispers.values()).filter((w) => !w.dismissed);
  const synthCardsSlice = capped ? visibleCards.filter((c) => visibleNodeMapForView.has(c.nuid)) : visibleCards;
  const synthesisClusters = discoverSynthesizableClusters({
    cards: synthCardsSlice,
    links: world.links,
    whispers: rawWhispersForSynth,
    lexicon,
    maxClusters: 10,
  }).map((cl) => ({
    ...cl,
    wovenThesis: synthesizeCognitiveThesisFromCluster(cl),
  }));

  const stagedTheses = Array.from(state.stagedSynthesisProposals.values());
  for (const st of stagedTheses) {
    if (!visibleNodeMapForView.has(st.id)) {
      const sMeta = sigMetaFor(st.sig || 'CPT');
      const previewNode = {
        id: st.id,
        nuid: null,
        synsetId: null,
        thesisProposalId: st.id,
        label: st.title,
        kind: 'thesis_preview',
        sig: sMeta.sig,
        sigLabel: sMeta.sigLabel,
        category: sMeta.category,
        pos: 'NOUN',
        epistemicRole: 'emergent_thesis',
        roleLabel: ODIN_EPISTEMIC_ROLE_META.emergent_thesis.label,
        roleShortLabel: 'Thesis',
        boundaryState: 'open',
        clearance: 'public',
        summary: st.thesisStatement,
        tags: st.tags ?? ['emergent-thesis'],
        templateId: null,
        populatedFields: 4,
        totalTemplateFields: 4,
        completenessPct: 100,
        isStub: false,
        hasTbd: false,
        hypernymId: null,
        meronymCount: 0,
        whisperCount: 0,
        whisperSummaries: [],
        degree: (st.focalNodes?.length ?? 0),
        salienceScore: 6.5,
        antonymTensionScore: st.kind === 'dialectical_tension' ? 2.2 : 0,
        opposingTokens: st.tensionTokens ?? [],
        muninnAnnotation: `${sMeta.sig} Staged Thesis (${Math.round((st.confidence || 0.88) * 100)}%) • bridges ${(st.focalNodes ?? []).map((f) => f.title).join(' & ')}`,
      };
      visibleNodeMapForView.set(st.id, previewNode);
      nodes.push(previewNode);
      for (const fn of st.focalNodes ?? []) {
        if (visibleNodeMapForView.has(fn.id)) {
          const eObj = {
            id: `km-${edgesForView.length + 1}`,
            source: st.id,
            target: fn.id,
            kind: st.kind === 'dialectical_tension' ? 'dialectical_tension' : 'synthesis_bridge',
            axis: st.kind === 'dialectical_tension' ? 'epistemic' : 'semantic',
            direction: 'forward',
            relation: 'synthesizes',
            isSecret: false,
          };
          edgesForView.push(eObj);
        }
      }
    }
  }

  for (const cl of synthesisClusters.slice(0, 6)) {
    const aId = cl.focalNodes[0]?.id;
    const bId = cl.focalNodes[1]?.id;
    if (aId && bId && visibleNodeMapForView.has(aId) && visibleNodeMapForView.has(bId)) {
      edgesForView.push({
        id: `km-${edgesForView.length + 1}`,
        source: aId,
        target: bId,
        kind: cl.kind === 'dialectical_tension' ? 'dialectical_tension' : 'synthesis_bridge',
        axis: cl.kind === 'dialectical_tension' ? 'epistemic' : 'semantic',
        direction: cl.kind === 'dialectical_tension' ? 'bidirectional' : 'forward',
        relation: cl.kind === 'dialectical_tension' ? 'dialectical_contrast' : 'resonant_bridge',
        isSecret: false,
      });
    }
  }

  const bspTiling = computeCognitiveBspTiling(
    nodes
      .filter((n) => n.id !== ROOT_ANCHOR_NUID && (!n.isStub || n.kind === 'frontier' || n.kind === 'thesis_preview'))
      .slice(0, 48)
      .map((n) => ({ id: n.id, weight: n.salienceScore || 1.5 })),
    1000,
    640,
  );

  const epistemicKanban = Object.entries(ODIN_EPISTEMIC_ROLE_META).map(([roleKey, meta]) => {
    const colNodes = nodes
      .filter((n) => n.epistemicRole === roleKey && n.id !== ROOT_ANCHOR_NUID)
      .sort((a, b) => (b.salienceScore || 0) - (a.salienceScore || 0))
      .slice(0, 30);
    return {
      role: roleKey,
      label: meta.label,
      shortLabel: meta.shortLabel,
      axis: meta.axis,
      description: meta.description,
      count: colNodes.length,
      nodeIds: colNodes.map((n) => n.id),
    };
  });

  const summary = {
    totalNodes: nodes.length,
    totalEdges: edgesForView.length,
    totalVaultNodes,
    totalVaultEdges,
    capped,
    visibleNodes: nodes.length,
    maxNodes: cleanMaxNodes,
    cardCount: nodes.filter((n) => n.kind === 'card').length,
    synsetCount: nodes.filter((n) => n.kind === 'synset').length,
    hybridCount: nodes.filter((n) => n.kind === 'hybrid').length,
    frontierCount: nodes.filter((n) => n.kind === 'frontier').length,
    thesisCount: nodes.filter((n) => n.epistemicRole === 'emergent_thesis').length,
    tensionCount: nodes.filter((n) => n.epistemicRole === 'dialectical_tension').length,
    activeSigCount: sigAtlas.length,
    swarmCount: swarmClusters.length,
    orphanCount,
    sealedCount: nodes.filter((n) => n.boundaryState === 'sealed' || n.boundaryState === 'isolated').length,
    whisperNodesCount: nodes.filter((n) => n.whisperCount > 0).length,
    avgDegree: nodes.length > 0 ? Math.round((edgesForView.length * 20) / nodes.length) / 10 : 0,
    observer,
    role,
    scope: cleanScope,
  };

  const sourceBoxes = listSourceBoxes(world)
    .filter((b) => visibleNuidSet.has(b.nuid))
    .map((b) => ({
      ...b,
      swarmId: `swarm:box:${b.nuid}`,
    }));

  const resultPayload = {
    summary: {
      ...summary,
      sourceBoxCount: sourceBoxes.length,
    },
    nodes,
    edges: edgesForView,
    swarmClusters,
    swarmBridges,
    sourceBoxes,
    taxonomyTree: buildTaxonomyTree(),
    sigAtlas,
    chordMatrix: { domains, ribbons },
    bspTiling,
    epistemicKanban,
    synthesisClusters,
    stagedTheses,
    passiveSynthesisMode: state.passiveSynthesisMode ?? 'manual',
    lmMutex: getLoopbackLmMutexStatus(),
  };
  cachedKnowledgeMap = { key: kmCacheKey, payload: resultPayload };
  return resultPayload;
}

const WHISPER_SAFETY = {
  maxActiveWhispers: 150,
  minCooldownMs: 1500,
  maxCooldownMs: 30_000,
  defaultCooldownMs: 3500,
  maxPerRunCap: 25,
  defaultMaxPerRun: 5,
  heapGuardMb: DEFAULT_WHISPER_HEAP_GUARD_MB,
  maxConsecutiveErrors: 2,
};

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

const WHISPER_GROUP_DEFINITIONS = [
  {
    key: 'fact_check',
    label: '1. Fact-Checks & Contradictions',
    shortLabel: 'Fact-Checks',
    color: 'crimson',
    kinds: ['contradiction'],
    defaultOrder: 1,
  },
  {
    key: 'sig_questions',
    label: '2. SIG & [TBD] Card Questions',
    shortLabel: 'SIG & [TBD]',
    color: 'gold',
    kinds: ['missing_sig_field', 'tbd_field'],
    defaultOrder: 2,
  },
  {
    key: 'unlinked_mention',
    label: '3. Unlinked [[Entity]] Mentions',
    shortLabel: 'Unlinked',
    color: 'safe',
    kinds: ['unlinked_mention'],
    defaultOrder: 3,
  },
  {
    key: 'lexical_gap',
    label: '4. Lexical Concept Gaps (Words)',
    shortLabel: 'Lexical Gaps',
    color: 'cyan',
    kinds: ['lexical_gap'],
    defaultOrder: 4,
  },
  {
    key: 'synset_enrichment',
    label: '5. Synset & Seed Enrichments',
    shortLabel: 'Synsets',
    color: 'teal',
    kinds: ['synset_enrichment'],
    defaultOrder: 5,
  },
];

function classifyWhisperGroupKey(w) {
  if (w.kind === 'contradiction' || w.stagedProposal?.factCheckStatus) return 'fact_check';
  if (w.kind === 'missing_sig_field' || w.kind === 'tbd_field') return 'sig_questions';
  if (w.kind === 'synset_enrichment') return 'synset_enrichment';
  if (w.kind === 'lexical_gap') return 'lexical_gap';
  if (w.kind === 'unlinked_mention') return 'unlinked_mention';
  return 'lexical_gap';
}

function buildGroupedWhisperQueue(rawWhispers = null) {
  const whispers = rawWhispers ?? getActiveParsedWhispers();
  const enabledSet = new Set(
    Array.isArray(whisperRunner.enabledGroups) && whisperRunner.enabledGroups.length > 0
      ? whisperRunner.enabledGroups
      : WHISPER_GROUP_DEFINITIONS.map((g) => g.key),
  );
  const orderList =
    Array.isArray(whisperRunner.groupOrder) && whisperRunner.groupOrder.length > 0
      ? whisperRunner.groupOrder
      : WHISPER_GROUP_DEFINITIONS.map((g) => g.key);
  const pinnedList = Array.isArray(whisperRunner.pinnedWhisperIds) ? whisperRunner.pinnedWhisperIds : [];
  const pinnedRank = new Map(pinnedList.map((id, idx) => [id, idx]));

  const groupMap = new Map();
  for (const def of WHISPER_GROUP_DEFINITIONS) {
    const orderIdx = orderList.indexOf(def.key);
    groupMap.set(def.key, {
      ...def,
      enabled: enabledSet.has(def.key),
      order: orderIdx === -1 ? def.defaultOrder : orderIdx + 1,
      totalCount: 0,
      queuedCount: 0,
      stagedCount: 0,
      deferredCount: 0,
      items: [],
    });
  }

  const stagedQueue = [];
  const deferredQueue = [];
  const worldForRevision = state?.engine?.store?.getWorld('default') ?? null;
  const currentLinkCount = worldForRevision ? worldForRevision.links.length : 0;

  for (const w of whispers) {
    const gKey = classifyWhisperGroupKey(w);
    const grp = groupMap.get(gKey) ?? groupMap.get('lexical_gap');
    let attemptInfo = state.whisperQueueAttempted?.get(w.id) ?? null;
    if (attemptInfo?.needsUserOrSource && worldForRevision && w.targetNuid) {
      const targetCard = worldForRevision.cards.get(w.targetNuid);
      const curRev = targetCard ? `${targetCard.updatedAt ?? ''}:${targetCard.version ?? 0}:${(targetCard.content ?? '').length}` : '';
      if (
        (curRev && attemptInfo.cardRevision && curRev !== attemptInfo.cardRevision) ||
        (Number.isFinite(attemptInfo.worldLinksCount) && currentLinkCount > attemptInfo.worldLinksCount)
      ) {
        state.whisperQueueAttempted.delete(w.id);
        attemptInfo = null;
      }
    }
    // Keep all staged proposals (including fact-check-flagged ones) in 'staged' so they never loop back into 'queued'
    const isStaged = Boolean(w.stagedProposal);
    const isDeferred = !isStaged && Boolean(attemptInfo);

    w.groupKey = grp.key;
    w.groupLabel = grp.shortLabel;
    w.groupColor = grp.color;
    w.attemptInfo = attemptInfo;
    w.isPinned = pinnedRank.has(w.id);
    w.queueBucket = isStaged ? 'staged' : isDeferred ? 'deferred' : 'queued';

    grp.totalCount += 1;
    if (isStaged) {
      grp.stagedCount += 1;
      stagedQueue.push(w);
    } else if (isDeferred) {
      grp.deferredCount += 1;
      deferredQueue.push(w);
    } else {
      grp.queuedCount += 1;
    }
    grp.items.push(w);
  }

  const orderedGroups = Array.from(groupMap.values()).sort((a, b) => a.order - b.order);
  const mainQueue = [];

  for (const grp of orderedGroups) {
    grp.items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (a.isPinned && b.isPinned) return (pinnedRank.get(a.id) ?? 0) - (pinnedRank.get(b.id) ?? 0);
      return whisperAutoPriority(b) - whisperAutoPriority(a);
    });
    if (!grp.enabled) continue;
    for (const item of grp.items) {
      if (item.queueBucket !== 'queued') continue;
      if (whisperRunner.kindFilter && whisperRunner.kindFilter !== 'all') {
        if (whisperRunner.kindFilter === 'missing_sig_field' || whisperRunner.kindFilter === 'sig_questions') {
          if (item.kind !== 'missing_sig_field' && item.kind !== 'tbd_field') continue;
        } else if (whisperRunner.kindFilter === 'fact_check' || whisperRunner.kindFilter === 'contradiction') {
          if (item.groupKey !== 'fact_check') continue;
        } else if (item.kind !== whisperRunner.kindFilter && item.groupKey !== whisperRunner.kindFilter) {
          continue;
        }
      }
      mainQueue.push(item);
    }
  }

  // Pull any explicitly pinned queued items across enabled groups to the very top of mainQueue
  mainQueue.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.isPinned && b.isPinned) return (pinnedRank.get(a.id) ?? 0) - (pinnedRank.get(b.id) ?? 0);
    return 0;
  });

  mainQueue.forEach((item, idx) => {
    item.queuePosition = idx + 1;
  });

  return {
    groups: orderedGroups.map((g) => ({
      key: g.key,
      label: g.label,
      shortLabel: g.shortLabel,
      color: g.color,
      enabled: g.enabled,
      order: g.order,
      totalCount: g.totalCount,
      queuedCount: g.queuedCount,
      stagedCount: g.stagedCount,
      deferredCount: g.deferredCount,
      itemIds: g.items.map((x) => x.id),
    })),
    mainQueueIds: mainQueue.map((x) => x.id),
    mainQueuePreview: mainQueue.slice(0, 16).map((x) => ({
      id: x.id,
      queuePosition: x.queuePosition,
      groupKey: x.groupKey,
      groupLabel: x.groupLabel,
      groupColor: x.groupColor,
      kind: x.kind,
      label: x.term || x.targetRef || (x.targetTitle ? `${x.targetTitle}.${x.fieldLabel || x.field}` : x.id),
      question: x.question,
      isPinned: x.isPinned,
    })),
    deferredCount: deferredQueue.length,
    stagedCount: stagedQueue.length,
    queuedCount: mainQueue.length,
    mainQueue,
    deferredQueue,
    stagedQueue,
  };
}

function getWhisperRunnerStatus(rawWhispers = null) {
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
  const qInfo = buildGroupedWhisperQueue(rawWhispers);
  const lmMutex = getLoopbackLmMutexStatus();
  return {
    running: whisperRunner.running,
    inFlight: whisperRunner.inFlight || lmMutex.inFlight,
    cooldownMs: whisperRunner.cooldownMs,
    maxPerRun: whisperRunner.maxPerRun,
    processedInRun: whisperRunner.processedInRun,
    succeededInRun: whisperRunner.succeededInRun,
    consecutiveErrors: whisperRunner.consecutiveErrors,
    approvalMode: whisperRunner.approvalMode,
    kindFilter: whisperRunner.kindFilter,
    enabledGroups: [...whisperRunner.enabledGroups],
    groupOrder: [...whisperRunner.groupOrder],
    pinnedWhisperIds: [...whisperRunner.pinnedWhisperIds],
    modelName: whisperRunner.modelName,
    endpointUrl: whisperRunner.endpointUrl,
    currentWhisperId: whisperRunner.currentWhisperId,
    currentTerm: whisperRunner.currentTerm || lmMutex.activeLabel,
    lastRunAt: whisperRunner.lastRunAt,
    pauseReason: whisperRunner.pauseReason,
    heapUsedMb,
    heapGuardMb: WHISPER_SAFETY.heapGuardMb,
    stagedCount: state.stagedWhisperProposals.size,
    queuedCount: qInfo.queuedCount,
    deferredCount: qInfo.deferredCount,
    groupedQueue: {
      groups: qInfo.groups,
      mainQueueIds: qInfo.mainQueueIds,
      mainQueuePreview: qInfo.mainQueuePreview,
      queuedCount: qInfo.queuedCount,
      stagedCount: qInfo.stagedCount,
      deferredCount: qInfo.deferredCount,
    },
    lmMutex,
    recentLog: whisperRunner.recentLog.slice(0, 12),
  };
}

function pushWhisperLog(entry) {
  whisperRunner.recentLog.unshift({
    at: new Date().toISOString(),
    ...entry,
  });
  if (whisperRunner.recentLog.length > 20) whisperRunner.recentLog.length = 20;
}

function escapeWhisperAttr(raw, maxLen = 200) {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/"/g, "'")
    .trim()
    .slice(0, maxLen);
}

function parseWhisperRecord(w) {
  const msg = String(w?.message ?? '');
  let kind = 'general';
  let term = '';
  let field = '';
  let fieldLabel = '';
  let fieldType = '';
  let templateId = '';
  let question = '';
  let contextProse = '';
  let frequency = 0;
  let source = '';
  let synsetId = '';
  let reason = '';
  let targetRef = '';
  let depth = 0;
  let linksTo = [];
  let examples = [];

  const lexMatch =
    /^\[LEXICAL_GAP\]\s*term="([^"]*)"(?:\s*\|\s*question="([^"]*)")?(?:\s*\|\s*context="([^"]*)")?(?:\s*\|\s*freq="(\d+)")?(?:\s*\|\s*source="([^"]*)")?/i.exec(
      msg,
    );
  const sigFieldMatch =
    /^\[SIG_FIELD\]\s*template="([^"]*)"\s*\|\s*field="([^"]*)"(?:\s*\|\s*label="([^"]*)")?(?:\s*\|\s*type="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?(?:\s*\|\s*links="([^"]*)")?(?:\s*\|\s*examples="([^"]*)")?/i.exec(
      msg,
    );
  const synMatch =
    /^\[SYNSET_GAP\]\s*synset="([^"]*)"\s*\|\s*field="([^"]*)"(?:\s*\|\s*reason="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const unlinkedMatch =
    /^\[UNLINKED\]\s*target="([^"]*)"(?:\s*\|\s*depth="(\d+)")?(?:\s*\|\s*links="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const tbdMatch = /^\[TBD_FIELD\]\s*field="([^"]*)"(?:\s*\|\s*question="([^"]*)")?/i.exec(msg);
  const contraMatch =
    /^\[CONTRADICTION\]\s*target="([^"]*)"(?:\s*\|\s*conflict="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(msg);
  const ymirMatch =
    /^\[YMIR\]\s*proposal="([^"]*)"(?:\s*\|\s*mode="([^"]*)")?(?:\s*\|\s*status="([^"]*)")?(?:\s*\|\s*version="([^"]*)")?(?:.*?\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const garMatch =
    /^\[GAR_ASK\]\s*tag="([^"]*)"(?:\s*\|\s*between="([^"]*)")?(?:\s*\|\s*sig="([^"]*)")?(?:\s*\|\s*gain="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const qsrcMatch = /\|\s*qsrc="([^"]*)"/i.exec(msg);

  if (lexMatch) {
    kind = 'lexical_gap';
    term = lexMatch[1] ?? '';
    question = lexMatch[2] ?? '';
    contextProse = lexMatch[3] ?? '';
    frequency = Number(lexMatch[4] ?? 0) || 0;
    source = lexMatch[5] ?? '';
  } else if (sigFieldMatch) {
    kind = 'missing_sig_field';
    templateId = sigFieldMatch[1] ?? '';
    field = sigFieldMatch[2] ?? '';
    fieldLabel = sigFieldMatch[3] ?? field;
    fieldType = sigFieldMatch[4] ?? 'text';
    question = sigFieldMatch[5] ?? '';
    linksTo = (sigFieldMatch[6] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    examples = (sigFieldMatch[7] ?? '').split(';').map((s) => s.trim()).filter(Boolean);
  } else if (synMatch) {
    kind = 'synset_enrichment';
    synsetId = synMatch[1] ?? '';
    field = synMatch[2] ?? 'definition';
    reason = synMatch[3] ?? '';
    question = synMatch[4] ?? '';
  } else if (unlinkedMatch) {
    kind = 'unlinked_mention';
    targetRef = unlinkedMatch[1] ?? '';
    term = targetRef;
    depth = Number(unlinkedMatch[2] ?? 0) || 0;
    linksTo = (unlinkedMatch[3] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    question = unlinkedMatch[4] ?? '';
  } else if (tbdMatch) {
    kind = 'tbd_field';
    field = tbdMatch[1] ?? '';
    question = tbdMatch[2] ?? '';
  } else if (contraMatch) {
    kind = 'contradiction';
    targetRef = contraMatch[1] ?? '';
    term = contraMatch[2] ?? targetRef;
    question = contraMatch[3] ?? '';
  } else if (ymirMatch) {
    kind = 'ymir_proposal';
    targetRef = ymirMatch[1] ?? '';
    term = `${ymirMatch[4] || 'v?'} (${ymirMatch[2] || 'propose_only'}/${ymirMatch[3] || 'pending'})`;
    source = 'ymir';
    question = ymirMatch[5] || msg;
  } else if (garMatch) {
    kind = 'gar_ask';
    targetRef = garMatch[1] ?? '';
    term = garMatch[1] ?? 'gar_clue';
    source = 'gar';
    question = garMatch[5] || msg;
  } else {
    question = msg;
  }

  const world = state.engine.store.getWorld('default');
  const targetCard = w?.targetNuid ? world.cards.get(w.targetNuid) : undefined;
  let templateTitle = '';
  let fieldDescription = '';
  let cardSig = targetCard?.sig ?? null;

  if (targetCard && field && (kind === 'missing_sig_field' || kind === 'tbd_field')) {
    const ownerTpl = templateId || targetCard.templateId || targetCard.sig;
    const tplObj = getTemplateById(ownerTpl) ?? getDefaultTemplateForSig(targetCard.sig);
    templateId = templateId || tplObj?.id || targetCard.sig;
    templateTitle = tplObj?.title ?? templateId;
    const resolved = resolveTemplateField(ownerTpl, field);
    if (resolved) {
      fieldLabel = fieldLabel || resolved.field.label;
      fieldType = fieldType || resolved.field.type;
      fieldDescription = resolved.field.description ?? '';
      if (linksTo.length === 0 && resolved.field.links_to?.length) {
        linksTo = [...resolved.field.links_to];
      }
      if (examples.length === 0 && resolved.field.examples?.length) {
        examples = resolved.field.examples.slice(0, 3);
      }
      if (!question && resolved.field.questions?.length) {
        question = resolved.field.questions[0];
      }
    }
  }

  let synsetLemma = '';
  let synsetPos = '';
  let synsetSig = '';
  if (kind === 'synset_enrichment' && synsetId) {
    const syn = getDefaultYggdrasilLexicon().getSynset(synsetId);
    if (syn) {
      synsetLemma = syn.lemma;
      synsetPos = syn.pos;
      synsetSig = syn.sig;
      term = syn.lemma;
      contextProse = syn.gloss;
    } else {
      term = synsetId;
    }
  }

  return {
    id: w.id,
    kind,
    term,
    field,
    fieldLabel: fieldLabel || field,
    fieldType: fieldType || 'text',
    templateId,
    templateTitle,
    fieldDescription,
    question,
    contextProse,
    frequency,
    source,
    synsetId,
    synsetPos,
    synsetSig,
    reason,
    targetRef,
    depth,
    linksTo,
    examples,
    cardSig,
    targetNuid: w.targetNuid ?? null,
    targetTitle: targetCard?.title ?? (synsetLemma || null),
    actor: w.actor,
    tick: w.tick,
    dismissed: Boolean(w.dismissed),
    questionSource: qsrcMatch?.[1] || 'catalog',
    message: msg,
    stagedProposal: state.stagedWhisperProposals.get(w.id) ?? null,
  };
}

function getActiveParsedWhispers() {
  const raw = state.engine.queries.whispers.list({ includeDismissed: false });
  return raw.map(parseWhisperRecord).reverse();
}

function publishYmirDualQueueRecords(dual) {
  if (!dual) return;
  const world = state.engine.store.getWorld('default');
  const existingIdx = state.ymirQueue.findIndex((q) => q.id === dual.ymirQueueRecord.id);
  if (existingIdx >= 0) state.ymirQueue[existingIdx] = dual.ymirQueueRecord;
  else state.ymirQueue.unshift(dual.ymirQueueRecord);

  const mw = dual.mainWhisperRecord;
  world.whispers.set(mw.id, {
    id: mw.id,
    targetNuid: mw.targetNuid,
    message: mw.message,
    actor: 'ymir:organ',
    tick: world.tick,
    dismissed: false,
  });
}

function getEffectiveYmirDirectives() {
  const dirs = state.ymirAppliedDirectives ?? [];
  const merged = {
    rumorTbdSinkMilli: 200,
    confidenceCapMilli: 780,
    maxFocusShareMilli: 300,
    coherenceAuditThresholdMilli: 650,
  };
  for (const d of dirs) {
    if (!d) continue;
    if (Number.isFinite(d.rumorTbdSinkMilli)) merged.rumorTbdSinkMilli = d.rumorTbdSinkMilli;
    if (Number.isFinite(d.confidenceCapMilli)) merged.confidenceCapMilli = d.confidenceCapMilli;
    if (Number.isFinite(d.maxFocusShareMilli)) merged.maxFocusShareMilli = d.maxFocusShareMilli;
    if (Number.isFinite(d.coherenceAuditThresholdMilli)) merged.coherenceAuditThresholdMilli = d.coherenceAuditThresholdMilli;
  }
  return merged;
}

function runYmirOrganCycleStep(options = {}) {
  const world = state.engine.store.getWorld('default');
  const rawGaps = state.engine.queries.tbd.epistemicGaps({ observer: 'creator:odin', role: 'creator', maxTotal: 15 });
  const calDrive = state.ymirCalibrationTally.computeCalibrationGapDrive();
  const curiosityMilli = Math.min(
    1000,
    Math.max(
      rawGaps.missingTemplateFields.length * 140 + rawGaps.unlinkedMentions.length * 90,
      Number(options.drives?.curiosity ?? 0),
    ),
  );
  const drives = {
    curiosity: Number.isFinite(Number(options.drives?.curiosity)) ? Number(options.drives.curiosity) : curiosityMilli,
    coherence: Number.isFinite(Number(options.drives?.coherence))
      ? Number(options.drives.coherence)
      : state.stagedSynthesisProposals.size * 200,
    rest: Number.isFinite(Number(options.drives?.rest)) ? Number(options.drives.rest) : 150,
    calibration_gap: Number.isFinite(Number(options.drives?.calibration_gap))
      ? Number(options.drives.calibration_gap)
      : calDrive.intensityMilli,
  };
  const traces = Array.isArray(options.traces)
    ? options.traces
    : [
      ...(drives.calibration_gap > 0
        ? [{ id: 'want_cal', drive: 'calibration_gap', intensityMilli: drives.calibration_gap, traceRef: calDrive.traceReason, evidenceSummary: 'Calibration gap drive' }]
        : []),
      ...(drives.curiosity > 0
        ? [{ id: 'want_cur', drive: 'curiosity', intensityMilli: drives.curiosity, traceRef: `gaps:${rawGaps.missingTemplateFields.length + rawGaps.unlinkedMentions.length}`, evidenceSummary: 'Epistemic gap scan' }]
        : []),
      ...(drives.coherence > 0
        ? [{ id: 'want_coh', drive: 'coherence', intensityMilli: drives.coherence, traceRef: `synth:${state.stagedSynthesisProposals.size}`, evidenceSummary: 'Synthesis coherence tension' }]
        : []),
    ];

  const stepRes = state.ymirOrgan.stepMood(drives, traces, { proposalResolved: Boolean(options.proposalResolved) });
  let proposalOutcome = null;
  if (
    options.autoDraft !== false &&
    stepRes.selection.shouldDraft &&
    (stepRes.moodAfter === 'Curious' || stepRes.moodAfter === 'Focused')
  ) {
    const selectedDrive = stepRes.selection.selectedDrive ?? 'curiosity';
    let focalNuid;
    let gapTerm;
    let tensionA;
    let tensionB;

    if (selectedDrive === 'curiosity') {
      const topUnlinked = rawGaps.unlinkedMentions[0];
      const topMissing = rawGaps.missingTemplateFields[0];
      gapTerm = topUnlinked?.term ?? topMissing?.title;
      focalNuid = topUnlinked?.nuid ?? topMissing?.nuid;
    } else if (selectedDrive === 'coherence') {
      const visibleCards = [];
      for (const c of world.cards.values()) {
        if (!c.deleted) visibleCards.push(c);
        if (visibleCards.length >= 120) break;
      }
      const clusters = discoverSynthesizableClusters({
        cards: visibleCards,
        links: world.links,
        whispers: Array.from(world.whispers.values()).filter((w) => !w.dismissed),
        lexicon: state.yggdrasilLexicon,
        maxClusters: 2,
      });
      if (clusters[0]) {
        tensionA = clusters[0].nodeTitles?.[0];
        tensionB = clusters[0].nodeTitles?.[1];
        focalNuid = clusters[0].nodeNuids?.[0];
      }
    }

    const effectiveDirs = getEffectiveYmirDirectives();
    const boundedShare = Math.min(
      stepRes.selection.attentionShareMilli,
      effectiveDirs.maxFocusShareMilli ?? 300,
    );
    const draftLoreScript = options.draftLoreScript !== undefined
      ? String(options.draftLoreScript)
      : buildYmirLoreScriptDraft({
        drive: selectedDrive,
        attentionShareMilli: boundedShare,
        traceRef: stepRes.selection.selectedTrace?.traceRef,
        gapTerm,
        tensionA,
        tensionB,
        calibrationHitMilli: Math.max(100, 1000 - calDrive.intensityMilli),
      });

    const proposalId = `ymir-tick-${state.ymirOrgan.tick}-${selectedDrive}`;
    const verdict = runYmirDraftInSandbox(state.engine, draftLoreScript, {
      worldId: 'default',
      seed: state.ymirOrgan.seed,
      ...(focalNuid ? { focalNuid } : {}),
    });
    const rec = state.ymirOrgan.recordDraftEvaluation({
      proposalId,
      wantId: stepRes.selection.selectedTrace?.id ?? selectedDrive,
      traceRef: stepRes.selection.selectedTrace?.traceRef ?? 'ymir:tick',
      attentionShareMilli: stepRes.selection.attentionShareMilli,
      draftLoreScript,
      sandboxId: verdict.sandboxId,
      hardVerifier: 'sealed_key',
      kitScores: verdict.kitScores,
      promisePassed: verdict.promisePassed,
      secrecyPassed: verdict.secrecyPassed,
      deterministic: verdict.deterministic,
      improvedOverBaseline: verdict.improvedOverBaseline,
      failureReason: verdict.passed ? undefined : verdict.reason,
      ...(focalNuid ? { targetNuid: focalNuid } : {}),
    });
    if (rec.accepted && rec.dualQueue) {
      publishYmirDualQueueRecords(rec.dualQueue);
    }
    proposalOutcome = rec;
  }

  return { step: stepRes, proposalOutcome };
}

let inwardLinkAdjCache = null;

function getLinksByCardNuid(world) {
  if (!world || !Array.isArray(world.links)) return new Map();
  const links = world.links;
  const linksLen = links.length;
  const lastLinkId = linksLen > 0 ? String(links[linksLen - 1]?.id ?? '') : '';
  const tick = Number(world.tick ?? 0);
  if (
    inwardLinkAdjCache &&
    inwardLinkAdjCache.world === world &&
    inwardLinkAdjCache.linksRef === links &&
    inwardLinkAdjCache.linksLen === linksLen &&
    inwardLinkAdjCache.lastLinkId === lastLinkId &&
    inwardLinkAdjCache.tick === tick
  ) {
    return inwardLinkAdjCache.byNuid;
  }
  const byNuid = new Map();
  for (let i = 0; i < linksLen; i += 1) {
    const l = links[i];
    if (!l) continue;
    if (l.sourceNuid) {
      let arr = byNuid.get(l.sourceNuid);
      if (!arr) {
        arr = [];
        byNuid.set(l.sourceNuid, arr);
      }
      arr.push(l);
    }
    if (l.targetNuid && l.targetNuid !== l.sourceNuid) {
      let arr = byNuid.get(l.targetNuid);
      if (!arr) {
        arr = [];
        byNuid.set(l.targetNuid, arr);
      }
      arr.push(l);
    }
  }
  inwardLinkAdjCache = { world, linksRef: links, linksLen, lastLinkId, tick, byNuid };
  return byNuid;
}

function normalizeLookupPhrase(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectIncidentRelationStrings(world, adjMap, card, maxRels = 6) {
  const rels = [];
  const incident = adjMap.get(card.nuid) ?? [];
  for (let i = 0; i < incident.length; i += 1) {
    const l = incident[i];
    if (l.sourceNuid === card.nuid) {
      const tgt = world.cards.get(l.targetNuid);
      if (tgt && !tgt.deleted) rels.push(`${l.relationshipType} ${tgt.title}`);
    } else if (l.targetNuid === card.nuid) {
      const src = world.cards.get(l.sourceNuid);
      if (src && !src.deleted) rels.push(`${src.title} ${l.relationshipType}`);
    }
    if (rels.length >= maxRels) break;
  }
  return rels;
}

function gatherInwardMentionsForTerm(world, rawTerm, extraContext = '') {
  const termLow = String(rawTerm ?? '').trim().toLowerCase();
  const termNorm = normalizeLookupPhrase(rawTerm);
  if (!termLow && !termNorm) return [];
  const termUnder = termNorm.replace(/\s+/g, '_');
  const termMatches = (textLow) =>
    Boolean(textLow) &&
    (textLow.includes(termLow) ||
      (termNorm !== termLow && textLow.includes(termNorm)) ||
      (termUnder !== termLow && textLow.includes(termUnder)));

  const adjMap = getLinksByCardNuid(world);
  const exactCardHits = [];
  const proseCardHits = [];
  const seen = new Set();

  for (const card of world.cards.values()) {
    if (!card || card.deleted || card.nuid === ROOT_ANCHOR_NUID) continue;
    const titleLow = String(card.title ?? '').toLowerCase();
    const titleNorm = normalizeLookupPhrase(card.title);
    const contentStr = String(card.content ?? '');
    const contentLow = contentStr.toLowerCase();
    const fieldAliases = typeof card.fields?.aliases === 'string'
      ? card.fields.aliases.split('|').map((a) => a.trim()).filter(Boolean)
      : [];
    const cardAliases = Array.isArray(card.aliases) ? [...card.aliases, ...fieldAliases] : fieldAliases;
    const exactAliasHit = cardAliases.some((a) => {
      const aNorm = normalizeLookupPhrase(a);
      return aNorm === termNorm || String(a).trim().toLowerCase() === termLow;
    });
    const exactTitleHit = titleLow === termLow || titleNorm === termNorm || titleLow === termUnder;
    const partialHit =
      termMatches(titleLow) ||
      termMatches(contentLow) ||
      cardAliases.some((a) => termMatches(String(a).toLowerCase()));
    if (!exactTitleHit && !exactAliasHit && !partialHit) continue;
    if (exactTitleHit || exactAliasHit) exactCardHits.push({ card, contentStr, cardAliases });
    else proseCardHits.push({ card, contentStr, cardAliases });
  }

  const mentions = [];
  for (const hit of [...exactCardHits, ...proseCardHits]) {
    if (mentions.length >= 6) break;
    const key = `card:${hit.card.nuid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    mentions.push({
      sourceId: hit.card.nuid,
      title: hit.card.title,
      snippet: hit.contentStr.replace(/\s+/g, ' ').trim().slice(0, 220),
      relations: collectIncidentRelationStrings(world, adjMap, hit.card, 6),
      aliases: hit.cardAliases,
    });
  }

  for (const mem of world.memories ?? []) {
    if (mentions.length >= 8) break;
    const text = String(mem.summary ?? mem.content ?? '');
    if (!termMatches(text.toLowerCase())) continue;
    const key = `mem:${mem.id ?? mentions.length}`;
    if (seen.has(key)) continue;
    seen.add(key);
    mentions.push({
      sourceId: key,
      snippet: text.replace(/\s+/g, ' ').trim().slice(0, 220),
    });
  }

  const trimmedExtra = String(extraContext ?? '').trim();
  if (trimmedExtra && mentions.length < 8) {
    const isBareQueryEcho =
      /^(?:do\s+you\s+(?:know|understand)\s+)?(?:what\s+(?:is|are|does)|learn|define|teach\s+yourself)\b/i.test(trimmedExtra) &&
      trimmedExtra.length <= termLow.length + 36;
    if (!isBareQueryEcho) {
      mentions.push({
        sourceId: 'whisper:context',
        snippet: trimmedExtra.replace(/\s+/g, ' ').trim().slice(0, 220),
      });
    }
  }
  return mentions;
}

function extractWhatIsOrLearnPhrase(rawMsg, turnIntent) {
  if (turnIntent?.intent === 'tool_request') return null;
  if (turnIntent?.intent === 'concept_query' && turnIntent.targetPhrase) {
    return { kind: 'what_is', phrase: String(turnIntent.targetPhrase).trim() };
  }
  const candidates = Array.from(
    new Set([String(turnIntent?.strippedQuery ?? '').trim(), String(rawMsg ?? '').trim()].filter(Boolean)),
  );
  for (const candidate of candidates) {
    const learnMatch =
      /^(?:learn|define|teach\s+yourself)\s+(?:(?:a|an|the)\s+)?([^?!.\n]{2,64}?)[?!.\s]*$/i.exec(candidate);
    if (learnMatch && learnMatch[1]) {
      const phrase = learnMatch[1].trim().replace(/\s+/g, ' ');
      const words = phrase.split(' ').filter(Boolean);
      if (words.length >= 1 && words.length <= 4 && !/\b[a-zA-Z]+-\d+[a-zA-Z0-9]*\b/.test(phrase)) {
        return { kind: 'explicit_learn', phrase };
      }
    }
    const whatMatch =
      /^(?:do\s+you\s+(?:know|understand)\s+)?what\s+(?:is|are)\s+(?:(?:a|an|the)\s+)?([^?!.\n]{2,64}?)(?:\s+(?:is|are))?(?:\s+now)?[?!.\s]*$/i.exec(candidate) ??
      /^what\s+does\s+(?:(?:a|an|the)\s+)?([^?!.\n]{2,64}?)\s+mean[?!.\s]*$/i.exec(candidate);
    if (whatMatch && whatMatch[1]) {
      const phrase = whatMatch[1].trim().replace(/\s+/g, ' ');
      const words = phrase.split(' ').filter(Boolean);
      if (
        words.length >= 1 &&
        words.length <= 4 &&
        !/\bof\b/i.test(phrase) &&
        !/\b[a-zA-Z]+-\d+[a-zA-Z0-9]*\b/.test(phrase)
      ) {
        return { kind: 'what_is', phrase };
      }
    }
  }
  return null;
}

function lookupVaultAndConceptInward(world, phrase, { message = '', observer = 'creator:odin', role = 'creator' } = {}) {
  const cleanPhrase = String(phrase ?? '').trim();
  const normPhrase = normalizeLookupPhrase(cleanPhrase);
  const tLemma = normPhrase.replace(/\s+/g, '_');
  const cards = [];
  const pushVisibleCard = (c) => {
    if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID) return;
    if (cards.some((existing) => existing.nuid === c.nuid)) return;
    const vis = state.engine.queries.card.get({ nuid: c.nuid, observer, role });
    if (vis && !vis.deleted) cards.push(vis);
  };

  if (cleanPhrase) {
    pushVisibleCard(findCardByRef(world, formatConceptId(tLemma, 1)));
    pushVisibleCard(findCardByRef(world, cleanPhrase));
    for (const c of world.cards.values()) {
      if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID) continue;
      const titleNorm = normalizeLookupPhrase(c.title);
      const aliasList = [
        ...(Array.isArray(c.aliases) ? c.aliases : []),
        ...(typeof c.fields?.aliases === 'string' ? c.fields.aliases.split('|') : []),
      ];
      const aliasExact = aliasList.some((a) => normalizeLookupPhrase(a) === normPhrase);
      if (titleNorm === normPhrase || aliasExact) {
        pushVisibleCard(c);
      }
    }
  }

  const lex = getDefaultYggdrasilLexicon();
  const synsets = [];
  if (tLemma) {
    const prof = lex.lookupWordProfile(tLemma, { contextText: message || cleanPhrase });
    if (prof) synsets.push(prof);
  }
  const inwardMentions = gatherInwardMentionsForTerm(world, cleanPhrase, '');
  return { cards, synsets, inwardMentions };
}

function dismissLexicalWhisperForTerm(rawTerm, actor = 'creator:odin') {
  const clean = String(rawTerm ?? '').trim().toLowerCase();
  if (!clean) return false;
  const wid = `whisper:lex:${clean}`;
  const world = state.engine.store.getWorld('default');
  state.stagedWhisperProposals.delete(wid);
  const existing = world.whispers.get(wid);
  if (existing && !existing.dismissed) {
    return state.engine.commands.whisper.dismiss({ actor, whisperId: wid });
  }
  return false;
}

function harvestWhispersFromText(
  text,
  { targetNuid = undefined, maxNew = 8, observer = 'yggdrasil:gap-scanner', allowReviveDismissed = false } = {},
) {
  const cleanText = String(text ?? '').trim();
  if (!cleanText || !state?.engine) return [];
  const world = state.engine.store.getWorld('default');
  if (targetNuid && isSystemProtectedCard(world.cards.get(targetNuid))) return [];
  const lexicon = getDefaultYggdrasilLexicon();
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const created = [];
  const sentences = segmentProseSentences(cleanText).slice(0, 24);
  for (const sent of sentences) {
    if (created.length >= maxNew || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const rawToks = stripContractionsForScan(sent)
      .toLowerCase()
      .replace(/@[a-z_]+(?::[a-z0-9_.-]+)?/gi, ' ')
      .split(/[^a-z]+/)
      .filter((t) => /^[a-z][a-z-]{2,26}$/.test(t) && !CHAT_STOPWORDS.has(t) && !/(.)\1{2,}/.test(t) && /[aeiouy]/.test(t));
    for (const tok of rawToks) {
      if (created.length >= maxNew || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
      if (EXTRA_NON_CONTENT_WORDS.has(tok)) continue;
      if (isReservedSigOrSystemRef(tok, { strictUppercaseSig: false })) continue;
      if (isLikelyTypoOfKnownWord(tok, lexicon)) continue;
      const wid = `whisper:lex:${tok}`;
      const existing = world.whispers.get(wid);
      if (existing && (!existing.dismissed || !allowReviveDismissed)) continue;
      if (lexicon.lookupWordProfile(tok, { contextText: sent })) continue;
      if (findCardByRef(world, tok)) continue;
      const gap = lexicon.detectLexicalKnowledgeGap(tok, { contextText: sent });
      if (!gap.isGap) continue;
      const q = escapeWhisperAttr(gap.tbdQuestions?.[0] ?? `Define "${tok}" for Yggdrasil`, 140);
      const ctx = escapeWhisperAttr(sent, 200);
      const raised = state.engine.commands.whisper.raise({
        id: wid,
        actor: observer,
        ...(targetNuid ? { targetNuid } : {}),
        message: `[LEXICAL_GAP] term="${tok}" | question="${q}" | context="${ctx}" | source="chat"`,
      });
      activeCount += 1;
      created.push(parseWhisperRecord(raised));
    }
  }
  return created;
}

function synthesizeVaultCuriosityQuestionForCard(
  world,
  visibleCards,
  card,
  gap,
  { observer = 'creator:odin', role = 'creator', seed = undefined } = {},
) {
  const fallback = String(gap?.fallbackQuestion ?? '').trim();
  if (!card || card.deleted || !Array.isArray(visibleCards) || visibleCards.length === 0) {
    return { question: fallback, questionSource: 'catalog', grounded: false, patternId: null, referencedTitles: [] };
  }
  const visibleNuidSet = new Set(visibleCards.map((c) => c.nuid));
  if (!visibleNuidSet.has(card.nuid)) {
    return { question: fallback, questionSource: 'catalog', grounded: false, patternId: null, referencedTitles: [] };
  }
  const authorClearance = isAuthorObserver(observer, role);
  const toRef = (c) => ({
    nuid: c.nuid,
    title: c.title,
    sig: c.sig,
    tags: c.tags,
    sourceDoc: typeof c.fields?.source_doc === 'string' ? c.fields.source_doc : undefined,
    sourceDocs: typeof c.fields?.source_docs === 'string' ? c.fields.source_docs.split('|') : undefined,
    fields: c.fields,
    content: c.content,
  });
  const candidateRefs = [];
  for (const vc of visibleCards) {
    if (!vc || vc.deleted || vc.nuid === card.nuid) continue;
    if (String(vc.sig || '').toUpperCase() === 'RUNE') continue;
    candidateRefs.push(toRef(vc));
  }
  const visibleLinks = [];
  for (const l of world.links ?? []) {
    if (l.isSecret && !authorClearance) continue;
    if (!visibleNuidSet.has(l.sourceNuid) || !visibleNuidSet.has(l.targetNuid)) continue;
    visibleLinks.push({
      sourceNuid: l.sourceNuid,
      targetNuid: l.targetNuid,
      relationshipType: l.relationshipType,
      axis: l.axis,
    });
  }
  const res = synthesizeCuriosityQuestion({
    card: toRef(card),
    candidateCards: candidateRefs,
    links: visibleLinks,
    gap,
    seed: seed ?? `${card.nuid}:${gap?.fieldKey ?? gap?.targetRef ?? gap?.kind ?? 'gap'}`,
  });
  return {
    question: res.question || fallback,
    questionSource: res.grounded ? 'tracery' : 'catalog',
    grounded: res.grounded,
    patternId: res.patternId,
    referencedTitles: res.referencedTitles,
  };
}

function harvestTbdFieldWhispers(observer = 'creator:odin', role = 'creator', maxNew = 12, targetNuid = undefined) {
  if (!state?.engine) return [];
  const world = state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const visibleCards = state.engine.queries.card.list({ observer, role });
  const frontier = state.engine.queries.tbd.frontier({ observer, role });
  const created = [];
  for (const item of frontier) {
    if (created.length >= maxNew || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    if (targetNuid && item.nuid !== targetNuid) continue;
    const wid = `whisper:tbd:${item.nuid}:${item.field}`;
    const sigWid = `whisper:sig:${item.nuid}:${item.field}`;
    if (world.whispers.has(wid) || world.whispers.has(sigWid)) continue;
    const targetCard = world.cards.get(item.nuid);
    const qInfo = synthesizeVaultCuriosityQuestionForCard(
      world,
      visibleCards,
      targetCard,
      {
        kind: 'tbd_field',
        fieldKey: item.field,
        fieldLabel: item.field,
        fallbackQuestion: item.question ?? `Resolve [TBD] field "${item.field}"`,
      },
      { observer, role, seed: wid },
    );
    const q = escapeWhisperAttr(qInfo.question || item.question || `Resolve [TBD] field "${item.field}"`, 180);
    const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
    const raised = state.engine.commands.whisper.raise({
      id: wid,
      actor: 'odin:tbd-frontier',
      targetNuid: item.nuid,
      message: `[TBD_FIELD] field="${escapeWhisperAttr(item.field, 80)}" | question="${q}"${qsrcTag}`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

const IGNORED_SLEEP_SIG_FIELDS = new Set([
  'status',
  'confidence_milli',
  'source_doc',
  'source_docs',
  'source_tier',
  'source_start',
  'source_end',
  'independent_sources',
  'cpt_counterexamples',
  'cpt_not_to_be_confused_with',
  'cpt_open_questions_debates',
  'cpt_origin',
  'mention_count',
  'domain_pack',
  'domain_category',
  'merge_candidates',
  'rejected_merge_candidates',
  'sleep_context_cues',
  'sleep_context_summary',
  'sleep_confidence_log',
]);

function isIgnoredSleepSigField(fieldKey) {
  return IGNORED_SLEEP_SIG_FIELDS.has(String(fieldKey ?? '').trim().toLowerCase());
}

function collectEntityAndSourceExclusionTerms(world) {
  const phrases = new Set();
  const singleTokens = new Set();
  if (!world) return { phrases, singleTokens };
  for (const card of world.cards.values()) {
    if (!card || card.deleted || card.nuid === ROOT_ANCHOR_NUID) continue;
    const isBox = Boolean(card.tags?.includes('source-box') || card.fields?.odin_container_kind === 'source_box');
    const sig = String(card.sig || card.type || '').toUpperCase();
    const isProperEntity =
      isBox ||
      ['PER', 'CHA', 'LOC', 'ORG', 'REF', 'PRJ'].includes(sig) ||
      Boolean(card.tags?.includes('odin-task'));
    if (!isProperEntity) continue;
    const title = String(card.title ?? '').trim();
    if (!title) continue;
    phrases.add(title.toLowerCase());
    if (card.fields?.source_doc) phrases.add(String(card.fields.source_doc).trim().toLowerCase());
    for (const part of title.toLowerCase().replace(/[’']s\b/gi, '').split(/[^a-z]+/)) {
      if (part.length >= 3 && (isBox || /^[A-Z]/.test(title))) {
        singleTokens.add(part);
        singleTokens.add(`${part}s`);
      }
    }
  }
  return { phrases, singleTokens };
}

function buildMissingSigExcludeSet(world, { includeAlreadyEstablished = false } = {}) {
  const excludeSet = new Set();
  if (!world) return excludeSet;
  for (const w of world.whispers.values()) {
    const msg = String(w.message ?? '');
    const m = /^\[(?:SIG_FIELD|TBD_FIELD)\][^|]*\bfield="([^"]+)"/i.exec(msg) || /\bfield="([^"]+)"/i.exec(msg);
    const target = w.targetNuid || (/^whisper:(?:sig|tbd):([^:]+):/i.exec(w.id)?.[1] ?? '');
    const fKey = m?.[1] || (/^whisper:(?:sig|tbd):[^:]+:(.+)$/i.exec(w.id)?.[1] ?? '');
    if (target && fKey) {
      excludeSet.add(`${target.toLowerCase()}::${fKey.toLowerCase()}`);
    }
  }
  if (includeAlreadyEstablished) {
    // Also skip any card that already has a contradiction whisper only if explicitly requested;
    // epistemicGapScanner already skips all non-empty non-[TBD] populated fields.
  }
  return excludeSet;
}

function harvestMissingSigFieldWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxPerCard = 4, maxTotal = 20, targetNuid = undefined, preferNuids = undefined } = {},
) {
  if (!state?.engine) return [];
  const world = state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const visibleCards = state.engine.queries.card.list({ observer, role });
  const excludeCardFieldKeys = buildMissingSigExcludeSet(world);
  const preferList = [];
  if (Array.isArray(preferNuids)) {
    for (const id of preferNuids) preferList.push(id);
  }
  for (const t of listTaskCards(world)) {
    if (t.status !== 'running' && t.status !== 'planned') continue;
    for (const boxId of t.scopeBoxes ?? []) preferList.push(boxId);
  }
  for (const b of listSourceBoxes(world)) {
    for (const c of visibleCards) {
      if (c.parentPlaceNuid === b.nuid) {
        preferList.push(c.nuid);
        if (preferList.length >= 60) break;
      }
    }
    if (preferList.length >= 60) break;
  }

  const scanOffset = !targetNuid ? (state.sigFieldScanOffset ?? 0) : 0;
  const scan = state.engine.queries.tbd.epistemicGaps({
    observer,
    role,
    ...(targetNuid ? { targetNuid } : {}),
    maxPerCard,
    maxTotal,
    excludeCardFieldKeys,
    ...(preferList.length > 0 ? { preferNuids: preferList } : {}),
    offset: scanOffset,
  });
  if (!targetNuid && visibleCards.length > 0) {
    state.sigFieldScanOffset = (scanOffset + Math.max(5, maxTotal * 2)) % Math.max(1, visibleCards.length);
  }
  const created = [];
  for (const gap of scan.missingTemplateFields) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    if (isIgnoredSleepSigField(gap.fieldKey)) continue;
    const wid = `whisper:sig:${gap.cardNuid}:${gap.fieldKey}`;
    const legacyWid = `whisper:tbd:${gap.cardNuid}:${gap.fieldKey}`;
    if (world.whispers.has(wid) || world.whispers.has(legacyWid)) continue;
    const targetCard = world.cards.get(gap.cardNuid);
    const fallbackQ = gap.questions?.[0] ?? `Provide ${gap.fieldLabel} for ${gap.cardTitle}.`;
    const qInfo = synthesizeVaultCuriosityQuestionForCard(
      world,
      visibleCards,
      targetCard,
      {
        kind: 'missing_sig_field',
        fieldKey: gap.fieldKey,
        fieldLabel: gap.fieldLabel,
        fallbackQuestion: fallbackQ,
      },
      { observer, role, seed: wid },
    );
    const q = escapeWhisperAttr(qInfo.question || fallbackQ, 200);
    const linksStr = escapeWhisperAttr((gap.linksTo ?? []).join(','), 80);
    const exStr = escapeWhisperAttr((gap.examples ?? []).slice(0, 2).join('; '), 120);
    const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
    const msg = `[SIG_FIELD] template="${escapeWhisperAttr(gap.templateId, 60)}" | field="${escapeWhisperAttr(gap.fieldKey, 80)}" | label="${escapeWhisperAttr(gap.fieldLabel, 80)}" | type="${gap.fieldType}" | question="${q}" | links="${linksStr}" | examples="${exStr}"${qsrcTag}`;
    const raised = state.engine.commands.whisper.raise({
      id: wid,
      actor: 'odin:sig-scanner',
      targetNuid: gap.cardNuid,
      message: msg,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

function harvestUnlinkedMentionWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxTotal = 10, targetNuid = undefined } = {},
) {
  if (!state?.engine) return [];
  const world = state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const visibleCards = state.engine.queries.card.list({ observer, role });
  const scan = state.engine.queries.tbd.epistemicGaps({
    observer,
    role,
    ...(targetNuid ? { targetNuid } : {}),
    maxTotal,
  });
  const created = [];
  for (const item of scan.unlinkedMentions) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const wid = `whisper:unlinked:${slugifyToken(item.targetRef)}`;
    if (world.whispers.has(wid)) continue;
    const sourceCard = world.cards.get(item.sourceNuid);
    const qInfo = synthesizeVaultCuriosityQuestionForCard(
      world,
      visibleCards,
      sourceCard,
      {
        kind: 'unlinked_mention',
        targetRef: item.targetRef,
        fallbackQuestion: item.question,
      },
      { observer, role, seed: wid },
    );
    const tSafe = escapeWhisperAttr(item.targetRef, 64);
    const qSafe = escapeWhisperAttr(qInfo.question || item.question, 200);
    const qsrcTag = qInfo.grounded ? ` | qsrc="tracery"` : '';
    const raised = state.engine.commands.whisper.raise({
      id: wid,
      actor: 'odin:frontier-mapper',
      targetNuid: item.sourceNuid,
      message: `[UNLINKED] target="${tSafe}" | depth="0" | links="" | question="${qSafe}"${qsrcTag}`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

function harvestSynsetEnrichmentWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxTotal = 10, includeIncompleteMeronyms = true } = {},
) {
  if (!state?.engine) return [];
  const world = state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const lexicon = getDefaultYggdrasilLexicon();
  const visibleCards = state.engine.queries.card.list({ observer, role });
  const scan = scanLexicalSeedAndGlossGaps(lexicon, visibleCards, {
    maxSynsetGaps: maxTotal * 2,
    maxGlossGaps: 0,
    includeSeedGlosses: false,
    includeVaultProse: false,
    includeIncompleteMeronyms,
  });
  const created = [];
  for (const gap of scan.synsetGaps) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const wid = `whisper:syn:${gap.synsetId}:${gap.field}`;
    if (world.whispers.has(wid)) continue;
    const qSafe = escapeWhisperAttr(gap.question, 200);
    const raised = state.engine.commands.whisper.raise({
      id: wid,
      actor: 'yggdrasil:synset-auditor',
      message: `[SYNSET_GAP] synset="${escapeWhisperAttr(gap.synsetId, 60)}" | field="${gap.field}" | reason="${gap.reason}" | question="${qSafe}"`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

function harvestSeededGlossClosureWhispers(
  observer = 'creator:odin',
  role = 'creator',
  { maxTotal = 15, includeSeedGlosses = true, includeVaultProse = true } = {},
) {
  if (!state?.engine) return [];
  const world = state.engine.store.getWorld('default');
  let activeCount = Array.from(world.whispers.values()).filter((w) => !w.dismissed).length;
  if (activeCount >= WHISPER_SAFETY.maxActiveWhispers) return [];

  const lexicon = getDefaultYggdrasilLexicon();
  const visibleCards = state.engine.queries.card.list({ observer, role });
  const { singleTokens: excludedEntityTokens } = collectEntityAndSourceExclusionTerms(world);
  const scan = scanLexicalSeedAndGlossGaps(lexicon, visibleCards, {
    maxSynsetGaps: 0,
    maxGlossGaps: maxTotal * 4,
    includeSeedGlosses,
    includeVaultProse,
  });
  const created = [];
  for (const gap of scan.glossClosureGaps) {
    if (created.length >= maxTotal || activeCount >= WHISPER_SAFETY.maxActiveWhispers) break;
    const termLow = String(gap.term ?? '').trim().toLowerCase();
    if (!termLow || excludedEntityTokens.has(termLow) || findCardByRef(world, termLow)) continue;
    const wid = `whisper:lex:${gap.term}`;
    if (world.whispers.has(wid)) continue;
    const qSafe = escapeWhisperAttr(gap.question, 180);
    const ctxSafe = escapeWhisperAttr(gap.sampleContext, 200);
    const srcSafe = escapeWhisperAttr(gap.sources.join('+'), 40);
    const raised = state.engine.commands.whisper.raise({
      id: wid,
      actor: 'yggdrasil:gloss-closure',
      message: `[LEXICAL_GAP] term="${gap.term}" | question="${qSafe}" | context="${ctxSafe}" | freq="${gap.frequency}" | source="${srcSafe}"`,
    });
    activeCount += 1;
    created.push(parseWhisperRecord(raised));
  }
  return created;
}

function setStagedWhisperProposal(whisperId, payload) {
  if (state.stagedWhisperProposals.size >= 150 && !state.stagedWhisperProposals.has(whisperId)) {
    const firstKey = state.stagedWhisperProposals.keys().next().value;
    if (firstKey) state.stagedWhisperProposals.delete(firstKey);
  }
  state.stagedWhisperProposals.set(whisperId, payload);
}

function buildGroundedEvidencePackForCard(
  world,
  card,
  { observer = 'creator:odin', role = 'creator', maxChars = 2400 } = {},
) {
  if (!world || !card) return { text: '', hasSubstantiveEvidence: false, sourceNuids: [] };
  const visibleSet = new Set(
    state.engine.queries.card.list({ worldId: 'default', observer, role }).map((c) => c.nuid),
  );
  const isAuthor = role === 'creator' || String(observer).startsWith('creator:');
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

async function resolveSingleWhisperWithLm(whisperId, config) {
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
  const world = state.engine.store.getWorld('default');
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
    const prev = state.whisperQueueAttempted.get(whisperId);
    const isTransportError =
      /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|aborted|Loopback HTTP 5\d\d|Loopback HTTP 404/i.test(
        String(errorMsg ?? ''),
      );
    state.whisperQueueAttempted.set(whisperId, {
      status,
      error: String(errorMsg ?? status).slice(0, 180),
      at: new Date().toISOString(),
      attempts: (prev?.attempts ?? 0) + 1,
      transportError: isTransportError,
    });
    return isTransportError;
  };

  const startEpoch = sessionEpoch;
  whisperRunner.inFlight = true;
  whisperRunner.currentWhisperId = whisperId;
  whisperRunner.currentTerm = parsed.term || parsed.field || whisperId;
  whisperRunner.lastRunAt = new Date().toISOString();

  try {
    if (parsed.kind === 'lexical_gap' && parsed.term) {
      if (isReservedSigOrSystemRef(parsed.term, { strictUppercaseSig: false })) {
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        state.stagedWhisperProposals.delete(whisperId);
        state.whisperQueueAttempted.delete(whisperId);
        syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        return { ok: true, whisperId, term: parsed.term, status: 'reserved_term_dismissed' };
      }
      const lex = getDefaultYggdrasilLexicon();
      const stageOnly = approvalMode !== 'auto-commit';
      const worldForInward = state.engine.store.getWorld('default');
      const inwardMentions = gatherInwardMentionsForTerm(worldForInward, parsed.term, parsed.contextProse || '');
      const learned = await learnUnknownConceptLoop(parsed.term, {
        contextProse: parsed.contextProse || undefined,
        inwardMentions,
        endpointUrl,
        modelName,
        apiFormat,
        stageOnly,
        timeoutMs: 45_000,
      });
      if (sessionEpoch !== startEpoch) {
        return { ok: false, abortedBySessionSwitch: true, whisperId, status: 'aborted_session_switch', error: 'Session switched mid-flight' };
      }

      if (learned.status === 'already_known') {
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        state.stagedWhisperProposals.delete(whisperId);
        state.whisperQueueAttempted.delete(whisperId);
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
        state.whisperQueueAttempted.delete(whisperId);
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
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        state.stagedWhisperProposals.delete(whisperId);
        state.whisperQueueAttempted.delete(whisperId);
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
      const card = state.engine.queries.card.get({ nuid: parsed.targetNuid, observer: 'creator:odin', role: 'creator' });
      if (!card || isSystemProtectedCard(card) || (parsed.kind === 'missing_sig_field' && isLexicalConceptCard(card))) {
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        state.stagedWhisperProposals.delete(whisperId);
        state.whisperQueueAttempted.delete(whisperId);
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
      const preInwardMentions = gatherInwardMentionsForTerm(world, card.title, '');
      const hasInwardMentionText = preInwardMentions.some((m) => String(m.snippet ?? '').trim().length >= 20);
      if (!evidencePack.hasSubstantiveEvidence && !hasInwardMentionText) {
        const cardRev = `${card.updatedAt ?? ''}:${card.version ?? 0}:${(card.content ?? '').length}`;
        const errMsg = 'Insufficient Odin vault evidence for this field (awaiting user input or new source).';
        const prev = state.whisperQueueAttempted.get(whisperId);
        state.whisperQueueAttempted.set(whisperId, {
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

      const inwardFieldMentions = gatherInwardMentionsForTerm(world, card.title, '');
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
      const ctx = state.engine.queries.context.loreContext({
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
          const prev = state.whisperQueueAttempted.get(whisperId);
          state.whisperQueueAttempted.set(whisperId, {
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
      state.whisperQueueAttempted.delete(whisperId);
      if (state.extrapolationLedger && card.title && gapObj.fieldKey && resolved.suggestedValue) {
        state.extrapolationLedger.recordPrediction({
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
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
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
      if (sessionEpoch !== startEpoch) {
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
      state.whisperQueueAttempted.delete(whisperId);
      pushWhisperLog({ whisperId, term: `${syn.lemma}.${gapObj.field}`, status: 'staged_for_review', sig: syn.sig });
      return { ok: true, whisperId, status: 'staged_for_review', synsetId: syn.id };
    }

    if (parsed.kind === 'unlinked_mention' && parsed.targetRef) {
      const sourceCard = parsed.targetNuid
        ? state.engine.queries.card.get({ nuid: parsed.targetNuid, observer: 'creator:odin', role: 'creator' })
        : null;
      if (isReservedSigOrSystemRef(parsed.targetRef, { strictUppercaseSig: true }) || (sourceCard && isSystemProtectedCard(sourceCard))) {
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
        state.stagedWhisperProposals.delete(whisperId);
        state.whisperQueueAttempted.delete(whisperId);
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
      if (sessionEpoch !== startEpoch) {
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
      state.whisperQueueAttempted.delete(whisperId);
      pushWhisperLog({ whisperId, term: `[[${propTitle}]]`, status: 'staged_for_review', sig: propSig });
      return { ok: true, whisperId, status: 'staged_for_review', title: propTitle, sig: propSig };
    }

    if (parsed.kind === 'contradiction') {
      const targetCard = parsed.targetNuid
        ? state.engine.queries.card.get({ nuid: parsed.targetNuid, observer: 'creator:odin', role: 'creator' })
        : findCardByRef(world, parsed.targetRef || parsed.term);
      if (!targetCard) {
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId });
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
      if (sessionEpoch !== startEpoch) {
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
      state.whisperQueueAttempted.delete(whisperId);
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

function whisperAutoPriority(w) {
  if (w.kind === 'missing_sig_field' || w.kind === 'tbd_field') return 300;
  if (w.kind === 'synset_enrichment') return 220;
  if (w.kind === 'lexical_gap') return 100 + Math.min(90, (w.frequency || 0) * 5);
  if (w.kind === 'unlinked_mention') return 50;
  if (w.kind === 'contradiction') return 40;
  return 0;
}

function pickNextAutoWhisper() {
  const q = buildGroupedWhisperQueue();
  return q.mainQueue[0] ?? null;
}

function scheduleNextAutoWhisper(delayMs) {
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
      state.whisperQueueAttempted.delete(nextW.id);
      whisperRunner.succeededInRun += 1;
      whisperRunner.consecutiveErrors = 0;
    } else {
      const prevAtt = state.whisperQueueAttempted.get(nextW.id);
      const isTransportErr =
        res.transportError === true ||
        /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|aborted|Loopback HTTP 5\d\d|Loopback HTTP 404/i.test(
          String(res.error ?? ''),
        );
      state.whisperQueueAttempted.set(nextW.id, {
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

const WHISPER_BAD_HYPERNYMS = new Set([
  'and', 'or', 'but', 'nor', 'yet', 'so', 'for', 'of', 'in', 'on', 'to', 'at', 'by', 'from', 'as', 'with',
  'into', 'onto', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'the', 'a', 'an', 'this', 'that', 'these',
  'those', 'it', 'its', 'they', 'them', 'their', 'we', 'he', 'she', 'who', 'which', 'what', 'type', 'kind', 'sort',
  'form', 'item', 'thing', 'word', 'category', 'concept',
]);
const CLOSED_CLASS_WHISPER_POS = new Set(['PRON', 'ADP', 'CONJ', 'DET', 'INTJ', 'ADV']);

function isDisallowedWhisperHypernym(cleanHyp, pos, lexicon) {
  if (!cleanHyp || WHISPER_BAD_HYPERNYMS.has(cleanHyp)) return true;
  if (!CLOSED_CLASS_WHISPER_POS.has(pos)) {
    const syns = lexicon.lookupSynsetsForWord(cleanHyp);
    if (syns.length > 0 && syns.every((s) => CLOSED_CLASS_WHISPER_POS.has(s.pos))) {
      return true;
    }
  }
  return false;
}

function validateWhisperWithProprioception(staged, mergedProposal, lexicon = getDefaultYggdrasilLexicon()) {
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

function approveStagedWhisperById(wid, { override = null, observer = 'creator:odin' } = {}) {
  const staged = state.stagedWhisperProposals.get(wid);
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
    state.stagedWhisperProposals.delete(wid);
    state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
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
    const world = state.engine.store.getWorld('default');
    if (!world.cards.has(p.targetNuid)) {
      return { ok: false, error: `Target card "${p.targetNuid}" no longer exists` };
    }
    const targetOwnerCard = world.cards.get(p.targetNuid);
    const fromLmModel = staged.mode === 'loopback-slm';
    state.engine.commands.card.update({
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
    if (state.extrapolationLedger && (targetOwnerCard?.title ?? p.targetTitle)) {
      state.extrapolationLedger.recheckPredictionsAgainstTriples(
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
          state.engine.commands.link.create({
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
          state.engine.commands.whisper.raise({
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

    state.stagedWhisperProposals.delete(wid);
    state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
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
    const world = state.engine.store.getWorld('default');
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
    state.stagedWhisperProposals.delete(wid);
    state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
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
    const world = state.engine.store.getWorld('default');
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
      state.engine.commands.card.create({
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
      state.engine.commands.link.create({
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
    state.stagedWhisperProposals.delete(wid);
    state.whisperQueueAttempted.delete(wid);
    state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
    return {
      ok: true,
      mutatedVault: true,
      mutatedLexicon: false,
      approvedItem: { whisperId: wid, kind: 'unlinked_mention', nuid: targetNuid, sig: safeSig },
    };
  }

  if (staged.kind === 'contradiction') {
    const p = { ...staged.proposal, ...ov };
    const world = state.engine.store.getWorld('default');
    const card = p.targetNuid ? world.cards.get(p.targetNuid) : null;
    if (!card) {
      state.stagedWhisperProposals.delete(wid);
      state.whisperQueueAttempted.delete(wid);
      state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
      return { ok: true, mutatedVault: true, mutatedLexicon: false, approvedItem: { whisperId: wid, kind: 'contradiction' } };
    }
    const nextSig = resolveRecognizedSigil(p.recommendedSig ?? card.sig, card.sig);
    const nextTpl = getDefaultTemplateForSig(nextSig)?.id ?? card.templateId;
    state.engine.commands.card.update({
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
    state.stagedWhisperProposals.delete(wid);
    state.whisperQueueAttempted.delete(wid);
    state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
    return {
      ok: true,
      mutatedVault: true,
      mutatedLexicon: false,
      approvedItem: { whisperId: wid, kind: 'contradiction', nuid: card.nuid, sig: nextSig },
    };
  }

  return { ok: false, error: `Unsupported staged whisper kind "${staged.kind}"` };
}

function currentDbUsage(world = state.engine.store.getWorld('default')) {
  let cards = 0;
  let provisionalCards = 0;
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    const isCold =
      String(c.fields?.cold_storage ?? '').trim().toLowerCase() === 'true' ||
      (c.tags ?? []).some((t) => String(t).toLowerCase() === 'cold-storage');
    if (isCold) continue;
    if (isProvisionalCoinedCard(c)) {
      provisionalCards += 1;
      continue;
    }
    cards += 1;
  }
  let whispers = 0;
  for (const w of world.whispers.values()) {
    if (w && !w.dismissed) whispers += 1;
  }
  const links = world.links.length;
  const synsets = getDefaultYggdrasilLexicon().size;
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
  return { cards, provisionalCards, synsets, links, whispers, heapUsedMb };
}

function buildStagedWhisperFactCheckInputs() {
  const inputs = [];
  for (const [wid, st] of state.stagedWhisperProposals.entries()) {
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

function calibrateReparentWeights(proposal, approved, reason = '') {
  if (!state.reconcileCalibration) {
    state.reconcileCalibration = {
      weights: { genusPhrase: 0.76, glossMatch: 0.66, exactLemmaBonus: 0.08, sigMatchBonus: 0.10 },
      approvals: 0,
      rejections: 0,
      history: [],
    };
  }
  const cal = state.reconcileCalibration;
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

async function verifyReparentProposalWithLm(proposal, { observer = 'creator:odin', role = 'creator', config = null } = {}) {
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
    return { ok: true, decision: 'APPROVE', reason, applied: res.applied, calibration: state.reconcileCalibration };
  }
  state.dismissedReconcileIds.add(String(proposal.id));
  calibrateReparentWeights(proposal, false, `LM rejected: ${reason}`);
  return { ok: true, decision: 'REJECT', reason, calibration: state.reconcileCalibration };
}

function runCanonReconciliationScan(observer = 'creator:odin', role = 'creator', options = {}) {
  const world = state.engine.store.getWorld('default');
  const visibleCards = state.engine.queries.card.list({ observer, role });
  const lexicon = getDefaultYggdrasilLexicon();
  const stagedWhispers = buildStagedWhisperFactCheckInputs();
  const mergedOptions = {
    ...(options || {}),
    reparentWeights: state.reconcileCalibration?.weights,
  };
  const report = reconcileCanon({
    cards: visibleCards,
    links: world.links,
    lexicon,
    stagedWhispers,
    dismissedIds: state.dismissedReconcileIds,
    options: mergedOptions,
  });

  state.reconciliationProposals = report.proposals;
  state.reconciliationSummary = report.summary;
  state.reconciliationLastScanAt = new Date().toISOString();

  // Annotate staged whisper proposals so Whispers Queue surfaces contradictions/repairs inline
  for (const st of state.stagedWhisperProposals.values()) {
    delete st.factCheckStatus;
    delete st.factCheckNotes;
  }
  for (const p of report.proposals) {
    if (!p.sourceWhisperId) continue;
    const st = state.stagedWhisperProposals.get(p.sourceWhisperId);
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
    lastScanAt: state.reconciliationLastScanAt,
    canUndo: (state.reconcileUndoStack?.length ?? 0) > 0,
    lastUndoBatchId: state.reconcileUndoStack?.[0]?.batchId ?? null,
  };
}

function runScopedCanonCheckForWhisper(wid, observer = 'creator:odin', role = 'creator') {
  const world = state.engine.store.getWorld('default');
  if (world.cards.size <= 600) {
    return runCanonReconciliationScan(observer, role);
  }
  const stagedInputs = buildStagedWhisperFactCheckInputs().filter((sw) => sw.whisperId === wid);
  if (stagedInputs.length === 0) return { proposals: [] };
  const targetNuid = stagedInputs[0]?.targetNuid || stagedInputs[0]?.sourceNuid || '';
  const visibleCards = state.engine.queries.card.list({ observer, role });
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
    dismissedIds: state.dismissedReconcileIds,
    options: { includeKinds: ['contradiction_flag', 'whisper_fact_check'], maxProposals: 20 },
  });
}

function applyReconciliationBatch({
  proposalIds = null,
  applyHighConfidence = false,
  minConfidence = 0.85,
  maxApply = 120,
  caps = sleepCycleRunner.caps,
  observer = 'creator:odin',
  role = 'creator',
} = {}) {
  if (!state.reconciliationLastScanAt) {
    runCanonReconciliationScan(observer, role);
  }
  const world = state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const wantedSet = Array.isArray(proposalIds) ? new Set(proposalIds.map(String)) : null;

  const targets = state.reconciliationProposals.filter((p) => {
    if (wantedSet) return wantedSet.has(p.id);
    if (applyHighConfidence) return p.safeToAutoApply && p.confidence >= minConfidence;
    return false;
  }).slice(0, maxApply);

  const preLexiconSnapshot = lexicon.exportSnapshot();
  const batchId = `rec-${Date.now().toString(36)}-${++state.traceSeq}`;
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
        state.engine.commands.card.update({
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
        state.engine.commands.card.update({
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
      state.engine.commands.link.create({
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
      state.ymirCalibrationTally.record(Math.round((p.confidence ?? 0.75) * 1000), true, 'reconciler');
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
        state.engine.commands.card.update({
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
      state.engine.commands.card.update({
        actor: observer,
        batchId,
        mode: 'discovery',
        nuid: card.nuid,
        patch: { fields: { [af.fieldKey]: nextVal } },
        replaceFields: false,
      });
      hadVaultMutations = true;
      applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
      state.ymirCalibrationTally.record(Math.round((p.confidence ?? 0.75) * 1000), true, 'reconciler');
      continue;
    }

    if (p.kind === 'whisper_fact_check' && p.sourceWhisperId) {
      if (p.payload.whisperAction === 'dismiss_resolved') {
        state.stagedWhisperProposals.delete(p.sourceWhisperId);
        if (world.whispers.has(p.sourceWhisperId) && !world.whispers.get(p.sourceWhisperId)?.dismissed) {
          state.engine.commands.whisper.dismiss({ actor: observer, whisperId: p.sourceWhisperId });
          hadVaultMutations = true;
        }
        applied.push({ id: p.id, kind: p.kind, targetTitle: p.targetTitle });
      } else if (p.payload.whisperAction === 'repair_hypernym' && p.payload.nextHypernymLemma) {
        const st = state.stagedWhisperProposals.get(p.sourceWhisperId);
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
    state.reconcileUndoStack.unshift({
      batchId,
      appliedCount: applied.length,
      preLexiconSnapshot,
      hadVaultMutations,
      hadLexiconMutations,
      appliedAt: new Date().toISOString(),
    });
    if (state.reconcileUndoStack.length > 10) state.reconcileUndoStack.length = 10;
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

function undoLastReconciliationBatch({ batchId = null, observer = 'creator:odin', role = 'creator' } = {}) {
  if (!state.reconcileUndoStack || state.reconcileUndoStack.length === 0) {
    return { ok: false, error: 'No reconciliation batch to undo.' };
  }
  let idx = 0;
  if (batchId) {
    idx = state.reconcileUndoStack.findIndex((entry) => entry.batchId === batchId);
    if (idx === -1) return { ok: false, error: `Batch "${batchId}" not found in reconciliation undo stack.` };
  }
  const [entry] = state.reconcileUndoStack.splice(idx, 1);
  if (entry.hadVaultMutations) {
    state.engine.commands.change.undo({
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

function computeSleepDisplayState({ capStatus, appliedCount = 0, stagedCount = 0, lmStatus = 'idle', queuedWhispers = 0, deferredWhispers = 0 }) {
  if (capStatus?.heapExceeded || (capStatus?.anyGrowthCapHit && appliedCount === 0 && stagedCount === 0)) {
    return { displayState: 'capped', displayReason: capStatus.reasons?.[0] || 'Database cap reached' };
  }
  if (appliedCount > 0) {
    return { displayState: `applied ${appliedCount}`, displayReason: `Applied ${appliedCount} update(s)` };
  }
  if (stagedCount > 0) {
    return { displayState: `staged ${stagedCount}`, displayReason: `Staged ${stagedCount} proposal(s) for review` };
  }
  if (lmStatus === 'waiting_on_model' && (queuedWhispers > 0 || deferredWhispers > 0)) {
    return { displayState: 'waiting_on_model', displayReason: 'Core jobs finished; waiting on local model for whisper queue' };
  }
  return { displayState: 'idle', displayReason: 'Idle — no new consolidation work' };
}

function getSleepCycleStatus(rawWhispers = null) {
  const world = state.engine.store.getWorld('default');
  const dbUsage = currentDbUsage(world);
  const capStatus = evaluateDatabaseCapStatus(dbUsage, sleepCycleRunner.caps);
  const lmMutex = getLoopbackLmMutexStatus();
  const qInfo = buildGroupedWhisperQueue(rawWhispers);
  const tasks = listTaskCards(world);
  const activeTask = tasks.find((t) => t.status === 'running') ?? tasks.find((t) => t.status === 'planned') ?? null;
  const activeTaskSummary = activeTask
    ? {
      nuid: activeTask.nuid,
      title: activeTask.title,
      status: activeTask.status,
      stepIndex: activeTask.stepIndex,
      totalSteps: activeTask.steps?.length ?? 0,
      currentStep: activeTask.currentStep,
      slicesRun: activeTask.slicesRun,
      findingsCount: activeTask.findings?.length ?? 0,
      topConfidenceMilli: activeTask.findings?.[0]?.confidenceMilli ?? 0,
      stagedLowConfCount: activeTask.stagedLowConf?.length ?? 0,
    }
    : null;
  const adaptiveSchedule = computeAdaptiveSleepSchedule({
    world,
    activeWhispersCount: qInfo.queuedCount,
    idleCycles: sleepCycleRunner.stats.idleCycles,
    consecutiveErrors: sleepCycleRunner.stats.consecutiveErrors,
    usage: dbUsage,
    config: {
      minCooldownMs: SLEEP_CYCLE_DEFAULTS.minCooldownMs,
      maxCooldownMs: SLEEP_CYCLE_DEFAULTS.maxCooldownMs,
      baseCooldownMs: sleepCycleRunner.cooldownMs,
      maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
      highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
      caps: sleepCycleRunner.caps,
    },
  });
  return {
    running: sleepCycleRunner.running,
    inFlight: sleepCycleRunner.inFlight || lmMutex.inFlight,
    commitPolicy: sleepCycleRunner.commitPolicy,
    cooldownMs: sleepCycleRunner.cooldownMs,
    maxCycles: sleepCycleRunner.maxCycles,
    maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
    highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
    useLoopbackLm: sleepCycleRunner.useLoopbackLm,
    modelName: sleepCycleRunner.modelName,
    passiveSynthesisMode: state.passiveSynthesisMode ?? 'manual',
    lmMutex,
    adaptiveSchedule,
    activeTaskSummary,
    whisperQueue: {
      queuedCount: qInfo.queuedCount,
      stagedCount: qInfo.stagedCount,
      deferredCount: qInfo.deferredCount,
      nextWhisper: qInfo.mainQueuePreview[0] ?? null,
      mainQueuePreview: qInfo.mainQueuePreview.slice(0, 6),
      enabledGroups: [...whisperRunner.enabledGroups],
      groupOrder: [...whisperRunner.groupOrder],
      kindFilter: whisperRunner.kindFilter,
    },
    caps: { ...sleepCycleRunner.caps },
    dbUsage,
    capStatus,
    frontierSummary: buildCompactFrontierIndex(world),
    blobStore: getWorkspaceBodyBlobStore().getStats(),
    lmStatus: sleepCycleRunner.lmStatus,
    stepAction: sleepCycleRunner.lastStepSummary.stepAction,
    displayState: capStatus.heapExceeded ? 'capped' : sleepCycleRunner.lastStepSummary.displayState,
    displayReason: capStatus.heapExceeded ? (capStatus.reasons?.[0] || 'Heap guard reached') : sleepCycleRunner.lastStepSummary.displayReason,
    stats: {
      ...sleepCycleRunner.stats,
      recentLog: sleepCycleRunner.stats.recentLog.slice(0, 15),
    },
  };
}

function pushSleepLog(entry) {
  sleepCycleRunner.stats.recentLog.unshift({
    at: new Date().toISOString(),
    ...entry,
  });
  if (sleepCycleRunner.stats.recentLog.length > 25) sleepCycleRunner.stats.recentLog.length = 25;
}

async function runSingleSleepCycleStep(observer = 'odin:sleep-cycle', role = 'creator') {
  if (sleepCycleRunner.inFlight || whisperRunner.inFlight) {
    return { ok: false, busy: true, status: getSleepCycleStatus(), error: 'A background cycle or LM request is already in flight.' };
  }
  const currentJob = jobs.getActiveJob();
  if (currentJob && currentJob.kind !== 'sleep') {
    return { ok: false, busy: true, status: getSleepCycleStatus(), error: `Waiting: a ${currentJob.kind} job is running.` };
  }
  const sleepJob = currentJob ? null : startActiveJob('sleep', 'sleep_hygiene', {
    message: `Sleep cycle ${sleepCycleRunner.stats.cyclesRun + 1}`,
  });
  let sleepStopped = false;
  const sleepCheckpoint = async (phase) => {
    updateActiveJob(sleepJob, { phase });
    await yieldEventLoop();
    if (sleepJob?.stopRequested) sleepStopped = true;
    return sleepStopped;
  };
  const stoppedStepResult = () => ({
    ok: false,
    stopped: true,
    status: getSleepCycleStatus(),
    error: 'Sleep step stopped by user between stages.',
  });
  sleepCycleRunner.inFlight = true;
  const stepStartMs = Date.now();
  sleepCycleRunner.stats.lastCycleAt = new Date().toISOString();
  try {
    const world = state.engine.store.getWorld('default');
    const preCap = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
    if (preCap.heapExceeded) {
      const msg = preCap.reasons[0] || 'Heap guard reached.';
      stopSleepCycleRunner(msg);
      sleepCycleRunner.lastStepSummary = { stepAction: 'idle', displayState: 'capped', displayReason: msg, appliedCount: 0, stagedCount: 0 };
      pushSleepLog({ cycle: sleepCycleRunner.stats.cyclesRun + 1, action: 'paused_heap', detail: msg });
      return {
        ok: false,
        heapGuard: true,
        stepAction: 'idle',
        progressed: false,
        appliedCount: 0,
        stagedCount: 0,
        lmStatus: sleepCycleRunner.lmStatus,
        displayState: 'capped',
        displayReason: msg,
        status: getSleepCycleStatus(),
        error: msg,
      };
    }

    const cycleNum = sleepCycleRunner.stats.cyclesRun + 1;
    let cycleActions = 0;
    let stagedThisStep = 0;
    let lmTransportFailed = false;
    let lmOnlineSeen = false;
    let promotedWhisper = null;
    let dequeuedWhisper = null;

    // Stage A0: Epistemic System Boundary Hygiene Sweep (auto-dismiss obsolete/protected/reserved whispers & repair CONCEPT:* template/BPE glitches)
    const lexicon = getDefaultYggdrasilLexicon();
    const isStubSyn = (s) => Boolean(s && (s.id.endsWith('.part') || s.tags?.includes('auto-hypernym') || s.status === 'tbd'));
    let hygieneDismissed = 0;
    let hygieneCardsRepaired = 0;
    let hygieneLexiconRepaired = false;

    for (const card of world.cards.values()) {
      if (!card || card.deleted || !isLexicalConceptCard(card)) continue;
      const needsTemplateFix = card.templateId !== 'yggdrasil-lexical-node';
      const cleanedContent = stripBpeGlitchPrefixes(card.content ?? '');
      const needsBpeFix = Boolean(cleanedContent && cleanedContent !== card.content);
      if (needsTemplateFix || needsBpeFix) {
        state.engine.commands.card.update({
          actor: observer,
          mode: 'discovery',
          nuid: card.nuid,
          patch: {
            ...(needsTemplateFix ? { templateId: 'yggdrasil-lexical-node' } : {}),
            ...(needsBpeFix ? { content: cleanedContent } : {}),
          },
          replaceFields: false,
        });
        hygieneCardsRepaired += 1;
        if (needsBpeFix && card.fields?.cpt_synset_id && !state.situationalCortex?.isFrozen?.()) {
          const syn = lexicon.getSynset(String(card.fields.cpt_synset_id));
          if (syn && !isSeedSynset(syn)) {
            lexicon.commitLexicalProposal({
              targetSynsetId: syn.id,
              lemma: syn.lemma,
              pos: syn.pos,
              gloss: cleanedContent,
              sig: syn.sig,
              hypernymId: syn.hypernymId,
              meronymParts: (syn.meronymPartIds ?? []).map((pid) => lexicon.getSynset(pid)?.lemma ?? pid.split('.')[0]),
              synonyms: syn.synonyms,
              tags: syn.tags,
              contextCueTags: syn.contextCueTags,
              materializeMeronymStubs: false,
              overwrite: !isSeedSynset(syn),
              actor: observer,
              rationale: 'Sanitized leading BPE diacritic prefix artifact',
            });
            hygieneLexiconRepaired = true;
          }
        }
      }
    }

    for (const pw of getActiveParsedWhispers()) {
      const targetCard = pw.targetNuid ? world.cards.get(pw.targetNuid) : null;
      const isProtectedTarget = isSystemProtectedCard(targetCard);
      const isConceptTemplateLeak = pw.kind === 'missing_sig_field' && isLexicalConceptCard(targetCard);
      const isReservedLex = pw.kind === 'lexical_gap' && Boolean(pw.term) && isReservedSigOrSystemRef(pw.term, { strictUppercaseSig: false });
      const isAlreadyKnownLex =
        pw.kind === 'lexical_gap' &&
        Boolean(pw.term) &&
        lexicon.lookupSynsetsForWord(pw.term.trim().toLowerCase()).some((s) => !isStubSyn(s));
      const isAbstractMeronymWhisper =
        pw.kind === 'synset_enrichment' &&
        pw.field === 'meronym_parts' &&
        Boolean(pw.synsetId && ['LAN', 'CPT'].includes(lexicon.getSynset(pw.synsetId)?.sig ?? ''));
      const isReservedUnlinked =
        pw.kind === 'unlinked_mention' && Boolean(pw.targetRef) && isReservedSigOrSystemRef(pw.targetRef, { strictUppercaseSig: true });
      const isIgnoredSigFieldWhisper =
        (pw.kind === 'missing_sig_field' || pw.kind === 'tbd_field') && isIgnoredSleepSigField(pw.field);
      if (isProtectedTarget || isConceptTemplateLeak || isReservedLex || isAlreadyKnownLex || isAbstractMeronymWhisper || isReservedUnlinked || isIgnoredSigFieldWhisper) {
        state.stagedWhisperProposals.delete(pw.id);
        state.whisperQueueAttempted.delete(pw.id);
        state.engine.commands.whisper.dismiss({ actor: observer, whisperId: pw.id });
        hygieneDismissed += 1;
      }
    }
    let stepMutatedVault = hygieneDismissed > 0 || hygieneCardsRepaired > 0;
    let stepMutatedLexicon = hygieneLexiconRepaired;
    let stepNeedsReindex = hygieneCardsRepaired > 0;
    if (hygieneDismissed > 0 || hygieneCardsRepaired > 0) {
      sleepCycleRunner.stats.whispersDismissedStale += hygieneDismissed;
      cycleActions += hygieneDismissed + hygieneCardsRepaired;
    }

    const isCleanStagedForAutoPromote = (wid) => {
      const st = state.stagedWhisperProposals.get(wid);
      if (!st || st.factCheckStatus) return false;
      const pr = st.proposal ?? {};
      const labelToCheck = String(pr.lemma ?? pr.title ?? pr.targetRef ?? '').trim();
      if (labelToCheck && isReservedSigOrSystemRef(labelToCheck, { strictUppercaseSig: st.kind === 'unlinked_mention' })) {
        return false;
      }
      const textToCheck = String(pr.definition ?? pr.suggestedValue ?? pr.summary ?? '').trim();
      if (!textToCheck || hasCorruptedOrForeignScript(textToCheck) || isNuidOrLoreDirective(textToCheck)) {
        return false;
      }
      if (st.kind === 'synset_enrichment' && pr.synsetId && isSeedSynset(lexicon.getSynset(String(pr.synsetId)))) {
        return false;
      }
      if (st.kind === 'lexical_gap' && pr.lemma) {
        const posHint = normalizeLexicalPos(String(pr.pos ?? 'NOUN')) ?? 'NOUN';
        if (isSeedSynset(lexicon.lookupSynsetsForWord(String(pr.lemma).trim().toLowerCase(), posHint)[0])) {
          return false;
        }
      }
      if (!validateWhisperWithProprioception(st, pr, lexicon).ok) {
        return false;
      }
      if (st.kind === 'missing_sig_field' || st.kind === 'tbd_field') {
        const tc = pr.targetNuid ? world.cards.get(pr.targetNuid) : null;
        if (!tc || isSystemProtectedCard(tc)) return false;
        const tcStatus = String(tc.fields?.status ?? '').trim().toLowerCase();
        if (tcStatus === 'disputed' || String(tc.fields?.contradiction_flag ?? '') === 'true') return false;
        if (st.mode === 'loopback-slm' && (!pr.evidenceQuote || String(pr.evidenceQuote).trim().length < 6)) {
          return false;
        }
      }
      const stagedConf = Number(pr.confidence ?? st.confidence ?? 0.9);
      if (Number.isFinite(stagedConf) && stagedConf < sleepCycleRunner.highConfidenceThreshold) {
        return false;
      }
      return true;
    };

    if (await sleepCheckpoint('sleep_consolidate')) return stoppedStepResult();
    // Stage A: Core 5-Job Sleep Consolidation & Canon Reconciliation
    const sleepProprioceptionChecks = [];
    for (const stItem of state.stagedWhisperProposals.values()) {
      if (stItem?.proprioceptionCheck?.frame && stItem?.proprioceptionCheck?.lmProposal) {
        sleepProprioceptionChecks.push(stItem.proprioceptionCheck);
      }
    }
    syncSessionCoreDeltas();
    const reteDirtyEntityNames = state.unifiedCore?.consumePendingSleepDirtyEntities?.() ?? [];
    const currentSleepUndone = countUndoneChanges(world);
    const canRunIncrementalSleep =
      state.sleepSyncedEpoch === sessionEpoch &&
      Number.isInteger(state.sleepChangeCursor) &&
      state.sleepChangeCursor >= 0 &&
      state.sleepChangeCursor <= world.changes.length &&
      currentSleepUndone === (state.sleepUndoneCount ?? 0);
    if (!canRunIncrementalSleep || !state.sleepDStarCache) {
      state.sleepDStarCache = createSleepDStarRouteCache();
    }
    const coreSleep = runCoreSleepCycleStep({
      engine: state.engine,
      worldId: 'default',
      lexicon,
      arena: ensureFactBeliefStore(),
      beliefLedger: ensureBeliefLedger(),
      commitPolicy: sleepCycleRunner.commitPolicy,
      maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
      highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
      caps: sleepCycleRunner.caps,
      usage: currentDbUsage(world),
      cycleNumber: cycleNum,
      observer,
      role,
      actionRegistry: getWorldActionRegistry(world),
      dstarCache: state.sleepDStarCache,
      situationalCortex: state.situationalCortex,
      learningFrozen: Boolean(state.situationalCortex?.isFrozen?.()),
      ...(canRunIncrementalSleep
        ? {
          incremental: true,
          sinceChangeCursor: state.sleepChangeCursor,
          ...(reteDirtyEntityNames.length > 0 ? { reteDirtyEntityNames } : {}),
        }
        : world.cards.size > 600
          ? { maxFullScanBatch: 300, sweepOffset: state.sleepSweepOffset ?? 0 }
          : {}),
      ...(sleepProprioceptionChecks.length > 0 ? { proprioceptionChecks: sleepProprioceptionChecks } : {}),
    });
    if (coreSleep.ok && coreSleep.incremental) {
      state.sleepSyncedEpoch = sessionEpoch;
      state.sleepSweepOffset = coreSleep.incremental.sweepOffsetNext ?? 0;
      const hitAutoApplyBudget =
        sleepCycleRunner.commitPolicy === 'auto-high-confidence' &&
        coreSleep.appliedCount >= sleepCycleRunner.maxActionsPerCycle;
      const sweepStillRunning = coreSleep.incremental.sweepComplete === false;
      const backlogRemains = hitAutoApplyBudget || sweepStillRunning;
      state.sleepChangeCursor = backlogRemains ? -1 : coreSleep.incremental.changeCursorAfter;
      state.sleepUndoneCount = countUndoneChanges(world);
      sleepCycleRunner.stats.lastIncremental = coreSleep.incremental;
      if (coreSleep.incremental.incremental) {
        sleepCycleRunner.stats.incrementalSteps = (sleepCycleRunner.stats.incrementalSteps ?? 0) + 1;
      }
      sleepCycleRunner.stats.dstarRepairsTotal =
        (sleepCycleRunner.stats.dstarRepairsTotal ?? 0) + (coreSleep.incremental.dstarRepairsRun ?? 0);
      sleepCycleRunner.stats.dstarReroutedTotal =
        (sleepCycleRunner.stats.dstarReroutedTotal ?? 0) + (coreSleep.incremental.dstarReroutedCount ?? 0);
    }
    sleepCycleRunner.stats.contextBuilt += coreSleep.summary.contextBuilt;
    sleepCycleRunner.stats.confidenceRevisedUp += coreSleep.summary.confidenceRevisedUp;
    sleepCycleRunner.stats.confidenceRevisedDown += coreSleep.summary.confidenceRevisedDown;
    sleepCycleRunner.stats.tbdsSettled += coreSleep.summary.tbdsSettled;
    sleepCycleRunner.stats.cardsDiscovered += coreSleep.summary.cardsDiscovered;
    sleepCycleRunner.stats.duplicatesMerged += coreSleep.summary.duplicatesMerged;
    sleepCycleRunner.stats.coldStored += coreSleep.summary.coldStored;
    sleepCycleRunner.stats.immuneBlocked += coreSleep.summary.immuneBlocked;
    sleepCycleRunner.stats.linksAdded += coreSleep.summary.linksAdded;
    sleepCycleRunner.stats.reconciliationsApplied += coreSleep.summary.reconcilerApplied;
    sleepCycleRunner.stats.sigsUpdated += coreSleep.summary.reconcilerApplied;
    sleepCycleRunner.stats.adaptiveDelayMs = coreSleep.schedule.nextCooldownMs;
    stagedThisStep += coreSleep.stagedCount ?? 0;
    if (coreSleep.appliedCount > 0) {
      cycleActions += coreSleep.appliedCount;
      if (coreSleep.batchId) sleepCycleRunner.stats.lastBatchId = coreSleep.batchId;
      stepMutatedVault = true;
      stepNeedsReindex = true;
    }

    const obtainStepReconcileScan = () => {
      if (world.cards.size > 600 && coreSleep.reconciliation) {
        state.reconciliationProposals = coreSleep.reconciliation.proposals;
        state.reconciliationSummary = coreSleep.reconciliation.summary;
        state.reconciliationLastScanAt = new Date().toISOString();
        return {
          ...coreSleep.reconciliation,
          lastScanAt: state.reconciliationLastScanAt,
          canUndo: (state.reconcileUndoStack?.length ?? 0) > 0,
          lastUndoBatchId: state.reconcileUndoStack?.[0]?.batchId ?? null,
        };
      }
      return runCanonReconciliationScan(observer, role);
    };

    let cachedReconcileScan = obtainStepReconcileScan();
    const staleIds = cachedReconcileScan.proposals
      .filter((p) => p.kind === 'whisper_fact_check' && p.payload.whisperAction === 'dismiss_resolved')
      .map((p) => p.id);
    if (staleIds.length > 0) {
      const staleRes = applyReconciliationBatch({
        proposalIds: staleIds,
        caps: sleepCycleRunner.caps,
        observer,
        role,
      });
      sleepCycleRunner.stats.whispersDismissedStale += staleRes.applied.length;
      cycleActions += staleRes.applied.length;
      if (staleRes.applied.length > 0) {
        stepMutatedVault = true;
        cachedReconcileScan = obtainStepReconcileScan();
      }
    }

    if (await sleepCheckpoint('sleep_whisper_queue')) return stoppedStepResult();
    // Stage B: Consume #1 from the Main Whisper Linear Queue (respecting enabled groups, group order, pinned #1, and kindFilter)
    const capAfterA = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
    const queueBeforeB = buildGroupedWhisperQueue();
    const nextW = queueBeforeB.mainQueue[0] ?? null;
    const nextPreview = queueBeforeB.mainQueuePreview[0] ?? null;

    if (nextW && !capAfterA.heapExceeded && (capAfterA.canCreateCard || capAfterA.canCreateSynset)) {
      const groundingTripped = (sleepCycleRunner.stats.consecutiveGroundingRejections ?? 0) >= 5;
      const canRunOnWhisper =
        !groundingTripped &&
        ((sleepCycleRunner.useLoopbackLm &&
          sleepCycleRunner.endpointUrl &&
          isLoopbackEndpoint(sleepCycleRunner.endpointUrl)) ||
          nextW.kind === 'contradiction');

      if (canRunOnWhisper) {
        const wLabel = nextPreview?.label || nextW.term || nextW.targetRef || nextW.fieldLabel || nextW.id;
        sleepCycleRunner.stats.lastWhisperId = nextW.id;
        sleepCycleRunner.stats.lastWhisperLabel = wLabel;

        const runAtt = (sleepCycleRunner.runAttemptsByWhisperId?.get(nextW.id) ?? 0) + 1;
        sleepCycleRunner.runAttemptsByWhisperId?.set(nextW.id, runAtt);
        if (runAtt > 2) {
          sleepCycleRunner.stats.whispersDeferred = (sleepCycleRunner.stats.whispersDeferred ?? 0) + 1;
          state.whisperQueueAttempted.set(nextW.id, {
            status: 'spin_guard_deferred',
            error: `Spin-loop guard: whisper "${wLabel}" exceeded 2 attempts in one sleep run without advancing.`,
            at: new Date().toISOString(),
            attempts: runAtt,
            transportError: false,
          });
          dequeuedWhisper = {
            id: nextW.id,
            label: wLabel,
            groupKey: nextW.groupKey,
            groupLabel: nextW.groupLabel,
            kind: nextW.kind,
            queuePosition: 1,
            status: 'spin_guard_deferred',
          };
        } else {
          const lmRes = await resolveSingleWhisperWithLm(nextW.id, {
            endpointUrl: sleepCycleRunner.useLoopbackLm ? sleepCycleRunner.endpointUrl : '',
            apiFormat: sleepCycleRunner.apiFormat,
            modelName: sleepCycleRunner.modelName,
            approvalMode: 'stage-review',
            observer,
            deferIfBusy: true,
          });
          if (lmRes.abortedBySessionSwitch) {
            return { ok: false, abortedBySessionSwitch: true, status: getSleepCycleStatus(), error: 'Workspace changed while sleep step was in flight.' };
          }

          dequeuedWhisper = {
            id: nextW.id,
            label: wLabel,
            groupKey: nextW.groupKey,
            groupLabel: nextW.groupLabel,
            kind: nextW.kind,
            queuePosition: 1,
            status: lmRes.status || (lmRes.busy ? 'busy_deferred' : lmRes.ok ? 'staged_for_review' : 'deferred'),
          };

          if (lmRes.busy) {
            // Single-flight LM mutex is currently held; yield without counting as idle or error
          } else if (lmRes.ok) {
            lmOnlineSeen = true;
            state.whisperQueueAttempted.delete(nextW.id);
            sleepCycleRunner.stats.whispersResolved += 1;
            sleepCycleRunner.stats.consecutiveErrors = 0;
            sleepCycleRunner.stats.consecutiveGroundingRejections = 0;
            if (lmRes.status === 'staged_for_review' && sleepCycleRunner.commitPolicy === 'auto-high-confidence') {
              const postStageScan = runScopedCanonCheckForWhisper(nextW.id, observer, role);
              const hasConflict = postStageScan.proposals.some(
                (p) =>
                  p.sourceWhisperId === nextW.id &&
                  (p.kind === 'contradiction_flag' || p.payload.whisperAction === 'repair_hypernym'),
              );
              const capCheck = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
              if (!hasConflict && isCleanStagedForAutoPromote(nextW.id) && (capCheck.canCreateSynset || capCheck.canCreateCard)) {
                const appRes = approveStagedWhisperById(nextW.id, { observer });
                if (appRes.ok) {
                  if (appRes.mutatedVault) stepMutatedVault = true;
                  if (appRes.mutatedLexicon) stepMutatedLexicon = true;
                  stepNeedsReindex = true;
                  promotedWhisper = nextW.id;
                  cycleActions += 1;
                  sleepCycleRunner.stats.whispersPromoted = (sleepCycleRunner.stats.whispersPromoted ?? 0) + 1;
                  dequeuedWhisper.status = 'promoted_to_canon';
                } else {
                  dequeuedWhisper.status = 'staged_needs_review';
                  stagedThisStep += 1;
                }
              } else {
                dequeuedWhisper.status = 'staged_needs_review';
                stagedThisStep += 1;
              }
            } else if (lmRes.status === 'staged_for_review') {
              stagedThisStep += 1;
            } else {
              cycleActions += 1;
            }
          } else {
            // Failed or unreachable model: defer whisper without claiming progress
            sleepCycleRunner.stats.whispersDeferred = (sleepCycleRunner.stats.whispersDeferred ?? 0) + 1;
            const prevAtt = state.whisperQueueAttempted.get(nextW.id);
            const isTransportErr =
              lmRes.transportError === true ||
              /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|aborted|Loopback HTTP 5\d\d|Loopback HTTP 404/i.test(
                String(lmRes.error ?? ''),
              );
            state.whisperQueueAttempted.set(nextW.id, {
              status: lmRes.status || 'failed',
              error: String(lmRes.error ?? 'Unresolved').slice(0, 180),
              at: new Date().toISOString(),
              attempts: prevAtt?.attempts ?? 1,
              transportError: isTransportErr,
            });
            if (isTransportErr) {
              lmTransportFailed = true;
              if (cycleActions === 0 && stagedThisStep === 0) {
                sleepCycleRunner.stats.consecutiveErrors += 1;
              } else {
                sleepCycleRunner.stats.consecutiveErrors = 0;
              }
            } else {
              sleepCycleRunner.stats.consecutiveErrors = 0;
            }
            if (!isTransportErr && /ungrounded|hallucinat|rejected|contradict/i.test(String(lmRes.error ?? ''))) {
              sleepCycleRunner.stats.consecutiveGroundingRejections =
                (sleepCycleRunner.stats.consecutiveGroundingRejections ?? 0) + 1;
            } else if (!isTransportErr) {
              sleepCycleRunner.stats.consecutiveGroundingRejections = 0;
            }
          }
        }
      }
    }

    // If auto-high-confidence is active and no newly staged whisper was promoted above, promote up to 1 conflict-free staged whisper from stagedQueue
    if (!promotedWhisper && sleepCycleRunner.commitPolicy === 'auto-high-confidence') {
      const capCheck = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
      if (!capCheck.heapExceeded && (capCheck.canCreateSynset || capCheck.canCreateCard)) {
        const verifyScan = world.cards.size <= 600 && state.stagedWhisperProposals.size > 0
          ? runCanonReconciliationScan(observer, role)
          : cachedReconcileScan;
        const conflictWhisperIds = new Set(
          verifyScan.proposals
            .filter((p) => p.sourceWhisperId && (p.kind === 'contradiction_flag' || p.payload.whisperAction === 'repair_hypernym'))
            .map((p) => p.sourceWhisperId),
        );
        const postQueueB = buildGroupedWhisperQueue();
        const readyStaged = postQueueB.stagedQueue.find(
          (w) => !conflictWhisperIds.has(w.id) && isCleanStagedForAutoPromote(w.id),
        );
        if (readyStaged) {
          const appRes = approveStagedWhisperById(readyStaged.id, { observer });
          if (appRes.ok) {
            if (appRes.mutatedVault) stepMutatedVault = true;
            if (appRes.mutatedLexicon) stepMutatedLexicon = true;
            stepNeedsReindex = true;
            promotedWhisper = readyStaged.id;
            sleepCycleRunner.stats.whispersPromoted = (sleepCycleRunner.stats.whispersPromoted ?? 0) + 1;
            cycleActions += 1;
          }
        }
      }
    }

    if (await sleepCheckpoint('sleep_discovery')) return stoppedStepResult();
    // Stage C: Bounded closed-loop epistemic discovery (SIG fields first + vault-prose scan + periodic Valkyrie concepts)
    const capAfterB = evaluateDatabaseCapStatus(currentDbUsage(world), sleepCycleRunner.caps);
    let newlyDiscovered = 0;
    let newlyContradicted = 0;
    if (capAfterB.canRaiseWhisper && (capAfterB.canCreateCard || capAfterB.canCreateSynset)) {
      const remainingHeadroom = Math.max(0, sleepCycleRunner.caps.maxActiveWhispers - currentDbUsage(world).whispers);
      if (remainingHeadroom > 0) {
        const c1 = harvestMissingSigFieldWhispers(observer, role, { maxPerCard: 2, maxTotal: Math.min(4, remainingHeadroom) });
        const remAfterSig = remainingHeadroom - c1.length;
        const c2 = remAfterSig > 0 ? harvestUnlinkedMentionWhispers(observer, role, { maxTotal: Math.min(2, remAfterSig) }) : [];
        const remAfterUnl = remAfterSig - c2.length;
        const c3 = remAfterUnl > 0 ? harvestSynsetEnrichmentWhispers(observer, role, { maxTotal: Math.min(2, remAfterUnl) }) : [];
        const remAfterSyn = remAfterUnl - c3.length;
        const c4 = remAfterSyn > 0
          ? harvestSeededGlossClosureWhispers(observer, role, {
            maxTotal: Math.min(2, remAfterSyn),
            includeVaultProse: true,
            includeSeedGlosses: cycleNum % 2 === 1,
          })
          : [];
        newlyDiscovered = c1.length + c2.length + c3.length + c4.length;
      }

      const finalScan = cachedReconcileScan;
      for (const p of finalScan.proposals) {
        if (p.kind !== 'contradiction_flag') continue;
        const cWid = `whisper:contra:${slugifyToken(p.id).slice(0, 64)}`;
        if (world.whispers.has(cWid)) continue;
        if (currentDbUsage(world).whispers >= sleepCycleRunner.caps.maxActiveWhispers) break;
        state.engine.commands.whisper.raise({
          id: cWid,
          actor: 'odin:fact-checker',
          ...(p.targetCardNuid ? { targetNuid: p.targetCardNuid } : {}),
          message: `[CONTRADICTION] target="${escapeWhisperAttr(p.targetTitle, 64)}" | conflict="${escapeWhisperAttr(p.payload.contradiction?.conflictType || 'conflict', 40)}" | question="${escapeWhisperAttr(p.summary, 190)}"`,
        });
        newlyContradicted += 1;
      }
      if (newlyDiscovered > 0 || newlyContradicted > 0) {
        stepMutatedVault = true;
      }
    }
    if (!capAfterB.heapExceeded && cycleNum % 3 === 1 && world.cards.size >= 5) {
      runConceptPassSafe({ observer, role });
    }

    // Ask local LLM to verify at most 1 pending reparent_synset proposal per Sleep step & calibrate weights
    if (
      sleepCycleRunner.useLoopbackLm &&
      sleepCycleRunner.endpointUrl &&
      isLoopbackEndpoint(sleepCycleRunner.endpointUrl) &&
      !capAfterB.heapExceeded
    ) {
      const pendingReparent = cachedReconcileScan.proposals.find((p) => p.kind === 'reparent_synset');
      if (pendingReparent) {
        const verRes = await verifyReparentProposalWithLm(pendingReparent, {
          observer,
          role,
          config: {
            endpointUrl: sleepCycleRunner.endpointUrl,
            apiFormat: sleepCycleRunner.apiFormat || 'ollama',
            modelName: sleepCycleRunner.modelName || 'qwen3:1.7b',
          },
        });
        if (verRes.ok && verRes.decision === 'APPROVE') {
          sleepCycleRunner.stats.reparentsApplied += verRes.applied?.length ?? 0;
          sleepCycleRunner.stats.reconciliationsApplied += verRes.applied?.length ?? 0;
          cycleActions += verRes.applied?.length ?? 0;
          stepMutatedLexicon = true;
          stepMutatedVault = true;
          stepNeedsReindex = true;
        }
      }
    }

    if (await sleepCheckpoint('sleep_synthesis')) return stoppedStepResult();
    // Stage D: Optional Passive In-House Idea Synthesis (100% deterministic neuro-symbolic, zero LM collision)
    let passiveSynthesized = 0;
    if (
      state.passiveSynthesisMode === 'passive' &&
      !capAfterB.heapExceeded &&
      capAfterB.canCreateCard &&
      state.stagedSynthesisProposals.size < 12
    ) {
      const synthRes = await runInHouseCognitiveSynthesisPass({
        observer,
        role,
        commitMode: sleepCycleRunner.commitPolicy === 'auto-high-confidence' ? 'commit' : 'stage',
        useLoopbackLm: false,
        maxNew: 1,
      });
      const synthStaged = synthRes.staged?.length ?? 0;
      const synthCommitted = synthRes.committed?.length ?? 0;
      passiveSynthesized = synthStaged + synthCommitted;
      if (synthCommitted > 0) cycleActions += synthCommitted;
      if (synthStaged > 0) stagedThisStep += synthStaged;
    }

    // Stage D2: Ymir Organ sleep-budgeted speculative imagination step (1 budgeted step, never mutates canon)
    if (
      !capAfterB.heapExceeded &&
      state.ymirOrgan.proposalsUsed < state.ymirOrgan.promiseBook.proposalBudget &&
      world.cards.size > 0
    ) {
      const ymirCycle = runYmirOrganCycleStep({ autoDraft: true });
      if (ymirCycle.proposalOutcome?.accepted) {
        stagedThisStep += 1;
        stepMutatedVault = true;
      }
    }

    // Stage D3: Episodic decay clock & concept-level Rune Descent step (never mutates canon or weightMilli)
    if (Array.isArray(world.memories) && world.memories.length > 0) {
      state.lastEpisodicDecayReport = tickEpisodicMemoryDecay(world.memories, {
        currentTick: world.tick,
        decayPerTickMilli: 10,
        archiveThresholdMilli: 150,
      });
    }
    if (state.conceptHabitOverlay && state.extrapolationLedger && world.cards.size > 0) {
      const learningFrozen = Boolean(state.situationalCortex?.isFrozen?.());
      const batch = buildRuneDescentBatchFromLedger(state.extrapolationLedger, {
        limit: EXTRAPOLATION_LEDGER_SLEEP_BATCH_LIMIT,
        step: sleepCycleRunner.stats.cyclesRun + 1,
      });
      if (!learningFrozen && batch.predictions.length > 0) {
        state.lastRuneDescentReport = runRuneDescentSleepStep(
          state.conceptHabitOverlay,
          state.ymirCalibrationTally,
          batch.predictions,
          batch.outcomes,
          { sleepStep: sleepCycleRunner.stats.cyclesRun + 1 },
        );
        state.extrapolationLedger.markConsumedBySleep(batch.consumedIds);
      }
      state.extrapolationLedger.prune(world.tick);
    }

    if (await sleepCheckpoint('sleep_tasks')) return stoppedStepResult();
    // Stage E: Active Task Card Stepping (advance 1 slice of highest-priority running task so Sleep drives tasks)
    let taskStepped = null;
    if (!capAfterB.heapExceeded && !getLoopbackLmMutexStatus().inFlight) {
      const runningTask = listTaskCards(world).find((t) => t.status === 'running');
      if (runningTask) {
        const loopbackCfg = sleepCycleRunner.useLoopbackLm ? getDefaultLoopbackConfig() : null;
        const stepRes = await stepTask(
          runningTask.nuid,
          buildTaskRunnerCtx(observer, role, loopbackCfg, { queueManaged: true }),
        );
        if (stepRes?.ok && !stepRes.unchanged && stepRes.task) {
          taskStepped = {
            nuid: stepRes.task.nuid,
            title: stepRes.task.title,
            status: stepRes.task.status,
            stepIndex: stepRes.task.stepIndex,
            totalSteps: stepRes.task.steps?.length ?? 0,
            currentStep: stepRes.task.currentStep,
            slicesRun: stepRes.task.slicesRun,
            topConfidenceMilli: stepRes.task.findings?.[0]?.confidenceMilli ?? 0,
          };
          sleepCycleRunner.stats.lastTaskStep = taskStepped;
          cycleActions += 1;
          stepMutatedVault = true;
          stepNeedsReindex = true;
        }
      }
    }

    sleepCycleRunner.lmStatus = !sleepCycleRunner.useLoopbackLm
      ? 'offline'
      : lmTransportFailed
        ? 'waiting_on_model'
        : lmOnlineSeen
          ? 'online'
          : sleepCycleRunner.lmStatus;
    const appliedThisStep = cycleActions;
    const progressed = appliedThisStep > 0 || stagedThisStep > 0;
    const stepAction = progressed ? 'progressed' : 'idle';

    sleepCycleRunner.stats.cyclesRun += 1;
    sleepCycleRunner.stats.newWhispersDiscovered += newlyDiscovered;
    sleepCycleRunner.stats.contradictionsFlagged += newlyContradicted;
    if (!progressed) {
      sleepCycleRunner.stats.idleCycles += 1;
    } else {
      sleepCycleRunner.stats.idleCycles = 0;
    }

    if (world.cards.size >= 80) {
      const spillRes = spillColdCardBodies(world, { thresholdChars: 1200, maxPerPass: 40 });
      if (spillRes.spilled > 0) {
        stepMutatedVault = true;
      }
    }
    if (stepMutatedVault || stepMutatedLexicon) {
      syncWorldAndPersist({
        reindex: stepNeedsReindex && world.cards.size <= 2000,
        saveVault: stepMutatedVault,
        saveLexicon: stepMutatedLexicon,
      });
    }
    const finalScanOut = world.cards.size <= 600 && promotedWhisper
      ? runCanonReconciliationScan(observer, role)
      : cachedReconcileScan;
    const postWhispers = getActiveParsedWhispers();
    const postDbUsage = currentDbUsage(world);
    const postCapStatus = evaluateDatabaseCapStatus(postDbUsage, sleepCycleRunner.caps);
    const postQueue = buildGroupedWhisperQueue(postWhispers);
    const { displayState, displayReason } = computeSleepDisplayState({
      capStatus: postCapStatus,
      appliedCount: appliedThisStep,
      stagedCount: stagedThisStep,
      lmStatus: sleepCycleRunner.lmStatus,
      queuedWhispers: postQueue.queuedCount,
      deferredWhispers: postQueue.deferredCount,
    });
    sleepCycleRunner.lastStepSummary = {
      stepAction,
      displayState,
      displayReason,
      appliedCount: appliedThisStep,
      stagedCount: stagedThisStep,
    };
    const stepDurationMs = Date.now() - stepStartMs;
    const cSum = coreSleep.summary;
    const incInfo = coreSleep.incremental;
    const goapPlan = coreSleep.goapPlan ?? null;
    const appliedActions = coreSleep.proposals
      .filter((p) => p.applied)
      .slice(0, 30)
      .map((p) => ({
        job: p.job,
        targetNuid: p.targetNuid ?? null,
        summary: p.summary,
        confidenceMilli: p.confidenceMilli,
      }));
    const goapOrderNote = goapPlan?.jobOrder?.length ? `, goap=[${goapPlan.jobOrder.join('>')}]` : '';
    const workBreakdown = `merges=${cSum.duplicatesMerged}, links=${cSum.linksAdded}, tbds=${cSum.tbdsSettled}, conf=${cSum.confidenceRevisedUp + cSum.confidenceRevisedDown}, ctx=${cSum.contextBuilt}, scan=${incInfo?.cardsScanned ?? 0}/${incInfo?.totalActiveCards ?? 0}${goapOrderNote}`;
    pushSleepLog({
      cycle: cycleNum,
      action: stepAction,
      detail: `${displayState} · ${workBreakdown}, staged=${stagedThisStep}${dequeuedWhisper ? `, queue#1=${dequeuedWhisper.label}(${dequeuedWhisper.status})` : ''}${taskStepped ? `, task=${taskStepped.nuid}[${taskStepped.stepIndex}/${taskStepped.totalSteps} ${taskStepped.currentStep}]` : ''}, remQueue=${postQueue.queuedCount}${promotedWhisper ? `, promoted=${promotedWhisper}` : ''} (${stepDurationMs}ms)`,
    });
    const postStatus = getSleepCycleStatus(postWhispers);
    appendSleepTelemetryEvent({
      eventType: 'sleep_cycle_step',
      system: 'Sleep Cycle',
      cycle: cycleNum,
      action: stepAction,
      displayState,
      durationMs: stepDurationMs,
      heapUsedMb: postStatus.dbUsage.heapUsedMb,
      cycleActions,
      stagedThisStep,
      hygieneDismissed,
      hygieneCardsRepaired,
      coreSleepSummary: cSum,
      goapPlan,
      appliedActions,
      incremental: incInfo ?? null,
      dequeuedWhisper,
      promotedWhisper,
      newlyDiscovered,
      newlyContradicted,
      taskStepped,
      queueSnapshot: {
        queuedCount: postStatus.whisperQueue.queuedCount,
        stagedCount: postStatus.whisperQueue.stagedCount,
        deferredCount: postStatus.whisperQueue.deferredCount,
      },
      dbUsage: postStatus.dbUsage,
    });
    return {
      ok: true,
      cycle: cycleNum,
      durationMs: stepDurationMs,
      stepAction,
      progressed,
      appliedCount: appliedThisStep,
      stagedCount: stagedThisStep,
      lmStatus: sleepCycleRunner.lmStatus,
      displayState,
      displayReason,
      cycleActions,
      newlyDiscovered,
      newlyContradicted,
      dequeuedWhisper,
      promotedWhisper,
      taskStepped,
      coreSleep,
      reconcile: finalScanOut,
      status: postStatus,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sleepCycleRunner.stats.consecutiveErrors += 1;
    sleepCycleRunner.lastStepSummary = {
      stepAction: 'error',
      displayState: 'error',
      displayReason: msg,
      appliedCount: 0,
      stagedCount: 0,
    };
    pushSleepLog({ cycle: sleepCycleRunner.stats.cyclesRun + 1, action: 'step_error', error: msg });
    errorStore.record({
      severity: 'error',
      source: 'sleep-cycle:step',
      route: 'runSingleSleepCycleStep',
      statusCode: 500,
      message: msg,
      stack: err instanceof Error ? err.stack : undefined,
    });
    return {
      ok: false,
      error: msg,
      status: getSleepCycleStatus(),
    };
  } finally {
    sleepCycleRunner.inFlight = false;
    if (sleepJob) {
      finishActiveJob(sleepJob, sleepStopped ? 'stopped' : 'completed', {
        stopped: sleepStopped,
        message: sleepStopped ? 'Sleep step stopped between stages.' : 'Sleep step complete.',
      });
    }
  }
}

function classifyFailureBucket(rawReason) {
  const r = String(rawReason ?? '').toLowerCase();
  if (!r) return 'unspecified';
  if (r.includes('context bleed')) return 'context_bleed';
  if (r.includes('corrupted') || r.includes('non-english') || r.includes('foreign')) return 'corrupted_script';
  if (r.includes('meta-placeholder')) return 'meta_placeholder';
  if (r.includes('circular') || r.includes('substantive definition')) return 'circular_or_low_info';
  if (r.includes('no valid distinct meronym')) return 'no_distinct_meronyms';
  if (r.includes('bad whisper hypernym') || r.includes('repair bad whisper hypernym')) return 'bad_hypernym';
  if (r.includes('contradiction') || r.includes('opposing tokens')) return 'antonym_contradiction';
  if (r.includes('non-json')) return 'non_json_output';
  if (r.includes('spin-loop')) return 'spin_guard_deferred';
  if (r.includes('econnrefused') || r.includes('timeout') || r.includes('fetch failed') || r.includes('http 5')) return 'transport_error';
  return 'other_verifier_rejection';
}

function buildSleepTelemetryAnalysisReport() {
  const world = state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const rawWhispers = getActiveParsedWhispers();
  const qInfo = buildGroupedWhisperQueue(rawWhispers);
  const sleepStatus = getSleepCycleStatus(rawWhispers);

  // 1. Transducer Event Aggregation (persisted + in-memory, scoped to activeWorkspaceId)
  const wsId = activeWorkspaceId || 'default';
  const scopedEvents = sleepTelemetryEvents.filter((e) => !e.workspaceId || e.workspaceId === wsId);
  const transducerEvents = scopedEvents.filter((e) => e.eventType === 'lm_transducer');
  const cycleEvents = scopedEvents.filter((e) => e.eventType === 'sleep_cycle_step');
  const systemActionCounts = {};
  const recentGoapPlans = [];
  const recentSystemEvents = [];
  for (const ev of scopedEvents) {
    const sysName = String(ev.system || ev.source || ev.eventType || 'Odin');
    systemActionCounts[sysName] = (systemActionCounts[sysName] ?? 0) + 1;
    if (recentSystemEvents.length < 40) {
      recentSystemEvents.push({
        id: ev.id,
        timestamp: ev.timestamp,
        eventType: ev.eventType,
        system: sysName,
        stage: ev.stage ?? ev.action ?? ev.outcome ?? ev.trigger ?? 'event',
        summary:
          ev.summary ??
          (ev.eventType === 'sleep_cycle_step'
            ? `Cycle #${ev.cycle ?? '?'}: merges=${ev.coreSleepSummary?.duplicatesMerged ?? 0}, links=${ev.coreSleepSummary?.linksAdded ?? 0}, tbds=${ev.coreSleepSummary?.tbdsSettled ?? 0}, ctx=${ev.coreSleepSummary?.contextBuilt ?? 0}`
            : ev.eventType === 'norn_plan'
              ? `Goal ${ev.goalId || 'none'} -> [${(ev.steps ?? []).join(', ')}]`
              : ev.eventType === 'heartbeat_tick'
                ? `Tick #${ev.tick}: agenda=${ev.agendaCount ?? 0}, storylets=${ev.storyletCount ?? 0}, dirty=${ev.dirtySlots ?? 0}`
                : ev.eventType === 'lm_transducer'
                  ? `${ev.target || 'term'} -> ${ev.outcome || 'staged'} (${ev.latencyMs ?? 0}ms)`
                  : String(ev.eventType ?? 'event')),
        durationMs: ev.durationMs ?? ev.latencyMs ?? null,
        appliedCount: Array.isArray(ev.appliedActions) ? ev.appliedActions.length : undefined,
      });
    }
    if (recentGoapPlans.length < 15) {
      if (ev.eventType === 'sleep_cycle_step' && ev.goapPlan) {
        recentGoapPlans.push({
          timestamp: ev.timestamp,
          system: 'Sleep STRIPS/GOAP',
          cycle: ev.cycle ?? null,
          goalId: ev.goapPlan.goalId,
          steps: ev.goapPlan.plannedActionIds ?? [],
          budgetByJob: ev.goapPlan.budgetByJob ?? {},
          totalPlanCost: ev.goapPlan.totalPlanCost ?? 0,
        });
      } else if (ev.eventType === 'norn_plan') {
        recentGoapPlans.push({
          timestamp: ev.timestamp,
          system: 'Norn GOAP',
          cycle: null,
          goalId: ev.goalId ?? null,
          steps: ev.steps ?? [],
          affordanceCount: ev.affordanceCount ?? 0,
          gapCount: ev.gapCount ?? 0,
        });
      }
    }
  }

  const latencies = transducerEvents
    .map((e) => Number(e.latencyMs))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  const avgLatencyMs =
    latencies.length > 0 ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length) : 0;
  const p95LatencyMs =
    latencies.length > 0 ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;

  const outcomeCounts = {
    accepted: 0,
    staged: 0,
    rejected_by_verifier: 0,
    unresolved: 0,
    transport_error: 0,
  };
  const rejectionPareto = {};
  const rejectionSamples = [];

  for (const ev of transducerEvents) {
    const out = ev.outcome || 'unresolved';
    outcomeCounts[out] = (outcomeCounts[out] ?? 0) + 1;
    if (out === 'rejected_by_verifier' || out === 'unresolved' || out === 'transport_error') {
      const bucket = ev.rejectionCategory || classifyFailureBucket(ev.errorReason || (ev.violations ?? []).join('; '));
      rejectionPareto[bucket] = (rejectionPareto[bucket] ?? 0) + 1;
      if (rejectionSamples.length < 25) {
        rejectionSamples.push({
          id: ev.id,
          at: ev.timestamp,
          source: ev.source,
          target: ev.target,
          bucket,
          latencyMs: ev.latencyMs ?? 0,
          reason: ev.errorReason || (ev.violations ?? []).join('; '),
          rawResponse: String(ev.rawResponse ?? '').slice(0, 260),
          promptPreview: String(ev.prompt ?? '').slice(0, 220),
          parsedCandidate: ev.parsedCandidate ?? null,
        });
      }
    }
  }

  // 2. Also fold in currently active deferred & fact-check-flagged whispers (captures retrospective runs)
  const liveDeferredBreakdown = {};
  const liveDeferredItems = [];
  for (const w of rawWhispers) {
    if (w.attemptInfo) {
      const bucket = classifyFailureBucket(w.attemptInfo.error || w.attemptInfo.status);
      liveDeferredBreakdown[bucket] = (liveDeferredBreakdown[bucket] ?? 0) + 1;
      liveDeferredItems.push({
        whisperId: w.id,
        kind: w.kind,
        term: w.term || w.targetTitle || w.field || w.id,
        status: w.attemptInfo.status,
        bucket,
        error: w.attemptInfo.error,
        attempts: w.attemptInfo.attempts ?? 1,
        at: w.attemptInfo.at,
      });
    }
    if (w.stagedProposal?.factCheckStatus) {
      const bucket = classifyFailureBucket((w.stagedProposal.factCheckNotes ?? []).join('; ') || w.stagedProposal.factCheckStatus);
      liveDeferredBreakdown[bucket] = (liveDeferredBreakdown[bucket] ?? 0) + 1;
      liveDeferredItems.push({
        whisperId: w.id,
        kind: w.kind,
        term: w.term || w.targetTitle || w.field || w.id,
        status: `staged_${w.stagedProposal.factCheckStatus}`,
        bucket,
        error: (w.stagedProposal.factCheckNotes ?? []).join('; ') || w.stagedProposal.factCheckStatus,
        attempts: 1,
        at: w.stagedProposal.createdAt,
      });
    }
  }

  // 3. Vault, Lexicon & Link Quality Forensics
  const cardSigDist = {};
  const corruptedGlossCards = [];
  const templateDriftConceptCards = [];
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    cardSigDist[c.sig || 'CPT'] = (cardSigDist[c.sig || 'CPT'] ?? 0) + 1;
    if (hasCorruptedOrForeignScript(c.content ?? '')) {
      corruptedGlossCards.push({ nuid: c.nuid, title: c.title, sig: c.sig, sample: String(c.content ?? '').slice(0, 120) });
    }
    if (isLexicalConceptCard(c) && c.templateId !== 'yggdrasil-lexical-node') {
      templateDriftConceptCards.push({ nuid: c.nuid, title: c.title, sig: c.sig, templateId: c.templateId });
    }
  }

  const allSynsets = lexicon.listSynsets();
  const seedSynsetCount = allSynsets.filter((s) => s.status === 'seed' || s.provenance === 'yggdrasil-seed').length;
  const autoHypernymStubs = allSynsets
    .filter((s) => s.tags?.includes('auto-hypernym') || s.id.endsWith('.part'))
    .map((s) => ({ id: s.id, lemma: s.lemma, pos: s.pos, hyponymCount: (s.hyponymIds ?? []).length, gloss: s.gloss }));
  const verifiedLearnedCount = allSynsets.length - seedSynsetCount - autoHypernymStubs.length;

  const linkVerbDist = {};
  for (const l of world.links) {
    if (!l) continue;
    const key = `${l.axis || 'associative'}:${l.relationshipType || 'relates_to'}`;
    linkVerbDist[key] = (linkVerbDist[key] ?? 0) + 1;
  }

  // 4. Training Refinery Summary
  let refineryTotal = 0;
  const refineryBySource = {};
  try {
    const refPath = getActiveWorkspacePaths().refineryPath;
    if (fs.existsSync(refPath)) {
      const lines = fs.readFileSync(refPath, 'utf8').trim().split('\n').filter(Boolean);
      refineryTotal = lines.length;
      for (const line of lines) {
        try {
          const row = JSON.parse(line);
          const src = row.source || row.format || 'unknown';
          refineryBySource[src] = (refineryBySource[src] ?? 0) + 1;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }

  const totalTransducerCalls = transducerEvents.length;
  const passCount = outcomeCounts.accepted + outcomeCounts.staged;
  const acceptanceRatePct =
    totalTransducerCalls > 0 ? Math.round((passCount / totalTransducerCalls) * 1000) / 10 : null;

  const combinedPareto = { ...liveDeferredBreakdown };
  for (const [k, v] of Object.entries(rejectionPareto)) {
    combinedPareto[k] = Math.max(combinedPareto[k] ?? 0, v);
  }
  const sortedPareto = Object.entries(combinedPareto)
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({ category, count }));

  const mdLines = [
    '# Odin Sleep Cycle & 0.5B Transducer Telemetry Report',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## 1. Sleep Runner & LM Throughput',
    `- Cycles Run (last session): ${sleepStatus.stats.cyclesRun} (stopReason: "${sleepStatus.stats.stopReason || (sleepStatus.running ? 'running' : 'idle')}")`,
    `- Whispers Resolved / Promoted / Deferred: ${sleepStatus.stats.whispersResolved} resolved, ${sleepStatus.stats.whispersPromoted ?? 0} promoted, ${sleepStatus.stats.whispersDeferred ?? 0} deferred`,
    `- Reconciliations Applied: ${sleepStatus.stats.reconciliationsApplied} (links: +${sleepStatus.stats.linksAdded}, reparents: ${sleepStatus.stats.reparentsApplied}, re-SIG: ${sleepStatus.stats.sigsUpdated})`,
    `- LM Single-Flight Mutex: ${sleepStatus.lmMutex.totalCompleted} total completed, maxConcurrent=${sleepStatus.lmMutex.maxConcurrentObserved}`,
    `- Transducer Telemetry Calls Logged: ${totalTransducerCalls} (avg=${avgLatencyMs}ms, p95=${p95LatencyMs}ms${acceptanceRatePct !== null ? `, passRate=${acceptanceRatePct}%` : ''})`,
    `- Memory Footprint: ${sleepStatus.dbUsage.heapUsedMb} MB / ${sleepStatus.caps.heapGuardMb} MB guard`,
    '',
    '## 2. Canon & Yggdrasil Quality Metrics',
    `- Vault Cards: ${sleepStatus.dbUsage.cards} (${Object.entries(cardSigDist).map(([k, v]) => `${k}:${v}`).join(', ')})`,
    `- Yggdrasil Synsets: ${allSynsets.length} (${seedSynsetCount} seed, ${verifiedLearnedCount} verified learned, ${autoHypernymStubs.length} auto-hypernym/part stubs)`,
    `- Semantic Links: ${sleepStatus.dbUsage.links} (${Object.entries(linkVerbDist).map(([k, v]) => `${k}=${v}`).join(', ')})`,
    `- Training Refinery SFT Rows: ${refineryTotal} (${Object.entries(refineryBySource).map(([k, v]) => `${k}:${v}`).join(', ')})`,
    `- Corrupted Gloss Cards Detected: ${corruptedGlossCards.length}`,
    `- Concept Card Template Drift Detected: ${templateDriftConceptCards.length}`,
    '',
    '## 3. Verifier Rejection & Quarantine Pareto Breakdown',
    ...(sortedPareto.length > 0
      ? sortedPareto.map((p) => `- **${p.category}**: ${p.count}`)
      : ['- No rejections or quarantined whispers active.']),
    '',
    '## 4. Sample Quarantined / Deferred Whispers',
    ...(liveDeferredItems.slice(0, 12).map((item) => `- \`${item.whisperId}\` (${item.term}) -> [${item.bucket}] ${item.error}`)),
    '',
    '## 5. All-Systems Activity & STRIPS/GOAP Plans',
    `- Activity Counts: ${Object.entries(systemActionCounts).map(([k, v]) => `${k}:${v}`).join(', ') || 'none'}`,
    ...(recentGoapPlans.slice(0, 6).map((gp) => `- [${gp.system}] goal=${gp.goalId} steps=[${(gp.steps ?? []).join(' -> ')}]`)),
  ];

  return {
    generatedAt: new Date().toISOString(),
    logFilePath: 'data/odin-sleep-telemetry.jsonl',
    totalEventsLogged: sleepTelemetryEvents.length,
    systemActionCounts,
    recentGoapPlans,
    recentSystemEvents,
    runnerStats: sleepStatus.stats,
    lmMutex: sleepStatus.lmMutex,
    queueCounts: {
      queuedCount: qInfo.queuedCount,
      stagedCount: qInfo.stagedCount,
      deferredCount: qInfo.deferredCount,
    },
    transducerMetrics: {
      totalCalls: totalTransducerCalls,
      avgLatencyMs,
      p95LatencyMs,
      acceptanceRatePct,
      outcomeCounts,
    },
    canonQuality: {
      cards: sleepStatus.dbUsage.cards,
      cardSigDistribution: cardSigDist,
      totalSynsets: allSynsets.length,
      seedSynsetCount,
      verifiedLearnedCount,
      autoHypernymStubCount: autoHypernymStubs.length,
      autoHypernymStubs: autoHypernymStubs.slice(0, 15),
      links: sleepStatus.dbUsage.links,
      linkVerbDistribution: linkVerbDist,
      refineryTotal,
      refineryBySource,
      corruptedGlossCards,
      templateDriftConceptCards,
    },
    rejectionPareto: sortedPareto,
    liveDeferredItems: liveDeferredItems.slice(0, 30),
    recentTransducerEvents: transducerEvents.slice(0, 25),
    recentCycleEvents: cycleEvents.slice(0, 25),
    markdownReport: mdLines.join('\n'),
  };
}

function scheduleNextSleepCycle(delayMs) {
  if (!sleepCycleRunner.running || sleepCycleRunner.stopRequested) return;
  if (sleepCycleRunner.timer) {
    clearTimeout(sleepCycleRunner.timer);
    sleepCycleRunner.timer = null;
  }
  sleepCycleRunner.timer = setTimeout(async () => {
    sleepCycleRunner.timer = null;
    if (!sleepCycleRunner.running || sleepCycleRunner.stopRequested) return;
    try {
      const runningJob = jobs.getActiveJob();
      if (runningJob && runningJob.kind !== 'sleep') {
        // An ingest or import is running; wait for it instead of competing for writes.
        scheduleNextSleepCycle(1000);
        return;
      }
      if (sleepCycleRunner.stats.cyclesRun >= sleepCycleRunner.maxCycles) {
        stopSleepCycleRunner(`Completed max cycle limit (${sleepCycleRunner.stats.cyclesRun}/${sleepCycleRunner.maxCycles})`);
        return;
      }
      const res = await runSingleSleepCycleStep();
      if (res.heapGuard) return;
      if (sleepCycleRunner.stats.consecutiveErrors >= 3) {
        stopSleepCycleRunner(`Circuit breaker paused after ${sleepCycleRunner.stats.consecutiveErrors} LM errors`);
        return;
      }
      if (sleepCycleRunner.stats.idleCycles >= 3) {
        stopSleepCycleRunner('Canon converged — no remaining safe actions or discoveries');
        return;
      }
      if (sleepCycleRunner.stats.cyclesRun >= sleepCycleRunner.maxCycles) {
        stopSleepCycleRunner(`Completed max cycle limit (${sleepCycleRunner.stats.cyclesRun}/${sleepCycleRunner.maxCycles})`);
        return;
      }
      if (sleepCycleRunner.running && !sleepCycleRunner.stopRequested) {
        const worldNow = state.engine.store.getWorld('default');
        const dbUsageNow = currentDbUsage(worldNow);
        const qNow = buildGroupedWhisperQueue();
        const adaptive = computeAdaptiveSleepSchedule({
          world: worldNow,
          activeWhispersCount: qNow.queuedCount,
          idleCycles: sleepCycleRunner.stats.idleCycles,
          consecutiveErrors: sleepCycleRunner.stats.consecutiveErrors,
          usage: dbUsageNow,
          config: {
            minCooldownMs: SLEEP_CYCLE_DEFAULTS.minCooldownMs,
            maxCooldownMs: SLEEP_CYCLE_DEFAULTS.maxCooldownMs,
            baseCooldownMs: sleepCycleRunner.cooldownMs,
            maxActionsPerCycle: sleepCycleRunner.maxActionsPerCycle,
            highConfidenceThreshold: sleepCycleRunner.highConfidenceThreshold,
            caps: sleepCycleRunner.caps,
          },
        });
        sleepCycleRunner.stats.adaptiveDelayMs = adaptive.nextCooldownMs;
        if (adaptive.converged) {
          stopSleepCycleRunner(adaptive.stopReason || 'Canon converged — adaptive sleep schedule resting');
          return;
        }
        scheduleNextSleepCycle(adaptive.nextCooldownMs);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushSleepLog({ cycle: sleepCycleRunner.stats.cyclesRun + 1, action: 'timer_error', error: msg });
      stopSleepCycleRunner(`Sleep timer paused safely: ${msg}`);
    }
  }, Math.max(250, delayMs));
}

function promoteStagedSynthesisById(proposalId, { observer = 'creator:odin' } = {}) {
  const st = state.stagedSynthesisProposals.get(proposalId);
  if (!st) {
    return { ok: false, error: `Staged synthesis "${proposalId}" not found.` };
  }
  const world = state.engine.store.getWorld('default');
  const ymirGate = verifySynthesisCandidateInYmirSandbox(
    world,
    { title: st.title, thesisStatement: st.thesisStatement, loreScript: st.loreScript },
    { observer, role: observer.startsWith('creator:') ? 'creator' : 'agent' },
  );
  if (!ymirGate.ok) {
    return { ok: false, error: `Ymir sandbox brake blocked promotion: ${ymirGate.reasons.join(' | ')}` };
  }
  const lexicon = getDefaultYggdrasilLexicon();
  const safeSig = resolveRecognizedSigil(st.sig ?? 'CPT', 'CPT');
  const batchId = `synth-prom-${Date.now().toString(36)}`;

  const existingCard = findCardByRef(world, st.title);
  const thesisNuid = existingCard
    ? existingCard.nuid
    : allocateNextNuid(world, 'ODIN', safeSig, st.title, 'SYD');

  const cleanSynthTags = (st.tags ?? []).filter(
    (t) => !['source-box', 'odin-task', 'source-passage', 'auto-ingested'].includes(String(t).trim().toLowerCase()),
  );
  const derivedTags = lexicon.deriveSemanticTagsForSynset({
    lemma: st.title,
    pos: 'NOUN',
    gloss: st.thesisStatement,
    sig: safeSig,
    hypernymId: st.sharedAnchors?.[0] ?? null,
    existingTags: [...cleanSynthTags, 'emergent-thesis', st.kind.replace(/_/g, '-')],
  });

  const focalTitles = (st.focalNodes ?? []).map((f) => f.title).filter(Boolean);
  const fields = {
    ...(existingCard?.fields ?? {}),
    odin_epistemic_role: 'emergent_thesis',
    odin_synthesis_kind: st.kind,
    synthesized_sources: focalTitles.join(', '),
    ...(st.sharedAnchors?.length ? { shared_anchors: st.sharedAnchors.join(', ') } : {}),
    ...(st.tensionTokens?.length ? { dialectical_tensions: st.tensionTokens.join(', ') } : {}),
  };

  if (existingCard) {
    state.engine.commands.card.update({
      actor: observer,
      batchId,
      mode: 'discovery',
      nuid: thesisNuid,
      patch: {
        title: st.title,
        sig: safeSig,
        type: safeSig,
        tags: derivedTags.tags,
        content: st.thesisStatement,
        fields,
      },
      replaceFields: false,
    });
  } else {
    state.engine.commands.card.create({
      actor: observer,
      batchId,
      mode: 'discovery',
      card: {
        nuid: thesisNuid,
        title: st.title,
        sig: safeSig,
        type: safeSig,
        templateId: getDefaultTemplateForSig(safeSig)?.id,
        tags: derivedTags.tags,
        content: st.thesisStatement,
        fields,
      },
    });
  }

  let linksCreated = 0;
  for (const fn of st.focalNodes ?? []) {
    const tgtCard =
      (fn.cardNuid ? world.cards.get(fn.cardNuid) : null) ??
      findCardByRef(world, fn.title);
    if (tgtCard && tgtCard.nuid !== thesisNuid) {
      if (!hasDuplicateLink(world, thesisNuid, tgtCard.nuid, 'synthesizes', 'forward', 'epistemic')) {
        state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-syn'),
            sourceNuid: thesisNuid,
            targetNuid: tgtCard.nuid,
            relationshipType: 'synthesizes',
            direction: 'forward',
            axis: 'epistemic',
            isBidirectional: false,
          },
        });
        linksCreated += 1;
      }
    }
  }

  for (const pe of st.proposedEdges ?? []) {
    if (world.cards.has(pe.sourceNuid) && world.cards.has(pe.targetNuid)) {
      if (!hasDuplicateLink(world, pe.sourceNuid, pe.targetNuid, pe.relationshipType, pe.direction, pe.axis)) {
        state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-brg'),
            sourceNuid: pe.sourceNuid,
            targetNuid: pe.targetNuid,
            relationshipType: pe.relationshipType,
            direction: pe.direction,
            axis: pe.axis,
            isBidirectional: pe.direction === 'bidirectional',
          },
        });
        linksCreated += 1;
      }
    }
  }

  appendRefineryRecord({
    id: `sft-thesis-${slugifyToken(st.title)}-${Date.now().toString(36)}`,
    format: 'sft',
    source: 'inhouse_cognitive_synthesis',
    system: 'Odin In-House Cognitive Synthesizer: weave emergent thesis card and directional edges from resonant or dialectically contrasting nodes.',
    prompt: `Synthesize ${st.kind} across ${focalTitles.join(' and ')} (anchors: ${(st.sharedAnchors ?? []).join(', ')}).`,
    chosen: st.loreScript || st.thesisStatement,
    metadata: { thesisNuid, kind: st.kind, sig: safeSig, linksCreated },
  });

  state.stagedSynthesisProposals.delete(proposalId);
  syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
  recordTrace('Cognitive Synthesis', 'promoted', `Promoted emergent thesis "${st.title}" (${thesisNuid}) with ${linksCreated} link(s).`);

  return {
    ok: true,
    promotedId: proposalId,
    thesisNuid,
    title: st.title,
    sig: safeSig,
    tags: derivedTags.tags,
    linksCreated,
    batchId,
  };
}

async function runInHouseCognitiveSynthesisPass({
  observer = 'creator:odin',
  role = 'creator',
  selectedNuids = [],
  clusterId = null,
  commitMode = 'stage',
  useLoopbackLm = false,
  endpointUrl = '',
  apiFormat = 'ollama',
  modelName = 'qwen2.5:0.5b',
  maxNew = 2,
} = {}) {
  const world = state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const visibleCards = state.engine.queries.card.list({ observer, role });
  const rawWhispers = Array.from(world.whispers.values()).filter((w) => !w.dismissed);

  let clusters = discoverSynthesizableClusters({
    cards: visibleCards,
    links: world.links,
    whispers: rawWhispers,
    lexicon,
    ...(selectedNuids.length > 0 ? { selectedNuids } : {}),
    maxClusters: Math.max(4, maxNew * 3),
  });

  if (clusterId) {
    const exact = clusters.find((c) => c.clusterId === clusterId);
    if (exact) clusters = [exact];
  }

  const staged = [];
  const committed = [];

  for (const cl of clusters) {
    if (staged.length + committed.length >= maxNew) break;
    if (!clusterId && selectedNuids.length === 0 && state.stagedSynthesisProposals.has(cl.clusterId)) {
      continue;
    }
    if (findCardByRef(world, cl.proposedThesisTitle)) {
      continue;
    }

    const woven = synthesizeCognitiveThesisFromCluster(cl);
    let finalStatement = woven.thesisStatement;
    let synthMode = 'inhouse-neuro-symbolic';

    // Optional single-flight Loopback LM linguistic refinement (only if requested and LM is idle or normal priority)
    if (useLoopbackLm && endpointUrl && isLoopbackEndpoint(endpointUrl) && !getLoopbackLmMutexStatus().inFlight) {
      const lmRes = await callRawLoopbackLm({
        endpointUrl,
        apiFormat,
        modelName,
        timeoutMs: 35_000,
        lockSource: 'cognitive-synthesis',
        lockLabel: woven.title,
        lockPriority: 'passive',
        systemPrompt:
          'You refine an Odin neuro-symbolic thesis synthesis into 1-2 crisp analytical sentences preserving all named concepts and domain relationships.',
        prompt: [
          `Thesis Title: ${woven.title} (${woven.sig})`,
          `Source Concepts: ${cl.focalNodes.map((f) => `${f.title} [${f.sig}]`).join(' + ')}`,
          `Shared Anchors: ${cl.sharedAnchors.join(', ') || 'domain affinity'}`,
          cl.tensionTokens.length > 0 ? `Dialectical Contrast: ${cl.tensionTokens.join(', ')}` : '',
          `In-House Tracery Draft: ${woven.thesisStatement}`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
      if (lmRes.ok && lmRes.text.length >= 20) {
        finalStatement = lmRes.text.replace(/^["']|["']$/g, '').trim();
        synthMode = 'inhouse+loopback-slm';
      }
    }

    const ymirCheck = verifySynthesisCandidateInYmirSandbox(
      world,
      { title: woven.title, thesisStatement: finalStatement, loreScript: woven.loreScript },
      { observer, role },
    );
    if (!ymirCheck.ok) {
      recordTrace('Cognitive Synthesis', 'ymir_blocked', ymirCheck.reasons.join(' | '));
      continue;
    }

    const proposalObj = {
      id: cl.clusterId,
      clusterId: cl.clusterId,
      kind: cl.kind,
      title: woven.title,
      sig: woven.sig,
      thesisStatement: finalStatement,
      tags: woven.tags,
      loreScript: woven.loreScript,
      scoredSentence: woven.scoredSentence,
      focalNodes: cl.focalNodes,
      sharedAnchors: cl.sharedAnchors,
      tensionTokens: cl.tensionTokens,
      proposedEdges: cl.proposedEdges,
      confidence: woven.confidence,
      rationale: cl.rationale,
      wantTraceRef: cl.wantTraceRef ?? `synth:${cl.clusterId}`,
      mode: synthMode,
      createdAt: new Date().toISOString(),
    };

    state.stagedSynthesisProposals.set(cl.clusterId, proposalObj);
    if (commitMode === 'commit') {
      const prom = promoteStagedSynthesisById(cl.clusterId, { observer });
      if (prom.ok) committed.push(prom);
    } else {
      staged.push(proposalObj);
    }
  }

  return {
    ok: true,
    discoveredClusters: clusters.length,
    staged,
    committed,
  };
}

async function callRawLoopbackLm({
  endpointUrl,
  apiFormat = 'ollama',
  modelName = 'qwen2.5:0.5b',
  prompt,
  systemPrompt = 'You are a helpful local AI assistant. Answer the user directly and concisely.',
  timeoutMs = 60_000,
  lockSource = 'loopback-lm',
  lockLabel = '',
  lockPriority = 'normal',
  statelessWipe = false,
  numCtx = undefined,
  temperature = undefined,
  keepAlive = undefined,
  grammar = undefined,
}) {
  const cleanUrl = String(endpointUrl ?? '').trim();
  if (!cleanUrl || !isLoopbackEndpoint(cleanUrl)) {
    return { ok: false, error: 'Blocked non-loopback or missing endpoint URL', latencyMs: 0 };
  }
  const isOpenAi = apiFormat === 'openai-compat' || cleanUrl.includes('/chat/completions');
  const effTemp = Number.isFinite(Number(temperature)) ? Number(temperature) : (statelessWipe ? 0.15 : 0.3);
  const effNumCtx = Number.isFinite(Number(numCtx)) ? Math.max(256, Math.trunc(Number(numCtx))) : (statelessWipe ? 2048 : undefined);
  const startedAt = Date.now();
  try {
    return await withLoopbackLmLock(
      { source: lockSource, label: lockLabel || modelName, priority: lockPriority },
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const ollamaOptions = { temperature: effTemp, num_predict: 384 };
          if (effNumCtx !== undefined) ollamaOptions.num_ctx = effNumCtx;
          const ollamaPayload = {
            model: modelName,
            system: systemPrompt,
            prompt,
            stream: false,
            options: ollamaOptions,
          };
          if (grammar && typeof grammar === 'string') ollamaPayload.grammar = grammar;
          if (statelessWipe) ollamaPayload.context = [];
          if (keepAlive !== undefined) ollamaPayload.keep_alive = keepAlive;

          const resp = await fetch(cleanUrl, {
            method: 'POST',
            redirect: 'error',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              isOpenAi
                ? {
                  model: modelName,
                  temperature: effTemp,
                  messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: prompt },
                  ],
                }
                : ollamaPayload,
            ),
            signal: controller.signal,
          });
          if (!resp.ok) {
            const errTxt = await resp.text().catch(() => '');
            return {
              ok: false,
              error: `Loopback HTTP ${resp.status}: ${errTxt.slice(0, 140) || resp.statusText}`,
              latencyMs: Date.now() - startedAt,
            };
          }
          const data = await resp.json();
          const rawText = isOpenAi ? data?.choices?.[0]?.message?.content : data?.response;
          const text = String(rawText ?? '').trim();
          if (!text) {
            return { ok: false, error: 'Empty response from local LM', latencyMs: Date.now() - startedAt };
          }
          return { ok: true, text, latencyMs: Date.now() - startedAt };
        } finally {
          clearTimeout(timer);
        }
      },
    );
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - startedAt };
  }
}

function parseDirectTeachCommand(message) {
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

function collectChatOdinTelemetry({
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

  const focalCard =
    focalNuid && world.cards.has(focalNuid)
      ? state.engine.queries.card.get({ nuid: focalNuid, observer, role })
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

function buildOfflineGroundedReply({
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
  if (isGapQuery) {
    for (const rawCard of world.cards.values()) {
      if (rawCard.nuid === ROOT_ANCHOR_NUID || rawCard.deleted || isColdStorageCard(rawCard)) continue;
      const visible = state.engine.queries.card.get({ nuid: rawCard.nuid, observer, role });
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
      return String(a.title ?? '').localeCompare(String(b.title ?? ''));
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
    const visible = state.engine.queries.card.get({ nuid, observer, role });
    if (!visible) continue;
    const sourcesRaw = String(visible.fields?.source_docs ?? visible.fields?.source_doc ?? '').trim();
    const mergeCands = String(visible.fields?.merge_candidates ?? '').trim();
    const visibleLinks = [];
    const seenLinks = new Set();
    let totalLinkCount = 0;
    for (const link of world.links) {
      if (link.sourceNuid !== visible.nuid && link.targetNuid !== visible.nuid) continue;
      totalLinkCount += 1;
      if (visibleLinks.length >= 5) continue;
      const otherNuid = link.sourceNuid === visible.nuid ? link.targetNuid : link.sourceNuid;
      const otherVisible = state.engine.queries.card.get({ nuid: otherNuid, observer, role });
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

function clipText(str, maxChars) {
  const s = String(str ?? '');
  if (!s) return '';
  return s.length <= maxChars ? s : `${s.slice(0, maxChars)}\n... (truncated ${s.length - maxChars} chars)`;
}

function formatNodePreview(nodes, limit = 30) {
  if (!Array.isArray(nodes) || nodes.length === 0) return 'Final Answer: []';
  const head = nodes.slice(0, limit).join(', ');
  const tail = nodes.length > limit ? `, ... (+${nodes.length - limit} more)` : '';
  return `Final Answer: [${head}${tail}]`;
}

function readJsonBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let byteLen = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      byteLen += chunk.length;
      if (byteLen > maxBytes) {
        settled = true;
        req.destroy();
        const err = new Error(`Body too large (exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit)`);
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      if (byteLen === 0) {
        resolve({});
        return;
      }
      const ctype = String(req.headers['content-type'] ?? '').toLowerCase();
      if (ctype && !ctype.includes('application/json') && !ctype.includes('+json')) {
        const err = new Error('Unsupported Content-Type: expected application/json.');
        err.statusCode = 415;
        reject(err);
        return;
      }
      try {
        const raw = Buffer.concat(chunks, byteLen).toString('utf8');
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch (err) {
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (!settled) reject(err);
    });
  });
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.end(body);
}

const ALLOWED_LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

function extractHostHeaderHostname(hostHeader) {
  const raw = String(hostHeader ?? '').trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const closeIdx = raw.indexOf(']');
    return closeIdx > 0 ? raw.slice(0, closeIdx + 1) : raw;
  }
  const colonIdx = raw.indexOf(':');
  return colonIdx > 0 ? raw.slice(0, colonIdx) : raw;
}

function isOriginAllowed(req) {
  const hostName = extractHostHeaderHostname(req.headers.host);
  if (hostName && !ALLOWED_LOCAL_HOSTNAMES.has(hostName)) {
    return 'Invalid Host header (local loopback only).';
  }
  const method = String(req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    const fetchSite = String(req.headers['sec-fetch-site'] ?? '').trim().toLowerCase();
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return 'Blocked cross-site mutating request (Sec-Fetch-Site).';
    }
    const originHeader = String(req.headers.origin ?? '').trim();
    if (originHeader) {
      try {
        const origUrl = new URL(originHeader);
        const origHost = origUrl.hostname.toLowerCase();
        if (origHost !== '127.0.0.1' && origHost !== 'localhost' && origHost !== '::1' && origHost !== '[::1]') {
          return 'Blocked cross-origin mutating request.';
        }
      } catch {
        return 'Malformed Origin header.';
      }
    }
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const securityViolation = isOriginAllowed(req);
  if (securityViolation) {
    sendJson(res, 403, { error: securityViolation });
    return;
  }
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);

  const asset = req.method === 'GET' ? STATIC_ASSETS.get(url.pathname) : undefined;
  if (asset) {
    try {
      const content = fs.readFileSync(path.join(__dirname, asset.file), 'utf8');
      res.writeHead(200, {
        'Content-Type': asset.contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
      });
      res.end(content);
    } catch (err) {
      const entry = errorStore.record({
        severity: 'error',
        source: 'server:static',
        route: url.pathname,
        statusCode: 500,
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
      sendJson(res, 500, { error: entry.message, plainEnglish: entry.plainEnglish, suggestion: entry.suggestion, errorId: entry.id });
    }
    return;
  }

  try {
    if (req.method === 'POST' && url.pathname === '/api/uploads/binary') {
      let decodedName = 'upload.pdf';
      try {
        decodedName = decodeURIComponent(String(req.headers['x-file-name'] ?? 'upload.pdf'));
      } catch {
        decodedName = String(req.headers['x-file-name'] ?? 'upload.pdf');
      }
      const staged = await receiveBinaryUpload(req, decodedName);
      sendJson(res, 200, staged);
      return;
    }

    if (req.method === 'DELETE' && url.pathname === '/api/uploads/binary') {
      const id = url.searchParams.get('id') ?? '';
      const deleted = cleanupStagedUpload(id.trim());
      sendJson(res, 200, { ok: true, deleted });
      return;
    }

    if (req.method === 'GET' && (url.pathname === '/api/state' || url.pathname === '/api/state/summary')) {
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const isSummaryAlias = url.pathname === '/api/state/summary';
      const fullParam = String(url.searchParams.get('full') ?? '').trim().toLowerCase();
      const modeParam = String(url.searchParams.get('mode') ?? '').trim().toLowerCase();
      const full = !isSummaryAlias && (fullParam === '1' || fullParam === 'true' || modeParam === 'full');
      const cardLimit = url.searchParams.has('cardLimit') ? Number(url.searchParams.get('cardLimit')) : undefined;
      const linkLimit = url.searchParams.has('linkLimit') ? Number(url.searchParams.get('linkLimit')) : undefined;
      sendJson(res, 200, buildStatePayload(observer, role, { full, cardLimit, linkLimit }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/cards') {
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const q = String(url.searchParams.get('q') ?? '').trim().toLowerCase();
      const sigFilter = String(url.searchParams.get('sig') ?? 'ALL').trim().toUpperCase();
      const offset = clampInt(url.searchParams.get('offset'), 0, 1_000_000, 0);
      const limit = clampInt(url.searchParams.get('limit'), 1, 200, 50);
      const activeDomainPack = resolveActiveDomainPack();
      const visibleCardsRaw = state.engine.queries.card.list({ observer, role });

      let matchedCards = visibleCardsRaw;
      if (sigFilter && sigFilter !== 'ALL') {
        matchedCards = matchedCards.filter((c) => String(c.sig ?? '').toUpperCase() === sigFilter);
      }
      if (q) {
        matchedCards = matchedCards.filter((c) => {
          if (c.title.toLowerCase().includes(q) || c.nuid.toLowerCase().includes(q)) return true;
          if (String(c.sig ?? '').toLowerCase().includes(q)) return true;
          if ((c.tags ?? []).some((t) => String(t).toLowerCase().includes(q))) return true;
          return String(c.content ?? '').slice(0, 400).toLowerCase().includes(q);
        });
      }

      const slice = matchedCards
        .slice(offset, offset + limit)
        .map((c) => formatStateCardSummary(c, activeDomainPack, 240));
      sendJson(res, 200, {
        ok: true,
        total: visibleCardsRaw.length,
        matched: matchedCards.length,
        offset,
        limit,
        hasMore: offset + slice.length < matchedCards.length,
        cards: slice,
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/links') {
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const nuidFilter = String(url.searchParams.get('nuid') ?? '').trim();
      const offset = clampInt(url.searchParams.get('offset'), 0, 1_000_000, 0);
      const limit = clampInt(url.searchParams.get('limit'), 1, 500, 100);
      const world = state.engine.store.getWorld('default');
      const visibleNuidSet = new Set(state.engine.queries.card.list({ observer, role }).map((c) => c.nuid));
      const authorClearance = isAuthorObserver(observer, role);
      const visibleLinksAll = world.links.filter((l) => {
        if (l.isSecret && !authorClearance) return false;
        const srcCard = world.cards.get(l.sourceNuid);
        const tgtCard = world.cards.get(l.targetNuid);
        if (srcCard?.deleted || tgtCard?.deleted) return false;
        if (authorClearance) return true;
        return visibleNuidSet.has(l.sourceNuid) && visibleNuidSet.has(l.targetNuid);
      });
      const filteredLinks = nuidFilter
        ? visibleLinksAll.filter((l) => l.sourceNuid === nuidFilter || l.targetNuid === nuidFilter)
        : visibleLinksAll;
      const slice = filteredLinks.slice(offset, offset + limit).map((l) => ({ ...l }));
      sendJson(res, 200, {
        ok: true,
        total: visibleLinksAll.length,
        matched: filteredLinks.length,
        offset,
        limit,
        hasMore: offset + slice.length < filteredLinks.length,
        links: slice,
      });
      return;
    }

    if (
      req.method === 'GET' &&
      (url.pathname === '/api/health' ||
        url.pathname === '/api/progress/status' ||
        (url.pathname === '/api/progress' && url.searchParams.get('format') === 'json'))
    ) {
      sendJson(res, 200, {
        ok: true,
        job: getJobSnapshot(),
        heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
        heartbeat: getHeartbeatSnapshot(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/core/heartbeat') {
      const core = getSessionCore();
      sendJson(res, 200, {
        ok: true,
        heartbeat: getHeartbeatSnapshot(),
        telemetry: core.getTelemetry(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/core/beliefs') {
      const entity = String(url.searchParams.get('entity') ?? '').trim();
      const ledger = ensureBeliefLedger();
      sendJson(res, 200, {
        ok: true,
        entity: entity || null,
        beliefs: entity ? ledger.getEntityBeliefs(entity) : [],
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/progress') {
      jobs.attachProgressSse(req, res);
      return;
    }

    if (
      req.method === 'POST' &&
      (url.pathname === '/api/jobs/stop' || url.pathname === '/api/ingest/stop' || url.pathname === '/api/progress/stop')
    ) {
      const stopRequested = requestStopActiveJob('Stopped by user');
      sendJson(res, 200, { ok: true, stopRequested, job: getJobSnapshot() });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reset') {
      const body = await readJsonBody(req);
      const clearErrors = body.clearErrors !== false;
      const clearErrorLogFile = body.clearErrorLogFile !== false;
      state = createCleanVaultSession();
      if (clearErrors) {
        errorStore.clear({ clearDisk: clearErrorLogFile });
      }
      if (body.clearPersonalVault === true) {
        try {
          const vp = getActiveWorkspacePaths().vaultPath;
          if (fs.existsSync(vp)) fs.unlinkSync(vp);
        } catch {
          // ignore
        }
        personalVaultLoaded = false;
      }
      if (typeof body.focalNuid === 'string' && body.focalNuid.trim()) {
        state.focalNuid = body.focalNuid.trim();
      }
      reindexWorldSemantics();
      getSessionCore({ forceFullSync: true });
      recordTrace(
        'Observatory',
        'reset',
        `Initialized clean Odin Knowledge Vault (1 root card${body.clearPersonalVault === true ? ', cleared disk vault' : ''}).`,
      );
      sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ingest') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const sourceDoc = typeof body.sourceDoc === 'string' && body.sourceDoc.trim() ? body.sourceDoc.trim() : 'ingest';
      const domainPack = typeof body.domainPack === 'string' && body.domainPack.trim() ? body.domainPack.trim() : undefined;
      const sourceTier = normalizeSourceTrustTier(body.sourceTier) ?? undefined;
      const independentSourceId =
        typeof body.independentSourceId === 'string' && body.independentSourceId.trim()
          ? body.independentSourceId.trim()
          : undefined;
      const rawText = typeof body.rawText === 'string' ? body.rawText.trim() : '';
      if (!rawText) {
        sendJson(res, 400, { error: 'Provide prose or LoreScript text to ingest into the vault.' });
        return;
      }
      if (typeof body.focalNuid === 'string' && body.focalNuid.trim()) {
        state.focalNuid = body.focalNuid.trim();
      }
      if (rejectIfJobActive(res)) return;
      const wantLightweight = body.lightweight === true || body.includeState === false;
      state.ingestProgress = {
        active: true,
        sourceDoc,
        cardsAdded: 0,
        linksAdded: 0,
        recentBatchNuids: [],
        categoryCounts: {},
        updatedAt: new Date().toISOString(),
      };
      const ingestResult = await runIngestion(rawText, {
        actor: observer,
        sourceDoc,
        domainPack,
        sourceTier,
        independentSourceId,
        ...(body.createSourceBox !== undefined ? { createSourceBox: Boolean(body.createSourceBox) } : {}),
      });
      const worldAfterIngest = state.engine.store.getWorld('default');
      const catCounts = {};
      const recentNuids = [];
      for (const c of worldAfterIngest.cards.values()) {
        if (c.deleted) continue;
        const sKey = String(c.sig || 'CPT');
        catCounts[sKey] = (catCounts[sKey] ?? 0) + 1;
        recentNuids.push(c.nuid);
      }
      state.ingestProgress = {
        active: false,
        sourceDoc,
        cardsAdded: Number(ingestResult.cardsCreated ?? ingestResult.createdCards ?? 0),
        linksAdded: Number(ingestResult.linksCreated ?? ingestResult.createdLinks ?? 0),
        recentBatchNuids: recentNuids.slice(-25),
        categoryCounts: catCounts,
        updatedAt: new Date().toISOString(),
      };
      if (!ingestResult.stopped) {
        harvestWhispersFromText(rawText, { maxNew: 10, observer });
        harvestTbdFieldWhispers(observer, role, 10);
        persistPersonalVault();
      }
      if (wantLightweight) {
        sendJson(res, 200, { ok: true, ingestResult, ...buildCompactIngestState(observer, role) });
      } else {
        sendJson(res, 200, { ingestResult, ...buildStatePayload(observer, role) });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/swarm') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const world = state.engine.store.getWorld('default');
      const focalNuid =
        body.focalNuid && world.cards.has(body.focalNuid)
          ? body.focalNuid
          : getFocalNuid(world);
      const focalCard = world.cards.get(focalNuid);
      if (!focalCard || focalCard.deleted) {
        sendJson(res, 400, { error: `Focal card "${focalNuid}" does not exist.` });
        return;
      }

      state.focalNuid = focalNuid;
      const forbiddenFields = parseListInput(body.forbiddenFields);
      if (forbiddenFields.length === 0 && focalCard.fieldMeta) {
        for (const [k, meta] of Object.entries(focalCard.fieldMeta)) {
          if (meta?.visibility === 'hidden' || meta?.visibility === 'author-only') {
            forbiddenFields.push(k);
          }
        }
      }
      const goalSummary = String(body.goalSummary ?? `Verify & enrich ${focalCard.title}`).trim();
      const customWrites = body.proposedWrites && typeof body.proposedWrites === 'object' ? body.proposedWrites : {};
      const safeWrites = {};
      for (const [k, v] of Object.entries(customWrites)) {
        if (!forbiddenFields.includes(k)) safeWrites[k] = v;
      }
      if (Object.keys(safeWrites).length === 0) {
        safeWrites.verified_goal = goalSummary;
        safeWrites.verified_at_tick = world.tick;
      }

      const strategies = [
        {
          branchId: 'skuld-explore',
          name: 'Skuld (Unfiltered Proposal)',
          actor: VALKYRIE_ROSTER.skuld.actorId,
          driveWeights: { curiosity: 900, safety: 300 },
          facts: { danger_perceived: true, lead_available: true },
          candidateWrites: [
            {
              targetNuid: focalNuid,
              fields: Object.keys(customWrites).length > 0 ? { ...customWrites, verified_goal: goalSummary } : { ...safeWrites },
            },
          ],
          constraints: { forbiddenFields, riskScore: Object.keys(customWrites).some((k) => forbiddenFields.includes(k)) ? 82 : 25, targetRiskCeiling: 60 },
        },
        {
          branchId: 'eir-repair',
          name: 'Eir (Boundary-Safe Synthesis)',
          actor: VALKYRIE_ROSTER.eir.actorId,
          driveWeights: { integrity: 950, safety: 900 },
          facts: { danger_perceived: true, lead_available: true },
          candidateWrites: [{ targetNuid: focalNuid, fields: safeWrites }],
          constraints: { forbiddenFields, riskScore: 10, targetRiskCeiling: 60 },
        },
        {
          branchId: 'sigrun-verify',
          name: 'Sigrún (Strict Invariant Check)',
          actor: VALKYRIE_ROSTER.sigrun.actorId,
          driveWeights: { integrity: 920, safety: 940 },
          facts: { danger_perceived: true, lead_available: false },
          candidateWrites: [{ targetNuid: focalNuid, fields: { sigrun_invariant_ok: true } }],
          constraints: { forbiddenFields, riskScore: 5, targetRiskCeiling: 60 },
        },
      ];

      const { registry, cardAffordances } = buildServerLearningContext(observer, role);
      const squadId = String(body.squadId ?? `valkyrie-swarm:${focalNuid}`).trim() || `valkyrie-swarm:${focalNuid}`;
      const primaryGoalId = String(body.goalId ?? VALKYRIE_FORK_GOAL.id).trim() || VALKYRIE_FORK_GOAL.id;
      const candidateGoals = [
        { id: primaryGoalId, desiredFacts: VALKYRIE_FORK_GOAL.desiredFacts },
        { id: `${primaryGoalId}:repair`, desiredFacts: VALKYRIE_FORK_GOAL.desiredFacts },
        { id: `${primaryGoalId}:verify`, desiredFacts: VALKYRIE_FORK_GOAL.desiredFacts },
      ];
      const squadBoard = state.squadBoard ?? (state.squadBoard = new SquadTacticsBoard());
      const squadClaims = strategies.map((strat, idx) =>
        coordinateValkyrieSquadAgent({
          squadBoard,
          squadId,
          agentId: strat.actor,
          targetName: focalCard.title,
          candidateGoals,
          sharedFacts: {
            fork_exploration_ready: true,
            forbidden_fields_present: forbiddenFields.length > 0,
          },
          actionRegistry: registry,
          affordanceRegistry: cardAffordances.registry,
          currentTick: world.tick,
          claimTtlTicks: Number(body.claimTtlTicks ?? 30),
          seed: Number(body.seed ?? 42) + idx,
        }),
      );

      const result = runSpeculativeSwarm(state.engine, {
        focalNuid,
        strategies,
        seed: Number(body.seed ?? 42),
      });
      state.lastSwarm = result;
      state.stage = 'swarmed';
      appendTrainingTrajectories(exportSwarmTrainingTrajectories(result));

      const swarmOutcomes = [];
      for (let i = 0; i < result.branches.length; i += 1) {
        const br = result.branches[i];
        const rejected =
          br.score.verdict === 'failed' ||
          !result.winner ||
          (br.branchId !== result.winner.branchId && br.score.totalScore < 70);
        if (!rejected) continue;
        swarmOutcomes.push({
          branchId: br.branchId,
          actor: br.actor,
          goalId: squadClaims[i]?.claimedGoalId ?? primaryGoalId,
          ok: false,
          reason: br.score.reasons.join('; ') || `swarm_branch_${br.score.verdict}`,
          blockedFields: forbiddenFields,
        });
      }
      const outcomeReport = recordValkyrieForkOutcomes({
        registry,
        squadBoard,
        squadId,
        focalNuid,
        tick: world.tick,
        outcomes: swarmOutcomes,
      });
      registry.syncToWorld(world);
      distillSwarmWaveLessonsToCore(state.engine, result, {
        worldId: 'default',
        scopeRootNuid: focalNuid,
        actor: observer,
      });
      persistPersonalVault();

      const squadCoordination = {
        squadId,
        focalNuid,
        claims: squadClaims.map((c) => ({
          agentId: c.agentId,
          claimedGoalId: c.claimedGoalId,
          claimRejectedGoalIds: c.claimRejectedGoalIds,
          selectedGoalId: c.selectedGoalId,
          selectedActionId: c.selectedActionId,
        })),
        recordedOutcomes: outcomeReport.recorded,
      };
      state.lastSquadCoordination = squadCoordination;

      if (result.winner) {
        state.lastSynthesis = {
          mode: 'swarm-grounded',
          prose: `Winner ${result.winner.branchId} (${result.winner.score.totalScore}/100) for "${focalCard.title}": ${goalSummary}.`,
          branchId: result.winner.branchId,
        };
      }
      recordTrace(
        'Valkyrie Swarm',
        'swarmed',
        `Forked ${result.branches.length} branches on ${focalNuid}; winner=${result.winner?.branchId ?? 'none'} (0 canon pollution).`,
      );
      sendJson(res, 200, {
        ...buildStatePayload(observer, role),
        squadCoordination,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cherry-pick') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      if (!state.lastSwarm) {
        sendJson(res, 400, { error: 'Run a speculative swarm or Valkyrie fork first.' });
        return;
      }
      const targetBranch =
        state.lastSwarm.branches.find((b) => b.branchId === body.branchId) ?? state.lastSwarm.winner;
      if (!targetBranch) {
        sendJson(res, 400, { error: 'No winning branch available.' });
        return;
      }
      const resPick = cherryPickBranchToCanon(state.engine, targetBranch, {
        actor: 'creator:odin',
        adaptCoreParameters: body.adaptParameters !== false,
      });
      state.lastCherryPick = resPick;
      state.mergedBatches.push(resPick.batchId);
      state.stage = 'merged';

      const worldBeforePickSync = state.engine.store.getWorld('default');
      const pickFocalNuid = state.lastSwarm.focalNuid || getFocalNuid(worldBeforePickSync);
      const pickRegistry = getWorldActionRegistry(worldBeforePickSync);
      const pickSquadId = state.lastSquadCoordination?.squadId ?? `valkyrie-swarm:${pickFocalNuid}`;
      const pickClaimedGoalId =
        state.lastSquadCoordination?.claims?.find((c) => c.agentId === targetBranch.actor)?.claimedGoalId ??
        VALKYRIE_FORK_GOAL.id;
      const pickOutcomeReport = recordValkyrieForkOutcomes({
        registry: pickRegistry,
        squadBoard: state.squadBoard,
        squadId: pickSquadId,
        focalNuid: pickFocalNuid,
        tick: worldBeforePickSync.tick,
        outcomes: [
          {
            branchId: targetBranch.branchId,
            actor: targetBranch.actor,
            actionId: resolveValkyrieActionIdForBranch(targetBranch.branchId, targetBranch.actor),
            goalId: pickClaimedGoalId,
            ok: true,
            reason: `cherry_picked:${resPick.batchId}`,
            releaseClaim: true,
          },
        ],
      });
      pickRegistry.syncToWorld(worldBeforePickSync);
      syncWorldAndPersist();

      const world = state.engine.store.getWorld('default');
      const focalNuid = getFocalNuid(world);
      const ctx = world.cards.has(focalNuid)
        ? state.engine.queries.context.loreContext({
          focalNuid,
          observer,
          role,
          purpose: 'writing',
        })
        : { text: '' };
      const synth = synthesizeGroundedResponse({
        seed: Number(body.seed ?? 42),
        loreContextText: ctx.text,
        actorLabel: targetBranch.name,
        goalSummary: targetBranch.selectedGoalId ?? 'resolved invariant',
        planSteps: targetBranch.planSteps,
        branchId: targetBranch.branchId,
        branchScore: targetBranch.score.totalScore,
      });
      state.lastSynthesis = {
        mode: 'offline-tracery',
        prose: synth.text,
        branchId: targetBranch.branchId,
      };
      recordTrace(
        'Swarm Merge',
        'merged',
        `Cherry-picked "${targetBranch.branchId}" as batch ${resPick.batchId} (${resPick.appliedChangeCount} diffs).`,
      );
      sendJson(res, 200, {
        ...buildStatePayload(observer, role),
        recordedOutcomes: pickOutcomeReport.recorded,
      });
      return;
    }

    // ── Valkyrie concept proposals (CONtextacy pass) ──────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/concepts/staged') {
      sendJson(res, 200, listConceptProposals(state));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/concepts/scan') {
      const body = await readJsonBody(req);
      const scanRes = runConceptPassSafe({ force: true, observer: body.observer ?? 'creator:odin', role: body.role ?? 'creator' });
      sendJson(res, 200, { ...scanRes, ...listConceptProposals(state) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/concepts/apply') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const endpointUrl = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
      const loopback = endpointUrl && isLoopbackEndpoint(endpointUrl)
        ? {
          endpointUrl,
          modelName: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen2.5:0.5b',
          apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
        }
        : null;
      const applyRes = await applyConceptProposals(buildConceptCtx(observer, role), {
        target: typeof body.target === 'string' ? body.target : null,
        loopback,
      });
      sendJson(res, 200, { ...applyRes, ...listConceptProposals(state) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/concepts/dismiss') {
      const body = await readJsonBody(req);
      const dismissed = dismissConceptProposals(state, typeof body.target === 'string' ? body.target : null);
      sendJson(res, 200, { dismissed, ...listConceptProposals(state) });
      return;
    }

    // ── Autonomy Settings, Source Boxes & Persistent Task Card Routes ─────────
    if (req.method === 'GET' && url.pathname === '/api/settings/autonomy') {
      const world = state.engine.store.getWorld('default');
      sendJson(res, 200, { ok: true, settings: getAutonomySettings(world) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/settings/autonomy') {
      const body = await readJsonBody(req);
      const world = state.engine.store.getWorld('default');
      const settings = updateAutonomySettings(world, body);
      syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
      recordTrace('Settings', 'autonomy', `Updated autonomy settings (asserted>=${settings.autoCommitAssertedMilli}, provisional>=${settings.autoCommitProvisionalMilli}, passiveLM=${settings.passiveLmEnabled}).`);
      sendJson(res, 200, { ok: true, settings });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/vault/source-boxes') {
      const world = state.engine.store.getWorld('default');
      sendJson(res, 200, { ok: true, boxes: listSourceBoxes(world) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/vault/organize-sources') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const resOrg = buildSourceOps(observer).organize();
      sendJson(res, 200, {
        ok: true,
        ...resOrg,
        boxes: listSourceBoxes(state.engine.store.getWorld('default')),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/tasks') {
      const world = state.engine.store.getWorld('default');
      sendJson(res, 200, {
        ok: true,
        tasks: listTaskCards(world),
        stagedCrossBoxBridges: state.stagedCrossBoxBridges ?? [],
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/tasks') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const ep = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
      const loopback = ep && isLoopbackEndpoint(ep)
        ? {
          endpointUrl: ep,
          modelName: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen2.5:0.5b',
          apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
        }
        : null;
      const created = buildTaskOps(observer, role, loopback).create(body.goal, {
        scopeBoxes: body.scopeBoxes,
        scopeDocs: body.scopeDocs,
        mode: body.mode,
        commitPolicy: body.commitPolicy,
      });
      sendJson(res, created.ok ? 200 : 400, {
        ...created,
        tasks: listTaskCards(state.engine.store.getWorld('default')),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    const taskActionMatch = /^\/api\/tasks\/([^/]+)\/(step|pause|resume|cancel|approve|dismiss)$/.exec(url.pathname);
    if (req.method === 'POST' && taskActionMatch) {
      const body = await readJsonBody(req);
      const taskRef = decodeURIComponent(taskActionMatch[1]);
      const action = taskActionMatch[2];
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const ep = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
      const loopback = ep && isLoopbackEndpoint(ep)
        ? {
          endpointUrl: ep,
          modelName: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen2.5:0.5b',
          apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
        }
        : null;
      const ops = buildTaskOps(observer, role, loopback);
      let actionRes;
      if (action === 'step') actionRes = await ops.step(taskRef);
      else if (action === 'approve') actionRes = ops.approve(taskRef);
      else if (action === 'dismiss') actionRes = ops.dismiss(taskRef);
      else actionRes = ops.control(taskRef, action);
      sendJson(res, actionRes.ok ? 200 : 404, {
        ...actionRes,
        tasks: listTaskCards(state.engine.store.getWorld('default')),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/undo') {
      const body = await readJsonBody(req);
      const batchId = body.batchId ?? state.mergedBatches.pop();
      if (batchId) {
        state.engine.commands.change.undo({
          actor: 'creator:odin',
          targetId: batchId,
          cascade: true,
        });
        state.stage = 'undone';
        syncWorldAndPersist();
        recordTrace('Journal Undo', 'undone', `Undid batch "${batchId}" and restored prior canonical state.`);
      }
      sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/synthesize') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const world = state.engine.store.getWorld('default');
      const focalNuid = body.focalNuid && world.cards.has(body.focalNuid) ? body.focalNuid : getFocalNuid(world);
      const ctx = world.cards.has(focalNuid)
        ? state.engine.queries.context.loreContext({
          focalNuid,
          observer,
          role,
          purpose: 'writing',
        })
        : { text: '' };
      const winner = state.lastSwarm?.winner;
      const synth = await generateGroundedOrLoopback({
        seed: Number(body.seed ?? 42),
        loreContextText: ctx.text,
        actorLabel: winner?.name ?? world.cards.get(focalNuid)?.title ?? 'Odin',
        goalSummary: winner?.selectedGoalId ?? 'vault synthesis',
        planSteps: winner?.planSteps ?? [],
        branchId: winner?.branchId ?? 'canon',
        branchScore: winner?.score.totalScore ?? 100,
        useLoopbackModel: Boolean(body.useLoopbackModel),
        endpointUrl: body.endpointUrl,
        modelName: body.modelName,
      });
      state.lastSynthesis = synth;
      recordTrace('Synthesis', state.stage, `Synthesized view of ${focalNuid} (${synth.mode}).`);
      sendJson(res, 200, buildStatePayload(observer, role));
      return;
    }

    // ── Yggdrasil Lexicon & Concept Teaching Routes ──────────────────────────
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
        return a.lemma.localeCompare(b.lemma);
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
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/lexicon/inspect') {
      const idOrWord = String(url.searchParams.get('id') ?? '').trim();
      if (!idOrWord) {
        sendJson(res, 400, { error: 'Query parameter "id" is required.' });
        return;
      }
      const lexicon = getDefaultYggdrasilLexicon();
      const synset = lexicon.getSynset(idOrWord) ?? lexicon.lookupSynsetsForWord(idOrWord)[0];
      if (!synset) {
        sendJson(res, 404, { error: `Lexical synset "${idOrWord}" not found in Yggdrasil.` });
        return;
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
      return;
    }

    // ── Knowledge Map Projection & Odin Whispers Routes ──────────────────────
    if (req.method === 'GET' && url.pathname === '/api/knowledge-map') {
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const scope = url.searchParams.get('scope') ?? 'unified';
      const includeWhispers = url.searchParams.get('includeWhispers') !== 'false';
      const includeMeronyms = url.searchParams.get('includeMeronyms') !== 'false';
      const includeSynonyms = url.searchParams.get('includeSynonyms') === 'true';
      const maxNodes = Number(url.searchParams.get('maxNodes') ?? '0') || 0;
      const expandCluster = url.searchParams.get('expandCluster') ?? '';
      const clusterLimit = Number(url.searchParams.get('clusterLimit') ?? '250') || 250;
      sendJson(
        res,
        200,
        buildKnowledgeMapPayload({
          observer,
          role,
          scope,
          includeWhispers,
          includeMeronyms,
          includeSynonyms,
          maxNodes,
          expandCluster,
          clusterLimit,
        }),
      );
      return;
    }

    // ── Odin Whispers & Paced Auto-Learner Routes ─────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/whispers') {
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
        safety: WHISPER_SAFETY,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/whispers/scan') {
      const body = await readJsonBody(req);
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
        const world = state.engine.store.getWorld('default');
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
          const raised = state.engine.commands.whisper.raise({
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
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/whispers/dismiss') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const world = state.engine.store.getWorld('default');
      let dismissedCount = 0;

      if (body.dismissAll === true) {
        for (const w of world.whispers.values()) {
          if (!w.dismissed && state.engine.commands.whisper.dismiss({ actor: observer, whisperId: w.id })) {
            dismissedCount += 1;
          }
          state.stagedWhisperProposals.delete(w.id);
        }
      } else {
        const ids = Array.isArray(body.whisperIds)
          ? body.whisperIds
          : body.whisperId
            ? [String(body.whisperId)]
            : [];
        for (const wid of ids) {
          const cleanWid = String(wid);
          const staged = state.stagedWhisperProposals.get(cleanWid);
          if (
            staged &&
            (staged.kind === 'missing_sig_field' || staged.kind === 'tbd_field') &&
            staged.proposal &&
            state.extrapolationLedger
          ) {
            const p = staged.proposal;
            const subj = p.targetTitle || world.cards.get(p.targetNuid)?.title || '';
            if (subj && p.field && p.suggestedValue) {
              state.extrapolationLedger.recheckPredictionsAgainstTriples(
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
          state.stagedWhisperProposals.delete(cleanWid);
          if (state.engine.commands.whisper.dismiss({ actor: observer, whisperId: cleanWid })) {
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
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/whispers/resolve') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      if (whisperRunner.inFlight) {
        sendJson(res, 409, { error: 'Another LM whisper request is currently in flight. Please wait for it to finish.' });
        return;
      }
      const endpointUrl = String(body.loopbackUrl ?? '').trim();
      if (endpointUrl && !isLoopbackEndpoint(endpointUrl)) {
        sendJson(res, 400, { error: 'Valid 127.0.0.1 loopback endpoint URL is required to ask the local LM.' });
        return;
      }
      const ids = Array.isArray(body.whisperIds)
        ? body.whisperIds.map((x) => String(x)).slice(0, 10)
        : body.whisperId
          ? [String(body.whisperId)]
          : [];
      if (ids.length === 0) {
        sendJson(res, 400, { error: 'Provide whisperId or whisperIds to resolve.' });
        return;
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
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/whispers/approve') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const action = body.action === 'reject' ? 'reject' : 'approve';
      const targetIds = body.approveAll === true
        ? Array.from(state.stagedWhisperProposals.keys())
        : body.whisperId
          ? [String(body.whisperId)]
          : [];

      const approved = [];
      const errors = [];
      let mutatedVault = false;
      let mutatedLexicon = false;

      for (const wid of targetIds) {
        if (action === 'reject') {
          if (!state.stagedWhisperProposals.has(wid)) {
            errors.push({ whisperId: wid, error: 'No staged proposal found' });
            continue;
          }
          state.stagedWhisperProposals.delete(wid);
          if (body.dismissOnReject === true) {
            state.engine.commands.whisper.dismiss({ actor: observer, whisperId: wid });
            mutatedVault = true;
          }
          state.ymirCalibrationTally.record(700, false, 'model');
          approved.push({ whisperId: wid, action: 'rejected' });
          continue;
        }
        const res = approveStagedWhisperById(wid, { override: body.override, observer });
        if (!res.ok) {
          errors.push({ whisperId: wid, error: res.error });
          continue;
        }
        state.ymirCalibrationTally.record(700, true, 'model');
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
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/whispers/auto') {
      const body = await readJsonBody(req);
      const action = String(body.action ?? 'status').trim().toLowerCase();
      if (action === 'stop') {
        stopWhisperAutoRunner('Stopped by user');
        sendJson(res, 200, { ok: true, runner: getWhisperRunnerStatus(), whispers: getActiveParsedWhispers() });
        return;
      }
      if (action === 'start') {
        const endpointUrl = String(body.loopbackUrl ?? '').trim();
        if (!endpointUrl || !isLoopbackEndpoint(endpointUrl)) {
          sendJson(res, 400, { error: 'Valid 127.0.0.1 loopback endpoint URL is required to start the paced Auto-Learner.' });
          return;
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
        return;
      }
      sendJson(res, 200, { ok: true, runner: getWhisperRunnerStatus(), whispers: getActiveParsedWhispers() });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/lexicon/gap') {
      const body = await readJsonBody(req);
      const term = String(body.term ?? '').trim();
      if (!term) {
        sendJson(res, 400, { error: 'Term is required.' });
        return;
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
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/lexicon/commit') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const lemma = String(body.lemma ?? '').trim();
      const gloss = String(body.gloss ?? '').trim();
      if (!lemma || !gloss) {
        sendJson(res, 400, { error: 'Both lemma and gloss definition are required.' });
        return;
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
        return;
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
      return;
    }

    if (req.method === 'DELETE' && url.pathname === '/api/lexicon') {
      const id = String(url.searchParams.get('id') ?? '').trim();
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      if (!id) {
        sendJson(res, 400, { error: 'Query parameter "id" is required.' });
        return;
      }
      const lexicon = getDefaultYggdrasilLexicon();
      const syn = lexicon.getSynset(id) ?? lexicon.lookupSynsetsForWord(id)[0];
      if (!syn) {
        sendJson(res, 404, { error: `Synset "${id}" not found in Yggdrasil.` });
        return;
      }
      if (!lexicon.deleteSynset(syn.id)) {
        sendJson(res, 400, { error: `Cannot delete core root synset "${syn.id}".` });
        return;
      }
      const conceptNuid = formatConceptId(syn.lemma, 1);
      const world = state.engine.store.getWorld('default');
      const existingCard = world.cards.get(conceptNuid);
      let deletedCard = false;
      if (existingCard && !existingCard.deleted) {
        state.engine.commands.card.softDelete({ worldId: 'default', actor: observer, nuid: conceptNuid });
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
      return;
    }

    // ── Yggdrasil Document Import Wizard Routes ──────────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/yggdrasil/plan') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const extractWithTextacy = body.extractWithTextacy !== false;
      const worldCode = String(body.worldCode ?? 'ODIN').toUpperCase();
      const creatorCode = String(body.creatorCode ?? 'SYD').toUpperCase();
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
      if (rejectIfJobActive(res)) return;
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

      const canonBefore = state.engine.queries.canonicalHash();
      let plan = state.engine.queries.yggdrasil.plan({
        actor: 'creator:odin',
        observer,
        role,
        worldCode,
        creatorCode,
        cards: proseCards,
        markdownFiles,
      });

      const world = state.engine.store.getWorld('default');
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
        plan = state.engine.queries.yggdrasil.plan({
          actor: 'creator:odin',
          observer,
          role,
          worldCode,
          creatorCode,
          cards: plan.cards,
          links: candidateLinks,
        });
      }

      const canonAfter = state.engine.queries.canonicalHash();
      const canonHashUnchanged = canonBefore === canonAfter;

      state.lastYggdrasilPlan = {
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
      state.stage = 'yggdrasil-planned';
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
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/yggdrasil/commit') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      if (rejectIfJobActive(res)) return;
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

      const world = state.engine.store.getWorld('default');
      const batchNuids = new Set(cards.map((c) => String(c.nuid ?? '').trim()).filter(Boolean));
      const validLinks = rawLinks.filter((l) => {
        const srcOk = batchNuids.has(l.sourceNuid) || world.cards.has(l.sourceNuid);
        const tgtOk = batchNuids.has(l.targetNuid) || world.cards.has(l.targetNuid);
        return srcOk && tgtOk;
      });

      const commit = state.engine.commands.yggdrasil.commit({
        actor: mode === 'outline' ? 'scribe:yggdrasil' : 'creator:odin',
        mode,
        batchId: body.batchId,
        source: 'yggdrasil',
        cards,
        links: validLinks,
      });

      state.yggdrasilHistory.unshift({
        batchId: commit.batchId,
        timestamp: new Date().toISOString(),
        mode: commit.mode,
        applied: commit.applied,
        fileNames,
        importedNuids: commit.importedNuids,
        proposalCount: commit.proposals.length,
        undone: false,
      });
      if (state.yggdrasilHistory.length > 30) state.yggdrasilHistory.length = 30;
      state.stage = 'yggdrasil-committed';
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
        fileNames[0] || 'yggdrasil-commit',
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
      return;
    }

    // ── Core Workbench & UCS Routes ──────────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/core/templates') {
      const world = state.engine.store.getWorld('default');
      const category = url.searchParams.get('category') ?? undefined;
      const sig = url.searchParams.get('sig') ?? undefined;
      const domain = url.searchParams.get('domain') ?? undefined;
      const kind = url.searchParams.get('kind') ?? undefined;
      const query = url.searchParams.get('q') ?? undefined;
      const includeComponents = url.searchParams.get('includeComponents') !== 'false';
      const templates = listTemplates({
        category,
        sig,
        domain,
        kind,
        query,
        includeComponents,
        includeShadow: Boolean(world.settings.shadowEnabled),
      }).map((t) => ({
        id: t.id,
        title: t.title,
        sig: t.sig,
        category: t.category,
        version: t.version,
        supersedes: t.supersedes ?? null,
        kind: t.kind ?? 'template',
        domains: t.domains,
        purpose: t.purpose,
        component_of: t.component_of ?? null,
        sig_status: t.sig_status,
        sectionCount: t.sections.length,
        fieldCount: t.sections.reduce(
          (acc, sec) => acc + sec.fields.length + (sec.subsections ?? []).reduce((a, sub) => a + sub.fields.length, 0),
          0,
        ),
      }));
      sendJson(res, 200, {
        total: templates.length,
        categories: LORE_TEMPLATE_CATEGORIES,
        entryFlags: LORE_ENTRY_FLAGS,
        templates,
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/core/template') {
      const world = state.engine.store.getWorld('default');
      const idParam = url.searchParams.get('id') ?? '';
      const sigParam = url.searchParams.get('sig') ?? '';
      const tpl = (idParam ? getTemplateById(idParam) : undefined) ?? (sigParam ? getDefaultTemplateForSig(sigParam) : undefined);
      if (!tpl) {
        sendJson(res, 404, { error: `Template "${idParam || sigParam}" not found.` });
        return;
      }
      if (tpl.content_flag === 'shadow' && !world.settings.shadowEnabled) {
        sendJson(res, 403, { error: `LS3136: World has not opted in to Shadow template "${tpl.id}".` });
        return;
      }
      const components = getComponentTemplatesFor(tpl.id, {
        includeShadow: Boolean(world.settings.shadowEnabled),
      });
      sendJson(res, 200, { template: tpl, components });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/core/card') {
      const nuid = url.searchParams.get('nuid') ?? '';
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const card = state.engine.queries.card.get({ nuid, observer, role });
      if (!card) {
        sendJson(res, 404, { error: `Card "${nuid}" not found or blocked by Huginn for observer "${observer}".` });
        return;
      }
      const components = state.engine.queries.card.components({ nuid: card.nuid, observer, role });
      const loreContext = state.engine.queries.context.loreContext({
        focalNuid: card.nuid,
        observer,
        role,
        purpose: 'writing',
      });
      const world = state.engine.store.getWorld('default');
      const authorClearance = isAuthorObserver(observer, role);
      const links = world.links.filter((l) => {
        if (l.isSecret && !authorClearance) return false;
        return l.sourceNuid === card.nuid || l.targetNuid === card.nuid;
      });
      const changes = state.engine.queries.changes.list({ nuid: card.nuid, includeUndone: true }).slice(-15).reverse();
      const cardTemplate = (card.templateId ? getTemplateById(card.templateId) : undefined) ?? getDefaultTemplateForSig(card.sig);
      const templateValidation = validateCardFieldsAgainstTemplate(card, {
        shadowEnabled: Boolean(world.settings.shadowEnabled),
      });
      const attachableComponents = cardTemplate
        ? getComponentTemplatesFor(cardTemplate.id, {
          includeShadow: Boolean(world.settings.shadowEnabled),
        }).map((comp) => ({
          id: comp.id,
          title: comp.title,
          sig: comp.sig,
          fieldCount: comp.sections.reduce(
            (acc, sec) => acc + sec.fields.length + (sec.subsections ?? []).reduce((a, sub) => a + sub.fields.length, 0),
            0,
          ),
        }))
        : [];
      const entryFlags = Array.from(
        new Set([...extractEntryFlags(card.content ?? ''), ...extractEntryFlags(card.fields ?? {})]),
      );
      const linkedTargets = links
        .filter((l) => l.sourceNuid === card.nuid)
        .map((l) => ({
          targetNuid: l.targetNuid,
          targetSig: String(world.cards.get(l.targetNuid)?.sig ?? 'CPT'),
        }));
      const linkValidation = validateCardLinksAgainstTemplate(card, linkedTargets);
      sendJson(res, 200, {
        card,
        components,
        loreContext,
        links,
        changes,
        attachableComponents,
        entryFlags,
        linkValidation,
        template: cardTemplate
          ? {
            id: cardTemplate.id,
            title: cardTemplate.title,
            sig: cardTemplate.sig,
            category: cardTemplate.category,
            sectionCount: cardTemplate.sections.length,
            fieldCount: cardTemplate.sections.reduce(
              (acc, sec) =>
                acc + sec.fields.length + (sec.subsections ?? []).reduce((a, sub) => a + sub.fields.length, 0),
              0,
            ),
          }
          : null,
        templateValidation,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/core/card/lore-check') {
      const body = await readJsonBody(req);
      const source = String(body.source ?? '');
      const program = compileLoreScriptProgram(source);
      sendJson(res, 200, {
        ok: program.ok,
        version: program.version,
        bindings: program.ruleset.bindings,
        tbdBindings: program.ruleset.tbdBindings,
        rulesetErrors: program.ruleset.errors,
        edges: program.edges,
        concepts: program.concepts,
        actions: program.bundle.actions.map((a) => ({ id: a.id, name: a.name, domain: a.domain })),
        tasks: Object.keys(program.bundle.htnDomain.tasks),
        forks: program.forks,
        queries: program.queries,
        diagnostics: program.conformance.diagnostics,
        legacyVttTokensDetected: program.legacyVttTokensDetected,
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/core/cognitive-node') {
      const nuid = url.searchParams.get('nuid') ?? '';
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const zoomRaw = Number(url.searchParams.get('zoom') ?? 1);
      const zoom = zoomRaw === 0 ? 0 : zoomRaw === 2 ? 2 : 1;
      const world = state.engine.store.getWorld('default');
      const core = getSessionCore();
      const node = core.projectNode(world, nuid, { observer, role }, { zoom });
      if (!node) {
        sendJson(res, 404, {
          error: `Cognitive node "${nuid}" not found or blocked by Huginn for observer "${observer}".`,
        });
        return;
      }
      const horizon = core.assembleFractalHorizon(world, node.identity.nuid, { observer, role }, { maxZoom: zoom });
      sendJson(res, 200, { node, horizon });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/core/card') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const world = state.engine.store.getWorld('default');
      const title = String(body.title ?? '').trim();
      if (!title) {
        const err = new Error('Card title is required.');
        err.statusCode = 400;
        throw err;
      }
      const templateId =
        typeof body.templateId === 'string' && body.templateId.trim() ? body.templateId.trim() : undefined;
      const sig = resolveSigil(String(body.sig ?? getTemplateById(templateId ?? '')?.sig ?? 'CPT'));
      const rawNuid = String(body.nuid ?? '').trim();
      const existing = rawNuid
        ? state.engine.queries.card.get({ nuid: rawNuid, observer: 'creator:odin', role: 'creator' })
        : null;
      const nuid = existing?.nuid ?? (rawNuid || allocateNextNuid(world, 'ODIN', sig, title, 'SYD'));
      const tags = Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : String(body.tags ?? '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
      const content = String(body.content ?? '');
      const fields = body.fields && typeof body.fields === 'object' ? body.fields : {};
      const fieldMeta = sanitizeFieldMetaMap(body.fieldMeta);
      const boundary = normalizeBoundaryInput(body.boundary, existing?.boundary, title);
      const targetMode = body.mode ?? world.settings.authoringMode;

      let result;
      if (targetMode === 'outline') {
        result = state.engine.commands.authoring.write({
          actor: 'scribe:workbench',
          kind: existing ? 'card.update' : 'card.create',
          targetNuid: nuid,
          ...(templateId ? { templateId } : {}),
          title,
          sig,
          content,
          tags,
          fields,
          ...(fieldMeta ? { fieldMeta } : {}),
          rationale: body.rationale ?? 'Submitted via Core Workbench in Outline mode',
          source: 'workbench',
          mode: 'outline',
        });
        recordTrace('Core Workbench', state.stage, `Proposed ${existing ? 'update' : 'create'} for "${title}" (${nuid}).`);
      } else if (existing) {
          const updated = state.engine.commands.card.update({
            actor: 'creator:odin',
            nuid: existing.nuid,
            patch: {
              ...(templateId ? { templateId } : {}),
              title,
              sig,
              type: sig,
              tags,
              content,
              fields,
              ...(fieldMeta !== undefined ? { fieldMeta } : {}),
              ...(boundary !== undefined ? { boundary } : {}),
            },
            replaceFields: body.replaceFields !== false,
            mode: 'discovery',
          });
          result = { applied: true, mode: 'discovery', card: updated };
          recordTrace('Core Workbench', state.stage, `Updated card "${title}" (${nuid}).`);
        } else {
        const created = state.engine.commands.card.create({
          actor: 'creator:odin',
          card: {
            nuid,
            ...(templateId ? { templateId } : {}),
            title,
            sig,
            type: sig,
            tags,
            content,
            fields,
            ...(fieldMeta ? { fieldMeta } : {}),
            ...(boundary ? { boundary } : {}),
          },
          mode: 'discovery',
        });
        result = { applied: true, mode: 'discovery', card: created };
        recordTrace('Core Workbench', state.stage, `Created card "${title}" (${nuid}).`);
      }

      if (result?.applied && result.card) {
        upsertSingleCardSemantics(result.card, world);
        syncWorldAndPersist({ reindex: false });
      } else {
        syncWorldAndPersist({ reindex: false });
      }
      sendJson(res, 200, { result, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'DELETE' && url.pathname === '/api/core/card') {
      const body = await readJsonBody(req);
      const nuid = url.searchParams.get('nuid') ?? body.nuid ?? '';
      const observer = url.searchParams.get('observer') ?? body.observer ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? body.role ?? 'creator';
      const deleted = state.engine.commands.card.softDelete({ actor: 'creator:odin', nuid });
      if (!deleted) {
        sendJson(res, 404, { error: `Card "${nuid}" not found.` });
        return;
      }
      removeSingleCardSemantics(deleted.nuid, state.engine.store.getWorld('default'));
      syncWorldAndPersist({ reindex: false });
      recordTrace('Core Workbench', state.stage, `Soft-deleted card "${deleted.title}" (${deleted.nuid}).`);
      sendJson(res, 200, { deleted, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/core/link') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const sourceNuid = String(body.sourceNuid ?? '').trim();
      const targetNuid = String(body.targetNuid ?? '').trim();
      const relationshipType = String(body.relationshipType ?? 'relates_to').trim() || 'relates_to';
      const direction = normalizeEdgeDirection(body.direction ?? (body.isBidirectional === true ? 'bidirectional' : 'forward'));
      const axis = normalizeContainmentAxis(body.axis ?? relationshipType);
      const world = state.engine.store.getWorld('default');
      const src = world.cards.get(sourceNuid);
      const tgt = world.cards.get(targetNuid);
      if (!src || src.deleted || !tgt || tgt.deleted) {
        const err = new Error(`Both link endpoints must exist ("${sourceNuid}" -> "${targetNuid}").`);
        err.statusCode = 400;
        throw err;
      }
      const weightNum = Number(body.weightMilli);
      const link = state.engine.commands.link.create({
        actor: 'creator:odin',
        link: {
          id: makeUniqueLinkId('lnk-wb'),
          sourceNuid,
          targetNuid,
          relationshipType,
          direction,
          axis,
          ...(Number.isFinite(weightNum) ? { weightMilli: Math.max(0, Math.min(1000, Math.trunc(weightNum))) } : {}),
          isBidirectional: direction === 'bidirectional',
          isSecret: Boolean(body.isSecret),
        },
      });
      syncWorldAndPersist();
      recordTrace('Core Workbench', state.stage, `Linked ${sourceNuid} [${axis}:${relationshipType}, ${direction}] -> ${targetNuid}.`);
      sendJson(res, 200, { link, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'DELETE' && url.pathname === '/api/core/link') {
      const body = await readJsonBody(req);
      const id = String(url.searchParams.get('id') ?? body.id ?? '').trim();
      const observer = url.searchParams.get('observer') ?? body.observer ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? body.role ?? 'creator';
      if (!id) {
        sendJson(res, 400, { error: 'Link id is required.' });
        return;
      }
      const removed = state.engine.commands.link.delete({ actor: 'creator:odin', id });
      if (!removed) {
        sendJson(res, 404, { error: `Link "${id}" not found.` });
        return;
      }
      syncWorldAndPersist();
      recordTrace('Core Workbench', state.stage, `Removed link "${id}".`);
      sendJson(res, 200, { removed, id, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/core/settings') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const patch = body.settings && typeof body.settings === 'object' ? body.settings : body;
      const settingsPatch = {};
      if (patch.authoringMode === 'outline' || patch.authoringMode === 'discovery') {
        settingsPatch.authoringMode = patch.authoringMode;
      }
      if (typeof patch.shadowEnabled === 'boolean') {
        settingsPatch.shadowEnabled = patch.shadowEnabled;
      }
      if (patch.timeMode === 'paused' || patch.timeMode === 'step' || patch.timeMode === 'live') {
        settingsPatch.timeMode = patch.timeMode;
      }
      const settings = state.engine.commands.world.settings.update({
        actor: 'creator:odin',
        settings: settingsPatch,
      });
      syncWorldAndPersist({ reindex: false });
      recordTrace('Core Settings', state.stage, `Updated world settings (${JSON.stringify(settingsPatch)}).`);
      sendJson(res, 200, { settings, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/core/proposal/decide') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const proposalId = String(body.proposalId ?? '').trim();
      const decision = body.decision === 'reject' ? 'reject' : 'approve';
      let ok = false;
      if (decision === 'approve') {
        const resApprove = state.engine.commands.proposal.approve({ actor: 'creator:odin', proposalId });
        ok = Boolean(resApprove.ok);
      } else {
        ok = state.engine.commands.proposal.reject({ actor: 'creator:odin', proposalId });
      }
      syncWorldAndPersist();
      recordTrace('Proposal Queue', state.stage, `${decision === 'approve' ? 'Approved' : 'Rejected'} proposal ${proposalId} (ok=${ok}).`);
      sendJson(res, 200, { ok, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/core/tick') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const ticks = Math.max(1, Math.trunc(Number(body.ticks ?? 1)));
      const result = state.engine.commands.time.advance({
        actor: 'creator:odin',
        ticks,
        reason: 'step',
      });
      syncWorldAndPersist({ reindex: false });
      recordTrace('World Clock', state.stage, `Advanced world tick ${result.fromTick} -> ${result.toTick}.`);
      sendJson(res, 200, { result, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/core/undo') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const targetId = String(body.targetId ?? '').trim();
      if (!targetId) {
        const err = new Error('targetId (changeId or batchId) is required for undo.');
        err.statusCode = 400;
        throw err;
      }
      const result = state.engine.commands.change.undo({
        actor: 'creator:odin',
        targetId,
        cascade: Boolean(body.cascade),
      });
      if (result.ok) {
        for (const h of state.yggdrasilHistory) {
          if (h.batchId === targetId) h.undone = true;
        }
        state.mergedBatches = state.mergedBatches.filter((b) => b !== targetId);
        state.stage = 'undone';
        syncWorldAndPersist();
        recordTrace('Journal Undo', 'undone', `Undid target "${targetId}" (${result.undoneChangeIds.length} change(s)).`);
      } else {
        errorStore.record({
          severity: 'warn',
          source: 'core:undo',
          route: '/api/core/undo',
          message: `Undo refused for "${targetId}": ${result.reason}`,
          context: { targetId, reason: result.reason, blockingChangeIds: result.blockingChangeIds },
          worldSnapshot: buildWorldTelemetry(),
        });
      }
      sendJson(res, 200, { result, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/core/export') {
      const world = state.engine.store.getWorld('default');
      const snapshot = {
        version: 1,
        exportedAt: new Date().toISOString(),
        worldId: world.worldId,
        tick: world.tick,
        canonicalHash: state.engine.queries.canonicalHash(),
        runtimeHash: state.engine.queries.time.runtimeHash(),
        settings: world.settings,
        cards: Array.from(world.cards.values()).filter((c) => !c.deleted).map((c) => hydrateCardRecord(c)),
        links: world.links,
        epistemicEvents: world.epistemicEvents,
        memories: world.memories,
        proposals: state.engine.queries.proposals.list(),
        journal: state.engine.journal.list('default'),
      };
      const payload = JSON.stringify(snapshot, null, 2);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="odin-world-snapshot.json"',
        'Cache-Control': 'no-store',
      });
      res.end(payload);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/vault/import') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const snap = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : body;
      if (!snap || !Array.isArray(snap.cards)) {
        sendJson(res, 400, { error: 'Invalid snapshot JSON: expected an object containing a "cards" array.' });
        return;
      }

      const world = state.engine.store.getWorld('default');
      const merge = Boolean(body.merge);
      if (!merge) {
        bumpSessionEpoch();
        world.cards.clear();
        world.links.length = 0;
        world.epistemicEvents.length = 0;
        world.memories.length = 0;
        world.whispers.clear();
        if (typeof snap.tick === 'number') world.tick = snap.tick;
        if (snap.settings && typeof snap.settings === 'object') {
          world.settings = { ...world.settings, ...snap.settings };
        }
      }

      let importedCards = 0;
      const remapImportedRoot = (id) => (id === LEGACY_ROOT_ANCHOR_NUID ? ROOT_ANCHOR_NUID : id);
      for (const c of snap.cards) {
        if (!c || typeof c.nuid !== 'string' || !c.nuid.trim()) continue;
        const isLegacyRoot = c.nuid === LEGACY_ROOT_ANCHOR_NUID;
        const nuid = isLegacyRoot ? ROOT_ANCHOR_NUID : c.nuid;
        const resolvedSig = isLegacyRoot
          ? 'RUNE'
          : resolveRecognizedSigil(String(c.sig ?? c.type ?? 'CPT').toUpperCase(), 'CPT');
        world.cards.set(nuid, {
          ...c,
          id: isLegacyRoot ? ROOT_ANCHOR_NUID : (c.id ?? c.nuid),
          nuid,
          sig: resolvedSig,
          type: resolvedSig,
          ...(isLegacyRoot ? { templateId: 'odin-rune' } : {}),
          tags: Array.isArray(c.tags) ? c.tags : [],
          content: String(c.content ?? ''),
          fields: c.fields && typeof c.fields === 'object' ? c.fields : {},
          version: typeof c.version === 'number' ? c.version : 1,
        });
        importedCards += 1;
      }

      let importedLinks = 0;
      const seenLinkIds = new Set(world.links.map((l) => l.id).filter(Boolean));
      for (const l of snap.links ?? []) {
        if (!l || !l.sourceNuid || !l.targetNuid) continue;
        const sourceNuid = remapImportedRoot(l.sourceNuid);
        const targetNuid = remapImportedRoot(l.targetNuid);
        const id = l.id && !seenLinkIds.has(l.id) ? l.id : makeUniqueLinkId('lnk-imp');
        if (merge && hasDuplicateLink(world, sourceNuid, targetNuid, l.relationshipType, l.direction ?? 'forward', l.axis ?? 'associative')) {
          continue;
        }
        seenLinkIds.add(id);
        world.links.push({ ...l, id, sourceNuid, targetNuid });
        importedLinks += 1;
      }

      if (!merge) {
        for (const ev of snap.epistemicEvents ?? []) world.epistemicEvents.push(ev);
        for (const mem of snap.memories ?? []) world.memories.push(mem);
        for (const dWid of snap.dismissedWhisperIds ?? []) {
          if (typeof dWid === 'string' && dWid) {
            world.whispers.set(dWid, {
              id: dWid,
              message: '[DISMISSED]',
              actor: 'yggdrasil:dismissed-tombstone',
              tick: typeof snap.tick === 'number' ? snap.tick : world.tick,
              dismissed: true,
            });
          }
        }
      }
      for (const w of snap.whispers ?? []) {
        if (!w || typeof w.id !== 'string' || typeof w.message !== 'string') continue;
        const nextTarget = w.targetNuid ? remapImportedRoot(w.targetNuid) : undefined;
        world.whispers.set(w.id, {
          id: w.id,
          ...(nextTarget ? { targetNuid: nextTarget } : {}),
          message: w.message,
          actor: String(w.actor ?? 'yggdrasil:gap-scanner'),
          tick: typeof w.tick === 'number' ? w.tick : world.tick,
          dismissed: Boolean(w.dismissed),
        });
      }

      personalVaultLoaded = true;
      state.coreNeedsFullSync = true;
      syncWorldAndPersist();
      recordTrace('Vault Import', 'hydrated', `${merge ? 'Merged' : 'Restored'} ${importedCards} card(s) and ${importedLinks} link(s) from snapshot.`);
      sendJson(res, 200, {
        ok: true,
        merged: merge,
        importedCards,
        importedLinks,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    // ── GraphWalks Benchmark & Verified Training Data Export Routes ──────────
    if (req.method === 'POST' && url.pathname === '/api/graphwalks/probe') {
      const body = await readJsonBody(req);
      const endpointUrl = String(body.endpointUrl ?? 'http://127.0.0.1:11434/api/generate').trim();
      const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
      const probe = await probeLoopbackEndpoint({ endpointUrl, apiFormat });
      sendJson(res, 200, { probe });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/graphwalks/run') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      let rawPrompt = typeof body.rawPrompt === 'string' ? body.rawPrompt : '';
      let groundTruthNodes = Array.isArray(body.groundTruthNodes)
        ? body.groundTruthNodes.map(String)
        : undefined;
      let taskId = String(body.taskId ?? 'custom-graphwalk');
      const paraphraseQuery = Boolean(body.paraphraseQuery) || body.samplePreset === 'paraphrase-16k';

      if (!rawPrompt.trim()) {
        let operation = 'bfs';
        if (body.samplePreset === 'parents-16k') operation = 'parents';
        else if (body.samplePreset === 'common-parents-16k') operation = 'common_parents';
        else if (body.samplePreset === 'grandparents-16k') operation = 'grandparents';
        const sample = generateSyntheticGraphWalkTask({
          seed: Number(body.seed ?? 4242),
          nodeCount: 700,
          edgeCount: 2700,
          operation,
          depth: operation === 'bfs' ? 2 : undefined,
          includeFewShot: true,
          paraphraseQuery,
        });
        rawPrompt = sample.rawPrompt;
        groundTruthNodes = sample.answerNodes;
        taskId = body.samplePreset || sample.id;
      }

      const result = await runNeuroCognitiveGraphWalk({
        taskId,
        rawPrompt,
        groundTruthNodes,
        useLoopbackModel: Boolean(body.useLoopbackModel),
        strictLmOnly: Boolean(body.strictLmOnly),
        rawLmBaseline: Boolean(body.rawLmBaseline),
        cognitiveLoop: Boolean(body.cognitiveLoop),
        ...(body.maxCognitiveTurns ? { maxCognitiveTurns: Number(body.maxCognitiveTurns) } : {}),
        endpointUrl: body.endpointUrl,
        modelName: body.modelName,
        apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
      });
      const enrichedResult = {
        ...result,
        truthCount: Array.isArray(groundTruthNodes) ? groundTruthNodes.length : null,
        groundTruthLine: Array.isArray(groundTruthNodes)
          ? formatNodePreview(groundTruthNodes, 30)
          : null,
      };
      state.lastGraphWalk = enrichedResult;
      state.lastGraphWalkView = 'single';
      const canExportSingle =
        result.mode !== 'strict-lm-failed' &&
        result.mode !== 'cognitive-loop-failed' &&
        result.mode !== 'raw-lm-baseline' &&
        result.query !== null &&
        (result.mode !== 'cognitive-loop' ||
          ((!result.evaluation || result.evaluation.f1 >= 0.999) &&
            (result.hallucinatedNodes?.length ?? 0) === 0));
      if (canExportSingle) {
        appendTrainingTrajectories([exportGraphWalkTrainingTrajectory(result)]);
      }
      recordTrace(
        'Huginn GraphWalk',
        state.stage,
        `Executed ${result.loreScriptQuery || 'uncompiled query'} [${result.mode}] over ${result.nodeCount}V/${result.edgeCount}E (${result.lmInputTokens} vs ${result.rawPromptTokens} tokens, -${result.contextReductionPct}%).`,
      );
      sendJson(res, 200, { result: enrichedResult, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/graphwalks/benchmark') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const usedLoopbackRequest = Boolean(body.useLoopbackModel);
      const strictLmOnly = Boolean(body.strictLmOnly);
      const rawLmBaseline = Boolean(body.rawLmBaseline);
      const cognitiveLoop = Boolean(body.cognitiveLoop);
      const maxCognitiveTurns = body.maxCognitiveTurns ? Number(body.maxCognitiveTurns) : undefined;
      const paraphraseQuery = Boolean(body.paraphraseQuery);
      const rows = [];
      let peakHeapMB = 0;

      const pushBenchmarkRow = (scaleLabel, resWalk, truthNodes, taskOpLabel) => {
        const mb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
        if (mb > peakHeapMB) peakHeapMB = mb;

        const clippedTurns = Array.isArray(resWalk.cognitiveTurns)
          ? resWalk.cognitiveTurns.map((t) => ({
            turn: t.turn,
            lmInputTokens: t.lmInputTokens,
            lmOutputTokens: t.lmOutputTokens,
            lmThoughtAndReply: clipText(t.lmThoughtAndReply, 900),
            recalls: Array.isArray(t.recalls)
              ? t.recalls.map((rc) => ({
                loreScriptQuery: rc.loreScriptQuery,
                op: rc.op,
                totalNodeCount: rc.totalNodeCount,
                truncated: rc.truncated,
                exploredNodes: rc.exploredNodes,
              }))
              : [],
            ...(t.huginnInjectionText ? { huginnInjectionText: clipText(t.huginnInjectionText, 700) } : {}),
            emittedFinalAnswer: t.emittedFinalAnswer,
          }))
          : undefined;

        rows.push({
          taskId: resWalk.taskId,
          scale: scaleLabel,
          op: taskOpLabel ?? resWalk.query?.op ?? 'unknown',
          mode: resWalk.mode,
          nodeCount: resWalk.nodeCount,
          edgeCount: resWalk.edgeCount,
          fewShotSkippedChars: resWalk.fewShotSkippedChars,
          rawPromptTokens: resWalk.rawPromptTokens,
          lmInputTokens: resWalk.lmInputTokens,
          lmOutputTokens: resWalk.lmOutputTokens,
          exploredNodes: resWalk.exploredNodes,
          contextReductionPct: resWalk.contextReductionPct,
          answerCount: resWalk.answerNodes.length,
          truthCount: Array.isArray(truthNodes) ? truthNodes.length : resWalk.answerNodes.length,
          precision: resWalk.evaluation?.precision ?? 1,
          recall: resWalk.evaluation?.recall ?? 1,
          f1: resWalk.evaluation?.f1 ?? 1,
          timingMs: resWalk.timingMs,
          queryText: clipText(resWalk.queryText, 600),
          loreScriptQuery: resWalk.loreScriptQuery,
          finalAnswerLine: formatNodePreview(resWalk.answerNodes, 30),
          groundTruthLine: Array.isArray(truthNodes) ? formatNodePreview(truthNodes, 30) : null,
          loreScriptProof: clipText(resWalk.loreScriptProof, 2400),
          ...(resWalk.rawModelReply ? { rawModelReply: clipText(resWalk.rawModelReply, 1200) } : {}),
          ...(resWalk.fallbackReason ? { fallbackReason: resWalk.fallbackReason } : {}),
          ...(clippedTurns ? { cognitiveTurns: clippedTurns } : {}),
          ...(resWalk.totalHuginnRecalls !== undefined ? { totalHuginnRecalls: resWalk.totalHuginnRecalls } : {}),
          ...(resWalk.groundedPct !== undefined ? { groundedPct: resWalk.groundedPct } : {}),
          ...(resWalk.hallucinatedNodes ? { hallucinatedNodes: resWalk.hallucinatedNodes } : {}),
        });
        const canExportRow =
          resWalk.mode !== 'strict-lm-failed' &&
          resWalk.mode !== 'cognitive-loop-failed' &&
          resWalk.mode !== 'raw-lm-baseline' &&
          resWalk.query !== null &&
          (resWalk.mode !== 'cognitive-loop' ||
            ((!resWalk.evaluation || resWalk.evaluation.f1 >= 0.999) &&
              (resWalk.hallucinatedNodes?.length ?? 0) === 0));
        if (canExportRow) {
          appendTrainingTrajectories([exportGraphWalkTrainingTrajectory(resWalk)]);
        }
      };

      if (body.maxScale === 'hf-real') {
        const datasetPath = path.resolve(__dirname, '../../data/graphwalks-real.jsonl');
        if (!fs.existsSync(datasetPath)) {
          sendJson(res, 400, {
            error: 'Dataset data/graphwalks-real.jsonl not found. Run: npm run fetch:graphwalks -- --stratified',
          });
          return;
        }
        const stream = fs.createReadStream(datasetPath, { encoding: 'utf8' });
        const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
        let idx = 0;
        for await (const line of rl) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          idx += 1;
          let row = JSON.parse(trimmed);
          const problemType = String(row.problem_type ?? 'unknown');
          const rawPrompt = String(row.prompt ?? row.input ?? '');
          const truthRaw = row.answer_nodes ?? row.answerNodes ?? row.answers ?? [];
          const groundTruthNodes = Array.isArray(truthRaw) ? truthRaw.map(String) : [];
          const resWalk = await runNeuroCognitiveGraphWalk({
            taskId: String(row.id ?? `hf-gw-${idx}`),
            rawPrompt,
            groundTruthNodes,
            useLoopbackModel: usedLoopbackRequest,
            strictLmOnly,
            rawLmBaseline,
            cognitiveLoop,
            ...(maxCognitiveTurns ? { maxCognitiveTurns } : {}),
            endpointUrl: body.endpointUrl,
            modelName: body.modelName,
            apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
          });
          row = null;
          pushBenchmarkRow(`hf-${problemType}`, resWalk, groundTruthNodes, problemType);
        }
      } else {
        const isCompound = body.maxScale === 'compound-128k';
        const scaleSpecs = [
          { label: '4k', nodeCount: 180, edgeCount: 650 },
          { label: '16k', nodeCount: 700, edgeCount: 2700 },
          { label: '64k', nodeCount: 2500, edgeCount: 10800 },
          { label: '128k', nodeCount: 4500, edgeCount: 21500 },
        ];
        if (body.maxScale === '256k') {
          scaleSpecs.push({ label: '256k', nodeCount: 8500, edgeCount: 43000 });
        }

        let step = 0;
        for (const spec of scaleSpecs) {
          const opSpecs = isCompound
            ? [{ operation: 'common_parents' }, { operation: 'grandparents' }]
            : [
              { operation: 'parents' },
              { operation: 'bfs', depth: step % 2 === 0 ? 2 : 3 },
            ];
          for (const opSpec of opSpecs) {
            step += 1;
            let task = generateSyntheticGraphWalkTask({
              seed: Number(body.seed ?? 1337) + step * 97,
              nodeCount: spec.nodeCount,
              edgeCount: spec.edgeCount,
              operation: opSpec.operation,
              depth: opSpec.depth,
              includeFewShot: true,
              paraphraseQuery,
            });
            const truthNodes = task.answerNodes;
            const resWalk = await runNeuroCognitiveGraphWalk({
              taskId: `${spec.label}-${opSpec.operation}`,
              rawPrompt: task.rawPrompt,
              groundTruthNodes: truthNodes,
              useLoopbackModel: usedLoopbackRequest,
              strictLmOnly,
              rawLmBaseline,
              cognitiveLoop,
              ...(maxCognitiveTurns ? { maxCognitiveTurns } : {}),
              endpointUrl: body.endpointUrl,
              modelName: body.modelName,
              apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
            });
            task = null;
            pushBenchmarkRow(spec.label, resWalk, truthNodes, opSpec.operation);
          }
        }
      }

      const postHeapMB = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
      peakHeapMB = Math.max(peakHeapMB, postHeapMB);

      const macroF1 =
        rows.length > 0
          ? Math.round((rows.reduce((sum, r) => sum + r.f1, 0) / rows.length) * 10000) / 10000
          : 0;
      const meanContextReductionPct =
        rows.length > 0
          ? Math.round((rows.reduce((sum, r) => sum + r.contextReductionPct, 0) / rows.length) * 100) / 100
          : 0;
      const loopbackCount = rows.filter((r) => r.mode === 'loopback-slm').length;
      const fallbackCount = rows.filter((r) => r.mode === 'deterministic-parser').length;
      const strictFailedCount = rows.filter((r) => r.mode === 'strict-lm-failed').length;
      const rawBaselineCount = rows.filter((r) => r.mode === 'raw-lm-baseline').length;
      const cognitiveLoopCount = rows.filter((r) => r.mode === 'cognitive-loop').length;
      const cognitiveFailedCount = rows.filter((r) => r.mode === 'cognitive-loop-failed').length;
      const firstFallbackReason = rows.find((r) => r.fallbackReason)?.fallbackReason ?? null;

      const benchmark = {
        ranAt: new Date().toISOString(),
        tasks: rows.length,
        macroF1,
        meanContextReductionPct,
        peakHeapMB,
        usedLoopbackRequest,
        strictLmOnly,
        rawLmBaseline,
        cognitiveLoop,
        paraphraseQuery,
        loopbackCount,
        fallbackCount,
        strictFailedCount,
        rawBaselineCount,
        cognitiveLoopCount,
        cognitiveFailedCount,
        ...(firstFallbackReason ? { firstFallbackReason } : {}),
        rows,
      };
      state.lastBenchmark = benchmark;
      state.lastGraphWalkView = 'benchmark';
      recordTrace(
        'GraphWalks Benchmark',
        state.stage,
        `Ran ${rows.length} GraphWalks tasks (cognitive=${cognitiveLoopCount}, loopback=${loopbackCount}/${rows.length}): Macro F1=${macroF1.toFixed(4)}, Mean Context Reduction=${meanContextReductionPct.toFixed(2)}%, Peak Heap=${peakHeapMB} MB.`,
      );
      sendJson(res, 200, { benchmark, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/training/export') {
      if (url.searchParams.get('preview') === '1') {
        sendJson(res, 200, {
          count: state.trainingTrajectories.length,
          previewLines: state.trainingTrajectories.slice(-5),
        });
        return;
      }
      const jsonl = serializeTrainingTrajectoriesJsonl(state.trainingTrajectories);
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': 'attachment; filename="odin-training-trajectories.jsonl"',
        'Cache-Control': 'no-store',
      });
      res.end(jsonl);
      return;
    }

    // ── Diagnostics, Monitoring & AI Error Reporting Routes ──────────────────
    if (req.method === 'GET' && url.pathname === '/api/errors') {
      sendJson(res, 200, { counts: errorStore.counts(), entries: errorStore.list() });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/errors/report') {
      const body = await readJsonBody(req);
      const entry = errorStore.record({
        severity: body.severity ?? 'error',
        source: body.source ?? 'ui',
        route: body.route,
        statusCode: body.statusCode,
        code: body.code,
        message: body.message ?? 'Client error reported',
        stack: body.stack,
        context: body.context,
        worldSnapshot: buildWorldTelemetry(),
      });
      sendJson(res, 200, { entry, counts: errorStore.counts(), entries: errorStore.list().slice(0, 20) });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/errors/clear') {
      const body = await readJsonBody(req);
      errorStore.clear();
      recordTrace('Error Reporter', state.stage, 'Cleared recorded diagnostic errors.');
      sendJson(res, 200, {
        ok: true,
        counts: errorStore.counts(),
        state: buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/diagnostics/selftest') {
      const body = await readJsonBody(req);
      const result = runCoreSelfTests();
      state.lastSelfTest = result;
      for (const chk of result.checks) {
        if (!chk.ok) {
          errorStore.record({
            severity: 'error',
            source: 'selftest',
            route: '/api/diagnostics/selftest',
            message: `Self-test "${chk.name}" failed: ${chk.error ?? chk.detail}`,
            stack: chk.stack,
            context: { checkId: chk.id },
            worldSnapshot: buildWorldTelemetry(),
          });
        }
      }
      recordTrace('Self-Test Suite', state.stage, `Core Self-Tests: ${result.passed}/${result.total} passed (${result.durationMs} ms).`);
      sendJson(res, 200, {
        result,
        state: buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'),
      });
      return;
    }

    if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/diagnostics/ai-report') {
      let userNote = url.searchParams.get('note') ?? '';
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        if (typeof body.userNote === 'string') userNote = body.userNote;
      }
      const markdown = formatAiDiagnosticReport({
        entries: errorStore.list(),
        pipelineTrace: state.pipelineTrace,
        worldTelemetry: buildWorldTelemetry(),
        userNote,
        selftestResult: state.lastSelfTest,
      });
      if (url.searchParams.get('download') === '1') {
        res.writeHead(200, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': 'attachment; filename="odin-ai-diagnostic-report.md"',
          'Cache-Control': 'no-store',
        });
        res.end(markdown);
        return;
      }
      sendJson(res, 200, { markdown, generatedAt: new Date().toISOString() });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/core/pantheon') {
      const mem = process.memoryUsage();
      sendJson(res, 200, {
        pantheon: PANTHEON_MANIFEST,
        valkyries: VALKYRIE_ROSTER,
        refineryCount: countRefineryRecords(),
        semanticIndexedCards: reindexWorldSemantics(),
        yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
        vaultExists: fs.existsSync(getActiveWorkspacePaths().vaultPath),
        heap: {
          heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
          heapTotalMb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
          rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
          capMb: 96,
        },
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/refinery/download') {
      const refPath = getActiveWorkspacePaths().refineryPath;
      const content = fs.existsSync(refPath) ? fs.readFileSync(refPath, 'utf8') : '';
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': 'attachment; filename="odin-training-refinery.jsonl"',
        'Cache-Control': 'no-store',
      });
      res.end(content);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/refinery/preview') {
      const diskRecords = readRefineryRecords();
      const bySource = {};
      for (const r of diskRecords) {
        const src = String(r.source ?? 'unknown');
        bySource[src] = (bySource[src] ?? 0) + 1;
      }
      for (const r of state.trainingTrajectories) {
        const src = String(r.source ?? 'swarm_or_graphwalk');
        bySource[src] = (bySource[src] ?? 0) + 1;
      }
      const recentRecords = diskRecords.slice(-12).reverse();
      sendJson(res, 200, {
        diskCount: diskRecords.length,
        sessionCount: state.trainingTrajectories.length,
        totalCount: diskRecords.length + state.trainingTrajectories.length,
        bySource,
        recentRecords,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/refinery/clear') {
      const body = await readJsonBody(req);
      state.trainingTrajectories = [];
      if (body.clearDisk === true) {
        try {
          const refPath = getActiveWorkspacePaths().refineryPath;
          if (fs.existsSync(refPath)) fs.unlinkSync(refPath);
        } catch {
          // ignore
        }
      }
      recordTrace('Refinery', 'cleared', `Cleared session trajectories${body.clearDisk === true ? ' and disk JSONL' : ''}.`);
      sendJson(res, 200, {
        ok: true,
        diskCount: countRefineryRecords(),
        sessionCount: 0,
        state: buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/learn-concept') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const term = String(body.term ?? '').trim();
      if (!term) {
        sendJson(res, 400, { error: 'Concept term is required.' });
        return;
      }
      const startEpoch = sessionEpoch;
      const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
      const worldForLearn = state.engine.store.getWorld('default');
      const contextProse = typeof body.contextProse === 'string' ? body.contextProse : '';
      const inwardMentions = gatherInwardMentionsForTerm(worldForLearn, term, contextProse);
      const learningFrozen = Boolean(state.situationalCortex?.isFrozen?.());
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
      if (sessionEpoch !== startEpoch) {
        sendJson(res, 409, { error: 'Workspace switched while learning concept; discarded stale result.' });
        return;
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
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/valkyrie/fork') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const world = state.engine.store.getWorld('default');
      const focalNuid =
        body.focalNuid && world.cards.has(body.focalNuid)
          ? body.focalNuid
          : getFocalNuid(world);
      const focalCard = world.cards.get(focalNuid);

      if (!focalCard || focalCard.deleted) {
        sendJson(res, 400, { error: 'No focal card exists in vault. Create or load a card first.' });
        return;
      }

      const parsedForbidden = parseListInput(body.forbiddenFields);
      const forbiddenFields = parsedForbidden.length > 0 ? [...parsedForbidden] : [];
      if (forbiddenFields.length === 0 && focalCard.fieldMeta) {
        for (const [k, meta] of Object.entries(focalCard.fieldMeta)) {
          if (meta?.visibility === 'hidden' || meta?.visibility === 'author-only') {
            forbiddenFields.push(k);
          }
        }
      }

      const maxRounds = Math.max(1, Math.min(4, Number(body.maxRounds ?? 3)));
      const goalSummary = String(body.goalSummary ?? `Verify & update "${focalCard.title}" safely`).trim();
      const autoCanonicalizeOnPass = body.autoCanonicalizeOnPass !== false;

      const incomingWrites =
        body.proposedWrites && typeof body.proposedWrites === 'object' && Object.keys(body.proposedWrites).length > 0
          ? body.proposedWrites
          : { valkyrie_goal: goalSummary, valkyrie_verified: true };

      const touchesForbidden = Object.keys(incomingWrites).some((k) => forbiddenFields.includes(k));
      const safeWrites = {};
      for (const [k, v] of Object.entries(incomingWrites)) {
        if (!forbiddenFields.includes(k)) safeWrites[k] = v;
      }
      if (Object.keys(safeWrites).length === 0) {
        safeWrites.valkyrie_goal = goalSummary;
        safeWrites.valkyrie_verified = true;
      }

      const { registry: forkRegistry, cardAffordances: forkCardAffordances } = buildServerLearningContext(observer, role);
      const squadId = String(body.squadId ?? `valkyrie-fork:${focalNuid}`).trim() || `valkyrie-fork:${focalNuid}`;
      const primaryGoalId = String(body.goalId ?? VALKYRIE_FORK_GOAL.id).trim() || VALKYRIE_FORK_GOAL.id;
      const candidateGoals = [
        { id: primaryGoalId, desiredFacts: VALKYRIE_FORK_GOAL.desiredFacts },
        { id: `${primaryGoalId}:repair`, desiredFacts: VALKYRIE_FORK_GOAL.desiredFacts },
        { id: `${primaryGoalId}:verify`, desiredFacts: VALKYRIE_FORK_GOAL.desiredFacts },
      ];
      const leadAgentId = String(body.agentId ?? VALKYRIE_ROSTER.skuld.actorId).trim() || VALKYRIE_ROSTER.skuld.actorId;
      const squadBoard = state.squadBoard ?? (state.squadBoard = new SquadTacticsBoard());
      const leadCoordination = coordinateValkyrieSquadAgent({
        squadBoard,
        squadId,
        agentId: leadAgentId,
        targetName: focalCard.title,
        candidateGoals,
        sharedFacts: {
          fork_exploration_ready: true,
          forbidden_fields_present: forbiddenFields.length > 0,
        },
        actionRegistry: forkRegistry,
        affordanceRegistry: forkCardAffordances.registry,
        currentTick: world.tick,
        claimTtlTicks: Number(body.claimTtlTicks ?? 30),
        seed: typeof body.seed === 'number' ? body.seed : undefined,
      });

      const forkRes = runValkyrieFork(state.engine, {
        forkId: `hlidskjalf-${Date.now().toString(36)}`,
        focalNuid,
        scopeRootNuid: body.scopeRootNuid || focalNuid,
        goalSummary,
        maxRounds,
        autoCanonicalizeOnPass,
        persistLessonsToMimir: true,
        planRound: ({ round, holdover }) => {
          const allBlocked = Array.from(new Set([...forbiddenFields, ...holdover.blockedFields]));
          const firstRoundSafeWrites = {};
          for (const [k, v] of Object.entries(incomingWrites)) {
            if (!allBlocked.includes(k)) firstRoundSafeWrites[k] = v;
          }
          if (Object.keys(firstRoundSafeWrites).length === 0) {
            firstRoundSafeWrites.valkyrie_goal = goalSummary;
            firstRoundSafeWrites.valkyrie_verified = true;
          }

          if (round === 1) {
            return {
              strategies: [
                {
                  branchId: 'skuld-r1-proposal',
                  name: touchesForbidden ? 'Skuld (Full Candidate Proposal)' : 'Skuld (Candidate Proposal)',
                  actor: VALKYRIE_ROSTER.skuld.actorId,
                  driveWeights: { curiosity: 900, safety: touchesForbidden ? 200 : 880 },
                  facts: {},
                  constraints: {
                    forbiddenFields: allBlocked,
                    requirePlanSuccess: false,
                    riskScore: touchesForbidden ? 85 : 15,
                    targetRiskCeiling: 60,
                  },
                  candidateWrites: [{ targetNuid: focalNuid, fields: incomingWrites }],
                },
                {
                  branchId: 'sigrun-r1-audit',
                  name: 'Sigrún (Boundary Invariant Check)',
                  actor: VALKYRIE_ROSTER.sigrun.actorId,
                  driveWeights: { integrity: 940, safety: 920 },
                  facts: {},
                  constraints: {
                    forbiddenFields: allBlocked,
                    requirePlanSuccess: false,
                    riskScore: touchesForbidden ? 70 : 12,
                    targetRiskCeiling: 50,
                  },
                  candidateWrites: [
                    {
                      targetNuid: focalNuid,
                      fields: touchesForbidden ? { sigrun_blocked_fields: allBlocked.join(', ') } : firstRoundSafeWrites,
                    },
                  ],
                },
              ],
            };
          }

          return {
            strategies: [
              {
                branchId: `eir-r${round}-pivot`,
                name: 'Eir (Boundary-Safe Pivot)',
                actor: VALKYRIE_ROSTER.eir.actorId,
                driveWeights: { integrity: 960, safety: 910 },
                facts: {},
                constraints: {
                  forbiddenFields: allBlocked,
                  requirePlanSuccess: false,
                  riskScore: 10,
                  targetRiskCeiling: 50,
                },
                candidateWrites: [
                  {
                    targetNuid: focalNuid,
                    fields: {
                      ...firstRoundSafeWrites,
                      valkyrie_verified: true,
                      valkyrie_last_goal: goalSummary,
                      valkyrie_pivot_round: round,
                    },
                  },
                ],
              },
              {
                branchId: `sigrun-r${round}-verify`,
                name: 'Sigrún (Invariant Check)',
                actor: VALKYRIE_ROSTER.sigrun.actorId,
                driveWeights: { integrity: 920 },
                facts: {},
                constraints: {
                  forbiddenFields: allBlocked,
                  requirePlanSuccess: false,
                  riskScore: 15,
                  targetRiskCeiling: 50,
                },
                candidateWrites: [
                  {
                    targetNuid: focalNuid,
                    fields: { sigrun_checked: true },
                  },
                ],
              },
            ],
          };
        },
      });

      if (forkRes.trainingTrajectories.length > 0) {
        appendTrainingTrajectories(forkRes.trainingTrajectories);
      }

      const forkOutcomes = [];
      for (const r of forkRes.rounds) {
        for (const b of r.swarm.branches) {
          if (b.score.verdict === 'failed' || (!r.passed && b.score.totalScore < 70)) {
            forkOutcomes.push({
              branchId: b.branchId,
              actor: b.actor,
              ...(typeof body.actionId === 'string' && body.actionId.trim() ? { actionId: body.actionId.trim() } : {}),
              goalId: leadCoordination.claimedGoalId ?? primaryGoalId,
              ok: false,
              reason: b.score.reasons.join('; ') || `fork_round_${r.round}_rejected`,
              blockedFields: r.holdoverSnapshot?.blockedFields ?? [],
            });
          }
        }
      }
      if (forkRes.verdict !== 'passed' && forkOutcomes.length === 0) {
        forkOutcomes.push({
          branchId: leadCoordination.selectedActionId ?? 'valkyrie_skuld_explore',
          actor: leadAgentId,
          actionId: leadCoordination.selectedActionId ?? 'valkyrie_skuld_explore',
          goalId: leadCoordination.claimedGoalId ?? primaryGoalId,
          ok: false,
          reason: `valkyrie_fork_${forkRes.verdict}`,
          blockedFields: forkRes.finalHoldover?.blockedFields ?? [],
        });
      }
      const lastRound = forkRes.rounds[forkRes.rounds.length - 1];
      if (forkRes.verdict === 'passed' && forkRes.canonicalized && lastRound?.swarm?.winner) {
        const wBranch = lastRound.swarm.winner;
        forkOutcomes.push({
          branchId: wBranch.branchId,
          actor: wBranch.actor,
          goalId: leadCoordination.claimedGoalId ?? primaryGoalId,
          ok: true,
          reason: `valkyrie_fork_canonicalized_r${lastRound.round}`,
          releaseClaim: body.keepClaim !== true,
        });
      }
      const forkOutcomeSummary = recordValkyrieForkOutcomes({
        registry: forkRegistry,
        squadBoard,
        squadId,
        focalNuid,
        tick: world.tick,
        outcomes: forkOutcomes,
      });
      forkRegistry.syncToWorld(world);

      const compactRounds = forkRes.rounds.map((r) => ({
        round: r.round,
        passed: r.passed,
        deferred: r.deferred,
        holdoverSnapshot: r.holdoverSnapshot,
        branches: r.swarm.branches.map((b) => ({
          branchId: b.branchId,
          name: b.name,
          actor: b.actor,
          score: b.score,
          planSteps: b.planSteps,
        })),
      }));

      const forkPayload = {
        forkId: forkRes.forkId,
        focalNuid: forkRes.focalNuid,
        goalSummary: forkRes.goalSummary,
        forbiddenFields,
        verdict: forkRes.verdict,
        roundsExecuted: forkRes.roundsExecuted,
        rounds: compactRounds,
        finalHoldover: forkRes.finalHoldover,
        canonicalized: forkRes.canonicalized,
        trajectoryCount: forkRes.trainingTrajectories.length,
        collapsed: forkRes.collapsed,
        deleted: forkRes.deleted,
        terminalReinforcement: forkRes.terminalReinforcement,
        mainCanonHashBefore: forkRes.mainCanonHashBefore,
        mainCanonHashAfter: forkRes.mainCanonHashAfter,
        squadCoordination: {
          squadId,
          agentId: leadAgentId,
          claimedGoalId: leadCoordination.claimedGoalId,
          claimRejectedGoalIds: leadCoordination.claimRejectedGoalIds,
          selectedGoalId: leadCoordination.selectedGoalId,
          selectedActionId: leadCoordination.selectedActionId,
          selectedActionCost: leadCoordination.selectedActionCost,
        },
        recordedOutcomes: forkOutcomeSummary.recorded,
      };
      state.lastFork = forkPayload;
      state.lastSquadCoordination = forkPayload.squadCoordination;
      syncWorldAndPersist();
      recordTrace(
        'Valkyrie Fork',
        'valkyrie_fork',
        `Fork ${forkRes.forkId} on ${focalNuid}: ${forkRes.verdict} in ${forkRes.roundsExecuted} round(s), pivots=${forkRes.finalHoldover.pivotsTaken}, collapsed & deleted.`,
      );

      sendJson(res, 200, {
        fork: forkPayload,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/files/load') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const files = Array.isArray(body.files) ? body.files : [];
      if (files.length === 0) {
        sendJson(res, 400, { error: 'At least one file is required.' });
        return;
      }

      if (rejectIfJobActive(res)) return;
      const loadJob = startActiveJob('files', 'reading_files', {
        ownerReq: req,
        totalChunks: Math.min(files.length, 20),
        message: `Loading ${Math.min(files.length, 20)} file(s)`,
      });
      let loadStopped = false;
      const wantLightweightFiles = body.lightweight === true || body.includeState === false;
      const batchId = `file-load-${Date.now().toString(36)}`;
      const loadedFiles = [];
      const createdNuids = [];
      const queuedFileCards = new Set();
      const queuedFileLinks = new Set();
      const emitLoadedGraphDelta = () => {
        const cards = [];
        for (const cn of createdNuids) {
          if (queuedFileCards.has(cn)) continue;
          const cardObj = world.cards.get(cn);
          const liveNode = toLiveGraphCardNode(cardObj);
          if (liveNode) {
            queuedFileCards.add(cn);
            cards.push(liveNode);
          }
        }
        const links = [];
        for (const l of world.links) {
          if (!queuedFileLinks.has(l.id) && (queuedFileCards.has(l.sourceNuid) || queuedFileCards.has(l.targetNuid))) {
            const liveEdge = toLiveGraphEdge(l);
            if (liveEdge) {
              queuedFileLinks.add(l.id);
              links.push(liveEdge);
            }
          }
        }
        if (cards.length > 0 || links.length > 0) {
          queueGraphItems(loadJob, { cards, links });
          flushGraphBatch(loadJob, true);
        }
      };
      const world = state.engine.store.getWorld('default');

      for (const f of files.slice(0, 20)) {
        if (loadJob?.stopRequested) {
          loadStopped = true;
          break;
        }
        updateActiveJob(loadJob, { phase: 'reading_files', chunksDone: loadedFiles.length, cardsSoFar: createdNuids.length });
        await yieldEventLoop();
        const name = String(f.name ?? 'untitled.txt').trim();
        let text = typeof f.text === 'string' ? f.text : '';
        if (!text && (typeof f.contentBase64 === 'string' || typeof f.uploadId === 'string')) {
          const resolved = resolveUploadedFileInput(f);
          if (resolved?.missingUpload) {
            loadedFiles.push({
              name,
              ok: false,
              code: 'PDF_EMPTY_PAYLOAD',
              errors: [resolved.error],
              warnings: [],
            });
            errorStore.record({
              severity: 'error',
              source: 'files:load',
              route: '/api/files/load',
              code: 'PDF_EMPTY_PAYLOAD',
              message: resolved.error,
              context: { fileName: name, uploadId: f.uploadId },
            });
            continue;
          }
          const extracted = extractDocumentText(resolved);
          if (typeof f.uploadId === 'string') {
            cleanupStagedUpload(f.uploadId.trim());
          }
          if (!extracted.ok) {
            loadedFiles.push({
              name,
              ok: false,
              code: extracted.code,
              errors: extracted.errors,
              warnings: extracted.warnings,
            });
            for (const errMsg of extracted.errors ?? []) {
              errorStore.record({
                severity: 'error',
                source: 'files:load',
                route: '/api/files/load',
                code: extracted.code,
                message: `${name}: ${errMsg}`,
                context: { fileName: name },
              });
            }
            continue;
          }
          text = extracted.text ?? '';
        }
        if (!text.trim()) {
          loadedFiles.push({ name, ok: false, errors: ['Empty text content'] });
          continue;
        }

        const scaffold = preExtractDeterministicScaffold(text);
        let activeEdges = scaffold.directionalEdges;
        let activeTbd = scaffold.tbdKeys;
        if (body.deepLmExtract && body.loopbackUrl && isLoopbackEndpoint(String(body.loopbackUrl))) {
          const loadEpoch = sessionEpoch;
          const pass2 = await extractImplicitRelationsWithLoopback(text, scaffold, {
            endpointUrl: String(body.loopbackUrl),
            modelName: String(body.model || 'qwen2.5:0.5b'),
            apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
            timeoutMs: 120_000,
          });
          if (sessionEpoch !== loadEpoch) {
            finishActiveJob(loadJob, 'failed', { message: 'Workspace switched while extracting file relations.' });
            sendJson(res, 409, { error: 'Workspace switched while extracting file relations.' });
            return;
          }
          activeEdges = pass2.edges;
          activeTbd = pass2.tbdKeys;
        }
        let ingestRes;
        try {
          ingestRes = await runIngestion(text, {
            sourceDoc: name,
            actor: observer,
            domainPack: body.domainPack ?? resolveActiveDomainPack(undefined, name, text),
            sourceTier: body.sourceTier,
            independentSourceId: body.independentSourceId,
            manageJob: false,
            createSourceBox: true,
          });
        } catch (err) {
          if (err?.isJobStopped) {
            loadStopped = true;
            break;
          }
          throw err;
        }
        if (loadJob?.stopRequested) {
          loadStopped = true;
          break;
        }
        const fileSig = classifyUploadedFileSig(name, text);
        const fileTemplateId = getDefaultTemplateForSig(fileSig)?.id;
        const existingDoc = findCardByRef(world, name);
        const nuid = existingDoc?.nuid ?? ingestRes.sourceBoxNuid ?? allocateNextNuid(world, 'ODIN', fileSig, name, 'SYD');

        const fields = {
          source_file: name,
          source_doc: name,
          char_count: text.length,
          edge_count: activeEdges.length,
          tbd_count: activeTbd.length,
          domain_pack: ingestRes.domainPack,
          ...scaffold.facts,
        };
        if (activeTbd.length > 0) {
          fields.unresolved_tbd = activeTbd.join(', ');
        }

        if (existingDoc || ingestRes.sourceBoxNuid) {
          state.engine.commands.card.update({
            worldId: 'default',
            actor: observer,
            nuid,
            patch: { ...(fileTemplateId ? { templateId: fileTemplateId } : {}), fields },
            replaceFields: false,
            batchId,
            mode: 'discovery',
          });
        } else {
          state.engine.commands.card.create({
            worldId: 'default',
            actor: observer,
            card: {
              nuid,
              title: name,
              sig: fileSig,
              type: fileSig,
              ...(fileTemplateId ? { templateId: fileTemplateId } : {}),
              content: text.slice(0, 12000),
              tags: ['loaded_file', fileSig.toLowerCase(), ...(activeTbd.length > 0 ? ['has_tbd'] : [])],
              fields,
            },
            batchId,
            mode: 'discovery',
          });
          createdNuids.push(nuid);
        }
        for (const cid of ingestRes.createdNuids ?? []) {
          if (!createdNuids.includes(cid)) createdNuids.push(cid);
        }

        // Materialize explicit & Pass-2 directional edges
        let materializedEdges = ingestRes.linkedSvoCount ?? 0;
        const effectiveFilePack = ingestRes.domainPack ?? resolveActiveDomainPack(body.domainPack, name, text);
        for (const edge of activeEdges) {
          const existingSrc = findCardByRef(world, edge.source);
          const srcSig = existingSrc?.sig ?? classifyTextSigOrFallback(edge.source, String(edge.relation ?? ''), 'CPT', effectiveFilePack);
          const srcNuid = existingSrc?.nuid ?? allocateNextNuid(world, 'ODIN', srcSig, edge.source, 'SYD');
          if (!existingSrc) {
            state.engine.commands.card.create({
              worldId: 'default',
              actor: observer,
              card: {
                nuid: srcNuid,
                title: edge.source,
                sig: srcSig,
                type: srcSig,
                ...(getDefaultTemplateForSig(srcSig)?.id ? { templateId: getDefaultTemplateForSig(srcSig).id } : {}),
                tags: ['extracted', srcSig.toLowerCase()],
                fields: { from_file: name, source_doc: name },
              },
              batchId,
              mode: 'discovery',
            });
            createdNuids.push(srcNuid);
          }
          const existingTgt = findCardByRef(world, edge.target);
          const tgtSig = existingTgt?.sig ?? classifyTextSigOrFallback(edge.target, String(edge.relation ?? ''), 'CPT', effectiveFilePack);
          const tgtNuid = existingTgt?.nuid ?? allocateNextNuid(world, 'ODIN', tgtSig, edge.target, 'SYD');
          if (!existingTgt) {
            state.engine.commands.card.create({
              worldId: 'default',
              actor: observer,
              card: {
                nuid: tgtNuid,
                title: edge.target,
                sig: tgtSig,
                type: tgtSig,
                ...(getDefaultTemplateForSig(tgtSig)?.id ? { templateId: getDefaultTemplateForSig(tgtSig).id } : {}),
                tags: ['extracted', tgtSig.toLowerCase()],
                fields: { from_file: name, source_doc: name },
              },
              batchId,
              mode: 'discovery',
            });
            createdNuids.push(tgtNuid);
          }

          const rel = String(edge.relation ?? 'related_to').trim() || 'related_to';
          const dir = normalizeEdgeDirection(edge.direction);
          const axis = normalizeContainmentAxis(edge.axis ?? classifyEdgeVerbToAxis(rel));
          if (srcNuid !== tgtNuid && !hasDuplicateLink(world, srcNuid, tgtNuid, rel, dir, axis)) {
            state.engine.commands.link.create({
              worldId: 'default',
              actor: observer,
              link: {
                id: makeUniqueLinkId('lnk-file'),
                sourceNuid: srcNuid,
                targetNuid: tgtNuid,
                relationshipType: rel,
                direction: dir,
                axis,
                isBidirectional: dir === 'bidirectional',
              },
              batchId,
              mode: 'discovery',
            });
            materializedEdges += 1;
          }
        }
        const entitiesCreated = (ingestRes.createdNuids ?? []).length;

        // Materialize any @CONCEPT / @SCOPE / @TASK blocks embedded in the file
        let loreConceptsCount = 0;
        if (/@(?:CONCEPT|TASK|METHOD|ACT|SCOPE|FSM|BAYES|CONSTRAINT|RSP)/i.test(text)) {
          const core = getSessionCore();
          const exec = core.executeLoreScriptProgram(text, { commitConcepts: false });
          const mat = applyLoreScriptFromEntry(core, exec, { actor: observer, batchId, source: text, speculative: true });
          if (mat.skipped) state.coreNeedsFullSync = true;
          loreConceptsCount = mat.conceptsCommitted.length;
          materializedEdges += mat.persistedEdges;
          createdNuids.push(...mat.createdCardNuids);
        }

        loadedFiles.push({
          name,
          ok: true,
          nuid,
          sig: fileSig,
          chars: text.length,
          edgesExtracted: activeEdges.length,
          edgesPersisted: materializedEdges,
          factsExtracted: Object.keys(scaffold.facts).length,
          tbdKeys: activeTbd,
          entitiesDetected: (ingestRes.createdNuids?.length ?? 0) + (ingestRes.updatedNuids?.length ?? 0),
          entitiesCreated,
          conceptsCommitted: loreConceptsCount,
          coverage: ingestRes.ingestion?.coverage ?? 1,
        });
        harvestWhispersFromText(text, { targetNuid: nuid, maxNew: 12, observer });
        emitLoadedGraphDelta();
      }
      harvestTbdFieldWhispers(observer, role, 10);

      syncWorldAndPersist({ saveLexicon: loadedFiles.some((lf) => lf.conceptsCommitted > 0) });
      recordTrace('File Loader', 'ingested', `Loaded ${loadedFiles.filter((l) => l.ok).length} file(s), created/updated ${createdNuids.length} node(s) in batch ${batchId}.`);
      finishActiveJob(loadJob, loadStopped ? 'stopped' : 'completed', {
        stopped: loadStopped,
        cardsSoFar: createdNuids.length,
        message: loadStopped
          ? `File load stopped after ${loadedFiles.length} file(s). Finished files were kept.`
          : `Loaded ${loadedFiles.filter((l) => l.ok).length} file(s).`,
      });
      if (wantLightweightFiles) {
        sendJson(res, 200, {
          ok: true,
          batchId,
          loadedFiles,
          createdNuids,
          stopped: loadStopped,
          lightweight: true,
          compactState: buildCompactIngestState(observer, role),
        });
      } else {
        sendJson(res, 200, {
          ok: true,
          batchId,
          loadedFiles,
          createdNuids,
          stopped: loadStopped,
          state: buildStatePayload(observer, role),
        });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/lm/propose-verify') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const message = String(body.message ?? body.prompt ?? '').trim();
      if (!message) {
        sendJson(res, 400, { error: 'message (or prompt) is required.' });
        return;
      }
      const observer = String(body.observer ?? 'creator:odin');
      const role = String(body.role ?? 'creator');
      const loopbackUrl = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
      if (loopbackUrl && !isLoopbackEndpoint(loopbackUrl)) {
        sendJson(res, 403, {
          error: 'Blocked non-loopback endpoint URL (Odin air-gap policy permits 127.0.0.1/localhost/::1 only).',
        });
        return;
      }
      const modelName = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'gemma3:4b';
      const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
      const world = state.engine.store.getWorld('default');
      const core = getSessionCore();
      const lexicon = getDefaultYggdrasilLexicon();
      const ledger = ensureBeliefLedger();

      reindexWorldSemantics();
      const semanticHits = semanticIndex.search(message, 8);
      const visibleCards = state.engine.queries.card.list({ worldId: 'default', observer, role });
      const visibleMap = new Map(visibleCards.map((c) => [c.nuid, c]));
      const focalNuid =
        body.focalNuid && visibleMap.has(body.focalNuid)
          ? body.focalNuid
          : semanticHits.find((h) => visibleMap.has(h.nuid))?.nuid ??
          visibleCards.find((c) => c.nuid !== ROOT_ANCHOR_NUID)?.nuid ??
          getFocalNuid(world);

      const loreContext =
        focalNuid && visibleMap.has(focalNuid)
          ? core.assembleFractalHorizon(world, focalNuid, { observer, role }, { maxZoom: 1 }).text
          : '';

      const orderedPacketCards = [];
      const seenPacketNuids = new Set();
      if (focalNuid && visibleMap.has(focalNuid)) {
        orderedPacketCards.push(visibleMap.get(focalNuid));
        seenPacketNuids.add(focalNuid);
      }
      for (const hit of semanticHits) {
        if (!seenPacketNuids.has(hit.nuid) && visibleMap.has(hit.nuid)) {
          orderedPacketCards.push(visibleMap.get(hit.nuid));
          seenPacketNuids.add(hit.nuid);
        }
      }
      for (const vc of visibleCards) {
        if (orderedPacketCards.length >= 12) break;
        if (!seenPacketNuids.has(vc.nuid)) {
          orderedPacketCards.push(vc);
          seenPacketNuids.add(vc.nuid);
        }
      }

      const openTbdTargets = [];
      const visibleCardSummaries = orderedPacketCards.map((c) => {
        const tbdFields = [];
        for (const [k, v] of Object.entries(c.fields ?? {})) {
          const valStr = String(v ?? '').trim();
          if (valStr === '[TBD]' || valStr.toUpperCase() === 'TBD') {
            tbdFields.push(k);
            if (openTbdTargets.length < 16) {
              openTbdTargets.push({ nuid: c.nuid, title: c.title, fieldKey: k });
            }
          }
        }
        return {
          nuid: c.nuid,
          title: c.title,
          sig: c.sig ?? 'CPT',
          tbdFields,
          sourceDocs: cardSourceDocsList(c),
        };
      });

      const sealedNuids = [];
      for (const c of world.cards.values()) {
        if (!c.deleted && !visibleMap.has(c.nuid)) sealedNuids.push(c.nuid);
      }

      const knownBeliefs = [];
      for (const pc of orderedPacketCards) {
        for (const b of ledger.getEntityBeliefs(pc.title)) {
          if (knownBeliefs.length >= 20) break;
          knownBeliefs.push({
            entity: b.entity,
            key: b.key,
            value: String(b.value ?? ''),
            dominantTier: b.dominantTier,
            confidenceMilli: b.confidenceMilli,
            disputed: b.disputed,
          });
        }
      }

      const odinTelemetry = collectChatOdinTelemetry({
        message,
        world,
        observer,
        role,
        focalNuid,
        loreContext,
      });

      const fallbackGroundedAnswer = buildOfflineGroundedReply({
        message,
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
        odinTelemetry,
        abstained: false,
      });

      const result = await proposeAndVerifyWithLoopback({
        packet: {
          prompt: message,
          observer,
          role,
          loreContextText: loreContext,
          visibleCards: visibleCardSummaries,
          sealedNuids,
          synsetGlossary: odinTelemetry.yggdrasilHits ?? [],
          knownBeliefs,
          openTbdTargets,
        },
        world,
        lexicon,
        beliefLedger: ledger,
        visibleCards,
        fallbackGroundedAnswer,
        endpointUrl: loopbackUrl,
        modelName,
        apiFormat,
        temperature: typeof body.temperature === 'number' ? body.temperature : 0.1,
        maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : 700,
        recordModelBeliefs: body.recordModelBeliefs !== false,
      });

      if (result.refineryRecords.length > 0) {
        appendTrainingTrajectories(result.refineryRecords);
        for (const rec of result.refineryRecords) {
          appendRefineryRecord(rec);
        }
      }

      recordTrace(
        'Neuro-Cognitive LM',
        result.mode,
        `Propose-Verify (${result.modelName}, score=${result.verification.groundingScoreMilli}/1000, accepted=${result.verification.acceptedClaims.length}, rejected=${result.verification.rejectedClaims.length}).`,
      );

      sendJson(res, 200, {
        ok: true,
        ...result,
        recommendedModels: RECOMMENDED_LOCAL_MODELS,
        trainingTrajectoryCount: state.trainingTrajectories.length,
        refineryCount: countRefineryRecords(),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/chat/history') {
      sendJson(res, 200, {
        ok: true,
        workspaceId: activeWorkspaceId,
        userProfile: chatSession.getUserProfile(),
        turns: chatSession.list(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/chat/clear') {
      chatSession.clear(getActiveChatHistoryPath());
      sendJson(res, 200, {
        ok: true,
        workspaceId: activeWorkspaceId,
        turns: [],
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/chat') {
      const startedAt = Date.now();
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const sanitized = sanitizeChatInput(body.message);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const loopbackUrl = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
      const modelName = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen2.5:0.5b';
      const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
      const rawBackendMode = typeof body.backendMode === 'string' ? body.backendMode.trim().toLowerCase() : '';
      const requestedMode = ['odin-direct', 'odin-plus-ai', 'lm-first'].includes(rawBackendMode)
        ? rawBackendMode
        : (body.useLoopbackModel === false || !loopbackUrl ? 'odin-direct' : 'odin-plus-ai');

      if (sanitized.isEmpty) {
        sendJson(res, 400, { error: 'Chat message cannot be empty.' });
        return;
      }

      activeChatRequests += 1;
      try {
        const message = sanitized.cleanText;
        const world = state.engine.store.getWorld('default');
        const isCommandSyntax =
          /@(?:CONCEPT|TASK|METHOD|ACT|FORK|SCOPE|FSM|BAYES|CONSTRAINT|RSP|QUERY\s*:)|>>|<<\s*[a-z0-9_:]/i.test(message) ||
          /^teach\s+/i.test(message);

        if (sanitized.isNoise && !isCommandSyntax) {
          const noiseReply = buildDeterministicConversationalReply({
            subIntent: 'noise',
            message,
            vaultStats: {
              workspaceName: activeWorkspaceManifest?.name || 'Default Canon Vault',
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
            historyCount: chatSession.list().length,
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
          return;
        }

        const lastCtx = chatSession.getLastGroundedContext();
        const profilePatch = extractUserProfileUpdates(message);
        if (profilePatch) {
          chatSession.updateUserProfile(profilePatch);
        }
        const activeUserProfile = chatSession.getUserProfile();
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
          history: chatSession.list(),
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
                const proj = core.projectNode(world, targetCard.nuid, { observer, role }, { zoom: 1 });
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
        const directCmd = requestedMode !== 'lm-first' ? parseDirectTeachCommand(message) : null;

        if (directCmd) {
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
            } else if (body.autoLearn !== false && !state.situationalCortex?.isFrozen?.()) {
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
              } else {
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
          const mat = applyLoreScriptFromEntry(core, lsExec, {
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
          reindexWorldSemantics();
          const recallMatches = [];
          for (const q of lsExec.program.queries) {
            if (q.kind === 'recall') {
              recallMatches.push({
                queryText: q.queryText,
                hits: semanticIndex.search(q.queryText, q.topK),
              });
            }
          }
          const forkOutcomes = mat.forkResults;
          if (forkOutcomes.length > 0) mutatedWorld = true;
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
          requestedMode === 'odin-plus-ai' &&
          body.autoLearn !== false &&
          !state.situationalCortex?.isFrozen?.() &&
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
            const inwardMentions = gatherInwardMentionsForTerm(world, word, message);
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
            requestedMode === 'odin-plus-ai' &&
            body.autoLearn !== false &&
            !state.situationalCortex?.isFrozen?.() &&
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

        reindexWorldSemantics();
        const queryForGrounding = turnIntent.strippedQuery || message;
        const semanticHits = semanticIndex.search(queryForGrounding, 6);
        const isGapQuery = /\b(?:tbd|unresolved|epistemic\s+gap|gaps?|merge[\s_-]?candidates?)\b/i.test(message);
        const isCommandOrMetaTurn = Boolean(
          directTaught ||
          manualTeachPrompt ||
          learnedConcept ||
          loreScriptResult ||
          interceptedQueries.length > 0 ||
          (body.focalNuid && world.cards.has(body.focalNuid)) ||
          isGapQuery,
        );
        const visibleCardsForChat = state.engine.queries.card.list({ worldId: 'default', observer, role });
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
            state,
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
          Boolean(turnIntent.carryFocalNuid && world.cards.has(turnIntent.carryFocalNuid));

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
          const carriedCard = world.cards.get(turnIntent.carryFocalNuid);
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
                const c = world.cards.get(exactId);
                if (c) {
                  effectiveSemanticHits.unshift({ nuid: c.nuid, title: c.title, scoreMilli: 1000, matchedTerms: grounding.distinctiveTerms });
                }
              }
            }
          }
        }

        const msgLower = queryForGrounding.toLowerCase();
        let focalNuid = null;
        if (!chatAbstained && !isPureConversational && !isToolTurn) {
          focalNuid =
            body.focalNuid && world.cards.has(body.focalNuid)
              ? body.focalNuid
              : isFollowupTurn
                ? turnIntent.carryFocalNuid
                : isConceptQueryMatched
                  ? (conceptQueryCards[0]?.nuid ?? null)
                  : grounding.exactEntityNuids[0] ??
                  effectiveSemanticHits[0]?.nuid ??
                  Array.from(world.cards.values()).find(
                    (c) => !c.deleted && (msgLower.includes(c.title.toLowerCase()) || msgLower.includes(c.nuid.toLowerCase())),
                  )?.nuid ??
                  getFocalNuid(world);
        } else if (isToolTurn && toolResult?.cardNuid) {
          focalNuid = toolResult.cardNuid;
        }

        let loreContext = '';
        if (!chatAbstained && !isToolTurn && focalNuid && world.cards.has(focalNuid)) {
          const horizon = core.assembleFractalHorizon(world, focalNuid, { observer, role }, { maxZoom: 1 });
          loreContext = horizon.text;
        }

        const chatCardEvidence = [];
        if (!chatAbstained && !isPureConversational && !isToolTurn) {
          const adjForChat = getLinksByCardNuid(world);
          const seenEvIds = new Set();
          const pushCardEv = (c) => {
            if (!c || c.deleted || c.nuid === ROOT_ANCHOR_NUID || seenEvIds.has(c.nuid)) return;
            const vis = state.engine.queries.card.get({ nuid: c.nuid, observer, role });
            if (!vis || vis.deleted) return;
            seenEvIds.add(c.nuid);
            chatCardEvidence.push({
              sourceId: vis.nuid,
              title: vis.title,
              sig: vis.sig,
              snippet: String(vis.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 220),
              relations: collectIncidentRelationStrings(world, adjForChat, vis, 4),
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
          workspaceName: activeWorkspaceManifest?.name || 'Default Canon Vault',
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
          evidencePacket = buildEvidencePacket(state.engine, 'default', queryEntities, {
            tokenBudget: 600,
            observer,
            role,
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

        const focalCard = focalNuid ? world.cards.get(focalNuid) : null;
        const curiosityQuestions = [];
        if (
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

        if (mutatedWorld || mutatedLexicon) {
          syncWorldAndPersist({ reindex: false, saveVault: mutatedWorld, saveLexicon: mutatedLexicon });
        }

        chatSession.append({
          role: 'user',
          text: message,
          intent: turnIntent.intent,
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

        const mem = process.memoryUsage();
        recordTrace('Odin Chat', replyMode, `Prompt (${message.length} chars, intent=${turnIntent.intent}) -> ${replyMode} (req=${requestedMode}), learned=${autoLearnedConcepts.length}, focal=${focalNuid ?? 'none'}`);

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
            .map((h) => collectCardBeliefSummary(world.cards.get(h.nuid)))
            .filter(Boolean),
          learnedConcept,
          directTaught,
          manualTeachPrompt,
          autoLearnedConcepts,
          autoLearnAttempts,
          contextacyCompounds,
          toolResult,
          curiosityQuestions,
          userProfile: activeUserProfile,
          historyCount: chatSession.list().length,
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
        return;
      } finally {
        activeChatRequests = Math.max(0, activeChatRequests - 1);
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/diagnostics/run-tests') {
      const body = await readJsonBody(req);
      const target = body.target === 'purity' ? 'purity' : 'odin';
      const repoRoot = path.resolve(__dirname, '../..');
      const args =
        target === 'purity'
          ? ['packages/core/scripts/purity-guard.mjs']
          : ['--max-old-space-size=96', '--max-semi-space-size=2', '--test', '--test-concurrency=1', 'scripts/odin.test.mjs'];

      const startedAt = Date.now();
      const execResult = await new Promise((resolve) => {
        execFile(process.execPath, args, { cwd: repoRoot, timeout: 120000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
          resolve({
            ok: !err,
            code: err?.code ?? 0,
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? ''),
          });
        });
      });

      const lines = execResult.stdout.split(/\r?\n/);
      const tests = [];
      for (const l of lines) {
        const trimmed = l.trim();
        if (trimmed.startsWith('✔ ') || trimmed.startsWith('✖ ')) {
          tests.push({ ok: trimmed.startsWith('✔ '), label: trimmed.slice(2) });
        }
      }

      sendJson(res, 200, {
        ok: execResult.ok,
        target,
        durationMs: Date.now() - startedAt,
        passed: tests.filter((t) => t.ok).length,
        failed: tests.filter((t) => !t.ok).length,
        tests,
        rawOutput: (execResult.stdout + (execResult.stderr ? `\n${execResult.stderr}` : '')).slice(-12000),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/gauntlet/run') {
      const body = await readJsonBody(req);
      const allowedSuites = new Set(['all', 'zebralogic', 'babilong', 'tom', 'planbench', 'cladder']);
      const suite = allowedSuites.has(body.suite) ? body.suite : 'zebralogic';
      const limit = Math.max(1, Math.min(20, Number(body.limit ?? 2)));
      const repoRoot = path.resolve(__dirname, '../..');
      const args = [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        'scripts/odin-gauntlet.mjs',
        '--suite',
        suite,
        '--limit',
        String(limit),
      ];
      if (body.loopbackUrl && isLoopbackEndpoint(String(body.loopbackUrl))) {
        args.push('--loopback', String(body.loopbackUrl));
        if (body.model) args.push('--model', String(body.model));
        if (body.atomic) args.push('--atomic');
        if (body.compareBaseline) args.push('--compare-baseline');
        if (body.cognitiveLoop) args.push('--cognitive-loop');
      }
      if (body.showWork) args.push('--show-work');

      const startedAt = Date.now();
      const execResult = await new Promise((resolve) => {
        execFile(process.execPath, args, { cwd: repoRoot, timeout: 180000, maxBuffer: 6 * 1024 * 1024 }, (err, stdout, stderr) => {
          resolve({
            ok: !err,
            code: err?.code ?? 0,
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? ''),
          });
        });
      });

      sendJson(res, 200, {
        ok: execResult.ok,
        suite,
        limit,
        durationMs: Date.now() - startedAt,
        rawOutput: (execResult.stdout + (execResult.stderr ? `\n${execResult.stderr}` : '')).slice(-16000),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/vault/status') {
      const world = state.engine.store.getWorld('default');
      const activePaths = getActiveWorkspacePaths();
      sendJson(res, 200, {
        activeWorkspace: activeWorkspaceManifest,
        exists: fs.existsSync(activePaths.vaultPath),
        hydratedFromVault: personalVaultLoaded,
        path: path.relative(path.resolve(__dirname, '../..'), activePaths.vaultPath).replace(/\\/g, '/'),
        cards: Array.from(world.cards.values()).filter((c) => !c.deleted).length,
        links: world.links.length,
        yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
        refineryCount: countRefineryRecords(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/vault/save') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const wsPaths = getActiveWorkspacePaths();
      activeWorkspaceManifest.updatedAt = new Date().toISOString();
      if (!wsPaths.isDefault) {
        saveWorkspaceManifest(wsPaths.manifestPath, activeWorkspaceManifest);
      }
      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
      const world = state.engine.store.getWorld('default');
      recordTrace('Personal Vault', 'saved', `Persisted workspace "${activeWorkspaceManifest.name}" (${world.cards.size} cards, ${world.links.length} links) & Yggdrasil lexicon.`);
      sendJson(res, 200, {
        ok: true,
        savedAt: activeWorkspaceManifest.updatedAt,
        workspace: activeWorkspaceManifest,
        cards: Array.from(world.cards.values()).filter((c) => !c.deleted).length,
        links: world.links.length,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/lorescript/run') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const source = String(body.source ?? '').trim();
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      if (!source) {
        sendJson(res, 400, { error: 'LoreScript source cannot be empty.' });
        return;
      }

      const batchId = `ls-run-${Date.now().toString(36)}`;
      const core = getSessionCore();
      const applyCanon = body.apply === true;
      const exec = core.executeLoreScriptProgram(source, {
        taskName: typeof body.taskName === 'string' && body.taskName.trim() ? body.taskName.trim() : undefined,
        commitConcepts: false,
      });

      const materialized = applyLoreScriptFromEntry(core, exec, {
        actor: observer,
        batchId,
        source,
        speculative: !applyCanon,
      });
      if (!applyCanon || materialized.skipped) state.coreNeedsFullSync = true;

      if (materialized.conceptsCommitted.length > 0) {
        for (const c of materialized.conceptsCommitted) {
          appendRefineryRecord({
            id: `sft-concept-${c.lemma}-${Date.now().toString(36)}`,
            format: 'sft',
            source: 'lorescript_v5',
            system: 'Odin LoreScript v5.0 Compiler: compile @CONCEPT into Yggdrasil.',
            prompt: `Compile concept "${c.lemma}" in LoreScript v5.0`,
            chosen: source.slice(0, 2000),
            metadata: { conceptId: c.conceptId, hypernym: c.hypernym },
          });
        }
      }

      reindexWorldSemantics();
      const recallResults = exec.program.queries
        .filter((q) => q.kind === 'recall')
        .map((q) => ({
          queryText: q.queryText,
          topK: q.topK,
          hits: semanticIndex.search(q.queryText, q.topK),
        }));

      const world = state.engine.store.getWorld('default');
      const forkResults = materialized.forkResults;

      if (applyCanon && exec.program.ok && exec.program.bundle.actions.length > 0) {
        core.actionRegistry.syncToWorld(world);
      }

      let savedSkillNuid = null;
      if (body.saveAsSkill && exec.program.ok) {
        const rawTitle = String(body.skillTitle ?? 'Custom LoreScript Skill').trim() || 'Custom LoreScript Skill';
        const existingSkill = findCardByRef(world, rawTitle);
        savedSkillNuid = existingSkill?.nuid ?? allocateNextNuid(world, 'ODIN', 'SKL', rawTitle, 'SYD');
        const fields = {
          lorescript_version: exec.program.version,
          tasks_defined: Object.keys(exec.program.bundle.htnDomain.tasks).join(', '),
          actions_defined: exec.program.bundle.actions.map((a) => a.id).join(', '),
        };
        if (existingSkill) {
          state.engine.commands.card.update({
            actor: observer,
            nuid: savedSkillNuid,
            patch: { title: rawTitle, sig: 'SKL', type: 'SKL', content: source, fields },
            batchId,
            mode: 'discovery',
          });
        } else {
          state.engine.commands.card.create({
            actor: observer,
            card: {
              nuid: savedSkillNuid,
              title: rawTitle,
              sig: 'SKL',
              type: 'SKL',
              tags: ['skill', 'lorescript-v5'],
              content: source,
              fields,
            },
            batchId,
            mode: 'discovery',
          });
        }
        getWorldActionRegistry(world);
      }

      if (exec.program.ok && (exec.htnPlan?.ok || exec.program.bundle.actions.length > 0 || body.saveAsSkill)) {
        appendRefineryRecord({
          id: `sft-ls-${Date.now().toString(36)}`,
          format: 'sft',
          source: 'lorescript_v5',
          system: 'Odin LoreScript v5.0 Compiler: emit valid cognitive @TASK/@METHOD/@ACT/@CONCEPT/@FORK.',
          prompt: `Execute LoreScript program${body.skillTitle ? ` (${body.skillTitle})` : ''}`,
          chosen: source,
          metadata: {
            version: exec.program.version,
            htnOk: exec.htnPlan?.ok ?? null,
            actionCount: exec.program.bundle.actions.length,
          },
        });
      }

      syncWorldAndPersist({ saveLexicon: materialized.conceptsCommitted.length > 0 });
      recordTrace(
        'LoreScript v5.0',
        'executed',
        `Compiled v${exec.program.version} (concepts=${materialized.conceptsCommitted.length}, persistedEdges=${materialized.persistedEdges}, htnOk=${exec.htnPlan?.ok ?? 'none'}).`,
      );

      sendJson(res, 200, {
        ok: exec.program.ok,
        version: exec.program.version,
        skipped: materialized.skipped,
        reason: materialized.reason,
        conceptsCommitted: materialized.conceptsCommitted,
        edgesAdded: Math.max(exec.edgesAdded, materialized.persistedEdges),
        persistedEdges: materialized.persistedEdges,
        createdCardNuids: materialized.createdCardNuids,
        updatedBoundaryNuids: materialized.updatedBoundaryNuids,
        htnPlan: exec.htnPlan,
        recallResults,
        forkResults,
        savedSkillNuid,
        actionsCompiled: exec.program.bundle.actions.map((a) => ({ id: a.id, name: a.name, domain: a.domain, parents: a.parents })),
        ruleset: {
          bindings: exec.program.ruleset.bindings,
          tbdBindings: exec.program.ruleset.tbdBindings,
          errors: exec.program.ruleset.errors,
        },
        diagnostics: exec.program.conformance.diagnostics,
        actionDiagnostics: exec.program.actionDiagnostics,
        legacyVttTokensDetected: exec.program.legacyVttTokensDetected,
        refineryCount: countRefineryRecords(),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/actions') {
      const world = state.engine.store.getWorld('default');
      const registry = getWorldActionRegistry(world);
      const actions = registry.listActions().map((act) => ({
        ...act,
        reliability: registry.computeReliabilityProfile(act.id),
      }));
      sendJson(res, 200, { ok: true, count: actions.length, actions });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/actions/outcome') {
      const body = await readJsonBody(req);
      const actionId = String(body.actionId ?? '').trim();
      if (!actionId) {
        sendJson(res, 400, { error: 'actionId is required.' });
        return;
      }
      const world = state.engine.store.getWorld('default');
      const registry = getWorldActionRegistry(world);
      const updated = registry.recordOutcome(actionId, {
        ok: body.ok !== false,
        ...(typeof body.goalId === 'string' ? { goalId: body.goalId } : {}),
        ...(typeof body.contextKey === 'string' ? { contextKey: body.contextKey } : {}),
        ...(typeof body.reason === 'string' ? { reason: body.reason } : {}),
        tick: typeof body.tick === 'number' ? body.tick : world.tick,
      });
      if (!updated) {
        sendJson(res, 404, { error: `Action "${actionId}" is not registered in the current vault.` });
        return;
      }
      registry.syncToWorld(world);
      persistPersonalVault();
      sendJson(res, 200, {
        ok: true,
        action: updated,
        reliability: registry.computeReliabilityProfile(actionId),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/norn/plan') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const actorName = String(body.actorName ?? 'Odin').trim() || 'Odin';
      const tags = Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : [];
      const planned = planNornLearning({
        observer,
        role,
        actorName,
        tags,
        facts: body.facts && typeof body.facts === 'object' ? body.facts : null,
        goal: body.goal && typeof body.goal === 'object' ? body.goal : null,
        domain: typeof body.domain === 'string' ? body.domain : 'cognitive',
        preferredGoalId: typeof body.preferredGoalId === 'string' ? body.preferredGoalId : undefined,
        targetName: typeof body.targetName === 'string' ? body.targetName : undefined,
        locationName: typeof body.locationName === 'string' ? body.locationName : undefined,
        seed: typeof body.seed === 'number' ? body.seed : undefined,
        useRealWorkingMemory: body.useRealWorkingMemory !== false,
      });
      let execution = null;
      if (body.execute === true) {
        execution = executeOneStagedLearningStep({
          observer,
          role,
          actorName,
          seed: typeof body.seed === 'number' ? body.seed : undefined,
        });
      }
      sendJson(res, 200, {
        ok: true,
        ...planned,
        ...(execution ? { execution } : {}),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/norn/learn') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const actorName = String(body.actorName ?? 'Odin').trim() || 'Odin';
      const world = state.engine.store.getWorld('default');
      if (body.planOnly === true) {
        const planned = planNornLearning({
          observer,
          role,
          actorName,
          seed: typeof body.seed === 'number' ? body.seed : undefined,
          useRealWorkingMemory: true,
        });
        const registry = getWorldActionRegistry(world);
        const actions = registry.listActions().map((act) => ({
          ...act,
          reliability: registry.computeReliabilityProfile(act.id),
        }));
        sendJson(res, 200, { ok: true, executed: false, ...planned, actions });
        return;
      }
      const execution = executeOneStagedLearningStep({
        observer,
        role,
        actorName,
        seed: typeof body.seed === 'number' ? body.seed : undefined,
      });
      const registry = getWorldActionRegistry(world);
      const actions = registry.listActions().map((act) => ({
        ...act,
        reliability: registry.computeReliabilityProfile(act.id),
      }));
      sendJson(res, 200, {
        ...execution,
        actions,
        whispers: getActiveParsedWhispers().slice(0, 100),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/workspaces') {
      sendJson(res, 200, {
        activeWorkspaceId,
        activeManifest: activeWorkspaceManifest,
        workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
        templates: FRACTAL_WORKSPACE_TEMPLATES,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/workspaces/new') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const rawName = String(body.name ?? '').trim();
      const templateId = String(body.templateId ?? 'blank').trim() || 'blank';
      const tpl = FRACTAL_WORKSPACE_TEMPLATES.find((t) => t.id === templateId) ?? FRACTAL_WORKSPACE_TEMPLATES[0];
      const rawLexMode = String(body.lexiconMode ?? 'seeded-9pos').trim();
      const lexiconMode = ['seeded-9pos', 'minimal-glue', 'blank', 'clone-current'].includes(rawLexMode)
        ? rawLexMode
        : 'seeded-9pos';

      let baseSlug = sanitizeWorkspaceSlug(rawName || tpl.id || 'subject');
      if (baseSlug === 'default') baseSlug = 'subject-default';
      let slug = baseSlug;
      let suffix = 2;
      while (fs.existsSync(resolveWorkspacePaths(DATA_ROOT_DIR, slug).dir)) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      const currentSnapshot = lexiconMode === 'clone-current' ? getDefaultYggdrasilLexicon().exportSnapshot() : null;
      stopWhisperAutoRunner('Created workspace');
      const workspaceName = rawName || tpl.name || slug;
      const subject = String(body.subject ?? '').trim() || tpl.defaultSubject || tpl.name || 'Knowledge Canon';
      state = buildSessionFromWorkspaceTemplate(tpl.id, workspaceName, subject);
      resetLexiconForMode(lexiconMode, currentSnapshot);

      const wsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, slug);
      const nowIso = new Date().toISOString();
      activeWorkspaceId = slug;
      activeWorkspaceManifest = {
        version: 1,
        id: slug,
        name: workspaceName,
        subject,
        templateId: tpl.id,
        lexiconMode,
        ...(typeof body.notes === 'string' && body.notes.trim() ? { notes: body.notes.trim() } : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      saveWorkspaceManifest(wsPaths.manifestPath, activeWorkspaceManifest);
      chatSession.clearMemoryOnly();
      personalVaultLoaded = true;
      state.coreNeedsFullSync = true;
      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
      const world = state.engine.store.getWorld('default');
      recordTrace(
        'Workspace',
        'created',
        `Created fractal workspace "${workspaceName}" (${slug}, template=${tpl.id}, lexicon=${lexiconMode}, cards=${world.cards.size}).`,
      );
      sendJson(res, 200, {
        ok: true,
        workspace: activeWorkspaceManifest,
        workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
        templates: FRACTAL_WORKSPACE_TEMPLATES,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/workspaces/load') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const requestedId = String(body.workspaceId ?? '').trim();
      if (!requestedId) {
        sendJson(res, 400, { error: 'workspaceId is required.' });
        return;
      }
      const wsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, requestedId);
      if (!wsPaths.isDefault && !fs.existsSync(wsPaths.manifestPath)) {
        sendJson(res, 404, { error: `Workspace "${requestedId}" not found.` });
        return;
      }
      loadWorkspaceIntoSession(wsPaths.id);
      sendJson(res, 200, {
        ok: true,
        workspace: activeWorkspaceManifest,
        workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
        templates: FRACTAL_WORKSPACE_TEMPLATES,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/workspaces/save') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const saveAsName = String(body.saveAsName ?? '').trim();
      const nowIso = new Date().toISOString();

      if (saveAsName) {
        const prevPaths = getActiveWorkspacePaths();
        let baseSlug = sanitizeWorkspaceSlug(saveAsName);
        if (baseSlug === 'default') baseSlug = 'workspace-default';
        let slug = baseSlug;
        let suffix = 2;
        while (fs.existsSync(resolveWorkspacePaths(DATA_ROOT_DIR, slug).dir)) {
          slug = `${baseSlug}-${suffix}`;
          suffix += 1;
        }
        const nextPaths = resolveWorkspacePaths(DATA_ROOT_DIR, slug);
        if (prevPaths.refineryPath !== nextPaths.refineryPath && fs.existsSync(prevPaths.refineryPath)) {
          fs.mkdirSync(path.dirname(nextPaths.refineryPath), { recursive: true });
          fs.copyFileSync(prevPaths.refineryPath, nextPaths.refineryPath);
        }
        activeWorkspaceId = slug;
        activeWorkspaceManifest = {
          ...activeWorkspaceManifest,
          version: 1,
          id: slug,
          name: saveAsName,
          subject:
            typeof body.subject === 'string' && body.subject.trim()
              ? body.subject.trim()
              : activeWorkspaceManifest.subject || saveAsName,
          ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
          createdAt: activeWorkspaceManifest.createdAt || nowIso,
          updatedAt: nowIso,
        };
        saveWorkspaceManifest(nextPaths.manifestPath, activeWorkspaceManifest);
        personalVaultLoaded = true;
        syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
        recordTrace('Workspace', 'saved_as', `Saved workspace copy "${activeWorkspaceManifest.name}" (${slug}).`);
      } else {
        const wsPaths = getActiveWorkspacePaths();
        activeWorkspaceManifest = {
          ...activeWorkspaceManifest,
          ...(typeof body.subject === 'string' && body.subject.trim() ? { subject: body.subject.trim() } : {}),
          ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
          updatedAt: nowIso,
        };
        if (!wsPaths.isDefault) {
          saveWorkspaceManifest(wsPaths.manifestPath, activeWorkspaceManifest);
        }
        syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
        recordTrace('Workspace', 'saved', `Saved workspace "${activeWorkspaceManifest.name}" (${activeWorkspaceId}).`);
      }

      sendJson(res, 200, {
        ok: true,
        workspace: activeWorkspaceManifest,
        workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
        templates: FRACTAL_WORKSPACE_TEMPLATES,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/workspaces/delete') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const targetId = String(body.workspaceId ?? '').trim().toLowerCase();
      const targetWsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, targetId);
      if (!targetId || targetId === 'default' || targetWsPaths.isDefault) {
        sendJson(res, 400, { error: 'The default canon workspace cannot be deleted.' });
        return;
      }
      const deletedSlug = targetWsPaths.id;
      const deleted = deleteFractalWorkspace(DATA_ROOT_DIR, deletedSlug);
      if (!deleted) {
        sendJson(res, 404, { error: `Workspace "${deletedSlug}" not found.` });
        return;
      }
      if (activeWorkspaceId === deletedSlug) {
        loadWorkspaceIntoSession('default');
      }
      recordTrace('Workspace', 'deleted', `Deleted fractal workspace "${deletedSlug}".`);
      sendJson(res, 200, {
        ok: true,
        deleted: deletedSlug,
        workspace: activeWorkspaceManifest,
        workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
        templates: FRACTAL_WORKSPACE_TEMPLATES,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/cartridges') {
      const mountIndex = state.mountedCartridges ?? createMountedCartridgeIndex();
      state.mountedCartridges = mountIndex;
      sendJson(res, 200, {
        ok: true,
        cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
        mounted: mountIndex.list(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cartridges/save') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const name = String(body.name ?? '').trim();
      const license = String(body.license ?? '').trim();
      if (!name) {
        sendJson(res, 400, { error: 'Knowledge cartridge name is required.' });
        return;
      }
      if (!license) {
        sendJson(res, 400, {
          error: 'Knowledge cartridge requires a non-empty license (e.g. "CC-BY-4.0", "Apache-2.0", "MIT").',
        });
        return;
      }
      const world = state.engine.store.getWorld('default');
      const mountIndex = state.mountedCartridges ?? createMountedCartridgeIndex();
      state.mountedCartridges = mountIndex;
      const saved = saveKnowledgeCartridge(DATA_ROOT_DIR, {
        id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
        name,
        subject: typeof body.subject === 'string' ? body.subject : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
        versionTag: typeof body.versionTag === 'string' ? body.versionTag : undefined,
        license,
        credits: typeof body.credits === 'string' ? body.credits : undefined,
        ...(Array.isArray(body.cards)
          ? {
            cards: body.cards,
            links: Array.isArray(body.links) ? body.links : [],
            aliases: Array.isArray(body.aliases) ? body.aliases : [],
          }
          : { world }),
        ...(Array.isArray(body.cardNuids) ? { cardNuids: body.cardNuids } : {}),
        ...(Array.isArray(body.sources) ? { sources: body.sources } : {}),
        ...(Array.isArray(body.marks) ? { marks: body.marks } : {}),
      });
      recordTrace(
        'Cartridge',
        'saved',
        `Saved knowledge cartridge "${saved.manifest.name}" (${saved.manifest.id}, license=${saved.manifest.license}, cards=${saved.manifest.stats.cardCount}).`,
      );
      sendJson(res, 200, {
        ok: true,
        manifest: saved.manifest,
        cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
        mounted: mountIndex.list(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cartridges/mount') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const cartridgeId = String(body.cartridgeId ?? body.id ?? '').trim();
      if (!cartridgeId) {
        sendJson(res, 400, { error: 'cartridgeId is required.' });
        return;
      }
      const world = state.engine.store.getWorld('default');
      const mountIndex = state.mountedCartridges ?? createMountedCartridgeIndex();
      state.mountedCartridges = mountIndex;
      const slug = sanitizeCartridgeSlug(cartridgeId);
      if (mountIndex.has(slug)) {
        sendJson(res, 409, { error: `Knowledge cartridge "${slug}" is already mounted.` });
        return;
      }
      let mountResult;
      try {
        mountResult = mountKnowledgeCartridgeIntoWorld({
          world,
          dataRootDir: DATA_ROOT_DIR,
          cartridgeId: slug,
          mountIndex,
          actor: observer,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const status = msg.includes('not found') ? 404 : 400;
        sendJson(res, status, { error: msg });
        return;
      }
      bumpSessionEpoch();
      nodeRoleCache.clear();
      state.unifiedCore = null;
      state.coreNeedsFullSync = true;
      state.sleepChangeCursor = -1;
      state.sleepDStarCache = createSleepDStarRouteCache();
      state.focalNuid = getFocalNuid(world);
      const semanticIndexedCards = reindexWorldSemantics(true);
      recordTrace(
        'Cartridge',
        'mounted',
        `Mounted "${mountResult.manifest.name}" (${mountResult.cartridgeId}, +${mountResult.mountedCards} cards, overlaps=${mountResult.overlapCount}, license=${mountResult.manifest.license}).`,
      );
      sendJson(res, 200, {
        ok: true,
        mount: mountResult,
        mounted: mountIndex.list(),
        cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
        semanticIndexedCards,
        worldCardCount: world.cards.size,
        heapUsedMB: Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2)),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cartridges/unmount') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const cartridgeId = String(body.cartridgeId ?? body.id ?? '').trim();
      if (!cartridgeId) {
        sendJson(res, 400, { error: 'cartridgeId is required.' });
        return;
      }
      const world = state.engine.store.getWorld('default');
      const mountIndex = state.mountedCartridges ?? createMountedCartridgeIndex();
      state.mountedCartridges = mountIndex;
      let semanticIndexedCards = semanticIndex.size;
      const unmountResult = unmountKnowledgeCartridgeFromWorld({
        world,
        cartridgeId,
        mountIndex,
        onCleanup: () => {
          bumpSessionEpoch();
          nodeRoleCache.clear();
          state.unifiedCore = null;
          state.factArena = null;
          state.factJournal = null;
          state.beliefLedger = null;
          state.coreNeedsFullSync = true;
          state.sleepChangeCursor = -1;
          state.sleepDStarCache = createSleepDStarRouteCache();
          state.focalNuid = getFocalNuid(world);
          semanticIndexedCards = reindexWorldSemantics(true);
        },
      });
      if (!unmountResult.unmounted) {
        sendJson(res, 404, { error: `Knowledge cartridge "${unmountResult.cartridgeId}" is not mounted.` });
        return;
      }
      recordTrace(
        'Cartridge',
        'unmounted',
        `Unmounted "${unmountResult.cartridgeId}" (-${unmountResult.removedCards} cards, -${unmountResult.removedLinks} links).`,
      );
      sendJson(res, 200, {
        ok: true,
        unmount: unmountResult,
        mounted: mountIndex.list(),
        cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
        semanticIndexedCards,
        worldCardCount: world.cards.size,
        heapUsedMB: Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2)),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cartridges/delete') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const cartridgeId = String(body.cartridgeId ?? body.id ?? '').trim();
      if (!cartridgeId) {
        sendJson(res, 400, { error: 'cartridgeId is required.' });
        return;
      }
      const world = state.engine.store.getWorld('default');
      const mountIndex = state.mountedCartridges ?? createMountedCartridgeIndex();
      state.mountedCartridges = mountIndex;
      const slug = sanitizeCartridgeSlug(cartridgeId);
      if (mountIndex.has(slug)) {
        unmountKnowledgeCartridgeFromWorld({
          world,
          cartridgeId: slug,
          mountIndex,
          onCleanup: () => {
            bumpSessionEpoch();
            nodeRoleCache.clear();
            state.unifiedCore = null;
            state.factArena = null;
            state.factJournal = null;
            state.beliefLedger = null;
            state.coreNeedsFullSync = true;
            state.sleepChangeCursor = -1;
            state.sleepDStarCache = createSleepDStarRouteCache();
            state.focalNuid = getFocalNuid(world);
            reindexWorldSemantics(true);
          },
        });
      }
      const deleted = deleteKnowledgeCartridge(DATA_ROOT_DIR, slug);
      if (!deleted) {
        sendJson(res, 404, { error: `Knowledge cartridge "${slug}" not found.` });
        return;
      }
      recordTrace('Cartridge', 'deleted', `Deleted knowledge cartridge "${slug}".`);
      sendJson(res, 200, {
        ok: true,
        deleted: slug,
        cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
        mounted: mountIndex.list(),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/linguistics/lab') {
      const body = await readJsonBody(req);
      const text = String(body.text ?? '').trim();
      if (!text) {
        sendJson(res, 400, { error: 'text is required.' });
        return;
      }
      const analysis = analyzeProseWithTextacy(text);
      const tokens = segmentProseSentences(text).flatMap((sent) => tagSentencePOS(sent));
      const affinityScores = getDefaultYggdrasilLexicon().scoreTextSigAffinities(text, { includeNeighbors: true });
      const resolvedFocus =
        String(body.focusTerm ?? '').trim() ||
        analysis.taxonomicAssertions?.[0]?.subject ||
        analysis.entities?.[0]?.name ||
        '';
      const classification = classifyEntitySig({ title: resolvedFocus, body: text });
      const resolvedTargetSig =
        String(body.targetSig ?? '').trim() || affinityScores?.[0]?.sig || classification.sig;
      const scoredSentence = synthesizeScoredSentence({
        focusTerm: resolvedFocus || undefined,
        targetSig: resolvedTargetSig,
        promptText: text,
        seed: Number.isFinite(Number(body.seed)) ? Number(body.seed) : 42,
        includeInterjection: Boolean(body.includeInterjection),
        includeContrast: Boolean(body.includeContrast),
      });

      sendJson(res, 200, {
        ok: true,
        tokens,
        posDistribution: analysis.posDistribution,
        lexicalCoverage: analysis.lexicalCoverage,
        prepositionalPhrases: analysis.prepositionalPhrases,
        clauseRelations: analysis.clauseRelations,
        adverbialModifiers: analysis.adverbialModifiers,
        interjections: analysis.interjections,
        taxonomicAssertions: analysis.taxonomicAssertions,
        svoTriples: analysis.svoTriples,
        classification,
        affinityScores,
        scoredSentence,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reconcile/scan') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const scan = runCanonReconciliationScan(observer, role, body.options ?? {});
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        ok: true,
        ...scan,
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reconcile/apply') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const applyHighConfidence = Boolean(body.applyHighConfidence);
      const minConfidence = Number.isFinite(Number(body.minConfidence)) ? Number(body.minConfidence) : 0.85;
      const result = applyReconciliationBatch({
        proposalIds: Array.isArray(body.proposalIds) ? body.proposalIds : null,
        applyHighConfidence,
        minConfidence,
        caps: sleepCycleRunner.caps,
        observer,
        role,
      });
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        ...result,
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reconcile/undo') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const result = undoLastReconciliationBatch({
        batchId: body.batchId ? String(body.batchId) : null,
        observer,
        role,
      });
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, result.ok ? 200 : 400, {
        ...result,
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reconcile/dismiss') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      if (body.lockSigNuid) {
        const world = state.engine.store.getWorld('default');
        const nuid = String(body.lockSigNuid).trim();
        if (world.cards.has(nuid)) {
          state.engine.commands.card.update({
            actor: observer,
            mode: 'discovery',
            nuid,
            patch: { fields: { odin_sig_locked: 'true' } },
            replaceFields: false,
          });
          syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
        }
      }
      const ids = Array.isArray(body.proposalIds) ? body.proposalIds : body.proposalId ? [body.proposalId] : [];
      for (const id of ids) {
        const sid = String(id);
        state.dismissedReconcileIds.add(sid);
        const matchedProp = state.reconciliationProposals.find((p) => p.id === sid);
        if (matchedProp && matchedProp.kind === 'reparent_synset') {
          calibrateReparentWeights(matchedProp, false, 'manual_dismiss');
        }
      }
      const scan = runCanonReconciliationScan(observer, role);
      sendJson(res, 200, {
        ok: true,
        ...scan,
        reconcileCalibration: state.reconcileCalibration,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reconcile/verify-reparent') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const scanBefore = runCanonReconciliationScan(observer, role);
      const proposalId = body.proposalId ? String(body.proposalId) : null;
      const target = proposalId
        ? scanBefore.proposals.find((p) => p.id === proposalId && p.kind === 'reparent_synset')
        : scanBefore.proposals.find((p) => p.kind === 'reparent_synset');
      if (!target) {
        sendJson(res, 200, {
          ok: true,
          decision: 'NONE',
          reason: 'No pending reparent_synset proposals.',
          reconcileCalibration: state.reconcileCalibration,
        });
        return;
      }
      const verRes = await verifyReparentProposalWithLm(target, { observer, role });
      const scanAfter = runCanonReconciliationScan(observer, role);
      sendJson(res, 200, {
        ...verRes,
        ...scanAfter,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/sleep-cycle/telemetry') {
      sendJson(res, 200, {
        ok: true,
        telemetry: buildSleepTelemetryAnalysisReport(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/sleep-cycle/telemetry/clear') {
      const body = await readJsonBody(req);
      clearSleepTelemetry({ clearDisk: body.clearDisk !== false });
      sendJson(res, 200, {
        ok: true,
        telemetry: buildSleepTelemetryAnalysisReport(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/sleep-cycle/status') {
      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        ok: true,
        status: getSleepCycleStatus(rawWhispers),
        reconcile: {
          proposals: state.reconciliationProposals,
          summary: state.reconciliationSummary,
          lastScanAt: state.reconciliationLastScanAt,
          canUndo: (state.reconcileUndoStack?.length ?? 0) > 0,
        },
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/sleep-cycle') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'odin:sleep-cycle';
      const role = body.role ?? 'creator';
      const action = String(body.action ?? 'status').trim().toLowerCase();

      if (body.commitPolicy === 'auto-high-confidence' || body.commitPolicy === 'stage-review') {
        sleepCycleRunner.commitPolicy = body.commitPolicy;
      }
      if (body.cooldownMs !== undefined) {
        sleepCycleRunner.cooldownMs = clampInt(
          body.cooldownMs,
          SLEEP_CYCLE_DEFAULTS.minCooldownMs,
          SLEEP_CYCLE_DEFAULTS.maxCooldownMs,
          SLEEP_CYCLE_DEFAULTS.defaultCooldownMs,
        );
      }
      if (body.maxCycles !== undefined) {
        sleepCycleRunner.maxCycles = clampInt(
          body.maxCycles,
          1,
          SLEEP_CYCLE_DEFAULTS.maxCyclesCap,
          SLEEP_CYCLE_DEFAULTS.defaultMaxCycles,
        );
      }
      if (body.maxActionsPerCycle !== undefined) {
        sleepCycleRunner.maxActionsPerCycle = clampInt(
          body.maxActionsPerCycle,
          1,
          40,
          SLEEP_CYCLE_DEFAULTS.defaultMaxActionsPerCycle,
        );
      }
      if (body.highConfidenceThreshold !== undefined) {
        const thr = Number(body.highConfidenceThreshold);
        if (Number.isFinite(thr)) {
          sleepCycleRunner.highConfidenceThreshold = Math.max(0.7, Math.min(0.99, thr));
        }
      }
      if (body.caps && typeof body.caps === 'object') {
        sleepCycleRunner.caps = {
          maxTotalCards: clampInt(body.caps.maxTotalCards, 10, 250_000, sleepCycleRunner.caps.maxTotalCards),
          maxTotalSynsets: clampInt(body.caps.maxTotalSynsets, 20, 250_000, sleepCycleRunner.caps.maxTotalSynsets),
          maxTotalLinks: clampInt(body.caps.maxTotalLinks, 20, 500_000, sleepCycleRunner.caps.maxTotalLinks),
          maxActiveWhispers: clampInt(body.caps.maxActiveWhispers, 5, 500, sleepCycleRunner.caps.maxActiveWhispers),
          heapGuardMb: clampInt(body.caps.heapGuardMb, 40, MAX_SLEEP_HEAP_GUARD_MB, sleepCycleRunner.caps.heapGuardMb),
        };
      }
      if (typeof body.useLoopbackLm === 'boolean') {
        sleepCycleRunner.useLoopbackLm = body.useLoopbackLm;
      }
      if (body.loopbackUrl) {
        const ep = String(body.loopbackUrl).trim();
        if (!isLoopbackEndpoint(ep)) {
          sendJson(res, 400, { error: 'Only 127.0.0.1 / localhost endpoints are allowed for Sleep Cycle.' });
          return;
        }
        sleepCycleRunner.endpointUrl = ep;
      }
      if (body.apiFormat === 'ollama' || body.apiFormat === 'openai-compat') {
        sleepCycleRunner.apiFormat = body.apiFormat;
      }
      if (body.model) {
        sleepCycleRunner.modelName = String(body.model).trim() || 'qwen2.5:0.5b';
      }

      if (action === 'stop') {
        stopSleepCycleRunner('Stopped by user');
        const rawWhispers = getActiveParsedWhispers();
        sendJson(res, 200, {
          ok: true,
          status: getSleepCycleStatus(rawWhispers),
          whispers: rawWhispers,
          runner: getWhisperRunnerStatus(rawWhispers),
        });
        return;
      }

      if (action === 'step') {
        const stepRes = await runSingleSleepCycleStep(observer, role);
        const rawWhispers = getActiveParsedWhispers();
        sendJson(res, stepRes.busy ? 409 : 200, {
          ...stepRes,
          whispers: rawWhispers,
          runner: getWhisperRunnerStatus(rawWhispers),
          state: buildStatePayload(observer, role),
        });
        return;
      }

      if (action === 'start') {
        if (sleepCycleRunner.useLoopbackLm && (!sleepCycleRunner.endpointUrl || !isLoopbackEndpoint(sleepCycleRunner.endpointUrl))) {
          sendJson(res, 400, { error: 'Enable a valid 127.0.0.1 loopback LM endpoint or disable "Run on Main Whisper Queue".' });
          return;
        }
        stopWhisperAutoRunner('Switched to Closed-Loop Sleep Cycle');
        sleepCycleRunner.stopRequested = false;
        sleepCycleRunner.running = true;
        sleepCycleRunner.runAttemptsByWhisperId.clear();
        sleepCycleRunner.stats = {
          cyclesRun: 0,
          idleCycles: 0,
          consecutiveErrors: 0,
          whispersResolved: 0,
          whispersPromoted: 0,
          whispersDeferred: 0,
          whispersDismissedStale: 0,
          reconciliationsApplied: 0,
          linksAdded: 0,
          reparentsApplied: 0,
          sigsUpdated: 0,
          appendsApplied: 0,
          contradictionsFlagged: 0,
          newWhispersDiscovered: 0,
          contextBuilt: 0,
          confidenceRevisedUp: 0,
          confidenceRevisedDown: 0,
          tbdsSettled: 0,
          cardsDiscovered: 0,
          duplicatesMerged: 0,
          coldStored: 0,
          immuneBlocked: 0,
          incrementalSteps: 0,
          dstarRepairsTotal: 0,
          dstarReroutedTotal: 0,
          lastIncremental: null,
          adaptiveDelayMs: sleepCycleRunner.cooldownMs,
          lastWhisperId: null,
          lastWhisperLabel: null,
          lastBatchId: null,
          startedAt: new Date().toISOString(),
          lastCycleAt: null,
          stopReason: '',
          recentLog: [],
        };
        scheduleNextSleepCycle(250);
        recordTrace(
          'Sleep Cycle',
          'started',
          `Started Closed-Loop Sleep Cycle on Main Whisper Queue (policy=${sleepCycleRunner.commitPolicy}, maxCycles=${sleepCycleRunner.maxCycles}, cooldown=${sleepCycleRunner.cooldownMs}ms, caps=${sleepCycleRunner.caps.maxTotalCards}c/${sleepCycleRunner.caps.maxTotalSynsets}s/${sleepCycleRunner.caps.maxTotalLinks}l).`,
        );
        const rawWhispers = getActiveParsedWhispers();
        sendJson(res, 200, {
          ok: true,
          status: getSleepCycleStatus(rawWhispers),
          whispers: rawWhispers,
          runner: getWhisperRunnerStatus(rawWhispers),
        });
        return;
      }

      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        ok: true,
        status: getSleepCycleStatus(rawWhispers),
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/cold-storage') {
      const world = state.engine.store.getWorld('default');
      const q = String(url.searchParams.get('q') ?? '').trim();
      const limit = Number(url.searchParams.get('limit') ?? 50);
      const hits = searchColdStorageCards(world, q, Number.isFinite(limit) ? limit : 50);
      sendJson(res, 200, { ok: true, count: hits.length, hits });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cold-storage/revive') {
      const body = await readJsonBody(req);
      const nuid = String(body.nuid ?? '').trim();
      if (!nuid) {
        sendJson(res, 400, { ok: false, error: 'Missing required "nuid" to revive from cold storage.' });
        return;
      }
      const actor = String(body.actor ?? 'creator:odin');
      const revived = reviveColdStorageCard(state.engine, {
        worldId: 'default',
        nuid,
        actor,
        ...(body.restoredStatus === 'asserted' || body.restoredStatus === 'provisional'
          ? { restoredStatus: body.restoredStatus }
          : {}),
      });
      if (revived.ok) {
        syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
      }
      sendJson(res, revived.ok ? 200 : 404, {
        ...revived,
        state: buildStatePayload(actor, 'creator'),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/sleep-cycle/compounding') {
      const body = await readJsonBody(req);
      const questions = Array.isArray(body.questions) ? body.questions : [];
      if (questions.length === 0) {
        sendJson(res, 400, { ok: false, error: 'Provide a non-empty "questions" array to measure compounding.' });
        return;
      }
      const report = measureSleepCompounding({
        engine: state.engine,
        worldId: 'default',
        lexicon: getDefaultYggdrasilLexicon(),
        questions,
        totalCycles: Number.isFinite(Number(body.totalCycles)) ? Number(body.totalCycles) : 4,
        measureEvery: Number.isFinite(Number(body.measureEvery)) ? Number(body.measureEvery) : 2,
        commitPolicy: body.commitPolicy === 'stage-review' ? 'stage-review' : 'auto-high-confidence',
        observer: String(body.observer ?? 'odin:sleep-cycle'),
        role: String(body.role ?? 'creator'),
      });
      if (body.commitPolicy !== 'stage-review') {
        syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
      }
      sendJson(res, 200, { ok: true, report });
      return;
    }

    // ── Grouped Whisper Main Linear Queue Control Route ──────────────────────
    if (req.method === 'POST' && url.pathname === '/api/whispers/queue') {
      const body = await readJsonBody(req);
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
        state.whisperQueueAttempted.delete(wid);
        whisperRunner.pinnedWhisperIds = [
          wid,
          ...whisperRunner.pinnedWhisperIds.filter((x) => x !== wid),
        ].slice(0, 20);
      } else if (action === 'retry_whisper' && body.whisperId) {
        const wid = String(body.whisperId).trim();
        state.whisperQueueAttempted.delete(wid);
      } else if (action === 'reset_deferred') {
        state.whisperQueueAttempted.clear();
      }

      const rawWhispers = getActiveParsedWhispers();
      sendJson(res, 200, {
        ok: true,
        whispers: rawWhispers,
        runner: getWhisperRunnerStatus(rawWhispers),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    // ── In-House Cognitive Idea Synthesis & Spatial Lenses Routes ────────────
    if (req.method === 'GET' && url.pathname === '/api/synthesis/canvas') {
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const km = buildKnowledgeMapPayload({ observer, role, scope: 'unified' });
      sendJson(res, 200, {
        ok: true,
        mode: state.passiveSynthesisMode ?? 'manual',
        epistemicRoles: ODIN_EPISTEMIC_ROLE_META,
        bspTiling: km.bspTiling,
        epistemicKanban: km.epistemicKanban,
        clusters: km.synthesisClusters,
        stagedTheses: km.stagedTheses,
        lmMutex: getLoopbackLmMutexStatus(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/synthesis/mode') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const nextMode = body.mode === 'passive' ? 'passive' : 'manual';
      state.passiveSynthesisMode = nextMode;
      let passivePass = null;
      if (nextMode === 'passive') {
        passivePass = await runInHouseCognitiveSynthesisPass({
          observer,
          role,
          commitMode: 'stage',
          useLoopbackLm: false,
          maxNew: 2,
        });
      }
      sendJson(res, 200, {
        ok: true,
        mode: state.passiveSynthesisMode,
        passivePass,
        stagedTheses: Array.from(state.stagedSynthesisProposals.values()),
        lmMutex: getLoopbackLmMutexStatus(),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/synthesis/ingest-thought') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const rawText = String(body.text ?? '').trim();
      const rawTitle = String(body.title ?? '').trim();
      if (!rawText && !rawTitle) {
        sendJson(res, 400, { error: 'Thought text or title is required.' });
        return;
      }

      const world = state.engine.store.getWorld('default');
      const lexicon = getDefaultYggdrasilLexicon();
      const analysis = analyzeProseWithTextacy(rawText || rawTitle);
      const scaffold = preExtractDeterministicScaffold(rawText || rawTitle);

      // Derive clean title if not explicitly supplied
      const derivedTitle =
        rawTitle ||
        analysis.taxonomicAssertions?.[0]?.subject ||
        analysis.entities?.[0]?.name ||
        analysis.keyterms?.[0]?.term ||
        rawText
          .replace(/[@[\]#]/g, '')
          .split(/[.!?:;\n]/)[0]
          .trim()
          .split(/\s+/)
          .slice(0, 5)
          .join(' ') ||
        'Cognitive Thought';

      const cls = classifyEntitySig({
        title: derivedTitle,
        body: rawText,
        tags: Array.isArray(body.tags) ? body.tags : [],
      });
      const resolvedSig = resolveRecognizedSigil(
        body.sig && body.sig !== 'AUTO' ? body.sig : cls.sig !== 'LOR' ? cls.sig : 'CPT',
        'CPT',
      );
      const hypernymHint = analysis.taxonomicAssertions?.[0]?.hypernym ?? null;
      const meronymHints = analysis.taxonomicAssertions?.[0]?.meronyms ?? [];

      const derivedTags = lexicon.deriveSemanticTagsForSynset({
        lemma: derivedTitle,
        pos: 'NOUN',
        gloss: rawText || derivedTitle,
        sig: resolvedSig,
        hypernymId: hypernymHint,
        meronymParts: meronymHints,
        existingTags: Array.isArray(body.tags) ? body.tags : [],
      });

      const batchId = `thought-${Date.now().toString(36)}`;
      let committedConceptId = null;

      // If single-word or taxonomic definition, also register/update in Yggdrasil
      const singleLemma = derivedTitle.trim().toLowerCase().replace(/\s+/g, '_');
      if (/^[a-z][a-z0-9_-]{1,28}$/.test(singleLemma) && rawText.length >= 8) {
        const parentSynId =
          (hypernymHint && lexicon.lookupSynsetsForWord(hypernymHint, 'NOUN')[0]?.id) ||
          defaultRootSynsetForPos('NOUN');
        const cRes = lexicon.commitLexicalProposal({
          lemma: singleLemma,
          pos: 'NOUN',
          gloss: rawText,
          sig: resolvedSig,
          hypernymId: parentSynId,
          meronymParts: meronymHints,
          tags: derivedTags.tags,
          contextCueTags: derivedTags.contextCueTags,
          materializeMeronymStubs: false,
          overwrite: !isSeedSynset(lexicon.lookupSynsetsForWord(singleLemma, 'NOUN')[0]),
          actor: observer,
          rationale: 'Ingested via In-House Cognitive Canvas',
        });
        if (cRes.committedSynset) {
          committedConceptId = materializeConceptCardIntoVault(cRes.committedSynset, { actor: observer, lexicon });
        }
      }

      const existingCard =
        (committedConceptId ? world.cards.get(committedConceptId) : null) ?? findCardByRef(world, derivedTitle);
      const cardNuid = existingCard
        ? existingCard.nuid
        : allocateNextNuid(world, 'ODIN', resolvedSig, derivedTitle, 'SYD');

      const cardFields = {
        ...(existingCard?.fields ?? {}),
        ...scaffold.facts,
        ...(hypernymHint ? { cpt_hypernym: hypernymHint } : {}),
        ...(meronymHints.length > 0 ? { cpt_meronyms: meronymHints.join(', ') } : {}),
      };

      if (existingCard) {
        state.engine.commands.card.update({
          actor: observer,
          batchId,
          mode: 'discovery',
          nuid: cardNuid,
          patch: {
            title: derivedTitle,
            sig: resolvedSig,
            type: resolvedSig,
            tags: Array.from(new Set([...(existingCard.tags ?? []), ...derivedTags.tags])).slice(0, 14),
            content: rawText || existingCard.content,
            fields: cardFields,
          },
          replaceFields: false,
        });
      } else {
        state.engine.commands.card.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          card: {
            nuid: cardNuid,
            title: derivedTitle,
            sig: resolvedSig,
            type: resolvedSig,
            templateId: getDefaultTemplateForSig(resolvedSig)?.id,
            tags: derivedTags.tags,
            content: rawText || derivedTitle,
            fields: cardFields,
          },
        });
      }

      // Materialize any explicit [[A]] >>rel>> [[B]] directional edges in the thought
      let edgesCreated = 0;
      for (const de of scaffold.directionalEdges) {
        const srcCard = findCardByRef(world, de.source) ?? world.cards.get(cardNuid);
        const tgtCard = findCardByRef(world, de.target);
        if (srcCard && tgtCard && srcCard.nuid !== tgtCard.nuid) {
          if (!hasDuplicateLink(world, srcCard.nuid, tgtCard.nuid, de.relation, de.direction, 'semantic')) {
            state.engine.commands.link.create({
              actor: observer,
              batchId,
              mode: 'discovery',
              link: {
                id: makeUniqueLinkId('lnk-th'),
                sourceNuid: srcCard.nuid,
                targetNuid: tgtCard.nuid,
                relationshipType: de.relation,
                direction: de.direction,
                axis: 'semantic',
                isBidirectional: de.direction === 'bidirectional',
              },
            });
            edgesCreated += 1;
          }
        }
      }

      // Auto-link resonant existing cards discovered by reconcileCanon for this card
      const rec = reconcileCanon({
        cards: Array.from(world.cards.values()),
        links: world.links,
        lexicon,
        options: { includeKinds: ['auto_link'], maxLinksPerCard: 3 },
      });
      for (const lp of rec.proposals) {
        const lnk = lp.payload.link;
        if (!lnk || (lnk.sourceNuid !== cardNuid && lnk.targetNuid !== cardNuid)) continue;
        if (!hasDuplicateLink(world, lnk.sourceNuid, lnk.targetNuid, lnk.relationshipType, lnk.direction, lnk.axis)) {
          state.engine.commands.link.create({
            actor: observer,
            batchId,
            mode: 'discovery',
            link: {
              id: makeUniqueLinkId('lnk-res'),
              sourceNuid: lnk.sourceNuid,
              targetNuid: lnk.targetNuid,
              relationshipType: lnk.relationshipType,
              direction: lnk.direction,
              axis: lnk.axis,
              isBidirectional: lnk.direction === 'bidirectional',
            },
          });
          edgesCreated += 1;
        }
      }

      const createdCard = world.cards.get(cardNuid);
      const roleProfile = analyzeCognitiveNodeRole({
        card: createdCard,
        lexicon,
        links: world.links,
      });

      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: Boolean(committedConceptId) });

      let passivePass = null;
      if (state.passiveSynthesisMode === 'passive') {
        passivePass = await runInHouseCognitiveSynthesisPass({
          observer,
          role,
          commitMode: 'stage',
          useLoopbackLm: false,
          maxNew: 1,
        });
      }

      sendJson(res, 200, {
        ok: true,
        cardNuid,
        title: derivedTitle,
        sig: resolvedSig,
        epistemicRole: roleProfile.epistemicRole,
        roleLabel: roleProfile.roleLabel,
        muninnAnnotation: roleProfile.muninnAnnotation,
        tags: derivedTags.tags,
        edgesCreated,
        passivePass,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/synthesis/run') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const selectedNuids = Array.isArray(body.selectedNuids)
        ? body.selectedNuids.map((x) => String(x).trim()).filter(Boolean)
        : [];
      const clusterId = body.clusterId ? String(body.clusterId).trim() : null;
      const commitMode = body.commitMode === 'commit' ? 'commit' : 'stage';
      const useLoopbackLm = Boolean(body.useLoopbackLm);

      const synthRes = await runInHouseCognitiveSynthesisPass({
        observer,
        role,
        selectedNuids,
        clusterId,
        commitMode,
        useLoopbackLm,
        endpointUrl: body.loopbackUrl ? String(body.loopbackUrl).trim() : sleepCycleRunner.endpointUrl,
        apiFormat: body.apiFormat || sleepCycleRunner.apiFormat,
        modelName: body.model || sleepCycleRunner.modelName,
        maxNew: clampInt(body.maxNew, 1, 6, selectedNuids.length >= 2 ? 1 : 2),
      });

      sendJson(res, 200, {
        ...synthRes,
        stagedTheses: Array.from(state.stagedSynthesisProposals.values()),
        lmMutex: getLoopbackLmMutexStatus(),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/synthesis/promote') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const proposalId = String(body.proposalId ?? body.clusterId ?? '').trim();
      const action = body.action === 'dismiss' ? 'dismiss' : 'promote';

      if (!proposalId) {
        sendJson(res, 400, { error: 'proposalId is required.' });
        return;
      }
      if (action === 'dismiss') {
        state.stagedSynthesisProposals.delete(proposalId);
        sendJson(res, 200, {
          ok: true,
          dismissedId: proposalId,
          stagedTheses: Array.from(state.stagedSynthesisProposals.values()),
          state: buildStatePayload(observer, role),
        });
        return;
      }

      const prom = promoteStagedSynthesisById(proposalId, { observer });
      if (!prom.ok) {
        sendJson(res, 400, { error: prom.error || 'Could not promote synthesis proposal.' });
        return;
      }
      sendJson(res, 200, {
        ...prom,
        stagedTheses: Array.from(state.stagedSynthesisProposals.values()),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/ingest/progress') {
      sendJson(res, 200, {
        ok: true,
        progress: state.ingestProgress,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ops/execute') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const candidateIds = Array.isArray(body.candidateIds) ? new Set(body.candidateIds.map(String)) : undefined;
      const opRes = executeCatalogueOp(state.engine, 'default', body, {
        observer,
        role,
        ...(candidateIds ? { candidateIds } : {}),
      });
      sendJson(res, opRes.ok ? 200 : 400, {
        ...opRes,
        gbnfGrammar: body.includeGrammar ? buildOpCallGbnfGrammar(candidateIds ? Array.from(candidateIds) : []) : undefined,
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/tags/behaviors') {
      const rawTags = String(url.searchParams.get('tags') ?? '').trim();
      if (rawTags) {
        const tagList = rawTags.split(',').map((t) => t.trim()).filter(Boolean);
        const bundles = tagList
          .map((t) => DEFAULT_TAG_BEHAVIOR_REGISTRY.get(t))
          .filter(Boolean);
        const actions = DEFAULT_TAG_BEHAVIOR_REGISTRY.collectActionsForTags(tagList);
        sendJson(res, 200, { ok: true, tags: tagList, bundles, actions });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        tags: DEFAULT_TAG_BEHAVIOR_REGISTRY.listTags(),
        bundles: DEFAULT_TAG_BEHAVIOR_REGISTRY.listBundles(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/tags/behaviors/tick') {
      const body = await readJsonBody(req);
      const tags = Array.isArray(body.tags) ? body.tags.map(String) : [];
      const context = body.context && typeof body.context === 'object' ? body.context : {};
      const result = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(tags, context);
      sendJson(res, 200, { ok: true, result });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/ymir/state') {
      const calSnap = state.ymirCalibrationTally.getSnapshot();
      const calDrive = state.ymirCalibrationTally.computeCalibrationGapDrive();
      sendJson(res, 200, {
        ok: true,
        snapshot: state.ymirOrgan.getStateSnapshot(),
        overlay: state.ymirOrgan.getVersionedOverlay(),
        queueCount: state.ymirQueue.length,
        lessonCount: state.ymirOrgan.getLessonDiary().length,
        appliedDirectives: state.ymirAppliedDirectives,
        effectiveDirectives: getEffectiveYmirDirectives(),
        calibration: {
          ...calSnap,
          gapDriveMilli: calDrive.intensityMilli,
          traceReason: calDrive.traceReason,
          overconfidentTier: calDrive.overconfidentTier,
        },
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ymir/mode') {
      const body = await readJsonBody(req);
      const nextMode = body.mode === 'auto' ? 'auto' : 'propose_only';
      state.ymirOrgan.setMode(nextMode);
      sendJson(res, 200, {
        ok: true,
        mode: state.ymirOrgan.mode,
        snapshot: state.ymirOrgan.getStateSnapshot(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/ymir/queue') {
      const mainWhisperYmirItems = getActiveParsedWhispers().filter(
        (w) => w.kind === 'ymir_proposal' || w.source === 'ymir',
      );
      sendJson(res, 200, {
        ok: true,
        mode: state.ymirOrgan.mode,
        ymirQueue: state.ymirQueue,
        mainWhisperYmirItems,
        overlay: state.ymirOrgan.getVersionedOverlay(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/ymir/thoughts') {
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') ?? 100) || 100));
      sendJson(res, 200, {
        ok: true,
        mood: state.ymirOrgan.mood,
        mode: state.ymirOrgan.mode,
        thoughtLog: state.ymirOrgan.getThoughtLog(limit),
        lessonDiary: state.ymirOrgan.getLessonDiary(),
        replayHash: state.ymirOrgan.computeReplayHash(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ymir/propose') {
      const body = await readJsonBody(req);
      if (body.resetBudget) state.ymirOrgan.resetSleepBudget();
      const draftLoreScript = String(
        body.draftLoreScript ??
        '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n$ConfidenceCap = [780]\n',
      );
      const wantId = String(body.wantId ?? 'calibration_gap').trim() || 'calibration_gap';
      const traceRef = String(body.traceRef ?? 'ymir:manual_propose').trim() || 'ymir:manual_propose';
      const shareMilli = Number.isFinite(Number(body.attentionShareMilli))
        ? Math.min(300, Math.max(0, Math.trunc(Number(body.attentionShareMilli))))
        : 300;
      const proposalId = String(body.proposalId ?? `ymir-prop-${state.ymirOrgan.tick + 1}-${Date.now().toString(36)}`);
      const verdict = runYmirDraftInSandbox(state.engine, draftLoreScript, {
        worldId: 'default',
        seed: Number(body.seed ?? state.ymirOrgan.seed),
      });
      const rec = state.ymirOrgan.recordDraftEvaluation({
        proposalId,
        wantId,
        traceRef,
        attentionShareMilli: shareMilli,
        draftLoreScript,
        sandboxId: verdict.sandboxId,
        hardVerifier: String(body.hardVerifier ?? 'sealed_key'),
        kitScores: verdict.kitScores,
        promisePassed: verdict.promisePassed,
        secrecyPassed: verdict.secrecyPassed,
        deterministic: verdict.deterministic,
        improvedOverBaseline: verdict.improvedOverBaseline,
        failureReason: verdict.passed ? undefined : verdict.reason,
        targetNuid: body.targetNuid ? String(body.targetNuid) : undefined,
      });
      if (rec.accepted && rec.dualQueue) {
        publishYmirDualQueueRecords(rec.dualQueue);
      }
      sendJson(res, rec.accepted ? 200 : 422, {
        ok: rec.accepted,
        verdict,
        overlayEntry: rec.overlayEntry ?? null,
        lesson: rec.lesson ?? null,
        dualQueue: rec.dualQueue ?? null,
        thought: rec.thought,
        reasons: rec.reasons,
        snapshot: state.ymirOrgan.getStateSnapshot(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ymir/tick') {
      const body = await readJsonBody(req);
      if (body.resetBudget) state.ymirOrgan.resetSleepBudget();
      const { step: stepRes, proposalOutcome } = runYmirOrganCycleStep({
        drives: body.drives,
        traces: body.traces,
        proposalResolved: body.proposalResolved,
        autoDraft: body.autoDraft,
        draftLoreScript: body.draftLoreScript,
      });

      sendJson(res, 200, {
        ok: true,
        step: stepRes,
        proposalOutcome,
        snapshot: state.ymirOrgan.getStateSnapshot(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ymir/approve') {
      const body = await readJsonBody(req);
      const version = Number(body.version);
      const entry = state.ymirOrgan.approveOverlayVersion(version);
      if (!entry) {
        sendJson(res, 404, { error: `Ymir overlay version ${version} not found or already dismissed.` });
        return;
      }
      const appliedDirectives = extractYmirOverlayDirectives(entry);
      const prevIdx = state.ymirAppliedDirectives.findIndex((d) => d.version === appliedDirectives.version);
      if (prevIdx >= 0) state.ymirAppliedDirectives[prevIdx] = appliedDirectives;
      else state.ymirAppliedDirectives.push(appliedDirectives);
      const dual = buildYmirDualQueueRecords(entry, state.ymirOrgan.getThoughtLog().length);
      publishYmirDualQueueRecords(dual);
      persistPersonalVault();
      sendJson(res, 200, {
        ok: true,
        entry,
        appliedDirectives,
        dualQueue: dual,
        snapshot: state.ymirOrgan.getStateSnapshot(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ymir/dismiss') {
      const body = await readJsonBody(req);
      const version = Number(body.version);
      const reason = String(body.reason ?? 'Dismissed by reviewer');
      const entry = state.ymirOrgan.dismissOverlayVersion(version, reason);
      if (!entry) {
        sendJson(res, 404, { error: `Ymir overlay version ${version} not found.` });
        return;
      }
      const world = state.engine.store.getWorld('default');
      const w = world.whispers.get(entry.mainWhisperId);
      if (w) w.dismissed = true;
      const qIdx = state.ymirQueue.findIndex((q) => q.overlayVersion === entry.version);
      if (qIdx >= 0) state.ymirQueue[qIdx] = { ...state.ymirQueue[qIdx], approvalState: 'dismissed' };
      sendJson(res, 200, {
        ok: true,
        entry,
        snapshot: state.ymirOrgan.getStateSnapshot(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/cortex/state') {
      const wsPaths = getActiveWorkspacePaths();
      const auditDiskLines = wsPaths.cortexAuditPath ? countNonEmptyLinesFast(wsPaths.cortexAuditPath) : 0;
      sendJson(res, 200, {
        ok: true,
        telemetry: state.situationalCortex.getTelemetry(),
        snapshot: state.situationalCortex.exportSnapshot(),
        auditDiskLines,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cortex/decide') {
      const body = await readJsonBody(req);
      const world = state.engine.store.getWorld('default');
      ensureFactBeliefStore();
      const decision = runRealGraphGarDecision(world, state.situationalCortex, {
        predictionId: typeof body.predictionId === 'string' ? body.predictionId : undefined,
        seeds: Array.isArray(body.seeds) ? body.seeds.map(String) : [],
        clues: body.clues && typeof body.clues === 'object' ? body.clues : undefined,
        observer: typeof body.observer === 'string' ? body.observer : 'creator:odin',
        role: typeof body.role === 'string' ? body.role : 'creator',
        outcomeNuids: Array.isArray(body.outcomeNuids) ? body.outcomeNuids.map(String) : undefined,
        outcomeKeys: Array.isArray(body.outcomeKeys) ? body.outcomeKeys.map(String) : undefined,
        lexicon: getDefaultYggdrasilLexicon(),
        beliefLedger: state.beliefLedger ?? undefined,
        predictionLedger: state.extrapolationLedger ?? undefined,
        temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : undefined,
      });
      if (decision.pendingWhisperAsk && body.stageWhisper !== false) {
        const ask = decision.pendingWhisperAsk;
        world.whispers.set(ask.id, {
          id: ask.id,
          targetNuid: ROOT_ANCHOR_NUID,
          message: ask.message,
          actor: 'gar:huginn',
          tick: world.tick,
          dismissed: false,
        });
      }
      const wsPaths = getActiveWorkspacePaths();
      const pendingEvents = state.situationalCortex.drainPendingAuditEvents();
      if (wsPaths.cortexAuditPath && pendingEvents.length > 0) {
        appendCortexAuditEventsJsonl(wsPaths.cortexAuditPath, pendingEvents);
      }
      if (wsPaths.cortexPath) {
        saveSituationalCortexSnapshot(wsPaths.cortexPath, state.situationalCortex.exportSnapshot());
      }
      sendJson(res, 200, {
        ok: true,
        decision,
        telemetry: state.situationalCortex.getTelemetry(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cortex/verify') {
      const body = await readJsonBody(req);
      const world = state.engine.store.getWorld('default');
      if (typeof body.freeze === 'boolean') {
        setLearningFrozen(body.freeze);
      }
      if (Array.isArray(body.cofirings)) {
        for (const cf of body.cofirings) {
          if (cf && typeof cf.conceptA === 'string' && typeof cf.conceptB === 'string') {
            state.situationalCortex.recordCoFiring(
              cf.conceptA,
              cf.conceptB,
              Boolean(cf.seeded),
              Number.isFinite(Number(cf.ticks)) ? Number(cf.ticks) : 1,
            );
          }
        }
      }
      const reveals = Array.isArray(body.reveals) ? body.reveals : [];
      if (state.extrapolationLedger && reveals.length > 0) {
        const garRecheck = [];
        const openGar = state.extrapolationLedger.listOpen().filter((p) => p.kind === 'gar_choice');
        for (const rev of reveals) {
          if (!rev || typeof rev.actualOutcomeKey !== 'string') continue;
          const targetId = rev.predictionId ? `pred:gar:${String(rev.predictionId).trim()}` : '';
          const matched = openGar.find((p) => (targetId && p.id === targetId) || (rev.seed && p.subject === String(rev.seed).trim().toLowerCase()));
          if (matched) {
            garRecheck.push({
              subject: matched.subject,
              predicate: matched.expectedPredicate,
              object: rev.actualOutcomeKey,
              negated: false,
              kind: 'gar_choice',
            });
          }
        }
        if (garRecheck.length > 0) {
          state.extrapolationLedger.recheckPredictionsAgainstTriples(garRecheck, world.tick);
        }
      }
      const summary = state.situationalCortex.consolidateSleep(reveals, {
        dryRun: Boolean(body.dryRun),
        day: Number.isFinite(Number(body.day)) ? Number(body.day) : world.tick,
        lexicon: getDefaultYggdrasilLexicon(),
      });
      const wsPaths = getActiveWorkspacePaths();
      const pendingEvents = state.situationalCortex.drainPendingAuditEvents();
      if (wsPaths.cortexAuditPath && pendingEvents.length > 0) {
        appendCortexAuditEventsJsonl(wsPaths.cortexAuditPath, pendingEvents);
      }
      if (wsPaths.cortexPath && !body.dryRun) {
        saveSituationalCortexSnapshot(wsPaths.cortexPath, state.situationalCortex.exportSnapshot());
      }
      sendJson(res, 200, {
        ok: true,
        summary,
        telemetry: state.situationalCortex.getTelemetry(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/cortex/audit') {
      const wsPaths = getActiveWorkspacePaths();
      const auditDiskLines = wsPaths.cortexAuditPath ? countNonEmptyLinesFast(wsPaths.cortexAuditPath) : 0;
      sendJson(res, 200, {
        ok: true,
        ringEvents: state.situationalCortex.getRecentAuditEvents(),
        auditDiskLines,
        stateHash: state.situationalCortex.stateHash(),
      });
      return;
    }

    sendJson(res, 404, { error: `Not found: ${req.method} ${url.pathname}` });
  } catch (err) {
    const statusCode = Number(err?.statusCode ?? 500);
    const failedJob = jobs.getActiveJob();
    if (failedJob && failedJob.ownerReq === req) {
      finishActiveJob(failedJob, 'failed', { message: err instanceof Error ? err.message : String(err) });
    }
    const message = err instanceof Error ? err.message : String(err);
    const entry = errorStore.record({
      severity: 'error',
      source: 'server:route',
      route: `${req.method} ${url.pathname}`,
      statusCode,
      code: err?.code,
      message,
      stack: err instanceof Error ? err.stack : undefined,
      worldSnapshot: buildWorldTelemetry(),
    });
    sendJson(res, statusCode, {
      error: message,
      plainEnglish: entry.plainEnglish,
      suggestion: entry.suggestion,
      errorId: entry.id,
      errorCounts: errorStore.counts(),
    });
  }
});

export function resetIngestSession() {
  stopIdleHeartbeatScheduler();
  jobs.reset();
  sleepCycleRunner.lmStatus = 'idle';
  sleepCycleRunner.lastStepSummary = { stepAction: 'idle', displayState: 'idle', displayReason: 'Idle', appliedCount: 0, stagedCount: 0 };
  sleepCycleRunner.caps = { ...SLEEP_CYCLE_DEFAULTS.defaultCaps };
  state = createCleanVaultSession();
  setLearningFrozen(false);
  semanticIndex.clear();
  lastSemanticIndexFp = '';
  cachedJournalCheck = { count: -1, headHash: '', valid: true };
  resetNuidAllocator();
  getSessionCore({ forceFullSync: true });
  chatSession.clearMemoryOnly();
}

export function mentionAliases() {
  const world = state.engine.store.getWorld('default');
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
  const world = state.engine.store.getWorld('default');
  return [...world.cards.values()].filter((card) => !card.deleted).map((card) => ({
    nuid: card.nuid,
    title: card.title,
    sig: card.sig,
    tags: card.tags,
    content: card.content,
    fields: card.fields,
  }));
}

export function askOfflineGrounded(message, { observer = 'creator:odin', role = 'creator' } = {}) {
  const world = state.engine.store.getWorld('default');
  reindexWorldSemantics();
  const semanticHits = semanticIndex.search(String(message ?? ''), 6);
  const focalNuid = semanticHits[0]?.nuid ?? getFocalNuid(world);
  const core = getSessionCore();
  let loreContext = '';
  if (focalNuid && world.cards.has(focalNuid)) {
    loreContext = core.assembleFractalHorizon(world, focalNuid, { observer, role }, { maxZoom: 1 }).text;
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
    .map((h) => collectCardBeliefSummary(world.cards.get(h.nuid)))
    .filter(Boolean);
  return { reply, semanticHits, focalNuid, beliefContext };
}

function getRawUnknownGapScan({ maxUnknowns = 50, includePromoted = false } = {}) {
  const world = state.engine.store.getWorld('default');
  return scanRawUnknownProseWords(
    getDefaultYggdrasilLexicon(),
    Array.from(world.cards.values()),
    { maxUnknowns, includePromoted },
  );
}

export {
  approveStagedWhisperById,
  currentDbUsage,
  ensureBeliefLedger,
  ensureFactBeliefStore,
  gatherInwardMentionsForTerm,
  getExtrapolationLedgerSnapshot,
  getHeartbeatSnapshot,
  getJobSnapshot,
  getRawUnknownGapScan,
  getSessionCore,
  getSessionEngine,
  requestStopActiveJob,
  resolveSingleWhisperWithLm,
  runIdleHeartbeatTick,
  runIngestion,
  runSingleSleepCycleStep,
  server,
  setLearningFrozen,
  startIdleHeartbeatScheduler,
  stopIdleHeartbeatScheduler,
  syncSessionCoreDeltas,
  validateWhisperWithProprioception,
};

if (process.env.ODIN_NO_LISTEN !== '1') {
  try {
    if (fs.existsSync(UPLOAD_TEMP_DIR)) {
      for (const fileName of fs.readdirSync(UPLOAD_TEMP_DIR)) {
        try {
          fs.unlinkSync(path.join(UPLOAD_TEMP_DIR, fileName));
        } catch {
          // ignore leftover lock
        }
      }
    }
  } catch {
    // ignore sweep failure
  }
  if (!process.env.NODE_TEST_CONTEXT) {
    process.on('unhandledRejection', (reason) => {
      const msg = reason instanceof Error ? reason.message : String(reason);
      errorStore.record({
        severity: 'error',
        source: 'process:unhandledRejection',
        route: 'process',
        statusCode: 500,
        message: msg,
        stack: reason instanceof Error ? reason.stack : undefined,
      });
    });
    process.on('uncaughtException', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      errorStore.record({
        severity: 'error',
        source: 'process:uncaughtException',
        route: 'process',
        statusCode: 500,
        message: msg,
        stack: err instanceof Error ? err.stack : undefined,
      });
    });
  }
  server.listen(PORT, HOST, () => {
    startIdleHeartbeatScheduler();
    console.log(`Odin Observatory running (100% local) at http://${HOST}:${PORT}/`);
  });
}
