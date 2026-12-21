// @target: /packages/core/src/infra/daemonSimulationBridge.ts [new file] | @lang: typescript | @theory: Discrete Event Simulation & Deterministic Throttling/Debouncing
// @intent: Opt-in bidirectional bridge between ODIN's typed EventBus and a generic heartbeat/daemon bus, with tick-based throttle/debounce coalescing, echo-loop prevention, and Heimdall sealed-node gating.

import { compareCodeUnit } from '../kernel/fixedMath';
import type { EventBus } from '../time/eventBus';

export type HeartbeatBridgeAction =
  | 'ECSActionCommitted'
  | 'SpatialMoved'
  | 'FrictionDiscovered'
  | 'NodeCreated'
  | 'NodeUpdated'
  | 'ECSStateSynced'
  | 'SimulationTickSynced'
  | 'ProposalApproved'
  | 'FrictionScanRequested';

export interface HeartbeatBridgeEvent {
  readonly action: HeartbeatBridgeAction;
  readonly nodeUid: string;
  readonly tick: number;
  readonly payload: Record<string, unknown>;
}

export type HeartbeatBridgeHandler = (event: HeartbeatBridgeEvent) => void;

export interface HeartbeatBridgeBus {
  dispatch(event: HeartbeatBridgeEvent, channel?: string): void;
  subscribe(channel: string, handler: HeartbeatBridgeHandler): () => void;
  getDispatched(): readonly HeartbeatBridgeEvent[];
}

/**
 * Pure in-memory typed channel bus decoupled from LoreEngine's `DaemonBus`.
 */
export function createTypedHeartbeatBus(): HeartbeatBridgeBus {
  const listeners = new Map<string, HeartbeatBridgeHandler[]>();
  const dispatched: HeartbeatBridgeEvent[] = [];

  return {
    dispatch(event: HeartbeatBridgeEvent, channel?: string): void {
      dispatched.push(event);
      if (channel) {
        const list = listeners.get(channel);
        if (list) {
          for (let i = 0; i < list.length; i += 1) list[i](event);
        }
        return;
      }
      const delivered = new Set<HeartbeatBridgeHandler>();
      const channels = [...listeners.keys()].sort(compareCodeUnit);
      for (let c = 0; c < channels.length; c += 1) {
        const list = listeners.get(channels[c]);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 1) {
          const handler = list[i];
          if (delivered.has(handler)) continue;
          delivered.add(handler);
          handler(event);
        }
      }
    },

    subscribe(channel: string, handler: HeartbeatBridgeHandler): () => void {
      const list = listeners.get(channel) ?? [];
      list.push(handler);
      listeners.set(channel, list);
      return () => {
        const current = listeners.get(channel);
        if (!current) return;
        const filtered = current.filter((fn) => fn !== handler);
        if (filtered.length > 0) listeners.set(channel, filtered);
        else listeners.delete(channel);
      };
    },

    getDispatched(): readonly HeartbeatBridgeEvent[] {
      return [...dispatched];
    },
  };
}

export interface DaemonSimulationBridgeOptions {
  readonly coreBus: EventBus;
  readonly heartbeatBus: HeartbeatBridgeBus;
  /** Minimum ticks between forwarded events for the same `(action, nodeUid)` key. Default 0 (disabled). */
  readonly minIntervalTicks?: number;
  /** Wait ticks after the last event for the same `(action, nodeUid)` before flushing. Default 0 (immediate). */
  readonly debounceWindowTicks?: number;
  /** Deterministic tick getter (no `Date.now` / `setTimeout`). */
  readonly clock?: () => number;
  /** Optional Heimdall guard: returning true blocks forward dispatch for that `nodeUid`. */
  readonly isSealedNode?: (nodeUid: string) => boolean;
  /** Reverse subscription channels on `heartbeatBus`. */
  readonly channels?: readonly string[];
  /** Opt-in play/VTT event adapter enabling `combat:attack_resolved` (and `roll`/`damage`) forwarding. Defaults to `false`. */
  readonly enablePlayEventAdapter?: boolean;
}

export interface DaemonSimulationBridgeStats {
  readonly forwardedCount: number;
  readonly coalescedCount: number;
  readonly sealedBlockedCount: number;
  readonly reverseCount: number;
  readonly pendingDebounceCount: number;
}

export interface DaemonSimulationBridge {
  dispose(): void;
  isActive(): boolean;
  flush(currentTick?: number): number;
  getStats(): DaemonSimulationBridgeStats;
}

/**
 * Wires a deterministic bidirectional bridge between ODIN's `EventBus` and a generic
 * `HeartbeatBridgeBus` with tick-based throttle/debounce, Heimdall seal blocking, and
 * echo-loop suppression on reverse mutations.
 */
export function wireDaemonSimulationBridge(
  options: DaemonSimulationBridgeOptions,
): DaemonSimulationBridge {
  const { coreBus, heartbeatBus } = options;
  const minIntervalTicks = Math.max(0, Math.trunc(options.minIntervalTicks ?? 0));
  const debounceWindowTicks = Math.max(0, Math.trunc(options.debounceWindowTicks ?? 0));
  const isSealedNode = options.isSealedNode ?? (() => false);
  const channels = options.channels ?? ['WorldBuilder', 'LoreOracle', 'Interrogator'];

  let seq = 0;
  let logicalTick = 0;
  let active = true;
  let insideReverseMutation = false;

  let forwardedCount = 0;
  let coalescedCount = 0;
  let sealedBlockedCount = 0;
  let reverseCount = 0;

  const lastSentTick = new Map<string, number>();
  const pendingDebounced = new Map<
    string,
    { event: HeartbeatBridgeEvent; lastTick: number }
  >();

  const currentTickNow = (): number => {
    if (options.clock) return Math.trunc(options.clock());
    return logicalTick;
  };

  const nextSeq = (): number => {
    seq += 1;
    return seq;
  };

  const emitOrCoalesce = (
    action: HeartbeatBridgeAction,
    nodeUid: string,
    payload: Record<string, unknown>,
  ): void => {
    if (!active) return;
    if (isSealedNode(nodeUid)) {
      sealedBlockedCount += 1;
      return;
    }

    const tick = currentTickNow();
    const event: HeartbeatBridgeEvent = { action, nodeUid, tick, payload };
    const key = `${action}::${nodeUid}`;

    if (debounceWindowTicks > 0) {
      if (pendingDebounced.has(key)) {
        coalescedCount += 1;
      }
      pendingDebounced.set(key, { event, lastTick: tick });
      return;
    }

    if (minIntervalTicks > 0) {
      const prev = lastSentTick.get(key);
      if (prev !== undefined && tick - prev < minIntervalTicks) {
        coalescedCount += 1;
        return;
      }
    }

    lastSentTick.set(key, tick);
    forwardedCount += 1;
    heartbeatBus.dispatch(event);
  };

  const flush = (explicitTick?: number): number => {
    if (explicitTick !== undefined) {
      logicalTick = Math.trunc(explicitTick);
    }
    const tick = currentTickNow();
    const keys = [...pendingDebounced.keys()].sort(compareCodeUnit);
    let flushed = 0;

    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const entry = pendingDebounced.get(key);
      if (!entry) continue;
      if (explicitTick === undefined && debounceWindowTicks > 0) {
        if (tick - entry.lastTick < debounceWindowTicks) continue;
      } else if (debounceWindowTicks > 0 && tick - entry.lastTick < debounceWindowTicks) {
        continue;
      }

      if (minIntervalTicks > 0) {
        const prev = lastSentTick.get(key);
        if (prev !== undefined && tick - prev < minIntervalTicks) {
          coalescedCount += 1;
          pendingDebounced.delete(key);
          continue;
        }
      }

      pendingDebounced.delete(key);
      lastSentTick.set(key, tick);
      forwardedCount += 1;
      flushed += 1;
      heartbeatBus.dispatch(entry.event);
    }

    return flushed;
  };

  const unsubs: Array<() => void> = [];

  // ── Forward Translations: EventBus -> HeartbeatBridgeBus ──────────────────

  unsubs.push(
    coreBus.subscribe('core:vital_modification_resolved', (payload) => {
      if (!active || !payload.accepted) return;
      emitOrCoalesce('ECSActionCommitted', payload.entityId, {
        actionName:
          payload.effectiveDelta !== undefined && payload.effectiveDelta < 0
            ? 'vital_depleted'
            : 'vital_restored',
        source: payload.sourceId ?? 'system',
        targetId: payload.entityId,
        vital: payload.vital ?? payload.requestedLabel,
        delta: payload.effectiveDelta ?? payload.delta,
        before: payload.before,
        after: payload.after,
        mitigation: payload.mitigationApplied,
        conditions: payload.conditionsApplied,
      });
    }),
  );

  if (options.enablePlayEventAdapter === true) {
    unsubs.push(
      coreBus.subscribe('combat:attack_resolved', (payload) => {
        if (!active) return;
        const targetId = payload.defenderId ?? payload.targetId ?? 'unknown';
        emitOrCoalesce('ECSActionCommitted', targetId, {
          actionName: 'combat_attack',
          source: payload.attackerId,
          targetId,
          roll: payload.roll,
          hit: payload.hit,
          critical: payload.critical,
          damage: payload.damage ?? payload.totalDamage,
          damageType: payload.damageType,
          conditions: payload.conditionsApplied,
        });
      }),
    );
  }

  unsubs.push(
    coreBus.subscribe('spatial:moved', (payload) => {
      if (!active) return;
      emitOrCoalesce('SpatialMoved', payload.entityId, {
        coords: { x: payload.x, y: payload.y, z: payload.z ?? 0 },
        previousPosition: payload.previousPosition,
        travelDistance: payload.travelDistance,
        zoneId: payload.zoneId,
      });
    }),
  );

  unsubs.push(
    coreBus.subscribe('tabletop:token_moved', (payload) => {
      if (!active) return;
      emitOrCoalesce('SpatialMoved', payload.tokenId, {
        coords: {
          x: payload.x ?? payload.to.x,
          y: payload.y ?? payload.to.y,
          z: payload.elevation ?? 0,
        },
        rotation: payload.rotation,
      });
    }),
  );

  unsubs.push(
    coreBus.subscribe('hazard:triggered', (payload) => {
      if (!active) return;
      const id = nextSeq();
      const tick = currentTickNow();
      emitOrCoalesce('FrictionDiscovered', payload.entityId, {
        frictionId: `fric-${id}-${payload.hazardId}`,
        sourceUid: payload.hazardId,
        sourceTitle: `Hazard ${payload.hazardId}`,
        conflictType: 'environmental',
        severity: payload.potency > 15 ? 'critical' : payload.potency > 8 ? 'high' : 'medium',
        description: `Entity ${payload.entityId} triggered hazard ${payload.hazardId} applying effect ${payload.effect}`,
        tags: ['hazard', 'environmental', payload.effect],
        tick,
      });
    }),
  );

  unsubs.push(
    coreBus.subscribe('world:entity_created', (payload) => {
      if (!active) return;
      emitOrCoalesce('NodeCreated', payload.entityId, {
        category: payload.category,
        blueprintId: payload.blueprintId,
        tags: payload.tags,
        components: payload.initialComponents,
      });
    }),
  );

  unsubs.push(
    coreBus.subscribe('world:entity_mutated', (payload) => {
      if (!active || insideReverseMutation) return;
      emitOrCoalesce('NodeUpdated', payload.entityId, {
        component: payload.component,
        changes: payload.changes,
        previous: payload.previous,
      });
    }),
  );

  unsubs.push(
    coreBus.subscribe('scenario:step_completed', (payload) => {
      if (!active) return;
      emitOrCoalesce('ECSStateSynced', `scenario:${payload.scenarioId}`, {
        scenarioId: payload.scenarioId,
        stepIndex: payload.stepIndex,
        stepId: payload.stepId,
        tick: currentTickNow(),
      });
    }),
  );

  unsubs.push(
    coreBus.subscribe('world:time_ticked', (payload) => {
      if (!active) return;
      logicalTick = Math.trunc(payload.worldTime);
      flush(logicalTick);
      emitOrCoalesce('SimulationTickSynced', `cycle:${payload.cycleId}`, {
        worldTime: payload.worldTime,
        cycleId: payload.cycleId,
        deltaMs: payload.deltaMs,
      });
    }),
  );

  // ── Reverse Translations: HeartbeatBridgeBus -> EventBus ──────────────────

  const reverseHandler: HeartbeatBridgeHandler = (event) => {
    if (!active) return;
    if (event.action === 'ProposalApproved') {
      const entityId = event.payload.entityId;
      const changes = event.payload.changes;
      if (typeof entityId === 'string' && changes && typeof changes === 'object') {
        reverseCount += 1;
        insideReverseMutation = true;
        try {
          coreBus.dispatch('world:entity_mutated', {
            entityId,
            category: typeof event.payload.category === 'string' ? event.payload.category : undefined,
            component: typeof event.payload.component === 'string' ? event.payload.component : 'tags',
            changes: changes as Record<string, unknown>,
          });
        } finally {
          insideReverseMutation = false;
        }
      }
      return;
    }

    if (event.action === 'FrictionScanRequested') {
      reverseCount += 1;
      const id = nextSeq();
      const targetUids = Array.isArray(event.payload.targetUids)
        ? event.payload.targetUids.map((u) => String(u))
        : [];
      const rawCentroid = event.payload.centroid as { x?: number; y?: number } | undefined;
      coreBus.dispatch('spatial:cluster_detected', {
        clusterId: `cluster-${id}`,
        entityIds: targetUids,
        centroid: {
          x: typeof rawCentroid?.x === 'number' ? rawCentroid.x : 0,
          y: typeof rawCentroid?.y === 'number' ? rawCentroid.y : 0,
        },
        radius: typeof event.payload.radius === 'number' ? event.payload.radius : 100,
      });
    }
  };

  for (let i = 0; i < channels.length; i += 1) {
    unsubs.push(heartbeatBus.subscribe(channels[i], reverseHandler));
  }

  return {
    dispose(): void {
      active = false;
      pendingDebounced.clear();
      for (let i = 0; i < unsubs.length; i += 1) {
        unsubs[i]();
      }
      unsubs.length = 0;
    },
    isActive(): boolean {
      return active;
    },
    flush,
    getStats(): DaemonSimulationBridgeStats {
      return {
        forwardedCount,
        coalescedCount,
        sealedBlockedCount,
        reverseCount,
        pendingDebounceCount: pendingDebounced.size,
      };
    },
  };
}
