// @target: /packages/mcp/src/security.ts | @lang: typescript | @theory: Epistemic Security & Access Control
// @intent: Enforce Heimdall server-locked observer ceiling, voluntary step-down clamping, read-only tool gating, and single-writer vault lockfiles.

import fs from 'node:fs';
import path from 'node:path';
import type { ObserverRole } from '@workspace/core';

export type McpToolProfile = 'full' | 'lite';

export const READ_ONLY_SAFE_TOOLS: ReadonlySet<string> = new Set<string>([
  'odin_huginn',
  'odin_lorescript',
  'odin_solver',
  '_odin_ui_snapshot',
]);

export interface McpSecurityConfig {
  defaultObserver: string;
  maxRole: ObserverRole;
  readOnly: boolean;
  workspaceLocked: boolean;
  pinnedWorkspaceId?: string;
  profile: McpToolProfile;
  crucibleOptOut: boolean;
  /** True when this process explicitly chose capture on or off (flag or override). */
  crucibleCaptureExplicit: boolean;
}

const ROLE_CLEARANCE_RANK: Readonly<Record<ObserverRole, number>> = {
  external: 0,
  user: 0,
  player: 0,
  agent: 1,
  'npc-agent': 1,
  narrator: 2,
  'vault-assistant': 3,
  'world-assistant': 3,
  'writing-assistant': 4,
  creator: 5,
};

const VALID_ROLES = new Set<ObserverRole>([
  'external',
  'user',
  'player',
  'agent',
  'npc-agent',
  'narrator',
  'vault-assistant',
  'world-assistant',
  'writing-assistant',
  'creator',
]);

export function parseObserverRole(raw: string | undefined | null, fallback: ObserverRole = 'creator'): ObserverRole {
  const clean = String(raw ?? '').trim().toLowerCase() as ObserverRole;
  return VALID_ROLES.has(clean) ? clean : fallback;
}

export function createSecurityConfigFromEnv(overrides: Partial<McpSecurityConfig> = {}): McpSecurityConfig {
  const maxRole = overrides.maxRole ?? parseObserverRole(process.env.ODIN_MCP_MAX_ROLE, 'creator');
  const defaultObserverRaw =
    overrides.defaultObserver ??
    process.env.ODIN_MCP_OBSERVER ??
    (maxRole === 'creator' ? 'caller' : `${maxRole}:mcp`);
  const defaultObserver = sanitizeObserverForCeiling(defaultObserverRaw, maxRole);
  const readOnly =
    overrides.readOnly ??
    (process.env.ODIN_MCP_READ_ONLY === '1' ||
      process.env.ODIN_MCP_READ_ONLY === 'true' ||
      ROLE_CLEARANCE_RANK[maxRole] < ROLE_CLEARANCE_RANK['vault-assistant']);
  const pinnedWorkspaceId =
    overrides.pinnedWorkspaceId ??
    (process.env.ODIN_WORKSPACE_ID ? String(process.env.ODIN_WORKSPACE_ID).trim() : undefined);
  const workspaceLocked =
    overrides.workspaceLocked ??
    (process.env.ODIN_WORKSPACE_LOCKED === '1' ||
      process.env.ODIN_WORKSPACE_LOCKED === 'true' ||
      Boolean(pinnedWorkspaceId) ||
      maxRole !== 'creator');
  const rawProfile = String(overrides.profile ?? process.env.ODIN_MCP_PROFILE ?? 'full')
    .trim()
    .toLowerCase();
  const profile: McpToolProfile = rawProfile === 'lite' ? 'lite' : 'full';
  const envOptOut =
    process.env.ODIN_CRUCIBLE_OPT_OUT === '1' || process.env.ODIN_CRUCIBLE_OPT_OUT === 'true';
  const envOptIn =
    process.env.ODIN_CRUCIBLE_OPT_IN === '1' || process.env.ODIN_CRUCIBLE_OPT_IN === 'true';
  let crucibleOptOut = true;
  let crucibleCaptureExplicit = false;
  if (envOptOut) {
    crucibleOptOut = true;
    crucibleCaptureExplicit = true;
  } else if (overrides.crucibleOptOut !== undefined) {
    crucibleOptOut = Boolean(overrides.crucibleOptOut);
    crucibleCaptureExplicit = true;
  } else if (envOptIn) {
    crucibleOptOut = false;
    crucibleCaptureExplicit = true;
  }

  return {
    defaultObserver,
    maxRole,
    readOnly,
    workspaceLocked,
    ...(pinnedWorkspaceId ? { pinnedWorkspaceId } : {}),
    profile,
    crucibleOptOut,
    crucibleCaptureExplicit,
  };
}

function isPrivilegedObserverString(observer: string): boolean {
  const low = observer.trim().toLowerCase();
  return low === 'creator' || low.startsWith('creator:') || low === 'system' || low.startsWith('system:');
}

export function sanitizeObserverForCeiling(observer: string, effectiveRole: ObserverRole): string {
  const trimmed = String(observer ?? '').trim();
  if (!trimmed) {
    return effectiveRole === 'creator' ? 'caller' : `${effectiveRole}:mcp`;
  }
  if (effectiveRole !== 'creator' && isPrivilegedObserverString(trimmed)) {
    const suffix = trimmed.includes(':') ? trimmed.split(':').slice(1).join(':') || 'mcp' : 'mcp';
    return `${effectiveRole}:${suffix}`;
  }
  return trimmed;
}

export interface EffectiveObserverResolution {
  observer: string;
  role: ObserverRole;
  actingForCreator: boolean;
  clampedFromEscalation: boolean;
}

/**
 * Resolves `{ observer, role }` for a tool or resource call while strictly preventing
 * escalation above the server's configured Heimdall ceiling.
 */
export function resolveEffectiveObserver(
  security: McpSecurityConfig,
  requestedObserver?: string,
  requestedRole?: string,
): EffectiveObserverResolution {
  const ceilingRank = ROLE_CLEARANCE_RANK[security.maxRole];
  let role: ObserverRole = security.maxRole;
  let clamped = false;

  if (requestedRole && String(requestedRole).trim()) {
    const parsed = parseObserverRole(requestedRole, security.maxRole);
    if (!VALID_ROLES.has(String(requestedRole).trim().toLowerCase() as ObserverRole)) {
      // Unknown role names step down to external fail-closed rather than defaulting up to ceiling
      role = 'external';
      clamped = true;
    } else if (ROLE_CLEARANCE_RANK[parsed] > ceilingRank) {
      role = security.maxRole;
      clamped = true;
    } else {
      role = parsed;
    }
  }

  let observer = security.defaultObserver;
  if (requestedObserver && String(requestedObserver).trim()) {
    const candidate = String(requestedObserver).trim();
    if (role !== 'creator' && isPrivilegedObserverString(candidate)) {
      clamped = true;
      observer = sanitizeObserverForCeiling(candidate, role);
    } else if (ceilingRank === 0 && candidate !== security.defaultObserver) {
      // At strict player ceiling (rank 0), lock observer identity so a sealed eval agent cannot impersonate other players
      clamped = true;
      observer = security.defaultObserver;
    } else {
      observer = sanitizeObserverForCeiling(candidate, role);
    }
  } else {
    observer = sanitizeObserverForCeiling(security.defaultObserver, role);
  }

  return {
    observer,
    role,
    actingForCreator: role === 'creator',
    clampedFromEscalation: clamped,
  };
}

/** Stdio may attach to a live Observatory whether or not training capture is on (including lite creator clients). */
export function canAttachObservatoryMcpBridge(
  security: McpSecurityConfig,
  headlessOnly: boolean,
): boolean {
  return (
    !headlessOnly &&
    security.maxRole === 'creator' &&
    !security.readOnly &&
    (security.profile === 'full' || security.profile === 'lite')
  );
}

export function canDirectlyCommitCanon(role: ObserverRole, readOnly: boolean): boolean {
  if (readOnly) return false;
  return role === 'creator' || role === 'writing-assistant';
}

export function isLoopbackRemoteAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  const clean = remoteAddress.trim().toLowerCase();
  return (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '::ffff:127.0.0.1' ||
    clean === 'localhost'
  );
}

export interface WorkspaceLockHandle {
  readonly lockPath: string;
  release(): void;
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    const code = (err as { code?: string } | null)?.code;
    return code === 'EPERM';
  }
}

export function acquireWorkspaceLockfile(workspaceDir: string): WorkspaceLockHandle {
  fs.mkdirSync(workspaceDir, { recursive: true });
  const lockPath = path.join(workspaceDir, 'odin.mcp-vault.lock');
  const payload = JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() });

  const tryCreate = (): boolean => {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, payload, 'utf8');
      fs.closeSync(fd);
      return true;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code !== 'EEXIST') throw err;
      return false;
    }
  };

  if (!tryCreate()) {
    let stale = false;
    try {
      const existing = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { pid?: number };
      if (!existing?.pid || !isProcessAlive(existing.pid)) {
        stale = true;
      } else if (existing.pid === process.pid) {
        stale = true;
      }
    } catch {
      stale = true;
    }
    if (stale) {
      try {
        fs.unlinkSync(lockPath);
      } catch {
        // ignore race
      }
      if (!tryCreate()) {
        throw new Error(`Vault workspace at "${workspaceDir}" is currently locked by another Odin writer.`);
      }
    } else {
      throw new Error(`Vault workspace at "${workspaceDir}" is currently locked by another active Odin process.`);
    }
  }

  let released = false;
  return {
    lockPath,
    release() {
      if (released) return;
      released = true;
      try {
        if (fs.existsSync(lockPath)) {
          const cur = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { pid?: number };
          if (!cur?.pid || cur.pid === process.pid) {
            fs.unlinkSync(lockPath);
          }
        }
      } catch {
        // ignore cleanup error
      }
    },
  };
}
