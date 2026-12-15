// @target: /apps/observatory/taskRunner.mjs [new file] | @lang: javascript | @theory: HTN Task Execution & Confidence-Gated Knowledge Synthesis
// @intent: Persistent Card-Native Task Engine (PRJ Task Cards, Norn HTN planning, bounded background slice execution, scoped passive LM backboard with Sigrun grounding, 3-band confidence gate, and cross-box bridge discovery).

import {
  CognitiveSymbolTable,
  FactArena,
  SIMULATION_CONTRACT_VERSION,
  compareCodeUnit,
  planHtnTask,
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

const HTN_STEPS = [
  'scope_and_audit_cards',
  'enrich_card_graph',
  'discover_graph_structure',
  'hypothesis_tournament',
  'synthesize_findings',
];

const LEARN_HTN_STEPS = [
  'decompose_curriculum',
  'scout_and_materialize',
  'queue_curiosity_and_link',
  'synthesize_findings',
];

const CREATE_HTN_STEPS = [
  'architect_blueprint',
  'populate_entities_and_lore',
  'valkyrie_consistency_audit',
  'synthesize_findings',
];

function makeHtnDomain(rootTaskId, label, steps) {
  return {
    tasks: {
      [rootTaskId]: {
        id: rootTaskId,
        label,
        domain: 'general',
        methods: [
          {
            id: `m_${rootTaskId}`,
            taskId: rootTaskId,
            priority: 10,
            preconditions: [{ fact: 'has_goal', operator: 'equals', value: true }],
            subtasks: steps,
          },
        ],
      },
    },
    primitives: steps.map((id) => ({
      id,
      name: id,
      cost: 1,
      preconditions: [],
      effects: [{ fact: `${id}_done`, value: true }],
    })),
  };
}

const INVESTIGATE_HTN_DOMAIN = makeHtnDomain('investigate_cards', 'Investigate Scoped Cards', HTN_STEPS);
const LEARN_HTN_DOMAIN = makeHtnDomain('learn_domain', 'Learn & Materialize Domain Knowledge', LEARN_HTN_STEPS);
const CREATE_HTN_DOMAIN = makeHtnDomain('create_domain', 'Architect & Populate World or System', CREATE_HTN_STEPS);

export function classifyTaskMode(goalText, explicitMode = null, hasExplicitScope = false) {
  const normExplicit = String(explicitMode ?? '').trim().toLowerCase();
  if (normExplicit === 'learn' || normExplicit === 'create' || normExplicit === 'investigate') {
    return normExplicit;
  }
  const clean = String(goalText ?? '').trim();
  const isStrongLearn = /^(?:learn|study|research|understand|master|teach\s+yourself)\b/i.test(clean);
  const isStrongCreate = /^(?:make\s+up|invent|worldbuild|build|design|architect|generate)\b/i.test(clean);
  if (hasExplicitScope && !isStrongLearn && !isStrongCreate) {
    return 'investigate';
  }
  if (/\b(?:learn|study|research|understand|master|curriculum|tutorial)\b/i.test(clean)) {
    return 'learn';
  }
  if (/\b(?:make\s+up|build|create|design|invent|worldbuild|generate|architect)\b/i.test(clean)) {
    return 'create';
  }
  return 'investigate';
}

export function buildTaskHtnPlan(goalText, hasScopeCards = true, mode = 'investigate') {
  const normMode = mode === 'learn' || mode === 'create' ? mode : 'investigate';
  const domain =
    normMode === 'learn' ? LEARN_HTN_DOMAIN : normMode === 'create' ? CREATE_HTN_DOMAIN : INVESTIGATE_HTN_DOMAIN;
  const rootTaskId =
    normMode === 'learn' ? 'learn_domain' : normMode === 'create' ? 'create_domain' : 'investigate_cards';
  const fallbackSteps =
    normMode === 'learn' ? LEARN_HTN_STEPS : normMode === 'create' ? CREATE_HTN_STEPS : HTN_STEPS;

  const symbols = new CognitiveSymbolTable();
  const arena = new FactArena({ symbols, initialCapacity: 32 });
  const eid = symbols.internEntity('ODIN-TASK-PLAN');
  arena.setBool(eid, symbols.internKey('has_goal'), Boolean(String(goalText ?? '').trim()));
  arena.setBool(eid, symbols.internKey('has_cards'), Boolean(hasScopeCards));

  const res = planHtnTask({
    domain,
    rootTaskId,
    arena,
    entityId: eid,
    cycle: {
      contractVersion: SIMULATION_CONTRACT_VERSION,
      worldId: 'default',
      actorNuid: 'ODIN-TASK-PLAN',
      tick: 1,
      seed: 1337,
      mode: 'planning',
    },
  });
  return res.ok && res.plan
    ? res.plan.steps.map((s) => s.actionId)
    : [...fallbackSteps];
}

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function isTaskCard(card) {
  return Boolean(card && !card.deleted && card.sig === 'PRJ' && Array.isArray(card.tags) && card.tags.includes('odin-task'));
}

export function serializeTaskCardView(card) {
  const f = card.fields ?? {};
  const mode = f.task_mode === 'learn' || f.task_mode === 'create' ? f.task_mode : 'investigate';
  const commitPolicy = f.task_commit_policy === 'stage' ? 'stage' : 'commit';
  const defaultSteps = mode === 'learn' ? LEARN_HTN_STEPS : mode === 'create' ? CREATE_HTN_STEPS : HTN_STEPS;
  const steps = safeJsonParse(f.task_steps_json, defaultSteps);
  const openGaps = safeJsonParse(f.task_open_gaps_json, []);
  const findings = safeJsonParse(f.task_findings_json, []);
  const stagedLowConf = safeJsonParse(f.task_staged_low_conf_json, []);
  const scopeBoxes = safeJsonParse(f.task_scope_boxes, []);
  const scopeDocs = safeJsonParse(f.task_scope_docs, []);
  const frontier = safeJsonParse(f.task_frontier_json, []);
  const artifacts = safeJsonParse(f.task_artifacts_json, []);
  const stepIndex = Math.max(0, Math.min(steps.length, Math.trunc(Number(f.task_step_index ?? 0))));
  return {
    nuid: card.nuid,
    title: card.title,
    goal: String(f.task_goal ?? ''),
    mode,
    commitPolicy,
    status: String(f.task_status ?? 'planned'),
    steps,
    stepIndex,
    currentStep: steps[stepIndex] ?? 'done',
    slicesRun: Math.trunc(Number(f.task_slices_run ?? 0)),
    quietPasses: Math.trunc(Number(f.task_quiet_passes ?? 0)),
    lmCalls: Math.trunc(Number(f.task_lm_calls ?? 0)),
    scopeBoxes,
    scopeDocs,
    frontier,
    artifacts,
    rootArtifactNuid: f.task_root_artifact_nuid ? String(f.task_root_artifact_nuid) : null,
    findings,
    findingsSummary: String(f.task_findings_summary ?? ''),
    openGaps,
    stagedLowConf,
    lastBatchId: f.task_last_batch_id ? String(f.task_last_batch_id) : null,
    updatedAt: String(f.task_updated_at ?? ''),
  };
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
      const st = String(t.fields?.task_status ?? '');
      return st === 'running' || st === 'needs_input' || st === 'planned';
    });
    if (active) return active;
    return tasks.sort((a, b) => compareCodeUnit(String(b.fields?.task_updated_at ?? ''), String(a.fields?.task_updated_at ?? '')))[0];
  }
  const clean = String(ref).trim().toLowerCase();
  return (
    tasks.find((t) => t.nuid.toLowerCase() === clean) ??
    tasks.find((t) => t.title.toLowerCase().includes(clean) || String(t.fields?.task_goal ?? '').toLowerCase().includes(clean)) ??
    null
  );
}

function renderTaskLoreScript(view) {
  const status = view.status;
  const scopeLabel = view.scopeDocs.length > 0 ? view.scopeDocs.join(', ') : 'all visible cards';
  const findingsLines = view.findings.slice(0, 6).map(
    (f) => `  - [${f.confidenceMilli}/1000 ${f.commitTier}] ${f.label} (cards: ${f.sources.join(', ')})`,
  );
  const gapLines = view.openGaps.slice(0, 6).map((g) => `  - [TBD] ${g}`);
  return [
    `@TASK ${view.nuid}`,
    `goal: "${view.goal.replace(/"/g, "'")}"`,
    `mode: ${view.mode || 'investigate'} (${view.commitPolicy || 'commit'})`,
    `status: ${status}`,
    `scope: ${scopeLabel}`,
    `steps: [${view.steps.join(' -> ')}] (${view.stepIndex}/${view.steps.length})`,
    ...(view.findingsSummary ? ['', `Summary: ${view.findingsSummary}`] : []),
    ...(findingsLines.length > 0 ? ['', 'Findings:', ...findingsLines] : []),
    ...(gapLines.length > 0 ? ['', 'Open Gaps:', ...gapLines] : []),
  ].join('\n');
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
  const scopeBoxes = Array.isArray(explicitBoxes) ? explicitBoxes.filter((id) => world.cards.has(id)) : matched.boxNuids;
  const scopeDocs = Array.isArray(explicitDocs) ? explicitDocs : matched.sourceDocs;
  const taskMode = classifyTaskMode(cleanGoal, mode, scopeBoxes.length > 0 || scopeDocs.length > 0);
  const resolvedCommitPolicy =
    commitPolicy === 'stage' || commitPolicy === 'stage-only'
      ? 'stage'
      : commitPolicy === 'commit' || commitPolicy === 'auto-high-confidence'
        ? 'commit'
        : ctx.defaultCommitPolicy === 'stage-only'
          ? 'stage'
          : 'commit';
  const steps = buildTaskHtnPlan(cleanGoal, true, taskMode);
  const batchId = `task-create-${Date.now().toString(36)}`;
  const nuid = allocateNextNuid(world, 'ODIN', 'PRJ', `task ${cleanGoal.slice(0, 28)}`, 'SYD');
  const title = `Task: ${cleanGoal.slice(0, 44)}${cleanGoal.length > 44 ? '...' : ''}`;
  const nowIso = new Date().toISOString();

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
      fields: {
        task_id: nuid,
        task_goal: cleanGoal,
        task_mode: taskMode,
        task_commit_policy: resolvedCommitPolicy,
        task_status: 'running',
        task_scope_boxes: JSON.stringify(scopeBoxes),
        task_scope_docs: JSON.stringify(scopeDocs),
        task_steps_json: JSON.stringify(steps),
        task_step_index: '0',
        task_slices_run: '0',
        task_quiet_passes: '0',
        task_lm_calls: '0',
        task_frontier_json: '[]',
        task_artifacts_json: '[]',
        task_findings_json: '[]',
        task_findings_summary: '',
        task_open_gaps_json: '[]',
        task_staged_low_conf_json: '[]',
        task_last_batch_id: batchId,
        task_updated_at: nowIso,
        status: 'asserted',
        confidence_milli: '900',
      },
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

/** Resolves all visible cards & links belonging to a Task Card's Source Box / source_doc scope. */
export function gatherTaskScope(engine, world, taskView, { observer = 'creator:odin', role = 'creator', isSystemProtectedCard, isLexicalConceptCard }) {
  const visible = engine.queries.card.list({ worldId: 'default', observer, role });
  const visibleSet = new Set(visible.map((c) => c.nuid));

  const scopeBoxes = new Set(taskView.scopeBoxes);
  const scopeDocNorms = new Set(taskView.scopeDocs.map(normalizeSourceMatchKey).filter(Boolean));
  const hasExplicitScope = scopeBoxes.size > 0 || scopeDocNorms.size > 0;

  // Expand children of scoped boxes via parentPlaceNuid or part_of/contains
  const boxMembers = new Set(scopeBoxes);
  if (scopeBoxes.size > 0) {
    for (const c of visible) {
      if (c.parentPlaceNuid && scopeBoxes.has(c.parentPlaceNuid)) {
        boxMembers.add(c.nuid);
      }
    }
    for (const l of world.links) {
      const rel = l.relationshipType.trim().toLowerCase();
      if ((rel === 'part_of' && boxMembers.has(l.targetNuid)) || (rel === 'contains' && boxMembers.has(l.sourceNuid))) {
        const child = rel === 'part_of' ? l.sourceNuid : l.targetNuid;
        if (visibleSet.has(child)) boxMembers.add(child);
      }
    }
  }

  const scopedCards = [];
  for (const c of visible) {
    if (!c || c.deleted || isTaskCard(c)) continue;
    if (isSystemProtectedCard(c) || isLexicalConceptCard(c)) continue;
    if (!hasExplicitScope) {
      scopedCards.push(c);
      continue;
    }
    if (boxMembers.has(c.nuid)) {
      scopedCards.push(c);
      continue;
    }
    const docNorm = normalizeSourceMatchKey(c.fields?.source_doc ?? '');
    if (docNorm && scopeDocNorms.has(docNorm)) {
      scopedCards.push(c);
    }
  }

  const scopedIds = new Set(scopedCards.map((c) => c.nuid));
  const isAuthor = role === 'creator' || String(observer).startsWith('creator:');
  const scopedLinks = world.links.filter(
    (l) => (!l.isSecret || isAuthor) && scopedIds.has(l.sourceNuid) && scopedIds.has(l.targetNuid),
  );

  return { scopedCards, scopedLinks, scopedIds, hasExplicitScope };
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
  const { loopback, isChatInFlight, callRawLoopbackLm, isLoopbackEndpoint } = ctx;
  if (
    !autonomy.passiveLmEnabled ||
    lmUsedSoFar >= autonomy.passiveLmCapPerTask ||
    !loopback?.endpointUrl ||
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
        task_updated_at: new Date().toISOString(),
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
  const batchId = `task-slice-${Date.now().toString(36)}`;
  let mutatedVault = false;
  let commitOpsCount = 0;

  const { scopedCards, scopedLinks, scopedIds } = gatherTaskScope(engineOrState(state), world, view, {
    observer,
    role,
    isSystemProtectedCard,
    isLexicalConceptCard,
  });

  const stepName = view.steps[view.stepIndex] ?? 'synthesize_findings';
  let nextStepIndex = view.stepIndex;
  let nextStatus = view.status === 'planned' ? 'running' : view.status;
  let nextQuiet = view.quietPasses;
  let nextLmCalls = view.lmCalls;
  const openGaps = new Set(view.openGaps);
  let findings = [...view.findings];
  let findingsSummary = view.findingsSummary;
  const stagedLowConf = [...view.stagedLowConf];
  const extraCandidates = safeJsonParse(taskCard.fields?.task_extra_claims_json, []);
  const orderingChains = safeJsonParse(taskCard.fields?.task_chains_json, []);
  let frontier = Array.isArray(view.frontier) ? view.frontier.map((x) => ({ ...x })) : [];
  const artifacts = Array.isArray(view.artifacts) ? [...view.artifacts] : [];
  let rootArtifactNuid = view.rootArtifactNuid;

  const canUseBackgroundLm = () =>
    Boolean(
      autonomy.passiveLmEnabled &&
      nextLmCalls < autonomy.passiveLmCapPerTask &&
      ctx.callRawLoopbackLm &&
      ctx.loopback?.endpointUrl &&
      ctx.isLoopbackEndpoint?.(ctx.loopback.endpointUrl) &&
      !ctx.isChatInFlight?.(),
    );

  if (stepName === 'decompose_curriculum' || stepName === 'architect_blueprint') {
    const topicLabel = stripGoalPrefixForLabel(view.goal).slice(0, 48);
    if (!rootArtifactNuid || !world.cards.has(rootArtifactNuid)) {
      const existingRoot = findExistingVaultCardByTitle(world, topicLabel);
      if (existingRoot) {
        rootArtifactNuid = existingRoot.nuid;
      } else {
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
      if (!hasDuplicateLink(world, taskCard.nuid, rootArtifactNuid, 'contains', 'forward', 'compositional')) {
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
      if (!artifacts.includes(rootArtifactNuid)) artifacts.push(rootArtifactNuid);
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

    findingsSummary = `Planned ${frontier.length} sub-topic/entity slot(s) under "${topicLabel}" (policy=${view.commitPolicy}).`;
    nextStepIndex = Math.min(view.steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', stepName, `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'scout_and_materialize' || stepName === 'populate_entities_and_lore') {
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

      // Sigrún verification: skip empty or duplicate card titles
      const existingDup = findExistingVaultCardByTitle(world, item.title);
      if (existingDup) {
        if (!artifacts.includes(existingDup.nuid)) artifacts.push(existingDup.nuid);
        item.done = true;
        continue;
      }

      if (view.commitPolicy === 'stage') {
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

    findingsSummary =
      view.commitPolicy === 'stage'
        ? `Staged ${stagedThisSlice} card(s) for review (${remainingCount} frontier slot(s) remaining).`
        : `Materialized ${builtThisSlice} provisional card(s) (${artifacts.length} total, ${remainingCount} remaining).`;
    if (remainingCount === 0) {
      nextStepIndex = Math.min(view.steps.length - 1, view.stepIndex + 1);
    }
    recordTrace('Norn Task', stepName, `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'queue_curiosity_and_link' || stepName === 'valkyrie_consistency_audit') {
    let repairedLinks = 0;
    let harvestedWhispers = 0;
    const artifactCards = artifacts.map((id) => world.cards.get(id)).filter((c) => c && !c.deleted);
    const anchorTarget = rootArtifactNuid && world.cards.has(rootArtifactNuid) ? rootArtifactNuid : taskCard.nuid;

    for (const c of artifactCards) {
      if (c.nuid !== anchorTarget && !hasDuplicateLink(world, c.nuid, anchorTarget, 'part_of', 'forward', 'compositional')) {
        const hasAnyAnchor = world.links.some(
          (l) => (l.sourceNuid === c.nuid && l.targetNuid === anchorTarget) || (l.targetNuid === c.nuid && l.sourceNuid === anchorTarget),
        );
        if (!hasAnyAnchor) {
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
          repairedLinks += 1;
          commitOpsCount += 1;
        }
      }
      if (harvestedWhispers < 3 && ctx.harvestWhispersFromText && c.content) {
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
          commitTier: 'provisional',
          sources: [c.nuid],
          contradictions: [],
          claimText: String(c.content ?? '').slice(0, 240),
        }));
    }

    findingsSummary = `Organ audit complete: ${artifactCards.length} artifact(s), +${repairedLinks} repaired link(s), +${harvestedWhispers} curiosity whisper(s).`;
    nextStepIndex = Math.min(view.steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', stepName, `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'scope_and_audit_cards') {
    const audit = auditCardSubgraph(scopedCards, scopedLinks);
    for (const g of audit.gaps) openGaps.add(g);
    findingsSummary = `Audited ${audit.cardCount} scoped card(s), ${audit.linkCount} link(s), ${audit.passageCardCount} passage(s).`;
    nextStepIndex = Math.min(view.steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', 'audit', `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'enrich_card_graph') {
    // Index visible scoped non-hub entities for Textacy SVO & card prose link mining
    const entityByTitle = new Map();
    for (const c of scopedCards) {
      if (c.sig === 'REF' || c.sig === 'SEC' || c.sig === 'CHP') continue;
      entityByTitle.set(c.title.trim().toLowerCase(), c);
    }

    let minedLinks = 0;
    const cardsToScan = scopedCards.filter(
      (c) =>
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
        const rel = String(svo.predicate ?? 'related_to').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'related_to';
        if (hasDuplicateLink(world, s.nuid, o.nuid, rel, 'forward', 'associative')) continue;

        const conf = 520; // deterministic Textacy SVO -> provisional tier by default so it refines safely
        if (conf >= autonomy.autoCommitProvisionalMilli) {
          const statusLabel = conf >= autonomy.autoCommitAssertedMilli ? 'asserted' : 'provisional';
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
      if (!lmTriedThisSlice && (card.sig === 'SEC' || card.content.length >= 160)) {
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
    nextStepIndex = Math.min(view.steps.length - 1, view.stepIndex + 1);
  } else if (stepName === 'discover_graph_structure') {
    const clusters = clusterCardThreads(scopedCards, scopedLinks);
    const ordering = inferPartialOrdering(scopedCards, scopedLinks, { trustSectionIndex: false });
    let orderLinks = 0;

    for (const ch of ordering.chains) {
      for (const edge of ch.edges) {
        if (hasDuplicateLink(world, edge.fromNuid, edge.toNuid, 'precedes', 'forward', 'causal')) continue;
        if (edge.confidenceMilli >= autonomy.autoCommitProvisionalMilli) {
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
    nextStepIndex = Math.min(view.steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', 'structure', `${taskCard.nuid}: ${findingsSummary}`);
  } else if (stepName === 'hypothesis_tournament') {
    const scopeBoxTitles = view.scopeBoxes
      .map((id) => world.cards.get(id)?.title)
      .filter(Boolean);
    const tourn = runHypothesisTournament(state.engine, {
      scopeRootNuids: view.scopeBoxes,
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
      const entry = {
        label: sc.hypothesis.label,
        confidenceMilli: sc.confidenceMilli,
        commitTier: sc.commitTier,
        sources: sc.supports.map((s) => s.cardNuid),
        contradictions: sc.contradictions.map((c) => `${c.cardNuid}: ${c.reason}`),
        claimText: sc.hypothesis.claimText,
      };
      if (sc.commitTier === 'staged_low_confidence') {
        if (!stagedLowConf.some((x) => x.label === entry.label)) {
          stagedLowConf.push({
            kind: 'finding',
            label: entry.label,
            confidenceMilli: entry.confidenceMilli,
            reason: entry.contradictions[0] ?? sc.supports[0]?.reason ?? 'Low confidence conclusion',
            sources: entry.sources,
          });
        }
      } else {
        newFindings.push(entry);
        for (const s of sc.supports.slice(0, 3)) {
          if (world.cards.has(s.cardNuid) && !hasDuplicateLink(world, s.cardNuid, taskCard.nuid, 'evidence_of', 'forward', 'associative')) {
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
      findingsSummary = `Only low-confidence or contested candidates found (${stagedLowConf.length} staged for review).`;
    } else {
      findingsSummary = `No grounded conclusions matched "${view.goal}" across ${scopedCards.length} scoped card(s).`;
    }
    nextStepIndex = Math.min(view.steps.length - 1, view.stepIndex + 1);
    recordTrace('Norn Task', 'tournament', `${taskCard.nuid}: ${findingsSummary}`);
  } else {
    // synthesize_findings
    const hasFindings = findings.length > 0;
    const hasLowConfOnly = !hasFindings && stagedLowConf.length > 0;
    if (hasFindings) {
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
    } else if (hasLowConfOnly) {
      nextStatus = 'needs_input';
    } else {
      nextQuiet += 1;
      nextStatus = 'completed';
    }
    recordTrace('Norn Task', nextStatus, `${taskCard.nuid}: finalized task (${nextStatus}).`);
  }

  const nextSlicesRun = view.slicesRun + 1;
  const sliceCap =
    ctx.queueManaged && view.mode !== 'investigate'
      ? Math.max(autonomy.maxIdleSlicesPerTask, 24)
      : autonomy.maxIdleSlicesPerTask;
  if (nextStatus === 'running' && nextSlicesRun >= sliceCap) {
    nextStatus = 'paused';
  }

  const updatedView = {
    nuid: taskCard.nuid,
    goal: view.goal,
    mode: view.mode,
    commitPolicy: view.commitPolicy,
    status: nextStatus,
    scopeBoxes: view.scopeBoxes,
    scopeDocs: view.scopeDocs,
    steps: view.steps,
    stepIndex: nextStepIndex,
    findings,
    findingsSummary,
    openGaps: Array.from(openGaps).slice(0, 12),
  };

  updateTaskCardFields(
    state,
    world,
    taskCard.nuid,
    observer,
    commitOpsCount > 0 ? batchId : undefined,
    {
      task_status: nextStatus,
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
  const nextView = { ...view, status: nextStatus };
  updateTaskCardFields(state, world, taskCard.nuid, observer, undefined, { task_status: nextStatus }, nextView);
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

  const batchId = `task-approve-${Date.now().toString(36)}`;
  let applied = 0;
  const nextFindings = [...view.findings];
  const nextArtifacts = Array.isArray(view.artifacts) ? [...view.artifacts] : [];

  for (const item of view.stagedLowConf) {
    if (item.kind === 'card' && item.title && allocateNextNuid) {
      const existing = findExistingVaultCardByTitle(world, item.title);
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
  const batchId = `cross-box-${Date.now().toString(36)}`;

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
