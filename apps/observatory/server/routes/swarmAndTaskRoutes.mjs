// @target: /apps/observatory/server/routes/swarmAndTaskRoutes.mjs | @lang: javascript
// @intent: HTTP routes for Valkyrie swarm/fork/cherry-pick, concept proposals, autonomous task queues, and loopback propose-verify.

import {
  SquadTacticsBoard,
  VALKYRIE_FORK_GOAL,
  buildScopeLessonsPromptContext,
  coordinateValkyrieSquadAgent,
  createPantheonOrganFireCounts,
  getDefaultYggdrasilLexicon,
  recordValkyrieForkOutcomes,
  resolvePantheonOrganToggles,
  resolveValkyrieActionIdForBranch,
} from '../../../../packages/core/dist/index.js';
import {
  RECOMMENDED_LOCAL_MODELS,
  isLoopbackEndpoint,
  proposeAndVerifyWithLoopback,
  synthesizeGroundedResponse,
} from '../../../../packages/linguistics/dist/index.js';
import {
  VALKYRIE_ROSTER,
  cherryPickBranchToCanon,
  distillSwarmWaveLessonsToCore,
  exportSwarmTrainingTrajectories,
  getValkyrieScopeLessons,
  runSpeculativeSwarm,
  runValkyrieFork,
} from '../../../../packages/swarm/dist/index.js';
import { getAutonomySettings } from '../../sourceBoxes.mjs';
import { listTaskCards } from '../../taskRunner.mjs';
import {
  getTaskWorkerSnapshot,
  syncBackgroundTaskWorker,
} from '../taskWorker.mjs';
import {
  applyConceptProposals,
  dismissConceptProposals,
  listConceptProposals,
} from '../../valkyrieConcepts.mjs';
import {
  buildOfflineGroundedReply,
  collectChatOdinTelemetry,
} from '../chatGrounding.mjs';
import {
  ROOT_ANCHOR_NUID,
  YGGDRASIL_MAX_BODY_BYTES,
  readJsonBody,
  rejectNonCreatorRole,
  sendJson,
} from '../httpUtils.mjs';
import {
  buildServerLearningContext,
  buildTaskOps,
} from '../nornAndHeartbeat.mjs';
import {
  appendRefineryRecord,
  appendTrainingTrajectories,
  countRefineryRecords,
  recordTrace,
  rt,
  semanticIndex,
} from '../runtimeState.mjs';
import { buildStatePayload } from '../statePayloads.mjs';
import {
  buildConceptCtx,
  cardSourceDocsList,
  ensureBeliefLedger,
  getFocalNuid,
  getSessionCore,
  getWorldActionRegistry,
  parseListInput,
  persistPersonalVault,
  reindexWorldSemantics,
  runConceptPassSafe,
  syncWorldAndPersist,
} from '../vaultSession.mjs';

export async function handleSwarmAndTaskRoutes(req, res, url) {
if (req.method === 'POST' && url.pathname === '/api/swarm') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/swarm')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const world = rt.state.engine.store.getWorld('default');
    const focalNuid =
      body.focalNuid && world.cards.has(body.focalNuid)
        ? body.focalNuid
        : getFocalNuid(world);
    const focalCard = world.cards.get(focalNuid);
    if (!focalCard || focalCard.deleted) {
      sendJson(res, 400, { error: `Focal card "${focalNuid}" does not exist.` });
      return true;
    }

    rt.state.focalNuid = focalNuid;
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
    const squadBoard = rt.state.squadBoard ?? (rt.state.squadBoard = new SquadTacticsBoard());
    const priorScopeLessons = getValkyrieScopeLessons(rt.state.engine, focalNuid, 'default');
    const priorLessonFacts = buildScopeLessonsPromptContext(priorScopeLessons);
    const squadClaims = strategies.map((strat, idx) =>
      coordinateValkyrieSquadAgent({
        squadBoard,
        squadId,
        agentId: strat.actor,
        targetName: focalCard.title,
        candidateGoals,
        sharedFacts: {
          ...priorLessonFacts,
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

    const result = runSpeculativeSwarm(rt.state.engine, {
      focalNuid,
      strategies,
      seed: Number(body.seed ?? 42),
    });
    rt.state.lastSwarm = result;
    rt.state.stage = 'swarmed';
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
    distillSwarmWaveLessonsToCore(rt.state.engine, result, {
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
    rt.state.lastSquadCoordination = squadCoordination;

    if (result.winner) {
      rt.state.lastSynthesis = {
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
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cherry-pick') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/cherry-pick')) return true;
    if (!rt.state.lastSwarm) {
      sendJson(res, 400, { error: 'Run a speculative swarm or Valkyrie fork first.' });
      return true;
    }
    const targetBranch =
      rt.state.lastSwarm.branches.find((b) => b.branchId === body.branchId) ?? rt.state.lastSwarm.winner;
    if (!targetBranch) {
      sendJson(res, 400, { error: 'No winning branch available.' });
      return true;
    }
    const resPick = cherryPickBranchToCanon(rt.state.engine, targetBranch, {
      actor: 'creator:odin',
      adaptCoreParameters: body.adaptParameters !== false,
    });
    rt.state.lastCherryPick = resPick;
    rt.state.mergedBatches.push(resPick.batchId);
    rt.state.stage = 'merged';

    const worldBeforePickSync = rt.state.engine.store.getWorld('default');
    const pickFocalNuid = rt.state.lastSwarm.focalNuid || getFocalNuid(worldBeforePickSync);
    const pickRegistry = getWorldActionRegistry(worldBeforePickSync);
    const pickSquadId = rt.state.lastSquadCoordination?.squadId ?? `valkyrie-swarm:${pickFocalNuid}`;
    const pickClaimedGoalId =
      rt.state.lastSquadCoordination?.claims?.find((c) => c.agentId === targetBranch.actor)?.claimedGoalId ??
      VALKYRIE_FORK_GOAL.id;
    const pickOutcomeReport = recordValkyrieForkOutcomes({
      registry: pickRegistry,
      squadBoard: rt.state.squadBoard,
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

    const world = rt.state.engine.store.getWorld('default');
    const focalNuid = getFocalNuid(world);
    const ctx = world.cards.has(focalNuid)
      ? rt.state.engine.queries.context.loreContext({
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
    rt.state.lastSynthesis = {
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
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/concepts/staged') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/concepts/staged')) return true;
    sendJson(res, 200, listConceptProposals(rt.state));
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/concepts/scan') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/concepts/scan')) return true;
    const scanRes = runConceptPassSafe({ force: true, observer: body.observer ?? 'creator:odin', role: body.role ?? 'creator' });
    sendJson(res, 200, { ...scanRes, ...listConceptProposals(rt.state) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/concepts/apply') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/concepts/apply')) return true;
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
    sendJson(res, 200, { ...applyRes, ...listConceptProposals(rt.state) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/concepts/dismiss') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/concepts/dismiss')) return true;
    const dismissed = dismissConceptProposals(rt.state, typeof body.target === 'string' ? body.target : null);
    sendJson(res, 200, { dismissed, ...listConceptProposals(rt.state) });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/tasks') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/tasks')) return true;
    const world = rt.state.engine.store.getWorld('default');
    sendJson(res, 200, {
      ok: true,
      autoRunTasks: getAutonomySettings(world).autoRunTasks,
      taskWorker: getTaskWorkerSnapshot(),
      tasks: listTaskCards(world),
      stagedCrossBoxBridges: rt.state.stagedCrossBoxBridges ?? [],
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/tasks') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/tasks')) return true;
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
    if (created.ok) syncBackgroundTaskWorker();
    sendJson(res, created.ok ? 200 : 400, {
      ...created,
      taskWorker: getTaskWorkerSnapshot(),
      tasks: listTaskCards(rt.state.engine.store.getWorld('default')),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

const taskActionMatch = /^\/api\/tasks\/([^/]+)\/(step|pause|resume|cancel|approve|dismiss)$/.exec(url.pathname);

if (req.method === 'POST' && taskActionMatch) {
    const body = await readJsonBody(req);
    const taskRef = decodeURIComponent(taskActionMatch[1]);
    const action = taskActionMatch[2];
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), `/api/tasks/${action}`)) return true;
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
    else {
      actionRes = ops.control(taskRef, action);
      if (action === 'resume' && actionRes.ok) syncBackgroundTaskWorker();
    }
    sendJson(res, actionRes.ok ? 200 : 404, {
      ...actionRes,
      taskWorker: getTaskWorkerSnapshot(),
      tasks: listTaskCards(rt.state.engine.store.getWorld('default')),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/valkyrie/fork') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/valkyrie/fork')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const world = rt.state.engine.store.getWorld('default');
    const focalNuid =
      body.focalNuid && world.cards.has(body.focalNuid)
        ? body.focalNuid
        : getFocalNuid(world);
    const focalCard = world.cards.get(focalNuid);

    if (!focalCard || focalCard.deleted) {
      sendJson(res, 400, { error: 'No focal card exists in vault. Create or load a card first.' });
      return true;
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
    const squadBoard = rt.state.squadBoard ?? (rt.state.squadBoard = new SquadTacticsBoard());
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

    const forkRes = runValkyrieFork(rt.state.engine, {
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
    rt.state.lastFork = forkPayload;
    rt.state.lastSquadCoordination = forkPayload.squadCoordination;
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
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/lm/propose-verify') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    const message = String(body.message ?? body.prompt ?? '').trim();
    if (!message) {
      sendJson(res, 400, { error: 'message (or prompt) is required.' });
      return true;
    }
    const observer = String(body.observer ?? 'creator:odin');
    const role = String(body.role ?? 'creator');
    const actingForCreator = role === 'creator';
    const loopbackUrl = typeof body.loopbackUrl === 'string' ? body.loopbackUrl.trim() : '';
    if (loopbackUrl && !isLoopbackEndpoint(loopbackUrl)) {
      sendJson(res, 403, {
        error: 'Blocked non-loopback endpoint URL (Odin air-gap policy permits 127.0.0.1/localhost/::1 only).',
      });
      return true;
    }
    const modelName = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'gemma3:4b';
    const apiFormat = body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama';
    const world = rt.state.engine.store.getWorld('default');
    const core = getSessionCore();
    const lexicon = getDefaultYggdrasilLexicon();
    const ledger = ensureBeliefLedger();

    reindexWorldSemantics();
    const semanticHits = semanticIndex.search(message, 8);
    const visibleCards = rt.state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator });
    const visibleMap = new Map(visibleCards.map((c) => [c.nuid, c]));
    const focalNuid =
      body.focalNuid && visibleMap.has(body.focalNuid)
        ? body.focalNuid
        : semanticHits.find((h) => visibleMap.has(h.nuid))?.nuid ??
        visibleCards.find((c) => c.nuid !== ROOT_ANCHOR_NUID)?.nuid ??
        getFocalNuid(world);

    const horizon =
      focalNuid && visibleMap.has(focalNuid)
        ? core.assembleFractalHorizon(
            world,
            focalNuid,
            { observer, role, actingForCreator },
            {
              maxZoom: 1,
              queryText: String(message ?? '').trim(),
              organToggles: resolvePantheonOrganToggles(process.env),
            },
          )
        : null;
    if (horizon?.forsetiApplied && rt.state) {
      rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
      rt.state.organFireCounts.forseti += 1;
    }
    const loreContext = horizon ? horizon.text : '';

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
      trainingTrajectoryCount: rt.state.trainingTrajectories.length,
      refineryCount: countRefineryRecords(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

  return false;
}
