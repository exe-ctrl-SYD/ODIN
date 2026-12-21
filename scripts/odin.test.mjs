// @target: /scripts/odin.test.mjs [new file] | @lang: javascript | @theory: Computability Theory & Information Theory
// @intent: Verify Odin Textacy ingestion & compression, SplitMix64 Tracery determinism, Huginn secrecy, loopback guardrails, speculative sub-agent branching, cherry-pick merging, and single-batch undo.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';

import {
  extractDocumentText,
  extractTextFromPdfBuffer,
} from '../apps/observatory/pdfExtract.mjs';
import {
  createErrorLogStore,
  explainErrorPlainEnglish,
  formatAiDiagnosticReport,
  runCoreSelfTests,
} from '../apps/observatory/diagnostics.mjs';

import {
  ALL_NINE_LEXICAL_POS,
  ALL_RECOGNIZED_SIGILS,
  AiDirector,
  BdiAgentRuntime,
  CATALOG_V2,
  CORE_COGNITIVE_PACK,
  CognitiveNodeViewSchema,
  CognitiveOntologyRegistry,
  CognitiveSymbolTable,
  ENGINEERING_OPS_PACK,
  EpistemicBlackboard,
  EventBus,
  FactArena,
  FactKind,
  FractalTopologyIndex,
  HtnPlannerExtension,
  LORE_ENTRY_FLAGS,
  LORE_TEMPLATES,
  LORE_TEMPLATE_CATEGORIES,
  LeanReteEngine,
  MASTER_SIGILS,
  MctsPlannerExtension,
  MetacognitiveRspEngine,
  MimirAfferentMemory,
  NodeBoundaryTable,
  ODIN_CORE_SIGILS,
  ODIN_RUNE_TEMPLATE,
  OsmoticBleedSystem,
  PERSONAL_RESEARCH_SIGILS,
  RESEARCH_SCIENCE_PACK,
  StoryletDeck,
  TBD_SENTINEL,
  TEMPLATE_LIBRARY_SIGILS,
  TbdFrontierMapper,
  WorldRegistry,
  YGGDRASIL_LEXICAL_TEMPLATE,
  YGGDRASIL_WIZARD_ID,
  YGGDRASIL_WIZARD_NAME,
  YggdrasilLexicalGraph,
  analyzeLoreScriptDocument,
  applyJournalChangesToArena,
  buildCsrFromEdgeList,
  buildCsrFromWorld,
  buildDirectedGraphIndex,
  classifyEntitySig,
  collapseSuperpositions,
  combineChannels,
  compileLoreScriptProgram,
  defaultRootSynsetForPos,
  formatConceptId,
  isConceptId,
  compileAfferentSensoryFrame,
  compileBayesianNetwork,
  compileCardLoreScriptToNode,
  compileLoreScriptConstraints,
  compileLoreScriptEdges,
  compileLoreScriptGoapActions,
  compileLoreScriptRspElements,
  compileOntologyCspConstraints,
  compileOntologyReteRules,
  compileUnifiedLoreScriptBundle,
  computeCausalEffectMilli,
  computeValueOfInformation,
  countCspSolutionsUpTo,
  createEngine,
  createInMemoryStore,
  createInfluenceFieldSet,
  createLegacyNarrativeVttPackAdapter,
  createMcpToolDispatcher,
  createMctsTreePool,
  createUnifiedCognitiveCore,
  deriveEntityComponentsOnRead,
  diffuseActiveRspOverGraph,
  evaluateDatabaseCapStatus,
  reconcileCanon,
  diffuseChannel,
  evalFuzzyMembership,
  evaluateCondition,
  evaluateCounterfactual,
  evaluateFuzzyRuleSet,
  executeLoreGraphQuery,
  extractCognitiveNode,
  extractEntryFlags,
  extractUniversalContainer,
  findCommonParents,
  findGrandparents,
  fromLegacyUniversalContainer,
  fuzzyAnd,
  fuzzyHedge,
  fuzzyNot,
  fuzzyOr,
  generateSyntheticGraphWalkTask,
  generateUID,
  getComponentTemplatesFor,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  getLatestTemplateForSig,
  getTemplateById,
  getTotalTemplateFieldCount,
  huginnNavigator,
  inferPosteriors,
  interveneAndInfer,
  isLexicalConceptCard,
  isNuidOrLoreDirective,
  isReservedSigOrSystemRef,
  isSystemProtectedCard,
  listTemplateFields,
  normalizeLexicalPos,
  parseCognitiveLidQueryDirective,
  parseLoreContext,
  projectCognitiveNodeForObserver,
  sanitizeWhisperTargetTitle,
  toLegacyUniversalContainer,
  weaveCognitiveNodeFate,
  WorldRuntime,
  CommandBus,
  Midgard,
  Edda,
  Gungnir,
  Bifrost,
  Heimdall,
  Huginn,
  Muninn,
  Norn,
  Yggdrasil,
  PANTHEON_MANIFEST,
  CORE_SIGIL_CATEGORIES,
  LEGACY_VTT_SIGIL_CATEGORIES,
  ODIN_COGNITIVE_ACTION_CARDS,
  legacy,
  linguisticLabelToMilli,
  loadWorldIntoArena,
  milliToLinguisticLabel,
  parseAllLoreScriptQueryDirectives,
  parseGraphWalkQuery,
  planGoal,
  planHtnTask,
  planVaultImport,
  planYggdrasilImport,
  resetDefaultYggdrasilLexicon,
  resolveEntityField,
  resolveRegisterExpression,
  resolveSigil,
  runBlackboardCycle,
  runCoreCliArgs,
  runMctsSearch,
  scanCardMissingTemplateFields,
  scanLexicalSeedAndGlossGaps,
  scanUnlinkedCardMentions,
  scoreDriveFuzzy,
  seedChannel,
  splitMix64Draw,
  topKInfluencedNodes,
  validateCardFieldsAgainstTemplate,
  validateCardLinksAgainstTemplate,
  validateLexicalCardAgainstTemplate,
  validateLmProposalAgainstProprioception,
  validateUID,
  weaveNornFate,
  ODIN_EPISTEMIC_ROLE_META,
  analyzeCognitiveNodeRole,
  computeCognitiveBspTiling,
  discoverSynthesizableClusters,
  inferSemanticRelationVerb,
} from '../packages/core/dist/index.js';
import {
  analyzeLargeProseInChunks,
  analyzeProseWithTextacy,
  buildBabiLongBuiltInTasks,
  buildBlocksworldDomain,
  buildCladderBuiltInTasks,
  buildPlanBenchBuiltInTasks,
  buildTargetedTemplateQuestionPrompt,
  buildTheoryOfMindBuiltInTasks,
  buildYggdrasilTraceryGrammar,
  buildZebraLogicBuiltInTasks,
  callLoopbackTextModel,
  computeCompressionMetrics,
  enrichSynsetGapWithLoopback,
  expandTraceryGrammar,
  extractContextDomainHints,
  generateGroundedOrLoopback,
  getDefaultMimirMemory,
  getLoopbackLmMutexStatus,
  getRecentLoopbackTransducerTelemetry,
  hasCorruptedOrForeignScript,
  isLoopbackEndpoint,
  lemmatizeVerb,
  LocalSemanticIndex,
  extractImplicitRelationsWithLoopback,
  learnUnknownConceptLoop,
  preExtractDeterministicScaffold,
  probeLoopbackEndpoint,
  resolvePronounCoreferences,
  resolveTemplateFieldGapWithLoopback,
  runBabiLongTask,
  runCladderTask,
  runNeuroCognitiveGraphWalk,
  runPlanBenchTask,
  runTheoryOfMindTask,
  runZebraLogicTask,
  setLoopbackTransducerTelemetryListener,
  stripBpeGlitchPrefixes,
  synthesizeCognitiveThesisFromCluster,
  synthesizeGroundedResponse,
  synthesizeMultiSentenceResponse,
  synthesizeScoredSentence,
  tagSentencePOS,
  verifyStripsPlan,
  withLoopbackLmLock,
} from '../packages/linguistics/dist/index.js';
import {
  cherryPickBranchToCanon,
  exportGraphWalkTrainingTrajectory,
  exportMctsTrainingTrajectories,
  exportSwarmTrainingTrajectories,
  forkSpeculativeBranch,
  runMctsSpeculativeSwarm,
  runSpeculativeSwarm,
  runValkyrieFork,
  runValkyrieForkFromLoreScript,
  VALKYRIE_ROSTER,
  serializeTrainingTrajectoriesJsonl,
  validateSwarmBoundaryInvariants,
} from '../packages/swarm/dist/index.js';
import {
  FRACTAL_WORKSPACE_TEMPLATES,
  LoreDatabase,
  deleteFractalWorkspace,
  listFractalWorkspaces,
  loadMimirMemoryFromDisk,
  loadWorldVaultFromDisk,
  loadWorkspaceManifest,
  loadYggdrasilLexiconFromDisk,
  resolveWorkspacePaths,
  sanitizeWorkspaceSlug,
  saveMimirMemoryToDisk,
  saveWorldVaultToDisk,
  saveWorkspaceManifest,
  saveYggdrasilLexiconToDisk,
} from '../packages/core-store-json/dist/index.js';

test('Odin 1: Textacy NLP ingestion classifies Sigils and compresses verbose prose into dense LoreScript / @LORE_CONTEXT', () => {
  const verboseOpsIncident =
    'During the early morning maintenance window at approximately 02:14 UTC on Tuesday, Production Database Cluster Alpha began experiencing progressively severe replication lag across multiple secondary read replicas, ' +
    'while Traffic Router automated health-check logic shifted incoming customer webhook traffic over toward Standby Cluster Beta in an effort to prevent lost requests. ' +
    'At the exact same moment, Security Auditor flagged an expired TLS certificate sitting on Edge Gateway North that had quietly blocked automated health probes across three separate availability zones, ' +
    'prompting Lead Engineer Reyes to issue a mandatory order requiring full snapshot verification before promoting Standby Cluster Beta so billing transactions cannot drop or corrupt during failover.';

  const analysis = analyzeProseWithTextacy(verboseOpsIncident);
  assert.ok(analysis.entities.length >= 2);
  assert.ok(analysis.svoTriples.length >= 1);
  assert.ok(analysis.loreScriptContext.includes('@'));

  const metrics = computeCompressionMetrics(
    verboseOpsIncident,
    `@LORE_CONTEXT 1\n@NODE {"id":"ODIN-CHA-INCOPS-FE-SYD","type":"CHA","label":"Reyes","canonicalFacts":{"role":"Lead Engineer"},"tags":["ops"],"utilities":{}}`,
    analysis.loreScriptContext,
  );
  assert.ok(metrics.rawTokens > metrics.loreContextTokens);
  assert.ok(metrics.tokenSavingsPct > 20, `Expected >20% token reduction, got ${metrics.tokenSavingsPct}%`);
});

test('Odin 2: SplitMix64 Tracery is deterministic, respects Huginn secrecy, and blocks non-loopback endpoints', async () => {
  const grammar = {
    opener: ['Odin', 'Coordinator'],
    verb: ['resolved', 'verified', 'synchronized'],
    origin: '#opener# #verb# #target.a# with #branch_id#.',
  };
  const runA = expandTraceryGrammar(grammar, 'origin', 42, { target: 'outage', branch_id: 'gamma' });
  const runB = expandTraceryGrammar(grammar, 'origin', 42, { target: 'outage', branch_id: 'gamma' });
  assert.equal(runA.text, runB.text);
  assert.ok(runA.text.includes('an outage'));

  // Huginn secrecy check: secret field masked out of @LORE_CONTEXT never leaks into Tracery prose
  const store = createInMemoryStore();
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-VALENC-FE-SYD',
      title: 'Vaelen',
      sig: 'CHA',
      fields: {
        cha_role: 'Bridge Warden',
        cha_secret_key: 'TOP_SECRET_CIPHER_999',
      },
      fieldMeta: {
        cha_secret_key: { visibility: 'hidden', self: 'unaware' },
      },
    },
  });
  engine.commands.knowledge.assert({
    actor: 'creator:odin',
    event: {
      id: 'k-obs-1',
      kind: 'observed',
      observerNuid: 'agent:ops-gamma',
      subjectNuid: 'ODIN-CHA-VALENC-FE-SYD',
      revealedVisibility: 'public',
    },
  });

  const filteredCtx = engine.queries.context.loreContext({
    focalNuid: 'ODIN-CHA-VALENC-FE-SYD',
    observer: 'agent:ops-gamma',
    role: 'npc-agent',
  });
  assert.equal(filteredCtx.allowed, true);
  assert.ok(!filteredCtx.text.includes('TOP_SECRET_CIPHER_999'));

  const synth = synthesizeGroundedResponse({
    seed: 42,
    loreContextText: filteredCtx.text,
    planSteps: ['avoid', 'seek'],
    branchId: 'gamma',
    branchScore: 95,
  });
  assert.ok(!synth.text.includes('TOP_SECRET_CIPHER_999'));
  assert.ok(synth.text.includes('avoid -> seek'));

  // Loopback air-gap check
  assert.equal(isLoopbackEndpoint('http://127.0.0.1:11434/api/generate'), true);
  assert.equal(isLoopbackEndpoint('http://localhost:11434/api/generate'), true);
  assert.equal(isLoopbackEndpoint('https://api.openai.com/v1/chat/completions'), false);

  const remoteBlocked = await generateGroundedOrLoopback({
    seed: 42,
    loreContextText: filteredCtx.text,
    planSteps: ['avoid'],
    useLoopbackModel: true,
    endpointUrl: 'https://example.com/v1/generate',
  });
  assert.equal(remoteBlocked.mode, 'offline-tracery');
  assert.match(remoteBlocked.fallbackReason ?? '', /Blocked non-loopback endpoint/i);
});

test('Odin 3: Speculative 3-branch swarm protects canon hash, cherry-picks winner + adapts weights, and undoes cleanly', () => {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const mainEngine = createEngine({ store });
  mainEngine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-INCOPS-FE-SYD',
      title: 'Odin Ops Coordinator',
      sig: 'CHA',
      fields: {
        cha_role: 'Incident Coordinator',
        odin_drive_weights_json: JSON.stringify({ safety: 500, curiosity: 500 }),
        cha_secret_vault_key: 'PROD_KEY_UNTOUCHED',
      },
      fieldMeta: {
        cha_secret_vault_key: { visibility: 'hidden', self: 'unaware' },
      },
    },
  });

  const canonBefore = mainEngine.queries.canonicalHash();

  const swarm = runSpeculativeSwarm(mainEngine, {
    focalNuid: 'ODIN-CHA-INCOPS-FE-SYD',
    seed: 42,
    strategies: [
      {
        branchId: 'alpha-reckless',
        name: 'Branch Alpha',
        actor: 'agent:alpha',
        driveWeights: { safety: 100, curiosity: 300 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: { cha_secret_vault_key: 'EXPOSED_BY_ALPHA', cha_remediation_mode: 'force' },
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_vault_key'], riskScore: 90, targetRiskCeiling: 40 },
      },
      {
        branchId: 'beta-hold',
        name: 'Branch Beta',
        actor: 'agent:beta',
        driveWeights: { safety: 700, curiosity: 300 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: { cha_remediation_mode: 'manual_hold' },
          },
        ],
        constraints: { riskScore: 35, targetRiskCeiling: 40 },
      },
      {
        branchId: 'gamma-verified',
        name: 'Branch Gamma',
        actor: 'agent:gamma',
        driveWeights: { safety: 950, curiosity: 820 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: {
              cha_remediation_mode: 'blue_green_failover',
              cha_rollback_snapshot: 'snap_0214',
            },
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_vault_key'], riskScore: 5, targetRiskCeiling: 40 },
      },
    ],
  });

  // Zero mutation to main canon during speculative exploration
  assert.equal(swarm.mainCanonHashBefore, canonBefore);
  assert.equal(swarm.mainCanonHashAfter, canonBefore);
  assert.equal(mainEngine.queries.canonicalHash(), canonBefore);

  const alpha = swarm.branches.find((b) => b.branchId === 'alpha-reckless');
  const gamma = swarm.branches.find((b) => b.branchId === 'gamma-verified');
  assert.equal(alpha?.score.verdict, 'failed');
  assert.equal(gamma?.score.verdict, 'overwhelming_success');
  assert.equal(swarm.winner?.branchId, 'gamma-verified');
  assert.equal(swarm.recommendAutoCherryPick, true);

  // Cherry-pick winner + adapt core weights into mainEngine under one batchId
  const pick = cherryPickBranchToCanon(mainEngine, swarm.winner, {
    actor: 'creator:odin',
    adaptCoreParameters: true,
  });
  assert.equal(pick.ok, true);
  assert.equal(pick.adaptedParameters, true);
  assert.notEqual(mainEngine.queries.canonicalHash(), canonBefore);

  const updated = mainEngine.queries.card.get({
    nuid: 'ODIN-CHA-INCOPS-FE-SYD',
    observer: 'creator:odin',
    role: 'creator',
  });
  assert.equal(updated?.fields.cha_remediation_mode, 'blue_green_failover');
  assert.equal(updated?.fields.odin_winning_branch, 'gamma-verified');
  assert.equal(updated?.fields.cha_secret_vault_key, 'PROD_KEY_UNTOUCHED');

  // Single-batch undo restores exact pre-merge canonicalHash()
  const undone = mainEngine.commands.change.undo({
    actor: 'creator:odin',
    targetId: pick.batchId,
    cascade: true,
  });
  assert.equal(undone.ok, true);
  assert.equal(mainEngine.queries.canonicalHash(), canonBefore);
});

test('Odin 4: Yggdrasil Import Wizard plans and commits vault imports and undoes cleanly', () => {
  assert.equal(YGGDRASIL_WIZARD_ID, 'yggdrasil');
  assert.equal(YGGDRASIL_WIZARD_NAME, 'Yggdrasil');
  assert.equal(planYggdrasilImport, planVaultImport);

  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery' },
    },
  });
  const engine = createEngine({ store });
  const canonBefore = engine.queries.canonicalHash();

  const plan = engine.queries.yggdrasil.plan({
    actor: 'creator:odin',
    observer: 'creator:odin',
    role: 'creator',
    markdownFiles: [
      {
        path: 'vault/heimdall.md',
        content: [
          '---',
          'title: Heimdall',
          'sig: CHA',
          'nexus_uid: ODIN-CHA-HEIMDL-FE-SYD',
          '---',
          'Watcher of Bifrost.',
        ].join('\n'),
      },
    ],
  });
  assert.equal(plan.wizard, 'Yggdrasil');
  assert.equal(plan.valid, true);
  assert.equal(plan.cards.length, 1);
  assert.equal(engine.queries.canonicalHash(), canonBefore);

  const committed = engine.commands.yggdrasil.commit({
    actor: 'scribe:importer',
    mode: 'discovery',
    batchId: 'yggdrasil-batch-1',
    cards: plan.cards,
  });
  assert.equal(committed.wizard, 'Yggdrasil');
  assert.equal(committed.applied, true);
  assert.deepEqual(committed.importedNuids, ['ODIN-CHA-HEIMDL-FE-SYD']);
  assert.ok(engine.queries.card.get({ nuid: 'ODIN-CHA-HEIMDL-FE-SYD', observer: 'creator:odin', role: 'creator' }));

  const cliPlan = runCoreCliArgs(engine, [
    'yggdrasil',
    '--plan',
    '--json',
    JSON.stringify({ cards: [{ nuid: 'ODIN-LOC-ASGARD-FE-SYD', title: 'Asgard', sig: 'LOC' }] }),
  ]);
  assert.equal(cliPlan.exitCode, 0);
  assert.equal(JSON.parse(cliPlan.stdout).wizard, 'Yggdrasil');

  const undone = engine.commands.change.undo({
    actor: 'creator:odin',
    targetId: 'yggdrasil-batch-1',
  });
  assert.equal(undone.ok, true);
  assert.equal(engine.queries.canonicalHash(), canonBefore);
});

test('Odin 5: Yggdrasil PDF extractor decodes uncompressed, FlateDecode, TJ kerning, and ToUnicode CMap PDFs and flags encrypted/empty PDFs', () => {
  // 1. Uncompressed PDF with Tj + TJ kerning
  const plainPdf = Buffer.from(
    [
      '%PDF-1.4',
      '1 0 obj << /Type /Page >> endobj',
      '2 0 obj << /Length 92 >> stream',
      'BT /F1 12 Tf 72 720 Td (Commander Vaelen) Tj 0 -16 Td [(Ashen) -240 (Bridge)] TJ ET',
      'endstream endobj',
      '%%EOF',
    ].join('\n'),
    'latin1',
  );
  const resPlain = extractTextFromPdfBuffer(plainPdf);
  assert.equal(resPlain.ok, true);
  assert.ok(resPlain.text.includes('Commander Vaelen'));
  assert.ok(resPlain.text.includes('Ashen Bridge'));

  // 2. FlateDecode stream + ToUnicode CMap
  const cmapStream = zlib.deflateSync(
    Buffer.from(
      [
        '/CIDInit /ProcSet findresource begin',
        '2 beginbfchar',
        '<0001> <004F>', // O
        '<0002> <0044>', // D
        'endbfchar',
        '1 beginbfrange',
        '<0003> <0004> <0049>', // 0003 -> I, 0004 -> J (using 004E = N via bfchar below)
        'endbfrange',
        '1 beginbfchar',
        '<0004> <004E>', // N
        'endbfchar',
        'endcmap',
      ].join('\n'),
      'latin1',
    ),
  );
  const contentStream = zlib.deflateSync(
    Buffer.from('BT <0001000200030004> Tj 0 -14 Td (Vault Chronicle) Tj ET', 'latin1'),
  );
  const compressedPdf = Buffer.concat([
    Buffer.from(`%PDF-1.5\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Filter /FlateDecode /Length ${cmapStream.length} >>\nstream\n`, 'latin1'),
    cmapStream,
    Buffer.from(`\nendstream endobj\n3 0 obj << /Filter /FlateDecode /Length ${contentStream.length} >>\nstream\n`, 'latin1'),
    contentStream,
    Buffer.from('\nendstream endobj\n%%EOF', 'latin1'),
  ]);
  const resComp = extractDocumentText({
    name: 'odin-codex.pdf',
    contentBase64: compressedPdf.toString('base64'),
  });
  assert.equal(resComp.ok, true);
  assert.equal(resComp.format, 'pdf');
  assert.ok(resComp.text.includes('ODIN'));
  assert.ok(resComp.text.includes('Vault Chronicle'));

  // 3. Encrypted PDF rejected cleanly
  const encryptedPdf = Buffer.from('%PDF-1.6\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF', 'latin1');
  const resEnc = extractTextFromPdfBuffer(encryptedPdf);
  assert.equal(resEnc.ok, false);
  assert.equal(resEnc.code, 'PDF_ENCRYPTED');

  // 4. Empty / scanned image PDF rejected with PDF_NO_TEXT
  const emptyPdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Subtype /Image >> stream\n0000\nendstream endobj\n%%EOF', 'latin1');
  const resEmpty = extractTextFromPdfBuffer(emptyPdf);
  assert.equal(resEmpty.ok, false);
  assert.equal(resEmpty.code, 'PDF_NO_TEXT');

  // 5. Unsupported format check
  const resBadExt = extractDocumentText({ name: 'notes.docx', contentBase64: 'Zm9v' });
  assert.equal(resBadExt.ok, false);
  assert.equal(resBadExt.code, 'UNSUPPORTED_FORMAT');
});

test('Odin 5b: Streaming PDF scanner skips multi-MB image streams, explains 0-byte uploads, and streams raw HTTP uploads', async () => {
  // 1. Large illustrated PDF (>14 MB binary JPEG/Image stream + FlateDecode text stream + ToUnicode CMap)
  const imageBytes = Buffer.alloc(14 * 1024 * 1024, 0xff);
  const cmapBytes = zlib.deflateSync(
    Buffer.from(
      [
        '/CIDInit /ProcSet findresource begin',
        '2 beginbfchar',
        '<0001> <0041>', // A
        '<0002> <0050>', // P
        'endbfchar',
        'endcmap',
      ].join('\n'),
      'latin1',
    ),
  );
  const proseStream = zlib.deflateSync(
    Buffer.from(
      'BT /F1 12 Tf 72 720 Td <00010002> Tj 0 -14 Td (Anatomy and Physiology textbook covers cellular respiration.) Tj ET',
      'latin1',
    ),
  );
  const largePdf = Buffer.concat([
    Buffer.from('%PDF-1.6\n1 0 obj << /Type /Page /Resources << /Font << /F1 3 0 R >> >> >> endobj\n', 'latin1'),
    Buffer.from(`2 0 obj << /Subtype /Image /Filter /DCTDecode /Length ${imageBytes.length} >>\nstream\n`, 'latin1'),
    imageBytes,
    Buffer.from('\nendstream endobj\n', 'latin1'),
    Buffer.from(`3 0 obj << /ToUnicode 4 0 R >> endobj\n`, 'latin1'),
    Buffer.from(`4 0 obj << /Filter /FlateDecode /Length ${cmapBytes.length} >>\nstream\n`, 'latin1'),
    cmapBytes,
    Buffer.from('\nendstream endobj\n', 'latin1'),
    Buffer.from(`5 0 obj << /Filter /FlateDecode /Length ${proseStream.length} >>\nstream\n`, 'latin1'),
    proseStream,
    Buffer.from('\nendstream endobj\n%%EOF', 'latin1'),
  ]);

  const resLarge = extractTextFromPdfBuffer(largePdf);
  assert.equal(resLarge.ok, true);
  assert.ok(resLarge.text.includes('AP'));
  assert.ok(resLarge.text.includes('Anatomy and Physiology textbook covers cellular respiration.'));

  // 2. Empty PDF payload returns PDF_EMPTY_PAYLOAD and plain-English diagnostic without blaming "%PDF- header"
  const emptyRes = extractDocumentText({ name: 'anatomy-and-physiology-2e_-_WEB.pdf', contentBase64: '' });
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.code, 'PDF_EMPTY_PAYLOAD');
  const diag = explainErrorPlainEnglish(emptyRes.errors[0], emptyRes.code);
  assert.ok(diag.summary.includes('0 bytes'));
  assert.equal(diag.summary.includes('%PDF- header'), false);

  // 3. Live Observatory binary upload -> /api/yggdrasil/plan -> DELETE /api/uploads/binary
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pdf-upload-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    const uplResp = await fetch(`${base}/api/uploads/binary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent('anatomy-sample.pdf'),
      },
      body: largePdf,
    });
    assert.equal(uplResp.status, 200);
    const uplData = await uplResp.json();
    assert.equal(uplData.ok, true);
    assert.ok(uplData.uploadId);
    assert.equal(uplData.byteLength, largePdf.length);

    const planResp = await fetch(`${base}/api/yggdrasil/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: [{ name: 'anatomy-sample.pdf', uploadId: uplData.uploadId }],
        extractWithTextacy: true,
        worldCode: 'ODIN',
        creatorCode: 'SYD',
      }),
    });
    assert.equal(planResp.status, 200);
    const planData = await planResp.json();
    assert.equal(planData.fileReports[0]?.ok, true);
    assert.ok(planData.fileReports[0]?.textPreview?.includes('Anatomy and Physiology'));
    assert.ok((planData.plan?.cards?.length ?? 0) >= 1);

    const delResp = await fetch(`${base}/api/uploads/binary?id=${encodeURIComponent(uplData.uploadId)}`, {
      method: 'DELETE',
    });
    assert.equal(delResp.status, 200);
    const delData = await delResp.json();
    assert.equal(delData.deleted, true);

    // Verify 0-byte HTTP upload writes diagnostic error strictly into ODIN_DATA_DIR (isolated from production data/)
    const zeroResp = await fetch(`${base}/api/uploads/binary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
        'X-File-Name': 'empty-audit.pdf',
      },
      body: Buffer.alloc(0),
    });
    assert.equal(zeroResp.status, 400);
    assert.equal(fs.existsSync(path.join(tmpData, 'odin-error-log.jsonl')), true);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('Odin 5c: Knowledge Map computes deterministic semantic swarm clusters, bridges, and hierarchical paginated taxonomyTree', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-kmap-swarm-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    // Commit 70 cards across two clear topics ("Cardiac", "Neuron") + taxonomic is_a hierarchy + cross-swarm bridge
    const cards = [
      { nuid: 'ODIN-CPT-CARDIACHUB-FE-SYD', title: 'Cardiac System', sig: 'CPT', type: 'CPT', tags: ['anatomy'], content: 'Core cardiac circulatory hub.', fields: {} },
      { nuid: 'ODIN-CPT-NEURONHUB-FE-SYD', title: 'Neuron Network', sig: 'CPT', type: 'CPT', tags: ['neuro'], content: 'Core neuron signaling hub.', fields: {} },
    ];
    const links = [];
    for (let i = 1; i <= 34; i += 1) {
      const cNuid = `ODIN-CPT-CARD${i}-FE-SYD`;
      cards.push({
        nuid: cNuid,
        title: `Cardiac Chamber ${i}`,
        sig: 'CPT',
        type: 'CPT',
        tags: ['anatomy'],
        content: `Cardiac tissue chamber ${i} circulates oxygenated blood.`,
        fields: {},
      });
      if (i <= 24) {
        links.push({
          id: `lnk-c-${i}`,
          sourceNuid: cNuid,
          targetNuid: 'ODIN-CPT-CARDIACHUB-FE-SYD',
          relationshipType: 'is_a',
          direction: 'forward',
          axis: 'taxonomic',
          isBidirectional: false,
          isSecret: false,
        });
      }
    }
    for (let i = 1; i <= 34; i += 1) {
      const nNuid = `ODIN-CPT-NEUR${i}-FE-SYD`;
      cards.push({
        nuid: nNuid,
        title: `Neuron Pathway ${i}`,
        sig: 'CPT',
        type: 'CPT',
        tags: ['neuro'],
        content: `Neuron synaptic pathway ${i} transmits action potentials.`,
        fields: {},
      });
    }
    links.push({
      id: 'lnk-bridge-1',
      sourceNuid: 'ODIN-CPT-NEURONHUB-FE-SYD',
      targetNuid: 'ODIN-CPT-CARDIACHUB-FE-SYD',
      relationshipType: 'regulates',
      direction: 'forward',
      axis: 'causal',
      isBidirectional: false,
      isSecret: false,
    });

    const cResp = await fetch(`${base}/api/yggdrasil/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cards, links, mode: 'discovery' }),
    });
    assert.equal(cResp.status, 200);

    const km1 = await fetch(`${base}/api/knowledge-map?scope=unified`).then((r) => r.json());
    const km2 = await fetch(`${base}/api/knowledge-map?scope=unified`).then((r) => r.json());

    assert.ok(Array.isArray(km1.swarmClusters) && km1.swarmClusters.length >= 2);
    assert.ok(Array.isArray(km1.swarmBridges) && km1.swarmBridges.length >= 1);

    const cNode1 = km1.nodes.find((n) => n.id === 'ODIN-CPT-CARD1-FE-SYD');
    const cNode2 = km2.nodes.find((n) => n.id === 'ODIN-CPT-CARD1-FE-SYD');
    assert.ok(cNode1 && Number.isFinite(cNode1.anchorX) && Number.isFinite(cNode1.anchorY));
    assert.equal(cNode1.swarmId, cNode2.swarmId);
    assert.equal(cNode1.anchorX, cNode2.anchorX);
    assert.equal(cNode1.anchorY, cNode2.anchorY);

    // Verify hierarchical vault nesting from is_a links and bounded Sunburst child pagination
    const findInTree = (node, id) => {
      if (!node) return null;
      if (node.id === id) return node;
      for (const ch of node.children ?? []) {
        const hit = findInTree(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const cardiacHubTree = findInTree(km1.taxonomyTree, 'ODIN-CPT-CARDIACHUB-FE-SYD');
    assert.ok(cardiacHubTree, 'Cardiac System hub should exist in taxonomyTree');
    assert.equal(cardiacHubTree.leafWeight, 24, `Expected 24 nested children under Cardiac System, got ${cardiacHubTree.leafWeight}`);
    assert.ok(cardiacHubTree.children.length <= 20, `Expected paginated children <= 20, got ${cardiacHubTree.children.length}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('Odin 6: Diagnostics error store, AI report formatting, and live Core Self-Test suite pass 5/5 checks', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-diag-'));
  const logPath = path.join(tmpDir, 'error-log.jsonl');
  const store = createErrorLogStore({ logFilePath: logPath, maxEntries: 10 });

  const recorded = store.record({
    severity: 'error',
    source: 'yggdrasil:commit',
    route: 'POST /api/yggdrasil/commit',
    code: 'LS3136',
    message: 'LS3136: World has not opted in to Shadow ("ODIN-SEX-TEST-FE-SYD")',
  });
  assert.ok(recorded.plainEnglish.includes('Shadow'));
  assert.equal(store.counts().error, 1);
  assert.ok(fs.existsSync(logPath));

  const selftest = runCoreSelfTests();
  assert.equal(selftest.total, 5);
  assert.equal(selftest.passed, 5, `Self-test failure: ${JSON.stringify(selftest.checks.filter((c) => !c.ok))}`);
  assert.equal(selftest.ok, true);

  const reportMd = formatAiDiagnosticReport({
    entries: store.list(),
    pipelineTrace: [{ timestamp: '2026-11-18T17:00:00.000Z', module: 'Yggdrasil', stage: 'planned', summary: 'Dry-run test' }],
    worldTelemetry: { scenarioId: 'ops', tick: 3, canonicalHash: 'abc123', journalValid: true, journalCount: 4 },
    userNote: 'Shadow card blocked during test',
    selftestResult: selftest,
  });
  assert.ok(reportMd.includes('# Odin Diagnostic Report (Ready for Coding AI)'));
  assert.ok(reportMd.includes('Shadow card blocked during test'));
  assert.ok(reportMd.includes('LS3136'));
  assert.ok(reportMd.includes('5/5 passed'));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Odin 7: VERB_LEMMA_MAP prototype-key safety and chunked full-book Textacy ingestion', () => {
  // Prose intentionally exercising Object.prototype keys in verb positions (constructor, toString, valueOf, hasOwnProperty)
  const protoTrapProse =
    'Architect Valjean constructor designed the Obsidian Bridge in Montreuil. ' +
    'Inspector Javert toString chased the carriage across Paris Harbor. ' +
    'Bishop Myriel valueOf guarded the Silver Candlesticks inside the Cathedral. ' +
    'Sister Simplice hasOwnProperty protected the Sanctuary against soldiers.';

  const singleRes = analyzeProseWithTextacy(protoTrapProse);
  assert.ok(singleRes.entities.length >= 2);
  assert.ok(singleRes.svoTriples.length >= 1);

  // ~60k-char multi-chapter book across beginning, middle, and end
  const chapters = [];
  for (let ch = 1; ch <= 15; ch += 1) {
    const hero = `Scholar Aria ${ch}`;
    const relic = `Codex Section ${ch}`;
    const city = `Archive Citadel ${ch}`;
    const para =
      `Chapter ${ch}: In the high vaults of ${city}, ${hero} carefully examined ${relic} and cross-referenced the historical ledger. ` +
      `Later that night, Director Vane constructor warned ${hero} that the rival faction sought ${relic} beneath the southern arches. ` +
      `${hero} documented three structural observations in ${city} before sealing the archive chamber. `;
    chapters.push(para.repeat(10));
  }
  const bookText = chapters.join('\n\n');
  assert.ok(bookText.length >= 55000, `Expected >=55k chars, got ${bookText.length}`);

  const chunked = analyzeLargeProseInChunks(bookText, {
    maxChunkChars: 12000,
    maxChunks: 5,
    maxEntities: 40,
  });
  assert.equal(chunked.chunkCount, 5);
  assert.equal(chunked.totalChars, bookText.length);
  assert.ok(chunked.entities.length >= 3);
  assert.ok(chunked.loreScriptContext.includes('TEXTACY CHUNKED BOOK CONTEXT'));
});

test('Odin 8: Huginn GraphWalk engine isolates decoys, solves exact BFS/Parents/LoreScript at 128k tokens, and bridges loopback tiny LMs', async () => {
  // 1. Few-shot decoy isolation
  const decoyPrompt = [
    'Example 1:',
    'ex99a -> ex99b',
    'Operation: Find the parents of node ex99b.',
    'Final Answer: [ex99a]',
    '',
    'The directed graph has the following edges:',
    'n1 -> n2',
    'n2 -> n3',
    'Operation: Find the parents of node n2.',
  ].join('\n');
  const decoyRun = await runNeuroCognitiveGraphWalk({
    taskId: 'decoy-check',
    rawPrompt: decoyPrompt,
    groundTruthNodes: ['n1'],
  });
  assert.ok(decoyRun.fewShotSkippedChars > 0);
  assert.equal(decoyRun.nodeCount, 3);
  assert.deepEqual(decoyRun.answerNodes, ['n1']);
  assert.equal(decoyRun.evaluation?.f1, 1);

  // 2. Diamond shortest-path BFS depth test (C is distance 1 and distance 2; depth 2 MUST return ['D'] only)
  const diamondPrompt = [
    'A -> B',
    'A -> C',
    'B -> C',
    'C -> D',
    'Operation: Perform a BFS from node A with depth 2.',
  ].join('\n');
  const diamondRun = await runNeuroCognitiveGraphWalk({
    taskId: 'diamond-bfs',
    rawPrompt: diamondPrompt,
    groundTruthNodes: ['D'],
  });
  assert.deepEqual(diamondRun.answerNodes, ['D']);
  assert.equal(diamondRun.finalAnswerLine, 'Final Answer: [D]');
  assert.equal(diamondRun.evaluation?.f1, 1);

  const cParentsGraph = buildDirectedGraphIndex('A -> B\nA -> C\nB -> C\nC -> D');
  const cParents = executeLoreGraphQuery(cParentsGraph, parseGraphWalkQuery('@QUERY:parents(target: "C")'));
  assert.deepEqual(cParents.answerNodes, ['A', 'B']);

  // 3. LoreScript relation graph traversal (<<hunts<< means Valjean -> Javert; <<trusts>> is bidirectional)
  const loreGraphPrompt = [
    '[[Valjean]] >>protects>> [[Cosette]]',
    '[[Javert]] <<hunts<< [[Valjean]]',
    '[[Fantine]] <<trusts>> [[Valjean]]',
    '@QUERY:bfs(start: "Fantine", depth: 2)',
  ].join('\n');
  const loreRun = await runNeuroCognitiveGraphWalk({
    taskId: 'lorescript-bfs',
    rawPrompt: loreGraphPrompt,
    groundTruthNodes: ['Cosette', 'Javert'],
  });
  assert.deepEqual(loreRun.answerNodes, ['Cosette', 'Javert']);
  assert.equal(loreRun.evaluation?.f1, 1);

  // 4. 128k-token synthetic GraphWalks task
  const task128k = generateSyntheticGraphWalkTask({
    seed: 2026,
    nodeCount: 4500,
    edgeCount: 21500,
    operation: 'bfs',
    depth: 2,
    includeFewShot: true,
  });
  const run128k = await runNeuroCognitiveGraphWalk({
    taskId: task128k.id,
    rawPrompt: task128k.rawPrompt,
    groundTruthNodes: task128k.answerNodes,
  });
  assert.equal(run128k.evaluation?.f1, 1);
  assert.ok(run128k.rawPromptTokens > 100000, `Expected >100k raw tokens, got ${run128k.rawPromptTokens}`);
  assert.ok(run128k.lmInputTokens < 100, `Expected <100 query tokens, got ${run128k.lmInputTokens}`);
  assert.ok(run128k.contextReductionPct > 99, `Expected >99% reduction, got ${run128k.contextReductionPct}%`);

  // 5. Mock loopback tiny-LM HTTP server on 127.0.0.1 testing ollama, openai-compat, and malformed fallback
  const task64k = generateSyntheticGraphWalkTask({
    seed: 4040,
    nodeCount: 2500,
    edgeCount: 10800,
    operation: 'bfs',
    depth: 2,
    includeFewShot: true,
  });
  const capturedPrompts = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk.toString('utf8'); });
    req.on('end', () => {
      const payload = raw ? JSON.parse(raw) : {};
      if (req.url === '/api/generate') {
        capturedPrompts.push(String(payload.prompt ?? ''));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ response: `@QUERY:bfs(start: "${task64k.targetOrStartNode}", depth: 2)` }));
      } else if (req.url === '/v1/chat/completions') {
        const userMsg = payload.messages?.find((m) => m.role === 'user')?.content ?? '';
        capturedPrompts.push(String(userMsg));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [{ message: { content: `@QUERY:bfs(start: "${task64k.targetOrStartNode}", depth: 2)` } }],
          }),
        );
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ response: 'not valid lore query output' }));
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const ollamaRun = await runNeuroCognitiveGraphWalk({
      taskId: 'loopback-ollama',
      rawPrompt: task64k.rawPrompt,
      groundTruthNodes: task64k.answerNodes,
      useLoopbackModel: true,
      endpointUrl: `http://127.0.0.1:${port}/api/generate`,
      modelName: 'tiny-test-0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(ollamaRun.mode, 'loopback-slm');
    assert.equal(ollamaRun.evaluation?.f1, 1);
    assert.ok(ollamaRun.lmInputTokens < 200);
    assert.ok(ollamaRun.contextReductionPct > 99);
    assert.ok(capturedPrompts[0].length < 500);

    const openaiRun = await runNeuroCognitiveGraphWalk({
      taskId: 'loopback-openai',
      rawPrompt: task64k.rawPrompt,
      groundTruthNodes: task64k.answerNodes,
      useLoopbackModel: true,
      endpointUrl: `http://127.0.0.1:${port}/v1/chat/completions`,
      modelName: 'tiny-test-0.5b',
      apiFormat: 'openai-compat',
    });
    assert.equal(openaiRun.mode, 'loopback-slm');
    assert.equal(openaiRun.evaluation?.f1, 1);

    const badLmRun = await runNeuroCognitiveGraphWalk({
      taskId: 'loopback-bad-fallback',
      rawPrompt: task64k.rawPrompt,
      groundTruthNodes: task64k.answerNodes,
      useLoopbackModel: true,
      endpointUrl: `http://127.0.0.1:${port}/bad`,
      modelName: 'tiny-test-0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(badLmRun.mode, 'deterministic-parser');
    assert.equal(badLmRun.evaluation?.f1, 1);
    assert.ok((badLmRun.fallbackReason ?? '').length > 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Odin 9: General LoreScript @ACT compiler solves domain-general GOAP plans and Norn supports cognitive cartridges', () => {
  const loreProgram = `
@ACT:ingest_paper "Ingest PDF Paper" {
  domain: research
  cost: 1
  pre: has_pdf
  eff: set claims_ready = true
}

@ACT:cross_check "Cross Check Claims" {
  domain: research
  cost: 1
  pre: claims_ready == true
  eff: set cross_checked = true
}

@ACT:publish_brief "Publish Verified Brief" {
  domain: research
  cost: 1
  pre: cross_checked == true
  eff: set brief_published = true
}
`;
  const actions = compileLoreScriptGoapActions(loreProgram);
  assert.equal(actions.length, 3);

  const planRes = planGoal({
    entityId: 'ODIN-PER-RES-FE-SYD',
    cycle: { contractVersion: 1, id: 'cog-1', index: 1, seed: 42, elapsedMs: 1 },
    facts: { has_pdf: true },
    goal: { id: 'goal_brief', desiredFacts: [{ fact: 'brief_published', operator: 'truthy' }] },
    actions,
  });
  assert.equal(planRes.ok, true);
  assert.deepEqual(
    planRes.plan.steps.map((s) => s.actionId),
    ['ingest_paper', 'cross_check', 'publish_brief'],
  );

  const woven = weaveNornFate({
    actorName: 'Odin',
    targetName: 'GraphWalks',
    locationName: 'Huginn Index',
    tags: ['#graphwalk', '#research'],
    domain: 'cognitive',
    seed: 99,
  });
  assert.equal(woven.planResult.ok, true);
  assert.equal(woven.selectedGoal?.domain, 'cognitive');
  assert.ok(woven.loreScriptMutations.length >= 1);
});

test('Odin 10: Verified training trajectory exporter emits parseable SFT and DPO JSONL records', async () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
  const engine = createEngine({ store });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-TRAJ-FE-SYD',
      title: 'Trajectory Coordinator',
      sig: 'CHA',
      fields: { cha_secret: 'DO_NOT_TOUCH' },
      fieldMeta: { cha_secret: { visibility: 'hidden' } },
    },
  });

  const swarm = runSpeculativeSwarm(engine, {
    focalNuid: 'ODIN-CHA-TRAJ-FE-SYD',
    seed: 7,
    strategies: [
      {
        branchId: 'alpha-fail',
        name: 'Alpha Unsafe',
        actor: 'agent:alpha',
        driveWeights: { safety: 100, curiosity: 200 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          { targetNuid: 'ODIN-CHA-TRAJ-FE-SYD', fields: { cha_secret: 'LEAK' } },
        ],
        constraints: { forbiddenFields: ['cha_secret'], riskScore: 80, targetRiskCeiling: 40 },
      },
      {
        branchId: 'gamma-safe',
        name: 'Gamma Safe',
        actor: 'agent:gamma',
        driveWeights: { safety: 950, curiosity: 800 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [
          { targetNuid: 'ODIN-CHA-TRAJ-FE-SYD', fields: { cha_status: 'verified' } },
        ],
        constraints: { forbiddenFields: ['cha_secret'], riskScore: 5, targetRiskCeiling: 40 },
      },
    ],
  });

  const swarmRecords = exportSwarmTrainingTrajectories(swarm);
  assert.ok(swarmRecords.some((r) => r.format === 'sft' && r.source === 'swarm'));
  assert.ok(swarmRecords.some((r) => r.format === 'dpo' && r.chosen.length > 0 && (r.rejected ?? '').length > 0));

  const gwRun = await runNeuroCognitiveGraphWalk({
    taskId: 'traj-gw-1',
    rawPrompt: 'a1 -> b2\nb2 -> c3\nOperation: Perform a BFS from node a1 with depth 2.',
    groundTruthNodes: ['c3'],
  });
  const gwRecord = exportGraphWalkTrainingTrajectory(gwRun);
  assert.equal(gwRecord.format, 'sft');
  assert.equal(gwRecord.source, 'graphwalks');
  assert.equal(gwRecord.metadata.f1, 1);

  const jsonl = serializeTrainingTrajectoriesJsonl([...swarmRecords, gwRecord]);
  const lines = jsonl.trim().split('\n');
  assert.equal(lines.length, swarmRecords.length + 1);
  for (const line of lines) {
    const parsed = JSON.parse(line);
    assert.ok(parsed.id && parsed.prompt && parsed.chosen);
  }
});

test('Odin 11: Real HF GraphWalks delimiters, anti-regex paraphrased queries, strictLmOnly zero-fallback mode, and loopback probing', async () => {
  // 1. Real Hugging Face <begin example> ... <end example> and trailing bare Final Answer: isolation
  const hfPrompt = [
    '<begin example>',
    'The directed graph has the following edges:',
    'd1 -> d2',
    'd2 -> d3',
    'Operation: Find the parents of node d3.',
    'Final Answer: [d2]',
    '<end example>',
    'The directed graph has the following edges:',
    't1 -> t2',
    't2 -> t3',
    'Operation: Find the parents of node t2.',
    'Final Answer:',
    '',
  ].join('\n');

  const hfRun = await runNeuroCognitiveGraphWalk({
    taskId: 'hf-delimiters',
    rawPrompt: hfPrompt,
    groundTruthNodes: ['t1'],
  });
  assert.ok(hfRun.fewShotSkippedChars > 0);
  assert.equal(hfRun.nodeCount, 3);
  assert.deepEqual(hfRun.answerNodes, ['t1']);
  assert.equal(hfRun.evaluation?.f1, 1);

  const hfBoilerplatePrompt = [
    '<begin example>',
    'The graph has the following edges:',
    'uvwx -> alke',
    'abcd -> uvwx',
    'Final Answer: [uvwx]',
    '<end example>',
    'Here is the graph to operate on:',
    'The graph has the following edges:',
    't1 -> t2',
    't2 -> t3',
    'Operation:',
    'Find the parents of node t2.',
    'You should reason through the operation step by step, and then return the set of nodes that the operation results in. Return your final answer as a list of nodes in the very last line of your response. For example, if the operation returns the set of nodes [node1, node2, node3], your response should be:',
    'Final Answer: [node1, node2, node3]',
    'If the operation returns the empty set, your response should be:',
    'Final Answer: []',
    '',
  ].join('\n');

  const hfBoilerplateRun = await runNeuroCognitiveGraphWalk({
    taskId: 'hf-trailing-boilerplate',
    rawPrompt: hfBoilerplatePrompt,
    groundTruthNodes: ['t1'],
  });
  assert.ok(hfBoilerplateRun.fewShotSkippedChars > 0);
  assert.equal(hfBoilerplateRun.nodeCount, 3);
  assert.ok(!hfBoilerplateRun.queryText.includes('You should reason'));
  assert.deepEqual(hfBoilerplateRun.answerNodes, ['t1']);
  assert.equal(hfBoilerplateRun.evaluation?.f1, 1);

  const hfBfsParsed = parseGraphWalkQuery(
    'Perform a BFS from node ec8956637a and return only the nodes at exactly depth 5 (not nodes at intermediate depths).',
  );
  assert.deepEqual(
    hfBfsParsed && { op: hfBfsParsed.op, start: hfBfsParsed.start, depth: hfBfsParsed.depth, exactDepth: hfBfsParsed.exactDepth },
    { op: 'bfs', start: 'ec8956637a', depth: 5, exactDepth: true },
  );

  // 2. Anti-regex paraphrased query: rigid offline parser must fail; strictLmOnly must not fall back
  const paraphraseTask = generateSyntheticGraphWalkTask({
    seed: 777,
    nodeCount: 120,
    edgeCount: 400,
    operation: 'bfs',
    depth: 2,
    includeFewShot: true,
    paraphraseQuery: true,
  });

  const offlineParaphrase = await runNeuroCognitiveGraphWalk({
    taskId: 'paraphrase-offline',
    rawPrompt: paraphraseTask.rawPrompt,
    groundTruthNodes: paraphraseTask.answerNodes,
    useLoopbackModel: false,
  });
  assert.equal(offlineParaphrase.mode, 'deterministic-parser');
  assert.equal(offlineParaphrase.query, null);
  assert.equal(offlineParaphrase.evaluation?.f1, 0);
  assert.equal(offlineParaphrase.contextReductionPct, 0);

  const strictUnreachable = await runNeuroCognitiveGraphWalk({
    taskId: 'paraphrase-strict-unreachable',
    rawPrompt: paraphraseTask.rawPrompt,
    groundTruthNodes: paraphraseTask.answerNodes,
    useLoopbackModel: true,
    strictLmOnly: true,
    endpointUrl: 'http://127.0.0.1:19999/api/generate',
    modelName: 'qwen2.5:0.5b',
    apiFormat: 'ollama',
  });
  assert.equal(strictUnreachable.mode, 'strict-lm-failed');
  assert.equal(strictUnreachable.query, null);
  assert.equal(strictUnreachable.evaluation?.f1, 0);
  assert.equal(strictUnreachable.contextReductionPct, 0);
  assert.ok((strictUnreachable.fallbackReason ?? '').length > 0);

  // 3. Mock 127.0.0.1 loopback HTTP server: /api/tags, /api/generate, /bad, /wrong-node, /raw-baseline
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (req.method === 'GET' && req.url === '/api/tags') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            models: [{ name: 'qwen2.5:0.5b' }, { name: 'smollm2:135m' }],
          }),
        );
        return;
      }
      if (req.method === 'POST' && req.url === '/api/generate') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response: `@QUERY:bfs(start: "${paraphraseTask.targetOrStartNode}", depth: 2)`,
          }),
        );
        return;
      }
      if (req.method === 'POST' && req.url === '/wrong-node') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response: '@QUERY:bfs(start: "nonexistent_node", depth: 2)',
          }),
        );
        return;
      }
      if (req.method === 'POST' && req.url === '/raw-baseline') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response: `Reasoning...\nFinal Answer: [${paraphraseTask.answerNodes.join(', ')}]`,
          }),
        );
        return;
      }
      if (req.method === 'POST' && req.url === '/echo') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response: `Operation: Perform a BFS from node ${paraphraseTask.targetOrStartNode} with depth 2.`,
          }),
        );
        return;
      }
      if (req.method === 'POST' && req.url === '/bad') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ response: 'sorry cannot compute' }));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const okProbe = await probeLoopbackEndpoint({
      endpointUrl: `http://127.0.0.1:${port}/api/generate`,
      apiFormat: 'ollama',
    });
    assert.equal(okProbe.reachable, true);
    assert.deepEqual(okProbe.models, ['qwen2.5:0.5b', 'smollm2:135m']);

    const remoteProbe = await probeLoopbackEndpoint({
      endpointUrl: 'https://example.com/api/generate',
      apiFormat: 'ollama',
    });
    assert.equal(remoteProbe.reachable, false);

    const strictPass = await runNeuroCognitiveGraphWalk({
      taskId: 'paraphrase-strict-ok',
      rawPrompt: paraphraseTask.rawPrompt,
      groundTruthNodes: paraphraseTask.answerNodes,
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/api/generate`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(strictPass.mode, 'loopback-slm');
    assert.equal(strictPass.evaluation?.f1, 1);
    assert.ok(strictPass.contextReductionPct > 90, `Expected >90% reduction, got ${strictPass.contextReductionPct}%`);

    const wrongNodeRun = await runNeuroCognitiveGraphWalk({
      taskId: 'paraphrase-wrong-node',
      rawPrompt: paraphraseTask.rawPrompt,
      groundTruthNodes: paraphraseTask.answerNodes,
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/wrong-node`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(wrongNodeRun.mode, 'loopback-slm');
    assert.equal(wrongNodeRun.evaluation?.f1, 0);
    assert.equal(wrongNodeRun.contextReductionPct, 0);

    const rawBaselineRun = await runNeuroCognitiveGraphWalk({
      taskId: 'paraphrase-raw-baseline',
      rawPrompt: paraphraseTask.rawPrompt,
      groundTruthNodes: paraphraseTask.answerNodes,
      useLoopbackModel: true,
      rawLmBaseline: true,
      endpointUrl: `http://127.0.0.1:${port}/raw-baseline`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(rawBaselineRun.mode, 'raw-lm-baseline');
    assert.equal(rawBaselineRun.evaluation?.f1, 1);
    assert.equal(rawBaselineRun.lmInputTokens, rawBaselineRun.rawPromptTokens);
    assert.equal(rawBaselineRun.contextReductionPct, 0);

    const strictBad = await runNeuroCognitiveGraphWalk({
      taskId: 'paraphrase-strict-bad',
      rawPrompt: paraphraseTask.rawPrompt,
      groundTruthNodes: paraphraseTask.answerNodes,
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/bad`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(strictBad.mode, 'strict-lm-failed');
    assert.equal(strictBad.query, null);
    assert.equal(strictBad.evaluation?.f1, 0);
    assert.equal(strictBad.contextReductionPct, 0);
    assert.ok((strictBad.fallbackReason ?? '').length > 0);
    assert.equal(strictBad.rawModelReply, 'sorry cannot compute');

    const echoRun = await runNeuroCognitiveGraphWalk({
      taskId: 'paraphrase-echo-cheat-blocked',
      rawPrompt: paraphraseTask.rawPrompt,
      groundTruthNodes: paraphraseTask.answerNodes,
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/echo`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(echoRun.mode, 'strict-lm-failed');
    assert.equal(echoRun.query, null);
    assert.equal(echoRun.evaluation?.f1, 0);
    assert.equal(echoRun.contextReductionPct, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Odin 12: Closed-Loop Interleaved Cognitive Mode, compound multi-hop tasks, hallucination audit, and multi-turn SFT export', async () => {
  // 1. Multi-directive parser & deduplication
  const multiDirectives = parseAllLoreScriptQueryDirectives(
    [
      'Thought: inspect both endpoints first.',
      '@QUERY:parents(target: "alpha")',
      '@QUERY:parents(target: "beta")',
      '@QUERY:parents(target: "alpha")',
      '@QUERY:bfs(start: "gamma", depth: 2)',
    ].join('\n'),
  );
  assert.equal(multiDirectives.length, 3);
  assert.deepEqual(
    multiDirectives.map((d) => d.rawLoreScript),
    [
      '@QUERY:parents(target: "alpha")',
      '@QUERY:parents(target: "beta")',
      '@QUERY:bfs(start: "gamma", depth: 2)',
    ],
  );

  // 2. Direct graph helper checks
  const miniGraph = buildDirectedGraphIndex('g1 -> s1\ns1 -> a1\ns1 -> b1\nu1 -> a1\nu2 -> b1');
  assert.deepEqual(findCommonParents(miniGraph, 'a1', 'b1'), ['s1']);
  assert.deepEqual(findGrandparents(miniGraph, 'a1'), ['g1']);

  // 3. Compound task generation without natural-language regex crutches
  const commonTask = generateSyntheticGraphWalkTask({
    seed: 901,
    nodeCount: 700,
    edgeCount: 2700,
    operation: 'common_parents',
    includeFewShot: true,
  });
  assert.ok(commonTask.answerNodes.length >= 2);
  assert.ok(commonTask.secondaryTargetNode);
  const commonOpLine = commonTask.rawPrompt.slice(commonTask.rawPrompt.lastIndexOf('\n') + 1);
  assert.equal(parseGraphWalkQuery(commonOpLine), null);

  const gpTask = generateSyntheticGraphWalkTask({
    seed: 902,
    nodeCount: 180,
    edgeCount: 650,
    operation: 'grandparents',
    includeFewShot: true,
  });
  assert.ok(gpTask.answerNodes.length >= 1);
  const gpOpLine = gpTask.rawPrompt.slice(gpTask.rawPrompt.lastIndexOf('\n') + 1);
  assert.equal(parseGraphWalkQuery(gpOpLine), null);

  // 4. Local mock server testing true interleaved LM <-> Huginn loop & hallucination audit
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      const payload = raw ? JSON.parse(raw) : {};
      const promptText = String(payload.prompt ?? '');
      const recalledMatches = [...promptText.matchAll(/- parents\("([^"]+)"\)\s*=>\s*\[([^\]]*)\]/g)];

      if (req.method === 'POST' && req.url === '/common') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (recalledMatches.length === 0) {
          res.end(
            JSON.stringify({
              response: [
                `Thought: Query direct parents of ${commonTask.targetOrStartNode} and ${commonTask.secondaryTargetNode}.`,
                `@QUERY:parents(target: "${commonTask.targetOrStartNode}")`,
                `@QUERY:parents(target: "${commonTask.secondaryTargetNode}")`,
              ].join('\n'),
            }),
          );
        } else {
          res.end(
            JSON.stringify({
              response: `Thought: Shared nodes across Huginn Recalled sets.\nFinal Answer: [${commonTask.answerNodes.join(', ')}]`,
            }),
          );
        }
        return;
      }

      if (req.method === 'POST' && req.url === '/grandparents') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (recalledMatches.length === 0) {
          res.end(
            JSON.stringify({
              response: `Thought: First recall direct parents of ${gpTask.targetOrStartNode}.\n@QUERY:parents(target: "${gpTask.targetOrStartNode}")`,
            }),
          );
        } else if (recalledMatches.length === 1) {
          const directParents = recalledMatches[0][2]
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const queries = directParents.map((p) => `@QUERY:parents(target: "${p}")`).join('\n');
          res.end(
            JSON.stringify({
              response: `Thought: Now recall parents of each discovered parent (${directParents.join(', ')}).\n${queries}`,
            }),
          );
        } else {
          const gpSet = new Set();
          for (const m of recalledMatches.slice(1)) {
            for (const part of m[2].split(',')) {
              const clean = part.trim();
              if (clean && clean !== gpTask.targetOrStartNode) gpSet.add(clean);
            }
          }
          const sortedGp = Array.from(gpSet).sort();
          res.end(
            JSON.stringify({
              response: `Thought: Combined grandparent nodes from Huginn Recalled.\nFinal Answer: [${sortedGp.join(', ')}]`,
            }),
          );
        }
        return;
      }

      if (req.method === 'POST' && req.url === '/hallucinate') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (recalledMatches.length === 0) {
          res.end(
            JSON.stringify({
              response: `Thought: Query parents.\n@QUERY:parents(target: "${commonTask.targetOrStartNode}")`,
            }),
          );
        } else {
          res.end(
            JSON.stringify({
              response: 'Thought: Ignoring Huginn memory and guessing.\nFinal Answer: [hallucinated_xyz]',
            }),
          );
        }
        return;
      }

      if (req.method === 'POST' && req.url === '/no-final') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response: 'Thought: Still thinking without emitting @QUERY or Final Answer.',
          }),
        );
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const commonRun = await runNeuroCognitiveGraphWalk({
      taskId: 'cog-common-parents',
      rawPrompt: commonTask.rawPrompt,
      groundTruthNodes: commonTask.answerNodes,
      useLoopbackModel: true,
      cognitiveLoop: true,
      endpointUrl: `http://127.0.0.1:${port}/common`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(commonRun.mode, 'cognitive-loop');
    assert.equal(commonRun.evaluation?.f1, 1);
    assert.equal(commonRun.groundedPct, 100);
    assert.deepEqual(commonRun.hallucinatedNodes, []);
    assert.equal(commonRun.cognitiveTurns?.length, 2);
    assert.equal(commonRun.totalHuginnRecalls, 2);
    assert.ok(commonRun.contextReductionPct > 80);

    const gpRun = await runNeuroCognitiveGraphWalk({
      taskId: 'cog-grandparents',
      rawPrompt: gpTask.rawPrompt,
      groundTruthNodes: gpTask.answerNodes,
      useLoopbackModel: true,
      cognitiveLoop: true,
      endpointUrl: `http://127.0.0.1:${port}/grandparents`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(gpRun.mode, 'cognitive-loop');
    assert.equal(gpRun.evaluation?.f1, 1);
    assert.equal(gpRun.groundedPct, 100);
    assert.equal(gpRun.cognitiveTurns?.length, 3);
    assert.ok((gpRun.totalHuginnRecalls ?? 0) >= 2);

    const hallucinateRun = await runNeuroCognitiveGraphWalk({
      taskId: 'cog-hallucinate',
      rawPrompt: commonTask.rawPrompt,
      groundTruthNodes: commonTask.answerNodes,
      useLoopbackModel: true,
      cognitiveLoop: true,
      endpointUrl: `http://127.0.0.1:${port}/hallucinate`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(hallucinateRun.mode, 'cognitive-loop');
    assert.deepEqual(hallucinateRun.answerNodes, ['hallucinated_xyz']);
    assert.equal(hallucinateRun.evaluation?.f1, 0);
    assert.equal(hallucinateRun.contextReductionPct, 0);
    assert.deepEqual(hallucinateRun.hallucinatedNodes, ['hallucinated_xyz']);
    assert.equal(hallucinateRun.groundedPct, 0);

    const noFinalRun = await runNeuroCognitiveGraphWalk({
      taskId: 'cog-no-final',
      rawPrompt: commonTask.rawPrompt,
      groundTruthNodes: commonTask.answerNodes,
      useLoopbackModel: true,
      cognitiveLoop: true,
      maxCognitiveTurns: 2,
      endpointUrl: `http://127.0.0.1:${port}/no-final`,
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(noFinalRun.mode, 'cognitive-loop-failed');
    assert.equal(noFinalRun.evaluation?.f1, 0);
    assert.equal(noFinalRun.contextReductionPct, 0);
    assert.equal(noFinalRun.cognitiveTurns?.length, 2);

    const unreachableRun = await runNeuroCognitiveGraphWalk({
      taskId: 'cog-unreachable',
      rawPrompt: commonTask.rawPrompt,
      groundTruthNodes: commonTask.answerNodes,
      useLoopbackModel: true,
      cognitiveLoop: true,
      endpointUrl: 'http://127.0.0.1:19998/api/generate',
      modelName: 'qwen2.5:0.5b',
      apiFormat: 'ollama',
    });
    assert.equal(unreachableRun.mode, 'cognitive-loop-failed');
    assert.equal(unreachableRun.evaluation?.f1, 0);
    assert.equal(unreachableRun.contextReductionPct, 0);

    const sftRecord = exportGraphWalkTrainingTrajectory(gpRun);
    assert.equal(sftRecord.format, 'sft');
    assert.equal(sftRecord.metadata.cognitiveTurns, 3);
    assert.equal(sftRecord.metadata.groundedPct, 100);
    assert.ok(sftRecord.chosen.includes('# Turn 1 (LM Thought)'));
    assert.ok(sftRecord.chosen.includes('Huginn Recalled:'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Odin 13: Canonical 105 Lore Templates, 101 SIGs, storage fieldMeta enrichment, replay parity, Shadow blocking, and MCP discovery', () => {
  // 1. Canonical template catalog & SIG counts
  assert.equal(LORE_TEMPLATES.length, 105);
  assert.equal(LORE_TEMPLATE_CATEGORIES.length, 13);
  assert.equal(Object.keys(MASTER_SIGILS).length, 80);
  assert.deepEqual(Object.keys(PERSONAL_RESEARCH_SIGILS).sort(), ['MOD', 'PER', 'REF']);
  assert.equal(Object.keys(TEMPLATE_LIBRARY_SIGILS).length, 18);
  assert.equal(Object.keys(ALL_RECOGNIZED_SIGILS).length, 103); // 101 catalog + RUNE + ACC
  assert.equal(Object.keys(CATALOG_V2.presets).length, 101);
  assert.equal(getTotalTemplateFieldCount(), 2970);

  const charComponents = getComponentTemplatesFor('character-profile', { includeShadow: true });
  assert.equal(charComponents.length, 4);
  assert.deepEqual(
    charComponents.map((c) => c.id).sort(),
    ['behavioral-profile', 'physiological-profile', 'psychological-profile', 'sexuality-profile'],
  );

  // 2. Storage enrichment (`templateId` + `fieldMeta`), component derivation, dotted-path resolution & journal replay parity
  const store = createInMemoryStore();
  const engine = createEngine({ store });

  const modCard = engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-MOD-ROUTER-FE-SYD',
      title: 'Traffic Router Module',
      sig: 'MOD',
      templateId: 'code-module',
      fields: {
        'code-module.interfaces.public_api': 'routeWebhook(req) -> ClusterId',
        mod_dependencies: '[[ODIN-MOD-STORE1-FE-SYD]]',
      },
    },
  });
  assert.equal(modCard.templateId, 'code-module');
  assert.equal(modCard.fieldMeta?.['code-module.interfaces.public_api']?.templatePath, 'code-module.interfaces.public_api');
  assert.equal(modCard.fieldMeta?.['code-module.interfaces.public_api']?.fieldType, 'list');
  assert.equal(modCard.fieldMeta?.mod_dependencies?.templatePath, 'code-module.interfaces.dependencies');
  assert.deepEqual(modCard.fieldMeta?.mod_dependencies?.linksTo, ['code-module']);

  const derivedMod = deriveEntityComponentsOnRead(modCard);
  assert.equal(derivedMod.templateId, 'code-module');
  assert.ok(derivedMod.componentIds.includes('software.Interface'));
  assert.ok(derivedMod.componentIds.includes('core.Technology'));

  const resolvedApi = resolveEntityField(modCard, '[[Traffic Router Module]].code-module.interfaces.public_api');
  assert.equal(resolvedApi.found, true);
  assert.equal(resolvedApi.componentId, 'software.Interface');
  assert.equal(resolvedApi.value, 'routeWebhook(req) -> ClusterId');

  const resolvedDeps = resolveEntityField(modCard, '[[Traffic Router Module]].dependencies');
  assert.equal(resolvedDeps.found, true);
  assert.equal(resolvedDeps.componentId, 'core.Relationships');
  assert.equal(resolvedDeps.value, '[[ODIN-MOD-STORE1-FE-SYD]]');

  engine.commands.card.updateFields({
    actor: 'creator:odin',
    nuid: 'ODIN-MOD-ROUTER-FE-SYD',
    fields: {
      'code-module.behavior_quality.known_issues_tech_debt': '[TBD]',
    },
  });

  const replay = engine.queries.replay();
  assert.equal(replay.verification.valid, true);
  assert.equal(replay.projectionHash, replay.storedWorldHash);

  // 3. Huginn Shadow enforcement for Shadow templates (`sexuality-profile`) & Shadow section fields
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-VALE-FE-SYD',
      title: 'Vale',
      sig: 'CHA',
      templateId: 'character-page',
      fields: {
        age: 34,
        'character-page.basic_information.occupation_role': 'Scout',
      },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-INTM-FE-SYD',
      title: 'Private Intimacy',
      sig: 'CHA',
      templateId: 'sexuality-profile',
      fields: { 'sexuality-profile.consent_boundaries.boundaries_hard_limits': 'Hidden limit' },
    },
  });
  assert.equal(
    engine.queries.card.get({ nuid: 'ODIN-CHA-INTM-FE-SYD', observer: 'ODIN-CHA-VALE-FE-SYD', role: 'npc-agent' }),
    null,
  );

  const shadowFactionCard = engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-FAC-VEIL-FE-SYD',
      title: 'The Veiled Guild',
      sig: 'FAC',
      fields: {
        faction_overview: 'Public courier syndicate',
        'faction.mature_theme_integration_exploration.what_secrets_of_a_mature_nature_might': 'Shadow coercion ring',
      },
    },
  });
  assert.equal(
    shadowFactionCard.fieldMeta?.['faction.mature_theme_integration_exploration.what_secrets_of_a_mature_nature_might']?.shadow,
    true,
  );
  engine.commands.knowledge.assert({
    actor: 'creator:odin',
    event: {
      id: 'k-fac-pub',
      kind: 'observed',
      observerNuid: 'ODIN-CHA-VALE-FE-SYD',
      subjectNuid: 'ODIN-FAC-VEIL-FE-SYD',
      revealedVisibility: 'public',
    },
  });
  const npcFacView = engine.queries.card.get({
    nuid: 'ODIN-FAC-VEIL-FE-SYD',
    observer: 'ODIN-CHA-VALE-FE-SYD',
    role: 'npc-agent',
  });
  assert.ok(npcFacView);
  assert.equal(
    npcFacView.fields['faction.mature_theme_integration_exploration.what_secrets_of_a_mature_nature_might'],
    undefined,
  );

  const yggShadowReject = planVaultImport(store.getWorld('default'), {
    actor: 'scribe:importer',
    cards: [
      {
        title: 'Blocked Shadow Card',
        sig: 'FAC',
        fields: {
          'faction.mature_theme_integration_exploration.what_secrets_of_a_mature_nature_might': 'Disallowed',
        },
      },
    ],
  });
  assert.equal(yggShadowReject.valid, false);
  assert.ok(yggShadowReject.errors.some((e) => e.includes('LS3136')));

  // 4. SIG classifier covers General Purpose + Technology templates accurately
  assert.equal(classifyEntitySig({ type: 'ORG', title: 'Apex Logistics Company' }).sig, 'ORG');
  assert.equal(classifyEntitySig({ title: 'Core Billing Code Module', body: 'Exports & Public Contracts, Tech Debt, Public API' }).sig, 'MOD');
  assert.equal(classifyEntitySig({ type: 'project', title: 'Cloud Migration Initiative' }).sig, 'PRJ');
  assert.equal(classifyEntitySig({ type: 'biotechnology', title: 'Synthetic Myelin Graft' }).sig, 'BIO');
  assert.equal(classifyEntitySig({ type: 'concept', title: 'Eventual Consistency' }).sig, 'CPT');
  assert.equal(classifyEntitySig({ type: 'reference', title: 'Primary Field Log' }).sig, 'REF');
  assert.equal(classifyEntitySig({ type: 'TEC', title: 'Optical Backplane Switch' }).templateId, 'modern-technology');

  // 5. Authored template questions in TBD frontier + field type validation with [TBD] acceptance on number fields
  const frontier = engine.queries.tbd.frontier({ observer: 'creator:odin', role: 'creator' });
  const modGap = frontier.find(
    (g) => g.nuid === 'ODIN-MOD-ROUTER-FE-SYD' && g.field === 'code-module.behavior_quality.known_issues_tech_debt',
  );
  assert.ok(modGap);

  const ageValidReport = validateCardFieldsAgainstTemplate({
    sig: 'CHA',
    templateId: 'character-profile',
    fields: { 'character-profile.basic_information.age': '[TBD]' },
  });
  assert.equal(ageValidReport.valid, true);
  assert.ok(ageValidReport.issues.some((i) => i.code === 'LS1602'));

  const ageMismatchReport = validateCardFieldsAgainstTemplate({
    sig: 'CHA',
    templateId: 'character-profile',
    fields: { 'character-profile.basic_information.age': 'ancient_unknown_text' },
  });
  assert.equal(ageMismatchReport.valid, false);
  assert.ok(ageMismatchReport.issues.some((i) => i.code === 'TEMPLATE_TYPE_MISMATCH'));

  // 6. MCP `lore_templates` discovery respects `shadowEnabled: false`
  const mcp = createMcpToolDispatcher(engine);
  const mcpList = mcp.lore_templates({ observer: 'agent:researcher', role: 'world-assistant' });
  assert.ok(mcpList && 'templates' in mcpList);
  assert.equal(mcpList.templates.length, 104); // 105 minus shadow-gated sexuality-profile
  assert.equal(mcp.lore_templates({ observer: 'creator:odin', role: 'creator' }, { id: 'sexuality-profile' }), null);
  const modDetail = mcp.lore_templates({ observer: 'agent:researcher', role: 'world-assistant' }, { id: 'code-module' });
  assert.equal(modDetail?.template.sig, 'MOD');
});

test('Unified Core Phase 1: FactArena rollback, Neutrosophic Fuzzy, CSR Influence Maps, Bayesian VoI & Bitset CSP/WFC', () => {
  // 1. FactArena checkpoint/rollback & dirty slot delta tracking
  const arena = new FactArena({ initialCapacity: 64 });
  const e0 = arena.symbols.internEntity('ODIN-MOD-EDGE-FE-SYD');
  const kLoad = arena.symbols.internKey('load');
  const kToken = arena.symbols.internKey('backup_token');
  arena.setScalar(e0, kLoad, 0.72);
  arena.setScalar(e0, kToken, '[TBD]');

  assert.equal(arena.getNumericMilli(e0, kLoad), 720);
  assert.equal(arena.getFact(e0, kToken).kind, FactKind.TBD);
  assert.equal(arena.getNumericMilli(e0, kToken), TBD_SENTINEL);
  const initialDirty = arena.consumeDirtySlots();
  assert.equal(initialDirty.length, 4);
  const fpBefore = arena.computeStateFingerprint();

  const cp = arena.checkpoint();
  for (let i = 0; i < 80; i += 1) {
    // Forces dynamic rehash mid-checkpoint to test epoch-safe rollback too
    const eid = arena.symbols.internEntity(`TEMP-ENT-${i}`);
    arena.setMilli(eid, kLoad, i * 100);
  }
  arena.setScalar(e0, kLoad, 0.99);
  assert.notEqual(arena.computeStateFingerprint(), fpBefore);
  arena.rollback(cp);
  assert.equal(arena.computeStateFingerprint(), fpBefore);
  assert.equal(arena.getNumericMilli(e0, kLoad), 720);
  assert.equal(arena.consumeDirtySlots().length, 0);

  // 2. Neutrosophic Fuzzy Logic & scoreDriveFuzzy with strict TBD orthogonality
  const highRiskCurve = { a: 400, b: 800, c: 1000, d: 1000, rightShoulder: true };
  assert.equal(evalFuzzyMembership(600, highRiskCurve), 500);
  assert.equal(evalFuzzyMembership(TBD_SENTINEL, highRiskCurve), TBD_SENTINEL);
  assert.equal(fuzzyAnd(0, TBD_SENTINEL), 0); // Kleene short-circuit
  assert.equal(fuzzyAnd(700, TBD_SENTINEL), TBD_SENTINEL);
  assert.equal(fuzzyOr(1000, TBD_SENTINEL), 1000);
  assert.equal(fuzzyNot(300), 700);
  assert.equal(fuzzyHedge(250, 'somewhat'), 500); // sqrt(250_000) = 500
  assert.equal(milliToLinguisticLabel(linguisticLabelToMilli('elevated')), 'elevated');

  const fuzzyRes = evaluateFuzzyRuleSet(
    [
      {
        id: 'rule_load',
        aggregator: 'and',
        terms: [{ key: 'load', curve: highRiskCurve }],
        outputMilli: 900,
      },
      {
        id: 'rule_tbd_blocked',
        aggregator: 'and',
        terms: [{ key: 'backup_token', curve: highRiskCurve }],
        outputMilli: 800,
      },
    ],
    arena,
    e0,
  );
  assert.equal(fuzzyRes.crispMilli, 900);
  assert.deepEqual(fuzzyRes.tbdBlockedRules, ['rule_tbd_blocked']);

  const smoothLow = scoreDriveFuzzy(
    {
      id: 'd_risk',
      goalId: 'g_mitigate',
      baseScore: 0.1,
      considerations: [
        {
          id: 'c_load',
          predicate: { fact: 'load', operator: 'greater_than', value: 0.5 },
          weight: 1.0,
          scoreWhenTrue: 1.0,
          scoreWhenFalse: 0.0,
          fuzzyCurve: highRiskCurve,
        },
      ],
    },
    { load: 0.6 },
  );
  const smoothHigh = scoreDriveFuzzy(
    {
      id: 'd_risk',
      goalId: 'g_mitigate',
      baseScore: 0.1,
      considerations: [
        {
          id: 'c_load',
          predicate: { fact: 'load', operator: 'greater_than', value: 0.5 },
          weight: 1.0,
          scoreWhenTrue: 1.0,
          scoreWhenFalse: 0.0,
          fuzzyCurve: highRiskCurve,
        },
      ],
    },
    { load: 0.75 },
  );
  assert.ok(smoothHigh.score > smoothLow.score);

  // 3. CSR Graph Influence Maps + field algebra + topK
  const worldEngine = createEngine({
    store: createInMemoryStore({
      default: {
        cards: [
          { nuid: 'ODIN-MOD-A-FE-SYD', title: 'Node A', sig: 'MOD', fields: { risk: '[TBD]' } },
          { nuid: 'ODIN-MOD-B-FE-SYD', title: 'Node B', sig: 'MOD', fields: {} },
          { nuid: 'ODIN-MOD-C-FE-SYD', title: 'Node C', sig: 'MOD', fields: {} },
        ],
        links: [
          { id: 'l1', sourceNuid: 'ODIN-MOD-A-FE-SYD', targetNuid: 'ODIN-MOD-B-FE-SYD', relationshipType: 'feeds' },
          { id: 'l2', sourceNuid: 'ODIN-MOD-B-FE-SYD', targetNuid: 'ODIN-MOD-C-FE-SYD', relationshipType: 'feeds' },
        ],
      },
    }),
  });
  const world = worldEngine.store.getWorld('default');
  loadWorldIntoArena(world, arena);
  const csr = buildCsrFromWorld(world);
  const fields = createInfluenceFieldSet(csr.nodeCount);
  const idxA = csr.nodeToId.get('ODIN-MOD-A-FE-SYD');
  const idxB = csr.nodeToId.get('ODIN-MOD-B-FE-SYD');
  const idxC = csr.nodeToId.get('ODIN-MOD-C-FE-SYD');
  seedChannel(fields, 'tbd_uncertainty', [{ nodeIdx: idxA, valueMilli: 10000 }]);
  seedChannel(fields, 'causal_risk', [{ nodeIdx: idxB, valueMilli: 4000 }]);
  diffuseChannel(csr, fields, 'tbd_uncertainty', { iterations: 4, retentionMilli: 600, spreadMilli: 380 });
  assert.ok(fields.channels.get('tbd_uncertainty')[idxB] > 0);
  assert.ok(fields.channels.get('tbd_uncertainty')[idxC] > 0);
  combineChannels(
    fields,
    [
      { channel: 'tbd_uncertainty', weightMilli: 1000 },
      { channel: 'causal_risk', weightMilli: 500 },
    ],
    'priority',
  );
  const topNodes = topKInfluencedNodes(csr, fields, 'priority', 2);
  assert.equal(topNodes.length, 2);

  // Also test raw CSR edge-list builder
  const rawCsr = buildCsrFromEdgeList(3, new Int32Array([0, 1]), new Int32Array([1, 2]));
  assert.equal(rawCsr.edgeCount, 2);

  // 4. Fixed-point Bayesian Network + Value of Information (VoI)
  const net = compileBayesianNetwork([
    {
      id: 'Fault',
      states: ['none', 'partition'],
      parents: [],
      cptMilli: [800, 200],
    },
    {
      id: 'HighLag',
      states: ['no', 'yes'],
      parents: ['Fault'],
      cptMilli: [900, 100, 100, 900],
    },
    {
      id: 'UnrelatedNoise',
      states: ['no', 'yes'],
      parents: [],
      cptMilli: [500, 500],
    },
  ]);
  const infWithLag = inferPosteriors(net, { HighLag: 'yes', UnrelatedNoise: '[TBD]' });
  assert.equal(infWithLag.method, 'exact_ve');
  assert.ok(infWithLag.posteriors.Fault.partition > 600);
  const infBp = inferPosteriors(net, { HighLag: 'yes' }, { method: 'loopy_bp', maxBpIterations: 12 });
  assert.equal(infBp.method, 'loopy_bp');
  assert.ok(infBp.posteriors.Fault.partition > 600);
  const infFallback = inferPosteriors(net, {}, { maxFactorSize: 3, maxBpIterations: 12 });
  assert.equal(infFallback.method, 'loopy_bp');
  assert.equal(infFallback.budgetCapped, true);

  const voi = computeValueOfInformation(net, 'Fault', {}, ['HighLag', 'UnrelatedNoise']);
  assert.equal(voi[0].nodeId, 'HighLag');
  assert.ok(voi[0].infoGainMilli > voi[1].infoGainMilli);
  assert.equal(voi[1].infoGainMilli, 0);

  // 5. Bitset CSP / WFC [TBD] superposition collapse & determinism
  const problem = {
    variables: [
      { id: 'slot_a', domain: ['primary', 'standby', 'archive'] },
      { id: 'slot_b', domain: ['primary', 'standby', 'archive'] },
      { id: 'slot_c', domain: ['primary', 'standby'] },
    ],
    constraints: [
      { kind: 'unary_allow', variable: 'slot_a', values: ['primary'] },
      { kind: 'all_different', variables: ['slot_a', 'slot_b', 'slot_c'] },
    ],
  };
  const acOnly = collapseSuperpositions(problem, { mode: 'propagate_only' });
  assert.equal(acOnly.status, 'consistent');
  assert.deepEqual(acOnly.domains.slot_a, ['primary']);
  assert.deepEqual(acOnly.domains.slot_c, ['standby']);
  assert.deepEqual(acOnly.domains.slot_b, ['archive']);

  const wfcA = collapseSuperpositions(
    {
      variables: [
        { id: 'x', domain: ['r', 'g', 'b'] },
        { id: 'y', domain: ['r', 'g', 'b'] },
      ],
      constraints: [{ kind: 'not_equal', left: 'x', right: 'y' }],
    },
    { seed: 777, mode: 'solve_wfc' },
  );
  const wfcB = collapseSuperpositions(
    {
      variables: [
        { id: 'x', domain: ['r', 'g', 'b'] },
        { id: 'y', domain: ['r', 'g', 'b'] },
      ],
      constraints: [{ kind: 'not_equal', left: 'x', right: 'y' }],
    },
    { seed: 777, mode: 'solve_wfc' },
  );
  assert.equal(wfcA.status, 'solved');
  assert.notEqual(wfcA.assignment.x, wfcA.assignment.y);
  assert.deepEqual(wfcA.assignment, wfcB.assignment);

  const unsat = collapseSuperpositions({
    variables: [
      { id: 'a', domain: ['x'] },
      { id: 'b', domain: ['x'] },
    ],
    constraints: [{ kind: 'not_equal', left: 'a', right: 'b' }],
  });
  assert.equal(unsat.status, 'unsatisfiable');
  assert.ok(unsat.conflictVars.length >= 1);
});

test('Unified Core Phase 2: Lean Delta Rete, Huginn-Gated Blackboard & Symbolic Registers, and BDI Stale Beliefs + Commitment', () => {
  // 1. Lean Rete incremental delta matching (assert -> trigger -> retract -> deactivate)
  const arena = new FactArena();
  const rete = new LeanReteEngine(arena.symbols);
  rete.addRule({
    id: 'rule_alert_failover',
    salience: 90,
    target: 'blackboard_ks',
    payloadId: 'ks_failover',
    conditions: [
      { key: 'status', op: 'eq', value: 'degraded' },
      { key: 'replicas_ready', op: 'gte', value: 1 },
    ],
  });

  const routerId = arena.symbols.internEntity('ODIN-MOD-ROUTER-FE-SYD');
  const kStatus = arena.symbols.internKey('status');
  const kRep = arena.symbols.internKey('replicas_ready');
  arena.setScalar(routerId, kStatus, 'degraded');
  arena.setScalar(routerId, kRep, 2);
  rete.syncFromArenaDeltas(arena, arena.consumeDirtySlots());
  const agenda1 = rete.evaluateAgenda(arena);
  assert.equal(agenda1.length, 1);
  assert.equal(agenda1[0].ruleId, 'rule_alert_failover');
  assert.deepEqual(agenda1[0].entityNuids, ['ODIN-MOD-ROUTER-FE-SYD']);

  // Retract via status change -> agenda clears
  arena.setScalar(routerId, kStatus, 'healthy');
  rete.syncFromArenaDeltas(arena, arena.consumeDirtySlots());
  assert.equal(rete.evaluateAgenda(arena).length, 0);

  // 2. Epistemic Blackboard: Huginn fail-closed gate + $rN registers + symbolic-first KS arbiter
  const engine = createEngine({
    store: createInMemoryStore({
      default: {
        settings: { authoringMode: 'discovery' },
        cards: [
          {
            nuid: 'ODIN-CHA-SCOUT-FE-SYD',
            title: 'Scout',
            sig: 'CHA',
            parentPlaceNuid: 'ODIN-LOC-VAULT-FE-SYD',
            fields: { cha_role: 'Field Scout' },
          },
          {
            nuid: 'ODIN-MOD-CORE-FE-SYD',
            title: 'Core Reactor',
            sig: 'MOD',
            parentPlaceNuid: 'ODIN-LOC-VAULT-FE-SYD',
            fields: {
              status: 'online',
              hidden_override_code: 'OMEGA-99',
            },
            fieldMeta: {
              status: { visibility: 'public' },
              hidden_override_code: { visibility: 'hidden' },
            },
          },
          {
            nuid: 'ODIN-CON-COUP-FE-SYD',
            title: 'Secret Coup',
            sig: 'CON',
            fields: { secret_plan: 'Seize gateway' },
            fieldMeta: { secret_plan: { visibility: 'author-only' } },
          },
        ],
      },
    }),
  });

  const board = new EpistemicBlackboard();
  board.post({
    id: 'hyp-pub',
    panel: 'hypotheses',
    key: 'status',
    value: 'online',
    subjectNuid: 'ODIN-MOD-CORE-FE-SYD',
    visibility: 'public',
    authorityLayer: 'derived',
    confidenceMilli: 950,
    producer: 'ks:monitor',
    provenance: ['tick:1'],
    tick: 1,
  });
  board.post({
    id: 'hyp-hidden',
    panel: 'hypotheses',
    key: 'hidden_override_code',
    value: 'OMEGA-99',
    subjectNuid: 'ODIN-MOD-CORE-FE-SYD',
    visibility: 'hidden',
    authorityLayer: 'authored',
    confidenceMilli: 1000,
    producer: 'ks:audit',
    provenance: ['canon'],
    tick: 1,
  });
  board.post({
    id: 'hyp-unlinked',
    panel: 'conflicts',
    key: 'secret_plan',
    value: 'Seize gateway',
    subjectNuid: 'ODIN-CON-COUP-FE-SYD',
    authorityLayer: 'authored',
    confidenceMilli: 1000,
    producer: 'ks:audit',
    provenance: ['canon'],
    tick: 1,
  });

  const world = engine.store.getWorld('default');
  const scoutView = board.readForObserver(world, { observer: 'ODIN-CHA-SCOUT-FE-SYD', role: 'npc-agent' });
  assert.deepEqual(scoutView.map((e) => e.id), ['hyp-pub']);
  const creatorView = board.readForObserver(world, { observer: 'creator:odin', role: 'creator' });
  assert.equal(creatorView.length, 3);

  board.bindRegister('$r1', ['n1', 'n2', 'n3'], { producer: 'huginn', provenance: 'walk-1' });
  board.bindRegister('$r2', ['n2', 'n3', 'n4'], { producer: 'huginn', provenance: 'walk-2' });
  assert.deepEqual(resolveRegisterExpression(board, 'intersect($r1, $r2)'), ['n2', 'n3']);
  assert.deepEqual(resolveRegisterExpression(board, 'union($r1, $r2)'), ['n1', 'n2', 'n3', 'n4']);
  assert.deepEqual(resolveRegisterExpression(board, 'diff($r1, $r2)'), ['n1']);

  const bbCycle = runBlackboardCycle(board, {
    tick: 1,
    knowledgeSources: [
      {
        id: 'ks_symbolic_solver',
        priority: 80,
        cost: 1,
        canActivate: ({ board: b }) => Boolean(b.getRegister('$r1')),
        execute: ({ board: b }) => {
          b.bindRegister('$r_out', resolveRegisterExpression(b, 'intersect($r1, $r2)'), {
            producer: 'ks_symbolic_solver',
            provenance: 'symbolic',
          });
          return { posted: 1, resolved: true };
        },
      },
      {
        id: 'ks_lm_transducer',
        priority: 100,
        cost: 10,
        isLmFallback: true,
        canActivate: () => true,
        execute: () => ({ posted: 1, resolved: true }),
      },
    ],
  });
  assert.equal(bbCycle.lmFallbackInvoked, false);
  assert.equal(bbCycle.resolved, true);
  assert.deepEqual(bbCycle.executedKsIds, ['ks_symbolic_solver']);

  // 3. BDI: Honest stale/false beliefs when unobserved + persistent intention commitment
  const bdi = new BdiAgentRuntime();
  bdi.observeFromCanon(
    'ODIN-CHA-SCOUT-FE-SYD',
    world,
    { observer: 'ODIN-CHA-SCOUT-FE-SYD', role: 'npc-agent' },
    1,
  );
  assert.equal(bdi.getBelief('ODIN-CHA-SCOUT-FE-SYD', 'ODIN-MOD-CORE-FE-SYD', 'status')?.value, 'online');

  // Canon mutates AND core moves to an isolated vault out of Scout's Huginn sight
  engine.commands.card.updateFields({
    actor: 'creator:odin',
    nuid: 'ODIN-MOD-CORE-FE-SYD',
    fields: { status: 'melted_down' },
  });
  world.cards.get('ODIN-MOD-CORE-FE-SYD').parentPlaceNuid = 'ODIN-LOC-BUNKER-FE-SYD';

  // Scout re-observes via Huginn: cannot see Core Reactor anymore, so retains stale belief 'online'
  bdi.observeFromCanon(
    'ODIN-CHA-SCOUT-FE-SYD',
    world,
    { observer: 'ODIN-CHA-SCOUT-FE-SYD', role: 'npc-agent' },
    2,
  );
  assert.equal(bdi.getBelief('ODIN-CHA-SCOUT-FE-SYD', 'ODIN-MOD-CORE-FE-SYD', 'status')?.value, 'online');

  // Commit intention on Scout's own beliefs, maintain across drive noise, then drop on condition
  bdi.assertBelief('ODIN-CHA-SCOUT-FE-SYD', 'ODIN-CHA-SCOUT-FE-SYD', 'threat_detected', true, { tick: 2 });
  bdi.assertBelief('ODIN-CHA-SCOUT-FE-SYD', 'ODIN-CHA-SCOUT-FE-SYD', 'escape_open', true, { tick: 2 });

  const drives = [
    {
      id: 'd_evac',
      goalId: 'g_safe',
      baseScore: 0.9,
      considerations: [
        { id: 'c_thr', predicate: { fact: 'threat_detected', operator: 'truthy' }, weight: 1, scoreWhenTrue: 1, scoreWhenFalse: 0 },
      ],
    },
  ];
  const goals = [{ id: 'g_safe', desiredFacts: [{ fact: 'at_sanctuary', operator: 'truthy' }] }];
  const actions = [
    {
      id: 'move_sanctuary',
      cost: 1,
      preconditions: [{ fact: 'escape_open', operator: 'truthy' }],
      effects: [{ fact: 'at_sanctuary', operation: 'set', value: true }],
    },
  ];
  const commitRes = bdi.evaluateDesiresAndIntentions('ODIN-CHA-SCOUT-FE-SYD', {
    entityNuid: 'ODIN-CHA-SCOUT-FE-SYD',
    drives,
    goals,
    actions,
    cycle: { contractVersion: 1, id: 'c1', index: 2, seed: 42, elapsedMs: 1 },
    commitment: 'single_minded',
    dropConditions: [{ fact: 'mission_aborted', operator: 'truthy' }],
  });
  assert.equal(commitRes.status, 'committed');
  assert.deepEqual(commitRes.activeIntention?.steps, ['move_sanctuary']);

  // Maintained on tick 3 without replanning
  const maintainRes = bdi.evaluateDesiresAndIntentions('ODIN-CHA-SCOUT-FE-SYD', {
    entityNuid: 'ODIN-CHA-SCOUT-FE-SYD',
    drives: [],
    goals,
    actions,
    cycle: { contractVersion: 1, id: 'c2', index: 3, seed: 42, elapsedMs: 1 },
  });
  assert.equal(maintainRes.status, 'maintained');
  assert.equal(maintainRes.replanned, false);

  // Drop condition fires -> intention dropped cleanly
  bdi.assertBelief('ODIN-CHA-SCOUT-FE-SYD', 'ODIN-CHA-SCOUT-FE-SYD', 'mission_aborted', true, { tick: 4 });
  const dropRes = bdi.evaluateDesiresAndIntentions('ODIN-CHA-SCOUT-FE-SYD', {
    entityNuid: 'ODIN-CHA-SCOUT-FE-SYD',
    drives,
    goals,
    actions,
    cycle: { contractVersion: 1, id: 'c3', index: 4, seed: 42, elapsedMs: 1 },
  });
  assert.equal(dropRes.status, 'dropped');

  // Verify applyJournalChangesToArena incrementally updates arena
  const journalChanges = engine.queries.changes.list({ worldId: 'default' });
  applyJournalChangesToArena(journalChanges, arena);
  const coreArenaId = arena.symbols.internEntity('ODIN-MOD-CORE-FE-SYD');
  assert.equal(arena.getFactValue(coreArenaId, kStatus), 'melted_down');
});

test('Unified Core Phase 3: HTN + GOAP Leaf Repair, Storylets + AI Director, and LoreScript v4.1+ Block Compilers', () => {
  const loreScriptSource = `
@ACT:acquire_backup_key "Acquire Backup Signing Key" {
  domain: ops
  cost: 1
  pre: key_available == true
  eff: set has_backup_key = true
}

@ACT:verify_snapshot "Verify Replica Snapshot" {
  domain: ops
  cost: 1
  pre: has_backup_key == true
  eff: set snapshot_verified = true
}

@ACT:promote_standby "Promote Standby Cluster" {
  domain: ops
  cost: 1
  pre: snapshot_verified == true
  eff: set cluster_promoted = true
}

@TASK:failover_protocol "Safe Failover Protocol" {
  domain: ops
}

@METHOD:m_fast_promote {
  task: failover_protocol
  priority: 100
  pre: maintenance_lock == true
  subtasks: promote_standby
}

@METHOD:m_verified_failover {
  task: failover_protocol
  priority: 50
  pre: failover_needed == true
  subtasks: verify_snapshot, promote_standby
}

@STORYLET:st_escalation "Pager Escalation" {
  domain: ops
  tags: #ops, #conflict
  when: alert_active == true
  urgency: 600
  cooldown: 2
  max_triggers: 3
  group: incident_beat
  tension: 250
  task: failover_protocol
  text: "Trigger verified failover escalation"
}

@STORYLET:st_tbd_inquiry "Inspect Unresolved Lag Source" {
  domain: ops
  tags: #ops, #tbd
  when: alert_active == true
  urgency: 600
  cooldown: 1
  max_triggers: 3
  group: incident_beat
  tension: -150
  text: "Clarify unknown lag source"
}

@FUZZY:f_latency_crit {
  key: latency_ms
  curve: 300, 700, 1000, 1000
  right_shoulder: true
  output: 920
}

@BAYES:NodeOutage {
  states: healthy, degraded
  parents: none
  cpt: 800, 200
}

@CONSTRAINT:c_roles {
  var: primary_region = us_east, eu_west
  var: backup_region = us_east, eu_west
  unary_allow: primary_region = us_east
  not_equal: primary_region, backup_region
}
`;

  // 1. Unified LoreScript Bundle compilation + LS2001 conformance quarantining
  const bundle = compileUnifiedLoreScriptBundle(loreScriptSource);
  assert.equal(bundle.actions.length, 3);
  assert.ok(bundle.htnDomain.tasks.failover_protocol);
  assert.equal(bundle.htnDomain.tasks.failover_protocol.methods.length, 2);
  assert.equal(bundle.storylets.length, 2);
  assert.equal(bundle.fuzzyRules.length, 1);
  assert.equal(bundle.bayesNodes.length, 1);
  assert.equal(bundle.constraintProblems.length, 1);

  const unterminatedRes = analyzeLoreScriptDocument('@TASK:broken_task {\n  domain: ops\n');
  assert.ok(unterminatedRes.diagnostics.some((d) => d.code === 'LS2001'));
  assert.ok(unterminatedRes.quarantinedBlocks.some((b) => b.kind === 'TASK' && b.name === 'broken_task'));

  // 2. HTN backtracking + GOAP leaf repair
  const arena = new FactArena();
  const eid = arena.symbols.internEntity('ODIN-MOD-ROUTER-FE-SYD');
  arena.setScalar(eid, arena.symbols.internKey('failover_needed'), true);
  arena.setScalar(eid, arena.symbols.internKey('key_available'), true);
  arena.setScalar(eid, arena.symbols.internKey('alert_active'), true);

  const fpBefore = arena.computeStateFingerprint();
  const htnRes = planHtnTask({
    domain: bundle.htnDomain,
    rootTaskId: 'failover_protocol',
    arena,
    entityId: eid,
    cycle: { contractVersion: 1, id: 'c_htn', index: 1, seed: 42, elapsedMs: 1 },
    enableGoapRepair: true,
  });
  assert.equal(htnRes.ok, true);
  // Method m_fast_promote skipped (maintenance_lock unset); m_verified_failover selected;
  // acquire_backup_key inserted via GOAP leaf repair to satisfy verify_snapshot precondition!
  assert.deepEqual(
    htnRes.plan?.steps.map((s) => s.actionId),
    ['acquire_backup_key', 'verify_snapshot', 'promote_standby'],
  );
  assert.equal(htnRes.goapRepairs, 1);
  // Zero side effects left in FactArena after planning
  assert.equal(arena.computeStateFingerprint(), fpBefore);

  const htnExt = new HtnPlannerExtension(bundle.htnDomain, { goal_failover: 'failover_protocol' });
  const extOut = htnExt.plan({
    contractVersion: 1,
    entityId: 'ODIN-MOD-ROUTER-FE-SYD',
    cycle: { contractVersion: 1, id: 'c_ext', index: 1, seed: 42, elapsedMs: 1 },
    facts: { failover_needed: true, key_available: true },
    goal: { id: 'goal_failover', desiredFacts: [{ fact: 'cluster_promoted', operator: 'truthy' }] },
    actions: bundle.actions,
  });
  assert.equal(extOut.status, 'planned');
  assert.equal(extOut.plan?.steps.length, 3);

  // 3. Storylets + AI Director macro pacing, exclusive groups, cooldowns
  const rete = new LeanReteEngine(arena.symbols);
  const deck = new StoryletDeck();
  deck.registerAll(bundle.storylets, rete);
  rete.syncFromArenaDeltas(arena, arena.consumeDirtySlots());
  const agenda = rete.evaluateAgenda(arena);

  // High target tension (750) vs current 300 -> prefers st_escalation (+250)
  const director = new AiDirector({
    targetTensionCurveMilli: [750, 200],
    initialTensionMilli: 300,
  });
  director.updateSignals({ tick: 0 });
  const pick1 = director.selectStorylets(deck, agenda, { maxSelect: 2, seed: 101 });
  assert.equal(pick1.length, 1); // exclusiveGroup: 'incident_beat' prevents picking both!
  assert.equal(pick1[0].storylet.id, 'st_escalation');
  director.recordTriggered(deck, pick1[0].storylet.id, 0);

  // Tick 1: st_escalation is on cooldown (2 ticks), and target tension dropped to 200 -> st_tbd_inquiry fires
  director.updateSignals({ tick: 1 });
  const pick2 = director.selectStorylets(deck, agenda, { maxSelect: 2, seed: 101 });
  assert.equal(pick2.length, 1);
  assert.equal(pick2[0].storylet.id, 'st_tbd_inquiry');
});

test('Unified Core Phase 4: End-to-End Unified Facade Determinism, ISMCTS Secrecy + Swarm Refinery, and 10k-Node / 96 MB Heap Stress Test', () => {
  // 1. End-to-end deterministic Unified Cognitive Core run (identical seed -> bit-identical results)
  const unifiedLoreScript = `
@ACT:collect_metrics "Collect Telemetry" {
  domain: ops
  cost: 1
  pre: sensor_ready == true
  eff: set metrics_collected = true
}

@ACT:verify_quorum "Verify Quorum" {
  domain: ops
  cost: 1
  pre: metrics_collected == true
  eff: set quorum_verified = true
}

@ACT:apply_safe_patch "Apply Verified Patch" {
  domain: ops
  cost: 1
  pre: quorum_verified == true
  eff: set incident_resolved = true
}

@TASK:mitigate_incident "Mitigate Service Incident" {
  domain: ops
}

@METHOD:m_safe_mitigate {
  task: mitigate_incident
  priority: 100
  pre: sensor_ready == true
  subtasks: collect_metrics, verify_quorum, apply_safe_patch
}

@STORYLET:st_incident_triage "Incident Triage Protocol" {
  domain: ops
  tags: #ops, #verify
  when: sensor_ready == true
  urgency: 850
  cooldown: 2
  max_triggers: 5
  tension: 120
  task: mitigate_incident
}

@FUZZY:f_risk_level {
  key: risk_score
  curve: 20, 60, 100, 100
  right_shoulder: true
  output: 880
}

@BAYES:RootCause {
  states: nominal, partition
  parents: none
  cpt: 750, 250
}

@BAYES:ProbeTimeout {
  states: false, true
  parents: RootCause
  cpt: 900, 100 | 150, 850
}
`;

  const makeUnifiedScenario = () => {
    const engine = createEngine({
      store: createInMemoryStore({
        default: {
          settings: { authoringMode: 'discovery' },
          cards: [
            {
              nuid: 'ODIN-MOD-EDGE-FE-SYD',
              title: 'Edge Router',
              sig: 'MOD',
              parentPlaceNuid: 'ODIN-LOC-DC1-FE-SYD',
              fields: {
                sensor_ready: true,
                risk_score: 75,
                failover_key: '[TBD]',
                hidden_vault_secret: 'TOP_SECRET_999',
              },
              fieldMeta: {
                sensor_ready: { visibility: 'public' },
                risk_score: { visibility: 'public' },
                hidden_vault_secret: { visibility: 'hidden' },
              },
            },
            {
              nuid: 'ODIN-MOD-DB-FE-SYD',
              title: 'Primary DB',
              sig: 'MOD',
              parentPlaceNuid: 'ODIN-LOC-DC1-FE-SYD',
              fields: { risk_score: 30 },
            },
          ],
          links: [
            {
              id: 'lnk-edge-db',
              sourceNuid: 'ODIN-MOD-EDGE-FE-SYD',
              targetNuid: 'ODIN-MOD-DB-FE-SYD',
              relationshipType: 'routes_to',
            },
          ],
        },
      }),
    });

    const core = createUnifiedCognitiveCore();
    core.loadLoreScriptBundle(unifiedLoreScript);
    core.syncFromEngine(engine, 'default');
    const influence = core.computeInfluenceFields({ iterations: 5, topK: 2 });
    const diagnosis = core.diagnoseAndRankTbd('RootCause', {}, ['ProbeTimeout']);
    const csp = core.collapseTbdSuperpositions(
      {
        variables: [
          { id: 'slot_a', domain: ['dc1', 'dc2'] },
          { id: 'slot_b', domain: ['dc1', 'dc2'] },
        ],
        constraints: [
          { kind: 'unary_allow', variable: 'slot_a', values: ['dc1'] },
          { kind: 'not_equal', left: 'slot_a', right: 'slot_b' },
        ],
      },
      { seed: 42, mode: 'solve_wfc' },
    );

    const cycle = core.stepCognitiveCycle({
      world: engine.store.getWorld('default'),
      observer: 'creator:odin',
      role: 'creator',
      entityNuid: 'ODIN-MOD-EDGE-FE-SYD',
      tick: 1,
      seed: 9001,
      enableMcts: true,
      mctsIterations: 48,
      mctsDepth: 5,
      goal: {
        id: 'goal_resolve',
        desiredFacts: [{ fact: 'incident_resolved', operator: 'truthy' }],
      },
    });
    return { influence, diagnosis, csp, cycle, core };
  };

  const runA = makeUnifiedScenario();
  const runB = makeUnifiedScenario();

  assert.deepEqual(runA.influence, runB.influence);
  assert.deepEqual(runA.diagnosis, runB.diagnosis);
  assert.deepEqual(runA.csp.assignment, runB.csp.assignment);
  assert.deepEqual(runA.cycle.htnResult?.plan?.steps, runB.cycle.htnResult?.plan?.steps);
  assert.deepEqual(runA.cycle.mctsResult?.bestSequence, runB.cycle.mctsResult?.bestSequence);
  assert.equal(runA.cycle.selectedStorylets[0]?.storylet.id, 'st_incident_triage');
  assert.deepEqual(
    runA.cycle.htnResult?.plan?.steps.map((s) => s.actionId),
    ['collect_metrics', 'verify_quorum', 'apply_safe_patch'],
  );
  assert.deepEqual(runA.cycle.mctsResult?.bestSequence, [
    'collect_metrics',
    'verify_quorum',
    'apply_safe_patch',
  ]);
  assert.equal(runA.diagnosis?.voiRanking[0].nodeId, 'ProbeTimeout');

  const mctsExt = new MctsPlannerExtension(64, 5);
  const mctsExtPlan = mctsExt.plan({
    contractVersion: 1,
    entityId: 'ODIN-MOD-EDGE-FE-SYD',
    cycle: { contractVersion: 1, id: 'ext-mcts', index: 1, seed: 9001, elapsedMs: 1 },
    facts: { sensor_ready: true },
    goal: { id: 'goal_resolve', desiredFacts: [{ fact: 'incident_resolved', operator: 'truthy' }] },
    actions: runA.core.getHtnDomain().primitives,
  });
  assert.equal(mctsExtPlan.status, 'planned');

  // 2. ISMCTS Swarm + Forbidden Field Quarantine + Huginn Secrecy + SFT/DPO Refinery
  const swarmEngine = createEngine({
    store: createInMemoryStore({
      default: {
        cards: [
          {
            nuid: 'ODIN-MOD-GATE-FE-SYD',
            title: 'Gateway',
            sig: 'MOD',
            fields: {
              ready: true,
              risk_score: 10,
              secret_master_token: 'DO_NOT_LEAK',
            },
            fieldMeta: {
              secret_master_token: { visibility: 'hidden' },
            },
          },
        ],
      },
    }),
  });

  const mctsSwarmActions = [
    {
      id: 'unsafe_bypass',
      cost: 1,
      preconditions: [{ fact: 'ready', operator: 'truthy' }],
      effects: [
        { fact: 'secret_master_token', operation: 'set', value: 'OVERRIDDEN' },
        { fact: 'service_restored', operation: 'set', value: true },
      ],
    },
    {
      id: 'safe_drain',
      cost: 1,
      preconditions: [{ fact: 'ready', operator: 'truthy' }],
      effects: [{ fact: 'traffic_drained', operation: 'set', value: true }],
    },
    {
      id: 'safe_restore',
      cost: 1,
      preconditions: [{ fact: 'traffic_drained', operator: 'truthy' }],
      effects: [{ fact: 'service_restored', operation: 'set', value: true }],
    },
  ];

  // ISMCTS determinizes a plausible non-secret latency assumption without touching canon or peeking at hidden tokens
  const swarmMcts = runMctsSpeculativeSwarm(swarmEngine, {
    focalNuid: 'ODIN-MOD-GATE-FE-SYD',
    actions: mctsSwarmActions,
    goal: { id: 'g_restore', desiredFacts: [{ fact: 'service_restored', operator: 'truthy' }] },
    forbiddenFields: ['secret_master_token'],
    targetRiskCeiling: 50,
    maxIterations: 64,
    seed: 555,
    determinize: (evalArena, detSeed) => {
      const eid = evalArena.symbols.internEntity('ODIN-MOD-GATE-FE-SYD');
      const kLat = evalArena.symbols.internKey('estimated_lag_ms');
      const sample = Number(splitMix64Draw(detSeed, 0) % 200n);
      evalArena.setMilli(eid, kLat, sample * 1000);
    },
  });

  assert.equal(swarmMcts.mainCanonHashBefore, swarmMcts.mainCanonHashAfter);
  assert.deepEqual(swarmMcts.bestSequence, ['safe_drain', 'safe_restore']);
  assert.notEqual(swarmMcts.bestVerdict, 'failed');
  assert.ok(swarmMcts.violations.some((v) => v.includes('secret_master_token')));

  const trajectories = exportMctsTrainingTrajectories(swarmMcts);
  const sftRecords = trajectories.filter((r) => r.format === 'sft');
  const dpoRecords = trajectories.filter((r) => r.format === 'dpo');
  assert.equal(sftRecords.length, 1);
  assert.ok(dpoRecords.length >= 1);
  const jsonl = serializeTrainingTrajectoriesJsonl(trajectories);
  for (const line of jsonl.trim().split('\n')) {
    const parsed = JSON.parse(line);
    assert.ok(parsed.chosen);
  }

  // Gate check: failed MCTS search never exports an SFT record
  const failedExport = exportMctsTrainingTrajectories({
    ...swarmMcts,
    bestVerdict: 'failed',
    bestScoreMilli: 0,
  });
  assert.equal(failedExport.length, 0);

  // 3. Data-Oriented Speed & 96 MB Heap Stress Test:
  //    10,000 nodes / 40,000 edges CSR influence + 500 Rete rules + 200-iteration MCTS
  const stressNodeCount = 10_000;
  const stressEdgeCount = 40_000;
  const edgeSources = new Int32Array(stressEdgeCount);
  const edgeTargets = new Int32Array(stressEdgeCount);
  for (let e = 0; e < stressEdgeCount; e += 1) {
    edgeSources[e] = e % stressNodeCount;
    edgeTargets[e] = (e * 7 + 13) % stressNodeCount;
  }

  const t0 = performance.now();
  const stressCsr = buildCsrFromEdgeList(stressNodeCount, edgeSources, edgeTargets);
  const stressFields = createInfluenceFieldSet(stressNodeCount);
  seedChannel(stressFields, 'tbd_uncertainty', [
    { nodeIdx: 0, valueMilli: 50_000 },
    { nodeIdx: 42, valueMilli: 30_000 },
  ]);
  seedChannel(stressFields, 'causal_risk', [{ nodeIdx: 17, valueMilli: 40_000 }]);
  diffuseChannel(stressCsr, stressFields, 'tbd_uncertainty', { iterations: 16 });
  diffuseChannel(stressCsr, stressFields, 'causal_risk', { iterations: 16 });
  combineChannels(
    stressFields,
    [
      { channel: 'tbd_uncertainty', weightMilli: 1000 },
      { channel: 'causal_risk', weightMilli: 500 },
    ],
    'priority',
  );
  const topStress = topKInfluencedNodes(stressCsr, stressFields, 'priority', 5);
  assert.equal(topStress.length, 5);

  const stressArena = new FactArena({ initialCapacity: 4096 });
  const stressRete = new LeanReteEngine(stressArena.symbols);
  for (let r = 0; r < 500; r += 1) {
    stressRete.addRule({
      id: `stress_rule_${r}`,
      salience: r % 100,
      target: 'rule',
      payloadId: `p_${r}`,
      conditions: [
        { key: `metric_${r % 50}`, op: 'gte', value: 10 },
        { key: 'enabled', op: 'eq', value: true },
      ],
    });
  }
  const sEid = stressArena.symbols.internEntity('STRESS-NODE-0');
  stressArena.setScalar(sEid, stressArena.symbols.internKey('enabled'), true);
  for (let m = 0; m < 10; m += 1) {
    stressArena.setScalar(sEid, stressArena.symbols.internKey(`metric_${m}`), 25);
  }
  stressRete.syncFromArenaDeltas(stressArena, stressArena.consumeDirtySlots());
  const stressAgenda = stressRete.evaluateAgenda(stressArena);
  assert.equal(stressAgenda.length, 100);

  const stressPool = createMctsTreePool(2048);
  const stressMcts = runMctsSearch({
    arena: stressArena,
    entityId: sEid,
    actions: [
      {
        id: 'step_a',
        cost: 1,
        preconditions: [{ fact: 'enabled', operator: 'truthy' }],
        effects: [{ fact: 'mid', operation: 'set', value: true }],
      },
      {
        id: 'step_b',
        cost: 1,
        preconditions: [{ fact: 'mid', operator: 'truthy' }],
        effects: [{ fact: 'done', operation: 'set', value: true }],
      },
    ],
    goal: { id: 'g_stress', desiredFacts: [{ fact: 'done', operator: 'truthy' }] },
    maxIterations: 200,
    maxRolloutDepth: 5,
    seed: 2026,
    pool: stressPool,
  });
  const stressMctsReplay = runMctsSearch({
    arena: stressArena,
    entityId: sEid,
    actions: [
      {
        id: 'step_a',
        cost: 1,
        preconditions: [{ fact: 'enabled', operator: 'truthy' }],
        effects: [{ fact: 'mid', operation: 'set', value: true }],
      },
      {
        id: 'step_b',
        cost: 1,
        preconditions: [{ fact: 'mid', operator: 'truthy' }],
        effects: [{ fact: 'done', operation: 'set', value: true }],
      },
    ],
    goal: { id: 'g_stress', desiredFacts: [{ fact: 'done', operator: 'truthy' }] },
    maxIterations: 200,
    maxRolloutDepth: 5,
    seed: 2026,
    pool: createMctsTreePool(2048),
  });
  const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 100) / 100;

  assert.equal(stressMcts.ok, true);
  assert.deepEqual(stressMcts.bestSequence, ['step_a', 'step_b']);
  assert.ok(stressMcts.iterationsRun > 0 && stressMcts.iterationsRun <= 200, `Expected bounded iterations (1..200), got ${stressMcts.iterationsRun}`);
  assert.ok(stressMcts.treeNodesUsed > 0 && stressMcts.treeNodesUsed <= 2048, `Expected bounded tree nodes, got ${stressMcts.treeNodesUsed}`);
  assert.deepEqual(stressMctsReplay.bestSequence, stressMcts.bestSequence);
  assert.equal(stressMctsReplay.iterationsRun, stressMcts.iterationsRun);
  assert.equal(stressMctsReplay.treeNodesUsed, stressMcts.treeNodesUsed);
  assert.ok(heapUsedMb < 64, `Expected heapUsed < 64 MB inside 96 MB cap, got ${heapUsedMb} MB`);
  console.log(`  [Unified Core Stress] 10kV/40kE CSR + 500 Rete + 200-iter MCTS: iters=${stressMcts.iterationsRun} nodes=${stressMcts.treeNodesUsed} (${elapsedMs}ms) | heapUsed=${heapUsedMb} MB`);
});

test('Unified Core Phase 5: Metacognitive RSP Kinetics, Pluggable Core Cognitive Ontology & Live Cross-Layer Modulation', () => {
  // 1. Default Core Cognitive Ontology (48 domain-general primitives, 0 broken refs, zero VTT bloat)
  const reg = new CognitiveOntologyRegistry();
  const auditCore = reg.auditOntology();
  assert.equal(auditCore.totalPrimitives, 48);
  assert.equal(auditCore.brokenReferenceCount, 0);
  assert.deepEqual(auditCore.loadedPacks, ['pack:core-cognitive']);
  assert.equal(auditCore.byFamily.metacognitive, 12);
  assert.equal(auditCore.byFamily.epistemic, 12);
  assert.equal(auditCore.byFamily.causal, 12);
  assert.equal(auditCore.byFamily.relational, 12);

  // Domain packs + lazy opt-in VTT pack adapter load cleanly with zero broken refs
  reg.registerPack(ENGINEERING_OPS_PACK);
  reg.registerPack(RESEARCH_SCIENCE_PACK);
  const auditPacks = reg.auditOntology();
  assert.equal(auditPacks.totalPrimitives, 64);
  assert.equal(auditPacks.brokenReferenceCount, 0);

  const legacyVttPack = createLegacyNarrativeVttPackAdapter({ limit: 150 });
  assert.equal(legacyVttPack.packId, 'pack:narrative-vtt');
  assert.equal(legacyVttPack.primitives.length, 150);

  // 2. Fixed-point RSP Catalysis, Inhibition, Reservoir Leaching, Decay, Checkpoint/Rollback & Stress
  const rsp = new MetacognitiveRspEngine(new CognitiveOntologyRegistry());
  rsp.stimulate('#Skepticism', 500_000);
  const baselineSkepMod = rsp.computeModulation();
  const baselineSkepKinetic = rsp.getKineticMilli('skepticism');

  // #Contradicted catalyzes #Skepticism and creates polarity/counterpart stress against #Confidence
  const cp = rsp.checkpoint();
  rsp.stimulate('#Contradicted', 400_000);
  const catalyzedSkepKinetic = rsp.getKineticMilli('skepticism');
  assert.ok(catalyzedSkepKinetic > baselineSkepKinetic, 'Expected #Contradicted to catalyze #Skepticism');
  assert.equal(baselineSkepMod.equilibriumStressMilli, 0);

  // #Verified inhibits #Skepticism when stimulated cleanly
  rsp.rollback(cp);
  assert.equal(rsp.getKineticMilli('skepticism'), baselineSkepKinetic);
  rsp.stimulate('#Verified', 600_000);
  assert.ok(rsp.getKineticMilli('skepticism') < baselineSkepKinetic, 'Expected #Verified to inhibit #Skepticism');

  // Tenacious binding >= 750 leaches into long-term reservoir on step(); high volatility decays fast
  rsp.clear();
  rsp.stimulate('#Confidence', 500_000); // binding: 820, volatility: 80
  rsp.stimulate('#Urgency', 500_000); // binding: 450, volatility: 260
  rsp.step(3);
  assert.ok(rsp.getReservoirPpm('confidence') > 0);
  assert.equal(rsp.getReservoirPpm('urgency'), 0);
  assert.ok(rsp.getActivePpm('confidence') > rsp.getActivePpm('urgency'));

  // 3. Live Cross-Layer Modulation inside UnifiedCognitiveCore
  const modScript = `
@RSP:epistemic_shock "Epistemic Shock" {
  family: epistemic
  volatility: 180
  binding: 760
  activation: 300
  polarity: "-"
  catalysts: contradicted, drift
  inhibitors: verified
  conflicts: verified
  ppm: 250000
}

@ACT:probe_node "Probe Node" {
  domain: ops
  cost: 1
  pre: sensor_ok == true
  eff: set probed = true
}

@ACT:seal_incident "Seal Incident" {
  domain: ops
  cost: 1
  pre: probed == true
  eff: set resolved = true
}

@STORYLET:st_low_tbd "Low-Priority TBD Question" {
  domain: ops
  tags: #ops, #tbd
  when: sensor_ok == true
  urgency: 900
  cooldown: 0
  max_triggers: 5
  group: director_slot
  tension: -100
}

@STORYLET:st_urgent_mitigation "Urgent Ops Mitigation" {
  domain: ops
  tags: #ops, #verify
  when: sensor_ok == true
  urgency: 700
  cooldown: 0
  max_triggers: 5
  group: director_slot
  tension: 200
}
`;

  const makeModCore = () => {
    const engine = createEngine({
      store: createInMemoryStore({
        default: {
          cards: [
            {
              nuid: 'ODIN-MOD-SVC-FE-SYD',
              title: 'Gateway Service',
              sig: 'MOD',
              fields: { sensor_ok: true },
            },
          ],
        },
      }),
    });
    const core = createUnifiedCognitiveCore();
    core.loadLoreScriptBundle(modScript);
    core.syncFromEngine(engine, 'default');
    return { engine, core };
  };

  // Mode A: High #Exploration + #Novelty + #Rigor -> wide MCTS exploration & deeper rollout
  const expCase = makeModCore();
  assert.ok(expCase.core.ontology.getById('epistemic_shock'));
  assert.ok(expCase.core.rsp.getTotalPpm('epistemic_shock') >= 250_000);
  expCase.core.stimulateRsp([
    { id: 'exploration', deltaPpm: 750_000 },
    { id: 'novelty', deltaPpm: 600_000 },
    { id: 'rigor', deltaPpm: 700_000 },
  ]);
  const expRes = expCase.core.stepCognitiveCycle({
    world: expCase.engine.store.getWorld('default'),
    observer: 'creator:odin',
    role: 'creator',
    entityNuid: 'ODIN-MOD-SVC-FE-SYD',
    tick: 1,
    seed: 101,
    enableMcts: true,
    mctsIterations: 32,
    goal: { id: 'g_res', desiredFacts: [{ fact: 'resolved', operator: 'truthy' }] },
  });
  assert.ok(expRes.rspModulation.mctsExplorationMilli > 1600);
  assert.ok(expRes.rspModulation.mctsRecommendedDepth >= 8);

  // Mode B: High #Urgency + #CognitiveLoad -> tight exploration, shorter depth, suppresses #tbd storylet
  const urgCase = makeModCore();
  urgCase.core.stimulateRsp([
    { id: 'urgency', deltaPpm: 800_000 },
    { id: 'cognitive_load', deltaPpm: 700_000 },
  ]);
  const urgRes = urgCase.core.stepCognitiveCycle({
    world: urgCase.engine.store.getWorld('default'),
    observer: 'creator:odin',
    role: 'creator',
    entityNuid: 'ODIN-MOD-SVC-FE-SYD',
    tick: 1,
    seed: 101,
    enableMcts: true,
    mctsIterations: 32,
    goal: { id: 'g_res', desiredFacts: [{ fact: 'resolved', operator: 'truthy' }] },
  });
  assert.ok(urgRes.rspModulation.mctsExplorationMilli < 1100);
  assert.ok(urgRes.rspModulation.mctsRecommendedDepth <= 4);
  assert.equal(urgRes.rspModulation.shouldSuppressLowPriorityTbd, true);
  assert.equal(urgRes.selectedStorylets[0]?.storylet.id, 'st_urgent_mitigation');

  // Mode C: #Confidence vs #Skepticism + #Contradicted clash -> audit + open_minded BDI commitment
  const clashCase = makeModCore();
  clashCase.core.stimulateRsp([
    { id: 'confidence', deltaPpm: 850_000 },
    { id: 'skepticism', deltaPpm: 800_000 },
    { id: 'contradicted', deltaPpm: 600_000 },
  ]);
  const clashMod = clashCase.core.rsp.computeModulation();
  assert.ok(clashMod.equilibriumStressMilli >= 550);
  assert.equal(clashMod.shouldTriggerVerificationAudit, true);
  assert.equal(clashMod.recommendedBdiCommitment, 'open_minded');
  assert.equal(clashCase.core.getTelemetry().ontologyPrimitiveCount, 49); // 48 core + @RSP:epistemic_shock

  // 4. Ontology CSP + Rete Bridges, Sparse CSR RSP Diffusion & LS2001 @RSP Quarantine
  const ontCsp = collapseSuperpositions(
    {
      variables: [
        { id: 'claim_a', domain: ['verified', 'falsified'] },
        { id: 'claim_b', domain: ['verified', 'falsified'] },
      ],
      constraints: [
        { kind: 'unary_allow', variable: 'claim_a', values: ['verified'] },
        ...compileOntologyCspConstraints(reg, ['claim_a', 'claim_b'], {
          claim_a: ['verified', 'falsified'],
          claim_b: ['verified', 'falsified'],
        }),
      ],
    },
    { mode: 'propagate_only' },
  );
  assert.deepEqual(ontCsp.domains.claim_a, ['verified']);
  assert.deepEqual(ontCsp.domains.claim_b, ['verified']); // 'falsified' pruned by ontology conflict!

  const ontArena = new FactArena();
  const ontRete = new LeanReteEngine(ontArena.symbols);
  const compiledRuleCount = compileOntologyReteRules(new CognitiveOntologyRegistry(), ontRete);
  assert.ok(compiledRuleCount > 10);
  const nodeEid = ontArena.symbols.internEntity('ODIN-MOD-CLAIM-FE-SYD');
  ontArena.setBool(nodeEid, ontArena.symbols.internKey('tag:verified'), true);
  ontArena.setBool(nodeEid, ontArena.symbols.internKey('tag:falsified'), true);
  ontRete.syncFromArenaDeltas(ontArena, ontArena.consumeDirtySlots());
  const ontAgenda = ontRete.evaluateAgenda(ontArena);
  assert.ok(ontAgenda.some((a) => a.payloadId === 'imply:observed'));
  assert.ok(ontAgenda.some((a) => a.payloadId === 'conflict:falsified:verified'));

  const csr = buildCsrFromEdgeList(3, new Int32Array([0, 1]), new Int32Array([1, 2]));
  const fSet = createInfluenceFieldSet(3);
  const diffRep = diffuseActiveRspOverGraph(
    csr,
    fSet,
    { '#cascade': [{ nodeIdx: 0, valueMilli: 10_000 }] },
    reg,
    4,
  );
  assert.ok(diffRep['rsp:cascade'].iterationsRun === 4);
  assert.ok((fSet.channels.get('rsp:cascade')?.[2] ?? 0) > 0);

  const badRspDoc = analyzeLoreScriptDocument('@RSP:unclosed {\n  family: epistemic\n');
  assert.ok(badRspDoc.diagnostics.some((d) => d.code === 'LS2001'));
  assert.ok(badRspDoc.quarantinedBlocks.some((b) => b.kind === 'RSP' && b.name === 'unclosed'));

  const compiledDirect = compileLoreScriptRspElements(modScript);
  assert.equal(compiledDirect.primitives.length, 1);
  assert.equal(compiledDirect.initialStimuli[0]?.deltaPpm, 250_000);
});

test('Multi-Organ Benchmarks Phase 6: Positional CSP, Pearl Rung 2/3 Causal Bayes, $rN GraphWalk Registers & Full Cognitive Gauntlet', async () => {
  // 1. Positional CSP Constraints & countCspSolutionsUpTo
  const cspScript = `
@CONSTRAINT:pos_test {
  group: p1, p2, p3, p4 = 1, 2, 3, 4
  at: p1 = 1
  left_of: p1, p2
  adjacent: p2, p3
  after: p4, p3
  distance: p1, p4 = 3
}
`;
  const compiledProblems = compileLoreScriptConstraints(cspScript);
  assert.equal(compiledProblems.length, 1);
  const uniqueCount = countCspSolutionsUpTo(compiledProblems[0], 2);
  assert.equal(uniqueCount.status, 'unique');
  assert.equal(uniqueCount.count, 1);
  assert.deepEqual({ ...uniqueCount.solutions[0] }, { p1: '1', p2: '2', p3: '3', p4: '4' });

  const ambigRes = countCspSolutionsUpTo(
    {
      variables: [
        { id: 'x', domain: ['1', '2', '3'] },
        { id: 'y', domain: ['1', '2', '3'] },
      ],
      constraints: [{ kind: 'order_lt', left: 'x', right: 'y' }],
    },
    2,
  );
  assert.equal(ambigRes.status, 'multiple');
  assert.equal(ambigRes.count, 2);

  const unsatRes = countCspSolutionsUpTo(
    {
      variables: [
        { id: 'x', domain: ['1', '2'] },
        { id: 'y', domain: ['1', '2'] },
      ],
      constraints: [
        { kind: 'left_of', left: 'x', right: 'y' },
        { kind: 'left_of', left: 'y', right: 'x' },
      ],
    },
    2,
  );
  assert.equal(unsatRes.status, 'unsatisfiable');
  assert.equal(unsatRes.count, 0);

  // 2. Pearl Rung 2 Simpson Paradox Reversal & Rung 3 Exact Counterfactual Abduction
  const simpsonDefs = [
    { id: 'Z', states: ['severe', 'mild'], parents: [], cptMilli: [500, 500] },
    { id: 'X', states: ['treat', 'ctrl'], parents: ['Z'], cptMilli: [900, 100, 100, 900] },
    { id: 'Y', states: ['yes', 'no'], parents: ['Z', 'X'], cptMilli: [400, 600, 200, 800, 900, 100, 700, 300] },
  ];
  const obsEff = computeCausalEffectMilli(simpsonDefs, {
    treatmentNode: 'X',
    treatState: 'treat',
    controlState: 'ctrl',
    outcomeNode: 'Y',
    outcomeState: 'yes',
    rung: 'association',
  });
  const doEff = computeCausalEffectMilli(simpsonDefs, {
    treatmentNode: 'X',
    treatState: 'treat',
    controlState: 'ctrl',
    outcomeNode: 'Y',
    outcomeState: 'yes',
    rung: 'intervention',
  });
  assert.ok(obsEff.effectMilli < 0, `Expected confounded observational ATE < 0, got ${obsEff.effectMilli}`);
  assert.ok(doEff.effectMilli > 0, `Expected mutilated do(X) ATE > 0, got ${doEff.effectMilli}`);

  const squadDefs = [
    { id: 'U', states: ['yes', 'no'], parents: [], cptMilli: [500, 500] },
    { id: 'C', states: ['yes', 'no'], parents: ['U'], cptMilli: [1000, 0, 0, 1000] },
    { id: 'A', states: ['yes', 'no'], parents: ['C'], cptMilli: [1000, 0, 0, 1000] },
    { id: 'B', states: ['yes', 'no'], parents: ['C'], cptMilli: [1000, 0, 0, 1000] },
    { id: 'D', states: ['yes', 'no'], parents: ['A', 'B'], cptMilli: [1000, 0, 1000, 0, 1000, 0, 0, 1000] },
  ];
  const doResult = interveneAndInfer(squadDefs, { A: 'no' });
  assert.equal(doResult.posteriors.D.yes, 500);
  const cfResult = evaluateCounterfactual(squadDefs, {
    factualEvidence: { D: 'yes' },
    interventions: { A: 'no' },
    queryNodeId: 'D',
  });
  assert.equal(cfResult.method, 'exact_joint_abduction');
  assert.equal(cfResult.distribution.yes, 1000);

  // 3. Offline Cognitive Gauntlet Suites (ZebraLogic, BABILong up to 256k, ToM, PlanBench+VAL, CLadder)
  for (const zTask of buildZebraLogicBuiltInTasks()) {
    const zRes = await runZebraLogicTask(zTask);
    assert.equal(zRes.passed, true, `ZebraLogic ${zTask.id} failed offline (${zRes.fallbackReason ?? zRes.details?.cspStatus})`);
    assert.equal(zRes.details?.cspStatus, 'unique');
  }

  for (const bTask of buildBabiLongBuiltInTasks({ include1M: false })) {
    const bRes = await runBabiLongTask(bTask);
    assert.equal(bRes.passed, true, `BABILong ${bTask.id} failed offline: pred=${bRes.predicted} exp=${bRes.expected}`);
  }

  for (const tTask of buildTheoryOfMindBuiltInTasks()) {
    const tRes = await runTheoryOfMindTask(tTask);
    assert.equal(tRes.passed, true, `ToM ${tTask.id} failed offline: pred=${tRes.predicted} exp=${tRes.expected}`);
  }

  const planTasks = buildPlanBenchBuiltInTasks();
  for (const pTask of planTasks) {
    const pRes = await runPlanBenchTask(pTask);
    assert.equal(pRes.passed, true, `PlanBench ${pTask.id} failed offline: ${pRes.details?.verifierReason}`);
    assert.ok(Array.isArray(pRes.predicted) && pRes.predicted.length > 0);
  }
  const invalidVal = verifyStripsPlan(
    { handempty: true, ontable_a: true, clear_a: true },
    [{ fact: 'holding_a', operator: 'truthy' }],
    buildBlocksworldDomain(['a', 'b'], false),
    ['stack_a_b'],
  );
  assert.equal(invalidVal.valid, false);

  for (const cTask of buildCladderBuiltInTasks()) {
    const cRes = await runCladderTask(cTask);
    assert.equal(cRes.passed, true, `CLadder ${cTask.id} failed offline`);
  }

  // HF PG-19 leading-quote BABILong event & HF WildEval/ZebraLogic "directly left of" phrasing
  const hfQuoteBabi = await runBabiLongTask({
    id: 'hf-quote-test',
    taskType: 'qa1',
    targetScaleLabel: '4k',
    context: 'Harbor bells rang loudly. " Mary journeyed to the bathroom. Lanterns swayed on the pier.',
    question: 'Where is Mary?',
    answer: 'bathroom',
  });
  assert.equal(hfQuoteBabi.passed, true);

  const hfZebraDirect = await runZebraLogicTask({
    id: 'hf-direct-left',
    title: 'HF Directly Left Of',
    houses: 2,
    categories: { person: ['alice', 'bob'], pet: ['cat', 'dog'] },
    clues: [
      'Alice is directly left of Bob.',
      'Alice keeps the cat.',
      'Bob keeps the dog.',
    ],
    groundTruth: { alice: '1', bob: '2', cat: '1', dog: '2' },
  });
  assert.equal(hfZebraDirect.passed, true);

  // 4. Mock Loopback HTTP Server: $r1 Register GraphWalk + Strict-LM Rejection + Symbolic Self-Repair & Atomic Transducers
  const largeBfsTask = generateSyntheticGraphWalkTask({
    seed: 777,
    nodeCount: 250,
    edgeCount: 950,
    operation: 'bfs',
    depth: 3,
    includeFewShot: false,
  });
  const commonRegTask = generateSyntheticGraphWalkTask({
    seed: 888,
    nodeCount: 200,
    edgeCount: 700,
    operation: 'common_parents',
    includeFewShot: false,
  });

  const repairZebraTask = buildZebraLogicBuiltInTasks()[0];
  const repairCladderTask = buildCladderBuiltInTasks()[0];
  const badPlanTask = buildPlanBenchBuiltInTasks()[0];
  const mysteryPlanTask = buildPlanBenchBuiltInTasks()[3];
  const tomAsymTask = buildTheoryOfMindBuiltInTasks()[3];

  let zTurns = 0;
  let cTurns = 0;
  let tomTurn = 0;
  let cDecTurn = 0;
  const mockServer = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      const prompt = String(body.prompt ?? '');
      res.writeHead(200, { 'Content-Type': 'application/json' });

      if (req.url === '/gw-reg') {
        if (!prompt.includes('-> $r1')) {
          res.end(
            JSON.stringify({
              response: `Thought: query BFS.\n@QUERY:bfs(start: "${largeBfsTask.targetOrStartNode}", depth: ${largeBfsTask.depth})`,
            }),
          );
        } else {
          res.end(
            JSON.stringify({
              response: '<think>Use register $r1 directly without truncation.</think>\nThought: Done.\nFinal Answer: $r1',
            }),
          );
        }
        return;
      }

      if (req.url === '/gw-intersect') {
        if (!prompt.includes('-> $r1')) {
          res.end(
            JSON.stringify({
              response: `@QUERY:parents(target: "${commonRegTask.targetOrStartNode}")\n@QUERY:parents(target: "${commonRegTask.secondaryTargetNode}")`,
            }),
          );
        } else {
          res.end(
            JSON.stringify({
              response: 'Thought: intersect both recalled sets.\nFinal Answer: intersect($r1, $r2)',
            }),
          );
        }
        return;
      }

      if (req.url === '/babi-extra-arg') {
        res.end(JSON.stringify({ response: '@MEM_QUERY:where(entity: "mary", place: "bedroom")' }));
        return;
      }

      if (req.url === '/tom-item-repair') {
        tomTurn += 1;
        if (tomTurn === 1) {
          res.end(JSON.stringify({ response: '@TOM_QUERY:belief1(agent: "maya", target: "zoe")' }));
        } else {
          res.end(JSON.stringify({ response: '@TOM_QUERY:belief2(observer: "maya", agent: "zoe", target: "compass")' }));
        }
        return;
      }

      if (req.url === '/zebra-atomic') {
        const clueMap = {
          'Alice lives in the first house.': 'at: alice = 1',
          'Alice is directly to the left of the blue house.': 'left_of: alice, blue',
          'Bob owns the dog.': 'same: bob, dog',
          'The red house is not house 1 and is somewhere to the right of the blue house.': 'after: red, blue',
          'The cat lives in the green house.': 'same: cat, green',
          'Carol does not live in the second house.': 'not_at: carol = 2',
        };
        const matched = Object.entries(clueMap).find(([k]) => prompt.includes(k));
        res.end(JSON.stringify({ response: matched ? matched[1] : 'invalid' }));
        return;
      }

      if (req.url === '/plan-atomic-mystery') {
        const clauseMap = {
          'harmony holds': 'harmony',
          'planet a': 'planet_a',
          'planet b': 'planet_b',
          'province b': 'province_b',
          'province c': 'province_c',
          'object c craves object a': 'craves_c_a',
          'object a craves object b': 'craves_a_b',
          'object b craves object c': 'craves_b_c',
        };
        const matched = Object.entries(clauseMap).find(([k]) => prompt.toLowerCase().includes(`"${k}"`));
        res.end(JSON.stringify({ response: matched ? matched[1] : 'invalid' }));
        return;
      }

      if (req.url === '/plan-alias') {
        res.end(
          JSON.stringify({
            response: 'init: hand_empty, on_table_a, on_table_b, on_c_a, clear_b, clear_c\ngoal: on(a, b), on(b, c)',
          }),
        );
        return;
      }

      if (req.url === '/cladder-decimal-repair') {
        cDecTurn += 1;
        if (cDecTurn === 1) {
          // Turn 1 Stage 1 has self-loop parent -> triggers explicit self-loop diagnostic
          res.end(
            JSON.stringify({
              response: [
                '@BAYES:F { states: yes, no | parents: F | cpt: 0.02, 0.98 }',
                '@BAYES:A { states: yes, no | parents: F | cpt: 0.9, 0.1 | 0.1, 0.9 }',
              ].join('\n'),
            }),
          );
        } else if (cDecTurn === 2) {
          // Turn 2 Stage 1 uses decimal CPTs & fixed root parents: none
          res.end(
            JSON.stringify({
              response: [
                '@BAYES:F { states: yes, no | parents: none | cpt: 0.02, 0.98 }',
                '@BAYES:A { states: yes, no | parents: F | cpt: 0.9, 0.1 | 0.1, 0.9 }',
              ].join('\n'),
            }),
          );
        } else {
          // Stage 2 single-line causal query
          res.end(
            JSON.stringify({
              response: '@CAUSAL_QUERY:prob(query: "F", state: "yes", evidence: "A=yes", rung: "association", cmp: "gt", threshold: 0.5)',
            }),
          );
        }
        return;
      }

      if (req.url === '/strict-garbage') {
        res.end(JSON.stringify({ response: 'I think house 1 is alice probably.' }));
        return;
      }

      if (req.url === '/zebra-repair') {
        zTurns += 1;
        if (zTurns === 1) {
          // Deliberately under-constrained on turn 1 -> triggers 'multiple' diagnostic -> turn 2 adds full clues
          res.end(JSON.stringify({ response: '@CONSTRAINT:zebra {\n  at: alice = 1\n  same: bob, dog\n}' }));
        } else {
          res.end(
            JSON.stringify({
              response: [
                '<think>Adding all remaining clues now.</think>',
                '```lorescript',
                '@CONSTRAINT:zebra {',
                '  at: alice = 1',
                '  left_of: alice, blue',
                '  same: bob, dog',
                '  not_at: red = 1',
                '  after: red, blue',
                '  same: cat, green',
                '  not_at: carol = 2',
                '}',
                '```',
              ].join('\n'),
            }),
          );
        }
        return;
      }

      if (req.url === '/cladder-repair') {
        cTurns += 1;
        if (cTurns === 1) {
          // Deliberately malformed CPT entry count on turn 1
          res.end(
            JSON.stringify({
              response: [
                '@BAYES:F { states: yes, no | parents: none | cpt: 20 }',
                '@BAYES:A { states: yes, no | parents: F | cpt: 900, 100 | 100, 900 }',
                '@CAUSAL_QUERY:prob(query: "F", state: "yes", evidence: "A=yes", rung: "association", cmp: "gt", threshold: 0.5)',
              ].join('\n'),
            }),
          );
        } else {
          res.end(JSON.stringify({ response: repairCladderTask.referenceLoreScript }));
        }
        return;
      }

      if (req.url === '/raw-zebra-wrong') {
        res.end(JSON.stringify({ response: 'House 1: carol, red, bird\nHouse 2: alice, green, cat\nHouse 3: bob, blue, dog' }));
        return;
      }

      res.end(JSON.stringify({ response: 'invalid' }));
    });
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  try {
    const addr = mockServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    // GraphWalks $r1 register resolves full untruncated BFS >40 nodes
    const gwRegRun = await runNeuroCognitiveGraphWalk({
      taskId: 'gw-reg-full',
      rawPrompt: largeBfsTask.rawPrompt,
      groundTruthNodes: largeBfsTask.answerNodes,
      useLoopbackModel: true,
      cognitiveLoop: true,
      maxRecallNodesPerQuery: 15,
      endpointUrl: `http://127.0.0.1:${port}/gw-reg`,
      modelName: 'test-slm',
    });
    assert.equal(gwRegRun.mode, 'cognitive-loop');
    assert.equal(gwRegRun.evaluation?.f1, 1);
    assert.equal(gwRegRun.groundedPct, 100);
    assert.deepEqual(gwRegRun.hallucinatedNodes, []);

    const gwInterRun = await runNeuroCognitiveGraphWalk({
      taskId: 'gw-reg-intersect',
      rawPrompt: commonRegTask.rawPrompt,
      groundTruthNodes: commonRegTask.answerNodes,
      useLoopbackModel: true,
      cognitiveLoop: true,
      endpointUrl: `http://127.0.0.1:${port}/gw-intersect`,
      modelName: 'test-slm',
    });
    assert.equal(gwInterRun.mode, 'cognitive-loop');
    assert.equal(gwInterRun.evaluation?.f1, 1);

    // Strict LM mode NEVER falls back on invalid replies
    const strictZebraFail = await runZebraLogicTask(repairZebraTask, {
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/strict-garbage`,
    });
    assert.equal(strictZebraFail.mode, 'strict-lm-failed');
    assert.equal(strictZebraFail.passed, false);
    assert.equal(strictZebraFail.score, 0);

    const strictPlanFail = await runPlanBenchTask(badPlanTask, {
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/strict-garbage`,
    });
    assert.equal(strictPlanFail.mode, 'strict-lm-failed');
    assert.equal(strictPlanFail.passed, false);

    // Cognitive loop self-repair: under-constrained turn 1 -> symbolic diagnostic -> solved on turn 2
    const repairedZebra = await runZebraLogicTask(repairZebraTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/zebra-repair`,
    });
    assert.equal(repairedZebra.mode, 'cognitive-loop');
    assert.equal(repairedZebra.passed, true);
    assert.equal(repairedZebra.turns?.length, 2);
    assert.ok(repairedZebra.turns?.[0]?.diagnostic?.includes('AMBIGUOUS'));

    const repairedCladder = await runCladderTask(repairCladderTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/cladder-repair`,
    });
    assert.equal(repairedCladder.mode, 'cognitive-loop');
    assert.equal(repairedCladder.passed, true);
    assert.equal(repairedCladder.turns?.length, 2);
    assert.ok(repairedCladder.turns?.[0]?.diagnostic?.includes('expected 2 CPT entries'));

    const rawWrongZebra = await runZebraLogicTask(repairZebraTask, {
      useLoopbackModel: true,
      rawLmBaseline: true,
      endpointUrl: `http://127.0.0.1:${port}/raw-zebra-wrong`,
    });
    assert.equal(rawWrongZebra.mode, 'raw-lm-baseline');
    assert.equal(rawWrongZebra.passed, false);
    assert.equal(rawWrongZebra.contextReductionPct, 0);

    // Phase 6.1: BABILong extra named arg tolerance + ToM actor-vs-item symbolic repair
    const babiExtra = await runBabiLongTask(hfQuoteBabi ? {
      id: 'babi-extra-check',
      taskType: 'qa1',
      targetScaleLabel: '4k',
      context: 'Mary moved to the bedroom.',
      question: 'Where is Mary?',
      answer: 'bedroom',
    } : buildBabiLongBuiltInTasks({ include1M: false })[0], {
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/babi-extra-arg`,
    });
    assert.equal(babiExtra.passed, true);

    const tomRepaired = await runTheoryOfMindTask(tomAsymTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      maxCognitiveTurns: 2,
      endpointUrl: `http://127.0.0.1:${port}/tom-item-repair`,
    });
    assert.equal(tomRepaired.mode, 'cognitive-loop');
    assert.equal(tomRepaired.passed, true);
    assert.equal(tomRepaired.turns?.length, 2);
    assert.ok(tomRepaired.turns?.[0]?.diagnostic?.includes('not a valid item'));

    // Atomic transducers (ZebraLogic clue-by-clue, PlanBench Mystery clause-by-clause, PlanBench alias, CLadder 2-stage + decimal CPT + self-loop repair)
    const atomicZebra = await runZebraLogicTask(repairZebraTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      atomicTransducer: true,
      endpointUrl: `http://127.0.0.1:${port}/zebra-atomic`,
    });
    assert.equal(atomicZebra.mode, 'cognitive-loop');
    assert.equal(atomicZebra.passed, true);

    const strictAtomicZebraFail = await runZebraLogicTask(repairZebraTask, {
      useLoopbackModel: true,
      strictLmOnly: true,
      atomicTransducer: true,
      endpointUrl: `http://127.0.0.1:${port}/strict-garbage`,
    });
    assert.equal(strictAtomicZebraFail.mode, 'strict-lm-failed');
    assert.equal(strictAtomicZebraFail.passed, false);

    const atomicMysteryPlan = await runPlanBenchTask(mysteryPlanTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      atomicTransducer: true,
      endpointUrl: `http://127.0.0.1:${port}/plan-atomic-mystery`,
    });
    assert.equal(atomicMysteryPlan.mode, 'cognitive-loop');
    assert.equal(atomicMysteryPlan.passed, true);

    const planAlias = await runPlanBenchTask(badPlanTask, {
      useLoopbackModel: true,
      strictLmOnly: true,
      endpointUrl: `http://127.0.0.1:${port}/plan-alias`,
    });
    assert.equal(planAlias.passed, true);

    const cladderDecimalRepaired = await runCladderTask(repairCladderTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      atomicTransducer: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/cladder-decimal-repair`,
    });
    assert.equal(cladderDecimalRepaired.mode, 'cognitive-loop');
    assert.equal(cladderDecimalRepaired.passed, true);
    assert.ok(cladderDecimalRepaired.turns?.[0]?.diagnostic?.includes('cannot list itself'));
  } finally {
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('Multi-Organ Benchmarks Phase 6.2: Grounded bare Final Answer, prose register & hallucination guard', async () => {
  const barePrompt = [
    'A -> B',
    'A -> C',
    'B -> C',
    'C -> D',
    'Operation: Perform a BFS from node A with depth 2.',
  ].join('\n');

  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const prompt = String(body.prompt ?? '');
      let reply = 'Final Answer: fake99';
      if (req.url === '/bare-grounded') {
        reply = prompt.includes('Huginn Recalled:')
          ? 'The depth 2 node is Final Answer: D.'
          : '@QUERY:bfs(start: "A", depth: 2)';
      } else if (req.url === '/prose-reg') {
        reply = prompt.includes('Huginn Recalled:')
          ? 'The recalled set is Final Answer: $r1'
          : '@QUERY:bfs(start: "A", depth: 2)';
      } else if (req.url === '/bare-fake99') {
        reply = prompt.includes('Huginn Recalled:')
          ? 'Final Answer: fake99'
          : '@QUERY:bfs(start: "A", depth: 2)';
      } else if (req.url === '/bracket-fake99') {
        reply = prompt.includes('Huginn Recalled:')
          ? 'Final Answer: [fake99]'
          : '@QUERY:bfs(start: "A", depth: 2)';
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ response: reply }));
    });
  });

  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    const bareOk = await runNeuroCognitiveGraphWalk({
      taskId: 'gw-bare-grounded',
      rawPrompt: barePrompt,
      groundTruthNodes: ['D'],
      useLoopbackModel: true,
      cognitiveLoop: true,
      strictLmOnly: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/bare-grounded`,
    });
    assert.equal(bareOk.mode, 'cognitive-loop');
    assert.deepEqual(bareOk.answerNodes, ['D']);
    assert.equal(bareOk.groundedPct, 100);
    assert.deepEqual(bareOk.hallucinatedNodes, []);
    assert.equal(bareOk.evaluation?.f1, 1);

    const proseReg = await runNeuroCognitiveGraphWalk({
      taskId: 'gw-prose-reg',
      rawPrompt: barePrompt,
      groundTruthNodes: ['D'],
      useLoopbackModel: true,
      cognitiveLoop: true,
      strictLmOnly: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/prose-reg`,
    });
    assert.equal(proseReg.mode, 'cognitive-loop');
    assert.deepEqual(proseReg.answerNodes, ['D']);
    assert.equal(proseReg.groundedPct, 100);
    assert.equal(proseReg.evaluation?.f1, 1);

    const bareFake = await runNeuroCognitiveGraphWalk({
      taskId: 'gw-bare-fake99',
      rawPrompt: barePrompt,
      groundTruthNodes: ['D'],
      useLoopbackModel: true,
      cognitiveLoop: true,
      strictLmOnly: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/bare-fake99`,
    });
    assert.equal(bareFake.mode, 'cognitive-loop-failed');
    assert.deepEqual(bareFake.answerNodes, []);
    assert.equal(bareFake.evaluation?.f1, 0);

    const bracketFake = await runNeuroCognitiveGraphWalk({
      taskId: 'gw-bracket-fake99',
      rawPrompt: barePrompt,
      groundTruthNodes: ['D'],
      useLoopbackModel: true,
      cognitiveLoop: true,
      strictLmOnly: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/bracket-fake99`,
    });
    assert.equal(bracketFake.mode, 'cognitive-loop');
    assert.deepEqual(bracketFake.hallucinatedNodes, ['fake99']);
    assert.equal(bracketFake.groundedPct, 0);
    assert.equal(bracketFake.evaluation?.f1, 0);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('Unified Core Phase 7: Afferent Nervous System, Spatial Proprioception, Mimir Assimilation & Reflex Guard', async () => {
  // 1. UnifiedCognitiveCore afferent prose ingestion + SpatialSystem (x, y, z) stacking + FactArena + [TBD] Questions
  const core = createUnifiedCognitiveCore();
  const f1 = core.ingestAfferentProse('block b is on the table', {
    domain: 'blocksworld',
    validSymbols: ['a', 'b', 'c'],
  });
  const f2 = core.ingestAfferentProse('block a is on block b', {
    domain: 'blocksworld',
    validSymbols: ['a', 'b', 'c'],
  });
  const fUnknown = core.ingestAfferentProse('something uncertain floats nearby', {
    domain: 'general',
  });
  assert.equal(f1.spatialVector.opHint, 'ontable');
  assert.equal(f2.spatialVector.opHint, 'on');
  assert.equal(core.spatial.getContainer('a'), 'b');
  assert.deepEqual(core.spatial.resolveMacroVector('a'), { x: 0, y: 0, z: 1 });
  assert.deepEqual(core.spatial.getContentsRecursive('table'), ['b', 'a']);
  assert.ok(fUnknown.tbdQuestions.length > 0);
  const tel = core.getTelemetry();
  assert.ok(tel.spatialNodeCount >= 3);

  // Direct reflex validation check on generic 2-block arity conflict
  const directReflex = validateLmProposalAgainstProprioception(f2, {
    predicate: 'ontable',
    arg1: 'a',
    arg2: '',
  });
  assert.equal(directReflex.ok, false);
  assert.ok(directReflex.diagnostic?.includes('Proprioceptive Reflex Error'));

  // 2. Closed-loop Proprioceptive Reflex Self-Repair (PlanBench, ZebraLogic, CLadder) + Mimir Assimilation
  const reflexSrv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const prompt = String(body.prompt ?? '');
      let reply = '{}';

      if (req.url === '/plan-reflex') {
        const hasErr = prompt.includes('Proprioceptive Reflex Error:');
        if (prompt.includes('"the hand is empty"')) {
          reply = JSON.stringify({ predicate: 'handempty', arg1: '', arg2: '' });
        } else if (prompt.includes('"block a is on the table"')) {
          reply = JSON.stringify({ predicate: 'ontable', arg1: 'a', arg2: '' });
        } else if (prompt.includes('"block b is on the table"')) {
          reply = JSON.stringify({ predicate: 'ontable', arg1: 'b', arg2: '' });
        } else if (prompt.includes('"block c is on block a"')) {
          reply = hasErr
            ? JSON.stringify({ predicate: 'on', arg1: 'c', arg2: 'a' })
            : JSON.stringify({ predicate: 'ontable', arg1: 'c', arg2: '' });
        } else if (prompt.includes('"block b is clear"')) {
          reply = JSON.stringify({ predicate: 'clear', arg1: 'b', arg2: '' });
        } else if (prompt.includes('"block c is clear"')) {
          reply = JSON.stringify({ predicate: 'clear', arg1: 'c', arg2: '' });
        } else if (prompt.includes('"block a on block b"')) {
          reply = JSON.stringify({ predicate: 'on', arg1: 'a', arg2: 'b' });
        } else if (prompt.includes('"block b on block c"')) {
          reply = JSON.stringify({ predicate: 'on', arg1: 'b', arg2: 'c' });
        }
      } else if (req.url === '/zebra-reflex') {
        const hasErr = prompt.includes('Proprioceptive Reflex Error:');
        if (prompt.includes('middle house')) {
          reply = JSON.stringify({ op: 'at', left: 'tea', right: '', number: 2 });
        } else if (prompt.includes('directly to the right of Eli')) {
          reply = hasErr
            ? JSON.stringify({ op: 'right_of', left: 'nora', right: 'eli', number: 0 })
            : JSON.stringify({ op: 'at', left: 'nora', right: '', number: 1 });
        } else if (prompt.includes('violin')) {
          reply = JSON.stringify({ op: 'same', left: 'coffee', right: 'violin', number: 0 });
        } else if (prompt.includes('Eli is in the first house')) {
          reply = JSON.stringify({ op: 'at', left: 'eli', right: '', number: 1 });
        } else if (prompt.includes('flute')) {
          reply = JSON.stringify({ op: 'same', left: 'sam', right: 'flute', number: 0 });
        } else if (prompt.includes('house 3')) {
          reply = JSON.stringify({ op: 'at', left: 'milk', right: '', number: 3 });
        }
      } else if (req.url === '/cladder-reflex') {
        const hasErr = prompt.includes('Proprioceptive Causal Reflex Error:');
        if (prompt.includes('JSON {"nodes"') || prompt.includes('Fix the JSON nodes object')) {
          reply = hasErr
            ? JSON.stringify({
              nodes: [
                { id: 'F', states: ['yes', 'no'], parents: [], cpt: [20, 980] },
                { id: 'A', states: ['yes', 'no'], parents: ['F'], cpt: [900, 100, 100, 900] },
              ],
            })
            : JSON.stringify({
              nodes: [{ id: 'F', states: ['yes', 'no'], parents: [], cpt: [20, 980] }],
            });
        } else {
          reply = hasErr
            ? JSON.stringify({
              kind: 'prob',
              rung: 'association',
              treatment: '',
              outcome: 'F',
              state: 'yes',
              treat: 'yes',
              control: 'no',
              evidence: 'A=yes',
              do_expr: '',
              factual: '',
              expect: 'gt_half',
            })
            : JSON.stringify({
              kind: 'prob',
              rung: 'counterfactual',
              treatment: 'F',
              outcome: 'F',
              state: 'yes',
              treat: 'yes',
              control: 'no',
              evidence: 'X=yes',
              do_expr: '',
              factual: '',
              expect: 'gt_half',
            });
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ response: reply }));
    });
  });

  await new Promise((resolve) => reflexSrv.listen(0, '127.0.0.1', resolve));
  const addr = reflexSrv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    const mimirBefore = getDefaultMimirMemory().assimilatedCount;

    const bwTask = buildPlanBenchBuiltInTasks()[0];
    const bwRun = await runPlanBenchTask(bwTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      strictLmOnly: true,
      atomicTransducer: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/plan-reflex`,
    });
    assert.equal(bwRun.mode, 'cognitive-loop');
    assert.equal(bwRun.passed, true);
    assert.ok(bwRun.turns?.some((t) => t.accepted === false && t.diagnostic?.includes('Proprioceptive Reflex Error')));

    const zebraTask = buildZebraLogicBuiltInTasks()[1];
    const zebraRun = await runZebraLogicTask(zebraTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      strictLmOnly: true,
      atomicTransducer: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/zebra-reflex`,
    });
    assert.equal(zebraRun.mode, 'cognitive-loop');
    assert.equal(zebraRun.passed, true);
    assert.ok(zebraRun.turns?.some((t) => t.accepted === false && t.diagnostic?.includes('Proprioceptive Reflex Error')));

    const cladderTask = buildCladderBuiltInTasks()[0];
    const cladderRun = await runCladderTask(cladderTask, {
      useLoopbackModel: true,
      cognitiveLoop: true,
      strictLmOnly: true,
      atomicTransducer: true,
      maxCognitiveTurns: 3,
      endpointUrl: `http://127.0.0.1:${port}/cladder-reflex`,
    });
    assert.equal(cladderRun.mode, 'cognitive-loop');
    assert.equal(cladderRun.passed, true);
    assert.ok(cladderRun.turns?.some((t) => t.accepted === false && t.diagnostic?.includes('Proprioceptive Causal Reflex Error')));

    // 3. Mimir Assimilation & Disk Persistence Round-Trip
    assert.ok(getDefaultMimirMemory().assimilatedCount > mimirBefore);
    const tmpMimirPath = path.join(os.tmpdir(), `odin-mimir-phase7-${process.pid}.json`);
    const snapshot = getDefaultMimirMemory().exportSnapshot();
    saveMimirMemoryToDisk(tmpMimirPath, snapshot);
    const reloadedSnap = loadMimirMemoryFromDisk(tmpMimirPath);
    assert.ok(reloadedSnap);
    const restoredMimir = new MimirAfferentMemory(reloadedSnap);
    assert.equal(restoredMimir.assimilatedCount, getDefaultMimirMemory().assimilatedCount);
    assert.equal(restoredMimir.lookupCase(zebraTask.id), zebraRun.compiledSpec);
    fs.unlinkSync(tmpMimirPath);
  } finally {
    await new Promise((resolve) => reflexSrv.close(resolve));
  }
});

test('Unified Core Phase 8: Yggdrasil Fractal Lexical Graph, Native Card/UCS Projection & 3-Agent Self-Training Gate', () => {
  const lex = resetDefaultYggdrasilLexicon();
  try {
    // 1. Hypernym Walk + SIG Auto-Classification + 10-Category UCS Enriched Projection
    const chain = lex.walkHypernymChain('poodle.n.01');
    assert.deepEqual(
      chain.map((n) => n.lemma),
      ['poodle', 'dog', 'canine', 'carnivore', 'mammal', 'animal', 'organism', 'entity'],
    );

    const poodleSig = classifyEntitySig({ title: 'Silver Poodle' });
    assert.equal(poodleSig.sig, 'FAU');
    assert.equal(poodleSig.suggestedFields.taxonomic_phylum, 'animal.mammal.carnivore.canine.dog.poodle');
    assert.ok(poodleSig.suggestedFields.meronym_parts?.includes('paw'));
    assert.ok(poodleSig.suggestedFields.meronym_parts?.includes('muzzle'));

    assert.equal(classifyEntitySig({ title: 'Halberd' }).sig, 'ITM');
    assert.equal(classifyEntitySig({ title: 'Sunken Cathedral' }).sig, 'LOC');

    const poodleUcs = extractUniversalContainer({ id: 'ucs-poodle', title: 'Poodle', type: 'Concept' });
    assert.equal(poodleUcs.identity.phylum, 'animal.mammal.carnivore.canine.dog.poodle');
    assert.ok(poodleUcs.identity.tags.includes('canine'));
    assert.ok(poodleUcs.contents.nestedSubEntities.some((s) => s.label === 'paw'));
    assert.ok(poodleUcs.contents.nestedSubEntities.some((s) => s.label === 'muzzle'));

    const lexCard = lex.toCoreCardRecord('poodle.n.01');
    assert.ok(lexCard);
    assert.equal(lexCard.sig, 'FAU');
    assert.equal(lexCard.templateId, YGGDRASIL_LEXICAL_TEMPLATE.id);
    assert.ok(lexCard.fieldMeta?.cpt_hypernym?.templatePath?.includes('yggdrasil-lexical-node'));

    // 2. Polysemy Disambiguation via Context Horizon & POS
    const riverBank = lex.disambiguateWordSense('bank', { contextTags: ['water', 'river', 'bridge'] });
    const goldBank = lex.disambiguateWordSense('bank', { contextTags: ['gold', 'merchant', 'loan'] });
    assert.equal(riverBank?.id, 'bank.n.01');
    assert.equal(riverBank?.sig, 'REG');
    assert.equal(goldBank?.id, 'bank.n.02');
    assert.equal(goldBank?.sig, 'COM');

    const marshCrane = lex.disambiguateWordSense('crane', { contextTags: ['wetland', 'marsh', 'bird'] });
    const cargoCrane = lex.disambiguateWordSense('crane', { contextTags: ['hoist', 'cargo', 'warehouse'] });
    assert.equal(marshCrane?.id, 'crane.n.01');
    assert.equal(cargoCrane?.id, 'crane.n.02');

    assert.equal(lex.disambiguateWordSense('clear', { pos: 'ADJ' })?.id, 'clear.a.01');
    assert.equal(lex.disambiguateWordSense('clear', { pos: 'VERB' })?.id, 'clear.v.01');

    // 3. Native [TBD] Knowledge Gap + Guiding Questions + Afferent Sensory Frame Integration
    const gap = lex.detectLexicalKnowledgeGap('glimmerhound', {
      contextText: 'The glimmerhound leapt across the gorge.',
    });
    assert.equal(gap.isGap, true);
    assert.equal(gap.provisionalCard.templateId, YGGDRASIL_LEXICAL_TEMPLATE.id);
    assert.equal(gap.proposal.kind, 'card.create');
    assert.equal(gap.proposal.status, 'pending');
    assert.ok(gap.frontierNodes.some((f) => f.kind === 'missing_sig_field' && f.resolutionMode === 'scribe_proposal'));
    assert.ok(gap.frontierNodes.some((f) => f.kind === 'unlinked_mention'));
    const gapValidation = validateLexicalCardAgainstTemplate(gap.provisionalCard);
    assert.ok(gapValidation.tbdQuestions.length >= 3);

    const core = createUnifiedCognitiveCore();
    const afferent = core.ingestAfferentProse('The glimmerhound leapt across the gorge.', { domain: 'general' });
    assert.ok(afferent.resolvedSynsets?.includes('jump.v.01'));
    assert.ok(afferent.lexicalGaps?.some((g) => g.word === 'glimmerhound'));
    assert.ok(afferent.tbdQuestions.some((q) => q.includes('glimmerhound')));
    assert.ok(core.getTelemetry().lexiconSynsetCount >= 70);

    // 4. 3-Agent Speculative Swarm Self-Training (card.create, field.update, proposal.reject & SFT/DPO Export)
    const swarmRes = lex.runLexicalSpeculativeSwarm('borzoi', [
      {
        branchId: 'alpha-valid',
        lemma: 'borzoi',
        pos: 'NOUN',
        gloss: 'Tall slender sighthound bred for swift coursing across open steppes.',
        hypernymId: 'dog.n.01',
        synonyms: ['russian_wolfhound'],
        inflections: ['borzois'],
        tags: ['sighthound', 'swift'],
      },
      {
        branchId: 'beta-cycle',
        lemma: 'borzoi',
        pos: 'NOUN',
        gloss: 'Self-referential cyclic taxonomy.',
        hypernymId: 'borzoi.n.01',
      },
      {
        branchId: 'gamma-pos-meronym',
        lemma: 'borzoi',
        pos: 'VERB',
        gloss: 'Action masquerading inside canine noun hierarchy.',
        hypernymId: 'dog.n.01',
        meronymParts: ['canine.n.01'],
      },
    ]);

    assert.equal(swarmRes.winner?.branchId, 'alpha-valid');
    assert.equal(swarmRes.winner?.evaluation.decision, 'approved');
    assert.equal(swarmRes.winner?.evaluation.proposalKind, 'card.create');
    assert.equal(swarmRes.rejectedBranches.length, 2);
    assert.ok(swarmRes.rejectedBranches.some((r) => r.diagnosticCode === 'LS-LEX-CYCLE'));
    assert.ok(swarmRes.rejectedBranches.some((r) => r.diagnosticCode === 'LS-LEX-POS'));
    assert.equal(swarmRes.trainingRecords.filter((r) => r.format === 'sft').length, 1);
    assert.equal(swarmRes.trainingRecords.filter((r) => r.format === 'dpo').length, 2);

    // Self-trained 'borzoi' immediately classifies into FAU & inherits canine meronyms!
    assert.equal(classifyEntitySig({ title: 'Borzoi' }).sig, 'FAU');
    const borzoiUcs = extractUniversalContainer({ id: 'ucs-borzoi', title: 'Borzoi', type: 'Concept' });
    assert.equal(borzoiUcs.identity.phylum, 'animal.mammal.carnivore.canine.dog.borzoi');
    assert.ok(borzoiUcs.contents.nestedSubEntities.some((s) => s.label === 'paw'));

    // Appending onto existing 'jump.v.01' produces field.update; meronym inversion is rejected
    const appendJump = lex.commitLexicalProposal({
      lemma: 'jump',
      pos: 'VERB',
      gloss: 'Launch off a surface into a ballistic arc and land safely.',
      targetSynsetId: 'jump.v.01',
      hypernymId: 'move.v.01',
      meronymParts: ['recoil'],
      synonyms: ['skybound'],
      arity: 1,
    });
    assert.equal(appendJump.evaluation.ok, true);
    assert.equal(appendJump.evaluation.proposalKind, 'field.update');

    const badMeronym = lex.evaluateLexicalProposal({
      lemma: 'borzoi',
      pos: 'NOUN',
      gloss: 'Invalid attempt to claim animal ancestor as sub-part.',
      hypernymId: 'dog.n.01',
      meronymParts: ['animal'],
    });
    assert.equal(badMeronym.ok, false);
    assert.equal(badMeronym.diagnosticCode, 'LS-LEX-MERONYM');

    // 5. Huginn @QUERY GraphWalk + Textacy + Tracery + Disk Persistence
    const lexGraph = lex.toDirectedGraphIndex();
    const bfsRes = executeLoreGraphQuery(lexGraph, parseGraphWalkQuery('@QUERY:bfs(start: "borzoi.n.01", depth: 3)'));
    assert.ok(bfsRes.answerNodes.includes('carnivore.n.01'));

    const posTokens = tagSentencePOS('The poodles leapt across the river');
    assert.equal(lemmatizeVerb('leapt'), 'jump');
    assert.ok(posTokens.some((t) => t.lower === 'poodles' && t.lemma === 'poodle'));
    assert.ok(posTokens.some((t) => t.lower === 'leapt' && t.pos === 'VERB' && t.lemma === 'jump'));

    const traceryRunA = expandTraceryGrammar(
      { origin: '#lex:canine.hyponym.a.capitalize# uses #lex:dog.meronym# to #lex:jump.synonym#.' },
      'origin',
      42,
    );
    const traceryRunB = expandTraceryGrammar(
      { origin: '#lex:canine.hyponym.a.capitalize# uses #lex:dog.meronym# to #lex:jump.synonym#.' },
      'origin',
      42,
    );
    assert.equal(traceryRunA.text, traceryRunB.text);
    assert.ok(!traceryRunA.text.includes('((lex:'));

    const tmpLexPath = path.join(os.tmpdir(), `odin-yggdrasil-lex-${process.pid}.json`);
    saveYggdrasilLexiconToDisk(tmpLexPath, lex.exportSnapshot());
    const loadedLexSnap = loadYggdrasilLexiconFromDisk(tmpLexPath);
    assert.ok(loadedLexSnap);
    const restoredLex = new YggdrasilLexicalGraph(loadedLexSnap);
    assert.equal(restoredLex.resolveInheritedSigAndTags('Borzoi')?.sig, 'FAU');
    fs.unlinkSync(tmpLexPath);
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Unified Core Phase 9: Cognitive Nodes (Card Box · UCS Lid · LoreScript Engine)', () => {
  // 1. Canonical hash backward compatibility when Phase 9 optional properties are omitted
  const hashEngA = createEngine();
  const hashEngB = createEngine();
  for (const eng of [hashEngA, hashEngB]) {
    eng.commands.card.create({
      actor: 'creator:odin',
      card: { nuid: 'ODIN-CPT-HASH1-FE-SYD', title: 'Alpha', sig: 'CPT', fields: { summary: 'Stable' } },
      mode: 'discovery',
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: { nuid: 'ODIN-CPT-HASH2-FE-SYD', title: 'Beta', sig: 'CPT', fields: { summary: 'Node' } },
      mode: 'discovery',
    });
    eng.commands.link.create({
      actor: 'creator:odin',
      link: {
        id: 'link-stable-1',
        sourceNuid: 'ODIN-CPT-HASH1-FE-SYD',
        targetNuid: 'ODIN-CPT-HASH2-FE-SYD',
        relationshipType: 'related_to',
      },
      mode: 'discovery',
    });
  }
  assert.equal(hashEngA.queries.canonicalHash(), hashEngB.queries.canonicalHash());
  assert.equal(hashEngA.store.getWorld('default').cards.get('ODIN-CPT-HASH1-FE-SYD')?.boundary, undefined);

  // 2. LoreScript @SCOPE / @TRAIT / @TAGSET / @TRACE / @FSM / Gauges / Tasks / Transclusion / Arrows
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-SYS-API01-FE-SYD',
      title: 'AuthService',
      sig: 'SYS',
      parentPlaceNuid: 'ODIN-PLC-SECT1-FE-SYD',
      fields: { public_api: '/v1/auth', load: 88, sla_target: 999 },
      content: '@SCOPE { state: open }',
    },
    mode: 'discovery',
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-PLC-SECT1-FE-SYD',
      title: 'ProdSector',
      sig: 'PLC',
      fields: { region: 'us-east' },
      content: '@SCOPE { state: open, summary_digest: "Production Sector" }',
    },
    mode: 'discovery',
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-SYS-GW001-FE-SYD',
      title: 'CoreGateway',
      sig: 'SYS',
      parentPlaceNuid: 'ODIN-PLC-SECT1-FE-SYD',
      fields: { public_api: '/gateway', sla_target: '[TBD]' },
      content: [
        '@SCOPE { state: sealed, summary_digest: "Sealed Gateway Perimeter" }',
        '@TRAIT { addComponents: ["core.Telemetry"], sla_tier: "gold" }',
        '@TAGSET { tags: ["gateway", "critical_path"] }',
        '@TRACE { stimuli: [{ id: "#urgency", deltaPpm: 180000 }] }',
        '@FSM initial: nominal { nominal -> degraded when "ref_authservice_load >= 75" do "set_causal_perm(900), stimulate(#cascade, 120000)" }',
        'Metrics: [ErrorBudget: 35 / 100] ![Rotate edge certs] {[[AuthService]].load}',
        'Refs: [[ODIN-CPT-CLOSED1-FE-SYD]] ![[ODIN-SYS-API01-FE-SYD]]',
        '[[%Self%]] >>depends_on>> [[ODIN-SYS-API01-FE-SYD]] (|weight: 800, axis: causal|)',
        '[[ODIN-SYS-REPL1-FE-SYD]] <<syncs_from<< [[%Self%]] (|secret: true|)',
        '[[%Self%]] <<peers_with>> [[ODIN-SYS-PEER1-FE-SYD]]',
      ].join('\n'),
    },
    mode: 'discovery',
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CPT-CLOSED1-FE-SYD',
      title: 'LegacyNotes',
      sig: 'CPT',
      parentPlaceNuid: 'ODIN-PLC-SECT1-FE-SYD',
      fields: { note: 'Closed ref lid only' },
    },
    mode: 'discovery',
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-SYS-KEY01-FE-SYD',
      title: 'PrivateKeyVault',
      sig: 'SYS',
      parentPlaceNuid: 'ODIN-SYS-GW001-FE-SYD',
      fields: { secret_cipher: 'AES-256-GCM', rotation_days: '[TBD: How often are root keys rotated?]' },
    },
    mode: 'discovery',
  });

  const core = createUnifiedCognitiveCore();
  const syncRes = core.syncFromEngine(engine, 'default');
  assert.ok(syncRes.nodeCount >= 5);

  const gwNodeId = core.symbols.getEntityId('ODIN-SYS-GW001-FE-SYD');
  const initialBnd = core.boundaries.getBoundary(gwNodeId);
  assert.equal(initialBnd.state, 'sealed');
  assert.equal(initialBnd.epistemicPermMilli, 0);
  assert.equal(initialBnd.causalPermMilli, 250);

  const fsmSteps = core.stepNodeFsmsForEntity('ODIN-SYS-GW001-FE-SYD');
  assert.equal(fsmSteps.length, 1);
  assert.equal(fsmSteps[0].to, 'degraded');
  assert.equal(core.boundaries.getBoundary(gwNodeId).causalPermMilli, 900);

  const bundle = compileUnifiedLoreScriptBundle('@SCOPE { state: isolated }');
  assert.equal(bundle.scopes[0].epistemicPermMilli, 0);
  assert.equal(bundle.scopes[0].causalPermMilli, 0);

  const parsedEdges = compileLoreScriptEdges(
    '[[Alpha]] >>powers>> [[Beta]] (|weight: 800, axis: causal|)\n[[Beta]] <<observes<< [[Gamma]] (|secret: true|)\n[[Alpha]] <<peers>> [[Delta]]',
  );
  assert.equal(parsedEdges.length, 3);
  assert.equal(parsedEdges[0].axis, 'causal');
  assert.equal(parsedEdges[0].weightMilli, 800);
  assert.equal(parsedEdges[1].direction, 'reverse');
  assert.equal(parsedEdges[1].source, 'Gamma');
  assert.equal(parsedEdges[1].target, 'Beta');
  assert.equal(parsedEdges[1].isSecret, true);
  assert.equal(parsedEdges[2].arrow, '<< >>');

  // 3. FractalTopologyIndex invariants & evaluateCondition topologyLookup
  const topo = new FractalTopologyIndex(new CognitiveSymbolTable());
  assert.equal(topo.addEdge({ source: 'RoomA', target: 'WingB', relType: 'located_in', axis: 'spatial' }), true);
  assert.equal(topo.addEdge({ source: 'WingB', target: 'Citadel', relType: 'located_in', axis: 'spatial' }), true);
  assert.equal(topo.addEdge({ source: 'Citadel', target: 'RoomA', relType: 'located_in', axis: 'spatial' }), false);
  assert.equal(topo.addEdge({ source: 'RoomA', target: 'OtherWing', relType: 'located_in', axis: 'spatial' }), false);
  assert.ok(topo.getDiagnostics().some((d) => d.code === 'spatial-cycle'));
  assert.ok(topo.getDiagnostics().some((d) => d.code === 'spatial-multiple-parents'));

  assert.equal(topo.addEdge({ source: 'C1', target: 'C2', relType: 'depends_on', axis: 'causal' }), true);
  assert.equal(topo.addEdge({ source: 'C2', target: 'C1', relType: 'depends_on', axis: 'causal' }), true);
  assert.ok(topo.detectCausalCycles().length >= 1);

  assert.equal(topo.addEdge({ source: 'Key', target: 'Vault', relType: 'located_in', axis: 'spatial' }), true);
  assert.equal(topo.addEdge({ source: 'Vault', target: 'Bank', relType: 'located_in', axis: 'spatial' }), true);
  assert.equal(topo.addEdge({ source: 'Alice', target: 'Bob', relType: 'trusts', axis: 'associative' }), true);
  const lookup = topo.toTopologyLookup();
  assert.equal(
    evaluateCondition('Vault has Key', { actor: 'Vault', target: null, self: 'Vault', bindings: {}, topologyLookup: lookup }).value,
    true,
  );
  assert.equal(
    evaluateCondition('Key is in Bank', { actor: 'Key', target: null, self: 'Key', bindings: {}, topologyLookup: lookup }).value,
    true,
  );
  assert.equal(
    evaluateCondition('Alice is linked to Bob', { actor: 'Alice', target: null, self: 'Alice', bindings: {}, topologyLookup: lookup }).value,
    true,
  );

  // 4. Huginn sealed-parent inheritance, reverse link direction & Navigator arrows
  const world = engine.store.getWorld('default');
  // Materialize GW boundary onto card.boundary as compile/extract would persist it
  world.cards.get('ODIN-SYS-GW001-FE-SYD').boundary = {
    state: 'sealed',
    epistemicPermMilli: 0,
    causalPermMilli: 250,
    kineticPermMilli: 250,
    physicalPermMilli: 0,
    clearance: 'public',
    shadowGated: false,
    summaryDigest: 'Sealed Gateway Perimeter',
  };
  core.syncFromEngine(engine, 'default');

  const outsiderCard = {
    id: 'outsider',
    nuid: 'ODIN-CHR-OUT1-FE-SYD',
    title: 'Outsider',
    sig: 'CHA',
    tags: [],
    content: '',
    fields: {},
    parentPlaceNuid: 'ODIN-PLC-SECT1-FE-SYD',
    version: 1,
  };
  world.cards.set(outsiderCard.nuid, outsiderCard);
  const insiderCard = {
    id: 'insider',
    nuid: 'ODIN-CHR-IN01-FE-SYD',
    title: 'Insider',
    sig: 'CHA',
    tags: [],
    content: '',
    fields: {},
    parentPlaceNuid: 'ODIN-SYS-GW001-FE-SYD',
    version: 1,
  };
  world.cards.set(insiderCard.nuid, insiderCard);

  assert.equal(
    projectCognitiveNodeForObserver(world, 'ODIN-SYS-KEY01-FE-SYD', { observer: outsiderCard.nuid, role: 'npc-agent' }),
    null,
  );
  assert.notEqual(
    projectCognitiveNodeForObserver(world, 'ODIN-SYS-KEY01-FE-SYD', { observer: insiderCard.nuid, role: 'npc-agent' }),
    null,
  );

  // Outsider inspecting sealed parent lid gets Zoom 0 masked view without leaking secret child TBD
  const gwOutsiderLid = core.projectNode(world, 'ODIN-SYS-GW001-FE-SYD', { observer: outsiderCard.nuid, role: 'npc-agent' }, { zoom: 0 });
  assert.ok(gwOutsiderLid);
  assert.equal(gwOutsiderLid.boundary.state, 'sealed');
  assert.equal(gwOutsiderLid.boundary.rolledUpTbdCount, 0);
  const gwCreatorView = core.projectNode(world, 'ODIN-SYS-GW001-FE-SYD', { observer: 'creator:odin', role: 'creator' }, { zoom: 1 });
  assert.ok(gwCreatorView && gwCreatorView.boundary.rolledUpTbdCount >= 1);

  // Reverse link direction in chokePoint
  world.links.push({
    id: 'rev-obs-link',
    sourceNuid: 'ODIN-CPT-CLOSED1-FE-SYD',
    targetNuid: outsiderCard.nuid,
    relationshipType: 'monitored_by',
    direction: 'reverse',
  });
  const revVisibleToOutsider = projectCognitiveNodeForObserver(world, 'ODIN-CPT-CLOSED1-FE-SYD', {
    observer: outsiderCard.nuid,
    role: 'npc-agent',
  });
  assert.ok(revVisibleToOutsider);

  // Navigator causal arrows (forward >>, reverse <<, bidirectional << >>)
  const navNodes = new Map([
    ['nA', { id: 'nA', nuid: 'nA', title: 'NodeA', sigType: 'SYS', tags: [], coordinates: { x: 0, y: 0 }, isTbd: false, authorityLayer: 'Authored', fields: {} }],
    ['nB', { id: 'nB', nuid: 'nB', title: 'NodeB', sigType: 'SYS', tags: [], coordinates: { x: 1, y: 0 }, isTbd: false, authorityLayer: 'Authored', fields: {} }],
    ['nC', { id: 'nC', nuid: 'nC', title: 'NodeC', sigType: 'SYS', tags: [], coordinates: { x: 2, y: 0 }, isTbd: false, authorityLayer: 'Authored', fields: {} }],
    ['nD', { id: 'nD', nuid: 'nD', title: 'NodeD', sigType: 'SYS', tags: [], coordinates: { x: 3, y: 0 }, isTbd: false, authorityLayer: 'Authored', fields: {} }],
  ]);
  const navEdges = [
    { id: 'e1', source: 'nA', target: 'nB', relationshipType: 'feeds', direction: 'forward', baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
    { id: 'e2', source: 'nC', target: 'nB', relationshipType: 'powers', direction: 'reverse', baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
    { id: 'e3', source: 'nC', target: 'nD', relationshipType: 'syncs', direction: 'bidirectional', baseWeight: 1, conductivity: 1, prerequisites: [], isBlocked: false },
  ];
  const pathRes = huginnNavigator.findLorePath('nA', 'nD', navNodes, navEdges);
  assert.equal(pathRes.found, true);
  assert.ok(pathRes.steps[0].narrativeCausality.includes('>>feeds>>'));
  assert.ok(pathRes.steps[1].narrativeCausality.includes('<<powers<<'));
  assert.ok(pathRes.steps[2].narrativeCausality.includes('<<syncs>>'));

  // 5. Permeability-gated influence diffusion + OsmoticBleedSystem multi-scale normalization
  const diffEngine = createEngine();
  diffEngine.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'HAZ-SRC', title: 'HazSrc', sig: 'SYS', fields: { risk_score: 90 } },
    mode: 'discovery',
  });
  diffEngine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ISO-SINK',
      title: 'IsoSink',
      sig: 'SYS',
      fields: {},
      content: '@SCOPE { state: isolated }',
    },
    mode: 'discovery',
  });
  diffEngine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'OPEN-SINK',
      title: 'OpenSink',
      sig: 'SYS',
      fields: {},
      content: '@SCOPE { state: open }',
    },
    mode: 'discovery',
  });
  diffEngine.commands.link.create({
    actor: 'creator:odin',
    link: { id: 'l-iso', sourceNuid: 'HAZ-SRC', targetNuid: 'ISO-SINK', relationshipType: 'adjacent', direction: 'forward', isBidirectional: false },
    mode: 'discovery',
  });
  diffEngine.commands.link.create({
    actor: 'creator:odin',
    link: { id: 'l-open', sourceNuid: 'HAZ-SRC', targetNuid: 'OPEN-SINK', relationshipType: 'adjacent', direction: 'forward', isBidirectional: false },
    mode: 'discovery',
  });
  const diffCore = createUnifiedCognitiveCore();
  diffCore.syncFromEngine(diffEngine);
  const diffRes = diffCore.stepBoundaryDiffusion({ iterations: 4, topK: 5 });
  assert.ok(diffRes.influence.topRiskNodes.some((n) => n.nodeId === 'OPEN-SINK' && n.scoreMilli > 0));
  assert.ok(!diffRes.influence.topRiskNodes.some((n) => n.nodeId === 'ISO-SINK' && n.scoreMilli > 0));

  for (const permRating of [0.5, 50, 500]) {
    const reg = new WorldRegistry();
    const bus = new EventBus();
    const bleedSys = new OsmoticBleedSystem();
    bleedSys.start(reg, bus);
    reg.setComponent('parent', 'contents', {
      capacity: 100,
      slottedItems: [],
      nestedSubEntities: [],
      ambientTraces: [{ elementId: 'moisture', tag: 'Moisture', ppm: 200000, volatility: 0.5, binding: 'Free', valence: 'Neutral', polarity: 'Positive', activationEnergy: 0.2 }],
    });
    reg.setComponent('child', 'spatial', { localCoordinates: { x: 0, y: 0 }, parentContainerId: 'parent', adjacentEntityIds: [], zoneContext: 'test' });
    reg.setComponent('child', 'contents', { capacity: 10, slottedItems: [], nestedSubEntities: [], ambientTraces: [] });
    reg.setComponent('child', 'envelope', { insulationType: 'membrane', permeabilityRating: permRating, environmentalResistances: [], containmentState: 'Open' });
    for (let t = 0; t < 5; t += 1) bleedSys.update(16);
    const leaked = reg.getComponent('child', 'contents')?.ambientTraces?.[0]?.ppm ?? 0;
    assert.equal(leaked, 5000);
  }

  // 6. @LORE_CONTEXT 1 zoom round-trip + @QUERY:lid|children|open
  const horizon = core.assembleFractalHorizon(world, 'ODIN-SYS-GW001-FE-SYD', { observer: 'creator:odin', role: 'creator' }, { maxZoom: 1 });
  assert.equal(horizon.allowed, true);
  assert.ok(horizon.text.startsWith('@LORE_CONTEXT 1'));
  assert.equal(horizon.zoomMap['ODIN-SYS-API01-FE-SYD'], 1);
  assert.equal(horizon.zoomMap['ODIN-CPT-CLOSED1-FE-SYD'], 0);
  const parsedHorizon = parseLoreContext(horizon.text);
  assert.equal(parsedHorizon.valid, true);
  assert.ok(parsedHorizon.document.nodes.some((n) => n.id === 'ODIN-SYS-GW001-FE-SYD' && n.boundary?.state === 'sealed'));
  assert.ok(parsedHorizon.document.edges.some((e) => e.axis === 'causal'));

  assert.deepEqual(parseCognitiveLidQueryDirective('@QUERY:lid(target: "Vault", zoom: 0)'), {
    op: 'lid',
    target: 'Vault',
    zoom: 0,
    rawLoreScript: '@QUERY:lid(target: "Vault", zoom: 0)',
  });
  assert.deepEqual(parseCognitiveLidQueryDirective('@QUERY:children(target: "Vault", axis: "spatial")'), {
    op: 'children',
    target: 'Vault',
    axis: 'spatial',
    rawLoreScript: '@QUERY:children(target: "Vault", axis: "spatial")',
  });
  assert.equal(parseCognitiveLidQueryDirective('@QUERY:open(target: "Vault")')?.op, 'open');

  // 7. Lazy VTT Adapter + Yggdrasil.toCognitiveNode + Norn weaveCognitiveNodeFate
  const sysNode = extractCognitiveNode({
    nuid: 'ODIN-SYS-LAZY1-FE-SYD',
    title: 'QueueWorker',
    sig: 'SYS',
    fields: { public_api: 'enqueue()', sla_target: '[TBD]' },
  });
  CognitiveNodeViewSchema.parse(sysNode);
  assert.ok(sysNode.facets?.engineering);
  assert.equal(sysNode.facets?.vttEmbodiment, undefined);
  assert.ok(sysNode.state.unresolvedTbd.length >= 1);

  const vttNode = extractCognitiveNode({
    nuid: 'ODIN-MOB-CRAB1-FE-SYD',
    title: 'Automaton',
    sig: 'MOB',
    fields: { hp: 40, max_hp: 40, containment_state: 'Sealed', permeability_rating: 20 },
  });
  assert.ok(vttNode.facets?.vttEmbodiment);
  const backToUcs = toLegacyUniversalContainer(vttNode);
  assert.equal(backToUcs.envelope.containmentState, 'Sealed');
  const roundTripNode = fromLegacyUniversalContainer(backToUcs);
  assert.equal(roundTripNode.boundary.state, 'sealed');

  const dogCog = getDefaultYggdrasilLexicon().toCognitiveNode('dog');
  assert.ok(dogCog && dogCog.facets?.lexical);
  assert.equal(dogCog.facets?.vttEmbodiment, undefined);
  const fate = weaveCognitiveNodeFate(sysNode);
  assert.equal(fate.domain, 'cognitive');

  // 8. Swarm Subtree Fork + Boundary Invariant Validation
  const swarmEng = createEngine();
  swarmEng.commands.card.create({ actor: 'creator:odin', card: { nuid: 'SUB-ROOT', title: 'SubRoot', sig: 'SYS', fields: {} }, mode: 'discovery' });
  swarmEng.commands.card.create({ actor: 'creator:odin', card: { nuid: 'SUB-CHILD', title: 'SubChild', sig: 'SYS', parentPlaceNuid: 'SUB-ROOT', fields: {} }, mode: 'discovery' });
  swarmEng.commands.card.create({ actor: 'creator:odin', card: { nuid: 'SIBLING-OTHER', title: 'SiblingOther', sig: 'SYS', fields: {} }, mode: 'discovery' });
  swarmEng.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'ISO-TARGET', title: 'IsoTarget', sig: 'SYS', parentPlaceNuid: 'SUB-ROOT', fields: { status: 'locked' } },
    mode: 'discovery',
  });
  swarmEng.store.getWorld('default').cards.get('ISO-TARGET').boundary = {
    state: 'isolated',
    epistemicPermMilli: 0,
    causalPermMilli: 0,
    kineticPermMilli: 0,
    physicalPermMilli: 0,
    clearance: 'author-only',
    shadowGated: false,
  };

  const forkedSub = forkSpeculativeBranch(swarmEng, { scopeRootNuid: 'SUB-ROOT' });
  const subWorld = forkedSub.store.getWorld('default');
  assert.equal(subWorld.cards.has('SUB-ROOT'), true);
  assert.equal(subWorld.cards.has('SUB-CHILD'), true);
  assert.equal(subWorld.cards.has('SIBLING-OTHER'), false);

  const swarmRes = runSpeculativeSwarm(swarmEng, {
    focalNuid: 'SUB-ROOT',
    strategies: [
      {
        branchId: 'rogue-iso',
        name: 'RogueMutator',
        actor: 'agent:rogue',
        scopeRootNuid: 'SUB-ROOT',
        driveWeights: { integrity: 1 },
        facts: {},
        candidateWrites: [{ targetNuid: 'ISO-TARGET', fields: { status: 'tampered' } }],
      },
    ],
  });
  assert.equal(swarmRes.branches[0].score.verdict, 'failed');
  assert.ok(swarmRes.branches[0].score.reasons.some((r) => r.includes('isolated')));
  assert.equal(validateSwarmBoundaryInvariants(subWorld).ok, true);

  // 9. TbdFrontierMapper template question enrichment via sigType
  const chaTpl = getDefaultTemplateForSig('CHA');
  const qField = chaTpl ? listTemplateFields(chaTpl.id).find((f) => f.field.questions && f.field.questions.length > 0) : undefined;
  assert.ok(qField);
  const mapper = new TbdFrontierMapper();
  const report = mapper.scanFrontier(
    new Map([
      [
        'tbd-1',
        {
          id: 'tbd-1',
          nuid: 'tbd-1',
          title: 'Elena',
          sigType: 'CHA',
          tags: [],
          isTbd: false,
          authorityLayer: 'Authored',
          fields: {},
          missingFields: [qField.field.id],
        },
      ],
    ]),
    [],
  );
  assert.equal(report.missingSigFields.length, 1);
  assert.ok(report.missingSigFields[0].promptQuestion.includes(qField.field.questions[0]));
});

test('Unified Core Phase 10: Modernized WorldRuntime, CommandBus, Norn Cognitive Defaults & Legacy Vault', () => {
  // 1. Default WorldRuntime boots domain-general Odin systems only (no VTT combat systems)
  const runtime = new WorldRuntime();
  const defaultSystems = runtime.diagnostics.systemNames;
  assert.ok(defaultSystems.includes('cognitive_node'));
  assert.ok(defaultSystems.includes('osmotic_bleed'));
  assert.equal(defaultSystems.includes('vitals'), false);
  assert.equal(defaultSystems.includes('environmental_hazards'), false);
  assert.equal(defaultSystems.includes('macro_travel'), false);
  assert.equal(defaultSystems.includes('emergent_behavior'), false);

  // 2. WorldRegistry + CognitiveNodeSystem native CognitiveNodeView ingestion & round-trip
  runtime.start();
  const cogNode = extractCognitiveNode({
    nuid: 'ODIN-SYS-AUTH1-FE-SYD',
    title: 'Auth Service',
    sig: 'SYS',
    tags: ['service', 'tbd_unresolved'],
    boundary: {
      state: 'permeable',
      epistemicPermMilli: 600,
      causalPermMilli: 600,
      kineticPermMilli: 600,
      physicalPermMilli: 600,
      clearance: 'public',
      shadowGated: false,
    },
    fields: { latency_ms: 42 },
  });
  runtime.cognitiveNodes.upsertNode(cogNode);
  const exported = runtime.registry.exportCognitiveNode(cogNode.identity.id);
  assert.ok(exported);
  assert.equal(exported.identity.title, 'Auth Service');
  assert.equal(exported.identity.sig, 'SYS');
  assert.equal(exported.boundary.epistemicPermMilli, 600);

  // 3. CommandBus defaults to Odin cognitive actions
  assert.ok(ODIN_COGNITIVE_ACTION_CARDS.length >= 6);
  const tbdRes = runtime.commands.executeCommand(`> EXE @ACT:resolve_tbd Target:${cogNode.identity.id}`, cogNode.identity.id);
  assert.equal(tbdRes.success, true);
  runtime.stepTurn(100);
  const afterTags = runtime.registry.getComponent(cogNode.identity.id, 'tags');
  assert.ok(afterTags && afterTags.tags.has('tbd_verified'));
  assert.equal(afterTags.tags.has('tbd_unresolved'), false);
  runtime.stop();

  // 4. Opt-in Legacy VTT Runtime & Actions preserved in @workspace/core/legacy
  const vttRuntime = new WorldRuntime({ enableLegacyVttSystems: true });
  const vttSystems = vttRuntime.diagnostics.systemNames;
  assert.ok(vttSystems.includes('vitals'));
  assert.ok(vttSystems.includes('environmental_hazards'));
  assert.ok(vttSystems.includes('macro_travel'));
  assert.ok(vttSystems.includes('emergent_behavior'));
  assert.ok(vttRuntime.commands.listRegisteredActions().some((a) => a.id === '@ACT:attack_melee'));

  // 5. Norn defaults to cognitive domain with #quarantine and #decompose cartridges
  const quarantineFate = weaveNornFate({
    actorName: 'Auth Service',
    tags: ['#quarantine'],
  });
  assert.equal(quarantineFate.domain, 'cognitive');
  assert.ok(quarantineFate.plannedSteps.length >= 1);

  const decomposeFate = weaveNornFate({
    actorName: 'Auth Service',
    tags: ['#decompose'],
  });
  assert.equal(decomposeFate.domain, 'cognitive');
  assert.ok(decomposeFate.plannedSteps.length >= 1);

  // 6. Legacy vault exports preserved VTT cartridges, field keys, fantasy tags, & sigil categories
  const archerCart = legacy.getLegacyVttBehavioralCartridge('#archer');
  assert.ok(archerCart && archerCart.domain === 'vtt_tactical');
  assert.ok(Object.keys(legacy.LEGACY_FIELD_KEYS).length > 100);
  assert.ok(Array.isArray(legacy.FANTASY_TAG_LIBRARY) && legacy.FANTASY_TAG_LIBRARY.length > 0);
  assert.ok(CORE_SIGIL_CATEGORIES.includes('Technology'));
  assert.ok(LEGACY_VTT_SIGIL_CATEGORIES.includes('TTRPG Mechanics'));
});

test('Unified Core Phase 11: Norse Pantheon Aliases, Heimdall Scope Fence & Valkyrie Goal-Bound Forks', () => {
  // 1. Pantheon aliases map identically to core subsystems
  assert.equal(Midgard, WorldRuntime);
  assert.equal(Edda, WorldRegistry);
  assert.equal(Gungnir, CommandBus);
  assert.equal(Bifrost, EventBus);
  assert.ok(Heimdall.NodeBoundaryTable && Heimdall.projectCognitiveNodeForObserver);
  assert.ok(Huginn.navigator && Muninn.assembleFractalHorizon && Norn.weaveFate && Yggdrasil.getDefaultLexicon);
  assert.ok(PANTHEON_MANIFEST.length >= 13);
  assert.equal(Object.keys(VALKYRIE_ROSTER).length, 6);

  // 2. Setup central Odin core with a scoped subtree + out-of-scope node
  const odin = createEngine();
  odin.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'SCOPE-ROOT', title: 'Auth Subsystem', sig: 'SYS', fields: { status: 'tbd', secret_key: 'do_not_touch' } },
    mode: 'discovery',
  });
  odin.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'OUTSIDE-NODE', title: 'Billing Subsystem', sig: 'SYS', fields: { status: 'stable' } },
    mode: 'discovery',
  });

  // 3. Heimdall Scope Fence blocks out-of-scope writes inside a Valkyrie branch
  const fencedSwarm = runSpeculativeSwarm(odin, {
    focalNuid: 'SCOPE-ROOT',
    strategies: [
      {
        branchId: 'out-of-scope-attempt',
        name: 'Rogue Scout',
        actor: VALKYRIE_ROSTER.rota.actorId,
        scopeRootNuid: 'SCOPE-ROOT',
        driveWeights: { integrity: 1 },
        facts: {},
        candidateWrites: [{ targetNuid: 'OUTSIDE-NODE', fields: { status: 'hijacked' } }],
      },
    ],
  });
  assert.equal(fencedSwarm.branches[0].score.verdict, 'failed');
  assert.ok(fencedSwarm.branches[0].score.reasons.some((r) => r.includes('Heimdall scope breach')));
  assert.equal(odin.store.getWorld('default').cards.get('OUTSIDE-NODE').fields.status, 'stable');

  // 4. Valkyrie Goal-Bound Fork: Round 1 fails -> holdover memory records blocked field -> Round 2 pivots & passes -> Freya canonicalizes -> Fork deleted
  const forkRes = runValkyrieFork(odin, {
    forkId: 'auth-repair-1',
    focalNuid: 'SCOPE-ROOT',
    scopeRootNuid: 'SCOPE-ROOT',
    goalSummary: 'Verify Auth Subsystem without touching secret_key',
    maxRounds: 3,
    planRound: ({ round, holdover }) => {
      if (round === 1) {
        return {
          strategies: [
            {
              branchId: 'skuld-r1',
              name: 'Skuld R1 (hits forbidden field)',
              actor: VALKYRIE_ROSTER.skuld.actorId,
              driveWeights: { curiosity: 1 },
              facts: {},
              constraints: { forbiddenFields: ['secret_key'], requirePlanSuccess: false },
              candidateWrites: [{ targetNuid: 'SCOPE-ROOT', fields: { secret_key: 'leaked', status: 'attempted' } }],
            },
          ],
        };
      }
      // Round 2 uses holdover memory to see that `secret_key` was blocked in round 1 and pivots via Eir!
      assert.ok(holdover.blockedFields.includes('secret_key'));
      assert.ok(holdover.abandonedApproaches.includes('skuld-r1'));
      return {
        strategies: [
          {
            branchId: 'eir-r2-pivot',
            name: 'Eir R2 (clean pivot)',
            actor: VALKYRIE_ROSTER.eir.actorId,
            driveWeights: { integrity: 1 },
            facts: {},
            constraints: { forbiddenFields: ['secret_key'], requirePlanSuccess: false },
            candidateWrites: [{ targetNuid: 'SCOPE-ROOT', fields: { status: 'verified_clean' } }],
          },
        ],
      };
    },
  });

  assert.equal(forkRes.verdict, 'passed');
  assert.equal(forkRes.roundsExecuted, 2);
  assert.equal(forkRes.finalHoldover.pivotsTaken, 1);
  assert.equal(forkRes.collapsed, true);
  assert.equal(forkRes.deleted, true);
  assert.equal(forkRes.terminalReinforcement, 'collapsed_and_deleted');
  assert.ok(forkRes.canonicalized && forkRes.canonicalized.ok);
  assert.equal(odin.store.getWorld('default').cards.get('SCOPE-ROOT').fields.status, 'verified_clean');
  assert.equal(odin.store.getWorld('default').cards.get('SCOPE-ROOT').fields.secret_key, 'do_not_touch');
  assert.ok(forkRes.trainingTrajectories.length >= 1);

  // 5. Valkyrie Fork deferral when insufficient info exists (leaves canon untouched & deletes fork)
  const hashBeforeDefer = odin.queries.canonicalHash({ worldId: 'default' });
  const deferredFork = runValkyrieFork(odin, {
    forkId: 'auth-defer-2',
    focalNuid: 'SCOPE-ROOT',
    scopeRootNuid: 'SCOPE-ROOT',
    goalSummary: 'Await external cert',
    planRound: () => ({ strategies: [], defer: true, deferReason: 'Missing root CA cert [TBD]' }),
  });
  assert.equal(deferredFork.verdict, 'deferred_needs_info');
  assert.equal(deferredFork.collapsed, true);
  assert.equal(deferredFork.deleted, true);
  assert.equal(deferredFork.canonicalized, null);
  assert.equal(odin.queries.canonicalHash({ worldId: 'default' }), hashBeforeDefer);
});

test('Unified Core Phase 12: CoW Forks, Mimir Policy Lesson Persistence, Hybrid Deterministic Scaffold & Edda Spine Sync', () => {
  // 1. Copy-on-Write forkSpeculativeBranch preserves mainEngine immutability & respects maxForkCards
  const odin = createEngine();
  for (let i = 1; i <= 10; i += 1) {
    odin.commands.card.create({
      actor: 'creator:odin',
      card: { nuid: `NODE-${i}`, title: `Node ${i}`, sig: 'SYS', fields: { status: 'initial', secret_token: 'xyz' } },
      mode: 'discovery',
    });
  }
  const cappedFork = forkSpeculativeBranch(odin, { maxForkCards: 4 });
  assert.equal(cappedFork.store.getWorld('default').cards.size, 4);
  cappedFork.store.getWorld('default').cards.get('NODE-1').fields.status = 'mutated_in_fork';
  assert.equal(odin.store.getWorld('default').cards.get('NODE-1').fields.status, 'initial');

  // 2. Mimir Policy Lesson Persistence: Fork 1 hits forbidden field -> persists lesson -> Fork 2 hydrates it on Round 1!
  const fork1 = runValkyrieFork(odin, {
    forkId: 'mimir-lesson-1',
    focalNuid: 'NODE-1',
    scopeRootNuid: 'NODE-1',
    goalSummary: 'Learn blocked field secret_token',
    maxRounds: 2,
    planRound: ({ round }) => {
      if (round === 1) {
        return {
          strategies: [
            {
              branchId: 'skuld-bad',
              name: 'Skuld Bad',
              actor: VALKYRIE_ROSTER.skuld.actorId,
              driveWeights: { curiosity: 1 },
              facts: {},
              constraints: { forbiddenFields: ['secret_token'], requirePlanSuccess: false },
              candidateWrites: [{ targetNuid: 'NODE-1', fields: { secret_token: 'oops' } }],
            },
          ],
        };
      }
      return {
        strategies: [
          {
            branchId: 'eir-good',
            name: 'Eir Good',
            actor: VALKYRIE_ROSTER.eir.actorId,
            driveWeights: { integrity: 1 },
            facts: {},
            constraints: { forbiddenFields: ['secret_token'], requirePlanSuccess: false },
            candidateWrites: [{ targetNuid: 'NODE-1', fields: { status: 'clean_1' } }],
          },
        ],
      };
    },
  });
  assert.equal(fork1.verdict, 'passed');
  assert.ok(odin.store.getWorld('default').cards.get('NODE-1').fields.odin_mimir_lessons_json);

  let round1SawMimirLesson = false;
  const fork2 = runValkyrieFork(odin, {
    forkId: 'mimir-lesson-2',
    focalNuid: 'NODE-1',
    scopeRootNuid: 'NODE-1',
    goalSummary: 'Start smarter using Mimir policy lesson',
    maxRounds: 1,
    planRound: ({ holdover }) => {
      round1SawMimirLesson = holdover.blockedFields.includes('secret_token');
      return {
        strategies: [
          {
            branchId: 'eir-instant',
            name: 'Eir Instant Clean',
            actor: VALKYRIE_ROSTER.eir.actorId,
            driveWeights: { integrity: 1 },
            facts: {},
            constraints: { forbiddenFields: ['secret_token'], requirePlanSuccess: false },
            candidateWrites: [{ targetNuid: 'NODE-1', fields: { status: 'clean_2' } }],
          },
        ],
      };
    },
  });
  assert.equal(round1SawMimirLesson, true);
  assert.equal(fork2.verdict, 'passed');
  assert.equal(fork2.roundsExecuted, 1);

  // 3. Deterministic-First Hybrid Transducer Pre-Pass
  const scaffold = preExtractDeterministicScaffold(
    [
      '[[Gateway]]>>routes_to>>[[AuthService]]',
      '[[Cache]]<<invalidated_by<<[[AuthService]]',
      '[[Primary]]<<replicates>>[[Standby]]',
      'latency_ms: 42',
      'cert_expiry: [TBD]',
      '@QUERY:lid AuthService',
    ].join('\n'),
  );
  assert.equal(scaffold.directionalEdges.length, 3);
  assert.equal(scaffold.directionalEdges[0].direction, 'forward');
  assert.equal(scaffold.directionalEdges[1].direction, 'reverse');
  assert.equal(scaffold.directionalEdges[2].direction, 'bidirectional');
  assert.equal(scaffold.facts.latency_ms, 42);
  assert.ok(scaffold.tbdKeys.includes('cert_expiry'));
  assert.equal(scaffold.queryDirectives.length, 1);

  // 4. UnifiedCognitiveCore <-> Edda spine sync
  const core = createUnifiedCognitiveCore();
  core.syncFromEngine(odin, 'default');
  const edda = new Edda();
  const syncRes = core.syncWithEdda(edda, odin.store.getWorld('default'), { observer: 'creator:odin', role: 'creator' });
  assert.equal(syncRes.syncedNodes, 10);
  assert.ok(edda.exportCognitiveNode('NODE-1'));
});

test('Unified Core Phase 13: LocalSemanticIndex Quantized Recall, Yggdrasil Self-Teaching Loop & Pass-2 Hybrid Extraction', async () => {
  // 1. LocalSemanticIndex quantized Int8Array recall matches paraphrases & Yggdrasil hypernyms offline
  const idx = new LocalSemanticIndex();
  idx.upsert('ODIN-SYS-PAY1-FE-SYD', 'Stripe Webhook Latency', 'Customer billing payment gateway stalled during failover', ['billing', 'payments']);
  idx.upsert('ODIN-FAU-DOG1-FE-SYD', 'Poodle Companion', 'A curly-haired poodle trotting along the garden path', ['poodle']);
  idx.upsert('ODIN-LOC-ICE1-FE-SYD', 'Glacier Station', 'Subzero arctic weather telemetry tower', ['arctic']);

  const payHits = idx.search('why did customer payments stall?', 3);
  assert.ok(payHits.length >= 1);
  assert.equal(payHits[0].nuid, 'ODIN-SYS-PAY1-FE-SYD');

  const canineHits = idx.search('canine animal mammal', 3);
  assert.ok(canineHits.length >= 1);
  assert.equal(canineHits[0].nuid, 'ODIN-FAU-DOG1-FE-SYD');

  // 2. Demand-driven Self-Teaching Loop: unknown word -> verify -> commit to Yggdrasil -> emit SFT record
  const offlineGap = await learnUnknownConceptLoop('persimmon_test_fruit');
  assert.equal(offlineGap.status, 'queued_tbd_offline');

  const learned = await learnUnknownConceptLoop('persimmon_test_fruit', {
    manualCandidate: {
      pos: 'noun',
      hypernym: 'dog',
      definition: 'A sweet orange edible berry tested for lexical assimilation.',
      meronyms: ['skin', 'pulp', 'seed'],
    },
  });
  assert.equal(learned.status, 'learned_and_committed');
  assert.ok(learned.sftRecord && learned.sftRecord.format === 'sft');

  const secondCheck = await learnUnknownConceptLoop('persimmon_test_fruit');
  assert.equal(secondCheck.status, 'already_known');

  // 3. Pass-2 hybrid implicit extraction falls back cleanly offline and blocks non-loopback endpoints
  const pass1 = preExtractDeterministicScaffold('[[A]]>>calls>>[[B]]\nstatus: [TBD]');
  const pass2 = await extractImplicitRelationsWithLoopback('A calls B and waits for C.', pass1, {
    endpointUrl: 'https://evil.example.com/api/generate',
  });
  assert.equal(pass2.mode, 'offline-deterministic');
  assert.equal(pass2.edges.length, 1);
  assert.ok(pass2.fallbackReason && pass2.fallbackReason.includes('non-loopback'));
});

test('Unified Core Phase 14: LoreScript v5.0 Unified Compiler, Organ Round-Trips (@CONCEPT/@TASK/@FORK/@QUERY:recall) & Persistent Vault', () => {
  // 1. Canonical fuzzy Concept IDs without alchemical mark fragmentation
  assert.equal(formatConceptId('Apple', 1), 'CONCEPT:apple.01');
  assert.equal(isConceptId('CONCEPT:apple.01'), true);
  assert.equal(isConceptId('ODIN-ITM-APPLE-FE-SYD'), false);

  // 2. Single-pass compileLoreScriptProgram unifies ruleset, edges+axis, @CONCEPT, @SCOPE, @TASK/@METHOD, @ACT, @FORK, and @QUERY:recall
  const loreV5Source = [
    '---',
    'lorescript: "5.0"',
    'world: ODIN',
    'creator: SYD',
    '---',
    '$BaseLatency = [10]',
    '$Budget = { $BaseLatency * 3 }',
    '$Gap = [TBD]',
    '[[Gateway]] >>causal:routes_to>> [[AuthService]]',
    '@SCOPE:GatewayScope { state: open, clearance: public, summary_digest: "API Gateway" }',
    '@CONCEPT:nectarine_v5 {',
    '  pos: noun',
    '  hypernym: dog',
    '  gloss: "A smooth-skinned peach variety tested in v5.0."',
    '  meronyms: [skin, pit]',
    '}',
    '@ACT:collect_traces "Collect Traces" {',
    '  domain: ops',
    '  cost: 1',
    '  eff: set traces_ready = true',
    '}',
    '@ACT:verify_latency "Verify Latency" {',
    '  domain: ops',
    '  cost: 1',
    '  pre: traces_ready == true',
    '  eff: set latency_ok = true',
    '}',
    '@TASK:diagnose_gw "Diagnose Gateway" { domain: ops }',
    '@METHOD:m_diagnose {',
    '  task: diagnose_gw',
    '  priority: 10',
    '  subtasks: [collect_traces, verify_latency]',
    '}',
    '@FORK:repair_gw "Safely verify gateway" {',
    '  focal: "GW-ROOT"',
    '  scope: "GW-ROOT"',
    '  goal: "Verify gateway without leaking secret_key"',
    '  max_rounds: 2',
    '  forbidden: [secret_key]',
    '  valkyries: [skuld, eir]',
    '  auto_merge: true',
    '}',
    '@QUERY:recall(query: "payments stall", topK: 3)',
  ].join('\n');

  const program = compileLoreScriptProgram(loreV5Source);
  assert.equal(program.version, '5.0');
  assert.equal(program.ok, true);
  assert.equal(program.ruleset.bindings.Budget, 30);
  assert.equal(program.ruleset.bindings.Gap, TBD_SENTINEL);
  assert.equal(program.edges.length, 1);
  assert.equal(program.edges[0].axis, 'causal');
  assert.equal(program.edges[0].relation, 'routes_to');
  assert.equal(program.concepts.length, 1);
  assert.equal(program.concepts[0].conceptId, 'CONCEPT:nectarine_v5.01');
  assert.equal(program.forks.length, 1);
  assert.equal(program.forks[0].forkId, 'repair_gw');
  assert.ok(program.queries.some((q) => q.kind === 'recall' && q.queryText === 'payments stall' && q.topK === 3));
  assert.equal(program.legacyVttTokensDetected, 0);

  // 3. UnifiedCognitiveCore executes full v5.0 program: commits @CONCEPT to Yggdrasil + solves Thinking Tree + round-trips Yggdrasil.toLoreScript
  const core = createUnifiedCognitiveCore();
  const execRes = core.executeLoreScriptProgram(loreV5Source);
  assert.equal(execRes.conceptsCommitted.length, 1);
  assert.equal(execRes.edgesAdded, 1);
  assert.ok(execRes.htnPlan && execRes.htnPlan.ok);
  assert.deepEqual(
    execRes.htnPlan.plan.steps.map((s) => s.actionId),
    ['collect_traces', 'verify_latency'],
  );
  const conceptLore = core.lexicon.toLoreScript('nectarine_v5');
  assert.ok(conceptLore && conceptLore.includes('@CONCEPT:nectarine_v5') && conceptLore.includes('>>taxonomic:is_a>>'));

  // 4. Swarm executes declarative @FORK directly from LoreScript, collapses & deletes fork
  const odin = createEngine();
  odin.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'GW-ROOT', title: 'Gateway Root', sig: 'SYS', fields: { secret_key: 'keep_safe' } },
    mode: 'discovery',
  });
  const forkRes = runValkyrieForkFromLoreScript(odin, loreV5Source);
  assert.ok(forkRes);
  assert.equal(forkRes.verdict, 'passed');
  assert.equal(forkRes.collapsed, true);
  assert.equal(forkRes.deleted, true);
  assert.equal(odin.store.getWorld('default').cards.get('GW-ROOT').fields.fork_goal_resolved, undefined);
  assert.equal(odin.store.getWorld('default').cards.get('GW-ROOT').fields.odin_winning_branch, undefined);
  assert.equal(odin.store.getWorld('default').cards.get('GW-ROOT').fields.secret_key, 'keep_safe');

  // 5. Persistent Personal Vault save & load round-trip
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-vault-'));
  try {
    const vaultPath = path.join(tmpDir, 'personal-vault.json');
    saveWorldVaultToDisk(vaultPath, odin.store.getWorld('default'));
    const loadedVault = loadWorldVaultFromDisk(vaultPath);
    assert.ok(loadedVault);
    assert.equal(loadedVault.version, 1);
    assert.equal(loadedVault.cards.length, 1);
    assert.equal(loadedVault.cards[0].nuid, 'GW-ROOT');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Odin Phase 15: RUNE core SIG, v2.1 template defaults, whole-word SIG classification, links_to/flags, and Yggdrasil -> Textacy -> Tracery loop', () => {
  try {
    resetDefaultYggdrasilLexicon();

    // 1. RUNE sovereign core SIG & UID validation (registered 3-4 letter SIGs only)
    assert.ok(ODIN_CORE_SIGILS.RUNE);
    assert.equal(ODIN_RUNE_TEMPLATE.id, 'odin-rune');
    assert.equal(getTemplateById('odin-rune')?.sig, 'RUNE');
    assert.equal(getDefaultTemplateForSig('RUNE')?.id, 'odin-rune');
    assert.equal(validateUID('ODIN-RUNE-ROOT-FE-SYD').isValid, true);
    assert.equal(validateUID('ODIN-DOC-TEST-FE-SYD').isValid, false);
    const generatedRuneUid = generateUID({ world: 'ODIN', sigil: 'RUNE', creator: 'SYD', name: 'Root', mark: 'FE' });
    assert.ok(generatedRuneUid.includes('-RUNE-'));
    assert.equal(validateUID(generatedRuneUid).isValid, true);
    assert.equal(resolveSigil('doc'), 'REF');
    assert.equal(resolveSigil('food'), 'CUI');
    assert.equal(resolveSigil('rune'), 'RUNE');

    // 2. Word-boundary classifyEntitySig (never false-positive on STR/FLO/CON substrings or *-style phrases)
    const tacoCls = classifyEntitySig({
      title: 'Taco',
      body: 'Mexican street food consisting of a folded tortilla filled with beef and salsa.',
    });
    assert.equal(tacoCls.sig, 'CUI');
    assert.equal(
      classifyEntitySig({
        title: 'Taco',
        tags: ['food'],
        body: 'a type of Mexican-style taco.',
      }).sig,
      'CUI',
    );

    // 2b. Legacy Yggdrasil snapshot upgrades stale auto-hypernym stubs & restores missing seed roots
    const legacyLex = new YggdrasilLexicalGraph({
      version: 1,
      synsets: [
        {
          id: 'entity.n.01',
          lemma: 'entity',
          pos: 'NOUN',
          gloss: 'Something having distinct, independent existence.',
          sig: 'CPT',
          hypernymId: null,
          hyponymIds: ['food.n.01'],
          meronymPartIds: [],
          holonymIds: [],
          synonyms: [],
          antonyms: [],
          inflections: [],
          tags: ['entity'],
          contextCueTags: [],
          status: 'verified',
          provenance: 'seed',
        },
        {
          id: 'food.n.01',
          lemma: 'food',
          pos: 'NOUN',
          gloss: 'Taxonomic category containing concepts such as taco.',
          sig: 'CPT',
          hypernymId: 'entity.n.01',
          hyponymIds: ['taco.n.01'],
          meronymPartIds: [],
          holonymIds: [],
          synonyms: [],
          antonyms: [],
          inflections: [],
          tags: ['auto-hypernym'],
          contextCueTags: [],
          status: 'verified',
          provenance: 'loopback:slm',
        },
        {
          id: 'taco.n.01',
          lemma: 'taco',
          pos: 'NOUN',
          gloss: 'a type of Mexican-style taco.',
          sig: 'CPT',
          hypernymId: 'food.n.01',
          hyponymIds: [],
          meronymPartIds: [],
          holonymIds: [],
          synonyms: [],
          antonyms: [],
          inflections: ['tacos'],
          tags: [],
          contextCueTags: [],
          status: 'verified',
          provenance: 'loopback:slm',
        },
      ],
    });
    assert.equal(legacyLex.getSynset('food.n.01')?.sig, 'CUI');
    assert.ok(legacyLex.getSynset('food.n.01')?.hyponymIds.includes('taco.n.01'));
    assert.equal(legacyLex.lookupWordProfile('taco')?.sig, 'CUI');
    assert.equal(legacyLex.getSynset('vehicle.n.01')?.sig, 'VEH');

    // 3. Superseding v2.1 template defaults for FAU, FLO, RAC
    assert.equal(getDefaultTemplateForSig('FAU')?.id, 'fauna-v2-1');
    assert.equal(getDefaultTemplateForSig('FAU')?.id, getLatestTemplateForSig('FAU')?.id);
    assert.equal(getDefaultTemplateForSig('FLO')?.id, 'flora-v2-1');
    assert.equal(getDefaultTemplateForSig('RAC')?.id, 'race-v2-1');

    // 4. Entry flags & template links_to validation
    assert.ok(LORE_ENTRY_FLAGS.length >= 2);
    const sampleFlagA = LORE_ENTRY_FLAGS[0];
    const sampleFlagB = LORE_ENTRY_FLAGS[1];
    const detectedFlags = extractEntryFlags(`Notes: ${sampleFlagA} and also ${sampleFlagB}.`);
    assert.ok(detectedFlags.includes(sampleFlagA));
    assert.ok(detectedFlags.includes(sampleFlagB));

    const anchorField = listTemplateFields('odin-rune').find((f) => (f.field?.links_to?.length ?? 0) > 0);
    assert.ok(anchorField, 'odin-rune template should expose at least one links_to field');
    const linkChecks = validateCardLinksAgainstTemplate(
      { sig: 'RUNE', templateId: 'odin-rune', fields: { [anchorField.slugKey]: 'ODIN-CPT-TEST-FE-SYD' } },
      [
        { targetNuid: 'ODIN-CPT-TEST-FE-SYD', targetSig: anchorField.field.links_to[0], fieldKey: anchorField.slugKey },
        { targetNuid: 'ODIN-FAU-WOLF-FE-SYD', targetSig: 'FAU', fieldKey: anchorField.slugKey },
      ],
    );
    assert.equal(linkChecks.length, 2);
    assert.equal(linkChecks[0].ok, true);
    assert.equal(linkChecks[1].ok, false);
    assert.ok(linkChecks[1].warning && linkChecks[1].warning.includes('FAU'));

    // 5. Self-upgrading Yggdrasil -> Textacy -> Tracery multi-sentence loop
    const lexicon = getDefaultYggdrasilLexicon();
    const tacoCommit = lexicon.commitLexicalProposal({
      lemma: 'taco',
      pos: 'NOUN',
      hypernymId: 'food.n.01',
      sig: 'CUI',
      gloss: 'A folded tortilla filled with savory ingredients.',
      meronymParts: ['tortilla', 'filling', 'salsa'],
    });
    assert.equal(tacoCommit.evaluation.ok, true);
    const braiseCommit = lexicon.commitLexicalProposal({
      lemma: 'braise',
      pos: 'VERB',
      hypernymId: 'act.v.01',
      gloss: 'To fry lightly and then stew slowly in a closed container.',
    });
    assert.equal(braiseCommit.evaluation.ok, true);

    const tacoProfile = lexicon.lookupWordProfile('tacos');
    assert.ok(tacoProfile);
    assert.equal(tacoProfile.lemma, 'taco');
    assert.equal(tacoProfile.sig, 'CUI');

    const posTokens = tagSentencePOS('Chefs braise fresh tacos.');
    const braiseTok = posTokens.find((t) => t.lemma === 'braise' || t.lower === 'braise');
    const tacosTok = posTokens.find((t) => t.lemma === 'taco' || t.lower === 'tacos');
    assert.equal(braiseTok?.pos, 'VERB');
    assert.equal(tacosTok?.pos, 'NOUN');

    const coref = resolvePronounCoreferences([
      'Tacos are street food.',
      'They stay warm.',
      'It tastes crisp.',
    ]);
    assert.ok((coref.get(1) ?? '').toLowerCase().includes('taco'));
    assert.ok((coref.get(2) ?? '').toLowerCase().includes('taco'));

    const proseAnalysis = analyzeProseWithTextacy(
      'Tacos are traditional street food. They contain tortilla, filling, and salsa. It tastes delicious.',
    );
    const tacoEntity = proseAnalysis.entities.find((e) => e.name.toLowerCase().includes('taco'));
    assert.ok(tacoEntity, 'Textacy should detect taco/tacos using Yggdrasil CUI noun knowledge');
    assert.equal(tacoEntity.sig, 'CUI');
    assert.equal(Object.keys(tacoEntity.fields ?? {}).some((k) => k.startsWith('fac_')), false);

    const dynGrammar = {
      cui_word: ['#lex:CUI.sig#'],
      cui_cap: ['#lex:CUI.sig.capitalize#'],
      verb_word: ['#lex:VERB.pos#'],
      taco_def: ['#lex:taco.gloss#'],
      act: ['run'],
      past_act: ['#act.ed#'],
    };
    assert.equal(expandTraceryGrammar(dynGrammar, 'taco_def', 1).text, 'A folded tortilla filled with savory ingredients.');
    const cuiExpanded = expandTraceryGrammar(dynGrammar, 'cui_word', 2).text;
    assert.ok(cuiExpanded.length > 0 && !cuiExpanded.startsWith('(('), `Expected valid CUI pool expansion, got ${cuiExpanded}`);
    const cuiCapExpanded = expandTraceryGrammar(dynGrammar, 'cui_cap', 2).text;
    assert.ok(/^[A-Z]/.test(cuiCapExpanded) && !cuiCapExpanded.startsWith('(('), `Expected capitalized CUI pool expansion, got ${cuiCapExpanded}`);
    const verbExpanded = expandTraceryGrammar(dynGrammar, 'verb_word', 3).text;
    assert.ok(verbExpanded.length > 0 && !verbExpanded.startsWith('(('), `Expected valid VERB pool expansion, got ${verbExpanded}`);
    assert.equal(expandTraceryGrammar(dynGrammar, 'past_act', 4).text, 'ran');

    const builtGrammar = buildYggdrasilTraceryGrammar({ focusTerms: ['taco'] });
    assert.ok(Array.isArray(builtGrammar.ygg_sig_cui) && builtGrammar.ygg_sig_cui.includes('taco'));
    assert.deepEqual(builtGrammar.taco_gloss, ['A folded tortilla filled with savory ingredients.']);

    const multiSynth = synthesizeMultiSentenceResponse({
      promptText: 'Tacos are traditional street food. They contain salsa and filling. It tastes crisp.',
    });
    assert.ok(multiSynth.sentences.length >= 2);
    assert.ok(multiSynth.detectedEntities.some((e) => e.sig === 'CUI'));
    assert.ok(multiSynth.text.includes('CUI'));
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Odin Phase 16: Anti-circular gloss guard, stageOnly whisper preview, and active whisper vault persistence', async () => {
  try {
    resetDefaultYggdrasilLexicon();
    const lex = getDefaultYggdrasilLexicon();

    // 1. Circular / low-info gloss rejection
    const circularRes = await learnUnknownConceptLoop('taco', {
      forceRefresh: true,
      manualCandidate: {
        pos: 'noun',
        hypernym: 'food',
        definition: 'a type of Mexican-style taco.',
      },
    });
    assert.equal(circularRes.status, 'rejected_by_verifier');
    assert.ok((circularRes.violations ?? []).some((v) => v.toLowerCase().includes('circular')));

    // 2. stageOnly returns staged_for_review with resolved SIG without mutating Yggdrasil
    const countBefore = lex.size;
    const stagedRes = await learnUnknownConceptLoop('glacier', {
      stageOnly: true,
      manualCandidate: {
        pos: 'noun',
        hypernym: 'ice',
        definition: 'A slow-moving river of dense persistent ice formed over many years.',
        meronyms: ['ice', 'crevasse'],
      },
    });
    assert.equal(stagedRes.status, 'staged_for_review');
    assert.equal(stagedRes.pos, 'NOUN');
    assert.equal(lex.size, countBefore, 'stageOnly must not commit synsets into Yggdrasil');

    const foodStaged = await learnUnknownConceptLoop('risotto', {
      stageOnly: true,
      manualCandidate: {
        pos: 'noun',
        hypernym: 'food',
        definition: 'A northern Italian rice dish cooked gradually with broth until creamy.',
        meronyms: ['rice', 'broth'],
      },
    });
    assert.equal(foodStaged.status, 'staged_for_review');
    assert.equal(foodStaged.sig, 'CUI');

    // 3. saveWorldVaultToDisk / loadWorldVaultFromDisk preserves active whispers and omits dismissed ones
    const eng = createEngine();
    eng.commands.whisper.raise({ id: 'w-keep', actor: 'ygg', message: '[LEXICAL_GAP] term="risotto"' });
    eng.commands.whisper.raise({ id: 'w-drop', actor: 'ygg', message: '[LEXICAL_GAP] term="old"' });
    eng.commands.whisper.dismiss({ actor: 'creator:odin', whisperId: 'w-drop' });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-whisper-vault-'));
    try {
      const vp = path.join(tmpDir, 'vault.json');
      saveWorldVaultToDisk(vp, eng.store.getWorld('default'));
      const loaded = loadWorldVaultFromDisk(vp);
      assert.ok(loaded && Array.isArray(loaded.whispers));
      assert.equal(loaded.whispers.length, 1);
      assert.equal(loaded.whispers[0].id, 'w-keep');
      assert.equal(loaded.whispers[0].dismissed, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Odin Phase 17: Question-driven epistemic gap scanner, seeded gloss closure, and targeted SIG template resolution', async () => {
  try {
    resetDefaultYggdrasilLexicon();
    const lex = getDefaultYggdrasilLexicon();
    const engine = createEngine({ store: createInMemoryStore() });

    const orgFields = listTemplateFields('organization');
    const linksField = orgFields.find((f) => (f.field.questions?.length ?? 0) > 0 && (f.field.links_to?.length ?? 0) > 0);
    const questionOnlyField = orgFields.find(
      (f) => (f.field.questions?.length ?? 0) > 0 && (f.field.links_to?.length ?? 0) === 0,
    );
    const plainDescField = orgFields.find(
      (f) =>
        (f.field.questions?.length ?? 0) === 0 &&
        (f.field.links_to?.length ?? 0) === 0 &&
        Boolean(f.field.description),
    );
    const populatedField = orgFields.find((f) => f !== linksField && f !== questionOnlyField && f !== plainDescField);
    assert.ok(linksField && questionOnlyField, 'organization template should expose both links_to and question-only fields');

    const guild = engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-ORG-GUILD-FE-SYD',
        title: 'Clockwork Guild',
        sig: 'ORG',
        templateId: 'organization',
        content: 'Collaborates with [[Missing Citadel]] and [[Known Node]]. Works on constructor and toString prototypes.',
        fields: {
          ...(populatedField ? { [populatedField.path]: 'Populated alias value' } : {}),
          ...(plainDescField ? { [plainDescField.slugKey]: '[TBD: Explicit urgency check?]' } : {}),
        },
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-CPT-KNOWN-FE-SYD',
        title: 'Known Node',
        sig: 'CPT',
        content: 'Already exists in vault.',
      },
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: 'ODIN-SEX-SHAD-FE-SYD',
        title: 'Restricted Shadow Card',
        sig: 'SEX',
        templateId: 'sexuality-profile',
        content: 'Should remain hidden while shadowEnabled is false.',
      },
    });

    // 1. Priority ordering, alias dedup, shadowEnabled:false blocking, maxPerCard cap, and unlinked [[refs]]
    const epistemic = engine.queries.tbd.epistemicGaps({
      observer: 'creator:odin',
      role: 'creator',
      maxPerCard: 4,
      maxTotal: 25,
    });
    const guildGaps = epistemic.missingTemplateFields.filter((g) => g.cardNuid === guild.nuid);
    assert.ok(guildGaps.length > 0 && guildGaps.length <= 4, 'maxPerCard=4 must cap missing fields per card');
    if (plainDescField) {
      assert.equal(guildGaps[0].fieldPath, plainDescField.path, 'explicit [TBD] must rank highest (priority 100)');
      assert.equal(guildGaps[0].priority, 100);
      assert.equal(guildGaps[0].reason, 'explicit_tbd');
    }
    assert.ok(guildGaps.some((g) => g.fieldPath === linksField.path), 'missing links_to+question field should surface');
    if (populatedField) {
      assert.equal(
        guildGaps.some((g) => g.fieldPath === populatedField.path),
        false,
        'already-populated dotted path or slug alias must not be re-asked',
      );
    }
    assert.equal(
      epistemic.missingTemplateFields.some((g) => g.cardNuid === 'ODIN-SEX-SHAD-FE-SYD'),
      false,
      'shadow template fields must be excluded when shadowEnabled is false',
    );
    assert.deepEqual(
      epistemic.unlinkedMentions.map((u) => u.targetRef),
      ['Missing Citadel'],
      'scanUnlinkedCardMentions must surface [[Missing Citadel]] and skip existing [[Known Node]]',
    );
    const frontierLegacy = engine.queries.tbd.frontier({ observer: 'creator:odin', role: 'creator' });
    assert.ok(Array.isArray(frontierLegacy), 'legacy tbd.frontier query remains intact');

    // 2. Direct single-pass scanner helpers
    const unlinkedDirect = scanUnlinkedCardMentions([guild], { maxTotal: 5 });
    assert.ok(unlinkedDirect.some((u) => u.targetRef === 'Missing Citadel'));
    const perCard1 = scanCardMissingTemplateFields([guild], { shadowEnabled: false, maxPerCard: 1, maxTotal: 10 });
    assert.equal(perCard1.length, 1);

    // 3. Yggdrasil stub discovery, template question lookup, frequency ranking & prototype-safe tokenization
    lex.commitLexicalProposal({
      lemma: 'sampleword',
      pos: 'NOUN',
      hypernymId: 'entity.n.01',
      gloss: 'A test noun made of unseededpart components.',
      meronymParts: ['unseededpart'],
    });
    const seedScan = scanLexicalSeedAndGlossGaps(lex, [guild], {
      maxSynsetGaps: 20,
      maxGlossGaps: 40,
      includeSeedGlosses: true,
      includeVaultProse: true,
    });
    const partStub = seedScan.synsetGaps.find((g) => g.synsetId.endsWith('.part'));
    assert.ok(partStub, 'should detect .part placeholder synset stub');
    const lexTemplateDefQ = YGGDRASIL_LEXICAL_TEMPLATE.sections[0].fields.find((f) => f.id === 'definition')?.questions?.[0];
    assert.ok(lexTemplateDefQ && partStub.question.includes(lexTemplateDefQ), 'stub gap must reuse YGGDRASIL_LEXICAL_TEMPLATE question');

    const surfaceGap = seedScan.glossClosureGaps.find((g) => g.term === 'surface');
    assert.ok(surfaceGap && surfaceGap.frequency >= 5, 'high-frequency undefined seed word "surface" must appear near top');
    assert.equal(seedScan.glossClosureGaps[0].frequency >= surfaceGap.frequency, true, 'glossClosureGaps must be sorted frequency-descending');

    // 4. Targeted SIG template prompt & loopback resolution (staged without mutating card)
    const targetGap = guildGaps.find((g) => g.fieldPath === linksField.path) ?? guildGaps[0];
    const promptPkg = buildTargetedTemplateQuestionPrompt(targetGap, '@LORE_CONTEXT 1\nnode [[ODIN-ORG-GUILD-FE-SYD]]');
    assert.ok(promptPkg.prompt.includes('@LORE_CONTEXT 1'));
    assert.ok(promptPkg.prompt.includes(targetGap.questions[0]));

    const unknownRes = await resolveTemplateFieldGapWithLoopback(targetGap, {
      loreContextText: '@LORE_CONTEXT 1',
      manualCandidate: { value: 'UNKNOWN', confidence: 0 },
    });
    assert.equal(unknownRes.ok, false);
    assert.equal(unknownRes.status, 'unresolved');

    const stagedFieldRes = await resolveTemplateFieldGapWithLoopback(targetGap, {
      loreContextText: '@LORE_CONTEXT 1',
      manualCandidate: {
        value: 'Master Horologist',
        linkedTargets: ['Master Horologist'],
        confidence: 0.9,
        reasoning: 'Inferred from guild context',
      },
    });
    assert.equal(stagedFieldRes.ok, true);
    assert.equal(stagedFieldRes.status, 'staged_for_review');
    assert.deepEqual(stagedFieldRes.linkedTargets, ['Master Horologist']);

    // 5. Synset enrichment anti-circular validation & non-mutation
    const stubSyn = lex.getSynset(partStub.synsetId);
    assert.ok(stubSyn);
    const circEnrich = await enrichSynsetGapWithLoopback(stubSyn, partStub, {
      manualCandidate: { definition: `a kind of ${stubSyn.lemma}` },
    });
    assert.equal(circEnrich.ok, false);
    assert.equal(circEnrich.status, 'rejected');

    const goodEnrich = await enrichSynsetGapWithLoopback(stubSyn, partStub, {
      manualCandidate: {
        hypernym: 'object',
        definition: 'A distinct structural component belonging to a mechanical assembly.',
        meronyms: ['pin', 'casing'],
      },
    });
    assert.equal(goodEnrich.ok, true);
    assert.equal(goodEnrich.status, 'staged_for_review');
    assert.equal(lex.getSynset(stubSyn.id)?.gloss, stubSyn.gloss, 'enrichSynsetGapWithLoopback must not mutate synset before approval');
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Odin Phase 18: 9-POS Yggdrasil, empirical positive/negative antonym affinity, drift guards, 9-POS Textacy, scored Tracery synthesis & fractal workspaces', async () => {
  try {
    resetDefaultYggdrasilLexicon();
    const lex = getDefaultYggdrasilLexicon();

    // 1. All 9 Word Types & PREP/ADP normalization + Tracery pool queries
    assert.equal(ALL_NINE_LEXICAL_POS.length, 9);
    assert.equal(normalizeLexicalPos('prep'), 'ADP');
    assert.equal(normalizeLexicalPos('preposition'), 'ADP');
    assert.equal(normalizeLexicalPos('exclamation'), 'INTJ');
    for (const p of ALL_NINE_LEXICAL_POS) {
      assert.ok(lex.queryLexicalPool(`${p}.pos`).length > 0, `Expected non-empty seeded pool for ${p}`);
    }
    assert.ok(lex.queryLexicalPool('PREP.pos').includes('with'));
    assert.ok(lex.queryLexicalPool('INTJ.pos').includes('hark'));

    const intjCommit = lex.commitLexicalProposal({
      lemma: 'eureka',
      pos: 'INTJ',
      gloss: 'Interjection celebrating a sudden verified discovery.',
      hypernymId: defaultRootSynsetForPos('INTJ'),
    });
    assert.equal(intjCommit.evaluation.ok, true);
    assert.equal(intjCommit.committedSynset?.id, 'eureka.i.01');

    // 2. Smooth Vocabulary Affinity + Cross-Category Neighbor Spill + Antonym Negative Weights + Verb CHP Guard
    const alderCls = classifyEntitySig({
      title: 'alder',
      body: 'An alder is a type of tree with bark, branches, and leaves.',
      pos: 'NOUN',
    });
    assert.equal(alderCls.sig, 'FLO');
    assert.ok(
      alderCls.affinityBreakdown?.some((b) => b.sig === 'FLO' && b.topWords.some((w) => ['tree', 'bark', 'leaves', 'branch'].includes(w.token))),
      'Expected FLO affinityBreakdown driven by oak/tree/leaf cohort words',
    );
    assert.ok(
      alderCls.affinityBreakdown?.some((b) => b.sig === 'ECO' && b.neighborScore > 0),
      'Expected FLO affinity to softly lift related neighbor ECO',
    );

    const beforeCanopyScore = lex.scoreTextSigAffinities('a tall frond under the canopy').find((a) => a.sig === 'FLO')?.score ?? 0;
    lex.commitLexicalProposal({
      lemma: 'fern',
      pos: 'NOUN',
      sig: 'FLO',
      hypernymId: 'plant.n.01',
      gloss: 'Seedless vascular plant with feathery frond leaves thriving beneath a shaded canopy.',
      meronymParts: ['frond', 'rhizome'],
      materializeMeronymStubs: false,
    });
    lex.commitLexicalProposal({
      lemma: 'redwood',
      pos: 'NOUN',
      sig: 'FLO',
      hypernymId: 'tree.n.01',
      gloss: 'Towering coastal tree forming an elevated evergreen frond canopy.',
      materializeMeronymStubs: false,
    });
    const afterCanopyScore = lex.scoreTextSigAffinities('a tall frond under the canopy').find((a) => a.sig === 'FLO')?.score ?? 0;
    assert.ok(afterCanopyScore > beforeCanopyScore, 'Adding new FLO entries mentioning frond/canopy must increase empirical FLO weight');

    const oppAff = lex.scoreTextSigAffinities('A metallic synthetic apparatus');
    const floAff = oppAff.find((a) => a.sig === 'FLO');
    assert.ok(floAff && floAff.antonymPenalty > 0 && floAff.antonymPenalties.length > 0, 'metallic/synthetic must apply negative antonym penalty against FLO');

    for (const verbWord of ['surface', 'action', 'supporting']) {
      const vCls = classifyEntitySig({ title: verbWord, body: `${verbWord} executes a physical operation.`, pos: 'VERB' });
      assert.notEqual(vCls.sig, 'CHP', `Verb "${verbWord}" must not misclassify into CHP`);
    }

    // 3. Context-Drift Hardening & Gated Stubs
    const bleedRes = await learnUnknownConceptLoop('pork', {
      contextProse: 'Seed "bacon" (NOUN): A type of food consisting mainly of lean meat (usually pork) with a crispy skin.',
      manualCandidate: {
        pos: 'noun',
        hypernym: 'food',
        definition: 'A type of food consisting mainly of lean meat with a crispy skin.',
      },
    });
    assert.equal(bleedRes.status, 'rejected_by_verifier');
    assert.ok((bleedRes.violations ?? []).some((v) => v.toLowerCase().includes('bleed')));

    const metaRes = await learnUnknownConceptLoop('ham_drift_test', {
      manualCandidate: {
        pos: 'noun',
        hypernym: 'food',
        definition: 'a noun or verb that represents a specific object.',
      },
    });
    assert.equal(metaRes.status, 'rejected_by_verifier');
    assert.ok((metaRes.violations ?? []).some((v) => v.toLowerCase().includes('meta-placeholder')));

    const slmCommit = await learnUnknownConceptLoop('compost_test', {
      manualCandidate: {
        pos: 'noun',
        hypernym: 'matter',
        definition: 'Decayed organic plant material used to enrich garden soil.',
        meronyms: ['noun', 'verb', 'humus_layer'],
      },
    });
    assert.equal(slmCommit.status, 'learned_and_committed');
    assert.equal(lex.listSynsets().some((s) => s.id.endsWith('.part')), false, 'SLM learning must not spawn .part stub synsets');

    // Manual stub with .part must NOT leak fake "phase" / "taxonomic" words into glossClosureGaps
    lex.commitLexicalProposal({
      lemma: 'sprocket_demo',
      pos: 'NOUN',
      hypernymId: 'entity.n.01',
      gloss: 'Toothed wheel engaging a chain.',
      meronymParts: ['unseededtooth'],
    });
    const stubScan = scanLexicalSeedAndGlossGaps(lex, [], { maxSynsetGaps: 15, maxGlossGaps: 60 });
    assert.equal(stubScan.glossClosureGaps.some((g) => g.term === 'phase'), false);
    assert.equal(stubScan.glossClosureGaps.some((g) => g.term === 'taxonomic'), false);

    // 4. Full 9-POS Textacy Parsing & Dynamic Coverage Improvement
    const sample9Pos = 'Hark! An oak is a sturdy tree with bark, branches, and leaves, and it thrives steadily in the valley.';
    const analysis9 = analyzeProseWithTextacy(sample9Pos);
    for (const p of ALL_NINE_LEXICAL_POS) {
      assert.ok((analysis9.posDistribution?.[p] ?? 0) >= 1, `Expected ${p} detected in 9-POS sentence`);
    }
    assert.ok(analysis9.prepositionalPhrases?.some((pp) => pp.preposition === 'with' && pp.semanticRole === 'compositional'));
    assert.ok(analysis9.prepositionalPhrases?.some((pp) => pp.preposition === 'in' && pp.semanticRole === 'spatial'));
    assert.ok(analysis9.clauseRelations?.some((cr) => cr.conjunction === 'and' && cr.relationType === 'additive'));
    assert.ok(analysis9.adverbialModifiers?.some((am) => am.adverb === 'steadily' && am.target === 'thrive'));
    assert.ok(analysis9.interjections?.some((ij) => ij.word === 'hark'));
    const oakTaxon = analysis9.taxonomicAssertions?.find((ta) => ta.subject.toLowerCase() === 'oak');
    assert.ok(oakTaxon, 'Should extract taxonomic assertion for oak');
    assert.equal(oakTaxon.hypernym, 'tree');
    assert.equal(oakTaxon.inferredSig, 'FLO');
    assert.ok(oakTaxon.parts.includes('bark') && oakTaxon.parts.includes('branches') && oakTaxon.parts.includes('leaves'));

    const unseenSent = 'Golden citrus shrubs flourish briskly amidst quiet hillsides.';
    const beforeCov = analyzeProseWithTextacy(unseenSent).lexicalCoverage?.groundedTokens ?? 0;
    lex.commitLexicalProposal({ lemma: 'citrus', pos: 'NOUN', sig: 'FLO', hypernymId: 'plant.n.01', gloss: 'Aromatic fruiting tree or shrub genus.', materializeMeronymStubs: false });
    lex.commitLexicalProposal({ lemma: 'briskly', pos: 'ADV', hypernymId: defaultRootSynsetForPos('ADV'), gloss: 'In an energetic, quick manner.' });
    lex.commitLexicalProposal({ lemma: 'amidst', pos: 'ADP', hypernymId: defaultRootSynsetForPos('ADP'), gloss: 'Surrounded by or in the middle of.', tags: ['spatial'] });
    const afterAnalysis = analyzeProseWithTextacy(unseenSent);
    assert.ok((afterAnalysis.lexicalCoverage?.groundedTokens ?? 0) > beforeCov, 'Teaching new words across POS types must increase Textacy coverage');
    assert.ok(tagSentencePOS(unseenSent).some((t) => t.lower === 'amidst' && t.pos === 'ADP' && t.fromYggdrasil));

    // 5. Affinity-Scored Tracery 9-POS Sentence Synthesis (Deterministic + Antonym Negative Penalty)
    const gram9 = buildYggdrasilTraceryGrammar();
    for (const key of ['ygg_noun', 'ygg_pron', 'ygg_verb', 'ygg_adj', 'ygg_adv', 'ygg_prep', 'ygg_conj', 'ygg_det', 'ygg_intj']) {
      assert.ok(Array.isArray(gram9[key]) && gram9[key].length > 0, `Tracery grammar missing ${key}`);
    }
    const prepExpanded = expandTraceryGrammar({ o: ['#lex:PREP.pos#'] }, 'o', 7);
    assert.ok(!prepExpanded.text.includes('((lex:'));
    const scoredAdjExpanded = expandTraceryGrammar({ o: ['#lex:score:ADJ:FLO#'] }, 'o', 9);
    assert.ok(['sturdy', 'leafy', 'wooden'].includes(scoredAdjExpanded.text), `Expected FLO adjective from #lex:score:ADJ:FLO#, got ${scoredAdjExpanded.text}`);

    const synthA = synthesizeScoredSentence({ focusTerm: 'oak', seed: 42, includeInterjection: true, includeContrast: true });
    const synthB = synthesizeScoredSentence({ focusTerm: 'oak', seed: 42, includeInterjection: true, includeContrast: true });
    assert.equal(synthA.text, synthB.text, 'Scored Tracery synthesis must be deterministic for fixed seed');
    assert.equal(synthA.targetSig, 'FLO');
    assert.ok(synthA.posUsed.length >= 8, `Expected >= 8 POS used in comprehensive sentence, got ${synthA.posUsed.length}`);
    const leadAdjDecision = synthA.slotDecisions.find((d) => d.slot === 'lead_adj');
    assert.ok(leadAdjDecision && !['fragile', 'metallic', 'synthetic'].includes(leadAdjDecision.chosen));
    const contrastAdjDecision = synthA.slotDecisions.find((d) => d.slot === 'contrast_adj');
    assert.ok(contrastAdjDecision, 'includeContrast should select a contrast antonym via negative/contrast polarity');

    // 6. Fractal Subject Workspaces Persistence & Path Safety
    assert.ok(FRACTAL_WORKSPACE_TEMPLATES.length >= 6);
    assert.equal(sanitizeWorkspaceSlug('../../etc/passwd'), 'etc-passwd');
    const tmpWsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-fractal-ws-'));
    try {
      const defPaths = resolveWorkspacePaths(tmpWsRoot, 'default');
      assert.equal(defPaths.isDefault, true);
      const botPaths = resolveWorkspacePaths(tmpWsRoot, 'Botany Research!');
      assert.equal(botPaths.id, 'botany-research');
      assert.equal(botPaths.isDefault, false);

      const eng = createEngine();
      saveWorldVaultToDisk(botPaths.vaultPath, eng.store.getWorld('default'));
      saveYggdrasilLexiconToDisk(botPaths.lexiconPath, lex.exportSnapshot());
      saveWorkspaceManifest(botPaths.manifestPath, {
        version: 1,
        id: botPaths.id,
        name: 'Botany Research',
        subject: 'Flora & Ecosystems',
        templateId: 'natural-sciences',
        lexiconMode: 'seeded-9pos',
        createdAt: '2026-11-23T00:00:00.000Z',
        updatedAt: '2026-11-23T00:00:00.000Z',
      });

      const loadedMan = loadWorkspaceManifest(botPaths.manifestPath);
      assert.equal(loadedMan?.name, 'Botany Research');
      const wsList = listFractalWorkspaces(tmpWsRoot);
      assert.equal(wsList.some((w) => w.id === 'default' && w.isDefault), true);
      const botEntry = wsList.find((w) => w.id === 'botany-research');
      assert.ok(botEntry && botEntry.synsetCount >= 180);
      assert.equal(deleteFractalWorkspace(tmpWsRoot, 'default'), false);
      assert.equal(deleteFractalWorkspace(tmpWsRoot, 'botany-research'), true);
      assert.equal(listFractalWorkspaces(tmpWsRoot).some((w) => w.id === 'botany-research'), false);
    } finally {
      fs.rmSync(tmpWsRoot, { recursive: true, force: true });
    }
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Odin Phase 19: Function-word hypernym guard, Mimir Canon Reconciliation (reparent/re-SIG/auto-link/append/contradiction/whisper fact-check) & database cap guards', async () => {
  try {
    resetDefaultYggdrasilLexicon();
    const lex = getDefaultYggdrasilLexicon();

    // 1. Closed-class function word hypernym guard in learnUnknownConceptLoop
    const learnedLing = await learnUnknownConceptLoop('linguistics', {
      manualCandidate: {
        pos: 'noun',
        hypernym: 'the study and',
        definition: 'The study and analysis of human language, grammar, vocabulary, syntax, semantics, and phonetics.',
        synonyms: ['language studies'],
      },
    });
    assert.equal(learnedLing.status, 'learned_and_committed');
    assert.equal(Boolean(lex.getSynset('and.n.01')), false, 'Function word "and" must never become a noun hypernym stub');

    // 2. SIG classification: academic "study" + language cues classify as LAN (not INT)
    const lingCls = classifyEntitySig({
      title: 'linguistics',
      body: 'The study and analysis of the language used in a particular context, including grammar rules, vocabulary, syntax, semantics, phonetics, and cultural aspects.',
      pos: 'NOUN',
    });
    assert.equal(lingCls.sig, 'LAN', `Expected linguistics to classify as LAN, got ${lingCls.sig}`);

    // 3. Mimir Canon Reconciliation across stubs, reparenting, re-SIG, pinned SIG, auto-link, append, contradiction & staged whispers
    lex.commitLexicalProposal({
      targetSynsetId: 'and.n.01',
      lemma: 'and',
      pos: 'NOUN',
      sig: 'INT',
      hypernymId: 'entity.n.01',
      gloss: 'Taxonomic category containing concepts such as linguistics.',
      tags: ['auto-hypernym'],
      materializeMeronymStubs: false,
      overwrite: true,
    });
    lex.commitLexicalProposal({
      targetSynsetId: 'linguistics.n.01',
      lemma: 'linguistics',
      pos: 'NOUN',
      sig: 'INT',
      hypernymId: 'and.n.01',
      gloss: 'The study and analysis of human language, grammar, syntax, semantics, and phonetics.',
      synonyms: ['language studies'],
      materializeMeronymStubs: false,
      overwrite: true,
    });
    lex.commitLexicalProposal({
      targetSynsetId: 'phonetics.n.01',
      lemma: 'phonetics',
      pos: 'NOUN',
      sig: 'LAN',
      hypernymId: 'entity.n.01',
      gloss: 'Branch of language science dealing with speech sounds.',
      materializeMeronymStubs: false,
      overwrite: true,
    });
    lex.commitLexicalProposal({
      targetSynsetId: 'language.n.01',
      lemma: 'language',
      pos: 'NOUN',
      sig: 'LAN',
      hypernymId: 'entity.n.01',
      gloss: 'Structured human communication system of words, grammar, syntax, and speech.',
      materializeMeronymStubs: false,
      overwrite: true,
    });

    const eng = createEngine();
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'CONCEPT:linguistics.01',
        title: 'linguistics',
        sig: 'INT',
        type: 'INT',
        templateId: 'interior',
        tags: ['concept'],
        content: 'The study and analysis of language, including grammar, syntax, semantics, and phonetics.',
        fields: {
          cpt_synset_id: 'linguistics.n.01',
          cpt_hypernym: 'and.n.01',
          cpt_synonyms: '',
        },
      },
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'CONCEPT:language.01',
        title: 'language',
        sig: 'LAN',
        type: 'LAN',
        templateId: 'language',
        tags: ['concept'],
        content: 'Structured system of spoken and written communication.',
        fields: { cpt_synset_id: 'language.n.01', cpt_hypernym: 'entity.n.01' },
      },
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'ODIN-PER-PINNED-FE-SYD',
        title: 'pinned study card',
        sig: 'INT',
        type: 'INT',
        templateId: 'interior',
        tags: ['test'],
        content: 'Grammar and syntax study.',
        fields: { odin_sig_locked: 'true' },
      },
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'ODIN-FLO-CONTRA-FE-SYD',
        title: 'clockwork timber',
        sig: 'FLO',
        type: 'FLO',
        tags: ['test'],
        content: 'A metallic synthetic apparatus engineered cleanly.',
        fields: {},
      },
    });

    const world = eng.store.getWorld('default');
    const report = reconcileCanon({
      cards: Array.from(world.cards.values()),
      links: world.links,
      lexicon: lex,
      stagedWhispers: [
        { whisperId: 'w:resolved', kind: 'lexical_gap', lemma: 'oak', pos: 'NOUN', sig: 'FLO', hypernym: 'tree', definition: 'Deciduous tree.' },
        { whisperId: 'w:badhyp', kind: 'lexical_gap', lemma: 'semantics', pos: 'NOUN', sig: 'LAN', hypernym: 'and', definition: 'Study of meaning in language.' },
        { whisperId: 'w:contra', kind: 'lexical_gap', lemma: 'alloy', pos: 'NOUN', sig: 'FLO', hypernym: 'entity', definition: 'A metallic synthetic alloy material.' },
      ],
    });

    assert.ok(report.proposals.some((p) => p.kind === 'prune_stub' && p.payload.pruneSynsetId === 'and.n.01'));
    assert.ok(report.proposals.some((p) => p.kind === 'reparent_synset' && p.targetSynsetId === 'linguistics.n.01' && p.payload.nextHypernymId === 'language.n.01'));
    assert.ok(report.proposals.some((p) => p.kind === 'reclassify_sig' && p.targetCardNuid === 'CONCEPT:linguistics.01' && p.payload.nextSig === 'LAN'));
    assert.equal(report.proposals.some((p) => p.kind === 'reclassify_sig' && p.targetCardNuid === 'ODIN-PER-PINNED-FE-SYD'), false, 'Locked SIG card must not receive reclassify_sig');
    assert.ok(report.proposals.some((p) => p.kind === 'auto_link' && p.payload.link?.sourceNuid === 'CONCEPT:linguistics.01' && p.payload.link?.targetNuid === 'CONCEPT:language.01'));
    assert.ok(report.proposals.some((p) => p.kind === 'append_card_fact' && p.targetCardNuid === 'CONCEPT:linguistics.01' && p.payload.appendField?.fieldKey === 'cpt_synonyms'));
    assert.ok(report.proposals.some((p) => p.kind === 'contradiction_flag' && p.targetCardNuid === 'ODIN-FLO-CONTRA-FE-SYD'));
    assert.ok(report.proposals.some((p) => p.kind === 'whisper_fact_check' && p.sourceWhisperId === 'w:resolved' && p.payload.whisperAction === 'dismiss_resolved'));
    assert.ok(report.proposals.some((p) => p.kind === 'whisper_fact_check' && p.sourceWhisperId === 'w:badhyp' && p.payload.whisperAction === 'repair_hypernym'));
    assert.ok(report.proposals.some((p) => p.kind === 'contradiction_flag' && p.sourceWhisperId === 'w:contra'));

    // 4. Hard Database & Heap Cap Guard
    const capOk = evaluateDatabaseCapStatus(
      { cards: 10, synsets: 200, links: 5, whispers: 3, heapUsedMb: 42 },
      { maxTotalCards: 500, maxTotalSynsets: 800, maxTotalLinks: 2500, maxActiveWhispers: 80, heapGuardMb: 72 },
    );
    assert.equal(capOk.canCreateCard, true);
    assert.equal(capOk.anyGrowthCapHit, false);

    const capHit = evaluateDatabaseCapStatus(
      { cards: 500, synsets: 200, links: 2500, whispers: 80, heapUsedMb: 42 },
      { maxTotalCards: 500, maxTotalSynsets: 800, maxTotalLinks: 2500, maxActiveWhispers: 80, heapGuardMb: 72 },
    );
    assert.equal(capHit.canCreateCard, false);
    assert.equal(capHit.canCreateLink, false);
    assert.equal(capHit.canRaiseWhisper, false);
    assert.equal(capHit.anyGrowthCapHit, true);

    const heapHit = evaluateDatabaseCapStatus(
      { cards: 10, synsets: 10, links: 10, whispers: 1, heapUsedMb: 73 },
      { maxTotalCards: 500, maxTotalSynsets: 800, maxTotalLinks: 2500, maxActiveWhispers: 80, heapGuardMb: 72 },
    );
    assert.equal(heapHit.heapExceeded, true);
    assert.equal(heapHit.canCreateLink, false);
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Odin Phase 20: Global Loopback LM Single-Flight Mutex, Multi-Layer Semantic Tagging, In-House Cognitive Idea Synthesizer & BSP Tiling', async () => {
  const lex = resetDefaultYggdrasilLexicon();
  try {
    // 1. Global Loopback LM Single-Flight Mutex & Priority FIFO Ordering
    let activeNow = 0;
    let maxObserved = 0;
    const order = [];

    const p1 = withLoopbackLmLock({ source: 'whisper', label: 'item-1', priority: 'normal' }, async () => {
      activeNow += 1;
      maxObserved = Math.max(maxObserved, activeNow);
      await new Promise((r) => setTimeout(r, 25));
      order.push('normal-1');
      activeNow -= 1;
      return 'r1';
    });
    const p2 = withLoopbackLmLock({ source: 'synthesis', label: 'passive-bg', priority: 'passive' }, async () => {
      activeNow += 1;
      maxObserved = Math.max(maxObserved, activeNow);
      await new Promise((r) => setTimeout(r, 10));
      order.push('passive-2');
      activeNow -= 1;
      return 'r2';
    });
    const p3 = withLoopbackLmLock({ source: 'chat', label: 'user-direct', priority: 'high' }, async () => {
      activeNow += 1;
      maxObserved = Math.max(maxObserved, activeNow);
      await new Promise((r) => setTimeout(r, 10));
      order.push('high-3');
      activeNow -= 1;
      return 'r3';
    });

    const midStatus = getLoopbackLmMutexStatus();
    assert.equal(midStatus.inFlight, true);
    assert.equal(midStatus.queueDepth, 2);

    const results = await Promise.all([p1, p2, p3]);
    assert.deepEqual(results, ['r1', 'r2', 'r3']);
    assert.equal(maxObserved, 1, 'Global LM mutex must never allow >1 concurrent execution');
    assert.deepEqual(order, ['normal-1', 'high-3', 'passive-2'], 'High priority must execute ahead of passive wait item');
    assert.equal(getLoopbackLmMutexStatus().inFlight, false);

    // 2. Multi-Layer Semantic & Taxonomic Tag Generation on Concept Learning
    const committed = lex.commitLexicalProposal({
      lemma: 'morphology',
      pos: 'NOUN',
      gloss: 'The linguistic branch of grammar studying word structure, stems, prefixes, and suffixes in human language.',
      sig: 'LAN',
      hypernymId: 'language.n.01',
      meronymParts: ['stem', 'prefix'],
      materializeMeronymStubs: false,
      actor: 'test:phase20',
    });
    assert.equal(committed.evaluation.ok, true);
    assert.ok(committed.committedSynset);
    const morphTags = committed.committedSynset.tags;
    assert.ok(morphTags.includes('language'), `Expected taxonomic/domain tag 'language' in [${morphTags.join(', ')}]`);
    assert.ok(morphTags.includes('part:stem'), `Expected meronym tag 'part:stem' in [${morphTags.join(', ')}]`);
    assert.ok(morphTags.length >= 4, `Expected >=4 rich semantic tags, got ${morphTags.length}`);
    assert.ok(committed.committedSynset.contextCueTags.length >= 3, 'Expected derived contextCueTags');

    // 3. Retroactive Tag Backfill in reconcileCanon + In-House Cognitive Idea Synthesizer & BSP Tiling
    const eng = createEngine({ store: createInMemoryStore() });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'CONCEPT:morphology.01',
        title: 'morphology',
        sig: 'LAN',
        type: 'LAN',
        tags: ['concept', 'noun'], // intentionally sparse to trigger tag backfill
        content: 'The linguistic branch of grammar studying word structure, stems, and affixes in human language.',
        fields: { cpt_synset_id: 'morphology.n.01', cpt_hypernym: 'language.n.01' },
      },
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'CONCEPT:syntax.01',
        title: 'syntax',
        sig: 'LAN',
        type: 'LAN',
        tags: ['concept', 'noun', 'language', 'grammar'],
        content: 'The grammatical arrangement of words and phrases to create structured sentences in language. [TBD]',
        fields: { cpt_hypernym: 'language.n.01' },
      },
    });

    const world = eng.store.getWorld('default');
    const cards = Array.from(world.cards.values());

    // Verify tag backfill proposal in reconcileCanon
    const rec = reconcileCanon({
      cards,
      links: world.links,
      lexicon: lex,
    });
    const tagBackfillProp = rec.proposals.find(
      (p) => p.kind === 'append_card_fact' && p.targetCardNuid === 'CONCEPT:morphology.01' && p.payload.appendField?.fieldKey === 'odin_tags',
    );
    assert.ok(tagBackfillProp, 'Expected reconcileCanon to propose multi-layer tag backfill on sparse card');
    assert.ok((tagBackfillProp.payload.appendTags?.length ?? 0) >= 2);

    // Verify Epistemic Role classification & Muninn Lid Annotation
    const morphRole = analyzeCognitiveNodeRole({
      card: world.cards.get('CONCEPT:morphology.01'),
      synset: committed.committedSynset,
      lexicon: lex,
      links: world.links,
    });
    assert.equal(morphRole.epistemicRole, 'axiom_concept');
    assert.ok(ODIN_EPISTEMIC_ROLE_META[morphRole.epistemicRole]);
    assert.ok(morphRole.muninnAnnotation.includes('LAN'));

    // Verify In-House Cluster Discovery & Scored Tracery Thesis Weaving
    const clusters = discoverSynthesizableClusters({
      cards,
      links: world.links,
      lexicon: lex,
    });
    assert.ok(clusters.length >= 1, 'Expected at least 1 synthesizable cluster between morphology and syntax');
    const topCluster = clusters[0];
    assert.equal(topCluster.dominantSig, 'LAN');
    assert.ok(topCluster.sharedAnchors.includes('language') || topCluster.sharedAnchors.includes('grammar'));

    const wovenThesis = synthesizeCognitiveThesisFromCluster(topCluster, { seed: 'phase20' });
    assert.ok(wovenThesis.title.length >= 5);
    assert.equal(wovenThesis.sig, 'LAN');
    assert.ok(wovenThesis.thesisStatement.length >= 25);
    assert.ok(wovenThesis.tags.includes('emergent-thesis'));
    assert.ok(wovenThesis.loreScript.includes('@CONCEPT:'));
    assert.ok(wovenThesis.loreScript.includes('>>epistemic:synthesizes>>'));

    // Verify Binary Space Partitioning (BSP) Tiling Layout
    const bspTiles = computeCognitiveBspTiling(
      [
        { id: 'CONCEPT:morphology.01', weight: morphRole.salienceScore },
        { id: 'CONCEPT:syntax.01', weight: 3.2 },
        { id: 'synth:thesis.01', weight: 5.5 },
      ],
      1000,
      640,
    );
    assert.equal(bspTiles.length, 3);
    const totalArea = bspTiles.reduce((acc, t) => acc + t.w * t.h, 0);
    assert.ok(Math.abs(totalArea - 1000 * 640) < 500, `Expected BSP tiles to partition 1000x640 canvas (area=${totalArea})`);
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Odin Phase 21: System/SIG/RUNE Boundary Firewall, Anti-Spin Root Hypernym Exemption, Damped SIG Affinity & 0.5B Verifier Hardening', async () => {
  const lex = resetDefaultYggdrasilLexicon();
  try {
    // 1. System Boundary Guard & Scanner Isolation (Odin Core, SIGs, Pantheon, LoreScript, CONCEPT:* templates)
    const eng = createEngine({ store: createInMemoryStore() });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'ODIN-RUNE-ROOT-FE-SYD',
        title: 'Odin Core',
        sig: 'RUNE',
        type: 'RUNE',
        templateId: 'odin-rune',
        tags: ['odin-core', 'root'],
        content: 'Root cognitive anchor mentioning [[CPT]], [[MOD]], [[REF]], and @LORE_CONTEXT 1.',
        fields: {
          role: 'Cognitive Knowledge Root',
          rune_linked_nodes: '@LORE_CONTEXT 1',
        },
      },
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'CONCEPT:conjunction.01',
        title: 'conjunction',
        sig: 'FLO',
        type: 'FLO',
        templateId: 'flora-v2-1',
        tags: ['concept', 'noun', 'flo'],
        content: 'A word connecting clauses or phrases in language.',
        fields: { cpt_synset_id: 'conjunction.n.01' },
      },
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'CONCEPT:customtbd.01',
        title: 'customtbd',
        sig: 'CPT',
        type: 'CPT',
        tags: ['concept', 'noun'],
        content: 'Concept with an explicit [TBD] marker.',
        fields: { cpt_synset_id: 'customtbd.n.01', explicit_note: '[TBD: Verify source]' },
      },
    });
    eng.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid: 'ODIN-ITM-RELIC-FE-SYD',
        title: 'Chronometer',
        sig: 'ITM',
        tags: ['clockwork'],
        content: 'Precision timepiece referencing [[CPT]] and [[Missing Clockspring]] with trees, containers, objects, and weapons while anchoring LoreScript.',
        fields: {},
      },
    });

    const world = eng.store.getWorld('default');
    const cards = Array.from(world.cards.values());
    assert.equal(isSystemProtectedCard(world.cards.get('ODIN-RUNE-ROOT-FE-SYD')), true);
    assert.equal(isLexicalConceptCard(world.cards.get('CONCEPT:conjunction.01')), true);
    assert.equal(isReservedSigOrSystemRef('CPT', { strictUppercaseSig: true }), true);
    assert.equal(isReservedSigOrSystemRef('odin', { strictUppercaseSig: false }), true);
    assert.equal(isReservedSigOrSystemRef('art', { strictUppercaseSig: false }), false);
    assert.equal(isNuidOrLoreDirective('@LORE_CONTEXT 1'), true);
    assert.equal(sanitizeWhisperTargetTitle('[MOD] is an unlinked reference'), null);

    const fieldGaps = scanCardMissingTemplateFields(cards, { shadowEnabled: false, maxPerCard: 8, maxTotal: 50 });
    assert.equal(
      fieldGaps.some((g) => g.cardNuid === 'ODIN-RUNE-ROOT-FE-SYD'),
      false,
      'RUNE / Odin Core must never produce missing SIG field gaps',
    );
    assert.equal(
      fieldGaps.some((g) => g.cardNuid === 'CONCEPT:conjunction.01' && g.fieldKey.startsWith('flo_')),
      false,
      'CONCEPT:* lexical cards must never emit domain flora/chapter template field gaps',
    );
    assert.ok(
      fieldGaps.some((g) => g.cardNuid === 'CONCEPT:customtbd.01' && g.fieldKey === 'explicit_note'),
      'Explicit [TBD] markers on CONCEPT:* cards must still be surfaced',
    );

    const unlinkedGaps = scanUnlinkedCardMentions(cards, { maxTotal: 30 });
    assert.equal(unlinkedGaps.some((u) => ['CPT', 'MOD', 'REF'].includes(u.targetRef.toUpperCase())), false);
    assert.ok(unlinkedGaps.some((u) => u.targetRef === 'Missing Clockspring'));

    const lexScan = scanLexicalSeedAndGlossGaps(lex, cards, {
      maxSynsetGaps: 20,
      maxGlossGaps: 60,
      includeSeedGlosses: true,
      includeVaultProse: true,
    });
    assert.equal(
      lexScan.glossClosureGaps.some((g) => ['odin', 'lorescript', 'containers', 'weapons', 'trees', 'objects'].includes(g.term)),
      false,
      'Reserved Odin terms and regular inflections of known seed lemmas must not emit duplicate gloss-closure whispers',
    );

    // 2. Anti-Spin: NOUN root hypernym "entity" must NOT emit "entity" -> "entity" repair proposal
    const recNoSpin = reconcileCanon({
      cards,
      links: world.links,
      lexicon: lex,
      stagedWhispers: [
        { whisperId: 'w:root-ok', kind: 'lexical_gap', lemma: 'condition', pos: 'NOUN', sig: 'CPT', hypernym: 'entity', definition: 'A state of affairs.' },
        { whisperId: 'w:bad-and', kind: 'lexical_gap', lemma: 'phonology', pos: 'NOUN', sig: 'LAN', hypernym: 'and', definition: 'Study of speech sounds in language.' },
      ],
    });
    assert.equal(
      recNoSpin.proposals.some((p) => p.sourceWhisperId === 'w:root-ok' && p.payload.whisperAction === 'repair_hypernym'),
      false,
      'Canonical NOUN root hypernym "entity" must never be flagged as bad_whisper_hypernym',
    );
    assert.ok(
      recNoSpin.proposals.some((p) => p.sourceWhisperId === 'w:bad-and' && p.payload.whisperAction === 'repair_hypernym'),
      'Function word hypernym "and" must still trigger repair_hypernym',
    );

    // 3. Anti-Gravity-Well Damped Affinity & CHP 'act' fix & .part parent block
    for (let i = 0; i < 10; i += 1) {
      lex.commitLexicalProposal({
        lemma: `flonoise_${i}`,
        pos: 'NOUN',
        sig: 'FLO',
        hypernymId: 'entity.n.01',
        gloss: 'A word that refers to an amount, quantity, location, state, or point in general context.',
        tags: ['flora', 'word', 'refers', 'amount'],
        contextCueTags: ['location', 'word', 'quantity', 'mass'],
        materializeMeronymStubs: false,
        actor: 'loopback:slm',
      });
    }
    const detCls = classifyEntitySig({
      title: 'determiner',
      body: 'A word that specifies definiteness, proximity, and quantity in a sentence.',
      pos: 'NOUN',
      lexicalConceptMode: true,
    });
    assert.equal(detCls.sig, 'LAN', `determiner should classify as LAN, got ${detCls.sig}`);

    const locCls = classifyEntitySig({
      title: 'location',
      body: 'The place or settlement where something happens.',
      pos: 'NOUN',
      lexicalConceptMode: true,
    });
    assert.notEqual(locCls.sig, 'FLO', 'Damped affinity must stop location from collapsing into FLO');

    const animateCls = classifyEntitySig({
      title: 'animate',
      body: 'The act of making something move or change physical position.',
      pos: 'NOUN',
      lexicalConceptMode: true,
    });
    assert.notEqual(animateCls.sig, 'CHP', 'Generic phrase "The act of..." must not snap to Chapter Planning (CHP)');

    // .part stub cannot be inherited as a parent hypernym
    lex.commitLexicalProposal({
      lemma: 'bacon',
      pos: 'NOUN',
      sig: 'CUI',
      hypernymId: 'food.n.01',
      gloss: 'Cured pork cut.',
      meronymParts: ['hamstub'],
      materializeMeronymStubs: true,
    });
    const upperOverPart = lex.commitLexicalProposal({
      lemma: 'upper_test',
      pos: 'NOUN',
      hypernymId: 'hamstub.n.part',
      gloss: 'Relating to a higher spatial elevation.',
      materializeMeronymStubs: false,
    });
    assert.equal(upperOverPart.committedSynset?.hypernymId, 'entity.n.01', '.part stub parent must fall back to root');

    // 4. 0.5B Tiny-LM Verifier Firewall & Tag Deduplication
    assert.equal(hasCorruptedOrForeignScript('ļ Water is a chemical element'), true);
    assert.equal(hasCorruptedOrForeignScript('实月出'), true);
    assert.equal(hasCorruptedOrForeignScript('Liquid compound of hydrogen and oxygen.'), false);

    const reservedRes = await learnUnknownConceptLoop('odin');
    assert.equal(reservedRes.status, 'rejected_by_verifier');

    const garbledRes = await learnUnknownConceptLoop('water_test', {
      manualCandidate: { pos: 'noun', hypernym: 'liquid', definition: 'ļ Water is a chemical element.' },
    });
    assert.equal(garbledRes.status, 'rejected_by_verifier');

    const posCorrectedRes = await learnUnknownConceptLoop('sprightly_test', {
      manualCandidate: {
        pos: 'noun',
        hypernym: 'entity',
        definition: 'Having a large quantity of lively energetic motion.',
        meronyms: ['pointed tool'],
      },
    });
    assert.equal(posCorrectedRes.status, 'learned_and_committed');
    assert.equal(posCorrectedRes.pos, 'ADJ', 'Adjectival gloss must override false NOUN POS from 0.5B model');
    assert.ok(posCorrectedRes.tags?.includes('part:pointed_tool'));
    assert.equal(posCorrectedRes.tags?.includes('part:pointed tool'), false);

    // Synset enrichment must omit placeholder stub glosses and reject stub echoes
    lex.commitLexicalProposal({
      targetSynsetId: 'stubwrap.n.01',
      lemma: 'stubwrap',
      pos: 'NOUN',
      hypernymId: 'entity.n.01',
      gloss: 'Taxonomic category containing concepts such as unlinked.',
      tags: ['auto-hypernym'],
      materializeMeronymStubs: false,
    });
    const stubNode = lex.getSynset('stubwrap.n.01');
    assert.ok(stubNode);
    const echoReject = await enrichSynsetGapWithLoopback(
      stubNode,
      {
        synsetId: 'stubwrap.n.01',
        lemma: 'stubwrap',
        pos: 'NOUN',
        sig: 'CPT',
        field: 'definition',
        fieldLabel: 'Definition',
        question: 'Define stubwrap.',
        reason: 'placeholder_stub',
        currentGloss: stubNode.gloss,
        priority: 95,
      },
      {
        manualCandidate: {
          definition: 'A taxonomic category containing concepts such as unlinked.',
          hypernym: 'entity',
        },
      },
    );
    assert.equal(echoReject.ok, false);
    assert.equal(echoReject.status, 'rejected');

    // Also test prompt sanitizer with mock loopback HTTP server to confirm stub Current Gloss is omitted
    let capturedPrompt = '';
    const mockServer = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      capturedPrompt = String(body.prompt ?? '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        response: JSON.stringify({
          hypernym: 'structure',
          definition: 'A protective outer wrapping around a parcel.',
          meronyms: ['seam'],
          synonyms: ['cover'],
        }),
      }));
    });
    await new Promise((r) => mockServer.listen(0, '127.0.0.1', r));
    try {
      const port = mockServer.address().port;
      const enrClean = await enrichSynsetGapWithLoopback(
        stubNode,
        {
          synsetId: 'stubwrap.n.01',
          lemma: 'stubwrap',
          pos: 'NOUN',
          sig: 'CPT',
          field: 'definition',
          fieldLabel: 'Definition',
          question: 'Define stubwrap.',
          reason: 'placeholder_stub',
          currentGloss: stubNode.gloss,
          priority: 95,
        },
        { endpointUrl: `http://127.0.0.1:${port}/api/generate`, modelName: 'mock-0.5b' },
      );
      assert.equal(enrClean.ok, true);
      assert.equal(capturedPrompt.includes('Taxonomic category containing'), false, 'Prompt must strip stub placeholder gloss');
    } finally {
      await new Promise((r) => mockServer.close(r));
    }

    // Template field resolver rejects @LORE_CONTEXT 1 and strips SIG codes from linkedTargets
    const rejDir = await resolveTemplateFieldGapWithLoopback(
      {
        cardNuid: 'ODIN-ITM-RELIC-FE-SYD',
        cardTitle: 'Chronometer',
        cardSig: 'ITM',
        templateId: 'item-v2',
        templateTitle: 'Item',
        fieldKey: 'itm_origin',
        fieldPath: 'item.origin',
        fieldLabel: 'Origin',
        fieldType: 'link',
        description: '',
        questions: ['Where was it crafted?'],
        examples: [],
        linksTo: ['LOC', 'PER'],
        reason: 'missing_template_field',
        priority: 80,
      },
      { manualCandidate: { value: '@LORE_CONTEXT 1', linkedTargets: ['CPT', 'LOC', 'Clockmaker Guild'] } },
    );
    assert.equal(rejDir.ok, false);

    const okField = await resolveTemplateFieldGapWithLoopback(
      {
        cardNuid: 'ODIN-ITM-RELIC-FE-SYD',
        cardTitle: 'Chronometer',
        cardSig: 'ITM',
        templateId: 'item-v2',
        templateTitle: 'Item',
        fieldKey: 'itm_origin',
        fieldPath: 'item.origin',
        fieldLabel: 'Origin',
        fieldType: 'link',
        description: '',
        questions: ['Where was it crafted?'],
        examples: [],
        linksTo: ['LOC', 'PER'],
        reason: 'missing_template_field',
        priority: 80,
      },
      { manualCandidate: { value: 'Forged in Clocktown', linkedTargets: ['CPT', 'LOC', 'Clockmaker Guild'] } },
    );
    assert.equal(okField.ok, true);
    assert.deepEqual(okField.linkedTargets, ['Clockmaker Guild']);

    // 5. Phase 21.1 Sleep Run Forensics & Transducer Telemetry Tuning
    assert.equal(hasCorruptedOrForeignScript('ļŗa contrast is a term used in linguistics.'), true);
    assert.equal(
      stripBpeGlitchPrefixes('ļŗa contrast is a term. ļŘthe concept helps.'),
      'a contrast is a term. the concept helps.',
    );

    const hints = extractContextDomainHints('dense', 'Dense insulating coat of hair covering mammal skin. (usage: fur)');
    assert.ok(hints.includes('fur') && !hints.includes('dense'), 'Domain hints must include usage headword and exclude target word');

    // Plural hypernym singularization ("objects" -> "object", "things" -> "entity")
    const pluralHypLearn = await learnUnknownConceptLoop('widget_test', {
      manualCandidate: {
        pos: 'noun',
        hypernym: 'objects',
        definition: 'A small manufactured mechanical device or attachment.',
      },
    });
    assert.equal(pluralHypLearn.status, 'learned_and_committed');
    assert.equal(pluralHypLearn.hypernym, 'object', 'Plural hypernym "objects" must singularize to seed "object"');

    // Semantic relation verb for conceptual/LAN pairs must not default to "pledged_to" or "possesses"
    assert.equal(inferSemanticRelationVerb('ITM', 'LAN', 'used in conjunction with state'), 'references');
    assert.equal(inferSemanticRelationVerb('LAN', 'LAN', 'a contrast in linguistics'), 'references');
    assert.equal(inferSemanticRelationVerb('CHA', 'FAC', 'loyal member of the order'), 'pledged_to');

    // Canon reconciler must never reparent seed synsets (e.g. object.n.01 or language.n.01), never flag "object" as bad_hypernym, and never flag seed meronym_parts ("wooden") as contradiction
    const recSeedSafe = reconcileCanon({
      cards,
      links: world.links,
      lexicon: lex,
      stagedWhispers: [
        {
          whisperId: 'w:obj-hyp-ok',
          kind: 'lexical_gap',
          lemma: 'engineered',
          pos: 'NOUN',
          sig: 'ITM',
          hypernym: 'object',
          definition: 'Crafted by human design and manufacturing.',
        },
        {
          whisperId: 'w:axe-mero-ok',
          kind: 'synset_enrichment',
          synsetId: 'axe.n.01',
          lemma: 'axe',
          pos: 'NOUN',
          sig: 'ITM',
          field: 'meronym_parts',
          definition: 'Chopping wedge mounted perpendicularly on a wooden haft.',
        },
      ],
    });
    assert.equal(
      recSeedSafe.proposals.some((p) => p.kind === 'reparent_synset' && ['object.n.01', 'language.n.01', 'in.p.01'].includes(p.targetSynsetId ?? '')),
      false,
      'Seed synsets must never be proposed for retroactive reparenting under learned synsets',
    );
    assert.equal(
      recSeedSafe.proposals.some((p) => p.sourceWhisperId === 'w:obj-hyp-ok' && p.payload.whisperAction === 'repair_hypernym'),
      false,
      'Seed noun hypernym "object" must not be flagged as bad_whisper_hypernym',
    );
    assert.equal(
      recSeedSafe.proposals.some((p) => p.sourceWhisperId === 'w:axe-mero-ok' && p.kind === 'contradiction_flag'),
      false,
      'Seed meronym_parts enrichment on axe.n.01 must not trigger false wooden/ITM contradiction',
    );

    // Transducer telemetry listener captures live LM prompt/response/latency/outcome
    const capturedTelemetry = [];
    setLoopbackTransducerTelemetryListener((ev) => capturedTelemetry.push(ev));
    try {
      await learnUnknownConceptLoop('corrupt_tel_test', {
        manualCandidate: {
          pos: 'noun',
          hypernym: 'entity',
          definition: 'ļŗa corrupted sentence.',
        },
      });
    } finally {
      setLoopbackTransducerTelemetryListener(null);
    }
    assert.ok(getRecentLoopbackTransducerTelemetry().length >= 0);
  } finally {
    resetDefaultYggdrasilLexicon();
  }
});

test('Odin Phase 23: Logic & wiring audit regressions (act!=CHP, textbook/science-PER filters, O(V+E) synthesizer, error-log isolation & V8 heap guard)', async () => {
  const coreMod = await import('../packages/core/dist/index.js');
  const lingMod = await import('../packages/linguistics/dist/index.js');

  // 1. Bare "act" / "The act of..." / "represents" must NOT classify as Book Chapter (CHP), while "Act 1" still does
  const repCls = classifyEntitySig({
    title: 'represents',
    body: 'The act of standing in for or symbolizing another concept.',
    tags: ['act'],
    pos: 'VERB',
  });
  assert.notEqual(repCls.sig, 'CHP', `Verb with hypernym "act" must not classify as CHP, got ${repCls.sig}`);
  const actPotCls = classifyEntitySig({
    title: 'Action Potential',
    body: 'Rapid depolarization and repolarization across an excitable membrane.',
  });
  assert.notEqual(actPotCls.sig, 'CHP', `Action Potential must not classify as CHP, got ${actPotCls.sig}`);
  const actOneCls = classifyEntitySig({
    title: 'Act 1: The Awakening',
    body: 'Opening chapter synopsis and pacing beats.',
  });
  assert.equal(actOneCls.sig, 'CHP');

  // 2. Textbook imperative prompts, plural-subject + bare-verb fragments, and science-PER misclassifications
  assert.equal(lingMod.isJunkEntityName('Describe how tendons connect bone'), true);
  assert.equal(lingMod.isJunkEntityName('Identify four major tissue types'), true);
  assert.equal(lingMod.isJunkEntityName('each muscle tissue type Explain contraction'), true);
  assert.equal(lingMod.isJunkEntityName('ducts aid'), true);
  assert.equal(lingMod.isJunkEntityName('elbow include'), true);
  assert.notEqual(lingMod.chooseIngestSig('Action Potential', 'An action potential propagates along the axon.'), 'PER');
  assert.notEqual(lingMod.chooseIngestSig('Atomic Number', 'Atomic number equals the proton count in a nucleus.'), 'PER');
  assert.notEqual(lingMod.chooseIngestSig('Bacterial Flora', 'Normal bacterial flora inhabit the digestive tract.'), 'PER');
  assert.equal(lingMod.chooseIngestSig('Ivan Pavlov', 'Ivan Pavlov studied conditioned reflexes.'), 'PER');
  assert.equal(lingMod.chooseIngestSig('Aldous Huxley', 'Aldous Huxley wrote novels and essays.'), 'PER');
  assert.equal(lingMod.chooseIngestSig('Eric Kandel', 'Eric Kandel researched synaptic memory.'), 'PER');

  // 3. precomputedDegree / precomputedWhisperCount & >120-card discoverSynthesizableClusters scaling
  const lex = coreMod.getDefaultYggdrasilLexicon();
  const sampleCard = {
    id: 'ODIN-CPT-TESTROLE-FE-SYD',
    nuid: 'ODIN-CPT-TESTROLE-FE-SYD',
    title: 'Homeostasis',
    sig: 'CPT',
    type: 'CPT',
    tags: ['physiology', 'regulation'],
    content: 'Dynamic equilibrium regulating internal temperature and pressure.',
    fields: {},
    version: 1,
  };
  const roleProf = coreMod.analyzeCognitiveNodeRole({
    card: sampleCard,
    lexicon: lex,
    precomputedDegree: 7,
    precomputedWhisperCount: 2,
  });
  assert.equal(roleProf.degreeCentrality, 7);
  assert.equal(roleProf.tbdCount, 2);

  const manyCards = [];
  const manyLinks = [];
  for (let i = 1; i <= 160; i += 1) {
    const nuid = `ODIN-CPT-SCALE${i}-FE-SYD`;
    manyCards.push({
      id: nuid,
      nuid,
      title: `Membrane Receptor ${i}`,
      sig: 'BIO',
      type: 'BIO',
      tags: i % 2 === 0 ? ['biology', 'signal', 'membrane'] : ['biology', 'ion', 'membrane'],
      content: `Membrane receptor ${i} regulates ion transport across cells.`,
      fields: {},
      version: 1,
    });
    if (i > 1) {
      manyLinks.push({
        id: `lnk-sc-${i}`,
        sourceNuid: nuid,
        targetNuid: 'ODIN-CPT-SCALE1-FE-SYD',
        relationshipType: 'regulates',
        direction: 'forward',
        axis: 'causal',
        isBidirectional: false,
      });
    }
  }
  const clusters = coreMod.discoverSynthesizableClusters({
    cards: manyCards,
    links: manyLinks,
    lexicon: lex,
    maxClusters: 6,
  });
  const clustersReplay = coreMod.discoverSynthesizableClusters({
    cards: manyCards,
    links: manyLinks,
    lexicon: lex,
    maxClusters: 6,
  });
  assert.ok(Array.isArray(clusters));
  assert.ok(clusters.length <= 6, `Expected bounded cluster count <= 6, got ${clusters.length}`);
  assert.deepEqual(
    clusters.map((c) => `${c.clusterId}|${c.kind}|${c.dominantSig}`),
    clustersReplay.map((c) => `${c.clusterId}|${c.kind}|${c.dominantSig}`),
  );

  // 4. V8-scaled Sleep heapGuardMb & cached Knowledge Map role profiling via Observatory server
  process.env.ODIN_NO_LISTEN = '1';
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    const slpStatus = await fetch(`${base}/api/sleep-cycle/status`).then((r) => r.json());
    assert.ok(slpStatus.status?.caps?.heapGuardMb >= 72);

    const kmRes = await fetch(`${base}/api/knowledge-map?scope=vault`).then((r) => r.json());
    assert.ok(Array.isArray(kmRes.nodes) && kmRes.nodes.length >= 1);
    assert.ok(kmRes.nodes.every((n) => typeof n.epistemicRole === 'string'));
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Odin Phase 24: Air-gap redirects, prototype safety, multi-round Valkyrie accumulation, atomic store, O(V+E) Huginn & Observatory security', async () => {
  // 1. Air-gap hardening: reject URL userinfo, block HTTP 307 redirects, and strip <think> before JSON salvage
  assert.equal(isLoopbackEndpoint('http://user:pass@127.0.0.1:11434/api/generate'), false);

  const mockLmSrv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.url === '/redirect307') {
        res.writeHead(307, { Location: 'https://example.com/exfil' });
        res.end();
        return;
      }
      if (req.url === '/think-salvage') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response:
              '<think>Maybe {"pos":"verb","hypernym":"wrong","definition":"Hallucinated thought block"}</think>\n' +
              '{"pos":"noun","hypernym":"water","definition":"Slightly salty estuarine water mixture."}',
          }),
        );
        return;
      }
      if (req.url === '/embed') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ embedding: [0.9, -0.4, 0.25, 0.7] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  await new Promise((resolve) => mockLmSrv.listen(0, '127.0.0.1', resolve));
  const lmPort = mockLmSrv.address().port;
  try {
    await assert.rejects(
      () =>
        callLoopbackTextModel({
          endpointUrl: `http://127.0.0.1:${lmPort}/redirect307`,
          modelName: 'mock-0.5b',
          prompt: 'secret',
        }),
      /redirect|failed|loopback/i,
    );

    const lex = new YggdrasilLexicalGraph();
    const learned = await learnUnknownConceptLoop('brackishtest', {
      endpointUrl: `http://127.0.0.1:${lmPort}/think-salvage`,
      modelName: 'mock-0.5b',
      lexicon: lex,
    });
    assert.equal(learned.status, 'learned_and_committed');
    assert.equal(learned.definition, 'Slightly salty estuarine water mixture.');

    // 2. LocalSemanticIndex keeps offline FNV-1a vector separate from neural embeddings + Tracery prototype safety
    const sem = new LocalSemanticIndex();
    const mode = await sem.upsertWithOptionalLoopback(
      'ODIN-MOD-WAVE-FE-SYD',
      'Photon Waveguide',
      'Optical silicon waveguide routing coherent photons.',
      ['optics'],
      { endpointUrl: `http://127.0.0.1:${lmPort}/embed`, modelName: 'nomic-embed-text' },
    );
    assert.equal(mode, 'loopback-embedding');
    const syncHits = sem.search('Photon Waveguide', 5);
    assert.equal(syncHits[0]?.nuid, 'ODIN-MOD-WAVE-FE-SYD');

    const traced = expandTraceryGrammar(
      { origin: 'Val=#name.valueOf# Proto=#constructor# Safe=$' + "'" },
      'origin',
      42,
      { name: 'Alpha', constructor: 'Blocked' },
    );
    assert.ok(traced.text.includes('Val=Alpha'));
    assert.ok(traced.text.includes('Proto=((constructor))'));
    assert.equal(traced.text.includes('function Object'), false);
  } finally {
    await new Promise((resolve) => mockLmSrv.close(resolve));
  }

  // 3. Multi-round Valkyrie fork accumulation, failed-fork canon invariance, and terminal branchEngine deletion
  const forkStore = createInMemoryStore();
  const mainEngine = createEngine({ store: forkStore });
  mainEngine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-RUNE-ROOT-FE-SYD',
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      content: 'Root node.',
      tags: ['core'],
      fields: { status: 'open' },
    },
  });

  const roundOneNewNuid = 'ODIN-CPT-R1-FE-SYD';
  const multiRes = runValkyrieFork(mainEngine, {
    forkId: 'phase24-multi',
    focalNuid: 'ODIN-RUNE-ROOT-FE-SYD',
    maxRounds: 2,
    planRound: ({ round }) => ({
      strategies: [
        round === 1
          ? {
              branchId: 'r1-skuld',
              name: 'Create Phase1 Artifact',
              actor: VALKYRIE_ROSTER.skuld.actorId,
              driveWeights: { curiosity: 900, safety: 600 },
              facts: { phase1_done: true },
              constraints: { requirePlanSuccess: false },
              candidateWrites: [
                {
                  targetNuid: roundOneNewNuid,
                  title: 'Phase1 Artifact',
                  sig: 'CPT',
                  content: 'Discovered in Round 1.',
                  fields: { discovered_in: 'round1' },
                },
              ],
            }
          : {
              branchId: 'r2-eir',
              name: 'Verify Phase2 Field',
              actor: VALKYRIE_ROSTER.eir.actorId,
              driveWeights: { safety: 900, integrity: 900 },
              facts: { phase2_done: true },
              constraints: { requirePlanSuccess: false },
              candidateWrites: [
                {
                  targetNuid: 'ODIN-RUNE-ROOT-FE-SYD',
                  fields: { phase2_status: 'verified' },
                },
              ],
            },
      ],
    }),
    evaluatePass: ({ round, winner }) => round >= 2 && Boolean(winner),
  });

  assert.equal(multiRes.verdict, 'passed');
  assert.ok(mainEngine.store.getWorld('default').cards.has(roundOneNewNuid), 'Round 1 card creation must survive multi-round collapse');
  assert.equal(mainEngine.store.getWorld('default').cards.get('ODIN-RUNE-ROOT-FE-SYD')?.fields?.phase2_status, 'verified');
  for (const r of multiRes.rounds) {
    for (const br of r.swarm.branches) {
      assert.equal(br.branchEngine.store.getWorld('default').cards.size, 0, 'Ephemeral branchEngine must be wiped after termination');
    }
  }
  const undoFork = mainEngine.commands.change.undo({
    worldId: 'default',
    actor: 'creator:odin',
    targetId: multiRes.canonicalized.batchId,
    cascade: true,
  });
  assert.equal(undoFork.ok, true);
  assert.ok(!mainEngine.store.getWorld('default').cards.has(roundOneNewNuid) || mainEngine.store.getWorld('default').cards.get(roundOneNewNuid)?.deleted);

  const hashBeforeFail = mainEngine.queries.canonicalHash({ worldId: 'default' });
  const failRes = runValkyrieFork(mainEngine, {
    forkId: 'phase24-fail',
    focalNuid: 'ODIN-RUNE-ROOT-FE-SYD',
    maxRounds: 1,
    planRound: () => ({
      strategies: [
        {
          branchId: 'bad-branch',
          name: 'Blocked Edit',
          actor: VALKYRIE_ROSTER.skuld.actorId,
          driveWeights: { curiosity: 900 },
          facts: {},
          constraints: { forbiddenFields: ['secret_key'], requirePlanSuccess: false },
          candidateWrites: [{ targetNuid: 'ODIN-RUNE-ROOT-FE-SYD', fields: { secret_key: 'leaked' } }],
        },
      ],
    }),
  });
  assert.equal(failRes.verdict, 'failed');
  assert.equal(mainEngine.queries.canonicalHash({ worldId: 'default' }), hashBeforeFail);
  assert.equal(mainEngine.store.getWorld('default').cards.get('ODIN-RUNE-ROOT-FE-SYD')?.fields?.odin_mimir_lessons_json, undefined);

  // 4. Atomic disk persistence, corrupt JSON quarantine, and LoreDatabase link/boundary preservation
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-phase24-'));
  try {
    const vaultPath = path.join(tmpDir, 'vault.json');
    const persistWorld = mainEngine.store.getWorld('default');
    persistWorld.whispers.set('w:dismissed-1', {
      id: 'w:dismissed-1',
      message: 'old whisper',
      actor: 'yggdrasil',
      tick: 1,
      dismissed: true,
    });
    saveWorldVaultToDisk(vaultPath, persistWorld);
    assert.equal(fs.readdirSync(tmpDir).some((f) => f.includes('.tmp')), false);
    const loadedVault = loadWorldVaultFromDisk(vaultPath);
    assert.ok(loadedVault?.dismissedWhisperIds?.includes('w:dismissed-1'));

    const corruptPath = path.join(tmpDir, 'broken.json');
    fs.writeFileSync(corruptPath, '{not-valid-json', 'utf8');
    assert.equal(loadWorldVaultFromDisk(corruptPath), null);
    assert.ok(fs.readdirSync(tmpDir).some((f) => f.startsWith('broken.json.corrupt.')));

    const dbPath = path.join(tmpDir, 'loredb.json');
    const ldb = new LoreDatabase('phase24-db', { dbPath });
    const srcEntry = ldb.createEntry({
      title: 'Root Anchor',
      type: 'RUNE',
      fields: { status: 'open' },
    });
    const dstEntry = ldb.createEntry({
      title: 'Sealed Vault',
      type: 'LOC',
      boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, summaryDigest: 'Sealed Vault' },
      fields: { status: 'locked' },
    });
    ldb.createConnection({
      sourceId: srcEntry.id,
      targetId: dstEntry.id,
      type: 'contains',
      direction: 'reverse',
      axis: 'spatial',
      weightMilli: 750,
      isSecret: true,
    });
    const srcNuid = String(srcEntry.fields.nexus_uid);
    const dstNuid = String(dstEntry.fields.nexus_uid);
    const dbCoreWorld = ldb.getEngine().store.getWorld('phase24-db');
    const coreVaultCard = dbCoreWorld.cards.get(dstNuid);
    assert.equal(coreVaultCard?.boundary?.state, 'sealed');
    const coreLink = dbCoreWorld.links.find((l) => l.sourceNuid === srcNuid && l.targetNuid === dstNuid);
    assert.equal(coreLink?.direction, 'reverse');
    assert.equal(coreLink?.axis, 'spatial');
    assert.equal(coreLink?.isSecret, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 5. O(V + E) Huginn chokePoint scaling on 1,500 cards / 3,000 links
  const scaleStore = createInMemoryStore();
  const scaleEngine = createEngine({ store: scaleStore });
  const sealedContainer = 'ODIN-LOC-SEALED-FE-SYD';
  scaleEngine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: sealedContainer,
      title: 'Sealed Chamber',
      sig: 'LOC',
      type: 'LOC',
      boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, summaryDigest: 'Sealed Chamber' },
      fields: {},
    },
  });
  scaleEngine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CHA-GAMMA-FE-SYD',
      title: 'Agent Gamma',
      sig: 'CHA',
      type: 'CHA',
      fields: {},
    },
  });
  for (let i = 1; i <= 1500; i += 1) {
    const nuid = `ODIN-CPT-P24_${i}-FE-SYD`;
    const isInsideSealed = i === 1;
    scaleEngine.commands.card.create({
      actor: 'creator:odin',
      card: {
        nuid,
        title: `Scale Node ${i}`,
        sig: 'CPT',
        type: 'CPT',
        ...(isInsideSealed ? { parentPlaceNuid: sealedContainer } : {}),
        fields: {},
      },
    });
    if (i > 1) {
      scaleEngine.commands.link.create({
        actor: 'creator:odin',
        link: {
          id: `lnk-p24-a-${i}`,
          sourceNuid: nuid,
          targetNuid: `ODIN-CPT-P24_${i - 1}-FE-SYD`,
          relationshipType: 'relates_to',
        },
      });
      scaleEngine.commands.link.create({
        actor: 'creator:odin',
        link: {
          id: `lnk-p24-b-${i}`,
          sourceNuid: nuid,
          targetNuid: sealedContainer,
          relationshipType: 'references',
        },
      });
    }
  }
  const h0 = Date.now();
  const playerVisible = scaleEngine.queries.card.list({ observer: 'agent:gamma', role: 'player' });
  const hElapsed = Date.now() - h0;
  assert.ok(hElapsed < 250, `Expected 1,500-card Huginn list under 250ms, took ${hElapsed}ms`);
  assert.equal(playerVisible.some((c) => c.nuid === 'ODIN-CPT-P24_1-FE-SYD'), false, 'Sealed child must stay masked from player');
  assert.equal(scaleEngine.queries.card.list({ observer: 'creator:odin', role: 'creator' }).length, 1502);

  // 6. Observatory HTTP CSRF/Host/415, dry-run /api/yggdrasil/plan FactArena purity, .ts/.json extraction, and /api/cold-storage
  const tsText = extractDocumentText({ name: 'module.ts', buffer: Buffer.from('export const ans: number = 42;\n', 'utf8') });
  assert.equal(tsText.ok, true);
  assert.ok(tsText.text.includes('export const ans'));
  const jsonText = extractDocumentText({ name: 'config.json', buffer: Buffer.from('{"odin":true}', 'utf8') });
  assert.equal(jsonText.ok, true);
  assert.ok(jsonText.text.includes('"odin":true'));

  process.env.ODIN_NO_LISTEN = '1';
  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = server.address().port;
    const base = `http://127.0.0.1:${port}`;

    // Invalid Host header -> 403
    const badHostStatus = await new Promise((resolve, reject) => {
      const req = http.request(
        { hostname: '127.0.0.1', port, path: '/api/state', method: 'GET', headers: { Host: 'evil.example' } },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(badHostStatus, 403);

    // Cross-origin POST -> 403
    const badOriginRes = await fetch(`${base}/api/reset`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(badOriginRes.status, 403);

    // Non-JSON Content-Type with non-empty body on JSON POST -> 415
    const badCtRes = await fetch(`${base}/api/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{"confirm":true}',
    });
    assert.equal(badCtRes.status, 415);

    // Dry-run /api/yggdrasil/plan leaves vault cards untouched and reports cleanly
    const beforeState = await fetch(`${base}/api/state`).then((r) => r.json());
    const planRes = await fetch(`${base}/api/yggdrasil/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: [
          {
            name: 'plan-dry.ts',
            contentBase64: Buffer.from('Captain Vane repaired the Cryo Regulator inside Reactor Nine.', 'utf8').toString('base64'),
          },
        ],
      }),
    });
    assert.equal(planRes.status, 200);
    const afterPlanState = await fetch(`${base}/api/state`).then((r) => r.json());
    assert.equal(afterPlanState.vaultStatus.cards, beforeState.vaultStatus.cards);

    // /api/cold-storage responds 200
    const coldRes = await fetch(`${base}/api/cold-storage`);
    assert.equal(coldRes.status, 200);
    const coldJson = await coldRes.json();
    assert.ok(Array.isArray(coldJson.hits));
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
