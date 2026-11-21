// @target: /packages/core/src/cognition/storylets.ts [new file] | @lang: typescript | @theory: Quality-Based Narrative (QBN) & AI Drama Management
// @intent: Provide Rete-indexed Storylets (QBN modules) and a deterministic AI Director for macro session pacing and tension curves.

import { FIXED_SCALE } from '../kernel/fixedMath';
import { splitMix64Draw } from '../rng/splitmix64';
import type { FactEffect } from '../sim/contracts';
import type { LeanReteEngine, ReteAgendaItem, ReteCondition } from './rete';

export interface StoryletDef {
  readonly id: string;
  readonly title: string;
  readonly domain: string;
  readonly tags: readonly string[];
  readonly prerequisites: readonly ReteCondition[];
  readonly baseUrgencyMilli: number;
  readonly cooldownTicks: number;
  readonly maxTriggers: number;
  readonly exclusiveGroup?: string;
  readonly tensionDeltaMilli: number;
  readonly taskId?: string;
  readonly effects?: readonly FactEffect[];
  readonly payload: Record<string, unknown>;
}

export interface StoryletRuntimeState {
  triggerCount: number;
  lastTriggeredTick: number;
}

export interface EligibleStoryletMatch {
  readonly storylet: StoryletDef;
  readonly matchedEntityNuids: string[];
}

export interface SelectedStorylet {
  readonly storylet: StoryletDef;
  readonly matchedEntityNuids: string[];
  readonly scoreMilli: number;
  readonly targetTensionMilli: number;
  readonly predictedTensionMilli: number;
  readonly rationale: string;
}

export class StoryletDeck {
  private readonly defs = new Map<string, StoryletDef>();
  private readonly states = new Map<string, StoryletRuntimeState>();

  public registerStorylet(def: StoryletDef, rete?: LeanReteEngine): void {
    this.defs.set(def.id, def);
    if (!this.states.has(def.id)) {
      this.states.set(def.id, { triggerCount: 0, lastTriggeredTick: -1 });
    }
    if (rete) {
      rete.addRule({
        id: `storylet:${def.id}`,
        salience: def.baseUrgencyMilli,
        conditions: def.prerequisites,
        target: 'storylet',
        payloadId: def.id,
      });
    }
  }

  public registerAll(defs: readonly StoryletDef[], rete?: LeanReteEngine): void {
    for (const def of defs) {
      this.registerStorylet(def, rete);
    }
  }

  public getStorylet(id: string): StoryletDef | undefined {
    return this.defs.get(id);
  }

  public getAllStorylets(): StoryletDef[] {
    return Array.from(this.defs.values()).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  public getState(id: string): StoryletRuntimeState {
    return this.states.get(id) ?? { triggerCount: 0, lastTriggeredTick: -1 };
  }

  public recordTriggered(id: string, tick: number): void {
    const st = this.states.get(id) ?? { triggerCount: 0, lastTriggeredTick: -1 };
    st.triggerCount += 1;
    st.lastTriggeredTick = tick;
    this.states.set(id, st);
  }

  public getEligibleStorylets(
    tick: number,
    reteAgenda: readonly ReteAgendaItem[],
  ): EligibleStoryletMatch[] {
    const entitiesByStorylet = new Map<string, Set<string>>();

    for (const item of reteAgenda) {
      if (item.target !== 'storylet') continue;
      let set = entitiesByStorylet.get(item.payloadId);
      if (!set) {
        set = new Set<string>();
        entitiesByStorylet.set(item.payloadId, set);
      }
      for (const nuid of item.entityNuids) set.add(nuid);
    }

    const out: EligibleStoryletMatch[] = [];
    for (const [id, entitySet] of entitiesByStorylet.entries()) {
      const def = this.defs.get(id);
      if (!def) continue;
      const st = this.getState(id);
      if (def.maxTriggers > 0 && st.triggerCount >= def.maxTriggers) continue;
      if (st.lastTriggeredTick >= 0 && tick - st.lastTriggeredTick < def.cooldownTicks) continue;
      out.push({
        storylet: def,
        matchedEntityNuids: Array.from(entitySet).sort(),
      });
    }

    out.sort((a, b) => (a.storylet.id < b.storylet.id ? -1 : a.storylet.id > b.storylet.id ? 1 : 0));
    return out;
  }
}

export const DEFAULT_TENSION_CURVE_MILLI: readonly number[] = [300, 500, 750, 900, 450, 350];

export class AiDirector {
  public currentTensionMilli: number;
  public tbdLoadMilli = 0;
  public contradictionPressureMilli = 0;
  public tick = 0;
  private readonly targetTensionCurveMilli: readonly number[];
  private readonly recencyWindow: number;
  private readonly recentIds: string[] = [];

  public constructor(options: {
    targetTensionCurveMilli?: readonly number[];
    initialTensionMilli?: number;
    recencyWindow?: number;
  } = {}) {
    this.targetTensionCurveMilli =
      options.targetTensionCurveMilli && options.targetTensionCurveMilli.length > 0
        ? [...options.targetTensionCurveMilli]
        : DEFAULT_TENSION_CURVE_MILLI;
    this.currentTensionMilli = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(options.initialTensionMilli ?? 300)));
    this.recencyWindow = Math.max(1, Math.trunc(options.recencyWindow ?? 4));
  }

  public updateSignals(signals: {
    tick?: number;
    tbdLoadMilli?: number;
    contradictionPressureMilli?: number;
    currentTensionMilli?: number;
  }): void {
    if (signals.tick !== undefined) this.tick = Math.max(0, Math.trunc(signals.tick));
    if (signals.tbdLoadMilli !== undefined) {
      this.tbdLoadMilli = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(signals.tbdLoadMilli)));
    }
    if (signals.contradictionPressureMilli !== undefined) {
      this.contradictionPressureMilli = Math.max(
        0,
        Math.min(FIXED_SCALE, Math.trunc(signals.contradictionPressureMilli)),
      );
    }
    if (signals.currentTensionMilli !== undefined) {
      this.currentTensionMilli = Math.max(0, Math.min(FIXED_SCALE, Math.trunc(signals.currentTensionMilli)));
    }
  }

  public getTargetTensionMilli(tick = this.tick): number {
    const idx = Math.max(0, Math.trunc(tick)) % this.targetTensionCurveMilli.length;
    return this.targetTensionCurveMilli[idx];
  }

  public selectStorylets(
    deck: StoryletDeck,
    reteAgenda: readonly ReteAgendaItem[],
    options: {
      maxSelect?: number;
      seed?: number;
      tick?: number;
      allowedDomains?: readonly string[];
    } = {},
  ): SelectedStorylet[] {
    const tick = options.tick ?? this.tick;
    const seed = Math.trunc(options.seed ?? 1337);
    const maxSelect = Math.max(1, Math.min(8, Math.trunc(options.maxSelect ?? 3)));
    const allowedDomainSet = options.allowedDomains ? new Set(options.allowedDomains) : null;
    const targetTension = this.getTargetTensionMilli(tick);

    const eligible = deck.getEligibleStorylets(tick, reteAgenda);
    const scored: Array<SelectedStorylet & { tieNoise: number }> = [];

    for (let i = 0; i < eligible.length; i += 1) {
      const { storylet, matchedEntityNuids } = eligible[i];
      if (allowedDomainSet && !allowedDomainSet.has(storylet.domain)) continue;

      const predictedTension = Math.max(
        0,
        Math.min(FIXED_SCALE, this.currentTensionMilli + storylet.tensionDeltaMilli),
      );
      const distance = Math.abs(predictedTension - targetTension);
      const tensionAlignmentBonus = Math.max(0, 400 - distance);
      const lowerTags = storylet.tags.map((t) => t.toLowerCase());
      const tbdBias = lowerTags.some((t) => t === 'tbd' || t === 'inquiry' || t === 'research')
        ? Math.floor((this.tbdLoadMilli * 300) / FIXED_SCALE)
        : 0;
      const contradictionBias = lowerTags.some((t) => t === 'audit' || t === 'verify' || t === 'conflict')
        ? Math.floor((this.contradictionPressureMilli * 350) / FIXED_SCALE)
        : 0;
      const recencyPenalty = this.recentIds.includes(storylet.id) ? 350 : 0;

      const scoreMilli =
        storylet.baseUrgencyMilli + tensionAlignmentBonus + tbdBias + contradictionBias - recencyPenalty;

      const z = splitMix64Draw(seed + tick * 97, i);
      const tieNoise = Number(z & 0xffffn);

      scored.push({
        storylet,
        matchedEntityNuids,
        scoreMilli,
        targetTensionMilli: targetTension,
        predictedTensionMilli: predictedTension,
        rationale: `urgency=${storylet.baseUrgencyMilli}, align=${tensionAlignmentBonus}, tbd=${tbdBias}, conflict=${contradictionBias}, recency=-${recencyPenalty}`,
        tieNoise,
      });
    }

    scored.sort(
      (a, b) =>
        b.scoreMilli - a.scoreMilli ||
        b.tieNoise - a.tieNoise ||
        (a.storylet.id < b.storylet.id ? -1 : a.storylet.id > b.storylet.id ? 1 : 0),
    );

    const picked: SelectedStorylet[] = [];
    const usedGroups = new Set<string>();
    for (const cand of scored) {
      if (picked.length >= maxSelect) break;
      const grp = cand.storylet.exclusiveGroup;
      if (grp) {
        if (usedGroups.has(grp)) continue;
        usedGroups.add(grp);
      }
      picked.push({
        storylet: cand.storylet,
        matchedEntityNuids: cand.matchedEntityNuids,
        scoreMilli: cand.scoreMilli,
        targetTensionMilli: cand.targetTensionMilli,
        predictedTensionMilli: cand.predictedTensionMilli,
        rationale: cand.rationale,
      });
    }

    return picked;
  }

  public recordTriggered(deck: StoryletDeck, storyletId: string, tick = this.tick): void {
    const def = deck.getStorylet(storyletId);
    if (!def) return;
    deck.recordTriggered(storyletId, tick);
    this.currentTensionMilli = Math.max(
      0,
      Math.min(FIXED_SCALE, this.currentTensionMilli + def.tensionDeltaMilli),
    );
    this.recentIds.push(storyletId);
    while (this.recentIds.length > this.recencyWindow) {
      this.recentIds.shift();
    }
  }
}
