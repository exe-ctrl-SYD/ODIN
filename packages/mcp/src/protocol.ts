// @target: /packages/mcp/src/protocol.ts | @lang: typescript | @theory: Distributed Systems & Formal RPC Framing
// @intent: Zero-dependency MCP JSON-RPC 2.0 router supporting stdio, Streamable HTTP (/mcp), dynamic tools/list_changed, resource subscriptions, prompts, roots, and SEP-1865 MCP Apps metadata.

import type { IncomingMessage, ServerResponse } from 'node:http';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isLoopbackRemoteAddress } from './security';

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'] as const;
export const DEFAULT_MCP_PROTOCOL_VERSION = '2025-03-26';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params?: Record<string, unknown>;
}

export interface McpToolUiMeta {
  ui?: {
    resourceUri?: string;
    visibility?: ReadonlyArray<'model' | 'app'>;
  };
  'com.google.antigravity/ui'?: {
    entrypoints?: ReadonlyArray<{
      type: 'aux_pane' | 'global';
      title?: string;
      hideFloatingComposer?: boolean;
    }>;
  };
}

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
}

export interface McpToolDefinition<TSchema extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  title?: string;
  description: string;
  schema: TSchema;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  organGroup: 'core' | 'specialist' | 'app';
  _meta?: McpToolUiMeta;
  handler: (args: z.infer<TSchema>, rpcCtx: McpRequestContext) => Promise<McpToolResult> | McpToolResult;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
  _meta?: Record<string, unknown>;
}

export interface McpResourceTemplateDefinition {
  uriTemplate: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpResourceReadResult {
  uri: string;
  mimeType: string;
  text: string;
  _meta?: Record<string, unknown>;
}

export interface McpPromptArgument {
  name: string;
  description: string;
  required?: boolean;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments?: readonly McpPromptArgument[];
  render: (args: Record<string, string>) => {
    description: string;
    messages: Array<{
      role: 'user' | 'assistant';
      content: { type: 'text'; text: string };
    }>;
  };
}

export interface McpRequestContext {
  sessionId: string;
  clientInfo?: { name?: string; version?: string };
  roots: ReadonlyArray<{ uri: string; name?: string }>;
  notifyToolsListChanged: () => void;
  notifyResourceUpdated: (uri: string) => void;
}

/**
 * Lightweight Zod -> JSON Schema Draft-07 compiler covering objects, enums, arrays,
 * unions, literals, primitives, defaults, optionals, and descriptions without extra npm deps.
 */
const zodJsonSchemaCache = new WeakMap<z.ZodTypeAny, Record<string, unknown>>();

export function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const cached = zodJsonSchemaCache.get(schema);
  if (cached) return cached;
  const computed = computeZodToJsonSchema(schema);
  zodJsonSchemaCache.set(schema, computed);
  return computed;
}

function computeZodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const def = (schema as unknown as { _def?: Record<string, unknown> })?._def ?? {};
  const typeName = String(def.typeName ?? '');
  const description = typeof schema.description === 'string' ? schema.description : undefined;
  const withDesc = (obj: Record<string, unknown>): Record<string, unknown> =>
    description ? { ...obj, description } : obj;

  if (typeName === 'ZodOptional' || typeName === 'ZodNullable') {
    const inner = zodToJsonSchema(def.innerType as z.ZodTypeAny);
    return description && !inner.description ? { ...inner, description } : inner;
  }
  if (typeName === 'ZodDefault') {
    const inner = zodToJsonSchema(def.innerType as z.ZodTypeAny);
    const defaultVal = typeof def.defaultValue === 'function' ? (def.defaultValue as () => unknown)() : undefined;
    return withDesc({ ...inner, ...(defaultVal !== undefined ? { default: defaultVal } : {}) });
  }
  if (typeName === 'ZodEffects') {
    return withDesc(zodToJsonSchema(def.schema as z.ZodTypeAny));
  }
  if (typeName === 'ZodString') {
    return withDesc({ type: 'string' });
  }
  if (typeName === 'ZodNumber') {
    const checks = Array.isArray(def.checks) ? (def.checks as Array<{ kind: string; value?: number }>) : [];
    const isInt = checks.some((c) => c.kind === 'int');
    const min = checks.find((c) => c.kind === 'min')?.value;
    const max = checks.find((c) => c.kind === 'max')?.value;
    return withDesc({
      type: isInt ? 'integer' : 'number',
      ...(min !== undefined ? { minimum: min } : {}),
      ...(max !== undefined ? { maximum: max } : {}),
    });
  }
  if (typeName === 'ZodBoolean') {
    return withDesc({ type: 'boolean' });
  }
  if (typeName === 'ZodLiteral') {
    const val = def.value;
    const prim = typeof val;
    return withDesc({
      ...(prim === 'string' || prim === 'number' || prim === 'boolean' ? { type: prim } : {}),
      enum: [val],
    });
  }
  if (typeName === 'ZodEnum') {
    return withDesc({
      type: 'string',
      enum: Array.isArray(def.values) ? [...def.values] : [],
    });
  }
  if (typeName === 'ZodArray') {
    return withDesc({
      type: 'array',
      items: zodToJsonSchema(def.type as z.ZodTypeAny),
    });
  }
  if (typeName === 'ZodRecord') {
    return withDesc({
      type: 'object',
      additionalProperties: def.valueType ? zodToJsonSchema(def.valueType as z.ZodTypeAny) : true,
    });
  }
  if (typeName === 'ZodUnion' || typeName === 'ZodDiscriminatedUnion') {
    const options = Array.isArray(def.options) ? (def.options as z.ZodTypeAny[]) : [];
    return withDesc({
      anyOf: options.map((opt) => zodToJsonSchema(opt)),
    });
  }
  if (typeName === 'ZodObject') {
    const shapeFn = def.shape as (() => Record<string, z.ZodTypeAny>) | Record<string, z.ZodTypeAny>;
    const shape = typeof shapeFn === 'function' ? shapeFn() : (shapeFn ?? {});
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [key, fieldSchema] of Object.entries(shape)) {
      properties[key] = zodToJsonSchema(fieldSchema);
      if (!fieldSchema.isOptional()) {
        required.push(key);
      }
    }
    return withDesc({
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {}),
      additionalProperties: false,
    });
  }
  return withDesc({});
}

export interface McpToolCallTelemetryEvent {
  readonly timestamp: string;
  readonly sessionId: string;
  readonly toolName: string;
  readonly action: string | null;
  readonly argKeys: readonly string[];
  readonly durationMs: number;
  readonly ok: boolean;
  readonly isError: boolean;
  readonly errorCode?: string;
}

export interface OdinMcpProtocolRouterOptions {
  serverName?: string;
  serverVersion?: string;
  instructions: string;
  getVisibleTools: () => readonly McpToolDefinition[];
  findToolForExecution: (name: string) => McpToolDefinition | undefined;
  listResources: () => readonly McpResourceDefinition[];
  listResourceTemplates: () => readonly McpResourceTemplateDefinition[];
  readResource: (uri: string, ctx: McpRequestContext) => Promise<McpResourceReadResult | null> | McpResourceReadResult | null;
  listPrompts: () => readonly McpPromptDefinition[];
  onRootsUpdated?: (roots: ReadonlyArray<{ uri: string; name?: string }>) => void;
  onToolCall?: (ev: McpToolCallTelemetryEvent) => void;
}

export interface OdinMcpProtocolRouter {
  handleMessage(raw: unknown, sessionId?: string): Promise<JsonRpcResponse | null>;
  broadcastNotification(notification: JsonRpcNotification): void;
  notifyToolsListChanged(): void;
  notifyResourceUpdated(uri: string): void;
  addNotificationSink(sink: (notification: JsonRpcNotification) => void, sessionId?: string): () => void;
  registerSessionCleanup(sessionId: string, cleanup: () => void): () => void;
  deleteSession(sessionId: string): boolean;
  getSessionCount(): number;
  setSessionRoots(sessionId: string, roots: ReadonlyArray<{ uri: string; name?: string }>): void;
}

const MAX_ROUTER_SESSIONS = 64;
const SESSION_IDLE_TTL_MS = 30 * 60 * 1000;

interface SessionState {
  id: string;
  clientInfo?: { name?: string; version?: string };
  roots: ReadonlyArray<{ uri: string; name?: string }>;
  subscribedUris: Set<string>;
  cleanups: Set<() => void>;
  lastActivityAt: number;
}

interface NotificationSinkEntry {
  sink: (notification: JsonRpcNotification) => void;
  sessionId?: string;
}

export function createMcpProtocolRouter(options: OdinMcpProtocolRouterOptions): OdinMcpProtocolRouter {
  const serverName = options.serverName ?? 'odin-cognition';
  const serverVersion = options.serverVersion ?? '1.0.0';
  const sessions = new Map<string, SessionState>();
  const sinks = new Set<NotificationSinkEntry>();

  const deleteSessionInternal = (sessionId: string): boolean => {
    const s = sessions.get(sessionId);
    if (!s) return false;
    for (const fn of Array.from(s.cleanups)) {
      try {
        fn();
      } catch {
        // ignore cleanup failure
      }
    }
    s.cleanups.clear();
    s.subscribedUris.clear();
    sessions.delete(sessionId);
    return true;
  };

  const pruneSessions = (keepId: string, now: number): void => {
    for (const [k, st] of sessions.entries()) {
      if (k !== keepId && now - st.lastActivityAt > SESSION_IDLE_TTL_MS) {
        deleteSessionInternal(k);
      }
    }
    while (sessions.size >= MAX_ROUTER_SESSIONS) {
      let oldestId: string | null = null;
      let oldestAt = Infinity;
      for (const [k, st] of sessions.entries()) {
        if (k === keepId) continue;
        if (st.lastActivityAt < oldestAt) {
          oldestAt = st.lastActivityAt;
          oldestId = k;
        }
      }
      if (!oldestId) break;
      deleteSessionInternal(oldestId);
    }
  };

  const getOrCreateSession = (sessionId = 'default'): SessionState => {
    const now = Date.now();
    let s = sessions.get(sessionId);
    if (s) {
      s.lastActivityAt = now;
      return s;
    }
    pruneSessions(sessionId, now);
    s = {
      id: sessionId,
      roots: [],
      subscribedUris: new Set<string>(),
      cleanups: new Set<() => void>(),
      lastActivityAt: now,
    };
    sessions.set(sessionId, s);
    return s;
  };

  const broadcastNotification = (notification: JsonRpcNotification): void => {
    for (const entry of sinks) {
      try {
        entry.sink(notification);
      } catch {
        // ignore broken sink
      }
    }
  };

  const notifyToolsListChanged = (): void => {
    broadcastNotification({
      jsonrpc: '2.0',
      method: 'notifications/tools/list_changed',
    });
  };

  const notifyResourceUpdated = (uri: string): void => {
    const notification: JsonRpcNotification = {
      jsonrpc: '2.0',
      method: 'notifications/resources/updated',
      params: { uri },
    };
    for (const entry of sinks) {
      if (!entry.sessionId) continue;
      const st = sessions.get(entry.sessionId);
      if (!st || !st.subscribedUris.has(uri)) continue;
      try {
        entry.sink(notification);
      } catch {
        // ignore broken sink
      }
    }
  };

  const makeCtx = (session: SessionState): McpRequestContext => ({
    sessionId: session.id,
    clientInfo: session.clientInfo,
    roots: session.roots,
    notifyToolsListChanged,
    notifyResourceUpdated,
  });

  const makeError = (
    id: string | number | null,
    code: number,
    message: string,
    data?: unknown,
  ): JsonRpcResponse => ({
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  });

  async function handleMessage(raw: unknown, sessionId = 'default'): Promise<JsonRpcResponse | null> {
    if (!raw || typeof raw !== 'object') {
      return makeError(null, -32600, 'Invalid JSON-RPC request payload.');
    }
    const msg = raw as Partial<JsonRpcRequest>;
    const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
    const id = (hasId ? (msg.id as string | number | null) : null);

    if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || !msg.method.trim()) {
      return hasId ? makeError(id, -32600, 'Invalid JSON-RPC 2.0 envelope.') : null;
    }

    const session = getOrCreateSession(sessionId);
    const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Record<string, unknown>;

    // Notifications (no `id` field) never emit a response
    if (!hasId) {
      if (msg.method === 'notifications/roots/list_changed' && Array.isArray(params.roots)) {
        session.roots = params.roots as ReadonlyArray<{ uri: string; name?: string }>;
        options.onRootsUpdated?.(session.roots);
      }
      return null;
    }

    try {
      switch (msg.method) {
        case 'initialize': {
          const requestedVersion = String(params.protocolVersion ?? DEFAULT_MCP_PROTOCOL_VERSION);
          const protocolVersion = (SUPPORTED_MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requestedVersion)
            ? requestedVersion
            : DEFAULT_MCP_PROTOCOL_VERSION;
          if (params.clientInfo && typeof params.clientInfo === 'object') {
            session.clientInfo = params.clientInfo as { name?: string; version?: string };
          }
          if (Array.isArray(params.roots)) {
            session.roots = params.roots as ReadonlyArray<{ uri: string; name?: string }>;
            options.onRootsUpdated?.(session.roots);
          }
          return {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion,
              capabilities: {
                tools: { listChanged: true },
                resources: { subscribe: true, listChanged: true },
                prompts: { listChanged: false },
                logging: {},
              },
              serverInfo: {
                name: serverName,
                version: serverVersion,
              },
              instructions: options.instructions,
            },
          };
        }

        case 'ping':
        case 'logging/setLevel': {
          return { jsonrpc: '2.0', id, result: {} };
        }

        case 'tools/list': {
          const visible = options.getVisibleTools();
          const tools = visible.map((t) => ({
            name: t.name,
            ...(t.title ? { title: t.title } : {}),
            description: t.description,
            inputSchema: zodToJsonSchema(t.schema),
            annotations: {
              ...(t.readOnlyHint !== undefined ? { readOnlyHint: t.readOnlyHint } : {}),
              ...(t.destructiveHint !== undefined ? { destructiveHint: t.destructiveHint } : {}),
            },
            ...(t._meta ? { _meta: t._meta } : {}),
          }));
          return { jsonrpc: '2.0', id, result: { tools } };
        }

        case 'tools/call': {
          const startedAt = Date.now();
          const toolName = String(params.name ?? '').trim();
          const rawArgs =
            params.arguments && typeof params.arguments === 'object' ? params.arguments as Record<string, unknown> : {};
          const action = typeof rawArgs.action === 'string' ? rawArgs.action : null;
          const argKeys = Object.keys(rawArgs).slice(0, 12);
          const emitTelemetry = (ok: boolean, isError: boolean, errorCode?: string): void => {
            if (!options.onToolCall) return;
            try {
              options.onToolCall({
                timestamp: new Date().toISOString(),
                sessionId: session.id,
                toolName,
                action,
                argKeys,
                durationMs: Math.max(0, Date.now() - startedAt),
                ok,
                isError,
                ...(errorCode ? { errorCode } : {}),
              });
            } catch {
              // never let telemetry callbacks break RPC responses
            }
          };

          const tool = options.findToolForExecution(toolName);
          if (!tool) {
            emitTelemetry(false, true, 'unknown_tool');
            return makeError(id, -32602, `Unknown or currently unmounted Odin MCP tool "${toolName}".`);
          }
          const parsed = tool.schema.safeParse(rawArgs);
          if (!parsed.success) {
            const issueText = parsed.error.issues
              .map((iss) => `${iss.path.join('.') || '<root>'}: ${iss.message}`)
              .join('; ');
            emitTelemetry(false, true, 'invalid_arguments');
            return {
              jsonrpc: '2.0',
              id,
              result: {
                isError: true,
                content: [{ type: 'text', text: `[Odin Schema Validation Error] ${toolName}: ${issueText}` }],
                structuredContent: { ok: false, error: 'invalid_arguments', details: issueText },
              },
            };
          }
          const out = await tool.handler(parsed.data, makeCtx(session));
          emitTelemetry(!out.isError, Boolean(out.isError));
          return {
            jsonrpc: '2.0',
            id,
            result: out,
          };
        }

        case 'resources/list': {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              resources: options.listResources(),
            },
          };
        }

        case 'resources/templates/list': {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              resourceTemplates: options.listResourceTemplates(),
            },
          };
        }

        case 'resources/read': {
          const uri = String(params.uri ?? '').trim();
          if (!uri) {
            return makeError(id, -32602, 'Missing required parameter "uri".');
          }
          const resource = await options.readResource(uri, makeCtx(session));
          if (!resource) {
            return makeError(id, -32002, `Resource not found or masked by Heimdall boundary: "${uri}".`);
          }
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri: resource.uri,
                  mimeType: resource.mimeType,
                  text: resource.text,
                  ...(resource._meta ? { _meta: resource._meta } : {}),
                },
              ],
            },
          };
        }

        case 'resources/subscribe': {
          const uri = String(params.uri ?? '').trim();
          if (uri) session.subscribedUris.add(uri);
          return { jsonrpc: '2.0', id, result: {} };
        }

        case 'resources/unsubscribe': {
          const uri = String(params.uri ?? '').trim();
          if (uri) session.subscribedUris.delete(uri);
          return { jsonrpc: '2.0', id, result: {} };
        }

        case 'prompts/list': {
          const prompts = options.listPrompts().map((p) => ({
            name: p.name,
            description: p.description,
            ...(p.arguments ? { arguments: p.arguments } : {}),
          }));
          return { jsonrpc: '2.0', id, result: { prompts } };
        }

        case 'prompts/get': {
          const name = String(params.name ?? '').trim();
          const prompt = options.listPrompts().find((p) => p.name === name);
          if (!prompt) {
            return makeError(id, -32602, `Unknown Odin MCP prompt "${name}".`);
          }
          const rawPromptArgs =
            params.arguments && typeof params.arguments === 'object'
              ? (params.arguments as Record<string, unknown>)
              : {};
          const cleanArgs: Record<string, string> = {};
          for (const [k, v] of Object.entries(rawPromptArgs)) {
            if (v !== undefined && v !== null) cleanArgs[k] = String(v);
          }
          return {
            jsonrpc: '2.0',
            id,
            result: prompt.render(cleanArgs),
          };
        }

        default:
          return makeError(id, -32601, `Method not found: "${msg.method}".`);
      }
    } catch (err: unknown) {
      const msgText = err instanceof Error ? err.message : String(err);
      return makeError(id, -32603, `Odin internal MCP error: ${msgText}`);
    }
  }

  return {
    handleMessage,
    broadcastNotification,
    notifyToolsListChanged,
    notifyResourceUpdated,
    addNotificationSink(sink, sessionId) {
      const entry: NotificationSinkEntry = sessionId ? { sink, sessionId } : { sink };
      sinks.add(entry);
      const unsub = () => {
        sinks.delete(entry);
      };
      if (sessionId) {
        const s = getOrCreateSession(sessionId);
        s.cleanups.add(unsub);
        return () => {
          s.cleanups.delete(unsub);
          unsub();
        };
      }
      return unsub;
    },
    registerSessionCleanup(sessionId, cleanup) {
      const s = getOrCreateSession(sessionId);
      s.cleanups.add(cleanup);
      return () => {
        s.cleanups.delete(cleanup);
      };
    },
    deleteSession(sessionId) {
      return deleteSessionInternal(sessionId);
    },
    getSessionCount() {
      return sessions.size;
    },
    setSessionRoots(sessionId, roots) {
      const s = getOrCreateSession(sessionId);
      s.roots = roots;
      options.onRootsUpdated?.(roots);
    },
  };
}

/**
 * Attaches newline-delimited JSON-RPC 2.0 stdio transport (MCP 2024-11-05 / 2025-03-26).
 */
export function attachStdioTransport(
  router: OdinMcpProtocolRouter,
  options: {
    input?: NodeJS.ReadableStream;
    output?: NodeJS.WritableStream;
    onClose?: () => void;
  } = {},
): { close: () => void } {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const sessionId = `stdio-${process.pid}`;

  const writePayload = (obj: unknown): void => {
    output.write(`${JSON.stringify(obj)}\n`);
  };

  const unsubscribe = router.addNotificationSink((notification) => {
    writePayload(notification);
  }, sessionId);

  const rl = readline.createInterface({
    input,
    crlfDelay: Infinity,
  });

  let queue: Promise<void> = Promise.resolve();
  let cleaned = false;

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('Content-Length:')) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writePayload({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON line.' },
      });
      return;
    }

    queue = queue
      .then(async () => {
        if (Array.isArray(parsed)) {
          const responses: JsonRpcResponse[] = [];
          for (const item of parsed) {
            const res = await router.handleMessage(item, sessionId);
            if (res !== null) responses.push(res);
          }
          if (responses.length > 0) writePayload(responses);
          return;
        }
        const res = await router.handleMessage(parsed, sessionId);
        if (res !== null) writePayload(res);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        process.stderr.write(`[Odin MCP stdio] unhandled transport error: ${msg}\n`);
      });
  });

  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    unsubscribe();
    rl.close();
    options.onClose?.();
  };

  rl.on('close', () => {
    void queue.finally(() => cleanup());
  });
  return {
    close: () => {
      cleanup();
    },
  };
}

/**
 * Handles Streamable HTTP MCP requests (`POST /mcp`, `GET /mcp`, `DELETE /mcp`)
 * strictly enforced on loopback addresses (`127.0.0.1` / `::1`).
 */
export async function handleStreamableHttpMcp(
  req: IncomingMessage,
  res: ServerResponse,
  router: OdinMcpProtocolRouter,
  options: {
    maxBodyBytes?: number;
    resolvedSessionId?: string;
    getExtraHeaders?: () => Record<string, string>;
  } = {},
): Promise<void> {
  if (!isLoopbackRemoteAddress(req.socket?.remoteAddress)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Odin MCP HTTP endpoint is strictly loopback-only (127.0.0.1).' }));
    return;
  }

  const incomingSessionHeader = req.headers['mcp-session-id'];
  const sessionId =
    options.resolvedSessionId && options.resolvedSessionId.trim()
      ? options.resolvedSessionId.trim()
      : typeof incomingSessionHeader === 'string' && incomingSessionHeader.trim()
        ? incomingSessionHeader.trim()
        : `http-${randomUUID()}`;
  const extraHeaders = options.getExtraHeaders ? options.getExtraHeaders() : {};

  if (req.method === 'DELETE') {
    const deleted = router.deleteSession(sessionId);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Mcp-Session-Id': sessionId,
      ...extraHeaders,
    });
    res.end(JSON.stringify({ ok: true, deleted }));
    return;
  }

  if (req.method === 'GET') {
    const accept = String(req.headers.accept ?? '');
    if (!accept.includes('text/event-stream')) {
      res.writeHead(405, {
        Allow: 'POST, GET, DELETE',
        'Content-Type': 'application/json; charset=utf-8',
        ...extraHeaders,
      });
      res.end(JSON.stringify({ error: 'Use POST application/json or GET text/event-stream for MCP Streamable HTTP.' }));
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Mcp-Session-Id': sessionId,
      ...extraHeaders,
    });
    res.write(': odin-mcp-stream-ready\n\n');
    const unsubscribe = router.addNotificationSink((notification) => {
      if (!res.writableEnded) {
        res.write(`event: message\ndata: ${JSON.stringify(notification)}\n\n`);
      }
    }, sessionId);
    const unregClose = router.registerSessionCleanup(sessionId, () => {
      if (!res.writableEnded) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
    });
    req.on('close', () => {
      unregClose();
      unsubscribe();
    });
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST, GET, DELETE', ...extraHeaders });
    res.end();
    return;
  }

  const maxBytes = options.maxBodyBytes ?? 4 * 1024 * 1024;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Payload too large.' } }));
      return;
    }
    chunks.push(buf);
  }

  const rawBody = Buffer.concat(chunks).toString('utf8').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON.' } }));
    return;
  }

  if (Array.isArray(parsed)) {
    const results = await Promise.all(parsed.map((item) => router.handleMessage(item, sessionId)));
    const responses = results.filter((r): r is JsonRpcResponse => r !== null);
    if (responses.length === 0) {
      res.writeHead(202, { 'Mcp-Session-Id': sessionId, ...extraHeaders });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Mcp-Session-Id': sessionId,
      ...extraHeaders,
    });
    res.end(JSON.stringify(responses));
    return;
  }

  const response = await router.handleMessage(parsed, sessionId);
  if (response === null) {
    res.writeHead(202, { 'Mcp-Session-Id': sessionId, ...extraHeaders });
    res.end();
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Mcp-Session-Id': sessionId,
    ...extraHeaders,
  });
  res.end(JSON.stringify(response));
}
