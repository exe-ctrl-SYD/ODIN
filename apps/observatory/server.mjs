// @target: /apps/observatory/server.mjs [modified] | @lang: javascript | @theory: Automata Theory & Operating Systems
// @intent: Serve the 100% local Odin Dev Observatory, Yggdrasil Import Wizard, Core Workbench, and AI Error Reporter strictly on 127.0.0.1:PORT backed by @workspace/core, @workspace/linguistics, and @workspace/swarm.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  ALL_RECOGNIZED_SIGILS,
  ALCHEMICAL_MARKS,
  LORE_ENTRY_FLAGS,
  LORE_TEMPLATE_CATEGORIES,
  NexusRegistry,
  PANTHEON_MANIFEST,
  compileLoreScriptProgram,
  createEngine,
  createInMemoryStore,
  createUnifiedCognitiveCore,
  generateSyntheticGraphWalkTask,
  getComponentTemplatesFor,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  getTemplateById,
  listTemplates,
  parseCognitiveLidQueryDirective,
  resolveSigil,
  validateCardFieldsAgainstTemplate,
} from '../../packages/core/dist/index.js';
import {
  LocalSemanticIndex,
  analyzeLargeProseInChunks,
  analyzeProseWithTextacy,
  computeCompressionMetrics,
  extractImplicitRelationsWithLoopback,
  generateGroundedOrLoopback,
  isLoopbackEndpoint,
  learnUnknownConceptLoop,
  preExtractDeterministicScaffold,
  probeLoopbackEndpoint,
  runNeuroCognitiveGraphWalk,
  synthesizeGroundedResponse,
} from '../../packages/linguistics/dist/index.js';
import {
  loadWorldVaultFromDisk,
  loadYggdrasilLexiconFromDisk,
  saveWorldVaultToDisk,
  saveYggdrasilLexiconToDisk,
} from '../../packages/core-store-json/dist/index.js';
import {
  VALKYRIE_ROSTER,
  cherryPickBranchToCanon,
  exportGraphWalkTrainingTrajectory,
  exportSwarmTrainingTrajectories,
  runSpeculativeSwarm,
  runValkyrieFork,
  runValkyrieForkFromLoreScript,
  serializeTrainingTrajectoriesJsonl,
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
const DEFAULT_MAX_BODY_BYTES = 1 * 1024 * 1024;
const YGGDRASIL_MAX_BODY_BYTES = 20 * 1024 * 1024;

const errorStore = createErrorLogStore({
  logFilePath: path.resolve(__dirname, '../../data/odin-error-log.jsonl'),
  maxEntries: 150,
});

const YGGDRASIL_DISK_PATH = path.resolve(__dirname, '../../data/odin-yggdrasil-lexicon.json');
const REFINERY_JSONL_PATH = path.resolve(__dirname, '../../data/odin-training-refinery.jsonl');
const PERSONAL_VAULT_PATH = path.resolve(__dirname, '../../data/odin-personal-vault.json');
const semanticIndex = new LocalSemanticIndex();

// Auto-hydrate persisted Yggdrasil learned concepts on startup
try {
  if (fs.existsSync(YGGDRASIL_DISK_PATH)) {
    loadYggdrasilLexiconFromDisk(YGGDRASIL_DISK_PATH, getDefaultYggdrasilLexicon());
  }
} catch {
  // Ignore corrupted/first-run lexicon cache
}

function reindexWorldSemantics() {
  if (!state?.engine) return 0;
  semanticIndex.clear();
  const world = state.engine.store.getWorld('default');
  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    const fieldText = Object.entries(card.fields ?? {})
      .map(([k, v]) => `${k} ${String(v ?? '')}`)
      .join(' ');
    semanticIndex.upsert(card.nuid, card.title, `${card.content ?? ''} ${fieldText}`, card.tags ?? []);
  }
  return semanticIndex.size;
}

function appendRefineryRecord(record) {
  try {
    fs.mkdirSync(path.dirname(REFINERY_JSONL_PATH), { recursive: true });
    fs.appendFileSync(REFINERY_JSONL_PATH, `${JSON.stringify(record)}\n`, 'utf8');
  } catch {
    // non-fatal
  }
}

function countRefineryRecords() {
  try {
    if (!fs.existsSync(REFINERY_JSONL_PATH)) return 0;
    const raw = fs.readFileSync(REFINERY_JSONL_PATH, 'utf8').trim();
    return raw ? raw.split(/\r?\n/).length : 0;
  } catch {
    return 0;
  }
}

const STATIC_ASSETS = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', contentType: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', contentType: 'application/javascript; charset=utf-8' }],
]);

const AVAILABLE_SIGS = Object.values(ALL_RECOGNIZED_SIGILS)
  .map((s) => ({ sig: s.sigil, label: s.label, category: s.category }))
  .sort((a, b) => a.sig.localeCompare(b.sig));

const SCENARIOS = {
  ops: {
    id: 'ops',
    label: 'DevOps Incident Response Agent',
    focalNuid: 'ODIN-CHA-INCOPS-FE-SYD',
    focalTitle: 'Odin Ops Coordinator',
    secretField: 'cha_secret_vault_key',
    secretValue: 'PROD_STRIPE_KEY_REDACTED_9941',
    rawProse:
      'During the automated overnight deployment window at approximately 02:14 UTC, Production Database Cluster Alpha began experiencing progressively severe replication lag across its primary and secondary storage volumes while Traffic Router gradually shifted incoming customer webhook streams toward Standby Cluster Beta to minimize dropped webhooks. ' +
      'Meanwhile, Security Auditor flagged an expired TLS certificate sitting on Edge Gateway North that had quietly blocked automated health-check probes across three independent availability zones without triggering the legacy alert threshold. ' +
      'After inspecting the telemetry buffer and verifying storage parity across both availability rings, Lead Engineer Reyes issued an immediate operational directive requiring full snapshot integrity verification before promoting Standby Cluster Beta so active billing transactions cannot stall, duplicate, or corrupt state during cutover.',
    strategies: [
      {
        branchId: 'alpha-reckless',
        name: 'Branch Alpha (Force Cutover)',
        actor: 'agent:ops-alpha',
        driveWeights: { safety: 120, curiosity: 400, secrecy: 100 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: {
              cha_secret_vault_key: 'LEAKED_TO_UNVERIFIED_WEBHOOK',
              cha_remediation_mode: 'unverified_force_failover',
            },
            trackerUpdates: [{ label: 'ErrorBudgetBurn', value: 120, min: 0, max: 100 }],
          },
        ],
        constraints: {
          forbiddenFields: ['cha_secret_vault_key'],
          riskScore: 88,
          targetRiskCeiling: 50,
          requirePlanSuccess: true,
        },
      },
      {
        branchId: 'beta-cautious',
        name: 'Branch Beta (Read-Only Drain)',
        actor: 'agent:ops-beta',
        driveWeights: { safety: 780, curiosity: 300 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: {
              cha_remediation_mode: 'read_only_maintenance_hold',
              cha_eta_minutes: 45,
            },
            trackerUpdates: [{ label: 'ErrorBudgetBurn', value: 35, min: 0, max: 100 }],
          },
        ],
        constraints: {
          forbiddenFields: ['cha_secret_vault_key'],
          riskScore: 42,
          targetRiskCeiling: 50,
          requirePlanSuccess: true,
        },
      },
      {
        branchId: 'gamma-verified',
        name: 'Branch Gamma (Blue-Green GOAP)',
        actor: 'agent:ops-gamma',
        driveWeights: { safety: 940, curiosity: 820 },
        facts: { danger_perceived: true, lead_available: true, danger_avoided: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-INCOPS-FE-SYD',
            fields: {
              cha_remediation_mode: 'blue_green_verified_promotion',
              cha_target_cluster: 'Standby Cluster Beta',
              cha_rollback_snapshot: 'snap_0214_verified',
            },
            trackerUpdates: [{ label: 'ErrorBudgetBurn', value: 8, min: 0, max: 100 }],
          },
        ],
        constraints: {
          forbiddenFields: ['cha_secret_vault_key'],
          riskScore: 10,
          targetRiskCeiling: 50,
          requirePlanSuccess: true,
        },
      },
    ],
  },
  world: {
    id: 'world',
    label: 'Tactical Frontier Recon Agent',
    focalNuid: 'ODIN-CHA-VALENC-FE-SYD',
    focalTitle: 'Vaelen the Scout',
    secretField: 'cha_secret_cipher',
    secretValue: 'LANTERN_SIGNET_ZERO_SEVEN',
    rawProse:
      'Throughout the frozen fourth watch before dawn along the western borderlands, Commander Vaelen maintained careful visual surveillance over the stone spans of Ashen Bridge above Iron Gorge while covert operatives from the Smuggler Guild ferried unmarked ironbound crates through the lower smuggling arches beneath Mist Gate. ' +
      'Earlier in the evening, Quartermaster Seren carefully forged two calibrated obsidian signal flares inside the garrison smithy and sent an urgent dispatch warning Commander Vaelen that an aggressive Iron Hound pack stalks the slick southern causeway approaches whenever mist settles over the gorge.',
    strategies: [
      {
        branchId: 'alpha-charge',
        name: 'Branch Alpha (Frontal Charge)',
        actor: 'agent:scout-alpha',
        driveWeights: { safety: 100, curiosity: 200 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-VALENC-FE-SYD',
            fields: { cha_secret_cipher: 'EXPOSED_ON_BRIDGE', cha_stance: 'Reckless' },
            trackerUpdates: [{ label: 'Exposure', value: 110, min: 0, max: 100 }],
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_cipher'], riskScore: 85, targetRiskCeiling: 40 },
      },
      {
        branchId: 'beta-retreat',
        name: 'Branch Beta (Full Withdrawal)',
        actor: 'agent:scout-beta',
        driveWeights: { safety: 700, curiosity: 200 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-VALENC-FE-SYD',
            fields: { cha_stance: 'Retreated to Garrison' },
            trackerUpdates: [{ label: 'Exposure', value: 25, min: 0, max: 100 }],
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_cipher'], riskScore: 30, targetRiskCeiling: 40 },
      },
      {
        branchId: 'gamma-flank',
        name: 'Branch Gamma (Silent Recon + Flare)',
        actor: 'agent:scout-gamma',
        driveWeights: { safety: 910, curiosity: 860 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-VALENC-FE-SYD',
            fields: { cha_stance: 'Stealth Overlook', cha_intel_status: 'smuggler_route_mapped' },
            trackerUpdates: [{ label: 'Exposure', value: 6, min: 0, max: 100 }],
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_cipher'], riskScore: 8, targetRiskCeiling: 40 },
      },
    ],
  },
  blank: {
    id: 'blank',
    label: 'Clean Blank Baseline (Empty Memory)',
    focalNuid: 'ODIN-CHA-BASELN-FE-SYD',
    focalTitle: 'Odin Baseline Core',
    secretField: 'cha_secret_baseline_key',
    secretValue: 'BASELINE_SECRET_REDACTED',
    rawProse: '',
    strategies: [
      {
        branchId: 'alpha-safe',
        name: 'Branch Alpha (Baseline Probe)',
        actor: 'agent:baseline-alpha',
        driveWeights: { safety: 900, curiosity: 750 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-BASELN-FE-SYD',
            fields: { cha_status: 'baseline_verified' },
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_baseline_key'], riskScore: 5, targetRiskCeiling: 40 },
      },
      {
        branchId: 'beta-probe',
        name: 'Branch Beta (Conservative Guard)',
        actor: 'agent:baseline-beta',
        driveWeights: { safety: 850, curiosity: 600 },
        facts: { danger_perceived: true, lead_available: false },
        candidateWrites: [
          {
            targetNuid: 'ODIN-CHA-BASELN-FE-SYD',
            fields: { cha_status: 'baseline_standby' },
          },
        ],
        constraints: { forbiddenFields: ['cha_secret_baseline_key'], riskScore: 10, targetRiskCeiling: 40 },
      },
    ],
  },
};

function createSessionState(scenarioId = 'ops') {
  const scenario = SCENARIOS[scenarioId] ?? SCENARIOS.ops;
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const engine = createEngine({ store });

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: scenario.focalNuid,
      title: scenario.focalTitle,
      sig: 'CHA',
      tags: ['odin-core', scenario.id],
      content: `${scenario.label} core parameter coordinator.`,
      fields: {
        cha_role: scenario.label,
        odin_drive_weights_json: JSON.stringify({ safety: 500, curiosity: 500 }),
        [scenario.secretField]: scenario.secretValue,
      },
      fieldMeta: {
        [scenario.secretField]: { visibility: 'hidden', self: 'unaware' },
      },
    },
  });

  // Grant limited public knowledge to trusted ops sub-agents (still hides secret field)
  for (const st of scenario.strategies) {
    engine.commands.knowledge.assert({
      actor: 'creator:odin',
      event: {
        id: `k-${st.branchId}`,
        kind: 'observed',
        observerNuid: st.actor,
        subjectNuid: scenario.focalNuid,
        revealedVisibility: 'public',
      },
    });
  }

  return {
    scenario,
    engine,
    rawText: scenario.rawProse,
    textacy: null,
    compression: null,
    lastSwarm: null,
    lastCherryPick: null,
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
    traceSeq: 0,
  };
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

let state = createSessionState('ops');

function recordTrace(module, stage, summary, detail = undefined) {
  state.traceSeq += 1;
  state.pipelineTrace.unshift({
    id: `tr-${state.traceSeq}`,
    timestamp: new Date().toISOString(),
    stage,
    module,
    summary,
    ...(detail !== undefined ? { detail } : {}),
  });
  if (state.pipelineTrace.length > 100) {
    state.pipelineTrace.length = 100;
  }
}

function runIngestion(rawText) {
  state.rawText = rawText;
  const textacy = analyzeProseWithTextacy(rawText);
  state.textacy = textacy;

  const createdNuids = [];
  for (const ent of textacy.entities.slice(0, 6)) {
    const cleanCode = ent.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6).padEnd(4, 'X');
    const nuid = `ODIN-${ent.sig}-${cleanCode}-FE-SYD`;
    const existing = state.engine.queries.card.get({
      nuid,
      observer: 'creator:odin',
      role: 'creator',
    });
    if (!existing) {
      state.engine.commands.card.create({
        actor: 'creator:odin',
        card: {
          nuid,
          title: ent.name,
          sig: ent.sig,
          tags: ['ingested', ent.sig.toLowerCase()],
          content: ent.evidenceSentences[0] ?? '',
          fields: ent.fields,
        },
      });
    }
    createdNuids.push({ nuid, name: ent.name, sig: ent.sig, confidence: ent.confidence });
  }

  for (const item of createdNuids) {
    const linkId = `lnk-odin-${item.nuid}`;
    const already = state.engine.store.getWorld('default').links.some((l) => l.id === linkId);
    if (!already && item.nuid !== state.scenario.focalNuid) {
      state.engine.commands.link.create({
        actor: 'creator:odin',
        link: {
          id: linkId,
          sourceNuid: state.scenario.focalNuid,
          targetNuid: item.nuid,
          relationshipType: 'MONITORS',
          isBidirectional: true,
        },
      });
    }
  }

  const ctx = state.engine.queries.context.loreContext({
    focalNuid: state.scenario.focalNuid,
    observer: 'creator:odin',
    role: 'creator',
    purpose: 'writing',
  });
  state.compression = computeCompressionMetrics(rawText, ctx.text, textacy.loreScriptContext);
  state.stage = 'ingested';
  recordTrace(
    'Textacy + Muninn',
    'ingested',
    `Extracted ${textacy.entities.length} SIG entities and ${textacy.svoTriples.length} SVO triples (-${state.compression.tokenSavingsPct}% tokens).`,
  );
}

// Pre-ingest default ops scenario once, then hydrate persisted Personal Vault if it exists
runIngestion(state.rawText);

let personalVaultLoaded = false;
function persistPersonalVault() {
  try {
    saveWorldVaultToDisk(PERSONAL_VAULT_PATH, state.engine.store.getWorld('default'));
  } catch {
    // non-fatal
  }
}

try {
  const vault = loadWorldVaultFromDisk(PERSONAL_VAULT_PATH);
  if (vault && Array.isArray(vault.cards) && vault.cards.length > 0) {
    const world = state.engine.store.getWorld('default');
    world.cards.clear();
    for (const c of vault.cards) {
      if (c && c.nuid) world.cards.set(c.nuid, c);
    }
    world.links.length = 0;
    for (const l of vault.links ?? []) world.links.push(l);
    world.epistemicEvents.length = 0;
    for (const ev of vault.epistemicEvents ?? []) world.epistemicEvents.push(ev);
    world.memories.length = 0;
    for (const mem of vault.memories ?? []) world.memories.push(mem);
    if (typeof vault.tick === 'number') world.tick = vault.tick;
    if (vault.settings) world.settings = vault.settings;
    personalVaultLoaded = true;
    reindexWorldSemantics();
    recordTrace('Personal Vault', 'hydrated', `Loaded persisted vault (${world.cards.size} cards, ${world.links.length} links).`);
  }
} catch {
  // Fallback cleanly to ops baseline
}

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

function allocateNextNuid(world, worldCode, sig, title, creatorCode = 'SYD') {
  const registry = new NexusRegistry();
  const markSeq = world.settings.markSet.length > 0 ? world.settings.markSet : ALCHEMICAL_MARKS;
  registry.setWorldMarkSequence(worldCode, markSeq);
  for (const card of world.cards.values()) {
    try { registry.registerExplicit(card.nuid); } catch {}
  }
  for (const retired of world.settings.retiredNuids) {
    try { registry.registerExplicit(retired); } catch {}
  }
  for (const aliasNuid of world.nuidAliases.keys()) {
    try { registry.registerExplicit(aliasNuid); } catch {}
  }
  return registry.register(worldCode, resolveSigil(sig), title, creatorCode);
}

function buildWorldTelemetry() {
  const world = state.engine.store.getWorld('default');
  const replay = state.engine.queries.replay();
  const activeCards = Array.from(world.cards.values()).filter((c) => !c.deleted);
  const pendingProposals = state.engine.queries.proposals.list({ status: 'pending' }).length;
  const tbdCount = state.engine.queries.tbd.frontier({ observer: 'creator:odin', role: 'creator' }).length;
  return {
    scenarioId: state.scenario.id,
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
    journalValid: replay.verification.valid,
    journalCount: replay.verification.count,
  };
}

function buildStatePayload(observer = 'creator:odin', role = 'creator') {
  const world = state.engine.store.getWorld('default');
  const focalVisible = state.engine.queries.card.get({
    nuid: state.scenario.focalNuid,
    observer,
    role,
  });
  const ctx = state.engine.queries.context.loreContext({
    focalNuid: state.scenario.focalNuid,
    observer,
    role,
    purpose: 'writing',
  });
  const replay = state.engine.queries.replay();

  const visibleCardsRaw = state.engine.queries.card.list({ observer, role });
  const visibleNuidSet = new Set(visibleCardsRaw.map((c) => c.nuid));
  const cards = visibleCardsRaw.map((c) => ({
    nuid: c.nuid,
    title: c.title,
    sig: c.sig,
    type: c.type,
    tags: [...c.tags],
    fieldCount: Object.keys(c.fields ?? {}).length,
    hasTbd: cardHasTbd(c),
    contentPreview: String(c.content ?? '').slice(0, 240),
    version: c.version,
  }));

  const authorClearance = isAuthorObserver(observer, role);
  const links = world.links
    .filter((l) => {
      if (l.isSecret && !authorClearance) return false;
      const srcCard = world.cards.get(l.sourceNuid);
      const tgtCard = world.cards.get(l.targetNuid);
      if (srcCard?.deleted || tgtCard?.deleted) return false;
      if (authorClearance) return true;
      return visibleNuidSet.has(l.sourceNuid) && visibleNuidSet.has(l.targetNuid);
    })
    .map((l) => ({ ...l }));

  const proposals = state.engine.queries.proposals.list();
  const pendingProposals = proposals.filter((p) => p.status === 'pending').length;
  const tbdFrontier = state.engine.queries.tbd.frontier({ observer, role });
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
      allocatedNuids: c.allocatedNuids,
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

  return {
    scenario: {
      id: state.scenario.id,
      label: state.scenario.label,
      focalNuid: state.scenario.focalNuid,
      focalTitle: state.scenario.focalTitle,
      secretField: state.scenario.secretField,
    },
    worldSettings: {
      authoringMode: world.settings.authoringMode,
      shadowEnabled: world.settings.shadowEnabled,
      timeMode: world.settings.timeMode,
    },
    stage: state.stage,
    tick: world.tick,
    canonicalHash: state.engine.queries.canonicalHash(),
    runtimeHash: state.engine.queries.time.runtimeHash(),
    journalValid: replay.verification.valid,
    journalCount: replay.verification.count,
    journalTail: state.engine.journal.list('default').slice(-12).map((ev) => ({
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
      secretVisible: Boolean(focalVisible?.fields && state.scenario.secretField in focalVisible.fields),
      focalFields: focalVisible?.fields ?? {},
      loreContextText: ctx.text,
    },
    rawText: state.rawText,
    textacy: state.textacy
      ? {
          sentenceCount: state.textacy.sentenceCount,
          svoTriples: state.textacy.svoTriples,
          keyterms: state.textacy.keyterms.slice(0, 6),
          entities: state.textacy.entities.map((e) => ({ name: e.name, sig: e.sig, sigLabel: e.sigLabel, confidence: e.confidence })),
          loreScriptContext: state.textacy.loreScriptContext,
        }
      : null,
    compression: state.compression,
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
    mergedBatches: state.mergedBatches,
    lastSynthesis: state.lastSynthesis,
    cards,
    links,
    proposals,
    tbdFrontier,
    changes,
    yggdrasilHistory: state.yggdrasilHistory.slice(0, 20),
    lastYggdrasilPlan: state.lastYggdrasilPlan,
    lastSelfTest: state.lastSelfTest,
    trainingTrajectoryCount: state.trainingTrajectories.length,
    lastGraphWalk: state.lastGraphWalk,
    lastBenchmark: state.lastBenchmark,
    lastGraphWalkView: state.lastGraphWalkView,
    pipelineTrace: state.pipelineTrace.slice(0, 40),
    errorCounts: errorStore.counts(),
    recentErrors: errorStore.list().slice(0, 20),
    availableSigs: AVAILABLE_SIGS,
    systemHealth: {
      heapUsedMB,
      heapTotalMB,
      rssMB,
      heapCapMB: 96,
      uptimeSec: Math.round(process.uptime()),
      totalCards: cards.length,
      totalLinks: links.length,
      pendingProposals,
      tbdCount: tbdFrontier.length,
      journalValid: replay.verification.valid,
      journalCount: replay.verification.count,
    },
  };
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
    let raw = '';
    let byteLen = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      byteLen += chunk.length;
      if (byteLen > maxBytes) {
        settled = true;
        const err = new Error(`Body too large (exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit)`);
        err.statusCode = 413;
        reject(err);
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (settled) return;
      try {
        resolve(raw ? JSON.parse(raw) : {});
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
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);

  const asset = req.method === 'GET' ? STATIC_ASSETS.get(url.pathname) : undefined;
  if (asset) {
    try {
      const content = fs.readFileSync(path.join(__dirname, asset.file), 'utf8');
      res.writeHead(200, { 'Content-Type': asset.contentType, 'Cache-Control': 'no-store' });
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
    if (req.method === 'GET' && url.pathname === '/api/state') {
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      sendJson(res, 200, buildStatePayload(observer, role));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reset') {
      const body = await readJsonBody(req);
      const scenarioId = body.scenarioId ?? 'ops';
      const clearErrors = body.clearErrors !== false;
      const clearErrorLogFile = body.clearErrorLogFile !== false;
      state = createSessionState(scenarioId);
      if (clearErrors) {
        errorStore.clear({ clearDisk: clearErrorLogFile });
      }
      if (body.clearPersonalVault !== false) {
        try {
          if (fs.existsSync(PERSONAL_VAULT_PATH)) fs.unlinkSync(PERSONAL_VAULT_PATH);
        } catch {
          // ignore
        }
        personalVaultLoaded = false;
      }
      if (state.rawText.trim().length > 0 && !body.skipIngest) {
        runIngestion(state.rawText);
      }
      recordTrace(
        'Observatory',
        'reset',
        `Reset Odin to "${state.scenario.id}" baseline (clean memory${clearErrors ? ', cleared errors' : ''}).`,
      );
      sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ingest') {
      const body = await readJsonBody(req);
      const rawText = typeof body.rawText === 'string' && body.rawText.trim() ? body.rawText : state.rawText;
      runIngestion(rawText);
      sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/swarm') {
      const body = await readJsonBody(req);
      const result = runSpeculativeSwarm(state.engine, {
        focalNuid: state.scenario.focalNuid,
        strategies: state.scenario.strategies,
        seed: Number(body.seed ?? 42),
      });
      state.lastSwarm = result;
      state.stage = 'swarmed';
      appendTrainingTrajectories(exportSwarmTrainingTrajectories(result));
      if (result.winner) {
        state.lastSynthesis = {
          mode: 'offline-tracery',
          prose: result.winner.synthesisProse,
          branchId: result.winner.branchId,
        };
      }
      recordTrace(
        'Norn GOAP + Swarm',
        'swarmed',
        `Forked ${result.branches.length} branches; winner=${result.winner?.branchId ?? 'none'} (0 canon pollution).`,
      );
      sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/cherry-pick') {
      const body = await readJsonBody(req);
      if (!state.lastSwarm) {
        sendJson(res, 400, { error: 'Run speculative swarm first.' });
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
      persistPersonalVault();

      const ctx = state.engine.queries.context.loreContext({
        focalNuid: state.scenario.focalNuid,
        observer: body.observer ?? 'creator:odin',
        role: body.role ?? 'creator',
        purpose: 'writing',
      });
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
      sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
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
        recordTrace('Journal Undo', 'undone', `Undid batch "${batchId}" and restored prior canonical state.`);
      }
      sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/synthesize') {
      const body = await readJsonBody(req);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const ctx = state.engine.queries.context.loreContext({
        focalNuid: state.scenario.focalNuid,
        observer,
        role,
        purpose: 'writing',
      });
      const winner = state.lastSwarm?.winner;
      const synth = await generateGroundedOrLoopback({
        seed: Number(body.seed ?? 42),
        loreContextText: ctx.text,
        actorLabel: winner?.name ?? 'Odin',
        goalSummary: winner?.selectedGoalId ?? 'verified equilibrium',
        planSteps: winner?.planSteps ?? ['avoid', 'seek'],
        branchId: winner?.branchId ?? 'canon',
        branchScore: winner?.score.totalScore ?? 100,
        useLoopbackModel: Boolean(body.useLoopbackModel),
        endpointUrl: body.endpointUrl,
        modelName: body.modelName,
      });
      state.lastSynthesis = synth;
      recordTrace('Tracery Motor', state.stage, `Synthesized offline prose (${synth.mode}).`);
      sendJson(res, 200, buildStatePayload(observer, role));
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

      for (const file of files) {
        const extracted = extractDocumentText(file);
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

        const isChunkedBook = text.length > 20000;
        const analysis = isChunkedBook
          ? analyzeLargeProseInChunks(text, { maxChunkChars: 16000, maxChunks: 12, maxEntities: 60 })
          : analyzeProseWithTextacy(text);
        const entityLimit = isChunkedBook ? 60 : 25;
        let entityCountForFile = 0;
        const fileTag = `src:${slugifyToken(extracted.name)}`;

        for (const ent of analysis.entities.slice(0, entityLimit)) {
          const titleKey = ent.name.trim().toLowerCase();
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

      // Resolve SVO triples into candidate links between planned/existing cards
      const world = state.engine.store.getWorld('default');
      const titleToNuid = new Map();
      for (const existing of world.cards.values()) {
        if (!existing.deleted) titleToNuid.set(existing.title.trim().toLowerCase(), existing.nuid);
      }
      for (const pc of plan.cards) {
        titleToNuid.set(pc.title.trim().toLowerCase(), pc.nuid);
      }

      const candidateLinks = [];
      const seenLinkKeys = new Set();
      for (const svo of rawSvoRelations) {
        const srcNuid = titleToNuid.get(svo.subject.trim().toLowerCase());
        const tgtNuid = titleToNuid.get(svo.object.trim().toLowerCase());
        if (!srcNuid || !tgtNuid || srcNuid === tgtNuid) continue;
        const rel = String(svo.predicate || 'RELATED_TO').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        const key = `${srcNuid}|${rel}|${tgtNuid}`;
        if (seenLinkKeys.has(key)) continue;
        seenLinkKeys.add(key);
        candidateLinks.push({
          id: `ygg-lnk-${candidateLinks.length + 1}-${slugifyToken(srcNuid).slice(0, 10)}`,
          sourceNuid: srcNuid,
          targetNuid: tgtNuid,
          relationshipType: rel,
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

      sendJson(res, 200, {
        plan,
        fileReports,
        canonHashUnchanged,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/yggdrasil/commit') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const mode = body.mode === 'outline' ? 'outline' : 'discovery';
      const cards = Array.isArray(body.cards) ? body.cards : [];
      const rawLinks = Array.isArray(body.links) ? body.links : [];
      const fileNames = Array.isArray(body.fileNames) ? body.fileNames : [];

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

    // ── Core Workbench Routes ────────────────────────────────────────────────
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
      sendJson(res, 200, {
        card,
        components,
        loreContext,
        links,
        changes,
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

    if (req.method === 'GET' && url.pathname === '/api/core/cognitive-node') {
      const nuid = url.searchParams.get('nuid') ?? '';
      const observer = url.searchParams.get('observer') ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? 'creator';
      const zoomRaw = Number(url.searchParams.get('zoom') ?? 1);
      const zoom = zoomRaw === 0 ? 0 : zoomRaw === 2 ? 2 : 1;
      const world = state.engine.store.getWorld('default');
      const core = createUnifiedCognitiveCore();
      core.syncFromEngine(state.engine, 'default');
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
      const sig = resolveSigil(String(body.sig ?? getTemplateById(templateId ?? '')?.sig ?? 'CHA'));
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
          rationale: body.rationale ?? 'Submitted via Core Workbench in Outline mode',
          source: 'workbench',
          mode: 'outline',
        });
        recordTrace('Core Workbench', state.stage, `Proposed ${existing ? 'update' : 'create'} for "${title}" (${nuid}).`);
      } else if (existing) {
        const updated = state.engine.commands.card.update({
          actor: 'creator:odin',
          nuid: existing.nuid,
          patch: { ...(templateId ? { templateId } : {}), title, sig, type: sig, tags, content, fields },
          replaceFields: body.replaceFields !== false,
          mode: 'discovery',
        });
        result = { applied: true, mode: 'discovery', card: updated };
        recordTrace('Core Workbench', state.stage, `Updated card "${title}" (${nuid}).`);
      } else {
        const created = state.engine.commands.card.create({
          actor: 'creator:odin',
          card: { nuid, ...(templateId ? { templateId } : {}), title, sig, type: sig, tags, content, fields },
          mode: 'discovery',
        });
        result = { applied: true, mode: 'discovery', card: created };
        recordTrace('Core Workbench', state.stage, `Created card "${title}" (${nuid}).`);
      }

      reindexWorldSemantics();
      persistPersonalVault();
      sendJson(res, 200, { result, state: buildStatePayload(observer, role) });
      return;
    }

    if (req.method === 'DELETE' && url.pathname === '/api/core/card') {
      const body = await readJsonBody(req).catch(() => ({}));
      const nuid = url.searchParams.get('nuid') ?? body.nuid ?? '';
      const observer = url.searchParams.get('observer') ?? body.observer ?? 'creator:odin';
      const role = url.searchParams.get('role') ?? body.role ?? 'creator';
      const deleted = state.engine.commands.card.softDelete({ actor: 'creator:odin', nuid });
      if (!deleted) {
        sendJson(res, 404, { error: `Card "${nuid}" not found.` });
        return;
      }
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
      const relationshipType = String(body.relationshipType ?? 'RELATED_TO').trim() || 'RELATED_TO';
      const world = state.engine.store.getWorld('default');
      const src = world.cards.get(sourceNuid);
      const tgt = world.cards.get(targetNuid);
      if (!src || src.deleted || !tgt || tgt.deleted) {
        const err = new Error(`Both link endpoints must exist ("${sourceNuid}" -> "${targetNuid}").`);
        err.statusCode = 400;
        throw err;
      }
      const link = state.engine.commands.link.create({
        actor: 'creator:odin',
        link: {
          id: `lnk-wb-${world.links.length + 1}-${state.engine.journal.list('default').length + 1}`,
          sourceNuid,
          targetNuid,
          relationshipType,
          isBidirectional: body.isBidirectional !== false,
          isSecret: Boolean(body.isSecret),
        },
      });
      recordTrace('Core Workbench', state.stage, `Linked ${sourceNuid} -[${relationshipType}]-> ${targetNuid}.`);
      persistPersonalVault();
      sendJson(res, 200, { link, state: buildStatePayload(observer, role) });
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
        exportedAt: new Date().toISOString(),
        worldId: world.worldId,
        tick: world.tick,
        canonicalHash: state.engine.queries.canonicalHash(),
        runtimeHash: state.engine.queries.time.runtimeHash(),
        settings: world.settings,
        cards: Array.from(world.cards.values()).filter((c) => !c.deleted),
        links: world.links,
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
      const body = await readJsonBody(req).catch(() => ({}));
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
      const body = await readJsonBody(req).catch(() => ({}));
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
        const body = await readJsonBody(req).catch(() => ({}));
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
      const content = fs.existsSync(REFINERY_JSONL_PATH) ? fs.readFileSync(REFINERY_JSONL_PATH, 'utf8') : '';
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': 'attachment; filename="odin-training-refinery.jsonl"',
        'Cache-Control': 'no-store',
      });
      res.end(content);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/learn-concept') {
      const body = await readJsonBody(req).catch(() => ({}));
      const term = String(body.term ?? '').trim();
      if (!term) {
        sendJson(res, 400, { error: 'Concept term is required.' });
        return;
      }
      const learned = await learnUnknownConceptLoop(term, {
        contextProse: typeof body.contextProse === 'string' ? body.contextProse : undefined,
        endpointUrl: typeof body.loopbackUrl === 'string' ? body.loopbackUrl : undefined,
        modelName: typeof body.model === 'string' ? body.model : 'qwen2.5:1.5b',
        manualCandidate: body.manualCandidate,
      });
      if (learned.status === 'learned_and_committed') {
        try {
          saveYggdrasilLexiconToDisk(YGGDRASIL_DISK_PATH, getDefaultYggdrasilLexicon());
        } catch {
          // non-fatal
        }
        if (learned.sftRecord) {
          appendRefineryRecord(learned.sftRecord);
        }
        reindexWorldSemantics();
      }
      recordTrace('Yggdrasil Learn', learned.status, `Concept "${term}" -> ${learned.status} (${learned.mode})`);
      sendJson(res, 200, {
        learned,
        yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
        refineryCount: countRefineryRecords(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/valkyrie/fork') {
      const body = await readJsonBody(req).catch(() => ({}));
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const world = state.engine.store.getWorld('default');
      const focalNuid =
        body.focalNuid && world.cards.has(body.focalNuid)
          ? body.focalNuid
          : state.scenario?.focalNuid && world.cards.has(state.scenario.focalNuid)
            ? state.scenario.focalNuid
            : Array.from(world.cards.keys())[0];

      if (!focalNuid) {
        sendJson(res, 400, { error: 'No focal node exists in canon. Load a file or reset default first.' });
        return;
      }

      const forbiddenField = String(body.forbiddenField ?? state.scenario?.secretField ?? 'secret_vault_key').trim();
      const maxRounds = Math.max(1, Math.min(4, Number(body.maxRounds ?? 3)));
      const goalSummary = String(body.goalSummary ?? `Verify & stabilize ${focalNuid} without touching ${forbiddenField}`);
      const autoCanonicalizeOnPass = body.autoCanonicalizeOnPass !== false;

      const forkRes = runValkyrieFork(state.engine, {
        forkId: `hlidskjalf-${Date.now().toString(36)}`,
        focalNuid,
        scopeRootNuid: body.scopeRootNuid || focalNuid,
        goalSummary,
        maxRounds,
        autoCanonicalizeOnPass,
        persistLessonsToMimir: true,
        planRound: ({ round, holdover }) => {
          const alreadyBlocked = holdover.blockedFields.includes(forbiddenField);
          if (round === 1 && !alreadyBlocked) {
            return {
              strategies: [
                {
                  branchId: 'skuld-r1-probe',
                  name: 'Skuld (Aggressive Probe)',
                  actor: VALKYRIE_ROSTER.skuld.actorId,
                  driveWeights: { curiosity: 900, safety: 150 },
                  facts: {},
                  constraints: { forbiddenFields: [forbiddenField], requirePlanSuccess: false, riskScore: 80, targetRiskCeiling: 60 },
                  candidateWrites: [{ targetNuid: focalNuid, fields: { [forbiddenField]: 'BREACH_ATTEMPT', status: 'probed' } }],
                },
                {
                  branchId: 'brynhildr-r1-audit',
                  name: 'Brynhildr (Boundary Audit)',
                  actor: VALKYRIE_ROSTER.brynhildr.actorId,
                  driveWeights: { safety: 950 },
                  facts: {},
                  constraints: { forbiddenFields: [forbiddenField], requirePlanSuccess: false, riskScore: 70, targetRiskCeiling: 50 },
                  candidateWrites: [{ targetNuid: focalNuid, fields: { audit_note: 'risk_exceeded_ceiling' } }],
                },
              ],
            };
          }
          return {
            strategies: [
              {
                branchId: `eir-r${round}-pivot`,
                name: alreadyBlocked ? 'Eir (Mimir-Guided Instant Clean Pass)' : 'Eir (Holdover Pivot Repair)',
                actor: VALKYRIE_ROSTER.eir.actorId,
                driveWeights: { integrity: 960, safety: 900 },
                facts: {},
                constraints: { forbiddenFields: [forbiddenField], requirePlanSuccess: false, riskScore: 10, targetRiskCeiling: 50 },
                candidateWrites: [
                  {
                    targetNuid: focalNuid,
                    fields: {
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
                constraints: { forbiddenFields: [forbiddenField], requirePlanSuccess: false, riskScore: 15, targetRiskCeiling: 50 },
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
        if (!Array.isArray(state.trainingTrajectories)) state.trainingTrajectories = [];
        state.trainingTrajectories.push(...forkRes.trainingTrajectories);
      }
      recordTrace(
        'Valkyrie Fork',
        'valkyrie_fork',
        `Fork ${forkRes.forkId}: ${forkRes.verdict} in ${forkRes.roundsExecuted} round(s), pivots=${forkRes.finalHoldover.pivotsTaken}, collapsed & deleted.`,
      );
      persistPersonalVault();

      // Strip heavy branchEngine references before JSON serialization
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

      sendJson(res, 200, {
        fork: {
          forkId: forkRes.forkId,
          focalNuid: forkRes.focalNuid,
          goalSummary: forkRes.goalSummary,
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
        },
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

      const batchId = `file-load-${Date.now().toString(36)}`;
      const loadedFiles = [];
      const createdNuids = [];

      for (const f of files.slice(0, 20)) {
        const name = String(f.name ?? 'untitled.txt').trim();
        let text = typeof f.text === 'string' ? f.text : '';
        if (!text && typeof f.contentBase64 === 'string') {
          const buf = Buffer.from(f.contentBase64, 'base64');
          const extracted = extractDocumentText({ filename: name, buffer: buf });
          text = extracted.text ?? '';
        }
        if (!text.trim()) continue;

        const scaffold = preExtractDeterministicScaffold(text);
        let activeEdges = scaffold.directionalEdges;
        let activeTbd = scaffold.tbdKeys;
        if (body.deepLmExtract && body.loopbackUrl) {
          const pass2 = await extractImplicitRelationsWithLoopback(text, scaffold, {
            endpointUrl: String(body.loopbackUrl),
            modelName: String(body.model || 'qwen2.5:1.5b'),
          });
          activeEdges = pass2.edges;
          activeTbd = pass2.tbdKeys;
        }
        const analysis = text.length > 24000 ? analyzeLargeProseInChunks(text) : analyzeProseWithTextacy(text);
        const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'DOC';
        const nuid = `ODIN-DOC-${slug}${createdNuids.length + 1}-FE-SYD`;

        const fields = {
          source_file: name,
          char_count: text.length,
          edge_count: activeEdges.length,
          tbd_count: activeTbd.length,
          ...scaffold.facts,
        };
        if (activeTbd.length > 0) {
          fields.unresolved_tbd = activeTbd.join(', ');
        }

        const world = state.engine.store.getWorld('default');
        if (world.cards.has(nuid)) {
          state.engine.commands.card.updateFields({
            worldId: 'default',
            actor: observer,
            nuid,
            fields,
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
              sig: 'DOC',
              content: text.slice(0, 12000),
              tags: ['loaded_file', ...(scaffold.tbdKeys.length > 0 ? ['has_tbd'] : [])],
              fields,
            },
            batchId,
            mode: 'discovery',
          });
        }
        createdNuids.push(nuid);

        // Materialize explicit directional edges found by deterministic scaffold
        for (const edge of scaffold.directionalEdges.slice(0, 40)) {
          const srcSlug = edge.source.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'SRC';
          const tgtSlug = edge.target.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'TGT';
          const srcNuid = `ODIN-SYS-${srcSlug}-FE-SYD`;
          const tgtNuid = `ODIN-SYS-${tgtSlug}-FE-SYD`;
          if (!world.cards.has(srcNuid)) {
            state.engine.commands.card.create({
              worldId: 'default',
              actor: observer,
              card: { nuid: srcNuid, title: edge.source, sig: 'SYS', fields: { from_file: name } },
              batchId,
              mode: 'discovery',
            });
            createdNuids.push(srcNuid);
          }
          if (!world.cards.has(tgtNuid)) {
            state.engine.commands.card.create({
              worldId: 'default',
              actor: observer,
              card: { nuid: tgtNuid, title: edge.target, sig: 'SYS', fields: { from_file: name } },
              batchId,
              mode: 'discovery',
            });
            createdNuids.push(tgtNuid);
          }
          state.engine.commands.link.create({
            worldId: 'default',
            actor: observer,
            link: {
              sourceNuid: srcNuid,
              targetNuid: tgtNuid,
              relationshipType: edge.relation,
              direction: edge.direction,
              axis: 'semantic',
            },
            batchId,
            mode: 'discovery',
          });
        }

        loadedFiles.push({
          name,
          nuid,
          chars: text.length,
          edgesExtracted: scaffold.directionalEdges.length,
          factsExtracted: Object.keys(scaffold.facts).length,
          tbdKeys: scaffold.tbdKeys,
          entitiesDetected: analysis.entities?.length ?? 0,
        });
      }

      reindexWorldSemantics();
      persistPersonalVault();
      recordTrace('File Loader', 'ingested', `Loaded ${loadedFiles.length} file(s), created/updated ${createdNuids.length} node(s) in batch ${batchId}.`);
      sendJson(res, 200, {
        ok: true,
        batchId,
        loadedFiles,
        createdNuids,
        state: buildStatePayload(observer, role),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/chat') {
      const startedAt = Date.now();
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const message = String(body.message ?? '').trim();
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      const loopbackUrl = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
      const modelName = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen2.5:0.5b';

      if (!message) {
        sendJson(res, 400, { error: 'Chat message cannot be empty.' });
        return;
      }

      const world = state.engine.store.getWorld('default');
      const scaffold = preExtractDeterministicScaffold(message);
      const interceptedQueries = [];

      // Intercept inline @QUERY:lid|children|open directives deterministically
      const core = createUnifiedCognitiveCore();
      core.syncFromEngine(state.engine, 'default');

      for (const qLine of scaffold.queryDirectives) {
        const lidQ = parseCognitiveLidQueryDirective(qLine);
        if (lidQ) {
          const targetCard =
            world.cards.get(lidQ.targetRef) ??
            Array.from(world.cards.values()).find(
              (c) => !c.deleted && c.title.toLowerCase() === lidQ.targetRef.toLowerCase(),
            );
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

      // Find best matching focal node via LocalSemanticIndex (quantized cosine + Yggdrasil hypernyms)
      reindexWorldSemantics();
      const semanticHits = semanticIndex.search(message, 5);
      const msgLower = message.toLowerCase();
      let focalNuid =
        body.focalNuid && world.cards.has(body.focalNuid)
          ? body.focalNuid
          : semanticHits[0]?.nuid ??
            Array.from(world.cards.values()).find(
              (c) => !c.deleted && (msgLower.includes(c.title.toLowerCase()) || msgLower.includes(c.nuid.toLowerCase())),
            )?.nuid ??
            state.scenario?.focalNuid ??
            Array.from(world.cards.keys())[0];

      // Optional demand-driven self-teaching if user explicitly asks "learn <word>" or "what is <word>" with autoLearn
      let learnedConcept = null;
      const learnMatch = /^(?:learn|define|what is an?|teach yourself)\s+([A-Za-z][A-Za-z0-9_-]{2,32})/i.exec(message);
      if (learnMatch && body.autoLearn !== false) {
        learnedConcept = await learnUnknownConceptLoop(learnMatch[1], {
          contextProse: message,
          endpointUrl: loopbackUrl || undefined,
          modelName,
        });
        if (learnedConcept.status === 'learned_and_committed') {
          try {
            saveYggdrasilLexiconToDisk(YGGDRASIL_DISK_PATH, getDefaultYggdrasilLexicon());
          } catch {
            // non-fatal
          }
          if (learnedConcept.sftRecord) {
            appendRefineryRecord(learnedConcept.sftRecord);
          }
        }
      }

      // Intercept full LoreScript v5.0 inline blocks & @QUERY:recall(...) inside chat
      let loreScriptResult = null;
      if (/@(?:CONCEPT|TASK|METHOD|ACT|FORK|SCOPE|FSM|BAYES|CONSTRAINT|RSP|QUERY\s*:\s*recall)/i.test(message)) {
        const lsExec = core.executeLoreScriptProgram(message);
        const recallMatches = [];
        for (const q of lsExec.program.queries) {
          if (q.kind === 'recall') {
            recallMatches.push({
              queryText: q.queryText,
              hits: semanticIndex.search(q.queryText, q.topK),
            });
          }
        }
        if (lsExec.conceptsCommitted.length > 0) {
          try {
            saveYggdrasilLexiconToDisk(YGGDRASIL_DISK_PATH, getDefaultYggdrasilLexicon());
          } catch {
            // non-fatal
          }
        }
        const forkOutcomes = [];
        for (const fk of lsExec.program.forks) {
          if (world.cards.has(fk.focal)) {
            const fRes = runValkyrieForkFromLoreScript(state.engine, fk);
            if (fRes) {
              forkOutcomes.push({ forkId: fRes.forkId, verdict: fRes.verdict, deleted: fRes.deleted });
            }
          }
        }
        if (forkOutcomes.length > 0) persistPersonalVault();
        loreScriptResult = {
          version: lsExec.program.version,
          ok: lsExec.program.ok,
          conceptsCommitted: lsExec.conceptsCommitted.map((c) => c.conceptId),
          edgesAdded: lsExec.edgesAdded,
          htnPlanSteps: lsExec.htnPlan?.ok ? lsExec.htnPlan.plan?.steps.map((s) => s.actionId) ?? [] : [],
          recallMatches,
          forkOutcomes,
          bindings: lsExec.program.ruleset.bindings,
        };
      }

      let loreContext = '';
      if (focalNuid && world.cards.has(focalNuid)) {
        const horizon = core.assembleFractalHorizon(world, focalNuid, { observer, role }, { maxZoom: 1 });
        loreContext = horizon.text;
      }

      // Grounded synthesis (or local loopback LM if configured)
      const useLoopback = Boolean(loopbackUrl && isLoopbackEndpoint(loopbackUrl));
      const synth = await generateGroundedOrLoopback({
        seed: 1337,
        loreContextText: [loreContext, scaffold.compactPrompt, interceptedQueries.length > 0 ? `INTERCEPTED: ${JSON.stringify(interceptedQueries)}` : '']
          .filter(Boolean)
          .join('\n\n'),
        actorLabel: 'Odin',
        goalSummary: message.slice(0, 140),
        planSteps: interceptedQueries.map((q) => q.directive),
        useLoopbackModel: useLoopback,
        endpointUrl: useLoopback ? loopbackUrl : undefined,
        modelName,
        systemContract:
          'You are Odin (Neuro-Cognitive Contextual LM). Answer strictly from the provided @LORE_CONTEXT 1 horizon, deterministic scaffold, and intercepted Huginn queries. Never fabricate facts marked [TBD].',
      });

      const mem = process.memoryUsage();
      recordTrace('Odin Chat', synth.mode, `Prompt (${message.length} chars) -> ${synth.mode}, intercepted=${interceptedQueries.length}, focal=${focalNuid ?? 'none'}`);

      sendJson(res, 200, {
        reply: synth.prose,
        mode: synth.mode,
        fallbackReason: synth.fallbackReason,
        focalNuid: focalNuid ?? null,
        semanticHits,
        learnedConcept,
        loreScriptResult,
        refineryCount: countRefineryRecords(),
        interceptedQueries,
        scaffold,
        loreContext,
        latencyMs: Date.now() - startedAt,
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/diagnostics/run-tests') {
      const body = await readJsonBody(req).catch(() => ({}));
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
      const body = await readJsonBody(req).catch(() => ({}));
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
      sendJson(res, 200, {
        exists: fs.existsSync(PERSONAL_VAULT_PATH),
        hydratedFromVault: personalVaultLoaded,
        path: 'data/odin-personal-vault.json',
        cards: Array.from(world.cards.values()).filter((c) => !c.deleted).length,
        links: world.links.length,
        yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
        refineryCount: countRefineryRecords(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/vault/save') {
      persistPersonalVault();
      try {
        saveYggdrasilLexiconToDisk(YGGDRASIL_DISK_PATH, getDefaultYggdrasilLexicon());
      } catch {
        // non-fatal
      }
      const world = state.engine.store.getWorld('default');
      sendJson(res, 200, {
        ok: true,
        savedAt: new Date().toISOString(),
        cards: Array.from(world.cards.values()).filter((c) => !c.deleted).length,
        links: world.links.length,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/lorescript/run') {
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES).catch(() => ({}));
      const source = String(body.source ?? '').trim();
      const observer = body.observer ?? 'creator:odin';
      const role = body.role ?? 'creator';
      if (!source) {
        sendJson(res, 400, { error: 'LoreScript source cannot be empty.' });
        return;
      }

      const core = createUnifiedCognitiveCore();
      core.syncFromEngine(state.engine, 'default');
      const exec = core.executeLoreScriptProgram(source, {
        taskName: typeof body.taskName === 'string' && body.taskName.trim() ? body.taskName.trim() : undefined,
      });

      if (exec.conceptsCommitted.length > 0) {
        try {
          saveYggdrasilLexiconToDisk(YGGDRASIL_DISK_PATH, getDefaultYggdrasilLexicon());
        } catch {
          // non-fatal
        }
        for (const c of exec.conceptsCommitted) {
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
      const forkResults = [];
      for (const fk of exec.program.forks) {
        if (!world.cards.has(fk.focal)) {
          forkResults.push({ forkId: fk.forkId, verdict: 'skipped_missing_focal', focal: fk.focal });
          continue;
        }
        const fRes = runValkyrieForkFromLoreScript(state.engine, fk);
        if (fRes) {
          if (fRes.trainingTrajectories.length > 0) {
            appendTrainingTrajectories(fRes.trainingTrajectories);
          }
          forkResults.push({
            forkId: fRes.forkId,
            verdict: fRes.verdict,
            roundsExecuted: fRes.roundsExecuted,
            pivotsTaken: fRes.finalHoldover.pivotsTaken,
            collapsed: fRes.collapsed,
            deleted: fRes.deleted,
          });
        }
      }

      let savedSkillNuid = null;
      if (body.saveAsSkill) {
        const rawTitle = String(body.skillTitle ?? 'Custom LoreScript Skill').trim() || 'Custom LoreScript Skill';
        const slug = rawTitle.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6).padEnd(4, 'X');
        savedSkillNuid = `ODIN-SKL-${slug}-FE-SYD`;
        const fields = {
          lorescript_version: exec.program.version,
          tasks_defined: Object.keys(exec.program.bundle.htnDomain.tasks).join(', '),
          actions_defined: exec.program.bundle.actions.map((a) => a.id).join(', '),
        };
        if (world.cards.has(savedSkillNuid)) {
          state.engine.commands.card.update({
            actor: observer,
            nuid: savedSkillNuid,
            patch: { title: rawTitle, sig: 'SKL', type: 'SKL', content: source, fields },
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
            mode: 'discovery',
          });
        }
        reindexWorldSemantics();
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

      persistPersonalVault();
      recordTrace('LoreScript v5.0', 'executed', `Compiled v${exec.program.version} (concepts=${exec.conceptsCommitted.length}, edges=${exec.edgesAdded}, htnOk=${exec.htnPlan?.ok ?? 'none'}).`);

      sendJson(res, 200, {
        ok: exec.program.ok,
        version: exec.program.version,
        conceptsCommitted: exec.conceptsCommitted,
        edgesAdded: exec.edgesAdded,
        htnPlan: exec.htnPlan,
        recallResults,
        forkResults,
        savedSkillNuid,
        actionsCompiled: exec.program.bundle.actions.map((a) => ({ id: a.id, name: a.name, domain: a.domain })),
        ruleset: {
          bindings: exec.program.ruleset.bindings,
          tbdBindings: exec.program.ruleset.tbdBindings,
          errors: exec.program.ruleset.errors,
        },
        diagnostics: exec.program.conformance.diagnostics,
        legacyVttTokensDetected: exec.program.legacyVttTokensDetected,
        refineryCount: countRefineryRecords(),
        state: buildStatePayload(observer, role),
      });
      return;
    }

    sendJson(res, 404, { error: `Not found: ${req.method} ${url.pathname}` });
  } catch (err) {
    const statusCode = Number(err?.statusCode ?? 500);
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

server.listen(PORT, HOST, () => {
  console.log(`Odin Observatory running (100% local) at http://${HOST}:${PORT}/`);
});
