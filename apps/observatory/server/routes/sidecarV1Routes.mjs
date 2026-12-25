// @target: /apps/observatory/server/routes/sidecarV1Routes.mjs [new file] | @lang: javascript | @theory: Capability-Scoped REST Facade & OpenAPI 3.1 Contract
// @intent: Thin versioned REST v1 facade (/api/v1/sidecar/* and /api/v1/openapi.json) delegating strictly to existing Odin core/Observatory engines with fail-closed Heimdall role clamping, anti-spoof observer normalization, opt-in bearer auth, and staged-only sleep.

import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  applyDataJitsuShield,
  buildWakeUpActionQueueFromWorld,
  clampWakeUpQueueLimit,
  createPantheonOrganFireCounts,
  createTagBehaviorRegistryForPacks,
  evaluateUnifiedSmartActions,
  normalizeSourceTrustTier,
  rankAndFilterWakeUpQueue,
  rerankCandidatesWithForseti,
  resolvePantheonOrganToggles,
} from '../../../../packages/core/dist/index.js';
import {
  ROOT_ANCHOR_NUID,
  YGGDRASIL_MAX_BODY_BYTES,
  readJsonBody,
  sendJson,
} from '../httpUtils.mjs';
import {
  applyLoreScriptFromEntry,
  runIngestion,
} from '../ingestionEngine.mjs';
import {
  getActiveWorkspacePaths,
  jobs,
  resolveActiveDomainPack,
  rt,
  sleepCycleRunner,
} from '../runtimeState.mjs';
import {
  appendWorkingEpisodicBufferEntry,
  runSingleSleepCycleStep,
} from '../sleepAndSynthesis.mjs';
import { formatStateCardSummary, stripShadowLinesFromPreview } from '../statePayloads.mjs';
import {
  findCardByRef,
  getFocalNuid,
  getHeartbeatSnapshot,
  getSessionCore,
  persistPersonalVault,
  syncWorldAndPersist,
} from '../vaultSession.mjs';
import {
  clampInt,
  harvestTbdFieldWhispers,
  harvestWhispersFromText,
} from '../whispersAndInward.mjs';

const SIDECAR_API_VERSION = '1.0.0';
const DEFAULT_CONTEXT_MAX_TOKENS = 1200;
const MIN_CONTEXT_MAX_TOKENS = 64;
const MAX_CONTEXT_MAX_TOKENS = 16384;

const OBSERVER_ROLES = new Set([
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

const SIDECAR_WRITE_ROLES = new Set([
  'creator',
  'writing-assistant',
  'vault-assistant',
  'world-assistant',
]);

const VALID_CONTEXT_PURPOSES = new Set(['dialogue', 'combat', 'travel', 'writing']);

const PRIVILEGED_OBSERVER_RE = /^(?:creator|system)(?::|$)/i;
const BEARER_HEADER_RE = /^Bearer\s+(.+)$/i;

function statusToErrorCode(statusCode) {
  switch (statusCode) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 405:
      return 'METHOD_NOT_ALLOWED';
    case 409:
      return 'CONFLICT';
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 415:
      return 'UNSUPPORTED_MEDIA_TYPE';
    default:
      return 'INTERNAL_ERROR';
  }
}

function sendOk(res, data, statusCode = 200) {
  sendJson(res, statusCode, { ok: true, data });
}

function sendErr(res, statusCode, code, message) {
  sendJson(res, statusCode, {
    ok: false,
    error: {
      code: code || statusToErrorCode(statusCode),
      message: String(message || 'Request failed.'),
    },
  });
}

function normalizeDefaultRoleFromEnv() {
  const raw = String(process.env.ODIN_SIDECAR_DEFAULT_ROLE ?? '').trim().toLowerCase();
  return OBSERVER_ROLES.has(raw) ? raw : 'external';
}

/**
 * Resolves `{ observer, role, isCreator, clampedFromEscalation }` fail-closed.
 * - Omitted role defaults to `ODIN_SIDECAR_DEFAULT_ROLE` (itself defaulting strictly to `'external'`).
 * - Unknown/invalid role always fails closed to `'external'`.
 * - Any spoofed `creator:*` / `system:*` observer prefix with `role !== 'creator'` is clamped to `${role}:sidecar`.
 */
export function resolveSidecarObserver(rawObserver, rawRole) {
  const defaultRole = normalizeDefaultRoleFromEnv();
  const roleStr = String(rawRole ?? '').trim().toLowerCase();
  let role = defaultRole;
  let clampedFromEscalation = false;

  if (roleStr) {
    if (OBSERVER_ROLES.has(roleStr)) {
      role = roleStr;
    } else {
      role = 'external';
      clampedFromEscalation = true;
    }
  }

  const obsStr = String(rawObserver ?? '').trim();
  let observer;
  if (!obsStr) {
    observer = role === 'creator' ? 'creator:sidecar' : `${role}:sidecar`;
  } else if (role !== 'creator' && PRIVILEGED_OBSERVER_RE.test(obsStr)) {
    observer = `${role}:sidecar`;
    clampedFromEscalation = true;
  } else {
    observer = obsStr;
  }

  return {
    observer,
    role,
    isCreator: role === 'creator',
    clampedFromEscalation,
  };
}

/**
 * Opt-in bearer auth gate for mutating REST v1 calls.
 * When `ODIN_SIDECAR_TOKEN` is unset or empty, loopback access parity applies.
 */
export function requireSidecarWriteToken(req) {
  const configured = String(process.env.ODIN_SIDECAR_TOKEN ?? '');
  if (!configured) {
    return { ok: true };
  }
  const authHeader = String(req?.headers?.authorization ?? '').trim();
  const match = BEARER_HEADER_RE.exec(authHeader);
  if (!match) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Missing or invalid ODIN_SIDECAR_TOKEN.',
    };
  }
  const providedBuf = Buffer.from(match[1], 'utf8');
  const expectedBuf = Buffer.from(configured, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Missing or invalid ODIN_SIDECAR_TOKEN.',
    };
  }
  return { ok: true };
}

function estimateTokens(text) {
  const s = String(text ?? '');
  return s ? Math.ceil(s.length / 4) : 0;
}

function normalizeRuneContextText(rawText) {
  const text = String(rawText ?? '');
  if (text.startsWith('@LORE_CONTEXT 1')) {
    return `@RUNE_CONTEXT 1${text.slice('@LORE_CONTEXT 1'.length)}`;
  }
  return text;
}

function collectSealedActionIds(registry) {
  const sealed = new Set();
  for (const bundle of registry.listBundles()) {
    for (const act of bundle.actions ?? []) {
      if (act?.safety?.privacyBoundary === 'sealed' && act.actionId) {
        sealed.add(act.actionId);
      }
    }
  }
  return sealed;
}

function isCardSealedForNonCreator(card) {
  if (!card) return true;
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  return bState === 'sealed' || bState === 'isolated' || clearance === 'author-only';
}

function parseListParam(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return [];
  return s
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Generates the OpenAPI 3.1.0 specification covering all 7 REST v1 sidecar endpoints.
 */
export function buildSidecarOpenApiSpec() {
  const roleEnum = Array.from(OBSERVER_ROLES);
  const errorResponses = {
    400: { description: 'Bad request', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    401: { description: 'Missing or invalid ODIN_SIDECAR_TOKEN', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    403: { description: 'Origin, role, or Heimdall boundary violation', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    404: { description: 'Resource not found or sealed', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    405: { description: 'Method not allowed', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    409: { description: 'Conflicting background job or sleep cycle in flight', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    413: { description: 'Payload too large', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    415: { description: 'Unsupported Content-Type', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
    500: { description: 'Internal server error', content: { 'application/json': { schema: { $ref: '#/components/schemas/SidecarErrorEnvelope' } } } },
  };
  const okEnvelope = (description) => ({
    200: {
      description,
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/SidecarSuccessEnvelope' },
        },
      },
    },
  });
  const roleAndObserverBodyProps = {
    role: { $ref: '#/components/schemas/ObserverRole' },
    observer: { type: 'string', description: 'Observer identity (spoofed creator:/system: prefixes clamped for non-creator roles).' },
  };

  return {
    openapi: '3.1.0',
    info: {
      title: 'ODIN Sidecar REST v1 Facade',
      version: SIDECAR_API_VERSION,
      description: 'Local loopback-only REST v1 facade exposing Odin memory, @RUNE_CONTEXT 1 assembly, ingestion, LoreScript compilation, read-only smart-action evaluation, and staged-only sleep consolidation.',
    },
    servers: [{ url: 'http://127.0.0.1:3100', description: 'Local Observatory Loopback Server' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Optional bearer token enforced on mutating endpoints whenever ODIN_SIDECAR_TOKEN is set.',
        },
      },
      schemas: {
        ObserverRole: {
          type: 'string',
          enum: roleEnum,
          default: 'external',
          description: 'Heimdall observer clearance role (defaults strictly to external, overrideable via ODIN_SIDECAR_DEFAULT_ROLE).',
        },
        SidecarSuccessEnvelope: {
          type: 'object',
          required: ['ok', 'data'],
          properties: {
            ok: { type: 'boolean', const: true },
            data: { type: 'object', additionalProperties: true },
          },
        },
        SidecarErrorEnvelope: {
          type: 'object',
          required: ['ok', 'error'],
          properties: {
            ok: { type: 'boolean', const: false },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
        },
      },
    },
    paths: {
      '/api/v1/sidecar/health': {
        get: {
          summary: 'Sidecar health, vault status, heap usage, and build commit',
          responses: { ...okEnvelope('Healthy sidecar status'), 403: errorResponses[403], 405: errorResponses[405] },
        },
      },
      '/api/v1/sidecar/recall': {
        post: {
          summary: 'Heimdall-scoped card search and episodic memory recall',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['query'],
                  properties: {
                    query: { type: 'string' },
                    limit: { type: 'integer', minimum: 1, maximum: 50, default: 12 },
                    includeMemories: { type: 'boolean', default: true },
                    ...roleAndObserverBodyProps,
                  },
                },
              },
            },
          },
          responses: { ...okEnvelope('Recall results'), 400: errorResponses[400], 403: errorResponses[403], 413: errorResponses[413], 415: errorResponses[415], 500: errorResponses[500] },
        },
      },
      '/api/v1/sidecar/context': {
        post: {
          summary: 'Compile Heimdall-filtered @RUNE_CONTEXT 1 packet',
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    focalNuid: { type: 'string' },
                    focalEntity: { type: 'string' },
                    query: { type: 'string' },
                    purpose: { type: 'string', default: 'writing' },
                    maxTokens: { type: 'integer', minimum: MIN_CONTEXT_MAX_TOKENS, maximum: MAX_CONTEXT_MAX_TOKENS, default: DEFAULT_CONTEXT_MAX_TOKENS },
                    ...roleAndObserverBodyProps,
                  },
                },
              },
            },
          },
          responses: { ...okEnvelope('Compiled @RUNE_CONTEXT 1 packet'), 400: errorResponses[400], 403: errorResponses[403], 404: errorResponses[404], 413: errorResponses[413], 415: errorResponses[415], 500: errorResponses[500] },
        },
      },
      '/api/v1/sidecar/ingest': {
        post: {
          summary: 'Ingest prose or LoreScript with provenance staging',
          security: [{}, { bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    rawText: { type: 'string' },
                    text: { type: 'string' },
                    sourceDoc: { type: 'string', default: 'sidecar-ingest' },
                    domainPack: { type: 'string' },
                    sourceTier: { type: 'string' },
                    independentSourceId: { type: 'string' },
                    createSourceBox: { type: 'boolean' },
                    ...roleAndObserverBodyProps,
                  },
                },
              },
            },
          },
          responses: { ...okEnvelope('Ingestion result'), 400: errorResponses[400], 401: errorResponses[401], 403: errorResponses[403], 409: errorResponses[409], 413: errorResponses[413], 415: errorResponses[415], 500: errorResponses[500] },
        },
      },
      '/api/v1/sidecar/lorescript': {
        post: {
          summary: 'Compile and evaluate LoreScript v5 (read-only unless apply=true)',
          security: [{}, { bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['source'],
                  properties: {
                    source: { type: 'string' },
                    taskName: { type: 'string' },
                    apply: { type: 'boolean', default: false },
                    ...roleAndObserverBodyProps,
                  },
                },
              },
            },
          },
          responses: { ...okEnvelope('Compilation diagnostics and evaluation'), 400: errorResponses[400], 401: errorResponses[401], 403: errorResponses[403], 413: errorResponses[413], 415: errorResponses[415], 500: errorResponses[500] },
        },
      },
      '/api/v1/sidecar/smart-actions': {
        get: {
          summary: 'Read-only Heimdall-filtered smart actions and behavior-tree tag evaluation',
          parameters: [
            { name: 'role', in: 'query', schema: { $ref: '#/components/schemas/ObserverRole' } },
            { name: 'observer', in: 'query', schema: { type: 'string' } },
            { name: 'cardNuid', in: 'query', schema: { type: 'string' } },
            { name: 'entity', in: 'query', schema: { type: 'string' } },
            { name: 'tags', in: 'query', schema: { type: 'string' }, description: 'Comma-separated tag IDs.' },
            { name: 'blockers', in: 'query', schema: { type: 'string' }, description: 'Comma-separated active blocker names.' },
            { name: 'packs', in: 'query', schema: { type: 'string' }, description: 'Comma-separated tag pack IDs.' },
            { name: 'maxActions', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 128, default: 48 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 32, default: 12 }, description: 'Wake-up smart-action queue cap (default 12, max 32).' },
          ],
          responses: { ...okEnvelope('Read-only smart actions evaluation'), 400: errorResponses[400], 403: errorResponses[403], 405: errorResponses[405], 500: errorResponses[500] },
        },
      },
      '/api/v1/sidecar/sleep': {
        post: {
          summary: 'Run one sleep consolidation step strictly in staged-only mode',
          security: [{}, { bearerAuth: [] }],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    limit: { type: 'integer', minimum: 1, maximum: 32, default: 12 },
                    workingBuffer: { type: 'array', items: { type: 'object', additionalProperties: true } },
                    ...roleAndObserverBodyProps,
                  },
                },
              },
            },
          },
          responses: { ...okEnvelope('Staged-only sleep summary'), 400: errorResponses[400], 401: errorResponses[401], 403: errorResponses[403], 409: errorResponses[409], 413: errorResponses[413], 415: errorResponses[415], 500: errorResponses[500] },
        },
      },
    },
  };
}

export async function handleSidecarV1Routes(req, res, url) {
  const pathname = url.pathname;
  if (pathname !== '/api/v1/openapi.json' && !pathname.startsWith('/api/v1/sidecar/')) {
    return false;
  }

  try {
    if (pathname === '/api/v1/openapi.json') {
      if (req.method !== 'GET') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      sendJson(res, 200, buildSidecarOpenApiSpec());
      return true;
    }

    if (pathname === '/api/v1/sidecar/health') {
      if (req.method !== 'GET') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      const world = rt.state.engine.store.getWorld('default');
      const activePaths = getActiveWorkspacePaths();
      let cards = 0;
      for (const c of world.cards.values()) {
        if (c && !c.deleted) cards += 1;
      }
      const commit = String(process.env.ODIN_BUILD_COMMIT ?? '').trim() || 'unknown';
      sendOk(res, {
        status: 'ok',
        version: SIDECAR_API_VERSION,
        commit,
        vaultStatus: {
          workspaceId: rt.activeWorkspaceId || 'default',
          exists: fs.existsSync(activePaths.vaultPath),
          hydratedFromVault: Boolean(rt.personalVaultLoaded),
          cards,
          links: world.links.length,
        },
        heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
        mcpAvailable: true,
        heartbeat: getHeartbeatSnapshot(),
      });
      return true;
    }

    if (pathname === '/api/v1/sidecar/recall') {
      if (req.method !== 'POST') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      const body = await readJsonBody(req);
      const query = String(body.query ?? '').trim();
      if (!query) {
        sendErr(res, 400, 'BAD_REQUEST', 'Provide a non-empty "query" string.');
        return true;
      }
      const eff = resolveSidecarObserver(body.observer, body.role);
      const limit = clampInt(body.limit, 1, 50, 12);
      const activeDomainPack = resolveActiveDomainPack();
      const organToggles = resolvePantheonOrganToggles(process.env);
      const visibleHits = rt.state.engine.queries.card
        .search({
          worldId: 'default',
          query,
          match: 'terms',
          observer: eff.observer,
          role: eff.role,
          actingForCreator: eff.isCreator,
        })
        .filter((c) => c && c.nuid !== ROOT_ANCHOR_NUID && (eff.isCreator || !isCardSealedForNonCreator(c)));
      const shadowEnabled = Boolean(rt.state.engine.store.getWorld('default')?.settings?.shadowEnabled);
      const maskShadow = !eff.isCreator && !shadowEnabled;
      let hitsRaw = visibleHits.slice(0, limit);
      let forsetiReranked = false;
      if (organToggles.forseti && visibleHits.length > 0) {
        const rr = rerankCandidatesWithForseti(
          visibleHits.map((card) => {
            const safeContent = maskShadow
              ? stripShadowLinesFromPreview(card.content ?? '')
              : (card.content ?? '');
            return {
              id: card.nuid,
              text: `${card.title} ${safeContent} ${(card.tags ?? []).join(' ')}`,
              boundary: card.boundary ? { state: card.boundary.state } : undefined,
              card,
            };
          }),
          query,
          { observerRole: eff.role, maxCandidates: 64, enabled: true },
        );
        if (rr.usedForseti) {
          forsetiReranked = true;
          hitsRaw = rr.ranked.slice(0, limit).map((item) => item.card);
          if (rt.state) {
            rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
            rt.state.organFireCounts.forseti += 1;
          }
        }
      }
      const hits = hitsRaw.map((c) =>
        formatStateCardSummary(c, activeDomainPack, 240, { role: eff.role, shadowEnabled }),
      );
      const memories =
        body.includeMemories === false
          ? []
          : rt.state.engine.queries.memory
              .recall({
                worldId: 'default',
                observer: eff.observer,
                role: eff.role,
                actingForCreator: eff.isCreator,
                query,
              })
              .slice(0, limit);
      sendOk(res, {
        query,
        observer: eff.observer,
        role: eff.role,
        clampedFromEscalation: eff.clampedFromEscalation,
        count: hits.length,
        hits,
        memories,
        forsetiReranked,
      });
      return true;
    }

    if (pathname === '/api/v1/sidecar/context') {
      if (req.method !== 'POST') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      const body = await readJsonBody(req);
      const eff = resolveSidecarObserver(body.observer, body.role);
      const world = rt.state.engine.store.getWorld('default');
      const requestedRef = String(body.focalNuid ?? body.focalEntity ?? '').trim();
      const queryText = String(body.query ?? '').trim();
      const rawPurpose = String(body.purpose ?? 'writing').trim().toLowerCase();
      const purpose = VALID_CONTEXT_PURPOSES.has(rawPurpose) ? rawPurpose : 'writing';
      const maxTokens = clampInt(body.maxTokens, MIN_CONTEXT_MAX_TOKENS, MAX_CONTEXT_MAX_TOKENS, DEFAULT_CONTEXT_MAX_TOKENS);

      let focalNuid = null;
      if (requestedRef) {
        const candidate = findCardByRef(world, requestedRef);
        const visible =
          candidate && (eff.isCreator || !isCardSealedForNonCreator(candidate))
            ? rt.state.engine.queries.card.get({
                worldId: 'default',
                nuid: candidate.nuid,
                observer: eff.observer,
                role: eff.role,
                actingForCreator: eff.isCreator,
              })
            : null;
        if (!visible) {
          sendErr(res, 404, 'NOT_FOUND', `Focal node "${requestedRef}" not found or sealed to observer "${eff.observer}".`);
          return true;
        }
        focalNuid = visible.nuid;
      } else if (queryText) {
        const topHit = rt.state.engine.queries.card
          .search({
            worldId: 'default',
            query: queryText,
            match: 'terms',
            observer: eff.observer,
            role: eff.role,
            actingForCreator: eff.isCreator,
          })
          .find((c) => c && c.nuid !== ROOT_ANCHOR_NUID && (eff.isCreator || !isCardSealedForNonCreator(c)));
        focalNuid = topHit ? topHit.nuid : getFocalNuid(world);
      } else {
        focalNuid = getFocalNuid(world);
      }

      const ctxRes = rt.state.engine.queries.context.loreContext({
        worldId: 'default',
        focalNuid,
        observer: eff.observer,
        role: eff.role,
        actingForCreator: eff.isCreator,
        purpose,
      });

      let text = ctxRes.allowed ? normalizeRuneContextText(ctxRes.text) : '';
      let truncated = false;
      const maxChars = maxTokens * 4;
      if (text.length > maxChars) {
        text = text.slice(0, maxChars);
        truncated = true;
      }
      sendOk(res, {
        observer: eff.observer,
        role: eff.role,
        clampedFromEscalation: eff.clampedFromEscalation,
        focalNuid,
        allowed: Boolean(ctxRes.allowed),
        text,
        estimatedTokens: estimateTokens(text),
        truncated,
      });
      return true;
    }

    if (pathname === '/api/v1/sidecar/ingest') {
      if (req.method !== 'POST') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      const tokenCheck = requireSidecarWriteToken(req);
      if (!tokenCheck.ok) {
        sendErr(res, tokenCheck.status, tokenCheck.code, tokenCheck.message);
        return true;
      }
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const eff = resolveSidecarObserver(body.observer, body.role);
      if (!SIDECAR_WRITE_ROLES.has(eff.role)) {
        sendErr(res, 403, 'FORBIDDEN', `Role "${eff.role}" is not permitted to ingest into canon.`);
        return true;
      }
      const rawText = String(body.rawText ?? body.text ?? '').trim();
      if (!rawText) {
        sendErr(res, 400, 'BAD_REQUEST', 'Provide non-empty "rawText" or "text" to ingest.');
        return true;
      }
      const activeJob = jobs.getActiveJob();
      if (activeJob) {
        sendErr(res, 409, 'CONFLICT', `Another job (${activeJob.kind}) is currently running.`);
        return true;
      }
      const sourceDoc =
        typeof body.sourceDoc === 'string' && body.sourceDoc.trim() ? body.sourceDoc.trim() : 'sidecar-ingest';
      const domainPack =
        typeof body.domainPack === 'string' && body.domainPack.trim() ? body.domainPack.trim() : undefined;
      const sourceTier = normalizeSourceTrustTier(body.sourceTier) ?? undefined;
      const independentSourceId =
        typeof body.independentSourceId === 'string' && body.independentSourceId.trim()
          ? body.independentSourceId.trim()
          : undefined;
      const organToggles = resolvePantheonOrganToggles(process.env);
      let effectiveText = rawText;
      let synReport = null;
      if (organToggles.syn) {
        const shield = applyDataJitsuShield(rawText);
        effectiveText = shield.sanitizedText;
        synReport = shield.report;
        if (rt.state) {
          rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
          rt.state.organFireCounts.syn += 1;
        }
      }
      const ingestResult = await runIngestion(effectiveText, {
        actor: eff.observer,
        sourceDoc,
        domainPack,
        sourceTier,
        independentSourceId,
        synAlreadyApplied: organToggles.syn,
        ...(body.createSourceBox !== undefined ? { createSourceBox: Boolean(body.createSourceBox) } : {}),
      });
      if (!ingestResult.stopped) {
        harvestWhispersFromText(effectiveText, { maxNew: 10, observer: eff.observer });
        harvestTbdFieldWhispers(eff.observer, eff.role, 10);
        persistPersonalVault();
      }
      sendOk(res, {
        observer: eff.observer,
        role: eff.role,
        clampedFromEscalation: eff.clampedFromEscalation,
        sourceDoc,
        ingestResult,
        ...(synReport ? { synReport } : {}),
      });
      return true;
    }

    if (pathname === '/api/v1/sidecar/lorescript') {
      if (req.method !== 'POST') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
      const eff = resolveSidecarObserver(body.observer, body.role);
      const source = String(body.source ?? '').trim();
      if (!source) {
        sendErr(res, 400, 'BAD_REQUEST', 'LoreScript "source" cannot be empty.');
        return true;
      }
      const applyCanon = body.apply === true;
      if (applyCanon) {
        const tokenCheck = requireSidecarWriteToken(req);
        if (!tokenCheck.ok) {
          sendErr(res, tokenCheck.status, tokenCheck.code, tokenCheck.message);
          return true;
        }
        if (!SIDECAR_WRITE_ROLES.has(eff.role)) {
          sendErr(res, 403, 'FORBIDDEN', `Role "${eff.role}" is not permitted to apply LoreScript to canon.`);
          return true;
        }
      }
      const core = getSessionCore();
      const exec = core.executeLoreScriptProgram(source, {
        taskName: typeof body.taskName === 'string' && body.taskName.trim() ? body.taskName.trim() : undefined,
        commitConcepts: false,
      });
      let applied = false;
      if (applyCanon) {
        const batchId = `sidecar-ls-${Date.now().toString(36)}`;
        const materialized = applyLoreScriptFromEntry(core, exec, {
          actor: eff.observer,
          batchId,
          source,
          speculative: false,
        });
        if (materialized.skipped) {
          rt.state.coreNeedsFullSync = true;
        } else {
          applied = true;
          if (exec.program.ok && exec.program.bundle.actions.length > 0) {
            core.actionRegistry.syncToWorld(rt.state.engine.store.getWorld('default'));
          }
          syncWorldAndPersist({ saveLexicon: materialized.conceptsCommitted.length > 0 });
        }
      } else {
        rt.state.coreNeedsFullSync = true;
      }
      sendOk(res, {
        ok: Boolean(exec.program.ok),
        version: exec.program.version,
        observer: eff.observer,
        role: eff.role,
        clampedFromEscalation: eff.clampedFromEscalation,
        applied,
        htnPlan: exec.htnPlan,
        actionsCompiled: exec.program.bundle.actions.map((a) => ({
          id: a.id,
          name: a.name,
          domain: a.domain,
          parents: a.parents,
        })),
        ruleset: {
          bindings: exec.program.ruleset.bindings,
          tbdBindings: exec.program.ruleset.tbdBindings,
          errors: exec.program.ruleset.errors,
        },
        diagnostics: exec.program.conformance.diagnostics,
        actionDiagnostics: exec.program.actionDiagnostics,
        legacyVttTokensDetected: exec.program.legacyVttTokensDetected,
      });
      return true;
    }

    if (pathname === '/api/v1/sidecar/smart-actions') {
      if (req.method !== 'GET') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      const eff = resolveSidecarObserver(url.searchParams.get('observer'), url.searchParams.get('role'));
      const world = rt.state.engine.store.getWorld('default');
      const requestedPacks = parseListParam(url.searchParams.get('packs'));
      let tagRegistry = DEFAULT_TAG_BEHAVIOR_REGISTRY;
      if (requestedPacks.length > 0) {
        try {
          tagRegistry = createTagBehaviorRegistryForPacks(requestedPacks);
        } catch (err) {
          sendErr(res, 400, 'BAD_REQUEST', err instanceof Error ? err.message : 'Invalid tag pack selection.');
          return true;
        }
      }
      const tags = parseListParam(url.searchParams.get('tags'));
      const blockers = parseListParam(url.searchParams.get('blockers'));
      const maxActions = clampInt(url.searchParams.get('maxActions'), 1, 128, 48);
      const rawCardRef = String(url.searchParams.get('cardNuid') ?? url.searchParams.get('entity') ?? '').trim();

      let cardNuid;
      if (rawCardRef) {
        const matchedCard = findCardByRef(world, rawCardRef);
        if (!matchedCard) {
          sendOk(res, {
            cardVisible: false,
            observer: eff.observer,
            role: eff.role,
            clampedFromEscalation: eff.clampedFromEscalation,
            available: [],
            blocked: [],
            whyBlocked: [],
            enabledPacks: tagRegistry.enabledPacks,
            activePackDigest: tagRegistry.activePackDigest,
            readOnly: true,
          });
          return true;
        }
        cardNuid = matchedCard.nuid;
      }

      const evaluation = evaluateUnifiedSmartActions(
        world,
        {
          actorId: eff.observer,
          role: eff.role,
          facts: {},
          needs: {},
        },
        {
          ...(cardNuid ? { cardNuid } : {}),
          ...(tags.length > 0 ? { tags } : {}),
          ...(blockers.length > 0 ? { activeBlockers: blockers } : {}),
          tagRegistry,
          maxActions,
        },
      );

      let available = evaluation.available;
      let blocked = evaluation.blocked;
      if (!eff.isCreator) {
        const sealedActionIds = collectSealedActionIds(tagRegistry);
        available = available.filter(
          (entry) =>
            entry?.safety?.privacyBoundary !== 'sealed' &&
            !sealedActionIds.has(entry.actionId),
        );
        blocked = blocked.filter((receipt) => !sealedActionIds.has(receipt.actionId));
      }

      const wakeUpLimit = clampWakeUpQueueLimit(url.searchParams.get('limit') ?? undefined);
      const wakeUpActionQueue = buildWakeUpActionQueueFromWorld(world, {
        observer: eff.observer,
        role: eff.role,
        limit: wakeUpLimit,
      });
      const canSeeLastReceipt =
        eff.isCreator ||
        (sleepCycleRunner.lastConsolidationReceipt !== null &&
          sleepCycleRunner.lastConsolidationReceiptRole !== 'creator');
      const consolidationReceipt = canSeeLastReceipt
        ? sleepCycleRunner.lastConsolidationReceipt
        : null;

      sendOk(res, {
        cardVisible: evaluation.cardVisible,
        observer: eff.observer,
        role: eff.role,
        clampedFromEscalation: eff.clampedFromEscalation,
        available,
        blocked,
        whyBlocked: blocked,
        wakeUpActionQueue,
        consolidationReceipt,
        enabledPacks: evaluation.enabledPacks,
        activePackDigest: evaluation.activePackDigest,
        readOnly: true,
      });
      return true;
    }

    if (pathname === '/api/v1/sidecar/sleep') {
      if (req.method !== 'POST') {
        sendErr(res, 405, 'METHOD_NOT_ALLOWED', `Method ${req.method} not allowed on ${pathname}.`);
        return true;
      }
      const tokenCheck = requireSidecarWriteToken(req);
      if (!tokenCheck.ok) {
        sendErr(res, tokenCheck.status, tokenCheck.code, tokenCheck.message);
        return true;
      }
      const body = await readJsonBody(req);
      const eff = resolveSidecarObserver(body.observer, body.role);
      const wakeUpLimit = clampWakeUpQueueLimit(body.limit);
      if (body.workingBuffer !== undefined) {
        if (!SIDECAR_WRITE_ROLES.has(eff.role)) {
          sendErr(res, 403, 'FORBIDDEN', `Role "${eff.role}" is not permitted to append workingBuffer entries.`);
          return true;
        }
        if (Array.isArray(body.workingBuffer)) {
          for (const item of body.workingBuffer) {
            if (item && typeof item === 'object') {
              appendWorkingEpisodicBufferEntry(item);
            }
          }
        }
      }
      const stepRes = await runSingleSleepCycleStep(eff.observer, eff.role, {
        commitPolicyOverride: 'stage-review',
      });
      if (stepRes?.busy) {
        sendErr(res, 409, 'CONFLICT', stepRes.error || 'A sleep cycle or background job is already in flight.');
        return true;
      }
      if (stepRes && stepRes.ok === false && stepRes.heapGuard) {
        sendErr(res, 409, 'CONFLICT', stepRes.error || 'Heap guard reached.');
        return true;
      }
      const world = rt.state.engine.store.getWorld('default');
      const wakeUpActionQueue = rankAndFilterWakeUpQueue(
        Array.isArray(stepRes?.wakeUpActionQueue) ? stepRes.wakeUpActionQueue : [],
        {
          world,
          observer: eff.observer,
          role: eff.role,
          limit: wakeUpLimit,
        },
      );
      sendOk(res, {
        status: stepRes?.displayState ?? stepRes?.status?.displayState ?? 'idle',
        stepAction: stepRes?.stepAction ?? 'idle',
        appliedCount: Number(stepRes?.appliedCount ?? 0),
        stagedCount: Number(stepRes?.stagedCount ?? 0),
        displayReason: stepRes?.displayReason ?? '',
        commitPolicy: 'stage',
        consolidationReceipt: stepRes?.consolidationReceipt ?? null,
        wakeUpActionQueue,
        observer: eff.observer,
        role: eff.role,
        clampedFromEscalation: eff.clampedFromEscalation,
      });
      return true;
    }

    sendErr(res, 404, 'NOT_FOUND', `Unknown sidecar endpoint: ${req.method} ${pathname}`);
    return true;
  } catch (err) {
    const rawStatus = Number(err?.statusCode);
    const statusCode = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
    const message =
      statusCode >= 500
        ? 'Internal sidecar error.'
        : (err instanceof Error ? err.message : String(err));
    sendErr(res, statusCode, statusToErrorCode(statusCode), message);
    return true;
  }
}
