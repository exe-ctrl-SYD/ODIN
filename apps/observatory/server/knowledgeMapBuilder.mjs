// @target: /apps/observatory/server/knowledgeMapBuilder.mjs | @lang: javascript
// @intent: Constellation Knowledge Map builder, semantic clustering, bridge detection, and paginated taxonomy tree.
import {
  ALL_RECOGNIZED_SIGILS,
  ODIN_EPISTEMIC_ROLE_META,
  analyzeCognitiveNodeRole,
  compareCodeUnit,
  computeCognitiveBspTiling,
  discoverSynthesizableClusters,
  formatConceptId,
  getCategoryForSig,
  getDefaultTemplateForSig,
  getDefaultYggdrasilLexicon,
  getTemplateById,
  isProvisionalCoinedCard,
  listTemplateFields,
  resolveTemplateField,
} from '../../../packages/core/dist/index.js';
import {
  getLoopbackLmMutexStatus,
  synthesizeCognitiveThesisFromCluster,
} from '../../../packages/linguistics/dist/index.js';
import { listSourceBoxes } from '../sourceBoxes.mjs';
import { ROOT_ANCHOR_NUID } from './httpUtils.mjs';
import {
  nodeRoleCache,
  resolveActiveDomainPack,
  rt,
} from './runtimeState.mjs';
import {
  cardHasTbd,
  getActiveParsedWhispers,
  isAuthorObserver,
} from './vaultSession.mjs';
export function buildKnowledgeMapPayload({
  observer = 'creator:odin',
  role = 'creator',
  scope = 'unified',
  includeWhispers = true,
  includeMeronyms = true,
  includeSynonyms = false,
  maxNodes = 0,
  expandCluster = '',
  clusterLimit = 250,
} = {}) {
  const world = rt.state.engine.store.getWorld('default');
  const lexicon = getDefaultYggdrasilLexicon();
  const cleanScope = ['unified', 'vault', 'lexicon'].includes(scope) ? scope : 'unified';
  const cleanMaxNodes = Math.max(0, Math.min(20000, Math.floor(Number(maxNodes) || 0)));
  const cleanExpandCluster = String(expandCluster || '').trim();
  const cleanClusterLimit = Math.max(20, Math.min(600, Math.floor(Number(clusterLimit) || 250)));
  const kmCacheKey = [
    rt.activeWorkspaceId,
    rt.sessionEpoch,
    cleanScope,
    observer,
    role,
    includeWhispers ? 1 : 0,
    includeMeronyms ? 1 : 0,
    includeSynonyms ? 1 : 0,
    cleanMaxNodes,
    cleanExpandCluster,
    cleanClusterLimit,
    world.tick,
    rt.state.engine.queries.canonicalHash(),
    lexicon.size,
    world.whispers.size,
    rt.state.stagedSynthesisProposals.size,
    rt.state.passiveSynthesisMode ?? 'manual',
    resolveActiveDomainPack(),
  ].join('|');
  if (rt.cachedKnowledgeMap.key === kmCacheKey && rt.cachedKnowledgeMap.payload) {
    return {
      ...rt.cachedKnowledgeMap.payload,
      lmMutex: getLoopbackLmMutexStatus(),
    };
  }
  const activeDomainPack = resolveActiveDomainPack();
  const authorClearance = isAuthorObserver(observer, role);
  const shadowEnabled = Boolean(world.settings.shadowEnabled);

  const visibleCards = rt.state.engine.queries.card.list({ observer, role, actingForCreator: role === 'creator' });
  const visibleNuidSet = new Set(visibleCards.map((c) => c.nuid));
  const synsets = lexicon.listSynsets();
  const synsetById = new Map(synsets.map((s) => [s.id, s]));
  const synsetByConceptNuid = new Map();
  for (const s of synsets) {
    synsetByConceptNuid.set(formatConceptId(s.lemma, 1).toLowerCase(), s);
  }

  const nodeMap = new Map();
  const synsetIdToNodeId = new Map();

  const sigMetaFor = (rawSig, cardFields = null) => {
    const sig = String(rawSig || 'CPT').trim().toUpperCase();
    const info = ALL_RECOGNIZED_SIGILS[sig];
    const resolvedPack = cardFields?.domain_pack === 'science' || cardFields?.domain_pack === 'world'
      ? cardFields.domain_pack
      : activeDomainPack;
    const category = cardFields?.domain_category
      || (resolvedPack === 'science'
        ? getCategoryForSig(sig, { domainPack: 'science' })
        : (info?.category ?? 'General Purpose'));
    return {
      sig,
      sigLabel: info?.label ?? sig,
      category,
    };
  };

  const computeCardCompleteness = (card) => {
    const sig = String(card.sig || 'CPT').trim().toUpperCase();
    const tpl =
      (card.templateId ? getTemplateById(card.templateId) : undefined) ?? getDefaultTemplateForSig(sig);
    if (!tpl) return { templateId: null, populatedFields: Object.keys(card.fields ?? {}).length, totalTemplateFields: 0, completenessPct: 0 };
    const fields = listTemplateFields(tpl.id, { includeShadow: shadowEnabled });
    if (fields.length === 0) return { templateId: tpl.id, populatedFields: Object.keys(card.fields ?? {}).length, totalTemplateFields: 0, completenessPct: 100 };
    const populatedPaths = new Set();
    for (const [k, v] of Object.entries(card.fields ?? {})) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string') {
        const trimmed = v.trim();
        if (!trimmed || /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]\.?$/i.test(trimmed)) continue;
      } else if (typeof v === 'object' && !Array.isArray(v) && v.kind === 'tbd') {
        continue;
      }
      const res = resolveTemplateField(tpl.id, k);
      if (res) populatedPaths.add(res.path);
    }
    const populatedCount = populatedPaths.size;
    return {
      templateId: tpl.id,
      populatedFields: populatedCount,
      totalTemplateFields: fields.length,
      completenessPct: Math.min(100, Math.round((populatedCount / fields.length) * 100)),
    };
  };

  const isStubSynset = (s) => {
    const g = String(s.gloss ?? '').trim();
    return (
      s.status === 'tbd' ||
      s.id.endsWith('.part') ||
      (s.tags ?? []).includes('auto-hypernym') ||
      /^Component\/phase of\b/i.test(g) ||
      /^Taxonomic category containing\b/i.test(g)
    );
  };

  const sourceBoxByNuid = new Map();
  const sourceBoxByDocKey = new Map();
  for (const card of visibleCards) {
    if (card.tags?.includes('source-box') || card.fields?.odin_container_kind === 'source_box') {
      sourceBoxByNuid.set(card.nuid, card);
      const docKey = String(card.fields?.source_doc ?? card.title ?? '').trim().toLowerCase();
      if (docKey) sourceBoxByDocKey.set(docKey, card);
    }
  }

  if (cleanScope === 'unified' || cleanScope === 'vault') {
    let cardOrder = 0;
    for (const card of visibleCards) {
      cardOrder += 1;
      const linkedSynId =
        typeof card.fields?.cpt_synset_id === 'string' && card.fields.cpt_synset_id.trim()
          ? card.fields.cpt_synset_id.trim().toLowerCase()
          : undefined;
      const linkedSyn =
        cleanScope === 'unified'
          ? (linkedSynId ? synsetById.get(linkedSynId) : undefined) ?? synsetByConceptNuid.get(card.nuid.toLowerCase())
          : undefined;
      const sigInfo = sigMetaFor(card.sig, card.fields);
      const comp = computeCardCompleteness(card);
      const kind = linkedSyn ? 'hybrid' : 'card';
      if (linkedSyn) {
        synsetIdToNodeId.set(linkedSyn.id, card.nuid);
      }
      const isSourceBox = sourceBoxByNuid.has(card.nuid);
      const parentBox = card.parentPlaceNuid ? sourceBoxByNuid.get(card.parentPlaceNuid) : undefined;
      const docBox = !parentBox && card.fields?.source_doc
        ? sourceBoxByDocKey.get(String(card.fields.source_doc).trim().toLowerCase())
        : undefined;
      const resolvedBox = isSourceBox ? card : (parentBox ?? docBox ?? null);
      nodeMap.set(card.nuid, {
        id: card.nuid,
        nuid: card.nuid,
        synsetId: linkedSyn?.id ?? null,
        label: card.title,
        kind,
        sig: sigInfo.sig,
        sigLabel: sigInfo.sigLabel,
        category: sigInfo.category,
        pos: linkedSyn?.pos ?? null,
        boundaryState: card.boundary?.state ?? 'open',
        clearance: card.boundary?.clearance ?? 'public',
        summary: String(card.content || linkedSyn?.gloss || '').replace(/\s+/g, ' ').trim().slice(0, 220),
        tags: [...(card.tags ?? [])],
        templateId: comp.templateId,
        populatedFields: comp.populatedFields,
        totalTemplateFields: comp.totalTemplateFields,
        completenessPct: comp.completenessPct,
        isStub: linkedSyn ? isStubSynset(linkedSyn) : false,
        isProvisional: isProvisionalCoinedCard(card),
        provisionalScore: isProvisionalCoinedCard(card) ? Math.max(1, Math.trunc(Number(card.fields?.provisional_score ?? 1))) : 0,
        hasTbd: cardHasTbd(card),
        hypernymId: linkedSyn?.hypernymId ?? null,
        meronymCount: linkedSyn?.meronymPartIds?.length ?? 0,
        parentPlaceNuid: card.parentPlaceNuid ?? null,
        isSourceBox,
        sourceBoxNuid: resolvedBox?.nuid ?? null,
        sourceBoxLabel: resolvedBox?.title ?? null,
        whisperCount: 0,
        whisperSummaries: [],
        degree: 0,
        createdOrder: cardOrder,
      });
    }
  }

  if (cleanScope === 'unified' || cleanScope === 'lexicon') {
    for (const syn of synsets) {
      if (synsetIdToNodeId.has(syn.id)) continue;
      const sigInfo = sigMetaFor(syn.sig);
      const stub = isStubSynset(syn);
      const hasMero = (syn.meronymPartIds?.length ?? 0) > 0;
      const compPct = stub ? 25 : hasMero || syn.hypernymId === null ? 100 : 75;
      synsetIdToNodeId.set(syn.id, syn.id);
      nodeMap.set(syn.id, {
        id: syn.id,
        nuid: null,
        synsetId: syn.id,
        label: syn.lemma.replace(/_/g, ' '),
        kind: 'synset',
        sig: sigInfo.sig,
        sigLabel: sigInfo.sigLabel,
        category: sigInfo.category,
        pos: syn.pos,
        boundaryState: 'abstract',
        clearance: 'public',
        summary: String(syn.gloss ?? '').slice(0, 220),
        tags: [...(syn.tags ?? [])],
        templateId: 'yggdrasil-lexical-node',
        populatedFields: stub ? 2 : hasMero ? 5 : 4,
        totalTemplateFields: 5,
        completenessPct: compPct,
        isStub: stub,
        hasTbd: stub,
        hypernymId: syn.hypernymId ?? null,
        meronymCount: syn.meronymPartIds?.length ?? 0,
        whisperCount: 0,
        whisperSummaries: [],
        degree: 0,
      });
    }
  }

  const edges = [];
  const edgeSeen = new Set();
  const pushEdge = (edge) => {
    if (!edge.source || !edge.target || edge.source === edge.target) return;
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) return;
    const key = `${edge.source}::${edge.target}::${edge.relation}::${edge.kind}`;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    edges.push({
      id: edge.id ?? `km-${edges.length + 1}`,
      source: edge.source,
      target: edge.target,
      kind: edge.kind,
      axis: edge.axis || 'associative',
      direction: edge.direction || 'forward',
      relation: edge.relation || 'relates_to',
      isSecret: Boolean(edge.isSecret),
    });
  };

  if (cleanScope === 'unified' || cleanScope === 'vault') {
    for (const l of world.links) {
      if (l.isSecret && !authorClearance) continue;
      const srcCard = world.cards.get(l.sourceNuid);
      const tgtCard = world.cards.get(l.targetNuid);
      if (srcCard?.deleted || tgtCard?.deleted) continue;
      if (!authorClearance && (!visibleNuidSet.has(l.sourceNuid) || !visibleNuidSet.has(l.targetNuid))) continue;
      pushEdge({
        id: l.id,
        source: l.sourceNuid,
        target: l.targetNuid,
        kind: 'vault_link',
        axis: l.axis ?? 'associative',
        direction: l.direction ?? (l.isBidirectional ? 'bidirectional' : 'forward'),
        relation: l.relationshipType || 'relates_to',
        isSecret: Boolean(l.isSecret),
      });
    }
  }

  if (cleanScope === 'unified' || cleanScope === 'lexicon') {
    for (const syn of synsets) {
      const srcId = synsetIdToNodeId.get(syn.id) ?? syn.id;
      if (syn.hypernymId) {
        const tgtId = synsetIdToNodeId.get(syn.hypernymId) ?? syn.hypernymId;
        pushEdge({
          source: srcId,
          target: tgtId,
          kind: 'hypernym',
          axis: 'taxonomic',
          direction: 'forward',
          relation: 'is_a',
        });
      }
      if (includeMeronyms) {
        for (const partId of syn.meronymPartIds ?? []) {
          const tgtId = synsetIdToNodeId.get(partId) ?? partId;
          pushEdge({
            source: srcId,
            target: tgtId,
            kind: 'meronym',
            axis: 'compositional',
            direction: 'forward',
            relation: 'has_part',
          });
        }
      }
      if (includeSynonyms) {
        for (const synWord of syn.synonyms ?? []) {
          const hit = lexicon.lookupSynsetsForWord(synWord, syn.pos)[0];
          if (hit && hit.id !== syn.id && syn.id < hit.id) {
            const tgtId = synsetIdToNodeId.get(hit.id) ?? hit.id;
            pushEdge({
              source: srcId,
              target: tgtId,
              kind: 'synonym',
              axis: 'associative',
              direction: 'bidirectional',
              relation: 'synonym_of',
            });
          }
        }
      }
    }
  }

  if (includeWhispers) {
    const activeWhispers = getActiveParsedWhispers();
    const frontierCandidates = [];
    for (const w of activeWhispers) {
      if (w.targetNuid && !visibleNuidSet.has(w.targetNuid) && !authorClearance) {
        continue;
      }
      let attachedNode = null;
      if (w.targetNuid && nodeMap.has(w.targetNuid)) {
        attachedNode = nodeMap.get(w.targetNuid);
      } else if (w.synsetId) {
        const mappedId = synsetIdToNodeId.get(w.synsetId) ?? w.synsetId;
        if (nodeMap.has(mappedId)) attachedNode = nodeMap.get(mappedId);
      }

      if (attachedNode && (w.kind === 'missing_sig_field' || w.kind === 'tbd_field' || w.kind === 'synset_enrichment')) {
        attachedNode.whisperCount += 1;
        if (attachedNode.whisperSummaries.length < 5) {
          attachedNode.whisperSummaries.push({
            id: w.id,
            kind: w.kind,
            field: w.fieldLabel || w.field,
            question: w.question,
            staged: Boolean(w.stagedProposal),
          });
        }
      } else if (w.kind === 'unlinked_mention' || w.kind === 'lexical_gap') {
        frontierCandidates.push(w);
      }
    }

    frontierCandidates.sort((a, b) => {
      const scoreA = (a.kind === 'unlinked_mention' ? 1000 : 0) + (a.frequency || 0);
      const scoreB = (b.kind === 'unlinked_mention' ? 1000 : 0) + (b.frequency || 0);
      return scoreB - scoreA;
    });

    const lemmaToNodeId = new Map();
    for (const syn of synsets) {
      if (!lemmaToNodeId.has(syn.lemma.toLowerCase())) {
        lemmaToNodeId.set(syn.lemma.toLowerCase(), synsetIdToNodeId.get(syn.id) ?? syn.id);
      }
    }

    for (const fw of frontierCandidates.slice(0, 24)) {
      const fSigInfo = sigMetaFor(fw.linksTo?.[0] || 'CPT');
      const fId = fw.id;
      if (nodeMap.has(fId)) continue;
      const label = fw.targetRef || fw.term || fw.id;
      nodeMap.set(fId, {
        id: fId,
        nuid: null,
        synsetId: null,
        whisperId: fw.id,
        whisperKind: fw.kind,
        label,
        kind: 'frontier',
        sig: fSigInfo.sig,
        sigLabel: fSigInfo.sigLabel,
        category: fSigInfo.category,
        pos: null,
        boundaryState: 'open',
        clearance: 'public',
        summary: fw.question || fw.contextProse || 'Epistemic frontier gap awaiting exploration',
        tags: [fw.kind, fw.source || 'whisper'].filter(Boolean),
        templateId: null,
        populatedFields: 0,
        totalTemplateFields: 0,
        completenessPct: 0,
        isStub: true,
        hasTbd: true,
        frequency: fw.frequency || 0,
        hypernymId: null,
        meronymCount: 0,
        whisperCount: 1,
        whisperSummaries: [
          {
            id: fw.id,
            kind: fw.kind,
            field: fw.term || fw.targetRef,
            question: fw.question,
            staged: Boolean(fw.stagedProposal),
          },
        ],
        degree: 0,
      });

      if (fw.targetNuid && nodeMap.has(fw.targetNuid)) {
        pushEdge({
          source: fw.targetNuid,
          target: fId,
          kind: 'whisper_link',
          axis: 'scope',
          direction: 'forward',
          relation: fw.kind === 'unlinked_mention' ? 'mentions_missing' : 'lexical_gap',
        });
      } else {
        const ctxMatch = /^(?:Seed|Card)\s+"([^"]+)"/i.exec(fw.contextProse || '');
        const candidateSeedId = ctxMatch?.[1] ? lemmaToNodeId.get(ctxMatch[1].trim().toLowerCase()) : null;
        const anchorId =
          (candidateSeedId && nodeMap.has(candidateSeedId) ? candidateSeedId : null) ??
          (synsetIdToNodeId.has('entity.n.01') && nodeMap.has(synsetIdToNodeId.get('entity.n.01'))
            ? synsetIdToNodeId.get('entity.n.01')
            : visibleCards[0]?.nuid && nodeMap.has(visibleCards[0].nuid)
              ? visibleCards[0].nuid
              : null);
        if (anchorId) {
          pushEdge({
            source: anchorId,
            target: fId,
            kind: 'whisper_link',
            axis: 'scope',
            direction: 'forward',
            relation: fw.frequency ? `gap_x${fw.frequency}` : 'epistemic_gap',
          });
        }
      }
    }
  }

  for (const e of edges) {
    const s = nodeMap.get(e.source);
    const t = nodeMap.get(e.target);
    if (s) s.degree += 1;
    if (t) t.degree += 1;
  }

  let workingNodes = Array.from(nodeMap.values());
  let workingEdges = edges;

  // 1. Precompute cycle-safe, hierarchical, leaf-paginated Taxonomy Tree for Yggdrasil Sunburst lens
  const paginateTreeChildren = (rawChildren, groupPrefix, maxDirect = 20, maxPerBucket = 16) => {
    if (!Array.isArray(rawChildren) || rawChildren.length <= maxDirect) {
      return rawChildren ?? [];
    }
    const ranked = rawChildren
      .slice()
      .sort(
        (a, b) =>
          (b.leafWeight - a.leafWeight) ||
          ((b.whisperCount || 0) - (a.whisperCount || 0)) ||
          compareCodeUnit(a.label, b.label),
      );
    const keepDirect = Math.min(14, maxDirect);
    const direct = ranked.slice(0, keepDirect);
    const rest = ranked.slice(keepDirect).sort((a, b) => compareCodeUnit(a.label, b.label));

    const bucketCount = Math.min(6, Math.max(2, Math.ceil(rest.length / maxPerBucket)));
    const chunkSize = Math.ceil(rest.length / bucketCount);
    const buckets = [];
    for (let bi = 0; bi < rest.length; bi += chunkSize) {
      const slice = rest.slice(bi, bi + chunkSize);
      if (slice.length === 0) continue;
      const firstCh = (slice[0].label || '#').slice(0, 2).toUpperCase();
      const lastCh = (slice[slice.length - 1].label || '#').slice(0, 2).toUpperCase();
      const rangeLabel = firstCh === lastCh ? `${firstCh} (${slice.length})` : `${firstCh}–${lastCh} (${slice.length})`;
      const nestedChildren =
        slice.length > maxDirect
          ? paginateTreeChildren(slice, `${groupPrefix}:b${buckets.length}`, maxDirect, maxPerBucket)
          : slice;
      buckets.push({
        id: `${groupPrefix}:b${buckets.length}`,
        nodeId: null,
        label: rangeLabel,
        sig: slice[0].sig || 'CPT',
        category: slice[0].category || 'General Purpose',
        pos: null,
        kind: 'group',
        isStub: false,
        whisperCount: slice.reduce((acc, item) => acc + (item.whisperCount || 0), 0),
        completenessPct: Math.round(
          slice.reduce((acc, item) => acc + (item.completenessPct ?? 100), 0) / Math.max(1, slice.length),
        ),
        meronymCount: 0,
        leafWeight: slice.reduce((acc, item) => acc + Math.max(1, item.leafWeight || 1), 0),
        children: nestedChildren,
      });
    }
    return [...direct, ...buckets];
  };

  const SWARM_STOPWORDS = new Set([
    'with', 'that', 'this', 'from', 'into', 'each', 'have', 'also', 'they', 'their', 'them',
    'which', 'when', 'where', 'what', 'your', 'more', 'than', 'some', 'such', 'only', 'very',
    'most', 'between', 'during', 'through', 'about', 'after', 'before', 'under', 'over',
    'other', 'these', 'those', 'there', 'here', 'many', 'much', 'used', 'using', 'uses',
    'form', 'forms', 'part', 'parts', 'type', 'types', 'describe', 'identify', 'explain',
    'structure', 'structures', 'system', 'systems', 'process', 'processes', 'function',
    'functions', 'include', 'includes', 'including', 'involve', 'involves', 'component',
    'components', 'element', 'elements', 'factor', 'factors', 'level', 'levels', 'rate',
    'rates', 'body', 'bodies', 'area', 'areas', 'region', 'regions', 'surface', 'present',
    'presence', 'common', 'normal', 'general', 'specific', 'primary', 'major', 'small',
    'large', 'high', 'low', 'long', 'short', 'different', 'similar', 'several', 'various',
    'following', 'another', 'single', 'multiple', 'double', 'main', 'basic', 'key', 'well',
    'first', 'second', 'third', 'four', 'five', 'within', 'without', 'both', 'because',
    'however', 'while', 'usually', 'called', 'known', 'associated', 'related', 'general_purpose',
  ]);

  const assignClustersFastByCategory = (allNodes, allEdges) => {
    const groups = new Map();
    for (const n of allNodes) {
      let swId = 'swarm:cat:general';
      let label = n.category || 'General Purpose';
      let kind = 'category';
      let sourceBoxNuid = null;
      if (n.id === ROOT_ANCHOR_NUID || (n.kind === 'synset' && !n.hypernymId)) {
        swId = 'swarm:core';
        label = 'Core Anchors';
        kind = 'core';
      } else if (n.sourceBoxNuid && sourceBoxByNuid.has(n.sourceBoxNuid)) {
        sourceBoxNuid = n.sourceBoxNuid;
        swId = `swarm:box:${sourceBoxNuid}`;
        label = `Box: ${n.sourceBoxLabel || sourceBoxByNuid.get(sourceBoxNuid)?.title || sourceBoxNuid}`;
        kind = 'source_box';
      } else {
        const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'general';
        swId = `swarm:cat:${slug}`;
      }
      let grp = groups.get(swId);
      if (!grp) {
        grp = { id: swId, label, kind, sourceBoxNuid, members: [] };
        groups.set(swId, grp);
      }
      grp.members.push(n);
    }
    const list = Array.from(groups.values()).sort((a, b) => {
      if (a.id === 'swarm:core') return -1;
      if (b.id === 'swarm:core') return 1;
      if (a.kind === 'source_box' && b.kind !== 'source_box') return -1;
      if (b.kind === 'source_box' && a.kind !== 'source_box') return 1;
      return b.members.length - a.members.length || compareCodeUnit(a.label, b.label);
    });
    const goldenAngle = 2.399963229728653;
    const layoutClusters = [];
    let nonCoreIdx = 0;
    for (const grp of list) {
      const isCore = grp.id === 'swarm:core';
      const anchorX = isCore ? 0 : Math.cos(nonCoreIdx * goldenAngle) * (320 + Math.sqrt(nonCoreIdx + 1) * 260);
      const anchorY = isCore ? 0 : Math.sin(nonCoreIdx * goldenAngle) * (320 + Math.sqrt(nonCoreIdx + 1) * 260);
      if (!isCore) nonCoreIdx += 1;
      const wellRadius = isCore
        ? Math.max(96, Math.min(220, 60 + Math.sqrt(grp.members.length) * 14))
        : Math.max(70, Math.min(265, 42 + Math.sqrt(grp.members.length) * 13));
      let hubNode = grp.members[0];
      let connectedCount = 0;
      let orphanCountForCluster = 0;
      let whisperCount = 0;
      const sigCounts = new Map();
      const catCounts = new Map();
      for (const m of grp.members) {
        sigCounts.set(m.sig, (sigCounts.get(m.sig) ?? 0) + 1);
        catCounts.set(m.category, (catCounts.get(m.category) ?? 0) + 1);
        if ((m.degree || 0) > 0) connectedCount += 1;
        else orphanCountForCluster += 1;
        whisperCount += m.whisperCount || 0;
        if (grp.sourceBoxNuid && m.id === grp.sourceBoxNuid) {
          hubNode = m;
        } else if ((!grp.sourceBoxNuid || hubNode.id !== grp.sourceBoxNuid) && (m.degree || 0) > (hubNode.degree || 0)) {
          hubNode = m;
        }
      }
      let dominantCategory = 'General Purpose';
      let bestCat = -1;
      for (const [cat, cnt] of catCounts.entries()) {
        if (cnt > bestCat) { bestCat = cnt; dominantCategory = cat; }
      }
      let dominantSig = 'CPT';
      let bestSig = -1;
      for (const [sig, cnt] of sigCounts.entries()) {
        if (cnt > bestSig) { bestSig = cnt; dominantSig = sig; }
      }
      for (const m of grp.members) {
        m.swarmId = grp.id;
        m.swarmLabel = grp.label;
        m.anchorX = Math.round(anchorX * 10) / 10;
        m.anchorY = Math.round(anchorY * 10) / 10;
        m.wellRadius = Math.round(wellRadius);
        m.swarmRole = isCore ? 'anchor' : m.id === hubNode.id ? 'hub' : (m.degree || 0) === 0 && (m.hasTbd || m.isStub) ? 'fringe' : 'member';
      }
      layoutClusters.push({
        id: grp.id,
        label: grp.label,
        kind: grp.kind,
        ...(grp.sourceBoxNuid ? { sourceBoxNuid: grp.sourceBoxNuid } : {}),
        dominantSig,
        dominantCategory,
        anchorX: Math.round(anchorX * 10) / 10,
        anchorY: Math.round(anchorY * 10) / 10,
        wellRadius: Math.round(wellRadius),
        memberCount: grp.members.length,
        connectedCount,
        orphanCount: orphanCountForCluster,
        whisperCount,
        hubNodeId: hubNode?.id ?? null,
        hubLabel: hubNode?.label ?? grp.label,
      });
    }
    const bridgeMap = new Map();
    for (const e of allEdges) {
      const sSw = nodeMap.get(e.source)?.swarmId;
      const tSw = nodeMap.get(e.target)?.swarmId;
      if (!sSw || !tSw || sSw === tSw) continue;
      const [a, b] = sSw <= tSw ? [sSw, tSw] : [tSw, sSw];
      const key = `${a}::${b}`;
      let rec = bridgeMap.get(key);
      if (!rec) {
        rec = { sourceSwarmId: a, targetSwarmId: b, weight: 0, axisCounts: {}, sampleRelations: [] };
        bridgeMap.set(key, rec);
      }
      rec.weight += 1;
      rec.axisCounts[e.axis] = (rec.axisCounts[e.axis] ?? 0) + 1;
      if (rec.sampleRelations.length < 3 && !rec.sampleRelations.includes(e.relation)) rec.sampleRelations.push(e.relation);
    }
    const swarmBridges = Array.from(bridgeMap.values()).map((b) => {
      let dominantAxis = 'associative';
      let best = -1;
      for (const [ax, cnt] of Object.entries(b.axisCounts)) {
        if (cnt > best) { best = cnt; dominantAxis = ax; }
      }
      return { sourceSwarmId: b.sourceSwarmId, targetSwarmId: b.targetSwarmId, weight: b.weight, axis: dominantAxis, sampleRelations: b.sampleRelations };
    }).sort((a, b) => b.weight - a.weight).slice(0, 80);
    let orphanCount = 0;
    for (const n of allNodes) {
      if ((n.degree || 0) === 0) orphanCount += 1;
    }
    return { swarmClusters: layoutClusters, swarmBridges, orphanCount };
  };

  const computeSwarmClusters = (allNodes, allEdges) => {
    if (allNodes.length > 1500) {
      return assignClustersFastByCategory(allNodes, allEdges);
    }
    const extractTokens = (rawText, limit) => {
      const out = [];
      const matches = String(rawText || '').toLowerCase().match(/[a-z][a-z0-9_-]{3,}/g);
      if (!matches) return out;
      for (const tok of matches) {
        if (SWARM_STOPWORDS.has(tok) || /^\d+$/.test(tok)) continue;
        if (!out.includes(tok)) {
          out.push(tok);
          if (out.length >= limit) break;
        }
      }
      return out;
    };

    const nodeTokens = new Map();
    const df = new Map();
    for (const n of allNodes) {
      const titleToks = extractTokens(n.label, 4);
      const sumToks = extractTokens(n.summary, 6);
      nodeTokens.set(n.id, { titleToks, sumToks });
      const seen = new Set([...titleToks, ...sumToks]);
      for (const tok of seen) {
        df.set(tok, (df.get(tok) ?? 0) + 1);
      }
    }

    const normalizeTopicToken = (tok) => {
      if (
        tok.length >= 5 &&
        tok.endsWith('s') &&
        !tok.endsWith('ss') &&
        !tok.endsWith('us') &&
        !tok.endsWith('is')
      ) {
        const sing = tok.slice(0, -1);
        if (df.has(sing)) return sing;
      }
      return tok;
    };

    const foldedDf = new Map();
    for (const [tok, count] of df.entries()) {
      const norm = normalizeTopicToken(tok);
      foldedDf.set(norm, (foldedDf.get(norm) ?? 0) + count);
    }

    const minDf = Math.min(4, Math.max(2, Math.floor(allNodes.length / 25)));
    const maxDf = Math.max(40, Math.floor(allNodes.length * 0.22));
    const candidateTopics = Array.from(foldedDf.entries())
      .filter(([, cnt]) => cnt >= minDf && cnt <= maxDf)
      .sort((a, b) => b[1] - a[1] || compareCodeUnit(a[0], b[0]))
      .slice(0, 32)
      .map(([tok]) => tok);
    const topicSet = new Set(candidateTopics);

    const assignedSwarm = new Map();
    const assignedRole = new Map();
    const unassigned = [];

    for (const n of allNodes) {
      if (n.id === ROOT_ANCHOR_NUID || (n.kind === 'synset' && !n.hypernymId)) {
        assignedSwarm.set(n.id, 'swarm:core');
        assignedRole.set(n.id, 'anchor');
        continue;
      }
      if (n.sourceBoxNuid && sourceBoxByNuid.has(n.sourceBoxNuid)) {
        assignedSwarm.set(n.id, `swarm:box:${n.sourceBoxNuid}`);
        if (n.id === n.sourceBoxNuid) assignedRole.set(n.id, 'hub');
        continue;
      }
      const { titleToks, sumToks } = nodeTokens.get(n.id) ?? { titleToks: [], sumToks: [] };
      const scoreByTopic = new Map();
      for (const t of titleToks) {
        const norm = normalizeTopicToken(t);
        if (topicSet.has(norm)) scoreByTopic.set(norm, (scoreByTopic.get(norm) ?? 0) + 3);
      }
      for (const t of sumToks) {
        const norm = normalizeTopicToken(t);
        if (topicSet.has(norm)) scoreByTopic.set(norm, (scoreByTopic.get(norm) ?? 0) + 1);
      }

      let bestTopic = null;
      let bestScore = -1;
      let bestDf = Infinity;
      for (const [topic, sc] of scoreByTopic.entries()) {
        const tDf = foldedDf.get(topic) ?? Infinity;
        if (
          sc > bestScore ||
          (sc === bestScore && tDf < bestDf) ||
          (sc === bestScore && tDf === bestDf && bestTopic !== null && compareCodeUnit(topic, bestTopic) < 0)
        ) {
          bestTopic = topic;
          bestScore = sc;
          bestDf = tDf;
        }
      }

      if (bestTopic) {
        assignedSwarm.set(n.id, `swarm:topic:${bestTopic}`);
      } else {
        unassigned.push(n);
      }
    }

    if (unassigned.length > 0 && allEdges.length > 0) {
      const adjSwarms = new Map();
      for (const e of allEdges) {
        const sSwarm = assignedSwarm.get(e.source);
        const tSwarm = assignedSwarm.get(e.target);
        if (sSwarm && sSwarm.startsWith('swarm:topic:')) {
          let list = adjSwarms.get(e.target);
          if (!list) { list = []; adjSwarms.set(e.target, list); }
          list.push(sSwarm);
        }
        if (tSwarm && tSwarm.startsWith('swarm:topic:')) {
          let list = adjSwarms.get(e.source);
          if (!list) { list = []; adjSwarms.set(e.source, list); }
          list.push(tSwarm);
        }
      }
      for (const n of unassigned) {
        const votes = adjSwarms.get(n.id);
        if (votes && votes.length > 0) {
          const counts = new Map();
          for (const sw of votes) counts.set(sw, (counts.get(sw) ?? 0) + 1);
          let win = votes[0];
          let winCount = 0;
          for (const [sw, cnt] of counts.entries()) {
            if (cnt > winCount || (cnt === winCount && compareCodeUnit(sw, win) < 0)) {
              win = sw;
              winCount = cnt;
            }
          }
          assignedSwarm.set(n.id, win);
        } else {
          assignedSwarm.set(n.id, `swarm:sig:${n.sig || 'CPT'}`);
        }
      }
    } else {
      for (const n of unassigned) {
        assignedSwarm.set(n.id, `swarm:sig:${n.sig || 'CPT'}`);
      }
    }

    const groups = new Map();
    for (const n of allNodes) {
      const swId = assignedSwarm.get(n.id) || `swarm:sig:${n.sig || 'CPT'}`;
      let members = groups.get(swId);
      if (!members) { members = []; groups.set(swId, members); }
      members.push(n);
    }

    const boxGroups = [];
    const topicGroups = [];
    const fallbackGroups = [];
    let coreGroup = null;
    for (const [swId, members] of groups.entries()) {
      if (swId === 'swarm:core') coreGroup = { id: swId, members };
      else if (swId.startsWith('swarm:box:')) boxGroups.push({ id: swId, members });
      else if (swId.startsWith('swarm:topic:')) topicGroups.push({ id: swId, members });
      else fallbackGroups.push({ id: swId, members });
    }
    boxGroups.sort((a, b) => b.members.length - a.members.length || compareCodeUnit(a.id, b.id));
    topicGroups.sort((a, b) => b.members.length - a.members.length || compareCodeUnit(a.id, b.id));
    fallbackGroups.sort((a, b) => b.members.length - a.members.length || compareCodeUnit(a.id, b.id));

    const layoutClusters = [];
    const pushCluster = (swId, members, anchorX, anchorY) => {
      const isSourceBoxCluster = swId.startsWith('swarm:box:');
      const wellRadius =
        swId === 'swarm:core'
          ? Math.max(96, Math.min(220, 60 + Math.sqrt(members.length) * 14))
          : isSourceBoxCluster
            ? Math.max(105, Math.min(290, 56 + Math.sqrt(members.length) * 14))
            : Math.max(70, Math.min(265, 42 + Math.sqrt(members.length) * 13));

      let label = 'Core Anchors';
      let sourceBoxNuid = null;
      if (isSourceBoxCluster) {
        sourceBoxNuid = swId.slice('swarm:box:'.length);
        const boxCard = sourceBoxByNuid.get(sourceBoxNuid);
        label = `Box: ${boxCard?.title || members[0]?.sourceBoxLabel || sourceBoxNuid}`;
      } else if (swId.startsWith('swarm:topic:')) {
        const rawTopic = swId.slice('swarm:topic:'.length);
        label = rawTopic.charAt(0).toUpperCase() + rawTopic.slice(1);
      } else if (swId.startsWith('swarm:sig:')) {
        const rawSig = swId.slice('swarm:sig:'.length);
        label = `${rawSig} • ${sigMetaFor(rawSig).sigLabel}`;
      }

      let hubNode = members[0];
      const catCounts = new Map();
      const sigCounts = new Map();
      let connectedCount = 0;
      let orphanCountForCluster = 0;
      let whisperCount = 0;

      for (const m of members) {
        catCounts.set(m.category, (catCounts.get(m.category) ?? 0) + 1);
        sigCounts.set(m.sig, (sigCounts.get(m.sig) ?? 0) + 1);
        if ((m.degree || 0) > 0) connectedCount += 1;
        else orphanCountForCluster += 1;
        whisperCount += m.whisperCount || 0;
        if (sourceBoxNuid && m.id === sourceBoxNuid) {
          hubNode = m;
        } else if (
          (!sourceBoxNuid || hubNode.id !== sourceBoxNuid) &&
          ((m.degree || 0) > (hubNode.degree || 0) ||
            ((m.degree || 0) === (hubNode.degree || 0) &&
              (m.label.length < hubNode.label.length ||
                (m.label.length === hubNode.label.length && compareCodeUnit(m.id, hubNode.id) < 0))))
        ) {
          hubNode = m;
        }
      }

      let dominantCategory = 'General Purpose';
      let bestCat = -1;
      for (const [cat, cnt] of catCounts.entries()) {
        if (cnt > bestCat) { bestCat = cnt; dominantCategory = cat; }
      }
      let dominantSig = 'CPT';
      let bestSig = -1;
      for (const [sig, cnt] of sigCounts.entries()) {
        if (cnt > bestSig) { bestSig = cnt; dominantSig = sig; }
      }

      for (const m of members) {
        m.swarmId = swId;
        m.swarmLabel = label;
        m.anchorX = anchorX;
        m.anchorY = anchorY;
        m.wellRadius = wellRadius;
        if (assignedRole.get(m.id) === 'anchor') {
          m.swarmRole = 'anchor';
        } else if (m.id === hubNode.id) {
          m.swarmRole = 'hub';
        } else if ((m.degree || 0) === 0 && (m.hasTbd || m.isStub)) {
          m.swarmRole = 'fringe';
        } else {
          m.swarmRole = 'member';
        }
      }

      layoutClusters.push({
        id: swId,
        label,
        kind: swId === 'swarm:core' ? 'core' : isSourceBoxCluster ? 'source_box' : swId.startsWith('swarm:topic:') ? 'topic' : 'sig',
        ...(sourceBoxNuid ? { sourceBoxNuid } : {}),
        dominantSig,
        dominantCategory,
        anchorX: Math.round(anchorX * 10) / 10,
        anchorY: Math.round(anchorY * 10) / 10,
        wellRadius: Math.round(wellRadius),
        memberCount: members.length,
        connectedCount,
        orphanCount: orphanCountForCluster,
        whisperCount,
        hubNodeId: hubNode?.id ?? null,
        hubLabel: hubNode?.label ?? label,
      });
    };

    if (coreGroup) {
      pushCluster(coreGroup.id, coreGroup.members, 0, 0);
    }
    let maxBoxRadius = boxGroups.length > 0 ? 440 : 0;
    const goldenAngle = 2.399963229728653;
    boxGroups.forEach((grp, idx) => {
      const ang = (idx / Math.max(1, boxGroups.length)) * Math.PI * 2 + 0.35;
      const r = boxGroups.length === 1 ? 410 : 400 + Math.sqrt(idx + 1) * 260;
      if (r > maxBoxRadius) maxBoxRadius = r;
      pushCluster(grp.id, grp.members, Math.cos(ang) * r, Math.sin(ang) * r);
    });
    let maxTopicRadius = maxBoxRadius > 0 ? maxBoxRadius + 240 : 380;
    topicGroups.forEach((grp, idx) => {
      const ang = idx * goldenAngle;
      const r = (maxBoxRadius > 0 ? maxBoxRadius + 280 : 420) + Math.sqrt(idx + 1) * 300;
      if (r > maxTopicRadius) maxTopicRadius = r;
      pushCluster(grp.id, grp.members, Math.cos(ang) * r, Math.sin(ang) * r);
    });
    fallbackGroups.forEach((grp, idx) => {
      const ang = (idx + 0.5) * goldenAngle;
      const r = maxTopicRadius + 340 + Math.sqrt(idx + 1) * 210;
      pushCluster(grp.id, grp.members, Math.cos(ang) * r, Math.sin(ang) * r);
    });

    layoutClusters.sort((a, b) => b.memberCount - a.memberCount || compareCodeUnit(a.label, b.label));

    const bridgeMap = new Map();
    for (const e of allEdges) {
      const sNode = nodeMap.get(e.source);
      const tNode = nodeMap.get(e.target);
      const sSw = sNode?.swarmId;
      const tSw = tNode?.swarmId;
      if (!sSw || !tSw || sSw === tSw) continue;
      const [a, b] = sSw <= tSw ? [sSw, tSw] : [tSw, sSw];
      const key = `${a}::${b}`;
      let rec = bridgeMap.get(key);
      if (!rec) {
        rec = { sourceSwarmId: a, targetSwarmId: b, weight: 0, axisCounts: {}, sampleRelations: [] };
        bridgeMap.set(key, rec);
      }
      rec.weight += 1;
      rec.axisCounts[e.axis] = (rec.axisCounts[e.axis] ?? 0) + 1;
      if (rec.sampleRelations.length < 3 && !rec.sampleRelations.includes(e.relation)) {
        rec.sampleRelations.push(e.relation);
      }
    }
    const swarmBridges = Array.from(bridgeMap.values())
      .map((b) => {
        let dominantAxis = 'associative';
        let best = -1;
        for (const [ax, cnt] of Object.entries(b.axisCounts)) {
          if (cnt > best) { best = cnt; dominantAxis = ax; }
        }
        return {
          sourceSwarmId: b.sourceSwarmId,
          targetSwarmId: b.targetSwarmId,
          weight: b.weight,
          axis: dominantAxis,
          sampleRelations: b.sampleRelations,
        };
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 80);

    let orphanCount = 0;
    for (const n of allNodes) {
      if ((n.degree || 0) === 0) orphanCount += 1;
    }

    return { swarmClusters: layoutClusters, swarmBridges, orphanCount };
  };

  const enrichRolesForSlice = (targetNodes) => {
    if (nodeRoleCache.size > 25_000) nodeRoleCache.clear();
    for (const n of targetNodes) {
      if (n.epistemicRole) continue;
      if (n.kind === 'frontier') {
        const eRole = n.whisperKind === 'contradiction' ? 'dialectical_tension' : 'epistemic_question';
        const rMeta = ODIN_EPISTEMIC_ROLE_META[eRole] ?? ODIN_EPISTEMIC_ROLE_META.epistemic_question;
        n.epistemicRole = eRole;
        n.roleLabel = rMeta.label;
        n.roleShortLabel = rMeta.shortLabel;
        n.salienceScore = Math.max(
          100,
          Math.min(1000, Math.round(220 + Math.min(400, (n.frequency || 1) * 35) + (n.degree || 0) * 50)),
        );
        n.antonymTensionScore = eRole === 'dialectical_tension' ? 2000 : 0;
        n.opposingTokens = [];
        n.muninnAnnotation = `${n.sig} ${rMeta.shortLabel} • ${n.summary.slice(0, 72)}`;
        continue;
      }
      const cardObj = n.nuid ? world.cards.get(n.nuid) : undefined;
      const synObj = n.synsetId ? synsetById.get(n.synsetId) : undefined;
      const roleCacheKey = `${n.id}::${cardObj?.version ?? 0}::${cardObj?.sig ?? ''}::${n.degree ?? 0}::${n.whisperCount ?? 0}::${synObj?.id ?? ''}::${synObj?.gloss?.length ?? 0}`;
      let roleProf = nodeRoleCache.get(roleCacheKey);
      if (!roleProf) {
        roleProf = analyzeCognitiveNodeRole({
          card: cardObj,
          synset: synObj,
          lexicon,
          precomputedDegree: n.degree ?? 0,
          precomputedWhisperCount: n.whisperCount ?? 0,
        });
        nodeRoleCache.set(roleCacheKey, roleProf);
      }
      const rMeta = ODIN_EPISTEMIC_ROLE_META[roleProf.epistemicRole] ?? ODIN_EPISTEMIC_ROLE_META.empirical_claim;
      n.epistemicRole = roleProf.epistemicRole;
      n.roleLabel = roleProf.roleLabel;
      n.roleShortLabel = rMeta.shortLabel;
      n.salienceScore = roleProf.salienceScore;
      n.antonymTensionScore = Math.round((roleProf.antonymTensionScore || 0) * 1000);
      n.opposingTokens = roleProf.opposingTokens;
      n.muninnAnnotation = roleProf.muninnAnnotation;
      if (roleProf.tags.length > (n.tags?.length ?? 0)) {
        n.tags = Array.from(new Set([...(n.tags ?? []), ...roleProf.tags])).slice(0, 12);
      }
    }
  };

  const { swarmClusters, swarmBridges, orphanCount } = computeSwarmClusters(workingNodes, workingEdges);

  if (cleanExpandCluster) {
    const clusterMeta = swarmClusters.find((c) => c.id === cleanExpandCluster) ?? null;
    const totalCount = Math.max(1, workingNodes.length);
    const clusterMembers = workingNodes
      .filter((n) => n.swarmId === cleanExpandCluster)
      .sort((a, b) => {
        const scoreB = (b.degree || 0) * 6 + (b.swarmRole === 'hub' ? 18 : 0) + ((b.createdOrder || 0) / totalCount) * 8;
        const scoreA = (a.degree || 0) * 6 + (a.swarmRole === 'hub' ? 18 : 0) + ((a.createdOrder || 0) / totalCount) * 8;
        return scoreB - scoreA;
      });
    const sliceNodes = clusterMembers.slice(0, cleanClusterLimit);
    enrichRolesForSlice(sliceNodes);
    const sliceSet = new Set(sliceNodes.map((n) => n.id));
    const sliceEdges = [];
    for (const e of workingEdges) {
      if (sliceSet.has(e.source) && sliceSet.has(e.target)) {
        sliceEdges.push(e);
      } else if ((sliceSet.has(e.source) || sliceSet.has(e.target)) && sliceEdges.length < 800) {
        sliceEdges.push(e);
      }
    }
    const expandPayload = {
      ok: true,
      clusterId: cleanExpandCluster,
      cluster: clusterMeta,
      nodes: sliceNodes,
      edges: sliceEdges,
      totalClusterMembers: clusterMembers.length,
      hasMore: clusterMembers.length > sliceNodes.length,
    };
    rt.cachedKnowledgeMap = { key: kmCacheKey, payload: expandPayload };
    return expandPayload;
  }

  const totalVaultNodes = workingNodes.length;
  const totalVaultEdges = workingEdges.length;
  let capped = false;
  if (cleanMaxNodes > 0 && workingNodes.length > cleanMaxNodes) {
    capped = true;
    const kept = [];
    const keptIds = new Set();
    const tryKeep = (n) => {
      if (!n || keptIds.has(n.id)) return;
      keptIds.add(n.id);
      kept.push(n);
    };
    const rootNode = nodeMap.get(ROOT_ANCHOR_NUID);
    if (rootNode) tryKeep(rootNode);
    for (const cl of swarmClusters) {
      if (kept.length >= cleanMaxNodes) break;
      if (cl.hubNodeId) tryKeep(nodeMap.get(cl.hubNodeId));
    }
    if (kept.length < cleanMaxNodes) {
      const denom = Math.max(1, workingNodes.length);
      const ranked = workingNodes.slice().sort((a, b) => {
        const sB = (b.degree || 0) * 6 + (b.swarmRole === 'hub' ? 18 : 0) + ((b.createdOrder || 0) / denom) * 8;
        const sA = (a.degree || 0) * 6 + (a.swarmRole === 'hub' ? 18 : 0) + ((a.createdOrder || 0) / denom) * 8;
        return sB - sA;
      });
      for (let i = 0; i < ranked.length && kept.length < cleanMaxNodes; i += 1) {
        tryKeep(ranked[i]);
      }
    }
    workingNodes = kept;
    workingEdges = workingEdges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));
  }

  const nodes = workingNodes;
  const cappedEdgeList = workingEdges;
  const edgesForView = cappedEdgeList;
  const visibleNodeMapForView = new Map(nodes.map((n) => [n.id, n]));

  const buildTaxonomyTree = () => {
    const childrenByParent = new Map();
    const roots = [];
    if (cleanScope === 'unified' || cleanScope === 'lexicon') {
      for (const syn of synsets) {
        const nodeId = synsetIdToNodeId.get(syn.id) ?? syn.id;
        if (!nodeMap.has(nodeId)) continue;
        if (!syn.hypernymId || !synsetById.has(syn.hypernymId)) {
          roots.push(syn);
        } else {
          const list = childrenByParent.get(syn.hypernymId) ?? [];
          list.push(syn);
          childrenByParent.set(syn.hypernymId, list);
        }
      }
    }
    const buildSynBranch = (syn, visited) => {
      if (visited.has(syn.id)) return null;
      const nextVisited = new Set(visited);
      nextVisited.add(syn.id);
      const nodeId = synsetIdToNodeId.get(syn.id) ?? syn.id;
      const kmNode = nodeMap.get(nodeId);
      const rawChildren = (childrenByParent.get(syn.id) ?? []).slice().sort((a, b) => compareCodeUnit(a.lemma, b.lemma));
      const children = [];
      for (const childSyn of rawChildren) {
        const sub = buildSynBranch(childSyn, nextVisited);
        if (sub) children.push(sub);
      }
      const boundedChildren = paginateTreeChildren(children, `syn:${nodeId}`, 22, 16);
      const leafWeight =
        children.length > 0 ? children.reduce((acc, c) => acc + c.leafWeight, 0) : 1;
      return {
        id: nodeId,
        nodeId,
        label: kmNode?.label ?? syn.lemma,
        sig: kmNode?.sig ?? syn.sig,
        category: kmNode?.category ?? sigMetaFor(syn.sig).category,
        pos: syn.pos,
        kind: kmNode?.kind ?? 'synset',
        isStub: Boolean(kmNode?.isStub),
        whisperCount: kmNode?.whisperCount ?? 0,
        completenessPct: kmNode?.completenessPct ?? 100,
        meronymCount: syn.meronymPartIds?.length ?? 0,
        leafWeight,
        children: boundedChildren,
      };
    };

    const topChildren = [];
    for (const rSyn of roots.sort((a, b) => compareCodeUnit(a.lemma, b.lemma))) {
      const br = buildSynBranch(rSyn, new Set());
      if (br) topChildren.push(br);
    }

    const vaultOnlyCards = nodes.filter((n) => n.kind === 'card');
    if (vaultOnlyCards.length > 0) {
      const vaultCardById = new Map(vaultOnlyCards.map((c) => [c.id, c]));
      const vaultChildrenByParent = new Map();
      const hasVaultParent = new Set();

      for (const e of edgesForView) {
        if (!vaultCardById.has(e.source) || !vaultCardById.has(e.target)) continue;
        const relLower = String(e.relation || '').toLowerCase();
        const isTaxoRel =
          e.axis === 'taxonomic' ||
          e.axis === 'compositional' ||
          ['is_a', 'subtype_of', 'part_of', 'belongs_to', 'contains', 'has_part'].includes(relLower);
        if (!isTaxoRel) continue;
        const parentFirst = relLower === 'contains' || relLower === 'has_part';
        const parentId = parentFirst ? e.source : e.target;
        const childId = parentFirst ? e.target : e.source;
        if (parentId === childId || hasVaultParent.has(childId)) continue;
        hasVaultParent.add(childId);
        let list = vaultChildrenByParent.get(parentId);
        if (!list) {
          list = [];
          vaultChildrenByParent.set(parentId, list);
        }
        list.push(vaultCardById.get(childId));
      }

      const visitedInVaultTree = new Set();
      const buildVaultCardBranch = (cNode, visited) => {
        if (visited.has(cNode.id)) return null;
        visitedInVaultTree.add(cNode.id);
        const nextVisited = new Set(visited);
        nextVisited.add(cNode.id);
        const rawChildren = vaultChildrenByParent.get(cNode.id) ?? [];
        const childBranches = [];
        for (const ch of rawChildren) {
          const br = buildVaultCardBranch(ch, nextVisited);
          if (br) childBranches.push(br);
        }
        const boundedChildren = paginateTreeChildren(childBranches, `vc:${cNode.id}`, 20, 16);
        const leafWeight =
          childBranches.length > 0 ? childBranches.reduce((acc, c) => acc + c.leafWeight, 0) : 1;
        return {
          id: cNode.id,
          nodeId: cNode.id,
          label: cNode.label,
          sig: cNode.sig,
          category: cNode.category,
          pos: null,
          kind: 'card',
          isStub: cNode.hasTbd,
          whisperCount: cNode.whisperCount,
          completenessPct: cNode.completenessPct,
          meronymCount: childBranches.length,
          leafWeight,
          children: boundedChildren,
        };
      };

      const vaultRootCards = vaultOnlyCards.filter((c) => !hasVaultParent.has(c.id));
      // Build branches for all root vault cards, plus any cycle-locked cards not yet visited
      const groupedByBucket = new Map();
      const useSwarmGrouping = vaultOnlyCards.length > 60;
      const pushToVaultBucket = (cNode) => {
        const key = useSwarmGrouping
          ? cNode.swarmId || `swarm:sig:${cNode.sig}`
          : `vault-sig:${cNode.sig}`;
        let bucket = groupedByBucket.get(key);
        if (!bucket) {
          const sMeta = sigMetaFor(cNode.sig);
          bucket = {
            id: useSwarmGrouping ? `tree:${key}` : key,
            label: useSwarmGrouping ? cNode.swarmLabel || `${cNode.sig} • ${sMeta.label}` : `${cNode.sig} • ${sMeta.label}`,
            sig: cNode.sig,
            category: cNode.category || sMeta.category,
            items: [],
          };
          groupedByBucket.set(key, bucket);
        }
        bucket.items.push(cNode);
      };
      for (const cNode of vaultRootCards) pushToVaultBucket(cNode);

      const vaultBranchesMap = new Map();
      const emitBucket = (bucket) => {
        const branchNodes = [];
        for (const rootCard of bucket.items) {
          const br = buildVaultCardBranch(rootCard, new Set());
          if (br) branchNodes.push(br);
        }
        if (branchNodes.length > 0) {
          vaultBranchesMap.set(bucket.id, { bucket, branchNodes });
        }
      };
      for (const bucket of groupedByBucket.values()) emitBucket(bucket);

      for (const cNode of vaultOnlyCards) {
        if (visitedInVaultTree.has(cNode.id)) continue;
        const br = buildVaultCardBranch(cNode, new Set());
        if (!br) continue;
        const key = useSwarmGrouping
          ? cNode.swarmId || `swarm:sig:${cNode.sig}`
          : `vault-sig:${cNode.sig}`;
        const bucketId = useSwarmGrouping ? `tree:${key}` : key;
        let rec = vaultBranchesMap.get(bucketId);
        if (!rec) {
          const sMeta = sigMetaFor(cNode.sig);
          rec = {
            bucket: {
              id: bucketId,
              label: useSwarmGrouping ? cNode.swarmLabel || `${cNode.sig} • ${sMeta.label}` : `${cNode.sig} • ${sMeta.label}`,
              sig: cNode.sig,
              category: cNode.category || sMeta.category,
            },
            branchNodes: [],
          };
          vaultBranchesMap.set(bucketId, rec);
        }
        rec.branchNodes.push(br);
      }

      const vaultBranches = [];
      for (const { bucket, branchNodes } of vaultBranchesMap.values()) {
        if (branchNodes.length === 0) continue;
        const bounded = paginateTreeChildren(branchNodes, bucket.id, 20, 16);
        vaultBranches.push({
          id: bucket.id,
          nodeId: null,
          label: bucket.label,
          sig: bucket.sig,
          category: bucket.category,
          pos: null,
          kind: 'group',
          isStub: false,
          whisperCount: branchNodes.reduce((a, b) => a + (b.whisperCount || 0), 0),
          completenessPct: Math.round(
            branchNodes.reduce((a, b) => a + (b.completenessPct ?? 100), 0) / Math.max(1, branchNodes.length),
          ),
          meronymCount: 0,
          leafWeight: branchNodes.reduce((a, b) => a + b.leafWeight, 0),
          children: bounded,
        });
      }
      vaultBranches.sort((a, b) => b.leafWeight - a.leafWeight || compareCodeUnit(a.label, b.label));
      const boundedVaultBranches = paginateTreeChildren(vaultBranches, 'root:vault-branches', 24, 16);

      if (cleanScope === 'vault') {
        return {
          id: 'root:vault',
          nodeId: null,
          label: 'Vault Knowledge',
          sig: 'RUNE',
          category: 'General Purpose',
          pos: null,
          kind: 'root',
          isStub: false,
          whisperCount: vaultBranches.reduce((a, b) => a + b.whisperCount, 0),
          completenessPct: 100,
          meronymCount: 0,
          leafWeight: Math.max(1, vaultBranches.reduce((a, b) => a + b.leafWeight, 0)),
          children: boundedVaultBranches,
        };
      }
      topChildren.push({
        id: 'root:vault-cards',
        nodeId: null,
        label: 'Vault Cards',
        sig: 'RUNE',
        category: 'General Purpose',
        pos: null,
        kind: 'group',
        isStub: false,
        whisperCount: vaultBranches.reduce((a, b) => a + b.whisperCount, 0),
        completenessPct: 100,
        meronymCount: 0,
        leafWeight: vaultBranches.reduce((a, b) => a + b.leafWeight, 0),
        children: boundedVaultBranches,
      });
    }

    return {
      id: 'root:odin',
      nodeId: null,
      label: cleanScope === 'lexicon' ? 'Yggdrasil Lexicon' : 'Odin Knowledge',
      sig: 'RUNE',
      category: 'General Purpose',
      pos: null,
      kind: 'root',
      isStub: false,
      whisperCount: topChildren.reduce((a, b) => a + b.whisperCount, 0),
      completenessPct: 100,
      meronymCount: 0,
      leafWeight: Math.max(1, topChildren.reduce((a, b) => a + b.leafWeight, 0)),
      children: paginateTreeChildren(topChildren, 'root:odin-top', 24, 16),
    };
  };

  // 2. Precompute SIG Atlas clusters
  const sigAtlasMap = new Map();
  for (const n of nodes) {
    let bucket = sigAtlasMap.get(n.sig);
    if (!bucket) {
      bucket = {
        sig: n.sig,
        label: n.sigLabel,
        category: n.category,
        cardCount: 0,
        synsetCount: 0,
        hybridCount: 0,
        frontierCount: 0,
        totalCount: 0,
        whisperCount: 0,
        stubCount: 0,
        completenessSum: 0,
        items: [],
      };
      sigAtlasMap.set(n.sig, bucket);
    }
    bucket.totalCount += 1;
    if (n.kind === 'card') bucket.cardCount += 1;
    else if (n.kind === 'synset') bucket.synsetCount += 1;
    else if (n.kind === 'hybrid') bucket.hybridCount += 1;
    else if (n.kind === 'frontier') bucket.frontierCount += 1;
    bucket.whisperCount += n.whisperCount;
    if (n.isStub || n.hasTbd) bucket.stubCount += 1;
    bucket.completenessSum += n.completenessPct;
    bucket.items.push({
      id: n.id,
      label: n.label,
      kind: n.kind,
      whisperCount: n.whisperCount,
      completenessPct: n.completenessPct,
      degree: n.degree,
    });
  }
  const sigAtlas = Array.from(sigAtlasMap.values())
    .map((b) => ({
      sig: b.sig,
      label: b.label,
      category: b.category,
      cardCount: b.cardCount,
      synsetCount: b.synsetCount,
      hybridCount: b.hybridCount,
      frontierCount: b.frontierCount,
      totalCount: b.totalCount,
      whisperCount: b.whisperCount,
      stubCount: b.stubCount,
      avgCompletenessPct: b.totalCount > 0 ? Math.round(b.completenessSum / b.totalCount) : 0,
      items: b.items.sort((a, b2) => b2.degree - a.degree).slice(0, 40),
    }))
    .sort((a, b) => b.totalCount - a.totalCount);

  // 3. Precompute Cross-SIG Chord Matrix
  const sigVolume = new Map();
  for (const e of edgesForView) {
    const sSig = visibleNodeMapForView.get(e.source)?.sig;
    const tSig = visibleNodeMapForView.get(e.target)?.sig;
    if (!sSig || !tSig) continue;
    sigVolume.set(sSig, (sigVolume.get(sSig) ?? 0) + 1);
    sigVolume.set(tSig, (sigVolume.get(tSig) ?? 0) + 1);
  }
  const domains = sigAtlas
    .slice()
    .sort((a, b) => (sigVolume.get(b.sig) ?? 0) - (sigVolume.get(a.sig) ?? 0) || b.totalCount - a.totalCount)
    .slice(0, 16)
    .map((b) => ({
      sig: b.sig,
      label: b.label,
      category: b.category,
      nodeCount: b.totalCount,
      edgeVolume: sigVolume.get(b.sig) ?? 0,
    }));
  const domainSigSet = new Set(domains.map((d) => d.sig));
  const ribbonMap = new Map();
  for (const e of edgesForView) {
    const sSig = visibleNodeMapForView.get(e.source)?.sig;
    const tSig = visibleNodeMapForView.get(e.target)?.sig;
    if (!sSig || !tSig || !domainSigSet.has(sSig) || !domainSigSet.has(tSig)) continue;
    const [a, b] = sSig <= tSig ? [sSig, tSig] : [tSig, sSig];
    const rKey = `${a}::${b}`;
    let rec = ribbonMap.get(rKey);
    if (!rec) {
      rec = { sourceSig: a, targetSig: b, count: 0, axisCounts: {}, sampleRelations: [] };
      ribbonMap.set(rKey, rec);
    }
    rec.count += 1;
    rec.axisCounts[e.axis] = (rec.axisCounts[e.axis] ?? 0) + 1;
    if (rec.sampleRelations.length < 4 && !rec.sampleRelations.includes(e.relation)) {
      rec.sampleRelations.push(e.relation);
    }
  }
  const ribbons = Array.from(ribbonMap.values())
    .map((r) => {
      let dominantAxis = 'associative';
      let bestCnt = -1;
      for (const [ax, cnt] of Object.entries(r.axisCounts)) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          dominantAxis = ax;
        }
      }
      return {
        sourceSig: r.sourceSig,
        targetSig: r.targetSig,
        count: r.count,
        dominantAxis,
        axes: r.axisCounts,
        sampleRelations: r.sampleRelations,
      };
    })
    .sort((a, b) => b.count - a.count);

  enrichRolesForSlice(nodes);

  // Discover in-house synthesizable clusters & dialectical tensions
  const rawWhispersForSynth = Array.from(world.whispers.values()).filter((w) => !w.dismissed);
  const synthCardsSlice = capped ? visibleCards.filter((c) => visibleNodeMapForView.has(c.nuid)) : visibleCards;
  const synthesisClusters = discoverSynthesizableClusters({
    cards: synthCardsSlice,
    links: world.links,
    whispers: rawWhispersForSynth,
    lexicon,
    maxClusters: 10,
  }).map((cl) => ({
    ...cl,
    wovenThesis: synthesizeCognitiveThesisFromCluster(cl),
  }));

  const stagedTheses = Array.from(rt.state.stagedSynthesisProposals.values());
  for (const st of stagedTheses) {
    if (!visibleNodeMapForView.has(st.id)) {
      const sMeta = sigMetaFor(st.sig || 'CPT');
      const previewNode = {
        id: st.id,
        nuid: null,
        synsetId: null,
        thesisProposalId: st.id,
        label: st.title,
        kind: 'thesis_preview',
        sig: sMeta.sig,
        sigLabel: sMeta.sigLabel,
        category: sMeta.category,
        pos: 'NOUN',
        epistemicRole: 'emergent_thesis',
        roleLabel: ODIN_EPISTEMIC_ROLE_META.emergent_thesis.label,
        roleShortLabel: 'Thesis',
        boundaryState: 'open',
        clearance: 'public',
        summary: st.thesisStatement,
        tags: st.tags ?? ['emergent-thesis'],
        templateId: null,
        populatedFields: 4,
        totalTemplateFields: 4,
        completenessPct: 100,
        isStub: false,
        hasTbd: false,
        hypernymId: null,
        meronymCount: 0,
        whisperCount: 0,
        whisperSummaries: [],
        degree: (st.focalNodes?.length ?? 0),
        salienceScore: 650,
        antonymTensionScore: st.kind === 'dialectical_tension' ? 2200 : 0,
        opposingTokens: st.tensionTokens ?? [],
        muninnAnnotation: `${sMeta.sig} Staged Thesis (${Math.round((st.confidence || 0.88) * 100)}%) • bridges ${(st.focalNodes ?? []).map((f) => f.title).join(' & ')}`,
      };
      visibleNodeMapForView.set(st.id, previewNode);
      nodes.push(previewNode);
      for (const fn of st.focalNodes ?? []) {
        if (visibleNodeMapForView.has(fn.id)) {
          const eObj = {
            id: `km-${edgesForView.length + 1}`,
            source: st.id,
            target: fn.id,
            kind: st.kind === 'dialectical_tension' ? 'dialectical_tension' : 'synthesis_bridge',
            axis: st.kind === 'dialectical_tension' ? 'epistemic' : 'semantic',
            direction: 'forward',
            relation: 'synthesizes',
            isSecret: false,
          };
          edgesForView.push(eObj);
        }
      }
    }
  }

  for (const cl of synthesisClusters.slice(0, 6)) {
    const aId = cl.focalNodes[0]?.id;
    const bId = cl.focalNodes[1]?.id;
    if (aId && bId && visibleNodeMapForView.has(aId) && visibleNodeMapForView.has(bId)) {
      edgesForView.push({
        id: `km-${edgesForView.length + 1}`,
        source: aId,
        target: bId,
        kind: cl.kind === 'dialectical_tension' ? 'dialectical_tension' : 'synthesis_bridge',
        axis: cl.kind === 'dialectical_tension' ? 'epistemic' : 'semantic',
        direction: cl.kind === 'dialectical_tension' ? 'bidirectional' : 'forward',
        relation: cl.kind === 'dialectical_tension' ? 'dialectical_contrast' : 'resonant_bridge',
        isSecret: false,
      });
    }
  }

  const bspTiling = computeCognitiveBspTiling(
    nodes
      .filter((n) => n.id !== ROOT_ANCHOR_NUID && (!n.isStub || n.kind === 'frontier' || n.kind === 'thesis_preview'))
      .slice(0, 48)
      .map((n) => ({ id: n.id, weight: n.salienceScore || 150 })),
    1000,
    640,
  );

  const epistemicKanban = Object.entries(ODIN_EPISTEMIC_ROLE_META).map(([roleKey, meta]) => {
    const colNodes = nodes
      .filter((n) => n.epistemicRole === roleKey && n.id !== ROOT_ANCHOR_NUID)
      .sort((a, b) => (b.salienceScore || 0) - (a.salienceScore || 0))
      .slice(0, 30);
    return {
      role: roleKey,
      label: meta.label,
      shortLabel: meta.shortLabel,
      axis: meta.axis,
      description: meta.description,
      count: colNodes.length,
      nodeIds: colNodes.map((n) => n.id),
    };
  });

  const summary = {
    totalNodes: nodes.length,
    totalEdges: edgesForView.length,
    totalVaultNodes,
    totalVaultEdges,
    capped,
    visibleNodes: nodes.length,
    maxNodes: cleanMaxNodes,
    cardCount: nodes.filter((n) => n.kind === 'card').length,
    synsetCount: nodes.filter((n) => n.kind === 'synset').length,
    hybridCount: nodes.filter((n) => n.kind === 'hybrid').length,
    frontierCount: nodes.filter((n) => n.kind === 'frontier').length,
    thesisCount: nodes.filter((n) => n.epistemicRole === 'emergent_thesis').length,
    tensionCount: nodes.filter((n) => n.epistemicRole === 'dialectical_tension').length,
    activeSigCount: sigAtlas.length,
    swarmCount: swarmClusters.length,
    orphanCount,
    sealedCount: nodes.filter((n) => n.boundaryState === 'sealed' || n.boundaryState === 'isolated').length,
    whisperNodesCount: nodes.filter((n) => n.whisperCount > 0).length,
    avgDegree: nodes.length > 0 ? Math.round((edgesForView.length * 20) / nodes.length) / 10 : 0,
    observer,
    role,
    scope: cleanScope,
  };

  const sourceBoxes = listSourceBoxes(world)
    .filter((b) => visibleNuidSet.has(b.nuid))
    .map((b) => ({
      ...b,
      swarmId: `swarm:box:${b.nuid}`,
    }));

  const resultPayload = {
    summary: {
      ...summary,
      sourceBoxCount: sourceBoxes.length,
    },
    nodes,
    edges: edgesForView,
    swarmClusters,
    swarmBridges,
    sourceBoxes,
    taxonomyTree: buildTaxonomyTree(),
    sigAtlas,
    chordMatrix: { domains, ribbons },
    bspTiling,
    epistemicKanban,
    synthesisClusters,
    stagedTheses,
    passiveSynthesisMode: rt.state.passiveSynthesisMode ?? 'manual',
    lmMutex: getLoopbackLmMutexStatus(),
  };
  rt.cachedKnowledgeMap = { key: kmCacheKey, payload: resultPayload };
  return resultPayload;
}
