// @target: /packages/mcp/src/server.ts | @lang: typescript | @theory: Neuro-Cognitive Exocortex & Crucible Orchestration
// @intent: Assemble the complete Odin MCP server (11 Pantheon tools, dynamic lite/full profiles, Heimdall read-only filtering, odin:// + ui:// resources, and cognitive prompts) over any OdinMcpSession.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { OdinMcpSession } from './headlessSession';
import {
  attachStdioTransport,
  createMcpProtocolRouter,
  handleStreamableHttpMcp,
  type McpToolCallTelemetryEvent,
  type McpToolDefinition,
  type OdinMcpProtocolRouter,
} from './protocol';
import { listOdinMcpPrompts } from './prompts';
import {
  listOdinMcpResourceTemplates,
  listOdinMcpResources,
  readOdinMcpResource,
} from './resources';
import { READ_ONLY_SAFE_TOOLS } from './security';
import { createCognitiveAndSindriTools } from './tools/cognitiveTools';
import { createCorePantheonTools } from './tools/pantheonTools';

export const ODIN_MCP_INSTRUCTIONS = [
  'Odin Neuro-Cognitive Contextual Language Model (NCCLM) MCP Server.',
  '1. STRICT BOX & LID (Recommended Recipe): Search with `odin_huginn` (`search`, `ask`, `lid`, `bfs`, `path`) or `odin_muninn` (`context`) first, then call `odin_huginn` (`action: "open"`) only for the specific card you need.',
  '2. SYMBOLIC CO-PROCESSORS: Offload constraint puzzles (`odin_solver` `csp_solve`), highest-information clue picking (`next_best_clue`, `bayes_voi`), multi-hypothesis debate (`odin_valkyrie` `tournament`), and multi-source evidence weighing (`odin_synthesis` `weigh_evidence`) to Odin instead of guessing.',
  '3. HONEST [TBD] & VERIFIED WRITES: Never coerce `[TBD]` unknowns to `0`. Mutate canon via `odin_mimir` (with undoable `batchId`) or `odin_valkyrie` (`promote` via Freya).',
  '4. MEMORY EFFICIENCY (`--profile=lite` Recommended): Use `--profile=lite` for low-memory / lean `tools/list` sessions and call `odin_huginn({ action: "mount_organ", query: "all" })` to mount specialist Pantheon tools on demand.',
].join('\n');

export const ODIN_MCP_READ_ONLY_INSTRUCTIONS = [
  'Odin Neuro-Cognitive Contextual Language Model (NCCLM) MCP Server (READ-ONLY).',
  '1. STRICT BOX & LID (Recommended Recipe): Search with `odin_huginn` (`search`, `ask`, `lid`, `bfs`, `path`) and read-only `odin://` resources first, then call `odin_huginn` (`action: "open"`) only for the specific card you need.',
  '2. SYMBOLIC CO-PROCESSORS: Use `odin_solver` (`csp_solve`, `next_best_clue`, `bayes_voi`, `mcts_search`, `influence_diffuse`) and `odin_lorescript` (`compile`, `eval`, `query`, `lint`, `gbnf_grammar`).',
  '3. HONEST [TBD]: Never coerce `[TBD]` unknowns to `0`. Mutating tools (`odin_mimir`, `odin_muninn`, `odin_yggdrasil`, `odin_norn`, `odin_valkyrie`, `odin_synthesis`, `odin_cortex`, `odin_crucible`) are disabled in this read-only session.',
].join('\n');

export interface OdinMcpServerInstance {
  readonly session: OdinMcpSession;
  readonly router: OdinMcpProtocolRouter;
  readonly allTools: readonly McpToolDefinition[];
  getVisibleTools(): readonly McpToolDefinition[];
  handleHttp(
    req: IncomingMessage,
    res: ServerResponse,
    options?: { resolvedSessionId?: string },
  ): Promise<void>;
  attachStdio(options?: {
    input?: NodeJS.ReadableStream;
    output?: NodeJS.WritableStream;
    onClose?: () => void;
  }): { close: () => void };
  close(): void;
}

export interface CreateOdinMcpServerOptions {
  readonly onToolCall?: (ev: McpToolCallTelemetryEvent) => void;
}

export function createOdinMcpServer(
  session: OdinMcpSession,
  options: CreateOdinMcpServerOptions = {},
): OdinMcpServerInstance {
  const allTools: McpToolDefinition[] = [
    ...createCorePantheonTools(session),
    ...createCognitiveAndSindriTools(session),
  ];
  const toolByName = new Map<string, McpToolDefinition>(allTools.map((t) => [t.name, t]));

  const isToolEnabled = (t: McpToolDefinition): boolean => {
    if (session.security.readOnly && (!READ_ONLY_SAFE_TOOLS.has(t.name) || t.readOnlyHint !== true)) {
      return false;
    }
    if (t.organGroup === 'app') return true;
    if (t.organGroup === 'core') return true;
    return session.mountedSpecialistOrgans.has(t.name);
  };

  const getVisibleTools = (): readonly McpToolDefinition[] => allTools.filter(isToolEnabled);

  const router = createMcpProtocolRouter({
    serverName: 'odin-cognition',
    serverVersion: '1.0.0',
    instructions: session.security.readOnly ? ODIN_MCP_READ_ONLY_INSTRUCTIONS : ODIN_MCP_INSTRUCTIONS,
    getVisibleTools,
    findToolForExecution: (name) => {
      const tool = toolByName.get(name);
      if (!tool) return undefined;
      if (session.security.readOnly && (!READ_ONLY_SAFE_TOOLS.has(tool.name) || tool.readOnlyHint !== true)) {
        return undefined;
      }
      // Allow direct execution of specialist tools even before mount_organ if client knows the tool name,
      // while keeping tools/list compact in lite mode!
      return tool;
    },
    listResources: () => listOdinMcpResources(),
    listResourceTemplates: () => listOdinMcpResourceTemplates(),
    readResource: (uri) => readOdinMcpResource(session, uri),
    listPrompts: () => listOdinMcpPrompts(),
    onToolCall: (ev) => {
      session.touchActivity?.();
      options.onToolCall?.(ev);
    },
  });

  return {
    session,
    router,
    allTools,
    getVisibleTools,
    handleHttp: (req, res, httpOptions) =>
      handleStreamableHttpMcp(req, res, router, {
        ...(httpOptions?.resolvedSessionId ? { resolvedSessionId: httpOptions.resolvedSessionId } : {}),
        getExtraHeaders: () => ({
          'X-Odin-Workspace-Id': session.getActiveWorkspaceId(),
          'X-Odin-Mode': session.mode,
        }),
      }),
    attachStdio: (opts) => attachStdioTransport(router, opts),
    close: () => session.close(),
  };
}
