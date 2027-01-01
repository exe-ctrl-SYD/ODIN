// @target: /apps/observatory/server/vaultSession.mjs | @lang: javascript
// @intent: Vault session lifecycle, BeliefLedger, core sync, heartbeat scheduler, blob persistence, and shared card/whisper helpers.
import fs from 'node:fs';
import path from 'node:path';
import {
  OdrerirBlobStore,
  CartridgeConsole,
  HelheimPager,
  FRACTAL_WORKSPACE_TEMPLATES,
  NARRATOR_READINGS_SIDECAR_FILENAME,
  SealShardedRomReader,
  VaultDeltaOverlay,
  appendCortexAuditEventsJsonl,
  appendVaultWalDelta,
  createMountedCartridgeIndex,
  loadNarratorReadingSidecar,
  loadOrganControlState,
  loadSituationalCortexSnapshot,
  loadWorkspaceManifest,
  loadWorldVaultFromDisk,
  loadYggdrasilLexiconFromDisk,
  resolveWorkspacePaths,
  saveNarratorReadingSidecar,
  saveOrganControlState,
  saveSituationalCortexSnapshot,
  saveWorkspaceManifest,
  saveWorldVaultToDisk,
  saveYggdrasilLexiconToDisk,
} from '../../../packages/core-store-json/dist/index.js';
import {
  ALCHEMICAL_MARKS,
  ALL_RECOGNIZED_SIGILS,
  BdiAgentRuntime,
  CalibrationTally,
  ConceptHabitOverlay,
  EchoStateReservoir,
  ExtrapolationPredictionLedger,
  FactArena,
  NarratorReadingStore,
  FactStatus,
  InMemoryJournalStore,
  NexusRegistry,
  SOURCE_TRUST_TIER_META,
  SituationalCortex,
  SquadTacticsBoard,
  YmirOrgan,
  attachFactRevisionJournal,
  canonicalIndependentSourceId,
  classifyEntitySig,
  commitWeightedBeliefs,
  createActionRegistry,
  createBeliefLedger,
  createBlankYggdrasilLexicon,
  createDualControlState,
  createEngine,
  createInMemoryStore,
  createPantheonOrganFireCounts,
  createSleepDStarRouteCache,
  createUnifiedCognitiveCore,
  defaultPermsForBoundaryState,
  foldEntityName,
  formatConceptId,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  getTemplateById,
  inferSourceTrustTier,
  isColdStorageCard,
  isLexicalConceptCard,
  isProvisionalCoinedCard,
  isShadowField,
  isShadowTemplate,
  isSystemProtectedCard,
  normalizeSourceTrustTier,
  registerLearningActions,
  registerValkyrieStrategyActions,
  resetDefaultYggdrasilLexicon,
  resolveSigil,
  resolveTemplateField,
  stripShadowBoxText,
} from '../../../packages/core/dist/index.js';
import { learnCompoundConceptLoop } from '../../../packages/linguistics/dist/index.js';
import {
  attachCartridgeConsoleToEngine,
  detachCartridgeConsoleFromEngine,
  exportValkyrieScopeLessonsSnapshot,
  hydrateValkyrieScopeLessons,
} from '../../../packages/swarm/dist/index.js';
import { acquireWorkspaceLockfile } from '../../../packages/mcp/dist/index.js';
import { listTaskCards } from '../taskRunner.mjs';
import { runValkyrieConceptPass } from '../valkyrieConcepts.mjs';
import {
  LEGACY_ROOT_ANCHOR_NUID,
  ROOT_ANCHOR_NUID,
} from './httpUtils.mjs';
import {
  DATA_ROOT_DIR,
  HEARTBEAT_IDLE_INTERVAL_MS,
  appendRefineryRecord,
  appendSleepTelemetryEvent,
  bodyBlobStoresByPath,
  bumpSessionEpoch,
  chatSession,
  countRefineryRecords,
  getActiveChatHistoryPath,
  getActiveWorkspacePaths,
  jobs,
  nodeRoleCache,
  recordTrace,
  rt,
  semanticIndex,
  sleepCycleRunner,
  stopRegisteredTaskWorker,
  stopWhisperAutoRunner,
  whisperRunner,
} from './runtimeState.mjs';
export const VALID_AXES = new Set(['spatial', 'taxonomic', 'compositional', 'scope', 'causal', 'associative']);

export const VALID_BOUNDARY_STATES = new Set(['open', 'sealed', 'isolated', 'breached', 'abstract']);

export const VALID_CLEARANCES = new Set(['public', 'known-to-related', 'hidden', 'author-only']);

export const CHAT_STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out',
  'what', 'when', 'where', 'which', 'who', 'why', 'how', 'that', 'this', 'with', 'from', 'have', 'has', 'been',
  'will', 'would', 'could', 'should', 'about', 'into', 'over', 'after', 'than', 'then', 'them', 'they', 'their',
  'there', 'these', 'those', 'odin', 'please', 'tell', 'show', 'explain', 'learn', 'define', 'teach', 'find', 'does',
  'dont', 'cant', 'wont', 'isnt', 'arent', 'wasnt', 'werent', 'didnt', 'doesnt', 'havent', 'hasnt', 'hadnt',
  'shouldnt', 'wouldnt', 'couldnt', 'thats', 'whats', 'heres', 'theres', 'youre', 'theyre', 'were', 'ive',
  'youve', 'weve', 'theyve', 'hes', 'shes', 'its', 'lets', 'just', 'also', 'very', 'much', 'more', 'some',
  'really', 'well', 'like', 'know', 'want', 'need', 'make', 'give', 'take', 'going', 'being', 'doing', 'said', 'says',
]);

export function normalizeContainmentAxis(raw) {
  const low = String(raw ?? 'associative').trim().toLowerCase();
  if (VALID_AXES.has(low)) return low;
  if (low === 'composition') return 'compositional';
  if (low === 'temporal') return 'causal';
  if (low === 'epistemic' || low === 'semantic') return 'associative';
  return 'associative';
}

export function normalizeEdgeDirection(raw) {
  const low = String(raw ?? 'forward').trim().toLowerCase();
  if (low === 'reverse' || low === 'bidirectional') return low;
  return 'forward';
}

export function normalizeBoundaryInput(rawBoundary, existingBoundary, fallbackTitle = 'Node') {
  if (!rawBoundary || typeof rawBoundary !== 'object') {
    return existingBoundary ? { ...existingBoundary } : undefined;
  }
  const stRaw = String(rawBoundary.state ?? existingBoundary?.state ?? 'open').trim().toLowerCase();
  const boundaryState = VALID_BOUNDARY_STATES.has(stRaw) ? stRaw : 'open';
  const basePerms = defaultPermsForBoundaryState(boundaryState);
  const clrRaw = String(rawBoundary.clearance ?? existingBoundary?.clearance ?? 'public').trim().toLowerCase();
  const clearance = VALID_CLEARANCES.has(clrRaw) ? clrRaw : 'public';
  const clampPerm = (v, dflt) => {
    const num = Number(v);
    return Number.isFinite(num) ? Math.max(0, Math.min(1000, Math.trunc(num))) : dflt;
  };
  const digestRaw = rawBoundary.summaryDigest ?? existingBoundary?.summaryDigest ?? fallbackTitle;
  return {
    state: boundaryState,
    epistemicPermMilli: clampPerm(rawBoundary.epistemicPermMilli, existingBoundary?.epistemicPermMilli ?? basePerms.epistemicPermMilli),
    causalPermMilli: clampPerm(rawBoundary.causalPermMilli, existingBoundary?.causalPermMilli ?? basePerms.causalPermMilli),
    kineticPermMilli: clampPerm(rawBoundary.kineticPermMilli, existingBoundary?.kineticPermMilli ?? basePerms.kineticPermMilli),
    physicalPermMilli: clampPerm(rawBoundary.physicalPermMilli, existingBoundary?.physicalPermMilli ?? basePerms.physicalPermMilli),
    clearance,
    ...(typeof rawBoundary.shadowGated === 'boolean'
      ? { shadowGated: rawBoundary.shadowGated }
      : existingBoundary?.shadowGated !== undefined
        ? { shadowGated: existingBoundary.shadowGated }
        : {}),
    summaryDigest: String(digestRaw ?? '').slice(0, 240),
  };
}

export function sanitizeFieldMetaMap(rawMeta) {
  if (!rawMeta || typeof rawMeta !== 'object') return undefined;
  const out = {};
  for (const [k, v] of Object.entries(rawMeta)) {
    const cleanKey = String(k ?? '').trim();
    if (!cleanKey || !v || typeof v !== 'object') continue;
    const visRaw = String(v.visibility ?? 'public').trim().toLowerCase();
    const visibility = VALID_CLEARANCES.has(visRaw) ? visRaw : 'public';
    const entry = { visibility };
    if (v.self === 'aware' || v.self === 'unaware') entry.self = v.self;
    if (typeof v.shadow === 'boolean') entry.shadow = v.shadow;
    out[cleanKey] = entry;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function parseListInput(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x ?? '').trim()).filter(Boolean);
  }
  return String(raw ?? '')
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function renderSynsetLoreScript(lexicon, synset) {
  const fromLib = lexicon.toLoreScript(synset.id);
  if (fromLib) return fromLib;
  const parent = synset.hypernymId ? lexicon.getSynset(synset.hypernymId) : undefined;
  const parentLemma = parent?.lemma ?? 'entity';
  const meronymLemmas = (synset.meronymPartIds ?? [])
    .map((pid) => lexicon.getSynset(pid)?.lemma ?? pid.split('.')[0])
    .filter(Boolean);
  return [
    `@CONCEPT:${synset.lemma} {`,
    `  concept_id: ${formatConceptId(synset.lemma, 1)}`,
    `  pos: ${synset.pos.toLowerCase()}`,
    `  sig: ${synset.sig || 'CPT'}`,
    `  hypernym: ${parentLemma}`,
    `  gloss: ${JSON.stringify(synset.gloss)}`,
    ...(meronymLemmas.length > 0 ? [`  meronyms: [${meronymLemmas.join(', ')}]`] : []),
    ...(synset.synonyms?.length ? [`  synonyms: [${synset.synonyms.join(', ')}]`] : []),
    '}',
    `[[${synset.lemma}]] >>taxonomic:is_a>> [[${parentLemma}]]`,
    ...meronymLemmas.map((part) => `[[${synset.lemma}]] >>compositional:has_part>> [[${part}]]`),
  ].join('\n');
}

export function materializeConceptCardIntoVault(synset, { actor = 'creator:odin', lexicon = getDefaultYggdrasilLexicon(), batchId = undefined } = {}) {
  if (!synset || !rt.state?.engine) return null;
  const world = rt.state.engine.store.getWorld('default');
  const conceptId = formatConceptId(synset.lemma, 1);
  const displayTitle = synset.lemma.includes('_') ? synset.lemma.replace(/_/g, ' ') : synset.lemma;
  const components = synset.lemma.includes('_') ? synset.lemma.split('_').filter(Boolean) : [];
  const sig = resolveSigil(synset.sig || 'CPT');
  const templateId = 'yggdrasil-lexical-node';
  const meronymLabels = (synset.meronymPartIds ?? [])
    .map((pid) => lexicon.getSynset(pid)?.lemma ?? String(pid).replace(/\.[nvra]\..*$/, ''))
    .filter(Boolean);
  const cardFields = {
    cpt_concept_id: conceptId,
    cpt_synset_id: synset.id,
    cpt_pos: synset.pos,
    cpt_hypernym: synset.hypernymId ?? 'none',
    ...(components.length > 1 ? { cpt_components: components.join(', ') } : {}),
    ...(meronymLabels.length > 0 ? { cpt_meronyms: meronymLabels.join(', ') } : {}),
    ...(synset.synonyms?.length > 0 ? { cpt_synonyms: synset.synonyms.join(', ') } : {}),
    ...(String(actor).startsWith('loopback:')
      ? { status: 'provisional', source: 'model', source_tier: 'model', confidence_milli: '350' }
      : {}),
  };
  const derivedTagging = lexicon.deriveSemanticTagsForSynset({
    lemma: synset.lemma,
    pos: synset.pos,
    gloss: synset.gloss ?? '',
    sig,
    hypernymId: synset.hypernymId ?? null,
    meronymParts: meronymLabels,
    synonyms: synset.synonyms ?? [],
    existingTags: synset.tags ?? [],
    existingContextCues: synset.contextCueTags ?? [],
  });
  const cardTags = Array.from(
    new Set([
      'concept',
      synset.pos.toLowerCase(),
      sig.toLowerCase(),
      ...(components.length > 1 ? ['compound-concept', 'contextacy'] : []),
      ...(synset.tags ?? []),
      ...derivedTagging.tags,
      ...derivedTagging.contextCueTags.slice(0, 4),
    ]),
  ).slice(0, 14);
  const boundary = {
    state: 'abstract',
    ...defaultPermsForBoundaryState('abstract'),
    clearance: 'public',
    summaryDigest: `${displayTitle} (${synset.pos})`,
  };
  if (world.cards.has(conceptId)) {
    rt.state.engine.commands.card.update({
      actor,
      ...(batchId ? { batchId } : {}),
      nuid: conceptId,
      patch: {
        title: displayTitle,
        sig,
        type: sig,
        ...(templateId ? { templateId } : {}),
        tags: cardTags,
        content: synset.gloss,
        fields: cardFields,
        boundary,
        deleted: false,
      },
      replaceFields: true,
      mode: 'discovery',
    });
  } else {
    rt.state.engine.commands.card.create({
      actor,
      ...(batchId ? { batchId } : {}),
      card: {
        nuid: conceptId,
        title: displayTitle,
        sig,
        type: sig,
        ...(templateId ? { templateId } : {}),
        tags: cardTags,
        content: synset.gloss,
        fields: cardFields,
        boundary,
      },
      mode: 'discovery',
    });
  }
  if (synset.hypernymId) {
    const parentSyn = lexicon.getSynset(synset.hypernymId);
    const parentCard = parentSyn
      ? findCardByRef(world, formatConceptId(parentSyn.lemma, 1)) ?? findCardByRef(world, parentSyn.lemma)
      : null;
    if (parentCard && parentCard.nuid !== conceptId && !hasDuplicateLink(world, conceptId, parentCard.nuid, 'is_a', 'forward', 'taxonomic')) {
      rt.state.engine.commands.link.create({
        actor,
        ...(batchId ? { batchId } : {}),
        link: {
          id: makeUniqueLinkId('lnk-tax'),
          sourceNuid: conceptId,
          targetNuid: parentCard.nuid,
          relationshipType: 'is_a',
          direction: 'forward',
          axis: 'taxonomic',
          isBidirectional: false,
        },
      });
    }
  }
  for (const comp of components) {
    const compCard = findCardByRef(world, formatConceptId(comp, 1)) ?? findCardByRef(world, comp);
    if (compCard && compCard.nuid !== conceptId && !hasDuplicateLink(world, conceptId, compCard.nuid, 'composed_of', 'forward', 'compositional')) {
      rt.state.engine.commands.link.create({
        actor,
        ...(batchId ? { batchId } : {}),
        link: {
          id: makeUniqueLinkId('lnk-comp'),
          sourceNuid: conceptId,
          targetNuid: compCard.nuid,
          relationshipType: 'composed_of',
          direction: 'forward',
          axis: 'compositional',
          isBidirectional: false,
        },
      });
    }
  }
  return conceptId;
}

export function buildConceptCtx(observer = 'creator:odin', role = 'creator') {
  return {
    state: rt.state,
    world: rt.state.engine.store.getWorld('default'),
    chatSession,
    lexicon: getDefaultYggdrasilLexicon(),
    observer,
    role,
    isSystemProtectedCard,
    isLexicalConceptCard,
    learnCompoundConceptLoop,
    materializeConceptCardIntoVault,
    appendRefineryRecord,
    syncWorldAndPersist,
    recordTrace,
  };
}

export function runConceptPassSafe({ force = false, observer, role } = {}) {
  try {
    return runValkyrieConceptPass(buildConceptCtx(observer, role), { force });
  } catch (err) {
    return { ran: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

export function getFocalNuid(world) {
  if (!world) return ROOT_ANCHOR_NUID;
  const root = world.cards.get(ROOT_ANCHOR_NUID);
  if (root && !root.deleted) return ROOT_ANCHOR_NUID;
  if (rt.state?.focalNuid) {
    const cur = world.cards.get(rt.state.focalNuid);
    if (cur && !cur.deleted) return cur.nuid;
  }
  for (const c of world.cards.values()) {
    if (!c.deleted) return c.nuid;
  }
  return ROOT_ANCHOR_NUID;
}

export const INTERNAL_SEMANTIC_FIELD_KEYS = new Set([
  'status',
  'confidence_milli',
  'source_doc',
  'source_docs',
  'source_start',
  'source_end',
  'source_span',
  'mention_count',
  'ingest_status',
  'ingest_batch',
  'created_by',
]);

export function computeSemanticWorldFingerprint(world) {
  let versionSum = 0;
  for (const card of world.cards.values()) {
    if (!card.deleted) versionSum += Number(card.version ?? 1);
  }
  return `${world.cards.size}:${world.links.length}:${world.nuidAliases.size}:${world.changes.length}:${world.tick}:${versionSum}:${world.settings?.shadowEnabled ? 1 : 0}`;
}

export function isShadowCardBlockedFromSemantics(card, shadowEnabled) {
  return Boolean(
    !shadowEnabled &&
      (String(card?.sig ?? '').toUpperCase() === 'SEX' ||
        isShadowTemplate(card?.templateId ?? '') ||
        Boolean(card?.boundary?.shadowGated)),
  );
}

export function buildSemanticCardFieldText(card, shadowEnabled = false) {
  return Object.entries(card.fields ?? {})
    .filter(([k, v]) => {
      if (INTERNAL_SEMANTIC_FIELD_KEYS.has(k) || v === undefined || v === null) return false;
      if (!shadowEnabled && isShadowField(k, card)) return false;
      const clean = shadowEnabled ? String(v) : stripShadowBoxText(String(v));
      return clean.trim() !== '';
    })
    .map(([k, v]) => {
      const clean = shadowEnabled ? String(v) : stripShadowBoxText(String(v));
      return `${k.replace(/_/g, ' ')} ${clean}`;
    })
    .join(' ');
}

export function upsertSingleCardSemantics(card, world) {
  const shadowEnabled = Boolean(world.settings?.shadowEnabled);
  if (!card || card.deleted || isColdStorageCard(card) || isShadowCardBlockedFromSemantics(card, shadowEnabled)) {
    if (card?.nuid) semanticIndex.remove(card.nuid);
  } else {
    const aliases = [];
    for (const al of world.nuidAliases.values()) {
      if (al?.targetNuid === card.nuid && al.surface && !aliases.includes(al.surface)) {
        aliases.push(al.surface);
      }
    }
    const relations = [];
    for (const link of world.links) {
      if (relations.length >= 12) break;
      const rel = String(link.relationshipType ?? 'related_to').replace(/_/g, ' ');
      if (link.sourceNuid === card.nuid) {
        const tgt = world.cards.get(link.targetNuid);
        if (tgt && !tgt.deleted && !isShadowCardBlockedFromSemantics(tgt, shadowEnabled)) {
          relations.push(`${rel} ${tgt.title}`);
        }
      } else if (link.targetNuid === card.nuid) {
        const src = world.cards.get(link.sourceNuid);
        if (src && !src.deleted && !isShadowCardBlockedFromSemantics(src, shadowEnabled)) {
          relations.push(`${src.title} ${rel}`);
        }
      }
    }
    const safeContent = shadowEnabled ? (card.content ?? '') : stripShadowBoxText(card.content ?? '');
    semanticIndex.upsert(
      card.nuid,
      card.title,
      `${safeContent} ${buildSemanticCardFieldText(card, shadowEnabled)}`,
      card.tags ?? [],
      { aliases, relations },
    );
  }
  rt.lastGeriFrekiIndexFp = computeSemanticWorldFingerprint(world);
  return semanticIndex.size;
}

export function removeSingleCardSemantics(nuid, world) {
  if (nuid) semanticIndex.remove(nuid);
  rt.lastGeriFrekiIndexFp = computeSemanticWorldFingerprint(world);
  return semanticIndex.size;
}

export function reindexWorldSemantics(force = false) {
  if (!rt.state?.engine) return 0;
  const world = rt.state.engine.store.getWorld('default');
  const shadowEnabled = Boolean(world.settings?.shadowEnabled);
  const fp = computeSemanticWorldFingerprint(world);
  if (!force && fp === rt.lastGeriFrekiIndexFp && semanticIndex.size > 0) {
    return semanticIndex.size;
  }
  semanticIndex.clear();
  const aliasesByNuid = new Map();
  for (const alias of world.nuidAliases.values()) {
    if (!alias?.targetNuid || !alias.surface) continue;
    let list = aliasesByNuid.get(alias.targetNuid);
    if (!list) {
      list = [];
      aliasesByNuid.set(alias.targetNuid, list);
    }
    if (!list.includes(alias.surface)) list.push(alias.surface);
  }
  const relationsByNuid = new Map();
  for (const link of world.links) {
    const src = world.cards.get(link.sourceNuid);
    const tgt = world.cards.get(link.targetNuid);
    if (
      !src ||
      src.deleted ||
      !tgt ||
      tgt.deleted ||
      isShadowCardBlockedFromSemantics(src, shadowEnabled) ||
      isShadowCardBlockedFromSemantics(tgt, shadowEnabled)
    ) {
      continue;
    }
    const rel = String(link.relationshipType ?? 'related_to').replace(/_/g, ' ');
    let srcRels = relationsByNuid.get(src.nuid);
    if (!srcRels) {
      srcRels = [];
      relationsByNuid.set(src.nuid, srcRels);
    }
    if (srcRels.length < 12) srcRels.push(`${rel} ${tgt.title}`);
    let tgtRels = relationsByNuid.get(tgt.nuid);
    if (!tgtRels) {
      tgtRels = [];
      relationsByNuid.set(tgt.nuid, tgtRels);
    }
    if (tgtRels.length < 12) tgtRels.push(`${src.title} ${rel}`);
  }
  for (const card of world.cards.values()) {
    if (card.deleted || isColdStorageCard(card) || isShadowCardBlockedFromSemantics(card, shadowEnabled)) continue;
    const fieldText = buildSemanticCardFieldText(card, shadowEnabled);
    const safeContent = shadowEnabled ? (card.content ?? '') : stripShadowBoxText(card.content ?? '');
    semanticIndex.upsert(
      card.nuid,
      card.title,
      `${safeContent} ${fieldText}`,
      card.tags ?? [],
      {
        aliases: aliasesByNuid.get(card.nuid),
        relations: relationsByNuid.get(card.nuid),
      },
    );
  }
  rt.lastGeriFrekiIndexFp = fp;
  return semanticIndex.size;
}

export function setLearningFrozen(frozen) {
  const next = Boolean(frozen);
  if (rt.state?.situationalCortex?.freezeLearning) {
    rt.state.situationalCortex.freezeLearning(next);
  }
  const lex = getDefaultYggdrasilLexicon();
  if (lex?.setLearningFrozen) {
    lex.setLearningFrozen(next);
  }
  return next;
}

export function getExtrapolationLedgerSnapshot() {
  const ledger = rt.state?.extrapolationLedger;
  if (!ledger) {
    return {
      stats: { open: 0, confirmed: 0, refuted: 0, total: 0, pendingSleepOutcomes: 0, maxEntries: 256 },
      entries: [],
    };
  }
  return {
    stats: ledger.getStats(),
    entries: ledger.listAll().map((p) => ({ ...p })),
  };
}

export function createCleanVaultSession() {
  stopWhisperAutoRunner();
  bumpSessionEpoch();
  nodeRoleCache.clear();
  semanticIndex.clear();
  rt.lastGeriFrekiIndexFp = '';
  rt.linkUidCounter = 0;
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const engine = createEngine({ store });
  const perms = defaultPermsForBoundaryState('open');

  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: ROOT_ANCHOR_NUID,
      title: 'Odin Core',
      sig: 'RUNE',
      type: 'RUNE',
      templateId: 'odin-rune',
      tags: ['odin-core', 'root'],
      content: 'Root cognitive anchor for your Odin personal knowledge vault.',
      fields: {
        role: 'Cognitive Knowledge Root',
        odin_drive_weights_json: JSON.stringify({ safety: 700, curiosity: 700, integrity: 900 }),
      },
      boundary: {
        state: 'open',
        ...perms,
        clearance: 'public',
        summaryDigest: 'Odin Core Root',
      },
    },
  });

  // Grant public read clearance to sub-agent lens on the root anchor so observer lens switching behaves cleanly
  engine.commands.knowledge.assert({
    actor: 'creator:odin',
    event: {
      id: 'k-root-ops-gamma',
      kind: 'observed',
      observerNuid: 'agent:ops-gamma',
      subjectNuid: ROOT_ANCHOR_NUID,
      revealedVisibility: 'public',
    },
  });

  return {
    engine,
    focalNuid: ROOT_ANCHOR_NUID,
    rawText: '',
    textacy: null,
    compression: null,
    lastSwarm: null,
    lastCherryPick: null,
    lastFork: null,
    squadBoard: new SquadTacticsBoard(),
    lastSquadCoordination: null,
    mountedCartridges: createMountedCartridgeIndex(),
    cartridgeConsole: null,
    romVaultStatus: {
      mounted: false,
      romDir: null,
      cartridgeId: null,
      role: null,
      openedShards: [],
      indexedCardCount: 0,
      beaconCount: 0,
      walPath: null,
    },
    mergedBatches: [],
    lastSynthesis: null,
    stage: 'idle',
    pipelineTrace: [],
    yggdrasilHistory: [],
    lastYggdrasilPlan: null,
    lastSelfTest: null,
    trainingTrajectories: [],
    lastGraphWalk: null,
    lastBenchmark: null,
    lastGraphWalkView: null,
    lastNornLearningRun: null,
    stagedWhisperProposals: new Map(),
    whisperQueueAttempted: new Map(),
    stagedSynthesisProposals: new Map(),
    passiveSynthesisMode: 'manual',
    ymirOrgan: new YmirOrgan({ mode: 'propose_only', seed: 1 }),
    ymirCalibrationTally: new CalibrationTally(),
    ymirQueue: [],
    ymirAppliedDirectives: [],
    conceptHabitOverlay: new ConceptHabitOverlay(),
    lastEpisodicDecayReport: null,
    lastRuneDescentReport: null,
    ingestProgress: {
      active: false,
      sourceDoc: '',
      cardsAdded: 0,
      linksAdded: 0,
      recentBatchNuids: [],
      categoryCounts: {},
      updatedAt: null,
    },
    extrapolationLedger: new ExtrapolationPredictionLedger(),
    situationalCortex: new SituationalCortex({ seed: 1 }),
    echoCooling: new EchoStateReservoir({ capacity: 16, baselineHeatMilli: 100, initialHeatMilli: 400 }),
    behavioralControlState: createDualControlState({ sesMilli: 500, sisMilli: 100 }),
    organFireCounts: createPantheonOrganFireCounts(),
    taskBdiRuntime: new BdiAgentRuntime(),
    reconciliationProposals: [],
    reconciliationSummary: null,
    reconciliationLastScanAt: null,
    dismissedReconcileIds: new Set(),
    reconcileUndoStack: [],
    reconcileCalibration: {
      weights: { genusPhrase: 0.76, glossMatch: 0.66, exactLemmaBonus: 0.08, sigMatchBonus: 0.10 },
      approvals: 0,
      rejections: 0,
      history: [],
    },
    traceSeq: 0,
    factArena: null,
    factJournal: null,
    beliefLedger: null,
    unifiedCore: null,
    coreSyncedEpoch: -1,
    coreChangeCursor: 0,
    coreUndoneCount: 0,
    coreNeedsFullSync: true,
    sleepSyncedEpoch: rt.sessionEpoch,
    sleepChangeCursor: -1,
    sleepUndoneCount: 0,
    sleepSweepOffset: 0,
    sleepDStarCache: createSleepDStarRouteCache(),
    heartbeat: {
      tickCount: 0,
      lastTickAtMs: 0,
      lastTickDurationMs: 0,
      lastTrigger: 'none',
      lastSyncMode: 'none',
      lastDirtySlotCount: 0,
      totalDirtySlotsIngested: 0,
      lastAgendaCount: 0,
      lastStoryletCount: 0,
      lastBlackboardEntries: 0,
      lastRspStressMilli: 0,
      lastRspDominantTag: 'neutral',
      lastFocalNuid: ROOT_ANCHOR_NUID,
      lastError: null,
      idleSkips: 0,
      readOnly: true,
      schedulerActive: false,
    },
  };
}

export function ensureFactBeliefStore() {
  if (rt.state.factArena && rt.state.factJournal && rt.state.beliefLedger) return rt.state.factArena;
  const factArena = rt.state.factArena ?? new FactArena({ initialCapacity: 4096 });
  const factJournal = rt.state.factJournal ?? new InMemoryJournalStore();
  if (!rt.state.factArena || !rt.state.factJournal) {
    attachFactRevisionJournal(factArena, factJournal, 'ingest');
  }
  rt.state.factArena = factArena;
  rt.state.factJournal = factJournal;
  if (!rt.state.beliefLedger) {
    rt.state.beliefLedger = createBeliefLedger({
      arena: factArena,
      journal: factJournal,
      worldId: 'ingest',
    });
  }
  return factArena;
}

export function ensureBeliefLedger() {
  ensureFactBeliefStore();
  return rt.state.beliefLedger;
}

export function ensureNarratorReadingStore() {
  if (!rt.state.narratorReadingStore) {
    rt.state.narratorReadingStore = new NarratorReadingStore();
  }
  return rt.state.narratorReadingStore;
}

export function collectCardBeliefSummary(card) {
  if (!card) return null;
  const ledger = ensureBeliefLedger();
  const rec = ledger.getBelief(card.title, 'identity') ?? ledger.getBelief(card.nuid, 'status');
  const fallbackTier =
    normalizeSourceTrustTier(card.fields?.source_tier) ??
    inferSourceTrustTier(String(card.fields?.source_doc ?? ''), {
      domainPack: card.fields?.domain_pack,
      sourceOrigin: card.fields?.source,
    });
  const confidenceMilli = rec ? rec.confidenceMilli : Number(card.fields?.confidence_milli ?? 500);
  const dominantTier = rec ? rec.dominantTier : fallbackTier;
  const independentSourceCount = rec
    ? rec.independentSourceCount
    : (Number(card.fields?.independent_sources) || Math.max(1, cardSourceDocsList(card).length));
  const disputed = rec ? rec.disputed : String(card.fields?.status ?? '').toLowerCase() === 'disputed';
  const tierLabel = SOURCE_TRUST_TIER_META[dominantTier]?.label ?? dominantTier;
  const trustTag =
    rec?.disputed && rec.contradictingCount > 0
      ? `${tierLabel} ${confidenceMilli}/1000 (${rec.contradictingCount} disagree)`
      : `${tierLabel} ${confidenceMilli}/1000 (${independentSourceCount} ${independentSourceCount === 1 ? 'source' : 'sources'})`;
  return {
    nuid: card.nuid,
    title: card.title,
    confidenceMilli,
    status: rec ? rec.statusName : String(card.fields?.status ?? 'provisional'),
    dominantTier,
    independentSourceCount,
    disputed,
    trustTag,
  };
}

export function commitSagaBeliefs(
  textacy,
  sourceDoc,
  { sourceTier = undefined, independentSourceId = undefined, domainPack = undefined, stance = undefined } = {},
) {
  const ledger = ensureBeliefLedger();
  const cleanDoc = String(sourceDoc ?? 'ingest').trim() || 'ingest';
  const effectiveTier =
    normalizeSourceTrustTier(sourceTier) ?? inferSourceTrustTier(cleanDoc, { domainPack });
  const effectiveSourceId = canonicalIndependentSourceId(cleanDoc, independentSourceId);
  const tierConf = SOURCE_TRUST_TIER_META[effectiveTier].baseConfidenceMilli;
  const facts = [];
  for (const ent of textacy?.entities ?? []) {
    if (!ent?.name) continue;
    facts.push({
      entity: ent.name,
      key: 'identity',
      value: ent.name,
      confidenceMilli: tierConf,
      status: FactStatus.PROVISIONAL,
      ...(ent.provisional ? { provisional: true } : {}),
      sourceDoc: cleanDoc,
      sourceTier: effectiveTier,
      independentSourceId: effectiveSourceId,
      ...(stance ? { stance } : {}),
      spanStart: ent.spanStart ?? -1,
      spanEnd: ent.spanEnd ?? -1,
    });
  }
  for (const svo of textacy?.svoTriples ?? []) {
    const subject = String(svo.subject ?? '').trim();
    const object = String(svo.object ?? '').trim();
    const predicate = String(svo.predicate ?? 'related_to').trim() || 'related_to';
    if (!subject || !object) continue;
    facts.push({
      entity: subject,
      key: `rel:${predicate}:${foldEntityName(object)}`,
      value: object,
      confidenceMilli: tierConf,
      status: FactStatus.PROVISIONAL,
      sourceDoc: cleanDoc,
      sourceTier: effectiveTier,
      independentSourceId: effectiveSourceId,
      ...(stance ? { stance } : {}),
      spanStart: svo.spanStart ?? -1,
      spanEnd: svo.spanEnd ?? -1,
    });
  }
  return commitWeightedBeliefs(ledger, facts);
}

export function countUndoneChanges(world) {
  let undone = 0;
  for (const chg of world.changes ?? []) {
    if (chg && chg.status === 'undone') undone += 1;
  }
  return undone;
}

export function isSessionBusyForHeartbeat() {
  return Boolean(
    jobs.getActiveJob() ||
    sleepCycleRunner.running ||
    sleepCycleRunner.inFlight ||
    whisperRunner.running,
  );
}

export function getHeartbeatSnapshot() {
  const hb = rt.state?.heartbeat ?? {};
  return {
    tickCount: hb.tickCount ?? 0,
    lastTickAtMs: hb.lastTickAtMs ?? 0,
    lastTickDurationMs: hb.lastTickDurationMs ?? 0,
    lastTrigger: hb.lastTrigger ?? 'none',
    lastSyncMode: hb.lastSyncMode ?? 'none',
    lastDirtySlotCount: hb.lastDirtySlotCount ?? 0,
    totalDirtySlotsIngested: hb.totalDirtySlotsIngested ?? 0,
    lastAgendaCount: hb.lastAgendaCount ?? 0,
    lastStoryletCount: hb.lastStoryletCount ?? 0,
    lastBlackboardEntries: hb.lastBlackboardEntries ?? 0,
    lastRspStressMilli: hb.lastRspStressMilli ?? 0,
    lastRspDominantTag: hb.lastRspDominantTag ?? 'neutral',
    lastFocalNuid: hb.lastFocalNuid ?? ROOT_ANCHOR_NUID,
    lastError: hb.lastError ?? null,
    idleSkips: hb.idleSkips ?? 0,
    readOnly: true,
    coreInitialized: Boolean(rt.state?.unifiedCore),
    coreSyncedEpoch: rt.state?.coreSyncedEpoch ?? -1,
    coreChangeCursor: rt.state?.coreChangeCursor ?? 0,
    schedulerActive: Boolean(rt.idleHeartbeatTimer),
  };
}

export function syncSessionCoreDeltas({ forceFullSync = false } = {}) {
  const world = rt.state.engine.store.getWorld('default');
  const undoneCount = countUndoneChanges(world);
  if (!rt.state.unifiedCore || rt.state.coreSyncedEpoch !== rt.sessionEpoch) {
    rt.state.unifiedCore = createUnifiedCognitiveCore({ arena: ensureFactBeliefStore() });
    const res = rt.state.unifiedCore.syncFromEngine(rt.state.engine, 'default');
    rt.state.coreSyncedEpoch = rt.sessionEpoch;
    rt.state.coreChangeCursor = world.changes.length;
    rt.state.coreUndoneCount = undoneCount;
    rt.state.coreNeedsFullSync = false;
    rt.state.heartbeat.lastSyncMode = 'full';
    rt.state.heartbeat.lastDirtySlotCount = res.dirtySlotCount;
    rt.state.heartbeat.totalDirtySlotsIngested += res.dirtySlotCount;
    rt.state.heartbeat.lastError = null;
    return {
      synced: true,
      mode: 'full',
      changeCount: world.changes.length,
      dirtySlotCount: res.dirtySlotCount,
      agendaCount: rt.state.heartbeat.lastAgendaCount,
    };
  }

  const changes = world.changes;
  if (
    forceFullSync ||
    rt.state.coreNeedsFullSync ||
    changes.length < rt.state.coreChangeCursor ||
    undoneCount !== rt.state.coreUndoneCount
  ) {
    const res = rt.state.unifiedCore.syncFromEngine(rt.state.engine, 'default');
    rt.state.coreChangeCursor = changes.length;
    rt.state.coreUndoneCount = undoneCount;
    rt.state.coreNeedsFullSync = false;
    rt.state.heartbeat.lastSyncMode = 'full';
    rt.state.heartbeat.lastDirtySlotCount = res.dirtySlotCount;
    rt.state.heartbeat.totalDirtySlotsIngested += res.dirtySlotCount;
    rt.state.heartbeat.lastError = null;
    return {
      synced: true,
      mode: 'full',
      changeCount: changes.length,
      dirtySlotCount: res.dirtySlotCount,
      agendaCount: rt.state.heartbeat.lastAgendaCount,
    };
  }

  if (changes.length === rt.state.coreChangeCursor) {
    return {
      synced: false,
      mode: 'noop',
      changeCount: 0,
      dirtySlotCount: 0,
      agendaCount: rt.state.heartbeat.lastAgendaCount,
    };
  }

  const delta = changes.slice(rt.state.coreChangeCursor);
  const res = rt.state.unifiedCore.ingestJournalChanges(delta);
  rt.state.coreChangeCursor = changes.length;
  rt.state.coreUndoneCount = undoneCount;
  rt.state.heartbeat.lastSyncMode = 'delta';
  rt.state.heartbeat.lastDirtySlotCount = res.dirtySlotCount;
  rt.state.heartbeat.totalDirtySlotsIngested += res.dirtySlotCount;
  rt.state.heartbeat.lastAgendaCount = res.agenda.length;
  rt.state.heartbeat.lastError = null;
  return {
    synced: true,
    mode: 'delta',
    changeCount: delta.length,
    dirtySlotCount: res.dirtySlotCount,
    agendaCount: res.agenda.length,
  };
}

export function getSessionCore({ forceFullSync = false } = {}) {
  syncSessionCoreDeltas({ forceFullSync });
  return rt.state.unifiedCore;
}

export function getSessionEngine() {
  return rt.state.engine;
}

export function runIdleHeartbeatTick({ trigger = 'idle', observer = 'creator:odin', role = 'creator' } = {}) {
  if (isSessionBusyForHeartbeat()) {
    rt.state.heartbeat.idleSkips += 1;
    return { ran: false, reason: 'job_active', heartbeat: getHeartbeatSnapshot() };
  }
  const startedAt = Date.now();
  const core = getSessionCore();
  const world = rt.state.engine.store.getWorld('default');
  const focalNuid = getFocalNuid(world) || ROOT_ANCHOR_NUID;
  const nextTick = rt.state.heartbeat.tickCount + 1;
  const seed = (rt.sessionEpoch * 1009 + nextTick) >>> 0;
  const cycleResult = core.stepCognitiveCycle({
    world,
    observer,
    role,
    entityNuid: focalNuid,
    tick: nextTick,
    seed,
    readOnly: true,
    enableMcts: false,
    autoModulateWithRsp: false,
  });
  rt.state.heartbeat.tickCount = nextTick;
  rt.state.heartbeat.lastTickAtMs = Date.now();
  rt.state.heartbeat.lastTickDurationMs = Math.max(0, rt.state.heartbeat.lastTickAtMs - startedAt);
  rt.state.heartbeat.lastTrigger = String(trigger || 'idle');
  rt.state.heartbeat.lastAgendaCount = cycleResult.reteAgenda.length;
  rt.state.heartbeat.lastStoryletCount = cycleResult.selectedStorylets.length;
  rt.state.heartbeat.lastBlackboardEntries = cycleResult.telemetry.blackboardEntries;
  rt.state.heartbeat.lastRspStressMilli = cycleResult.rspModulation.equilibriumStressMilli;
  rt.state.heartbeat.lastRspDominantTag = cycleResult.rspModulation.dominantTag;
  rt.state.heartbeat.lastFocalNuid = focalNuid;
  rt.state.heartbeat.lastError = null;
  rt.state.heartbeat.readOnly = true;
  rt.state.heartbeat.schedulerActive = Boolean(rt.idleHeartbeatTimer);
  if (
    cycleResult.reteAgenda.length > 0 ||
    cycleResult.selectedStorylets.length > 0 ||
    rt.state.heartbeat.lastDirtySlotCount > 0 ||
    trigger !== 'idle-timer'
  ) {
    appendSleepTelemetryEvent({
      eventType: 'heartbeat_tick',
      system: 'Heartbeat',
      tick: nextTick,
      trigger: rt.state.heartbeat.lastTrigger,
      durationMs: rt.state.heartbeat.lastTickDurationMs,
      dirtySlots: rt.state.heartbeat.lastDirtySlotCount,
      agendaCount: cycleResult.reteAgenda.length,
      storyletCount: cycleResult.selectedStorylets.length,
      blackboardEntries: cycleResult.telemetry.blackboardEntries,
      rspStressMilli: cycleResult.rspModulation.equilibriumStressMilli,
      dominantTag: cycleResult.rspModulation.dominantTag,
      focalNuid,
    });
  }
  return { ran: true, reason: 'ok', cycleResult, heartbeat: getHeartbeatSnapshot() };
}

export function stopIdleHeartbeatScheduler() {
  if (rt.idleHeartbeatTimer) {
    clearInterval(rt.idleHeartbeatTimer);
    rt.idleHeartbeatTimer = null;
  }
  if (rt.state?.heartbeat) rt.state.heartbeat.schedulerActive = false;
}

export function startIdleHeartbeatScheduler(intervalMs = HEARTBEAT_IDLE_INTERVAL_MS) {
  stopIdleHeartbeatScheduler();
  const ms = Math.max(250, Math.trunc(Number(intervalMs) || HEARTBEAT_IDLE_INTERVAL_MS));
  rt.idleHeartbeatTimer = setInterval(() => {
    if (isSessionBusyForHeartbeat()) {
      if (rt.state?.heartbeat) rt.state.heartbeat.idleSkips += 1;
      return;
    }
    try {
      runIdleHeartbeatTick({ trigger: 'idle-timer' });
      // Valkyrie concept pass & idle heartbeat stay read-only/stage-only (never auto-mutate canon via stepTask).
      runConceptPassSafe();
    } catch (err) {
      if (rt.state?.heartbeat) {
        rt.state.heartbeat.lastError = err instanceof Error ? err.message : String(err);
      }
    }
  }, ms);
  rt.idleHeartbeatTimer.unref();
  if (rt.state?.heartbeat) rt.state.heartbeat.schedulerActive = true;
}

export function persistPersonalVault() {
  try {
    const wsPaths = getActiveWorkspacePaths();
    saveWorldVaultToDisk(wsPaths.vaultPath, rt.state.engine.store.getWorld('default'));
    try {
      const learningStatePath = path.join(path.dirname(wsPaths.vaultPath), 'odin-learning-state.json');
      fs.writeFileSync(
        learningStatePath,
        JSON.stringify(
          {
            version: 1,
            ymirAppliedDirectives: rt.state.ymirAppliedDirectives ?? [],
            conceptHabitOverlay: rt.state.conceptHabitOverlay?.exportSnapshot?.() ?? { offsets: {}, weightChangeLog: [] },
            valkyrieScopeLessons: exportValkyrieScopeLessonsSnapshot(rt.state.engine),
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch {
      // non-fatal learning state sidecar write
    }
    if (rt.state.situationalCortex) {
      const drained = rt.state.situationalCortex.drainPendingAuditEvents();
      if (drained.length > 0 && wsPaths.cortexAuditPath) {
        appendCortexAuditEventsJsonl(wsPaths.cortexAuditPath, drained);
      }
      if (wsPaths.cortexPath) {
        saveSituationalCortexSnapshot(wsPaths.cortexPath, rt.state.situationalCortex.exportSnapshot());
      }
    }
    if (wsPaths.dir && (rt.state.echoCooling || rt.state.behavioralControlState)) {
      const organStatePath = path.join(wsPaths.dir, 'odin-organ-state.json');
      saveOrganControlState(organStatePath, {
        echoCooling: rt.state.echoCooling ? rt.state.echoCooling.getSnapshot() : null,
        behavioralControl: rt.state.behavioralControlState ?? null,
      });
    }
    if (wsPaths.dir && rt.state.narratorReadingStore) {
      const narratorPath = path.join(wsPaths.dir, NARRATOR_READINGS_SIDECAR_FILENAME);
      if (rt.state.narratorReadingStore.size > 0 || fs.existsSync(narratorPath)) {
        saveNarratorReadingSidecar(narratorPath, rt.state.narratorReadingStore.exportSnapshot());
      }
    }
  } catch {
    // non-fatal
  }
}

export function getWorldActionRegistry(world) {
  const registry = createActionRegistry();
  registry.hydrateFromWorld(world);
  registry.syncFromCards(world.cards.values(), { tick: world.tick });
  registerLearningActions(registry, { tick: world.tick });
  registerValkyrieStrategyActions(registry, { tick: world.tick });
  registry.syncToWorld(world);
  return registry;
}

export function getWorkspaceOdrerirBlobStore() {
  const wsPaths = getActiveWorkspacePaths();
  const blobPath = path.join(path.dirname(wsPaths.vaultPath), 'vault-bodies.ndjson');
  let store = bodyBlobStoresByPath.get(blobPath);
  if (!store) {
    store = new OdrerirBlobStore(blobPath, { lruMaxEntries: 128, thresholdChars: 1200 });
    bodyBlobStoresByPath.set(blobPath, store);
  }
  return store;
}

export function getHydratedCardContent(card) {
  if (!card) return '';
  const contentRef = typeof card.fields?.contentRef === 'string' ? card.fields.contentRef.trim() : '';
  if (contentRef.length > 0) {
    return getWorkspaceOdrerirBlobStore().readByContentRef(contentRef, card.nuid);
  }
  if (card.fields?.odin_body_spilled === 'true') {
    const full = getWorkspaceOdrerirBlobStore().read(card.nuid);
    if (typeof full === 'string' && full.length > 0) return full;
  }
  return String(card.content ?? '');
}

export function hydrateCardRecord(card) {
  if (!card || (card.fields?.odin_body_spilled !== 'true' && typeof card.fields?.contentRef !== 'string')) return card;
  const full = getHydratedCardContent(card);
  if (!full || full === card.content) return card;
  const nextFields = { ...(card.fields ?? {}) };
  delete nextFields.odin_body_spilled;
  return { ...card, content: full, fields: nextFields };
}

export function spillColdCardBodies(world, { thresholdChars = 1200, maxPerPass = 40 } = {}) {
  if (!world || world.cards.size < 80) return { spilled: 0 };
  const store = getWorkspaceOdrerirBlobStore();
  const focalNuid = getFocalNuid(world);
  let spilled = 0;
  for (const c of world.cards.values()) {
    if (spilled >= maxPerPass) break;
    if (!c || c.deleted || c.nuid === focalNuid || c.nuid === ROOT_ANCHOR_NUID) continue;
    if (
      isSystemProtectedCard(c) ||
      c.sig === 'PRJ' ||
      c.fields?.odin_body_spilled === 'true' ||
      typeof c.fields?.contentRef === 'string'
    ) {
      continue;
    }
    const body = String(c.content ?? '');
    if (body.length < thresholdChars) continue;
    if (c.sig !== 'SEC' && !c.tags?.includes('cold-stored') && !c.tags?.includes('archived')) continue;
    const meta = store.spill(c.nuid, body);
    const hasSummary = typeof c.fields?.summary === 'string' && c.fields.summary.trim().length > 0;
    c.content = '';
    c.fields = {
      ...(c.fields ?? {}),
      ...(hasSummary ? {} : { summary: meta.summary }),
      contentRef: meta.contentRef,
      odin_body_spilled: 'true',
      odin_body_chars: String(meta.charLen),
    };
    spilled += 1;
  }
  if (store.getStats().staleEntries > 200) {
    store.compact();
    for (const c of world.cards.values()) {
      if (!c || c.deleted || typeof c.fields?.contentRef !== 'string') continue;
      const meta = store.getMeta(c.nuid);
      if (meta && meta.contentRef !== c.fields.contentRef) {
        c.fields = { ...(c.fields ?? {}), contentRef: meta.contentRef };
      }
    }
  }
  return { spilled, stats: store.getStats() };
}

export function buildCompactFrontierIndex(world) {
  const activeWhispers = getActiveParsedWhispers();
  const openTbdCards = [];
  const orphanLids = [];
  const degreeByNuid = new Map();
  for (const l of world.links) {
    degreeByNuid.set(l.sourceNuid, (degreeByNuid.get(l.sourceNuid) ?? 0) + 1);
    degreeByNuid.set(l.targetNuid, (degreeByNuid.get(l.targetNuid) ?? 0) + 1);
  }
  for (const c of world.cards.values()) {
    if (!c || c.deleted || isSystemProtectedCard(c)) continue;
    if (cardHasTbd(c)) {
      openTbdCards.push({ nuid: c.nuid, title: c.title, sig: c.sig });
    } else if ((degreeByNuid.get(c.nuid) ?? 0) === 0 && !isLexicalConceptCard(c)) {
      orphanLids.push({ nuid: c.nuid, title: c.title, sig: c.sig });
    }
  }
  const runningTaskSlots = listTaskCards(world)
    .filter((t) => t.status === 'running' || t.status === 'planned')
    .map((t) => ({
      nuid: t.nuid,
      title: t.title,
      mode: t.mode,
      pendingSlots: Array.isArray(t.frontier) ? t.frontier.filter((x) => !x.done).length : 0,
    }));
  return {
    whisperQueueCount: activeWhispers.length,
    openTbdCount: openTbdCards.length,
    orphanLidCount: orphanLids.length,
    runningTaskCount: runningTaskSlots.length,
    topFrontier: [
      ...activeWhispers.slice(0, 4).map((w) => ({ kind: 'whisper', ref: w.term || w.targetNuid || w.id })),
      ...openTbdCards.slice(0, 3).map((c) => ({ kind: 'tbd_card', ref: `${c.title} (${c.nuid})` })),
      ...runningTaskSlots.slice(0, 2).map((t) => ({ kind: 'task', ref: `${t.title} (${t.pendingSlots} slots)` })),
    ].slice(0, 8),
  };
}

export function buildSurgicalFrontierPacket(world, targetCard, maxNeighbors = 3) {
  if (!targetCard) return '';
  const parentCard = targetCard.parentPlaceNuid ? world.cards.get(targetCard.parentPlaceNuid) : null;
  const neighborLines = [];
  for (const l of world.links) {
    if (neighborLines.length >= maxNeighbors) break;
    const isSrc = l.sourceNuid === targetCard.nuid;
    const isTgt = l.targetNuid === targetCard.nuid;
    if (!isSrc && !isTgt) continue;
    const other = world.cards.get(isSrc ? l.targetNuid : l.sourceNuid);
    if (!other || other.deleted || other.boundary?.state === 'sealed') continue;
    neighborLines.push(`- ${other.title} (${other.sig}, via ${l.relationshipType})`);
  }
  const excerpt = getHydratedCardContent(targetCard).slice(0, 220).replace(/\s+/g, ' ').trim();
  return [
    `Frontier Target: ${targetCard.title} [${targetCard.sig}]`,
    parentCard && !parentCard.deleted ? `Parent Container: ${parentCard.title} [${parentCard.sig}]` : '',
    excerpt ? `Excerpt: ${excerpt}` : '',
    neighborLines.length > 0 ? `1-Hop Verified Lids:\n${neighborLines.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function syncWorldAndPersist({ reindex = true, saveVault = true, saveLexicon = false } = {}) {
  const world = rt.state.engine.store.getWorld('default');
  if (rt.state.mergedBatches.length > 100) {
    rt.state.mergedBatches.splice(0, rt.state.mergedBatches.length - 100);
  }
  const wsPaths = getActiveWorkspacePaths();
  if (Array.isArray(world.changes) && world.changes.length > 250) {
    const overflowCount = world.changes.length - 250;
    const spilledChanges = world.changes.splice(0, overflowCount);
    appendVaultWalDelta(path.join(path.dirname(wsPaths.vaultPath), 'vault.wal.jsonl'), {
      type: 'changes_spill',
      count: spilledChanges.length,
      lastSeq: spilledChanges[spilledChanges.length - 1]?.seq ?? null,
    });
  }
  rt.state.focalNuid = getFocalNuid(world);
  if (rt.colanderMaxHotCards > 0 && world.cards.size > rt.colanderMaxHotCards) {
    evictVaultToHelheim(rt.colanderMaxHotCards);
  }
  syncSessionCoreDeltas();
  if (reindex) reindexWorldSemantics();
  if (saveVault) {
    try {
      saveWorldVaultToDisk(wsPaths.vaultPath, world);
    } catch {
      // non-fatal
    }
  }
  if (saveLexicon) {
    try {
      saveYggdrasilLexiconToDisk(wsPaths.lexiconPath, getDefaultYggdrasilLexicon().exportSnapshot());
    } catch {
      // non-fatal
    }
  }
  if ((saveVault || saveLexicon) && rt.activeWorkspaceManifest) {
    try {
      let activeCardCount = 0;
      for (const c of world.cards.values()) {
        if (!c.deleted) activeCardCount += 1;
      }
      let activeWhisperCount = 0;
      for (const w of world.whispers.values()) {
        if (w && !w.dismissed) activeWhisperCount += 1;
      }
      rt.activeWorkspaceManifest.cachedStats = {
        cardCount: activeCardCount,
        linkCount: world.links.length,
        synsetCount: getDefaultYggdrasilLexicon().size,
        whisperCount: activeWhisperCount,
        refineryCount: countRefineryRecords(),
        savedAtMs: Date.now(),
      };
      if (!wsPaths.isDefault || fs.existsSync(wsPaths.manifestPath)) {
        saveWorkspaceManifest(wsPaths.manifestPath, rt.activeWorkspaceManifest);
      }
    } catch {
      // non-fatal
    }
  }
}

export function resetLexiconForMode(lexiconMode, currentSnapshot = null) {
  if (lexiconMode === 'blank') {
    return resetDefaultYggdrasilLexicon(createBlankYggdrasilLexicon().exportSnapshot());
  }
  if (lexiconMode === 'clone-current' && currentSnapshot) {
    return resetDefaultYggdrasilLexicon(currentSnapshot);
  }
  const seeded = resetDefaultYggdrasilLexicon();
  if (lexiconMode === 'minimal-glue') {
    const rootIds = new Set([
      'entity.n.01', 'act.v.01', 'state_property.a.01',
      'manner_modifier.r.01', 'spatial_relation.p.01', 'pronoun.prn.01',
      'clause_connector.c.01', 'specifier.d.01', 'utterance_cue.i.01',
    ]);
    const minimal = seeded
      .listSynsets()
      .filter((s) => rootIds.has(s.id) || ['PRON', 'ADV', 'ADP', 'CONJ', 'DET', 'INTJ'].includes(s.pos));
    return resetDefaultYggdrasilLexicon({ version: 1, lexiconMode: 'minimal-glue', synsets: minimal });
  }
  return seeded;
}

export function buildSessionFromWorkspaceTemplate(templateId, workspaceName, subject) {
  const session = createCleanVaultSession();
  const tpl = FRACTAL_WORKSPACE_TEMPLATES.find((t) => t.id === templateId) ?? FRACTAL_WORKSPACE_TEMPLATES[0];
  const world = session.engine.store.getWorld('default');
  const perms = defaultPermsForBoundaryState('open');
  const cleanName = String(workspaceName || tpl.name || 'Workspace').trim();
  const cleanSubject = String(subject || tpl.defaultSubject || 'Knowledge Canon').trim();

  if (world.cards.has(ROOT_ANCHOR_NUID)) {
    session.engine.commands.card.update({
      actor: 'creator:odin',
      nuid: ROOT_ANCHOR_NUID,
      patch: {
        content: `Root cognitive anchor for "${cleanName}" (${cleanSubject}).`,
        fields: {
          role: `Cognitive Root — ${cleanSubject}`,
          odin_drive_weights_json: JSON.stringify({ safety: 700, curiosity: 700, integrity: 900 }),
        },
      },
      replaceFields: false,
      mode: 'discovery',
    });
  }

  for (const anchor of tpl.anchorCards ?? []) {
    const nuid = `ODIN-${anchor.sig}-${anchor.slug}-FE-SYD`;
    if (!world.cards.has(nuid)) {
      session.engine.commands.card.create({
        actor: 'creator:odin',
        card: {
          nuid,
          title: anchor.title,
          sig: anchor.sig,
          type: anchor.sig,
          ...(anchor.templateId ? { templateId: anchor.templateId } : {}),
          tags: ['workspace-anchor', tpl.id],
          content: anchor.content,
          fields: {},
          boundary: {
            state: 'open',
            ...perms,
            clearance: 'public',
            summaryDigest: anchor.title,
          },
        },
        mode: 'discovery',
      });
    }
    if (!hasDuplicateLink(world, ROOT_ANCHOR_NUID, nuid, anchor.relationToRoot, 'forward', anchor.axis)) {
      session.engine.commands.link.create({
        actor: 'creator:odin',
        link: {
          id: makeUniqueLinkId('lnk-ws'),
          sourceNuid: ROOT_ANCHOR_NUID,
          targetNuid: nuid,
          relationshipType: anchor.relationToRoot,
          direction: 'forward',
          axis: anchor.axis,
          isBidirectional: false,
        },
      });
    }
  }
  return session;
}

export function hydrateVaultFileIntoSession(vaultPath) {
  const vault = loadWorldVaultFromDisk(vaultPath);
  if (!vault || !Array.isArray(vault.cards) || vault.cards.length === 0) {
    return { hydrated: false, migratedLegacyRoot: false };
  }
  const world = rt.state.engine.store.getWorld('default');
  let migratedLegacyRoot = false;
  const remapRootId = (id) => (id === LEGACY_ROOT_ANCHOR_NUID ? ROOT_ANCHOR_NUID : id);
  world.cards.clear();
  world.nuidAliases.clear();
  getWorkspaceOdrerirBlobStore().loadIndexFromDisk();
  for (const alias of vault.nuidAliases ?? []) {
    if (!alias?.aliasNuid || !alias?.targetNuid) continue;
    const targetNuid = remapRootId(alias.targetNuid);
    world.nuidAliases.set(alias.aliasNuid, { ...alias, targetNuid });
  }
  for (const c of vault.cards) {
    if (!c || !c.nuid) continue;
    if (c.nuid === LEGACY_ROOT_ANCHOR_NUID) {
      migratedLegacyRoot = true;
      world.cards.set(ROOT_ANCHOR_NUID, {
        ...c,
        id: ROOT_ANCHOR_NUID,
        nuid: ROOT_ANCHOR_NUID,
        sig: 'RUNE',
        type: 'RUNE',
        templateId: 'odin-rune',
      });
    } else {
      world.cards.set(c.nuid, c);
    }
  }
  world.links.length = 0;
  for (const l of vault.links ?? []) {
    if (!l) continue;
    const nextSrc = remapRootId(l.sourceNuid);
    const nextTgt = remapRootId(l.targetNuid);
    if (nextSrc !== l.sourceNuid || nextTgt !== l.targetNuid) migratedLegacyRoot = true;
    world.links.push({ ...l, sourceNuid: nextSrc, targetNuid: nextTgt });
  }
  world.epistemicEvents.length = 0;
  for (const ev of vault.epistemicEvents ?? []) {
    if (!ev) continue;
    const nextSubj = remapRootId(ev.subjectNuid);
    const nextObs = remapRootId(ev.observerNuid);
    if (nextSubj !== ev.subjectNuid || nextObs !== ev.observerNuid) migratedLegacyRoot = true;
    world.epistemicEvents.push({ ...ev, subjectNuid: nextSubj, observerNuid: nextObs });
  }
  world.memories.length = 0;
  for (const mem of vault.memories ?? []) world.memories.push(mem);
  world.whispers.clear();
  for (const dWid of vault.dismissedWhisperIds ?? []) {
    if (typeof dWid === 'string' && dWid) {
      world.whispers.set(dWid, {
        id: dWid,
        message: '[DISMISSED]',
        actor: 'yggdrasil:dismissed-tombstone',
        tick: typeof vault.tick === 'number' ? vault.tick : world.tick,
        dismissed: true,
      });
    }
  }
  for (const w of vault.whispers ?? []) {
    if (!w || typeof w.id !== 'string' || typeof w.message !== 'string') continue;
    const nextTarget = w.targetNuid ? remapRootId(w.targetNuid) : undefined;
    if (nextTarget !== w.targetNuid) migratedLegacyRoot = true;
    world.whispers.set(w.id, {
      id: w.id,
      ...(nextTarget ? { targetNuid: nextTarget } : {}),
      message: w.message,
      actor: String(w.actor ?? 'yggdrasil:gap-scanner'),
      tick: typeof w.tick === 'number' ? w.tick : world.tick,
      dismissed: Boolean(w.dismissed),
    });
  }
  if (Array.isArray(vault.recentChanges) && vault.recentChanges.length > 0) {
    world.changes.length = 0;
    for (const chg of vault.recentChanges) {
      if (chg && typeof chg.changeId === 'string') world.changes.push(chg);
    }
  }
  if (typeof vault.tick === 'number') world.tick = vault.tick;
  if (vault.settings) world.settings = vault.settings;
  world.actions.clear();
  for (const act of vault.actions ?? []) {
    if (act && typeof act.id === 'string' && act.id.trim()) {
      world.actions.set(act.id, act);
    }
  }
  getWorldActionRegistry(world);
  try {
    const learningStatePath = path.join(path.dirname(vaultPath), 'odin-learning-state.json');
    if (fs.existsSync(learningStatePath)) {
      const parsedLearn = JSON.parse(fs.readFileSync(learningStatePath, 'utf8'));
      if (Array.isArray(parsedLearn?.ymirAppliedDirectives)) {
        rt.state.ymirAppliedDirectives = parsedLearn.ymirAppliedDirectives;
      }
      if (parsedLearn?.conceptHabitOverlay && rt.state.conceptHabitOverlay?.importSnapshot) {
        rt.state.conceptHabitOverlay.importSnapshot(parsedLearn.conceptHabitOverlay);
      }
      if (parsedLearn?.valkyrieScopeLessons) {
        hydrateValkyrieScopeLessons(rt.state.engine, parsedLearn.valkyrieScopeLessons);
      }
    }
  } catch {
    // non-fatal learning state sidecar read
  }
  rt.state.focalNuid = getFocalNuid(world);
  resetNuidAllocator();
  return { hydrated: true, migratedLegacyRoot };
}

export function hasCompiledRomShards(romDir) {
  if (!romDir || !fs.existsSync(romDir)) return false;
  return ['manifest.json', 'public.bin', 'guild.bin', 'secret.bin'].some((name) =>
    fs.existsSync(path.join(romDir, name)),
  );
}

export function closeActiveCartridgeConsole() {
  if (!rt.state) return;
  try {
    if (rt.state.engine) detachCartridgeConsoleFromEngine(rt.state.engine);
  } catch {
    // ignore detach error
  }
  try {
    if (rt.state.cartridgeConsole) rt.state.cartridgeConsole.closeAll();
  } catch {
    // ignore close error
  }
  rt.state.cartridgeConsole = null;
  rt.state.romVaultStatus = {
    mounted: false,
    romDir: null,
    cartridgeId: null,
    role: null,
    openedShards: [],
    indexedCardCount: 0,
    beaconCount: 0,
    walPath: null,
  };
}

export function mountWorkspaceRomIntoSession(wsPaths, { role } = {}) {
  const effectiveRomDir =
    wsPaths?.isDefault && process.env.ODIN_ROM_DIR
      ? path.resolve(process.env.ODIN_ROM_DIR)
      : wsPaths?.romDir;
  if (!effectiveRomDir || !hasCompiledRomShards(effectiveRomDir)) {
    closeActiveCartridgeConsole();
    return rt.state.romVaultStatus;
  }

  closeActiveCartridgeConsole();
  const romRole = String(role ?? process.env.ODIN_ROM_ROLE ?? 'creator').trim() || 'creator';
  const cartridgeId = 'workspace-rom';
  const walPath = wsPaths?.walPath ?? undefined;
  const consoleVault = new CartridgeConsole({ walPath });
  const reader = consoleVault.mountCartridge(cartridgeId, effectiveRomDir, romRole);
  rt.state.cartridgeConsole = consoleVault;
  attachCartridgeConsoleToEngine(rt.state.engine, consoleVault, {
    cartridgeId,
    romDir: effectiveRomDir,
  });

  const world = rt.state.engine.store.getWorld('default');
  const visibleNuids = consoleVault.delta.listVisibleNuids();
  const romNuids = new Set(reader.listIndexedNuids());
  const allNuids = Array.from(new Set([...visibleNuids, ...romNuids]));
  let hydratedCount = 0;
  for (const nuid of allNuids) {
    if (world.cards.has(nuid)) continue;
    const card = consoleVault.readCard(nuid);
    if (!card || card.deleted) continue;
    world.cards.set(card.nuid, card);
    hydratedCount += 1;
  }
  if (hydratedCount > 0 || romNuids.size > 0) {
    rt.personalVaultLoaded = true;
    rt.state.focalNuid = getFocalNuid(world);
  }

  rt.state.romVaultStatus = {
    mounted: true,
    romDir: effectiveRomDir,
    cartridgeId,
    role: romRole,
    openedShards: reader.getOpenedShards(),
    indexedCardCount: reader.listIndexedNuids().length,
    beaconCount: reader.getPinnedLod2Beacons().length,
    walPath: walPath ?? null,
  };
  return rt.state.romVaultStatus;
}

let activeObservatoryLock = null;
let activeObservatoryLockDir = null;

export function acquireObservatoryWorkspaceLock(workspaceDir) {
  const resolved = path.resolve(workspaceDir);
  if (activeObservatoryLock && activeObservatoryLockDir === resolved) {
    return activeObservatoryLock;
  }
  const nextLock = acquireWorkspaceLockfile(resolved);
  if (activeObservatoryLock) {
    try {
      activeObservatoryLock.release();
    } catch {
      // ignore old lock release error
    }
  }
  activeObservatoryLock = nextLock;
  activeObservatoryLockDir = resolved;
  return nextLock;
}

export function releaseObservatoryWorkspaceLock() {
  if (!activeObservatoryLock) return;
  try {
    activeObservatoryLock.release();
  } catch {
    // ignore release error
  }
  activeObservatoryLock = null;
  activeObservatoryLockDir = null;
}

export function loadWorkspaceIntoSession(workspaceId) {
  stopWhisperAutoRunner('Switched workspace');
  stopRegisteredTaskWorker('Switched workspace');
  closeActiveCartridgeConsole();
  const wsPaths = resolveWorkspacePaths(DATA_ROOT_DIR, workspaceId);
  if (activeObservatoryLock) {
    acquireObservatoryWorkspaceLock(wsPaths.dir);
  }
  rt.activeWorkspaceId = wsPaths.id;
  const loadedManifest = !wsPaths.isDefault ? loadWorkspaceManifest(wsPaths.manifestPath) : null;
  const nowIso = new Date().toISOString();
  rt.activeWorkspaceManifest = loadedManifest ?? {
    version: 1,
    id: wsPaths.id,
    name: wsPaths.isDefault ? 'Default Canon Vault' : wsPaths.id,
    subject: wsPaths.isDefault ? 'Primary Odin Knowledge Canon' : wsPaths.id,
    templateId: 'blank',
    lexiconMode: 'seeded-9pos',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  rt.state = createCleanVaultSession();
  rt.personalVaultLoaded = false;

  try {
    if (wsPaths.cortexPath && fs.existsSync(wsPaths.cortexPath)) {
      const savedCortex = loadSituationalCortexSnapshot(wsPaths.cortexPath);
      if (savedCortex) rt.state.situationalCortex.importSnapshot(savedCortex);
    }
  } catch {
    // non-fatal
  }

  try {
    if (wsPaths.dir) {
      const organStatePath = path.join(wsPaths.dir, 'odin-organ-state.json');
      const savedOrgans = loadOrganControlState(organStatePath);
      if (savedOrgans.echoCooling && rt.state.echoCooling?.restoreSnapshot) {
        rt.state.echoCooling.restoreSnapshot(savedOrgans.echoCooling);
      }
      if (savedOrgans.behavioralControl) {
        rt.state.behavioralControlState = savedOrgans.behavioralControl;
      }
    }
  } catch {
    // non-fatal
  }

  try {
    rt.state.narratorReadingStore = new NarratorReadingStore();
    if (wsPaths.dir) {
      const narratorPath = path.join(wsPaths.dir, NARRATOR_READINGS_SIDECAR_FILENAME);
      const savedNarrators = loadNarratorReadingSidecar(narratorPath);
      if (savedNarrators) {
        rt.state.narratorReadingStore.restoreSnapshot(savedNarrators);
      }
    }
  } catch {
    // non-fatal
  }

  try {
    const savedLex = fs.existsSync(wsPaths.lexiconPath) ? loadYggdrasilLexiconFromDisk(wsPaths.lexiconPath) : null;
    if (savedLex && Array.isArray(savedLex.synsets) && savedLex.synsets.length > 0) {
      resetDefaultYggdrasilLexicon(savedLex);
    } else {
      resetDefaultYggdrasilLexicon();
    }
  } catch {
    resetDefaultYggdrasilLexicon();
  }

  try {
    const res = hydrateVaultFileIntoSession(wsPaths.vaultPath);
    if (res.hydrated) {
      rt.personalVaultLoaded = true;
      const world = rt.state.engine.store.getWorld('default');
      if (res.migratedLegacyRoot) {
        persistPersonalVault();
        recordTrace('Personal Vault', 'migrated', `Migrated legacy ${LEGACY_ROOT_ANCHOR_NUID} anchor -> ${ROOT_ANCHOR_NUID} (RUNE / odin-rune).`);
      } else {
        recordTrace('Workspace', 'loaded', `Loaded "${rt.activeWorkspaceManifest.name}" (${world.cards.size} cards, ${world.links.length} links).`);
      }
    }
  } catch {
    // Keep clean baseline vault
  }

  try {
    const romStatus = mountWorkspaceRomIntoSession(wsPaths);
    if (romStatus?.mounted) {
      recordTrace('ROM Vault', 'mounted', `Mounted seal-sharded ROM (${romStatus.openedShards.join(', ')}) with ${romStatus.indexedCardCount} indexed cards.`);
    }
  } catch {
    // Keep JSON/baseline vault if ROM cannot be mounted
  }

  reindexWorldSemantics();
  getSessionCore({ forceFullSync: true });
  chatSession.loadFromFile(getActiveChatHistoryPath());
  return rt.activeWorkspaceManifest;
}

export function isAuthorObserver(observer, role) {
  if (role !== undefined && role !== null && String(role).trim() !== '') {
    return role === 'creator' || role === 'system';
  }
  const low = String(observer ?? '').toLowerCase();
  return low === 'creator' || low.startsWith('creator:') || low === 'system' || low.startsWith('system:');
}

export function cardHasTbd(card) {
  for (const v of Object.values(card.fields ?? {})) {
    if (typeof v === 'string' && /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]$/i.test(v.trim())) {
      return true;
    }
    if (v && typeof v === 'object' && v.kind === 'tbd') return true;
  }
  return false;
}

export function isStructuredMarkdown(text) {
  const normalized = text.replace(/\r\n/g, '\n');
  if (/^---\n[\s\S]*?\n---(?:\n|$)/.test(normalized)) return true;
  if (/^@[A-Z]{2,6}:\[/m.test(normalized)) return true;
  if (/^\*\s+\*\*[^*]+?:\*\*/m.test(normalized)) return true;
  return false;
}

export function slugifyToken(name) {
  return String(name ?? 'doc')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'doc';
}

export const CODE_EXT_SIGIL_SET = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rs', '.go',
  '.java', '.c', '.cpp', '.cc', '.h', '.hpp', '.cs', '.sh', '.ps1', '.sql',
]);

export function resolveRecognizedSigil(sig, fallback = 'LOR') {
  const resolved = resolveSigil(String(sig ?? fallback));
  if (ALL_RECOGNIZED_SIGILS[resolved]) return resolved;
  return ALL_RECOGNIZED_SIGILS[fallback] ? fallback : 'LOR';
}

export function classifyTextSigOrFallback(title, body = '', fallback = 'CPT', domainPack = undefined) {
  const cls = classifyEntitySig({
    title: String(title ?? ''),
    body: String(body ?? ''),
    ...(domainPack ? { domainPack } : {}),
  });
  const topScore = cls?.topCandidates?.[0]?.score ?? 0;
  if (cls?.sig && cls.sig !== 'CPT' && (cls.sig !== 'LOR' || topScore > 0)) {
    return resolveRecognizedSigil(cls.sig, fallback);
  }
  return resolveRecognizedSigil(fallback, fallback);
}

export function classifyUploadedFileSig(fileName, content = '') {
  const rawName = String(fileName ?? '');
  const ext = path.extname(rawName).toLowerCase();
  if (CODE_EXT_SIGIL_SET.has(ext)) return 'MOD';
  const cleanTitle = rawName.replace(/\.[A-Za-z0-9]{1,8}$/, '').replace(/[_-]+/g, ' ').trim() || rawName;
  return classifyTextSigOrFallback(cleanTitle, String(content ?? '').slice(0, 2000), 'REF');
}

export function resetNuidAllocator() {
  rt.nuidAllocator = null;
}

export function allocateNextNuid(world, worldCode, sig, title, creatorCode = 'SYD') {
  const markSeq = world.settings.markSet.length > 0 ? world.settings.markSet : ALCHEMICAL_MARKS;
  const safeWorld = String(worldCode ?? 'ODIN').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(3, 'X') || 'ODIN';
  const safeCreator = String(creatorCode ?? 'SYD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(3, 'X') || 'SYD';
  const safeSig = resolveRecognizedSigil(sig, 'LOR');
  const baseName = String(title ?? 'Node').replace(/\.[A-Za-z0-9]{1,8}$/, '').trim() || String(title ?? 'Node');
  if (!rt.nuidAllocator || rt.nuidAllocator.world !== world) {
    rt.nuidAllocator = {
      world,
      registry: new NexusRegistry(),
      known: new Set(),
      issued: [],
      syncedFp: -1,
    };
  }
  const alloc = rt.nuidAllocator;
  const retired = world.settings.retiredNuids ?? [];
  const fp = world.cards.size + retired.length + world.nuidAliases.size;
  const issuedNow = alloc.issued.filter((id) => world.cards.has(id) || retired.includes(id) || world.nuidAliases.has(id));
  const growthIsOurs = fp === alloc.syncedFp + issuedNow.length && issuedNow.length === alloc.issued.length;
  if (!growthIsOurs) {
    for (const card of world.cards.values()) {
      if (alloc.known.has(card.nuid)) continue;
      try { alloc.registry.registerExplicit(card.nuid); } catch { /* retired or malformed ids stay out of the pool */ }
      alloc.known.add(card.nuid);
    }
    for (const id of retired) {
      if (alloc.known.has(id)) continue;
      try { alloc.registry.registerExplicit(id); } catch { /* ignore */ }
      alloc.known.add(id);
    }
    for (const aliasNuid of world.nuidAliases.keys()) {
      if (alloc.known.has(aliasNuid)) continue;
      try { alloc.registry.registerExplicit(aliasNuid); } catch { /* ignore */ }
      alloc.known.add(aliasNuid);
    }
  }
  alloc.issued = [];
  alloc.syncedFp = fp;
  alloc.registry.setWorldMarkSequence(safeWorld, markSeq);
  const nuid = alloc.registry.register(safeWorld, safeSig, baseName, safeCreator);
  alloc.known.add(nuid);
  alloc.issued.push(nuid);
  return nuid;
}

export function getOrCreateHelheimPager() {
  const wsPaths = getActiveWorkspacePaths();
  const coldPath = path.join(path.dirname(wsPaths.vaultPath), 'colander.cold.jsonl');
  if (!rt.colanderPager || rt.colanderPager.pageFilePath !== path.resolve(coldPath)) {
    rt.colanderPager = new HelheimPager(coldPath);
  }
  return rt.colanderPager;
}

export function evictVaultToHelheim(maxHotCards = 128) {
  if (!rt.state?.engine) return { evictedCount: 0, hotCardCount: 0, coldCardCount: 0 };
  const pager = getOrCreateHelheimPager();
  const focal = rt.state.focalNuid ? new Set([rt.state.focalNuid]) : undefined;
  const res = pager.evictToHelheim(rt.state.engine, {
    maxHotCards,
    protectedNuids: focal,
  });
  rt.colanderStats = pager.getStatus(rt.state.engine);
  return res;
}

export function pageInVaultFromHelheim(queryOrNuids, { includeOneHopNeighbors = true, maxRestore = 16 } = {}) {
  if (!rt.state?.engine) return { restoredNuids: [], restoredLinkCount: 0 };
  const pager = getOrCreateHelheimPager();
  const res = pager.pageInFromHelheim(rt.state.engine, queryOrNuids, {
    includeOneHopNeighbors,
    maxRestore,
  });
  rt.colanderStats = pager.getStatus(rt.state.engine);
  return res;
}

export function findCardByRef(world, ref) {
  const clean = String(ref ?? '').trim();
  if (!clean) return null;
  const direct = world.cards.get(clean);
  if (direct && !direct.deleted) return direct;
  const low = clean.toLowerCase();
  const folded = foldEntityName(clean);
  for (const card of world.cards.values()) {
    if (card.deleted || isColdStorageCard(card)) continue;
    if (
      card.nuid.toLowerCase() === low ||
      card.title.trim().toLowerCase() === low ||
      (folded && foldEntityName(card.title) === folded)
    ) {
      return card;
    }
  }
  const activeWorld = rt.state?.engine?.store?.getWorld?.('default');
  if (world === activeWorld && rt.colanderPager && rt.colanderPager.getStatus(rt.state.engine).coldCards > 0) {
    const paged = pageInVaultFromHelheim(clean, { includeOneHopNeighbors: true, maxRestore: 8 });
    if (paged.restoredNuids.length > 0) {
      for (const nuid of paged.restoredNuids) {
        const restored = world.cards.get(nuid);
        if (restored && !restored.deleted) {
          if (
            restored.nuid.toLowerCase() === low ||
            restored.title.trim().toLowerCase() === low ||
            (folded && foldEntityName(restored.title) === folded)
          ) {
            return restored;
          }
        }
      }
    }
  }
  return null;
}

export function makeUniqueLinkId(prefix = 'lnk') {
  const existing = rt.state?.engine?.store?.getWorld?.('default')?.links;
  let candidate;
  do {
    rt.linkUidCounter += 1;
    candidate = `${prefix}-${rt.linkUidCounter.toString(36)}`;
  } while (existing && existing.some((l) => l.id === candidate));
  return candidate;
}

export function hasDuplicateLink(world, srcNuid, tgtNuid, relType, direction, axis) {
  const relLow = String(relType ?? '').trim().toLowerCase();
  const normAxis = normalizeContainmentAxis(axis);
  return world.links.some(
    (l) =>
      l.sourceNuid === srcNuid &&
      l.targetNuid === tgtNuid &&
      String(l.relationshipType ?? '').trim().toLowerCase() === relLow &&
      (l.direction ?? (l.isBidirectional ? 'bidirectional' : 'forward')) === direction &&
      normalizeContainmentAxis(l.axis ?? 'associative') === normAxis,
  );
}

export function cardSourceDocsList(card) {
  const raw = String(card?.fields?.source_docs ?? card?.fields?.source_doc ?? '').trim();
  if (!raw) return [];
  return raw.split('|').map((s) => s.trim()).filter(Boolean);
}

export function mergeSourceDocsField(existingCard, sourceDoc) {
  const list = cardSourceDocsList(existingCard);
  const cleanDoc = String(sourceDoc ?? 'ingest').trim() || 'ingest';
  if (!list.includes(cleanDoc)) list.push(cleanDoc);
  return list.join(' | ');
}

export function appendAttributedEvidence(existingContent, evidence, sourceDoc, isNewDoc) {
  const cleanEvidence = String(evidence ?? '').trim();
  const cleanExisting = String(existingContent ?? '').trim();
  if (!cleanEvidence) return cleanExisting;
  const tag = sourceDoc && sourceDoc !== 'ingest' ? `[${sourceDoc}] ` : '';
  const labeled = tag && !cleanEvidence.startsWith(`[${sourceDoc}]`) ? `${tag}${cleanEvidence}` : cleanEvidence;
  if (!cleanExisting) return labeled;
  if (!isNewDoc && cleanExisting.includes(cleanEvidence.slice(0, 60))) return cleanExisting;
  if (cleanExisting.includes(cleanEvidence.slice(0, 60))) return cleanExisting;
  if (cleanExisting.length >= 1600) return cleanExisting;
  const parts = cleanExisting.split('\n\n').filter(Boolean);
  if (parts.length >= 4) return cleanExisting;
  return `${cleanExisting}\n\n${labeled}`.slice(0, 1750);
}

export function escapeWhisperAttr(raw, maxLen = 200) {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/"/g, "'")
    .trim()
    .slice(0, maxLen);
}

export function parseWhisperRecord(w) {
  const msg = String(w?.message ?? '');
  let kind = 'general';
  let term = '';
  let field = '';
  let fieldLabel = '';
  let fieldType = '';
  let templateId = '';
  let question = '';
  let contextProse = '';
  let frequency = 0;
  let source = '';
  let synsetId = '';
  let reason = '';
  let targetRef = '';
  let depth = 0;
  let linksTo = [];
  let examples = [];

  const lexMatch =
    /^\[LEXICAL_GAP\]\s*term="([^"]*)"(?:\s*\|\s*question="([^"]*)")?(?:\s*\|\s*context="([^"]*)")?(?:\s*\|\s*freq="(\d+)")?(?:\s*\|\s*source="([^"]*)")?/i.exec(
      msg,
    );
  const sigFieldMatch =
    /^\[SIG_FIELD\]\s*template="([^"]*)"\s*\|\s*field="([^"]*)"(?:\s*\|\s*label="([^"]*)")?(?:\s*\|\s*type="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?(?:\s*\|\s*links="([^"]*)")?(?:\s*\|\s*examples="([^"]*)")?/i.exec(
      msg,
    );
  const synMatch =
    /^\[SYNSET_GAP\]\s*synset="([^"]*)"\s*\|\s*field="([^"]*)"(?:\s*\|\s*reason="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const unlinkedMatch =
    /^\[UNLINKED\]\s*target="([^"]*)"(?:\s*\|\s*depth="(\d+)")?(?:\s*\|\s*links="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const tbdMatch = /^\[TBD_FIELD\]\s*field="([^"]*)"(?:\s*\|\s*question="([^"]*)")?/i.exec(msg);
  const contraMatch =
    /^\[CONTRADICTION\]\s*target="([^"]*)"(?:\s*\|\s*conflict="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(msg);
  const ymirMatch =
    /^\[YMIR\]\s*proposal="([^"]*)"(?:\s*\|\s*mode="([^"]*)")?(?:\s*\|\s*status="([^"]*)")?(?:\s*\|\s*version="([^"]*)")?(?:.*?\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const garMatch =
    /^\[GAR_ASK\]\s*tag="([^"]*)"(?:\s*\|\s*between="([^"]*)")?(?:\s*\|\s*sig="([^"]*)")?(?:\s*\|\s*gain="([^"]*)")?(?:\s*\|\s*question="([^"]*)")?/i.exec(
      msg,
    );
  const qsrcMatch = /\|\s*qsrc="([^"]*)"/i.exec(msg);

  if (lexMatch) {
    kind = 'lexical_gap';
    term = lexMatch[1] ?? '';
    question = lexMatch[2] ?? '';
    contextProse = lexMatch[3] ?? '';
    frequency = Number(lexMatch[4] ?? 0) || 0;
    source = lexMatch[5] ?? '';
  } else if (sigFieldMatch) {
    kind = 'missing_sig_field';
    templateId = sigFieldMatch[1] ?? '';
    field = sigFieldMatch[2] ?? '';
    fieldLabel = sigFieldMatch[3] ?? field;
    fieldType = sigFieldMatch[4] ?? 'text';
    question = sigFieldMatch[5] ?? '';
    linksTo = (sigFieldMatch[6] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    examples = (sigFieldMatch[7] ?? '').split(';').map((s) => s.trim()).filter(Boolean);
  } else if (synMatch) {
    kind = 'synset_enrichment';
    synsetId = synMatch[1] ?? '';
    field = synMatch[2] ?? 'definition';
    reason = synMatch[3] ?? '';
    question = synMatch[4] ?? '';
  } else if (unlinkedMatch) {
    kind = 'unlinked_mention';
    targetRef = unlinkedMatch[1] ?? '';
    term = targetRef;
    depth = Number(unlinkedMatch[2] ?? 0) || 0;
    linksTo = (unlinkedMatch[3] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    question = unlinkedMatch[4] ?? '';
  } else if (tbdMatch) {
    kind = 'tbd_field';
    field = tbdMatch[1] ?? '';
    question = tbdMatch[2] ?? '';
  } else if (contraMatch) {
    kind = 'contradiction';
    targetRef = contraMatch[1] ?? '';
    term = contraMatch[2] ?? targetRef;
    question = contraMatch[3] ?? '';
  } else if (ymirMatch) {
    kind = 'ymir_proposal';
    targetRef = ymirMatch[1] ?? '';
    term = `${ymirMatch[4] || 'v?'} (${ymirMatch[2] || 'propose_only'}/${ymirMatch[3] || 'pending'})`;
    source = 'ymir';
    question = ymirMatch[5] || msg;
  } else if (garMatch) {
    kind = 'gar_ask';
    targetRef = garMatch[1] ?? '';
    term = garMatch[1] ?? 'gar_clue';
    source = 'gar';
    question = garMatch[5] || msg;
  } else {
    question = msg;
  }

  const world = rt.state.engine.store.getWorld('default');
  const targetCard = w?.targetNuid ? world.cards.get(w.targetNuid) : undefined;
  let templateTitle = '';
  let fieldDescription = '';
  let cardSig = targetCard?.sig ?? null;

  if (targetCard && field && (kind === 'missing_sig_field' || kind === 'tbd_field')) {
    const ownerTpl = templateId || targetCard.templateId || targetCard.sig;
    const tplObj = getTemplateById(ownerTpl) ?? getDefaultTemplateForSig(targetCard.sig);
    templateId = templateId || tplObj?.id || targetCard.sig;
    templateTitle = tplObj?.title ?? templateId;
    const resolved = resolveTemplateField(ownerTpl, field);
    if (resolved) {
      fieldLabel = fieldLabel || resolved.field.label;
      fieldType = fieldType || resolved.field.type;
      fieldDescription = resolved.field.description ?? '';
      if (linksTo.length === 0 && resolved.field.links_to?.length) {
        linksTo = [...resolved.field.links_to];
      }
      if (examples.length === 0 && resolved.field.examples?.length) {
        examples = resolved.field.examples.slice(0, 3);
      }
      if (!question && resolved.field.questions?.length) {
        question = resolved.field.questions[0];
      }
    }
  }

  let synsetLemma = '';
  let synsetPos = '';
  let synsetSig = '';
  if (kind === 'synset_enrichment' && synsetId) {
    const syn = getDefaultYggdrasilLexicon().getSynset(synsetId);
    if (syn) {
      synsetLemma = syn.lemma;
      synsetPos = syn.pos;
      synsetSig = syn.sig;
      term = syn.lemma;
      contextProse = syn.gloss;
    } else {
      term = synsetId;
    }
  }

  return {
    id: w.id,
    kind,
    term,
    field,
    fieldLabel: fieldLabel || field,
    fieldType: fieldType || 'text',
    templateId,
    templateTitle,
    fieldDescription,
    question,
    contextProse,
    frequency,
    source,
    synsetId,
    synsetPos,
    synsetSig,
    reason,
    targetRef,
    depth,
    linksTo,
    examples,
    cardSig,
    targetNuid: w.targetNuid ?? null,
    targetTitle: targetCard?.title ?? (synsetLemma || null),
    actor: w.actor,
    tick: w.tick,
    dismissed: Boolean(w.dismissed),
    questionSource: qsrcMatch?.[1] || 'catalog',
    message: msg,
    stagedProposal: rt.state.stagedWhisperProposals.get(w.id) ?? null,
  };
}

export function getActiveParsedWhispers() {
  const raw = rt.state.engine.queries.whispers.list({ includeDismissed: false });
  return raw.map(parseWhisperRecord).reverse();
}

export function currentDbUsage(world = rt.state.engine.store.getWorld('default')) {
  let cards = 0;
  let provisionalCards = 0;
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    const isCold =
      String(c.fields?.cold_storage ?? '').trim().toLowerCase() === 'true' ||
      (c.tags ?? []).some((t) => String(t).toLowerCase() === 'cold-storage');
    if (isCold) continue;
    if (isProvisionalCoinedCard(c)) {
      provisionalCards += 1;
      continue;
    }
    cards += 1;
  }
  let whispers = 0;
  for (const w of world.whispers.values()) {
    if (w && !w.dismissed) whispers += 1;
  }
  const links = world.links.length;
  const synsets = getDefaultYggdrasilLexicon().size;
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
  return { cards, provisionalCards, synsets, links, whispers, heapUsedMb };
}
