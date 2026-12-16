// @target: /apps/observatory/server/routes/mcpRoutes.mjs | @lang: javascript | @theory: Streamable HTTP MCP & Live Hlidskjalf Sync
// @intent: Mount Odin's @workspace/mcp server directly onto Observatory's loopback HTTP server (/mcp) bound to the live rt.state vault session.

import fs from 'node:fs';
import path from 'node:path';
import {
  MetacognitiveRspEngine,
  classifyEntitySig,
  extractCognitiveNode,
  filterCardForObserver,
  getDefaultYggdrasilLexicon,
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
  rt,
  semanticIndex,
} from '../runtimeState.mjs';
import {
  allocateNextNuid,
  ensureBeliefLedger,
  findCardByRef,
  getWorkspaceBodyBlobStore,
  loadWorkspaceIntoSession,
  reindexWorldSemantics,
  syncWorldAndPersist,
} from '../vaultSession.mjs';

let cachedMcpInstance = null;
let cachedWorkspaceDir = '';

function getOrCreateObservatoryMcpServer() {
  const wsPaths = getActiveWorkspacePaths();
  if (cachedMcpInstance && cachedWorkspaceDir === wsPaths.dir) {
    return cachedMcpInstance;
  }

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

  const sessionAdapter = {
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
    getYmirOrgan: () => rt.state.ymirOrgan,
    getRspEngine: () => rspEngine,
    getBeliefLedger: () => ensureBeliefLedger(),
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
      cachedWorkspaceDir = nextPaths.dir;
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
      const filtered = filterCardForObserver(world, card, { observer, role }) ?? card;
      return extractCognitiveNode(filtered, { links: world.links });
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
    close() {
      jobs.cancelAll();
    },
  };

  cachedWorkspaceDir = wsPaths.dir;
  cachedMcpInstance = createOdinMcpServer(sessionAdapter);
  return cachedMcpInstance;
}

export async function handleMcpRoutes(req, res, url) {
  if (url.pathname !== '/mcp') return false;
  const mcpServer = getOrCreateObservatoryMcpServer();
  await mcpServer.handleHttp(req, res);
  return true;
}
