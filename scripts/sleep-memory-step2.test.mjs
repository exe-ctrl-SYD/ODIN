import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FactArena,
  YggdrasilLexicalGraph,
  applyJournalChangesToArena,
  createEngine,
  reapplyChangeInWorld,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';

test('Step 2.1-2.2: journal.count() is O(1) exact and journal.list() returns frozen envelopes by reference without cloning', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'ODIN-CPT-QUAY-FE-SYD', title: 'East Quay', sig: 'LOC', type: 'LOC', content: 'Stone jetty.' },
  });
  engine.commands.whisper.raise({
    actor: 'odin:scanner',
    targetNuid: 'ODIN-CPT-QUAY-FE-SYD',
    message: 'Unresolved dock length.',
  });

  const count = engine.journal.count('default');
  const listA = engine.journal.list('default');
  const listB = engine.journal.list('default');
  assert.equal(count, listA.length);
  assert.equal(count, 2);
  assert.equal(Object.isFrozen(listA[0]), true, 'Expected frozen journal envelope');
  assert.equal(Object.isFrozen(listA[0].payload), true, 'Expected frozen journal payload');
  assert.equal(listA[0], listB[0], 'Expected zero-clone shared reference across journal.list calls');
});

test('Step 2.4: ChangeLog keeps only cardBefore on updates (cardAfter === null) while undo, redo, and FactArena sync stay exact', () => {
  const engine = createEngine();
  const nuid = 'ODIN-ITM-LANTERN-FE-SYD';
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid,
      title: 'Iron Lantern',
      sig: 'ITM',
      type: 'ITM',
      tags: ['#powered'],
      content: 'Oil lantern carried on patrol.',
      fields: { fuel: 'oil' },
    },
  });

  engine.commands.card.update({
    actor: 'creator:odin',
    nuid,
    patch: {
      title: 'Brass Harbor Lantern',
      content: 'Refitted brass lantern at the quay.',
      fields: { fuel: 'oil', range: 'far' },
    },
    replaceFields: true,
    mode: 'discovery',
  });

  const world = engine.store.getWorld('default');
  const createDiff = world.changes[0].cardDiffs[0];
  const updateDiff = world.changes[1].cardDiffs[0];

  assert.equal(createDiff.cardBefore, null);
  assert.ok(createDiff.cardAfter, 'Create diff keeps single cardAfter snapshot');
  assert.ok(updateDiff.cardBefore, 'Update diff keeps cardBefore snapshot');
  assert.equal(updateDiff.cardAfter, null, 'Update diff must NOT store duplicate full cardAfter snapshot');
  assert.equal(world.cards.get(nuid).title, 'Brass Harbor Lantern');

  const undoRes = engine.commands.change.undo({
    actor: 'creator:odin',
    targetId: world.changes[1].changeId,
  });
  assert.equal(undoRes.ok, true);
  assert.equal(world.cards.get(nuid).title, 'Iron Lantern');
  assert.equal(world.cards.get(nuid).fields.range, undefined);

  reapplyChangeInWorld(world, world.changes[1]);
  assert.equal(world.cards.get(nuid).title, 'Brass Harbor Lantern');
  assert.equal(world.cards.get(nuid).content, 'Refitted brass lantern at the quay.');
  assert.equal(world.cards.get(nuid).fields.range, 'far');

  // Standalone applyJournalChangesToArena reconstructs updated fields and __title without cardAfter
  const arena = new FactArena();
  applyJournalChangesToArena(world.changes, arena);
  const eid = arena.symbols.internEntity(nuid);
  const titleVal = arena.getFact(eid, arena.symbols.internKey('__title'));
  assert.ok(titleVal.kind !== 0);
  const rangeVal = arena.getFact(eid, arena.symbols.internKey('range'));
  assert.ok(rangeVal.kind !== 0);
});

test('Step 2.3 & Gate: Seeded 350-card + 70-whisper sleep cycle preserves exact pre-Step-2 canonical hash & stays under 96 MB', () => {
  const lex = new YggdrasilLexicalGraph();
  const buildSeeded = () => {
    const eng = createEngine();
    for (let i = 1; i <= 350; i += 1) {
      eng.commands.card.create({
        actor: 'creator:odin',
        card: {
          nuid: `ODIN-CPT-NODE${i}-FE-SYD`,
          title: `Harbor Node ${i}`,
          sig: i % 3 === 0 ? 'LOC' : 'CPT',
          type: i % 3 === 0 ? 'LOC' : 'CPT',
          tags: ['harbor', i % 2 === 0 ? 'dock' : 'cargo'],
          content: `Harbor Node ${i} connects with Harbor Node ${(i % 350) + 1} along the quay. `.repeat(3),
          fields: { status: i % 5 === 0 ? '[TBD]' : 'active', source_doc: 'seeded-sleep.md' },
        },
      });
      if (i % 5 === 0) {
        eng.commands.whisper.raise({
          actor: 'odin:scanner',
          targetNuid: `ODIN-CPT-NODE${i}-FE-SYD`,
          message: `Gap on Harbor Node ${i}`,
        });
      }
    }
    return eng;
  };

  const engine = buildSeeded();
  const beforeHash = engine.queries.canonicalHash();
  assert.equal(beforeHash, '64f89b24787817c44bb6644f3999adaebcc62c7c118de3a6ee8ef744dadee87e');

  const t0 = performance.now();
  runCoreSleepCycleStep({
    engine,
    worldId: 'default',
    lexicon: lex,
    actor: 'odin:sleep-cycle',
    observer: 'creator:odin',
    role: 'creator',
    cycleIndex: 1,
  });
  const sleepMs = +(performance.now() - t0).toFixed(2);
  const afterHash = engine.queries.canonicalHash();

  const replayEngine = buildSeeded();
  runCoreSleepCycleStep({
    engine: replayEngine,
    worldId: 'default',
    lexicon: new YggdrasilLexicalGraph(),
    actor: 'odin:sleep-cycle',
    observer: 'creator:odin',
    role: 'creator',
    cycleIndex: 1,
  });
  assert.equal(afterHash, replayEngine.queries.canonicalHash(), 'Expected deterministic canonical hash across seeded replay');
  assert.equal(afterHash, beforeHash);
  const mem = process.memoryUsage();
  const heapUsedMB = +(mem.heapUsed / 1048576).toFixed(2);
  const rssMB = +(mem.rss / 1048576).toFixed(2);

  assert.equal(afterHash, '64f89b24787817c44bb6644f3999adaebcc62c7c118de3a6ee8ef744dadee87e');
  assert.ok(heapUsedMB < 78, `Expected heapUsedMB < 78 MB, got ${heapUsedMB} MB`);
  console.log(`  [Step 2 Sleep Benchmark] 350 cards / 70 whispers | heapUsed=${heapUsedMB} MB | rss=${rssMB} MB | sleep=${sleepMs}ms`);
});

test('Step 2.5: Observatory sleep status sets default heapGuardMb scaled to V8 heap limit', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-step2-guard-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDir;
  try {
    const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
    const { DEFAULT_SLEEP_HEAP_GUARD_MB, V8_HEAP_LIMIT_MB } = await import('../apps/observatory/server/runtimeState.mjs');
    resetIngestSession();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const port = server.address().port;
      const status = await fetch(`http://127.0.0.1:${port}/api/sleep-cycle/status`).then((r) => r.json());
      const guardMb = Number(status?.status?.caps?.heapGuardMb ?? 0);
      const expectedGuardMb = Math.max(72, Math.round(V8_HEAP_LIMIT_MB * 0.78));
      assert.equal(guardMb, DEFAULT_SLEEP_HEAP_GUARD_MB);
      assert.equal(guardMb, expectedGuardMb, `Expected heapGuardMb == ${expectedGuardMb}, got ${guardMb}`);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
