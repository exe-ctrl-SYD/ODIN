// @target: /scripts/mcp-session-honesty.test.mjs | @lang: javascript | @theory: Neuro-Cognitive Verification
// @intent: Regression checks for MCP undo-after-restart, honest undo/MCTS/diffusion reports, caller provenance, stable canon content hash, and opt-in training capture.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createEngine } from '../packages/core/dist/index.js';
import {
  hashWorldVaultContent,
  loadWorldVaultFromDisk,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  canAttachObservatoryMcpBridge,
  createHeadlessOdinSession,
  createOdinMcpServer,
  createSecurityConfigFromEnv,
} from '../packages/mcp/dist/index.js';

function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

function liveCards(session) {
  return [...session.getWorld().cards.values()].filter((c) => c && !c.deleted);
}

function openSession(dataRootDir, security = {}) {
  const session = createHeadlessOdinSession({
    dataRootDir,
    skipLockfile: true,
    security: {
      maxRole: 'creator',
      readOnly: false,
      profile: 'full',
      ...security,
    },
  });
  return { session, mcp: createOdinMcpServer(session) };
}

test('canon file hash ignores savedAt and is stable when content is unchanged', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'caller',
    card: {
      nuid: 'ODIN-CPT-WOLF-FE-MCP',
      title: 'Wolf',
      sig: 'CPT',
      type: 'CPT',
      content: 'A wolf.',
    },
  });
  const world = engine.store.getWorld('default');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-vault-hash-'));
  const vaultPath = path.join(dir, 'vault.json');
  saveWorldVaultToDisk(vaultPath, world);
  const first = fs.readFileSync(vaultPath);
  saveWorldVaultToDisk(vaultPath, world);
  const second = fs.readFileSync(vaultPath);
  assert.equal(first.equals(second), true);

  const loaded = loadWorldVaultFromDisk(vaultPath);
  const contentHash = hashWorldVaultContent(loaded);
  assert.equal(hashWorldVaultContent({ ...loaded, savedAt: '1999-01-01T00:00:00.000Z' }), contentHash);

  const wolf = world.cards.get('ODIN-CPT-WOLF-FE-MCP');
  wolf.title = 'House';
  saveWorldVaultToDisk(vaultPath, world);
  const changed = loadWorldVaultFromDisk(vaultPath);
  assert.notEqual(hashWorldVaultContent(changed), contentHash);
  assert.equal(fs.readFileSync(vaultPath).equals(first), false);
});

test('MCP caller writes are stamped as the caller, and a named observer is recorded', async () => {
  const savedObserver = process.env.ODIN_MCP_OBSERVER;
  delete process.env.ODIN_MCP_OBSERVER;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-caller-'));
  const { session, mcp } = openSession(dir);
  try {
    const wolf = await callTool(mcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Wolf',
      batchId: 'caller-cards',
    });
    assert.equal(wolf.result.structuredContent.ok, true);
    const wolfCard = liveCards(session).find((c) => c.title === 'Wolf');
    assert.equal(wolfCard.fields.mcp_provenance_actor, 'mcp:caller');

    const house = await callTool(mcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'House',
      batchId: 'caller-cards',
      asObserver: 'ada',
    });
    assert.equal(house.result.structuredContent.ok, true);
    const houseCard = liveCards(session).find((c) => c.title === 'House');
    assert.equal(houseCard.fields.mcp_provenance_actor, 'mcp:ada');
  } finally {
    session.close();
    if (savedObserver === undefined) delete process.env.ODIN_MCP_OBSERVER;
    else process.env.ODIN_MCP_OBSERVER = savedObserver;
  }
});

test('training capture is off until turned on, and the Observatory plug does not require it', async () => {
  const savedOut = process.env.ODIN_CRUCIBLE_OPT_OUT;
  const savedIn = process.env.ODIN_CRUCIBLE_OPT_IN;
  const savedObserver = process.env.ODIN_MCP_OBSERVER;
  delete process.env.ODIN_CRUCIBLE_OPT_OUT;
  delete process.env.ODIN_CRUCIBLE_OPT_IN;
  delete process.env.ODIN_MCP_OBSERVER;
  try {
    const defaults = createSecurityConfigFromEnv();
    assert.equal(defaults.crucibleOptOut, true);
    assert.equal(defaults.defaultObserver, 'caller');
    assert.equal(canAttachObservatoryMcpBridge(defaults, false), true);

    const optedIn = createSecurityConfigFromEnv({ crucibleOptOut: false });
    assert.equal(optedIn.crucibleOptOut, false);
    assert.equal(canAttachObservatoryMcpBridge({ ...defaults, crucibleOptOut: true }, false), true);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-capture-'));
    fs.writeFileSync(
      path.join(dir, 'odin-crucible-sovereignty.json'),
      JSON.stringify({ optOut: false }),
      'utf8',
    );
    const legacy = openSession(dir);
    try {
      assert.equal(legacy.session.crucible.getSovereigntySnapshot().optOut, true);
      const wrote = await callTool(legacy.mcp, 1, 'odin_mimir', {
        action: 'upsert_card',
        title: 'Ann',
        batchId: 'capture-off',
      });
      assert.equal(wrote.result.structuredContent.ok, true);
      assert.equal(fs.existsSync(path.join(dir, 'crucible-staging.local.jsonl')), false);
    } finally {
      legacy.session.close();
    }

    fs.writeFileSync(
      path.join(dir, 'odin-crucible-sovereignty.json'),
      JSON.stringify({ optOut: false, captureOptIn: true }),
      'utf8',
    );
    const remembered = openSession(dir);
    try {
      assert.equal(remembered.session.crucible.getSovereigntySnapshot().optOut, false);
    } finally {
      remembered.session.close();
    }

    const explicit = openSession(dir, { crucibleOptOut: false });
    try {
      const wrote = await callTool(explicit.mcp, 2, 'odin_mimir', {
        action: 'upsert_card',
        title: 'Ben',
        batchId: 'capture-on',
      });
      assert.equal(wrote.result.structuredContent.ok, true);
      assert.equal(fs.existsSync(path.join(dir, 'crucible-staging.local.jsonl')), true);
    } finally {
      explicit.session.close();
    }
  } finally {
    if (savedOut === undefined) delete process.env.ODIN_CRUCIBLE_OPT_OUT;
    else process.env.ODIN_CRUCIBLE_OPT_OUT = savedOut;
    if (savedIn === undefined) delete process.env.ODIN_CRUCIBLE_OPT_IN;
    else process.env.ODIN_CRUCIBLE_OPT_IN = savedIn;
    if (savedObserver === undefined) delete process.env.ODIN_MCP_OBSERVER;
    else process.env.ODIN_MCP_OBSERVER = savedObserver;
  }
});

test('mcts_search and influence_diffuse do not report success when they did not run', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-solver-'));
  const { session, mcp } = openSession(dir, { crucibleOptOut: true });
  try {
    await callTool(mcp, 1, 'odin_mimir', { action: 'upsert_card', title: 'Wolf', batchId: 'solver-cards' });
    const mcts = await callTool(mcp, 2, 'odin_solver', { action: 'mcts_search', iterations: 8 });
    assert.equal(mcts.result.isError, true);
    assert.equal(mcts.result.structuredContent.ok, false);
    assert.equal(mcts.result.structuredContent.mcts.iterationsRun, 0);
    const mctsText = mcts.result.content[0].text;
    assert.equal(mctsText.includes('hold'), false);
    assert.match(mctsText, /iterations=0/);

    const missing = await callTool(mcp, 3, 'odin_solver', { action: 'influence_diffuse' });
    assert.equal(missing.result.isError, true);
    assert.equal(missing.result.structuredContent.warning, 'missing_seed');
    assert.equal(missing.result.structuredContent.topNodes, undefined);

    const unknown = await callTool(mcp, 4, 'odin_solver', {
      action: 'influence_diffuse',
      queryTarget: 'No Such Card',
    });
    assert.equal(unknown.result.isError, true);
    assert.equal(unknown.result.structuredContent.warning, 'seed_not_found');
    assert.match(unknown.result.content[0].text, /not started from the root/);

    const seeded = await callTool(mcp, 5, 'odin_solver', {
      action: 'influence_diffuse',
      queryTarget: 'Wolf',
    });
    assert.equal(seeded.result.structuredContent.ok, true);
    assert.equal(seeded.result.structuredContent.warning, undefined);
    assert.equal(seeded.result.isError, undefined);
  } finally {
    session.close();
  }
});

test('undo after a restart removes the new batch and leaves the earlier cards', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-undo-'));
  const first = openSession(dir, { crucibleOptOut: true });
  try {
    const ann = await callTool(first.mcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Ann',
      batchId: 'cards-before',
    });
    const ben = await callTool(first.mcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Ben',
      batchId: 'cards-before',
    });
    assert.equal(ann.result.structuredContent.ok, true);
    assert.equal(ben.result.structuredContent.ok, true);
  } finally {
    first.session.close();
  }

  const second = openSession(dir, { crucibleOptOut: true });
  try {
    const world = second.session.getWorld();
    const beforeIds = new Set(world.changes.map((c) => c.changeId));
    const beforeMax = world.changes.reduce((max, c) => (c.seq > max ? c.seq : max), 0);
    assert.ok(beforeIds.has('chg-1'));

    const linkA = await callTool(second.mcp, 3, 'odin_mimir', {
      action: 'link',
      title: 'Ann',
      targetEntity: 'Ben',
      relation: 'knows',
      batchId: 'after-restart-links',
    });
    const linkB = await callTool(second.mcp, 4, 'odin_mimir', {
      action: 'link',
      title: 'Ben',
      targetEntity: 'Ann',
      relation: 'knows',
      batchId: 'after-restart-links',
    });
    assert.equal(linkA.result.structuredContent.ok, true);
    assert.equal(linkB.result.structuredContent.ok, true);
    const linkChanges = world.changes.filter((c) => c.batchId === 'after-restart-links' && c.status === 'active');
    assert.equal(linkChanges.length, 2);
    for (const change of linkChanges) {
      assert.equal(beforeIds.has(change.changeId), false);
      assert.ok(change.seq > beforeMax);
    }
    const relationLinks = () =>
      world.links.filter((l) => l.relationshipType === 'knows');
    assert.equal(relationLinks().length, 2);

    const undone = await callTool(second.mcp, 5, 'odin_mimir', {
      action: 'undo',
      batchId: 'after-restart-links',
    });
    assert.equal(undone.result.structuredContent.ok, true);
    assert.match(undone.result.content[0].text, /Undid 2 change\(s\) for "after-restart-links"/);
    assert.equal(relationLinks().length, 0);
    const titles = liveCards(second.session).map((c) => c.title);
    assert.ok(titles.includes('Ann'));
    assert.ok(titles.includes('Ben'));

    const missing = await callTool(second.mcp, 6, 'odin_mimir', {
      action: 'undo',
      batchId: 'missing-batch',
    });
    assert.equal(missing.result.structuredContent.ok, false);
    assert.equal(missing.result.content[0].text.includes('Undid '), false);
    assert.ok(liveCards(second.session).some((c) => c.title === 'Ann'));
  } finally {
    second.session.close();
  }
});

test('a batch saved before restart still undoes, and a reused change number is refused', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-undo-prior-'));
  const first = openSession(dir, { crucibleOptOut: true });
  try {
    await callTool(first.mcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Wolf',
      batchId: 'cards-before',
    });
    await callTool(first.mcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'House',
      batchId: 'cards-before',
    });
  } finally {
    first.session.close();
  }

  const prior = openSession(dir, { crucibleOptOut: true });
  try {
    const undone = await callTool(prior.mcp, 3, 'odin_mimir', {
      action: 'undo',
      batchId: 'cards-before',
    });
    assert.equal(undone.result.structuredContent.ok, true);
    assert.match(undone.result.content[0].text, /Undid /);
    const titles = liveCards(prior.session).map((c) => c.title);
    assert.equal(titles.includes('Wolf'), false);
    assert.equal(titles.includes('House'), false);
  } finally {
    prior.session.close();
  }

  const plantedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-undo-collide-'));
  const planted = openSession(plantedDir, { crucibleOptOut: true });
  try {
    await callTool(planted.mcp, 1, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Ann',
      batchId: 'cards-before',
    });
    await callTool(planted.mcp, 2, 'odin_mimir', {
      action: 'upsert_card',
      title: 'Ben',
      batchId: 'cards-before',
    });
    await callTool(planted.mcp, 3, 'odin_mimir', {
      action: 'link',
      title: 'Ann',
      targetEntity: 'Ben',
      relation: 'near',
      batchId: 'planted-links',
    });
    await callTool(planted.mcp, 4, 'odin_mimir', {
      action: 'link',
      title: 'Ben',
      targetEntity: 'Ann',
      relation: 'near',
      batchId: 'planted-links',
    });
  } finally {
    planted.session.close();
  }

  const vaultPath = path.join(plantedDir, 'odin-personal-vault.json');
  const vault = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
  const cardChanges = vault.recentChanges.filter((c) => c.batchId === 'cards-before');
  const linkChanges = vault.recentChanges.filter((c) => c.batchId === 'planted-links');
  assert.ok(cardChanges.length >= linkChanges.length);
  assert.ok(linkChanges.length >= 2);
  for (let i = 0; i < linkChanges.length; i += 1) {
    linkChanges[i].changeId = cardChanges[i].changeId;
    linkChanges[i].seq = cardChanges[i].seq;
  }
  fs.writeFileSync(vaultPath, JSON.stringify(vault, null, 2), 'utf8');

  const collided = openSession(plantedDir, { crucibleOptOut: true });
  try {
    const world = collided.session.getWorld();
    const undone = await callTool(collided.mcp, 5, 'odin_mimir', {
      action: 'undo',
      batchId: 'planted-links',
    });
    assert.equal(undone.result.structuredContent.ok, true, undone.result.content[0].text);
    assert.equal(world.links.filter((l) => l.relationshipType === 'near').length, 0);
    const titles = liveCards(collided.session).map((c) => c.title);
    assert.ok(titles.includes('Ann'), undone.result.content[0].text);
    assert.ok(titles.includes('Ben'));

    const ambiguous = await callTool(collided.mcp, 6, 'odin_mimir', {
      action: 'undo',
      batchId: 'chg-1',
    });
    assert.equal(ambiguous.result.structuredContent.ok, false);
    assert.equal(ambiguous.result.structuredContent.error, 'ambiguous_change_id');
    assert.equal(ambiguous.result.content[0].text.includes('Undid '), false);
    assert.ok(liveCards(collided.session).some((c) => c.title === 'Ann'));
  } finally {
    collided.session.close();
  }
});
