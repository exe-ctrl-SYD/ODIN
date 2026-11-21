// @target: /packages/core/src/cognition/blackboard.ts [new file] | @lang: typescript | @theory: Blackboard Architectures & Epistemic Logic
// @intent: Provide Odin's Huginn-gated Epistemic Blackboard, zero-copy symbolic $rN registers, and symbolic-first Knowledge Source arbiter.

import {
  classifyFieldVisibility,
  evaluateEpistemicAccess,
  isAuthorUnfilteredRole,
  isShadowField,
  type ReadObserverContext,
} from '../knowledge/huginn/chokePoint';
import type { CoreWorldState, FieldVisibility } from '../persistence/store';
import type { ReteAgendaItem } from './rete';

export type BlackboardPanel = 'hypotheses' | 'registers' | 'conflicts' | 'plans' | 'telemetry';

export interface BlackboardEntry {
  readonly id: string;
  readonly panel: BlackboardPanel;
  readonly key: string;
  readonly value: unknown;
  readonly subjectNuid?: string;
  readonly visibility?: FieldVisibility;
  readonly authorityLayer: 'authored' | 'derived' | 'perceived' | 'believed' | 'proposed';
  readonly confidenceMilli: number;
  readonly producer: string;
  readonly provenance: readonly string[];
  readonly tick: number;
}

export interface SymbolicRegister {
  readonly name: string;
  readonly nodes: string[];
  readonly producer: string;
  readonly provenance: string;
  readonly tick: number;
}

export interface KnowledgeSourceContext {
  readonly board: EpistemicBlackboard;
  readonly tick: number;
  readonly step: number;
  readonly reteAgenda: readonly ReteAgendaItem[];
  readonly executionCounts: ReadonlyMap<string, number>;
}

export interface KnowledgeSourceOutcome {
  readonly posted?: number;
  readonly resolved?: boolean;
  readonly notes?: string;
}

export interface KnowledgeSourceDef {
  readonly id: string;
  readonly priority: number;
  readonly cost: number;
  readonly isLmFallback?: boolean;
  canActivate(ctx: KnowledgeSourceContext): boolean;
  execute(ctx: KnowledgeSourceContext): KnowledgeSourceOutcome;
}

export interface BlackboardCycleResult {
  stepsExecuted: number;
  executedKsIds: string[];
  lmFallbackInvoked: boolean;
  resolved: boolean;
  trace: Array<{ step: number; ksId: string; isLmFallback: boolean; posted: number; resolved: boolean; notes?: string }>;
}

export function registerUnion(a: readonly string[], b: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of a) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  for (const id of b) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function registerIntersect(a: readonly string[], b: readonly string[]): string[] {
  const setB = new Set(b);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of a) {
    if (setB.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function registerDifference(a: readonly string[], b: readonly string[]): string[] {
  const setB = new Set(b);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of a) {
    if (!setB.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function normalizeRegisterName(raw: string): string {
  const clean = raw.trim();
  return clean.startsWith('$') ? clean : `$${clean}`;
}

export function resolveRegisterExpression(board: EpistemicBlackboard, expr: string): string[] {
  const clean = expr.trim();
  if (!clean) return [];

  const fnMatch = /^(intersect|union|diff|difference)\s*\(([\s\S]+)\)$/i.exec(clean);
  if (fnMatch) {
    const op = fnMatch[1].toLowerCase();
    const inner = fnMatch[2];
    // Split on top-level comma
    let depth = 0;
    let splitIdx = -1;
    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      else if (ch === ',' && depth === 0) {
        splitIdx = i;
        break;
      }
    }
    if (splitIdx > 0) {
      const left = resolveRegisterExpression(board, inner.slice(0, splitIdx));
      const right = resolveRegisterExpression(board, inner.slice(splitIdx + 1));
      if (op === 'intersect') return registerIntersect(left, right);
      if (op === 'union') return registerUnion(left, right);
      return registerDifference(left, right);
    }
  }

  const reg = board.getRegister(clean);
  return reg ? [...reg.nodes] : [];
}

function findCardForSubject(world: CoreWorldState, subjectNuid: string) {
  const direct = world.cards.get(subjectNuid);
  if (direct && !direct.deleted) return direct;
  const target = subjectNuid.trim().toLowerCase();
  for (const card of world.cards.values()) {
    if (card.deleted) continue;
    if (card.nuid.toLowerCase() === target || String(card.id).toLowerCase() === target) {
      return card;
    }
  }
  return undefined;
}

function visRank(level: FieldVisibility | 'none' | 'self' | 'author'): number {
  switch (level) {
    case 'none':
      return 0;
    case 'public':
      return 1;
    case 'known-to-related':
      return 2;
    case 'hidden':
      return 3;
    case 'self':
      return 4;
    case 'author':
    case 'author-only':
      return 5;
  }
}

export class EpistemicBlackboard {
  private readonly entries = new Map<string, BlackboardEntry>();
  private readonly registers = new Map<string, SymbolicRegister>();

  public post(entry: BlackboardEntry): void {
    this.entries.set(entry.id, {
      ...entry,
      provenance: [...entry.provenance],
    });
  }

  public retract(id: string): boolean {
    return this.entries.delete(id);
  }

  public getEntry(id: string): BlackboardEntry | undefined {
    return this.entries.get(id);
  }

  public getPanel(panel: BlackboardPanel): BlackboardEntry[] {
    const out: BlackboardEntry[] = [];
    for (const e of this.entries.values()) {
      if (e.panel === panel) out.push(e);
    }
    out.sort((a, b) => b.confidenceMilli - a.confidenceMilli || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out;
  }

  public getAllEntries(): BlackboardEntry[] {
    const out = Array.from(this.entries.values());
    out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out;
  }

  public bindRegister(
    name: string,
    nodes: readonly string[],
    meta: { producer: string; provenance: string; tick?: number },
  ): SymbolicRegister {
    const normName = normalizeRegisterName(name);
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const n of nodes) {
      if (!seen.has(n)) {
        seen.add(n);
        unique.push(n);
      }
    }
    const reg: SymbolicRegister = {
      name: normName,
      nodes: unique,
      producer: meta.producer,
      provenance: meta.provenance,
      tick: meta.tick ?? 0,
    };
    this.registers.set(normName, reg);
    this.post({
      id: `reg:${normName}`,
      panel: 'registers',
      key: normName,
      value: { count: unique.length, sample: unique.slice(0, 8) },
      visibility: 'public',
      authorityLayer: 'derived',
      confidenceMilli: 1000,
      producer: meta.producer,
      provenance: [meta.provenance],
      tick: meta.tick ?? 0,
    });
    return reg;
  }

  public getRegister(name: string): SymbolicRegister | undefined {
    return this.registers.get(normalizeRegisterName(name));
  }

  public get size(): number {
    return this.entries.size;
  }

  public clear(): void {
    this.entries.clear();
    this.registers.clear();
  }

  /**
   * Filters blackboard entries through Odin's Huginn fail-closed epistemic gate.
   */
  public readForObserver(world: CoreWorldState, ctx: ReadObserverContext): BlackboardEntry[] {
    const author = isAuthorUnfilteredRole(ctx);
    const shadowAllowed = world.settings.shadowEnabled;
    const out: BlackboardEntry[] = [];

    for (const entry of this.entries.values()) {
      if (!shadowAllowed && (entry.key && isShadowField(entry.key))) {
        continue;
      }

      if (author) {
        out.push(entry);
        continue;
      }

      const explicitVis = entry.visibility;
      if (explicitVis === 'author-only') {
        continue;
      }

      if (entry.subjectNuid) {
        const card = findCardForSubject(world, entry.subjectNuid);
        if (!card) continue;
        if (!shadowAllowed && isShadowField(entry.key, card)) continue;

        const access = evaluateEpistemicAccess(world, card, ctx);
        if (!access.allowed) continue;

        const fieldVis = explicitVis ?? classifyFieldVisibility(entry.key, card);
        if (fieldVis === 'author-only') continue;
        if (access.level === 'self') {
          const selfUnaware = (card.selfUnawareFields ?? []).some(
            (f) => f.toLowerCase() === entry.key.toLowerCase(),
          );
          if (card.fieldMeta?.[entry.key]?.self === 'unaware' || selfUnaware) {
            continue;
          }
          out.push(entry);
          continue;
        }
        if (access.revealedFields.has(entry.key) || access.revealedFields.has('*')) {
          out.push(entry);
          continue;
        }
        if (visRank(access.level) >= visRank(fieldVis)) {
          out.push(entry);
        }
      } else {
        if (explicitVis === 'hidden') continue;
        out.push(entry);
      }
    }

    out.sort((a, b) => b.confidenceMilli - a.confidenceMilli || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out;
  }
}

export function runBlackboardCycle(
  board: EpistemicBlackboard,
  options: {
    knowledgeSources: readonly KnowledgeSourceDef[];
    reteAgenda?: readonly ReteAgendaItem[];
    tick?: number;
    maxSteps?: number;
    maxExecutionsPerKs?: number;
  },
): BlackboardCycleResult {
  const tick = options.tick ?? 0;
  const maxSteps = Math.max(1, Math.min(128, Math.trunc(options.maxSteps ?? 32)));
  const maxExecPerKs = Math.max(1, Math.trunc(options.maxExecutionsPerKs ?? 4));
  const reteAgenda = options.reteAgenda ?? [];

  const symbolicKss = options.knowledgeSources
    .filter((k) => !k.isLmFallback)
    .sort((a, b) => b.priority - a.priority || a.cost - b.cost || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const lmKss = options.knowledgeSources
    .filter((k) => Boolean(k.isLmFallback))
    .sort((a, b) => b.priority - a.priority || a.cost - b.cost || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const execCounts = new Map<string, number>();
  const executedKsIds: string[] = [];
  const trace: BlackboardCycleResult['trace'] = [];
  let lmFallbackInvoked = false;
  let resolved = false;
  let stepsExecuted = 0;

  for (let step = 1; step <= maxSteps; step += 1) {
    const ctx: KnowledgeSourceContext = {
      board,
      tick,
      step,
      reteAgenda,
      executionCounts: execCounts,
    };

    const nextSymbolic = symbolicKss.find(
      (ks) => (execCounts.get(ks.id) ?? 0) < maxExecPerKs && ks.canActivate(ctx),
    );

    if (nextSymbolic) {
      const outcome = nextSymbolic.execute(ctx);
      execCounts.set(nextSymbolic.id, (execCounts.get(nextSymbolic.id) ?? 0) + 1);
      executedKsIds.push(nextSymbolic.id);
      stepsExecuted = step;
      const isRes = Boolean(outcome.resolved);
      trace.push({
        step,
        ksId: nextSymbolic.id,
        isLmFallback: false,
        posted: outcome.posted ?? 0,
        resolved: isRes,
        ...(outcome.notes ? { notes: outcome.notes } : {}),
      });
      if (isRes) {
        resolved = true;
        break;
      }
      continue;
    }

    const nextLm = lmKss.find(
      (ks) => (execCounts.get(ks.id) ?? 0) < maxExecPerKs && ks.canActivate(ctx),
    );
    if (nextLm) {
      lmFallbackInvoked = true;
      const outcome = nextLm.execute(ctx);
      execCounts.set(nextLm.id, (execCounts.get(nextLm.id) ?? 0) + 1);
      executedKsIds.push(nextLm.id);
      stepsExecuted = step;
      const isRes = Boolean(outcome.resolved);
      trace.push({
        step,
        ksId: nextLm.id,
        isLmFallback: true,
        posted: outcome.posted ?? 0,
        resolved: isRes,
        ...(outcome.notes ? { notes: outcome.notes } : {}),
      });
      if (isRes) {
        resolved = true;
        break;
      }
      continue;
    }

    break;
  }

  return {
    stepsExecuted,
    executedKsIds,
    lmFallbackInvoked,
    resolved,
    trace,
  };
}
