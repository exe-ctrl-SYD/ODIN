// @target: /packages/core/src/tags/tagActionBehaviors.ts [new file] | @lang: typescript | @theory: Behavior Trees, Tag-Driven Affordances & Data-Oriented Design
// @intent: Attach dynamic sets of smart @ACT actions and deterministic Behavior Trees directly to tags (e.g. #archer, #researcher, #engineer, #medic, #guard, #powered) so any entity or card inherits multi-action behavior trees dynamically.

import { deriveEverydayActionBlockers } from '../cognition/everydayExtensions';
import { compareCodeUnit } from '../kernel/fixedMath';
import { MILO_BATCH_1_BUNDLES } from './packs/miloBatch1';
import { VOID_RND_WAVE1_BUNDLES } from './packs/voidRndSystems';

export type ActionRiskTier =
  | 'read_only'
  | 'stage_proposal'
  | 'confirm_required'
  | 'privacy_restricted';

export type ActionPrivacyBoundary = 'public' | 'private' | 'sealed';

export interface ActionSafetyMeta {
  readonly riskTier: ActionRiskTier;
  readonly requiresConfirm: boolean;
  readonly privacyBoundary: ActionPrivacyBoundary;
  readonly packId?: string;
}

export interface InferredTagMeta {
  readonly tag: string;
  readonly inferred: true;
  readonly ruleId: string;
  readonly triggerHash: string;
  readonly evaluatedAtTick: number;
  readonly packId?: string;
}

export interface ActionBlockedReceipt {
  readonly actionId: string;
  readonly label: string;
  readonly source: 'tag_behavior' | 'smart_action' | 'action_registry' | 'card_affordance';
  readonly blockedBy: readonly string[];
  readonly missingFacts: readonly string[];
  readonly reason: string;
  readonly packId?: string;
}

function hasNonEmptyEffects(effects: unknown): boolean {
  if (!effects) return false;
  if (Array.isArray(effects)) return effects.length > 0;
  if (typeof effects === 'object') return Object.keys(effects as Record<string, unknown>).length > 0;
  return false;
}

const VALID_ACTION_RISK_TIERS = new Set<string>([
  'read_only',
  'stage_proposal',
  'confirm_required',
  'privacy_restricted',
]);

const VALID_ACTION_PRIVACY_BOUNDARIES = new Set<string>([
  'public',
  'private',
  'sealed',
]);

/**
 * Resolves action safety metadata with fail-closed defaults:
 * - rejects unknown `riskTier` or `privacyBoundary` values;
 * - missing `riskTier` defaults to `confirm_required` when effects are non-empty,
 *   and `read_only` only when effects are empty;
 * - `confirm_required` and `privacy_restricted` ALWAYS enforce `requiresConfirm: true`
 *   even if a caller passes `requiresConfirm: false`.
 */
export function resolveActionSafetyMeta(spec: {
  readonly safety?: Partial<ActionSafetyMeta>;
  readonly effects?: unknown;
  readonly privacyBoundary?: ActionPrivacyBoundary;
  readonly packId?: string;
}): ActionSafetyMeta {
  const s = spec.safety;
  if (s?.riskTier !== undefined && !VALID_ACTION_RISK_TIERS.has(String(s.riskTier))) {
    throw new Error(`Invalid ActionRiskTier "${String(s.riskTier)}"`);
  }
  const rawBoundary = s?.privacyBoundary ?? spec.privacyBoundary;
  if (rawBoundary !== undefined && !VALID_ACTION_PRIVACY_BOUNDARIES.has(String(rawBoundary))) {
    throw new Error(`Invalid ActionPrivacyBoundary "${String(rawBoundary)}"`);
  }
  const riskTier: ActionRiskTier =
    s?.riskTier ?? (hasNonEmptyEffects(spec.effects) ? 'confirm_required' : 'read_only');
  const mustConfirm = riskTier === 'confirm_required' || riskTier === 'privacy_restricted';
  const requiresConfirm = mustConfirm ? true : Boolean(s?.requiresConfirm);
  const privacyBoundary: ActionPrivacyBoundary = rawBoundary ?? 'public';
  const packId = s?.packId ?? spec.packId;
  return {
    riskTier,
    requiresConfirm,
    privacyBoundary,
    ...(packId ? { packId } : {}),
  };
}

export type BtConditionOp = '<' | '<=' | '>' | '>=' | '==' | '!=' | 'truthy' | 'falsy';

export type BehaviorTreeNode =
  | {
      readonly kind: 'selector';
      readonly id: string;
      readonly children: readonly BehaviorTreeNode[];
    }
  | {
      readonly kind: 'sequence';
      readonly id: string;
      readonly children: readonly BehaviorTreeNode[];
    }
  | {
      readonly kind: 'condition';
      readonly id: string;
      readonly key: string;
      readonly op: BtConditionOp;
      readonly value?: number | string | boolean;
    }
  | {
      readonly kind: 'action';
      readonly id: string;
      readonly actionId: string;
      readonly label: string;
      readonly cost?: number;
      readonly preconditions?: Readonly<Record<string, boolean | number | string>>;
      readonly effects?: Readonly<Record<string, boolean | number | string>>;
    }
  | {
      readonly kind: 'inverter';
      readonly id: string;
      readonly child: BehaviorTreeNode;
    };

export interface TagActionSpec {
  readonly actionId: string;
  readonly label: string;
  readonly category: string;
  readonly cost: number;
  readonly preconditions: Readonly<Record<string, boolean | number | string>>;
  readonly effects: Readonly<Record<string, boolean | number | string>>;
  readonly requiredLinkAxes?: readonly string[];
  readonly blockedBy?: readonly string[];
  readonly description: string;
  readonly safety?: ActionSafetyMeta;
  readonly durationMinutes?: number;
  readonly requiresVehicle?: boolean;
  readonly requiresNetwork?: boolean;
  readonly energyCostMilli?: number;
  readonly constraintTags?: readonly string[];
}

export interface PrunedTagActionsResult {
  readonly allowed: TagActionSpec[];
  readonly pruned: Array<{ action: TagActionSpec; blockedBy: string[] }>;
}

function normalizeBlockerToken(raw: string): string {
  return String(raw ?? '').trim().toLowerCase().replace(/^#/, '');
}

function deriveBlockersForTagAction(action: TagActionSpec): string[] {
  const hasEverydayMeta =
    action.durationMinutes !== undefined ||
    action.requiresVehicle !== undefined ||
    action.requiresNetwork !== undefined ||
    action.energyCostMilli !== undefined ||
    (action.constraintTags !== undefined && action.constraintTags.length > 0);
  if (!hasEverydayMeta) {
    return Array.from(
      new Set((action.blockedBy ?? []).map(normalizeBlockerToken).filter(Boolean)),
    ).sort(compareCodeUnit);
  }
  const derived = deriveEverydayActionBlockers({
    id: action.actionId,
    cost: action.cost,
    preconditions: [],
    effects: [],
    blockedBy: action.blockedBy,
    durationMinutes: action.durationMinutes,
    requiresVehicle: action.requiresVehicle,
    requiresNetwork: action.requiresNetwork,
    energyCostMilli: action.energyCostMilli,
    constraintTags: action.constraintTags,
  });
  return Array.from(new Set(derived.map(normalizeBlockerToken).filter(Boolean))).sort(compareCodeUnit);
}

/**
 * Prunes actions whose explicit or everyday-derived `blockedBy` constraints match any active
 * blocker token (e.g. `one_arm` prunes `operate_two_handed`, `car_in_shop` prunes `drive_errand`).
 */
export function pruneBlockedTagActions(
  actions: readonly TagActionSpec[],
  activeBlockers: readonly string[],
): PrunedTagActionsResult {
  const blockerSet = new Set(activeBlockers.map(normalizeBlockerToken).filter(Boolean));
  if (blockerSet.size === 0) {
    return { allowed: [...actions], pruned: [] };
  }
  const allowed: TagActionSpec[] = [];
  const pruned: Array<{ action: TagActionSpec; blockedBy: string[] }> = [];
  for (const action of actions) {
    const matched = deriveBlockersForTagAction(action)
      .filter((b) => b && blockerSet.has(b));
    if (matched.length > 0) {
      pruned.push({ action, blockedBy: matched.sort(compareCodeUnit) });
    } else {
      allowed.push(action);
    }
  }
  return { allowed, pruned };
}

export interface TagBehaviorBundle {
  readonly tag: string;
  readonly domain: string;
  readonly summary: string;
  readonly actions: readonly TagActionSpec[];
  readonly tree: BehaviorTreeNode;
  readonly packId?: string;
  readonly wave?: 1 | 2;
}

export interface BehaviorTreeEvalResult {
  readonly status: 'success' | 'failure' | 'running';
  readonly selectedActionId: string | null;
  readonly selectedLabel: string | null;
  readonly trace: readonly string[];
}

export interface TagBehaviorTickResult {
  readonly matchedTags: readonly string[];
  readonly selectedTag: string | null;
  readonly selectedActionId: string | null;
  readonly selectedLabel: string | null;
  readonly status: 'success' | 'failure' | 'running';
  readonly trace: readonly string[];
  readonly unlockedActions: readonly TagActionSpec[];
  readonly prunedActions?: readonly ActionBlockedReceipt[];
  readonly enabledPacks?: readonly string[];
  readonly activePackDigest?: string;
}

function normalizeTagKey(rawTag: string): string {
  const clean = String(rawTag ?? '').trim().toLowerCase();
  if (!clean) return '';
  return clean.startsWith('#') ? clean : `#${clean}`;
}

function evalConditionOp(actual: unknown, op: BtConditionOp, expected?: number | string | boolean): boolean {
  if (op === 'truthy') return Boolean(actual);
  if (op === 'falsy') return !actual;
  if (op === '==' || op === '!=') {
    const eq = actual === expected;
    return op === '==' ? eq : !eq;
  }
  const numActual = typeof actual === 'number' ? actual : Number(actual);
  const numExp = typeof expected === 'number' ? expected : Number(expected);
  if (!Number.isFinite(numActual) || !Number.isFinite(numExp)) return false;
  if (op === '<') return numActual < numExp;
  if (op === '<=') return numActual <= numExp;
  if (op === '>') return numActual > numExp;
  if (op === '>=') return numActual >= numExp;
  return false;
}

/**
 * Deterministically evaluates a BehaviorTreeNode against a plain context dictionary.
 */
export function evaluateBehaviorTree(
  node: BehaviorTreeNode,
  context: Readonly<Record<string, unknown>> = {},
): BehaviorTreeEvalResult {
  const trace: string[] = [];

  const step = (cur: BehaviorTreeNode): { status: 'success' | 'failure' | 'running'; actionId: string | null; label: string | null } => {
    if (cur.kind === 'condition') {
      const val = Object.prototype.hasOwnProperty.call(context, cur.key) ? context[cur.key] : undefined;
      const ok = evalConditionOp(val, cur.op, cur.value);
      trace.push(`cond:${cur.id}=${ok ? 'true' : 'false'}`);
      return { status: ok ? 'success' : 'failure', actionId: null, label: null };
    }

    if (cur.kind === 'action') {
      trace.push(`act:${cur.actionId}`);
      return { status: 'success', actionId: cur.actionId, label: cur.label };
    }

    if (cur.kind === 'inverter') {
      const inner = step(cur.child);
      const flipped = inner.status === 'success' ? 'failure' : inner.status === 'failure' ? 'success' : 'running';
      trace.push(`inv:${cur.id}=${flipped}`);
      return { status: flipped, actionId: flipped === 'success' ? inner.actionId : null, label: flipped === 'success' ? inner.label : null };
    }

    if (cur.kind === 'sequence') {
      let lastActionId: string | null = null;
      let lastLabel: string | null = null;
      for (const child of cur.children) {
        const res = step(child);
        if (res.status !== 'success') {
          trace.push(`seq:${cur.id}=fail`);
          return { status: res.status, actionId: null, label: null };
        }
        if (res.actionId) {
          lastActionId = res.actionId;
          lastLabel = res.label;
        }
      }
      trace.push(`seq:${cur.id}=ok`);
      return { status: 'success', actionId: lastActionId, label: lastLabel };
    }

    // selector
    for (const child of cur.children) {
      const res = step(child);
      if (res.status !== 'failure') {
        trace.push(`sel:${cur.id}=${res.status}`);
        return res;
      }
    }
    trace.push(`sel:${cur.id}=fail`);
    return { status: 'failure', actionId: null, label: null };
  };

  const out = step(node);
  return {
    status: out.status,
    selectedActionId: out.actionId,
    selectedLabel: out.label,
    trace,
  };
}

function act(
  actionId: string,
  label: string,
  category: string,
  cost: number,
  description: string,
  preconditions: Readonly<Record<string, boolean | number | string>> = {},
  effects: Readonly<Record<string, boolean | number | string>> = {},
  requiredLinkAxes?: readonly string[],
  blockedBy?: readonly string[],
): TagActionSpec {
  return {
    actionId,
    label,
    category,
    cost,
    preconditions,
    effects,
    ...(requiredLinkAxes ? { requiredLinkAxes } : {}),
    ...(blockedBy && blockedBy.length > 0 ? { blockedBy } : {}),
    description,
  };
}

export const DEFAULT_TAG_BEHAVIOR_BUNDLES: readonly TagBehaviorBundle[] = [
  {
    tag: '#archer',
    domain: 'tactical',
    summary: 'Ranged skirmisher: manages quiver ammo, kites melee threats, claims high ground, and looses volleys.',
    actions: [
      act('@ACT:check_quiver', 'Check Quiver / Restock Arrows', 'logistics', 1, 'Verify or replenish arrow supply before engaging.', {}, { has_ammo: true, ammo: 12 }, ['compositional']),
      act('@ACT:kite_and_reposition', 'Kite & Reposition', 'mobility', 1, 'Break melee engagement and restore optimal bow range.', { has_threat_close: true }, { distance_safe: true }, ['spatial']),
      act('@ACT:take_high_ground', 'Claim High Ground', 'positioning', 2, 'Move to elevated vantage for unobstructed line of sight.', { high_ground_available: true }, { has_high_ground: true, has_los: true }, ['spatial']),
      act('@ACT:nock_arrow', 'Nock & Sight Arrow', 'preparation', 1, 'Prepare arrow and acquire target telemetry.', { has_ammo: true }, { arrow_nocked: true }),
      act('@ACT:loose_volley', 'Loose Aimed Volley', 'offensive', 2, 'Fire aimed ranged volley at target.', { has_ammo: true, has_los: true }, { target_suppressed: true }, ['causal']),
      act('@ACT:suppressing_fire', 'Covering / Suppressing Fire', 'support', 2, 'Pin enemy advance with area denial shots.', { has_ammo: true }, { lane_denied: true }, ['causal']),
    ],
    tree: {
      kind: 'selector',
      id: 'archer_root',
      children: [
        {
          kind: 'sequence',
          id: 'archer_reload_seq',
          children: [
            {
              kind: 'selector',
              id: 'no_ammo_or_empty',
              children: [
                { kind: 'condition', id: 'no_ammo', key: 'ammo', op: '<=', value: 0 },
                { kind: 'condition', id: 'has_ammo_false', key: 'has_ammo', op: '==', value: false },
              ],
            },
            { kind: 'action', id: 'act_quiver', actionId: '@ACT:check_quiver', label: 'Check Quiver / Restock Arrows' },
          ],
        },
        {
          kind: 'sequence',
          id: 'archer_kite_seq',
          children: [
            { kind: 'condition', id: 'too_close', key: 'distance', op: '<', value: 10 },
            { kind: 'action', id: 'act_kite', actionId: '@ACT:kite_and_reposition', label: 'Kite & Reposition' },
          ],
        },
        {
          kind: 'sequence',
          id: 'archer_vantage_seq',
          children: [
            { kind: 'condition', id: 'vantage_open', key: 'high_ground_available', op: 'truthy' },
            { kind: 'condition', id: 'not_on_vantage', key: 'has_high_ground', op: 'falsy' },
            { kind: 'action', id: 'act_high', actionId: '@ACT:take_high_ground', label: 'Claim High Ground' },
          ],
        },
        {
          kind: 'sequence',
          id: 'archer_volley_seq',
          children: [
            { kind: 'condition', id: 'los_ok', key: 'has_los', op: 'truthy' },
            { kind: 'action', id: 'act_volley', actionId: '@ACT:loose_volley', label: 'Loose Aimed Volley' },
          ],
        },
        { kind: 'action', id: 'act_suppress', actionId: '@ACT:suppressing_fire', label: 'Covering / Suppressing Fire' },
      ],
    },
  },
  {
    tag: '#guard',
    domain: 'tactical',
    summary: 'Perimeter defender: patrols checkpoints, challenges unknown entrants, holds chokepoints, and raises alarms.',
    actions: [
      act('@ACT:raise_alarm', 'Raise Perimeter Alarm', 'alert', 1, 'Alert allied watchers of confirmed breach.', { threat_detected: true }, { alarm_raised: true }, ['causal']),
      act('@ACT:hold_chokepoint', 'Hold Chokepoint', 'defense', 2, 'Anchor narrow passage to block passage.', { chokepoint_present: true }, { lane_blocked: true }, ['spatial']),
      act('@ACT:challenge_intruder', 'Challenge & Verify Identity', 'social', 1, 'Demand credentials before escalating force.', {}, { identity_checked: true }, ['scope']),
      act('@ACT:patrol_perimeter', 'Patrol Perimeter', 'patrol', 1, 'Sweep assigned boundary and check seals.', {}, { perimeter_scanned: true }, ['spatial']),
      act('@ACT:escort_vip', 'Escort Protected Target', 'protection', 2, 'Shadow and shield assigned charge.', {}, { target_protected: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'guard_root',
      children: [
        {
          kind: 'sequence',
          id: 'guard_alarm',
          children: [
            { kind: 'condition', id: 'breach_seen', key: 'breach_confirmed', op: 'truthy' },
            { kind: 'action', id: 'act_alarm', actionId: '@ACT:raise_alarm', label: 'Raise Perimeter Alarm' },
          ],
        },
        {
          kind: 'sequence',
          id: 'guard_choke',
          children: [
            { kind: 'condition', id: 'threat_high', key: 'threat', op: '>=', value: 60 },
            { kind: 'action', id: 'act_hold', actionId: '@ACT:hold_chokepoint', label: 'Hold Chokepoint' },
          ],
        },
        {
          kind: 'sequence',
          id: 'guard_challenge',
          children: [
            { kind: 'condition', id: 'unknown_near', key: 'unknown_contact', op: 'truthy' },
            { kind: 'action', id: 'act_chal', actionId: '@ACT:challenge_intruder', label: 'Challenge & Verify Identity' },
          ],
        },
        { kind: 'action', id: 'act_patrol', actionId: '@ACT:patrol_perimeter', label: 'Patrol Perimeter' },
      ],
    },
  },
  {
    tag: '#medic',
    domain: 'medical',
    summary: 'Field responder: triages casualties, stabilizes critical wounds, neutralizes toxins, and coordinates evacuation.',
    actions: [
      act('@ACT:stabilize_critical', 'Stabilize Critical Casualty', 'emergency', 2, 'Stop hemorrhage or shock immediately.', { critical_patient: true }, { patient_stabilized: true }),
      act('@ACT:brew_antidote', 'Prepare Antidote / Counteragent', 'treatment', 2, 'Counteract identified toxin or venom.', { toxin_present: true }, { toxin_neutralized: true }, ['compositional']),
      act('@ACT:triage_wounded', 'Triage Casualties', 'assessment', 1, 'Prioritize patients by severity.', {}, { triage_complete: true }),
      act('@ACT:apply_first_aid', 'Apply First Aid', 'treatment', 1, 'Treat minor wounds and restore stability.', {}, { health_restored: true }),
      act('@ACT:evacuate_patient', 'Evacuate to Safe Zone', 'logistics', 2, 'Relocate immobilized patient out of hazard.', { in_hazard: true }, { patient_safe: true }, ['spatial']),
    ],
    tree: {
      kind: 'selector',
      id: 'medic_root',
      children: [
        {
          kind: 'sequence',
          id: 'medic_crit',
          children: [
            { kind: 'condition', id: 'crit_patient', key: 'patient_health', op: '<=', value: 25 },
            { kind: 'action', id: 'act_stab', actionId: '@ACT:stabilize_critical', label: 'Stabilize Critical Casualty' },
          ],
        },
        {
          kind: 'sequence',
          id: 'medic_toxin',
          children: [
            { kind: 'condition', id: 'has_toxin', key: 'poisoned', op: 'truthy' },
            { kind: 'action', id: 'act_anti', actionId: '@ACT:brew_antidote', label: 'Prepare Antidote / Counteragent' },
          ],
        },
        { kind: 'action', id: 'act_aid', actionId: '@ACT:apply_first_aid', label: 'Apply First Aid' },
      ],
    },
  },
  {
    tag: '#scout',
    domain: 'reconnaissance',
    summary: 'Forward observer: surveys terrain, marks hazards, tracks trails, and relays verified intel.',
    actions: [
      act('@ACT:evade_patrol', 'Evade Hostile Patrol', 'stealth', 1, 'Break line of sight when outnumbered.', { spotted: true }, { concealed: true }),
      act('@ACT:mark_hazard', 'Mark Spatial Hazard', 'recon', 1, 'Annotate trap, chasm, or toxic zone on map.', { hazard_detected: true }, { hazard_mapped: true }, ['spatial']),
      act('@ACT:track_trail', 'Track Movement Trail', 'investigation', 2, 'Follow recent footprints or transit traces.', {}, { trail_resolved: true }, ['spatial']),
      act('@ACT:recon_area', 'Survey & Map Area', 'recon', 1, 'Reveal connected exits and entities.', {}, { area_mapped: true }, ['spatial']),
      act('@ACT:report_intel', 'Relay Grounded Intel', 'communication', 1, 'Commit observed facts to shared memory.', {}, { intel_shared: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'scout_root',
      children: [
        {
          kind: 'sequence',
          id: 'scout_evade',
          children: [
            { kind: 'condition', id: 'is_spotted', key: 'spotted', op: 'truthy' },
            { kind: 'action', id: 'act_evade', actionId: '@ACT:evade_patrol', label: 'Evade Hostile Patrol' },
          ],
        },
        {
          kind: 'sequence',
          id: 'scout_hazard',
          children: [
            { kind: 'condition', id: 'hazard_seen', key: 'hazard_detected', op: 'truthy' },
            { kind: 'action', id: 'act_mark', actionId: '@ACT:mark_hazard', label: 'Mark Spatial Hazard' },
          ],
        },
        { kind: 'action', id: 'act_recon', actionId: '@ACT:recon_area', label: 'Survey & Map Area' },
      ],
    },
  },
  {
    tag: '#researcher',
    domain: 'knowledge',
    summary: 'Scholar & synthesizer: collects primary sources, cross-references claims, verifies citations, and drafts syntheses.',
    actions: [
      act('@ACT:verify_citation', 'Verify Primary Citation', 'epistemic', 1, 'Check claim provenance against stored spans.', { uncited_claim: true }, { citation_verified: true }),
      act('@ACT:cross_reference', 'Cross-Reference Independent Sources', 'analysis', 2, 'Compare evidence across independent source documents.', {}, { sources_compared: true }),
      act('@ACT:gather_sources', 'Gather Relevant Sources', 'retrieval', 1, 'Collect matching cards and passages from memory.', {}, { sources_gathered: true }),
      act('@ACT:formulate_hypothesis', 'Formulate Testable Hypothesis', 'synthesis', 2, 'Draft falsifiable link or thesis candidate.', {}, { hypothesis_staged: true }),
      act('@ACT:publish_synthesis', 'Stage Verified Synthesis', 'synthesis', 3, 'Promote verified synthesis into review queue.', { citation_verified: true }, { synthesis_published: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'researcher_root',
      children: [
        {
          kind: 'sequence',
          id: 'res_cite',
          children: [
            { kind: 'condition', id: 'needs_cite', key: 'uncited_claims', op: '>', value: 0 },
            { kind: 'action', id: 'act_cite', actionId: '@ACT:verify_citation', label: 'Verify Primary Citation' },
          ],
        },
        {
          kind: 'sequence',
          id: 'res_cross',
          children: [
            { kind: 'condition', id: 'has_sources', key: 'source_count', op: '>=', value: 2 },
            { kind: 'action', id: 'act_cross', actionId: '@ACT:cross_reference', label: 'Cross-Reference Independent Sources' },
          ],
        },
        { kind: 'action', id: 'act_gather', actionId: '@ACT:gather_sources', label: 'Gather Relevant Sources' },
      ],
    },
  },
  {
    tag: '#investigator',
    domain: 'knowledge',
    summary: 'Mystery & root-cause detective: inspects clues, checks alibis, reconstructs timelines, and exposes contradictions.',
    actions: [
      act('@ACT:expose_contradiction', 'Expose Contradiction', 'verification', 1, 'Flag conflicting testimonies or timeline impossibilities.', { conflict_found: true }, { contradiction_logged: true }, ['causal']),
      act('@ACT:check_alibi', 'Verify Alibi & Co-Location', 'verification', 2, 'Test whether subject could occupy claimed location at tick T.', {}, { alibi_checked: true }, ['spatial']),
      act('@ACT:reconstruct_timeline', 'Reconstruct Causal Timeline', 'analysis', 2, 'Order events by precedes/follows causal links.', {}, { timeline_ordered: true }, ['causal']),
      act('@ACT:interview_witness', 'Question Witness', 'inquiry', 1, 'Elicit new testimony scoped by observer knowledge.', {}, { testimony_recorded: true }, ['scope']),
      act('@ACT:inspect_clue', 'Inspect Physical Clue', 'inquiry', 1, 'Examine object properties, material, and provenance.', {}, { clue_examined: true }, ['compositional']),
    ],
    tree: {
      kind: 'selector',
      id: 'inv_root',
      children: [
        {
          kind: 'sequence',
          id: 'inv_contra',
          children: [
            { kind: 'condition', id: 'contra_present', key: 'contradictions', op: '>', value: 0 },
            { kind: 'action', id: 'act_contra', actionId: '@ACT:expose_contradiction', label: 'Expose Contradiction' },
          ],
        },
        {
          kind: 'sequence',
          id: 'inv_timeline',
          children: [
            { kind: 'condition', id: 'has_events', key: 'event_count', op: '>=', value: 2 },
            { kind: 'action', id: 'act_tl', actionId: '@ACT:reconstruct_timeline', label: 'Reconstruct Causal Timeline' },
          ],
        },
        { kind: 'action', id: 'act_clue', actionId: '@ACT:inspect_clue', label: 'Inspect Physical Clue' },
      ],
    },
  },
  {
    tag: '#engineer',
    domain: 'engineering',
    summary: 'Systems maintainer: diagnoses faults, traces dependencies, patches components, and runs stress tests.',
    actions: [
      act('@ACT:diagnose_fault', 'Diagnose Fault Root Cause', 'diagnostics', 1, 'Isolate failing node or broken link.', { fault_active: true }, { fault_isolated: true }, ['causal']),
      act('@ACT:trace_dependency', 'Trace Dependency Graph', 'analysis', 1, 'Walk requires/powered_by/depends_on edges.', {}, { dependencies_mapped: true }, ['causal']),
      act('@ACT:patch_component', 'Patch / Replace Component', 'repair', 2, 'Restore degraded subsystem.', { fault_isolated: true }, { subsystem_healthy: true }, ['compositional']),
      act('@ACT:stress_test', 'Run Verification Stress Test', 'verification', 2, 'Check invariants under load.', {}, { invariants_verified: true }),
      act('@ACT:document_spec', 'Record System Spec', 'documentation', 1, 'Update structured technical card fields.', {}, { spec_updated: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'eng_root',
      children: [
        {
          kind: 'sequence',
          id: 'eng_diag',
          children: [
            { kind: 'condition', id: 'is_fault', key: 'fault_active', op: 'truthy' },
            { kind: 'action', id: 'act_diag', actionId: '@ACT:diagnose_fault', label: 'Diagnose Fault Root Cause' },
          ],
        },
        {
          kind: 'sequence',
          id: 'eng_patch',
          children: [
            { kind: 'condition', id: 'is_isolated', key: 'fault_isolated', op: 'truthy' },
            { kind: 'action', id: 'act_patch', actionId: '@ACT:patch_component', label: 'Patch / Replace Component' },
          ],
        },
        { kind: 'action', id: 'act_trace', actionId: '@ACT:trace_dependency', label: 'Trace Dependency Graph' },
      ],
    },
  },
  {
    tag: '#architect',
    domain: 'engineering',
    summary: 'Topology & boundary planner: maps containment hierarchies, audits seals, and designs interfaces.',
    actions: [
      act('@ACT:audit_boundaries', 'Audit Epistemic & Seal Boundaries', 'security', 1, 'Verify sealed containers do not leak secrets.', {}, { boundaries_verified: true }, ['scope']),
      act('@ACT:map_topology', 'Map Fractal Containment Topology', 'analysis', 2, 'Verify spatial and compositional tree structure.', {}, { topology_mapped: true }, ['spatial', 'compositional']),
      act('@ACT:design_interface', 'Define Subsystem Interface', 'design', 2, 'Specify inputs, outputs, and promises.', {}, { interface_defined: true }),
      act('@ACT:review_invariants', 'Review Structural Invariants', 'verification', 1, 'Check LoreScript promises and schema conformance.', {}, { invariants_ok: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'arch_root',
      children: [
        {
          kind: 'sequence',
          id: 'arch_sec',
          children: [
            { kind: 'condition', id: 'has_sealed', key: 'sealed_count', op: '>', value: 0 },
            { kind: 'action', id: 'act_audit', actionId: '@ACT:audit_boundaries', label: 'Audit Epistemic & Seal Boundaries' },
          ],
        },
        { kind: 'action', id: 'act_map', actionId: '@ACT:map_topology', label: 'Map Fractal Containment Topology' },
      ],
    },
  },
  {
    tag: '#curator',
    domain: 'knowledge',
    summary: 'Archivist: catalogs entries, verifies provenance spans, merges duplicates, and moves stale items to cold storage.',
    actions: [
      act('@ACT:deduplicate_entry', 'Review & Merge Duplicate Cards', 'hygiene', 2, 'Consolidate colliding aliases by shared context.', { merge_candidates: true }, { duplicates_resolved: true }),
      act('@ACT:verify_provenance', 'Verify Source Span Provenance', 'epistemic', 1, 'Ensure facts cite source document and span offsets.', {}, { provenance_ok: true }),
      act('@ACT:catalog_artifact', 'Catalog & Classify Entry', 'organization', 1, 'Assign accurate SIG and template fields.', {}, { cataloged: true }, ['taxonomic']),
      act('@ACT:archive_cold_storage', 'Move Stale Record to Cold Storage', 'archival', 1, 'Preserve history offline while trimming active heap.', { stale: true }, { archived: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'cur_root',
      children: [
        {
          kind: 'sequence',
          id: 'cur_dedup',
          children: [
            { kind: 'condition', id: 'has_dups', key: 'merge_candidates', op: '>', value: 0 },
            { kind: 'action', id: 'act_dedup', actionId: '@ACT:deduplicate_entry', label: 'Review & Merge Duplicate Cards' },
          ],
        },
        { kind: 'action', id: 'act_prov', actionId: '@ACT:verify_provenance', label: 'Verify Source Span Provenance' },
      ],
    },
  },
  {
    tag: '#diplomat',
    domain: 'social',
    summary: 'Envoy & negotiator: opens parley, gathers faction stances, brokers truces, and drafts treaties.',
    actions: [
      act('@ACT:open_parley', 'Open Formal Parley', 'social', 1, 'Initiate structured negotiation channel.', {}, { parley_open: true }, ['scope']),
      act('@ACT:gather_stance', 'Assess Faction Stances', 'analysis', 1, 'Inspect allied_with and rival_of relations.', {}, { stances_mapped: true }, ['scope']),
      act('@ACT:broker_truce', 'Broker Ceasefire / Truce', 'negotiation', 2, 'Pause active hostility between rival nodes.', { conflict_active: true }, { truce_active: true }),
      act('@ACT:draft_treaty', 'Draft Binding Agreement', 'synthesis', 3, 'Formalize mutual obligations and boundaries.', {}, { treaty_drafted: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'dip_root',
      children: [
        {
          kind: 'sequence',
          id: 'dip_truce',
          children: [
            { kind: 'condition', id: 'at_war', key: 'conflict_active', op: 'truthy' },
            { kind: 'action', id: 'act_truce', actionId: '@ACT:broker_truce', label: 'Broker Ceasefire / Truce' },
          ],
        },
        { kind: 'action', id: 'act_stance', actionId: '@ACT:gather_stance', label: 'Assess Faction Stances' },
      ],
    },
  },
  {
    tag: '#merchant',
    domain: 'logistics',
    summary: 'Quartermaster & trader: appraises goods, checks supply chains, negotiates prices, and dispatches caravans.',
    actions: [
      act('@ACT:check_supply', 'Audit Stock & Supply Lines', 'logistics', 1, 'Verify inventory counts and transport routes.', {}, { supply_audited: true }, ['spatial']),
      act('@ACT:appraise_goods', 'Appraise Material & Value', 'valuation', 1, 'Assess quality from composition and provenance.', {}, { appraised: true }, ['compositional']),
      act('@ACT:negotiate_price', 'Negotiate Trade Terms', 'social', 1, 'Adjust trade offer based on scarcity and trust.', {}, { terms_agreed: true }),
      act('@ACT:dispatch_caravan', 'Dispatch Supply Caravan', 'logistics', 2, 'Move cargo along connected route.', { supply_audited: true }, { cargo_in_transit: true }, ['spatial']),
    ],
    tree: {
      kind: 'selector',
      id: 'merch_root',
      children: [
        {
          kind: 'sequence',
          id: 'merch_low',
          children: [
            { kind: 'condition', id: 'low_stock', key: 'stock_pct', op: '<', value: 30 },
            { kind: 'action', id: 'act_supply', actionId: '@ACT:check_supply', label: 'Audit Stock & Supply Lines' },
          ],
        },
        { kind: 'action', id: 'act_appraise', actionId: '@ACT:appraise_goods', label: 'Appraise Material & Value' },
      ],
    },
  },
  {
    tag: '#craftsman',
    domain: 'crafting',
    summary: 'Artificer & smith: inspects base materials, forges components, repairs worn gear, and tempers finishes.',
    actions: [
      act('@ACT:inspect_material', 'Inspect Base Material', 'assessment', 1, 'Check made_of / crafted_from links and durability.', {}, { material_checked: true }, ['compositional']),
      act('@ACT:repair_equipment', 'Repair Damaged Equipment', 'repair', 2, 'Restore structural integrity using compatible stock.', { damaged: true }, { repaired: true }, ['compositional']),
      act('@ACT:forge_component', 'Forge New Component', 'crafting', 2, 'Fabricate part from raw material.', {}, { component_forged: true }, ['compositional']),
      act('@ACT:temper_finish', 'Temper & Reinforce Item', 'upgrade', 2, 'Increase protection or wear resistance.', {}, { tempered: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'craft_root',
      children: [
        {
          kind: 'sequence',
          id: 'craft_rep',
          children: [
            { kind: 'condition', id: 'is_dmg', key: 'damaged', op: 'truthy' },
            { kind: 'action', id: 'act_rep', actionId: '@ACT:repair_equipment', label: 'Repair Damaged Equipment' },
          ],
        },
        { kind: 'action', id: 'act_mat', actionId: '@ACT:inspect_material', label: 'Inspect Base Material' },
      ],
    },
  },
  {
    tag: '#navigator',
    domain: 'spatial',
    summary: 'Wayfinder: plots safe routes, checks hazards/weather, avoids shoals, and updates charts.',
    actions: [
      act('@ACT:avoid_shoals', 'Reroute Around Hazard', 'navigation', 1, 'Compute incremental D* Lite detour around blocked node.', { route_blocked: true }, { detour_planned: true }, ['spatial']),
      act('@ACT:plot_course', 'Plot Shortest Safe Course', 'navigation', 1, 'Find weighted path across spatial links.', {}, { route_ready: true }, ['spatial']),
      act('@ACT:check_weather', 'Assess Environmental Conditions', 'observation', 1, 'Read ambient hazard and wind/visibility tags.', {}, { conditions_checked: true }),
      act('@ACT:update_chart', 'Update Navigational Chart', 'documentation', 1, 'Commit newly discovered routes and ports.', {}, { chart_updated: true }, ['spatial']),
    ],
    tree: {
      kind: 'selector',
      id: 'nav_root',
      children: [
        {
          kind: 'sequence',
          id: 'nav_detour',
          children: [
            { kind: 'condition', id: 'blocked', key: 'route_blocked', op: 'truthy' },
            { kind: 'action', id: 'act_detour', actionId: '@ACT:avoid_shoals', label: 'Reroute Around Hazard' },
          ],
        },
        { kind: 'action', id: 'act_plot', actionId: '@ACT:plot_course', label: 'Plot Shortest Safe Course' },
      ],
    },
  },
  {
    tag: '#alchemist',
    domain: 'science',
    summary: 'Chemist & RSP practitioner: assays reagents, distills compounds, catalyzes reactions, and neutralizes toxins.',
    actions: [
      act('@ACT:neutralize_toxin', 'Neutralize Volatile Compound', 'safety', 1, 'Apply inhibitor to suppress runaway reaction.', { runaway_risk: true }, { stabilized: true }, ['causal']),
      act('@ACT:assay_reagent', 'Assay Reagent Composition', 'analysis', 1, 'Identify elements and binding affinities.', {}, { reagent_assayed: true }, ['compositional']),
      act('@ACT:distill_compound', 'Distill Active Compound', 'synthesis', 2, 'Refine target extract from raw source.', {}, { compound_distilled: true }, ['compositional']),
      act('@ACT:catalyze_reaction', 'Catalyze Controlled Reaction', 'synthesis', 2, 'Lower activation threshold safely.', {}, { product_synthesized: true }, ['causal']),
    ],
    tree: {
      kind: 'selector',
      id: 'alch_root',
      children: [
        {
          kind: 'sequence',
          id: 'alch_safe',
          children: [
            { kind: 'condition', id: 'volatile', key: 'runaway_risk', op: 'truthy' },
            { kind: 'action', id: 'act_neut', actionId: '@ACT:neutralize_toxin', label: 'Neutralize Volatile Compound' },
          ],
        },
        { kind: 'action', id: 'act_assay', actionId: '@ACT:assay_reagent', label: 'Assay Reagent Composition' },
      ],
    },
  },
  {
    tag: '#historian',
    domain: 'knowledge',
    summary: 'Chronicler: verifies chronology, compares chronicles, annotates lineage, and flags anachronisms.',
    actions: [
      act('@ACT:flag_anachronism', 'Flag Temporal Anachronism', 'verification', 1, 'Detect event ordering contradicting precedes/follows.', { order_conflict: true }, { anachronism_flagged: true }, ['causal']),
      act('@ACT:verify_chronology', 'Verify Event Chronology', 'analysis', 1, 'Check timeline consistency across chapters.', {}, { chronology_verified: true }),
      act('@ACT:compare_chronicles', 'Compare Competing Chronicles', 'analysis', 2, 'Weigh independent witness accounts.', {}, { chronicles_compared: true }),
      act('@ACT:annotate_lineage', 'Annotate Lineage & Succession', 'synthesis', 2, 'Trace parent_of/created_by/founded_by chains.', {}, { lineage_annotated: true }, ['scope']),
    ],
    tree: {
      kind: 'selector',
      id: 'hist_root',
      children: [
        {
          kind: 'sequence',
          id: 'hist_ana',
          children: [
            { kind: 'condition', id: 'ord_bad', key: 'order_conflict', op: 'truthy' },
            { kind: 'action', id: 'act_flag', actionId: '@ACT:flag_anachronism', label: 'Flag Temporal Anachronism' },
          ],
        },
        { kind: 'action', id: 'act_chr', actionId: '@ACT:verify_chronology', label: 'Verify Event Chronology' },
      ],
    },
  },
  {
    tag: '#powered',
    domain: 'object_state',
    summary: 'Energized mechanism: supplies power, throttles output, isolates circuits, and recharges power cells.',
    actions: [
      act('@ACT:isolate_circuit', 'Isolate Overloaded Circuit', 'safety', 1, 'Disconnect faulted branch to prevent cascade.', { overload: true }, { circuit_isolated: true }, ['causal']),
      act('@ACT:recharge_cell', 'Recharge Power Source', 'maintenance', 2, 'Restore charge via linked powered_by source.', { low_power: true }, { power_restored: true }, ['causal']),
      act('@ACT:supply_power', 'Supply Power to Downstream Node', 'operation', 1, 'Energize connected dependent devices.', {}, { power_supplied: true }, ['causal']),
      act('@ACT:throttle_output', 'Throttle Energy Output', 'control', 1, 'Cap power draw to conserve reserves.', {}, { output_throttled: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'pwr_root',
      children: [
        {
          kind: 'sequence',
          id: 'pwr_over',
          children: [
            { kind: 'condition', id: 'is_over', key: 'overload', op: 'truthy' },
            { kind: 'action', id: 'act_iso', actionId: '@ACT:isolate_circuit', label: 'Isolate Overloaded Circuit' },
          ],
        },
        {
          kind: 'sequence',
          id: 'pwr_low',
          children: [
            { kind: 'condition', id: 'is_low', key: 'power_pct', op: '<=', value: 20 },
            { kind: 'action', id: 'act_chg', actionId: '@ACT:recharge_cell', label: 'Recharge Power Source' },
          ],
        },
        { kind: 'action', id: 'act_sup', actionId: '@ACT:supply_power', label: 'Supply Power to Downstream Node' },
      ],
    },
  },
  {
    tag: '#flammable',
    domain: 'object_state',
    summary: 'Combustible object/material: ignites controlled fuel, douses active flames, and contains spread.',
    actions: [
      act('@ACT:douse_flame', 'Douse Active Flame', 'safety', 1, 'Extinguish fire before adjacent nodes ignite.', { burning: true }, { extinguished: true }),
      act('@ACT:contain_spread', 'Contain Fire Spread', 'safety', 2, 'Clear adjacent flammable links.', { burning: true }, { spread_contained: true }, ['spatial']),
      act('@ACT:ignite_source', 'Ignite Controlled Source', 'utility', 1, 'Light torch, forge, or signal beacon.', {}, { lit: true }),
    ],
    tree: {
      kind: 'selector',
      id: 'flam_root',
      children: [
        {
          kind: 'sequence',
          id: 'flam_douse',
          children: [
            { kind: 'condition', id: 'on_fire', key: 'burning', op: 'truthy' },
            { kind: 'action', id: 'act_douse', actionId: '@ACT:douse_flame', label: 'Douse Active Flame' },
          ],
        },
        { kind: 'action', id: 'act_ign', actionId: '@ACT:ignite_source', label: 'Ignite Controlled Source' },
      ],
    },
  },
  {
    tag: '#sealed',
    domain: 'security',
    summary: 'Boundary-protected container or secret: inspects seals, requests clearance, and audits choke points.',
    actions: [
      act('@ACT:audit_chokepoint', 'Audit Huginn Choke Point', 'security', 1, 'Verify downward seal inheritance across descendants.', {}, { chokepoint_audited: true }, ['scope']),
      act('@ACT:inspect_seal', 'Inspect Seal Integrity', 'security', 1, 'Confirm whether boundary is intact or breached.', {}, { seal_checked: true }, ['scope']),
      act('@ACT:request_clearance', 'Request Observer Clearance', 'access', 2, 'Record epistemic authorization request.', {}, { clearance_requested: true }, ['scope']),
    ],
    tree: {
      kind: 'selector',
      id: 'seal_root',
      children: [
        {
          kind: 'sequence',
          id: 'seal_breach',
          children: [
            { kind: 'condition', id: 'is_breached', key: 'breached', op: 'truthy' },
            { kind: 'action', id: 'act_choke', actionId: '@ACT:audit_chokepoint', label: 'Audit Huginn Choke Point' },
          ],
        },
        { kind: 'action', id: 'act_insp', actionId: '@ACT:inspect_seal', label: 'Inspect Seal Integrity' },
      ],
    },
  },
  {
    tag: '#two_handed',
    domain: 'general',
    summary: 'Physical affordance requiring two free hands; pruned pre-search by one_arm or hands_full blockers.',
    actions: [
      act(
        '@ACT:operate_two_handed',
        'Operate Two-Handed Tool',
        'physical',
        2,
        'Operate equipment requiring bimanual dexterity.',
        {},
        { tool_operated: true },
        undefined,
        ['one_arm', 'hands_full'],
      ),
    ],
    tree: {
      kind: 'action',
      id: 'two_handed_act',
      actionId: '@ACT:operate_two_handed',
      label: 'Operate Two-Handed Tool',
    },
  },
  {
    tag: '#driving_errand',
    domain: 'everyday',
    summary: 'Vehicle-dependent errand; pruned pre-search when car_in_shop or no_vehicle is active.',
    actions: [
      act(
        '@ACT:drive_errand',
        'Drive to Complete Errand',
        'errand',
        2,
        'Travel by car to complete an off-site errand.',
        {},
        { errand_completed: true },
        ['spatial'],
        ['car_in_shop', 'no_vehicle'],
      ),
    ],
    tree: {
      kind: 'action',
      id: 'driving_errand_act',
      actionId: '@ACT:drive_errand',
      label: 'Drive to Complete Errand',
    },
  },
  {
    tag: '#online_task',
    domain: 'everyday',
    summary: 'Network-dependent task; pruned pre-search when offline or no_network is active.',
    actions: [
      act(
        '@ACT:execute_online_task',
        'Execute Online Task',
        'operations',
        1,
        'Run a task requiring active network connectivity.',
        {},
        { online_task_done: true },
        undefined,
        ['offline', 'no_network'],
      ),
    ],
    tree: {
      kind: 'action',
      id: 'online_task_act',
      actionId: '@ACT:execute_online_task',
      label: 'Execute Online Task',
    },
  },
  {
    tag: '#deep_work',
    domain: 'everyday',
    summary: 'Extended focus block; pruned pre-search when only_30_min or interrupted is active.',
    actions: [
      act(
        '@ACT:run_deep_work_block',
        'Run Deep Work Block',
        'focus',
        3,
        'Execute an uninterrupted extended focus session.',
        {},
        { deep_work_done: true },
        undefined,
        ['only_30_min', 'interrupted'],
      ),
    ],
    tree: {
      kind: 'action',
      id: 'deep_work_act',
      actionId: '@ACT:run_deep_work_block',
      label: 'Run Deep Work Block',
    },
  },
];

function fnv1aHex(raw: string): string {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface TagBehaviorRegistryMeta {
  readonly enabledPacks?: readonly string[];
  readonly activePackDigest?: string;
}

/**
 * Dynamic registry mapping tags -> multi-action specs + Behavior Trees.
 */
export class TagActionBehaviorRegistry {
  private readonly bundles = new Map<string, TagBehaviorBundle>();
  private readonly packMeta: readonly string[];
  private readonly explicitDigest?: string;

  constructor(initialBundles: readonly TagBehaviorBundle[] = [], meta: TagBehaviorRegistryMeta = {}) {
    for (const b of initialBundles) {
      this.register(b);
    }
    this.packMeta = meta.enabledPacks
      ? Array.from(new Set(meta.enabledPacks)).sort(compareCodeUnit)
      : ['universalCore'];
    this.explicitDigest = meta.activePackDigest;
  }

  public get enabledPacks(): readonly string[] {
    return this.packMeta;
  }

  public get activePackDigest(): string {
    if (this.explicitDigest) return this.explicitDigest;
    const tagList = this.listTags();
    return fnv1aHex(`packs:${this.packMeta.join(',')}|count:${tagList.length}|tags:${tagList.join(',')}`);
  }

  public register(bundle: TagBehaviorBundle, options?: { allowOverwrite?: boolean }): void {
    const key = normalizeTagKey(bundle.tag);
    if (!key) return;
    if (this.bundles.has(key) && !options?.allowOverwrite) {
      throw new Error(`Duplicate behavior-tree tag "${key}"`);
    }
    const packId = bundle.packId ?? 'universalCore';
    const actionsWithSafety = bundle.actions.map((a) => ({
      ...a,
      safety: resolveActionSafetyMeta({
        safety: a.safety,
        effects: a.effects,
        packId: a.safety?.packId ?? packId,
      }),
    }));
    this.bundles.set(key, {
      ...bundle,
      tag: key,
      packId,
      wave: bundle.wave ?? 1,
      actions: actionsWithSafety,
    });
  }

  public get(tag: string): TagBehaviorBundle | undefined {
    return this.bundles.get(normalizeTagKey(tag));
  }

  public listTags(): string[] {
    return Array.from(this.bundles.keys()).sort(compareCodeUnit);
  }

  public listBundles(): TagBehaviorBundle[] {
    return this.listTags().map((t) => this.bundles.get(t)!);
  }

  /**
   * Collects all unique dynamic actions unlocked by an entity's tag list,
   * optionally pruning actions blocked by active constraint tokens.
   */
  public collectActionsForTags(
    tags: readonly string[],
    options?: { blockers?: readonly string[] },
  ): TagActionSpec[] {
    const out: TagActionSpec[] = [];
    const seen = new Set<string>();
    const normTags = tags.map(normalizeTagKey).filter(Boolean).sort(compareCodeUnit);
    for (const t of normTags) {
      const b = this.bundles.get(t);
      if (!b) continue;
      for (const a of b.actions) {
        if (seen.has(a.actionId)) continue;
        seen.add(a.actionId);
        out.push(a);
      }
    }
    if (options?.blockers && options.blockers.length > 0) {
      return pruneBlockedTagActions(out, options.blockers).allowed;
    }
    return out;
  }

  /**
   * Evaluates attached Behavior Trees across all matching tags in deterministic order
   * and returns the winning action alongside all unlocked actions and why-blocked receipts.
   */
  public evaluateTagsBehavior(
    tags: readonly string[],
    context: Readonly<Record<string, unknown>> = {},
    options?: { blockers?: readonly string[] },
  ): TagBehaviorTickResult {
    const normTags = Array.from(
      new Set(tags.map(normalizeTagKey).filter((t) => t && this.bundles.has(t))),
    ).sort(compareCodeUnit);
    const activeBlockers = options?.blockers ?? [];
    const allTagActions = this.collectActionsForTags(normTags);
    const prunedResult = activeBlockers.length > 0
      ? pruneBlockedTagActions(allTagActions, activeBlockers)
      : { allowed: allTagActions, pruned: [] };
    const unlockedActions = prunedResult.allowed;
    const prunedActions: ActionBlockedReceipt[] = prunedResult.pruned
      .map((entry) => ({
        actionId: entry.action.actionId,
        label: entry.action.label,
        source: 'tag_behavior' as const,
        blockedBy: [...entry.blockedBy].sort(compareCodeUnit),
        missingFacts: [],
        reason: `blocked_by:${entry.blockedBy.join(',')}`,
        ...(entry.action.safety?.packId ? { packId: entry.action.safety.packId } : {}),
      }))
      .sort((a, b) => compareCodeUnit(a.actionId, b.actionId));
    const allowedActionIds = new Set(unlockedActions.map((a) => a.actionId));
    const allTrace: string[] = [];

    for (const t of normTags) {
      const bundle = this.bundles.get(t);
      if (!bundle) continue;
      const evalRes = evaluateBehaviorTree(bundle.tree, context);
      allTrace.push(`${t}:${evalRes.trace.join('>')}`);
      if (evalRes.status === 'success' && evalRes.selectedActionId) {
        if (activeBlockers.length > 0 && !allowedActionIds.has(evalRes.selectedActionId)) {
          allTrace.push(`${t}:pruned:${evalRes.selectedActionId}`);
          continue;
        }
        return {
          matchedTags: normTags,
          selectedTag: t,
          selectedActionId: evalRes.selectedActionId,
          selectedLabel: evalRes.selectedLabel,
          status: 'success',
          trace: allTrace,
          unlockedActions,
          prunedActions,
          enabledPacks: this.enabledPacks,
          activePackDigest: this.activePackDigest,
        };
      }
    }

    return {
      matchedTags: normTags,
      selectedTag: null,
      selectedActionId: null,
      selectedLabel: null,
      status: 'failure',
      trace: allTrace,
      unlockedActions,
      prunedActions,
      enabledPacks: this.enabledPacks,
      activePackDigest: this.activePackDigest,
    };
  }
}

export function createDefaultTagBehaviorRegistry(): TagActionBehaviorRegistry {
  return new TagActionBehaviorRegistry(
    [
      ...DEFAULT_TAG_BEHAVIOR_BUNDLES,
      ...MILO_BATCH_1_BUNDLES,
      ...VOID_RND_WAVE1_BUNDLES,
    ],
    {
      enabledPacks: ['universalCore', 'miloBatch1', 'voidRndWave1'],
    },
  );
}

export const DEFAULT_TAG_BEHAVIOR_REGISTRY = createDefaultTagBehaviorRegistry();
