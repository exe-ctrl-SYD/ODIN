// @target: /apps/observatory/server.mjs [new file] | @lang: javascript | @theory: Automata Theory & Operating Systems
// @intent: Serve the 100% local Odin Neural-Symbolic Brain Visualizer strictly on 127.0.0.1:3100 backed by @workspace/core, @workspace/linguistics, and @workspace/swarm.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createEngine,
  createInMemoryStore,
} from '../../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  computeCompressionMetrics,
  generateGroundedOrLoopback,
  synthesizeGroundedResponse,
} from '../../packages/linguistics/dist/index.js';
import {
  cherryPickBranchToCanon,
  runSpeculativeSwarm,
} from '../../packages/swarm/dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = 3100;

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
  };
}

let state = createSessionState('ops');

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

  // Link focal node to ingested entities for Huginn 1-hop context visibility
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
}

// Pre-ingest default ops scenario once so initial screen is rich and alive
runIngestion(state.rawText);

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
    stage: state.stage,
    tick: world.tick,
    canonicalHash: state.engine.queries.canonicalHash(),
    runtimeHash: state.engine.queries.time.runtimeHash(),
    journalValid: replay.verification.valid,
    journalCount: replay.verification.count,
    journalTail: state.engine.journal.list('default').slice(-8).map((ev) => ({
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
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512 * 1024) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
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

  if (req.method === 'GET' && url.pathname === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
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
      state = createSessionState(body.scenarioId ?? 'ops');
      runIngestion(state.rawText);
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
      if (result.winner) {
        state.lastSynthesis = {
          mode: 'offline-tracery',
          prose: result.winner.synthesisProse,
          branchId: result.winner.branchId,
        };
      }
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
      sendJson(res, 200, buildStatePayload(observer, role));
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Odin Observatory running (100% local) at http://${HOST}:${PORT}/`);
});
