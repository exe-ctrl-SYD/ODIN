// @target: /packages/core/src/cognition/factHistory.ts [new file] | @lang: typescript | @theory: Event Sourcing
// @intent: Keep prior fact beliefs in the hash-chained journal when a committed arena revises them.

import { InMemoryJournalStore, type JournalStorePort } from '../time/journal';
import {
  FactArena,
  FactStatus,
  isTbdMarker,
  type FactRevisionNote,
  type FactStatusValue,
  type FactWriteMeta,
} from './arena';

export interface IngestedFactInput {
  entity: string;
  key: string;
  value: string | number | boolean;
  confidenceMilli: number;
  status: FactStatusValue;
  sourceDoc: string;
  spanStart: number;
  spanEnd: number;
}

/**
 * Mirror each revision into the existing hash-chained journal.
 * The arena still keeps the prior in its own table; the journal is the durable chain.
 * Bind this on a committed ingest arena, not on a speculative search arena.
 */
export function attachFactRevisionJournal(
  arena: FactArena,
  journal: JournalStorePort = new InMemoryJournalStore(),
  worldId = 'fact-arena',
): { journal: JournalStorePort; worldId: string } {
  arena.bindRevisionRecorder((note: FactRevisionNote) => {
    journal.append({
      worldId,
      tick: note.rev,
      actor: 'fact-arena',
      type: 'fact.revise',
      idempotencyKey: `fact.revise:${worldId}:${note.entity}:${note.key}:${note.rev}`,
      payload: {
        entity: note.entity,
        key: note.key,
        kind: note.kindName,
        value: note.valueLabel,
        confidenceMilli: note.confidenceMilli,
        status: note.statusName,
        sourceDoc: note.sourceDoc,
        spanStart: note.spanStart,
        spanEnd: note.spanEnd,
        rev: note.rev,
      },
    });
  });
  return { journal, worldId };
}

/** Write ingested beliefs into the fast table. A later write of the same slot keeps the prior. */
export function commitIngestedFacts(arena: FactArena, facts: readonly IngestedFactInput[]): number {
  let written = 0;
  for (const fact of facts) {
    const entity = fact.entity.trim();
    const key = fact.key.trim();
    if (!entity || !key) continue;
    const eid = arena.symbols.internEntity(entity);
    const kid = arena.symbols.internKey(key);
    const meta: FactWriteMeta = {
      confidenceMilli: fact.confidenceMilli,
      status: fact.status,
      sourceDoc: fact.sourceDoc,
      spanStart: fact.spanStart,
      spanEnd: fact.spanEnd,
    };
    if (isTbdMarker(fact.value) || fact.status === FactStatus.TBD) {
      arena.setTbd(eid, kid, { ...meta, status: FactStatus.TBD });
    } else if (typeof fact.value === 'boolean') {
      arena.setBool(eid, kid, fact.value, meta);
    } else if (typeof fact.value === 'number') {
      arena.setScalar(eid, kid, fact.value, meta);
    } else {
      arena.setSymbol(eid, kid, fact.value, meta);
    }
    written += 1;
  }
  return written;
}
