import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createEngine,
  createInMemoryStore,
  discoverSynthesizableClusters,
  getDefaultYggdrasilLexicon,
  resetDefaultYggdrasilLexicon,
  scanCardMissingTemplateFields,
} from '../packages/core/dist/index.js';
import {
  chooseIngestSig,
  extractCompoundConceptCandidates,
  isJunkEntityName,
  resolveTemplateFieldGapWithLoopback,
} from '../packages/linguistics/dist/index.js';
import {
  auditCardSubgraph,
  clusterCardThreads,
  discoverCrossBoxBridges,
  expandGoalQueryFrame,
  inferPartialOrdering,
  runHypothesisTournament,
} from '../packages/swarm/dist/index.js';
import {
  classifyChatTurnIntent,
  extractAutoLearnCandidates,
  sanitizeChatInput,
} from '../apps/observatory/chatLoop.mjs';

function setupTwoDomainWorld() {
  const store = createInMemoryStore({ default: {} });
  const engine = createEngine({ store });
  const world = engine.store.getWorld('default');
  world.settings = {
    authoringMode: 'author',
    shadowEnabled: false,
    timeMode: 'paused',
    markSet: ['FE', 'SE', 'TE'],
    retiredNuids: [],
  };

  const addCard = (card) => {
    engine.commands.card.create({ actor: 'creator:odin', mode: 'discovery', card });
  };
  const addLink = (id, sourceNuid, targetNuid, relationshipType, axis = 'associative', weightMilli = 850) => {
    engine.commands.link.create({
      actor: 'creator:odin',
      mode: 'discovery',
      link: { id, sourceNuid, targetNuid, relationshipType, direction: 'forward', axis, weightMilli },
    });
  };

  // Box A: Synthetic Shuffled Literary Mystery (SEC Passage Cards + Scoped Entities)
  addCard({ nuid: 'BOX-A', title: 'Midnight Tea Mystery', sig: 'REF', type: 'REF', parentPlaceNuid: null, tags: ['source-box'], content: 'Box A', fields: { source_doc: 'midnight_tea.md' } });
  addCard({ nuid: 'A-PER-MARGARET', title: 'Margaret', sig: 'PER', type: 'PER', parentPlaceNuid: 'BOX-A', tags: ['character'], content: 'Margaret hosted afternoon tea in the conservatory.', fields: { source_doc: 'midnight_tea.md' } });
  addCard({ nuid: 'A-PER-HENRY', title: 'Henry', sig: 'PER', type: 'PER', parentPlaceNuid: 'BOX-A', tags: ['character'], content: 'Henry is Margaret\'s nephew who visited before dinner.', fields: { source_doc: 'midnight_tea.md' } });
  addCard({ nuid: 'A-PER-VANE', title: 'Vane', sig: 'PER', type: 'PER', parentPlaceNuid: 'BOX-A', tags: ['character'], content: 'Vane was the solicitor. Vane never harmed Margaret.', fields: { source_doc: 'midnight_tea.md' } });
  addCard({
    nuid: 'A-SEC-2',
    title: 'Mystery Page X',
    sig: 'SEC',
    type: 'SEC',
    parentPlaceNuid: 'BOX-A',
    tags: ['passage'],
    content: 'Evening fell quietly at 19:00. In the conservatory, Henry poured bitter almond arsenic into the porcelain cup.',
    fields: { source_doc: 'midnight_tea.md', section_index: '99' },
  });
  addCard({
    nuid: 'A-SEC-3',
    title: 'Mystery Page Y',
    sig: 'SEC',
    type: 'SEC',
    parentPlaceNuid: 'BOX-A',
    tags: ['passage'],
    content: 'At 20:00 after the porcelain cup was drunk, Henry killed Margaret silently. The doctor confirmed death.',
    fields: { source_doc: 'midnight_tea.md', section_index: '12' },
  });
  addCard({
    nuid: 'A-SEC-1',
    title: 'Mystery Page Z',
    sig: 'SEC',
    type: 'SEC',
    parentPlaceNuid: 'BOX-A',
    tags: ['passage'],
    content: 'At 17:00 earlier, Vane never killed or harmed Margaret, as two constables verified his train ticket.',
    fields: { source_doc: 'midnight_tea.md', section_index: '45' },
  });
  addCard({
    nuid: 'A-SEC-4',
    title: 'Mystery Page W',
    sig: 'SEC',
    type: 'SEC',
    parentPlaceNuid: 'BOX-A',
    tags: ['passage'],
    content: 'When the constable interrogated him, Henry killed Margaret for the inheritance as proved by the porcelain cup receipt.',
    fields: { source_doc: 'midnight_tea.md', section_index: '3' },
  });
  addLink('la1', 'A-SEC-2', 'A-PER-HENRY', 'mentions');
  addLink('la2', 'A-SEC-3', 'A-PER-HENRY', 'mentions');
  addLink('la3', 'A-SEC-3', 'A-PER-MARGARET', 'mentions');
  addLink('la4', 'A-SEC-1', 'A-PER-VANE', 'mentions');
  addLink('la5', 'A-SEC-4', 'A-PER-HENRY', 'mentions');

  // Box B: Synthetic Engineering Incident (completely different domain, also has a "Henry" entity!)
  addCard({ nuid: 'BOX-B', title: 'Prod Outage Postmortem', sig: 'REF', type: 'REF', parentPlaceNuid: null, tags: ['source-box'], content: 'Box B', fields: { source_doc: 'outage_postmortem.md' } });
  addCard({ nuid: 'B-PER-HENRY', title: 'Henry', sig: 'PER', type: 'PER', parentPlaceNuid: 'BOX-B', tags: ['engineer'], content: 'Henry is the on-call SRE who triaged the incident.', fields: { source_doc: 'outage_postmortem.md' } });
  addCard({ nuid: 'B-SYS-GW', title: 'Gateway', sig: 'FAC', type: 'FAC', parentPlaceNuid: 'BOX-B', tags: ['service'], content: 'Edge API Gateway routing production traffic.', fields: { source_doc: 'outage_postmortem.md' } });
  addCard({ nuid: 'B-CHG-42', title: 'Deploy 42', sig: 'EVN', type: 'EVN', parentPlaceNuid: 'BOX-B', tags: ['release'], content: 'Canary rollout of TLS buffer patch.', fields: { source_doc: 'outage_postmortem.md' } });
  addCard({ nuid: 'B-CHG-41', title: 'Deploy 41', sig: 'EVN', type: 'EVN', parentPlaceNuid: 'BOX-B', tags: ['release'], content: 'Deploy 41 did not break Gateway; traffic stayed healthy.', fields: { source_doc: 'outage_postmortem.md' } });
  addCard({
    nuid: 'B-SEC-1',
    title: 'Incident Log 1',
    sig: 'SEC',
    type: 'SEC',
    parentPlaceNuid: 'BOX-B',
    tags: ['passage'],
    content: 'At 09:00, Deploy 41 rolled out cleanly and did not break Gateway.',
    fields: { source_doc: 'outage_postmortem.md' },
  });
  addCard({
    nuid: 'B-SEC-2',
    title: 'Incident Log 2',
    sig: 'SEC',
    type: 'SEC',
    parentPlaceNuid: 'BOX-B',
    tags: ['passage'],
    content: 'At 09:15, Deploy 42 broke Gateway with a null header buffer overflow. Henry captured the heap dump.',
    fields: { source_doc: 'outage_postmortem.md' },
  });
  addCard({
    nuid: 'B-SEC-3',
    title: 'Incident Log 3',
    sig: 'SEC',
    type: 'SEC',
    parentPlaceNuid: 'BOX-B',
    tags: ['passage'],
    content: 'At 09:20 rollback analysis confirmed Deploy 42 broke Gateway under keep-alive load.',
    fields: { source_doc: 'outage_postmortem.md' },
  });
  addLink('lb1', 'B-CHG-42', 'B-SYS-GW', 'broke', 'causal', 900);
  addLink('lb2', 'B-SEC-2', 'B-CHG-42', 'mentions');

  return { engine, world };
}

test('Generality proof: exact same card-graph pipeline solves both literary mystery Box A and engineering outage Box B without collision', () => {
  resetDefaultYggdrasilLexicon();
  const lex = getDefaultYggdrasilLexicon();
  const { engine, world } = setupTwoDomainWorld();

  const boxACards = Array.from(world.cards.values()).filter((c) => c.parentPlaceNuid === 'BOX-A');
  const boxBCards = Array.from(world.cards.values()).filter((c) => c.parentPlaceNuid === 'BOX-B');

  const auditA = auditCardSubgraph(boxACards, world.links);
  assert.equal(auditA.hasPassageStructure, true);
  assert.equal(auditA.passageCardCount, 4);

  const clustersA = clusterCardThreads(boxACards, world.links);
  assert.ok(clustersA.length >= 1);

  const orderA = inferPartialOrdering(boxACards, world.links, { trustSectionIndex: false });
  assert.ok(orderA.chains.length >= 1);
  const flatOrder = orderA.chains[0].cardNuids;
  // At 17:00 -> 19:00 -> 20:00 (temporal + porcelain cup closing-to-opening continuity)
  const p1 = flatOrder.indexOf('A-SEC-1');
  const p2 = flatOrder.indexOf('A-SEC-2');
  const p3 = flatOrder.indexOf('A-SEC-3');
  if (p1 >= 0 && p2 >= 0) assert.ok(p1 < p2);
  if (p2 >= 0 && p3 >= 0) assert.ok(p2 < p3);

  const tournA = runHypothesisTournament(engine, {
    scopeRootNuids: ['BOX-A'],
    scopedCardNuids: boxACards.map((c) => c.nuid),
    goalText: 'discover who killed Margaret and by whom',
    lexicon: lex,
    orderingChains: orderA.chains,
  });
  assert.equal(tournA.mainCanonHashAfter, tournA.mainCanonHashBefore);
  assert.ok(tournA.ranked.length >= 1);
  assert.equal(tournA.ranked[0].hypothesis.subjectTitle, 'Henry');
  assert.equal(tournA.ranked[0].hypothesis.objectTitle, 'Margaret');
  assert.equal(tournA.ranked[0].commitTier, 'asserted');
  assert.ok(tournA.ranked[0].supports.some((s) => s.cardNuid === 'A-SEC-3' || s.cardNuid === 'A-SEC-4'));
  assert.ok(tournA.rejected.some((r) => r.hypothesis.subjectTitle === 'Vane' && r.contradictions.length >= 1));
  assert.ok(tournA.trainingTrajectories.some((t) => t.format === 'sft'));

  // Exact same pipeline on Box B (engineering incident)
  const orderB = inferPartialOrdering(boxBCards, world.links, { trustSectionIndex: false });
  const tournB = runHypothesisTournament(engine, {
    scopeRootNuids: ['BOX-B'],
    scopedCardNuids: boxBCards.map((c) => c.nuid),
    goalText: 'discover which deploy broke Gateway',
    lexicon: lex,
    orderingChains: orderB.chains,
  });
  assert.equal(tournB.mainCanonHashAfter, tournB.mainCanonHashBefore);
  assert.ok(tournB.ranked.length >= 1);
  assert.equal(tournB.ranked[0].hypothesis.subjectTitle, 'Deploy 42');
  assert.equal(tournB.ranked[0].hypothesis.objectTitle, 'Gateway');
  assert.equal(tournB.ranked[0].commitTier, 'asserted');
  assert.ok(tournB.rejected.some((r) => r.hypothesis.subjectTitle === 'Deploy 41' && r.contradictions.length >= 1));

  // Cross-box bridges connect shared non-PER concepts across boxes without merging PER "Henry"
  const boxMap = new Map([
    ['BOX-A', [...boxACards, { nuid: 'A-ITM-CUP', title: 'Buffer Overflow', sig: 'ITM', type: 'ITM', tags: [], content: 'Header buffer overflow failure', fields: {} }]],
    ['BOX-B', [...boxBCards, { nuid: 'B-ITM-CUP', title: 'Buffer Overflow', sig: 'ITM', type: 'ITM', tags: [], content: 'TLS buffer overflow', fields: {} }]],
  ]);
  const bridges = discoverCrossBoxBridges(boxMap, world.links, lex);
  assert.ok(bridges.some((b) => b.relation === 'same_as' && b.confidenceMilli >= 600));
  assert.equal(bridges.some((b) => b.sourceNuid === 'A-PER-HENRY' || b.targetNuid === 'B-PER-HENRY'), false);
});

test('Entity hygiene + Card-native Source Box ingestion + Organize Sources + Task lifecycle & lm-first guard', async () => {
  assert.equal(isJunkEntityName('Also'), true);
  assert.equal(isJunkEntityName('Just'), true);
  assert.equal(isJunkEntityName('Perhaps'), true);
  assert.equal(isJunkEntityName('Hippocampus'), false);
  assert.equal(chooseIngestSig('Baker Street', 'We walked down Baker Street.'), 'LOC');
  assert.equal(chooseIngestSig('Highgate Empire', 'They met at Highgate Empire.'), 'FAC');
  assert.equal(chooseIngestSig('Sigmund Freud', 'Sigmund Freud published his findings.'), 'PER');

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-task-tourn-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  resetDefaultYggdrasilLexicon();

  let lmCalls = 0;
  let chatRequested = 0;
  const mockLm = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    lmCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (/JSON claims:/i.test(body.prompt || '')) {
      // Inject 1 grounded claim AND 1 hallucinated claim not in card text!
      res.end(
        JSON.stringify({
          response: JSON.stringify([
            { subject: 'Marcus', relation: 'poisoned', object: 'Julian', polarity: 'positive' },
            { subject: 'Cain', relation: 'killed', object: 'Abel', polarity: 'positive' },
          ]),
        }),
      );
      return;
    }
    if (/STRICT EXTRACTIVE-ONLY MODE/i.test(body.system || '')) {
      if (/Field to Populate:\s*Places/i.test(body.prompt || '')) {
        // Hallucinated entity not in evidence -> must be rejected by extractive guard
        res.end(
          JSON.stringify({
            response: JSON.stringify({
              value: 'Paris',
              evidenceQuote: 'Henry stayed in Paris.',
              listItems: [],
              linkedTargets: ['Paris'],
              confidence: 0.9,
              reasoning: 'Invented location.',
            }),
          }),
        );
        return;
      }
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            value: 'Nephew of Margaret',
            evidenceQuote: 'Henry is Margaret\'s nephew who visited before dinner.',
            listItems: [],
            linkedTargets: ['Margaret'],
            confidence: 0.88,
            reasoning: 'Directly stated in card prose.',
          }),
        }),
      );
      return;
    }
    chatRequested += 1;
    res.end(JSON.stringify({ response: 'In Cain\'s Jawbone, Cain killed Abel.' }));
  });

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  let base = '';
  let lmUrl = '';

  const post = (p, body) =>
    fetch(`${base}${p}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => r.json());

  try {
    await new Promise((resolve) => mockLm.listen(0, '127.0.0.1', resolve));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    lmUrl = `http://127.0.0.1:${mockLm.address().port}/api/generate`;

    // 1. Ingest a >1200 char multi-section document -> creates REF Source Box + SEC Passage Cards + scoped entities
    const longDoc = [
      'Section 1\n---\n',
      'Anyway Julian invited Henry Smith to the conservatory near Baker Street. ',
      'Perhaps Julian drank the bitter tea while Henry Smith checked the ledger and locked the garden gate carefully before dusk fell across the cobblestones. '.repeat(3),
      '\n---\nSection 2\n---\n',
      'Also nobody expected what followed at 20:00 in the library. ',
      'Marcus poisoned Julian with bitter almond extract inside the silver decanter as recorded by Inspector Ward and corroborated by the chemist receipt at 21:00. '.repeat(3),
    ].join('');

    const ingRes = await post('/api/ingest', { rawText: longDoc, sourceDoc: 'manor_chronicle.md' });
    assert.ok(ingRes.ingestResult?.sourceBoxNuid, 'Expected REF Source Box created');
    assert.ok((ingRes.ingestResult?.passageNuids?.length ?? 0) >= 2, 'Expected SEC Passage Cards created');
    const state1 = await fetch(`${base}/api/state`).then((r) => r.json());
    assert.equal(state1.cards.some((c) => c.title === 'Also' || c.title === 'Perhaps'), false);
    const baker = state1.cards.find((c) => c.title === 'Baker Street');
    if (baker) assert.notEqual(baker.sig, 'PER');

    // Ingest a second multi-section doc with another "Henry Smith" -> must stay isolated in second Source Box
    const doc2 = 'Chapter 1\n---\n' + 'Henry Smith reviewed the northern harbor telemetry logs carefully during the morning shift without leaving the station. '.repeat(8);
    const ing2 = await post('/api/ingest', { rawText: doc2, sourceDoc: 'harbor_logs.md' });
    assert.notEqual(ing2.ingestResult.sourceBoxNuid, ingRes.ingestResult.sourceBoxNuid);
    const state2 = await fetch(`${base}/api/state`).then((r) => r.json());
    const henrys = state2.cards.filter((c) => c.title === 'Henry Smith');
    assert.equal(henrys.length, 2, 'Expected per-Source-Box isolation for Henry Smith');
    assert.notEqual(henrys[0].parentPlaceNuid, henrys[1].parentPlaceNuid);

    // 2. Autonomy Settings route round-trip
    const setRes = await post('/api/settings/autonomy', { autoCommitAssertedMilli: 620, autoCommitProvisionalMilli: 340, passiveLmCapPerTask: 10 });
    assert.equal(setRes.settings.autoCommitAssertedMilli, 620);
    assert.equal(setRes.settings.passiveLmCapPerTask, 10);

    // 3. Import a legacy flat vault card set & test "organize vault by source" + undo
    await post('/api/vault/import', {
      merge: true,
      snapshot: {
        version: 1,
        tick: 1,
        cards: [
          { id: 99, nuid: 'ODIN-PER-LEG1-FE-SYD', title: 'Legacy Suspect', sig: 'PER', type: 'PER', tags: [], content: 'Flat legacy card', fields: { source_doc: 'legacy_mystery.md', status: 'provisional' } },
        ],
        links: [],
      },
    });
    const orgChat = await post('/api/chat', { message: 'organize vault by source', backendMode: 'lm-first', loopbackUrl: lmUrl });
    assert.equal(orgChat.toolResult?.tool, 'organize_sources');
    assert.equal(orgChat.toolResult?.mutated, true);
    assert.ok(orgChat.toolResult.data.cardsBoxed >= 1);
    await post('/api/chat', { message: 'undo last change', backendMode: 'odin-direct' });

    // 4. lm-first grounding guard BEFORE task findings exist -> refuses to hallucinate Bible story
    const chatBefore = chatRequested;
    const guardQuery = await post('/api/chat', {
      message: 'who died in manor chronicle?',
      backendMode: 'lm-first',
      loopbackUrl: lmUrl,
    });
    assert.equal(chatRequested, chatBefore, 'lm-first must NOT forward known-source query to hallucinating LM');
    assert.equal(guardQuery.abstained, true);
    assert.equal(guardQuery.reply.includes('Abel'), false);

    // 5. Assign task via chat EVEN in lm-first mode, step through HTN phases, verify Sigrun rejects hallucinated Cain/Abel claim
    const taskCreate = await post('/api/chat', {
      message: 'your task is to discover who poisoned Julian in manor chronicle',
      backendMode: 'lm-first',
      loopbackUrl: lmUrl,
    });
    assert.equal(taskCreate.toolResult?.tool, 'task_create');
    const taskNuid = taskCreate.toolResult?.data?.task?.nuid;
    assert.ok(taskNuid);
    assert.equal(taskCreate.toolResult.data.task.commitPolicy, 'stage');
    assert.equal(taskCreate.toolResult.data.task.scopeDocs.includes('manor_chronicle.md'), true);

    for (let s = 0; s < 5; s += 1) {
      await post(`/api/tasks/${encodeURIComponent(taskNuid)}/step`, { loopbackUrl: lmUrl });
    }
    const stagedRes = await post('/api/chat', { message: 'what have you found?', backendMode: 'lm-first', loopbackUrl: lmUrl });
    assert.equal(stagedRes.toolResult?.tool, 'task_status');
    const stagedTask = stagedRes.toolResult?.data?.task;
    assert.equal(stagedTask.status, 'needs_input');
    assert.ok(stagedTask.stagedLowConf.some((f) => /Marcus/i.test(f.label) && /Julian/i.test(f.label)), stagedRes.reply);
    assert.equal(stagedRes.reply.includes('Abel'), false, 'Sigrun must reject ungrounded Cain/Abel LM claim');

    const approved = await post(`/api/tasks/${encodeURIComponent(taskNuid)}/approve`, {});
    assert.equal(approved.ok, true);
    const statusRes = await post('/api/chat', { message: 'what have you found?', backendMode: 'lm-first', loopbackUrl: lmUrl });
    assert.equal(statusRes.toolResult?.tool, 'task_status');
    const finalTask = statusRes.toolResult?.data?.task;
    assert.equal(finalTask.status, 'completed');
    assert.ok(finalTask.findings.some((f) => /Marcus/i.test(f.label) && /Julian/i.test(f.label)), statusRes.reply);
    assert.equal(statusRes.reply.includes('Abel'), false, 'Sigrun must reject ungrounded Cain/Abel LM claim');
    assert.ok(finalTask.lmCalls >= 1 && finalTask.lmCalls <= 10);

    // Pause / Resume + Export / Import persistence check
    const pauseRes = await post(`/api/tasks/${encodeURIComponent(taskNuid)}/pause`, {});
    assert.equal(pauseRes.task.status, 'paused');
    const exported = await fetch(`${base}/api/vault/export`).then((r) => r.json());
    await post('/api/vault/import', { merge: false, snapshot: exported });
    const reloaded = await fetch(`${base}/api/tasks`).then((r) => r.json());
    assert.ok(reloaded.tasks.some((t) => t.nuid === taskNuid && t.status === 'paused'));

    // 6. Knowledge Map exposes Source Boxes & kind: 'source_box' container hulls
    const kmPayload = await fetch(`${base}/api/knowledge-map?scope=unified`).then((r) => r.json());
    assert.ok(Array.isArray(kmPayload.sourceBoxes) && kmPayload.sourceBoxes.length >= 2, 'Expected sourceBoxes on /api/knowledge-map');
    assert.ok(kmPayload.swarmClusters.some((cl) => cl.kind === 'source_box'), 'Expected kind === source_box cluster hulls');

    // 7. odin-plus-ai preserves exact toolResult.summary AND polite task prompt routes cleanly
    const politeTaskChat = await post('/api/chat', {
      message: 'can you investigate harbor logs?',
      backendMode: 'odin-plus-ai',
      loopbackUrl: lmUrl,
    });
    assert.equal(politeTaskChat.toolResult?.tool, 'task_create');
    assert.equal(politeTaskChat.mode, 'odin-direct', 'Tool turn must return deterministic Odin tool summary directly');
    assert.equal(politeTaskChat.reply, politeTaskChat.toolResult.summary);
    const runningTaskNuid = politeTaskChat.toolResult?.data?.task?.nuid;
    assert.ok(runningTaskNuid);

    // 8. Sleep Cycle Step drives active running Task Card & exposes activeTaskSummary
    const sleepStepRes = await post('/api/sleep-cycle', { action: 'step', useLoopbackLm: false });
    assert.equal(sleepStepRes.ok, true);
    assert.equal(sleepStepRes.taskStepped?.nuid, runningTaskNuid, 'Sleep Cycle must step the running Task Card');
    assert.equal(sleepStepRes.status?.activeTaskSummary?.nuid, runningTaskNuid);
  } finally {
    server.closeAllConnections?.();
    mockLm.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => mockLm.close(resolve));
    resetDefaultYggdrasilLexicon();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('Sleep/Cognition guards: no recursive Bridge synthesis, non-repeating SIG scanner, extractive LM & chat exclusions', async () => {
  const { engine, world } = setupTwoDomainWorld();
  const lex = getDefaultYggdrasilLexicon();

  // Add emergent-thesis / Bridge cards sharing tags — must be excluded from discoverSynthesizableClusters
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'BRIDGE-1',
      title: 'Margaret–Henry Bridge',
      sig: 'CPT',
      type: 'CPT',
      tags: ['emergent-thesis', 'character', 'source-box'],
      content: 'Emergent thesis bridge.',
      fields: { odin_epistemic_role: 'emergent_thesis' },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'BRIDGE-2',
      title: 'Vane–Margaret Bridge',
      sig: 'CPT',
      type: 'CPT',
      tags: ['emergent-thesis', 'character'],
      content: 'Another thesis bridge.',
      fields: { odin_epistemic_role: 'emergent_thesis' },
    },
  });
  const clusters = discoverSynthesizableClusters({
    cards: Array.from(world.cards.values()),
    links: world.links,
    lexicon: lex,
    maxClusters: 12,
  });
  assert.equal(
    clusters.some((cl) => cl.focalNodes.some((fn) => fn.cardNuid === 'BRIDGE-1' || fn.cardNuid === 'BRIDGE-2' || fn.cardNuid === 'BOX-A')),
    false,
    'discoverSynthesizableClusters must exclude emergent-thesis, Bridge, and source-box cards',
  );
  for (const cl of clusters) {
    assert.equal(cl.proposedThesisTags.includes('source-box'), false, 'Synthesis must never inherit source-box tag');
  }

  // scanCardMissingTemplateFields skips Name fields, already-populated fields, and excluded card+field pairs
  engine.commands.card.update({
    actor: 'creator:odin',
    mode: 'discovery',
    nuid: 'A-PER-HENRY',
    patch: { fields: { per_places: 'London Conservatory' } },
    replaceFields: false,
  });
  const excludeSet = new Set(['a-per-henry::per_role_relation_to_subject']);
  const gaps = scanCardMissingTemplateFields(Array.from(world.cards.values()), {
    maxPerCard: 3,
    maxTotal: 20,
    excludeCardFieldKeys: excludeSet,
  });
  assert.equal(gaps.some((g) => g.fieldKey === 'per_full_name'), false, 'Redundant Name field must be skipped when card.title exists');
  assert.equal(gaps.some((g) => g.cardNuid === 'A-PER-HENRY' && g.fieldKey === 'per_places'), false, 'Already-established field must not be revisited');
  assert.equal(gaps.some((g) => g.cardNuid === 'A-PER-HENRY' && g.fieldKey === 'per_role_relation_to_subject'), false, 'Excluded card+field key must be skipped');

  // expandGoalQueryFrame strips Source Box title so exploratory goal does not treat book title as verb predicates
  const frame = expandGoalQueryFrame("investigate Cain's Jawbone", lex, { scopeSourceTitles: ["cain's jawbone"] });
  assert.equal(frame.exploratory, true);
  assert.deepEqual(frame.targetPredicates, []);

  // classifyChatTurnIntent handles polite task requests & extractAutoLearn/CONtextacy exclude source-box titles
  const intent1 = classifyChatTurnIntent(sanitizeChatInput("can you investigate cains jawbone?"));
  const intent2 = classifyChatTurnIntent(sanitizeChatInput("i would like you to investigate cains jawbone"));
  assert.equal(intent1.subIntent, 'task_create');
  assert.equal(intent2.subIntent, 'task_create');

  const autoCands = extractAutoLearnCandidates('please check cains jawbone telemetry', {
    lexicon: lex,
    stopwords: new Set(['please', 'check', 'telemetry']),
    excludedPhrases: ["cain's jawbone"],
  });
  assert.equal(autoCands.includes('cains'), false);
  assert.equal(autoCands.includes('jawbone'), false);

  const compCands = extractCompoundConceptCandidates('can you investigate cains jawbone today?', {
    lexicon: lex,
    excludedPhrases: ["cain's jawbone"],
  });
  assert.equal(compCands.some((c) => /cain|jawbone|investigate/i.test(c.lemma)), false);

  // resolveTemplateFieldGapWithLoopback extractive guard: offline empty evidence -> unresolved without guessing
  const sampleGap = {
    cardNuid: 'A-PER-HENRY',
    cardTitle: 'Henry',
    cardSig: 'PER',
    templateId: 'person',
    templateTitle: 'Person',
    fieldKey: 'per_role_relation_to_subject',
    fieldPath: 'person.role',
    fieldLabel: 'Role / Relation',
    fieldType: 'text',
    description: 'Relation to subject',
    questions: ['Who is Jeffs sister?'],
    examples: [],
    linksTo: ['PER'],
    reason: 'missing_template_field',
    priority: 80,
  };
  const noEvRes = await resolveTemplateFieldGapWithLoopback(sampleGap, {
    groundedEvidenceText: 'too short',
    requireGroundedEvidence: true,
    endpointUrl: 'http://127.0.0.1:1/api/generate',
  });
  assert.equal(noEvRes.ok, false);
  assert.equal(noEvRes.status, 'unresolved');

  // With mock extractive server: reject hallucinated "Paris" / accept grounded "Nephew of Margaret"
  const extServer = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (/Field to Populate:\s*Places/i.test(body.prompt || '')) {
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            value: 'Paris',
            evidenceQuote: 'Henry stayed in Paris.',
            listItems: [],
            linkedTargets: ['Paris'],
            confidence: 0.9,
            reasoning: 'Invented',
          }),
        }),
      );
    } else {
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            value: 'Nephew of Margaret',
            evidenceQuote: "Henry is Margaret's nephew who visited before dinner.",
            listItems: [],
            linkedTargets: ['Margaret'],
            confidence: 0.88,
            reasoning: 'Quoted from Odin card prose',
          }),
        }),
      );
    }
  });
  try {
    await new Promise((resolve) => extServer.listen(0, '127.0.0.1', resolve));
    const extUrl = `http://127.0.0.1:${extServer.address().port}/api/generate`;
    const evidence = "[SELF \"Henry\"]: Henry is Margaret's nephew who visited before dinner in the conservatory.";

    const hallu = await resolveTemplateFieldGapWithLoopback(
      { ...sampleGap, fieldKey: 'per_places', fieldLabel: 'Places' },
      { groundedEvidenceText: evidence, requireGroundedEvidence: true, endpointUrl: extUrl },
    );
    assert.equal(hallu.ok, false);
    assert.equal(hallu.status, 'rejected');

    const grounded = await resolveTemplateFieldGapWithLoopback(sampleGap, {
      groundedEvidenceText: evidence,
      requireGroundedEvidence: true,
      endpointUrl: extUrl,
    });
    assert.equal(grounded.ok, true);
    assert.equal(grounded.suggestedValue, 'Nephew of Margaret');
    assert.ok(grounded.evidenceQuote?.includes('nephew'));
    assert.deepEqual(grounded.linkedTargets, ['Margaret']);
  } finally {
    extServer.closeAllConnections?.();
    await new Promise((resolve) => extServer.close(resolve));
  }
});
