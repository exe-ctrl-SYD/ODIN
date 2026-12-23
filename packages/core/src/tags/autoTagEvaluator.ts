// @target: /packages/core/src/tags/autoTagEvaluator.ts [new file] | @lang: typescript | @theory: Pure Deterministic Rule Evaluation & Provenance Hashing
// @intent: Evaluate deterministic card/link/gauge triggers to stage inferred tags under card.fields.inferred_tags without mutating human-curated card.tags canon.

import { compareCodeUnit } from '../kernel/fixedMath';
import type { CoreCardRecord, CoreLinkRecord, CoreWorldState } from '../persistence/store';
import type { InferredTagMeta } from './tagActionBehaviors';

export interface AutoTagTriggerContext {
  readonly card: CoreCardRecord;
  readonly links?: readonly CoreLinkRecord[];
  readonly world?: CoreWorldState;
  readonly currentTick?: number;
  readonly enabledPacks?: readonly string[];
  readonly existingInferred?: readonly InferredTagMeta[];
}

export interface AutoTagRule {
  readonly ruleId: string;
  readonly tag: string;
  readonly packId: string;
  readonly evaluate: (ctx: AutoTagTriggerContext) => string | null;
}

export interface AutoTagEvaluationResult {
  readonly added: readonly InferredTagMeta[];
  readonly retained: readonly InferredTagMeta[];
  readonly removed: readonly string[];
  readonly nextInferredTags: readonly InferredTagMeta[];
  readonly changed: boolean;
  readonly activePackDigest: string;
}

function fnv1aHex(raw: string): string {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function readNumField(card: CoreCardRecord, key: string): number | null {
  const fields = card.fields;
  if (!fields || !Object.prototype.hasOwnProperty.call(fields, key)) return null;
  const raw = fields[key];
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.trunc(raw);
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim());
    if (Number.isFinite(n)) return Math.trunc(n);
  }
  return null;
}

function readStrField(card: CoreCardRecord, key: string): string {
  const fields = card.fields;
  if (!fields || !Object.prototype.hasOwnProperty.call(fields, key)) return '';
  const raw = fields[key];
  return typeof raw === 'string' ? raw.trim().toLowerCase() : raw === null || raw === undefined ? '' : String(raw).trim().toLowerCase();
}

function readBoolField(card: CoreCardRecord, key: string): boolean {
  const s = readStrField(card, key);
  return s === 'true' || s === '1' || s === 'yes';
}

function cardTextLower(card: CoreCardRecord): string {
  return `${card.title ?? ''}\n${card.content ?? ''}`.toLowerCase();
}

function countLinks(ctx: AutoTagTriggerContext): { incoming: number; outgoing: number; total: number; links: readonly CoreLinkRecord[] } {
  const links = ctx.links ?? (ctx.world ? ctx.world.links : []);
  let incoming = 0;
  let outgoing = 0;
  for (const l of links) {
    if (l.sourceNuid === ctx.card.nuid) outgoing += 1;
    if (l.targetNuid === ctx.card.nuid) incoming += 1;
  }
  return { incoming, outgoing, total: incoming + outgoing, links };
}

function hasIncomingRel(ctx: AutoTagTriggerContext, rels: readonly string[]): boolean {
  const { links } = countLinks(ctx);
  for (const l of links) {
    if (l.targetNuid !== ctx.card.nuid) continue;
    const rel = String(l.relationshipType ?? '').trim().toLowerCase();
    if (rels.includes(rel)) return true;
  }
  return false;
}

function hasTbdMarker(card: CoreCardRecord): boolean {
  if (typeof card.content === 'string' && /\[(?:TBD|To Be Determined)\b/i.test(card.content)) return true;
  const fields = card.fields ?? {};
  for (const key of Object.keys(fields)) {
    if (!Object.prototype.hasOwnProperty.call(fields, key) || key === 'inferred_tags') continue;
    const val = fields[key];
    if (typeof val === 'string' && /\[(?:TBD|To Be Determined)\b/i.test(val)) return true;
    if (val && typeof val === 'object' && !Array.isArray(val) && (val as { kind?: unknown }).kind === 'tbd') return true;
  }
  return false;
}

function containsAnyPhrase(haystack: string, phrases: readonly string[]): string | null {
  for (const p of phrases) {
    if (haystack.includes(p)) return p;
  }
  return null;
}

/**
 * Pure deterministic auto-tag trigger rules covering Wave 1 (miloBatch1 + voidRndWave1)
 * and opt-in Wave 2 (miloBatch2 + voidRndWave2). Zero LLM calls, zero floating point drift.
 */
export const DEFAULT_AUTO_TAG_RULES: readonly AutoTagRule[] = [
  // ── miloBatch1 (Wave 1) ────────────────────────────────────────────────────
  {
    ruleId: 'mb1.quick_hit',
    tag: '#quick_hit',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const dur = readNumField(card, 'duration_minutes');
      if (dur !== null && dur > 0 && dur <= 5) return `duration_minutes=${dur}`;
      return null;
    },
  },
  {
    ruleId: 'mb1.waiting_on',
    tag: '#waiting_on',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const st = readStrField(card, 'status');
      if (st === 'waiting' || st === 'pending') return `status=${st}`;
      const hit = containsAnyPhrase(cardTextLower(card), ['waiting for', 'waiting on']);
      return hit ? `phrase=${hit}` : null;
    },
  },
  {
    ruleId: 'mb1.time_boxed',
    tag: '#time_boxed',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const slot = readStrField(card, 'time_slot');
      if (slot && /^\d{2}:\d{2}\s*-\s*\d{2}:\d{2}$/.test(slot)) return `time_slot=${slot}`;
      return readStrField(card, 'hard_cutoff') ? 'hard_cutoff=present' : null;
    },
  },
  {
    ruleId: 'mb1.triage',
    tag: '#triage',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      if (readStrField(card, 'severity')) return null;
      const hit = containsAnyPhrase(cardTextLower(card), ['stack trace', 'regression', 'bug:', 'broken build']);
      return hit ? `phrase=${hit}` : null;
    },
  },
  {
    ruleId: 'mb1.ship_gate',
    tag: '#ship_gate',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const st = readStrField(card, 'status');
      return st === 'ready_to_ship' || st === 'ready to ship' ? `status=${st}` : null;
    },
  },
  {
    ruleId: 'mb1.tech_debt',
    tag: '#tech_debt',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const hit = containsAnyPhrase(cardTextLower(card), ['todo:', 'workaround', 'tech debt']);
      return hit ? `phrase=${hit}` : null;
    },
  },
  {
    ruleId: 'mb1.smoke_test',
    tag: '#smoke_test',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const hit = containsAnyPhrase(cardTextLower(card), ['verify fix', 'smoke test']);
      return hit ? `phrase=${hit}` : null;
    },
  },
  {
    ruleId: 'mb1.blocked_chain',
    tag: '#blocked_chain',
    packId: 'miloBatch1',
    evaluate: (ctx) => (hasIncomingRel(ctx, ['depends_on', 'blocked_by', 'blocks']) ? 'incoming_dependency_link' : null),
  },
  {
    ruleId: 'mb1.rollback_ready',
    tag: '#rollback_ready',
    packId: 'miloBatch1',
    evaluate: ({ card }) => (readStrField(card, 'rollback_plan') || readStrField(card, 'revert_script') ? 'rollback_plan=present' : null),
  },
  {
    ruleId: 'mb1.recurring_bill',
    tag: '#recurring_bill',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const hit = containsAnyPhrase(cardTextLower(card), ['autopay', 'recurring invoice', 'annual renewal']);
      return hit ? `phrase=${hit}` : null;
    },
  },
  {
    ruleId: 'mb1.restock',
    tag: '#restock',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const stock = readNumField(card, 'stock_count');
      const par = readNumField(card, 'par_level');
      if (stock !== null && par !== null && stock <= par) return `stock=${stock}<=${par}`;
      return null;
    },
  },
  {
    ruleId: 'mb1.upkeep',
    tag: '#upkeep',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const cat = readStrField(card, 'freshness_category');
      if (cat === 'oil_change' || cat === 'filter' || cat === 'warranty') return `freshness_category=${cat}`;
      return null;
    },
  },
  {
    ruleId: 'mb1.appointment',
    tag: '#appointment',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const hasDate = Boolean(readStrField(card, 'scheduled_date'));
      const hasSlot = Boolean(readStrField(card, 'time_slot'));
      const hasLoc = Boolean(readStrField(card, 'provider') || readStrField(card, 'location'));
      return hasDate && hasSlot && hasLoc ? 'date+time+provider' : null;
    },
  },
  {
    ruleId: 'mb1.paperwork',
    tag: '#paperwork',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const hit = containsAnyPhrase(cardTextLower(card), ['tax form', 'insurance policy', 'lease agreement', 'permit filing']);
      return hit ? `phrase=${hit}` : null;
    },
  },
  {
    ruleId: 'mb1.rough_draft',
    tag: '#rough_draft',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const st = readStrField(card, 'status');
      if (st === 'draft' || st === 'wip') return `status=${st}`;
      return hasTbdMarker(card) ? 'tbd_marker=present' : null;
    },
  },
  {
    ruleId: 'mb1.polish_pass',
    tag: '#polish_pass',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const st = readStrField(card, 'status');
      return st === 'ready_for_edit' || st === 'ready for edit' ? `status=${st}` : null;
    },
  },
  {
    ruleId: 'mb1.canon_lock',
    tag: '#canon_lock',
    packId: 'miloBatch1',
    evaluate: ({ card }) => (readBoolField(card, 'canon_sealed') ? 'canon_sealed=true' : null),
  },
  {
    ruleId: 'mb1.weighing',
    tag: '#weighing',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const hit = containsAnyPhrase(cardTextLower(card), ['pros/cons', 'trade-off', 'or should i']);
      return hit ? `phrase=${hit}` : null;
    },
  },
  {
    ruleId: 'mb1.one_way_door',
    tag: '#one_way_door',
    packId: 'miloBatch1',
    evaluate: ({ card }) => (readBoolField(card, 'irreversible') ? 'irreversible=true' : null),
  },
  {
    ruleId: 'mb1.parked_bet',
    tag: '#parked_bet',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      const st = readStrField(card, 'status');
      if (st === 'parked' || st === 'snoozed') return `status=${st}`;
      return readStrField(card, 'revival_trigger') ? 'revival_trigger=present' : null;
    },
  },
  {
    ruleId: 'mb1.draft_outreach',
    tag: '#draft_outreach',
    packId: 'miloBatch1',
    evaluate: ({ card }) => (readStrField(card, 'recipient') ? 'recipient=present' : null),
  },
  {
    ruleId: 'mb1.handoff',
    tag: '#handoff',
    packId: 'miloBatch1',
    evaluate: ({ card }) => (readStrField(card, 'handoff_to') ? 'handoff_to=present' : null),
  },
  {
    ruleId: 'mb1.promise_kept',
    tag: '#promise_kept',
    packId: 'miloBatch1',
    evaluate: ({ card }) => (readStrField(card, 'promised_to') && readStrField(card, 'promise_due_date') ? 'promise+due_date' : null),
  },
  {
    ruleId: 'mb1.stale_drift',
    tag: '#stale_drift',
    packId: 'miloBatch1',
    evaluate: ({ card, currentTick }) => {
      const last = readNumField(card, 'last_touched_tick');
      if (currentTick === undefined || last === null) return null;
      const age = Math.trunc(currentTick) - last;
      return age > 90 ? `age_ticks=${age}>90` : null;
    },
  },
  {
    ruleId: 'mb1.duplicate_suspect',
    tag: '#duplicate_suspect',
    packId: 'miloBatch1',
    evaluate: ({ card }) => (readStrField(card, 'merge_candidates') ? 'merge_candidates=present' : null),
  },
  {
    ruleId: 'mb1.orphan_node',
    tag: '#orphan_node',
    packId: 'miloBatch1',
    evaluate: (ctx) => {
      const { total } = countLinks(ctx);
      if (total > 0) return null;
      const ageTicks = readNumField(ctx.card, 'age_ticks');
      if (ageTicks !== null && ageTicks > 2) return `links=0,age_ticks=${ageTicks}`;
      if (ctx.currentTick !== undefined) {
        const created = readNumField(ctx.card, 'created_tick');
        if (created !== null && Math.trunc(ctx.currentTick) - created > 2) {
          return `links=0,age=${Math.trunc(ctx.currentTick) - created}`;
        }
      }
      return null;
    },
  },
  {
    ruleId: 'mb1.redacted_vault',
    tag: '#redacted_vault',
    packId: 'miloBatch1',
    evaluate: ({ card }) => {
      if (card.boundary?.clearance === 'author-only') return 'clearance=author-only';
      const hit = containsAnyPhrase(cardTextLower(card), ['do not share', 'private/']);
      return hit ? `phrase=${hit}` : null;
    },
  },

  // ── voidRndWave1 (Wave 1 high-safety subset) ───────────────────────────────
  {
    ruleId: 'vr1.quarantined',
    tag: '#quarantined',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      if (readStrField(card, 'source_trust') === 'untrusted') return 'source_trust=untrusted';
      if (readBoolField(card, 'quarantined')) return 'quarantined=true';
      return null;
    },
  },
  {
    ruleId: 'vr1.contested_claim',
    tag: '#contested_claim',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      const st = readStrField(card, 'status');
      if (st === 'disputed' || readBoolField(card, 'contradiction_flag')) return 'disputed_or_contradiction';
      return null;
    },
  },
  {
    ruleId: 'vr1.hearsay_only',
    tag: '#hearsay_only',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      const tier = readStrField(card, 'source_tier');
      if (tier === 'rumor' || tier === 'model') return `source_tier=${tier}`;
      const ind = readNumField(card, 'independent_source_count') ?? readNumField(card, 'independent_sources');
      if (ind !== null && ind <= 1 && readStrField(card, 'status') === 'provisional') return `ind_sources=${ind}`;
      return null;
    },
  },
  {
    ruleId: 'vr1.blindspot',
    tag: '#blindspot',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      const unc = readNumField(card, 'tbd_uncertainty_milli');
      if (unc !== null && unc >= 600) return `tbd_uncertainty_milli=${unc}`;
      return hasTbdMarker(card) ? 'tbd_marker=present' : null;
    },
  },
  {
    ruleId: 'vr1.evidence_anchor',
    tag: '#evidence_anchor',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      const ind = readNumField(card, 'independent_source_count') ?? readNumField(card, 'independent_sources');
      const hasHash = Boolean(readStrField(card, 'content_hash') || readStrField(card, 'canon_seal_digest'));
      if (ind !== null && ind >= 2 && hasHash) return `ind_sources=${ind}+hash`;
      return null;
    },
  },
  {
    ruleId: 'vr1.shadow_run',
    tag: '#shadow_run',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => (readStrField(card, 'commit_policy') === 'shadow' ? 'commit_policy=shadow' : null),
  },
  {
    ruleId: 'vr1.replay_verified',
    tag: '#replay_verified',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      const replays = readNumField(card, 'replay_count');
      const last = readStrField(card, 'last_content_hash');
      const prev = readStrField(card, 'prev_content_hash');
      if (readStrField(card, 'seed') && replays !== null && replays >= 2 && last && last === prev) {
        return `replays=${replays},hash=${last}`;
      }
      return null;
    },
  },
  {
    ruleId: 'vr1.tripwire_armed',
    tag: '#tripwire_armed',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => (readBoolField(card, 'tripwire_enabled') ? 'tripwire_enabled=true' : null),
  },
  {
    ruleId: 'vr1.leakage_risk',
    tag: '#leakage_risk',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      if (card.boundary?.state === 'sealed' && (readBoolField(card, 'held_out') || readBoolField(card, 'answer_key'))) {
        return 'sealed+held_out_or_answer_key';
      }
      return null;
    },
  },
  {
    ruleId: 'vr1.quota_throttled',
    tag: '#quota_throttled',
    packId: 'voidRndWave1',
    evaluate: ({ card }) => {
      for (const meter of ['tokens', 'heap_mb', 'ticks', 'api_calls']) {
        const used = readNumField(card, `${meter}_used`);
        const cap = readNumField(card, `${meter}_cap`);
        if (used !== null && cap !== null && cap > 0 && used * 100 >= cap * 80) {
          return `${meter}=${used}/${cap}`;
        }
      }
      return null;
    },
  },

  // ── miloBatch2 (Wave 2 opt-in) ─────────────────────────────────────────────
  {
    ruleId: 'mb2.flash_drill',
    tag: '#flash_drill',
    packId: 'miloBatch2',
    evaluate: ({ card }) => {
      const m = readNumField(card, 'mastery_level');
      return m !== null && m < 3 ? `mastery_level=${m}` : null;
    },
  },
  {
    ruleId: 'mb2.budget_cap',
    tag: '#budget_cap',
    packId: 'miloBatch2',
    evaluate: ({ card }) => (readNumField(card, 'budget_cap_cents') !== null ? 'budget_cap_cents=present' : null),
  },
  {
    ruleId: 'mb2.return_window',
    tag: '#return_window',
    packId: 'miloBatch2',
    evaluate: ({ card }) => (readStrField(card, 'return_deadline') ? 'return_deadline=present' : null),
  },
  {
    ruleId: 'mb2.package_track',
    tag: '#package_track',
    packId: 'miloBatch2',
    evaluate: ({ card }) => (readStrField(card, 'tracking_number') ? 'tracking_number=present' : null),
  },
  {
    ruleId: 'mb2.human_gate',
    tag: '#human_gate',
    packId: 'miloBatch2',
    evaluate: ({ card }) => (readBoolField(card, 'requires_human_signoff') ? 'requires_human_signoff=true' : null),
  },

  // ── voidRndWave2 (Wave 2 opt-in) ───────────────────────────────────────────
  {
    ruleId: 'vr2.dormant',
    tag: '#dormant',
    packId: 'voidRndWave2',
    evaluate: ({ card, currentTick }) => {
      const openTasks = readNumField(card, 'open_task_count') ?? 0;
      const wake = readStrField(card, 'wake_condition');
      const last = readNumField(card, 'last_touched_tick');
      if (openTasks === 0 && wake && currentTick !== undefined && last !== null && Math.trunc(currentTick) - last >= 14) {
        return `dormant_ticks=${Math.trunc(currentTick) - last}`;
      }
      return null;
    },
  },
  {
    ruleId: 'vr2.recovery_debt',
    tag: '#recovery_debt',
    packId: 'voidRndWave2',
    evaluate: ({ card }) => {
      const fatigue = readNumField(card, 'fatigue_milli');
      return fatigue !== null && fatigue >= 750 ? `fatigue_milli=${fatigue}` : null;
    },
  },
  {
    ruleId: 'vr2.saturated',
    tag: '#saturated',
    packId: 'voidRndWave2',
    evaluate: ({ card }) => {
      const load = readNumField(card, 'load_milli');
      return load !== null && load >= 900 ? `load_milli=${load}` : null;
    },
  },
  {
    ruleId: 'vr2.high_barrier',
    tag: '#high_barrier',
    packId: 'voidRndWave2',
    evaluate: ({ card }) => {
      const ea = readNumField(card, 'startup_cost_milli');
      const steps = readNumField(card, 'completed_steps') ?? 0;
      const def = readNumField(card, 'deferred_count') ?? 0;
      return ea !== null && ea >= 700 && steps === 0 && def >= 2 ? `startup=${ea},def=${def}` : null;
    },
  },
  {
    ruleId: 'vr2.preregistered',
    tag: '#preregistered',
    packId: 'voidRndWave2',
    evaluate: ({ card }) => {
      if (readStrField(card, 'pass_marks_hash') && !readBoolField(card, 'marks_mutated')) {
        return 'pass_marks_hash=locked';
      }
      return null;
    },
  },
  {
    ruleId: 'vr2.control_arm',
    tag: '#control_arm',
    packId: 'voidRndWave2',
    evaluate: ({ card }) => {
      const b = readNumField(card, 'budget_units');
      const tb = readNumField(card, 'treatment_budget_units');
      if (readStrField(card, 'arm_role') === 'control' && b !== null && tb !== null && b === tb) {
        return `equal_budget=${b}`;
      }
      return null;
    },
  },
];

const DEFAULT_ENABLED_AUTO_PACKS: readonly string[] = ['universalCore', 'miloBatch1', 'voidRndWave1'];

function expandAutoPackSet(enabledPacks?: readonly string[]): Set<string> {
  const input = enabledPacks && enabledPacks.length > 0 ? enabledPacks : DEFAULT_ENABLED_AUTO_PACKS;
  const out = new Set<string>(['universalCore']);
  for (const raw of input) {
    const clean = String(raw ?? '').trim();
    if (!clean) continue;
    if (clean === 'wave1') {
      out.add('miloBatch1');
      out.add('voidRndWave1');
    } else if (clean === 'wave2' || clean === 'all') {
      out.add('miloBatch1');
      out.add('voidRndWave1');
      out.add('miloBatch2');
      out.add('voidRndWave2');
    } else if (clean === 'voidRndSystems') {
      out.add('voidRndWave1');
      out.add('voidRndWave2');
    } else {
      out.add(clean);
    }
  }
  return out;
}

export function readInferredTagsFromCard(card: CoreCardRecord): InferredTagMeta[] {
  const raw = card.fields?.inferred_tags;
  if (!raw) return [];
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  }
  const out: InferredTagMeta[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Partial<InferredTagMeta>;
    if (obj.inferred !== true) continue;
    if (typeof obj.tag !== 'string' || !obj.tag.trim()) continue;
    if (typeof obj.ruleId !== 'string' || !obj.ruleId.trim()) continue;
    if (typeof obj.triggerHash !== 'string' || !obj.triggerHash.trim()) continue;
    const tick = typeof obj.evaluatedAtTick === 'number' && Number.isFinite(obj.evaluatedAtTick)
      ? Math.trunc(obj.evaluatedAtTick)
      : 0;
    out.push({
      tag: obj.tag.trim().toLowerCase().startsWith('#') ? obj.tag.trim().toLowerCase() : `#${obj.tag.trim().toLowerCase()}`,
      inferred: true,
      ruleId: obj.ruleId.trim(),
      triggerHash: obj.triggerHash.trim(),
      evaluatedAtTick: tick,
      ...(typeof obj.packId === 'string' && obj.packId.trim() ? { packId: obj.packId.trim() } : {}),
    });
  }
  return serializeInferredTagsField(out);
}

export function serializeInferredTagsField(tags: readonly InferredTagMeta[]): InferredTagMeta[] {
  const byTag = new Map<string, InferredTagMeta>();
  for (const t of tags) {
    byTag.set(t.tag, t);
  }
  return Array.from(byTag.keys())
    .sort(compareCodeUnit)
    .map((k) => byTag.get(k)!);
}

/**
 * Evaluates pure deterministic trigger rules against a card without mutating `card.tags`.
 * Produces added, retained, and removed inferred tags with provenance hashes.
 */
export function evaluateAutoTagsForCard(
  ctx: AutoTagTriggerContext,
  rules: readonly AutoTagRule[] = DEFAULT_AUTO_TAG_RULES,
): AutoTagEvaluationResult {
  const activePackSet = expandAutoPackSet(ctx.enabledPacks);
  const sortedPacks = Array.from(activePackSet).sort(compareCodeUnit);
  const activePackDigest = fnv1aHex(`autopacks:${sortedPacks.join(',')}|rules:${rules.length}`);
  const tick = typeof ctx.currentTick === 'number' && Number.isFinite(ctx.currentTick)
    ? Math.trunc(ctx.currentTick)
    : 0;

  const existing = ctx.existingInferred
    ? serializeInferredTagsField(ctx.existingInferred)
    : readInferredTagsFromCard(ctx.card);
  const prevByTag = new Map<string, InferredTagMeta>();
  for (const e of existing) prevByTag.set(e.tag, e);

  const nextByTag = new Map<string, InferredTagMeta>();
  const added: InferredTagMeta[] = [];
  const retained: InferredTagMeta[] = [];

  for (const rule of rules) {
    if (!activePackSet.has(rule.packId)) continue;
    const evidence = rule.evaluate(ctx);
    if (!evidence) continue;
    const triggerHash = fnv1aHex(`${rule.ruleId}|${rule.tag}|${evidence}`);
    const prior = prevByTag.get(rule.tag);
    if (prior && prior.triggerHash === triggerHash && prior.ruleId === rule.ruleId) {
      nextByTag.set(rule.tag, prior);
      retained.push(prior);
    } else {
      const meta: InferredTagMeta = {
        tag: rule.tag,
        inferred: true,
        ruleId: rule.ruleId,
        triggerHash,
        evaluatedAtTick: tick,
        packId: rule.packId,
      };
      nextByTag.set(rule.tag, meta);
      added.push(meta);
    }
  }

  const removed: string[] = [];
  for (const oldTag of prevByTag.keys()) {
    if (!nextByTag.has(oldTag)) {
      removed.push(oldTag);
    }
  }
  removed.sort(compareCodeUnit);
  added.sort((a, b) => compareCodeUnit(a.tag, b.tag));
  retained.sort((a, b) => compareCodeUnit(a.tag, b.tag));

  const nextInferredTags = serializeInferredTagsField(Array.from(nextByTag.values()));
  const changed = added.length > 0 || removed.length > 0;

  return {
    added,
    retained,
    removed,
    nextInferredTags,
    changed,
    activePackDigest,
  };
}
