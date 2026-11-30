import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { resetDefaultYggdrasilLexicon } from '../packages/core/dist/index.js';

test('Observatory /api/chat sprint regression & Huginn/Mimir/Norn/Valkyrie/Whisper tool suite', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-chat-tools-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;

  let forceIdentityBleed = false;
  let forceConceptDrift = false;
  const mockLm = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (body.format) {
      if (/murder mystery/i.test(body.prompt)) {
        res.end(
          JSON.stringify({
            response: JSON.stringify({
              hypernym: 'story',
              definition: 'A fictional crime puzzle centered on investigating an unlawful killing.',
              components: ['murder', 'mystery'],
              synonyms: [],
            }),
          }),
        );
        return;
      }
      res.end(
        JSON.stringify({
          response: JSON.stringify({
            pos: 'noun',
            hypernym: 'entity',
            definition: 'A general concept learned during conversation.',
            meronyms: [],
            synonyms: [],
          }),
        }),
      );
      return;
    }
    if (forceIdentityBleed) {
      res.end(JSON.stringify({ response: 'Yes, my name is Damean. I am Odin.' }));
      return;
    }
    if (forceConceptDrift) {
      res.end(JSON.stringify({ response: "It involves taking another person's property in a serious manner." }));
      return;
    }
    res.end(JSON.stringify({ response: 'Hello Damean! I am Odin, and he/she can help inspect your vault.' }));
  });

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  try {
    await new Promise((resolve) => mockLm.listen(0, '127.0.0.1', resolve));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const lmUrl = `http://127.0.0.1:${mockLm.address().port}/api/generate`;
    const base = `http://127.0.0.1:${server.address().port}`;

    await fetch(`${base}/api/vault/import`, {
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
              nuid: 'ODIN-CPT-ORBIT-FE-SYD',
              title: 'Orbital Cavity',
              sig: 'CPT',
              type: 'CPT',
              tags: ['anatomy'],
              content: 'The Orbital Cavity protects the optic globe.',
              fields: { status: 'asserted', confidence_milli: '940' },
            },
          ],
          links: [],
          whispers: [
            {
              id: 'whisper:lex:sleuth',
              message: '[LEXICAL_GAP] term="sleuth" | question="Define sleuth for Yggdrasil" | source="chat"',
              actor: 'creator:odin',
              tick: 1,
              dismissed: false,
            },
          ],
        },
      }),
    });

    // A. Introduction sets profile and catches identity bleed
    forceIdentityBleed = true;
    const introRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'hello, Odin my name is Damean.',
        backendMode: 'odin-plus-ai',
        loopbackUrl: lmUrl,
      }),
    }).then((r) => r.json());
    assert.equal(introRes.abstained, false);
    assert.equal(introRes.userProfile?.name, 'Damean');
    assert.equal(introRes.fallbackReason, 'identity_bleed');
    assert.match(introRes.reply, /Damean/);
    forceIdentityBleed = false;

    // B. Pronouns update rewrites he/she -> he
    const pronRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'damean is a male if that helps. pronouns are he/him',
        backendMode: 'odin-plus-ai',
        loopbackUrl: lmUrl,
      }),
    }).then((r) => r.json());
    assert.equal(pronRes.abstained, false);
    assert.equal(pronRes.userProfile?.pronouns, 'he/him');
    assert.equal(pronRes.reply.includes('he/she'), false);

    // C. Correction does NOT abstain and does NOT learn kinda/thing/together/mystrious
    const corrRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'kinda murder is one thing and mystery is another, together its a murder under a mystrious circumstance',
        backendMode: 'odin-plus-ai',
        loopbackUrl: lmUrl,
      }),
    }).then((r) => r.json());
    assert.equal(corrRes.abstained, false);
    assert.equal(
      corrRes.autoLearnedConcepts.some((c) => ['kinda', 'thing', 'together', 'mystrious'].includes(c.term)),
      false,
    );

    // D. Concept query catches 0.5B gloss drift and falls back to verified gloss
    forceConceptDrift = true;
    const conceptRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'do you know what a murder mystery is?',
        backendMode: 'odin-plus-ai',
        loopbackUrl: lmUrl,
      }),
    }).then((r) => r.json());
    assert.equal(conceptRes.abstained, false);
    assert.equal(conceptRes.fallbackReason, 'concept_gloss_drift');
    assert.match(conceptRes.reply, /unlawful killing/i);
    forceConceptDrift = false;

    // E. Learning agenda tool lists pending whispers without CONCEPT: IDs
    const agendaRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'can you tell me what you want to learn?',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(agendaRes.toolResult?.tool, 'learning_agenda');
    assert.match(agendaRes.reply, /sleuth/);
    assert.equal(agendaRes.reply.includes('CONCEPT:'), false);

    // F. Mimir create card, link, Huginn parents/path, Norn plan, Valkyrie dry-run, and Undo
    const createRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'create a card for Secret Passage: Hidden behind the library bookcase',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(createRes.toolResult?.tool, 'mimir_create_card');
    assert.equal(createRes.toolResult?.mutated, true);

    const linkRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'link Secret Passage to Orbital Cavity as leads_to',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(linkRes.toolResult?.tool, 'mimir_create_link');
    assert.equal(linkRes.toolResult?.mutated, true);

    const pathRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'path from Secret Passage to Orbital Cavity',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(pathRes.toolResult?.tool, 'huginn_path');
    assert.match(pathRes.reply, /leads_to/);

    const parentsRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'neighbors of Secret Passage',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(parentsRes.toolResult?.tool, 'huginn_parents');
    assert.match(parentsRes.reply, /Orbital Cavity/);

    const nornRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'what is your plan?',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(nornRes.toolResult?.tool, 'norn_plan');
    assert.equal(nornRes.toolResult?.ok, true);

    const valkRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'run a valkyrie check on Secret Passage',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(valkRes.toolResult?.tool, 'valkyrie_fork');
    assert.equal(valkRes.toolResult?.data?.dryRun, true);
    assert.equal(valkRes.toolResult?.mutated, false);

    const undoRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'undo last change',
        backendMode: 'odin-direct',
      }),
    }).then((r) => r.json());
    assert.equal(undoRes.toolResult?.tool, 'mimir_undo');
    assert.equal(undoRes.toolResult?.mutated, true);
  } finally {
    server.closeAllConnections?.();
    mockLm.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => mockLm.close(resolve));
    resetDefaultYggdrasilLexicon();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
