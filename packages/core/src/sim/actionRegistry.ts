// @target: /packages/core/src/sim/actionRegistry.ts [new file] | @lang: typescript | @theory: Automated Planning & Transfer Learning
// @intent: Persistent, validated, permission-gated @ACT registry with dry-run approval, TypeScript extension hooks, outcome track records, and cross-skill failure/success transfer.

import { compareCodeUnit } from '../kernel/fixedMath';
import type { CoreCardRecord, CoreWorldState } from '../persistence/store';
import {
  compileCardGoapActions,
  compileLoreScriptGoapActionsWithDiagnostics,
  parseFactEffectToken,
  parseFactPredicateToken,
  type ActionAuthorKind,
  type ActionValidationDiagnostic,
  type CompiledActionPrivacyBoundary,
  type CompiledActionRiskTier,
  type CompiledLoreGoapAction,
} from './abilityCompiler';
import {
  applyEffects,
  satisfiesAll,
  type FactEffect,
  type FactPredicate,
  type FactState,
  type GoalDefinition,
} from './contracts';

export type ActionApprovalStatus = 'approved' | 'proposed' | 'rejected' | 'retired';

export interface ActionOutcomeRecord {
  tick: number;
  ok: boolean;
  goalId?: string;
  contextKey?: string;
  reason?: string;
}

export interface RegisteredActionRecord {
  id: string;
  name: string;
  domain: string;
  cost: number;
  preconditions: FactPredicate[];
  effects: FactEffect[];
  tags: string[];
  parents: string[];
  loreScriptSource?: string;
  sourceCardNuid?: string;
  author: ActionAuthorKind;
  status: ActionApprovalStatus;
  requiresPermission: boolean;
  successCount: number;
  failureCount: number;
  recentOutcomes: ActionOutcomeRecord[];
  lastUpdatedTick: number;
  verb?: string;
  bark?: string;
  beat?: string;
  primitive?: string;
  riskTier?: CompiledActionRiskTier;
  requiresConfirm?: boolean;
  privacyBoundary?: CompiledActionPrivacyBoundary;
}

export interface ActionRegistrySnapshot {
  version: 1;
  actions: RegisteredActionRecord[];
}

export interface ActionExecutionPermission {
  granted: boolean;
  actor: string;
  allowedActionIds?: readonly string[];
  reason?: string;
}

export interface ActionExecutionContext {
  entityId: string;
  facts: FactState;
  goalId?: string;
  tick?: number;
  permission?: ActionExecutionPermission;
}

export interface ActionExecutionResult {
  ok: boolean;
  actionId: string;
  refused?: boolean;
  reason?: string;
  before: FactState;
  after: FactState;
  sideEffectResult?: unknown;
}

export type ExternalActionRunner = (ctx: ActionExecutionContext) => {
  ok: boolean;
  factsAfter?: FactState;
  reason?: string;
  result?: unknown;
};

export interface RegisterActionInput {
  id: string;
  name?: string;
  domain?: string;
  cost?: number;
  pre?: readonly (FactPredicate | string)[];
  eff?: readonly (FactEffect | string)[];
  tags?: readonly string[];
  parents?: readonly string[];
  author?: ActionAuthorKind;
  status?: ActionApprovalStatus;
  requiresPermission?: boolean;
  loreScriptSource?: string;
  sourceCardNuid?: string;
  verb?: string;
  bark?: string;
  beat?: string;
  primitive?: string;
  riskTier?: CompiledActionRiskTier;
  requiresConfirm?: boolean;
  privacyBoundary?: CompiledActionPrivacyBoundary;
  run?: ExternalActionRunner;
}

export interface ActionTransferSource {
  actionId: string;
  relationship: 'parent' | 'child' | 'sibling_family' | 'shared_tag';
  sharedKey: string;
  successCount: number;
  failureCount: number;
}

export interface ActionReliabilityProfile {
  actionId: string;
  baseCost: number;
  effectiveCost: number;
  successCount: number;
  failureCount: number;
  directSuccessRateMilli: number;
  transferredSuccessRateMilli: number;
  transferWeight: number;
  transferSources: ActionTransferSource[];
}

export interface ActionDryRunResult {
  ok: boolean;
  valid: boolean;
  preconditionsMet: boolean;
  goalSatisfied: boolean;
  before: FactState;
  after: FactState;
  diagnostics: ActionValidationDiagnostic[];
}

const VALID_ACTION_ID_RE = /^[A-Za-z0-9_.:-]+$/;
const GENERIC_ACTION_TAGS = new Set([
  'general',
  'skill',
  'lorescript-v5',
  'action',
  'cognitive',
  'custom',
]);
const MAX_RECENT_OUTCOMES = 20;

function clampInt(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function uniqueNormalizedList(values: readonly string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of values ?? []) {
    const clean = String(raw ?? '').trim().replace(/^#/, '');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function clonePredicate(p: FactPredicate): FactPredicate {
  return p.value !== undefined
    ? { fact: p.fact, operator: p.operator, value: p.value }
    : { fact: p.fact, operator: p.operator };
}

function cloneEffect(e: FactEffect): FactEffect {
  if (e.operation === 'remove') return { fact: e.fact, operation: 'remove' };
  if (e.operation === 'increment') return { fact: e.fact, operation: 'increment', value: e.value };
  return { fact: e.fact, operation: 'set', value: e.value };
}

export function cloneRegisteredActionRecord(rec: RegisteredActionRecord): RegisteredActionRecord {
  return {
    id: rec.id,
    name: rec.name,
    domain: rec.domain,
    cost: rec.cost,
    preconditions: rec.preconditions.map(clonePredicate),
    effects: rec.effects.map(cloneEffect),
    tags: [...rec.tags],
    parents: [...rec.parents],
    ...(rec.loreScriptSource !== undefined ? { loreScriptSource: rec.loreScriptSource } : {}),
    ...(rec.sourceCardNuid !== undefined ? { sourceCardNuid: rec.sourceCardNuid } : {}),
    author: rec.author,
    status: rec.status,
    requiresPermission: rec.requiresPermission,
    successCount: rec.successCount,
    failureCount: rec.failureCount,
    recentOutcomes: rec.recentOutcomes.map((o) => ({ ...o })),
    lastUpdatedTick: rec.lastUpdatedTick,
    ...(rec.verb !== undefined ? { verb: rec.verb } : {}),
    ...(rec.bark !== undefined ? { bark: rec.bark } : {}),
    ...(rec.beat !== undefined ? { beat: rec.beat } : {}),
    ...(rec.primitive !== undefined ? { primitive: rec.primitive } : {}),
    ...(rec.riskTier !== undefined ? { riskTier: rec.riskTier } : {}),
    ...(rec.requiresConfirm !== undefined ? { requiresConfirm: rec.requiresConfirm } : {}),
    ...(rec.privacyBoundary !== undefined ? { privacyBoundary: rec.privacyBoundary } : {}),
  };
}

export class ActionRegistry {
  private readonly records = new Map<string, RegisteredActionRecord>();
  private readonly runners = new Map<string, ExternalActionRunner>();

  public constructor(snapshot?: ActionRegistrySnapshot | null) {
    if (snapshot) {
      this.importSnapshot(snapshot);
    }
  }

  public get size(): number {
    return this.records.size;
  }

  public clear(): void {
    this.records.clear();
    this.runners.clear();
  }

  public getAction(actionId: string): RegisteredActionRecord | undefined {
    const rec = this.records.get(actionId);
    return rec ? cloneRegisteredActionRecord(rec) : undefined;
  }

  public listActions(filter?: {
    status?: ActionApprovalStatus;
    domain?: string;
    author?: ActionAuthorKind;
  }): RegisteredActionRecord[] {
    const out: RegisteredActionRecord[] = [];
    for (const rec of this.records.values()) {
      if (filter?.status && rec.status !== filter.status) continue;
      if (filter?.domain && rec.domain !== filter.domain) continue;
      if (filter?.author && rec.author !== filter.author) continue;
      out.push(cloneRegisteredActionRecord(rec));
    }
    return out;
  }

  public validateAction(record: Pick<RegisteredActionRecord, 'id' | 'cost' | 'preconditions' | 'effects'>): ActionValidationDiagnostic[] {
    const diagnostics: ActionValidationDiagnostic[] = [];
    const id = String(record.id ?? '').trim();
    if (!id || !VALID_ACTION_ID_RE.test(id)) {
      diagnostics.push({
        code: 'ACT_INVALID_ID',
        severity: 'error',
        actionId: id || '(empty)',
        message: `Invalid action ID "${record.id}": expected non-empty [A-Za-z0-9_.:-]+ identifier.`,
      });
    }
    if (!Number.isFinite(record.cost) || record.cost < 0) {
      diagnostics.push({
        code: 'ACT_INVALID_COST',
        severity: 'error',
        actionId: id || '(unknown)',
        message: `Invalid cost "${record.cost}" for action "${id}": expected finite non-negative number.`,
      });
    }
    for (const pre of record.preconditions ?? []) {
      if (!pre || typeof pre.fact !== 'string' || !pre.fact.trim()) {
        diagnostics.push({
          code: 'ACT_INVALID_PREDICATE',
          severity: 'error',
          actionId: id || '(unknown)',
          message: `Action "${id}" has a precondition with an empty fact key.`,
        });
      }
    }
    for (const eff of record.effects ?? []) {
      if (!eff || typeof eff.fact !== 'string' || !eff.fact.trim()) {
        diagnostics.push({
          code: 'ACT_INVALID_EFFECT',
          severity: 'error',
          actionId: id || '(unknown)',
          message: `Action "${id}" has an effect with an empty fact key.`,
        });
      }
    }
    if (!record.effects || record.effects.length === 0) {
      diagnostics.push({
        code: 'ACT_NO_EFFECTS',
        severity: 'warning',
        actionId: id || '(unknown)',
        message: `Action "${id}" defines zero effects and cannot advance a GOAP goal.`,
      });
    }
    return diagnostics;
  }

  public registerAction(
    input: RegisterActionInput,
    options?: { allowOverwrite?: boolean; tick?: number },
  ): { ok: boolean; record?: RegisteredActionRecord; diagnostics: ActionValidationDiagnostic[] } {
    const id = String(input.id ?? '').trim();
    const diagnostics: ActionValidationDiagnostic[] = [];

    if (!id || !VALID_ACTION_ID_RE.test(id)) {
      diagnostics.push({
        code: 'ACT_INVALID_ID',
        severity: 'error',
        actionId: id || '(empty)',
        message: `Invalid action ID "${input.id}".`,
      });
      return { ok: false, diagnostics };
    }

    const existing = this.records.get(id);
    if (existing && !options?.allowOverwrite) {
      diagnostics.push({
        code: 'ACT_DUPLICATE_ID',
        severity: 'error',
        actionId: id,
        message: `Duplicate action "${id}": already registered (pass allowOverwrite to update).`,
      });
      return { ok: false, diagnostics };
    }

    const cost = input.cost ?? 1;
    if (!Number.isFinite(cost) || cost < 0) {
      diagnostics.push({
        code: 'ACT_INVALID_COST',
        severity: 'error',
        actionId: id,
        message: `Invalid cost "${cost}" for action "${id}".`,
      });
    }

    const preconditions: FactPredicate[] = [];
    for (const item of input.pre ?? []) {
      if (typeof item === 'string') {
        const parsed = parseFactPredicateToken(item);
        if (!parsed) {
          diagnostics.push({
            code: 'ACT_INVALID_PREDICATE',
            severity: 'error',
            actionId: id,
            message: `Invalid precondition clause "${item}" on action "${id}".`,
          });
        } else {
          preconditions.push(parsed);
        }
      } else if (item && typeof item.fact === 'string' && item.fact.trim()) {
        preconditions.push(clonePredicate(item));
      } else {
        diagnostics.push({
          code: 'ACT_INVALID_PREDICATE',
          severity: 'error',
          actionId: id,
          message: `Malformed precondition object on action "${id}".`,
        });
      }
    }

    const effects: FactEffect[] = [];
    for (const item of input.eff ?? []) {
      if (typeof item === 'string') {
        const parsed = parseFactEffectToken(item);
        if (!parsed) {
          diagnostics.push({
            code: 'ACT_INVALID_EFFECT',
            severity: 'error',
            actionId: id,
            message: `Invalid effect clause "${item}" on action "${id}".`,
          });
        } else {
          effects.push(parsed);
        }
      } else if (item && typeof item.fact === 'string' && item.fact.trim()) {
        effects.push(cloneEffect(item));
      } else {
        diagnostics.push({
          code: 'ACT_INVALID_EFFECT',
          severity: 'error',
          actionId: id,
          message: `Malformed effect object on action "${id}".`,
        });
      }
    }

    if (effects.length === 0) {
      diagnostics.push({
        code: 'ACT_NO_EFFECTS',
        severity: 'warning',
        actionId: id,
        message: `Action "${id}" defines zero effects.`,
      });
    }

    if (diagnostics.some((d) => d.severity === 'error')) {
      return { ok: false, diagnostics };
    }

    const author: ActionAuthorKind = input.author ?? existing?.author ?? 'user';
    const isAutoProposedAuthor = author === 'model' || author === 'odin';
    let resolvedStatus: ActionApprovalStatus;
    if (!existing) {
      resolvedStatus = isAutoProposedAuthor ? 'proposed' : (input.status ?? 'approved');
    } else if (input.status !== undefined) {
      resolvedStatus = isAutoProposedAuthor && input.status === 'approved' && existing.status !== 'approved'
        ? 'proposed'
        : input.status;
    } else if (existing.status === 'approved' && !isAutoProposedAuthor) {
      resolvedStatus = 'approved';
    } else if (existing.status === 'approved' && existing.author === author) {
      resolvedStatus = 'approved';
    } else {
      resolvedStatus = isAutoProposedAuthor ? 'proposed' : existing.status;
    }

    const hasRunner = typeof input.run === 'function' || this.runners.has(id);
    const requiresPermission = input.requiresPermission === true || hasRunner;

    const record: RegisteredActionRecord = {
      id,
      name: String(input.name ?? existing?.name ?? id).trim() || id,
      domain: String(input.domain ?? existing?.domain ?? 'general').trim() || 'general',
      cost,
      preconditions,
      effects,
      tags: uniqueNormalizedList(input.tags ?? existing?.tags),
      parents: uniqueNormalizedList(input.parents ?? existing?.parents),
      ...(input.loreScriptSource !== undefined
        ? { loreScriptSource: input.loreScriptSource }
        : existing?.loreScriptSource !== undefined
          ? { loreScriptSource: existing.loreScriptSource }
          : {}),
      ...(input.sourceCardNuid !== undefined
        ? { sourceCardNuid: input.sourceCardNuid }
        : existing?.sourceCardNuid !== undefined
          ? { sourceCardNuid: existing.sourceCardNuid }
          : {}),
      author,
      status: resolvedStatus,
      requiresPermission,
      successCount: existing?.successCount ?? 0,
      failureCount: existing?.failureCount ?? 0,
      recentOutcomes: existing ? existing.recentOutcomes.map((o) => ({ ...o })) : [],
      lastUpdatedTick: options?.tick ?? existing?.lastUpdatedTick ?? 0,
      ...(input.verb !== undefined ? { verb: input.verb } : existing?.verb !== undefined ? { verb: existing.verb } : {}),
      ...(input.bark !== undefined ? { bark: input.bark } : existing?.bark !== undefined ? { bark: existing.bark } : {}),
      ...(input.beat !== undefined ? { beat: input.beat } : existing?.beat !== undefined ? { beat: existing.beat } : {}),
      ...(input.primitive !== undefined
        ? { primitive: input.primitive }
        : existing?.primitive !== undefined
          ? { primitive: existing.primitive }
          : {}),
      ...(input.riskTier !== undefined
        ? { riskTier: input.riskTier }
        : existing?.riskTier !== undefined
          ? { riskTier: existing.riskTier }
          : {}),
      ...(input.requiresConfirm !== undefined
        ? { requiresConfirm: input.requiresConfirm }
        : existing?.requiresConfirm !== undefined
          ? { requiresConfirm: existing.requiresConfirm }
          : {}),
      ...(input.privacyBoundary !== undefined
        ? { privacyBoundary: input.privacyBoundary }
        : existing?.privacyBoundary !== undefined
          ? { privacyBoundary: existing.privacyBoundary }
          : {}),
    };

    this.records.set(id, record);
    if (typeof input.run === 'function') {
      this.runners.set(id, input.run);
    }

    return { ok: true, record: cloneRegisteredActionRecord(record), diagnostics };
  }

  public registerFromLoreScript(
    source: string,
    options?: {
      author?: ActionAuthorKind;
      sourceCardNuid?: string;
      allowOverwrite?: boolean;
      tick?: number;
    },
  ): { ok: boolean; registered: RegisteredActionRecord[]; diagnostics: ActionValidationDiagnostic[] } {
    const compiled = compileLoreScriptGoapActionsWithDiagnostics(source);
    const diagnostics = [...compiled.diagnostics];
    if (diagnostics.some((d) => d.severity === 'error')) {
      return { ok: false, registered: [], diagnostics };
    }

    const registered: RegisteredActionRecord[] = [];
    const rollbackIds: string[] = [];
    const snapshotsBefore = new Map<string, RegisteredActionRecord>();

    for (const act of compiled.actions) {
      const prior = this.records.get(act.id);
      if (prior) snapshotsBefore.set(act.id, cloneRegisteredActionRecord(prior));
      const res = this.registerAction(
        {
          id: act.id,
          name: act.name,
          domain: act.domain,
          cost: act.cost,
          pre: act.preconditions,
          eff: act.effects,
          tags: act.tags,
          parents: act.parents,
          loreScriptSource: act.loreScriptSource,
          ...(options?.sourceCardNuid ? { sourceCardNuid: options.sourceCardNuid } : {}),
          author: act.author ?? options?.author ?? 'user',
          ...(act.verb !== undefined ? { verb: act.verb } : {}),
          ...(act.bark !== undefined ? { bark: act.bark } : {}),
          ...(act.beat !== undefined ? { beat: act.beat } : {}),
          ...(act.primitive !== undefined ? { primitive: act.primitive } : {}),
          ...(act.riskTier !== undefined ? { riskTier: act.riskTier } : {}),
          ...(act.requiresConfirm !== undefined ? { requiresConfirm: act.requiresConfirm } : {}),
          ...(act.privacyBoundary !== undefined ? { privacyBoundary: act.privacyBoundary } : {}),
        },
        { allowOverwrite: options?.allowOverwrite, tick: options?.tick },
      );
      for (const d of res.diagnostics) diagnostics.push(d);
      if (!res.ok || !res.record) {
        // Fail closed across the entire batch if any action in the script fails registration.
        for (const rid of rollbackIds) {
          const old = snapshotsBefore.get(rid);
          if (old) this.records.set(rid, old);
          else this.records.delete(rid);
        }
        return { ok: false, registered: [], diagnostics };
      }
      rollbackIds.push(act.id);
      registered.push(res.record);
    }

    return { ok: true, registered, diagnostics };
  }

  public dryRunAction(
    actionId: string,
    sampleFacts: FactState,
    goal?: GoalDefinition,
  ): ActionDryRunResult {
    const rec = this.records.get(actionId);
    if (!rec) {
      return {
        ok: false,
        valid: false,
        preconditionsMet: false,
        goalSatisfied: false,
        before: sampleFacts,
        after: sampleFacts,
        diagnostics: [
          {
            code: 'ACT_INVALID_ID',
            severity: 'error',
            actionId,
            message: `Action "${actionId}" is not registered.`,
          },
        ],
      };
    }

    const diagnostics = [...this.validateAction(rec)];
    for (const pre of rec.preconditions) {
      if (!Object.prototype.hasOwnProperty.call(sampleFacts, pre.fact)) continue;
      const val = sampleFacts[pre.fact];
      const isTbdVal =
        (typeof val === 'number' && !Number.isFinite(val)) ||
        val === -2147483648 ||
        (typeof val === 'string' && /^\[?TBD/i.test(val.trim()));
      if (isTbdVal) {
        diagnostics.push({
          code: 'ACT_TBD_INPUT',
          severity: 'error',
          actionId,
          message: `Action "${actionId}" blocked: precondition fact "${pre.fact}" is [TBD].`,
        });
      }
    }
    const valid = !diagnostics.some((d) => d.severity === 'error');
    const preconditionsMet = satisfiesAll(sampleFacts, rec.preconditions);
    const after = preconditionsMet ? applyEffects(sampleFacts, rec.effects) : { ...sampleFacts };
    const goalSatisfied = goal ? satisfiesAll(after, goal.desiredFacts) : true;
    const ok = valid && preconditionsMet && goalSatisfied;

    return {
      ok,
      valid,
      preconditionsMet,
      goalSatisfied,
      before: sampleFacts,
      after,
      diagnostics,
    };
  }

  public approveAction(
    actionId: string,
    options?: { sampleFacts?: FactState; goal?: GoalDefinition; requirePreconditionsMet?: boolean },
  ): { ok: boolean; dryRun: ActionDryRunResult } {
    const rec = this.records.get(actionId);
    const sampleFacts = options?.sampleFacts ?? {};
    const dryRun = this.dryRunAction(actionId, sampleFacts, options?.goal);
    if (!rec || !dryRun.valid || rec.effects.length === 0) {
      return { ok: false, dryRun: { ...dryRun, ok: false } };
    }
    if (options?.requirePreconditionsMet && !dryRun.preconditionsMet) {
      return { ok: false, dryRun: { ...dryRun, ok: false } };
    }
    if (options?.goal && !dryRun.goalSatisfied) {
      return { ok: false, dryRun: { ...dryRun, ok: false } };
    }
    rec.status = 'approved';
    return { ok: true, dryRun: { ...dryRun, ok: true } };
  }

  public rejectAction(actionId: string): boolean {
    const rec = this.records.get(actionId);
    if (!rec) return false;
    rec.status = 'rejected';
    return true;
  }

  public retireAction(actionId: string): boolean {
    const rec = this.records.get(actionId);
    if (!rec) return false;
    rec.status = 'retired';
    return true;
  }

  public recordOutcome(
    actionId: string,
    outcome: { ok: boolean; tick?: number; goalId?: string; contextKey?: string; reason?: string },
  ): RegisteredActionRecord | null {
    const rec = this.records.get(actionId);
    if (!rec) return null;
    const tick = typeof outcome.tick === 'number' && Number.isFinite(outcome.tick)
      ? Math.trunc(outcome.tick)
      : rec.lastUpdatedTick + 1;
    if (outcome.ok) rec.successCount += 1;
    else rec.failureCount += 1;
    rec.lastUpdatedTick = tick;
    rec.recentOutcomes.push({
      tick,
      ok: Boolean(outcome.ok),
      ...(outcome.goalId !== undefined ? { goalId: outcome.goalId } : {}),
      ...(outcome.contextKey !== undefined ? { contextKey: outcome.contextKey } : {}),
      ...(outcome.reason !== undefined ? { reason: outcome.reason } : {}),
    });
    if (rec.recentOutcomes.length > MAX_RECENT_OUTCOMES) {
      rec.recentOutcomes.splice(0, rec.recentOutcomes.length - MAX_RECENT_OUTCOMES);
    }
    return cloneRegisteredActionRecord(rec);
  }

  public executeAction(actionId: string, ctx: ActionExecutionContext): ActionExecutionResult {
    const rec = this.records.get(actionId);
    if (!rec) {
      return {
        ok: false,
        actionId,
        reason: 'unknown_action',
        before: ctx.facts,
        after: ctx.facts,
      };
    }
    if (rec.status !== 'approved') {
      return {
        ok: false,
        actionId,
        refused: true,
        reason: `action_not_approved:${rec.status}`,
        before: ctx.facts,
        after: ctx.facts,
      };
    }
    if (!satisfiesAll(ctx.facts, rec.preconditions)) {
      return {
        ok: false,
        actionId,
        reason: 'precondition_failed',
        before: ctx.facts,
        after: ctx.facts,
      };
    }

    const confirmRequired =
      rec.requiresConfirm === true ||
      rec.riskTier === 'confirm_required' ||
      rec.riskTier === 'privacy_restricted';
    const runner = this.runners.get(actionId);
    if (rec.requiresPermission || runner || confirmRequired) {
      const perm = ctx.permission;
      const allowedList = perm?.allowedActionIds;
      const isPermitted =
        Boolean(perm?.granted) &&
        (allowedList === undefined || allowedList.includes(actionId));
      if (!isPermitted) {
        return {
          ok: false,
          actionId,
          refused: true,
          reason: confirmRequired ? 'confirm_required' : 'permission_denied',
          before: ctx.facts,
          after: ctx.facts,
        };
      }
    }

    if (runner) {
      const execOut = runner(ctx);
      const afterFacts = execOut.factsAfter ?? (execOut.ok ? applyEffects(ctx.facts, rec.effects) : ctx.facts);
      this.recordOutcome(actionId, {
        ok: Boolean(execOut.ok),
        tick: ctx.tick,
        goalId: ctx.goalId,
        reason: execOut.reason,
      });
      return {
        ok: Boolean(execOut.ok),
        actionId,
        before: ctx.facts,
        after: afterFacts,
        ...(execOut.reason !== undefined ? { reason: execOut.reason } : {}),
        ...(execOut.result !== undefined ? { sideEffectResult: execOut.result } : {}),
      };
    }

    const after = applyEffects(ctx.facts, rec.effects);
    this.recordOutcome(actionId, {
      ok: true,
      tick: ctx.tick,
      goalId: ctx.goalId,
    });
    return {
      ok: true,
      actionId,
      before: ctx.facts,
      after,
    };
  }

  public computeReliabilityProfile(actionId: string): ActionReliabilityProfile | null {
    const rec = this.records.get(actionId);
    if (!rec) return null;

    const s = rec.successCount;
    const f = rec.failureCount;
    const dN = s + f;
    const directSuccessRateMilli = dN > 0 ? Math.round(((s + 1) * 1000) / (dN + 2)) : 500;

    const recParentsLower = new Map<string, string>();
    for (const p of rec.parents) recParentsLower.set(p.toLowerCase(), p);
    const recTagsLower = new Map<string, string>();
    for (const t of rec.tags) {
      const low = t.toLowerCase();
      if (!GENERIC_ACTION_TAGS.has(low)) recTagsLower.set(low, t);
    }

    const transferSources: ActionTransferSource[] = [];
    let wSucc = 0;
    let wTot = 0;

    for (const other of this.records.values()) {
      if (other.id === rec.id || other.status !== 'approved') continue;
      const oTot = other.successCount + other.failureCount;
      if (oTot <= 0) continue;

      let relationship: ActionTransferSource['relationship'] | null = null;
      let sharedKey = '';
      let weight = 0;

      if (recParentsLower.has(other.id.toLowerCase())) {
        relationship = 'parent';
        sharedKey = other.id;
        weight = 2;
      } else if (other.parents.some((p) => p.toLowerCase() === rec.id.toLowerCase())) {
        relationship = 'child';
        sharedKey = rec.id;
        weight = 2;
      } else {
        for (const op of other.parents) {
          const opLow = op.toLowerCase();
          if (recParentsLower.has(opLow)) {
            relationship = 'sibling_family';
            sharedKey = recParentsLower.get(opLow)!;
            weight = 2;
            break;
          }
        }
        if (!relationship) {
          for (const ot of other.tags) {
            const otLow = ot.toLowerCase();
            if (recTagsLower.has(otLow)) {
              relationship = 'shared_tag';
              sharedKey = recTagsLower.get(otLow)!;
              weight = 1;
              break;
            }
          }
        }
      }

      if (relationship && weight > 0) {
        wSucc += weight * other.successCount;
        wTot += weight * oTot;
        transferSources.push({
          actionId: other.id,
          relationship,
          sharedKey,
          successCount: other.successCount,
          failureCount: other.failureCount,
        });
      }
    }

    const transferredSuccessRateMilli =
      wTot > 0 ? Math.round(((wSucc + 1) * 1000) / (wTot + 2)) : 500;
    const directDeltaMilli =
      dN > 0 ? clampInt(-250, 2500, Math.round(((500 - directSuccessRateMilli) * 3000) / 500)) : 0;
    const transferDeltaMilli =
      wTot > 0 ? clampInt(-150, 1200, Math.round(((500 - transferredSuccessRateMilli) * 1500) / 500)) : 0;
    const effectiveCost = Math.max(
      100,
      Math.round(rec.cost * (1000 + directDeltaMilli + transferDeltaMilli)),
    ) / 1000;

    return {
      actionId: rec.id,
      baseCost: rec.cost,
      effectiveCost,
      successCount: s,
      failureCount: f,
      directSuccessRateMilli,
      transferredSuccessRateMilli,
      transferWeight: wTot,
      transferSources,
    };
  }

  public toPlanningActions(options?: {
    domain?: string;
    includeProposed?: boolean;
    adjustCostsByHistory?: boolean;
  }): CompiledLoreGoapAction[] {
    const includeProposed = options?.includeProposed === true;
    const adjustCosts = options?.adjustCostsByHistory !== false;
    const out: CompiledLoreGoapAction[] = [];

    for (const rec of this.records.values()) {
      if (rec.status !== 'approved' && !(includeProposed && rec.status === 'proposed')) continue;
      if (options?.domain && rec.domain !== options.domain) continue;
      const effectiveCost = adjustCosts
        ? (this.computeReliabilityProfile(rec.id)?.effectiveCost ?? rec.cost)
        : rec.cost;
      out.push({
        id: rec.id,
        name: rec.name,
        domain: rec.domain,
        cost: effectiveCost,
        tags: [...rec.tags],
        parents: [...rec.parents],
        preconditions: rec.preconditions.map(clonePredicate),
        effects: rec.effects.map(cloneEffect),
        loreScriptSource: rec.loreScriptSource ?? '',
        author: rec.author,
        ...(rec.verb !== undefined ? { verb: rec.verb } : {}),
        ...(rec.bark !== undefined ? { bark: rec.bark } : {}),
        ...(rec.beat !== undefined ? { beat: rec.beat } : {}),
        ...(rec.primitive !== undefined ? { primitive: rec.primitive } : {}),
      });
    }

    return out;
  }

  public syncFromCards(
    cards: Iterable<CoreCardRecord>,
    options?: { tick?: number },
  ): { compiled: number; retired: number } {
    const activeCardActionIds = new Set<string>();
    let compiled = 0;

    for (const card of cards) {
      if (!card || card.deleted || typeof card.content !== 'string' || !card.content.trim()) continue;
      const cardActions = compileCardGoapActions([card]);
      const cardCleanTags = uniqueNormalizedList(card.tags ?? []);
      const cardAuthorHint = String(card.fields?.created_by ?? card.fields?.author ?? '').trim().toLowerCase();
      const inferredCardAuthor: 'user' | 'model' =
        cardAuthorHint === 'model' ||
        cardAuthorHint === 'lm' ||
        cardAuthorHint === 'ai' ||
        cardAuthorHint === 'odin' ||
        cardAuthorHint === 'sleep' ||
        cardAuthorHint === 'valkyrie'
          ? 'model'
          : 'user';
      for (const act of cardActions) {
        const res = this.registerAction(
          {
            id: act.id,
            name: act.name,
            domain: act.domain,
            cost: act.cost,
            pre: act.preconditions,
            eff: act.effects,
            tags: uniqueNormalizedList([...act.tags, ...cardCleanTags]),
            parents: act.parents,
            loreScriptSource: act.loreScriptSource,
            sourceCardNuid: card.nuid,
            author: act.author ?? inferredCardAuthor,
            ...(act.verb !== undefined ? { verb: act.verb } : {}),
            ...(act.bark !== undefined ? { bark: act.bark } : {}),
            ...(act.beat !== undefined ? { beat: act.beat } : {}),
            ...(act.primitive !== undefined ? { primitive: act.primitive } : {}),
            ...(act.riskTier !== undefined ? { riskTier: act.riskTier } : {}),
            ...(act.requiresConfirm !== undefined ? { requiresConfirm: act.requiresConfirm } : {}),
            ...(act.privacyBoundary !== undefined ? { privacyBoundary: act.privacyBoundary } : {}),
          },
          { allowOverwrite: true, tick: options?.tick },
        );
        if (res.ok) {
          activeCardActionIds.add(act.id);
          compiled += 1;
        }
      }
    }

    let retired = 0;
    for (const [id, rec] of this.records.entries()) {
      if (!rec.sourceCardNuid) continue;
      if (activeCardActionIds.has(id)) continue;
      if (rec.successCount + rec.failureCount > 0) {
        if (rec.status !== 'retired') {
          rec.status = 'retired';
          retired += 1;
        }
      } else {
        this.records.delete(id);
        retired += 1;
      }
    }

    return { compiled, retired };
  }

  public exportSnapshot(): ActionRegistrySnapshot {
    const actions = Array.from(this.records.values())
      .map(cloneRegisteredActionRecord)
      .sort((a, b) => compareCodeUnit(a.id, b.id));
    return { version: 1, actions };
  }

  public importSnapshot(snapshot: ActionRegistrySnapshot | null | undefined): void {
    this.records.clear();
    if (!snapshot || !Array.isArray(snapshot.actions)) return;
    for (const raw of snapshot.actions) {
      if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) continue;
      this.records.set(raw.id, cloneRegisteredActionRecord(raw));
    }
  }

  public syncToWorld(world: CoreWorldState): void {
    world.actions.clear();
    for (const [id, rec] of this.records.entries()) {
      world.actions.set(id, cloneRegisteredActionRecord(rec));
    }
  }

  public hydrateFromWorld(world: CoreWorldState): void {
    this.records.clear();
    if (!world.actions) return;
    for (const [id, rec] of world.actions.entries()) {
      if (!rec || typeof id !== 'string' || !id.trim()) continue;
      this.records.set(id, cloneRegisteredActionRecord(rec));
    }
  }
}

export function createActionRegistry(snapshot?: ActionRegistrySnapshot | null): ActionRegistry {
  return new ActionRegistry(snapshot);
}
