// @target: /scripts/ref-resolver.test.mjs | @lang: javascript | @theory: Human-First Deterministic Entity Resolution & Heimdall Pre-Filtering
// @intent: Verify Tier 1-4 ref resolution, ambiguous_ref + top-5 compareCodeUnit candidates on reads and writes (zero wrong-card mutation), Heimdall downward-seal and cold-storage pre-filtering (no shadowing/leaks), LC_ALL=C vs tr_TR.UTF-8 parity, and PR #22 tools/list ceilings.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  createHeadlessOdinSession,
  createOdinMcpServer,
  kvasirResolveCardRef,
} from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MCP_DIST_URL = pathToFileURL(path.join(REPO_ROOT, 'packages/mcp/dist/index.js')).href;

function rpc(mcp, id, method, params = {}) {
  return mcp.router.handleMessage({ jsonrpc: '2.0', id, method, params });
}

function callTool(mcp, id, name, args = {}) {
  return rpc(mcp, id, 'tools/call', { name, arguments: args });
}

function makeTempSession(securityOverrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-ref-res-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'creator',
      defaultObserver: 'tester',
      readOnly: false,
      profile: 'full',
      ...securityOverrides,
    },
  });
  return { tmpDir, session, mcp: createOdinMcpServer(session) };
}

function cleanup(tmpDir, session) {
  try {
    session.close();
  } catch {
    // ignore
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

function seedCard(world, card) {
  world.cards.set(card.nuid, {
    id: card.nuid,
    version: 1,
    sig: 'CPT',
    type: 'CPT',
    templateId: 'concept',
    content: '',
    tags: [],
    fields: {},
    ...card,
  });
}

test('RefResolver 1: Tier 1-4 resolution (nuid, nuidAliases, file_path, title, symbol, comma+pipe aliases, ASCII folded, sub_anchor, suffix)', () => {
  const { tmpDir, session } = makeTempSession();
  try {
    const world = session.getWorld();
    seedCard(world, {
      nuid: 'CARD-ALPHA-01',
      title: 'TokenBudgetCompiler',
      sig: 'SYS',
      fields: {
        file_path: 'packages/mcp/src/budgetCompiler.ts',
        symbol_name: 'compileBudget',
        qualified_name: 'Budget::compileBudget',
        aliases: 'BudgetEngine | TBC, token-packer',
      },
    });
    seedCard(world, {
      nuid: 'CARD-BETA-02',
      title: 'IndexWalker',
      sig: 'SYS',
      fields: {
        file_path: 'packages/core/src/huginn/walker.ts',
        symbol_name: 'walkGraph',
      },
    });
    world.nuidAliases.set('LEGACY-ALPHA-99', {
      aliasNuid: 'LEGACY-ALPHA-99',
      targetNuid: 'CARD-ALPHA-01',
      reason: 'renamed',
    });

    const obs = { observer: 'reader', role: 'external', actingForCreator: false };

    // Tier 1: NUID & world.nuidAliases
    const rNuid = kvasirResolveCardRef(world, 'CARD-ALPHA-01', obs);
    assert.equal(rNuid.ok, true);
    assert.equal(rNuid.matchedBy, 'nuid');
    assert.equal(rNuid.card.nuid, 'CARD-ALPHA-01');

    const rNuidAlias = kvasirResolveCardRef(world, 'LEGACY-ALPHA-99', obs);
    assert.equal(rNuidAlias.ok, true);
    assert.equal(rNuidAlias.matchedBy, 'nuid_alias');
    assert.equal(rNuidAlias.card.nuid, 'CARD-ALPHA-01');

    // Tier 2: file_path (with Windows slashes and ./), title_exact, symbol_exact, alias_exact (| and ,)
    const rPath = kvasirResolveCardRef(world, '.\\packages\\mcp\\src\\budgetCompiler.ts', obs);
    assert.equal(rPath.ok, true);
    assert.equal(rPath.matchedBy, 'file_path');
    assert.equal(rPath.card.nuid, 'CARD-ALPHA-01');

    const rTitle = kvasirResolveCardRef(world, 'TokenBudgetCompiler', obs);
    assert.equal(rTitle.ok, true);
    assert.equal(rTitle.matchedBy, 'title_exact');

    const rSym = kvasirResolveCardRef(world, 'compileBudget', obs);
    assert.equal(rSym.ok, true);
    assert.equal(rSym.matchedBy, 'symbol_exact');

    const rAliasPipe = kvasirResolveCardRef(world, 'BudgetEngine', obs);
    assert.equal(rAliasPipe.ok, true);
    assert.equal(rAliasPipe.matchedBy, 'alias_exact');

    const rAliasComma = kvasirResolveCardRef(world, 'token-packer', obs);
    assert.equal(rAliasComma.ok, true);
    assert.equal(rAliasComma.matchedBy, 'alias_exact');

    // Tier 3: ASCII folded_exact
    const rFolded = kvasirResolveCardRef(world, 'tokenbudgetcompiler', obs);
    assert.equal(rFolded.ok, true);
    assert.equal(rFolded.matchedBy, 'folded_exact');
    assert.equal(rFolded.card.nuid, 'CARD-ALPHA-01');

    // Tier 4: sub_anchor (file::symbol, file:symbol, parent::subAnchor) & suffix
    const rSubDouble = kvasirResolveCardRef(world, 'budgetCompiler.ts::compileBudget', obs);
    assert.equal(rSubDouble.ok, true);
    assert.equal(rSubDouble.matchedBy, 'sub_anchor');
    assert.equal(rSubDouble.card.nuid, 'CARD-ALPHA-01');

    const rSubSingle = kvasirResolveCardRef(world, 'walker.ts:walkGraph', obs);
    assert.equal(rSubSingle.ok, true);
    assert.equal(rSubSingle.matchedBy, 'sub_anchor');
    assert.equal(rSubSingle.card.nuid, 'CARD-BETA-02');

    const rSubParent = kvasirResolveCardRef(world, 'Budget::compileBudget', obs);
    assert.equal(rSubParent.ok, true);
    assert.equal(rSubParent.card.nuid, 'CARD-ALPHA-01');

    const rSuffix = kvasirResolveCardRef(world, 'src/budgetCompiler.ts', obs);
    assert.equal(rSuffix.ok, true);
    assert.equal(rSuffix.matchedBy, 'suffix');
    assert.equal(rSuffix.card.nuid, 'CARD-ALPHA-01');

    // File-level MOD card shares file_path with inner symbol cards — path & suffix resolve uniquely to MOD card
    seedCard(world, {
      nuid: 'MOD-SERVER',
      title: 'packages/mcp/src/server.ts',
      sig: 'MOD',
      fields: { file_path: 'packages/mcp/src/server.ts' },
    });
    seedCard(world, {
      nuid: 'SYM-FNA',
      title: 'fnA',
      sig: 'SYS',
      fields: { file_path: 'packages/mcp/src/server.ts', symbol_name: 'fnA' },
    });
    seedCard(world, {
      nuid: 'SYM-FNB',
      title: 'fnB',
      sig: 'SYS',
      fields: { file_path: 'packages/mcp/src/server.ts', symbol_name: 'fnB' },
    });

    const rModExact = kvasirResolveCardRef(world, 'packages/mcp/src/server.ts', obs);
    assert.equal(rModExact.ok, true);
    assert.equal(rModExact.matchedBy, 'file_path');
    assert.equal(rModExact.card.nuid, 'MOD-SERVER');

    const rModFold = kvasirResolveCardRef(world, 'packages/mcp/src/SERVER.ts', obs);
    assert.equal(rModFold.ok, true);
    assert.equal(rModFold.matchedBy, 'folded_exact');
    assert.equal(rModFold.card.nuid, 'MOD-SERVER');

    const rModSuffix = kvasirResolveCardRef(world, 'src/server.ts', obs);
    assert.equal(rModSuffix.ok, true);
    assert.equal(rModSuffix.matchedBy, 'suffix');
    assert.equal(rModSuffix.card.nuid, 'MOD-SERVER');

    const rSubFnA = kvasirResolveCardRef(world, 'server.ts::fnA', obs);
    assert.equal(rSubFnA.ok, true);
    assert.equal(rSubFnA.matchedBy, 'sub_anchor');
    assert.equal(rSubFnA.card.nuid, 'SYM-FNA');
  } finally {
    cleanup(tmpDir, session);
  }
});

test('RefResolver 2: ambiguous_ref caps at top-5 compareCodeUnit-sorted visible candidates on reads and writes with ZERO silent mutation', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    const ids = ['C-07', 'C-02', 'C-05', 'C-01', 'C-06', 'C-03', 'C-04'];
    for (const id of ids) {
      seedCard(world, {
        nuid: id,
        title: 'SharedHandler',
        sig: 'SYS',
        content: `Body for ${id}`,
        fields: { file_path: `packages/mod/${id.toLowerCase()}.ts`, summary: `Summary ${id}` },
      });
    }
    seedCard(world, {
      nuid: 'ANCHOR-OK',
      title: 'UniqueAnchor',
      sig: 'SYS',
      fields: { summary: 'Unique anchor node' },
    });
    const initialCardCount = world.cards.size;
    const initialLinkCount = world.links.length;

    // Reads return ambiguous_ref with strictly top-5 compareCodeUnit-sorted candidates
    for (const [reqId, tool, args] of [
      [1, 'odin_huginn', { action: 'lid', entity: 'SharedHandler' }],
      [2, 'odin_huginn', { action: 'open', entity: 'SharedHandler' }],
      [3, 'odin_huginn', { action: 'path', entity: 'UniqueAnchor', targetEntity: 'SharedHandler' }],
      [4, 'odin_huginn', { action: 'compare', entity: 'UniqueAnchor', targetEntity: 'SharedHandler' }],
      [5, 'odin_muninn', { action: 'context', focalEntity: 'SharedHandler' }],
      [6, 'odin_lorescript', { action: 'query', source: '@QUERY:parents("SharedHandler")' }],
      [7, 'odin_solver', { action: 'influence_diffuse', queryTarget: 'SharedHandler' }],
    ]) {
      const res = await callTool(mcp, reqId, tool, args);
      assert.equal(res.result.isError, true, `${tool}(${args.action}) should fail closed`);
      const sc = res.result.structuredContent;
      assert.equal(sc.error, 'ambiguous_ref', `${tool}(${args.action}) should return ambiguous_ref`);
      assert.equal(sc.candidates.length, 5, `${tool}(${args.action}) should cap candidates at 5`);
      assert.deepEqual(
        sc.candidates.map((c) => c.nuid),
        ['C-01', 'C-02', 'C-03', 'C-04', 'C-05'],
      );
    }

    // Writes fail closed with ambiguous_ref and perform ZERO mutations
    const upsertRes = await callTool(mcp, 10, 'odin_mimir', {
      action: 'upsert_card',
      title: 'SharedHandler',
      summary: 'SHOULD NOT MUTATE',
    });
    assert.equal(upsertRes.result.isError, true);
    assert.equal(upsertRes.result.structuredContent.error, 'ambiguous_ref');
    assert.equal(world.cards.size, initialCardCount);
    assert.equal(world.cards.get('C-01').fields.summary, 'Summary C-01');

    const linkRes = await callTool(mcp, 11, 'odin_mimir', {
      action: 'link',
      title: 'UniqueAnchor',
      targetEntity: 'SharedHandler',
      relation: 'calls',
    });
    assert.equal(linkRes.result.isError, true);
    assert.equal(linkRes.result.structuredContent.error, 'ambiguous_ref');
    assert.equal(world.links.length, initialLinkCount);

    const unlinkRes = await callTool(mcp, 12, 'odin_mimir', {
      action: 'unlink',
      title: 'UniqueAnchor',
      targetEntity: 'SharedHandler',
    });
    assert.equal(unlinkRes.result.isError, true);
    assert.equal(unlinkRes.result.structuredContent.error, 'ambiguous_ref');

    const boundRes = await callTool(mcp, 13, 'odin_mimir', {
      action: 'set_boundary',
      title: 'SharedHandler',
      boundaryState: 'sealed',
    });
    assert.equal(boundRes.result.isError, true);
    assert.equal(boundRes.result.structuredContent.error, 'ambiguous_ref');
    assert.equal(world.cards.get('C-01').boundary?.state ?? 'open', 'open');

    const taskRes = await callTool(mcp, 14, 'odin_norn', {
      action: 'task_create',
      goal: 'Should abort on ambiguous scopeBoxes',
      scopeBoxes: ['SharedHandler'],
    });
    assert.equal(taskRes.result.isError, true);
    assert.equal(taskRes.result.structuredContent.error, 'ambiguous_ref');
    assert.equal(world.cards.size, initialCardCount);

    const valkRes = await callTool(mcp, 15, 'odin_valkyrie', {
      action: 'promote',
      focalEntity: 'UniqueAnchor',
      candidateWrites: [
        { branchName: 'ambig-branch', targetNuid: 'SharedHandler', fields: { summary: 'BAD' } },
      ],
    });
    assert.equal(valkRes.result.isError, true);
    assert.equal(valkRes.result.structuredContent.error, 'ambiguous_ref');
    assert.equal(world.cards.get('C-01').fields.summary, 'Summary C-01');
  } finally {
    cleanup(tmpDir, session);
  }
});

test('RefResolver 3: Heimdall downward-seal and cold-storage pre-filtering (no shadowing, no existence leak, no non-creator overwrite)', async () => {
  const { tmpDir, session, mcp } = makeTempSession({ maxRole: 'external', defaultObserver: 'scout' });
  try {
    const world = session.getWorld();

    // Insert SEALED card FIRST with exact same title as later visible card
    seedCard(world, {
      nuid: 'SEALED-FIRST',
      title: 'ReactorSpec',
      sig: 'DOC',
      content: 'TOP SECRET NUCLEAR SPECS',
      boundary: { state: 'sealed', clearance: 'hidden' },
    });
    seedCard(world, {
      nuid: 'SEALED-PARENT',
      title: 'BlackBoxVault',
      sig: 'LOC',
      boundary: { state: 'sealed', clearance: 'hidden' },
    });
    seedCard(world, {
      nuid: 'SEALED-CHILD',
      title: 'ReactorSpec',
      sig: 'DOC',
      parentPlaceNuid: 'SEALED-PARENT',
      content: 'INHERITED SECRET',
    });
    seedCard(world, {
      nuid: 'COLD-CARD',
      title: 'ReactorSpec',
      sig: 'DOC',
      tags: ['cold-storage'],
      fields: { status: 'cold' },
      content: 'ARCHIVED COLD SPEC',
    });
    seedCard(world, {
      nuid: 'VISIBLE-SPEC',
      title: 'ReactorSpec',
      sig: 'DOC',
      content: 'Public reactor overview',
      fields: { summary: 'Public reactor overview' },
    });

    const nonCreator = { observer: 'scout', role: 'external', actingForCreator: false };
    const creator = { observer: 'syd', role: 'creator', actingForCreator: true };

    // Non-creator: sealed/inherited-sealed/cold cards MUST NOT shadow VISIBLE-SPEC
    const visRes = kvasirResolveCardRef(world, 'ReactorSpec', nonCreator);
    assert.equal(visRes.ok, true);
    assert.equal(visRes.card.nuid, 'VISIBLE-SPEC');

    // Non-creator direct NUID access to sealed or cold-storage card is opaque miss
    for (const secretId of ['SEALED-FIRST', 'SEALED-CHILD', 'COLD-CARD']) {
      const hidden = kvasirResolveCardRef(world, secretId, nonCreator);
      assert.equal(hidden.ok, false);
      assert.equal(hidden.error, 'not_found_or_inaccessible');
    }

    // Creator sees all matching cards as ambiguous_ref (cold-storage included)
    const creatorRes = kvasirResolveCardRef(world, 'ReactorSpec', creator);
    assert.equal(creatorRes.ok, false);
    assert.equal(creatorRes.error, 'ambiguous_ref');
    assert.ok(creatorRes.candidates.some((c) => c.nuid === 'COLD-CARD'));
    assert.ok(creatorRes.candidates.some((c) => c.nuid === 'SEALED-FIRST'));

    // Non-creator upsert_card with explicit sealed NUID fails closed (no overwrite)
    const overwriteRes = await callTool(mcp, 20, 'odin_mimir', {
      action: 'upsert_card',
      nuid: 'SEALED-FIRST',
      title: 'Tampered',
      summary: 'SHOULD FAIL',
    });
    assert.equal(overwriteRes.result.isError, true);
    assert.equal(world.cards.get('SEALED-FIRST').title, 'ReactorSpec');
    assert.equal(world.cards.get('SEALED-FIRST').content, 'TOP SECRET NUCLEAR SPECS');

    // Prompt mentions human-first refs and optional NUIDs
    const promptRes = await rpc(mcp, 21, 'prompts/get', {
      name: 'ground-with-muninn',
      arguments: { topic: 'ReactorSpec' },
    });
    assert.ok(promptRes.result.messages[0].content.text.includes('file::symbol'));
  } finally {
    cleanup(tmpDir, session);
  }
});

test('RefResolver 4: LC_ALL=C vs LC_ALL=tr_TR.UTF-8 ASCII folding parity', () => {
  const snippet = `
    import { createHeadlessOdinSession, kvasirResolveCardRef } from ${JSON.stringify(MCP_DIST_URL)};
    import fs from 'node:fs';
    import os from 'node:os';
    import path from 'node:path';
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-ref-loc-'));
    const s = createHeadlessOdinSession({ dataRootDir: d, security: { maxRole: 'creator', defaultObserver: 't', readOnly: false, profile: 'full' } });
    try {
      const w = s.getWorld();
      w.cards.set('LOC-1', { id: 'LOC-1', nuid: 'LOC-1', version: 1, title: 'INDEX_MANAGER', sig: 'SYS', type: 'SYS', templateId: 'system', content: '', tags: [], fields: { file_path: 'src/IndexManager.ts' } });
      const r1 = kvasirResolveCardRef(w, 'index_manager', { observer: 'a', role: 'external', actingForCreator: false });
      const r2 = kvasirResolveCardRef(w, 'INDEX_MANAGER', { observer: 'a', role: 'external', actingForCreator: false });
      const r3 = kvasirResolveCardRef(w, 'src/indexmanager.ts', { observer: 'a', role: 'external', actingForCreator: false });
      console.log(JSON.stringify({ r1: r1.ok ? r1.card.nuid + ':' + r1.matchedBy : r1.error, r2: r2.ok ? r2.card.nuid + ':' + r2.matchedBy : r2.error, r3: r3.ok ? r3.card.nuid + ':' + r3.matchedBy : r3.error }));
    } finally {
      s.close();
      fs.rmSync(d, { recursive: true, force: true });
    }
  `;

  const outC = execFileSync(process.execPath, ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', snippet], {
    env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
    encoding: 'utf8',
  }).trim();
  const outTr = execFileSync(process.execPath, ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', snippet], {
    env: { ...process.env, LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' },
    encoding: 'utf8',
  }).trim();

  assert.equal(outC, outTr);
  const parsed = JSON.parse(outC);
  assert.equal(parsed.r1, 'LOC-1:folded_exact');
  assert.equal(parsed.r2, 'LOC-1:title_exact');
  assert.equal(parsed.r3, 'LOC-1:folded_exact');
});

test('RefResolver 5: PR #22 tools/list schema character ceilings remain intact', async () => {
  for (const [label, sec, ceiling] of [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ]) {
    const { tmpDir, session, mcp } = makeTempSession(sec);
    try {
      const list = await rpc(mcp, 1, 'tools/list', {});
      const chars = JSON.stringify(list.result.tools).length;
      assert.ok(chars <= ceiling, `${label} tools/list=${chars} exceeded ceiling ${ceiling}`);
    } finally {
      cleanup(tmpDir, session);
    }
  }
});

test('LKI-053: Muninn context, Norn plan, and Valkyrie branch/tournament fail closed on unknown focalEntity without substituting first visible card', async () => {
  const { tmpDir, session, mcp } = makeTempSession();
  try {
    const world = session.getWorld();
    seedCard(world, {
      nuid: 'CARD-ALPHA',
      title: 'AlphaFirstCard',
      sig: 'TEC',
      type: 'TEC',
      content: 'AlphaFirstCard handles primary scheduling.',
      fields: { summary: 'AlphaFirstCard handles primary scheduling.' },
    });
    seedCard(world, {
      nuid: 'CARD-BETA',
      title: 'BetaSecondCard',
      sig: 'TEC',
      type: 'TEC',
      content: 'BetaSecondCard tracks turbine telemetry.',
      fields: { summary: 'BetaSecondCard tracks turbine telemetry.' },
    });
    seedCard(world, {
      nuid: 'AMBIG-1',
      title: 'AmbigDup',
      sig: 'TEC',
      type: 'TEC',
      content: 'First duplicate card.',
    });
    seedCard(world, {
      nuid: 'AMBIG-2',
      title: 'AmbigDup',
      sig: 'TEC',
      type: 'TEC',
      content: 'Second duplicate card.',
    });
    seedCard(world, {
      nuid: 'CARD-SEALED',
      title: 'SealedSolo',
      sig: 'DOC',
      type: 'DOC',
      content: 'TOP_SECRET_CANARY_LKI053',
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        allowedRoles: ['creator'],
      },
    });
    session.reindexSemantics();

    let nextId = 1;
    const assertNotSubstituted = (res, label, expectedRef) => {
      const text = res.result?.content?.[0]?.text ?? '';
      const sc = res.result?.structuredContent ?? {};
      const serialized = JSON.stringify(sc);
      assert.equal(res.result?.isError, true, `${label}: expected isError=true`);
      assert.equal(sc.ok, false, `${label}: expected ok=false`);
      assert.equal(sc.error, 'not_found_or_inaccessible', `${label}: expected not_found_or_inaccessible`);
      assert.equal(sc.ref, expectedRef, `${label}: expected ref=${expectedRef}`);
      assert.ok(text.includes(expectedRef), `${label}: expected message to name ${expectedRef}`);
      assert.equal(text.includes('AlphaFirstCard'), false, `${label}: must not substitute AlphaFirstCard in text`);
      assert.equal(text.includes('CARD-ALPHA'), false, `${label}: must not substitute CARD-ALPHA in text`);
      assert.equal(serialized.includes('AlphaFirstCard'), false, `${label}: must not substitute AlphaFirstCard in payload`);
      assert.equal(serialized.includes('CARD-ALPHA'), false, `${label}: must not substitute CARD-ALPHA in payload`);
    };

    // 1. Single-token unknown focalEntity and cartridge-style NUID
    for (const focalEntity of ['no_such_symbol_xyz', 'ODIN-TEC-SYM_KERNEL_SCHED_SCHEDULE_6_292']) {
      for (const [label, tool, args] of [
        ['muninn context', 'odin_muninn', { action: 'context', focalEntity }],
        ['norn plan', 'odin_norn', { action: 'plan', focalEntity }],
        ['valkyrie branch', 'odin_valkyrie', { action: 'branch', focalEntity }],
        ['valkyrie tournament', 'odin_valkyrie', { action: 'tournament', focalEntity, background: false }],
      ]) {
        const res = await callTool(mcp, nextId++, tool, args);
        assertNotSubstituted(res, `${label} (${focalEntity})`, focalEntity);
      }
    }

    // 2. Missing single-token focalEntity paired with a matching query on odin_muninn
    {
      const res = await callTool(mcp, nextId++, 'odin_muninn', {
        action: 'context',
        focalEntity: 'no_such_symbol_xyz',
        query: 'AlphaFirstCard',
      });
      assertNotSubstituted(res, 'muninn context (missing focal + matching query)', 'no_such_symbol_xyz');
    }

    // 3. Multi-word question focalEntity on odin_muninn
    {
      const hitRes = await callTool(mcp, nextId++, 'odin_muninn', {
        action: 'context',
        focalEntity: 'Tell me about BetaSecondCard',
      });
      assert.notEqual(hitRes.result?.isError, true, 'matching multi-word question should succeed');
      assert.equal(hitRes.result?.structuredContent?.ok, true);
      const hitText = hitRes.result?.content?.[0]?.text ?? '';
      assert.ok(hitText.includes('BetaSecondCard'), 'matching multi-word question should return BetaSecondCard');

      const missRes = await callTool(mcp, nextId++, 'odin_muninn', {
        action: 'context',
        focalEntity: 'where is completely_missing_zz99',
      });
      const missText = missRes.result?.content?.[0]?.text ?? '';
      const missSc = missRes.result?.structuredContent ?? {};
      assert.equal(missSc.matchCount ?? 0, 0, 'non-matching multi-word question must return 0 matches');
      assert.equal((missSc.nodes ?? []).length, 0, 'non-matching multi-word question must return 0 nodes');
      assert.ok(missText.includes('completely_missing_zz99'), 'empty/gap packet should mention query');
      assert.equal(missText.includes('AlphaFirstCard'), false, 'non-matching question must not substitute AlphaFirstCard');
      assert.equal(missText.includes('CARD-ALPHA'), false, 'non-matching question must not substitute CARD-ALPHA');
    }

    // 4. Sealed single-word card under non-creator must return opaque not_found_or_inaccessible
    for (const [label, tool, args] of [
      ['muninn context sealed', 'odin_muninn', { action: 'context', focalEntity: 'SealedSolo', asObserver: 'player:auditor', asRole: 'player' }],
      ['norn plan sealed', 'odin_norn', { action: 'plan', focalEntity: 'SealedSolo', asObserver: 'player:auditor', asRole: 'player' }],
      ['valkyrie branch sealed', 'odin_valkyrie', { action: 'branch', focalEntity: 'SealedSolo', asObserver: 'player:auditor', asRole: 'player' }],
    ]) {
      const res = await callTool(mcp, nextId++, tool, args);
      assertNotSubstituted(res, label, 'SealedSolo');
      const fullJson = JSON.stringify(res.result ?? {});
      assert.equal(fullJson.includes('TOP_SECRET_CANARY_LKI053'), false, `${label}: must not leak sealed canary`);
    }

    // 5. Ambiguous ref fails closed with ambiguous_ref (2 candidates)
    for (const [label, tool, args] of [
      ['muninn context ambig', 'odin_muninn', { action: 'context', focalEntity: 'AmbigDup' }],
      ['norn plan ambig', 'odin_norn', { action: 'plan', focalEntity: 'AmbigDup' }],
      ['valkyrie branch ambig', 'odin_valkyrie', { action: 'branch', focalEntity: 'AmbigDup' }],
      ['valkyrie tournament ambig', 'odin_valkyrie', { action: 'tournament', focalEntity: 'AmbigDup', background: false }],
    ]) {
      const res = await callTool(mcp, nextId++, tool, args);
      assert.equal(res.result?.isError, true, `${label}: expected isError=true`);
      assert.equal(res.result?.structuredContent?.error, 'ambiguous_ref', `${label}: expected ambiguous_ref`);
      assert.equal(res.result?.structuredContent?.candidates?.length, 2, `${label}: expected 2 candidates`);
    }

    // 6. Omitted focalEntity still uses default focal
    {
      const mRes = await callTool(mcp, nextId++, 'odin_muninn', { action: 'context' });
      assert.notEqual(mRes.result?.isError, true);
      assert.equal(mRes.result?.structuredContent?.ok, true);
      assert.ok((mRes.result?.structuredContent?.nodes ?? []).length >= 1, 'muninn context without focal should select default focal');

      const nRes = await callTool(mcp, nextId++, 'odin_norn', { action: 'plan' });
      assert.notEqual(nRes.result?.isError, true);
      assert.equal(nRes.result?.structuredContent?.ok, true);
      assert.notEqual(nRes.result?.structuredContent?.focalNuid, 'ODIN-RUNE-ROOT-FE-SYD');

      const vRes = await callTool(mcp, nextId++, 'odin_valkyrie', { action: 'branch' });
      assert.notEqual(vRes.result?.isError, true);
      assert.equal(vRes.result?.structuredContent?.ok, true);
    }
  } finally {
    cleanup(tmpDir, session);
  }
});
