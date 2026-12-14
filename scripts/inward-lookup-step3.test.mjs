// Step 3 Acceptance Suite: Memory-first lookup, multi-word queries, reframed LM prompts, and offline field fill.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createBlankYggdrasilLexicon,
  resetDefaultYggdrasilLexicon,
} from '../packages/core/dist/index.js';
import {
  learnUnknownConceptLoop,
} from '../packages/linguistics/dist/index.js';

function createTempServerEnv(prefix) {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;
  return tmpData;
}

test('Step 3.1: gatherInwardMentionsForTerm ranks exact cards first, uses link adjacency, handles multi-word, and bounds snippets', async () => {
  const tmpData = createTempServerEnv('odin-step3-gather-');
  const { gatherInwardMentionsForTerm, resetIngestSession } = await import('../apps/observatory/server.mjs').catch(async () => {
    const mod = await import('../apps/observatory/server.mjs');
    return mod;
  });
  resetIngestSession?.();

  try {
    const portCard = { nuid: 'LOC-OSSA', title: 'Port Ossa', deleted: false };
    const watchCard = {
      nuid: 'ORG-WATCH',
      title: 'Harbor Watch',
      deleted: false,
      content: 'Patrols carry a Velm Lantern along the fog breakwater every dusk.',
      aliases: ['Dock Guard'],
    };
    const lanternCard = {
      nuid: 'ITM-LANTERN',
      title: 'Velm Lantern',
      deleted: false,
      content: 'A brass storm lantern fueled by cold marsh distillate that burns blue in coastal fog. '.repeat(5),
      aliases: ['fog lamp'],
    };
    const world = {
      tick: 1,
      cards: new Map([
        ['ORG-WATCH', watchCard],
        ['ITM-LANTERN', lanternCard],
        ['LOC-OSSA', portCard],
      ]),
      links: [
        { id: 'lnk-1', sourceNuid: 'ITM-LANTERN', targetNuid: 'LOC-OSSA', relationshipType: 'crafted_in' },
        { id: 'lnk-2', sourceNuid: 'ORG-WATCH', targetNuid: 'ITM-LANTERN', relationshipType: 'carries' },
      ],
      memories: [
        { id: 'mem-1', summary: 'Logbook 4: Velm Lantern signals kept barges clear of the reef.' },
      ],
    };

    const mentions = gatherInwardMentionsForTerm(world, 'velm lantern', 'what is velm lantern?');
    assert.ok(mentions.length >= 2, 'Expected card + prose/memory mentions for multi-word phrase');
    assert.equal(mentions[0].sourceId, 'ITM-LANTERN', 'Exact card title match must rank first');
    assert.ok(mentions[0].snippet.length <= 220, 'Snippet must be bounded to <= 220 chars');
    assert.ok(
      mentions[0].relations.some((r) => r.includes('Port Ossa') && r.includes('crafted_in')),
      'Relations must include linked neighbor from adjacency map',
    );
    assert.ok(
      mentions.some((m) => m.sourceId === 'mem:mem-1'),
      'Memories mentioning term must be included',
    );
    assert.equal(
      mentions.some((m) => m.sourceId === 'whisper:context'),
      false,
      'Bare query echo extraContext must not pollute inwardMentions',
    );
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('Step 3.2: learnUnknownConceptLoop uses passage-grounded prompts, bounds size, distinguishes outside knowledge, and skips LM on exact card match', async () => {
  resetDefaultYggdrasilLexicon();
  const capturedPrompts = [];
  const mockLm = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    capturedPrompts.push(String(body.prompt ?? ''));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        response: JSON.stringify({
          pos: 'noun',
          hypernym: 'device',
          definition: 'A brass signaling instrument burned along foggy reefs to warn inbound vessels.',
          meronyms: ['wick', 'housing'],
          synonyms: [],
        }),
      }),
    );
  });

  try {
    await new Promise((r) => mockLm.listen(0, '127.0.0.1', r));
    const lmUrl = `http://127.0.0.1:${mockLm.address().port}/api/generate`;

    // A. Exact card mention resolves in-memory with ZERO LM calls
    const lexExact = createBlankYggdrasilLexicon();
    const exactRes = await learnUnknownConceptLoop('Brackwell', {
      inwardMentions: [
        {
          sourceId: 'LOC-BRACKWELL',
          title: 'Brackwell',
          snippet: 'Brackwell is a stone seawall settlement north of Port Ossa where ambergris lamps are cured.',
          relations: ['north_of Port Ossa'],
        },
      ],
      lexicon: lexExact,
      endpointUrl: lmUrl,
      stageOnly: true,
    });
    assert.equal(exactRes.mode, 'inward-memory');
    assert.equal(exactRes.groundedInVault, true);
    assert.equal(exactRes.knowledgeSource, 'vault_memory');
    assert.equal(capturedPrompts.length, 0, 'Exact coined card mention must not invoke LM');

    // B. Single unique relation + no copula across padded mentions -> reframed passage prompt (never bare dictionary), capped length
    const noisyMentions = Array.from({ length: 25 }, (_, i) => ({
      sourceId: `card:${i + 1}`,
      title: `Entry ${i + 1}`,
      snippet: `Note ${i + 1}: pilots carried a skrell near channel marker ${i + 1}. `.repeat(4),
      relations: ['near Marker'],
    }));
    const lexPass = createBlankYggdrasilLexicon();
    const passRes = await learnUnknownConceptLoop('skrell', {
      inwardMentions: noisyMentions,
      lexicon: lexPass,
      endpointUrl: lmUrl,
      stageOnly: true,
    });
    assert.equal(capturedPrompts.length, 1);
    assert.equal(/Define the English word/i.test(capturedPrompts[0]), false, 'Must NEVER use bare dictionary wording');
    assert.match(capturedPrompts[0], /Given these passages from Odin's memory, what is "skrell"\?/i);
    assert.match(capturedPrompts[0], /MEMORY PASSAGES:/);
    assert.ok(capturedPrompts[0].length <= 1800, `Prompt length ${capturedPrompts[0].length} must remain capped`);
    assert.equal(passRes.groundedInVault, true);
    assert.equal(passRes.knowledgeSource, 'vault_passages_lm');
    assert.ok((passRes.inwardMentionCount ?? 0) >= 1 && (passRes.inwardMentionCount ?? 0) <= 4);

    // C. Zero mentions -> explicitly marks outside knowledge (not vault evidence) & never bare dictionary wording
    const lexOutside = createBlankYggdrasilLexicon();
    const outRes = await learnUnknownConceptLoop('quorin', {
      inwardMentions: [],
      lexicon: lexOutside,
      endpointUrl: lmUrl,
      stageOnly: true,
    });
    assert.equal(capturedPrompts.length, 2);
    assert.equal(/Define the English word/i.test(capturedPrompts[1]), false);
    assert.match(capturedPrompts[1], /No vault memory passages mention "quorin"/i);
    assert.match(capturedPrompts[1], /outside-knowledge fallback \(not vault evidence\)/i);
    assert.equal(outRes.groundedInVault, false);
    assert.equal(outRes.knowledgeSource, 'outside_knowledge');
  } finally {
    mockLm.closeAllConnections?.();
    await new Promise((r) => mockLm.close(r));
    resetDefaultYggdrasilLexicon();
  }
});

test('Step 3.3: Observatory chat returns coined vault cards with 0 LM definition calls, preserves multi-word learn, /api/learn-concept gathers vault mentions on empty body, and offline field fill stages grounded value', async () => {
  const tmpData = createTempServerEnv('odin-step3-obs-');
  const lmCalls = [];
  const mockLm = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    lmCalls.push(body);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (body.format) {
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            pos: 'noun',
            hypernym: 'device',
            definition: 'A salt-encrusted signaling bell mounted on harbor buoys.',
            meronyms: ['clapper', 'hood'],
            synonyms: [],
          }),
        }),
      );
      return;
    }
    if (/Velm Lantern/i.test(String(body.prompt ?? ''))) {
      res.end(
        JSON.stringify({
          response: 'A Velm Lantern burns cold marsh oil to cut dense harbor fog.',
        }),
      );
      return;
    }
    res.end(
      JSON.stringify({
        response: 'Brackwell is the stone harbor town north of Port Ossa described in your vault.',
      }),
    );
  });

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((r) => mockLm.listen(0, '127.0.0.1', r));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const lmUrl = `http://127.0.0.1:${mockLm.address().port}/api/generate`;
    const base = `http://127.0.0.1:${server.address().port}`;

    const importRes = await fetch(`${base}/api/vault/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merge: false,
        snapshot: {
          version: 1,
          tick: 1,
          cards: [
            {
              id: 1,
              nuid: 'ODIN-LOC-BRACK-FE-SYD',
              title: 'Brackwell',
              sig: 'LOC',
              type: 'LOC',
              tags: ['harbor', 'town'],
              content: 'Brackwell is a stone harbor town built beside the salt marsh north of Port Ossa.',
              fields: { status: 'asserted', confidence_milli: '950' },
            },
            {
              id: 2,
              nuid: 'ODIN-ITM-VLNTR-FE-SYD',
              title: 'Velm Lantern',
              sig: 'ITM',
              type: 'ITM',
              tags: ['gear', 'light'],
              content: 'A Velm Lantern burns cold marsh oil to cut dense harbor fog.',
              fields: { status: 'asserted', confidence_milli: '940' },
            },
            {
              id: 3,
              nuid: 'ODIN-PER-ELENA-FE-SYD',
              title: 'Elena Vance',
              sig: 'PER',
              type: 'PER',
              tags: ['person'],
              content: 'Elena Vance is a harbor cartographer stationed inside Brackwell.',
              fields: { status: 'asserted', role: '[TBD]', confidence_milli: '930' },
            },
            {
              id: 4,
              nuid: 'ODIN-ORG-WATCH-FE-SYD',
              title: 'Harbor Watch',
              sig: 'ORG',
              type: 'ORG',
              tags: ['patrol'],
              content: 'The Harbor Watch inspects every skrell bell along the breakwater at dusk.',
              fields: { status: 'asserted', confidence_milli: '920' },
            },
          ],
          links: [
            {
              id: 'lnk-elena-brack',
              sourceNuid: 'ODIN-PER-ELENA-FE-SYD',
              targetNuid: 'ODIN-LOC-BRACK-FE-SYD',
              relationshipType: 'located_in',
              direction: 'forward',
              axis: 'spatial',
              isBidirectional: false,
            },
          ],
        },
      }),
    }).then((r) => r.json());
    assert.equal(importRes.ok, true);

    // 1. Seeded replay in odin-direct: "What is Brackwell?" returns card with 0 total LM calls
    const directCallsBefore = lmCalls.length;
    const directBrack = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is Brackwell?',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(lmCalls.length, directCallsBefore, 'odin-direct must make 0 LM calls');
    assert.equal(directBrack.abstained, false);
    assert.equal(directBrack.grounded, true);
    assert.equal(directBrack.focalNuid, 'ODIN-LOC-BRACK-FE-SYD');
    assert.match(directBrack.reply, /Brackwell/);
    assert.ok(Array.isArray(directBrack.cardEvidence) && directBrack.cardEvidence.length >= 1);

    // 2. Seeded replay in odin-plus-ai: coined single & multi-word cards trigger ZERO LM definition calls (body.format)
    const callsBeforePlusAi = lmCalls.length;
    const aiBrack = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is Brackwell?',
        backendMode: 'odin-plus-ai',
        loopbackUrl: lmUrl,
        autoLearn: true,
      }),
    }).then((r) => r.json());
    assert.equal(aiBrack.abstained, false);
    assert.equal(aiBrack.grounded, true);
    assert.equal(aiBrack.focalNuid, 'ODIN-LOC-BRACK-FE-SYD');
    assert.ok(aiBrack.cardEvidence.some((e) => e.sourceId === 'ODIN-LOC-BRACK-FE-SYD'));

    const aiMulti = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is a Velm Lantern?',
        backendMode: 'odin-plus-ai',
        loopbackUrl: lmUrl,
        autoLearn: true,
      }),
    }).then((r) => r.json());
    assert.equal(aiMulti.abstained, false);
    assert.equal(aiMulti.grounded, true);
    assert.equal(aiMulti.focalNuid, 'ODIN-ITM-VLNTR-FE-SYD');
    assert.ok(aiMulti.cardEvidence.some((e) => e.sourceId === 'ODIN-ITM-VLNTR-FE-SYD'));

    const defCallsOnCoined = lmCalls.slice(callsBeforePlusAi).filter((c) => Boolean(c.format));
    assert.equal(defCallsOnCoined.length, 0, 'Asking about coined vault cards must make ZERO LM definition calls');

    // 3. Explicit multi-word learn/define captures full phrase ("twilight ledger"), never truncating to first word
    const callsBeforeDefine = lmCalls.length;
    const defMulti = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'define twilight ledger',
        backendMode: 'odin-plus-ai',
        loopbackUrl: lmUrl,
      }),
    }).then((r) => r.json());
    assert.equal(defMulti.learnedConcept?.term, 'twilight ledger');
    const defMultiCall = lmCalls.slice(callsBeforeDefine).find((c) => Boolean(c.format));
    assert.ok(defMultiCall, 'Expected LM definition call for unseeded twilight ledger');
    assert.match(String(defMultiCall.prompt), /"twilight ledger"/i);

    // 4. POST /api/learn-concept with empty contextProse still gathers vault mentions for "skrell"
    const callsBeforeLearnApi = lmCalls.length;
    const learnApiRes = await fetch(`${base}/api/learn-concept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        term: 'skrell',
        loopbackUrl: lmUrl,
      }),
    }).then((r) => r.json());
    assert.ok(learnApiRes.inwardMentionsCount >= 1, '/api/learn-concept must gather vault mentions when contextProse is omitted');
    assert.ok(learnApiRes.inwardMentionIds.includes('ODIN-ORG-WATCH-FE-SYD'));
    const learnApiPrompt = String(lmCalls.slice(callsBeforeLearnApi)[0]?.prompt ?? '');
    assert.equal(/Define the English word/i.test(learnApiPrompt), false);
    assert.match(learnApiPrompt, /MEMORY PASSAGES:/);
    assert.match(learnApiPrompt, /ODIN-ORG-WATCH-FE-SYD/);

    // 5. Offline field fill with NO LM connected stages grounded value from Odin's own card evidence
    const scanRes = await fetch(`${base}/api/whispers/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sources: ['missing_sig_fields', 'tbd_fields'],
        targetNuid: 'ODIN-PER-ELENA-FE-SYD',
      }),
    }).then((r) => r.json());
    const whispersList = await fetch(`${base}/api/whispers`).then((r) => r.json());
    const elenaWhisper = (whispersList.whispers ?? []).find(
      (w) => w.targetNuid === 'ODIN-PER-ELENA-FE-SYD' && (w.kind === 'tbd_field' || w.kind === 'missing_sig_field'),
    );
    assert.ok(elenaWhisper, `Expected missing_sig_field/tbd_field whisper on Elena Vance from scan: ${JSON.stringify(scanRes)}`);
    const wid = elenaWhisper.id;
    const resolveOffline = await fetch(`${base}/api/whispers/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        whisperId: wid,
      }),
    }).then((r) => r.json());
    assert.equal(resolveOffline.ok, true, `Expected offline field fill to stage a value, got: ${JSON.stringify(resolveOffline)}`);
    assert.equal(resolveOffline.results[0].status, 'staged_for_review');
    assert.ok(resolveOffline.results[0].suggestedValue, 'Offline field fill result must include suggestedValue');

    const whispersAfter = await fetch(`${base}/api/whispers`).then((r) => r.json());
    const staged = (whispersAfter.whispers ?? []).find((w) => w.id === wid)?.stagedProposal;
    assert.equal(staged?.mode, 'inward-memory');
    assert.ok(staged?.proposal?.suggestedValue, 'Staged proposal must carry suggestedValue');
    assert.ok(staged?.proposal?.evidenceQuote, 'Staged proposal must carry verbatim evidenceQuote');
    assert.match(staged.proposal.suggestedValue, /harbor cartographer|Brackwell/i);
  } finally {
    server.closeAllConnections?.();
    mockLm.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    await new Promise((r) => mockLm.close(r));
    resetDefaultYggdrasilLexicon();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
