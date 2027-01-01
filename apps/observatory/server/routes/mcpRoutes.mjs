// @target: /apps/observatory/server/routes/mcpRoutes.mjs | @lang: javascript | @theory: Streamable HTTP MCP & Live Hlidskjalf Sync
// @intent: Mount Odin's @workspace/mcp server directly onto Observatory's loopback HTTP server (/mcp) bound to the live rt.state vault session.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  MetacognitiveRspEngine,
  classifyEntitySig,
  filterCardForObserver,
  getDefaultYggdrasilLexicon,
  isCardHeimdallBoundaryRestricted,
  isShadowTemplate,
  projectCognitiveNodeForObserver,
  stripShadowBoxText,
} from '../../../../packages/core/dist/index.js';
import {
  CartridgeConsole,
  HelheimPager,
  MyceliumNetwork,
  SealShardedRomReader,
  compileSealShardedRom,
  loadWorkspaceManifest,
  resolveWorkspacePaths,
} from '../../../../packages/core-store-json/dist/index.js';
import {
  SindriCrucible,
  OdinMcpJobManager,
  createOdinMcpServer,
  createSleipnirReflexRegistry,
  createSecurityConfigFromEnv,
  kvasirResolveCardRef,
} from '../../../../packages/mcp/dist/index.js';
import { ROOT_ANCHOR_NUID } from '../httpUtils.mjs';
import {
  DATA_ROOT_DIR,
  appendSleepTelemetryEvent,
  getActiveWorkspacePaths,
  getDefaultLoopbackConfig,
  recordTrace,
  rt,
  semanticIndex,
} from '../runtimeState.mjs';
import { buildTaskRunnerCtx } from '../nornAndHeartbeat.mjs';
import { stepTask } from '../../taskRunner.mjs';
import {
  allocateNextNuid,
  ensureBeliefLedger,
  ensureNarratorReadingStore,
  findCardByRef,
  getWorkspaceOdrerirBlobStore,
  loadWorkspaceIntoSession,
  reindexWorldSemantics,
  syncWorldAndPersist,
} from '../vaultSession.mjs';

const MAX_HTTP_MCP_SESSIONS = 32;
const MAX_MCP_CALL_LOG = 50;
const httpMcpSessions = new Map();
const mcpCallHistory = [];
const mcpToolStats = {
  totalCalls: 0,
  errorCalls: 0,
  byTool: Object.create(null),
  boxLidDiscipline: {
    lidAndContextCalls: 0,
    openBoxCalls: 0,
  },
};

const LID_CONTEXT_ACTIONS = new Set(['lid', 'search', 'bfs', 'path', 'parents', 'children', 'lookup', 'context', 'recall']);

function recordMcpToolTelemetry(ev) {
  mcpToolStats.totalCalls += 1;
  if (!ev.ok || ev.isError) mcpToolStats.errorCalls += 1;

  if (!Object.prototype.hasOwnProperty.call(mcpToolStats.byTool, ev.toolName)) {
    mcpToolStats.byTool[ev.toolName] = { calls: 0, errors: 0, totalMs: 0 };
  }
  const bucket = mcpToolStats.byTool[ev.toolName];
  bucket.calls += 1;
  if (!ev.ok || ev.isError) bucket.errors += 1;
  bucket.totalMs += Math.max(0, Number(ev.durationMs ?? 0));

  if (ev.toolName === 'odin_huginn' && ev.action === 'open') {
    mcpToolStats.boxLidDiscipline.openBoxCalls += 1;
  } else if (
    (ev.toolName === 'odin_huginn' && (!ev.action || LID_CONTEXT_ACTIONS.has(ev.action))) ||
    (ev.toolName === 'odin_muninn' && (!ev.action || LID_CONTEXT_ACTIONS.has(ev.action)))
  ) {
    mcpToolStats.boxLidDiscipline.lidAndContextCalls += 1;
  }

  const sanitizedEntry = {
    timestamp: ev.timestamp,
    sessionId: String(ev.sessionId ?? '').slice(0, 12),
    toolName: ev.toolName,
    action: ev.action ?? null,
    argKeys: Array.isArray(ev.argKeys) ? ev.argKeys.slice(0, 12) : [],
    durationMs: Math.max(0, Number(ev.durationMs ?? 0)),
    ok: Boolean(ev.ok),
    isError: Boolean(ev.isError),
    ...(ev.errorCode ? { errorCode: String(ev.errorCode) } : {}),
  };
  mcpCallHistory.unshift(sanitizedEntry);
  if (mcpCallHistory.length > MAX_MCP_CALL_LOG) {
    mcpCallHistory.length = MAX_MCP_CALL_LOG;
  }

  const label = `${ev.toolName}${ev.action ? `:${ev.action}` : ''}`;
  recordTrace(
    'MCP Server',
    ev.ok ? 'tool_ok' : 'tool_err',
    `${label} (${sanitizedEntry.durationMs}ms, session=${sanitizedEntry.sessionId || 'local'})`,
  );
  appendSleepTelemetryEvent({
    eventType: 'mcp_tool_call',
    system: 'MCP',
    toolName: ev.toolName,
    action: ev.action ?? null,
    durationMs: sanitizedEntry.durationMs,
    ok: sanitizedEntry.ok,
    isError: sanitizedEntry.isError,
    argKeys: sanitizedEntry.argKeys,
    ...(ev.errorCode ? { errorCode: String(ev.errorCode) } : {}),
  });
}

export function getMcpStatusSnapshot() {
  const security = createSecurityConfigFromEnv();
  const sessions = [];
  let visibleToolNames = [];
  let availableToolCount = 0;
  for (const [k, v] of httpMcpSessions.entries()) {
    sessions.push({
      sessionId: k.slice(0, 12),
      lastUsedAt: v.lastUsedAt,
    });
    if (visibleToolNames.length === 0 && v.server) {
      visibleToolNames = v.server.getVisibleTools().map((t) => t.name);
      availableToolCount = v.server.allTools.length;
    }
  }
  const byToolCopy = {};
  for (const [k, v] of Object.entries(mcpToolStats.byTool)) {
    byToolCopy[k] = {
      calls: v.calls,
      errors: v.errors,
      totalMs: v.totalMs,
      avgMs: v.calls > 0 ? Math.round((v.totalMs / v.calls) * 10) / 10 : 0,
    };
  }
  return {
    endpoint: '/mcp',
    activeSessions: httpMcpSessions.size,
    maxSessions: MAX_HTTP_MCP_SESSIONS,
    workspaceId: rt.activeWorkspaceId || 'default',
    profile: security.profile,
    readOnly: security.readOnly,
    availableToolCount: availableToolCount || 11,
    visibleToolNames,
    stats: {
      totalCalls: mcpToolStats.totalCalls,
      errorCalls: mcpToolStats.errorCalls,
      byTool: byToolCopy,
      boxLidDiscipline: { ...mcpToolStats.boxLidDiscipline },
    },
    recentCalls: mcpCallHistory.slice(0, 25),
    sessions,
  };
}

export async function runLiveMcpSelfTest() {
  const startedAt = Date.now();
  const sessionKey = 'odin-mcp-selftest';
  const wsPaths = getActiveWorkspacePaths();
  const testServer = createObservatoryMcpServerForSession(sessionKey, wsPaths);
  const checks = [];

  const runRpc = async (id, name, method, params) => {
    const t0 = Date.now();
    try {
      const resp = await testServer.router.handleMessage(
        { jsonrpc: '2.0', id, method, params },
        sessionKey,
      );
      const errObj = resp?.error;
      const isToolErr = Boolean(resp?.result?.isError);
      const ok = !errObj && !isToolErr;
      checks.push({
        name,
        ok,
        durationMs: Math.max(0, Date.now() - t0),
        detail: errObj
          ? errObj.message
          : (isToolErr
            ? String(resp?.result?.content?.[0]?.text ?? 'Tool error').slice(0, 140)
            : 'OK'),
      });
      return resp;
    } catch (err) {
      checks.push({
        name,
        ok: false,
        durationMs: Math.max(0, Date.now() - t0),
        detail: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  };

  try {
    await runRpc(1, 'initialize', 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'odin-observatory-selftest', version: '1.0.0' },
    });
    const listRes = await runRpc(2, 'tools/list', 'tools/list', {});
    const visibleTools = Array.isArray(listRes?.result?.tools)
      ? listRes.result.tools.map((t) => t.name)
      : [];
    await runRpc(3, 'odin_huginn:search', 'tools/call', {
      name: 'odin_huginn',
      arguments: { action: 'search', query: 'Odin', asObserver: 'external:selftest', asRole: 'npc-agent' },
    });
    await runRpc(4, 'odin_muninn:token_metrics', 'tools/call', {
      name: 'odin_muninn',
      arguments: {
        action: 'token_metrics',
        prose: 'Odin keeps canonical memory and symbolic graphs outside the transformer context window.',
      },
    });
    await runRpc(5, 'odin_solver:csp_solve', 'tools/call', {
      name: 'odin_solver',
      arguments: {
        action: 'csp_solve',
        variables: [
          { id: 'slot_a', domain: ['alpha', 'beta'] },
          { id: 'slot_b', domain: ['alpha', 'beta'] },
        ],
        constraints: [{ kind: 'all_different', variables: ['slot_a', 'slot_b'] }],
        cspMode: 'solve_one',
      },
    });
    const ok = checks.every((c) => c.ok);
    return {
      ok,
      durationMs: Math.max(0, Date.now() - startedAt),
      visibleTools,
      checks,
      stats: getMcpStatusSnapshot().stats,
    };
  } finally {
    try {
      testServer.close();
    } catch {
      // ignore close errors
    }
  }
}

export function createObservatoryMcpSessionAdapter(sessionKey, wsPaths) {
  const security = createSecurityConfigFromEnv();
  const crucible = new SindriCrucible({
    workspaceDir: wsPaths.dir,
    initialOptOut: security.crucibleOptOut,
    explicitCaptureChoice: security.crucibleCaptureExplicit,
  });
  const jobs = new OdinMcpJobManager();
  const rspEngine = new MetacognitiveRspEngine();
  const mountedSpecialistOrgans = new Set(
    security.profile === 'full'
      ? [
          'odin_yggdrasil',
          'odin_lorescript',
          'odin_norn',
          'odin_valkyrie',
          'odin_synthesis',
          'odin_cortex',
          'odin_crucible',
        ]
      : [],
  );

  return {
    mode: 'observatory',
    dataRootDir: DATA_ROOT_DIR,
    security,
    crucible,
    jobs,
    mountedSpecialistOrgans,
    getEngine: () => rt.state.engine,
    getWorld: () => rt.state.engine.store.getWorld('default'),
    getWorldId: () => 'default',
    getLexicon: () => getDefaultYggdrasilLexicon(),
    getGeriFrekiIndex: () => {
      reindexWorldSemantics(false);
      return semanticIndex;
    },
    getSituationalCortex: () => rt.state.situationalCortex,
    getEchoCooling: () => rt.state.echoCooling,
    getBehavioralControlState: () => rt.state.behavioralControlState,
    setBehavioralControlState(next) {
      rt.state.behavioralControlState = next;
    },
    getYmirOrgan: () => rt.state.ymirOrgan,
    getSleipnirRegistry() {
      if (!rt.state.reflexRegistry) {
        rt.state.reflexRegistry = createSleipnirReflexRegistry({ workspaceDir: wsPaths.dir, readOnly: false });
      }
      return rt.state.reflexRegistry;
    },
    getRspEngine: () => rspEngine,
    getBeliefLedger: () => ensureBeliefLedger(),
    getNarratorReadingStore: () => ensureNarratorReadingStore(),
    getMountedCartridges: () => rt.state.mountedCartridges,
    getActiveWorkspaceId: () => rt.activeWorkspaceId || 'default',
    getWorkspacePaths: () => getActiveWorkspacePaths(),
    getWorkspaceManifest: () => rt.activeWorkspaceManifest,
    listWorkspaces() {
      const out = [
        {
          id: 'default',
          name:
            loadWorkspaceManifest(path.join(DATA_ROOT_DIR, 'odin-default-workspace.json'))?.name ??
            'Default Canon Vault',
          active: (rt.activeWorkspaceId || 'default') === 'default',
          dir: DATA_ROOT_DIR,
        },
      ];
      const wsBase = path.join(DATA_ROOT_DIR, 'workspaces');
      if (fs.existsSync(wsBase)) {
        for (const entry of fs.readdirSync(wsBase, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const p = resolveWorkspacePaths(DATA_ROOT_DIR, entry.name);
          const m = loadWorkspaceManifest(p.manifestPath);
          out.push({
            id: p.id,
            name: m?.name ?? p.id,
            active: rt.activeWorkspaceId === p.id,
            dir: p.dir,
          });
        }
      }
      return out;
    },
    switchWorkspace(workspaceId) {
      if (security.workspaceLocked) {
        throw new Error('Workspace switching is locked by Heimdall security configuration.');
      }
      const nextManifest = loadWorkspaceIntoSession(workspaceId);
      const nextPaths = getActiveWorkspacePaths();
      crucible.rebindWorkspaceDir(nextPaths.dir);
      const entry = httpMcpSessions.get(sessionKey);
      if (entry) entry.workspaceDir = nextPaths.dir;
      return nextManifest;
    },
    allocateNextNuid(title, sig) {
      const world = rt.state.engine.store.getWorld('default');
      const resolvedSig = (sig?.trim() || classifyEntitySig({ title })?.sig || 'CPT').toUpperCase();
      return allocateNextNuid(world, 'ODIN', resolvedSig, title, 'MCP');
    },
    resolveVisibleCardRefDetailed(ref, observer, role, options) {
      const world = rt.state.engine.store.getWorld('default');
      return kvasirResolveCardRef(
        world,
        ref,
        { observer, role, actingForCreator: role === 'creator' },
        options,
      );
    },
    findVisibleCardByRef(ref, observer, role) {
      const world = rt.state.engine.store.getWorld('default');
      const res = kvasirResolveCardRef(world, ref, {
        observer,
        role,
        actingForCreator: role === 'creator',
      });
      return res.ok ? res.card : null;
    },
    readCardBoxContent(card, observer, role) {
      const world = rt.state.engine.store.getWorld('default');
      const effRole = role ?? security.maxRole;
      const effObserver = observer ?? security.defaultObserver;
      const shadowEnabled = Boolean(world.settings.shadowEnabled);
      if (
        !shadowEnabled &&
        (String(card.sig ?? '').toUpperCase() === 'SEX' || isShadowTemplate(card.templateId ?? ''))
      ) {
        return '';
      }
      const liveCard = world.cards.get(card.nuid) ?? card;
      if (effRole !== 'creator') {
        const bState = liveCard.boundary?.state ?? card.boundary?.state ?? 'open';
        const clearance = liveCard.boundary?.clearance ?? card.boundary?.clearance ?? 'public';
        if (
          bState === 'sealed' ||
          bState === 'isolated' ||
          clearance === 'author-only' ||
          clearance === 'hidden' ||
          isCardHeimdallBoundaryRestricted(world, liveCard)
        ) {
          return '';
        }
        if (!filterCardForObserver(world, liveCard, { observer: effObserver, role: effRole, actingForCreator: false })) {
          return '';
        }
      }
      const rawContentRef =
        typeof liveCard.fields?.contentRef === 'string' && liveCard.fields.contentRef.trim().length > 0
          ? liveCard.fields.contentRef.trim()
          : typeof card.fields?.contentRef === 'string' && card.fields.contentRef.trim().length > 0
            ? card.fields.contentRef.trim()
            : '';
      const raw =
        rawContentRef.length > 0
          ? getWorkspaceOdrerirBlobStore().readByContentRef(rawContentRef, card.nuid)
          : typeof card.content === 'string' && card.content.trim().length > 0
            ? card.content
            : (getWorkspaceOdrerirBlobStore().read(card.nuid) ?? card.content ?? '');
      if (shadowEnabled) return raw;
      return stripShadowBoxText(raw);
    },
    extractCardLid(card, observer, role) {
      const world = rt.state.engine.store.getWorld('default');
      return projectCognitiveNodeForObserver(world, card.nuid, {
        observer,
        role,
        actingForCreator: role === 'creator',
      });
    },
    countVisibleTbds(observer, role) {
      const frontier = rt.state.engine.queries.tbd.frontier({
        worldId: 'default',
        observer,
        role,
        actingForCreator: role === 'creator',
      });
      if (Array.isArray(frontier)) return frontier.length;
      if (Array.isArray(frontier?.items)) return frontier.items.length;
      return 0;
    },
    persistVault() {
      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
    },
    reindexSemantics() {
      reindexWorldSemantics(true);
    },
    touchActivity() {
      // Observatory manages its own idle heartbeat timer via vaultSession.mjs
    },
    getIdleSleepStatus() {
      return null;
    },
    getLastConsolidationReceipt() {
      return rt.state.lastMcpConsolidationReceipt ?? null;
    },
    setLastConsolidationReceipt(entry) {
      rt.state.lastMcpConsolidationReceipt = entry;
    },
    compileWorkspaceRom() {
      const world = rt.state.engine.store.getWorld('default');
      const liveCards = Array.from(world.cards.values()).filter((c) => c && !c.deleted);
      const romDir = path.join(wsPaths.dir, 'rom');
      const report = compileSealShardedRom(romDir, liveCards, world.links);
      if (rt.state.cartridgeConsole) {
        for (const id of rt.state.cartridgeConsole.listCartridgeIds()) {
          rt.state.cartridgeConsole.unmountCartridge(id);
        }
      }
      rt.state.cartridgeConsole = new CartridgeConsole({ walPath: path.join(romDir, 'delta.wal.jsonl') });
      rt.state.cartridgeConsole.mountCartridge('primary', romDir, 'creator');
      return report;
    },
    getRomStatus(role) {
      const romDir = path.join(wsPaths.dir, 'rom');
      if (!fs.existsSync(path.join(romDir, 'manifest.json'))) {
        return { mounted: false, romDir, openedShards: [], beaconCount: 0, crossingCount: 0, deltaCardCount: 0 };
      }
      const reader = new SealShardedRomReader(romDir, role);
      try {
        return {
          mounted: Boolean(rt.state.cartridgeConsole?.getCartridge('primary')),
          romDir,
          openedShards: reader.getOpenedShards(),
          beaconCount: reader.getPinnedLod2Beacons().length,
          crossingCount: reader.getVisibleCrossings().length,
          deltaCardCount: rt.state.cartridgeConsole?.delta.getDeltaCounts().edits ?? 0,
        };
      } finally {
        reader.close();
      }
    },
    getCartridgeConsole() {
      if (!rt.state.cartridgeConsole) {
        rt.state.cartridgeConsole = new CartridgeConsole({ walPath: path.join(wsPaths.dir, 'rom', 'delta.wal.jsonl') });
      }
      return rt.state.cartridgeConsole;
    },
    getMyceliumNetwork() {
      if (!rt.state.myceliumNetwork) {
        rt.state.myceliumNetwork = new MyceliumNetwork();
      }
      return rt.state.myceliumNetwork;
    },
    getHelheimPager() {
      if (!rt.state.colanderPager) {
        rt.state.colanderPager = new HelheimPager(path.join(wsPaths.dir, 'colander.cold.jsonl'));
      }
      return rt.state.colanderPager;
    },
    async stepTaskCard(taskNuidOrRef, observer, role) {
      const pureMode = process.env.ODIN_PURE_MODE === '1' || process.env.ODIN_DISABLE_LM === '1';
      return stepTask(
        taskNuidOrRef,
        buildTaskRunnerCtx(
          observer,
          role,
          pureMode ? null : getDefaultLoopbackConfig(),
          pureMode ? { queueManaged: true, disablePassiveLm: true } : { queueManaged: true },
        ),
      );
    },
    close() {
      jobs.cancelAll();
    },
  };
}

function createObservatoryMcpServerForSession(sessionKey, wsPaths) {
  const sessionAdapter = createObservatoryMcpSessionAdapter(sessionKey, wsPaths);
  return createOdinMcpServer(sessionAdapter, {
    onToolCall: recordMcpToolTelemetry,
  });
}

function getOrCreateObservatoryMcpServer(sessionKey) {
  const wsPaths = getActiveWorkspacePaths();
  const existing = httpMcpSessions.get(sessionKey);
  if (existing && existing.workspaceDir === wsPaths.dir) {
    existing.lastUsedAt = Date.now();
    return existing.server;
  }
  if (existing) {
    try {
      existing.server.close();
    } catch {
      // ignore
    }
    httpMcpSessions.delete(sessionKey);
  }
  if (httpMcpSessions.size >= MAX_HTTP_MCP_SESSIONS) {
    let oldestKey = null;
    let oldestTs = Infinity;
    for (const [k, v] of httpMcpSessions.entries()) {
      if (v.lastUsedAt < oldestTs) {
        oldestTs = v.lastUsedAt;
        oldestKey = k;
      }
    }
    if (oldestKey !== null) {
      try {
        httpMcpSessions.get(oldestKey)?.server.close();
      } catch {
        // ignore
      }
      httpMcpSessions.delete(oldestKey);
    }
  }
  const server = createObservatoryMcpServerForSession(sessionKey, wsPaths);
  httpMcpSessions.set(sessionKey, { server, workspaceDir: wsPaths.dir, lastUsedAt: Date.now() });
  return server;
}

export async function handleMcpRoutes(req, res, url) {
  if (url.pathname !== '/mcp') return false;
  const rawSid = req.headers['mcp-session-id'];
  const sessionKey =
    typeof rawSid === 'string' && rawSid.trim() ? rawSid.trim() : `http-${randomUUID()}`;
  const mcpServer = getOrCreateObservatoryMcpServer(sessionKey);
  await mcpServer.handleHttp(req, res, { resolvedSessionId: sessionKey });
  if (req.method === 'DELETE') {
    const entry = httpMcpSessions.get(sessionKey);
    if (entry) {
      try {
        entry.server.close();
      } catch {
        // ignore
      }
      httpMcpSessions.delete(sessionKey);
    }
  }
  return true;
}
