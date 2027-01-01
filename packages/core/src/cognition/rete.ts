// @target: /packages/core/src/cognition/rete.ts [new file] | @lang: typescript | @theory: Production Systems & Incremental Rete/Phreak Matching
// @intent: Provide a lean delta-driven Alpha/Lazy-Beta Rete matcher synchronized incrementally from FactArena dirty slots.

import { FIXED_SCALE, TBD_SENTINEL } from '../kernel/fixedMath';
import type { FieldVisibility } from '../persistence/store';
import { CognitiveSymbolTable, FactArena, FactKind, FactStatus, type ArenaFactView } from './arena';
import { canCrossContainerEnvelopes, type NodeBoundaryTable } from './cognitiveNode';

export type ReteOp =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'truthy'
  | 'falsy'
  | 'is_tbd'
  | 'not_tbd';

export type ReteRuleTarget = 'rule' | 'blackboard_ks' | 'storylet' | 'bdi_trigger';

export interface ReteCondition {
  readonly key: string;
  readonly op: ReteOp;
  readonly value?: string | number | boolean;
  readonly entityBinding?: string;
}

export interface ReteRuleDef {
  readonly id: string;
  readonly salience: number;
  readonly conditions: readonly ReteCondition[];
  readonly target: ReteRuleTarget;
  readonly payloadId: string;
}

export interface ReteAgendaItem {
  readonly ruleId: string;
  readonly target: ReteRuleTarget;
  readonly payloadId: string;
  readonly salience: number;
  readonly specificity: number;
  readonly recency: number;
  readonly entityIds: number[];
  readonly entityNuids: string[];
}

interface AlphaNode {
  readonly signature: string;
  readonly keyId: number;
  readonly op: ReteOp;
  readonly expectedKind: number;
  readonly expectedVal: number;
  readonly matchingEntities: Set<number>;
  readonly ruleIndices: number[];
  lastUpdatedRev: number;
}

interface CompiledCondition {
  readonly alpha: AlphaNode;
  readonly binding: string;
}

interface CompiledRule {
  readonly def: ReteRuleDef;
  readonly conditions: CompiledCondition[];
  readonly uniqueBindings: string[];
}

function evaluateAlphaMatch(
  alpha: AlphaNode,
  fact: ArenaFactView,
  symbols: CognitiveSymbolTable,
): boolean {
  const op = alpha.op;
  if (op === 'is_tbd') {
    return fact.kind === FactKind.TBD;
  }
  if (op === 'not_tbd') {
    return fact.kind !== FactKind.TBD && fact.kind !== FactKind.UNSET;
  }
  if (fact.kind === FactKind.UNSET || fact.kind === FactKind.TBD) {
    return false;
  }

  if (op === 'truthy') {
    if (fact.kind === FactKind.BOOL) return fact.value !== 0;
    if (fact.kind === FactKind.MILLI) return fact.value !== 0;
    if (fact.kind === FactKind.SYMBOL) {
      const s = symbols.getSymbolName(fact.value) ?? '';
      return s.length > 0;
    }
    return false;
  }

  if (op === 'falsy') {
    if (fact.kind === FactKind.BOOL) return fact.value === 0;
    if (fact.kind === FactKind.MILLI) return fact.value === 0;
    if (fact.kind === FactKind.SYMBOL) {
      const s = symbols.getSymbolName(fact.value) ?? '';
      return s.length === 0;
    }
    return false;
  }

  if (op === 'eq' || op === 'neq') {
    let isEqual = false;
    if (alpha.expectedKind === FactKind.BOOL) {
      isEqual = fact.kind === FactKind.BOOL && fact.value === alpha.expectedVal;
    } else if (alpha.expectedKind === FactKind.MILLI) {
      isEqual = fact.kind === FactKind.MILLI && fact.value === alpha.expectedVal;
    } else if (alpha.expectedKind === FactKind.SYMBOL) {
      isEqual = fact.kind === FactKind.SYMBOL && fact.value === alpha.expectedVal;
    }
    return op === 'eq' ? isEqual : !isEqual;
  }

  // Numeric comparisons (gt, gte, lt, lte) require numeric facts and never match TBD
  const actualMilli =
    fact.kind === FactKind.MILLI
      ? fact.value
      : fact.kind === FactKind.BOOL
        ? fact.value * FIXED_SCALE
        : TBD_SENTINEL;
  if (actualMilli === TBD_SENTINEL || alpha.expectedKind !== FactKind.MILLI) {
    return false;
  }

  if (op === 'gt') return actualMilli > alpha.expectedVal;
  if (op === 'gte') return actualMilli >= alpha.expectedVal;
  if (op === 'lt') return actualMilli < alpha.expectedVal;
  if (op === 'lte') return actualMilli <= alpha.expectedVal;
  return false;
}

export class LeanReteEngine {
  private readonly symbols: CognitiveSymbolTable;
  private readonly alphaBySig = new Map<string, AlphaNode>();
  private readonly keyToAlphas = new Map<number, AlphaNode[]>();
  private readonly rules: CompiledRule[] = [];
  private readonly ruleIdToIdx = new Map<string, number>();
  private readonly cachedByRule = new Map<number, ReteAgendaItem[]>();
  private readonly dirtyRules = new Set<number>();
  private readonly pendingBackfillAlphas: AlphaNode[] = [];
  private readonly knownEntities = new Set<number>();

  public constructor(symbols: CognitiveSymbolTable) {
    this.symbols = symbols;
  }

  public get ruleCount(): number {
    return this.rules.length;
  }

  public get alphaCount(): number {
    return this.alphaBySig.size;
  }

  private internAlphaNode(cond: ReteCondition, ruleIdx: number): AlphaNode {
    const keyId = this.symbols.internKey(cond.key);
    let expectedKind: number = FactKind.UNSET;
    let expectedVal = 0;

    if (cond.value !== undefined) {
      if (typeof cond.value === 'boolean') {
        expectedKind = FactKind.BOOL;
        expectedVal = cond.value ? 1 : 0;
      } else if (typeof cond.value === 'number') {
        expectedKind = FactKind.MILLI;
        expectedVal = Math.round(cond.value * FIXED_SCALE);
      } else {
        expectedKind = FactKind.SYMBOL;
        expectedVal = this.symbols.internSymbol(String(cond.value));
      }
    }

    const sig = `${keyId}:${cond.op}:${expectedKind}:${expectedVal}`;
    let alpha = this.alphaBySig.get(sig);
    if (!alpha) {
      alpha = {
        signature: sig,
        keyId,
        op: cond.op,
        expectedKind,
        expectedVal,
        matchingEntities: new Set<number>(),
        ruleIndices: [],
        lastUpdatedRev: 0,
      };
      this.alphaBySig.set(sig, alpha);
      let list = this.keyToAlphas.get(keyId);
      if (!list) {
        list = [];
        this.keyToAlphas.set(keyId, list);
      }
      list.push(alpha);
      if (this.knownEntities.size > 0) {
        this.pendingBackfillAlphas.push(alpha);
      }
    }
    if (!alpha.ruleIndices.includes(ruleIdx)) {
      alpha.ruleIndices.push(ruleIdx);
    }
    return alpha;
  }

  public addRule(def: ReteRuleDef): void {
    if (this.ruleIdToIdx.has(def.id)) {
      return;
    }
    const ruleIdx = this.rules.length;
    this.ruleIdToIdx.set(def.id, ruleIdx);

    const compiledConds: CompiledCondition[] = [];
    const bindingSet = new Set<string>();
    for (const c of def.conditions) {
      const binding = c.entityBinding ?? '?e';
      bindingSet.add(binding);
      compiledConds.push({
        alpha: this.internAlphaNode(c, ruleIdx),
        binding,
      });
    }

    this.rules.push({
      def,
      conditions: compiledConds,
      uniqueBindings: Array.from(bindingSet).sort(),
    });
    this.dirtyRules.add(ruleIdx);
  }

  public syncFromArenaDeltas(arena: FactArena, dirtySlots: Int32Array): void {
    for (let i = 0; i + 1 < dirtySlots.length; i += 2) {
      const eid = dirtySlots[i];
      const kid = dirtySlots[i + 1];
      this.knownEntities.add(eid);

      const alphas = this.keyToAlphas.get(kid);
      if (!alphas || alphas.length === 0) continue;

      const fact = arena.getFact(eid, kid);
      for (let a = 0; a < alphas.length; a += 1) {
        const alpha = alphas[a];
        const matched = evaluateAlphaMatch(alpha, fact, this.symbols);
        if (matched) {
          const wasPresent = alpha.matchingEntities.has(eid);
          alpha.matchingEntities.add(eid);
          if (fact.rev > alpha.lastUpdatedRev) {
            alpha.lastUpdatedRev = fact.rev;
          }
          if (!wasPresent || fact.rev >= alpha.lastUpdatedRev) {
            for (const rIdx of alpha.ruleIndices) this.dirtyRules.add(rIdx);
          }
        } else if (alpha.matchingEntities.delete(eid)) {
          for (const rIdx of alpha.ruleIndices) this.dirtyRules.add(rIdx);
        }
      }
    }
  }

  public fullSyncFromArena(arena: FactArena, entityIds?: readonly number[]): void {
    const targetEntities = entityIds ?? Array.from({ length: arena.symbols.entityCount }, (_, i) => i);
    for (const eid of targetEntities) {
      this.knownEntities.add(eid);
      arena.forEachEntityFact(eid, (kid, kind, val, rev, authority, visibility) => {
        const alphas = this.keyToAlphas.get(kid);
        if (!alphas) return;
        const fact: ArenaFactView = {
          kind,
          value: val,
          rev,
          authority,
          visibility,
          confidenceMilli: 1000,
          status: kind === FactKind.TBD ? FactStatus.TBD : FactStatus.ASSERTED,
          sourceDoc: '',
          spanStart: -1,
          spanEnd: -1,
        };
        for (let a = 0; a < alphas.length; a += 1) {
          const alpha = alphas[a];
          if (evaluateAlphaMatch(alpha, fact, this.symbols)) {
            alpha.matchingEntities.add(eid);
            if (rev > alpha.lastUpdatedRev) alpha.lastUpdatedRev = rev;
          } else {
            alpha.matchingEntities.delete(eid);
          }
        }
      });
    }
    for (let r = 0; r < this.rules.length; r += 1) {
      this.dirtyRules.add(r);
    }
    this.pendingBackfillAlphas.length = 0;
  }

  private flushPendingBackfills(arena: FactArena): void {
    if (this.pendingBackfillAlphas.length === 0) return;
    for (const alpha of this.pendingBackfillAlphas) {
      for (const eid of this.knownEntities) {
        const fact = arena.getFact(eid, alpha.keyId);
        if (evaluateAlphaMatch(alpha, fact, this.symbols)) {
          alpha.matchingEntities.add(eid);
          if (fact.rev > alpha.lastUpdatedRev) alpha.lastUpdatedRev = fact.rev;
        }
      }
      for (const rIdx of alpha.ruleIndices) this.dirtyRules.add(rIdx);
    }
    this.pendingBackfillAlphas.length = 0;
  }

  public evaluateAgenda(
    arena: FactArena,
    options: {
      maxJoinActivations?: number;
      boundaries?: NodeBoundaryTable;
      observerClearance?: FieldVisibility;
      sourceContainerId?: number;
    } = {},
  ): ReteAgendaItem[] {
    this.flushPendingBackfills(arena);
    const maxJoinActivations = Math.max(32, Math.trunc(options.maxJoinActivations ?? 2048));
    let joinWork = 0;

    for (const rIdx of this.dirtyRules) {
      const rule = this.rules[rIdx];
      if (!rule) continue;

      if (rule.conditions.length === 0) {
        this.cachedByRule.set(rIdx, [
          {
            ruleId: rule.def.id,
            target: rule.def.target,
            payloadId: rule.def.payloadId,
            salience: rule.def.salience,
            specificity: 0,
            recency: 0,
            entityIds: [],
            entityNuids: [],
          },
        ]);
        continue;
      }

      // Check empty buckets upfront
      let anyEmpty = false;
      let maxRecency = 0;
      for (const cond of rule.conditions) {
        if (cond.alpha.matchingEntities.size === 0) {
          anyEmpty = true;
          break;
        }
        if (cond.alpha.lastUpdatedRev > maxRecency) {
          maxRecency = cond.alpha.lastUpdatedRev;
        }
      }
      if (anyEmpty) {
        this.cachedByRule.delete(rIdx);
        continue;
      }

      // Group by binding and sort smallest-bucket-first
      const byBinding = new Map<string, AlphaNode[]>();
      for (const cond of rule.conditions) {
        let list = byBinding.get(cond.binding);
        if (!list) {
          list = [];
          byBinding.set(cond.binding, list);
        }
        list.push(cond.alpha);
      }

      const bindingMatches = new Map<string, number[]>();
      let bindingFailed = false;
      for (const [bName, alphas] of byBinding.entries()) {
        alphas.sort((a, b) => a.matchingEntities.size - b.matchingEntities.size);
        const seedBucket = alphas[0].matchingEntities;
        const matched: number[] = [];
        for (const eid of seedBucket) {
          joinWork += 1;
          if (joinWork > maxJoinActivations) break;
          let ok = true;
          for (let i = 1; i < alphas.length; i += 1) {
            if (!alphas[i].matchingEntities.has(eid)) {
              ok = false;
              break;
            }
          }
          if (ok) matched.push(eid);
        }
        matched.sort((a, b) => a - b);
        if (matched.length === 0) {
          bindingFailed = true;
          break;
        }
        bindingMatches.set(bName, matched);
      }

      if (bindingFailed) {
        this.cachedByRule.delete(rIdx);
        continue;
      }

      // Build combinations (for single binding: O(matched); for multi-binding: bounded product)
      const items: ReteAgendaItem[] = [];
      if (rule.uniqueBindings.length === 1) {
        const list = bindingMatches.get(rule.uniqueBindings[0]) ?? [];
        for (const eid of list) {
          const nuid = this.symbols.getEntityName(eid) ?? String(eid);
          items.push({
            ruleId: rule.def.id,
            target: rule.def.target,
            payloadId: rule.def.payloadId,
            salience: rule.def.salience,
            specificity: rule.conditions.length,
            recency: maxRecency,
            entityIds: [eid],
            entityNuids: [nuid],
          });
        }
      } else {
        const orderedBindings = [...rule.uniqueBindings].sort(
          (a, b) => (bindingMatches.get(a)?.length ?? 0) - (bindingMatches.get(b)?.length ?? 0),
        );
        let combos: number[][] = [[]];
        for (const bName of orderedBindings) {
          const list = bindingMatches.get(bName) ?? [];
          const nextCombos: number[][] = [];
          for (const prev of combos) {
            for (const eid of list) {
              joinWork += 1;
              if (joinWork > maxJoinActivations || nextCombos.length >= 256) break;
              nextCombos.push([...prev, eid]);
            }
            if (joinWork > maxJoinActivations || nextCombos.length >= 256) break;
          }
          combos = nextCombos;
        }
        for (const eids of combos) {
          items.push({
            ruleId: rule.def.id,
            target: rule.def.target,
            payloadId: rule.def.payloadId,
            salience: rule.def.salience,
            specificity: rule.conditions.length,
            recency: maxRecency,
            entityIds: eids,
            entityNuids: eids.map((id) => this.symbols.getEntityName(id) ?? String(id)),
          });
        }
      }

      if (items.length > 0) {
        this.cachedByRule.set(rIdx, items);
      } else {
        this.cachedByRule.delete(rIdx);
      }
    }

    this.dirtyRules.clear();

    const agenda: ReteAgendaItem[] = [];
    const boundaries = options.boundaries;
    const observerClearance: FieldVisibility = options.observerClearance ?? 'public';
    const sourceContainerId = options.sourceContainerId;

    const isItemAllowedByEnvelope = (item: ReteAgendaItem): boolean => {
      if (!boundaries) return true;
      const eids = item.entityIds;
      if (eids.length === 0) return true;
      if (observerClearance !== 'author-only') {
        for (let i = 0; i < eids.length; i += 1) {
          const seen = new Set<number>();
          let cur = eids[i];
          while (cur >= 0 && !seen.has(cur)) {
            seen.add(cur);
            const bnd = boundaries.getBoundary(cur);
            if (bnd && (bnd.state === 'sealed' || bnd.state === 'isolated')) {
              return false;
            }
            cur = boundaries.getParentContainer(cur);
          }
        }
      }
      if (sourceContainerId !== undefined) {
        for (let i = 0; i < eids.length; i += 1) {
          if (
            !canCrossContainerEnvelopes(sourceContainerId, eids[i], boundaries, {
              observerClearance,
            }).allowed
          ) {
            return false;
          }
        }
      }
      if (eids.length > 1) {
        const anchor = eids[0];
        for (let i = 1; i < eids.length; i += 1) {
          if (
            !canCrossContainerEnvelopes(anchor, eids[i], boundaries, {
              observerClearance,
            }).allowed
          ) {
            return false;
          }
        }
      }
      return true;
    };

    for (const list of this.cachedByRule.values()) {
      for (const item of list) {
        if (isItemAllowedByEnvelope(item)) {
          agenda.push(item);
        }
      }
    }

    agenda.sort((a, b) => {
      if (b.salience !== a.salience) return b.salience - a.salience;
      if (b.specificity !== a.specificity) return b.specificity - a.specificity;
      if (b.recency !== a.recency) return b.recency - a.recency;
      if (a.ruleId !== b.ruleId) return a.ruleId < b.ruleId ? -1 : 1;
      const a0 = a.entityIds[0] ?? -1;
      const b0 = b.entityIds[0] ?? -1;
      return a0 - b0;
    });

    return agenda;
  }
}
