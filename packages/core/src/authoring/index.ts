// @target: /packages/core/src/authoring/index.ts [new file] | @lang: typescript | @theory: Event Sourcing & Type Theory
// @intent: Implement headless core change log, undo/redo with conflict refusal and NUID retirement, Outline/Discovery authoring modes, proposals, whispers, idempotent storage migration, and interim ecs_state cache rebuild.

import {
  clonePlainValue,
  type AuthoringMode,
  type ChangeCardAfterPatch,
  type ChangeCardDiff,
  type ChangeFieldDiff,
  type ChangeLinkDiff,
  type ChangeLogEntry,
  type CoreBacklogRecord,
  type CoreCardRecord,
  type CoreFieldMeta,
  type CoreEcsEntityCacheEntry,
  type CoreEcsStateCache,
  type CoreLinkRecord,
  type CoreNuidAliasRecord,
  type CorePersonaRecord,
  type CoreProposalRecord,
  type CoreRuntimeSnapshot,
  type CoreStoredComponentRecord,
  type CoreWhisperRecord,
  type CoreWorldState,
  type PersonaAuthoringMode,
} from '../persistence/store';
import { stableJsonStringify } from '../kernel/canonicalJson';
import { compareCodeUnit } from '../kernel/fixedMath';

export interface JournalAppendMinimal {
  seq: number;
  worldId: string;
  tick: number;
  type: string;
  actor: string;
  payload: Record<string, unknown>;
}

export interface JournalPortMinimal {
  append(input: {
    worldId: string;
    tick: number;
    type: string;
    actor: string;
    payload: Record<string, unknown>;
    branch?: string;
    causationId?: string | null;
    idempotencyKey?: string;
    schemaVersion?: number;
  }): JournalAppendMinimal;
  list(worldId: string, sinceSeq?: number): JournalAppendMinimal[];
  count?(worldId: string): number;
}

export function cloneCoreCard(card: CoreCardRecord): CoreCardRecord {
  let clonedFieldMeta: Record<string, CoreFieldMeta> | undefined;
  if (card.fieldMeta) {
    clonedFieldMeta = {};
    for (const [k, v] of Object.entries(card.fieldMeta)) {
      if (!v || typeof v !== 'object') continue;
      clonedFieldMeta[k] = {
        ...v,
        ...(v.linksTo ? { linksTo: [...v.linksTo] } : {}),
      };
    }
  }
  return {
    ...card,
    tags: [...card.tags],
    fields: { ...card.fields },
    fieldMeta: clonedFieldMeta,
    ...(card.components !== undefined
      ? { components: JSON.parse(stableJsonStringify(card.components)) as Record<string, CoreStoredComponentRecord> }
      : {}),
    selfUnawareFields: card.selfUnawareFields ? [...card.selfUnawareFields] : undefined,
    utilities: card.utilities ? { ...card.utilities } : undefined,
    ...(card.boundary !== undefined ? { boundary: { ...card.boundary } } : {}),
  };
}

export function cloneAliasRecord(alias: CoreNuidAliasRecord): CoreNuidAliasRecord {
  return {
    aliasNuid: alias.aliasNuid,
    targetNuid: alias.targetNuid,
    componentId: alias.componentId,
    mark: alias.mark,
    ...(alias.surface ? { surface: alias.surface } : {}),
    ...(alias.scope ? { scope: alias.scope } : {}),
    ...(alias.sourceCardSnapshot ? { sourceCardSnapshot: cloneCoreCard(alias.sourceCardSnapshot) } : {}),
  };
}

export function cloneCoreLink(link: CoreLinkRecord): CoreLinkRecord {
  return { ...link };
}

export function isCreatorActor(actor: string): boolean {
  const norm = String(actor ?? '').trim().toLowerCase();
  return norm === 'creator' || norm.startsWith('creator:') || norm === 'system' || norm.startsWith('system:');
}

export function assertNuidNotRetired(world: CoreWorldState, nuid: string): void {
  if (world.settings.retiredNuids.includes(nuid)) {
    throw new Error(`NUID "${nuid}" is retired and cannot be reused`);
  }
}

export function retireNuidInWorld(world: CoreWorldState, nuid: string): void {
  if (!world.settings.retiredNuids.includes(nuid)) {
    world.settings.retiredNuids.push(nuid);
    world.settings.retiredNuids.sort();
  }
}

export function unretireNuidInWorld(world: CoreWorldState, nuid: string): void {
  const idx = world.settings.retiredNuids.indexOf(nuid);
  if (idx !== -1) {
    world.settings.retiredNuids.splice(idx, 1);
  }
}

export function resolveEffectiveAuthoringMode(
  world: CoreWorldState,
  actor: string,
  explicitMode?: AuthoringMode | 'world',
): { mode: AuthoringMode | 'creator'; cappedByWorld: boolean } {
  if (explicitMode === 'outline' || explicitMode === 'discovery') {
    if (!isCreatorActor(actor) && world.settings.maxPersonaMode === 'outline' && explicitMode === 'discovery') {
      return { mode: 'outline', cappedByWorld: true };
    }
    return { mode: explicitMode, cappedByWorld: false };
  }

  if (isCreatorActor(actor)) {
    return { mode: 'creator', cappedByWorld: false };
  }

  const persona: CorePersonaRecord | undefined = world.personas.get(actor);
  const rawMode: PersonaAuthoringMode = persona ? persona.authoringMode : 'inherit';
  const resolved: AuthoringMode = rawMode === 'inherit' ? world.settings.authoringMode : rawMode;

  if (world.settings.maxPersonaMode === 'outline' && resolved === 'discovery') {
    return { mode: 'outline', cappedByWorld: true };
  }

  return { mode: resolved, cappedByWorld: false };
}

export function computeCardTransitionDiffs(
  before: CoreCardRecord | null | undefined,
  after: CoreCardRecord | null | undefined,
): {
  cardDiff: ChangeCardDiff;
  fieldDiffs: ChangeFieldDiff[];
  touchedKeys: string[];
  allocatedNuids: string[];
} {
  const nuid = (after?.nuid ?? before?.nuid) || '';
  const existedBefore = Boolean(before);
  const existedAfter = Boolean(after);
  const deletedBefore = Boolean(before?.deleted);
  const deletedAfter = Boolean(after?.deleted);

  const afterPatch: ChangeCardAfterPatch = {};
  let hasAfterPatch = false;

  const touchedKeys: string[] = [];
  const fieldDiffs: ChangeFieldDiff[] = [];
  const allocatedNuids: string[] = [];

  if (!existedBefore && existedAfter && !deletedAfter) {
    allocatedNuids.push(nuid);
  }

  if (existedBefore !== existedAfter || deletedBefore !== deletedAfter) {
    touchedKeys.push(`card:existence:${nuid}`);
  }

  const oldFields = before?.fields ?? {};
  const newFields = after?.fields ?? {};
  const allKeys = Array.from(new Set([...Object.keys(oldFields), ...Object.keys(newFields)])).sort();

  for (const key of allKeys) {
    const hasOld = Object.prototype.hasOwnProperty.call(oldFields, key);
    const hasNew = Object.prototype.hasOwnProperty.call(newFields, key);
    if (!hasOld && hasNew) {
      fieldDiffs.push({ nuid, field: key, op: 'add', after: newFields[key] });
      touchedKeys.push(`field:${nuid}:${key}`);
    } else if (hasOld && !hasNew) {
      fieldDiffs.push({ nuid, field: key, op: 'remove', before: oldFields[key] });
      touchedKeys.push(`field:${nuid}:${key}`);
    } else if (stableJsonStringify(oldFields[key]) !== stableJsonStringify(newFields[key])) {
      fieldDiffs.push({
        nuid,
        field: key,
        op: 'update',
        before: oldFields[key],
        after: newFields[key],
      });
      touchedKeys.push(`field:${nuid}:${key}`);
    }
  }

  if (before && after) {
    if (before.title !== after.title) {
      touchedKeys.push(`card:title:${nuid}`);
      afterPatch.title = after.title;
      hasAfterPatch = true;
    }
    if (before.content !== after.content) {
      touchedKeys.push(`card:content:${nuid}`);
      afterPatch.content = after.content;
      hasAfterPatch = true;
    }
    if (stableJsonStringify(before.tags) !== stableJsonStringify(after.tags)) {
      touchedKeys.push(`card:tags:${nuid}`);
      afterPatch.tags = [...after.tags];
      hasAfterPatch = true;
    }
    if (before.type !== after.type || before.sig !== after.sig) {
      touchedKeys.push(`card:type:${nuid}`);
      afterPatch.type = after.type;
      afterPatch.sig = after.sig;
      hasAfterPatch = true;
    }
    if ((before.templateId ?? null) !== (after.templateId ?? null)) {
      touchedKeys.push(`card:template:${nuid}`);
      afterPatch.templateId = after.templateId;
      hasAfterPatch = true;
    }
    if ((before.parentPlaceNuid ?? null) !== (after.parentPlaceNuid ?? null)) {
      touchedKeys.push(`card:parentPlace:${nuid}`);
      afterPatch.parentPlaceNuid = after.parentPlaceNuid ?? null;
      hasAfterPatch = true;
    }
    if ((before.factionId ?? null) !== (after.factionId ?? null)) {
      touchedKeys.push(`card:faction:${nuid}`);
      afterPatch.factionId = after.factionId ?? null;
      hasAfterPatch = true;
    }
    if (stableJsonStringify(before.components ?? null) !== stableJsonStringify(after.components ?? null)) {
      touchedKeys.push(`card:components:${nuid}`);
      afterPatch.components =
        after.components === undefined ? undefined : clonePlainValue(after.components);
      hasAfterPatch = true;
    }
    if (stableJsonStringify(before.boundary ?? null) !== stableJsonStringify(after.boundary ?? null)) {
      touchedKeys.push(`card:boundary:${nuid}`);
      afterPatch.boundary = after.boundary === undefined ? undefined : { ...after.boundary };
      hasAfterPatch = true;
    }
    if (stableJsonStringify(before.fieldMeta ?? null) !== stableJsonStringify(after.fieldMeta ?? null)) {
      touchedKeys.push(`card:fieldMeta:${nuid}`);
      afterPatch.fieldMeta =
        after.fieldMeta === undefined ? undefined : clonePlainValue(after.fieldMeta);
      hasAfterPatch = true;
    }
  }

  // Keep only cardBefore on updates/deletes; keep single cardAfter snapshot only on creates (where cardBefore is null).
  const cardDiff: ChangeCardDiff = {
    nuid,
    existedBefore,
    existedAfter,
    deletedBefore,
    deletedAfter,
    versionBefore: before?.version ?? 0,
    versionAfter: after?.version ?? 0,
    cardBefore: before ? cloneCoreCard(before) : null,
    cardAfter: !before && after ? cloneCoreCard(after) : null,
    ...(before && after && hasAfterPatch ? { afterPatch } : {}),
  };

  return { cardDiff, fieldDiffs, touchedKeys, allocatedNuids };
}

export function extractTouchedEntityNuids(change: ChangeLogEntry): Set<string> {
  const nuids = new Set<string>();
  for (const cd of change.cardDiffs) {
    nuids.add(cd.nuid);
  }
  for (const fd of change.fieldDiffs) {
    nuids.add(fd.nuid);
  }
  for (const ld of change.linkDiffs) {
    if (ld.before) {
      nuids.add(ld.before.sourceNuid);
      nuids.add(ld.before.targetNuid);
    }
    if (ld.after) {
      nuids.add(ld.after.sourceNuid);
      nuids.add(ld.after.targetNuid);
    }
  }
  return nuids;
}

export function extractExistenceNuids(change: ChangeLogEntry): Set<string> {
  const nuids = new Set<string>();
  for (const cd of change.cardDiffs) {
    if (cd.existedBefore !== cd.existedAfter || cd.deletedBefore !== cd.deletedAfter) {
      nuids.add(cd.nuid);
    }
  }
  return nuids;
}

export function changesConflict(earlier: ChangeLogEntry, later: ChangeLogEntry): boolean {
  const earlierKeySet = new Set(earlier.touchedKeys);
  for (const key of later.touchedKeys) {
    if (earlierKeySet.has(key)) return true;
  }

  const earlierExist = extractExistenceNuids(earlier);
  const laterTouched = extractTouchedEntityNuids(later);
  for (const nuid of earlierExist) {
    if (laterTouched.has(nuid)) return true;
  }

  const laterExist = extractExistenceNuids(later);
  const earlierTouched = extractTouchedEntityNuids(earlier);
  for (const nuid of laterExist) {
    if (earlierTouched.has(nuid)) return true;
  }

  return false;
}

function hasAnyActiveLaterChangeForCard(
  world: CoreWorldState,
  nuid: string,
  afterSeq: number,
  excludingChangeIds: Set<string>,
): boolean {
  return world.changes.some(
    (other) =>
      other.seq > afterSeq &&
      other.status === 'active' &&
      !excludingChangeIds.has(other.changeId) &&
      (other.cardDiffs.some((cd) => cd.nuid === nuid) || other.fieldDiffs.some((fd) => fd.nuid === nuid)),
  );
}

export function revertChangeInWorld(
  world: CoreWorldState,
  change: ChangeLogEntry,
  undoChangeId: string,
  excludingChangeIds: Set<string> = new Set([change.changeId]),
): void {
  // Revert links first
  for (const ld of change.linkDiffs) {
    const idx = world.links.findIndex((l) => l.id === ld.linkId);
    if (!ld.before) {
      if (idx !== -1) world.links.splice(idx, 1);
    } else if (idx !== -1) {
      world.links[idx] = cloneCoreLink(ld.before);
    } else {
      world.links.push(cloneCoreLink(ld.before));
    }
  }

  // Revert cards & fields
  for (const cd of change.cardDiffs) {
    if (!cd.existedBefore && cd.existedAfter) {
      // Undo card creation: soft-delete card and retire its NUID (A11)
      const current = world.cards.get(cd.nuid) ?? (cd.cardAfter ? cloneCoreCard(cd.cardAfter) : undefined);
      if (current) {
        world.cards.set(cd.nuid, {
          ...cloneCoreCard(current),
          deleted: true,
        });
      }
      retireNuidInWorld(world, cd.nuid);
      continue;
    }

    if (cd.existedBefore && cd.cardBefore) {
      if (!cd.existedAfter) {
        // Undo permanentDelete -> recreate card with exact before snapshot
        world.cards.set(cd.nuid, cloneCoreCard(cd.cardBefore));
        continue;
      }

      const existing = world.cards.get(cd.nuid);
      if (!existing) {
        world.cards.set(cd.nuid, cloneCoreCard(cd.cardBefore));
        continue;
      }

      const nextCard = cloneCoreCard(existing);
      const changedKeys = new Set(change.touchedKeys);

      if (cd.deletedBefore !== cd.deletedAfter) {
        nextCard.deleted = cd.deletedBefore;
      }
      if (changedKeys.has(`card:title:${cd.nuid}`)) {
        nextCard.title = cd.cardBefore.title;
      }
      if (changedKeys.has(`card:content:${cd.nuid}`)) {
        nextCard.content = cd.cardBefore.content;
      }
      if (changedKeys.has(`card:tags:${cd.nuid}`)) {
        nextCard.tags = [...cd.cardBefore.tags];
      }
      if (changedKeys.has(`card:type:${cd.nuid}`)) {
        nextCard.type = cd.cardBefore.type;
        nextCard.sig = cd.cardBefore.sig;
      }
      if (changedKeys.has(`card:parentPlace:${cd.nuid}`)) {
        nextCard.parentPlaceNuid = cd.cardBefore.parentPlaceNuid ?? null;
      }
      if (changedKeys.has(`card:faction:${cd.nuid}`)) {
        nextCard.factionId = cd.cardBefore.factionId ?? null;
      }
      if (changedKeys.has(`card:components:${cd.nuid}`)) {
        if (cd.cardBefore.components === undefined) {
          delete nextCard.components;
        } else {
          nextCard.components = JSON.parse(
            stableJsonStringify(cd.cardBefore.components),
          ) as Record<string, CoreStoredComponentRecord>;
        }
      }
      if (changedKeys.has(`card:template:${cd.nuid}`)) {
        if (cd.cardBefore.templateId === undefined) {
          delete nextCard.templateId;
        } else {
          nextCard.templateId = cd.cardBefore.templateId;
        }
      }
      if (changedKeys.has(`card:boundary:${cd.nuid}`)) {
        if (cd.cardBefore.boundary === undefined) {
          delete nextCard.boundary;
        } else {
          nextCard.boundary = { ...cd.cardBefore.boundary };
        }
      }
      if (changedKeys.has(`card:fieldMeta:${cd.nuid}`)) {
        if (cd.cardBefore.fieldMeta === undefined) {
          delete nextCard.fieldMeta;
        } else {
          nextCard.fieldMeta = cloneCoreCard(cd.cardBefore).fieldMeta;
        }
      }

      for (const fd of change.fieldDiffs) {
        if (fd.nuid !== cd.nuid) continue;
        if (fd.op === 'add') {
          delete nextCard.fields[fd.field];
        } else {
          nextCard.fields[fd.field] = fd.before;
        }
      }

      if (!hasAnyActiveLaterChangeForCard(world, cd.nuid, change.seq, excludingChangeIds)) {
        const versionDelta = Math.max(0, cd.versionAfter - cd.versionBefore);
        nextCard.version = versionDelta > 0 ? Math.max(1, nextCard.version - versionDelta) : cd.versionBefore;
      } else if (cd.versionAfter > cd.versionBefore) {
        nextCard.version = Math.max(1, nextCard.version - (cd.versionAfter - cd.versionBefore));
      }

      world.cards.set(cd.nuid, nextCard);
    }
  }

  for (const ad of change.aliasDiffs ?? []) {
    if (ad.before) {
      world.nuidAliases.set(ad.aliasNuid, cloneAliasRecord(ad.before));
    } else {
      world.nuidAliases.delete(ad.aliasNuid);
    }
  }

  if (change.runtimeSnapshotBefore) {
    applyRuntimeSnapshotToWorld(world, change.runtimeSnapshotBefore);
  }

  change.status = 'undone';
  change.undoneByChangeId = undoChangeId;
}

export function reapplyChangeInWorld(
  world: CoreWorldState,
  change: ChangeLogEntry,
): void {
  for (const cd of change.cardDiffs) {
    if (!cd.existedBefore && cd.existedAfter && cd.cardAfter) {
      unretireNuidInWorld(world, cd.nuid);
      world.cards.set(cd.nuid, cloneCoreCard(cd.cardAfter));
      continue;
    }

    if (cd.existedAfter && (cd.cardAfter || cd.afterPatch || change.fieldDiffs.some((fd) => fd.nuid === cd.nuid) || cd.deletedBefore !== cd.deletedAfter)) {
      const existing = world.cards.get(cd.nuid);
      if (!existing) {
        if (cd.cardAfter) {
          world.cards.set(cd.nuid, cloneCoreCard(cd.cardAfter));
        }
        continue;
      }

      const afterSrc = cd.afterPatch ?? cd.cardAfter ?? existing;
      const nextCard = cloneCoreCard(existing);
      const changedKeys = new Set(change.touchedKeys);

      if (cd.deletedBefore !== cd.deletedAfter) {
        nextCard.deleted = cd.deletedAfter;
      }
      if (changedKeys.has(`card:title:${cd.nuid}`) && afterSrc.title !== undefined) {
        nextCard.title = afterSrc.title;
      }
      if (changedKeys.has(`card:content:${cd.nuid}`) && afterSrc.content !== undefined) {
        nextCard.content = afterSrc.content;
      }
      if (changedKeys.has(`card:tags:${cd.nuid}`) && afterSrc.tags !== undefined) {
        nextCard.tags = [...afterSrc.tags];
      }
      if (changedKeys.has(`card:type:${cd.nuid}`)) {
        if (afterSrc.type !== undefined) nextCard.type = afterSrc.type;
        if (afterSrc.sig !== undefined) nextCard.sig = afterSrc.sig;
      }
      if (changedKeys.has(`card:parentPlace:${cd.nuid}`)) {
        nextCard.parentPlaceNuid = afterSrc.parentPlaceNuid ?? null;
      }
      if (changedKeys.has(`card:faction:${cd.nuid}`)) {
        nextCard.factionId = afterSrc.factionId ?? null;
      }
      if (changedKeys.has(`card:components:${cd.nuid}`)) {
        if (afterSrc.components === undefined) {
          delete nextCard.components;
        } else {
          nextCard.components = clonePlainValue(afterSrc.components) as Record<string, CoreStoredComponentRecord>;
        }
      }
      if (changedKeys.has(`card:template:${cd.nuid}`)) {
        if (afterSrc.templateId === undefined) {
          delete nextCard.templateId;
        } else {
          nextCard.templateId = afterSrc.templateId;
        }
      }
      if (changedKeys.has(`card:boundary:${cd.nuid}`)) {
        if (afterSrc.boundary === undefined) {
          delete nextCard.boundary;
        } else {
          nextCard.boundary = { ...afterSrc.boundary };
        }
      }
      if (changedKeys.has(`card:fieldMeta:${cd.nuid}`)) {
        if (afterSrc.fieldMeta === undefined) {
          delete nextCard.fieldMeta;
        } else {
          nextCard.fieldMeta = clonePlainValue(afterSrc.fieldMeta);
        }
      }

      for (const fd of change.fieldDiffs) {
        if (fd.nuid !== cd.nuid) continue;
        if (fd.op === 'remove') {
          delete nextCard.fields[fd.field];
        } else {
          nextCard.fields[fd.field] = fd.after;
        }
      }

      const versionDelta = Math.max(0, cd.versionAfter - cd.versionBefore);
      if (versionDelta > 0) {
        nextCard.version = existing.version + versionDelta;
      }
      world.cards.set(cd.nuid, nextCard);
      continue;
    }

    if (!cd.existedAfter) {
      world.cards.delete(cd.nuid);
    }
  }

  for (const ld of change.linkDiffs) {
    const idx = world.links.findIndex((l) => l.id === ld.linkId);
    if (!ld.after) {
      if (idx !== -1) world.links.splice(idx, 1);
    } else if (idx !== -1) {
      world.links[idx] = cloneCoreLink(ld.after);
    } else {
      world.links.push(cloneCoreLink(ld.after));
    }
  }

  for (const ad of change.aliasDiffs ?? []) {
    if (ad.after) {
      world.nuidAliases.set(ad.aliasNuid, cloneAliasRecord(ad.after));
    } else {
      world.nuidAliases.delete(ad.aliasNuid);
    }
  }

  if (change.runtimeSnapshotAfter) {
    applyRuntimeSnapshotToWorld(world, change.runtimeSnapshotAfter);
  }

  change.status = 'active';
  delete change.undoneByChangeId;
}

export interface UndoResult {
  ok: boolean;
  reason?: 'not_found' | 'already_undone' | 'conflict';
  blockingChangeIds?: string[];
  undoneChangeIds: string[];
  undoEventSeq?: number;
}

export function planUndoTargets(
  world: CoreWorldState,
  targetId: string,
  cascade = false,
):
  | { ok: true; targetsNewestFirst: ChangeLogEntry[] }
  | { ok: false; reason: 'not_found' | 'already_undone' | 'conflict'; blockingChangeIds?: string[] } {
  const exactChange = world.changes.find((c) => c.changeId === targetId);
  const initialSet: ChangeLogEntry[] = exactChange
    ? [exactChange]
    : world.changes.filter((c) => c.batchId === targetId);

  if (initialSet.length === 0) {
    return { ok: false, reason: 'not_found' };
  }

  const activeInitial = initialSet.filter((c) => c.status === 'active');
  if (activeInitial.length === 0) {
    return { ok: false, reason: 'already_undone' };
  }

  const undoSet = new Map<string, ChangeLogEntry>();
  for (const c of activeInitial) {
    undoSet.set(c.changeId, c);
  }

  if (!cascade) {
    const blockers = new Set<string>();
    for (const target of activeInitial) {
      for (const later of world.changes) {
        if (later.seq <= target.seq || later.status !== 'active' || undoSet.has(later.changeId)) {
          continue;
        }
        if (changesConflict(target, later)) {
          blockers.add(later.changeId);
        }
      }
    }
    if (blockers.size > 0) {
      const orderedBlockers = Array.from(blockers).sort((a, b) => {
        const sa = world.changes.find((c) => c.changeId === a)?.seq ?? 0;
        const sb = world.changes.find((c) => c.changeId === b)?.seq ?? 0;
        return sa - sb;
      });
      return { ok: false, reason: 'conflict', blockingChangeIds: orderedBlockers };
    }
  } else {
    // Transitive closure of all later conflicting active changes
    let added = true;
    while (added) {
      added = false;
      for (const target of Array.from(undoSet.values())) {
        for (const later of world.changes) {
          if (later.seq <= target.seq || later.status !== 'active' || undoSet.has(later.changeId)) {
            continue;
          }
          if (changesConflict(target, later)) {
            undoSet.set(later.changeId, later);
            added = true;
          }
        }
      }
    }
  }

  const targetsNewestFirst = Array.from(undoSet.values()).sort((a, b) => b.seq - a.seq);
  return { ok: true, targetsNewestFirst };
}

export function planRedoTargets(
  world: CoreWorldState,
  targetId: string,
):
  | { ok: true; targetsOldestFirst: ChangeLogEntry[] }
  | { ok: false; reason: 'not_found' | 'not_undone' | 'conflict'; blockingChangeIds?: string[] } {
  const byUndoneBy = world.changes.filter((c) => c.undoneByChangeId === targetId && c.status === 'undone');
  let initialSet: ChangeLogEntry[] = byUndoneBy;

  if (initialSet.length === 0) {
    const exactChange = world.changes.find((c) => c.changeId === targetId);
    initialSet = exactChange ? [exactChange] : world.changes.filter((c) => c.batchId === targetId);
  }

  if (initialSet.length === 0) {
    return { ok: false, reason: 'not_found' };
  }

  const undoneTargets = initialSet.filter((c) => c.status === 'undone');
  if (undoneTargets.length === 0) {
    return { ok: false, reason: 'not_undone' };
  }

  const redoIdSet = new Set(undoneTargets.map((c) => c.changeId));
  const blockers = new Set<string>();
  for (const target of undoneTargets) {
    // Later active conflicting changes block redoing an older state
    for (const active of world.changes) {
      if (active.seq <= target.seq || active.status !== 'active' || redoIdSet.has(active.changeId)) {
        continue;
      }
      if (changesConflict(target, active)) {
        blockers.add(active.changeId);
      }
    }
    // Earlier undone conflicting changes (whose before/existence this target depended on) also block out-of-order redo
    for (const earlier of world.changes) {
      if (earlier.seq >= target.seq || earlier.status !== 'undone' || redoIdSet.has(earlier.changeId)) {
        continue;
      }
      if (changesConflict(earlier, target)) {
        blockers.add(earlier.changeId);
      }
    }
  }

  if (blockers.size > 0) {
    return { ok: false, reason: 'conflict', blockingChangeIds: Array.from(blockers) };
  }

  const targetsOldestFirst = [...undoneTargets].sort((a, b) => a.seq - b.seq);
  return { ok: true, targetsOldestFirst };
}

/**
 * Computes a canonical active-world snapshot (excluding tombstoned created cards,
 * retired NUIDs, derived caches, and append-only log counters) so undoing changes
 * or batches returns the exact pre-change hash.
 */
export function serializeCanonicalActiveWorldState(state: CoreWorldState): string {
  const activeCards: Record<string, CoreCardRecord> = {};
  for (const nuid of Array.from(state.cards.keys()).sort()) {
    const card = state.cards.get(nuid)!;
    if (card.deleted) continue;
    activeCards[nuid] = cloneCoreCard(card);
  }

  const activeLinks = state.links
    .filter((l) => {
      const src = state.cards.get(l.sourceNuid);
      const tgt = state.cards.get(l.targetNuid);
      return (!src || !src.deleted) && (!tgt || !tgt.deleted);
    })
    .map((l) => cloneCoreLink(l))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const intentsObj: Record<string, string> = {};
  for (const k of Array.from(state.intents.keys()).sort()) {
    intentsObj[k] = state.intents.get(k)!;
  }

  const aliasesObj: Record<string, CoreNuidAliasRecord> = {};
  for (const k of Array.from(state.nuidAliases.keys()).sort()) {
    aliasesObj[k] = cloneAliasRecord(state.nuidAliases.get(k)!);
  }

  return stableJsonStringify({
    worldId: state.worldId,
    settings: {
      authoringMode: state.settings.authoringMode,
      maxPersonaMode: state.settings.maxPersonaMode ?? null,
      shadowEnabled: state.settings.shadowEnabled,
      shadowPurpose: state.settings.shadowPurpose ?? null,
      timeMode: state.settings.timeMode,
      markSet: [...state.settings.markSet],
    },
    cards: activeCards,
    links: activeLinks,
    epistemicEvents: state.epistemicEvents,
    memories: state.memories,
    intents: intentsObj,
    ...(state.nuidAliases.size > 0 ? { nuidAliases: aliasesObj } : {}),
  });
}

export function captureRuntimeSnapshotFromWorld(world: CoreWorldState): CoreRuntimeSnapshot {
  const trackersObj: CoreRuntimeSnapshot['runtimeTrackers'] = {};
  for (const nuid of Array.from(world.runtimeTrackers.keys()).sort()) {
    const rec = world.runtimeTrackers.get(nuid)!;
    const sorted: CoreRuntimeSnapshot['runtimeTrackers'][string] = {};
    for (const k of Object.keys(rec).sort()) {
      sorted[k] = { ...rec[k] };
    }
    trackersObj[nuid] = sorted;
  }
  const scheduled = Array.from(world.scheduledEvents.values())
    .map((ev) => ({ ...ev }))
    .sort((a, b) => (a.dueTick !== b.dueTick ? a.dueTick - b.dueTick : compareCodeUnit(a.id, b.id)));
  const drives = JSON.parse(stableJsonStringify(world.runtimeState.drives)) as Record<string, Record<string, number>>;
  const catchupSummaries = JSON.parse(
    stableJsonStringify(world.runtimeState.catchupSummaries),
  ) as CoreRuntimeSnapshot['catchupSummaries'];
  return {
    tick: world.tick,
    drives,
    catchupSummaries,
    scheduledEvents: scheduled,
    runtimeTrackers: trackersObj,
  };
}

export function applyRuntimeSnapshotToWorld(world: CoreWorldState, snapshot: CoreRuntimeSnapshot): void {
  world.tick = snapshot.tick;
  world.runtimeState.drives = JSON.parse(stableJsonStringify(snapshot.drives)) as Record<
    string,
    Record<string, number>
  >;
  world.runtimeState.catchupSummaries = JSON.parse(
    stableJsonStringify(snapshot.catchupSummaries),
  ) as CoreRuntimeSnapshot['catchupSummaries'];
  world.scheduledEvents.clear();
  for (const ev of snapshot.scheduledEvents) {
    world.scheduledEvents.set(ev.id, { ...ev });
  }
  world.runtimeTrackers.clear();
  for (const [nuid, tr] of Object.entries(snapshot.runtimeTrackers)) {
    world.runtimeTrackers.set(nuid, JSON.parse(stableJsonStringify(tr)));
  }
  world.ecsStateCache = null;
}

export function serializeRuntimeWorldState(world: CoreWorldState): string {
  return stableJsonStringify({
    worldId: world.worldId,
    timeMode: world.settings.timeMode,
    runtime: captureRuntimeSnapshotFromWorld(world),
  });
}

export function rebuildEcsStateCache(
  world: CoreWorldState,
  sourceJournalSeq: number,
  stateHash: string,
): CoreEcsStateCache {
  const entities: Record<string, CoreEcsEntityCacheEntry> = {};
  for (const nuid of Array.from(world.cards.keys()).sort()) {
    const card = world.cards.get(nuid)!;
    entities[nuid] = {
      nuid: card.nuid,
      title: card.title,
      sig: card.sig,
      parentPlaceNuid: card.parentPlaceNuid ?? null,
      deleted: Boolean(card.deleted),
      version: card.version,
    };
  }
  const cache: CoreEcsStateCache = {
    worldId: world.worldId,
    tick: world.tick,
    sourceJournalSeq,
    stateHash,
    entities,
  };
  world.ecsStateCache = cache;
  return cache;
}

export interface BrowserStorageMigrationInput {
  proposals?: Array<{
    id: string;
    targetSig?: string;
    title: string;
    content: string;
    tags?: string[];
    source?: string;
    backendUid?: string;
    structuredFields?: Record<string, unknown>;
    rawInput?: string;
  }>;
  backlog?: Array<{
    id: string;
    title: string;
    rawText: string;
    targetSig?: string;
    tags?: string[];
    source?: string;
  }>;
  whispers?: Array<{
    id: string;
    targetNuid?: string;
    message: string;
    actor?: string;
  }>;
  markSettings?: {
    markSet?: string[];
  };
  confirmClear?: boolean;
}

export interface BrowserStorageMigrationResult {
  importedProposals: number;
  importedBacklog: number;
  importedWhispers: number;
  updatedMarks: boolean;
  canClearBrowserStorage: boolean;
  skippedDuplicates: number;
}

export function cloneProposalRecord(p: CoreProposalRecord): CoreProposalRecord {
  return {
    ...p,
    tags: [...p.tags],
    fields: { ...p.fields },
  };
}

export function cloneBacklogRecord(b: CoreBacklogRecord): CoreBacklogRecord {
  return {
    ...b,
    tags: [...b.tags],
  };
}

export function cloneWhisperRecord(w: CoreWhisperRecord): CoreWhisperRecord {
  return { ...w };
}
