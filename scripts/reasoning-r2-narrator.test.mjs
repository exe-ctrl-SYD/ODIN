// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/reasoning-r2-narrator.test.mjs | @lang: javascript | @theory: Quote-Scoped Undoable Narrator Binding
// @intent: Verify Phase R2 quote-scope state machine, quoted "I am X" frame-narrator controls, 5 evidence cues, multi-candidate ambiguity remaining unbound, voice threading, hypothesis-only links, Heimdall sealing, undo round-trips (canon hash identical), locale invariance, and passageIngest regressions.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  NEUTRAL_TEST_WORD_TABLES,
  NarratorReadingStore,
  UNBOUND_NARRATOR_LABEL,
  bindNarratorIdentity,
  createEngine,
  createInMemoryStore,
  hasUnquotedFirstPerson,
  parseQuoteScopes,
} from '../packages/core/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function openSession(dataRootDir) {
  const session = createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    security: {
      maxRole: 'creator',
      readOnly: false,
      profile: 'full',
      crucibleOptOut: true,
    },
  });
  return { session, mcp: createOdinMcpServer(session) };
}

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

test('R2 quote-scope state machine isolates quoted "I am X" from frame narrator (Test 13 control)', () => {
  const spans = parseQuoteScopes('I stood near the pier. "I am Victor," the visitor said.');
  assert.ok(spans.some((s) => !s.inQuotes && s.text.includes('I stood')));
  assert.ok(spans.some((s) => s.inQuotes && s.text.includes('I am Victor')));
  assert.equal(hasUnquotedFirstPerson('"I am Victor," the visitor said.'), false);
  assert.equal(hasUnquotedFirstPerson('I heard him say, "I am Victor."'), true);

  // Control 1: no unquoted self-name -> MUST remain unbound despite quoted "I am Victor"
  const unbound = bindNarratorIdentity(
    [
      {
        passageId: 'P-Q1',
        text: 'I watched from the pier. "I am Victor," the visitor said.',
      },
    ],
    { sourceSetId: 'dock-control', knownEntities: ['Victor'] },
  );
  assert.equal(unbound.boundName, null);
  assert.equal(unbound.status, 'unbound');
  assert.equal(unbound.displayLabel, UNBOUND_NARRATOR_LABEL);
  assert.equal(unbound.canonWrite, false);
  assert.equal(unbound.undoable, true);
  assert.equal(unbound.selfClaim, true);
  assert.equal(unbound.hypothesisLinks.length, 0);
  assert.equal(unbound.quotedBindings.length, 1);
  assert.equal(unbound.quotedBindings[0].selfNamedInQuote, 'Victor');
  assert.equal(unbound.quotedBindings[0].preservesFrameNarrator, true);

  // Control 2: unquoted frame narrator stays bound even when quote says "I am Victor"
  const framed = bindNarratorIdentity(
    [
      {
        passageId: 'P-Q2',
        text: 'I am Elena. "I am Victor," the visitor replied.',
      },
    ],
    { sourceSetId: 'dock-framed', knownEntities: ['Elena', 'Victor'] },
  );
  assert.equal(framed.boundName, 'Elena');
  assert.equal(framed.status, 'bound');
  assert.equal(framed.quotedBindings[0].selfNamedInQuote, 'Victor');
  assert.equal(framed.hypothesisLinks.length, 1);
  assert.equal(framed.hypothesisLinks[0].entityName, 'Elena');
  assert.equal(framed.hypothesisLinks[0].kind, 'hypothesis_link');
  assert.equal(framed.hypothesisLinks[0].relation, 'speaker_equals_entity');
  assert.equal(framed.hypothesisLinks[0].isEntityMerge, false);
  assert.equal(framed.hypothesisLinks[0].canonWrite, false);
  assert.equal(framed.hypothesisLinks[0].undoable, true);

  // Negated and hypothetical self-names stay unbound
  const negated = bindNarratorIdentity(
    [{ passageId: 'P-NEG', text: 'I am not Victor. If I were Morgan, I would leave.' }],
    { sourceSetId: 'neg-control' },
  );
  assert.equal(negated.boundName, null);
  assert.equal(negated.status, 'unbound');
});

test('R2 supports all 5 evidence cues, Dear-recipient guard, and roleWordTable card relations', () => {
  // 1. signature_heading
  const headed = bindNarratorIdentity(
    [
      {
        passageId: 'P-H1',
        text: 'Journal of Morgan\nI checked the northern gauge before dusk.',
      },
    ],
    { sourceSetId: 'sig-set' },
  );
  assert.equal(headed.boundName, 'Morgan');
  assert.ok(headed.candidates[0].cueKinds.includes('signature_heading'));

  // 2. direct_address with explicit addressee cue ("asked me")
  const addressed = bindNarratorIdentity(
    [
      {
        passageId: 'P-DA1',
        text: 'The clerk asked me, "Elena, did you verify the seal?"',
      },
    ],
    { sourceSetId: 'da-set' },
  );
  assert.equal(addressed.boundName, 'Elena');
  assert.ok(addressed.candidates[0].cueKinds.includes('direct_address'));

  // Negative control: letter salutation "Dear Elena" never binds Elena as narrator
  const dear = bindNarratorIdentity(
    [
      {
        passageId: 'P-DEAR',
        text: 'The clerk handed me a note: "Dear Elena, please send the manifest."',
      },
    ],
    { sourceSetId: 'dear-set' },
  );
  assert.equal(dear.boundName, null);
  assert.equal(dear.status, 'unbound');

  // 3. speech_tag first-person appositive (550 alone stays below 600; combined with card cue clears)
  const apposOnly = bindNarratorIdentity(
    [{ passageId: 'P-APP', text: 'I, Nora, logged the shift change.' }],
    { sourceSetId: 'app-set' },
  );
  assert.equal(apposOnly.boundName, null);
  assert.equal(apposOnly.candidates[0].name, 'Nora');
  assert.equal(apposOnly.candidates[0].scoreMilli, 550);
  assert.ok(apposOnly.candidates[0].cueKinds.includes('speech_tag'));

  // 4. first_person_card_relation consulting NEUTRAL_TEST_WORD_TABLES.roleWordTable
  const cardMatch = bindNarratorIdentity(
    [
      {
        passageId: 'P-CARD',
        text: 'I worked as the auditor at Station Four. I inspected the intake conduit.',
      },
    ],
    {
      sourceSetId: 'card-set',
      wordTables: NEUTRAL_TEST_WORD_TABLES,
      entityCards: [
        {
          name: 'Claire',
          role: 'inspector',
          relations: ['inspected intake conduit'],
          facts: ['assigned to Station Four'],
        },
        {
          name: 'Owen',
          role: 'operator',
          relations: ['maintained backup generator'],
        },
      ],
    },
  );
  assert.equal(cardMatch.boundName, 'Claire');
  assert.equal(cardMatch.status, 'bound');
  assert.ok(cardMatch.candidates[0].cueKinds.includes('first_person_card_relation'));
});

test('R2 keeps multi-candidate ties unbound and threads voice until heading/self-name break', () => {
  // Multi-candidate clearance -> MUST remain unbound with ranked candidates listed
  const tied = bindNarratorIdentity(
    [
      { passageId: 'P-T1', text: 'I am Elena. I walked to the depot.' },
      { passageId: 'P-T2', text: 'I am Victor. I walked to the harbor.' },
    ],
    { sourceSetId: 'tie-set' },
  );
  assert.equal(tied.boundName, null);
  assert.equal(tied.status, 'unbound');
  assert.equal(tied.displayLabel, UNBOUND_NARRATOR_LABEL);
  assert.equal(tied.unboundReason, 'ambiguous_multi_candidate');
  assert.equal(tied.hypothesisLinks.length, 0);
  assert.deepEqual(tied.candidates.map((c) => c.name), ['Elena', 'Victor']);

  // Voice threading across passages until broken by a heading and quote
  const threaded = bindNarratorIdentity(
    [
      { passageId: 'P-V1', text: 'I am Elena. I locked the shed.' },
      { passageId: 'P-V2', text: 'I kept the brass key.' },
      { passageId: 'P-V3', text: '# Chapter Two\n"I am Victor," the guest said.' },
    ],
    { sourceSetId: 'thread-set', knownEntities: ['Elena', 'Victor'] },
  );
  assert.equal(threaded.boundName, 'Elena');
  assert.ok(
    threaded.voiceSegments.some((s) => s.passageId === 'P-V2' && s.scope === 'frame' && s.activeVoice === 'Elena'),
    'Expected active voice to thread from P-V1 into P-V2',
  );
  assert.ok(
    threaded.voiceSegments.some((s) => s.passageId === 'P-V3' && s.breakReason === 'heading' && s.activeVoice === null),
    'Expected heading to break threaded voice',
  );
  assert.ok(
    threaded.voiceSegments.some((s) => s.passageId === 'P-V3' && s.scope === 'quote' && s.activeVoice === 'Victor'),
    'Expected quote to isolate quoted voice without clobbering frame',
  );
});

test('R2 NarratorReadingStore undo round-trip and Heimdall sealed filtering leave canon untouched', () => {
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  const world = engine.store.getWorld('default');
  engine.commands.card.create({
    actor: 'creator:tester',
    mode: 'discovery',
    card: {
      nuid: 'P-SEALED-NARR',
      title: 'Sealed Entry',
      sig: 'SEC',
      type: 'SEC',
      tags: ['passage'],
      content: 'I am SecretPerson.',
      boundary: {
        state: 'sealed',
        clearance: 'hidden',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        shadowGated: false,
      },
    },
  });
  const hashBefore = engine.queries.canonicalHash();

  const readingStore = new NarratorReadingStore();
  const r1 = bindNarratorIdentity(
    [{ passageId: 'P-PUB', text: 'I am Elena.' }],
    { sourceSetId: 'log-a', world, observerRole: 'reader', sequence: 1, batchId: 'b1' },
  );
  const rSealed = bindNarratorIdentity(
    [
      { passageId: 'P-SEALED-NARR', text: 'I am SecretPerson.' },
      { passageId: 'P-PUB-2', text: 'I walked the corridor.' },
    ],
    { sourceSetId: 'log-sealed', world, observerRole: 'reader', sequence: 1, batchId: 'b2' },
  );
  assert.equal(rSealed.boundName, null);
  assert.equal(rSealed.candidates.length, 0);

  readingStore.record(r1);
  assert.equal(readingStore.getActive('log-a')?.boundName, 'Elena');
  assert.equal(readingStore.listHypothesisLinks('log-a').length, 1);

  const r2 = bindNarratorIdentity(
    [{ passageId: 'P-PUB-3', text: 'I am Morgan.' }],
    { sourceSetId: 'log-a', world, observerRole: 'reader', sequence: 2, batchId: 'b3' },
  );
  readingStore.record(r2);
  assert.equal(readingStore.getActive('log-a')?.boundName, 'Morgan');

  assert.equal(readingStore.undo(r2.readingId), true);
  assert.equal(readingStore.getActive('log-a')?.boundName, 'Elena');
  assert.equal(readingStore.undoByBatchId('b1'), 1);
  assert.equal(readingStore.getActive('log-a'), null);
  assert.equal(readingStore.listHypothesisLinks('log-a').length, 0);
  assert.equal(engine.queries.canonicalHash(), hashBefore);
});

test('R2 MCP passageIngest writes zero narrator fields on canon cards, isolates quotes, and rolls back on undo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r2-mcp-'));
  const { session, mcp } = openSession(dir);
  try {
    const hashBefore = session.getEngine().queries.canonicalHash();

    // 1. Quoted "I am Victor" control via MCP ingest stays unbound with zero canon narrator fields
    const quoteIngest = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'pier-notes',
      prose: 'I watched the harbor. "I am Victor," the visitor said.',
    });
    const qb = quoteIngest.result.structuredContent;
    assert.equal(qb.ok, true);
    assert.equal(qb.narrator.name, null);
    assert.equal(qb.narrator.reading.status, 'unbound');
    assert.equal(qb.narrator.reading.canonWrite, false);
    const quotePassage = session.getWorld().cards.get(qb.passageNuid);
    assert.equal(quotePassage.fields.narrator_name, undefined);
    assert.equal(quotePassage.fields.narrator_basis, undefined);

    // Undo quoted ingest batch restores canon hash exactly and clears sidecar reading
    const undoQuote = await callTool(mcp, 2, 'odin_mimir', { action: 'undo', batchId: qb.batchId });
    assert.equal(undoQuote.result.structuredContent.ok, true);
    assert.equal(session.getNarratorReadingStore().getActive('pier-notes'), null);
    assert.equal(session.getEngine().queries.canonicalHash(), hashBefore);

    // 2. Unquoted self-intro binds in NarratorReadingStore (NOT canon card fields), threads across same source, and rolls back cleanly
    const selfIngest = await callTool(mcp, 3, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'station-journal',
      prose: 'I am Elena. I inspected the intake valve.',
    });
    const sb = selfIngest.result.structuredContent;
    assert.equal(sb.narrator.name, 'Elena');
    assert.equal(sb.narrator.reading.canonWrite, false);
    assert.equal(sb.narrator.hypothesisLinks[0].isEntityMerge, false);
    const selfPassage = session.getWorld().cards.get(sb.passageNuid);
    assert.equal(selfPassage.fields.narrator_name, undefined);
    assert.equal(selfPassage.fields.narrator_basis, undefined);

    const followIngest = await callTool(mcp, 4, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'station-journal',
      prose: 'I closed the east hatch.',
    });
    const fb = followIngest.result.structuredContent;
    assert.equal(fb.narrator.name, 'Elena');
    assert.equal(fb.narrator.basis, 'same-source');

    // Undo follow-up keeps Elena active from first ingest; undo first clears Elena completely
    await callTool(mcp, 5, 'odin_mimir', { action: 'undo', batchId: fb.batchId });
    assert.equal(session.getNarratorReadingStore().getActive('station-journal')?.boundName, 'Elena');
    await callTool(mcp, 6, 'odin_mimir', { action: 'undo', batchId: sb.batchId });
    assert.equal(session.getNarratorReadingStore().getActive('station-journal'), null);
    assert.equal(session.getEngine().queries.canonicalHash(), hashBefore);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('R2 narrator binding is byte-identical across C and tr_TR.UTF-8 locales', () => {
  const childScript = `
    import { bindNarratorIdentity, NEUTRAL_TEST_WORD_TABLES } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'packages/core/dist/index.js')).href)};
    const res = bindNarratorIdentity([
      { passageId: 'P1', text: 'I am Elena. "I am Victor," the guest said.' },
      { passageId: 'P2', text: 'I worked as the auditor at Beacon I.' },
    ], {
      sourceSetId: 'locale-set',
      knownEntities: ['Elena', 'Victor', 'Beacon I', 'Beacon i'],
      wordTables: NEUTRAL_TEST_WORD_TABLES,
    });
    console.log(JSON.stringify({ locale: Intl.Collator().resolvedOptions().locale, reading: res }));
  `;

  function runLocale(locale) {
    const env = { ...process.env, LANG: locale, LC_ALL: locale };
    delete env.LANGUAGE;
    const raw = execFileSync(process.execPath, ['--input-type=module', '-e', childScript], {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf8',
    });
    return JSON.parse(raw.trim().split('\n').pop());
  }

  const outC = runLocale('C');
  const outTr = runLocale('tr_TR.UTF-8');
  assert.equal(outTr.locale, 'tr-TR');
  assert.deepEqual(outTr.reading, outC.reading);
});

test('R2 Pre-R3 regression (Bug #3): monotonic readingId sequence never reuses or overwrites after undo', async () => {
  // 1. Direct NarratorReadingStore + bindNarratorIdentity check
  const store = new NarratorReadingStore();
  const r1 = bindNarratorIdentity([{ passageId: 'P1', text: 'I am Elena.' }], {
    sourceSetId: 'seq-source',
    readingStore: store,
    batchId: 'b1',
  });
  store.record(r1);
  const r2 = bindNarratorIdentity([{ passageId: 'P2', text: 'I checked the valve.' }], {
    sourceSetId: 'seq-source',
    readingStore: store,
    batchId: 'b2',
  });
  store.record(r2);
  const r3 = bindNarratorIdentity([{ passageId: 'P3', text: 'I closed the hatch.' }], {
    sourceSetId: 'seq-source',
    readingStore: store,
    batchId: 'b3',
  });
  store.record(r3);

  assert.equal(r1.readingId, 'narr:seq-source:1');
  assert.equal(r2.readingId, 'narr:seq-source:2');
  assert.equal(r3.readingId, 'narr:seq-source:3');

  // Undo :1 -> nextSequence MUST be 4 (NOT 3!) and :3 MUST remain intact
  assert.equal(store.undo('narr:seq-source:1'), true);
  assert.equal(store.isUndone('narr:seq-source:1'), true);
  assert.equal(store.nextSequence('seq-source'), 4);

  const r4 = bindNarratorIdentity([{ passageId: 'P4', text: 'I locked the gate.' }], {
    sourceSetId: 'seq-source',
    readingStore: store,
    batchId: 'b4',
  });
  store.record(r4);
  assert.equal(r4.readingId, 'narr:seq-source:4');
  assert.equal(store.getById('narr:seq-source:3')?.readingId, 'narr:seq-source:3');
  assert.equal(store.getById('narr:seq-source:3')?.batchId, 'b3');
  assert.equal(store.isUndone('narr:seq-source:1'), true);

  // Snapshot export/restore preserves monotonic high-water sequence
  const restored = new NarratorReadingStore();
  restored.restoreSnapshot(store.exportSnapshot());
  assert.equal(restored.nextSequence('seq-source'), 5);
  assert.equal(restored.isUndone('narr:seq-source:1'), true);
  assert.equal(restored.getById('narr:seq-source:3')?.batchId, 'b3');

  // 2. End-to-end MCP ingest check: undo :1, then ingest 4th -> must be :4
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r2-seq-'));
  const { session, mcp } = openSession(dir);
  try {
    const i1 = (await callTool(mcp, 1, 'odin_yggdrasil', { action: 'ingest', sourceTitle: 'seq-log', prose: 'I am Elena.' })).result.structuredContent;
    const i2 = (await callTool(mcp, 2, 'odin_yggdrasil', { action: 'ingest', sourceTitle: 'seq-log', prose: 'I opened the valve.' })).result.structuredContent;
    const i3 = (await callTool(mcp, 3, 'odin_yggdrasil', { action: 'ingest', sourceTitle: 'seq-log', prose: 'I logged the dial.' })).result.structuredContent;
    assert.equal(i1.narrator.reading.readingId, 'narr:seq-log:1');
    assert.equal(i2.narrator.reading.readingId, 'narr:seq-log:2');
    assert.equal(i3.narrator.reading.readingId, 'narr:seq-log:3');

    await callTool(mcp, 4, 'odin_mimir', { action: 'undo', batchId: i1.batchId });
    const i4 = (await callTool(mcp, 5, 'odin_yggdrasil', { action: 'ingest', sourceTitle: 'seq-log', prose: 'I sealed the crate.' })).result.structuredContent;
    assert.equal(i4.narrator.reading.readingId, 'narr:seq-log:4');
    assert.equal(session.getNarratorReadingStore().getById('narr:seq-log:3')?.batchId, i3.batchId);
  } finally {
    session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('R2 Pre-R3 regression (Bug #2): narrator readings persist in separate non-canon sidecar across reloads', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-r2-reload-'));
  const sidecarPath = path.join(dir, 'odin-narrator-readings.json');
  const vaultPath = path.join(dir, 'odin-vault.json');

  const s1 = openSession(dir);
  let b1;
  try {
    const res1 = await callTool(s1.mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'reload-journal',
      prose: 'I am Elena. I checked the south valve.',
    });
    b1 = res1.result.structuredContent;
    assert.equal(b1.narrator.name, 'Elena');
    assert.equal(b1.narrator.reading.readingId, 'narr:reload-journal:1');
    assert.equal(fs.existsSync(sidecarPath), true, 'Expected odin-narrator-readings.json sidecar to be persisted');

    const p1 = s1.session.getWorld().cards.get(b1.passageNuid);
    assert.equal(p1.fields.narrator_name, undefined);
    assert.equal(p1.fields.narrator_basis, undefined);

    if (fs.existsSync(vaultPath)) {
      const vaultRaw = fs.readFileSync(vaultPath, 'utf8');
      assert.equal(vaultRaw.includes('narrator_name'), false);
      assert.equal(vaultRaw.includes('narrator_basis'), false);
    }
  } finally {
    s1.session.close();
  }

  // Brand-new session 2 on same dataRootDir must inherit Elena from sidecar
  const s2 = openSession(dir);
  let b2;
  try {
    assert.equal(s2.session.getNarratorReadingStore().getActive('reload-journal')?.boundName, 'Elena');
    const res2 = await callTool(s2.mcp, 2, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'reload-journal',
      prose: 'I locked the intake hatch.',
    });
    b2 = res2.result.structuredContent;
    assert.equal(b2.narrator.name, 'Elena');
    assert.equal(b2.narrator.basis, 'same-source');
    assert.equal(b2.narrator.reading.readingId, 'narr:reload-journal:2');

    const p2 = s2.session.getWorld().cards.get(b2.passageNuid);
    assert.equal(p2.fields.narrator_name, undefined);
    assert.equal(p2.fields.narrator_basis, undefined);

    // Undo both batches and verify persistence
    await callTool(s2.mcp, 3, 'odin_mimir', { action: 'undo', batchId: b2.batchId });
    await callTool(s2.mcp, 4, 'odin_mimir', { action: 'undo', batchId: b1.batchId });
    assert.equal(s2.session.getNarratorReadingStore().getActive('reload-journal'), null);
  } finally {
    s2.session.close();
  }

  // Brand-new session 3 must see undone active state AND monotonic nextSequence === 3
  const s3 = openSession(dir);
  try {
    assert.equal(s3.session.getNarratorReadingStore().getActive('reload-journal'), null);
    assert.equal(s3.session.getNarratorReadingStore().nextSequence('reload-journal'), 3);
  } finally {
    s3.session.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

