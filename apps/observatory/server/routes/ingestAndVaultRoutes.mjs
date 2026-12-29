// @target: /apps/observatory/server/routes/ingestAndVaultRoutes.mjs | @lang: javascript
// @intent: HTTP routes for ingestion, file loading, linguistics lab, autonomy settings, vault boxes/save/import, workspaces, and cartridges.

import fs from 'node:fs';
import path from 'node:path';
import {
  FRACTAL_WORKSPACE_TEMPLATES,
  createMountedCartridgeIndex,
  deleteFractalWorkspace,
  deleteKnowledgeCartridge,
  listFractalWorkspaces,
  listKnowledgeCartridges,
  mountKnowledgeCartridgeIntoWorld,
  resolveWorkspacePaths,
  sanitizeCartridgeSlug,
  sanitizeWorkspaceSlug,
  saveKnowledgeCartridge,
  saveWorkspaceManifest,
  unmountKnowledgeCartridgeFromWorld,
} from '../../../../packages/core-store-json/dist/index.js';
import {
  applyDataJitsuShield,
  classifyEdgeVerbToAxis,
  classifyEntitySig,
  createPantheonOrganFireCounts,
  createSleepDStarRouteCache,
  filterCardForObserver,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  isCardHeimdallBoundaryRestricted,
  normalizeSourceTrustTier,
  resolvePantheonOrganToggles,
} from '../../../../packages/core/dist/index.js';
import {
  analyzeProseWithSaga,
  extractImplicitRelationsWithLoopback,
  isLoopbackEndpoint,
  preExtractDeterministicScaffold,
  segmentProseSentences,
  synthesizeScoredSentence,
  tagSentencePOS,
} from '../../../../packages/linguistics/dist/index.js';
import { yieldEventLoop } from '../../jobRunner.mjs';
import { extractDocumentText } from '../../pdfExtract.mjs';
import {
  getAutonomySettings,
  listSourceBoxes,
  updateAutonomySettings,
} from '../../sourceBoxes.mjs';
import {
  getTaskWorkerSnapshot,
  syncBackgroundTaskWorker,
} from '../taskWorker.mjs';
import {
  LEGACY_ROOT_ANCHOR_NUID,
  OBSERVATORY_DIR,
  ROOT_ANCHOR_NUID,
  YGGDRASIL_MAX_BODY_BYTES,
  readJsonBody,
  rejectNonCreatorRole,
  sendJson,
} from '../httpUtils.mjs';
import {
  applyLoreScriptFromEntry,
  runIngestion,
  toLiveGraphCardNode,
  toLiveGraphEdge,
} from '../ingestionEngine.mjs';
import { buildSourceOps } from '../nornAndHeartbeat.mjs';
import {
  DATA_ROOT_DIR,
  bumpSessionEpoch,
  chatSession,
  countRefineryRecords,
  errorStore,
  finishActiveJob,
  flushGraphBatch,
  getActiveWorkspacePaths,
  nodeRoleCache,
  queueGraphItems,
  recordTrace,
  rejectIfJobActive,
  resolveActiveDomainPack,
  rt,
  semanticIndex,
  startActiveJob,
  stopWhisperAutoRunner,
  updateActiveJob,
} from '../runtimeState.mjs';
import {
  buildCompactIngestState,
  buildStatePayload,
} from '../statePayloads.mjs';
import {
  cleanupStagedUpload,
  resolveUploadedFileInput,
} from '../uploadStore.mjs';
import {
  allocateNextNuid,
  buildSessionFromWorkspaceTemplate,
  classifyTextSigOrFallback,
  classifyUploadedFileSig,
  findCardByRef,
  getFocalNuid,
  getSessionCore,
  hasDuplicateLink,
  loadWorkspaceIntoSession,
  makeUniqueLinkId,
  normalizeContainmentAxis,
  normalizeEdgeDirection,
  persistPersonalVault,
  reindexWorldSemantics,
  resetLexiconForMode,
  resolveRecognizedSigil,
  syncWorldAndPersist,
} from '../vaultSession.mjs';
import {
  harvestTbdFieldWhispers,
  harvestWhispersFromText,
} from '../whispersAndInward.mjs';

export async function handleIngestAndVaultRoutes(req, res, url) {
if (req.method === 'POST' && url.pathname === '/api/ingest') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/ingest')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const sourceDoc = typeof body.sourceDoc === 'string' && body.sourceDoc.trim() ? body.sourceDoc.trim() : 'ingest';
    const domainPack = typeof body.domainPack === 'string' && body.domainPack.trim() ? body.domainPack.trim() : undefined;
    const sourceTier = normalizeSourceTrustTier(body.sourceTier) ?? undefined;
    const independentSourceId =
      typeof body.independentSourceId === 'string' && body.independentSourceId.trim()
        ? body.independentSourceId.trim()
        : undefined;
    const rawText = typeof body.rawText === 'string' ? body.rawText.trim() : '';
    if (!rawText) {
      sendJson(res, 400, { error: 'Provide prose or LoreScript text to ingest into the vault.' });
      return true;
    }
    if (typeof body.focalNuid === 'string' && body.focalNuid.trim()) {
      rt.state.focalNuid = body.focalNuid.trim();
    }
    if (rejectIfJobActive(res)) return true;
    const wantLightweight = body.lightweight === true || body.includeState === false;
    rt.state.ingestProgress = {
      active: true,
      sourceDoc,
      cardsAdded: 0,
      linksAdded: 0,
      recentBatchNuids: [],
      categoryCounts: {},
      updatedAt: new Date().toISOString(),
    };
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
      actor: observer,
      sourceDoc,
      domainPack,
      sourceTier,
      independentSourceId,
      synAlreadyApplied: organToggles.syn,
      ...(body.createSourceBox !== undefined ? { createSourceBox: Boolean(body.createSourceBox) } : {}),
    });
    const worldAfterIngest = rt.state.engine.store.getWorld('default');
    const catCounts = {};
    const recentNuids = [];
    for (const c of worldAfterIngest.cards.values()) {
      if (c.deleted) continue;
      const sKey = String(c.sig || 'CPT');
      catCounts[sKey] = (catCounts[sKey] ?? 0) + 1;
      recentNuids.push(c.nuid);
    }
    rt.state.ingestProgress = {
      active: false,
      sourceDoc,
      cardsAdded: Number(ingestResult.cardsCreated ?? ingestResult.createdCards ?? 0),
      linksAdded: Number(ingestResult.linksCreated ?? ingestResult.createdLinks ?? 0),
      recentBatchNuids: recentNuids.slice(-25),
      categoryCounts: catCounts,
      updatedAt: new Date().toISOString(),
    };
    if (!ingestResult.stopped) {
      harvestWhispersFromText(effectiveText, { maxNew: 10, observer });
      harvestTbdFieldWhispers(observer, role, 10);
      persistPersonalVault();
    }
    if (wantLightweight) {
      sendJson(res, 200, { ok: true, ingestResult, ...(synReport ? { synReport } : {}), ...buildCompactIngestState(observer, role) });
    } else {
      sendJson(res, 200, { ingestResult, ...(synReport ? { synReport } : {}), ...buildStatePayload(observer, role) });
    }
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/settings/autonomy') {
    const world = rt.state.engine.store.getWorld('default');
    sendJson(res, 200, { ok: true, settings: getAutonomySettings(world), taskWorker: getTaskWorkerSnapshot() });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/settings/autonomy') {
    const body = await readJsonBody(req);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/settings/autonomy')) return true;
    const world = rt.state.engine.store.getWorld('default');
    const settings = updateAutonomySettings(world, body);
    syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
    syncBackgroundTaskWorker({ clearCircuitBreaker: body.autoRunTasks === true });
    recordTrace('Settings', 'autonomy', `Updated autonomy settings (asserted>=${settings.autoCommitAssertedMilli}, provisional>=${settings.autoCommitProvisionalMilli}, passiveLM=${settings.passiveLmEnabled}, autoRunTasks=${settings.autoRunTasks}).`);
    sendJson(res, 200, { ok: true, settings, taskWorker: getTaskWorkerSnapshot() });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/vault/source-boxes') {
    const world = rt.state.engine.store.getWorld('default');
    const observer = url.searchParams.get('observer') ?? 'creator:odin';
    const role = url.searchParams.get('role') ?? 'creator';
    const actingForCreator = role === 'creator';
    const rawBoxes = listSourceBoxes(world);
    const boxes = actingForCreator
      ? rawBoxes
      : rawBoxes.filter((b) => {
          const boxCard = world.cards.get(b.nuid);
          return Boolean(
            boxCard &&
            filterCardForObserver(world, boxCard, { observer, role, actingForCreator: false }) &&
            !isCardHeimdallBoundaryRestricted(world, boxCard),
          );
        });
    sendJson(res, 200, { ok: true, boxes });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/vault/organize-sources') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/vault/organize-sources')) return true;
    const resOrg = buildSourceOps(observer).organize();
    sendJson(res, 200, {
      ok: true,
      ...resOrg,
      boxes: listSourceBoxes(rt.state.engine.store.getWorld('default')),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/vault/import') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/vault/import')) return true;
    const snap = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : body;
    if (!snap || !Array.isArray(snap.cards)) {
      sendJson(res, 400, { error: 'Invalid snapshot JSON: expected an object containing a "cards" array.' });
      return true;
    }

    const world = rt.state.engine.store.getWorld('default');
    const merge = Boolean(body.merge);
    if (!merge) {
      bumpSessionEpoch();
      world.cards.clear();
      world.links.length = 0;
      world.epistemicEvents.length = 0;
      world.memories.length = 0;
      world.whispers.clear();
      if (typeof snap.tick === 'number') world.tick = snap.tick;
      if (snap.settings && typeof snap.settings === 'object') {
        world.settings = { ...world.settings, ...snap.settings };
      }
    }

    let importedCards = 0;
    const remapImportedRoot = (id) => (id === LEGACY_ROOT_ANCHOR_NUID ? ROOT_ANCHOR_NUID : id);
    for (const c of snap.cards) {
      if (!c || typeof c.nuid !== 'string' || !c.nuid.trim()) continue;
      const isLegacyRoot = c.nuid === LEGACY_ROOT_ANCHOR_NUID;
      const nuid = isLegacyRoot ? ROOT_ANCHOR_NUID : c.nuid;
      const resolvedSig = isLegacyRoot
        ? 'RUNE'
        : resolveRecognizedSigil(String(c.sig ?? c.type ?? 'CPT').toUpperCase(), 'CPT');
      world.cards.set(nuid, {
        ...c,
        id: isLegacyRoot ? ROOT_ANCHOR_NUID : (c.id ?? c.nuid),
        nuid,
        sig: resolvedSig,
        type: resolvedSig,
        ...(isLegacyRoot ? { templateId: 'odin-rune' } : {}),
        tags: Array.isArray(c.tags) ? c.tags : [],
        content: String(c.content ?? ''),
        fields: c.fields && typeof c.fields === 'object' ? c.fields : {},
        version: typeof c.version === 'number' ? c.version : 1,
      });
      importedCards += 1;
    }

    let importedLinks = 0;
    const seenLinkIds = new Set(world.links.map((l) => l.id).filter(Boolean));
    for (const l of snap.links ?? []) {
      if (!l || !l.sourceNuid || !l.targetNuid) continue;
      const sourceNuid = remapImportedRoot(l.sourceNuid);
      const targetNuid = remapImportedRoot(l.targetNuid);
      const id = l.id && !seenLinkIds.has(l.id) ? l.id : makeUniqueLinkId('lnk-imp');
      if (merge && hasDuplicateLink(world, sourceNuid, targetNuid, l.relationshipType, l.direction ?? 'forward', l.axis ?? 'associative')) {
        continue;
      }
      seenLinkIds.add(id);
      world.links.push({ ...l, id, sourceNuid, targetNuid });
      importedLinks += 1;
    }

    if (!merge) {
      for (const ev of snap.epistemicEvents ?? []) world.epistemicEvents.push(ev);
      for (const mem of snap.memories ?? []) world.memories.push(mem);
      for (const dWid of snap.dismissedWhisperIds ?? []) {
        if (typeof dWid === 'string' && dWid) {
          world.whispers.set(dWid, {
            id: dWid,
            message: '[DISMISSED]',
            actor: 'yggdrasil:dismissed-tombstone',
            tick: typeof snap.tick === 'number' ? snap.tick : world.tick,
            dismissed: true,
          });
        }
      }
    }
    for (const w of snap.whispers ?? []) {
      if (!w || typeof w.id !== 'string' || typeof w.message !== 'string') continue;
      const nextTarget = w.targetNuid ? remapImportedRoot(w.targetNuid) : undefined;
      world.whispers.set(w.id, {
        id: w.id,
        ...(nextTarget ? { targetNuid: nextTarget } : {}),
        message: w.message,
        actor: String(w.actor ?? 'yggdrasil:gap-scanner'),
        tick: typeof w.tick === 'number' ? w.tick : world.tick,
        dismissed: Boolean(w.dismissed),
      });
    }

    rt.personalVaultLoaded = true;
    rt.state.coreNeedsFullSync = true;
    syncWorldAndPersist();
    recordTrace('Vault Import', 'hydrated', `${merge ? 'Merged' : 'Restored'} ${importedCards} card(s) and ${importedLinks} link(s) from snapshot.`);
    sendJson(res, 200, {
      ok: true,
      merged: merge,
      importedCards,
      importedLinks,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/files/load') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/files/load')) return true;
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    const files = Array.isArray(body.files) ? body.files : [];
    if (files.length === 0) {
      sendJson(res, 400, { error: 'At least one file is required.' });
      return true;
    }

    if (rejectIfJobActive(res)) return true;
    const MAX_BATCH_FILES = 2000;
    const FILE_SAVE_CHUNK_SIZE = 50;
    const batchFiles = files.slice(0, MAX_BATCH_FILES);
    const totalFiles = batchFiles.length;
    let totalBytes = 0;
    const fileByteSizes = batchFiles.map((f) => {
      const sz = typeof f?.text === 'string'
        ? Buffer.byteLength(f.text, 'utf8')
        : typeof f?.contentBase64 === 'string'
          ? Math.floor((f.contentBase64.length * 3) / 4)
          : Number(f?.sizeBytes) || 0;
      totalBytes += sz;
      return sz;
    });
    let bytesDone = 0;
    const loadJob = startActiveJob('files', 'reading_files', {
      ownerReq: req,
      totalChunks: totalFiles,
      filesDone: 0,
      totalFiles,
      bytesDone: 0,
      totalBytes,
      message: `Loading ${totalFiles} file(s)`,
    });
    let loadStopped = false;
    const wantLightweightFiles = body.lightweight === true || body.includeState === false;
    const batchId = `file-load-${Date.now().toString(36)}`;
    const loadedFiles = [];
    const createdNuids = [];
    const queuedFileCards = new Set();
    const queuedFileLinks = new Set();
    const emitLoadedGraphDelta = () => {
      const cards = [];
      for (const cn of createdNuids) {
        if (queuedFileCards.has(cn)) continue;
        const cardObj = world.cards.get(cn);
        const liveNode = toLiveGraphCardNode(cardObj);
        if (liveNode) {
          queuedFileCards.add(cn);
          cards.push(liveNode);
        }
      }
      const links = [];
      for (const l of world.links) {
        if (!queuedFileLinks.has(l.id) && (queuedFileCards.has(l.sourceNuid) || queuedFileCards.has(l.targetNuid))) {
          const liveEdge = toLiveGraphEdge(l);
          if (liveEdge) {
            queuedFileLinks.add(l.id);
            links.push(liveEdge);
          }
        }
      }
      if (cards.length > 0 || links.length > 0) {
        queueGraphItems(loadJob, { cards, links });
        flushGraphBatch(loadJob, true);
      }
    };
    const world = rt.state.engine.store.getWorld('default');

<<<<<<< HEAD
    for (let fileIdx = 0; fileIdx < batchFiles.length; fileIdx += 1) {
      const f = batchFiles[fileIdx];
=======
    for (const f of batchFiles) {
>>>>>>> abd530e (feat(observatory): lift 20-file cap on /api/files/load and batch vault saves)
      if (loadJob?.stopRequested) {
        loadStopped = true;
        break;
      }
      updateActiveJob(loadJob, {
        phase: 'reading_files',
        chunksDone: loadedFiles.length,
        filesDone: loadedFiles.length,
        bytesDone,
        cardsSoFar: createdNuids.length,
      });
      bytesDone += fileByteSizes[fileIdx] ?? 0;
      await yieldEventLoop();
      const name = String(f.name ?? 'untitled.txt').trim();
      let text = typeof f.text === 'string' ? f.text : '';
      if (!text && (typeof f.contentBase64 === 'string' || typeof f.uploadId === 'string')) {
        const resolved = resolveUploadedFileInput(f);
        if (resolved?.missingUpload) {
          loadedFiles.push({
            name,
            ok: false,
            code: 'PDF_EMPTY_PAYLOAD',
            errors: [resolved.error],
            warnings: [],
          });
          errorStore.record({
            severity: 'error',
            source: 'files:load',
            route: '/api/files/load',
            code: 'PDF_EMPTY_PAYLOAD',
            message: resolved.error,
            context: { fileName: name, uploadId: f.uploadId },
          });
          continue;
        }
        const extracted = extractDocumentText(resolved);
        if (typeof f.uploadId === 'string') {
          cleanupStagedUpload(f.uploadId.trim());
        }
        if (!extracted.ok) {
          loadedFiles.push({
            name,
            ok: false,
            code: extracted.code,
            errors: extracted.errors,
            warnings: extracted.warnings,
          });
          for (const errMsg of extracted.errors ?? []) {
            errorStore.record({
              severity: 'error',
              source: 'files:load',
              route: '/api/files/load',
              code: extracted.code,
              message: `${name}: ${errMsg}`,
              context: { fileName: name },
            });
          }
          continue;
        }
        text = extracted.text ?? '';
      }
      if (!text.trim()) {
        loadedFiles.push({ name, ok: false, errors: ['Empty text content'] });
        continue;
      }

      const scaffold = preExtractDeterministicScaffold(text);
      let activeEdges = scaffold.directionalEdges;
      let activeTbd = scaffold.tbdKeys;
      if (body.deepLmExtract && body.loopbackUrl && isLoopbackEndpoint(String(body.loopbackUrl))) {
        const loadEpoch = rt.sessionEpoch;
        const pass2 = await extractImplicitRelationsWithLoopback(text, scaffold, {
          endpointUrl: String(body.loopbackUrl),
          modelName: String(body.model || 'qwen2.5:0.5b'),
          apiFormat: body.apiFormat === 'openai-compat' ? 'openai-compat' : 'ollama',
          timeoutMs: 120_000,
        });
        if (rt.sessionEpoch !== loadEpoch) {
          finishActiveJob(loadJob, 'failed', { message: 'Workspace switched while extracting file relations.' });
          sendJson(res, 409, { error: 'Workspace switched while extracting file relations.' });
          return true;
        }
        activeEdges = pass2.edges;
        activeTbd = pass2.tbdKeys;
      }
      let ingestRes;
      try {
        ingestRes = await runIngestion(text, {
          sourceDoc: name,
          actor: observer,
          domainPack: body.domainPack ?? resolveActiveDomainPack(undefined, name, text),
          sourceTier: body.sourceTier,
          independentSourceId: body.independentSourceId,
          manageJob: false,
          createSourceBox: true,
          deferSave: true,
        });
      } catch (err) {
        if (err?.isJobStopped) {
          loadStopped = true;
          break;
        }
        throw err;
      }
      if (loadJob?.stopRequested) {
        loadStopped = true;
        break;
      }
      const fileSig = classifyUploadedFileSig(name, text);
      const fileTemplateId = getDefaultTemplateForSig(fileSig)?.id;
      const existingDoc = findCardByRef(world, name);
      const nuid = existingDoc?.nuid ?? ingestRes.sourceBoxNuid ?? allocateNextNuid(world, 'ODIN', fileSig, name, 'SYD');

      const fields = {
        source_file: name,
        source_doc: name,
        char_count: text.length,
        edge_count: activeEdges.length,
        tbd_count: activeTbd.length,
        domain_pack: ingestRes.domainPack,
        ...scaffold.facts,
      };
      if (activeTbd.length > 0) {
        fields.unresolved_tbd = activeTbd.join(', ');
      }

      if (existingDoc || ingestRes.sourceBoxNuid) {
        rt.state.engine.commands.card.update({
          worldId: 'default',
          actor: observer,
          nuid,
          patch: { ...(fileTemplateId ? { templateId: fileTemplateId } : {}), fields },
          replaceFields: false,
          batchId,
          mode: 'discovery',
        });
      } else {
        rt.state.engine.commands.card.create({
          worldId: 'default',
          actor: observer,
          card: {
            nuid,
            title: name,
            sig: fileSig,
            type: fileSig,
            ...(fileTemplateId ? { templateId: fileTemplateId } : {}),
            content: text.slice(0, 12000),
            tags: ['loaded_file', fileSig.toLowerCase(), ...(activeTbd.length > 0 ? ['has_tbd'] : [])],
            fields,
          },
          batchId,
          mode: 'discovery',
        });
        createdNuids.push(nuid);
      }
      for (const cid of ingestRes.createdNuids ?? []) {
        if (!createdNuids.includes(cid)) createdNuids.push(cid);
      }

      // Materialize explicit & Pass-2 directional edges
      let materializedEdges = ingestRes.linkedSvoCount ?? 0;
      const effectiveFilePack = ingestRes.domainPack ?? resolveActiveDomainPack(body.domainPack, name, text);
      for (const edge of activeEdges) {
        const existingSrc = findCardByRef(world, edge.source);
        const srcSig = existingSrc?.sig ?? classifyTextSigOrFallback(edge.source, String(edge.relation ?? ''), 'CPT', effectiveFilePack);
        const srcNuid = existingSrc?.nuid ?? allocateNextNuid(world, 'ODIN', srcSig, edge.source, 'SYD');
        if (!existingSrc) {
          rt.state.engine.commands.card.create({
            worldId: 'default',
            actor: observer,
            card: {
              nuid: srcNuid,
              title: edge.source,
              sig: srcSig,
              type: srcSig,
              ...(getDefaultTemplateForSig(srcSig)?.id ? { templateId: getDefaultTemplateForSig(srcSig).id } : {}),
              tags: ['extracted', srcSig.toLowerCase()],
              fields: { from_file: name, source_doc: name },
            },
            batchId,
            mode: 'discovery',
          });
          createdNuids.push(srcNuid);
        }
        const existingTgt = findCardByRef(world, edge.target);
        const tgtSig = existingTgt?.sig ?? classifyTextSigOrFallback(edge.target, String(edge.relation ?? ''), 'CPT', effectiveFilePack);
        const tgtNuid = existingTgt?.nuid ?? allocateNextNuid(world, 'ODIN', tgtSig, edge.target, 'SYD');
        if (!existingTgt) {
          rt.state.engine.commands.card.create({
            worldId: 'default',
            actor: observer,
            card: {
              nuid: tgtNuid,
              title: edge.target,
              sig: tgtSig,
              type: tgtSig,
              ...(getDefaultTemplateForSig(tgtSig)?.id ? { templateId: getDefaultTemplateForSig(tgtSig).id } : {}),
              tags: ['extracted', tgtSig.toLowerCase()],
              fields: { from_file: name, source_doc: name },
            },
            batchId,
            mode: 'discovery',
          });
          createdNuids.push(tgtNuid);
        }

        const rel = String(edge.relation ?? 'related_to').trim() || 'related_to';
        const dir = normalizeEdgeDirection(edge.direction);
        const axis = normalizeContainmentAxis(edge.axis ?? classifyEdgeVerbToAxis(rel));
        if (srcNuid !== tgtNuid && !hasDuplicateLink(world, srcNuid, tgtNuid, rel, dir, axis)) {
          rt.state.engine.commands.link.create({
            worldId: 'default',
            actor: observer,
            link: {
              id: makeUniqueLinkId('lnk-file'),
              sourceNuid: srcNuid,
              targetNuid: tgtNuid,
              relationshipType: rel,
              direction: dir,
              axis,
              isBidirectional: dir === 'bidirectional',
            },
            batchId,
            mode: 'discovery',
          });
          materializedEdges += 1;
        }
      }
      const entitiesCreated = (ingestRes.createdNuids ?? []).length;

      // Materialize any @CONCEPT / @SCOPE / @TASK blocks embedded in the file
      let loreConceptsCount = 0;
      if (/@(?:CONCEPT|TASK|METHOD|ACT|SCOPE|FSM|BAYES|CONSTRAINT|RSP)/i.test(text)) {
        const core = getSessionCore();
        const exec = core.executeLoreScriptProgram(text, { commitConcepts: false });
        const mat = applyLoreScriptFromEntry(core, exec, { actor: observer, batchId, source: text, speculative: true });
        if (mat.skipped) rt.state.coreNeedsFullSync = true;
        loreConceptsCount = mat.conceptsCommitted.length;
        materializedEdges += mat.persistedEdges;
        createdNuids.push(...mat.createdCardNuids);
      }

      loadedFiles.push({
        name,
        ok: true,
        nuid,
        sig: fileSig,
        chars: text.length,
        edgesExtracted: activeEdges.length,
        edgesPersisted: materializedEdges,
        factsExtracted: Object.keys(scaffold.facts).length,
        tbdKeys: activeTbd,
        entitiesDetected: (ingestRes.createdNuids?.length ?? 0) + (ingestRes.updatedNuids?.length ?? 0),
        entitiesCreated,
        conceptsCommitted: loreConceptsCount,
        coverage: ingestRes.ingestion?.coverage ?? 1,
      });
      harvestWhispersFromText(text, { targetNuid: nuid, maxNew: 12, observer });
      emitLoadedGraphDelta();
      if (loadedFiles.length % FILE_SAVE_CHUNK_SIZE === 0) {
        syncWorldAndPersist({ saveLexicon: loadedFiles.some((lf) => lf.conceptsCommitted > 0) });
      }
    }
    harvestTbdFieldWhispers(observer, role, 10);

    syncWorldAndPersist({ saveLexicon: loadedFiles.some((lf) => lf.conceptsCommitted > 0) });
    recordTrace('File Loader', 'ingested', `Loaded ${loadedFiles.filter((l) => l.ok).length} file(s), created/updated ${createdNuids.length} node(s) in batch ${batchId}.`);
    finishActiveJob(loadJob, loadStopped ? 'stopped' : 'completed', {
      stopped: loadStopped,
      cardsSoFar: createdNuids.length,
      message: loadStopped
        ? `File load stopped after ${loadedFiles.length} file(s). Finished files were kept.`
        : `Loaded ${loadedFiles.filter((l) => l.ok).length} file(s).`,
    });
    if (wantLightweightFiles) {
      sendJson(res, 200, {
        ok: true,
        batchId,
        loadedFiles,
        createdNuids,
        stopped: loadStopped,
        lightweight: true,
        compactState: buildCompactIngestState(observer, role),
      });
    } else {
      sendJson(res, 200, {
        ok: true,
        batchId,
        loadedFiles,
        createdNuids,
        stopped: loadStopped,
        state: buildStatePayload(observer, role),
      });
    }
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/vault/status') {
    const world = rt.state.engine.store.getWorld('default');
    const activePaths = getActiveWorkspacePaths();
    sendJson(res, 200, {
      activeWorkspace: rt.activeWorkspaceManifest,
      exists: fs.existsSync(activePaths.vaultPath),
      hydratedFromVault: rt.personalVaultLoaded,
      path: path.relative(path.resolve(OBSERVATORY_DIR, '../..'), activePaths.vaultPath).replace(/\\/g, '/'),
      cards: Array.from(world.cards.values()).filter((c) => !c.deleted).length,
      links: world.links.length,
      yggdrasilSynsets: getDefaultYggdrasilLexicon().size,
      refineryCount: countRefineryRecords(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/vault/save') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/vault/save')) return true;
    const wsPaths = getActiveWorkspacePaths();
    rt.activeWorkspaceManifest.updatedAt = new Date().toISOString();
    if (!wsPaths.isDefault) {
      saveWorkspaceManifest(wsPaths.manifestPath, rt.activeWorkspaceManifest);
    }
    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
    const world = rt.state.engine.store.getWorld('default');
    recordTrace('Personal Vault', 'saved', `Persisted workspace "${rt.activeWorkspaceManifest.name}" (${world.cards.size} cards, ${world.links.length} links) & Yggdrasil lexicon.`);
    sendJson(res, 200, {
      ok: true,
      savedAt: rt.activeWorkspaceManifest.updatedAt,
      workspace: rt.activeWorkspaceManifest,
      cards: Array.from(world.cards.values()).filter((c) => !c.deleted).length,
      links: world.links.length,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/workspaces') {
    sendJson(res, 200, {
      activeWorkspaceId: rt.activeWorkspaceId,
      activeManifest: rt.activeWorkspaceManifest,
      workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
      templates: FRACTAL_WORKSPACE_TEMPLATES,
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/workspaces/new') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/workspaces/new')) return true;
    const rawName = String(body.name ?? '').trim();
    const templateId = String(body.templateId ?? 'blank').trim() || 'blank';
    const tpl = FRACTAL_WORKSPACE_TEMPLATES.find((t) => t.id === templateId) ?? FRACTAL_WORKSPACE_TEMPLATES[0];
    const rawLexMode = String(body.lexiconMode ?? 'seeded-9pos').trim();
    const lexiconMode = ['seeded-9pos', 'minimal-glue', 'blank', 'clone-current'].includes(rawLexMode)
      ? rawLexMode
      : 'seeded-9pos';

    let baseSlug = sanitizeWorkspaceSlug(rawName || tpl.id || 'subject');
    if (baseSlug === 'default') baseSlug = 'subject-default';
    let slug = baseSlug;
    let suffix = 2;
    while (fs.existsSync(resolveWorkspacePaths(DATA_ROOT_DIR, slug).dir)) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    const currentSnapshot = lexiconMode === 'clone-current' ? getDefaultYggdrasilLexicon().exportSnapshot() : null;
    stopWhisperAutoRunner('Created workspace');
    const workspaceName = rawName || tpl.name || slug;
    const subject = String(body.subject ?? '').trim() || tpl.defaultSubject || tpl.name || 'Knowledge Canon';
    rt.state = buildSessionFromWorkspaceTemplate(tpl.id, workspaceName, subject);
    resetLexiconForMode(lexiconMode, currentSnapshot);

    const wsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, slug);
    const nowIso = new Date().toISOString();
    rt.activeWorkspaceId = slug;
    rt.activeWorkspaceManifest = {
      version: 1,
      id: slug,
      name: workspaceName,
      subject,
      templateId: tpl.id,
      lexiconMode,
      ...(typeof body.notes === 'string' && body.notes.trim() ? { notes: body.notes.trim() } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveWorkspaceManifest(wsPaths.manifestPath, rt.activeWorkspaceManifest);
    chatSession.clearMemoryOnly();
    rt.personalVaultLoaded = true;
    rt.state.coreNeedsFullSync = true;
    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
    const world = rt.state.engine.store.getWorld('default');
    recordTrace(
      'Workspace',
      'created',
      `Created fractal workspace "${workspaceName}" (${slug}, template=${tpl.id}, lexicon=${lexiconMode}, cards=${world.cards.size}).`,
    );
    sendJson(res, 200, {
      ok: true,
      workspace: rt.activeWorkspaceManifest,
      workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
      templates: FRACTAL_WORKSPACE_TEMPLATES,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/workspaces/load') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/workspaces/load')) return true;
    const requestedId = String(body.workspaceId ?? '').trim();
    if (!requestedId) {
      sendJson(res, 400, { error: 'workspaceId is required.' });
      return true;
    }
    const wsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, requestedId);
    if (!wsPaths.isDefault && !fs.existsSync(wsPaths.manifestPath)) {
      sendJson(res, 404, { error: `Workspace "${requestedId}" not found.` });
      return true;
    }
    loadWorkspaceIntoSession(wsPaths.id);
    sendJson(res, 200, {
      ok: true,
      workspace: rt.activeWorkspaceManifest,
      workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
      templates: FRACTAL_WORKSPACE_TEMPLATES,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/workspaces/save') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/workspaces/save')) return true;
    const saveAsName = String(body.saveAsName ?? '').trim();
    const nowIso = new Date().toISOString();

    if (saveAsName) {
      const prevPaths = getActiveWorkspacePaths();
      let baseSlug = sanitizeWorkspaceSlug(saveAsName);
      if (baseSlug === 'default') baseSlug = 'workspace-default';
      let slug = baseSlug;
      let suffix = 2;
      while (fs.existsSync(resolveWorkspacePaths(DATA_ROOT_DIR, slug).dir)) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }
      const nextPaths = resolveWorkspacePaths(DATA_ROOT_DIR, slug);
      if (prevPaths.refineryPath !== nextPaths.refineryPath && fs.existsSync(prevPaths.refineryPath)) {
        fs.mkdirSync(path.dirname(nextPaths.refineryPath), { recursive: true });
        fs.copyFileSync(prevPaths.refineryPath, nextPaths.refineryPath);
      }
      rt.activeWorkspaceId = slug;
      rt.activeWorkspaceManifest = {
        ...rt.activeWorkspaceManifest,
        version: 1,
        id: slug,
        name: saveAsName,
        subject:
          typeof body.subject === 'string' && body.subject.trim()
            ? body.subject.trim()
            : rt.activeWorkspaceManifest.subject || saveAsName,
        ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
        createdAt: rt.activeWorkspaceManifest.createdAt || nowIso,
        updatedAt: nowIso,
      };
      saveWorkspaceManifest(nextPaths.manifestPath, rt.activeWorkspaceManifest);
      rt.personalVaultLoaded = true;
      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
      recordTrace('Workspace', 'saved_as', `Saved workspace copy "${rt.activeWorkspaceManifest.name}" (${slug}).`);
    } else {
      const wsPaths = getActiveWorkspacePaths();
      rt.activeWorkspaceManifest = {
        ...rt.activeWorkspaceManifest,
        ...(typeof body.subject === 'string' && body.subject.trim() ? { subject: body.subject.trim() } : {}),
        ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
        updatedAt: nowIso,
      };
      if (!wsPaths.isDefault) {
        saveWorkspaceManifest(wsPaths.manifestPath, rt.activeWorkspaceManifest);
      }
      syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
      recordTrace('Workspace', 'saved', `Saved workspace "${rt.activeWorkspaceManifest.name}" (${rt.activeWorkspaceId}).`);
    }

    sendJson(res, 200, {
      ok: true,
      workspace: rt.activeWorkspaceManifest,
      workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
      templates: FRACTAL_WORKSPACE_TEMPLATES,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/workspaces/delete') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/workspaces/delete')) return true;
    const targetId = String(body.workspaceId ?? '').trim().toLowerCase();
    const targetWsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, targetId);
    if (!targetId || targetId === 'default' || targetWsPaths.isDefault) {
      sendJson(res, 400, { error: 'The default canon workspace cannot be deleted.' });
      return true;
    }
    const deletedSlug = targetWsPaths.id;
    const deleted = deleteFractalWorkspace(DATA_ROOT_DIR, deletedSlug);
    if (!deleted) {
      sendJson(res, 404, { error: `Workspace "${deletedSlug}" not found.` });
      return true;
    }
    if (rt.activeWorkspaceId === deletedSlug) {
      loadWorkspaceIntoSession('default');
    }
    recordTrace('Workspace', 'deleted', `Deleted fractal workspace "${deletedSlug}".`);
    sendJson(res, 200, {
      ok: true,
      deleted: deletedSlug,
      workspace: rt.activeWorkspaceManifest,
      workspaces: listFractalWorkspaces(DATA_ROOT_DIR),
      templates: FRACTAL_WORKSPACE_TEMPLATES,
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/cartridges') {
    const mountIndex = rt.state.mountedCartridges ?? createMountedCartridgeIndex();
    rt.state.mountedCartridges = mountIndex;
    sendJson(res, 200, {
      ok: true,
      cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
      mounted: mountIndex.list(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cartridges/save') {
    const body = await readJsonBody(req, YGGDRASIL_MAX_BODY_BYTES);
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/cartridges/save')) return true;
    const name = String(body.name ?? '').trim();
    const license = String(body.license ?? '').trim();
    if (!name) {
      sendJson(res, 400, { error: 'Knowledge cartridge name is required.' });
      return true;
    }
    if (!license) {
      sendJson(res, 400, {
        error: 'Knowledge cartridge requires a non-empty license (e.g. "CC-BY-4.0", "Apache-2.0", "MIT").',
      });
      return true;
    }
    const world = rt.state.engine.store.getWorld('default');
    const mountIndex = rt.state.mountedCartridges ?? createMountedCartridgeIndex();
    rt.state.mountedCartridges = mountIndex;
    const saved = saveKnowledgeCartridge(DATA_ROOT_DIR, {
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
      name,
      subject: typeof body.subject === 'string' ? body.subject : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      versionTag: typeof body.versionTag === 'string' ? body.versionTag : undefined,
      license,
      credits: typeof body.credits === 'string' ? body.credits : undefined,
      ...(Array.isArray(body.cards)
        ? {
          cards: body.cards,
          links: Array.isArray(body.links) ? body.links : [],
          aliases: Array.isArray(body.aliases) ? body.aliases : [],
        }
        : { world }),
      ...(Array.isArray(body.cardNuids) ? { cardNuids: body.cardNuids } : {}),
      ...(Array.isArray(body.sources) ? { sources: body.sources } : {}),
      ...(Array.isArray(body.marks) ? { marks: body.marks } : {}),
    });
    recordTrace(
      'Cartridge',
      'saved',
      `Saved knowledge cartridge "${saved.manifest.name}" (${saved.manifest.id}, license=${saved.manifest.license}, cards=${saved.manifest.stats.cardCount}).`,
    );
    sendJson(res, 200, {
      ok: true,
      manifest: saved.manifest,
      cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
      mounted: mountIndex.list(),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cartridges/mount') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/cartridges/mount')) return true;
    const cartridgeId = String(body.cartridgeId ?? body.id ?? '').trim();
    if (!cartridgeId) {
      sendJson(res, 400, { error: 'cartridgeId is required.' });
      return true;
    }
    const world = rt.state.engine.store.getWorld('default');
    const mountIndex = rt.state.mountedCartridges ?? createMountedCartridgeIndex();
    rt.state.mountedCartridges = mountIndex;
    const slug = sanitizeCartridgeSlug(cartridgeId);
    if (mountIndex.has(slug)) {
      sendJson(res, 409, { error: `Knowledge cartridge "${slug}" is already mounted.` });
      return true;
    }
    let mountResult;
    try {
      mountResult = mountKnowledgeCartridgeIntoWorld({
        world,
        dataRootDir: DATA_ROOT_DIR,
        cartridgeId: slug,
        mountIndex,
        actor: observer,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.includes('not found') ? 404 : 400;
      sendJson(res, status, { error: msg });
      return true;
    }
    bumpSessionEpoch();
    nodeRoleCache.clear();
    rt.state.unifiedCore = null;
    rt.state.coreNeedsFullSync = true;
    rt.state.sleepChangeCursor = -1;
    rt.state.sleepDStarCache = createSleepDStarRouteCache();
    rt.state.focalNuid = getFocalNuid(world);
    const semanticIndexedCards = reindexWorldSemantics(true);
    recordTrace(
      'Cartridge',
      'mounted',
      `Mounted "${mountResult.manifest.name}" (${mountResult.cartridgeId}, +${mountResult.mountedCards} cards, overlaps=${mountResult.overlapCount}, license=${mountResult.manifest.license}).`,
    );
    sendJson(res, 200, {
      ok: true,
      mount: mountResult,
      mounted: mountIndex.list(),
      cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
      semanticIndexedCards,
      worldCardCount: world.cards.size,
      heapUsedMB: Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2)),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cartridges/unmount') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/cartridges/unmount')) return true;
    const cartridgeId = String(body.cartridgeId ?? body.id ?? '').trim();
    if (!cartridgeId) {
      sendJson(res, 400, { error: 'cartridgeId is required.' });
      return true;
    }
    const world = rt.state.engine.store.getWorld('default');
    const mountIndex = rt.state.mountedCartridges ?? createMountedCartridgeIndex();
    rt.state.mountedCartridges = mountIndex;
    let semanticIndexedCards = semanticIndex.size;
    const unmountResult = unmountKnowledgeCartridgeFromWorld({
      world,
      cartridgeId,
      mountIndex,
      onCleanup: () => {
        bumpSessionEpoch();
        nodeRoleCache.clear();
        rt.state.unifiedCore = null;
        rt.state.factArena = null;
        rt.state.factJournal = null;
        rt.state.beliefLedger = null;
        rt.state.coreNeedsFullSync = true;
        rt.state.sleepChangeCursor = -1;
        rt.state.sleepDStarCache = createSleepDStarRouteCache();
        rt.state.focalNuid = getFocalNuid(world);
        semanticIndexedCards = reindexWorldSemantics(true);
      },
    });
    if (!unmountResult.unmounted) {
      sendJson(res, 404, { error: `Knowledge cartridge "${unmountResult.cartridgeId}" is not mounted.` });
      return true;
    }
    recordTrace(
      'Cartridge',
      'unmounted',
      `Unmounted "${unmountResult.cartridgeId}" (-${unmountResult.removedCards} cards, -${unmountResult.removedLinks} links).`,
    );
    sendJson(res, 200, {
      ok: true,
      unmount: unmountResult,
      mounted: mountIndex.list(),
      cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
      semanticIndexedCards,
      worldCardCount: world.cards.size,
      heapUsedMB: Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2)),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/cartridges/delete') {
    const body = await readJsonBody(req);
    const observer = body.observer ?? 'creator:odin';
    const role = body.role ?? 'creator';
    if (rejectNonCreatorRole(res, body?.role ?? url.searchParams.get('role'), '/api/cartridges/delete')) return true;
    const cartridgeId = String(body.cartridgeId ?? body.id ?? '').trim();
    if (!cartridgeId) {
      sendJson(res, 400, { error: 'cartridgeId is required.' });
      return true;
    }
    const world = rt.state.engine.store.getWorld('default');
    const mountIndex = rt.state.mountedCartridges ?? createMountedCartridgeIndex();
    rt.state.mountedCartridges = mountIndex;
    const slug = sanitizeCartridgeSlug(cartridgeId);
    if (mountIndex.has(slug)) {
      unmountKnowledgeCartridgeFromWorld({
        world,
        cartridgeId: slug,
        mountIndex,
        onCleanup: () => {
          bumpSessionEpoch();
          nodeRoleCache.clear();
          rt.state.unifiedCore = null;
          rt.state.factArena = null;
          rt.state.factJournal = null;
          rt.state.beliefLedger = null;
          rt.state.coreNeedsFullSync = true;
          rt.state.sleepChangeCursor = -1;
          rt.state.sleepDStarCache = createSleepDStarRouteCache();
          rt.state.focalNuid = getFocalNuid(world);
          reindexWorldSemantics(true);
        },
      });
    }
    const deleted = deleteKnowledgeCartridge(DATA_ROOT_DIR, slug);
    if (!deleted) {
      sendJson(res, 404, { error: `Knowledge cartridge "${slug}" not found.` });
      return true;
    }
    recordTrace('Cartridge', 'deleted', `Deleted knowledge cartridge "${slug}".`);
    sendJson(res, 200, {
      ok: true,
      deleted: slug,
      cartridges: listKnowledgeCartridges(DATA_ROOT_DIR),
      mounted: mountIndex.list(),
      state: buildStatePayload(observer, role),
    });
    return true;
  }

if (req.method === 'POST' && url.pathname === '/api/linguistics/lab') {
    const body = await readJsonBody(req);
    const text = String(body.text ?? '').trim();
    if (!text) {
      sendJson(res, 400, { error: 'text is required.' });
      return true;
    }
    const analysis = analyzeProseWithSaga(text);
    const tokens = segmentProseSentences(text).flatMap((sent) => tagSentencePOS(sent));
    const affinityScores = getDefaultYggdrasilLexicon().scoreTextSigAffinities(text, { includeNeighbors: true });
    const resolvedFocus =
      String(body.focusTerm ?? '').trim() ||
      analysis.taxonomicAssertions?.[0]?.subject ||
      analysis.entities?.[0]?.name ||
      '';
    const classification = classifyEntitySig({ title: resolvedFocus, body: text });
    const resolvedTargetSig =
      String(body.targetSig ?? '').trim() || affinityScores?.[0]?.sig || classification.sig;
    const scoredSentence = synthesizeScoredSentence({
      focusTerm: resolvedFocus || undefined,
      targetSig: resolvedTargetSig,
      promptText: text,
      seed: Number.isFinite(Number(body.seed)) ? Number(body.seed) : 42,
      includeInterjection: Boolean(body.includeInterjection),
      includeContrast: Boolean(body.includeContrast),
    });

    sendJson(res, 200, {
      ok: true,
      tokens,
      posDistribution: analysis.posDistribution,
      lexicalCoverage: analysis.lexicalCoverage,
      prepositionalPhrases: analysis.prepositionalPhrases,
      clauseRelations: analysis.clauseRelations,
      adverbialModifiers: analysis.adverbialModifiers,
      interjections: analysis.interjections,
      taxonomicAssertions: analysis.taxonomicAssertions,
      svoTriples: analysis.svoTriples,
      classification,
      affinityScores,
      scoredSentence,
    });
    return true;
  }

if (req.method === 'GET' && url.pathname === '/api/ingest/progress') {
    if (rejectNonCreatorRole(res, url.searchParams.get('role'), '/api/ingest/progress')) return true;
    sendJson(res, 200, {
      ok: true,
      progress: rt.state.ingestProgress,
    });
    return true;
  }

  return false;
}
