// @target: /packages/core/src/cognition/executionTrace.ts [new file] | @lang: typescript | @theory: Deterministic Observability & Information-Flow Security
// @intent: Provide a pure, read-only, byte-bounded deterministic turn execution trace capturing Heimdall decisions (zero leaked sealed payloads), integer RSP kinetic deltas, Huginn hops, Muninn Working Desk slots, and Ymir/Sleep step choices.

import { compareCodeUnit } from '../kernel/fixedMath';
import {
  buildEpistemicWorldIndex,
  filterCardForObserver,
  isAuthorUnfilteredRole,
  type ObserverRole,
  type ReadObserverContext,
} from '../knowledge/huginn/chokePoint';
import type { ContainmentAxis, CoreCardRecord, CoreLinkRecord, CoreWorldState, EdgeDirection } from '../persistence/store';
import { CognitiveOntologyRegistry } from './cognitiveOntology';
import { MetacognitiveRspEngine } from './metacognitiveRsp';
import { isCardHeimdallBoundaryRestricted } from './taskSchema';
import { attendWorkingDesk, type WorkingDeskVisibility } from './workingDesk';

export interface HeimdallTraceDecision {
  readonly nuid: string;
  readonly decision: 'allow' | 'deny' | 'redact';
  readonly boundaryState: string;
  readonly reason: string;
  readonly sealedPayloadRedacted: boolean;
}

export interface RspKineticTraceDelta {
  readonly tag: string;
  readonly beforePpm: number;
  readonly afterPpm: number;
  readonly deltaPpm: number;
  readonly stressDeltaMilli: number;
}

export interface HuginnHopTraceEntry {
  readonly hop: number;
  readonly fromNuid: string;
  readonly toNuid: string;
  readonly relType: string;
  readonly axis: ContainmentAxis;
  readonly direction: EdgeDirection;
}

export interface MuninnSlotTraceEntry {
  readonly slotIndex: number;
  readonly nuid: string;
  readonly title: string;
  readonly salienceMilli: number;
  readonly shareMilli: number;
  readonly tbdCount: number;
  readonly redacted: boolean;
}

export interface YmirSleepChoiceTraceEntry {
  readonly organ: 'ymir' | 'sleep';
  readonly stepAction: string;
  readonly mood?: string;
  readonly selectedWantId?: string;
  readonly reason: string;
  readonly appliedCount: number;
  readonly stagedCount: number;
}

export interface DeterministicTurnTraceOptions {
  readonly turnIndex?: number;
  readonly observer?: string;
  readonly role?: ObserverRole;
  readonly actingForCreator?: boolean;
  readonly focalNuid?: string;
  readonly queryTerms?: readonly string[];
  readonly maxDepth?: number;
  readonly maxBytes?: number;
  readonly maxHeimdallEntries?: number;
  readonly maxRspDeltas?: number;
  readonly maxHuginnHops?: number;
  readonly maxMuninnSlots?: number;
  readonly maxYmirSleepChoices?: number;
  readonly rspStimuliPpm?: Readonly<Record<string, number>>;
  readonly ymirSnapshot?: {
    readonly mood?: string;
    readonly selectedWantId?: string;
    readonly stepAction?: string;
    readonly reason?: string;
    readonly appliedCount?: number;
    readonly stagedCount?: number;
  };
  readonly sleepChoices?: readonly YmirSleepChoiceTraceEntry[];
}

export interface DeterministicTurnTrace {
  readonly schemaVersion: 1;
  readonly turnIndex: number;
  readonly observer: string;
  readonly role: ObserverRole;
  readonly focalNuid: string | null;
  readonly maxBytes: number;
  readonly truncated: boolean;
  readonly heimdallDecisions: HeimdallTraceDecision[];
  readonly rspDeltas: RspKineticTraceDelta[];
  readonly huginnHops: HuginnHopTraceEntry[];
  readonly muninnSlots: MuninnSlotTraceEntry[];
  readonly ymirSleepChoices: YmirSleepChoiceTraceEntry[];
  readonly byteLength: number;
  readonly traceHash: string;
}

function clampInt(val: number, lo: number, hi: number): number {
  if (!Number.isFinite(val)) return lo;
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function countCardTbdSignals(card: CoreCardRecord): number {
  let count = 0;
  if (typeof card.content === 'string' && card.content.includes('[TBD')) {
    count += 1;
  }
  const fields = card.fields ?? {};
  for (const key of Object.keys(fields)) {
    const val = fields[key];
    if (typeof val === 'string' && val.includes('[TBD')) count += 1;
    else if (val && typeof val === 'object' && !Array.isArray(val) && (val as { kind?: unknown }).kind === 'tbd') {
      count += 1;
    }
  }
  return count;
}

function redactedNuidLabel(nuid: string): string {
  return `sealed:${fnv1a64Hex(nuid).slice(0, 12)}`;
}

/**
 * Pure read-only deterministic turn tracer capturing Heimdall gate decisions,
 * integer RSP kinetic deltas, Huginn hops, Muninn Working Desk slots, and
 * Ymir/Sleep step choices under a strict byte cap with zero leaked sealed payloads.
 */
export function captureDeterministicTurnTrace(
  world: CoreWorldState,
  options: DeterministicTurnTraceOptions = {},
): DeterministicTurnTrace {
  const turnIndex = Math.max(0, Math.trunc(options.turnIndex ?? world.tick ?? 0));
  const observer = String(options.observer ?? 'external:trace').trim() || 'external:trace';
  const role: ObserverRole = options.role ?? 'external';
  const maxBytes = clampInt(options.maxBytes ?? 16_384, 512, 65_536);
  const maxDepth = clampInt(options.maxDepth ?? 2, 1, 6);
  const maxHeimdallEntries = clampInt(options.maxHeimdallEntries ?? 48, 0, 256);
  const maxRspDeltas = clampInt(options.maxRspDeltas ?? 12, 0, 64);
  const maxHuginnHops = clampInt(options.maxHuginnHops ?? 32, 0, 256);
  const maxMuninnSlots = clampInt(options.maxMuninnSlots ?? 8, 0, 64);
  const maxYmirSleepChoices = clampInt(options.maxYmirSleepChoices ?? 8, 0, 32);

  const obsCtx: ReadObserverContext = {
    observer,
    role,
    ...(options.actingForCreator !== undefined ? { actingForCreator: options.actingForCreator } : {}),
  };
  const isPrivileged = isAuthorUnfilteredRole(obsCtx);
  const epIdx = !isPrivileged ? buildEpistemicWorldIndex(world) : undefined;

  const sortedNuids = Array.from(world.cards.keys()).sort(compareCodeUnit);
  const heimdallDecisions: HeimdallTraceDecision[] = [];
  const visibleCards = new Map<string, CoreCardRecord>();
  let totalVisibleTbds = 0;
  let sealedCount = 0;

  for (const nuid of sortedNuids) {
    const raw = world.cards.get(nuid);
    if (!raw || raw.deleted) continue;
    const bState = raw.boundary?.state ?? 'open';
    const isSealedOrIsolated = bState === 'sealed' || bState === 'isolated';
    if (isSealedOrIsolated) sealedCount += 1;

    if (isPrivileged) {
      visibleCards.set(nuid, raw);
      totalVisibleTbds += countCardTbdSignals(raw);
      if (heimdallDecisions.length < maxHeimdallEntries) {
        heimdallDecisions.push({
          nuid,
          decision: isSealedOrIsolated ? 'redact' : 'allow',
          boundaryState: bState,
          reason: isSealedOrIsolated ? 'privileged_metadata_only' : 'authorized_role',
          sealedPayloadRedacted: isSealedOrIsolated,
        });
      }
      continue;
    }

    const filtered = filterCardForObserver(world, raw, obsCtx, epIdx);
    if (!filtered) {
      const isRestricted = isSealedOrIsolated || isCardHeimdallBoundaryRestricted(world, raw);
      if (heimdallDecisions.length < maxHeimdallEntries) {
        heimdallDecisions.push({
          nuid: isRestricted ? redactedNuidLabel(nuid) : nuid,
          decision: 'deny',
          boundaryState: bState,
          reason: isRestricted ? 'sealed_boundary_denied' : 'clearance_denied',
          sealedPayloadRedacted: true,
        });
      }
      continue;
    }

    const hadFieldReduction =
      Object.keys(filtered.fields ?? {}).length < Object.keys(raw.fields ?? {}).length;
    const decision: HeimdallTraceDecision['decision'] =
      isSealedOrIsolated || hadFieldReduction ? 'redact' : 'allow';
    visibleCards.set(nuid, filtered);
    totalVisibleTbds += countCardTbdSignals(filtered);
    if (heimdallDecisions.length < maxHeimdallEntries) {
      heimdallDecisions.push({
        nuid,
        decision,
        boundaryState: bState,
        reason: isSealedOrIsolated
          ? 'sealed_lid_only'
          : hadFieldReduction
            ? 'fields_redacted_by_clearance'
            : 'public_or_known',
        sealedPayloadRedacted: isSealedOrIsolated || hadFieldReduction,
      });
    }
  }

  const visibleNuids = Array.from(visibleCards.keys()).sort(compareCodeUnit);
  const requestedFocal = options.focalNuid && visibleCards.has(options.focalNuid)
    ? options.focalNuid
    : (visibleNuids[0] ?? null);

  // Huginn deterministic BFS hops over strictly authorized edges
  const huginnHops: HuginnHopTraceEntry[] = [];
  if (requestedFocal && maxHuginnHops > 0) {
    const outAdj = new Map<string, CoreLinkRecord[]>();
    const incAdj = new Map<string, CoreLinkRecord[]>();
    for (const link of world.links) {
      if (!isPrivileged && link.isSecret) continue;
      if (!visibleCards.has(link.sourceNuid) || !visibleCards.has(link.targetNuid)) continue;
      const oList = outAdj.get(link.sourceNuid) ?? [];
      oList.push(link);
      outAdj.set(link.sourceNuid, oList);
      const iList = incAdj.get(link.targetNuid) ?? [];
      iList.push(link);
      incAdj.set(link.targetNuid, iList);
    }
    const sortLinks = (list: CoreLinkRecord[]) =>
      list.sort(
        (a, b) =>
          compareCodeUnit(a.sourceNuid, b.sourceNuid) ||
          compareCodeUnit(a.targetNuid, b.targetNuid) ||
          compareCodeUnit(a.relationshipType, b.relationshipType),
      );
    for (const list of outAdj.values()) sortLinks(list);
    for (const list of incAdj.values()) sortLinks(list);

    const visited = new Set<string>([requestedFocal]);
    const queue: Array<{ nuid: string; hop: number }> = [{ nuid: requestedFocal, hop: 0 }];
    let head = 0;
    while (head < queue.length && huginnHops.length < maxHuginnHops) {
      const cur = queue[head];
      head += 1;
      if (cur.hop >= maxDepth) continue;
      for (const link of outAdj.get(cur.nuid) ?? []) {
        if (huginnHops.length >= maxHuginnHops) break;
        const nextNuid = link.targetNuid;
        huginnHops.push({
          hop: cur.hop + 1,
          fromNuid: cur.nuid,
          toNuid: nextNuid,
          relType: link.relationshipType,
          axis: link.axis ?? 'associative',
          direction: link.direction ?? 'forward',
        });
        if (!visited.has(nextNuid)) {
          visited.add(nextNuid);
          queue.push({ nuid: nextNuid, hop: cur.hop + 1 });
        }
      }
      for (const link of incAdj.get(cur.nuid) ?? []) {
        if (huginnHops.length >= maxHuginnHops) break;
        const nextNuid = link.sourceNuid;
        if (visited.has(nextNuid)) continue;
        visited.add(nextNuid);
        huginnHops.push({
          hop: cur.hop + 1,
          fromNuid: cur.nuid,
          toNuid: nextNuid,
          relType: link.relationshipType,
          axis: link.axis ?? 'associative',
          direction: link.direction ?? 'reverse',
        });
        queue.push({ nuid: nextNuid, hop: cur.hop + 1 });
      }
    }
  }

  // Integer RSP kinetic deltas on a fresh isolated engine (zero mutation of world)
  const reg = new CognitiveOntologyRegistry();
  const rsp = new MetacognitiveRspEngine(reg);
  const stimuli: Record<string, number> = Object.create(null);
  if (options.rspStimuliPpm) {
    for (const k of Object.keys(options.rspStimuliPpm).sort(compareCodeUnit)) {
      stimuli[k] = Math.max(0, Math.trunc(options.rspStimuliPpm[k]));
    }
  } else {
    stimuli['#Confidence'] = Math.min(400_000, visibleNuids.length * 40_000 + 80_000);
    stimuli['#Curiosity'] = Math.min(400_000, totalVisibleTbds * 80_000 + 60_000);
    stimuli['#Skepticism'] = Math.min(350_000, (sealedCount > 0 && !isPrivileged ? 150_000 : 50_000));
    stimuli['#Urgency'] = Math.min(300_000, huginnHops.length * 20_000 + 40_000);
  }
  const stimuliTags = Object.keys(stimuli).sort(compareCodeUnit);
  const beforePpmByTag: Record<string, number> = Object.create(null);
  for (const tag of stimuliTags) {
    rsp.stimulate(tag, stimuli[tag]);
    beforePpmByTag[tag] = rsp.getActivePpm(tag);
  }
  const stressBefore = rsp.computeModulation().equilibriumStressMilli;
  rsp.step(1);
  const stressAfter = rsp.computeModulation().equilibriumStressMilli;
  const stressDeltaMilli = stressAfter - stressBefore;

  const rspDeltas: RspKineticTraceDelta[] = [];
  for (const tag of stimuliTags) {
    if (rspDeltas.length >= maxRspDeltas) break;
    const beforePpm = beforePpmByTag[tag];
    const afterPpm = rsp.getActivePpm(tag);
    rspDeltas.push({
      tag,
      beforePpm,
      afterPpm,
      deltaPpm: afterPpm - beforePpm,
      stressDeltaMilli,
    });
  }

  // Muninn Working Desk packet slots over strictly authorized cards
  const queryTerms = (options.queryTerms ?? []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  const deskRecords = visibleNuids.slice(0, 64).map((nuid, idx) => {
    const card = visibleCards.get(nuid)!;
    const bState = card.boundary?.state ?? 'open';
    const isSealed = bState === 'sealed' || bState === 'isolated';
    const tbdCount = countCardTbdSignals(card);
    const titleSafe = isSealed && !isPrivileged ? '[REDACTED_SEALED]' : card.title;
    const hay = `${titleSafe}`.toLowerCase();
    const matchHits = queryTerms.filter((q) => hay.includes(q)).length;
    const vis: WorkingDeskVisibility = isSealed ? 'public' : (card.boundary?.clearance ?? 'public');
    return {
      id: nuid,
      concept: titleSafe,
      features: [
        nuid === requestedFocal ? 1000 : 400,
        Math.min(1000, matchHits * 400 + 100),
        tbdCount > 0 ? '[TBD]' : 150,
        Math.max(50, 500 - idx * 5),
      ],
      visibility: vis,
      isSecret: false,
    };
  });

  const muninnSlots: MuninnSlotTraceEntry[] = [];
  if (deskRecords.length > 0 && maxMuninnSlots > 0) {
    const attended = attendWorkingDesk({
      records: deskRecords,
      query: [1000, 800, 500, 300],
      observer: { id: observer, role: isPrivileged ? 'creator' : role },
      defaultTop: maxMuninnSlots,
      temperature: 1000,
      activationEnergy: 50,
    });
    for (let i = 0; i < attended.desk.length && muninnSlots.length < maxMuninnSlots; i += 1) {
      const slot = attended.desk[i];
      const card = visibleCards.get(slot.id);
      const bState = card?.boundary?.state ?? 'open';
      const isSealed = bState === 'sealed' || bState === 'isolated';
      muninnSlots.push({
        slotIndex: i,
        nuid: slot.id,
        title: isSealed && !isPrivileged ? '[REDACTED_SEALED]' : slot.concept,
        salienceMilli: slot.milli,
        shareMilli: slot.shareMilli,
        tbdCount: card ? countCardTbdSignals(card) : 0,
        redacted: isSealed,
      });
    }
  }

  // Ymir / Sleep step choices (pure read-only snapshot or deterministic derivation)
  const ymirSleepChoices: YmirSleepChoiceTraceEntry[] = [];
  if (options.ymirSnapshot && ymirSleepChoices.length < maxYmirSleepChoices) {
    ymirSleepChoices.push({
      organ: 'ymir',
      stepAction: options.ymirSnapshot.stepAction ?? 'observe',
      ...(options.ymirSnapshot.mood ? { mood: options.ymirSnapshot.mood } : {}),
      ...(options.ymirSnapshot.selectedWantId ? { selectedWantId: options.ymirSnapshot.selectedWantId } : {}),
      reason: options.ymirSnapshot.reason ?? 'snapshot_read_only',
      appliedCount: Math.max(0, Math.trunc(options.ymirSnapshot.appliedCount ?? 0)),
      stagedCount: Math.max(0, Math.trunc(options.ymirSnapshot.stagedCount ?? 0)),
    });
  }
  if (options.sleepChoices && options.sleepChoices.length > 0) {
    for (const entry of options.sleepChoices) {
      if (ymirSleepChoices.length >= maxYmirSleepChoices) break;
      ymirSleepChoices.push({
        organ: entry.organ,
        stepAction: entry.stepAction,
        ...(entry.mood ? { mood: entry.mood } : {}),
        ...(entry.selectedWantId ? { selectedWantId: entry.selectedWantId } : {}),
        reason: entry.reason,
        appliedCount: Math.max(0, Math.trunc(entry.appliedCount)),
        stagedCount: Math.max(0, Math.trunc(entry.stagedCount)),
      });
    }
  } else if (ymirSleepChoices.length < maxYmirSleepChoices) {
    if (!options.ymirSnapshot) {
      ymirSleepChoices.push({
        organ: 'ymir',
        stepAction: totalVisibleTbds > 0 ? 'stage_gap_inquiry' : 'idle_monitor',
        mood: totalVisibleTbds > 0 ? 'curious' : 'calm',
        selectedWantId: totalVisibleTbds > 0 ? 'want_calibration' : 'want_coherence',
        reason: totalVisibleTbds > 0 ? `visible_tbds=${totalVisibleTbds}` : 'no_visible_gaps',
        appliedCount: 0,
        stagedCount: totalVisibleTbds,
      });
    }
    if (ymirSleepChoices.length < maxYmirSleepChoices) {
      ymirSleepChoices.push({
        organ: 'sleep',
        stepAction: visibleNuids.length > 1 ? 'verify_links_dry_run' : 'idle_noop',
        reason: `visible_cards=${visibleNuids.length}`,
        appliedCount: 0,
        stagedCount: 0,
      });
    }
  }

  let truncated = false;
  const buildCandidate = (tHash: string, byteLen: number): DeterministicTurnTrace => ({
    schemaVersion: 1,
    turnIndex,
    observer,
    role,
    focalNuid: requestedFocal,
    maxBytes,
    truncated,
    heimdallDecisions,
    rspDeltas,
    huginnHops,
    muninnSlots,
    ymirSleepChoices,
    byteLength: byteLen,
    traceHash: tHash,
  });

  const measureWithHash = (): DeterministicTurnTrace => {
    const preBody = JSON.stringify(buildCandidate('0000000000000000', 0));
    const tHash = fnv1a64Hex(preBody);
    const provisional = buildCandidate(tHash, 0);
    let byteLen = utf8ByteLength(JSON.stringify(provisional));
    const finalObj = buildCandidate(tHash, byteLen);
    byteLen = utf8ByteLength(JSON.stringify(finalObj));
    return buildCandidate(tHash, byteLen);
  };

  let trace = measureWithHash();
  while (trace.byteLength > maxBytes) {
    truncated = true;
    if (huginnHops.length > 0) {
      huginnHops.pop();
    } else if (heimdallDecisions.length > 0) {
      heimdallDecisions.pop();
    } else if (muninnSlots.length > 0) {
      muninnSlots.pop();
    } else if (rspDeltas.length > 0) {
      rspDeltas.pop();
    } else if (ymirSleepChoices.length > 0) {
      ymirSleepChoices.pop();
    } else {
      break;
    }
    trace = measureWithHash();
  }

  return trace;
}
