// @target: /scripts/mcp-server.test.mjs | @lang: javascript | @theory: Neuro-Cognitive Verification & Epistemic Security
// @intent: End-to-end 96 MB verification of @workspace/mcp: 11 Pantheon tools, lite->full dynamic unlocking, Heimdall ceiling defense, Box-and-Lid paging, AC-3/Valkyrie/Synthesis solvers, Hlidskjalf MCP App resource, Two-Stage Crucible entity-masking + Opt-Out/Purge, and Observatory POST /mcp + stdio CLI bridge.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import test from 'node:test';

import {
  HLIDSKJALF_UI_URI,
  SindriCrucible,
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';
import { classifyEntitySig } from '../packages/core/dist/index.js';

test('Odin MCP Headless Exocortex: 11 Pantheon tools, lite->full profile, Box-and-Lid, Solvers & Crucible Sovereignty', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-headless-'));
  let listChangedCount = 0;

  // 1. Boot in lite profile first to verify compact schema & dynamic organ mounting
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'creator',
      defaultObserver: 'creator:syd',
      readOnly: false,
      profile: 'lite',
      crucibleOptOut: false,
    },
  });
  const mcp = createOdinMcpServer(session);
  mcp.router.addNotificationSink((n) => {
    if (n.method === 'notifications/tools/list_changed') listChangedCount += 1;
  });

  try {
    const initRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', clientInfo: { name: 'odin-test', version: '1.0' } },
    });
    assert.equal(initRes.result.protocolVersion, '2025-03-26');
    assert.equal(initRes.result.capabilities.tools.listChanged, true);

    const liteList = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const liteNames = liteList.result.tools.map((t) => t.name);
    // 4 core tools + 2 app-only tools
    assert.equal(liteNames.includes('odin_huginn'), true);
    assert.equal(liteNames.includes('odin_solver'), true);
    assert.equal(liteNames.includes('odin_valkyrie'), false);
    assert.equal(liteNames.includes('_odin_ui_snapshot'), true);

    // Dynamically unlock all specialist Pantheon organs
    const mountRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'mount_organ', query: 'all' } },
    });
    assert.equal(mountRes.result.structuredContent.ok, true);
    assert.equal(listChangedCount, 1);

    const fullList = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
    const modelTools = fullList.result.tools.filter((t) => !t.name.startsWith('_odin_ui_'));
    assert.equal(modelTools.length, 11);

    // 2. Mimir verified writes, LS* gate rejection, [TBD] non-coercion gate, and directional linking
    const cardA = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'upsert_card',
          title: 'Project Sleipnir',
          sig: 'SYS',
          summary: 'Eight-legged neuro-symbolic routing core.',
          content: 'Full secret architecture prose inside the Box that should NOT appear in Lid-only lookups. '.repeat(12),
          fields: { latency_budget_ms: '[TBD:measure_p99]' },
          batchId: 'batch-sleipnir-1',
        },
      },
    });
    assert.equal(cardA.result.structuredContent.ok, true);
    const sleipnirNuid = cardA.result.structuredContent.nuid;

    // Attempting to silently coerce [TBD] -> 0 must be rejected and logged to Crucible as tbd_dropped!
    const badTbdCoerce = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'upsert_card',
          nuid: sleipnirNuid,
          title: 'Project Sleipnir',
          content: '// valid update attempt',
          fields: { latency_budget_ms: 0 },
        },
      },
    });
    assert.equal(badTbdCoerce.result.isError, true);
    assert.equal(badTbdCoerce.result.structuredContent.error, 'tbd_coerced_to_zero');

    // Create a SEALED card to verify Heimdall privilege-escalation defense
    const sealedVaultCard = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'upsert_card',
          title: 'Mimir Sealed Chamber',
          sig: 'LOC',
          summary: 'Sealed cryptographic chamber.',
          content: 'TOP SECRET CHAMBER CONTENTS',
          boundaryState: 'sealed',
          clearance: 'hidden',
        },
      },
    });
    assert.equal(sealedVaultCard.result.structuredContent.ok, true);
    const chamberNuid = sealedVaultCard.result.structuredContent.nuid;

    const linkRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'link',
          title: 'Project Sleipnir',
          targetEntity: 'Mimir Sealed Chamber',
          relation: 'guards',
          direction: 'forward',
          axis: 'causal',
          weightMilli: 950,
        },
      },
    });
    assert.equal(linkRes.result.structuredContent.ok, true);
    assert.match(linkRes.result.structuredContent.arrow, /\[\[Project Sleipnir\]\]>>guards>>\[\[Mimir Sealed Chamber\]\]/);

    // 3. Strict Box-and-Lid check: lookup returns Lid summary without raw Box prose; open pages Box prose
    const lidOnly = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'lookup', entity: 'Project Sleipnir' } },
    });
    assert.equal(lidOnly.result.structuredContent.ok, true);
    assert.equal(lidOnly.result.content[0].text.includes('Full secret architecture prose'), false);

    const openedBox = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'open', entity: 'Project Sleipnir', maxChars: 200 } },
    });
    assert.equal(openedBox.result.structuredContent.ok, true);
    assert.equal(openedBox.result.structuredContent.hasMore, true);
    assert.match(openedBox.result.content[0].text, /Full secret architecture prose/);

    // Voluntary step-down to player role must block opening the sealed chamber!
    const playerBlocked = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'odin_huginn',
        arguments: { action: 'open', entity: chamberNuid, asRole: 'player', asObserver: 'player:guest' },
      },
    });
    assert.equal(playerBlocked.result.isError, true);

    // 4. Symbolic Solvers (AC-3 CSP, 6-Valkyrie Tournament, Source-Family BeliefLedger, Cortex, Resources & UI App)
    const cspRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'odin_solver',
        arguments: {
          action: 'csp_solve',
          variables: [
            { id: 'slotA', domain: ['red', 'blue'] },
            { id: 'slotB', domain: ['red', 'blue'] },
          ],
          constraints: [
            { kind: 'all_different', variables: ['slotA', 'slotB'] },
            { kind: 'unary_allow', variable: 'slotA', values: ['blue'] },
          ],
        },
      },
    });
    assert.equal(cspRes.result.structuredContent.solved.status, 'solved');
    assert.equal(cspRes.result.structuredContent.solved.assignment.slotA, 'blue');
    assert.equal(cspRes.result.structuredContent.solved.assignment.slotB, 'red');

    const tourneyRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: {
        name: 'odin_valkyrie',
        arguments: { action: 'tournament', goal: 'How does Project Sleipnir protect Mimir Sealed Chamber?' },
      },
    });
    assert.equal(tourneyRes.result.structuredContent.ok, true);
    assert.equal(tourneyRes.result.structuredContent.canonUnmutated, true);

    const weighRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: {
        name: 'odin_synthesis',
        arguments: {
          action: 'weigh_evidence',
          claimSubject: 'sleipnir_zero_alloc',
          sources: [
            { sourceId: 'https://arxiv.org/abs/2601.00001', polarity: 'supports', trustTier: 'peer_reviewed' },
            { sourceId: 'https://docs.odin.local/spec', polarity: 'supports', trustTier: 'primary_spec' },
          ],
        },
      },
    });
    assert.equal(weighRes.result.structuredContent.ok, true);

    const deskRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 15,
      method: 'tools/call',
      params: { name: 'odin_cortex', arguments: { action: 'desk_focus', queryTokens: ['sleipnir'] } },
    });
    assert.equal(deskRes.result.structuredContent.ok, true);

    // Check GBNF resource and Hlidskjalf UI MCP App HTML resource
    const gbnfRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 16,
      method: 'resources/read',
      params: { uri: 'odin://grammar/opcall.gbnf' },
    });
    assert.match(gbnfRes.result.contents[0].text, /Project Sleipnir/);

    const uiRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 17,
      method: 'resources/read',
      params: { uri: HLIDSKJALF_UI_URI },
    });
    assert.equal(uiRes.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.match(uiRes.result.contents[0].text, /HLIDSKJALF STUDIO/);

    // 5. Inward Crucible: Rune Descent prediction + Refinery v2 Entity-Masked Flush + Apache-2.0 Opt-Out & Purge
    const predRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 18,
      method: 'tools/call',
      params: {
        name: 'odin_crucible',
        arguments: { action: 'predict', conceptId: 'CONCEPT:routing.01', statement: 'AC-3 finishes < 5ms', probabilityMilli: 850 },
      },
    });
    const predictionId = predRes.result.structuredContent.predictionId;
    const scoreRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 19,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'score_outcome', predictionId, outcome: true } },
    });
    assert.equal(scoreRes.result.structuredContent.ok, true);

    const flushRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'flush_refinery' } },
    });
    assert.equal(flushRes.result.structuredContent.ok, true);
    assert.equal(flushRes.result.structuredContent.leakedRealIdCount, 0);
    assert.ok(flushRes.result.structuredContent.dpoPairCount >= 1, 'Expected contrastive DPO pair from rejected -> verified turn');

    // Verify masked training file contains ZERO real entity names ("Project Sleipnir" must be masked to ENT_*)
    const maskedPath = flushRes.result.structuredContent.maskedDatasetPath;
    if (maskedPath && fs.existsSync(maskedPath)) {
      const maskedContent = fs.readFileSync(maskedPath, 'utf8');
      assert.equal(maskedContent.includes('Project Sleipnir'), false, 'Real entity name must never leak into masked Refinery v2 JSONL');
    }

    // Opt-Out Kill Switch + Purge All
    const optOutRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'set_opt_out', optOut: true } },
    });
    assert.equal(optOutRes.result.structuredContent.optOut, true);

    await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'lid' } },
    });
    const postOptOutFlush = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 23,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'flush_refinery' } },
    });
    assert.equal(postOptOutFlush.result.structuredContent.optedOut, true);
    assert.equal(postOptOutFlush.result.structuredContent.stagedProcessed, 0);

    const purgeRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 24,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'purge_crucible', purgeScope: 'all' } },
    });
    assert.equal(purgeRes.result.structuredContent.ok, true);
  } finally {
    mcp.close();
  }

  // 6. Verify Server-Locked Player Ceiling blocks privilege escalation attempts from untrusted MCP callers
  const lockedSession = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'player',
      defaultObserver: 'player:eval-agent',
      readOnly: true,
      profile: 'full',
      crucibleOptOut: true,
    },
  });
  const lockedMcp = createOdinMcpServer(lockedSession);
  try {
    const roTools = await lockedMcp.router.handleMessage({ jsonrpc: '2.0', id: 30, method: 'tools/list' });
    const roToolNames = roTools.result.tools.map((t) => t.name);
    assert.equal(roToolNames.includes('odin_mimir'), false, 'odin_mimir must be hidden in read-only mode');

    // Attempt privilege escalation via asRole="creator", asObserver="creator:syd"
    const escAttempt = await lockedMcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 31,
      method: 'tools/call',
      params: {
        name: 'odin_huginn',
        arguments: {
          action: 'open',
          entity: 'Mimir Sealed Chamber',
          asRole: 'creator',
          asObserver: 'creator:syd',
        },
      },
    });
    assert.equal(escAttempt.result.isError, true, 'Privilege escalation above player ceiling must fail closed');
  } finally {
    lockedMcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Observatory POST /mcp Streamable HTTP & Dual-Mode Stdio CLI Bridge', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-http-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpData;

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  resetIngestSession();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const mcpUrl = `http://127.0.0.1:${port}/mcp`;

  let child = null;
  try {
    // 1. Direct Streamable HTTP POST /mcp
    const httpInit = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'http-1',
        method: 'initialize',
        params: { protocolVersion: '2025-03-26' },
      }),
    });
    assert.equal(httpInit.status, 200);
    assert.equal(httpInit.headers.get('x-odin-mode'), 'observatory');
    const httpInitJson = await httpInit.json();
    assert.equal(httpInitJson.result.serverInfo.name, 'odin-cognition');

    // 2. Spawn Dual-Mode Stdio CLI and verify it bridges live mutations into Observatory!
    child = spawn(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        path.resolve('packages/mcp/dist/cli.js'),
        `--port=${port}`,
        `--data-dir=${tmpData}`,
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );

    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    const nextLine = () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Stdio CLI response timeout')), 8000);
        rl.once('line', (line) => {
          clearTimeout(timer);
          resolve(JSON.parse(line));
        });
      });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 'cli-1',
        method: 'tools/call',
        params: {
          name: 'odin_mimir',
          arguments: {
            action: 'upsert_card',
            title: 'Bifrost Live Bridge Node',
            sig: 'SYS',
            summary: 'Created through stdio -> Observatory /mcp bridge.',
          },
        },
      })}\n`,
    );
    const cliCreateRes = await nextLine();
    assert.equal(cliCreateRes.result.structuredContent.ok, true);

    // Confirm Observatory's live /api/state immediately sees the card created over stdio MCP!
    const stateRes = await fetch(`http://127.0.0.1:${port}/api/state`).then((r) => r.json());
    const foundInLiveObservatory = stateRes.cards.some((c) => c.title === 'Bifrost Live Bridge Node');
    assert.equal(foundInLiveObservatory, true, 'Observatory live session must reflect stdio MCP mutations in real time');
    rl.close();
  } finally {
    if (child) {
      child.kill();
    }
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('First Test-Drive Report Regressions: traversal, text replies, source-family dedup, validation, jobs, and science non-person SIGs', async () => {
  // 1. Science phrase personal-name false positives must not classify as PER
  const inflOsteo = classifyEntitySig({ title: 'Influence Osteoblasts', domainPack: 'science' });
  assert.notEqual(inflOsteo.sig, 'PER');
  const onlyIgm = classifyEntitySig({ title: 'Only IgM', domainPack: 'science' });
  assert.notEqual(onlyIgm.sig, 'PER');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-mcp-regressions-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'creator',
      defaultObserver: 'creator:syd',
      readOnly: false,
      profile: 'full',
      crucibleOptOut: false,
    },
  });
  const mcp = createOdinMcpServer(session);

  try {
    // Seed a mini Anatomy & Physiology subgraph:
    // Section 410 >>mentions>> Action potentials >>involves>> Sodium Channels
    // Plus a legacy TTRPG-question whisper and an unrelated 'vocabulary' card
    const cVocab = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'upsert_card',
          title: 'vocabulary',
          sig: 'CPT',
          summary: 'General chapter vocabulary index.',
          fields: { definition: '[TBD]' },
        },
      },
    });
    assert.equal(cVocab.result.structuredContent.ok, true);

    const cSec = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'upsert_card',
          title: 'Section 410',
          sig: 'REF',
          summary: 'Neuronal excitability and graded vs action potentials.',
        },
      },
    });
    assert.equal(cSec.result.structuredContent.ok, true);

    const cAp = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'upsert_card',
          title: 'Action potentials',
          sig: 'BIO',
          summary: 'Rapid depolarization and repolarization across axon membranes.',
          fields: { mechanism: '[TBD:voltage_gated_channels]' },
        },
      },
    });
    assert.equal(cAp.result.structuredContent.ok, true);
    const apNuid = cAp.result.structuredContent.nuid;

    const cNa = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'upsert_card',
          title: 'Sodium Channels',
          sig: 'PHY',
          summary: 'Voltage-gated ion channels mediating rapid Na+ influx.',
          fields: { kinetics: '[TBD:activation_gate]' },
        },
      },
    });
    assert.equal(cNa.result.structuredContent.ok, true);

    await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'link',
          title: 'Section 410',
          targetEntity: 'Action potentials',
          relation: 'mentions',
          direction: 'forward',
          axis: 'epistemic',
        },
      },
    });
    await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'odin_mimir',
        arguments: {
          action: 'link',
          title: 'Action potentials',
          targetEntity: 'Sodium Channels',
          relation: 'involves',
          direction: 'forward',
          axis: 'causal',
        },
      },
    });

    // Inject a legacy TTRPG whisper onto Sodium Channels to verify agenda reframing
    session.getWorld().whispers.set('whisper:legacy-1', {
      id: 'whisper:legacy-1',
      targetNuid: cNa.result.structuredContent.nuid,
      message: 'Overall Physique & Build (e.g. Slender; Robust)',
      actor: 'yggdrasil:legacy-scan',
      tick: 1,
      dismissed: false,
    });

    // 2. Huginn bfs, children, parents, relations, path, compare include real nodes/arrows in text
    const bfsRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'bfs', entity: 'Action potentials', depth: 2 } },
    });
    assert.equal(bfsRes.result.structuredContent.ok, true);
    assert.ok(bfsRes.result.structuredContent.totalNodes >= 2);
    assert.match(bfsRes.result.content[0].text, /Section 410/);
    assert.match(bfsRes.result.content[0].text, /Sodium Channels/);

    const childrenRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'children', entity: 'Section 410' } },
    });
    assert.ok(childrenRes.result.structuredContent.totalChildren >= 1);
    assert.match(childrenRes.result.content[0].text, /Action potentials/);

    const pathRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: {
        name: 'odin_huginn',
        arguments: { action: 'path', entity: 'Sodium Channels', targetEntity: 'Section 410' },
      },
    });
    assert.equal(pathRes.result.structuredContent.found, true);
    assert.match(pathRes.result.content[0].text, /Action potentials/);

    const relsRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'relations', entity: 'Action potentials' } },
    });
    assert.match(relsRes.result.content[0].text, />>mentions>>|>>involves>>/);

    const cmpRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'odin_huginn',
        arguments: { action: 'compare', entity: 'Action potentials', targetEntity: 'Sodium Channels' },
      },
    });
    assert.match(cmpRes.result.content[0].text, /Field Comparison/);

    // 3. Muninn context includes edges & domain-general purpose; token_metrics measures supplied text
    const ctxRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'odin_muninn',
        arguments: { action: 'context', focalEntity: 'Action potentials', purpose: 'research' },
      },
    });
    assert.equal(ctxRes.result.structuredContent.ok, true);
    assert.ok(ctxRes.result.structuredContent.edgeCountIncluded >= 2);
    assert.match(ctxRes.result.content[0].text, /@EDGES \[/);

    const sampleProse =
      'During an action potential, voltage-gated sodium channels open rapidly, allowing sodium ions to enter the axon and depolarize the neuronal membrane from resting threshold toward positive peak voltage. Subsequently, potassium channels open to repolarize the membrane.';
    const tokRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: {
        name: 'odin_muninn',
        arguments: { action: 'token_metrics', query: sampleProse },
      },
    });
    assert.equal(tokRes.result.structuredContent.measuredInputText, true);
    assert.equal(tokRes.result.content[0].text.includes('vocabulary'), false);
    assert.ok(tokRes.result.structuredContent.metrics.rawTokens > 25);

    // 4. Yggdrasil semantic_search ranks exact title match #1 & agenda reframes legacy tabletop questions
    const semRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'odin_yggdrasil', arguments: { action: 'semantic_search', query: 'action potential' } },
    });
    assert.equal(semRes.result.structuredContent.hits[0].lid.nuid, apNuid);

    const agendaRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 15,
      method: 'tools/call',
      params: { name: 'odin_yggdrasil', arguments: { action: 'agenda' } },
    });
    assert.equal(agendaRes.result.content[0].text.includes('Slender; Robust'), false);
    assert.match(agendaRes.result.content[0].text, /structural organization/i);

    // 5. LoreScript / Norn / Bayes fail closed with syntax guidance on invalid input & @QUERY resolves titles
    const badCompile = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 16,
      method: 'tools/call',
      params: { name: 'odin_lorescript', arguments: { action: 'compile', source: 'this is invalid lorescript syntax' } },
    });
    assert.equal(badCompile.result.isError, true);
    assert.match(badCompile.result.content[0].text, /Expected LoreScript syntax/);

    const badHtn = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 17,
      method: 'tools/call',
      params: { name: 'odin_norn', arguments: { action: 'htn_decompose', loreScriptHtn: 'not valid htn' } },
    });
    assert.equal(badHtn.result.isError, true);
    assert.match(badHtn.result.content[0].text, /Expected HTN LoreScript syntax/);

    const badBayes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 18,
      method: 'tools/call',
      params: { name: 'odin_solver', arguments: { action: 'bayes_voi', loreScriptSource: 'not valid bayes' } },
    });
    assert.equal(badBayes.result.isError, true);
    assert.match(badBayes.result.content[0].text, /@BAYES:rain/);

    const lsQueryRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 19,
      method: 'tools/call',
      params: { name: 'odin_lorescript', arguments: { action: 'query', source: `@QUERY:parents("${apNuid}")` } },
    });
    assert.match(lsQueryRes.result.content[0].text, /Section 410/);

    // 6. Solver next_best_clue picks question-relevant clue instead of unrelated vocabulary card
    const clueRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: {
        name: 'odin_solver',
        arguments: { action: 'next_best_clue', queryTarget: 'How do Sodium Channels drive Action potentials?' },
      },
    });
    assert.equal(clueRes.result.content[0].text.includes('vocabulary'), false);
    assert.match(clueRes.result.content[0].text, /Action potentials|Sodium Channels/);

    // 7. Synthesis weigh_evidence collapses 3 nytimes.com URLs into 1 independent source family
    const weighRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: {
        name: 'odin_synthesis',
        arguments: {
          action: 'weigh_evidence',
          claimSubject: 'test_claim',
          sources: [
            { sourceId: 'https://www.nytimes.com/2026/01/01/science/a.html', polarity: 'supports' },
            { sourceId: 'https://nytimes.com/2026/01/02/health/b.html', polarity: 'supports' },
            { sourceId: 'https://www.nytimes.com/2026/01/03/us/c.html', polarity: 'supports' },
          ],
        },
      },
    });
    assert.equal(weighRes.result.structuredContent.verdict.independentSourceCount, 1);
    assert.match(weighRes.result.content[0].text, /independentSources=1/);

    const reconRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: { name: 'odin_synthesis', arguments: { action: 'reconcile_canon' } },
    });
    assert.equal(reconRes.result.structuredContent.ok, true);
    assert.match(reconRes.result.content[0].text, /Breakdown:/);

    // 8. Cortex gar_recall returns matched vault Lids alongside novelty metrics
    const garRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 23,
      method: 'tools/call',
      params: { name: 'odin_cortex', arguments: { action: 'gar_recall', queryTokens: ['sodium', 'channels'] } },
    });
    assert.match(garRes.result.content[0].text, /Sodium Channels/);

    // 9. Background jobs for Valkyrie tournament & Crucible sleep_step return jobId immediately and complete cleanly
    const bgTourney = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 24,
      method: 'tools/call',
      params: {
        name: 'odin_valkyrie',
        arguments: { action: 'tournament', goal: 'How do Sodium Channels trigger Action potentials?', background: true },
      },
    });
    const tJobId = bgTourney.result.structuredContent.jobId;
    assert.ok(tJobId);

    const bgSleep = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 25,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'sleep_step', background: true } },
    });
    const sJobId = bgSleep.result.structuredContent.jobId;
    assert.ok(sJobId);

    // Immediate non-blocking huginn call while jobs are queued/running
    const quickSearch = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 26,
      method: 'tools/call',
      params: { name: 'odin_huginn', arguments: { action: 'search', query: 'Sodium' } },
    });
    assert.equal(quickSearch.result.structuredContent.ok, true);

    await new Promise((r) => setTimeout(r, 150));

    const tStatus = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 27,
      method: 'tools/call',
      params: { name: 'odin_valkyrie', arguments: { action: 'job_status', jobId: tJobId } },
    });
    assert.equal(tStatus.result.structuredContent.job.status, 'completed');

    const sStatus = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 28,
      method: 'tools/call',
      params: { name: 'odin_crucible', arguments: { action: 'job_status', jobId: sJobId } },
    });
    assert.equal(sStatus.result.structuredContent.job.status, 'completed');

    const jobsRes = await mcp.router.handleMessage({
      jsonrpc: '2.0',
      id: 29,
      method: 'resources/read',
      params: { uri: 'odin://jobs/active' },
    });
    assert.match(jobsRes.result.contents[0].text, new RegExp(tJobId));
  } finally {
    mcp.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 0.1: Crucible prediction IDs remain monotonic across scoring and restart', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p01-pred-'));
  try {
    const crucible1 = new SindriCrucible({
      workspaceDir: tmpDir,
      initialOptOut: true,
      explicitCaptureChoice: true,
    });
    const p1 = crucible1.registerPrediction({ conceptId: 'CONCEPT:a', statement: 'First claim', probabilityMilli: 700 });
    const p2 = crucible1.registerPrediction({ conceptId: 'CONCEPT:b', statement: 'Second claim', probabilityMilli: 700 });
    assert.notEqual(p1.predictionId, p2.predictionId);

    const scored1 = crucible1.scorePredictionOutcome({ predictionId: p1.predictionId, outcome: true });
    assert.equal(scored1.found, true);

    const p3 = crucible1.registerPrediction({ conceptId: 'CONCEPT:c', statement: 'Third claim', probabilityMilli: 700 });
    assert.equal(new Set([p1.predictionId, p2.predictionId, p3.predictionId]).size, 3);

    // Simulate process restart / reload from persisted config
    const crucible2 = new SindriCrucible({
      workspaceDir: tmpDir,
      initialOptOut: true,
      explicitCaptureChoice: true,
    });
    const p4 = crucible2.registerPrediction({ conceptId: 'CONCEPT:d', statement: 'Fourth claim', probabilityMilli: 700 });
    assert.equal(new Set([p1.predictionId, p2.predictionId, p3.predictionId, p4.predictionId]).size, 4);

    // Ensure pred-2 remained intact and scorable after scoring pred-1, creating pred-3, and restarting
    const scored2 = crucible2.scorePredictionOutcome({ predictionId: p2.predictionId, outcome: false });
    assert.equal(scored2.found, true);
    assert.equal(scored2.totalScored, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 0.2: Crucible repeat flushes keep sidecars flat without sidecars.sidecars nesting', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p02-sidecar-'));
  const session = createHeadlessOdinSession({
    dataRootDir: tmpDir,
    security: {
      maxRole: 'creator',
      defaultObserver: 'creator:syd',
      readOnly: false,
      profile: 'full',
      crucibleOptOut: false,
    },
  });
  try {
    const world = session.getWorld();
    const nuid = 'ODIN-PER-P02-TEST';
    world.cards.set(nuid, {
      nuid,
      title: 'Elena Vance',
      type: 'character',
      sig: 'PER',
      content: 'Public dossier for Elena Vance.',
      fields: {},
      tags: ['public'],
    });
    for (let i = 1; i <= 3; i += 1) {
      session.crucible.recordStep({
        tool: 'odin_huginn',
        action: 'lid',
        observer: 'creator:syd',
        role: 'creator',
        deterministicOrganSolved: true,
        sourceText: `Inspect Elena Vance pass ${i}`,
        targetLoreScriptV5: `@QUERY:lid("Elena Vance")`,
        citedNuids: [nuid],
        tbdBefore: 0,
        tbdAfter: 0,
        rejectReason: 'none',
      });
      const res = session.crucible.flushToSindriRefinery(world);
      assert.equal(res.ok, true);
      assert.ok(res.localSidecarPath);
      assert.equal(fs.existsSync(res.localSidecarPath), true);
      const parsed = JSON.parse(fs.readFileSync(res.localSidecarPath, 'utf8'));
      assert.equal(typeof parsed.sidecars, 'object');
      assert.equal(Object.prototype.hasOwnProperty.call(parsed.sidecars, 'sidecars'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(parsed.sidecars, 'warning'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(parsed.sidecars, 'updatedAt'), false);
      assert.ok(Object.keys(parsed.sidecars).length >= 1);
    }
  } finally {
    session.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 0.4: --read-only mode exposes and allows only readOnlyHint===true tools', async () => {
  for (const profile of ['lite', 'full']) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `odin-p04-ro-${profile}-`));
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: {
        maxRole: 'player',
        defaultObserver: 'player:ro-test',
        readOnly: true,
        profile,
        crucibleOptOut: true,
      },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const listRes = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
      const tools = listRes.result.tools;
      assert.ok(tools.length >= 1);
      for (const tool of tools) {
        assert.equal(
          tool.annotations?.readOnlyHint,
          true,
          `Tool ${tool.name} in ${profile} --read-only must have annotations.readOnlyHint === true`,
        );
      }
      const names = tools.map((t) => t.name);
      for (const banned of ['odin_muninn', 'odin_synthesis', 'odin_cortex', 'odin_crucible', 'odin_mimir', 'odin_valkyrie', '_odin_ui_action']) {
        assert.equal(names.includes(banned), false, `${banned} must not be exposed in ${profile} --read-only mode`);
      }

      const callMuninn = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'odin_muninn', arguments: { action: 'recall', query: 'anything' } },
      });
      assert.ok(callMuninn.error || callMuninn.result?.isError, 'odin_muninn must be blocked in read-only mode');

      const callCrucible = await mcp.router.handleMessage({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'odin_crucible', arguments: { action: 'weaning_gauge' } },
      });
      assert.ok(callCrucible.error || callCrucible.result?.isError, 'odin_crucible must be blocked in read-only mode');
    } finally {
      mcp.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test('Phase 0.5: MCP tools/list schema token-budget checks for full, lite, and lite --read-only', async () => {
  const cases = [
    { label: 'full', profile: 'full', readOnly: false, expectedCount: 13, maxChars: 22500, maxTokens: 5625 },
    { label: 'lite', profile: 'lite', readOnly: false, expectedCount: 6, maxChars: 10800, maxTokens: 2700 },
    { label: 'lite --read-only', profile: 'lite', readOnly: true, expectedCount: 3, maxChars: 5800, maxTokens: 1450 },
  ];

  for (const c of cases) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p05-budget-'));
    const session = createHeadlessOdinSession({
      dataRootDir: tmpDir,
      security: {
        maxRole: c.readOnly ? 'player' : 'creator',
        defaultObserver: c.readOnly ? 'player:eval' : 'creator:syd',
        readOnly: c.readOnly,
        profile: c.profile,
        crucibleOptOut: true,
      },
    });
    const mcp = createOdinMcpServer(session);
    try {
      const listRes = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
      const tools = listRes.result.tools;
      const json = JSON.stringify(tools);
      const chars = json.length;
      const estTokens = Math.ceil(chars / 4);
      console.log(
        `[Phase 0.5 budget] ${c.label}: tools=${tools.length} chars=${chars} estTokens=${estTokens} (ceiling ${c.maxChars} chars / ${c.maxTokens} tok)`,
      );
      assert.equal(tools.length, c.expectedCount, `${c.label} tool count drifted`);
      assert.ok(chars <= c.maxChars, `${c.label} tools/list chars ${chars} exceeded ceiling ${c.maxChars}`);
      assert.ok(estTokens <= c.maxTokens, `${c.label} tools/list estTokens ${estTokens} exceeded ceiling ${c.maxTokens}`);
    } finally {
      mcp.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test('Phase 5.6: cli.js logs startup timing to stderr while keeping stdout valid JSON-RPC and reports clear error when not ready', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-p56-cli-'));
  const cliJs = path.resolve(import.meta.dirname, '..', 'packages', 'mcp', 'dist', 'cli.js');
  try {
    const runResult = await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', cliJs, '--data-dir', tmpDir, '--headless-only'],
        { stdio: ['pipe', 'pipe', 'pipe'] },
      );
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (d) => { stdout += d; });
      child.stderr.on('data', (d) => { stderr += d; });
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, stdout, stderr }));
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
      child.stdin.end();
    });
    assert.equal(runResult.code, 0, `Expected exit 0, stderr=${runResult.stderr}`);
    assert.match(runResult.stderr, /\[odin-mcp\] ready in \d+ms/);
    const firstLine = runResult.stdout.trim().split(/\r?\n/)[0];
    const parsed = JSON.parse(firstLine);
    assert.equal(parsed.id, 1);
    assert.ok(parsed.result?.serverInfo?.name);

    // Locked workspace must fail fast with a clear readiness error on stderr
    const holder = createHeadlessOdinSession({ dataRootDir: tmpDir });
    try {
      const failResult = await new Promise((resolve, reject) => {
        const child = spawn(
          process.execPath,
          ['--max-old-space-size=96', '--max-semi-space-size=2', cliJs, '--data-dir', tmpDir, '--headless-only'],
          { stdio: ['pipe', 'pipe', 'pipe'] },
        );
        let stderr = '';
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (d) => { stderr += d; });
        child.on('error', reject);
        child.on('close', (code) => resolve({ code, stderr }));
      });
      assert.equal(failResult.code, 1);
      assert.match(failResult.stderr, /ODIN is not ready:/);
    } finally {
      holder.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
