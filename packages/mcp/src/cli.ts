// @target: /packages/mcp/src/cli.ts | @lang: typescript | @theory: Operating Systems & Dual-Mode IPC
// @intent: Odin MCP stdio CLI entrypoint that bridges to Observatory loopback 127.0.0.1:3100/mcp when live on a matching workspace, falling back seamlessly to an isolated 96 MB headless Mimir session.

import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { formatVarDoctorReport, runVarDoctor } from '@workspace/core-store-json';
import { createHeadlessOdinSession } from './headlessSession';
import {
  DEFAULT_IDLE_MAX_CYCLES,
  DEFAULT_IDLE_REPEAT_MS,
  DEFAULT_IDLE_SLEEP_MS,
} from './idleSleep';
import {
  canAttachObservatoryMcpBridge,
  createSecurityConfigFromEnv,
  parseObserverRole,
  type McpSecurityConfig,
  type McpToolProfile,
} from './security';
import { createOdinMcpServer } from './server';

interface ParsedCliArgs {
  dataRootDir?: string;
  workspaceId?: string;
  port: number;
  headlessOnly: boolean;
  securityOverrides: Partial<McpSecurityConfig>;
}

function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const securityOverrides: Partial<McpSecurityConfig> = {};
  let dataRootDir: string | undefined;
  let workspaceId: string | undefined;
  let port = Number(process.env.ODIN_OBSERVATORY_PORT ?? process.env.PORT ?? 3100);
  let headlessOnly = process.env.ODIN_MCP_HEADLESS_ONLY === '1';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--data-dir' && next) {
      dataRootDir = next;
      i += 1;
    } else if (arg.startsWith('--data-dir=')) {
      dataRootDir = arg.slice('--data-dir='.length);
    } else if (arg === '--workspace' && next) {
      workspaceId = next;
      securityOverrides.pinnedWorkspaceId = next;
      securityOverrides.workspaceLocked = true;
      i += 1;
    } else if (arg.startsWith('--workspace=')) {
      workspaceId = arg.slice('--workspace='.length);
      securityOverrides.pinnedWorkspaceId = workspaceId;
      securityOverrides.workspaceLocked = true;
    } else if (arg === '--max-role' && next) {
      securityOverrides.maxRole = parseObserverRole(next, 'external');
      i += 1;
    } else if (arg.startsWith('--max-role=')) {
      securityOverrides.maxRole = parseObserverRole(arg.slice('--max-role='.length), 'external');
    } else if (arg === '--observer' && next) {
      securityOverrides.defaultObserver = next;
      i += 1;
    } else if (arg.startsWith('--observer=')) {
      securityOverrides.defaultObserver = arg.slice('--observer='.length);
    } else if (arg === '--read-only') {
      securityOverrides.readOnly = true;
    } else if (arg === '--no-crucible') {
      securityOverrides.crucibleOptOut = true;
    } else if (arg === '--crucible') {
      securityOverrides.crucibleOptOut = false;
    } else if (arg === '--profile' && next) {
      securityOverrides.profile = (next === 'lite' ? 'lite' : 'full') as McpToolProfile;
      i += 1;
    } else if (arg.startsWith('--profile=')) {
      const p = arg.slice('--profile='.length);
      securityOverrides.profile = (p === 'lite' ? 'lite' : 'full') as McpToolProfile;
    } else if (arg === '--port' && next) {
      port = Number(next) || 3100;
      i += 1;
    } else if (arg.startsWith('--port=')) {
      port = Number(arg.slice('--port='.length)) || 3100;
    } else if (arg === '--headless-only') {
      headlessOnly = true;
    }
  }

  return {
    ...(dataRootDir ? { dataRootDir } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    port,
    headlessOnly,
    securityOverrides,
  };
}

function postLoopbackMcpJson(
  port: number,
  bodyStr: string,
  sessionId?: string,
  timeoutMs = 8000,
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> {
  const sidecarToken = String(process.env.ODIN_SIDECAR_TOKEN ?? '').trim();
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/mcp',
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(bodyStr, 'utf8'),
          ...(sidecarToken ? { Authorization: `Bearer ${sidecarToken}` } : {}),
          ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 500,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

function extractJsonRpcRequestId(rawLine: string): { hasId: boolean; id: string | number | null } {
  try {
    const parsed = JSON.parse(rawLine) as { id?: unknown };
    if (parsed && typeof parsed === 'object' && Object.prototype.hasOwnProperty.call(parsed, 'id') && parsed.id !== undefined) {
      const id = parsed.id;
      if (id === null || typeof id === 'string' || typeof id === 'number') {
        return { hasId: true, id: id as string | number | null };
      }
    }
    return { hasId: false, id: null };
  } catch {
    return { hasId: true, id: null };
  }
}

async function probeLiveObservatoryMcp(
  port: number,
): Promise<{ online: boolean; authFailed?: boolean; statusCode?: number; workspaceId?: string }> {
  try {
    const envMs = Number(process.env.ODIN_MCP_PROBE_TIMEOUT_MS);
    const timeoutMs = Number.isFinite(envMs) && envMs > 0 ? Math.max(350, Math.min(10000, envMs)) : 1500;
    const pingBody = JSON.stringify({ jsonrpc: '2.0', id: 'probe-1', method: 'ping' });
    const res = await postLoopbackMcpJson(port, pingBody, 'stdio-probe', timeoutMs);
    if (res.statusCode === 200) {
      const wsHeader = res.headers['x-odin-workspace-id'];
      const workspaceId = typeof wsHeader === 'string' ? wsHeader.trim() : undefined;
      return { online: true, statusCode: 200, workspaceId };
    }
    if (res.statusCode === 401 || res.statusCode === 403) {
      return { online: false, authFailed: true, statusCode: res.statusCode };
    }
    return { online: false, statusCode: res.statusCode };
  } catch {
    return { online: false };
  }
}

async function main(): Promise<void> {
  // Keep stdout strictly pure JSON-RPC 2.0 lines
  console.log = (...args: unknown[]) => {
    process.stderr.write(`${args.map((a) => String(a)).join(' ')}\n`);
  };

  const argv = process.argv.slice(2);
  if (argv[0] === 'doctor') {
    const parsed = parseCliArgs(argv.slice(1));
    const report = runVarDoctor({
      ...(parsed.dataRootDir ? { dataDir: parsed.dataRootDir, romDir: path.join(parsed.dataRootDir, 'rom') } : {}),
    });
    console.log(formatVarDoctorReport(report));
    process.exit(report.exitCode);
  }

  const parsed = parseCliArgs(argv);
  const effectiveSec = createSecurityConfigFromEnv(parsed.securityOverrides);

  const canBridgeToObservatory = canAttachObservatoryMcpBridge(effectiveSec, parsed.headlessOnly);

  if (canBridgeToObservatory) {
    const probe = await probeLiveObservatoryMcp(parsed.port);
    if (probe.authFailed) {
      process.stderr.write(
        `[Odin MCP] Observatory at 127.0.0.1:${parsed.port}/mcp rejected authentication (HTTP ${probe.statusCode}). ` +
          'Set matching ODIN_SIDECAR_TOKEN or pass --headless-only on a separate --data-dir to avoid split-brain writes.\n',
      );
      process.exit(1);
    }
    const workspaceMatches =
      !effectiveSec.pinnedWorkspaceId ||
      !probe.workspaceId ||
      probe.workspaceId.toLowerCase() === effectiveSec.pinnedWorkspaceId.toLowerCase();

    if (probe.online && workspaceMatches) {
      let bridgeSessionId = `stdio-bridge-${process.pid}`;
      let bridgeQueue: Promise<void> = Promise.resolve();
      const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('Content-Length:')) return;
        const reqMeta = extractJsonRpcRequestId(trimmed);
        bridgeQueue = bridgeQueue.then(async () => {
          try {
            const res = await postLoopbackMcpJson(parsed.port, trimmed, bridgeSessionId, 30000);
            const hdrSid = res.headers['mcp-session-id'];
            if (typeof hdrSid === 'string' && hdrSid.trim()) bridgeSessionId = hdrSid.trim();
            if (res.statusCode === 200 && res.body.trim()) {
              process.stdout.write(`${res.body.trim()}\n`);
            } else if (res.statusCode === 202) {
              // Notification accepted with no response body
            } else if (reqMeta.hasId) {
              const snippet = res.body.trim().slice(0, 240) || 'error';
              process.stdout.write(
                `${JSON.stringify({
                  jsonrpc: '2.0',
                  id: reqMeta.id,
                  error: { code: -32603, message: `Observatory bridge HTTP ${res.statusCode}: ${snippet}` },
                })}\n`,
              );
            }
          } catch (err: unknown) {
            if (!reqMeta.hasId) return;
            const msg = err instanceof Error ? err.message : String(err);
            process.stdout.write(
              `${JSON.stringify({
                jsonrpc: '2.0',
                id: reqMeta.id,
                error: { code: -32603, message: `Observatory bridge error: ${msg}` },
              })}\n`,
            );
          }
        });
      });
      await new Promise<void>((resolve) => {
        rl.once('close', () => {
          void bridgeQueue.finally(resolve);
        });
      });
      return;
    }
  }

  // Boot isolated single-writer 96 MB headless session with stage-only Nótt idle sleep
  const bootStartMs = performance.now();
  const rawIdleMs = process.env.ODIN_IDLE_SLEEP_MS;
  const idleAfterMs = rawIdleMs !== undefined ? Number(rawIdleMs) : DEFAULT_IDLE_SLEEP_MS;
  const rawRepeatMs = process.env.ODIN_IDLE_REPEAT_MS;
  const repeatIntervalMs = rawRepeatMs !== undefined ? Number(rawRepeatMs) : DEFAULT_IDLE_REPEAT_MS;
  const rawMaxCycles = process.env.ODIN_IDLE_MAX_CYCLES;
  const maxCyclesPerIdle = rawMaxCycles !== undefined ? Number(rawMaxCycles) : DEFAULT_IDLE_MAX_CYCLES;
  let session;
  let mcpServer;
  try {
    session = createHeadlessOdinSession({
      ...(parsed.dataRootDir ? { dataRootDir: parsed.dataRootDir } : {}),
      ...(parsed.workspaceId ? { workspaceId: parsed.workspaceId } : {}),
      security: parsed.securityOverrides,
      idleSleep: {
        enabled: !effectiveSec.readOnly && Number.isFinite(idleAfterMs) && idleAfterMs > 0,
        ...(Number.isFinite(idleAfterMs) && idleAfterMs > 0 ? { idleAfterMs } : {}),
        ...(Number.isFinite(repeatIntervalMs) && repeatIntervalMs > 0 ? { repeatIntervalMs } : {}),
        ...(Number.isFinite(maxCyclesPerIdle) && maxCyclesPerIdle > 0 ? { maxCyclesPerIdle } : {}),
      },
    });
    mcpServer = createOdinMcpServer(session);
  } catch (err) {
    const failMs = Math.round(performance.now() - bootStartMs);
    const detail = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[odin-mcp] startup failed after ${failMs}ms — ODIN is not ready: ${detail}\n`);
    process.exit(1);
    return;
  }

  const bootMs = Math.round(performance.now() - bootStartMs);
  process.stderr.write(
    `[odin-mcp] ready in ${bootMs}ms (workspace=${session.getActiveWorkspaceId()}, profile=${effectiveSec.profile}, readOnly=${effectiveSec.readOnly})\n`,
  );

  let shuttingDown = false;
  const shutdown = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    mcpServer.close();
  };
  process.on('SIGINT', () => {
    shutdown();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    shutdown();
    process.exit(0);
  });
  process.on('exit', shutdown);

  mcpServer.attachStdio({ onClose: shutdown });
}

main().catch((err) => {
  const detail = err instanceof Error ? err.message : String(err);
  process.stderr.write(`[odin-mcp] fatal startup error — ODIN is not ready: ${detail}\n`);
  process.exit(1);
});
