// @target: /scripts/mcp-ingest-lookup.test.mjs | @lang: javascript | @theory: Neuro-Cognitive Verification
// @intent: Regression checks for passage ingest, later mentions, narrator binding, ranked search, question-shaped context, staged Sleep, and undo rollback.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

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

function liveCards(session) {
  return [...session.getWorld().cards.values()].filter((c) => c && !c.deleted);
}

function titlesOf(session) {
  return liveCards(session).map((c) => c.title);
}

test('ingest stores the passage, records mentions, stubs a far end, and skips verbs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-ingest-'));
  const { session, mcp } = openSession(dir);
  try {
    const first = await callTool(mcp, 1, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'harbor-log',
      prose: 'I am Lina. I keep a tidy chart table. Lina carries the cedar box.',
    });
    const body = first.result.structuredContent;
    assert.equal(body.ok, true);
    assert.ok(body.createdLinks > 0, 'a passage mention or triple must create a link');
    const passage = liveCards(session).find((c) => c.nuid === body.passageNuid);
    assert.ok(passage);
    assert.match(passage.content, /I am Lina/);
    assert.match(passage.content, /cedar box/);
    assert.equal(passage.fields.source_title, 'harbor-log');
    assert.equal(passage.fields.narrator_name, undefined);
    assert.equal(passage.fields.narrator_basis, undefined);
    assert.equal(body.narrator.name, 'Lina');
    assert.equal(body.narrator.reading.boundName, 'Lina');
    assert.equal(body.narrator.reading.status, 'bound');
    assert.equal(body.narrator.reading.canonWrite, false);
    assert.equal(body.narrator.reading.undoable, true);
    assert.equal(session.getNarratorReadingStore().getActive('harbor-log')?.boundName, 'Lina');

    const lina = liveCards(session).find((c) => c.title === 'Lina');
    assert.ok(lina, 'a self-introduction creates the narrator card');
    assert.match(String(lina.fields.mention_log), /harbor-log\tI am Lina/);
    assert.match(String(lina.fields.mention_log), /I keep a tidy chart table/);
    assert.equal(titlesOf(session).some((title) => title.toLowerCase() === 'keep'), false);
    assert.ok(
      session.getWorld().links.some((link) => link.sourceNuid === lina.nuid && link.relationshipType === 'mentioned_in' && link.targetNuid === passage.nuid),
    );
    assert.ok(body.narrator.limits.length >= 4);

    const relation = session.getWorld().links.find((link) => link.relationshipType !== 'mentioned_in' && link.sourceNuid === lina.nuid);
    assert.ok(relation, 'a triple whose far end was not a card still creates a link');
    const far = liveCards(session).find((c) => c.nuid === relation.targetNuid);
    assert.ok(far);
    assert.match(String(far.fields.provenance_sentence ?? far.content), /cedar box/);

    const second = await callTool(mcp, 2, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'harbor-log',
      prose: 'I locked the chart table before dusk.',
    });
    assert.equal(second.result.structuredContent.ok, true);
    assert.equal(second.result.structuredContent.narrator.name, 'Lina');
    assert.equal(second.result.structuredContent.narrator.basis, 'same-source');
    const linaAfter = liveCards(session).find((c) => c.title === 'Lina');
    assert.match(String(linaAfter.fields.mention_log), /harbor-log\tI locked the chart table before dusk/);
    const later = liveCards(session).find((c) => c.nuid === second.result.structuredContent.passageNuid);
    assert.match(later.content, /I locked the chart table before dusk/);

    const other = await callTool(mcp, 3, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'market-slip',
      prose: 'I walked the empty stall. I am not the keeper.',
    });
    assert.equal(other.result.structuredContent.narrator.name, null);
    assert.equal(titlesOf(session).includes('I'), false);
    assert.equal(String(linaAfter.fields.mention_log).includes('empty stall'), false);
  } finally {
    session.close();
  }
});

test('huginn ranks meaningful words and still offers an exact phrase', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-search-'));
  const { session, mcp } = openSession(dir);
  try {
    await callTool(mcp, 1, 'odin_mimir', { action: 'upsert_card', title: 'Brother', batchId: 'decoy' });
    await callTool(mcp, 2, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'harbor-log',
      prose: 'I am Lina. The brass bell sits by the chart table.',
    });
    const question = 'Where is the brass bell kept?';
    const ranked = await callTool(mcp, 3, 'odin_huginn', { action: 'search', query: question });
    const rankedBody = ranked.result.structuredContent;
    assert.equal(rankedBody.ok, true);
    assert.ok(rankedBody.count > 0, 'a full question must match its meaningful words');
    assert.equal(rankedBody.lids[0].title.includes('harbor-log') || rankedBody.lids.some((lid) => String(lid.title).includes('harbor-log')), true);
    const topTitle = rankedBody.lids[0].title;
    assert.notEqual(topTitle, 'Brother');

    const exact = await callTool(mcp, 4, 'odin_huginn', { action: 'search', query: question, exact: true });
    assert.equal(exact.result.structuredContent.count, 0);

    const phrase = await callTool(mcp, 5, 'odin_huginn', {
      action: 'search',
      query: '"brass bell sits by the chart table"',
    });
    assert.ok(phrase.result.structuredContent.count >= 1);
  } finally {
    session.close();
  }
});

test('muninn context for a question uses the stored passage instead of an unrelated card', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-muninn-'));
  const { session, mcp } = openSession(dir);
  try {
    await callTool(mcp, 1, 'odin_mimir', { action: 'upsert_card', title: 'Brother', batchId: 'decoy' });
    await callTool(mcp, 2, 'odin_yggdrasil', {
      action: 'ingest',
      sourceTitle: 'harbor-log',
      prose: 'I am Lina. The brass bell sits by the chart table.',
    });
    const ctx = await callTool(mcp, 3, 'odin_muninn', {
      action: 'context',
      query: 'Where is the brass bell kept?',
    });
    const body = ctx.result.structuredContent;
    assert.equal(body.ok, true);
    assert.notEqual(body.focalTitle, 'Brother');
    assert.match(ctx.result.content[0].text, /brass bell sits by the chart table/);
  } finally {
    session.close();
  }
});

test('sleep stages proposals and writes them only when accepted', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-sleep-stage-'));
  const { session, mcp } = openSession(dir);
  try {
    const engine = session.getEngine();
    engine.commands.card.create({
      actor: 'tester',
      batchId: 'sleep-cards',
      card: {
        nuid: 'ODIN-CPT-LANTERN-A-FE-MCP',
        title: 'Lantern',
        sig: 'CPT',
        type: 'CPT',
        content: 'A brass lantern.',
        tags: ['yggdrasil-ingested'],
        fields: { summary: 'A brass lantern.', merge_candidates: 'Harbor Lantern' },
      },
    });
    engine.commands.card.create({
      actor: 'tester',
      batchId: 'sleep-cards',
      card: {
        nuid: 'ODIN-CPT-LANTERN-B-FE-MCP',
        title: 'Harbor Lantern',
        sig: 'CPT',
        type: 'CPT',
        content: 'The harbor lantern.',
        tags: ['yggdrasil-ingested'],
        fields: { summary: 'The harbor lantern.' },
      },
    });
    const beforeLinks = session.getWorld().links.length;
    const staged = await callTool(mcp, 1, 'odin_crucible', {
      action: 'sleep_step',
      background: false,
      fullScan: true,
    });
    const stagedBody = staged.result.structuredContent;
    assert.equal(stagedBody.ok, true);
    assert.equal(stagedBody.committed, false);
    assert.equal(stagedBody.appliedCount, 0);
    assert.ok(stagedBody.stagedCount > 0, 'Sleep should stage at least one proposal');
    assert.equal(session.getWorld().links.length, beforeLinks);
    const lantern = session.getWorld().cards.get('ODIN-CPT-LANTERN-A-FE-MCP');
    assert.notEqual(String(lantern.fields.status ?? ''), 'cold');

    const refused = await callTool(mcp, 2, 'odin_crucible', { action: 'sleep_accept', background: false });
    assert.equal(refused.result.structuredContent.ok, true);
    assert.ok(refused.result.structuredContent.appliedCount > 0);
  } finally {
    session.close();
  }
});

test('a failed undo after-check restores the vault to its pre-undo state', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-undo-rollback-'));
  const opened = openSession(dir);
  try {
    await callTool(opened.mcp, 1, 'odin_mimir', { action: 'upsert_card', title: 'Ada', batchId: 'people' });
    await callTool(opened.mcp, 2, 'odin_mimir', { action: 'upsert_card', title: 'Bea', batchId: 'people' });
    const linked = await callTool(opened.mcp, 3, 'odin_mimir', {
      action: 'link',
      title: 'Ada',
      targetEntity: 'Bea',
      relation: 'meets',
      batchId: 'meet-once',
    });
    assert.equal(linked.result.structuredContent.ok, true);
    const world = opened.session.getWorld();
    const original = world.links.find((link) => link.relationshipType === 'meets');
    assert.ok(original);
    world.links.push({ ...original });
    const meets = () => world.links.filter((link) => link.relationshipType === 'meets');
    const fingerprint = {
      titles: titlesOf(opened.session).sort(),
      linkIds: world.links.map((link) => link.id),
      meets: meets().length,
      active: world.changes.filter((change) => change.batchId === 'meet-once' && change.status === 'active').length,
    };
    assert.equal(fingerprint.meets, 2);
    assert.equal(fingerprint.active, 1);

    const undone = await callTool(opened.mcp, 4, 'odin_mimir', { action: 'undo', batchId: 'meet-once' });
    assert.equal(undone.result.structuredContent.ok, false);
    assert.equal(undone.result.structuredContent.error, 'undo_not_applied');
    assert.match(undone.result.content[0].text, /did not remove/);
    const after = opened.session.getWorld();
    assert.deepEqual(titlesOf(opened.session).sort(), fingerprint.titles);
    assert.deepEqual(after.links.map((link) => link.id), fingerprint.linkIds);
    assert.equal(after.links.filter((link) => link.relationshipType === 'meets').length, fingerprint.meets);
    assert.equal(after.changes.filter((change) => change.batchId === 'meet-once' && change.status === 'active').length, 1);
  } finally {
    opened.session.close();
  }

  const reloaded = openSession(dir);
  try {
    const world = reloaded.session.getWorld();
    assert.equal(world.links.filter((link) => link.relationshipType === 'meets').length, 2);
    assert.equal(world.changes.filter((change) => change.batchId === 'meet-once' && change.status === 'active').length, 1);
    assert.ok(liveCards(reloaded.session).some((card) => card.title === 'Ada'));
    assert.ok(liveCards(reloaded.session).some((card) => card.title === 'Bea'));
  } finally {
    reloaded.session.close();
  }
});
