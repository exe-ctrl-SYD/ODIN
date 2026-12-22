// @target: /apps/observatory/taskRunner.mjs [new file] | @lang: javascript | @theory: HTN Task Execution & Confidence-Gated Knowledge Synthesis
// @intent: Persistent Card-Native Task Engine (PRJ Task Cards, Norn HTN planning, bounded background slice execution, scoped passive LM backboard with Sigrun grounding, 3-band confidence gate, and cross-box bridge discovery).

import {
  BdiAgentRuntime,
  TASK_DEFAULT_MAX_QUIET_PASSES,
  TASK_MAX_REPAIR_DEPTH,
  buildCanonicalTaskFields,
  buildTaskHtnPlan,
  classifyTaskMode,
  compareCodeUnit,
  createDualControlState,
  detectTaskScopeSignals,
  evaluateBehavioralControlStep,
  filterCardForObserver,
  isCanonSealedCard,
  isCardHeimdallBoundaryRestricted,
  isTaskCardRecord,
  normalizeTaskCardView,
  planTaskLeafRepair,
  renderTaskLoreScriptBlock,
} from '../../packages/core/dist/index.js';
import { analyzeProseWithTextacy } from '../../packages/linguistics/dist/index.js';
import {
  auditCardSubgraph,
  clusterCardThreads,
  discoverCrossBoxBridges,
  inferPartialOrdering,
  runHypothesisTournament,
} from '../../packages/swarm/dist/index.js';
import {
  getAutonomySettings,
  listSourceBoxes,
  normalizeSourceMatchKey,
  resolveScopedSourcesFromText,
} from './sourceBoxes.mjs';

export { buildTaskHtnPlan, classifyTaskMode };

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function formatDeterministicTaskStamp(world, stepCount = 0) {
  const nextTick = Math.max(0, Math.trunc(world?.tick ?? 0)) + 1;
  const step = Math.max(0, Math.trunc(Number(stepCount) || 0));
  return `tick:${String(nextTick).padStart(8, '0')}:step:${String(step).padStart(6, '0')}`;
}

export function isPassiveLmDisabled(ctx, autonomy) {
  if (process.env.ODIN_PURE_MODE === '1' || process.env.ODIN_DISABLE_LM === '1') return true;
  if (ctx?.disablePassiveLm === true || ctx?.pureOdin === true || ctx?.useLoopbackLm === false) return true;
  if (!autonomy?.passiveLmEnabled) return true;
  if (!ctx?.loopback?.endpointUrl) return true;
  return false;
}

export function isTaskCard(card) {
  return isTaskCardRecord(card);
}

export function serializeTaskCardView(card) {
  return normalizeTaskCardView(card);
}

export function listTaskCards(world) {
  const out = [];
  for (const c of world.cards.values()) {
    if (isTaskCard(c)) out.push(serializeTaskCardView(c));
  }
  return out.sort((a, b) => compareCodeUnit(b.updatedAt || '', a.updatedAt || ''));
}

export function findTaskCard(world, ref = null) {
  const tasks = [];
  for (const c of world.cards.values()) {
    if (isTaskCard(c)) tasks.push(c);
  }
  if (tasks.length === 0) return null;
  if (!ref) {
    const active = tasks.find((t) => {
      const st = normalizeTaskCardView(t).status;
      return st === 'running' || st === 'needs_input' || st === 'planned';
    });
    if (active) return active;
    return tasks.sort((a, b) =>
      compareCodeUnit(normalizeTaskCardView(b).updatedAt || '', normalizeTaskCardView(a).updatedAt || ''),
    )[0];
  }
  const clean = String(ref).trim().toLowerCase();
  return (
    tasks.find((t) => t.nuid.toLowerCase() === clean) ??
    tasks.find((t) => {
      const v = normalizeTaskCardView(t);
      return t.title.toLowerCase().includes(clean) || v.goal.toLowerCase().includes(clean);
    }) ??
    null
  );
}

function renderTaskLoreScript(view) {
  return renderTaskLoreScriptBlock(view);
}

export function createTaskCard(
  goalText,
  ctx,
  { scopeBoxes: explicitBoxes = null, scopeDocs: explicitDocs = null, mode = null, commitPolicy = null } = {},
) {
  const {
    state,
    world,
    observer = 'creator:odin',
    rootAnchorNuid,
    allocateNextNuid,
    makeUniqueLinkId,
    hasDuplicateLink,
    syncWorldAndPersist,
    recordTrace,
  } = ctx;

  const cleanGoal = String(goalText ?? '').trim();
  if (!cleanGoal) {
    return { ok: false, error: 'Task goal text is required.' };
  }

  const matched = resolveScopedSourcesFromText(world, cleanGoal);
  const rawScopeBoxes = Array.isArray(explicitBoxes) ? explicitBoxes.filter((id) => world.cards.has(id)) : matched.boxNuids;
  const scopeDocs = Array.isArray(explicitDocs) ? explicitDocs : matched.sourceDocs;
  const taskMode = classifyTaskMode(cleanGoal, mode, rawScopeBoxes.length > 0 || scopeDocs.length > 0);
  const resolvedCommitPolicy =
    commitPolicy === 'stage' || commitPolicy === 'stage-only'
      ? 'stage'
      : commitPolicy === 'commit' || commitPolicy === 'auto-high-confidence'
        ? 'commit'
        : ctx.defaultCommitPolicy === 'stage-only'
          ? 'stage'
          : 'commit';
  const preScope = gatherTaskScope(
    state.engine,
    world,
    { scopeBoxes: rawScopeBoxes, scopeDocs },
    {
      observer,
      role: ctx.role ?? 'creator',
      isSystemProtectedCard: ctx.isSystemProtectedCard ?? (() => false),
      isLexicalConceptCard: ctx.isLexicalConceptCard ?? (() => false),
    },
  );
  // Fail-closed: never persist sealed/restricted container NUIDs onto the task card.
  const scopeBoxes = rawScopeBoxes.filter((id) => !isCardHeimdallBoundaryRestricted(world, world.cards.get(id)));
  const scopeSignals = detectTaskScopeSignals(
    preScope.scopedCards,
    preScope.scopedLinks,
    preScope.heimdallBlockedCount,
    [],
  );
  const steps = buildTaskHtnPlan(cleanGoal, scopeSignals.hasScopeCards, taskMode, {
    hasGoal: Boolean(cleanGoal),
    hasScopeCards: scopeSignals.hasScopeCards,
    hasTbdGaps: scopeSignals.hasTbdGaps,
    hasConflicts: scopeSignals.hasConflicts,
    heimdallBlocked: scopeSignals.heimdallBlocked,
  });
  const nuid = allocateNextNuid(world, 'ODIN', 'PRJ', `task ${cleanGoal.slice(0, 28)}`, 'SYD');
  const batchId = `task-create-${Math.max(0, Math.trunc(world.tick ?? 0)) + 1}-${nuid}`;
  const title = `Task: ${cleanGoal.slice(0, 44)}${cleanGoal.length > 44 ? '...' : ''}`;
  const nowIso = formatDeterministicTaskStamp(world, 0);

  const initialView = {
    nuid,
    goal: cleanGoal,
    mode: taskMode,
    commitPolicy: resolvedCommitPolicy,
    status: 'running',
    scopeBoxes,
    scopeDocs,
    steps,
    stepIndex: 0,
    findingsSummary: '',
    findings: [],
    openGaps: [],
    blockReason: '',
  };

  state.engine.commands.card.create({
    actor: observer,
    batchId,
    mode: 'discovery',
    card: {
      nuid,
      title,
      sig: 'PRJ',
      type: 'PRJ',
      parentPlaceNuid: rootAnchorNuid,
      tags: ['odin-task', 'htn-planned', `task-mode-${taskMode}`],
      content: renderTaskLoreScript(initialView),
      fields: buildCanonicalTaskFields({
        taskId: nuid,
        goal: cleanGoal,
        mode: taskMode,
        status: 'running',
        commitPolicy: resolvedCommitPolicy,
        steps,
        stepIndex: 0,
        slicesRun: 0,
        quietPasses: 0,
        lmCalls: 0,
        scopeBoxes,
        scopeDocs,
        frontier: [],
        artifacts: [],
        findings: [],
        findingsSummary: '',
        openGaps: [],
        stagedLowConf: [],
        blockReason: '',
        lastBatchId: batchId,
        updatedAt: nowIso,
        repairDepth: 0,
        intentionId: null,
      }),
    },
  });

  if (rootAnchorNuid && world.cards.has(rootAnchorNuid) && !hasDuplicateLink(world, rootAnchorNuid, nuid, 'contains', 'forward', 'compositional')) {
    state.engine.commands.link.create({
      actor: observer,
      batchId,
      mode: 'discovery',
      link: {
        id: makeUniqueLinkId('lnk-task-root'),
        sourceNuid: rootAnchorNuid,
        targetNuid: nuid,
        relationshipType: 'contains',
        direction: 'forward',
        axis: 'compositional',
        isBidirectional: false,
      },
    });
  }
  for (const boxNuid of scopeBoxes) {
    const boxCard = world.cards.get(boxNuid);
    if (isCardHeimdallBoundaryRestricted(world, boxCard)) continue;
    if (!hasDuplicateLink(world, nuid, boxNuid, 'about', 'forward', 'associative')) {
      state.engine.commands.link.create({
        actor: observer,
        batchId,
        mode: 'discovery',
        link: {
          id: makeUniqueLinkId('lnk-task-scope'),
          sourceNuid: nuid,
          targetNuid: boxNuid,
          relationshipType: 'about',
          direction: 'forward',
          axis: 'associative',
          isBidirectional: false,
        },
      });
    }
  }

  state.mergedBatches.push(batchId);
  syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
  recordTrace('Norn Task', 'planned', `Created task card ${nuid} (${steps.length} HTN steps) for "${cleanGoal}".`);

  return {
    ok: true,
    batchId,
    task: serializeTaskCardView(world.cards.get(nuid)),
  };
}

function scrubRestrictedFieldsFromCard(card) {
  if (!card?.fieldMeta) return card;
  const rawFields = card.fields ?? {};
  let stripped = false;
  const cleanFields = {};
  for (const key of Object.keys(rawFields)) {
    const vis = card.fieldMeta[key]?.visibility;
    if (vis === 'hidden' || vis === 'author-only') {
      stripped = true;
      continue;
    }
    cleanFields[key] = rawFields[key];
  }
  return stripped ? { ...card, fields: cleanFields } : card;
}

/** Resolves all visible, non-restricted cards & links belonging to a Task Card's Source Box / source_doc scope. */
export function gatherTaskScope(engine, world, taskView, { observer = 'creator:odin', role = 'creator', isSystemProtectedCard, isLexicalConceptCard }) {
  const scopeBoxes = new Set(taskView.scopeBoxes ?? []);
  const scopeDocNorms = new Set((taskView.scopeDocs ?? []).map(normalizeSourceMatchKey).filter(Boolean));
  const hasExplicitScope = scopeBoxes.size > 0 || scopeDocNorms.size > 0;

  // Expand children of scoped boxes via parentPlaceNuid or part_of/contains (excluding restricted nodes).
  const boxMembers = new Set(scopeBoxes);
  if (scopeBoxes.size > 0) {
    for (const raw of world.cards.values()) {
      if (!raw || raw.deleted || isTaskCard(raw)) continue;
      if (raw.parentPlaceNuid && scopeBoxes.has(raw.parentPlaceNuid)) {
        boxMembers.add(raw.nuid);
      }
    }
    for (const l of world.links) {
      const rel = l.relationshipType.trim().toLowerCase();
      if ((rel === 'part_of' && boxMembers.has(l.targetNuid)) || (rel === 'contains' && boxMembers.has(l.sourceNuid))) {
        const child = rel === 'part_of' ? l.sourceNuid : l.targetNuid;
        if (world.cards.has(child)) boxMembers.add(child);
      }
    }
  }

  let heimdallBlockedCount = 0;
  const scopedCards = [];
  for (const raw of world.cards.values()) {
    if (!raw || raw.deleted || isTaskCard(raw)) continue;
    if (isSystemProtectedCard(raw) || isLexicalConceptCard(raw)) continue;

    const docNorm = normalizeSourceMatchKey(raw.fields?.source_doc ?? '');
    const inScope =
      !hasExplicitScope ||
      boxMembers.has(raw.nuid) ||
      Boolean(docNorm && scopeDocNorms.has(docNorm));
    if (!inScope) continue;

    if (isCardHeimdallBoundaryRestricted(world, raw)) {
      heimdallBlockedCount += 1;
      continue;
    }
    const filtered = filterCardForObserver(world, raw, { observer, role });
    if (!filtered) {
      heimdallBlockedCount += 1;
      continue;
    }
    scopedCards.push(scrubRestrictedFieldsFromCard(filtered));
  }

  const scopedIds = new Set(scopedCards.map((c) => c.nuid));
  const isAuthor = role === 'creator' || String(observer).startsWith('creator:');
  const scopedLinks = world.links.filter(
    (l) => (!l.isSecret || isAuthor) && scopedIds.has(l.sourceNuid) && scopedIds.has(l.targetNuid),
  );

  return {
    scopedCards,
    scopedLinks,
    scopedIds,
    hasExplicitScope,
    heimdallBlockedCount,
    heimdallBlocked: scopedCards.length === 0 && heimdallBlockedCount > 0,
  };
}

function extractJsonArrayFromText(raw) {
  const s = String(raw ?? '').trim();
  const a = s.indexOf('[');
  const b = s.lastIndexOf(']');
  if (a >= 0 && b > a) {
    try {
      const parsed = JSON.parse(s.slice(a, b + 1));
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fallback below */ }
  }
  const o1 = s.indexOf('{');
  const o2 = s.lastIndexOf('}');
  if (o1 >= 0 && o2 > o1) {
    try {
      const obj = JSON.parse(s.slice(o1, o2 + 1));
      if (Array.isArray(obj?.claims)) return obj.claims;
      if (Array.isArray(obj?.relations)) return obj.relations;
    } catch { /* ignore */ }
  }
  return [];
}

const TASK_GROUNDING_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'not', 'are', 'was', 'were',
  'have', 'has', 'had', 'into', 'onto', 'upon', 'its', 'their', 'they', 'been',
]);

function escapeRegExpTaskToken(text) {
  return String(text ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenAppearsInText(term, textLower) {
  const parts = String(term ?? '')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter((p) => p.length >= 3 && !TASK_GROUNDING_STOPWORDS.has(p));
  if (parts.length === 0) return false;
  let hits = 0;
  for (const p of parts) {
    const wordRe = new RegExp(`(?<![a-z0-9])${escapeRegExpTaskToken(p)}(?![a-z0-9])`, 'i');
    if (wordRe.test(textLower)) hits += 1;
  }
  if (parts.length === 1) return hits === 1;
  return hits === parts.length || hits / parts.length >= 0.75;
}

/**
 * Runs 1 passive-priority LM call on a dense card to extract structured claims,
 * then strictly audits every triple with Sigrun so hallucinated entities are discarded.
 */
async function extractGroundedClaimsWithPassiveLm(card, goalText, ctx, lmUsedSoFar, autonomy) {
  if (isPassiveLmDisabled(ctx, autonomy)) {
    return { usedCall: false, accepted: [], rejectedCount: 0 };
  }
  const { loopback, isChatInFlight, callRawLoopbackLm, isLoopbackEndpoint } = ctx;
  if (
    lmUsedSoFar >= autonomy.passiveLmCapPerTask ||
    !isLoopbackEndpoint(loopback.endpointUrl) ||
    isChatInFlight?.()
  ) {
    return { usedCall: false, accepted: [], rejectedCount: 0 };
  }

  const snippet = `${card.title}: ${String(card.content ?? '').slice(0, 900)}`.trim();
  if (snippet.length < 40) return { usedCall: false, accepted: [], rejectedCount: 0 };

  const res = await callRawLoopbackLm({
    endpointUrl: loopback.endpointUrl,
    apiFormat: loopback.apiFormat,
    modelName: loopback.modelName,
    timeoutMs: 18_000,
    lockSource: 'task-backboard',
    lockLabel: `extract:${card.title.slice(0, 24)}`,
    lockPriority: 'passive',
    statelessWipe: true,
    numCtx: 2048,
    temperature: 0.15,
    keepAlive: '2m',
    systemPrompt:
      'You are Odin\'s grounded extraction transducer. Return ONLY a JSON array of {"subject":string,"relation":string,"object":string,"polarity":"positive"|"negative"} directly stated in the passage. Never use outside lore.',
    prompt: `Task goal: ${goalText.slice(0, 140)}\nCard [${card.nuid}]: ${snippet}\nJSON claims:`,
  });

  if (!res.ok) return { usedCall: true, accepted: [], rejectedCount: 0, error: res.error };

  const rawClaims = extractJsonArrayFromText(res.text);
  const textLower = snippet.toLowerCase();
  const accepted = [];
  let rejectedCount = 0;

  for (const item of rawClaims.slice(0, 5)) {
    const subj = String(item?.subject ?? '').trim();
    const obj = String(item?.object ?? '').trim();
    const rel = String(item?.relation ?? 'related_to').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const polarity = item?.polarity === 'negative' ? 'negative' : 'positive';
    // Sigrun grounding check: both subject and object MUST appear in this card's text!
    if (!subj || !obj || !tokenAppearsInText(subj, textLower) || !tokenAppearsInText(obj, textLower)) {
      rejectedCount += 1;
      continue;
    }
    accepted.push({
      subjectTitle: subj,
      predicate: rel || 'related_to',
      objectTitle: obj,
      polarity,
      sourceCardNuid: card.nuid,
      reason: `LM-extracted from "${card.title}" (Sigrún token-grounded)`,
    });
  }

  return { usedCall: true, accepted, rejectedCount };
}

function extractJsonArrayOrObjectFromText(raw) {
  const cleaned = String(raw ?? '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const arrStart = cleaned.indexOf('[');
  const arrEnd = cleaned.lastIndexOf(']');
  if (arrStart >= 0 && arrEnd > arrStart) {
    try {
      const parsed = JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through
    }
  }
  const objStart = cleaned.indexOf('{');
  const objEnd = cleaned.lastIndexOf('}');
  if (objStart >= 0 && objEnd > objStart) {
    try {
      return JSON.parse(cleaned.slice(objStart, objEnd + 1));
    } catch {
      return null;
    }
  }
  return null;
}

const VALID_TASK_ARTIFACT_SIGS = new Set(['CON', 'CPT', 'LOC', 'PER', 'ORG', 'ITM', 'MOD', 'PRJ', 'EVN', 'LOR']);
function normalizeTaskArtifactSig(raw, fallback = 'CON') {
  const clean = String(raw ?? '').trim().toUpperCase();
  return VALID_TASK_ARTIFACT_SIGS.has(clean) ? clean : fallback;
}

function findExistingVaultCardByTitle(world, title) {
  const key = String(title ?? '').trim().toLowerCase();
  if (!key) return null;
  for (const c of world.cards.values()) {
    if (!c.deleted && String(c.title ?? '').trim().toLowerCase() === key) return c;
  }
  return null;
}

function stripGoalPrefixForLabel(goalText) {
  return String(goalText ?? '')
    .replace(/^(?:learn(?:\s+about|\s+the)?|study|research|understand|master|make\s+up|build|create|design|invent|worldbuild|generate|architect)\s+(?:a|an|the)?\s*/i, '')
    .trim() || String(goalText ?? '').trim();
}

function buildDeterministicFrontier(goalText, mode) {
  const topic = stripGoalPrefixForLabel(goalText).slice(0, 48);
  if (mode === 'learn') {
    return [
      { id: 'slot-1', title: `${topic}: Core Fundamentals`, sig: 'CON', summary: `Foundational mental model and core purpose of ${topic}.`, relation: 'part_of', done: false },
      { id: 'slot-2', title: `${topic}: Key Syntax & Primitives`, sig: 'MOD', summary: `Primary building blocks, primitives, and terminology of ${topic}.`, relation: 'part_of', done: false },
      { id: 'slot-3', title: `${topic}: Core Patterns & Workflows`, sig: 'CON', summary: `Common architectural patterns and idioms used in ${topic}.`, relation: 'uses', done: false },
      { id: 'slot-4', title: `${topic}: Practical Examples`, sig: 'EVN', summary: `Concrete applied examples showing ${topic} in action.`, relation: 'demonstrates', done: false },
      { id: 'slot-5', title: `${topic}: Pitfalls & Verification`, sig: 'CON', summary: `Common failure modes, debugging checks, and mastery criteria for ${topic}.`, relation: 'verifies', done: false },
    ];
  }
  return [
    { id: 'slot-1', title: `${topic}: Central Setting & Core`, sig: 'LOC', summary: `Primary setting, layout, and atmosphere of ${topic}.`, relation: 'located_in', done: false },
    { id: 'slot-2', title: `${topic}: Key Figures & Residents`, sig: 'PER', summary: `Primary inhabitants, roles, and motivations within ${topic}.`, relation: 'inhabits', done: false },
    { id: 'slot-3', title: `${topic}: Key Institutions & Landmarks`, sig: 'ORG', summary: `Major factions, workshops, or landmarks inside ${topic}.`, relation: 'located_in', done: false },
    { id: 'slot-4', title: `${topic}: Active Tensions & Dynamics`, sig: 'EVN', summary: `Ongoing conflicts, economies, or mysteries driving ${topic}.`, relation: 'influences', done: false },
    { id: 'slot-5', title: `${topic}: Connections & Frontier Hooks`, sig: 'CON', summary: `Open hooks linking ${topic} to surrounding threads.`, relation: 'related_to', done: false },
  ];
}

function updateTaskCardFields(state, world, taskNuid, actor, batchId, patchFields, updatedView) {
  const stepCounter =
    patchFields?.task_slices_run ??
    updatedView?.slicesRun ??
    updatedView?.stepIndex ??
    0;
  state.engine.commands.card.update({
    actor,
    ...(batchId ? { batchId } : {}),
    mode: 'discovery',
    nuid: taskNuid,
    replaceFields: false,
    patch: {
      content: renderTaskLoreScript(updatedView),
      fields: {
        ...patchFields,
        task_updated_at: formatDeterministicTaskStamp(world, stepCounter),
      },
    },
  });
}

/**
 * Executes ONE bounded slice of a Mimir Task Card according to its Norn HTN plan.
 */
export async function stepTask(taskNuidOrRef, ctx) {
  const {
    state,
    world,
    observer = 'creator:odin',
    role = 'creator',
    lexicon,
    rootAnchorNuid,
    allocateNextNuid,
    makeUniqueLinkId,
    hasDuplicateLink,
    isSystemProtectedCard,
    isLexicalConceptCard,
    appendRefineryRecord,
    syncWorldAndPersist,
    recordTrace,
  } = ctx;

  const taskCard = findTaskCard(world, taskNuidOrRef);
  if (!taskCard) {
    return { ok: false, error: 'No matching task card exists in Mimir.' };
  }

  const view = serializeTaskCardView(taskCard);
  if (view.status === 'cancelled' || view.status === 'completed') {
    return { ok: true, unchanged: true, task: view, message: `Task "${view.title}" is already ${view.status}.` };
  }

  const autonomy = getAutonomySettings(world);
  const effectiveCommitPolicy =
    ctx.forceCommitPolicy === 'stage' || ctx.forceCommitPolicy === 'commit'
      ? ctx.forceCommitPolicy
      : view.commitPolicy;
  const maxQuietPasses = Math.max(1, Math.trunc(Number(autonomy.maxQuietPasses ?? TASK_DEFAULT_MAX_QUIET_PASSES)));

  // Sköll & Hati Dual Control brake gate (never double-tick when caller pre-checked).
  const controlState =
    ctx.getBehavioralControlState?.() ??
    state.behavioralControlState ??
    createDualControlState({ sesMilli: 500, sisMilli: 100 });
  const gate =
    ctx.preCheckedBehavioralGate ??
    evaluateBehavioralControlStep(controlState, {
      cueSignature: `task:${taskCard.nuid}:step:${view.stepIndex}`,
      contextFitMilli: 700,
      sesMilli: Math.max(controlState.sesMilli ?? 500, 550),
      noveltyMilli: ctx.backgroundWorker ? 300 : 750,
    });
  if (ctx.setBehavioralControlState) {
    ctx.setBehavioralControlState(gate.nextState);
  } else {
    state.behavioralControlState = gate.nextState;
  }

  if (gate.decision === 'halt_brake') {
    const blockReason = `Paused: SIS brake active (${gate.reason})`;
    const pausedView = { ...view, status: 'paused', blockReason };
    updateTaskCardFields(
      state,
      world,
      taskCard.nuid,
      observer,
      undefined,
      {
        task_status: 'paused',
        task_block_reason: blockReason,
      },
      pausedView,
    );
    syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
    recordTrace('Sköll & Hati', 'halt_brake', `${taskCard.nuid}: ${blockReason}`);
    return {
      ok: true,
      pausedByBrake: true,
      behavioralDecision: gate,
      committedOps: 0,
      batchId: null,
      task: serializeTaskCardView(world.cards.get(taskCard.nuid)),
    };
  }

  if (gate.decision === 'defer_brake' || gate.decision === 'refractory_cooldown') {
    const blockReason = `Deferred: ${gate.reason}`;
    const deferredView = { ...view, blockReason };
    updateTaskCardFields(
      state,
      world,
      taskCard.nuid,
      observer,
      undefined,
      { task_block_reason: blockReason },
      deferredView,
    );
    syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
    return {
      ok: true,
      deferredByBrake: true,
      behavioralDecision: gate,
      committedOps: 0,
      batchId: null,
      task: serializeTaskCardView(world.cards.get(taskCard.nuid)),
    };
  }

  // BDI intention commitment: preserve stepIndex across pauses/interruptions.
  const bdiRuntime = (state.taskBdiRuntime ??= new BdiAgentRuntime());
  const bdiAgentId = 'odin:task-runner';
  let activeIntention = bdiRuntime
    .getIntentions(bdiAgentId)
    .find((it) => it.taskId === taskCard.nuid);
  const intentionId = activeIntention?.id ?? view.intentionId ?? `intent:task:${taskCard.nuid}`;
  if (!activeIntention) {
    activeIntention = {
      id: intentionId,
      desireId: `task:${view.mode}`,
      goalId: taskCard.nuid,
      taskId: taskCard.nuid,
      steps: [...view.steps],
      currentStepIndex: view.stepIndex,
      commitment: 'single_minded',
      dropConditions: [],
      reconsiderConditions: [],
      createdTick: world.tick ?? 0,
    };
    bdiRuntime.pushIntention(bdiAgentId, activeIntention);
  } else {
    activeIntention.currentStepIndex = view.stepIndex;
  }

  const batchId = `task-slice-${Math.max(0, Math.trunc(world.tick ?? 0)) + 1}-${taskCard.nuid}-s${view.slicesRun + 1}`;
  let mutatedVault = false;
  let commitOpsCount = 0;

  const { scopedCards, scopedLinks, scopedIds, heimdallBlockedCount, heimdallBlocked } = gatherTaskScope(
    engineOrState(state),
    world,
    view,
    {
      observer,
      role,
      isSystemProtectedCard,
      isLexicalConceptCard,
    },
  );
  const scopeSignals = detectTaskScopeSignals(
    scopedCards,
    scopedLinks,
    heimdallBlockedCount,
    view.openGaps,
  );

  const steps = [...view.steps];
  const stepName = steps[view.stepIndex] ?? 'synthesize_findings';
  let nextStepIndex = view.stepIndex;
  let nextStatus = view.status === 'planned' ? 'running' : view.status;
  let nextBlockReason = '';
  if (nextStatus === 'paused' && view.blockReason.startsWith('Paused: SIS brake')) {
    nextStatus = 'running';
  }
  let nextQuiet = view.quietPasses;
  let nextLmCalls = view.lmCalls;
  let nextRepairDepth = view.repairDepth;
  const openGaps = new Set(view.openGaps);
  let findings = [...view.findings];
  let findingsSummary = view.findingsSummary;
  const stagedLowConf = [...view.stagedLowConf];
  const extraCandidates = safeJsonParse(taskCard.fields?.task_extra_claims_json, []);
  const orderingChains = safeJsonParse(taskCard.fields?.task_chains_json, []);
  let frontier = Array.isArray(view.frontier) ? view.frontier.map((x) => ({ ...x })) : [];
  const artifacts = Array.isArray(view.artifacts) ? [...view.artifacts] : [];
  let rootArtifactNuid = view.rootArtifactNuid;
  const isStageOnly = effectiveCommitPolicy === 'stage';

  const canUseBackgroundLm = () =>
    Boolean(
      !isPassiveLmDisabled(ctx, autonomy) &&
      nextLmCalls < autonomy.passiveLmCapPerTask &&
      ctx.callRawLoopbackLm &&
      ctx.isLoopbackEndpoint?.(ctx.loopback.endpointUrl) &&
      !ctx.isChatInFlight?.(),
    );

  const attemptGoapLeafRepair = (failedStep, extraFacts = {}) => {
    if (heimdallBlocked) {
      nextStatus = 'needs_input';
      nextBlockReason =
        'Blocked by Heimdall boundary: scoped records are sealed or restricted for this observer. Unlock clearance or narrow task scope to continue.';
      findingsSummary = nextBlockReason;
      recordTrace('Heimdall Gate', 'needs_input', `${taskCard.nuid}: blocked by sealed boundary (details withheld).`);
      return true;
    }
    if (nextRepairDepth >= TASK_MAX_REPAIR_DEPTH) return false;
    const repair = planTaskLeafRepair({
      taskNuid: taskCard.nuid,
      failedStep,
      facts: {
        has_scope_cards: scopeSignals.hasScopeCards,
        missing_scope_cards: scopeSignals.missingScopeCards,
        has_tbd_gaps: scopeSignals.hasTbdGaps,
        has_conflicts: scopeSignals.hasConflicts,
        heimdall_blocked: scopeSignals.heimdallBlocked,
        ...extraFacts,
      },
      currentRepairDepth: nextRepairDepth,
      maxRepairDepth: TASK_MAX_REPAIR_DEPTH,
      world,
      actionRegistry: ctx.actionRegistry,
      tick: world.tick ?? 1,
    });
    if (!repair.ok || repair.repairSteps.length === 0) return false;
    const insertAt = Math.min(steps.length, view.stepIndex + 1);
    const toInsert = repair.repairSteps.filter((st) => st !== steps[insertAt]);
    if (toInsert.length === 0) return false;
    steps.splice(insertAt, 0, ...toInsert);
    nextRepairDepth += 1;
    nextStepIndex = insertAt;
    recordTrace('Norn Repair', 'goap_repair', `${taskCard.nuid}: inserted [${toInsert.join(' -> ')}] after "${failedStep}" (depth ${nextRepairDepth}/${TASK_MAX_REPAIR_DEPTH}).`);
    return true;
  };

  if (stepName === 'stage_heimdall_needs_input') {
    nextStatus = 'needs_input';
    nextBlockReason =
      'Blocked by Heimdall boundary: scoped records are sealed or restricted for this observer. Unlock clearance or narrow task scope to continue.';
    findingsSummary = nextBlockReason;
    recordTrace('Heimdall Gate', 'needs_input', `${taskCard.nuid}: blocked by sealed boundary (details withheld).`);
  } else if (stepName === 'decompose_curriculum' || stepName === 'architect_blueprint') {
    const topicLabel = stripGoalPrefixForLabel(view.goal).slice(0, 48);
    if (!isStageOnly && (!rootArtifactNuid || !world.cards.has(rootArtifactNuid))) {
      const existingRoot = findExistingVaultCardByTitle(world, topicLabel);
      if (existingRoot && !isCanonSealedCard(existingRoot) && !isCardHeimdallBoundaryRestricted(world, existingRoot)) {
        rootArtifactNuid = existingRoot.nuid;
      } else if (!existingRoot) {
        const rootSig = view.mode === 'create' ? 'LOC' : 'CON';
        rootArtifactNuid = allocateNextNuid(world, 'ODIN', rootSig, topicLabel, 'SYD');
        state.engine.commands.card.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          card: {
            nuid: rootArtifactNuid,
            title: topicLabel,
            sig: rootSig,
            type: rootSig,
            parentPlaceNuid: view.scopeBoxes[0] ?? rootAnchorNuid,
            tags: ['task-root', view.mode, 'provisional'],
            content: `${view.mode === 'learn' ? 'Domain Root' : 'Blueprint Root'} for task "${view.goal}".`,
            fields: {
              task_nuid: taskCard.nuid,
              status: 'provisional',
              source: 'task-root',
              confidence_milli: '750',
            },
          },
        });
        commitOpsCount += 1;
      }
      if (rootArtifactNuid && !hasDuplicateLink(world, taskCard.nuid, rootArtifactNuid, 'contains', 'forward', 'compositional')) {
        state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-troot'),
            sourceNuid: taskCard.nuid,
            targetNuid: rootArtifactNuid,
            relationshipType: 'contains',
            direction: 'forward',
            axis: 'compositional',
            isBidirectional: false,
          },
        });
        commitOpsCount += 1;
      }
      if (rootArtifactNuid && !artifacts.includes(rootArtifactNuid)) artifacts.push(rootArtifactNuid);
    }

    if (frontier.length === 0) {
      let lmItems = null;
      if (canUseBackgroundLm()) {
        nextLmCalls += 1;
        const prompt =
          view.mode === 'learn'
            ? `Break the learning goal "${view.goal}" into 5-6 concise sub-topics/concepts to study in order.\nReply ONLY with a JSON array: [{"title":"...","sig":"CON|MOD|CPT|EVN","summary":"1 sentence description","relation":"part_of|uses|demonstrates"}]`
            : `Design a 5-6 part creative blueprint for "${view.goal}". Include locations, named residents/roles, factions, or modules as distinct cards.\nReply ONLY with a JSON array: [{"title":"...","sig":"LOC|PER|ORG|EVN|CON","summary":"1 sentence description","relation":"located_in|inhabits|influences|part_of"}]`;
        const lmRes = await ctx.callRawLoopbackLm({
          endpointUrl: ctx.loopback.endpointUrl,
          apiFormat: ctx.loopback.apiFormat || 'ollama',
          modelName: ctx.loopback.modelName || 'qwen3:1.7b',
          lockPriority: 'passive',
          statelessWipe: true,
          numCtx: 2048,
          temperature: 0.15,
          keepAlive: '2m',
          lockSource: 'norn-task-plan',
          lockLabel: `${view.mode}:${topicLabel}`,
          systemPrompt: 'You are Norn + Skuld planning structured Odin knowledge cards. Return strictly valid JSON array only.',
          prompt,
          timeoutMs: 30_000,
        });
        if (lmRes?.ok) {
          const parsed = extractJsonArrayOrObjectFromText(lmRes.text);
          if (Array.isArray(parsed) && parsed.length > 0) {
            lmItems = parsed
              .slice(0, 6)
              .map((it, idx) => ({
                id: `slot-${idx + 1}`,
                title: String(it?.title ?? '').trim().slice(0, 72),
                sig: normalizeTaskArtifactSig(it?.sig, view.mode === 'learn' ? 'CON' : 'LOC'),
                summary: String(it?.summary ?? '').trim().slice(0, 260),
                relation: String(it?.relation ?? 'part_of').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'part_of',
                done: false,
              }))
              .filter((it) => it.title.length >= 2);
          }
        }
      }
      frontier = lmItems && lmItems.length > 0 ? lmItems : buildDeterministicFrontier(view.goal, view.mode);
    }

    findingsSummary = `Planned ${frontier.length} sub-topic/entity slot(s) under "${topicLabel}" (policy=${effectiveCommitPolicy}).`;
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', stepName, `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'scout_and_materialize' || stepName === 'populate_entities_and_lore') {
    if (frontier.length === 0) {
      frontier = buildDeterministicFrontier(view.goal, view.mode === 'create' ? 'create' : 'learn');
    }
    const pendingItems = frontier.filter((x) => !x.done).slice(0, 2);
    let builtThisSlice = 0;
    let stagedThisSlice = 0;

    for (const item of pendingItems) {
      let cardContent = item.summary || `Structured ${view.mode} note for ${item.title}.`;
      let cardSig = normalizeTaskArtifactSig(item.sig, view.mode === 'learn' ? 'CON' : 'LOC');
      let relVerb = String(item.relation ?? 'part_of').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'part_of';

      if (canUseBackgroundLm()) {
        nextLmCalls += 1;
        const lmRes = await ctx.callRawLoopbackLm({
          endpointUrl: ctx.loopback.endpointUrl,
          apiFormat: ctx.loopback.apiFormat || 'ollama',
          modelName: ctx.loopback.modelName || 'qwen3:1.7b',
          lockPriority: 'passive',
          statelessWipe: true,
          numCtx: 2048,
          temperature: 0.15,
          keepAlive: '2m',
          lockSource: 'valkyrie-skuld-scout',
          lockLabel: item.title,
          systemPrompt: 'You are Skuld (Explorer) drafting one concise, high-signal Odin knowledge card. Reply ONLY with JSON {"sig":"CON|CPT|LOC|PER|ORG|MOD|EVN","content":"2-4 crisp informative sentences","relation":"part_of|located_in|inhabits|uses|related_to"}',
          prompt: `Overall Goal: ${view.goal}\nCard Title: ${item.title}\nSeed Hint: ${item.summary || 'Explain clearly and concretely.'}`,
          timeoutMs: 35_000,
        });
        if (lmRes?.ok) {
          const obj = extractJsonArrayOrObjectFromText(lmRes.text);
          if (obj && !Array.isArray(obj) && typeof obj.content === 'string' && obj.content.trim().length >= 16) {
            cardContent = obj.content.trim().slice(0, 1200);
            if (obj.sig) cardSig = normalizeTaskArtifactSig(obj.sig, cardSig);
            if (obj.relation) relVerb = String(obj.relation).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || relVerb;
          } else if (lmRes.text && lmRes.text.trim().length >= 24 && !lmRes.text.trim().startsWith('{')) {
            cardContent = lmRes.text.trim().slice(0, 1200);
          }
        }
      }

      // Sigrún verification: skip duplicate card titles and never touch canon_sealed or restricted cards
      const existingDup = findExistingVaultCardByTitle(world, item.title);
      if (existingDup) {
        if (
          !isCardHeimdallBoundaryRestricted(world, existingDup) &&
          !isCanonSealedCard(existingDup) &&
          !artifacts.includes(existingDup.nuid)
        ) {
          artifacts.push(existingDup.nuid);
        }
        item.done = true;
        continue;
      }

      if (isStageOnly) {
        stagedLowConf.push({
          kind: 'card',
          title: item.title,
          sig: cardSig,
          content: cardContent,
          parentPlaceNuid: rootArtifactNuid ?? view.scopeBoxes[0] ?? rootAnchorNuid,
          targetNuid: rootArtifactNuid ?? taskCard.nuid,
          rel: relVerb,
          confidenceMilli: 560,
          reason: `Task "${view.goal.slice(0, 32)}" staged "${item.title}" (${cardSig})`,
        });
        stagedThisSlice += 1;
      } else {
        const artNuid = allocateNextNuid(world, 'ODIN', cardSig, item.title, 'SYD');
        state.engine.commands.card.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          card: {
            nuid: artNuid,
            title: item.title,
            sig: cardSig,
            type: cardSig,
            parentPlaceNuid: rootArtifactNuid ?? view.scopeBoxes[0] ?? rootAnchorNuid,
            tags: ['task-artifact', `task-mode-${view.mode}`, 'provisional'],
            content: cardContent,
            fields: {
              task_nuid: taskCard.nuid,
              status: 'provisional',
              source: 'model',
              source_tier: 'model',
              confidence_milli: '560',
            },
          },
        });
        const anchorTarget = rootArtifactNuid && world.cards.has(rootArtifactNuid) ? rootArtifactNuid : taskCard.nuid;
        if (!hasDuplicateLink(world, artNuid, anchorTarget, relVerb, 'forward', 'associative')) {
          state.engine.commands.link.create({
            actor: observer,
            batchId,
            mode: 'discovery',
            link: {
              id: makeUniqueLinkId('lnk-tart'),
              sourceNuid: artNuid,
              targetNuid: anchorTarget,
              relationshipType: relVerb,
              direction: 'forward',
              axis: 'associative',
              isBidirectional: false,
              weightMilli: 560,
            },
          });
        }
        artifacts.push(artNuid);
        commitOpsCount += 1;
        builtThisSlice += 1;
      }
      item.done = true;
    }

    const remainingCount = frontier.filter((x) => !x.done).length;
    if (builtThisSlice === 0 && stagedThisSlice === 0 && pendingItems.length > 0) nextQuiet += 1;
    else nextQuiet = 0;

    findingsSummary = isStageOnly
      ? `Staged ${stagedThisSlice} card(s) for review (${remainingCount} frontier slot(s) remaining).`
      : `Materialized ${builtThisSlice} provisional card(s) (${artifacts.length} total, ${remainingCount} remaining).`;
    if (remainingCount === 0) {
      nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
    }
    recordTrace('Norn Task', stepName, `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'resolve_tbd_gaps') {
    let harvested = 0;
    for (const c of scopedCards) {
      if (harvested >= 3 || isCanonSealedCard(c)) continue;
      for (const [k, v] of Object.entries(c.fields ?? {})) {
        if (harvested >= 3) break;
        if (typeof v === 'string' && v.includes('[TBD')) {
          openGaps.add(`${c.title}: unresolved field "${k}"`);
          stagedLowConf.push({
            kind: 'finding',
            label: `Gap on ${c.title} (${k})`,
            confidenceMilli: 300,
            reason: `Unresolved [TBD] marker in "${k}"`,
            sources: [c.nuid],
          });
          harvested += 1;
        }
      }
      if (harvested < 3 && typeof c.content === 'string' && c.content.includes('[TBD')) {
        openGaps.add(`${c.title}: contains unresolved [TBD] note`);
        harvested += 1;
      }
    }
    if (harvested === 0) nextQuiet += 1;
    else nextQuiet = 0;
    findingsSummary = `Scanned scoped cards for [TBD] gaps: flagged ${harvested} gap item(s).`;
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', 'resolve_tbd_gaps', `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'queue_curiosity_and_link' || stepName === 'valkyrie_consistency_audit') {
    let repairedLinks = 0;
    let harvestedWhispers = 0;
    const artifactCards = artifacts
      .map((id) => world.cards.get(id))
      .filter((c) => c && !c.deleted && !isCanonSealedCard(c) && !isCardHeimdallBoundaryRestricted(world, c));
    const anchorTarget = rootArtifactNuid && world.cards.has(rootArtifactNuid) ? rootArtifactNuid : taskCard.nuid;

    for (const c of artifactCards) {
      if (c.nuid !== anchorTarget && !hasDuplicateLink(world, c.nuid, anchorTarget, 'part_of', 'forward', 'compositional')) {
        const hasAnyAnchor = world.links.some(
          (l) => (l.sourceNuid === c.nuid && l.targetNuid === anchorTarget) || (l.targetNuid === c.nuid && l.sourceNuid === anchorTarget),
        );
        if (!hasAnyAnchor) {
          if (isStageOnly) {
            stagedLowConf.push({
              kind: 'link',
              sourceNuid: c.nuid,
              targetNuid: anchorTarget,
              rel: 'part_of',
              confidenceMilli: 500,
              reason: `Repair link from "${c.title}" to task root`,
            });
          } else {
            state.engine.commands.link.create({
              actor: observer,
              batchId,
              mode: 'discovery',
              link: {
                id: makeUniqueLinkId('lnk-repaired'),
                sourceNuid: c.nuid,
                targetNuid: anchorTarget,
                relationshipType: 'part_of',
                direction: 'forward',
                axis: 'compositional',
                isBidirectional: false,
                weightMilli: 500,
              },
            });
            commitOpsCount += 1;
          }
          repairedLinks += 1;
        }
      }
      if (!isStageOnly && harvestedWhispers < 3 && ctx.harvestWhispersFromText && c.content) {
        const res = ctx.harvestWhispersFromText(c.content, { targetNuid: c.nuid, maxNew: 1, observer });
        if (Array.isArray(res)) harvestedWhispers += res.length;
      }
    }

    if (findings.length === 0 && artifactCards.length > 0) {
      findings = artifactCards
        .filter((c) => c.nuid !== rootArtifactNuid)
        .slice(0, 6)
        .map((c) => ({
          label: `${c.title}: ${String(c.content ?? '').slice(0, 96)}`,
          confidenceMilli: 560,
          commitTier: isStageOnly ? 'staged' : 'provisional',
          sources: [c.nuid],
          contradictions: [],
          claimText: String(c.content ?? '').slice(0, 240),
        }));
    }

    findingsSummary = `Organ audit complete: ${artifactCards.length} artifact(s), +${repairedLinks} ${isStageOnly ? 'staged' : 'repaired'} link(s), +${harvestedWhispers} curiosity whisper(s).`;
    nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', stepName, `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'scope_and_audit_cards') {
    if (scopedCards.length === 0) {
      const repaired = attemptGoapLeafRepair('scope_and_audit_cards', { has_scope_cards: false, missing_scope_cards: true });
      if (!repaired) {
        nextQuiet += 1;
        findingsSummary = 'No visible non-sealed cards found in scope.';
        nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      } else if (nextStatus !== 'needs_input') {
        findingsSummary = 'Scope empty; GOAP leaf repair scheduled scouting before retrying audit.';
      }
    } else {
      const audit = auditCardSubgraph(scopedCards, scopedLinks);
      for (const g of audit.gaps) openGaps.add(g);
      findingsSummary = `Audited ${audit.cardCount} scoped card(s), ${audit.linkCount} link(s), ${audit.passageCardCount} passage(s).`;
      nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      recordTrace('Norn Task', 'audit', `${taskCard.nuid}: ${findingsSummary}`);
    }
  } else if (stepName === 'enrich_card_graph') {
    if (scopedCards.length === 0) {
      const repaired = attemptGoapLeafRepair('enrich_card_graph', { has_scope_cards: false, missing_scope_cards: true });
      if (!repaired) {
        nextQuiet += 1;
        findingsSummary = 'No visible cards to enrich in scope.';
        nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      } else if (nextStatus !== 'needs_input') {
        findingsSummary = 'Scope empty; GOAP leaf repair scheduled scouting before enrichment.';
      }
    } else {
      // Index visible scoped non-hub entities for Textacy SVO & card prose link mining
      const entityByTitle = new Map();
      for (const c of scopedCards) {
        if (c.sig === 'REF' || c.sig === 'SEC' || c.sig === 'CHP') continue;
        entityByTitle.set(c.title.trim().toLowerCase(), c);
      }

      let minedLinks = 0;
      const cardsToScan = scopedCards.filter(
        (c) =>
          !isCanonSealedCard(c) &&
          !c.tags?.includes('source-box') &&
          !c.tags?.includes('emergent-thesis') &&
          c.fields?.odin_container_kind !== 'source_box' &&
          c.fields?.odin_epistemic_role !== 'emergent_thesis',
      ).slice(0, 24);
      let lmTriedThisSlice = false;

      for (const card of cardsToScan) {
        if (!card.content || card.content.length < 25) continue;
        const analyzed = analyzeProseWithTextacy(card.content.slice(0, 1800), { sourceDoc: view.scopeDocs[0] ?? 'task' });
        for (const svo of analyzed.svoTriples ?? []) {
          const s = entityByTitle.get(String(svo.subject ?? '').trim().toLowerCase());
          const o = entityByTitle.get(String(svo.object ?? '').trim().toLowerCase());
          if (!s || !o || s.nuid === o.nuid) continue;
          if (isCanonSealedCard(s) || isCanonSealedCard(o)) continue;
          const rel = String(svo.predicate ?? 'related_to').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'related_to';
          if (hasDuplicateLink(world, s.nuid, o.nuid, rel, 'forward', 'associative')) continue;

          const conf = 520;
          if (!isStageOnly && conf >= autonomy.autoCommitProvisionalMilli) {
            state.engine.commands.link.create({
              actor: observer,
              batchId,
              mode: 'discovery',
              link: {
                id: makeUniqueLinkId('lnk-enrich'),
                sourceNuid: s.nuid,
                targetNuid: o.nuid,
                relationshipType: rel,
                direction: 'forward',
                axis: 'associative',
                isBidirectional: false,
                weightMilli: conf,
              },
            });
            commitOpsCount += 1;
            minedLinks += 1;
          } else {
            stagedLowConf.push({
              kind: 'link',
              sourceNuid: s.nuid,
              targetNuid: o.nuid,
              rel,
              confidenceMilli: conf,
              reason: `Mined "${s.title} >>${rel}>> ${o.title}" from ${card.title}`,
            });
          }
        }

        // Optional 1 passive LM call on a dense passage/entity card per slice
        if (!isPassiveLmDisabled(ctx, autonomy) && !lmTriedThisSlice && (card.sig === 'SEC' || card.content.length >= 160)) {
          lmTriedThisSlice = true;
          const lmRes = await extractGroundedClaimsWithPassiveLm(card, view.goal, ctx, nextLmCalls, autonomy);
          if (lmRes.usedCall) nextLmCalls += 1;
          for (const cl of lmRes.accepted) {
            extraCandidates.push(cl);
          }
          if (lmRes.rejectedCount > 0) {
            recordTrace('Norn Task', 'sigrun-rejected-lm', `${taskCard.nuid}: rejected ${lmRes.rejectedCount} ungrounded LM claim(s) on ${card.nuid}.`);
          }
        }
      }

      if (minedLinks === 0 && extraCandidates.length === 0) nextQuiet += 1;
      else nextQuiet = 0;
      findingsSummary = `Enriched card graph: +${minedLinks} link(s), ${extraCandidates.length} grounded LM claim(s).`;
      nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
    }
  } else if (stepName === 'discover_graph_structure') {
    if (scopedCards.length === 0) {
      const repaired = attemptGoapLeafRepair('discover_graph_structure', { has_scope_cards: false, missing_scope_cards: true });
      if (!repaired) {
        nextQuiet += 1;
        findingsSummary = 'No visible cards to analyze structure in scope.';
        nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      } else if (nextStatus !== 'needs_input') {
        findingsSummary = 'Scope empty; GOAP leaf repair scheduled scouting before structure discovery.';
      }
    } else {
      const clusters = clusterCardThreads(scopedCards, scopedLinks);
      const ordering = inferPartialOrdering(scopedCards, scopedLinks, { trustSectionIndex: false });
      let orderLinks = 0;

      for (const ch of ordering.chains) {
        for (const edge of ch.edges) {
          const fromCard = world.cards.get(edge.fromNuid);
          const toCard = world.cards.get(edge.toNuid);
          if (isCanonSealedCard(fromCard) || isCanonSealedCard(toCard)) continue;
          if (hasDuplicateLink(world, edge.fromNuid, edge.toNuid, 'precedes', 'forward', 'causal')) continue;
          if (!isStageOnly && edge.confidenceMilli >= autonomy.autoCommitProvisionalMilli) {
            state.engine.commands.link.create({
              actor: observer,
              batchId,
              mode: 'discovery',
              link: {
                id: makeUniqueLinkId('lnk-ord'),
                sourceNuid: edge.fromNuid,
                targetNuid: edge.toNuid,
                relationshipType: 'precedes',
                direction: 'forward',
                axis: 'causal',
                isBidirectional: false,
                weightMilli: edge.confidenceMilli,
              },
            });
            commitOpsCount += 1;
            orderLinks += 1;
          } else {
            stagedLowConf.push({
              kind: 'link',
              sourceNuid: edge.fromNuid,
              targetNuid: edge.toNuid,
              rel: 'precedes',
              confidenceMilli: edge.confidenceMilli,
              reason: edge.reasons.join('; '),
            });
          }
        }
      }

      orderingChains.length = 0;
      for (const ch of ordering.chains.slice(0, 12)) orderingChains.push(ch);
      findingsSummary = `Discovered ${clusters.length} thread cluster(s) and ${ordering.chains.length} partial ordering chain(s) (+${orderLinks} link(s)).`;
      nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      recordTrace('Norn Task', 'structure', `${taskCard.nuid}: ${findingsSummary}`);
    }
  } else if (stepName === 'hypothesis_tournament') {
    if (scopedCards.length === 0) {
      const repaired = attemptGoapLeafRepair('hypothesis_tournament', { has_scope_cards: false, missing_scope_cards: true });
      if (!repaired) {
        nextQuiet += 1;
        findingsSummary = 'No visible cards available for hypothesis tournament.';
        nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      } else if (nextStatus !== 'needs_input') {
        findingsSummary = 'Scope empty; GOAP leaf repair scheduled scouting before hypothesis tournament.';
      }
    } else {
      const scopeBoxTitles = view.scopeBoxes
        .map((id) => world.cards.get(id))
        .filter((c) => c && !isCardHeimdallBoundaryRestricted(world, c))
        .map((c) => c.title)
        .filter(Boolean);
      const tourn = runHypothesisTournament(state.engine, {
        scopeRootNuids: view.scopeBoxes.filter((id) => scopedIds.has(id) || !isCardHeimdallBoundaryRestricted(world, world.cards.get(id))),
        scopedCardNuids: Array.from(scopedIds),
        scopeSourceTitles: Array.from(new Set([...view.scopeDocs, ...scopeBoxTitles])),
        goalText: view.goal,
        observer,
        role,
        lexicon,
        extraCandidates,
        orderingChains,
        confidenceThresholds: {
          assertedMilli: autonomy.autoCommitAssertedMilli,
          provisionalMilli: autonomy.autoCommitProvisionalMilli,
        },
        seed: 1337 + view.slicesRun,
      });

      for (const rec of tourn.trainingTrajectories) {
        appendRefineryRecord?.(rec);
      }
      for (const g of tourn.openGaps) openGaps.add(g);

      const newFindings = [];
      for (const sc of tourn.ranked.slice(0, 6)) {
        const safeSources = sc.supports
          .map((s) => s.cardNuid)
          .filter((id) => scopedIds.has(id));
        const safeContras = sc.contradictions
          .filter((c) => scopedIds.has(c.cardNuid))
          .map((c) => `${c.cardNuid}: ${c.reason}`);
        const entry = {
          label: sc.hypothesis.label,
          confidenceMilli: sc.confidenceMilli,
          commitTier: sc.commitTier,
          sources: safeSources,
          contradictions: safeContras,
          claimText: sc.hypothesis.claimText,
        };
        if (sc.commitTier === 'staged_low_confidence' || isStageOnly) {
          if (!stagedLowConf.some((x) => x.label === entry.label)) {
            stagedLowConf.push({
              kind: 'finding',
              label: entry.label,
              confidenceMilli: entry.confidenceMilli,
              reason: entry.contradictions[0] ?? sc.supports.find((s) => scopedIds.has(s.cardNuid))?.reason ?? 'Low confidence conclusion',
              sources: entry.sources,
            });
          }
        } else {
          newFindings.push(entry);
          for (const s of sc.supports.slice(0, 3)) {
            if (
              scopedIds.has(s.cardNuid) &&
              world.cards.has(s.cardNuid) &&
              !isCanonSealedCard(world.cards.get(s.cardNuid)) &&
              !hasDuplicateLink(world, s.cardNuid, taskCard.nuid, 'evidence_of', 'forward', 'associative')
            ) {
              state.engine.commands.link.create({
                actor: observer,
                batchId,
                mode: 'discovery',
                link: {
                  id: makeUniqueLinkId('lnk-evid'),
                  sourceNuid: s.cardNuid,
                  targetNuid: taskCard.nuid,
                  relationshipType: 'evidence_of',
                  direction: 'forward',
                  axis: 'associative',
                  isBidirectional: false,
                  weightMilli: sc.confidenceMilli,
                },
              });
              commitOpsCount += 1;
            }
          }
        }
      }

      if (newFindings.length > 0) {
        findings = newFindings;
        nextQuiet = 0;
      } else {
        nextQuiet += 1;
      }

      if (findings.length > 0) {
        const top = findings[0];
        findingsSummary = `Top conclusion (${top.confidenceMilli}/1000, ${top.commitTier}): ${top.label} [sources: ${top.sources.join(', ')}].`;
      } else if (stagedLowConf.length > 0) {
        findingsSummary = `Only low-confidence or staged candidates found (${stagedLowConf.length} staged for review).`;
      } else {
        findingsSummary = `No grounded conclusions matched "${view.goal}" across ${scopedCards.length} scoped card(s).`;
      }
      nextStepIndex = Math.min(steps.length - 1, view.stepIndex + 1);
      recordTrace('Norn Task', 'tournament', `${taskCard.nuid}: ${findingsSummary}`);
    }
  } else {
    // synthesize_findings
    const hasFindings = findings.length > 0;
    const hasLowConfOnly = !hasFindings && stagedLowConf.length > 0;
    if (hasFindings && !isStageOnly) {
      const top = findings[0];
      const synthTitle = `Synthesis: ${view.goal.slice(0, 36)}`;
      const existingSynth = Array.from(world.cards.values()).find(
        (c) => !c.deleted && c.sig === 'CON' && c.title === synthTitle,
      );
      const synthContent = findings
        .map((f) => `- [${f.confidenceMilli}/1000 ${f.commitTier}] ${f.label} (evidence: ${f.sources.join(', ')})`)
        .join('\n');
      if (!existingSynth) {
        const synthNuid = allocateNextNuid(world, 'ODIN', 'CON', synthTitle, 'SYD');
        state.engine.commands.card.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          card: {
            nuid: synthNuid,
            title: synthTitle,
            sig: 'CON',
            type: 'CON',
            parentPlaceNuid: view.scopeBoxes[0] ?? rootAnchorNuid,
            tags: ['task-synthesis', 'provisional'],
            content: synthContent,
            fields: {
              task_nuid: taskCard.nuid,
              status: 'provisional',
              source: 'model',
              source_tier: 'model',
              confidence_milli: String(Math.min(top.confidenceMilli, 450)),
            },
          },
        });
        if (!hasDuplicateLink(world, synthNuid, taskCard.nuid, 'synthesizes', 'forward', 'associative')) {
          state.engine.commands.link.create({
            actor: observer,
            batchId,
            mode: 'discovery',
            link: {
              id: makeUniqueLinkId('lnk-synth'),
              sourceNuid: synthNuid,
              targetNuid: taskCard.nuid,
              relationshipType: 'synthesizes',
              direction: 'forward',
              axis: 'associative',
              isBidirectional: false,
            },
          });
        }
        commitOpsCount += 1;
      }
      nextStatus = 'completed';
    } else if (hasFindings && isStageOnly) {
      for (const f of findings.slice(0, 4)) {
        if (!stagedLowConf.some((x) => x.label === f.label)) {
          stagedLowConf.push({
            kind: 'finding',
            label: f.label,
            confidenceMilli: f.confidenceMilli,
            reason: f.claimText || 'Staged synthesis finding',
            sources: f.sources,
          });
        }
      }
      nextStatus = 'needs_input';
      nextBlockReason = `Waiting for human review of ${stagedLowConf.length} staged proposal(s).`;
    } else if (hasLowConfOnly) {
      nextStatus = 'needs_input';
      nextBlockReason = `Waiting for human review of ${stagedLowConf.length} staged proposal(s).`;
    } else {
      nextQuiet += 1;
      nextStatus = 'needs_input';
      nextBlockReason =
        'No grounded findings or candidates matched this goal in scope. Add source material, widen scope, or clarify the goal.';
      findingsSummary = findingsSummary || nextBlockReason;
    }
    recordTrace('Norn Task', nextStatus, `${taskCard.nuid}: finalized task (${nextStatus}).`);
  }

  // Stall protection: never spin indefinitely on dead-end tasks.
  if (nextStatus === 'running' && nextQuiet >= maxQuietPasses) {
    nextStatus = 'needs_input';
    nextBlockReason =
      nextBlockReason ||
      `Paused after ${nextQuiet} quiet passes without new findings or artifacts. Add source material or revise task scope.`;
  }

  const nextSlicesRun = view.slicesRun + 1;
  const sliceCap =
    ctx.queueManaged && view.mode !== 'investigate'
      ? Math.max(autonomy.maxIdleSlicesPerTask, 24)
      : autonomy.maxIdleSlicesPerTask;
  if (nextStatus === 'running' && nextSlicesRun >= sliceCap) {
    nextStatus = 'paused';
    nextBlockReason = nextBlockReason || `Paused after reaching slice cap (${nextSlicesRun}/${sliceCap}). Resume to continue.`;
  }

  activeIntention.currentStepIndex = nextStepIndex;

  const updatedView = {
    nuid: taskCard.nuid,
    goal: view.goal,
    mode: view.mode,
    commitPolicy: view.commitPolicy,
    status: nextStatus,
    scopeBoxes: view.scopeBoxes,
    scopeDocs: view.scopeDocs,
    steps,
    stepIndex: nextStepIndex,
    findings,
    findingsSummary,
    openGaps: Array.from(openGaps).slice(0, 12),
    blockReason: nextBlockReason,
  };

  updateTaskCardFields(
    state,
    world,
    taskCard.nuid,
    observer,
    commitOpsCount > 0 ? batchId : undefined,
    {
      task_status: nextStatus,
      task_steps_json: JSON.stringify(steps),
      task_step_index: String(nextStepIndex),
      task_slices_run: String(nextSlicesRun),
      task_quiet_passes: String(nextQuiet),
      task_lm_calls: String(nextLmCalls),
      task_frontier_json: JSON.stringify(frontier),
      task_artifacts_json: JSON.stringify(artifacts),
      ...(rootArtifactNuid ? { task_root_artifact_nuid: rootArtifactNuid } : {}),
      task_findings_json: JSON.stringify(findings),
      task_findings_summary: findingsSummary,
      task_open_gaps_json: JSON.stringify(updatedView.openGaps),
      task_staged_low_conf_json: JSON.stringify(stagedLowConf.slice(0, 16)),
      task_extra_claims_json: JSON.stringify(extraCandidates.slice(0, 40)),
      task_chains_json: JSON.stringify(orderingChains.slice(0, 12)),
      task_block_reason: nextBlockReason,
      task_repair_depth: String(nextRepairDepth),
      task_intention_id: intentionId,
      ...(commitOpsCount > 0 ? { task_last_batch_id: batchId } : {}),
    },
    updatedView,
  );
  mutatedVault = true;
  if (commitOpsCount > 0) {
    state.mergedBatches.push(batchId);
  }
  if (mutatedVault) {
    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
  }

  return {
    ok: true,
    executedStep: stepName,
    committedOps: commitOpsCount,
    batchId: commitOpsCount > 0 ? batchId : null,
    behavioralDecision: gate,
    task: serializeTaskCardView(world.cards.get(taskCard.nuid)),
  };
}

function engineOrState(state) {
  return state.engine;
}

export function controlTaskStatus(taskNuidOrRef, action, ctx) {
  const { state, world, observer = 'creator:odin', syncWorldAndPersist, recordTrace } = ctx;
  const taskCard = findTaskCard(world, taskNuidOrRef);
  if (!taskCard) return { ok: false, error: 'No matching task card exists in Mimir.' };
  const view = serializeTaskCardView(taskCard);
  const nextStatus = action === 'pause' ? 'paused' : action === 'resume' ? 'running' : 'cancelled';
  const nextBlockReason = action === 'resume' ? '' : view.blockReason;
  const nextView = { ...view, status: nextStatus, blockReason: nextBlockReason };
  updateTaskCardFields(
    state,
    world,
    taskCard.nuid,
    observer,
    undefined,
    { task_status: nextStatus, ...(action === 'resume' ? { task_block_reason: '' } : {}) },
    nextView,
  );
  syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
  recordTrace('Norn Task', nextStatus, `Task ${taskCard.nuid} marked ${nextStatus}.`);
  return { ok: true, task: serializeTaskCardView(world.cards.get(taskCard.nuid)) };
}

export function approveStagedTaskChanges(taskNuidOrRef, ctx) {
  const {
    state,
    world,
    observer = 'creator:odin',
    allocateNextNuid,
    makeUniqueLinkId,
    hasDuplicateLink,
    syncWorldAndPersist,
    recordTrace,
  } = ctx;
  const taskCard = findTaskCard(world, taskNuidOrRef);
  if (!taskCard) return { ok: false, error: 'No matching task card exists in Mimir.' };
  const view = serializeTaskCardView(taskCard);
  if (view.stagedLowConf.length === 0) {
    return { ok: true, applied: 0, batchId: null, task: view };
  }

  const batchId = `task-approve-${Math.max(0, Math.trunc(world.tick ?? 0)) + 1}-${taskCard.nuid}-s${view.slicesRun}`;
  let applied = 0;
  const nextFindings = [...view.findings];
  const nextArtifacts = Array.isArray(view.artifacts) ? [...view.artifacts] : [];

  for (const item of view.stagedLowConf) {
    if (item.kind === 'card' && item.title && allocateNextNuid) {
      const existing = findExistingVaultCardByTitle(world, item.title);
      if (existing && isCanonSealedCard(existing)) continue;
      let artNuid = existing?.nuid;
      if (!artNuid) {
        const sig = normalizeTaskArtifactSig(item.sig, view.mode === 'learn' ? 'CON' : 'LOC');
        artNuid = allocateNextNuid(world, 'ODIN', sig, item.title, 'SYD');
        state.engine.commands.card.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          card: {
            nuid: artNuid,
            title: item.title,
            sig,
            type: sig,
            parentPlaceNuid: item.parentPlaceNuid ?? view.rootArtifactNuid ?? view.scopeBoxes[0],
            tags: ['task-artifact', `task-mode-${view.mode}`, 'provisional'],
            content: item.content || item.reason || item.title,
            fields: {
              task_nuid: taskCard.nuid,
              status: 'provisional',
              source: 'model',
              confidence_milli: String(item.confidenceMilli ?? 560),
            },
          },
        });
      }
      const anchor = item.targetNuid && world.cards.has(item.targetNuid) ? item.targetNuid : taskCard.nuid;
      if (!hasDuplicateLink(world, artNuid, anchor, item.rel || 'part_of', 'forward', 'associative')) {
        state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-appr-card'),
            sourceNuid: artNuid,
            targetNuid: anchor,
            relationshipType: item.rel || 'part_of',
            direction: 'forward',
            axis: 'associative',
            isBidirectional: false,
            weightMilli: item.confidenceMilli ?? 560,
          },
        });
      }
      if (!nextArtifacts.includes(artNuid)) nextArtifacts.push(artNuid);
      nextFindings.push({
        label: `${item.title}: ${String(item.content || item.reason || '').slice(0, 88)}`,
        confidenceMilli: item.confidenceMilli ?? 560,
        commitTier: 'user_approved',
        sources: [artNuid],
        contradictions: [],
        claimText: String(item.content || item.reason || '').slice(0, 200),
      });
      applied += 1;
    } else if (item.kind === 'link' && world.cards.has(item.sourceNuid) && world.cards.has(item.targetNuid)) {
      if (!hasDuplicateLink(world, item.sourceNuid, item.targetNuid, item.rel || 'related_to', 'forward', 'associative')) {
        state.engine.commands.link.create({
          actor: observer,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-appr'),
            sourceNuid: item.sourceNuid,
            targetNuid: item.targetNuid,
            relationshipType: item.rel || 'related_to',
            direction: 'forward',
            axis: 'associative',
            isBidirectional: false,
            weightMilli: item.confidenceMilli ?? 300,
          },
        });
        applied += 1;
      }
    } else if (item.kind === 'finding') {
      nextFindings.push({
        label: item.label,
        confidenceMilli: item.confidenceMilli ?? 300,
        commitTier: 'user_approved',
        sources: item.sources ?? [],
        contradictions: [],
        claimText: item.reason ?? '',
      });
      applied += 1;
    }
  }

  const nextStatus = view.status === 'needs_input' ? 'completed' : view.status;
  const nextSummary = nextFindings.length > 0
    ? `${nextFindings[0].label} (user-approved; ${nextFindings.length} finding(s)).`
    : view.findingsSummary;
  const nextView = { ...view, status: nextStatus, findings: nextFindings, findingsSummary: nextSummary };
  updateTaskCardFields(
    state,
    world,
    taskCard.nuid,
    observer,
    batchId,
    {
      task_status: nextStatus,
      task_artifacts_json: JSON.stringify(nextArtifacts),
      task_findings_json: JSON.stringify(nextFindings),
      task_findings_summary: nextSummary,
      task_staged_low_conf_json: '[]',
      task_last_batch_id: batchId,
    },
    nextView,
  );
  state.mergedBatches.push(batchId);
  syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
  recordTrace('Norn Task', 'approved', `Approved ${applied} low-confidence task item(s) under ${batchId}.`);
  return { ok: true, applied, batchId, task: serializeTaskCardView(world.cards.get(taskCard.nuid)) };
}

export function dismissStagedTaskChanges(taskNuidOrRef, ctx) {
  const { state, world, observer = 'creator:odin', syncWorldAndPersist } = ctx;
  const taskCard = findTaskCard(world, taskNuidOrRef);
  if (!taskCard) return { ok: false, error: 'No matching task card exists in Mimir.' };
  const view = serializeTaskCardView(taskCard);
  const nextStatus = view.status === 'needs_input' ? 'completed' : view.status;
  updateTaskCardFields(
    state,
    world,
    taskCard.nuid,
    observer,
    undefined,
    { task_status: nextStatus, task_staged_low_conf_json: '[]' },
    { ...view, status: nextStatus },
  );
  syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
  return { ok: true, dismissed: view.stagedLowConf.length, task: serializeTaskCardView(world.cards.get(taskCard.nuid)) };
}

/**
 * Passive idle cross-box bridge discovery obeying the 3-band confidence gate.
 */
export function runPassiveCrossBoxBridgePass(ctx) {
  const { state, world, lexicon, observer = 'creator:odin', makeUniqueLinkId, hasDuplicateLink, syncWorldAndPersist, recordTrace } = ctx;
  const autonomy = getAutonomySettings(world);
  if (!autonomy.crossBoxBridgesEnabled) {
    return { ran: false, reason: 'disabled', committed: 0, staged: 0 };
  }
  const boxes = listSourceBoxes(world);
  if (boxes.length < 2) {
    return { ran: false, reason: 'need_2_boxes', committed: 0, staged: 0 };
  }

  const boxCardsByRoot = new Map();
  for (const b of boxes) boxCardsByRoot.set(b.nuid, []);
  for (const c of world.cards.values()) {
    if (!c || c.deleted || !c.parentPlaceNuid) continue;
    const arr = boxCardsByRoot.get(c.parentPlaceNuid);
    if (arr) arr.push(c);
  }

  const proposals = discoverCrossBoxBridges(boxCardsByRoot, world.links, lexicon);
  if (!state.stagedCrossBoxBridges) state.stagedCrossBoxBridges = [];
  let committed = 0;
  let staged = 0;
  const batchId = `cross-box-${Math.max(0, Math.trunc(world.tick ?? 0)) + 1}-${world.links.length + 1}`;

  for (const p of proposals) {
    if (hasDuplicateLink(world, p.sourceNuid, p.targetNuid, p.relation, 'forward', 'associative')) continue;
    if (p.confidenceMilli >= autonomy.autoCommitProvisionalMilli) {
      state.engine.commands.link.create({
        actor: observer,
        batchId,
        mode: 'discovery',
        link: {
          id: makeUniqueLinkId('lnk-xbridge'),
          sourceNuid: p.sourceNuid,
          targetNuid: p.targetNuid,
          relationshipType: p.relation,
          direction: 'forward',
          axis: 'associative',
          isBidirectional: p.relation === 'same_as' || p.relation === 'analogous_to',
          weightMilli: p.confidenceMilli,
        },
      });
      committed += 1;
    } else {
      if (!state.stagedCrossBoxBridges.some((x) => x.sourceNuid === p.sourceNuid && x.targetNuid === p.targetNuid)) {
        state.stagedCrossBoxBridges.push(p);
        staged += 1;
      }
    }
  }

  if (committed > 0) {
    state.mergedBatches.push(batchId);
    syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
    recordTrace('Valkyrie Bridges', 'committed', `Cross-box pass added ${committed} bridge(s) [${batchId}], staged ${staged} low-confidence.`);
  }
  return { ran: true, committed, staged, batchId: committed > 0 ? batchId : null };
}
