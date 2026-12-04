// @target: /packages/core/src/intent/norn/smartActions.ts [new file] | @lang: typescript | @theory: Deterministic Utility AI, STRIPS GOAP & Epistemic Secrecy Gating
// @intent: Compile, gather, secrecy-gate, score, receipt, and depth-cap official 12 LoreScript @ACT Norn Smart Actions.

import { isTbdSentinel, TBD_SENTINEL } from '../../kernel/fixedMath';
import type { ObserverRole } from '../../knowledge/huginn/chokePoint';
import { isSystemProtectedCard } from '../../knowledge/huginn/systemBoundaryGuard';
import type { CoreCardRecord, CoreWorldState } from '../../persistence/store';
import type { SituationContext, SituationalCortex } from '../../cognition/situationalCortex';
import { compileLoreScriptGoapActionsWithDiagnostics, type CompiledLoreGoapAction } from '../../sim/abilityCompiler';
import { satisfiesAll, type FactState, type PlanResult, type SimulationCycle, type GoalDefinition } from '../../sim/contracts';
import { planGoal } from '../../sim/decisionPipeline';

export const SMART_ACTION_MAX_PLAN_DEPTH = 4 as const;
export const SMART_ACTION_MAX_COST = 1000 as const;
export const SMART_ACTION_ENERGY_PER_COST = 100 as const;
export const SMART_ACTION_YMIR_BONUS_DIVISOR = 10 as const;
export const SMART_ACTION_MAX_GATHERED = 32 as const;

export const SMART_ACTION_MOOD_MILLI: Readonly<Record<string, number>> = Object.freeze({
  Idle: 400,
  Curious: 700,
  Focused: 1000,
  Resting: 300,
  Stuck: 200,
  Calm: 500,
  Alert: 800,
  Fleeing: 900,
});

export type YmirSmartDriveKey = 'curiosity' | 'rest' | 'coherence';

export const YMIR_DRIVE_FOR_SMART_ACTION: Readonly<Record<string, YmirSmartDriveKey>> = Object.freeze({
  inspect: 'curiosity',
  ask_about: 'curiosity',
  listen: 'curiosity',
  rest: 'rest',
  warn: 'coherence',
});

export type SmartActionVisibility = 'public' | 'hidden';

export interface SmartActionEaseSpec {
  readonly need: string;
  readonly easeMilli: number | null;
  readonly isTbd: boolean;
}

export interface GatheredSmartAction extends CompiledLoreGoapAction {
  readonly cardNuid?: string;
  readonly cardTitle?: string;
  readonly visibility: SmartActionVisibility;
  readonly ease?: SmartActionEaseSpec;
  readonly requiredFactKey?: string;
}

export interface SmartActionActorState {
  readonly actorId: string;
  readonly role?: ObserverRole;
  readonly facts: FactState;
  readonly needs: Readonly<Record<string, number | string | null | undefined>>;
  readonly mood?: string;
  readonly moodMilli?: number | string | null;
  readonly energyMilli?: number | string | null;
  readonly ymirDrives?: Readonly<Partial<Record<YmirSmartDriveKey, number | string | null>>>;
  readonly knownSecrets?: ReadonlySet<string>;
  readonly knownTopics?: ReadonlySet<string>;
}

export interface SmartActionScoreResult {
  readonly actionId: string;
  readonly ok: boolean;
  readonly blockedReason?: string;
  readonly easeNeed?: string;
  readonly easedMilli: number;
  readonly ymirBonusMilli: number;
  readonly fitBonusMilli?: number;
  readonly ruledOutHere?: boolean;
  readonly moodMilli: number;
  readonly utilityMilli: number;
}

export interface ScoreSmartActionOptions {
  readonly situationalCortex?: SituationalCortex;
  readonly situation?: SituationContext;
}

export interface SmartActionLogEntry {
  readonly kind: 'picked' | 'blocked';
  readonly actionId: string;
  readonly utilityMilli: number;
  readonly reason: string;
  readonly effectsApplied?: readonly string[];
}

export interface SmartActionReceipt {
  readonly seed: number;
  readonly actorId: string;
  readonly winnerId: string | null;
  readonly utilityMilli: number;
  readonly reason: string;
  readonly candidateIds: readonly string[];
  readonly scores: readonly SmartActionScoreResult[];
  readonly actionLog: readonly SmartActionLogEntry[];
}

export interface OfficialSmartActionMeta {
  readonly id: string;
  readonly cost: number;
  readonly need: string;
  readonly easeMilli: number;
  readonly visibility: SmartActionVisibility;
}

export const OFFICIAL_SMART_ACTION_META: readonly OfficialSmartActionMeta[] = [
  { id: 'inspect', cost: 1, need: 'curiosity', easeMilli: 300, visibility: 'public' },
  { id: 'travel', cost: 2, need: 'place', easeMilli: 1000, visibility: 'public' },
  { id: 'trade', cost: 2, need: 'hunger', easeMilli: 400, visibility: 'public' },
  { id: 'persuade', cost: 2, need: 'social', easeMilli: 400, visibility: 'public' },
  { id: 'hide', cost: 1, need: 'safety', easeMilli: 600, visibility: 'public' },
  { id: 'rest', cost: 1, need: 'fatigue', easeMilli: 700, visibility: 'public' },
  { id: 'ask_about', cost: 1, need: 'curiosity', easeMilli: 400, visibility: 'public' },
  { id: 'use_item', cost: 1, need: 'hunger', easeMilli: 700, visibility: 'public' },
  { id: 'follow', cost: 2, need: 'social', easeMilli: 300, visibility: 'public' },
  { id: 'warn', cost: 1, need: 'safety', easeMilli: 500, visibility: 'public' },
  { id: 'listen', cost: 1, need: 'curiosity', easeMilli: 300, visibility: 'public' },
  { id: 'whisper_secret', cost: 1, need: 'loyalty', easeMilli: 400, visibility: 'hidden' },
] as const;

export const OFFICIAL_SMART_ACTIONS_LORESCRIPT = `---
lorescript: "5.0"
world: ODIN
creator: SYD
tbd_policy: warn
module: norn-smart-actions
---

$inspect_eases_curiosity = [300]

@ACT:inspect "Inspect" {
  domain: cognitive
  cost: 1
  tags: #learn, #sense
  pre: actor_can_see_target == true
  eff: set target_inspected = true, set learning_step_staged = true, actor_energy_milli -= 100
  verb: inspects
  primitive: UseSmartObject
  author: system
  bark: "Looking more closely."
  beat: inspects the target
}

$travel_eases_place = [1000]

@ACT:travel "Travel" {
  domain: movement
  cost: 2
  tags: #move
  pre: destination_known == true, at_place != true
  eff: set at_place = true, actor_energy_milli -= 200
  verb: travels_to
  primitive: Goto
  author: system
  bark: "On the way."
  beat: travels to the known place
}

$trade_eases_hunger = [400]

@ACT:trade "Trade" {
  domain: commerce
  cost: 2
  tags: #commerce
  pre: at_place == true, has_trade_means == true
  eff: set traded = true, set has_food = true, set has_coin = true
  verb: trades_with
  primitive: UseSmartObject
  author: system
  bark: "Let's make a deal."
  beat: trades at the stall
}

$persuade_eases_social = [400]

@ACT:persuade "Persuade" {
  domain: social
  cost: 2
  tags: #social
  pre: actor_can_see_target == true, target_present == true
  eff: set persuaded = true, trust_milli += 100
  verb: persuades
  primitive: AnimateAct
  author: system
  bark: "Hear me out."
  beat: persuades the target
}

$hide_eases_safety = [600]

@ACT:hide "Hide" {
  domain: survival
  cost: 1
  tags: #stealth
  pre: threat_present == true, in_cover != true
  eff: set in_cover = true, set hidden = true, actor_energy_milli -= 100
  verb: hides_in
  primitive: Goto
  author: system
  bark: "Out of sight."
  beat: hides in cover
}

$rest_eases_fatigue = [700]

@ACT:rest "Rest" {
  domain: survival
  cost: 1
  tags: #recover
  pre: in_combat != true
  eff: set rested = true, actor_energy_milli += 300
  verb: rests_at
  primitive: UseSmartObject
  author: system
  bark: "A short rest."
  beat: rests and recovers energy
}

$ask_about_eases_curiosity = [400]

@ACT:ask_about "Ask About" {
  domain: cognitive
  cost: 1
  tags: #learn, #social
  pre: actor_can_see_target == true, topic_available == true
  eff: set asked_about = true, set learning_step_staged = true, actor_energy_milli -= 100
  verb: asks_about
  primitive: AnimateAct
  author: system
  bark: "Tell me about that."
  beat: asks about a known topic
}

$use_item_eases_hunger = [700]

@ACT:use_item "Use Item" {
  domain: general
  cost: 1
  tags: #item
  pre: has_food == true
  eff: set fed = true, set has_food = false, hunger_milli -= 700
  verb: uses_item
  primitive: UseSmartObject
  author: system
  bark: "That hits the spot."
  beat: uses a carried item to ease a need
}

$follow_eases_social = [300]

@ACT:follow "Follow" {
  domain: movement
  cost: 2
  tags: #move, #social
  pre: actor_can_see_target == true, target_moving == true
  eff: set following = true, set at_place = true, actor_energy_milli -= 200
  verb: follows
  primitive: Goto
  author: system
  bark: "Right behind you."
  beat: follows the moving target
}

$warn_eases_safety = [500]

@ACT:warn "Warn" {
  domain: social
  cost: 1
  tags: #social, #safety
  pre: threat_present == true, ally_present == true
  eff: set warned = true, set ally_alerted = true
  verb: warns
  primitive: AnimateAct
  author: system
  bark: "Look out!"
  beat: warns an ally of a present threat
}

$listen_eases_curiosity = [300]

@ACT:listen "Listen" {
  domain: cognitive
  cost: 1
  tags: #learn, #sense
  pre: actor_can_hear == true
  eff: set listened = true, set learning_step_staged = true
  verb: listens_to
  primitive: UseSmartObject
  author: system
  bark: "Quiet. Listening."
  beat: listens to the place
}

$whisper_secret_eases_loyalty = [400]

@ACT:whisper_secret "Whisper Secret" {
  domain: social
  cost: 1
  tags: #social, #secret
  pre: actor_knows_secret == true, ally_present == true
  eff: set whispered = true, set ally_knows_secret = true
  verb: whispers_secret_to
  primitive: AnimateAct
  author: system
  bark: "Not a word of this."
  beat: whispers a known secret to an ally
}
`;

function clampInt(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

function deterministicRank(seed: number, key: string): number {
  let hash = seed | 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 0x45d9f3b);
    hash ^= hash >>> 16;
  }
  return hash >>> 0;
}

function parseNumericOrTbd(raw: unknown): { value: number | null; isTbd: boolean } {
  if (raw === null || raw === undefined) return { value: null, isTbd: true };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || isTbdSentinel(raw)) return { value: null, isTbd: true };
    return { value: Math.trunc(raw), isTbd: false };
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s || /^\[?TBD/i.test(s)) return { value: null, isTbd: true };
    const n = Number(s);
    if (!Number.isFinite(n) || isTbdSentinel(n)) return { value: null, isTbd: true };
    return { value: Math.trunc(n), isTbd: false };
  }
  return { value: null, isTbd: true };
}

/**
 * Parses `$<actionId>_eases_<need> = [N | TBD]` bindings and optional `%Eases%` metadata
 * without ever coercing missing or `[TBD]` values to 0.
 */
export function parseSmartActionEaseBindings(source: string): Map<string, SmartActionEaseSpec> {
  const out = new Map<string, SmartActionEaseSpec>();
  const normalized = String(source ?? '').replace(/\r\n/g, '\n');
  const re = /^\$([A-Za-z0-9_]+)_eases_([A-Za-z0-9_]+)\s*=\s*\[([^\]\n]*)\]/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    const actionId = m[1].trim().toLowerCase();
    const need = m[2].trim().toLowerCase();
    const rawVal = m[3].trim();
    const parsed = parseNumericOrTbd(rawVal);
    if (parsed.isTbd || parsed.value === null) {
      out.set(actionId, { need, easeMilli: null, isTbd: true });
    } else {
      out.set(actionId, {
        need,
        easeMilli: clampInt(parsed.value, 0, 1000),
        isTbd: false,
      });
    }
  }
  return out;
}

function cardIsVisibleToActor(card: CoreCardRecord, actor: SmartActionActorState): boolean {
  if (actor.role === 'creator') return true;
  const state = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  if (state === 'sealed' || state === 'isolated' || clearance === 'author-only') {
    return false;
  }
  return true;
}

function actionAllowedAtGatherTime(
  action: CompiledLoreGoapAction,
  card: CoreCardRecord | null,
  actor: SmartActionActorState,
): boolean {
  if (card && !cardIsVisibleToActor(card, actor)) return false;

  const isSecretAction =
    action.id === 'whisper_secret' ||
    action.tags.some((t) => t.toLowerCase() === 'secret') ||
    action.preconditions.some((p) => p.fact === 'actor_knows_secret');

  if (isSecretAction) {
    const knows =
      actor.facts.actor_knows_secret === true ||
      (actor.knownSecrets !== undefined && actor.knownSecrets.size > 0);
    if (!knows) return false;
  }

  // If the card marks any field referenced by action id or topic hidden in fieldMeta, hide unless actor knows it
  if (card && actor.role !== 'creator') {
    const fieldMeta = card.fieldMeta ?? {};
    for (const fKey of Object.keys(fieldMeta)) {
      if (!Object.prototype.hasOwnProperty.call(fieldMeta, fKey)) continue;
      const meta = fieldMeta[fKey];
      if (!meta || (meta.visibility !== 'hidden' && meta.visibility !== 'author-only')) continue;
      const actorKnowsField =
        actor.knownTopics?.has(fKey) ||
        actor.knownSecrets?.has(fKey) ||
        actor.facts[`knows_${fKey}`] === true ||
        actor.facts.actor_knows_secret === true;
      if (!actorKnowsField && (action.id === 'ask_about' || action.id === 'whisper_secret')) {
        return false;
      }
    }
  }

  return true;
}

export interface GatherSmartActionsOptions {
  readonly extraLoreScript?: string;
  readonly includeOfficialCatalog?: boolean;
  readonly maxGathered?: number;
}

/**
 * Gathers official and card-carried `@ACT` smart actions for an actor, enforcing Huginn
 * gather-time secrecy gating and the bounded desk limit (`SMART_ACTION_MAX_GATHERED = 32`).
 */
export function gatherSmartActions(
  world: CoreWorldState,
  actor: SmartActionActorState,
  options: GatherSmartActionsOptions = {},
): GatheredSmartAction[] {
  const maxGathered = clampInt(options.maxGathered ?? SMART_ACTION_MAX_GATHERED, 1, 64);
  const collected: GatheredSmartAction[] = [];
  const seenIds = new Set<string>();

  const ingestSource = (source: string, card: CoreCardRecord | null): void => {
    if (!source || collected.length >= maxGathered) return;
    const { actions, diagnostics } = compileLoreScriptGoapActionsWithDiagnostics(source);
    const errorIds = new Set(
      diagnostics.filter((d) => d.severity === 'error' && d.actionId).map((d) => String(d.actionId).toLowerCase()),
    );
    const easeMap = parseSmartActionEaseBindings(source);

    for (const act of actions) {
      if (collected.length >= maxGathered) break;
      const idLow = act.id.toLowerCase();
      if (seenIds.has(idLow) || errorIds.has(idLow)) continue;
      if (!actionAllowedAtGatherTime(act, card, actor)) continue;
      const isHidden =
        idLow === 'whisper_secret' ||
        act.tags.some((t) => t.toLowerCase() === 'secret') ||
        act.preconditions.some((p) => p.fact === 'actor_knows_secret');
      seenIds.add(idLow);
      collected.push({
        ...act,
        ...(card ? { cardNuid: card.nuid, cardTitle: card.title } : {}),
        visibility: isHidden ? 'hidden' : 'public',
        ease: easeMap.get(idLow),
      });
    }
  };

  const cards = Array.from(world.cards.values()).filter((c) => c && !c.deleted && !isSystemProtectedCard(c));
  cards.sort((a, b) => (a.nuid < b.nuid ? -1 : a.nuid > b.nuid ? 1 : 0));
  for (const card of cards) {
    if (collected.length >= maxGathered) break;
    if (typeof card.content === 'string' && card.content.includes('@ACT:')) {
      ingestSource(card.content, card);
    }
  }

  if (options.extraLoreScript && collected.length < maxGathered) {
    ingestSource(options.extraLoreScript, null);
  }

  if (options.includeOfficialCatalog && collected.length < maxGathered) {
    ingestSource(OFFICIAL_SMART_ACTIONS_LORESCRIPT, null);
  }

  return collected.slice(0, maxGathered);
}

/**
 * Pure integer utility scorer for a single gathered Smart Action, blocking any `[TBD]`, missing
 * ease/need/mood, cost overflow, insufficient RSP activation energy, or secret leak attempt.
 */
export function scoreSmartAction(
  candidate: GatheredSmartAction,
  actor: SmartActionActorState,
  options: ScoreSmartActionOptions = {},
): SmartActionScoreResult {
  const block = (blockedReason: string, easeNeed?: string): SmartActionScoreResult => ({
    actionId: candidate.id,
    ok: false,
    blockedReason,
    easeNeed,
    easedMilli: 0,
    ymirBonusMilli: 0,
    moodMilli: 0,
    utilityMilli: 0,
  });

  if (!Number.isFinite(candidate.cost) || candidate.cost < 0 || candidate.cost > SMART_ACTION_MAX_COST) {
    return block('cost_out_of_bounds');
  }
  const cost = Math.trunc(candidate.cost);

  if (candidate.effects.length === 0) {
    return block('no_effects');
  }

  if (candidate.id.toLowerCase() === 'whisper_secret') {
    for (const eff of candidate.effects) {
      if (eff.fact !== 'whispered' && eff.fact !== 'ally_knows_secret') {
        return block('whisper_secret_public_fact_forbidden');
      }
      if (eff.operation === 'set' && typeof eff.value !== 'boolean') {
        return block('whisper_secret_value_leak_forbidden');
      }
    }
  }

  if (!candidate.ease || candidate.ease.isTbd || candidate.ease.easeMilli === null) {
    return block('missing_or_tbd_ease', candidate.ease?.need);
  }
  const easeMilli = clampInt(candidate.ease.easeMilli, 0, 1000);
  const easeNeed = candidate.ease.need;

  const needParsed = Object.prototype.hasOwnProperty.call(actor.needs, easeNeed)
    ? parseNumericOrTbd(actor.needs[easeNeed])
    : { value: null, isTbd: true };
  if (needParsed.isTbd || needParsed.value === null) {
    return block('missing_or_tbd_need', easeNeed);
  }
  const needMilli = clampInt(needParsed.value, 0, 1000);

  let moodVal: number | null = null;
  if (actor.moodMilli !== undefined) {
    const mParsed = parseNumericOrTbd(actor.moodMilli);
    if (mParsed.isTbd || mParsed.value === null) return block('missing_or_tbd_mood', easeNeed);
    moodVal = clampInt(mParsed.value, 0, 1000);
  } else if (actor.mood && Object.prototype.hasOwnProperty.call(SMART_ACTION_MOOD_MILLI, actor.mood)) {
    moodVal = SMART_ACTION_MOOD_MILLI[actor.mood];
  } else {
    return block('missing_or_tbd_mood', easeNeed);
  }

  if (actor.energyMilli !== undefined) {
    const eParsed = parseNumericOrTbd(actor.energyMilli);
    if (eParsed.isTbd || eParsed.value === null) return block('missing_or_tbd_energy', easeNeed);
    const reqEnergy = cost * SMART_ACTION_ENERGY_PER_COST;
    if (cost > 0 && eParsed.value < reqEnergy) {
      return block('insufficient_rsp_energy', easeNeed);
    }
  }

  let ymirBonusMilli = 0;
  const driveKey = Object.prototype.hasOwnProperty.call(YMIR_DRIVE_FOR_SMART_ACTION, candidate.id.toLowerCase())
    ? YMIR_DRIVE_FOR_SMART_ACTION[candidate.id.toLowerCase()]
    : undefined;
  if (driveKey && actor.ymirDrives && Object.prototype.hasOwnProperty.call(actor.ymirDrives, driveKey)) {
    const rawDrive = actor.ymirDrives[driveKey];
    if (rawDrive !== undefined) {
      const dParsed = parseNumericOrTbd(rawDrive);
      if (dParsed.isTbd || dParsed.value === null) {
        return block('tbd_ymir_drive', easeNeed);
      }
      ymirBonusMilli = Math.floor(clampInt(dParsed.value, 0, 1000) / SMART_ACTION_YMIR_BONUS_DIVISOR);
    }
  }

  if (!satisfiesAll(actor.facts, candidate.preconditions)) {
    return block('preconditions_unmet', easeNeed);
  }

  let fitBonusMilli = 0;
  let ruledOutHere = false;
  if (options.situationalCortex && options.situation) {
    const fitMap = options.situationalCortex.getFitMapForContext(options.situation);
    const idLow = candidate.id.toLowerCase();
    for (const seedKey of options.situation.seeds) {
      const k = seedKey <= idLow ? `${seedKey}|${idLow}` : `${idLow}|${seedKey}`;
      if (Object.prototype.hasOwnProperty.call(fitMap, k)) {
        fitBonusMilli = clampInt(fitBonusMilli + fitMap[k], -200, 200);
      }
    }
    ruledOutHere = options.situationalCortex.isRuledOut(options.situation, idLow);
  }

  const easedMilli = Math.min(needMilli, easeMilli);
  const scoredNeed = clampInt(easedMilli + ymirBonusMilli + fitBonusMilli, 0, 1000);
  const utilityMilli = clampInt(Math.floor((scoredNeed * moodVal) / Math.max(1, cost * 1000)), 0, 1000);

  return {
    actionId: candidate.id,
    ok: true,
    easeNeed,
    easedMilli,
    ymirBonusMilli,
    ...(fitBonusMilli !== 0 ? { fitBonusMilli } : {}),
    ...(ruledOutHere ? { ruledOutHere } : {}),
    moodMilli: moodVal,
    utilityMilli,
  };
}

/**
 * Picks the highest-utility legal gathered action using seeded deterministic tie-breaking,
 * returning an append-only action log and a clean receipt containing ONLY gathered IDs.
 */
export function pickSmartAction(
  gathered: readonly GatheredSmartAction[],
  actor: SmartActionActorState,
  seed: number,
  options: ScoreSmartActionOptions = {},
): SmartActionReceipt {
  const scores: SmartActionScoreResult[] = [];
  const legal: SmartActionScoreResult[] = [];
  const actionLog: SmartActionLogEntry[] = [];
  const byId = new Map<string, GatheredSmartAction>();

  for (const cand of gathered) {
    byId.set(cand.id, cand);
    const res = scoreSmartAction(cand, actor, options);
    scores.push(res);
    if (res.ok) {
      legal.push(res);
    } else {
      actionLog.push({
        kind: 'blocked',
        actionId: cand.id,
        utilityMilli: 0,
        reason: res.blockedReason ?? 'blocked',
      });
    }
  }

  legal.sort((a, b) => {
    const tierA = a.ruledOutHere ? 1 : 0;
    const tierB = b.ruledOutHere ? 1 : 0;
    if (tierA !== tierB) return tierA - tierB;
    if (b.utilityMilli !== a.utilityMilli) return b.utilityMilli - a.utilityMilli;
    const rankDiff = deterministicRank(seed, a.actionId) - deterministicRank(seed, b.actionId);
    if (rankDiff !== 0) return rankDiff;
    return a.actionId < b.actionId ? -1 : a.actionId > b.actionId ? 1 : 0;
  });

  const winner = legal[0] ?? null;
  if (winner) {
    const wonAction = byId.get(winner.actionId);
    actionLog.push({
      kind: 'picked',
      actionId: winner.actionId,
      utilityMilli: winner.utilityMilli,
      reason: `eases:${winner.easeNeed ?? 'unknown'}:utility=${winner.utilityMilli}`,
      effectsApplied: wonAction?.effects.map((e) => `${e.fact}:${e.operation}`) ?? [],
    });
  }

  return {
    seed: Math.trunc(seed),
    actorId: actor.actorId,
    winnerId: winner?.actionId ?? null,
    utilityMilli: winner?.utilityMilli ?? 0,
    reason: winner
      ? `selected=${winner.actionId} eased=${winner.easedMilli} ymir=${winner.ymirBonusMilli} mood=${winner.moodMilli} utility=${winner.utilityMilli}`
      : 'no_legal_smart_action',
    candidateIds: gathered.map((c) => c.id),
    scores,
    actionLog,
  };
}

/**
 * Plans a GOAP sequence over gathered smart actions enforcing `$MaxPlanDepth = 4`.
 */
export function planSmartActionsWithDepthCap(options: {
  entityId: string;
  cycle: SimulationCycle;
  facts: FactState;
  goal: GoalDefinition;
  actions: readonly GatheredSmartAction[];
  maxDepth?: number;
  maxExploredStates?: number;
}): PlanResult {
  const depthCap = Math.min(
    SMART_ACTION_MAX_PLAN_DEPTH,
    Math.max(1, Math.trunc(options.maxDepth ?? SMART_ACTION_MAX_PLAN_DEPTH)),
  );
  return planGoal({
    entityId: options.entityId,
    cycle: options.cycle,
    facts: options.facts,
    goal: options.goal,
    actions: options.actions,
    maxExploredStates: options.maxExploredStates,
    maxDepth: depthCap,
  });
}

export { TBD_SENTINEL };
