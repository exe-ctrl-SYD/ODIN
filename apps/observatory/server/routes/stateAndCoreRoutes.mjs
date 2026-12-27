// @target: /apps/observatory/server/routes/stateAndCoreRoutes.mjs | @lang: javascript
// @intent: HTTP routes for uploads, state snapshots, cards, links, progress, reset/undo, knowledge map, core CRUD, LoreScript run, ops, and tag behaviors.

import fs from 'node:fs';
import v8 from 'node:v8';
import {
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  LORE_ENTRY_FLAGS,
  LORE_TEMPLATE_CATEGORIES,
  PANTHEON_MANIFEST,
  buildOpCallGbnfGrammar,
  compileLoreScriptProgram,
  createPantheonOrganFireCounts,
  createTagBehaviorRegistryForPacks,
  executeCatalogueOp,
  extractEntryFlags,
  filterCardForObserver,
  getComponentTemplatesFor,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  getTemplateById,
  isCardHeimdallBoundaryRestricted,
  isShadowField,
  listTemplates,
  resolvePantheonOrganToggles,
  resolveSigil,
  validateCardFieldsAgainstTemplate,
  validateCardLinksAgainstTemplate,
} from '../../../../packages/core/dist/index.js';
import { VALKYRIE_ROSTER } from '../../../../packages/swarm/dist/index.js';
import {
  YGGDRASIL_MAX_BODY_BYTES,
  readJsonBody,
  rejectNonCreatorRole,
  sendJson,
} from '../httpUtils.mjs';
import { applyLoreScriptFromEntry } from '../ingestionEngine.mjs';
import { buildKnowledgeMapPayload } from '../knowledgeMapBuilder.mjs';
import {
  appendRefineryRecord,
  countRefineryRecords,
  errorStore,
  getActiveWorkspacePaths,
  getJobSnapshot,
  jobs,
  recordTrace,
  requestStopActiveJob,
  resolveActiveDomainPack,
  rt,
  semanticIndex,
} from '../runtimeState.mjs';
import {
  buildStatePayload,
  buildWorldTelemetry,
  formatStateCardSummary,
  stripShadowLinesFromPreview,
} from '../statePayloads.mjs';
import { getMcpStatusSnapshot } from './mcpRoutes.mjs';
import {
  cleanupStagedUpload,
  receiveBinaryUpload,
} from '../uploadStore.mjs';
import {
  allocateNextNuid,
  createCleanVaultSession,
  ensureBeliefLedger,
  findCardByRef,
  getHeartbeatSnapshot,
  getSessionCore,
  getWorldActionRegistry,
  hydrateCardRecord,
  isAuthorObserver,
  makeUniqueLinkId,
  normalizeBoundaryInput,
  normalizeContainmentAxis,
  normalizeEdgeDirection,
  pageInVaultFromColander,
  reindexWorldSemantics,
  removeSingleCardSemantics,
  sanitizeFieldMetaMap,
  syncWorldAndPersist,
  upsertSingleCardSemantics,
} from '../vaultSession.mjs';
import { clampInt } from '../whispersAndInward.mjs';

export async function handleStateAndCoreRoutes(req, res, url) {
if (req.method === 'POST' && url.pathname === '/api/uploads/binary') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/uploads/binary')) return true;
    let decodedName = 'upload.pdf';
    try {
      decodedName = decodeURIComponent(String(req.headers['x-file-name'] ?? 'upload.pdf'));
    } catch {
      decodedName = String(req.headers['x-file-name'] ?? 'upload.pdf');
    }
    const staged = await receiveBinaryUpload(req, decodedName);
    sendJson(res, 200, staged);
    return true;
  }

if (req.method === 'DELETE' && url.pathname === '/api/uploads/binary') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/uploads/binary')) return true;
    const id = url.searchParams.get('id') ?? '';
    const deleted = cleanupStagedUpload(id.trim());
    sendJson(res, 200, { ok: true, deleted });
    return true;
  }

if (req.method === 'GET' && (url.pathname === '/api/state' || url.pathname === '/api/state/summary')) {
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const isSummaryAlias = url.pathname === '/api/state/summary';
    const fullParam = String(url.searchParams.get('full') ?? '').trim().toLowerCase();
    const modeParam = String(url.searchParams.get('mode') ?? '').trim().toLowerCase();
    const full = !isSummaryAlias && (fullParam === '1' || fullParam === 'true' || modeParam === 'full');
    const cardLimit = url.searchParams.has('cardLimit') ? Number(url.searchParams.get('cardLimit')) : undefined;
    const linkLimit = url.searchParams.has('linkLimit') ? Number(url.searchParams.get('linkLimit')) : undefined;
    sendJson(res, 200, buildStatePayload(observer, role, { full, cardLimit, linkLimit }));
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/cards') {
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const q = String(url.searchParams.get('q') ?? '').trim().toLowerCase();
    const sigFilter = String(url.searchParams.get('sig') ?? 'ALL').trim().toUpperCase();
    const offset = clampInt(url.searchParams.get('offset'), 0, 1_000_000, 0);
    const limit = clampInt(url.searchParams.get('limit'), 1, 200, 50);
    const activeDomainPack = resolveActiveDomainPack();
    const visibleCardsRaw = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });

    let matchedCards = visibleCardsRaw;
    if (sigFilter && sigFilter !== 'ALL') {
      matchedCards = matchedCards.filter((c) => String(c.sig ?? '').toUpperCase() === sigFilter);
    }
    if (q) {
      matchedCards = matchedCards.filter((c) => {
        if (c.title.toLowerCase().includes(q) || c.nuid.toLowerCase().includes(q)) return true;
        if (String(c.sig ?? '').toLowerCase().includes(q)) return true;
        if ((c.tags ?? []).some((t) => String(t).toLowerCase().includes(q))) return true;
        return String(c.content ?? '').slice(0, 400).toLowerCase().includes(q);
      });
    }

    const slice = matchedCards
      .slice(offset, offset + limit)
      .map((c) => formatStateCardSummary(c, activeDomainPack, 240));
    sendJson(res, 200, {
      ok: true,
      total: visibleCardsRaw.length,
      matched: matchedCards.length,
      offset,
      limit,
      hasMore: offset + slice.length < matchedCards.length,
      cards: slice,
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/links') {
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const nuidFilter = String(url.searchParams.get('nuid') ?? '').trim();
    const offset = clampInt(url.searchParams.get('offset'), 0, 1_000_000, 0);
    const limit = clampInt(url.searchParams.get('limit'), 1, 500, 100);
    const world = rt.state.engine.store.getWorld('default');
    const visibleNuidSet = new Set(rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' }).map((c) => c.nuid));
    const authorClearance = isAuthorObserver(observer, role);
    const visibleLinksAll = world.links.filter((l) => {
      if (l.isSecret && !authorClearance) return false;
      const srcCard = world.cards.get(l.sourceNuid);
      const tgtCard = world.cards.get(l.targetNuid);
      if (srcCard?.deleted || tgtCard?.deleted) return false;
      if (authorClearance) return true;
      return visibleNuidSet.has(l.sourceNuid) && visibleNuidSet.has(l.targetNuid);
    });
    const filteredLinks = nuidFilter
      ? visibleLinksAll.filter((l) => l.sourceNuid === nuidFilter || l.targetNuid === nuidFilter)
      : visibleLinksAll;
    const slice = filteredLinks.slice(offset, offset + limit).map((l) => ({ ...l }));
    sendJson(res, 200, {
      ok: true,
      total: visibleLinksAll.length,
      matched: filteredLinks.length,
      offset,
      limit,
      hasMore: offset + slice.length < filteredLinks.length,
      links: slice,
    });
    return true;
  }

if (
    req.method === 'GET' &&
    (url.pathname === '/api/health' ||
      url.pathname === '/api/progress/status' ||
      (url.pathname === '/api/progress' && url.searchParams.get('format') === 'json'))
  ) {
    sendJson(res, 200, {
      ok: true,
      job: getJobSnapshot(),
      heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
      heartbeat: getHeartbeatSnapshot(),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/heartbeat') {
    const core = getSessionCore();
    sendJson(res, 200, {
      ok: true,
      heartbeat: getHeartbeatSnapshot(),
      telemetry: core.getTelemetry(),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/beliefs') {
    const entity = String(url.searchParams.get('entity') ?? '').trim();
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const ledger = ensureBeliefLedger();
    let beliefs = entity ? ledger.getEntityBeliefs(entity) : [];
    if (entity && role !== 'creator') {
      const world = rt.state.engine.store.getWorld('default');
      const entLow = entity.toLowerCase();
      let matchedCard = world.cards.get(entity) ?? null;
      if (!matchedCard) {
        for (const c of world.cards.values()) {
          if (c && !c.deleted && (c.nuid.toLowerCase() === entLow || c.title.trim().toLowerCase() === entLow)) {
            matchedCard = c;
            break;
          }
        }
      }
      if (matchedCard && !filterCardForObserver(world, matchedCard, { observer, role, actingForCreator: false })) {
        beliefs = [];
      }
    }
    sendJson(res, 200, {
      ok: true,
      entity: entity || null,
      beliefs,
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/progress') {
    jobs.attachProgressSse(req, res);
    return true;
  }

if (
    req.method === 'POST' &&
    (url.pathname === '/api/jobs/stop' || url.pathname === '/api/ingest/stop' || url.pathname === '/api/progress/stop')
  ) {
    const body = await readJsonBody(req).catch(() => ({}));
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), url.pathname)) return true;
    const stopRequested = requestStopActiveJob('Stopped by user');
    sendJson(res, 200, { ok: true, stopRequested, job: getJobSnapshot() });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/reset') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/reset')) return true;
    const clearErrors = body.clearErrors !== false;
    const clearErrorLogFile = body.clearErrorLogFile !== false;
    rt.state = createCleanVaultSession();
    if (clearErrors) {
      errorStore.clear({ clearDisk: clearErrorLogFile });
    }
    if (body.clearPersonalVault === true) {
      try {
        const vp = getActiveWorkspacePaths().vaultPath;
        if (fs.existsSync(vp)) fs.unlinkSync(vp);
      } catch {
        // ignore
      }
      rt.personalVaultLoaded = false;
    }
    if (typeof body.focalNuid === 'string' && body.focalNuid.trim()) {
      rt.state.focalNuid = body.focalNuid.trim();
    }
    reindexWorldSemantics();
    getSessionCore({ forceFullSync: true });
    recordTrace(
      'Observatory',
      'reset',
      `Initialized clean Odin Knowledge Vault (1 root card${body.clearPersonalVault === true ? ', cleared disk vault' : ''}).`,
    );
    sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/undo') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/undo')) return true;
    const batchId = body.batchId ?? rt.state.mergedBatches.pop();
    if (batchId) {
      rt.state.engine.commands.change.undo({
        actor: 'creator:odin',
        targetId: batchId,
        cascade: true,
      });
      rt.state.stage = 'undone';
      syncWorldAndPersist();
      recordTrace('Journal Undo', 'undone', `Undid batch "${batchId}" and restored prior canonical state.`);
    }
    sendJson(res, 200, buildStatePayload(body.observer ?? 'creator:odin', body.role ?? 'creator'));
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/knowledge-map') {
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const scope = url.searchParams.get('scope') ?? 'unified';
    const includeWhispers = url.searchParams.get('includeWhispers') !== 'false';
    const includeMeronyms = url.searchParams.get('includeMeronyms') !== 'false';
    const includeSynonyms = url.searchParams.get('includeSynonyms') === 'true';
    const maxNodes = Number(url.searchParams.get('maxNodes') ?? '0') || 0;
    const expandCluster = url.searchParams.get('expandCluster') ?? '';
    const clusterLimit = Number(url.searchParams.get('clusterLimit') ?? '250') || 250;
    sendJson(
      res,
      200,
      buildKnowledgeMapPayload({
        observer,
        role,
        scope,
        includeWhispers,
        includeMeronyms,
        includeSynonyms,
        maxNodes,
        expandCluster,
        clusterLimit,
      }),
    );
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/templates') {
    const world = rt.state.engine.store.getWorld('default');
    const category = url.searchParams.get('category') ?? undefined;
    const sig = url.searchParams.get('sig') ?? undefined;
    const domain = url.searchParams.get('domain') ?? undefined;
    const kind = url.searchParams.get('kind') ?? undefined;
    const query = url.searchParams.get('q') ?? undefined;
    const includeComponents = url.searchParams.get('includeComponents') !== 'false';
    const templates = listTemplates({
      category,
      sig,
      domain,
      kind,
      query,
      includeComponents,
      includeShadow: Boolean(world.settings.shadowEnabled),
    }).map((t) => ({
      id: t.id,
      title: t.title,
      sig: t.sig,
      category: t.category,
      version: t.version,
      supersedes: t.supersedes ?? null,
      kind: t.kind ?? 'template',
      domains: t.domains,
      purpose: t.purpose,
      component_of: t.component_of ?? null,
      sig_status: t.sig_status,
      sectionCount: t.sections.length,
      fieldCount: t.sections.reduce(
        (acc, sec) => acc + sec.fields.length + (sec.subsections ?? []).reduce((a, sub) => a + sub.fields.length, 0),
        0,
      ),
    }));
    sendJson(res, 200, {
      total: templates.length,
      categories: LORE_TEMPLATE_CATEGORIES,
      entryFlags: LORE_ENTRY_FLAGS,
      templates,
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/template') {
    const world = rt.state.engine.store.getWorld('default');
    const idParam = url.searchParams.get('id') ?? '';
    const sigParam = url.searchParams.get('sig') ?? '';
    const tpl = (idParam ? getTemplateById(idParam) : undefined) ?? (sigParam ? getDefaultTemplateForSig(sigParam) : undefined);
    if (!tpl) {
      sendJson(res, 404, { error: `Template "${idParam || sigParam}" not found.` });
      return true;
    }
    if (tpl.content_flag === 'shadow' && !world.settings.shadowEnabled) {
      sendJson(res, 403, { error: `LS3136: World has not opted in to Shadow template "${tpl.id}".` });
      return true;
    }
    const components = getComponentTemplatesFor(tpl.id, {
      includeShadow: Boolean(world.settings.shadowEnabled),
    });
    sendJson(res, 200, { template: tpl, components });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/card') {
    const nuid = url.searchParams.get('nuid') ?? '';
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const actingForCreator = role === 'creator';
    let card = rt.state.engine.queries.card.get({ nuid, observer, role, actingForCreator });
    if (!card && nuid) {
      pageInVaultFromColander(nuid, { includeOneHopNeighbors: true });
      card = rt.state.engine.queries.card.get({ nuid, observer, role, actingForCreator });
    }
    const cardBoundaryState = card?.boundary?.state ?? 'open';
    const cardClearance = card?.boundary?.clearance ?? 'public';
    const blockedForNonCreator =
      !actingForCreator &&
      Boolean(card) &&
      (cardBoundaryState === 'sealed' ||
        cardBoundaryState === 'isolated' ||
        cardClearance === 'author-only' ||
        cardClearance === 'hidden');
    if (!card || blockedForNonCreator) {
      sendJson(res, 404, { error: `Card "${nuid}" not found or blocked by Huginn for observer "${observer}".` });
      return true;
    }
    const components = rt.state.engine.queries.card.components({ nuid: card.nuid, observer, role, actingForCreator });
    const loreContext = rt.state.engine.queries.context.loreContext({
      focalNuid: card.nuid,
      observer,
      role,
      actingForCreator,
      purpose: 'writing',
    });
    const world = rt.state.engine.store.getWorld('default');
    const links = world.links.filter((l) => {
      if (l.isSecret && !actingForCreator) return false;
      return l.sourceNuid === card.nuid || l.targetNuid === card.nuid;
    });
    const rawChanges = rt.state.engine.queries.changes
      .list({
        nuid: card.nuid,
        includeUndone: true,
        observer,
        role,
        actingForCreator,
      })
      .slice(-15)
      .reverse();
    const changes = !world.settings.shadowEnabled
      ? rawChanges.map((entry) => {
          const scrubbedFieldDiffs = Array.isArray(entry.fieldDiffs)
            ? entry.fieldDiffs
                .filter((fd) => {
                  const key = String(fd?.field ?? '');
                  return !(/^(?:sex|shadow)_/i.test(key) || isShadowField(key, card));
                })
                .map((fd) => ({
                  ...fd,
                  ...(typeof fd.before === 'string' ? { before: stripShadowLinesFromPreview(fd.before) } : {}),
                  ...(typeof fd.after === 'string' ? { after: stripShadowLinesFromPreview(fd.after) } : {}),
                }))
            : entry.fieldDiffs;
          const scrubbedTouchedKeys = Array.isArray(entry.touchedKeys)
            ? entry.touchedKeys.filter((tk) => {
                const raw = String(tk ?? '');
                const tail = raw.includes(':') ? raw.slice(raw.lastIndexOf(':') + 1) : raw;
                return !(/^(?:sex|shadow)_/i.test(tail) || isShadowField(tail, card));
              })
            : entry.touchedKeys;
          return {
            ...entry,
            ...(typeof entry.summary === 'string' ? { summary: stripShadowLinesFromPreview(entry.summary) } : {}),
            fieldDiffs: scrubbedFieldDiffs,
            touchedKeys: scrubbedTouchedKeys,
          };
        })
      : rawChanges;
    const cardTemplate = (card.templateId ? getTemplateById(card.templateId) : undefined) ?? getDefaultTemplateForSig(card.sig);
    const templateValidation = validateCardFieldsAgainstTemplate(card, {
      shadowEnabled: Boolean(world.settings.shadowEnabled),
    });
    const attachableComponents = cardTemplate
      ? getComponentTemplatesFor(cardTemplate.id, {
        includeShadow: Boolean(world.settings.shadowEnabled),
      }).map((comp) => ({
        id: comp.id,
        title: comp.title,
        sig: comp.sig,
        fieldCount: comp.sections.reduce(
          (acc, sec) => acc + sec.fields.length + (sec.subsections ?? []).reduce((a, sub) => a + sub.fields.length, 0),
          0,
        ),
      }))
      : [];
    const responseCard = !world.settings.shadowEnabled
      ? (() => {
        const cleanFields = {};
        for (const [k, v] of Object.entries(card.fields ?? {})) {
          if (/^(?:sex|shadow)_/i.test(k) || isShadowField(k, card)) continue;
          cleanFields[k] = typeof v === 'string' ? stripShadowLinesFromPreview(v) : v;
        }
        return {
          ...card,
          content: stripShadowLinesFromPreview(card.content ?? ''),
          fields: cleanFields,
        };
      })()
      : card;
    const entryFlags = Array.from(
      new Set([...extractEntryFlags(responseCard.content ?? ''), ...extractEntryFlags(responseCard.fields ?? {})]),
    );
    const linkedTargets = links
      .filter((l) => l.sourceNuid === card.nuid)
      .map((l) => ({
        targetNuid: l.targetNuid,
        targetSig: String(world.cards.get(l.targetNuid)?.sig ?? 'CPT'),
      }));
    const linkValidation = validateCardLinksAgainstTemplate(responseCard, linkedTargets);
    sendJson(res, 200, {
      card: responseCard,
      components,
      loreContext,
      links,
      changes,
      attachableComponents,
      entryFlags,
      linkValidation,
      template: cardTemplate
        ? {
          id: cardTemplate.id,
          title: cardTemplate.title,
          sig: cardTemplate.sig,
          category: cardTemplate.category,
          sectionCount: cardTemplate.sections.length,
          fieldCount: cardTemplate.sections.reduce(
            (acc, sec) =>
              acc + sec.fields.length + (sec.subsections ?? []).reduce((a, sub) => a + sub.fields.length, 0),
            0,
          ),
        }
        : null,
      templateValidation,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/core/card/lore-check') {
    const body = await readJsonBody(req);
    const source = String(body.source ?? '');
    const program = compileLoreScriptProgram(source);
    sendJson(res, 200, {
      ok: program.ok,
      version: program.version,
      bindings: program.ruleset.bindings,
      tbdBindings: program.ruleset.tbdBindings,
      rulesetErrors: program.ruleset.errors,
      edges: program.edges,
      concepts: program.concepts,
      actions: program.bundle.actions.map((a) => ({ id: a.id, name: a.name, domain: a.domain })),
      tasks: Object.keys(program.bundle.htnDomain.tasks),
      forks: program.forks,
      queries: program.queries,
      diagnostics: program.conformance.diagnostics,
      legacyVttTokensDetected: program.legacyVttTokensDetected,
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/cognitive-node') {
    const nuid = url.searchParams.get('nuid') ?? '';
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const zoomRaw = Number(url.searchParams.get('zoom') ?? 1);
    const zoom = zoomRaw === 0 ? 0 : zoomRaw === 2 ? 2 : 1;
    const world = rt.state.engine.store.getWorld('default');
    const core = getSessionCore();
    const actingForCreator = role === 'creator';
    const node = core.projectNode(world, nuid, { observer, role, actingForCreator }, { zoom });
    if (!node) {
      sendJson(res, 404, {
        error: `Cognitive node "${nuid}" not found or blocked by Huginn for observer "${observer}".`,
      });
      return true;
    }
    const queryText =
      String(url.searchParams.get('query') ?? url.searchParams.get('q') ?? '').trim() ||
      node.identity.title;
    const horizon = core.assembleFractalHorizon(
      world,
      node.identity.nuid,
      { observer, role, actingForCreator },
      { maxZoom: zoom, queryText, organToggles: resolvePantheonOrganToggles(process.env) },
    );
    if (horizon.forsetiApplied && rt.state) {
      rt.state.organFireCounts = rt.state.organFireCounts ?? createPantheonOrganFireCounts();
      rt.state.organFireCounts.forseti += 1;
    }
    sendJson(res, 200, { node, horizon });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/core/card') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/core/card')) return true;
    const world = rt.state.engine.store.getWorld('default');
    const title = String(body.title ?? '').trim();
    if (!title) {
      const err = new Error('Card title is required.');
      err.statusCode = 400;
      throw err;
    }
    const templateId =
      typeof body.templateId === 'string' && body.templateId.trim() ? body.templateId.trim() : undefined;
    const sig = resolveSigil(String(body.sig ?? getTemplateById(templateId ?? '')?.sig ?? 'CPT'));
    const rawNuid = String(body.nuid ?? '').trim();
    const existing = rawNuid
      ? rt.state.engine.queries.card.get({ nuid: rawNuid, observer: 'creator:odin', role: 'creator' })
      : null;
    const nuid = existing?.nuid ?? (rawNuid || allocateNextNuid(world, 'ODIN', sig, title, 'SYD'));
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean)
      : String(body.tags ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
    const content = String(body.content ?? '');
    const fields = body.fields && typeof body.fields === 'object' ? body.fields : {};
    const fieldMeta = sanitizeFieldMetaMap(body.fieldMeta);
    const boundary = normalizeBoundaryInput(body.boundary, existing?.boundary, title);
    const targetMode = body.mode ?? world.settings.authoringMode;

    let result;
    if (targetMode === 'outline') {
      result = rt.state.engine.commands.authoring.write({
        actor: 'scribe:workbench',
        kind: existing ? 'card.update' : 'card.create',
        targetNuid: nuid,
        ...(templateId ? { templateId } : {}),
        title,
        sig,
        content,
        tags,
        fields,
        ...(fieldMeta ? { fieldMeta } : {}),
        rationale: body.rationale ?? 'Submitted via Core Workbench in Outline mode',
        source: 'workbench',
        mode: 'outline',
      });
      recordTrace('Core Workbench', rt.state.stage, `Proposed ${existing ? 'update' : 'create'} for "${title}" (${nuid}).`);
    } else if (existing) {
        const updated = rt.state.engine.commands.card.update({
          actor: 'creator:odin',
          nuid: existing.nuid,
          patch: {
            ...(templateId ? { templateId } : {}),
            title,
            sig,
            type: sig,
            tags,
            content,
            fields,
            ...(fieldMeta !== undefined ? { fieldMeta } : {}),
            ...(boundary !== undefined ? { boundary } : {}),
          },
          replaceFields: body.replaceFields !== false,
          mode: 'discovery',
        });
        result = { applied: true, mode: 'discovery', card: updated };
        recordTrace('Core Workbench', rt.state.stage, `Updated card "${title}" (${nuid}).`);
      } else {
      const created = rt.state.engine.commands.card.create({
        actor: 'creator:odin',
        card: {
          nuid,
          ...(templateId ? { templateId } : {}),
          title,
          sig,
          type: sig,
          tags,
          content,
          fields,
          ...(fieldMeta ? { fieldMeta } : {}),
          ...(boundary ? { boundary } : {}),
        },
        mode: 'discovery',
      });
      result = { applied: true, mode: 'discovery', card: created };
      recordTrace('Core Workbench', rt.state.stage, `Created card "${title}" (${nuid}).`);
    }

    if (result?.applied && result.card) {
      upsertSingleCardSemantics(result.card, world);
      syncWorldAndPersist({ reindex: false });
    } else {
      syncWorldAndPersist({ reindex: false });
    }
    sendJson(res, 200, { result, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'DELETE' && url.pathname === '/api/core/card') {
    const body = await readJsonBody(req);
    const nuid = url.searchParams.get('nuid') ?? body.nuid ?? '';
    const observer = url.searchParams.get('observer') ?? body.observer ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? body.role ?? 'creator';
    if (rejectNonCreatorRole(res, url.searchParams.get('role') ?? body?.role, '/api/core/card')) return true;
    const deleted = rt.state.engine.commands.card.softDelete({ actor: 'creator:odin', nuid });
    if (!deleted) {
      sendJson(res, 404, { error: `Card "${nuid}" not found.` });
      return true;
    }
    removeSingleCardSemantics(deleted.nuid, rt.state.engine.store.getWorld('default'));
    syncWorldAndPersist({ reindex: false });
    recordTrace('Core Workbench', rt.state.stage, `Soft-deleted card "${deleted.title}" (${deleted.nuid}).`);
    sendJson(res, 200, { deleted, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/core/link') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/core/link')) return true;
    const sourceNuid = String(body.sourceNuid ?? '').trim();
    const targetNuid = String(body.targetNuid ?? '').trim();
    const relationshipType = String(body.relationshipType ?? 'relates_to').trim() || 'relates_to';
    const direction = normalizeEdgeDirection(body.direction ?? (body.isBidirectional === true ? 'bidirectional' : 'forward'));
    const axis = normalizeContainmentAxis(body.axis ?? relationshipType);
    const world = rt.state.engine.store.getWorld('default');
    const src = world.cards.get(sourceNuid);
    const tgt = world.cards.get(targetNuid);
    if (!src || src.deleted || !tgt || tgt.deleted) {
      const err = new Error(`Both link endpoints must exist ("${sourceNuid}" -> "${targetNuid}").`);
      err.statusCode = 400;
      throw err;
    }
    const weightNum = Number(body.weightMilli);
    const link = rt.state.engine.commands.link.create({
      actor: 'creator:odin',
      link: {
        id: makeUniqueLinkId('lnk-wb'),
        sourceNuid,
        targetNuid,
        relationshipType,
        direction,
        axis,
        ...(Number.isFinite(weightNum) ? { weightMilli: Math.max(0, Math.min(1000, Math.trunc(weightNum))) } : {}),
        isBidirectional: direction === 'bidirectional',
        isSecret: Boolean(body.isSecret),
      },
    });
    syncWorldAndPersist();
    recordTrace('Core Workbench', rt.state.stage, `Linked ${sourceNuid} [${axis}:${relationshipType}, ${direction}] -> ${targetNuid}.`);
    sendJson(res, 200, { link, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'DELETE' && url.pathname === '/api/core/link') {
    const body = await readJsonBody(req);
    const id = String(url.searchParams.get('id') ?? body.id ?? '').trim();
    const observer = url.searchParams.get('observer') ?? body.observer ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? body.role ?? 'creator';
    if (rejectNonCreatorRole(res, url.searchParams.get('role') ?? body?.role, '/api/core/link')) return true;
    if (!id) {
      sendJson(res, 400, { error: 'Link id is required.' });
      return true;
    }
    const removed = rt.state.engine.commands.link.delete({ actor: 'creator:odin', id });
    if (!removed) {
      sendJson(res, 404, { error: `Link "${id}" not found.` });
      return true;
    }
    syncWorldAndPersist();
    recordTrace('Core Workbench', rt.state.stage, `Removed link "${id}".`);
    sendJson(res, 200, { removed, id, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/core/settings') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/core/settings')) return true;
    const patch = body.settings && typeof body.settings === 'object' ? body.settings : body;
    const settingsPatch = {};
    if (patch.authoringMode === 'outline' || patch.authoringMode === 'discovery') {
      settingsPatch.authoringMode = patch.authoringMode;
    }
    if (typeof patch.shadowEnabled === 'boolean') {
      settingsPatch.shadowEnabled = patch.shadowEnabled;
    }
    if (patch.timeMode === 'paused' || patch.timeMode === 'step' || patch.timeMode === 'live') {
      settingsPatch.timeMode = patch.timeMode;
    }
    const settings = rt.state.engine.commands.world.settings.update({
      actor: 'creator:odin',
      settings: settingsPatch,
    });
    syncWorldAndPersist({ reindex: settingsPatch.shadowEnabled !== undefined });
    recordTrace('Core Settings', rt.state.stage, `Updated world settings (${JSON.stringify(settingsPatch)}).`);
    sendJson(res, 200, { settings, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/core/proposal/decide') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/core/proposal/decide')) return true;
    const proposalId = String(body.proposalId ?? '').trim();
    const decision = body.decision === 'reject' ? 'reject' : 'approve';
    let ok = false;
    if (decision === 'approve') {
      const resApprove = rt.state.engine.commands.proposal.approve({ actor: 'creator:odin', proposalId });
      ok = Boolean(resApprove.ok);
    } else {
      ok = rt.state.engine.commands.proposal.reject({ actor: 'creator:odin', proposalId });
    }
    syncWorldAndPersist();
    recordTrace('Proposal Queue', rt.state.stage, `${decision === 'approve' ? 'Approved' : 'Rejected'} proposal ${proposalId} (ok=${ok}).`);
    sendJson(res, 200, { ok, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/core/tick') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/core/tick')) return true;
    const ticks = Math.max(1, Math.trunc(Number(body.ticks ?? 1)));
    const result = rt.state.engine.commands.time.advance({
      actor: 'creator:odin',
      ticks,
      reason: 'step',
    });
    syncWorldAndPersist({ reindex: false });
    recordTrace('World Clock', rt.state.stage, `Advanced world tick ${result.fromTick} -> ${result.toTick}.`);
    sendJson(res, 200, { result, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/core/undo') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/core/undo')) return true;
    const targetId = String(body.targetId ?? '').trim();
    if (!targetId) {
      const err = new Error('targetId (changeId or batchId) is required for undo.');
      err.statusCode = 400;
      throw err;
    }
    const result = rt.state.engine.commands.change.undo({
      actor: 'creator:odin',
      targetId,
      cascade: Boolean(body.cascade),
    });
    if (result.ok) {
      for (const h of rt.state.yggdrasilHistory) {
        if (h.batchId === targetId) h.undone = true;
      }
      rt.state.mergedBatches = rt.state.mergedBatches.filter((b) => b !== targetId);
      rt.state.stage = 'undone';
      syncWorldAndPersist();
      recordTrace('Journal Undo', 'undone', `Undid target "${targetId}" (${result.undoneChangeIds.length} change(s)).`);
    } else {
      errorStore.record({
        severity: 'warn',
        source: 'core:undo',
        route: '/api/core/undo',
        message: `Undo refused for "${targetId}": ${result.reason}`,
        context: { targetId, reason: result.reason, blockingChangeIds: result.blockingChangeIds },
        worldSnapshot: buildWorldTelemetry(),
      });
    }
    sendJson(res, 200, { result, state: buildStatePayload(observer, role) });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/export') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/core/export')) return true;
    const world = rt.state.engine.store.getWorld('default');
    const snapshot = {
      version: 1,
      exportedAt: new Date().toISOString(),
      worldId: world.worldId,
      tick: world.tick,
      canonicalHash: rt.state.engine.queries.canonicalHash(),
      runtimeHash: rt.state.engine.queries.time.runtimeHash(),
      settings: world.settings,
      cards: Array.from(world.cards.values()).filter((c) => !c.deleted).map((c) => hydrateCardRecord(c)),
      links: world.links,
      epistemicEvents: world.epistemicEvents,
      memories: world.memories,
      proposals: rt.state.engine.queries.proposals.list(),
      journal: rt.state.engine.journal.list('default'),
    };
    const payload = JSON.stringify(snapshot, null, 2);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="odin-world-snapshot.json"',
      'Cache-Control': 'no-store',
    });
    res.end(payload);
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/core/pantheon') {
    const mem = process.memoryUsage();
    const mcpSnap = getMcpStatusSnapshot();
    const liveOrganCount = PANTHEON_MANIFEST.filter((p) => (p.status ?? 'live') === 'live').length;
    const optInOrganCount = PANTHEON_MANIFEST.length - liveOrganCount;
    const heapLimitMb = Math.round(v8.getHeapStatistics().heap_size_limit / (1024 * 1024));
    sendJson(res, 200, {
      pantheon: PANTHEON_MANIFEST,
      pantheonCount: PANTHEON_MANIFEST.length,
      liveOrganCount,
      optInOrganCount,
      valkyries: VALKYRIE_ROSTER,
      refineryCount: countRefineryRecords(),
      semanticIndexedCards: reindexWorldSemantics(),
      yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
      vaultExists: fs.existsSync(getActiveWorkspacePaths().vaultPath),
      mcpSessions: mcpSnap.activeSessions,
      mcpTotalCalls: mcpSnap.stats.totalCalls,
      romMounted: Boolean(rt.state.romVaultStatus?.mounted),
      heap: {
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        heapTotalMb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
        rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        capMb: heapLimitMb,
      },
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/lorescript/run') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    const source = String(body.source ?? '').trim();
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const actingForCreator = role === 'creator';
    if (!source) {
      sendJson(res, 400, { error: 'LoreScript source cannot be empty.' });
      return true;
    }

    const applyCanon = body.apply === true;
    if (applyCanon || body.saveAsSkill) {
      if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/lorescript/run (write)')) return true;
    }

    const batchId = `ls-run-${Date.now().toString(36)}`;
    const core = getSessionCore();
    const exec = core.executeLoreScriptProgram(source, {
      taskName: typeof body.taskName === 'string' && body.taskName.trim() ? body.taskName.trim() : undefined,
      commitConcepts: false,
    });

    const materialized = actingForCreator
      ? applyLoreScriptFromEntry(core, exec, {
          actor: observer,
          batchId,
          source,
          speculative: !applyCanon,
        })
      : {
          skipped: true,
          reason: 'read_only_observer',
          conceptsCommitted: [],
          persistedEdges: 0,
          createdCardNuids: [],
          updatedBoundaryNuids: [],
          forkResults: [],
        };
    if (!actingForCreator || !applyCanon || materialized.skipped) rt.state.coreNeedsFullSync = true;

    if (actingForCreator && materialized.conceptsCommitted.length > 0) {
      for (const c of materialized.conceptsCommitted) {
        appendRefineryRecord({
          id: `sft-concept-${c.lemma}-${Date.now().toString(36)}`,
          format: 'sft',
          source: 'lorescript_v5',
          system: 'Odin LoreScript v5.0 Compiler: compile @CONCEPT into Yggdrasil.',
          prompt: `Compile concept "${c.lemma}" in LoreScript v5.0`,
          chosen: source.slice(0, 2000),
          metadata: { conceptId: c.conceptId, hypernym: c.hypernym },
        });
      }
    }

    reindexWorldSemantics();
    const world = rt.state.engine.store.getWorld('default');
    const recallResults = exec.program.queries
      .filter((q) => q.kind === 'recall')
      .map((q) => {
        const rawHits = semanticIndex.search(q.queryText, q.topK);
        const hits = actingForCreator
          ? rawHits
          : rawHits.filter((h) => {
              const card = world.cards.get(h.nuid);
              return Boolean(
                card &&
                filterCardForObserver(world, card, { observer, role, actingForCreator: false }) &&
                !isCardHeimdallBoundaryRestricted(world, card),
              );
            });
        return {
          queryText: q.queryText,
          topK: q.topK,
          hits,
        };
      });

    const forkResults = materialized.forkResults;

    if (actingForCreator && applyCanon && exec.program.ok && exec.program.bundle.actions.length > 0) {
      core.actionRegistry.syncToWorld(world);
    }

    let savedSkillNuid = null;
    if (actingForCreator && body.saveAsSkill && exec.program.ok) {
      const rawTitle = String(body.skillTitle ?? 'Custom LoreScript Skill').trim() || 'Custom LoreScript Skill';
      const existingSkill = findCardByRef(world, rawTitle);
      savedSkillNuid = existingSkill?.nuid ?? allocateNextNuid(world, 'ODIN', 'SKL', rawTitle, 'SYD');
      const fields = {
        lorescript_version: exec.program.version,
        tasks_defined: Object.keys(exec.program.bundle.htnDomain.tasks).join(', '),
        actions_defined: exec.program.bundle.actions.map((a) => a.id).join(', '),
      };
      if (existingSkill) {
        rt.state.engine.commands.card.update({
          actor: observer,
          nuid: savedSkillNuid,
          patch: { title: rawTitle, sig: 'SKL', type: 'SKL', content: source, fields },
          batchId,
          mode: 'discovery',
        });
      } else {
        rt.state.engine.commands.card.create({
          actor: observer,
          card: {
            nuid: savedSkillNuid,
            title: rawTitle,
            sig: 'SKL',
            type: 'SKL',
            tags: ['skill', 'lorescript-v5'],
            content: source,
            fields,
          },
          batchId,
          mode: 'discovery',
        });
      }
      getWorldActionRegistry(world);
    }

    if (actingForCreator && exec.program.ok && (exec.htnPlan?.ok || exec.program.bundle.actions.length > 0 || body.saveAsSkill)) {
      appendRefineryRecord({
        id: `sft-ls-${Date.now().toString(36)}`,
        format: 'sft',
        source: 'lorescript_v5',
        system: 'Odin LoreScript v5.0 Compiler: emit valid cognitive @TASK/@METHOD/@ACT/@CONCEPT/@FORK.',
        prompt: `Execute LoreScript program${body.skillTitle ? ` (${body.skillTitle})` : ''}`,
        chosen: source,
        metadata: {
          version: exec.program.version,
          htnOk: exec.htnPlan?.ok ?? null,
          actionCount: exec.program.bundle.actions.length,
        },
      });
    }

    if (actingForCreator) {
      syncWorldAndPersist({ saveLexicon: materialized.conceptsCommitted.length > 0 });
      recordTrace(
        'LoreScript v5.0',
        'executed',
        `Compiled v${exec.program.version} (concepts=${materialized.conceptsCommitted.length}, persistedEdges=${materialized.persistedEdges}, htnOk=${exec.htnPlan?.ok ?? 'none'}).`,
      );
    }

    sendJson(res, 200, {
      ok: exec.program.ok,
      version: exec.program.version,
      skipped: materialized.skipped,
      reason: materialized.reason,
      conceptsCommitted: materialized.conceptsCommitted,
      edgesAdded: Math.max(exec.edgesAdded, materialized.persistedEdges),
      persistedEdges: materialized.persistedEdges,
      createdCardNuids: materialized.createdCardNuids,
      updatedBoundaryNuids: materialized.updatedBoundaryNuids,
      htnPlan: exec.htnPlan,
      recallResults,
      forkResults,
      savedSkillNuid,
      actionsCompiled: exec.program.bundle.actions.map((a) => ({ id: a.id, name: a.name, domain: a.domain, parents: a.parents })),
      ruleset: {
        bindings: exec.program.ruleset.bindings,
        tbdBindings: exec.program.ruleset.tbdBindings,
        errors: exec.program.ruleset.errors,
      },
      diagnostics: exec.program.conformance.diagnostics,
      actionDiagnostics: exec.program.actionDiagnostics,
      legacyVttTokensDetected: exec.program.legacyVttTokensDetected,
      refineryCount: countRefineryRecords(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/ops/execute') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const candidateIds = Array.isArray(body.candidateIds) ? new Set(body.candidateIds.map(String)) : undefined;
    const opRes = executeCatalogueOp(rt.state.engine, 'default', body, {
      observer,
      role,
      actingForCreator: role === 'creator',
      ...(candidateIds ? { candidateIds } : {}),
    });
    sendJson(res, opRes.ok ? 200 : 400, {
      ...opRes,
      gbnfGrammar: body.includeGrammar ? buildOpCallGbnfGrammar(candidateIds ? Array.from(candidateIds) : []) : undefined,
    });
    return true;
  }

function isSealedPrivacyAction(action) {
  return action?.safety?.privacyBoundary === 'sealed';
}

function filterBundleForRole(bundle, isCreator) {
  if (!bundle) return null;
  if (isCreator) return bundle;
  const allActions = Array.isArray(bundle.actions) ? bundle.actions : [];
  const visibleActions = allActions.filter((a) => !isSealedPrivacyAction(a));
  if (allActions.length > 0 && visibleActions.length === 0) {
    return null;
  }
  return visibleActions.length === allActions.length
    ? bundle
    : { ...bundle, actions: visibleActions };
}

function isSealedActionId(registry, tagList, actionId) {
  for (const tag of tagList) {
    const bundle = registry.get(tag);
    if (!bundle) continue;
    const found = bundle.actions.find((a) => a.actionId === actionId);
    if (found) return isSealedPrivacyAction(found);
  }
  return false;
}

if (req.method === 'GET' && url.pathname === '/api/tags/behaviors') {
    const rawTags = String(url.searchParams.get('tags') ?? '').trim();
    const rawBlockers = String(url.searchParams.get('blockers') ?? '').trim();
    const rawPacks = String(url.searchParams.get('packs') ?? '').trim();
    const role = url.searchParams.get('role');
    const isCreator = String(role ?? '').trim().toLowerCase() === 'creator';
    const blockers = rawBlockers ? rawBlockers.split(',').map((b) => b.trim()).filter(Boolean) : [];
    const requestedPacks = rawPacks ? rawPacks.split(',').map((p) => p.trim()).filter(Boolean) : undefined;
    const registry = requestedPacks
      ? createTagBehaviorRegistryForPacks(requestedPacks)
      : DEFAULT_TAG_BEHAVIOR_REGISTRY;
    if (rawTags) {
      const tagList = rawTags.split(',').map((t) => t.trim()).filter(Boolean);
      const bundles = tagList
        .map((t) => filterBundleForRole(registry.get(t), isCreator))
        .filter(Boolean);
      const allActions = registry.collectActionsForTags(tagList);
      const rawActions = blockers.length > 0
        ? registry.collectActionsForTags(tagList, { blockers })
        : allActions;
      const actions = isCreator ? rawActions : rawActions.filter((a) => !isSealedPrivacyAction(a));
      const tickPreview = blockers.length > 0
        ? registry.evaluateTagsBehavior(tagList, {}, { blockers })
        : null;
      const whyBlocked = isCreator
        ? (tickPreview?.prunedActions ?? [])
        : (tickPreview?.prunedActions ?? []).filter((r) => !isSealedActionId(registry, tagList, r.actionId));
      sendJson(res, 200, {
        ok: true,
        tags: isCreator ? tagList : bundles.map((b) => b.tag),
        blockers,
        bundles,
        actions,
        whyBlocked,
        enabledPacks: registry.enabledPacks,
        activePackDigest: registry.activePackDigest,
      });
      return true;
    }
    const bundles = registry.listBundles()
      .map((b) => filterBundleForRole(b, isCreator))
      .filter(Boolean);
    sendJson(res, 200, {
      ok: true,
      tags: bundles.map((b) => b.tag),
      bundles,
      enabledPacks: registry.enabledPacks,
      activePackDigest: registry.activePackDigest,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/tags/behaviors/tick') {
    const body = await readJsonBody(req);
    const isCreator = String(body.role ?? '').trim().toLowerCase() === 'creator';
    const tags = Array.isArray(body.tags) ? body.tags.map(String) : [];
    const context = body.context && typeof body.context === 'object' ? body.context : {};
    const blockers = Array.isArray(body.blockers) ? body.blockers.map(String).filter(Boolean) : [];
    const requestedPacks = Array.isArray(body.packs) ? body.packs.map(String).filter(Boolean) : undefined;
    const registry = requestedPacks
      ? createTagBehaviorRegistryForPacks(requestedPacks)
      : DEFAULT_TAG_BEHAVIOR_REGISTRY;
    const rawResult = registry.evaluateTagsBehavior(tags, context, { blockers });
    let result = rawResult;
    let whyBlocked = rawResult.prunedActions ?? [];
    if (!isCreator) {
      const visibleBundles = rawResult.matchedTags
        .map((t) => filterBundleForRole(registry.get(t), false))
        .filter(Boolean);
      const visibleTagSet = new Set(visibleBundles.map((b) => b.tag));
      const unlockedActions = rawResult.unlockedActions.filter((a) => !isSealedPrivacyAction(a));
      whyBlocked = whyBlocked.filter((r) => !isSealedActionId(registry, rawResult.matchedTags, r.actionId));
      const selectedVisible =
        Boolean(rawResult.selectedActionId) &&
        unlockedActions.some((a) => a.actionId === rawResult.selectedActionId);
      const trace = rawResult.trace.filter((line) => {
        const colon = line.indexOf(':');
        const tagPrefix = colon >= 0 ? line.slice(0, colon) : line;
        return visibleTagSet.has(tagPrefix);
      });
      result = {
        ...rawResult,
        matchedTags: rawResult.matchedTags.filter((t) => visibleTagSet.has(t)),
        selectedTag: selectedVisible ? rawResult.selectedTag : null,
        selectedActionId: selectedVisible ? rawResult.selectedActionId : null,
        selectedLabel: selectedVisible ? rawResult.selectedLabel : null,
        status: selectedVisible ? rawResult.status : 'failure',
        trace,
        unlockedActions,
        prunedActions: whyBlocked,
      };
    }
    sendJson(res, 200, {
      ok: true,
      result,
      blockers,
      whyBlocked,
      enabledPacks: result.enabledPacks ?? registry.enabledPacks,
      activePackDigest: result.activePackDigest ?? registry.activePackDigest,
    });
    return true;
  }

  return false;
}
