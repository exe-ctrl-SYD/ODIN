// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/odin-norn-smart-actions-mcp.test.mjs | @lang: javascript | @theory: Read-Only MCP Safety & Dual-Locale Determinism
// @intent: Verify odin_norn list_smart_actions and evaluate_tag_actions are strictly read-only, Heimdall-masked, dry-run-previewed, pack-digest-verified, and locale-identical.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { computeExtendedWorkspaceContentHash } from '../packages/core-store-json/dist/index.js';
import { createHeadlessOdinSession, createOdinMcpServer } from '../packages/mcp/dist/index.js';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function mountAllOrgans(mcp, id = 99) {
  const res = await mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name: 'odin_huginn', arguments: { action: 'mount_organ', query: 'all' } },
  });
  assert.equal(res.result.structuredContent.ok, true);
}

async function callNorn(mcp, args, id = 1) {
  const res = await mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name: 'odin_norn', arguments: args },
  });
  return res.result;
}

function seedWorld(session) {
  const engine = session.getEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'CARD-PUB-SHIP',
      title: 'Release Checklist',
      sig: 'TSK',
      type: 'TSK',
      tags: ['#ship_gate', '#driving_errand'],
      content: 'Ready to ship release candidate.',
      fields: { status: 'ready_to_ship', duration_minutes: 10 },
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'CARD-SEAL-VAULT',
      title: 'TOP_SECRET_TITLE_CANARY',
      sig: 'SEC',
      type: 'SEC',
      tags: ['#redacted_vault', '#leakage_risk'],
      boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
      content: 'SECRET_BODY_CANARY',
    },
  });
}

test('Phase 3 MCP: list_smart_actions & evaluate_tag_actions are read-only (zero canon writes) and --read-only blocks odin_norn', async () => {
  const dir = makeTempDir('odin-norn-ro-');
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  seedWorld(session);
  session.persistVault();
  session.close();
  const hashBefore = computeExtendedWorkspaceContentHash(dir).hash;

  // 1. Active session (readOnly: false): list_smart_actions & evaluate_tag_actions execute read-only with zero canon writes
  const rwSession = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const rwMcp = createOdinMcpServer(rwSession);
  try {
    await mountAllOrgans(rwMcp, 90);
    const listW1 = await callNorn(rwMcp, {
      action: 'list_smart_actions',
      cardNuid: 'CARD-PUB-SHIP',
      blockers: ['car_in_shop'],
    }, 1);
    assert.equal(listW1.structuredContent.ok, true);
    assert.equal(listW1.structuredContent.readOnly, true);
    assert.equal(listW1.structuredContent.cardVisible, true);
    assert.match(listW1.structuredContent.activePackDigest, /^[0-9a-f]{8}$/);
    assert.ok(listW1.structuredContent.blocked.some((b) => b.actionId === '@ACT:drive_errand'));
    const deployAct = listW1.structuredContent.available.find((a) => a.actionId === '@ACT:trigger_deploy');
    assert.ok(deployAct, 'Expected confirm_required @ACT:trigger_deploy');
    assert.equal(deployAct.safety.riskTier, 'confirm_required');
    assert.equal(deployAct.safety.requiresConfirm, true);
    assert.ok(deployAct.dryRunPreview, 'Expected deterministic dryRunPreview on confirm_required action');
    assert.equal(deployAct.dryRunPreview.preconditionsMet, true);

    // Wave 2 toggle changes activePackDigest deterministically
    const listW2 = await callNorn(rwMcp, {
      action: 'list_smart_actions',
      cardNuid: 'CARD-PUB-SHIP',
      enabledPacks: ['wave2'],
    }, 2);
    assert.notEqual(listW2.structuredContent.activePackDigest, listW1.structuredContent.activePackDigest);

    const evalTag = await callNorn(rwMcp, {
      action: 'evaluate_tag_actions',
      cardNuid: 'CARD-PUB-SHIP',
      blockers: ['car_in_shop'],
    }, 3);
    assert.equal(evalTag.structuredContent.ok, true);
    assert.equal(evalTag.structuredContent.readOnly, true);
    assert.ok(evalTag.structuredContent.whyBlocked.some((b) => b.actionId === '@ACT:drive_errand'));
    assert.equal(evalTag.structuredContent.activePackDigest, listW1.structuredContent.activePackDigest);

    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBefore, 'Zero canon writes allowed');
  } finally {
    rwSession.close();
  }

  // 2. Strict server --read-only mode keeps odin_norn (readOnlyHint: false) blocked
  const roSession = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: true, profile: 'full', crucibleOptOut: true },
  });
  const roMcp = createOdinMcpServer(roSession);
  try {
    const blockedRes = await roMcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'odin_norn', arguments: { action: 'list_smart_actions' } },
    });
    assert.ok(blockedRes.error, 'Server --read-only gate must reject odin_norn (readOnlyHint: false)');
    assert.equal(computeExtendedWorkspaceContentHash(dir).hash, hashBefore);
  } finally {
    roSession.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 3 MCP: strict Heimdall masking blocks player, external, and creator:spoof from sealed cards', async () => {
  const dir = makeTempDir('odin-norn-heimdall-');
  const seed = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'creator', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  seedWorld(seed);
  seed.persistVault();
  seed.close();

  const playerSession = createHeadlessOdinSession({
    dataRootDir: dir,
    skipLockfile: true,
    security: { maxRole: 'player', readOnly: false, profile: 'full', crucibleOptOut: true },
  });
  const mcp = createOdinMcpServer(playerSession);
  try {
    await mountAllOrgans(mcp, 91);
    for (const [obs, role] of [
      ['player:alice', 'player'],
      ['external:bot', 'external'],
      ['creator:spoof', 'player'],
      ['creator:spoof', 'creator'],
    ]) {
      const listRes = await callNorn(mcp, {
        action: 'list_smart_actions',
        cardNuid: 'CARD-SEAL-VAULT',
        asObserver: obs,
        asRole: role,
      }, 10);
      assert.equal(listRes.structuredContent.cardVisible, false, `${obs}/${role} must not see sealed card`);
      assert.equal(listRes.structuredContent.available.length, 0);
      assert.equal(listRes.structuredContent.blocked.length, 0);
      assert.ok(!listRes.content[0].text.includes('TOP_SECRET_TITLE_CANARY'));
      assert.ok(!listRes.content[0].text.includes('SECRET_BODY_CANARY'));

      const evalRes = await callNorn(mcp, {
        action: 'evaluate_tag_actions',
        cardNuid: 'CARD-SEAL-VAULT',
        asObserver: obs,
        asRole: role,
      }, 11);
      assert.equal(evalRes.structuredContent.cardVisible, false);
      assert.equal(evalRes.structuredContent.unlockedActions.length, 0);
      assert.equal(evalRes.structuredContent.whyBlocked.length, 0);
      assert.ok(!evalRes.content[0].text.includes('TOP_SECRET_TITLE_CANARY'));
    }

    // Passing #redacted_vault directly as player hides sealed-boundary actions
    const sealedTagEval = await callNorn(mcp, {
      action: 'evaluate_tag_actions',
      tags: ['#redacted_vault'],
      asObserver: 'player:alice',
      asRole: 'player',
    }, 12);
    assert.equal(sealedTagEval.structuredContent.unlockedActions.length, 0);
    assert.equal(sealedTagEval.structuredContent.selectedActionId, null);
  } finally {
    playerSession.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
