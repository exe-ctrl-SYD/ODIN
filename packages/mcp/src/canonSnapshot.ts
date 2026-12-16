// @target: /packages/mcp/src/canonSnapshot.ts | @lang: typescript | @theory: Canon Integrity
// @intent: Capture and restore the vault pieces an undo mutates, so a failed after-check leaves canon as it was.

import type {
  CoreCardRecord,
  CoreLinkRecord,
  CoreNuidAliasRecord,
  CoreWorldState,
  JournalStorePort,
  LoreEngineInstance,
} from '@workspace/core';

export interface CanonSnapshot {
  tick: number;
  journalJson: string | null;
  cards: Array<[string, CoreCardRecord]>;
  links: CoreLinkRecord[];
  changes: CoreWorldState['changes'];
  retiredNuids: string[];
  aliases: Array<[string, CoreNuidAliasRecord]>;
  runtimeState: CoreWorldState['runtimeState'];
  ecsStateCache: CoreWorldState['ecsStateCache'];
}

function journalStore(engine: LoreEngineInstance): JournalStorePort | null {
  const journal = engine.journal as Partial<JournalStorePort>;
  if (typeof journal.exportJson !== 'function' || typeof journal.importJson !== 'function') return null;
  return journal as JournalStorePort;
}

/** Deep copy of the canon pieces `commands.change.undo` rewrites. */
export function snapshotCanon(engine: LoreEngineInstance, worldId: string): CanonSnapshot {
  const world = engine.store.getWorld(worldId);
  const journal = journalStore(engine);
  return {
    tick: world.tick,
    journalJson: journal ? journal.exportJson(worldId) : null,
    cards: Array.from(world.cards.entries()).map(([nuid, card]) => [nuid, structuredClone(card)]),
    links: world.links.map((link) => structuredClone(link)),
    changes: structuredClone(world.changes),
    retiredNuids: world.settings.retiredNuids.slice(),
    aliases: Array.from(world.nuidAliases.entries()).map(([nuid, alias]) => [nuid, structuredClone(alias)]),
    runtimeState: structuredClone(world.runtimeState),
    ecsStateCache: world.ecsStateCache ? structuredClone(world.ecsStateCache) : null,
  };
}

/** Put the vault back to a snapshot taken before an undo. */
export function restoreCanon(engine: LoreEngineInstance, worldId: string, snap: CanonSnapshot): void {
  const world = engine.store.getWorld(worldId);
  world.tick = snap.tick;
  world.cards.clear();
  for (const [nuid, card] of snap.cards) world.cards.set(nuid, card);
  world.links.length = 0;
  for (const link of snap.links) world.links.push(link);
  world.changes.length = 0;
  for (const change of snap.changes) world.changes.push(change);
  world.settings.retiredNuids = snap.retiredNuids.slice();
  world.nuidAliases.clear();
  for (const [nuid, alias] of snap.aliases) world.nuidAliases.set(nuid, alias);
  world.runtimeState = snap.runtimeState;
  world.ecsStateCache = snap.ecsStateCache;
  const journal = journalStore(engine);
  if (journal && snap.journalJson !== null) {
    journal.importJson(worldId, snap.journalJson);
  }
}
