// @target: /packages/core/src/sim/primitives.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Provide content-free simulation primitives (core.Drives, core action pack go_to/talk/seek/avoid/hide, TBD/missing-input skip rules, and tick-boundary trait component queueing).

import { z } from 'zod';
import { TBD_SENTINEL, intAdd, isTbdSentinel } from '../kernel/fixedMath';
import type { RSPTrace } from './rsp/types';
import {
  type ActionDefinition,
  type FactEffect,
  type FactPredicate,
  type FactState,
  type FactValue,
  type GoalDefinition,
  type PlanResult,
  type SimulationCycle,
  type UtilityDrive,
} from './contracts';
import { planGoal, selectDrive, type DriveSelection } from './decisionPipeline';

export const CORE_DRIVES_COMPONENT_ID = 'core.Drives' as const;

export type DriveValueOrTbd = number | typeof TBD_SENTINEL | '[TBD]' | { kind: 'tbd'; question?: string };

export interface CoreDrivesComponent {
  def: typeof CORE_DRIVES_COMPONENT_ID;
  version: 1;
  /** Authored integer baseline (in milli-units or integer scale, e.g. 0..1000). Never mutated by runtime ticks. */
  authoredBaseline: Record<string, DriveValueOrTbd>;
  /** Runtime integer deltas accumulated from RSP hooks and narrative events. */
  runtimeDeltas: Record<string, number>;
}

export const CoreDrivesComponentSchema: z.ZodType<CoreDrivesComponent, z.ZodTypeDef, unknown> = z.object({
  def: z.literal(CORE_DRIVES_COMPONENT_ID),
  version: z.literal(1),
  authoredBaseline: z.record(z.string(), z.any()),
  runtimeDeltas: z.record(z.string(), z.number()),
}) as unknown as z.ZodType<CoreDrivesComponent, z.ZodTypeDef, unknown>;

export function createCoreDrives(
  authoredBaseline: Record<string, DriveValueOrTbd> = {},
  runtimeDeltas: Record<string, number> = {},
): CoreDrivesComponent {
  return {
    def: CORE_DRIVES_COMPONENT_ID,
    version: 1,
    authoredBaseline: { ...authoredBaseline },
    runtimeDeltas: { ...runtimeDeltas },
  };
}

export function isTbdDriveValue(value: unknown): boolean {
  if (typeof value === 'number') return isTbdSentinel(value);
  if (typeof value === 'string') return value.trim() === '[TBD]' || value.trim().startsWith('[TBD:');
  if (value && typeof value === 'object' && (value as { kind?: string }).kind === 'tbd') return true;
  return false;
}

export type DriveReadResult =
  | { status: 'ok'; value: number }
  | { status: 'tbd_blocked'; diagnostic: 'LS1602'; key: string }
  | { status: 'missing_input'; diagnostic: 'LS3123'; key: string };

/**
 * Reads an integer drive value from `core.Drives`.
 * Missing inputs or `[TBD]` values never read as zero: they return explicit block statuses.
 */
export function readDriveValue(
  drives: CoreDrivesComponent | null | undefined,
  driveKey: string,
): DriveReadResult {
  if (!drives) {
    return { status: 'missing_input', diagnostic: 'LS3123', key: driveKey };
  }
  const hasAuthored = Object.prototype.hasOwnProperty.call(drives.authoredBaseline, driveKey);
  const hasRuntime = Object.prototype.hasOwnProperty.call(drives.runtimeDeltas, driveKey);
  if (!hasAuthored && !hasRuntime) {
    return { status: 'missing_input', diagnostic: 'LS3123', key: driveKey };
  }
  const authored = drives.authoredBaseline[driveKey];
  if (hasAuthored && isTbdDriveValue(authored)) {
    return { status: 'tbd_blocked', diagnostic: 'LS1602', key: driveKey };
  }
  const baseInt = typeof authored === 'number' ? Math.trunc(authored) : 0;
  const deltaInt = typeof drives.runtimeDeltas[driveKey] === 'number' ? Math.trunc(drives.runtimeDeltas[driveKey]) : 0;
  const combined = intAdd(baseInt, deltaInt);
  if (isTbdSentinel(combined)) {
    return { status: 'tbd_blocked', diagnostic: 'LS1602', key: driveKey };
  }
  return {
    status: 'ok',
    value: Math.max(0, Math.min(1000, combined)),
  };
}

export interface RspDriveRule {
  rspTag: string;
  driveKey: string;
  /** Integer delta per 100,000 PPM of trace concentration. */
  deltaPer100kPpm: number;
}

export interface RspDriveMappingPack {
  packId: string;
  rules: readonly RspDriveRule[];
}

export const DEFAULT_CORE_RSP_DRIVE_PACK: RspDriveMappingPack = {
  packId: 'core.default-drives',
  rules: [
    { rspTag: '#fear', driveKey: 'safety', deltaPer100kPpm: 150 },
    { rspTag: '#dread', driveKey: 'safety', deltaPer100kPpm: 180 },
    { rspTag: '#paranoia', driveKey: 'secrecy', deltaPer100kPpm: 160 },
    { rspTag: '#suspicion', driveKey: 'secrecy', deltaPer100kPpm: 120 },
    { rspTag: '#curiosity', driveKey: 'curiosity', deltaPer100kPpm: 170 },
    { rspTag: '#obsession', driveKey: 'curiosity', deltaPer100kPpm: 200 },
    { rspTag: '#loyalty', driveKey: 'belonging', deltaPer100kPpm: 150 },
    { rspTag: '#compassion', driveKey: 'belonging', deltaPer100kPpm: 140 },
    { rspTag: '#grief', driveKey: 'belonging', deltaPer100kPpm: 130 },
    { rspTag: '#ambition', driveKey: 'purpose', deltaPer100kPpm: 160 },
    { rspTag: '#duty', driveKey: 'purpose', deltaPer100kPpm: 150 },
  ],
};

/**
 * Updates the runtime layer of `core.Drives` from RSP traces via a pack-supplied mapping hook.
 * Authored baseline values are never modified, and `[TBD]` baselines remain `[TBD]`.
 */
export function applyRspToCoreDrives(
  drives: CoreDrivesComponent,
  traces: readonly Pick<RSPTrace, 'tag' | 'ppm'>[],
  pack: RspDriveMappingPack = DEFAULT_CORE_RSP_DRIVE_PACK,
): CoreDrivesComponent {
  const nextRuntime: Record<string, number> = { ...drives.runtimeDeltas };

  for (const trace of traces) {
    if (!trace.ppm || trace.ppm <= 0) continue;
    const normTag = trace.tag.startsWith('#') ? trace.tag.toLowerCase() : `#${trace.tag.toLowerCase()}`;
    for (const rule of pack.rules) {
      const ruleTag = rule.rspTag.startsWith('#') ? rule.rspTag.toLowerCase() : `#${rule.rspTag.toLowerCase()}`;
      if (ruleTag !== normTag) continue;
      // Integer fixed-point scaling: floor((ppm * deltaPer100kPpm) / 100000)
      const shift = Math.floor((Math.trunc(trace.ppm) * Math.trunc(rule.deltaPer100kPpm)) / 100000);
      nextRuntime[rule.driveKey] = (nextRuntime[rule.driveKey] ?? 0) + shift;
    }
  }

  return {
    ...drives,
    authoredBaseline: { ...drives.authoredBaseline },
    runtimeDeltas: nextRuntime,
  };
}

export type CoreActionId = 'go_to' | 'talk' | 'seek' | 'avoid' | 'hide';

export interface CoreActionPackEntry extends ActionDefinition {
  id: CoreActionId;
  label: string;
  description: string;
  requiredComponents: readonly string[];
  requiredDrives: readonly string[];
  requiredFacts: readonly string[];
}

/**
 * Content-free core action pack (`go_to`, `talk`, `seek`, `avoid`, `hide`).
 * Contains zero combat, dice, HP, or play-module terminology.
 */
export const CORE_ACTION_PACK: readonly CoreActionPackEntry[] = [
  {
    id: 'go_to',
    label: 'Go To Destination',
    description: 'Move toward a known place or waypoint along an accessible path.',
    cost: 1,
    requiredComponents: ['core.Identity', 'core.Place'],
    requiredDrives: ['purpose'],
    requiredFacts: ['destination_reachable'],
    preconditions: [{ fact: 'destination_reachable', operator: 'truthy' }],
    effects: [{ fact: 'at_destination', operation: 'set', value: true }],
  },
  {
    id: 'talk',
    label: 'Converse / Exchange Knowledge',
    description: 'Engage a co-located interlocutor in conversation or inquiry.',
    cost: 1,
    requiredComponents: ['core.Identity', 'core.Relationships'],
    requiredDrives: ['belonging'],
    requiredFacts: ['interlocutor_present'],
    preconditions: [{ fact: 'interlocutor_present', operator: 'truthy' }],
    effects: [{ fact: 'dialogue_shared', operation: 'set', value: true }],
  },
  {
    id: 'seek',
    label: 'Seek Information or Subject',
    description: 'Investigate an unresolved lead, clue, or missing subject.',
    cost: 1,
    requiredComponents: ['core.Identity', 'core.Knowledge'],
    requiredDrives: ['curiosity'],
    requiredFacts: ['lead_available'],
    preconditions: [{ fact: 'lead_available', operator: 'truthy' }],
    effects: [{ fact: 'clue_discovered', operation: 'set', value: true }],
  },
  {
    id: 'avoid',
    label: 'Avoid Hazard or Confrontation',
    description: 'Steer clear of a perceived source of danger or friction.',
    cost: 1,
    requiredComponents: ['core.Identity', 'core.Place'],
    requiredDrives: ['safety'],
    requiredFacts: ['danger_perceived'],
    preconditions: [{ fact: 'danger_perceived', operator: 'truthy' }],
    effects: [
      { fact: 'danger_avoided', operation: 'set', value: true },
      { fact: 'danger_perceived', operation: 'set', value: false },
    ],
  },
  {
    id: 'hide',
    label: 'Conceal Presence',
    description: 'Withdraw from observation and conceal presence in available cover.',
    cost: 1,
    requiredComponents: ['core.Identity', 'core.Secrets'],
    requiredDrives: ['secrecy'],
    requiredFacts: ['concealment_available'],
    preconditions: [{ fact: 'concealment_available', operator: 'truthy' }],
    effects: [{ fact: 'presence_concealed', operation: 'set', value: true }],
  },
];

export interface CoreDriveGoalSpec {
  driveKey: string;
  goal: GoalDefinition;
  predicate?: FactPredicate;
}

export const DEFAULT_CORE_DRIVE_GOALS: readonly CoreDriveGoalSpec[] = [
  {
    driveKey: 'purpose',
    goal: {
      id: 'goal.reach_destination',
      desiredFacts: [{ fact: 'at_destination', operator: 'truthy' }],
    },
    predicate: { fact: 'destination_reachable', operator: 'truthy' },
  },
  {
    driveKey: 'belonging',
    goal: {
      id: 'goal.share_dialogue',
      desiredFacts: [{ fact: 'dialogue_shared', operator: 'truthy' }],
    },
    predicate: { fact: 'interlocutor_present', operator: 'truthy' },
  },
  {
    driveKey: 'curiosity',
    goal: {
      id: 'goal.discover_clue',
      desiredFacts: [{ fact: 'clue_discovered', operator: 'truthy' }],
    },
    predicate: { fact: 'lead_available', operator: 'truthy' },
  },
  {
    driveKey: 'safety',
    goal: {
      id: 'goal.avoid_danger',
      desiredFacts: [{ fact: 'danger_avoided', operator: 'truthy' }],
    },
    predicate: { fact: 'danger_perceived', operator: 'truthy' },
  },
  {
    driveKey: 'secrecy',
    goal: {
      id: 'goal.conceal_presence',
      desiredFacts: [{ fact: 'presence_concealed', operator: 'truthy' }],
    },
    predicate: { fact: 'concealment_available', operator: 'truthy' },
  },
];

export interface SkippedEvaluationRecord {
  targetId: string;
  kind: 'drive' | 'action';
  reason: 'missing_component' | 'tbd_input' | 'missing_input';
  diagnosticCode: 'LS3123' | 'LS1602';
  detail: string;
}

export interface CoreNarrativePlanReport {
  entityId: string;
  playEnabled: false;
  eligibleDrives: UtilityDrive[];
  eligibleActions: CoreActionPackEntry[];
  skipped: SkippedEvaluationRecord[];
  driveSelection: DriveSelection;
  selectedGoal: GoalDefinition | null;
  planResult: PlanResult;
}

function isFactMissingOrTbd(facts: Record<string, unknown>, key: string): 'missing' | 'tbd' | 'ok' {
  if (!Object.prototype.hasOwnProperty.call(facts, key) || facts[key] === undefined) {
    return 'missing';
  }
  if (isTbdDriveValue(facts[key])) {
    return 'tbd';
  }
  return 'ok';
}

/**
 * Plans narrative actions for an entity from its `core.Drives` component and `CORE_ACTION_PACK`
 * in a world with `play` disabled.
 * Any missing component, missing input, or `[TBD]` field causes the affected drive or action to
 * skip/block with a diagnostic rather than reading as zero.
 */
export function planCoreNarrativeFromDrives(options: {
  entityId: string;
  drives: CoreDrivesComponent | null | undefined;
  componentsPresent: ReadonlySet<string> | readonly string[];
  facts: Record<string, FactValue | DriveValueOrTbd>;
  cycle: SimulationCycle;
  actions?: readonly CoreActionPackEntry[];
  driveGoals?: readonly CoreDriveGoalSpec[];
}): CoreNarrativePlanReport {
  const componentSet =
    options.componentsPresent instanceof Set
      ? options.componentsPresent
      : new Set(options.componentsPresent);
  const actions = options.actions ?? CORE_ACTION_PACK;
  const driveGoals = options.driveGoals ?? DEFAULT_CORE_DRIVE_GOALS;
  const skipped: SkippedEvaluationRecord[] = [];
  const eligibleDrives: UtilityDrive[] = [];
  const eligibleActions: CoreActionPackEntry[] = [];

  const hasDrivesComponent = componentSet.has(CORE_DRIVES_COMPONENT_ID) && Boolean(options.drives);

  // 1. Evaluate drives from `core.Drives`
  for (const spec of driveGoals) {
    if (!hasDrivesComponent) {
      skipped.push({
        targetId: `drive.${spec.driveKey}`,
        kind: 'drive',
        reason: 'missing_component',
        diagnosticCode: 'LS3123',
        detail: `Entity ${options.entityId} lacks ${CORE_DRIVES_COMPONENT_ID}`,
      });
      continue;
    }

    const readRes = readDriveValue(options.drives, spec.driveKey);
    if (readRes.status === 'tbd_blocked') {
      skipped.push({
        targetId: `drive.${spec.driveKey}`,
        kind: 'drive',
        reason: 'tbd_input',
        diagnosticCode: 'LS1602',
        detail: `Drive "${spec.driveKey}" is [TBD] and cannot be evaluated as zero`,
      });
      continue;
    }
    if (readRes.status === 'missing_input') {
      skipped.push({
        targetId: `drive.${spec.driveKey}`,
        kind: 'drive',
        reason: 'missing_input',
        diagnosticCode: 'LS3123',
        detail: `Drive "${spec.driveKey}" is not defined on ${options.entityId}`,
      });
      continue;
    }

    if (spec.predicate) {
      const factCheck = isFactMissingOrTbd(options.facts, spec.predicate.fact);
      if (factCheck === 'tbd') {
        skipped.push({
          targetId: `drive.${spec.driveKey}`,
          kind: 'drive',
          reason: 'tbd_input',
          diagnosticCode: 'LS1602',
          detail: `Fact "${spec.predicate.fact}" required by drive "${spec.driveKey}" is [TBD]`,
        });
        continue;
      }
      if (factCheck === 'missing') {
        skipped.push({
          targetId: `drive.${spec.driveKey}`,
          kind: 'drive',
          reason: 'missing_input',
          diagnosticCode: 'LS3123',
          detail: `Fact "${spec.predicate.fact}" required by drive "${spec.driveKey}" is missing`,
        });
        continue;
      }
    }

    const baseScoreUnit = readRes.value / 1000;
    eligibleDrives.push({
      id: `drive.${spec.driveKey}`,
      goalId: spec.goal.id,
      baseScore: baseScoreUnit,
      considerations: spec.predicate
        ? [
            {
              id: `cond.${spec.driveKey}`,
              predicate: spec.predicate,
              weight: 1.0,
              scoreWhenTrue: baseScoreUnit,
              scoreWhenFalse: 0,
            },
          ]
        : [],
    });
  }

  // 2. Filter actions by required components, required drives, and required facts
  for (const action of actions) {
    const missingComp = action.requiredComponents.find((c) => !componentSet.has(c));
    if (missingComp) {
      skipped.push({
        targetId: action.id,
        kind: 'action',
        reason: 'missing_component',
        diagnosticCode: 'LS3123',
        detail: `Action "${action.id}" requires component "${missingComp}"`,
      });
      continue;
    }

    let driveBlocked = false;
    for (const reqDrive of action.requiredDrives) {
      const dRes = readDriveValue(options.drives, reqDrive);
      if (dRes.status === 'tbd_blocked') {
        skipped.push({
          targetId: action.id,
          kind: 'action',
          reason: 'tbd_input',
          diagnosticCode: 'LS1602',
          detail: `Action "${action.id}" reads [TBD] drive "${reqDrive}"`,
        });
        driveBlocked = true;
        break;
      }
      if (dRes.status === 'missing_input') {
        skipped.push({
          targetId: action.id,
          kind: 'action',
          reason: 'missing_input',
          diagnosticCode: 'LS3123',
          detail: `Action "${action.id}" reads missing drive "${reqDrive}"`,
        });
        driveBlocked = true;
        break;
      }
    }
    if (driveBlocked) continue;

    let factBlocked = false;
    for (const reqFact of action.requiredFacts) {
      const fStatus = isFactMissingOrTbd(options.facts, reqFact);
      if (fStatus === 'tbd') {
        skipped.push({
          targetId: action.id,
          kind: 'action',
          reason: 'tbd_input',
          diagnosticCode: 'LS1602',
          detail: `Action "${action.id}" reads [TBD] fact "${reqFact}"`,
        });
        factBlocked = true;
        break;
      }
      if (fStatus === 'missing') {
        skipped.push({
          targetId: action.id,
          kind: 'action',
          reason: 'missing_input',
          diagnosticCode: 'LS3123',
          detail: `Action "${action.id}" reads missing fact "${reqFact}"`,
        });
        factBlocked = true;
        break;
      }
    }
    if (factBlocked) continue;

    eligibleActions.push(action);
  }

  // Build sanitized FactState (excluding object-shaped TBD markers)
  const sanitizedFacts: Record<string, FactValue> = {};
  for (const [k, v] of Object.entries(options.facts)) {
    if (isTbdDriveValue(v)) {
      sanitizedFacts[k] = '[TBD]';
    } else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
      sanitizedFacts[k] = v as FactValue;
    }
  }

  const driveSelection = selectDrive(eligibleDrives, sanitizedFacts, options.cycle.seed);
  const selectedGoal = driveSelection.selected
    ? driveGoals.find((g) => g.goal.id === driveSelection.selected!.goalId)?.goal ?? null
    : null;

  const planResult = planGoal({
    entityId: options.entityId,
    cycle: options.cycle,
    facts: sanitizedFacts,
    goal: selectedGoal ?? undefined,
    actions: eligibleActions,
  });

  return {
    entityId: options.entityId,
    playEnabled: false,
    eligibleDrives,
    eligibleActions,
    skipped,
    driveSelection,
    selectedGoal,
    planResult,
  };
}

// ── Tick-Boundary Trait Component Queue (§10.5 & Step 4a) ────────────────────

export interface TraitComponentOperation {
  entityNuid: string;
  traitId: string;
  /** Declaration order of the trait tag on the entity (A5.4: 0, 1, 2, ...). */
  declarationOrder: number;
  op: '+' | '-';
  componentId: string;
  layer: 'authored' | 'runtime';
  defaultFields?: Record<string, unknown>;
}

export interface EntityComponentTable {
  active: Map<string, { def: string; layer: 'authored' | 'runtime'; fields: Record<string, unknown> }>;
  detached: Map<string, { def: string; layer: 'authored' | 'runtime'; fields: Record<string, unknown>; detachedAtTick: number }>;
}

export interface TraitQueueDiagnostic {
  code: 'LS3124';
  entityNuid: string;
  traitId: string;
  componentId: string;
  message: string;
}

/**
 * Queues trait-driven component additions and removals (`+Component`, `-Component`)
 * so they never apply mid-tick, and flushes them at the tick boundary in the fixed
 * deterministic order required by A5.4 + NUID.
 */
export class TraitComponentQueue {
  private pending: TraitComponentOperation[] = [];

  public enqueue(op: TraitComponentOperation): void {
    this.pending.push({ ...op });
  }

  public get pendingCount(): number {
    return this.pending.length;
  }

  public flushAtTickBoundary(
    entities: Map<string, EntityComponentTable>,
    currentTick: number,
    loadedModules: ReadonlySet<string> = new Set(['core']),
  ): {
    applied: TraitComponentOperation[];
    diagnostics: TraitQueueDiagnostic[];
  } {
    const batch = [...this.pending];
    this.pending = [];

    // Fixed deterministic order: declarationOrder (A5.4), then entityNuid, then traitId, then componentId
    batch.sort((a, b) => {
      if (a.declarationOrder !== b.declarationOrder) return a.declarationOrder - b.declarationOrder;
      if (a.entityNuid !== b.entityNuid) return a.entityNuid < b.entityNuid ? -1 : 1;
      if (a.traitId !== b.traitId) return a.traitId < b.traitId ? -1 : 1;
      if (a.componentId !== b.componentId) return a.componentId < b.componentId ? -1 : 1;
      return 0;
    });

    const applied: TraitComponentOperation[] = [];
    const diagnostics: TraitQueueDiagnostic[] = [];

    for (const item of batch) {
      const modulePrefix = item.componentId.includes('.')
        ? item.componentId.split('.')[0]
        : 'core';

      if (!loadedModules.has(modulePrefix)) {
        diagnostics.push({
          code: 'LS3124',
          entityNuid: item.entityNuid,
          traitId: item.traitId,
          componentId: item.componentId,
          message: `Trait "${item.traitId}" references component "${item.componentId}" from unloaded module "${modulePrefix}"; clause ignored.`,
        });
        continue;
      }

      let table = entities.get(item.entityNuid);
      if (!table) {
        table = { active: new Map(), detached: new Map() };
        entities.set(item.entityNuid, table);
      }

      if (item.op === '+') {
        const existing = table.active.get(item.componentId);
        const previouslyDetached = table.detached.get(item.componentId);
        if (existing) {
          // Runtime traits never overwrite authored canon fields
          if (existing.layer === 'authored' && item.layer === 'runtime') {
            applied.push(item);
            continue;
          }
          table.active.set(item.componentId, {
            def: item.componentId,
            layer: existing.layer === 'authored' ? 'authored' : item.layer,
            fields: { ...(item.defaultFields ?? {}), ...existing.fields },
          });
        } else if (previouslyDetached) {
          table.detached.delete(item.componentId);
          table.active.set(item.componentId, {
            def: item.componentId,
            layer: previouslyDetached.layer,
            fields: { ...(item.defaultFields ?? {}), ...previouslyDetached.fields },
          });
        } else {
          table.active.set(item.componentId, {
            def: item.componentId,
            layer: item.layer,
            fields: { ...(item.defaultFields ?? {}) },
          });
        }
        applied.push(item);
      } else {
        const existing = table.active.get(item.componentId);
        if (existing) {
          table.active.delete(item.componentId);
          // Detach instead of deleting data on the spot (§10.5)
          table.detached.set(item.componentId, {
            ...existing,
            detachedAtTick: currentTick,
          });
        }
        applied.push(item);
      }
    }

    return { applied, diagnostics };
  }
}
