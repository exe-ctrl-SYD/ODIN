// @target: /packages/core/src/time/worldRuntime.ts [new file] | @lang: typescript | @theory: Automata Theory
// @intent: Provide an isolated, deterministic ECS simulation runtime owning its WorldRegistry, EventBus, and ordered WorldSystems.

import { EventBus, type EventHandlerError, type EventPayloads, type PublishReport } from './eventBus';
import { WorldRegistry } from './worldRegistry';
import { VitalsSystem } from './systems/vitalsSystem';
import { SpatialGraphSystem, SpatialSystem, type SpatialDiagnostic } from './systems/spatialGraph';
import { MacroTravelSystem } from './systems/macroTravelSystem';
import { EmergentBehaviorSystem } from './systems/emergentBehaviorSystem';
import { HazardSystem } from './systems/hazardSystem';
import { OsmoticBleedSystem } from './systems/osmoticBleedSystem';
import { InfluenceMapSystem } from './systems/influenceMapSystem';
import { CommandBus } from './commandBus';

export interface WorldSystem {
  name: string;
  start?: (registry: WorldRegistry, bus: EventBus, commands: CommandBus) => void;
  update?: (deltaMs: number) => void;
  turnStep?: (deltaMs: number) => void;
  stop?: () => void;
}

export interface WorldRuntimeDiagnostics {
  started: boolean;
  tick: number;
  systemNames: string[];
  listenerCount: number;
  eventErrors: number;
  eventHandlerErrors: readonly EventHandlerError[];
  systemErrors: number;
  systemDiagnostics: readonly SystemDiagnostic[];
  spatialDiagnostics: readonly SpatialDiagnostic[];
}

export interface SystemDiagnostic {
  system: string;
  phase: 'start' | 'update' | 'stop';
  message: string;
}

/**
 * Runtime boundary for one simulation world. Its registry, bus and systems are
 * deliberately instance-owned, so separate worlds cannot observe each other.
 */
export class WorldRuntime {
  public readonly registry: WorldRegistry;
  public readonly bus: EventBus;
  public readonly spatial: SpatialSystem;
  public readonly commands: CommandBus;
  private readonly systems: WorldSystem[];
  private started = false;
  private tickCount = 0;
  private systemErrors = 0;
  private systemDiagnostics: SystemDiagnostic[] = [];

  public constructor(options: {
    registry?: WorldRegistry;
    bus?: EventBus;
    systems?: WorldSystem[];
    includeVitalsSystem?: boolean;
    includeSpatialSystem?: boolean;
    worldSeed?: string;
  } = {}) {
    this.registry = options.registry ?? new WorldRegistry();
    this.bus = options.bus ?? new EventBus();
    this.systems = options.systems ? [...options.systems] : [];
    if (options.includeVitalsSystem !== false && !this.systems.some(system => system.name === 'vitals')) {
      this.systems.unshift(new VitalsSystem());
    }
    if (!this.systems.some(system => system.name === 'macro_travel')) {
      this.systems.push(new MacroTravelSystem(this.registry, this.bus));
    }
    if (!this.systems.some(system => system.name === 'influence_map')) {
      this.systems.push(new InfluenceMapSystem());
    }
    if (!this.systems.some(system => system.name === 'emergent_behavior')) {
      this.systems.push(new EmergentBehaviorSystem());
    }
    if (!this.systems.some(system => system.name === 'environmental_hazards')) {
      this.systems.push(new HazardSystem());
    }
    if (!this.systems.some(system => system.name === 'osmotic_bleed')) {
      this.systems.push(new OsmoticBleedSystem());
    }
    const configuredSpatial = this.systems.find(
      (system): system is SpatialGraphSystem => system instanceof SpatialGraphSystem,
    );
    const spatialSystem = configuredSpatial ?? new SpatialGraphSystem();
    this.spatial = spatialSystem.graph;
    this.commands = new CommandBus(this.registry, this.bus, options.worldSeed ?? 'tabletop');
    if (options.includeSpatialSystem !== false && !configuredSpatial) {
      this.systems.push(spatialSystem);
    }
  }

  start(): void {
    if (this.started) return;
    if (this.bus.isDisposed) {
      throw new Error('Cannot start a WorldRuntime with a disposed EventBus');
    }
    for (const system of this.systems) {
      this.runSystem(system.name, 'start', () => system.start?.(this.registry, this.bus, this.commands));
    }
    this.started = true;
  }

  /** Adds a system at the end of the deterministic update sequence. */
  addSystem(system: WorldSystem): void {
    if (this.started) {
      throw new Error('Stop the WorldRuntime before adding systems');
    }
    this.systems.push(system);
  }

  get isStarted(): boolean {
    return this.started;
  }

  dispatch<T extends keyof EventPayloads>(event: T, payload: EventPayloads[T]): PublishReport {
    return this.bus.publish(event, payload);
  }

  update(deltaMs: number): void {
    if (!this.started) return;
    this.tickCount += 1;
    for (const system of this.systems) {
      this.runSystem(system.name, 'update', () => system.update?.(deltaMs));
    }
  }

  /**
   * Runs one explicit turn-based decision cycle without advancing the
   * continuous simulation clock. Systems opt into this boundary via turnStep.
   */
  stepTurn(deltaMs = 100): void {
    const wasStarted = this.started;
    if (!wasStarted) this.start();
    try {
      for (const system of this.systems) {
        this.runSystem(system.name, 'update', () => system.turnStep?.(deltaMs));
      }
    } finally {
      if (!wasStarted) this.stop();
    }
  }

  stop(): void {
    if (!this.started) return;
    for (const system of [...this.systems].reverse()) {
      this.runSystem(system.name, 'stop', () => system.stop?.());
    }
    this.started = false;
  }

  dispose(): void {
    this.stop();
    this.bus.dispose();
  }

  get diagnostics(): WorldRuntimeDiagnostics {
    return {
      started: this.started,
      tick: this.tickCount,
      systemNames: this.systems.map(system => system.name),
      listenerCount: this.bus.listenerCount(),
      eventErrors: this.bus.totalErrorCount,
      eventHandlerErrors: this.bus.errors,
      systemErrors: this.systemErrors,
      systemDiagnostics: [...this.systemDiagnostics],
      spatialDiagnostics: this.spatial.getDiagnostics(),
    };
  }

  private runSystem(system: string, phase: SystemDiagnostic['phase'], operation: () => void): void {
    try {
      operation();
    } catch (error) {
      this.systemErrors += 1;
      this.systemDiagnostics.push({
        system,
        phase,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
