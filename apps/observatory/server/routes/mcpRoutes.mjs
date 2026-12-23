// @target: /apps/observatory/server/routes/mcpRoutes.mjs | @lang: javascript | @theory: Streamable HTTP MCP & Live Hlidskjalf Sync
// @intent: Mount Odin's @workspace/mcp server directly onto Observatory's loopback HTTP server (/mcp) bound to the live rt.state vault session.

import fs from 'node:fs';
import path from 'node:path';
import {
  MetacognitiveRspEngine,
  classifyEntitySig,
  filterCardForObserver,
  getDefaultYggdrasilLexicon,
  projectCognitiveNodeForObserver,
} from '../../../../packages/core/dist/index.js';
import {
  loadWorkspaceManifest,
  resolveWorkspacePaths,
} from '../../../../packages/core-store-json/dist/index.js';
import {
  OdinInwardCrucible,
  OdinMcpJobManager,
  createOdinMcpServer,
  createSecurityConfigFromEnv,
} from '../../../../packages/mcp/dist/index.js';
import { ROOT_ANCHOR_NUID } from '../httpUtils.mjs';
import {
  DATA_ROOT_DIR,
  getActiveWorkspacePaths,
  getDefaultLoopbackConfig,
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
  getWorkspaceBodyBlobStore,
  loadWorkspaceIntoSession,
  reindexWorldSemantics,
  syncWorldAndPersist,
} from '../vaultSession.mjs';

const MAX_HTTP_MCP_SESSIONS = 32;
const httpMcpSessions = new Map();

export function createObservatoryMcpSessionAdapter(sessionKey, wsPaths) {
  const security = createSecurityConfigFromEnv();
  const crucible = new OdinInwardCrucible({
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
    getSemanticIndex: () => semanticIndex,
    getSituationalCortex: () => rt.state.situationalCortex,
    getEchoCooling: () => rt.state.echoCooling,
    getBehavioralControlState: () => rt.state.behavioralControlState,
    setBehavioralControlState(next) {
      rt.state.behavioralControlState = next;
    },
    getYmirOrgan: () => rt.state.ymirOrgan,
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
    findVisibleCardByRef(ref, observer, role) {
      const world = rt.state.engine.store.getWorld('default');
      const raw = findCardByRef(world, ref);
      if (!raw || raw.deleted) return null;
      return filterCardForObserver(world, raw, { observer, role });
    },
    readCardBoxContent(card) {
      if (typeof card.content === 'string' && card.content.trim().length > 0) {
        return card.content;
      }
      return getWorkspaceBodyBlobStore().read(card.nuid) ?? card.content ?? '';
    },
    extractCardLid(card, observer, role) {
      const world = rt.state.engine.store.getWorld('default');
      return projectCognitiveNodeForObserver(world, card.nuid, { observer, role });
    },
    countVisibleTbds(observer, role) {
      const frontier = rt.state.engine.queries.tbd.frontier({
        worldId: 'default',
        observer,
        role,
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
  return createOdinMcpServer(sessionAdapter);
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
    typeof rawSid === 'string' && rawSid.trim() ? rawSid.trim() : 'default-http';
  const mcpServer = getOrCreateObservatoryMcpServer(sessionKey);
  await mcpServer.handleHttp(req, res);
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
